import { useState } from 'react';
import { formatarPercentual } from '../../lib/percentual';
import { RevisaoProposta } from '../../types';
import { formatarDataBR } from '../../lib/data';
import { formatBRL } from '../../lib/preco';
import { ROTULO_MUDANCA, compararRevisoes } from '../../lib/diffRevisao';
import { Aviso, Card, Select, Typography } from '../ui';

interface Props {
  revisoes: RevisaoProposta[];
}

/**
 * Comparador lado a lado de duas versões congeladas da proposta.
 *
 * As duas seleções vivem aqui: nada fora deste bloco depende de qual par está
 * aberto, e antes elas eram dois `useState` no componente de 2.100 linhas.
 */
export default function ComparadorRevisoes({ revisoes }: Props) {
  const [versaoA, setVersaoA] = useState<number | ''>('');
  const [versaoB, setVersaoB] = useState<number | ''>('');

  return (
    <div
      id="revisoes-comparison-widget"
      className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-left"
    >
      <span className="text-xs font-semibold text-slate-500 block">
        Comparador de Versões Lado a Lado
      </span>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Revisão Base (A)
          </label>
          <Select
            value={versaoA}
            onChange={(e) => setVersaoA(e.target.value ? parseInt(e.target.value) : '')} className="font-medium cursor-pointer"
          >
            <option value="">Selecione...</option>
            {revisoes.map((r) => (
              <option key={r.versao} value={r.versao}>
                Versão v{r.versao}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Revisão Comparada (B)
          </label>
          <Select
            value={versaoB}
            onChange={(e) => setVersaoB(e.target.value ? parseInt(e.target.value) : '')} className="font-medium cursor-pointer"
          >
            <option value="">Selecione...</option>
            {revisoes.map((r) => (
              <option key={r.versao} value={r.versao}>
                Versão v{r.versao}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <Diferencas revisoes={revisoes} versaoA={versaoA} versaoB={versaoB} />
    </div>
  );
}

function Diferencas({
  revisoes,
  versaoA,
  versaoB,
}: Props & { versaoA: number | ''; versaoB: number | '' }) {
  if (versaoA === '' || versaoB === '') return null;
  if (versaoA === versaoB) {
    return (
      <Typography type="body-xs" color="muted" className="italic">
        Selecione duas revisões diferentes para ver as diferenças.
      </Typography>
    );
  }

  const revA = revisoes.find((r) => r.versao === versaoA);
  const revB = revisoes.find((r) => r.versao === versaoB);
  if (!revA || !revB) return null;

  const diff = compararRevisoes(revA, revB);
  const deltaVal = diff.deltaValor;

  return (
    <Card className="space-y-3">
      <div className="grid grid-cols-2 gap-3 divide-x divide-slate-100">
        <div className="space-y-1">
          <span className="text-xs font-semibold text-slate-500 block">
            Versão v{revA.versao}
          </span>
          <Typography type="body-sm" weight="semibold" className="font-mono">{formatBRL(revA.valor)}</Typography>
          <Typography type="body-xs" color="muted" className="font-mono">Em: {formatarDataBR(revA.data)}</Typography>
          <Typography type="body-xs" color="muted" className="italic mt-1 leading-relaxed">"{revA.alteracoes}"</Typography>
        </div>

        <div className="pl-3 space-y-1">
          <span className="text-xs font-semibold text-slate-500 block">
            Versão v{revB.versao}
          </span>
          <Typography type="body-sm" weight="semibold" className="font-mono">{formatBRL(revB.valor)}</Typography>
          <Typography type="body-xs" color="muted" className="font-mono">Em: {formatarDataBR(revB.data)}</Typography>
          <Typography type="body-xs" color="muted" className="italic mt-1 leading-relaxed">"{revB.alteracoes}"</Typography>
        </div>
      </div>

      {/* O que mudou, item a item */}
      {diff.comparavel && (
        <div className="border-t border-slate-100 pt-2 space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="text-xs font-semibold text-slate-500">
              O que mudou na composição
            </span>
            {diff.inalterados > 0 && (
              <span className="text-xs text-slate-500">
                {diff.inalterados} {diff.inalterados === 1 ? 'item inalterado' : 'itens inalterados'}
              </span>
            )}
          </div>

          {diff.parcial && (
            <Aviso tom="atencao">
              <span className="text-xs leading-relaxed">
                Uma das versões não tem composição congelada, então a comparação mostra o orçamento
                inteiro como novidade.
              </span>
            </Aviso>
          )}

          {diff.linhas.length === 0 ? (
            <Typography type="body-xs" color="muted" className="italic">
              Os itens são idênticos nas duas versões
              {diff.deltaBdi !== 0 ? ' — a diferença veio só do BDI.' : '.'}
            </Typography>
          ) : (
            <div className="space-y-1">
              {diff.linhas.map((linha) => (
                <div
                  key={linha.chave}
                  className="flex items-start justify-between gap-2 bg-slate-50 rounded-lg px-1.5 py-1"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-xs font-semibold px-1 py-0.5 rounded-lg shrink-0 ${
                          linha.tipo === 'adicionado'
                            ? 'bg-emerald-100 text-emerald-700'
                            : linha.tipo === 'removido'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-sky-100 text-sky-700'
                        }`}
                      >
                        {ROTULO_MUDANCA[linha.tipo]}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {linha.descricao}
                      </span>
                    </div>
                    {linha.antes && linha.depois && (
                      <div className="text-xs text-slate-500 font-mono mt-0.5 pl-1">
                        {linha.antes.quantidade !== linha.depois.quantidade && (
                          <span className="mr-2">
                            {linha.antes.quantidade} → {linha.depois.quantidade} {linha.unidade}
                          </span>
                        )}
                        {linha.antes.precoUnitario !== linha.depois.precoUnitario && (
                          <span>
                            {formatBRL(linha.antes.precoUnitario)} →{' '}
                            {formatBRL(linha.depois.precoUnitario)}
                          </span>
                        )}
                      </div>
                    )}
                    {!linha.antes && linha.depois && (
                      <div className="text-xs text-slate-500 font-mono mt-0.5 pl-1">
                        {linha.depois.quantidade} {linha.unidade} ×{' '}
                        {formatBRL(linha.depois.precoUnitario)}
                      </div>
                    )}
                    {linha.antes && !linha.depois && (
                      <div className="text-xs text-slate-500 font-mono mt-0.5 pl-1">
                        {linha.antes.quantidade} {linha.unidade} ×{' '}
                        {formatBRL(linha.antes.precoUnitario)}
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold shrink-0 ${
                      linha.deltaTotal > 0
                        ? 'text-rose-700'
                        : linha.deltaTotal < 0
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {linha.deltaTotal > 0 ? '+' : linha.deltaTotal < 0 ? '−' : ''}
                    {formatBRL(Math.abs(linha.deltaTotal))}
                  </span>
                </div>
              ))}
            </div>
          )}

          {diff.deltaBdi !== 0 && (
            <div className="flex justify-between text-xs px-1.5">
              <span className="text-slate-500 font-semibold">BDI</span>
              <span className="font-mono font-semibold text-slate-800">
                {formatarPercentual(revA.bdiPercentual)} → {formatarPercentual(revB.bdiPercentual)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Comparativo de diferença */}
      <div className="border-t border-slate-100 pt-2 flex justify-between items-center text-sm">
        <span className="font-semibold text-slate-500">Diferença Financeira:</span>
        <div className="text-right">
          <span className={`font-mono font-semibold ${deltaVal >= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            {deltaVal >= 0 ? '+' : ''}
            {formatBRL(deltaVal)}
          </span>
          <span
            className={`text-xs font-semibold font-mono ml-1.5 px-1 rounded-lg ${
              deltaVal >= 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {deltaVal >= 0 ? '+' : ''}
            {formatarPercentual(diff.deltaPercentual)}
          </span>
        </div>
      </div>
    </Card>
  );
}
