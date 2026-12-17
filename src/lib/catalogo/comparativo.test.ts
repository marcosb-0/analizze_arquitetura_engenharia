import { describe, expect, it } from 'vitest';
import { csvComparativo, menorPrecoVigente, saltoSuspeito, variacaoPercentual } from './comparativo';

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

describe('saltoSuspeito e variação', () => {
  it('avisa quando o preço muda mais de 50% e nunca sem preço anterior', () => {
    expect(saltoSuspeito(1600, 160)).toBe(true);
    expect(saltoSuspeito(70, 160)).toBe(true);
    expect(saltoSuspeito(170, 160)).toBe(false);
    expect(saltoSuspeito(170, undefined)).toBe(false);
  });
  it('calcula a variação sobre a base', () => {
    expect(variacaoPercentual(108, 100)).toBeCloseTo(8);
  });
});

describe('csvComparativo', () => {
  it('usa ; e vírgula decimal, deixa vazio quem não cotou e protege aspas e ;', () => {
    const csv = csvComparativo(['Calcifer', 'Loja; Sul'], [{ insumo: 'Areia "fina"', unidade: 'm³', precos: [160, null] }]);
    expect(csv).toBe('Insumo;Unidade;Calcifer;"Loja; Sul"\r\n"Areia ""fina""";m³;160,00;');
  });
});
