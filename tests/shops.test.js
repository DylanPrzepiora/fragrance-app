import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL, DF, fill } from '../js/scents.js';
import { toRow } from '../tools/add_from_shops.js';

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
