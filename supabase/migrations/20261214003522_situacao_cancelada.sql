-- "Cancelada": desistência que guarda o histórico. É definitiva (para retomar,
-- duplica), parte só da proposta e leva o contrato junto.

alter table public.propostas drop constraint propostas_status_check;
alter table public.propostas add constraint propostas_status_check
  check (status in ('Elaboração','Enviada','Aprovada','Rejeitada','Cancelada'));
alter table public.contratos drop constraint contratos_status_valido;
alter table public.contratos add constraint contratos_status_valido
  check (status in ('Minuta','Emitido','Assinado','Encerrado','Cancelado'));

create or replace function public.fn_propostas_trava_situacao()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.projetos where proposta_id = old.id) then
    raise exception 'A proposta % já tem obra: a situação não muda mais.', old.numero;
  end if;
  if old.status = 'Cancelada' then
    raise exception 'A proposta % está cancelada. Para retomar, duplique-a.', old.numero;
  end if;
  if (old.status, new.status) not in (
       ('Elaboração','Enviada'), ('Enviada','Aprovada'), ('Enviada','Rejeitada'),
       ('Enviada','Elaboração'), ('Rejeitada','Elaboração'), ('Aprovada','Elaboração'),
       ('Elaboração','Cancelada'), ('Enviada','Cancelada'), ('Aprovada','Cancelada')) then
    raise exception 'A proposta % não pode passar de "%" para "%".', old.numero, old.status, new.status;
  end if;
  if old.status = 'Aprovada' and new.status = 'Elaboração'
     and exists (select 1 from public.contratos where proposta_id = old.id) then
    raise exception 'A proposta % tem contrato: exclua o contrato antes de revisar.', old.numero;
  end if;
  if new.status = 'Cancelada'
     and exists (select 1 from public.contratos where proposta_id = old.id and status = 'Encerrado') then
    raise exception 'A proposta % tem contrato encerrado e não pode ser cancelada.', old.numero;
  end if;
  return new;
end $function$;

-- O contrato acompanha. Roda como dono, então não esbarra na trava da API.
create or replace function public.fn_propostas_cancela_contrato()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  update public.contratos set status = 'Cancelado' where proposta_id = new.id;
  return null;
end $function$;

create trigger trg_propostas_cancela_contrato after update of status on public.propostas
  for each row when (new.status = 'Cancelada' and old.status is distinct from new.status)
  execute function public.fn_propostas_cancela_contrato();

-- Contrato cancelado não se cria, muda ou desfaz pela API.
create or replace function public.fn_contratos_cancelado_trava()
returns trigger language plpgsql set search_path to '' as $function$
begin
  raise exception 'Contrato % cancelado: o cancelamento parte da proposta e não se desfaz.', old.numero;
end $function$;

create trigger trg_contratos_cancelado_trava before update on public.contratos
  for each row when (
    current_user in ('authenticated','anon') and (old.status = 'Cancelado' or new.status = 'Cancelado'))
  execute function public.fn_contratos_cancelado_trava();

create or replace function public.fn_contratos_trava()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  v_fechado boolean := old.status in ('Assinado', 'Encerrado');
  v_obra boolean := exists (
    select 1 from public.projetos p
     where p.proposta_id = old.proposta_id or p.id = old.projeto_id);
begin
  if tg_op = 'DELETE' then
    if old.status = 'Cancelado' then
      raise exception 'O contrato % está cancelado e fica como histórico.', old.numero;
    end if;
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
end $function$;

create or replace function public.fn_propostas_trava_exclusao()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.proposta_links l
              where l.proposta_id = old.id and l.resposta is not null) then
    raise exception 'O cliente já respondeu a proposta % pelo link: ela não pode ser excluída.', old.numero;
  end if;
  if old.status in ('Aprovada', 'Cancelada') then
    raise exception 'A proposta % está % e não pode ser excluída.', old.numero, lower(old.status);
  end if;
  return old;
end $function$;

