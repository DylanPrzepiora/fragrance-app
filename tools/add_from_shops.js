#!/usr/bin/env node
/* Add missing fragrances from brands' own online shops.

   Many brands run their shop on Shopify, which publishes the catalogue at /products.json.
   This reads it, skips candles, sets, samples and anything already in the list, and pulls out the notes.
   Only facts are kept: name, brand, strength and notes, with a link to the page they came from.
   Descriptions are never saved. A perfume we only have from 10ML is added too, so the open list has its own copy.

     node tools/add_from_shops.js            # show what it would add
     node tools/add_from_shops.js --write    # add them to data/open/fragrances.json
     node tools/add_from_shops.js --only "Phlur"

   To cover another brand, add its own shop to tools/shops.json. If the shop does not say
   how strong its perfumes are, give it a "strength" there, such as "EDP",
   or "" to leave it blank. "skip" lists names that look like a perfume but are not, such as a mixed box.
   "cutDash": true drops everything after a dash, and "vendor" keeps one brand from a shop that sells several.
   "skipIf" leaves out titles that match, and "keepEnding" keeps a word most names end in, such as "Shot". */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ALL, DF, fill, fold, fromEntry, readNotes, types } from '../js/scents.js';
import { readAll, readOpen, readTenml, readUnchecked, removeUnchecked, saveOpen } from './open-list.js';

const SHOPS = new URL('./shops.json', import.meta.url);
const AGENT = 'fragrance-app (+https://github.com/DylanPrzepiora/fragrance-app)';
const PAUSE = 1500; // between requests to the same shop

const NOT_PERFUME =
  /candle|diffuser|\bset\b|sampl|discovery|bundle|\bduo\b|\btrio\b|\bkit\b|gift|\bmist\b|lotion|soap|wash|shampoo|conditioner|deodorant|\b(body|bath|shower|hand|hands|hair|face|facial|deo|mug|pillow|linen|home|room|car|spf|oil|kids|layering|duet|tester|miniature|trial|pocket|quickdraw|paintbrush|recharge|mylk|ornament|votive|atmosphere|interior|ambiance|experience|portable|muattar|advent|jewel\w*)\b|^b[au]kh?oor\b|cream scent|perfume sprays|shav(e|ing)|laundry|beard|moistur|sunscreen|exfoliat|air fr|rollerball|formula \d|pack size|\bpack of|\d ?pk\b|\d pack|format voyage|\bto go\b|on the go|take it or leave it|sniff|scented|body oil|balm|butter|scrub|incense|detergent|refill|travel|\bmini\b|vial|card|t-shirt|tote|\bhat\b|room spray|car fragrance|subscription|engrav|wax|bougie|coffret|pochon|huile|blotter|purse spray|scent ?stick|\bsolid\b|perfume oil|roll-?on|hand-?\s?painted|\btts\b/i;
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

