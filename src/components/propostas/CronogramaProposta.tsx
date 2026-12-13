import { Fragment, useEffect, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { GrupoProposta, ItemProposta } from '../../types';
import { DIAS_TRABALHO_SEMANA, ehAtividade, hhDosGrupos, montarCronograma, type LinhaCronograma } from '../../lib/cronogramaProposta';
import { AcoesGruposProposta } from '../PropostaItens';
import { Abas, Aviso, Chip, Input, PainelAba, PREENCHIMENTO, Secao, TableWrap, Td, Th, Typography } from '../ui';

interface Props {
  /** HH de cada item; `null` enquanto carrega ou se a leitura falhou. */
  hhPorItem: Record<string, number> | null;
  erro: string | null;
  grupos: GrupoProposta[];
  itens: ItemProposta[];
  jornadaDiaria: number;
  prazoDias?: number;
  bloqueado: boolean;
  onCronograma: AcoesGruposProposta['onCronograma'];
}

const fmtHH = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/**
 * Cronograma da proposta (§7.1): cada grupo do orçamento com pessoas, duração e
 * início em dias corridos. A duração sai do HH dos itens; a pessoa pode corrigir
 * a duração e o início. Na conversão em obra, vira as datas das etapas.
 */
export default function CronogramaProposta({ hhPorItem, erro, grupos, itens, jornadaDiaria, prazoDias, bloqueado, onCronograma }: Props) {
  const [visao, setVisao] = useState<'tabela' | 'gantt'>('tabela');
  const porItem = hhPorItem ?? {};
  const cronograma = montarCronograma(grupos, hhDosGrupos(itens, porItem), jornadaDiaria);
  const soltos = itens.filter((i) => !i.grupoId);
  const hhSolto = soltos.reduce((total, i) => total + (porItem[i.id] ?? 0), 0);
  const grupoPorId = new Map(grupos.map((g) => [g.id, g]));

  return (
    <Secao
      icone={<CalendarRange size={14} />}
      titulo={cronograma.total ? `Cronograma · ${cronograma.total} dias corridos` : 'Cronograma'}
      descricao={`Duração = HH ÷ (pessoas × ${jornadaDiaria} h/dia, ${DIAS_TRABALHO_SEMANA} dias por semana), em dias corridos. Ajuste a duração ou o início quando quiser; apague para voltar ao calculado.`}
    >
      <div className="space-y-3">
        {erro && <Aviso tom="negativo">Não foi possível calcular o HH: {erro}</Aviso>}
        {prazoDias && cronograma.total && cronograma.total > prazoDias && (
          <Aviso tom="atencao">O cronograma soma {cronograma.total} dias e passa do prazo de execução da proposta ({prazoDias} dias).</Aviso>
        )}
        <Abas
          secundaria
          rotulo="Visão do cronograma"
          prefixo="cronograma"
          abas={[{ id: 'tabela', rotulo: 'Tabela' }, { id: 'gantt', rotulo: 'Gantt' }]}
          ativa={visao}
          onTrocar={setVisao}
        />
        <PainelAba prefixo="cronograma" ativa={visao}>
          {visao === 'gantt' ? (
            <Gantt linhas={cronograma.linhas} prazoDias={prazoDias} />
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <Th>Grupo</Th>
                  <Th align="right">HH</Th>
                  <Th align="right">Pessoas</Th>
                  <Th align="right">Duração (dias)</Th>
                  <Th align="right">Início (dia)</Th>
                  <Th align="right">Fim (dia)</Th>
                </tr>
              </thead>
              <tbody>
                {cronograma.linhas.map((l) => {
                  const g = grupoPorId.get(l.grupoId)!;
                  const doGrupo = itens.filter((i) => i.grupoId === l.grupoId);
                  const atividades = doGrupo.filter((i) => ehAtividade(i, porItem));
                  const insumos = doGrupo.length - atividades.length;
                  const semHH = atividades.filter((i) => porItem[i.id] === 0).length;
                  return (
                    <Fragment key={l.grupoId}>
                    <tr>
                      <Td>
                        <span className="font-semibold text-slate-800">{l.nome}</span>
                        {semHH > 0 && (
                          <Typography type="body-xs" color="muted">
                            {semHH} {semHH === 1 ? 'atividade sem' : 'atividades sem'} HH: a duração pode estar curta.
                          </Typography>
                        )}
                        {hhPorItem && atividades.length === 0 && l.duracao === null && (
                          <Typography type="body-xs" color="muted">Sem atividade com HH: informe a duração.</Typography>
                        )}
                      </Td>
                      <Td align="right" mono>{fmtHH(l.hh)}</Td>
                      <Td align="right">
                        <CampoNumero rotulo={`Pessoas em ${l.nome}`} valor={g.equipe} bloqueado={bloqueado} onSalvar={(n) => onCronograma(l.grupoId, { equipe: n })} />
                      </Td>
                      <Td align="right">
                        <CampoNumero
                          rotulo={`Duração de ${l.nome}, em dias`}
                          valor={g.duracaoDias}
                          dica={l.duracaoCalculada ?? undefined}
                          bloqueado={bloqueado}
                          onSalvar={(n) => onCronograma(l.grupoId, { duracaoDias: n })}
                        />
                      </Td>
                      <Td align="right">
                        <CampoNumero
                          rotulo={`Dia de início de ${l.nome}`}
                          valor={g.inicioDia}
                          dica={g.inicioDia ? undefined : l.inicio ?? undefined}
                          bloqueado={bloqueado}
                          onSalvar={(n) => onCronograma(l.grupoId, { inicioDia: n })}
                        />
                      </Td>
                      <Td align="right" mono>{l.fim ?? '—'}</Td>
                    </tr>
                    {atividades.map((i) => (
                      <tr key={i.id}>
                        <Td colSpan={6}>
                          <span className="flex items-center justify-between gap-3 pl-4 text-xs text-slate-500">
                            <span>
                              {i.descricao}
                              {porItem[i.id] === 0 && <Chip tom="atencao" className="ml-2">Sem HH</Chip>}
                            </span>
                            <span className="shrink-0 font-mono">
                              {i.quantidade.toLocaleString('pt-BR')} {i.unidade}
                              {(porItem[i.id] ?? 0) > 0 && ` · ${fmtHH(porItem[i.id])} HH`}
                            </span>
                          </span>
                        </Td>
                      </tr>
                    ))}
                    {insumos > 0 && (
                      <tr>
                        <Td colSpan={6}>
                          <span className="pl-4 text-xs text-slate-500">
                            {insumos} {insumos === 1 ? 'insumo não listado' : 'insumos não listados'} (material ou equipamento)
                          </span>
                        </Td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
            </TableWrap>
          )}
        </PainelAba>
        {soltos.length > 0 && (
          <Typography type="body-xs" color="muted">
            {soltos.length} {soltos.length === 1 ? 'item sem grupo fica' : 'itens sem grupo ficam'} fora do cronograma ({fmtHH(hhSolto)} HH).
          </Typography>
        )}
        {!cronograma.completo && (
          <Typography type="body-xs" color="muted">
            Grupo sem duração: informe as pessoas (com HH) ou a duração. Enquanto faltar, a obra divide o prazo em partes iguais.
          </Typography>
        )}
      </div>
    </Secao>
  );
}

/** Uma barra por grupo, em dias corridos; o traço marca o prazo da proposta. */
function Gantt({ linhas, prazoDias }: { linhas: LinhaCronograma[]; prazoDias?: number }) {
  const ultimoDia = Math.max(0, ...linhas.map((l) => l.fim ?? 0));
  if (!ultimoDia) {
    return <Typography type="body-sm" color="muted">Nenhum grupo tem duração ainda: preencha na sub-aba Tabela.</Typography>;
  }
  // A escala fecha em semanas inteiras; em cronograma longo, rotula uma a cada `passo`.
  const semanas = Math.ceil(Math.max(ultimoDia, prazoDias ?? 0) / 7);
  const escala = semanas * 7;
  const passo = Math.ceil(semanas / 12);
  const marcos = Array.from({ length: Math.ceil(semanas / passo) }, (_, i) => i * passo);
  const colunas = 'grid grid-cols-[minmax(6rem,12rem)_1fr_6rem] items-center gap-3 text-xs';
  const pct = (dias: number) => `${(dias / escala) * 100}%`;

  return (
    <div role="group" aria-label="Linha do tempo do cronograma" className="space-y-2">
      <div className={colunas} aria-hidden="true">
        <span className="text-slate-500">Semana</span>
        <span className="relative h-5">
          {marcos.map((s) => (
            <span key={s} className="absolute inset-y-0 border-l border-slate-200 pl-1 font-mono text-slate-500" style={{ left: pct(s * 7) }}>{s + 1}</span>
          ))}
        </span>
      </div>
      {linhas.map((l) => (
        <div key={l.grupoId} className={colunas}>
          <span className="truncate font-semibold text-slate-800" title={l.nome}>{l.nome}</span>
          <span className="relative h-4 rounded-lg bg-slate-100" aria-hidden="true">
            {marcos.map((s) => (
              <span key={s} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: pct(s * 7) }} />
            ))}
            {l.inicio !== null && l.fim !== null && (
              <span className={`absolute inset-y-0 rounded-lg ${PREENCHIMENTO.acao}`} style={{ left: pct(l.inicio - 1), width: pct(l.fim - l.inicio + 1) }} />
            )}
            {prazoDias && <span className={`absolute -inset-y-1 w-0.5 ${PREENCHIMENTO.atencao}`} style={{ left: pct(prazoDias) }} />}
          </span>
          <span className="text-right font-mono text-slate-500">{l.fim !== null ? `dia ${l.inicio} a ${l.fim}` : 'sem duração'}</span>
        </div>
      ))}
      {prazoDias && (
        <Typography type="body-xs" color="muted">Traço: prazo da proposta, {prazoDias} dias.</Typography>
      )}
    </div>
  );
}

/** Número inteiro gravado ao sair do campo; vazio grava `null` (volta ao calculado). */
function CampoNumero({ rotulo, valor, dica, bloqueado, onSalvar }: {
  rotulo: string;
  valor?: number;
  /** O valor calculado, mostrado como placeholder quando não há valor manual. */
  dica?: number;
  bloqueado: boolean;
  onSalvar: (n: number | null) => Promise<boolean>;
}) {
  const [texto, setTexto] = useState(valor ? String(valor) : '');
  useEffect(() => setTexto(valor ? String(valor) : ''), [valor]);

  const salvar = async () => {
    const n = texto.trim() === '' ? null : Math.round(Number(texto));
    if (n !== null && !(n > 0)) { setTexto(valor ? String(valor) : ''); return; }
    if (n === (valor ?? null)) return;
    if (!(await onSalvar(n))) setTexto(valor ? String(valor) : '');
  };

  return (
    <Input
      aria-label={rotulo}
      inputMode="numeric"
      largura="quantidade"
      mono
      className="text-right"
      disabled={bloqueado}
      placeholder={dica ? String(dica) : '—'}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => void salvar()}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}
