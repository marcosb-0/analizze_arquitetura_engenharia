-- ============================================================
-- MEDIÇÃO POR ITEM DO ORÇAMENTO (plano-abertura-obra.md, Fase 4)
-- ============================================================
-- A medição deixa de ser da ETAPA e passa a ser do ITEM do orçamento. Decisões de
-- 07/dez/2026:
--   * a medição por etapa sai de vez (produção tinha 0 medições);
--   * `fechado` só ALERTA quando passa do contratado (a aprovação pede confirmação,
--     errcode 90100, o mesmo override que já existia); `aberto` não tem teto;
--     `global` (valor sem quantidade) é medido em % e trava em 100;
--   * o padrão de um item novo é `fechado`.
--
-- O que NÃO muda: a aprovação continua gravando `medicao_item_orcamento`, e é dela
-- que o faturamento e o valor executado leem.
--
-- O avanço da etapa NÃO lê `medicao_item_orcamento`: o papel campo não tem policy
-- nela, e a view (security_invoker) daria 0% em tudo para quem mede. Ele é
-- calculado das medições e dos itens, que o campo lê.
--
-- `etapas_cronograma.quantidade_prevista/unidade` e `medicoes_obra.etapa_id` ficam
-- no banco de propósito: `fn_etapa_pai_sem_execucao` ainda os lê, e plpgsql não
-- registra dependência de coluna; derrubar quebraria em runtime, não aqui.

-- ------------------------------------------------------------
-- 1. Item com unidade, quantidade e modo
-- ------------------------------------------------------------
alter table public.itens_orcamento
  add column unidade text references public.unidades_medida(codigo),
  add column quantidade numeric(14,3) check (quantidade is null or quantidade > 0),
  add column modo_quantitativo text not null default 'fechado'
    check (modo_quantitativo in ('fechado', 'aberto', 'global'));

-- Os itens que vieram do catálogo já têm o quantitativo em insumos_projeto (no
-- máximo uma linha por item, conferido em 07/dez); o resto vira `global`.
update public.itens_orcamento io
   set quantidade = ip.quantidade,
       unidade    = ci.unidade
  from public.insumos_projeto ip
  join public.catalogo_insumos ci on ci.id = ip.catalogo_insumo_id
 where ip.item_orcamento_id = io.id
   and ip.quantidade > 0;

update public.itens_orcamento
   set modo_quantitativo = 'global'
 where quantidade is null or unidade is null;

alter table public.itens_orcamento
  add constraint itens_orcamento_quantidade_do_modo
    check (modo_quantitativo = 'global' or (quantidade is not null and unidade is not null));

comment on column public.itens_orcamento.modo_quantitativo is
  'fechado: quantidade contratada (medir além alerta); aberto: quantidade estimada; global: sem quantidade, medido em %.';

