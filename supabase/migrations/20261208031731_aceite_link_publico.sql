-- ============================================================
-- ACEITE DIGITAL PELO LINK PÚBLICO (plano-abertura-obra.md, §7.2)
-- ============================================================
-- A empresa gera, na prévia do documento, um link que o cliente abre SEM login
-- para ler a proposta e aceitá-la (nome + CPF/CNPJ) ou recusá-la (motivo).
-- O aceite põe a proposta em Aprovada; a recusa, em Rejeitada.
--
-- O papel é congelado em `documento` no momento em que o link nasce: é o que a
-- prévia mostrava, e é exatamente o que o cliente aceita. Nenhuma tabela da
-- proposta fica legível para `anon`; só as RPCs abaixo, e só pelo token.

create table public.proposta_links (
  id               uuid primary key default gen_random_uuid(),
  proposta_id      uuid not null references public.propostas(id) on delete cascade,
  -- 2 × uuid v4 = 244 bits aleatórios: adivinhar é inviável.
  token            text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  documento        jsonb not null,
  valor            numeric(14,2) not null,
  expira_em        date not null,
  criado_por       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  revogado_em      timestamptz,
  resposta         text check (resposta in ('aceita', 'recusada')),
  respondido_em    timestamptz,
  aceite_nome      text,
  aceite_documento text,
  motivo           text,
  ip               text,
  navegador        text,
  check ((resposta is null) = (respondido_em is null))
);

create index proposta_links_proposta_idx on public.proposta_links (proposta_id, created_at desc);

comment on table public.proposta_links is
  'Links públicos de aceite da proposta (§7.2). Escrita só pelas RPCs proposta_link_*.';
comment on column public.proposta_links.aceite_documento is
  'CPF/CNPJ (só dígitos) de quem aceitou: identifica o aceite. Dado pessoal (LGPD).';

alter table public.proposta_links enable row level security;

-- Admin e gestão acompanham o link na tela da proposta. Sem policy de escrita.
create policy proposta_links_ler on public.proposta_links
  for select to authenticated
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao'));
-- O Supabase dá grant de tabela a anon por padrão; o RLS já devolveria zero linhas, mas o link é só pelas RPCs.
revoke all on public.proposta_links from anon;
grant select on public.proposta_links to authenticated;

-- Situação do link agora. Uma função só, usada pela leitura e pela resposta,
-- para as duas nunca discordarem sobre o link valer ou não.
create or replace function public.fn_proposta_link_situacao(l public.proposta_links)
 returns text
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select case
    when l.resposta is not null then l.resposta
    when l.revogado_em is not null then 'substituida'
    when exists (select 1 from public.revisoes_proposta r where r.proposta_id = l.proposta_id and r.created_at > l.created_at) then 'substituida'
    when p.valor_estimado is distinct from l.valor then 'substituida'
    when p.status <> 'Enviada' then 'encerrada'
    -- O banco roda em UTC; o dia do Brasil é o que vale para a validade.
    when (now() at time zone 'America/Sao_Paulo')::date > l.expira_em then 'expirada'
    else 'aberta'
  end
  from public.propostas p where p.id = l.proposta_id;
$function$;
revoke all on function public.fn_proposta_link_situacao(public.proposta_links) from public, anon, authenticated;

