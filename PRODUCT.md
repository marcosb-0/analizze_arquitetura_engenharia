# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A equipe de uma única construtora — a do dono do projeto. O sistema é interno,
single-tenant de propósito, e os usuários são os quatro papéis já existentes no
banco (`admin`, `gestao`, `financeiro`, `campo`):

- **admin/gestão**: dono e gestores; conduzem proposta → contrato → obra,
  orçamento, cronograma e aprovação de medição, no escritório, em desktop.
- **financeiro**: lançamentos, contas e conciliação com as medições; lança a
  despesa das compras recebidas; enxerga a visão de margem, não edita orçamento.
- **campo**: encarregados/apontadores; usam a **view reduzida de campo** para
  medição e avanço físico, chamada diária, diário de obra (RDO) e recebimento
  de compras (sem ver preço) — hoje pela web, no futuro por um app React
  Native/Expo dedicado à medição em campo (decidido, ainda não existe).

Clientes não têm login: recebem proposta e aditivo por link público (slug
próprio, não o id interno) e aceitam por ele.

## Product Purpose

Gestão completa de obras da construtora: propostas, clientes, fornecedores,
contratos e aditivos, obras, orçamento, cronograma (EAP/Gantt), medições,
compras, diário de obra, financeiro, equipe (chamada, férias, holerite),
tarefas, documentos e catálogo de insumos. Sucesso é operar a construtora
inteira no sistema — da proposta aceita à margem real da obra fechada — sem
planilha paralela e sem redigitação entre escritório e campo.

O painel de Indicadores abre pelo que precisa de ação (fila "Precisa de você"),
seguido de poucos indicadores e do resumo da empresa hoje: comercial e, para
administradores, resultado por competência e caixa e atividade recente com acesso
à origem. Gráficos e tabelas ficam nas abas Obras, Financeiro, Medições,
Produtividade e Prazos, e cada papel vê só o que a matriz de acesso permite.
Compromisso, despesa lançada e desembolso são estágios distintos e não devem ser
somados como se fossem o mesmo custo.

## Positioning

O fluxo completo é a base; dois diferenciais o sustentam (confirmado pelo
usuário em 13/ago/2026):

1. **Custo vivo**: o catálogo é um banco de custos histórico real — composições
   montadas no app + cotações próprias + custo-hora da folha — e cada
   obra tem margem real (`custo_origem` + `v_margem_obra`), não margem de
   planilha.
2. **Campo conectado**: a medição em campo, por item (fechado, aberto ou
   global), alimenta avanço físico e financeiro por medição sem retrabalho,
   com aprovação por papel.

Sistemas de mercado (Sienge, Obra Prima) não entregam esses três juntos no
tamanho e no custo de uma construtora só.

## Operating Context

- Escritório em desktop; campo em tela pequena (view reduzida própria).
- O fluxo guiado é o eixo do produto: proposta → aceite → contrato → obra →
  medição → financeiro, com "próximos passos" por fase. O cronograma já nasce
  na proposta. Aditivo de valor e prazo é orçado como proposta ligada à obra e,
  aceito pelo link, aplica as mudanças. Compra segue pedido (com mapa de
  concorrência) → recebimento → lançamento. Contrato avulso foi
  removido de propósito; contrato só nasce de proposta aceita.
- **O insumo do catálogo é o único dono do preço.** Fornecedor se vincula ao
  insumo (cotar já vincula); a cotação é insert-only — cada preço novo é uma
  cotação nova e a anterior vira histórico daquele fornecedor, mostrado na
  ficha dele (aba Fornecedores › Insumos e preços), não no mapa do insumo. O
  mapa do insumo e a sub-aba "Comparar preços" (insumos × fornecedores) usam só
  a cotação atual; vencida e desativada não concorrem a menor preço.
- Todo o domínio, a UI e o banco falam português brasileiro (nomes de tabela,
  código e copy). Terminologia fixa: obra/projeto, etapa, medição, insumo,
  composição, EAP, BDI, `valor_orcado` é preço de **venda**.
