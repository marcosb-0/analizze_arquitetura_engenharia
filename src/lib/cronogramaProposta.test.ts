import { describe, it, expect } from 'vitest';
import { horasPorDiaCorrido, montarCronograma } from './cronogramaProposta';

const g = (id: string, ordem: number, extra: { equipe?: number; duracaoDias?: number; inicioDia?: number } = {}) => ({ id, nome: id, ordem, ...extra });

describe('cronograma da proposta', () => {
  it('8 h/dia em 5 dias por semana dá 40/7 h por dia corrido', () => {
    expect(horasPorDiaCorrido(8)).toBeCloseTo(40 / 7);
  });

  it('duração pelo HH, em sequência pela ordem', () => {
    // 80 h com 2 pessoas: 80 / (2 × 40/7) = 7 dias corridos.
    const c = montarCronograma([g('b', 1, { equipe: 2 }), g('a', 0, { equipe: 1 })], { a: 40 / 7 * 3, b: 80 }, 8);
    expect(c.linhas.map((l) => [l.grupoId, l.inicio, l.duracao, l.fim, l.origem])).toEqual([
      ['a', 1, 3, 3, 'hh'],
      ['b', 4, 7, 10, 'hh'],
    ]);
    expect(c).toMatchObject({ completo: true, total: 10 });
  });

  it('duração e início manuais valem sobre a conta, e permitem frentes em paralelo', () => {
    const c = montarCronograma([g('a', 0, { duracaoDias: 10 }), g('b', 1, { equipe: 1, inicioDia: 3, duracaoDias: 2 })], { a: 500 }, 8);
    expect(c.linhas.map((l) => [l.inicio, l.fim, l.origem])).toEqual([[1, 10, 'manual'], [3, 4, 'manual']]);
    expect(c.total).toBe(10);
  });

  it('grupo sem HH nem duração fica pendente, e o seguinte sem início também', () => {
    const c = montarCronograma([g('a', 0, { equipe: 2 }), g('b', 1, { duracaoDias: 5 }), g('c', 2, { duracaoDias: 2, inicioDia: 20 })], {}, 8);
    expect(c.linhas.map((l) => [l.duracao, l.inicio])).toEqual([[null, 1], [5, null], [2, 20]]);
    expect(c).toMatchObject({ completo: false, total: null });
  });
});
