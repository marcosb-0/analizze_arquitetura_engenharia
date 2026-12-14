---
target: sidebar
total_score: 20
max_score: 36
na_heuristics: 10
p0_count: 0
p1_count: 3
timestamp: 2026-12-14T16-27-13Z
slug: src-components-sidebar-tsx
---
Método: duas avaliações (A: revisão de design · B: detector + medição)

# Crítica: menu lateral

## Saúde do design: 20/36 (56%, Aceitável)
| # | Heurística | Nota | Principal problema |
|---|---|---|---|
| 1 | Visibilidade do estado | 3 | Selos somem com o menu recolhido |
| 2 | Linguagem do mundo real | 3 | "Gestão financeira" no menu x "Financeiro" no caminho |
| 3 | Controle e liberdade | 2 | Clicar em item da empresa fecha a obra aberta |
| 4 | Consistência | 2 | "Equipe" e "Documentos" duplicados; dois estilos de selo e de item ativo |
| 5 | Prevenção de erro | 2 | "Sair" com um toque, sem confirmação |
| 6 | Reconhecer em vez de lembrar | 2 | Recolhido é só ícone, com dica nativa |
| 7 | Eficiência | 2 | Busca do menu ignora Enter e as seções da obra |
| 8 | Minimalismo | 2 | Segunda busca; até 21 linhas |
| 9 | Recuperação de erro | 2 | "Nenhuma área encontrada" aparece sendo falso |
| 10 | Ajuda | n/a | É navegação |

## É específico do produto?
Em parte. Próprios: obra aberta em segundo nível, filtro por papel, selo só de pendência. O resto é barra lateral genérica de SaaS. O nível da obra foi empilhado sobre o menu da empresa em vez de ganhar contexto próprio.
Detector (CLI): 0 achados. Detector na página: 11, nenhum defeito real do menu (só a sombra do botão de recolher; o resto é falso positivo ou de outra área). Não há overlay aberto para ver.

## O que funciona
- A ordem segue o fluxo (comercial → obra → operação) e some o que o papel não vê.
- Selo só conta o que espera alguém.
- Teclado básico: linhas de 40 px, foco visível, aria-current; todo texto passa AA nos dois temas.

## Problemas prioritários
**[P1] A busca do menu contradiz a tela.** Com obra aberta, "orçamento" mostra "Nenhuma área encontrada" com Orçamento visível logo abaixo (só MENU é filtrado, secoesDaObra nunca; Sidebar.tsx:96-117). Enter não faz nada, e já existe o Ctrl K no topo. Correção: remover a busca do menu (se quiser, o Ctrl K acha áreas e seções). → /impeccable distill

**[P1] Menu recolhido está quebrado.** Avatar 8 px fora da tela à esquerda e "Sair" 8 px além do trilho de 64 px; a calha da barra de rolagem deixa itens com 33 px; o botão de recolher (36 px, o código supõe 24) cobre parte da logo; selos somem; nome só em dica nativa, que não aparece no foco. → /impeccable adapt

**[P1] Obra e empresa competem, e o contexto se perde.** 21 linhas, 1165 px de conteúdo para 694 px visíveis (13 linhas; 7 em 560 px de altura). Duas "Equipe" e dois "Documentos" distinguidos só pela posição. Consultar o Catálogo fecha a obra (Sidebar.tsx:119-128). Correção: dentro da obra, recolher os grupos da empresa, agrupar as seções da obra e manter a obra alcançável após o desvio. → /impeccable layout

**[P2] Gaveta no celular.** Sem role=dialog/aria-modal, main não fica inerte. As avaliações discordaram sobre o foco: uma viu o foco ficar no botão hambúrguer, outra viu ir para a busca (o que abriria o teclado do celular). Precisa reconferir; o alvo certo é o botão fechar. → /impeccable harden

**[P2] Estados fora dos tokens.** ITEM_ATIVO local usa bg-blue-50 em vez de MENU_ITEM.ativo (bg-blue-100); no claro a pílula ativa mede 1,10:1; dois estilos de selo. → /impeccable polish

## Personas
- Alex (usuário intensivo): busca sem Enter e sem seções da obra; desvio perde a obra; precisa rolar para chegar ao Comercial.
- Sam (teclado/leitor de tela): gaveta não é anunciada como diálogo; nav sem rótulo; h2 do menu antes do h1; selo lido como número solto.
- Encarregado de campo (só pelo código): a chamada diária se chama "Equipe"; "Compras" não diz que é onde recebe entrega; "Sair" colado no nome.

## Observações menores
Grupo "Financeiro" com um item só; pendência de contrato contada em "Propostas"; fila do painel diz 3 e menu diz 1 sem explicar; comentários do arquivo descrevem o estilo antigo.

## Perguntas
- Precisa de busca se já há Ctrl K?
- Dentro de uma obra, quanto se usa Clientes ou Configurações?
- O campo precisa de barra lateral ou de três ou quatro destinos grandes (Chamada, Diário, Medir, Receber)?

## Não conferido
Papéis campo e financeiro, aparelho de toque real, leitor de tela; larguras estreitas foram vistas em iframe.
