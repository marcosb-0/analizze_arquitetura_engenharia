import React, { memo, useMemo, useRef, useState } from 'react';
import { ListBox } from '@heroui/react';
import { useBuscaCep } from '../hooks/useBuscaCep';
import { atrasoEntrada } from '../lib/animacao';
import {
  Search,
  User,
  MapPin,
  FileCheck,
  UserPlus,
  Trash2,
  Pencil,
  Users,
  Building2,
  Upload,
  Plus,
  Download,
  Image as ImageIcon,
  FileText
} from 'lucide-react';
import { Cliente, ClienteDocumento, NovaProposta, Projeto, Proposta, TipoPessoa } from '../types';
import ModalNovaProposta from './propostas/ModalNovaProposta';
import { clienteCasaBusca } from '../lib/buscaClientes';
import { Abas, Alternador, Avatar, BotaoLivre, CabecalhoPagina, Button, COLUNA_ANCORADA, Card, CardHeader, Chip, FOCO, LINHA_SELECIONADA, CarregarMais, Field, IconButton, Input, Modal, ModalForm, PaginaAba, PainelAba, SeletorOrdenacao, Textarea, Titulo, Typography } from './ui';
import { useValidacao } from '../hooks/useValidacao';
import { vazio } from '../lib/validacao';
import { useListaOrdenada, compararTexto, type OpcaoOrdenacao } from '../hooks/useListaOrdenada';
import { useFeedback } from './FeedbackContext';
import EstadoDaLista from './EstadoDaLista';
import SemSelecao from './SemSelecao';
import { StatusBadge } from '../constants/status';
import { maskDocumento, maskCep, maskTelefone, composeEndereco, isValidCpf, isValidCnpj } from '../utils/format';
import { formatarDataBR } from '../lib/data';
import { formatBRL } from '../lib/preco';

interface ClientesTabProps {
  clientes: Cliente[];
  loading: boolean;
  falhou: boolean;
  projetos: Projeto[];
  propostas: Proposta[];
  clienteDocumentos: ClienteDocumento[];
  /** Carregando ou falhou: substitui o "nenhum" da seção, que aí seria mentira. */
  avisoObras?: string;
  avisoPropostas?: string;
  avisoDocumentos?: string;
  onAddCliente: (cliente: Cliente) => Promise<Cliente | null>;
  onUpdateCliente: (cliente: Cliente) => Promise<Cliente | null>;
  onDeleteCliente: (id: string) => Promise<boolean>;
  onUploadClienteDocumento: (clienteId: string, file: File) => Promise<void>;
  onDeleteClienteDocumento: (id: string) => void;
  onDownloadClienteDocumento: (doc: ClienteDocumento) => void;
  onAbrirObra: (id: string) => void;
  onAbrirProposta: (id: string) => void;
  onAddProposta: (prop: NovaProposta) => Promise<Proposta | null>;
}

function contarPorCliente(itens: { clienteId?: string }[]) {
  const total = new Map<string, number>();
  for (const { clienteId } of itens) if (clienteId) total.set(clienteId, (total.get(clienteId) ?? 0) + 1);
  return total;
}

