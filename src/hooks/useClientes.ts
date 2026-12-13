import { useCallback, useMemo, useState } from 'react';
import { Cliente } from '../types';
import { clientesService } from '../services/clientesService';
import { useFeedback } from '../components/FeedbackContext';
import { useCarregamento } from './useCarregamento';
import { comRollback } from './comRollback';

/** `ativo`: ver `useCarregamento`, que é dono do ciclo de carregamento. */
export function useClientes(ativo = true) {
  const { toast } = useFeedback();
  const [clientes, setClientes] = useState<Cliente[]>([]);

  const { loading } = useCarregamento({
    ativo,
    buscar: () => clientesService.list(),
    aoChegar: setClientes,
    aoLimpar: () => setClientes([]),
    erro: 'Falha ao carregar clientes.',
  });

  const handleAddCliente = useCallback(async (cliente: Cliente): Promise<Cliente | null> => {
    try {
      const created = await clientesService.add(cliente);
      setClientes((prev) => [created, ...prev]);
      return created;
    } catch (err: any) {
      toast.error('Falha ao salvar cliente.', err.message);
      return null;
    }
  }, [toast]);

  const handleUpdateCliente = useCallback(async (cliente: Cliente): Promise<Cliente | null> => {
    try {
      const updated = await clientesService.update(cliente);
      setClientes((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      return updated;
    } catch (err: any) {
      toast.error('Falha ao atualizar cliente.', err.message);
      return null;
    }
  }, [toast]);

  const handleDeleteCliente = useCallback(async (id: string) => {
    const { aplicar, desfazer } = comRollback(setClientes);
    aplicar((prev) => prev.filter((c) => c.id !== id));
    try {
      await clientesService.remove(id);
      return true;
    } catch (err: any) {
      desfazer();
      // 23503: chave estrangeira — o cliente ainda é dono de algum registro.
      toast.error('Falha ao excluir cliente.', err.code === '23503'
        ? 'Este cliente tem propostas, contratos ou obras vinculados e não pode ser excluído.'
        : err.message);
      return false;
    }
  }, [toast]);

  return useMemo(
    () => ({ clientes, loading, handleAddCliente, handleUpdateCliente, handleDeleteCliente }),
    [clientes, loading, handleAddCliente, handleUpdateCliente, handleDeleteCliente]
  );
}
