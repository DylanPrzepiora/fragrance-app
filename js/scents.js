/* Scent types, and how notes turn into them */

/* Scent types: code -> [name, colour] */
const A = {
    c: ['Citrus', '#ffd23f'],
    f: ['Clean', '#bfe6f5'],
    a: ['Aquatic', '#3f9fd0'],
    g: ['Green', '#7fb069'],
    h: ['Herbal', '#a3b18a'],
    l: ['Lavender', '#a99be0'],
    w: ['White floral', '#fff3dc'],
    r: ['Rose', '#f0729a'],
    y: ['Fruity', '#f4555a'],
    s: ['Sweet', '#f9a8c0'],
    v: ['Vanilla', '#f5dfa6'],
    n: ['Coconut', '#ffe8c7'],
    p: ['Warm spice', '#c8502b'],
    q: ['Peppery', '#e9a03b'],
    o: ['Woody', '#96693f'],
    b: ['Amber', '#d9822b'],
    m: ['Musk', '#ddd3d6'],
    d: ['Powdery', '#cdb9dc'],
    e: ['Leather', '#5b3425'],
    t: ['Tobacco, rum', '#8a4b1f'],
    u: ['Oud', '#3d2430'],
    k: ['Smoky', '#77706f'],
  },
  CODES = Object.keys(A);
/* Brands the main list lacks: house|name|scent types with a strength of 1 to 4. Approximate, no note list. */
const RAW = `Chanel|No. 5|d4w4m2v1`;
const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const parse = (s) => Object.fromEntries([...s.matchAll(/([a-z])(\d)/g)].map((m) => [m[1], +m[2]]));
const LEGACY = RAW.split('\n').map((l) => {
  const [house, name, n] = l.split('|');
  return {
    id: slug(house + ' ' + name),
    house,
    name,
    n: parse(n),
    rough: 1,
    icon: 1,
    type: 'designer',
    gender: '',
  };
});
/* How many fragrances use each note, filled in when the list loads */
const DF = new Map();
/* Which scent types a note or accord belongs to. Each rule that matches counts. */
const RULES = [
  [
    'c',
    /bergamot|lemon(?!grass)|mandarin|orange(?! (blossom|flower))|grapefruit|\blimes?\b|citr|yuzu|tangerine|clementine|pomelo|cedrat|kumquat|petitgrain|verbena|neroli|litsea/,
  ],
  ['f', /aldehyd|clean|fresh(?! spic)|cotton|soap|linen|ozon|laundry|white tea|hedione/],
  ['a', /aqua|marine|\bsea\b|seaweed|salt(?!ed)|^water|calone|mineral|driftwood/],
  [
    'g',
    /^green (?!mand|card|lem|app)|^green$|galbanum|violet lea|\bfig|grass|green tea|\btea$|\bmate\b|bamboo|moss|cucumber|rhubarb|\bhay\b|black ?currant bud|chypre/,
  ],
  [
    'h',
    /sage|basil|rosemary|thyme|mint|artemisia|juniper|aromatic|herb|cypress|eucalyptus|tarragon|coriander|chamomile|\bpine\b|\bfir\b|absinthe|davana|fougere/,
  ],
  ['l', /lavand|lavender|fougere/],
  [
    'w',
    /jasmin|tuberose|orange (blossom|flower)|neroli|ylang|gardenia|magnolia|\blily|white flo|frangipani|tiare|honeysuckle|floral|flowers?$|freesia|osmanthus|orchid|blossom|lotus|hyacinth|cyclamen|carnation|narcissus|lilac/,
  ],
  ['r', /\brose(?!mary|wood)|geranium|peony/],
  [
    'y',
    /apple|\bpear|peach|berry|berries|currant(?! bud)|cherry|plum|mango|lychee|\bfruit|passion ?fruit|jackfruit|dragon ?fruit|melon|apricot|pomegranate|banana|\bgrape\b|guava|quince|tropical|\bdates?\b|nectarine/,
  ],
  [
    's',
    /caramel|praline|honey(?!s)|sugar|chocolate|cocoa|coffee|marshmallow|toffee|sweet|gourmand|\bmilk|\bcream$|almond|nut\b|nutty|pistachio|candy/,
  ],
  ['v', /vanill|tonka|coumarin|benzoin|creamy|tolu/],
  ['n', /coconut|monoi|tiare|solar|coco de/],
  ['p', /cinnamon|clove|nutmeg|cardamom|saffron|cumin|allspice|warm spic|^spic|anise|licorice|liquorice/],
  ['q', /ginger|pepper(?!mint)|fresh spic/],
  ['o', /wood|cedar|sandal|vetiver|patchouli|\boak|birch|akigala|papyrus|iso e|cypriol|earthy|hinoki/],
  ['b', /amber|labdanum|cistus|ambrox|ambrof|styrax|resin|opoponax|myrrh|balsam|^warm$|benzoin|oriental/],
  ['m', /musk|ambrette|cashm|skin|civet|animalic|muscen/],
  ['d', /\biris|orris|violet(?! lea)|powder|heliotrope|mimosa|\brice|carrot/],
  ['e', /leather|suede|castoreum/],
  ['t', /tobacco|\brum\b|cognac|whisk|boozy|brandy|champagne|immortelle|amaretto|bourbon(?! van)/],
  ['u', /\boud|agarwood/],
  ['k', /incense|smok|\bcade\b|palo santo|olibanum|\btar\b/],
];
const TC = new Map(),
  types = (x) => {
    let t = TC.get(x);
    if (!t) TC.set(x, (t = RULES.filter((r) => r[1].test(x)).map((r) => r[0])));
    return t;
  };
