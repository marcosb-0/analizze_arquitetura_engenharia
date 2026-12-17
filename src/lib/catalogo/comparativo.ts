import { CotacaoFornecedor } from '../../types';
import { cotacaoVencida } from '../preco';

/** Menor preço entre as cotações VIGENTES (ativas e dentro da validade); vencida não concorre. */
export function menorPrecoVigente(cotacoes: CotacaoFornecedor[], hoje = new Date()): number | null {
  const vigentes = cotacoes.filter((c) => c.ativa && !cotacaoVencida(c, hoje)).map((c) => c.precoUnitario);
  return vigentes.length ? Math.min(...vigentes) : null;
}
