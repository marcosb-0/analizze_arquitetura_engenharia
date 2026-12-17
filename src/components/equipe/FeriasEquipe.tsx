import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import type { Funcionario } from '../../types';
import { feriasService, type Ferias } from '../../services/feriasService';
import { presencaService } from '../../services/presencaService';
import { periodosDeFerias, controleDeFerias, AVISO_DIAS, type PeriodoFerias } from '../../lib/ferias';
import { formatarDataBR, hojeISO } from '../../lib/data';
import { somarDias } from '../../lib/presenca';
import { mensagemDeErro } from '../../lib/erros';
import { useFeedback } from '../FeedbackContext';
import {
  Aviso, Button, CabecalhoPagina, Chip, FaixaKpis, Field, IconButton, Input, Kpi, Modal, ModalForm, PaginaAba, Secao,
  Select, TableWrap, Td, Th, Typography, type TomChip,
} from '../ui';
import { DESCRICAO_EQUIPE } from './descricao';

const TOM: Record<PeriodoFerias['situacao'], TomChip> = {
  'Em aquisição': 'neutro', 'A gozar': 'informativo', Vencendo: 'atencao', Vencida: 'negativo', Quitada: 'positivo',
};

/** Só dá para programar depois que o período aquisitivo termina. */
const programaAPartirDe = (p: PeriodoFerias) => formatarDataBR(somarDias(p.aquisitivoFim, 1));

/**
 * Férias (plano-abertura-obra.md §7.11): só controle de prazos e dias, sem valor.
 * A conta está em `lib/ferias.ts`; faltas vêm da chamada, sem as com atestado.
 */
