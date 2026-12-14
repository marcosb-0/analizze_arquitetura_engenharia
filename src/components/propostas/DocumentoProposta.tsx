import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePresenca } from '../../hooks/usePresenca';
import { Link2, Printer } from 'lucide-react';
import { Cliente, ComponenteItemProposta, EmpresaConfig, FolhaComposicao, ItemProposta, Proposta, SecaoProposta } from '../../types';
import { Alternador, Aviso, Button, Checkbox } from '../ui';
import { formatBRL } from '../../lib/preco';
import { calcularTotaisDocumento } from '../../lib/documentoProposta';
import FolhaProposta from './FolhaProposta';
import { congelarDocumento, type DocumentoCongelado } from '../../lib/documentoCongelado';
import { urlDoLink } from '../../services/propostaLinksService';
import { hojeISO } from '../../lib/data';
import {
  ApresentacaoDocumento, NIVEIS_DETALHE, bdiPodeSerLinha, precisaDeComposicoes,
} from '../../lib/apresentacaoProposta';
import { useComposicoesProposta } from '../../hooks/useComposicoesProposta';
import { useArmadilhaDeFoco } from '../../hooks/useArmadilhaDeFoco';
import { useEscapeParaFechar } from '../../hooks/useEscapeParaFechar';

interface Props {
  aberto: boolean;
  onCarregarComposicao: (itemId: string) => Promise<ComponenteItemProposta[] | null>;
  /** Insumos finais das composições do catálogo (desce argamassa, concreto…). */
  onCarregarFolhas: (ids: string[]) => Promise<FolhaComposicao[] | null>;
  onFechar: () => void;
  proposta: Proposta;
  itens: ItemProposta[];
  /** O descritivo DESTA proposta — o texto do documento. */
  secoes: SecaoProposta[];
  cliente?: Cliente;
  /** Papel timbrado — vem de empresa_config, com fallback neutro. */
  timbre: EmpresaConfig;
  onAlternarBdiVisivel: (id: string, visivel: boolean) => Promise<void>;
  onAlterarApresentacao: (id: string, apresentacao: ApresentacaoDocumento) => Promise<void>;
  /** Gera o link público de aceite com o papel desta prévia (§7.2); ausente = proposta que não aceita link. */
  onGerarLink?: (id: string, documento: DocumentoCongelado) => Promise<string | null>;
}

/**
 * Uma opção liga/desliga da apresentação. Vive na barra da prévia, e não no
 * cadastro, pelo mesmo motivo do BDI: o efeito aparece na folha ao lado no
 * instante em que se marca.
 */
function OpcaoApresentacao({
  rotulo,
  dica,
  marcado,
  onAlterar,
  travado,
}: {
  rotulo: string;
  dica: string;
  marcado: boolean;
  onAlterar: (marcado: boolean) => void;
  travado: boolean;
}) {
  return (
    <Checkbox checked={marcado} onChange={onAlterar} disabled={travado} className="flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer select-none">
      <span>
        {rotulo}
        <span className="block text-xs text-slate-500 leading-tight">{dica}</span>
      </span>
    </Checkbox>
  );
}

/**
 * Pré-visualização de impressão da proposta.
 *
 * Não cabe no primitivo `<Modal>`: a barra de ferramentas ocupa o lugar do
 * cabeçalho e a altura fixa é de que o CSS de impressão depende. Mas o teclado
 * tem de funcionar igual — Esc fecha e o Tab circula dentro do diálogo.
 */
