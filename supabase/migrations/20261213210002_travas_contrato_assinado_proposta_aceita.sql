-- Travas de exclusão (docs/analise-fluxo-cliente-contrato.md: S1, S2, P3).
-- Trigger, e não policy: a recusa precisa chegar à tela com o motivo (policy
-- responde "0 linhas"). SECURITY DEFINER para o guarda enxergar obra e link
-- independentemente do papel de quem apaga.

create function public.fn_contratos_trava() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_fechado boolean := old.status in ('Assinado', 'Encerrado');
  v_obra boolean := exists (
    select 1 from public.projetos p
     where p.proposta_id = old.proposta_id or p.id = old.projeto_id);
begin
  if tg_op = 'DELETE' then
    if v_obra then
      raise exception 'O contrato % tem obra e não pode ser excluído.', old.numero;
    end if;
    if v_fechado then
      raise exception 'O contrato % está assinado. Para excluí-lo, volte antes a situação para Minuta.', old.numero;
    end if;
    return old;
  end if;

  if v_fechado and new.status not in ('Assinado', 'Encerrado') and v_obra then
    raise exception 'O contrato % tem obra: não pode deixar de ser assinado.', old.numero;
  end if;
  return new;
end $$;

create trigger trg_contratos_trava_exclusao
  before delete on public.contratos
  for each row execute function public.fn_contratos_trava();

create trigger trg_contratos_trava_situacao
  before update of status on public.contratos
  for each row execute function public.fn_contratos_trava();

-- Orçamento de aditivo fica de fora: sai em cascata quando a obra é excluída.
create function public.fn_propostas_trava_exclusao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.proposta_links l
              where l.proposta_id = old.id and l.resposta is not null) then
    raise exception 'O cliente já respondeu a proposta % pelo link: ela não pode ser excluída.', old.numero;
  end if;
  if old.status = 'Aprovada' then
    raise exception 'A proposta % está aprovada e não pode ser excluída.', old.numero;
  end if;
  return old;
end $$;

create trigger trg_propostas_trava_exclusao
  before delete on public.propostas
  for each row when (old.aditivo_obra_id is null)
  execute function public.fn_propostas_trava_exclusao();

revoke execute on function public.fn_contratos_trava() from public, anon, authenticated;
revoke execute on function public.fn_propostas_trava_exclusao() from public, anon, authenticated;
