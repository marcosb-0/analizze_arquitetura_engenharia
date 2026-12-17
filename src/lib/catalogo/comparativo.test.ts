import { describe, expect, it } from 'vitest';
import { menorPrecoVigente } from './comparativo';

const cot = (preco: number, data: string, validadeDias = 30, ativa = true) =>
  ({ fornecedorId: 'f', precoUnitario: preco, dataCotacao: data, validadeDias, ativa });

describe('menorPrecoVigente', () => {
  const hoje = new Date('2026-12-17T12:00:00');
  it('ignora cotação vencida e desativada', () => {
    expect(menorPrecoVigente([cot(5, '2026-01-01'), cot(7, '2026-12-10'), cot(6, '2026-12-10', 30, false), cot(9, '2026-12-15')], hoje)).toBe(7);
  });
  it('sem vigente devolve null', () => {
    expect(menorPrecoVigente([cot(5, '2026-01-01')], hoje)).toBeNull();
  });
});
