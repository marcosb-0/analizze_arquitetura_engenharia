import React, { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle, BarChart3, CalendarClock, Gauge, HardHat, RefreshCw, Ruler, Wallet,
} from 'lucide-react';
import type { Funcionario, Projeto, ResumoObra, Tarefa, Cliente } from '../../types';
import { Abas, Aviso, Button, IconButton, PaginaAba, PainelAba, type AbaDef, Titulo, Typography } from '../ui';
import Spinner from '../Spinner';
import { hojeISO } from '../../lib/data';
import { filtrosAtivos, montarEscopo, opcoesDosFiltros } from '../../lib/indicadores/calculos';
import { comparaPeriodo, primeiraData, ROTULO_ANTERIOR } from '../../lib/indicadores/periodo';
import type { AcessoBI, CategoriaBI, DadosBI, FiltrosBI } from '../../lib/indicadores/tipos';
import BarraFiltros from './BarraFiltros';
import type { ContextoVisao } from './contexto';
import VisaoGeral from './visoes/VisaoGeral';

// Só a Visão geral não tem gráfico: as outras abas (e o `recharts`) descem quando abertas.
const VisaoObras = lazy(() => import('./visoes/VisaoObras'));
const VisaoFinanceiro = lazy(() => import('./visoes/VisaoFinanceiro'));
const VisaoMedicoes = lazy(() => import('./visoes/VisaoMedicoes'));
const VisaoProdutividade = lazy(() => import('./visoes/VisaoProdutividade'));
const VisaoPrazos = lazy(() => import('./visoes/VisaoPrazos'));

/**
 * O painel de Indicadores como ferramenta de BI (15/nov/2026).
 *
 * Três níveis em toda categoria — KPIs, gráficos, tabela de detalhe — sobre UM
 * escopo, montado aqui a partir dos filtros e repassado igual para a visão. É
 * essa fonte única que garante que um filtro mexe em tudo: nenhuma visão
 * recorta os dados por conta própria.
 *
 * O que muda em relação à "Regra do Detalhe na Aba" do DESIGN.md: o usuário
 * pediu um centro de análise. A análise é filtrável e mora nas categorias; o
 * "preciso agir?" fica na Visão geral, ACIMA da barra de filtros.
 */

const CATEGORIAS: { id: CategoriaBI; rotulo: string; icone: React.ReactNode; exige?: keyof AcessoBI }[] = [
  { id: 'geral', rotulo: 'Visão geral', icone: <BarChart3 size={14} /> },
  { id: 'obras', rotulo: 'Obras', icone: <HardHat size={14} /> },
  { id: 'financeiro', rotulo: 'Financeiro', icone: <Wallet size={14} />, exige: 'valores' },
  { id: 'medicoes', rotulo: 'Medições', icone: <Ruler size={14} /> },
  { id: 'produtividade', rotulo: 'Produtividade', icone: <Gauge size={14} /> },
  { id: 'prazos', rotulo: 'Prazos', icone: <CalendarClock size={14} /> },
];

/**
 * "Ano" e não "Mês" de padrão: no começo de um mês, o mês corrente tem dois ou
 * três dias e quase todo gráfico nasce vazio — a primeira impressão seria de um
 * painel quebrado.
 */
const FILTROS_PADRAO = (hoje: string): FiltrosBI => ({
  periodo: 'ano',
  personalizado: { de: `${hoje.slice(0, 7)}-01`, ate: hoje },
  obraId: null,
  contratoId: null,
  responsavelId: null,
  situacao: null,
  comparar: true,
});

/**
 * Categoria e filtros sobrevivem a trocar de aba e voltar, por sessão do
 * navegador. É conveniência de quem olha, não estado do sistema — então
 * `sessionStorage` e não banco, e tudo dentro de try/catch: em janela anônima
 * ou com armazenamento bloqueado a leitura lança, e o painel tem de abrir igual.
 */
const CHAVE_SESSAO = 'analizze:indicadores';

function lerSessao(hoje: string): { categoria: CategoriaBI; filtros: FiltrosBI } {
  const padrao = { categoria: 'geral' as CategoriaBI, filtros: FILTROS_PADRAO(hoje) };
  try {
    const bruto = sessionStorage.getItem(CHAVE_SESSAO);
    if (!bruto) return padrao;
    const salvo = JSON.parse(bruto) as Partial<{ categoria: CategoriaBI; filtros: Partial<FiltrosBI> }>;
    return {
      categoria: CATEGORIAS.some((c) => c.id === salvo.categoria) ? salvo.categoria! : 'geral',
      filtros: { ...padrao.filtros, ...salvo.filtros },
    };
  } catch {
    return padrao;
  }
}

