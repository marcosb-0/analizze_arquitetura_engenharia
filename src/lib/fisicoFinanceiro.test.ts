import { describe, expect, it } from 'vitest';
import { curvaFisicoFinanceira, type EntradaFF } from './fisicoFinanceiro';

const base: EntradaFF = {
  obra: { dataInicio: '2026-01-01', dataFim: '2026-03-31' },
  etapas: [{ id: 'e1', dataInicio: '2026-01-01', dataFim: '2026-01-31' }],
  itens: [{ id: 'a', valorOrcado: 1000 }, { id: 'b', valorOrcado: 900 }],
  vinculos: [{ etapaId: 'e1', itemOrcamentoId: 'a', pesoPercentual: 100 }],
  medicoes: [],
  periodicidade: 'mes',
};

describe('curva físico-financeira', () => {
  it('item vinculado cai na etapa; sem vínculo, linear pelo prazo da obra', () => {
    const c = curvaFisicoFinanceira(base);
    expect(c.periodos.map((p) => p.chave)).toEqual(['2026-01', '2026-02', '2026-03']);
    // b: 900 em 90 dias = 10/dia → jan 310, fev 280, mar 310.
    expect(c.periodos.map((p) => p.previsto)).toEqual([1310, 280, 310]);
    expect(c.semEtapa).toBe(900);
    expect(c.periodos.at(-1)!.previstoAcum).toBe(1900);
  });

  it('o acumulado fecha no orçado mesmo com valor que não divide em centavos', () => {
    const c = curvaFisicoFinanceira({ ...base, itens: [{ id: 'a', valorOrcado: 100 }], vinculos: [], obra: { dataInicio: '2026-01-01', dataFim: '2026-01-07' }, periodicidade: 'semana' });
    expect(c.periodos.reduce((s, p) => s + p.previsto, 0)).toBeCloseTo(100, 2);
    expect(c.periodos.at(-1)!.previstoAcum).toBe(100);
  });

  it('peso parcial: o resto do item vai para o prazo da obra', () => {
    const c = curvaFisicoFinanceira({ ...base, itens: [{ id: 'a', valorOrcado: 1000 }], vinculos: [{ etapaId: 'e1', itemOrcamentoId: 'a', pesoPercentual: 60 }] });
    expect(c.semEtapa).toBe(400);
    expect(c.periodos.at(-1)!.previstoAcum).toBe(1000);
  });

  it('etapa de um dia só e obra sem datas', () => {
    const c = curvaFisicoFinanceira({
      ...base,
      obra: {},
      etapas: [{ id: 'e1', dataInicio: '2026-05-10', dataFim: '2026-05-10' }],
    });
    expect(c.periodos).toHaveLength(1);
    expect(c.periodos[0].previsto).toBe(1000);
    expect(c.semData).toBe(900);
  });

  it('medição só conta aprovada; lançamento separa faturado de custo', () => {
    const c = curvaFisicoFinanceira({
      ...base,
      medicoes: [
        { dataMedicao: '2026-02-15', valorMedido: 500, status: 'Aprovada' },
        { dataMedicao: '2026-02-16', valorMedido: 999, status: 'Pendente' },
      ],
      lancamentos: [
        { tipo: 'Receita', valor: 500, data: '2026-02-20' },
        { tipo: 'Despesa', valor: 120, data: '2026-03-01' },
      ],
    });
    const fev = c.periodos.find((p) => p.chave === '2026-02')!;
    expect(fev.medido).toBe(500);
    expect(fev.faturado).toBe(500);
    expect(c.periodos.find((p) => p.chave === '2026-03')!.custo).toBe(120);
    expect(c.periodos.at(-1)!.medidoAcum).toBe(500);
  });

  it('linha de base: previsto pela base e o atual ao lado', () => {
    const c = curvaFisicoFinanceira({
      ...base,
      itens: [{ id: 'a', valorOrcado: 1000 }],
      etapas: [{ id: 'e1', dataInicio: '2026-02-01', dataFim: '2026-02-28', baselineInicio: '2026-01-01', baselineFim: '2026-01-31' }],
    });
    expect(c.temBase).toBe(true);
    const jan = c.periodos.find((p) => p.chave === '2026-01')!;
    expect(jan.previstoAcum).toBe(1000);
    expect(jan.previstoAtualAcum).toBe(0);
  });

  it('semana começa na segunda', () => {
    // 07/01/2026 é quarta → semana de 05/01.
    const c = curvaFisicoFinanceira({ ...base, itens: [], vinculos: [], medicoes: [{ dataMedicao: '2026-01-07', valorMedido: 1, status: 'Aprovada' }], obra: {}, periodicidade: 'semana' });
    expect(c.periodos[0].rotulo).toBe('05/01');
  });
});

describe('desembolso previsto', () => {
  it('custo do item segue a etapa; insumo sem item vai pelo prazo; pedido cai na previsão', () => {
    const c = curvaFisicoFinanceira({
      ...base,
      custos: [{ itemOrcamentoId: 'a', valor: 600 }, { itemOrcamentoId: 'a', valor: 100 }, { valor: 90 }],
      compromissos: [{ data: '2026-02-10', valor: 250 }],
    });
    const [jan, fev, mar] = c.periodos;
    // a (700) inteiro em jan pela etapa; 90 soltos em 90 dias = 1/dia → jan 31, fev 28, mar 31.
    expect([jan.custoPrevisto, fev.custoPrevisto, mar.custoPrevisto]).toEqual([731, 28, 31]);
    expect(mar.custoPrevistoAcum).toBe(790);
    expect(c.custoOrcado).toBe(790);
    expect(fev.comprometido).toBe(250);
    expect(mar.desembolsoAcum).toBe(250);
  });
});
