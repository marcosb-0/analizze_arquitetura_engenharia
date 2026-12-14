import { lazy, useCallback, useMemo } from 'react';
import { useAcoes } from '../../contexts/AcoesContext';
import { useNavegacao } from '../../contexts/NavegacaoContext';
import {
  useCatalogoDados,
  useClientesDados,
  useEmpresaConfigDados,
  useFornecedoresDados,
  useModelosTextoDados,
  useContratosDados,
  useFuncionariosDados,
  useProjetosDados,
  usePropostasDados,
} from '../../contexts/DadosContext';

const PropostasTab = lazy(() => import('../PropostasTab'));

export default function PropostasConectado() {
  const {
    todasPropostas: propostas,
    vincularAditivo,
    itensProposta,
    gruposProposta,
    secoesProposta,
    loading,
    falhou,
    carregandoDetalhe,
    carregarDetalheProposta,
    handleAddProposta,
    handleUpdateProposta,
    handleDuplicarProposta,
    handleUpdateBdiVisivelPdf,
    handleUpdateApresentacao,
    handleGerarLinkAceite,
    sincronizarRespostaDoCliente,
    handleUpdateStatusProposta,
    handleUpdateBdi,
    handleUpdateModalidade,
    handleAddRevision,
    handleDeleteProposta,
    handleAddItemProposta,
    handleCarregarComposicao,
    handleCarregarFolhasCatalogo,
    handleCopiarComposicaoDoCatalogo,
    handleAjustarComponente,
    handleAddComponente,
    handleRemoverComponente,
    handleSalvarNoCatalogo,
    handleAjustarItemProposta,
    handleAjustarQuantidadeItemProposta,
    handleRemoveItemProposta,
    handleAddSecao,
    handleInserirModeloNaProposta,
    handleUpdateSecao,
    handleRemoveSecao,
    handleReordenarSecao,
    handleCriarGrupo,
    handleRenomearGrupo,
    handleCronogramaGrupo,
    handleExcluirGrupo,
    handleMoverItemParaGrupo,
    handleReordenarItem,
    handleReordenarGrupo,
    handleAtualizarPrecos,
  } = usePropostasDados();
  const {
    modelos,
  } = useModelosTextoDados();
  const {
    contratos, clausulas, carregandoDetalhe: carregandoContrato, carregarClausulas, handleUpdateContrato,
    handleUpdateStatusContrato, marcarCancelado, handleDeleteContrato, handleAddClausula, handleInserirModeloNoContrato,
    handleUpdateClausula, handleRemoveClausula, handleReordenarClausula,
  } = useContratosDados();
  const { clientes } = useClientesDados();
  const { funcionarios } = useFuncionariosDados();
  const { projetos } = useProjetosDados();
  const { catalogo, aplicarFiltro } = useCatalogoDados();
  const { fornecedores } = useFornecedoresDados();
  const { empresa } = useEmpresaConfigDados();
  const { converterPropostaEmObra, gerarContratoDaProposta } = useAcoes();
  const { navigateTab, propostaAberta, setPropostaAberta } = useNavegacao();

  const mudarStatusDaProposta = useCallback<typeof handleUpdateStatusProposta>(async (id, status, motivo) => {
    const ok = await handleUpdateStatusProposta(id, status, motivo);
    if (ok && status === 'Cancelada') marcarCancelado(id);
    return ok;
  }, [handleUpdateStatusProposta, marcarCancelado]);
  const abrirContratos = useCallback(() => navigateTab('contratos', null), [navigateTab]);

  /**
   * Abrir uma proposta e voltar para a carteira são NAVEGAÇÃO, e por isso moram
   * na rota (`/propostas/<id>`) e não num `useState` da aba: o detalhe deixou de
   * dividir a tela com a lista e passou a substituí-la, então ele é um lugar —
   * com endereço para mandar a um colega, sobrevivendo ao recarregamento, e com
   * o botão voltar do browser desfazendo a abertura em vez de sair da aba.
   */
  const voltarParaCarteira = useCallback(() => setPropostaAberta(null), [setPropostaAberta]);

  /**
   * A mesma volta, mas para o endereço que aponta para uma proposta que não
   * existe mais — link antigo, proposta excluída em outra sessão, linha fora do
   * alcance do papel pela RLS. Ela CORRIGE o endereço em vez de empilhar uma
   * navegação: empilhando, o botão voltar devolveria o usuário ao link
   * quebrado, que cairia na carteira de novo, e voltar deixaria de funcionar.
   */
  const corrigirEnderecoQuebrado = useCallback(
    () => setPropostaAberta(null, true),
    [setPropostaAberta]
  );

  const abrirObra = useCallback(
    (projetoId: string) => navigateTab('projetos', projetoId),
    [navigateTab]
  );

  /**
   * Os oito handlers do descritivo viajam agrupados porque atravessam três
   * componentes até o painel. O `useMemo` não é enfeite: `PropostasTab` é
   * `memo`, e um literal de objeto aqui teria identidade nova a cada render —
   * a aba inteira repintaria a cada tecla digitada em qualquer campo.
   */
  const descritivo = useMemo(
    () => ({
      onAdd: handleAddSecao,
      onInserirModelo: handleInserirModeloNaProposta,
      onUpdate: handleUpdateSecao,
      onRemove: handleRemoveSecao,
      onReordenar: handleReordenarSecao,
    }),
    [handleAddSecao, handleInserirModeloNaProposta, handleUpdateSecao, handleRemoveSecao,
     handleReordenarSecao]
  );

  /**
   * Mesma tese do `descritivo` logo acima: os seis handlers da composição
   * atravessam três componentes até o painel, e um literal de objeto aqui teria
   * identidade nova a cada render — `PropostasTab` é `memo`, e a aba inteira
   * repintaria a cada tecla digitada em qualquer campo.
   */
  const composicao = useMemo(
    () => ({
      onCarregar: handleCarregarComposicao,
      onCarregarFolhas: handleCarregarFolhasCatalogo,
      onCopiarDoCatalogo: handleCopiarComposicaoDoCatalogo,
      onAjustarComponente: handleAjustarComponente,
      onAddComponente: handleAddComponente,
      onRemoverComponente: handleRemoverComponente,
      onSalvarNoCatalogo: handleSalvarNoCatalogo,
      onAtualizarPrecos: handleAtualizarPrecos,
    }),
    [handleCarregarComposicao, handleCarregarFolhasCatalogo, handleCopiarComposicaoDoCatalogo,
     handleAjustarComponente, handleAddComponente, handleRemoverComponente,
     handleSalvarNoCatalogo, handleAtualizarPrecos]
  );

  const grupos = useMemo(
    () => ({
      onCriar: handleCriarGrupo,
      onRenomear: handleRenomearGrupo,
      onExcluir: handleExcluirGrupo,
      onMoverItem: handleMoverItemParaGrupo,
      onReordenar: handleReordenarItem,
      onReordenarGrupo: handleReordenarGrupo,
      onCronograma: handleCronogramaGrupo,
    }),
    [handleCriarGrupo, handleRenomearGrupo, handleExcluirGrupo, handleMoverItemParaGrupo, handleReordenarItem, handleReordenarGrupo, handleCronogramaGrupo]
  );

  const clausulasProps = useMemo(
    () => ({
      onAdd: handleAddClausula,
      onInserirModelo: handleInserirModeloNoContrato,
      onUpdate: handleUpdateClausula,
      onRemove: handleRemoveClausula,
      onReordenar: handleReordenarClausula,
    }),
    [handleAddClausula, handleInserirModeloNoContrato, handleUpdateClausula, handleRemoveClausula, handleReordenarClausula]
  );
  const acoesContrato = useMemo(
    () => ({
      clausulas,
      carregandoDetalhe: carregandoContrato,
      carregarClausulas,
      onUpdateContrato: handleUpdateContrato,
      onMudarStatus: handleUpdateStatusContrato,
      onDeleteContrato: handleDeleteContrato,
      clausulasProps,
    }),
    [clausulas, carregandoContrato, carregarClausulas, handleUpdateContrato, handleUpdateStatusContrato, handleDeleteContrato, clausulasProps]
  );


  return (
    <PropostasTab
      acoesContrato={acoesContrato}
      propostas={propostas}
      itensProposta={itensProposta}
      gruposProposta={gruposProposta}
      secoesProposta={secoesProposta}
      modelos={modelos}
      contratos={contratos}
      loading={loading}
      falhou={falhou}
      propostaAbertaId={propostaAberta}
      onAbrirProposta={setPropostaAberta}
      onVoltarParaCarteira={voltarParaCarteira}
      onEnderecoQuebrado={corrigirEnderecoQuebrado}
      carregandoDetalhe={carregandoDetalhe}
      carregarDetalheProposta={carregarDetalheProposta}
      clientes={clientes}
      funcionarios={funcionarios}
      projetos={projetos}
      catalogo={catalogo}
      fornecedores={fornecedores}
      empresa={empresa}
      aplicarFiltroCatalogo={aplicarFiltro}
      composicao={composicao}
      grupos={grupos}
      onAddProposta={handleAddProposta}
      onUpdateProposta={handleUpdateProposta}
      onDuplicarProposta={handleDuplicarProposta}
      onUpdateStatus={mudarStatusDaProposta}
      onAbrirObra={abrirObra}
      onUpdateBdi={handleUpdateBdi}
      onUpdateModalidade={handleUpdateModalidade}
      onUpdateBdiVisivelPdf={handleUpdateBdiVisivelPdf}
      onUpdateApresentacao={handleUpdateApresentacao}
      onGerarLinkAceite={handleGerarLinkAceite}
      onRespostaDoCliente={sincronizarRespostaDoCliente}
      onAddRevision={handleAddRevision}
      onConvertToProject={converterPropostaEmObra}
      onDeleteProposta={handleDeleteProposta}
      onAddItemProposta={handleAddItemProposta}
      onAjustarItemProposta={handleAjustarItemProposta}
      onAjustarQuantidadeItemProposta={handleAjustarQuantidadeItemProposta}
      onRemoveItemProposta={handleRemoveItemProposta}
      descritivo={descritivo}
      onGerarContrato={gerarContratoDaProposta}
      onAbrirContratos={abrirContratos}
      onVincularAditivo={vincularAditivo}
    />
  );
}
