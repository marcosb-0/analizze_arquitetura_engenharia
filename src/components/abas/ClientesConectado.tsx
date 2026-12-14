import { lazy, useCallback } from 'react';
import {
  useClienteDocumentosDados,
  useClientesDados,
  useProjetosDados,
  usePropostasDados,
} from '../../contexts/DadosContext';
import { useNavegacao } from '../../contexts/NavegacaoContext';

const ClientesTab = lazy(() => import('../ClientesTab'));

export default function ClientesConectado() {
  const { clientes, loading, falhou, handleAddCliente, handleUpdateCliente, handleDeleteCliente } = useClientesDados();
  const { projetos } = useProjetosDados();
  const { propostas, handleAddProposta } = usePropostasDados();
  // A aba é só de admin e gestão, que alcançam obras e propostas.
  const { navigateTab } = useNavegacao();
  // Estáveis para o `memo` da tela valer.
  const abrirObra = useCallback((id: string) => navigateTab('projetos', id), [navigateTab]);
  const abrirProposta = useCallback((id: string) => navigateTab('propostas', id), [navigateTab]);
  const {
    clienteDocumentos,
    handleUploadClienteDocumento,
    handleDeleteClienteDocumento,
    handleDownloadClienteDocumento,
  } = useClienteDocumentosDados();

  return (
    <ClientesTab
      clientes={clientes}
      loading={loading}
      falhou={falhou}
      projetos={projetos}
      propostas={propostas}
      clienteDocumentos={clienteDocumentos}
      onAddCliente={handleAddCliente}
      onUpdateCliente={handleUpdateCliente}
      onDeleteCliente={handleDeleteCliente}
      onUploadClienteDocumento={handleUploadClienteDocumento}
      onDeleteClienteDocumento={handleDeleteClienteDocumento}
      onDownloadClienteDocumento={handleDownloadClienteDocumento}
      onAbrirObra={abrirObra}
      onAbrirProposta={abrirProposta}
      onAddProposta={handleAddProposta}
    />
  );
}
