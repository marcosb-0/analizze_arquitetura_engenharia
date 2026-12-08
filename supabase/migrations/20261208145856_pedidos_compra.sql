-- Compras da obra (docs/plano-abertura-obra.md §7.6).
-- Pedido por obra; o campo registra o recebimento sem ver preço; quem lê o
-- financeiro (admin, financeiro) lança cada recebimento como despesa, como a
-- medição é faturada. O pedido emitido é o compromisso: a Controladoria soma o
-- saldo não recebido (v_pedidos_saldo).

create sequence if not exists public.pedidos_compra_numero_seq;
grant usage on sequence public.pedidos_compra_numero_seq to authenticated;

create table public.pedidos_compra (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.projetos(id) on delete cascade,
  fornecedor_id uuid references public.fornecedores(id),
  numero text not null unique
    default ('PC-' || lpad(nextval('public.pedidos_compra_numero_seq')::text, 4, '0')),
  data date not null default current_date,
  previsao_entrega date,
  situacao text not null default 'Rascunho'
    check (situacao in ('Rascunho', 'Emitido', 'Recebido parcial', 'Recebido', 'Cancelado')),
  observacoes text,
  motivo_cancelamento text,
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pedidos_compra_projeto_idx on public.pedidos_compra (projeto_id);
create trigger trg_set_updated_at before update on public.pedidos_compra
  for each row execute function public.fn_set_updated_at();

create table public.pedido_compra_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_compra(id) on delete cascade,
  catalogo_insumo_id uuid references public.catalogo_insumos(id) on delete set null,
  descricao text not null check (length(trim(descricao)) > 0),
  unidade text not null,
  quantidade numeric(14,3) not null check (quantidade > 0),
  preco_unitario numeric(14,2) not null check (preco_unitario >= 0),
  quantidade_recebida numeric(14,3) not null default 0
    check (quantidade_recebida >= 0 and quantidade_recebida <= quantidade),
  ordem int not null default 0,
  created_at timestamptz not null default now()
);
create index pedido_compra_itens_pedido_idx on public.pedido_compra_itens (pedido_id);

create table public.pedido_recebimentos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_compra(id) on delete cascade,
  data date not null default current_date,
  observacoes text,
  recebido_por uuid references public.profiles(id) on delete set null default auth.uid(),
  -- Nulo = recebido e ainda não lançado como despesa.
  lancamento_id uuid unique references public.lancamentos_financeiros(id) on delete set null,
  created_at timestamptz not null default now()
);
create index pedido_recebimentos_pedido_idx on public.pedido_recebimentos (pedido_id);

create table public.pedido_recebimento_itens (
  recebimento_id uuid not null references public.pedido_recebimentos(id) on delete cascade,
  item_id uuid not null references public.pedido_compra_itens(id) on delete cascade,
  quantidade numeric(14,3) not null check (quantidade > 0),
  primary key (recebimento_id, item_id)
);

-- ── Acesso ───────────────────────────────────────────────────────────────────
-- Leitura: admin, gestão e financeiro. O campo não lê as tabelas (preço); usa
-- `pedidos_a_receber`. Escrita direta só no rascunho, por admin e gestão; as
-- transições (emitir, receber, lançar, cancelar) são RPC.
alter table public.pedidos_compra enable row level security;
alter table public.pedido_compra_itens enable row level security;
alter table public.pedido_recebimentos enable row level security;
alter table public.pedido_recebimento_itens enable row level security;

create policy leitura_pedidos_compra on public.pedidos_compra for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy rascunho_insert_pedidos_compra on public.pedidos_compra for insert
  with check (coalesce(public.fn_current_role(), '') in ('admin', 'gestao') and situacao = 'Rascunho');
create policy rascunho_update_pedidos_compra on public.pedidos_compra for update
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao') and situacao = 'Rascunho')
  with check (situacao = 'Rascunho');
create policy rascunho_delete_pedidos_compra on public.pedidos_compra for delete
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao') and situacao = 'Rascunho');

create policy leitura_pedido_compra_itens on public.pedido_compra_itens for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy rascunho_all_pedido_compra_itens on public.pedido_compra_itens for all
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
         and exists (select 1 from public.pedidos_compra p where p.id = pedido_id and p.situacao = 'Rascunho'))
  with check (coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
         and exists (select 1 from public.pedidos_compra p where p.id = pedido_id and p.situacao = 'Rascunho')
         and quantidade_recebida = 0);

