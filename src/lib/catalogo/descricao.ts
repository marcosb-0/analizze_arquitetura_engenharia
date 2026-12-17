const UNIDADES = new Set(['kg', 'mm', 'cm', 'ml', 'mpa', 'm2', 'm3', 'l']);
// Sem o "X" sozinho: em "9 X 19" ele é "vezes", não dez.
const ROMANO = /^(i{1,3}|iv|v|vi{1,3}|ix)$/i;
const SEM_VOGAL = /^[^aeiou]+$/i;

/**
 * Padrão de escrita da descrição do insumo: espaços normalizados e primeira
 * letra maiúscula ("Cimento CP II 50 kg").
 *
 * Só mexe na caixa quando o texto veio TODO em maiúsculas — aí cada palavra
 * vira minúscula, menos siglas (CP, PVC, MDF: sem vogal) e algarismos romanos.
 * Texto misto é respeitado: quem digitou "OSB" no meio quis "OSB".
 * shortcut: sigla com vogal (OSB, EPS) em texto todo maiúsculo vira minúscula; upgrade = lista de siglas.
 */
export function padronizarDescricao(texto: string): string {
  const limpo = texto.trim().replace(/\s+/g, ' ');
  const tudoMaiusculo = limpo === limpo.toUpperCase() && limpo !== limpo.toLowerCase();
  const ajustado = tudoMaiusculo
    ? limpo
        .split(' ')
        .map((p) => {
          const letras = p.replace(/[^a-zA-Z]/g, '');
          const sigla = letras.length >= 2 && SEM_VOGAL.test(letras) && !UNIDADES.has(letras.toLowerCase());
          return sigla || ROMANO.test(letras) ? p : p.toLowerCase();
        })
        .join(' ')
    : limpo;
  return ajustado.charAt(0).toUpperCase() + ajustado.slice(1);
}
