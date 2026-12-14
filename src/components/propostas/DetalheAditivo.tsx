import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { ChevronLeft, Link2, Trash2 } from 'lucide-react';
import { Projeto, Proposta } from '../../types';
import { Aditivo, aditivosService, urlDoAditivo } from '../../services/aditivosService';
import { linhasDoAditivo } from '../../lib/linhasAditivo';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import PropostaItens from '../PropostaItens';
import { StatusBadge } from '../../constants/status';
import { Aviso, Button, Field, IconButton, Input, Titulo, Typography } from '../ui';
import type { EdicaoProposta } from './ModalEditarProposta';

type DoOrcamento = Pick<ComponentProps<typeof PropostaItens>,
  'itens' | 'gruposOrcamento' | 'grupos' | 'catalogo' | 'fornecedores' | 'carregando' | 'aplicarFiltroCatalogo' |
  'composicao' | 'onAddItem' | 'onAjustarItem' | 'onAjustarQuantidade' | 'onRemoveItem' | 'onUpdateBdi'>;

interface Props extends DoOrcamento {
  proposta: Proposta;
  obra?: Projeto;
  onUpdateProposta: (id: string, patch: EdicaoProposta) => Promise<boolean>;
  onUpdateStatus: (id: string, status: Proposta['status']) => Promise<boolean>;
  onVincularAditivo: (id: string, aditivoId: string) => Promise<void>;
  onExcluir: () => void;
  onVoltar: () => void;
}

/** O orçamento de um aditivo: monta os itens como numa proposta e envia como aditivo do contrato. */
export default function DetalheAditivo({
  proposta, obra, onUpdateProposta, onUpdateStatus, onVincularAditivo, onExcluir, onVoltar, ...orcamento
}: Props) {
  const { toast, confirm } = useFeedback();
  const obraId = proposta.aditivoObraId!;
  // `undefined` = ainda carregando: nada se edita antes de saber se já foi enviado.
  const [aditivo, setAditivo] = useState<Aditivo | null | undefined>(undefined);
  const [prazo, setPrazo] = useState(String(proposta.prazoExecucaoDias ?? ''));
  const [motivo, setMotivo] = useState(proposta.descricao);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const lista = await aditivosService.listar(obraId);
      setAditivo(lista.find((a) => a.id === proposta.aditivoId) ?? null);
    } catch (e) {
      toast.error('Falha ao carregar o aditivo.', mensagemDeErro(e));
    }
  }, [obraId, proposta.aditivoId, toast]);
  useEffect(() => { void carregar(); }, [carregar]);

  const editavel = aditivo !== undefined && (aditivo === null || aditivo.status === 'Rascunho');
  const dias = prazo.trim() ? Number(prazo) : 0;
  const prazoValido = Number.isInteger(dias) && dias >= 0;

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      toast.error('Não foi possível concluir.', mensagemDeErro(e));
    }
    await carregar();
    setOcupado(false);
  };

  const copiar = (token: string) => void navigator.clipboard?.writeText(urlDoAditivo(token)).catch(() => undefined);

  const enviar = () => executar(async () => {
    const id = await aditivosService.salvar(obraId, aditivo?.id ?? null, motivo.trim(), dias, linhasDoAditivo(orcamento.itens, proposta));
    await onVincularAditivo(proposta.id, id);
    copiar(await aditivosService.enviar(id));
    await onUpdateStatus(proposta.id, 'Enviada');
    toast.success('Link do aditivo gerado e copiado.');
  });

  const reabrir = () => executar(async () => {
    await aditivosService.cancelarEnvio(aditivo!.id);
    await onUpdateStatus(proposta.id, 'Elaboração');
    toast.success('O aditivo voltou a rascunho; o link antigo deixou de valer.');
  });

  const salvarCampos = () => {
    if (!prazoValido || !motivo.trim()) return;
    if (dias === (proposta.prazoExecucaoDias ?? 0) && motivo.trim() === proposta.descricao) return;
    void onUpdateProposta(proposta.id, {
      clienteId: proposta.clienteId,
      descricao: motivo.trim(),
      valorManual: proposta.valorManual,
      bdiPercentual: proposta.bdiPercentual,
      prazoExecucaoDias: dias || undefined,
      dataValidade: proposta.dataValidade,
    });
  };

  return (
    <div className="space-y-4 text-left">
      <div className="flex items-start gap-3 border-b border-slate-200 pb-3">
        <IconButton rotulo="Voltar para os contratos" onClick={onVoltar}>
          <ChevronLeft size={16} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <Titulo papel="bloco" como="h1">{proposta.descricao}</Titulo>
          <Typography type="body-sm" color="muted">
            {proposta.numero}{obra && ` · complemento do contrato da obra ${obra.nome}`}
          </Typography>
        </div>
        <StatusBadge type="proposta" status={proposta.status} />
        {editavel && (
          <IconButton rotulo="Excluir este orçamento de aditivo" tom="perigo" onClick={onExcluir}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>

      {aditivo?.status === 'Aceito' && <Aviso tom="positivo">Aditivo nº {aditivo.numero} aceito: itens, valor e prazo já foram somados. Recarregue para ver a obra atualizada.</Aviso>}
      {aditivo?.status === 'Recusado' && <Aviso tom="negativo">O cliente recusou o aditivo nº {aditivo.numero}: {aditivo.motivoRecusa}</Aviso>}
      {aditivo?.status === 'Enviado' && (
        <Aviso
          tom="informativo"
          acoes={
            <>
              <Button variante="secundario" tamanho="sm" onClick={() => copiar(aditivo.token!)}>Copiar link</Button>
              <Button variante="secundario" tamanho="sm" disabled={ocupado} onClick={() => confirm({
                title: 'Voltar a editar o aditivo?',
                message: 'O aditivo volta a rascunho e o link enviado ao cliente deixa de valer.',
                confirmLabel: 'Voltar a editar',
                tone: 'normal',
                onConfirm: reabrir,
              })}>Voltar a editar</Button>
            </>
          }
        >
          Aditivo nº {aditivo.numero} aguardando a resposta do cliente.
        </Aviso>
      )}

      <PropostaItens
        {...orcamento}
        proposta={proposta}
        modalidade={proposta.modalidade}
        bloqueado={!editavel}
        motivoBloqueio={editavel ? undefined : 'O aditivo já foi enviado ao cliente.'}
      />

      {editavel && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="Motivo (o cliente lê)" className="flex-1 min-w-60">
            {(c) => <Input {...c} value={motivo} onChange={(e) => setMotivo(e.target.value)} onBlur={salvarCampos} />}
          </Field>
          <Field label="Prazo a mais (dias)" erro={prazoValido ? undefined : 'Número inteiro, zero ou mais.'}>
            {(c) => <Input {...c} inputMode="numeric" largura="quantidade" mono value={prazo} onChange={(e) => setPrazo(e.target.value)} onBlur={salvarCampos} />}
          </Field>
          <Button carregando={ocupado} disabled={!prazoValido || !motivo.trim() || orcamento.itens.length === 0 || orcamento.carregando} onClick={() => void enviar()}>
            <Link2 size={14} /> Enviar ao cliente
          </Button>
        </div>
      )}
    </div>
  );
}
