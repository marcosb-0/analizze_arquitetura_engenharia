import { useEffect, useState } from 'react';
import { Building2, CornerUpLeft, ChevronDown, ChevronLeft, ChevronRight, LogOut, X } from 'lucide-react';
import { Avatar, IconButton, Marca, ItemMenu, MENU_GRUPO_ESPACO, MENU_LARGURA, MENU_ROLAGEM, Titulo, Typography } from './ui';
import type { Database as DB, Role } from '../lib/database.types';
import { canAccessConsoleTab, canAccessTab } from '../constants/tabAccess';
import { useArmadilhaDeFoco } from '../hooks/useArmadilhaDeFoco';
import { useEscapeParaFechar } from '../hooks/useEscapeParaFechar';
import { TAB_LABELS } from '../constants/abas';
import { MENU, MENU_OBRA, SECAO_LABELS, VOLTAR_PARA_OBRAS } from '../constants/menu';

const CHAVE_RECOLHIDO = 'analizze:menu-recolhido';

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  gestao: 'Gestão / Engenharia',
  financeiro: 'Financeiro',
  campo: 'Campo',
};

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  /** Nome da obra aberta — `null` quando não há obra, ou quando ela não foi
   *  encontrada (id de obra apagada no endereço). É a mesma condição que o
   *  `ProjetosConectado` usa para decidir entre console e lista. */
  activeProjectName: string | null;
  clearSelectedProject: () => void;
  /** Seção do console da obra aberta. `null` quando não há obra. */
  secaoObra: string | null;
  setSecaoObra: (secao: string) => void;
  /**
   * Selo por aba, indexado pelo mesmo id do menu. Ausente = sem selo; ver a
   * política em `SidebarConectada` (só desenha o que espera por alguém).
   */
  counts: Readonly<Record<string, number | undefined>>;
  profile: DB['public']['Tables']['profiles']['Row'] | null;
  onSignOut: () => void;
  /** Abaixo de `lg` a sidebar vira gaveta sobreposta; acima, é coluna fixa. */
  menuAberto: boolean;
  onFecharMenu: () => void;
}

