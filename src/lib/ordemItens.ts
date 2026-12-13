import type { ItemProposta } from '../types';

/**
 * Põe o item no grupo, antes de `antesDeId` (ou no fim do grupo, se `null`), e
 * renumera. Devolve a lista nova e só as linhas que mudaram, para gravar.
 */
export function moverItem(itens: ItemProposta[], id: string, grupoId: string | undefined, antesDeId: string | null) {
  const alvo = itens.find((i) => i.id === id);
  if (!alvo || antesDeId === id) return { lista: itens, mudancas: [] as ItemProposta[] };
  const resto = itens.filter((i) => i.id !== id);
  let posicao = antesDeId ? resto.findIndex((i) => i.id === antesDeId) : -1;
  if (posicao < 0) {
    const ultimo = resto.map((i) => i.grupoId).lastIndexOf(grupoId);
    posicao = ultimo < 0 ? resto.length : ultimo + 1;
  }
  resto.splice(posicao, 0, { ...alvo, grupoId });
  const antes = new Map(itens.map((i) => [i.id, i]));
  const lista = resto.map((i, ordem) => (i.ordem === ordem ? i : { ...i, ordem }));
  const mudancas = lista.filter((i) => i.ordem !== antes.get(i.id)!.ordem || i.grupoId !== antes.get(i.id)!.grupoId);
  return { lista, mudancas };
}
