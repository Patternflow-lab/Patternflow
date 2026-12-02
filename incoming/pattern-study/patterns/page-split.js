// ===== Patternflow pattern =====
// Title:   Page Split
// Family:  btreesplit
// Idea:    A real B-tree hangs down the tall panel as an icicle diagram, the root page one wide block across the top and every layer below it tiling the width with its pages, the leaves the tall bottom layer, each page a battery of key cells that fills from its foot and warms from steel blue when it is half empty to deep amber when it is full, while new keys fall from the top, sweep along the pins of each page to find their child and land in a leaf, an overflowing leaf flashes and splits in two with its median key rising as a comet to become a pin on the seam in the parent, a full parent splits in turn, and when the root splits the whole picture slides down a layer under a new root, until range deletes drain pages that borrow from their siblings or merge and let the root fold away again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the B-tree, a search tree whose nodes are disk pages of many keys, grown upward by splitting an overflowing page around its median key and shrunk by borrowing from or merging with a sibling (Rudolf Bayer and Edward McCreight, Boeing Scientific Research Laboratories, 1970, paper in Acta Informatica, 1972, years from memory); the page fill of about ln 2, 69 percent, that random insertion settles to (Andrew Yao, 1978, from memory) and the half-empty pages that sorted insertion leaves behind are what the colours of the pages show; the model and the drawing are original, pattern round 319
// Round:   319
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Tempo=0.5..4, Order=0..1, Fanout=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept, and the palette also creeps round once in 4 minutes 20 seconds by itself, so this sets where it starts. At 0 the ground is dark indigo, a nearly empty page is steel blue, a half-full one lilac grey, a nearly full one copper and a full one deep amber, the keys are cream and a split flashes white-hot.
// Knob 2: Tempo. 0.5 to 4, opening at 2. How fast the work goes. A key falls about 115 LED a second at 0.5, 165 at 2 and 235 at 4, and every pause between steps shortens with it: at 2 a key goes in about every 1.8 s and a split, borrow or merge follows 0.2 s after the step before, at 0.5 a key goes in every 3.2 s and at 4 every 1.2 s. The first frame is already forty model seconds into the work.
// Knob 3: Order. 0 to 1, opening at 0. The order the keys arrive in. At 0 every key is random, so pages split everywhere and settle at about two thirds full. At 0.5 each key is larger than all the rest, so only the page at the right edge splits, the pages left behind stay half full and the deletes take the smallest keys from the left edge. At 1 the keys crowd into one hot spot that wanders, the pages there split again and again while the rest stand still, and the deletes take the oldest keys. Between the stops the three are mixed by chance, and one key in six always comes from anywhere.
// Knob 4: Fanout. -1 to 1, opening at 0.06. How many children a page may have, 3 at -1, 6 at the opening and 8 at 1, so a page holds 2 to 7 keys. Low, the pages are narrow, the tree is four layers deep most of the time and the root splits or folds every half minute. High, the pages are broad, the tree is mostly three layers and the root changes every minute or two. Turned while it runs, the pages that are now too full split at once and the ones too empty borrow or merge.
//
// The model. Keys are numbers, a page is a sorted list of them with one child more than keys, and every step is the real one. A key walks down from the root, going right of every pin it is larger than, and goes into its leaf at its place in the order. A page that holds more keys than it may splits at the median: the lower keys stay, the higher ones go to a new right sibling and the median goes up into the parent between them, and a root that splits gets a new root above it with that one key. A delete takes a key out of a leaf, an inner key being swapped for the largest key to its left first. A page left with fewer keys than half its size borrows one through the parent from a sibling that has one to spare, and merges with a sibling, taking the parent key down, when none has. A root left with no key gives way to its only child. One writer does one thing at a time, the page that overflows first and the lowest first, and the leaf count swings between about 5 and 14: singles are deleted all along, and when the leaves crowd a run of deletes starts and goes on until about half of them are gone.
// What is drawn. A leaf takes a share of the width that is half equal and half the share of the key range it covers, so a crowded range gives narrow pages and a sparse one a wide page, and an inner page covers its children, so every layer tiles the whole width and the pins sit on the seams between children. The layers are tall at the leaves, shorter up the tree and a little thicker the fuller their pages are, and a new root makes the others give way. A leaf is a stack of cells, one for each key it may hold, lit from the foot with the smallest key on top, and an inner page is a row of them over its pins and a faint pointer to each child. The drop is a cream comet that falls to each page, sweeps a bar along the pins on its left and goes on down. Pages it passes stay brighter for a while, keys glow when new and settle, each has its own slow shimmer, and a slow light drifts over the glass; the exposure follows the picture, so a crowded tree and a sparse one are lit alike.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;

const MAXD = 7;                                   // layers the panel can hold
const WLVL = [4.4, 2.1, 1.9, 1.8, 1.7, 1.6, 1.6]; // band weight by layer from the leaves
const LMIN = 4.2;                                 // narrowest leaf, LED
const SPAN = 0.75;                                // how much of a leaf's width follows the key range it covers
const LEVEL = 106;                                // the mean of the strongest channel the exposure aims at
const CREEP = 262;                                // seconds the palette takes to go once round the wheel
const SEAM = 0.7;                                 // inset of a page from its band, so two pages leave 1.4 LED
const INK = [12, 11, 34];
const CREAM = [255, 238, 204];
const HOT = [255, 244, 224];
const RAMP_F = [0.3, 0.58, 0.82, 0.98, 1.34];
const RAMP = [[96, 132, 176], [134, 128, 168], [192, 142, 112], [224, 154, 58], [232, 104, 66]];

