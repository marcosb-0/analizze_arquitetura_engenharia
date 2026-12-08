import { describe, expect, it } from 'vitest';
import { congelarDocumento } from './documentoCongelado';
import { calcularTotaisDocumento } from './documentoProposta';
import { APRESENTACAO_PADRAO } from './apresentacaoProposta';
import type { EmpresaConfig, ItemProposta, Proposta } from '../types';

const item = {
  id: 'i', propostaId: 'p', descricao: 'Parede', categoria: 'Mão de Obra', quantidade: 3, unidade: 'm²',
  precoUnitarioBase: 8, precoUnitario: 10, ajuste: { tipo: 'Percentual', valor: 25, motivo: 'margem do cliente X' },
  fornecedorId: 'f', observacoes: 'interno', custoComposicao: 7, ordem: 0, qtdComponentes: 0, linhasAjustadas: 1,
  pesos: { maoDeObra: 6, material: 2, terceirizado: 0, outros: 0 },
} as ItemProposta;
const proposta = {
  id: 'p', numero: 'P-1', descricao: 'Obra', valorEstimado: 36, valorItens: 30, valorCalculado: 36,
  bdiPercentual: 20, bdiVisivelPdf: false, dataValidade: '2026-12-31', apresentacao: APRESENTACAO_PADRAO,
  motivoRejeicao: 'segredo',
} as Proposta;
const congelar = (p: Proposta) =>
  congelarDocumento({
    proposta: p, itens: [item], secoes: [], timbre: { razaoSocial: 'Empresa', jornadaDiariaHoras: 8 } as EmpresaConfig,
    componentesAtuais: [], folhasAtuais: [], totais: calcularTotaisDocumento(p, [item]),
  }, '2026-12-07');

describe('documento congelado no link de aceite', () => {
  it('com BDI embutido, não leva custo, ajuste nem o percentual, e mantém os centavos do papel', () => {
    const d = congelar(proposta);
    const json = JSON.stringify(d);
    for (const segredo of ['margem do cliente X', 'interno', 'segredo', '"fornecedorId"', '"custoComposicao"', 'jornadaDiariaHoras']) {
      expect(json).not.toContain(segredo);
    }
    expect(d.proposta.bdiPercentual).toBe(0);
    // Os pesos eram custo (R$ 6 + R$ 2): vão só como proporção.
    expect(d.itens[0].pesos).toEqual({ maoDeObra: 0.75, material: 0.25, terceirizado: 0, outros: 0 });
    expect(d.emitidoEm).toBe('2026-12-07');
    expect(d.itens[0].precoUnitario).toBe(12);
    expect(d.totais).toMatchObject({ total: 36, subtotal: 36, bdiValor: 0 });
    expect(d.totais.linhas[0]).toMatchObject({ precoUnitario: 12, total: 36 });
  });

  it('com BDI em linha, o percentual e o subtotal aparecem como no papel', () => {
    const d = congelar({ ...proposta, bdiVisivelPdf: true });
    expect(d.proposta.bdiPercentual).toBe(20);
    expect(d.totais).toMatchObject({ subtotal: 30, bdiValor: 6, total: 36 });
  });
});
