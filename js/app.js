/* Screens, saving and events */
import { A, CODES, DF, ALL, parse, types, fill, fold, prep, readNotes } from './scents.js';
import { TAGS, vec, learn } from './taste.js';
import { loadList } from './list.js';
import { loadAll, save } from './store.js';
let BASE = [],
  IDX = new Map();
/* Five plain answers instead of a 1 to 10 scale. Older number ratings show under the closest answer. */
const LEVEL = [
  [1.5, 'Hated it', 'M7 17q5-5 10 0'],
  [3.5, 'Not for me', 'M8 16q4-2.500 8 0'],
  [5.5, 'It was okay', 'M8 15.500h8'],
  [7.5, 'Liked it', 'M8 14.500q4 3 8 0'],
  [9.5, 'Loved it', 'M7 13.500q5 6.500 10 0'],
];
const near = (s) => LEVEL.reduce((b, l, i) => (Math.abs(l[0] - s) < Math.abs(LEVEL[b][0] - s) ? i : b), 0);
const verdict = (g) =>
  model.n < 3 || g.sure < 0.25 ? '' : g.p >= 7.3 ? 'Good bet' : g.p >= 6 ? 'Sample first' : 'Probably skip';
const sureness = (g) =>
  model.n < 3 || g.sure < 0.35 ? 'low' : g.sure < 0.62 || model.n < 8 ? 'medium' : 'high';
const pct = (g) => Math.round(g.p * 10) + '%';
const $ = (i) => document.getElementById(i),
  esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let S = {},
  ready = false,
  tab = 'you',
  q = '',
  typ = '',
  pool = 'icon',
  aud = '',
  own = '',
  open = null,
  cd = null,
  model = learn([]),
  sure2 = null,
  live = [],
  form = { name: '', house: '', text: '' };
let CU = [],
  CUK = '';
const custom = () => {
  const e = Object.entries(S).filter(([, d]) => d.kind === 'custom'),
    k = JSON.stringify(e);
  if (k !== CUK) {
    CUK = k;
    CU = e.map(([id, d]) =>
      prep({
        id,
        house: d.house || '',
        name: d.name,
        year: d.year,
        conc: d.conc || '',
        acc: d.acc || [],
        top: d.top || [],
        mid: d.mid || [],
        base: d.base || [],
        n: d.notes ? parse(d.notes) : undefined,
        rough: d.notes ? 1 : 0,
        icon: 1,
        type: '',
        gender: '',
        custom: 1,
        src: d.src || '',
      }),
    );
  }
  return CU;
};
const cat = () => [...custom(), ...BASE],
  by = (id) => IDX.get(id) || custom().find((f) => f.id === id) || live.find((f) => f.id === id);
const rated = () =>
  Object.keys(S)
    .filter((k) => k.startsWith('r-'))
    .map((k) => [by(k.slice(2)), S[k]])
    .filter((x) => x[0])
    .map(([f, r]) => ({ ...f, ...r, id: f.id }));
const tests = () =>
  Object.entries(S)
    .filter(([, d]) => d.kind === 'test')
    .map(([id, d]) => ({ ...d, id }))
    .sort((a, b) => b.start - a.start);
let tt;
const toast = (m) => {
  const d = $('dlg');
  (d.open ? d : document.body).append($('toast'));
  $('toast').textContent = m;
  clearTimeout(tt);
  tt = setTimeout(() => ($('toast').textContent = ''), 3500);
};
function put(id, d) {
  if (!ready) return toast('Still loading your ratings. Try again in a moment.');
  if (d) S[id] = d;
  else delete S[id];
  save(id, d, S).catch(() => toast('That did not save. Try again.'));
  draw();
}
/* Bottles: 3D renders of six original shapes. Each brand keeps one shape, and the liquid takes the main scent's colour. */
const JUICE = {
  c: '#ffd84a',
  f: '#b9e2f2',
  a: '#5fb4dc',
  g: '#a5c65a',
  h: '#bccb86',
  l: '#b7a5e6',
  w: '#fbe3a6',
  r: '#f59ab4',
  y: '#f7736b',
  s: '#f6a3b5',
  v: '#f0bd62',
  n: '#f8d9a8',
  p: '#d9632f',
  q: '#f0a63e',
  o: '#cf9350',
  b: '#e08a2c',
  m: '#ecd2cd',
  d: '#cdb3de',
  e: '#8a4a2a',
  t: '#a8551d',
  u: '#6e2f3a',
  k: '#8d8078',
};
const hue = (c) => A[c]?.[1] || '#e6cfd6',
  lead = (f) => Object.entries(f.n).sort((a, b) => b[1] - a[1])[0]?.[0],
  main = (f) => hue(lead(f));
