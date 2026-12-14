-- Travas do fluxo cliente → proposta → contrato. Roda inteiro num bloco que termina
-- em `raise exception`: nada é gravado. PRÉ-REQUISITO: um admin ativo.
do $$
declare
  r text := ''; v_admin uuid; v_cli uuid; v_sem uuid; p uuid; q uuid; c uuid; c2 uuid; o uuid; ad uuid;
  v_num text; v_num2 text; t text; x record;
begin
  select id into v_admin from public.profiles where role='admin' and active limit 1;
  if v_admin is null then raise exception 'PRÉ-REQUISITO: nenhum admin ativo.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',v_admin,'role','authenticated')::text, true);
  set local role authenticated;

  -- P5: nenhuma proposta existente quebra ao ser gravada sem mudar de situação
  for x in select id from public.propostas loop
    update public.propostas set status=status where id=x.id;
  end loop;
  r := r || '[ok] existentes gravam. ';

  insert into public.clientes (nome, tipo_pessoa, cpf, logradouro, cidade)
    values ('ZZ completo','CPF','111.444.777-35','Rua A','Natal - RN') returning id into v_cli;
  insert into public.clientes (nome) values ('ZZ sem cadastro') returning id into v_sem;
  insert into public.propostas (cliente_id, descricao, valor_manual, prazo_execucao_dias) values (v_cli,'ZZ',1000,30) returning id into p;

  -- P5
  begin update public.propostas set status='Aprovada' where id=p; r := r || '[FALHOU Elaboração->Aprovada] ';
  exception when others then r := r || '[ok] Elaboração não aprova direto. '; end;
  update public.propostas set status='Enviada' where id=p;
  update public.propostas set status='Rejeitada' where id=p;
  update public.propostas set status='Elaboração' where id=p;
  update public.propostas set status='Enviada' where id=p;
  update public.propostas set status='Aprovada' where id=p;
  r := r || '[ok] caminho da tela. ';

  -- A3
  select format('%s/%s', aprovacao_forma, aprovada_por = v_admin) into t from public.propostas where id=p;
  r := r || format('[%s] aprovação registrada (%s). ', case when t='manual/t' then 'ok' else 'FALHOU' end, t);
  update public.propostas set aprovada_em = '2000-01-01', aprovacao_forma='link' where id=p;
  r := r || format('[%s] registro não se forja. ', case when (select aprovacao_forma='manual' and aprovada_em > '2001-01-01' from public.v_propostas where id=p) then 'ok' else 'FALHOU' end);

  c := public.fn_gerar_contrato_from_proposta(p);
  begin update public.propostas set status='Elaboração' where id=p; r := r || '[FALHOU revisou com contrato] ';
  exception when others then r := r || '[ok] com contrato não revisa. '; end;

  -- A1
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_sem,'ZZ sem',500) returning id into q;
  update public.propostas set status='Enviada' where id=q;
  update public.propostas set status='Aprovada' where id=q;
  c2 := public.fn_gerar_contrato_from_proposta(q);
  begin update public.contratos set status='Emitido' where id=c2; r := r || '[FALHOU emitiu sem cadastro] ';
  exception when others then r := r || format('[%s] sem cadastro não emite. ', case when sqlerrm like 'Complete o cadastro%' then 'ok' else sqlerrm end); end;

  -- S4
  begin update public.contratos set arquivo_path='nao-existe.pdf' where id=c; r := r || '[FALHOU arquivo inexistente] ';
  exception when others then r := r || format('[%s] arquivo inexistente recusado. ', case when sqlerrm like '%não foi encontrado%' then 'ok' else sqlerrm end); end;
  reset role;
  insert into storage.objects (bucket_id, name) values ('contratos','zz/teste.pdf');
  set local role authenticated;
  update public.contratos set status='Emitido' where id=c;
  update public.contratos set status='Assinado', data_assinatura=current_date, arquivo_path='zz/teste.pdf' where id=c;

  -- A4
  select qualificacao #>> '{cliente,nome}' into t from public.v_contratos where id=c;
  r := r || format('[%s] qualificação gravada (%s). ', case when t='ZZ completo' then 'ok' else 'FALHOU' end, t);
  begin update public.contratos set qualificacao='{}' where id=c; r := r || '[FALHOU reescreveu qualificação] ';
  exception when others then r := r || '[ok] qualificação congelada. '; end;
  update public.contratos set status='Encerrado' where id=c;
  -- contrato antigo, sem cadastro completo, continua podendo encerrar
  for x in select id from public.contratos where status='Assinado' loop
    update public.contratos set status='Encerrado' where id=x.id;
  end loop;
  r := r || '[ok] encerra os antigos. ';

  -- P4
  delete from public.contratos where id=c2;
  insert into public.propostas (cliente_id, descricao) values (v_cli,'ZZ ultima') returning id, numero into q, v_num;
  delete from public.propostas where id=q;
  insert into public.propostas (cliente_id, descricao) values (v_cli,'ZZ seguinte') returning numero into v_num2;
  r := r || format('[%s] número não volta (%s -> %s). ', case when v_num2 > v_num then 'ok' else 'FALHOU' end, v_num, v_num2);

  -- E4 + aditivo em contrato assinado
  update public.contratos set status='Assinado' where id=c;
  reset role;
  insert into public.projetos (nome, cliente_id, proposta_id, data_fim) values ('ZZ obra', v_cli, p, current_date+30) returning id into o;
  insert into public.contrato_aditivos (projeto_id, contrato_id, numero, motivo, prazo_dias, valor_delta, status, token, enviado_em, expira_em, contrato_valor_antes, contrato_prazo_antes, obra_fim_antes)
    values (o, c, 1, 'ZZ', 5, 500, 'Enviado', 'zz-token-teste', now(), current_date+10, 1000, 30, current_date+30) returning id into ad;
  insert into public.contrato_aditivo_itens (aditivo_id, eh_novo, categoria, descricao, unidade, quantidade_delta, valor_delta, ordem)
    values (ad, true, 'Serviços', 'ZZ item', 'un', 1, 500, 0);
  set local role anon;
  begin perform public.aditivo_link_responder('zz-token-teste', true, 'Fulano', '12345678901'); r := r || '[FALHOU aceitou CPF inválido] ';
  exception when others then r := r || format('[%s] CPF inválido recusado. ', case when sqlerrm like 'CPF ou CNPJ inválido%' then 'ok' else sqlerrm end); end;
  r := r || '[aditivo] ' || public.aditivo_link_responder('zz-token-teste', true, 'Fulano', '12345678909') || '. ';
  reset role;
  r := r || format('[%s] CNPJ. ', case when public.fn_documento_valido('11222333000181') and not public.fn_documento_valido('11222333000180') and public.fn_documento_valido('11144477735') then 'ok' else 'FALHOU' end);

  -- P5 pelo link público: Enviada -> Aprovada registrada como 'link'
  set local role authenticated;
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_cli,'ZZ link',100) returning id into q;
  select public.proposta_link_criar(q, jsonb_build_object('proposta', jsonb_build_object('valorEstimado', 100))) into t;
  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform public.proposta_link_responder(t, true, 'Fulano', '11144477735');
  reset role;
  select format('%s/%s', status, aprovacao_forma) into t from public.propostas where id=q;
  r := r || format('[%s] aceite pelo link (%s). ', case when t='Aprovada/link' then 'ok' else 'FALHOU' end, t);

  raise exception 'RESULTADO: %', r;
end $$;
