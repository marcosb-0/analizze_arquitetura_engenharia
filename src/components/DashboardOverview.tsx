import React, { memo, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, CheckCircle2, FileText, HardHat,
  Ruler, Send, TrendingUp, UserPlus, Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Cliente, DesvioCategoria, LancamentoFinanceiro, EtapaAtrasada, Projeto, Proposta, ResumoObra } from '../types';
import type { Role } from '../lib/database.types';
import type { montarControladoria } from '../lib/controladoria';
import { formatarDataBR, formatarISO } from '../lib/data';
import { dinheiro, dinheiroCurto } from '../lib/indicadores/formato';
import { canAccessTab } from '../constants/tabAccess';
import { BotaoLivre, Button, Card, Titulo, Typography } from './ui';
import ReceitaDespesaMensal from './dashboard/ReceitaDespesaMensal';
import { rotuloCategoriaCusto } from '../constants/categorias';

/**
 * A parte do painel de Indicadores que NÃO segue os filtros: a fila "Precisa de
 * você", o resultado da empresa e a atividade recente. Só na Visão geral, em
 * duas partes: a `fila` acima da barra de filtros e o `resumo` depois dos
 * indicadores filtrados — uma pendência não some porque o filtro está em outra obra.
 */
/** Sem data de validade a proposta não vence. */
const expirou = (p: Proposta, hoje: string) => p.dataValidade !== '' && p.dataValidade < hoje;

interface DashboardOverviewProps {
  parte: 'fila' | 'resumo';
  /** Carga das listas que alimentam a tela; fora de `pronto` nada é afirmado. */
  estado?: 'carregando' | 'falhou' | 'pronto';
  clientes: Cliente[];
  propostas: Proposta[];
  projetos: Projeto[];
  resumos: ResumoObra[];
  desvios: DesvioCategoria[];
  atrasos: EtapaAtrasada[];
  role?: Role;
  onNavigate: (tabId: string, projectId?: string | null) => void;
  quadroEmpresa?: ReturnType<typeof montarControladoria> | null;
  controleLoading?: boolean;
  /** Lançamentos da empresa — só o administrador recebe (a leitura é por papel). */
  lancamentos?: LancamentoFinanceiro[];
}

type StepTone = 'blue' | 'sky' | 'amber' | 'emerald';
interface NextStep {
  id: string;
  priority: number;
  icon: LucideIcon;
  tone: StepTone;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}

