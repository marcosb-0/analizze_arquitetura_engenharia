-- P1/P2: duplicar leva composição, cronograma dos grupos e apresentação do documento.
create or replace function public.fn_duplicar_proposta(p_proposta_id uuid, p_descricao text default null)
returns uuid
language plpgsql
set search_path to 'public'
as $function$
declare
  v_origem  record;
  v_novo_id uuid;
  v_grupo   record;
  v_item    record;
  v_mapa    jsonb := '{}'::jsonb;
  v_gid     uuid;
  v_iid     uuid;
begin
  select * into v_origem from public.propostas where id = p_proposta_id;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;

  insert into public.propostas
    (cliente_id, descricao, valor_manual, bdi_percentual, bdi_composicao, prazo_execucao_dias, data_validade, status, modalidade, tipo_obra, endereco_obra, area_m2, categoria_obra, nome_obra, endereco_obra_partes, apresentacao_documento, bdi_visivel_pdf)
  values
    (v_origem.cliente_id,
     coalesce(nullif(btrim(p_descricao), ''), v_origem.descricao || ' (cópia)'),
     v_origem.valor_manual,
     v_origem.bdi_percentual,
     v_origem.bdi_composicao,
     v_origem.prazo_execucao_dias,
     null,
     'Elaboração',
     v_origem.modalidade,
     v_origem.tipo_obra,
     v_origem.endereco_obra,
     v_origem.area_m2,
     v_origem.categoria_obra,
     v_origem.nome_obra,
     v_origem.endereco_obra_partes,
     v_origem.apresentacao_documento,
     v_origem.bdi_visivel_pdf)
  returning id into v_novo_id;

  for v_grupo in
    select * from public.proposta_grupos where proposta_id = p_proposta_id
  loop
    insert into public.proposta_grupos (proposta_id, nome, ordem, equipe, duracao_dias, inicio_dia)
    values (v_novo_id, v_grupo.nome, v_grupo.ordem, v_grupo.equipe, v_grupo.duracao_dias, v_grupo.inicio_dia)
    returning id into v_gid;
    v_mapa := v_mapa || jsonb_build_object(v_grupo.id::text, v_gid);
  end loop;

  -- Um a um, para saber de qual item veio cada composição.
  for v_item in
    select * from public.itens_proposta where proposta_id = p_proposta_id
  loop
    insert into public.itens_proposta
      (proposta_id, catalogo_insumo_id, descricao, unidade, categoria, quantidade,
       preco_unitario_base, ajuste_tipo, ajuste_valor, ajuste_motivo,
       fornecedor_id, observacoes, ordem, grupo_id)
    values
      (v_novo_id, v_item.catalogo_insumo_id, v_item.descricao, v_item.unidade, v_item.categoria, v_item.quantidade,
       v_item.preco_unitario_base, v_item.ajuste_tipo, v_item.ajuste_valor, v_item.ajuste_motivo,
       v_item.fornecedor_id, v_item.observacoes, v_item.ordem, (v_mapa ->> v_item.grupo_id::text)::uuid)
    returning id into v_iid;

    -- O gatilho da composição recalcula preço e pesos por natureza da cópia.
    insert into public.itens_proposta_composicao
      (item_proposta_id, catalogo_insumo_id, descricao, unidade, categoria,
       coeficiente, coeficiente_referencia, preco_unitario, preco_unitario_referencia, ordem)
    select v_iid, catalogo_insumo_id, descricao, unidade, categoria,
       coeficiente, coeficiente_referencia, preco_unitario, preco_unitario_referencia, ordem
      from public.itens_proposta_composicao
     where item_proposta_id = v_item.id;
  end loop;

  delete from public.proposta_secoes where proposta_id = v_novo_id;

  insert into public.proposta_secoes
    (proposta_id, titulo, corpo, posicao, ordem, modelo_id)
  select v_novo_id, titulo, corpo, posicao, ordem, modelo_id
    from public.proposta_secoes
   where proposta_id = p_proposta_id;

  return v_novo_id;
end;
$function$;

-- E1: fora de Elaboração, o conteúdo da proposta não muda. Para mudar, "Revisar proposta".
-- `pg_trigger_depth() = 0` deixa passar o que o próprio banco faz (cascata, set null, recálculo).
-- Aditivo fica de fora: o cliente lê a cópia gravada no aditivo, não este orçamento.
create or replace function public.fn_proposta_conteudo_trava()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_linhas jsonb[] := '{}';
  v_ids uuid[];
  v_numero text;
  v_status text;
begin
  if tg_op <> 'INSERT' then v_linhas := v_linhas || to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_linhas := v_linhas || to_jsonb(new); end if;

  if tg_table_name = 'itens_proposta_composicao' then
    select array_agg(i.proposta_id) into v_ids
      from unnest(v_linhas) l
      join public.itens_proposta i on i.id = (l ->> 'item_proposta_id')::uuid;
  else
    select array_agg((l ->> 'proposta_id')::uuid) into v_ids from unnest(v_linhas) l;
  end if;

  select p.numero, p.status into v_numero, v_status
    from public.propostas p
   where p.id = any(v_ids) and p.status <> 'Elaboração' and p.aditivo_obra_id is null
   limit 1;
  if found then
    raise exception 'A proposta % está "%": orçamento e descritivo só mudam em Elaboração. Use "Revisar proposta".', v_numero, v_status;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

create trigger trg_itens_proposta_trava before insert or update or delete on public.itens_proposta
  for each row when (pg_trigger_depth() = 0) execute function public.fn_proposta_conteudo_trava();
create trigger trg_itens_composicao_trava before insert or update or delete on public.itens_proposta_composicao
  for each row when (pg_trigger_depth() = 0) execute function public.fn_proposta_conteudo_trava();
create trigger trg_proposta_grupos_trava before insert or update or delete on public.proposta_grupos
  for each row when (pg_trigger_depth() = 0) execute function public.fn_proposta_conteudo_trava();
create trigger trg_proposta_secoes_trava before insert or update or delete on public.proposta_secoes
  for each row when (pg_trigger_depth() = 0) execute function public.fn_proposta_conteudo_trava();

create or replace function public.fn_propostas_trava_edicao()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  raise exception 'A proposta % está "%": seus dados só mudam em Elaboração. Use "Revisar proposta".', old.numero, old.status;
end;
$function$;

create trigger trg_propostas_trava_edicao before update on public.propostas
  for each row when (
    pg_trigger_depth() = 0 and old.status <> 'Elaboração' and old.aditivo_obra_id is null
    and (old.cliente_id, old.descricao, old.valor_manual, old.bdi_percentual, old.bdi_composicao,
         old.prazo_execucao_dias, old.data_validade, old.modalidade, old.tipo_obra, old.endereco_obra,
         old.area_m2, old.categoria_obra, old.nome_obra, old.endereco_obra_partes)
        is distinct from
        (new.cliente_id, new.descricao, new.valor_manual, new.bdi_percentual, new.bdi_composicao,
         new.prazo_execucao_dias, new.data_validade, new.modalidade, new.tipo_obra, new.endereco_obra,
         new.area_m2, new.categoria_obra, new.nome_obra, new.endereco_obra_partes)
  ) execute function public.fn_propostas_trava_edicao();

revoke execute on function public.fn_proposta_conteudo_trava() from public, anon, authenticated;
revoke execute on function public.fn_propostas_trava_edicao() from public, anon, authenticated;
