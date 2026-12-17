import { useMemo, useState, type ReactNode } from 'react';
import { Plus, Users } from 'lucide-react';
import type { AlocacaoObra, Funcionario, Projeto } from '../../../types';
import type { useAlocacoes } from '../../../hooks/useAlocacoes';
import { alocadosEm, situacaoTemporal, sobrealocadosEm, type SituacaoTemporal } from '../../../lib/alocacao';
import { formatarDataBR, hojeISO } from '../../../lib/data';
import { useFeedback } from '../../FeedbackContext';
import EstadoDaLista from '../../EstadoDaLista';
import {
  Aviso, Button, CabecalhoPagina, Chip, FaixaKpis, Field, Input, Kpi, PaginaAba, Secao, Select, TableWrap, Td, Th, Typography, type TomChip,
} from '../../ui';
import { DESCRICAO_EQUIPE } from '../descricao';
import FormularioAlocacao from './FormularioAlocacao';

const TOM: Record<SituacaoTemporal, TomChip> = { Atual: 'positivo', Futura: 'informativo', Anterior: 'neutro' };
type FiltroSituacao = 'todas' | SituacaoTemporal;

interface Props {
  seletor: ReactNode;
  funcionarios: Funcionario[];
  projetos: Projeto[];
  /** admin e gestão; financeiro só lê. */
  editavel: boolean;
  /** Um só `useAlocacoes` no conector: a ficha e esta área enxergam as mesmas linhas. */
  dados: ReturnType<typeof useAlocacoes>;
}

/**
 * Alocação de pessoas em obras. Não confundir com o responsável da etapa do cronograma nem com o
 * acesso da pessoa ao app de campo: aqui é só "quem trabalha onde, quando e com quanta dedicação".
 * Sem alocação registrada NÃO quer dizer disponível — só que ninguém registrou.
 */
