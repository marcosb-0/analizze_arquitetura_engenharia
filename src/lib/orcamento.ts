import { CategoriaCusto, ItemOrcamento, ModoQuantitativo } from '../types';

/**
 * Fonte única para criar um item de orçamento — usada tanto pelo modal manual
 * do console da obra quanto pela vinculação a partir do catálogo. Garante ID
 * consistente (crypto.randomUUID, nunca `orc-item-${Date.now()}`) e defaults
 * previsíveis: `valorContratado` NÃO é igualado a `valorOrcado` automaticamente
 * (contratação é uma decisão explícita) e `valorExecutado` começa em 0 (é
 * sempre derivado das medições no servidor).
 */
export function buildOrcamentoItem(input: {
  projetoId: string;
  categoria: CategoriaCusto;
  descricao: string;
  valorOrcado: number;
  valorContratado?: number;
  fornecedorId?: string;
  catalogoInsumoId?: string;
  unidade?: string;
  quantidade?: number;
  modoQuantitativo?: ModoQuantitativo;
}): ItemOrcamento {
  // Mesma regra da conversão no banco: sem quantidade e unidade, não há o que medir por unidade.
  const temQuantidade = !!input.unidade && !!input.quantidade && input.quantidade > 0;
  return {
    id: crypto.randomUUID(),
    projetoId: input.projetoId,
    categoria: input.categoria,
    descricao: input.descricao,
    valorOrcado: input.valorOrcado,
    valorContratado: input.valorContratado ?? 0,
    valorExecutado: 0,
    fornecedorId: input.fornecedorId,
    catalogoInsumoId: input.catalogoInsumoId,
    unidade: temQuantidade ? input.unidade : undefined,
    quantidade: temQuantidade ? input.quantidade : undefined,
    modoQuantitativo: temQuantidade ? (input.modoQuantitativo === 'global' ? 'fechado' : input.modoQuantitativo ?? 'fechado') : 'global',
  };
}
