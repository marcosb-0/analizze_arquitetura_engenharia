import React, { useEffect, useMemo, useState } from 'react';
import {
  HardHat,
  MapPin,
  Calendar,
  UserCog,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Check,
  RefreshCw,
  Wallet,
  ListChecks
} from 'lucide-react';
import {
  Proposta,
  Cliente,
  Funcionario,
  CategoriaCusto,
  ConversaoObraPayload,
  ConversaoEtapaInput,
  ConversaoItemInput,
  ItemProposta,
  GrupoProposta
} from '../types';
import { Button, Field, IconButton, Input, Modal, Select, Td, Th, Typography } from './ui';
import { useValidacao } from '../hooks/useValidacao';
import { Checagem, fimAntesDoInicio, naoEscolhido, vazio } from '../lib/validacao';
import { CATEGORIAS_CUSTO, rotuloCategoriaCusto } from '../constants/categorias';
import { valorContratadoDaLinha } from '../lib/divisaoNatureza';
import { formatarDataBR, formatarISO, hojeISO } from '../lib/data';
import { formatBRL } from '../lib/preco';
import { Cronograma, montarCronograma } from '../lib/cronogramaProposta';
import { itensPropostaService } from '../services/itensPropostaService';

interface ConverterObraWizardProps {
  proposta: Proposta;
  /** Itens orçados da proposta. Quando existem, substituem o rateio por percentuais. */
  itensProposta: ItemProposta[];
  /** Grupos do orçamento: quando existem, viram as etapas no lugar das 5 sugeridas. */
  gruposProposta: GrupoProposta[];
  cliente?: Cliente;
  funcionarios: Funcionario[];
  /** Jornada diária da empresa: converte o HH dos grupos em dias (cronograma da proposta). */
  jornadaDiaria: number;
  onCancel: () => void;
  onConfirm: (payload: ConversaoObraPayload) => Promise<boolean>;
}


const STAGE_NAMES = ['Fundação / Terraplanagem', 'Estrutura / Alvenaria', 'Instalações', 'Acabamentos', 'Entrega'];
const STAGE_FRACS = [0, 0.15, 0.45, 0.7, 0.9, 1];

const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return formatarISO(d);
};

// Staggered stage boundaries across [inicio, fim]. Só a conversão sugere etapas:
// a criação manual passou a nascer com o cronograma vazio (20260920011201), e
// aqui elas sobrevivem porque a tela as mostra para revisão E porque cada item
// do orçamento é vinculado a uma delas no passo anterior.
// Com grupos no orçamento, as etapas são os grupos (na ordem deles) e o prazo
// é dividido em partes iguais; sem grupos, as 5 sugeridas.
export function buildStages(inicio: string, fim: string, responsavelId: string, nomes?: string[]): ConversaoEtapaInput[] {
  const start = new Date(inicio + 'T00:00:00');
  const end = new Date(fim + 'T00:00:00');
  const totalDays = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
  const dateAt = (frac: number) => addDays(inicio, Math.floor(totalDays * frac));
  const lista = nomes && nomes.length > 0 ? nomes : STAGE_NAMES;
  const frac = (i: number) => (lista === STAGE_NAMES ? STAGE_FRACS[i] : i / lista.length);
  return lista.map((nome, i) => ({
    ref: i,
    nome,
    dataInicio: dateAt(frac(i)),
    dataFim: dateAt(frac(i + 1)),
    responsavelId: responsavelId || undefined,
  }));
}

/**
 * Etapas a partir do cronograma da proposta: o dia N vira início da obra + (N − 1).
 * `ref` é a posição do grupo em `grupos`, a mesma que `itensDaProposta` usa no vínculo.
 */
export function etapasDoCronograma(cronograma: Cronograma, grupos: GrupoProposta[], inicio: string, responsavelId: string): ConversaoEtapaInput[] {
  return cronograma.linhas.map((l) => ({
    ref: grupos.findIndex((g) => g.id === l.grupoId),
    nome: l.nome,
    dataInicio: addDays(inicio, l.inicio! - 1),
    dataFim: addDays(inicio, l.fim! - 1),
    responsavelId: responsavelId || undefined,
  }));
}

