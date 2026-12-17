import { useEffect, useState } from 'react';
import { Link2, X } from 'lucide-react';
import { CotacaoFornecedor, Fornecedor } from '../../types';
import { catalogoService } from '../../services/catalogoService';
import { cotacaoVencida, formatBRL } from '../../lib/preco';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import { Button, Chip, IconButton, Select, Titulo, Typography } from '../ui';

/**
 * Quem fornece este insumo — com cotação vigente, vencida ou ainda sem preço.
 * O vínculo nasce sozinho ao registrar uma cotação; aqui ele também pode ser
 * declarado antes, para o fornecedor aparecer como "falta cotar".
 */
interface Props {
  insumoId: string;
  fornecedores: Fornecedor[];
  cotacoes: CotacaoFornecedor[];
}

export default function FornecedoresDoInsumo({ insumoId, fornecedores, cotacoes }: Props) {
  const { toast } = useFeedback();
  const [ids, setIds] = useState<string[]>([]);
  const [novo, setNovo] = useState('');

  // `cotacoes.length` recarrega a lista quando uma cotação nova cria o vínculo.
  useEffect(() => {
    let vivo = true;
    catalogoService.fornecedoresDoInsumo(insumoId)
      .then((r) => { if (vivo) setIds(r); })
      .catch((e) => toast.error('Falha ao carregar fornecedores do item.', mensagemDeErro(e)));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insumoId, cotacoes.length]);

  const nome = (id: string) => fornecedores.find((f) => f.id === id)?.empresa ?? 'Fornecedor removido';
  const disponiveis = fornecedores.filter((f) => f.ativo && !ids.includes(f.id));

  const vincular = async () => {
    if (!novo) return;
    try {
      await catalogoService.vincularFornecedor(insumoId, novo);
      setIds((l) => [...l, novo]);
      setNovo('');
    } catch (e) {
      toast.error('Não foi possível vincular.', mensagemDeErro(e));
    }
  };

  const desvincular = async (id: string) => {
    try {
      await catalogoService.desvincularFornecedor(insumoId, id);
      setIds((l) => l.filter((x) => x !== id));
    } catch (e) {
      toast.error('Não foi possível desvincular.', mensagemDeErro(e));
    }
  };

  const situacao = (fid: string) => {
    const dele = cotacoes.filter((c) => c.fornecedorId === fid && c.ativa);
    if (dele.length === 0) return { tom: 'atencao' as const, texto: 'Falta cotar', preco: undefined };
    const vigente = dele.find((c) => !cotacaoVencida(c));
    if (vigente) return { tom: 'positivo' as const, texto: 'Cotado', preco: vigente.precoUnitario };
    return { tom: 'atencao' as const, texto: 'Cotação vencida', preco: undefined };
  };

  return (
    <section className="space-y-3">
      <Titulo papel="bloco" como="h3" className="flex h-7 items-center">Fornecedores deste item</Titulo>
      {ids.length === 0 ? (
        <Typography type="body-sm" color="muted">
          Nenhum fornecedor vinculado. Registrar uma cotação já vincula quem cotou.
        </Typography>
      ) : (
        <ul className="divide-y divide-slate-100">
          {ids.map((id) => {
            const s = situacao(id);
            return (
              <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate font-semibold text-slate-900">{nome(id)}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {s.preco !== undefined && <span className="font-mono text-slate-900">{formatBRL(s.preco)}</span>}
                  <Chip tom={s.tom}>{s.texto}</Chip>
                  {s.texto === 'Falta cotar' && (
                    <IconButton rotulo="Desvincular fornecedor" tamanho="sm" tom="perigo" onClick={() => desvincular(id)}>
                      <X size={12} />
                    </IconButton>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {disponiveis.length > 0 && (
        <div className="flex gap-2">
          <Select aria-label="Fornecedor a vincular" value={novo} onChange={(e) => setNovo(e.target.value)}>
            <option value="">Vincular fornecedor…</option>
            {disponiveis.map((f) => <option key={f.id} value={f.id}>{f.empresa}</option>)}
          </Select>
          <Button variante="secundario" tamanho="sm" onClick={vincular} disabled={!novo}>
            <Link2 size={14} /><span>Vincular</span>
          </Button>
        </div>
      )}
    </section>
  );
}
