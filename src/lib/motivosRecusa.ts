/**
 * Motivos padronizados de recusa. O rótulo é o que fica em `motivo_rejeicao`,
 * então agrupar por ele já dá a estatística; texto livre vira "Outros: …".
 */
export const OUTROS = 'Outros';

export const MOTIVOS_RECUSA = [
  'Preço acima do esperado',
  'Prazo de execução',
  'Condições de pagamento',
  'Escopo não atende',
  'Optou por outra empresa',
  'Obra adiada ou cancelada',
  'Sem retorno do cliente',
  OUTROS,
] as const;

/** O que gravar; vazio = ainda falta escolher ou descrever. */
export function textoDaRecusa(motivo: string, detalhe: string): string {
  if (motivo !== OUTROS) return motivo;
  const d = detalhe.trim();
  return d ? `${OUTROS}: ${d}` : '';
}
