import { describe, expect, it } from 'vitest';
import { comercialConcluido, descritivoFoiTrabalhado, jornadaDaProposta, passoInicial } from './jornadaProposta';

const base = {
  proposta: { status: 'Elaboração' as const, valorManual: 0, qtdSecoes: 0 },
  qtdItens: 0,
  descritivoTrabalhado: false,
  cronogramaCompleto: false,
};
const situacao = (p: ReturnType<typeof jornadaDaProposta>, id: string) => p.find((x) => x.id === id)?.situacao;
const atual = (p: ReturnType<typeof jornadaDaProposta>) => p.find((x) => x.situacao === 'atual')?.id;

describe('jornadaDaProposta', () => {
  it('proposta nova está no orçamento', () => {
    expect(atual(jornadaDaProposta(base))).toBe('orcamento');
  });

  it('cronograma é passo normal: incompleto, é o atual', () => {
    expect(atual(jornadaDaProposta({ ...base, qtdItens: 1 }))).toBe('cronograma');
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

  it('recusada sem data de envio gravada ainda conta o envio', () => {
    const passos = jornadaDaProposta({ ...base, proposta: { status: 'Rejeitada', valorManual: 1, qtdSecoes: 1 } });
    expect(passos.find((p) => p.id === 'envio')?.situacao).toBe('feito');
  });

  it('recusada encerra na negociação, sem passo atual', () => {
    const passos = jornadaDaProposta({ ...base, proposta: { status: 'Rejeitada', valorManual: 1, qtdSecoes: 1, dataEnvio: '2026-12-01' } });
    expect(situacao(passos, 'negociacao')).toBe('encerrado');
    expect(situacao(passos, 'envio')).toBe('feito');
    expect(atual(passos)).toBeUndefined();
  });

  it('texto que entrou sozinho não conclui o descritivo antes do envio', () => {
    const nova = { ...base, proposta: { ...base.proposta, qtdSecoes: 2 } };
    expect(situacao(jornadaDaProposta(nova), 'descritivo')).toBe('pendente');
    const enviada = { ...base, proposta: { ...nova.proposta, status: 'Enviada' as const } };
    expect(situacao(jornadaDaProposta(enviada), 'descritivo')).toBe('feito');

    const modelos = [{ id: 'm', corpo: 'padrão', padrao: true }];
    const copia = { titulo: 'Condições', corpo: 'padrão', modeloId: 'm' };
    expect(descritivoFoiTrabalhado([copia], modelos)).toBe(false);
    expect(descritivoFoiTrabalhado([{ ...copia, corpo: 'editado' }], modelos)).toBe(true);
    expect(descritivoFoiTrabalhado([{ titulo: 'Escopo', corpo: 'meu texto' }], modelos)).toBe(true);
  });

  it('minuta está no passo Contrato; emitido segue para a assinatura', () => {
    const aprovada = { ...base, proposta: { status: 'Aprovada' as const, valorManual: 1, qtdSecoes: 1 } };
    expect(atual(jornadaDaProposta({ ...aprovada, contrato: { status: 'Minuta' } }))).toBe('contrato');
    expect(atual(jornadaDaProposta({ ...aprovada, contrato: { status: 'Emitido' } }))).toBe('assinatura');
  });

  it('comercial termina no contrato assinado', () => {
    const aprovada = { ...base, proposta: { status: 'Aprovada' as const, valorManual: 1, qtdSecoes: 1 } };
    expect(comercialConcluido(jornadaDaProposta({ ...aprovada, contrato: { status: 'Emitido' } }))).toBe(false);
    expect(comercialConcluido(jornadaDaProposta({ ...aprovada, contrato: { status: 'Assinado' } }))).toBe(true);
  });
});

describe('passoInicial', () => {
  it('abre no que se faz agora', () => {
    expect(passoInicial('Elaboração')).toBe('orcamento');
    expect(passoInicial('Enviada')).toBe('negociacao');
    expect(passoInicial('Aprovada')).toBe('contrato');
    expect(passoInicial('Aprovada', { status: 'Minuta' })).toBe('contrato');
    expect(passoInicial('Aprovada', { status: 'Emitido' })).toBe('assinatura');
    expect(passoInicial('Aprovada', { status: 'Assinado' })).toBe('resumo');
    expect(passoInicial('Rejeitada')).toBe('resumo');
  });
});
