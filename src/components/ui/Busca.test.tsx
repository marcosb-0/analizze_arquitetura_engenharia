// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Busca } from './Busca';

afterEach(cleanup);

describe('Busca', () => {
  it('filtra pelo que se digita, sem ligar para acento, e devolve o id escolhido', async () => {
    const onChange = vi.fn();
    render(<Busca rotulo="Cliente" value="" onChange={onChange}
      opcoes={[{ id: '1', texto: 'Ana Souza' }, { id: '2', texto: 'João Lima' }]} />);
    const campo = screen.getByRole('combobox');
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: 'joao' } });
    expect(screen.queryByRole('option', { name: 'Ana Souza' })).toBeNull();
    fireEvent.keyDown(campo, { key: 'ArrowDown' });
    fireEvent.keyUp(campo, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'João Lima' }));
    expect(onChange).toHaveBeenCalledWith('2');
  });
});
