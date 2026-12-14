/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeedbackProvider } from '../../FeedbackContext';
import ListaChamada from './ListaChamada';

describe('apagar anotação da chamada', () => {
  it('só apaga depois de confirmar', async () => {
    const onDesmarcar = vi.fn(async () => true);
    render(
      <FeedbackProvider>
        <ListaChamada
          dia="2026-12-14"
          hoje="2026-12-14"
          pessoas={[{ id: 'a', nome: 'João', cargo: 'Pedreiro' }]}
          lancamentos={new Map([['a|2026-12-14', { id: '1', funcionarioId: 'a', data: '2026-12-14', situacao: 'Presente' }]])}
          onMarcar={async () => true}
          onDesmarcar={onDesmarcar}
          onMarcarVarios={async () => true}
        />
      </FeedbackProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mudar a anotação de João' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apagar anotação' }));
    const confirmar = await screen.findByRole('button', { name: 'Apagar' });
    expect(onDesmarcar).not.toHaveBeenCalled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(onDesmarcar).toHaveBeenCalledWith('a', '2026-12-14'));
  });
});
