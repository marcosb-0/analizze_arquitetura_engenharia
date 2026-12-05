import { History } from 'lucide-react';
import { RevisaoProposta } from '../../types';
import { formatarDataBR } from '../../lib/data';
import { formatBRL } from '../../lib/preco';
import { Button, Card, Chip, Secao, Typography } from '../ui';
import ComparadorRevisoes from './ComparadorRevisoes';

interface Props {
  revisoes: RevisaoProposta[];
  /** Convertida, aprovada ou rejeitada: o histórico não recebe mais versões. */
  bloqueado: boolean;
  /** O orçamento da proposta ainda está sendo buscado. */
  carregando: boolean;
  onNovaRevisao: () => void;
}

export default function PainelRevisoes({
  revisoes,
  bloqueado,
  carregando,
  onNovaRevisao,
}: Props) {
  return (
    <Secao
      className="text-left"
      icone={<History size={16} />}
      titulo={`Histórico de revisões (${revisoes.length})`}
      acoes={<>
        {/* Uma revisão congela o orçamento vigente — o mesmo motivo que trava os
            itens vale aqui. E enquanto o orçamento não chegou, o diálogo
            ofereceria o caminho de valor digitado por engano. */}
        {!bloqueado && !carregando ? (
          <Button
            id="add-revision-btn"
            variante="secundario"
            tamanho="sm"
            onClick={onNovaRevisao}
            title="Congela o orçamento e os valores atuais como uma nova versão do histórico"
          >
            + Nova revisão
          </Button>
        ) : bloqueado ? (
          // O botão simplesmente sumia. Sem rastro, não dá para saber se a
          // função não existe ou se está indisponível agora.
          <Chip tom="neutro">Histórico encerrado</Chip>
        ) : null}
      </>}
    >

      <div className="space-y-4">
      {revisoes.length >= 2 && <ComparadorRevisoes revisoes={revisoes} />}

      {revisoes.length === 0 ? (
        <Typography type="body-sm" color="muted">
          Esta proposta de obra ainda está em sua versão de partida original.
        </Typography>
      ) : (
        <div className="space-y-3 relative before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-100">
          {revisoes.map((rev) => (
            <div key={rev.versao} className="flex gap-3 relative">
              <div className="w-6 h-6 rounded-full bg-slate-100 border-2 border-superficie flex items-center justify-center font-semibold text-sm text-slate-500 shrink-0 z-10 shadow-cartao">
                v{rev.versao}
              </div>
              <Card className="flex-1 space-y-1">
                <div className="flex justify-between items-center gap-3">
                  <Typography type="body-xs" color="muted">Revisado em {formatarDataBR(rev.data)}</Typography>
                  <Typography type="body-sm" weight="semibold" className="font-mono">{formatBRL(rev.valor)}</Typography>
                </div>
                <Typography type="body-sm" color="muted" className="leading-relaxed">{rev.alteracoes}</Typography>
              </Card>
            </div>
          ))}
        </div>
      )}
      </div>
    </Secao>
  );
}
