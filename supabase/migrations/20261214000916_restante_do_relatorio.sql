-- Restante de docs/analise-fluxo-cliente-contrato.md: P5, A1, A3, A4, S4, P4, E4.

-- P5: transições de situação. Só a escrita pela API; link e aditivo passam por função.
create or replace function public.fn_propostas_trava_situacao()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.projetos where proposta_id = old.id) then
    raise exception 'A proposta % já tem obra: a situação não muda mais.', old.numero;
  end if;
  if (old.status, new.status) not in (
       ('Elaboração','Enviada'), ('Enviada','Aprovada'), ('Enviada','Rejeitada'),
       ('Enviada','Elaboração'), ('Rejeitada','Elaboração'), ('Aprovada','Elaboração')) then
    raise exception 'A proposta % não pode passar de "%" para "%".', old.numero, old.status, new.status;
  end if;
  if old.status = 'Aprovada' and exists (select 1 from public.contratos where proposta_id = old.id) then
    raise exception 'A proposta % tem contrato: exclua o contrato antes de revisar.', old.numero;
  end if;
  return new;
end $function$;

create trigger trg_propostas_trava_situacao before update of status on public.propostas
  for each row when (
    current_user in ('authenticated','anon') and pg_trigger_depth() = 0
    and old.aditivo_obra_id is null and old.status is distinct from new.status)
  execute function public.fn_propostas_trava_situacao();

-- A3: quando, por quem e como a proposta foi aprovada. Só o gatilho escreve.
alter table public.propostas
  add column aprovada_em timestamptz,
  add column aprovada_por uuid,
  add column aprovacao_forma text check (aprovacao_forma in ('manual','link','aditivo'));

create or replace function public.fn_propostas_aprovacao()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status <> 'Aprovada' or tg_op = 'INSERT' then
    new.aprovada_em := null; new.aprovada_por := null; new.aprovacao_forma := null;
  elsif old.status = 'Aprovada' then
    new.aprovada_em := old.aprovada_em; new.aprovada_por := old.aprovada_por; new.aprovacao_forma := old.aprovacao_forma;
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

create trigger trg_z_propostas_aprovacao before insert or update on public.propostas
  for each row execute function public.fn_propostas_aprovacao();

create or replace view public.v_propostas with (security_invoker = true) as
 select p.id, p.numero, p.cliente_id, p.descricao, p.valor_estimado, p.data_validade, p.status, p.created_at,
    p.updated_at, p.bdi_percentual, p.valor_manual, p.data_envio, p.motivo_rejeicao, p.bdi_visivel_pdf,
    p.prazo_execucao_dias,
    coalesce(i.qtd_itens, 0::bigint) as qtd_itens,
    coalesce(i.valor_itens, 0::numeric) as valor_itens,
    round(coalesce(i.valor_itens, 0::numeric) * (1::numeric + p.bdi_percentual / 100.0), 2) as valor_calculado,
    coalesce(s.qtd_secoes, 0::bigint) as qtd_secoes,
    p.apresentacao_documento, p.modalidade,
    coalesce(i.valor_itens_completo, 0::numeric) as valor_itens_completo,
    p.bdi_composicao, p.aditivo_obra_id, p.aditivo_id, p.tipo_obra, p.endereco_obra, p.area_m2,
    p.categoria_obra, p.nome_obra, p.endereco_obra_partes, p.aprovada_em, p.aprovacao_forma
   from public.propostas p
     left join lateral (select count(*) as qtd_itens,
            sum(public.fn_valor_contratado_linha(round(ip.quantidade * ip.preco_unitario, 2), ip.categoria, ip.peso_mao_de_obra, ip.peso_material, ip.peso_terceirizado, ip.peso_outros, p.modalidade)) as valor_itens,
            sum(round(ip.quantidade * ip.preco_unitario, 2)) as valor_itens_completo
           from public.itens_proposta ip where ip.proposta_id = p.id) i on true
     left join lateral (select count(*) as qtd_secoes
           from public.proposta_secoes ps where ps.proposta_id = p.id and length(btrim(ps.corpo)) > 0) s on true;

