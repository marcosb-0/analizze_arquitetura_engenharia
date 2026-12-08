import { describe, expect, it } from 'vitest';
import { calcularBdi, COMPOSICAO_BDI_VAZIA, erroComposicaoBdi, lerComposicaoBdi } from './bdi';

// Mesmo caso rodado em `fn_bdi_da_composicao` em produção (08/dez/2026): 22,226.
const CASO = {
  administracao_central: 4, seguro: 0.8, risco: 1.27, garantia: 0, despesas_financeiras: 1.23,
  lucro: 7.4, pis: 0.65, cofins: 3, iss: 2, cprb: 0,
};

describe('BDI por camadas', () => {
  it('bate com o banco no caso conferido', () => {
    expect(calcularBdi(CASO)).toBe(22.226);
  });

  it('composição zerada dá BDI zero', () => {
    expect(calcularBdi(COMPOSICAO_BDI_VAZIA)).toBe(0);
  });

  it('recusa o que o banco recusaria', () => {
    expect(erroComposicaoBdi({ ...CASO, iss: 97 })).toMatch(/tributos/i);
    expect(erroComposicaoBdi({ ...CASO, lucro: -1 })).toMatch(/Lucro/);
    expect(erroComposicaoBdi({ ...CASO, lucro: Number.NaN })).toMatch(/Lucro/);
    expect(calcularBdi({ ...CASO, iss: 97 })).toBeNull();
  });

  it('lê o jsonb do banco e trata nulo como sem composição', () => {
    expect(lerComposicaoBdi(null)).toBeUndefined();
    expect(lerComposicaoBdi(CASO)).toEqual(CASO);
  });
});
