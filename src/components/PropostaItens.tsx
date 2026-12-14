import { Fragment, useEffect, useMemo, useState } from 'react';
import type { ComposicaoBdi } from '../lib/bdi';
import {
  Calculator, Plus, Trash2, Search, Percent, Package, Lock,
  ChevronDown, ChevronRight, Layers, FolderPlus, Pencil, GripVertical, RefreshCw,
} from 'lucide-react';
import {
  Proposta,
  ItemProposta,
  GrupoProposta,
  ComponenteItemProposta,
  FolhaComposicao,
  InsumoCatalogo,
  Fornecedor,
  CategoriaCusto,
  AjustePreco,
} from '../types';
import { NovoItemProposta, NovoComponenteItemProposta } from '../services/itensPropostaService';
import { FiltroCatalogo } from '../services/catalogoService';
import ComposicaoItemProposta from './propostas/ComposicaoItemProposta';
import ModalCamadasBdi from './propostas/ModalCamadasBdi';
import ModalAtualizarPrecos from './propostas/ModalAtualizarPrecos';
import type { MudancaPreco } from '../services/itensPropostaService';
import {
  ajusteParaPrecoAlvo,
  deltaAjuste,
  descreveAjuste,
  melhorPreco,
  categoriaCustoDoInsumo,
  formatBRL,
  cotacaoVencida,
} from '../lib/preco';
import { useFeedback } from './FeedbackContext';
import Spinner from './Spinner';
import {
  Button, CAMPO_LARGURA, Checkbox, Chip, ALVO,
  Field, IconButton, Input, Modal, ModalForm, Select, Td, Th,
  Titulo, Typography,
} from './ui';
import SelectUnidade from './SelectUnidade';
import { UNIDADE_PADRAO } from '../constants/unidades';
import { useValidacao } from '../hooks/useValidacao';
import { lerDecimal, vazio } from '../lib/validacao';
import SelectGrupo from './catalogo/SelectGrupo';
import { dividirPorNatureza, materialDaLinha, naturezasForaDaModalidade } from '../lib/divisaoNatureza';
import { MODALIDADES, type ModalidadeProposta } from '../lib/materiaisProposta';
import { CATEGORIAS_CUSTO, rotuloCategoriaCusto, rotuloCategoriaInsumo } from '../constants/categorias';

/**
 * Os seis handlers da composição viajam agrupados, como o `descritivo` já faz:
 * eles atravessam três componentes até chegar aqui, e passá-los soltos
 * devolveria o prop-drilling que a §1.2 da auditoria fechou.
 */
export interface AcoesComposicaoProposta {
  /** Preço atual do banco contra o do orçamento; `aplicar` false = só a prévia. */
  onAtualizarPrecos: (propostaId: string, aplicar: boolean) => Promise<MudancaPreco[]>;
  onCarregar: (itemId: string) => Promise<ComponenteItemProposta[] | null>;
  /** Insumos finais das composições do catálogo — para o quantitativo de materiais. */
  onCarregarFolhas: (ids: string[]) => Promise<FolhaComposicao[] | null>;
  onCopiarDoCatalogo: (itemId: string, propostaId: string) => Promise<unknown>;
  onAjustarComponente: (
    componenteId: string,
    itemId: string,
    propostaId: string,
    patch: { coeficiente: number; precoUnitario: number }
  ) => Promise<unknown>;
  onAddComponente: (
    itemId: string,
    propostaId: string,
    novo: NovoComponenteItemProposta
  ) => Promise<unknown>;
  onRemoverComponente: (
    componenteId: string,
    itemId: string,
    propostaId: string
  ) => Promise<unknown>;
  onSalvarNoCatalogo: (itemId: string) => Promise<unknown>;
}

/** Grupos do orçamento (Fundação, Alvenaria…) — um nível só; viram etapas na conversão. */
export interface AcoesGruposProposta {
  onCriar: (propostaId: string, nome: string) => Promise<GrupoProposta | null>;
  onRenomear: (id: string, nome: string) => Promise<boolean>;
  onExcluir: (id: string) => Promise<void>;
  onMoverItem: (itemId: string, grupoId: string | null) => Promise<void>;
  /** Arraste do grupo inteiro: antes de `antesDeId` (`null` = no fim). */
  onReordenarGrupo: (grupoId: string, antesDeId: string | null) => Promise<void>;
  /** Arraste: põe o item no grupo antes de `antesDeId` (`null` = no fim). */
  onReordenar: (itemId: string, grupoId: string | null, antesDeId: string | null) => Promise<void>;
  /** Cronograma da proposta: pessoas, duração e início do grupo (`null` limpa). */
  onCronograma: (id: string, patch: { equipe?: number | null; duracaoDias?: number | null; inicioDia?: number | null }) => Promise<boolean>;
}

/**
 * Orçamento da PROPOSTA — montado item a item a partir do catálogo, somado de
 * baixo para cima e acrescido de BDI. É o caminho que faltava para orçar antes
 * de vender: até então a proposta era um único número digitado e o catálogo só
 * conseguia alimentar o orçamento de uma obra que já existia.
 *
 * O preço de cada item é `base + ajuste desta proposta`. Mexer no ajuste nunca
 * altera o preço de referência do catálogo — a base fica registrada para se
 * saber de onde o número partiu.
 */

interface PropostaItensProps {
  proposta: Proposta;
  itens: ItemProposta[];
  gruposOrcamento: GrupoProposta[];
  grupos: AcoesGruposProposta;
  catalogo: InsumoCatalogo[];
  fornecedores: Fornecedor[];
  /** Somente leitura quando a proposta já virou obra, foi aprovada ou rejeitada. */
  bloqueado: boolean;
  /** Os itens desta proposta ainda estão sendo buscados. */
  carregando?: boolean;
  /** Por que está travado — mostrado no lugar do botão de adicionar item. */
  motivoBloqueio?: string;
  aplicarFiltroCatalogo: (patch: Partial<FiltroCatalogo>) => void;
  composicao: AcoesComposicaoProposta;
  onAddItem: (novo: NovoItemProposta) => Promise<ItemProposta | null>;
  onAjustarItem: (id: string, ajuste: AjustePreco) => Promise<ItemProposta | null>;
  onAjustarQuantidade: (id: string, quantidade: number) => Promise<ItemProposta | null>;
  onRemoveItem: (id: string) => Promise<void>;
  onUpdateBdi: (id: string, bdi: number, composicao?: ComposicaoBdi | null) => Promise<void>;
  /** Modalidade de contratação: na "só mão de obra" o material sai do valor. */
  modalidade?: ModalidadeProposta;
}

/** Célula numérica na tabela empilhada: o nome da coluna vai junto do valor. */
const EMPILHADA = '@max-[40rem]:bg-transparent @max-[40rem]:text-left @max-[40rem]:border-0 @max-[40rem]:px-2 @max-[40rem]:py-1 @max-[40rem]:before:block @max-[40rem]:before:font-sans @max-[40rem]:before:font-normal @max-[40rem]:before:text-slate-500';

