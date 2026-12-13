-- Totais do painel do Catálogo calculados no banco: antes o app baixava o
-- catálogo inteiro para somar no navegador. `security invoker`: vale a mesma
-- RLS da leitura direta da view.
create or replace function public.catalogo_resumo()
 returns jsonb
 language sql
 stable
 security invoker
 set search_path to 'public', 'pg_temp'
as $function$
  with c as materialized (
    select tipo_item, categoria, ativo, coalesce(preco_nivel, 4) as nivel, preco_dias_idade, obras_utilizando, grupo_id
      from public.v_catalogo_insumos
  ),
  a as (select * from c where ativo)
  select jsonb_build_object(
    'ativos',       (select count(*) from a),
    'insumos',      (select count(*) from a where tipo_item is distinct from 'Composicao'),
    'composicoes',  (select count(*) from a where tipo_item = 'Composicao'),
    'inativos',     (select count(*) from c where not ativo),
    'firmes',       (select count(*) from a where nivel = 1),
    'soReferencia', (select count(*) from a where nivel = 4),
    -- 180 dias: espelho de DIAS_PRECO_ANTIGO em lib/catalogo/resumo.ts.
    'antigos',      (select count(*) from a where nivel <= 2 and coalesce(preco_dias_idade, 0) > 180),
    'emUso',        (select count(*) from a where coalesce(obras_utilizando, 0) > 0),
    'porCategoria', coalesce((select jsonb_object_agg(categoria, n) from (select categoria, count(*) n from a group by categoria) x), '{}'::jsonb),
    'porNivel',     (select jsonb_agg((select count(*) from a where nivel = s.n) order by s.n) from generate_series(1, 4) s(n)),
    -- Chave vazia = sem grupo (jsonb não aceita chave nula).
    'porGrupo',     coalesce((select jsonb_object_agg(coalesce(grupo_id::text, ''), n) from (select grupo_id, count(*) n from a group by grupo_id) x), '{}'::jsonb)
  );
$function$;

revoke all on function public.catalogo_resumo() from public, anon;
grant execute on function public.catalogo_resumo() to authenticated;
