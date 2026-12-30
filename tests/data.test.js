/* Checks on the list itself. The weekly finder runs these before it offers anything to merge. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold } from '../js/scents.js';
import { readAll, readOpen, readTenml, readUnchecked, toCsv } from '../tools/open-list.js';
import { PACKAGING } from '../tools/add_from_shops.js';
import { BLOCKED } from '../tools/from_submission.js';

const rows = readAll();
const added = rows.filter((r) => r[15]);
const repeated = (keys) => [...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))];

test('no fragrance is listed twice', () => {
  assert.deepEqual(repeated(rows.map((r) => r[0])), []);
  const taken = new Map();
  for (const r of rows) {
    const k = fold(`${r[2]} ${r[1]} ${r[4]}`).replace(/[^a-z0-9]+/g, ' ');
    taken.set(k, [...(taken.get(k) || []), r]);
  }
  const twice = [...taken.values()].filter((g) => g.length > 1 && g.some((r) => r[15]));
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

test('every open entry says where it came from', () => {
  const open = readOpen();
  assert.deepEqual(open.filter((e) => !/^https:\/\/[^\s"<>]+$/.test(e.source || '')).map((e) => e.id), []);
  assert.deepEqual(open.filter((e) => BLOCKED.test(new URL(e.source).hostname)).map((e) => e.id), []);
  assert.deepEqual(repeated(open.map((e) => e.id)), []);
});

test('the lists stay apart: 10ML rows carry no source of ours, and nothing is both open and unchecked', () => {
  assert.ok(readTenml().every((r) => r.length < 16));
  const open = new Set(readOpen().map((e) => e.id));
  assert.deepEqual(readUnchecked().filter((e) => open.has(e.id)).map((e) => e.id), []);
});

test('the spreadsheet matches the open list', () => {
  assert.equal(readFileSync(new URL('../data/open/fragrances.csv', import.meta.url), 'utf8'), toCsv(readOpen()));
});
