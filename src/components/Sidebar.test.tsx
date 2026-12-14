/**
 * @vitest-environment jsdom
 *
 * O menu não tinha teste nenhum.
 *
 * Nada travava a ordem, o agrupamento, nem — o que mais importa — quantos itens
 * cada papel enxerga. A matriz de acesso é imposta de verdade pela RLS, então
 * um erro aqui não vaza dado: ele oferece ao usuário um destino que devolve tela
 * vazia, ou esconde dele um módulo que era seu. Os dois são silenciosos e só
 * aparecem por reclamação.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import Sidebar from './Sidebar';
import type { Database as DB, Role } from '../lib/database.types';

type Perfil = DB['public']['Tables']['profiles']['Row'];

const perfil = (role: Role): Perfil =>
  ({ id: 'u1', role, full_name: 'Fulano de Tal', email: 'f@t.com' }) as Perfil;


function montar(
  role: Role,
  extra: Partial<React.ComponentProps<typeof Sidebar>> = {}
) {
  const props: React.ComponentProps<typeof Sidebar> = {
    activeTab: 'dashboard',
    setActiveTab: vi.fn(),
    activeProjectName: null,
    clearSelectedProject: vi.fn(),
    secaoObra: null,
    setSecaoObra: vi.fn(),
    counts: {},
    profile: perfil(role),
    onSignOut: vi.fn(),
    menuAberto: false,
    onFecharMenu: vi.fn(),
    ...extra,
  };
  render(<Sidebar {...props} />);
  return props;
}

/** Os destinos do menu, na ordem em que a tela os desenha. */
const destinos = () =>
  Array.from(document.querySelectorAll('[id^="sidebar-tab-"]')).map((b) =>
    b.id.replace('sidebar-tab-', '')
  );

beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('o que cada papel enxerga', () => {
  it('admin vê o menu inteiro, agrupado pelos pilares da empresa', () => {
    montar('admin');
    expect(destinos()).toEqual([
      'dashboard',
      'clientes',
      'propostas',
      'contratos',
      'projetos',
      'tarefas',
      'equipe',
      'fornecedores',
      'catalogo',
      'empresa',
      'documentos',
      'configuracoes',
    ]);
    expect(['Comercial', 'Operação', 'Financeiro', 'Administração'].map(
      (nome) => screen.getByRole('heading', { name: nome }).textContent
    )).toEqual(['Comercial', 'Operação', 'Financeiro', 'Administração']);
    expect(document.getElementById('sidebar-tab-empresa')?.textContent).toContain('Gestão financeira');
  });

  /** Gestão conduz a obra mas não abre o financeiro nem a gestão de contas. */
  it('gestão não vê Financeiro nem Acessos', () => {
    montar('gestao');
    expect(destinos()).not.toContain('empresa');
    expect(destinos()).not.toContain('acessos');
    expect(destinos()).toContain('propostas');
  });

  it('financeiro não vê o comercial, o catálogo nem as configurações', () => {
    montar('financeiro');
    // `configuracoes` saiu daqui de propósito: a policy de escrita de
    // `empresa_config` é admin+gestão desde 20260726120002, então `financeiro`
    // abria a tela e toda tentativa de salvar voltava recusada por RLS.
    expect(destinos()).toEqual(['dashboard', 'projetos', 'tarefas', 'equipe', 'fornecedores', 'empresa']);
  });

  /** O outro lado da mesma correção: quem pode escrever passa a ver a aba. */
  it('gestão vê as configurações, que é onde a policy já a deixava escrever', () => {
    montar('gestao');
    expect(destinos()).toContain('configuracoes');
  });

  // Equipe entrou em 28/out/2026 pela chamada diária — para o campo a aba é
  // só a chamada (ver `EquipeConectado`).
  it('campo vê painel, obras, tarefas e a chamada em Equipe', () => {
    montar('campo');
    expect(destinos()).toEqual(['dashboard', 'projetos', 'tarefas', 'equipe']);
  });

  /**
   * O cabeçalho de grupo sem itens embaixo dele anuncia o nada.
   */
  it('grupo que ficou sem item não desenha cabeçalho', () => {
    montar('campo');
    expect(screen.queryByText('Comercial')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Operação' })).toBeTruthy();
    expect(screen.queryByText('Financeiro')).toBeNull();
    expect(screen.queryByText('Controladoria')).toBeNull();
    expect(screen.queryByText('Administração')).toBeNull();
  });

  it('"Obras" aparece uma vez só dentro de Operação', () => {
    montar('admin');
    expect(screen.getAllByText('Obras')).toHaveLength(1);
    expect(document.getElementById('sidebar-tab-projetos')?.textContent).toContain('Obras');
  });

  it('sem perfil o menu não oferece destino nenhum', () => {
    montar('admin', { profile: null });
    expect(destinos()).toEqual([]);
  });
});

describe('o bloco da obra aberta', () => {
  const comObra = (role: Role = 'admin') =>
    montar(role, {
      activeTab: 'projetos',
      activeProjectName: 'Residencial Vila Rica',
      secaoObra: 'orcamento',
    });

  const secoes = () =>
    Array.from(document.querySelectorAll('[id^="sidebar-obra-"]')).map((b) =>
      b.id.replace('sidebar-obra-', '')
    );

  it('não existe enquanto nenhuma obra está aberta', () => {
    montar('admin');
    expect(document.getElementById('sidebar-obra')).toBeNull();
    expect(secoes()).toEqual([]);
  });

  it('abre com o nome da obra e as nove seções', () => {
    comObra();
    expect(screen.getByText('Residencial Vila Rica')).toBeTruthy();
    expect(secoes()).toEqual([
      'geral',
      'orcamento',
      'cronograma',
      'fisicoFinanceiro',
      'medicoes',
      'diario',
      'compras',
      'documentos',
      'equipe',
    ]);
  });

  /**
   * "← Todas as obras" já é o destino do item `projetos`; mantê-lo no menu de
   * baixo seriam dois caminhos para o mesmo lugar na mesma tela.
   */
  it('dentro da obra o menu da empresa fica dobrado, com a soma das pendências', () => {
    montar('admin', {
      activeTab: 'projetos',
      activeProjectName: 'Obra X',
      secaoObra: 'geral',
      counts: { tarefas: 3, propostas: 2 },
    });
    const dobra = document.getElementById('sidebar-empresa-toggle') as HTMLElement;
    expect(destinos()).toEqual([]);
    expect(dobra.textContent).toContain('5');
    fireEvent.click(dobra);
    expect(dobra.getAttribute('aria-expanded')).toBe('true');
    expect(destinos()).toContain('catalogo');
    expect(destinos()).not.toContain('projetos');
  });

  it('menu curto não se dobra: o campo mantém a chamada à mão', () => {
    comObra('campo');
    expect(document.getElementById('sidebar-empresa-toggle')).toBeNull();
    expect(destinos()).toContain('equipe');
  });

  it('num desvio pela empresa a obra vira um atalho de volta, sem fechar', () => {
    const props = montar('admin', { activeTab: 'catalogo', activeProjectName: 'Obra X', secaoObra: 'orcamento' });
    expect(document.getElementById('sidebar-obra')).toBeNull();
    fireEvent.click(document.getElementById('sidebar-tab-clientes') as HTMLElement);
    expect(props.clearSelectedProject).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para a obra Obra X' }));
    expect(props.setActiveTab).toHaveBeenLastCalledWith('projetos');
  });

  it('num desvio, "Obras" leva à lista', () => {
    const props = montar('admin', { activeTab: 'catalogo', activeProjectName: 'Obra X' });
    fireEvent.click(document.getElementById('sidebar-tab-projetos') as HTMLElement);
    expect(props.clearSelectedProject).toHaveBeenCalled();
  });

  /** A matriz do console é escolha de produto e NÃO espelha a RLS — ver tabAccess. */
  it('a seção que o papel não alcança não aparece', () => {
    comObra('campo');
    expect(secoes()).toEqual(['geral', 'medicoes', 'diario', 'compras']);
  });

  it('financeiro vê a obra pelo orçamento, físico-financeiro e compras, sem cronograma nem medições', () => {
    comObra('financeiro');
    expect(secoes()).toEqual(['geral', 'orcamento', 'fisicoFinanceiro', 'compras']);
  });

  it('marca a seção aberta, e só ela', () => {
    comObra();
    const ativos = Array.from(document.querySelectorAll('[aria-current="page"]'));
    expect(ativos).toHaveLength(1);
    expect(ativos[0].id).toBe('sidebar-obra-orcamento');
  });

  it('sair da obra limpa a seleção e fecha a gaveta', () => {
    const props = comObra();
    document.getElementById('sidebar-clear-project-btn')?.click();
    expect(props.clearSelectedProject).toHaveBeenCalled();
    expect(props.onFecharMenu).toHaveBeenCalled();
  });
});

describe('o selo', () => {
  it('desenha o que espera por alguém', () => {
    montar('admin', { counts: { tarefas: 3, propostas: 2 } });
    const tarefas = document.getElementById('sidebar-tab-tarefas');
    expect(within(tarefas as HTMLElement).getByText('3')).toBeTruthy();
  });

  /**
   * Zero não desenha: para um selo de PENDÊNCIA, "0" e "ainda não carreguei"
   * são indistinguíveis para quem olha, e a versão silenciosa não mente.
   */
  it('não desenha em zero', () => {
    montar('admin', { counts: { tarefas: 0 } });
    const tarefas = document.getElementById('sidebar-tab-tarefas');
    expect(within(tarefas as HTMLElement).queryByText('0')).toBeNull();
  });

  it('o selo da obra é o da seção, não o do módulo de mesmo nome', () => {
    montar('admin', {
      activeTab: 'projetos',
      activeProjectName: 'Obra X',
      secaoObra: 'geral',
      counts: { 'obra:medicoes': 4 },
    });
    const medicoes = document.getElementById('sidebar-obra-medicoes');
    expect(within(medicoes as HTMLElement).getByText('4')).toBeTruthy();
    // O item global `documentos` não herda selo de `obra:documentos`.
    fireEvent.click(document.getElementById('sidebar-empresa-toggle') as HTMLElement);
    const documentos = document.getElementById('sidebar-tab-documentos');
    expect(within(documentos as HTMLElement).queryByText('4')).toBeNull();
  });
});

describe('menu recolhido', () => {
  it('a preferência sobrevive ao recarregar', () => {
    localStorage.setItem('analizze:menu-recolhido', '1');
    montar('admin');
    // Recolhido, o rótulo sai do texto e vira o nome acessível — com o grupo junto, que
    // é a única pista de agrupamento que sobra nessa largura.
    expect(screen.queryByText('Catálogo')).toBeNull();
    expect(screen.getByRole('button', { name: 'Operação · Catálogo' }).id).toBe('sidebar-tab-catalogo');
  });

  it('recolhido, a pendência e a seção atual continuam ditas', () => {
    localStorage.setItem('analizze:menu-recolhido', '1');
    montar('admin', { activeTab: 'propostas', counts: { propostas: 2 } });
    const item = screen.getByRole('button', { name: 'Comercial · Propostas, 2 pendências' });
    expect(item.getAttribute('aria-current')).toBe('page');
  });

  it('a gaveta ignora o recolhido — ela já ocupa a largura toda', () => {
    localStorage.setItem('analizze:menu-recolhido', '1');
    montar('admin', { menuAberto: true });
    expect(screen.getByText('Catálogo')).toBeTruthy();
  });
});

describe('a gaveta', () => {
  it('é um diálogo só enquanto aberta', () => {
    montar('admin', { menuAberto: true });
    expect(screen.getByRole('dialog', { name: 'Menu' }).getAttribute('aria-modal')).toBe('true');
    document.body.innerHTML = '';
    montar('admin');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
