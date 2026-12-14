import { useState, type ReactNode } from 'react';
import { AlertCircle, ArrowRight, FileText, Lock, Printer, Trash2 } from 'lucide-react';
import {
  ClausulaContrato, Cliente, Contrato, EmpresaConfig, ModeloTexto, Projeto, StatusContrato,
} from '../../types';
import { formatarDataBR, hojeISO } from '../../lib/data';
import { formatarPrazoCurto } from '../../lib/prazo';
import { formatBRL } from '../../lib/preco';
import PainelClausulas from './PainelClausulas';
import ArquivoAssinado from './ArquivoAssinado';
import DocumentoContrato from './DocumentoContrato';
import { Aviso, Button, FaixaKpis, IconButton, Kpi, Secao, Select, Titulo, Typography } from '../ui';

interface Props {
  contrato: Contrato;
  clausulas: ClausulaContrato[];
  modelos: ModeloTexto[];
  cliente?: Cliente;
  /** A obra que executa este contrato, quando já existe. */
  obra?: Projeto;
  timbre: EmpresaConfig;
  carregando: boolean;
  onMudarStatus: (id: string, status: StatusContrato, dataAssinatura?: string) => Promise<boolean>;
  onEditar: () => void;
  onExcluir: () => void;
  onAbrirObra: (projetoId: string) => void;
  onGerarObra: () => void;
  clausulasProps: Omit<
    Parameters<typeof PainelClausulas>[0],
    'contratoId' | 'clausulas' | 'modelos' | 'carregando' | 'bloqueado' | 'motivoBloqueio'
  >;
}

function TextoDoSistema({ recolhido, children }: { recolhido: boolean; children: ReactNode }) {
  if (!recolhido) return <>{children}</>;
  return (
    <details className="space-y-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-500">Texto do contrato no sistema (consulta)</summary>
      {children}
    </details>
  );
}

/**
 * Coluna direita: tudo sobre o contrato selecionado.
 *
 * A regra de bloqueio é mais dura que a da proposta, e por um motivo diferente:
 * proposta aprovada congela para o valor de venda não mudar retroativamente;
 * contrato ASSINADO congela porque é o documento que as duas partes têm em
 * mãos. Editar a cláusula quarta de um contrato já assinado produziria duas
 * versões da mesma obrigação — a do papel e a do sistema.
 */
