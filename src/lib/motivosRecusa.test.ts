import { describe, expect, it } from 'vitest';
import { textoDaRecusa } from './motivosRecusa';

describe('textoDaRecusa', () => {
  it('grava o rótulo, e em Outros exige a descrição', () => {
    expect(textoDaRecusa('Prazo de execução', 'ignorado')).toBe('Prazo de execução');
    expect(textoDaRecusa('', '')).toBe('');
    expect(textoDaRecusa('Outros', '  ')).toBe('');
    expect(textoDaRecusa('Outros', ' mudou de cidade ')).toBe('Outros: mudou de cidade');
  });
});
