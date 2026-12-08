-- ============================================================
-- ADITIVOS DA OBRA (plano-abertura-obra.md, §7.3)
-- ============================================================
-- Um aditivo acrescenta/suprime quantidade e valor de venda de itens, inclui
-- itens novos e estende o prazo. A gestão monta o rascunho e envia; o cliente
-- aceita pelo link público (sem login) e o aceite APLICA tudo de uma vez:
-- itens da obra, valor/prazo do contrato, entrega da obra e uma nova revisão
-- do plano. Toda escrita é por RPC; fora do rascunho nada muda.

-- ------------------------------------------------------------
-- 1. Foto do plano como função interna
-- ------------------------------------------------------------
-- A aprovação da gestão e o aceite anônimo gravam a MESMA foto. O aceite roda
-- sem auth.uid(), então a checagem de papel fica na RPC autenticada e quem
-- aprovou é passado explicitamente.
create or replace function public.fn_foto_plano_obra(p_projeto_id uuid, p_motivo text, p_por uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_numero integer;
begin
  perform 1 from public.projetos where id = p_projeto_id for update;
  if not found then raise exception 'Obra não encontrada.'; end if;
  select coalesce(max(numero), 0) + 1 into v_numero from public.revisoes_plano_obra where projeto_id = p_projeto_id;
  insert into public.revisoes_plano_obra
    (projeto_id, numero, motivo, itens, etapas, vinculos, dependencias, receita_orcada, custo_orcado, aprovado_por)
  select p_projeto_id, v_numero, trim(p_motivo),
    (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) from public.itens_orcamento i where i.projeto_id = p_projeto_id),
    (select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]'::jsonb) from public.etapas_cronograma e where e.projeto_id = p_projeto_id),
    (select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) from public.etapa_orcamento_vinculo v join public.etapas_cronograma e on e.id = v.etapa_id where e.projeto_id = p_projeto_id),
    (select coalesce(jsonb_agg(to_jsonb(d) order by d.id), '[]'::jsonb) from public.etapa_dependencia d where d.projeto_id = p_projeto_id),
    (select coalesce(sum(i.valor_orcado), 0) from public.itens_orcamento i where i.projeto_id = p_projeto_id),
    (select round(sum(ip.quantidade * ip.custo_origem), 2) from public.insumos_projeto ip where ip.projeto_id = p_projeto_id and ip.custo_origem is not null),
    p_por;
  return v_numero;
