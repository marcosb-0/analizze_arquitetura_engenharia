import React, { useState } from 'react';
import { useValidacao } from '../../hooks/useValidacao';
import { mensagemDeErro } from '../../lib/erros';
import { isValidCnpj, isValidCpf, maskCnpj, maskCpf, onlyDigits } from '../../utils/format';
import { Aviso, Button, Checkbox, Field, Input, Titulo, Typography } from '../ui';
import CampoMotivoRecusa from '../propostas/CampoMotivoRecusa';
import { textoDaRecusa } from '../../lib/motivosRecusa';

type Campo = 'nome' | 'documento' | 'li' | 'motivo';

export function Centro({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh flex items-center justify-center p-6 bg-slate-50"><div className="max-w-md w-full">{children}</div></main>;
}

export interface RespostaDoCliente { aceitar: boolean; nome: string; documento?: string; motivo?: string }

/**
 * O formulário do cliente nos links públicos (proposta e aditivo): aceitar com
 * nome + CPF/CNPJ + "li e aceito", ou recusar com motivo. O banco revalida tudo.
 */
export function Resposta({ oQue, documento: oDocumento, responder, onRespondida }: {
  /** "a proposta PROP-2026-005", "o aditivo nº 1". */
  oQue: string;
  /** Como o texto chama o que é aceito: "a proposta", "o aditivo". */
  documento: string;
  responder: (r: RespostaDoCliente) => Promise<void>;
  onRespondida: () => void;
}) {
  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [li, setLi] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { erros, validar, limparErro, areaRef } = useValidacao<Campo>();

  const digitos = onlyDigits(documento);
  const enviar = async (aceitar: boolean) => {
    const recusa = textoDaRecusa(motivo, detalhe);
    const ok = aceitar
      ? validar([
          { campo: 'nome', invalido: !nome.trim(), erro: 'Informe seu nome completo.' },
          {
            campo: 'documento',
            invalido: !(digitos.length === 11 ? isValidCpf(digitos) : isValidCnpj(digitos)),
            erro: 'Informe um CPF ou CNPJ válido.',
          },
          { campo: 'li', invalido: !li, erro: 'Confirme que leu a proposta.' },
        ])
      : validar([
          { campo: 'nome', invalido: !nome.trim(), erro: 'Informe seu nome.' },
          { campo: 'motivo', invalido: !recusa, erro: motivo ? 'Conte o motivo: ajuda a empresa a melhorar a proposta.' : 'Selecione o motivo da recusa.' },
        ]);
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    try {
      await responder({ aceitar, nome: nome.trim(), documento: digitos || undefined, motivo: aceitar ? undefined : recusa });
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
        <Titulo papel="cartao">{recusando ? `Recusar ${oQue}` : `Aceitar ${oQue}`}</Titulo>
        <Typography type="body-sm" color="muted">
          {recusando
            ? `Conte por que ${oDocumento} não serve. A empresa recebe a resposta na hora.`
            : `O aceite aprova ${oDocumento} acima, nas condições descritas. Registramos seu nome, documento, data e hora.`}
        </Typography>
      </div>
      {erro && <Aviso tom="negativo">{erro}</Aviso>}
      <Field label="Nome completo" required erro={erros.nome}>
        {(c) => <Input {...c} value={nome} autoComplete="name" onChange={(e) => { setNome(e.target.value); limparErro('nome'); }} />}
      </Field>
      {recusando ? (
        <CampoMotivoRecusa
          peloCliente
          motivo={motivo}
          detalhe={detalhe}
          erro={erros.motivo}
          onMotivo={(v) => { setMotivo(v); limparErro('motivo'); }}
          onDetalhe={(v) => { setDetalhe(v); limparErro('motivo'); }}
        />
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
                Li {oDocumento} e aceito as condições descritas.
              </Checkbox>
            )}
          </Field>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {recusando ? (
          <>
            <Button variante="secundario" disabled={enviando} onClick={() => setRecusando(false)}>Voltar</Button>
            <Button variante="perigo" carregando={enviando} onClick={() => void enviar(false)}>Recusar</Button>
          </>
        ) : (
          <>
            <Button variante="secundario" disabled={enviando} onClick={() => setRecusando(true)}>Recusar</Button>
            <Button carregando={enviando} onClick={() => void enviar(true)}>Aceitar</Button>
          </>
        )}
      </div>
    </section>
  );
}