function DashboardOverview({
  parte, clientes, propostas, projetos, resumos, desvios, atrasos,
  role, onNavigate, quadroEmpresa, controleLoading, lancamentos = [], estado = 'pronto',
}: DashboardOverviewProps) {
  const [verTodas, setVerTodas] = useState(false);
  const hojeISO = formatarISO(new Date());
  const nomesObra = useMemo(() => new Map(projetos.map((projeto) => [projeto.id, projeto.nome])), [projetos]);
  const resumosObra = useMemo(() => new Map(resumos.map((resumo) => [resumo.projetoId, resumo])), [resumos]);

  const alertas = useMemo(() => {
    const lista: { id: string; projetoId: string; titulo: string; detalhe: string; tom: 'negativo' | 'atencao'; icone: LucideIcon }[] = [];
    atrasos.forEach((atraso) => lista.push({
      id: `atraso-${atraso.projetoId}-${atraso.etapaNome}`, projetoId: atraso.projetoId,
      titulo: `${atraso.etapaNome} · ${atraso.diasAtraso} ${atraso.diasAtraso === 1 ? 'dia' : 'dias'} de atraso`,
      detalhe: nomesObra.get(atraso.projetoId) ?? 'Obra indefinida',
      tom: 'negativo', icone: AlertTriangle,
    }));
    desvios.forEach((desvio) => lista.push({
      id: `desvio-${desvio.projetoId}-${desvio.categoria}`, projetoId: desvio.projetoId,
      titulo: `${rotuloCategoriaCusto(desvio.categoria)} · ${dinheiroCurto(desvio.excesso)} acima do orçado`,
      detalhe: nomesObra.get(desvio.projetoId) ?? 'Obra indefinida',
      tom: 'atencao', icone: TrendingUp,
    }));
    return lista;
  }, [atrasos, desvios, nomesObra]);

  const proximosPassos = useMemo(() => {
    const passos: NextStep[] = [];
    const pode = (aba: string) => canAccessTab(role, aba);
    if (pode('clientes') && clientes.length === 0) {
      passos.push({ id: 'cliente', priority: 0, icon: UserPlus, tone: 'blue', title: 'Cadastre o primeiro cliente',
        description: 'O cadastro do cliente inicia o fluxo comercial.', actionLabel: 'Abrir clientes', onAction: () => onNavigate('clientes') });
    } else if (pode('propostas') && propostas.length === 0 && clientes.length > 0) {
      passos.push({ id: 'proposta', priority: 0, icon: FileText, tone: 'blue', title: 'Elabore a primeira proposta',
        description: 'Você já tem clientes cadastrados.', actionLabel: 'Abrir propostas', onAction: () => onNavigate('propostas') });
    }
    if (pode('propostas')) {
      propostas.filter((proposta) => proposta.status === 'Aprovada' && !projetos.some((obra) => obra.propostaId === proposta.id))
        .forEach((proposta) => passos.push({ id: `obra-${proposta.id}`, priority: 1, icon: HardHat, tone: 'blue',
          title: `Iniciar obra da proposta ${proposta.numero}`, description: proposta.descricao,
          actionLabel: 'Abrir proposta', onAction: () => onNavigate('propostas', proposta.id) }));
    }
    // Aprovar é papel de admin/gestão; para os outros a linha não teria o que fazer.
    if (role === 'admin' || role === 'gestao') {
      resumos.filter((r) => r.medicoesPendentes > 0).forEach((r) => passos.push({ id: `aprovar-${r.projetoId}`, priority: 1.2,
        icon: Ruler, tone: 'amber', title: r.medicoesPendentes === 1 ? 'Aprovar 1 medição' : `Aprovar ${r.medicoesPendentes} medições`,
        description: nomesObra.get(r.projetoId) ?? 'Obra', actionLabel: 'Abrir obra', onAction: () => onNavigate('projetos', r.projetoId) }));
    }
    if (pode('propostas')) {
      propostas.filter((p) => p.status === 'Enviada' && expirou(p, hojeISO))
        .forEach((p) => passos.push({ id: `vencida-${p.id}`, priority: 1.5, icon: Send, tone: 'amber',
          title: `Proposta ${p.numero} vencida`, description: `Retome com o cliente · ${p.descricao}`,
          actionLabel: 'Abrir proposta', onAction: () => onNavigate('propostas', p.id) }));
    }
    if (pode('projetos')) {
      projetos.filter((obra) => obra.situacao === 'Planejamento' && (resumosObra.get(obra.id)?.medicoesTotal ?? 0) === 0)
        .forEach((obra) => passos.push({ id: `medicao-${obra.id}`, priority: 2, icon: Ruler, tone: 'sky',
          title: `Registrar primeira medição`, description: obra.nome,
          actionLabel: 'Abrir obra', onAction: () => onNavigate('projetos', obra.id) }));
      const obrasAtrasadas = new Map<string, number>();
      atrasos.forEach((atraso) => obrasAtrasadas.set(atraso.projetoId, (obrasAtrasadas.get(atraso.projetoId) ?? 0) + 1));
      obrasAtrasadas.forEach((quantidade, projetoId) => passos.push({ id: `atraso-${projetoId}`, priority: 3,
        icon: AlertTriangle, tone: 'amber', title: `Atualizar medição`,
        description: `${nomesObra.get(projetoId) ?? 'Obra'} · ${quantidade} ${quantidade === 1 ? 'etapa atrasada' : 'etapas atrasadas'}`,
        actionLabel: 'Abrir obra', onAction: () => onNavigate('projetos', projetoId) }));
    }
    if (pode('propostas')) {
      const elaboracao = propostas.filter((proposta) => proposta.status === 'Elaboração');
      if (elaboracao.length > 0) passos.push({ id: 'enviar', priority: 4, icon: Send, tone: 'emerald',
        title: elaboracao.length === 1 ? `Finalize a proposta ${elaboracao[0].numero}` : `${elaboracao.length} propostas em elaboração`,
        description: 'Conclua a elaboração e envie ao cliente.', actionLabel: 'Abrir propostas', onAction: () => onNavigate('propostas') });
    }
    return passos.sort((a, b) => a.priority - b.priority);
  }, [role, clientes, propostas, projetos, resumos, resumosObra, atrasos, nomesObra, onNavigate, hojeISO]);

  const temDados = projetos.length > 0 || propostas.length > 0 || clientes.length > 0;
  const resultadoCompetencia = quadroEmpresa?.raiz
    ? quadroEmpresa.raiz.receitaLancadaArvore - quadroEmpresa.raiz.despesaLancadaArvore : null;
  const resultadoCaixa = quadroEmpresa?.raiz
    ? quadroEmpresa.raiz.receitaRecebidaArvore - quadroEmpresa.raiz.despesaPagaArvore : null;

  /* ---------- Fila única "Precisa de você" ----------
     O painel tinha três lugares para a mesma pergunta — um cartão azul de
     "Próximo passo" com UMA ação, uma lista de "Atenção" sem botão e um contador
     escondido em "Outros indicadores". Agora é uma fila só, ordenada: primeiro
     o que trava o fluxo (próximos passos), depois os desvios. Cada item tem
     destino. */
  const fila = [
    ...proximosPassos.map((passo) => ({
      id: passo.id, icone: passo.icon, tom: passo.tone === 'amber' ? 'atencao' as const : 'neutro' as const,
      titulo: passo.title, detalhe: passo.description, rotulo: passo.actionLabel, acao: passo.onAction,
    })),
    ...alertas.filter((a) => a.tom === 'atencao').map((a) => ({
      id: a.id, icone: a.icone, tom: 'atencao' as const, titulo: a.titulo, detalhe: a.detalhe, rotulo: 'Abrir obra',
      acao: () => onNavigate('projetos', a.projetoId),
    })),
  ];
  const filaVisivel = verTodas ? fila : fila.slice(0, 3);

  /* ---------- Pilares que ficaram ----------
     Comercial e o resultado da empresa. O pilar Obras saiu: avanço, medições a
     aprovar e atrasos são as categorias Obras, Medições e Prazos do BI, agora
     com filtro. */
  const podeComercial = canAccessTab(role, 'propostas');
  const enviadas = propostas.filter((p) => p.status === 'Enviada');
  const emElaboracao = propostas.filter((p) => p.status === 'Elaboração').length;
  // Vencida não está "em negociação": sai do número e vira item da fila.
  const vigentes = enviadas.filter((p) => !expirou(p, hojeISO));
  const vencidas = enviadas.length - vigentes.length;
  const valorNegociacao = vigentes.reduce((t, p) => t + p.valorEstimado, 0);
  const propostasDaLista = propostas
    .filter((p) => (p.status === 'Enviada' && !expirou(p, hojeISO)) || p.status === 'Elaboração')
    .sort((a, b) => a.dataValidade.localeCompare(b.dataValidade))
    .slice(0, 3);

  if (estado !== 'pronto') return parte === 'resumo' ? null : (
    <Card className="md:p-6">
      <Titulo papel="bloco" como="h2">Precisa de você</Titulo>
      <Typography type="body" color="muted" className="mt-3" role={estado === 'falhou' ? 'alert' : 'status'}>
        {estado === 'falhou' ? 'Não foi possível carregar as pendências. Recarregue a página.' : 'Carregando pendências…'}
      </Typography>
    </Card>
  );

  if (parte === 'fila') return (
      <Card className="md:p-6">
          <section aria-labelledby="fila-titulo">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Titulo papel="bloco" como="h2" id="fila-titulo" className="inline-flex items-center gap-2">
                Precisa de você
                {fila.length > 0 && <span className="font-mono rounded-full bg-blue-50 px-2 text-base font-semibold text-blue-700">{fila.length}</span>}
              </Titulo>
              {fila.length > 3 && (
                <Button variante="fantasma" tamanho="sm" aria-expanded={verTodas} onClick={() => setVerTodas((v) => !v)}>
                  {verTodas ? 'Ver menos' : `Ver todas (${fila.length})`}
                </Button>
              )}
            </div>
            {filaVisivel.length === 0 ? (
              <Typography type="body" color="muted" className="mt-3 flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-700" aria-hidden="true" />
                {temDados ? 'Tudo em dia. Nenhuma ação pendente.' : 'Comece cadastrando um cliente para abrir o fluxo comercial.'}
              </Typography>
            ) : (
              <ol className="mt-4 space-y-2">
                {filaVisivel.map((item, n) => {
                  const Icone = item.icone;
                  return (
                    <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-slate-50 px-4 py-3">
                      <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${item.tom === 'atencao' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`} aria-hidden="true">
                        <Icone size={16} />
                      </span>
                      <div className="min-w-[180px] flex-1">
                        <Typography type="body" weight="semibold" className="leading-snug break-words">{item.titulo}</Typography>
                        <Typography type="body-sm" color="muted" className="mt-0.5 truncate" title={item.detalhe}>{item.detalhe}</Typography>
                      </div>
                      <Button tamanho="sm" variante={n === 0 ? 'primario' : 'secundario'} onClick={item.acao}>
                        {item.rotulo} <ArrowRight size={14} aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
      </Card>
  );

  if (!podeComercial && !quadroEmpresa) return null;
  return (
    <section aria-labelledby="empresa-hoje" className="space-y-5">
      <Titulo papel="cartao" como="h2" id="empresa-hoje">Empresa hoje <span className="text-sm font-normal text-slate-500">· sem filtro</span></Titulo>

      {(podeComercial || quadroEmpresa) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] items-stretch gap-5">
          {podeComercial && (
            <Pilar
              icone={FileText}
              titulo="Comercial"
              rotulo="Em negociação"
              valor={dinheiroCurto(valorNegociacao)}
              valorTitulo={dinheiro(valorNegociacao)}
              legenda={`${vigentes.length} ${vigentes.length === 1 ? 'proposta aguardando' : 'propostas aguardando'} o cliente · ${vencidas > 0 ? `${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'} · ` : ''}${emElaboracao} em elaboração`}
              rodape={{ rotulo: 'Propostas', acao: () => onNavigate('propostas') }}
            >
              <ListaDoPilar titulo="Vencem primeiro" vazio="Nenhuma proposta em aberto.">
                {propostasDaLista.map((p) => {
                  const vencida = expirou(p, hojeISO);
                  return (
                    <LinhaDoPilar key={p.id} onClick={() => onNavigate('propostas', p.id)} rotulo={`Abrir proposta ${p.numero}`}>
                      <span className="min-w-0">
                        <span className="block truncate text-base font-medium text-slate-900">{p.descricao}</span>
                        <span className={`block text-sm ${vencida ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>
                          {vencida ? 'Venceu em' : 'Até'} {formatarDataBR(p.dataValidade)}
                        </span>
                      </span>
                      <span className="font-mono shrink-0 text-base font-semibold text-slate-900">{dinheiroCurto(p.valorEstimado)}</span>
                    </LinhaDoPilar>
                  );
                })}
              </ListaDoPilar>
            </Pilar>
          )}

          {/* Resultado da empresa — todos os lançamentos, inclusive os sem obra
              (aluguel, salário do escritório). Só o administrador recebe. */}
          {quadroEmpresa && (
            <Pilar
              icone={Wallet}
              titulo="Resultado da empresa"
              rotulo="Receitas − despesas lançadas"
              valor={resultadoCompetencia === null ? '—' : dinheiroCurto(resultadoCompetencia)}
              valorTitulo={resultadoCompetencia === null ? undefined : dinheiro(resultadoCompetencia)}
              valorTom={resultadoCompetencia !== null && resultadoCompetencia < 0 ? 'negativo' : undefined}
              legenda={controleLoading ? 'Atualizando…' : resultadoCaixa === null ? 'Pelos lançamentos registrados' : `Em caixa: ${dinheiroCurto(resultadoCaixa)}`}
              rodape={{ rotulo: 'Financeiro', acao: () => onNavigate('empresa') }}
            >
              <ReceitaDespesaMensal lancamentos={lancamentos} formatar={dinheiroCurto} />
            </Pilar>
          )}
        </div>
      )}

      {quadroEmpresa && quadroEmpresa.fatos.length > 0 && (
        <Card>
          <section aria-labelledby="registros-recentes">
            <Titulo papel="bloco" como="h3" id="registros-recentes">Atividade recente</Titulo>
            <ul className="-mx-2 mt-2">{quadroEmpresa.fatos.slice(0, 5).map((fato) => {
              const destino = fato.propostaId ? 'propostas' : fato.origem === 'Financeiro' ? 'empresa' : 'projetos';
              const registroId = fato.propostaId ?? (destino === 'projetos' ? fato.projetoId : undefined);
              return (
                <li key={fato.id}>
                  <BotaoLivre onClick={() => onNavigate(destino, registroId)} aria-label={`Abrir ${fato.titulo}`}
                    className="group flex w-full items-center justify-between gap-4 rounded-xl px-2 py-3 text-left font-normal whitespace-normal">
                    <span className="min-w-0">
                      <span className="block truncate text-base font-medium text-slate-900 group-hover:text-blue-600">{fato.titulo}</span>
                      <span className="block text-sm text-slate-500">{formatarDataBR(fato.data)}{fato.projetoId && nomesObra.get(fato.projetoId) ? ` · ${nomesObra.get(fato.projetoId)}` : ''}</span>
                    </span>
                    {fato.valor !== undefined && <span className={`font-mono shrink-0 text-base font-semibold ${fato.origem === 'Financeiro' && fato.valor > 0 ? 'text-emerald-700' : 'text-slate-900'}`}>{dinheiroCurto(fato.valor)}</span>}
                  </BotaoLivre>
                </li>
              );
            })}</ul>
          </section>
        </Card>
      )}
    </section>
  );
}

