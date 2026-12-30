import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, DF, fill } from '../js/scents.js';
import { readAll } from '../tools/open-list.js';
import { dropSharedEnding, isMixedBox, lookalike, merge, toRow } from '../tools/add_from_shops.js';

const rows = readAll();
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

test('in a sentence, only a run of notes with commas counts', () => {
  const story = '<p>It opens on spearmint, lime and lavender, then turns to warm vanilla.</p>';
  const { row } = toRow(product('Barbershop', story, 'Eau de Parfum'), shop, DF);
  assert.deepEqual(row[10], ['spearmint', 'lime', 'lavender']);
  const walk = '<p>Walk past the old barbershop, where lavender and lime hang in the air and vanilla waits by the door.</p>';
  assert.equal(toRow(product('Barbershop', walk, 'Eau de Parfum'), shop, DF).skip, 'fewer than 3 notes found');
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
  assert.equal(name('Tiger Eau de Parfum Spray'), 'Tiger');
  assert.equal(name('Sea Spray'), 'Sea Spray');
  assert.equal(name('Sillage - Perfume for Men'), 'Sillage');
  assert.equal(name('Aura for Men'), 'Aura for Men');
  assert.equal(name('Go Mango - For Men & Women Eau de Parfum'), 'Go Mango');
  assert.equal(name("Genesis' Extrait"), 'Genesis');
  assert.equal(name('Dear Mx.'), 'Dear Mx.');
  assert.equal(name('Velocity — Inspired by Another Perfume'), 'Velocity');
  assert.equal(name('Oud Marquis FougÃ¨re Oud'), 'Oud Marquis Fougère Oud');
  assert.equal(name('Chelsea Nights Limited Edition'), 'Chelsea Nights');
  assert.equal(name('Dead Dinosaur - Gasoline Fragrance'), 'Dead Dinosaur');
  assert.equal(name('Message in a Bottle'), 'Message in a Bottle');
});

const row = (name, notes) => [
  'test-house-' + name.toLowerCase().replace(/ /g, '-'),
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
  'x',
  'shop',
];

test('an ending most names share is removed, whatever it says', () => {
  const names = ['Tiger', 'Panda', 'Bat', 'Camel', 'Olm'];
  const out = dropSharedEnding([
    ...names.map((n) => row(n + ' Gift Flask', ['musk', 'cedar', 'rose'])),
    row('Koala Joey Edition', ['musk', 'mint', 'rose']),
  ]);
  assert.deepEqual(
    out.map((r) => r[1]),
    [...names, 'Koala Joey Edition'],
  );
  assert.equal(out[0][0], 'test-house-tiger');
  const two = [row('Wild Rose', ['a']), row('White Rose', ['b'])];
  assert.deepEqual(dropSharedEnding(two), two);
});

test('a renamed copy is caught, a real variation is not', () => {
  const listed = [row('Koala', ['eucalyptus', 'mimosa', 'pine', 'honey'])];
  assert.equal(
    lookalike(row('Koala Collector Jar', ['eucalyptus', 'mimosa', 'pine']), listed)?.[1],
    'Koala',
  );
  assert.equal(lookalike(row('Koala Joey', ['milk', 'vanilla', 'fig', 'honey']), listed), undefined);
  assert.equal(lookalike(row('Panda', ['eucalyptus', 'mimosa', 'pine']), listed), undefined);
});

test('a box that lists several scents is left out', () => {
  const range = ['Wild Vanilla', 'Neon Rose', 'Ylang Espresso', 'Black Lotus'].map((t) =>
    product(t + ' Eau de Parfum', '<p>Top: lemon, lime. Base: musk, neon rose.</p>'),
  );
  assert.ok(
    isMixedBox(product('Pick Of The Bunch', '<p>Try Wild Vanilla, Neon Rose and Black Lotus.</p>'), range),
  );
  assert.ok(!isMixedBox(range[0], range));
  assert.ok(
    !isMixedBox(
      product('Sweet One', '<p>Top: fig. Base: musk.</p><p>Also try Wild Vanilla, Neon Rose, Black Lotus.</p>'),
      range,
    ),
  );
});

test('notes come from a list, not from the story', () => {
  const notes = (html) => {
    const { row } = toRow(product('Grove Eau de Parfum', html), shop, DF);
    return row && [row[9], row[10], row[11]];
  };
  assert.equal(notes('<p>Walk through cedar smoke with honey and tobacco on your skin, past roses and wet moss.</p>'), undefined);
  assert.deepEqual(
    notes('<p>A night of smoke and honey.</p><p>Notes: Agarwood (Oud), Tonka, Rose Absolute</p>'),
    [[], ['oud', 'tonka bean', 'rose'], []],
  );
  assert.deepEqual(notes('<p>TOP</p><p>Notes: lime, basil</p><p>HEART</p><p>Notes: lily</p><p>BASE</p><p>Notes: vetiver</p>'), [
    ['lime', 'basil'],
    ['lily'],
    ['vetiver'],
  ]);
  assert.deepEqual(notes('<ul><li>Lemon</li><li>Rose</li><li>Musk</li></ul>'), [[], ['lemon', 'rose', 'musk'], []]);
});

test('a broken note list is turned down', () => {
  const skip = (html) => toRow(product('Grove Eau de Parfum', html), shop, DF).skip;
  assert.match(skip('<p>Middle: rose, jasmine</p><p>Base: musk, cedar</p>'), /incomplete/);
  assert.match(skip('<p>Top: rose, cedar</p><p>Base: bergamot, musk</p>'), /mixed up/);
  assert.equal(skip('<p>Top: bergamot, rose</p><p>Base: musk, cedar</p>'), undefined);
});
