import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useGruposCatalogo } from '../../hooks/useGruposCatalogo';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import { Button, Input, Modal, ModalBody } from '../ui';
import ListaCadastro from './ListaCadastro';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Avisa que o grupo saiu, para o filtro da barra não ficar apontando para ele. */
  onExcluido: (id: string) => void;
}

/** Renomear e excluir grupos do catálogo; criar rápido continua no cadastro do insumo. */
export default function ModalGrupos({ open, onClose, onExcluido }: Props) {
  return (
    <Modal
      id="grupos-catalogo-modal"
      open={open}
      onClose={onClose}
      title="Grupos do catálogo"
      description="Juntam insumos e composições do mesmo serviço e filtram o catálogo, a proposta e a composição."
      size="md"
    >
      <ModalBody>
        <Corpo onExcluido={onExcluido} />
      </ModalBody>
    </Modal>
  );
}

function Corpo({ onExcluido }: Pick<Props, 'onExcluido'>) {
  const { toast } = useFeedback();
  const { grupos, criarGrupo, renomearGrupo, excluirGrupo } = useGruposCatalogo();
  const [nome, setNome] = useState('');
  const [criando, setCriando] = useState(false);

  // As escritas jogam o erro (nome repetido, grupo em uso, sem permissão); aqui ele vira toast.
  const tentar = async (acao: () => Promise<unknown>, sucesso: string) => {
    try {
      await acao();
      toast.success(sucesso);
      return true;
    } catch (err) {
      toast.error('Não foi possível concluir.', mensagemDeErro(err));
      return false;
    }
  };

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setCriando(true);
    if (await tentar(() => criarGrupo(nome), 'Grupo criado.')) setNome('');
    setCriando(false);
  };

  return (
    <div className="space-y-3">
      <form className="flex items-center gap-2" onSubmit={(e) => void criar(e)}>
        <Input aria-label="Nome do novo grupo" placeholder="Novo grupo (ex.: Impermeabilização)" value={nome} onChange={(e) => setNome(e.target.value)} />
        <Button type="submit" variante="secundario" carregando={criando} disabled={!nome.trim()}>
          <Plus size={14} aria-hidden /> Criar
        </Button>
      </form>
      <ListaCadastro
        itens={grupos}
        oQue="grupo"
        vazio="Nenhum grupo cadastrado."
        onRenomear={(id, n) => tentar(() => renomearGrupo(id, n), 'Grupo renomeado.')}
        onExcluir={async (id) => {
          const ok = await tentar(() => excluirGrupo(id), 'Grupo excluído.');
          if (ok) onExcluido(id);
          return ok;
        }}
      />
    </div>
  );
}
