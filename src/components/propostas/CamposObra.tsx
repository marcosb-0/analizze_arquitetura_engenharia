import { useEffect, useRef, useState } from 'react';
import { CATEGORIAS_OBRA, CategoriaObra, Cliente, EnderecoObra, TIPOS_OBRA, TipoObra } from '../../types';
import { ENDERECO_VAZIO, TIPOS_LOGRADOURO, UFS, buscarCep, enderecoDoCliente } from '../../lib/enderecoObra';
import { Button, Field, Input, Select, Typography } from '../ui';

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
export default function CamposObra({ valor, onChange, cliente, erroNome, erroArea, nomeObrigatorio = false, disabled }: {
  valor: DadosObra;
  onChange: (patch: Partial<DadosObra>) => void;
  cliente?: Cliente;
  erroNome?: string;
  erroArea?: string;
  nomeObrigatorio?: boolean;
  disabled: boolean;
}) {
  const e = valor.endereco;
  const mudar = (patch: Partial<EnderecoObra>) => onChange({ endereco: { ...e, ...patch } });

  // O CEP preenche o resto. A resposta chega depois: aplica sobre o endereço atual, não o de quando saiu a busca.
  const atual = useRef(e);
  useEffect(() => { atual.current = e; });
  const [avisoCep, setAvisoCep] = useState('');
  const mudarCep = async (cep: string) => {
    mudar({ cep });
    setAvisoCep('');
    const digitos = cep.replace(/\D/g, '');
    if (digitos.length !== 8) return;
    const aindaEste = () => atual.current.cep.replace(/\D/g, '') === digitos;
    setAvisoCep('Buscando…');
    try {
      const achado = await buscarCep(digitos);
      if (!aindaEste()) return;
      if (achado) onChange({ endereco: { ...atual.current, ...achado } });
      setAvisoCep(achado ? '' : 'CEP não encontrado. Preencha o endereço abaixo.');
    } catch {
      if (aindaEste()) setAvisoCep('Não deu para consultar o CEP. Preencha o endereço abaixo.');
    }
  };

  const texto = (rotulo: string, campo: Exclude<keyof EnderecoObra, 'tipo' | 'uf'>, className = '') => (
    <Field label={rotulo} className={className}>
      {(c) => <Input {...c} disabled={disabled} value={e[campo]} onChange={(ev) => mudar({ [campo]: ev.target.value })} />}
    </Field>
  );

  return (
    <>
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

      <fieldset className="space-y-3">
        <legend className="flex w-full items-center justify-between gap-2 mb-1.5">
          <Typography type="body-sm" weight="semibold">Endereço da obra</Typography>
          {cliente?.logradouro && (
            <Button variante="fantasma" tamanho="sm" disabled={disabled} onClick={() => onChange({ endereco: enderecoDoCliente(cliente) })}>
              Usar o do cliente
            </Button>
          )}
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          <Field label="CEP" className="sm:col-span-2" hint={avisoCep || undefined}>
            {(c) => <Input {...c} inputMode="numeric" disabled={disabled} placeholder="00000-000" value={e.cep} onChange={(ev) => void mudarCep(ev.target.value)} />}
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