const bottle = (f, big) => {
  const h = [...f.house].reduce((t, x) => (t * 31 + x.charCodeAt(0)) % 9973, 7) % 6;
  return `<span class="bt s${h}" style="--j:${JUICE[lead(f)] || '#f0bd62'}" aria-hidden="true"><img src="assets/bottle-${h}${big ? '' : '-s'}.webp" alt="" width="2" height="3" decoding="async"><i></i></span>`;
};
const names = (f, n = 3) =>
  Object.entries(f.n)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([c]) => A[c]?.[0])
    .join(', ');
const pub = (id) => {
  const d = S['k-' + id];
  return d ? { v: (d.score / d.of) * 10, votes: d.votes } : null;
};
const word = (f) => {
  const r = S['r-' + f.id];
  if (r) return ['', LEVEL[near(r.score)][1], 'your rating'];
  const g = model.guess(f),
    v = verdict(g);
  return v ? [v === 'Good bet' ? 'hi' : v === 'Probably skip' ? 'lo' : '', pct(g), v] : ['lo', '', ''];
};
const row = (f) => {
  const [c, a, b] = word(f);
  return `<button class="row" data-open="${esc(f.id)}">${bottle(f)}<span><h3>${esc(f.name)}</h3><small>${esc(f.house)}</small><small>${names(f)}</small></span><span class="sc ${c}" ${S['r-' + f.id] ? 'style="font-size:15px"' : ''}>${a}<small>${b}</small></span></button>`;
};
const list = (l) => `<div class="list">${l.map(row).join('')}</div>`;
const cell = (f) =>
  `<button data-open="${esc(f.id)}">${bottle(f)}${esc(f.name)}<small>${esc(f.house)}</small></button>`;
const dur = (ms) => {
  const m = Math.max(0, Math.floor(ms / 6e4));
  return `${Math.floor(m / 60)}h ${m % 60}m`;
};
const lasted = (id) => {
  const h = tests()
    .filter((t) => t.frag === id && t.end)
    .map((t) => (t.end - t.start) / 36e5)
    .sort((a, b) => a - b);
  return h.length ? h[h.length >> 1] : null;
};
const why = (f) => {
  const g = model.guess(f),
    t = g.parts
      .map((p, i) => [A[CODES[i]][0].toLowerCase(), p])
      .concat(g.np)
      .filter((x) => Math.abs(x[1]) > 0.07)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])),
    u = [],
    d = [];
  for (const [k, v] of t) {
    const l = v > 0 ? u : d;
    if (l.length < 3 && !u.includes(k) && !d.includes(k)) l.push(k);
  }
  return [u, d];
};
const and = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1));
const POOLS = {
  icon: 'Well known',
  designer: 'Designer',
  niche: 'Niche',
  'middle-eastern': 'Middle Eastern',
  all: 'Everything',
};
const forMe = (f) => !aud || !f.gender || f.gender === 'unisex' || f.gender === aud,
  inPool = (f) => (pool === 'all' || (pool === 'icon' ? f.icon : f.type === pool)) && forMe(f);
