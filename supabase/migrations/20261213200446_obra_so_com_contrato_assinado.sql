-- Obra vinda de proposta só nasce com o contrato assinado. Obra manual (sem
-- proposta) continua livre, e as já criadas não são tocadas.
-- SECURITY DEFINER: o guarda precisa enxergar `contratos` para qualquer papel.
create or replace function public.fn_projetos_exige_contrato_assinado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.contratos c
     where c.proposta_id = new.proposta_id and c.status in ('Assinado', 'Encerrado')
  ) then
    raise exception 'A obra só pode ser gerada depois que o contrato da proposta for assinado.';
  end if;
  return new;
end $$;

create trigger trg_projetos_exige_contrato_assinado
  before insert or update of proposta_id on public.projetos
  for each row when (new.proposta_id is not null)
  execute function public.fn_projetos_exige_contrato_assinado();
