# Plano: abertura de obra (07/dez/2026)

Avaliação da análise "Analizze Pro: análise e melhorias na abertura de obra" (Claude Doc, 07/dez/2026),
conferida contra o código (`main` @ ababc03) e o banco de produção (somente leitura).

Regras de execução de todas as fases:
- UI só pelos primitivos de `src/components/ui` (HeroUI por dentro); nada de `<button>` cru nem cor `slate-*` nova.
- Ponytail: menor mudança completa; cada correção leva um teste em `ConverterObraWizard.test.ts` (ou vizinho).
- Portão: `npm run verify` verde antes de cada commit.
- Fase que mexer no banco: renomear a migration local após `apply_migration` do MCP; `database.types.ts` é à mão;
  teste de RLS com `set local role authenticated`; escrita por `garantirEscrita`.

## 1. Avaliação da análise

### Confirmado no código

| Achado | Onde | Observação |
|---|---|---|
| Etapas não acompanham as datas do passo 1 | `ConverterObraWizard.tsx:268` | Só recria se a lista estiver vazia, e ela nunca está |
| (novo, a análise não viu) O mesmo fallback perde os nomes dos grupos | `ConverterObraWizard.tsx:268` | Chama `buildStages` sem `nomesEtapas`; voltaria às 5 etapas-padrão |
| Prazo da proposta ignorado, 180 dias fixos | `:199`, `:211` | `proposta.prazoExecucaoDias` existe e não é lido |
| Responsável pré-selecionado sem aviso | `:200`, `:211` | `funcionarios[0]` |
| Proposta vinculada na criação manual queima a conversão | `ProjetosTab.tsx:97,200,592` + `fn_criar_projeto_from_proposta` | Produção: ainda não afetou nenhuma obra (há 1 obra só) |
| Unidade/quantidade viram texto na descrição | `:136` | `quantidade` já vai como campo; só a descrição duplica |
| Seletor do catálogo grava com 1 clique, +1 silencioso, lista de 256 px | `PropostaItens.tsx:283,835-855` | |
| Botão cru fora do padrão | `ConverterObraWizard.tsx:504` | "Redistribuir datas" |

### Errado ou desatualizado

| Afirmação da análise | Realidade |
|---|---|
| `contratos.proposta_id` aceita vazio | Produção: `NOT NULL`, 0 contratos sem proposta |
| Dois textos de fallback de endereço ("Não informado" e "Endereço a cadastrar canteiro") | As duas funções em produção usam só "Endereço a cadastrar canteiro". Ainda assim vale igualar a obrigatoriedade |
| A medição é só percentual | Medição por quantidade existe desde 15/ago (`medicao_por_unidade`): meta na ETAPA, percentual derivado |
| Itens herdados nascem com contratado 0 "sem aviso" (como bug) | É de propósito (`:137`, "contratação é decisão explícita"). Cabe só um aviso na tela |
| Contrato precisa virar passo da trilha | Já é: `fn_gerar_contrato_from_proposta`, contrato avulso removido em 09/ago |

### Decisões revistas em 07/dez/2026

- **Medição passa a ser por item do orçamento**: substitui a decisão de 10/ago (meta na etapa). É um redesenho, tratado na Fase 4.
- **Configurações serão centralizadas**: substitui a decisão de 25/set (Configurações só com o timbre). Tratado na Fase 5.
- **Bug 2**: o campo de proposta sai da criação manual (1.9).

### Módulos novos (backlog; não entram no plano agora)

RDO, compras/estoque, mapa de fornecimento, ponto virtual/holerite/férias (exige validar Portaria MTP 671/2021 e LGPD
com contador antes), BDI por camadas e rateio de indiretos, aditivos, físico-financeiro/curva S, dados legais da obra.
Cada um pede o seu próprio plano quando chegar a vez.

## 2. Fase 1: correções do fluxo de abertura (sem banco)

| # | Mudança | Arquivo | Teste |
|---|---|---|---|
| 1.1 | Fim padrão = início + `prazoExecucaoDias` (180 só se a proposta não tiver prazo) | `ConverterObraWizard.tsx:199,211` | proposta com prazo 90 → fim = hoje+90 |
| 1.2 | Ao sair do passo 1 com datas alteradas, recalcular as etapas mantendo nomes (`nomesEtapas`) e responsáveis | `:268` | mudar o fim → etapas cobrem a nova janela; grupos mantidos |
| 1.3 | Responsável começa vazio e é obrigatório (`useValidacao`), igual ao manual | `:200,211` | confirmar sem responsável → erro no campo |
| 1.4 | Validar etapas: nome, fim ≥ início, dentro da janela da obra (`fimAntesDoInicio` já existe em `lib/validacao`) | checagens do passo 2 | etapa com fim antes do início → bloqueia |
| 1.5 | Descrição herdada sem "(120 m²)" (a quantidade já vai como campo) | `:136` | descrição = descrição do item |
| 1.6 | Aviso no passo de orçamento: "valor contratado nasce zerado; contrate na obra" | passo 2 | — |
| 1.7 | Erro real do banco na tela via `mensagemDeErro()`, não só no toast | `handleConfirm` | — |
| 1.8 | "Redistribuir datas" com `Button variante="secundario"` | `:504` | `estilo.test.ts` |
| 1.9 | **Criação manual sem campo de proposta** (proposta aprovada → botão converter) | `ProjetosTab.tsx:97,200,592-609` | — |
| 1.10 | Endereço: mesma regra nos dois caminhos | wizard e `ProjetosTab` | — |


