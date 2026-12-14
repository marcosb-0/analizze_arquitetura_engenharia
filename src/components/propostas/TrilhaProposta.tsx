import { useEffect, useRef } from 'react';
import { Check, LayoutDashboard, X } from 'lucide-react';
import type { Passo, PassoId, SituacaoPasso } from '../../lib/jornadaProposta';
import { FOCO, PREENCHIMENTO } from '../ui';

const LEGENDA: Record<SituacaoPasso, string> = {
  feito: 'Concluído',
  atual: 'Em andamento',
  pendente: 'Pendente',
  encerrado: 'Encerrada',
};

const INDICADOR: Record<SituacaoPasso, string> = {
  feito: `${PREENCHIMENTO.positivo} text-slate-50`,
  atual: 'bg-acao text-acao-texto',
  pendente: 'border-2 border-slate-200 text-slate-500',
  encerrado: `${PREENCHIMENTO.negativo} text-slate-50`,
};

/**
 * Stepper da proposta, e a navegação dela: cada passo abre o seu painel.
 * O HeroUI v3 não tem Stepper; o desenho segue o c-stepper-10 do ReUI
 * (indicador com título e legenda ao lado) nos tons de `tokens.ts`.
 */
export default function TrilhaProposta({ passos, aberto, onAbrir }: {
  passos: Passo[];
  aberto: 'resumo' | PassoId;
  onAbrir: (id: 'resumo' | PassoId) => void;
}) {
  // Em tela estreita a trilha rola: o passo aberto (no resumo, o atual) fica à
  // vista. `scrollLeft` e não `scrollIntoView`, que rolaria a página junto.
  const trilha = useRef<HTMLOListElement>(null);
  const emFoco = aberto === 'resumo' ? passos.find((p) => p.situacao === 'atual')?.id : aberto;
  useEffect(() => {
    const ol = trilha.current;
    const botao = ol?.querySelector(`#proposta-passo-${emFoco}`);
    if (!ol || !botao) return;
    const a = ol.getBoundingClientRect();
    const b = botao.getBoundingClientRect();
    ol.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [emFoco]);

  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <button
        type="button"
        id="proposta-resumo"
        aria-current={aberto === 'resumo' ? 'page' : undefined}
        onClick={() => onAbrir('resumo')}
        className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-xl p-2 text-sm font-medium text-slate-900 transition-colors ${FOCO} ${
          aberto === 'resumo' ? 'bg-slate-100' : 'hover:bg-slate-50'
        }`}
      >
        <LayoutDashboard size={16} aria-hidden="true" />
        Resumo
      </button>
      <span aria-hidden="true" className="h-8 w-px shrink-0 bg-slate-200 max-sm:hidden" />
      <ol ref={trilha} aria-label="Etapas da proposta" className="flex min-w-0 flex-1 basis-72 items-center overflow-x-auto">
        {passos.map((passo, i) => (
          <li
            key={passo.id}
            className="flex flex-1 items-center last:flex-none"
          >
            <button
              type="button"
              id={`proposta-passo-${passo.id}`}
              aria-current={passo.id === aberto ? 'step' : undefined}
              onClick={() => onAbrir(passo.id)}
              className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-xl p-2 text-left transition-colors ${FOCO} ${
                passo.id === aberto ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <span aria-hidden="true" className={`flex size-6 items-center justify-center rounded-full text-xs font-medium ${INDICADOR[passo.situacao]}`}>
                {passo.situacao === 'feito' ? <Check size={14} /> : passo.situacao === 'encerrado' ? <X size={14} /> : i + 1}
              </span>
              <span className="flex flex-col whitespace-nowrap">
                <span className={`text-sm font-medium ${passo.situacao === 'pendente' ? 'text-slate-500' : 'text-slate-900'}`}>
                  {passo.rotulo}
                </span>
                <span className="text-xs text-slate-500">
                  {passo.id === 'cronograma' && passo.situacao === 'pendente' ? 'Opcional' : LEGENDA[passo.situacao]}
                </span>
              </span>
            </button>
            {i < passos.length - 1 && (
              <span
                aria-hidden="true"
                className={`mx-2 h-0.5 min-w-4 flex-1 rounded-full ${passo.situacao === 'feito' ? PREENCHIMENTO.positivo : 'bg-slate-200'}`}
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
