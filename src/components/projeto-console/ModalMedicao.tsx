import React, { useMemo, useState } from 'react';
import { AlertTriangle, Camera } from 'lucide-react';
import { EtapaCronograma, EtapaOrcamentoVinculo, ItemOrcamento, MedicaoObra, NovaMedicao, Projeto } from '../../types';
import { descreverMedicao, formatarQuantidade, situacaoDoItem } from '../../lib/medicaoQuantidade';
import { formatarPercentual } from '../../lib/percentual';
import { useFeedback } from '../FeedbackContext';
import Spinner from '../Spinner';
import { Button, Field, Input, Modal, Select, Textarea, Typography } from '../ui';
import { useValidacao } from '../../hooks/useValidacao';
import { lerDecimal, naoEscolhido, vazio } from '../../lib/validacao';

interface Props {
  /**
   * `null` = fechado. Uma etapa = mostra só os itens vinculados a ela (o "medir"
   * da linha do cronograma); `''` = todos os itens da obra.
   */
  etapaInicial: string | null;
  onFechar: () => void;
  projeto: Projeto;
  etapas: EtapaCronograma[];
  itens: ItemOrcamento[];
  vinculos: EtapaOrcamentoVinculo[];
  /** Os boletins já lançados na obra: dão o aprovado, o pendente e o saldo do item. */
  medicoes: MedicaoObra[];
  onAdicionar: (med: NovaMedicao, fotos: File[]) => Promise<MedicaoObra | null>;
  onMudarSituacao: (projId: string, situacao: Projeto['situacao']) => Promise<boolean>;
}

export default function ModalMedicao({ etapaInicial, onFechar, ...resto }: Props) {
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal
      id="add-medicao-modal"
      open={etapaInicial !== null}
      onClose={onFechar}
      title="Lançar medição"
      size="sm"
      bloqueado={salvando}
    >
      {/* Monta só quando abre: `fotos` (`File[]`) não pode sobreviver a um
          cancelamento, ou o próximo lançamento sobe os arquivos que o usuário
          desistiu de enviar — §3.6. */}
      {etapaInicial !== null && (
        <Formulario
          {...resto}
          etapaInicial={etapaInicial}
          salvando={salvando}
          setSalvando={setSalvando}
          onFechar={onFechar}
        />
      )}
    </Modal>
  );
}

