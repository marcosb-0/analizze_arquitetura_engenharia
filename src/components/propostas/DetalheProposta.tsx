import type { DocumentoCongelado } from '../../lib/documentoCongelado';
import type { ComposicaoBdi } from '../../lib/bdi';
import type { ApresentacaoDocumento } from '../../lib/apresentacaoProposta';
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, FileSignature, FileText, Printer, Send, Sparkles } from 'lucide-react';
import {
  AjustePreco,
  Cliente,
  EmpresaConfig,
  Fornecedor,
  InsumoCatalogo,
  ItemProposta,
  GrupoProposta,
  ModeloTexto,
  Proposta,
  Projeto,
  SecaoProposta,
  Contrato,
} from '../../types';
import { NovoItemProposta } from '../../services/itensPropostaService';
import { FiltroCatalogo } from '../../services/catalogoService';
import { diasAte, formatarDataBR, hojeISO } from '../../lib/data';
import { useFeedback } from '../FeedbackContext';
import { TOM_VALIDADE, rotuloValidade, situacaoValidade } from '../../lib/validadeProposta';
import { formatarPrazo } from '../../lib/prazo';
import { formatBRL } from '../../lib/preco';
import ConfiancaPreco from '../ConfiancaPreco';
import PropostaItens, { AcoesComposicaoProposta, AcoesGruposProposta } from '../PropostaItens';
import CabecalhoProposta from './CabecalhoProposta';
import IndicadoresProposta from './IndicadoresProposta';
import PainelDescritivo from './PainelDescritivo';
import PainelRevisoes from './PainelRevisoes';
import DocumentoProposta from './DocumentoProposta';
import ModalidadeContratacao from './ModalidadeContratacao';
import { MODALIDADES, TITULO_MODALIDADE, type ModalidadeProposta } from '../../lib/materiaisProposta';
import ModalRevisao from './ModalRevisao';
import CronogramaProposta from './CronogramaProposta';
import LinkAceite from './LinkAceite';
import TrilhaProposta from './TrilhaProposta';
import DatasProposta from './DatasProposta';
import { hhDosGrupos, montarCronograma } from '../../lib/cronogramaProposta';
import { itensPropostaService } from '../../services/itensPropostaService';
import { mensagemDeErro } from '../../lib/erros';
import ArquivoAssinado from '../contratos/ArquivoAssinado';
import PassoContrato, { type AcoesContratoDaProposta } from './PassoContrato';
import { comercialConcluido, jornadaDaProposta, descritivoFoiTrabalhado, passoInicial, type PassoId } from '../../lib/jornadaProposta';
import { Aviso, Button, Card, Chip, PREENCHIMENTO, Titulo, Typography } from '../ui';

