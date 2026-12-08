import { useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { Proposta } from '../../types';
import { propostaLinksService, ResumoLink, urlDoLink } from '../../services/propostaLinksService';
import { formatarDataBR } from '../../lib/data';
import { Aviso, Button } from '../ui';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
/** CPF/CNPJ só com o fim visível: a tela é de toda a gestão, o documento inteiro fica no banco. */
const mascarar = (doc: string) => `•••${doc.slice(-4)}`;

/**
 * Situação do último link de aceite da proposta (§7.2). Relê quando o status
 * muda, que é o que o link faz quando o cliente responde.
 */
export default function LinkAceite({ proposta, onRespostaDoCliente }: {
  proposta: Proposta;
  /** O banco já mudou o status; a tela alcança sem gravar. Sem isso, contrato e obra só apareciam no F5. */
  onRespostaDoCliente: (id: string, status: 'Aprovada' | 'Rejeitada', motivoRejeicao?: string) => void;
}) {
  const [link, setLink] = useState<ResumoLink | null>(null);
  useEffect(() => {
    let vivo = true;
    // Falha de leitura só esconde o aviso: ele é informativo, o status da proposta é a fonte.
    propostaLinksService.ultimo(proposta.id).then((l) => { if (vivo) setLink(l); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [proposta.id, proposta.status]);

  useEffect(() => {
    if (!link?.resposta || link.revogadoEm || proposta.status !== 'Enviada') return;
    onRespostaDoCliente(proposta.id, link.resposta === 'aceita' ? 'Aprovada' : 'Rejeitada', link.motivo ?? undefined);
  }, [link, proposta.id, proposta.status, onRespostaDoCliente]);

  if (!link || link.revogadoEm) return null;
  if (link.resposta === 'aceita') {
    return (
      <Aviso tom="positivo" icone={<Link2 size={14} />}>
        Aceita pelo cliente no link: {link.aceiteNome} ({link.aceiteDocumento ? mascarar(link.aceiteDocumento) : 'sem documento'}), em {quando(link.respondidoEm!)}.
      </Aviso>
    );
  }
  if (link.resposta === 'recusada') {
    return (
      <Aviso tom="negativo" icone={<Link2 size={14} />}>
        Recusada pelo cliente no link: {link.aceiteNome}, em {quando(link.respondidoEm!)}. Motivo: {link.motivo}
      </Aviso>
    );
  }
  if (proposta.status !== 'Enviada') return null;
  return (
    <Aviso
      tom="informativo"
      icone={<Link2 size={14} />}
      acoes={<Button variante="secundario" tamanho="sm" onClick={() => void navigator.clipboard?.writeText(urlDoLink(link.token))}>Copiar link</Button>}
    >
      Link de aceite enviado em {quando(link.createdAt)}, aguardando o cliente. Vale até {formatarDataBR(link.expiraEm)}. Revisar a proposta invalida o link.
    </Aviso>
  );
}