const STARTER = [
  'better-world-fragrance-house-cloudar',
  'tom-ford-eau-de-soleil-blanc',
  'chanel-bleu-de-chanel-edp',
  'dior-sauvage-edt',
  'creed-aventus',
  'yves-saint-laurent-black-opium',
  'maison-francis-kurkdjian-baccarat-rouge-540',
  'giorgio-armani-acqua-di-gio',
  'jean-paul-gaultier-le-male',
  'paco-rabanne-1-million',
  'chanel-coco-mademoiselle',
  'versace-eros',
  'le-labo-santal-33',
  'lattafa-khamrah',
  'ralph-lauren',
  'dolce-gabbana-light-blue',
  'tom-ford-tobacco-vanille',
  'nautica-voyage',
];
const V = {
  you() {
    if (model.n < 3) {
      const left = 3 - model.n,
        l = STARTER.map(by).filter((f) => f && !S['r-' + f.id]);
      return `<h1>Pick ${left} you${model.n ? ' also' : ''} know</h1><p class="s">Say what you thought of each, and you'll get matches for your taste. Include one you didn't like.</p><div class="steps" role="img" aria-label="${model.n} of 3 rated">${[0, 1, 2].map((i) => `<i class="${i < model.n ? 'on' : ''}"></i>`).join('')}</div><div class="grid">${l.map(cell).join('')}</div><button class="btn" style="width:100%" data-tab="find">Search for a different one</button>`;
    }
    const g = cat()
      .filter((f) => !S['r-' + f.id] && inPool(f))
      .map((f) => ({ f, ...model.guess(f) }))
      .filter((x) => verdict(x))
      .sort((a, b) => b.p - a.p);
    const pick = (l, n) => {
      const c = {};
      return l
        .filter((x) => (c[x.f.house] = (c[x.f.house] || 0) + 1) < 3)
        .slice(0, n)
        .map((x) => x.f);
    };
    const good = pick(
        g.filter((x) => x.p >= 6),
        19,
      ),
      bad = pick(g.filter((x) => x.p < 5.5).reverse(), 4),
      t = good[0];
    return `<div class="head"><h1>For you</h1><select id="aud" aria-label="Who it is for" style="width:auto;min-height:44px;border-radius:22px">${[
      ['', 'Anyone'],
      ['men', 'For men'],
      ['women', 'For women'],
    ]
      .map(([k, n]) => `<option value="${k}" ${aud === k ? 'selected' : ''}>${n}</option>`)
      .join('')}</select></div>
<div class="slide">${Object.entries(POOLS)
      .map(
        ([k, n]) =>
          `<button class="pill ${pool === k ? 'on' : ''}" data-pool="${k}" aria-pressed="${pool === k}">${n}</button>`,
      )
      .join('')}</div>
${t ? `<button class="pick" style="--t:${main(t)}" data-open="${esc(t.id)}">${bottle(t, 1)}<span><b>${pct(model.guess(t))}<span>your best match</span></b><h2>${esc(t.name)}</h2><p>${esc(t.house)}</p>${why(t)[0].length ? `<p style="margin-top:10px">You like ${esc(and(why(t)[0]))}</p>` : ''}</span></button>${good.length > 1 ? `<h2>Try next</h2>${list(good.slice(1))}` : ''}` : '<p class="note">Nothing stands out in this group yet. Try another group, or rate a few more fragrances.</p>'}
${bad.length ? `<h2>Probably not for you</h2>${list(bad)}` : ''}`;
  },
  find: () =>
    `<h1>Search</h1><input id="q" type="search" enterkeyhint="search" autocomplete="off" aria-label="Fragrance, brand or note" placeholder="Fragrance, brand or note" value="${esc(q)}"><div id="res">${results()}</div>`,
  shelf() {
    const r = rated().sort((a, b) => b.score - a.score),
      l = r.filter((x) => own === '' || !!x.own === (own === '1')),
      on = tests().filter((t) => !t.end),
      done = tests().filter((t) => t.end && by(t.frag));
    return `<div class="head"><h1>My shelf</h1><button class="btn" data-act="add">Add new</button></div>
${on.map((t) => `<div class="note"><h3>Testing ${esc(by(t.frag)?.name || 'a removed fragrance')}</h3><p class="clock" data-clock="${+t.start}">${dur(Date.now() - t.start)}</p><p class="s">Smell your skin now and then. Tap when you can't smell it any more.</p><div class="wrap"><button class="btn go" data-gone="${t.id}">It's gone</button><button class="btn" data-drop="${t.id}">Cancel test</button></div></div>`).join('')}
${
  r.length
    ? `<div class="wrap">${[
        ['', 'All'],
        ['1', 'I own'],
        ['0', 'Only smelled'],
      ]
        .map(
          ([k, n]) =>
            `<button class="pill ${own === k ? 'on' : ''}" data-shelf="${k}" aria-pressed="${own === k}">${n}</button>`,
        )
        .join('')}</div>${
        own === ''
          ? [
              [
                'I own',
                r.filter((x) => x.own),
                'Nothing marked as owned yet. Open a fragrance and tap I own it.',
              ],
              [
                'Only smelled',
                r.filter((x) => !x.own),
                'Nothing here. Everything you rated is marked as owned.',
              ],
            ]
              .map(([n, a, e]) => `<h2>${n}</h2>${a.length ? list(a) : `<p class="s">${e}</p>`}`)
              .join('')
          : l.length
            ? list(l)
            : `<p class="s">${own === '1' ? 'Nothing marked as owned yet. Open a fragrance and tap I own it.' : 'Nothing here. Everything you rated is marked as owned.'}</p>`
      }`
    : '<p class="note">Fragrances you rate show up here. Find one you know in Search.</p>'
}
${
  done.length
    ? `<h2>How long they lasted on you</h2><div class="list">${done
        .map((t) => {
          const f = by(t.frag);
          return `<button class="row" data-open="${esc(f.id)}">${bottle(f)}<span><h3>${esc(f.name)}</h3><small>${new Date(t.start).toLocaleDateString()}</small></span><span class="sc">${dur(t.end - t.start)}</span></button>`;
        })
        .join('')}</div>`
    : ''
}`;
  },
  taste() {
    const r = rated(),
      w = CODES.map((c, i) => [c, model.w[i]])
        .filter((x) => Math.abs(x[1]) > 0.12)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])),
      up = w.filter((x) => x[1] > 0).slice(0, 7),
      dn = w.filter((x) => x[1] < 0).slice(0, 7),
      mx = Math.max(...w.map((x) => Math.abs(x[1])), 0.3);
    const bars = (l) =>
      l
        .map(
          ([c, v]) =>
            `<div class="bar" style="--t:${A[c][1]}">${A[c][0]}<i style="width:${(Math.abs(v) / mx) * 100}%"></i></div>`,
        )
        .join('') || '<p class="s">Nothing clear yet.</p>';
    const err =
      r.length > 4
        ? (r.reduce((t, x) => t + Math.abs(learn(r.filter((y) => y !== x)).guess(x).p - x.score), 0) /
            r.length) *
          10
        : null;
    return `<h1>My taste</h1>${r.length < 3 ? `<p class="note">Rate ${3 - r.length} more to see what you tend to like.</p>` : `<h2>You tend to like</h2><div>${bars(up)}</div><h2>You tend to avoid</h2><div>${bars(dn)}</div><h2>How good are the matches?</h2><p>${err == null ? 'Rate at least 5 fragrances to check.' : `When it hides one of your ${r.length} ratings and guesses it, it's off by about ${Math.round(err)} points out of 100. ${err < 15 ? 'That is useful.' : 'That is still rough, and more ratings should help.'}`}</p>`}
<h2>Move or back up your ratings</h2><p class="s">Ratings are saved only on this device. Copy them to keep a backup or move to another one.</p><div class="wrap"><button class="btn" data-act="copy">Copy my ratings</button><button class="btn" data-act="paste">Paste ratings</button></div>
<h2>About the list</h2><p class="s">${BASE.length.toLocaleString()} fragrances. ${CREDIT}, copied December 2026, plus some added from brands, shops and reviews. A match is about your taste, not quality, so sample before you buy.</p>`;
  },
};
const CREDIT =
  'Data: <a target="_blank" rel="noopener" href="https://10ml.com/perfume-api">10ML Fragrance Index</a>';
