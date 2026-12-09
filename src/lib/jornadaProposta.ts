import type { Contrato, GrupoProposta, Proposta } from '../types';

export type PassoId = 'orcamento' | 'cronograma' | 'descritivo' | 'envio' | 'negociacao' | 'contrato';
export type SituacaoPasso = 'feito' | 'atual' | 'pendente' | 'encerrado';

export interface Passo {
  id: PassoId;
  rotulo: string;
  situacao: SituacaoPasso;
}

interface Entrada {
  proposta: Pick<Proposta, 'status' | 'dataEnvio' | 'valorManual' | 'qtdSecoes'>;
  qtdItens: number;
  grupos: Pick<GrupoProposta, 'equipe' | 'duracaoDias'>[];
  contrato?: Pick<Contrato, 'status'>;
}

/**
 * A trilha COMERCIAL da proposta: termina no contrato assinado (a obra se
 * planeja na aba Obras). Cada passo se marca pelo que existe nos dados e ela só
 * GUIA: nada aqui trava a ordem.
 */
export function jornadaDaProposta({ proposta, qtdItens, grupos, contrato }: Entrada): Passo[] {
  const { status } = proposta;
  const encerrada = status === 'Rejeitada';
  const passos: [PassoId, string, boolean][] = [
    ['orcamento', 'Orçamento', qtdItens > 0 || proposta.valorManual > 0],
    ['cronograma', 'Cronograma', grupos.length > 0 && grupos.every((g) => !!(g.equipe || g.duracaoDias))],
    ['descritivo', 'Descritivo', proposta.qtdSecoes > 0],
    // Pelo status, e não pela data: revisar volta para Elaboração e pede reenvio.
    ['envio', 'Envio', status === 'Enviada' || status === 'Aprovada' || (encerrada && !!proposta.dataEnvio)],
    ['negociacao', 'Negociação', status === 'Aprovada'],
    ['contrato', 'Contrato assinado', contrato?.status === 'Assinado' || contrato?.status === 'Encerrado'],
  ];
  // O atual vem DEPOIS do último feito: um passo pulado lá atrás (ex.: cronograma
  // de proposta sem grupos) fica pendente, mas não prende o "em andamento".
  const ultimoFeito = passos.map(([, , feito]) => feito).lastIndexOf(true);
  const atual = encerrada ? undefined : passos.find(([, , feito], i) => !feito && i > ultimoFeito)?.[0];
  return passos.map(([id, rotulo, feito]) => ({
    id,
    rotulo,
    situacao: feito ? 'feito' : encerrada && id === 'negociacao' ? 'encerrado' : id === atual ? 'atual' : 'pendente',
  }));
}

/** O comercial acabou: contrato assinado (ou já encerrado). */
export const comercialConcluido = (passos: Passo[]) => passos.at(-1)?.situacao === 'feito';
