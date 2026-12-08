import { memo, useState } from 'react';
import {
  Cliente,
  Projeto,
  EdicaoObra,
  Dependencia,
  EdicaoEtapa,
  MudancasCronograma,
  ItemOrcamento,
  AlteracaoOrcamento,
  EtapaCronograma,
  EtapaOrcamentoVinculo,
  Funcionario,
  MedicaoObra,
  NovaMedicao,
  Documento,
  Fornecedor,
  Acesso,
  ProjetoEquipeMembro,
  InsumoProjeto,
  InsumoCatalogo,
  AjustePreco,
  DocumentoCategoria,
  CorCategoriaDocumento,
  EscopoDocumento,
} from '../types';
import type { Role } from '../lib/database.types';
import type { NovaVersaoInput } from '../services/documentosRegras';
import { canAccessConsoleTab, podeGerenciarObra, podeMedirObra } from '../constants/tabAccess';
import { MENU_OBRA, SECAO_LABELS } from '../constants/menu';
import { useNavegacao } from '../contexts/NavegacaoContext';
import DocumentosPanel from './DocumentosPanel';
import { useFeedback } from './FeedbackContext';
import ConsoleHeader from './projeto-console/ConsoleHeader';
import AbaGeral from './projeto-console/AbaGeral';
import AbaOrcamento from './projeto-console/AbaOrcamento';
import AbaCronograma from './projeto-console/AbaCronograma';
import AbaMedicoes from './projeto-console/AbaMedicoes';
import AbaFisicoFinanceiro from './projeto-console/AbaFisicoFinanceiro';
import AbaCompras from './projeto-console/compras/AbaCompras';
import AbaDiario from './projeto-console/diario/AbaDiario';
import AbaEquipe from './projeto-console/AbaEquipe';
import ModalEditarObra from './projeto-console/ModalEditarObra';
import { useDadosDaObra } from './projeto-console/useDadosDaObra';
import { PaginaAba, Titulo, Typography } from './ui';

/**
 * O console da obra: cabeçalho, seis sub-abas e os diálogos de cada uma.
 *
 * Este arquivo era uma função de ~2.400 linhas com 40 `useState` e 22 `useMemo`
 * (§3.2 da auditoria). Hoje ele só orquestra: o recorte dos dados por obra vive
 * em `useDadosDaObra`, cada sub-aba é um componente em `projeto-console/`, e
 * **cada formulário de diálogo é um componente com estado próprio**, montado
 * apenas enquanto o diálogo está aberto. É essa última parte que resolve o §3.6
 * de forma estrutural: não há mais estado de formulário para vazar entre duas
 * aberturas, então nenhum ponto de abertura futuro pode esquecer de limpá-lo.
 */
interface ProjetoConsoleProps {
  projeto: Projeto;
  clientes: Cliente[];
  funcionarios: Funcionario[];
  fornecedores: Fornecedor[];
  orcamentos: ItemOrcamento[];
  alteracoesOrcamento: AlteracaoOrcamento[];
  insumosProjeto: InsumoProjeto[];
  catalogo: InsumoCatalogo[];
  cronogramas: EtapaCronograma[];
  vinculos: EtapaOrcamentoVinculo[];
  dependencias: Dependencia[];
  medicoes: MedicaoObra[];
  documentos: Documento[];
  loadingDocumentos: boolean;
  documentoCategorias: DocumentoCategoria[];
  projetoEquipe: ProjetoEquipeMembro[];
  perfisCampo: Acesso[];
  role?: Role;
  onClose: () => void;
  // As escritas devolvem se chegaram ao banco — nenhum toast de sucesso é
  // disparado antes disso (RLS pode recusar sem gerar erro; ver projetosService).
  onUpdateProjeto: (id: string, patch: EdicaoObra) => Promise<boolean>;
  onUpdateProjetoSituacao: (projId: string, situacao: Projeto['situacao']) => Promise<boolean>;
  onAddEtapa: (etapa: EtapaCronograma) => Promise<boolean>;
  onUpdateEtapa: (id: string, patch: EdicaoEtapa) => Promise<boolean>;
  onAplicarCronograma: (mudancas: MudancasCronograma) => Promise<boolean>;
  onSalvarBaseline: () => Promise<boolean>;
  onRemoveEtapa: (id: string) => Promise<boolean>;
  onAddOrcamentoItem: (item: ItemOrcamento) => Promise<ItemOrcamento | null>;
  onAjustarPrecoInsumo: (id: string, ajuste: AjustePreco) => Promise<InsumoProjeto | null>;
  onAjustarQuantidadeInsumo: (id: string, quantidade: number) => Promise<InsumoProjeto | null>;
  onRessincronizarBaseInsumo: (id: string, novaBase: number) => Promise<InsumoProjeto | null>;
  onRemoveInsumoProjeto: (id: string) => Promise<boolean>;
  onAddVinculo: (vinculo: EtapaOrcamentoVinculo) => Promise<boolean>;
  onRemoveVinculo: (id: string) => void;
  onAddMedicao: (med: NovaMedicao, fotos: File[]) => Promise<MedicaoObra | null>;
  onAprovarMedicao: (medicaoId: string, permitirOverrun?: boolean) => Promise<'ok' | 'overrun' | 'error'>;
  onRejeitarMedicao: (medicaoId: string, motivo: string) => Promise<boolean>;
  /** URL temporária da foto do boletim — o bucket de medição é privado. */
  onFotoUrlMedicao: (storagePath: string) => Promise<string | null>;
  // Documentos da obra: o painel é o mesmo da aba Documentos, só que preso a
  // este projeto (escopo 'obra').
  onAddDocumento: (doc: Pick<Documento, 'nome' | 'tipo' | 'projetoId'>, entrada: NovaVersaoInput) => Promise<boolean>;
  onAddVersionDocumento: (documentoId: string, entrada: NovaVersaoInput) => Promise<boolean>;
  onUpdateDocumento: (id: string, patch: { nome?: string; tipo?: string }) => Promise<boolean>;
  onDeleteDocumento: (id: string) => Promise<boolean>;
  onDownloadDocumento: (doc: Documento, storagePath?: string) => void;
  onPreviewUrlDocumento: (storagePath: string) => Promise<string | null>;
  onAddCategoriaDocumento: (nome: string, cor: CorCategoriaDocumento, escopo: EscopoDocumento) => void;
  onUpdateCategoriaDocumento: (id: string, patch: { nome?: string; cor?: CorCategoriaDocumento }) => void;
  onDeleteCategoriaDocumento: (id: string) => Promise<boolean>;
  onAddMembroEquipe: (projetoId: string, profileId: string, papel: string) => Promise<boolean>;
  onRemoveMembroEquipe: (id: string) => void;
}

