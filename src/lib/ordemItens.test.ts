import { describe, expect, it } from 'vitest';
import { moverItem } from './ordemItens';
import type { ItemProposta } from '../types';

const itens = [['a', 'g1'], ['b', 'g1'], ['c', undefined]].map(([id, grupoId], ordem) => ({ id, grupoId, ordem }) as ItemProposta);
const ver = (l: ItemProposta[]) => l.map((i) => `${i.id}:${i.grupoId ?? '-'}:${i.ordem}`);

describe('moverItem', () => {
  it('reordena dentro do grupo', () => {
    expect(ver(moverItem(itens, 'b', 'g1', 'a').lista)).toEqual(['b:g1:0', 'a:g1:1', 'c:-:2']);
  });
  it('leva para o fim de outro grupo e grava só o que mudou', () => {
    const r = moverItem(itens, 'c', 'g1', null);
    expect(ver(r.lista)).toEqual(['a:g1:0', 'b:g1:1', 'c:g1:2']);
    expect(r.mudancas.map((i) => i.id)).toEqual(['c']);
  });
  it('soltar onde já está não grava nada', () => {
    expect(moverItem(itens, 'a', 'g1', 'b').mudancas).toEqual([]);
    expect(moverItem(itens, 'a', 'g1', 'a').mudancas).toEqual([]);
  });
});
