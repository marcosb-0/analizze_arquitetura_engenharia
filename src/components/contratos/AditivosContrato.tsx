import { FilePlus2 } from 'lucide-react';
import { Proposta } from '../../types';
import { formatBRL } from '../../lib/preco';
import { StatusBadge } from '../../constants/status';
import { Button, Secao, Typography } from '../ui';

interface Props {
  /** Os orçamentos de aditivo da obra deste contrato. */
  aditivos: Proposta[];
  temObra: boolean;
  onNovo: () => void;
  onAbrir: (propostaId: string) => void;
}

export default function AditivosContrato({ aditivos, temObra, onNovo, onAbrir }: Props) {
  return (
    <Secao
      icone={<FilePlus2 size={14} />}
      titulo={`Aditivos (${aditivos.length})`}
      descricao="Cada aditivo é um orçamento que complementa este contrato."
      acoes={<Button tamanho="sm" disabled={!temObra} onClick={onNovo}>Fazer aditivo</Button>}
    >
      {!temObra ? (
        <Typography type="body-sm" color="muted">O aditivo soma itens na obra: gere a obra deste contrato primeiro.</Typography>
      ) : aditivos.length === 0 ? (
        <Typography type="body-sm" color="muted">Nenhum aditivo neste contrato.</Typography>
      ) : (
        <ul className="divide-y divide-slate-200">
          {aditivos.map((a) => (
            <li key={a.id} className="py-2 flex items-center justify-between gap-3">
              <Button variante="fantasma" tamanho="sm" onClick={() => onAbrir(a.id)}>{a.numero} · {a.descricao}</Button>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-mono font-semibold">{formatBRL(a.valorCalculado)}</span>
                <StatusBadge type="proposta" status={a.status} size="sm" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Secao>
  );
}