/* Names some shops save in the wrong encoding: "FougÃ¨re" is "Fougère" */
const mend = (s) => {
  if (!/Ã./.test(s)) return s;
  const fixed = Buffer.from(s, 'latin1').toString('utf8');
  return fixed.includes('\uFFFD') ? s : fixed;
};
const EDITION =
  /[\s\-–—,:(]*\b(limited|special|collector'?s?|commemorative) edition( swarovski)?\)?|\bbejeweled\b|\bhandblown\b|(?<!\S)\*.*$|\uFE0F|\s[-–—]*\s*inspired by .*$/gi;
const FOR_WHOM =
  /(\s*[-–—]\s*|\s+)((delightful \w+ - )?(perfume|fragrance|cologne)s? )?for (men|women)( ?(&|and) (men|women))?\s*$|\s[-–—]\s*unisex\s*$/i;

const FOR_WHOM_END = /\s[-–—]\s*(for )?((men|women)( ?(&|and) (men|women))?|unisex)\s*$/i;

const plain = (html) =>
  html
    .replace(/<!--.*?-->|<(style|script)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&[a-z]+;|&#\d+;/gi, ' ');

export const slug = (s) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/* The same scent under slightly different names, such as "Cloudar" and "Cloudar Eau de Parfum" */
const sameAs = (brand, name) =>
  slug(`${brand} ${name}`)
    .replace(/(^|-)(eau|de|parfum|toilette|cologne|extrait|edp|edt|edc|the|and)(?=-|$)/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

function cleanName(title, brand, cutDash) {
  let t = mend(title)
    .replace(/<[^>]*>|[®™©]/g, '')
    .replace(/&amp;/g, '&')
    .replace(EDITION, ' ');
  // "Aura for Men" keeps its name, "Sillage - Perfume for Men" loses the ending
  if (/[-–—]|\b(perfume|fragrance|cologne)s? for /i.test(t)) t = t.replace(FOR_WHOM, ' ');
  if (cutDash) t = t.replace(/\s+[-–—].*$/, '');
  const simple = t
    .replace(/^\s*concentrated p\w+ |\s*\+ oil\b|\s[-–—]\s*vaporisateur( rechargeable)?/gi, ' ')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s+[-–—]\s+[^-–—]*\b(fragrance|cologne|perfume)\s*$/i, ' ') // "Dead Dinosaur - Gasoline Fragrance"
    .replace(/\s+(\||with )\s*.*$/i, ' ') // "Mango Hour | Viral Vanilla", "002 with neroli and jasmine"
    .replace(/[\s-]+EN\s*$/, ' ')
    .replace(PACKAGING, ' ')
    .replace(/extrait( de parfum)?|eau de (parfum|toilette|cologne)|\bed[ptc]\b/gi, ' ')
    .replace(/\b\d+(\.\d+)?\s?(ml|oz|fl\.? ?oz)\b\.?/gi, ' ')
    .replace(new RegExp(`^\\s*${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( perfumes?)?\\b`, 'i'), ' ')
    .replace(/(?<!\bthe\s)\bperfume\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|:,]+|[\s\-–—|:,/]+$|(?<!\w)'$|(?<=\s)'$/g, '')
    .replace(/^[“"](.*)[”"]$/, '$1')
    .replace(/\s+([,.])/g, '$1')
    .replace(FOR_WHOM_END, '')
    .replace(/^([^']*)'$/, '$1')
    .replace(/[\s,.]+$/, (m) => (/\S/.test(m) && !/ /.test(m) && m === '.' ? m : ''))
    .trim();
  // Titles in capitals become normal words
  return simple === simple.toUpperCase() && /[A-Z]{4}/.test(simple)
    ? simple.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase())
    : simple;
}

/* Words that describe a scent rather than name something you can smell in it */
const VAGUE = new Set(
  'fresh,skin,warm skin,woody,floral,sweet,creamy,spicy,fruity,powdery,aromatic,earthy,smoky,green,solar,musky,nutty,resinous,resin,tropical,gourmand,aquatic,chypre,marine,balsamic,leathery,herbal,mineral,milky,oriental,animalic,powder,florals,sweet notes,floral notes,woody notes,fresh notes,flower,flowers,fruit,fruits,spice,wood,blossom,blossoms,water,notes,warm,clean,boozy,salty,refreshing,watery,sea,spiced,herbaceous,soft,rich,airy,note,accord,linalool,limonene,coumarin,yes,no'.split(
    ',',
  ),
);

/* One spelling per note, without perfumers' shorthand for how it was extracted */
const SAME = new Map(
  Object.entries({
    tonka: 'tonka bean',
    'ylang ylang': 'ylang-ylang',
    olibanum: 'frankincense',
    agarwood: 'oud',
    'agar wood': 'oud',
    oudh: 'oud',
    vanille: 'vanilla',
    jasmin: 'jasmine',
    blackcurrant: 'black currant',
    mandarine: 'mandarin',
    'mandarin orange': 'mandarin',
    bergamote: 'bergamot',
    dates: 'date',
    'lily-of-the-valley': 'lily of the valley',
    lavander: 'lavender',
    'sandal wood': 'sandalwood',
    aldehyde: 'aldehydes',
    'cashmere woods': 'cashmere wood',
    'oak moss': 'oakmoss',
    whisky: 'whiskey',
    'cistus-labdanum': 'labdanum',
    'cedar wood': 'cedarwood',
  }),
);
export function tidyNote(note) {
  let n = note
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '')
    .replace(/^(key )?(notes?|accords?)\s*(of|:)\s*/, '')
    .replace(/^(it )?(opens?|opening|begins?|starts?) (with|on) /, '')
    .replace(/^(base|blend|heart|mix) of /, '')
    .replace(/^(a|an|the|of|with|and|hints? of|touch of|namely) /, '')
    .replace(/^((fresh|creamy|juicy|crisp|sparkling|warm|soft|velvety|rich|luscious|delicate|vibrant|zesty|sensual|elegant|luminous|radiant|bright|deep|lush),? )+(?=\p{L})/u, '')
    .replace(/\s*\([^)]*\)?|\)/g, '')
    .replace(/( (for life|essential oil|absolute|oil|essence|extract|concrete|resinoid|orpur|lmr|he|co₂|co2|accord|note))+$/, '')
    .trim();
  n = SAME.get(n) || n;
  return /:|\b(famil|profile|main accord|creating|drawing|inspired|free|vegan|lasting|perfect|this|that|your|our|is|are|to)\b/.test(n) ||
    n.split(' ').length > 4
    ? ''
    : n;
}

