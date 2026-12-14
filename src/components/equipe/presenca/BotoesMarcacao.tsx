import { Check, Clock, LogOut, X, type LucideIcon } from 'lucide-react';
import { Button } from '../../ui';

/**
 * Os quatro botões da chamada: o `Button` do app, cheio quando anotado.
 * "Atrasou" e "Saiu cedo" se somam, por isso `aria-pressed` e não escolha única.
 */
export type AcaoChamada = 'veio' | 'atrasou' | 'saiu' | 'faltou';

const ACOES: Record<AcaoChamada, { rotulo: string; icone: LucideIcon }> = {
  veio: { rotulo: 'Veio', icone: Check },
  atrasou: { rotulo: 'Atrasou', icone: Clock },
  saiu: { rotulo: 'Saiu cedo', icone: LogOut },
  faltou: { rotulo: 'Faltou', icone: X },
};

interface Props {
  /** O nome da pessoa, para o leitor de tela dizer "Veio — João". */
  nome: string;
  ativas: ReadonlySet<AcaoChamada>;
  onEscolher: (acao: AcaoChamada) => void;
  desabilitado?: boolean;
}

export default function BotoesMarcacao({ nome, ativas, onEscolher, desabilitado = false }: Props) {
  return (
    <div className="flex flex-wrap gap-2">
      {(Object.keys(ACOES) as AcaoChamada[]).map((acao) => {
        const { rotulo, icone: Icone } = ACOES[acao];
        const ligada = ativas.has(acao);
        return (
          <Button
            key={acao}
            variante={ligada ? (acao === 'faltou' ? 'perigo' : 'primario') : 'secundario'}
            disabled={desabilitado}
            aria-pressed={ligada}
            aria-label={`${rotulo} — ${nome}`}
            onClick={() => onEscolher(acao)}
          >
            <Icone size={14} aria-hidden="true" />
            {rotulo}
          </Button>
        );
      })}
    </div>
  );
}
