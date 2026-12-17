import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';
import type { AlocacaoObra } from '../types';

type Linha = {
  id: string; funcionario_id: string; projeto_id: string; funcao_na_obra: string; percentual_alocacao: number;
  data_inicio: string; data_fim: string | null; situacao: 'Ativa' | 'Encerrada'; observacao: string | null;
};

const fromRow = (r: Linha): AlocacaoObra => ({
  id: r.id, funcionarioId: r.funcionario_id, projetoId: r.projeto_id, funcaoNaObra: r.funcao_na_obra,
  percentual: Number(r.percentual_alocacao), dataInicio: r.data_inicio, dataFim: r.data_fim ?? undefined,
  situacao: r.situacao, observacao: r.observacao ?? undefined,
});

const paraLinha = (a: Omit<AlocacaoObra, 'id'>) => ({
  funcionario_id: a.funcionarioId, projeto_id: a.projetoId, funcao_na_obra: a.funcaoNaObra.trim(),
  percentual_alocacao: a.percentual, data_inicio: a.dataInicio, data_fim: a.dataFim || null,
  situacao: a.situacao, observacao: a.observacao?.trim() || null,
});

/**
 * Alocação de pessoas em obras. Admin e gestão escrevem, financeiro lê; não há DELETE
 * (histórico) — encerrar é `situacao = 'Encerrada'` com `data_fim`.
 */
export const alocacaoService = {
  async listar(): Promise<AlocacaoObra[]> {
    const linhas = await buscarTudo((de, ate) => supabase.from('funcionario_alocacoes').select('*')
      .order('data_inicio', { ascending: false }).order('id').range(de, ate));
    return linhas.map(fromRow);
  },

  async adicionar(a: Omit<AlocacaoObra, 'id'>): Promise<void> {
    const { data, error } = await supabase.from('funcionario_alocacoes').insert(paraLinha(a)).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('alocar este colaborador'));
  },

  async atualizar(a: AlocacaoObra): Promise<void> {
    const { id, ...resto } = a;
    const { data, error } = await supabase.from('funcionario_alocacoes').update(paraLinha(resto)).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('alterar esta alocação'));
  },

  /** Encerra (não apaga): a pessoa deixa de contar a partir de `dataFim`. */
  async encerrar(id: string, dataFim: string): Promise<void> {
    const { data, error } = await supabase.from('funcionario_alocacoes')
      .update({ situacao: 'Encerrada', data_fim: dataFim }).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('encerrar esta alocação'));
  },
};
