import { arredondar } from './preco';

/**
 * BDI por camadas (plano-abertura-obra.md §7.4). Espelho de
 * `fn_bdi_da_composicao`: a composição só calcula o escalar `bdi_percentual`,
 * que continua sendo o que valor, papel, revisão e obra consomem.
 *
 *   BDI = [(1 + AC + S + R + G) × (1 + DF) × (1 + L) ÷ (1 − I)] − 1   (TCU, Acórdão 2.622/2013)
 */
export type ComposicaoBdi = Record<CamadaBdi, number>;

export type CamadaBdi =
  | 'administracao_central' | 'seguro' | 'risco' | 'garantia'
  | 'despesas_financeiras' | 'lucro'
  | 'pis' | 'cofins' | 'iss' | 'cprb';

export const CAMADAS_BDI: { chave: CamadaBdi; rotulo: string; grupo: 'Despesas indiretas' | 'Lucro' | 'Tributos' }[] = [
  { chave: 'administracao_central', rotulo: 'Administração central', grupo: 'Despesas indiretas' },
  { chave: 'seguro', rotulo: 'Seguro', grupo: 'Despesas indiretas' },
  { chave: 'risco', rotulo: 'Risco', grupo: 'Despesas indiretas' },
  { chave: 'garantia', rotulo: 'Garantia', grupo: 'Despesas indiretas' },
  { chave: 'despesas_financeiras', rotulo: 'Despesas financeiras', grupo: 'Despesas indiretas' },
  { chave: 'lucro', rotulo: 'Lucro', grupo: 'Lucro' },
  { chave: 'pis', rotulo: 'PIS', grupo: 'Tributos' },
  { chave: 'cofins', rotulo: 'COFINS', grupo: 'Tributos' },
  { chave: 'iss', rotulo: 'ISS', grupo: 'Tributos' },
  { chave: 'cprb', rotulo: 'CPRB', grupo: 'Tributos' },
];

export const COMPOSICAO_BDI_VAZIA: ComposicaoBdi = Object.fromEntries(
  CAMADAS_BDI.map((c) => [c.chave, 0]),
) as ComposicaoBdi;

/** Lê o jsonb do banco; qualquer coisa que não seja objeto vira "sem composição". */
export function lerComposicaoBdi(valor: unknown): ComposicaoBdi | undefined {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return undefined;
  const obj = valor as Record<string, unknown>;
  return Object.fromEntries(CAMADAS_BDI.map((c) => [c.chave, Number(obj[c.chave] ?? 0)])) as ComposicaoBdi;
}

/** O mesmo motivo de recusa que o banco daria, ou null se a composição é válida. */
export function erroComposicaoBdi(c: ComposicaoBdi): string | null {
  for (const { chave, rotulo } of CAMADAS_BDI) {
    const v = c[chave];
    if (!Number.isFinite(v) || v < 0 || v >= 100) return `${rotulo} precisa ser um percentual entre 0 e 100.`;
  }
  if (c.pis + c.cofins + c.iss + c.cprb >= 100) return 'Os tributos somam 100% ou mais.';
  if (bruto(c) > 999.999) return 'O BDI composto passa de 1000%.';
  return null;
}

function bruto(c: ComposicaoBdi): number {
  const i = (c.pis + c.cofins + c.iss + c.cprb) / 100;
  return arredondar(
    ((1 + (c.administracao_central + c.seguro + c.risco + c.garantia) / 100)
      * (1 + c.despesas_financeiras / 100)
      * (1 + c.lucro / 100)
      / (1 - i) - 1) * 100,
    3,
  );
}

/** O BDI em %, com as 3 casas de `numeric(6,3)`; null quando o banco recusaria. */
export function calcularBdi(c: ComposicaoBdi): number | null {
  return erroComposicaoBdi(c) ? null : bruto(c);
}
