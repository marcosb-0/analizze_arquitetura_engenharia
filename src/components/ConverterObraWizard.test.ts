import { describe, it, expect } from 'vitest';
import { buildStages, itensDaProposta } from './ConverterObraWizard';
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

  it('cada item vai para a etapa do seu grupo; sem grupo fica sem vínculo', () => {
    const r = itensDaProposta([item('a', 'g2'), item('b'), item('c', 'g1')], 0, undefined, grupos);
    expect(r.map((i) => i.etapaRef)).toEqual([1, null, 0]);
  });
});