/* Notes from a page, but only from a real list: Top, Middle and Base, or a line of notes with commas, or one per line.
   Words picked out of the story text are left alone, because a page about a forest does not always smell of one. */
export function listedNotes(text, known) {
  const out = readNotes(text, known);
  const has = (n) => known.has(n) || types(n).length > 0;
  if (out.top.length || out.base.length) return out;
  const lines = text.split(/\n/).map((l) => l.trim());
  const found = [];
  let run = [];
  const flush = () => {
    if (run.length >= 3) found.push(...run);
    run = [];
  };
  for (const line of lines) {
    if (!line) continue;
    const at = line.match(/\b(?:notes?|accords?)\b(?: (?:of|are|include|includes))?\s*[:\-–—]?\s*/i),
      list = (at ? line.slice(at.index + at[0].length) : line).split(/\.\s/)[0];
    const bits = list
      .split(/[,;/|&•·+]|\band\b/i)
      .map((b) => tidyNote(b.toLowerCase().trim()))
      .filter(Boolean);
    if (bits.length >= 3 && bits.filter((b) => b.split(' ').length <= 3 && has(b)).length >= bits.length * 0.75) {
      flush();
      found.push(...bits.filter(has));
    } else if (bits.length === 1 && line.split(' ').length <= 3 && known.has(bits[0])) run.push(bits[0]);
    else flush();
  }
  flush();
  return { top: [], mid: [...new Set(found)], base: [] };
}

/* Drop vague words, and anything after the start of an ingredient list */
export function tidy(row) {
  const out = [...row];
  for (const i of [9, 10, 11]) {
    const end = row[i].findIndex((n) => /^aqua\b/.test(n));
    out[i] = [...new Set((end < 0 ? row[i] : row[i].slice(0, end)).map(tidyNote))].filter((n) => n && !VAGUE.has(n));
  }
  return out;
}
const count = (row) => row[9].length + row[10].length + row[11].length;

/* Shops list one scent several times: sizes, old names, translations. Keep the best name and the fullest notes. */
export const keyOf = (brand, name) =>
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