**Status (07/dez): feita, exceto 1.5 e 1.7.**
- 1.5 foi adiada para a Fase 4: em item avulso, sem catálogo, a quantidade só sobrevive no texto da descrição.
- 1.7 foi pulada: o aviso já mostra o motivo real, e levá-lo até o assistente mudaria o retorno em 3 camadas.
- A 1.10 deixou o endereço opcional nos dois caminhos.

## 3. Fase 2: seletor do catálogo na proposta

`PropostaItens.tsx` (seletor em ~835):
- Seleção múltipla com checkbox e um botão "Adicionar N itens" que grava em lote.
- Item já na proposta aparece desabilitado como "na proposta" (sem +1 escondido).
- Quantidade informada antes de adicionar (padrão 1).
- Lista ocupando a altura do modal, em vez de 256 px.
- "Desfazer" no toast: entra só se o toast já aceitar ação; senão fica fora.

Antes de mexer, conferir se o orçamento da obra tem um seletor parecido e corrigir os dois juntos.

**Status (07/dez): feita.** O "Desfazer" ficou de fora porque o toast não aceita ação.
O orçamento da obra não tem um seletor equivalente: o vínculo de insumo à obra sai do Catálogo, por outro fluxo.

## 4. Fase 3: dados da obra (migration pequena)

Colunas em `projetos`: `codigo` (sequencial, único), `tipo_obra`, `area_m2`, `data_inicio_real`, `data_fim_real`.
Isso libera custo por m² e atraso real.
Ficam fora por ora: endereço estruturado (CEP/UF), foto de capa, dados legais, meta de margem (`v_margem_obra` já dá a margem).
Checklist: migration + renomear local, `database.types.ts`, service, formulário de obra e wizard, recriar views com `p.*` (ver memória).

**Status (07/dez): feita.**
- Migração `20261207221320_obra_dados_cadastrais` aplicada em produção; a obra existente virou OB-0001.
- Tipo, área e datas reais são editados em "Editar Obra". Os assistentes de criação não pedem esses campos, para não mexer na assinatura das duas RPCs.
- As datas reais não são preenchidas sozinhas quando a situação muda.

## 5. Fase 4: medição por item do orçamento

**Status (07/dez): feita.** Migration `20261208003444_medicao_por_item.sql` aplicada.
- Teste de ponta a ponta em transação revertida: 10 asserções OK. Uma 11ª era falso positivo do próprio teste (como campo sem vínculo, o select do item voltava vazio) e foi corrigida.
- A 1.5 entrou aqui: unidade e quantidade viajam como campos, não na descrição.
- Falta conferir as telas logado, com uma medição real.

### Inventário (07/dez, produção)

- **Dados:** 0 medições, 1 obra, 13 itens de orçamento (12 com `insumos_projeto`) e 2 vínculos etapa↔item. Não há histórico para migrar.
- **O que já é por item:**
  - Na aprovação, `fn_sync_medicao_aprovacao` reparte a medição da etapa entre os itens vinculados e grava `medicao_item_orcamento.valor_aplicado`.
  - O faturamento (`fn_gerar_lancamento_medicao`) e o valor executado (`v_itens_orcamento` → `v_resumo_obra`) somam essa tabela.
  - **Faturamento, valor executado e indicadores financeiros não mudam.**
- **O que é por etapa:**
  - Entrada: `medicoes_obra.etapa_id` NOT NULL, com `percentual_medido` ou `quantidade_medida`.
  - Meta: `etapas_cronograma.quantidade_prevista` e `unidade`.
  - Derivação: `trg_z_medicao_deriva_percentual`.
  - Avanço: `v_etapas_cronograma.percentual_executado` soma os percentuais, e o avanço físico de `v_resumo_obra` é ponderado pelo valor vinculado.
- **Triggers de `medicoes_obra`** (todos precisam ser revistos):
  - obra ativa;
  - bloqueio de medição já faturada;
  - etapa do projeto;
  - só em etapa folha;
  - sincronização na aprovação;
  - campos imutáveis;
  - derivação do percentual.
- **Front:** `ModalMedicao` (343 linhas), `AbaMedicoes` (331), `medicoesService` (201), `lib/medicaoQuantidade.ts` (183), `useMedicoes`, `useMedicoesAFaturar`, `AbaCronograma` (meta da etapa), `cronogramaService`, `indicadoresService`, `useCargaEquipe` e `PainelFinanceiro`.