end $$;
revoke all on function public.fn_foto_plano_obra(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.fn_aprovar_plano_obra(p_projeto_id uuid, p_motivo text)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Sem permissão para aprovar o plano.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo da aprovação.';
  end if;
  return public.fn_foto_plano_obra(p_projeto_id, p_motivo, auth.uid());
end $$;

-- ------------------------------------------------------------
-- 2. Tabelas
-- ------------------------------------------------------------
create table public.contrato_aditivos (
  id               uuid primary key default gen_random_uuid(),
  projeto_id       uuid not null references public.projetos(id) on delete cascade,
  contrato_id      uuid references public.contratos(id) on delete set null,
  numero           integer not null check (numero > 0),
  motivo           text not null check (length(trim(motivo)) > 0),
  prazo_dias       integer not null default 0 check (prazo_dias >= 0),
  status           text not null default 'Rascunho' check (status in ('Rascunho', 'Enviado', 'Aceito', 'Recusado')),
  criado_por       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  -- Congelados no envio: o que o cliente leu e o estado contra o qual o aceite confere.
  token            text unique,
  enviado_em       timestamptz,
  expira_em        date,
  documento        jsonb,
  valor_delta      numeric(14,2),
  contrato_valor_antes numeric(14,2),
  contrato_prazo_antes integer,
  obra_fim_antes   date,
  -- Resposta do cliente.
  respondido_em    timestamptz,
  aceite_nome      text,
  aceite_documento text,
  motivo_recusa    text,
  ip               text,
  navegador        text,
  revisao_numero   integer,
  unique (projeto_id, numero),
  check ((status = 'Rascunho') = (token is null))
);
create index contrato_aditivos_projeto_idx on public.contrato_aditivos (projeto_id, numero desc);

comment on column public.contrato_aditivos.aceite_documento is
  'CPF/CNPJ (só dígitos) de quem aceitou o aditivo. Dado pessoal (LGPD).';

create table public.contrato_aditivo_itens (
  id                uuid primary key default gen_random_uuid(),
  aditivo_id        uuid not null references public.contrato_aditivos(id) on delete cascade,
  ordem             integer not null default 0,
  -- null = item novo. Item apagado depois do envio deixa a linha órfã: o aceite vê e recusa.
  item_orcamento_id uuid references public.itens_orcamento(id) on delete set null,
  eh_novo           boolean not null,
  descricao         text not null check (length(trim(descricao)) > 0),
  categoria         text not null check (categoria in ('Materiais', 'Mão de Obra', 'Equipamentos', 'Serviços', 'Terceiros', 'Deslocamentos', 'Administração', 'Contingências')),
  unidade           text,
  -- Variação da quantidade; null em item global (só o valor muda).
  quantidade_delta  numeric(14,4),
  valor_delta       numeric(14,2) not null,
  -- Congelados no envio.
  quantidade_antes  numeric(14,4),
  valor_antes       numeric(14,2)
);
create index contrato_aditivo_itens_aditivo_idx on public.contrato_aditivo_itens (aditivo_id, ordem);

alter table public.contrato_aditivos enable row level security;
alter table public.contrato_aditivo_itens enable row level security;
revoke all on public.contrato_aditivos, public.contrato_aditivo_itens from anon, authenticated;
grant select on public.contrato_aditivos, public.contrato_aditivo_itens to authenticated;
create policy aditivos_ler on public.contrato_aditivos for select to authenticated
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy aditivo_itens_ler on public.contrato_aditivo_itens for select to authenticated
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));