export default function FeriasEquipe({ seletor, funcionarios, editavel }: {
  seletor: ReactNode;
  funcionarios: Funcionario[];
  editavel: boolean;
}) {
  const { toast, confirm } = useFeedback();
  const hoje = hojeISO();
  const [ferias, setFerias] = useState<Ferias[]>();
  const [faltas, setFaltas] = useState<Map<string, string[]>>(new Map());
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Funcionario | null>(null);

  // Só quem está classificado como CLT recebe o cálculo; os demais aparecem à parte, com o motivo.
  const ativos = useMemo(() => funcionarios.filter((f) => f.status === 'Ativo')
    .sort((a, b) => a.nome.localeCompare(b.nome)), [funcionarios]);
  const pessoas = useMemo(() => ativos.filter((f) => f.dataAdmissao && controleDeFerias(f.tipoVinculo) === 'clt'), [ativos]);
  const foraDoControle = useMemo(() => ativos.filter((f) => controleDeFerias(f.tipoVinculo) !== 'clt'), [ativos]);
  const desde = useMemo(() => pessoas.map((p) => p.dataAdmissao).sort()[0] ?? hoje, [pessoas, hoje]);

  const recarregar = useCallback(async () => {
    try {
      const [fs, pres] = await Promise.all([feriasService.listar(), presencaService.listarPeriodo(desde, hoje)]);
      const m = new Map<string, string[]>();
      // Falta com atestado é justificada e não reduz o direito (CLT art. 131).
      for (const p of pres) if (p.situacao === 'Falta' && p.motivoFalta !== 'Atestado') m.set(p.funcionarioId, [...(m.get(p.funcionarioId) ?? []), p.data]);
      setFerias(fs); setFaltas(m); setErro(null);
    } catch (e) { setErro(mensagemDeErro(e)); }
  }, [desde, hoje]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const periodos = useMemo(() => new Map(pessoas.map((p) => [p.id, periodosDeFerias({
    admissao: p.dataAdmissao, hoje, faltas: faltas.get(p.id) ?? [],
    ferias: (ferias ?? []).filter((f) => f.funcionarioId === p.id),
  })])), [pessoas, hoje, faltas, ferias]);

  // O período que importa na lista: o mais antigo ainda com saldo; senão, o em aquisição.
  const atual = (id: string) => {
    const ps = periodos.get(id) ?? [];
    return ps.find((p) => p.situacao !== 'Quitada' && p.situacao !== 'Em aquisição') ?? ps.at(-1);
  };
  const contar = (s: PeriodoFerias['situacao']) => pessoas.filter((p) => (periodos.get(p.id) ?? []).some((x) => x.situacao === s)).length;

  return (
    <PaginaAba largura="painel">
      <CabecalhoPagina titulo="Equipe" descricao={DESCRICAO_EQUIPE} />
      <div className="-mt-2">{seletor}</div>
      {erro && <Aviso tom="negativo">Não foi possível carregar as férias: {erro}</Aviso>}
      <FaixaKpis colunas={2}>
        <Kpi rotulo="Férias vencidas" valor={String(contar('Vencida'))} detalhe="Concessivo passou com saldo: pagamento em dobro (CLT art. 137)" />
        <Kpi rotulo="Vencendo" valor={String(contar('Vencendo'))} detalhe={`Concessivo acaba em até ${AVISO_DIAS} dias`} />
      </FaixaKpis>
      <Secao titulo="Férias" descricao="Período aquisitivo de 12 meses desde a admissão; as férias têm de ser gozadas nos 12 meses seguintes. Faltas sem atestado da chamada (desde 28/10/2026) reduzem o direito; essa classificação das faltas ainda precisa ser validada com o responsável trabalhista.">
        <TableWrap>
          <thead>
            <tr>
              <Th>Colaborador</Th>
              <Th>Período aquisitivo</Th>
              <Th>Gozar até</Th>
              <Th align="right">Saldo</Th>
              <Th>Situação</Th>
              <Th><span className="sr-only">Ações</span></Th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => {
              const a = atual(p.id);
              return (
                <tr key={p.id}>
                  <Td>{p.nome}<Typography type="body-xs" color="muted">{p.cargo}</Typography></Td>
                  <Td>{a ? `${formatarDataBR(a.aquisitivoInicio)} a ${formatarDataBR(a.aquisitivoFim)}` : '—'}</Td>
                  <Td>{a ? formatarDataBR(a.concessivoFim) : '—'}</Td>
                  <Td align="right" mono>{a ? `${a.saldo} de ${a.direito}` : '—'}</Td>
                  <Td>
                    {a && <Chip tom={TOM[a.situacao]}>{a.situacao}</Chip>}
                    {a?.situacao === 'Em aquisição' && <Typography type="body-xs" color="muted">Férias a partir de {programaAPartirDe(a)}</Typography>}
                  </Td>
                  <Td align="right"><Button tamanho="sm" variante="secundario" onClick={() => setAberto(p)}>{editavel && a && a.situacao !== 'Em aquisição' && a.situacao !== 'Quitada' ? 'Programar' : 'Ver'}</Button></Td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
        {!pessoas.length && (
          <Typography type="body-sm" color="muted">
            {foraDoControle.length > 0
              ? 'Nenhum colaborador classificado como CLT com data de admissão. Classifique o vínculo na ficha da pessoa.'
              : 'Nenhum colaborador ativo com data de admissão.'}
          </Typography>
        )}
      </Secao>

      {foraDoControle.length > 0 && (
        <Secao
          titulo={`Sem controle de férias · ${foraDoControle.length}`}
          descricao="O cálculo acima é o da CLT e só vale para vínculo CLT classificado. Quem está sem classificação não é presumido CLT; os demais vínculos têm regras próprias, ainda não validadas com o responsável trabalhista."
        >
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {foraDoControle.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="flex-1 min-w-0 truncate text-sm text-slate-800">{p.nome}</span>
                <Chip tom={controleDeFerias(p.tipoVinculo) === 'nao-classificado' ? 'atencao' : 'neutro'}>
                  {controleDeFerias(p.tipoVinculo) === 'nao-classificado' ? 'Vínculo não classificado' : p.tipoVinculo}
                </Chip>
              </li>
            ))}
          </ul>
        </Secao>
      )}

      {aberto && (
        <ModalFerias
          pessoa={aberto}
          periodos={periodos.get(aberto.id) ?? []}
          registradas={(ferias ?? []).filter((f) => f.funcionarioId === aberto.id)}
          editavel={editavel}
          onFechar={() => setAberto(null)}
          onAdicionar={async (f) => {
            try { await feriasService.adicionar(f); await recarregar(); toast.success('Férias programadas.'); return true; }
            catch (e) { toast.error(mensagemDeErro(e)); return false; }
          }}
          onRemover={(f) => confirm({
            title: 'Remover estas férias?', message: `${formatarDataBR(f.inicio)}, ${f.dias} dia(s). O saldo do período volta.`, confirmLabel: 'Remover',
            onConfirm: async () => {
              try { await feriasService.remover(f.id); await recarregar(); toast.success('Férias removidas.'); }
              catch (e) { toast.error(mensagemDeErro(e)); }
            },
          })}
        />
      )}
    </PaginaAba>
  );
}

function ModalFerias({ pessoa, periodos, registradas, editavel, onFechar, onAdicionar, onRemover }: {
  pessoa: Funcionario;
  periodos: PeriodoFerias[];
  registradas: Ferias[];
  editavel: boolean;
  onFechar: () => void;
  onAdicionar: (f: Omit<Ferias, 'id'>) => Promise<boolean>;
  onRemover: (f: Ferias) => void;
}) {
  // Só período aquisitivo completo e com saldo pode ser programado.
  const disponiveis = periodos.filter((p) => p.situacao !== 'Em aquisição' && p.saldo > 0);
  const [periodo, setPeriodo] = useState(disponiveis[0]?.aquisitivoInicio ?? '');
  const [inicio, setInicio] = useState('');
  const [dias, setDias] = useState('30');
  const [abono, setAbono] = useState('0');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const emAquisicao = periodos.find((p) => p.situacao === 'Em aquisição');
  const escolhido = disponiveis.find((p) => p.aquisitivoInicio === periodo);

  const salvar = async () => {
    const d = Number(dias); const ab = Number(abono);
    if (!escolhido || !inicio) { setErro('Escolha o período e a data de início.'); return; }
    if (!(d >= 5 && d <= 30) || !(ab >= 0 && ab <= 10)) { setErro('Dias entre 5 e 30; abono entre 0 e 10.'); return; }
    if (ab > Math.floor(escolhido.direito / 3)) { setErro(`O abono vai até 1/3 do direito: ${Math.floor(escolhido.direito / 3)} dia(s).`); return; }
    if (d + ab > escolhido.saldo) { setErro(`O saldo deste período é de ${escolhido.saldo} dia(s).`); return; }
    if (inicio <= escolhido.aquisitivoFim) { setErro('O gozo começa depois do fim do período aquisitivo.'); return; }
    setSalvando(true);
    const ok = await onAdicionar({ funcionarioId: pessoa.id, aquisitivoInicio: escolhido.aquisitivoInicio, inicio, dias: d, abonoDias: ab, observacao: null });
    setSalvando(false);
    if (ok) { setInicio(''); setErro(null); setPeriodo(''); }
  };

  return (
    <Modal open onClose={onFechar} title={`Férias de ${pessoa.nome}`} size="full" bloqueado={salvando}>
      <ModalForm
        onSubmit={(e) => { e.preventDefault(); if (editavel) void salvar(); }}
        className="space-y-5"
        footer={(
          <>
            <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Fechar</Button>
            {editavel && !!disponiveis.length && <Button type="submit" carregando={salvando}>Programar</Button>}
          </>
        )}
      >
        <Typography type="body-sm" color="muted">Admissão em {formatarDataBR(pessoa.dataAdmissao)}.</Typography>
        <TableWrap>
          <thead>
            <tr>
              <Th>Aquisitivo</Th><Th>Gozar até</Th><Th align="right">Faltas</Th><Th align="right">Direito</Th>
              <Th align="right">Programado</Th><Th align="right">Saldo</Th><Th>Situação</Th>
            </tr>
          </thead>
          <tbody>
            {periodos.map((p) => (
              <tr key={p.aquisitivoInicio}>
                <Td>{formatarDataBR(p.aquisitivoInicio)} a {formatarDataBR(p.aquisitivoFim)}</Td>
                <Td>{formatarDataBR(p.concessivoFim)}</Td>
                <Td align="right" mono>{p.faltas}</Td>
                <Td align="right" mono>{p.direito}</Td>
                <Td align="right" mono>{p.usados}</Td>
                <Td align="right" mono>{p.saldo}</Td>
                <Td><Chip tom={TOM[p.situacao]}>{p.situacao}</Chip></Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>

        <div className="space-y-2">
          <Typography type="body-sm" weight="semibold">Programadas e gozadas</Typography>
          {!registradas.length && <Typography type="body-sm" color="muted">Nenhuma.</Typography>}
          <ul className="space-y-1">
            {registradas.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-sm">
                <span>{formatarDataBR(f.inicio)} · {f.dias} dia(s){f.abonoDias ? ` + ${f.abonoDias} de abono` : ''} · aquisitivo de {formatarDataBR(f.aquisitivoInicio)}</span>
                {editavel && <IconButton rotulo="Remover estas férias" tom="perigo" onClick={() => onRemover(f)}><Trash2 size={14} /></IconButton>}
              </li>
            ))}
          </ul>
        </div>

        {editavel && (disponiveis.length ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="Período aquisitivo">
              {(p) => (
                <Select {...p} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                  <option value="">Selecione…</option>
                  {disponiveis.map((x) => <option key={x.aquisitivoInicio} value={x.aquisitivoInicio}>{formatarDataBR(x.aquisitivoInicio)} (saldo {x.saldo})</option>)}
                </Select>
              )}
            </Field>
            <Field label="Início do gozo">{(p) => <Input {...p} type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />}</Field>
            <Field label="Dias de gozo" hint="5 a 30">{(p) => <Input {...p} type="number" min={5} max={30} value={dias} onChange={(e) => setDias(e.target.value)} />}</Field>
            <Field label="Abono (vendidos)" hint="Até 1/3 do direito">{(p) => <Input {...p} type="number" min={0} max={10} value={abono} onChange={(e) => setAbono(e.target.value)} />}</Field>
          </div>
        ) : (
          <Typography type="body-sm" color="muted">
            {emAquisicao ? `Ainda não dá para programar: o período aquisitivo vai até ${formatarDataBR(emAquisicao.aquisitivoFim)}.` : 'Não há saldo para programar.'}
          </Typography>
        ))}
        {erro && <Typography type="body-sm" className="text-rose-700" role="alert">{erro}</Typography>}
      </ModalForm>
    </Modal>
  );
}