### Desenho (a menor troca que mantém o resto de pé)

1. **`itens_orcamento`** ganha `unidade`, `quantidade` e `modo_quantitativo`, que pode ser `fechado`, `aberto` ou `global`.
   - O preço unitário é **derivado** (`valor_orcado / quantidade`), não uma coluna, para não ter duas fontes de verdade.
   - Preenchimento: a conversão grava a partir do item da proposta (`quantidade` e `unidade` já vêm no payload). Os 13 itens atuais são copiados de `insumos_projeto`; o que não tiver vira `global`.
2. **`medicoes_obra`** ganha `item_orcamento_id` e `etapa_id` passa a aceitar vazio.
   - Uma medição é sempre de UM item.
   - `fechado`/`aberto`: informa-se a quantidade na unidade do item.
   - `global`: informa-se o percentual.
3. **Aprovação** (`fn_sync_medicao_aprovacao`): grava uma linha em `medicao_item_orcamento` com `quantidade × preço unitário`, ou `% × valor` no global. O faturamento continua igual.
4. **Guarda em trigger `trg_z_`:** só no `global` (acumulado até 100%). `fechado` e `aberto` não têm teto no banco (ver Decisões).
5. **Avanço da etapa** = valor medido dos itens vinculados ÷ valor vinculado (pesos de `etapa_orcamento_vinculo`). O `v_resumo_obra` já pondera assim, então só `v_etapas_cronograma` muda.
6. **Sai:**
   - medição por etapa;
   - `quantidade_prevista`/`unidade` da etapa e a meta no cronograma;
   - `trg_z_medicao_deriva_percentual`;
   - `lib/medicaoQuantidade.ts`.

   É código apagado, e esse é o ganho de não migrar dados.
7. **Tela:**
   - `ModalMedicao` escolhe o item, agrupado por etapa, e mostra unidade, contratado, já medido e saldo.
   - `AbaMedicoes` lista as medições por item.
   - Na tela de campo, cada item mostra o saldo.
8. **Testes:**
   - `supabase/tests` com RLS (`set local role authenticated`): campo mede, fechado barra o excesso, aprovação gera o valor e o faturamento soma.
   - Vitest para o saldo e o aviso.

### Decisões (07/dez)

- A medição por etapa sai de vez.
- `fechado` **só alerta**: o banco não barra; a tela mostra o desvio quando o medido passa do contratado. Na prática, `fechado` e `aberto` diferem só na tela (saldo e desvio contra estimativa e avisos de 80/100%). A única trava no banco é a do `global` (até 100%).
- O modo padrão é `fechado`.

### Ordem de execução

1. Migration A: colunas e preenchimento.
2. Migration B: medição por item, triggers e views.
3. Tipos, service e tela.
4. Remoção do caminho por etapa.

Cada passo é verificado e commitado em separado.

### Fora desta fase

- Medição offline.
- Faixas de preço por volume.
- Aditivo: fica na fase própria; até lá, gestão ajusta a quantidade do item.
- Separar mão de obra e material: cada linha do orçamento já é o que é medido.

## 6. Fase 5: Configurações centralizadas

Navegação por seções dentro da aba (`ui/Abas`): Empresa, Preço (encargos), Estrutura (centros de custo, contas,
grupos do catálogo, categorias de documento), Modelos, Acessos.
É mudança de lugar, não de lógica: os componentes existentes são movidos, sem reescrita.
O "criar rápido" continua onde se trabalha (centro de custo no lançamento, grupo no orçamento).
Acesso: admin e gestão.

**Status (07/dez): feita, com dois ajustes decididos no caminho.**
- Contas bancárias e centros de custo ficaram no Financeiro: a gestão não lê essas tabelas, e o financeiro perderia o cadastro.
- Estrutura ganhou telas novas: grupos do catálogo e categorias de documento, ambos com renomear e excluir. Excluir grupo pediu a migration `catalogo_grupos_excluir` (policy + grant). O FK `restrict` é a trava do grupo em uso.
- Mão de obra: os parâmetros (encargos, rubricas, jornada) voltaram para cá. O resultado (custo-hora por cargo) segue em Equipe › Custo da mão de obra.
- Modelos: a gestão da biblioteca saiu do drawer da proposta e do contrato, que ficou só com o inserir.
- Acessos virou seção, só para o admin. Saiu do menu, e `/acessos` continua abrindo por link.

## 7. Depois (cada um com plano próprio)

Por ordem de dependência:
1. Cronograma na proposta, em dias relativos, convertido em datas na obra (substitui o rateio igual).
2. Aceite digital pelo link público.
3. Aditivos sobre `revisoes_plano_obra`.
4. BDI por camadas, com a seção Preço da Fase 5.
5. Físico-financeiro.
6. Compras.
7. Ponto.

