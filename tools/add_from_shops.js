#!/usr/bin/env node
/* Add missing fragrances from brands' own online shops.

   Many brands run their shop on Shopify, which publishes the catalogue at /products.json.
   This reads it, skips candles, sets, samples and anything already in the list, and pulls out the notes.
   Only facts are kept: name, brand, strength, year and notes. Descriptions are never saved.

     node tools/add_from_shops.js            # show what it would add
     node tools/add_from_shops.js --write    # add them to data/perfumes.json
     node tools/add_from_shops.js --only "Phlur"

   To cover another brand, add its own shop to tools/shops.json. If the shop does not say
   how strong its perfumes are, give it a "strength" there, such as "EDP".
   "skip" lists names that look like a perfume but are not, such as a mixed box. */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ALL, DF, fill, fold, readNotes } from '../js/scents.js';

const DATA = new URL('../data/perfumes.json', import.meta.url);
const SHOPS = new URL('./shops.json', import.meta.url);
const AGENT = 'fragrance-app (+https://github.com/DylanPrzepiora/fragrance-app)';
const PAUSE = 1500; // between requests to the same shop

const NOT_PERFUME =
  /candle|diffuser|\bset\b|sampl|discovery|bundle|\bduo\b|\btrio\b|\bkit\b|gift|\bmist\b|lotion|soap|wash|shampoo|conditioner|deodorant|hand cream|body cream|body oil|balm|butter|scrub|incense|detergent|refill|travel|\bmini\b|vial|card|t-shirt|tote|\bhat\b|room spray|car fragrance|subscription|engrav|wax|bougie|coffret|pochon|huile|blotter|purse spray|scent ?stick|\bsolid\b|perfume oil|roll-?on|hand-?\s?painted|\btts\b/i;
const STRENGTHS = [
  [/extrait/i, 'Extrait'],
  [/eau de parfum|\bedp\b/i, 'EDP'],
  [/eau de toilette|\bedt\b/i, 'EDT'],
  [/eau de cologne|\bedc\b/i, 'EDC'],
  [/\bparfum\b/i, 'Parfum'],
];

/* Words about the bottle, not the scent. "Bottle" or "spray" alone can be part of a name, such as "Sea Spray". */
export const PACKAGING =
  /\b(deluxe|full[- ]?size|large|small|big|standard|regular|classic|refillable|glass|new|original) (bottle|flacon|spray|atomi[sz]er)s?\b|\b(deluxe|full|large|regular|standard)[- ]?size\b|(?<=\b(parfum|toilette|cologne|perfume|ed[ptc]) )(natural )?spray\b/gi;

const plain = (html) =>
  html
    .replace(/<!--.*?-->|<(style|script)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&[a-z]+;|&#\d+;/gi, ' ');

const slug = (s) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/* The same scent under slightly different names, such as "Cloudar" and "Cloudar Eau de Parfum" */
const sameAs = (brand, name) =>
  slug(`${brand} ${name}`)
    .replace(/(^|-)(eau|de|parfum|toilette|cologne|extrait|edp|edt|edc|the|and)(?=-|$)/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

function cleanName(title, brand) {
  const simple = title
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s+(\||with )\s*.*$/i, ' ') // "Mango Hour | Viral Vanilla", "002 with neroli and jasmine"
    .replace(/[\s-]+EN\s*$/, ' ')
    .replace(PACKAGING, ' ')
    .replace(/extrait( de parfum)?|eau de (parfum|toilette|cologne)|\bed[ptc]\b/gi, ' ')
    .replace(/\b\d+(\.\d+)?\s?(ml|oz|fl\.? ?oz)\b\.?/gi, ' ')
    .replace(new RegExp(`^\\s*${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( perfumes?)?\\b`, 'i'), ' ')
    .replace(/(?<!\bthe\s)\bperfume\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, '');
  // Titles in capitals become normal words
  return simple === simple.toUpperCase() && /[A-Z]{4}/.test(simple)
    ? simple.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase())
    : simple;
}

/* Words that describe a scent rather than name something you can smell in it */
const VAGUE = new Set(
  'fresh,skin,warm skin,woody,floral,sweet,creamy,spicy,fruity,powdery,aromatic,earthy,smoky,green,solar,musky,nutty,resinous,resin,tropical,gourmand,aquatic,chypre,marine,balsamic,leathery,herbal,mineral,milky,oriental,animalic,powder,florals,sweet notes,floral notes,woody notes,fresh notes,flower,flowers,fruit,fruits,spice,wood,blossom,blossoms,water,date'.split(
    ',',
  ),
);

/* Drop vague words, and anything after the start of an ingredient list */
export function tidy(row) {
  const out = [...row];
  for (const i of [9, 10, 11]) {
    const end = row[i].findIndex((n) => /^aqua\b/.test(n));
    out[i] = (end < 0 ? row[i] : row[i].slice(0, end)).filter((n) => !VAGUE.has(n));
  }
  return out;
}
const count = (row) => row[9].length + row[10].length + row[11].length;

