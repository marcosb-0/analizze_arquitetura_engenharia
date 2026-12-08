import { useCallback, useEffect, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import type { EtapaCronograma, Projeto } from '../../../types';
import type { Role } from '../../../lib/database.types';
import { CLIMAS, rdoService, type Clima, type ConteudoRdo, type Rdo } from '../../../services/rdoService';
import { TIPOS_ANEXO } from '../../../services/documentosRegras';
import { formatarDataBR, hojeISO } from '../../../lib/data';
import { mensagemDeErro } from '../../../lib/erros';
import { useFeedback } from '../../FeedbackContext';
import { useEmpresaConfigDados } from '../../../contexts/DadosContext';
import DocumentoRdo from './DocumentoRdo';
import { FotoBoletim } from '../../FotoBoletim';
import { Aviso, Button, Chip, Field, IconButton, Input, Modal, ModalForm, Secao, Select, Textarea, Typography } from '../../ui';

const TIPOS_FOTO = TIPOS_ANEXO.filter((t) => t.startsWith('image/'));
const VAZIO: ConteudoRdo = { climaManha: null, climaTarde: null, efetivo: [], equipamentos: [], atividades: [], ocorrencias: '' };
const totalEfetivo = (r: Pick<Rdo, 'efetivo'>) => r.efetivo.reduce((s, e) => s + (Number(e.quantidade) || 0), 0);

/**
 * Diário de obra (plano-abertura-obra.md §7.8): um RDO por dia. Campo na equipe,
 * admin e gestão preenchem; só admin e gestão fecham, e fechado não muda (banco).
 */
export default function AbaDiario({ projeto, etapas, role, cliente, responsavel }: {
  projeto: Projeto; etapas: EtapaCronograma[]; role?: Role; cliente?: string; responsavel?: string;
}) {
  const { empresa } = useEmpresaConfigDados();
  const [imprimindo, setImprimindo] = useState<Rdo[] | null>(null);
  const [de, setDe] = useState('');
  const [ate, setAte] = useState(hojeISO());
  const { toast, confirm } = useFeedback();
  const fecha = role === 'admin' || role === 'gestao';
  const [rdos, setRdos] = useState<Rdo[]>();
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{ rdo?: Rdo; data: string } | null>(null);
  const [novaData, setNovaData] = useState(hojeISO());

  const recarregar = useCallback(async () => {
    try {
      const lidos = await rdoService.daObra(projeto.id);
      setRdos(lidos);
      setErro(null);
      return lidos;
    } catch (e) { setErro(mensagemDeErro(e)); return undefined; }
  }, [projeto.id]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const abrirData = () => {
    const existente = rdos?.find((r) => r.data === novaData);
    setAberto(existente ? { rdo: existente, data: existente.data } : { data: novaData });
  };

  return (
    <div className="space-y-6 text-left">
      {erro && <Aviso tom="negativo">Não foi possível carregar o diário: {erro}</Aviso>}
      <Secao
        titulo="Diário de obra"
        descricao="Um relatório por dia: clima, efetivo, equipamentos, atividades, ocorrências e fotos."
        acoes={(
          <div className="flex items-end gap-2">
            <Field label="Dia" labelOculto>
              {(p) => <Input {...p} type="date" max={hojeISO()} value={novaData} onChange={(e) => setNovaData(e.target.value)} />}
            </Field>
            <Button onClick={abrirData} disabled={!novaData}>
              <Plus size={14} /> {rdos?.some((r) => r.data === novaData) ? 'Abrir RDO' : 'Novo RDO'}
            </Button>
          </div>
        )}
      >
        {rdos?.length === 0 && <Typography type="body-sm" color="muted">Nenhum RDO nesta obra ainda.</Typography>}
        {!!rdos?.length && (
          <div className="flex flex-wrap items-end gap-2 pb-2">
            <Field label="De">{(p) => <Input {...p} type="date" value={de} onChange={(e) => setDe(e.target.value)} />}</Field>
            <Field label="Até">{(p) => <Input {...p} type="date" value={ate} onChange={(e) => setAte(e.target.value)} />}</Field>
            <Button variante="secundario" disabled={!de || !ate || de > ate}
              onClick={() => setImprimindo(rdos.filter((r) => r.data >= de && r.data <= ate).sort((a, b) => a.data.localeCompare(b.data)))}>
              <Printer size={14} /> Imprimir período
            </Button>
          </div>
        )}
        <ul className="divide-y divide-slate-200">
          {rdos?.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setAberto({ rdo: r, data: r.data })}
                className="w-full flex flex-wrap items-center gap-3 py-3 text-left cursor-pointer hover:bg-slate-50 rounded-lg px-2">
                <Typography type="body-sm" weight="semibold">{formatarDataBR(r.data)}</Typography>
                <Chip tom={r.situacao === 'Fechado' ? 'positivo' : 'neutro'}>{r.situacao}</Chip>
                <Typography type="body-sm" color="muted">
                  {[r.climaManha && `Manhã ${r.climaManha.toLowerCase()}`, r.climaTarde && `tarde ${r.climaTarde.toLowerCase()}`].filter(Boolean).join(', ') || 'Clima não informado'}
                  {` · ${totalEfetivo(r)} pessoa(s) · ${r.atividades.length} atividade(s) · ${r.fotos.length} foto(s)`}
                </Typography>
              </button>
            </li>
          ))}
        </ul>
      </Secao>

      {aberto && (
        <ModalRdo
          projetoId={projeto.id}
          data={aberto.data}
          rdo={aberto.rdo}
          etapas={etapas}
          podeFechar={fecha}
          onImprimir={(r) => setImprimindo([r])}
          onFechar={() => setAberto(null)}
          onCriar={async (c) => {
            try {
              const id = await rdoService.criar(projeto.id, aberto.data, c);
              const lidos = await recarregar();
              setAberto({ rdo: lidos?.find((r) => r.id === id), data: aberto.data });
              toast.success('RDO criado. Agora dá para anexar fotos.');
            } catch (e) { toast.error(mensagemDeErro(e)); }
          }}
          onSalvar={async (id, c, fecharDepois) => {
            try {
              await rdoService.salvar(id, c);
              if (fecharDepois) await rdoService.fechar(id);
              await recarregar();
              toast.success(fecharDepois ? 'RDO fechado.' : 'RDO salvo.');
              setAberto(null);
            } catch (e) { toast.error(mensagemDeErro(e)); }
          }}
          onExcluir={(id) => confirm({
            title: 'Excluir este RDO?', message: 'O rascunho, as atividades e as fotos dele somem.', confirmLabel: 'Excluir',
            onConfirm: async () => {
              try { await rdoService.excluir(id); await recarregar(); setAberto(null); toast.success('RDO excluído.'); }
              catch (e) { toast.error(mensagemDeErro(e)); }
            },
          })}
          onFotos={async (acao) => {
            try { await acao(); const lidos = await recarregar(); setAberto((a) => a && { ...a, rdo: lidos?.find((r) => r.id === a.rdo?.id) }); }
            catch (e) { toast.error(mensagemDeErro(e)); }
          }}
        />
      )}
      <DocumentoRdo aberto={!!imprimindo} onFechar={() => setImprimindo(null)} rdos={imprimindo ?? []} projeto={projeto}
        cliente={cliente} responsavel={responsavel} etapas={etapas} timbre={empresa ?? null} />
    </div>
  );
}