/** Reposiciona as datas na janela da obra mantendo nome e responsável de cada etapa. */
export function realinharEtapas(etapas: ConversaoEtapaInput[], inicio: string, fim: string, nomesPadrao: string[]): ConversaoEtapaInput[] {
  const novas = buildStages(inicio, fim, '', nomesPadrao);
  return etapas.map((e, i) => ({ ...e, dataInicio: novas[i].dataInicio, dataFim: novas[i].dataFim }));
}

// Default budget template — same category split as the old fixed conversion,
// but every value is editable and can be re-mapped to a different etapa.
function buildDefaultItens(valor: number): ConversaoItemInput[] {
  const mk = (categoria: CategoriaCusto, descricao: string, pct: number, etapaRef: number | null): ConversaoItemInput => ({
    categoria, descricao, valorOrcado: Math.round(valor * pct * 100) / 100, valorContratado: Math.round(valor * pct * 100) / 100, etapaRef,
  });
  return [
    mk('Materiais', 'Insumos básicos de alvenaria e fechamento', 0.35, 1),
    mk('Mão de Obra', 'Execução de fundações e estrutura', 0.30, 1),
    mk('Equipamentos', 'Locações auxiliares e caçambas', 0.10, 0),
    mk('Terceiros', 'Instalações complementares', 0.15, 2),
    mk('Administração', 'Segurança NR18 e EPIs gerais', 0.05, 4),
    mk('Contingências', 'Fundo reserva', 0.05, null),
  ];
}

/**
 * Herda o orçamento real da proposta: cada item vira um item de obra COM a
 * procedência do catálogo, a quantidade e o ajuste negociado. É isso que faz a
 * RPC criar também as linhas de `insumos_projeto`, em vez de a conversão jogar
 * fora o quantitativo que originou o preço.
 *
 * O BDI é distribuído proporcionalmente sobre os itens, para que a soma da obra
 * feche com o valor vendido ao cliente.
 *
 * Na "só mão de obra" a obra herda o que foi VENDIDO: o material de cada linha
 * sai (`valorContratadoDaLinha`, a mesma conta do valor gravado), e a linha que
 * era só material — o cliente compra — não vira item de obra.
 */
export function itensDaProposta(
  itens: ItemProposta[],
  bdiPercentual: number,
  modalidade: Proposta['modalidade'],
  grupos: GrupoProposta[] = []
): ConversaoItemInput[] {
  // Item de grupo vai para a etapa do grupo; sem grupo, "Sem vínculo". Sem
  // grupo nenhum no orçamento, mantém a sugestão antiga (2 primeiros na etapa 1).
  const refDoItem = (item: ItemProposta, i: number) => {
    if (grupos.length === 0) return i < 2 ? 1 : null;
    const idx = grupos.findIndex((g) => g.id === item.grupoId);
    return idx >= 0 ? idx : null;
  };
  const fatorBdi = 1 + bdiPercentual / 100;
  const vendidos = itens.flatMap((item) => {
    const completo = Math.round(item.quantidade * item.precoUnitario * 100) / 100;
    const contratado = valorContratadoDaLinha(item, completo, modalidade);
    if (contratado <= 0 && completo > 0) return [];
    // A fração da linha que ficou: o preço e o custo de origem encolhem nela.
    const fracao = completo > 0 ? contratado / completo : 1;
    return [{ item, fracao }];
  });
  return vendidos.map(({ item, fracao }, i) => {
    const precoUnitario = fracao === 1 ? item.precoUnitario : Math.round(item.precoUnitario * fracao * 100) / 100;
    const precoComBdi = Math.round(precoUnitario * fatorBdi * 100) / 100;
    return {
      categoria: item.categoria,
      // Unidade e quantidade são campos do item desde a medição por item.
      descricao: item.descricao,
      unidade: item.unidade,
      valorOrcado: Math.round(item.quantidade * precoComBdi * 100) / 100,
      // Contratação segue sendo decisão explícita — nunca igualada ao orçado.
      valorContratado: 0,
      etapaRef: refDoItem(item, i),
      catalogoInsumoId: item.catalogoInsumoId,
      quantidade: item.quantidade,
      // A base carregada para a obra já inclui o BDI: é o preço efetivamente
      // vendido, e é ele que alimenta `itens_orcamento.valor_orcado` e o razão.
      precoUnitarioBase: precoComBdi,
      ajuste: {
        tipo: 'Nenhum' as const,
        valor: 0,
        motivo: item.ajuste.motivo ?? (bdiPercentual !== 0 ? `Preço de venda (BDI ${bdiPercentual}%)` : undefined),
      },
      /**
       * O CUSTO E A NEGOCIAÇÃO, que até aqui eram descartados (item A1).
       *
       * O comentário acima prometia que o ajuste "fica preservado no motivo", e
       * a promessa só se cumpria quando o usuário tinha escrito algum texto: sem
       * motivo digitado e com BDI 0, o campo virava `undefined` e não sobrava
       * registro nenhum de que um preço tinha sido alterado. O valor NUMÉRICO
       * nunca ia junto.
       *
       * Agora os três atravessam a conversão como dado. `motivo` continua indo
       * no ajuste acima porque ele é a explicação em português, que nenhum
       * número substitui.
       */
      custoOrigem: fracao === 1 ? item.precoUnitarioBase : Math.round(item.precoUnitarioBase * fracao * 100) / 100,
      ajusteOrigem: item.ajuste,
      bdiAplicado: bdiPercentual,
      fornecedorId: item.fornecedorId,
    };
  });
}

