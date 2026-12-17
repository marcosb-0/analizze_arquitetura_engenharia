import { describe, expect, it } from 'vitest';
import { padronizarDescricao } from './descricao';

describe('padronizarDescricao', () => {
  it('troca texto todo em maiúsculas por frase, mantendo siglas e romanos', () => {
    expect(padronizarDescricao('CIMENTO CP II 50KG')).toBe('Cimento CP II 50kg');
    expect(padronizarDescricao('TUBO PVC 100 MM')).toBe('Tubo PVC 100 mm');
  });
  it('não toma o X de medida por algarismo romano', () => {
    expect(padronizarDescricao('BLOCO 9 X 19 X 29 CM')).toBe('Bloco 9 x 19 x 29 cm');
  });
  it('capitaliza o começo de texto minúsculo sem mexer no resto', () => {
    expect(padronizarDescricao('  areia   média lavada ')).toBe('Areia média lavada');
  });
  it('respeita texto misto', () => {
    expect(padronizarDescricao('Chapa OSB 15 mm')).toBe('Chapa OSB 15 mm');
  });
});
