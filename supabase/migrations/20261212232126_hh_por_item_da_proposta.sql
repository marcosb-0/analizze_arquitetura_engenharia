-- HH por ITEM da proposta: o cronograma precisa apontar qual item está sem HH.
-- A conta é a de `proposta_hh_por_grupo`, que passa a ser só a soma desta.
create or replace function public.proposta_hh_por_item(p_proposta_id uuid)
 returns table(item_id uuid, grupo_id uuid, hh numeric)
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
  select p.id, p.grupo_id, p.hh::numeric from por_item p;
end;
$function$;

revoke all on function public.proposta_hh_por_item(uuid) from public, anon;
grant execute on function public.proposta_hh_por_item(uuid) to authenticated;

-- A checagem de papel fica em `proposta_hh_por_item`, chamada aqui dentro.
create or replace function public.proposta_hh_por_grupo(p_proposta_id uuid)
 returns table(grupo_id uuid, hh_total numeric, itens integer, itens_sem_hh integer)
 language sql
 stable
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select h.grupo_id, round(sum(h.hh), 2), count(*)::int, count(*) filter (where h.hh = 0)::int
    from public.proposta_hh_por_item(p_proposta_id) h
   group by h.grupo_id;
$function$;
