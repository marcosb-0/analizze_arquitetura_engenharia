import { useMemo } from 'react';
import { formatarPercentual } from '../../lib/percentual';
import { Cliente, ComponenteItemProposta, EmpresaConfig, FolhaComposicao, ItemProposta, Proposta, SecaoProposta } from '../../types';
import { calcularMateriaisProposta, MODALIDADES } from '../../lib/materiaisProposta';
import { formatarDataBR } from '../../lib/data';
import { formatarPrazoCurto } from '../../lib/prazo';
import { formatBRL } from '../../lib/preco';
import { calcularTotaisDocumento, type LinhaDocumento, type TotaisDocumento } from '../../lib/documentoProposta';
import { dividirPorNatureza, naturezasForaDaModalidade } from '../../lib/divisaoNatureza';
import { bdiPodeSerLinha } from '../../lib/apresentacaoProposta';
import { SecaoNumerada, corpoEmLinhas, ehLista, montarDocumento } from '../../lib/secoesProposta';
import { rotuloCategoriaInsumo } from '../../constants/categorias';

/**
 * Um bloco de texto do documento.
 *
 * Corpo de várias linhas vira marcadores — é como "Condições comerciais"
 * continua saindo do jeito que sempre saiu, quando era um `text[]` na
 * configuração da empresa. Uma linha só é parágrafo: um bullet solto na frente
 * do escopo transformaria texto corrido numa lista de um item.
 */