function ClientesTab({
  clientes,
  loading,
  falhou,
  projetos,
  propostas,
  clienteDocumentos,
  avisoObras,
  avisoPropostas,
  avisoDocumentos,
  onAddCliente,
  onUpdateCliente,
  onDeleteCliente,
  onUploadClienteDocumento,
  onDeleteClienteDocumento,
  onDownloadClienteDocumento,
  onAbrirObra,
  onAbrirProposta,
  onAddProposta
}: ClientesTabProps) {
  const { toast, confirm } = useFeedback();
  const { erros, validar, limparErro, limparTudo, areaRef } = useValidacao<'nome' | 'cpfCnpj'>();
  const [search, setSearch] = useState('');
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(clientes[0] || null);
  const [showAddModal, setShowAddModal] = useState(false);
  // Non-null = the modal is editing this cliente instead of creating a new one.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [abaHistorico, setAbaHistorico] = useState<'obras' | 'propostas'>('obras');
  const docFileInputRef = useRef<HTMLInputElement>(null);
  const [novaProposta, setNovaProposta] = useState(false);
  // O formulário como foi aberto: fechar só pergunta se algo mudou.
  const [formInicial, setFormInicial] = useState('');

  // New Client Form State
  const [formTipoPessoa, setFormTipoPessoa] = useState<TipoPessoa>('CNPJ');
  const [formNome, setFormNome] = useState('');
  const [formCpfCnpj, setFormCpfCnpj] = useState('');
  const [formTelefone, setFormTelefone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formLogradouro, setFormLogradouro] = useState('');
  const [formNumero, setFormNumero] = useState('');
  const [formBairro, setFormBairro] = useState('');
  const [formCidade, setFormCidade] = useState('');
  const [formCep, setFormCep] = useState('');
  const busca = useBuscaCep();
  // O cadastro tem o logradouro num campo só e a UF junto da cidade.
  const mudarCep = (cep: string) => {
    setFormCep(cep);
    void busca.consultar(cep, (a) => {
      if (a.logradouro) setFormLogradouro([a.tipo, a.logradouro].filter(Boolean).join(' '));
      if (a.bairro) setFormBairro(a.bairro);
      if (a.cidade) setFormCidade([a.cidade, a.uf].filter(Boolean).join(' - '));
    });
  };
  const [formResponsavel, setFormResponsavel] = useState('');
  const [formObservacoes, setFormObservacoes] = useState('');

  const isCnpj = formTipoPessoa === 'CNPJ';

  // Re-mask the document whenever the person type changes.
  const handleTipoPessoaChange = (tipo: TipoPessoa) => {
    setFormTipoPessoa(tipo);
    limparErro('cpfCnpj');
    setFormCpfCnpj((prev) => maskDocumento(prev, tipo));
    if (tipo === 'CPF') setFormResponsavel('');
  };

  // Uma passada por lista, em vez de refiltrar obras e propostas a cada linha e comparação.
  const nObrasPor = useMemo(() => contarPorCliente(projetos), [projetos]);
  const nPropostasPor = useMemo(() => contarPorCliente(propostas), [propostas]);

  // Search Filter
  const filteredClientes = useMemo(() => clientes.filter(c => clienteCasaBusca(c, search)), [clientes, search]);

  const ORDENS_CLIENTE = useMemo<OpcaoOrdenacao<Cliente>[]>(() => [
    { id: 'nome', label: 'Nome (A–Z)', comparar: (a, b) => compararTexto(a.nome, b.nome) },
    { id: 'obras', label: 'Mais obras', comparar: (a, b) => (nObrasPor.get(b.id) ?? 0) - (nObrasPor.get(a.id) ?? 0) },
    { id: 'propostas', label: 'Mais propostas', comparar: (a, b) => (nPropostasPor.get(b.id) ?? 0) - (nPropostasPor.get(a.id) ?? 0) },
  ], [nObrasPor, nPropostasPor]);

  const lista = useListaOrdenada({ itens: filteredClientes, opcoes: ORDENS_CLIENTE });

  const getClienteDocumentos = (clientId: string) => {
    return clienteDocumentos.filter((d) => d.clienteId === clientId);
  };

  const triggerDocUpload = () => docFileInputRef.current?.click();

  const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedCliente) return;
    setIsUploadingDoc(true);
    try {
      await onUploadClienteDocumento(selectedCliente.id, file);
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const resetForm = () => {
    setFormTipoPessoa('CNPJ');
    setFormNome('');
    setFormCpfCnpj('');
    setFormTelefone('');
    setFormEmail('');
    setFormLogradouro('');
    setFormNumero('');
    setFormBairro('');
    setFormCidade('');
    setFormCep('');
    busca.limpar();
    setFormResponsavel('');
    setFormObservacoes('');
    setEditingId(null);
    limparTudo();
  };

  // Mesma ordem de campos do `formAtual` abaixo.
  const retrato = (cli?: Cliente) => JSON.stringify(cli
    ? [cli.tipoPessoa, cli.nome, maskDocumento(cli.cpfCnpj, cli.tipoPessoa), cli.telefone, cli.email, cli.logradouro, cli.numero, cli.bairro, cli.cidade, cli.cep, cli.responsavel, cli.observacoes]
    : ['CNPJ', '', '', '', '', '', '', '', '', '', '', '']);
  const formAtual = JSON.stringify([formTipoPessoa, formNome, formCpfCnpj, formTelefone, formEmail, formLogradouro, formNumero, formBairro, formCidade, formCep, formResponsavel, formObservacoes]);

  const openAddModal = () => {
    resetForm();
    setFormInicial(retrato());
    setShowAddModal(true);
  };

  const fecharFormulario = () => {
    const fechar = () => { setShowAddModal(false); resetForm(); };
    if (formAtual === formInicial) return fechar();
    confirm({
      title: 'Descartar alterações?',
      message: 'O que você digitou neste formulário será perdido.',
      confirmLabel: 'Descartar',
      onConfirm: fechar,
    });
  };

  // Abaixo de `lg` a ficha vem depois da lista, fora da tela: leva até ela.
  const selecionar = (cli: Cliente) => {
    setSelectedCliente(cli);
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    requestAnimationFrame(() => {
      const titulo = document.getElementById('cliente-nome');
      const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.getElementById('cliente-detail-view')?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
      titulo?.focus({ preventScroll: true });
    });
  };

  const openEditModal = (cli: Cliente) => {
    setFormInicial(retrato(cli));
    setEditingId(cli.id);
    setFormTipoPessoa(cli.tipoPessoa);
    setFormNome(cli.nome);
    setFormCpfCnpj(maskDocumento(cli.cpfCnpj, cli.tipoPessoa));
    setFormTelefone(cli.telefone);
    setFormEmail(cli.email);
    setFormLogradouro(cli.logradouro);
    setFormNumero(cli.numero);
    setFormBairro(cli.bairro);
    setFormCidade(cli.cidade);
    setFormCep(cli.cep);
    busca.limpar();
    setFormResponsavel(cli.responsavel);
    setFormObservacoes(cli.observacoes);
    setShowAddModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // E-mail saiu dos obrigatórios: boa parte dos clientes pessoa física é
    // atendida só por telefone ou WhatsApp, e exigi-lo levava ao pior
    // resultado possível — endereço inventado no cadastro para o formulário
    // aceitar. O mesmo vale para CPF/CNPJ: muitas vezes só chega depois,
    // no fechamento do contrato — obrigatório, ele virava número inventado.
    if (
      !validar([
        { campo: 'nome', invalido: vazio(formNome), erro: isCnpj ? 'Informe a razão social.' : 'Informe o nome completo.' },
        {
          campo: 'cpfCnpj',
          invalido: !vazio(formCpfCnpj) && !(isCnpj ? isValidCnpj : isValidCpf)(formCpfCnpj),
          erro: `${isCnpj ? 'CNPJ' : 'CPF'} inválido — confira os dígitos ou deixe em branco.`,
        },
      ])
    ) return;

    setIsSaving(true);

    const enderecoPartes = {
      logradouro: formLogradouro,
      numero: formNumero,
      bairro: formBairro,
      cidade: formCidade,
      cep: formCep,
    };

    const cliente: Cliente = {
      id: editingId ?? crypto.randomUUID(),
      nome: formNome,
      tipoPessoa: formTipoPessoa,
      cpfCnpj: formCpfCnpj,
      telefone: formTelefone,
      email: formEmail,
      ...enderecoPartes,
      endereco: composeEndereco(enderecoPartes),
      // Responsável principal só se aplica a pessoa jurídica (CNPJ).
      responsavel: isCnpj ? (formResponsavel || formNome) : formNome,
      observacoes: formObservacoes,
    };

    if (editingId) {
      const updated = await onUpdateCliente(cliente);
      setIsSaving(false);
      if (!updated) return; // hook already showed the error toast; keep modal open
      setSelectedCliente(updated);
      setShowAddModal(false);
      toast.success("Cliente atualizado com sucesso.", `Os dados de ${updated.nome} foram salvos.`);
      resetForm();
      return;
    }

    const criado = await onAddCliente(cliente);
    setIsSaving(false);
    if (!criado) return; // o hook já avisou; o formulário fica aberto
    setSelectedCliente(criado);
    setShowAddModal(false);
    toast.success("Cliente cadastrado com sucesso.", `O cliente ${cliente.nome} foi adicionado.`);
    resetForm();
  };

  // Linked items
  const getClienteProjects = (clientId: string) => {
    return projetos.filter(p => p.clienteId === clientId);
  };

  const getClienteProposals = (clientId: string) => {
    return propostas.filter(p => p.clienteId === clientId);
  };

  return (
    <PaginaAba
      largura="painel"
      id="clientes-tab-container"
      /* A raiz travava em `lg:h-[calc(100vh-120px)]` e as duas colunas rolavam
         por dentro. Agora só a LISTA fica ancorada (`COLUNA_ANCORADA`) e a ficha
         rola com a página — ela pode ter dez obras e vinte documentos sem
         encolher para caber numa altura fixa. */
      fluxo="livre"
      className="grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_1fr] 2xl:grid-cols-[minmax(360px,440px)_1fr] gap-4 items-start"
    >
      <CabecalhoPagina
        className="col-span-full mb-2"
        titulo="Clientes"
        descricao="Quem contrata a construtora: contato, obras, propostas e documentos."
        acoes={
          <Button id="add-cliente-btn" onClick={openAddModal}>
            <UserPlus size={14} />
            <span>Novo cliente</span>
          </Button>
        }
      />
      {/* Left Column: List and Search */}
      <Card
        semPadding
        id="clientes-list-col"
        className={`lg:col-span-1 flex flex-col overflow-hidden ${COLUNA_ANCORADA}`}
      >
        {/* A ação "Novo cliente" subiu para o cabeçalho da página: aqui só
            se procura e se ordena. */}
        <div className="p-4 border-b border-slate-200 space-y-3 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" size={14} />
            <Input
              id="cliente-search-input"
              type="text"
              aria-label="Pesquisar clientes"
              placeholder="Nome, documento, telefone ou e-mail"
              value={search}
              onChange={(e) => setSearch(e.target.value)} className="pl-8 pr-3"
            />
          </div>
          {lista.total > 0 && (
            <SeletorOrdenacao
              opcoes={lista.opcoes}
              valor={lista.ordemId}
              onChange={lista.setOrdemId}
              mostrando={lista.mostrando}
              total={lista.total}
              unidade={['cliente', 'clientes']}
            />
          )}
        </div>

        {/* List Content */}
        <div id="clientes-scroll-area" className="flex-1 overflow-y-auto divide-y divide-slate-100">
          <EstadoDaLista
            loading={loading}
            falhou={falhou}
            total={lista.total}
            totalSemFiltro={clientes.length}
            carregandoLabel="Carregando clientes..."
            className="p-4"
            vazio={{
              icon: Users,
              title: 'Nenhum cliente cadastrado',
              description: 'Adicione seu primeiro cliente para começar a gerenciar obras.',
              actionLabel: 'Novo cliente',
              onAction: openAddModal,
            }}
            semResultado={{
              title: 'Nenhum cliente encontrado',
              description: 'Confira a grafia ou tente nome, documento, telefone ou e-mail.',
            }}
            onLimparFiltros={() => setSearch('')}
          >
            <ListBox
              aria-label="Clientes"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={selectedCliente ? [selectedCliente.id] : []}
              onSelectionChange={(chaves) => {
                const id = chaves === 'all' ? undefined : [...chaves][0];
                const cli = lista.visiveis.find((c) => c.id === id);
                if (cli) selecionar(cli);
              }}
              className="gap-0 p-0"
            >
              {lista.visiveis.map((cli, index) => {
                const isSelected = selectedCliente?.id === cli.id;
                const nObras = nObrasPor.get(cli.id) ?? 0;

                return (
                  <ListBox.Item
                    key={cli.id}
                    id={cli.id}
                    textValue={cli.nome}
                    style={{ animationDelay: atrasoEntrada(index) }}
                    className={`anim-lista rounded-none p-3 cursor-pointer text-left gap-3 ${
                      isSelected ? LINHA_SELECIONADA.ativa : LINHA_SELECIONADA.inativa
                    }`}
                  >
                    <Avatar nome={cli.nome} tamanho="md" tom={isSelected ? 'solido' : 'suave'} />
                    <div className="min-w-0 flex-1">
                      <Titulo papel="item" como="p" className="truncate">{cli.nome}</Titulo>
                      <Typography type="body-xs" color="muted" className="mt-0.5 truncate">
                        {cli.tipoPessoa === 'CNPJ' ? (cli.responsavel || 'Sem responsável') : 'Pessoa física'}
                      </Typography>
                    </div>
                    {nObras > 0 && (
                      <span className="text-xs text-slate-500 shrink-0 font-mono">
                        {nObras} {nObras === 1 ? 'obra' : 'obras'}
                      </span>
                    )}
                  </ListBox.Item>
                );
              })}
            </ListBox>
          </EstadoDaLista>
          <CarregarMais temMais={lista.temMais} restantes={lista.restantes} onCarregarMais={lista.carregarMais} />
        </div>
      </Card>

      {/* Ficha: identificação num cartão próprio, depois os dados em cartões
          (contato, endereço, observações), o histórico em abas e os
          documentos. A ficha rola com a página; só a lista fica ancorada. */}
      <div id="cliente-detail-col">
        {selectedCliente ? (() => {
          const cli = selectedCliente;
          const obrasCli = getClienteProjects(cli.id)
            .slice()
            .sort((a, b) => (b.dataInicio ?? '').localeCompare(a.dataInicio ?? ''));
          const propostasCli = getClienteProposals(cli.id)
            .slice()
            .sort((a, b) => b.numero.localeCompare(a.numero, 'pt-BR', { numeric: true }));
          const docsCli = getClienteDocumentos(cli.id);
          const pj = cli.tipoPessoa === 'CNPJ';
          const abaHist = abaHistorico === 'obras' && obrasCli.length === 0 && propostasCli.length > 0 ? 'propostas' : abaHistorico;

          return (
          <article id="cliente-detail-view" aria-labelledby="cliente-nome" className="space-y-4 text-left scroll-mt-4">
            {/* Identificação */}
            <Card className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-4">
                <Avatar nome={cli.nome} tamanho="lg" tom="solido" />
                <div className="min-w-0 flex-1 basis-32">
                  <Titulo papel="cartao" como="h2" id="cliente-nome" tabIndex={-1} className="leading-tight break-words">{cli.nome}</Titulo>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                    <Chip tom="neutro">{pj ? 'Pessoa jurídica' : 'Pessoa física'}</Chip>
                    <span className="font-mono">
                      {cli.cpfCnpj ? `${cli.tipoPessoa} ${maskDocumento(cli.cpfCnpj, cli.tipoPessoa)}` : `${cli.tipoPessoa} não informado`}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  id={`edit-cliente-btn-${cli.id}`}
                  variante="secundario"
                  onClick={() => openEditModal(cli)}
                >
                  <Pencil size={14} />
                  Editar
                </Button>
                <IconButton
                  rotulo="Excluir cliente"
                  tom="perigo"
                  id={`delete-cliente-btn-${cli.id}`}
                  onClick={() => {
                    confirm({
                      title: 'Confirmar exclusão de cliente',
                      message: `Tem certeza de que deseja remover o cliente ${cli.nome}?${avisoDocumentos ? ' Os documentos anexados, se houver, serão apagados junto.' : docsCli.length ? ` ${docsCli.length === 1 ? '1 documento anexado será apagado' : `${docsCli.length} documentos anexados serão apagados`} junto.` : ''} Esta operação não pode ser desfeita.`,
                      onConfirm: async () => {
                        if (!await onDeleteCliente(cli.id)) return;
                        // O próximo sai do que a busca mostra, não da lista inteira.
                        setSelectedCliente(lista.visiveis.find(c => c.id !== cli.id) || null);
                        toast.success('Cliente removido com sucesso.');
                      }
                    });
                  }}
                >
                  <Trash2 size={16} />
                </IconButton>
              </div>
            </Card>

            {/* Dados cadastrais em cartões */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Bloco titulo="Contato">
                <dl className="space-y-3">
                  {pj && <Dado rotulo="Responsável" valor={cli.responsavel} />}
                  <Dado
                    rotulo="Telefone"
                    valor={cli.telefone}
                    href={cli.telefone ? `tel:${cli.telefone.replace(/\D/g, '')}` : undefined}
                  />
                  <Dado rotulo="E-mail" valor={cli.email} href={cli.email ? `mailto:${cli.email}` : undefined} />
                </dl>
              </Bloco>
              <Bloco titulo="Endereço">
                <dl className="space-y-3">
                  <Dado rotulo="Endereço de faturamento" valor={cli.endereco} />
                </dl>
              </Bloco>
              <Bloco titulo="Observações internas" className="md:col-span-2">
                <Typography type="body-sm" color={cli.observacoes ? 'default' : 'muted'} className={`leading-relaxed max-w-prose ${cli.observacoes ? 'whitespace-pre-line' : ''}`}>
                  {cli.observacoes || 'Sem observações para este cliente.'}
                </Typography>
              </Bloco>
            </div>

            {/* Histórico: obras e propostas, mais recentes primeiro */}
            <Card semPadding>
              <div className="px-5 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <Titulo papel="bloco" como="h3">Histórico</Titulo>
                  <Button id="nova-proposta-cliente-btn" variante="fantasma" tamanho="sm" onClick={() => setNovaProposta(true)}>
                    <Plus size={12} />
                    <span>Nova proposta</span>
                  </Button>
                </div>
                <Abas
                  className="mt-2"
                  rotulo="Histórico do cliente"
                  prefixo={`cliente-hist-${cli.id}`}
                  ativa={abaHist}
                  onTrocar={setAbaHistorico}
                  abas={[
                    { id: 'obras', rotulo: 'Obras', contagem: avisoObras ? undefined : obrasCli.length },
                    { id: 'propostas', rotulo: 'Propostas', contagem: avisoPropostas ? undefined : propostasCli.length },
                  ]}
                />
              </div>
              <PainelAba prefixo={`cliente-hist-${cli.id}`} ativa={abaHist}>
                {abaHist === 'obras' ? (
                  obrasCli.length === 0 ? (
                    <Typography type="body-sm" color="muted" className="px-5 py-6" role="status">{avisoObras ?? 'Nenhuma obra para este cliente ainda.'}</Typography>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {obrasCli.map((proj) => (
                        <li key={proj.id}>
                          <BotaoLivre onClick={() => onAbrirObra(proj.id)} className="w-full flex-wrap justify-between gap-3 rounded-none px-5 py-3 text-left font-normal whitespace-normal">
                          <div className="min-w-0 flex-1 basis-32">
                            <Typography type="body-sm" weight="semibold" className="line-clamp-3 break-words">{proj.nome}</Typography>
                            <Typography type="body-xs" color="muted" className="mt-0.5 truncate">
                              {proj.responsavelInterno || 'Sem responsável'}
                              {proj.dataInicio && <> · início {formatarDataBR(proj.dataInicio)}</>}
                            </Typography>
                          </div>
                          <StatusBadge type="projeto" status={proj.situacao} size="sm" />
                          </BotaoLivre>
                        </li>
                      ))}
                    </ul>
                  )
                ) : propostasCli.length === 0 ? (
                  <Typography type="body-sm" color="muted" className="px-5 py-6" role="status">{avisoPropostas ?? 'Nenhuma proposta para este cliente ainda.'}</Typography>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {propostasCli.map((prop) => (
                      <li key={prop.id}>
                        <BotaoLivre onClick={() => onAbrirProposta(prop.id)} className="w-full flex-wrap justify-between gap-3 rounded-none px-5 py-3 text-left font-normal whitespace-normal">
                        <div className="min-w-0 flex-1 basis-32">
                          <Typography type="body-sm" className="line-clamp-3 break-words">
                            <span className="font-mono text-slate-500 mr-2">{prop.numero}</span>
                            <span className="font-semibold">{prop.descricao}</span>
                          </Typography>
                          <Typography type="body-xs" color="muted" className="mt-0.5">{prop.dataValidade ? `Válida até ${formatarDataBR(prop.dataValidade)}` : 'Sem validade definida'}</Typography>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-sm font-semibold text-slate-900 font-mono">{formatBRL(prop.valorEstimado)}</span>
                          <StatusBadge type="proposta" status={prop.status} size="sm" />
                        </div>
                        </BotaoLivre>
                      </li>
                    ))}
                  </ul>
                )}
              </PainelAba>
            </Card>

            {/* Documentos (Storage): imagens ou PDFs do cliente */}
            <Bloco
              titulo={`Documentos${docsCli.length > 0 ? ` (${docsCli.length})` : ''}`}
              acoes={
                <Button
                  id="upload-cliente-doc-btn"
                  variante="fantasma"
                  tamanho="sm"
                  carregando={isUploadingDoc}
                  onClick={triggerDocUpload}
                >
                  {!isUploadingDoc && <Upload size={12} />}
                  <span>Anexar</span>
                </Button>
              }
            >
              <input
                ref={docFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                className="hidden"
                onChange={handleDocFileChange}
              />
              {docsCli.length === 0 ? (
                <Typography type="body-sm" color="muted" role="status">{avisoDocumentos ?? 'Nenhum documento anexado.'}</Typography>
              ) : (
                <ul className="-my-2 divide-y divide-slate-100">
                  {docsCli.map((doc) => {
                    const Icon = doc.contentType === 'application/pdf' ? FileText : ImageIcon;
                    return (
                      <li key={doc.id} className="py-2 flex flex-wrap items-center gap-3">
                        <Icon size={16} className="text-slate-500 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1 basis-32 truncate text-sm text-slate-800">{doc.nome}</span>
                        <span className="text-xs text-slate-500 font-mono shrink-0">{doc.tamanho}</span>
                        <div className="flex items-center shrink-0">
                          <IconButton rotulo={`Baixar ${doc.nome}`} tom="acao" onClick={() => onDownloadClienteDocumento(doc)}>
                            <Download size={14} />
                          </IconButton>
                          <IconButton
                            rotulo={`Excluir ${doc.nome}`}
                            tom="perigo"
                            onClick={() => {
                              confirm({
                                title: 'Confirmar exclusão de documento',
                                message: `Remover o documento "${doc.nome}"? Esta operação não pode ser desfeita.`,
                                onConfirm: () => onDeleteClienteDocumento(doc.id),
                              });
                            }}
                          >
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Bloco>
          </article>
          );
        })() : (
          <SemSelecao icone={User}>
            Escolha um cliente na lista para ver contato, endereço, obras, propostas e documentos.
          </SemSelecao>
        )}
      </div>

      <ModalNovaProposta
        aberto={novaProposta}
        onFechar={() => setNovaProposta(false)}
        clientes={clientes}
        clienteInicial={selectedCliente?.id}
        onCriar={onAddProposta}
        onCriada={(criada) => onAbrirProposta(criada.id)}
      />

      {/* Add Cliente Modal Overlay */}
      <Modal
        id="add-cliente-modal"
        open={showAddModal}
        onClose={fecharFormulario}
        title={editingId ? 'Editar cliente' : 'Novo cliente'}
        size="xl"
        bloqueado={isSaving}
      >
        <ModalForm
          ref={areaRef as React.RefObject<HTMLFormElement>}
          onSubmit={handleSubmit}
          className="space-y-4"
          footer={
            <>
              <Button
                id="cancel-add-cliente-btn"
                variante="fantasma"
                disabled={isSaving}
                onClick={fecharFormulario}
              >
                Cancelar
              </Button>
              <Button id="submit-add-cliente-btn" type="submit" carregando={isSaving}>
                {!isSaving && <FileCheck size={14} />}
                {isSaving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Salvar cliente'}
              </Button>
            </>
          }
        >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Tipo de pessoa: CPF (física) ou CNPJ (jurídica) */}
                  <div className="md:col-span-2">
                    <span aria-hidden="true" className="block text-sm font-semibold text-slate-500 mb-1">Tipo de cliente *</span>
                    <Alternador
                      rotulo="Tipo de cliente"
                      valor={formTipoPessoa}
                      onTrocar={handleTipoPessoaChange}
                      desabilitado={isSaving}
                      className="w-full items-stretch *:h-auto *:min-h-10 *:min-w-0 *:flex-1 *:whitespace-normal *:py-2 pointer-coarse:*:min-h-11"
                      opcoes={[
                        { id: 'CNPJ', rotulo: 'Pessoa jurídica (CNPJ)', icone: <Building2 size={14} className="max-sm:hidden" /> },
                        { id: 'CPF', rotulo: 'Pessoa física (CPF)', icone: <User size={14} className="max-sm:hidden" /> },
                      ]}
                    />
                  </div>

                  <Field
                    className="md:col-span-2"
                    id="add-cli-nome"
                    label={isCnpj ? 'Razão social' : 'Nome completo'}
                    erro={erros.nome}
                    required
                  >
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        disabled={isSaving}
                        placeholder={isCnpj ? 'Ex: Construtora Alfa Ltda' : 'Ex: João da Silva'}
                        value={formNome}
                        onChange={(e) => { setFormNome(e.target.value); limparErro('nome'); }}
                      />
                    )}
                  </Field>

                  <Field
                    className={isCnpj ? '' : 'md:col-span-2'}
                    id="add-cli-doc"
                    label={isCnpj ? 'CNPJ' : 'CPF'}
                    erro={erros.cpfCnpj}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        inputMode="numeric"
                        disabled={isSaving}
                        placeholder={isCnpj ? '00.000.000/0001-00' : '000.000.000-00'}
                        value={formCpfCnpj}
                        onChange={(e) => { setFormCpfCnpj(maskDocumento(e.target.value, formTipoPessoa)); limparErro('cpfCnpj'); }} mono
                      />
                    )}
                  </Field>

                  {/* Responsável principal existe apenas para pessoa jurídica (CNPJ). */}
                  {isCnpj && (
                    <Field id="add-cli-resp" label="Responsável principal">
                      {(props) => (
                        <Input
                          {...props}
                          type="text"
                          disabled={isSaving}
                          placeholder="Nome do contato principal"
                          value={formResponsavel}
                          onChange={(e) => setFormResponsavel(e.target.value)}
                        />
                      )}
                    </Field>
                  )}

                  <Field id="add-cli-tel" label="Telefone">
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        inputMode="numeric"
                        disabled={isSaving}
                        placeholder="(00) 00000-0000"
                        value={formTelefone}
                        onChange={(e) => setFormTelefone(maskTelefone(e.target.value))}
                      />
                    )}
                  </Field>

                  <Field id="add-cli-email" label="E-mail">
                    {(props) => (
                      <Input
                        {...props}
                        type="email"
                        disabled={isSaving}
                        placeholder="email@empresa.com"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                      />
                    )}
                  </Field>

                  {/* Endereço estruturado */}
                  <div className="md:col-span-2 pt-1">
                    <span className="text-sm font-semibold text-slate-500 flex items-center gap-1.5">
                      <MapPin size={14} />
                      <span>Endereço</span>
                    </span>
                  </div>

                  <Field id="add-cli-cep" label="CEP" hint={busca.aviso || undefined}>
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        inputMode="numeric"
                        disabled={isSaving}
                        placeholder="00000-000"
                        value={formCep}
                        onChange={(e) => mudarCep(maskCep(e.target.value))} mono
                      />
                    )}
                  </Field>

                  <div className="md:col-span-2 grid grid-cols-3 gap-4">
                    <Field className="col-span-2" id="add-cli-logradouro" label="Logradouro">
                      {(props) => (
                        <Input
                          {...props}
                          type="text"
                          disabled={isSaving}
                          placeholder="Rua / Avenida"
                          value={formLogradouro}
                          onChange={(e) => setFormLogradouro(e.target.value)}
                        />
                      )}
                    </Field>
                    <Field id="add-cli-numero" label="Nº">
                      {(props) => (
                        <Input
                          {...props}
                          type="text"
                          disabled={isSaving}
                          placeholder="123"
                          value={formNumero}
                          onChange={(e) => setFormNumero(e.target.value)}
                        />
                      )}
                    </Field>
                  </div>

                  <Field id="add-cli-bairro" label="Bairro">
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        disabled={isSaving}
                        placeholder="Centro"
                        value={formBairro}
                        onChange={(e) => setFormBairro(e.target.value)}
                      />
                    )}
                  </Field>

                  <Field id="add-cli-cidade" label="Cidade">
                    {(props) => (
                      <Input
                        {...props}
                        type="text"
                        disabled={isSaving}
                        placeholder="São Paulo - SP"
                        value={formCidade}
                        onChange={(e) => setFormCidade(e.target.value)}
                      />
                    )}
                  </Field>

                  <Field className="md:col-span-2" id="add-cli-obs" label="Observações internas">
                    {(props) => (
                      <Textarea
                        {...props}
                        disabled={isSaving}
                        placeholder="Instruções comerciais ou particularidades..."
                        value={formObservacoes}
                        onChange={(e) => setFormObservacoes(e.target.value)}
                        rows={2}
                      />
                    )}
                  </Field>

                  {editingId && (
                    <div className="md:col-span-2">
                      <Typography type="body-sm" color="muted" className="pl-1">
                        Documentos (imagens/PDF) são anexados na tela de detalhes do cliente, após salvar.
                      </Typography>
                    </div>
                  )}
                </div>

        </ModalForm>
      </Modal>
    </PaginaAba>
  );
}

