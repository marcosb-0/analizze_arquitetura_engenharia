-- Voltar para Elaboração invalida os links de aceite anteriores, inclusive os já
-- respondidos: sem isso a resposta antiga valia de novo depois do reenvio.
-- A resposta continua gravada na linha; só o link deixa de valer.
create or replace function public.fn_revogar_links_ao_reabrir()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  update public.proposta_links set revogado_em = now()
   where proposta_id = new.id and revogado_em is null;
  return new;
end;
$function$;
revoke all on function public.fn_revogar_links_ao_reabrir() from public, anon, authenticated;

create trigger trg_propostas_reaberta_revoga_links
  after update of status on public.propostas
  for each row
  when (new.status = 'Elaboração' and old.status is distinct from new.status)
  execute function public.fn_revogar_links_ao_reabrir();

-- As que já tinham sido reabertas antes deste gatilho.
update public.proposta_links l set revogado_em = now()
  from public.propostas p
 where p.id = l.proposta_id and p.status = 'Elaboração' and l.revogado_em is null;
