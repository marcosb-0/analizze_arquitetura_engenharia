# Análise do fluxo: cliente → proposta → contrato assinado

13/dez/2026. Código na `main` (f59d159) e banco `svgkbqfozxwrbzheshuc`.
Nada foi alterado. Os testes `T…` rodaram no banco real, dentro de blocos que terminam em erro (tudo desfeito; contagens conferidas depois), com papel **admin** e, no T3–T5, visitante anônimo. Os perfis não-admin estão inativos; pelas políticas, gestão tem o mesmo acesso de admin neste fluxo. Não houve teste clicando nas telas.

Achados sem número de teste (P6, C2, A2, A3, A4, E5, S6) vêm da leitura do código e não foram testados.

Legenda: **Tela** = dá para fazer pela interface. **Banco** = a interface esconde, mas o banco aceita (aba antiga aberta, outra pessoa ao mesmo tempo, chamada direta à API).

## 1. Resumo

O caminho feliz funciona e o nascimento dos registros é bem protegido (contrato só de proposta aprovada, um por proposta; obra só com contrato assinado; numeração com lock; link revogado ao reabrir). A fragilidade está **depois de criado**: excluir, corrigir e congelar.

Os sete problemas mais sérios:

1. Contrato **assinado** se exclui com um `OK` do navegador, mesmo com obra criada (T11, T18).
2. Proposta **aceita pelo cliente** se exclui, e a prova do aceite (nome, CPF, IP, data, documento) vai junto (T13).
3. Proposta enviada continua editável e o link segue aberto: o cliente aceita um papel, o contrato sai de outro texto (T3).
4. Duplicar proposta "só mão de obra" passa a **cobrar o material**: R$ 40 virou R$ 100 no teste (T17), e a composição se perde (T2).
5. Valor e objeto de contrato assinado continuam editáveis pela tela (T9).
6. Excluir cliente mostra "removido com sucesso" mesmo quando o banco recusa (T16 + código).
7. A página pública diz "A empresa já foi avisada", e nada avisa (T19).

## 2. Exclusão e correção de erro, por situação

| Situação | Editar hoje | Excluir hoje | Como corrigir um erro | O que se perde ao excluir |
|---|---|---|---|---|
| Elaboração | Tudo | Sim | Editar | Orçamento, descritivo, revisões |
| Enviada com link aberto | **Tudo (não deveria)** | Sim | Editar direto ou "Revisar" | + link (o cliente vê "link inválido") |
| Aprovada sem contrato | Bloqueado na tela | Sim | "Revisar proposta" | + **prova do aceite** |
| Aprovada, contrato Minuta/Emitido | Proposta travada; contrato editável | Proposta não; contrato sim | Editar contrato, ou excluir contrato → Revisar | Cláusulas negociadas |
| Contrato Assinado | **Valor/objeto editáveis**; cláusulas travadas na tela | Contrato **sim** | Voltar a Minuta (desanexa o PDF) | Contrato, cláusulas, número (reaproveitado) |
| Assinado com obra | Igual | Contrato **sim** (a proposta depois, só pelo banco) | Aditivo | Obra fica sem contrato e não recebe mais aditivo; apagando a proposta, `proposta_id` = null |

Não existe "Cancelada" nem "Distratado": o único jeito de tirar um erro da frente é apagar, e apagar não deixa rastro. "Rejeitada" serve para proposta, mas obriga um motivo de recusa que não descreve "criei errado".

## 3. Achados por etapa

### 3.1 Cliente

