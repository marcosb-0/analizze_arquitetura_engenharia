import type { FatiaConfiancaPreco, ItemProposta } from '../types';
import { valorContratadoDaLinha } from './divisaoNatureza';
import type { ModalidadeProposta } from './materiaisProposta';
import { diasAte } from './data';

/**
 * Fatias por firmeza de preço de uma proposta, sem BDI e só com o que a
 * modalidade contrata: na "só mão de obra", material que o cliente compra não é
 * exposição da empresa. Calculado dos itens já carregados, com a mesma conta do
 * valor gravado.
 */
export function fatiasDaProposta(itens: ItemProposta[], modalidade: ModalidadeProposta | '' | undefined): FatiaConfiancaPreco[] {
  const grupos = new Map<FatiaConfiancaPreco['nivel'], { itens: number; valor: number; idades: number[] }>();
  for (const item of itens) {
    const total = Math.round(item.quantidade * item.precoUnitario * 100) / 100;
    const valor = valorContratadoDaLinha(item, total, modalidade);
    if (valor <= 0) continue;
    const nivel = item.precoNivel ?? 0;
    const grupo = grupos.get(nivel) ?? { itens: 0, valor: 0, idades: [] };
    grupo.itens += 1;
    grupo.valor += valor;
    const dias = diasAte(item.precoDataOrigem);
    if (dias !== null) grupo.idades.push(-dias);
    grupos.set(nivel, grupo);
  }
  return [...grupos].map(([nivel, g]) => ({
    nivel,
    // A tela agrupa e rotula pelo nível; a fonte não aparece.
    fonte: 'Sem procedência',
    itens: g.itens,
    valor: g.valor,
    idadeMediaDias: g.idades.length ? g.idades.reduce((s, d) => s + d, 0) / g.idades.length : undefined,
  }));
}
