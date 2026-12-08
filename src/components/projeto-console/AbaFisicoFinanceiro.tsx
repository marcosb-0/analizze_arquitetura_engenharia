import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { LancamentoFinanceiro, Projeto } from '../../types';
import type { Role } from '../../lib/database.types';
import { curvaFisicoFinanceira, type Periodicidade } from '../../lib/fisicoFinanceiro';
import { formatBRL } from '../../lib/preco';
import { mensagemDeErro } from '../../lib/erros';
import { financeiroService } from '../../services/financeiroService';
import { comprasService, type PedidoCompra } from '../../services/comprasService';
import BlocoGrafico from '../indicadores/BlocoGrafico';
import { GraficoLinhas, type Serie } from '../indicadores/graficos';
import { SERIE } from '../indicadores/cores';
import type { DadosDaObra } from './useDadosDaObra';
import { Alternador, Aviso, FaixaKpis, Kpi, Secao, TableWrap, Td, Th } from '../ui';

/** Só admin e financeiro leem `lancamentos_financeiros`; para a gestão as colunas de caixa somem. */
const LE_CAIXA: Role[] = ['admin', 'financeiro'];

const pct = (v: number, total: number) => (total > 0 ? `${((v / total) * 100).toFixed(1).replace('.', ',')}%` : '—');

/**
 * Físico-financeiro da obra (plano-abertura-obra.md §7.5): previsto × medido por
 * período, a curva S e o caixa ao lado. A conta está em `lib/fisicoFinanceiro.ts`.
 */
