-- Grupos do orçamento da proposta (um nível só: Fundação, Alvenaria, Elétrica…).
--
-- A categoria de custo diz DO QUE é o gasto; o grupo diz EM QUE PARTE DA OBRA
-- ele entra. Na conversão proposta → obra cada grupo vira uma etapa do
-- cronograma (no cliente, `ConverterObraWizard`), no lugar das 5 etapas-padrão.
--
-- Item sem grupo continua válido ("Sem grupo"): as propostas existentes não
-- precisam de migração de dados.

-- 1. Tabela ----------------------------------------------------------------------
create table public.proposta_grupos (
  id          uuid primary key default gen_random_uuid(),
  proposta_id uuid not null references public.propostas(id) on delete cascade,
  nome        text not null check (length(btrim(nome)) > 0),
  ordem       int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Alvo da FK composta abaixo: o grupo do item tem de ser da MESMA proposta.
  unique (id, proposta_id)
);

create index proposta_grupos_proposta_idx on public.proposta_grupos (proposta_id, ordem);

create trigger trg_proposta_grupos_updated_at
  before update on public.proposta_grupos
  for each row execute function public.fn_set_updated_at();

-- Mesma matriz de itens_proposta (admin + gestão).
alter table public.proposta_grupos enable row level security;

create policy "admin_all_proposta_grupos" on public.proposta_grupos
  for all using (public.fn_current_role() = 'admin')
  with check (public.fn_current_role() = 'admin');

create policy "gestao_all_proposta_grupos" on public.proposta_grupos
  for all using (public.fn_current_role() = 'gestao')
  with check (public.fn_current_role() = 'gestao');

-- 2. O item aponta para o grupo -------------------------------------------------
-- Excluir o grupo devolve os itens a "Sem grupo" (só grupo_id vira null; o
-- proposta_id do item fica).
alter table public.itens_proposta
  add column grupo_id uuid,
  add constraint itens_proposta_grupo_fk
    foreign key (grupo_id, proposta_id)
    references public.proposta_grupos (id, proposta_id)
    on delete set null (grupo_id);

create index itens_proposta_grupo_idx on public.itens_proposta (grupo_id) where grupo_id is not null;

-- Coluna nova no FIM (create or replace view não reordena).
create or replace view public.v_itens_proposta as
 select ip.id,
    ip.proposta_id,
    ip.catalogo_insumo_id,
    ip.descricao,
    ip.unidade,
    ip.categoria,
    ip.quantidade,
    ip.preco_unitario_base,
    ip.ajuste_tipo,
    ip.ajuste_valor,
    ip.ajuste_motivo,
    ip.preco_unitario,
    ip.fornecedor_id,
    ip.observacoes,
    ip.ordem,
    ip.preco_nivel,
    ip.preco_fonte_efetiva,
    ip.preco_data_origem,
    coalesce(c.qtd_componentes, 0::bigint) as qtd_componentes,
    c.custo_composicao,
    coalesce(c.linhas_ajustadas, 0::bigint) as linhas_ajustadas,
    ip.peso_mao_de_obra,
    ip.peso_material,
    ip.peso_terceirizado,
    ip.peso_outros,
    ip.grupo_id
   from itens_proposta ip
     left join lateral (
       select count(*) as qtd_componentes,
              round(sum(pc.coeficiente * pc.preco_unitario), 2) as custo_composicao,
              count(*) filter (where pc.coeficiente_referencia is not null and pc.coeficiente <> pc.coeficiente_referencia
                                  or pc.preco_unitario_referencia is not null and pc.preco_unitario <> pc.preco_unitario_referencia
                                  or pc.coeficiente_referencia is null) as linhas_ajustadas
         from itens_proposta_composicao pc
        where pc.item_proposta_id = ip.id) c on true;

-- 3. A revisão congela o grupo pelo NOME ---------------------------------------
-- Nome e não FK: o grupo pode ser renomeado ou excluído depois, e a revisão
-- registra o que a proposta ERA.
alter table public.itens_revisao_proposta add column grupo_nome text;

