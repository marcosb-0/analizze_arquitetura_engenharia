-- Traz o preço atual do catálogo para o orçamento, a pedido (nunca sozinho).
-- `p_aplicar` false = só a prévia. Não mexe em ajuste, coeficiente, item avulso
-- nem em preço de componente que foi digitado à mão (diferente da referência).
create or replace function public.proposta_atualizar_precos(p_proposta_id uuid, p_aplicar boolean default false)
returns table (item_id uuid, descricao text, antes numeric, depois numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_status text;
  i record;
  v_depois numeric;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administradores ou gestão podem atualizar os preços de uma proposta.';
  end if;
  select p.status into v_status from public.propostas p where p.id = p_proposta_id for update;
  if v_status is null then raise exception 'Proposta não encontrada.'; end if;
  if v_status <> 'Elaboração' then
    raise exception 'Os preços só podem ser atualizados com a proposta em elaboração.';
  end if;

  for i in
    select ip.id, ip.descricao, ip.catalogo_insumo_id, ip.preco_unitario_base,
           exists (select 1 from public.itens_proposta_composicao c where c.item_proposta_id = ip.id) as composto
      from public.itens_proposta ip
     where ip.proposta_id = p_proposta_id
     order by ip.ordem, ip.id
  loop
    v_depois := null;
    if i.composto then
      select round(sum(c.coeficiente * case
               when c.preco_unitario is not distinct from c.preco_unitario_referencia
                 then coalesce(round(pv.preco, 2), c.preco_unitario)
               else c.preco_unitario end), 2)
        into v_depois
        from public.itens_proposta_composicao c
        left join lateral public.fn_preco_vigente(c.catalogo_insumo_id) pv on true
       where c.item_proposta_id = i.id;
      if p_aplicar then
        update public.itens_proposta_composicao c
           set preco_unitario = round(pv.preco, 2), preco_unitario_referencia = round(pv.preco, 2)
          from public.itens_proposta_composicao c2
          cross join lateral public.fn_preco_vigente(c2.catalogo_insumo_id) pv
         where c.id = c2.id and c.item_proposta_id = i.id and pv.preco is not null
           and c.preco_unitario is not distinct from c.preco_unitario_referencia
           and c.preco_unitario is distinct from round(pv.preco, 2);
      end if;
    elsif i.catalogo_insumo_id is not null then
      select round(pv.preco, 2) into v_depois from public.fn_preco_vigente(i.catalogo_insumo_id) pv;
      if p_aplicar and v_depois is distinct from i.preco_unitario_base and v_depois is not null then
        -- A procedência volta a nulo para o gatilho congelá-la de novo.
        update public.itens_proposta
           set preco_unitario_base = v_depois, preco_nivel = null, preco_fonte_efetiva = null, preco_data_origem = null,
               catalogo_insumo_id = i.catalogo_insumo_id -- redispara o gatilho dos pesos por natureza
         where id = i.id;
      end if;
    end if;

    if v_depois is not null and v_depois is distinct from i.preco_unitario_base then
      item_id := i.id; descricao := i.descricao; antes := i.preco_unitario_base; depois := v_depois;
      return next;
    end if;
  end loop;
end $$;
revoke all on function public.proposta_atualizar_precos(uuid, boolean) from public, anon;
grant execute on function public.proposta_atualizar_precos(uuid, boolean) to authenticated;
