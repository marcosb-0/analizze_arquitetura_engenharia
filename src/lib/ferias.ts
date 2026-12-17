/**
 * Controle de férias (plano-abertura-obra.md §7.11): só prazos e dias, sem valor.
 *
 * Período aquisitivo: 12 meses a partir da admissão (e de cada aniversário).
 * Concessivo: os 12 meses seguintes, em que as férias têm de ser gozadas
 * (CLT art. 134); depois disso o pagamento é em dobro (art. 137).
 * Direito (art. 130) pelas faltas injustificadas do aquisitivo:
 * até 5 → 30 dias; 6–14 → 24; 15–23 → 18; 24–32 → 12; mais de 32 → 0.
 * Datas `YYYY-MM-DD`, conta em UTC (ver lib/data: `new Date` local atrasa um dia).
 */

import type { TipoVinculo } from '../types';

/**
 * Quem entra no controle de férias CLT. Só 'CLT' entra: 'Não informado' não é lido como CLT
 * (a ficha tem de classificar) e PJ, autônomo e terceirizado não têm férias pelo art. 130.
 * Estagiário, aprendiz, temporário e "outro" têm regras próprias que NÃO foram validadas com
 * o responsável trabalhista — ficam fora do cálculo até decisão, e não recebem o da CLT.
 */
export type ControleFerias = 'clt' | 'nao-classificado' | 'fora-do-controle';
export const controleDeFerias = (tipo?: TipoVinculo): ControleFerias =>
  tipo === 'CLT' ? 'clt' : !tipo || tipo === 'Não informado' ? 'nao-classificado' : 'fora-do-controle';

export interface PeriodoFerias {
  aquisitivoInicio: string;
  aquisitivoFim: string;
  concessivoFim: string;
  faltas: number;
  direito: number;
  /** Dias de gozo + abono já programados neste período. */
  usados: number;
  saldo: number;
  situacao: 'Em aquisição' | 'A gozar' | 'Vencendo' | 'Vencida' | 'Quitada';
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
/** Mesmo dia, `anos` depois (29/02 vira 28/02 no ano comum, como o calendário trabalhista). */
function somarAnos(s: string, anos: number): Date {
  const d = utc(s);
  const alvo = new Date(Date.UTC(d.getUTCFullYear() + anos, d.getUTCMonth(), d.getUTCDate()));
  return alvo.getUTCMonth() !== d.getUTCMonth() ? new Date(Date.UTC(d.getUTCFullYear() + anos, d.getUTCMonth() + 1, 0)) : alvo;
}
const menosUmDia = (d: Date) => new Date(d.getTime() - 86_400_000);

export function direitoPorFaltas(faltas: number): number {
  if (faltas <= 5) return 30;
  if (faltas <= 14) return 24;
  if (faltas <= 23) return 18;
  if (faltas <= 32) return 12;
  return 0;
}

/** Dias de antecedência para avisar que o concessivo está acabando. */
export const AVISO_DIAS = 60;

export function periodosDeFerias(entrada: {
  admissao: string;
  hoje: string;
  /** Dias de falta injustificada (data `YYYY-MM-DD`), um por dia. */
  faltas: string[];
  ferias: { aquisitivoInicio: string; dias: number; abonoDias: number }[];
}): PeriodoFerias[] {
  const { admissao, hoje, faltas, ferias } = entrada;
  const periodos: PeriodoFerias[] = [];
  for (let n = 0; ; n++) {
    const ini = iso(somarAnos(admissao, n));
    if (ini > hoje) break;
    const fim = iso(menosUmDia(somarAnos(admissao, n + 1)));
    const concessivoFim = iso(menosUmDia(somarAnos(admissao, n + 2)));
    const qtdFaltas = faltas.filter((f) => f >= ini && f <= fim).length;
    const direito = direitoPorFaltas(qtdFaltas);
    const usados = ferias.filter((f) => f.aquisitivoInicio === ini).reduce((s, f) => s + f.dias + f.abonoDias, 0);
    const saldo = Math.max(0, direito - usados);
    const aviso = iso(new Date(utc(concessivoFim).getTime() - AVISO_DIAS * 86_400_000));
    const situacao: PeriodoFerias['situacao'] =
      fim >= hoje ? 'Em aquisição'
        : saldo === 0 ? 'Quitada'
          : hoje > concessivoFim ? 'Vencida'
            : hoje >= aviso ? 'Vencendo' : 'A gozar';
    periodos.push({ aquisitivoInicio: ini, aquisitivoFim: fim, concessivoFim, faltas: qtdFaltas, direito, usados, saldo, situacao });
  }
  return periodos;
}
