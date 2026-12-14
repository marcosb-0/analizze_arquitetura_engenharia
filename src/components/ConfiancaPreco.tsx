import { useEffect, useMemo, useState } from 'react';
import { formatarPercentual } from '../lib/percentual';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { FatiaConfiancaPreco, ItemProposta } from '../types';
import { fatiasDaProposta } from '../lib/confiancaPreco';
import type { ModalidadeProposta } from '../lib/materiaisProposta';
import { confiancaService } from '../services/confiancaService';
import Spinner from './Spinner';
import { PREENCHIMENTO, Card, Titulo, Typography } from './ui';
import { formatBRL } from '../lib/preco';

/**
 * Composição do orçamento por firmeza de preço.
 *
 * A pergunta que este bloco responde não é "o preço está certo" — é "quanto
 * deste orçamento é chute". Quando não dá tempo de cotar, o orçamento se
 * preenche sozinho com o melhor preço disponível (fn_preco_vigente), e a
 * decisão que sobra para a pessoa é de MARGEM: quanta contingência colocar em
 * cima da parte que não está confirmada.
 *
 * Hoje essa conta é feita de cabeça, ou não é feita.
 */

/**
 * Esta é a única barra do app em que a COR é o único identificador do segmento:
 * a barra empilhada não tem número dentro, e quem diz qual fatia é qual é o
 * quadradinho da legenda. Por isso os cinco tons vêm de `PREENCHIMENTO`, que
 * garante ≥ 3:1 (SC 1.4.11) — antes, quatro dos cinco reprovavam.
 *
 * "Sem procedência" trocou de cinza para vermelho, e não foi só por contraste:
 * ele era `slate-300` (1,36:1 — invisível) e "Estimado" era `slate-400`, dois
 * cinzas separados só por claridade. Empurrar os dois para um cinza que passa
 * os deixaria indistinguíveis entre si. Vermelho resolve o contraste e diz a
 * verdade sobre o nível: ele divide com a referência o maior peso de contingência
 * (0,10) da tabela `PESO` logo abaixo, e é a fatia que o rodapé chama de
 * exposição.
 */
const ESTILO: Record<number, { rotulo: string; barra: string; texto: string }> = {
  // Nível 1 tem duas fontes desde 20260810122000 — cotação vigente e folha de
  // pagamento — e a view agrega por nível, não por fonte. "Cotação firme"
  // diria que há fornecedor onde há holerite.
  1: { rotulo: 'Preço firme',       barra: PREENCHIMENTO.positivo,    texto: 'text-emerald-700' },
  2: { rotulo: 'Praticado',         barra: PREENCHIMENTO.informativo, texto: 'text-sky-700' },
  3: { rotulo: 'Estimado',          barra: PREENCHIMENTO.neutro,      texto: 'text-slate-500' },
  4: { rotulo: 'Referência', barra: PREENCHIMENTO.atencao,     texto: 'text-amber-700' },
  0: { rotulo: 'Sem procedência',   barra: PREENCHIMENTO.negativo,    texto: 'text-rose-700' },
};

interface Props {
  /** Obra: lê a view. Proposta: passa os itens já carregados. */
  projetoId?: string;
  itens?: ItemProposta[];
  modalidade?: ModalidadeProposta | '';
  /** Muda para forçar releitura depois de mexer nos insumos. */
  recarregarEm?: unknown;
}

