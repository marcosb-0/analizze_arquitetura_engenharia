import { useCallback, useEffect, useState } from 'react';
import { FilePlus2, Link2, Plus, Trash2 } from 'lucide-react';
import { CategoriaCusto, ItemOrcamento } from '../../types';
import { Aditivo, aditivosService, LinhaAditivo, urlDoAditivo } from '../../services/aditivosService';
import { CATEGORIAS_CUSTO, rotuloCategoriaCusto } from '../../constants/categorias';
import { mensagemDeErro } from '../../lib/erros';
import { formatarDataBR } from '../../lib/data';
import { formatBRL } from '../../lib/preco';
import { lerDecimal } from '../../lib/validacao';
import { useFeedback } from '../FeedbackContext';
import SelectUnidade from '../SelectUnidade';
import { UNIDADE_PADRAO } from '../../constants/unidades';
import { Aviso, Button, Chip, Field, IconButton, Input, Modal, Secao, Select, Typography } from '../ui';

const TOM = { Rascunho: 'neutro', Enviado: 'informativo', Aceito: 'positivo', Recusado: 'negativo' } as const;
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const sinal = (n: number) => (n >= 0 ? `+${formatBRL(n)}` : `−${formatBRL(-n)}`);

interface Props {
  projetoId: string;
  propostaId?: string;
  itens: ItemOrcamento[];
  podeGerenciar: boolean;
}

/**
 * Aditivos da obra (§7.3). A gestão monta o rascunho e envia o link; o cliente
 * aceita e o banco aplica nos itens, no contrato e na entrega, gravando uma
 * nova revisão do plano. Itens e entrega na tela só mudam ao recarregar a obra.
 */
