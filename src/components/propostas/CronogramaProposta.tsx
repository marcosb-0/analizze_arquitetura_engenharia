import { Fragment, useEffect, useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { GrupoProposta, ItemProposta } from '../../types';
import { HHGrupoProposta, itensPropostaService } from '../../services/itensPropostaService';
import { DIAS_TRABALHO_SEMANA, montarCronograma } from '../../lib/cronogramaProposta';
import { mensagemDeErro } from '../../lib/erros';
import { AcoesGruposProposta } from '../PropostaItens';
import { Aviso, Input, Secao, TableWrap, Td, Th, Typography } from '../ui';

interface Props {
  propostaId: string;
  grupos: GrupoProposta[];
  /** Muda quando o orçamento muda: o HH é relido. */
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
export default function CronogramaProposta({ propostaId, grupos, itens, jornadaDiaria, prazoDias, bloqueado, onCronograma }: Props) {
  const [hh, setHH] = useState<HHGrupoProposta[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    itensPropostaService
      .hhPorGrupo(propostaId)
      .then((r) => { if (vivo) { setHH(r); setErro(null); } })
      .catch((e) => { if (vivo) setErro(mensagemDeErro(e)); });
    return () => { vivo = false; };
  }, [propostaId, itens]);

  const hhPorGrupo = useMemo(() => Object.fromEntries(hh.filter((h) => h.grupoId).map((h) => [h.grupoId!, h.hh])), [hh]);
  const semHH = useMemo(() => Object.fromEntries(hh.filter((h) => h.grupoId).map((h) => [h.grupoId!, h.itensSemHH])), [hh]);
  const cronograma = useMemo(() => montarCronograma(grupos, hhPorGrupo, jornadaDiaria), [grupos, hhPorGrupo, jornadaDiaria]);
  const semGrupo = hh.find((h) => !h.grupoId);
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
              return (
                <Fragment key={l.grupoId}>
                <tr>
                  <Td>
                    <span className="font-semibold text-slate-800">{l.nome}</span>
                    {(semHH[l.grupoId] ?? 0) > 0 && (
                      <Typography type="body-xs" color="muted">
                        {semHH[l.grupoId]} {semHH[l.grupoId] === 1 ? 'item sem' : 'itens sem'} HH: a duração pode estar curta.
                      </Typography>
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
                {/* As atividades do grupo: os itens do orçamento. */}
                {itens.filter((i) => i.grupoId === l.grupoId).map((i) => (
                  <tr key={i.id}>
                    <Td colSpan={6}>
                      <span className="flex justify-between gap-3 pl-4 text-xs text-slate-500">
                        <span>{i.descricao}</span>
                        <span className="shrink-0 font-mono">{i.quantidade.toLocaleString('pt-BR')} {i.unidade}</span>
                      </span>
                    </Td>
                  </tr>
                ))}
                </Fragment>
              );
            })}
          </tbody>
        </TableWrap>
        {semGrupo && semGrupo.itens > 0 && (
          <Typography type="body-xs" color="muted">
            {semGrupo.itens} {semGrupo.itens === 1 ? 'item sem grupo fica' : 'itens sem grupo ficam'} fora do cronograma ({fmtHH(semGrupo.hh)} HH).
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
