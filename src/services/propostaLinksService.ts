import { supabase } from '../lib/supabaseClient';
import { DocumentoCongelado } from '../lib/documentoCongelado';

/** Situação do link agora, calculada no banco (`fn_proposta_link_situacao`). */
export type SituacaoLink = 'aberta' | 'aceita' | 'recusada' | 'substituida' | 'expirada' | 'encerrada';

export interface LinkPublico {
  documento: DocumentoCongelado;
  situacao: SituacaoLink;
  expiraEm: string;
  respondidoEm: string | null;
  aceiteNome: string | null;
}

/** O que a tela interna mostra do último link da proposta. */
export interface ResumoLink {
  token: string;
  createdAt: string;
  expiraEm: string;
  revogadoEm: string | null;
  resposta: 'aceita' | 'recusada' | null;
  respondidoEm: string | null;
  aceiteNome: string | null;
  aceiteDocumento: string | null;
  motivo: string | null;
}

export const urlDoLink = (token: string) => `${window.location.origin}/aceite/${token}`;

/** Link público de aceite da proposta (§7.2). */
export const propostaLinksService = {
  async criar(propostaId: string, documento: DocumentoCongelado): Promise<string> {
    const { data, error } = await supabase.rpc('proposta_link_criar', { p_proposta_id: propostaId, p_documento: documento });
    if (error) throw error;
    return data;
  },

  /** `null` = token que não existe. Roda sem login. */
  async ler(token: string): Promise<LinkPublico | null> {
    const { data, error } = await supabase.rpc('proposta_link_ler', { p_token: token });
    if (error) throw error;
    return (data as LinkPublico | null) ?? null;
  },

  async responder(token: string, r: { aceitar: boolean; nome: string; documento?: string; motivo?: string }): Promise<void> {
    const { error } = await supabase.rpc('proposta_link_responder', {
      p_token: token, p_aceitar: r.aceitar, p_nome: r.nome, p_documento: r.documento, p_motivo: r.motivo,
    });
    if (error) throw error;
  },

  async ultimo(propostaId: string): Promise<ResumoLink | null> {
    const { data, error } = await supabase
      .from('proposta_links')
      .select('token, created_at, expira_em, revogado_em, resposta, respondido_em, aceite_nome, aceite_documento, motivo')
      .eq('proposta_id', propostaId)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw error;
    const r = data?.[0];
    return r
      ? {
          token: r.token, createdAt: r.created_at, expiraEm: r.expira_em, revogadoEm: r.revogado_em, resposta: r.resposta,
          respondidoEm: r.respondido_em, aceiteNome: r.aceite_nome, aceiteDocumento: r.aceite_documento, motivo: r.motivo,
        }
      : null;
  },
};