/** Cartão de um assunto da ficha: título pequeno, ação opcional à direita. */
function Bloco({ titulo, acoes, children, className = '' }: { titulo: string; acoes?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader className="mb-3" title={titulo} actions={acoes} />
      {children}
    </Card>
  );
}

/** Um par rótulo/valor; vazio vira "Não informado" em tom de piso. */
function Dado({ rotulo, valor, href }: { rotulo: string; valor: string; href?: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{rotulo}</dt>
      <dd className="mt-0.5 text-sm break-words">
        {!valor ? (
          <span className="text-slate-500">Não informado</span>
        ) : href ? (
          <a href={href} className={`font-medium text-blue-600 hover:underline rounded-lg ${FOCO}`}>{valor}</a>
        ) : (
          <span className="font-medium text-slate-800">{valor}</span>
        )}
      </dd>
    </div>
  );
}

/**
 * `memo` porque o conector acima é assinante de contexto: ele re-renderiza a
 * cada mudança de navegação (abrir a gaveta do menu, selecionar uma obra) mesmo
 * quando nenhuma prop desta tela mudou. Só vale porque os handlers vêm de
 * `useCallback` nos hooks de domínio — com uma prop instável o `memo` seria
 * custo de leitura com ganho zero, que é o que a auditoria previa no item 30.
 */
export default memo(ClientesTab);