/* Short names people type for brands */
const NICK = {
  lv: 'louis vuitton',
  ysl: 'yves saint laurent',
  mfk: 'maison francis kurkdjian',
  jpg: 'jean paul gaultier',
  pdm: 'parfums de marly',
  tf: 'tom ford',
  ck: 'calvin klein',
  'd&g': 'dolce gabbana',
  dg: 'dolce gabbana',
  bwfh: 'better world fragrance house',
  drake: 'better world fragrance house',
  adg: 'acqua di gio',
  br540: 'baccarat rouge 540',
  jhag: 'juliette has a gun',
};
/* Is a within a couple of typos of b? */
function typo(a, b) {
  const max = a.length > 6 ? 2 : a.length > 3 ? 1 : 0;
  if (!max || Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= max;
}
function results() {
  const t = fold(q.trim()),
    all = cat();
  if (!t && !typ)
    return `<h2 style="margin-bottom:14px">Browse by scent</h2><div class="tiles">${['c', 'f', 'a', 'w', 'r', 'y', 'v', 's', 'n', 'p', 'o', 'm', 'l', 'g', 'e', 't', 'u', 'k'].map((c) => `<button data-typ="${c}" style="--t:${A[c][1]}">${A[c][0]}</button>`).join('')}</div>`;
  if (typ && !t) {
    const i = CODES.indexOf(typ),
      l = all
        .map((f) => [f, vec(f).x[i] + (f.icon ? 0.35 : 0)])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 40)
        .map((x) => x[0]);
    return `<div class="head"><h2>${A[typ][0]}</h2><button class="btn" data-typ="">All scents</button></div>${list(l)}`;
  }
  const w = t.split(/\s+/).flatMap((x) => (NICK[x] || x).split(' ')),
    nm = [],
    nt = [];
  for (const f of all) {
    if (w.every((x) => f.key.includes(x))) nm.push(f);
    else if (!NICK[t] && nt.length < 400 && ALL(f).some((x) => fold(x).includes(t))) nt.push(f);
  }
  /* Few results by name: also offer ones that are a typo away */
  const maybe = [];
  if (nm.length < 3 && nt.length < 3)
    for (const f of all) {
      if (nm.includes(f) || nt.includes(f)) continue;
      const words = f.key.split(/[^\p{L}\p{N}&]+/u);
      if (w.every((x) => words.some((y) => y.startsWith(x) || typo(x, y)))) maybe.push(f);
    }
  const so = (a, b) => (b.icon || 0) - (a.icon || 0) || a.name.length - b.name.length;
  nm.sort(so);
  nt.sort(so);
  maybe.sort(so);
  const hit = [...nm, ...nt],
    lv = live.filter((f) => w.every((x) => f.key.includes(x)) && !IDX.has(f.id) && !S[f.id]);
  return (
    (hit.length ? list(hit.slice(0, 60)) : '') +
    (maybe.length ? `<h2 style="margin:24px 0 4px">Did you mean</h2>${list(maybe.slice(0, 40))}` : '') +
    (lv.length ? `<h2 style="margin:24px 0 4px">New at 10ML</h2>${list(lv)}` : '') +
    (!hit.length && !lv.length && !maybe.length
      ? '<p class="note">Not in the list. It may be new, so add it with the notes from the brand\'s page.</p>'
      : hit.length > 60
        ? `<p class="s" style="margin-top:14px">Showing 60 of ${hit.length}. Type more to narrow it down.</p>`
        : '') +
    '<button class="btn" style="width:100%;margin-top:18px" data-act="add">Add a fragrance that\'s missing</button>'
  );
}
/* Searches with fewer than 5 results also ask 10ML for anything newer than the saved list */
let lt;
const ask = () => {
  clearTimeout(lt);
  if (q.trim().length < 3 || $('res').querySelectorAll('.row').length >= 5) return;
  lt = setTimeout(async () => {
    const s = q.trim();
    try {
      const r = await fetch(
        'https://mcp.10ml.com/api/v1/perfumes?' + new URLSearchParams({ q: s, limit: 8, format: 'detailed' }),
      );
      if (!r.ok) return;
      for (const x of (await r.json()).results || [])
        if (!IDX.has(x.id) && !KNOWN.has(x.id) && !live.some((f) => f.id === x.id))
          live.push(
            prep({
              id: x.id,
              name: x.name,
              house: x.house,
              year: x.year || 0,
              conc: x.concentration || '',
              gender: x.gender || '',
              type: '',
              icon: 0,
              acc: x.accords || [],
              top: x.pyramid?.top || [],
              mid: x.pyramid?.heart || [],
              base: x.pyramid?.base || [],
              isLive: 1,
            }),
          );
      if (q.trim() === s && tab === 'find') $('res').innerHTML = results();
    } catch {}
  }, 700);
};
function draw() {
  model = learn(rated());
  for (const b of $('nav').children) {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
  }
  if (!ready) return;
  if (document.activeElement?.id === 'q' && tab === 'find') $('res').innerHTML = results();
  else $('main').innerHTML = V[tab]();
  if (open) sheet();
}
const X =
  '<button class="x" data-act="close" aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button>';