| # | Gravidade | Onde | Achado | Correção |
|---|---|---|---|---|
| C1 | Alta | Tela | `ClientesTab.tsx:400` mostra "Cliente removido com sucesso" sem esperar o banco. Cliente com proposta: aparece sucesso **e** o erro cru de chave estrangeira, e a ficha pula para outro (T16). | `onDeleteCliente` devolver `boolean`; antes, avisar "tem N propostas / N obras". |
| C2 | Alta | Tela | `ClientesTab.tsx:223` chama `onAddCliente` sem `await`: fecha o formulário e mostra sucesso mesmo se falhar; o que foi digitado se perde. | Mesmo padrão da edição, que já faz certo. |
| C3 | Média | Tela + Banco | Aceita cliente repetido e CNPJ "123" (T1). Não há unicidade nem validação de CPF/CNPJ no cadastro (o aceite público valida CPF). | Validar quando preenchido; índice único parcial sobre os dígitos (hoje há 0 duplicados, entra sem limpeza). |
| C4 | Baixa | Banco | Excluir cliente apaga as linhas de `cliente_documentos` em cascata; os arquivos ficam órfãos no bucket. A confirmação não cita os documentos. | Avisar a contagem e remover os arquivos, ou recusar se houver documento. |
| C5 | Baixa | Tela | Não dá para cadastrar cliente de dentro de "Nova proposta"; é preciso sair para a aba Clientes. | Botão "Novo cliente" no passo 1. |

### 3.2 Proposta e orçamento

| # | Gravidade | Onde | Achado | Correção |
|---|---|---|---|---|
| P1 | **Crítica** | Tela | Duplicar: `fn_duplicar_proposta` não copia `itens_proposta_composicao`. Os pesos por natureza são recalculados sem ela, então "só mão de obra" passa a incluir o material (T17: 40 → 100, HH 2 → 0). | Copiar a composição junto. |
| P2 | Média | Tela | A cópia também perde equipe/duração/início dos grupos, a apresentação do documento e o "BDI visível no PDF" (volta para visível, T2). | Incluir as colunas na função. |
| P3 | **Alta** | Tela | Excluir proposta aceita apaga `proposta_links` e revisões em cascata (T13). A confirmação não fala do aceite. Vale também para Enviada e Rejeitada (histórico comercial). | RPC `proposta_excluir`: recusa se houver link respondido ou status Aprovada. Para o resto, exclusão lógica (`excluida_em`). |
| P4 | Média | Tela | O número da última proposta ou contrato excluído é **reaproveitado** (T12, T14). O cliente pode ter em mãos o PDF antigo com o mesmo PROP-2026-008. O comentário em `fn_proximo_numero_proposta` promete o contrário, o que só vale se o excluído não for o último. | Tabela de sequência por ano (como `catalogo_sequencia`), ou exclusão lógica, que resolve P3 e P4 juntos. |
| P5 | Média | Banco | Proposta aprovada aceita mudar item (220 → 5500, T6) e status vai e volta sem envio (T7); com o contrato excluído, a reabertura também passa (T10). O bloqueio e a máquina de estados são só da interface. | Trigger: itens/seções/grupos só mudam em Elaboração; transições permitidas explícitas. |
| P6 | Média | Banco | `updateStatus` grava sem conferir o status anterior. Se o cliente aceita pelo link enquanto alguém está com a tela antiga em "Enviada", um "Encerrar negociação" ou "Revisar" sobrescreve o aceite. | `.eq('status', anterior)` e contar linhas. |

### 3.3 Envio e link de aceite

| # | Gravidade | Onde | Achado | Correção |
|---|---|---|---|---|
| E1 | **Alta** | Tela | Enviada continua editável (`DetalheProposta.tsx:185`). O link só cai se o **total** mudar ou houver revisão. Mudar descrição, quantidades que somam igual, prazo, descritivo ou cliente mantém o link "aberta" (T3). O contrato nasce do texto **atual**, não do aceito. | Travar Enviada (tela e trigger de P5). Alterar só via "Revisar", que já revoga o link. **Não** resolver comparando `updated_at`: o próprio `proposta_link_criar` atualiza a proposta depois de criar o link e todo link nasceria "substituído". O trigger de trava precisa liberar `status`, `data_envio`, `motivo_rejeicao`, `apresentacao_documento`, `bdi_visivel_pdf` e o `valor_estimado` escrito por `fn_sync_valor_proposta`. Proposta vencida passa a exigir "Revisar" para mudar a validade. |
| E2 | **Alta** | Tela | "A empresa já foi avisada" (`PaginaAceite.tsx:51` e `PaginaAditivo.tsx:48`) é falso: nada grava notificação nem envia mensagem (T19). Só se descobre abrindo a proposta. | Gravar em `notificacoes` na RPC, ou tirar a frase. |
| E3 | ~~Alta~~ Não se confirmou | Banco (API) | **Correção em 13/dez:** a função interna `proposta_hh_por_item` confere o papel e já recusava o anônimo. O teste T5 estava errado (rodou como visitante sem limpar a identidade do admin). | Só defesa em camada: `revoke execute` de `anon` (feito). |
| E4 | Baixa | Público | Qualquer pessoa com o link aceita, com qualquer sequência de 11 ou 14 dígitos; o servidor não valida o CPF nem compara com o cliente (T4). | Validar dígito no banco; registrar e **sinalizar** divergência, sem bloquear (em CNPJ, quem assina tem CPF próprio). |
| E5 | Baixa | Banco | A validade do link é copiada na criação; mudar a validade da proposta depois não o afeta. IP vem de `x-forwarded-for`, que é forjável. | Resolvido junto com E1; tratar IP como indício. |

