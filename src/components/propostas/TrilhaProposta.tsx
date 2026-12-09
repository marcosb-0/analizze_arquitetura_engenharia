import { Check } from 'lucide-react';
import type { Passo, PassoId } from '../../lib/jornadaProposta';
import { Card, FOCO, PREENCHIMENTO } from '../ui';

const TEXTO = { feito: 'Concluído', atual: 'Próximo passo', pendente: 'Pendente' } as const;

/**
 * Stepper horizontal e navegação da proposta: cada passo abre o seu painel
 * (layout de referência: ReUI; o HeroUI não tem um).
 */
export default function TrilhaProposta({ passos, aberto, onAbrir }: {
  passos: Passo[];
  aberto: PassoId;
  onAbrir: (id: PassoId) => void;
}) {
  return (
    <Card>
      <ol aria-label="Etapas da proposta" className="flex gap-3 overflow-x-auto">
        {passos.map((passo, i) => {
          const feito = passo.situacao === 'feito';
          const atual = passo.situacao === 'atual';
          return (
            <li key={passo.id} aria-current={atual ? 'step' : undefined} className="flex-1 min-w-28">
              <button
                type="button"
                id={`proposta-passo-${passo.id}`}
                aria-pressed={passo.id === aberto}
                onClick={() => onAbrir(passo.id)}
                className={`flex w-full cursor-pointer flex-col items-start gap-2 rounded-lg p-2 text-left ${FOCO} ${passo.id === aberto ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
              >
                <span className="flex w-full items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                      feito
                        ? `${PREENCHIMENTO.positivo} text-white`
                        : atual
                          ? `${PREENCHIMENTO.acao} text-white`
                          : 'border border-slate-200 text-slate-500'
                    }`}
                  >
                    {feito ? <Check size={16} /> : i + 1}
                  </span>
                  {i < passos.length - 1 && (
                    <span aria-hidden="true" className={`h-0.5 flex-1 ${feito ? PREENCHIMENTO.positivo : 'bg-slate-200'}`} />
                  )}
                </span>
                <span className={`text-sm font-semibold ${passo.situacao === 'pendente' ? 'text-slate-500' : 'text-slate-900'}`}>
                  {passo.rotulo}
                </span>
                <span className={`text-xs ${atual ? 'text-blue-700' : 'text-slate-500'}`}>
                  {passo.opcional && !feito ? 'Opcional' : TEXTO[passo.situacao]}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
