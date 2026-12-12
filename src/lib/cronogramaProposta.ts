import { GrupoProposta, ItemProposta } from '../types';

/**
 * Cronograma da proposta em dias corridos (plano-abertura-obra.md, §7.1).
 *
 * A duração de cada grupo sai do HH: HH ÷ (pessoas × horas por dia corrido).
 * A pessoa pode corrigir a duração e o início à mão. Sem início informado, o
 * grupo começa no dia seguinte ao fim do anterior, pela ordem. Esta conta serve
 * a tela da proposta e o assistente de conversão, que não podem divergir.
 */

/** Dias de trabalho por semana. shortcut: fixo em 5; virar parâmetro da empresa se alguém trabalhar no sábado. */
export const DIAS_TRABALHO_SEMANA = 5;

/**
 * Horas trabalhadas por pessoa a cada dia CORRIDO. Não é a jornada mensal ÷ 30:
 * as 220 h incluem o repouso remunerado, e a conta prometeria mais serviço do
 * que a equipe entrega.
 */
export const horasPorDiaCorrido = (jornadaDiaria: number) => (jornadaDiaria * DIAS_TRABALHO_SEMANA) / 7;

const CATEGORIAS_DE_EXECUCAO: ItemProposta['categoria'][] = ['Mão de Obra', 'Serviços', 'Terceiros'];

type ItemDoCronograma = Pick<ItemProposta, 'id' | 'categoria' | 'grupoId'>;

/** Atividade é o que se executa; material e afins são insumo e não entram na lista. */
export const ehAtividade = (item: ItemDoCronograma, hhPorItem: Record<string, number>) =>
  (hhPorItem[item.id] ?? 0) > 0 || CATEGORIAS_DE_EXECUCAO.includes(item.categoria);

export function hhDosGrupos(itens: ItemDoCronograma[], hhPorItem: Record<string, number>) {
  const soma: Record<string, number> = {};
  for (const i of itens) if (i.grupoId) soma[i.grupoId] = (soma[i.grupoId] ?? 0) + (hhPorItem[i.id] ?? 0);
  return soma;
}

export interface LinhaCronograma {
  grupoId: string;
  nome: string;
  hh: number;
  /** HH ÷ capacidade da equipe; null sem HH ou sem equipe. */
  duracaoCalculada: number | null;
  /** A que vale: a manual, se houver, senão a calculada. */
  duracao: number | null;
  origem: 'manual' | 'hh' | null;
  /** Dia corrido em que começa (1 = início da obra). null quando depende de um grupo sem duração. */
  inicio: number | null;
  fim: number | null;
}

export interface Cronograma {
  linhas: LinhaCronograma[];
  /** Todo grupo tem início e duração: dá para virar datas. */
  completo: boolean;
  /** Último dia do cronograma; null se incompleto. */
  total: number | null;
}

export function montarCronograma(
  grupos: Pick<GrupoProposta, 'id' | 'nome' | 'ordem' | 'equipe' | 'duracaoDias' | 'inicioDia'>[],
  hhPorGrupo: Record<string, number>,
  jornadaDiaria: number
): Cronograma {
  const capacidade = horasPorDiaCorrido(jornadaDiaria);
  let fimAnterior: number | null = 0;
  const linhas = [...grupos]
    .sort((a, b) => a.ordem - b.ordem)
    .map((g): LinhaCronograma => {
      const hh = hhPorGrupo[g.id] ?? 0;
      const duracaoCalculada = hh > 0 && (g.equipe ?? 0) > 0 && capacidade > 0 ? Math.ceil(hh / (g.equipe! * capacidade)) : null;
      const duracao = g.duracaoDias ?? duracaoCalculada;
      const inicio = g.inicioDia ?? (fimAnterior === null ? null : fimAnterior + 1);
      const fim = inicio !== null && duracao !== null ? inicio + duracao - 1 : null;
      fimAnterior = fim;
      return {
        grupoId: g.id,
        nome: g.nome,
        hh,
        duracaoCalculada,
        duracao,
        origem: g.duracaoDias ? 'manual' : duracaoCalculada ? 'hh' : null,
        inicio,
        fim,
      };
    });
  const completo = linhas.length > 0 && linhas.every((l) => l.fim !== null);
  return { linhas, completo, total: completo ? Math.max(...linhas.map((l) => l.fim!)) : null };
}
