#!/usr/bin/env node
/* Turns a "Submit a fragrance" issue into an entry in the open list.

     BODY="$(cat issue.md)" node tools/from_submission.js          # check it and print a preview
     BODY="$(cat issue.md)" node tools/from_submission.js --write  # add it to data/open

   The issue text comes from strangers, so every field is checked and only plain values are kept. */
import { pathToFileURL } from 'node:url';
import { fromEntry } from '../js/scents.js';
import { keyOf, slug } from './add_from_shops.js';
import { readOpen, readTenml, readUnchecked, removeUnchecked, saveOpen } from './open-list.js';

/* Databases whose terms don't let us copy from them */
export const BLOCKED = /(^|\.)(fragrantica|parfumo|basenotes|wikiparfum|10ml|fragplace|scento)\.[a-z.]+$/i;
const STRENGTHS = ['EDP', 'EDT', 'EDC', 'Parfum', 'Extrait', 'Body Mist'];
const MAX = 80;

const text = (s) =>
  s
    .replace(/[\p{Cc}\p{Cf}<>`]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export function readForm(body) {
  const out = {};
  for (const part of body.replace(/\r/g, '').split(/^### /m).slice(1)) {
    const cut = part.indexOf('\n');
    if (cut < 0) continue;
    const label = part.slice(0, cut).trim().toLowerCase(),
      value = part.slice(cut).trim();
    if (!(label in out)) out[label] = /^(_No response_|Not sure)$/.test(value) ? '' : value;
  }
  return out;
}
const notes = (s = '') => [
  ...new Set(
    s
      .split(/[,;\n]/)
      .map((n) => text(n).toLowerCase())
      .filter(Boolean),
  ),
];

export function check(body, lists) {
  const f = readForm(body),
    problems = [],
    hints = [];
  let brand = text(f.brand || '');
  const name = text(f.name || '');
  if (!brand || brand.length > MAX) problems.push('Add the brand.');
  if (!name || name.length > MAX) problems.push('Add the name.');
  const rows = [...lists.open.map(fromEntry), ...lists.tenml, ...lists.unchecked.map(fromEntry)];
  const spelled = rows.find((r) => slug(r[2]) === slug(brand))?.[2];
  if (spelled) brand = spelled;
  else if (brand) hints.push(`"${brand}" is a new brand. Check the spelling.`);

  const e = { id: '', name, brand };
  if (f.year) {
    if (/^\d{4}$/.test(f.year) && +f.year >= 1700 && +f.year <= new Date().getFullYear() + 1) e.year = +f.year;
    else problems.push('The year should be four digits, such as 2019.');
  }
  if (STRENGTHS.includes(f.strength)) e.strength = f.strength;
  const made = { Women: 'women', Men: 'men', Everyone: 'unisex' }[f['made for']];
  if (made) e.for = made;
  e.type = rows.find((r) => r[2] === brand)?.[6] || 'indie';

  const top = notes(f['top notes']),
    middle = notes(f['middle notes']),
    base = notes(f['base notes']),
    rest = notes(f['notes, if the source does not split them']);
  if (top.length || middle.length || base.length) {
    if (top.length) e.top = top;
    if (middle.length || rest.length) e.middle = [...new Set([...middle, ...rest])];
    if (base.length) e.base = base;
  } else if (rest.length) e.notes = rest;
  const all = [...top, ...middle, ...base, ...rest];
  if (all.length < 2) problems.push('Add at least two notes, with commas between them.');
  if (all.length > 60) problems.push('That is more than 60 notes. List only the ones the source names.');
  const long = all.filter((n) => n.length > 40);
  if (long.length) problems.push('Some notes are too long. Put a comma between each one.');
  const known = new Set(rows.flatMap((r) => [...r[9], ...r[10], ...r[11]]));
  const odd = all.filter((n) => n.length <= 40 && !known.has(n));
  if (odd.length) hints.push(`Not seen in the list before, so check the spelling: ${odd.join(', ')}`);

  try {
    const u = new URL((f['where the notes come from'] || '').trim());
    if (u.protocol !== 'https:' || u.username || !u.hostname.includes('.')) throw 0;
    if (BLOCKED.test(u.hostname))
      problems.push(`We can't copy from ${u.hostname}. Use the brand's page, a shop or a review instead.`);
    e.source = u.href;
  } catch {
    problems.push("Add a full link, starting with https://, to the brand's page, a shop or a review.");
  }

  if (brand && name) {
    const same = (r) =>
      slug(r[2]) === slug(brand) &&
      keyOf(r[2], r[1]) === keyOf(brand, name) &&
      (!r[4] || !e.strength || r[4] === e.strength);
    const twin = lists.open.find((x) => same(fromEntry(x)));
    if (twin) problems.push(`${twin.brand} ${twin.name} is already in the open list.`);
    const taken = new Set(rows.map((r) => r[0]));
    // Keep the id of an entry we only had from elsewhere, so ratings saved under it still work
    const other = [...lists.unchecked.map(fromEntry), ...lists.tenml].find(same);
    e.id = other?.[0] || slug(`${brand} ${name}`);
    if (!other && taken.has(e.id)) e.id = slug(`${brand} ${name} ${e.strength || 'other'}`);
    if (!e.id || (!other && taken.has(e.id))) if (!twin) problems.push('This looks like one we already have.');
  }
  return { entry: e, problems, hints };
}

const lists = () => ({ open: readOpen(), tenml: readTenml(), unchecked: readUnchecked() });
function main() {
  const { entry, problems, hints } = check(process.env.BODY || '', lists());
  if (problems.length) {
    console.log('Thanks for the submission. A few things need fixing. Edit the issue and it will be checked again.\n');
    // Inside a code block, so nothing in it can tag people or add links
    console.log('```\n' + problems.map((p) => '- ' + p).join('\n') + '\n```');
    process.exitCode = process.argv.includes('--write') ? 1 : 0;
    return;
  }
  if (process.argv.includes('--write')) {
    saveOpen([...readOpen(), entry]);
    removeUnchecked(new Set([entry.id]));
    console.log('Added to the open list. Thank you! It shows up in the app within a few minutes.');
    return;
  }
  console.log('Thanks! This is ready for a person to look over. It will be saved like this:\n');
  console.log('```json\n' + JSON.stringify(entry, null, 2) + '\n```');
  if (hints.length) console.log('\nWorth a second look:\n\n```\n' + hints.map((h) => '- ' + h).join('\n') + '\n```');
  console.log('\nMaintainer: open the source link, compare the notes, then add the `approved` label to add it.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
