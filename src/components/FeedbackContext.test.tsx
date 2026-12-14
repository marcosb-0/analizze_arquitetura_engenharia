/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeedbackProvider, useFeedback } from './FeedbackContext';

describe('confirmação destrutiva', () => {
  it('abre com o foco em Cancelar, e o Esc cancela sem confirmar', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    let pedir!: () => void;
    function Gatilho() {
      const { confirm } = useFeedback();
      pedir = () => confirm({ message: 'Apagar?', onConfirm, onCancel });
      return null;
    }
    render(<FeedbackProvider><Gatilho /></FeedbackProvider>);
    act(() => pedir());
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Cancelar'));
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