const findNotes = () =>
  'https://www.google.com/search?q=' +
  encodeURIComponent(`${form.house} ${form.name} fragrance top middle base notes`.trim());
/* Opens the submission form on GitHub with what the person already typed */
const submitUrl = (f) =>
  'https://github.com/DylanPrzepiora/fragrance-app/issues/new?' +
  new URLSearchParams({
    template: 'fragrance.yml',
    title: `Add: ${f.house} ${f.name}`,
    brand: f.house,
    name: f.name,
    ...(f.top?.length || f.base?.length
      ? { top: (f.top || []).join(', '), middle: (f.mid || []).join(', '), base: (f.base || []).join(', ') }
      : { notes: (f.mid || []).join(', ') }),
  });
const got = (n, any) =>
  any
    ? `<p class="s">Found ${any} note${any > 1 ? 's' : ''}. Fix the text above if something is wrong.</p>${pyramid(n)}`
    : form.text.trim()
      ? '<p class="s">No notes found yet. Try typing them with commas between, like bergamot, jasmine, musk.</p>'
      : '';
function pyramid(f) {
  if (f.rough)
    return '<h3>Notes</h3><p class="s">No note list yet, so the match uses approximate scent types.</p>';
  const L = [
      ['Top', 'first 15 minutes or so', f.top],
      ['Middle', 'the next few hours', f.mid],
      ['Base', 'what stays on your skin', f.base],
    ],
    got = L.filter((x) => x[2]?.length);
  const dd = (l) =>
    `<dd>${l.map((x) => `<span style="--t:${hue(types(x)[0])}">${esc(x)}</span>`).join('')}</dd>`;
  return got.length === 1
    ? `<h3>Notes</h3><dl><div>${dd(got[0][2])}</div></dl><p class="s">This one isn't split into top, middle and base.</p>`
    : `<h3>Notes</h3><dl>${L.map(([t, s, l]) => `<div><dt>${t} <span>${s}</span></dt>${l?.length ? dd(l) : '<dd class="s">Not listed</dd>'}</div>`).join('')}</dl>`;
}
/* What the person has picked but not saved yet */
let draft = null,
  leaving = false;
