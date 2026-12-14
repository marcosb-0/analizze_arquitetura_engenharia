import { supabase } from '../lib/supabaseClient';
import { buscarTudo } from './paginacao';
import { garantirEscrita, semPermissao } from './escrita';
import { hojeISO } from '../lib/data';
import { lerComposicaoBdi, type ComposicaoBdi } from '../lib/bdi';
import { lerApresentacao, type ApresentacaoDocumento } from '../lib/apresentacaoProposta';
import {
  ItemRevisaoProposta, NovaProposta, Proposta, RevisaoProposta, SecaoRevisaoProposta,
} from '../types';

function fromRow(row: {
  id: string; numero: string; cliente_id: string; descricao: string; valor_estimado: number;
  valor_manual?: number;
  bdi_percentual: number; bdi_composicao?: unknown; bdi_visivel_pdf?: boolean; apresentacao_documento?: unknown;
  prazo_execucao_dias: number | null; data_validade: string | null;
  status: Proposta['status']; created_at?: string; data_envio?: string | null; motivo_rejeicao?: string | null;
  qtd_itens?: number; valor_itens?: number; valor_calculado?: number; qtd_secoes?: number;
  modalidade?: Proposta['modalidade'] | null; valor_itens_completo?: number;
  aditivo_obra_id?: string | null; aditivo_id?: string | null;
  aprovada_em?: string | null; aprovacao_forma?: Proposta['aprovacaoForma'] | null;
  tipo_obra?: Proposta['tipoObra'] | null; endereco_obra?: string | null; area_m2?: number | string | null;
  categoria_obra?: Proposta['categoriaObra'] | null; nome_obra?: string | null; endereco_obra_partes?: unknown;
}, revisoes: RevisaoProposta[]): Proposta {
  return {
    id: row.id,
    numero: row.numero,
    clienteId: row.cliente_id,
    descricao: row.descricao,
    valorEstimado: row.valor_estimado,
    valorManual: row.valor_manual ?? row.valor_estimado,
    bdiPercentual: row.bdi_percentual ?? 0,
    bdiComposicao: lerComposicaoBdi(row.bdi_composicao),
    bdiVisivelPdf: row.bdi_visivel_pdf ?? true,
    apresentacao: lerApresentacao(row.apresentacao_documento),
    qtdItens: row.qtd_itens ?? 0,
    valorItens: row.valor_itens ?? 0,
    valorCalculado: row.valor_calculado ?? row.valor_estimado,
    valorItensCompleto: row.valor_itens_completo ?? row.valor_itens ?? 0,
    modalidade: row.modalidade ?? undefined,
    // Contagem, e não o texto: a lista mostra dezenas de propostas e só precisa
    // saber se o descritivo existe. O texto chega por propostaSecoesService
    // quando a proposta é aberta.
    qtdSecoes: row.qtd_secoes ?? 0,
    prazoExecucaoDias: row.prazo_execucao_dias ?? undefined,
    dataValidade: row.data_validade ?? '',
    status: row.status,
    dataCriacao: row.created_at,
    dataEnvio: row.data_envio ?? undefined,
    motivoRejeicao: row.motivo_rejeicao ?? undefined,
    aprovadaEm: row.aprovada_em ?? undefined,
    aprovacaoForma: row.aprovacao_forma ?? undefined,
    revisoes,
    tipoObra: row.tipo_obra ?? undefined,
    enderecoObra: row.endereco_obra ?? undefined,
    areaM2: row.area_m2 == null ? undefined : Number(row.area_m2),
    categoriaObra: row.categoria_obra ?? undefined,
    nomeObra: row.nome_obra ?? undefined,
    enderecoObraPartes: (row.endereco_obra_partes ?? undefined) as Proposta['enderecoObraPartes'],
    aditivoObraId: row.aditivo_obra_id ?? undefined,
    aditivoId: row.aditivo_id ?? undefined,
  };
}