### 7.1 Cronograma na proposta (07/dez)

**Status: feito em 07/dez/2026** (migração 20261208021522). Capacidade = jornada diária × 5/7 (5 dias de trabalho por semana, fixo em `DIAS_TRABALHO_SEMANA`). HH conferido à mão na PROP-2026-001 (586,14 h); o caminho da composição adaptada ainda não rodou com dado real.

Decisões:
- A duração de cada grupo SAI DO HH. A pessoa informa quantas pessoas executam o grupo, e pode corrigir a duração e o início à mão.
- Dias corridos. O cronograma não vai para o documento do cliente por ora.

Desenho:
- **Banco:** `proposta_grupos` ganha `equipe`, `duracao_dias` (ajuste manual; null = calculada) e `inicio_dia` (null = logo depois do grupo anterior).
  - `proposta_hh_por_grupo(proposta)` soma as horas de mão de obra de cada item. A fonte é a composição adaptada da proposta, ou o catálogo quando o item não tem composição própria. Devolve também quantos itens ficaram sem HH, para a tela avisar.
- **Conta:** dias = HH ÷ (pessoas × jornada diária × 5/7). A jornada diária vem da empresa, e 5/7 converte dias de trabalho em dias corridos.
  - Uma função pura dá início, duração e fim de cada grupo, e é usada pela tela e pelo assistente.
- **Proposta:** bloco "Cronograma" com grupo, HH, pessoas, duração, início e fim. Avisa quando o total passa do prazo de execução.
- **Conversão:** quando todos os grupos têm duração, a etapa vai de início + (dia − 1) a início + (dia − 1) + (duração − 1). Mudar a data de início da obra desloca as etapas, sem ratear de novo.
  - Se algum grupo fica sem duração, a conversão volta ao rateio igual, com aviso.


### 7.2 Aceite digital pelo link público (07/dez)

**Status: feito em 08/dez/2026** (migração 20261208031731). Testado de ponta a ponta no navegador como anônimo: gerar, abrir, validar, aceitar; IP e navegador gravados. O papel congelado não leva custo; com o BDI embutido, nem o percentual. A emissão também fica congelada.

Decisões:
- O aceite já põe a proposta em **Aprovada**. Contrato e obra seguem o fluxo de hoje.
- O cliente informa nome e CPF/CNPJ e marca "li e aceito". O servidor grava data, IP e navegador.
- O link também permite **recusar com motivo**, gravado em `motivo_rejeicao`.
- Proposta revisada depois do envio: o link antigo mostra "versão substituída" e para de aceitar. É preciso gerar um novo.

Desenho:
- O link nasce **na prévia do documento** ("Gerar link para o cliente"). Ela já tem o papel montado (itens, descritivo, composições e opções de apresentação), e esse papel é congelado em `proposta_links.documento` (jsonb). O cliente vê exatamente o que a prévia mostrava. O servidor recusa o congelamento se o valor do papel não bater com `valor_estimado`.
- `proposta_links` guarda token aleatório, validade (`data_validade`, ou 30 dias), revogação, e a resposta (aceita/recusada, nome, documento, motivo, IP, navegador). Admin/gestão leem. Ninguém escreve direto.
- Três RPCs:
  - `proposta_link_criar`: admin/gestão. Revoga o link anterior e põe a proposta em Enviada.
  - `proposta_link_ler` e `proposta_link_responder`: anon, só pelo token.
  - O link deixa de valer quando: foi revogado, venceu, já foi respondido, há revisão posterior ao link, o valor da proposta mudou, ou a proposta saiu de Enviada.
- A folha do documento sai do modal como componente próprio (`FolhaProposta`). A prévia interna e a página pública usam a mesma folha.
- A página `/aceite/<token>` é resolvida antes do login, fora dos provedores de dados.

### 7.3 Aditivos da obra (08/dez)

Decisões:
- O aditivo muda **valor e prazo**: acrescenta ou suprime quantidade e valor de itens, inclui itens novos e estende o prazo.
- O **cliente aceita pelo link público**, com nome e CPF/CNPJ, como na proposta. Aceito, o aditivo é **aplicado de uma vez**:
  - itens da obra;
  - valor e prazo do contrato;
  - entrega da obra;
  - nova revisão do plano, com o motivo.
- A edição direta dos itens continua possível, mas o orçamento avisa que ela fica fora do contrato quando há contrato emitido ou assinado.

Desenho:
- O aditivo pertence à **obra**. O contrato é achado pela obra (`projeto_id`) ou pela proposta de origem, o mais recente que não esteja encerrado. Sem contrato, o aditivo muda só a obra.
- Tabelas:
  - `contrato_aditivos`: rascunho, enviado, aceito ou recusado. Guarda token, papel congelado e aceite.
  - `contrato_aditivo_itens`: a variação de quantidade e de valor de venda de cada item, ou o item novo.
  - Toda escrita passa por RPC. Fora do rascunho, nada muda.
