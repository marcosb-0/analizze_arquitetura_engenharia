---
target: propostas
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 4
timestamp: 2026-12-14T13-28-46Z
slug: src-components-propostastab-tsx
---
Method: dual-agent (A: design review · B: detector + browser evidence)

## Design Health: 24/40 (Acceptable)
| # | Heuristic | Score | Key issue |
|---|---|---|---|
|1|Visibility of status|3|On mobile the current step is scrolled out of view|
|2|Match with real world|3|"Confiança do preço" shows a figure unrelated to the sale value|
|3|User control|2|"Marcar como enviada/assinado" apply at once, no undo|
|4|Consistency|3|Mixed disabled and read-only treatments|
|5|Error prevention|2|Expired proposal can be approved; document prints empty labels|
|6|Recognition|2|Unlocking requires knowing to go to Negociação|
|7|Flexibility|2|No quick action from the list|
|8|Minimalist design|3|Resumo is mostly empty facts|
|9|Error recovery|2|Expiry alert offers no action|
|10|Help|2|Tooltips and inline hints only|

## Specificity
Authored for this product (step trail, price confidence, labor-only, expiry, clauses). Detector: 0 findings; in-page scan found only minor/false positives besides two contrast items.

## Priority issues
[P1] Mobile: list Proposta column collapses (ListaPropostas.tsx:330 w-full max-w-0); detail header chips overlap (CabecalhoProposta.tsx:35-68); KPI values collide at 320px; current step hidden in trail.
[P1] Expiry announced, not actionable: DetalheProposta.tsx ~299; ModalAprovacao silent on validity/value.
[P1] Client document prints empty "Contato:" and "Endereço:" (FolhaProposta.tsx:254-259).
[P1] "Confiança do preço" ignores modalidade on labor-only proposals (ConfiancaPreco.tsx).
[P2] Screen always opens on Resumo; Negociação underweighted.
[P2] Locked descritivo ~1.6-3:1 (PainelDescritivo.tsx:259-283).

## Personas
Alex: extra click through Resumo, no quick action. Sam: no h1 on detail, row buttons all named "Abrir", focus lost to body on open, search named only by placeholder, step number 2.4:1. Casey: mobile issue.

## Minor
Unlabeled "5" count; "Aprovada em: Sem registro"; cronograma duration vs empty prazo; HeroUI render warnings from Titulo como.

## Questions
Should Resumo exist? Should an expired proposal be approvable? Are approvals without validity OK?

## Not inspected
Elaboração state, rejected/cancelled, aditivo, dialogs, print/link generation, light theme on narrow widths, screen reader.
