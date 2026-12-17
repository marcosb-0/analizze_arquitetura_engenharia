-- ============================================================
-- Vínculo e alocação de profissionais — teste executável
-- ============================================================
-- Cobre 20261217192827_equipe_vinculo_e_alocacao.sql.
--
--   psql "$DATABASE_URL" -f supabase/tests/alocacao.sql
--
-- Nada é persistido: o bloco termina num `raise exception` com o relatório.
-- PRÉ-REQUISITOS: 2 admins ativos (o teste rebaixa um), 1 funcionário ativo e 1 obra.
--
-- O QUE ESTE TESTE PROTEGE
-- 1. Cadastros antigos NÃO viram CLT: o default de `tipo_vinculo` é 'Não informado'.
-- 2. `campo` não lê nem escreve alocação (ela carrega o histórico de pessoas e obras).
-- 3. `financeiro` só lê.
-- 4. Ninguém apaga alocação: não há policy de DELETE (histórico).
-- 5. Não se aloca quem está desligado, e não se troca a pessoa de uma alocação.
-- 6. Sobrealocação NÃO é barrada no banco (o cliente avisa e pede confirmação).
do $$
declare
  v_alvo uuid; v_admin uuid; v_func uuid; v_proj uuid; v_aloc uuid;
  v_res text := E'\n'; v_n int; v_def text;
