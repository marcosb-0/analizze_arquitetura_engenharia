import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';
import type { FotoMedicao } from '../types';

const BUCKET = 'rdo-fotos';

export type Clima = 'Ensolarado' | 'Nublado' | 'Chuvoso' | 'Impraticável';
export const CLIMAS: Clima[] = ['Ensolarado', 'Nublado', 'Chuvoso', 'Impraticável'];

export interface LinhaEfetivo { funcao: string; quantidade: number; tipo: 'Própria' | 'Terceirizada' }
export interface LinhaEquipamento { nome: string; quantidade: number }
export interface LinhaAtividade { descricao: string; etapaId: string | null }

export interface Rdo {
  id: string;
  data: string;
  climaManha: Clima | null;
  climaTarde: Clima | null;
  efetivo: LinhaEfetivo[];
  equipamentos: LinhaEquipamento[];
  atividades: LinhaAtividade[];
  ocorrencias: string;
  situacao: 'Rascunho' | 'Fechado';
  fechadoEm: string | null;
  fotos: (FotoMedicao & { id: string })[];
}

export type ConteudoRdo = Pick<Rdo, 'climaManha' | 'climaTarde' | 'efetivo' | 'equipamentos' | 'atividades' | 'ocorrencias'>;

const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** No banco a atividade guarda `etapa_id` (snake), como o resto da linha. */
const paraBanco = (c: ConteudoRdo) => ({
  clima_manha: c.climaManha,
  clima_tarde: c.climaTarde,
  efetivo: c.efetivo,
  equipamentos: c.equipamentos,
  atividades: c.atividades.map((a) => ({ descricao: a.descricao, etapa_id: a.etapaId })),
  ocorrencias: c.ocorrencias.trim() || null,
});

/** Diário de obra (plano-abertura-obra.md §7.8). O banco trava o fechado; aqui é só leitura e escrita. */
export const rdoService = {
  async daObra(projetoId: string): Promise<Rdo[]> {
    const linhas = await buscarTudo((de, ate) =>
      supabase.from('rdos').select('*').eq('projeto_id', projetoId)
        .order('data', { ascending: false }).order('id').range(de, ate));
    const ids = linhas.map((r) => r.id);
    const fotos = ids.length
      ? await buscarTudo((de, ate) => supabase.from('rdo_fotos').select('*').in('rdo_id', ids)
          .order('created_at').order('id').range(de, ate))
      : [];
    return linhas.map((r) => ({
      id: r.id,
      data: r.data,
      climaManha: r.clima_manha,
      climaTarde: r.clima_tarde,
      efetivo: lista<LinhaEfetivo>(r.efetivo),
      equipamentos: lista<LinhaEquipamento>(r.equipamentos),
      atividades: lista<{ descricao: string; etapa_id: string | null }>(r.atividades)
        .map((a) => ({ descricao: a.descricao, etapaId: a.etapa_id ?? null })),
      ocorrencias: r.ocorrencias ?? '',
      situacao: r.situacao,
      fechadoEm: r.fechado_em,
      fotos: fotos.filter((f) => f.rdo_id === r.id)
        .map((f) => ({ id: f.id, nome: f.legenda ?? f.storage_path.split('/').pop() ?? '', storagePath: f.storage_path })),
    }));
  },

  async criar(projetoId: string, data: string, c: ConteudoRdo): Promise<string> {
    const { data: linhas, error } = await supabase.from('rdos').insert({ projeto_id: projetoId, data, ...paraBanco(c) }).select('id');
    if (error) throw error;
    return garantirEscrita(linhas, semPermissao('criar o diário desta obra'))[0].id;
  },

  async salvar(id: string, c: ConteudoRdo): Promise<void> {
    const { data, error } = await supabase.from('rdos').update(paraBanco(c)).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('editar este RDO (fechado não muda)'));
  },

  async excluir(id: string): Promise<void> {
    const { data, error } = await supabase.from('rdos').delete().eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('excluir este RDO'));
  },

  async fechar(id: string): Promise<void> {
    const { error } = await supabase.rpc('rdo_fechar', { p_rdo_id: id });
    if (error) throw error;
  },

  /** Sobe a foto e grava a linha; se a linha for recusada, o arquivo enviado é apagado. */
  async adicionarFoto(projetoId: string, rdoId: string, file: File): Promise<void> {
    const path = `${projetoId}/${rdoId}/${Date.now()}_${file.name}`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file);
    if (upErr) throw upErr;
    const { data, error } = await supabase.from('rdo_fotos').insert({ rdo_id: rdoId, storage_path: path, legenda: file.name }).select('id');
    if (error || !data?.length) {
      await supabase.storage.from(BUCKET).remove([path]);
      if (error) throw error;
      throw new Error(semPermissao('anexar foto a este RDO'));
    }
  },

  async removerFoto(foto: { id: string; storagePath: string }): Promise<void> {
    const { data, error } = await supabase.from('rdo_fotos').delete().eq('id', foto.id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('tirar foto deste RDO'));
    // Só admin/gestão apagam o arquivo (policy do bucket); para o campo ele fica órfão, de propósito.
    await supabase.storage.from(BUCKET).remove([foto.storagePath]);
  },

  async fotoUrl(storagePath: string): Promise<string | null> {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 60 * 10);
    return error ? null : data.signedUrl;
  },
};
