import { supabase } from '../lib/supabaseClient';
import { garantirEscrita, semPermissao } from './escrita';
import { buscarTudo } from './paginacao';
import {
  InsumoCatalogo,
  NovoInsumoCatalogo, CotacaoFornecedor, PontoHistoricoPreco, ComponenteComposicao,
  LinhaComposicaoExpandida, AgregadosComposicao, LinhaHH, GrupoCatalogo,
} from '../types';
import { normalizaBusca } from '../lib/preco';
import { padronizarDescricao } from '../lib/catalogo/descricao';
import { LIMIAR_PARECIDO, palavras, similaridade } from '../lib/catalogo/parecidos';
import { lerResumo, type ResumoCatalogo, type ResumoCatalogoJson } from '../lib/catalogo/resumo';

/**
 * Catálogo de insumos.
 *
 * Duas mudanças estruturais em relação à versão anterior:
 *
 * 1. A listagem é PAGINADA e não traz mais o histórico de preços. Antes, cada
 *    montagem da tela puxava três tabelas inteiras sem limite — e o PostgREST
 *    corta em 1000 linhas SEM erro, o que truncava a série histórica em
 *    silêncio e desenhava gráficos errados. O histórico agora vem sob demanda,
 *    por insumo, em `carregarDetalhe`.
 *
 * 2. Nada aqui escreve em catalogo_historico_precos. A trigger
 *    trg_log_preco_catalogo grava a série a cada mudança de preco_referencia,
 *    de modo que nenhum caminho de escrita consegue pular o histórico.
 *
 * 3. Composição não tem preço próprio. `preco_referencia` de um item com
 *    componentes é SEMPRE recalculado pelo banco (Σ coeficiente × preço, com
 *    composições auxiliares expandidas até as folhas). Toda função daqui que
 *    mexe em componente relê a composição do servidor em vez de calcular o
 *    preço novo no cliente — duas contas paralelas divergiriam na primeira
 *    diferença de arredondamento.
 */

/** Teto por página. O PostgREST corta em 1000 de qualquer jeito; ser explícito evita truncamento invisível. */
export const CATALOGO_PAGINA = 60;

type LinhaCatalogo = {
  // `codigo` é obrigatório aqui e não opcional como os derivados abaixo: ele é
  // coluna da TABELA, então vem tanto da view quanto do retorno de um insert.
  id: string; codigo: string; descricao: string; unidade: string; preco_referencia: number;
  categoria: InsumoCatalogo['categoria']; tipo_item: InsumoCatalogo['tipoItem'];
  preco_fonte: InsumoCatalogo['precoFonte']; fornecedor_padrao_id: string | null; composicao: string | null;
  aplicacao: string | null; ativo: boolean; data_atualizacao_preco: string;
  // `grupo_id` é da tabela; `grupo_nome` só existe na view.
  grupo_id: string | null; grupo_nome?: string | null;
  obras_utilizando?: number; pontos_historico?: number;
  qtd_componentes?: number; usado_em_composicoes?: number; tem_componente_inativo?: boolean;
  // Cadeia de preço resolvida no banco (fn_preco_vigente). Opcionais porque
  // nem toda leitura vem de v_catalogo_insumos — o retorno de um insert em
  // catalogo_insumos traz só as colunas da tabela.
  preco_vigente?: number; preco_nivel?: InsumoCatalogo['precoNivel'];
  preco_fonte_efetiva?: InsumoCatalogo['precoFonteEfetiva'];
  preco_fornecedor_id?: string | null; preco_data_origem?: string | null;
  preco_dias_idade?: number | null;
};

type LinhaComponente = {
  id: string; composicao_id: string; insumo_id: string; coeficiente: number;
  observacao: string | null; insumo_descricao: string; insumo_unidade: string;
  insumo_categoria: InsumoCatalogo['categoria']; insumo_tipo_item: InsumoCatalogo['tipoItem'];
  insumo_preco_referencia: number;
  insumo_ativo: boolean;
  // Preço vigente do filho e sua procedência (20260810120000). `custo_total`
  // é calculado sobre `insumo_preco_vigente`, nunca sobre o de referência.
  insumo_preco_vigente: number;
  insumo_preco_nivel: NonNullable<InsumoCatalogo['precoNivel']>;
  insumo_preco_fonte: NonNullable<InsumoCatalogo['precoFonteEfetiva']>;
  custo_total: number;
};

function componenteFromRow(row: LinhaComponente): ComponenteComposicao {
  return {
    id: row.id,
    composicaoId: row.composicao_id,
    insumoId: row.insumo_id,
    coeficiente: row.coeficiente,
    observacao: row.observacao ?? undefined,
    insumoDescricao: row.insumo_descricao,
    insumoUnidade: row.insumo_unidade,
    insumoCategoria: row.insumo_categoria,
    insumoTipoItem: row.insumo_tipo_item,
    insumoPrecoReferencia: row.insumo_preco_referencia,
    insumoAtivo: row.insumo_ativo,
    insumoPrecoVigente: row.insumo_preco_vigente,
    insumoPrecoNivel: row.insumo_preco_nivel,
    insumoPrecoFonte: row.insumo_preco_fonte,
    custoTotal: row.custo_total,
  };
}

