import { useMemo } from 'react';
import { FaixaKpis } from '../../ui';
import { quadroFinanceiro, quadroMedicoes, quadroObras } from '../../../lib/indicadores/calculos';
import { dinheiro, dinheiroCurto, inteiro, percentual, plural } from '../../../lib/indicadores/formato';
import KpiBI from '../KpiBI';
import type { ContextoVisao } from '../contexto';

/**
 * Visão geral: até quatro números, cada um levando à sua categoria. Os gráficos
 * moram nas categorias; a fila "Precisa de você" fica acima dos filtros
 * (`PainelIndicadores`). Mesma função de cálculo e mesmo escopo das categorias.
 */
export default function VisaoGeral(ctx: ContextoVisao) {
  const { dados, projetos, resumos, escopo, hoje, acesso, comparar, rotuloAnterior } = ctx;
  const obras = useMemo(() => quadroObras(projetos, resumos, escopo), [projetos, resumos, escopo]);
  const fin = useMemo(() => quadroFinanceiro(dados, escopo, hoje), [dados, escopo, hoje]);
  const med = useMemo(() => quadroMedicoes(dados, escopo), [dados, escopo]);

  return (
    <FaixaKpis colunas={acesso.razao ? 4 : 3}>
      <KpiBI
        rotulo="Obras em execução"
        valor={inteiro(obras.emExecucao)}
        detalhe={`De ${plural(obras.obras.length, 'obra', 'obras')} no recorte`}
        onClick={() => ctx.irPara('obras')}
      />
      <KpiBI
        rotulo="Avanço físico médio"
        valor={percentual(obras.avancoMedio)}
        detalhe={obras.obrasComCronograma > 0 ? `${plural(obras.obrasComCronograma, 'obra', 'obras')} com cronograma` : 'Nenhuma obra com cronograma'}
        onClick={() => ctx.irPara('obras')}
      />
      {acesso.valores ? (
        <KpiBI
          rotulo="Medido no período"
          valor={dinheiroCurto(fin.medido.atual)}
          titulo={dinheiro(fin.medido.atual)}
          comparado={comparar ? fin.medido : null}
          sentido="alta-boa"
          rotuloAnterior={rotuloAnterior}
          onClick={() => ctx.irPara(acesso.razao ? 'financeiro' : 'medicoes')}
        />
      ) : (
        <KpiBI
          rotulo="Boletins aprovados"
          valor={inteiro(med.aprovadas.atual)}
          comparado={comparar ? med.aprovadas : null}
          sentido="alta-boa"
          rotuloAnterior={rotuloAnterior}
          onClick={() => ctx.irPara('medicoes')}
        />
      )}
      {acesso.razao && (
        <KpiBI
          rotulo="Recebido no período"
          valor={dinheiroCurto(fin.recebido.atual)}
          titulo={dinheiro(fin.recebido.atual)}
          comparado={comparar ? fin.recebido : null}
          sentido="alta-boa"
          rotuloAnterior={rotuloAnterior}
          detalhe={`A receber: ${dinheiroCurto(fin.aReceber)}`}
          onClick={() => ctx.irPara('financeiro')}
        />
      )}
    </FaixaKpis>
  );
}
