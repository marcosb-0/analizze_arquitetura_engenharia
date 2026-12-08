import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';

export type SituacaoPedido = 'Rascunho' | 'Emitido' | 'Recebido parcial' | 'Recebido' | 'Cancelado';

export interface ItemPedido {
  id: string;
  catalogoInsumoId: string | null;
  descricao: string;
  unidade: string;
  quantidade: number;
  /** Ausente para o campo, que não vê preço (`pedidos_a_receber`). */
  precoUnitario?: number;
  quantidadeRecebida: number;
}

export interface Recebimento {
  id: string;
  data: string;
  observacoes: string | null;
  lancamentoId: string | null;
  /** Quantidade × preço do pedido, na hora da leitura. */
  valor: number;
}

export interface PedidoCompra {
  id: string;
  numero: string;
  fornecedorId: string | null;
  /** Nome, para o campo (a RPC já devolve resolvido). */
  fornecedor?: string;
  data: string;
  previsaoEntrega: string | null;
  situacao: SituacaoPedido;
  observacoes: string | null;
  motivoCancelamento: string | null;
  itens: ItemPedido[];
  recebimentos: Recebimento[];
}

export interface RascunhoPedido {
  fornecedorId: string | null;
  data: string;
  previsaoEntrega: string | null;
  observacoes: string | null;
  itens: { catalogoInsumoId: string | null; descricao: string; unidade: string; quantidade: number; precoUnitario: number }[];
}

const SEM_LINHA = semPermissao('mexer neste pedido (só o rascunho é editável)');

