-- RDO: diário de obra (docs/plano-abertura-obra.md §7.8).
-- Um relatório por obra por dia. Campo (na equipe da obra), admin e gestão
-- escrevem o rascunho; só admin e gestão fecham (`rdo_fechar`). Fechado não muda:
-- as policies de escrita só alcançam o rascunho, e a situação não tem grant de coluna.
--
-- Efetivo, equipamentos e atividades são listas jsonb dentro do RDO: são lidos e
-- fechados sempre juntos com ele, e nenhuma consulta os cruza entre RDOs.
--   efetivo:      [{"funcao": text, "quantidade": int, "tipo": "Própria"|"Terceirizada"}]
--   equipamentos: [{"nome": text, "quantidade": int}]
--   atividades:   [{"descricao": text, "etapa_id": uuid|null}]
-- shortcut: o banco só garante que são listas; o formato é do cliente. Virar tabela se algum relatório precisar cruzar.

create table public.rdos (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  data date not null,
  clima_manha text check (clima_manha in ('Ensolarado', 'Nublado', 'Chuvoso', 'Impraticável')),
  clima_tarde text check (clima_tarde in ('Ensolarado', 'Nublado', 'Chuvoso', 'Impraticável')),
  efetivo jsonb not null default '[]' check (jsonb_typeof(efetivo) = 'array'),
  equipamentos jsonb not null default '[]' check (jsonb_typeof(equipamentos) = 'array'),
  atividades jsonb not null default '[]' check (jsonb_typeof(atividades) = 'array'),
  ocorrencias text,
  situacao text not null default 'Rascunho' check (situacao in ('Rascunho', 'Fechado')),
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  fechado_por uuid references public.profiles(id) on delete set null,
  fechado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (projeto_id, data)
);
create trigger trg_set_updated_at before update on public.rdos
  for each row execute function public.fn_set_updated_at();

create table public.rdo_fotos (
  id uuid primary key default gen_random_uuid(),
  rdo_id uuid not null references public.rdos(id) on delete cascade,
  storage_path text not null unique,
  legenda text,
  tirada_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index rdo_fotos_rdo_idx on public.rdo_fotos (rdo_id);

-- Quem escreve no RDO desta obra: admin, gestão, ou campo na equipe dela.
create or replace function public.fn_pode_escrever_rdo(p_projeto_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
      or (coalesce(public.fn_current_role(), '') = 'campo' and public.fn_has_projeto_access(p_projeto_id));
$$;
revoke execute on function public.fn_pode_escrever_rdo(uuid) from anon, public;
grant execute on function public.fn_pode_escrever_rdo(uuid) to authenticated;

alter table public.rdos enable row level security;
alter table public.rdo_fotos enable row level security;

create policy leitura_rdos on public.rdos for select
  using (public.fn_has_projeto_access(projeto_id));
create policy rascunho_insert_rdos on public.rdos for insert
  with check (public.fn_pode_escrever_rdo(projeto_id) and situacao = 'Rascunho' and data <= public.fn_hoje_empresa());
create policy rascunho_update_rdos on public.rdos for update
  using (public.fn_pode_escrever_rdo(projeto_id) and situacao = 'Rascunho')
  with check (situacao = 'Rascunho');
create policy rascunho_delete_rdos on public.rdos for delete
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao') and situacao = 'Rascunho');

create policy leitura_rdo_fotos on public.rdo_fotos for select
  using (exists (select 1 from public.rdos r where r.id = rdo_id and public.fn_has_projeto_access(r.projeto_id)));
create policy rascunho_insert_rdo_fotos on public.rdo_fotos for insert
  with check (tirada_por = auth.uid() and exists (select 1 from public.rdos r
    where r.id = rdo_id and r.situacao = 'Rascunho' and public.fn_pode_escrever_rdo(r.projeto_id)));
create policy rascunho_delete_rdo_fotos on public.rdo_fotos for delete
  using (exists (select 1 from public.rdos r
    where r.id = rdo_id and r.situacao = 'Rascunho' and public.fn_pode_escrever_rdo(r.projeto_id)));

-- Situação, fechamento e autoria só pelo banco.
revoke all on public.rdos, public.rdo_fotos from anon;
revoke insert, update on public.rdos from authenticated;
grant insert (projeto_id, data, clima_manha, clima_tarde, efetivo, equipamentos, atividades, ocorrencias)
  on public.rdos to authenticated;
grant update (clima_manha, clima_tarde, efetivo, equipamentos, atividades, ocorrencias)
  on public.rdos to authenticated;
revoke update on public.rdo_fotos from authenticated;

create or replace function public.rdo_fechar(p_rdo_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.rdos;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administração e gestão fecham o diário de obra.';
  end if;
  select * into v from public.rdos where id = p_rdo_id for update;
  if not found then raise exception 'RDO não encontrado.'; end if;
  if v.situacao <> 'Rascunho' then raise exception 'Este RDO já está fechado.'; end if;
  update public.rdos set situacao = 'Fechado', fechado_por = auth.uid(), fechado_em = now() where id = p_rdo_id;
end; $$;
revoke execute on function public.rdo_fechar(uuid) from anon, public;
grant execute on function public.rdo_fechar(uuid) to authenticated;

-- Fotos: <projeto_id>/<rdo_id>/<arquivo>, privadas, como as da medição.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rdo-fotos', 'rdo-fotos', false, 20971520, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy rdo_fotos_bucket_read on storage.objects for select
  using (bucket_id = 'rdo-fotos' and public.fn_has_projeto_access(((storage.foldername(name))[1])::uuid));
create policy rdo_fotos_bucket_insert on storage.objects for insert
  with check (bucket_id = 'rdo-fotos' and public.fn_pode_escrever_rdo(((storage.foldername(name))[1])::uuid));
-- shortcut: só admin/gestão apagam o arquivo; a foto que o campo tira do rascunho deixa o arquivo órfão. Limpar por rotina se pesar.
create policy rdo_fotos_bucket_delete on storage.objects for delete
  using (bucket_id = 'rdo-fotos' and coalesce(public.fn_current_role(), '') in ('admin', 'gestao'));