-- ------------------------------------------------------------
-- 3. Helpers internos
-- ------------------------------------------------------------
-- O contrato da obra: pela obra ou pela proposta de origem; o mais recente não encerrado.
create or replace function public.fn_contrato_da_obra(p_projeto_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.contratos c join public.projetos p on p.id = p_projeto_id
   where c.status <> 'Encerrado'
     and (c.projeto_id = p.id or (p.proposta_id is not null and c.proposta_id = p.proposta_id))
   order by (c.projeto_id = p.id) desc, c.created_at desc
   limit 1;
$$;
revoke all on function public.fn_contrato_da_obra(uuid) from public, anon, authenticated;

-- Quanto do item já foi medido e aprovado: a supressão não desce abaixo disso.
create or replace function public.fn_item_medido(p_item_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(m.quantidade_medida), 0) from public.medicoes_obra m
   where m.item_orcamento_id = p_item_id and m.status = 'Aprovada';
$$;
revoke all on function public.fn_item_medido(uuid) from public, anon, authenticated;

-- Confere as linhas contra o estado atual da obra. Devolve o primeiro problema, ou null.
-- `p_congelado`: compara também com o que foi congelado no envio (desatualizado).
create or replace function public.fn_aditivo_problema(p_aditivo_id uuid, p_congelado boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  l record;
  a public.contrato_aditivos;
  v_contrato public.contratos;
begin
  select * into a from public.contrato_aditivos where id = p_aditivo_id;
  if p_congelado then
    select * into v_contrato from public.contratos where id = a.contrato_id;
    if a.contrato_id is not null and (v_contrato.id is null or v_contrato.status = 'Encerrado'
        or v_contrato.valor_total is distinct from a.contrato_valor_antes
        or v_contrato.prazo_execucao_dias is distinct from a.contrato_prazo_antes) then
      return 'O contrato mudou depois do envio.';
    end if;
    if (select data_fim from public.projetos where id = a.projeto_id) is distinct from a.obra_fim_antes then
      return 'A entrega da obra mudou depois do envio.';
    end if;
  end if;
  for l in
    select x.*, i.quantidade as q_atual, i.valor_orcado as v_atual, i.modo_quantitativo as modo, i.projeto_id as item_obra
      from public.contrato_aditivo_itens x
      left join public.itens_orcamento i on i.id = x.item_orcamento_id
     where x.aditivo_id = p_aditivo_id
  loop
    if l.eh_novo then
      if l.valor_delta < 0 then return format('O item novo "%s" não pode ter valor negativo.', l.descricao); end if;
      if (l.quantidade_delta is null) <> (l.unidade is null) or (l.quantidade_delta is not null and l.quantidade_delta <= 0) then
        return format('O item novo "%s" precisa de quantidade e unidade (ou nenhuma das duas, se for global).', l.descricao);
      end if;
      continue;
    end if;
    if l.item_obra is null or l.item_obra <> a.projeto_id then
      return format('O item "%s" não existe mais nesta obra.', l.descricao);
    end if;
    if p_congelado and (l.q_atual is distinct from l.quantidade_antes or l.v_atual is distinct from l.valor_antes) then
      return format('O item "%s" mudou depois do envio.', l.descricao);
    end if;
    if l.modo = 'global' and l.quantidade_delta is not null then
      return format('O item "%s" é global: o aditivo muda só o valor.', l.descricao);
    end if;
    if l.q_atual is not null and l.quantidade_delta is not null then
      if l.q_atual + l.quantidade_delta <= 0 then
        return format('A supressão não pode zerar o item "%s": deixe ao menos uma parte.', l.descricao);
      end if;
      if l.q_atual + l.quantidade_delta < public.fn_item_medido(l.item_orcamento_id) then
        return format('A supressão deixa "%s" abaixo do que já foi medido (%s).', l.descricao, public.fn_item_medido(l.item_orcamento_id)::text);
      end if;
    end if;
    if l.v_atual + l.valor_delta < 0 then
      return format('A supressão deixa o valor de "%s" negativo.', l.descricao);
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.fn_aditivo_problema(uuid, boolean) from public, anon, authenticated;

create or replace function public.fn_exigir_gestao() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Sem permissão para gerenciar aditivos.';
  end if;
end $$;
revoke all on function public.fn_exigir_gestao() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 4. RPCs da gestão
-- ------------------------------------------------------------
-- Cria (p_aditivo_id null) ou regrava o rascunho inteiro. `p_linhas`:
-- [{ "item_orcamento_id": uuid|null, "descricao", "categoria", "unidade",
--    "quantidade_delta": num|null, "valor_delta": num }]
create or replace function public.aditivo_salvar(
  p_projeto_id uuid, p_aditivo_id uuid, p_motivo text, p_prazo_dias integer, p_linhas jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := p_aditivo_id;
  v_problema text;
begin
  perform public.fn_exigir_gestao();
  if length(trim(coalesce(p_motivo, ''))) = 0 then raise exception 'Informe o motivo do aditivo.'; end if;
  if coalesce(p_prazo_dias, 0) < 0 then raise exception 'O prazo do aditivo não pode ser negativo.'; end if;
  if coalesce(jsonb_array_length(p_linhas), 0) = 0 and coalesce(p_prazo_dias, 0) = 0 then
    raise exception 'O aditivo precisa mudar algum item ou o prazo.';
  end if;
  perform 1 from public.projetos where id = p_projeto_id for update;
  if not found then raise exception 'Obra não encontrada.'; end if;

  if v_id is null then
    insert into public.contrato_aditivos (projeto_id, contrato_id, numero, motivo, prazo_dias, criado_por)
    values (p_projeto_id, public.fn_contrato_da_obra(p_projeto_id),
      (select coalesce(max(numero), 0) + 1 from public.contrato_aditivos where projeto_id = p_projeto_id),
      trim(p_motivo), coalesce(p_prazo_dias, 0), auth.uid())
    returning id into v_id;
  else
    update public.contrato_aditivos
       set motivo = trim(p_motivo), prazo_dias = coalesce(p_prazo_dias, 0), contrato_id = public.fn_contrato_da_obra(p_projeto_id)
     where id = v_id and projeto_id = p_projeto_id and status = 'Rascunho';
    if not found then raise exception 'Só aditivo em rascunho pode ser alterado.'; end if;
    delete from public.contrato_aditivo_itens where aditivo_id = v_id;
  end if;

  insert into public.contrato_aditivo_itens
    (aditivo_id, ordem, item_orcamento_id, eh_novo, descricao, categoria, unidade, quantidade_delta, valor_delta)
  select v_id, (o - 1)::int,
         nullif(l->>'item_orcamento_id', '')::uuid,
         nullif(l->>'item_orcamento_id', '') is null,
         coalesce(nullif(trim(l->>'descricao'), ''), i.descricao),
         coalesce(nullif(l->>'categoria', ''), i.categoria),
         coalesce(nullif(trim(l->>'unidade'), ''), i.unidade),
         nullif(l->>'quantidade_delta', '')::numeric,
         coalesce(nullif(l->>'valor_delta', '')::numeric, 0)
    from jsonb_array_elements(coalesce(p_linhas, '[]'::jsonb)) with ordinality as t(l, o)
    left join public.itens_orcamento i on i.id = nullif(l->>'item_orcamento_id', '')::uuid;

  v_problema := public.fn_aditivo_problema(v_id, false);
  if v_problema is not null then raise exception '%', v_problema; end if;
  return v_id;
end $$;
revoke all on function public.aditivo_salvar(uuid, uuid, text, integer, jsonb) from public, anon;
grant execute on function public.aditivo_salvar(uuid, uuid, text, integer, jsonb) to authenticated;

create or replace function public.aditivo_excluir(p_aditivo_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.fn_exigir_gestao();
  delete from public.contrato_aditivos where id = p_aditivo_id and status = 'Rascunho';
  if not found then raise exception 'Só aditivo em rascunho pode ser excluído.'; end if;
end $$;
revoke all on function public.aditivo_excluir(uuid) from public, anon;
grant execute on function public.aditivo_excluir(uuid) to authenticated;

-- Congela o papel e o estado, gera o token. Reenviar = cancelar e enviar de novo.
create or replace function public.aditivo_enviar(p_aditivo_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  a public.contrato_aditivos;
  v_problema text;
  v_contrato public.contratos;
  v_obra public.projetos;
  v_total numeric(14,2);
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform public.fn_exigir_gestao();
  select * into a from public.contrato_aditivos where id = p_aditivo_id for update;
  if not found or a.status <> 'Rascunho' then raise exception 'Só aditivo em rascunho pode ser enviado.'; end if;
  select * into v_obra from public.projetos where id = a.projeto_id for update;
  -- O contrato é relido no envio: pode ter nascido depois do rascunho.
  a.contrato_id := public.fn_contrato_da_obra(a.projeto_id);
  select * into v_contrato from public.contratos where id = a.contrato_id;

  v_problema := public.fn_aditivo_problema(p_aditivo_id, false);
  if v_problema is not null then raise exception '%', v_problema; end if;

  update public.contrato_aditivo_itens x
     set quantidade_antes = i.quantidade, valor_antes = i.valor_orcado
    from public.itens_orcamento i
   where x.aditivo_id = p_aditivo_id and i.id = x.item_orcamento_id;
  select coalesce(sum(valor_delta), 0) into v_total from public.contrato_aditivo_itens where aditivo_id = p_aditivo_id;

  update public.contrato_aditivos set
    status = 'Enviado', token = v_token, enviado_em = now(), expira_em = v_hoje + 30,
    contrato_id = a.contrato_id, valor_delta = v_total,
    contrato_valor_antes = v_contrato.valor_total, contrato_prazo_antes = v_contrato.prazo_execucao_dias,
    obra_fim_antes = v_obra.data_fim,
    -- O papel do cliente: só preço de venda; nada de custo, fornecedor ou valor contratado.
    documento = jsonb_build_object(
      'numero', a.numero,
      'motivo', a.motivo,
      'prazoDias', a.prazo_dias,
      'emitidoEm', v_hoje,
      'empresa', (select jsonb_build_object('razaoSocial', e.razao_social, 'cnpj', e.cnpj, 'crea', e.crea, 'endereco', e.endereco,
                    'telefone', e.telefone, 'email', e.email, 'site', e.site, 'logoPath', e.logo_path)
                    from public.empresa_config e limit 1),
      'obra', jsonb_build_object('codigo', v_obra.codigo, 'nome', v_obra.nome, 'entregaAntes', v_obra.data_fim,
                    'entregaDepois', v_obra.data_fim + a.prazo_dias),
      'cliente', (select c.nome from public.clientes c where c.id = v_obra.cliente_id),
      'contrato', case when v_contrato.id is null then null else jsonb_build_object(
                    'numero', v_contrato.numero, 'valorAntes', v_contrato.valor_total, 'valorDepois', v_contrato.valor_total + v_total,
                    'prazoAntes', v_contrato.prazo_execucao_dias,
                    'prazoDepois', case when v_contrato.prazo_execucao_dias is null then null else v_contrato.prazo_execucao_dias + a.prazo_dias end) end,
      'valorDelta', v_total,
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object(
                    'descricao', x.descricao, 'unidade', x.unidade, 'novo', x.eh_novo,
                    'quantidadeAntes', x.quantidade_antes, 'quantidadeDelta', x.quantidade_delta,
                    'valorAntes', x.valor_antes, 'valorDelta', x.valor_delta) order by x.ordem), '[]'::jsonb)
                   from public.contrato_aditivo_itens x where x.aditivo_id = p_aditivo_id)
    )
  where id = p_aditivo_id;
  return v_token;
end $$;
revoke all on function public.aditivo_enviar(uuid) from public, anon;
grant execute on function public.aditivo_enviar(uuid) to authenticated;

-- Volta para rascunho: o link antigo deixa de existir.
create or replace function public.aditivo_cancelar_envio(p_aditivo_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.fn_exigir_gestao();
  update public.contrato_aditivos set
    status = 'Rascunho', token = null, enviado_em = null, expira_em = null, documento = null, valor_delta = null,
    contrato_valor_antes = null, contrato_prazo_antes = null, obra_fim_antes = null
   where id = p_aditivo_id and status = 'Enviado';
  if not found then raise exception 'Só aditivo enviado e sem resposta pode voltar a rascunho.'; end if;
  update public.contrato_aditivo_itens set quantidade_antes = null, valor_antes = null where aditivo_id = p_aditivo_id;
end $$;
revoke all on function public.aditivo_cancelar_envio(uuid) from public, anon;
grant execute on function public.aditivo_cancelar_envio(uuid) to authenticated;

-- ------------------------------------------------------------
-- 5. Link público (anon)
-- ------------------------------------------------------------
create or replace function public.fn_aditivo_situacao(a public.contrato_aditivos)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if a.status = 'Aceito' then return 'aceita'; end if;
  if a.status = 'Recusado' then return 'recusada'; end if;
  if a.status <> 'Enviado' then return 'encerrada'; end if;
  if (now() at time zone 'America/Sao_Paulo')::date > a.expira_em then return 'expirada'; end if;
  if public.fn_aditivo_problema(a.id, true) is not null then return 'desatualizada'; end if;
  return 'aberta';
end $$;
revoke all on function public.fn_aditivo_situacao(public.contrato_aditivos) from public, anon, authenticated;

create or replace function public.aditivo_link_ler(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('documento', a.documento, 'situacao', public.fn_aditivo_situacao(a),
    'expiraEm', a.expira_em, 'respondidoEm', a.respondido_em, 'aceiteNome', a.aceite_nome)
  from public.contrato_aditivos a where a.token = p_token;
$$;
revoke all on function public.aditivo_link_ler(text) from public;
grant execute on function public.aditivo_link_ler(text) to anon, authenticated;

create or replace function public.aditivo_link_responder(
  p_token text, p_aceitar boolean, p_nome text, p_documento text default null, p_motivo text default null
) returns text language plpgsql security definer set search_path = public as $$
declare
  a public.contrato_aditivos;
  l record;
  v_situacao text;
  v_doc text := regexp_replace(coalesce(p_documento, ''), '\D', '', 'g');
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_revisao integer;
begin
  select * into a from public.contrato_aditivos where token = p_token for update;
  if not found then raise exception 'Link inválido.'; end if;
  -- Trava a obra ANTES de conferir: ninguém edita os itens entre a conferência e a aplicação.
  perform 1 from public.projetos where id = a.projeto_id for update;
  v_situacao := public.fn_aditivo_situacao(a);
  if v_situacao <> 'aberta' then raise exception 'Este link não aceita mais resposta (%).', v_situacao; end if;
  if coalesce(btrim(p_nome), '') = '' then raise exception 'Informe seu nome.'; end if;
  if p_aceitar and length(v_doc) not in (11, 14) then raise exception 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).'; end if;
  if not p_aceitar and coalesce(btrim(p_motivo), '') = '' then raise exception 'Conte o motivo da recusa.'; end if;

  if p_aceitar then
    -- Obra sem linha de base: a foto de ANTES do aditivo vira o plano original.
    if not exists (select 1 from public.revisoes_plano_obra where projeto_id = a.projeto_id) then
      perform public.fn_foto_plano_obra(a.projeto_id, format('Plano original, antes do aditivo nº %s', a.numero), a.criado_por);
    end if;

    for l in select * from public.contrato_aditivo_itens where aditivo_id = a.id order by ordem loop
      if l.eh_novo then
        -- O gatilho de inserção já registra o acréscimo em alteracoes_orcamento.
        insert into public.itens_orcamento (projeto_id, categoria, descricao, unidade, quantidade, modo_quantitativo, valor_orcado, valor_contratado)
        values (a.projeto_id, l.categoria, l.descricao, l.unidade, l.quantidade_delta,
                case when l.quantidade_delta is null then 'global' else 'fechado' end, l.valor_delta, 0);
      else
        update public.itens_orcamento
           set quantidade = case when l.quantidade_delta is null then quantidade else quantidade + l.quantidade_delta end,
               valor_orcado = valor_orcado + l.valor_delta
         where id = l.item_orcamento_id;
        if l.valor_delta <> 0 then
          insert into public.alteracoes_orcamento (projeto_id, item, descricao, tipo, valor)
          values (a.projeto_id, l.descricao, format('Aditivo nº %s: %s', a.numero, a.motivo),
                  case when l.valor_delta > 0 then 'Aumento' else 'Redução' end, abs(l.valor_delta));
        end if;
      end if;
    end loop;

    if a.contrato_id is not null then
      update public.contratos
         set valor_total = valor_total + a.valor_delta,
             prazo_execucao_dias = case when prazo_execucao_dias is null or a.prazo_dias = 0 then prazo_execucao_dias else prazo_execucao_dias + a.prazo_dias end
       where id = a.contrato_id;
    end if;
    if a.prazo_dias > 0 then
      update public.projetos set data_fim = data_fim + a.prazo_dias where id = a.projeto_id and data_fim is not null;
    end if;

    v_revisao := public.fn_foto_plano_obra(a.projeto_id, format('Aditivo nº %s: %s', a.numero, a.motivo), a.criado_por);
  end if;

  update public.contrato_aditivos set
    status = case when p_aceitar then 'Aceito' else 'Recusado' end,
    respondido_em = now(),
    aceite_nome = left(btrim(p_nome), 200),
    aceite_documento = nullif(v_doc, ''),
    motivo_recusa = case when p_aceitar then null else left(btrim(p_motivo), 2000) end,
    ip = left(coalesce(split_part(v_headers ->> 'x-forwarded-for', ',', 1), v_headers ->> 'x-real-ip'), 100),
    navegador = left(v_headers ->> 'user-agent', 500),
    revisao_numero = v_revisao
  where id = a.id;
  return case when p_aceitar then 'aceita' else 'recusada' end;
end $$;
revoke all on function public.aditivo_link_responder(text, boolean, text, text, text) from public;
grant execute on function public.aditivo_link_responder(text, boolean, text, text, text) to anon, authenticated;