export default function AditivosObra({ projetoId, propostaId, itens, podeGerenciar }: Props) {
  const { toast } = useFeedback();
  const [aditivos, setAditivos] = useState<Aditivo[]>([]);
  const [contrato, setContrato] = useState<{ numero: string; status: string } | null>(null);
  const [editando, setEditando] = useState<Aditivo | 'novo' | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [lista, c] = await Promise.all([aditivosService.listar(projetoId), aditivosService.contratoDaObra(projetoId, propostaId)]);
      setAditivos(lista);
      setContrato(c);
    } catch (e) {
      toast.error('Falha ao carregar os aditivos.', mensagemDeErro(e));
    }
  }, [projetoId, propostaId, toast]);
  useEffect(() => { void carregar(); }, [carregar]);

  const executar = async (acao: () => Promise<unknown>, sucesso?: string) => {
    setOcupado(true);
    try {
      await acao();
      if (sucesso) toast.success(sucesso);
      await carregar();
    } catch (e) {
      toast.error('Não foi possível concluir.', mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  };
  const copiar = (token: string) => void navigator.clipboard?.writeText(urlDoAditivo(token)).catch(() => undefined);

  return (
    <Secao
      icone={<FilePlus2 size={14} />}
      titulo={`Aditivos (${aditivos.length})`}
      descricao="Mudança de valor ou prazo combinada com o cliente. Ele aceita pelo link, e o aceite aplica nos itens, no contrato e na entrega."
      acoes={podeGerenciar && <Button variante="secundario" tamanho="sm" onClick={() => setEditando('novo')}><Plus size={14} /> Novo aditivo</Button>}
    >
      <div className="space-y-3">
        {contrato && contrato.status !== 'Minuta' && (
          <Aviso tom="atencao">
            O contrato {contrato.numero} está {contrato.status.toLowerCase()}: mudar quantidade ou valor direto na planilha fica fora dele. Para mudar com o cliente, use um aditivo.
          </Aviso>
        )}
        {aditivos.length === 0 ? (
          <Typography type="body-sm" color="muted">Nenhum aditivo nesta obra.</Typography>
        ) : (
          <ul className="divide-y divide-slate-200">
            {aditivos.map((a) => (
              <li key={a.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">Aditivo nº {a.numero}</span>
                    <Chip tom={TOM[a.status]} className="px-2 py-0.5">{a.status}</Chip>
                  </div>
                  <Typography type="body-sm">{a.motivo}</Typography>
                  <Typography type="body-xs" color="muted">
                    {sinal(a.valorDelta ?? a.linhas.reduce((s, l) => s + l.valorDelta, 0))}
                    {a.prazoDias > 0 && ` · +${a.prazoDias} dias`}
                    {` · ${a.linhas.length} ${a.linhas.length === 1 ? 'item' : 'itens'}`}
                    {a.status === 'Enviado' && a.expiraEm && ` · link vale até ${formatarDataBR(a.expiraEm)}`}
                  </Typography>
                  {a.status === 'Aceito' && (
                    <Typography type="body-xs" color="muted">
                      Aceito por {a.aceiteNome} ({a.aceiteDocumento ? `•••${a.aceiteDocumento.slice(-4)}` : 'sem documento'}) em {quando(a.respondidoEm!)}. Recarregue a obra para ver os itens atualizados.
                    </Typography>
                  )}
                  {a.status === 'Recusado' && <Typography type="body-xs" color="muted">Recusado em {quando(a.respondidoEm!)}: {a.motivoRecusa}</Typography>}
                </div>
                {podeGerenciar && (
                  <div className="flex flex-wrap gap-2">
                    {a.status === 'Rascunho' && (
                      <>
                        <Button variante="secundario" tamanho="sm" disabled={ocupado} onClick={() => setEditando(a)}>Editar</Button>
                        <Button
                          tamanho="sm"
                          disabled={ocupado}
                          onClick={() => void executar(async () => copiar(await aditivosService.enviar(a.id)), 'Link do aditivo gerado e copiado.')}
                        >
                          <Link2 size={14} /> Enviar ao cliente
                        </Button>
                        <IconButton rotulo={`Excluir o aditivo nº ${a.numero}`} tom="perigo" disabled={ocupado} onClick={() => void executar(() => aditivosService.excluir(a.id))}>
                          <Trash2 size={14} />
                        </IconButton>
                      </>
                    )}
                    {a.status === 'Enviado' && a.token && (
                      <>
                        <Button variante="secundario" tamanho="sm" onClick={() => copiar(a.token!)}>Copiar link</Button>
                        <Button variante="fantasma" tamanho="sm" disabled={ocupado} onClick={() => void executar(() => aditivosService.cancelarEnvio(a.id), 'O aditivo voltou a rascunho; o link antigo deixou de valer.')}>
                          Voltar a rascunho
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ModalAditivo
        aberto={editando !== null}
        aditivo={editando === 'novo' ? null : editando}
        itens={itens}
        onFechar={() => setEditando(null)}
        onSalvar={async (motivo, prazo, linhas) => {
          try {
            await aditivosService.salvar(projetoId, editando === 'novo' || !editando ? null : editando.id, motivo, prazo, linhas);
            setEditando(null);
            await carregar();
            return null;
          } catch (e) {
            return mensagemDeErro(e);
          }
        }}
      />
    </Secao>
  );
}

const NOVO = '__novo__';

/** Linha em edição: texto cru dos campos, convertido só ao salvar. */
interface Rascunho {
  item: string;
  descricao: string;
  categoria: CategoriaCusto;
  unidade: string;
  quantidade: string;
  valor: string;
  /** O valor foi digitado: a sugestão pela quantidade não o sobrescreve mais. */
  valorTocado: boolean;
}

const vazia = (): Rascunho => ({ item: '', descricao: '', categoria: 'Serviços', unidade: UNIDADE_PADRAO, quantidade: '', valor: '', valorTocado: false });
const fmt = (n?: number) => (n == null ? '' : String(n).replace('.', ','));

function ModalAditivo({ aberto, aditivo, itens, onFechar, onSalvar }: {
  aberto: boolean;
  aditivo: Aditivo | null;
  itens: ItemOrcamento[];
  onFechar: () => void;
  onSalvar: (motivo: string, prazo: number, linhas: LinhaAditivo[]) => Promise<string | null>;
}) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal open={aberto} onClose={onFechar} title={aditivo ? `Aditivo nº ${aditivo.numero}` : 'Novo aditivo'} size="full" bloqueado={salvando}>
      <FormularioAditivo aditivo={aditivo} itens={itens} salvando={salvando} setSalvando={setSalvando} onFechar={onFechar} onSalvar={onSalvar} />
    </Modal>
  );
}

function FormularioAditivo({ aditivo, itens, salvando, setSalvando, onFechar, onSalvar }: {
  aditivo: Aditivo | null;
  itens: ItemOrcamento[];
  salvando: boolean;
  setSalvando: (v: boolean) => void;
  onFechar: () => void;
  onSalvar: (motivo: string, prazo: number, linhas: LinhaAditivo[]) => Promise<string | null>;
}) {
  const [motivo, setMotivo] = useState(aditivo?.motivo ?? '');
  const [prazo, setPrazo] = useState(aditivo?.prazoDias ? String(aditivo.prazoDias) : '');
  const [linhas, setLinhas] = useState<Rascunho[]>(() =>
    aditivo?.linhas.map((l) => ({
      item: l.itemOrcamentoId ?? NOVO, descricao: l.descricao, categoria: l.categoria, unidade: l.unidade ?? UNIDADE_PADRAO,
      quantidade: fmt(l.quantidadeDelta), valor: fmt(l.valorDelta), valorTocado: true,
    })) ?? []
  );
  const [erro, setErro] = useState<string | null>(null);
  const porId = new Map(itens.map((i) => [i.id, i]));

  const mudar = (i: number, patch: Partial<Rascunho>) =>
    setLinhas((prev) =>
      prev.map((l, j) => {
        if (j !== i) return l;
        const nova = { ...l, ...patch };
        // Sugere o valor pelo preço unitário do item, até alguém digitar o valor.
        const item = porId.get(nova.item);
        const q = lerDecimal(nova.quantidade);
        if (!nova.valorTocado && item?.quantidade && Number.isFinite(q)) {
          nova.valor = fmt(Math.round(q * (item.valorOrcado / item.quantidade) * 100) / 100);
        }
        return nova;
      })
    );

  const total = linhas.reduce((s, l) => s + (Number.isFinite(lerDecimal(l.valor)) ? lerDecimal(l.valor) : 0), 0);

  const salvar = async () => {
    const convertidas: LinhaAditivo[] = [];
    for (const [i, l] of linhas.entries()) {
      const item = porId.get(l.item);
      const novo = l.item === NOVO;
      const valor = lerDecimal(l.valor);
      const q = l.quantidade.trim() ? lerDecimal(l.quantidade) : undefined;
      if (!novo && !item) return setErro(`Linha ${i + 1}: escolha o item.`);
      if (novo && !l.descricao.trim()) return setErro(`Linha ${i + 1}: descreva o item novo.`);
      if (!Number.isFinite(valor)) return setErro(`Linha ${i + 1}: informe a variação do valor (negativa para supressão).`);
      if (q !== undefined && !Number.isFinite(q)) return setErro(`Linha ${i + 1}: quantidade inválida.`);
      convertidas.push(
        novo
          ? { descricao: l.descricao.trim(), categoria: l.categoria, unidade: q === undefined ? undefined : l.unidade, quantidadeDelta: q, valorDelta: valor }
          : { itemOrcamentoId: item!.id, descricao: item!.descricao, categoria: item!.categoria, quantidadeDelta: item!.modoQuantitativo === 'global' ? undefined : q, valorDelta: valor }
      );
    }
    const dias = prazo.trim() ? Number(prazo) : 0;
    if (!motivo.trim()) return setErro('Informe o motivo do aditivo.');
    if (!Number.isInteger(dias) || dias < 0) return setErro('O prazo é um número inteiro de dias, zero ou mais.');
    setErro(null);
    setSalvando(true);
    const falha = await onSalvar(motivo.trim(), dias, convertidas);
    setSalvando(false);
    if (falha) setErro(falha);
  };

  return (
    <>
      <div className="p-4 space-y-4">
        {erro && <Aviso tom="negativo">{erro}</Aviso>}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
          <Field label="Motivo" required>{(c) => <Input {...c} value={motivo} placeholder="Ex.: serviço extra pedido pelo cliente" onChange={(e) => setMotivo(e.target.value)} />}</Field>
          <Field label="Prazo a mais (dias)">{(c) => <Input {...c} inputMode="numeric" largura="quantidade" mono value={prazo} onChange={(e) => setPrazo(e.target.value)} />}</Field>
        </div>

        <div className="space-y-2">
          {linhas.map((l, i) => {
            const item = porId.get(l.item);
            const novo = l.item === NOVO;
            const global = item?.modoQuantitativo === 'global';
            return (
              <div key={i} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-end gap-2">
                  <Field label={`Item ${i + 1}`} className="flex-1">
                    {(c) => (
                      <Select {...c} value={l.item} onChange={(e) => mudar(i, { item: e.target.value, valorTocado: false })}>
                        <option value="">Escolha um item da obra…</option>
                        <option value={NOVO}>+ Item novo</option>
                        {itens.map((it) => <option key={it.id} value={it.id}>{it.descricao}</option>)}
                      </Select>
                    )}
                  </Field>
                  <IconButton rotulo={`Remover a linha ${i + 1}`} tom="perigo" onClick={() => setLinhas((prev) => prev.filter((_, j) => j !== i))}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
                {novo && (
                  <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr] gap-2">
                    <Field label="Descrição">{(c) => <Input {...c} value={l.descricao} onChange={(e) => mudar(i, { descricao: e.target.value })} />}</Field>
                    <Field label="Categoria">
                      {(c) => (
                        <Select {...c} value={l.categoria} onChange={(e) => mudar(i, { categoria: e.target.value as CategoriaCusto })}>
                          {CATEGORIAS_CUSTO.map((cat) => <option key={cat} value={cat}>{rotuloCategoriaCusto(cat)}</option>)}
                        </Select>
                      )}
                    </Field>
                    <Field label="Unidade">{(c) => <SelectUnidade {...c} value={l.unidade} onChange={(u) => mudar(i, { unidade: u })} />}</Field>
                  </div>
                )}
                {(novo || item) && (
                  <div className="grid grid-cols-2 gap-2">
                    {global ? (
                      <Typography type="body-xs" color="muted" className="self-center">Item global: o aditivo muda só o valor.</Typography>
                    ) : (
                      <Field
                        label={novo ? 'Quantidade' : 'Variação da quantidade'}
                        hint={novo ? 'Vazio = item global' : item?.quantidade ? `Hoje: ${item.quantidade.toLocaleString('pt-BR')} ${item.unidade ?? ''}. Negativo suprime.` : undefined}
                      >
                        {(c) => <Input {...c} inputMode="decimal" largura="quantidade" mono value={l.quantidade} onChange={(e) => mudar(i, { quantidade: e.target.value })} />}
                      </Field>
                    )}
                    <Field label={novo ? 'Valor de venda (R$)' : 'Variação do valor (R$)'} hint={item ? `Hoje: ${formatBRL(item.valorOrcado)}` : undefined}>
                      {(c) => <Input {...c} inputMode="decimal" largura="dinheiro" mono value={l.valor} onChange={(e) => mudar(i, { valor: e.target.value, valorTocado: true })} />}
                    </Field>
                  </div>
                )}
              </div>
            );
          })}
          <Button variante="secundario" tamanho="sm" onClick={() => setLinhas((prev) => [...prev, vazia()])}><Plus size={14} /> Adicionar item</Button>
        </div>
      </div>
      <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <Typography type="body-sm">Variação do valor: <strong className="font-mono">{sinal(total)}</strong></Typography>
        <div className="flex gap-2">
          <Button variante="secundario" disabled={salvando} onClick={onFechar}>Cancelar</Button>
          <Button carregando={salvando} onClick={() => void salvar()}>Salvar rascunho</Button>
        </div>
      </div>
    </>
  );
}
