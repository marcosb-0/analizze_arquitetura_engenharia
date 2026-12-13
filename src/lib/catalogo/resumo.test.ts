import { describe, expect, it } from 'vitest';
import { lerResumo } from './resumo';

describe('lerResumo', () => {
  it('transforma os objetos do banco em mapas, com a chave vazia = sem grupo', () => {
    const r = lerResumo({
      ativos: 3, insumos: 2, composicoes: 1, inativos: 0, firmes: 1, soReferencia: 0, antigos: 0, emUso: 1,
      porNivel: [1, 0, 2, 0], porCategoria: { Material: 3 }, porGrupo: { '': 1, g1: 2 },
    });
    expect(r.porCategoria.get('Material')).toBe(3);
    expect(r.porGrupo.get(null)).toBe(1);
    expect(r.porGrupo.get('g1')).toBe(2);
  });
});
