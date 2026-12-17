import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Link2, Pencil, Search, X } from 'lucide-react';
import { CotacaoFornecedor } from '../../types';
import { cotacaoVencida, formatBRL } from '../../lib/preco';
import { formatarDataBR } from '../../lib/data';
import { hojeISO } from '../../lib/data';
import { lerDecimal } from '../../lib/validacao';
import { catalogoService } from '../../services/catalogoService';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import { normalizaBusca } from '../../lib/preco';
import { Button, Chip, IconButton, Input, Typography } from '../ui';
import BuscaInsumo from './BuscaInsumo';

// Nenhum insumo é "a própria composição" aqui; o id nulo só satisfaz o filtro `neq` da busca.
const SEM_EXCLUSAO = '00000000-0000-0000-0000-000000000000';

/** Insumos do catálogo que este fornecedor declara fornecer — o lado inverso de FornecedoresDoInsumo. */
interface Props {
  fornecedorId: string;
  onAddCotacao: (insumoId: string, quote: CotacaoFornecedor) => Promise<CotacaoFornecedor | null>;
}

export default function InsumosDoFornecedor({ fornecedorId, onAddCotacao }: Props) {
  const { toast } = useFeedback();
  const [itens, setItens] = useState<{ id: string; descricao: string; unidade: string }[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [cotacoes, setCotacoes] = useState<Map<string, CotacaoFornecedor[]>>(new Map())
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  const [preco, setPreco] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    catalogoService.insumosDoFornecedor(fornecedorId)
      .then((r) => { if (vivo) setItens(r); })
      .catch((e) => toast.error('Falha ao carregar os insumos do fornecedor.', mensagemDeErro(e)));
    catalogoService.cotacoesDoFornecedor(fornecedorId)
      .then((m) => { if (vivo) setCotacoes(m); })
      .catch((e) => toast.error('Falha ao carregar as cotações do fornecedor.', mensagemDeErro(e)));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fornecedorId]);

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
  const salvarPreco = async (insumoId: string) => {
    const valor = lerDecimal(preco);
    if (Number.isNaN(valor) || valor <= 0) {
      toast.error('Preço inválido.', 'Informe um valor maior que zero — ex.: 12,50.');
      return;
    }
    setSalvando(true);
    const criada = await onAddCotacao(insumoId, {
      fornecedorId,
      precoUnitario: valor,
      dataCotacao: hojeISO(),
      validadeDias: cotacoes.get(insumoId)?.[0]?.validadeDias ?? 30,
      ativa: true,
    });
    setSalvando(false);
    if (!criada) return;
    setCotacoes((m) => new Map(m).set(insumoId, [criada, ...(m.get(insumoId) ?? [])]));
    setEditando(null);
    toast.success('Preço registrado.');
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
      <div className="flex items-center justify-between gap-2">
        <Typography type="body-xs" weight="medium" color="muted">Vinculados ao catálogo ({itens.length})</Typography>
        <Button variante="fantasma" tamanho="sm" onClick={() => setBuscando((v) => !v)}>
          {buscando ? <X size={14} /> : <Link2 size={14} />}
          <span>{buscando ? 'Fechar' : 'Vincular insumo'}</span>
        </Button>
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
            <li key={i.id} className="space-y-1.5 py-1.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-slate-800" title={i.descricao}>{i.descricao} <span className="text-slate-500">({i.unidade})</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  {cotacoes.has(i.id) ? (
                    <>
                      <span className="font-mono text-slate-900">{formatBRL(cotacoes.get(i.id)![0].precoUnitario)}</span>
                      {cotacaoVencida(cotacoes.get(i.id)![0]) && <Chip tom="atencao">Vencida</Chip>}
                    </>
                  ) : (
                    <Chip tom="atencao">Sem preço</Chip>
                  )}
                  <IconButton
                    rotulo={cotacoes.has(i.id) ? 'Atualizar preço' : 'Informar preço'}
                    tamanho="sm"
                    tom="acao"
                    onClick={() => { setEditando(i.id); setPreco(''); }}
                  >
                    <Pencil size={12} />
                  </IconButton>
                  <IconButton rotulo="Desvincular insumo" tamanho="sm" tom="perigo" onClick={() => desvincular(i.id)}>
                    <X size={12} />
                  </IconButton>
                </span>
              </div>
              {(cotacoes.get(i.id)?.length ?? 0) > 1 && (() => {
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
                      Histórico · {lista.length} cotações · de {formatBRL(Math.min(...precos))} a {formatBRL(Math.max(...precos))}
                    </button>
                    {aberto && (
                      <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50">
                        {lista.map((h, k) => {
                          const anterior = lista[k + 1];
                          const delta = anterior ? ((h.precoUnitario - anterior.precoUnitario) / anterior.precoUnitario) * 100 : null;
                          return (
                            <li key={h.id ?? `${h.dataCotacao}-${k}`} className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs">
                              <span className="font-mono text-slate-500">{formatarDataBR(h.dataCotacao)}{k === 0 && ' · atual'}</span>
                              <span className="flex items-center gap-2">
                                {delta !== null && Math.abs(delta) >= 0.05 && (
                                  <span className="font-mono text-slate-500">{delta > 0 ? '+' : '−'}{Math.abs(delta).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
                                )}
                                <span className="font-mono font-semibold text-slate-900">{formatBRL(h.precoUnitario)}</span>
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
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); salvarPreco(i.id); }}>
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
    </div>
  );
}
