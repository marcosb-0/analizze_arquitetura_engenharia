import { CalendarDays } from 'lucide-react';
import type { Contrato, Proposta } from '../../types';
import { diasAte, formatarDataBR } from '../../lib/data';
import { Secao, Typography } from '../ui';

const FORMA = { manual: 'Registrada pela empresa', link: 'Aceite pelo link', aditivo: 'Aceite do aditivo' } as const;

/** Os marcos da proposta. */
export default function DatasProposta({ proposta, contrato }: { proposta: Proposta; contrato?: Contrato }) {
  const { dataCriacao, dataEnvio, status } = proposta;
  const revisao = proposta.revisoes.reduce<Proposta['revisoes'][number] | undefined>(
    (ultima, r) => (!ultima || r.versao > ultima.versao ? r : ultima), undefined);
  const dias = status === 'Enviada' && dataEnvio ? -(diasAte(dataEnvio) ?? 0) : null;

  const marcos = [
    // `created_at` é timestamptz: `new Date` converte para o dia local.
    { rotulo: 'Criada em', valor: dataCriacao ? new Date(dataCriacao).toLocaleDateString('pt-BR') : '—' },
    {
      rotulo: 'Primeiro envio',
      valor: dataEnvio ? formatarDataBR(dataEnvio) : status === 'Elaboração' ? 'Ainda não enviada' : 'Data não registrada',
      detalhe: dias === null ? undefined : dias === 0 ? 'Aguardando resposta desde hoje' : `Aguardando resposta há ${dias} ${dias === 1 ? 'dia' : 'dias'}`,
    },
    {
      rotulo: 'Última revisão',
      valor: revisao ? formatarDataBR(revisao.data) : 'Sem revisões',
      detalhe: revisao && `Versão ${revisao.versao}`,
    },
    {
      rotulo: 'Aprovada em',
      valor: proposta.aprovadaEm ? new Date(proposta.aprovadaEm).toLocaleDateString('pt-BR') : status === 'Aprovada' ? 'Data não registrada' : 'Não aprovada',
      detalhe: proposta.aprovacaoForma && FORMA[proposta.aprovacaoForma],
    },
    {
      rotulo: 'Contrato assinado',
      valor: contrato?.dataAssinatura ? formatarDataBR(contrato.dataAssinatura) : 'Ainda não assinado',
      detalhe: contrato && `Contrato ${contrato.numero}`,
    },
  ];

  return (
    <Secao icone={<CalendarDays size={16} />} titulo="Datas">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {marcos.map((m) => (
          <div key={m.rotulo}>
            <dt><Typography type="body-xs" color="muted">{m.rotulo}</Typography></dt>
            <dd>
              <Typography type="body-sm" weight="semibold" className="font-mono">{m.valor}</Typography>
              {m.detalhe && <Typography type="body-xs" color="muted">{m.detalhe}</Typography>}
            </dd>
          </div>
        ))}
      </dl>
    </Secao>
  );
}
