import { supabase } from '../lib/supabaseClient';
import { FatiaConfiancaPreco } from '../types';

/**
 * Composição do orçamento de uma OBRA por firmeza de preço, agrupada no banco
 * (v_confianca_orcamento_obra): somar no cliente exigiria baixar todos os
 * insumos da obra só para agregar. A da proposta sai dos itens já carregados
 * (`lib/confiancaPreco.ts`).
 */
type LinhaConfianca = {
  nivel: number;
  fonte: string;
  itens: number;
  valor: number | null;
  idade_media_dias: number | null;
};

function fromRow(r: LinhaConfianca): FatiaConfiancaPreco {
  return {
    nivel: r.nivel as FatiaConfiancaPreco['nivel'],
    fonte: r.fonte as FatiaConfiancaPreco['fonte'],
    itens: r.itens,
    valor: r.valor ?? 0,
    idadeMediaDias: r.idade_media_dias ?? undefined,
  };
}

export const confiancaService = {
  async doProjeto(projetoId: string): Promise<FatiaConfiancaPreco[]> {
    const { data, error } = await supabase
      .from('v_confianca_orcamento_obra')
      .select('nivel, fonte, itens, valor, idade_media_dias')
      .eq('projeto_id', projetoId)
      .order('nivel', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(fromRow);
  },
};
