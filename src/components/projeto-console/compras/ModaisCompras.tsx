import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ContaFinanceira, Fornecedor } from '../../../types';
import { comprasService, type CotacaoPedido, type PedidoCompra, type RascunhoPedido, type Recebimento } from '../../../services/comprasService';
import { financeiroService } from '../../../services/financeiroService';
import { lerDecimal } from '../../../lib/validacao';
import { formatBRL } from '../../../lib/preco';
import { hojeISO } from '../../../lib/data';
import { mensagemDeErro } from '../../../lib/erros';
import { Button, Chip, Field, IconButton, Input, Modal, ModalForm, Select, TableWrap, Td, Textarea, Th, Typography } from '../../ui';

const num = (v: number) => String(v).replace('.', ',');

export type LinhaRascunho = { id?: string; catalogoInsumoId: string | null; descricao: string; unidade: string; quantidade: string; preco: string };

/** Editor do rascunho. Abre com o pedido (editar) ou com linhas sugeridas pela necessidade. */
export function ModalPedido({ aberto, pedido, sugeridas, fornecedores, onFechar, onSalvar }: {
  aberto: boolean;
  pedido?: PedidoCompra;
  sugeridas?: LinhaRascunho[];
  fornecedores: Fornecedor[];
  onFechar: () => void;
  onSalvar: (r: RascunhoPedido, pedidoId?: string) => Promise<boolean>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={aberto} onClose={onFechar} title={pedido ? `Pedido ${pedido.numero}` : 'Novo pedido de compra'} size="full" bloqueado={salvando}>
      <CorpoPedido pedido={pedido} sugeridas={sugeridas} fornecedores={fornecedores} onFechar={onFechar}
        onSalvar={onSalvar} salvando={salvando} setSalvando={setSalvando} />
    </Modal>
  );
}

