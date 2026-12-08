import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Fornecedor, LinhaExplosaoInsumo, Projeto } from '../../../types';
import type { Role } from '../../../lib/database.types';
import { comprasService, type PedidoCompra, type RascunhoPedido, type Recebimento, type SituacaoPedido } from '../../../services/comprasService';
import { explosaoService } from '../../../services/explosaoService';
import { formatBRL, round2 } from '../../../lib/preco';
import { formatarDataBR } from '../../../lib/data';
import { mensagemDeErro } from '../../../lib/erros';
import { useFeedback } from '../../FeedbackContext';
import { Aviso, Button, Checkbox, Chip, Secao, TableWrap, Td, Th, Typography, type TomChip } from '../../ui';
import { ModalCancelar, ModalCotacao, ModalLancar, ModalPedido, ModalReceber, type LinhaRascunho } from './ModaisCompras';

const TOM: Record<SituacaoPedido, TomChip> = {
  Rascunho: 'neutro', Emitido: 'informativo', 'Recebido parcial': 'atencao', Recebido: 'positivo', Cancelado: 'negativo',
};
const num = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const totalDe = (p: PedidoCompra) => round2(p.itens.reduce((s, i) => s + i.quantidade * (i.precoUnitario ?? 0), 0));

/**
 * Compras da obra (plano-abertura-obra.md §7.6). Admin e gestão compram, o campo
 * recebe (sem ver preço), admin e financeiro lançam o recebimento como despesa.
 */
