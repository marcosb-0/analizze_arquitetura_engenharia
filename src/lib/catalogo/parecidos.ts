import { normalizaBusca } from '../preco';

/** Palavras do nome sem acento nem pontuação: "Cimento CP-II 50kg" → [cimento, cp, ii, 50kg]. */
export function palavras(texto: string): string[] {
  return normalizaBusca(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Quão parecidos são dois nomes de insumo, de 0 a 1.
 *
 * Duas regras: (1) colando as palavras, um contém o outro — pega "CP II" ×
 * "CPII" × "CP-II"; (2) proporção de palavras em comum, qualquer ordem.
 * shortcut: sem tolerância a erro de digitação ("cimeto"); upgrade = pg_trgm no servidor.
 */
export function similaridade(a: string, b: string): number {
  const pa = palavras(a);
  const pb = palavras(b);
  if (pa.length === 0 || pb.length === 0) return 0;
  const ca = pa.join('');
  const cb = pb.join('');
  if (ca === cb) return 1;
  if (ca.includes(cb) || cb.includes(ca)) return 0.8;
  const sb = new Set(pb);
  const comuns = new Set(pa.filter((p) => sb.has(p))).size;
  return comuns / new Set([...pa, ...pb]).size;
}

/** Limiar do aviso: abaixo disso é só coincidência de uma palavra como "cimento". */
export const LIMIAR_PARECIDO = 0.5;
