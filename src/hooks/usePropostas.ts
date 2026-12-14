import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NovaProposta, Proposta, ItemProposta, GrupoProposta, AjustePreco, ModeloTexto, PosicaoSecao, SecaoProposta,
} from '../types';
import { moverGrupo, moverItem } from '../lib/ordemItens';
import { propostasService } from '../services/propostasService';
import type { ComposicaoBdi } from '../lib/bdi';
import { formatBRL } from '../lib/preco';
import {
  itensPropostaService,
  NovoItemProposta,
  NovoComponenteItemProposta,
  EstadoItemComposicao,
} from '../services/itensPropostaService';
import { propostaSecoesService } from '../services/propostaSecoesService';
import { useFeedback } from '../components/FeedbackContext';
import { useCarregamento } from './useCarregamento';
import { mensagemDeErro } from '../lib/erros';
import { comRollback } from './comRollback';
import type { ApresentacaoDocumento } from '../lib/apresentacaoProposta';
import type { DocumentoCongelado } from '../lib/documentoCongelado';
import { propostaLinksService } from '../services/propostaLinksService';
import { hojeISO } from '../lib/data';

/** `ativo`: ver `useCarregamento`, que é dono do ciclo de carregamento. */
export function usePropostas(ativo = true) {
  const { toast } = useFeedback();
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [itensProposta, setItensProposta] = useState<ItemProposta[]>([]);
  const [gruposProposta, setGruposProposta] = useState<GrupoProposta[]>([]);
  const [secoesProposta, setSecoesProposta] = useState<SecaoProposta[]>([]);

  /**
   * Propostas cujo detalhe (itens + snapshots das revisões + descritivo) já foi
   * buscado. Ref e não state: serve de controle de idempotência do fetch, não
   * deve disparar render por si só.
   */
  const detalhesCarregados = useRef(new Set<string>());
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<string | null>(null);

  // O que a tela mostra agora, para os handlers lerem sem trocar de identidade.
  const carteiraAtual = useRef(propostas);
  useEffect(() => { carteiraAtual.current = propostas; }, [propostas]);

  const { loading, falhou } = useCarregamento({
    ativo,
    // Só a lista. Itens e snapshots vêm por proposta aberta — carregar tudo
    // custava o produto (propostas × itens) em toda entrada na aba. Recarregar a
    // lista invalida o que já tinha sido detalhado, daí o `clear` aqui e não só
    // em `aoLimpar`.
    buscar: () => {
      detalhesCarregados.current.clear();
      return propostasService.list();
    },
    aoChegar: setPropostas,
    aoLimpar: () => {
      setPropostas([]);
      setItensProposta([]);
      setGruposProposta([]);
      setSecoesProposta([]);
      detalhesCarregados.current.clear();
    },
    erro: 'Falha ao carregar propostas.',
  });

  /** Busca itens, snapshots de revisão e descritivo de uma proposta, uma vez. */
  const carregarDetalheProposta = useCallback(async (propostaId: string) => {
    if (!propostaId || detalhesCarregados.current.has(propostaId)) return;
    detalhesCarregados.current.add(propostaId);
    setCarregandoDetalhe(propostaId);
    try {
      const [itens, revisoes, secoes, grupos] = await Promise.all([
        itensPropostaService.list(propostaId),
        propostasService.listRevisoes(propostaId),
        propostaSecoesService.list(propostaId),
        itensPropostaService.listarGrupos(propostaId),
      ]);
      setItensProposta((prev) => [...prev.filter((i) => i.propostaId !== propostaId), ...itens]);
      setGruposProposta((prev) => [...prev.filter((g) => g.propostaId !== propostaId), ...grupos]);
      setSecoesProposta((prev) => [...prev.filter((s) => s.propostaId !== propostaId), ...secoes]);
      setPropostas((prev) => prev.map((p) => (p.id === propostaId ? { ...p, revisoes } : p)));
    } catch (err: any) {
      // Sai do cache para que uma nova seleção tente de novo.
      detalhesCarregados.current.delete(propostaId);
      toast.error('Falha ao carregar o orçamento da proposta.', err.message);
    } finally {
      setCarregandoDetalhe((atual) => (atual === propostaId ? null : atual));
    }
  }, [toast]);

  /**
   * Reescreve as seções de uma proposta e mantém `qtdSecoes` de acordo.
   *
   * `qtdSecoes` vem de v_propostas e alimenta a pendência "esta proposta não
   * tem descritivo". Sem este recálculo local, apagar a última seção deixaria a
   * pendência escondida até a próxima recarga da lista — e escrever a primeira
   * deixaria o aviso na tela depois de resolvido.
   */
  const aplicarSecoes = useCallback((propostaId: string, daProposta: SecaoProposta[]) => {
    setSecoesProposta((prev) => [...prev.filter((s) => s.propostaId !== propostaId), ...daProposta]);
    const comTexto = daProposta.filter((s) => s.corpo.trim() !== '').length;
    setPropostas((prev) =>
      prev.map((p) => (p.id === propostaId ? { ...p, qtdSecoes: comTexto } : p))
    );
  }, []);

  /** As seções de uma proposta, na ordem em que a tela e o papel as leem. */
  const secoesDe = useCallback(
    (propostaId: string) => secoesProposta.filter((s) => s.propostaId === propostaId),
    [secoesProposta]
  );

  /**
   * Com itens, `valor_estimado` é calculado no banco (soma × BDI). Depois de
   * qualquer escrita em item ou BDI, relemos os totais em vez de recalcular no
   * cliente — o servidor é a autoridade sobre o arredondamento.
   */
  const sincronizarTotais = useCallback(async (propostaId: string) => {
    try {
      const totais = await propostasService.refreshTotais(propostaId);
      setPropostas((prev) => prev.map((p) => (p.id === propostaId ? { ...p, ...totais } : p)));
    } catch (err: any) {
      // Este catch já foi silencioso, e escondeu por semanas um erro que
      // acontecia em TODA chamada: v_propostas não expunha valor_manual (ver
      // 20260726120000). O item gravava, o total no painel e no PDF não mexia,
      // e nada na tela dizia por quê — parecia que a página é que não
      // atualizava. O item de fato está salvo, então isto não é um erro fatal;
      // mas quem está olhando um total defasado precisa saber que ele é
      // defasado.
      toast.error(
        'O item foi salvo, mas o total da proposta não pôde ser relido.',
        `${err.message} — recarregue a página para ver o valor correto.`
      );
    }
  }, [toast]);

  const handleAddProposta = useCallback(async (prop: NovaProposta) => {
    try {
      const created = await propostasService.add(prop);
      setPropostas((prev) => [created, ...prev]);
      return created;
    } catch (err: any) {
      toast.error('Falha ao salvar proposta.', err.message);
      return null;
    }
  }, [toast]);

  /**
   * Edição do cabeçalho comercial (cliente, escopo, valor, BDI, prazo,
   * validade). Sem atualização otimista: `valor_estimado` e `valor_calculado`
   * são recalculados pelo banco a partir do que foi escrito, e adivinhá-los
   * aqui deixaria a tela mostrando um total que o servidor não confirmou.
   */
  const handleUpdateProposta = useCallback(async (
    id: string,
    patch: Parameters<typeof propostasService.update>[1]
  ) => {
    try {
      const atualizada = await propostasService.update(id, patch);
      // As revisões já carregadas não vêm no retorno da view — preservá-las
      // evita que a linha do tempo suma da tela a cada edição.
      setPropostas((prev) =>
        prev.map((p) => (p.id === id ? { ...atualizada, revisoes: p.revisoes } : p))
      );
      return true;
    } catch (err: any) {
      toast.error('Falha ao salvar a proposta.', err.message);
      return false;
    }
  }, [toast]);

  /** Devolve se a escrita chegou ao banco — quem chama só comemora se `true`. */
  /** O envio grava uma revisão no banco (gatilho); aqui só o histórico da tela alcança. */
  const recarregarRevisoes = useCallback(async (id: string) => {
    try {
      const revisoes = await propostasService.listRevisoes(id);
      setPropostas((prev) => prev.map((p) => (p.id === id ? { ...p, revisoes } : p)));
    } catch (err) {
      toast.error('Falha ao recarregar o histórico de revisões.', mensagemDeErro(err));
    }
  }, [toast]);

  const handleUpdateStatusProposta = useCallback(async (
    id: string,
    status: Proposta['status'],
    motivoRejeicao?: string
  ) => {
    // `dataEnvioAtual` tem de ser lido ANTES da atualização otimista: o service
    // usa isso para não reiniciar a contagem de "quanto tempo o cliente está com
    // a proposta" num reenvio. Capturado aqui, não do array do render.
    const anterior = carteiraAtual.current.find((p) => p.id === id);
    const { aplicar, desfazer } = comRollback(setPropostas);
    aplicar((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    try {
      const marcos = await propostasService.updateStatus(id, status, {
        dataEnvioAtual: anterior?.dataEnvio,
        statusAnterior: anterior?.status,
        motivoRejeicao,
      });
      // Data de envio e motivo saem do banco, não de um palpite local.
      setPropostas((prev) => prev.map((p) => (p.id === id ? { ...p, status, ...marcos } : p)));
      if (status === 'Enviada') await recarregarRevisoes(id);
      return true;
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao atualizar status da proposta.', err.message);
      return false;
    }
  }, [toast, recarregarRevisoes]);

  const handleUpdateBdiVisivelPdf = useCallback(async (id: string, visivel: boolean) => {
    const { aplicar, desfazer } = comRollback(setPropostas);
    aplicar((prev) => prev.map((p) => (p.id === id ? { ...p, bdiVisivelPdf: visivel } : p)));
    try {
      await propostasService.updateBdiVisivelPdf(id, visivel);
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao alterar a exibição do BDI.', err.message);
    }
  }, [toast]);

  /** Link público de aceite (§7.2). O banco põe a proposta em Enviada; o espelho local acompanha. */
  const handleGerarLinkAceite = useCallback(async (id: string, documento: DocumentoCongelado) => {
    try {
      const token = await propostaLinksService.criar(id, documento);
      setPropostas((prev) =>
        prev.map((p) => (p.id === id && p.status === 'Elaboração' ? { ...p, status: 'Enviada', dataEnvio: p.dataEnvio ?? hojeISO() } : p))
      );
      await recarregarRevisoes(id);
      return token;
    } catch (err) {
      toast.error('Falha ao gerar o link.', mensagemDeErro(err));
      return null;
    }
  }, [toast, recarregarRevisoes]);

  /** O cliente respondeu pelo link: o banco já gravou; aqui só o espelho local alcança, sem escrita. */
  const sincronizarRespostaDoCliente = useCallback((id: string, status: 'Aprovada' | 'Rejeitada', motivoRejeicao?: string) => {
    setPropostas((prev) => prev.map((p) => (p.id === id && p.status !== status ? { ...p, status, motivoRejeicao: motivoRejeicao ?? p.motivoRejeicao } : p)));
  }, []);

  const handleUpdateApresentacao = useCallback(async (id: string, apresentacao: ApresentacaoDocumento) => {
    const { aplicar, desfazer } = comRollback(setPropostas);
    aplicar((prev) => prev.map((p) => (p.id === id ? { ...p, apresentacao } : p)));
    try {
      await propostasService.updateApresentacao(id, apresentacao);
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao alterar a apresentação da proposta.', err.message);
    }
  }, [toast]);

  /** Duplica a proposta e devolve a cópia já no estado, pronta para seleção. */
  const handleDuplicarProposta = useCallback(async (id: string, descricao?: string) => {
    try {
      const novoId = await propostasService.duplicar(id, descricao);
      const criada = await propostasService.get(novoId);
      setPropostas((prev) => [criada, ...prev]);
      return criada;
    } catch (err: any) {
      toast.error('Falha ao duplicar a proposta.', err.message);
      return null;
    }
  }, [toast]);

  /** `composicao`: ausente = só o percentual; null = volta ao direto; objeto = BDI por camadas. */
  const handleUpdateBdi = useCallback(async (id: string, bdiPercentual: number, composicao?: ComposicaoBdi | null) => {
    const { aplicar, desfazer } = comRollback(setPropostas);
    const comp = (p: Proposta) => (composicao === undefined ? p.bdiComposicao : composicao ?? undefined);
    aplicar((prev) => prev.map((p) => (p.id === id ? { ...p, bdiPercentual, bdiComposicao: comp(p) } : p)));
    try {
      // O percentual que volta é o do banco: com camadas, é ele quem deriva.
      const totais = await propostasService.updateBdi(id, bdiPercentual, composicao);
      setPropostas((prev) => prev.map((p) => (p.id === id ? { ...p, bdiComposicao: comp(p), ...totais } : p)));
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao atualizar o BDI.', err.message);
    }
  }, [toast]);

  /**
   * A modalidade muda o valor gravado (na "só mão de obra" o material sai), e
   * quem refaz a conta é o banco — então relemos os totais em seguida.
   */
  const handleUpdateModalidade = useCallback(async (id: string, modalidade: NonNullable<Proposta['modalidade']>) => {
    const { aplicar, desfazer } = comRollback(setPropostas);
    aplicar((prev) => prev.map((p) => (p.id === id ? { ...p, modalidade } : p)));
    try {
      await propostasService.updateModalidade(id, modalidade);
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao alterar a modalidade.', err.message);
      return false;
    }
    await sincronizarTotais(id);
    return true;
  }, [sincronizarTotais, toast]);

  /**
   * A revisão congela o orçamento vigente. Versão, total e cópia dos itens
   * nascem no servidor, então não há atualização otimista possível: releia o
   * que foi realmente gravado.
   */
  const handleAddRevision = useCallback(async (id: string, alteracoes: string, valor?: number) => {
    try {
      await propostasService.addRevision(id, alteracoes, valor);
      const [revisoes, totais] = await Promise.all([
        propostasService.listRevisoes(id),
        propostasService.refreshTotais(id),
      ]);
      setPropostas((prev) => prev.map((p) => (p.id === id ? { ...p, revisoes, ...totais } : p)));
      return true;
    } catch (err: any) {
      toast.error('Falha ao registrar revisão.', err.message);
      return false;
    }
  }, [toast]);

  const handleDeleteProposta = useCallback(async (id: string) => {
    // Dois estados desfeitos juntos: a proposta e os itens dela. Nomes distintos
    // porque são dois rollbacks independentes no mesmo escopo.
    const lista = comRollback(setPropostas);
    const itens = comRollback(setItensProposta);
    lista.aplicar((prev) => prev.filter((p) => p.id !== id));
    itens.aplicar((prev) => prev.filter((i) => i.propostaId !== id));
    try {
      await propostasService.remove(id);
      detalhesCarregados.current.delete(id);
      return true;
    } catch (err: any) {
      lista.desfazer();
      itens.desfazer();
      toast.error('Falha ao excluir proposta.', err.message);
      return false;
    }
  }, [toast]);

  // --- ITENS DA PROPOSTA ---

  const handleAddItemProposta = useCallback(async (novo: NovoItemProposta) => {
    try {
      const criado = await itensPropostaService.add(novo);
      setItensProposta((prev) => [...prev, criado]);
      await sincronizarTotais(novo.propostaId);
      return criado;
    } catch (err: any) {
      toast.error('Falha ao adicionar item à proposta.', err.message);
      return null;
    }
  }, [sincronizarTotais, toast]);

  /** Acréscimo ou desconto neste item DESTA proposta — o catálogo global não muda. */
  const handleAjustarItemProposta = useCallback(async (id: string, ajuste: AjustePreco) => {
    const alvo = itensProposta.find((i) => i.id === id);
    if (!alvo) return null;
    try {
      const atualizado = await itensPropostaService.atualizarAjuste(id, ajuste);
      setItensProposta((prev) => prev.map((i) => (i.id === id ? atualizado : i)));
      await sincronizarTotais(alvo.propostaId);
      return atualizado;
    } catch (err: any) {
      toast.error('Falha ao ajustar o preço do item.', err.message);
      return null;
    }
  }, [itensProposta, sincronizarTotais, toast]);

  const handleAjustarQuantidadeItemProposta = useCallback(async (id: string, quantidade: number) => {
    const alvo = itensProposta.find((i) => i.id === id);
    if (!alvo) return null;
    try {
      const atualizado = await itensPropostaService.atualizarQuantidade(id, quantidade);
      setItensProposta((prev) => prev.map((i) => (i.id === id ? atualizado : i)));
      await sincronizarTotais(alvo.propostaId);
      return atualizado;
    } catch (err: any) {
      toast.error('Falha ao alterar a quantidade.', err.message);
      return null;
    }
  }, [itensProposta, sincronizarTotais, toast]);

  const handleRemoveItemProposta = useCallback(async (id: string) => {
    const alvo = itensProposta.find((i) => i.id === id);
    if (!alvo) return;
    const { aplicar, desfazer } = comRollback(setItensProposta);
    aplicar((prev) => prev.filter((i) => i.id !== id));
    try {
      await itensPropostaService.remove(id);
      await sincronizarTotais(alvo.propostaId);
    } catch (err: any) {
      desfazer();
      toast.error('Falha ao remover o item.', err.message);
    }
  }, [itensProposta, sincronizarTotais, toast]);

  // --- GRUPOS DO ORÇAMENTO ---

  const handleCriarGrupo = useCallback(async (propostaId: string, nome: string) => {
    const ordem = gruposProposta.filter((g) => g.propostaId === propostaId).length;
    try {
      const criado = await itensPropostaService.criarGrupo(propostaId, nome, ordem);
      setGruposProposta((prev) => [...prev, criado]);
      return criado;
    } catch (err) {
      toast.error('Falha ao criar o grupo.', mensagemDeErro(err));
      return null;
    }
  }, [gruposProposta, toast]);

  const handleAtualizarPrecos = useCallback(async (propostaId: string, aplicar: boolean) => {
    const mudancas = await itensPropostaService.atualizarPrecos(propostaId, aplicar);
    if (aplicar) {
      const itens = await itensPropostaService.list(propostaId);
      setItensProposta((prev) => [...prev.filter((i) => i.propostaId !== propostaId), ...itens]);
      await sincronizarTotais(propostaId);
    }
    return mudancas;
  }, [sincronizarTotais]);

  const handleReordenarGrupo = useCallback(async (id: string, antesDeId: string | null) => {
    const propostaId = gruposProposta.find((g) => g.id === id)?.propostaId;
    const daProposta = gruposProposta.filter((g) => g.propostaId === propostaId);
    const { lista, mudancas } = moverGrupo(daProposta, id, antesDeId);
    if (mudancas.length === 0) return;
    const aplicar = (nova: GrupoProposta[]) =>
      setGruposProposta((prev) => [...prev.filter((g) => g.propostaId !== propostaId), ...nova]);
    aplicar(lista);
    try {
      await itensPropostaService.reordenarGrupos(mudancas);
    } catch (err) {
      aplicar(daProposta);
      toast.error('Falha ao reordenar os grupos.', mensagemDeErro(err));
    }
  }, [gruposProposta, toast]);

  const handleRenomearGrupo = useCallback(async (id: string, nome: string) => {
    try {
      const atualizado = await itensPropostaService.renomearGrupo(id, nome);
      setGruposProposta((prev) => prev.map((g) => (g.id === id ? atualizado : g)));
      return true;
    } catch (err) {
      toast.error('Falha ao renomear o grupo.', mensagemDeErro(err));
      return false;
    }
  }, [toast]);

  const handleCronogramaGrupo = useCallback(async (id: string, patch: { equipe?: number | null; duracaoDias?: number | null; inicioDia?: number | null }) => {
    try {
      const salvo = await itensPropostaService.atualizarCronogramaGrupo(id, patch);
      setGruposProposta((prev) => prev.map((g) => (g.id === id ? salvo : g)));
      return true;
    } catch (err) {
      toast.error('Falha ao salvar o cronograma.', mensagemDeErro(err));
      return false;
    }
  }, [toast]);

  const handleExcluirGrupo = useCallback(async (id: string) => {
    try {
      await itensPropostaService.excluirGrupo(id);
      setGruposProposta((prev) => prev.filter((g) => g.id !== id));
      // O banco já soltou os itens (on delete set null); o espelho local acompanha.
      setItensProposta((prev) => prev.map((i) => (i.grupoId === id ? { ...i, grupoId: undefined } : i)));
    } catch (err) {
      toast.error('Falha ao excluir o grupo.', mensagemDeErro(err));
    }
  }, [toast]);

  const handleReordenarItem = useCallback(async (itemId: string, grupoId: string | null, antesDeId: string | null) => {
    const propostaId = itensProposta.find((i) => i.id === itemId)?.propostaId;
    const daProposta = itensProposta.filter((i) => i.propostaId === propostaId);
    const { lista, mudancas } = moverItem(daProposta, itemId, grupoId ?? undefined, antesDeId);
    if (mudancas.length === 0) return;
    const aplicar = (nova: ItemProposta[]) =>
      setItensProposta((prev) => [...prev.filter((i) => i.propostaId !== propostaId), ...nova]);
    aplicar(lista); // a tela acompanha o gesto; o banco confirma depois
    try {
      await itensPropostaService.reordenar(mudancas);
    } catch (err) {
      aplicar(daProposta);
      toast.error('Falha ao reordenar o orçamento.', mensagemDeErro(err));
    }
  }, [itensProposta, toast]);

  const handleMoverItemParaGrupo = useCallback(async (itemId: string, grupoId: string | null) => {
    try {
      const atualizado = await itensPropostaService.moverParaGrupo(itemId, grupoId);
      setItensProposta((prev) => prev.map((i) => (i.id === itemId ? atualizado : i)));
    } catch (err) {
      toast.error('Falha ao mudar o grupo do item.', mensagemDeErro(err));
    }
  }, [toast]);

  /**
   * Toda mexida em composição devolve o ESTADO inteiro (item + componentes) e
   * ele entra de uma vez no state: o gatilho do banco recalcula
   * `preco_unitario_base` a partir da composição, então atualizar só a lista de
   * componentes deixaria a linha do item exibindo o custo anterior.
   */
  const aplicarEstadoComposicao = useCallback((estado: EstadoItemComposicao) => {
    setItensProposta((prev) => prev.map((i) => (i.id === estado.item.id ? estado.item : i)));
    return estado;
  }, []);

  const handleCarregarComposicao = useCallback(async (itemId: string) => {
    try {
      return await itensPropostaService.listarComposicao(itemId);
    } catch (err: any) {
      toast.error('Falha ao abrir a composição.', err.message);
      return null;
    }
  }, [toast]);

  // Sem toast: quem chama é a prévia, que mostra o erro no lugar do
  // quantitativo e oferece "Tentar novamente".
  const handleCarregarFolhasCatalogo = useCallback(async (ids: string[]) => {
    try {
      return await itensPropostaService.folhasDoCatalogo(ids);
    } catch {
      return null;
    }
  }, []);

  const handleCopiarComposicaoDoCatalogo = useCallback(async (itemId: string, propostaId: string) => {
    try {
      const estado = await itensPropostaService.copiarComposicaoDoCatalogo(itemId);
      aplicarEstadoComposicao(estado);
      await sincronizarTotais(propostaId);
      return estado;
    } catch (err: any) {
      toast.error('Falha ao copiar a composição do catálogo.', err.message);
      return null;
    }
  }, [aplicarEstadoComposicao, sincronizarTotais, toast]);

  const handleAjustarComponente = useCallback(async (
    componenteId: string,
    itemId: string,
    propostaId: string,
    patch: { coeficiente: number; precoUnitario: number }
  ) => {
    try {
      const estado = await itensPropostaService.atualizarComponente(componenteId, itemId, patch);
      aplicarEstadoComposicao(estado);
      await sincronizarTotais(propostaId);
      return estado;
    } catch (err: any) {
      toast.error('Falha ao ajustar a composição.', err.message);
      return null;
    }
  }, [aplicarEstadoComposicao, sincronizarTotais, toast]);

  const handleAddComponente = useCallback(async (
    itemId: string,
    propostaId: string,
    novo: NovoComponenteItemProposta
  ) => {
    try {
      const estado = await itensPropostaService.addComponente(itemId, novo);
      aplicarEstadoComposicao(estado);
      await sincronizarTotais(propostaId);
      return estado;
    } catch (err: any) {
      toast.error('Falha ao acrescentar o insumo à composição.', err.message);
      return null;
    }
  }, [aplicarEstadoComposicao, sincronizarTotais, toast]);

  const handleRemoverComponente = useCallback(async (
    componenteId: string,
    itemId: string,
    propostaId: string
  ) => {
    try {
      const estado = await itensPropostaService.removerComponente(componenteId, itemId);
      aplicarEstadoComposicao(estado);
      await sincronizarTotais(propostaId);
      return estado;
    } catch (err: any) {
      toast.error('Falha ao remover a linha da composição.', err.message);
      return null;
    }
  }, [aplicarEstadoComposicao, sincronizarTotais, toast]);

  /**
   * A ação EXPLÍCITA. Editar a composição de uma proposta nunca mexe no
   * catálogo; salvar é uma decisão de quem orça, tomada quando já se sabe que
   * aquela composição vale a pena reusar.
   */
  const handleSalvarNoCatalogo = useCallback(async (itemId: string) => {
    try {
      const r = await itensPropostaService.salvarNoCatalogo(itemId);
      // O item passa a ter vínculo com o catálogo — relê para a linha refletir.
      const atualizado = await itensPropostaService.recarregar(itemId);
      setItensProposta((prev) => prev.map((i) => (i.id === itemId ? atualizado : i)));
      /**
       * O detalhe conta o que NÃO foi levado, e não é zelo excessivo: medido no
       * app, uma composição ajustada para R$ 171,61 virou um item de catálogo
       * de R$ 184,09, porque o preço de um insumo no catálogo é global e não é
       * sobrescrito por uma proposta. Sem esta frase, o usuário só descobre a
       * diferença ao reusar o item na proposta seguinte.
       */
      const partes = [
        `${r.componentes} ${r.componentes === 1 ? 'insumo' : 'insumos'} na composição ` +
          `(${r.itensCriados} criado(s), ${r.itensReusados} reaproveitado(s)).`,
      ];
      if (r.precosDivergentes.length > 0) {
        partes.push(
          `O catálogo ficou valendo ${formatBRL(r.custoCatalogo)}, e não os ` +
            `${formatBRL(r.custoProposta)} desta proposta: ` +
            r.precosDivergentes
              .map((d) => `${d.descricao} custa ${formatBRL(d.precoCatalogo)} no catálogo`)
              .join(', ') +
            '. O preço de insumo no catálogo é o padrão da empresa e não é ' +
            'rebaixado por uma proposta — mude por lá se o custo próprio mudou de vez.'
        );
      }
      toast.success('Atividade salva no catálogo.', partes.join(' '));
      return r;
    } catch (err: any) {
      toast.error('Falha ao salvar no catálogo.', err.message);
      return null;
    }
  }, [toast]);

  // --- DESCRITIVO DA PROPOSTA ---

  const handleAddSecao = useCallback(async (
    propostaId: string,
    titulo: string,
    posicao: PosicaoSecao,
    corpo?: string
  ) => {
    const atuais = secoesDe(propostaId);
    try {
      const criada = await propostaSecoesService.add({ propostaId, titulo, posicao, corpo }, atuais);
      aplicarSecoes(propostaId, [...atuais, criada]);
      return criada;
    } catch (err: any) {
      toast.error('Falha ao adicionar a seção.', err.message);
      return null;
    }
  }, [aplicarSecoes, secoesDe, toast]);

  /** Insere um modelo da biblioteca. É cópia: a biblioteca não muda depois. */
  const handleInserirModeloNaProposta = useCallback(async (
    propostaId: string,
    modelo: ModeloTexto
  ) => {
    const atuais = secoesDe(propostaId);
    try {
      const criada = await propostaSecoesService.apartirDoModelo(propostaId, modelo, atuais);
      aplicarSecoes(propostaId, [...atuais, criada]);
      return criada;
    } catch (err: any) {
      toast.error('Falha ao inserir o modelo na proposta.', err.message);
      return null;
    }
  }, [aplicarSecoes, secoesDe, toast]);

  /**
   * Otimista: o painel grava no `blur` de cada campo, e esperar o servidor para
   * repintar o que a pessoa acabou de digitar faz o texto piscar.
   */
  const handleUpdateSecao = useCallback(async (
    id: string,
    patch: Partial<Pick<SecaoProposta, 'titulo' | 'corpo' | 'posicao'>>
  ) => {
    const alvo = secoesProposta.find((s) => s.id === id);
    if (!alvo) return false;
    const anteriores = secoesDe(alvo.propostaId);
    aplicarSecoes(alvo.propostaId, anteriores.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    try {
      const atualizada = await propostaSecoesService.update(id, patch);
      aplicarSecoes(alvo.propostaId, anteriores.map((s) => (s.id === id ? atualizada : s)));
      return true;
    } catch (err: any) {
      aplicarSecoes(alvo.propostaId, anteriores);
      toast.error('Falha ao salvar a seção.', err.message);
      return false;
    }
  }, [aplicarSecoes, secoesDe, secoesProposta, toast]);

  const handleRemoveSecao = useCallback(async (id: string) => {
    const alvo = secoesProposta.find((s) => s.id === id);
    if (!alvo) return;
    const anteriores = secoesDe(alvo.propostaId);
    aplicarSecoes(alvo.propostaId, anteriores.filter((s) => s.id !== id));
    try {
      await propostaSecoesService.remove(id);
    } catch (err: any) {
      aplicarSecoes(alvo.propostaId, anteriores);
      toast.error('Falha ao remover a seção.', err.message);
    }
  }, [aplicarSecoes, secoesDe, secoesProposta, toast]);

  /**
   * Troca a seção de lugar com a vizinha do mesmo bloco.
   *
   * A vizinha é escolhida aqui, e não no painel, porque quem sabe a ordem real
   * é o estado: a tela mostra `antes` e `depois` em listas separadas, e mover
   * "para cima" a primeira de `depois` não pode saltar para dentro de `antes`.
   */
  const handleReordenarSecao = useCallback(async (id: string, direcao: -1 | 1) => {
    const alvo = secoesProposta.find((s) => s.id === id);
    if (!alvo) return;
    const bloco = secoesDe(alvo.propostaId)
      .filter((s) => s.posicao === alvo.posicao)
      .sort((a, b) => a.ordem - b.ordem);
    const i = bloco.findIndex((s) => s.id === id);
    const vizinha = bloco[i + direcao];
    if (!vizinha) return;

    const anteriores = secoesDe(alvo.propostaId);
    aplicarSecoes(
      alvo.propostaId,
      anteriores.map((s) => {
        if (s.id === alvo.id) return { ...s, ordem: vizinha.ordem };
        if (s.id === vizinha.id) return { ...s, ordem: alvo.ordem };
        return s;
      })
    );
    try {
      await propostaSecoesService.trocarOrdem(alvo, vizinha);
    } catch (err: any) {
      aplicarSecoes(alvo.propostaId, anteriores);
      toast.error('Falha ao reordenar o descritivo.', err.message);
    }
  }, [aplicarSecoes, secoesDe, secoesProposta, toast]);

  const carteira = useMemo(() => propostas.filter((p) => !p.aditivoObraId), [propostas]);

  const vincularAditivo = useCallback(async (id: string, aditivoId: string) => {
    await propostasService.vincularAditivo(id, aditivoId);
    setPropostas((prev) => prev.map((p) => (p.id === id ? { ...p, aditivoId } : p)));
  }, []);

  return useMemo(() => ({
    // `propostas` é a carteira de venda; os orçamentos de aditivo só em `todasPropostas`.
    propostas: carteira,
    todasPropostas: propostas,
    vincularAditivo,
    itensProposta,
    gruposProposta,
    secoesProposta,
    loading, falhou,
    carregandoDetalhe,
    carregarDetalheProposta,
    handleAddProposta,
    handleUpdateProposta,
    handleDuplicarProposta,
    handleUpdateBdiVisivelPdf,
    handleUpdateApresentacao,
    handleGerarLinkAceite,
    sincronizarRespostaDoCliente,
    handleUpdateStatusProposta,
    handleUpdateBdi,
    handleUpdateModalidade,
    handleAddRevision,
    handleDeleteProposta,
    handleAddItemProposta,
    handleCarregarComposicao,
    handleCarregarFolhasCatalogo,
    handleCopiarComposicaoDoCatalogo,
    handleAjustarComponente,
    handleAddComponente,
    handleRemoverComponente,
    handleSalvarNoCatalogo,
    handleAjustarItemProposta,
    handleAjustarQuantidadeItemProposta,
    handleRemoveItemProposta,
    handleAddSecao,
    handleInserirModeloNaProposta,
    handleUpdateSecao,
    handleRemoveSecao,
    handleReordenarSecao,
    handleCriarGrupo,
    handleRenomearGrupo,
    handleCronogramaGrupo,
    handleExcluirGrupo,
    handleMoverItemParaGrupo,
    handleReordenarItem,
    handleReordenarGrupo,
    handleAtualizarPrecos,
  }), [carteira, vincularAditivo, propostas, itensProposta, gruposProposta, secoesProposta, loading, falhou, carregandoDetalhe, carregarDetalheProposta, handleAddProposta, handleUpdateProposta, handleDuplicarProposta, handleUpdateBdiVisivelPdf, handleUpdateApresentacao, handleGerarLinkAceite, sincronizarRespostaDoCliente, handleUpdateStatusProposta, handleUpdateBdi, handleUpdateModalidade, handleAddRevision, handleDeleteProposta, handleAddItemProposta, handleCarregarComposicao, handleCarregarFolhasCatalogo, handleCopiarComposicaoDoCatalogo, handleAjustarComponente, handleAddComponente, handleRemoverComponente, handleSalvarNoCatalogo, handleAjustarItemProposta, handleAjustarQuantidadeItemProposta, handleRemoveItemProposta, handleAddSecao, handleInserirModeloNaProposta, handleUpdateSecao, handleRemoveSecao, handleReordenarSecao, handleCriarGrupo, handleRenomearGrupo, handleCronogramaGrupo, handleExcluirGrupo, handleMoverItemParaGrupo, handleReordenarItem, handleReordenarGrupo, handleAtualizarPrecos]);
}
