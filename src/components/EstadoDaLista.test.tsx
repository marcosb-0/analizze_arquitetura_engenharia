/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Users } from 'lucide-react';
import EstadoDaLista from './EstadoDaLista';

const montar = (total: number) => render(
  <EstadoDaLista loading={false} falhou total={total} totalSemFiltro={total} carregandoLabel="Carregando..."
    vazio={{ icon: Users, title: 'Nenhum', description: '-', actionLabel: 'Novo', onAction: () => {} }}>
    <p>linha</p>
  </EstadoDaLista>,
);

afterEach(cleanup);

describe('carga que falhou', () => {
  it('sem dados avisa e não oferece cadastrar', () => {
    montar(0);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Novo' })).toBeNull();
  });
  it('com dados antigos continua mostrando a lista', () => {
    montar(1);
    expect(screen.getByText('linha')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
