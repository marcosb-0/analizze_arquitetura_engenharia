import { useEffect, useRef } from 'react';
import { CATEGORIAS_OBRA, CategoriaObra, Cliente, EnderecoObra, TIPOS_OBRA, TipoObra } from '../../types';
import { ENDERECO_VAZIO, TIPOS_LOGRADOURO, UFS, comporEndereco, enderecoDoCliente } from '../../lib/enderecoObra';
import { useBuscaCep } from '../../hooks/useBuscaCep';
import { Checkbox, Field, Input, Select, Typography } from '../ui';

export interface DadosObra {
  tipoObra: TipoObra | '';
  categoriaObra: CategoriaObra | '';
  nomeObra: string;
  endereco: EnderecoObra;
  /** Texto cru do campo. */
  areaM2: string;
}

export const OBRA_VAZIA: DadosObra = { tipoObra: '', categoriaObra: '', nomeObra: '', endereco: ENDERECO_VAZIO, areaM2: '' };

/** `null` = área preenchida e inválida. */
export const lerArea = (texto: string): number | null | undefined => {
  if (!texto.trim()) return undefined;
  const n = Number(texto.replace(',', '.'));
  return n > 0 ? n : null;
};

/** Tipo, categoria, nome e local da obra: o que se sabe na abertura da proposta. */
export default function CamposObra({ valor, onChange, cliente, erroNome, erroArea, nomeObrigatorio = false, passo, disabled }: {
  valor: DadosObra;
  onChange: (patch: Partial<DadosObra>) => void;
  cliente?: Cliente;
  erroNome?: string;
  erroArea?: string;
  nomeObrigatorio?: boolean;
  /** Num formulário em passos, mostra só um bloco (o outro fica escondido, não desmontado). Ausente = os dois. */
  passo?: 'obra' | 'endereco';
  disabled: boolean;
}) {
  const e = valor.endereco;
  const mudar = (patch: Partial<EnderecoObra>) => onChange({ endereco: { ...e, ...patch } });

  // O CEP preenche o resto. A resposta chega depois: aplica sobre o endereço atual, não o de quando saiu a busca.
  const atual = useRef(e);
  useEffect(() => { atual.current = e; });
  const busca = useBuscaCep();
  const mudarCep = (cep: string) => {
    mudar({ cep });
    void busca.consultar(cep, (achado) => onChange({ endereco: { ...atual.current, ...achado } }));
  };

  const doCliente = cliente && comporEndereco(enderecoDoCliente(cliente)) ? enderecoDoCliente(cliente) : null;
  // Derivado, não guardado: mexer em qualquer campo já desmarca a caixa.
  const usaDoCliente = !!doCliente && comporEndereco(e) === comporEndereco(doCliente);

  const texto = (rotulo: string, campo: Exclude<keyof EnderecoObra, 'tipo' | 'uf'>, className = '') => (
    <Field label={rotulo} className={className}>
      {(c) => <Input {...c} disabled={disabled} value={e[campo]} onChange={(ev) => mudar({ [campo]: ev.target.value })} />}
    </Field>
  );

  return (
    <>
      <div className={passo === 'endereco' ? 'hidden' : 'space-y-4'}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Tipo de obra" hint={TIPOS_OBRA.find(([t]) => t === valor.tipoObra)?.[1]}>
          {(c) => (
            <Select {...c} disabled={disabled} value={valor.tipoObra} onChange={(ev) => onChange({ tipoObra: ev.target.value as TipoObra | '' })}>
              <option value="">Não definido</option>
              {TIPOS_OBRA.map(([t]) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Categoria da obra">
          {(c) => (
            <Select {...c} disabled={disabled} value={valor.categoriaObra} onChange={(ev) => onChange({ categoriaObra: ev.target.value as CategoriaObra | '' })}>
              <option value="">Não definida</option>
              {CATEGORIAS_OBRA.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
        <Field label="Nome da obra" erro={erroNome} required={nomeObrigatorio}>
          {(c) => <Input {...c} disabled={disabled} value={valor.nomeObra} onChange={(ev) => onChange({ nomeObra: ev.target.value })} />}
        </Field>
        <Field label="Área (m²)" erro={erroArea}>
          {(c) => <Input {...c} inputMode="decimal" largura="quantidade" mono disabled={disabled} value={valor.areaM2} onChange={(ev) => onChange({ areaM2: ev.target.value })} />}
        </Field>
      </div>

      </div>

      <fieldset className={passo === 'obra' ? 'hidden' : 'space-y-3'}>
        <legend className="mb-1.5">
          <Typography type="body-sm" weight="semibold">Endereço da obra</Typography>
        </legend>
        <div>
          <Checkbox
            checked={usaDoCliente}
            disabled={disabled || !doCliente}
            onChange={(marcou) => {
              busca.limpar();
              onChange({ endereco: marcou && doCliente ? doCliente : ENDERECO_VAZIO });
            }}
          >
            Usar o endereço do cliente
          </Checkbox>
          {cliente && !doCliente && (
            <Typography type="body-xs" color="muted" className="mt-1">Este cliente não tem endereço cadastrado.</Typography>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          <Field label="CEP" className="sm:col-span-2" hint={busca.aviso || undefined}>
            {(c) => <Input {...c} inputMode="numeric" disabled={disabled} placeholder="00000-000" value={e.cep} onChange={(ev) => mudarCep(ev.target.value)} />}
          </Field>
          <div className="hidden sm:block sm:col-span-4" />
          <Field label="Logradouro" className="sm:col-span-2">
            {(c) => (
              <Select {...c} disabled={disabled} value={e.tipo} onChange={(ev) => mudar({ tipo: ev.target.value as EnderecoObra['tipo'] })}>
                <option value="">Selecione</option>
                {TIPOS_LOGRADOURO.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            )}
          </Field>
          {texto('Nome do logradouro', 'logradouro', 'sm:col-span-4')}
          {texto('Número', 'numero', 'sm:col-span-2')}
          {texto('Complemento', 'complemento', 'sm:col-span-4')}
          {texto('Bairro', 'bairro', 'sm:col-span-6')}
          {texto('Cidade', 'cidade', 'sm:col-span-4')}
          <Field label="UF" className="sm:col-span-2">
            {(c) => (
              <Select {...c} disabled={disabled} value={e.uf} onChange={(ev) => mudar({ uf: ev.target.value })}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </fieldset>
    </>
  );
}
