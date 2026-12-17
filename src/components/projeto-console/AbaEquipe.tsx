import { useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { Acesso } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useFuncionariosDados } from '../../contexts/DadosContext';
import { useAlocacoes } from '../../hooks/useAlocacoes';
import { situacaoTemporal } from '../../lib/alocacao';
import { formatarDataBR, hojeISO } from '../../lib/data';
import ModalMembroEquipe from './ModalMembroEquipe';
import type { DadosDaObra } from './useDadosDaObra';
import { Avatar, Button, Card, Chip, GRADE_PAINEIS, IconButton, SECAO_ESPACO, Secao, Titulo, Typography } from '../ui';

interface Props {
  projetoId: string;
  dados: DadosDaObra;
  perfisCampo: Acesso[];
  onAddMembro: (projetoId: string, profileId: string, papel: string) => Promise<boolean>;
  onRemoveMembro: (id: string) => void;
}

export default function AbaEquipe({
  projetoId,
  dados,
  perfisCampo,
  onAddMembro,
  onRemoveMembro,
}: Props) {
  const { encarregados, equipe, perfisDisponiveis } = dados;
  const [concedendo, setConcedendo] = useState(false);
  // Equipe ALOCADA é um registro próprio (Equipe › Alocação). Não sai do cronograma nem do acesso ao
  // app: os três são independentes. O campo não lê a tabela, então nem busca.
  const { role } = useAuth();
  const { funcionarios } = useFuncionariosDados();
  const leAlocacao = role === 'admin' || role === 'gestao' || role === 'financeiro';
  const { alocacoes, loading: carregandoAlocacoes } = useAlocacoes(leAlocacao);
  const hoje = hojeISO();
  const daObra = alocacoes
    .filter((a) => a.projetoId === projetoId && situacaoTemporal(a, hoje) !== 'Anterior')
    .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));

  return (
    /* Os dois blocos eram `<h4>` de 14px em CAIXA ALTA (a forma que o app
       reserva para rótulo de 12px), separados por um `border-t` solto acima do
       segundo. Viraram duas `<Secao>`: mesmo título, mesmo divisor e o mesmo
       ritmo de 32px do resto das telas. */
    <div id="tab-pane-equipe" className={`${SECAO_ESPACO} text-left`}>
      {leAlocacao && (
        <Secao
          titulo="Equipe alocada"
          descricao="Quem está registrado como trabalhando nesta obra, hoje ou em período futuro. Cadastro em Equipe › Alocação."
        >
          {carregandoAlocacoes ? (
            <Typography type="body-sm" color="muted">Carregando alocações…</Typography>
          ) : daObra.length === 0 ? (
            <Typography type="body-sm" color="muted" className="italic">Nenhuma pessoa alocada a esta obra.</Typography>
          ) : (
            <ul className="divide-y divide-slate-100">
              {daObra.map((a) => {
                const pessoa = funcionarios.find((f) => f.id === a.funcionarioId);
                const futura = situacaoTemporal(a, hoje) === 'Futura';
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                    <Avatar nome={pessoa?.nome ?? 'Equipe'} />
                    <span className="flex-1 min-w-[10rem]">
                      <span className="font-semibold text-slate-900 block">{pessoa?.nome ?? 'Colaborador'}</span>
                      <span className="text-xs text-slate-500">
                        {a.funcaoNaObra || pessoa?.cargo} · {a.percentual}% · {formatarDataBR(a.dataInicio)}{a.dataFim ? ` a ${formatarDataBR(a.dataFim)}` : ' em diante'}
                      </span>
                    </span>
                    <Chip tom={futura ? 'informativo' : 'positivo'}>{futura ? 'Futura' : 'Atual'}</Chip>
                  </li>
                );
              })}
            </ul>
          )}
        </Secao>
      )}

      <Secao
        titulo="Responsáveis pelas etapas"
        descricao="Encarregados das frentes de trabalho ativas do cronograma. Não é a equipe alocada: indica quem responde por cada etapa."
      >
        {/* Um encarregado por cartão, com as frentes dele. */}
        <div className={GRADE_PAINEIS.lista}>
          {encarregados.length === 0 ? (
            <Typography type="body-sm" color="muted" className="italic col-span-full">
              Nenhuma equipe alocada a etapas no momento.
            </Typography>
          ) : (
            encarregados.map(({ chave, funcionario, etapas }) => (
              <Card key={chave} className="flex items-start gap-3">
                {/* O disco era `bg-blue-50` com borda e `shadow-cartao`, e calculava
                    as iniciais por conta própria — a quarta receita de avatar do
                    app. Ver o cabeçalho de `ui/Avatar.tsx`. */}
                <Avatar nome={funcionario?.nome ?? 'Equipe'} tamanho="md" />

                <div className="flex-1 min-w-0 space-y-1 text-left">
                  <Titulo papel="item" como="h5" className="truncate">
                    {funcionario ? funcionario.nome : 'Etapas sem encarregado definido'}
                  </Titulo>
                  <Typography type="body-xs" weight="semibold" color="muted" className="truncate">
                    {funcionario ? funcionario.cargo : 'Atribua um responsável na aba Cronograma'}
                  </Typography>

                  <div className="pt-1.5 space-y-1.5">
                    <span className="text-xs font-semibold text-slate-500 block">
                      {etapas.length === 1
                        ? 'Frente de trabalho'
                        : `${etapas.length} frentes de trabalho`}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {etapas.map((nome, i) => (
                        <Chip key={`${chave}-${i}`} tom="neutro" className="px-2 py-0.5">
                          {nome}
                        </Chip>
                      ))}
                    </div>
                  </div>

                  {funcionario && (
                    <div className="pt-2 mt-1.5 border-t border-slate-100 space-y-0.5 text-xs text-slate-500">
                      <p className="font-mono">{funcionario.telefone}</p>
                      <p className="truncate" title={funcionario.email}>
                        {funcionario.email}
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      </Secao>

      {/* Quem pode ver/medir esta obra pelo app de campo. */}
      <Secao
        icone={<ShieldCheck size={14} />}
        titulo="Acesso ao app de campo"
        descricao="Usuários com permissão para medir e visualizar esta obra pelo aplicativo móvel."
        acoes={
          <Button id="console-add-membro-equipe-btn" onClick={() => setConcedendo(true)}>
            <UserPlus size={14} />
            <span>Conceder acesso</span>
          </Button>
        }
      >
        {equipe.length === 0 ? (
          <Typography type="body-sm" color="muted" className="italic">
            Nenhum usuário de campo tem acesso a esta obra ainda.
          </Typography>
        ) : (
          <div className="divide-y divide-slate-100">
            {equipe.map((membro) => {
              const perfil = perfisCampo.find((p) => p.id === membro.profileId);
              return (
                <div key={membro.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar nome={perfil?.fullName || perfil?.email} />
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 block truncate">
                        {perfil?.fullName || perfil?.email || 'Usuário removido'}
                      </span>
                      {membro.papel && (
                        <span className="text-xs text-slate-500">{membro.papel}</span>
                      )}
                    </div>
                  </div>
                  <IconButton
                    rotulo="Revogar acesso"
                    tom="perigo"
                    tamanho="sm"
                    onClick={() => onRemoveMembro(membro.id)}
                  >
                    <Trash2 size={12} />
                  </IconButton>
                </div>
              );
            })}
          </div>
        )}
      </Secao>

      <ModalMembroEquipe
        aberto={concedendo}
        onFechar={() => setConcedendo(false)}
        perfisDisponiveis={perfisDisponiveis}
        onConceder={(profileId, papel) => onAddMembro(projetoId, profileId, papel)}
      />
    </div>
  );
}
