import { useState } from 'react';
import type { AlocacaoObra, Funcionario, Projeto } from '../../../types';
import { situacaoTemporal, sobrealocadosEm, type SituacaoTemporal } from '../../../lib/alocacao';
import { formatarDataBR, hojeISO } from '../../../lib/data';
import { Aviso, Button, Chip, Typography, type TomChip } from '../../ui';
import FormularioAlocacao from './FormularioAlocacao';

const TOM: Record<SituacaoTemporal, TomChip> = { Atual: 'positivo', Futura: 'informativo', Anterior: 'neutro' };
const ORDEM: SituacaoTemporal[] = ['Atual', 'Futura', 'Anterior'];
const TITULO: Record<SituacaoTemporal, string> = { Atual: 'Obras atuais', Futura: 'Obras futuras', Anterior: 'Obras anteriores' };

/**
 * As alocações de UMA pessoa, na ficha. A lista é a mesma de Equipe › Alocação (um só hook no
 * conector); aqui só se recorta por pessoa. Sem registro não é "disponível": é "sem registro".
 */
export default function AlocacaoDaPessoa({ funcionario, alocacoes, projetos, onSalvar }: {
  funcionario: Funcionario;
  /** Todas as alocações: o aviso de sobrealocação do formulário precisa ver as outras linhas. */
  alocacoes: AlocacaoObra[];
  projetos: Projeto[];
  /** Ausente = só leitura. */
  onSalvar?: (a: AlocacaoObra | Omit<AlocacaoObra, 'id'>) => Promise<boolean>;
}) {
  const hoje = hojeISO();
  const [form, setForm] = useState<{ editando?: AlocacaoObra } | null>(null);
  const dela = alocacoes.filter((a) => a.funcionarioId === funcionario.id);
  const exc = sobrealocadosEm(dela, hoje).get(funcionario.id);
  const ativo = funcionario.status === 'Ativo';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Typography type="body-xs" color="muted">Em quais obras a pessoa trabalha, com quanta dedicação. Não dá acesso ao app de campo.</Typography>
        {onSalvar && (
          <Button tamanho="sm" variante="secundario" disabled={!ativo} title={ativo ? undefined : 'Colaborador desligado não recebe novas alocações.'} onClick={() => setForm({})}>
            Nova alocação
          </Button>
        )}
      </div>
      {exc && <Aviso tom="negativo">Sobrealocação: {exc}% somados nas obras em vigor hoje.</Aviso>}
      {dela.length === 0 && <Typography type="body-sm" color="muted">Nenhuma alocação registrada para esta pessoa. Isso não quer dizer que esteja disponível.</Typography>}
      {ORDEM.map((situacao) => {
        const grupo = dela.filter((a) => situacaoTemporal(a, hoje) === situacao).sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
        if (!grupo.length) return null;
        return (
          <section key={situacao} className="space-y-1">
            <Typography type="body-sm" weight="semibold">{TITULO[situacao]}</Typography>
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {grupo.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="flex-1 min-w-[10rem]">
                    <span className="font-semibold text-slate-800">{projetos.find((p) => p.id === a.projetoId)?.nome ?? 'Obra'}</span>
                    <span className="block text-xs text-slate-500">
                      {a.funcaoNaObra || funcionario.cargo} · {a.percentual}% · {formatarDataBR(a.dataInicio)}{a.dataFim ? ` a ${formatarDataBR(a.dataFim)}` : ' em diante'}
                    </span>
                  </span>
                  <Chip tom={TOM[situacao]}>{situacao}</Chip>
                  {onSalvar && situacao !== 'Anterior' && a.situacao === 'Ativa' && (
                    <Button tamanho="sm" variante="fantasma" onClick={() => setForm({ editando: a })}>Editar</Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {form && onSalvar && (
        <FormularioAlocacao
          pessoas={[funcionario]}
          projetos={projetos}
          alocacoes={alocacoes}
          editando={form.editando}
          funcionarioId={funcionario.id}
          onSalvar={onSalvar}
          onFechar={() => setForm(null)}
        />
      )}
    </div>
  );
}
