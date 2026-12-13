import type { Cliente, EnderecoObra } from '../types';

export const TIPOS_LOGRADOURO = ['Rua', 'Avenida', 'Travessa', 'Alameda', 'Praça', 'Largo', 'Estrada', 'Rodovia', 'Viela', 'Outro'] as const;
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

export const ENDERECO_VAZIO: EnderecoObra = { tipo: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '' };

/** O texto único que o documento e a obra usam. Partes vazias somem. */
export function comporEndereco(e: EnderecoObra): string {
  const via = [e.tipo === 'Outro' ? '' : e.tipo, e.logradouro.trim()].filter(Boolean).join(' ');
  // Só o tipo, sem o nome da via, não é endereço.
  const rua = [e.logradouro.trim() ? via : '', e.numero.trim(), e.complemento.trim()].filter(Boolean).join(', ');
  const cidade = [e.cidade.trim(), e.uf].filter(Boolean).join('/');
  const local = [[rua, e.bairro.trim()].filter(Boolean).join(' - '), cidade].filter(Boolean).join(', ');
  return [local, e.cep.trim() && `CEP ${e.cep.trim()}`].filter(Boolean).join(' - ');
}

const PREFIXOS: [RegExp, EnderecoObra['tipo']][] = [
  [/^(rua\b|r\.)\s*/i, 'Rua'], [/^(avenida\b|av\b\.?)\s*/i, 'Avenida'], [/^(travessa\b|tv\.)\s*/i, 'Travessa'],
  [/^alameda\b\s*/i, 'Alameda'], [/^(praça\b|praca\b)\s*/i, 'Praça'], [/^largo\b\s*/i, 'Largo'],
  [/^estrada\b\s*/i, 'Estrada'], [/^(rodovia\b|rod\.)\s*/i, 'Rodovia'], [/^viela\b\s*/i, 'Viela'],
];

/** O cadastro do cliente não separa o tipo nem guarda a UF. */
export function enderecoDoCliente(c: Cliente): EnderecoObra {
  const rua = (c.logradouro ?? '').trim();
  const achado = PREFIXOS.find(([re]) => re.test(rua));
  return {
    ...ENDERECO_VAZIO,
    tipo: achado?.[1] ?? '',
    logradouro: achado ? rua.replace(achado[0], '') : rua,
    numero: c.numero ?? '', bairro: c.bairro ?? '', cidade: c.cidade ?? '', cep: c.cep ?? '',
  };
}
