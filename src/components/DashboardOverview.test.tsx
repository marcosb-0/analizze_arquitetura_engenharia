/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import DashboardOverview from './DashboardOverview';
import type { Projeto, Proposta, ResumoObra } from '../types';

const proposta = { id: 'p1', numero: 'PROP-1', descricao: 'Muro', status: 'Enviada', dataValidade: '2000-01-01', valorEstimado: 1000 } as Proposta;
const obra = { id: 'o1', nome: 'Casa', situacao: 'Em execução' } as unknown as Projeto;
const resumo = { projetoId: 'o1', medicoesTotal: 2, medicoesPendentes: 2 } as ResumoObra;

const montar = (role: 'admin' | 'campo', parte: 'fila' | 'resumo' = 'fila') => render(
  <DashboardOverview parte={parte} clientes={[]} propostas={[proposta]} projetos={[obra]} resumos={[resumo]}
    desvios={[]} atrasos={[]} role={role} onNavigate={() => {}} />,
);

afterEach(cleanup);

describe('fila "Precisa de você"', () => {
  it('proposta vencida entra na fila e sai de "Em negociação"', () => {
    montar('admin');
    expect(screen.getByText('Proposta PROP-1 vencida')).toBeTruthy();
    expect(screen.getByText('Aprovar 2 medições')).toBeTruthy();
  });

  it('o valor vencido fica fora de "Em negociação"', () => {
    montar('admin', 'resumo');
    expect(screen.getByText(/0 propostas aguardando o cliente · 1 vencida/)).toBeTruthy();
  });

  it.each(['carregando', 'falhou'] as const)('com a carga em "%s" não afirma "Tudo em dia"', (estado) => {
    render(<DashboardOverview parte="fila" estado={estado} clientes={[]} propostas={[]} projetos={[]} resumos={[]}
      desvios={[]} atrasos={[]} role="admin" onNavigate={() => {}} />);
    expect(screen.queryByText(/Tudo em dia|Comece cadastrando/)).toBeNull();
    expect(screen.getByRole(estado === 'falhou' ? 'alert' : 'status')).toBeTruthy();
  });

  it('quem não aprova não recebe o item de aprovação', () => {
    montar('campo');
    expect(screen.queryByText('Aprovar 2 medições')).toBeNull();
  });
});
