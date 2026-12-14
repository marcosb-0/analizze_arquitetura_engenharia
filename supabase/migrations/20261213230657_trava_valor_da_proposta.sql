-- O registro de revisão grava o valor digitado de proposta sem item: também só em Elaboração.
drop trigger trg_propostas_trava_edicao on public.propostas;
create trigger trg_propostas_trava_edicao before update on public.propostas
  for each row when (
    pg_trigger_depth() = 0 and old.status <> 'Elaboração' and old.aditivo_obra_id is null
    and (old.cliente_id, old.descricao, old.valor_manual, old.bdi_percentual, old.bdi_composicao,
         old.prazo_execucao_dias, old.data_validade, old.modalidade, old.tipo_obra, old.endereco_obra,
         old.area_m2, old.categoria_obra, old.nome_obra, old.endereco_obra_partes, old.valor_estimado)
        is distinct from
        (new.cliente_id, new.descricao, new.valor_manual, new.bdi_percentual, new.bdi_composicao,
         new.prazo_execucao_dias, new.data_validade, new.modalidade, new.tipo_obra, new.endereco_obra,
         new.area_m2, new.categoria_obra, new.nome_obra, new.endereco_obra_partes, new.valor_estimado)
  ) execute function public.fn_propostas_trava_edicao();
