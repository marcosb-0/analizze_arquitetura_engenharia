import { describe, expect, it } from 'vitest';
import { comporEndereco, enderecoDoCliente, ENDERECO_VAZIO } from './enderecoObra';
import type { Cliente } from '../types';

describe('endereço da obra', () => {
  it('compõe o texto sem sobras quando faltam partes', () => {
    expect(comporEndereco({ tipo: 'Rua', logradouro: 'das Flores', numero: '10', complemento: '', bairro: 'Centro', cidade: 'Natal', uf: 'RN', cep: '59000-000' }))
      .toBe('Rua das Flores, 10 - Centro, Natal/RN - CEP 59000-000');
    expect(comporEndereco({ ...ENDERECO_VAZIO, tipo: 'Rua', cidade: 'Natal' })).toBe('Natal');
    expect(comporEndereco(ENDERECO_VAZIO)).toBe('');
  });

  it('separa o tipo do logradouro do cliente', () => {
    const e = enderecoDoCliente({ logradouro: 'Av. Brasil', numero: '1' } as Cliente);
    expect([e.tipo, e.logradouro]).toEqual(['Avenida', 'Brasil']);
    expect(enderecoDoCliente({ logradouro: 'Ruazinha' } as Cliente).logradouro).toBe('Ruazinha');
  });
});
