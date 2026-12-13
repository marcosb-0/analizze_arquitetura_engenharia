-- O PDF assinado pelas partes é o contrato que vale: fica em bucket privado e é
-- obrigatório para marcar como assinado. Os já assinados continuam como estão.
alter table public.contratos add column arquivo_path text, add column arquivo_nome text;

create or replace view public.v_contratos with (security_invoker = true) as
 select c.id, c.numero, c.proposta_id, c.projeto_id, c.cliente_id, c.objeto, c.valor_total,
    c.prazo_execucao_dias, c.data_inicio, c.data_assinatura, c.forma_pagamento, c.reajuste,
    c.indice_reajuste, c.multa_percentual, c.juros_mora_percentual, c.garantia_meses, c.foro,
    c.observacoes, c.status, c.created_at, c.updated_at,
    coalesce(cl.qtd_clausulas, 0::bigint) as qtd_clausulas,
    p.numero as proposta_numero,
    c.arquivo_path, c.arquivo_nome
   from public.contratos c
     join public.propostas p on p.id = c.proposta_id
     left join lateral (select count(*) as qtd_clausulas from public.contrato_clausulas cc
          where cc.contrato_id = c.id and length(btrim(cc.corpo)) > 0) cl on true;

create or replace function public.fn_contratos_arquivo_assinado()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status in ('Assinado', 'Encerrado') then
    if new.arquivo_path is null
       and (old.status not in ('Assinado', 'Encerrado') or old.arquivo_path is not null) then
      raise exception 'Anexe o PDF do contrato assinado.';
    end if;
  elsif old.status in ('Assinado', 'Encerrado') then
    -- Voltou para a mesa: o arquivo antigo não assina o texto novo.
    new.arquivo_path := null;
    new.arquivo_nome := null;
  end if;
  return new;
end $$;

create trigger trg_contratos_arquivo_assinado
  before update on public.contratos
  for each row execute function public.fn_contratos_arquivo_assinado();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contratos', 'contratos', false, 20971520, array['application/pdf']);

-- Sem update nem delete: documento assinado não se apaga nem se sobrescreve.
create policy "contratos_bucket_leitura" on storage.objects for select
  using (bucket_id = 'contratos' and public.fn_current_role() in ('admin', 'gestao'));
create policy "contratos_bucket_envio" on storage.objects for insert
  with check (bucket_id = 'contratos' and public.fn_current_role() in ('admin', 'gestao'));
