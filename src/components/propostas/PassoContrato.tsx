import { useEffect, useState } from 'react';
import type {
  ClausulaContrato, Cliente, Contrato, EdicaoContrato, EmpresaConfig, ModeloTexto, Projeto, StatusContrato,
} from '../../types';
import { useFeedback } from '../FeedbackContext';
import DetalheContrato from '../contratos/DetalheContrato';
import ModalContrato from '../contratos/ModalContrato';

export interface AcoesContratoDaProposta {
  clausulas: ClausulaContrato[];
  carregandoDetalhe: string | null;
  carregarClausulas: (contratoId: string) => void;
  onUpdateContrato: (id: string, patch: Partial<EdicaoContrato>) => Promise<boolean>;
  onMudarStatus: (id: string, status: StatusContrato, dataAssinatura?: string) => Promise<boolean>;
  onDeleteContrato: (id: string) => Promise<boolean>;
  clausulasProps: Parameters<typeof DetalheContrato>[0]['clausulasProps'];
}

interface Props extends AcoesContratoDaProposta {
  contrato: Contrato;
  modelos: ModeloTexto[];
  cliente?: Cliente;
  obra?: Projeto;
  timbre: EmpresaConfig;
  onAbrirObra: (projetoId: string) => void;
  onGerarObra: () => void;
}

/** O contrato ainda em negociação, dentro da proposta: a aba Contratos só lista os fechados. */
export default function PassoContrato({
  contrato, clausulas, carregandoDetalhe, carregarClausulas, onUpdateContrato, onDeleteContrato, cliente, ...resto
}: Props) {
  const { toast, confirm } = useFeedback();
  const [editando, setEditando] = useState(false);

  // Só o id: a função do hook muda de identidade e dispararia a busca em loop.
  useEffect(() => { carregarClausulas(contrato.id); }, [contrato.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const excluir = () => confirm({
    title: 'Excluir contrato',
    message: `Excluir o contrato ${contrato.numero}? Esta ação não pode ser desfeita.`,
    onConfirm: async () => {
      if (await onDeleteContrato(contrato.id)) toast.success('Contrato excluído.');
    },
  });

  return (
    <>
      <DetalheContrato
        key={contrato.id}
        {...resto}
        contrato={contrato}
        clausulas={clausulas.filter((c) => c.contratoId === contrato.id)}
        cliente={cliente}
        carregando={carregandoDetalhe === contrato.id}
        onEditar={() => setEditando(true)}
        onExcluir={excluir}
      />
      <ModalContrato
        aberto={editando}
        onFechar={() => setEditando(false)}
        contrato={contrato}
        cliente={cliente}
        onSalvar={async (patch) => {
          const ok = await onUpdateContrato(contrato.id, patch);
          if (ok) toast.success('Contrato salvo.');
          return ok || null;
        }}
      />
    </>
  );
}
