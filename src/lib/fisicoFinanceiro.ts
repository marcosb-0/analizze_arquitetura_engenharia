import { round2 } from './preco';

/**
 * Curva físico-financeira da obra (plano-abertura-obra.md §7.5): previsto ×
 * medido por período, com faturamento e custo lançados ao lado.
 *
 * Previsto: cada item do orçamento é repartido pelas etapas vinculadas, conforme
 * o `pesoPercentual` (soma ≤ 100 por item), e linear nos dias de cada etapa. A
 * parte sem etapa (item sem vínculo, resto do peso ou etapa sem data) vai linear
 * pelo prazo da obra. Datas são `YYYY-MM-DD` e a conta é em dias UTC: `new Date`
 * local atrasaria um dia (ver lib/data).
 */

export type Periodicidade = 'mes' | 'semana';

export interface EntradaFF {
  obra: { dataInicio?: string; dataFim?: string };
  etapas: { id: string; dataInicio?: string; dataFim?: string; baselineInicio?: string; baselineFim?: string }[];
  itens: { id: string; valorOrcado: number }[];
  vinculos: { etapaId: string; itemOrcamentoId: string; pesoPercentual: number }[];
  medicoes: { dataMedicao: string; valorMedido: number; status: string }[];
  /**
   * Custo orçado (quantidade × custo de origem) por insumo. Com item, segue as
   * etapas e pesos do item; sem item, vai linear pelo prazo da obra.
   */
  custos?: { itemOrcamentoId?: string; valor: number }[];
  /** Pedidos emitidos ainda não recebidos: saldo na previsão de entrega. */
  compromissos?: { data: string; valor: number }[];
  /** Ausente para quem não lê lançamentos: as colunas de caixa somem. */
  lancamentos?: { tipo: 'Receita' | 'Despesa'; valor: number; data: string }[];
  periodicidade: Periodicidade;
}

export interface PeriodoFF {
  chave: string;
  rotulo: string;
  previsto: number;
  previstoAcum: number;
  /** Só quando há linha de base: o mesmo previsto pelas datas atuais. */
  previstoAtualAcum?: number;
  medido: number;
  medidoAcum: number;
  faturado: number;
  custo: number;
  custoPrevisto: number;
  custoPrevistoAcum: number;
  comprometido: number;
  /** Custo lançado acumulado. */
  custoAcum: number;
  /** Custo lançado + pedidos em aberto, acumulados. */
  desembolsoAcum: number;
}

export interface CurvaFF {
  periodos: PeriodoFF[];
  orcado: number;
  /** Quanto do orçamento foi repartido pelo prazo da obra, por falta de etapa datada. */
  semEtapa: number;
  /** Quanto ficou fora do previsto: sem etapa e obra sem datas. */
  semData: number;
  temBase: boolean;
  /** Custo orçado total (soma de `custos`). */
  custoOrcado: number;
}

const DIA = 86_400_000;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** `YYYY-MM-DD` → número do dia (UTC). `undefined` para vazio ou inválido. */
function dia(s?: string): number | undefined {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})/.exec(s) : null;
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DIA : undefined;
}

function periodoDe(d: number, p: Periodicidade): { chave: string; rotulo: string } {
  const data = new Date(d * DIA);
  if (p === 'mes') {
    const y = data.getUTCFullYear();
    const m = data.getUTCMonth();
    return { chave: `${y}-${String(m + 1).padStart(2, '0')}`, rotulo: `${MESES[m]}/${String(y).slice(2)}` };
  }
  // Semana começando na segunda-feira; 01/01/1970 (dia 0) foi quinta.
  const segunda = d - ((data.getUTCDay() + 6) % 7);
  const s = new Date(segunda * DIA);
  const dd = String(s.getUTCDate()).padStart(2, '0');
  const mm = String(s.getUTCMonth() + 1).padStart(2, '0');
  return { chave: `${s.getUTCFullYear()}-${mm}-${dd}`, rotulo: `${dd}/${mm}` };
}

