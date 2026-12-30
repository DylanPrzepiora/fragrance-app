/* The fragrance list, from three files with different rights. data/README.md explains them.
   10ML's entries come first because they say more, such as who a perfume is made for.
   An open entry for the same fragrance shares its id, so saved ratings work with either. */
import { fromEntry } from './scents.js';

const FILES = ['data/10ml.json', 'data/open/fragrances.json', 'data/unchecked.json'];
export function combine([tenml, ...ours]) {
  const rows = new Map(tenml.map((r) => [r[0], r]));
  for (const e of ours.flat()) if (!rows.has(e.id)) rows.set(e.id, fromEntry(e));
  return [...rows.values()];
}
export async function loadList() {
  return combine(
    await Promise.all(
      FILES.map(async (f) => {
        const r = await fetch(f);
        if (!r.ok) throw new Error(f);
        return r.json();
      }),
    ),
  );
}
