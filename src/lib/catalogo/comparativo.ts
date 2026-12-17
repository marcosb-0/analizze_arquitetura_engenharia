import { CotacaoFornecedor } from '../../types';
import { cotacaoVencida } from '../preco';

/** Menor preço entre as cotações VIGENTES (ativas e dentro da validade); vencida não concorre. */
export function menorPrecoVigente(cotacoes: CotacaoFornecedor[], hoje = new Date()): number | null {
  const vigentes = cotacoes.filter((c) => c.ativa && !cotacaoVencida(c, hoje)).map((c) => c.precoUnitario);
  return vigentes.length ? Math.min(...vigentes) : null;
}

/** Variação de `novo` sobre `base`, em % (positiva = mais caro). */
export function variacaoPercentual(novo: number, base: number): number {
  return ((novo - base) / base) * 100;
}

/** Preço que difere do anterior do mesmo fornecedor em mais de `limite` (50%): provável erro de digitação. */
export function saltoSuspeito(novo: number, anterior: number | undefined, limite = 0.5): boolean {
  return anterior !== undefined && anterior > 0 && Math.abs(novo - anterior) / anterior > limite;
}

/** CSV do comparativo (separador ";" e vírgula decimal, para abrir direto no Excel em português). */
export function csvComparativo(
  fornecedores: string[],
  linhas: { insumo: string; unidade: string; precos: (number | null)[] }[],
): string {
  const campo = (t: string) => (/[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  const cab = ['Insumo', 'Unidade', ...fornecedores].map(campo).join(';');
  const corpo = linhas.map((l) =>
    [l.insumo, l.unidade, ...l.precos.map((p) => (p === null ? '' : p.toFixed(2).replace('.', ',')))].map(campo).join(';'));
  return [cab, ...corpo].join('\r\n');
}
