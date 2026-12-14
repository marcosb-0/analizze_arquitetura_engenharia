import React from 'react';
import { Button as HeroButton } from '@heroui/react';
import Spinner from '../Spinner';
import { ALVO, ALVO_PERIGO_SEPARADO, CONTROLE_ALTURA, FOCO, FOCO_PERIGO } from './tokens';

/**
 * Botão único da aplicação.
 *
 * O mesmo botão primário existia em ~30 grafias diferentes — `rounded` vs
 * `rounded-lg`, `font-bold` vs `font-extrabold`, `px-3 py-1.5` vs `px-4 py-2`,
 * metade com `active:scale-95` e metade sem. Nenhuma delas tinha estilo de foco.
 *
 * ## Por que existe `acao`, e por que só ela (§7, item 32)
 *
 * O botão SEM fundo parado era o bloco que sobrava da migração de 04/ago/2026:
 * 107 `<button>` crus, com **12 tons de hover diferentes** contra os 2 que os
 * primitivos ofereciam. Migrar antes de escolher os tons seria inventar API por
 * sítio — foi por isso que o item ficou aberto, e não por falta de trabalho
 * mecânico.
 *
 * Contados, os 12 tons são **três papéis**:
 *
 * | Papel | Onde já estava | Usos |
 * |---|---|---|
 * | neutro — fechar, alternar, baixar | `fantasma` / `IconButton tom="neutro"` | 60 |
 * | destrutivo — excluir, remover, cancelar | `IconButton tom="perigo"` | 42 |
 * | **ação — editar, abrir, ver detalhe, vincular** | **não existia** | **51** |
 *
 * Só `acao` foi acrescentada. É o azul do primário sem o fundo cheio: a ação
 * principal de uma linha de tabela ou de um cartão, onde quinze botões azuis
 * sólidos empilhados seriam ruído.
 *
 * **O que ficou de fora, de propósito**: emerald (6), amber (3) e indigo (4).
 * Esses não são papel de botão — são a cor de um ESTADO (aprovado, a vencer,
 * em revisão) vazando para o controle que age sobre ele. Um `tom` por cor de
 * status são três variantes para 13 sítios, e devolve ao primitivo a explosão
 * de paleta que ele existe para conter. Seguem `<button>` cru, e é a resposta
 * certa: nem todo botão precisa ser primitivo.
 */

type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo';
type TamanhoBotao = 'sm' | 'md';

/**
 * `suave` entrou em 14/ago/2026 com o redesenho a partir do mockup
 * "Analizze - App": é o azul da ação com o HALO já aceso em repouso, e não só
 * no hover como em `acao`.
 *
 * O papel é o do "abrir" que se repete numa grade de cartões — no mockup, um
 * por cartão de obra. `primario` ali seria uma parede de azul sólido (a tela
 * inteira virando ação principal), e `acao` some no repouso, o que num cartão
 * cheio de texto deixa o único caminho para dentro sem nenhuma marca. `suave`
 * fica no meio: presente sem gritar.
 */
const VARIANTES: Record<Variante, 'primary' | 'outline' | 'ghost' | 'danger'> = {
  primario: 'primary',
  secundario: 'outline',
  fantasma: 'ghost',
  perigo: 'danger',
};

/**
 * Só o eixo horizontal, a fonte e o `gap`. A altura vem de `CONTROLE_ALTURA`,
 * porque com o padding vertical decidindo ela a borda do `secundario` empurrava
 * o botão 2 px acima do `primario` ao lado — ver o cabeçalho do token.
 */
const TAMANHOS: Record<TamanhoBotao, string> = {
  sm: 'px-3 text-xs gap-1',
  md: 'px-4 text-sm gap-1.5',
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  tamanho?: TamanhoBotao;
  /** Mostra spinner e bloqueia o clique. Mantém o rótulo: o botão não muda de largura no meio da ação. */
  carregando?: boolean;
  /** Ocupa toda a largura do contêiner (botão de rodapé de formulário). */
  bloco?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  children?: React.ReactNode;
  /** Escapatória para posicionamento — margens, `shrink-0`, `ml-auto`. Não use para recolorir. */
  className?: string;
}

