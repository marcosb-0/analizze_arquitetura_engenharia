import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, Clock, FileText, Upload, Users, Wallet } from 'lucide-react';
import { holeritesService, type Holerite } from '../../services/holeritesService';
import { mensagemDeErro } from '../../lib/erros';
import { CentroCusto, ContaFinanceira, EmpresaConfig, Funcionario, LancamentoFinanceiro, RubricaEncargo } from '../../types';
import SeletorCentroCusto from './SeletorCentroCusto';
import { useFeedback } from '../FeedbackContext';
import { custoColaborador, parametrosDaEmpresa } from '../../lib/custoHora';
import { formatBRL } from '../../lib/preco';
import { formatarDataBR, hojeISO } from '../../lib/data';
import { Button, Card, Chip, Select, Td, Th, Titulo, Typography } from '../ui';

const MESES_PT_COMPLETO = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

// competencia is the canonical YYYY-MM value; this only formats it for display.
function competenciaToLabel(competencia: string): string {
  const [year, month] = competencia.split('-');
  const monthName = MESES_PT_COMPLETO[parseInt(month, 10) - 1] || month;
  return `${monthName}/${year}`;
}

// Generates a rolling window of competencia options around the current date,
// instead of a fixed list that stops working once the calendar moves past it.
function generatePayrollMonthOptions(): { value: string; label: string }[] {
  const now = new Date();
  const options: { value: string; label: string }[] = [];
  for (let offset = -3; offset <= 2; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    options.push({ value, label: competenciaToLabel(value) });
  }
  return options;
}

interface FolhaSalariosProps {
  funcionarios: Funcionario[];
  /** Encargos e jornada padrão, para o custo total além dos salários. */
  empresa: EmpresaConfig | null;
  /** Tabela de encargos: no modo 'Rubricas' o custo sai dela, não de `empresa`. */
  rubricas: RubricaEncargo[];
  lancamentos: LancamentoFinanceiro[];
  contasAtivas: ContaFinanceira[];
  /** A árvore de centros: a folha cai na LOTAÇÃO de cada colaborador. */
  centrosCusto: CentroCusto[];
  onAddLancamento: (lan: LancamentoFinanceiro) => Promise<boolean>;
}