// ---- colours, turned round the wheel by Hue with brightness kept ------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];
let cInk = INK, cCream = CREAM, cHot = HOT, cRamp = RAMP;
function buildColours(h) {
  setHue(h);
  cInk = rot(INK);
  cCream = rot(CREAM);
  cHot = rot(HOT);
  cRamp = RAMP.map((c) => {
    const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    return rot([y + (c[0] - y) * 0.8, y + (c[1] - y) * 0.8, y + (c[2] - y) * 0.8]);
  });
}
let lr = 0, lg = 0, lb = 0;
function rampAt(f) {
  let i = 0;
  while (i < RAMP_F.length - 2 && f > RAMP_F[i + 1]) i++;
  const t = cl((f - RAMP_F[i]) / (RAMP_F[i + 1] - RAMP_F[i]), 0, 1);
  const a = cRamp[i], b = cRamp[i + 1];
  lr = a[0] + (b[0] - a[0]) * t;
  lg = a[1] + (b[1] - a[1]) * t;
  lb = a[2] + (b[2] - a[2]) * t;
}

// a turn about the grey axis on top of the Hue knob, for the tint of a page or a key
function hueShift(dh, r, g, b) {
  const c = cos(TAU * dh), s = sin(TAU * dh);
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const i = 0.596 * r - 0.274 * g - 0.322 * b, q = 0.211 * r - 0.523 * g + 0.312 * b;
  const i2 = i * c - q * s, q2 = i * s + q * c;
  lr = cl(y + 0.956 * i2 + 0.621 * q2, 0, 300);
  lg = cl(y - 0.272 * i2 - 0.647 * q2, 0, 300);
  lb = cl(y - 1.106 * i2 + 1.703 * q2, 0, 300);
}

// ---- the knobs ------------------------------------------------------------------
function knobSet(kv) {
  const k3 = cl(kv[2], 0, 1);
  const k4 = cl(kv[3], -1, 1);
  return {
    hue: cl(kv[0], 0, 1),
    tempo: cl(kv[1], 0.5, 4),
    m: round(5.5 + 2.5 * k4),
    // the arrival order: random at 0, ascending at 0.5, one wandering hot spot at 1, mixed by chance in between
    wr: k3 < 0.5 ? 1 - 2 * k3 : 0,
    wa: k3 < 0.5 ? 2 * k3 : 2 - 2 * k3,
    wh: k3 < 0.5 ? 0 : 2 * k3 - 1,
  };
}

// ---- the tree ---------------------------------------------------------------------
function mkNode(st, lvl, leaf) {
  const id = st.nid++;
  return { id, lvl, leaf, keys: [], kids: [], par: null, x0: 0, x1: 0, tx0: 0, tx1: 0, fl: 0, fs: 0.5, ht: 0, sc: 1, into: null, dh: gauss() * 0.012, db: gauss() * 0.08 };
}
function mkKey(st, v) {
  return { v, a: 1, f: 0, hold: false, born: st.kc++, bt: st.t - rnd() * 60 };
}
const capOf = (st) => st.m - 1;
const minOf = (st) => ceil(st.m / 2) - 1;

