import { useEffect, useState } from 'react';
import { Check, Link2, Pencil, X } from 'lucide-react';
import { CotacaoFornecedor } from '../../types';
import { cotacaoVencida, formatBRL } from '../../lib/preco';
import { hojeISO } from '../../lib/data';
import { lerDecimal } from '../../lib/validacao';
import { catalogoService } from '../../services/catalogoService';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import { Button, Chip, IconButton, Input, Typography } from '../ui';
import BuscaInsumo from './BuscaInsumo';

// Nenhum insumo é "a própria composição" aqui; o id nulo só satisfaz o filtro `neq` da busca.
const SEM_EXCLUSAO = '00000000-0000-0000-0000-000000000000';

/** Insumos do catálogo que este fornecedor declara fornecer — o lado inverso de FornecedoresDoInsumo. */
interface Props {
  fornecedorId: string;
  onAddCotacao: (insumoId: string, quote: CotacaoFornecedor) => Promise<CotacaoFornecedor | null>;
}

export default function InsumosDoFornecedor({ fornecedorId, onAddCotacao }: Props) {
  const { toast } = useFeedback();
  const [itens, setItens] = useState<{ id: string; descricao: string; unidade: string }[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [cotacoes, setCotacoes] = useState<Map<string, CotacaoFornecedor>>(new Map());
  const [editando, setEditando] = useState<string | null>(null);
  const [preco, setPreco] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    catalogoService.insumosDoFornecedor(fornecedorId)
      .then((r) => { if (vivo) setItens(r); })
      .catch((e) => toast.error('Falha ao carregar os insumos do fornecedor.', mensagemDeErro(e)));
    catalogoService.cotacoesDoFornecedor(fornecedorId)
      .then((m) => { if (vivo) setCotacoes(m); })
      .catch((e) => toast.error('Falha ao carregar as cotações do fornecedor.', mensagemDeErro(e)));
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

  // Cotação é insert-only: "editar o preço" registra uma cotação nova, e o
  // histórico da anterior fica preservado.
  const salvarPreco = async (insumoId: string) => {
    const valor = lerDecimal(preco);
    if (Number.isNaN(valor) || valor <= 0) {
      toast.error('Preço inválido.', 'Informe um valor maior que zero — ex.: 12,50.');
      return;
    }
    setSalvando(true);
    const criada = await onAddCotacao(insumoId, {
      fornecedorId,
      precoUnitario: valor,
      dataCotacao: hojeISO(),
      validadeDias: cotacoes.get(insumoId)?.validadeDias ?? 30,
      ativa: true,
    });
    setSalvando(false);
    if (!criada) return;
    setCotacoes((m) => new Map(m).set(insumoId, criada));
    setEditando(null);
    toast.success('Preço registrado.');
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
            <li key={i.id} className="space-y-1.5 py-1.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-slate-800" title={i.descricao}>{i.descricao} <span className="text-slate-500">({i.unidade})</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  {cotacoes.has(i.id) ? (
                    <>
                      <span className="font-mono text-slate-900">{formatBRL(cotacoes.get(i.id)!.precoUnitario)}</span>
                      {cotacaoVencida(cotacoes.get(i.id)!) && <Chip tom="atencao">Vencida</Chip>}
                    </>
                  ) : (
                    <Chip tom="atencao">Sem preço</Chip>
                  )}
                  <IconButton
                    rotulo={cotacoes.has(i.id) ? 'Atualizar preço' : 'Informar preço'}
                    tamanho="sm"
                    tom="acao"
                    onClick={() => { setEditando(i.id); setPreco(''); }}
                  >
                    <Pencil size={12} />
                  </IconButton>
                  <IconButton rotulo="Desvincular insumo" tamanho="sm" tom="perigo" onClick={() => desvincular(i.id)}>
                    <X size={12} />
                  </IconButton>
                </span>
              </div>
              {editando === i.id && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); salvarPreco(i.id); }}>
                  <Input
                    aria-label={`Preço de ${i.descricao} por ${i.unidade}`}
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={preco}
                    onChange={(e) => setPreco(e.target.value)}
                    icone={<span className="text-xs">R$</span>}
                    sufixo={`/${i.unidade}`}
                    mono
                    autoFocus
                  />
                  <Button type="submit" tamanho="sm" carregando={salvando} disabled={salvando}>
                    <Check size={14} /><span>Salvar</span>
                  </Button>
                  <Button variante="fantasma" tamanho="sm" onClick={() => setEditando(null)}>Cancelar</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
