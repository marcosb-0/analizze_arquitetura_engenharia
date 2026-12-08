import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import type { EmpresaConfig, EtapaCronograma, Projeto } from '../../../types';
import { rdoService, type Rdo } from '../../../services/rdoService';
import { formatarDataBR } from '../../../lib/data';
import { usePresenca } from '../../../hooks/usePresenca';
import { useArmadilhaDeFoco } from '../../../hooks/useArmadilhaDeFoco';
import { useEscapeParaFechar } from '../../../hooks/useEscapeParaFechar';
import { Button } from '../../ui';

const titulo = 'text-sm font-bold text-slate-900 border-b border-slate-200 pb-1 uppercase tracking-wider';

/**
 * RDO impresso (plano-abertura-obra.md §7.9): um ou vários dias, um por página.
 * Mesmo caminho do contrato (DocumentoContrato): portal, `window.print()` e o CSS
 * de impressão de index.css. As fotos são URLs assinadas: o botão espera todas.
 */
export default function DocumentoRdo({ aberto, onFechar, rdos, projeto, cliente, responsavel, etapas, timbre }: {
  aberto: boolean;
  onFechar: () => void;
  /** Em ordem de data; cada um vira uma página. */
  rdos: Rdo[];
  projeto: Projeto;
  cliente?: string;
  responsavel?: string;
  etapas: EtapaCronograma[];
  timbre: EmpresaConfig | null;
}) {
  const armadilha = useArmadilhaDeFoco<HTMLDivElement>(aberto);
  useEscapeParaFechar(aberto, onFechar);
  const { montado, saindo } = usePresenca(aberto, 150);
  const [urls, setUrls] = useState<Record<string, string | null>>({});

  const caminhos = useMemo(() => rdos.flatMap((r) => r.fotos.map((f) => f.storagePath)), [rdos]);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    void Promise.all(caminhos.map(async (c) => [c, await rdoService.fotoUrl(c)] as const))
      .then((pares) => { if (vivo) setUrls(Object.fromEntries(pares)); });
    return () => { vivo = false; };
  }, [aberto, caminhos]);
  const carregando = caminhos.some((c) => !(c in urls));
  const nomeEtapa = (id: string | null) => etapas.find((e) => e.id === id)?.nome;

  return (
    <>
      {montado && createPortal(
        <div id="pdf-print-overlay" role="dialog" aria-modal="true" aria-label="Visualização de impressão do RDO"
          className="fixed inset-0 bg-carcaca/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div ref={armadilha} className={`${saindo ? 'anim-dialogo-sai' : 'anim-dialogo-entra'} bg-superficie rounded-lg shadow-2xl w-full max-w-4xl flex flex-col h-[90vh]`}>
            <div className="no-print p-3 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <Printer size={18} className="text-blue-600" />
                <h3 className="font-bold text-slate-800 text-base">
                  {rdos.length === 1 ? `RDO de ${formatarDataBR(rdos[0].data)}` : `${rdos.length} RDOs`}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <Button tamanho="sm" disabled={carregando || !rdos.length} carregando={carregando} onClick={() => window.print()}>
                  <Printer size={12} /><span>{carregando ? 'Carregando fotos…' : 'Salvar PDF / imprimir'}</span>
                </Button>
                <Button variante="secundario" tamanho="sm" onClick={onFechar}>Fechar</Button>
              </div>
            </div>

            <div id="pdf-document-body" data-ilha="clara" className="flex-1 p-10 bg-superficie overflow-y-auto font-sans text-slate-800 print:p-0">
              {!rdos.length && <p className="text-sm text-slate-500">Nenhum RDO no período.</p>}
              {rdos.map((r, i) => {
                const propria = r.efetivo.filter((e) => e.tipo === 'Própria').reduce((s, e) => s + e.quantidade, 0);
                const terceiros = r.efetivo.filter((e) => e.tipo === 'Terceirizada').reduce((s, e) => s + e.quantidade, 0);
                return (
                  <section key={r.id} className={`max-w-3xl mx-auto space-y-5 text-left ${i > 0 ? 'mt-12 print:mt-0 break-before-page' : ''}`}>
                    <div className="flex justify-between items-start border-b-2 border-blue-600 pb-4">
                      <div className="flex items-start gap-3 min-w-0">
                        {timbre?.logoUrl && <img src={timbre.logoUrl} alt={`Logotipo de ${timbre.razaoSocial}`} className="h-12 w-auto max-w-[140px] object-contain shrink-0" />}
                        <div className="min-w-0">
                          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">{timbre?.razaoSocial ?? ''}</h1>
                          {(timbre?.cnpj || timbre?.crea) && (
                            <p className="text-xs text-slate-500 font-mono">
                              {[timbre.cnpj && `CNPJ: ${timbre.cnpj}`, timbre.crea && `CREA: ${timbre.crea}`].filter(Boolean).join(' | ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">Relatório Diário de Obra</h2>
                        <span className="text-sm font-mono font-bold text-blue-600 block">{formatarDataBR(r.data)}</span>
                      </div>
                    </div>

                    {r.situacao === 'Rascunho' && (
                      <p className="text-center text-sm font-bold text-amber-800 border-2 border-amber-600 rounded py-1.5 uppercase tracking-wider">
                        Rascunho — sujeito a alteração
                      </p>
                    )}

                    <table className="w-full text-sm border border-slate-200">
                      <tbody className="divide-y divide-slate-200">
                        {([
                          ['Obra', [projeto.codigo, projeto.nome].filter(Boolean).join(' — ')],
                          ['Cliente', cliente ?? '—'],
                          ['Endereço', projeto.enderecoObra || '—'],
                          ['Clima', `Manhã: ${r.climaManha ?? 'não informado'} · Tarde: ${r.climaTarde ?? 'não informado'}`],
                        ] as const).map(([k, v]) => (
                          <tr key={k}><th scope="row" className="p-1.5 bg-slate-50 font-semibold text-slate-600 w-32 text-left">{k}</th><td className="p-1.5">{v}</td></tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="quebra-evitar space-y-1.5">
                      <h3 className={titulo}>Efetivo — {propria + terceiros} pessoa(s): {propria} própria(s), {terceiros} terceirizada(s)</h3>
                      {r.efetivo.length ? (
                        <ul className="text-sm text-slate-700 columns-2">
                          {r.efetivo.map((e, j) => <li key={j}>{e.quantidade} × {e.funcao} ({e.tipo.toLowerCase()})</li>)}
                        </ul>
                      ) : <p className="text-sm text-slate-500">Não registrado.</p>}
                    </div>

                    <div className="quebra-evitar space-y-1.5">
                      <h3 className={titulo}>Equipamentos</h3>
                      {r.equipamentos.length ? (
                        <ul className="text-sm text-slate-700 columns-2">
                          {r.equipamentos.map((e, j) => <li key={j}>{e.quantidade} × {e.nome}</li>)}
                        </ul>
                      ) : <p className="text-sm text-slate-500">Não registrado.</p>}
                    </div>

                    <div className="space-y-1.5">
                      <h3 className={titulo}>Atividades executadas</h3>
                      {r.atividades.length ? (
                        <ol className="text-sm text-slate-700 list-decimal pl-5 space-y-0.5">
                          {r.atividades.map((a, j) => (
                            <li key={j}>{a.descricao}{a.etapaId && <span className="text-slate-500"> — {nomeEtapa(a.etapaId) ?? 'etapa removida'}</span>}</li>
                          ))}
                        </ol>
                      ) : <p className="text-sm text-slate-500">Nenhuma atividade registrada.</p>}
                    </div>

                    <div className="quebra-evitar space-y-1.5">
                      <h3 className={titulo}>Ocorrências</h3>
                      <p className="text-sm text-slate-700 whitespace-pre-line">{r.ocorrencias || 'Sem ocorrências.'}</p>
                    </div>

                    {r.fotos.length > 0 && (
                      <div className="space-y-1.5">
                        <h3 className={titulo}>Registro fotográfico ({r.fotos.length})</h3>
                        <div className="grid grid-cols-3 gap-2">
                          {r.fotos.map((f) => (
                            <figure key={f.id} className="quebra-evitar">
                              {urls[f.storagePath]
                                ? <img src={urls[f.storagePath]!} alt={f.nome} className="w-full aspect-[4/3] object-cover rounded border border-slate-200" />
                                : <div className="w-full aspect-[4/3] rounded border border-slate-200 bg-slate-50 grid place-items-center text-xs text-slate-500">Foto indisponível</div>}
                              <figcaption className="text-xs text-slate-500 truncate">{f.nome}</figcaption>
                            </figure>
                          ))}
                        </div>
                      </div>
                    )}

                    {r.situacao === 'Fechado' && r.fechadoEm && (
                      <p className="text-xs text-slate-500">Fechado em {new Date(r.fechadoEm).toLocaleString('pt-BR')}.</p>
                    )}

                    <div className="grid grid-cols-2 gap-10 pt-10 quebra-evitar">
                      <div className="text-center space-y-1 border-t border-slate-300 pt-2">
                        <p className="text-sm font-bold text-slate-800">{responsavel ?? 'Responsável pela obra'}</p>
                        <p className="text-xs text-slate-500">Responsável pela obra</p>
                      </div>
                      <div className="text-center space-y-1 border-t border-slate-300 pt-2">
                        <p className="text-sm font-bold text-slate-800">{cliente ?? 'Fiscalização'}</p>
                        <p className="text-xs text-slate-500">Fiscalização / cliente</p>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
