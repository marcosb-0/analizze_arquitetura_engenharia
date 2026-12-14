import { useMemo, useState } from 'react';
import { CabecalhoPagina, FileiraPilulas, PaginaAba, Pilula, Typography } from '../../ui';
import Spinner from '../../Spinner';
import { useChamada } from '../../../hooks/useChamada';
import { chavePresenca, comInicialMaiuscula, dataPorExtenso, diaDaSemanaCurto, diasDaSemanaAberta, inicioDaSemana } from '../../../lib/presenca';
import { hojeISO } from '../../../lib/data';
import ListaChamada from './ListaChamada';

/**
 * A chamada do encarregado — a aba Equipe inteira, para o papel `campo`.
 *
 * O "calendário" é a fileira da semana, e não uma grade de mês: a semana
 * corrente é tudo o que ele pode mexer (`fn_presenca_semana_aberta`), e um mês
 * com 25 dias apagados é 25 lugares para tocar e não acontecer nada. A semana
 * fechada vira histórico e só a gestão corrige.
 */
export default function ChamadaCampo() {
  // Lido uma vez: a chamada aberta à meia-noite não deve trocar de dia sozinha
  // na mão de quem está anotando. Reabrir o app traz o dia novo.
  const [hoje] = useState(hojeISO);
  const [dia, setDia] = useState(hoje);
  const dias = useMemo(() => diasDaSemanaAberta(hoje), [hoje]);
  const { pessoas, lancamentos, loading, marcar, desmarcar, marcarVarios } = useChamada(inicioDaSemana(hoje), hoje);

  const faltamPorDia = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of dias) m.set(d, pessoas.filter((p) => !lancamentos.has(chavePresenca(p.id, d))).length);
    return m;
  }, [dias, pessoas, lancamentos]);

  return (
    <PaginaAba largura="leitura">
      <CabecalhoPagina
        titulo="Chamada"
        descricao={<span className="text-base">{comInicialMaiuscula(dataPorExtenso(dia))}{dia === hoje ? ' (hoje)' : ''}</span>}
        descricaoVisivel
      />

      <nav aria-label="Dia da chamada" className="-mt-2">
        <FileiraPilulas rotulo="Dias da semana">
          {dias.map((d) => {
            const faltam = faltamPorDia.get(d) ?? 0;
            return (
              <Pilula
                key={d}
                ativo={d === dia}
                onClick={() => setDia(d)}
                aria-label={`${dataPorExtenso(d)}${loading ? '' : faltam === 0 ? ', completo' : `, faltam ${faltam}`}`}
              >
                {d === hoje ? 'hoje' : diaDaSemanaCurto(d)} {Number(d.slice(8))}
                {!loading && pessoas.length > 0 && (
                  <span aria-hidden="true">{faltam === 0 ? '✓' : `· faltam ${faltam}`}</span>
                )}
              </Pilula>
            );
          })}
        </FileiraPilulas>
        <Typography type="body" color="muted" className="mt-2">Dá para corrigir os dias desta semana. Semanas passadas, só a gestão.</Typography>
      </nav>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500" role="status">
          <Spinner size={28} />
          <Typography type="body" className="mt-2">Carregando a equipe…</Typography>
        </div>
      ) : pessoas.length === 0 ? (
        <Typography type="body" className="py-12 text-center">Nenhum colaborador ativo. Peça à gestão para cadastrar a equipe.</Typography>
      ) : (
        <ListaChamada
          dia={dia}
          hoje={hoje}
          pessoas={pessoas}
          lancamentos={lancamentos}
          onMarcar={marcar}
          onDesmarcar={desmarcar}
          onMarcarVarios={marcarVarios}
        />
      )}
    </PaginaAba>
  );
}