export const propostasService = {
  async list(): Promise<Proposta[]> {
    // v_propostas acrescenta a contagem e a soma dos itens — o que permite à
    // UI mostrar lado a lado o valor gravado e o total calculado dos itens.
    // Os snapshots de itens NÃO vêm aqui: são a maior tabela do conjunto (uma
    // cópia do orçamento por versão de cada proposta) e só o comparador de
    // versões precisa deles. Chegam por listRevisoes quando a proposta é
    // aberta. O cabeçalho da revisão vem, porque a linha do tempo o mostra.
    const [propostas, revisoes] = await Promise.all([
      buscarTudo((de, ate) =>
        supabase
          .from('v_propostas')
          .select('*')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(de, ate)
      ),
      // Uma linha por versão de cada proposta: some rápido. Truncada, a linha do
      // tempo de revisões de uma proposta antiga simplesmente não aparecia.
      buscarTudo((de, ate) =>
        supabase
          .from('revisoes_proposta')
          .select('*')
          .order('versao', { ascending: true })
          .order('id', { ascending: true })
          .range(de, ate)
      ),
    ]);

    const revisoesByProposta = new Map<string, RevisaoProposta[]>();
    for (const r of revisoes) {
      const list = revisoesByProposta.get(r.proposta_id) ?? [];
      list.push({
        id: r.id,
        versao: r.versao,
        data: r.data,
        valor: r.valor,
        valorItens: r.valor_itens ?? 0,
        bdiPercentual: r.bdi_percentual ?? 0,
        alteracoes: r.alteracoes ?? '',
        // Preenchidos por listRevisoes quando a proposta é aberta.
        itens: [],
        secoes: [],
      });
      revisoesByProposta.set(r.proposta_id, list);
    }

    return propostas.map((p) => fromRow(p, revisoesByProposta.get(p.id) ?? []));
  },

  /**
   * `numero` é omitido de propósito — o trigger trg_propostas_set_numero
   * atribui o próximo do ano. O `.select()` traz de volta o valor atribuído,
   * que é o único número confiável para exibir.
   */
  async add(proposta: NovaProposta): Promise<Proposta> {
    const { data, error } = await supabase
      .from('propostas')
      .insert({
        id: proposta.id,
        cliente_id: proposta.clienteId,
        descricao: proposta.descricao,
        // valor_estimado é derivado: trg_propostas_valor_inicial o espelha a
        // partir daqui, e daí em diante ele pertence aos itens.
        valor_manual: proposta.valorManual,
        bdi_percentual: proposta.bdiPercentual,
        // Com camadas, o trigger trg_proposta_bdi_composicao deriva o percentual.
        bdi_composicao: proposta.bdiComposicao ?? null,
        prazo_execucao_dias: proposta.prazoExecucaoDias ?? null,
        data_validade: proposta.dataValidade || null,
        status: proposta.status,
        // Só vai quando existe: proposta comum não depende da coluna.
        ...(proposta.tipoObra && { tipo_obra: proposta.tipoObra }),
        ...(proposta.enderecoObra && { endereco_obra: proposta.enderecoObra }),
        ...(proposta.areaM2 && { area_m2: proposta.areaM2 }),
        ...(proposta.categoriaObra && { categoria_obra: proposta.categoriaObra }),
        ...(proposta.nomeObra && { nome_obra: proposta.nomeObra }),
        ...(proposta.enderecoObraPartes && { endereco_obra_partes: { ...proposta.enderecoObraPartes } }),
        ...(proposta.aditivoObraId && { aditivo_obra_id: proposta.aditivoObraId }),
      })
      .select()
      .single();
    if (error) throw error;
    return fromRow(data, []);
  },

  async vincularAditivo(id: string, aditivoId: string): Promise<void> {
    const { data, error } = await supabase.from('propostas').update({ aditivo_id: aditivoId }).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('editar este orçamento'));
  },

  /**
   * Edição do cabeçalho comercial. Existe porque a criação passou a pedir só
   * cliente e escopo: valor, BDI, prazo e validade são descobertos depois, e
   * uma proposta duplicada nasce precisando exatamente disso.
   *
   * `valor_estimado` fica de fora de propósito — é derivado. O que se escreve
   * é `valor_manual`, e o trigger decide se ele vale (sem itens) ou se quem
   * manda é o orçamento. A releitura pela view devolve os dois já conciliados.
   */
  async update(id: string, patch: {
    clienteId: string;
    descricao: string;
    valorManual: number;
    bdiPercentual: number;
    prazoExecucaoDias?: number;
    dataValidade: string;
    // Ausente = não mexe; `null` limpa.
    tipoObra?: Proposta['tipoObra'] | null;
    enderecoObra?: string | null;
    areaM2?: number | null;
    categoriaObra?: Proposta['categoriaObra'] | null;
    nomeObra?: string | null;
    enderecoObraPartes?: Proposta['enderecoObraPartes'] | null;
  }): Promise<Proposta> {
    const { data: alteradas, error } = await supabase
      .from('propostas')
      .update({
        cliente_id: patch.clienteId,
        descricao: patch.descricao,
        valor_manual: patch.valorManual,
        bdi_percentual: patch.bdiPercentual,
        prazo_execucao_dias: patch.prazoExecucaoDias ?? null,
        data_validade: patch.dataValidade || null,
        ...(patch.tipoObra !== undefined && { tipo_obra: patch.tipoObra }),
        ...(patch.enderecoObra !== undefined && { endereco_obra: patch.enderecoObra }),
        ...(patch.areaM2 !== undefined && { area_m2: patch.areaM2 }),
        ...(patch.categoriaObra !== undefined && { categoria_obra: patch.categoriaObra }),
        ...(patch.nomeObra !== undefined && { nome_obra: patch.nomeObra }),
        ...(patch.enderecoObraPartes !== undefined && { endereco_obra_partes: patch.enderecoObraPartes && { ...patch.enderecoObraPartes } }),
      })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    garantirEscrita(alteradas, semPermissao('editar esta proposta'));

    const { data, error: readError } = await supabase
      .from('v_propostas')
      .select('*')
      .eq('id', id)
      .single();
    if (readError) throw readError;
    return fromRow(data, []);
  },

  /**
   * A mudança de status carrega os marcos do ciclo comercial. `data_envio` só
   * é gravada na primeira ida para Enviada — reenviar não deve reiniciar a
   * contagem de quanto tempo o cliente está com a proposta.
   */
  async updateStatus(
    id: string,
    status: Proposta['status'],
    extras: { dataEnvioAtual?: string; motivoRejeicao?: string; statusAnterior?: Proposta['status'] } = {}
  ): Promise<Pick<Proposta, 'dataEnvio' | 'motivoRejeicao' | 'aprovadaEm' | 'aprovacaoForma'>> {
    const patch: {
      status: Proposta['status'];
      data_envio?: string;
      // Sair de Rejeitada apaga o motivo: manter um texto de recusa numa
      // proposta que voltou para a mesa confundiria mais do que informaria.
      motivo_rejeicao: string | null;
    } = {
      status,
      motivo_rejeicao: status === 'Rejeitada' || status === 'Cancelada' ? extras.motivoRejeicao ?? null : null,
    };

    if (status === 'Enviada' && !extras.dataEnvioAtual) patch.data_envio = hojeISO();

    // Só grava se a proposta ainda está como a tela mostrava: o cliente pode ter
    // respondido pelo link enquanto ela estava aberta.
    let escrita = supabase.from('propostas').update(patch).eq('id', id);
    if (extras.statusAnterior) escrita = escrita.eq('status', extras.statusAnterior);
    const { data, error } = await escrita.select('data_envio, motivo_rejeicao, aprovada_em, aprovacao_forma').maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error('A situação desta proposta mudou (o cliente pode ter respondido) ou você não tem permissão. Recarregue a página.');
    }
    return {
      dataEnvio: data.data_envio ?? undefined,
      motivoRejeicao: data.motivo_rejeicao ?? undefined,
      aprovadaEm: data.aprovada_em ?? undefined,
      aprovacaoForma: data.aprovacao_forma ?? undefined,
    };
  },

  /** Como o BDI aparece no documento impresso. Não altera nenhum valor. */
  async updateBdiVisivelPdf(id: string, visivel: boolean): Promise<void> {
    const { data, error } = await supabase
      .from('propostas')
      .update({ bdi_visivel_pdf: visivel })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('alterar a exibição do BDI'));
  },

  /** O que o documento impresso mostra. Grava o objeto inteiro; não altera valor. */
  async updateApresentacao(id: string, apresentacao: ApresentacaoDocumento): Promise<void> {
    const { data, error } = await supabase
      .from('propostas')
      .update({ apresentacao_documento: { ...apresentacao } })
      .eq('id', id)
      .select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('alterar a apresentação da proposta'));
  },

  /** Uma proposta pelo id, para trazer ao estado o que o servidor acabou de criar. */
  async get(id: string): Promise<Proposta> {
    const { data, error } = await supabase.from('v_propostas').select('*').eq('id', id).single();
    if (error) throw error;
    return fromRow(data, []);
  },

  /** Nova proposta em Elaboração com o mesmo orçamento. Devolve o id criado. */
  async duplicar(id: string, descricao?: string): Promise<string> {
    const { data, error } = await supabase.rpc('fn_duplicar_proposta', {
      p_proposta_id: id,
      p_descricao: descricao ?? null,
    });
    if (error) throw error;
    return data as string;
  },

  /**
   * Mudar o BDI dispara o recálculo de valor_estimado no banco (trigger
   * trg_proposta_bdi_sync) quando a proposta tem itens. Devolve o valor
   * recalculado para o estado local não precisar adivinhar.
   */
  async updateBdi(
    id: string, bdiPercentual: number, composicao?: ComposicaoBdi | null,
  ): Promise<{ valorEstimado: number; valorCalculado: number; bdiPercentual: number }> {
    // `composicao` ausente = só o percentual (recusado pelo banco se a proposta é
    // composta); `null` = volta ao percentual direto; objeto = o banco deriva.
    const patch = composicao === undefined
      ? { bdi_percentual: bdiPercentual }
      : { bdi_percentual: bdiPercentual, bdi_composicao: composicao };
    const { data: alteradas, error } = await supabase
      .from('propostas').update(patch).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(alteradas, semPermissao('alterar o BDI desta proposta'));

    const { data, error: readError } = await supabase
      .from('v_propostas')
      .select('valor_estimado, valor_calculado, bdi_percentual')
      .eq('id', id)
      .single();
    if (readError) throw readError;
    return { valorEstimado: data.valor_estimado, valorCalculado: data.valor_calculado, bdiPercentual: data.bdi_percentual };
  },

  /**
   * Grava a modalidade de contratação. O trigger `trg_proposta_bdi_sync` refaz
   * `valor_estimado` — na "só mão de obra" o material sai do valor —, então o
   * chamador recarrega os totais em seguida.
   */
  async updateModalidade(id: string, modalidade: NonNullable<Proposta['modalidade']>): Promise<void> {
    const { data, error } = await supabase
      .from('propostas').update({ modalidade }).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('alterar a modalidade desta proposta'));
  },

  /** Total dos itens + BDI, para refletir no estado local após mexer nos itens. */
  async refreshTotais(id: string): Promise<{
    valorEstimado: number; valorManual: number; valorItens: number; valorCalculado: number; qtdItens: number;
    valorItensCompleto: number;
  }> {
    const { data, error } = await supabase
      .from('v_propostas')
      .select('valor_estimado, valor_manual, valor_itens, valor_calculado, qtd_itens, valor_itens_completo')
      .eq('id', id)
      .single();
    if (error) throw error;
    return {
      valorEstimado: data.valor_estimado,
      // Muda quando uma revisão de proposta sem itens redefine o valor digitado.
      valorManual: data.valor_manual,
      valorItens: data.valor_itens,
      valorCalculado: data.valor_calculado,
      qtdItens: data.qtd_itens,
      valorItensCompleto: data.valor_itens_completo,
    };
  },

  async remove(id: string): Promise<void> {
    const { data: linkedProjeto, error: checkError } = await supabase
      .from('projetos')
      .select('id')
      .eq('proposta_id', id)
      .limit(1);
    if (checkError) throw checkError;
    if (linkedProjeto && linkedProjeto.length > 0) {
      throw new Error('Esta proposta já foi convertida em obra e não pode ser excluída.');
    }

    // Mesma checagem para o contrato, pelo mesmo motivo e com uma diferença: a
    // do projeto é só mensagem (a FK lá é `set null`), esta duplica uma regra
    // que o banco JÁ impõe — `contratos.proposta_id` é `on delete restrict`
    // desde 20260812100000. Sem ela o usuário veria a violação de chave crua.
    const { data: linkedContrato, error: contratoError } = await supabase
      .from('contratos')
      .select('numero')
      .eq('proposta_id', id)
      .limit(1);
    if (contratoError) throw contratoError;
    if (linkedContrato && linkedContrato.length > 0) {
      throw new Error(
        `Esta proposta gerou o contrato ${linkedContrato[0].numero} e não pode ser excluída.`
      );
    }

    const { data, error } = await supabase.from('propostas').delete().eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('excluir propostas'));
  },

  /**
   * Revisões de uma proposta, com o snapshot de itens E do descritivo de cada
   * versão. As seções entraram em 20260810100002: antes disso, uma revisão que
   * mexia só no texto congelava um estado idêntico ao da versão anterior.
   */
  async listRevisoes(propostaId: string): Promise<RevisaoProposta[]> {
    const { data: revisoes, error } = await supabase
      .from('revisoes_proposta')
      .select('*')
      .eq('proposta_id', propostaId)
      .order('versao', { ascending: true });
    if (error) throw error;
    if (!revisoes || revisoes.length === 0) return [];

    const ids = revisoes.map((r) => r.id);
    const [
      { data: itens, error: itensError },
      { data: secoes, error: secoesError },
    ] = await Promise.all([
      supabase
        .from('itens_revisao_proposta')
        .select('*')
        .in('revisao_id', ids)
        .order('ordem', { ascending: true }),
      supabase
        .from('secoes_revisao_proposta')
        .select('*')
        .in('revisao_id', ids)
        .order('posicao', { ascending: true })
        .order('ordem', { ascending: true }),
    ]);
    if (itensError) throw itensError;
    if (secoesError) throw secoesError;

    const secoesByRevisao = new Map<string, SecaoRevisaoProposta[]>();
    for (const s of secoes ?? []) {
      const list = secoesByRevisao.get(s.revisao_id) ?? [];
      list.push({ titulo: s.titulo, corpo: s.corpo, posicao: s.posicao, ordem: s.ordem });
      secoesByRevisao.set(s.revisao_id, list);
    }

    const itensByRevisao = new Map<string, ItemRevisaoProposta[]>();
    for (const i of itens ?? []) {
      const list = itensByRevisao.get(i.revisao_id) ?? [];
      list.push({
        catalogoInsumoId: i.catalogo_insumo_id ?? undefined,
        descricao: i.descricao,
        unidade: i.unidade,
        categoria: i.categoria,
        quantidade: i.quantidade,
        precoUnitario: i.preco_unitario,
        total: i.total,
        ordem: i.ordem,
      });
      itensByRevisao.set(i.revisao_id, list);
    }

    return revisoes.map((r) => ({
      id: r.id,
      versao: r.versao,
      data: r.data,
      valor: r.valor,
      valorItens: r.valor_itens ?? 0,
      bdiPercentual: r.bdi_percentual ?? 0,
      alteracoes: r.alteracoes ?? '',
      itens: itensByRevisao.get(r.id) ?? [],
      secoes: secoesByRevisao.get(r.id) ?? [],
    }));
  },

  /**
   * Congela o orçamento vigente como uma nova versão. A numeração da versão, o
   * total e a cópia dos itens são responsabilidade da RPC — calcular a versão
   * no cliente esbarrava na unique (proposta_id, versao), e um total calculado
   * aqui divergiria do que o trigger grava em valor_estimado.
   *
   * `valor` só é usado quando a proposta não tem itens; com itens, quem manda
   * é o orçamento.
   */
  async addRevision(propostaId: string, alteracoes: string, valor?: number): Promise<void> {
    const { error } = await supabase.rpc('fn_registrar_revisao_proposta', {
      p_proposta_id: propostaId,
      p_alteracoes: alteracoes,
      p_valor: valor ?? null,
      // O banco roda em UTC; o dia que interessa é o de quem está registrando.
      p_data: hojeISO(),
    });
    if (error) throw error;
  },
};