begin
  select id into v_alvo  from public.profiles where role='admin' and active order by created_at limit 1;
  select id into v_admin from public.profiles where role='admin' and active and id <> v_alvo limit 1;
  if v_admin is null then raise exception 'PRÉ-REQUISITO: 2 admins ativos.'; end if;
  select id into v_func from public.funcionarios where status = 'Ativo' limit 1;
  select id into v_proj from public.projetos limit 1;
  if v_func is null or v_proj is null then raise exception 'PRÉ-REQUISITO: 1 funcionário ativo e 1 obra.'; end if;

  -- 1. Legado não vira CLT.
  select column_default into v_def from information_schema.columns
   where table_schema='public' and table_name='funcionarios' and column_name='tipo_vinculo';
  if v_def like '%Não informado%' then v_res := v_res || '[OK ] tipo_vinculo nasce Não informado' || E'\n';
  else v_res := v_res || '[FALHA] default de tipo_vinculo: ' || coalesce(v_def,'(nenhum)') || E'\n'; end if;
  select count(*) into v_n from public.funcionarios where tipo_vinculo = 'CLT';
  v_res := v_res || format('[INFO] %s funcionário(s) classificados como CLT hoje%s', v_n, E'\n');

  -- ==========================================================
  -- admin: cria (dedicação 100% e depois +50% na mesma pessoa = sobrealocação aceita)
  -- ==========================================================
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role','authenticated')::text, true);
  update public.profiles set role = 'gestao' where id = v_alvo;
  perform set_config('request.jwt.claims', json_build_object('sub', v_alvo, 'role','authenticated')::text, true);
  set local role authenticated;

  insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
  values (v_func, v_proj, 100, current_date) returning id into v_aloc;
  v_res := v_res || '[OK ] gestão cria alocação' || E'\n';

  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 50, current_date);
    v_res := v_res || '[OK ] banco não barra sobrealocação (o cliente confirma)' || E'\n';
  exception when others then
    v_res := v_res || '[FALHA] banco barrou sobrealocação: ' || sqlerrm || E'\n';
  end;

  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 0, current_date);
    v_res := v_res || '[FALHA] aceitou 0%' || E'\n';
  exception when others then v_res := v_res || '[OK ] 0% recusado' || E'\n'; end;

  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 101, current_date);
    v_res := v_res || '[FALHA] aceitou 101%' || E'\n';
  exception when others then v_res := v_res || '[OK ] 101% recusado' || E'\n'; end;

  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio, data_fim)
    values (v_func, v_proj, 50, current_date, current_date - 1);
    v_res := v_res || '[FALHA] aceitou fim antes do início' || E'\n';
  exception when others then v_res := v_res || '[OK ] fim antes do início recusado' || E'\n'; end;

  begin
    update public.funcionario_alocacoes set situacao = 'Encerrada' where id = v_aloc;
    v_res := v_res || '[FALHA] encerrou sem data de fim' || E'\n';
  exception when others then v_res := v_res || '[OK ] encerrar exige data de fim' || E'\n'; end;
  update public.funcionario_alocacoes set situacao = 'Encerrada', data_fim = current_date where id = v_aloc;
  v_res := v_res || '[OK ] encerra com data de fim' || E'\n';

  begin
    update public.funcionario_alocacoes set funcionario_id = (select id from public.funcionarios where id <> v_func limit 1) where id = v_aloc;
    v_res := v_res || '[FALHA] trocou a pessoa da alocação' || E'\n';
  exception when others then v_res := v_res || '[OK ] alocação não troca de pessoa' || E'\n'; end;

  delete from public.funcionario_alocacoes where id = v_aloc;
  get diagnostics v_n = row_count;
  if v_n = 0 then v_res := v_res || '[OK ] ninguém apaga alocação (sem policy de DELETE)' || E'\n';
  else v_res := v_res || '[FALHA] DELETE apagou alocação' || E'\n'; end if;

  -- 5. Desligado não recebe alocação nova.
  reset role;
  update public.funcionarios set status = 'Inativo' where id = v_func;
  perform set_config('request.jwt.claims', json_build_object('sub', v_alvo, 'role','authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 50, current_date);
    v_res := v_res || '[FALHA] alocou colaborador desligado' || E'\n';
  exception when others then v_res := v_res || format('[OK ] desligado recusado (%s)%s', sqlerrm, E'\n'); end;
  reset role;
  update public.funcionarios set status = 'Ativo' where id = v_func;

  -- ==========================================================
  -- financeiro: só lê
  -- ==========================================================
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role','authenticated')::text, true);
  update public.profiles set role = 'financeiro' where id = v_alvo;
  perform set_config('request.jwt.claims', json_build_object('sub', v_alvo, 'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.funcionario_alocacoes;
  if v_n > 0 then v_res := v_res || '[OK ] financeiro lê alocações' || E'\n';
  else v_res := v_res || '[FALHA] financeiro não leu alocações' || E'\n'; end if;
  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 10, current_date);
    v_res := v_res || '[FALHA] financeiro escreveu alocação' || E'\n';
  exception when others then v_res := v_res || '[OK ] financeiro não escreve' || E'\n'; end;

  -- ==========================================================
  -- campo: nem lê nem escreve
  -- ==========================================================
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role','authenticated')::text, true);
  update public.profiles set role = 'campo' where id = v_alvo;
  perform set_config('request.jwt.claims', json_build_object('sub', v_alvo, 'role','authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.funcionario_alocacoes;
  if v_n = 0 then v_res := v_res || '[OK ] campo não lê alocações' || E'\n';
  else v_res := v_res || '[FALHA] campo leu alocações' || E'\n'; end if;
  begin
    insert into public.funcionario_alocacoes (funcionario_id, projeto_id, percentual_alocacao, data_inicio)
    values (v_func, v_proj, 10, current_date);
    v_res := v_res || '[FALHA] campo escreveu alocação' || E'\n';
  exception when others then v_res := v_res || '[OK ] campo não escreve' || E'\n'; end;

  -- anon
  reset role;
  set local role anon;
  begin
    perform 1 from public.funcionario_alocacoes limit 1;
    v_res := v_res || '[FALHA] anon leu alocações' || E'\n';
  exception when others then v_res := v_res || '[OK ] anon sem acesso à tabela' || E'\n'; end;

  reset role;
  raise exception 'ALOCAÇÃO — transacao revertida, nada foi gravado:%', v_res;
end $$;
