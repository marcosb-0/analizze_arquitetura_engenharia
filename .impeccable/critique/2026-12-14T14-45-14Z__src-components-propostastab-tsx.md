---
target: propostas
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
timestamp: 2026-12-14T14-45-14Z
slug: src-components-propostastab-tsx
---
Method: dual-agent (A: design review · B: detector + browser evidence)

## Design Health: 25/40 (Acceptable)
Scores 1..10: 3,3,2,2,2,3,2,3,3,2

## Specificity
Domain logic is specific (trilha, confiança do preço, validity/freeze rules, document); the list is stock admin and does not say what to do next. Detector CLI: 0 findings.

## Priority issues
[P1] Status changes write on one click: Revisar, Reabrir, Marcar como enviada/assinado (DetalheProposta.tsx revisar; PropostasTab.tsx mudarStatus). Use useFeedback confirm.
[P2] Sent/approved document options still editable and "Emissão" shows today (DocumentoProposta.tsx:88, FolhaProposta.tsx:235).
[P2] Expired sent proposal has no primary action; two "Revisar proposta" buttons.
[P2] en-US numbers: read-only quantity (PropostaItens.tsx:707), contingency (ConfiancaPreco.tsx).
[P2] Trail: optional Cronograma reads "Pendente"; rejected shows Envio "Pendente".

## Browser evidence
320px list overflows (ListaPropostas.tsx:221 shrink-0). Descritivo warning flood (PainelDescritivo.tsx:150 render span). Disabled selects/textareas ~1.5:1. Heading order h3/h2 siblings; some steps only h1.

## Personas
Alex: list lacks days waiting/next action. Sam: locked fields faint; 24px composition toggles. Riley: reprint differs; one misclick changes status.

## Minor
Title case labels; four names for the value; several names for rejection; budget table off screen at 390; "Ver" could be "Mostrar vencidas"; preview toolbar hand-built.

## Questions
Should the list answer "who do I chase today?"? Should a sent proposal show a frozen document? Do Contrato and Contrato assinado need two steps?

## Not inspected
Elaboração and Cancelada (no data), aditivo, edit modal, loading/error states, screen reader, print.
