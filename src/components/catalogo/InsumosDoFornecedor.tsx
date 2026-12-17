import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Link2, Pencil, Search, X } from 'lucide-react';
import { CotacaoFornecedor } from '../../types';
import { cotacaoVencida, formatBRL, idadeCotacao } from '../../lib/preco';
import { formatarDataBR } from '../../lib/data';
import { hojeISO } from '../../lib/data';
import { lerDecimal } from '../../lib/validacao';
import { catalogoService } from '../../services/catalogoService';
import { mensagemDeErro } from '../../lib/erros';
import { menorPrecoVigente, saltoSuspeito, variacaoPercentual } from '../../lib/catalogo/comparativo';
import { useFeedback } from '../FeedbackContext';
import { normalizaBusca } from '../../lib/preco';
import { Button, Chip, IconButton, Input, Typography } from '../ui';
import BuscaInsumo from './BuscaInsumo';

// Nenhum insumo é "a própria composição" aqui; o id nulo só satisfaz o filtro `neq` da busca.
const SEM_EXCLUSAO = '00000000-0000-0000-0000-000000000000';

interface Props {
  fornecedorId: string;
  onAddCotacao: (insumoId: string, quote: CotacaoFornecedor) => Promise<CotacaoFornecedor | null>;
  onDesativarCotacao: (insumoId: string, cotacaoId: string) => Promise<void>;
}

