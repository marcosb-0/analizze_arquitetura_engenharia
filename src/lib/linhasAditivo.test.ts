import { describe, expect, it } from 'vitest';
import { linhasDoAditivo } from './linhasAditivo';
import type { ItemProposta } from '../types';

describe('linhasDoAditivo', () => {
  it('gera item novo com o preço de venda (BDI aplicado)', () => {
    const item = {
      id: '1', propostaId: 'p', descricao: 'Reboco', unidade: 'm²', categoria: 'Serviços',
      quantidade: 10, precoUnitario: 20, precoUnitarioBase: 20, ajuste: { tipo: 'Nenhum', valor: 0 },
    } as ItemProposta;
    expect(linhasDoAditivo([item], { bdiPercentual: 25 })).toEqual([
      { descricao: 'Reboco', categoria: 'Serviços', unidade: 'm²', quantidadeDelta: 10, valorDelta: 250 },
    ]);
  });
});