create policy leitura_pedido_recebimentos on public.pedido_recebimentos for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));
create policy leitura_pedido_recebimento_itens on public.pedido_recebimento_itens for select
  using (coalesce(public.fn_current_role(), '') in ('admin', 'gestao', 'financeiro'));

-- A situação e o número só mudam pelo banco: sem grant de coluna, nem o rascunho os altera.
revoke all on public.pedidos_compra, public.pedido_compra_itens,
  public.pedido_recebimentos, public.pedido_recebimento_itens from anon;
revoke update on public.pedidos_compra from authenticated;
grant update (fornecedor_id, data, previsao_entrega, observacoes) on public.pedidos_compra to authenticated;
revoke insert, update, delete on public.pedido_recebimentos, public.pedido_recebimento_itens from authenticated;

-- ── Transições ───────────────────────────────────────────────────────────────
create or replace function public.pedido_emitir(p_pedido_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v public.pedidos_compra;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administração e gestão emitem pedidos de compra.';
  end if;
  select * into v from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v.situacao <> 'Rascunho' then raise exception 'Só um rascunho pode ser emitido (situação atual: %).', v.situacao; end if;
  if v.fornecedor_id is null then raise exception 'Escolha o fornecedor antes de emitir.'; end if;
  if not exists (select 1 from public.pedido_compra_itens where pedido_id = p_pedido_id) then
    raise exception 'O pedido não tem itens.';
  end if;
  update public.pedidos_compra set situacao = 'Emitido' where id = p_pedido_id;
end; $$;

create or replace function public.pedido_cancelar(p_pedido_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.pedidos_compra;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administração e gestão cancelam pedidos de compra.';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo do cancelamento.'; end if;
  select * into v from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v.situacao <> 'Emitido' then
    raise exception 'Só um pedido emitido e sem recebimento pode ser cancelado (situação atual: %). Rascunho se exclui.', v.situacao;
  end if;
  update public.pedidos_compra set situacao = 'Cancelado', motivo_cancelamento = btrim(p_motivo) where id = p_pedido_id;
end; $$;

-- p_itens: [{"item_id": uuid, "quantidade": numeric}, ...]
create or replace function public.pedido_receber(p_pedido_id uuid, p_data date, p_itens jsonb, p_observacoes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v public.pedidos_compra;
  v_rec uuid;
  v_linha jsonb;
  v_item public.pedido_compra_itens;
  v_qtd numeric;
begin
  select * into v from public.pedidos_compra where id = p_pedido_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if not (coalesce(public.fn_current_role(), '') in ('admin', 'gestao')
          or (coalesce(public.fn_current_role(), '') = 'campo' and public.fn_has_projeto_access(v.projeto_id))) then
    raise exception 'Sem permissão para registrar recebimento nesta obra.';
  end if;
  if v.situacao not in ('Emitido', 'Recebido parcial') then
    raise exception 'Este pedido não está aguardando entrega (situação atual: %).', v.situacao;
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Informe ao menos um item recebido.';
  end if;

  insert into public.pedido_recebimentos (pedido_id, data, observacoes)
  values (p_pedido_id, coalesce(p_data, current_date), nullif(btrim(coalesce(p_observacoes, '')), ''))
  returning id into v_rec;

  for v_linha in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_linha->>'quantidade')::numeric;
    if v_qtd is null or v_qtd <= 0 then continue; end if;
    select * into v_item from public.pedido_compra_itens
     where id = (v_linha->>'item_id')::uuid and pedido_id = p_pedido_id for update;
    if not found then raise exception 'Item não pertence a este pedido.'; end if;
    if v_item.quantidade_recebida + v_qtd > v_item.quantidade then
      raise exception '"%" recebe no máximo % %.', v_item.descricao, v_item.quantidade - v_item.quantidade_recebida, v_item.unidade;
    end if;
    update public.pedido_compra_itens set quantidade_recebida = quantidade_recebida + v_qtd where id = v_item.id;
    insert into public.pedido_recebimento_itens (recebimento_id, item_id, quantidade) values (v_rec, v_item.id, v_qtd);
  end loop;

  if not exists (select 1 from public.pedido_recebimento_itens where recebimento_id = v_rec) then
    raise exception 'Informe ao menos um item recebido.';
  end if;

  update public.pedidos_compra set situacao = case
    when exists (select 1 from public.pedido_compra_itens where pedido_id = p_pedido_id and quantidade_recebida < quantidade)
    then 'Recebido parcial' else 'Recebido' end
  where id = p_pedido_id;
  return v_rec;
end; $$;

create or replace function public.pedido_recebimento_lancar(p_recebimento_id uuid, p_conta_id uuid, p_vencimento date)
returns public.lancamentos_financeiros language plpgsql security definer set search_path = public as $$
declare
  v_rec public.pedido_recebimentos;
  v_ped public.pedidos_compra;
  v_valor numeric;
  v_centro uuid;
  v_lanc public.lancamentos_financeiros;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'financeiro') then
    raise exception 'Apenas administração e financeiro lançam compras no financeiro.';
  end if;
  select * into v_rec from public.pedido_recebimentos where id = p_recebimento_id for update;
  if not found then raise exception 'Recebimento não encontrado.'; end if;
  if v_rec.lancamento_id is not null then raise exception 'Este recebimento já foi lançado.'; end if;
  if not exists (select 1 from public.contas_financeiras where id = p_conta_id) then
    raise exception 'Conta financeira não encontrada.';
  end if;
  select * into v_ped from public.pedidos_compra where id = v_rec.pedido_id;
  select round(sum(ri.quantidade * i.preco_unitario), 2) into v_valor
    from public.pedido_recebimento_itens ri join public.pedido_compra_itens i on i.id = ri.item_id
   where ri.recebimento_id = p_recebimento_id;
  if coalesce(v_valor, 0) <= 0 then raise exception 'Este recebimento não tem valor a lançar.'; end if;
  select id into v_centro from public.centros_custo where projeto_id = v_ped.projeto_id;
  if v_centro is null then raise exception 'Esta obra não tem centro de custo.'; end if;

  insert into public.lancamentos_financeiros
    (tipo, descricao, valor, data, data_vencimento, categoria, pago, conta_id, centro_custo_id, fornecedor_id)
  values
    ('Despesa', 'Compra ' || v_ped.numero || ' — recebimento de ' || to_char(v_rec.data, 'DD/MM/YYYY'),
     v_valor, v_rec.data, coalesce(p_vencimento, v_rec.data), 'Fornecedores', false, p_conta_id, v_centro, v_ped.fornecedor_id)
  returning * into v_lanc;
  update public.pedido_recebimentos set lancamento_id = v_lanc.id where id = p_recebimento_id;
  return v_lanc;
end; $$;

-- O campo vê o que espera entrega, sem preço.
create or replace function public.pedidos_a_receber(p_projeto_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.fn_has_projeto_access(p_projeto_id) then
    raise exception 'Sem acesso a esta obra.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'numero', p.numero, 'situacao', p.situacao, 'previsao_entrega', p.previsao_entrega,
      'fornecedor', f.empresa,
      'itens', (select jsonb_agg(jsonb_build_object(
          'id', i.id, 'descricao', i.descricao, 'unidade', i.unidade,
          'quantidade', i.quantidade, 'quantidade_recebida', i.quantidade_recebida) order by i.ordem, i.created_at)
        from public.pedido_compra_itens i where i.pedido_id = p.id)
    ) order by p.data, p.numero)
    from public.pedidos_compra p left join public.fornecedores f on f.id = p.fornecedor_id
    where p.projeto_id = p_projeto_id and p.situacao in ('Emitido', 'Recebido parcial')
  ), '[]'::jsonb);
end; $$;

revoke execute on function public.pedido_emitir(uuid), public.pedido_cancelar(uuid, text),
  public.pedido_receber(uuid, date, jsonb, text), public.pedido_recebimento_lancar(uuid, uuid, date),
  public.pedidos_a_receber(uuid) from anon, public;
grant execute on function public.pedido_emitir(uuid), public.pedido_cancelar(uuid, text),
  public.pedido_receber(uuid, date, jsonb, text), public.pedido_recebimento_lancar(uuid, uuid, date),
  public.pedidos_a_receber(uuid) to authenticated;

-- Compromisso = saldo não recebido do pedido emitido (Controladoria).
create view public.v_pedidos_saldo with (security_invoker = true) as
select p.id, p.projeto_id, p.numero, p.data,
       round(sum((i.quantidade - i.quantidade_recebida) * i.preco_unitario), 2) as saldo
  from public.pedidos_compra p join public.pedido_compra_itens i on i.pedido_id = p.id
 where p.situacao in ('Emitido', 'Recebido parcial')
 group by p.id;
revoke all on public.v_pedidos_saldo from anon;