export default function PropostaItens({
  proposta,
  itens,
  gruposOrcamento,
  grupos,
  catalogo,
  fornecedores,
  bloqueado,
  carregando = false,
  motivoBloqueio,
  aplicarFiltroCatalogo,
  composicao,
  onAddItem,
  onAjustarItem,
  onAjustarQuantidade,
  onRemoveItem,
  onUpdateBdi,
  modalidade,
}: PropostaItensProps) {
  const { toast, confirm } = useFeedback();
  const { erros, validar, limparErro, areaRef } = useValidacao<'descricao' | 'quantidade' | 'preco'>();
  // O BDI é um controle solto no painel de totais, não parte do formulário de
  // item avulso — hook próprio para um erro não acender o campo do outro.
  const { erros: errosBdi, validar: validarBdi, limparErro: limparErroBdi } = useValidacao<'bdi'>();
  const [showSeletor, setShowSeletor] = useState(false);
  const [buscaCatalogo, setBuscaCatalogo] = useState('');
  const [grupoCatalogo, setGrupoCatalogo] = useState<string | undefined>();
  const [bdiLocal, setBdiLocal] = useState(String(proposta.bdiPercentual));
  /** Grupo em edição no diálogo: `null` = fechado, `'novo'` = criando. */
  const [grupoEditado, setGrupoEditado] = useState<GrupoProposta | 'novo' | null>(null);
  const [atualizandoPrecos, setAtualizandoPrecos] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);
  /** Onde o item cairia: o id de uma linha ou de um cabeçalho de grupo, e o lado. */
  const [alvo, setAlvo] = useState<{ id: string; depois: boolean } | null>(null);
  const encerrarArraste = () => { setArrastando(null); setAlvo(null); };
  const [grupoArrastado, setGrupoArrastado] = useState<string | null>(null);
  const [grupoSobre, setGrupoSobre] = useState<string | null>(null);
  const encerrarArrasteGrupo = () => { setGrupoArrastado(null); setGrupoSobre(null); };
  /** Quem vem de cima cai depois do grupo apontado; quem vem de baixo, antes. */
  const soltarGrupo = (id: string, sobreId: string) => {
    const ordem = gruposOrcamento.map((g) => g.id);
    const desce = ordem.indexOf(id) < ordem.indexOf(sobreId);
    void grupos.onReordenarGrupo(id, desce ? ordem[ordem.indexOf(sobreId) + 1] ?? null : sobreId);
  };
  /** Para onde vão os itens adicionados pelo seletor. '' = "Sem grupo". */
  const [grupoAlvo, setGrupoAlvo] = useState('');

  /** Item cuja composição está aberta na tabela. Um por vez. */
  const [itemAberto, setItemAberto] = useState<string | null>(null);
  const [componentes, setComponentes] = useState<ComponenteItemProposta[]>([]);
  const [carregandoComposicao, setCarregandoComposicao] = useState(false);

  /**
   * Abre (ou fecha) a composição de um item.
   *
   * A composição é buscada por DEMANDA e não junto com a lista: uma proposta de
   * 40 atividades com 15 componentes cada são 600 linhas que ninguém pediu para
   * ver. O que a lista já tem — quantos componentes e quanto custam — vem
   * agregado da view, e é o suficiente para a linha fechada.
   */
  const alternarComposicao = async (item: ItemProposta) => {
    if (itemAberto === item.id) {
      setItemAberto(null);
      setComponentes([]);
      return;
    }
    setItemAberto(item.id);
    setComponentes([]);
    setCarregandoComposicao(true);
    const lista = await composicao.onCarregar(item.id);
    setCarregandoComposicao(false);
    if (lista) setComponentes(lista);
  };

  /** Toda escrita em composição relê a lista do item aberto. */
  const recarregarComposicao = async (itemId: string) => {
    const lista = await composicao.onCarregar(itemId);
    if (lista) setComponentes(lista);
  };

  useEffect(() => setBdiLocal(String(proposta.bdiPercentual)), [proposta.id, proposta.bdiPercentual]);

  // A busca do seletor roda no servidor (o catálogo é paginado) — debounce para
  // não disparar uma consulta por tecla.
  useEffect(() => {
    if (!showSeletor) return;
    // O grupo vai junto: o filtro do catálogo é estado COMPARTILHADO com a aba
    // Catálogo, e mandar só a busca herdaria o grupo que ficou escolhido lá.
    const t = setTimeout(() => aplicarFiltroCatalogo({ busca: buscaCatalogo, grupoId: grupoCatalogo, ativo: true }), 350);
    return () => clearTimeout(t);
  }, [buscaCatalogo, grupoCatalogo, showSeletor]);

  /**
   * A soma é feita aqui, mas com o MESMO arredondamento do servidor: ele soma
   * linha a linha já arredondada (`sum(round(quantidade * preco_unitario, 2))`)
   * e aqui se somava direto, o que rendia divergência de centavos contra o
   * `valor_itens` que fica gravado — e que é o número que vai para o PDF e para
   * a obra na conversão.
   *
   * Manter a conta local é deliberado: entre gravar um item e o refreshTotais
   * responder, `proposta.valorItens` está defasado, e exibir o valor do servidor
   * mostraria um total incoerente com a tabela logo acima. Os derivados do
   * servidor entram como conferência, no aviso ao pé do quadro.
   */
  const linha = (quantidade: number, preco: number) => Math.round(quantidade * preco * 100) / 100;

  const somaItens = useMemo(
    () => itens.reduce((s, i) => s + linha(i.quantidade, i.precoUnitario), 0),
    [itens]
  );
  // Sem equivalente no servidor — a base é anterior ao ajuste desta proposta.
  const somaBase = useMemo(
    () => itens.reduce((s, i) => s + linha(i.quantidade, i.precoUnitarioBase), 0),
    [itens]
  );
  const totalAjustes = somaItens - somaBase;
  const bdiValor = somaItens * (proposta.bdiPercentual / 100);
  const totalComBdi = Math.round(somaItens * (1 + proposta.bdiPercentual / 100) * 100) / 100;

  // Mão de obra × material × terceirizado sai dos pesos que o banco grava em
  // cada item ao abrir a composição — ver `lib/divisaoNatureza.ts`.
  const porNatureza = useMemo(
    () => dividirPorNatureza(itens.map((i) => ({ item: i, total: linha(i.quantidade, i.precoUnitario) }))),
    [itens]
  );
  // O valor só do que a modalidade contrata — a mesma conta de
  // fn_sync_valor_proposta, e por isso o mesmo número do PDF e do contrato.
  const fora = naturezasForaDaModalidade(modalidade);
  const custoFora = useMemo(
    () => fora.length === 0 ? 0 : Math.round(
      itens.reduce((s, i) => s + materialDaLinha(i, linha(i.quantidade, i.precoUnitario)), 0) * 100
    ) / 100,
    [itens, fora]
  );
  const subtotalDaModalidade = Math.round((somaItens - custoFora) * 100) / 100;
  const totalDaModalidade = Math.round(subtotalDaModalidade * (1 + proposta.bdiPercentual / 100) * 100) / 100;

  // Sem grupos a tabela fica como sempre foi, sem cabeçalhos. Com grupos, os
  // itens soltos (ou de um grupo que não está na lista) caem em "Sem grupo".
  const secoes = useMemo(() => {
    if (gruposOrcamento.length === 0) return [{ grupo: undefined, itens }];
    const ids = new Set(gruposOrcamento.map((g) => g.id));
    const lista: { grupo?: GrupoProposta; itens: ItemProposta[] }[] =
      gruposOrcamento.map((g) => ({ grupo: g, itens: itens.filter((i) => i.grupoId === g.id) }));
    const soltos = itens.filter((i) => !i.grupoId || !ids.has(i.grupoId));
    return soltos.length > 0 ? [...lista, { grupo: undefined, itens: soltos }] : lista;
  }, [gruposOrcamento, itens]);

  /** A linha deste insumo no grupo escolhido no seletor, se já existir. */
  const noGrupoAlvo = (insumoId: string) =>
    itens.find((i) => i.catalogoInsumoId === insumoId && (i.grupoId ?? '') === grupoAlvo);

  const nomeFornecedor = (id?: string) => fornecedores.find((f) => f.id === id)?.empresa;

  /**
   * Insumos marcados no seletor, com a quantidade digitada. A chave é o id, então a
   * marcação sobrevive a uma nova busca. Antes cada clique gravava direto, sem
   * confirmação, e clicar de novo somava +1 escondido.
   */
  const [marcados, setMarcados] = useState<Record<string, { insumo: InsumoCatalogo; quantidade: string }>>({});
  const [adicionando, setAdicionando] = useState(false);
  // Insumo que já está no grupo alvo não entra de novo: a quantidade é ajustada no orçamento.
  // Concreto na Fundação e concreto nos Pilares são duas linhas, por isso o teste é por grupo.
  const aAdicionar = Object.values(marcados).filter(({ insumo }) => !noGrupoAlvo(insumo.id));
  const nomeGrupoAlvo = gruposOrcamento.find((g) => g.id === grupoAlvo)?.nome;

  const alternarMarcado = (insumo: InsumoCatalogo) =>
    setMarcados((prev) => {
      const { [insumo.id]: atual, ...resto } = prev;
      return atual ? resto : { ...prev, [insumo.id]: { insumo, quantidade: '1' } };
    });

  const adicionarMarcados = async () => {
    const invalido = aAdicionar.find(({ quantidade }) => !(lerDecimal(quantidade) > 0));
    if (invalido) {
      toast.error('Quantidade inválida.', `${invalido.insumo.descricao}: informe um número maior que zero.`);
      return;
    }
    setAdicionando(true);
    let feitos = 0;
    for (const [k, { insumo, quantidade }] of aAdicionar.entries()) {
      const melhor = melhorPreco(insumo);
      const criado = await onAddItem({
        propostaId: proposta.id,
        catalogoInsumoId: insumo.id,
        descricao: insumo.descricao,
        unidade: insumo.unidade,
        categoria: categoriaCustoDoInsumo(insumo.categoria),
        quantidade: lerDecimal(quantidade),
        precoUnitarioBase: melhor.preco,
        ajuste: { tipo: 'Nenhum', valor: 0 },
        fornecedorId: melhor.fornecedorId,
        ordem: itens.length + k,
        grupoId: grupoAlvo || undefined,
      });
      // Falhou: o hook já avisou o motivo; o que não entrou continua marcado.
      if (!criado) break;
      feitos++;
      setMarcados((prev) => {
        const { [insumo.id]: _feito, ...resto } = prev;
        return resto;
      });
    }
    setAdicionando(false);
    if (feitos > 0) {
      toast.success(
        `${feitos} ${feitos === 1 ? 'item adicionado' : 'itens adicionados'} à proposta.`,
        'Ajuste quantidade e preço no orçamento, se precisar.'
      );
    }
  };

  const [avulsoDesc, setAvulsoDesc] = useState('');
  const [avulsoUn, setAvulsoUn] = useState(UNIDADE_PADRAO);
  const [avulsoQtd, setAvulsoQtd] = useState('1');
  const [avulsoPreco, setAvulsoPreco] = useState('');
  const [avulsoCategoria, setAvulsoCategoria] = useState<CategoriaCusto>('Materiais');

  const adicionarAvulso = async () => {
    const preco = parseFloat(avulsoPreco);
    const qtd = parseFloat(avulsoQtd);
    if (
      !validar([
        { campo: 'descricao', invalido: vazio(avulsoDesc), erro: 'Descreva o item avulso.' },
        { campo: 'quantidade', invalido: Number.isNaN(qtd) || qtd <= 0, erro: 'A quantidade deve ser maior que zero.' },
        { campo: 'preco', invalido: Number.isNaN(preco) || preco <= 0, erro: 'O preço deve ser maior que zero.' },
      ])
    ) return;
    const criado = await onAddItem({
      propostaId: proposta.id,
      descricao: avulsoDesc.trim(),
      unidade: avulsoUn,
      categoria: avulsoCategoria,
      quantidade: qtd,
      precoUnitarioBase: preco,
      ajuste: { tipo: 'Nenhum', valor: 0 },
      ordem: itens.length,
      grupoId: grupoAlvo || undefined,
    });
    if (criado) {
      setAvulsoDesc('');
      setAvulsoQtd('1');
      setAvulsoPreco('');
      toast.success('Item avulso adicionado.');
    }
  };

  const [salvandoBdi, setSalvandoBdi] = useState(false);
  const [comporBdi, setComporBdi] = useState(false);

  const salvarBdi = async () => {
    const bdi = parseFloat(bdiLocal);
    if (!validarBdi([{ campo: 'bdi', invalido: Number.isNaN(bdi) || bdi < -100 || bdi > 1000, erro: 'Informe um percentual entre -100 e 1000.' }])) {
      setBdiLocal(String(proposta.bdiPercentual));
      return;
    }
    if (bdi === proposta.bdiPercentual) return;
    setSalvandoBdi(true);
    await onUpdateBdi(proposta.id, bdi);
    setSalvandoBdi(false);
    // Em falha o hook reverte `proposta`, e o efeito acima devolve o campo ao
    // percentual anterior — o campo nunca fica exibindo um BDI que não gravou.
  };

  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <div className="flex justify-between items-center">
        <Titulo papel="item" como="h2" className="flex items-center gap-1.5">
          <Calculator size={14} className="text-slate-500" />
          <span>
            Orçamento da proposta{' '}
            {carregando ? '' : `(${itens.length} ${itens.length === 1 ? 'item' : 'itens'})`}
          </span>
        </Titulo>
        {carregando ? null : !bloqueado ? (
          <div className="flex gap-2">
            {proposta.status === 'Elaboração' && itens.some((i) => i.catalogoInsumoId || i.qtdComponentes > 0) && (
              <Button
                variante="secundario"
                tamanho="sm"
                onClick={() => {
                  // A composição aberta mostraria os preços de antes.
                  setItemAberto(null);
                  setAtualizandoPrecos(true);
                }}
              >
                <RefreshCw size={12} /> Atualizar preços
              </Button>
            )}
            <Button variante="secundario" tamanho="sm" onClick={() => setGrupoEditado('novo')}>
              <FolderPlus size={12} /> Novo grupo
            </Button>
            <Button variante="secundario" tamanho="sm" onClick={() => setShowSeletor(true)}>
              <Plus size={12} /> Adicionar item
            </Button>
          </div>
        ) : (
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
            <Lock size={12} /> Somente leitura
          </span>
        )}
      </div>

      {bloqueado && motivoBloqueio && (
        <Typography type="body-xs" color="muted" className="bg-slate-50 border border-slate-200 rounded-xl p-2 leading-relaxed">
          {motivoBloqueio}
        </Typography>
      )}

      {carregando ? (
        <div className="p-6 border border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center gap-2 text-slate-500">
          <Spinner size={16} />
          <Typography type="body-xs">Carregando o orçamento...</Typography>
        </div>
      ) : itens.length === 0 && gruposOrcamento.length === 0 ? (
        <div className="p-4 border border-dashed border-slate-200 rounded-xl text-center space-y-1.5">
          <Package size={20} className="text-slate-300 mx-auto" aria-hidden />
          <Typography type="body-xs" weight="semibold" color="muted">
            Esta proposta usa o valor digitado: <span className="font-mono">{formatBRL(proposta.valorManual)}</span>
          </Typography>
          <Typography type="body-xs" color="muted" className="max-w-md mx-auto leading-relaxed">
            Ao adicionar itens do catálogo, o valor passa a ser calculado (soma dos itens + BDI) e o quantitativo é
            herdado pela obra na conversão. O valor digitado fica guardado e volta a valer se os itens forem removidos.
          </Typography>
        </div>
      ) : (
        <>
          {/* Sem largura para as colunas, cada item vira um bloco: rolar para o lado escondia o total. */}
          <div className="@container border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs @max-[40rem]:block">
                <thead className="bg-slate-50 border-b border-slate-200 @max-[40rem]:hidden">
                  <tr className="text-left text-slate-500 font-semibold">
                    <Th>Item</Th>
                    <Th align="right" className="w-20">Qtd</Th>
                    <Th align="right" className="w-24">Base</Th>
                    <Th align="right" className="w-28">Ajuste</Th>
                    <Th align="right" className="w-28">Unit. final</Th>
                    <Th align="right" className="w-28">Total</Th>
                    <Th className="w-8" />
                  </tr>
                </thead>
                  {secoes.map((secao) => (
                  <tbody
                    key={secao.grupo?.id ?? 'sem-grupo'}
                    className={`@max-[40rem]:block divide-y divide-slate-100 border-t border-slate-100 ${
                      grupoArrastado && grupoArrastado === secao.grupo?.id ? 'opacity-50' : ''
                    } ${secao.grupo && grupoSobre === secao.grupo.id && grupoSobre !== grupoArrastado ? 'bg-blue-50' : ''}`}
                    onDragOver={(e) => {
                      if (!grupoArrastado || !secao.grupo) return;
                      e.preventDefault();
                      setGrupoSobre(secao.grupo.id);
                    }}
                    onDrop={(e) => {
                      if (!grupoArrastado || !secao.grupo) return;
                      e.preventDefault();
                      soltarGrupo(grupoArrastado, secao.grupo.id);
                      encerrarArrasteGrupo();
                    }}
                  >
                  {gruposOrcamento.length > 0 && (
                    <tr
                      className={`@max-[40rem]:flex @max-[40rem]:flex-wrap @max-[40rem]:items-center ${
                        alvo?.id === (secao.grupo?.id ?? 'sem-grupo') ? 'bg-blue-100'
                          : secao.grupo ? 'bg-blue-50 [&>td:first-child]:border-l-4 [&>td:first-child]:border-blue-600'
                          : 'bg-slate-100'
                      }`}
                      onDragOver={(e) => {
                        if (!arrastando) return;
                        e.preventDefault();
                        setAlvo({ id: secao.grupo?.id ?? 'sem-grupo', depois: false });
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (arrastando) void grupos.onReordenar(arrastando, secao.grupo?.id ?? null, null);
                        encerrarArraste();
                      }}
                    >
                      <Td colSpan={5} className="@max-[40rem]:flex-1">
                        <div className="flex items-center gap-2">
                          {secao.grupo && !bloqueado && (
                            <button
                              type="button"
                              draggable
                              aria-label={`Mover o grupo ${secao.grupo.nome}: arraste, ou use as setas para cima e para baixo`}
                              title="Arraste para mudar a ordem dos grupos"
                              onDragStart={(e) => {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', secao.grupo!.id);
                                const cabecalho = e.currentTarget.closest('tr');
                                if (cabecalho) e.dataTransfer.setDragImage(cabecalho, 16, 16);
                                setGrupoArrastado(secao.grupo!.id);
                              }}
                              onDragEnd={encerrarArrasteGrupo}
                              onKeyDown={(e) => {
                                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                                e.preventDefault();
                                const k = gruposOrcamento.findIndex((g) => g.id === secao.grupo!.id);
                                const vizinho = gruposOrcamento[e.key === 'ArrowUp' ? k - 1 : k + 1];
                                if (vizinho) soltarGrupo(secao.grupo!.id, vizinho.id);
                              }}
                              className={`${ALVO.sm} inline-flex shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 active:cursor-grabbing`}
                            >
                              <GripVertical size={14} aria-hidden="true" />
                            </button>
                          )}
                          <span className="font-semibold text-slate-800">{secao.grupo?.nome ?? 'Sem grupo'}</span>
                          <span className="text-slate-500">
                            {secao.itens.length === 0 ? 'nenhum item' : `${secao.itens.length} ${secao.itens.length === 1 ? 'item' : 'itens'}`}
                          </span>
                          {secao.grupo && !bloqueado && (
                            <>
                              <IconButton rotulo={`Renomear o grupo ${secao.grupo.nome}`} tamanho="sm" onClick={() => setGrupoEditado(secao.grupo!)}>
                                <Pencil size={12} />
                              </IconButton>
                              <IconButton
                                rotulo={`Excluir o grupo ${secao.grupo.nome}`}
                                tom="perigo"
                                tamanho="sm"
                                onClick={() => {
                                  const g = secao.grupo!;
                                  confirm({
                                    title: 'Excluir grupo',
                                    message: `Excluir o grupo "${g.nome}"? Os itens dele não são apagados: voltam para "Sem grupo".`,
                                    onConfirm: () => grupos.onExcluir(g.id),
                                  });
                                }}
                              >
                                <Trash2 size={12} />
                              </IconButton>
                            </>
                          )}
                        </div>
                      </Td>
                      <Td align="right" className="font-mono font-semibold text-slate-800" title="Subtotal do grupo, sem BDI">
                        {formatBRL(secao.itens.reduce((s, i) => s + linha(i.quantidade, i.precoUnitario), 0))}
                      </Td>
                      <Td className="@max-[40rem]:hidden" />
                    </tr>
                  )}
                  {secao.itens.map((item) => {
                    const delta = deltaAjuste(item.precoUnitarioBase, item.ajuste);
                    const aberto = itemAberto === item.id;
                    // Tem composição, ou pode ganhar uma copiando a do catálogo.
                    const temComposicao = item.qtdComponentes > 0;
                    const podeAbrirComposicao = temComposicao || !!item.catalogoInsumoId;
                    // A ORIGEM do item, em uma palavra. Dois estados possíveis, e
                    // eles decidem coisas diferentes: de onde veio o preço, o que
                    // "salvar no catálogo" tem para salvar e se há composição.
                    const origem = item.catalogoInsumoId ? 'catálogo' : 'avulso';
                    return (
                    /* `Fragment` com `key` e não `<>`: a linha do item e a da
                       composição são irmãs dentro do mesmo `map`, e o atalho
                       não aceita chave. */
                    <Fragment key={item.id}>
                      <tr
                        className={`@max-[40rem]:flex @max-[40rem]:flex-wrap @max-[40rem]:items-end @max-[40rem]:py-2 hover:bg-slate-50 ${arrastando === item.id ? 'opacity-50' : ''} ${
                          alvo?.id === item.id ? (alvo.depois ? '[&>td]:border-b-2 [&>td]:border-blue-600' : '[&>td]:border-t-2 [&>td]:border-blue-600') : ''
                        }`}
                        onDragOver={(e) => {
                          if (!arrastando) return;
                          e.preventDefault();
                          const r = e.currentTarget.getBoundingClientRect();
                          setAlvo({ id: item.id, depois: e.clientY > r.top + r.height / 2 });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (arrastando && arrastando !== item.id) {
                            // Depois desta linha = antes da próxima do mesmo grupo (fora a arrastada).
                            const semArrastado = secao.itens.filter((i) => i.id !== arrastando);
                            const k = semArrastado.findIndex((i) => i.id === item.id);
                            const antesDe = alvo?.depois ? semArrastado[k + 1]?.id ?? null : item.id;
                            void grupos.onReordenar(arrastando, secao.grupo?.id ?? null, antesDe);
                          }
                          encerrarArraste();
                        }}
                      >
                        <Td className="@max-[40rem]:basis-full @max-[40rem]:border-0 @max-[40rem]:bg-transparent">
                          <div className="flex items-start gap-1.5">
                            {!bloqueado && (
                              <button
                                type="button"
                                draggable
                                aria-label={`Mover ${item.descricao}: arraste, ou use as setas para cima e para baixo`}
                                title="Arraste para mudar a ordem ou o grupo"
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', item.id);
                                  const linhaArrastada = e.currentTarget.closest('tr');
                                  if (linhaArrastada) e.dataTransfer.setDragImage(linhaArrastada, 16, 16);
                                  setArrastando(item.id);
                                }}
                                onDragEnd={encerrarArraste}
                                onKeyDown={(e) => {
                                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                                  e.preventDefault();
                                  const k = secao.itens.findIndex((i) => i.id === item.id);
                                  const destino = e.key === 'ArrowUp' ? k - 1 : k + 1;
                                  if (destino < 0 || destino >= secao.itens.length) return;
                                  const antesDe = e.key === 'ArrowUp' ? secao.itens[destino].id : secao.itens[k + 2]?.id ?? null;
                                  void grupos.onReordenar(item.id, secao.grupo?.id ?? null, antesDe);
                                }}
                                className={`${ALVO.sm} mt-0.5 inline-flex shrink-0 cursor-grab items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 active:cursor-grabbing`}
                              >
                                <GripVertical size={14} aria-hidden="true" />
                              </button>
                            )}
                            {/* O botão de abrir só existe quando há o que abrir:
                                um chevron que não expande nada é a promessa que
                                a tela não cumpre. */}
                            {podeAbrirComposicao ? (
                              <button
                                type="button"
                                aria-expanded={aberto}
                                aria-label={`${aberto ? 'Fechar' : 'Abrir'} a composição de ${item.descricao}`}
                                onClick={() => alternarComposicao(item)}
                                className={`${ALVO.sm} mt-0.5 inline-flex shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:text-blue-600`}
                              >
                                {aberto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              </button>
                            ) : (
                              <span className={`${ALVO.sm} shrink-0`} aria-hidden="true" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 leading-tight">{item.descricao}</div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-1">
                                <span>
                                  {rotuloCategoriaCusto(item.categoria)} · {item.unidade} · {origem}
                                  {nomeFornecedor(item.fornecedorId) ? ` · ${nomeFornecedor(item.fornecedorId)}` : ''}
                                </span>
                                {gruposOrcamento.length > 0 && !bloqueado && (
                                  <Select
                                    aria-label={`Grupo de ${item.descricao}`}
                                    tamanho="sm"
                                    largura="automatica"
                                    value={item.grupoId ?? ''}
                                    onChange={(e) => grupos.onMoverItem(item.id, e.target.value || null)}
                                  >
                                    <option value="">Sem grupo</option>
                                    {gruposOrcamento.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                                  </Select>
                                )}
                                {temComposicao && (
                                  <Chip tom="informativo" className="px-1.5 py-0">
                                    <Layers size={12} /> {item.qtdComponentes}
                                  </Chip>
                                )}
                                {/* O selo que responde "esta composição ainda é
                                    a da referência?" sem abrir a árvore. */}
                                {item.linhasAjustadas > 0 && (
                                  <Chip tom="atencao" className="px-1.5 py-0">
                                    {item.linhasAjustadas === 1
                                      ? '1 linha adaptada'
                                      : `${item.linhasAjustadas} adaptadas`}
                                  </Chip>
                                )}
                              </div>
                            </div>
                          </div>
                          {/* O motivo só aparece quando existe ajuste: numa
                              linha com preço de catálogo não há o que
                              justificar, e um campo vazio por item encheria a
                              tabela de ruído. */}
                          {bloqueado ? (
                            item.ajuste.motivo && (
                              <div className="text-xs text-slate-500 italic mt-0.5">"{item.ajuste.motivo}"</div>
                            )
                          ) : (
                            delta !== 0 && (
                              <InputMotivo
                                item={item}
                                onSalvar={(motivo) => onAjustarItem(item.id, { ...item.ajuste, motivo })}
                              />
                            )
                          )}
                        </Td>

                        <Td align="right" className={`${EMPILHADA} @max-[40rem]:before:content-['Qtd'] @max-[40rem]:[&_input]:w-28`}>
                          {bloqueado ? (
                            <span className="font-mono">{item.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}</span>
                          ) : (
                            <InputQuantidade
                              item={item}
                              onAjustar={(q) => onAjustarQuantidade(item.id, q)}
                            />
                          )}
                        </Td>

                        <Td align="right" className={`font-mono text-slate-500 ${EMPILHADA} @max-[40rem]:before:content-['Base']`}>
                          {formatBRL(item.precoUnitarioBase)}
                        </Td>

                        {/* O ajuste é o RESULTADO de mexer no preço final, não
                            um campo a preencher: quem negocia pensa "este item
                            vai sair por R$ X", não "quero -7,5% sobre a base".
                            Por isso a coluna é só leitura e a edição acontece
                            no preço final, ali ao lado. */}
                        <Td align="right" className={`${EMPILHADA} @max-[40rem]:before:content-['Ajuste'] ${delta === 0 ? '@max-[40rem]:hidden' : ''}`}>
                          <span
                            className={`font-mono font-semibold px-1.5 py-0.5 rounded-lg ${
                              delta === 0 ? 'text-slate-500'
                              : delta > 0 ? 'text-rose-700 bg-rose-50'
                              : 'text-emerald-700 bg-emerald-50'
                            }`}
                            title={delta === 0 ? 'Preço igual ao da base' : descreveAjuste(item.precoUnitarioBase, item.ajuste)}
                          >
                            {delta === 0 ? '—' : `${delta > 0 ? '+' : '−'}${formatBRL(Math.abs(delta))}`}
                          </span>
                        </Td>

                        <Td align="right" className={`${EMPILHADA} @max-[40rem]:before:content-['Unit._final']`}>
                          {bloqueado ? (
                            <span className="font-mono font-semibold text-slate-900">{formatBRL(item.precoUnitario)}</span>
                          ) : (
                            <InputPrecoFinal
                              item={item}
                              onAjustar={(preco) =>
                                onAjustarItem(item.id, {
                                  ...ajusteParaPrecoAlvo(item.precoUnitarioBase, preco),
                                  // O motivo é do ajuste, não do preço: mudar o
                                  // número não pode apagar a justificativa que
                                  // já estava registrada.
                                  motivo: item.ajuste.motivo,
                                })
                              }
                            />
                          )}
                        </Td>

                        <Td align="right" className={`font-mono font-semibold text-slate-900 ${EMPILHADA} @max-[40rem]:before:content-['Total'] @max-[40rem]:ml-auto @max-[40rem]:!text-right`}>
                          {formatBRL(item.quantidade * item.precoUnitario)}
                        </Td>

                        <Td align="right" className={bloqueado ? '@max-[40rem]:hidden' : '@max-[40rem]:ml-auto @max-[40rem]:border-0 @max-[40rem]:bg-transparent @max-[40rem]:px-2 @max-[40rem]:py-1'}>
                          {!bloqueado && (
                            <IconButton
                              rotulo="Remover item da proposta"
                              tom="perigo"
                              tamanho="sm"
                              onClick={() =>
                                confirm({
                                  title: 'Remover item',
                                  message: `Remover "${item.descricao}" da proposta? O valor total será recalculado.`,
                                  onConfirm: () => onRemoveItem(item.id),
                                })
                              }
                            >
                              <Trash2 size={12} />
                            </IconButton>
                          )}
                        </Td>
                      </tr>

                      {/* A COMPOSIÇÃO, embaixo da própria linha.
                          Não é modal de propósito: quem edita coeficiente está
                          conferindo o total da proposta ao mesmo tempo, e um
                          diálogo cobriria justamente a tabela que ele precisa
                          ver. Ver a régua do craft-floor sobre modal. */}
                      {aberto && (
                        <tr className="@max-[40rem]:block">
                          <Td colSpan={7} className="bg-slate-50 pb-3 pt-1 @max-[40rem]:block">
                            <div>
                            {temComposicao ? (
                              <ComposicaoItemProposta
                                item={item}
                                componentes={componentes}
                                carregando={carregandoComposicao}
                                bloqueado={bloqueado}
                                onAjustar={async (componenteId, patch) => {
                                  await composicao.onAjustarComponente(
                                    componenteId, item.id, proposta.id, patch
                                  );
                                  await recarregarComposicao(item.id);
                                }}
                                onAdd={async (novo) => {
                                  await composicao.onAddComponente(item.id, proposta.id, novo);
                                  await recarregarComposicao(item.id);
                                }}
                                onRemover={async (componenteId) => {
                                  await composicao.onRemoverComponente(
                                    componenteId, item.id, proposta.id
                                  );
                                  await recarregarComposicao(item.id);
                                }}
                                onSalvarNoCatalogo={() => composicao.onSalvarNoCatalogo(item.id)}
                              />
                            ) : (
                              /* Item de catálogo cuja composição ainda não foi
                                 trazida para cá. Copiar é explícito: enquanto
                                 não se copia, o item usa o preço do catálogo e
                                 não há o que adaptar. */
                              <div className="flex flex-wrap items-center justify-between gap-3 py-2">
                                <Typography type="body-xs" color="muted" className="leading-relaxed max-w-xl">
                                  Este item veio do catálogo e a composição dele ainda não foi
                                  trazida para esta proposta. Copie para adaptar coeficientes e
                                  preços a esta obra — o catálogo não é alterado.
                                </Typography>
                                {!bloqueado && (
                                  <Button
                                    variante="secundario"
                                    tamanho="sm"
                                    onClick={async () => {
                                      await composicao.onCopiarDoCatalogo(item.id, proposta.id);
                                      await recarregarComposicao(item.id);
                                    }}
                                  >
                                    <Layers size={12} /> Copiar composição do catálogo
                                  </Button>
                                )}
                              </div>
                            )}
                            </div>
                          </Td>
                        </tr>
                      )}
                    </Fragment>
                    );
                  })}
                  </tbody>
                  ))}
              </table>
            </div>
          </div>

          {/* Totais */}
          {itens.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
              <span className="text-xs font-semibold text-slate-500 block">Por categoria</span>
              {porNatureza.map(([natureza, valor]) => {
                const excluida = fora.includes(natureza);
                return (
                  <div key={natureza} className="flex justify-between text-xs">
                    <span className={`font-medium ${excluida ? 'text-slate-500' : 'text-slate-500'}`}>
                      {natureza}
                      {excluida && <span className="font-normal"> · fornecido pelo cliente</span>}
                    </span>
                    <span className={`font-mono font-semibold ${excluida ? 'text-slate-500 line-through' : 'text-slate-800'}`}>
                      {formatBRL(valor)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-500 font-medium">Soma dos itens (preços base)</span>
                <span className="font-mono text-slate-500">{formatBRL(somaBase)}</span>
              </div>
              {totalAjustes !== 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 font-medium">Ajustes desta proposta</span>
                  <span className={`font-mono font-semibold ${totalAjustes > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {totalAjustes > 0 ? '+' : '−'}{formatBRL(Math.abs(totalAjustes))}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-xs pt-1.5 border-t border-slate-200">
                <span className="text-slate-800 font-semibold">Custo dos itens</span>
                <span className="font-mono font-semibold text-slate-900">{formatBRL(somaItens)}</span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <label className="text-slate-500 font-medium flex items-center gap-1">
                  <Percent size={12} /> BDI
                </label>
                <div className="flex items-center gap-1.5">
                  {/* `shrink-0` no invólucro: quem o tinha era o `<input>`
                      (`largura="percentual"`), e agora é o div do `Field` que
                      participa da linha `flex`. Sem isto os 80 px do campo
                      voltariam a encolher quando o total ao lado crescesse. */}
                  <Field className="shrink-0" label="BDI em percentual" labelOculto erro={errosBdi.bdi}>
                  {(props) => (
                  <Input
                    {...props}
                    type="number"
                    step="any"
                    // Composto: o percentual é derivado das camadas e se edita em "Compor".
                    disabled={bloqueado || salvandoBdi || !!proposta.bdiComposicao}
                    value={bdiLocal}
                    onChange={(e) => { setBdiLocal(e.target.value); limparErroBdi('bdi'); }}
                    onBlur={salvarBdi}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') setBdiLocal(String(proposta.bdiPercentual));
                    }} mono largura="percentual" className="text-right disabled:bg-slate-100"
                  />
                  )}
                  </Field>
                  <span className="text-slate-500">%</span>
                  {!bloqueado && (
                    <Button variante="fantasma" tamanho="sm" onClick={() => setComporBdi(true)}>
                      {proposta.bdiComposicao ? 'Camadas' : 'Compor'}
                    </Button>
                  )}
                  <ModalCamadasBdi aberto={comporBdi} onFechar={() => setComporBdi(false)} proposta={proposta} onUpdateBdi={onUpdateBdi} />
                  <span className="font-mono text-slate-500 w-24 text-right">{formatBRL(bdiValor)}</span>
                </div>
              </div>

              {/* Na "só mão de obra" o valor GRAVADO é sem o material: o
                  orçamento completo aparece acima dele, como conferência, e o
                  material sai numa linha própria — o mesmo número do PDF, da
                  revisão e do contrato. */}
              {custoFora > 0 && (
                <>
                  <div className="flex justify-between text-xs pt-1.5 border-t border-slate-200">
                    <span className="text-slate-500 font-medium">Orçamento completo, com material</span>
                    <span className="font-mono text-slate-500">{formatBRL(totalComBdi)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 font-medium">Material fornecido pelo cliente</span>
                    <span className="font-mono font-semibold text-slate-800">−{formatBRL(totalComBdi - totalDaModalidade)}</span>
                  </div>
                </>
              )}

              <div className="flex justify-between items-baseline pt-2 border-t-2 border-slate-300">
                <span className="text-sm font-semibold text-slate-900">
                  Valor da proposta
                  {custoFora > 0 && (
                    <span className="block text-xs font-semibold normal-case text-slate-500">{MODALIDADES.mao_de_obra.rotulo}</span>
                  )}
                </span>
                <span className="font-mono font-semibold text-blue-700 text-base">{formatBRL(totalDaModalidade)}</span>
              </div>

              {/* Conferência contra o que está gravado. Com o arredondamento
                  igual ao do servidor, os dois só divergem enquanto a escrita
                  não voltou — se persistir, é sinal de que algo não gravou. */}
              {proposta.qtdItens === itens.length &&
                Math.abs(totalDaModalidade - proposta.valorCalculado) > 0.01 && (
                  <Typography type="body-xs" className="text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-1.5 leading-relaxed">
                    O total gravado no servidor é {formatBRL(proposta.valorCalculado)}, diferente dos
                    {' '}{formatBRL(totalDaModalidade)} somados aqui. Recarregue a página; se continuar diferente, a última
                    alteração pode não ter sido gravada.
                  </Typography>
                )}
            </div>
          </div>
          )}
        </>
      )}

      {/* SELETOR DE ITENS */}
      <Modal
        open={showSeletor}
        onClose={() => { setShowSeletor(false); setMarcados({}); }}
        title="Adicionar item à proposta"
        size="xl"
      >
              <div className="p-4 space-y-4 overflow-y-auto">
                {gruposOrcamento.length > 0 && (
                  <Field label="Adicionar ao grupo">
                    {(props) => (
                      <Select {...props} value={grupoAlvo} onChange={(e) => setGrupoAlvo(e.target.value)}>
                        <option value="">Sem grupo</option>
                        {gruposOrcamento.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                      </Select>
                    )}
                  </Field>
                )}
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="absolute left-3 top-2.5 text-slate-500" size={14} />
                      <Input
                        type="text"
                        autoFocus
                        aria-label="Buscar no catálogo de insumos"
                        placeholder="Buscar no catálogo de insumos..."
                        value={buscaCatalogo}
                        onChange={(e) => setBuscaCatalogo(e.target.value)} className="pl-9 pr-3"
                      />
                    </div>
                    <SelectGrupo value={grupoCatalogo} onChange={setGrupoCatalogo} largura="automatica" className="shrink-0" />
                  </div>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {catalogo.length === 0 ? (
                      <Typography type="body-xs" color="muted" className="p-4 text-center">Nenhum insumo encontrado.</Typography>
                    ) : (
                      catalogo.map((insumo) => {
                        const melhor = melhorPreco(insumo);
                        const jaNaProposta = noGrupoAlvo(insumo.id);
                        const marcado = marcados[insumo.id];
                        return (
                          <div key={insumo.id} className="p-3 hover:bg-blue-50 transition flex items-center justify-between gap-3">
                            <Checkbox
                              checked={!!marcado || !!jaNaProposta}
                              disabled={!!jaNaProposta || adicionando}
                              onChange={() => alternarMarcado(insumo)}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-800 truncate">
                                  {insumo.descricao}
                                  {jaNaProposta && (
                                    <span className="ml-1.5 text-xs text-blue-600 font-semibold">
                                      na proposta · {jaNaProposta.quantidade} {jaNaProposta.unidade}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {rotuloCategoriaInsumo(insumo.categoria)}{insumo.grupoNome ? ` · ${insumo.grupoNome}` : ''} · {insumo.unidade}
                                  {melhor.origem === 'Cotação' && melhor.cotacao ? ` · cotação de ${nomeFornecedor(melhor.fornecedorId) ?? 'fornecedor'}` : ' · preço de referência'}
                                  {melhor.cotacao && cotacaoVencida(melhor.cotacao) ? ' (vencida)' : ''}
                                </div>
                              </div>
                            </Checkbox>
                            {marcado && !jaNaProposta && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Input
                                  aria-label={`Quantidade de ${insumo.descricao}`}
                                  inputMode="decimal"
                                  value={marcado.quantidade}
                                  onChange={(e) => setMarcados((prev) => ({ ...prev, [insumo.id]: { insumo, quantidade: e.target.value } }))}
                                  mono
                                  tamanho="sm"
                                  largura="quantidade"
                                  className="text-right"
                                />
                                <span className="text-xs text-slate-500">{insumo.unidade}</span>
                              </div>
                            )}
                            <span className="font-mono font-semibold text-xs text-slate-900 shrink-0">{formatBRL(melhor.preco)}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="flex justify-end">
                    <Button onClick={adicionarMarcados} disabled={aAdicionar.length === 0} carregando={adicionando}>
                      <Plus size={12} /> Adicionar {aAdicionar.length} {aAdicionar.length === 1 ? 'item' : 'itens'}
                      {nomeGrupoAlvo ? ` a ${nomeGrupoAlvo}` : ''}
                    </Button>
                  </div>
                </div>

                {/* O item avulso é o que não está em lugar nenhum — taxa de
                    mobilização, serviço de terceiro contratado por preço
                    fechado. */}
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <span className="text-xs font-semibold text-slate-500 block">Ou item avulso (fora do catálogo)</span>
                  {/* Rótulo oculto: a linha é compacta demais para quatro
                      rótulos visíveis, e o `placeholder` some assim que se
                      digita — para o leitor de tela ele nunca existiu. */}
                  <div ref={areaRef as React.RefObject<HTMLDivElement>} className="grid grid-cols-6 gap-2">
                    <Field className="col-span-3" label="Descrição do item avulso" labelOculto erro={erros.descricao} required>
                      {(props) => (
                        <Input {...props} type="text" placeholder="Descrição" value={avulsoDesc} onChange={(e) => { setAvulsoDesc(e.target.value); limparErro('descricao'); }} />
                      )}
                    </Field>
                    {/* Lista fechada: `itens_proposta.unidade` tem chave
                        estrangeira para `unidades_medida` desde 20260920132016,
                        e um "M3" digitado à mão seria recusado no insert. */}
                    <Field label="Unidade" labelOculto>
                      {(props) => (
                        <SelectUnidade {...props} value={avulsoUn} onChange={setAvulsoUn} />
                      )}
                    </Field>
                    <Field label="Quantidade" labelOculto erro={erros.quantidade} required>
                      {(props) => (
                        <Input {...props} type="number" step="any" min="0.001" placeholder="Qtd" value={avulsoQtd} onChange={(e) => { setAvulsoQtd(e.target.value); limparErro('quantidade'); }} mono />
                      )}
                    </Field>
                    <Field label="Preço unitário" labelOculto erro={erros.preco} required>
                      {(props) => (
                        <Input {...props} type="number" step="any" min="0.01" placeholder="R$ un" value={avulsoPreco} onChange={(e) => { setAvulsoPreco(e.target.value); limparErro('preco'); }} mono />
                      )}
                    </Field>
                  </div>
                  <div className="flex gap-2">
                    <Select value={avulsoCategoria} onChange={(e) => setAvulsoCategoria(e.target.value as CategoriaCusto)} className="flex-1">
                      {CATEGORIAS_CUSTO.map((c) => (
                        <option key={c} value={c}>{rotuloCategoriaCusto(c)}</option>
                      ))}
                    </Select>
                    <Button onClick={adicionarAvulso}>
                      <Plus size={12} /> Adicionar
                    </Button>
                  </div>
                </div>
              </div>
      </Modal>

      <ModalAtualizarPrecos
        aberto={atualizandoPrecos}
        onFechar={() => setAtualizandoPrecos(false)}
        revisar={(aplicar) => composicao.onAtualizarPrecos(proposta.id, aplicar)}
      />

      <Modal
        open={grupoEditado !== null}
        onClose={() => setGrupoEditado(null)}
        title={grupoEditado === 'novo' ? 'Novo grupo do orçamento' : 'Renomear grupo'}
        size="sm"
      >
        {grupoEditado !== null && (
          <FormularioGrupo
            nomeAtual={grupoEditado === 'novo' ? '' : grupoEditado.nome}
            onCancelar={() => setGrupoEditado(null)}
            onSalvar={async (nome) => {
              const ok = grupoEditado === 'novo'
                ? !!(await grupos.onCriar(proposta.id, nome))
                : await grupos.onRenomear(grupoEditado.id, nome);
              if (ok) setGrupoEditado(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

/** Nome do grupo. Componente próprio para o estado nascer limpo a cada abertura. */
function FormularioGrupo({
  nomeAtual,
  onCancelar,
  onSalvar,
}: {
  nomeAtual: string;
  onCancelar: () => void;
  onSalvar: (nome: string) => Promise<void>;
}) {
  const [nome, setNome] = useState(nomeAtual);
  const [salvando, setSalvando] = useState(false);
  const { erros, validar, limparErro, areaRef } = useValidacao<'nome'>();

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validar([{ campo: 'nome', invalido: vazio(nome), erro: 'Dê um nome ao grupo.' }])) return;
    setSalvando(true);
    await onSalvar(nome.trim());
    setSalvando(false);
  };

  return (
    <ModalForm
      ref={areaRef as React.RefObject<HTMLFormElement>}
      onSubmit={enviar}
      footer={
        <>
          <Button variante="secundario" onClick={onCancelar}>Cancelar</Button>
          <Button type="submit" disabled={salvando}>Salvar</Button>
        </>
      }
    >
      <Field label="Nome do grupo" erro={erros.nome} required>
        {(props) => (
          <Input
            {...props}
            autoFocus
            placeholder="Ex.: Fundação, Alvenaria, Elétrica"
            value={nome}
            onChange={(e) => { setNome(e.target.value); limparErro('nome'); }}
          />
        )}
      </Field>
      <Typography type="body-xs" color="muted" className="mt-2">
        Na conversão em obra, cada grupo vira uma etapa do cronograma.
      </Typography>
    </ModalForm>
  );
}

/**
 * Campo de quantidade controlado.
 *
 * Antes era `defaultValue` + `onBlur`: se o servidor recusasse a alteração, o
 * estado revertia mas o input — não controlado — continuava exibindo o número
 * digitado. A tela passava a mostrar uma quantidade que não existe no banco, e
 * o total ao lado não fechava com ela.
 *
 * Agora o valor local só sobrevive enquanto o campo está em edição; ao sair,
 * ele se rende ao que o item de fato tem.
 */
function InputQuantidade({
  item,
  onAjustar,
}: {
  item: ItemProposta;
  onAjustar: (quantidade: number) => Promise<ItemProposta | null>;
}) {
  const [valor, setValor] = useState(String(item.quantidade));
  const [salvando, setSalvando] = useState(false);

  // A fonte da verdade é o item. Se ele mudar por fora (recarga, rollback),
  // o campo acompanha em vez de insistir no que foi digitado.
  useEffect(() => setValor(String(item.quantidade)), [item.quantidade]);

  const confirmar = async () => {
    const q = parseFloat(valor);
    if (isNaN(q) || q <= 0 || q === item.quantidade) {
      setValor(String(item.quantidade));
      return;
    }
    setSalvando(true);
    const atualizado = await onAjustar(q);
    setSalvando(false);
    // Em falha, volta ao valor do item — o hook já explicou o motivo no toast.
    if (!atualizado) setValor(String(item.quantidade));
  };

  return (
    <Input
      type="number"
      min="0.001"
      step="any"
      aria-label={`Quantidade de ${item.descricao}`}
      disabled={salvando}
      value={valor}
      onChange={(e) => setValor(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setValor(String(item.quantidade));
      }} mono largura="quantidade" className="text-right disabled:bg-slate-100"
    />
  );
}

/**
 * Preço final do item, editável no próprio campo.
 *
 * Substitui um pop-up que pedia tipo de ajuste, valor e motivo antes de
 * deixar mexer no preço — três decisões para responder a uma pergunta só
 * ("por quanto este item vai sair?"), e ainda por cima flutuando sobre a
 * tabela que se estava tentando conferir.
 *
 * Aqui se digita o preço de venda e o ajuste é DERIVADO dele: a base do
 * catálogo continua registrada, e a diferença aparece na coluna ao lado. O
 * comportamento é o mesmo do campo de quantidade — controlado, confirmado no
 * blur ou no Enter, revertido ao valor do item se a escrita falhar.
 */
function InputPrecoFinal({
  item,
  onAjustar,
}: {
  item: ItemProposta;
  onAjustar: (precoFinal: number) => Promise<ItemProposta | null>;
}) {
  const [valor, setValor] = useState(String(item.precoUnitario));
  const [salvando, setSalvando] = useState(false);

  useEffect(() => setValor(String(item.precoUnitario)), [item.precoUnitario]);

  const confirmar = async () => {
    const preco = parseFloat(valor);
    if (isNaN(preco) || preco < 0 || preco === item.precoUnitario) {
      setValor(String(item.precoUnitario));
      return;
    }
    setSalvando(true);
    const atualizado = await onAjustar(preco);
    setSalvando(false);
    if (!atualizado) setValor(String(item.precoUnitario));
  };

  const desviado = item.precoUnitario !== item.precoUnitarioBase;

  return (
    <input
      type="number"
      min="0"
      step="any"
      aria-label={`Preço unitário final de ${item.descricao}`}
      title="Preço de venda desta proposta. O preço de referência do catálogo não muda."
      disabled={salvando}
      value={valor}
      onChange={(e) => setValor(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setValor(String(item.precoUnitario));
      }}
      // Continua cru — e não `<Input>` — porque a borda muda de cor quando o
      // preço desvia da base, e passar `border-blue-200` por `className` cairia
      // na mesma disputa de utilitários que este commit corrige na largura.
      // O piso, esse sim, vem do token: `w-24` são 96 px, e "999999.99" pede 98.
      className={`${CAMPO_LARGURA.dinheiro} text-right bg-superficie border rounded-lg px-1 py-0.5 font-mono font-semibold outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus:border-blue-500 disabled:bg-slate-100 ${
        desviado ? 'border-blue-200 text-slate-900' : 'border-slate-200 text-slate-900'
      }`}
    />
  );
}

/**
 * Justificativa do ajuste, no lugar onde ela é lida: sob a descrição do item.
 * Era o único campo do pop-up sem equivalente na tabela — e o que explica, meses
 * depois, por que aquele item saiu mais barato que o catálogo.
 */
function InputMotivo({
  item,
  onSalvar,
}: {
  item: ItemProposta;
  onSalvar: (motivo: string | undefined) => Promise<ItemProposta | null>;
}) {
  const [texto, setTexto] = useState(item.ajuste.motivo ?? '');

  useEffect(() => setTexto(item.ajuste.motivo ?? ''), [item.ajuste.motivo]);

  const confirmar = async () => {
    const limpo = texto.trim();
    if (limpo === (item.ajuste.motivo ?? '')) return;
    const atualizado = await onSalvar(limpo || undefined);
    if (!atualizado) setTexto(item.ajuste.motivo ?? '');
  };

  return (
    <input
      type="text"
      value={texto}
      aria-label={`Motivo do ajuste de ${item.descricao}`}
      placeholder="Motivo do ajuste (opcional)"
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setTexto(item.ajuste.motivo ?? '');
      }}
      className="mt-0.5 w-full max-w-xs bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-superficie rounded-lg px-1 py-0.5 text-xs text-slate-500 italic outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 transition"
    />
  );
}
