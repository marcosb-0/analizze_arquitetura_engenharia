// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import DocumentoRdo from './DocumentoRdo';
import type { Rdo } from '../../../services/rdoService';
import type { EmpresaConfig, EtapaCronograma, Projeto } from '../../../types';

vi.mock('../../../services/rdoService', () => ({ rdoService: { fotoUrl: vi.fn().mockResolvedValue('blob:foto') } }));
afterEach(cleanup);

const base: Rdo = {
  id: 'r1', data: '2026-12-07', climaManha: 'Ensolarado', climaTarde: 'Chuvoso',
  efetivo: [{ funcao: 'Pedreiro', quantidade: 3, tipo: 'Própria' }, { funcao: 'Elétrica XYZ', quantidade: 2, tipo: 'Terceirizada' }],
  equipamentos: [{ nome: 'Betoneira', quantidade: 1 }],
  atividades: [{ descricao: 'Alvenaria do 1º pavimento', etapaId: 'e1' }, { descricao: 'Limpeza', etapaId: 'sumiu' }],
  ocorrencias: '', situacao: 'Fechado', fechadoEm: '2026-12-07T20:00:00Z',
  fotos: [{ id: 'f1', nome: 'parede.jpg', storagePath: 'o/r1/parede.jpg' }],
};
const props = {
  aberto: true, onFechar: vi.fn(), projeto: { id: 'o', codigo: 'OB-0001', nome: 'Reforma', enderecoObra: 'Rua A' } as Projeto,
  cliente: 'Cliente X', responsavel: 'Fulano', etapas: [{ id: 'e1', nome: 'Alvenaria' }] as EtapaCronograma[],
  timbre: { razaoSocial: 'Construtora Demo' } as EmpresaConfig,
};

describe('RDO impresso', () => {
  it('fechado: totais do efetivo, etapa da atividade, sem marca de rascunho, foto carregada', async () => {
    render(<DocumentoRdo {...props} rdos={[base]} />);
    expect(screen.getByText(/5 pessoa\(s\): 3 própria\(s\), 2 terceirizada\(s\)/)).toBeTruthy();
    expect(screen.getByText(/— Alvenaria/)).toBeTruthy();
    expect(screen.getByText(/— etapa removida/)).toBeTruthy();
    expect(screen.queryByText(/Rascunho — sujeito/)).toBeNull();
    expect(screen.getByText('Sem ocorrências.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('img', { name: 'parede.jpg' })).toBeTruthy());
    expect(screen.getByText('Salvar PDF / imprimir')).toBeTruthy();
  });

  it('período: um bloco por dia e o rascunho marcado', () => {
    render(<DocumentoRdo {...props} rdos={[base, { ...base, id: 'r2', data: '2026-12-08', situacao: 'Rascunho', fechadoEm: null, fotos: [] }]} />);
    expect(screen.getAllByText('Relatório Diário de Obra')).toHaveLength(2);
    expect(screen.getAllByText(/Rascunho — sujeito a alteração/)).toHaveLength(1);
  });
});