export default function AbaCompras({ projeto, fornecedores, role }: { projeto: Projeto; fornecedores: Fornecedor[]; role?: Role }) {
  const { toast, confirm } = useFeedback();
  const compra = role === 'admin' || role === 'gestao';
  const lanca = role === 'admin' || role === 'financeiro';
  const soRecebe = role === 'campo';

  const [pedidos, setPedidos] = useState<PedidoCompra[]>();
  const [explosao, setExplosao] = useState<LinhaExplosaoInsumo[]>();
  const [erro, setErro] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<{ pedido?: PedidoCompra; sugeridas?: LinhaRascunho[] } | null>(null);
  const [recebendo, setRecebendo] = useState<PedidoCompra | null>(null);
  const [cancelando, setCancelando] = useState<PedidoCompra | null>(null);
  const [cotando, setCotando] = useState<PedidoCompra | null>(null);
  const [lancando, setLancando] = useState<{ rec: Recebimento; numero: string } | null>(null);

  const recarregar = useCallback(async () => {
    try {
      setPedidos(await (soRecebe ? comprasService.aReceber(projeto.id) : comprasService.daObra(projeto.id)));
      setErro(null);
    } catch (e) { setErro(mensagemDeErro(e)); }
  }, [projeto.id, soRecebe]);

  useEffect(() => { void recarregar(); }, [recarregar]);
  useEffect(() => {
    if (!compra) return;
    let vivo = true;
    explosaoService.daObra(projeto.id).then((l) => { if (vivo) setExplosao(l); }).catch(() => { if (vivo) setExplosao([]); });
    return () => { vivo = false; };
  }, [compra, projeto.id]);

  /** Executa, avisa e recarrega; devolve se deu certo (os diálogos fecham só então). */
  const agir = async (fazer: () => Promise<unknown>, sucesso: string) => {
    try { await fazer(); toast.success(sucesso); await recarregar(); return true; }
    catch (e) { toast.error(mensagemDeErro(e)); return false; }
  };

  // Necessidade = consumo previsto (explosão) − já pedido (fora os cancelados). Mão de obra fica de fora.
  const necessidade = useMemo(() => {
    const pedido = new Map<string, number>();
    for (const p of pedidos ?? []) if (p.situacao !== 'Cancelado')
      for (const i of p.itens) if (i.catalogoInsumoId) pedido.set(i.catalogoInsumoId, (pedido.get(i.catalogoInsumoId) ?? 0) + i.quantidade);
    return (explosao ?? []).filter((l) => l.categoria !== 'Mão de Obra')
      .map((l) => ({ ...l, pedido: pedido.get(l.insumoId) ?? 0, falta: Math.max(0, Math.round((l.quantidade - (pedido.get(l.insumoId) ?? 0)) * 1000) / 1000) }));
  }, [explosao, pedidos]);

  const pedirMarcados = () => setEditando({
    sugeridas: necessidade.filter((l) => marcados.has(l.insumoId) && l.falta > 0).map((l) => ({
      catalogoInsumoId: l.insumoId, descricao: l.descricao, unidade: l.unidade,
      quantidade: String(l.falta).replace('.', ','), preco: String(l.precoUnitario).replace('.', ','),
    })),
  });

  const salvar = (r: RascunhoPedido, id?: string) => agir(async () => {
    await comprasService.salvarRascunho(projeto.id, r, id);
    setMarcados(new Set());
  }, 'Rascunho salvo.');

  if (soRecebe) {
    return (
      <div className="space-y-6 text-left">
        {erro && <Aviso tom="negativo">{erro}</Aviso>}
        <Secao titulo="Entregas esperadas" descricao="Pedidos emitidos para esta obra. Registre o que chegou.">
          {pedidos?.length === 0 && <Typography type="body-sm" color="muted">Nenhuma entrega pendente.</Typography>}
          <div className="space-y-3">
            {pedidos?.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-3">
                <div>
                  <Typography type="body-sm" weight="semibold">{p.numero} · {p.fornecedor ?? 'Sem fornecedor'}</Typography>
                  <Typography type="body-xs" color="muted">
                    {p.itens.map((i) => `${i.descricao}: ${num(i.quantidadeRecebida)} de ${num(i.quantidade)} ${i.unidade}`).join(' · ')}
                    {p.previsaoEntrega && ` · previsão ${formatarDataBR(p.previsaoEntrega)}`}
                  </Typography>
                </div>
                <Button tamanho="sm" onClick={() => setRecebendo(p)}>Receber</Button>
              </div>
            ))}
          </div>
        </Secao>
        <ModalReceber pedido={recebendo} onFechar={() => setRecebendo(null)}
          onReceber={(id, d, itens, o) => agir(() => comprasService.receber(id, d, itens, o), 'Recebimento registrado.')} />
      </div>
    );
  }

  const nomeFornecedor = (id: string | null) => fornecedores.find((f) => f.id === id)?.empresa ?? '—';

  return (
    <div className="space-y-6 text-left">
      {erro && <Aviso tom="negativo">Não foi possível carregar as compras: {erro}</Aviso>}

      {compra && (
        <Secao
          titulo="Necessidade"
          descricao="Consumo previsto pelo orçamento da obra, menos o que já foi pedido. Marque e gere um pedido."
          acoes={(
            <div className="flex gap-2">
              <Button variante="secundario" onClick={() => setEditando({})}><Plus size={14} /> Pedido avulso</Button>
              <Button disabled={!marcados.size} onClick={pedirMarcados}>Pedir marcados ({marcados.size})</Button>
            </div>
          )}
        >
          {explosao && !necessidade.length && <Typography type="body-sm" color="muted">O orçamento da obra não tem materiais ou equipamentos a comprar.</Typography>}
          {necessidade.length > 0 && (
            <TableWrap>
              <thead>
                <tr>
                  <Th><span className="sr-only">Marcar</span></Th>
                  <Th>Insumo</Th>
                  <Th align="right">Previsto</Th>
                  <Th align="right">Pedido</Th>
                  <Th align="right">Falta</Th>
                  <Th align="right">Preço ref.</Th>
                </tr>
              </thead>
              <tbody>
                {necessidade.map((l) => (
                  <tr key={l.insumoId}>
                    <Td>
                      <Checkbox aria-label={`Marcar ${l.descricao}`} disabled={l.falta <= 0} checked={marcados.has(l.insumoId)}
                        onChange={(v) => setMarcados((m) => { const n = new Set(m); if (v) n.add(l.insumoId); else n.delete(l.insumoId); return n; })} />
                    </Td>
                    <Td>{l.descricao}</Td>
                    <Td align="right" mono>{num(l.quantidade)} {l.unidade}</Td>
                    <Td align="right" mono>{num(l.pedido)}</Td>
                    <Td align="right" mono>{l.falta > 0 ? num(l.falta) : '—'}</Td>
                    <Td align="right" mono>{formatBRL(l.precoUnitario)}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Secao>
      )}

      <Secao titulo="Pedidos" descricao="O pedido emitido entra como compromisso na Controladoria até ser recebido.">
        {pedidos?.length === 0 && <Typography type="body-sm" color="muted">Nenhum pedido de compra nesta obra.</Typography>}
        <div className="space-y-3">
          {pedidos?.map((p) => (
            <div key={p.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Typography type="body-sm" weight="semibold">{p.numero}</Typography>
                <Chip tom={TOM[p.situacao]}>{p.situacao}</Chip>
                <Typography type="body-sm" color="muted">{nomeFornecedor(p.fornecedorId)} · {formatarDataBR(p.data)}
                  {p.previsaoEntrega && ` · entrega ${formatarDataBR(p.previsaoEntrega)}`}</Typography>
                <span className="ml-auto font-mono text-sm">{formatBRL(totalDe(p))}</span>
              </div>
              <Typography type="body-xs" color="muted">
                {p.itens.map((i) => `${i.descricao}: ${num(i.quantidadeRecebida)}/${num(i.quantidade)} ${i.unidade}`).join(' · ')}
              </Typography>
              {p.motivoCancelamento && <Typography type="body-xs" color="muted">Cancelado: {p.motivoCancelamento}</Typography>}

              {p.recebimentos.length > 0 && (
                <ul className="space-y-1">
                  {p.recebimentos.map((r) => (
                    <li key={r.id} className="flex items-center gap-3 text-sm">
                      <span>Recebido em {formatarDataBR(r.data)} · {formatBRL(r.valor)}{r.observacoes && ` · ${r.observacoes}`}</span>
                      {r.lancamentoId
                        ? <Chip tom="positivo">Lançado</Chip>
                        : lanca
                          ? <Button tamanho="sm" variante="secundario" onClick={() => setLancando({ rec: r, numero: p.numero })}>Lançar no financeiro</Button>
                          : <Chip tom="atencao">A lançar</Chip>}
                    </li>
                  ))}
                </ul>
              )}

              {compra && (
                <div className="flex flex-wrap gap-2">
                  {p.situacao === 'Rascunho' && <>
                    <Button tamanho="sm" variante="secundario" onClick={() => setEditando({ pedido: p })}>Editar</Button>
                    <Button tamanho="sm" variante="secundario" onClick={() => setCotando(p)}>Cotações</Button>
                    <Button tamanho="sm" onClick={() => void agir(() => comprasService.emitir(p.id), `Pedido ${p.numero} emitido.`)}>Emitir</Button>
                    <Button tamanho="sm" variante="fantasma" onClick={() => confirm({
                      title: `Excluir o rascunho ${p.numero}?`, message: 'O rascunho e os itens dele somem.', confirmLabel: 'Excluir',
                      onConfirm: () => { void agir(() => comprasService.excluirRascunho(p.id), 'Rascunho excluído.'); },
                    })}>Excluir</Button>
                  </>}
                  {(p.situacao === 'Emitido' || p.situacao === 'Recebido parcial') &&
                    <Button tamanho="sm" onClick={() => setRecebendo(p)}>Receber</Button>}
                  {p.situacao === 'Emitido' && (
                    <Button tamanho="sm" variante="fantasma" onClick={() => setCancelando(p)}>Cancelar pedido</Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </Secao>

      {editando && (
        <ModalPedido aberto pedido={editando.pedido} sugeridas={editando.sugeridas} fornecedores={fornecedores}
          onFechar={() => setEditando(null)} onSalvar={salvar} />
      )}
      <ModalReceber pedido={recebendo} onFechar={() => setRecebendo(null)}
        onReceber={(id, d, itens, o) => agir(() => comprasService.receber(id, d, itens, o), 'Recebimento registrado.')} />
      <ModalCotacao pedido={cotando} fornecedores={fornecedores} onFechar={() => setCotando(null)}
        onSalvar={(id, c) => agir(() => comprasService.salvarCotacoes(id, c), 'Cotações salvas.')}
        onEscolher={(id, c, f) => agir(async () => { await comprasService.salvarCotacoes(id, c); await comprasService.escolherCotacao(id, f); },
          'Fornecedor escolhido: preços gravados no pedido.')} />
      <ModalCancelar pedido={cancelando} onFechar={() => setCancelando(null)}
        onCancelar={(id, motivo) => agir(() => comprasService.cancelar(id, motivo), 'Pedido cancelado.')} />
      <ModalLancar recebimento={lancando?.rec ?? null} numero={lancando?.numero ?? ''} onFechar={() => setLancando(null)}
        onLancar={(id, conta, venc) => agir(() => comprasService.lancar(id, conta, venc), 'Despesa lançada no financeiro.')} />
    </div>
  );
}
