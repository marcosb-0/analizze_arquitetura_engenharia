import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';

const BUCKET = 'holerites';

export interface Holerite { id: string; funcionarioId: string; storagePath: string }

/**
 * Holerite emitido pela contabilidade (§7.12): o app só guarda o PDF por
 * funcionário e competência. Só admin e financeiro (policy e bucket).
 * `competencia` aqui é `YYYY-MM`, como na folha; no banco é o dia 1 do mês.
 */
export const holeritesService = {
  async daCompetencia(competencia: string): Promise<Holerite[]> {
    const linhas = await buscarTudo((de, ate) => supabase.from('holerites').select('*')
      .eq('competencia', `${competencia}-01`).order('funcionario_id').range(de, ate));
    return linhas.map((h) => ({ id: h.id, funcionarioId: h.funcionario_id, storagePath: h.storage_path }));
  },

  /** Anexa (ou troca) o PDF da competência. Se a linha falhar, o arquivo enviado é apagado. */
  async anexar(funcionarioId: string, competencia: string, file: File, anterior?: Holerite): Promise<void> {
    if (file.type !== 'application/pdf') throw new Error('O holerite precisa ser um PDF.');
    const path = `${funcionarioId}/${competencia}_${Date.now()}.pdf`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: 'application/pdf' });
    if (upErr) throw upErr;
    try {
      // Troca: aponta a linha para o arquivo novo e só então apaga o velho, para não perder os dois.
      const { data, error } = anterior
        ? await supabase.from('holerites').update({ storage_path: path }).eq('id', anterior.id).select('id')
        : await supabase.from('holerites')
          .insert({ funcionario_id: funcionarioId, competencia: `${competencia}-01`, storage_path: path }).select('id');
      if (error) throw error;
      garantirEscrita(data, semPermissao('anexar holerites'));
    } catch (e) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw e;
    }
    if (anterior) await supabase.storage.from(BUCKET).remove([anterior.storagePath]);
  },

  async remover(h: Holerite): Promise<void> {
    const { data, error } = await supabase.from('holerites').delete().eq('id', h.id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('remover holerites'));
    await supabase.storage.from(BUCKET).remove([h.storagePath]);
  },

  async url(h: Holerite): Promise<string> {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(h.storagePath, 60 * 10);
    if (error) throw error;
    return data.signedUrl;
  },
};
