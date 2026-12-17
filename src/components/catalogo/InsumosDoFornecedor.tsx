import { useEffect, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { catalogoService } from '../../services/catalogoService';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import { Button, IconButton, Typography } from '../ui';
import BuscaInsumo from './BuscaInsumo';

// Nenhum insumo é "a própria composição" aqui; o id nulo só satisfaz o filtro `neq` da busca.
const SEM_EXCLUSAO = '00000000-0000-0000-0000-000000000000';

/** Insumos do catálogo que este fornecedor declara fornecer — o lado inverso de FornecedoresDoInsumo. */
export default function InsumosDoFornecedor({ fornecedorId }: { fornecedorId: string }) {
  const { toast } = useFeedback();
  const [itens, setItens] = useState<{ id: string; descricao: string; unidade: string }[]>([]);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    let vivo = true;
    catalogoService.insumosDoFornecedor(fornecedorId)
      .then((r) => { if (vivo) setItens(r); })
      .catch((e) => toast.error('Falha ao carregar os insumos do fornecedor.', mensagemDeErro(e)));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fornecedorId]);

  const vincular = async (insumoId: string) => {
    try {
      await catalogoService.vincularFornecedor(insumoId, fornecedorId);
      setItens(await catalogoService.insumosDoFornecedor(fornecedorId));
      setBuscando(false);
    } catch (e) {
      toast.error('Não foi possível vincular.', mensagemDeErro(e));
    }
  };

  const desvincular = async (insumoId: string) => {
    try {
      await catalogoService.desvincularFornecedor(insumoId, fornecedorId);
      setItens((l) => l.filter((i) => i.id !== insumoId));
    } catch (e) {
      toast.error('Não foi possível desvincular.', mensagemDeErro(e));
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Typography type="body-xs" weight="medium" color="muted">Vinculados ao catálogo ({itens.length})</Typography>
        <Button variante="fantasma" tamanho="sm" onClick={() => setBuscando((v) => !v)}>
          {buscando ? <X size={14} /> : <Link2 size={14} />}
          <span>{buscando ? 'Fechar' : 'Vincular insumo'}</span>
        </Button>
      </div>
      {buscando && (
        <BuscaInsumo
          buscar={(t, ex, g) => catalogoService.buscarCandidatos(t, ex, g)}
          excluirId={SEM_EXCLUSAO}
          selecionadoId=""
          onSelecionar={vincular}
          jaUsados={itens.map((i) => i.id)}
          autoFocus
        />
      )}
      {itens.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {itens.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span className="truncate text-slate-800" title={i.descricao}>{i.descricao} <span className="text-slate-500">({i.unidade})</span></span>
              <IconButton rotulo="Desvincular insumo" tamanho="sm" tom="perigo" onClick={() => desvincular(i.id)}>
                <X size={12} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
