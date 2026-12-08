import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { LinkPublico, propostaLinksService, SituacaoLink } from '../../services/propostaLinksService';
import { mensagemDeErro } from '../../lib/erros';
import { Centro, Resposta } from './RespostaCliente';
import FolhaProposta from '../propostas/FolhaProposta';
import Spinner from '../Spinner';
import { Aviso, Button } from '../ui';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const AVISO_FECHADO: Record<Exclude<SituacaoLink, 'aberta' | 'aceita' | 'recusada'>, string> = {
  substituida: 'Esta versão da proposta foi substituída por outra. Peça à empresa o link atualizado.',
  expirada: 'A validade desta proposta terminou. Fale com a empresa para receber uma versão atualizada.',
  encerrada: 'Esta proposta não está mais aberta para resposta.',
};

/**
 * Página pública do aceite (§7.2): `/aceite/<token>`, sem login. Mostra o papel
 * congelado no link e deixa o cliente aceitar (nome + CPF/CNPJ) ou recusar.
 * O banco decide se o link ainda vale; a tela só repete o que ele diz.
 */
export default function PaginaAceite({ token }: { token: string }) {
  const [link, setLink] = useState<LinkPublico | null | undefined>(undefined);
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);

  const carregar = useCallback(() => {
    propostaLinksService
      .ler(token)
      .then((l) => { setLink(l); setErroLeitura(null); })
      .catch((e) => setErroLeitura(mensagemDeErro(e)));
  }, [token]);
  useEffect(carregar, [carregar]);

  if (erroLeitura) {
    return <Centro><Aviso tom="negativo" acoes={<Button variante="secundario" onClick={carregar}>Tentar novamente</Button>}>Não foi possível abrir a proposta: {erroLeitura}</Aviso></Centro>;
  }
  if (link === undefined) {
    return <Centro><div role="status" className="flex items-center gap-2 text-sm text-slate-500"><Spinner size={16} /> Abrindo a proposta…</div></Centro>;
  }
  if (link === null) {
    return <Centro><Aviso tom="negativo">Link inválido. Confira se o endereço foi copiado inteiro.</Aviso></Centro>;
  }

  const { documento: d, situacao } = link;
  return (
    <main className="min-h-dvh bg-slate-50 py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-4">
        {situacao === 'aceita' && (
          <Aviso tom="positivo" icone={<CheckCircle2 size={14} />}>
            Proposta aceita por {link.aceiteNome} em {quando(link.respondidoEm!)}. A empresa já foi avisada.
          </Aviso>
        )}
        {situacao === 'recusada' && (
          <Aviso tom="negativo" icone={<XCircle size={14} />}>Proposta recusada em {quando(link.respondidoEm!)}. Obrigado pela resposta.</Aviso>
        )}
        {situacao !== 'aberta' && situacao !== 'aceita' && situacao !== 'recusada' && <Aviso tom="atencao">{AVISO_FECHADO[situacao]}</Aviso>}

        <div data-ilha="clara" className="bg-superficie rounded-superficie shadow-cartao p-4 sm:p-8 text-slate-800 overflow-x-auto">
          <FolhaProposta
            proposta={d.proposta}
            itens={d.itens}
            secoes={d.secoes}
            cliente={d.cliente}
            timbre={d.timbre}
            componentesAtuais={d.componentesAtuais}
            folhasAtuais={d.folhasAtuais}
            materiaisProntos
            totaisCongelados={d.totais}
            emitidoEm={d.emitidoEm}
          />
        </div>

        {situacao === 'aberta' && <Resposta oQue={`a proposta ${d.proposta.numero}`} documento="a proposta" responder={(r) => propostaLinksService.responder(token, r)} onRespondida={carregar} />}
      </div>
    </main>
  );
}
