import { describe, expect, it } from 'vitest';
import { fatiasDaProposta } from './confiancaPreco';
import type { ItemProposta } from '../types';

const item = (over: Partial<ItemProposta>) => ({
  quantidade: 10, precoUnitario: 10, categoria: 'Serviços',
  pesos: { maoDeObra: 1, material: 3, terceirizado: 0, outros: 0 },
  ...over,
}) as ItemProposta;

describe('fatiasDaProposta', () => {
  const itens = [
    item({ precoNivel: 1 }),
    item({ precoNivel: 3 }),
    item({ categoria: 'Materiais', pesos: { maoDeObra: 0, material: 0, terceirizado: 0, outros: 0 } }),
  ];
  const resumo = (modalidade: 'mao_de_obra' | 'mao_de_obra_material') =>
    fatiasDaProposta(itens, modalidade).map((f) => [f.nivel, f.itens, f.valor]);

  it('com material, soma a linha inteira', () => {
    expect(resumo('mao_de_obra_material')).toEqual([[1, 1, 100], [3, 1, 100], [0, 1, 100]]);
  });

  it('só mão de obra tira o material e a linha que era só material', () => {
    expect(resumo('mao_de_obra')).toEqual([[1, 1, 25], [3, 1, 25]]);
  });
});
