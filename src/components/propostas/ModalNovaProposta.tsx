import React, { useState } from 'react';
import { AlertCircle, FileText } from 'lucide-react';
import { Cliente, NovaProposta, Proposta } from '../../types';
import { useFeedback } from '../FeedbackContext';
import { useEmpresaConfigDados } from '../../contexts/DadosContext';
import Spinner from '../Spinner';
import { Aviso, Button, Field, Modal, Select, Textarea, Typography } from '../ui';
import { useValidacao } from '../../hooks/useValidacao';
import { naoEscolhido, vazio } from '../../lib/validacao';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  clientes: Cliente[];
  onCriar: (prop: NovaProposta) => Promise<Proposta | null>;
  onCriada: (proposta: Proposta) => void;
}

export default function ModalNovaProposta({ aberto, onFechar, ...resto }: Props) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal
      id="add-proposta-modal"
      open={aberto}
      onClose={onFechar}
      title="Adicionar Nova Proposta"
      size="md"
      bloqueado={salvando}
    >
      <Formulario {...resto} salvando={salvando} setSalvando={setSalvando} onFechar={onFechar} />
    </Modal>
  );
}

/**
 * Criar uma proposta pede só o mínimo que a identifica: para quem e do quê.
 *
 * Valor, BDI, prazo e validade saíram daqui porque não se sabem no instante em
 * que a proposta nasce — são o resultado de montar o orçamento. Exigi-los na
 * abertura produzia números inventados só para o formulário aceitar (o
 * "A definir" gravado como prazo era exatamente isso). Todos continuam
 * editáveis a qualquer momento pelo botão Editar do painel.
 */
function Formulario({
  clientes,
  onCriar,
  onCriada,
  onFechar,
  salvando,
  setSalvando,
}: Omit<Props, 'aberto'> & {
  salvando: boolean;
  setSalvando: (v: boolean) => void;
}) {
  const { toast } = useFeedback();
  const { empresa } = useEmpresaConfigDados();
  const { erros, validar, limparErro, areaRef } = useValidacao<'cliente' | 'descricao'>();
  const [clienteId, setClienteId] = useState('');
  const [descricao, setDescricao] = useState('');

  /**
   * O `<select>` mostra o primeiro cliente quando nada foi escolhido, então o
   * valor efetivo tem de acompanhá-lo. Derivar em vez de sincronizar com efeito
   * também cobre a lista de clientes chegando com o diálogo já aberto — antes
   * disso, o estado ficava em '' enquanto a tela exibia um nome.
   */
  const clienteEfetivo =
    clienteId && clientes.some((c) => c.id === clienteId) ? clienteId : (clientes[0]?.id ?? '');

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !validar([
        { campo: 'cliente', invalido: naoEscolhido(clienteEfetivo), erro: 'Escolha o cliente da proposta.' },
        { campo: 'descricao', invalido: vazio(descricao), erro: 'Descreva o escopo da obra.' },
      ])
    ) return;

    setSalvando(true);

    // Quem numera é o banco: contar o array em memória reaproveitava o número
    // de uma proposta excluída e batia na unique de `propostas.numero`. O
    // número real chega no retorno.
    const criada = await onCriar({
      id: crypto.randomUUID(),
      clienteId: clienteEfetivo,
      descricao: descricao.trim(),
      // Nasce zerada: sem itens e sem valor digitado, a proposta vale zero — e
      // um zero visível é mais honesto do que um palpite pedido no cadastro.
      valorManual: 0,
      // Com padrão na empresa, nasce com uma cópia das camadas; o banco deriva o percentual.
      bdiPercentual: 0,
      bdiComposicao: empresa?.bdiPadrao ?? undefined,
      prazoExecucaoDias: undefined,
      dataValidade: '',
      status: 'Elaboração',
    });

    setSalvando(false);
    // O hook já mostrou o motivo da falha — sem proposta gravada não há o que
    // comemorar nem o que selecionar.
    if (!criada) return;

    onCriada(criada);
    onFechar();
    toast.success(
      `Proposta ${criada.numero} criada.`,
      'Monte o orçamento e informe prazo e validade quando fecharem.'
    );
  };

  return (
    <form ref={areaRef as React.RefObject<HTMLFormElement>} onSubmit={submeter} className="p-4 space-y-4 text-left">
      <div>
        <label
          htmlFor="add-prop-cliente-select"
          className="block text-sm font-semibold text-slate-500 mb-1"
        >
          Cliente Solicitante *
        </label>
        {clientes.length === 0 ? (
          // Sem cliente não existe proposta. Antes o combo abria vazio e o erro
          // só aparecia ao tentar salvar.
          <Aviso tom="atencao" icone={<AlertCircle size={14} />}>
            <span className="text-xs leading-relaxed">
              Nenhum cliente cadastrado. Cadastre o cliente na aba <strong>Clientes</strong> antes de
              abrir a proposta.
            </span>
          </Aviso>
        ) : (
          <Select
            id="add-prop-cliente-select"
            aria-required
            disabled={salvando}
            value={clienteEfetivo}
            onChange={(e) => setClienteId(e.target.value)}
          >
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        )}
      </div>

      <Field id="add-prop-desc" label="Descrição Técnico / Escopo da Obra" erro={erros.descricao} required>
        {(props) => (
          <Textarea
            {...props}
            disabled={salvando}
            placeholder="Ex: Execução de drywall acústico, fiação de 220V e pintura geral"
            value={descricao}
            onChange={(e) => { setDescricao(e.target.value); limparErro('descricao'); }}
            rows={3}
          />
        )}
      </Field>

      <Typography type="body-xs" color="muted" className="bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
        Valor, BDI, prazo e validade são definidos depois, quando o orçamento fechar — pelo botão{' '}
        <strong className="text-slate-800">Editar</strong> no painel da proposta.
      </Typography>

      <div className="pt-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
        <Button variante="fantasma" disabled={salvando} onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          id="submit-add-proposta-btn"
          type="submit"
          disabled={salvando || clientes.length === 0}
        >
          {salvando ? (
            <>
              <Spinner size={14} />
              <span>Criando...</span>
            </>
          ) : (
            <>
              <FileText size={14} />
              <span>Salvar Proposta</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