- No envio, o aditivo congela quantidade e valor de cada item, o valor e o prazo do contrato, e a entrega da obra. No aceite, se algo mudou nesse meio-tempo, o link fica **desatualizado** e não aplica nada.
- A supressão não pode zerar o item nem deixá-lo abaixo do que já foi medido e aprovado. Item global muda só o valor.
- Obra sem revisão do plano: antes de aplicar, o aceite grava a foto do plano original, para "original" continuar sendo o de antes do aditivo.
- A foto do plano vira função interna (`fn_foto_plano_obra`), usada pela aprovação da gestão e pelo aceite anônimo.
- shortcut: não há caminho para registrar um aceite em papel assinado. Se aparecer, uma RPC interna de "aceite manual" chama a mesma aplicação.

Feito em 08/dez (migração `20261208131126_aditivos_obra`): seção "Aditivos" na aba Orçamento da obra (`projeto-console/AditivosObra.tsx`), página pública `/aditivo/<token>` (`aceite/PaginaAditivo.tsx`) e o formulário do cliente compartilhado com a proposta (`aceite/RespostaCliente.tsx`). Testado no banco (aceite anônimo revertido) e no navegador até o link, sem aceitar.

### 7.4 BDI por camadas (08/dez)

**Status: feito em 08/dez/2026** (migração 20261208140122). Testada antes numa transação desfeita em produção (branch exige plano Pro): fórmula 22,226 no caso de referência, escrita direta recusada em proposta composta, cópia e revisão levam as camadas, as 5 propostas sem mudança. Configurações › Preço (`configuracoes/BdiPadrao.tsx`), "Compor" no painel de totais (`propostas/ModalCamadasBdi.tsx`), formulário comum em `propostas/CamadasBdi.tsx` e espelho em `lib/bdi.ts`. Conferido no navegador sem salvar.

#### Inventário (08/dez)

O BDI de hoje é um escalar só, `propostas.bdi_percentual numeric(6,3)`, aplicado sobre a soma dos itens. Quem o consome:
- **Valor:** `fn_sync_valor_proposta`, disparada por `fn_proposta_bdi_sync` (BDI, valor manual ou modalidade mudou).
- **Tela:** `PropostaItens` (campo solto no painel de totais), `ModalEditarProposta`, `IndicadoresProposta`, `CabecalhoProposta`.
- **Papel:** `documentoProposta`, `FolhaProposta`, `documentoCongelado` (embutido ou em linha, `bdi_visivel_pdf`).
- **Revisões:** `revisoes_proposta.bdi_percentual` (foto) e `diffRevisao`/`ComparadorRevisoes`.
- **Obra:** `ConverterObraWizard` embute o BDI no preço de cada item (`bdi_aplicado`), e `margem.ts`/`v_margem_obra`/`resultado_por_obra` o leem.
- **Cópia:** `duplicar_proposta` copia o escalar.
- `ModalNovaProposta` cria a proposta com BDI 0.
- Não há padrão de BDI na empresa (`empresa_config` não tem campo de BDI).

#### Princípio (o mesmo dos encargos, 20/set)

A composição é uma **calculadora que produz o mesmo escalar**. `bdi_percentual` mantém tipo e sentido, e nenhum dos consumidores acima muda. Proposta sem composição continua com o BDI digitado, exatamente como hoje.

#### Fórmula (TCU, Acórdão 2.622/2013)

BDI = [(1 + AC + S + R + G) × (1 + DF) × (1 + L) ÷ (1 − I)] − 1

Onde AC = administração central, S = seguro, R = risco, G = garantia, DF = despesas financeiras, L = lucro e I = tributos sobre o faturamento (PIS + COFINS + ISS + CPRB). Todas as camadas são percentuais em `numeric`. A soma de I tem de ficar abaixo de 100%.

#### Desenho

- **Banco:**
  - `empresa_config.bdi_padrao jsonb`: as camadas padrão da empresa, ou null.
  - `propostas.bdi_composicao jsonb`: as camadas da proposta, ou null (BDI digitado).
  - `fn_bdi_da_composicao(jsonb) → numeric`: imutável e com checagem das chaves e das faixas.
  - Trigger BEFORE `trg_z_proposta_bdi_composicao`: com composição, ele **sobrescreve** `bdi_percentual`. Depois disso, o `fn_proposta_bdi_sync` que já existe refaz o valor.
  - `v_propostas` é recriada (`select p.*` congela colunas).
  - `duplicar_proposta` copia a composição.
  - `revisoes_proposta` ganha `bdi_composicao` na foto.
- **Conta:** `lib/bdi.ts` espelha a fórmula para a tela ao vivo. Um teste de paridade fixa o resultado cliente = banco num caso conhecido.
- **Configurações › Preço** (seção nova, `?secao=preco`): as camadas padrão da empresa, com o BDI resultante ao vivo.
- **Proposta:** o campo de BDI do painel de totais ganha "Compor". Esse botão abre as camadas, que já vêm preenchidas com o padrão da empresa. "Usar percentual direto" apaga a composição.
- **Papel:** nada muda. A composição é interna e não vai ao cliente.

