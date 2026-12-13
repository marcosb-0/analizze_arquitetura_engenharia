import { useCallback, useRef, useState } from 'react';
import { buscarCep } from '../lib/enderecoObra';
import type { EnderecoObra } from '../types';

/**
 * Busca no ViaCEP ao completar 8 dígitos. `aplicar` roda só se o CEP ainda for
 * o mesmo quando a resposta chegar; `limpar` descarta a que estiver a caminho.
 */
export function useBuscaCep() {
  const [aviso, setAviso] = useState('');
  const ultimo = useRef('');

  const limpar = useCallback(() => {
    ultimo.current = '';
    setAviso('');
  }, []);

  const consultar = useCallback(async (cep: string, aplicar: (achado: Partial<EnderecoObra>) => void) => {
    const digitos = cep.replace(/\D/g, '');
    // Só a pontuação mudou: não busca de novo por cima do que foi corrigido à mão.
    if (digitos === ultimo.current) return;
    ultimo.current = digitos;
    setAviso('');
    if (digitos.length !== 8) return;
    setAviso('Buscando…');
    try {
      const achado = await buscarCep(digitos);
      if (ultimo.current !== digitos) return;
      if (achado) aplicar(achado);
      setAviso(achado ? '' : 'CEP não encontrado. Preencha o endereço à mão.');
    } catch {
      if (ultimo.current === digitos) setAviso('Não deu para consultar o CEP. Preencha o endereço à mão.');
    }
  }, []);

  return { aviso, consultar, limpar };
}
