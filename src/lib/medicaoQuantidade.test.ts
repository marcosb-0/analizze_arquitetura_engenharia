import { describe, it, expect } from 'vitest';
import { descreverMedicao, formatarQuantidade, situacaoDoItem } from './medicaoQuantidade';

const boletim = (status: 'Pendente' | 'Aprovada' | 'Rejeitada', medida: { quantidadeMedida?: number; percentualMedido?: number }) => ({
  itemOrcamentoId: 'i1', status, ...medida,
});

describe('situação de medição do item', () => {
  it('fechado: saldo conta o pendente e ignora o rejeitado', () => {
    const s = situacaoDoItem({ id: 'i1', modoQuantitativo: 'fechado', quantidade: 80 }, [
      boletim('Aprovada', { quantidadeMedida: 30 }),
      boletim('Pendente', { quantidadeMedida: 10 }),
      boletim('Rejeitada', { quantidadeMedida: 50 }),
      { ...boletim('Aprovada', { quantidadeMedida: 99 }), itemOrcamentoId: 'outro' },
    ]);
    expect(s).toMatchObject({ aprovado: 30, pendente: 10, base: 80, saldo: 40, percentual: 50, excede: false, alerta: undefined });
  });

  it('fechado que passa do contratado é desvio, sem alerta de consumo', () => {
    const s = situacaoDoItem({ id: 'i1', modoQuantitativo: 'fechado', quantidade: 10 }, [boletim('Aprovada', { quantidadeMedida: 12 })]);
    expect(s).toMatchObject({ saldo: -2, excede: true, alerta: undefined });
  });

  it('aberto avisa em 80% e em 100%', () => {
    const item = { id: 'i1', modoQuantitativo: 'aberto' as const, quantidade: 100 };
    expect(situacaoDoItem(item, [boletim('Aprovada', { quantidadeMedida: 79 })]).alerta).toBeUndefined();
    expect(situacaoDoItem(item, [boletim('Aprovada', { quantidadeMedida: 80 })]).alerta).toBe(80);
    expect(situacaoDoItem(item, [boletim('Pendente', { quantidadeMedida: 120 })])).toMatchObject({ alerta: 100, excede: true });
  });

  it('global é medido em percentual sobre 100', () => {
    const s = situacaoDoItem({ id: 'i1', modoQuantitativo: 'global' }, [boletim('Aprovada', { percentualMedido: 60 })]);
    expect(s).toMatchObject({ base: 100, percentual: 60, saldo: 40 });
  });
});

describe('formatação', () => {
  it('quantidade sem casas inventadas e boletim descrito na grandeza do item', () => {
    expect(formatarQuantidade(2)).toBe('2');
    expect(formatarQuantidade(2.5, 'm²')).toBe('2,5 m²');
    expect(descreverMedicao({ quantidadeMedida: 30 }, 'm²')).toBe('+30 m²');
    expect(descreverMedicao({ percentualMedido: 40 })).toBe('+40%');
  });
});
