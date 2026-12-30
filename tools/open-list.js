/* Reading and saving the open list. The CSV is the same list for spreadsheets. */
import { readFileSync, writeFileSync } from 'node:fs';
import { combine } from '../js/list.js';

const at = (p) => new URL(`../data/${p}`, import.meta.url);
const read = (p) => JSON.parse(readFileSync(at(p), 'utf8'));
export const readOpen = () => read('open/fragrances.json');
export const readTenml = () => read('10ml.json');
export const readUnchecked = () => read('unchecked.json');
export const readAll = () => combine([readTenml(), readOpen(), readUnchecked()]);

const COLUMNS = 'id,name,brand,year,strength,for,type,style,top,middle,base,notes,source'.split(',');
/* Values that a spreadsheet would run as a formula get a leading apostrophe */
const cell = (v) => {
  const s = String(Array.isArray(v) ? v.join('; ') : (v ?? '')).replace(/^(?=[=+\-@\t\r])/, "'");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (list) =>
  [COLUMNS.join(','), ...list.map((e) => COLUMNS.map((c) => cell(e[c])).join(','))].join('\n') + '\n';

export function saveOpen(list) {
  const sorted = [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  writeFileSync(at('open/fragrances.json'), '[\n' + sorted.map((e) => JSON.stringify(e)).join(',\n') + '\n]\n');
  writeFileSync(at('open/fragrances.csv'), toCsv(sorted));
}
export const removeUnchecked = (ids) => {
  const left = readUnchecked().filter((e) => !ids.has(e.id));
  writeFileSync(at('unchecked.json'), '[\n' + left.map((e) => JSON.stringify(e)).join(',\n') + '\n]\n');
};
