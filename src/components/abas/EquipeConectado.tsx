import { lazy, useCallback, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Abas, type AbaDef } from '../ui';
import { useAlocacoes } from '../../hooks/useAlocacoes';
import {
  useCargaEquipeDados,
  useCentrosCustoDados,
  useEmpresaConfigDados,
  useFuncionarioDocumentosDados,
  useFuncionariosDados,
  useProjetosDados,
} from '../../contexts/DadosContext';

const EquipeTab = lazy(() => import('../EquipeTab'));
const CustoMaoDeObra = lazy(() => import('../equipe/CustoMaoDeObra'));
const PresencaEquipe = lazy(() => import('../equipe/presenca/PresencaEquipe'));
const FeriasEquipe = lazy(() => import('../equipe/FeriasEquipe'));
const ChamadaCampo = lazy(() => import('../equipe/presenca/ChamadaCampo'));
const AlocacaoEquipe = lazy(() => import('../equipe/alocacao/AlocacaoEquipe'));

const VISOES = ['pessoas', 'alocacao', 'presenca', 'ferias', 'custos'] as const;
type Visao = (typeof VISOES)[number];

const ABAS: AbaDef<Visao>[] = [
  { id: 'pessoas', rotulo: 'Pessoas' },
  { id: 'alocacao', rotulo: 'Alocação' },
  { id: 'presenca', rotulo: 'Presença' },
  { id: 'ferias', rotulo: 'Férias' },
  { id: 'custos', rotulo: 'Custos' },
];

/** `?secao=custos` abre a visão do custo da mão de obra; sem valor válido, Pessoas. */
function visaoDaUrl(): Visao {
  const secao = new URLSearchParams(window.location.search).get('secao');
  return VISOES.find((v) => v === secao) ?? 'pessoas';
}

/**
 * Para o `campo`, Equipe É a chamada e nada mais: ele não lê `funcionarios`
 * (salário, CPF, conta) e a lista dele vem de `fn_funcionarios_chamada`. Sair
 * antes dos hooks de domínio é o que mantém a aba sem pedir dado nenhum que a
 * RLS devolveria vazio — `DADOS_EQUIPE_CAMPO` em `constants/abas.ts` é a outra
 * metade disso.
 */
export default function EquipeConectado() {
  const { role } = useAuth();
  if (role === 'campo') return <ChamadaCampo />;
  return <EquipeEscritorio />;
}

function EquipeEscritorio() {
  const {
    funcionarios,
    loading,
    handleAddFuncionario,
    handleUpdateFuncionario,
    handleUpdateStatusFuncionario,
    handleUpdateSalarioFuncionario,
  } = useFuncionariosDados();
  const { projetos } = useProjetosDados();
  const { centrosCusto } = useCentrosCustoDados();
  /**
   * As frentes ABERTAS de todas as obras, e não o cronograma inteiro (§4.2, item
   * 23): a tela já descartava as concluídas em memória, e `useCronograma` agora
   * carrega só a obra aberta no console.
   */
  const { etapasAtivas } = useCargaEquipeDados();
  const {
    funcionarioDocumentos,
    handleUploadFuncionarioDocumento,
    handleUpdateValidadeDocumento,
    handleDeleteFuncionarioDocumento,
    handleDownloadFuncionarioDocumento,
  } = useFuncionarioDocumentosDados();
  /**
   * Os encargos e a jornada padrão da empresa. A ficha só sobrescreve o que
   * for diferente, então sem isto não há custo/hora para mostrar. A edição
   * mora em Configurações › Mão de obra (07/dez/2026).
   */
  const { empresa, rubricas } = useEmpresaConfigDados();
  const { role } = useAuth();
  const alocacoes = useAlocacoes();

  const [visao, setVisao] = useState<Visao>(visaoDaUrl);
  /** A ficha que a visão de custo mandou abrir ao clicar num nome. */
  const [fichaInicial, setFichaInicial] = useState<string | null>(null);
  const mudarVisao = useCallback((proxima: Visao) => {
    setVisao(proxima);
    const url = new URL(window.location.href);
    if (proxima !== 'pessoas') url.searchParams.set('secao', proxima);
    else url.searchParams.delete('secao');
    window.history.replaceState(window.history.state, '', url);
    // A troca é instantânea; sem voltar ao topo, a outra visão abria no meio.
    document.getElementById('tab-viewport')?.scrollTo({ top: 0 });
  }, []);
  const verCustos = useCallback(() => mudarVisao('custos'), [mudarVisao]);
  const abrirFicha = useCallback((id: string) => { setFichaInicial(id); mudarVisao('pessoas'); }, [mudarVisao]);
  const seletor = <Abas abas={ABAS} ativa={visao} onTrocar={mudarVisao} rotulo="Áreas da equipe" prefixo="equipe" />;

  if (visao === 'presenca') {
    return (
      <PresencaEquipe
        seletor={seletor}
        funcionarios={funcionarios}
        // Mesma fronteira de `gestao_all_presencas`; `financeiro` só lê.
        editavel={role === 'admin' || role === 'gestao'}
      />
    );
  }

  if (visao === 'alocacao') {
    // financeiro lê as alocações (RLS) mas não escreve: a mesma fronteira de `funcionario_alocacoes`.
    return <AlocacaoEquipe seletor={seletor} funcionarios={funcionarios} projetos={projetos} editavel={role === 'admin' || role === 'gestao'} dados={alocacoes} />;
  }

  if (visao === 'ferias') {
    // Mesma fronteira de `escrita_ferias`; `financeiro` só lê.
    return <FeriasEquipe seletor={seletor} funcionarios={funcionarios} editavel={role === 'admin' || role === 'gestao'} />;
  }

  if (visao === 'custos') {
    return (
      <CustoMaoDeObra
        seletor={seletor}
        funcionarios={funcionarios}
        empresa={empresa}
        rubricas={rubricas}
        editavel={role === 'admin' || role === 'gestao'}
        onAbrirFicha={abrirFicha}
      />
    );
  }

  return (
    <EquipeTab
      seletorVisao={seletor}
      onVerCustos={verCustos}
      selecionadoInicial={fichaInicial}
      funcionarios={funcionarios}
      centrosCusto={centrosCusto}
      projetos={projetos}
      empresa={empresa}
      rubricas={rubricas}
      cronograma={etapasAtivas}
      loading={loading}
      funcionarioDocumentos={funcionarioDocumentos}
      alocacoes={alocacoes.alocacoes}
      onSalvarAlocacao={role === 'admin' || role === 'gestao' ? alocacoes.salvar : undefined}
      onAddFuncionario={handleAddFuncionario}
      onUpdateFuncionario={handleUpdateFuncionario}
      onUpdateStatusFuncionario={handleUpdateStatusFuncionario}
      onUpdateSalarioFuncionario={handleUpdateSalarioFuncionario}
      onUploadFuncionarioDocumento={handleUploadFuncionarioDocumento}
      onUpdateValidadeDocumento={handleUpdateValidadeDocumento}
      onDeleteFuncionarioDocumento={handleDeleteFuncionarioDocumento}
      onDownloadFuncionarioDocumento={handleDownloadFuncionarioDocumento}
    />
  );
}
