import { useMemo } from 'react';
import type { AlocacaoObra, Funcionario, Projeto } from '../../types';
import { formatarDataBR, hojeISO } from '../../lib/data';
import { Aviso, Typography } from '../ui';

interface Evento { data: string; texto: string }

/**
 * Histórico da pessoa. Só entra o que tem origem GRAVADA: as datas do cadastro (carimbos do banco)
 * e as alocações em obra, que nunca são apagadas. Mudança de vínculo, de cargo, desligamento e
 * reativação ainda não são registradas em lugar nenhum — por isso o aviso, em vez de uma linha do
 * tempo que fingiria saber.
 */
export default function HistoricoColaborador({ funcionario: f, alocacoes, projetos }: {
  funcionario: Funcionario;
  /** Só as desta pessoa. */
  alocacoes: AlocacaoObra[];
  projetos: Projeto[];
}) {
  const eventos = useMemo(() => {
    const hoje = hojeISO();
    const obra = (id: string) => projetos.find((p) => p.id === id)?.nome ?? 'obra removida';
    const lista: Evento[] = [];
    for (const a of alocacoes) {
      const funcao = a.funcaoNaObra ? `, como ${a.funcaoNaObra}` : '';
      lista.push({ data: a.dataInicio, texto: `${a.dataInicio > hoje ? 'Alocação prevista' : 'Alocado'} em ${obra(a.projetoId)} (${a.percentual}%${funcao})` });
      if (a.dataFim && (a.situacao === 'Encerrada' || a.dataFim <= hoje)) lista.push({ data: a.dataFim, texto: `Saída de ${obra(a.projetoId)}` });
    }
    if (f.criadoEm) lista.push({ data: f.criadoEm.slice(0, 10), texto: 'Cadastro criado' });
    return lista.sort((a, b) => b.data.localeCompare(a.data));
  }, [alocacoes, projetos, f.criadoEm]);

  return (
    <div className="space-y-4">
      <Aviso tom="informativo">
        Aqui aparece só o que tem registro: o cadastro e as alocações em obra. Mudanças de vínculo ou de cargo, e desligamento e reativação, ainda não são registradas.
      </Aviso>
      {f.atualizadoEm && (
        <Typography type="body-xs" color="muted">Cadastro alterado pela última vez em {formatarDataBR(f.atualizadoEm.slice(0, 10))}.</Typography>
      )}
      <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
        {eventos.map((e, i) => (
          <li key={i} className="flex items-baseline gap-3 px-3 py-2 text-sm">
            <span className="w-24 shrink-0 font-mono text-xs text-slate-500">{formatarDataBR(e.data)}</span>
            <span className="text-slate-800">{e.texto}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
