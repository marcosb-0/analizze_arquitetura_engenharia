import { memo, useEffect, useMemo, useState } from 'react';
import {
  ClausulaContrato, Cliente, Contrato, EdicaoContrato, EmpresaConfig, ModeloTexto, Projeto,
  StatusContrato, Proposta,
} from '../types';
import { EMPRESA_FALLBACK } from '../constants/empresa';
import { useFeedback } from './FeedbackContext';
import ListaContratos from './contratos/ListaContratos';
import DetalheContrato from './contratos/DetalheContrato';
import AditivosContrato from './contratos/AditivosContrato';
import GerarObra from './contratos/GerarObra';
import ModalContrato from './contratos/ModalContrato';
import { CabecalhoPagina, PaginaAba, Typography } from './ui';

interface ContratosTabProps {
  contratos: Contrato[];
  clausulas: ClausulaContrato[];
  modelos: ModeloTexto[];
  clientes: Cliente[];
  /** Só para nomear a obra que executa o contrato. */
  projetos: Projeto[];
  /** Papel timbrado do documento impresso. Null enquanto não carregou. */
  empresa: EmpresaConfig | null;
  loading: boolean;
  carregandoDetalhe: string | null;
  carregarClausulas: (contratoId: string) => void;
  onUpdateContrato: (id: string, patch: Partial<EdicaoContrato>) => Promise<boolean>;
  onMudarStatus: (id: string, status: StatusContrato, dataAssinatura?: string) => Promise<boolean>;
  onDeleteContrato: (id: string) => Promise<boolean>;
  onAbrirObra: (projetoId: string) => void;
  /** A aba não cria contrato: manda para Propostas, onde ele é gerado. */
  onIrParaPropostas: () => void;
  /** Orçamentos de aditivo, de todas as obras. */
  aditivos: Proposta[];
  onFazerAditivo: (contrato: Contrato, obraId: string) => void;
  onAbrirAditivo: (propostaId: string) => void;
  /** Os handlers das cláusulas, agrupados — atravessam a aba sem serem lidos aqui. */
  clausulasProps: Parameters<typeof DetalheContrato>[0]['clausulasProps'];
}

/**
 * A aba Contratos. Mesma geometria da de Propostas: lista à esquerda, detalhe à
 * direita, uma seleção por vez.
 *
 * Aba própria, e não uma sub-seção da proposta, mesmo agora que todo contrato
 * vem de uma: o que ela responde é "o que está assinado?" — uma pergunta sobre
 * a carteira inteira, com quatro situações e prazos de assinatura, que a tela
 * de uma proposta por vez não responde. O que a aba NÃO faz é criar contrato;
 * isso é do painel da proposta aprovada, e daí a ausência de um "Novo".
 */
function ContratosTab({
  contratos,
  clausulas,
  modelos,
  clientes,
  projetos,
  empresa,
  loading,
  carregandoDetalhe,
  carregarClausulas,
  onUpdateContrato,
  onMudarStatus,
  onDeleteContrato,
  onAbrirObra,
  onIrParaPropostas,
  clausulasProps,
  aditivos,
  onFazerAditivo,
  onAbrirAditivo,
}: ContratosTabProps) {
  const { toast } = useFeedback();
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [gerandoObra, setGerandoObra] = useState<string | null>(null);

  const selecionado = useMemo(
    () => contratos.find((c) => c.id === selecionadoId) ?? contratos[0],
    [contratos, selecionadoId]
  );

  // Mesma forma de PropostasTab: o efeito depende só do id, e nunca do array
  // nem da função do hook de dados — qualquer um dos dois faria a busca
  // disparar em loop. A idempotência mora na ref do próprio hook.
  const idAberto = selecionado?.id;
  useEffect(() => {
    if (idAberto) carregarClausulas(idAberto);
  }, [idAberto]); // eslint-disable-line react-hooks/exhaustive-deps

  const clausulasDoContrato = useMemo(
    () => (selecionado ? clausulas.filter((c) => c.contratoId === selecionado.id) : []),
    [clausulas, selecionado]
  );

  const timbre = empresa ?? EMPRESA_FALLBACK;
  // A obra pode apontar para a proposta antes de o contrato apontar para a obra.
  const obra = selecionado && projetos.find((p) =>
    p.id === selecionado.projetoId || (!!selecionado.propostaId && p.propostaId === selecionado.propostaId));
  const detalheCarregando = !!selecionado && carregandoDetalhe === selecionado.id;

  const excluir = async () => {
    if (!selecionado) return;
    if (!confirm(`Excluir o contrato ${selecionado.numero}? Esta ação não pode ser desfeita.`)) {
      return;
    }
    const ok = await onDeleteContrato(selecionado.id);
    if (ok) {
      setSelecionadoId(null);
      toast.success('Contrato excluído.');
    }
  };

  return (
    <PaginaAba
      largura="painel"
      fluxo="livre"
      id="contratos-tab"
      className="grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_1fr] 2xl:grid-cols-[minmax(360px,440px)_1fr] gap-4 items-start"
    >
      <CabecalhoPagina className="col-span-full mb-2" titulo="Contratos" descricao="Contratos nascem de propostas aceitas e herdam o descritivo delas." />
      <ListaContratos
        contratos={contratos}
        clientes={clientes}
        loading={loading}
        selecionadoId={selecionado?.id}
        onSelecionar={setSelecionadoId}
        onIrParaPropostas={onIrParaPropostas}
      />

      <div id="contrato-detail-col">
        {selecionado ? (
          <div className="space-y-4">
          <DetalheContrato
            // Trocar de contrato remonta o painel: o documento impresso é
            // estado DAQUELE contrato, não da tela.
            key={selecionado.id}
            contrato={selecionado}
            clausulas={clausulasDoContrato}
            modelos={modelos}
            cliente={clientes.find((c) => c.id === selecionado.clienteId)}
            obra={obra}
            timbre={timbre}
            carregando={detalheCarregando}
            onMudarStatus={onMudarStatus}
            onEditar={() => setEditando(true)}
            onExcluir={() => void excluir()}
            onAbrirObra={onAbrirObra}
            onGerarObra={() => setGerandoObra(selecionado.propostaId ?? null)}
            clausulasProps={clausulasProps}
          />
          {selecionado.status === 'Assinado' && (
            <AditivosContrato
              aditivos={obra ? aditivos.filter((a) => a.aditivoObraId === obra.id) : []}
              temObra={!!obra}
              onNovo={() => obra && onFazerAditivo(selecionado, obra.id)}
              onAbrir={onAbrirAditivo}
            />
          )}
          </div>
        ) : (
          !loading && (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <Typography type="body-sm" color="muted" className="max-w-sm leading-relaxed">
                Selecione um contrato à esquerda. Para criar um novo, abra a proposta aprovada que
                o originou e gere o contrato por lá.
              </Typography>
            </div>
          )
        )}
      </div>

      {gerandoObra && <GerarObra propostaId={gerandoObra} onFechar={() => setGerandoObra(null)} />}

      {selecionado && (
        <ModalContrato
          aberto={editando}
          onFechar={() => setEditando(false)}
          contrato={selecionado}
          cliente={clientes.find((c) => c.id === selecionado.clienteId)}
          onSalvar={async (patch) => {
            const ok = await onUpdateContrato(selecionado.id, patch);
            if (ok) toast.success('Contrato salvo.');
            return ok || null;
          }}
        />
      )}
    </PaginaAba>
  );
}

export default memo(ContratosTab);
