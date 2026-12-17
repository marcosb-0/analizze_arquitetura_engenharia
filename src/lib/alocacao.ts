import type { AlocacaoObra } from '../types';

/**
 * Regras de alocação (período + percentual). Datas `YYYY-MM-DD`, comparadas como texto
 * (ordem lexicográfica = ordem cronológica) — `new Date` local atrasaria um dia.
 *
 * Duas coisas que esta conta NÃO faz, de propósito:
 *   - não infere percentual do cronograma (responsável de etapa não é dedicação);
 *   - não chama de "disponível" quem não tem alocação: sem registro é "sem alocação
 *     registrada", não disponibilidade comprovada.
 */

export type SituacaoTemporal = 'Futura' | 'Atual' | 'Anterior';

/** Fim efetivo: sem `dataFim` a alocação segue em aberto. */
const FIM_ABERTO = '9999-12-31';
const fimDe = (a: Pick<AlocacaoObra, 'dataFim'>) => a.dataFim || FIM_ABERTO;

export function situacaoTemporal(a: AlocacaoObra, hoje: string): SituacaoTemporal {
  if (a.dataInicio > hoje) return 'Futura';
  if (fimDe(a) < hoje) return 'Anterior';
  // Encerrada hoje mesmo sem `dataFim` futura não existe: o banco exige data_fim.
  return 'Atual';
}

const sobrepoe = (a: Pick<AlocacaoObra, 'dataInicio' | 'dataFim'>, ini: string, fim: string) =>
  a.dataInicio <= fim && fimDe(a) >= ini;

export interface CargaNoPeriodo {
  /** Maior soma simultânea de percentuais dentro do período consultado. */
  maximo: number;
  /** As alocações que tocam o período (mesma pessoa, já sem a ignorada). */
  alocacoes: AlocacaoObra[];
}

/**
 * Maior dedicação simultânea de UMA pessoa dentro de [inicio, fim]. A soma varia ao
 * longo do período, então varre os dias em que alguma alocação começa — é onde o total
 * sobe. `ignorarId` tira a alocação que está sendo editada.
 */
export function cargaNoPeriodo(
  alocacoes: AlocacaoObra[], funcionarioId: string, inicio: string, fim: string, ignorarId?: string,
): CargaNoPeriodo {
  const toca = alocacoes.filter((a) => a.funcionarioId === funcionarioId && a.id !== ignorarId && sobrepoe(a, inicio, fim));
  const pontos = new Set<string>([inicio]);
  for (const a of toca) if (a.dataInicio > inicio && a.dataInicio <= fim) pontos.add(a.dataInicio);
  let maximo = 0;
  for (const dia of pontos) {
    const soma = toca.filter((a) => a.dataInicio <= dia && fimDe(a) >= dia).reduce((s, a) => s + a.percentual, 0);
    if (soma > maximo) maximo = soma;
  }
  return { maximo, alocacoes: toca };
}

/** Total já ocupado + o que se quer alocar, para o aviso do formulário. */
export function sobrealocacao(
  alocacoes: AlocacaoObra[], funcionarioId: string, inicio: string, fim: string | undefined, percentual: number, ignorarId?: string,
): { total: number; excede: boolean; conflitos: AlocacaoObra[] } {
  const { maximo, alocacoes: conflitos } = cargaNoPeriodo(alocacoes, funcionarioId, inicio, fim || FIM_ABERTO, ignorarId);
  const total = maximo + percentual;
  return { total, excede: total > 100, conflitos };
}

/** Quem está acima de 100% em `hoje`, com o total. */
export function sobrealocadosEm(alocacoes: AlocacaoObra[], hoje: string): Map<string, number> {
  const soma = new Map<string, number>();
  for (const a of alocacoes) {
    if (situacaoTemporal(a, hoje) === 'Atual') soma.set(a.funcionarioId, (soma.get(a.funcionarioId) ?? 0) + a.percentual);
  }
  for (const [id, total] of [...soma]) if (total <= 100) soma.delete(id);
  return soma;
}

/** Ids com alguma alocação em vigor hoje. */
export const alocadosEm = (alocacoes: AlocacaoObra[], hoje: string): Set<string> =>
  new Set(alocacoes.filter((a) => situacaoTemporal(a, hoje) === 'Atual').map((a) => a.funcionarioId));