export default function AbaFisicoFinanceiro({ projeto, dados, role }: {
  projeto: Projeto;
  dados: DadosDaObra;
  role?: Role;
}) {
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('mes');
  const leCaixa = !!role && LE_CAIXA.includes(role);
  const [lancamentos, setLancamentos] = useState<LancamentoFinanceiro[] | undefined>();
  const [erroCaixa, setErroCaixa] = useState<string | null>(null);
  const [pedidos, setPedidos] = useState<PedidoCompra[]>([]);

  useEffect(() => {
    let vivo = true;
    comprasService.daObra(projeto.id).then((p) => { if (vivo) setPedidos(p); }).catch(() => { if (vivo) setPedidos([]); });
    return () => { vivo = false; };
  }, [projeto.id]);

  // Custo orçado por insumo (custo de origem); desconhecido fica fora e é avisado.
  const custos = useMemo(() => dados.insumos.filter((i) => i.custoOrigem != null)
    .map((i) => ({ itemOrcamentoId: i.itemOrcamentoId, valor: i.quantidade * (i.custoOrigem ?? 0) })), [dados.insumos]);
  const semCusto = dados.insumos.length - custos.length;
  // Pedido emitido: o saldo ainda não recebido, na previsão de entrega (sem ela, na data do pedido).
  const compromissos = useMemo(() => pedidos
    .filter((p) => p.situacao === 'Emitido' || p.situacao === 'Recebido parcial')
    .map((p) => ({
      data: p.previsaoEntrega ?? p.data,
      valor: p.itens.reduce((s, i) => s + (i.quantidade - i.quantidadeRecebida) * (i.precoUnitario ?? 0), 0),
    })), [pedidos]);

  useEffect(() => {
    if (!leCaixa) return;
    let vivo = true;
    financeiroService.listLancamentosDaObra(projeto.id)
      .then((l) => { if (vivo) setLancamentos(l); })
      .catch((e) => { if (vivo) setErroCaixa(mensagemDeErro(e)); });
    return () => { vivo = false; };
  }, [leCaixa, projeto.id]);

  const curva = useMemo(() => curvaFisicoFinanceira({
    obra: { dataInicio: projeto.dataInicio, dataFim: projeto.dataFim },
    etapas: dados.etapas,
    itens: dados.itens,
    vinculos: dados.vinculos,
    medicoes: dados.medicoes,
    lancamentos,
    custos,
    compromissos,
    periodicidade,
  }), [projeto.dataInicio, projeto.dataFim, dados.etapas, dados.itens, dados.vinculos, dados.medicoes, lancamentos, custos, compromissos, periodicidade]);

  const { periodos, orcado, semEtapa, semData, temBase, custoOrcado } = curva;
  const caixa = leCaixa && lancamentos !== undefined;
  const ultimo = periodos.at(-1);
  const faturadoTotal = periodos.reduce((s, p) => s + p.faturado, 0);
  const custoTotal = periodos.reduce((s, p) => s + p.custo, 0);
  const comprometidoTotal = periodos.reduce((s, p) => s + p.comprometido, 0);
  const seriesCusto: Serie<(typeof periodos)[number]>[] = [
    { chave: 'custoPrevistoAcum', rotulo: 'Custo orçado', cor: SERIE.outros, tracejada: true },
    { chave: 'desembolsoAcum', rotulo: caixa ? 'Lançado + pedidos em aberto' : 'Pedidos em aberto', cor: SERIE.terciaria },
    ...(caixa ? [{ chave: 'custoAcum' as const, rotulo: 'Custo lançado', cor: SERIE.primaria }] : []),
  ];

  const series: Serie<(typeof periodos)[number]>[] = [
    { chave: 'previstoAcum', rotulo: temBase ? 'Previsto (linha de base)' : 'Previsto', cor: SERIE.outros, tracejada: true },
    ...(temBase ? [{ chave: 'previstoAtualAcum' as const, rotulo: 'Previsto (cronograma atual)', cor: SERIE.terciaria, tracejada: true }] : []),
    { chave: 'medidoAcum', rotulo: 'Medido', cor: SERIE.primaria },
  ];

  return (
    <div className="space-y-6 text-left">
      <FaixaKpis colunas={caixa ? 4 : 2}>
        <Kpi rotulo="Orçado" valor={formatBRL(orcado)} detalhe="Valor de venda dos itens da obra" />
        <Kpi rotulo="Medido acumulado" valor={formatBRL(ultimo?.medidoAcum ?? 0)} detalhe={`${pct(ultimo?.medidoAcum ?? 0, orcado)} do orçado`} />
        {caixa && <Kpi rotulo="Faturado" valor={formatBRL(faturadoTotal)} detalhe="Receitas lançadas para a obra" />}
        {caixa && <Kpi rotulo="Custo lançado" valor={formatBRL(custoTotal)} detalhe="Despesas lançadas para a obra" />}
      </FaixaKpis>
      <FaixaKpis colunas={2}>
        <Kpi rotulo="Custo orçado" valor={formatBRL(custoOrcado)} detalhe={`Custo de origem dos insumos · ${pct(custoOrcado, orcado)} da venda`} />
        <Kpi rotulo="Pedidos em aberto" valor={formatBRL(comprometidoTotal)} detalhe="Saldo dos pedidos emitidos ainda não recebido" />
      </FaixaKpis>

      {(semEtapa > 0 || semData > 0) && (
        <Aviso tom="atencao" icone={<AlertTriangle size={14} />}>
          <span className="text-sm">
            {semEtapa > 0 && <>{formatBRL(semEtapa)} ({pct(semEtapa, orcado)}) do orçado não tem etapa datada e foi repartido linear pelo prazo da obra. Vincule os itens às etapas no Cronograma para o previsto seguir o planejamento. </>}
            {semData > 0 && <>{formatBRL(semData)} ficou fora do previsto: a obra não tem data de início e fim.</>}
          </span>
        </Aviso>
      )}
      {semCusto > 0 && (
        <Aviso tom="atencao" icone={<AlertTriangle size={14} />}>
          <span className="text-sm">{semCusto} insumo(s) da obra sem custo de origem conhecido ficaram fora do custo orçado.</span>
        </Aviso>
      )}
      {erroCaixa && <Aviso tom="negativo">Não foi possível carregar os lançamentos da obra: {erroCaixa}</Aviso>}

      <BlocoGrafico
        titulo="Curva S"
        descricao="Previsto e medido acumulados. Medido pelos boletins aprovados, na data da medição."
        vazio={periodos.length ? null : 'Sem etapas datadas, datas da obra ou medições para desenhar a curva.'}
        acoes={(
          <Alternador
            rotulo="Período"
            valor={periodicidade}
            onTrocar={setPeriodicidade}
            opcoes={[{ id: 'mes', rotulo: 'Mensal' }, { id: 'semana', rotulo: 'Semanal' }]}
          />
        )}
        tabela={{
          colunas: ['Período', 'Previsto acumulado', 'Medido acumulado'],
          linhas: periodos.map((p) => [p.rotulo, formatBRL(p.previstoAcum), formatBRL(p.medidoAcum)]),
        }}
      >
        {(tamanho) => (
          <GraficoLinhas dados={periodos} categoria="rotulo" series={series} tamanho={tamanho} formatar={formatBRL}
            formatarEixo={(v) => `${Math.round(v / 1000)} mil`} />
        )}
      </BlocoGrafico>

      <BlocoGrafico
        titulo="Desembolso"
        descricao="Custo orçado acumulado, pelas mesmas etapas da venda, contra o que já saiu e o que já está pedido."
        vazio={periodos.length && (custoOrcado > 0 || comprometidoTotal > 0 || custoTotal > 0) ? null : 'Sem custo orçado, pedidos ou despesas para desenhar a curva.'}
        tabela={{
          colunas: ['Período', 'Custo orçado acumulado', ...(caixa ? ['Custo lançado acumulado'] : []), 'Com pedidos em aberto'],
          linhas: periodos.map((d) => [d.rotulo, formatBRL(d.custoPrevistoAcum), ...(caixa ? [formatBRL(d.custoAcum)] : []), formatBRL(d.desembolsoAcum)]),
        }}
      >
        {(tamanho) => (
          <GraficoLinhas dados={periodos} categoria="rotulo" series={seriesCusto} tamanho={tamanho} formatar={formatBRL}
            formatarEixo={(v) => `${Math.round(v / 1000)} mil`} />
        )}
      </BlocoGrafico>

      {periodos.length > 0 && (
        <Secao titulo="Por período" descricao="O previsto do período fecha, no último acumulado, exatamente no orçado.">
          <TableWrap>
              <thead>
                <tr>
                  <Th>Período</Th>
                  <Th align="right">Previsto</Th>
                  <Th align="right">Previsto acum.</Th>
                  <Th align="right">Medido</Th>
                  <Th align="right">Medido acum.</Th>
                  <Th align="right">% medido</Th>
                  {caixa && <Th align="right">Faturado</Th>}
                  <Th align="right">Custo orçado</Th>
                  <Th align="right">Pedidos em aberto</Th>
                  {caixa && <Th align="right">Custo lançado</Th>}
                </tr>
              </thead>
              <tbody>
                {periodos.map((p) => (
                  <tr key={p.chave}>
                    <Td>{p.rotulo}</Td>
                    <Td align="right" mono>{formatBRL(p.previsto)}</Td>
                    <Td align="right" mono>{formatBRL(p.previstoAcum)}</Td>
                    <Td align="right" mono>{formatBRL(p.medido)}</Td>
                    <Td align="right" mono>{formatBRL(p.medidoAcum)}</Td>
                    <Td align="right" mono>{pct(p.medidoAcum, orcado)}</Td>
                    {caixa && <Td align="right" mono>{formatBRL(p.faturado)}</Td>}
                    <Td align="right" mono>{formatBRL(p.custoPrevisto)}</Td>
                    <Td align="right" mono>{formatBRL(p.comprometido)}</Td>
                    {caixa && <Td align="right" mono>{formatBRL(p.custo)}</Td>}
                  </tr>
                ))}
              </tbody>
          </TableWrap>
        </Secao>
      )}
    </div>
  );
}
