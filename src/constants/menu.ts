import {
  ArrowLeft,
  Briefcase,
  Calculator,
  CalendarRange,
  Database,
  FileSignature,
  FileText,
  FolderLock,
  FolderOpen,
  Gauge,
  TrendingUp,
  ShoppingCart,
  ClipboardList,
  HardHat,
  LayoutDashboard,
  ListChecks,
  Ruler,
  Settings,
  Truck,
  UserSquare2,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/**
 * A ORDEM do menu: que grupos existem, em que sequência, e com que ícone.
 *
 * Estava inline no corpo do `Sidebar`, reconstruído a cada render e misturando
 * dado (id, rótulo, ícone) com estado (contagens). Fora do componente, três
 * coisas passam a ser possíveis: um teste pode afirmar a ordem sem montar React,
 * o array deixa de ser lixo por render, e o menu vira algo que se lê sem abrir
 * 280 linhas de JSX.
 *
 * **O rótulo não mora aqui.** Ele vem de `TAB_LABELS` (`abas.ts`), que já era a
 * fonte declarada — a sidebar mantinha uma cópia com os ícones, e o comentário
 * daquele arquivo confessava a duplicação. Agora o ícone entra pela chave e o
 * rótulo continua num lugar só, de onde o breadcrumb também lê.
 *
 * O que este arquivo NÃO decide: quem pode ver o quê (`tabAccess.ts`), que dados
 * a aba pede (`DADOS_POR_ABA`), qual o endereço dela (`SLUG_POR_ABA`) e que
 * componente monta (`TabViewport`). São tabelas indexadas pelos mesmos ids, e
 * `menu.test.ts` é quem trava a concordância entre elas.
 */
export interface ItemDeMenu {
  /** A chave que atravessa todas as tabelas — `TAB_LABELS`, `TAB_ROLES`, `SLUG_POR_ABA`. */
  aba: string;
  icone: LucideIcon;
  /** Nome contextual no menu quando o cabeçalho do grupo já informa o módulo. */
  rotulo?: string;
  /** Só no console da obra: seções do mesmo bloco ficam juntas, com respiro entre blocos. */
  bloco?: number;
}

export interface GrupoDeMenu {
  /** `null` = grupo sem cabeçalho, reservado ao acesso geral do início. */
  titulo: string | null;
  itens: readonly ItemDeMenu[];
}

/**
 * A navegação segue os pilares da empresa. O painel geral continua disponível
 * para todos; Comercial, Operação e Financeiro reúnem o trabalho de cada área,
 * e o painel inicial consolida seus resultados. Os cadastros institucionais
 * ficam em Administração. Orçamento, cronograma e medições permanecem dentro
 * da obra, onde existe o contexto necessário para operá-los.
 */
export const MENU: readonly GrupoDeMenu[] = [
  {
    titulo: null,
    itens: [{ aba: 'dashboard', icone: LayoutDashboard }],
  },
  {
    titulo: 'Comercial',
    itens: [
      // A ordem do trabalho: cliente, proposta, contrato.
      { aba: 'clientes', icone: Users },
      { aba: 'propostas', icone: FileText },
      { aba: 'contratos', icone: FileSignature },
    ],
  },
  {
    titulo: 'Operação',
    itens: [
      { aba: 'projetos', icone: Briefcase },
      { aba: 'tarefas', icone: ListChecks },
      { aba: 'equipe', icone: UserSquare2 },
      { aba: 'fornecedores', icone: Truck },
      { aba: 'catalogo', icone: Database },
    ],
  },
  {
    titulo: 'Financeiro',
    itens: [{ aba: 'empresa', icone: Wallet, rotulo: 'Gestão financeira' }],
  },
  {
    titulo: 'Administração',
    itens: [
      { aba: 'documentos', icone: FolderLock },
      { aba: 'configuracoes', icone: Settings },
    ],
  },
];

/**
 * As seções do console da obra, na sidebar.
 *
 * Elas existiam só como array literal dentro do `ProjetoConsole`, num
 * alternador de página, sem ícone e sem endereço. Subindo para o menu, cada uma
 * precisa das duas coisas: o ícone para o modo recolhido e o slug para a URL
 * (`SLUG_POR_SECAO`, em `rotas.ts`).
 *
 * A ordem é a do trabalho (planejar, executar, registros) e vale nos dois
 * lugares: a barra do console no celular lê daqui também.
 *
 * Ícones escolhidos para não colidir com os do menu global, que tratam de outro
 * assunto com nome parecido: `FolderOpen` (documento DA OBRA) contra
 * `FolderLock` (acervo da empresa), `HardHat` (quem está nesta obra) contra
 * `UserSquare2` (ficha do colaborador).
 */
export const MENU_OBRA: readonly ItemDeMenu[] = [
  // Visão geral
  { aba: 'geral', icone: Gauge, bloco: 0 },
  // Planejar
  { aba: 'orcamento', icone: Calculator, bloco: 1 },
  { aba: 'cronograma', icone: CalendarRange, bloco: 1 },
  { aba: 'fisicoFinanceiro', icone: TrendingUp, bloco: 1 },
  // Executar
  { aba: 'medicoes', icone: Ruler, bloco: 2 },
  { aba: 'diario', icone: ClipboardList, bloco: 2 },
  { aba: 'compras', icone: ShoppingCart, bloco: 2 },
  // Registros
  { aba: 'documentos', icone: FolderOpen, bloco: 3 },
  { aba: 'equipe', icone: HardHat, bloco: 3 },
];

/** Rótulo de cada seção do console — o equivalente de `TAB_LABELS` para o 2º nível. */
export const SECAO_LABELS: Record<string, string> = {
  geral: 'Geral',
  orcamento: 'Orçamento',
  cronograma: 'Cronograma',
  medicoes: 'Medições',
  diario: 'Diário',
  fisicoFinanceiro: 'Físico-financeiro',
  compras: 'Compras',
  documentos: 'Documentos',
  equipe: 'Equipe',
};

/** A saída do contexto de obra, no topo do bloco. Ícone à parte: é ação, não destino. */
export const VOLTAR_PARA_OBRAS = { rotulo: 'Todas as obras', icone: ArrowLeft } as const;
