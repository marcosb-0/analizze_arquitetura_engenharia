-- ============================================================
-- CRONOGRAMA NA PROPOSTA (plano-abertura-obra.md, §7.1)
-- ============================================================
-- Cada grupo do orçamento da proposta ganha equipe, duração e início em dias
-- corridos. A duração é CALCULADA no cliente (HH ÷ capacidade da equipe); as
-- colunas guardam só as entradas e o ajuste manual:
--   * equipe        — quantas pessoas executam o grupo;
--   * duracao_dias  — ajuste manual; null = a calculada pelo HH;
--   * inicio_dia    — dia corrido em que começa (1 = início da obra); null = logo
--                     depois do grupo anterior, pela ordem.

alter table public.proposta_grupos
  add column equipe int check (equipe is null or equipe > 0),
  add column duracao_dias int check (duracao_dias is null or duracao_dias > 0),
  add column inicio_dia int check (inicio_dia is null or inicio_dia > 0);

-- HH previsto de cada grupo da proposta. Fonte por item, nesta ordem:
--   1. a composição ADAPTADA da proposta (`itens_proposta_composicao`), que é a que
--      precificou o item; componente que é composição do catálogo desce a árvore;
--   2. sem composição própria, a árvore do insumo do catálogo;
--   3. insumo sem árvore: ele mesmo (um "Pedreiro — h" lançado direto).
-- Conta como HH a folha de categoria 'Mão de Obra' em unidade de hora, o mesmo
-- filtro de `etapa_hh`.
-- shortcut: na obra, `etapa_hh` lê `insumos_projeto` e o catálogo, não a composição
-- adaptada; se a proposta mexeu em coeficiente, os dois HH divergem. Unificar
-- quando a composição adaptada passar para a obra.
create or replace function public.proposta_hh_por_grupo(p_proposta_id uuid)
 returns table(grupo_id uuid, hh_total numeric, itens integer, itens_sem_hh integer)
 language plpgsql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Sem permissão para calcular o HH desta proposta.';
  end if;

  return query
  with itens as (
    select ip.id, ip.grupo_id, ip.quantidade, ip.catalogo_insumo_id,
           exists (select 1 from public.itens_proposta_composicao c where c.item_proposta_id = ip.id) as tem_comp
      from public.itens_proposta ip
     where ip.proposta_id = p_proposta_id
  ),
  -- Candidatas a folha, já multiplicadas pela quantidade do item.
  linhas as (
    -- 1a. componente da composição adaptada que é composição do catálogo: desce.
    select i.id as item_id, f.categoria, f.unidade, i.quantidade * c.coeficiente * arv.coef_acumulado as qtd
      from itens i
      join public.itens_proposta_composicao c on c.item_proposta_id = i.id
      cross join lateral public.fn_composicao_arvore(c.catalogo_insumo_id) arv
      join public.catalogo_insumos f on f.id = arv.insumo_id
     where i.tem_comp and arv.eh_folha
    union all
    -- 1b. componente simples da composição adaptada: a própria linha.
    select i.id, c.categoria, c.unidade, i.quantidade * c.coeficiente
      from itens i
      join public.itens_proposta_composicao c on c.item_proposta_id = i.id
     where i.tem_comp
       and not exists (select 1 from public.composicao_itens ci where ci.composicao_id = c.catalogo_insumo_id)
    union all
    -- 2. sem composição própria: a árvore do catálogo.
    select i.id, f.categoria, f.unidade, i.quantidade * arv.coef_acumulado
      from itens i
      cross join lateral public.fn_composicao_arvore(i.catalogo_insumo_id) arv
      join public.catalogo_insumos f on f.id = arv.insumo_id
     where not i.tem_comp and arv.eh_folha
    union all
    -- 3. insumo sem árvore: ele mesmo.
    select i.id, f.categoria, f.unidade, i.quantidade
      from itens i
      join public.catalogo_insumos f on f.id = i.catalogo_insumo_id
     where not i.tem_comp
       and not exists (select 1 from public.composicao_itens ci where ci.composicao_id = i.catalogo_insumo_id)
  ),
  por_item as (
    select i.id, i.grupo_id,
           coalesce(sum(l.qtd) filter (where l.categoria = 'Mão de Obra' and public.fn_unidade_e_hora(l.unidade)), 0) as hh
      from itens i
      left join linhas l on l.item_id = i.id
     group by i.id, i.grupo_id
  )
  select p.grupo_id,
         round(sum(p.hh), 2),
         count(*)::int,
         count(*) filter (where p.hh = 0)::int
    from por_item p
   group by p.grupo_id;
end;
$function$;

revoke all on function public.proposta_hh_por_grupo(uuid) from public;
grant execute on function public.proposta_hh_por_grupo(uuid) to authenticated;