-- A quantidade do item acompanha a do insumo da obra quando há UM insumo só; é
-- o mesmo gatilho que já mantinha o valor_orcado.
create or replace function public.fn_sync_valor_item_orcamento(p_item_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_total numeric(14,2);
  v_qtd   int;
  v_quant numeric;
  v_un    text;
begin
  if p_item_id is null then
    return;
  end if;

  select count(*), coalesce(sum(round(quantidade * preco_unitario, 2)), 0), max(quantidade)
    into v_qtd, v_total, v_quant
    from public.insumos_projeto
   where item_orcamento_id = p_item_id;

  if v_qtd = 0 then
    return;
  end if;

  if v_qtd = 1 then
    select ci.unidade into v_un
      from public.insumos_projeto ip
      join public.catalogo_insumos ci on ci.id = ip.catalogo_insumo_id
     where ip.item_orcamento_id = p_item_id;
  end if;

  update public.itens_orcamento
     set valor_orcado = v_total,
         quantidade   = case when v_qtd = 1 and v_quant > 0 then v_quant else quantidade end,
         unidade      = case when v_qtd = 1 and v_un is not null then v_un else unidade end,
         updated_at   = now()
   where id = p_item_id
     and (valor_orcado is distinct from v_total
          or (v_qtd = 1 and (quantidade is distinct from v_quant or unidade is distinct from coalesce(v_un, unidade))));
end;
$function$;

-- ------------------------------------------------------------
-- 2. Valor de uma medição (fonte única para aprovação e avanço)
-- ------------------------------------------------------------
create or replace function public.fn_valor_medido(p_item uuid, p_quantidade numeric, p_percentual numeric)
 returns numeric
 language sql
 stable
 set search_path to 'public'
as $function$
  select round(
           case when io.modo_quantitativo = 'global'
                then coalesce(p_percentual, 0) / 100 * io.valor_orcado
                else coalesce(p_quantidade, 0) / io.quantidade * io.valor_orcado
           end, 2)
    from public.itens_orcamento io
   where io.id = p_item;
$function$;

-- ------------------------------------------------------------
-- 3. Medição aponta para o item
-- ------------------------------------------------------------
alter table public.medicoes_obra
  add column item_orcamento_id uuid not null references public.itens_orcamento(id),
  alter column etapa_id drop not null,
  alter column percentual_medido drop not null;

create index if not exists idx_medicoes_obra_item on public.medicoes_obra (item_orcamento_id);

comment on column public.medicoes_obra.etapa_id is
  'Legado da medição por etapa (até 07/dez/2026). Não é mais gravado; a etapa vem do vínculo do item.';

drop trigger if exists trg_z_medicao_deriva_percentual on public.medicoes_obra;
drop function if exists public.fn_medicao_deriva_percentual();
drop trigger if exists trg_medicao_so_em_folha on public.medicoes_obra;
drop trigger if exists trg_medicao_etapa_do_projeto on public.medicoes_obra;
drop function if exists public.fn_medicao_etapa_do_projeto();

-- Guarda do item. SECURITY DEFINER porque a policy de INSERT do campo só confere o
-- projeto: sem isto daria para medir item de outra obra.
create or replace function public.fn_medicao_item_valido()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_item public.itens_orcamento;
  v_acc  numeric;
begin
  select * into v_item from public.itens_orcamento where id = new.item_orcamento_id for no key update;
  if not found or v_item.projeto_id <> new.projeto_id then
    raise exception 'O item informado não pertence a esta obra. Recarregue a tela da obra e escolha o item de novo.';
  end if;

  new.etapa_id := null;

  if v_item.modo_quantitativo = 'global' then
    if new.percentual_medido is null or new.percentual_medido <= 0 then
      raise exception 'O item "%" é medido em percentual: informe quanto avançou, maior que zero.', v_item.descricao;
    end if;
    new.quantidade_medida := null;

    select coalesce(sum(percentual_medido), 0) into v_acc
      from public.medicoes_obra
     where item_orcamento_id = new.item_orcamento_id
       and status <> 'Rejeitada'
       and id <> new.id;

    if v_acc + new.percentual_medido > 100 then
      raise exception 'O item "%" já tem % medido; com este boletim passaria de 100%%.',
        v_item.descricao, round(v_acc, 2)::text || '%';
    end if;
  else
    if new.quantidade_medida is null or new.quantidade_medida <= 0 then
      raise exception 'Informe a quantidade executada do item "%", em %, maior que zero.', v_item.descricao, v_item.unidade;
    end if;
    new.percentual_medido := null;
  end if;

  return new;
end;
$function$;

create trigger trg_medicao_item_valido
  before insert or update of item_orcamento_id, projeto_id, quantidade_medida, percentual_medido
  on public.medicoes_obra
  for each row execute function public.fn_medicao_item_valido();

create or replace function public.fn_medicao_campos_imutaveis()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.percentual_medido is distinct from old.percentual_medido
     or new.quantidade_medida is distinct from old.quantidade_medida
     or new.item_orcamento_id is distinct from old.item_orcamento_id then
    raise exception
      'Item, quantidade e percentual de um boletim não podem ser alterados depois de lançados. Rejeite este boletim e lance outro.';
  end if;
  return new;
end;
$function$;

-- ------------------------------------------------------------
-- 4. Aprovação: uma linha por medição, com o valor do item
-- ------------------------------------------------------------
create or replace function public.fn_sync_medicao_aprovacao()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.status = 'Aprovada'
     and (tg_op = 'INSERT' or old.status is distinct from 'Aprovada') then
    delete from public.medicao_item_orcamento where medicao_id = new.id;
    insert into public.medicao_item_orcamento (medicao_id, item_orcamento_id, valor_aplicado)
    values (new.id, new.item_orcamento_id,
            public.fn_valor_medido(new.item_orcamento_id, new.quantidade_medida, new.percentual_medido));

    update public.projetos
    set situacao = 'Em Execução'
    where id = new.projeto_id and situacao = 'Planejamento';

  elsif tg_op = 'UPDATE'
        and old.status = 'Aprovada' and new.status is distinct from 'Aprovada' then
    delete from public.medicao_item_orcamento where medicao_id = new.id;
  end if;

  return new;
end;
$function$;

-- `fechado` que passa do contratado pede confirmação (90100); `aberto` não.
create or replace function public.fn_aprovar_medicao(p_medicao_id uuid, p_permitir_overrun boolean default false)
 returns public.medicoes_obra
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_med  public.medicoes_obra;
  v_item public.itens_orcamento;
  v_acc  numeric;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin','gestao') then
    raise exception 'Apenas administradores ou gestão podem aprovar medições.';
  end if;

  select * into v_med from public.medicoes_obra where id = p_medicao_id for update;
  if not found then raise exception 'Medição não encontrada.'; end if;
  if v_med.status = 'Aprovada' then raise exception 'Esta medição já está aprovada.'; end if;

  select * into v_item from public.itens_orcamento where id = v_med.item_orcamento_id;

  if v_item.modo_quantitativo = 'fechado' and not p_permitir_overrun then
    select coalesce(sum(quantidade_medida), 0) into v_acc
      from public.medicoes_obra
     where item_orcamento_id = v_med.item_orcamento_id and status = 'Aprovada' and id <> p_medicao_id;

    if v_acc + v_med.quantidade_medida > v_item.quantidade then
      raise exception
        'Aprovar levaria "%" a % % de % % contratados. Confirme para aprovar mesmo assim.',
        v_item.descricao, v_acc + v_med.quantidade_medida, v_item.unidade, v_item.quantidade, v_item.unidade
        using errcode = '90100';
    end if;
  end if;

  update public.medicoes_obra
  set status          = 'Aprovada',
      motivo_rejeicao = null,
      aprovado_por    = auth.uid(),
      aprovado_em     = now()
  where id = p_medicao_id
  returning * into v_med;

  return v_med;
end;
$function$;

-- ------------------------------------------------------------
-- 5. Views
-- ------------------------------------------------------------
create or replace view public.v_itens_orcamento with (security_invoker = true) as
 select id,
    projeto_id,
    categoria,
    descricao,
    valor_orcado,
    valor_contratado,
    fornecedor_id,
    catalogo_insumo_id,
    created_at,
    updated_at,
    coalesce(( select sum(mio.valor_aplicado) as sum
           from medicao_item_orcamento mio
          where (mio.item_orcamento_id = io.id)), (0)::numeric) as valor_executado,
    unidade,
    quantidade,
    modo_quantitativo
   from itens_orcamento io;

-- Mesmas colunas, na mesma ordem; mudam só percentual, quantidade e status.
-- Avanço da etapa = valor medido (aprovado) dos itens vinculados ÷ valor vinculado,
-- com os pesos de etapa_orcamento_vinculo. Etapa sem item não avança.
create or replace view public.v_etapas_cronograma with (security_invoker = true) as
 with recursive numerada as (
         select etapas_cronograma.id,
            etapas_cronograma.projeto_id,
            etapas_cronograma.parent_id,
            (row_number() over (partition by etapas_cronograma.projeto_id, etapas_cronograma.parent_id order by etapas_cronograma.ordem, etapas_cronograma.id))::integer as pos
           from etapas_cronograma
        ), arvore as (
         select n.id,
            n.projeto_id,
            0 as nivel,
            array[n.pos] as ordem_path
           from numerada n
          where (n.parent_id is null)
        union all
         select f.id,
            f.projeto_id,
            (a_1.nivel + 1),
            (a_1.ordem_path || f.pos)
           from (numerada f
             join arvore a_1 on ((a_1.id = f.parent_id)))
        )
 select e.id,
    e.projeto_id,
    e.nome,
    e.data_inicio,
    e.data_fim,
    e.responsavel_id,
    e.parent_id,
    e.ordem,
    e.eh_marco,
    e.agendamento,
    e.baseline_inicio,
    e.baseline_fim,
    e.baseline_em,
    e.baseline_por,
    e.quantidade_prevista,
    e.unidade,
    e.created_at,
    e.updated_at,
    a.nivel,
    a.ordem_path,
    array_to_string(a.ordem_path, '.'::text) as wbs_codigo,
    (not (exists ( select 1
           from etapas_cronograma f
          where (f.parent_id = e.id)))) as eh_folha,
    coalesce(roll.inicio, e.data_inicio) as inicio_efetivo,
    coalesce(roll.fim, e.data_fim) as fim_efetivo,
    least((100)::numeric, med.pct) as percentual_executado,
    null::numeric as quantidade_executada,
        case
            when (med.pct >= (100)::numeric) then 'Concluído'::text
            when ((e.data_fim is not null) and (e.data_fim < current_date)) then 'Atrasado'::text
            when (med.pct > (0)::numeric) then 'Em Andamento'::text
            else 'Não Iniciado'::text
        end as status
   from (((etapas_cronograma e
     join arvore a on ((a.id = e.id)))
     cross join lateral ( select min(de.data_inicio) as inicio,
            max(de.data_fim) as fim
           from (etapas_cronograma de
             join arvore d on ((d.id = de.id)))
          where ((d.projeto_id = a.projeto_id) and (d.id <> e.id) and (d.ordem_path[1:array_length(a.ordem_path, 1)] = a.ordem_path))) roll)
     cross join lateral ( select coalesce(
              100 * sum(v.peso_percentual / 100 * coalesce(m.medido, 0))
                  / nullif(sum(v.peso_percentual / 100 * io.valor_orcado), 0),
              (0)::numeric) as pct
           from etapa_orcamento_vinculo v
             join itens_orcamento io on io.id = v.item_orcamento_id
             left join lateral ( select sum(public.fn_valor_medido(mo.item_orcamento_id, mo.quantidade_medida, mo.percentual_medido)) as medido
                   from medicoes_obra mo
                  where mo.item_orcamento_id = v.item_orcamento_id and mo.status = 'Aprovada'::text) m on true
          where v.etapa_id = e.id) med);

create or replace view public.v_medicao_recente with (security_invoker = true) as
 select m.id,
    m.projeto_id,
    m.etapa_id,
    io.descricao as etapa_nome,
    m.data_medicao,
    m.percentual_medido,
    m.quantidade_medida,
    io.unidade,
    m.observacoes,
    m.status,
    coalesce(( select sum(mio.valor_aplicado) as sum
           from medicao_item_orcamento mio
          where (mio.medicao_id = m.id)), (0)::numeric) as valor_medido,
    m.item_orcamento_id
   from (medicoes_obra m
     join itens_orcamento io on ((io.id = m.item_orcamento_id)));

-- ------------------------------------------------------------
-- 6. Conversão grava unidade, quantidade e modo do item
-- ------------------------------------------------------------
create or replace function public.fn_criar_projeto_from_proposta(p_proposta_id uuid, p_payload jsonb)
 returns projetos
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_proposta   record;
  v_projeto_id uuid := gen_random_uuid();
  v_projeto    public.projetos;
  v_etapa_map  jsonb := '{}'::jsonb;
  v_etapa      jsonb;
  v_item       jsonb;
  v_etapa_id   uuid;
  v_item_id    uuid;
  v_ref        text;
  v_target_ref text;
  v_insumo_id  uuid;
  v_etapa_alvo uuid;
  v_quant      numeric;
  v_unidade    text;
begin
  if coalesce(public.fn_current_role(), '') not in ('admin', 'gestao') then
    raise exception 'Apenas administradores ou gestão podem converter propostas em projetos.';
  end if;

  select * into v_proposta from public.propostas where id = p_proposta_id for update;
  if not found then
    raise exception 'Proposta não encontrada.';
  end if;
  if v_proposta.status <> 'Aprovada' then
    raise exception 'Somente propostas aprovadas podem ser convertidas em projeto.';
  end if;
  if exists (select 1 from public.projetos where proposta_id = p_proposta_id) then
    raise exception 'Esta proposta já foi convertida em projeto.';
  end if;

  if coalesce(btrim(p_payload->>'nome'), '') = '' then
    raise exception 'O nome da obra é obrigatório.';
  end if;
  if (p_payload->>'data_inicio') is null or (p_payload->>'data_fim') is null then
    raise exception 'As datas de início e de entrega são obrigatórias.';
  end if;
  if (p_payload->>'data_fim')::date < (p_payload->>'data_inicio')::date then
    raise exception 'A data de entrega não pode ser anterior à data de início.';
  end if;

  insert into public.projetos (
    id, nome, cliente_id, proposta_id, responsavel_interno_id, endereco_obra, data_inicio, data_fim, situacao
  ) values (
    v_projeto_id,
    btrim(p_payload->>'nome'),
    v_proposta.cliente_id,
    p_proposta_id,
    nullif(p_payload->>'responsavel_id', '')::uuid,
    coalesce(nullif(btrim(p_payload->>'endereco'), ''), 'Endereço a cadastrar canteiro'),
    (p_payload->>'data_inicio')::date,
    (p_payload->>'data_fim')::date,
    'Planejamento'
  )
  returning * into v_projeto;

  for v_etapa in select * from jsonb_array_elements(coalesce(p_payload->'etapas', '[]'::jsonb))
  loop
    v_etapa_id := gen_random_uuid();
    v_ref := v_etapa->>'ref';
    insert into public.etapas_cronograma (id, projeto_id, nome, data_inicio, data_fim, responsavel_id)
    values (
      v_etapa_id,
      v_projeto_id,
      coalesce(nullif(btrim(v_etapa->>'nome'), ''), 'Etapa'),
      nullif(v_etapa->>'data_inicio', '')::date,
      nullif(v_etapa->>'data_fim', '')::date,
      nullif(v_etapa->>'responsavel_id', '')::uuid
    );
    if v_ref is not null then
      v_etapa_map := jsonb_set(v_etapa_map, array[v_ref], to_jsonb(v_etapa_id::text));
    end if;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_payload->'itens', '[]'::jsonb))
  loop
    v_item_id := gen_random_uuid();
    v_quant   := nullif((v_item->>'quantidade')::numeric, 0);
    v_unidade := nullif(v_item->>'unidade', '');
    insert into public.itens_orcamento (
      id, projeto_id, categoria, descricao, valor_orcado, valor_contratado, fornecedor_id, catalogo_insumo_id,
      unidade, quantidade, modo_quantitativo
    ) values (
      v_item_id,
      v_projeto_id,
      v_item->>'categoria',
      coalesce(nullif(btrim(v_item->>'descricao'), ''), v_item->>'categoria'),
      coalesce((v_item->>'valor_orcado')::numeric, 0),
      coalesce((v_item->>'valor_contratado')::numeric, 0),
      nullif(v_item->>'fornecedor_id', '')::uuid,
      nullif(v_item->>'catalogo_insumo_id', '')::uuid,
      v_unidade,
      v_quant,
      -- Sem quantidade e unidade não há o que medir por unidade: o item é global.
      case when v_quant is not null and v_unidade is not null
           then coalesce(nullif(v_item->>'modo_quantitativo', ''), 'fechado')
           else 'global' end
    );

    v_target_ref := v_item->>'etapa_ref';
    v_etapa_alvo := null;
    if v_target_ref is not null and v_etapa_map ? v_target_ref then
      v_etapa_alvo := (v_etapa_map->>v_target_ref)::uuid;
      insert into public.etapa_orcamento_vinculo (id, etapa_id, item_orcamento_id, peso_percentual)
      values (gen_random_uuid(), v_etapa_alvo, v_item_id, 100);
    end if;

    v_insumo_id := nullif(v_item->>'catalogo_insumo_id', '')::uuid;
    if v_insumo_id is not null and coalesce((v_item->>'quantidade')::numeric, 0) > 0 then
      insert into public.insumos_projeto (
        projeto_id, catalogo_insumo_id, item_orcamento_id, quantidade,
        preco_unitario_base, ajuste_tipo, ajuste_valor, ajuste_motivo,
        fornecedor_id, etapa_vinculada_id, status,
        custo_origem, ajuste_origem_tipo, ajuste_origem_valor, bdi_aplicado
      ) values (
        v_projeto_id,
        v_insumo_id,
        v_item_id,
        (v_item->>'quantidade')::numeric,
        coalesce((v_item->>'preco_unitario_base')::numeric, 0),
        coalesce(nullif(v_item->>'ajuste_tipo', ''), 'Nenhum'),
        coalesce((v_item->>'ajuste_valor')::numeric, 0),
        nullif(btrim(v_item->>'ajuste_motivo'), ''),
        nullif(v_item->>'fornecedor_id', '')::uuid,
        v_etapa_alvo,
        'Orçado',
        (v_item->>'custo_origem')::numeric,
        nullif(v_item->>'ajuste_origem_tipo', ''),
        (v_item->>'ajuste_origem_valor')::numeric,
        (v_item->>'bdi_aplicado')::numeric
      );
    end if;
  end loop;

  return v_projeto;
end;
$function$;