// parents, the leaf order and the target width of every leaf; the layers follow the depth.
// A leaf's width is half an equal share and half the share of the key range it covers, so a crowded range
// gives narrow pages and a sparse one a wide page, and no leaf is narrower than LMIN.
function relayout(st) {
  const nodes = [];
  let lo = 1e300, hi = -1e300;
  const walk = (n, p) => {
    nodes.push(n);
    n.par = p;
    for (const k of n.keys) {
      if (k.v < lo) lo = k.v;
      if (k.v > hi) hi = k.v;
    }
    if (!n.leaf) for (let j = 0; j < n.kids.length; j++) walk(n.kids[j], n);
  };
  walk(st.root, null);
  if (lo > hi) {
    lo = st.lo;
    hi = st.hi;
  }
  hi = max(hi, lo + 1e-6);
  st.lo = lo;
  st.hi = hi;
  st.nodes = nodes;
  const leaves = [];
  const bound = (n, a, b) => {
    if (n.leaf) {
      n.klo = a;
      n.khi = b;
      leaves.push(n);
      return;
    }
    for (let j = 0; j < n.kids.length; j++) bound(n.kids[j], j > 0 ? n.keys[j - 1].v : a, j < n.keys.length ? n.keys[j].v : b);
  };
  bound(st.root, lo, hi);
  const L = leaves.length;
  const wd = leaves.map((n) => W * ((1 - SPAN) / L + (SPAN * max(0, n.khi - n.klo)) / (hi - lo)));
  const lmin = min(LMIN, W / L), lmax = max(15, (1.5 * W) / L);
  for (let it = 0; it < 6; it++) {
    let fixed = 0, free = 0;
    for (let i = 0; i < L; i++) {
      if (wd[i] <= lmin) fixed += lmin;
      else if (wd[i] >= lmax) fixed += lmax;
      else free += wd[i];
    }
    const k = free > 0 ? (W - fixed) / free : 1;
    for (let i = 0; i < L; i++) wd[i] = wd[i] <= lmin ? lmin : wd[i] >= lmax ? lmax : wd[i] * k;
  }
  let x = 0;
  for (let i = 0; i < L; i++) {
    leaves[i].tx0 = x;
    x += wd[i];
    leaves[i].tx1 = i === L - 1 ? W : x;
  }
  st.leafN = L;
  st.D = st.root.lvl + 1;
  // a layer is thicker the fuller its pages are, so the layers move a little with every key
  const fs = new Float32Array(MAXD), fc = new Float32Array(MAXD);
  for (const n of nodes) {
    fs[n.lvl] += n.keys.length / capOf(st);
    fc[n.lvl]++;
  }
  const wt = new Float32Array(MAXD);
  let sw = 0;
  for (let k = 0; k < st.D; k++) {
    wt[k] = WLVL[k] * (0.78 + 0.44 * cl(fs[k] / max(1, fc[k]), 0, 1));
    sw += wt[k];
  }
  for (let k = 0; k < MAXD; k++) st.bhT[k] = k < st.D ? (H * wt[k]) / sw : 0;
  for (const g of st.ghosts) if (g.leaf && g.into) g.tx0 = g.tx1 = 0.5 * (g.into.tx0 + g.into.tx1);
}
function keysInOrder(st) {
  const out = [];
  const walk = (n) => {
    for (let i = 0; i < n.keys.length; i++) {
      if (!n.leaf) walk(n.kids[i]);
      out.push(n.keys[i]);
    }
    if (!n.leaf) walk(n.kids[n.kids.length - 1]);
  };
  walk(st.root);
  return out;
}
function descend(st, v) {
  let n = st.root;
  const path = [n];
  while (!n.leaf) {
    let i = 0;
    while (i < n.keys.length && v > n.keys[i].v) i++;
    n = n.kids[i];
    path.push(n);
  }
  let r = 0;
  while (r < n.keys.length && n.keys[r].v < v) r++;
  return { path, rank: r };
}
function findOwner(st, key) {
  for (const n of st.nodes) {
    const i = n.keys.indexOf(key);
    if (i >= 0) return { n, i };
  }
  return null;
}

// ---- positions on the panel, shared by the drawing and the effects ----------------
function rectOf(st, n) {
  const k = n.lvl;
  const ty = st.bt[k], by = ty + st.bh[k];
  return {
    x0: n.x0 + min(SEAM, n.x0), x1: n.x1 - min(SEAM, W - n.x1),
    y0: ty + min(SEAM, ty), y1: by - min(SEAM, H - by),
  };
}
const cellRow = (r) => cl(0.44 * (r.y1 - r.y0), 3.2, 11);   // height of the cells in an inner page
function pinSpan(r) {
  const t = r.y0 + 1.2 + cellRow(r) + 0.9;
  return [t, max(t + 1.5, r.y1 + 1.0)];
}
function topCentre(st, n) {
  const r = rectOf(st, n);
  return [0.5 * (r.x0 + r.x1), r.y0 + 1.5];
}
function pinPos(st, p, key) {
  const i = p.keys.indexOf(key);
  if (i < 0 || !p.kids[i + 1]) return null;
  const r = rectOf(st, p);
  const sp = pinSpan(r);
  return [0.5 * (p.kids[i].x1 + p.kids[i + 1].x0), 0.5 * (sp[0] + sp[1])];
}
function cellY(st, n, j, nc) {
  const r = rectOf(st, n);
  const ph = (r.y1 - r.y0 - 2.4) / nc;
  return r.y0 + 1.2 + (j + 0.5) * ph;
}

