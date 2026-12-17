import { useMemo, useState } from 'react';
import type { AlocacaoObra, Funcionario, Projeto } from '../../../types';
import { sobrealocacao } from '../../../lib/alocacao';
import { formatarDataBR, hojeISO } from '../../../lib/data';
import { Aviso, Button, Checkbox, Field, Input, Modal, ModalForm, Select, Typography } from '../../ui';

interface Props {
  /** Quem pode receber alocação (ativos). */
  pessoas: Funcionario[];
  projetos: Projeto[];
  /** Todas as alocações: a conta de sobrealocação olha as outras linhas da pessoa. */
  alocacoes: AlocacaoObra[];
  /** Edição de uma linha; ausente = nova. */
  editando?: AlocacaoObra;
  /** Pré-preenche (e trava) a pessoa ou a obra quando o formulário abre da ficha ou do console. */
  funcionarioId?: string;
  projetoId?: string;
  onSalvar: (a: AlocacaoObra | Omit<AlocacaoObra, 'id'>) => Promise<boolean>;
  onFechar: () => void;
}

/**
 * Nova alocação / edição. Sobrealocação NÃO é barrada (há casos excepcionais): o formulário mostra
 * a soma e quem conflita e só salva depois de o usuário marcar a confirmação.
 */
export default function FormularioAlocacao({ pessoas, projetos, alocacoes, editando, funcionarioId, projetoId, onSalvar, onFechar }: Props) {
  const [pessoa, setPessoa] = useState(editando?.funcionarioId ?? funcionarioId ?? '');
  const [obra, setObra] = useState(editando?.projetoId ?? projetoId ?? '');
  const [funcao, setFuncao] = useState(editando?.funcaoNaObra ?? '');
  const [percentual, setPercentual] = useState(editando ? String(editando.percentual) : '100');
  const [inicio, setInicio] = useState(editando?.dataInicio ?? hojeISO());
  const [fim, setFim] = useState(editando?.dataFim ?? '');
  const [observacao, setObservacao] = useState(editando?.observacao ?? '');
  const [confirmaExcesso, setConfirmaExcesso] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const pct = Number(percentual.replace(',', '.'));
  const erros = {
    pessoa: !pessoa ? 'Escolha o profissional.' : undefined,
    obra: !obra ? 'Escolha a obra.' : undefined,
    percentual: !(pct > 0 && pct <= 100) ? 'Informe um percentual entre 1 e 100.' : undefined,
    inicio: !inicio ? 'Informe a data de início.' : undefined,
    fim: fim && inicio && fim < inicio ? 'O término não pode ser antes do início.' : undefined,
  };
  const invalido = Object.values(erros).some(Boolean);

  const carga = useMemo(
    () => (pessoa && inicio && pct > 0 ? sobrealocacao(alocacoes, pessoa, inicio, fim || undefined, pct, editando?.id) : null),
    [alocacoes, pessoa, inicio, fim, pct, editando?.id],
  );
  const excede = !!carga?.excede;
  const nomeObra = (id: string) => projetos.find((p) => p.id === id)?.nome ?? 'obra removida';

  const salvar = async () => {
    setTentou(true);
    if (invalido || (excede && !confirmaExcesso)) return;
    setSalvando(true);
    const base = {
      funcionarioId: pessoa, projetoId: obra, funcaoNaObra: funcao.trim(), percentual: pct,
      dataInicio: inicio, dataFim: fim || undefined, observacao: observacao.trim() || undefined,
    };
    const ok = await onSalvar(editando ? { ...editando, ...base } : { ...base, situacao: 'Ativa' });
    setSalvando(false);
    if (ok) onFechar();
  };

  // Ao trocar de pessoa, sugere o cargo como função: é o que quase sempre vale.
  const aoEscolherPessoa = (id: string) => {
    setPessoa(id); setConfirmaExcesso(false);
    if (!funcao.trim()) setFuncao(pessoas.find((p) => p.id === id)?.cargo ?? '');
  };
  const mostra = (k: keyof typeof erros) => (tentou ? erros[k] : undefined);

  return (
    <Modal open onClose={onFechar} title={editando ? 'Editar alocação' : 'Nova alocação'} size="md" bloqueado={salvando}>
      <ModalForm
        onSubmit={(e) => { e.preventDefault(); void salvar(); }}
        className="space-y-4"
        footer={(
          <>
            <Button variante="fantasma" disabled={salvando} onClick={onFechar}>Cancelar</Button>
            <Button type="submit" carregando={salvando} disabled={excede && !confirmaExcesso}>{editando ? 'Salvar' : 'Alocar'}</Button>
          </>
        )}
      >
        <Field label="Profissional" erro={mostra('pessoa')} required>
          {(p) => (
            <Select {...p} disabled={salvando || !!editando || !!funcionarioId} value={pessoa} onChange={(e) => aoEscolherPessoa(e.target.value)}>
              <option value="">Selecione…</option>
              {pessoas.map((x) => <option key={x.id} value={x.id}>{x.nome} · {x.cargo}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Obra" erro={mostra('obra')} required>
          {(p) => (
            <Select {...p} disabled={salvando || !!projetoId} value={obra} onChange={(e) => setObra(e.target.value)}>
              <option value="">Selecione…</option>
              {projetos.map((x) => <option key={x.id} value={x.id}>{x.codigo ? `${x.codigo} · ` : ''}{x.nome}</option>)}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Função na obra">{(p) => <Input {...p} disabled={salvando} value={funcao} placeholder="Ex.: Eletricista" onChange={(e) => setFuncao(e.target.value)} />}</Field>
          <Field label="Dedicação (%)" erro={mostra('percentual')} required hint="100 = dedicação integral.">
            {(p) => <Input {...p} disabled={salvando} inputMode="decimal" value={percentual} onChange={(e) => { setPercentual(e.target.value); setConfirmaExcesso(false); }} />}
          </Field>
          <Field label="Início" erro={mostra('inicio')} required>{(p) => <Input {...p} type="date" disabled={salvando} value={inicio} onChange={(e) => { setInicio(e.target.value); setConfirmaExcesso(false); }} />}</Field>
          <Field label="Término" erro={mostra('fim')} hint="Em branco: sem data prevista.">{(p) => <Input {...p} type="date" disabled={salvando} value={fim} onChange={(e) => { setFim(e.target.value); setConfirmaExcesso(false); }} />}</Field>
        </div>
        <Field label="Observação">{(p) => <Input {...p} disabled={salvando} value={observacao} onChange={(e) => setObservacao(e.target.value)} />}</Field>

        {carga && carga.conflitos.length > 0 && (
          <Aviso tom={excede ? 'negativo' : 'informativo'}>
            <Typography type="body-sm" weight="semibold">
              {excede ? `Sobrealocação: ${carga.total}% simultâneos no período.` : `Total simultâneo no período: ${carga.total}%.`}
            </Typography>
            <ul className="mt-1 text-sm">
              {carga.conflitos.map((c) => (
                <li key={c.id}>
                  {nomeObra(c.projetoId)} · {c.percentual}% · {formatarDataBR(c.dataInicio)}{c.dataFim ? ` a ${formatarDataBR(c.dataFim)}` : ' em diante'}
                </li>
              ))}
            </ul>
          </Aviso>
        )}
        {excede && (
          <Checkbox checked={confirmaExcesso} onChange={setConfirmaExcesso} className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            Entendo que a pessoa ficará acima de 100% e quero alocar mesmo assim
          </Checkbox>
        )}
      </ModalForm>
    </Modal>
  );
}