-- Cancelar não apaga o que já aconteceu: aprovação, PDF e qualificação ficam.
create or replace function public.fn_propostas_aprovacao()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if tg_op = 'INSERT' then
    new.aprovada_em := null; new.aprovada_por := null; new.aprovacao_forma := null;
  elsif new.status = 'Cancelada' or (new.status = 'Aprovada' and old.status = 'Aprovada') then
    new.aprovada_em := old.aprovada_em; new.aprovada_por := old.aprovada_por; new.aprovacao_forma := old.aprovacao_forma;
  elsif new.status <> 'Aprovada' then
    new.aprovada_em := null; new.aprovada_por := null; new.aprovacao_forma := null;
  else
    new.aprovada_em := now();
    new.aprovacao_forma := case
      when new.aditivo_obra_id is not null then 'aditivo'
      when exists (select 1 from public.proposta_links l
                    where l.proposta_id = new.id and l.resposta = 'aceita' and l.revogado_em is null) then 'link'
      else 'manual' end;
    new.aprovada_por := case when new.aprovacao_forma = 'manual' then auth.uid() end;
  end if;
  return new;
end $function$;

create or replace function public.fn_contratos_arquivo_assinado()
returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if new.status in ('Assinado', 'Encerrado') then
    if new.arquivo_path is null
       and (old.status not in ('Assinado', 'Encerrado') or old.arquivo_path is not null) then
      raise exception 'Anexe o PDF do contrato assinado.';
    end if;
  elsif old.status in ('Assinado', 'Encerrado') and new.status <> 'Cancelado' then
    -- Voltou para a mesa: o arquivo antigo não assina o texto novo.
    new.arquivo_path := null;
    new.arquivo_nome := null;
  end if;
  return new;
end $function$;

create or replace function public.fn_contratos_qualificacao()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  c public.clientes;
  e public.empresa_config;
  v_endereco text;
begin
  if new.status = 'Minuta' then
    new.qualificacao := null;
    return new;
  end if;
  if old.status <> 'Minuta' or new.status = 'Cancelado' then return new; end if;

  select * into c from public.clientes where id = new.cliente_id;
  select * into e from public.empresa_config limit 1;
  v_endereco := concat_ws(', ', nullif(btrim(c.logradouro),''), nullif(btrim(c.numero),''),
                          nullif(btrim(c.bairro),''), nullif(btrim(c.cidade),''), nullif(btrim(c.cep),''));
  new.qualificacao := jsonb_build_object(
    'cliente', jsonb_build_object('nome', c.nome, 'cpfCnpj', coalesce(c.cpf, c.cnpj, ''), 'endereco', v_endereco,
                                  'responsavel', coalesce(c.responsavel,''), 'tipoPessoa', c.tipo_pessoa),
    'empresa', jsonb_build_object('razaoSocial', e.razao_social, 'cnpj', e.cnpj, 'crea', e.crea, 'endereco', e.endereco,
                                  'telefone', e.telefone, 'email', e.email, 'site', e.site, 'responsavelTecnico', e.responsavel_tecnico));
  return new;
end $function$;

-- Contrato sem valor também pode ser cancelado.
create or replace function public.fn_contratos_exige_valor()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if tg_op = 'INSERT' or new.status not in ('Minuta', 'Cancelado') then
    raise exception 'Contrato sem valor: informe o valor da proposta antes de gerar ou emitir o contrato.';
  end if;
  return new;
end $function$;

create or replace function public.fn_contrato_clausulas_trava()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  v_numero text;
begin
  select c.numero into v_numero
    from public.contratos c
   where c.id in (
           case when tg_op <> 'INSERT' then old.contrato_id end,
           case when tg_op <> 'DELETE' then new.contrato_id end)
     and c.status in ('Assinado', 'Encerrado', 'Cancelado')
   limit 1;
  if found then
    raise exception 'O contrato % está assinado ou cancelado: as cláusulas não mudam.', v_numero;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $function$;

create or replace function public.fn_contrato_da_obra(p_projeto_id uuid)
returns uuid language sql stable security definer set search_path to 'public' as $function$
  select c.id from public.contratos c join public.projetos p on p.id = p_projeto_id
   where c.status not in ('Encerrado', 'Cancelado')
     and (c.projeto_id = p.id or (p.proposta_id is not null and c.proposta_id = p.proposta_id))
   order by (c.projeto_id = p.id) desc, c.created_at desc
   limit 1;
$function$;

revoke execute on function public.fn_propostas_cancela_contrato() from public, anon, authenticated;
revoke execute on function public.fn_contratos_cancelado_trava() from public, anon, authenticated;