const begin = (id) => {
  const r = S['r-' + id];
  open = id;
  cd = null;
  leaving = false;
  draft = { score: r?.score || 0, own: !!r?.own, tags: [...(r?.tags || [])] };
};
const changed = () => {
  if (!draft || !by(open)) return false;
  const r = S['r-' + open];
  return (
    draft.score !== (r?.score || 0) ||
    draft.own !== !!r?.own ||
    [...draft.tags].sort().join() !== [...(r?.tags || [])].sort().join()
  );
};
function saveBar(r) {
  if (leaving)
    return `<div class="save"><p>${r ? 'Save your changes?' : 'Add this before you go?'}</p><div class="wrap"><button class="btn go" data-act="commit">${r ? 'Save' : 'Add it'}</button><button class="btn" data-act="discard">Don't save</button></div></div>`;
  if (r && !changed())
    return '<div class="save done"><p>On your shelf</p><button class="btn" data-act="close">Done</button></div>';
  return `<div class="save"><button class="btn go" data-act="commit" ${draft.score ? '' : 'disabled'}>${r ? 'Save changes' : draft.score ? 'Add to my shelf' : 'Pick a rating to add it'}</button></div>`;
}
function sheet() {
  const d = $('dlg'),
    keep = d.open && d.dataset.id === open ? d.scrollTop : 0;
  let h;
  $('toast').parentNode === d && document.body.append($('toast'));
  if (open === 'add') {
    const n = readNotes(form.text, DF),
      any = n.top.length + n.mid.length + n.base.length;
    h = `${X}<div class="body"><h2>Add a missing fragrance</h2><label>Name<input id="f-name" data-f="name" maxlength="80" autocomplete="off" value="${esc(form.name)}"></label><label>Brand<input id="f-house" data-f="house" maxlength="80" autocomplete="off" value="${esc(form.house)}"></label><label>Notes<textarea id="f-text" data-f="text" rows="5" maxlength="4000" placeholder="Paste the notes or description from a shop or the brand's page">${esc(form.text)}</textarea></label><p><a target="_blank" rel="noopener" id="f-find" href="${findNotes()}">Find its notes online</a></p><div id="f-got">${got(n, any)}</div></div><div class="save"><button class="btn go" data-act="saveadd">Next: rate it</button></div>`;
  } else if (open === 'paste')
    h = `${X}<div class="body"><h2>Paste ratings</h2><p class="s">On your other device, open My taste and tap Copy my ratings. Paste the text here. Ratings already on this device stay unless the pasted ones cover the same fragrance.</p><label>Copied ratings<input id="pv" autocomplete="off"></label><button class="btn go" style="width:100%" data-act="dopaste">Add these ratings</button></div>`;
  else {
    const f = by(open);
    if (!f) {
      open = null;
      d.close();
      return;
    }
    const r = S['r-' + f.id],
      g = model.guess(f),
      v = verdict(g),
      [up, dn] = why(f),
      k = pub(f.id),
      ls = lasted(f.id),
      on = tests().some((t) => t.frag === f.id && !t.end),
      u =
        'https://www.google.com/search?q=' +
        encodeURIComponent(f.house + ' ' + f.name + ' fragrance rating votes Fragrantica Parfumo');
    h = `${X}<div style="--t:${main(f)}"><div class="top">${bottle(f, 1)}<div><h2>${esc(f.name)}</h2><p>${esc(f.house)}</p><p style="font-size:15px">${esc([f.conc, f.year].filter(Boolean).join(', '))}</p></div></div></div><div class="body">
<div class="two"><div>${r ? 'Your rating' : 'Your match'}<b${r ? ' class="w"' : ''}>${r ? LEVEL[near(r.score)][1] : v ? pct(g) : '?'}</b><span class="s">${r ? (r.own ? 'You own this' : 'Only smelled') : v || `Rate ${Math.max(1, 3 - model.n)} more ${model.n < 3 ? 'first' : 'like it'}`}</span></div><button data-act="cedit">Community<b>${k ? k.v.toFixed(1) : 'Add'}</b><span class="s">${k ? `out of 10${k.votes ? `, ${k.votes.toLocaleString()} votes` : ''}` : 'Type in a rating'}</span></button></div>
${cd ? `<div class="note"><p>Find the score on a review site, then enter it here. <a target="_blank" rel="noopener" href="${u}">Look it up</a></p><div class="tri"><label>Score<input id="cs" data-c="score" inputmode="decimal" value="${esc(cd.score)}"></label><label>Out of<select id="co" data-c="of"><option ${cd.of == 5 ? 'selected' : ''}>5</option><option ${cd.of == 10 ? 'selected' : ''}>10</option></select></label><label>Votes<input id="cv" data-c="votes" inputmode="numeric" value="${esc(cd.votes)}"></label></div><div class="wrap"><button class="btn go" data-act="csave">Save rating</button><button class="btn" data-act="ccancel">Cancel</button></div></div>` : ''}
${k && k.votes && k.votes < 100 ? '<p class="s">Few votes so far, so the community score could move a lot.</p>' : ''}
${v && !r && (up.length || dn.length) ? `<p>${up.length ? `You tend to like ${esc(and(up))}. ` : ''}${dn.length ? `You tend to avoid ${esc(and(dn))}. ` : ''}<span class="s">Confidence is ${sureness(g)}.</span></p>` : ''}
<h3>${draft.score ? 'What you thought' : 'Have you smelled it?'}</h3><div class="five">${LEVEL.map(([s, t, m], i) => `<button data-score="${s}" class="${draft.score && near(draft.score) === i ? 'on' : ''}" aria-pressed="${!!draft.score && near(draft.score) === i}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8.500 9.500v.1M15.500 9.500v.1" stroke-width="2.600"/><path d="${m}"/></svg>${t}</button>`).join('')}</div>
${
  draft.score
    ? `<h3>Do you own it?</h3><div class="wrap">${[
        ['', 'Only smelled it'],
        ['1', 'I own it'],
      ]
        .map(
          ([o, n]) =>
            `<button class="pill ${draft.own === !!o ? 'on' : ''}" data-own="${o}" aria-pressed="${draft.own === !!o}">${n}</button>`,
        )
        .join(
          '',
        )}</div><h3>What stood out? <span class="s">Optional</span></h3><div class="wrap">${Object.entries(
        TAGS,
      )
        .map(
          ([t, x]) =>
            `<button class="pill ${draft.tags.includes(t) ? 'on' : ''}" data-tag="${t}" aria-pressed="${draft.tags.includes(t)}">${x[0]}</button>`,
        )
        .join('')}</div>`
    : ''
}
${pyramid(f)}
<h3>How long it lasts</h3><p>${ls != null ? `About ${dur(ls * 36e5)} on your skin. ` : ''}${f.lon ? `10ML's editors give it ${f.lon} out of 5 for how long it lasts and ${f.pro} out of 5 for how far it carries.` : ls != null ? '' : "Everyone's skin is different, so time it on yours."}</p><button class="btn" style="width:100%" data-act="test" ${on ? 'disabled' : ''}>${on ? 'Test running' : 'Time it on my skin'}</button>
<p class="s">${f.custom && !f.src ? 'Added by you' : f.rough ? 'Approximate entry' : /^https:/.test(f.from || '') ? `Notes from <a target="_blank" rel="noopener" href="${esc(f.from)}">${esc(new URL(f.from).hostname.replace(/^www\./, ''))}</a>` : f.from ? 'Notes from the brand, a shop or a review' : CREDIT}</p>${f.custom && !f.src ? `<p><a target="_blank" rel="noopener" href="${esc(submitUrl(f))}">Submit it for everyone</a> <span class="s">Needs a free GitHub account.</span></p>` : ''}${f.custom ? `<button class="btn" data-act="del">${sure2 === f.id ? 'Tap again to delete' : 'Delete this fragrance'}</button>` : ''}${r ? '<button class="btn" data-act="unrate">Remove from my shelf</button>' : ''}</div>${saveBar(r)}`;
  }
  d.innerHTML = h;
  d.dataset.id = open;
  if (!d.open) d.showModal();
  d.scrollTop = keep;
}
/* Closing with something unsaved asks first */
const leave = () => {
  if (changed() && draft.score && !leaving) {
    leaving = true;
    sheet();
  } else shut();
};
const shut = () => {
  draft = null;
  leaving = false;
  open = null;
  cd = null;
  sure2 = null;
  $('dlg').close();
};
$('dlg').addEventListener('cancel', (e) => {
  if (changed() && draft.score && !leaving) {
    e.preventDefault();
    leave();
  }
});
$('dlg').addEventListener('close', () => {
  open = null;
  cd = null;
  sure2 = null;
  document.body.append($('toast'));
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') {
    q = t.value;
    typ = '';
    $('res').innerHTML = results();
    ask();
  }
  if (t.dataset.f) {
    form[t.dataset.f] = t.value;
    const n = readNotes(form.text, DF);
    if ($('f-got')) $('f-got').innerHTML = got(n, n.top.length + n.mid.length + n.base.length);
    if ($('f-find')) $('f-find').href = findNotes();
  }
  if (t.dataset.c && cd) cd[t.dataset.c] = t.value;
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'aud') {
    aud = e.target.value;
    draw();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'q') e.target.blur();
});
const keepLive = () => {
  const f = by(open);
  if (f?.isLive && !S[f.id])
    S[f.id] = {
      kind: 'custom',
      src: '10ml',
      name: f.name,
      house: f.house,
      year: f.year,
      conc: f.conc,
      acc: f.acc,
      top: f.top,
      mid: f.mid,
      base: f.base,
    };
};
document.addEventListener('click', (e) => {
  if (e.target === $('dlg')) return leave();
  const b = e.target.closest('button');
  if (!b) return;
  const x = b.dataset,
    k = 'r-' + open,
    r = S[k];
  if (x.tab) {
    tab = x.tab;
    q = '';
    typ = '';
    draw();
    scrollTo(0, 0);
    if (tab === 'find' && b.closest('main')) $('q').focus();
  } else if (x.open) {
    begin(x.open);
    sheet();
  } else if ('typ' in x) {
    typ = x.typ;
    q = '';
    $('q').value = '';
    $('res').innerHTML = results();
    scrollTo(0, 0);
  } else if (x.pool) {
    pool = x.pool;
    const l = b.parentNode.scrollLeft;
    draw();
    document.querySelector('.slide').scrollLeft = l;
  } else if ('shelf' in x) {
    own = x.shelf;
    draw();
  } else if (x.score) {
    draft.score = +x.score;
    leaving = false;
    sheet();
  } else if ('own' in x) {
    draft.own = !!x.own;
    leaving = false;
    sheet();
  } else if (x.tag) {
    const t = draft.tags;
    draft.tags = t.includes(x.tag) ? t.filter((y) => y !== x.tag) : [...t, x.tag];
    leaving = false;
    sheet();
  } else if (x.gone) {
    put(x.gone, { ...S[x.gone], end: Date.now() });
    toast('Saved how long it lasted.');
  } else if (x.drop) put(x.drop, null);
  else if (x.act === 'close') leave();
  else if (x.act === 'discard') shut();
  else if (x.act === 'commit') {
    if (!draft.score) {
      leaving = false;
      sheet();
      return toast('Pick a rating first.');
    }
    if (!ready) return toast('Still loading. Try again in a moment.');
    keepLive();
    const f = by(open),
      to = draft;
    shut();
    put(k, { kind: 'rating', ...r, ...to, at: Date.now() });
    toast(
      r
        ? `Saved your changes to ${f.name}.`
        : model.n < 3
          ? `${f.name} is on your shelf. Rate ${3 - model.n} more to get matches.`
          : model.n === 3
            ? `${f.name} is on your shelf. Your matches are ready in For you.`
            : `${f.name} is on your shelf.`,
    );
  } else if (x.act === 'cedit') {
    const d = S['k-' + open];
    cd = d ? { score: d.score, of: d.of, votes: d.votes || '' } : { score: '', of: 5, votes: '' };
    sheet();
    $('cs').focus();
  } else if (x.act === 'ccancel') {
    cd = null;
    sheet();
  } else if (x.act === 'csave') {
    const n = parseFloat(String(cd.score).replace(',', '.')),
      of = +cd.of,
      vt = parseInt(String(cd.votes).replace(/\D/g, '')) || 0;
    if (!(n > 0 && n <= of)) return toast(`Enter a score up to ${of}.`);
    if (!ready) return toast('Still loading. Try again in a moment.');
    cd = null;
    keepLive();
    put('k-' + open, { kind: 'public', score: n, of, votes: vt, at: Date.now() });
  } else if (x.act === 'add') {
    form = { name: q, house: '', text: '' };
    open = 'add';
    sheet();
  } else if (x.act === 'saveadd') {
    const { top, mid, base } = readNotes(form.text, DF);
    if (!form.name.trim() || top.length + mid.length + base.length < 2)
      return toast(form.name.trim() ? 'Add at least 2 notes.' : 'Add a name.');
    if (!ready) return toast('Still loading. Try again in a moment.');
    const id = 'c-' + Date.now().toString(36);
    begin(id);
    put(id, { kind: 'custom', name: form.name.trim(), house: form.house.trim(), top, mid, base });
  } else if (x.act === 'test') {
    keepLive();
    const id = open;
    shut();
    tab = 'shelf';
    put('t-' + Date.now().toString(36), { kind: 'test', frag: id, start: Date.now() });
    scrollTo(0, 0);
  } else if (x.act === 'unrate') {
    const n = by(open).name;
    shut();
    put(k, null);
    toast(`Removed ${n} from your shelf.`);
  } else if (x.act === 'copy')
    navigator.clipboard.writeText(JSON.stringify(S)).then(
      () => toast('Copied. Paste it into the other app.'),
      () => toast('Copying was blocked. Try again.'),
    );
  else if (x.act === 'paste') {
    open = 'paste';
    sheet();
    $('pv').focus();
  } else if (x.act === 'dopaste') {
    let o;
    try {
      o = JSON.parse($('pv').value);
    } catch {}
    const okk = /^(r|k|t|c)-[a-z0-9-]+$|^[a-z0-9-]+$/,
      ks =
        o && typeof o === 'object'
          ? Object.keys(o).filter(
              (i) => okk.test(i) && ['rating', 'public', 'test', 'custom'].includes(o[i]?.kind),
            )
          : [];
    if (!ks.length) return toast('That is not a copied set of ratings.');
    if (!ready) return toast('Still loading. Try again in a moment.');
    shut();
    for (const i of ks) put(i, o[i]);
    toast(`Added ${ks.filter((i) => o[i].kind === 'rating').length} ratings.`);
  } else if (x.act === 'del') {
    if (sure2 !== open) {
      sure2 = open;
      return sheet();
    }
    const id = open;
    shut();
    for (const p of ['r-', 'k-']) if (S[p + id]) put(p + id, null);
    put(id, null);
  }
});
setInterval(
  () =>
    document
      .querySelectorAll('[data-clock]')
      .forEach((e) => (e.textContent = dur(Date.now() - e.dataset.clock))),
  30000,
);
const KNOWN = new Set();
async function data() {
  const a = (await loadList()).map((x) => {
    if (x[14]) KNOWN.add(x[14]);
    return fill(x);
  });
  for (const f of a) for (const x of new Set(ALL(f))) DF.set(x, (DF.get(x) || 0) + 1);
  BASE = a;
  IDX = new Map(BASE.map((f) => [f.id, f]));
}
async function load() {
  try {
    await data();
    S = await loadAll();
    ready = true;
    draw();
  } catch {
    if ($('wait')) $('wait').textContent = 'Could not load the fragrances. Check your connection and reload.';
  }
}
draw();
load();
if ('serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('sw.js').catch(() => {});