export default function AlocacaoEquipe({ seletor, funcionarios, projetos, editavel, dados }: Props) {
  const { confirm } = useFeedback();
  const hoje = hojeISO();
  const { alocacoes, loading, falhou, salvar, encerrar } = dados;
  const [form, setForm] = useState<{ editando?: AlocacaoObra } | null>(null);
  const [fObra, setFObra] = useState('');
  const [fPessoa, setFPessoa] = useState('');
  const [fCargo, setFCargo] = useState('');
  const [fSituacao, setFSituacao] = useState<FiltroSituacao>('todas');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');

  const pessoa = (id: string) => funcionarios.find((f) => f.id === id);
  const obra = (id: string) => projetos.find((p) => p.id === id);
  const ativos = useMemo(() => funcionarios.filter((f) => f.status === 'Ativo'), [funcionarios]);
  const cargos = useMemo(() => [...new Set(funcionarios.map((f) => f.cargo).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [funcionarios]);

  const kpis = useMemo(() => {
    const alocados = alocadosEm(alocacoes, hoje);
    return {
      alocados: ativos.filter((f) => alocados.has(f.id)).length,
      semRegistro: ativos.filter((f) => !alocados.has(f.id)),
      futuras: alocacoes.filter((a) => situacaoTemporal(a, hoje) === 'Futura').length,
      sobre: sobrealocadosEm(alocacoes, hoje),
    };
  }, [alocacoes, ativos, hoje]);

  const linhas = useMemo(() => {
    const cargoDe = new Map(funcionarios.map((f) => [f.id, f.cargo]));
    return alocacoes
      .filter((a) => {
        if (fObra && a.projetoId !== fObra) return false;
        if (fPessoa && a.funcionarioId !== fPessoa) return false;
        if (fCargo && cargoDe.get(a.funcionarioId) !== fCargo) return false;
        if (fSituacao !== 'todas' && situacaoTemporal(a, hoje) !== fSituacao) return false;
        // Período: a alocação toca [de, ate]; um lado em branco não limita.
        if (de && a.dataFim && a.dataFim < de) return false;
        if (ate && a.dataInicio > ate) return false;
        return true;
      })
      .sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
  }, [alocacoes, funcionarios, fObra, fPessoa, fCargo, fSituacao, de, ate, hoje]);

  const filtrado = !!(fObra || fPessoa || fCargo || fSituacao !== 'todas' || de || ate);
  const limpar = () => { setFObra(''); setFPessoa(''); setFCargo(''); setFSituacao('todas'); setDe(''); setAte(''); };

  const pedirEncerrar = (a: AlocacaoObra) => confirm({
    title: 'Encerrar esta alocação?',
    message: `${pessoa(a.funcionarioId)?.nome ?? 'A pessoa'} deixa a obra ${obra(a.projetoId)?.nome ?? ''} hoje. O registro fica no histórico.`,
    confirmLabel: 'Encerrar',
    onConfirm: async () => { await encerrar(a.id, hoje < a.dataInicio ? a.dataInicio : hoje); },
  });

  const acoes = (a: AlocacaoObra) => editavel && a.situacao === 'Ativa' && situacaoTemporal(a, hoje) !== 'Anterior' && (
    <span className="inline-flex gap-1">
      <Button tamanho="sm" variante="secundario" onClick={() => setForm({ editando: a })}>Editar</Button>
      <Button tamanho="sm" variante="fantasma" onClick={() => pedirEncerrar(a)}>Encerrar</Button>
    </span>
  );
  const periodo = (a: AlocacaoObra) => `${formatarDataBR(a.dataInicio)}${a.dataFim ? ` a ${formatarDataBR(a.dataFim)}` : ' em diante'}`;

  return (
    <PaginaAba largura="painel">
      <CabecalhoPagina
        titulo="Equipe"
        descricao={DESCRICAO_EQUIPE}
        acoes={editavel ? <Button onClick={() => setForm({})}><Plus size={14} /> Nova alocação</Button> : undefined}
      />
      <div className="-mt-2">{seletor}</div>
      {falhou && <Aviso tom="negativo">Não foi possível carregar as alocações. Os números abaixo podem estar incompletos.</Aviso>}

      <FaixaKpis colunas={4}>
        <Kpi rotulo="Alocados hoje" valor={String(kpis.alocados)} detalhe="com alocação em vigor" />
        <Kpi rotulo="Sem alocação registrada" valor={String(kpis.semRegistro.length)} detalhe="não significa disponível" />
        <Kpi rotulo="Alocações futuras" valor={String(kpis.futuras)} detalhe="começam depois de hoje" />
        <Kpi rotulo="Sobrealocados" valor={String(kpis.sobre.size)} detalhe={kpis.sobre.size ? 'acima de 100% hoje' : 'ninguém acima de 100%'} />
      </FaixaKpis>

      <Secao titulo="Alocações">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
          <Field label="Obra">{(p) => <Select {...p} value={fObra} onChange={(e) => setFObra(e.target.value)}><option value="">Todas</option>{projetos.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Select>}</Field>
          <Field label="Profissional">{(p) => <Select {...p} value={fPessoa} onChange={(e) => setFPessoa(e.target.value)}><option value="">Todos</option>{funcionarios.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</Select>}</Field>
          <Field label="Cargo">{(p) => <Select {...p} value={fCargo} onChange={(e) => setFCargo(e.target.value)}><option value="">Todos</option>{cargos.map((c) => <option key={c} value={c}>{c}</option>)}</Select>}</Field>
          <Field label="Situação">{(p) => (
            <Select {...p} value={fSituacao} onChange={(e) => setFSituacao(e.target.value as FiltroSituacao)}>
              <option value="todas">Todas</option><option value="Atual">Atuais</option><option value="Futura">Futuras</option><option value="Anterior">Anteriores</option>
            </Select>
          )}</Field>
          <Field label="Período de">{(p) => <Input {...p} type="date" value={de} onChange={(e) => setDe(e.target.value)} />}</Field>
          <Field label="Período até">{(p) => <Input {...p} type="date" value={ate} onChange={(e) => setAte(e.target.value)} />}</Field>
        </div>

        <EstadoDaLista
          loading={loading}
          falhou={falhou}
          total={linhas.length}
          totalSemFiltro={alocacoes.length}
          carregandoLabel="Carregando alocações..."
          vazio={{
            icon: Users,
            title: 'Nenhuma alocação registrada',
            description: 'Registre quem trabalha em cada obra, o período e a dedicação.',
            actionLabel: editavel ? 'Nova alocação' : undefined,
            onAction: editavel ? () => setForm({}) : undefined,
          }}
          onLimparFiltros={filtrado ? limpar : undefined}
        >
          {/* Cartões no celular: a tabela de 7 colunas obrigaria rolagem horizontal. */}
          <ul className="space-y-2 md:hidden">
            {linhas.map((a) => {
              const s = situacaoTemporal(a, hoje);
              return (
                <li key={a.id} className="rounded-xl border border-slate-200 p-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <Typography type="body-sm" weight="semibold">{pessoa(a.funcionarioId)?.nome ?? 'Colaborador'}</Typography>
                    <Chip tom={TOM[s]}>{s}</Chip>
                  </div>
                  <Typography type="body-sm">{obra(a.projetoId)?.nome ?? 'Obra'} · {a.funcaoNaObra || pessoa(a.funcionarioId)?.cargo} · {a.percentual}%</Typography>
                  <Typography type="body-xs" color="muted">{periodo(a)}</Typography>
                  {acoes(a)}
                </li>
              );
            })}
          </ul>
          <div className="hidden md:block">
            <TableWrap>
              <thead>
                <tr><Th>Profissional</Th><Th>Obra</Th><Th>Função</Th><Th align="right">%</Th><Th>Período</Th><Th>Situação</Th><Th><span className="sr-only">Ações</span></Th></tr>
              </thead>
              <tbody>
                {linhas.map((a) => {
                  const s = situacaoTemporal(a, hoje);
                  const exc = kpis.sobre.get(a.funcionarioId);
                  return (
                    <tr key={a.id}>
                      <Td>
                        {pessoa(a.funcionarioId)?.nome ?? 'Colaborador'}
                        <Typography type="body-xs" color="muted">{pessoa(a.funcionarioId)?.cargo}</Typography>
                      </Td>
                      <Td>{obra(a.projetoId)?.nome ?? 'Obra'}</Td>
                      <Td>{a.funcaoNaObra || '—'}</Td>
                      <Td align="right" mono>{a.percentual}%</Td>
                      <Td>{periodo(a)}</Td>
                      <Td>
                        <Chip tom={TOM[s]}>{s}</Chip>
                        {exc && s === 'Atual' && <Chip tom="negativo" className="ml-1">{exc}% no total</Chip>}
                      </Td>
                      <Td align="right">{acoes(a)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          </div>
        </EstadoDaLista>
      </Secao>

      {kpis.semRegistro.length > 0 && (
        <Secao titulo={`Sem alocação registrada · ${kpis.semRegistro.length}`} descricao="Ativos sem alocação em vigor. Pode ser que ninguém tenha registrado, não que estejam livres.">
          <div className="flex flex-wrap gap-1.5">{kpis.semRegistro.map((f) => <Chip key={f.id} tom="neutro">{f.nome}</Chip>)}</div>
        </Secao>
      )}

      {form && (
        <FormularioAlocacao
          pessoas={ativos}
          projetos={projetos}
          alocacoes={alocacoes}
          editando={form.editando}
          onSalvar={salvar}
          onFechar={() => setForm(null)}
        />
      )}
    </PaginaAba>
  );
}