### 3.4 Aprovação e contrato

| # | Gravidade | Onde | Achado | Correção |
|---|---|---|---|---|
| A1 | **Alta** | Tela | Proposta sem item, sem valor e de cliente sem CPF vira contrato de **R$ 0,00** (T15; pela tela: "Marcar como enviada" → "Cliente aprovou"). O aviso "Antes de enviar" não impede nada. | Exigir valor > 0 para Aprovada/gerar contrato; CPF/CNPJ e endereço para sair de Minuta. |
| A2 | Média | Tela | O documento omite em silêncio CNPJ e endereço que faltam. | Listar as pendências no passo Contrato. |
| A3 | Média | Tela | "Cliente aprovou" manual não registra quem, quando nem como. | `aprovada_em`, `aprovada_por`, forma do aceite. |
| A4 | Média | Tela | O contrato lê cliente e timbre ao vivo: reimprimir depois de editar o cadastro muda as partes de um documento assinado. O PDF anexado é a proteção. | Gravar a qualificação no contrato ao emitir. |

### 3.5 Assinatura

| # | Gravidade | Onde | Achado | Correção |
|---|---|---|---|---|
| S1 | **Crítica** | Tela | Lixeira em contrato Assinado/Encerrado, sem nenhuma condição (`DetalheContrato.tsx:121`); a política de DELETE não olha status. Funciona com obra criada (T11, T18). Os aditivos perdem o vínculo (`contrato_id` = null) e a obra não recebe novos, porque o quadro só aparece sob contrato assinado. | RPC `contrato_excluir` que recusa Assinado, Encerrado e com obra; remover a política de DELETE (padrão que o projeto já usa em insumo, conta e centro). |
| S2 | **Crítica** | Tela | Com obra em andamento dá para voltar o contrato a Minuta, o que desanexa o PDF (T18). A trava "obra só com contrato assinado" só age na criação da obra. | Trigger: recusar saída de Assinado quando houver obra. |
| S3 | **Alta** | Tela | Botão "Editar" ativo em contrato assinado (`DetalheContrato.tsx:118`): altera valor, objeto, prazo, multa (T9). Cláusulas só estão travadas na tela. | Esconder o botão e criar trigger que congele contrato e cláusulas quando Assinado/Encerrado. |
| S4 | Média | Banco | Marcar como assinado aceita um caminho de arquivo que não existe (T8). | Conferir em `storage.objects`. Atenção: `supabase/tests/fluxo_ponta_a_ponta.sql:111` usa `'teste.pdf'` e terá de ser ajustado. |
| S5 | Baixa | Dado | Há 1 contrato "Assinado" sem PDF (anterior à obrigatoriedade; o trigger o deixa passar). | Anexar o PDF. |
| S6 | Baixa | Tela | Excluir contrato e substituir arquivo usam `confirm()` nativo; o resto do app usa o diálogo próprio. | Usar `useFeedback().confirm`. |

## 4. Código