/* ---------- Peças do pilar ---------- */


function Pilar({ icone: Icone, titulo, rotulo, valor, valorTitulo, valorTom, legenda, rodape, children }: {
  icone: LucideIcon; titulo: string; rotulo: string; valor: string; valorTitulo?: string; valorTom?: 'negativo';
  legenda: string; rodape: { rotulo: string; acao: () => void }; children: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col">
      <section aria-label={titulo} className="flex flex-1 flex-col">
        <div className="flex items-center justify-between gap-3">
          <Titulo papel="bloco" como="h3" className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
              <Icone size={16} />
            </span>
            {titulo}
          </Titulo>
          <Button variante="fantasma" tamanho="sm" onClick={rodape.acao} aria-label={`Abrir ${rodape.rotulo}`}>
            Ver tudo <ArrowRight size={14} aria-hidden="true" />
          </Button>
        </div>
        <Typography type="body-sm" weight="medium" color="muted" className="mt-5">{rotulo}</Typography>
        <p className={`font-mono mt-1 text-2xl font-bold leading-none ${valorTom === 'negativo' ? 'text-rose-700' : 'text-slate-900'}`} title={valorTitulo}>
          {valor}
        </p>
        <Typography type="body-sm" color="muted" className="mt-2">{legenda}</Typography>
        <div className="mt-5 flex-1 border-t border-slate-100 pt-4">{children}</div>
      </section>
    </Card>
  );
}

function ListaDoPilar({ titulo, vazio, children }: { titulo: string; vazio: string; children: React.ReactNode }) {
  const itens = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <div>
      <Titulo papel="item" como="h3" weight="medium" color="muted">{titulo}</Titulo>
      {itens.length === 0 ? <Typography type="body-sm" color="muted" className="mt-2">{vazio}</Typography> : <ul className="mt-1.5 -mx-2">{itens}</ul>}
    </div>
  );
}

function LinhaDoPilar({ onClick, rotulo, children }: { onClick: () => void; rotulo: string; children: React.ReactNode }) {
  return (
    <li>
      <BotaoLivre onClick={onClick} aria-label={rotulo} className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left font-normal whitespace-normal">
        {children}
      </BotaoLivre>
    </li>
  );
}

export default memo(DashboardOverview);
