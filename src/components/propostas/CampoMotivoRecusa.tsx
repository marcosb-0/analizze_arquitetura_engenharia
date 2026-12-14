import { MOTIVOS_RECUSA, OUTROS } from '../../lib/motivosRecusa';
import { Field, Select, Textarea } from '../ui';

interface Props {
  motivo: string;
  detalhe: string;
  onMotivo: (v: string) => void;
  onDetalhe: (v: string) => void;
  erro?: string;
  disabled?: boolean;
  /** "Sem retorno do cliente" não faz sentido para quem está respondendo. */
  peloCliente?: boolean;
  rotulo?: string;
}

/** A lista de motivos e, em "Outros", a caixa para descrever. */
export default function CampoMotivoRecusa({ motivo, detalhe, onMotivo, onDetalhe, erro, disabled, peloCliente, rotulo = 'Motivo da recusa' }: Props) {
  return (
    <>
      <Field label={rotulo} required erro={motivo === OUTROS ? undefined : erro}>
        {(c) => (
          <Select {...c} value={motivo} disabled={disabled} onChange={(e) => onMotivo(e.target.value)}>
            <option value="">Selecione…</option>
            {MOTIVOS_RECUSA.filter((m) => !peloCliente || m !== 'Sem retorno do cliente').map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
        )}
      </Field>
      {motivo === OUTROS && (
        <Field label="Qual foi o motivo?" required erro={erro}>
          {(c) => <Textarea {...c} rows={3} value={detalhe} disabled={disabled} onChange={(e) => onDetalhe(e.target.value)} />}
        </Field>
      )}
    </>
  );
}
