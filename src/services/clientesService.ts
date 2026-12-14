import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';
import { Cliente, TipoPessoa } from '../types';
import { composeEndereco } from '../utils/format';

function fromRow(row: {
  id: string; nome: string; tipo_pessoa: string | null; cpf: string | null; cnpj: string | null;
  telefone: string | null; email: string | null;
  logradouro: string | null; numero: string | null; bairro: string | null;
  cidade: string | null; cep: string | null; responsavel: string | null;
  observacoes: string | null;
}): Cliente {
  const tipoPessoa: TipoPessoa = row.tipo_pessoa === 'CPF' ? 'CPF' : 'CNPJ';
  const logradouro = row.logradouro ?? '';
  const numero = row.numero ?? '';
  const bairro = row.bairro ?? '';
  const cidade = row.cidade ?? '';
  const cep = row.cep ?? '';
  return {
    id: row.id,
    nome: row.nome,
    tipoPessoa,
    cpfCnpj: (tipoPessoa === 'CPF' ? row.cpf : row.cnpj) ?? '',
    telefone: row.telefone ?? '',
    email: row.email ?? '',
    logradouro,
    numero,
    bairro,
    cidade,
    cep,
    endereco: composeEndereco({ logradouro, numero, bairro, cidade, cep }),
    responsavel: tipoPessoa === 'CPF' ? '' : (row.responsavel ?? ''),
    observacoes: row.observacoes ?? '',
  };
}

export const clientesService = {
  async list(): Promise<Cliente[]> {
    const linhas = await buscarTudo((de, ate) =>
      supabase
        .from('clientes')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(de, ate)
    );
    return linhas.map(fromRow);
  },

  async add(cliente: Cliente): Promise<Cliente> {
    const { data, error } = await supabase
      .from('clientes')
      .insert({
        id: cliente.id,
        nome: cliente.nome,
        tipo_pessoa: cliente.tipoPessoa,
        cpf: cliente.tipoPessoa === 'CPF' ? cliente.cpfCnpj.trim() || null : null,
        cnpj: cliente.tipoPessoa === 'CNPJ' ? cliente.cpfCnpj.trim() || null : null,
        telefone: cliente.telefone,
        email: cliente.email,
        logradouro: cliente.logradouro,
        numero: cliente.numero,
        bairro: cliente.bairro,
        cidade: cliente.cidade,
        cep: cliente.cep,
        responsavel: cliente.responsavel,
        observacoes: cliente.observacoes,
      })
      .select()
      .single();
    if (error) throw error;
    return fromRow(data);
  },

  async update(cliente: Cliente): Promise<Cliente> {
    const { data, error } = await supabase
      .from('clientes')
      .update({
        nome: cliente.nome,
        tipo_pessoa: cliente.tipoPessoa,
        cpf: cliente.tipoPessoa === 'CPF' ? cliente.cpfCnpj.trim() || null : null,
        cnpj: cliente.tipoPessoa === 'CNPJ' ? cliente.cpfCnpj.trim() || null : null,
        telefone: cliente.telefone,
        email: cliente.email,
        logradouro: cliente.logradouro,
        numero: cliente.numero,
        bairro: cliente.bairro,
        cidade: cliente.cidade,
        cep: cliente.cep,
        responsavel: cliente.responsavel,
        observacoes: cliente.observacoes,
      })
      .eq('id', cliente.id)
      .select()
      .single();
    if (error) throw error;
    return fromRow(data);
  },

  async remove(id: string): Promise<void> {
    // As linhas de documento caem em cascata; os arquivos precisam ser lidos antes.
    const docs = await supabase.from('cliente_documentos').select('storage_path').eq('cliente_id', id);
    if (docs.error) throw docs.error;
    const { data, error } = await supabase.from('clientes').delete().eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('excluir clientes'));
    if (docs.data.length) {
      const { error: erroArquivo } = await supabase.storage.from('cliente-documentos').remove(docs.data.map((d) => d.storage_path));
      // Não relança: o cliente já saiu.
      if (erroArquivo) console.warn('Cliente excluído, mas há arquivos no bucket:', erroArquivo.message);
    }
  },
};
