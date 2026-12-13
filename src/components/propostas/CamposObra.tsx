import { Cliente, TIPOS_OBRA, TipoObra } from '../../types';
import { Button, Field, Input, Select } from '../ui';

export interface DadosObra {
  tipoObra: TipoObra | '';
  enderecoObra: string;
  /** Texto cru do campo. */
  areaM2: string;
}

/** `null` = área preenchida e inválida. */
export const lerArea = (texto: string): number | null | undefined => {
  if (!texto.trim()) return undefined;
  const n = Number(texto.replace(',', '.'));
  return n > 0 ? n : null;
};

/** Tipo e local da obra: o que se sabe na abertura da proposta. */
export default function CamposObra({ valor, onChange, cliente, erroArea, disabled }: {
  valor: DadosObra;
  onChange: (patch: Partial<DadosObra>) => void;
  cliente?: Cliente;
  erroArea?: string;
  disabled: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
        <Field label="Tipo de obra">
          {(c) => (
            <Select {...c} disabled={disabled} value={valor.tipoObra} onChange={(e) => onChange({ tipoObra: e.target.value as TipoObra | '' })}>
              <option value="">Não definido</option>
              {TIPOS_OBRA.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Área (m²)" erro={erroArea}>
          {(c) => <Input {...c} inputMode="decimal" largura="quantidade" mono disabled={disabled} value={valor.areaM2} onChange={(e) => onChange({ areaM2: e.target.value })} />}
        </Field>
      </div>
      <div>
        <Field label="Endereço da obra">
          {(c) => <Input {...c} disabled={disabled} placeholder="Rua, número, bairro, cidade" value={valor.enderecoObra} onChange={(e) => onChange({ enderecoObra: e.target.value })} />}
        </Field>
        {cliente?.endereco && cliente.endereco !== valor.enderecoObra && (
          <Button variante="fantasma" tamanho="sm" className="mt-1" disabled={disabled} onClick={() => onChange({ enderecoObra: cliente.endereco })}>
            Usar o endereço do cliente
          </Button>
        )}
      </div>
    </>
  );
}
