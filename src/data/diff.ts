/**
 * Compara dos listas por id: qué filas son nuevas o cambiaron y cuáles ya no están.
 * Con `ordered`, un cambio de posición también cuenta (integrantes y categorías guardan su orden en "sort").
 */
export function diff<T extends { id: string }>(prev: T[] | undefined, next: T[], ordered = false) {
  const before = new Map((prev ?? []).map((x, i) => [x.id, { x, i }]));
  const changed = new Set<string>();
  next.forEach((x, i) => {
    const old = before.get(x.id);
    if (!old || old.x !== x || (ordered && old.i !== i)) changed.add(x.id);
  });
  const ids = new Set(next.map((x) => x.id));
  const removed = (prev ?? []).filter((x) => !ids.has(x.id)).map((x) => x.id);
  return { changed, removed };
}
