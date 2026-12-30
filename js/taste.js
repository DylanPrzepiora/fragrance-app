/* The matching model. See 'How matching works' in the README. */
import { CODES, DF, ALL } from './scents.js';
/* Tags teach the model about one scent type at a time */
const TAGS = {
  sweet: ['Too sweet', { s: 1, v: 1 }, -2.5],
  floral: ['Too floral', { w: 1, r: 1 }, -2.5],
  powder: ['Too powdery', { d: 1 }, -2.5],
  smoke: ['Too smoky or woody', { k: 1, o: 1, u: 1 }, -2.5],
  sharp: ['Too sharp', { q: 1, c: 1 }, -2],
  lfresh: ['Love the freshness', { f: 1, c: 1, a: 1 }, 2],
  lwarm: ['Love the warmth', { b: 1, v: 1, p: 1 }, 2],
  lcream: ['Love the creaminess', { n: 1, v: 1, m: 1 }, 2],
  faded: ['Faded fast', null, 0],
  strong: ['Too strong', null, 0],
};
const unit = (n) => {
  const v = CODES.map((c) => n[c] || 0),
    l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const inv = (M) => {
  const n = M.length,
    a = M.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    const p = a[i][i];
    a[i] = a[i].map((v) => v / p);
    for (let k = 0; k < n; k++)
      if (k !== i) {
        const f = a[k][i];
        if (f) a[k] = a[k].map((v, j) => v - f * a[i][j]);
      }
  }
  return a.map((r) => r.slice(n));
};
/* Kernel ridge regression: two fragrances count as alike when they share scent types (75%) and exact notes (25%, rare notes count more) */
const WT = 0.75,
  WN = 0.25;
const vec = (f) =>
  f.x
    ? f
    : ((f.x = unit(f.n)),
      (f.nv = (() => {
        const m = new Map();
        let l = 0;
        for (const a of ALL(f)) {
          const w = Math.log(1 + 6000 / (DF.get(a) || 1));
          m.set(a, w);
        }
        for (const w of m.values()) l += w * w;
        l = Math.sqrt(l) || 1;
        for (const [a, w] of m) m.set(a, w / l);
        return m;
      })()),
      f);
const kern = (a, b) => {
  let t = 0,
    n = 0;
  for (let i = 0; i < a.x.length; i++) t += a.x[i] * b.x[i];
  if (b.nv.size && a.nv.size)
    for (const [k, w] of b.nv) {
      const v = a.nv.get(k);
      if (v) n += v * w;
    }
  return WT * t + WN * n;
};
const none = new Map();
function learn(list) {
  const m = (list.reduce((t, r) => t + r.score, 0) + 18) / (list.length + 3),
    O = [];
  for (const r of list) {
    vec(r);
    O.push([r, r.score - m, 0.35]);
    for (const t of r.tags || [])
      if (TAGS[t]?.[1]) O.push([{ x: unit(TAGS[t][1]), nv: none }, TAGS[t][2], 1.2]);
  }
  const I = O.length ? inv(O.map((a, i) => O.map((b, j) => kern(a[0], b[0]) + (i === j ? a[2] : 0)))) : [],
    al = I.map((r) => r.reduce((t, v, j) => t + v * O[j][1], 0));
  const w = CODES.map((_, c) => WT * O.reduce((t, o, i) => t + al[i] * o[0].x[c], 0)),
    nw = new Map();
  O.forEach((o, i) => {
    for (const [k, v] of o[0].nv) nw.set(k, (nw.get(k) || 0) + WN * al[i] * v);
  });
  const memo = new Map();
  return {
    w,
    nw,
    n: list.length,
    guess(f) {
      let g = memo.get(f.id);
      if (g) return g;
      vec(f);
      const parts = f.x.map((v, i) => v * w[i]),
        np = [...f.nv].map(([k, v]) => [k, v * (nw.get(k) || 0)]),
        k = O.map((o) => kern(o[0], f));
      g = {
        p: Math.max(1, Math.min(10, m + parts.reduce((a, c) => a + c, 0) + np.reduce((a, c) => a + c[1], 0))),
        sure: k.reduce((t, v, i) => t + v * I[i].reduce((q, z, j) => q + z * k[j], 0), 0),
        parts,
        np,
      };
      memo.set(f.id, g);
      return g;
    },
  };
}

export { TAGS, vec, learn };