function fromRow(
  row: LinhaCatalogo,
  cotacoesFornecedores: CotacaoFornecedor[] = [],
  historicoPrecos: PontoHistoricoPreco[] = []
): InsumoCatalogo {
  return {
    id: row.id,
    codigo: row.codigo,
    descricao: row.descricao,
    unidade: row.unidade,
    precoReferencia: row.preco_referencia,
    categoria: row.categoria,
    tipoItem: row.tipo_item,
    precoFonte: row.preco_fonte,
    fornecedorPadraoId: row.fornecedor_padrao_id ?? undefined,
    composicao: row.composicao ?? undefined,
    aplicacao: row.aplicacao ?? undefined,
    grupoId: row.grupo_id ?? undefined,
    grupoNome: row.grupo_nome ?? undefined,
    ativo: row.ativo,
    dataAtualizacaoPreco: row.data_atualizacao_preco,
    historicoPrecos,
    cotacoesFornecedores,
    obrasUtilizando: row.obras_utilizando ?? 0,
    pontosHistorico: row.pontos_historico ?? 0,
    qtdComponentes: row.qtd_componentes ?? 0,
    usadoEmComposicoes: row.usado_em_composicoes ?? 0,
    temComponenteInativo: row.tem_componente_inativo ?? false,
    // Cadeia resolvida no banco. O fallback para `preco_referencia` cobre as
    // leituras que não vêm da view (ex.: retorno de um insert em
    // catalogo_insumos), onde estas colunas não existem.
    precoVigente: row.preco_vigente ?? row.preco_referencia,
    precoNivel: row.preco_nivel ?? 4,
    precoFonteEfetiva: row.preco_fonte_efetiva ?? 'Referência',
    precoFornecedorId: row.preco_fornecedor_id ?? undefined,
    precoDataOrigem: row.preco_data_origem ?? undefined,
    precoDiasIdade: row.preco_dias_idade ?? undefined,
  };
}

function cotacaoFromRow(c: {
  id: string; fornecedor_id: string; preco_unitario: number; data_cotacao: string;
  prazo_entrega_dias: number | null; observacao: string | null; validade_dias: number; ativa: boolean;
}): CotacaoFornecedor {
  return {
    id: c.id,
    fornecedorId: c.fornecedor_id,
    precoUnitario: c.preco_unitario,
    dataCotacao: c.data_cotacao,
    prazoEntregaDias: c.prazo_entrega_dias ?? undefined,
    observacao: c.observacao ?? undefined,
    validadeDias: c.validade_dias,
    ativa: c.ativa,
  };
}

/** Retorno de `usos` — os quatro primeiros contadores bloqueiam a exclusão. */
export type UsosInsumo = {
  descricao: string;
  itensOrcamento: number;
  insumosProjeto: number;
  itensProposta: number;
  emComposicoes: number;
  cotacoes: number;
  pontosHistorico: number;
  componentes: number;
  podeExcluir: boolean;
};

/** O que foi apagado em cascata junto com o insumo. */
export type ResultadoExclusao = {
  descricao: string;
  cotacoes: number;
  pontosHistorico: number;
  componentes: number;
};

/** Colunas por onde a tabela do catálogo pode ordenar. */
export type OrdemCatalogo = 'descricao' | 'preco_referencia' | 'categoria' | 'unidade';

/**
 * O que muda de uma vez quando se mexe num componente. Ver `estadoDaComposicao`.
 * `agregados` é opcional porque composição sem componentes não tem HH nem
 * quebra por categoria — e é exatamente esse o estado logo após remover o
 * último componente.
 */
export type EstadoComposicao = {
  componentes: ComponenteComposicao[];
  composicao: InsumoCatalogo;
  arvore: LinhaComposicaoExpandida[];
  agregados?: AgregadosComposicao;
};

export type FiltroCatalogo = {
  busca?: string;
  categoria?: InsumoCatalogo['categoria'];
  /** Insumo simples × composição. Sem isto não dá para listar só composições. */
  tipoItem?: InsumoCatalogo['tipoItem'];
  /** Tipo de serviço (catalogo_grupos). */
  grupoId?: string;
  /** Só os itens sem grupo — o ramo "Sem grupo" da árvore de grupos. */
  semGrupo?: boolean;
  /** undefined = todos; true = só ativos; false = só inativos. */
  ativo?: boolean;
  pagina?: number;
  /**
   * Ordenação vai ao SERVIDOR, não ao array em memória. A paginação é
   * server-side (60 por página): ordenar só a página exibida daria uma lista
   * que muda de ordem a cada página, o que é pior do que não ordenar.
   */
  ordenarPor?: OrdemCatalogo;
  asc?: boolean;
};

