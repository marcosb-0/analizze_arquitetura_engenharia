import { useState } from 'react';
import { AlertCircle, FileText } from 'lucide-react';
import { Proposta } from '../../types';
import { formatarDataBR } from '../../lib/data';
import { formatBRL } from '../../lib/preco';
import { situacaoValidade } from '../../lib/validadeProposta';
import { useFeedback } from '../FeedbackContext';
import { Aviso, Button, Modal, Typography } from '../ui';

interface Props {
  /** A proposta recém-marcada como aprovada, ou `null` com o diálogo fechado. */
  proposta: Proposta | null;
  onFechar: () => void;
  onAprovar: (id: string, status: Proposta['status']) => Promise<boolean>;
  /** Gera o contrato da proposta já aprovada — o passo seguinte do comercial. */
  onGerarContrato: (proposta: Proposta) => void;
}

export default function ModalAprovacao({ proposta, onFechar, onAprovar, onGerarContrato }: Props) {
  const { toast } = useFeedback();

  const [enviando, setEnviando] = useState(false);
  // Dois cliques seguidos gerariam dois contratos.
  const aprovar = async (id: string) => {
    setEnviando(true);
    try {
      return await onAprovar(id, 'Aprovada');
    } finally {
      setEnviando(false);
    }
  };

  const apenasAprovar = async () => {
    if (!proposta) return;
    const ok = await aprovar(proposta.id);
    onFechar();
    if (ok) toast.success('Proposta aprovada com sucesso.');
  };

  const aprovarEGerarContrato = async () => {
    if (!proposta) return;
    // A aprovação é gravada ANTES: o contrato só nasce de proposta aprovada no servidor.
    const ok = await aprovar(proposta.id);
    if (!ok) return;
    onFechar();
    onGerarContrato({ ...proposta, status: 'Aprovada' as const });
  };

  return (
    <Modal
      id="proposal-conversion-modal"
      open={!!proposta}
      onClose={onFechar}
      title="Proposta aprovada"
      size="md"
    >
      {proposta && (
        <>
          <div className="p-4 space-y-3 text-left">
            <Typography type="body-sm" color="muted" className="leading-relaxed">
              A proposta{' '}
              <strong className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded-lg">
                {proposta.numero}
              </strong>{' '}
              será marcada como <strong>Aprovada</strong>.
            </Typography>
            <Typography type="body-sm" className="tabular-nums">
              Valor <strong>{formatBRL(proposta.valorEstimado)}</strong>
              {' · '}
              {proposta.dataValidade ? `Validade ${formatarDataBR(proposta.dataValidade)}` : 'Sem data de validade'}
            </Typography>
            {situacaoValidade(proposta) === 'vencida' && (
              <Aviso tom="negativo" icone={<AlertCircle size={14} />}>
                Fora da validade. Confirme com o cliente que este valor ainda vale antes de aprovar.
              </Aviso>
            )}
            <Aviso tom="informativo" icone={<FileText size={14} />}>
              <span className="block font-semibold">Gerar o contrato agora?</span>
              <Typography type="body-xs" className="leading-normal">
                As cláusulas nascem do descritivo negociado na proposta. A obra é planejada depois
                que o contrato for assinado.
              </Typography>
            </Aviso>
          </div>

          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row gap-2 justify-end">
            <Button
              id="btn-close-proposal-conv"
              type="button"
              onClick={onFechar} variante="secundario"
            >
              Cancelar
            </Button>
            <Button id="btn-approve-only" variante="secundario" carregando={enviando} onClick={apenasAprovar}>
              Apenas Aprovar
            </Button>
            <Button
              id="btn-convert-fully"
              type="button"
              carregando={enviando}
              onClick={aprovarEGerarContrato}
            >
              Aprovar e gerar contrato
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