/**
 * As linhas do orçamento são dinâmicas, então o nome do campo carrega o índice.
 * É o que permite acusar "a 3ª linha está sem descrição" em vez de acusar a
 * tabela inteira.
 */
type CampoWizard =
  | 'nome'
  | 'dataInicio'
  | 'dataFim'
  | 'responsavel'
  | 'itens'
  | `item.${number}.descricao`
  | `item.${number}.valor`
  | `etapa.${number}.nome`
  | `etapa.${number}.fim`;

/** O passo onde cada campo mora — o assistente precisa voltar até ele para o foco existir. */
const PASSO_DO_CAMPO = (campo: string): 1 | 2 | 3 =>
  campo.startsWith('etapa.') ? 3 : campo.startsWith('item') ? 2 : 1;

export default function ConverterObraWizard({ proposta, itensProposta, gruposProposta, cliente, funcionarios, jornadaDiaria, onCancel, onConfirm }: ConverterObraWizardProps) {
  const today = hojeISO();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { erros, validar, limparErro, areaRef } = useValidacao<CampoWizard>();

  const [nome, setNome] = useState(proposta.nomeObra ?? `Obra: ${proposta.descricao}`);
  const [endereco, setEndereco] = useState(proposta.enderecoObra ?? cliente?.endereco ?? '');
  const [dataInicio, setDataInicio] = useState(today);
  // O prazo vendido manda na entrega; 180 dias só quando a proposta não tem prazo.
  const fimPadrao = addDays(today, proposta.prazoExecucaoDias || 180);
  const [dataFim, setDataFim] = useState(fimPadrao);
  const [responsavelId, setResponsavelId] = useState('');

  // Proposta orçada por item herda o quantitativo real; proposta legada (só um
  // valor digitado) continua caindo no rateio por percentuais.
  const herdouItens = itensProposta.length > 0;
  const [itens, setItens] = useState<ConversaoItemInput[]>(() =>
    herdouItens ? itensDaProposta(itensProposta, proposta.bdiPercentual, proposta.modalidade, gruposProposta) : buildDefaultItens(proposta.valorEstimado)
  );
  // Os grupos só mandam nas etapas quando os itens foram herdados — são eles
  // que estão vinculados aos grupos.
  const nomesEtapas = herdouItens ? gruposProposta.map((g) => g.nome) : [];
  const [etapas, setEtapas] = useState<ConversaoEtapaInput[]>(() => buildStages(today, fimPadrao, '', nomesEtapas));
  // Janela para a qual as datas das etapas foram calculadas: mudou no passo 1, realinha.
  const [janelaEtapas, setJanelaEtapas] = useState(`${today}|${fimPadrao}`);

  const totalOrcado = useMemo(() => itens.reduce((s, it) => s + (it.valorOrcado || 0), 0), [itens]);
  const diffProposta = totalOrcado - proposta.valorEstimado;

  // Cronograma da proposta (§7.1): com todos os grupos com duração, as etapas
  // saem dele e mudar o início DESLOCA as datas, sem ratear de novo.
  const [hhPorGrupo, setHHPorGrupo] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!herdouItens || gruposProposta.length === 0) return;
    let vivo = true;
    itensPropostaService
      .hhPorGrupo(proposta.id)
      .then((r) => { if (vivo) setHHPorGrupo(Object.fromEntries(r.filter((h) => h.grupoId).map((h) => [h.grupoId!, h.hh]))); })
      // Sem HH a conversão segue no rateio igual, que é o comportamento de antes.
      .catch(() => { if (vivo) setHHPorGrupo({}); });
    return () => { vivo = false; };
  }, [herdouItens, gruposProposta.length, proposta.id]);
  const cronograma = useMemo(
    () => (hhPorGrupo ? montarCronograma(gruposProposta, hhPorGrupo, jornadaDiaria) : null),
    [hhPorGrupo, gruposProposta, jornadaDiaria]
  );
  const usarCronograma = herdouItens && !!cronograma?.completo;
  const fimDoCronograma = (inicio: string) => (cronograma?.total ? addDays(inicio, cronograma.total - 1) : inicio);

  // Quando o HH chega, o cronograma substitui o rateio e a entrega estica se ele passar do prazo.
  useEffect(() => {
    if (!usarCronograma || !cronograma) return;
    setEtapas(etapasDoCronograma(cronograma, gruposProposta, dataInicio, ''));
    setDataFim((atual) => (fimDoCronograma(dataInicio) > atual ? fimDoCronograma(dataInicio) : atual));
    // Só na chegada do HH: depois disso quem manda é o passo 1 (goToStep2).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usarCronograma]);

  const redistribuirDatas = () =>
    setEtapas((prev) =>
      usarCronograma && cronograma
        ? etapasDoCronograma(cronograma, gruposProposta, dataInicio, '').map((e, i) => ({ ...e, responsavelId: prev[i]?.responsavelId }))
        : realinharEtapas(prev, dataInicio, dataFim, nomesEtapas)
    );

  const updateItem = (idx: number, patch: Partial<ConversaoItemInput>) =>
    setItens((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const removeItem = (idx: number) => setItens((prev) => prev.filter((_, i) => i !== idx));
  const addItem = () =>
    setItens((prev) => [...prev, { categoria: 'Materiais', descricao: '', valorOrcado: 0, valorContratado: 0, etapaRef: null }]);

  const updateEtapa = (idx: number, patch: Partial<ConversaoEtapaInput>) =>
    setEtapas((prev) => prev.map((e, i) => (i === idx ? { ...e, ...patch } : e)));

  /** Checagens em ORDEM DE TELA — é a ordem que decide a qual campo o foco vai. */
  const checagensPasso1 = (): Checagem<CampoWizard>[] => [
    { campo: 'nome', invalido: vazio(nome), erro: 'Informe o nome da obra.' },
    { campo: 'dataInicio', invalido: vazio(dataInicio), erro: 'Informe a data de início.' },
    { campo: 'dataFim', invalido: vazio(dataFim), erro: 'Informe a data de entrega.' },
    {
      campo: 'dataFim',
      invalido: fimAntesDoInicio(dataInicio, dataFim),
      erro: 'A entrega não pode ser anterior ao início.',
    },
    {
      campo: 'dataFim',
      invalido: usarCronograma && dataFim < fimDoCronograma(dataInicio),
      erro: `O cronograma da proposta tem ${cronograma?.total} dias: a entrega precisa ser em ${formatarDataBR(fimDoCronograma(dataInicio))} ou depois.`,
    },
    { campo: 'responsavel', invalido: naoEscolhido(responsavelId), erro: 'Escolha o responsável pela obra.' },
  ];

  /**
   * O passo que **deixava passar campo obrigatório**. Uma linha sem descrição
   * vira um item de orçamento anônimo na obra, e quem for gastar contra ele
   * meses depois não tem como saber o que era.
   */
  const checagensPasso2 = (): Checagem<CampoWizard>[] => [
    { campo: 'itens', invalido: itens.length === 0, erro: 'A obra precisa de ao menos uma linha de orçamento.' },
    ...itens.flatMap((it, i): Checagem<CampoWizard>[] => [
      { campo: `item.${i}.descricao`, invalido: vazio(it.descricao), erro: 'Descreva o item.' },
      { campo: `item.${i}.valor`, invalido: it.valorOrcado < 0, erro: 'O valor não pode ser negativo.' },
    ]),
  ];

  const checagensPasso3 = (): Checagem<CampoWizard>[] =>
    etapas.flatMap((et, i): Checagem<CampoWizard>[] => [
      { campo: `etapa.${i}.nome`, invalido: vazio(et.nome), erro: 'Dê um nome à etapa.' },
      { campo: `etapa.${i}.fim`, invalido: vazio(et.dataInicio) || vazio(et.dataFim), erro: 'Informe as datas da etapa.' },
      { campo: `etapa.${i}.fim`, invalido: fimAntesDoInicio(et.dataInicio, et.dataFim), erro: 'O fim não pode ser anterior ao início.' },
      {
        campo: `etapa.${i}.fim`,
        invalido: et.dataInicio < dataInicio || et.dataFim > dataFim,
        erro: 'A etapa precisa caber entre o início e a entrega da obra.',
      },
    ]);

  /**
   * Valida e, quando falha, **vai ao passo onde está o primeiro problema** — sem
   * isso o campo inválido não estaria montado e não haveria o que focar. É o
   * conserto exato do achado: o botão respondia, o passo não passava, e nada na
   * tela dizia por quê.
   */
  const validarAssistente = (lista: Checagem<CampoWizard>[]): boolean => {
    const primeiro = lista.find((c) => c.invalido);
    if (primeiro) setStep(PASSO_DO_CAMPO(primeiro.campo));
    return validar(lista);
  };

  const goToStep2 = () => {
    if (!validarAssistente(checagensPasso1())) return;
    setError(null);
    // As etapas acompanham a janela do passo 1 e herdam o responsável da obra quando não têm um.
    const janela = `${dataInicio}|${dataFim}`;
    setEtapas((prev) => {
      const base =
        janela === janelaEtapas
          ? prev
          : usarCronograma && cronograma
            ? etapasDoCronograma(cronograma, gruposProposta, dataInicio, '').map((e, i) => ({ ...e, responsavelId: prev[i]?.responsavelId }))
            : realinharEtapas(prev, dataInicio, dataFim, nomesEtapas);
      return base.map((e) => (e.responsavelId ? e : { ...e, responsavelId: responsavelId || undefined }));
    });
    setJanelaEtapas(janela);
    setStep(2);
  };

  const handleConfirm = async () => {
    if (!validarAssistente([...checagensPasso1(), ...checagensPasso2(), ...checagensPasso3()])) return;
    setError(null);
    setSaving(true);
    const ok = await onConfirm({
      nome: nome.trim(),
      endereco: endereco.trim(),
      dataInicio,
      dataFim,
      responsavelId: responsavelId || undefined,
      etapas,
      // Contratação é decisão explícita — não se iguala contratado ao orçado
      // automaticamente (mesma regra do modal manual e da vinculação do catálogo).
      itens,
    });
    setSaving(false);
    // On success the parent closes the wizard; on failure it stays open (toast shown).
    if (!ok) setError('Não foi possível criar a obra. Verifique os dados e tente novamente.');
  };

  const stepMeta = [
    { n: 1, label: 'Dados da Obra', icon: HardHat },
    { n: 2, label: 'Orçamento', icon: Wallet },
    { n: 3, label: 'Cronograma', icon: ListChecks },
  ];

  return (
    <Modal
      open
      onClose={onCancel}
      title="Iniciar Obra a partir da Proposta"
      description={`${proposta.numero} · ${cliente?.nome ?? 'Cliente'} · ${formatBRL(proposta.valorEstimado)}`}
      size="full"
      bloqueado={saving}
    >
        {/* Stepper */}
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2 shrink-0">
          {stepMeta.map((s, i) => {
            const Icon = s.icon;
            const active = step === s.n;
            const done = step > s.n;
            return (
              <React.Fragment key={s.n}>
                <div className={`flex items-center gap-1.5 text-sm font-semibold ${active ? 'text-blue-600' : done ? 'text-emerald-700' : 'text-slate-500'}`}>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center border ${active ? 'border-blue-300 bg-blue-50' : done ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
                    {done ? <Check size={14} /> : <Icon size={14} />}
                  </span>
                  <span className="hidden sm:inline">{s.label}</span>
                </div>
                {i < stepMeta.length - 1 && <div className="flex-1 h-px bg-slate-200" />}
              </React.Fragment>
            );
          })}
        </div>

        {/* Body — `areaRef` limita a busca pelo primeiro campo inválido ao corpo
            do assistente, para o foco nunca escapar para a tela por trás. */}
        <div ref={areaRef as React.RefObject<HTMLDivElement>} className="p-5 overflow-y-auto flex-1 text-left">
          {step === 1 && (
            <div className="space-y-4">
              <Field
                label={<span className="flex items-center gap-1.5"><HardHat size={14} /> Nome da obra</span>}
                erro={erros.nome}
                required
              >
                {(props) => (
                  <Input
                    {...props}
                    value={nome}
                    onChange={(e) => { setNome(e.target.value); limparErro('nome'); }}
                  />
                )}
              </Field>
              <Field label={<span className="flex items-center gap-1.5"><MapPin size={14} /> Endereço do canteiro</span>}>
                {(props) => (
                  <Input {...props} value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Endereço da obra" />
                )}
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={<span className="flex items-center gap-1.5"><Calendar size={14} /> Início</span>}
                  erro={erros.dataInicio}
                  required
                >
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={dataInicio}
                      onChange={(e) => { setDataInicio(e.target.value); limparErro('dataInicio'); limparErro('dataFim'); }}
                    />
                  )}
                </Field>
                <Field
                  label={<span className="flex items-center gap-1.5"><Calendar size={14} /> Entrega</span>}
                  erro={erros.dataFim}
                  required
                >
                  {(props) => (
                    <Input
                      {...props}
                      type="date"
                      value={dataFim}
                      onChange={(e) => { setDataFim(e.target.value); limparErro('dataFim'); }}
                    />
                  )}
                </Field>
              </div>
              <Field label={<span className="flex items-center gap-1.5"><UserCog size={14} /> Responsável interno</span>} erro={erros.responsavel} required>
                {(props) => (
                  <Select {...props} value={responsavelId} onChange={(e) => { setResponsavelId(e.target.value); limparErro('responsavel'); }}>
                    <option value="">Selecione um responsável...</option>
                    {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome} — {f.cargo}</option>)}
                  </Select>
                )}
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              {herdouItens ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-start gap-2">
                  <ListChecks size={14} className="text-emerald-700 mt-0.5 shrink-0" />
                  <Typography type="body-xs" className="text-emerald-700 leading-relaxed">
                    <strong>{itensProposta.length} itens herdados da proposta</strong>
                    {proposta.bdiPercentual !== 0 && <> (com BDI de {proposta.bdiPercentual}% aplicado)</>}.
                    A quantidade e o preço de cada insumo atravessam a conversão — a obra nasce com o quantitativo,
                    não só com totais. Você ainda pode editar tudo aqui. O valor contratado de cada item nasce
                    zerado: a contratação é registrada depois, na obra.
                  </Typography>
                </div>
              ) : (
                <Typography type="body-sm" color="muted">
                  Esta proposta não tem itens orçados, então as linhas abaixo vêm de um rateio por percentuais sobre o
                  valor total. Ajuste as linhas de custo e a etapa que cada uma financia.
                </Typography>
              )}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <Th>Categoria</Th>
                        <Th>Descrição</Th>
                        <Th align="right" className="w-32">Valor orçado</Th>
                        <Th className="w-40">Etapa vinculada</Th>
                        <Th className="w-8"></Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itens.map((it, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <Td>
                            <Select aria-label={`Categoria do item ${idx + 1}`} value={it.categoria} onChange={(e) => updateItem(idx, { categoria: e.target.value as CategoriaCusto })} tamanho="sm">
                              {CATEGORIAS_CUSTO.map((c) => <option key={c} value={c}>{rotuloCategoriaCusto(c)}</option>)}
                            </Select>
                          </Td>
                          {/* Rótulo oculto e numerado: o `<Th>` diz "Descrição"
                              para quem enxerga a tabela, mas quem navega por
                              leitor de tela chega ao campo sem saber de que
                              linha ele é. */}
                          <Td>
                            <Field label={`Descrição do item ${idx + 1}`} labelOculto erro={erros[`item.${idx}.descricao`]} required>
                              {(props) => (
                                <Input
                                  {...props}
                                  value={it.descricao}
                                  onChange={(e) => { updateItem(idx, { descricao: e.target.value }); limparErro(`item.${idx}.descricao`); }}
                                  placeholder="Descrição"
                                  tamanho="sm"
                                />
                              )}
                            </Field>
                          </Td>
                          <Td>
                            <Field label={`Valor orçado do item ${idx + 1}`} labelOculto erro={erros[`item.${idx}.valor`]}>
                              {(props) => (
                                <Input
                                  {...props}
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={it.valorOrcado}
                                  onChange={(e) => { updateItem(idx, { valorOrcado: parseFloat(e.target.value) || 0 }); limparErro(`item.${idx}.valor`); }}
                                  mono
                                  tamanho="sm"
                                  className="text-right"
                                />
                              )}
                            </Field>
                          </Td>
                          <Td>
                            <Select aria-label={`Etapa vinculada ao item ${idx + 1}`} value={it.etapaRef ?? ''} onChange={(e) => updateItem(idx, { etapaRef: e.target.value === '' ? null : parseInt(e.target.value, 10) })} tamanho="sm">
                              <option value="">Sem vínculo</option>
                              {etapas.map((et) => <option key={et.ref} value={et.ref}>{et.nome}</option>)}
                            </Select>
                          </Td>
                          <Td align="center">
                            <IconButton
                              rotulo="Remover item do orçamento"
                              tom="perigo"
                              onClick={() => removeItem(idx)}
                            ><Trash2 size={14} /></IconButton>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {erros.itens && (
                <Typography type="body-xs" weight="semibold" role="alert" className="text-rose-700">{erros.itens}</Typography>
              )}
              <div className="flex items-center justify-between">
                <Button variante="fantasma" tamanho="sm" onClick={addItem}><Plus size={14} /> Adicionar linha</Button>
                <div className="text-right">
                  <div className="text-sm font-semibold text-slate-800 font-mono">Total: {formatBRL(totalOrcado)}</div>
                  <div className={`text-xs font-mono ${Math.abs(diffProposta) < 0.01 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {Math.abs(diffProposta) < 0.01 ? 'Igual ao valor da proposta' : `${diffProposta > 0 ? '+' : ''}${formatBRL(diffProposta)} vs. proposta`}
                  </div>
                </div>
              </div>
              <Typography type="body-xs" color="muted" className="leading-snug">
                Itens vinculados a uma etapa avançam automaticamente conforme as medições daquela etapa. Itens "Sem vínculo" ficam no orçamento sem serem movidos por medição.
              </Typography>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              {herdouItens && cronograma && !cronograma.completo && cronograma.linhas.some((l) => l.duracao !== null) && (
                <Typography type="body-xs" weight="semibold" className="text-amber-700">
                  O cronograma da proposta está incompleto (algum grupo sem duração); as etapas dividem o prazo em partes iguais.
                </Typography>
              )}
              <div className="flex items-center justify-between">
                <Typography type="body-sm" color="muted">
                  {usarCronograma
                    ? 'As datas vêm do cronograma da proposta. Datas e responsáveis são editáveis.'
                    : 'Revise as etapas do cronograma. Datas e responsáveis são editáveis.'}
                </Typography>
                <Button variante="fantasma" tamanho="sm" onClick={redistribuirDatas}><RefreshCw size={14} /> {usarCronograma ? 'Refazer do cronograma' : 'Redistribuir datas'}</Button>
              </div>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <Th>Etapa</Th>
                        <Th className="w-32">Início</Th>
                        <Th className="w-32">Fim</Th>
                        <Th className="w-40">Responsável</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {etapas.map((et, idx) => (
                        <tr key={et.ref} className="hover:bg-slate-50">
                          <Td>
                            <Field label={`Nome da etapa ${idx + 1}`} labelOculto erro={erros[`etapa.${idx}.nome`]} required>
                              {(props) => (
                                <Input {...props} value={et.nome} onChange={(e) => { updateEtapa(idx, { nome: e.target.value }); limparErro(`etapa.${idx}.nome`); }} tamanho="sm" />
                              )}
                            </Field>
                          </Td>
                          <Td>
                            <Input type="date" aria-label={`Início da etapa ${idx + 1}`} value={et.dataInicio} onChange={(e) => { updateEtapa(idx, { dataInicio: e.target.value }); limparErro(`etapa.${idx}.fim`); }} mono tamanho="sm" />
                          </Td>
                          <Td>
                            <Field label={`Fim da etapa ${idx + 1}`} labelOculto erro={erros[`etapa.${idx}.fim`]} required>
                              {(props) => (
                                <Input {...props} type="date" value={et.dataFim} onChange={(e) => { updateEtapa(idx, { dataFim: e.target.value }); limparErro(`etapa.${idx}.fim`); }} mono tamanho="sm" />
                              )}
                            </Field>
                          </Td>
                          <Td>
                            <Select value={et.responsavelId ?? ''} onChange={(e) => updateEtapa(idx, { responsavelId: e.target.value || undefined })} tamanho="sm">
                              <option value="">A definir</option>
                              {funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                            </Select>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div><div className="text-xs text-slate-500 font-semibold">Itens</div><div className="text-base font-semibold text-slate-800">{itens.length}</div></div>
                <div><div className="text-xs text-slate-500 font-semibold">Etapas</div><div className="text-base font-semibold text-slate-800">{etapas.length}</div></div>
                <div><div className="text-xs text-slate-500 font-semibold">Total orçado</div><div className="text-base font-semibold text-slate-800 font-mono">{formatBRL(totalOrcado)}</div></div>
                <div><div className="text-xs text-slate-500 font-semibold">Vinculados</div><div className="text-base font-semibold text-slate-800">{itens.filter((it) => it.etapaRef !== null).length}/{itens.length}</div></div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="text-xs text-rose-700 font-semibold min-h-[16px]">{error}</div>
          <div className="flex items-center gap-2">
            {step > 1 ? (
              <Button onClick={() => { setError(null); setStep((s) => (s - 1) as 1 | 2 | 3); }} disabled={saving} variante="secundario">
                <ArrowLeft size={14} /> Voltar
              </Button>
            ) : (
              <Button onClick={onCancel} disabled={saving} variante="secundario">Cancelar</Button>
            )}

            {step === 1 && (
              <Button onClick={goToStep2}>Avançar <ArrowRight size={14} /></Button>
            )}
            {step === 2 && (
              <Button onClick={() => { if (validarAssistente(checagensPasso2())) setStep(3); }}>
                Avançar <ArrowRight size={14} />
              </Button>
            )}
            {step === 3 && (
              <Button onClick={handleConfirm} carregando={saving}>
                {saving ? 'Criando obra…' : <><Check size={14} /> Criar obra</>}
              </Button>
            )}
          </div>
        </div>
    </Modal>
  );
}
