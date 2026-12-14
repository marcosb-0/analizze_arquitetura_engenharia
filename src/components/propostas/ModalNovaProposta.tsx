import React, { useState } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { Cliente, NovaProposta, Proposta } from '../../types';
import { useFeedback } from '../FeedbackContext';
import { useClientesDados, useEmpresaConfigDados } from '../../contexts/DadosContext';
import Spinner from '../Spinner';
import { Button, Field, Input, Modal, Select, Textarea, Busca } from '../ui';
import CamposObra, { DadosObra, OBRA_VAZIA, lerArea } from './CamposObra';
import { comporEndereco } from '../../lib/enderecoObra';
import { useValidacao } from '../../hooks/useValidacao';
import { naoEscolhido, vazio } from '../../lib/validacao';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  clientes: Cliente[];
  /** Já escolhido ao abrir pela ficha do cliente. */
  clienteInicial?: string;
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
      size="xl"
      bloqueado={salvando}
    >
      <Formulario {...resto} salvando={salvando} setSalvando={setSalvando} onFechar={onFechar} />
    </Modal>
  );
}

/**
 * Criar uma proposta pede o que se sabe na abertura: para quem, qual obra e onde.
 *
 * Valor, BDI, prazo e validade saíram daqui porque não se sabem no instante em
 * que a proposta nasce — são o resultado de montar o orçamento. Exigi-los na
 * abertura produzia números inventados só para o formulário aceitar (o
 * "A definir" gravado como prazo era exatamente isso). Todos continuam
 * editáveis a qualquer momento pelo botão Editar do painel.
 */
