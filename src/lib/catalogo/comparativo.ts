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
