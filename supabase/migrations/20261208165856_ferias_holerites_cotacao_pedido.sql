-- Três peças do plano-abertura-obra.md §7.10–7.12 (08/dez/2026).

-- ── §7.11 Férias (só controle) ───────────────────────────────────────────────
-- Uma linha por período de gozo. O período aquisitivo é o que começa em
-- `aquisitivo_inicio` (aniversário da admissão); saldo, concessivo e direito
-- (CLT art. 130, pelas faltas da chamada) são calculados no cliente. Mesmo
-- recorte de `funcionarios`: admin e gestão escrevem, financeiro lê, campo não vê.
create table public.ferias (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios(id) on delete restrict,
  aquisitivo_inicio date not null,
  inicio date not null,
  dias int not null check (dias between 5 and 30),
  abono_dias int not null default 0 check (abono_dias between 0 and 10),
  observacao text,
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (inicio >= aquisitivo_inicio)
);
create index ferias_funcionario_idx on public.ferias (funcionario_id, aquisitivo_inicio);
alter table public.ferias enable row level security;
create policy leitura_ferias on public.ferias for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy escrita_ferias on public.ferias for all
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao'))
  with check (coalesce(public.fn_current_role(), '') in ('admin', 'gestao'));
revoke all on public.ferias from anon;

-- ── §7.12 Holerites (a contabilidade emite; o app guarda) ────────────────────
-- Um PDF por funcionário por competência (1º dia do mês). Só admin e financeiro:
-- é salário, e é o financeiro quem fecha a folha.
create table public.holerites (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios(id) on delete restrict,
  competencia date not null check (extract(day from competencia) = 1),
  storage_path text not null unique,
  enviado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (funcionario_id, competencia)
);
alter table public.holerites enable row level security;
create policy holerites_admin_financeiro on public.holerites for all
  using (coalesce(public.fn_current_role(), '') in ('admin', 'financeiro'))
  with check (coalesce(public.fn_current_role(), '') in ('admin', 'financeiro'));
revoke all on public.holerites from anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('holerites', 'holerites', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;
create policy holerites_bucket_admin_financeiro on storage.objects for all
  using (bucket_id = 'holerites' and coalesce(public.fn_current_role(), '') in ('admin', 'financeiro'))
  with check (bucket_id = 'holerites' and coalesce(public.fn_current_role(), '') in ('admin', 'financeiro'));

-- ── §7.10 Mapa de concorrência do pedido ─────────────────────────────────────
-- Preço de cada fornecedor para cada item do rascunho. Escolher o vencedor
-- (`pedido_escolher_cotacao`) grava o fornecedor e os preços dele no pedido.
create table public.pedido_cotacoes (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_compra(id) on delete cascade,
  item_id uuid not null references public.pedido_compra_itens(id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores(id),
  preco_unitario numeric(14,2) not null check (preco_unitario >= 0),
  prazo_entrega_dias int check (prazo_entrega_dias >= 0),
  created_at timestamptz not null default now(),
  unique (item_id, fornecedor_id)
);
create index pedido_cotacoes_pedido_idx on public.pedido_cotacoes (pedido_id);
alter table public.pedido_cotacoes enable row level security;
create policy leitura_pedido_cotacoes on public.pedido_cotacoes for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy rascunho_pedido_cotacoes on public.pedido_cotacoes for all
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
         and exists (select 1 from public.pedidos_compra p where p.id = pedido_id and p.situacao = 'Rascunho'))
  with check (coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
         and exists (select 1 from public.pedido_compra_itens i join public.pedidos_compra p on p.id = i.pedido_id
                     where i.id = item_id and i.pedido_id = pedido_id and p.situacao = 'Rascunho'));
revoke all on public.pedido_cotacoes from anon;

create or replace function public.pedido_escolher_cotacao(p_pedido_id uuid, p_fornecedor_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.pedidos_compra; v_faltam int;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administração e gestão escolhem o fornecedor do pedido.';
  end if;
  select * into v from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v.situacao <> 'Rascunho' then raise exception 'Só o rascunho muda de fornecedor.'; end if;
  select count(*) into v_faltam from public.pedido_compra_itens i
   where i.pedido_id = p_pedido_id
     and not exists (select 1 from public.pedido_cotacoes c where c.item_id = i.id and c.fornecedor_id = p_fornecedor_id);
  if v_faltam > 0 then
    raise exception 'Este fornecedor não cotou % item(ns) do pedido.', v_faltam;
  end if;
  update public.pedido_compra_itens i set preco_unitario = c.preco_unitario
    from public.pedido_cotacoes c
   where c.item_id = i.id and c.fornecedor_id = p_fornecedor_id and i.pedido_id = p_pedido_id;
  update public.pedidos_compra set fornecedor_id = p_fornecedor_id where id = p_pedido_id;
end; $$;
revoke execute on function public.pedido_escolher_cotacao(uuid, uuid) from anon, public;
grant execute on function public.pedido_escolher_cotacao(uuid, uuid) to authenticated;
