import { describe, expect, it, vi } from 'vitest';

const filtros: [string, unknown][] = [];
const cadeia = {
  update: () => cadeia,
  eq: (coluna: string, valor: unknown) => { filtros.push([coluna, valor]); return cadeia; },
  select: () => cadeia,
  // Zero linhas: a situação no banco já não é a que a tela mostrava.
  maybeSingle: async () => ({ data: null, error: null }),
};
vi.mock('../lib/supabaseClient', () => ({ supabase: { from: () => cadeia } }));

import { propostasService } from './propostasService';

describe('propostasService.updateStatus', () => {
  it('não sobrescreve a resposta que chegou enquanto a tela estava aberta', async () => {
    await expect(propostasService.updateStatus('p1', 'Rejeitada', { statusAnterior: 'Enviada' }))
      .rejects.toThrow('Recarregue a página');
    expect(filtros).toContainEqual(['status', 'Enviada']);
  });
});
