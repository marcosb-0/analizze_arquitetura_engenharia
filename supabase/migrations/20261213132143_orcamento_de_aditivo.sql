-- Orçamento de aditivo: uma proposta ligada à obra. No envio os itens viram
-- linhas de `contrato_aditivos`, que já cuida do link, do aceite e da aplicação.
alter table public.propostas
  add column aditivo_obra_id uuid references public.projetos(id) on delete cascade,
  add column aditivo_id uuid references public.contrato_aditivos(id) on delete set null;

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
    p.bdi_composicao, p.aditivo_obra_id, p.aditivo_id
   FROM ((propostas p
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_itens,
            sum(fn_valor_contratado_linha(round((ip.quantidade * ip.preco_unitario), 2), ip.categoria, ip.peso_mao_de_obra, ip.peso_material, ip.peso_terceirizado, ip.peso_outros, p.modalidade)) AS valor_itens,
            sum(round((ip.quantidade * ip.preco_unitario), 2)) AS valor_itens_completo
           FROM itens_proposta ip
          WHERE (ip.proposta_id = p.id)) i ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS qtd_secoes
           FROM proposta_secoes ps
          WHERE ((ps.proposta_id = p.id) AND (length(btrim(ps.corpo)) > 0))) s ON (true));

-- Orçamento de aditivo não é venda nova: não gera contrato, obra nem link de proposta.
create or replace function public.fn_recusar_proposta_de_aditivo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.propostas where id = new.proposta_id and aditivo_obra_id is not null) then
    raise exception 'Este é o orçamento de um aditivo: ele é enviado e aceito como aditivo do contrato.';
  end if;
  return new;
end $$;
revoke all on function public.fn_recusar_proposta_de_aditivo() from public, anon, authenticated;
create trigger trg_contratos_sem_aditivo before insert on public.contratos
  for each row execute function public.fn_recusar_proposta_de_aditivo();
create trigger trg_projetos_sem_aditivo before insert on public.projetos
  for each row execute function public.fn_recusar_proposta_de_aditivo();
create trigger trg_proposta_links_sem_aditivo before insert on public.proposta_links
  for each row execute function public.fn_recusar_proposta_de_aditivo();

-- A resposta do cliente no link do aditivo reflete no orçamento.
create or replace function public.fn_aditivo_reflete_no_orcamento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.propostas
     set status = case new.status when 'Aceito' then 'Aprovada' else 'Rejeitada' end,
         motivo_rejeicao = new.motivo_recusa
   where aditivo_id = new.id;
  return new;
end $$;
revoke all on function public.fn_aditivo_reflete_no_orcamento() from public, anon, authenticated;
create trigger trg_aditivo_reflete_no_orcamento after update of status on public.contrato_aditivos
  for each row when (new.status in ('Aceito', 'Recusado'))
  execute function public.fn_aditivo_reflete_no_orcamento();
