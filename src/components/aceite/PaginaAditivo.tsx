import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { aditivosService, DocumentoAditivo, LinkAditivo } from '../../services/aditivosService';
import { urlPublica } from '../../services/empresaConfigService';
import { mensagemDeErro } from '../../lib/erros';
import { formatarDataBR } from '../../lib/data';
import { formatBRL } from '../../lib/preco';
import Spinner from '../Spinner';
import { Centro, Resposta } from './RespostaCliente';
import { Aviso, Button, Titulo, Typography } from '../ui';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const qtd = (n?: number) => (n == null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: 4 }));
const sinal = (n: number, f: (n: number) => string) => (n > 0 ? `+${f(n)}` : n < 0 ? `−${f(-n)}` : f(0));

const AVISO_FECHADO: Record<string, string> = {
  desatualizada: 'A obra mudou depois que este aditivo foi enviado. Peça à empresa uma versão atualizada.',
  expirada: 'O prazo para responder este aditivo terminou. Fale com a empresa.',
  encerrada: 'Este aditivo não está mais aberto para resposta.',
};

/**
 * Página pública do aditivo (§7.3): `/aditivo/<token>`, sem login. O papel foi
 * montado no banco no envio e só leva preço de venda. Aceitar aplica o aditivo
 * à obra e ao contrato; o banco confere que nada mudou desde o envio.
 */
export default function PaginaAditivo({ token }: { token: string }) {
  const [link, setLink] = useState<LinkAditivo | null | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    aditivosService
      .ler(token)
      .then((l) => { setLink(l); setErro(null); })
      .catch((e) => setErro(mensagemDeErro(e)));
  }, [token]);
  useEffect(carregar, [carregar]);

  if (erro) return <Centro><Aviso tom="negativo" acoes={<Button variante="secundario" onClick={carregar}>Tentar novamente</Button>}>Não foi possível abrir o aditivo: {erro}</Aviso></Centro>;
  if (link === undefined) return <Centro><div role="status" className="flex items-center gap-2 text-sm text-slate-500"><Spinner size={16} /> Abrindo o aditivo…</div></Centro>;
  if (link === null) return <Centro><Aviso tom="negativo">Link inválido. Confira se o endereço foi copiado inteiro.</Aviso></Centro>;

  const { documento: d, situacao } = link;
  return (
    <main className="min-h-dvh bg-slate-50 py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-4">
        {situacao === 'aceita' && (
          <Aviso tom="positivo" icone={<CheckCircle2 size={14} />}>Aditivo aceito por {link.aceiteNome} em {quando(link.respondidoEm!)}. A empresa já foi avisada.</Aviso>
        )}
        {situacao === 'recusada' && <Aviso tom="negativo" icone={<XCircle size={14} />}>Aditivo recusado em {quando(link.respondidoEm!)}. Obrigado pela resposta.</Aviso>}
        {AVISO_FECHADO[situacao] && <Aviso tom="atencao">{AVISO_FECHADO[situacao]}</Aviso>}
        <FolhaAditivo d={d} />
        {situacao === 'aberta' && (
          <Resposta oQue={`o aditivo nº ${d.numero}`} documento="o aditivo" responder={(r) => aditivosService.responder(token, r)} onRespondida={carregar} />
        )}
      </div>
    </main>
  );
}

function FolhaAditivo({ d }: { d: DocumentoAditivo }) {
  const e = d.empresa;
  return (
    <div data-ilha="clara" className="bg-superficie rounded-superficie shadow-cartao p-4 sm:p-8 text-slate-800 space-y-5">
      <div className="flex justify-between items-start gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          {e?.logoPath && <img src={urlPublica(e.logoPath)} alt={`Logotipo de ${e.razaoSocial}`} className="h-14 w-auto max-w-[160px] object-contain shrink-0" />}
          <div className="min-w-0">
            <Titulo papel="cartao">{e?.razaoSocial}</Titulo>
            <Typography type="body-sm" color="muted">{[e?.cnpj && `CNPJ: ${e.cnpj}`, e?.crea && `CREA: ${e.crea}`].filter(Boolean).join(' · ')}</Typography>
            {e?.endereco && <Typography type="body-sm" color="muted">{e.endereco}</Typography>}
          </div>
        </div>
        <div className="text-right shrink-0">
          <Titulo papel="item" como="h1">Aditivo nº {d.numero}</Titulo>
          <Typography type="body-sm" color="muted">Emissão: {formatarDataBR(d.emitidoEm)}</Typography>
        </div>
      </div>

      <div className="space-y-1">
        <Typography type="body-sm">Obra: <strong>{[d.obra.codigo, d.obra.nome].filter(Boolean).join(' · ')}</strong></Typography>
        {d.cliente && <Typography type="body-sm">Cliente: <strong>{d.cliente}</strong></Typography>}
        {d.contrato && <Typography type="body-sm">Contrato: <strong>{d.contrato.numero}</strong></Typography>}
        <Typography type="body-sm">Motivo: {d.motivo}</Typography>
      </div>

      {d.linhas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left">
                <th scope="col" className="py-2 pr-2">Item</th>
                <th scope="col" className="py-2 px-2 text-right">Quantidade</th>
                <th scope="col" className="py-2 px-2 text-right">Variação</th>
                <th scope="col" className="py-2 pl-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {d.linhas.map((l, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2 pr-2">{l.descricao}{l.novo && <span className="text-slate-500"> (item novo)</span>}</td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{l.novo ? '—' : `${qtd(l.quantidadeAntes)} ${l.unidade ?? ''}`}</td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">{l.quantidadeDelta == null ? '—' : `${sinal(l.quantidadeDelta, qtd)} ${l.unidade ?? ''}`}</td>
                  <td className="py-2 pl-2 text-right font-mono whitespace-nowrap">{sinal(l.valorDelta, formatBRL)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-2 pr-2 text-right font-semibold">Variação do valor</td>
                <td className="py-2 pl-2 text-right font-mono font-semibold whitespace-nowrap">{sinal(d.valorDelta, formatBRL)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {d.contrato && (
          <div className="rounded-lg border border-slate-200 p-3">
            <Typography type="body-xs" color="muted">Valor do contrato</Typography>
            <Typography type="body-sm">{formatBRL(d.contrato.valorAntes)} → <strong>{formatBRL(d.contrato.valorDepois)}</strong></Typography>
          </div>
        )}
        <div className="rounded-lg border border-slate-200 p-3">
          <Typography type="body-xs" color="muted">Prazo</Typography>
          <Typography type="body-sm">
            {d.prazoDias > 0 ? `+${d.prazoDias} dias` : 'Sem mudança de prazo'}
            {d.prazoDias > 0 && d.obra.entregaAntes && <> · entrega {formatarDataBR(d.obra.entregaAntes)} → <strong>{formatarDataBR(d.obra.entregaDepois)}</strong></>}
          </Typography>
        </div>
      </div>
    </div>
  );
}