/* Shops list one scent several times: sizes, old names, translations. Keep the best name and the fullest notes. */
const keyOf = (brand, name) =>
  /^\d{3}\b/.test(name) ? slug(`${brand} ${name.slice(0, 3)}`) : sameAs(brand, name);
const nameRank = (name) => (/^\d{3}$/.test(name) ? 2 : /,/.test(name) ? 1 : 0);
export function merge(rows) {
  const groups = new Map();
  for (const row of rows) {
    const k = keyOf(row[2], row[1]);
    groups.set(k, [...(groups.get(k) || []), row]);
  }
  return [...groups.values()].map((g) => {
    const named = [...g].sort((a, b) => nameRank(a[1]) - nameRank(b[1]) || count(b) - count(a))[0],
      full = count(named) >= 4 ? named : [...g].sort((a, b) => count(b) - count(a))[0];
    return [...named.slice(0, 9), ...full.slice(9, 12), ...named.slice(12)];
  });
}

const rename = (row, name) => {
  const out = [...row];
  out[1] = name;
  out[0] = out[14] = slug(`${row[2]} ${name}`);
  return out;
};

/* When most of a shop's names end in the same words, those words are packaging, not part of the name.
   "Tiger Gift Flask", "Panda Gift Flask" and "Bat Gift Flask" become "Tiger", "Panda" and "Bat". */
export function dropSharedEnding(rows) {
  for (const size of [3, 2, 1]) {
    const ends = new Map();
    for (const r of rows) {
      const words = r[1].split(' ');
      if (words.length <= size) continue;
      const end = words.slice(-size).join(' ').toLowerCase();
      ends.set(end, (ends.get(end) || 0) + 1);
    }
    const [end, n] = [...ends].sort((a, b) => b[1] - a[1])[0] || [];
    if (n >= 5 && n > rows.length / 2)
      return dropSharedEnding(
        rows.map((r) =>
          r[1].toLowerCase().endsWith(' ' + end) ? rename(r, r[1].slice(0, -end.length - 1).trim()) : r,
        ),
      );
  }
  return rows;
}

const words = (brand, name) => new Set(sameAs(brand, name).split('-').filter(Boolean));
const notesOf = (row) => new Set([...row[9], ...row[10], ...row[11]]);

/* A listed fragrance that this one is probably a copy of: one name contains the other and most notes match.
   A real variation, such as "Koala Joey Edition" next to "Koala", has notes of its own and is kept. */
export function lookalike(row, listed) {
  const w = words(row[2], row[1]),
    n = notesOf(row);
  return listed.find((other) => {
    if (slug(other[2]) !== slug(row[2])) return false;
    const w2 = words(other[2], other[1]),
      n2 = notesOf(other),
      [small, big] = w.size <= w2.size ? [w, w2] : [w2, w];
    if (small.size <= words(row[2], '').size || ![...small].every((x) => big.has(x))) return false;
    const shared = [...n].filter((x) => n2.has(x)).length;
    return shared >= 3 && shared / Math.min(n.size, n2.size) >= 0.7;
  });
}

/* A box of several scents names them in its description. A page with its own top, middle and base notes is one perfume,
   even if it goes on to suggest others. */
export function isMixedBox(product, products) {
  const text = plain(product.body_html || '');
  if (/\b(top|head)\b( notes?)?\s*:?/i.test(text) && /\bbase\b/i.test(text)) return false;
  const own = (product.title || '').toLowerCase();
  const named = new Set(
    products
      .map((p) => (p.title || '').replace(/\s+(eau de|extrait|\d+\s?ml|[-–|(]).*$/i, '').trim())
      .filter((t) => t.length >= 5 && !own.includes(t.toLowerCase()) && !t.toLowerCase().includes(own)),
  );
  let hits = 0;
  // Names keep their capitals, so "Wild Rose" the perfume is not mistaken for wild rose the note
  for (const t of named)
    if (new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(text)) hits++;
  return hits >= 3;
}

/* One shop product to one row of perfumes.json, or a reason it was skipped */
export function toRow(product, shop, known) {
  const title = product.title || '';
  if (NOT_PERFUME.test(`${title} ${product.product_type || ''}`)) return { skip: 'not a perfume' };
  const name = cleanName(title, shop.brand);
  if (shop.skip?.includes(name)) return { skip: 'on the skip list' };
  if (!name || name.length > 60) return { skip: 'no clear name' };
  const text = plain(product.body_html || '');
  const strength =
    STRENGTHS.find(([r]) => r.test(`${title} ${product.product_type || ''}`)) ||
    STRENGTHS.find(([r]) => r.test(text)) ||
    (shop.strength ? [null, shop.strength] : null);
  if (!strength) return { skip: 'not clearly a perfume' };
  const { top, mid, base } = readNotes(text, known);
  const row = tidy([
    slug(`${shop.brand} ${name}`),
    name,
    shop.brand,
    0,
    strength[1],
    'u',
    shop.type || 'niche',
    0,
    [],
    top,
    mid,
    base,
    0,
    0,
    slug(`${shop.brand} ${name}`),
    'shop',
  ]);
  return count(row) < 3 ? { skip: 'fewer than 3 notes found' } : { row };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url) => fetch(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(30000) });

