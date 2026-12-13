import type { InsumoCatalogo } from '../../types';

/** Preço praticado ou cotado mais velho que isto pede revalidação. O número vale em `catalogo_resumo()`, no banco. */
export const DIAS_PRECO_ANTIGO = 180;

/** Totais do painel. Tudo conta só itens ATIVOS, menos `inativos`. */
export interface ResumoCatalogo {
  ativos: number;
  insumos: number;
  composicoes: number;
  inativos: number;
  /** Nível 1: cotação firme ou folha da empresa. */
  firmes: number;
  /** Nível 4: só a referência de cadastro, sem preço real por trás. */
  soReferencia: number;
  /** Níveis 1–2 com a origem mais velha que `DIAS_PRECO_ANTIGO`. */
  antigos: number;
  emUso: number;
  porCategoria: Map<InsumoCatalogo['categoria'], number>;
  /** Índice 0..3 = níveis 1..4. */
  porNivel: [number, number, number, number];
  /** `null` = sem grupo. */
  porGrupo: Map<string | null, number>;
}

/** O JSON de `catalogo_resumo()`: os dois mapas chegam como objetos. */
export type ResumoCatalogoJson = Omit<ResumoCatalogo, 'porCategoria' | 'porGrupo'> & {
  porCategoria: Record<string, number>;
  porGrupo: Record<string, number>;
};

export function lerResumo(j: ResumoCatalogoJson): ResumoCatalogo {
  return {
    ...j,
    porCategoria: new Map(Object.entries(j.porCategoria) as [InsumoCatalogo['categoria'], number][]),
    porGrupo: new Map(Object.entries(j.porGrupo).map(([id, n]) => [id || null, n])),
  };
}