export default function ConfiancaPreco({ projetoId, itens, modalidade, recarregarEm }: Props) {
  const [fatiasDaObra, setFatias] = useState<FatiaConfiancaPreco[] | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!projetoId) return;
    let vivo = true;
    setErro(false);
    confiancaService.doProjeto(projetoId)
      .then((f) => { if (vivo) setFatias(f); })
      .catch(() => { if (vivo) { setFatias([]); setErro(true); } });
    return () => { vivo = false; };
  }, [projetoId, recarregarEm]);

  const fatias = useMemo(
    () => (itens ? fatiasDaProposta(itens, modalidade) : fatiasDaObra),
    [itens, modalidade, fatiasDaObra],
  );

  const resumo = useMemo(() => {
    if (!fatias) return null;
    const total = fatias.reduce((s, f) => s + f.valor, 0);
    // Exposição = tudo que não é cotação firme. "Praticado" entra porque é
    // preço real mas não garantido: o fornecedor não está mais preso a ele.
    const exposto = fatias.filter((f) => f.nivel !== 1).reduce((s, f) => s + f.valor, 0);
    const pctExposto = total > 0 ? (exposto / total) * 100 : 0;
    // Contingência sugerida: peso por nível sobre a fatia de cada um. Não é
    // norma de lugar nenhum — é uma referência de partida, explícita para poder
    // ser discutida em vez de virar número mágico.
    const PESO: Record<number, number> = { 1: 0, 2: 0.03, 3: 0.08, 4: 0.10, 0: 0.10 };
    const contingencia = total > 0
      ? fatias.reduce((s, f) => s + f.valor * (PESO[f.nivel] ?? 0.1), 0) / total * 100
      : 0;
    return { total, exposto, pctExposto, contingencia };
  }, [fatias]);

  if (!fatias) {
    return (
      <div className="flex justify-center py-6"><Spinner size={16} /></div>
    );
  }

  if (erro) {
    return (
      <Typography type="body-xs" color="muted" className="py-2">
        Não foi possível carregar a composição de preços.
      </Typography>
    );
  }

  if (fatias.length === 0 || !resumo || resumo.total <= 0) {
    return (
      <Typography type="body-xs" color="muted" className="py-2">
        Nenhum insumo com preço vinculado ainda — a composição por procedência aparece
        assim que o orçamento tiver itens do catálogo.
      </Typography>
    );
  }

  const ordenadas = [...fatias].sort((a, b) => (a.nivel === 0 ? 9 : a.nivel) - (b.nivel === 0 ? 9 : b.nivel));

  return (
    <Card semPadding className="p-4 space-y-3">
      <div className="flex items-center gap-2">
        <div className="p-1.5 bg-slate-100 rounded-lg text-slate-500"><ShieldCheck size={14} /></div>
        <div>
          <Titulo papel="item" como={projetoId ? 'h3' : 'h2'} className="leading-none">Confiança do preço</Titulo>
          <Typography type="body-xs" color="muted" className="mt-1">{!itens
              ? 'De onde veio cada real deste orçamento.'
              : modalidade === 'mao_de_obra'
                ? 'Custo sem BDI do que a empresa vende. O material que o cliente compra fica de fora.'
                : 'De onde veio cada real do custo, sem BDI.'}
</Typography>
        </div>
      </div>

      {/* Barra empilhada — a leitura de um segundo */}
      <div className="flex h-2.5 rounded-full overflow-hidden bg-slate-100">
        {ordenadas.map((f) => (
          <div
            key={f.nivel}
            className={ESTILO[f.nivel]?.barra ?? PREENCHIMENTO.neutro}
            style={{ width: `${(f.valor / resumo.total) * 100}%` }}
            title={`${ESTILO[f.nivel]?.rotulo}: ${formatBRL(f.valor)}`}
          />
        ))}
      </div>

      <div className="space-y-1.5">
        {ordenadas.map((f) => {
          const pct = (f.valor / resumo.total) * 100;
          const est = ESTILO[f.nivel] ?? ESTILO[0];
          return (
            <div key={f.nivel} className="flex items-center gap-2 text-xs">
              <span className={`w-2 h-2 rounded-lg shrink-0 ${est.barra}`} />
              <span className={`font-semibold ${est.texto}`}>{est.rotulo}</span>
              <span className="text-slate-500">
                {f.itens} {f.itens === 1 ? 'item' : 'itens'}
                {f.nivel > 0 && f.nivel <= 2 && f.idadeMediaDias != null &&
                  ` · idade média ${Math.round(f.idadeMediaDias)}d`}
              </span>
              <span className="ml-auto font-mono font-semibold text-slate-800">{formatBRL(f.valor)}</span>
              <span className="font-mono text-slate-500 w-10 text-right">{pct.toFixed(0)}%</span>
            </div>
          );
        })}
      </div>

      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex items-center gap-1.5 text-xs">
          {resumo.pctExposto > 30
            ? <AlertTriangle size={12} className="text-amber-700 shrink-0" />
            : <ShieldCheck size={12} className="text-emerald-700 shrink-0" />}
          <span className="text-slate-500">Exposição a preço não confirmado:</span>
          <strong className="font-mono text-slate-800">{formatBRL(resumo.exposto)}</strong>
          <span className="font-mono text-slate-500">({resumo.pctExposto.toFixed(0)}%)</span>
        </div>
        <div className="text-xs text-slate-500">
          Contingência sugerida:{' '}
          <strong className="font-mono text-slate-800">{formatarPercentual(resumo.contingencia)}</strong>
        </div>
      </div>
    </Card>
  );
}
