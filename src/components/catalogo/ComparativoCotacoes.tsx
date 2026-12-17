import { useEffect, useMemo, useState } from 'react';
import { Search, Star } from 'lucide-react';
import { CotacaoFornecedor, Fornecedor } from '../../types';
import { catalogoService } from '../../services/catalogoService';
import { cotacaoVencida, formatBRL, normalizaBusca } from '../../lib/preco';
import { menorPrecoVigente } from '../../lib/catalogo/comparativo';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Card, Input, TableWrap, Td, Th, Typography } from '../ui';

/**
 * Insumos nas linhas, fornecedores nas colunas: o mesmo item lado a lado.
 * Só entram insumos com ao menos uma cotação ativa e fornecedores que cotaram
 * alguma coisa. O menor preço VIGENTE de cada linha vai em verde; cotação
 * vencida aparece apagada e não concorre.
 */
export default function ComparativoCotacoes({ fornecedores }: { fornecedores: Fornecedor[] }) {
  const { toast } = useFeedback();
  const [dados, setDados] = useState<Awaited<ReturnType<typeof catalogoService.cotacoesParaComparativo>> | null>(null);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    let vivo = true;
    catalogoService.cotacoesParaComparativo()
      .then((d) => { if (vivo) setDados(d); })
      .catch((e) => { toast.error('Falha ao carregar o comparativo.', mensagemDeErro(e)); if (vivo) setDados({ insumos: [], cotacoes: [] }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        .filter((i) => porInsumo.has(i.id) && (!termo || normalizaBusca(i.descricao).includes(termo)))
        .sort((a, b) => a.descricao.localeCompare(b.descricao, 'pt-BR'))
        .map((i) => {
          const cotacoes = porInsumo.get(i.id)!;
          return { insumo: i, cotacoes, menor: menorPrecoVigente([...cotacoes.values()]) };
        }),
    };
  }, [dados, fornecedores, busca]);

  if (!dados) return <div className="flex justify-center py-16"><Spinner size={20} /></div>;

  return (
    <Card semPadding className="col-span-full overflow-hidden">
      <div className="space-y-2 p-4">
        <Input type="text" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar insumo…" aria-label="Buscar insumo no comparativo" icone={<Search size={14} aria-hidden="true" />} />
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
              <Th fixa className="min-w-56">Insumo</Th>
              {colunas.map((f) => <Th key={f.id} align="right">{f.empresa}</Th>)}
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
                  return (
                    <Td key={f.id} align="right" mono className={melhor ? 'font-semibold text-emerald-700' : vencida ? 'text-slate-500' : 'text-slate-900'}>
                      <span className="inline-flex items-center gap-1">
                        {melhor && <Star size={12} aria-label="Menor preço" />}
                        {formatBRL(c.precoUnitario)}
                      </span>
                      {vencida && <span className="block text-xs">vencida</span>}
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
