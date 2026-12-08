-- BDI por camadas (docs/plano-abertura-obra.md §7.4).
-- A composição é uma calculadora do MESMO escalar: `propostas.bdi_percentual`
-- segue sendo o que o valor, o papel, a revisão e a obra consomem. Proposta sem
-- composição (null) continua com o BDI digitado, byte a byte como antes.

-- Fórmula do TCU (Acórdão 2.622/2013), camadas em %:
--   BDI = [(1 + AC + S + R + G) × (1 + DF) × (1 + L) ÷ (1 − I)] − 1
--   I = PIS + COFINS + ISS + CPRB. Espelho no cliente: src/lib/bdi.ts.
create or replace function public.fn_bdi_da_composicao(p jsonb)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare
  v_chave text;
  v numeric;
  v_i numeric;
  v_bdi numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'Composição do BDI inválida.';
  end if;
  foreach v_chave in array array['administracao_central','seguro','risco','garantia',
    'despesas_financeiras','lucro','pis','cofins','iss','cprb'] loop
    v := (p ->> v_chave)::numeric;
    if v is null or v < 0 or v >= 100 then
      raise exception 'Camada do BDI "%" precisa ser um percentual entre 0 e 100.', v_chave;
    end if;
  end loop;

  v_i := ((p->>'pis')::numeric + (p->>'cofins')::numeric + (p->>'iss')::numeric + (p->>'cprb')::numeric) / 100;
  if v_i >= 1 then
    raise exception 'Os tributos do BDI somam 100%% ou mais.';
  end if;

  v_bdi := round((
      (1 + ((p->>'administracao_central')::numeric + (p->>'seguro')::numeric
            + (p->>'risco')::numeric + (p->>'garantia')::numeric) / 100)
    * (1 + (p->>'despesas_financeiras')::numeric / 100)
    * (1 + (p->>'lucro')::numeric / 100)
    / (1 - v_i) - 1) * 100, 3);
  if v_bdi > 999.999 then
    raise exception 'O BDI composto passa de 1000%%.';
  end if;
  return v_bdi;
end;
$$;

alter table public.empresa_config
  add column bdi_padrao jsonb,
  add constraint empresa_config_bdi_padrao_valido
    check (bdi_padrao is null or public.fn_bdi_da_composicao(bdi_padrao) is not null);

alter table public.propostas add column bdi_composicao jsonb;
alter table public.revisoes_proposta add column bdi_composicao jsonb;

-- Com composição, o percentual é derivado. Escrever o percentual sem mexer nas
-- camadas é RECUSADO (e não sobrescrito calado): quem quer digitar manda
-- bdi_composicao = null no mesmo update.
create or replace function public.fn_proposta_bdi_composicao()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_bdi numeric;
begin
  if new.bdi_composicao is null then
    return new;
  end if;
  v_bdi := public.fn_bdi_da_composicao(new.bdi_composicao);
  if tg_op = 'UPDATE'
     and new.bdi_composicao is not distinct from old.bdi_composicao
     and new.bdi_percentual is distinct from old.bdi_percentual
     and new.bdi_percentual is distinct from v_bdi then
    raise exception 'O BDI desta proposta é composto: edite as camadas ou passe a usar o percentual direto.';
  end if;
  new.bdi_percentual := v_bdi;
  return new;
end;
$$;

create trigger trg_proposta_bdi_composicao
  before insert or update on public.propostas
  for each row execute function public.fn_proposta_bdi_composicao();

-- `create or replace` (e não drop) para manter grants e opções; a coluna nova
-- entra no fim, como o Postgres exige.
create or replace view public.v_propostas as
 SELECT p.id,
    p.numero,
    p.cliente_id,
    p.descricao,
    p.valor_estimado,
    p.data_validade,
    p.status,
    p.created_at,
    p.updated_at,
    p.bdi_percentual,
    p.valor_manual,
    p.data_envio,
    p.motivo_rejeicao,
    p.bdi_visivel_pdf,
    p.prazo_execucao_dias,
    COALESCE(i.qtd_itens, (0)::bigint) AS qtd_itens,
    COALESCE(i.valor_itens, (0)::numeric) AS valor_itens,
    round((COALESCE(i.valor_itens, (0)::numeric) * ((1)::numeric + (p.bdi_percentual / 100.0))), 2) AS valor_calculado,
    COALESCE(s.qtd_secoes, (0)::bigint) AS qtd_secoes,
    p.apresentacao_documento,
    p.modalidade,
    COALESCE(i.valor_itens_completo, (0)::numeric) AS valor_itens_completo,
    p.bdi_composicao
   FROM ((propostas p
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_itens,
            sum(fn_valor_contratado_linha(round((ip.quantidade * ip.preco_unitario), 2), ip.categoria, ip.peso_mao_de_obra, ip.peso_material, ip.peso_terceirizado, ip.peso_outros, p.modalidade)) AS valor_itens,
            sum(round((ip.quantidade * ip.preco_unitario), 2)) AS valor_itens_completo
           FROM itens_proposta ip
          WHERE (ip.proposta_id = p.id)) i ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_secoes
           FROM proposta_secoes ps
          WHERE ((ps.proposta_id = p.id) AND (length(btrim(ps.corpo)) > 0))) s ON (true));

-- A cópia leva as camadas junto (sem elas, o trigger nada faz e o escalar vai igual).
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
    (cliente_id, descricao, valor_manual, bdi_percentual, bdi_composicao, prazo_execucao_dias, data_validade, status, modalidade)
  values
    (v_origem.cliente_id,
     coalesce(nullif(btrim(p_descricao), ''), v_origem.descricao || ' (cópia)'),
     v_origem.valor_manual,
     v_origem.bdi_percentual,
     v_origem.bdi_composicao,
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
$function$;

-- A foto da revisão guarda as camadas também.
CREATE OR REPLACE FUNCTION public.fn_registrar_revisao_proposta(p_proposta_id uuid, p_alteracoes text, p_valor numeric DEFAULT NULL::numeric, p_data date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
    (proposta_id, versao, data, valor, valor_itens, bdi_percentual, bdi_composicao, alteracoes)
  values
    (p_proposta_id, v_versao, coalesce(p_data, current_date), v_total, v_valor_itens,
     v_proposta.bdi_percentual, v_proposta.bdi_composicao, p_alteracoes)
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
$function$;