#### Decisões (08/dez)

1. **Composição:** a empresa tem um padrão, e cada proposta recebe uma cópia editável.
2. **Administração local:** fica **fora do BDI**, como item ou grupo do orçamento (custo direto). Não há nada a construir para ela.
3. **Proposta nova:** nasce com a composição padrão da empresa, quando houver. Sem padrão, nasce com 0.
4. **Tributos:** quatro campos livres em % (PIS, COFINS, ISS, CPRB). As alíquotas não são derivadas do regime tributário.

#### Fora desta fase

- Faixas de referência do TCU por tipo de obra (1º quartil, médio, 3º quartil), com aviso de fora da faixa.
- BDI diferenciado para material e equipamento (o BDI reduzido do TCU).
- Rateio de custos indiretos entre obras.

### 7.5 Físico-financeiro (08/dez)

**Status: feito em 08/dez/2026, sem migração.** Aba "Físico-financeiro" da obra (`projeto-console/AbaFisicoFinanceiro.tsx`, slug `fisico-financeiro`) e conta em `lib/fisicoFinanceiro.ts`. Conferido no navegador na OB-0001: orçado R$ 35.533,51 e medido R$ 268,60 batem com o banco; o previsto acumulado fecha no orçado; 85,8% do orçado entrou pelo prazo da obra por falta de vínculo. shortcut: não há data de liquidação nos lançamentos, então "recebido" por período ficou de fora (só faturado e custo, pela `data`).

#### Inventário (08/dez, produção)

- 1 obra, com 5 etapas datadas, 13 itens de orçamento, **2 vínculos etapa↔item** (`etapa_orcamento_vinculo`, com `peso_percentual`), 1 medição aprovada e 0 lançamentos.
- **O que já existe:** a aba Medições mostra dois anéis.
  - Avanço físico: média das etapas.
  - Medido ÷ orçado: total, sem data.
  - Nenhum dos dois é por período.
- **Medido em dinheiro, com data:** `medicao_item_orcamento.valor_aplicado`, gravado na aprovação, mais a `data_medicao` da medição.
  - Leem essa tabela: admin, gestão e financeiro.
  - O campo não lê (nem precisa).
- **Previsto:** `itens_orcamento.valor_orcado` distribuído pelas etapas vinculadas (`peso_percentual`), e cada etapa vai de `data_inicio` a `data_fim`.
  - A linha de base existe na etapa (`baseline_inicio`/`baseline_fim`).
- **Caixa:** `lancamentos_financeiros` por obra, com receita/despesa, `data_vencimento`, `pago` e `medicao_id`.
  - Só admin e financeiro leem. A gestão não lê (sem policy).
- **Gráficos:** já existe `recharts` (`components/indicadores/graficos.tsx`).

#### Desenho (sem migração)

Tudo é calculado no cliente, com dado que a obra já carrega. Não há tabela nova.

- **`lib/fisicoFinanceiro.ts`:** função pura `curvaFisicoFinanceira(...)` que devolve uma linha por período, com:
  - **Previsto** no período e acumulado. Cada item é repartido pelas etapas vinculadas, conforme o peso, e linear nos dias de cada etapa.
  - **Medido** no período e acumulado: soma de `valor_aplicado` das medições aprovadas, pela `data_medicao`.
  - **Faturado** e **recebido** (receitas da obra), e **custo lançado** (despesas). Essas colunas só aparecem para quem lê lançamentos.
  - O % de cada acumulado sobre o valor orçado total.
- **Tela:** aba "Físico-financeiro" da obra, com:
  - a curva S (previsto × medido acumulado);
  - a tabela por período;
  - um aviso com quanto do orçamento ficou sem etapa vinculada.
- O teste fixa a repartição: soma do previsto = orçado, item sem vínculo, etapa de um dia só e mês parcial.

#### Decisões (08/dez)

1. **Período:** mensal ou semanal, escolhido na tela. Mensal é o padrão.
2. **Item sem etapa vinculada:** é repartido linear pelo prazo da obra, com aviso de quanto entrou assim.
3. **Previsto:** vem da linha de base da etapa quando existir. Quando o cronograma atual for diferente, a curva dele aparece junto.
4. **Onde fica:** numa **aba nova da obra**, "Físico-financeiro", com acesso de admin, gestão e financeiro. As colunas de caixa aparecem só para quem lê lançamentos.

#### Fora desta fase

- Previsto de desembolso (custo) por período, que depende de compras.
- Visão consolidada da empresa (todas as obras).
- Exportar em PDF ou planilha.

### 7.6 Compras (08/dez) — FEITO: migração 20261208145856 + seção Compras da obra

