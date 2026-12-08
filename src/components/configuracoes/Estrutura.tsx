import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { CorCategoriaDocumento, EscopoDocumento } from '../../types';
import { useGruposCatalogo } from '../../hooks/useGruposCatalogo';
import { useDocumentoCategoriasDados } from '../../contexts/DadosContext';
import { useAcoes } from '../../contexts/AcoesContext';
import { useFeedback } from '../FeedbackContext';
import { mensagemDeErro } from '../../lib/erros';
import { ColorSwatchPicker, colorClassesFor } from '../DocumentosPanel';
import { Button, Input, Secao, Select, Titulo } from '../ui';
import ListaCadastro from './ListaCadastro';

const ESCOPOS: { id: EscopoDocumento; rotulo: string }[] = [
  { id: 'empresa', rotulo: 'Documentos da empresa' },
  { id: 'obra', rotulo: 'Documentos de obra' },
];

/**
 * Configurações › Estrutura: os cadastros que organizam as outras telas. O
 * "criar rápido" continua onde se trabalha (grupo no catálogo, categoria no
 * painel de documentos); aqui é onde se renomeia e se exclui.
 */
export default function Estrutura() {
  return (
    <div className="space-y-8">
      <GruposCatalogo />
      <CategoriasDocumento />
    </div>
  );
}

function GruposCatalogo() {
  const { toast } = useFeedback();
  const { grupos, criarGrupo, renomearGrupo, excluirGrupo } = useGruposCatalogo();
  const [nome, setNome] = useState('');
  const [criando, setCriando] = useState(false);

  // As três escritas jogam o erro (nome repetido, grupo em uso, sem permissão); aqui ele vira toast.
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
    <Secao
      titulo={`Grupos do catálogo · ${grupos.length}`}
      descricao="Juntam insumos e composições do mesmo serviço e filtram o catálogo, a proposta e a composição."
    >
      <form className="flex items-center gap-2 mb-3" onSubmit={criar}>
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
        onExcluir={(id) => tentar(() => excluirGrupo(id), 'Grupo excluído.')}
      />
    </Secao>
  );
}

function CategoriasDocumento() {
  const { toast } = useFeedback();
  const { categorias, handleAddCategoria, handleDeleteCategoria } = useDocumentoCategoriasDados();
  // O renomear do AcoesContext relê os documentos: o FK cascateia o nome em `documentos.tipo`.
  const { renomearCategoriaDocumento } = useAcoes();
  const [nome, setNome] = useState('');
  const [escopo, setEscopo] = useState<EscopoDocumento>('empresa');
  const [cor, setCor] = useState<CorCategoriaDocumento>('blue');

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    // O hook explica a recusa (nome repetido) no próprio toast.
    await handleAddCategoria(nome, cor, escopo);
    setNome('');
  };

  return (
    <Secao
      titulo={`Categorias de documento · ${categorias.length}`}
      descricao="As pastas dos documentos da empresa e das obras. O nome é único entre as duas listas."
    >
      <form className="space-y-2 mb-4" onSubmit={(e) => void criar(e)}>
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Nome da nova categoria" placeholder="Nova categoria (ex.: Alvarás)" value={nome} onChange={(e) => setNome(e.target.value)} largura="automatica" />
          <Select aria-label="Onde a categoria aparece" value={escopo} onChange={(e) => setEscopo(e.target.value as EscopoDocumento)} largura="automatica">
            {ESCOPOS.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </Select>
          <Button type="submit" variante="secundario" disabled={!nome.trim()}>
            <Plus size={14} aria-hidden /> Criar
          </Button>
        </div>
        <ColorSwatchPicker value={cor} onChange={setCor} />
      </form>
      <div className="space-y-4">
        {ESCOPOS.map(({ id, rotulo }) => (
          <div key={id} className="space-y-2">
            <Titulo papel="rotulo" como="h3" color="muted">{rotulo}</Titulo>
            <ListaCadastro
              itens={categorias
                .filter((c) => c.escopo === id)
                .map((c) => ({ id: c.id, nome: c.nome, marcador: <span aria-hidden className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorClassesFor(c.cor).dot}`} /> }))}
              oQue="categoria"
              vazio="Nenhuma categoria."
              onRenomear={async (cid, n) => {
                const ok = await renomearCategoriaDocumento(cid, { nome: n });
                if (ok) toast.success('Categoria renomeada.');
                return ok;
              }}
              onExcluir={async (cid) => {
                const ok = await handleDeleteCategoria(cid);
                if (ok) toast.success('Categoria excluída.');
                return ok;
              }}
            />
          </div>
        ))}
      </div>
    </Secao>
  );
}