create or replace function public.fn_registrar_revisao_proposta(
  p_proposta_id uuid, p_alteracoes text, p_valor numeric default null, p_data date default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_proposta   record;
  v_versao     int;
  v_qtd_itens  int;
  v_valor_itens numeric(14,2);
  v_total      numeric(14,2);
  v_revisao_id uuid;
begin
  select * into v_proposta from public.propostas where id = p_proposta_id for update;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;

  if coalesce(btrim(p_alteracoes), '') = '' then
    raise exception 'Descreva o que mudou nesta revisão.';
  end if;

  select count(*), coalesce(sum(public.fn_valor_contratado_linha(
           round(quantidade * preco_unitario, 2), categoria,
           peso_mao_de_obra, peso_material, peso_terceirizado, peso_outros, v_proposta.modalidade)), 0)
    into v_qtd_itens, v_valor_itens
    from public.itens_proposta
   where proposta_id = p_proposta_id;

  if v_qtd_itens > 0 then
    v_total := round(v_valor_itens * (1 + v_proposta.bdi_percentual / 100.0), 2);
  else
    v_total := coalesce(p_valor, v_proposta.valor_estimado);
    v_valor_itens := 0;
  end if;

  select coalesce(max(versao), 0) + 1 into v_versao
    from public.revisoes_proposta where proposta_id = p_proposta_id;

  insert into public.revisoes_proposta
    (proposta_id, versao, data, valor, valor_itens, bdi_percentual, alteracoes)
  values
    (p_proposta_id, v_versao, coalesce(p_data, current_date), v_total, v_valor_itens,
     v_proposta.bdi_percentual, p_alteracoes)
  returning id into v_revisao_id;

  insert into public.itens_revisao_proposta
    (revisao_id, catalogo_insumo_id, descricao, unidade, categoria, quantidade, preco_unitario, total, ordem, grupo_nome)
  select
    v_revisao_id, i.catalogo_insumo_id, i.descricao, i.unidade, i.categoria, i.quantidade, i.preco_unitario,
    round(i.quantidade * i.preco_unitario, 2), i.ordem, g.nome
  from public.itens_proposta i
  left join public.proposta_grupos g on g.id = i.grupo_id
  where i.proposta_id = p_proposta_id;

  insert into public.secoes_revisao_proposta
    (revisao_id, titulo, corpo, posicao, ordem)
  select v_revisao_id, titulo, corpo, posicao, ordem
    from public.proposta_secoes
   where proposta_id = p_proposta_id;

  if v_qtd_itens = 0 and p_valor is not null then
    update public.propostas set valor_estimado = p_valor where id = p_proposta_id;
  end if;

  return v_revisao_id;
end;
$$;

-- 4. Duplicar leva os grupos ----------------------------------------------------
create or replace function public.fn_duplicar_proposta(p_proposta_id uuid, p_descricao text default null)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_origem  record;
  v_novo_id uuid;
  v_grupo   record;
  v_mapa    jsonb := '{}'::jsonb;   -- grupo antigo -> grupo novo
  v_gid     uuid;
begin
  select * into v_origem from public.propostas where id = p_proposta_id;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;

  insert into public.propostas
    (cliente_id, descricao, valor_manual, bdi_percentual, prazo_execucao_dias, data_validade, status, modalidade)
  values
    (v_origem.cliente_id,
     coalesce(nullif(btrim(p_descricao), ''), v_origem.descricao || ' (cópia)'),
     v_origem.valor_manual,
     v_origem.bdi_percentual,
     v_origem.prazo_execucao_dias,
     null,
     'Elaboração',
     v_origem.modalidade)
  returning id into v_novo_id;

  for v_grupo in
    select id, nome, ordem from public.proposta_grupos where proposta_id = p_proposta_id
  loop
    insert into public.proposta_grupos (proposta_id, nome, ordem)
    values (v_novo_id, v_grupo.nome, v_grupo.ordem)
    returning id into v_gid;
    v_mapa := v_mapa || jsonb_build_object(v_grupo.id::text, v_gid);
  end loop;

  insert into public.itens_proposta
    (proposta_id, catalogo_insumo_id, descricao, unidade, categoria, quantidade,
     preco_unitario_base, ajuste_tipo, ajuste_valor, ajuste_motivo,
     fornecedor_id, observacoes, ordem, grupo_id)
  select
     v_novo_id, catalogo_insumo_id, descricao, unidade, categoria, quantidade,
     preco_unitario_base, ajuste_tipo, ajuste_valor, ajuste_motivo,
     fornecedor_id, observacoes, ordem, (v_mapa ->> grupo_id::text)::uuid
  from public.itens_proposta
  where proposta_id = p_proposta_id;

  delete from public.proposta_secoes where proposta_id = v_novo_id;

  insert into public.proposta_secoes
    (proposta_id, titulo, corpo, posicao, ordem, modelo_id)
  select v_novo_id, titulo, corpo, posicao, ordem, modelo_id
    from public.proposta_secoes
   where proposta_id = p_proposta_id;

  return v_novo_id;
end;
$$;
