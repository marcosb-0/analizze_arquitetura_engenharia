import { CalendarDays } from 'lucide-react';
import type { Contrato, Proposta } from '../../types';
import { diasAte, formatarDataBR } from '../../lib/data';
import { Secao, Typography } from '../ui';

/** Os marcos da proposta. A data da aprovação não entra: o banco não a registra. */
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
      valor: dataEnvio ? formatarDataBR(dataEnvio) : status === 'Elaboração' ? 'Ainda não enviada' : 'Sem registro',
      detalhe: dias === null ? undefined : dias === 0 ? 'Aguardando resposta desde hoje' : `Aguardando resposta há ${dias} ${dias === 1 ? 'dia' : 'dias'}`,
    },
    {
      rotulo: 'Última revisão',
      valor: revisao ? formatarDataBR(revisao.data) : 'Sem revisões',
      detalhe: revisao && `Versão ${revisao.versao}`,
    },
    {
      rotulo: 'Contrato assinado',
      valor: contrato?.dataAssinatura ? formatarDataBR(contrato.dataAssinatura) : 'Ainda não assinado',
      detalhe: contrato && `Contrato ${contrato.numero}`,
    },
  ];

  return (
    <Secao icone={<CalendarDays size={16} />} titulo="Datas">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