export function Button({
  variante = 'primario',
  tamanho = 'md',
  carregando = false,
  bloco = false,
  disabled = false,
  type = 'button',
  children,
  className = '',
  title,
  ...rest
}: ButtonProps) {
  return (
    <HeroButton
      // O React Aria filtra `title` das props; aplicado no nó para não perder a dica.
      ref={(el: HTMLButtonElement | null) => {
        if (el) el.title = title ?? '';
      }}
      // Sem `type` explícito o browser assume `submit`: vários botões de
      // "cancelar" dentro de <form> enviavam o formulário ao serem clicados.
      type={type}
      variant={VARIANTES[variante]}
      isDisabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={`rounded-xl font-semibold whitespace-nowrap ${TAMANHOS[tamanho]} ${CONTROLE_ALTURA[tamanho]} ${bloco ? 'w-full' : ''} ${className}`}
      {...(rest as object)}
    >
      {carregando && <Spinner size={tamanho === 'sm' ? 12 : 14} />}
      {children}
    </HeroButton>
  );
}

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Obrigatório: um botão só de ícone não tem texto acessível nenhum sem isto. */
  rotulo: string;
  /**
   * Tooltip, quando ela precisa dizer MAIS que o nome acessível. Sem isto os dois
   * seriam sempre iguais, e a migração do item 32 achou uma dúzia de sítios em
   * que não são: `title={bloqueado ? motivoBloqueio : 'Editar cliente, escopo,
   * valor, BDI…'}` explica POR QUE o botão está desabilitado, que é justamente o
   * que o rótulo curto não pode dizer. Herdar `title` do `rotulo` teria apagado
   * essa explicação em silêncio.
   *
   * O nome acessível continua sendo `rotulo`: leitor de tela lê `aria-label`, que
   * vence `title`. A dica é reforço visual, nunca a única fonte da informação.
   */
  dica?: string;
  children: React.ReactNode;
  tom?: 'neutro' | 'acao' | 'perigo';
  tamanho?: TamanhoBotao;
  /**
   * `circulo` é o botão que flutua sobre uma borda (a alça de recolher o menu).
   *
   * Existe como prop porque `rounded-full` na `className` NÃO vence o
   * `rounded-lg` da base — é a mesma disputa de utilitários que `CAMPO_LARGURA`
   * documenta para a largura de campo, e o sítio da alça do menu provava: o JSX
   * dizia `rounded-full w-6 h-6` e a tela mostrava um quadrado arredondado de
   * 8 px de raio.
   */
  forma?: 'quadrada' | 'circulo';
  carregando?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
}

/** A alça sobre a borda: 24 px à vista (o HeroUI força 36) e 44 de toque pelo `after`. */
const ALCA = "rounded-full !size-6 !min-h-6 !min-w-6 !p-0 after:absolute after:-inset-2.5 after:content-['']";

/** Os mesmos três papéis do `Variante`, no botão que não tem texto. */
const TONS_ICONE = {
  neutro: `text-slate-500 hover:text-slate-800 hover:bg-slate-100 ${FOCO}`,
  acao: `text-slate-500 hover:text-blue-600 hover:bg-blue-50 ${FOCO}`,
  perigo: `text-slate-500 hover:text-rose-700 hover:bg-rose-50 ${FOCO_PERIGO}`,
};

/**
 * Botão só de ícone (lixeira, lápis, ✕). Exige rótulo acessível por contrato.
 *
 * Carrega a área mínima de clique (`ALVO`) porque o `padding` sozinho não a
 * garante: `p-1` com um ícone de 13 px dá 21×21, e era assim que 44 dos alvos
 * pequenos do app apareciam — todos vindos daqui, todos consertáveis num lugar
 * só. Ver o cabeçalho de `ALVO` em `tokens.ts` para os números medidos.
 */
export function IconButton({
  rotulo,
  dica,
  tom = 'neutro',
  tamanho = 'md',
  forma = 'quadrada',
  disabled = false,
  carregando = false,
  children,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <HeroButton
      type={type}
      isIconOnly
      variant="ghost"
      aria-label={rotulo}
      // O React Aria filtra `title`; aplicado no nó para a dica não se perder.
      ref={(el: HTMLButtonElement | null) => {
        if (el) el.title = dica ?? rotulo;
      }}
      isDisabled={disabled || carregando}
      className={`transition shrink-0 disabled:opacity-40
        ${forma === 'circulo' ? ALCA : 'rounded-xl'}
        ${TONS_ICONE[tom]} ${ALVO[tamanho]} ${tom === 'perigo' ? ALVO_PERIGO_SEPARADO : ''}
        ${tamanho === 'sm' ? 'p-1' : 'p-1.5'} ${className}`}
      {...(rest as object)}
    >
      {carregando ? <Spinner size={tamanho === 'sm' ? 12 : 14} /> : children}
    </HeroButton>
  );
}

/**
 * Área clicável de conteúdo livre: linha de lista, cabeçalho ordenável, legenda.
 * O HeroUI dá foco, teclado e toque; espaçamento, raio, peso e quebra de linha são de quem chama
 * (repetir aqui `font-*` ou `whitespace-*` venceria o de quem chama pela ordem do CSS).
 */
export function BotaoLivre({ className = '', children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <HeroButton
      type="button"
      variant="ghost"
      className={`h-auto md:h-auto min-w-0 pointer-coarse:min-h-11 ${className}`}
      {...(rest as object)}
    >
      {children}
    </HeroButton>
  );
}
