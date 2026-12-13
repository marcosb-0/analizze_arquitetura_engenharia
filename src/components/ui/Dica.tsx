import React, { useState } from 'react';
import { Info } from 'lucide-react';
import { Tooltip } from '@heroui/react';
import { ALVO, FOCO } from './tokens';

/**
 * Texto de ajuda atrás de um ícone (no desenho do c-tooltip-5 do ReUI). É para
 * explicação que se lê uma vez; estado, aviso e dado continuam à vista.
 *
 * Abre no hover, no foco e no toque: o tooltip do React Aria sozinho ignora o
 * toque, e no celular a explicação ficaria inalcançável.
 */
export function Dica({ children }: { children: React.ReactNode }) {
  const [aberta, setAberta] = useState(false);
  return (
    <Tooltip isOpen={aberta} onOpenChange={setAberta} delay={200} shouldCloseOnPress={false}>
      <Tooltip.Trigger
        aria-label="Mais informações"
        onClick={() => setAberta(true)}
        className={`inline-flex shrink-0 cursor-help items-center justify-center rounded-full text-slate-500 hover:text-slate-800 ${ALVO.sm} ${FOCO}`}
      >
        <Info size={16} aria-hidden="true" />
      </Tooltip.Trigger>
      <Tooltip.Content showArrow className="max-w-xs p-3 text-left text-xs leading-relaxed">
        <Tooltip.Arrow />
        {children}
      </Tooltip.Content>
    </Tooltip>
  );
}
