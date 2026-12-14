// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import DocumentoProposta from './DocumentoProposta';
import { APRESENTACAO_PADRAO, type ApresentacaoDocumento } from '../../lib/apresentacaoProposta';
import type { ComponenteItemProposta, EmpresaConfig, ItemProposta, Proposta } from '../../types';

afterEach(cleanup);
const itens = [{ id: 'i', propostaId: 'p', descricao: 'Parede', categoria: 'Mão de Obra', quantidade: 100, unidade: 'm²', precoUnitario: 10, qtdComponentes: 1, pesos: { maoDeObra: 0, material: 0, terceirizado: 0, outros: 0 } }] as ItemProposta[];
const componentes = [{ id: 'c', itemPropostaId: 'i', descricao: 'Cimento', categoria: 'Material', unidade: 'sc', coeficiente: 0.3, ordem: 0 }] as ComponenteItemProposta[];
const props = {
  aberto: true, onFechar: vi.fn(), itens, secoes: [],
  proposta: { id: 'p', numero: 'P-1', status: 'Elaboração', descricao: 'Parede', valorEstimado: 1000, valorItens: 1000, valorCalculado: 1000, bdiPercentual: 0, bdiVisivelPdf: true, dataValidade: '', apresentacao: APRESENTACAO_PADRAO } as Proposta,
  timbre: { razaoSocial: 'Demonstração' } as EmpresaConfig,
  onAlternarBdiVisivel: vi.fn(),
  onAlterarApresentacao: vi.fn(),
  onCarregarFolhas: vi.fn().mockResolvedValue([]),
};
const com = (a: Partial<ApresentacaoDocumento>) => ({ ...props.proposta, apresentacao: { ...APRESENTACAO_PADRAO, ...a } });

