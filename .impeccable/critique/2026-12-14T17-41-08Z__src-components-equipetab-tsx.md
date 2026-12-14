---
target: equipe
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
timestamp: 2026-12-14T17-41-08Z
slug: src-components-equipetab-tsx
---
Método: duas avaliações (A: revisão de design · B: detector + medição)

# Crítica: aba Equipe

## Saúde do design: 26/40 (65%, Aceitável)
| # | Heurística | Nota | Principal problema |
|---|---|---|---|
| 1 | Visibilidade do estado | 3 | "Dias sem chamada" já conta hoje |
| 2 | Linguagem do mundo real | 3 | "Aquisitivo"/"concessivo" supõem CLT |
| 3 | Controle e liberdade | 2 | Esc não fecha a confirmação; formulário descarta sem perguntar |
| 4 | Consistência | 2 | Pílulas usadas como abas; "Custo mensal" duas vezes na ficha |
| 5 | Prevenção de erro | 2 | Botão destrutivo recebe o foco; "Apagar anotação" sem confirmação |
| 6 | Reconhecer em vez de lembrar | 3 | Legenda ✓ A S F precisa ser decorada |
| 7 | Eficiência | 3 | Falta ação em lote fora da chamada |
| 8 | Minimalismo | 2 | Presença empilha relatório, grade e correção |
| 9 | Recuperação de erro | 3 | Não disparado no navegador |
| 10 | Ajuda | 3 | Boas descrições e dicas |

## É específico do produto?
Nas partes que importam, sim: custo por hora rastreável até o catálogo, chamada feita para o encarregado, férias pela CLT. A visão Pessoas é genérica. Detector no código: 0 achados; na página, nada real da aba.

## Impressão geral
O miolo é bom. Os problemas graves são de segurança contra engano (desligar, formulário) e a Presença fazendo três trabalhos numa página.

## O que funciona
- Botões da chamada grandes, com palavra, ícone e cor, e "Todos vieram".
- Custo rastreável: de onde vem o percentual e onde é usado.
- Sem zero inventado quando falta dado. Contraste passa nos dois temas; nenhum controle sem nome.

## Problemas prioritários
**[P1] A confirmação faz a resposta destrutiva ser a padrão.** O foco cai em "Desligar"/"Excluir" (FeedbackContext.tsx:202-203) e o Esc não fecha (AlertDialog do HeroUI vem com teclado desativado). Um Enter perdido desliga uma pessoa ou exclui um documento. Vale para o app inteiro. Correção: foco em Cancelar e Esc ligado. → harden

**[P1] O formulário de colaborador perde o que foi digitado.** 24 controles, 1739 px numa janela de 656 px; fechar não checa alterações (EquipeTab.tsx:170). Um Esc ou clique fora apaga CPF, banco e salário. Correção: perguntar quando houver alteração. → harden

**[P2] Presença é longa demais e o caminho de corrigir é difícil de acertar.** ~2700 px no computador, 3150 px no celular; os 14 botões de dia medem 5 a 8 px de largura (PresencaEquipe.tsx:232); "Dias sem chamada" conta hoje (:98). Correção: separar Relatório de Corrigir dia, célula inteira clicável, contar até ontem. → distill

**[P2] Segunda barra de rolagem na Presença.** Um elemento só para leitor de tela escapa do #tab-viewport (documento 1303 px em janela de 871). Correção: tornar o contêiner relative. → harden

**[P2] Férias oferece ação impossível.** Toda linha "Em aquisição" mostra "Programar", que abre um modal com o botão desabilitado (FeriasEquipe.tsx:94,160). Correção: mostrar quando poderá programar. → clarify

## Personas
- Alex (usuário intensivo): férias e correção uma pessoa por vez; a troca de visão não volta pelo "voltar".
- Sam (teclado/leitor de tela): troca de visão não são abas; confirmação ignora Esc; botões de dia minúsculos.
- Encarregado (só pelo código): "Apagar anotação" ao lado de "Pronto" sem desfazer; a tira da semana rola de lado; a falta salva num toque.

## Observações menores
Pílulas onde o DESIGN.md pede Abas; KPIs empurram a lista no celular; "Custo mensal" repetido; aviso do Custo quebra com o ponto final sozinho; data começa em minúscula; "Salvando…" trocado à mão; erro de Férias usa vermelho fora do padrão; CPF e PIX sem máscara; tabela de presença zerada sem estado vazio; no celular a coluna "Composições" fica fora da tela.

## Perguntas
- Corrigir presença clicando na célula, sem a segunda cópia da tela do encarregado?
- Férias precisa ser uma visão própria ou uma data na ficha mais um alerta?
- Admissão só com nome, cargo e CPF, completando pagamento depois?

## Não conferido
Papel campo ao vivo, leitor de tela, aparelho de toque real, salvar e caminhos de erro.
