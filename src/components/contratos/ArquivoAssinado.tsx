import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Upload } from 'lucide-react';
import type { Contrato } from '../../types';
import { useContratosDados } from '../../contexts/DadosContext';
import { contratosService } from '../../services/contratosService';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Aviso, Button, Secao, Typography } from '../ui';

/** O PDF assinado (digital ou escaneado): anexar, ver e abrir. */
export default function ArquivoAssinado({ contrato }: { contrato: Contrato }) {
  const { handleAnexarContrato } = useContratosDados();
  const { toast, confirm } = useFeedback();
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [vista, setVista] = useState<{ path: string; url?: string; erro?: string } | null>(null);
  const path = contrato.arquivoPath;

  useEffect(() => {
    if (!path) return;
    let vivo = true;
    contratosService.urlDoArquivo(path)
      .then((url) => { if (vivo) setVista({ path, url }); })
      .catch((e) => { if (vivo) setVista({ path, erro: mensagemDeErro(e) }); });
    return () => { vivo = false; };
  }, [path]);

  const anexar = async (file: File) => {
    setEnviando(true);
    if (await handleAnexarContrato(contrato.id, file)) toast.success('Contrato assinado anexado.');
    setEnviando(false);
  };
  const enviar = (file?: File) => {
    if (!file) return;
    if (!path) return void anexar(file);
    confirm({
      title: 'Substituir arquivo',
      message: 'Substituir o arquivo assinado deste contrato?',
      confirmLabel: 'Substituir',
      tone: 'normal',
      onConfirm: () => anexar(file),
    });
  };

  const atual = vista?.path === path ? vista : null;

  return (
    <Secao
      titulo="Contrato assinado"
      descricao={contrato.arquivoNome ?? 'PDF com assinatura digital ou cópia assinada escaneada (até 20 MB).'}
      descricaoVisivel
      acoes={
        <>
          {atual?.url && (
            <a className="text-sm font-semibold text-blue-600 underline inline-flex items-center gap-1" href={atual.url} target="_blank" rel="noreferrer">
              <ExternalLink size={12} aria-hidden="true" /> Abrir em nova aba
            </a>
          )}
          {contrato.status !== 'Cancelado' && <Button variante={path ? 'secundario' : undefined} tamanho="sm" carregando={enviando} onClick={() => entrada.current?.click()}>
            <Upload size={12} /> {path ? 'Substituir' : 'Anexar PDF'}
          </Button>}
          <input
            ref={entrada}
            type="file"
            accept="application/pdf"
            className="hidden"
            aria-label="Arquivo do contrato assinado"
            onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ''; }}
          />
        </>
      }
    >
      {!path && <Typography type="body-sm" color="muted">Nenhum arquivo anexado.</Typography>}
      {path && !atual && <Spinner size={16} />}
      {atual?.erro && <Aviso tom="negativo">{atual.erro}</Aviso>}
      {atual?.url && (
        <iframe src={atual.url} title={`Contrato ${contrato.numero} assinado`} className="w-full h-[70vh] rounded-lg border border-slate-200 bg-slate-50" />
      )}
    </Secao>
  );
}