describe('emissão da proposta', () => {
  it('só mão de obra: o material sai da planilha e o total é o valor gravado', () => {
    // 75% mão de obra / 25% material; o banco gravou 750 (1.000 − 250).
    const emboco = [{ ...itens[0], categoria: 'Serviços', pesos: { maoDeObra: 30, material: 10, terceirizado: 0, outros: 0 } }] as ItemProposta[];
    const proposta = { ...com({ materiais: false }), modalidade: 'mao_de_obra' as const, valorItens: 750, valorCalculado: 750, valorItensCompleto: 1000 };
    render(<DocumentoProposta {...props} itens={emboco} proposta={proposta} onCarregarComposicao={vi.fn()} />);
    expect(screen.getByText('Valor total da mão de obra')).toBeTruthy();
    expect(screen.getAllByText('R$ 750,00').length).toBeGreaterThan(0);
    expect(screen.queryByText('R$ 1.000,00')).toBeNull();
    expect(screen.getByText(/Os materiais são fornecidos pelo cliente e não estão incluídos/)).toBeTruthy();
  });
  it('espera a composição antes de liberar impressão e apresenta quantitativos', async () => {
    let resolver!: (valor: ComponenteItemProposta[]) => void;
    const carregar = vi.fn(() => new Promise<ComponenteItemProposta[]>(r => { resolver = r; }));
    render(<DocumentoProposta {...props} onCarregarComposicao={carregar} />);
    const imprimir = screen.getByRole('button', { name: 'Salvar PDF / imprimir' }) as HTMLButtonElement;
    expect(imprimir.disabled).toBe(true);
    resolver(componentes);
    await waitFor(() => expect(imprimir.disabled).toBe(false));
    expect(screen.getByRole('cell', { name: '30' })).toBeTruthy();
    expect(carregar).toHaveBeenCalledWith('i');
  });
  it('impede imprimir em caso de erro e permite tentar novamente', async () => {
    const carregar = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(componentes);
    render(<DocumentoProposta {...props} onCarregarComposicao={carregar} />);
    await screen.findByRole('button', { name: 'Tentar novamente' });
    expect((screen.getByRole('button', { name: 'Salvar PDF / imprimir' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await screen.findByRole('cell', { name: '30' });
    expect((screen.getByRole('button', { name: 'Salvar PDF / imprimir' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('descarta resposta antiga quando a proposta muda durante a consulta', async () => {
    let resolverAntiga!: (valor: ComponenteItemProposta[]) => void;
    const carregar = vi.fn().mockImplementationOnce(() => new Promise(r => { resolverAntiga = r; })).mockResolvedValue([]);
    const { rerender } = render(<DocumentoProposta {...props} onCarregarComposicao={carregar} />);
    rerender(<DocumentoProposta {...props} itens={[]} onCarregarComposicao={carregar} />);
    resolverAntiga(componentes);
    await screen.findByText('Nenhum material identificado nos itens e nas composições cadastradas.');
    expect(screen.queryByRole('cell', { name: '30' })).toBeNull();
  });

  it('preço global: não abre o orçamento nem espera composição', () => {
    const carregar = vi.fn();
    render(<DocumentoProposta {...props} proposta={com({ nivel: 'global', materiais: false })} onCarregarComposicao={carregar} />);
    expect(screen.queryByRole('columnheader', { name: 'Preço unit.' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Valor Global' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Salvar PDF / imprimir' }) as HTMLButtonElement).disabled).toBe(false);
    expect(carregar).not.toHaveBeenCalled();
  });
  it('sem preço unitário mostra só quantidades; composição sai com quantidade', async () => {
    const carregar = vi.fn().mockResolvedValue(componentes);
    render(<DocumentoProposta {...props} proposta={com({ precoUnitario: false, composicao: true, materiais: false })} onCarregarComposicao={carregar} />);
    expect(screen.queryByRole('columnheader', { name: 'Preço unit.' })).toBeNull();
    expect(await screen.findByText('Cimento')).toBeTruthy();
    expect(screen.getByRole('cell', { name: '30' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Quantitativos de materiais' })).toBeNull();
  });
  it('troca o nível de detalhe gravando a apresentação inteira', () => {
    const alterar = vi.fn();
    render(<DocumentoProposta {...props} onAlterarApresentacao={alterar} onCarregarComposicao={vi.fn().mockResolvedValue([])} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Por categoria' }));
    expect(alterar).toHaveBeenCalledWith('p', { ...APRESENTACAO_PADRAO, nivel: 'categoria' });
  });
  it('item do catálogo sem cópia na proposta: o quantitativo desce a composição de lá', async () => {
    const semCopia = [{ ...itens[0], qtdComponentes: 0, catalogoInsumoId: 'emboco' }] as ItemProposta[];
    const folhas = vi.fn().mockResolvedValue([
      { raizId: 'emboco', insumoId: 'cim', descricao: 'Cimento CP-II', unidade: 'kg', categoria: 'Material', coeficiente: 0.3 },
      { raizId: 'emboco', insumoId: 'ped', descricao: 'Pedreiro', unidade: 'h', categoria: 'Mão de Obra', coeficiente: 1 },
    ]);
    render(<DocumentoProposta {...props} itens={semCopia} onCarregarFolhas={folhas} onCarregarComposicao={vi.fn()} />);
    expect(await screen.findByText('Cimento CP-II')).toBeTruthy();
    expect(screen.getByRole('cell', { name: '30' })).toBeTruthy();
    expect(screen.queryByText('Pedreiro')).toBeNull();
    expect(folhas).toHaveBeenCalledWith(['emboco']);
  });
  it('proposta enviada: opções travadas e emissão na data do envio', () => {
    const proposta = { ...com({ materiais: false }), status: 'Enviada' as const, dataEnvio: '2020-03-05' };
    render(<DocumentoProposta {...props} proposta={proposta} onCarregarComposicao={vi.fn()} />);
    expect((screen.getByRole('radio', { name: 'Por categoria' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Emissão: 05/03/2020')).toBeTruthy();
  });
});
