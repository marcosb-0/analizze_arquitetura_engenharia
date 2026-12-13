import React from 'react';
import type { PropsNativas } from './tipos';
import { Titulo, Typography } from './Texto';
import { Dica } from './Dica';

/**
 * Um trecho de página com título — a unidade do layout "seções abertas".
 *
 * ## O que ela substitui, e por quê
 *
 * O app agrupava por MOLDURA: quase tudo que tinha um título tinha também fundo
 * branco, borda e sombra. Numa tela com dez agrupamentos isso são dez retângulos
 * disputando a atenção, cada um com padding próprio comendo largura, e o
 * conteúdo de cada um espremido no que sobra — o "comprime muita coisa" do
 * relato. Pior no aninhado: o painel financeiro tinha card dentro de card dentro
 * de grid, três bordas entre o olho e o número.
 *
 * Aqui o agrupamento é feito por TÍTULO e por ESPAÇO (`SECAO_ESPACO`), que é
 * como um documento faz. Não há fundo, borda nem sombra: o conteúdo assenta
 * direto sobre o cinza do shell e usa a largura inteira da coluna.
 *
 * A régua de quando NÃO usar isto — a moldura continua certa quando ela delimita
 * um alvo, não um assunto: item clicável de lista, cartão de obra ou de tarefa,
 * e o bloco colorido de alerta, onde a cor de fundo é a informação. Para esses,
 * `<Card>`.
 *
 * O divisor é `border-b` sob o cabeçalho, e não uma linha solta acima da seção:
 * assim ele pertence ao título e acompanha a coluna quando duas seções ficam
 * lado a lado num grid.
 */

interface SecaoProps extends PropsNativas<HTMLElement> {
  titulo: React.ReactNode;
  /** Explicação da seção: fica no ícone ao lado do título. */
  descricao?: React.ReactNode;
  /** Para quando a descrição é dado ou estado, que não pode ficar escondido. */
  descricaoVisivel?: boolean;
  /** Botões, filtros ou selo à direita do título — o papel do antigo `CardHeader actions`. */
  acoes?: React.ReactNode;
  /** Ícone à esquerda do título. Decorativo: o texto do título é o nome acessível. */
  icone?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Secao({ titulo, descricao, descricaoVisivel = false, acoes, icone, children, className = '', ...rest }: SecaoProps) {
  return (
    <section className={className} {...rest}>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        {/* `items-start` + `mt-1`: centrado, o ícone caía entre o título e a
            descrição sempre que havia descrição. */}
        <div className="flex items-start gap-2 min-w-0">
          {icone && (
            <span className="text-slate-500 shrink-0 mt-1" aria-hidden="true">
              {icone}
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Titulo papel="cartao" como="h2" className="leading-tight">{titulo}</Titulo>
              {descricao && !descricaoVisivel && <Dica>{descricao}</Dica>}
            </div>
            {descricao && descricaoVisivel && <Typography type="body-sm" color="muted" className="mt-1 leading-relaxed max-w-prose">{descricao}</Typography>}
          </div>
        </div>
        {acoes && <div className="flex items-center gap-2 shrink-0">{acoes}</div>}
      </div>
      {children}
    </section>
  );
}
