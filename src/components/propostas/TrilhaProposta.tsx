import { Calculator, CalendarRange, Check, FileSignature, Handshake, ScrollText, Send, X, type LucideIcon } from 'lucide-react';
import type { Passo, PassoId, SituacaoPasso } from '../../lib/jornadaProposta';
import type { TomChip } from '../ui/tokens';
import { Card, Chip, FOCO, PREENCHIMENTO } from '../ui';

const ICONE: Record<PassoId, LucideIcon> = {
  orcamento: Calculator,
  cronograma: CalendarRange,
  descritivo: ScrollText,
  envio: Send,
  negociacao: Handshake,
  contrato: FileSignature,
};

const SELO: Record<SituacaoPasso, { texto: string; tom: TomChip }> = {
  feito: { texto: 'Concluído', tom: 'positivo' },
  atual: { texto: 'Em andamento', tom: 'informativo' },
  pendente: { texto: 'Pendente', tom: 'neutro' },
  encerrado: { texto: 'Encerrada', tom: 'negativo' },
};

const INDICADOR: Record<SituacaoPasso, string> = {
  feito: `${PREENCHIMENTO.positivo} text-white`,
  atual: `${PREENCHIMENTO.acao} text-white`,
  pendente: 'border-2 border-slate-200 text-slate-500',
  encerrado: `${PREENCHIMENTO.negativo} text-white`,
};

/**
 * Stepper da proposta, e a navegação dela: cada passo abre o seu painel.
 * O HeroUI v3 não tem Stepper; o desenho segue a referência do ReUI montada
 * sobre o Card e o Chip (HeroUI) com os tons de `tokens.ts`.
 */
export default function TrilhaProposta({ passos, aberto, onAbrir }: {
  passos: Passo[];
  aberto: PassoId;
  onAbrir: (id: PassoId) => void;
}) {
  return (
    <Card className="p-3">
      <ol aria-label="Etapas da proposta" className="flex gap-1 overflow-x-auto">
        {passos.map((passo, i) => {
          const Icone = passo.situacao === 'feito' ? Check : passo.situacao === 'encerrado' ? X : ICONE[passo.id];
          const selecionado = passo.id === aberto;
          return (
            <li key={passo.id} aria-current={passo.situacao === 'atual' ? 'step' : undefined} className="relative flex-1 min-w-36">
              <button
                type="button"
                id={`proposta-passo-${passo.id}`}
                aria-pressed={selecionado}
                onClick={() => onAbrir(passo.id)}
                className={`flex w-full cursor-pointer flex-col items-start gap-2 rounded-xl p-3 text-left transition-colors ${FOCO} ${
                  selecionado ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <span aria-hidden="true" className={`flex size-8 items-center justify-center rounded-full ${INDICADOR[passo.situacao]}`}>
                  <Icone size={16} />
                </span>
                <span className="flex flex-col items-start gap-1">
                  <span className="text-xs text-slate-500">Passo {i + 1}</span>
                  <span className={`text-base font-semibold ${passo.situacao === 'pendente' ? 'text-slate-500' : 'text-slate-900'}`}>
                    {passo.rotulo}
                  </span>
                  <Chip tom={SELO[passo.situacao].tom}>{SELO[passo.situacao].texto}</Chip>
                </span>
              </button>
              {i < passos.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-7 left-14 right-2 h-0.5 rounded-full ${
                    passo.situacao === 'feito' ? PREENCHIMENTO.positivo : 'bg-slate-200'
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