/* One shop product to one row, or a reason it was skipped */
export function toRow(product, shop, known) {
  const title = product.title || '';
  if (NOT_PERFUME.test(`${title} ${product.product_type || ''}`) || /ambiance|candle|diffuser/.test(product.handle || ''))
    return { skip: 'not a perfume' };
  if (shop.vendor && !new RegExp(shop.vendor, 'i').test(product.vendor || '')) return { skip: 'another brand' };
  const name = cleanName(title, shop.brand, shop.cutDash);
  if (shop.skip?.includes(name) || (shop.skipIf && new RegExp(shop.skipIf, 'i').test(title))) return { skip: 'on the skip list' };
  if (!name || name.length > 60 || /\b(collection|collections|set|bundle)$/i.test(name)) return { skip: 'no clear name' };
  const text = plain(product.body_html || '');
  const strength =
    STRENGTHS.find(([r]) => r.test(`${title} ${product.product_type || ''}`)) ||
    STRENGTHS.find(([r]) => r.test(text)) ||
    (typeof shop.strength === 'string' ? [null, shop.strength] : null);
  const { top, mid, base } = listedNotes(text, known);
  const whom = /\b(pour homme|for men|for him)\b/i.test(title) ? 'm' : /\b(pour femme|for women|for her)\b/i.test(title) ? 'w' : 'u';
  const row = tidy([
    slug(`${shop.brand} ${name}`),
    name,
    shop.brand,
    0,
    strength?.[1] || '',
    /\b(women|femme)\b.*\bmen\b|\bmen\b.*\bwomen\b/i.test(title) ? 'u' : whom,
    shop.type || 'niche',
    0,
    [],
    top,
    mid,
    base,
    0,
    0,
    slug(`${shop.brand} ${name}`),
    product.handle ? new URL(`/products/${product.handle}`, shop.url).href : 'shop',
  ]);
  if (count(row) < 3) return { skip: strength ? 'fewer than 3 notes found' : 'not clearly a perfume' };
  // Part of a pyramid means part of the list was missed. Citrus only in the base means the labels were mixed up.
  const [t, m, b] = [row[9], row[10], row[11]],
    citrus = (l) => l.some((n) => /bergamot|lemon|grapefruit|mandarin|\blime\b/.test(n));
  if ((t.length > 0) + (m.length > 0) + (b.length > 0) === 1) [row[9], row[10], row[11]] = [[], [...t, ...m, ...b], []];
  else if (!t.length || !b.length || (citrus(b) && !citrus(t))) return { skip: 'note list looks incomplete or mixed up' };
  return strength ? { row } : { skip: 'strength not stated', name };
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

/* A row from a shop to an entry in the open list */
export function toEntry(row) {
  const [id, name, brand, , strength, whom, type, , , top, middle, base] = row;
  const e = { id, name, brand };
  if (strength) e.strength = strength;
  if (whom !== 'u') e.for = whom === 'm' ? 'men' : 'women';
  e.type = type;
  if (top.length || base.length) {
    if (top.length) e.top = top;
    if (middle.length) e.middle = middle;
    if (base.length) e.base = base;
  } else e.notes = middle;
  e.source = row[15];
  return e;
}

/* Shops are different servers, so several can be read at once. Each one still gets a pause between pages. */
async function readShops(shops, atOnce = 8) {
  const out = new Array(shops.length);
  let next = 0;
  const worker = async () => {
    while (next < shops.length) {
      const i = next++;
      out[i] = await catalogue(shops[i]).catch((e) => new Error(e.cause?.code || e.message));
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return out;
}

/* The entry in a list that is the same fragrance, preferring the same strength */
export function sameIn(list, row) {
  const k = keyOf(row[2], row[1]),
    hits = list.filter((o) => o[0] === row[0] || keyOf(o[2], o[1]) === k);
  return hits.find((o) => o[4] === row[4]) || hits[0] || lookalike(row, list);
}

async function main() {
  const args = process.argv.slice(2),
    only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
  for (const f of readAll().map(fill)) for (const n of new Set(ALL(f))) DF.set(n, (DF.get(n) || 0) + 1);
  const group = (rows) => Map.groupBy(rows, (r) => slug(r[2]));
  const open = readOpen(),
    byId = new Map(open.map((e) => [e.id, e])),
    unchecked = new Set(readUnchecked().map((e) => e.id)),
    ours = group(open.map(fromEntry)),
    tenml = group([...readTenml(), ...readUnchecked().map(fromEntry)]);
  const shops = JSON.parse(readFileSync(SHOPS, 'utf8')).filter((s) => !only || s.brand === only);
  const catalogues = await readShops(shops);
  const added = [];
  let fresh = 0;
  shops.forEach((shop, i) => {
    const products = catalogues[i];
    if (products instanceof Error) return console.log(`\n${shop.brand}: ${products.message}`);
    const key = slug(shop.brand),
      mine = ours.get(key) || [],
      theirs = tenml.get(key) || [],
      why = {},
      unsure = [],
      found = [],
      mixed = [],
      copies = [],
      lines = [];
    const perfumes = products.filter((p) => toRow(p, shop, DF).row);
    for (const p of products) {
      const { row, skip, name } = toRow(p, shop, DF);
      if (row && !sameIn([...mine, ...theirs], row) && isMixedBox(p, perfumes)) mixed.push(row[1]);
      else if (row) found.push(row);
      else {
        why[skip] = (why[skip] || 0) + 1;
        if (name) unsure.push(name);
      }
    }
    for (const row of merge(shop.keepEnding ? found : dropSharedEnding(found))) {
      const listed = sameIn(mine, row);
      if (listed) {
        if (keyOf(listed[2], listed[1]) === keyOf(row[2], row[1]) || listed[0] === row[0])
          why['already in the open list'] = (why['already in the open list'] || 0) + 1;
        else copies.push(`${row[1]} (looks like ${listed[1]})`);
        continue;
      }
      // Same fragrance as one of 10ML's: keep its id, so a rating saved under it still works
      const known = sameIn(theirs, row);
      if (known && !byId.has(known[0])) row[0] = known[0];
      if (byId.has(row[0])) continue;
      const e = toEntry(row);
      byId.set(e.id, e);
      added.push(e);
      mine.push(row);
      if (!known) fresh++;
      lines.push(
        `  ${known ? '=' : '+'} ${e.name} (${e.strength || '?'}): ${[e.top, e.middle, e.base, e.notes]
          .filter(Boolean)
          .map((l) => l.join(', '))
          .join(' / ')}`,
      );
    }
    console.log(`\n${shop.brand}: ${lines.length} to add`);
    for (const [reason, n] of Object.entries(why)) console.log(`  skipped ${n}: ${reason}`);
    if (unsure.length) console.log(`  strength not stated: ${unsure.slice(0, 12).join(', ')}`);
    if (mixed.length) console.log(`  left out, seems to be a mixed box: ${mixed.join(', ')}`);
    if (copies.length) console.log(`  left out, probably already in the list: ${copies.join(', ')}`);
    if (lines.length) console.log(lines.join('\n'));
  });
  console.log(`\n${added.length} to add: ${fresh} new to the app (+), ${added.length - fresh} it had from elsewhere (=)`);
  if (args.includes('--write') && added.length) {
    saveOpen([...byId.values()]);
    removeUnchecked(new Set(added.map((e) => e.id).filter((id) => unchecked.has(id))));
    console.log('Saved to data/open. Look over the notes before you publish them.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
