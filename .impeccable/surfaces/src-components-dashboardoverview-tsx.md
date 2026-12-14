---
version: 1
slug: "src-components-dashboardoverview-tsx"
primary_target: "src/components/DashboardOverview.tsx"
related_targets: ["src/components/abas/DashboardConectado.tsx","src/components/dashboard/ReceitaDespesaMensal.tsx"]
---

# Indicadores

- **Modo:** Operate. Uso diário no escritório: ver o que precisa de ação e alguns números.
- **Público:** administrador vê tudo; os demais papéis veem só o que a matriz de acesso permite.
- **Estrutura da Visão geral (13/dez/2026):** saudação → categorias (Visão geral, Obras, Financeiro, Medições, Produtividade, Prazos) → fila "Precisa de você" (3 itens + "Ver todas") → barra de filtros recolhida → até 4 indicadores → "Empresa hoje · sem filtro" (Comercial, Resultado da empresa, Atividade recente).
- **Regras:** gráficos moram nas categorias; proposta vencida não conta em "Em negociação" e vira item da fila; medição pendente vira item da fila para admin/gestão; verde só em receita do Financeiro. A aba Qualidade saiu (sem dado no banco).
- **Distinções obrigatórias:** competência, caixa, compromissos e valor medido são estágios diferentes.
