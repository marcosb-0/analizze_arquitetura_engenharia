import { describe, expect, it } from 'vitest';
import { comercialConcluido, jornadaDaProposta } from './jornadaProposta';

const base = {
  proposta: { status: 'Elaboração' as const, valorManual: 0, qtdSecoes: 0 },
  qtdItens: 0,
  grupos: [],
};
const situacao = (p: ReturnType<typeof jornadaDaProposta>, id: string) => p.find((x) => x.id === id)?.situacao;
const atual = (p: ReturnType<typeof jornadaDaProposta>) => p.find((x) => x.situacao === 'atual')?.id;

describe('jornadaDaProposta', () => {
  it('proposta nova está no orçamento', () => {
    expect(atual(jornadaDaProposta(base))).toBe('orcamento');
  });

  it('cronograma é passo normal: sem duração nos grupos, é o atual', () => {
    expect(atual(jornadaDaProposta({ ...base, qtdItens: 1, grupos: [{ equipe: 2 }, {}] }))).toBe('cronograma');
  });

  it('passo pulado lá atrás fica pendente e o atual segue adiante', () => {
    const passos = jornadaDaProposta({ ...base, proposta: { status: 'Aprovada', valorManual: 1, qtdSecoes: 1 } });
    expect(situacao(passos, 'cronograma')).toBe('pendente');
    expect(atual(passos)).toBe('contrato');
  });

  it('revisada volta para Elaboração e pede reenvio, mesmo com data de envio', () => {
    const passos = jornadaDaProposta({ ...base, proposta: { ...base.proposta, dataEnvio: '2026-12-01' } });
    expect(situacao(passos, 'envio')).toBe('pendente');
  });

  it('recusada encerra na negociação, sem passo atual', () => {
    const passos = jornadaDaProposta({ ...base, proposta: { status: 'Rejeitada', valorManual: 1, qtdSecoes: 1, dataEnvio: '2026-12-01' } });
    expect(situacao(passos, 'negociacao')).toBe('encerrado');
    expect(situacao(passos, 'envio')).toBe('feito');
    expect(atual(passos)).toBeUndefined();
  });

  it('comercial termina no contrato assinado', () => {
    const aprovada = { ...base, proposta: { status: 'Aprovada' as const, valorManual: 1, qtdSecoes: 1 } };
    expect(comercialConcluido(jornadaDaProposta({ ...aprovada, contrato: { status: 'Emitido' } }))).toBe(false);
    expect(comercialConcluido(jornadaDaProposta({ ...aprovada, contrato: { status: 'Assinado' } }))).toBe(true);
  });
});
