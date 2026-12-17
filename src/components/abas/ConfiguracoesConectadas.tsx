import { lazy, Suspense, useCallback, useState } from 'react';
import { BookOpen, Building2, Calculator, FolderTree, Percent, ShieldCheck } from 'lucide-react';
import { useEmpresaConfigDados, useModelosTextoDados } from '../../contexts/DadosContext';
import { useAuth } from '../../contexts/AuthContext';
import { rolesForTab } from '../../constants/tabAccess';
import RequireRole from '../RequireRole';
import Spinner from '../Spinner';
import { Abas, CabecalhoPagina, PaginaAba, PainelAba, type AbaDef } from '../ui';

const EmpresaIdentidade = lazy(() => import('../EmpresaIdentidade'));
const ParametrosMaoDeObra = lazy(() => import('../equipe/ParametrosMaoDeObra'));
const BdiPadrao = lazy(() => import('../configuracoes/BdiPadrao'));
const Estrutura = lazy(() => import('../configuracoes/Estrutura'));
const BibliotecaModelos = lazy(() => import('../configuracoes/BibliotecaModelos'));
const AcessosConectado = lazy(() => import('./AcessosConectado'));

type SecaoConfig = 'empresa' | 'custos' | 'preco' | 'estrutura' | 'modelos' | 'acessos';
const SECOES: SecaoConfig[] = ['empresa', 'custos', 'preco', 'estrutura', 'modelos', 'acessos'];

/** `?secao=custos` é o mesmo parâmetro que a seção teve aqui até 25/set, então favoritos antigos voltam a valer. */
function secaoDaUrl(): SecaoConfig {
  const secao = new URLSearchParams(window.location.search).get('secao') as SecaoConfig | null;
  return secao && SECOES.includes(secao) ? secao : 'empresa';
}

/**
 * Configurações centralizadas (plano-abertura-obra.md, Fase 5, 07/dez/2026):
 * timbre, parâmetros da mão de obra, BDI padrão, cadastros de estrutura, biblioteca de
 * modelos e acessos. Contas e centros de custo ficam no Financeiro, porque a
 * gestão não lê essas tabelas. Só a seção aberta monta: Empresa, Mão de obra e
 * Preço gravam o mesmo `empresa_config` inteiro, e um formulário montado com estado
 * velho sobrescreveria o que o outro acabou de salvar.
 */
export default function ConfiguracoesConectadas() {
  return (
    <RequireRole allow={rolesForTab('configuracoes')}>
      <Configuracoes />
    </RequireRole>
  );
}

function Configuracoes() {
  const { role } = useAuth();
  const {
    empresa, rubricas, gruposEncargo, loading,
    handleSaveEmpresa, handleUploadLogo, handleRemoverLogo,
    handleSaveRubricas, handleCriarRubrica, handleExcluirRubrica, handleCriarGrupoEncargo, handleExcluirGrupoEncargo,
  } = useEmpresaConfigDados();
  const { modelos, handleAddModelo, handleUpdateModelo, handleAposentarModelo } = useModelosTextoDados();

  const [secao, setSecao] = useState<SecaoConfig>(secaoDaUrl);
  const trocar = useCallback((proxima: SecaoConfig) => {
    setSecao(proxima);
    const url = new URL(window.location.href);
    if (proxima !== 'empresa') url.searchParams.set('secao', proxima);
    else url.searchParams.delete('secao');
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const abas: AbaDef<SecaoConfig>[] = [
    { id: 'empresa', rotulo: 'Empresa', icone: <Building2 size={14} /> },
    { id: 'custos', rotulo: 'Mão de obra', icone: <Calculator size={14} /> },
    { id: 'preco', rotulo: 'Preço', icone: <Percent size={14} /> },
    { id: 'estrutura', rotulo: 'Grupos de serviço', icone: <FolderTree size={14} /> },
    { id: 'modelos', rotulo: 'Modelos', icone: <BookOpen size={14} />, contagem: modelos.length },
    // Acessos é só do admin, como a policy de `profiles`.
    ...(role === 'admin' ? [{ id: 'acessos' as const, rotulo: 'Acessos', icone: <ShieldCheck size={14} /> }] : []),
  ];
  const ativa = abas.some((a) => a.id === secao) ? secao : 'empresa';
  const carregando = <div role="status" className="flex items-center gap-2 text-sm text-slate-500"><Spinner size={16} /> Carregando configurações…</div>;

  return (
    <PaginaAba largura="painel">
      <CabecalhoPagina titulo="Configurações" descricao="Dados da empresa, parâmetros de custo, BDI padrão, cadastros de apoio, modelos de texto e acessos." />
      <Abas abas={abas} ativa={ativa} onTrocar={trocar} rotulo="Seções das configurações" prefixo="config" />
      {/* Suspense próprio: sem ele a seção carregada sob demanda escondia a página toda, abas
          incluídas, e o indicador da aba media posição com a lista invisível e ficava para trás. */}
      <PainelAba prefixo="config" ativa={ativa}>
        <Suspense fallback={carregando}>
        {ativa === 'empresa' && (loading ? carregando : (
          <EmpresaIdentidade empresa={empresa} onSave={handleSaveEmpresa} onUploadLogo={handleUploadLogo} onRemoverLogo={handleRemoverLogo} />
        ))}
        {ativa === 'custos' && (loading ? carregando : (
          <ParametrosMaoDeObra
            empresa={empresa}
            rubricas={rubricas}
            // A aba já é só de admin e gestão, a mesma fronteira da RLS de `empresa_config`.
            editavel
            onSaveEmpresa={handleSaveEmpresa}
            onSaveRubricas={handleSaveRubricas}
            onCreate={handleCriarRubrica}
            onDelete={handleExcluirRubrica}
            grupos={gruposEncargo}
            onCriarGrupo={handleCriarGrupoEncargo}
            onExcluirGrupo={handleExcluirGrupoEncargo}
          />
        ))}
        {ativa === 'preco' && (loading ? carregando : <BdiPadrao empresa={empresa} onSave={handleSaveEmpresa} />)}
        {ativa === 'estrutura' && <Estrutura />}
        {ativa === 'modelos' && (
          <BibliotecaModelos modelos={modelos} onAddModelo={handleAddModelo} onUpdateModelo={handleUpdateModelo} onAposentarModelo={handleAposentarModelo} />
        )}
        {ativa === 'acessos' && <AcessosConectado embutido />}
        </Suspense>
      </PainelAba>
    </PaginaAba>
  );
}
