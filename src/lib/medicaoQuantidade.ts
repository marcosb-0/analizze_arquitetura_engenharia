import { ItemOrcamento, MedicaoObra } from '../types';
import { formatarPercentual } from './percentual';

/**
 * Situação de medição de UM item do orçamento (medição por item, 07/dez/2026).
 *
 * O item `fechado` e o `aberto` são medidos na unidade dele; o `global`, em
 * percentual (até 100). A base conta o PENDENTE junto com o aprovado: é o que já
 * foi lançado no campo, e é o que a pessoa precisa ver antes de lançar de novo.
 * O valor em R$ continua saindo do servidor, na aprovação.
 */

/** Casas de `quantidade` e `quantidade_medida` (`numeric(14,3)`). */
export const CASAS_QUANTIDADE = 3;

export interface SituacaoDoItem {
  /** Na unidade do item; em % no `global`. */
  aprovado: number;
  pendente: number;
  /** Quantidade do item, ou 100 no `global`. */
  base: number;
  /** (aprovado + pendente) ÷ base, em %. Sem teto: o excesso aparece. */
  percentual: number;
  /** base − (aprovado + pendente); negativo quando passou. */
  saldo: number;
  /** Passou da base: no `fechado` é desvio, no `aberto` é consumo acima da estimativa. */
  excede: boolean;
  /** Item `aberto` chegando à estimativa (80% e 100%). */
  alerta?: 80 | 100;
}

/** O que foi medido num boletim, na grandeza do item. */
const medidaDo = (m: Pick<MedicaoObra, 'quantidadeMedida' | 'percentualMedido'>) =>
  m.quantidadeMedida ?? m.percentualMedido ?? 0;

export function situacaoDoItem(
  item: Pick<ItemOrcamento, 'id' | 'modoQuantitativo' | 'quantidade'>,
  medicoes: Pick<MedicaoObra, 'itemOrcamentoId' | 'status' | 'quantidadeMedida' | 'percentualMedido'>[]
): SituacaoDoItem {
  const doItem = medicoes.filter((m) => m.itemOrcamentoId === item.id && m.status !== 'Rejeitada');
  const aprovado = doItem.filter((m) => m.status === 'Aprovada').reduce((t, m) => t + medidaDo(m), 0);
  const pendente = doItem.filter((m) => m.status === 'Pendente').reduce((t, m) => t + medidaDo(m), 0);
  const base = item.modoQuantitativo === 'global' ? 100 : item.quantidade ?? 0;
  const total = aprovado + pendente;
  const percentual = base > 0 ? (total / base) * 100 : 0;
  return {
    aprovado,
    pendente,
    base,
    percentual,
    saldo: base - total,
    excede: total > base,
    alerta: item.modoQuantitativo !== 'aberto' ? undefined : percentual >= 100 ? 100 : percentual >= 80 ? 80 : undefined,
  };
}

/**
 * Quantidade com as 3 casas do banco e separador brasileiro, sem inventar
 * precisão: 2 vira "2", 2,5 vira "2,5".
 */
export function formatarQuantidade(valor: number, unidade?: string): string {
  const numero = valor.toLocaleString('pt-BR', { maximumFractionDigits: CASAS_QUANTIDADE });
  return unidade ? `${numero} ${unidade}` : numero;
}

/** "+30 m²" no item medido por quantidade, "+40%" no `global`. */
export function descreverMedicao(m: Pick<MedicaoObra, 'quantidadeMedida' | 'percentualMedido'>, unidade?: string): string {
  return m.quantidadeMedida !== undefined
    ? `+${formatarQuantidade(m.quantidadeMedida, unidade)}`
    : `+${formatarPercentual(m.percentualMedido ?? 0)}`;
}
