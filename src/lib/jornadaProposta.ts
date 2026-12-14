import type { Contrato, ModeloTexto, Proposta, SecaoProposta } from '../types';
import { TITULO_MODALIDADE } from './materiaisProposta';

export type PassoId = 'orcamento' | 'cronograma' | 'descritivo' | 'envio' | 'negociacao' | 'contrato' | 'assinatura';
export type SituacaoPasso = 'feito' | 'atual' | 'pendente' | 'encerrado';

export interface Passo {
  id: PassoId;
  rotulo: string;
  situacao: SituacaoPasso;
}

interface Entrada {
  proposta: Pick<Proposta, 'status' | 'dataEnvio' | 'valorManual' | 'qtdSecoes'>;
  qtdItens: number;
  /** Há texto escrito ou escolhido pela pessoa (ver `descritivoFoiTrabalhado`). */
  descritivoTrabalhado: boolean;
  /** `montarCronograma(...).completo`: todo grupo tem início e duração. */
  cronogramaCompleto: boolean;
  contrato?: Pick<Contrato, 'status'>;
}

/**
 * A trilha COMERCIAL da proposta: termina no contrato assinado (a obra se
 * planeja na aba Obras). Cada passo se marca pelo que existe nos dados e ela só
 * GUIA: nada aqui trava a ordem.
 */
export function jornadaDaProposta({ proposta, qtdItens, descritivoTrabalhado, cronogramaCompleto, contrato }: Entrada): Passo[] {
  const { status } = proposta;
  const encerrada = status === 'Rejeitada' || status === 'Cancelada';
  // Recusa é resposta do cliente: houve envio, mesmo sem data gravada.
  const jaEnviada = status === 'Enviada' || status === 'Aprovada' || status === 'Rejeitada' || (encerrada && !!proposta.dataEnvio);
  const passos: [PassoId, string, boolean][] = [
    ['orcamento', 'Orçamento', qtdItens > 0 || proposta.valorManual > 0],
    ['cronograma', 'Cronograma', cronogramaCompleto],
    // Os modelos padrão entram sozinhos: só eles não concluem o passo — a não ser
    // que a proposta já tenha ido ao cliente com esse texto.
    ['descritivo', 'Descritivo', descritivoTrabalhado || (jaEnviada && proposta.qtdSecoes > 0)],
    // Pelo status, e não pela data: revisar volta para Elaboração e pede reenvio.
    ['envio', 'Envio', jaEnviada],
    ['negociacao', 'Negociação', status === 'Aprovada'],
    // Minuta é o texto que nasce sozinho do descritivo: só emitir conclui o passo.
    ['contrato', 'Contrato', !!contrato && contrato.status !== 'Minuta' && contrato.status !== 'Cancelado'],
    ['assinatura', 'Contrato assinado', contrato?.status === 'Assinado' || contrato?.status === 'Encerrado'],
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

/**
 * Alguma seção com texto que não entrou sozinha: a modalidade (gravada no passo
 * do orçamento) e a cópia intacta de um modelo padrão não contam.
 */
export function descritivoFoiTrabalhado(
  secoes: Pick<SecaoProposta, 'titulo' | 'corpo' | 'modeloId'>[],
  modelos: Pick<ModeloTexto, 'id' | 'corpo' | 'padrao'>[]
): boolean {
  return secoes.some((s) => {
    if (!s.corpo.trim() || s.titulo === TITULO_MODALIDADE) return false;
    const modelo = modelos.find((m) => m.id === s.modeloId);
    return !(modelo?.padrao && modelo.corpo === s.corpo);
  });
}

/**
 * A seção em que a proposta abre: a do que se faz agora. Sai do status e do
 * contrato, que já estão na mão — a trilha completa depende do detalhe, que
 * ainda está carregando quando a tela monta.
 */
export function passoInicial(status: Proposta['status'], contrato?: Pick<Contrato, 'status'>): 'resumo' | PassoId {
  if (status === 'Elaboração') return 'orcamento';
  if (status === 'Enviada') return 'negociacao';
  if (status !== 'Aprovada') return 'resumo';
  if (contrato?.status === 'Assinado' || contrato?.status === 'Encerrado') return 'resumo';
  return contrato && contrato.status !== 'Minuta' && contrato.status !== 'Cancelado' ? 'assinatura' : 'contrato';
}

/** O comercial acabou: contrato assinado (ou já encerrado). */
export const comercialConcluido = (passos: Passo[]) => passos.at(-1)?.situacao === 'feito';
