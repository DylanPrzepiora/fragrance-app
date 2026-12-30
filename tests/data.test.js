/* Checks on the list itself. The weekly finder runs these before it offers anything to merge. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold } from '../js/scents.js';
import { PACKAGING } from '../tools/add_from_shops.js';

const rows = JSON.parse(readFileSync(new URL('../data/perfumes.json', import.meta.url)));
const added = rows.filter((r) => r[15] === 'shop');
const repeated = (keys) => [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];

test('no fragrance is listed twice', () => {
  assert.deepEqual(repeated(rows.map((r) => r[0])), []);
  const taken = new Map();
  for (const r of rows) {
    const k = fold(`${r[2]} ${r[1]} ${r[4]}`).replace(/[^a-z0-9]+/g, ' ');
    taken.set(k, [...(taken.get(k) || []), r]);
  }
  const twice = [...taken.values()].filter((g) => g.length > 1 && g.some((r) => r[15] === 'shop'));
  assert.deepEqual(
    twice.map((g) => g[0][2] + ': ' + g[0][1]),
    [],
  );
});

test('added names do not mention the bottle', () => {
  assert.deepEqual(
    added.filter((r) => r[1].match(PACKAGING)).map((r) => r[1]),
    [],
  );
});

test('added fragrances have notes and no label ingredients', () => {
  const bad = added.filter((r) => {
    const notes = [...r[9], ...r[10], ...r[11]];
    return !notes.length || notes.some((n) => !n || /\baqua\b|alcohol|denat|limonene|linalool/.test(n));
  });
  assert.deepEqual(
    bad.map((r) => r[1]),
    [],
  );
});
