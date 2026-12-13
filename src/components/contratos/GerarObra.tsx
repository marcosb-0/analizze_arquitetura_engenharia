import { useEffect } from 'react';
import { useAcoes } from '../../contexts/AcoesContext';
import {
  useClientesDados, useEmpresaConfigDados, useFuncionariosDados, usePropostasDados,
} from '../../contexts/DadosContext';
import { EMPRESA_FALLBACK } from '../../constants/empresa';
import ConverterObraWizard from '../ConverterObraWizard';

/** O mesmo assistente da proposta, aberto a partir do contrato. */
export default function GerarObra({ propostaId, onFechar }: { propostaId: string; onFechar: () => void }) {
  const { todasPropostas, itensProposta, gruposProposta, carregandoDetalhe, carregarDetalheProposta } = usePropostasDados();
  const { clientes } = useClientesDados();
  const { funcionarios } = useFuncionariosDados();
  const { empresa } = useEmpresaConfigDados();
  const { converterPropostaEmObra } = useAcoes();

  useEffect(() => { void carregarDetalheProposta(propostaId); }, [propostaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const proposta = todasPropostas.find((p) => p.id === propostaId);
  const itens = itensProposta.filter((i) => i.propostaId === propostaId);
  // Sem os itens carregados o assistente sugeriria um rateio por percentual no lugar do orçamento vendido.
  if (!proposta || carregandoDetalhe === propostaId || (proposta.qtdItens > 0 && itens.length === 0)) return null;

  return (
    <ConverterObraWizard
      proposta={proposta}
      itensProposta={itens}
      gruposProposta={gruposProposta.filter((g) => g.propostaId === propostaId)}
      cliente={clientes.find((c) => c.id === proposta.clienteId)}
      funcionarios={funcionarios.filter((f) => f.status === 'Ativo')}
      jornadaDiaria={(empresa ?? EMPRESA_FALLBACK).jornadaDiariaHoras}
      onCancel={onFechar}
      onConfirm={async (payload) => {
        const novoId = await converterPropostaEmObra(proposta, payload);
        if (novoId) onFechar();
        return !!novoId;
      }}
    />
  );
}
