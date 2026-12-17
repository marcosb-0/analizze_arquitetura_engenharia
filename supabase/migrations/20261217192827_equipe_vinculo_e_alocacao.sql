-- Equipe: tipo de vínculo e alocação de profissionais em obras (17/dez/2026).
--
-- 1) `funcionarios.tipo_vinculo`. Registros que já existem NÃO viram CLT: o
--    default é 'Não informado', e é a ficha que classifica. `regime_encargos`
--    (Mensalista/Horista) continua separado: não é tipo de vínculo.
--
-- 2) `funcionario_alocacoes`: quem trabalha em qual obra, em que período e com
--    que percentual de dedicação. É um controle PRÓPRIO. Não é `projeto_equipe`
--    (acesso ao app de campo) nem o responsável da etapa do cronograma: os três
--    conceitos são independentes — alocar não dá acesso, revogar acesso não
--    encerra alocação.
--
--    - Sobreposição acima de 100% NÃO é barrada aqui: o cliente avisa e exige
--      confirmação (há situações excepcionais). O banco só garante 0 < % <= 100
--      em cada linha.
--    - Sem policy de DELETE: o histórico não se apaga. Encerrar é `situacao =
--      'Encerrada'` com `data_fim`.
--    - Não aloca quem está desligado (guarda abaixo).

alter table public.funcionarios
  add column if not exists tipo_vinculo text not null default 'Não informado'
  check (tipo_vinculo in ('Não informado','CLT','PJ','Autônomo','Terceirizado','Estagiário','Aprendiz','Temporário','Outro'));

comment on column public.funcionarios.tipo_vinculo is
  'Natureza do vínculo. ''Não informado'' é o estado dos cadastros anteriores a 17/dez/2026: nunca presumir CLT. Independe de regime_encargos.';

create table if not exists public.funcionario_alocacoes (
  id uuid primary key default gen_random_uuid(),
  -- `restrict`: funcionário e obra não se apagam com histórico pendurado.
  funcionario_id uuid not null references public.funcionarios(id) on delete restrict,
  projeto_id uuid not null references public.projetos(id) on delete restrict,
  funcao_na_obra text not null default '',
  percentual_alocacao numeric(5,2) not null check (percentual_alocacao > 0 and percentual_alocacao <= 100),
  data_inicio date not null,
  data_fim date,
  situacao text not null default 'Ativa' check (situacao in ('Ativa','Encerrada')),
  observacao text,
  criado_por uuid not null default auth.uid() references public.profiles(id),
  alterado_por uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint alocacao_fim_depois_do_inicio check (data_fim is null or data_fim >= data_inicio),
  -- Encerrada sem data de fim não diz até quando a pessoa esteve na obra.
  constraint alocacao_encerrada_tem_fim check (situacao <> 'Encerrada' or data_fim is not null)
);

comment on table public.funcionario_alocacoes is
  'Alocação de pessoas em obras (período + percentual). Independente de projeto_equipe (acesso ao app) e do responsável da etapa. Sem DELETE: encerrar, não apagar.';
comment on column public.funcionario_alocacoes.data_inicio is
  'Coluna `date`: exibir com formatarDataBR, não new Date().';

create index if not exists funcionario_alocacoes_func_idx on public.funcionario_alocacoes (funcionario_id);
create index if not exists funcionario_alocacoes_projeto_idx on public.funcionario_alocacoes (projeto_id);

-- Guarda: não abre alocação para quem foi desligado. SECURITY DEFINER porque lê
-- `funcionarios` (feedback_guard_security_definer): o financeiro lê, mas um guarda
-- que depende da policy de quem escreve falharia calado para outro papel.
create or replace function public.fn_alocacao_guarda()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  -- Reescrever uma alocação já encerrada (ex.: corrigir observação) não depende do status atual.
  if new.situacao = 'Ativa' and (tg_op = 'INSERT' or old.situacao <> 'Ativa') then
    select status into v_status from public.funcionarios where id = new.funcionario_id;
    if v_status is distinct from 'Ativo' then
      raise exception 'Não dá para alocar um colaborador desligado. Reative o cadastro primeiro.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.funcionario_id <> old.funcionario_id then
    raise exception 'A alocação não troca de pessoa: encerre esta e crie outra.';
  end if;
  return new;
end;
$$;

revoke execute on function public.fn_alocacao_guarda() from anon, authenticated, public;

drop trigger if exists trg_alocacao_guarda on public.funcionario_alocacoes;
create trigger trg_alocacao_guarda
  before insert or update on public.funcionario_alocacoes
  for each row execute function public.fn_alocacao_guarda();

-- Carimbo depois do guarda (BEFORE dispara em ordem alfabética: `trg_z_`).
create or replace function public.fn_alocacao_carimbo()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  new.alterado_por := auth.uid();
  if tg_op = 'UPDATE' then
    new.criado_por := old.criado_por;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

revoke execute on function public.fn_alocacao_carimbo() from anon, authenticated, public;

drop trigger if exists trg_z_alocacao_carimbo on public.funcionario_alocacoes;
create trigger trg_z_alocacao_carimbo
  before insert or update on public.funcionario_alocacoes
  for each row execute function public.fn_alocacao_carimbo();

alter table public.funcionario_alocacoes enable row level security;

-- Escrita só de admin/gestão; leitura também do financeiro. `campo` não tem
-- policy nenhuma (e ausência de policy é negar). Sem DELETE para ninguém.
drop policy if exists "admin_gestao_select_alocacoes" on public.funcionario_alocacoes;
create policy "admin_gestao_select_alocacoes" on public.funcionario_alocacoes for select
  using (coalesce(public.fn_current_role(), '') in ('admin','gestao','financeiro'));

drop policy if exists "admin_gestao_insert_alocacoes" on public.funcionario_alocacoes;
create policy "admin_gestao_insert_alocacoes" on public.funcionario_alocacoes for insert
  with check (coalesce(public.fn_current_role(), '') in ('admin','gestao'));

drop policy if exists "admin_gestao_update_alocacoes" on public.funcionario_alocacoes;
create policy "admin_gestao_update_alocacoes" on public.funcionario_alocacoes for update
  using (coalesce(public.fn_current_role(), '') in ('admin','gestao'))
  with check (coalesce(public.fn_current_role(), '') in ('admin','gestao'));

revoke all on public.funcionario_alocacoes from anon;
