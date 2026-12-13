-- Toda ida ao cliente grava uma revisão: o que foi enviado fica registrado
-- mesmo que o orçamento mude depois. Vale para o botão de envio e para o link
-- de aceite. No link, revisão e link nascem na mesma transação (mesmo now()),
-- então `fn_proposta_link_situacao` não o dá por substituído.
create or replace function public.fn_propostas_revisao_no_envio()
returns trigger language plpgsql set search_path = public as $$
begin
  perform public.fn_registrar_revisao_proposta(
    new.id, 'Enviada ao cliente', null, (now() at time zone 'America/Sao_Paulo')::date);
  return null;
end $$;

create trigger trg_propostas_revisao_no_envio
  after update of status on public.propostas
  for each row
  when (new.status = 'Enviada' and old.status is distinct from 'Enviada')
  execute function public.fn_propostas_revisao_no_envio();