function CorpoPedido({ pedido, sugeridas, fornecedores, onFechar, onSalvar, salvando, setSalvando }: {
  pedido?: PedidoCompra; sugeridas?: LinhaRascunho[]; fornecedores: Fornecedor[]; onFechar: () => void;
  onSalvar: (r: RascunhoPedido, pedidoId?: string) => Promise<boolean>; salvando: boolean; setSalvando: (v: boolean) => void;
}) {
  const [fornecedorId, setFornecedorId] = useState(pedido?.fornecedorId ?? '');
  const [data, setData] = useState(pedido?.data ?? hojeISO());
  const [previsao, setPrevisao] = useState(pedido?.previsaoEntrega ?? '');
  const [obs, setObs] = useState(pedido?.observacoes ?? '');
  const [linhas, setLinhas] = useState<LinhaRascunho[]>(() => pedido
    ? pedido.itens.map((i) => ({ id: i.id, catalogoInsumoId: i.catalogoInsumoId, descricao: i.descricao, unidade: i.unidade, quantidade: num(i.quantidade), preco: num(i.precoUnitario ?? 0) }))
    : sugeridas?.length ? sugeridas : [{ catalogoInsumoId: null, descricao: '', unidade: 'un', quantidade: '', preco: '' }]);
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (i: number, patch: Partial<LinhaRascunho>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const lidas = linhas.map((l) => ({ ...l, q: lerDecimal(l.quantidade), p: lerDecimal(l.preco || '0') }));
  const total = lidas.reduce((s, l) => s + (l.q > 0 && l.p >= 0 ? l.q * l.p : 0), 0);

  const salvar = async () => {
    const invalida = lidas.findIndex((l) => !l.descricao.trim() || !l.unidade.trim() || !(l.q > 0) || !(l.p >= 0));
    if (invalida >= 0) { setErro(`Linha ${invalida + 1}: informe descrição, unidade, quantidade maior que zero e preço.`); return; }
    setSalvando(true);
    const ok = await onSalvar({
      fornecedorId: fornecedorId || null, data, previsaoEntrega: previsao || null, observacoes: obs.trim() || null,
      itens: lidas.map((l) => ({ id: l.id, catalogoInsumoId: l.catalogoInsumoId, descricao: l.descricao.trim(), unidade: l.unidade.trim(), quantidade: l.q, precoUnitario: l.p })),
    }, pedido?.id);
    setSalvando(false);
    if (ok) onFechar();
  };

  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); void salvar(); }}
      className="space-y-4"
      footer={(
        <>
          <Typography type="body-sm" color="muted" className="mr-auto">Total {formatBRL(total)}</Typography>
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="submit" carregando={salvando}>Salvar rascunho</Button>
        </>
      )}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Field label="Fornecedor" hint="Obrigatório para emitir.">
          {(p) => (
            <Select {...p} value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <option value="">Escolher depois…</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.empresa}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Data do pedido">{(p) => <Input {...p} type="date" value={data} onChange={(e) => setData(e.target.value)} />}</Field>
        <Field label="Previsão de entrega">{(p) => <Input {...p} type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />}</Field>
      </div>

      <div className="space-y-2">
        {linhas.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_7rem_8rem_auto] gap-2 items-end">
            <Field label="Descrição" labelOculto={i > 0}>{(p) => <Input {...p} value={l.descricao} onChange={(e) => mudar(i, { descricao: e.target.value, catalogoInsumoId: null })} />}</Field>
            <Field label="Unid." labelOculto={i > 0}>{(p) => <Input {...p} value={l.unidade} onChange={(e) => mudar(i, { unidade: e.target.value })} />}</Field>
            <Field label="Quantidade" labelOculto={i > 0}>{(p) => <Input {...p} inputMode="decimal" value={l.quantidade} onChange={(e) => mudar(i, { quantidade: e.target.value })} />}</Field>
            <Field label="Preço unit." labelOculto={i > 0}>{(p) => <Input {...p} inputMode="decimal" value={l.preco} onChange={(e) => mudar(i, { preco: e.target.value })} />}</Field>
            <IconButton rotulo={`Remover linha ${i + 1}`} tom="perigo" disabled={linhas.length === 1}
              onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={14} /></IconButton>
          </div>
        ))}
        <Button variante="secundario" tamanho="sm" onClick={() => setLinhas((ls) => [...ls, { catalogoInsumoId: null, descricao: '', unidade: 'un', quantidade: '', preco: '' }])}>
          <Plus size={14} /> Item avulso
        </Button>
      </div>
      <Field label="Observações">{(p) => <Textarea {...p} rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />}</Field>
      {erro && <Typography type="body-sm" className="text-red-700" role="alert">{erro}</Typography>}
    </ModalForm>
  );
}

/** Recebimento: quantidade que chegou por item (o banco recusa passar do pedido). */
export function ModalReceber({ pedido, onFechar, onReceber }: {
  pedido: PedidoCompra | null;
  onFechar: () => void;
  onReceber: (pedidoId: string, data: string, itens: { item_id: string; quantidade: number }[], obs?: string) => Promise<boolean>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={!!pedido} onClose={onFechar} title={pedido ? `Receber ${pedido.numero}` : ''} size="xl" bloqueado={salvando}>
      {pedido && <CorpoReceber pedido={pedido} onFechar={onFechar} onReceber={onReceber} salvando={salvando} setSalvando={setSalvando} />}
    </Modal>
  );
}