export const catalogoService = {
  /**
   * Página do catálogo + as cotações vigentes DOS ITENS DESTA PÁGINA (não do
   * catálogo inteiro), para o card já conseguir mostrar o melhor preço.
   */
  async list(filtro: FiltroCatalogo = {}): Promise<{ itens: InsumoCatalogo[]; total: number }> {
    const pagina = filtro.pagina ?? 0;
    const de = pagina * CATALOGO_PAGINA;

    // Desempate por `descricao`: sem uma segunda chave, ordenar por categoria
    // ou unidade deixa a ordem dentro do grupo à mercê do plano de execução, e
    // linhas trocam de página entre uma requisição e outra.
    const coluna = filtro.ordenarPor ?? 'descricao';
    const asc = filtro.asc ?? true;
    let query = supabase
      .from('v_catalogo_insumos')
      .select('*', { count: 'exact' })
      .order(coluna, { ascending: asc })
      .range(de, de + CATALOGO_PAGINA - 1);
    if (coluna !== 'descricao') query = query.order('descricao', { ascending: true });

    // `busca` é normalizada por trigger no banco (minúscula, sem acento); o
    // termo precisa passar pela mesma normalização ou "concreto"/"cerâmica"
    // deixam de casar. Índice trigram cobre o ilike.
    const termo = normalizaBusca(filtro.busca ?? '');
    if (termo) query = query.ilike('busca', `%${termo}%`);
    if (filtro.categoria) query = query.eq('categoria', filtro.categoria);
    if (filtro.tipoItem) query = query.eq('tipo_item', filtro.tipoItem);
    if (filtro.grupoId) query = query.eq('grupo_id', filtro.grupoId);
    else if (filtro.semGrupo) query = query.is('grupo_id', null);
    if (filtro.ativo !== undefined) query = query.eq('ativo', filtro.ativo);

    const { data, error, count } = await query;
    if (error) throw error;
    if (!data || data.length === 0) return { itens: [], total: count ?? 0 };

    const ids = data.map((i) => i.id);
    // HH e quebra por categoria só existem para composição povoada: sem o filtro,
    // uma página de insumos simples dispararia uma RPC recursiva para nada.
    const idsComposicao = data
      .filter((i) => i.tipo_item === 'Composicao' && (i.qtd_componentes ?? 0) > 0)
      .map((i) => i.id);
    // Em paralelo: as duas leituras só dependem da página, não uma da outra.
    const [{ data: cotacoes, error: cotacoesError }, agregados] = await Promise.all([
      supabase.from('v_cotacoes_atuais').select('*').in('catalogo_id', ids),
      this.agregadosComposicao(idsComposicao),
    ]);
    if (cotacoesError) throw cotacoesError;

    const cotacoesPorInsumo = new Map<string, CotacaoFornecedor[]>();
    for (const c of cotacoes ?? []) {
      const lista = cotacoesPorInsumo.get(c.catalogo_id) ?? [];
      lista.push(cotacaoFromRow(c));
      cotacoesPorInsumo.set(c.catalogo_id, lista);
    }

    const itens = data.map((i) => fromRow(i, cotacoesPorInsumo.get(i.id) ?? []));
    for (const item of itens) {
      const a = agregados.get(item.id);
      if (a) item.agregados = a;
    }

    return { itens, total: count ?? data.length };
  },

  /**
   * HH e custo por categoria de várias composições numa requisição só.
   *
   * Em lote porque os dois consumidores são a listagem (até 60 ids) e a área de
   * trabalho (1 id). Uma chamada por linha seria o clássico N+1 numa RPC que
   * expande árvore recursivamente.
   */
  async agregadosComposicao(ids: string[]): Promise<Map<string, AgregadosComposicao>> {
    const mapa = new Map<string, AgregadosComposicao>();
    if (ids.length === 0) return mapa;
    const { data, error } = await supabase.rpc('catalogo_composicao_agregados', { p_ids: ids });
    if (error) throw error;
    for (const a of data ?? []) {
      mapa.set(a.composicao_id, {
        composicaoId: a.composicao_id,
        custoTotal: a.custo_total,
        hhPorUnidade: a.hh_por_unidade,
        hhForaDeHora: a.hh_fora_de_hora,
        custoMaoDeObra: a.custo_mao_de_obra,
        custoMaterial: a.custo_material,
        custoEquipamento: a.custo_equipamento,
        custoServico: a.custo_servico,
        custoTaxa: a.custo_taxa,
        qtdFolhas: a.qtd_folhas,
        folhasSemPreco: a.folhas_sem_preco,
        folhasInativas: a.folhas_inativas,
        profundidade: a.profundidade,
      });
    }
    return mapa;
  },

  /**
   * Árvore analítica de UMA composição, expandida até as folhas.
   *
   * O servidor já devolve na ordem de travessia (cada pai colado nos filhos),
   * então a tela nunca precisa reordenar — só decidir o que está recolhido.
   */
  async composicaoExpandida(id: string): Promise<LinhaComposicaoExpandida[]> {
    const { data, error } = await supabase.rpc('catalogo_composicao_expandida', { p_id: id });
    if (error) throw error;
    return (data ?? []).map((l) => ({
      nivel: l.nivel,
      ordem: l.ordem,
      caminho: l.caminho,
      componenteId: l.componente_id,
      paiId: l.pai_id,
      insumoId: l.insumo_id,
      codigo: l.codigo,
      descricao: l.descricao,
      unidade: l.unidade,
      categoria: l.categoria,
      tipoItem: l.tipo_item,
      ativo: l.ativo,
      observacao: l.observacao ?? undefined,
      coeficiente: l.coeficiente,
      coefAcumulado: l.coef_acumulado,
      ehFolha: l.eh_folha,
      ehHora: l.eh_hora,
      precoUnitario: l.preco_unitario,
      precoNivel: l.preco_nivel,
      precoFonte: l.preco_fonte,
      custo: l.custo,
    }));
  },

  /** Mão de obra da composição por cargo, com quem está na folha para cada um. */
  async hhComposicao(id: string): Promise<LinhaHH[]> {
    const { data, error } = await supabase.rpc('catalogo_composicao_hh', { p_id: id });
    if (error) throw error;
    return (data ?? []).map((l) => ({
      insumoId: l.insumo_id,
      descricao: l.descricao,
      unidade: l.unidade,
      ehHora: l.eh_hora,
      coefAcumulado: l.coef_acumulado,
      precoUnitario: l.preco_unitario,
      precoFonte: l.preco_fonte,
      custo: l.custo,
      funcionariosVinculados: l.funcionarios_vinculados,
    }));
  },

  /**
   * Série histórica + todas as cotações (inclusive as desativadas) de UM insumo.
   * Só é carregado ao abrir o detalhe — é o que evita arrastar a base inteira.
   *
   * `incluirComponentes` só é ligado para composição: buscar a lista para um
   * insumo simples é uma ida ao servidor que volta vazia por construção.
   */
  async carregarDetalhe(insumoId: string, incluirComponentes = false): Promise<{
    historicoPrecos: PontoHistoricoPreco[];
    cotacoes: CotacaoFornecedor[];
    componentes: ComponenteComposicao[];
  }> {
    const componentes = incluirComponentes ? await this.listarComponentes(insumoId) : [];
    const [{ data: historico, error: histError }, { data: cotacoes, error: cotError }] = await Promise.all([
      supabase
        .from('catalogo_historico_precos')
        .select('*')
        .eq('catalogo_id', insumoId)
        .order('data', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('cotacoes_fornecedores')
        .select('*')
        .eq('catalogo_id', insumoId)
        .order('data_cotacao', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);
    if (histError) throw histError;
    if (cotError) throw cotError;

    return {
      historicoPrecos: (historico ?? []).map((h) => ({ data: h.data, preco: h.preco, fonte: h.fonte })),
      cotacoes: (cotacoes ?? []).map(cotacaoFromRow),
      componentes,
    };
  },

  async add(item: NovoInsumoCatalogo): Promise<InsumoCatalogo> {
    const { data, error } = await supabase
      .from('catalogo_insumos')
      .insert({
        id: item.id,
        descricao: padronizarDescricao(item.descricao),
        unidade: item.unidade,
        preco_referencia: item.precoReferencia,
        categoria: item.categoria,
        tipo_item: item.tipoItem,
        preco_fonte: item.precoFonte,
        fornecedor_padrao_id: item.fornecedorPadraoId,
        composicao: item.composicao,
        aplicacao: item.aplicacao,
        grupo_id: item.grupoId ?? null,
        ativo: item.ativo,
        data_atualizacao_preco: item.dataAtualizacaoPreco,
      })
      .select()
      .single();
    if (error) throw error;
    // O primeiro ponto do histórico é gravado pela trigger — não replicamos aqui.
    return fromRow(data);
  },

  /**
   * Edição completa. Se `preco_referencia` mudar, a trigger no banco acrescenta
   * o ponto ao histórico e atualiza `data_atualizacao_preco` — por isso a data
   * não é enviada: quem manda é o servidor.
   */
  async update(item: InsumoCatalogo): Promise<InsumoCatalogo> {
    const { data, error } = await supabase
      .from('catalogo_insumos')
      .update({
        descricao: padronizarDescricao(item.descricao),
        unidade: item.unidade,
        preco_referencia: item.precoReferencia,
        categoria: item.categoria,
        tipo_item: item.tipoItem,
        preco_fonte: item.precoFonte,
        fornecedor_padrao_id: item.fornecedorPadraoId ?? null,
        composicao: item.composicao ?? null,
        aplicacao: item.aplicacao ?? null,
        grupo_id: item.grupoId ?? null,
        ativo: item.ativo,
      })
      .eq('id', item.id)
      .select()
      .single();
    if (error) throw error;
    return fromRow(data, item.cotacoesFornecedores, item.historicoPrecos);
  },

  /**
   * Soft-delete, e o caminho padrão de saída: apagar um insumo usado zerava
   * itens_orcamento.catalogo_insumo_id (FK on delete set null) e destruía a
   * procedência de todo orçamento que veio dele.
   */
  async setAtivo(id: string, ativo: boolean): Promise<void> {
    const { data, error } = await supabase
      .from('catalogo_insumos').update({ ativo }).eq('id', id).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('ativar ou desativar insumos do catálogo'));
  },

  /**
   * Onde o insumo está sendo usado. Chamado ao abrir a confirmação de exclusão,
   * para o diálogo dizer o que vai junto (histórico, cotações) ou por que está
   * bloqueado — em vez de oferecer um botão que falha depois do clique.
   */
  async usos(id: string): Promise<UsosInsumo> {
    const { data, error } = await supabase.rpc('catalogo_usos_insumo', { p_id: id });
    if (error) throw error;
    if (!data) throw new Error('Não foi possível verificar os usos deste insumo.');
    return {
      descricao: data.descricao,
      itensOrcamento: data.itens_orcamento,
      insumosProjeto: data.insumos_projeto,
      itensProposta: data.itens_proposta,
      emComposicoes: data.em_composicoes,
      cotacoes: data.cotacoes,
      pontosHistorico: data.pontos_historico,
      componentes: data.componentes,
      podeExcluir: data.pode_excluir,
    };
  },

  /**
   * Exclusão definitiva. DELETE está revogado em catalogo_insumos, então o único
   * caminho é a RPC — que recusa, com mensagem pronta para o toast, quando o
   * insumo aparece em orçamento, obra, proposta ou como componente de alguma
   * composição. Só sai do banco o que nunca deixou rastro; junto vão o histórico
   * de preços, as cotações e os componentes DA composição excluída.
   */
  async excluir(id: string): Promise<ResultadoExclusao> {
    const { data, error } = await supabase.rpc('catalogo_excluir_insumo', { p_id: id });
    if (error) throw error;
    if (!data) throw new Error('A exclusão não devolveu resultado.');
    return {
      descricao: data.descricao,
      cotacoes: data.cotacoes,
      pontosHistorico: data.pontos_historico,
      componentes: data.componentes,
    };
  },

  async addCotacao(insumoId: string, quote: CotacaoFornecedor): Promise<CotacaoFornecedor> {
    const { data, error } = await supabase
      .from('cotacoes_fornecedores')
      .insert({
        catalogo_id: insumoId,
        fornecedor_id: quote.fornecedorId,
        preco_unitario: quote.precoUnitario,
        data_cotacao: quote.dataCotacao,
        prazo_entrega_dias: quote.prazoEntregaDias,
        observacao: quote.observacao,
        validade_dias: quote.validadeDias,
      })
      .select()
      .single();
    if (error) throw error;
    // Quem cotou o item fornece o item: o vínculo nasce junto, sem segundo passo.
    // Falha aqui não derruba a cotação (já gravada); o vínculo é só índice.
    await this.vincularFornecedor(insumoId, quote.fornecedorId).catch(() => undefined);
    return cotacaoFromRow(data);
  },

  /** Fornecedores declarados para um insumo (com ou sem cotação). */
  async fornecedoresDoInsumo(insumoId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('catalogo_fornecedores_alternativos').select('fornecedor_id').eq('catalogo_id', insumoId);
    if (error) throw error;
    return (data ?? []).map((r) => r.fornecedor_id);
  },

  /** Insumos que um fornecedor declara fornecer (com ou sem cotação). */
  async insumosDoFornecedor(fornecedorId: string): Promise<{ id: string; descricao: string; unidade: string }[]> {
    const { data, error } = await supabase
      .from('catalogo_fornecedores_alternativos').select('catalogo_id').eq('fornecedor_id', fornecedorId);
    if (error) throw error;
    const ids = (data ?? []).map((r) => r.catalogo_id);
    if (ids.length === 0) return [];
    const { data: itens, error: e2 } = await supabase
      .from('catalogo_insumos').select('id, descricao, unidade').in('id', ids).order('descricao');
    if (e2) throw e2;
    return itens ?? [];
  },

  /**
   * Todas as cotações ativas (a mais recente de cada fornecedor por insumo) com
   * o nome do insumo — a base do comparativo entre fornecedores.
   */
  async cotacoesParaComparativo(): Promise<{ insumos: { id: string; descricao: string; unidade: string; grupo_id: string | null }[]; cotacoes: (CotacaoFornecedor & { insumoId: string })[] }> {
    const linhas = await buscarTudo((de, ate) =>
      supabase.from('v_cotacoes_atuais').select('*').eq('ativa', true)
        .order('catalogo_id').order('fornecedor_id').range(de, ate));
    // Só os insumos que têm cotação: ler o catálogo inteiro para mostrar poucas
    // linhas custava milhares de registros a cada abertura da sub-aba.
    const ids = [...new Set(linhas.map((c) => c.catalogo_id))];
    const blocos: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) blocos.push(ids.slice(i, i + 100)); // `in` vai na URL: 100 uuids cabem folgado
    const partes = await Promise.all(blocos.map(async (bloco) => {
      const { data, error } = await supabase.from('catalogo_insumos').select('id, descricao, unidade, grupo_id').in('id', bloco);
      if (error) throw error;
      return data ?? [];
    }));
    const insumos = partes.flat();
    return { insumos, cotacoes: linhas.map((c) => ({ ...cotacaoFromRow(c), insumoId: c.catalogo_id })) };
  },

  /** Cotações ativas de um fornecedor por insumo, da mais recente para a mais antiga. */
  async cotacoesDoFornecedor(fornecedorId: string): Promise<Map<string, CotacaoFornecedor[]>> {
    const linhas = await buscarTudo((de, ate) =>
      supabase.from('cotacoes_fornecedores').select('*').eq('fornecedor_id', fornecedorId).eq('ativa', true)
        .order('data_cotacao', { ascending: false }).order('created_at', { ascending: false }).order('id').range(de, ate));
    const m = new Map<string, CotacaoFornecedor[]>();
    for (const c of linhas) m.set(c.catalogo_id, [...(m.get(c.catalogo_id) ?? []), cotacaoFromRow(c)]);
    return m;
  },

  /** Cotações ativas (a atual de cada fornecedor) de vários insumos, para comparar o preço de um fornecedor com os demais. */
  async cotacoesDosInsumos(insumoIds: string[]): Promise<Map<string, CotacaoFornecedor[]>> {
    const m = new Map<string, CotacaoFornecedor[]>();
    for (let i = 0; i < insumoIds.length; i += 100) {
      const { data, error } = await supabase.from('v_cotacoes_atuais').select('*').eq('ativa', true).in('catalogo_id', insumoIds.slice(i, i + 100));
      if (error) throw error;
      for (const c of data ?? []) m.set(c.catalogo_id, [...(m.get(c.catalogo_id) ?? []), cotacaoFromRow(c)]);
    }
    return m;
  },

  async vincularFornecedor(insumoId: string, fornecedorId: string): Promise<void> {
    const { error } = await supabase
      .from('catalogo_fornecedores_alternativos')
      .upsert({ catalogo_id: insumoId, fornecedor_id: fornecedorId }, { onConflict: 'catalogo_id,fornecedor_id', ignoreDuplicates: true });
    if (error) throw error;
  },

  async desvincularFornecedor(insumoId: string, fornecedorId: string): Promise<void> {
    const { data, error } = await supabase
      .from('catalogo_fornecedores_alternativos').delete()
      .eq('catalogo_id', insumoId).eq('fornecedor_id', fornecedorId).select('catalogo_id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('desvincular fornecedores'));
  },

  /**
   * Tira a cotação de circulação preservando o registro — a tabela é
   * insert-only e o DELETE está revogado. Cotação antiga é dado de negociação,
   * não lixo.
   */
  async desativarCotacao(cotacaoId: string): Promise<void> {
    const { data, error } = await supabase
      .from('cotacoes_fornecedores').update({ ativa: false }).eq('id', cotacaoId).select('id');
    if (error) throw error;
    garantirEscrita(data, semPermissao('desativar cotações'));
  },

  /**
   * Promove o preço de uma cotação a preço de referência do catálogo. É o
   * caminho que o schema original chamava de "bind-price divergence" e que
   * nunca havia sido implementado: a trigger registra o ponto no histórico com
   * fonte 'Fornecedor'.
   */
  async adotarPrecoDaCotacao(insumoId: string, preco: number): Promise<InsumoCatalogo> {
    const { data, error } = await supabase
      .from('catalogo_insumos')
      .update({ preco_referencia: preco, preco_fonte: 'Fornecedor' })
      .eq('id', insumoId)
      .select()
      .single();
    if (error) throw error;
    return fromRow(data);
  },

  // ==========================================================
  // COMPOSIÇÃO — componentes com coeficiente
  // ==========================================================

  /** Componentes diretos de uma composição, com o insumo já resolvido. */
  async listarComponentes(composicaoId: string): Promise<ComponenteComposicao[]> {
    const { data, error } = await supabase
      .from('v_composicao_itens')
      .select('*')
      .eq('composicao_id', composicaoId)
      .order('insumo_categoria', { ascending: true })
      .order('insumo_descricao', { ascending: true });
    if (error) throw error;
    return (data ?? []).map(componenteFromRow);
  },

  /**
   * Relê a composição depois de qualquer mexida em componente. O preço novo é
   * calculado por trigger no banco; ler de volta é a única forma de a tela
   * mostrar o mesmo número que ficou gravado.
   */
  async recarregarInsumo(insumoId: string): Promise<InsumoCatalogo> {
    const { data, error } = await supabase
      .from('v_catalogo_insumos')
      .select('*')
      .eq('id', insumoId)
      .single();
    if (error) throw error;
    return fromRow(data);
  },

  /**
   * O banco recusa: componente em item que não é composição, auto-referência e
   * ciclo (composição que já contém, direta ou indiretamente, a composição de
   * destino). O erro vem com mensagem em português e sobe para o toast.
   */
  async addComponente(
    composicaoId: string,
    entrada: { insumoId: string; coeficiente: number; observacao?: string }
  ): Promise<EstadoComposicao> {
    const { error } = await supabase
      .from('composicao_itens')
      .insert({
        composicao_id: composicaoId,
        insumo_id: entrada.insumoId,
        coeficiente: entrada.coeficiente,
        observacao: entrada.observacao ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    return this.estadoDaComposicao(composicaoId);
  },

  async updateComponente(
    componenteId: string,
    composicaoId: string,
    patch: { coeficiente: number; observacao?: string }
  ): Promise<EstadoComposicao> {
    // `.select()` + contagem: um write recusado pela RLS volta como sucesso com
    // zero linhas, e sem isto a tela mostraria um coeficiente que não foi salvo.
    const { data, error } = await supabase
      .from('composicao_itens')
      .update({ coeficiente: patch.coeficiente, observacao: patch.observacao ?? null })
      .eq('id', componenteId)
      .select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Nenhuma linha foi alterada — sem permissão para editar esta composição.');
    }
    return this.estadoDaComposicao(composicaoId);
  },

  async removerComponente(
    componenteId: string,
    composicaoId: string
  ): Promise<EstadoComposicao> {
    const { data, error } = await supabase
      .from('composicao_itens')
      .delete()
      .eq('id', componenteId)
      .select();
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Nenhuma linha foi removida — sem permissão para editar esta composição.');
    }
    return this.estadoDaComposicao(composicaoId);
  },

  /**
   * Tudo o que muda quando se mexe num componente, relido junto.
   *
   * Mexer num coeficiente altera de uma vez: a lista de componentes, o preço
   * da composição (trigger), a árvore analítica, o HH e a quebra por categoria.
   * Buscar isso em pedaços deixaria a tela meio atualizada — mostrando o
   * coeficiente novo ao lado do HH velho, que é pior que não atualizar nada.
   */
  async estadoDaComposicao(
    composicaoId: string
  ): Promise<EstadoComposicao> {
    const [componentes, composicao, arvore, agregadosMapa] = await Promise.all([
      this.listarComponentes(composicaoId),
      this.recarregarInsumo(composicaoId),
      this.composicaoExpandida(composicaoId),
      this.agregadosComposicao([composicaoId]),
    ]);
    const agregados = agregadosMapa.get(composicaoId);
    // O card da listagem também carrega os agregados; devolvê-los grudados na
    // composição evita que o chamador tenha de lembrar de juntar os dois.
    if (agregados) composicao.agregados = agregados;
    return { componentes, composicao, arvore, agregados };
  },

  /**
   * Tudo o que a área de trabalho da composição precisa, numa abertura só.
   * Mesma forma de `estadoDaComposicao` mais a quebra por cargo, que só a
   * tela grande usa.
   */
  async carregarComposicao(composicaoId: string): Promise<EstadoComposicao & { hh: LinhaHH[] }> {
    const [estado, hh] = await Promise.all([
      this.estadoDaComposicao(composicaoId),
      this.hhComposicao(composicaoId),
    ]);
    return { ...estado, hh };
  },

  /**
   * Insumos parecidos com o que está sendo digitado, para avisar ANTES de salvar.
   *
   * Duas diferenças deliberadas em relação a `buscarCandidatos`:
   *
   * 1. **Não filtra `ativo`.** O índice único `catalogo_insumos_nome_unico`
   *    cobre todas as linhas, inativas inclusive. Um aviso que escondesse o
   *    gêmeo desativado deixaria passar exatamente o caso que produz o erro
   *    mais confuso — "já existe" apontando para algo que não está na lista.
   * 2. **Devolve `colide`**, que é a resposta exata da chave (nome normalizado +
   *    unidade), e não só semelhança. É a diferença entre "veja se não é este"
   *    e "o banco vai recusar".
   *
   * `excluirId` é o próprio item numa edição: sem ele, renomear um insumo o
   * faria avisar sobre si mesmo.
   */
  async procurarParecidos(
    descricao: string,
    unidade: string,
    excluirId?: string
  ): Promise<{ parecidos: InsumoCatalogo[]; colide: InsumoCatalogo | null }> {
    // A mesma conta de `fn_chave_insumo` no banco: minúsculas, sem acento e com
    // espaço COLAPSADO. `normalizaBusca` sozinha não colapsa, e usá-la aqui
    // tinha um efeito medido no navegador: digitar "CIMENTO   CP-II" (espaço
    // duplo) não encontrava o "Cimento CP-II" já cadastrado, porque o `ilike`
    // levava os espaços extras e a coluna `busca` guarda a forma colapsada.
    // O aviso sumia exatamente no caso que ele existe para cobrir.
    const chave = (t: string) => normalizaBusca(t).replace(/\s+/g, ' ');
    const normalizado = chave(descricao);
    if (normalizado.length < 3) return { parecidos: [], colide: null };

    let query = supabase
      .from('v_catalogo_insumos')
      .select('*')
      .ilike('busca', `%${normalizado}%`)
      .order('descricao', { ascending: true })
      .limit(5);
    if (excluirId) query = query.neq('id', excluirId);

    const { data, error } = await query;
    if (error) throw error;
    const contidos = (data ?? []).map((i) => fromRow(i));

    const alvo = normalizado;
    const colide = contidos.find((i) => chave(i.descricao) === alvo && i.unidade === unidade) ?? null;

    // Segunda rede, por palavras: o `ilike` só acha quem CONTÉM o texto digitado,
    // e "Cimento CP II" não está contido em "Cimento CPII 50kg".
    const termos = palavras(descricao).filter((p) => p.length >= 3).slice(0, 4);
    let porPalavras: InsumoCatalogo[] = [];
    if (termos.length > 0) {
      let q2 = supabase
        .from('v_catalogo_insumos')
        .select('*')
        .or(termos.map((t) => `busca.ilike.*${t}*`).join(','))
        .limit(60);
      if (excluirId) q2 = q2.neq('id', excluirId);
      const { data: d2, error: e2 } = await q2;
      if (e2) throw e2;
      porPalavras = (d2 ?? []).map((i) => fromRow(i));
    }
    const vistos = new Set(contidos.map((i) => i.id));
    const extras = porPalavras
      .filter((i) => !vistos.has(i.id))
      .map((i) => ({ i, nota: similaridade(descricao, i.descricao) }))
      .filter((x) => x.nota >= LIMIAR_PARECIDO)
      .sort((a, b) => b.nota - a.nota)
      .map((x) => x.i);
    const parecidos = [...contidos, ...extras].slice(0, 5);

    return { parecidos, colide };
  },

  /**
   * Candidatos a componente: busca paginada como a listagem principal, menos a
   * própria composição. Ciclo mais profundo é barrado pelo banco — filtrar toda
   * a subárvore aqui exigiria baixar o grafo inteiro no cliente.
   */
  async buscarCandidatos(termo: string, excluirId: string, grupoId?: string): Promise<InsumoCatalogo[]> {
    let query = supabase
      .from('v_catalogo_insumos')
      .select('*')
      .eq('ativo', true)
      .neq('id', excluirId)
      .order('descricao', { ascending: true })
      .limit(30);

    const normalizado = normalizaBusca(termo);
    if (normalizado) query = query.ilike('busca', `%${normalizado}%`);
    if (grupoId) query = query.eq('grupo_id', grupoId);

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((i) => fromRow(i));
  },

  /**
   * Insumos de mão de obra ativos, para a ficha do colaborador escolher qual
   * cargo do catálogo ele representa (ver funcionarios.catalogo_mao_de_obra_id).
   *
   * Lista própria e não o `list()` paginado de propósito: a aba Equipe não pode
   * mexer no filtro do Catálogo, que é estado compartilhado da outra tela. São
   * poucas dezenas de insumos de mão de obra, então cabe em uma página só.
   *
   * `tipo_item = 'Insumo'` porque composição de mão de obra é equipe montada,
   * não uma pessoa — é o mesmo recorte que a trigger do banco exige.
   */
  /**
   * O cargo de um colaborador no catálogo, criando se ainda não existe.
   *
   * Existe para a ficha não depender de alguém ter passado antes pela aba
   * Catálogo: quem abre a ficha de um pedreiro consegue declarar que ele é
   * pedreiro, e o insumo aparece como consequência.
   *
   * Acha-ou-cria pelo mesmo critério de identidade do catálogo, então dois
   * colaboradores no mesmo cargo compartilham UM insumo — é disso que depende a
   * regra do maior custo/hora em `fn_custo_hora_folha`. Ver 20260920205835.
   */
  async cargoNoCatalogo(cargo: string): Promise<string> {
    const { data, error } = await supabase.rpc('funcionario_cargo_no_catalogo', { p_cargo: cargo });
    if (error) throw error;
    if (!data) throw new Error('O catálogo não devolveu o cargo.');
    return data as string;
  },

  async listarMaoDeObra(): Promise<InsumoCatalogo[]> {
    const { data, error } = await supabase
      .from('v_catalogo_insumos')
      .select('*')
      .eq('ativo', true)
      .eq('categoria', 'Mão de Obra')
      .eq('tipo_item', 'Insumo')
      .order('descricao', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((i) => fromRow(i));
  },

  /**
   * O banco inteiro, só as colunas do painel (KPIs e gráficos do Catálogo). A
   * lista é paginada no servidor e a tela não conhece o resto; esta leitura é
   * estreita para caber inteira mesmo com milhares de itens.
   */
  async resumo(): Promise<ResumoCatalogo> {
    const { data, error } = await supabase.rpc('catalogo_resumo');
    if (error) throw error;
    return lerResumo(data as ResumoCatalogoJson);
  },

  /** Grupos de serviço, em ordem alfabética. Poucas dezenas — cabe numa leitura só. */
  async listarGrupos(): Promise<GrupoCatalogo[]> {
    const { data, error } = await supabase
      .from('catalogo_grupos')
      .select('id, nome')
      .order('nome', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((g) => ({ id: g.id, nome: g.nome }));
  },

  /**
   * Cria um grupo. O nome é único pela chave normalizada no banco
   * (`fn_chave_insumo`): "Reboco" e "reboco " colidem com 23505, e a mensagem
   * vem pronta daqui em vez do texto cru do índice.
   */
  async criarGrupo(nome: string): Promise<GrupoCatalogo> {
    const { data, error } = await supabase
      .from('catalogo_grupos')
      .insert({ nome: nome.trim() })
      .select('id, nome');
    if (error) {
      if (error.code === '23505') throw new Error(`Já existe um grupo chamado "${nome.trim()}".`);
      throw error;
    }
    const [criado] = garantirEscrita(data, semPermissao('criar grupos no catálogo'));
    return { id: criado.id, nome: criado.nome };
  },

  async renomearGrupo(id: string, nome: string): Promise<GrupoCatalogo> {
    const { data, error } = await supabase
      .from('catalogo_grupos')
      .update({ nome: nome.trim() })
      .eq('id', id)
      .select('id, nome');
    if (error) {
      if (error.code === '23505') throw new Error(`Já existe um grupo chamado "${nome.trim()}".`);
      throw error;
    }
    const [salvo] = garantirEscrita(data, semPermissao('renomear grupos do catálogo'));
    return { id: salvo.id, nome: salvo.nome };
  },

  /** O FK de `catalogo_insumos.grupo_id` é `restrict`: grupo em uso volta 23503. */
  async excluirGrupo(id: string): Promise<void> {
    const { data, error } = await supabase.from('catalogo_grupos').delete().eq('id', id).select('id');
    if (error) {
      if (error.code === '23503') throw new Error('O grupo tem insumos. Mova os insumos para outro grupo antes de excluir.');
      throw error;
    }
    garantirEscrita(data, semPermissao('excluir grupos do catálogo'));
  },
};