// ---- the fixes: overflow first, the lowest page first, then a hollow root, then a page left too empty -----
function findFix(st) {
  const cap = capOf(st), mk = minOf(st), r = st.root;
  let best = null;
  for (const n of st.nodes) if (n.keys.length > cap && (!best || n.lvl < best.lvl)) best = n;
  if (best) return { t: 0, n: best };
  if (!r.leaf && r.keys.length === 0) return { t: 1, n: r };
  for (const n of st.nodes) if (n !== r && n.keys.length < mk && (!best || n.lvl < best.lvl)) best = n;
  return best ? { t: 2, n: best } : null;
}
function comet(st, pts, dur, key, kind) {
  if (st.quiet) {
    if (key) key.hold = false;
    return;
  }
  st.fx.push({ k: kind || 0, pts, t: 0, dur, key });
}
function splitNode(st, n) {
  const K = n.keys.length, mid = K >> 1;
  const med = n.keys[mid];
  const rn = mkNode(st, n.lvl, n.leaf);
  rn.keys = n.keys.splice(mid + 1);
  n.keys.length = mid;
  if (!n.leaf) rn.kids = n.kids.splice(mid + 1);
  rn.fs = n.fs;
  rn.ht = n.ht = 1;
  rn.dh = n.dh;
  rn.db = n.db;
  if (n.leaf) {
    const xm = 0.5 * (n.x0 + n.x1);
    rn.x0 = xm;
    rn.x1 = n.x1;
    n.x1 = xm;
  }
  let p = n.par;
  if (!p) {
    p = mkNode(st, n.lvl + 1, false);
    p.fs = 0.4;
    p.keys = [med];
    p.kids = [n, rn];
    st.root = p;
  } else {
    const i = p.kids.indexOf(n);
    p.keys.splice(i, 0, med);
    p.kids.splice(i + 1, 0, rn);
  }
  med.hold = true;
  med.a = 0;
  n.fl = 1;
  rn.fl = 1;
  relayout(st);
  comet(st, [() => topCentre(st, n), () => pinPos(st, p, med) || topCentre(st, p)], 0.55, med, 0);
}
function collapseRoot(st) {
  const r = st.root;
  r.into = null;
  st.ghosts.push(r);
  st.root = r.kids[0];
  r.kids = [];
  relayout(st);
}
function rebalance(st, n) {
  const p = n.par, i = p.kids.indexOf(n);
  const L = i > 0 ? p.kids[i - 1] : null, R = i < p.kids.length - 1 ? p.kids[i + 1] : null;
  const mk = minOf(st);
  if (!L && !R) {
    // an only child has nobody to borrow from, so the page above is fixed first
    if (p.par) rebalance(st, p);
    else collapseRoot(st);
    return;
  }
  if (L && L.keys.length > mk) {
    const sep = p.keys[i - 1], up = L.keys.pop();
    p.keys[i - 1] = up;
    n.keys.unshift(sep);
    if (!n.leaf) n.kids.unshift(L.kids.pop());
    sep.f = up.f = 1;
    n.fl = L.fl = 0.8;
    relayout(st);
    comet(st, [() => topCentre(st, L), () => pinPos(st, p, up) || topCentre(st, p), () => topCentre(st, n)], 0.6, null, 1);
  } else if (R && R.keys.length > mk) {
    const sep = p.keys[i], up = R.keys.shift();
    p.keys[i] = up;
    n.keys.push(sep);
    if (!n.leaf) n.kids.push(R.kids.shift());
    sep.f = up.f = 1;
    n.fl = R.fl = 0.8;
    relayout(st);
    comet(st, [() => topCentre(st, R), () => pinPos(st, p, up) || topCentre(st, p), () => topCentre(st, n)], 0.6, null, 1);
  } else {
    const a = L || n, b = L ? n : R, si = L ? i - 1 : i;
    const sep = p.keys[si];
    const from = pinPos(st, p, sep) || topCentre(st, p);
    a.keys.push(sep, ...b.keys);
    if (!a.leaf) a.kids.push(...b.kids);
    p.keys.splice(si, 1);
    p.kids.splice(si + 1, 1);
    b.keys = [];
    b.kids = [];
    b.into = a;
    b.fl = 0.6;
    st.ghosts.push(b);
    sep.f = 1;
    a.fl = 1;
    relayout(st);
    comet(st, [() => from, () => topCentre(st, a)], 0.45, null, 2);
  }
}
function doFix(st, f) {
  if (f.t === 0) splitNode(st, f.n);
  else if (f.t === 1) collapseRoot(st);
  else rebalance(st, f.n);
}
function fixAll(st) {
  for (let g = 0; g < 400; g++) {
    const f = findFix(st);
    if (!f) return;
    doFix(st, f);
  }
}

// ---- keys in and out ------------------------------------------------------------------
function insertKey(st, v) {
  const d = descend(st, v);
  const leaf = d.path[d.path.length - 1];
  const key = mkKey(st, v);
  key.bt = st.t;
  leaf.keys.splice(d.rank, 0, key);
  relayout(st);
  return { key, leaf, rank: d.rank };
}
function removeKey(st, key) {
  const o = findOwner(st, key);
  if (!o) return;
  let { n, i } = o;
  if (!n.leaf) {
    // an inner key is swapped for the largest key under its left: the pin keeps its place and takes its value
    let q = n.kids[i];
    while (!q.leaf) q = q.kids[q.kids.length - 1];
    const pred = q.keys.pop();
    key.v = pred.v;
    key.f = 1;
    key.born = pred.born;
    n = q;
  } else {
    n.keys.splice(i, 1);
    if (!st.quiet) {
      const nc = max(capOf(st), n.keys.length + 1);
      st.fx.push({ k: 3, n, j: nc - n.keys.length - 1 + i, t: 0, dur: 0.5, nc });
    }
  }
  n.fl = max(n.fl, 0.5);
  n.ht = min(1, n.ht + 0.7);
  relayout(st);
}
function newKeyValue(st) {
  const ks = keysInOrder(st);
  const lo = ks[0].v, hi = ks[ks.length - 1].v, span = max(hi - lo, 1e-6);
  const w = st.kn;
  const r = rnd() * (w.wr + w.wa + w.wh);
  // a sorted or crowded stream is never quite pure: one key in six comes from anywhere
  if (r < w.wr || rnd() < 0.16) return lo + (rnd() * 1.04 - 0.02) * span;
  if (r < w.wr + w.wa) return hi + (span / ks.length) * (0.4 + 1.2 * rnd());
  if (--st.hotN <= 0) {
    st.hotC = 0.08 + 0.84 * rnd();
    st.hotN = 6 + floor(rnd() * 12);
  }
  return lo + cl(st.hotC + gauss() * 0.035, 0, 1) * span;
}
// which key leaves: any one, the smallest, or the oldest, by the arrival order in force
function pickVictim(st) {
  const ks = keysInOrder(st);
  const w = st.kn;
  const r = rnd() * (w.wr + w.wa + w.wh);
  if (r < w.wr || rnd() < 0.16) return ks[floor(rnd() * ks.length)];
  if (r < w.wr + w.wa) return ks[0];
  let o = ks[0];
  for (const k of ks) if (k.born < o.born) o = k;
  return o;
}
function nextAbove(st, v) {
  const ks = keysInOrder(st);
  for (const k of ks) if (k.v > v) return k;
  return ks[0];
}