interface Props {
  proposta: Proposta;
  itens: ItemProposta[];
  gruposOrcamento: GrupoProposta[];
  /** O descritivo desta proposta — o texto que o documento imprime. */
  secoes: SecaoProposta[];
  /** A biblioteca da empresa, de onde saem os textos reutilizáveis. */
  modelos: ModeloTexto[];
  cliente?: Cliente;
  catalogo: InsumoCatalogo[];
  fornecedores: Fornecedor[];
  timbre: EmpresaConfig;
  /** A obra gerada por esta proposta, se já houver. */
  obra?: Projeto;
  /** O contrato gerado por esta proposta, se já houver. */
  contrato?: Contrato;
  /** O orçamento desta proposta ainda está sendo buscado. */
  carregando: boolean;
  duplicando: boolean;
  aplicarFiltroCatalogo: (patch: Partial<FiltroCatalogo>) => void;
  /** Os seis handlers da composição, agrupados como o `descritivo`. */
  composicao: AcoesComposicaoProposta;
  grupos: AcoesGruposProposta;
  /** `aoMudar` roda só se a mudança for confirmada e gravada. */
  onMudarStatus: (status: Proposta['status'], aoMudar?: () => void) => void;
  /** Fecha a proposta e devolve a carteira — com os filtros de antes. */
  onVoltar: () => void;
  onEditar: () => void;
  onDuplicar: () => void;
  onExcluir: () => void;
  onAbrirObra: (projetoId: string) => void;
  onIniciarConversao: () => void;
  onGerarContrato: () => void;
  acoesContrato: AcoesContratoDaProposta;
  /** Muda quando um contrato acaba de ser gerado: leva ao passo Contrato. */
  irAoContrato: number;
  onAddRevision: (id: string, alteracoes: string, valor?: number) => Promise<boolean>;
  onUpdateBdi: (id: string, bdi: number, composicao?: ComposicaoBdi | null) => Promise<void>;
  onUpdateModalidade: (id: string, modalidade: ModalidadeProposta) => Promise<boolean>;
  onUpdateBdiVisivelPdf: (id: string, visivel: boolean) => Promise<void>;
  onUpdateApresentacao: (id: string, apresentacao: ApresentacaoDocumento) => Promise<void>;
  onGerarLinkAceite: (id: string, documento: DocumentoCongelado) => Promise<string | null>;
  onRespostaDoCliente: (id: string, status: 'Aprovada' | 'Rejeitada', motivoRejeicao?: string) => void;
  onAddItem: (novo: NovoItemProposta) => Promise<ItemProposta | null>;
  onAjustarItem: (id: string, ajuste: AjustePreco) => Promise<ItemProposta | null>;
  onAjustarQuantidade: (id: string, quantidade: number) => Promise<ItemProposta | null>;
  onRemoveItem: (id: string) => Promise<void>;
  descritivo: Omit<Parameters<typeof PainelDescritivo>[0], 'propostaId' | 'secoes' | 'modelos' | 'carregando' | 'bloqueado' | 'motivoBloqueio'>;
}

/**
 * A TELA da proposta: tudo o que existe sobre ela, na largura inteira.
 *
 * Era a coluna direita de um mestre/detalhe, e dividia a tela com a carteira.
 * Hoje ela a substitui (ver o cabeçalho de `PropostasTab`), e por isso carrega o
 * próprio caminho de volta — o `onVoltar` que chega ao `CabecalhoProposta`.
 *
 * Recebe `bloqueado`/`motivoBloqueio` já resolvidos porque a mesma regra
 * governa o cabeçalho, o orçamento e o histórico — calculá-la em três lugares
 * era como as três telas passavam a discordar entre si.
 */