type Mapa = Map<string, number>;
const somar = (m: Mapa, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

/** Espalha `valor` igualmente pelos dias de [ini, fim]. */
function espalhar(m: Mapa, valor: number, ini: number, fim: number, p: Periodicidade, dias: Set<number>) {
  const a = Math.min(ini, fim);
  const b = Math.max(ini, fim);
  const porDia = valor / (b - a + 1);
  for (let d = a; d <= b; d++) {
    somar(m, periodoDe(d, p).chave, porDia);
    dias.add(d);
  }
}

function previstoPor(e: Pick<EntradaFF, 'obra' | 'etapas' | 'itens' | 'vinculos' | 'periodicidade'>, usarBase: boolean, dias: Set<number>) {
  const mapa: Mapa = new Map();
  const ini = dia(e.obra.dataInicio);
  const fim = dia(e.obra.dataFim);
  const obraDatada = ini !== undefined && fim !== undefined;
  const intervalo = new Map(e.etapas.map((et) => {
    const i = (usarBase ? dia(et.baselineInicio) : undefined) ?? dia(et.dataInicio);
    const f = (usarBase ? dia(et.baselineFim) : undefined) ?? dia(et.dataFim);
    return [et.id, i !== undefined && f !== undefined ? [i, f] as const : undefined];
  }));
  let semEtapa = 0;
  let semData = 0;
  for (const item of e.itens) {
    let resto = item.valorOrcado;
    for (const v of e.vinculos) {
      if (v.itemOrcamentoId !== item.id) continue;
      const faixa = intervalo.get(v.etapaId);
      if (!faixa) continue;
      const parte = item.valorOrcado * (v.pesoPercentual / 100);
      espalhar(mapa, parte, faixa[0], faixa[1], e.periodicidade, dias);
      resto -= parte;
    }
    if (Math.abs(resto) < 0.005) continue;
    if (obraDatada) {
      espalhar(mapa, resto, ini, fim, e.periodicidade, dias);
      semEtapa += resto;
    } else {
      semData += resto;
    }
  }
  return { mapa, semEtapa: round2(semEtapa), semData: round2(semData) };
}

export function curvaFisicoFinanceira(e: EntradaFF): CurvaFF {
  const dias = new Set<number>();
  const temBase = e.etapas.some((et) => et.baselineInicio && et.baselineFim
    && (et.baselineInicio !== et.dataInicio || et.baselineFim !== et.dataFim));
  const base = previstoPor(e, true, dias);
  const atual = temBase ? previstoPor(e, false, dias) : undefined;

  // Custo: o mesmo espalhamento da venda, com o custo do item no lugar do preço.
  const custoItem = new Map<string, number>();
  let custoSolto = 0;
  for (const c of e.custos ?? []) {
    if (c.itemOrcamentoId) custoItem.set(c.itemOrcamentoId, (custoItem.get(c.itemOrcamentoId) ?? 0) + c.valor);
    else custoSolto += c.valor;
  }
  const custoPrev = previstoPor({
    ...e,
    itens: [...[...custoItem].map(([id, valorOrcado]) => ({ id, valorOrcado })), { id: '\0solto', valorOrcado: custoSolto }],
  }, true, dias);
  const comprometido: Mapa = new Map();
  for (const c of e.compromissos ?? []) {
    const d = dia(c.data);
    if (d === undefined) continue;
    somar(comprometido, periodoDe(d, e.periodicidade).chave, c.valor);
    dias.add(d);
  }

  const medido: Mapa = new Map();
  for (const m of e.medicoes) {
    const d = dia(m.dataMedicao);
    if (m.status !== 'Aprovada' || d === undefined) continue;
    somar(medido, periodoDe(d, e.periodicidade).chave, m.valorMedido);
    dias.add(d);
  }
  const faturado: Mapa = new Map();
  const custo: Mapa = new Map();
  for (const l of e.lancamentos ?? []) {
    const d = dia(l.data);
    if (d === undefined) continue;
    somar(l.tipo === 'Receita' ? faturado : custo, periodoDe(d, e.periodicidade).chave, l.valor);
    dias.add(d);
  }

  const orcado = round2(e.itens.reduce((s, i) => s + i.valorOrcado, 0));
  const custoOrcado = round2((e.custos ?? []).reduce((s, c) => s + c.valor, 0));
  if (dias.size === 0) return { periodos: [], orcado, semEtapa: base.semEtapa, semData: base.semData, temBase, custoOrcado };

  // Todos os períodos entre o primeiro e o último dia com dado, sem buracos.
  const primeiro = Math.min(...dias);
  const ultimo = Math.max(...dias);
  const chaves: { chave: string; rotulo: string }[] = [];
  for (let d = primeiro; d <= ultimo; d++) {
    const p = periodoDe(d, e.periodicidade);
    if (chaves[chaves.length - 1]?.chave !== p.chave) chaves.push(p);
  }

  // O acumulado é arredondado, e o do período sai da diferença: assim o último
  // acumulado fecha exatamente no total, sem centavo perdido no caminho.
  let accBase = 0; let accAtual = 0; let accMedido = 0; let anterior = 0; let accCusto = 0; let anteriorCusto = 0; let accLancado = 0; let accPedido = 0;
  const periodos = chaves.map(({ chave, rotulo }) => {
    accBase += base.mapa.get(chave) ?? 0;
    accAtual += atual?.mapa.get(chave) ?? 0;
    accMedido += medido.get(chave) ?? 0;
    const previstoAcum = round2(accBase);
    accCusto += custoPrev.mapa.get(chave) ?? 0;
    const custoPrevistoAcum = round2(accCusto);
    accLancado += custo.get(chave) ?? 0;
    accPedido += comprometido.get(chave) ?? 0;
    const linha: PeriodoFF = {
      chave,
      rotulo,
      previsto: round2(previstoAcum - anterior),
      previstoAcum,
      previstoAtualAcum: atual ? round2(accAtual) : undefined,
      medido: round2(medido.get(chave) ?? 0),
      medidoAcum: round2(accMedido),
      faturado: round2(faturado.get(chave) ?? 0),
      custo: round2(custo.get(chave) ?? 0),
      custoPrevisto: round2(custoPrevistoAcum - anteriorCusto),
      custoPrevistoAcum,
      comprometido: round2(comprometido.get(chave) ?? 0),
      custoAcum: round2(accLancado),
      desembolsoAcum: round2(accLancado + accPedido),
    };
    anterior = previstoAcum;
    anteriorCusto = custoPrevistoAcum;
    return linha;
  });
  return { periodos, orcado, semEtapa: base.semEtapa, semData: base.semData, temBase, custoOrcado };
}