function Formulario({
  etapaInicial,
  onFechar,
  projeto,
  etapas,
  itens,
  vinculos,
  medicoes,
  onAdicionar,
  onMudarSituacao,
  salvando,
  setSalvando,
}: Omit<Props, 'etapaInicial'> & {
  etapaInicial: string;
  salvando: boolean;
  setSalvando: (v: boolean) => void;
}) {
  const { toast } = useFeedback();
  const { erros, validar, limparErro, areaRef } = useValidacao<'item' | 'valor'>();

  /** Cada item com o nome da(s) etapa(s) a que está vinculado, filtrado pela etapa de origem. */
  const opcoes = useMemo(() => {
    const nomeEtapa = new Map(etapas.map((e) => [e.id, e.nome]));
    return itens
      .map((item) => {
        const etapasDoItem = vinculos.filter((v) => v.itemOrcamentoId === item.id).map((v) => v.etapaId);
        return { item, etapasDoItem, rotuloEtapa: etapasDoItem.map((id) => nomeEtapa.get(id)).filter(Boolean).join(', ') || 'Sem etapa' };
      })
      .filter((o) => !etapaInicial || o.etapasDoItem.includes(etapaInicial))
      .sort((a, b) => a.rotuloEtapa.localeCompare(b.rotuloEtapa) || a.item.descricao.localeCompare(b.item.descricao));
  }, [itens, vinculos, etapas, etapaInicial]);

  const [itemId, setItemId] = useState(opcoes.length === 1 ? opcoes[0].item.id : '');
  const [valor, setValor] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);

  const item = itens.find((i) => i.id === itemId);
  const global = item?.modoQuantitativo === 'global';
  const unidade = global ? '%' : item?.unidade ?? '';
  const situacao = item ? situacaoDoItem(item, medicoes) : null;
  const numero = lerDecimal(valor);
  // Prévia com o boletim digitado: o servidor recalcula, isto só mostra o efeito antes.
  const previa = item && numero > 0 ? situacaoDoItem(item, [...medicoes, { itemOrcamentoId: item.id, status: 'Pendente', ...(global ? { percentualMedido: numero } : { quantidadeMedida: numero }) }]) : null;

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !validar([
        { campo: 'item', invalido: naoEscolhido(itemId), erro: 'Escolha o item medido.' },
        { campo: 'valor', invalido: vazio(valor) || !(numero > 0), erro: global ? 'Informe o percentual executado, maior que zero.' : 'Informe a quantidade executada, maior que zero.' },
        // A mesma trava do banco (`fn_medicao_item_valido`), uma ida antes.
        { campo: 'valor', invalido: global && !!previa && previa.percentual > 100, erro: `O item já tem ${formatarPercentual(situacao?.percentual ?? 0)} lançado; este boletim passaria de 100%.` },
      ])
    ) return;
    if (projeto.situacao === 'Pausado' || projeto.situacao === 'Finalizado') {
      toast.error(
        `Não é possível lançar medições com a obra "${projeto.situacao}".`,
        'Mude a situação da obra para "Em Execução" antes de medir.'
      );
      return;
    }

    setSalvando(true);
    try {
      const criada = await onAdicionar(
        {
          projetoId: projeto.id,
          itemOrcamentoId: itemId,
          ...(global ? { percentualMedido: numero } : { quantidadeMedida: numero }),
          observacoes: observacoes || 'Medição periódica realizada.',
        },
        fotos
      );
      // Sem isto a tela anunciava "boletim lançado" por cima do toast de erro do hook.
      if (!criada) return;

      onFechar();
      toast.success('Boletim de medição lançado.', `${item!.descricao}: ${descreverMedicao(criada, item!.unidade)}.`);
      // A primeira medição tira a obra de "Planejamento": é o sinal de que a execução começou.
      if (projeto.situacao === 'Planejamento') {
        await onMudarSituacao(projeto.id, 'Em Execução');
      }
    } finally {
      setSalvando(false);
    }
  };

  const fmt = (v: number) => (global ? formatarPercentual(v) : formatarQuantidade(v, unidade));

  return (
    <form ref={areaRef as React.RefObject<HTMLFormElement>} onSubmit={submeter} className="p-4 space-y-4 text-left overflow-y-auto flex-1">
      <Field id="add-med-item" label="Item medido" erro={erros.item} required>
        {(props) => (
          <Select
            {...props}
            disabled={salvando}
            value={itemId}
            onChange={(e) => { setItemId(e.target.value); setValor(''); limparErro('item'); }}
          >
            <option value="">{opcoes.length === 0 ? 'Nenhum item do orçamento para medir' : 'Selecione o item...'}</option>
            {opcoes.map(({ item: i, rotuloEtapa }) => (
              <option key={i.id} value={i.id}>{rotuloEtapa} · {i.descricao}</option>
            ))}
          </Select>
        )}
      </Field>

      {item && situacao && (
        <div className="space-y-2">
          {/* O pendente aparece separado do aprovado: o avanço da obra só conta o
              aprovado, mas quem lança o segundo boletim do dia precisa ver os dois. */}
          <Typography type="body-xs" color="muted" className="leading-relaxed bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {global ? 'Item global, medido em percentual' : (
              <>{item.modoQuantitativo === 'fechado' ? 'Contratado' : 'Estimado'}:{' '}
                <strong className="font-mono text-slate-800">{fmt(situacao.base)}</strong></>
            )}
            {' · '}aprovado: <strong className="font-mono text-slate-800">{fmt(situacao.aprovado)}</strong>
            {situacao.pendente > 0 && <>{' · '}aguardando aprovação: <strong className="font-mono text-slate-800">{fmt(situacao.pendente)}</strong></>}
            {item.modoQuantitativo !== 'aberto' && <>{' · '}saldo: <strong className="font-mono text-slate-800">{fmt(situacao.saldo)}</strong></>}
          </Typography>

          <Field id="add-med-valor" label={global ? 'Avanço nesta data (%)' : `Quantidade executada nesta data (${unidade})`} erro={erros.valor} required>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                disabled={salvando}
                placeholder={global ? 'Ex: 25' : 'Ex: 12,5'}
                value={valor}
                onChange={(e) => { setValor(e.target.value); limparErro('valor'); }}
                mono
              />
            )}
          </Field>

          {previa && !global && (previa.excede || previa.alerta) && (
            <Typography type="body-xs" weight="semibold" className="text-amber-700 leading-relaxed bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 flex items-start gap-1.5">
              <AlertTriangle size={12} className="text-amber-700 mt-0.5 shrink-0" aria-hidden />
              <span>
                {item.modoQuantitativo === 'fechado'
                  ? `Passa do contratado: ficaria em ${fmt(situacao.base - previa.saldo)} de ${fmt(situacao.base)}. O boletim pode ser lançado; a aprovação vai pedir confirmação.`
                  : `Consumo em ${formatarPercentual(previa.percentual)} da estimativa (${fmt(situacao.base - previa.saldo)} de ${fmt(situacao.base)}).`}
              </span>
            </Typography>
          )}
        </div>
      )}

      <Field id="add-med-obs" label="Notas Técnicas de Campo">
        {(props) => (
          <Textarea
            {...props}
            disabled={salvando}
            placeholder="Anotações sobre a execução, qualidade de acabamento, etc..."
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            rows={2}
          />
        )}
      </Field>

      <div>
        <label className="block text-sm font-semibold text-slate-500 mb-1">
          Registro Fotográfico Anexo
        </label>
        <input
          id="add-med-photo-input"
          type="file"
          accept="image/*"
          multiple
          disabled={salvando}
          onChange={(e) => setFotos([...fotos, ...Array.from(e.target.files ?? [])])}
          className="w-full border border-slate-200 rounded-lg p-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:bg-slate-50"
        />
        <div className="flex flex-wrap gap-1.5 mt-2">
          {fotos.map((foto, idx) => (
            <span
              key={idx}
              className="bg-slate-100 text-slate-800 text-sm font-mono px-2 py-0.5 rounded-lg border border-slate-200 flex items-center gap-1.5"
            >
              <span>{foto.name}</span>
              <button
                type="button"
                disabled={salvando}
                onClick={() => setFotos(fotos.filter((_, i) => i !== idx))}
                className="text-slate-500 hover:text-rose-700 font-semibold"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
        <Button variante="fantasma" disabled={salvando} onClick={onFechar}>
          Cancelar
        </Button>
        <Button
          id="submit-medicao-btn"
          type="submit"
          disabled={salvando}
        >
          {salvando ? (
            <>
              <Spinner size={14} />
              <span>Aferindo...</span>
            </>
          ) : (
            <>
              <Camera size={14} />
              <span>Registrar Boletim</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
