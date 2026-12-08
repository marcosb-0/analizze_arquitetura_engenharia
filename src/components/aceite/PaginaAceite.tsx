import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { LinkPublico, propostaLinksService, SituacaoLink } from '../../services/propostaLinksService';
import { useValidacao } from '../../hooks/useValidacao';
import { mensagemDeErro } from '../../lib/erros';
import { isValidCpf, maskCnpj, maskCpf, onlyDigits } from '../../utils/format';
import FolhaProposta from '../propostas/FolhaProposta';
import Spinner from '../Spinner';
import { Aviso, Button, Checkbox, Field, Input, Textarea, Titulo, Typography } from '../ui';

type Campo = 'nome' | 'documento' | 'li' | 'motivo';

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

        {situacao === 'aberta' && <Resposta token={token} numero={d.proposta.numero} onRespondida={carregar} />}
      </div>
    </main>
  );
}

function Centro({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh flex items-center justify-center p-6 bg-slate-50"><div className="max-w-md w-full">{children}</div></main>;
}

function Resposta({ token, numero, onRespondida }: { token: string; numero: string; onRespondida: () => void }) {
  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [li, setLi] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { erros, validar, limparErro, areaRef } = useValidacao<Campo>();

  const digitos = onlyDigits(documento);
  const enviar = async (aceitar: boolean) => {
    const ok = aceitar
      ? validar([
          { campo: 'nome', invalido: !nome.trim(), erro: 'Informe seu nome completo.' },
          {
            campo: 'documento',
            invalido: digitos.length === 11 ? !isValidCpf(digitos) : digitos.length !== 14,
            erro: 'Informe um CPF ou CNPJ válido.',
          },
          { campo: 'li', invalido: !li, erro: 'Confirme que leu a proposta.' },
        ])
      : validar([
          { campo: 'nome', invalido: !nome.trim(), erro: 'Informe seu nome.' },
          { campo: 'motivo', invalido: !motivo.trim(), erro: 'Conte o motivo da recusa: ajuda a empresa a melhorar a proposta.' },
        ]);
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    try {
      await propostaLinksService.responder(token, { aceitar, nome: nome.trim(), documento: digitos || undefined, motivo: motivo.trim() || undefined });
      onRespondida();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section ref={areaRef as React.RefObject<HTMLElement>} className="bg-superficie rounded-superficie shadow-cartao p-4 sm:p-6 space-y-4">
      <div>
        <Titulo papel="cartao">{recusando ? `Recusar a proposta ${numero}` : `Aceitar a proposta ${numero}`}</Titulo>
        <Typography type="body-sm" color="muted">
          {recusando
            ? 'Conte por que a proposta não serve. A empresa recebe a resposta na hora.'
            : 'O aceite aprova a proposta acima, nas condições descritas. Registramos seu nome, documento, data e hora.'}
        </Typography>
      </div>
      {erro && <Aviso tom="negativo">{erro}</Aviso>}
      <Field label="Nome completo" required erro={erros.nome}>
        {(c) => <Input {...c} value={nome} autoComplete="name" onChange={(e) => { setNome(e.target.value); limparErro('nome'); }} />}
      </Field>
      {recusando ? (
        <Field label="Motivo da recusa" required erro={erros.motivo}>
          {(c) => <Textarea {...c} rows={3} value={motivo} onChange={(e) => { setMotivo(e.target.value); limparErro('motivo'); }} />}
        </Field>
      ) : (
        <>
          <Field label="CPF ou CNPJ" required erro={erros.documento}>
            {(c) => <Input
              {...c}
              value={documento}
              inputMode="numeric"
              mono
              onChange={(e) => {
                const d = onlyDigits(e.target.value);
                setDocumento(d.length > 11 ? maskCnpj(d) : maskCpf(d));
                limparErro('documento');
              }}
            />}
          </Field>
          <Field label="Confirmação" labelOculto erro={erros.li}>
            {(c) => (
              <Checkbox id={c.id} checked={li} onChange={(v) => { setLi(v); limparErro('li'); }}>
                Li a proposta e aceito as condições descritas nela.
              </Checkbox>
            )}
          </Field>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {recusando ? (
          <>
            <Button variante="secundario" disabled={enviando} onClick={() => setRecusando(false)}>Voltar</Button>
            <Button variante="perigo" carregando={enviando} onClick={() => void enviar(false)}>Recusar proposta</Button>
          </>
        ) : (
          <>
            <Button variante="secundario" disabled={enviando} onClick={() => setRecusando(true)}>Recusar</Button>
            <Button carregando={enviando} onClick={() => void enviar(true)}>Aceitar proposta</Button>
          </>
        )}
      </div>
    </section>
  );
}