// ---- the writer: one thing at a time ---------------------------------------------------
function startOp(st) {
  if (findFix(st)) {
    st.ph = 'fix';
    return;
  }
  const L = st.leafN;
  if (st.wave) {
    if (L <= st.waveTo || st.wave.n > 70) {
      st.wave = null;
      st.Lhi = 11 + floor(rnd() * 4);
    } else {
      const k = st.wave.cv === null ? pickVictim(st) : nextAbove(st, st.wave.cv);
      st.wave.cv = k.v;
      st.wave.n++;
      removeKey(st, k);
      st.ph = 'fix';
      st.wait = 0.22 / st.pace;
      return;
    }
  }
  if (L >= st.Lhi) {
    st.wave = { cv: null, n: 0 };
    st.waveTo = 4 + floor(rnd() * 3);
    st.wait = 0.3 / st.pace;
    return;
  }
  const pDel = cl(0.03 + 0.04 * (L - 7), 0.02, 0.3);
  if (L > 4 && rnd() < pDel) {
    removeKey(st, pickVictim(st));
    st.ph = 'fix';
    st.wait = 0.3 / st.pace;
    return;
  }
  const v = newKeyValue(st);
  const d = descend(st, v);
  st.drop = { path: d.path, v, rank: d.rank, stage: 0, y: -3, pause: 0, pd: 0, sw: 0, done: 0 };
  st.ph = 'drop';
}
function stepDrop(st, dt) {
  const d = st.drop, T = st.T;
  const last = d.path.length - 1;
  const leaf = d.path[last];
  d.x = 0.5 * (leaf.x0 + leaf.x1);
  const node = d.path[d.stage];
  const r = rectOf(st, node);
  if (d.stage < last) {
    const sp = pinSpan(r);
    const ty = 0.5 * (sp[0] + sp[1]);
    if (d.pause > 0) {
      d.pause -= dt;
      d.sw = cl(1 - d.pause / d.pd, 0, 1);
      const sx = r.x0 + (d.x - r.x0) * d.sw;
      node.keys.forEach((k, i) => {
        const px = 0.5 * (node.kids[i].x1 + node.kids[i + 1].x0);
        if (px <= sx + 1) k.f = 1;
      });
      d.y = ty;
      if (d.pause <= 0) {
        d.stage++;
        d.sw = 0;
      }
      return;
    }
    if (d.y < ty) d.y = min(ty, d.y + (95 + 35 * T) * dt);
    else d.y = ty;
    if (d.y >= ty - 0.01) {
      d.pause = d.pd = 0.3 / T;
      d.sw = 0;
      node.ht = min(1, node.ht + 0.5);
    }
    return;
  }
  const nn = leaf.keys.length + 1, nc = max(capOf(st), nn);
  const ty = cellY(st, leaf, nc - nn + d.rank, nc);
  if (d.y < ty) d.y = min(ty, d.y + (95 + 35 * T) * dt);
  else d.y = ty;
  if (d.y >= ty - 0.01) {
    const res = insertKey(st, d.v);
    res.key.a = 0;
    res.key.f = 1;
    res.leaf.fl = max(res.leaf.fl, 0.35);
    res.leaf.ht = min(1, res.leaf.ht + 0.7);
    st.drop = null;
    st.ph = 'fix';
    st.wait = 0.4 / st.pace;
  }
}
function stepWriter(st, dt) {
  if (st.ph === 'drop') {
    stepDrop(st, dt);
    return;
  }
  st.wait -= dt;
  if (st.wait > 0) return;
  if (st.ph === 'idle') {
    startOp(st);
    return;
  }
  // fix
  const f = findFix(st);
  if (f) {
    doFix(st, f);
    st.wait = 0.42 / st.pace;
  } else {
    st.ph = 'idle';
    st.wait = (st.wave ? 0.1 : 0.1 + 0.4 * rnd()) / st.pace;
  }
}

