import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { CategoriaCusto } from '../types';
import type { SituacaoLink } from './propostaLinksService';

export type StatusAditivo = 'Rascunho' | 'Enviado' | 'Aceito' | 'Recusado';

/** Uma linha do aditivo: variação de um item da obra, ou item novo (`itemOrcamentoId` ausente). */
export interface LinhaAditivo {
  itemOrcamentoId?: string;
  descricao: string;
  categoria: CategoriaCusto;
  unidade?: string;
  /** Ausente em item global (só o valor muda). */
  quantidadeDelta?: number;
  valorDelta: number;
}

export interface Aditivo {
  id: string;
  numero: number;
  motivo: string;
  prazoDias: number;
  status: StatusAditivo;
  createdAt: string;
  token: string | null;
  expiraEm: string | null;
  valorDelta: number | null;
  respondidoEm: string | null;
  aceiteNome: string | null;
  aceiteDocumento: string | null;
  motivoRecusa: string | null;
  linhas: LinhaAditivo[];
}

/** O papel congelado no envio (montado no banco, `aditivo_enviar`): só preço de venda. */
export interface DocumentoAditivo {
  numero: number;
  motivo: string;
  prazoDias: number;
  emitidoEm: string;
  empresa: { razaoSocial: string; cnpj?: string; crea?: string; endereco?: string; telefone?: string; email?: string; site?: string; logoPath?: string } | null;
  obra: { codigo?: string; nome: string; entregaAntes?: string; entregaDepois?: string };
  cliente?: string;
  contrato: { numero: string; valorAntes: number; valorDepois: number; prazoAntes?: number; prazoDepois?: number } | null;
  valorDelta: number;
  linhas: { descricao: string; unidade?: string; novo: boolean; quantidadeAntes?: number; quantidadeDelta?: number; valorAntes?: number; valorDelta: number }[];
}

export interface LinkAditivo {
  documento: DocumentoAditivo;
  situacao: SituacaoLink | 'desatualizada';
  expiraEm: string;
  respondidoEm: string | null;
  aceiteNome: string | null;
}

export const urlDoAditivo = (token: string) => `${window.location.origin}/aditivo/${token}`;

/** Aditivos da obra (§7.3). Toda escrita é RPC: fora do rascunho o banco não deixa mudar nada. */
export const aditivosService = {
  async listar(projetoId: string): Promise<Aditivo[]> {
    const aditivos = await buscarTudo((de, ate) =>
      supabase
        .from('contrato_aditivos')
        .select('id, numero, motivo, prazo_dias, status, created_at, token, expira_em, valor_delta, respondido_em, aceite_nome, aceite_documento, motivo_recusa')
        .eq('projeto_id', projetoId)
        .order('numero', { ascending: false })
        .range(de, ate)
    );
    const ids = aditivos.map((a) => a.id);
    const linhas = ids.length
      ? await buscarTudo((de, ate) =>
          supabase
            .from('contrato_aditivo_itens')
            .select('aditivo_id, ordem, item_orcamento_id, eh_novo, descricao, categoria, unidade, quantidade_delta, valor_delta')
            .in('aditivo_id', ids)
            .order('ordem')
            .range(de, ate)
        )
      : [];
    return aditivos.map((a) => ({
      id: a.id, numero: a.numero, motivo: a.motivo, prazoDias: a.prazo_dias, status: a.status, createdAt: a.created_at,
      token: a.token, expiraEm: a.expira_em, valorDelta: a.valor_delta == null ? null : Number(a.valor_delta),
      respondidoEm: a.respondido_em, aceiteNome: a.aceite_nome, aceiteDocumento: a.aceite_documento, motivoRecusa: a.motivo_recusa,
      linhas: linhas
        .filter((l) => l.aditivo_id === a.id)
        .map((l) => ({
          itemOrcamentoId: l.eh_novo ? undefined : l.item_orcamento_id ?? undefined,
          descricao: l.descricao,
          categoria: l.categoria as CategoriaCusto,
          unidade: l.unidade ?? undefined,
          quantidadeDelta: l.quantidade_delta == null ? undefined : Number(l.quantidade_delta),
          valorDelta: Number(l.valor_delta),
        })),
    }));
  },

  async salvar(projetoId: string, aditivoId: string | null, motivo: string, prazoDias: number, linhas: LinhaAditivo[]): Promise<string> {
    const { data, error } = await supabase.rpc('aditivo_salvar', {
      p_projeto_id: projetoId,
      p_aditivo_id: aditivoId,
      p_motivo: motivo,
      p_prazo_dias: prazoDias,
      p_linhas: linhas.map((l) => ({
        item_orcamento_id: l.itemOrcamentoId ?? null,
        descricao: l.descricao,
        categoria: l.categoria,
        unidade: l.unidade ?? null,
        quantidade_delta: l.quantidadeDelta ?? null,
        valor_delta: l.valorDelta,
      })),
    });
    if (error) throw error;
    return data;
  },

  async excluir(id: string) {
    const { error } = await supabase.rpc('aditivo_excluir', { p_aditivo_id: id });
    if (error) throw error;
  },

  async enviar(id: string): Promise<string> {
    const { data, error } = await supabase.rpc('aditivo_enviar', { p_aditivo_id: id });
    if (error) throw error;
    return data;
  },

  async cancelarEnvio(id: string) {
    const { error } = await supabase.rpc('aditivo_cancelar_envio', { p_aditivo_id: id });
    if (error) throw error;
  },

  /** `null` = token que não existe. Roda sem login. */
  async ler(token: string): Promise<LinkAditivo | null> {
    const { data, error } = await supabase.rpc('aditivo_link_ler', { p_token: token });
    if (error) throw error;
    return (data as LinkAditivo | null) ?? null;
  },

  async responder(token: string, r: { aceitar: boolean; nome: string; documento?: string; motivo?: string }) {
    const { error } = await supabase.rpc('aditivo_link_responder', {
      p_token: token, p_aceitar: r.aceitar, p_nome: r.nome, p_documento: r.documento, p_motivo: r.motivo,
    });
    if (error) throw error;
  },

  /** O contrato que o aditivo altera, para o aviso de "edição fora do contrato". */
  async contratoDaObra(projetoId: string, propostaId?: string): Promise<{ numero: string; status: string } | null> {
    let q = supabase.from('contratos').select('numero, status, projeto_id, created_at').neq('status', 'Encerrado');
    q = propostaId ? q.or(`projeto_id.eq.${projetoId},proposta_id.eq.${propostaId}`) : q.eq('projeto_id', projetoId);
    const { data, error } = await q.order('created_at', { ascending: false });
    if (error) throw error;
    const c = (data ?? []).sort((a, b) => Number(b.projeto_id === projetoId) - Number(a.projeto_id === projetoId))[0];
    return c ? { numero: c.numero, status: c.status } : null;
  },
};
