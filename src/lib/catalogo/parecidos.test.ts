import { describe, expect, it } from 'vitest';
import { LIMIAR_PARECIDO, similaridade } from './parecidos';

describe('similaridade de nomes de insumo', () => {
  it('ignora espaço, hífen e caixa', () => {
    expect(similaridade('Cimento CP II', 'cimento CP-II')).toBe(1);
    expect(similaridade('Cimento CP II', 'Cimento CPII')).toBe(1);
  });
  it('acha o mesmo produto com complemento ou ordem trocada', () => {
    expect(similaridade('Cimento CPII', 'Cimento CP II 50kg')).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
    expect(similaridade('CP II cimento', 'Cimento CP II')).toBeGreaterThanOrEqual(LIMIAR_PARECIDO);
  });
  it('não confunde produtos só com uma palavra em comum', () => {
    expect(similaridade('Cimento CPII', 'Cimento branco estrutural')).toBeLessThan(LIMIAR_PARECIDO);
    expect(similaridade('Areia média', 'Brita 1')).toBe(0);
  });
});