export default function DetalheProposta({
  proposta,
  itens,
  secoes,
  modelos,
  cliente,
  catalogo,
  fornecedores,
  timbre,
  obra,
  contrato,
  carregando,
  duplicando,
  aplicarFiltroCatalogo,
  composicao,
  grupos,
  gruposOrcamento,
  onMudarStatus,
  onVoltar,
  onEditar,
  onDuplicar,
  onExcluir,
  onAbrirObra,
  onIniciarConversao,
  onGerarContrato,
  acoesContrato,
  irAoContrato,
  onAddRevision,
  onUpdateBdi,
  onUpdateModalidade,
  onUpdateBdiVisivelPdf,
  onUpdateApresentacao,
  onGerarLinkAceite,
  onRespostaDoCliente,
  onAddItem,
  onAjustarItem,
  onAjustarQuantidade,
  onRemoveItem,
  descritivo,
}: Props) {
  const { confirm } = useFeedback();
  const [mostrarDocumento, setMostrarDocumento] = useState(false);
  const [novaRevisao, setNovaRevisao] = useState(false);
  // O resumo não é um passo da jornada: fica de fora de `PassoId`.
  const [aba, setAba] = useState<'resumo' | PassoId>(() => passoInicial(proposta.status, contrato));
  useEffect(() => { if (irAoContrato) setAba('contrato'); }, [irAoContrato]);
  // HH por item: a trilha e o cronograma leem a mesma conta. O erro só aparece no cronograma.
  const [hh, setHH] = useState<{ porItem: Record<string, number> | null; erro: string | null }>({ porItem: null, erro: null });
  useEffect(() => {
    let vivo = true;
    itensPropostaService
      .hhPorItem(proposta.id)
      .then((porItem) => { if (vivo) setHH({ porItem, erro: null }); })
      .catch((e) => { if (vivo) setHH({ porItem: null, erro: mensagemDeErro(e) }); });
    return () => { vivo = false; };
  }, [proposta.id, itens]);
  const cronograma = montarCronograma(gruposOrcamento, hhDosGrupos(itens, hh.porItem ?? {}), timbre.jornadaDiariaHoras);
  const cronogramaCompleto = cronograma.completo;
  const passos = jornadaDaProposta({
    proposta, qtdItens: itens.length, cronogramaCompleto, contrato,
    descritivoTrabalhado: descritivoFoiTrabalhado(secoes, modelos),
  });
  const concluido = comercialConcluido(passos);
  // Revisar (ou reabrir) devolve a proposta à elaboração: os passos de envio em diante reabrem.
  const revisar = () => onMudarStatus('Elaboração', () => setAba('orcamento'));

  const convertida = !!obra;
  const temItens = itens.length > 0;
  const situacao = situacaoValidade(proposta);
  // Negativo porque `diasAte` mede daqui para a frente e o envio ficou atrás.
  const diasDesdeEnvio = proposta.dataEnvio ? -(diasAte(proposta.dataEnvio) ?? 0) : null;

  /**
   * Uma proposta que já virou obra é o documento que originou um contrato em
   * execução: mexer nos itens, no BDI ou no status mudaria retroativamente o
   * valor de venda de uma obra em andamento. Fora de Elaboração o banco também
   * recusa: o que foi enviado só muda revisando, o que revoga o link.
   */
  const bloqueado = convertida || proposta.status !== 'Elaboração';
  const motivoBloqueio = convertida
    ? `Proposta já convertida na obra "${obra.nome}". O orçamento ficou congelado como registro do que foi vendido.`
    : proposta.status === 'Aprovada'
      ? 'Proposta aprovada pelo cliente. Para mudar o orçamento, use Revisar proposta no passo Negociação.'
      : proposta.status === 'Cancelada'
        ? 'Proposta cancelada. Fica como histórico; para retomar, duplique-a.'
        : proposta.status === 'Rejeitada'
        ? 'Proposta recusada. Para retomar, use Reabrir negociação no passo Negociação.'
        : proposta.status === 'Enviada'
          ? 'Proposta enviada ao cliente. Para mudar, use Revisar proposta no passo Negociação.'
          : undefined;

  /**
   * O que ainda falta para a proposta poder ir ao cliente. Só o que impede um
   * documento completo entra aqui — o motivo pelo qual a lista pode ficar
   * vazia, e então some da tela em vez de virar decoração permanente.
   */
  const pendencias = useMemo(() => {
    // `alvo` distingue as pendências que se resolvem no cadastro (o padrão) da
    // que se resolve no painel de descritivo, mais abaixo na mesma tela.
    const lista: { chave: string; texto: string; rotuloAcao: string; alvo?: 'descritivo' }[] = [];
    if (!temItens && proposta.valorManual <= 0) {
      lista.push({
        chave: 'valor',
        texto: 'A proposta está sem valor: monte o orçamento ou informe um valor global.',
        rotuloAcao: 'Informar valor',
      });
    }
    if (!proposta.prazoExecucaoDias) {
      lista.push({ chave: 'prazo', texto: `Prazo de execução não definido.${cronograma.total ? ` O cronograma soma ${formatarPrazo(cronograma.total)}.` : ''}`, rotuloAcao: 'Definir' });
    }
    if (!proposta.dataValidade) {
      lista.push({
        chave: 'validade',
        texto: 'Sem data de validade — o cliente não sabe até quando os preços valem.',
        rotuloAcao: 'Definir',
      });
    }
    // `qtdSecoes` conta só as seções COM texto (v_propostas). Uma proposta pode
    // ter cinco títulos criados e nenhum preenchido, e o documento sairia igual
    // ao de quem não escreveu nada.
    if (proposta.qtdSecoes === 0) {
      lista.push({
        chave: 'descritivo',
        texto: 'Sem descritivo técnico — o cliente recebe só a tabela de preços.',
        rotuloAcao: 'Escrever',
        alvo: 'descritivo',
      });
    }
    return lista;
  }, [proposta.valorManual, proposta.prazoExecucaoDias, proposta.dataValidade, proposta.qtdSecoes, temItens, cronograma.total]);

  return (
    <div id="proposta-detail-view" className="space-y-4 text-left">
      <CabecalhoProposta
        proposta={proposta}
        nomeCliente={cliente?.nome ?? 'Cliente não encontrado'}
        onVoltar={onVoltar}
        convertida={convertida}
        bloqueado={bloqueado}
        motivoBloqueio={motivoBloqueio}
        duplicando={duplicando}
        onEditar={onEditar}
        onDuplicar={onDuplicar}
        onExcluir={onExcluir}
      />

      <LinkAceite proposta={proposta} documentoCliente={cliente?.cpfCnpj} onRespostaDoCliente={onRespostaDoCliente} />

      {/* O que falta antes de enviar. Com valor, prazo e validade saindo do
          cadastro, o risco novo é a proposta chegar ao cliente pela metade. Em
          vez de voltar a exigir tudo na criação, a tela diz o que ainda falta —
          e some sozinha quando não falta mais nada. */}
      {proposta.status === 'Elaboração' && !carregando && pendencias.length > 0 && (
        <Aviso tom="informativo" icone={<AlertCircle size={14} />}>
          <span className="block text-xs font-semibold">
            Antes de enviar ao cliente
          </span>
          <ul className="mt-1.5 space-y-1">
            {pendencias.map((p) => (
              <li key={p.chave} className="flex items-center gap-2 text-xs">
                {/* O marcador era `bg-blue-400` — 2,4:1 sobre o fundo pálido do
                    aviso, abaixo do piso de 3:1. Agora sai do mesmo token da
                    barra de progresso, medido nos três fundos do app. */}
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PREENCHIMENTO.acao}`} />
                <span className="flex-1">{p.texto}</span>
                <Button
                  /* `secundario` e não `acao`: o texto de `acao` é `slate-500`,
                     e cinza sobre o fundo tingido do aviso reprova o piso de
                     contraste (medido: 4,36:1 no aviso negativo). */
                  variante="secundario"
                  tamanho="sm"
                  onClick={() => {
                    if (p.alvo !== 'descritivo') {
                      onEditar();
                      return;
                    }
                    setAba('descritivo');
                  }}
                >
                  {p.rotuloAcao}
                </Button>
              </li>
            ))}
          </ul>
        </Aviso>
      )}

      {/* Vencer não bloqueia nada — prorrogar prazo é rotina comercial. Mas
          seguir para aprovação sem perceber que expirou, não. */}
      {situacao === 'vencida' && (
        <Aviso
          tom="negativo"
          icone={<AlertCircle size={14} />}
          acoes={
            // Enviada só muda revisando (o que revoga o link); em elaboração basta a nova data.
            // Na negociação o mesmo botão já está no cartão, como ação principal.
            !(proposta.status === 'Enviada' && aba === 'negociacao') && <Button variante="secundario" tamanho="sm" onClick={proposta.status === 'Enviada' ? revisar : onEditar}>
              {proposta.status === 'Enviada' ? 'Revisar proposta' : 'Definir nova validade'}
            </Button>
          }
        >
          <span className="block font-semibold">Proposta fora da validade</span>
          <p className="max-w-prose leading-relaxed">
            Os preços expiraram em {formatarDataBR(proposta.dataValidade)}. Revise o orçamento e
            registre uma nova validade antes de reapresentá-la ao cliente — os custos do catálogo
            podem ter mudado desde então.
          </p>
        </Aviso>
      )}

      <TrilhaProposta
        passos={passos}
        aberto={aba}
        onAbrir={setAba}
      />

      <div className="space-y-6">
        {aba === 'resumo' && (
          <>
            <IndicadoresProposta
              proposta={proposta}
              qtdItens={itens.length}
              bloqueado={bloqueado}
              onEditar={onEditar}
              duracaoCronograma={cronograma.total}
            />
            <DatasProposta proposta={proposta} contrato={contrato} />
            {/* Quanto desta proposta é preço firme e quanto é estimativa. */}
            {temItens && <ConfiancaPreco itens={itens} modalidade={proposta.modalidade} />}
          </>
        )}
        {aba === 'orcamento' && (
          <>
            <ModalidadeContratacao
              modalidade={proposta.modalidade}
              bloqueado={bloqueado || carregando}
              onSalvar={async modalidade => {
                // Duas gravações: a coluna, que muda o valor gravado, e o texto do
                // descritivo, que é o que o cliente lê e o que vira cláusula.
                const anterior = proposta.modalidade;
                if (!await onUpdateModalidade(proposta.id, modalidade)) return false;
                const existente = secoes.find(s => s.titulo === TITULO_MODALIDADE);
                const corpo = MODALIDADES[modalidade].texto;
                const gravou = existente
                  ? await descritivo.onUpdate(existente.id, { corpo })
                  : !!await descritivo.onAdd(proposta.id, TITULO_MODALIDADE, 'antes', corpo);
                // Sem o texto, o valor não muda sozinho.
                if (!gravou && anterior) await onUpdateModalidade(proposta.id, anterior);
                return gravou;
              }}
            />

            {/* Orçamento da proposta — itens vindos do catálogo + BDI */}
            <PropostaItens
              proposta={proposta}
              itens={itens}
              gruposOrcamento={gruposOrcamento}
              grupos={grupos}
              catalogo={catalogo}
              fornecedores={fornecedores}
              bloqueado={bloqueado}
              carregando={carregando}
              motivoBloqueio={motivoBloqueio}
              aplicarFiltroCatalogo={aplicarFiltroCatalogo}
              composicao={composicao}
              onAddItem={onAddItem}
              onAjustarItem={onAjustarItem}
              onAjustarQuantidade={onAjustarQuantidade}
              onRemoveItem={onRemoveItem}
              onUpdateBdi={onUpdateBdi}
              modalidade={proposta.modalidade}
            />

            <div className="flex justify-end">
              <Button variante="secundario" onClick={() => setAba('cronograma')}>
                Próximo: cronograma <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}
        {aba === 'cronograma' && (
          <>
            {gruposOrcamento.length > 0 ? (
              <CronogramaProposta
                hhPorItem={hh.porItem}
                erro={hh.erro}
                grupos={gruposOrcamento}
                itens={itens}
                jornadaDiaria={timbre.jornadaDiariaHoras}
                prazoDias={proposta.prazoExecucaoDias}
                bloqueado={bloqueado}
                onCronograma={grupos.onCronograma}
              />
            ) : (
              <Aviso
                tom="neutro"
                icone={<AlertCircle size={14} />}
                acoes={
                  <Button variante="secundario" tamanho="sm" onClick={() => setAba('orcamento')}>
                    Ir ao orçamento
                  </Button>
                }
              >
                O cronograma é opcional e se monta sobre os grupos do orçamento. Esta proposta ainda não tem grupos.
              </Aviso>
            )}
            <div className="flex justify-end">
              <Button variante="secundario" onClick={() => setAba('descritivo')}>
                Próximo: descritivo técnico <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}
        {aba === 'descritivo' && (
          <>
            <PainelDescritivo
              propostaId={proposta.id}
              secoes={secoes}
              modelos={modelos}
              carregando={carregando}
              bloqueado={bloqueado}
              motivoBloqueio={motivoBloqueio}
              {...descritivo}
            />

            <div className="flex justify-end">
              <Button variante="secundario" onClick={() => setAba('envio')}>
                Próximo: envio <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}
        {aba === 'envio' && (
          <>
            {proposta.status === 'Elaboração' && (
              <Aviso
                tom="informativo"
                icone={<Send size={14} />}
                acoes={
                  <Button tamanho="sm" onClick={() => onMudarStatus('Enviada')}>
                    Marcar como enviada
                  </Button>
                }
              >
                Gere o documento, entregue ao cliente e marque como enviada.
              </Aviso>
            )}

            {/* Marcos do ciclo comercial. Antes o status era um rótulo sem data e sem
                porquê: não dava para saber há quanto tempo o cliente estava com a
                proposta nem por que recusou. */}
            {proposta.dataEnvio && proposta.status !== 'Rejeitada' && (
              <Aviso tom="neutro" icone={<Send size={14} />}>
                <span>
                  Enviada ao cliente em{' '}
                  <strong className="font-mono font-semibold">{formatarDataBR(proposta.dataEnvio)}</strong>
                  {proposta.status === 'Enviada' && diasDesdeEnvio !== null && (
                    <>
                      {' '}
                      —{' '}
                      {diasDesdeEnvio === 0
                        ? 'hoje'
                        : `há ${diasDesdeEnvio} ${diasDesdeEnvio === 1 ? 'dia' : 'dias'}`}{' '}
                      aguardando resposta.
                    </>
                  )}
                </span>
              </Aviso>
            )}

            <Card className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-left">
              <div className="flex items-start gap-3 min-w-0">
                <span className="p-1.5 bg-blue-50 rounded-lg text-blue-600 shrink-0" aria-hidden="true">
                  <Printer size={14} />
                </span>
                <div className="min-w-0">
                  <Titulo papel="item" como="h2">Emissão da proposta técnica</Titulo>
                  <Typography type="body-xs" color="muted" className="mt-0.5 max-w-md leading-snug">
                    Monta o documento oficial para entrega ao cliente. Na janela de impressão, escolha
                    "Salvar como PDF" para gerar o arquivo.
                  </Typography>
                </div>
              </div>
              <Button
                id="generate-proposal-pdf-btn"
                disabled={carregando}
                onClick={() => setMostrarDocumento(true)} className="shrink-0"
              >
                <FileText size={14} />
                <span>Visualizar proposta</span>
              </Button>
            </Card>

            <PainelRevisoes
              revisoes={proposta.revisoes}
              bloqueado={bloqueado}
              carregando={carregando}
              onNovaRevisao={() => setNovaRevisao(true)}
            />
            <div className="flex justify-end">
              <Button variante="secundario" onClick={() => setAba('negociacao')}>
                Próximo: negociação <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}
        {aba === 'negociacao' && (
          <>
            {(proposta.status === 'Rejeitada' || proposta.status === 'Cancelada') && proposta.motivoRejeicao && (
              <Aviso tom="negativo" icone={<AlertCircle size={14} />}>
                <span className="block font-semibold">{proposta.status === 'Cancelada' ? 'Motivo do cancelamento' : 'Motivo da recusa'}</span>
                <p className="leading-relaxed italic">"{proposta.motivoRejeicao}"</p>
              </Aviso>
            )}

            {/* A decisão do comercial: valor, espera e validade ao lado dos botões que respondem. */}
            <Card className="space-y-4 text-left">
              <div>
                <Titulo papel="item" como="h2">Resposta do cliente</Titulo>
                <Typography type="body-sm" color="muted" className="mt-1">
              {proposta.status === 'Cancelada'
                ? 'Proposta cancelada. Para retomar, duplique-a.'
                : proposta.status === 'Aprovada'
                ? 'Proposta aprovada pelo cliente. O próximo passo é o contrato.'
                : proposta.status === 'Rejeitada'
                  ? 'O cliente recusou a proposta.'
                  : proposta.status === 'Enviada'
                    ? 'Registre a resposta do cliente. Revisar devolve a proposta para elaboração e pede um novo envio.'
                    : 'A proposta ainda não foi enviada ao cliente.'}
                </Typography>
              </div>
              {proposta.status === 'Enviada' && (
                <dl className="flex flex-wrap gap-x-10 gap-y-3">
                  <div>
                    <dt><Typography type="body-xs" color="muted">Valor da proposta</Typography></dt>
                    <dd><Typography type="body" weight="bold" className="font-mono">{formatBRL(proposta.valorEstimado)}</Typography></dd>
                  </div>
                  <div>
                    <dt><Typography type="body-xs" color="muted">Com o cliente há</Typography></dt>
                    <dd><Typography type="body" weight="bold" className="font-mono">
                      {diasDesdeEnvio === null ? '—' : `${diasDesdeEnvio} ${diasDesdeEnvio === 1 ? 'dia' : 'dias'}`}
                    </Typography></dd>
                  </div>
                  <div>
                    <dt><Typography type="body-xs" color="muted">Validade</Typography></dt>
                    <dd className="flex flex-wrap items-center gap-2">
                      <Typography type="body" weight="bold" className="font-mono">{formatarDataBR(proposta.dataValidade)}</Typography>
                      {TOM_VALIDADE[situacao] && <Chip tom={TOM_VALIDADE[situacao]!}>{rotuloValidade(proposta)}</Chip>}
                    </dd>
                  </div>
                </dl>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {/* Desistência: guarda o histórico. Separada das respostas do cliente. Com obra ou contrato encerrado não há o que cancelar. */}
                {!proposta.aditivoObraId && !convertida && contrato?.status !== 'Encerrado' &&
                  (proposta.status === 'Elaboração' || proposta.status === 'Enviada' || proposta.status === 'Aprovada') && (
                  <Button variante="fantasma" tamanho="sm" className="mr-auto" onClick={() => onMudarStatus('Cancelada')}>
                    Cancelar proposta
                  </Button>
                )}
                {proposta.status === 'Enviada' ? (
                  <>
                    <Button variante="secundario" tamanho="sm" onClick={() => onMudarStatus('Rejeitada')}>
                      Registrar recusa
                    </Button>
                    {/* Vencida: o principal passa a ser revisar, e fica por último como todo principal. */}
                    {(() => {
                      const vencida = situacao === 'vencida';
                      const botoes = [
                        <Button key="revisar" variante={vencida ? undefined : 'secundario'} tamanho="sm" onClick={revisar}>
                          Revisar proposta
                        </Button>,
                        <Button key="aprovar" variante={vencida ? 'secundario' : undefined} tamanho="sm" onClick={() => onMudarStatus('Aprovada')}>
                          Cliente aprovou
                        </Button>,
                      ];
                      return vencida ? botoes.reverse() : botoes;
                    })()}
                  </>
                ) : proposta.status === 'Aprovada' && !contrato && !convertida ? (
                  <Button variante="secundario" tamanho="sm" onClick={revisar}>
                    Revisar proposta
                  </Button>
                ) : proposta.status === 'Rejeitada' ? (
                  <Button variante="secundario" tamanho="sm" onClick={revisar}>
                    Reabrir negociação
                  </Button>
                ) : proposta.status === 'Elaboração' ? (
                  <Button variante="secundario" tamanho="sm" onClick={() => setAba('envio')}>
                    Ir ao envio
                  </Button>
                ) : undefined}
              </div>
            </Card>
            {proposta.status === 'Aprovada' && (
              <div className="flex justify-end">
                <Button variante="secundario" onClick={() => setAba('contrato')}>
                  Próximo: contrato <ArrowRight size={14} />
                </Button>
              </div>
            )}
          </>
        )}
        {aba === 'contrato' && (
          <>
            {contrato ? (
              <PassoContrato
                {...acoesContrato}
                contrato={contrato}
                modelos={modelos}
                cliente={cliente}
                obra={obra}
                timbre={timbre}
                onAbrirObra={onAbrirObra}
                onGerarObra={onIniciarConversao}
              />
            ) : (
              <Aviso
                tom="neutro"
                icone={<FileSignature size={14} />}
                acoes={
                  proposta.status === 'Aprovada' ? (
                    <Button id={`generate-contract-btn-${proposta.id}`} tamanho="sm" onClick={onGerarContrato}>
                      Gerar contrato
                    </Button>
                  ) : undefined
                }
              >
                {proposta.status === 'Aprovada'
                  ? 'Esta proposta ainda não tem contrato. As cláusulas nascem do descritivo já negociado aqui.'
                  : 'O contrato é gerado depois que o cliente aprovar a proposta.'}
              </Aviso>
            )}

            {/* Obra aberta antes da assinatura acontece; o caminho até ela não some. */}
            {obra && !contrato && (
              <Aviso
                tom="neutro"
                icone={<Sparkles size={14} />}
                acoes={
                  <Button variante="secundario" tamanho="sm" onClick={() => onAbrirObra(obra.id)}>
                    Abrir obra <ArrowRight size={12} />
                  </Button>
                }
              >
                <span id="proposal-converted-banner" className="leading-relaxed">
                  Convertida na obra <strong className="font-semibold">{obra.nome}</strong>. O orçamento desta
                  proposta ficou congelado como registro do que foi vendido.
                </span>
              </Aviso>
            )}
            {contrato && (
              <div className="flex justify-end">
                <Button variante="secundario" onClick={() => setAba('assinatura')}>
                  Próximo: assinatura <ArrowRight size={14} />
                </Button>
              </div>
            )}
          </>
        )}
        {aba === 'assinatura' && (
          <>
            {contrato && <ArquivoAssinado contrato={contrato} />}
            {concluido ? (
              <Aviso
                tom="positivo"
                icone={<CheckCircle2 size={14} />}
                acoes={
                  obra ? (
                    <Button variante="secundario" tamanho="sm" onClick={() => onAbrirObra(obra.id)}>
                      Abrir obra <ArrowRight size={12} />
                    </Button>
                  ) : (
                    <Button id={`convert-proposal-btn-${proposta.id}`} tamanho="sm" onClick={onIniciarConversao}>
                      Ir para o planejamento da obra <ArrowRight size={12} />
                    </Button>
                  )
                }
              >
                <span className="block font-semibold">Comercial concluído</span>
                Contrato {contrato?.numero} assinado. O planejamento continua na obra.
              </Aviso>
            ) : (
              <Aviso
                tom="neutro"
                icone={<FileSignature size={14} />}
                acoes={
                  contrato ? (
                    <Button
                      tamanho="sm"
                      disabled={!contrato.arquivoPath}
                      onClick={() => confirm({
                        title: 'Marcar contrato como assinado?',
                        message: `O contrato ${contrato.numero} fica travado e passa a valer o arquivo anexado.`,
                        confirmLabel: 'Marcar como assinado',
                        tone: 'normal',
                        onConfirm: async () => { await acoesContrato.onMudarStatus(contrato.id, 'Assinado', contrato.dataAssinatura ? undefined : hojeISO()); },
                      })}
                    >
                      Marcar como assinado
                    </Button>
                  ) : (
                    <Button variante="secundario" tamanho="sm" onClick={() => setAba('contrato')}>
                      Ir ao contrato
                    </Button>
                  )
                }
              >
                {contrato
                  ? `Contrato ${contrato.numero} na situação "${contrato.status}". ${contrato.arquivoPath ? 'Marque quando as duas partes assinarem.' : 'Anexe o PDF assinado para marcar como assinado.'}`
                  : 'Gere o contrato no passo anterior para registrar a assinatura.'}
              </Aviso>
            )}
          </>
        )}
      </div>

      <DocumentoProposta
        aberto={mostrarDocumento}
        onCarregarComposicao={composicao.onCarregar}
        onCarregarFolhas={composicao.onCarregarFolhas}
        onFechar={() => setMostrarDocumento(false)}
        proposta={proposta}
        itens={itens}
        secoes={secoes}
        cliente={cliente}
        timbre={timbre}
        onAlternarBdiVisivel={onUpdateBdiVisivelPdf}
        onAlterarApresentacao={onUpdateApresentacao}
        onGerarLink={['Elaboração', 'Enviada'].includes(proposta.status) ? onGerarLinkAceite : undefined}
      />

      <ModalRevisao
        aberto={novaRevisao}
        onFechar={() => setNovaRevisao(false)}
        proposta={proposta}
        qtdItens={itens.length}
        onRegistrar={onAddRevision}
      />
    </div>
  );
}
