import type { Cliente } from '../types';
import { normalizaBusca } from './preco';

const digitos = (s: string) => s.replace(/\D/g, '');

/** Busca da lista de clientes: nome, responsável, e-mail, telefone e CPF/CNPJ. */
export function clienteCasaBusca(c: Cliente, termo: string): boolean {
  const q = normalizaBusca(termo);
  if ([c.nome, c.responsavel, c.email].some((v) => normalizaBusca(v ?? '').includes(q))) return true;
  // Só quando o termo é número: senão "Casa 2" casaria com todo documento que tem um 2.
  if (!/^[\d\s()./+-]+$/.test(q)) return false;
  const n = digitos(q);
  return n !== '' && [c.cpfCnpj, c.telefone].some((v) => digitos(v ?? '').includes(n));
}
