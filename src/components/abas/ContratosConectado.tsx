import { lazy, useCallback, useMemo } from 'react';
import type { Contrato } from '../../types';
import { useNavegacao } from '../../contexts/NavegacaoContext';
import {
  useClientesDados,
  useContratosDados,
  useEmpresaConfigDados,
  useModelosTextoDados,
  useProjetosDados,
  usePropostasDados,
} from '../../contexts/DadosContext';

const ContratosTab = lazy(() => import('../ContratosTab'));

export default function ContratosConectado() {
  const {
    contratos,
    clausulas,
    loading,
    carregandoDetalhe,
    carregarClausulas,
    handleUpdateContrato,
    handleUpdateStatusContrato,
    handleDeleteContrato,
    handleAddClausula,
    handleInserirModeloNoContrato,
    handleUpdateClausula,
    handleRemoveClausula,
    handleReordenarClausula,
  } = useContratosDados();
  const { clientes } = useClientesDados();
  const { projetos } = useProjetosDados();
  const { empresa } = useEmpresaConfigDados();
  const {
    modelos,
  } = useModelosTextoDados();
  const { navigateTab } = useNavegacao();
  const { todasPropostas, handleAddProposta, handleUpdateModalidade } = usePropostasDados();
  const aditivos = useMemo(() => todasPropostas.filter((p) => p.aditivoObraId), [todasPropostas]);
  const abrirAditivo = useCallback((id: string) => navigateTab('propostas', id), [navigateTab]);
  const fazerAditivo = useCallback(
    async (contrato: Contrato, obraId: string) => {
      // Herda o BDI da venda original.
      const origem = todasPropostas.find((p) => p.id === contrato.propostaId);
      const criada = await handleAddProposta({
        id: crypto.randomUUID(),
        clienteId: contrato.clienteId,
        // Vira o motivo que o cliente lê; editável no orçamento.
        descricao: `Serviços adicionais ao contrato ${contrato.numero}`,
        valorManual: 0,
        bdiPercentual: origem?.bdiPercentual ?? 0,
        bdiComposicao: origem?.bdiComposicao,
        dataValidade: '',
        status: 'Elaboração',
        aditivoObraId: obraId,
      });
      if (!criada) return;
      if (origem?.modalidade) await handleUpdateModalidade(criada.id, origem.modalidade);
      abrirAditivo(criada.id);
    },
    [todasPropostas, handleAddProposta, handleUpdateModalidade, abrirAditivo]
  );

  const abrirObra = useCallback(
    (projetoId: string) => navigateTab('projetos', projetoId),
    [navigateTab]
  );

  // A aba de contratos não cria contrato: o caminho é a proposta aprovada.
  const irParaPropostas = useCallback(() => navigateTab('propostas'), [navigateTab]);

  /**
   * Agrupados e memoizados pelo mesmo motivo de `descritivo` em
   * PropostasConectado: `ContratosTab` é `memo`, e um literal de objeto teria
   * identidade nova a cada render — a aba repintaria a cada tecla digitada.
   */
  const clausulasProps = useMemo(
    () => ({
      onAdd: handleAddClausula,
      onInserirModelo: handleInserirModeloNoContrato,
      onUpdate: handleUpdateClausula,
      onRemove: handleRemoveClausula,
      onReordenar: handleReordenarClausula,
    }),
    [handleAddClausula, handleInserirModeloNoContrato, handleUpdateClausula, handleRemoveClausula,
     handleReordenarClausula]
  );

  return (
    <ContratosTab
      contratos={contratos}
      clausulas={clausulas}
      modelos={modelos}
      clientes={clientes}
      projetos={projetos}
      empresa={empresa}
      loading={loading}
      carregandoDetalhe={carregandoDetalhe}
      carregarClausulas={carregarClausulas}
      onUpdateContrato={handleUpdateContrato}
      onMudarStatus={handleUpdateStatusContrato}
      onDeleteContrato={handleDeleteContrato}
      onAbrirObra={abrirObra}
      onIrParaPropostas={irParaPropostas}
      clausulasProps={clausulasProps}
      aditivos={aditivos}
      onFazerAditivo={fazerAditivo}
      onAbrirAditivo={abrirAditivo}
    />
  );
}
