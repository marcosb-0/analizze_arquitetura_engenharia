-- O antigo `tipo_obra` (Residencial, Comercial…) era a CATEGORIA. `tipo_obra`
-- passa a ser o que se faz (Obra nova, Reforma…). Proposta ganha nome da obra e
-- endereço em partes; `endereco_obra` segue como o texto composto delas.
alter table public.projetos drop constraint projetos_tipo_obra_check;
alter table public.propostas drop constraint propostas_tipo_obra_check;

alter table public.projetos
  add column categoria_obra text check (categoria_obra in ('Residencial', 'Comercial', 'Industrial', 'Institucional', 'Infraestrutura', 'Outro'));
alter table public.propostas
  add column categoria_obra text check (categoria_obra in ('Residencial', 'Comercial', 'Industrial', 'Institucional', 'Infraestrutura', 'Outro')),
  add column nome_obra text,
  add column endereco_obra_partes jsonb;

update public.projetos set categoria_obra = nullif(tipo_obra, 'Reforma'), tipo_obra = case tipo_obra when 'Reforma' then 'Reforma' end where tipo_obra is not null;
update public.propostas set categoria_obra = nullif(tipo_obra, 'Reforma'), tipo_obra = case tipo_obra when 'Reforma' then 'Reforma' end where tipo_obra is not null;

alter table public.projetos add constraint projetos_tipo_obra_check check (tipo_obra in ('Obra nova', 'Reforma', 'Ampliação', 'Retrofit', 'Manutenção', 'Restauração', 'Demolição', 'Adequação', 'Infraestrutura', 'Urbanização'));
alter table public.propostas add constraint propostas_tipo_obra_check check (tipo_obra in ('Obra nova', 'Reforma', 'Ampliação', 'Retrofit', 'Manutenção', 'Restauração', 'Demolição', 'Adequação', 'Infraestrutura', 'Urbanização'));

-- Colunas novas no fim; o `with` é repetido porque o replace zera as opções da view.
create or replace view public.v_propostas with (security_invoker = true) as
 SELECT p.id, p.numero, p.cliente_id, p.descricao, p.valor_estimado, p.data_validade, p.status,
    p.created_at, p.updated_at, p.bdi_percentual, p.valor_manual, p.data_envio, p.motivo_rejeicao,
    p.bdi_visivel_pdf, p.prazo_execucao_dias,
    COALESCE(i.qtd_itens, (0)::bigint) AS qtd_itens,
    COALESCE(i.valor_itens, (0)::numeric) AS valor_itens,
    round((COALESCE(i.valor_itens, (0)::numeric) * ((1)::numeric + (p.bdi_percentual / 100.0))), 2) AS valor_calculado,
    COALESCE(s.qtd_secoes, (0)::bigint) AS qtd_secoes,
    p.apresentacao_documento, p.modalidade,
    COALESCE(i.valor_itens_completo, (0)::numeric) AS valor_itens_completo,
    p.bdi_composicao, p.aditivo_obra_id, p.aditivo_id,
    p.tipo_obra, p.endereco_obra, p.area_m2,
    p.categoria_obra, p.nome_obra, p.endereco_obra_partes
   FROM ((propostas p
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_itens,
            sum(fn_valor_contratado_linha(round((ip.quantidade * ip.preco_unitario), 2), ip.categoria, ip.peso_mao_de_obra, ip.peso_material, ip.peso_terceirizado, ip.peso_outros, p.modalidade)) AS valor_itens,
            sum(round((ip.quantidade * ip.preco_unitario), 2)) AS valor_itens_completo
           FROM itens_proposta ip
          WHERE (ip.proposta_id = p.id)) i ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_secoes
           FROM proposta_secoes ps
          WHERE ((ps.proposta_id = p.id) AND (length(btrim(ps.corpo)) > 0))) s ON (true));

-- A obra gerada da proposta herda tipo, categoria e área (nome e endereço vêm pelo assistente).
create or replace function public.fn_obra_herda_da_proposta()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select coalesce(new.tipo_obra, p.tipo_obra), coalesce(new.categoria_obra, p.categoria_obra), coalesce(new.area_m2, p.area_m2)
    into new.tipo_obra, new.categoria_obra, new.area_m2
    from public.propostas p where p.id = new.proposta_id;
  return new;
end $$;

-- A cópia leva os dados da obra junto.
CREATE OR REPLACE FUNCTION public.fn_duplicar_proposta(p_proposta_id uuid, p_descricao text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_origem  record;
  v_novo_id uuid;
  v_grupo   record;
  v_mapa    jsonb := '{}'::jsonb;
  v_gid     uuid;
begin
  select * into v_origem from public.propostas where id = p_proposta_id;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;

  insert into public.propostas
    (cliente_id, descricao, valor_manual, bdi_percentual, bdi_composicao, prazo_execucao_dias, data_validade, status, modalidade, tipo_obra, endereco_obra, area_m2, categoria_obra, nome_obra, endereco_obra_partes)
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
     v_origem.endereco_obra_partes)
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
$function$;
