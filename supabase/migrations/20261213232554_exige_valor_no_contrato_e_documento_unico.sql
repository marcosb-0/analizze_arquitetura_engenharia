-- A1: contrato sem valor não nasce nem sai da Minuta.
create or replace function public.fn_contratos_exige_valor()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' or new.status <> 'Minuta' then
    raise exception 'Contrato sem valor: informe o valor da proposta antes de gerar ou emitir o contrato.';
  end if;
  return new;
end;
$function$;

create trigger trg_contratos_exige_valor before insert or update of status, valor_total on public.contratos
  for each row when (new.valor_total <= 0) execute function public.fn_contratos_exige_valor();

revoke execute on function public.fn_contratos_exige_valor() from public, anon, authenticated;

-- C3: o mesmo CPF/CNPJ não se cadastra duas vezes (sem documento continua livre).
create unique index clientes_documento_unico
  on public.clientes ((regexp_replace(coalesce(cpf, cnpj, ''), '\D', '', 'g')))
  where regexp_replace(coalesce(cpf, cnpj, ''), '\D', '', 'g') <> '';

-- Defesa em camada: a função já recusa anônimo por dentro; ele nem precisa chamá-la.
revoke execute on function public.proposta_hh_por_grupo(uuid) from anon;