-- A1 + A4: para sair da Minuta o cliente precisa de documento e endereço, e a
-- qualificação das partes é gravada no contrato.
alter table public.contratos add column qualificacao jsonb;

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
  if old.status <> 'Minuta' then return new; end if;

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

-- A exigência vale para a API; a gravação abaixo vale sempre.
create or replace function public.fn_contratos_exige_cadastro()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.clientes c where c.id = new.cliente_id
              and (coalesce(c.cpf, c.cnpj, '') = '' or coalesce(btrim(c.logradouro),'') = '' or coalesce(btrim(c.cidade),'') = '')) then
    raise exception 'Complete o cadastro do cliente antes de emitir o contrato %: CPF/CNPJ, logradouro e cidade.', new.numero;
  end if;
  return new;
end $function$;

create trigger trg_contratos_exige_cadastro before update of status on public.contratos
  for each row when (
    current_user in ('authenticated','anon') and old.status = 'Minuta' and new.status <> 'Minuta')
  execute function public.fn_contratos_exige_cadastro();

create trigger trg_z_contratos_qualificacao before update of status on public.contratos
  for each row execute function public.fn_contratos_qualificacao();

create or replace view public.v_contratos with (security_invoker = true) as
 select c.id, c.numero, c.proposta_id, c.projeto_id, c.cliente_id, c.objeto, c.valor_total, c.prazo_execucao_dias,
    c.data_inicio, c.data_assinatura, c.forma_pagamento, c.reajuste, c.indice_reajuste, c.multa_percentual,
    c.juros_mora_percentual, c.garantia_meses, c.foro, c.observacoes, c.status, c.created_at, c.updated_at,
    coalesce(cl.qtd_clausulas, 0::bigint) as qtd_clausulas, p.numero as proposta_numero, c.arquivo_path,
    c.arquivo_nome, c.qualificacao
   from public.contratos c
     join public.propostas p on p.id = c.proposta_id
     left join lateral (select count(*) as qtd_clausulas from public.contrato_clausulas cc
           where cc.contrato_id = c.id and length(btrim(cc.corpo)) > 0) cl on true;

drop trigger trg_contratos_trava_edicao on public.contratos;
create trigger trg_contratos_trava_edicao before update on public.contratos
  for each row when (
    current_user in ('authenticated', 'anon')
    and old.status in ('Assinado', 'Encerrado') and new.status in ('Assinado', 'Encerrado')
    and (
      (old.numero, old.cliente_id, old.proposta_id, old.objeto, old.valor_total, old.prazo_execucao_dias,
       old.data_inicio, old.forma_pagamento, old.reajuste, old.indice_reajuste, old.multa_percentual,
       old.juros_mora_percentual, old.garantia_meses, old.foro, old.observacoes, old.qualificacao)
      is distinct from
      (new.numero, new.cliente_id, new.proposta_id, new.objeto, new.valor_total, new.prazo_execucao_dias,
       new.data_inicio, new.forma_pagamento, new.reajuste, new.indice_reajuste, new.multa_percentual,
       new.juros_mora_percentual, new.garantia_meses, new.foro, new.observacoes, new.qualificacao)
      or (old.data_assinatura is not null and new.data_assinatura is distinct from old.data_assinatura)
    )
  ) execute function public.fn_contratos_congelado();

-- S4: o PDF apontado tem de existir no bucket.
create or replace function public.fn_contratos_arquivo_existe()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if not exists (select 1 from storage.objects where bucket_id = 'contratos' and name = new.arquivo_path) then
    raise exception 'O arquivo do contrato % não foi encontrado. Envie o PDF de novo.', new.numero;
  end if;
  return new;
end $function$;

create trigger trg_contratos_arquivo_existe before update of arquivo_path on public.contratos
  for each row when (
    current_user in ('authenticated','anon')
    and new.arquivo_path is not null and new.arquivo_path is distinct from old.arquivo_path)
  execute function public.fn_contratos_arquivo_existe();