/** Insumos do catálogo que este fornecedor declara fornecer — o lado inverso de FornecedoresDoInsumo. */
export default function InsumosDoFornecedor({ fornecedorId, onAddCotacao, onDesativarCotacao }: Props) {
  const { toast, confirm } = useFeedback();
  const [itens, setItens] = useState<{ id: string; descricao: string; unidade: string }[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [cotacoes, setCotacoes] = useState<Map<string, CotacaoFornecedor[]>>(new Map())
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  const [preco, setPreco] = useState('');
  const [salvando, setSalvando] = useState(false);
  // Cotações dos OUTROS fornecedores para os mesmos insumos: é com elas que o preço daqui é situado.
  const [outros, setOutros] = useState<Map<string, CotacaoFornecedor[]>>(new Map());
  const [lote, setLote] = useState(false);
  const [precosLote, setPrecosLote] = useState<Record<string, string>>({});

  useEffect(() => {
    let vivo = true;
    catalogoService.insumosDoFornecedor(fornecedorId)
      .then((r) => { if (vivo) setItens(r); })
      .catch((e) => toast.error('Falha ao carregar os insumos do fornecedor.', mensagemDeErro(e)));
    catalogoService.cotacoesDoFornecedor(fornecedorId)
      .then((m) => { if (vivo) setCotacoes(m); })
      .catch((e) => toast.error('Falha ao carregar as cotações do fornecedor.', mensagemDeErro(e)));
    return () => { vivo = false; };
  }, [fornecedorId, toast]);

  const idsItens = itens.map((i) => i.id).join(',');
  useEffect(() => {
    if (!idsItens) return;
    let vivo = true;
    catalogoService.cotacoesDosInsumos(idsItens.split(','))
      .then((m) => {
        if (!vivo) return;
        const sem = new Map<string, CotacaoFornecedor[]>();
        m.forEach((lista, id) => sem.set(id, lista.filter((c) => c.fornecedorId !== fornecedorId)));
        setOutros(sem);
      })
      .catch(() => { /* só o contexto de comparação some; o preço em si segue na tela */ });
    return () => { vivo = false; };
  }, [idsItens, fornecedorId]);

  /** Onde o preço atual deste fornecedor fica entre os vigentes de todos. */
  const posicao = (insumoId: string): { menor: boolean; acima?: number } | null => {
    const atual = cotacoes.get(insumoId)?.[0];
    if (!atual || cotacaoVencida(atual)) return null;
    const menorOutros = menorPrecoVigente(outros.get(insumoId) ?? []);
    if (menorOutros === null) return null;
    return atual.precoUnitario <= menorOutros ? { menor: true } : { menor: false, acima: variacaoPercentual(atual.precoUnitario, menorOutros) };
  };

  const desativarAtual = (insumoId: string) => {
    const atual = cotacoes.get(insumoId)?.[0];
    if (!atual?.id) return;
    confirm({
      title: 'Desativar cotação',
      message: `A cotação de ${formatBRL(atual.precoUnitario)} deixa de valer e some desta lista; o registro continua no banco. Se houver uma cotação anterior deste fornecedor, ela volta a ser a atual. Confirmar?`,
      confirmLabel: 'Desativar',
      onConfirm: async () => {
        await onDesativarCotacao(insumoId, atual.id!);
        // Relê em vez de supor: se a desativação falhou, a tela continua mostrando a verdade.
        setCotacoes(await catalogoService.cotacoesDoFornecedor(fornecedorId));
      },
    });
  };

  const vincular = async (insumoId: string) => {
    try {
      await catalogoService.vincularFornecedor(insumoId, fornecedorId);
      setItens(await catalogoService.insumosDoFornecedor(fornecedorId));
      setBuscando(false);
    } catch (e) {
      toast.error('Não foi possível vincular.', mensagemDeErro(e));
    }
  };

  // Cotação é insert-only: "editar o preço" registra uma cotação nova, e o
  // histórico da anterior fica preservado.
  const gravar = async (insumoId: string, valor: number) => {
    const criada = await onAddCotacao(insumoId, {
      fornecedorId,
      precoUnitario: valor,
      dataCotacao: hojeISO(),
      validadeDias: cotacoes.get(insumoId)?.[0]?.validadeDias ?? 30,
      ativa: true,
    });
    if (!criada) return false;
    setCotacoes((m) => new Map(m).set(insumoId, [criada, ...(m.get(insumoId) ?? [])]));
    return true;
  };

  const atual = (id: string) => cotacoes.get(id)?.[0]?.precoUnitario;
  const nomeDe = (id: string) => itens.find((i) => i.id === id)?.descricao ?? '';

  const salvarPreco = async (insumoId: string) => {
    const valor = lerDecimal(preco);
    if (Number.isNaN(valor) || valor <= 0) {
      toast.error('Preço inválido.', 'Informe um valor maior que zero — ex.: 12,50.');
      return;
    }
    const executar = async () => {
      setSalvando(true);
      const ok = await gravar(insumoId, valor);
      setSalvando(false);
      if (ok) {
        setEditando(null);
        toast.success('Preço registrado.');
        // O campo desmontou com o foco dentro; devolve-o à ação da linha, senão o teclado volta ao topo da página.
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-insumo="${insumoId}"] button`)?.focus());
      }
    };
    if (saltoSuspeito(valor, atual(insumoId))) {
      confirm({
        title: 'Conferir o preço',
        message: `${formatBRL(valor)} é muito diferente dos ${formatBRL(atual(insumoId)!)} da última cotação. Confirmar mesmo assim?`,
        tone: 'normal',
        confirmLabel: 'Registrar',
        onConfirm: executar,
      });
      return;
    }
    await executar();
  };

  const preenchidos = Object.entries(precosLote).filter(([, v]) => v.trim() !== '');
  const salvarLote = async () => {
    const lista = preenchidos.map(([id, v]) => ({ id, valor: lerDecimal(v) }));
    const ruim = lista.find((x) => Number.isNaN(x.valor) || x.valor <= 0);
    if (ruim) {
      toast.error('Preço inválido.', `Confira o valor de "${nomeDe(ruim.id)}" — use um número maior que zero, ex.: 12,50.`);
      return;
    }
    const executar = async () => {
      setSalvando(true);
      let gravados = 0;
      for (const x of lista) {
        if (!(await gravar(x.id, x.valor))) continue;
        gravados++;
        // Tira do formulário o que já foi gravado: salvar de novo depois de uma
        // falha parcial repetiria a cotação e poluiria o histórico de negociação.
        setPrecosLote((p) => { const { [x.id]: _, ...resto } = p; return resto; });
      }
      setSalvando(false);
      if (gravados === lista.length) {
        setLote(false);
        toast.success(`${gravados} preço${gravados === 1 ? '' : 's'} registrado${gravados === 1 ? '' : 's'}.`);
      } else {
        toast.error(`${gravados} de ${lista.length} preços registrados.`, 'Os que falharam continuam preenchidos — confira e salve de novo.');
      }
    };
    const saltos = lista.filter((x) => saltoSuspeito(x.valor, atual(x.id)));
    if (saltos.length > 0) {
      confirm({
        title: 'Conferir os preços',
        message: `${saltos.length === 1 ? `"${nomeDe(saltos[0].id)}" mudou` : `${saltos.length} itens mudaram`} mais de 50% em relação à última cotação. Confirmar mesmo assim?`,
        tone: 'normal',
        confirmLabel: 'Registrar todos',
        onConfirm: executar,
      });
      return;
    }
    await executar();
  };

  const alternar = (id: string) =>
    setAbertos((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const desvincular = async (insumoId: string) => {
    try {
      await catalogoService.desvincularFornecedor(insumoId, fornecedorId);
      setItens((l) => l.filter((i) => i.id !== insumoId));
    } catch (e) {
      toast.error('Não foi possível desvincular.', mensagemDeErro(e));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Typography type="body-xs" weight="medium" color="muted">Vinculados ao catálogo ({itens.length})</Typography>
        <div className="flex flex-wrap items-center gap-1">
          {itens.length > 1 && (
            <Button variante="fantasma" tamanho="sm" onClick={() => { setLote((v) => !v); setPrecosLote({}); setEditando(null); }}>
              {lote ? <X size={14} /> : <Pencil size={14} />}
              <span>{lote ? 'Cancelar lote' : 'Cotar vários'}</span>
            </Button>
          )}
          <Button variante="fantasma" tamanho="sm" onClick={() => setBuscando((v) => !v)}>
            {buscando ? <X size={14} /> : <Link2 size={14} />}
            <span>{buscando ? 'Fechar' : 'Vincular insumo'}</span>
          </Button>
        </div>
      </div>
      {buscando && (
        <BuscaInsumo
          buscar={(t, ex, g) => catalogoService.buscarCandidatos(t, ex, g)}
          excluirId={SEM_EXCLUSAO}
          selecionadoId=""
          onSelecionar={vincular}
          jaUsados={itens.map((i) => i.id)}
          autoFocus
        />
      )}
      {itens.length > 6 && (
        <Input type="text" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar insumos deste fornecedor…" aria-label="Filtrar insumos deste fornecedor" icone={<Search size={14} aria-hidden="true" />} />
      )}
      {itens.length > 0 && (
        <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
          {itens.filter((i) => !filtro.trim() || normalizaBusca(i.descricao).includes(normalizaBusca(filtro))).map((i) => (
            <li key={i.id} data-insumo={i.id} className="space-y-1.5 py-1.5 text-sm">
              {/* Em tela estreita o nome ganha a linha inteira e o preço com as ações desce para baixo dele. */}
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="min-w-0 break-words text-slate-800 sm:truncate" title={i.descricao}>{i.descricao} <span className="text-slate-500">({i.unidade})</span></span>
                <span className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">
                  {cotacoes.has(i.id) ? (
                    <>
                      <span className="font-mono text-slate-900">{formatBRL(cotacoes.get(i.id)![0].precoUnitario)}</span>
                      <span className="text-xs text-slate-500">há {idadeCotacao(cotacoes.get(i.id)![0])} d</span>
                      {cotacaoVencida(cotacoes.get(i.id)![0]) && <Chip tom="atencao">Vencida</Chip>}
                      {(() => {
                        const pos = posicao(i.id);
                        if (!pos) return null;
                        return pos.menor
                          ? <Chip tom="positivo">Menor preço</Chip>
                          : <span className="font-mono text-xs text-slate-500">+{pos.acima!.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% sobre o menor</span>;
                      })()}
                    </>
                  ) : (
                    <Chip tom="atencao">Sem preço</Chip>
                  )}
                  {lote ? (
                    <Input
                      aria-label={`Novo preço de ${i.descricao} por ${i.unidade}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="novo preço"
                      value={precosLote[i.id] ?? ''}
                      onChange={(e) => setPrecosLote((p) => ({ ...p, [i.id]: e.target.value }))}
                      icone={<span className="text-xs">R$</span>}
                      mono
                      largura="dinheiro"
                    />
                  ) : cotacoes.has(i.id) ? (
                    <IconButton
                      rotulo="Atualizar preço"
                      tamanho="sm"
                      tom="acao"
                      onClick={() => { setEditando(i.id); setPreco(''); }}
                    >
                      <Pencil size={12} />
                    </IconButton>
                  ) : (
                    <Button variante="secundario" tamanho="sm" onClick={() => { setEditando(i.id); setPreco(''); }}>
                      <Pencil size={12} /><span>Informar preço</span>
                    </Button>
                  )}
                  {/* Com cotação ativa o vínculo não sai: removê-lo deixaria o preço no
                      comparativo sem o insumo na ficha do fornecedor. */}
                  {!cotacoes.has(i.id) && !lote && (
                    <IconButton rotulo="Desvincular insumo" tamanho="sm" tom="perigo" onClick={() => desvincular(i.id)}>
                      <X size={12} />
                    </IconButton>
                  )}
                </span>
              </div>
              {(cotacoes.get(i.id)?.length ?? 0) > 0 && (() => {
                const lista = cotacoes.get(i.id)!;
                const precos = lista.map((x) => x.precoUnitario);
                const aberto = abertos.has(i.id);
                return (
                  <div>
                    <button
                      type="button"
                      onClick={() => alternar(i.id)}
                      aria-expanded={aberto}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      {aberto ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                      Histórico · {lista.length} cotaç{lista.length === 1 ? 'ão' : 'ões'}{lista.length > 1 && <> · de {formatBRL(Math.min(...precos))} a {formatBRL(Math.max(...precos))}</>}
                    </button>
                    {aberto && (
                      <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50">
                        {lista.map((h, k) => {
                          const anterior = lista[k + 1];
                          const delta = anterior ? ((h.precoUnitario - anterior.precoUnitario) / anterior.precoUnitario) * 100 : null;
                          return (
                            <li key={h.id ?? `${h.dataCotacao}-${k}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-1.5 text-xs">
                              <span className="font-mono text-slate-500">{formatarDataBR(h.dataCotacao)}{k === 0 && ' · atual'}</span>
                              <span className="flex items-center gap-2">
                                {delta !== null && Math.abs(delta) >= 0.05 && (
                                  <span className="font-mono text-slate-500">{delta > 0 ? '+' : '−'}{Math.abs(delta).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
                                )}
                                <span className="font-mono font-semibold text-slate-900">{formatBRL(h.precoUnitario)}</span>
                                {k === 0 && (
                                  <Button variante="fantasma" tamanho="sm" onClick={() => desativarAtual(i.id)}>Desativar</Button>
                                )}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })()}
              {editando === i.id && (
                <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); salvarPreco(i.id); }}>
                  <Input
                    aria-label={`Preço de ${i.descricao} por ${i.unidade}`}
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={preco}
                    onChange={(e) => setPreco(e.target.value)}
                    icone={<span className="text-xs">R$</span>}
                    sufixo={`/${i.unidade}`}
                    mono
                    autoFocus
                  />
                  <Button type="submit" tamanho="sm" carregando={salvando} disabled={salvando}>
                    <Check size={14} /><span>Salvar</span>
                  </Button>
                  <Button variante="fantasma" tamanho="sm" onClick={() => setEditando(null)}>Cancelar</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {lote && (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <Typography type="body-xs" color="muted">Preencha só os itens que mudaram; os vazios ficam como estão.</Typography>
          <Button tamanho="sm" onClick={salvarLote} carregando={salvando} disabled={salvando || preenchidos.length === 0}>
            <Check size={14} /><span>Salvar {preenchidos.length > 0 ? `${preenchidos.length} preço${preenchidos.length === 1 ? '' : 's'}` : 'preços'}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
