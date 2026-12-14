import { describe, expect, it } from 'vitest';
import { clienteCasaBusca } from './buscaClientes';
import type { Cliente } from '../types';

const c = {
  nome: 'João Construções', responsavel: 'Márcia', email: 'contato@exemplo.com',
  cpfCnpj: '123.456.789-09', telefone: '(84) 99999-0000',
} as Cliente;

describe('clienteCasaBusca', () => {
  it('ignora acento, e acha por e-mail, telefone e documento sem máscara', () => {
    for (const termo of ['', 'joao', 'marcia', 'exemplo.com', '84999', '12345678909', '456.789'])
      expect(clienteCasaBusca(c, termo), termo).toBe(true);
  });
  it('texto com número não casa pelo documento', () => {
    expect(clienteCasaBusca(c, 'casa 2')).toBe(false);
    expect(clienteCasaBusca(c, '-')).toBe(false);
  });
});