function gravarSessao(valor: { categoria: CategoriaBI; filtros: FiltrosBI }) {
  try {
    sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(valor));
  } catch {
    // Sem armazenamento, o painel só esquece o recorte ao trocar de aba.
  }
}

function saudacao(hora: number) {
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function primeiroNome(valor?: string | null): string | undefined {
  const nome = valor?.trim();
  return nome && !nome.includes('@') ? nome.split(/\s+/)[0] : undefined;
}

const CARREGANDO = (
  <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-slate-500" role="status">
    <Spinner size={16} /> Carregando indicadores…
  </div>
);

interface Props {
  dados: DadosBI;
  acesso: AcessoBI;
  carregando: boolean;
  atualizando: boolean;
  erro: boolean;
  onRecarregar: () => void;
  projetos: Projeto[];
  resumos: ResumoObra[];
  tarefas: Tarefa[];
  clientes: Cliente[];
  funcionarios: Funcionario[];
  nomeUsuario?: string | null;
  onAbrirObra: (id: string) => void;
  /** A fila e o resumo da empresa, fora dos filtros — vêm prontos do conector. */
  fila: React.ReactNode;
  resumo: React.ReactNode;
}

export default function PainelIndicadores({
  dados, acesso, carregando, atualizando, erro, onRecarregar,
  projetos, resumos, tarefas, clientes, funcionarios, nomeUsuario, onAbrirObra, fila, resumo,
}: Props) {
  const hoje = hojeISO();
  const [estado, setEstado] = useState(() => lerSessao(hoje));
  const { filtros } = estado;

  const categorias = useMemo(() => CATEGORIAS.filter((c) => !c.exige || acesso[c.exige]), [acesso]);
  const categoria = categorias.some((c) => c.id === estado.categoria) ? estado.categoria : 'geral';

  const atualizar = useCallback((mudar: (atual: typeof estado) => typeof estado) => {
    setEstado((atual) => {
      const novo = mudar(atual);
      gravarSessao(novo);
      return novo;
    });
  }, []);
  const filtrar = useCallback(
    (mudanca: Partial<FiltrosBI>) => atualizar((a) => ({ ...a, filtros: { ...a.filtros, ...mudanca } })),
    [atualizar]
  );
  const irPara = useCallback((c: CategoriaBI) => {
    atualizar((a) => ({ ...a, categoria: c }));
    // O seletor fica no topo; quem clicou num KPI lá embaixo precisa voltar a ele.
    requestAnimationFrame(() => document.getElementById('bi-topo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [atualizar]);
  const limpar = useCallback(
    () => atualizar((a) => ({ ...a, filtros: { ...FILTROS_PADRAO(hoje), periodo: a.filtros.periodo, personalizado: a.filtros.personalizado, comparar: a.filtros.comparar } })),
    [atualizar, hoje]
  );

  // Filtro de contrato só existe para quem lê contratos: um id guardado na
  // sessão de outro papel não pode recortar em silêncio.
  const filtrosEfetivos = useMemo(() => (acesso.contratos ? filtros : { ...filtros, contratoId: null }), [filtros, acesso.contratos]);
  const inicio = useMemo(
    () => primeiraData([...dados.medicoes.map((m) => m.data), ...dados.faturamentos.map((f) => f.data), ...projetos.map((p) => p.dataInicio)]),
    [dados.medicoes, dados.faturamentos, projetos]
  );
  const escopo = useMemo(() => montarEscopo(projetos, dados.contratos, filtrosEfetivos, hoje, inicio), [projetos, dados.contratos, filtrosEfetivos, hoje, inicio]);
  const opcoes = useMemo(() => opcoesDosFiltros(projetos, dados.contratos, filtrosEfetivos), [projetos, dados.contratos, filtrosEfetivos]);

  const nomes = useMemo(() => ({
    obra: new Map(projetos.map((p) => [p.id, p.nome])),
    cliente: new Map(clientes.map((c) => [c.id, c.nome])),
    funcionario: new Map(funcionarios.map((f) => [f.id, f.nome])),
  }), [projetos, clientes, funcionarios]);

  const ctx: ContextoVisao = useMemo(() => ({
    dados, acesso, escopo, filtros: filtrosEfetivos, projetos, resumos, tarefas, hoje,
    comparar: comparaPeriodo({ periodo: filtros.periodo, comparar: filtros.comparar }),
    rotuloAnterior: ROTULO_ANTERIOR[filtros.periodo],
    nomeObra: (id) => (id ? nomes.obra.get(id) ?? 'Obra removida' : 'Sem obra'),
    nomeCliente: (id) => (id ? nomes.cliente.get(id) ?? '—' : '—'),
    nomeFuncionario: (id) => (id ? nomes.funcionario.get(id) ?? '—' : '—'),
    filtrar, irPara, abrirObra: onAbrirObra,
  }), [dados, acesso, escopo, filtrosEfetivos, projetos, resumos, tarefas, hoje, filtros.comparar, filtros.periodo, nomes, filtrar, irPara, onAbrirObra]);

  const agora = new Date();
  const nome = primeiroNome(nomeUsuario);
  const abas: AbaDef<CategoriaBI>[] = categorias.map((c) => ({ id: c.id, rotulo: c.rotulo, icone: c.icone }));
  const ativos = filtrosAtivos(filtrosEfetivos);
  const semObrasNoRecorte = ativos > 0 && escopo.obras.size === 0 && escopo.contratos.length === 0;

  return (
    <PaginaAba largura="painel" id="dashboard-tab-content" className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <Typography type="body" weight="medium" color="muted" className="first-letter:">
            {agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </Typography>
          <Titulo papel="pagina" como="h1" className="mt-1">{saudacao(agora.getHours())}{nome ? `, ${nome}` : ''}</Titulo>
        </div>
        <IconButton rotulo={atualizando ? 'Atualizando…' : 'Atualizar dados'} onClick={onRecarregar} disabled={atualizando || carregando}>
          <RefreshCw size={16} aria-hidden="true" className={atualizando ? 'animate-spin' : ''} />
        </IconButton>
      </header>

      <div id="bi-topo" className="scroll-mt-24 space-y-4">
        {/* Sem rolagem própria: o `Tabs.ListContainer` do HeroUI já põe setas e bordas esmaecidas quando não cabe. */}
        <Abas abas={abas} ativa={categoria} onTrocar={(c) => atualizar((a) => ({ ...a, categoria: c }))} rotulo="Área dos indicadores" prefixo="bi" />
        {categoria === 'geral' && fila}
        <BarraFiltros
          filtros={filtrosEfetivos}
          onMudar={filtrar}
          onLimpar={limpar}
          ativos={ativos}
          obras={opcoes.obras}
          contratos={acesso.contratos ? opcoes.contratos : null}
          responsaveis={opcoes.responsaveis}
          intervalo={escopo.intervalo}
          anterior={escopo.anterior}
        />
      </div>

      <PainelAba prefixo="bi" ativa={categoria}>
        {erro ? (
          <Aviso
            tom="negativo"
            icone={<AlertTriangle size={16} />}
            acoes={<Button tamanho="sm" variante="secundario" onClick={onRecarregar} carregando={atualizando}>Tentar de novo</Button>}
          >
            Os indicadores não puderam ser carregados. Nenhum número é mostrado para não exibir um zero que não é verdade.
          </Aviso>
        ) : carregando ? (
          CARREGANDO
        ) : (
          <div className="space-y-5">
            {semObrasNoRecorte && (
              <Aviso tom="atencao" acoes={<Button tamanho="sm" variante="secundario" onClick={limpar}>Limpar filtros</Button>}>
                Nenhuma obra corresponde a esta combinação de filtros.
              </Aviso>
            )}
            {/* Fronteira local: sem ela, abrir uma aba trocaria o painel inteiro pelo spinner do app. */}
            <Suspense fallback={CARREGANDO}>
              {categoria === 'geral' && <VisaoGeral {...ctx} />}
              {categoria === 'obras' && <VisaoObras {...ctx} />}
              {categoria === 'financeiro' && <VisaoFinanceiro {...ctx} />}
              {categoria === 'medicoes' && <VisaoMedicoes {...ctx} />}
              {categoria === 'produtividade' && <VisaoProdutividade {...ctx} />}
              {categoria === 'prazos' && <VisaoPrazos {...ctx} />}
            </Suspense>
          </div>
        )}
      </PainelAba>

      {categoria === 'geral' && resumo}
    </PaginaAba>
  );
}