- A SINAPI não vive no app: a composição é montada aqui e a tabela é
  consultada fora (removida do banco e do frontend em 19/set/2026).

## Capabilities and Constraints

- SPA Vite + React 19 + Tailwind 4, Supabase (Postgres/Auth/Storage/RLS).
  Sem react-router (URL = aba+obra por caminho); sem Sentry (telemetria
  própria com limpeza de PII). `database.types.ts` é escrito à mão.
- Matriz de acesso por papel imposta por RLS + guards plpgsql; regras de
  negócio críticas vivem no banco (triggers, views agregadas, funções) e o
  cliente replica cálculo apenas onde testado contra o Postgres.
- A visão da empresa em Indicadores é uma leitura administrativa dos registros existentes.
  Seu painel de fatos recentes não é um livro de eventos imutável; uma trilha
  histórica transversal exigirá persistência própria no banco.
- Descrição de insumo segue um padrão único de escrita (primeira letra
  maiúscula, siglas e algarismos romanos preservados; texto todo em maiúsculas
  vira frase) aplicado na gravação, e o cadastro avisa nomes parecidos
  (por palavras, não só por trecho) antes de criar um insumo repetido.
- Portão de qualidade: `npm run verify` (strict + ESLint + testes + CI),
  incluindo `estilo.test.ts` (contraste, escala, a11y e tokens).
- Cadastro novo nasce inativo com fila de aprovação (desenho do 4b ainda é
  decisão de produto em aberto).
- **Decidido e não construído**: app mobile Expo/RN para medição em campo.
- **Em aberto de propósito**: multi-tenant (item 42) — irrelevante enquanto o
  produto for interno; validação ponta a ponta logada por papel (item 41).

## Brand Commitments

O nome **Analizze** é vinculante. A cor da marca **não está fechada**
(confirmado pelo usuário em 13/dez/2026): a interface usa hoje o azul do HeroUI
e a marca provisória (`ui/Marca.tsx`, `public/favicon.svg`) usa outro; a logo
definitiva existe mas ainda não está no repositório. O sistema visual vigente é
o do DESIGN.md. O usuário pediu explicitamente menos informação por tela.
Tom de voz: português brasileiro direto, sem juridiquês.

## Evidence on Hand

- Os dados atuais do Supabase de produção (catálogo, obras, medições) são **de
  teste** (confirmado em 13/dez/2026): não usar como evidência de uso real.
- Projeto Supabase separado `medicao_obras` com dados reais, ainda não
  reconciliado — não fabricar integração com ele.
- Diagnósticos escritos: `docs/auditoria-completa.md` (16 seções, nota
  5,9 → 6,9) e `docs/auditoria-360.md`; análises por aba em `docs/`.
- Sem depoimentos, casos de cliente ou métricas de mercado — não inventar
  (produto interno, não há "clientes" a citar).

## Product Principles

1. **O banco é a verdade**: cálculo que custa dinheiro (preço, medição,
   margem) mora no Postgres; o cliente só replica com teste que compara.
2. **Papel define o que existe**: cada tela e cada escrita respeitam a matriz
   de acesso; ausência de policy é bug silencioso, não permissão.
3. **Fluxo guiado, não módulos soltos**: cada fase aponta o próximo passo;
   funcionalidades entram onde o fluxo proposta→obra→margem as exige.
4. **Custo é histórico, não chute**: preço novo vira dado do catálogo;
   nenhuma tela apresenta custo sem origem rastreável (`custo_origem`).
5. **Campo digita uma vez**: o que o campo registra vira avanço físico e
   financeiro sem redigitação no escritório.

## Accessibility & Inclusion

Sem requisito normativo externo declarado, mas o projeto impõe seu próprio
piso via `estilo.test.ts` (contraste, escala tipográfica, a11y e tokens,
varridos nos `.tsx`) e `useValidacao`/
`Field` com `aria-required` (nunca `required` nativo). Trabalho futuro de UI
não pode rebaixar esse piso.
