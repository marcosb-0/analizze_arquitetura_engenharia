import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarCep, comporEndereco, enderecoDoCliente, ENDERECO_VAZIO } from './enderecoObra';
import type { Cliente } from '../types';

describe('endereço da obra', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lê o ViaCEP sem apagar o que ele não sabe', async () => {
    const responder = (corpo: object) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => corpo }));
    responder({ logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' });
    expect(await buscarCep('01001-000')).toEqual({ tipo: 'Praça', logradouro: 'da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
    responder({ logradouro: '', bairro: '', localidade: 'Macau', uf: 'RN' });
    expect(await buscarCep('59500000')).toEqual({ cidade: 'Macau', uf: 'RN' });
    responder({ erro: 'true' });
    expect(await buscarCep('99999999')).toBeNull();
  });

  it('compõe o texto sem sobras quando faltam partes', () => {
    expect(comporEndereco({ tipo: 'Rua', logradouro: 'das Flores', numero: '10', complemento: '', bairro: 'Centro', cidade: 'Natal', uf: 'RN', cep: '59000-000' }))
      .toBe('Rua das Flores, 10 - Centro, Natal/RN - CEP 59000-000');
    expect(comporEndereco({ ...ENDERECO_VAZIO, tipo: 'Rua', cidade: 'Natal' })).toBe('Natal');
    expect(comporEndereco(ENDERECO_VAZIO)).toBe('');
  });

  it('separa a UF guardada junto da cidade do cliente', () => {
    const e = enderecoDoCliente({ cidade: 'Natal - RN' } as Cliente);
    expect([e.cidade, e.uf]).toEqual(['Natal', 'RN']);
  });

  it('separa o tipo do logradouro do cliente', () => {
    const e = enderecoDoCliente({ logradouro: 'Av. Brasil', numero: '1' } as Cliente);
    expect([e.tipo, e.logradouro]).toEqual(['Avenida', 'Brasil']);
    expect(enderecoDoCliente({ logradouro: 'Ruazinha' } as Cliente).logradouro).toBe('Ruazinha');
  });
});