export default function DocumentoProposta({
  aberto,
  onCarregarComposicao,
  onCarregarFolhas,
  onFechar,
  proposta,
  itens,
  secoes,
  cliente,
  timbre,
  onAlternarBdiVisivel,
  onAlterarApresentacao,
  onGerarLink,
}: Props) {
  const apresentacao = proposta.apresentacao;
  // Depois do envio a apresentação é a que o cliente recebeu, com a data de lá.
  const travado = proposta.status !== 'Elaboração';
  const enviadoEm = travado ? proposta.dataEnvio : undefined;
  const alterarApresentacao = (patch: Partial<ApresentacaoDocumento>) =>
    void onAlterarApresentacao(proposta.id, { ...apresentacao, ...patch });
  const detalhado = apresentacao.nivel === 'itens';
  const bdiComoLinha = bdiPodeSerLinha(apresentacao);
  // Sem composição no papel, não há o que esperar: o preço global de uma
  // proposta grande não pode ficar travado atrás de uma consulta inútil.
  // A coluna, não o texto do descritivo: é ela que o valor gravado segue.
  const modalidade = proposta.modalidade ?? '';
  const precisaComposicoes = precisaDeComposicoes(apresentacao);

  const armadilha = useArmadilhaDeFoco<HTMLDivElement>(aberto);
  useEscapeParaFechar(aberto, onFechar);
  // 150ms é o contrato com `.anim-dialogo-sai` em index.css: menos que isso e o
  // nó é removido no meio da animação de saída.
  const { montado, saindo } = usePresenca(aberto, 150);

  const {
    componentes: componentesAtuais,
    folhas: folhasAtuais,
    carregando: carregandoMateriais,
    erro: erroMateriais,
    tentarDeNovo,
  } = useComposicoesProposta({ ativo: aberto && precisaComposicoes, itens, onCarregarComposicao, onCarregarFolhas });
  const totais = useMemo(
    () => calcularTotaisDocumento({ ...proposta, bdiVisivelPdf: proposta.bdiVisivelPdf && bdiComoLinha }, itens),
    [proposta, itens, bdiComoLinha]
  );
  const [link, setLink] = useState<string | null>(null);
  const [gerandoLink, setGerandoLink] = useState(false);
  // O papel congelado é o desta prévia: as mesmas composições e opções que estão na tela.
  const gerarLink = async () => {
    if (!onGerarLink) return;
    setGerandoLink(true);
    const token = await onGerarLink(
      proposta.id,
      congelarDocumento({ proposta, itens, secoes, cliente, timbre, componentesAtuais, folhasAtuais, totais }, enviadoEm ?? hojeISO())
    );
    setGerandoLink(false);
    if (!token) return;
    const url = urlDoLink(token);
    setLink(url);
    void navigator.clipboard?.writeText(url).catch(() => undefined);
  };

  return (
    <>
      {/* Portal para o <body>: na impressão, tudo o que não é a prévia sai do
          layout (`display: none`, em index.css). Montada dentro da tela da
          proposta, a prévia herdava a posição de um ancestral lá embaixo e
          as primeiras páginas do PDF saíam em branco. */}
      {montado && createPortal(
        <div
          id="pdf-print-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização de impressão da proposta"
          className="fixed inset-0 bg-carcaca/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 z-50 overflow-y-auto"
        >
          <div
            ref={armadilha}
            className={`${saindo ? "anim-dialogo-sai" : "anim-dialogo-entra"} bg-superficie rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[94dvh]`}
          >
            {/* Header toolbar — some no papel via .no-print */}
            <div className="no-print p-3 border-b border-slate-200 bg-slate-50 flex flex-wrap gap-3 justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <Printer size={18} className="text-blue-600" />
                <h3 className="font-bold text-slate-800 text-base">
                  Prévia da proposta
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {/* O cabeçalho não é editável aqui de propósito: ele é o mesmo
                    em todo documento emitido. Sem esta pista o usuário
                    procurava a edição dentro da proposta e não achava. */}
                <span className="text-xs text-slate-500 leading-tight max-w-[210px] text-right hidden sm:block">
                  Cabeçalho e logo vêm de <strong className="text-slate-500">Configurações</strong>; os textos são
                  desta proposta, em <strong className="text-slate-500">Descritivo Técnico</strong>
                </span>
                <Button id="print-proposal-action-btn" disabled={carregandoMateriais || erroMateriais} onClick={() => window.print()}>
                  <Printer size={16} /><span>Salvar PDF / imprimir</span>
                </Button>
                {onGerarLink && (
                  <Button variante="secundario" carregando={gerandoLink} disabled={carregandoMateriais || erroMateriais} onClick={() => void gerarLink()}>
                    <Link2 size={16} /><span>Link para o cliente</span>
                  </Button>
                )}
                <Button id="close-pdf-btn" variante="secundario" onClick={onFechar}>Fechar</Button>
              </div>
            </div>

            {/* O que o cliente vê. Gravado na proposta: reabrir a prévia
                reproduz o papel que foi entregue. Nenhuma opção muda valor —
                o total impresso é sempre o mesmo. */}
            {itens.length > 0 && (
              <div className="no-print px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-2.5">
                <Alternador
                  rotulo="Nível de detalhe do orçamento"
                  valor={apresentacao.nivel}
                  desabilitado={travado}
                  onTrocar={(nivel) => alterarApresentacao({ nivel })}
                  opcoes={NIVEIS_DETALHE.map((n) => ({ id: n.valor, rotulo: n.rotulo, dica: n.dica }))}
                />
                {detalhado && (
                  <>
                    <OpcaoApresentacao travado={travado}
                      rotulo="Preços unitários"
                      dica={apresentacao.precoUnitario ? 'Preço e total de cada serviço' : 'Só quantidades; o total no fim'}
                      marcado={apresentacao.precoUnitario}
                      onAlterar={(v) => alterarApresentacao({ precoUnitario: v })}
                    />
                    <OpcaoApresentacao travado={travado}
                      rotulo="Composição dos serviços"
                      dica="Insumos de cada serviço, sem custo"
                      marcado={apresentacao.composicao}
                      onAlterar={(v) => alterarApresentacao({ composicao: v })}
                    />
                    <OpcaoApresentacao travado={travado}
                      rotulo="Resumo por categoria"
                      dica="Mão de obra, material e terceirizados abaixo da planilha"
                      marcado={apresentacao.resumoCategoria}
                      onAlterar={(v) => alterarApresentacao({ resumoCategoria: v })}
                    />
                  </>
                )}
                <OpcaoApresentacao travado={travado}
                  rotulo="Quantitativo de materiais"
                  dica="Materiais somados de todas as composições"
                  marcado={apresentacao.materiais}
                  onAlterar={(v) => alterarApresentacao({ materiais: v })}
                />
                {bdiComoLinha && proposta.bdiPercentual !== 0 && (
                  <OpcaoApresentacao travado={travado}
                    rotulo="BDI como linha"
                    dica={proposta.bdiVisivelPdf ? 'Separado dos serviços' : 'Embutido nos preços'}
                    marcado={proposta.bdiVisivelPdf}
                    onAlterar={(v) => void onAlternarBdiVisivel(proposta.id, v)}
                  />
                )}
                {travado && (
                  <p className="basis-full text-xs text-slate-500">
                    Proposta fora de elaboração: a apresentação fica como está. Para mudar, revise a proposta.
                  </p>
                )}
              </div>
            )}

            <div className="no-print px-4 py-2 border-b border-slate-200 text-sm text-slate-500">
              {carregandoMateriais ? <p role="status">Abrindo as composições dos serviços…</p> : erroMateriais ? (
                <Aviso tom="negativo" acoes={<Button variante="secundario" onClick={tentarDeNovo}>Tentar novamente</Button>}>
                  Não foi possível abrir as composições. A impressão será liberada após a consulta.
                </Aviso>
              ) : <p>Documento pronto. Na janela de impressão, escolha “Salvar como PDF”.{!modalidade && ' Modalidade não definida: confira o descritivo antes de enviar.'}{totais.valorFora > 0 && ` Só mão de obra: ${formatBRL(totais.valorFora)} de material ficaram fora do valor.`}</p>}
            </div>

            {link && (
              <div className="no-print px-4 py-2.5 border-b border-slate-200">
                <Aviso tom="positivo" acoes={<Button variante="secundario" tamanho="sm" onClick={() => void navigator.clipboard?.writeText(link)}>Copiar</Button>}>
                  Link de aceite gerado com este papel. Envie ao cliente: <span className="font-mono break-all">{link}</span>
                </Aviso>
              </div>
            )}

            <p className="no-print sm:hidden px-4 py-1 text-xs text-slate-500">Deslize a folha para os lados para conferir todas as colunas.</p>

            {/* Document body simulating technical print layout */}
            <div
              id="pdf-document-body"
              data-ilha="clara"
              className="flex-1 min-h-0 p-4 sm:p-8 lg:p-10 bg-superficie overflow-auto font-sans text-slate-800 print:p-0"
            >
              <FolhaProposta
                proposta={proposta}
                itens={itens}
                secoes={secoes}
                cliente={cliente}
                timbre={timbre}
                componentesAtuais={componentesAtuais}
                folhasAtuais={folhasAtuais}
                materiaisProntos={!carregandoMateriais && !erroMateriais}
                emitidoEm={enviadoEm}
              />
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
