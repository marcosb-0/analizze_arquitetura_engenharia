import type { Contrato, GrupoProposta, Proposta } from '../types';

export type PassoId = 'orcamento' | 'cronograma' | 'descritivo' | 'envio' | 'aceite' | 'contrato' | 'obra';
export type SituacaoPasso = 'feito' | 'atual' | 'pendente';

export interface Passo {
  id: PassoId;
  rotulo: string;
  situacao: SituacaoPasso;
  opcional?: boolean;
}

interface Entrada {
  proposta: Pick<Proposta, 'status' | 'dataEnvio' | 'valorManual' | 'qtdSecoes'>;
  qtdItens: number;
  grupos: Pick<GrupoProposta, 'equipe' | 'duracaoDias'>[];
  contrato?: Pick<Contrato, 'status'>;
  temObra: boolean;
}

/**
 * A trilha da proposta. Cada passo se marca pelo que existe nos dados, e ela só
 * GUIA: nada aqui trava a ordem. O atual é o primeiro obrigatório em aberto.
 */
export function jornadaDaProposta({ proposta, qtdItens, grupos, contrato, temObra }: Entrada): Passo[] {
  const aprovada = proposta.status === 'Aprovada';
  const passos: [PassoId, string, boolean, boolean?][] = [
    ['orcamento', 'Orçamento', qtdItens > 0 || proposta.valorManual > 0],
    ['cronograma', 'Cronograma', grupos.length > 0 && grupos.every((g) => !!(g.equipe || g.duracaoDias)), true],
    ['descritivo', 'Descritivo', proposta.qtdSecoes > 0],
    ['envio', 'Envio', aprovada || proposta.status === 'Enviada' || !!proposta.dataEnvio],
    ['aceite', 'Aprovação', aprovada],
    ['contrato', 'Contrato assinado', contrato?.status === 'Assinado' || contrato?.status === 'Encerrado'],
    ['obra', 'Obra', temObra],
  ];
  const atual = passos.find(([, , feito, opcional]) => !feito && !opcional)?.[0];
  return passos.map(([id, rotulo, feito, opcional]) => ({
    id,
    rotulo,
    opcional,
    situacao: feito ? 'feito' : id === atual ? 'atual' : 'pendente',
  }));
}
