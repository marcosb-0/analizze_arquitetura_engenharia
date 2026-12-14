// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ModalNovaProposta from './ModalNovaProposta';
import type { Cliente } from '../../types';

vi.mock('../FeedbackContext', () => ({ useFeedback: () => ({ toast: { success: vi.fn(), error: vi.fn() } }) }));
vi.mock('../../contexts/DadosContext', () => ({ useEmpresaConfigDados: () => ({ empresa: null }), useClientesDados: () => ({ handleAddCliente: vi.fn() }) }));

afterEach(cleanup);

describe('Nova proposta em passos', () => {
  it('"Próximo" não salva; salvar no segundo passo cria uma vez', async () => {
    const onCriar = vi.fn().mockResolvedValue(null);
    render(<ModalNovaProposta aberto onFechar={vi.fn()} onCriada={vi.fn()} onCriar={onCriar}
      clientes={[{ id: '1', nome: 'Ana', logradouro: 'Rua A', numero: '5', cidade: 'Natal - RN' } as Cliente]} />);

    const busca = screen.getByRole('combobox', { name: /Cliente/ });
    fireEvent.focus(busca);
    fireEvent.change(busca, { target: { value: 'Ana' } });
    fireEvent.keyDown(busca, { key: 'ArrowDown' });
    fireEvent.keyUp(busca, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Ana' }));
    fireEvent.change(screen.getByLabelText(/Nome da obra/), { target: { value: 'Casa' } });

    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }));
    expect(onCriar).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('checkbox', { name: /endereço do cliente/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Salvar proposta/ }));
    expect(onCriar).toHaveBeenCalledTimes(1);
    expect(onCriar.mock.calls[0][0]).toMatchObject({ clienteId: '1', nomeObra: 'Casa', descricao: 'Casa', enderecoObra: 'Rua A, 5, Natal/RN' });
  }, 20_000); // modal inteiro em jsdom passa de 5 s com a suíte cheia
});
