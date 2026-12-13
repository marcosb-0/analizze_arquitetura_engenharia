import type { LinhaCronograma } from '../../lib/cronogramaProposta';
import { Typography } from '../ui';

const FIXA = 'sticky left-0 z-10 flex w-40 shrink-0 items-center gap-2 border-r border-slate-200 bg-superficie px-3 sm:w-60';

/**
 * Gantt da proposta, no desenho do c-gantt-2 do ReUI: grupos à esquerda, escala
 * em dois níveis (semana e dia) e barras. Só leitura — edita-se na sub-aba Tabela.
 * Sem datas reais, os dias são contados do dia 1 (sem "hoje" nem fim de semana).
 */
export default function GanttProposta({ linhas, prazoDias }: { linhas: LinhaCronograma[]; prazoDias?: number }) {
  const ultimoDia = Math.max(0, ...linhas.map((l) => l.fim ?? 0));
  if (!ultimoDia) {
    return <Typography type="body-sm" color="muted">Nenhum grupo tem duração ainda: preencha na sub-aba Tabela.</Typography>;
  }
  // A escala fecha em semanas inteiras.
  const semanas = Math.ceil(Math.max(ultimoDia, prazoDias ?? 0) / 7);
  const dias = semanas * 7;
  // Largura mínima do dia: dois algarismos cabem em 18 px, três pedem 24. Abaixo disso, rola.
  const diaPx = dias > 99 ? 24 : 18;
  const pct = (d: number) => `${(d / dias) * 100}%`;
  const grade = { backgroundImage: 'linear-gradient(to left, var(--color-slate-100) 1px, transparent 1px)', backgroundSize: `${pct(1)} 100%` };
  const prazo = prazoDias ? <span aria-hidden="true" className="absolute inset-y-0 w-px bg-amber-500" style={{ left: pct(prazoDias) }} /> : null;

  return (
    <div className="space-y-2">
      <div role="group" aria-label="Linha do tempo do cronograma" className="overflow-x-auto rounded-xl border border-slate-200 bg-superficie text-xs">
        <div className="min-w-full w-max">
          <div className="flex h-16 border-b border-slate-200" aria-hidden="true">
            <span className={`${FIXA} font-medium text-slate-500`}>Grupo</span>
            <div className="flex-1" style={{ minWidth: dias * diaPx }}>
              <div className="flex h-8 border-b border-slate-100">
                {Array.from({ length: semanas }, (_, s) => (
                  <span key={s} className="flex flex-1 items-center truncate border-r border-slate-200 px-2 text-slate-500">Semana {s + 1}</span>
                ))}
              </div>
              <div className="flex h-8">
                {Array.from({ length: dias }, (_, d) => (
                  <span key={d} className="flex flex-1 items-center justify-center font-mono text-slate-500">{d + 1}</span>
                ))}
              </div>
            </div>
          </div>
          {linhas.map((l) => (
            <div key={l.grupoId} className="flex h-10 border-b border-slate-100 last:border-b-0">
              <span className={`${FIXA} justify-between`}>
                <span className="truncate font-medium text-slate-800" title={l.nome}>{l.nome}</span>
                <span className="shrink-0 font-mono text-slate-500">{l.fim !== null ? `${l.inicio}–${l.fim}` : '—'}</span>
              </span>
              <div className="relative flex-1" style={{ ...grade, minWidth: dias * diaPx }}>
                {l.inicio !== null && l.fim !== null && (
                  <span
                    title={`${l.nome}: dia ${l.inicio} a ${l.fim}`}
                    className="absolute inset-y-2 flex items-center truncate rounded-lg bg-blue-100 px-2 font-medium text-blue-700"
                    style={{ left: pct(l.inicio - 1), width: pct(l.fim - l.inicio + 1) }}
                  >
                    {l.fim - l.inicio + 1} d
                  </span>
                )}
                {prazo}
              </div>
            </div>
          ))}
        </div>
      </div>
      {prazoDias && <Typography type="body-xs" color="muted">Traço: prazo da proposta, {prazoDias} dias.</Typography>}
    </div>
  );
}
