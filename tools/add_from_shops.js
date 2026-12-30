#!/usr/bin/env node
/* Add missing fragrances from brands' own online shops.

   Many brands run their shop on Shopify, which publishes the catalogue at /products.json.
   This reads it, skips candles, sets, samples and anything already in the list, and pulls out the notes.
   Only facts are kept: name, brand, strength, year and notes. Descriptions are never saved.

     node tools/add_from_shops.js            # show what it would add
     node tools/add_from_shops.js --write    # add them to data/perfumes.json
     node tools/add_from_shops.js --only "Phlur"

   To cover another brand, add its own shop to tools/shops.json. */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ALL, DF, fill, fold, readNotes } from '../js/scents.js';

const DATA = new URL('../data/perfumes.json', import.meta.url);
const SHOPS = new URL('./shops.json', import.meta.url);
const AGENT = 'fragrance-app (+https://github.com/DylanPrzepiora/fragrance-app)';
const PAUSE = 1500; // between requests to the same shop

const NOT_PERFUME =
  /candle|diffuser|\bset\b|sampl|discovery|bundle|\bduo\b|\btrio\b|\bkit\b|gift|\bmist\b|lotion|soap|wash|shampoo|conditioner|deodorant|hand cream|body cream|body oil|balm|butter|scrub|incense|detergent|refill|travel|\bmini\b|vial|card|t-shirt|tote|\bhat\b|room spray|car fragrance|subscription|engrav|wax/i;
const STRENGTHS = [
  [/extrait/i, 'Extrait'],
  [/eau de parfum|\bedp\b/i, 'EDP'],
  [/eau de toilette|\bedt\b/i, 'EDT'],
  [/eau de cologne|\bedc\b/i, 'EDC'],
  [/\bparfum\b/i, 'Parfum'],
];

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
    .replace(/extrait( de parfum)?|eau de (parfum|toilette|cologne)|\bed[ptc]\b/gi, ' ')
    .replace(/\b\d+(\.\d+)?\s?(ml|oz|fl\.? ?oz)\b\.?/gi, ' ')
    .replace(new RegExp(`^\\s*${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( perfumes?)?\\b`, 'i'), ' ')
    .replace(/\bperfume\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:,]+|[\s\-–—|:,]+$/g, '');
  // Titles in capitals become normal words
  return simple === simple.toUpperCase() && /[A-Z]{4}/.test(simple)
    ? simple.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase())
    : simple;
}

/* One shop product to one row of perfumes.json, or a reason it was skipped */
export function toRow(product, shop, known) {
  const title = product.title || '';
  if (NOT_PERFUME.test(`${title} ${product.product_type || ''}`)) return { skip: 'not a perfume' };
  const name = cleanName(title, shop.brand);
  if (!name || name.length > 60) return { skip: 'no clear name' };
  const text = plain(product.body_html || '');
  const strength =
    STRENGTHS.find(([r]) => r.test(`${title} ${product.product_type || ''}`)) ||
    STRENGTHS.find(([r]) => r.test(text));
  if (!strength) return { skip: 'not clearly a perfume' };
  const { top, mid, base } = readNotes(text, known);
  if (top.length + mid.length + base.length < 3) return { skip: 'fewer than 3 notes found' };
  return {
    row: [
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
    ],
  };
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
  const have = new Set(list.map((f) => sameAs(f.house, f.name))),
    ids = new Set(rows.map((r) => r[0]));
  const added = [];
  for (const shop of JSON.parse(readFileSync(SHOPS, 'utf8'))) {
    if (only && shop.brand !== only) continue;
    try {
      const before = added.length,
        why = {};
      for (const p of await catalogue(shop)) {
        const { row, skip } = toRow(p, shop, DF);
        const reason =
          skip || (have.has(sameAs(row[2], row[1])) || ids.has(row[0]) ? 'already in the list' : '');
        if (reason) {
          why[reason] = (why[reason] || 0) + 1;
          continue;
        }
        have.add(sameAs(row[2], row[1]));
        ids.add(row[0]);
        added.push(row);
      }
      console.log(`\n${shop.brand}: ${added.length - before} new`);
      for (const [reason, n] of Object.entries(why)) console.log(`  skipped ${n}: ${reason}`);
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
