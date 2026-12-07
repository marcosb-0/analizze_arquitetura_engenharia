-- ============================================================
-- DADOS CADASTRAIS DA OBRA (plano-abertura-obra.md, Fase 3)
-- ============================================================
-- Código para relatório e lançamento, tipo e área (custo por m², comparação
-- entre obras) e datas reais ao lado das planejadas (atraso medido, não estimado).
--
-- O código vem de sequência: é seguro sob concorrência e não reaproveita número de
-- obra excluída; buraco na numeração é aceitável. O `default` volátil preenche
-- linha a linha as obras que já existem.

create sequence if not exists public.projetos_codigo_seq;
grant usage on sequence public.projetos_codigo_seq to authenticated;

alter table public.projetos
  add column codigo text not null unique
    default ('OB-' || lpad(nextval('public.projetos_codigo_seq')::text, 4, '0')),
  add column tipo_obra text
    check (tipo_obra in ('Residencial', 'Comercial', 'Industrial', 'Reforma', 'Infraestrutura', 'Outro')),
  add column area_m2 numeric(12,2) check (area_m2 is null or area_m2 > 0),
  add column data_inicio_real date,
  add column data_fim_real date,
  add constraint projetos_datas_reais_ordem
    check (data_inicio_real is null or data_fim_real is null or data_fim_real >= data_inicio_real);

comment on column public.projetos.codigo is 'Código da obra (OB-0001), gerado pelo banco.';
comment on column public.projetos.area_m2 is 'Área construída em m²; base do custo por m².';
comment on column public.projetos.data_inicio_real is 'Início real; data_inicio continua sendo o planejado.';
comment on column public.projetos.data_fim_real is 'Entrega real; data_fim continua sendo o planejado.';
