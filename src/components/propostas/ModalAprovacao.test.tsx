// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ModalAprovacao from './ModalAprovacao';
import type { Proposta } from '../../types';

vi.mock('../FeedbackContext', () => ({ useFeedback: () => ({ toast: { success: vi.fn() } }) }));

afterEach(cleanup);

const abrir = (dataValidade: string) => render(
  <ModalAprovacao onFechar={vi.fn()} onAprovar={vi.fn()} onGerarContrato={vi.fn()}
    proposta={{ id: '1', numero: 'PROP-1', status: 'Enviada', valorEstimado: 1500, dataValidade } as Proposta} />,
);

describe('Aprovar proposta', () => {
  it('avisa quando a validade venceu, sem impedir', () => {
    abrir('2020-01-01');
    expect(screen.getByText(/Fora da validade/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Apenas Aprovar' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('não avisa dentro da validade', () => {
    abrir('2999-01-01');
    expect(screen.queryByText(/Fora da validade/)).toBeNull();
  });
});