/* Respect a shop that asks robots to stay out of its catalogue */
async function allowed(shop) {
  const r = await get(new URL('/robots.txt', shop.url));
  if (r.status === 404) return true;
  if (!r.ok) return false;
  let applies = false,
    fresh = true;
  for (const line of (await r.text()).split('\n')) {
    const [, key, value] = line.match(/^\s*([a-z-]+)\s*:\s*([^#]*)/i) || [];
    if (!key) continue;
    if (/^user-agent$/i.test(key)) {
      if (fresh) applies = false;
      fresh = false;
      if (value.trim() === '*') applies = true;
    } else {
      fresh = true;
      const path = value.trim();
      if (
        applies &&
        /^disallow$/i.test(key) &&
        path &&
        '/products.json'.startsWith(path.replace(/\*.*$/, '')) &&
        !/\*/.test(path)
      )
        return false;
    }
  }
  return true;
}

async function catalogue(shop) {
  if (!(await allowed(shop))) throw new Error('its robots.txt asks us not to, so skipped');
  const all = [];
  for (let page = 1; page <= 20; page++) {
    await wait(PAUSE);
    const r = await get(new URL(`/products.json?limit=250&page=${page}`, shop.url));
    if (!r.ok) throw new Error(`no public catalogue (${r.status})`);
    const body = await r.json().catch(() => null);
    if (!Array.isArray(body?.products)) throw new Error('no public catalogue');
    all.push(...body.products);
    if (body.products.length < 250) break;
  }
  return all;
}

async function main() {
  const args = process.argv.slice(2),
    only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
  const rows = JSON.parse(readFileSync(DATA, 'utf8')),
    list = rows.map(fill);
  for (const f of list) for (const n of new Set(ALL(f))) DF.set(n, (DF.get(n) || 0) + 1);
  const have = new Set(list.map((f) => keyOf(f.house, f.name))),
    ids = new Set(rows.map((r) => r[0]));
  const added = [];
  for (const shop of JSON.parse(readFileSync(SHOPS, 'utf8'))) {
    if (only && shop.brand !== only) continue;
    try {
      const before = added.length,
        why = {},
        found = [],
        mixed = [],
        copies = [];
      const products = await catalogue(shop),
        perfumes = products.filter((p) => toRow(p, shop, DF).row);
      for (const p of products) {
        const { row, skip } = toRow(p, shop, DF);
        if (row && !have.has(keyOf(row[2], row[1])) && isMixedBox(p, perfumes)) mixed.push(row[1]);
        else if (row) found.push(row);
        else why[skip] = (why[skip] || 0) + 1;
      }
      for (const row of merge(dropSharedEnding(found))) {
        if (have.has(keyOf(row[2], row[1])) || ids.has(row[0])) {
          why['already in the list'] = (why['already in the list'] || 0) + 1;
          continue;
        }
        const twin = lookalike(row, [...rows, ...added]);
        if (twin) {
          copies.push(`${row[1]} (looks like ${twin[1]})`);
          continue;
        }
        have.add(keyOf(row[2], row[1]));
        ids.add(row[0]);
        added.push(row);
      }
      console.log(`\n${shop.brand}: ${added.length - before} new`);
      for (const [reason, n] of Object.entries(why)) console.log(`  skipped ${n}: ${reason}`);
      if (mixed.length) console.log(`  left out, seems to be a mixed box: ${mixed.join(', ')}`);
      if (copies.length) console.log(`  left out, probably already in the list: ${copies.join(', ')}`);
      for (const r of added.slice(before))
        console.log(
          `  + ${r[1]} (${r[4]}): ${[r[9], r[10], r[11]]
            .map((l) => l.join(', '))
            .filter(Boolean)
            .join(' / ')}`,
        );
    } catch (e) {
      console.log(`\n${shop.brand}: ${e.message}`);
    }
  }
  console.log(`\n${added.length} to add`);
  if (args.includes('--write') && added.length) {
    writeFileSync(DATA, '[\n' + [...added, ...rows].map((r) => JSON.stringify(r)).join(',\n') + '\n]');
    console.log('Saved to data/perfumes.json. Look over the notes before you publish them.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
