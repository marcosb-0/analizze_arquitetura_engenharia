import { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { Aviso, FaixaKpis, FileiraPilulas, Pilula } from '../../ui';
import { quadroProdutividade, type MetaDoItem } from '../../../lib/indicadores/calculos';
import { decimal, inteiro, percentual, plural } from '../../../lib/indicadores/formato';
import BlocoGrafico from '../BlocoGrafico';
import KpiBI from '../KpiBI';
import TabelaBI, { type ColunaBI } from '../TabelaBI';
import { GraficoBarras } from '../graficos';
import { SERIE } from '../cores';
import { GRADE_GRAFICOS, rolarPara, type ContextoVisao } from '../contexto';

const ID_TABELA = 'bi-produtividade-metas';

/**
 * Produtividade: o que foi PRODUZIDO (quantidade aprovada nas etapas com meta
 * em m², m³, un…) e o que foi ENTREGUE na pauta (tarefas concluídas).
 *
 * A produção nunca é somada entre unidades — 30 m² + 5 m³ não é 35 de nada.
 * O gráfico mostra uma unidade por vez, escolhida nas pílulas.
 */
export default function VisaoProdutividade(ctx: ContextoVisao) {
  const { dados, tarefas, escopo, comparar, rotuloAnterior, nomeObra } = ctx;
  const q = useMemo(() => quadroProdutividade(dados, tarefas, escopo), [dados, tarefas, escopo]);
  const [unidadeEscolhida, setUnidade] = useState<string | null>(null);
  const unidade = unidadeEscolhida && q.unidades.includes(unidadeEscolhida) ? unidadeEscolhida : q.unidades[0] ?? null;

  const producao = unidade ? q.producao[unidade].map((b) => ({ rotulo: b.balde.rotulo, quantidade: b.quantidade })) : [];
  const tarefasSerie = q.tarefasPorBalde.map((b) => ({ rotulo: b.balde.rotulo, concluidas: b.concluidas }));

  const colunas: ColunaBI<MetaDoItem>[] = [
    { id: 'item', titulo: 'Item', render: (m) => m.item.descricao, ordenar: (m) => m.item.descricao, csv: (m) => m.item.descricao },
    { id: 'obra', titulo: 'Obra', render: (m) => nomeObra(m.item.projetoId), ordenar: (m) => nomeObra(m.item.projetoId), csv: (m) => nomeObra(m.item.projetoId) },
    { id: 'unidade', titulo: 'Unidade', render: (m) => m.item.unidade ?? '—', ordenar: (m) => m.item.unidade ?? '', csv: (m) => m.item.unidade },
    { id: 'prevista', titulo: 'Contratada', align: 'right', render: (m) => decimal(m.item.quantidade ?? 0), ordenar: (m) => m.item.quantidade ?? 0, csv: (m) => m.item.quantidade },
    { id: 'executada', titulo: 'Executada', align: 'right', render: (m) => decimal(m.executada), ordenar: (m) => m.executada, csv: (m) => m.executada },
    { id: 'pct', titulo: 'Execução', align: 'right', render: (m) => percentual(m.percentual), ordenar: (m) => m.percentual, csv: (m) => m.percentual },
    { id: 'periodo', titulo: 'No período', align: 'right', render: (m) => decimal(m.noPeriodo), ordenar: (m) => m.noPeriodo, csv: (m) => m.noPeriodo },
    { id: 'ritmo', titulo: 'Ritmo (por dia)', align: 'right', render: (m) => decimal(m.ritmo), ordenar: (m) => m.ritmo, csv: (m) => m.ritmo },
  ];

  return (
    <div className="space-y-5">
      <FaixaKpis colunas={4}>
        <KpiBI
          rotulo="Boletins aprovados"
          valor={inteiro(q.boletinsAprovados.atual)}
          comparado={comparar ? q.boletinsAprovados : null}
          sentido="alta-boa"
          rotuloAnterior={rotuloAnterior}
          detalhe="Medições com data no período"
          onClick={() => ctx.irPara('medicoes')}
        />
        <KpiBI
          rotulo="Execução das metas"
          valor={percentual(q.execucaoMetas)}
          detalhe={q.metas.length > 0 ? `Média de ${plural(q.metas.length, 'item', 'itens')} com quantidade` : 'Nenhum item com quantidade'}
          onClick={() => rolarPara(ID_TABELA)}
        />
        <KpiBI
          rotulo="Tarefas concluídas"
          valor={inteiro(q.tarefasConcluidas.atual)}
          comparado={comparar ? q.tarefasConcluidas : null}
          sentido="alta-boa"
          rotuloAnterior={rotuloAnterior}
        />
        <KpiBI
          rotulo="Tarefas no prazo"
          valor={percentual(q.tarefasNoPrazo)}
          detalhe={q.tarefasNoPrazo === null ? 'Nenhuma concluída com prazo no período' : 'Concluídas até o prazo ÷ concluídas com prazo'}
        />
      </FaixaKpis>

      <div className={GRADE_GRAFICOS}>
        <BlocoGrafico
          titulo={unidade ? `Produção aprovada (${unidade})` : 'Produção aprovada'}
          descricao="Quantidade medida nas etapas com meta, por data do boletim aprovado."
          vazio={unidade ? null : 'Nenhuma produção quantitativa aprovada no período.'}
          acoes={q.unidades.length > 1 ? (
            <FileiraPilulas rotulo="Unidade">
              {q.unidades.map((u) => <Pilula key={u} ativo={u === unidade} onClick={() => setUnidade(u)}>{u}</Pilula>)}
            </FileiraPilulas>
          ) : undefined}
          tabela={{ colunas: ['Período', `Quantidade (${unidade ?? ''})`], linhas: producao.map((p) => [p.rotulo, decimal(p.quantidade)]) }}
        >
          {(tamanho) => (
            <GraficoBarras
              dados={producao}
              categoria="rotulo"
              tamanho={tamanho}
              formatar={(v) => `${decimal(v)} ${unidade}`}
              formatarEixo={(v) => decimal(v, 1)}
              series={[{ chave: 'quantidade', rotulo: 'Quantidade', cor: SERIE.primaria }]}
            />
          )}
        </BlocoGrafico>

        <BlocoGrafico
          titulo="Tarefas concluídas"
          descricao="Pela data em que cada tarefa foi para Concluída."
          vazio={q.tarefasConcluidas.atual > 0 ? null : 'Nenhuma tarefa concluída no período.'}
          tabela={{ colunas: ['Período', 'Concluídas'], linhas: tarefasSerie.map((t) => [t.rotulo, t.concluidas]) }}
        >
          {(tamanho) => (
            <GraficoBarras
              dados={tarefasSerie}
              categoria="rotulo"
              tamanho={tamanho}
              formatar={(v) => plural(v, 'tarefa', 'tarefas')}
              formatarEixo={inteiro}
              contagem
              series={[{ chave: 'concluidas', rotulo: 'Concluídas', cor: SERIE.primaria }]}
            />
          )}
        </BlocoGrafico>
      </div>

      <TabelaBI
        id={ID_TABELA}
        titulo="Metas quantitativas por item"
        descricao="Executado acumulado (posição) e o que foi produzido no período."
        linhas={q.metas}
        colunas={colunas}
        chave={(m) => m.item.id}
        onAbrir={(m) => ctx.abrirObra(m.item.projetoId)}
        rotuloAbrir={(m) => `Abrir obra ${nomeObra(m.item.projetoId)}`}
        arquivo={`produtividade_${escopo.intervalo.de}_${escopo.intervalo.ate}.csv`}
        vazio="Nenhum item do recorte tem quantidade (m², m³, un). Informe unidade e quantidade no orçamento da obra."
        ordemInicial={{ coluna: 'periodo', direcao: 'desc' }}
      />

      <Aviso tom="informativo" icone={<Info size={16} />}>
        <b>Produtividade da equipe em homem-hora ainda não é medida.</b> A chamada diária registra presença por pessoa,
        mas não em qual obra ou etapa ela trabalhou — sem isso não há HH realizado para comparar com o HH previsto da composição.
        Para medir, a presença precisaria registrar a obra (e, idealmente, a etapa) do dia.
      </Aviso>
    </div>
  );
}