type AbaDoConsole = 'geral' | 'orcamento' | 'cronograma' | 'medicoes' | 'diario' | 'fisicoFinanceiro' | 'compras' | 'documentos' | 'equipe';

function ProjetoConsole({
  projeto,
  clientes,
  funcionarios,
  fornecedores,
  orcamentos,
  alteracoesOrcamento,
  insumosProjeto,
  catalogo,
  cronogramas,
  vinculos,
  dependencias,
  medicoes,
  documentos,
  loadingDocumentos,
  documentoCategorias,
  projetoEquipe,
  perfisCampo,
  role,
  onClose,
  onUpdateProjeto,
  onUpdateProjetoSituacao,
  onAddEtapa,
  onUpdateEtapa,
  onAplicarCronograma,
  onSalvarBaseline,
  onRemoveEtapa,
  onAddOrcamentoItem,
  onAjustarPrecoInsumo,
  onAjustarQuantidadeInsumo,
  onRessincronizarBaseInsumo,
  onRemoveInsumoProjeto,
  onAddVinculo,
  onRemoveVinculo,
  onAddMedicao,
  onAprovarMedicao,
  onRejeitarMedicao,
  onFotoUrlMedicao,
  onAddDocumento,
  onAddVersionDocumento,
  onUpdateDocumento,
  onDeleteDocumento,
  onDownloadDocumento,
  onPreviewUrlDocumento,
  onAddCategoriaDocumento,
  onUpdateCategoriaDocumento,
  onDeleteCategoriaDocumento,
  onAddMembroEquipe,
  onRemoveMembroEquipe,
}: ProjetoConsoleProps) {
  const { toast, confirm } = useFeedback();

  /**
   * Quem pode escrever nos dados da obra. Antes o console só se defendia de
   * `campo`; `financeiro`, que tem apenas SELECT em projetos/itens_orcamento,
   * enxergava todos os botões de escrita — e o write falhava sem erro.
   */
  const podeGerenciar = podeGerenciarObra(role);
  const podeMedir = podeMedirObra(role);
  const medicaoBloqueada = projeto.situacao === 'Pausado' || projeto.situacao === 'Finalizado';

  const dados = useDadosDaObra({
    projeto,
    clientes,
    funcionarios,
    orcamentos,
    alteracoesOrcamento,
    insumosProjeto,
    cronogramas,
    vinculos,
    dependencias,
    medicoes,
    documentos,
    projetoEquipe,
    perfisCampo,
  });

  /**
   * A seção aberta mora na ROTA, não aqui.
   *
   * Era um `useState` local, e o preço eram três coisas que ninguém associava à
   * causa: o cronograma de uma obra não tinha endereço para mandar a alguém,
   * recarregar a página largava o usuário em "Geral", e o botão voltar do
   * browser saía da obra inteira em vez de desfazer a última troca de seção.
   *
   * A guarda de papel que vivia aqui num `useEffect` (`if
   * (!canAccessConsoleTab(role, aba)) setAba('geral')`) saiu junto: ela agora é
   * uma só, em `rotaDeEntrada`, e cobre também a porta que este efeito nunca
   * cobriu — o link colado, que chega antes de qualquer render deste componente.
   */
  const { secaoObra, setSecaoObra } = useNavegacao();
  const aba = (secaoObra ?? 'geral') as AbaDoConsole;
  const [editandoObra, setEditandoObra] = useState(false);

  const mudarSituacao = (situacao: Projeto['situacao']) => {
    const aplicar = async () => {
      const ok = await onUpdateProjetoSituacao(projeto.id, situacao);
      if (!ok) return;
      toast.success('Situação do projeto alterada', `Obra agora está em status "${situacao}".`);
    };

    // "Finalizado" com avanço físico incompleto normalmente é erro de operação
    // (esqueceram de medir a última etapa) — soft-block com confirmação em vez
    // de bloquear de vez, já que administrativamente pode haver motivo real
    // para encerrar antes de 100% (obra abortada, rescisão, etc.).
    if (situacao === 'Finalizado' && dados.progressoFisico < 100) {
      confirm({
        title: 'Avanço físico incompleto',
        message: `Esta obra está com ${dados.progressoFisico}% de avanço físico medido. Marcar como "Finalizado" mesmo assim?`,
        tone: 'normal',
        confirmLabel: 'Finalizar mesmo assim',
        onConfirm: aplicar,
      });
      return;
    }
    aplicar();
  };

  return (
    <PaginaAba
      largura="cheia"
      fluxo="livre"
      id="projeto-console-container"
      /* Era `lg:h-[calc(100vh-120px)]` com o workspace rolando por dentro. Um
         orçamento de 200 itens vivia numa janela de ~600 px enquanto a página
         atrás dele ficava parada. Agora o console rola inteiro, e quem fica
         parado é a barra de sub-abas. */
      className="flex flex-col space-y-4"
    >
      <ConsoleHeader
        projeto={projeto}
        nomeCliente={dados.cliente?.nome}
        podeGerenciar={podeGerenciar}
        onVoltar={onClose}
        onEditarObra={() => setEditandoObra(true)}
        onMudarSituacao={mudarSituacao}
      />

      {/* Internal Workspace Menu Bar — cada papel vê só o que a RLS permite.

          `lg:hidden` desde que as seções subiram para a sidebar: acima de `lg`
          quem navega a obra é o menu lateral, e manter as duas visíveis seria a
          mesma navegação escrita duas vezes na mesma tela. Abaixo de `lg` a
          sidebar é gaveta sobreposta, e esta barra passa a ser a ÚNICA navegação
          da obra — que é exatamente o caso do campo, no celular, dentro do
          canteiro. As duas concordam porque leem a mesma rota.

          `sticky` com fundo OPACO: o scroller é o `#tab-viewport`, e sem o
          mesmo cinza do `AppShell` por trás o conteúdo do orçamento passaria
          por baixo dos rótulos ao rolar. O hex é o de `AppShell.tsx`. */}
      <div
        id="console-subnavigation"
        className="lg:hidden sticky top-0 z-20 bg-slate-50 border-b border-slate-200/80 pb-px pt-1 flex gap-6 overflow-x-auto select-none px-2"
      >
        {MENU_OBRA.filter((s) => canAccessConsoleTab(role, s.aba)).map((s) => (
          <button
            key={s.aba}
            id={`console-tab-${s.aba}`}
            onClick={() => setSecaoObra(s.aba)}
            aria-current={aba === s.aba ? 'page' : undefined}
            className={`pb-2 text-sm font-semibold transition shrink-0 cursor-pointer relative ${
              aba === s.aba
                ? 'text-blue-600 font-semibold border-b-2 border-blue-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {SECAO_LABELS[s.aba]}
          </button>
        ))}
      </div>

      {/* Internal Tab Content — o card branco que embrulhava as seis sub-abas
          morreu: ele era a quarta moldura da tela (shell → console → workspace
          → tabela) e não agrupava nada que o menu acima já não agrupasse. */}
      <div id="console-workspace">
        {aba === 'geral' && (
          <AbaGeral
            projeto={projeto}
            responsavelFuncionario={dados.responsavelFuncionario}
            progressoFisico={dados.progressoFisico}
            avancoFisico={dados.avancoFisico}
            saldoDisponivel={dados.saldoDisponivel}
            etapas={dados.etapas}
            medicoes={dados.medicoes}
          />
        )}

        {aba === 'orcamento' && (
          <AbaOrcamento
            projetoId={projeto.id}
            propostaId={projeto.propostaId}
            dados={dados}
            fornecedores={fornecedores}
            catalogo={catalogo}
            podeGerenciar={podeGerenciar}
            onAddOrcamentoItem={onAddOrcamentoItem}
            onAjustarPrecoInsumo={onAjustarPrecoInsumo}
            onAjustarQuantidadeInsumo={onAjustarQuantidadeInsumo}
            onRessincronizarBaseInsumo={onRessincronizarBaseInsumo}
            onRemoveInsumoProjeto={onRemoveInsumoProjeto}
            onAddVinculo={onAddVinculo}
            onRemoveVinculo={onRemoveVinculo}
          />
        )}

        {aba === 'cronograma' && (
          <AbaCronograma
            projeto={projeto}
            dados={dados}
            funcionarios={funcionarios}
            podeGerenciar={podeGerenciar}
            podeMedir={podeMedir}
            medicaoBloqueada={medicaoBloqueada}
            onAddEtapa={onAddEtapa}
            onUpdateEtapa={onUpdateEtapa}
            onAplicarCronograma={onAplicarCronograma}
            onSalvarBaseline={onSalvarBaseline}
            onRemoveEtapa={onRemoveEtapa}
            onAddVinculo={onAddVinculo}
            onRemoveVinculo={onRemoveVinculo}
            onAddMedicao={onAddMedicao}
            onUpdateProjetoSituacao={onUpdateProjetoSituacao}
          />
        )}

        {aba === 'medicoes' && (
          <AbaMedicoes
            projeto={projeto}
            dados={dados}
            podeMedir={podeMedir}
            // Quem gerencia a obra é quem aprova o boletim (o guard real está no banco).
            podeAprovar={podeGerenciar}
            medicaoBloqueada={medicaoBloqueada}
            onAddMedicao={onAddMedicao}
            onUpdateProjetoSituacao={onUpdateProjetoSituacao}
            onAprovarMedicao={onAprovarMedicao}
            onRejeitarMedicao={onRejeitarMedicao}
            onFotoUrl={onFotoUrlMedicao}
          />
        )}

        {aba === 'diario' && <AbaDiario projeto={projeto} etapas={dados.etapas} role={role}
          cliente={clientes.find((c) => c.id === projeto.clienteId)?.nome} responsavel={dados.responsavelFuncionario?.nome} />}
        {aba === 'fisicoFinanceiro' && <AbaFisicoFinanceiro projeto={projeto} dados={dados} role={role} />}
        {aba === 'compras' && <AbaCompras projeto={projeto} fornecedores={fornecedores} role={role} />}

        {/* Documentos é um pass-through para o painel compartilhado com a aba
            Documentos — não tem lógica própria que justifique um componente. */}
        {aba === 'documentos' && (
          <div id="tab-pane-documentos" className="space-y-4 text-left">
            <div>
              <Titulo papel="item" como="h3">
                Documentos Desta Obra
              </Titulo>
              <Typography type="body-sm" color="muted">
                Plantas, ARTs, licenças e contrato deste canteiro — com versionamento. O que é da
                construtora fica na aba Documentos.
              </Typography>
            </div>

            <DocumentosPanel
              escopo="obra"
              projetoId={projeto.id}
              variante="embedded"
              documentos={documentos}
              loading={loadingDocumentos}
              categorias={documentoCategorias}
              onAddDocumento={onAddDocumento}
              onAddVersion={onAddVersionDocumento}
              onUpdateDocumento={onUpdateDocumento}
              onDeleteDocumento={onDeleteDocumento}
              onDownloadDocumento={onDownloadDocumento}
              onPreviewUrl={onPreviewUrlDocumento}
              onAddCategoria={onAddCategoriaDocumento}
              onUpdateCategoria={onUpdateCategoriaDocumento}
              onDeleteCategoria={onDeleteCategoriaDocumento}
            />
          </div>
        )}

        {aba === 'equipe' && (
          <AbaEquipe
            projetoId={projeto.id}
            dados={dados}
            perfisCampo={perfisCampo}
            onAddMembro={onAddMembroEquipe}
            onRemoveMembro={onRemoveMembroEquipe}
          />
        )}
      </div>

      <ModalEditarObra
        aberto={editandoObra}
        onFechar={() => setEditandoObra(false)}
        projeto={projeto}
        clientes={clientes}
        funcionarios={funcionarios}
        onSalvar={onUpdateProjeto}
      />
    </PaginaAba>
  );
}

/**
 * `memo` porque o conector acima é assinante de contexto: ele re-renderiza a
 * cada mudança de navegação (abrir a gaveta do menu, selecionar uma obra) mesmo
 * quando nenhuma prop desta tela mudou. Só vale porque os handlers vêm de
 * `useCallback` nos hooks de domínio — com uma prop instável o `memo` seria
 * custo de leitura com ganho zero, que é o que a auditoria previa no item 30.
 */
export default memo(ProjetoConsole);
