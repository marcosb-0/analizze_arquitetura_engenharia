import React from 'react';
import { ComboBox, Input as HeroInput, ListBox } from '@heroui/react';
import { CAMPO_BASE, CAMPO_FUNDO, CAMPO_TAMANHO, CONTROLE_ALTURA } from './tokens';
import type { CampoRenderProps } from './Field';

interface Props extends Partial<CampoRenderProps> {
  /** O `Field` rotula por `htmlFor`; o nome acessível da lista vem daqui. */
  rotulo: string;
  opcoes: { id: string; texto: string }[];
  /** '' = nada escolhido. */
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

/** Seletor com busca digitada, para lista que cresce (clientes). O `Select` é para lista curta. */
export function Busca({ rotulo, opcoes, value, onChange, placeholder, disabled, id, ...aria }: Props) {
  return (
    <ComboBox
      aria-label={rotulo}
      aria-describedby={aria['aria-describedby']}
      isInvalid={aria['aria-invalid']}
      isRequired={aria['aria-required']}
      isDisabled={disabled}
      selectedKey={value || null}
      onSelectionChange={(k: React.Key | null) => onChange(k == null ? '' : String(k))}
      menuTrigger="focus"
      allowsEmptyCollection
      className="w-full"
    >
      <ComboBox.InputGroup>
        <HeroInput id={id} placeholder={placeholder} className={`${CAMPO_BASE} ${CAMPO_FUNDO.branco} ${CAMPO_TAMANHO.md} ${CONTROLE_ALTURA.md} w-full pe-7`} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox renderEmptyState={() => <span className="block p-3 text-sm text-slate-500">Nada encontrado.</span>}>
          {opcoes.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.texto}>
              {o.texto}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
