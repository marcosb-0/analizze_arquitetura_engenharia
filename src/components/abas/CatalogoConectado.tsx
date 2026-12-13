import { lazy } from 'react';
import { useAcoes } from '../../contexts/AcoesContext';
import {
  useCatalogoDados,
  useFornecedoresDados,
  useEmpresaConfigDados,
  useProjetosDados,
} from '../../contexts/DadosContext';
import { EMPRESA_FALLBACK } from '../../constants/empresa';

const CatalogoTab = lazy(() => import('../CatalogoTab'));

export default function CatalogoConectado() {
  const {
    catalogo,
    total,
    versaoDados,
    loading,
    filtro,
    paginas,
    aplicarFiltro,
    carregarDetalhe,
    handleAddCatalogoItem,
    handleUpdateCatalogoItem,
    handleSetAtivoCatalogoItem,
    carregarUsos,
    handleExcluirCatalogoItem,
    handleAddCotacao,
    handleDesativarCotacao,
    handleAdotarPrecoCotacao,
    handleAddComponente,
    handleUpdateComponente,
    handleRemoverComponente,
    buscarCandidatosComponente,
    procurarParecidos,
    criarInsumo,
    carregarComposicao,
    carregarResumo,
    listarDoGrupo,
  } = useCatalogoDados();
  const { projetos } = useProjetosDados();
  const { fornecedores } = useFornecedoresDados();
  const { empresa } = useEmpresaConfigDados();
  const { adicionarInsumo, adicionarItemOrcamento } = useAcoes();

  return (
    <CatalogoTab
      catalogo={catalogo}
      total={total}
      versaoDados={versaoDados}
      loading={loading}
      filtro={filtro}
      paginas={paginas}
      projetos={projetos}
      fornecedores={fornecedores}
      aplicarFiltro={aplicarFiltro}
      carregarDetalhe={carregarDetalhe}
      onAddCatalogoItem={handleAddCatalogoItem}
      onUpdateCatalogoItem={handleUpdateCatalogoItem}
      onSetAtivoCatalogoItem={handleSetAtivoCatalogoItem}
      carregarUsosInsumo={carregarUsos}
      onExcluirCatalogoItem={handleExcluirCatalogoItem}
      onAddOrcamentoItem={adicionarItemOrcamento}
      onAddInsumoProjeto={adicionarInsumo}
      onAddCotacao={handleAddCotacao}
      onDesativarCotacao={handleDesativarCotacao}
      onAdotarPrecoCotacao={handleAdotarPrecoCotacao}
      onAddComponente={handleAddComponente}
      onUpdateComponente={handleUpdateComponente}
      onRemoverComponente={handleRemoverComponente}
      buscarCandidatosComponente={buscarCandidatosComponente}
      procurarParecidos={procurarParecidos}
      onCriarInsumo={criarInsumo}
      carregarComposicao={carregarComposicao}
      carregarResumo={carregarResumo}
      listarDoGrupo={listarDoGrupo}
      // Fallback de 8 h enquanto a configuração não chegou do servidor: a
      // conversão coeficiente ⇄ produtividade é de tela, e uma jornada
      // provisória é melhor que um campo travado esperando o fetch.
      jornadaDiaria={empresa?.jornadaDiariaHoras ?? EMPRESA_FALLBACK.jornadaDiariaHoras}
    />
  );
}
