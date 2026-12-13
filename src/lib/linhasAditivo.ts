import { itensDaProposta } from '../components/ConverterObraWizard';
import type { LinhaAditivo } from '../services/aditivosService';
import type { ItemProposta, Proposta } from '../types';

/**
 * Orçamento do aditivo → linhas de item novo, com a mesma conta de venda (BDI)
 * da conversão em obra.
 * shortcut: vai só o item e o valor — sem vínculo com o catálogo, insumos nem
 * custo de origem; quando margem/compras precisarem disso, o aceite no banco
 * tem de criar `insumos_projeto`.
 */
export function linhasDoAditivo(itens: ItemProposta[], proposta: Pick<Proposta, 'bdiPercentual' | 'modalidade'>): LinhaAditivo[] {
  return itensDaProposta(itens, proposta.bdiPercentual, proposta.modalidade).map((i) => ({
    descricao: i.descricao,
    categoria: i.categoria,
    unidade: i.unidade,
    quantidadeDelta: i.quantidade,
    valorDelta: i.valorOrcado,
  }));
}
