import { useEffect, useMemo, useState } from 'react';
import { Download, Search, Star } from 'lucide-react';
import { CotacaoFornecedor, Fornecedor } from '../../types';
import { catalogoService } from '../../services/catalogoService';
import { cotacaoVencida, formatBRL, idadeCotacao, normalizaBusca } from '../../lib/preco';
import { csvComparativo, menorPrecoVigente, variacaoPercentual } from '../../lib/catalogo/comparativo';
import { mensagemDeErro } from '../../lib/erros';
import { hojeISO } from '../../lib/data';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Button, Card, FOCO, Input, TableWrap, Td, Th, Typography } from '../ui';
import SelectGrupo from './SelectGrupo';

/**
 * Insumos nas linhas, fornecedores nas colunas: o mesmo item lado a lado.
 * Só entram insumos com ao menos uma cotação ativa e fornecedores que cotaram
 * alguma coisa. O menor preço VIGENTE de cada linha vai em verde; cotação
 * vencida aparece apagada e não concorre.
 */
interface Props {
  fornecedores: Fornecedor[];
  /** Leva à ficha do fornecedor, na aba de insumos e preços. */
  onAbrirFornecedor: (fornecedorId: string) => void;
}

export default function ComparativoCotacoes({ fornecedores, onAbrirFornecedor }: Props) {
  const { toast } = useFeedback();
  const [dados, setDados] = useState<Awaited<ReturnType<typeof catalogoService.cotacoesParaComparativo>> | null>(null);
  const [busca, setBusca] = useState('');
  const [grupoId, setGrupoId] = useState<string | undefined>();

  useEffect(() => {
    let vivo = true;
    catalogoService.cotacoesParaComparativo()
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { toast.error('Falha ao carregar o comparativo.', mensagemDeErro(e)); if (vivo) setDados({ insumos: [], cotacoes: [] }); });
    return () => { vivo = false; };
  }, [toast]);

  const { colunas, linhas } = useMemo(() => {
    if (!dados) return { colunas: [] as Fornecedor[], linhas: [] };
    const porInsumo = new Map<string, Map<string, CotacaoFornecedor>>();
    for (const c of dados.cotacoes) {
      const m = porInsumo.get(c.insumoId) ?? new Map();
      m.set(c.fornecedorId!, c);
      porInsumo.set(c.insumoId, m);
    }
    const idsForn = new Set(dados.cotacoes.map((c) => c.fornecedorId));
    const termo = normalizaBusca(busca);
    return {
      colunas: fornecedores.filter((f) => idsForn.has(f.id)).sort((a, b) => a.empresa.localeCompare(b.empresa, 'pt-BR')),
      linhas: dados.insumos
        .filter((i) => porInsumo.has(i.id) && (!termo || normalizaBusca(i.descricao).includes(termo)) && (!grupoId || i.grupo_id === grupoId))
        .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
        .map((i) => {
          const cotacoes = porInsumo.get(i.id)!;
          const lista = [...cotacoes.values()];
          // Só há "menor" quando há com quem comparar: a única cotação é sempre a menor.
          const concorrentes = lista.filter((c) => !cotacaoVencida(c)).length;
          return { insumo: i, cotacoes, menor: concorrentes >= 2 ? menorPrecoVigente(lista) : null };
        }),
    };
  }, [dados, fornecedores, busca, grupoId]);

  // Exporta o que está na tela (filtros incluídos), só com preço vigente: vencida não é preço para negociar.
  const exportar = () => {
    const csv = csvComparativo(
      colunas.map((f) => f.empresa),
      linhas.map(({ insumo, cotacoes }) => ({
        insumo: insumo.descricao,
        unidade: insumo.unidade,
        precos: colunas.map((f) => {
          const c = cotacoes.get(f.id);
          return c && !cotacaoVencida(c) ? c.precoUnitario : null;
        }),
      })),
    );
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `comparativo-de-precos-${hojeISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!dados) return <div className="flex justify-center py-16"><Spinner size={20} /></div>;

  return (
    <Card
      semPadding
      className="col-span-full max-w-full overflow-hidden"
      // A tabela só cresce com os fornecedores: coluna do insumo (18rem) + 10rem por fornecedor.
      // Sem isso, com 1 ou 2 fornecedores o preço ficava a 1000px do nome.
      style={{ maxWidth: `${Math.max(40, 18 + colunas.length * 10)}rem` }}
    >
      <div className="space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-sm" type="text" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar insumo…" aria-label="Buscar insumo no comparativo" icone={<Search size={14} aria-hidden="true" />} />
          <SelectGrupo value={grupoId} onChange={setGrupoId} largura="automatica" />
          <Button variante="secundario" tamanho="sm" onClick={exportar} disabled={linhas.length === 0} className="ml-auto" title="Baixa em CSV o que está na tela, só com preços vigentes">
            <Download size={14} /><span>Exportar CSV</span>
          </Button>
        </div>
        <Typography type="body-xs" color="muted">
          Menor preço vigente em verde · cotação vencida em cinza e fora da comparação · "—" = não cotou.
        </Typography>
      </div>
      {linhas.length === 0 ? (
        <Typography type="body-sm" color="muted" className="px-4 pb-6 text-center">
          {dados.cotacoes.length === 0
            ? 'Ainda não há cotações. Registre preços na ficha do fornecedor ou na aba Preço do insumo.'
            : 'Nenhum insumo encontrado.'}
        </Typography>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th fixa className="w-72 min-w-56">Insumo</Th>
              {colunas.map((f) => <Th key={f.id} align="right" className="min-w-40">{f.empresa}</Th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ insumo, cotacoes, menor }) => (
              <tr key={insumo.id}>
                <Td fixa className="max-w-72">
                  <span className="block truncate font-semibold text-slate-900" title={insumo.descricao}>{insumo.descricao}</span>
                  <span className="text-xs text-slate-500">por {insumo.unidade}</span>
                </Td>
                {colunas.map((f) => {
                  const c = cotacoes.get(f.id);
                  if (!c) return <Td key={f.id} align="right" className="text-slate-500">—</Td>;
                  const vencida = cotacaoVencida(c);
                  const melhor = !vencida && menor !== null && c.precoUnitario === menor;
                  const dif = menor !== null && !vencida && c.precoUnitario > menor ? variacaoPercentual(c.precoUnitario, menor) : null;
                  return (
                    <Td key={f.id} align="right" mono className={melhor ? 'font-semibold text-emerald-700' : vencida ? 'text-slate-500' : 'text-slate-900'}>
                      <button
                        type="button"
                        onClick={() => onAbrirFornecedor(f.id)}
                        title={`Abrir ${f.empresa}: histórico e novo preço`}
                        className={`inline-flex flex-col items-end rounded-lg px-1 hover:bg-slate-100 ${FOCO}`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {melhor && <Star size={12} role="img" aria-label="Menor preço" />}
                          {formatBRL(c.precoUnitario)}
                        </span>
                        {dif !== null && <span className="text-xs font-normal text-slate-500">+{dif.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>}
                        <span className="text-xs font-normal text-slate-500">{vencida ? 'vencida · ' : ''}há {idadeCotacao(c)} d</span>
                      </button>
                    </Td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </Card>
  );
}