const ALL = (f) => [...(f.top || []), ...(f.mid || []), ...(f.base || [])];
function blend(f) {
  const n = {},
    add = (x, w) => {
      const t = types(x);
      for (const c of t) n[c] = (n[c] || 0) + w / Math.sqrt(t.length);
    };
  (f.acc || []).forEach((a, i) => add(a, 2.2 / (1 + i * 0.25)));
  for (const [l, w] of [
    [f.top, 1.3],
    [f.mid, 1.8],
    [f.base, 1.8],
  ])
    for (const x of l || []) add(x, w / Math.sqrt(l.length));
  const e = Object.entries(n)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 9);
  return Object.fromEntries(e.length ? e : [['o', 0.01]]);
}
const fill = (a) => {
  const [id, name, house, year, conc, g, type, icon, acc, top, mid, base, lon, pro] = a;
  return prep({
    id,
    name,
    house,
    year,
    conc,
    gender: { u: 'unisex', m: 'men', w: 'women' }[g] || '',
    type,
    icon,
    acc,
    top,
    mid,
    base,
    lon,
    pro,
  });
};
const fold = (t) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '');
const prep = (f) => {
  f.n = f.n || blend(f);
  f.key = fold(f.house + ' ' + f.name + ' ' + (f.conc || ''));
  return f;
};

/* Pull notes out of pasted text. Uses Top, Middle and Base labels when they are there.
   Lists with commas are taken as typed. In sentences, only notes the list already knows are picked up. */
const clean = (t) =>
  t
    .toLowerCase()
    .replace(/[®™*•·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/* Where the legal ingredient list starts. Those are chemicals and carriers, not notes. */
const LABEL =
  /\bingredients?\b(?=[^.]{0,90}\b(?:alcohol|aqua|parfum)\b)|\b(?:sugar ?cane |sd )?alcohol\b|\baqua\b/i;
function readNotes(pasted, known) {
  const stop = pasted.search(LABEL),
    text = stop < 0 ? pasted : pasted.slice(0, stop);
  const out = { top: [], mid: [], base: [] },
    seen = new Set();
  const add = (slot, note) => {
    if (note.length > 1 && !seen.has(note) && seen.size < 40) {
      seen.add(note);
      out[slot].push(note);
    }
  };
  const label =
    /\b(top|head|opening|middle|mid|heart|base|dry ?down)(?: ?notes?)?(?: (?:are|is|of|include|includes))?\s*[:\-–—]\s*|\b(top|head|middle|heart|base) notes?\b(?: (?:are|is|of|include|includes))?\s*/gi;
  const slotOf = (w) => (/top|head|opening/i.test(w) ? 'top' : /base|dry/i.test(w) ? 'base' : 'mid');
  const marks = [...text.matchAll(label)],
    parts = marks.length
      ? marks.map((m, i) => [slotOf(m[1] || m[2]), text.slice(m.index + m[0].length, marks[i + 1]?.index)])
      : [['mid', text]];
  for (const [slot, raw] of parts) {
    const bits = raw
      .split(/[,;\n/|&•·]|\.\s|\.$|\band\b/i)
      .map(clean)
      .filter(Boolean);
    const typed = bits.filter((b) => b.split(' ').length <= 3 && (known.has(b) || types(b).length));
    if (bits.length > 1 && typed.length >= bits.length * 0.6) typed.forEach((b) => add(slot, b));
    else {
      const words = clean(raw)
        .replace(/[^\p{L}\p{N}' -]/gu, ' ')
        .split(/\s+/);
      for (let i = 0; i < words.length; i++)
        for (let n = 3; n > 0; n--) {
          const w = words.slice(i, i + n).join(' ');
          if (i + n <= words.length && known.has(w) && types(w).length) {
            add(slot, w);
            i += n - 1;
            break;
          }
        }
    }
  }
  return out;
}

export { readNotes, A, CODES, DF, LEGACY, ALL, parse, types, fill, fold, prep };
