import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../tools/from_submission.js';

const lists = {
  open: [{ id: 'acme-dawn', name: 'Dawn', brand: 'Acme', strength: 'EDP', type: 'niche', notes: ['musk', 'rose'], source: 'https://acme.com' }],
  tenml: [['maison-x-noir', 'Noir', 'Maison X', 0, 'EDP', 'u', 'niche', 0, [], ['lemon'], [], ['cedar'], 0, 0]],
  unchecked: [],
};
const form = (o) =>
  Object.entries({
    Brand: 'acme',
    Name: 'Dusk',
    Strength: 'EDP',
    'Made for': 'Everyone',
    Year: '2020',
    'Top notes': 'Lemon, Pink Pepper',
    'Middle notes': 'rose',
    'Base notes': 'musk',
    'Notes, if the source does not split them': '_No response_',
    'Where the notes come from': 'https://acme.com/dusk',
    ...o,
  })
    .map(([k, v]) => `### ${k}\n\n${v}\n`)
    .join('\n');

test('a good submission becomes an entry', () => {
  const { entry, problems } = check(form({}), lists);
  assert.deepEqual(problems, []);
  assert.deepEqual(entry, {
    id: 'acme-dusk',
    name: 'Dusk',
    brand: 'Acme',
    year: 2020,
    strength: 'EDP',
    for: 'unisex',
    type: 'niche',
    top: ['lemon', 'pink pepper'],
    middle: ['rose'],
    base: ['musk'],
    source: 'https://acme.com/dusk',
  });
});

test('duplicates, other databases and bad links are turned down', () => {
  const bad = (o) => check(form(o), lists).problems.length > 0;
  assert.ok(bad({ Name: 'Dawn' }));
  assert.ok(bad({ Name: 'Dawn Eau de Parfum' }));
  assert.ok(!bad({ Name: 'Dawn', Strength: 'EDT' }));
  for (const link of ['https://www.fragrantica.com/x', 'https://www.parfumo.com/x', 'http://acme.com', 'javascript:alert(1)', 'nope'])
    assert.ok(bad({ 'Where the notes come from': link }), link);
  assert.ok(bad({ 'Top notes': '', 'Middle notes': '', 'Base notes': 'musk' }));
  assert.ok(bad({ Year: '20' }));
});

test('an entry we only had from 10ML keeps its id', () => {
  assert.equal(check(form({ Brand: 'Maison X', Name: 'Noir' }), lists).entry.id, 'maison-x-noir');
});

test('markup is removed from what people type', () => {
  const { entry } = check(form({ Name: '<img src=x>`Dusk`' }), lists);
  assert.doesNotMatch(entry.name, /[<>`]/);
});