**Status: plano aprovado em 08/dez/2026. A decisão 4 segue a recomendação (não foi perguntada).**

#### Inventário (08/dez, produção)

Hoje existem quatro peças soltas, e nenhuma delas é um pedido de compra.
- **Necessidade da obra:** `obra_explosao_insumos(projeto)` responde "quantos tijolos, quantos sacos". Expande a composição até as folhas, a preço de hoje, e só admin e gestão a leem. A tela é `projeto-console/ConsumoInsumos.tsx`.
- **Insumos da obra:** `insumos_projeto` tem `status` (Orçado → Contratado → Entregue → Aplicado), `fornecedor_id` e `quantidade_executada`. As 12 linhas estão em Orçado, e nada move o status com base em compra.
- **Compra no fornecedor:** `fornecedoresService.addCompra` grava direto uma despesa no razão (`lancamentos_financeiros`). Não há pedido, quantidade nem recebimento. Hoje: 0 lançamentos.
- **Compromisso de custo:** `compromissos_custo` é uma reserva por etapa (descrição e valor) somada pela Controladoria, sem fornecedor, pedido nem baixa. Hoje: 0 linhas.
  - A análise de 20/set (`docs/analise-integracao-2026-09-20.md`, P1) aponta isso: um compromisso já pago continua "ativo".
- **Cotação:** `cotacoes_fornecedores` e `v_cotacoes_atuais` dão preço e prazo por insumo e fornecedor. 1 fornecedor cadastrado.

#### Desenho

- **Banco:**
  - `pedidos_compra`: obra, fornecedor, número (PC-0001), data, previsão de entrega e situação (Rascunho, Emitido, Recebido parcial, Recebido, Cancelado).
  - `pedido_compra_itens`: insumo do catálogo ou descrição avulsa, unidade, quantidade, preço unitário e quantidade recebida.
  - `pedido_recebimentos`: data, quem recebeu, e quanto de cada item.
  - Toda escrita passa por RPC: `pedido_*` para emitir, receber e cancelar. Fora do rascunho, os itens não mudam.
- **Necessidade × pedido:** a tela de compras da obra cruza a explosão de insumos com o que já foi pedido e recebido, e sugere o pedido do saldo.
- **Conta a pagar:** ver a decisão 3. O lançamento leva `pedido_id`, e a agenda do fornecedor passa a ler o histórico pelos pedidos.
- **Controladoria:** o saldo não recebido dos pedidos emitidos entra como comprometido (ver a decisão 4).

#### Decisões (08/dez)

1. **Onde fica:** aba "Compras" da obra.
2. **Itens do pedido:** vêm da necessidade da obra (explosão de insumos), e dá para incluir item avulso.
3. **Conta a pagar:** nasce no recebimento.
   - O campo registra o que chegou.
   - Quem lê o financeiro (admin e financeiro) **lança** o recebimento como despesa, escolhendo conta e vencimento, como a medição é faturada hoje.
4. **Compromisso:** o pedido emitido é o compromisso. A Controladoria soma o saldo não recebido, e o compromisso manual fica para o resto. Segue a recomendação, sem pergunta.
5. **Recebimento:** registram admin, gestão e o campo da obra. O campo não vê preço.

#### Fora desta fase

- Estoque da empresa (almoxarifado entre obras).
- Comparar cotações dentro do pedido (mapa de cotação).
- Pedido por e-mail ou PDF para o fornecedor.
- Mover o `status` de `insumos_projeto` a partir do pedido.

### 7.7 Desembolso previsto no físico-financeiro (08/dez)

**Status: feito em 08/dez/2026, sem migração.** Decisões: (1) orçado + compromissos; (2) o pedido cai na previsão de entrega e, sem ela, na data do pedido; (3) o realizado fica pela `data` do lançamento; (4) admin, gestão e financeiro veem, e o custo lançado continua só para admin e financeiro. Conferido na OB-0001: o custo orçado acumulado fecha em R$ 26.834,97, igual ao banco.

O lado do custo da curva: quanto a obra vai gastar por período, ao lado do que já gastou.
Saiu do "fora desta fase" do §7.5, agora que existem pedidos de compra.

**Fontes que já existem (sem migração):**
- Custo orçado: `insumos_projeto.quantidade × custo_origem`, ligado ao item do orçamento (`item_orcamento_id`). Na OB-0001 os 12 insumos têm custo (R$ 26.834,97 de custo para R$ 35.533,51 de venda).
- Pedidos emitidos ou recebidos em parte: o saldo não recebido (`v_pedidos_saldo`), com `previsao_entrega`.
- Despesas lançadas da obra: `lancamentos_financeiros` (data, vencimento, pago).