/** Compras da obra (plano-abertura-obra.md §7.6). Transições são RPC; o banco guarda as regras. */
export const comprasService = {
  async daObra(projetoId: string): Promise<PedidoCompra[]> {
    const pedidos = await buscarTudo((de, ate) =>
      supabase.from('pedidos_compra').select('*').eq('projeto_id', projetoId)
        .order('data', { ascending: false }).order('numero', { ascending: false }).range(de, ate));
    if (!pedidos.length) return [];
    const ids = pedidos.map((p) => p.id);
    const [itens, recebimentos] = await Promise.all([
      buscarTudo((de, ate) => supabase.from('pedido_compra_itens').select('*').in('pedido_id', ids)
        .order('ordem').order('created_at').order('id').range(de, ate)),
      buscarTudo((de, ate) => supabase.from('pedido_recebimentos').select('*').in('pedido_id', ids)
        .order('data').order('id').range(de, ate)),
    ]);
    const recIds = recebimentos.map((r) => r.id);
    const recItens = recIds.length
      ? await buscarTudo((de, ate) => supabase.from('pedido_recebimento_itens').select('*').in('recebimento_id', recIds)
          .order('recebimento_id').order('item_id').range(de, ate))
      : [];
    const preco = new Map(itens.map((i) => [i.id, i.preco_unitario]));
    const valorRec = new Map<string, number>();
    for (const ri of recItens) valorRec.set(ri.recebimento_id, (valorRec.get(ri.recebimento_id) ?? 0) + ri.quantidade * (preco.get(ri.item_id) ?? 0));

    return pedidos.map((p) => ({
      id: p.id,
      numero: p.numero,
      fornecedorId: p.fornecedor_id,
      data: p.data,
      previsaoEntrega: p.previsao_entrega,
      situacao: p.situacao,
      observacoes: p.observacoes,
      motivoCancelamento: p.motivo_cancelamento,
      itens: itens.filter((i) => i.pedido_id === p.id).map((i) => ({
        id: i.id, catalogoInsumoId: i.catalogo_insumo_id, descricao: i.descricao, unidade: i.unidade,
        quantidade: Number(i.quantidade), precoUnitario: Number(i.preco_unitario), quantidadeRecebida: Number(i.quantidade_recebida),
      })),
      recebimentos: recebimentos.filter((r) => r.pedido_id === p.id).map((r) => ({
        id: r.id, data: r.data, observacoes: r.observacoes, lancamentoId: r.lancamento_id,
        valor: Math.round((valorRec.get(r.id) ?? 0) * 100) / 100,
      })),
    }));
  },

  /** O que o campo vê: pedidos esperando entrega, sem preço. */
  async aReceber(projetoId: string): Promise<PedidoCompra[]> {
    const { data, error } = await supabase.rpc('pedidos_a_receber', { p_projeto_id: projetoId });
    if (error) throw error;
    type Linha = { id: string; numero: string; situacao: SituacaoPedido; previsao_entrega: string | null; fornecedor: string | null;
      itens: { id: string; descricao: string; unidade: string; quantidade: number; quantidade_recebida: number }[] | null };
    return ((data ?? []) as Linha[]).map((p) => ({
      id: p.id, numero: p.numero, fornecedorId: null, fornecedor: p.fornecedor ?? undefined, data: '',
      previsaoEntrega: p.previsao_entrega, situacao: p.situacao, observacoes: null, motivoCancelamento: null, recebimentos: [],
      itens: (p.itens ?? []).map((i) => ({
        id: i.id, catalogoInsumoId: null, descricao: i.descricao, unidade: i.unidade,
        quantidade: Number(i.quantidade), quantidadeRecebida: Number(i.quantidade_recebida),
      })),
    }));
  },

  /**
   * Cria (sem `pedidoId`) ou regrava o rascunho: cabeçalho + itens substituídos.
   * shortcut: 3 requisições sem transação; se a última falhar o rascunho fica sem itens e o usuário salva de novo. Virar RPC se incomodar.
   */
  async salvarRascunho(projetoId: string, r: RascunhoPedido, pedidoId?: string): Promise<string> {
    const cab = { fornecedor_id: r.fornecedorId, data: r.data, previsao_entrega: r.previsaoEntrega, observacoes: r.observacoes };
    let id = pedidoId;
    if (id) {
      const { data, error } = await supabase.from('pedidos_compra').update(cab).eq('id', id).select('id');
      if (error) throw error;
      garantirEscrita(data, SEM_LINHA);
      const { error: e2 } = await supabase.from('pedido_compra_itens').delete().eq('pedido_id', id);
      if (e2) throw e2;
    } else {
      const { data, error } = await supabase.from('pedidos_compra').insert({ projeto_id: projetoId, ...cab }).select('id');
      if (error) throw error;
      id = garantirEscrita(data, semPermissao('criar pedidos de compra'))[0].id;
    }
    if (r.itens.length) {
      const { data, error } = await supabase.from('pedido_compra_itens').insert(r.itens.map((i, ordem) => ({
        pedido_id: id!, catalogo_insumo_id: i.catalogoInsumoId, descricao: i.descricao, unidade: i.unidade,
        quantidade: i.quantidade, preco_unitario: i.precoUnitario, ordem,
      }))).select('id');
      if (error) throw error;
      garantirEscrita(data, SEM_LINHA);
    }
    return id!;
  },

  async excluirRascunho(pedidoId: string): Promise<void> {
    const { data, error } = await supabase.from('pedidos_compra').delete().eq('id', pedidoId).select('id');
    if (error) throw error;
    garantirEscrita(data, SEM_LINHA);
  },

  async emitir(pedidoId: string): Promise<void> {
    const { error } = await supabase.rpc('pedido_emitir', { p_pedido_id: pedidoId });
    if (error) throw error;
  },

  async cancelar(pedidoId: string, motivo: string): Promise<void> {
    const { error } = await supabase.rpc('pedido_cancelar', { p_pedido_id: pedidoId, p_motivo: motivo });
    if (error) throw error;
  },

  async receber(pedidoId: string, data: string, itens: { item_id: string; quantidade: number }[], observacoes?: string): Promise<void> {
    const { error } = await supabase.rpc('pedido_receber', { p_pedido_id: pedidoId, p_data: data, p_itens: itens, p_observacoes: observacoes });
    if (error) throw error;
  },

  async lancar(recebimentoId: string, contaId: string, vencimento: string): Promise<void> {
    const { error } = await supabase.rpc('pedido_recebimento_lancar', { p_recebimento_id: recebimentoId, p_conta_id: contaId, p_vencimento: vencimento });
    if (error) throw error;
  },
};
