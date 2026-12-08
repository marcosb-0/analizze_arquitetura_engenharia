import { CAMADAS_BDI, calcularBdi, erroComposicaoBdi, type CamadaBdi, type ComposicaoBdi } from '../../lib/bdi';
import { lerDecimal } from '../../lib/validacao';
import { Field, Input } from '../ui';

/** O texto de cada campo, para aceitar vírgula enquanto se digita. */
export type RascunhoBdi = Record<CamadaBdi, string>;

const formatar = (n: number) => String(n).replace('.', ',');

export function rascunhoDe(c?: ComposicaoBdi | null): RascunhoBdi {
  return Object.fromEntries(CAMADAS_BDI.map(({ chave }) => [chave, c ? formatar(c[chave]) : ''])) as RascunhoBdi;
}

/** Campo vazio conta como 0; texto que não é número vira NaN e cai em `erroComposicaoBdi`. */
export function composicaoDe(r: RascunhoBdi): ComposicaoBdi {
  return Object.fromEntries(
    CAMADAS_BDI.map(({ chave }) => [chave, r[chave].trim() === '' ? 0 : lerDecimal(r[chave])]),
  ) as ComposicaoBdi;
}

const GRUPOS = ['Despesas indiretas', 'Lucro', 'Tributos'] as const;

/**
 * As camadas do BDI com o resultado ao vivo. Usado no padrão da empresa
 * (Configurações › Preço) e na proposta ("Compor").
 */
export function CamadasBdi({ rascunho, onChange, desabilitado, prefixo }: {
  rascunho: RascunhoBdi;
  onChange: (r: RascunhoBdi) => void;
  desabilitado?: boolean;
  prefixo: string;
}) {
  const composicao = composicaoDe(rascunho);
  const erro = erroComposicaoBdi(composicao);
  const bdi = calcularBdi(composicao);

  return (
    <div className="space-y-4">
      {GRUPOS.map((grupo) => (
        <fieldset key={grupo}>
          <legend className="text-sm font-semibold text-slate-800 mb-2">{grupo}</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {CAMADAS_BDI.filter((c) => c.grupo === grupo).map(({ chave, rotulo }) => (
              <Field key={chave} id={`${prefixo}-${chave}`} label={`${rotulo} (%)`}>
                {(props) => (
                  <Input
                    {...props}
                    inputMode="decimal"
                    mono
                    placeholder="0"
                    disabled={desabilitado}
                    value={rascunho[chave]}
                    onChange={(e) => onChange({ ...rascunho, [chave]: e.target.value })}
                  />
                )}
              </Field>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex items-baseline justify-between border-t border-slate-200 pt-3" aria-live="polite">
        <span className="text-sm text-slate-500">
          BDI = [(1 + AC + S + R + G) × (1 + DF) × (1 + L) ÷ (1 − I)] − 1
        </span>
        {erro
          ? <span className="text-sm font-medium text-rose-700">{erro}</span>
          : <span className="font-mono text-base font-semibold text-slate-900">{formatar(bdi ?? 0)}%</span>}
      </div>
    </div>
  );
}