function ModalRdo({ projetoId, data, rdo, etapas, podeFechar, onImprimir, onFechar, onCriar, onSalvar, onExcluir, onFotos }: {
  projetoId: string;
  data: string;
  rdo?: Rdo;
  etapas: EtapaCronograma[];
  podeFechar: boolean;
  onImprimir: (r: Rdo) => void;
  onFechar: () => void;
  onCriar: (c: ConteudoRdo) => Promise<void>;
  onSalvar: (id: string, c: ConteudoRdo, fecharDepois: boolean) => Promise<void>;
  onExcluir: (id: string) => void;
  onFotos: (acao: () => Promise<void>) => Promise<void>;
}) {
  const fechado = rdo?.situacao === 'Fechado';
  const [c, setC] = useState<ConteudoRdo>(() => (rdo ? { ...rdo } : VAZIO));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const mudar = (patch: Partial<ConteudoRdo>) => setC((x) => ({ ...x, ...patch }));
  const nomeEtapa = (id: string | null) => etapas.find((e) => e.id === id)?.nome;

  const enviar = async (fecharDepois: boolean) => {
    const limpo: ConteudoRdo = {
      ...c,
      efetivo: c.efetivo.filter((e) => e.funcao.trim()).map((e) => ({ ...e, funcao: e.funcao.trim(), quantidade: Math.max(0, Math.round(Number(e.quantidade) || 0)) })),
      equipamentos: c.equipamentos.filter((e) => e.nome.trim()).map((e) => ({ nome: e.nome.trim(), quantidade: Math.max(0, Math.round(Number(e.quantidade) || 0)) })),
      atividades: c.atividades.filter((a) => a.descricao.trim()).map((a) => ({ ...a, descricao: a.descricao.trim() })),
    };
    if (fecharDepois && !limpo.atividades.length) { setErro('Para fechar, registre ao menos uma atividade.'); return; }
    setSalvando(true);
    if (rdo) await onSalvar(rdo.id, limpo, fecharDepois);
    else await onCriar(limpo);
    setSalvando(false);
  };

  return (
    <Modal open onClose={onFechar} title={`RDO de ${formatarDataBR(data)}${fechado ? ' (fechado)' : ''}`} size="full" bloqueado={salvando}>
      <ModalForm
        onSubmit={(e) => { e.preventDefault(); if (!fechado) void enviar(false); }}
        className="space-y-5"
        footer={fechado ? (
          <>
            <Button variante="secundario" onClick={() => onImprimir(rdo)}><Printer size={14} /> Imprimir</Button>
            <Button variante="secundario" onClick={onFechar}>Fechar janela</Button>
          </>
        ) : (
          <>
            {rdo && <Button variante="fantasma" disabled={salvando} onClick={() => onImprimir(rdo)} title="Imprime o que está salvo"><Printer size={14} /> Imprimir</Button>}
            {rdo && podeFechar && <Button variante="fantasma" className="mr-auto" disabled={salvando} onClick={() => onExcluir(rdo.id)}>Excluir</Button>}
            <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
            {rdo && podeFechar && <Button variante="secundario" disabled={salvando} onClick={() => void enviar(true)}>Salvar e fechar</Button>}
            <Button type="submit" carregando={salvando}>{rdo ? 'Salvar' : 'Criar RDO'}</Button>
          </>
        )}
      >
        <fieldset disabled={fechado || salvando} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(['climaManha', 'climaTarde'] as const).map((k) => (
              <Field key={k} label={k === 'climaManha' ? 'Clima de manhã' : 'Clima à tarde'}>
                {(p) => (
                  <Select {...p} value={c[k] ?? ''} onChange={(e) => mudar({ [k]: (e.target.value || null) as Clima | null })}>
                    <option value="">Não informado</option>
                    {CLIMAS.map((cl) => <option key={cl} value={cl}>{cl}</option>)}
                  </Select>
                )}
              </Field>
            ))}
          </div>

          <Lista titulo={`Efetivo (${totalEfetivo(c)} pessoas)`} vazio="Ninguém registrado." fechado={fechado}
            onAdicionar={() => mudar({ efetivo: [...c.efetivo, { funcao: '', quantidade: 1, tipo: 'Própria' }] })}>
            {c.efetivo.map((e, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem_10rem_auto] gap-2 items-end">
                <Field label="Função ou empresa" labelOculto={i > 0}>{(p) => <Input {...p} value={e.funcao} onChange={(ev) => mudar({ efetivo: c.efetivo.map((x, j) => (j === i ? { ...x, funcao: ev.target.value } : x)) })} />}</Field>
                <Field label="Qtd." labelOculto={i > 0}>{(p) => <Input {...p} type="number" min={0} value={e.quantidade} onChange={(ev) => mudar({ efetivo: c.efetivo.map((x, j) => (j === i ? { ...x, quantidade: Number(ev.target.value) } : x)) })} />}</Field>
                <Field label="Tipo" labelOculto={i > 0}>
                  {(p) => (
                    <Select {...p} value={e.tipo} onChange={(ev) => mudar({ efetivo: c.efetivo.map((x, j) => (j === i ? { ...x, tipo: ev.target.value as 'Própria' | 'Terceirizada' } : x)) })}>
                      <option>Própria</option><option>Terceirizada</option>
                    </Select>
                  )}
                </Field>
                {!fechado && <IconButton rotulo={`Remover efetivo ${i + 1}`} tom="perigo" onClick={() => mudar({ efetivo: c.efetivo.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconButton>}
              </div>
            ))}
          </Lista>

          <Lista titulo="Equipamentos" vazio="Nenhum equipamento registrado." fechado={fechado}
            onAdicionar={() => mudar({ equipamentos: [...c.equipamentos, { nome: '', quantidade: 1 }] })}>
            {c.equipamentos.map((e, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2 items-end">
                <Field label="Equipamento" labelOculto={i > 0}>{(p) => <Input {...p} value={e.nome} onChange={(ev) => mudar({ equipamentos: c.equipamentos.map((x, j) => (j === i ? { ...x, nome: ev.target.value } : x)) })} />}</Field>
                <Field label="Qtd." labelOculto={i > 0}>{(p) => <Input {...p} type="number" min={0} value={e.quantidade} onChange={(ev) => mudar({ equipamentos: c.equipamentos.map((x, j) => (j === i ? { ...x, quantidade: Number(ev.target.value) } : x)) })} />}</Field>
                {!fechado && <IconButton rotulo={`Remover equipamento ${i + 1}`} tom="perigo" onClick={() => mudar({ equipamentos: c.equipamentos.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconButton>}
              </div>
            ))}
          </Lista>

          <Lista titulo="Atividades do dia" vazio="Nenhuma atividade registrada." fechado={fechado}
            onAdicionar={() => mudar({ atividades: [...c.atividades, { descricao: '', etapaId: null }] })}>
            {c.atividades.map((a, i) => (
              <div key={i} className="grid grid-cols-[1fr_16rem_auto] gap-2 items-end">
                <Field label="O que foi feito" labelOculto={i > 0}>{(p) => <Input {...p} value={a.descricao} onChange={(ev) => mudar({ atividades: c.atividades.map((x, j) => (j === i ? { ...x, descricao: ev.target.value } : x)) })} />}</Field>
                <Field label="Etapa (opcional)" labelOculto={i > 0}>
                  {(p) => (
                    <Select {...p} value={a.etapaId ?? ''} onChange={(ev) => mudar({ atividades: c.atividades.map((x, j) => (j === i ? { ...x, etapaId: ev.target.value || null } : x)) })}>
                      <option value="">Sem etapa</option>
                      {a.etapaId && !nomeEtapa(a.etapaId) && <option value={a.etapaId}>Etapa removida</option>}
                      {etapas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                    </Select>
                  )}
                </Field>
                {!fechado && <IconButton rotulo={`Remover atividade ${i + 1}`} tom="perigo" onClick={() => mudar({ atividades: c.atividades.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconButton>}
              </div>
            ))}
          </Lista>

          <Field label="Ocorrências" hint="Acidentes, paralisações, visitas, falta de material…">
            {(p) => <Textarea {...p} rows={3} value={c.ocorrencias} onChange={(e) => mudar({ ocorrencias: e.target.value })} />}
          </Field>
        </fieldset>

        <div className="space-y-2">
          <Typography type="body-sm" weight="semibold">Fotos</Typography>
          {!rdo && <Typography type="body-sm" color="muted">Crie o RDO para anexar fotos.</Typography>}
          {rdo && (
            <div className="flex flex-wrap items-center gap-2">
              {rdo.fotos.map((f) => (
                <span key={f.id} className="inline-flex items-center gap-1">
                  <FotoBoletim foto={f} onUrl={rdoService.fotoUrl} />
                  {!fechado && <IconButton rotulo={`Tirar foto ${f.nome}`} tom="perigo" onClick={() => void onFotos(() => rdoService.removerFoto(f))}><Trash2 size={14} /></IconButton>}
                </span>
              ))}
              {!fechado && (
                <Field label="Anexar fotos" labelOculto>
                  {(p) => (
                    <Input {...p} type="file" multiple accept={TIPOS_FOTO.join(',')} onChange={(e) => {
                      const arquivos = Array.from(e.target.files ?? []);
                      e.target.value = '';
                      if (arquivos.length) void onFotos(async () => { for (const f of arquivos) await rdoService.adicionarFoto(projetoId, rdo.id, f); });
                    }} />
                  )}
                </Field>
              )}
              {fechado && !rdo.fotos.length && <Typography type="body-sm" color="muted">Sem fotos.</Typography>}
            </div>
          )}
        </div>
        {erro && <Typography type="body-sm" className="text-red-700" role="alert">{erro}</Typography>}
      </ModalForm>
    </Modal>
  );
}

function Lista({ titulo, vazio, fechado, onAdicionar, children }: {
  titulo: string; vazio: string; fechado: boolean; onAdicionar: () => void; children: React.ReactNode[];
}) {
  return (
    <div className="space-y-2">
      <Typography type="body-sm" weight="semibold">{titulo}</Typography>
      {children.length ? children : <Typography type="body-sm" color="muted">{vazio}</Typography>}
      {!fechado && <Button variante="secundario" tamanho="sm" onClick={onAdicionar}><Plus size={14} /> Adicionar</Button>}
    </div>
  );
}