function Formulario({
  clientes,
  clienteInicial,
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
  const { erros, validar, limparErro, areaRef } = useValidacao<'cliente' | 'nome' | 'area'>();
  const [clienteId, setClienteId] = useState(clienteInicial ?? '');
  const [descricao, setDescricao] = useState('');

  const [obra, setObra] = useState<DadosObra>(OBRA_VAZIA);
  const cliente = clientes.find((c) => c.id === clienteId);
  const [passo, setPasso] = useState<1 | 2>(1);

  const { handleAddCliente } = useClientesDados();
  const [novo, setNovo] = useState<{ nome: string; tipo: 'CPF' | 'CNPJ' } | null>(null);
  const [cadastrando, setCadastrando] = useState(false);
  // Só o nome: o resto do cadastro se completa na aba Clientes, e o contrato exige antes de emitir.
  const cadastrar = async () => {
    const nome = novo?.nome.trim();
    if (!novo || !nome || cadastrando) return;
    setCadastrando(true);
    const criado = await handleAddCliente({
      id: crypto.randomUUID(), nome, tipoPessoa: novo.tipo, cpfCnpj: '', telefone: '', email: '',
      logradouro: '', numero: '', bairro: '', cidade: '', cep: '', endereco: '', responsavel: nome, observacoes: '',
    });
    setCadastrando(false);
    if (!criado) return;
    setClienteId(criado.id);
    limparErro('cliente');
    setNovo(null);
  };

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !validar([
        { campo: 'cliente', invalido: naoEscolhido(clienteId), erro: 'Escolha o cliente da proposta.' },
        { campo: 'nome', invalido: vazio(obra.nomeObra), erro: 'Dê um nome à obra.' },
        { campo: 'area', invalido: lerArea(obra.areaM2) === null, erro: 'Área maior que zero, ou em branco.' },
      ])
    ) return;

    // Enter ou "Próximo" no primeiro passo só avança.
    if (passo === 1) {
      setPasso(2);
      return;
    }

    setSalvando(true);

    // Quem numera é o banco: contar o array em memória reaproveitava o número
    // de uma proposta excluída e batia na unique de `propostas.numero`. O
    // número real chega no retorno.
    const criada = await onCriar({
      id: crypto.randomUUID(),
      clienteId,
      tipoObra: obra.tipoObra || undefined,
      categoriaObra: obra.categoriaObra || undefined,
      nomeObra: obra.nomeObra.trim(),
      enderecoObra: comporEndereco(obra.endereco) || undefined,
      enderecoObraPartes: comporEndereco(obra.endereco) ? obra.endereco : undefined,
      areaM2: lerArea(obra.areaM2) ?? undefined,
      // A descrição é o título da proposta nas listas; em branco, vale o nome da obra.
      descricao: descricao.trim() || obra.nomeObra.trim(),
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
    <form ref={areaRef as React.RefObject<HTMLFormElement>} onSubmit={submeter} className="p-4 space-y-4 text-left overflow-y-auto flex-1 min-h-0">
      <ol className="flex gap-2 text-xs font-semibold" aria-label="Etapas do cadastro">
        {['Obra', 'Endereço'].map((rotulo, i) => (
          <li
            key={rotulo}
            aria-current={passo === i + 1 ? 'step' : undefined}
            className={`flex-1 border-b-2 pb-1.5 ${passo === i + 1 ? 'border-blue-600 text-blue-700' : 'border-slate-200 text-slate-500'}`}
          >
            {i + 1}. {rotulo}
          </li>
        ))}
      </ol>

      <div className={passo === 1 ? 'space-y-4' : 'hidden'}>
        {clientes.length > 0 && (
          <Field id="add-prop-cliente" label="Cliente solicitante" erro={erros.cliente} required>
            {(c) => (
              <Busca
                {...c}
                rotulo="Cliente solicitante"
                placeholder="Digite para buscar o cliente"
                disabled={salvando}
                opcoes={clientes.map((cl) => ({ id: cl.id, texto: cl.nome }))}
                value={clienteId}
                onChange={(id) => { setClienteId(id); limparErro('cliente'); }}
              />
            )}
          </Field>
        )}
        {novo ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field id="add-prop-novo-cliente" label="Nome do novo cliente" className="flex-1 min-w-48">
              {(c) => (
                <Input {...c} autoFocus value={novo.nome} disabled={cadastrando}
                  onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
                  // Enter aqui cadastra o cliente, não envia a proposta.
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void cadastrar(); } }} />
              )}
            </Field>
            <Select aria-label="Tipo de pessoa" value={novo.tipo} largura="automatica" disabled={cadastrando}
              onChange={(e) => setNovo({ ...novo, tipo: e.target.value as 'CPF' | 'CNPJ' })}>
              <option value="CPF">Pessoa física</option>
              <option value="CNPJ">Pessoa jurídica</option>
            </Select>
            <Button variante="secundario" carregando={cadastrando} disabled={!novo.nome.trim()} onClick={() => void cadastrar()}>Cadastrar</Button>
            <Button variante="fantasma" disabled={cadastrando} onClick={() => setNovo(null)}>Cancelar</Button>
          </div>
        ) : (
          <Button variante="fantasma" tamanho="sm" disabled={salvando} onClick={() => setNovo({ nome: '', tipo: 'CPF' })}>
            + Novo cliente
          </Button>
        )}
      </div>

      <CamposObra
        passo={passo === 1 ? 'obra' : 'endereco'}
        valor={obra}
        onChange={(patch) => { setObra((o) => ({ ...o, ...patch })); limparErro('area'); limparErro('nome'); }}
        cliente={cliente}
        erroNome={erros.nome}
        erroArea={erros.area}
        nomeObrigatorio
        disabled={salvando}
      />

      <div className={passo === 1 ? undefined : 'hidden'}>
        <Field id="add-prop-desc" label="Descrição (opcional)">
          {(props) => (
            <Textarea
              {...props}
              disabled={salvando}
              placeholder="Ex: Execução de drywall acústico, fiação de 220V e pintura geral"
              value={descricao}
              onChange={(e) => { setDescricao(e.target.value); }}
              rows={3}
            />
          )}
        </Field>
      </div>

      <div className="pt-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
        {passo === 1 ? (
          <Button variante="fantasma" disabled={salvando} onClick={onFechar}>
            Cancelar
          </Button>
        ) : (
          <Button variante="fantasma" disabled={salvando} onClick={() => setPasso(1)}>
            Voltar
          </Button>
        )}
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
          ) : passo === 1 ? (
            <>
              <span>Próximo</span>
              <ArrowRight size={14} />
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