function CorpoReceber({ pedido, onFechar, onReceber, salvando, setSalvando }: {
  pedido: PedidoCompra; onFechar: () => void; salvando: boolean; setSalvando: (v: boolean) => void;
  onReceber: (pedidoId: string, data: string, itens: { item_id: string; quantidade: number }[], obs?: string) => Promise<boolean>;
}) {
  const pendentes = pedido.itens.filter((i) => i.quantidadeRecebida < i.quantidade);
  const [qtd, setQtd] = useState<Record<string, string>>(() =>
    Object.fromEntries(pendentes.map((i) => [i.id, num(Math.round((i.quantidade - i.quantidadeRecebida) * 1000) / 1000)])));
  const [data, setData] = useState(hojeISO());
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const salvar = async () => {
    const itens = pendentes.map((i) => ({ item_id: i.id, quantidade: lerDecimal(qtd[i.id] || '0') }));
    if (itens.some((i) => Number.isNaN(i.quantidade) || i.quantidade < 0)) { setErro('Quantidade inválida.'); return; }
    const recebidos = itens.filter((i) => i.quantidade > 0);
    if (!recebidos.length) { setErro('Informe ao menos um item recebido.'); return; }
    setSalvando(true);
    const ok = await onReceber(pedido.id, data, recebidos, obs.trim() || undefined);
    setSalvando(false);
    if (ok) onFechar();
  };

  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); void salvar(); }}
      className="space-y-4"
      footer={(
        <>
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="submit" carregando={salvando}>Registrar recebimento</Button>
        </>
      )}
    >
      {pedido.fornecedor && <Typography type="body-sm" color="muted">Fornecedor: {pedido.fornecedor}</Typography>}
      <Field label="Data do recebimento">{(p) => <Input {...p} type="date" value={data} onChange={(e) => setData(e.target.value)} />}</Field>
      {pendentes.map((i) => (
        <Field key={i.id} label={`${i.descricao} (${i.unidade})`}
          hint={`Pedido ${num(i.quantidade)} · já recebido ${num(i.quantidadeRecebida)}`}>
          {(p) => <Input {...p} inputMode="decimal" value={qtd[i.id] ?? ''} onChange={(e) => setQtd((q) => ({ ...q, [i.id]: e.target.value }))} />}
        </Field>
      ))}
      <Field label="Observações" hint="Nota fiscal, avaria, falta…">{(p) => <Textarea {...p} rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />}</Field>
      {erro && <Typography type="body-sm" className="text-red-700" role="alert">{erro}</Typography>}
    </ModalForm>
  );
}

/** Lança o recebimento como despesa a pagar (admin e financeiro). */
export function ModalLancar({ recebimento, numero, onFechar, onLancar }: {
  recebimento: Recebimento | null;
  numero: string;
  onFechar: () => void;
  onLancar: (recebimentoId: string, contaId: string, vencimento: string) => Promise<boolean>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={!!recebimento} onClose={onFechar} title="Lançar no financeiro" size="md" bloqueado={salvando}>
      {recebimento && <CorpoLancar recebimento={recebimento} numero={numero} onFechar={onFechar} onLancar={onLancar} salvando={salvando} setSalvando={setSalvando} />}
    </Modal>
  );
}

function CorpoLancar({ recebimento, numero, onFechar, onLancar, salvando, setSalvando }: {
  recebimento: Recebimento; numero: string; onFechar: () => void; salvando: boolean; setSalvando: (v: boolean) => void;
  onLancar: (recebimentoId: string, contaId: string, vencimento: string) => Promise<boolean>;
}) {
  const [contas, setContas] = useState<ContaFinanceira[]>([]);
  const [contaId, setContaId] = useState('');
  const [vencimento, setVencimento] = useState(recebimento.data);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    financeiroService.listContas()
      .then((cs) => { if (!vivo) return; const ativas = cs.filter((c) => c.ativa); setContas(ativas); setContaId(ativas[0]?.id ?? ''); })
      .catch((e) => { if (vivo) setErro(mensagemDeErro(e)); });
    return () => { vivo = false; };
  }, []);

  const salvar = async () => {
    if (!contaId) { setErro('Escolha a conta.'); return; }
    setSalvando(true);
    const ok = await onLancar(recebimento.id, contaId, vencimento || recebimento.data);
    setSalvando(false);
    if (ok) onFechar();
  };

  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); void salvar(); }}
      className="space-y-4"
      footer={(
        <>
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="submit" carregando={salvando}>Lançar despesa</Button>
        </>
      )}
    >
      <Typography type="body-sm">
        Despesa de <strong>{formatBRL(recebimento.valor)}</strong> (categoria Fornecedores), da compra {numero}, a pagar, no centro de custo da obra.
      </Typography>
      <Field label="Conta" required>
        {(p) => (
          <Select {...p} value={contaId} onChange={(e) => setContaId(e.target.value)}>
            <option value="">Selecione…</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome} — {c.banco}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Vencimento">{(p) => <Input {...p} type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />}</Field>
      {erro && <Typography type="body-sm" className="text-red-700" role="alert">{erro}</Typography>}
    </ModalForm>
  );
}

