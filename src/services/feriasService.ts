import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';

export interface Ferias {
  id: string;
  funcionarioId: string;
  aquisitivoInicio: string;
  inicio: string;
  dias: number;
  abonoDias: number;
  observacao: string | null;
}

/** Férias programadas/gozadas (§7.11). Admin e gestão escrevem; financeiro lê. */
export const feriasService = {
  async listar(): Promise<Ferias[]> {
    const linhas = await buscarTudo((de, ate) => supabase.from('ferias').select('*')
      .order('inicio', { ascending: false }).order('id').range(de, ate));
    return linhas.map((f) => ({
      id: f.id, funcionarioId: f.funcionario_id, aquisitivoInicio: f.aquisitivo_inicio, inicio: f.inicio,
      dias: f.dias, abonoDias: f.abono_dias, observacao: f.observacao,
    }));
  },

  async adicionar(f: Omit<Ferias, 'id'>): Promise<void> {
    const { data, error } = await supabase.from('ferias').insert({
      funcionario_id: f.funcionarioId, aquisitivo_inicio: f.aquisitivoInicio, inicio: f.inicio,
      dias: f.dias, abono_dias: f.abonoDias, observacao: f.observacao,
    }).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('programar férias'));
  },

  async remover(id: string): Promise<void> {
    const { data, error } = await supabase.from('ferias').delete().eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('remover férias'));
  },
};
