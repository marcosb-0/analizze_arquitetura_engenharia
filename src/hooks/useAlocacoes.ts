import { useCallback, useMemo, useState } from 'react';
import type { AlocacaoObra } from '../types';
import { alocacaoService } from '../services/alocacaoService';
import { mensagemDeErro } from '../lib/erros';
import { useFeedback } from '../components/FeedbackContext';
import { useCarregamento } from './useCarregamento';

/**
 * Alocações de pessoas em obras. Lê tudo (a RLS recorta por papel: admin, gestão e financeiro) e
 * recarrega depois de cada escrita — o total simultâneo de uma pessoa depende das outras linhas,
 * então atualizar só a linha mexida deixaria o aviso de sobrealocação com a conta velha.
 */
export function useAlocacoes(ativo = true) {
  const { toast } = useFeedback();
  const [alocacoes, setAlocacoes] = useState<AlocacaoObra[]>([]);

  const { loading, falhou } = useCarregamento({
    ativo,
    buscar: () => alocacaoService.listar(),
    aoChegar: setAlocacoes,
    aoLimpar: () => setAlocacoes([]),
    erro: 'Falha ao carregar as alocações.',
  });

  const recarregar = useCallback(async () => {
    try { setAlocacoes(await alocacaoService.listar()); }
    catch (e) { toast.error('Não foi possível atualizar as alocações.', mensagemDeErro(e)); }
  }, [toast]);

  /** `true` quando gravou; a falha já virou toast. */
  const executar = useCallback(async (acao: () => Promise<void>, sucesso: string) => {
    try { await acao(); } catch (e) { toast.error('Não foi possível salvar a alocação.', mensagemDeErro(e)); return false; }
    await recarregar();
    toast.success(sucesso);
    return true;
  }, [recarregar, toast]);

  const salvar = useCallback((a: AlocacaoObra | Omit<AlocacaoObra, 'id'>) =>
    'id' in a ? executar(() => alocacaoService.atualizar(a), 'Alocação atualizada.') : executar(() => alocacaoService.adicionar(a), 'Alocação registrada.'),
  [executar]);

  const encerrar = useCallback((id: string, dataFim: string) =>
    executar(() => alocacaoService.encerrar(id, dataFim), 'Alocação encerrada.'), [executar]);

  return useMemo(() => ({ alocacoes, loading, falhou, salvar, encerrar }), [alocacoes, loading, falhou, salvar, encerrar]);
}
