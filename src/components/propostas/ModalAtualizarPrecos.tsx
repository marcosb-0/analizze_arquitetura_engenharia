import { useEffect, useState } from 'react';
import type { MudancaPreco } from '../../services/itensPropostaService';
import { formatBRL } from '../../lib/preco';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Aviso, Button, Modal, Typography } from '../ui';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  /** `aplicar` false = só a prévia. */
  revisar: (aplicar: boolean) => Promise<MudancaPreco[]>;
}

export default function ModalAtualizarPrecos({ aberto, onFechar, revisar }: Props) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <Modal open={aberto} onClose={onFechar} title="Atualizar preços do orçamento" size="md" bloqueado={ocupado}>
      <Conteudo revisar={revisar} onFechar={onFechar} ocupado={ocupado} setOcupado={setOcupado} />
    </Modal>
  );
}

/** Componente próprio: monta a cada abertura, então a prévia é sempre a de agora. */
function Conteudo({ revisar, onFechar, ocupado, setOcupado }: Omit<Props, 'aberto'> & {
  ocupado: boolean;
  setOcupado: (v: boolean) => void;
}) {
  const { toast } = useFeedback();
  const [mudancas, setMudancas] = useState<MudancaPreco[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    revisar(false)
      .then((m) => { if (vivo) setMudancas(m); })
      .catch((e) => { if (vivo) setErro(mensagemDeErro(e)); });
    return () => { vivo = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const aplicar = async () => {
    setOcupado(true);
    try {
      const feitas = await revisar(true);
      toast.success(`${feitas.length} ${feitas.length === 1 ? 'preço atualizado' : 'preços atualizados'}.`);
      onFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
    setOcupado(false);
  };

  return (
    <>
      <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0 text-left">
        {erro && <Aviso tom="negativo">{erro}</Aviso>}
        {!erro && mudancas === null && <Spinner size={16} />}
        {mudancas?.length === 0 && <Typography type="body-sm">Os preços deste orçamento já estão em dia com o banco.</Typography>}
        {!!mudancas?.length && (
          <>
            <Typography type="body-sm">
              O preço base destes itens vai mudar para o atual do banco. Ajustes, coeficientes e preços digitados à mão ficam como estão.
            </Typography>
            <ul className="divide-y divide-slate-200">
              {mudancas.map((m) => (
                <li key={m.itemId} className="py-2 flex items-start justify-between gap-3">
                  <Typography type="body-sm">{m.descricao}</Typography>
                  <span className="shrink-0 text-xs font-mono">
                    {formatBRL(m.antes)} → <strong>{formatBRL(m.depois)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2">
        <Button variante="secundario" disabled={ocupado} onClick={onFechar}>{mudancas?.length ? 'Cancelar' : 'Fechar'}</Button>
        {!!mudancas?.length && <Button carregando={ocupado} onClick={() => void aplicar()}>Atualizar preços</Button>}
      </div>
    </>
  );
}