-- 1. Gerar o link (admin/gestão). Revoga o anterior e põe a proposta em Enviada.
create or replace function public.proposta_link_criar(p_proposta_id uuid, p_documento jsonb)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_proposta record;
  v_token text;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Sem permissão para gerar o link desta proposta.';
  end if;

  select * into v_proposta from public.propostas where id = p_proposta_id for update;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;
  if v_proposta.status not in ('Elaboração', 'Enviada') then
    raise exception 'Só proposta em elaboração ou enviada pode receber link de aceite.';
  end if;
  if v_proposta.data_validade is not null
     and v_proposta.data_validade < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A validade da proposta já passou. Atualize a data de validade antes de gerar o link.';
  end if;
  -- O papel veio da prévia: se o valor dele não é o gravado, a prévia estava velha.
  if (p_documento #>> '{proposta,valorEstimado}')::numeric is distinct from v_proposta.valor_estimado then
    raise exception 'O valor da proposta mudou desde que a prévia abriu. Feche e abra a prévia de novo.';
  end if;

  update public.proposta_links set revogado_em = now()
   where proposta_id = p_proposta_id and resposta is null and revogado_em is null;

  insert into public.proposta_links (proposta_id, documento, valor, expira_em, criado_por)
  values (
    p_proposta_id, p_documento, v_proposta.valor_estimado,
    coalesce(v_proposta.data_validade, (now() at time zone 'America/Sao_Paulo')::date + 30),
    auth.uid()
  )
  returning token into v_token;

  if v_proposta.status = 'Elaboração' then
    update public.propostas
       set status = 'Enviada',
           data_envio = coalesce(data_envio, (now() at time zone 'America/Sao_Paulo')::date)
     where id = p_proposta_id;
  end if;

  return v_token;
end;
$function$;
revoke all on function public.proposta_link_criar(uuid, jsonb) from public, anon;
grant execute on function public.proposta_link_criar(uuid, jsonb) to authenticated;

-- 2. Ler pelo token (anon). null = token inexistente.
create or replace function public.proposta_link_ler(p_token text)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'documento', l.documento,
    'situacao', public.fn_proposta_link_situacao(l),
    'expiraEm', l.expira_em,
    'respondidoEm', l.respondido_em,
    'aceiteNome', l.aceite_nome
  )
  from public.proposta_links l
  where l.token = p_token;
$function$;
revoke all on function public.proposta_link_ler(text) from public;
grant execute on function public.proposta_link_ler(text) to anon, authenticated;

-- 3. Responder pelo token (anon): aceitar ou recusar, uma vez só.
create or replace function public.proposta_link_responder(
  p_token text, p_aceitar boolean, p_nome text, p_documento text default null, p_motivo text default null
)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_link public.proposta_links;
  v_situacao text;
  v_doc text := regexp_replace(coalesce(p_documento, ''), '\D', '', 'g');
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
begin
  -- FOR UPDATE: dois cliques simultâneos não respondem duas vezes.
  select * into v_link from public.proposta_links where token = p_token for update;
  if not found then
    raise exception 'Link inválido.';
  end if;
  v_situacao := public.fn_proposta_link_situacao(v_link);
  if v_situacao <> 'aberta' then
    raise exception 'Este link não aceita mais resposta (%).', v_situacao;
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe seu nome.';
  end if;
  if p_aceitar and length(v_doc) not in (11, 14) then
    raise exception 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).';
  end if;
  if not p_aceitar and coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Conte o motivo da recusa.';
  end if;

  update public.proposta_links
     set resposta = case when p_aceitar then 'aceita' else 'recusada' end,
         respondido_em = now(),
         aceite_nome = left(btrim(p_nome), 200),
         aceite_documento = nullif(v_doc, ''),
         motivo = case when p_aceitar then null else left(btrim(p_motivo), 2000) end,
         ip = left(coalesce(split_part(v_headers ->> 'x-forwarded-for', ',', 1), v_headers ->> 'x-real-ip'), 100),
         navegador = left(v_headers ->> 'user-agent', 500)
   where id = v_link.id;

  update public.propostas
     set status = case when p_aceitar then 'Aprovada' else 'Rejeitada' end,
         motivo_rejeicao = case when p_aceitar then motivo_rejeicao else left(btrim(p_motivo), 2000) end
   where id = v_link.proposta_id;

  return case when p_aceitar then 'aceita' else 'recusada' end;
end;
$function$;
revoke all on function public.proposta_link_responder(text, boolean, text, text, text) from public;
grant execute on function public.proposta_link_responder(text, boolean, text, text, text) to anon, authenticated;