/** Cancelamento do pedido emitido: o motivo é obrigatório (o banco recusa sem). */
export function ModalCancelar({ pedido, onFechar, onCancelar }: {
  pedido: PedidoCompra | null;
  onFechar: () => void;
  onCancelar: (pedidoId: string, motivo: string) => Promise<boolean>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={!!pedido} onClose={onFechar} title={pedido ? `Cancelar ${pedido.numero}` : ''} size="md" bloqueado={salvando}>
      {pedido && <CorpoCancelar pedido={pedido} onFechar={onFechar} onCancelar={onCancelar} salvando={salvando} setSalvando={setSalvando} />}
    </Modal>
  );
}

function CorpoCancelar({ pedido, onFechar, onCancelar, salvando, setSalvando }: {
  pedido: PedidoCompra; onFechar: () => void; salvando: boolean; setSalvando: (v: boolean) => void;
  onCancelar: (pedidoId: string, motivo: string) => Promise<boolean>;
}) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const salvar = async () => {
    if (!motivo.trim()) { setErro('Informe o motivo.'); return; }
    setSalvando(true);
    const ok = await onCancelar(pedido.id, motivo.trim());
    setSalvando(false);
    if (ok) onFechar();
  };
  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); void salvar(); }}
      className="space-y-4"
      footer={(
        <>
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Voltar</Button>
          <Button type="submit" variante="perigo" carregando={salvando}>Cancelar pedido</Button>
        </>
      )}
    >
      <Field label="Motivo" required erro={erro ?? undefined}>
        {(p) => <Textarea {...p} rows={3} value={motivo} onChange={(e) => { setMotivo(e.target.value); setErro(null); }} />}
      </Field>
    </ModalForm>
  );
}

/**
 * Mapa de concorrência do rascunho (§7.10): itens nas linhas, fornecedores nas
 * colunas. Escolher grava o fornecedor e os preços dele no pedido (banco).
 */
export function ModalCotacao({ pedido, fornecedores, onFechar, onSalvar, onEscolher }: {
  pedido: PedidoCompra | null;
  fornecedores: Fornecedor[];
  onFechar: () => void;
  onSalvar: (pedidoId: string, cotacoes: CotacaoPedido[]) => Promise<boolean>;
  onEscolher: (pedidoId: string, cotacoes: CotacaoPedido[], fornecedorId: string) => Promise<boolean>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={!!pedido} onClose={onFechar} title={pedido ? `Mapa de concorrência — ${pedido.numero}` : ''} size="full" bloqueado={salvando}>
      {pedido && <CorpoCotacao pedido={pedido} fornecedores={fornecedores} onFechar={onFechar} onSalvar={onSalvar}
        onEscolher={onEscolher} salvando={salvando} setSalvando={setSalvando} />}
    </Modal>
  );
}

