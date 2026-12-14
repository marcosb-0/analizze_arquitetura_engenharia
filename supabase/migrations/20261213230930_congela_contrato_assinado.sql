-- S3: contrato assinado ou encerrado não muda de texto, valor nem condições.
-- Vale para escrita vinda da API (`current_user`): o aceite de aditivo, que soma
-- valor e prazo por função do banco, continua passando. Voltar para Minuta (só
-- sem obra) segue sendo o caminho de correção.
create or replace function public.fn_contratos_congelado()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  raise exception 'O contrato % está assinado: valor e condições não mudam. Com obra, use aditivo; sem obra, volte antes para Minuta.', old.numero;
end;
$function$;

create trigger trg_contratos_trava_edicao before update on public.contratos
  for each row when (
    current_user in ('authenticated', 'anon')
    and old.status in ('Assinado', 'Encerrado') and new.status in ('Assinado', 'Encerrado')
    and (
      (old.numero, old.cliente_id, old.proposta_id, old.objeto, old.valor_total, old.prazo_execucao_dias,
       old.data_inicio, old.forma_pagamento, old.reajuste, old.indice_reajuste, old.multa_percentual,
       old.juros_mora_percentual, old.garantia_meses, old.foro, old.observacoes)
      is distinct from
      (new.numero, new.cliente_id, new.proposta_id, new.objeto, new.valor_total, new.prazo_execucao_dias,
       new.data_inicio, new.forma_pagamento, new.reajuste, new.indice_reajuste, new.multa_percentual,
       new.juros_mora_percentual, new.garantia_meses, new.foro, new.observacoes)
      or (old.data_assinatura is not null and new.data_assinatura is distinct from old.data_assinatura)
    )
  ) execute function public.fn_contratos_congelado();

create or replace function public.fn_contrato_clausulas_trava()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_numero text;
begin
  select c.numero into v_numero
    from public.contratos c
   where c.id in (
           case when tg_op <> 'INSERT' then old.contrato_id end,
           case when tg_op <> 'DELETE' then new.contrato_id end)
     and c.status in ('Assinado', 'Encerrado')
   limit 1;
  if found then
    raise exception 'O contrato % está assinado: as cláusulas não mudam.', v_numero;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

create trigger trg_contrato_clausulas_trava before insert or update or delete on public.contrato_clausulas
  for each row when (current_user in ('authenticated', 'anon'))
  execute function public.fn_contrato_clausulas_trava();

revoke execute on function public.fn_contratos_congelado() from public, anon, authenticated;
revoke execute on function public.fn_contrato_clausulas_trava() from public, anon, authenticated;
