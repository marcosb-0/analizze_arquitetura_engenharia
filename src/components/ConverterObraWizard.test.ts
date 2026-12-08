import { describe, it, expect } from 'vitest';
import { buildStages, etapasDoCronograma, itensDaProposta, realinharEtapas } from './ConverterObraWizard';
import { montarCronograma } from '../lib/cronogramaProposta';
import type { GrupoProposta, ItemProposta } from '../types';

const item = (id: string, grupoId?: string): ItemProposta => ({
  id, propostaId: 'p', descricao: id, unidade: 'un', categoria: 'Materiais', quantidade: 1,
  precoUnitarioBase: 10, ajuste: { tipo: 'Nenhum', valor: 0 }, precoUnitario: 10, ordem: 0,
  qtdComponentes: 0, linhasAjustadas: 0,
  pesos: { maoDeObra: 0, material: 0, terceirizado: 0, outros: 0 }, grupoId,
});

const grupos: GrupoProposta[] = [
  { id: 'g1', propostaId: 'p', nome: 'Fundação', ordem: 0 },
  { id: 'g2', propostaId: 'p', nome: 'Alvenaria', ordem: 1 },
];

describe('grupos do orçamento viram etapas na conversão', () => {
  it('as etapas são os grupos, com o prazo dividido em partes iguais', () => {
    const etapas = buildStages('2026-01-01', '2026-01-11', '', grupos.map((g) => g.nome));
    expect(etapas.map((e) => e.nome)).toEqual(['Fundação', 'Alvenaria']);
    expect(etapas[0]).toMatchObject({ ref: 0, dataInicio: '2026-01-01', dataFim: '2026-01-06' });
    expect(etapas[1]).toMatchObject({ ref: 1, dataInicio: '2026-01-06', dataFim: '2026-01-11' });
  });

  it('sem grupos, continuam as 5 etapas sugeridas', () => {
    expect(buildStages('2026-01-01', '2026-07-01', '', [])).toHaveLength(5);
  });

  it('unidade e quantidade vão como campos, não na descrição', () => {
    const [r] = itensDaProposta([item('a')], 0, undefined, []);
    expect(r).toMatchObject({ descricao: 'a', unidade: 'un', quantidade: 1 });
  });

  it('cada item vai para a etapa do seu grupo; sem grupo fica sem vínculo', () => {
    const r = itensDaProposta([item('a', 'g2'), item('b'), item('c', 'g1')], 0, undefined, grupos);
    expect(r.map((i) => i.etapaRef)).toEqual([1, null, 0]);
  });
});

describe('etapas acompanham a janela da obra', () => {
  it('realinhar move as datas e mantém nome e responsável editados', () => {
    const editadas = buildStages('2026-01-01', '2026-01-11', '', ['Fundação', 'Alvenaria'])
      .map((e, i) => ({ ...e, nome: i === 0 ? 'Fundação rasa' : e.nome, responsavelId: i === 1 ? 'f1' : undefined }));
    const r = realinharEtapas(editadas, '2026-02-01', '2026-02-21', ['Fundação', 'Alvenaria']);
    expect(r[0]).toMatchObject({ nome: 'Fundação rasa', dataInicio: '2026-02-01', dataFim: '2026-02-11' });
    expect(r[1]).toMatchObject({ nome: 'Alvenaria', responsavelId: 'f1', dataInicio: '2026-02-11', dataFim: '2026-02-21' });
  });

  it('sem grupos, realinhar mantém a escada das 5 etapas sugeridas', () => {
    const r = realinharEtapas(buildStages('2026-01-01', '2026-01-02', '', []), '2026-01-01', '2026-07-01', []);
    expect(r).toEqual(buildStages('2026-01-01', '2026-07-01', '', []));
  });
});

describe('etapas a partir do cronograma da proposta', () => {
  it('dia N vira início + (N − 1), e ref segue a posição do grupo', () => {
    const grupos = [
      { id: 'a', propostaId: 'p', nome: 'Fundação', ordem: 0, duracaoDias: 3 },
      { id: 'b', propostaId: 'p', nome: 'Alvenaria', ordem: 1, duracaoDias: 5 },
    ];
    const etapas = etapasDoCronograma(montarCronograma(grupos, {}, 8), grupos, '2026-03-01', '');
    expect(etapas.map((e) => [e.ref, e.dataInicio, e.dataFim])).toEqual([
      [0, '2026-03-01', '2026-03-03'],
      [1, '2026-03-04', '2026-03-08'],
    ]);
  });
});
