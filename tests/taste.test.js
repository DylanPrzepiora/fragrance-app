import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, DF, fill, readNotes, types } from '../js/scents.js';
import { readAll } from '../tools/open-list.js';
import { learn } from '../js/taste.js';

const rows = readAll();
const list = rows.map(fill);
for (const f of list) for (const note of new Set(ALL(f))) DF.set(note, (DF.get(note) || 0) + 1);
const find = (house, name) => {
  const f = list.find((x) => x.house === house && x.name === name);
  assert.ok(f, `${house} ${name} is in the list`);
  return f;
};
const rate = (f, score, tags = []) => ({ ...f, score, tags });

test('every fragrance has a unique id, a name, a brand and at least one note', () => {
  assert.equal(new Set(list.map((f) => f.id)).size, list.length);
  for (const f of list) {
    assert.ok(f.name && f.house, f.id);
    assert.ok(ALL(f).length > 0, `${f.id} has notes`);
  }
});

test('notes map to the right scent types', () => {
  assert.deepEqual(types('bergamot'), ['c']);
  assert.ok(types('pink pepper').includes('q'));
  assert.ok(!types('rosemary').includes('r'), 'rosemary is not a rose');
  assert.ok(!types('grapefruit').includes('y'), 'grapefruit is citrus, not fruity');
  assert.ok(!types('orange blossom').includes('c'), 'orange blossom is a flower');
});

test('liking vanilla scents raises sweet matches above fresh ones', () => {
  const model = learn([
    rate(find('Tom Ford', 'Tobacco Vanille'), 9.5),
    rate(find('Yves Saint Laurent', 'Black Opium'), 9.5),
    rate(find('Nautica', 'Voyage'), 1.5),
  ]);
  const sweet = model.guess(find('Lattafa', 'Khamrah'));
  const fresh = model.guess(find('Davidoff', 'Cool Water EDT'));
  assert.ok(sweet.p > fresh.p, `${sweet.p} should beat ${fresh.p}`);
});

test('a tag shifts matches the way it says', () => {
  const f = find('Yves Saint Laurent', 'Black Opium');
  const target = find('Lattafa', 'Khamrah');
  assert.ok(learn([rate(f, 5.5, ['sweet'])]).guess(target).p < learn([rate(f, 5.5)]).guess(target).p);
});

test('guesses stay between 1 and 10 and start out unsure', () => {
  const none = learn([]).guess(list[0]);
  assert.equal(none.sure, 0);
  const model = learn(list.slice(0, 40).map((f, i) => rate(f, i % 2 ? 9.5 : 1.5)));
  for (const f of list) {
    const { p } = model.guess(f);
    assert.ok(p >= 1 && p <= 10);
  }
});

test('pasted notes are sorted into top, middle and base', () => {
  // A fixed set, so new entries in the list can't change the outcome
  const known = new Set('bergamot,pink pepper,jasmine,rose,vetiver,white musk,vanilla'.split(','));
  const a = readNotes(
    'Top notes: Bergamot, Pink Pepper\nHeart notes: Jasmine and Rose\nBase: Vetiver, White Musk',
    known,
  );
  assert.deepEqual(a, {
    top: ['bergamot', 'pink pepper'],
    mid: ['jasmine', 'rose'],
    base: ['vetiver', 'white musk'],
  });
  const b = readNotes(
    'Opens with sparkling bergamot, then a heart of jasmine over warm vanilla you will love.',
    known,
  );
  assert.deepEqual([...b.top, ...b.mid, ...b.base].sort(), ['bergamot', 'jasmine', 'vanilla']);
  assert.deepEqual(readNotes('Free shipping on orders over $50', known), { top: [], mid: [], base: [] });
});