function CorpoCotacao({ pedido, fornecedores, onFechar, onSalvar, onEscolher, salvando, setSalvando }: {
  pedido: PedidoCompra; fornecedores: Fornecedor[]; onFechar: () => void; salvando: boolean; setSalvando: (v: boolean) => void;
  onSalvar: (pedidoId: string, cotacoes: CotacaoPedido[]) => Promise<boolean>;
  onEscolher: (pedidoId: string, cotacoes: CotacaoPedido[], fornecedorId: string) => Promise<boolean>;
}) {
  // preco[fornecedorId][itemId] = texto digitado
  const [preco, setPreco] = useState<Record<string, Record<string, string>>>({});
  const [colunas, setColunas] = useState<string[]>([]);
  const [novo, setNovo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;
    comprasService.cotacoes(pedido.id).then((cs) => {
      if (!vivo) return;
      const p: Record<string, Record<string, string>> = {};
      for (const c of cs) (p[c.fornecedorId] ??= {})[c.itemId] = num(c.precoUnitario);
      setPreco(p);
      setColunas(Object.keys(p));
      setCarregando(false);
    }).catch((e) => { if (vivo) { setErro(mensagemDeErro(e)); setCarregando(false); } });
    return () => { vivo = false; };
  }, [pedido.id]);

  const nome = (id: string) => fornecedores.find((f) => f.id === id)?.empresa ?? 'Fornecedor';
  const valor = (f: string, i: string) => { const t = preco[f]?.[i]; return t ? lerDecimal(t) : Number.NaN; };
  const total = (f: string) => pedido.itens.reduce((s, i) => s + (valor(f, i.id) >= 0 ? valor(f, i.id) * i.quantidade : 0), 0);
  const completo = (f: string) => pedido.itens.every((i) => valor(f, i.id) >= 0);
  const melhor = colunas.filter(completo).sort((a, b) => total(a) - total(b))[0];

  const lidas = (): CotacaoPedido[] | null => {
    const out: CotacaoPedido[] = [];
    for (const f of colunas) for (const i of pedido.itens) {
      const t = preco[f]?.[i.id];
      if (!t?.trim()) continue;
      const v = lerDecimal(t);
      if (!(v >= 0)) { setErro(`Preço inválido: ${nome(f)}, ${i.descricao}.`); return null; }
      out.push({ itemId: i.id, fornecedorId: f, precoUnitario: v, prazoEntregaDias: null });
    }
    return out;
  };
  const agir = async (fazer: (c: CotacaoPedido[]) => Promise<boolean>) => {
    const c = lidas();
    if (!c) return;
    setSalvando(true);
    const ok = await fazer(c);
    setSalvando(false);
    if (ok) onFechar();
  };

  return (
    <ModalForm
      onSubmit={(e) => { e.preventDefault(); void agir((c) => onSalvar(pedido.id, c)); }}
      className="space-y-4"
      footer={(
        <>
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button type="submit" carregando={salvando} disabled={carregando}>Salvar cotações</Button>
        </>
      )}
    >
      <Typography type="body-sm" color="muted">
        Digite o preço unitário de cada fornecedor. Deixe em branco o item que ele não cotou. Escolher grava o fornecedor e os preços dele no pedido.
      </Typography>
      <div className="flex items-end gap-2">
        <Field label="Adicionar fornecedor">
          {(p) => (
            <Select {...p} value={novo} onChange={(e) => setNovo(e.target.value)}>
              <option value="">Selecione…</option>
              {fornecedores.filter((f) => !colunas.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.empresa}</option>)}
            </Select>
          )}
        </Field>
        <Button variante="secundario" disabled={!novo} onClick={() => { setColunas((c) => [...c, novo]); setNovo(''); }}><Plus size={14} /> Adicionar</Button>
      </div>
      {colunas.length > 0 && (
        <TableWrap>
          <thead>
            <tr>
              <Th>Item</Th>
              <Th align="right">Qtd.</Th>
              {colunas.map((f) => <Th key={f} align="right">{nome(f)}</Th>)}
            </tr>
          </thead>
          <tbody>
            {pedido.itens.map((i) => (
              <tr key={i.id}>
                <Td>{i.descricao}</Td>
                <Td align="right" mono>{num(i.quantidade)} {i.unidade}</Td>
                {colunas.map((f) => (
                  <Td key={f} align="right">
                    <Field label={`Preço de ${nome(f)} para ${i.descricao}`} labelOculto>
                      {(p) => <Input {...p} inputMode="decimal" className="text-right" value={preco[f]?.[i.id] ?? ''}
                        onChange={(e) => setPreco((x) => ({ ...x, [f]: { ...x[f], [i.id]: e.target.value } }))} />}
                    </Field>
                  </Td>
                ))}
              </tr>
            ))}
            <tr>
              <Td><strong>Total</strong></Td>
              <Td />
              {colunas.map((f) => (
                <Td key={f} align="right">
                  <div className="space-y-1">
                    <div className="font-mono">{completo(f) ? formatBRL(total(f)) : `${formatBRL(total(f))} (incompleto)`}</div>
                    {f === melhor && <Chip tom="positivo">Menor total</Chip>}
                    <Button tamanho="sm" variante={f === melhor ? 'primario' : 'secundario'} disabled={!completo(f) || salvando}
                      onClick={() => void agir((c) => onEscolher(pedido.id, c, f))}>Escolher</Button>
                  </div>
                </Td>
              ))}
            </tr>
          </tbody>
        </TableWrap>
      )}
      {erro && <Typography type="body-sm" className="text-red-700" role="alert">{erro}</Typography>}
    </ModalForm>
  );
}