function BlocoDeTexto({ secao }: { secao: SecaoNumerada }) {
  return (
    <div className="space-y-1.5 quebra-evitar">
      <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-1 uppercase tracking-wider">
        {secao.numero}. {secao.titulo}
      </h3>
      {ehLista(secao.corpo) ? (
        <ul className="space-y-0.5">
          {corpoEmLinhas(secao.corpo).map((linha, i) => (
            <li key={i} className="text-sm text-slate-700 leading-relaxed flex gap-1.5">
              {/* Sem cor própria: herda a do item. Um marcador acinzentado
                  desaparece no papel, que é onde este componente vive. */}
              <span className="shrink-0" aria-hidden>•</span>
              <span>{linha}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{secao.corpo}</p>
      )}
    </div>
  );
}

/** Uma linha de composição no papel — da cópia da proposta ou do catálogo. */
type LinhaComposicao = Pick<ComponenteItemProposta, 'id' | 'descricao' | 'categoria' | 'unidade' | 'coeficiente'>;

/**
 * Quantidade no papel: 2 casas bastam para comprar (2.094,49 kg), mas um
 * coeficiente pequeno (0,0037 m³) viraria 0 — abaixo de 1, até 4 casas.
 */
const formatarQuantidade = (n: number) =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(n) < 1 ? 4 : 2 });

/**
 * Uma linha da planilha e, se pedido, a composição do serviço logo abaixo.
 *
 * A composição sai com QUANTIDADE (quantidade do serviço × coeficiente) e sem
 * preço: o preço do componente é custo, e o preço de venda do serviço já está
 * na linha de cima. Imprimir os dois poria a margem no papel pela porta dos
 * fundos — o que a opção do BDI embutido existe para evitar.
 */
function LinhaServico({
  numero,
  linha,
  comPreco,
  componentes,
}: {
  numero: number;
  linha: LinhaDocumento;
  comPreco: boolean;
  componentes?: LinhaComposicao[];
}) {
  return (
    <>
      <tr>
        <td className="p-2 font-mono text-slate-500">{numero}</td>
        <td className="p-2 font-medium">{linha.item.descricao}</td>
        <td className="p-2 font-mono text-slate-500 whitespace-nowrap">{linha.item.unidade}</td>
        <td className="p-2 font-mono text-right whitespace-nowrap">{formatarQuantidade(linha.item.quantidade)}</td>
        {comPreco && (
          <>
            <td className="p-2 font-mono text-right">{formatBRL(linha.precoUnitario)}</td>
            <td className="p-2 font-mono font-bold text-right">{formatBRL(linha.total)}</td>
          </>
        )}
      </tr>
      {componentes?.map((c, j) => (
        <tr key={c.id} className="text-slate-600 border-t-0">
          <td className="py-1 px-2 font-mono text-xs text-slate-500">{numero}.{j + 1}</td>
          <td className="py-1 px-2 pl-5 text-xs">
            {c.descricao}
            <span className="text-slate-500"> · {rotuloCategoriaInsumo(c.categoria)}</span>
          </td>
          <td className="py-1 px-2 font-mono text-xs text-slate-500 whitespace-nowrap">{c.unidade}</td>
          <td className="py-1 px-2 font-mono text-xs text-right whitespace-nowrap">
            {formatarQuantidade(linha.item.quantidade * c.coeficiente)}
          </td>
          {comPreco && <td colSpan={2} />}
        </tr>
      ))}
    </>
  );
}

export interface FolhaPropostaProps {
  proposta: Proposta;
  itens: ItemProposta[];
  secoes: SecaoProposta[];
  cliente?: Cliente;
  timbre: EmpresaConfig;
  /** Composições adaptadas e folhas do catálogo, quando a apresentação pede. */
  componentesAtuais: ComponenteItemProposta[];
  folhasAtuais: FolhaComposicao[];
  /** O quantitativo só aparece com as composições carregadas. */
  materiaisProntos: boolean;
  /** Totais já calculados (link público): o papel não recalcula a partir de preços que ele não recebeu. */
  totaisCongelados?: TotaisDocumento;
  /** Data de emissão impressa (link público); ausente = hoje, na prévia. */
  emitidoEm?: string;
}

/**
 * O papel da proposta: o mesmo na prévia interna e no link público de aceite
 * (§7.2), que recebe estes dados congelados em `proposta_links.documento`.
 */
export default function FolhaProposta({ proposta, itens, secoes, cliente, timbre, componentesAtuais, folhasAtuais, materiaisProntos, totaisCongelados, emitidoEm }: FolhaPropostaProps) {
  const apresentacao = proposta.apresentacao;
  const detalhado = apresentacao.nivel === 'itens';
  const comPrecoUnitario = detalhado && apresentacao.precoUnitario;
  const comComposicao = detalhado && apresentacao.composicao;
  const bdiComoLinha = bdiPodeSerLinha(apresentacao);
  // Sem composição no papel, não há o que esperar: o preço global de uma
  // proposta grande não pode ficar travado atrás de uma consulta inútil.
  // A coluna, não o texto do descritivo: é ela que o valor gravado segue.
  const modalidade = proposta.modalidade ?? '';
  const fora = naturezasForaDaModalidade(modalidade);
  const levantamento = useMemo(
    () => calcularMateriaisProposta(itens, componentesAtuais, folhasAtuais),
    [itens, componentesAtuais, folhasAtuais]
  );
  /**
   * O que a "Composição dos serviços" mostra sob cada item: a cópia adaptada à
   * proposta quando existe; senão, os insumos finais da composição do catálogo
   * — o mesmo que o quantitativo usou, para as duas partes do papel baterem.
   */
  const composicaoPorItem = useMemo(() => {
    const mapa = new Map<string, LinhaComposicao[]>();
    for (const c of [...componentesAtuais].sort((a, b) => a.ordem - b.ordem)) {
      mapa.set(c.itemPropostaId, [...(mapa.get(c.itemPropostaId) ?? []), c]);
    }
    for (const item of itens) {
      if (mapa.has(item.id) || !item.catalogoInsumoId) continue;
      const doCatalogo = folhasAtuais
        .filter(f => f.raizId === item.catalogoInsumoId)
        .sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.descricao.localeCompare(b.descricao, 'pt-BR'))
        .map(f => ({ id: f.insumoId, descricao: f.descricao, categoria: f.categoria, unidade: f.unidade, coeficiente: f.coeficiente }));
      if (doCatalogo.length > 0) mapa.set(item.id, doCatalogo);
    }
    return mapa;
  }, [componentesAtuais, folhasAtuais, itens]);

  // Onde não há parcial somando até o total (preço global, planilha só de
  // quantidades), o BDI não tem linha em que aparecer: vai embutido, e o total
  // continua o mesmo. A preferência gravada não é tocada — volta a valer quando
  // o nível de detalhe voltar a ter onde mostrá-la.
  // O papel mostra só o que a modalidade contrata — o mesmo valor gravado: na
  // "só mão de obra", o material sai de cada linha, do quadro e do total.
  const totais = useMemo(
    () => totaisCongelados ?? calcularTotaisDocumento({ ...proposta, bdiVisivelPdf: proposta.bdiVisivelPdf && bdiComoLinha }, itens),
    [totaisCongelados, proposta, itens, bdiComoLinha]
  );
  const porNatureza = useMemo(() => dividirPorNatureza(totais.linhas, fora), [totais.linhas, fora]);
  const rotuloTotal = modalidade === 'mao_de_obra' ? 'Valor total da mão de obra' : 'Valor total da proposta';
  const colunasAntesDoTotal = comPrecoUnitario ? 5 : 3;

  /**
   * Rede de segurança: proposta sem descritivo nenhum imprime a descrição como
   * seção 1, que é o comportamento que existia antes de 20260810100001. Vale
   * para o instante entre abrir a proposta e o descritivo chegar do servidor —
   * um documento sem escopo algum seria pior do que o de antes.
   */
  const documento = useMemo(
    () =>
      montarDocumento(
        secoes.length > 0
          ? secoes
          : [{ titulo: 'Escopo Técnico e Detalhes', corpo: proposta.descricao, posicao: 'antes', ordem: 0 }]
      ),
    [secoes, proposta.descricao]
  );


  return (
              <div className="proposta-papel max-w-3xl mx-auto space-y-6 text-left">
                {/* Cabeçalho: tudo vem de empresa_config, editável na aba
                    Empresa. Antes era constante de código — trocar um telefone
                    no papel entregue ao cliente exigia deploy. */}
                <div className="flex justify-between items-start border-b-2 border-blue-600 pb-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {timbre.logoUrl && (
                      <img
                        src={timbre.logoUrl}
                        alt={`Logotipo de ${timbre.razaoSocial}`}
                        className="h-14 w-auto max-w-[160px] object-contain shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                        {timbre.razaoSocial}
                      </h1>
                      {(timbre.cnpj || timbre.crea) && (
                        <p className="text-sm text-slate-500 font-mono">
                          {[timbre.cnpj && `CNPJ: ${timbre.cnpj}`, timbre.crea && `CREA: ${timbre.crea}`]
                            .filter(Boolean)
                            .join(' | ')}
                        </p>
                      )}
                      {timbre.endereco && <p className="text-sm text-slate-500">{timbre.endereco}</p>}
                      {(timbre.telefone || timbre.email || timbre.site) && (
                        <p className="text-sm text-slate-500">
                          {[timbre.telefone, timbre.email, timbre.site].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                      PROPOSTA DE ORÇAMENTO
                    </h2>
                    <span className="text-sm font-mono font-bold text-blue-600 block">
                      {proposta.numero}
                    </span>
                    <p className="text-sm text-slate-500 mt-1 font-mono">
                      Emissão: {emitidoEm ? formatarDataBR(emitidoEm) : new Date().toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </div>

                {/* Client Box */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider">
                    Preparada para
                  </h4>
                  <p className="text-sm font-bold text-slate-900">
                    {cliente?.nome ?? 'Cliente não encontrado'}
                  </p>
                  {cliente && (
                    <div className="grid grid-cols-2 gap-2 text-sm text-slate-600 mt-2">
                      {cliente.cpfCnpj && <p>
                        CNPJ/CPF:{' '}
                        <strong className="text-slate-800 font-mono">{cliente.cpfCnpj}</strong>
                      </p>}
                      {cliente.responsavel && <p>
                        Contato: <strong className="text-slate-800">{cliente.responsavel}</strong>
                      </p>}
                      {cliente.endereco && <p className="col-span-2">
                        Endereço: <strong className="text-slate-800">{cliente.endereco}</strong>
                      </p>}
                    </div>
                  )}
                  {proposta.enderecoObra && (
                    <p className="text-sm text-slate-600 mt-2">
                      Local da obra: <strong className="text-slate-800">{proposta.enderecoObra}</strong>
                    </p>
                  )}
                </div>

                {/* O descritivo desta proposta. Antes eram dois blocos fixos: a
                    descrição da proposta e um parágrafo global da empresa, o
                    mesmo em toda obra. Agora a proposta decide quantas seções
                    tem, o que dizem e onde entram em relação ao preço. */}
                {documento.antes.map((secao) => (
                  <BlocoDeTexto key={`${secao.numero}-${secao.titulo}`} secao={secao} />
                ))}

                {/* Commercial specs */}
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-slate-900 border-b border-slate-200 pb-1 uppercase tracking-wider">
                    {documento.numeroDosValores}. Valores e Prazos
                  </h3>

                  {itens.length > 0 && apresentacao.nivel === 'global' ? (
                    /* Preço global: o escopo e um número. O orçamento existe e
                       é ele que dá o total — só não é aberto no papel. */
                    <table className="w-full text-sm text-left border border-slate-200 rounded-lg overflow-hidden shadow-sm">
                      <thead className="bg-slate-50 text-slate-800 uppercase font-bold text-sm">
                        <tr>
                          <th scope="col" className="p-2.5 border-b border-slate-200">
                            Descrição do Escopo do Serviço
                          </th>
                          <th scope="col" className="p-2.5 border-b border-slate-200">Prazo Estimado</th>
                          <th scope="col" className="p-2.5 border-b border-slate-200 text-right">Valor Global</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="p-2.5 font-medium">{proposta.descricao}</td>
                          <td className="p-2.5">{formatarPrazoCurto(proposta.prazoExecucaoDias)}</td>
                          <td className="p-2.5 font-mono font-bold text-right">{formatBRL(totais.total)}</td>
                        </tr>
                        <tr className="bg-slate-100 font-bold">
                          <td colSpan={2} className="p-2.5 text-right uppercase">
                            {rotuloTotal}
                          </td>
                          <td className="p-2.5 font-mono text-right text-emerald-700">{formatBRL(totais.total)}</td>
                        </tr>
                      </tbody>
                    </table>
                  ) : itens.length > 0 ? (
                    /* A planilha — serviço a serviço, ou somada por categoria.
                       Antes o documento resumia todo o orçamento a uma linha
                       só, mesmo quando a proposta tinha sido montada item a
                       item. */
                    <>
                      <table className="w-full text-sm text-left border border-slate-200 rounded-lg overflow-hidden shadow-sm">
                        <thead className="bg-slate-50 text-slate-800 uppercase font-bold text-sm">
                          {detalhado ? (
                            <tr>
                              <th scope="col" className="p-2 border-b border-slate-200 w-8">#</th>
                              <th scope="col" className="p-2 border-b border-slate-200">Descrição</th>
                              <th scope="col" className="p-2 border-b border-slate-200 w-16">Un.</th>
                              <th scope="col" className="p-2 border-b border-slate-200 text-right w-24">Qtd.</th>
                              {comPrecoUnitario && (
                                <>
                                  <th scope="col" className="p-2 border-b border-slate-200 text-right w-24">
                                    Preço unit.
                                  </th>
                                  <th scope="col" className="p-2 border-b border-slate-200 text-right w-28">Total</th>
                                </>
                              )}
                            </tr>
                          ) : (
                            <tr>
                              <th scope="col" className="p-2 border-b border-slate-200">Categoria</th>
                              <th scope="col" className="p-2 border-b border-slate-200 text-right w-32">Valor</th>
                            </tr>
                          )}
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {detalhado
                            ? totais.linhas.map((linha, i) => (
                                <LinhaServico
                                  key={linha.item.id}
                                  numero={i + 1}
                                  linha={linha}
                                  comPreco={comPrecoUnitario}
                                  componentes={comComposicao ? composicaoPorItem.get(linha.item.id) : undefined}
                                />
                              ))
                            : porNatureza.map(([natureza, valor]) => (
                                <tr key={natureza}>
                                  <td className="p-2 font-medium">{natureza}</td>
                                  <td className="p-2 font-mono font-bold text-right">{formatBRL(valor)}</td>
                                </tr>
                              ))}
                        </tbody>
                        <tfoot className="quebra-evitar">
                          {/* Com o BDI embutido não há subtotal a mostrar: os
                              preços já são os de venda, e uma linha de
                              "subtotal" igual ao total só confundiria. */}
                          {!totais.bdiEmbutido && (
                            <>
                              <tr className="bg-slate-50 border-t border-slate-200">
                                <td colSpan={detalhado ? colunasAntesDoTotal : 1} className="p-2 text-right font-semibold">
                                  Subtotal dos serviços
                                </td>
                                <td className="p-2 font-mono font-bold text-right">
                                  {formatBRL(totais.subtotal)}
                                </td>
                              </tr>
                              {proposta.bdiPercentual !== 0 && (
                                <tr className="bg-slate-50">
                                  <td colSpan={detalhado ? colunasAntesDoTotal : 1} className="p-2 text-right font-semibold">
                                    BDI ({formatarPercentual(proposta.bdiPercentual)})
                                  </td>
                                  <td className="p-2 font-mono font-bold text-right">
                                    {formatBRL(totais.bdiValor)}
                                  </td>
                                </tr>
                              )}
                            </>
                          )}
                          <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                            <td colSpan={detalhado ? colunasAntesDoTotal : 1} className="p-2.5 text-right uppercase">
                              {rotuloTotal}
                            </td>
                            <td className="p-2.5 font-mono text-right text-emerald-700">
                              {formatBRL(totais.total)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>

                      <div className="grid grid-cols-2 gap-4 pt-2 quebra-evitar">
                        {detalhado && apresentacao.resumoCategoria && (
                          <div className="space-y-1">
                            <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider">
                              Composição por categoria
                            </h4>
                            {porNatureza.map(([natureza, valor]) => (
                              <div
                                key={natureza}
                                className="flex justify-between text-sm border-b border-slate-100 py-0.5"
                              >
                                <span className="text-slate-600">{natureza}</span>
                                <span className="font-mono font-semibold text-slate-800">
                                  {formatBRL(valor)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider">
                            Prazo de execução
                          </h4>
                          <p className="text-sm font-semibold text-slate-800">
                            {formatarPrazoCurto(proposta.prazoExecucaoDias)}
                          </p>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Proposta ainda sem itens: o valor digitado é tudo o que
                       existe, então o resumo de uma linha continua honesto. */
                    <table className="w-full text-sm text-left border border-slate-200 rounded-lg overflow-hidden shadow-sm">
                      <thead className="bg-slate-50 text-slate-800 uppercase font-bold text-sm">
                        <tr>
                          <th scope="col" className="p-2.5 border-b border-slate-200">
                            Descrição do Escopo do Serviço
                          </th>
                          <th scope="col" className="p-2.5 border-b border-slate-200">Prazo Estimado</th>
                          <th scope="col" className="p-2.5 border-b border-slate-200 text-right">Valor Global</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        <tr>
                          <td className="p-2.5 font-medium">{proposta.descricao}</td>
                          <td className="p-2.5">{formatarPrazoCurto(proposta.prazoExecucaoDias)}</td>
                          <td className="p-2.5 font-mono font-bold text-right">
                            {formatBRL(proposta.valorEstimado)}
                          </td>
                        </tr>
                        <tr className="bg-slate-50 font-bold text-sm">
                          <td colSpan={2} className="p-2.5 text-right uppercase">
                            Valor total da proposta:
                          </td>
                          <td className="p-2.5 font-mono text-right text-emerald-700">
                            {formatBRL(proposta.valorEstimado)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>

                {itens.length > 0 && totais.valorFora > 0 && (
                  <p className="text-sm text-slate-600 quebra-evitar">
                    Valores somente de mão de obra. Os materiais são fornecidos pelo cliente e não estão incluídos.
                  </p>
                )}

                {/* Seções que vêm depois do preço: garantia, condições, foro. */}
                {apresentacao.materiais && materiaisProntos && (
                  <section className="space-y-3" aria-label="Quantitativos de materiais">
                    <div className="quebra-evitar">
                      <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">Quantitativos de materiais</h3>
                      <p className="mt-2 text-sm text-slate-600">
                        {modalidade === 'mao_de_obra' ? 'Materiais a fornecer pelo cliente.' : modalidade === 'mao_de_obra_material' ? 'Materiais previstos no fornecimento da contratada.' : 'Responsabilidade pelo fornecimento conforme o descritivo desta proposta.'}
                        {' '}Quantidade de cada atividade multiplicada pelos coeficientes de sua composição. Perdas adicionais e conversões de embalagem não são acrescentadas automaticamente.
                      </p>
                      {modalidade && <p className="mt-1 text-sm font-semibold text-slate-900">{MODALIDADES[modalidade].rotulo}</p>}
                    </div>
                    {levantamento.materiais.length > 0 ? (
                      /* `table-fixed` com largura nas colunas de número: sem
                         isso a descrição do material (com a lista de origens)
                         tomava a tabela e espremia unidade e quantidade até
                         quebrarem em duas linhas. */
                      <table className="w-full table-fixed text-sm text-left border border-slate-200 rounded-lg overflow-hidden shadow-sm">
                        <thead className="bg-slate-50 text-slate-800 uppercase font-bold text-sm">
                          <tr>
                            <th scope="col" className="p-2 border-b border-slate-200">Material</th>
                            <th scope="col" className="p-2 border-b border-slate-200 text-center w-20">Un.</th>
                            <th scope="col" className="p-2 border-b border-slate-200 text-right w-36">Quantidade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {levantamento.materiais.map(m => <tr key={m.chave} className="quebra-evitar">
                            <td className="p-2 align-top">
                              <span className="font-medium text-slate-900">{m.descricao}</span>
                              <span className="block text-xs text-slate-500 leading-snug mt-0.5">{m.origens.join(' · ')}</span>
                            </td>
                            <td className="p-2 align-top text-center font-mono whitespace-nowrap">{m.unidade}</td>
                            <td className="p-2 align-top text-right font-mono font-semibold whitespace-nowrap">{formatarQuantidade(m.quantidade)}</td>
                          </tr>)}
                        </tbody>
                      </table>
                    ) : <p className="text-sm text-slate-600">Nenhum material identificado nos itens e nas composições cadastradas.</p>}
                    {(levantamento.pendencias.length > 0 || itens.length === 0) && <div className="text-sm text-slate-700 space-y-1">
                      <p className="font-bold">Levantamento parcial — requer conferência</p>
                      <p>Serviços sem composição detalhada não permitem determinar todos os materiais necessários.</p>
                      <ul className="list-disc pl-5">{levantamento.pendencias.map(p => <li key={p}>{p}</li>)}</ul>
                    </div>}
                  </section>
                )}

                {documento.depois.map((secao) => (
                  <BlocoDeTexto key={`${secao.numero}-${secao.titulo}`} secao={secao} />
                ))}

                {/* A validade continua sendo linha gerada, e não texto livre:
                    sai de `data_validade`, o mesmo campo que a tela usa para
                    avisar que a proposta venceu. Deixá-la virar seção editável
                    permitiria imprimir uma data diferente da que o sistema
                    controla. */}
                {proposta.dataValidade && (
                  <div className="space-y-1 text-slate-500 text-sm leading-relaxed quebra-evitar">
                    <p>
                      • Validade dos preços expressos:{' '}
                      <strong>
                        Proposta válida até{' '}
                        {formatarDataBR(proposta.dataValidade)}
                      </strong>
                      .
                    </p>
                  </div>
                )}

                {/* Signature blocks */}
                <div className="grid grid-cols-2 gap-10 pt-10 quebra-evitar">
                  <div className="text-center space-y-1.5 border-t border-slate-300 pt-2.5">
                    <p className="text-sm font-bold text-slate-800 uppercase">{timbre.razaoSocial}</p>
                    {timbre.responsavelTecnico && (
                      <p className="text-sm text-slate-500">{timbre.responsavelTecnico}</p>
                    )}
                  </div>
                  <div className="text-center space-y-1.5 border-t border-slate-300 pt-2.5">
                    <p className="text-sm font-bold text-slate-800">CLIENTE SOLICITANTE</p>
                    <p className="text-sm text-slate-500">Assinatura de Aceite e Aprovação</p>
                  </div>
                </div>
              </div>
  );
}
