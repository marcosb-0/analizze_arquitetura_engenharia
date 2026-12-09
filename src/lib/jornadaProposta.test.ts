import { describe, expect, it } from 'vitest';
import { jornadaDaProposta } from './jornadaProposta';

const base = {
  proposta: { status: 'Elaboração' as const, valorManual: 0, qtdSecoes: 0 },
  qtdItens: 0,
  grupos: [],
  temObra: false,
};
const atual = (p: ReturnType<typeof jornadaDaProposta>) => p.find((x) => x.situacao === 'atual')?.id;

describe('jornadaDaProposta', () => {
  it('proposta nova está no orçamento', () => {
    expect(atual(jornadaDaProposta(base))).toBe('orcamento');
  });

  it('cronograma é opcional e não segura o passo atual', () => {
    expect(atual(jornadaDaProposta({ ...base, qtdItens: 1 }))).toBe('descritivo');
  });

  it('contrato só conta depois de assinado, mesmo com a obra aberta', () => {
    const passos = jornadaDaProposta({
      ...base,
      proposta: { status: 'Aprovada', valorManual: 10, qtdSecoes: 1 },
      contrato: { status: 'Emitido' },
      temObra: true,
    });
    expect(atual(passos)).toBe('contrato');
    expect(passos.find((p) => p.id === 'obra')?.situacao).toBe('feito');
  });
});
