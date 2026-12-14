---
target: Indicadores
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 4
timestamp: 2026-12-14T01-08-26Z
slug: src-components-dashboardoverview-tsx
---
Method: dual-agent (A: revisão de design · B: detector e navegador)

# Indicadores — 24/40 (Aceitável)

| # | Heurística | Nota | Problema principal |
|---|---|---|---|
| 1 | Estado do sistema | 3 | Carregando, erro e período aparecem |
| 2 | Linguagem do mundo real | 2 | "Boletins", "p.p.", texto sobre banco de dados; h1 é saudação |
| 3 | Controle do usuário | 3 | Clicar numa barra filtra o painel sem avisar |
| 4 | Consistência | 2 | Números filtrados e não filtrados misturados; títulos invertidos |
| 5 | Prevenção de erros | 3 | Filtros dependentes |
| 6 | Reconhecer em vez de lembrar | 3 | "Vencem primeiro" sem número da proposta |
| 7 | Eficiência | 2 | ~20 controles antes do primeiro número |
| 8 | Estética minimalista | 1 | Números repetidos, 7 abas, ~2,2 telas |
| 9 | Recuperação de erro | 3 | "Tentar de novo", sem zeros falsos |
| 10 | Ajuda | 2 | Parágrafos no lugar de estrutura |

Especificidade: só a fila "Precisa de você" é deste produto; o resto é BI genérico. Carga cognitiva: 5 de 8 falham.
Detector estático: 0 achados. Navegador: 35-38 achados, quase todos falso positivo ou padrão HeroUI; real: parágrafo de ~221 caracteres (DashboardOverview.tsx:160); eixo Y cortado (graficos.tsx:145).

## Funciona
- Fila única, máx. 3, cada item com destino (DashboardOverview.tsx:123-200)
- Dados honestos ("Sem base de comparação", erro sem zeros)
- Gráficos com tabela para leitor de tela e expandir

## Prioridades
- [P1] Fila enterrada sob a análise (a 390px começa em 1726px). Subir a fila, 3-4 KPIs, recolher filtros. layout
- [P1] Informação demais e repetida (7 abas; aba Qualidade sem dado). ~3 abas. distill
- [P1] Proposta vencida conta em "Em negociação" e não entra na fila; medições a aprovar também não. harden
- [P1] Botões da legenda do donut dentro de aria-hidden (BlocoGrafico.tsx:51,64; graficos.tsx:299). audit
- [P2] Aba Qualidade é recado do desenvolvedor (VisaoQualidade.tsx:79-94). clarify

## Personas
- Alex: 7 abas, 7 pílulas e 4 selects; sem atalho; fila sem "ver todas".
- Sam: foco dentro de aria-hidden; h1 "Boa noite"; h3 antes de h2; 13 controles <40px no celular.
- Dono: proposta enviada em verde como dinheiro recebido (:271); sem margem por obra na primeira tela.

## Menores
Eixo "$ 280,00"; 3 de 7 abas visíveis no celular; "domingo" minúsculo; "Previsto 0% · realizado 5%" merece conferência.
Briefing da tela desatualizado; PRODUCT.md promete custo por área, compromissos e margem prevista que não estão no painel.

## Perguntas
- E se o painel fosse só a fila e três números?
- Com que frequência se filtra por Responsável ou Contrato?
- O dono deveria ver margem antes do avanço físico?
