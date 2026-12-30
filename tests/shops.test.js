import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL, DF, fill } from '../js/scents.js';
import { merge, toRow } from '../tools/add_from_shops.js';

const rows = JSON.parse(readFileSync(new URL('../data/perfumes.json', import.meta.url)));
for (const f of rows.map(fill)) for (const n of new Set(ALL(f))) DF.set(n, (DF.get(n) || 0) + 1);
const shop = { brand: 'Test House', type: 'niche' };
const product = (title, body_html, product_type = '') => ({ title, body_html, product_type });

test('a perfume with labelled notes becomes a row', () => {
  const { row } = toRow(
    product(
      'Test House NIGHT GARDEN Eau de Parfum 50ml',
      '<p>Lovely.</p><p><strong>Top:</strong> Bergamot, Pink Pepper</p><p><strong>Heart:</strong> Jasmine &amp; Rose</p><p><strong>Base:</strong> Musk, Cedar</p>',
    ),
    shop,
    DF,
  );
  assert.equal(row[0], 'test-house-night-garden');
  assert.equal(row[1], 'Night Garden');
  assert.equal(row[4], 'EDP');
  assert.deepEqual(row.slice(9, 12), [
    ['bergamot', 'pink pepper'],
    ['jasmine', 'rose'],
    ['musk', 'cedar'],
  ]);
});

test('notes written as a sentence are found', () => {
  const { row } = toRow(
    product(
      'Barbershop',
      '<p>It opens on spearmint, lime and lavender, then turns to warm vanilla.</p>',
      'Eau de Parfum',
    ),
    shop,
    DF,
  );
  assert.ok(['lime', 'lavender', 'vanilla'].every((n) => [...row[9], ...row[10], ...row[11]].includes(n)));
});

test('candles, sets, samples and vague listings are skipped', () => {
  const notes = '<p>Top: bergamot, lemon. Base: musk, cedar.</p>';
  assert.equal(toRow(product('Summer Candle', notes), shop, DF).skip, 'not a perfume');
  assert.equal(toRow(product('Night Garden', notes, 'Perfume Sample'), shop, DF).skip, 'not a perfume');
  assert.equal(toRow(product('Discovery Set', notes, 'Eau de Parfum'), shop, DF).skip, 'not a perfume');
  assert.equal(
    toRow(product('Night Garden', '<p>A story.</p>', 'Eau de Parfum'), shop, DF).skip,
    'fewer than 3 notes found',
  );
});

test('label ingredients and vague words are left out', () => {
  const { row } = toRow(
    product(
      'Moon',
      '<p>Top: Bergamot, Fresh, Lemon</p><p>Base: Vanilla, Musk</p><p>Ingredients: Alcohol Denat., Parfum, Aqua (Water), Coumarin, Citral</p>',
      'Eau de Parfum',
    ),
    shop,
    DF,
  );
  assert.deepEqual(row.slice(9, 12), [['bergamot', 'lemon'], [], ['vanilla', 'musk']]);
});

test('one scent listed several ways is kept once', () => {
  const r = (name, notes) => [
    'id-' + name,
    name,
    'Test House',
    0,
    'EDP',
    'u',
    'niche',
    0,
    [],
    notes,
    [],
    [],
    0,
    0,
  ];
  const out = merge([
    r('602', ['pepper', 'cedar', 'musk', 'neroli']),
    r('602 pepper, cedar', ['pepper', 'cedar', 'musk']),
    r('602 Bois Sombre', ['pepper', 'cedar', 'incense']),
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0][1], '602 Bois Sombre');
  assert.equal(out[0][9].length, 4);
});

test('names are cleaned up', () => {
  const name = (t) =>
    toRow(product(t, '<p>Top: bergamot, lemon. Base: musk, cedar.</p>', 'Eau de Parfum'), shop, DF).row[1];
  assert.equal(name('Mango Hour | Viral Vanilla'), 'Mango Hour');
  assert.equal(name('Praise the Perfume'), 'Praise the Perfume');
  assert.equal(name('Test House Glow 10ML'), 'Glow');
  assert.equal(name('Test House Tiger Deluxe Bottle'), 'Tiger');
});