export default function Sidebar({
  activeTab,
  setActiveTab,
  activeProjectName,
  clearSelectedProject,
  secaoObra,
  setSecaoObra,
  counts,
  profile,
  onSignOut,
  menuAberto,
  onFecharMenu
}: SidebarProps) {
  /**
   * Recolher o menu é preferência de layout, e por isso sobrevive ao recarregar.
   *
   * Sem persistir, quem trabalha com o menu recolhido — porque o Gantt e a
   * planilha orçamentária querem a tela toda — recolhia de novo a cada F5. É
   * `localStorage` e não estado de servidor de propósito: a preferência é da
   * MÁQUINA (monitor de 24" no escritório, notebook em obra), não da pessoa.
   */
  const menuRef = useArmadilhaDeFoco<HTMLElement>(menuAberto);
  useEscapeParaFechar(menuAberto, onFecharMenu);
  // Alargou para `lg` (tablet girado) com a gaveta aberta: ela vira coluna e deixa de ser diálogo.
  useEffect(() => {
    if (!menuAberto) return;
    const largo = window.matchMedia?.('(min-width: 1024px)');
    const aoMudar = () => largo?.matches && onFecharMenu();
    largo?.addEventListener('change', aoMudar);
    return () => largo?.removeEventListener('change', aoMudar);
  }, [menuAberto, onFecharMenu]);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(CHAVE_RECOLHIDO) === '1');
  const alternarRecolhido = () =>
    setCollapsed((c) => {
      localStorage.setItem(CHAVE_RECOLHIDO, c ? '0' : '1');
      return !c;
    });
  // Recolhido só vale na coluna fixa; a gaveta é sempre larga.
  const recolhido = collapsed && !menuAberto;

  /**
   * A obra aberta assume o topo do menu — e, enquanto se está nela, o menu.
   *
   * O console da obra é o maior subsistema do app e o nível onde se passa o dia:
   * com o bloco no topo, o contexto de trabalho fica onde o olho começa.
   *
   * A condição é o NOME ter chegado, e não haver id na rota. É a mesma que o
   * `ProjetosConectado` usa para escolher entre console e lista
   * (`obraAberta ? console : lista`), e as duas precisam ser a mesma: com o id
   * de uma obra apagada — ou de uma que o papel perdeu acesso — o conteúdo cai
   * na lista, e o menu ficaria afirmando um contexto de obra que não existe,
   * oferecendo seções que não levam a lugar nenhum. Visto na tela.
   */
  const obraAberta = activeProjectName !== null;

  // Dentro da obra ela lidera. Num desvio pela empresa ela vira um atalho de volta.
  const naObra = obraAberta && activeTab === 'projetos';
  const [empresaAberta, setEmpresaAberta] = useState(false);

  const secoesDaObra = naObra
    ? MENU_OBRA.filter((s) => canAccessConsoleTab(profile?.role, s.aba))
    : [];

  /**
   * O menu que ESTE papel enxerga.
   *
   * A ordem e o agrupamento vêm de `constants/menu.ts`; aqui cai o que a matriz
   * de acesso não alcança — clicar num módulo sem RLS renderiza tela vazia ou
   * erro de permissão, não uma negativa útil. O grupo que fica sem nenhum item
   * some junto com o cabeçalho dele, senão o papel `campo` veria títulos
   * anunciando nada.
   *
   * O item `Obras` sai do grupo Operação enquanto se está na obra:
   * "← Todas as obras" dentro do bloco já é esse destino.
   */
  const grupos = MENU
    .map((grupo) => ({
      ...grupo,
      itens: grupo.itens.filter(
        (i) => canAccessTab(profile?.role, i.aba) && !(naObra && i.aba === 'projetos')
      ),
    }))
    .filter((grupo) => grupo.itens.length > 0);

  // Menu curto (o campo tem três itens, a chamada entre eles) não se dobra: não há o que ganhar.
  const itensDaEmpresa = grupos.flatMap((g) => g.itens);
  const dobravel = naObra && itensDaEmpresa.length > 4;
  const empresaVisivel = !dobravel || empresaAberta;
  // Dobrado, o selo dos itens escondidos sobe para a linha que os esconde.
  const pendentes = itensDaEmpresa.reduce((soma, i) => soma + (counts[i.aba] ?? 0), 0);

  const handleTabClick = (tabId: string) => {
    setActiveTab(tabId);
    setEmpresaAberta(false);
    // A obra sobrevive ao desvio; só "Obras", que é o pedido da lista, a fecha.
    if (tabId === 'projetos') {
      clearSelectedProject();
    }
    // Na gaveta, escolher um destino tem de fechá-la — senão o menu fica por
    // cima do conteúdo que o usuário acabou de pedir.
    onFecharMenu();
  };

  return (
    <>
      {/* Véu da gaveta — só existe abaixo de `lg`, onde a sidebar sobrepõe. */}
      {menuAberto && (
        <div
          onClick={onFecharMenu}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-carcaca/40 backdrop-blur-sm lg:hidden"
        />
      )}

    <aside
      ref={menuRef}
      id="sidebar-container"
      role={menuAberto ? 'dialog' : undefined}
      aria-modal={menuAberto || undefined}
      aria-label="Menu"
      className={`${recolhido ? MENU_LARGURA.recolhido : MENU_LARGURA.aberto} ${MENU_LARGURA.base} bg-superficie text-slate-800 flex flex-col h-dvh border-r border-slate-200 shrink-0 select-none duration-200
        fixed inset-y-0 left-0 z-40 lg:relative lg:translate-x-0
        ${
          // Abrindo, `visibility` não transiciona: no quadro do foco a gaveta ainda estaria invisível.
          menuAberto
            ? 'visible translate-x-0 shadow-dialogo transition-[translate,width]'
            : 'invisible lg:visible -translate-x-full transition-[translate,width,visibility]'
        }`}
    >

      {/* Collapse Toggle — sem sentido na gaveta, que já ocupa a largura toda. */}
      <IconButton
        rotulo={recolhido ? 'Expandir menu' : 'Recolher menu'}
        tom="acao"
        // `circulo` são 24 px: metade é o `-right-3`, e a alça monta na borda sem cobrir a marca.
        tamanho="sm"
        forma="circulo"
        id="sidebar-collapse-toggle"
        onClick={alternarRecolhido}
        className="max-lg:!hidden lg:!flex absolute -right-3 top-7 bg-superficie border border-slate-200 shadow-cartao z-10"
      >
        {recolhido ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </IconButton>

      <div id="sidebar-header" className="h-16 px-4 flex items-center shrink-0">
        <div className={`flex items-center gap-3 w-full ${recolhido ? 'justify-center' : ''}`}>
          <Marca comNome={!recolhido} legenda="Gestão de obras" />
          {menuAberto && <IconButton data-autofocus rotulo="Fechar menu" onClick={onFecharMenu} className="ml-auto lg:!hidden">
            <X size={16} />
          </IconButton>}
        </div>
      </div>

      {/* Navigation Menu — buscar é com o Ctrl K do topo. */}
      <nav
        id="sidebar-nav"
        aria-label="Navegação principal"
        // Recolhido, a calha da barra (15 px de cada lado) deixava o item com 33 px.
        className={`flex-1 py-5 text-sm ${MENU_GRUPO_ESPACO.entreGrupos} ${recolhido ? 'overflow-y-auto overflow-x-hidden [scrollbar-width:none] px-3' : MENU_ROLAGEM}`}
      >
        {obraAberta && !naObra && (
          <div className={MENU_GRUPO_ESPACO.entreItens}>
            <ItemMenu
              id="sidebar-voltar-obra"
              icone={CornerUpLeft}
              classeIcone="text-blue-600"
              rotulo={<span className="font-semibold text-slate-900">{activeProjectName}</span>}
              dica={`Voltar para a obra ${activeProjectName}`}
              aria-label={`Voltar para a obra ${activeProjectName}`}
              recolhido={recolhido}
              onClick={() => {
                setActiveTab('projetos');
                onFecharMenu();
              }}
            />
            <div className="mx-3 pt-3 border-b border-slate-200" />
          </div>
        )}

        {naObra && (
          <div id="sidebar-obra" className={MENU_GRUPO_ESPACO.entreItens}>
            {/* Título do bloco, e não rótulo de categoria: é um nome próprio, longo o bastante para truncar. */}
            {!recolhido && (
              <Titulo papel="bloco" como="h2" 
                className="px-3 mb-2 truncate text-left"
                title={activeProjectName}>
                {activeProjectName}
              </Titulo>
            )}

            <ItemMenu
              id="sidebar-clear-project-btn"
              icone={VOLTAR_PARA_OBRAS.icone}
              rotulo={VOLTAR_PARA_OBRAS.rotulo}
              dica={VOLTAR_PARA_OBRAS.rotulo}
              recolhido={recolhido}
              onClick={() => {
                clearSelectedProject();
                onFecharMenu();
              }}
            />

            {secoesDaObra.map((secao, i) => {
              const rotulo = SECAO_LABELS[secao.aba] ?? secao.aba;
              const isActive = secaoObra === secao.aba;

              return (
                <ItemMenu
                  key={secao.aba}
                  id={`sidebar-obra-${secao.aba}`}
                  icone={secao.icone}
                  rotulo={rotulo}
                  dica={rotulo}
                  recolhido={recolhido}
                  ativo={isActive}
                  selo={counts[`obra:${secao.aba}`]}
                  className={i > 0 && secao.bloco !== secoesDaObra[i - 1].bloco ? MENU_GRUPO_ESPACO.entreBlocos : ''}
                  onClick={() => {
                    setSecaoObra(secao.aba);
                    onFecharMenu();
                  }}
                />
              );
            })}

            {/* A única linha do menu, e ela separa DOIS ESCOPOS — o que é desta
                obra e o que é da construtora. Entre grupos do mesmo escopo, o
                espaço basta (é a tese do `SECAO_ESPACO` na escala do menu). */}
            <div className="mx-3 pt-3 border-b border-slate-200" />
          </div>
        )}

        {dobravel && (
          <ItemMenu
            id="sidebar-empresa-toggle"
            icone={Building2}
            rotulo="Empresa"
            dica="Empresa"
            recolhido={recolhido}
            aria-expanded={empresaAberta}
            selo={empresaAberta ? 0 : pendentes}
            fim={<ChevronDown size={14} className={empresaAberta ? 'rotate-180' : ''} />}
            onClick={() => setEmpresaAberta((aberta) => !aberta)}
          />
        )}

        {empresaVisivel && grupos.map((grupo, gIdx) => (
          <div
            key={grupo.titulo ?? `grupo-${gIdx}`}
            className={MENU_GRUPO_ESPACO.entreItens}
          >
            {!recolhido && grupo.titulo && (
              <h2
                className={`text-xs font-semibold text-slate-500 px-3 ${MENU_GRUPO_ESPACO.sobCabecalho} text-left`}
              >
                {grupo.titulo}
              </h2>
            )}
            {/* Recolhido não há cabeçalho para separar os grupos: a linha
                assume a divisão a partir do segundo grupo. */}
            {recolhido && gIdx > 0 && <div className="mx-3 mb-1 border-t border-slate-200" />}
            {grupo.itens.map((item) => {
              const rotulo = item.rotulo ?? TAB_LABELS[item.aba] ?? item.aba;
              const isActive = activeTab === item.aba;

              return (
                <ItemMenu
                  key={item.aba}
                  id={`sidebar-tab-${item.aba}`}
                  icone={item.icone}
                  rotulo={rotulo}
                  // Recolhido o cabeçalho some: o balão devolve o grupo junto.
                  dica={[grupo.titulo, rotulo].filter(Boolean).join(' · ')}
                  recolhido={recolhido}
                  ativo={isActive}
                  selo={counts[item.aba]}
                  onClick={() => handleTabClick(item.aba)}
                />
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer Profile User Info */}
      <div id="sidebar-footer" className="p-3 border-t border-slate-200 shrink-0">
        <div className={`flex items-center gap-3 text-left ${recolhido ? 'flex-col' : ''}`}>
          {/* O MESMO usuário aparece aqui e na topbar. Estavam em duas cores —
              azul sólido aqui, slate-900 lá, porque a topbar foi redesenhada
              sem a sidebar junto. O tom da sessão é o da topbar (o azul é a cor
              de ação, e a sessão não é clicável); o componente é um só. */}
          <Avatar nome={profile?.full_name || profile?.email} tom="solido" />
          {!recolhido && (
            <div className="flex-1 min-w-0">
              <Typography type="body-sm" weight="semibold" className="truncate">{profile?.full_name || profile?.email || 'Usuário'}</Typography>
              <Typography type="body-xs" weight="semibold" color="muted">{profile ? ROLE_LABELS[profile.role] : ''}</Typography>
            </div>
          )}
          {/* `tom="acao"`, e não `perigo`: sair não apaga nada. A Regra do Papel
              do DESIGN.md diz que a cor de um controle vem do papel dele, e o
              rose é do destrutivo — gastá-lo aqui rebaixa o único sinal que o
              app tem para "isto não tem volta". `perigo` ainda ganha
              `ALVO_PERIGO_SEPARADO`, um respiro extra do vizinho, que num botão
              de logout só afastava o alvo sem motivo. */}
          <IconButton rotulo="Sair" tom="acao" onClick={onSignOut}>
            <LogOut size={14} />
          </IconButton>
        </div>
      </div>
    </aside>
    </>
  );
}