- **Regra só na interface.** Bloqueio por status existe em `DetalheProposta`, `DetalheContrato` e `PropostasTab`, mas não no banco. É a raiz de P5, E1, S2 e S3.
- **Checagem de exclusão no cliente.** `propostasService.remove` consulta projetos e contratos antes do delete (duas idas, sem atomicidade). A RPC de P3 substitui.
- **Modalidade em duas gravações** (coluna e seção do descritivo): se a segunda falha, o valor muda e o texto ao cliente não. Uma RPC resolve.
- **Falta teste** para os caminhos de exclusão, duplicação e congelamento. Os achados T1–T19 viram asserções diretas em `supabase/tests/`.

## 5. Ordem sugerida

1. **Parar a perda de dado:** S1, S2, P3 (só as RPCs que recusam a exclusão, e o trigger de saída de Assinado).
2. **Parar documento errado:** P1 (+P2), E1 (+P5), S3.
3. **Tela que mente:** C1, C2, E2.
4. **Segurança e higiene:** E3, A1, P6, C3.
5. **Depois:** exclusão lógica/"Cancelada" (resolve P4), A3, A4, restantes.

Os itens 1 a 4 são uma migração de funções e triggers mais ajustes pontuais em cinco ou seis telas. O único que pede decisão sua é o 5: se propostas erradas devem sumir ou ficar guardadas como canceladas.

## Feito em 13/dez/2026

Migração `20261213210002_travas_contrato_assinado_proposta_aceita.sql`, aplicada no banco e verificada em 11 cenários desfeitos ao final. As tabelas acima descrevem o estado **anterior** a ela.

- **S2 fechado:** contrato com obra não deixa de ser assinado.
- **S1 em parte:** contrato assinado não se exclui direto, e com obra não se exclui de jeito nenhum. Sem obra, ainda dá para voltar a Minuta (desanexa o PDF, que fica órfão no bucket) e então excluir: é o caminho de correção de erro.
- **P3 em parte:** proposta respondida pelo link nunca se exclui. Aprovada manualmente e sem contrato ainda pode ser revisada (volta a Elaboração) e então excluída. A exclusão lógica segue no item 5.
- **Obra criada por engano:** excluir a obra, voltar o contrato a Minuta, excluir o contrato.
- **S3** foi fechado depois (abaixo).
- Os arquivos de `supabase/tests/` não foram rodados depois da migração (não há `psql` neste ambiente).

Migração `20261213225802_duplicacao_completa_e_trava_proposta_enviada.sql` (também aplicada):

- **P1 e P2 fechados:** duplicar leva composição, cronograma dos grupos, apresentação e "BDI visível". A cópia bateu com a origem em valor, preço, pesos, composição e grupo.
- **E1 fechado:** fora de Elaboração o banco recusa mudar itens, composição, grupos, descritivo e dados da proposta; a tela trava também a Enviada. Para mudar, "Revisar", que revoga o link. Orçamento de aditivo fica fora da trava. A migração `20261213230657_trava_valor_da_proposta.sql` trava também o valor, que o registro de revisão ainda gravava em proposta sem item.
- **P5 em parte:** o conteúdo está travado; as transições de status continuam livres no banco (P6 também aberto).

Migração do contrato assinado (também aplicada):

- **S3 fechado:** contrato assinado ou encerrado não muda de objeto, valor, prazo, condições, data de assinatura nem cláusulas; a tela desativa o "Editar". O aceite de aditivo continua somando valor e prazo (testado: 1.000 → 1.500, 30 → 35 dias). Trocar o PDF anexado continua permitido.

Telas:

- **C1 e C2 fechados:** cliente só aparece como cadastrado ou removido depois que o banco confirma; se recusar, o formulário fica aberto ou a ficha continua.
- **E2 fechado:** a frase "A empresa já foi avisada" saiu das duas páginas públicas. Continua sem haver notificação.

Segurança e higiene:

- **E3 não se confirmou** (ver a linha E3); o anônimo perdeu também a permissão de chamar a função.
- **A1 em parte:** contrato de R$ 0 não é gerado nem sai da Minuta. Exigir CPF/CNPJ e endereço para emitir continua aberto.
- **P6 fechado pela tela:** a mudança de status só grava se a proposta ainda está como a tela mostrava. O banco continua aceitando qualquer transição (P5).
- **C3 fechado:** CPF/CNPJ conferido quando preenchido (só o CNPJ numérico) e sem repetição no banco. Cliente sem documento pode repetir o nome.

Restante (migração `20261214000916_restante_do_relatorio.sql` + telas), verificado por `supabase/tests/fluxo_travas.sql`:

- **P5:** o banco só aceita as transições que a tela usa; com contrato não se revisa, com obra a situação não muda.
- **A1, A2:** para sair da Minuta o cliente precisa de CPF/CNPJ, logradouro e cidade; a tela diz o que falta.
- **A3:** data e forma da aprovação gravadas e mostradas em Datas. Aprovações anteriores ficam "Sem registro".
- **A4:** a qualificação das partes é gravada na emissão. Contratos já emitidos continuam lendo o cadastro.
- **S4, S6:** o PDF precisa existir no bucket; os `confirm()` nativos saíram.
- **P4:** número de proposta ou contrato excluído não volta.
- **E4, E5:** CPF/CNPJ do aceite conferido; documento diferente do cadastrado é sinalizado. E5 fecha com E1.
- **C4, C5:** excluir cliente avisa dos documentos e apaga os arquivos; dá para cadastrar cliente dentro de "Nova proposta".
- **Modalidade (§4):** se o texto não grava, a modalidade volta.

**Continua aberto:** S5 (anexar o PDF do CONT-2026-001, cujo cliente também está sem documento e endereço); aviso de resposta do cliente (nada lê `notificacoes`).

**"Cancelada"** (migração `20261214003522_situacao_cancelada.sql`, verificada por `supabase/tests/fluxo_cancelada.sql`): a proposta em Elaboração, Enviada ou Aprovada pode ser cancelada no passo Negociação, com motivo, se não tiver obra nem contrato encerrado. O contrato dela vira Cancelado junto. É definitivo (para retomar, duplica) e nenhum dos dois pode ser excluído; PDF, qualificação e data de aprovação ficam.

## 6. Fora do escopo

Aditivos, conversão em obra em si, financeiro, e o teste das telas logado. O verificador do Supabase também aponta `fn_encargos_totais` executável por anônimo, fora deste fluxo.

## Anexo: testes

| T | Cenário | Resultado |
|---|---|---|
| 1 | Dois clientes iguais, CNPJ "123" | Aceitos |
| 2 | Duplicar proposta com composição, grupo e apresentação | 0 linhas de composição; cronograma e apresentação perdidos |
| 3 | Com link aberto, mudar descrição, prazo e descritivo | Link segue "aberta" |
| 4 | Aceite anônimo com CPF 00000000000 | Aceito |
| 5 | Anônimo chama `proposta_hh_por_grupo` | **Refeito: recusado** (o resultado anterior era erro do teste) |
| 6 | Mudar quantidade em proposta Aprovada | Valor 220 → 5500 |
| 7 | Aprovada → Elaboração → Aprovada | Aceito |
| 8 | Assinar com arquivo inexistente | Aceito |
| 9 | Editar valor, objeto e cláusulas de contrato Assinado | Aceito |
| 10 | Reabrir proposta com contrato assinado | Aceito |
| 11 | Excluir contrato Assinado | Excluído |
| 12 | Gerar contrato de novo após excluir | Mesmo número |
| 13 | Excluir proposta aceita pelo link | Link e aceite apagados |
| 14 | Excluir a última proposta e criar outra | Mesmo número |
| 15 | Gerar contrato de proposta vazia | R$ 0,00 |
| 16 | Excluir cliente com proposta | Recusado pela chave estrangeira |
| 17 | Duplicar "só mão de obra" | Valor 40 → 100; HH 2 → 0 |
| 18 | Com obra: voltar a Minuta, excluir contrato, excluir proposta | Os três aceitos |
| 19 | Procurar notificação na resposta do link | Nenhuma |