// ---- one step of the model -----------------------------------------------------------------
function step(st, dt) {
  const kn = st.kn;
  st.t += dt;
  st.m = kn.m;
  st.T += (kn.tempo - st.T) * (1 - exp(-dt / 0.3));
  st.pace = 1.1 + 0.45 * st.T;
  st.hotC = cl(st.hotC + gauss() * 0.1 * sqrt(dt), 0.04, 0.96);
  st.drift = 0.02 * sin(TAU * st.t / 211 + 1) + 0.014 * sin(TAU * st.t / 137 + 2) + 0.01 * sin(TAU * st.t / 89 + 4);
  st.gain = 1 + 0.06 * sin(TAU * st.t / 131) + 0.04 * sin(TAU * st.t / 59 + 0.7);

  const ea = 1 - exp(-dt / 0.22), eb = 1 - exp(-dt / 0.3), ef = 1 - exp(-dt / 0.28);
  const nodes = st.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.leaf) {
      n.x0 += (n.tx0 - n.x0) * ea;
      n.x1 += (n.tx1 - n.x1) * ea;
    }
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (!n.leaf) {
      n.x0 = n.kids[0].x0;
      n.x1 = n.kids[n.kids.length - 1].x1;
    }
  }
  for (let i = st.ghosts.length - 1; i >= 0; i--) {
    const g = st.ghosts[i];
    if (g.leaf) {
      g.x0 += (g.tx0 - g.x0) * ea;
      g.x1 += (g.tx1 - g.x1) * ea;
    }
    g.sc -= dt / 0.45;
    g.fl = max(0, g.fl - dt * 1.4);
    if (g.sc <= 0) st.ghosts.splice(i, 1);
  }
  let acc = 0;
  for (let k = MAXD - 1; k >= 0; k--) {
    st.bh[k] += (st.bhT[k] - st.bh[k]) * eb;
    if (st.bh[k] < 0.01 && st.bhT[k] === 0) st.bh[k] = 0;
    st.bt[k] = acc;
    acc += st.bh[k];
  }
  const cap = capOf(st);
  for (const n of nodes) {
    n.fl = max(0, n.fl - dt * 1.5);
    n.ht = max(0, n.ht - dt / 24);
    n.dh += -n.dh * dt / 50 + 0.003 * sqrt(dt) * gauss();
    n.db += -n.db * dt / 50 + 0.016 * sqrt(dt) * gauss();
    n.fs += (n.keys.length / cap - n.fs) * ef;
    for (const k of n.keys) {
      if (!k.hold && k.a < 1) k.a = min(1, k.a + dt * 4);
      if (k.f > 0) k.f = max(0, k.f - dt * 1.7);
    }
  }
  for (let i = st.fx.length - 1; i >= 0; i--) {
    const e = st.fx[i];
    e.t += dt;
    if (e.t >= e.dur) {
      if (e.key) e.key.hold = false;
      st.fx.splice(i, 1);
    }
  }
  stepWriter(st, dt);
  if (!st.quiet) st.ct += dt;
  const hn = (kn.hue + st.ct / CREEP) % 1;
  if (abs(hn - st.hue) > 0.001 && abs(hn - st.hue) < 0.999) {
    buildColours(hn);
    st.hue = hn;
  }
}

function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, hue: -9, nid: 1, kc: 0, T: kn.tempo, pace: 1.1 + 0.45 * kn.tempo, m: kn.m, root: null, nodes: [], ghosts: [], fx: [],
    leafN: 0, D: 1, bh: new Float32Array(MAXD), bhT: new Float32Array(MAXD), bt: new Float32Array(MAXD),
    lo: 0, hi: 1, gl: 0, ct: 0, drift: 0, gain: 1, ph: 'idle', wait: 0.3, drop: null, wave: null, waveTo: 7, Lhi: 12, hotC: 0.5, hotN: 0, quiet: true,
    buf: new Float32Array(NPX * 3), fxa: new Float32Array(W), fxb: new Float32Array(W), fya: new Float32Array(H), fyb: new Float32Array(H),
  };
  st.root = mkNode(st, 0, true);
  st.root.x0 = 0;
  st.root.x1 = W;
  relayout(st);
  for (let i = 0; i < 24; i++) {
    insertKey(st, rnd());
    fixAll(st);
  }
  for (const n of st.nodes) {
    if (n.leaf) {
      n.x0 = n.tx0;
      n.x1 = n.tx1;
    }
    n.fs = n.keys.length / capOf(st);
  }
  for (let k = 0; k < MAXD; k++) st.bh[k] = st.bhT[k];
  buildColours(kn.hue);
  st.hue = kn.hue;
  params.st = st;
  st.quiet = true;
  // the work is already forty model seconds along when the first frame comes
  for (let i = 0; i < 1200; i++) step(st, 1 / 30);
  st.quiet = false;
  st.fx.length = 0;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) step(st, d);
}

