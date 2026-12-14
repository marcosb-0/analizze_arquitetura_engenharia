import { lazy, useCallback } from 'react';
import {
  useClienteDocumentosDados,
  useClientesDados,
  useProjetosDados,
  usePropostasDados,
} from '../../contexts/DadosContext';
import { useNavegacao } from '../../contexts/NavegacaoContext';

const ClientesTab = lazy(() => import('../ClientesTab'));

/** O que dizer no lugar de "nenhum" enquanto não se sabe se há algum. */
function aviso(carregando: boolean, falhou: boolean, oQue: string): string | undefined {
  if (carregando) return `Carregando ${oQue}…`;
  return falhou ? `Não foi possível carregar ${oQue}. Recarregue a página.` : undefined;
}

export default function ClientesConectado() {
  const { clientes, loading, falhou, handleAddCliente, handleUpdateCliente, handleDeleteCliente } = useClientesDados();
  const { projetos, loading: obrasCarregando, falhou: obrasFalhou } = useProjetosDados();
  const { propostas, loading: propostasCarregando, falhou: propostasFalhou, handleAddProposta } = usePropostasDados();
  // A aba é só de admin e gestão, que alcançam obras e propostas.
  const { navigateTab } = useNavegacao();
  // Estáveis para o `memo` da tela valer.
  const abrirObra = useCallback((id: string) => navigateTab('projetos', id), [navigateTab]);
  const abrirProposta = useCallback((id: string) => navigateTab('propostas', id), [navigateTab]);
  const {
    clienteDocumentos,
    loading: documentosCarregando,
    falhou: documentosFalhou,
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
      avisoObras={aviso(obrasCarregando, obrasFalhou, 'as obras')}
      avisoPropostas={aviso(propostasCarregando, propostasFalhou, 'as propostas')}
      avisoDocumentos={aviso(documentosCarregando, documentosFalhou, 'os documentos')}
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
