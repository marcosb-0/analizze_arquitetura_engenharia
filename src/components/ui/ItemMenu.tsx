import React from 'react';
import { Button, Tooltip } from '@heroui/react';
import type { LucideIcon } from 'lucide-react';
import { FOCO, MENU_ITEM } from './tokens';

interface ItemMenuProps {
  icone: LucideIcon;
  rotulo: React.ReactNode;
  /** Só com o menu recolhido: o nome acessível e o texto do balão. */
  dica: string;
  recolhido: boolean;
  onClick: () => void;
  ativo?: boolean;
  /** Pendências: número com o menu aberto, ponto com ele recolhido. */
  selo?: number;
  classeIcone?: string;
  /** O que fica à direita do selo, com o menu aberto. */
  fim?: React.ReactNode;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'aria-expanded'?: boolean;
}

/**
 * Uma linha do menu lateral.
 *
 * Recolhida, ela é só ícone, e o `title` nativo não aparece para quem navega
 * pelo teclado. Por isso vira um `Button` do HeroUI com `Tooltip`, que abre no
 * foco e no hover e sai por portal (o `<nav>` cortaria um balão próprio).
 */
export function ItemMenu({
  icone: Icone,
  rotulo,
  dica,
  recolhido,
  onClick,
  ativo = false,
  selo = 0,
  classeIcone = '',
  fim,
  className = '',
  id,
  ...aria
}: ItemMenuProps) {
  const classe = `${MENU_ITEM.base} ${ativo ? MENU_ITEM.ativo : MENU_ITEM.inativo} ${className}`;
  const icone = (
    <Icone size={16} strokeWidth={ativo ? 2.25 : 1.9} className={`shrink-0 ${ativo ? 'text-blue-600' : classeIcone}`} />
  );
  const atual = ativo ? ('page' as const) : undefined;
  const unidade = selo === 1 ? 'pendência' : 'pendências';

  if (recolhido) {
    return (
      <Tooltip delay={0} closeDelay={0}>
        <Button
          id={id}
          variant="ghost"
          onPress={onClick}
          aria-current={atual}
          aria-expanded={aria['aria-expanded']}
          aria-label={selo > 0 ? `${dica}, ${selo} ${unidade}` : dica}
          className={`${classe} justify-center px-0`}
        >
          {icone}
          {selo > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 size-2 rounded-full bg-blue-500" />}
        </Button>
        <Tooltip.Content placement="right">{dica}</Tooltip.Content>
      </Tooltip>
    );
  }

  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      aria-current={atual}
      {...aria}
      className={`${classe} ${MENU_ITEM.padding} justify-between cursor-pointer ${FOCO}`}
    >
      <span className="flex min-w-0 items-center gap-3">
        {icone}
        <span className="truncate">{rotulo}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {selo > 0 && (
          <>
            <span className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded-full ${ativo ? 'bg-superficie text-blue-700' : 'bg-slate-200 text-slate-800'}`}>{selo}</span>
            {/* Sem isto o leitor de tela diz só "Propostas 2". */}
            <span className="sr-only">{unidade}</span>
          </>
        )}
        {fim}
      </span>
    </button>
  );
}
