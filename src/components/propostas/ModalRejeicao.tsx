import React, { useState } from 'react';
import { Proposta } from '../../types';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Button, Modal, Typography } from '../ui';
import CampoMotivoRecusa from './CampoMotivoRecusa';
import { textoDaRecusa } from '../../lib/motivosRecusa';
import { useValidacao } from '../../hooks/useValidacao';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  proposta: Proposta;
  onRejeitar: (id: string, motivo: string) => Promise<boolean>;
  /** A mesma pergunta para a desistência, que é definitiva. */
  cancelar?: boolean;
}

/**
 * Recusa sem motivo registrado é a informação mais cara do ciclo indo embora —
 * preço, prazo, escopo ou concorrente. Por isso a recusa não passa pelo
 * seletor de status direto.
 */
export default function ModalRejeicao({ aberto, onFechar, ...resto }: Props) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal
      id="rejeicao-modal"
      open={aberto}
      onClose={onFechar}
      title={resto.cancelar ? 'Cancelar proposta' : 'Registrar recusa'}
      size="sm"
      bloqueado={salvando}
    >
      <Formulario {...resto} salvando={salvando} setSalvando={setSalvando} onFechar={onFechar} />
    </Modal>
  );
}

function Formulario({
  proposta,
  onRejeitar,
  onFechar,
  cancelar,
  salvando,
  setSalvando,
}: Omit<Props, 'aberto'> & {
  salvando: boolean;
  setSalvando: (v: boolean) => void;
}) {
  const { toast } = useFeedback();
  const { erros, validar, limparErro, areaRef } = useValidacao<'motivo'>();
  const [motivo, setMotivo] = useState('');
  const [detalhe, setDetalhe] = useState('');

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    const texto = textoDaRecusa(motivo, detalhe);
    if (!validar([{ campo: 'motivo', invalido: !texto, erro: motivo ? 'Descreva o motivo.' : 'Selecione o motivo.' }])) return;
    setSalvando(true);
    const ok = await onRejeitar(proposta.id, texto);
    setSalvando(false);
    if (!ok) return;
    onFechar();
    toast.success(cancelar ? 'Proposta cancelada.' : 'Proposta marcada como rejeitada.', 'O motivo ficou registrado no histórico.');
  };

  return (
    <form ref={areaRef as React.RefObject<HTMLFormElement>} onSubmit={submeter} className="p-4 space-y-4 text-left">
      <Typography type="body-sm" color="muted" className="leading-relaxed">
        A proposta <strong className="font-mono text-slate-900">{proposta.numero}</strong> será
        {cancelar
          ? ' cancelada, junto com o contrato dela, se houver. Fica no histórico, mas não volta nem pode ser excluída: para retomar, duplique.'
          : ' marcada como rejeitada. O orçamento fica preservado como histórico.'}
      </Typography>
      <CampoMotivoRecusa
        rotulo={cancelar ? 'Motivo do cancelamento' : undefined}
        motivo={motivo}
        detalhe={detalhe}
        erro={erros.motivo}
        disabled={salvando}
        onMotivo={(v) => { setMotivo(v); limparErro('motivo'); }}
        onDetalhe={(v) => { setDetalhe(v); limparErro('motivo'); }}
      />
      <div className="pt-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
        <Button variante="fantasma" disabled={salvando} onClick={onFechar}>
          {cancelar ? 'Voltar' : 'Cancelar'}
        </Button>
        <Button
          type="submit"
          disabled={salvando} variante="perigo"
        >
          {salvando ? (
            <>
              <Spinner size={14} />
              <span>Registrando...</span>
            </>
          ) : (
            <span>{cancelar ? 'Cancelar proposta' : 'Marcar como rejeitada'}</span>
          )}
        </Button>
      </div>
    </form>
  );
}
