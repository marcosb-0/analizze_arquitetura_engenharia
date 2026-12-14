-- "Cancelada": roda inteiro num bloco que termina em `raise exception`: nada é gravado.
-- PRÉ-REQUISITO: um admin ativo.
do $$
declare
  r text := ''; v_admin uuid; v_cli uuid; p uuid; q uuid; c uuid; t text; tk text; n int;
begin
  select id into v_admin from public.profiles where role='admin' and active limit 1;
  if v_admin is null then raise exception 'PRÉ-REQUISITO: nenhum admin ativo.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',v_admin,'role','authenticated')::text, true);
  set local role authenticated;
  insert into public.clientes (nome, tipo_pessoa, cpf, logradouro, cidade)
    values ('ZZ completo','CPF','111.444.777-35','Rua A','Natal - RN') returning id into v_cli;

  -- enviada com link: o link morre
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_cli,'ZZ link',100) returning id into q;
  select public.proposta_link_criar(q, '{"proposta":{"valorEstimado":100}}'::jsonb) into tk;
  update public.propostas set status='Cancelada', motivo_rejeicao='desistiu' where id=q;
  reset role;
  select public.fn_proposta_link_situacao(l) into t from public.proposta_links l where l.token=tk;
  r := r || format('[%s] link %s. ', case when t='encerrada' then 'ok' else 'FALHOU' end, t);
  set local role authenticated;
  begin update public.propostas set status='Elaboração' where id=q; r := r || '[FALHOU reativou] ';
  exception when others then r := r || '[ok] não reativa. '; end;
  begin delete from public.propostas where id=q; get diagnostics n = row_count; r := r || format('[FALHOU excluiu %s] ', n);
  exception when others then r := r || '[ok] não exclui. '; end;
  begin perform public.fn_gerar_contrato_from_proposta(q); r := r || '[FALHOU gerou] ';
  exception when others then r := r || '[ok] não gera contrato. '; end;

  -- retomar é duplicar: a cópia nasce limpa
  p := (public.fn_duplicar_proposta(q))::uuid;
  select format('%s/%s/%s', status, motivo_rejeicao is null, aprovada_em is null) into t from public.propostas where id=p;
  r := r || format('[%s] cópia (%s). ', case when t='Elaboração/t/t' then 'ok' else 'FALHOU' end, t);

  -- aprovada com contrato assinado, sem obra: distrato guarda tudo
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_cli,'ZZ distrato',1000) returning id into p;
  update public.propostas set status='Enviada' where id=p;
  update public.propostas set status='Aprovada' where id=p;
  c := public.fn_gerar_contrato_from_proposta(p);
  begin update public.contratos set status='Cancelado' where id=c; r := r || '[FALHOU cancelou pela API] ';
  exception when others then r := r || '[ok] contrato não se cancela sozinho. '; end;
  reset role;
  insert into storage.objects (bucket_id, name) values ('contratos','zz/c.pdf');
  set local role authenticated;
  update public.contratos set status='Assinado', data_assinatura=current_date, arquivo_path='zz/c.pdf' where id=c;
  update public.propostas set status='Cancelada', motivo_rejeicao='distrato' where id=p;
  select format('%s/%s/%s/%s', k.status, k.arquivo_path, k.qualificacao is not null, x.aprovada_em is not null)
    into t from public.contratos k join public.propostas x on x.id=k.proposta_id where k.id=c;
  r := r || format('[%s] distrato guarda (%s). ', case when t='Cancelado/zz/c.pdf/t/t' then 'ok' else 'FALHOU' end, t);
  update public.propostas set updated_at=now() where id=p;
  r := r || format('[%s] aprovação segue. ', case when (select aprovada_em is not null from public.propostas where id=p) then 'ok' else 'FALHOU' end);
  begin update public.contratos set objeto='outro' where id=c; r := r || '[FALHOU editou] ';
  exception when others then r := r || '[ok] não edita. '; end;
  begin update public.contratos set status='Minuta' where id=c; r := r || '[FALHOU reativou contrato] ';
  exception when others then r := r || '[ok] contrato não volta. '; end;
  begin update public.contrato_clausulas set corpo='x' where contrato_id=c; get diagnostics n = row_count;
    r := r || format('[%s] cláusulas (%s linhas). ', case when n=0 then 'ok' else 'FALHOU' end, n);
  exception when others then r := r || '[ok] cláusulas travadas. '; end;
  begin delete from public.contratos where id=c; r := r || '[FALHOU excluiu contrato] ';
  exception when others then r := r || '[ok] contrato não exclui. '; end;

  -- minuta sem valor também cancela junto
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_cli,'ZZ minuta',10) returning id into p;
  update public.propostas set status='Enviada' where id=p;
  update public.propostas set status='Aprovada' where id=p;
  c := public.fn_gerar_contrato_from_proposta(p);
  reset role; update public.contratos set valor_total=0 where id=c; set local role authenticated;
  update public.propostas set status='Cancelada' where id=p;
  select format('%s/%s', status, qualificacao is null) into t from public.contratos where id=c;
  r := r || format('[%s] minuta (%s). ', case when t='Cancelado/t' then 'ok' else 'FALHOU' end, t);

  -- com obra não cancela
  insert into public.propostas (cliente_id, descricao, valor_manual) values (v_cli,'ZZ obra',10) returning id into p;
  update public.propostas set status='Enviada' where id=p;
  update public.propostas set status='Aprovada' where id=p;
  c := public.fn_gerar_contrato_from_proposta(p);
  update public.contratos set status='Assinado', data_assinatura=current_date, arquivo_path='zz/c.pdf' where id=c;
  reset role;
  insert into public.projetos (nome, cliente_id, proposta_id, data_fim) values ('ZZ obra', v_cli, p, current_date+30);
  set local role authenticated;
  begin update public.propostas set status='Cancelada' where id=p; r := r || '[FALHOU cancelou com obra] ';
  exception when others then r := r || '[ok] com obra não cancela. '; end;

  raise exception 'RESULTADO: %', r;
end $$;
