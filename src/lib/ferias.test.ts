import { describe, expect, it } from 'vitest';
import { controleDeFerias, direitoPorFaltas, periodosDeFerias } from './ferias';

describe('férias', () => {
  it('art. 130: faixas de faltas', () => {
    expect([0, 5, 6, 14, 15, 23, 24, 32, 33].map(direitoPorFaltas)).toEqual([30, 30, 24, 24, 18, 18, 12, 12, 0]);
  });

  it('períodos, concessivo e situação', () => {
    const p = periodosDeFerias({ admissao: '2024-03-10', hoje: '2026-01-20', faltas: [], ferias: [] });
    expect(p.map((x) => [x.aquisitivoInicio, x.aquisitivoFim, x.concessivoFim, x.situacao])).toEqual([
      ['2024-03-10', '2025-03-09', '2026-03-09', 'Vencendo'],
      ['2025-03-10', '2026-03-09', '2027-03-09', 'Em aquisição'],
    ]);
  });

  it('faltas reduzem o direito; gozo e abono consomem o saldo; vencida quando passa o concessivo', () => {
    const faltas = Array.from({ length: 7 }, (_, i) => `2024-06-0${i + 1}`);
    const p = periodosDeFerias({ admissao: '2024-03-10', hoje: '2026-04-01', faltas, ferias: [{ aquisitivoInicio: '2024-03-10', dias: 14, abonoDias: 0 }] });
    expect(p[0]).toMatchObject({ faltas: 7, direito: 24, usados: 14, saldo: 10, situacao: 'Vencida' });
    const q = periodosDeFerias({ admissao: '2024-03-10', hoje: '2026-04-01', faltas, ferias: [{ aquisitivoInicio: '2024-03-10', dias: 16, abonoDias: 8 }] });
    expect(q[0].situacao).toBe('Quitada');
  });

  it('admissão em 29/02', () => {
    const p = periodosDeFerias({ admissao: '2024-02-29', hoje: '2025-03-05', faltas: [], ferias: [] });
    expect(p[0].aquisitivoFim).toBe('2025-02-27');
    expect(p[1].aquisitivoInicio).toBe('2025-02-28');
  });
});

describe('controleDeFerias', () => {
  it('só CLT entra; não informado nunca vira CLT', () => {
    expect(controleDeFerias('CLT')).toBe('clt');
    expect(controleDeFerias('Não informado')).toBe('nao-classificado');
    expect(controleDeFerias(undefined)).toBe('nao-classificado');
    expect(controleDeFerias('PJ')).toBe('fora-do-controle');
    expect(controleDeFerias('Estagiário')).toBe('fora-do-controle');
  });
});
