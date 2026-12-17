import { describe, expect, it } from 'vitest';
import type { AlocacaoObra } from '../types';
import { alocadosEm, cargaNoPeriodo, situacaoTemporal, sobrealocacao, sobrealocadosEm } from './alocacao';

const a = (id: string, func: string, pct: number, ini: string, fim?: string, extra: Partial<AlocacaoObra> = {}): AlocacaoObra => ({
  id, funcionarioId: func, projetoId: 'p-' + id, funcaoNaObra: '', percentual: pct, dataInicio: ini, dataFim: fim, situacao: 'Ativa', ...extra,
});
const HOJE = '2026-12-17';

describe('situacaoTemporal', () => {
  it('separa futura, atual e anterior', () => {
    expect(situacaoTemporal(a('1', 'x', 50, '2027-01-01'), HOJE)).toBe('Futura');
    expect(situacaoTemporal(a('2', 'x', 50, '2026-01-01'), HOJE)).toBe('Atual');
    expect(situacaoTemporal(a('3', 'x', 50, '2026-01-01', '2026-12-17'), HOJE)).toBe('Atual');
    expect(situacaoTemporal(a('4', 'x', 50, '2026-01-01', '2026-12-16'), HOJE)).toBe('Anterior');
  });
});

describe('sobrealocação', () => {
  it('dois 50% simultâneos fecham 100% e não excedem', () => {
    const base = [a('1', 'pedro', 50, '2026-01-01')];
    const r = sobrealocacao(base, 'pedro', '2026-06-01', undefined, 50);
    expect(r.total).toBe(100);
    expect(r.excede).toBe(false);
  });

  it('excede quando passa de 100% e devolve o que conflita', () => {
    const base = [a('1', 'pedro', 60, '2026-01-01')];
    const r = sobrealocacao(base, 'pedro', '2026-06-01', '2026-08-01', 50);
    expect(r.excede).toBe(true);
    expect(r.total).toBe(110);
    expect(r.conflitos.map((c) => c.id)).toEqual(['1']);
  });

  it('períodos que não se sobrepõem não somam', () => {
    const base = [a('1', 'pedro', 100, '2026-01-01', '2026-03-31')];
    expect(sobrealocacao(base, 'pedro', '2026-04-01', '2026-06-30', 100).excede).toBe(false);
  });

  it('só soma o pico real: 60% jan–mar e 60% mar–mai excedem apenas em março', () => {
    const base = [a('1', 'p', 60, '2026-01-01', '2026-03-31'), a('2', 'p', 60, '2026-04-01', '2026-05-31')];
    expect(cargaNoPeriodo(base, 'p', '2026-01-01', '2026-05-31').maximo).toBe(60);
    const meio = [a('1', 'p', 60, '2026-01-01', '2026-03-31'), a('2', 'p', 60, '2026-03-15', '2026-05-31')];
    expect(cargaNoPeriodo(meio, 'p', '2026-01-01', '2026-05-31').maximo).toBe(120);
  });

  it('ignora outra pessoa e a própria alocação em edição', () => {
    const base = [a('1', 'pedro', 100, '2026-01-01'), a('2', 'joao', 100, '2026-01-01')];
    expect(sobrealocacao(base, 'pedro', '2026-02-01', undefined, 100, '1').excede).toBe(false);
    expect(sobrealocacao(base, 'pedro', '2026-02-01', undefined, 100).excede).toBe(true);
  });

  it('alocação futura não conta hoje, mas conta no período dela', () => {
    const base = [a('1', 'p', 80, '2027-02-01'), a('2', 'p', 60, '2026-01-01')];
    expect(sobrealocadosEm(base, HOJE).size).toBe(0);
    expect(sobrealocacao(base, 'p', '2027-03-01', undefined, 10).excede).toBe(true);
  });
});

describe('quem está alocado hoje', () => {
  it('sobrealocados somam só as atuais; encerradas e futuras ficam de fora', () => {
    const lista = [
      a('1', 'p', 70, '2026-01-01'), a('2', 'p', 50, '2026-06-01'),
      a('3', 'q', 100, '2026-01-01', '2026-06-30', { situacao: 'Encerrada' }),
    ];
    expect([...sobrealocadosEm(lista, HOJE)]).toEqual([['p', 120]]);
    expect(alocadosEm(lista, HOJE)).toEqual(new Set(['p']));
  });
});