-- P4: número de proposta e de contrato excluído não volta.
insert into public.catalogo_sequencia (prefixo, proximo)
select left(numero, length(numero) - length(substring(numero from '\d+$')) - 1),
       max(substring(numero from '\d+$')::int) + 1
  from (select numero from public.propostas union all select numero from public.contratos) t
 where numero ~ '^(PROP|CONT)-\d{4}-\d+$'
 group by 1
on conflict (prefixo) do nothing;

create or replace function public.fn_proximo_numero_proposta(p_ano integer)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_serie text := 'PROP-' || p_ano::text;
  v_usado int;
  v_seq   int;
begin
  -- A sequência guarda o que já saiu; o max() cobre número informado à mão.
  select coalesce(max((substring(numero from '^' || v_serie || '-(\d+)$'))::int), 0)
    into v_usado from public.propostas where numero like v_serie || '-%';
  insert into public.catalogo_sequencia as s (prefixo, proximo) values (v_serie, v_usado + 2)
  on conflict (prefixo) do update set proximo = greatest(s.proximo, v_usado + 1) + 1
  returning proximo - 1 into v_seq;
  return v_serie || '-' || lpad(v_seq::text, 3, '0');
end $function$;

create or replace function public.fn_proximo_numero_contrato(p_ano integer)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  v_serie text := 'CONT-' || p_ano::text;
  v_usado int;
  v_seq   int;
begin
  select coalesce(max((substring(numero from '^' || v_serie || '-(\d+)$'))::int), 0)
    into v_usado from public.contratos where numero like v_serie || '-%';
  insert into public.catalogo_sequencia as s (prefixo, proximo) values (v_serie, v_usado + 2)
  on conflict (prefixo) do update set proximo = greatest(s.proximo, v_usado + 1) + 1
  returning proximo - 1 into v_seq;
  return v_serie || '-' || lpad(v_seq::text, 3, '0');
end $function$;

-- E4: aceite pelo link confere os dígitos do CPF/CNPJ.
create or replace function public.fn_documento_valido(p text)
returns boolean language sql immutable set search_path to '' as $function$
  select case
    when p !~ '^(\d{11}|\d{14})$' or p ~ '^(\d)\1+$' then false
    else (
      -- Dois dígitos verificadores; no CPF os pesos sobem sem parar, no CNPJ voltam em 9.
      select bool_and(
        (case when r.resto < 2 then 0 else 11 - r.resto end) = substr(p, r.pos, 1)::int)
        from (
          select pos, sum(substr(p, i, 1)::int *
                   case when length(p) = 11 then pos - i + 1 else ((pos - 1 - i) % 8) + 2 end) % 11 as resto
            from (values (length(p) - 1), (length(p))) v(pos)
            cross join lateral generate_series(1, pos - 1) i
           group by pos
        ) r
    )
  end
$function$;

create or replace function public.fn_aceite_confere_documento()
returns trigger language plpgsql set search_path to '' as $function$
begin
  raise exception 'CPF ou CNPJ inválido: confira os dígitos.';
end $function$;

create trigger trg_proposta_links_documento before update on public.proposta_links
  for each row when (old.resposta is null and new.resposta = 'aceita'
                     and new.aceite_documento is not null and not public.fn_documento_valido(new.aceite_documento))
  execute function public.fn_aceite_confere_documento();
create trigger trg_contrato_aditivos_documento before update on public.contrato_aditivos
  for each row when (old.status is distinct from new.status and new.status = 'Aceito'
                     and new.aceite_documento is not null and not public.fn_documento_valido(new.aceite_documento))
  execute function public.fn_aceite_confere_documento();

revoke execute on function public.fn_propostas_trava_situacao() from public, anon, authenticated;
revoke execute on function public.fn_propostas_aprovacao() from public, anon, authenticated;
revoke execute on function public.fn_contratos_exige_cadastro() from public, anon, authenticated;
revoke execute on function public.fn_contratos_qualificacao() from public, anon, authenticated;
revoke execute on function public.fn_contratos_arquivo_existe() from public, anon, authenticated;
revoke execute on function public.fn_aceite_confere_documento() from public, anon, authenticated;