export default function DetalheContrato({
  contrato,
  clausulas,
  modelos,
  cliente,
  obra,
  timbre,
  carregando,
  onMudarStatus,
  onEditar,
  onExcluir,
  onAbrirObra,
  onGerarObra,
  clausulasProps,
}: Props) {
  const [mostrarDocumento, setMostrarDocumento] = useState(false);

  const cancelado = contrato.status === 'Cancelado';
  const bloqueado = contrato.status === 'Assinado' || contrato.status === 'Encerrado' || cancelado;
  // Com obra, o banco não deixa o contrato sair de assinado nem ser excluído.
  const preso = bloqueado && !!obra;
  const motivoBloqueio = cancelado
    ? 'Contrato cancelado junto com a proposta. Fica como histórico e não muda.'
    : bloqueado
    ? contrato.status === 'Assinado'
      ? obra
        ? 'Contrato assinado e com obra. Valor, condições e cláusulas ficam congelados como registro do que foi acordado; mudanças de escopo, valor ou prazo vão por aditivo.'
        : 'Contrato assinado. Valor, condições e cláusulas ficam congelados como registro do que foi acordado — para alterá-los, volte a situação para Minuta (o contrato volta para a proposta).'
      : 'Contrato encerrado. O texto fica preservado como histórico.'
    : undefined;

  const semClausulas = contrato.qtdClausulas === 0;
  // O que o banco exige para sair da Minuta.
  const faltaNoCadastro = contrato.status === 'Minuta' && cliente
    ? [!cliente.cpfCnpj && 'CPF/CNPJ', !cliente.logradouro?.trim() && 'logradouro', !cliente.cidade?.trim() && 'cidade'].filter(Boolean)
    : [];

  const mudarStatus = async (novo: StatusContrato) => {
    if (novo === 'Assinado' && !contrato.dataAssinatura) {
      // A data é a prova da assinatura, e o banco roda em UTC — quem sabe o dia
      // local é o cliente. Ver o mesmo cuidado em fn_registrar_revisao_proposta.
      await onMudarStatus(contrato.id, novo, hojeISO());
      return;
    }
    await onMudarStatus(contrato.id, novo);
  };

  return (
    <div id="contrato-detail-view" className="space-y-4 text-left">
      <Secao
        titulo={
          <span className="flex items-center gap-2">
            <span className="font-mono text-blue-600">{contrato.numero}</span>
            {contrato.propostaNumero && (
              <span className="text-xs font-normal text-slate-500">
                originado da proposta {contrato.propostaNumero}
              </span>
            )}
          </span>
        }
        descricao={cliente?.nome ?? 'Cliente não encontrado'}
        descricaoVisivel
        acoes={
          <>
              <Select
                value={contrato.status}
                aria-label="Situação do contrato"
                onChange={(e) => void mudarStatus(e.target.value as StatusContrato)}
                disabled={cancelado}
                tamanho="sm"
                largura="automatica"
              >
                {/* Só se chega aqui cancelando a proposta. */}
                {cancelado && <option value="Cancelado">Cancelado</option>}
                <option value="Minuta" disabled={preso}>Minuta</option>
                <option value="Emitido" disabled={preso}>Emitido</option>
                <option value="Assinado" disabled={!bloqueado && !contrato.arquivoPath}>Assinado</option>
                <option value="Encerrado" disabled={!bloqueado && !contrato.arquivoPath}>Encerrado</option>
              </Select>
              <Button variante="secundario" tamanho="sm" onClick={onEditar} disabled={bloqueado}>
                Editar
              </Button>
            <IconButton
              rotulo="Excluir este contrato"
              dica={cancelado ? 'Contrato cancelado fica como histórico' : obra ? 'Contrato com obra não pode ser excluído' : bloqueado ? 'Para excluir, volte antes a situação para Minuta' : undefined}
              tom="perigo"
              disabled={bloqueado || !!obra}
              onClick={onExcluir}
            >
              <Trash2 size={14} />
            </IconButton>
          </>
        }
      >
        <Typography type="body-sm" className="leading-relaxed mb-4">{contrato.objeto}</Typography>

        <FaixaKpis colunas={4}>
          {[
            ['Valor', formatBRL(contrato.valorTotal)],
            ['Prazo', formatarPrazoCurto(contrato.prazoExecucaoDias)],
            ['Início', contrato.dataInicio ? formatarDataBR(contrato.dataInicio) : '—'],
            [
              'Assinatura',
              contrato.dataAssinatura ? formatarDataBR(contrato.dataAssinatura) : '—',
            ],
          ].map(([rotulo, valor]) => (
            <Kpi key={rotulo} rotulo={rotulo} valor={valor} />
          ))}
        </FaixaKpis>
      </Secao>

      {bloqueado && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-3">
          <Lock size={14} className="text-slate-500 shrink-0 mt-0.5" />
          <Typography type="body-sm" color="muted" className="leading-relaxed">{motivoBloqueio}</Typography>
        </div>
      )}

      {bloqueado && (!cancelado || contrato.arquivoPath) && <ArquivoAssinado contrato={contrato} />}

      {semClausulas && !carregando && !bloqueado && (
        <div className="p-3 bg-blue-50 border border-blue-200/70 rounded-xl flex items-start gap-3">
          <AlertCircle size={14} className="text-blue-600 shrink-0 mt-0.5" />
          <Typography type="body-sm" className="text-blue-700 leading-relaxed">
            Este contrato ainda não tem cláusulas com texto — o documento sairia só com o
            quadro-resumo.
          </Typography>
        </div>
      )}

      {faltaNoCadastro.length > 0 && (
        <Aviso tom="atencao">
          Para emitir o contrato, complete o cadastro do cliente (aba Clientes): {faltaNoCadastro.join(', ')}.
        </Aviso>
      )}

      {obra && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
          <Typography type="body-sm" color="muted" className="leading-relaxed">
            Executado pela obra <strong className="text-slate-900">{obra.nome}</strong>.
          </Typography>
          <Button variante="secundario" tamanho="sm" onClick={() => onAbrirObra(obra.id)} className="shrink-0">
            Abrir obra <ArrowRight size={12} />
          </Button>
        </div>
      )}

      {!obra && !cancelado && contrato.status !== 'Encerrado' && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
          <Typography type="body-sm" color="muted" className="leading-relaxed">
            {contrato.status === 'Assinado' ? 'Este contrato ainda não tem obra.' : 'A obra é liberada depois da assinatura do contrato.'}
          </Typography>
          {contrato.status === 'Assinado' && (
            <Button tamanho="sm" onClick={onGerarObra} className="shrink-0">
              Gerar obra <ArrowRight size={12} />
            </Button>
          )}
        </div>
      )}

      {/* Assinado: vale o arquivo. O texto que o gerou fica recolhido, só para consulta. */}
      <TextoDoSistema recolhido={bloqueado}>
      <PainelClausulas
        contratoId={contrato.id}
        clausulas={clausulas}
        modelos={modelos}
        carregando={carregando}
        bloqueado={bloqueado}
        motivoBloqueio={motivoBloqueio}
        {...clausulasProps}
      />

      <div className="p-4 bg-blue-50 rounded-xl flex flex-wrap items-center justify-between gap-3 text-left">
        <div>
          <Titulo papel="bloco" como="h3" className="flex items-center gap-1.5">
            <Printer size={14} className="text-blue-600" />
            <span>Emissão do contrato</span>
          </Titulo>
          <Typography type="body-sm" color="muted" className="mt-1 max-w-md">
            Monta o instrumento para assinatura. Na janela de impressão, escolha "Salvar como PDF"
            para gerar o arquivo.
          </Typography>
        </div>
        <Button
          id="generate-contract-pdf-btn"
          onClick={() => setMostrarDocumento(true)}
          className="shrink-0"
        >
          <FileText size={14} />
          <span>Visualizar contrato</span>
        </Button>
      </div>

      </TextoDoSistema>

      <DocumentoContrato
        aberto={mostrarDocumento}
        onFechar={() => setMostrarDocumento(false)}
        contrato={contrato}
        clausulas={clausulas}
        cliente={cliente}
        timbre={timbre}
      />
    </div>
  );
}