export default function FolhaSalarios({
  funcionarios,
  empresa,
  rubricas,
  lancamentos,
  contasAtivas,
  centrosCusto,
  onAddLancamento,
}: FolhaSalariosProps) {
  const { toast } = useFeedback();
  const [holerites, setHolerites] = useState<Map<string, Holerite>>(new Map());

  const payrollMonthOptions = useMemo(() => generatePayrollMonthOptions(), []);
  const [payrollMonth, setPayrollMonth] = useState(() => hojeISO().slice(0, 7));
  /**
   * `''` significa "o usuário ainda não escolheu", e não "nenhuma conta".
   * Inicializar o estado com `contas[0]?.id` não funcionava: `contas` chega
   * assíncrono, no primeiro render é `[]`, então o estado nascia vazio e nunca
   * se corrigia — o campo ficava em branco enquanto o pagamento saía pela
   * primeira conta da lista. Derivar a cada render se ajusta sozinho.
   */
  const [payrollAccount, setPayrollAccount] = useState('');
  const payrollAccountId = payrollAccount || contasAtivas[0]?.id || '';

  // Holerites da competência escolhida (PDF da contabilidade, §7.12).
  const carregarHolerites = useCallback(async () => {
    try { setHolerites(new Map((await holeritesService.daCompetencia(payrollMonth)).map((h) => [h.funcionarioId, h]))); }
    catch (e) { toast.error(mensagemDeErro(e)); }
  }, [payrollMonth, toast]);
  useEffect(() => { void carregarHolerites(); }, [carregarHolerites]);
  const anexarHolerite = async (funcionarioId: string, file: File) => {
    try {
      await holeritesService.anexar(funcionarioId, payrollMonth, file, holerites.get(funcionarioId));
      await carregarHolerites();
      toast.success('Holerite anexado.');
    } catch (e) { toast.error(mensagemDeErro(e)); }
  };
  const abrirHolerite = async (h: Holerite) => {
    try { window.open(await holeritesService.url(h), '_blank', 'noopener'); }
    catch (e) { toast.error(mensagemDeErro(e)); }
  };

  /**
   * Centro da rodada: o destino de quem NÃO tem lotação na ficha.
   *
   * A lotação (`funcionario.centroCustoId`) é o caminho normal e vem do mestre
   * de pessoal, como no SAP. Este seletor existe porque a folha não pode ficar
   * travada esperando alguém preencher 30 fichas — mas ele nunca sobrepõe a
   * lotação de quem já tem uma.
   */
  const [centroDaRodada, setCentroDaRodada] = useState('');

  const ativos = useMemo(() => funcionarios.filter(f => f.status === 'Ativo'), [funcionarios]);

  const pagarSalario = async (emp: Funcionario) => {
    const contaPadrao = contasAtivas[0];
    if (!contaPadrao) {
      toast.error('Nenhuma conta financeira cadastrada para realizar o pagamento.');
      return;
    }

    if (!emp.salarioBase) {
      toast.error(
        `${emp.nome} não tem salário base cadastrado.`,
        'Cadastre o salário na ficha do colaborador (módulo Equipe) antes de liberar o pagamento.'
      );
      return;
    }

    const monthLabel = competenciaToLabel(payrollMonth);

    // Check if already paid this employee in current competencia — matches
    // the structured field, not the free-text description.
    const jaPago = lancamentos.some(
      l => l.funcionarioId === emp.id &&
      l.categoria === 'Salários' &&
      l.competencia === payrollMonth
    );

    if (jaPago) {
      toast.error(`O salário de ${emp.nome} referente a ${monthLabel} já foi registrado.`);
      return;
    }

    // A lotação manda; o centro da rodada é só a rede de segurança de quem não
    // tem uma. Sem nenhum dos dois o banco recusaria o lançamento (a coluna é
    // NOT NULL) — barrar aqui diz QUAL ficha resolver, que o erro do banco não diz.
    const centro = emp.centroCustoId || centroDaRodada;
    if (!centro) {
      toast.error(
        `${emp.nome} não tem centro de custo.`,
        'Defina a lotação na ficha do colaborador (módulo Equipe) ou escolha um centro para esta rodada.'
      );
      return;
    }

    const hoje = hojeISO();
    const novo: LancamentoFinanceiro = {
      id: crypto.randomUUID(),
      tipo: 'Despesa',
      descricao: `Salário de ${emp.nome} - Ref. ${monthLabel}`,
      valor: emp.salarioBase,
      data: hoje,
      dataVencimento: hoje,
      categoria: 'Salários',
      pago: true,
      contaId: payrollAccountId || contaPadrao.id,
      centroCustoId: centro,
      funcionarioId: emp.id,
      competencia: payrollMonth
    };

    if (!(await onAddLancamento(novo))) return;
    toast.success(`Pagamento de ${formatBRL(emp.salarioBase)} registrado para ${emp.nome}.`);
  };

  const semSalario = ativos.filter(f => !f.salarioBase).length;
  /** Quem cai no centro da rodada por não ter lotação na ficha. */
  const semLotacao = ativos.filter(f => !f.centroCustoId).length;
  const totalFolha = ativos.reduce((sum, f) => sum + (f.salarioBase || 0), 0);

  /**
   * O que a folha custa de verdade: salários + encargos + benefícios. Fica ao
   * lado do total de salários, e não no lugar dele, porque os dois respondem
   * perguntas diferentes — um é o que sai por transferência este mês, o outro é
   * o que a empresa gasta com pessoal. `pagarSalario` continua lançando o
   * salário base: VT, VR e encargos não saem nessa mesma transferência.
   *
   * `custoIncompleto` conta quem tem salário mas nenhum encargo definido, nem
   * na ficha nem na empresa. Esses ficam de fora do total, e dizer isso importa:
   * um custo total silenciosamente menor que o real é pior que nenhum.
   */
  const parametros = useMemo(() => parametrosDaEmpresa(empresa, rubricas), [empresa, rubricas]);
  const { custoTotal, custoIncompleto } = useMemo(() => {
    let custoTotal = 0;
    let custoIncompleto = 0;
    for (const f of ativos) {
      const custo = custoColaborador(f, parametros);
      if (custo) custoTotal += custo.custoMensal;
      else if (f.salarioBase) custoIncompleto += 1;
    }
    return { custoTotal, custoIncompleto };
  }, [ativos, parametros]);

  return (
    <div className="space-y-6">

      {/* Controls & Configuration Card */}
      <Card className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-center">

        <div className="space-y-1 text-left">
          <label className="text-xs font-semibold text-slate-500 block">Mês de Referência da Folha</label>
          <Select
            value={payrollMonth}
            onChange={(e) => setPayrollMonth(e.target.value)} fundo="suave" className="font-semibold"
          >
            {payrollMonthOptions.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </Select>
        </div>

        <div className="space-y-1 text-left">
          <label className="text-xs font-semibold text-slate-500 block">Conta Bancária de Saída</label>
          <Select
            value={payrollAccountId}
            onChange={(e) => setPayrollAccount(e.target.value)} fundo="suave" className="font-semibold"
          >
            {contasAtivas.map(acc => (
              <option key={acc.id} value={acc.id}>{acc.nome} (Saldo: {formatBRL(acc.saldoAtual)})</option>
            ))}
          </Select>
        </div>

        {/*
          Só aparece quando alguém está sem lotação. A lotação da ficha é o
          caminho normal — um seletor permanente aqui convidaria a mandar a
          folha inteira para um centro só, todo mês, que é justamente o hábito
          que o centro de custo veio desfazer.
        */}
        {semLotacao > 0 && (
          <div className="space-y-1 text-left">
            <label
              htmlFor="centro-da-rodada"
              className="text-xs font-semibold text-slate-500 block"
            >
              Centro de Custo de {semLotacao} sem lotação
            </label>
            <SeletorCentroCusto
              id="centro-da-rodada"
              centros={centrosCusto}
              valor={centroDaRodada}
              rotuloVazio="Escolha o centro desta rodada"
              onChange={setCentroDaRodada}
              className="font-semibold"
            />
          </div>
        )}

        <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 flex items-center justify-between text-left text-sm self-end">
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Custo da Folha Mensal</span>
            <Titulo papel="cartao" como="p" className="text-blue-700 font-mono">
              {formatBRL(totalFolha)}
            </Titulo>
            {semSalario > 0 && (
              <Typography type="body-xs" weight="semibold" className="text-amber-700 mt-0.5">
                {semSalario} colaborador(es) sem salário cadastrado — fora do total
              </Typography>
            )}
          </div>
          <Users size={20} className="text-blue-500/60" />
        </div>

        <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-100 flex items-center justify-between text-left text-sm self-end">
          <div>
            <span className="text-xs text-slate-500 font-semibold block">Custo Total da Folha</span>
            <Titulo papel="cartao" como="p" className="text-emerald-700 font-mono">
              {formatBRL(custoTotal)}
            </Titulo>
            <Typography type="body-xs" weight="semibold" color="muted" className="mt-0.5">
              Com encargos e benefícios
            </Typography>
            {custoIncompleto > 0 && (
              <Typography type="body-xs" weight="semibold" className="text-amber-700 mt-0.5">
                {custoIncompleto} sem encargos definidos — fora do total
              </Typography>
            )}
          </div>
          <Wallet size={20} className="text-emerald-500/60" />
        </div>
      </Card>

      {/* Employee list with Payroll payment status */}
      <Card semPadding className="overflow-hidden">
        <div className="p-4 border-b border-slate-200 text-left">
          <Titulo papel="item" como="h3">Quadro de Colaboradores e Liberação de Salários</Titulo>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                <Th>Colaborador</Th>
                <Th>Cargo / Função</Th>
                <Th align="right">Salário Base</Th>
                {/* O que a pessoa custa de fato. Fica ao lado do salário porque
                    é a diferença entre os dois que explica o KPI do topo. */}
                <Th align="right">Custo Total / Hora</Th>
                <Th align="center">Situação de Pagamento ({competenciaToLabel(payrollMonth)})</Th>
                <Th align="center">Holerite</Th>
                <Th align="right" className="w-40">Ação</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800 text-sm">
              {ativos.map(emp => {
                const salary = emp.salarioBase;
                const custo = custoColaborador(emp, parametros);

                // Check if already paid for the selected competencia (structured field)
                const matchingTrans = lancamentos.find(
                  l => l.funcionarioId === emp.id &&
                  l.categoria === 'Salários' &&
                  l.competencia === payrollMonth
                );
                const isPaid = !!matchingTrans;

                return (
                  <tr key={emp.id} className="hover:bg-slate-50 transition">
                    <Td>
                      <div className="font-semibold text-slate-800">{emp.nome}</div>
                      <div className="text-xs text-slate-500 font-semibold">{emp.email}</div>
                    </Td>
                    <Td className="font-semibold text-slate-500">
                      {emp.cargo}
                    </Td>
                    <Td align="right" className="font-mono font-semibold">
                      {salary ? (
                        <>{formatBRL(salary)}</>
                      ) : (
                        <Chip tom="atencao" className="font-sans px-2 py-0.5">Não cadastrado</Chip>
                      )}
                    </Td>
                    <Td align="right" className="font-mono">
                      {custo ? (
                        <>
                          <span className="font-semibold text-slate-800">{formatBRL(custo.custoMensal)}</span>
                          <span className="block text-xs text-emerald-700 font-semibold">
                            {formatBRL(custo.custoHora)}/h
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-slate-500 font-sans font-semibold">—</span>
                      )}
                    </Td>
                    <Td align="center" className="whitespace-nowrap">
                      {isPaid ? (
                        <Chip tom="positivo" className="px-3 py-0.5">
                          <CheckCircle size={12} /> Pago (ref. {formatarDataBR(matchingTrans.data)})
                        </Chip>
                      ) : (
                        <Chip tom="atencao" className="px-3 py-0.5">
                          <Clock size={12} /> Pendente de liberação
                        </Chip>
                      )}
                    </Td>
                    <Td align="center">
                      <CelulaHolerite holerite={holerites.get(emp.id)} nome={emp.nome}
                        onAbrir={abrirHolerite} onAnexar={(f) => void anexarHolerite(emp.id, f)} />
                    </Td>
                    <Td align="right">
                      {/* Era verde sólido no ativo e `text-slate-400` no
                          desabilitado — o tom que o guarda de contraste barra.
                          Pago vira SELO (o estado), e o que sobra como botão é
                          só a ação que ainda existe. */}
                      {isPaid ? (
                        <Chip tom="positivo">Salário pago</Chip>
                      ) : (
                        <Button
                          tamanho="sm"
                          disabled={!salary}
                          onClick={() => pagarSalario(emp)}
                          aria-label={!salary ? 'Cadastre o salário base na ficha do colaborador (módulo Equipe)' : undefined}
                          title={!salary ? 'Cadastre o salário base na ficha do colaborador (módulo Equipe)' : undefined}
                        >
                          {!salary ? 'Sem salário base' : 'Pagar salário'}
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Ver ou anexar/trocar o PDF do holerite da competência. */
function CelulaHolerite({ holerite, nome, onAbrir, onAnexar }: {
  holerite?: Holerite; nome: string; onAbrir: (h: Holerite) => void; onAnexar: (f: File) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <div className="inline-flex items-center gap-1">
      {holerite && (
        <Button tamanho="sm" variante="secundario" onClick={() => onAbrir(holerite)}><FileText size={12} /> Ver</Button>
      )}
      <Button tamanho="sm" variante="fantasma" onClick={() => entrada.current?.click()}
        aria-label={`${holerite ? 'Trocar' : 'Anexar'} o holerite de ${nome}`}>
        <Upload size={12} /> {holerite ? 'Trocar' : 'Anexar'}
      </Button>
      <input ref={entrada} type="file" accept="application/pdf" className="sr-only" tabIndex={-1} aria-hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onAnexar(f); }} />
    </div>
  );
}