**Decisões (respondidas acima):**
1. O que é o previsto: custo orçado espalhado como o previsto de venda (mesmas etapas e pesos), ou só os compromissos concretos (pedidos e contas a pagar)?
2. Em que data o pedido cai: previsão de entrega, ou data do pedido?
3. O realizado: custo lançado pela `data` (como hoje), ou pelo vencimento?
4. Quem vê: admin, gestão e financeiro (o custo orçado a gestão já lê), ou só quem lê o caixa?

### 7.8 RDO: diário de obra (08/dez) — FEITO: migração 20261208155339 + seção Diário da obra

Um relatório por obra por dia: clima, efetivo, equipamentos, atividades, ocorrências e fotos.
Hoje nada disso existe; a chamada diária (`presencas`) é por funcionário e **não tem obra**, então não dá o efetivo da obra sozinha.

**Desenho proposto:**
- `rdos`: obra, data (única por obra), clima manhã e tarde (Bom, Nublado, Chuvoso, Impraticável), situação (Rascunho, Fechado), ocorrências, quem preencheu, quem fechou.
- `rdo_efetivo`: função ou empresa e quantidade (própria ou terceirizada).
- `rdo_atividades`: texto, ligado ou não a uma etapa do cronograma. Não mexe no avanço: medir continua sendo a medição.
- `rdo_equipamentos` só se for decidido abaixo; fotos num bucket próprio, como as da medição.
- Fechado não muda mais (trigger), como o boletim aprovado.

**Decisões (08/dez):**
1. Campo (na equipe da obra), admin e gestão escrevem o rascunho; só admin e gestão fecham. Fechado não muda mais.
2. Efetivo digitado no RDO: função ou empresa, quantidade, própria ou terceirizada. A chamada não muda.
3. Atividade é texto, com etapa do cronograma opcional; não mexe no avanço.
4. Seção "Diário" no console da obra, com equipamentos, fotos e clima por turno (Ensolarado, Nublado, Chuvoso, Impraticável). Sem link para o cliente nesta fase.

#### Fora desta fase (proposta)
- PDF do RDO e envio ao cliente.
- Assinatura do cliente ou da fiscalização.
- Uso offline no celular.

### 7.9 PDF do RDO (08/dez) — FEITO: DocumentoRdo (dia e período), sem migração

Mesmo caminho do contrato: prévia em sobreposição e `window.print()` ("Salvar como PDF"), com o CSS de impressão que já existe (`#pdf-print-overlay`, `#pdf-document-body`, `.quebra-evitar`).
Sem biblioteca nova e sem migração.

**Conteúdo:** timbre da empresa, obra (código, nome, cliente, endereço), data, clima por turno, efetivo (própria/terceirizada e total), equipamentos, atividades (com a etapa), ocorrências, fotos e assinaturas.

**Decisões (08/dez):** dia (botão no RDO) e período (na lista, um RDO por página); rascunho imprime com a faixa "Rascunho — sujeito a alteração"; fotos em grade de 3; assinam o responsável pela obra e a fiscalização/cliente. O estilo de papel fica isento do `estilo.test.ts`, como o da proposta e do contrato.

### 7.10 Mapa de fornecimento (08/dez) — FEITO

Nome ambíguo; o mapa de cotação por insumo já existe (`catalogo/MapaCotacoes.tsx`). Leituras possíveis:
- (a) Mapa de concorrência por pedido: vários fornecedores lado a lado para um rascunho de Compras, e escolher o vencedor (reusa `cotacoes_fornecedor`).
- (b) Cronograma de entregas: quando cada material precisa chegar (explosão de insumos × datas das etapas) contra os pedidos emitidos.
- (c) Quem fornece o quê em cada obra: matriz fornecedor × insumo.

**Decisão (08/dez):** (a), concorrência por pedido.

### 7.11 Férias (08/dez) — FEITO

Sem tabela de imposto: período aquisitivo e concessivo a partir de `data_admissao`, saldo de dias (CLT art. 130 reduz pelos dias de falta, e `presencas` já tem as faltas), programação e aviso de concessivo vencendo.
O valor (1/3 constitucional, abono, INSS/IRRF sobre férias) depende das mesmas tabelas do holerite.

**Decisão (08/dez):** só controle.

### 7.12 Holerite (08/dez) — FEITO

O §1 deste plano condiciona holerite à conversa com o contador. As tabelas de INSS, IRRF e FGTS de 2026 não podem sair de memória.
- Se a contabilidade emite o holerite: o menor correto é guardar o PDF por funcionário e competência. Os documentos do funcionário hoje só têm nome e arquivo, sem tipo nem competência.
- Se o app calcula: tabelas como dado com vigência, editáveis em Configurações e conferidas pelo usuário, e validação contra um holerite real do contador antes de dar por feito.
- Acesso: admin e financeiro. Não há login do funcionário ligado à ficha, então não há autoatendimento.
- O ponto segue separado e bloqueado.

**Decisão (08/dez):** a contabilidade emite; o app guarda o PDF por funcionário e competência, sem cálculo.

**Ordem proposta:** férias (controle), mapa, holerite por último.