// ---- painting ---------------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}
// a rounded block by distance to its edge, so the edges are area-covered; gr is a light gradient down it
function rrect(x0, y0, x1, y1, rad, r, g, b, a0, gr) {
  const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1), hw = 0.5 * (x1 - x0), hh = 0.5 * (y1 - y0);
  if (hw <= 0 || hh <= 0 || a0 <= 0.002) return;
  rad = min(rad, hw, hh);
  const xa = max(0, floor(x0 - 1)), xb = min(W - 1, ceil(x1 + 1));
  const ya = max(0, floor(y0 - 1)), yb = min(H - 1, ceil(y1 + 1));
  for (let y = ya; y <= yb; y++) {
    const dy = abs(y + 0.5 - cy) - (hh - rad);
    const oy = dy > 0 ? dy : 0;
    const m = 1 + gr * (0.5 - cl((y + 0.5 - y0) / (2 * hh), 0, 1));
    for (let x = xa; x <= xb; x++) {
      const dx = abs(x + 0.5 - cx) - (hw - rad);
      const ox = dx > 0 ? dx : 0;
      const d = sqrt(ox * ox + oy * oy) + min(max(dx, dy), 0) - rad;
      let c = 0.5 - d;
      if (c <= 0) continue;
      if (c > 1) c = 1;
      blend((y * W + x) * 3, r * m, g * m, b * m, c * a0);
    }
  }
}
function disk(cx, cy, R, r, g, b, a0, soft) {
  const x0 = max(0, floor(cx - R - 1)), x1 = min(W - 1, ceil(cx + R + 1));
  const y0 = max(0, floor(cy - R - 1)), y1 = min(H - 1, ceil(cy + R + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      let c;
      if (soft) { c = 1 - d / R; if (c <= 0) continue; c *= c; } else { c = R + 0.5 - d; if (c <= 0) continue; if (c > 1) c = 1; }
      blend((y * W + x) * 3, r, g, b, c * a0);
    }
}
function ring(cx, cy, R, w, r, g, b, a0) {
  const x0 = max(0, floor(cx - R - w - 1)), x1 = min(W - 1, ceil(cx + R + w + 1));
  const y0 = max(0, floor(cy - R - w - 1)), y1 = min(H - 1, ceil(cy + R + w + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      const c = 1 - abs(d - R) / w;
      if (c > 0) blend((y * W + x) * 3, r, g, b, c * a0);
    }
}

function drawNode(st, n) {
  const k = n.lvl;
  if (st.bh[k] < 1.2) return;
  const r = rectOf(st, n);
  if (r.x1 - r.x0 < 1.2 || r.y1 - r.y0 < 1.2) return;
  const a = cl(n.sc, 0, 1);
  const cap = capOf(st);
  rampAt(cl(n.fs, 0.3, 1.34));
  const gn = st.gain * (1 + n.db) * (0.8 + 0.36 * n.ht);
  hueShift(n.dh + st.drift, lr * gn, lg * gn, lb * gn);
  const sh = 1 + 0.2 * sin(TAU * st.t / (29 + (n.id % 7) * 6) + n.id * 1.7);
  // the page is a dark slot tinted by its fill; the lit cells carry the colour
  let br = cInk[0] * 0.4 + lr * 0.5 * sh, bg = cInk[1] * 0.4 + lg * 0.5 * sh, bb = cInk[2] * 0.4 + lb * 0.5 * sh;
  if (n.fl > 0.01) {
    const f = min(1, n.fl) * 0.7;
    br += (cHot[0] * 0.9 - br) * f; bg += (cHot[1] * 0.9 - bg) * f; bb += (cHot[2] * 0.9 - bb) * f;
  }
  rrect(r.x0, r.y0, r.x1, r.y1, 1.7, br, bg, bb, a, 0.5);
  const nk = n.keys.length, nc = max(cap, nk);
  const er = cInk[0] * 0.3 + lr * 0.36, eg = cInk[1] * 0.3 + lg * 0.36, eb2 = cInk[2] * 0.3 + lb * 0.36;
  const lr2 = lr * 0.94 + cCream[0] * 0.14, lg2 = lg * 0.94 + cCream[1] * 0.14, lb2 = lb * 0.94 + cCream[2] * 0.14;
  const ix0 = r.x0 + 1.1, ix1 = r.x1 - 1.1;
  const leaf = n.leaf;
  let iy0 = r.y0 + 1.2, pitch, cw, ch;
  if (leaf) {
    pitch = (r.y1 - 1.2 - iy0) / nc;
    ch = pitch - 1.1;
    cw = ix1 - ix0;
  } else {
    pitch = (ix1 - ix0) / nc;
    cw = pitch - 1.1;
    ch = cellRow(r);
  }
  if (cw < 1.2 || ch < 1) return;
  // a leaf fills from its foot like a battery, the smallest key on the top of the stack
  const gap = leaf ? nc - nk : 0;
  for (let j = 0; j < nc; j++) {
    const key = leaf ? (j >= gap ? n.keys[j - gap] : null) : j < nk ? n.keys[j] : null;
    let cr = er, cg = eg, cb = eb2, g = 0;
    if (key) {
      const t = cl(key.a, 0, 1), f = key.f;
      const age = st.t - key.bt;
      const v = (0.84 + 0.24 * ((key.born * 0.618034) % 1)) * (0.8 + 0.5 * exp(-age / 45)) * (1 + 0.32 * sin(TAU * st.t / (23 + ((key.born * 7) % 19)) + key.born * 2.4));
      hueShift((cl((key.v - st.lo) / (st.hi - st.lo), 0, 1) - 0.5) * 0.04 + (((key.born * 0.381966 + 0.3) % 1) - 0.5) * 0.02, lr2 * v, lg2 * v, lb2 * v);
      cr = er + (lr - er) * t; cg = eg + (lg - eg) * t; cb = eb2 + (lb - eb2) * t;
      cr += (cHot[0] - cr) * f * 0.8; cg += (cHot[1] - cg) * f * 0.8; cb += (cHot[2] - cb) * f * 0.8;
      g = 0.22 * t;
    }
    if (leaf) {
      const cy0 = iy0 + j * pitch;
      rrect(ix0, cy0, ix1, cy0 + ch, 1.0, cr, cg, cb, a, g);
    } else {
      const cx0 = ix0 + j * pitch + 0.55;
      rrect(cx0, iy0, cx0 + cw, iy0 + ch, 1.0, cr, cg, cb, a, g);
    }
    // a faint pointer from the page down to the middle of each child
    const sp = pinSpan(r);
    for (const c of n.kids) {
      const cx = 0.5 * (c.x0 + c.x1);
      rrect(cx - 1.0, sp[0], cx + 1.0, r.y1 + 0.8, 0.8, lr2 * 0.55, lg2 * 0.55, lb2 * 0.55, 0.55 * a, 0);
    }
  }
}
function drawPins(st, n) {
  if (n.leaf || st.bh[n.lvl] < 4) return;
  const r = rectOf(st, n);
  const sp = pinSpan(r);
  for (let i = 0; i < n.keys.length; i++) {
    const key = n.keys[i];
    const t = key.hold ? 0 : cl(key.a, 0, 1);
    if (t < 0.02 || !n.kids[i + 1]) continue;
    const x = 0.5 * (n.kids[i].x1 + n.kids[i + 1].x0);
    const f = key.f;
    const cr = cCream[0] + (cHot[0] - cCream[0]) * f, cg = cCream[1] + (cHot[1] - cCream[1]) * f, cb = cCream[2] + (cHot[2] - cCream[2]) * f;
    rrect(x - 1.1, sp[0], x + 1.1, sp[1], 1.0, cr, cg, cb, 0.92 * t, 0);
    disk(x, sp[1], 3.6, cr, cg, cb, 0.28 * t * (0.6 + 0.4 * f), true);
  }
}
function evalPts(pts, u) {
  const n = pts.length - 1;
  const s = cl(u, 0, 1) * n;
  const i = min(n - 1, floor(s)), f = s - i;
  const a = pts[i](), b = pts[i + 1]();
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  // the ground: dark indigo, a little lighter toward the foot
  for (let y = 0; y < H; y++) {
    const g = 0.85 + 0.3 * (y / H);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      buf[p] = cInk[0] * g;
      buf[p + 1] = cInk[1] * g;
      buf[p + 2] = cInk[2] * g;
    }
  }
  for (const g of st.ghosts) drawNode(st, g);
  for (let i = st.nodes.length - 1; i >= 0; i--) drawNode(st, st.nodes[i]);
  for (const n of st.nodes) drawPins(st, n);

  // the comets that carry a key between pages
  for (const e of st.fx) {
    if (e.k === 3) {
      const u = e.t / e.dur;
      const n = e.n;
      if (st.bh[n.lvl] < 1.2) continue;
      const cy = cellY(st, n, e.j, e.nc), cx = 0.5 * (n.x0 + n.x1);
      ring(cx, cy, 1 + 4.5 * u, 1.1, 255, 120, 90, 0.85 * (1 - u));
      continue;
    }
    const u = e.t / e.dur;
    const p = evalPts(e.pts, u * u * (3 - 2 * u));
    const col = e.k === 0 ? cCream : e.k === 1 ? [150, 215, 235] : [255, 150, 110];
    const al = cl(min(1, u * 8) * (1 - cl((u - 0.88) / 0.12, 0, 1)), 0, 1);
    disk(p[0], p[1], 5.2, col[0], col[1], col[2], 0.34 * al, true);
    disk(p[0], p[1], 2.3, 255, 250, 238, 0.95 * al, false);
  }

  // the key falling in: a bar sweeps the pins of every page it passes, then the comet goes on down
  const d = st.drop;
  if (d && d.x !== undefined) {
    if (d.pause > 0) {
      const node = d.path[d.stage];
      const r = rectOf(st, node);
      const sx = r.x0 + (d.x - r.x0) * d.sw;
      rrect(r.x0, d.y - 1.1, max(r.x0 + 1, sx), d.y + 1.1, 1.0, cCream[0], cCream[1], cCream[2], 0.7, 0);
    }
    disk(d.x, d.y, 5.4, cCream[0], cCream[1], cCream[2], 0.34, true);
    disk(d.x, d.y, 2.4, 255, 252, 244, 0.95, false);
  }

  // the exposure follows the picture slowly, so a crowded tree and a sparse one are lit alike
  let sum = 0;
  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    const a = buf[p], b = buf[p + 1], c = buf[p + 2];
    sum += a > b ? (a > c ? a : c) : b > c ? b : c;
  }
  const lvl = sum / NPX;
  st.gl = st.gl ? st.gl + (lvl - st.gl) / 240 : lvl;
  const ex = cl(LEVEL / st.gl, 0.7, 1.4);
  // a slow light that drifts over the glass: bright and warm in one place, dim and cool in another
  const t = st.t;
  for (let x = 0; x < W; x++) {
    st.fxa[x] = sin(TAU * (x / 88 + t / 79) + 1.3);
    st.fxb[x] = sin(TAU * (x / 61 - t / 103) + 0.4);
  }
  for (let y = 0; y < H; y++) {
    st.fya[y] = sin(TAU * (y / 171 - t / 67) + 0.4);
    st.fyb[y] = sin(TAU * (y / 97 + t / 53) + 2.2);
  }
  for (let y = 0; y < H; y++) {
    const ya = st.fya[y], yb = st.fyb[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x, p = i * 3;
      const br = ex * (1 + 0.26 * st.fxa[x] * ya), wm = 0.16 * st.fxb[x] * yb;
      let r = buf[p] * br * (1 + wm), g = buf[p + 1] * br, b = buf[p + 2] * br * (1 - wm);
      const m = max(r, g, b);
      if (m > 196) {
        const s = 196 / m;
        r *= s; g *= s; b *= s;
      }
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
