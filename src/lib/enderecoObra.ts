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

/** "Avenida Brasil" → tipo + nome, para quem recebe os dois juntos. */
function separarVia(via: string): Pick<EnderecoObra, 'tipo' | 'logradouro'> {
  const rua = via.trim();
  const achado = PREFIXOS.find(([re]) => re.test(rua));
  return { tipo: achado?.[1] ?? '', logradouro: achado ? rua.replace(achado[0], '') : rua };
}

/**
 * Consulta o ViaCEP (gratuito, sem chave). Devolve só o que veio preenchido,
 * porque CEP único de cidade pequena não traz rua nem bairro; `null` = CEP inexistente.
 */
export async function buscarCep(cep: string): Promise<Partial<EnderecoObra> | null> {
  const resposta = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`, { signal: AbortSignal.timeout(8000) });
  if (!resposta.ok) throw new Error(`ViaCEP respondeu ${resposta.status}`);
  const d = await resposta.json() as { erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
  if (d.erro) return null;
  return {
    ...(d.logradouro && separarVia(d.logradouro)),
    ...(d.bairro && { bairro: d.bairro }),
    ...(d.localidade && { cidade: d.localidade }),
    ...(d.uf && { uf: d.uf }),
  };
}

/** O cadastro do cliente não separa o tipo nem guarda a UF. */
export function enderecoDoCliente(c: Cliente): EnderecoObra {
  const comUf = (c.cidade ?? '').match(/^(.*?)\s*[-/]\s*([A-Za-z]{2})$/);
  const uf = comUf?.[2].toUpperCase() ?? '';
  return {
    ...ENDERECO_VAZIO,
    ...separarVia(c.logradouro ?? ''),
    numero: c.numero ?? '', bairro: c.bairro ?? '', cidade: comUf && (UFS as readonly string[]).includes(uf) ? comUf[1] : c.cidade ?? '',
    uf: (UFS as readonly string[]).includes(uf) ? uf : '',
    cep: c.cep ?? '',
  };
}
