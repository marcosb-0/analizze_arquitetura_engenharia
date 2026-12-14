---
target: clientes
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
timestamp: 2026-12-14T11-42-55Z
slug: src-components-clientestab-tsx
---
Method: dual-agent (A: design review · B: detector + browser)

## Design Health Score: 24/40 (Acceptable)

| # | Heurística | Nota | Problema principal |
|---|---|---|---|
| 1 | Visibilidade do status | 3 | contagem da lista é um número solto |
| 2 | Linguagem do mundo real | 3 | proposta vencida ainda aparece "Enviada" |
| 3 | Controle e liberdade | 2 | formulário descartado sem aviso; cliente sem URL |
| 4 | Consistência | 3 | alternador CNPJ/CPF feito à mão |
| 5 | Prevenção de erros | 2 | descarte silencioso; sem checagem de duplicado vista no arquivo |
| 6 | Reconhecer em vez de lembrar | 2 | histórico é texto morto |
| 7 | Eficiência | 1 | lista inacessível por teclado; sem links cruzados |
| 8 | Minimalismo | 3 | cartões grandes com "Não informado" |
| 9 | Recuperação de erros | 3 | mensagens boas (lidas no código) |
| 10 | Ajuda | 2 | só dica no cabeçalho e estados vazios |

## Especificidade
Metade autoral: conteúdo do produto (obras, propostas, CPF/CNPJ opcional, exclusão que cita documentos), layout de CRM genérico.
Detector: CLI 0 achados. No navegador, um real (h3 na lista direto sob h1, ClientesTab.tsx:337); o resto é casca do app ou falso positivo.

## Problemas prioritários
1. [P1] Linhas de cliente não operáveis por teclado/leitor de tela (ClientesTab.tsx:321-350, div com onClick). HeroUI ListBox. /impeccable harden
2. [P1] Histórico sem saída: obra e proposta não abrem, sem "Nova proposta" (:465-492). /impeccable shape
3. [P1] Em 390px o detalhe abre abaixo da lista, sem rolagem. HeroUI Drawer ou rolar até ele. /impeccable adapt
4. [P2] Formulário perde o que foi digitado com Esc ou clique fora (:573-588). /impeccable harden
5. [P2] Busca: "contato" só acha o nome do responsável; sem telefone, e-mail nem acento; CPF/CNPJ comparado cru (:107-110). /impeccable clarify

## Personas
- Alex: sem teclado, sem link para o cliente, sem pular da proposta.
- Sam: linhas inalcançáveis; CNPJ/CPF sem aria-pressed; h3 da lista antes do h2.
- Casey: resultado da seleção abaixo da dobra; "Anexar" com 28px (mouse); telefone só tel:, sem WhatsApp.

## Observações menores
"4" sem unidade; detalhe mantém cliente filtrado pela busca; após excluir, a seleção ignora o filtro; "Válida até —" em proposta aprovada.

## Perguntas
Quem abre um cliente quer o endereço ou "o que está aberto com ele"? Os três cartões vazios viram um "Completar cadastro"? O cliente deveria estar na URL?

## Não verificado
Formulário de edição, variante CPF, erros de validação na tela, CEP, cliente com documentos, tema claro, celular real, muitos registros.
