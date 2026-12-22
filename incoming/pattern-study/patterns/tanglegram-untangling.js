// ===== Patternflow pattern =====
// Title:   Tanglegram Untangling
// Family:  cophylogeny
// Idea:    A host tree hangs from the top edge and a parasite tree grows from the bottom edge, their sixteen leaves facing each other across a wide band, and a coloured strand joins every parasite to its host; a stochastic search flips subtrees of either tree, two branches trading places over about a second while every strand on their leaves sweeps and re-braids, until the strands run nearly parallel, and then a host switch or a scrambled clade throws them back into a tangle.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the tanglegram of cophylogeny, two trees back to back with a line from each species to its partner, Fahrenholz's rule on parasites and their hosts (Heinrich Fahrenholz, 1913), tree reconciliation (Roderic Page, 1994), the cospeciation question (Michael Charleston, 1998) and the crossing minimisation problem for tanglegrams (Henning Fernau, Michael Kaufmann and Mathias Poths, 2005), all from memory; the search, the kicks and the heights are original
// Round:   311
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0..4, Mismatch=-1..1, Kick=0..1
//
// Knob 1: Hue. Turns the sixteen strand colours round the wheel together, once over the range, on top of a drift of 0.011 turn a second and a wander of up to 0.09 turn per strand over 140 to 300 s. At 0 the strands cover 0.78 of the wheel from cyan through blue and magenta to orange and a yellow green, in the order the host leaves had at the start.
// Knob 2: Pace. 0 to 4, opening at 2. How many flips the search tries a second: 0.8 at 0, 2.3 at the opening and 6.4 at 4. Each try weighs three candidate flips and takes the best. A flip settles within 3 percent in 1.25 s at 0 and 0.8 s at 4, and a strand that changes host slides in 1.55 s to 0.9 s.
// Knob 3: Mismatch. -1 to 1, opening at 0. How far the parasite tree has drifted from the host tree. At -1 every parasite sits on its own host and the search can straighten all sixteen strands (no crossing about half the time, 3 on average). Higher, more pairs of parasites swap hosts: 4 of the 8 pairs at 0, which leaves about 18 crossings on average, and all 8 at 1, about 35 however the search flips.
// Knob 4: Kick. 0 to 1, opening at 0.06. How often and how hard the world disturbs the search. A kick comes every 26 s at 0 and 4 s at 1, on average: a host switch, two parasites trading hosts for 9 to 21 s (72 percent of kicks at 0, 32 at 1, up to 5 in force), or a scramble, up to 7 flips in one clade 0.1 s apart. Higher also means more uphill flips, a leaf line that sways up to 1.2 LED instead of 0.45, and an opening with up to 4 switches in force. A clade of 3 to 8 leaves is redrawn as a new random subtree every 100 s at 0 and 30 s at 1.
//
// The model. Two rooted binary trees on the same sixteen species, drawn as right-angle cladograms 2 LED wide in slate: the host tree from the top edge to a leaf line at row 42, the parasite tree from the bottom edge to a leaf line at row 85, roots 39 rows from their leaves. A shape is a Kingman coalescent no deeper than 9 nodes, with heights that blend coalescent time and rank so nodes sit 3.3 rows apart; both trees have one shape and different heights. Leaves take slots 3.8 LED apart, a node sits half way between its children, and a flip swaps them.
// Each leaf is a critically damped spring on its slot, so a flip moves a subtree by the width of its sister in about a second, the branches above swing with it and the strands on its leaves sweep. Each strand is an S over 43 rows from a parasite leaf to a host leaf, vertical at both ends, 2.2 LED wide at half height, added into a float buffer and tone mapped with 1 - exp(-1.15 x), so a crossing flares towards white and cannot clip. A strand whose leaves move is up to 55 percent brighter and 15 percent wider. A dot 3 LED across lights on a node as it flips and fades in about a second; a faint one marks a flip weighed and refused.
// The crossings are the pairs of strands whose leaf orders disagree. The search takes a flip that lowers the count, one that leaves it as it is 45 percent of the time (20 if the same clade flips in both trees, which keeps a straight tanglegram straight), and one that raises it by d with chance (0.1 + 0.2 c / (c + 8) + 0.22 K4) exp(-d / 3), c the count. The opening has run the search down to about 12 + 20 times the mismatch crossings, with one clade part way through a flip.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, pow, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const N = 16;                 // leaves of each tree, 0 .. N-1; internal nodes are N .. 2N-2
const NN = 2 * N - 1;
const YT = 42, YB = 85;       // the two leaf lines; the band between is 43 rows
const HR = 39;                // height of a root above its leaf line, in rows
const HLOW = 3.6, GAP = 3.3;  // lowest internal node above its leaves, and the least between a node and its child
const XM = 3.4, XSP = (W - 2 * XM) / (N - 1);   // slot 0 at x = 3.4, 3.8 LED a slot
const NPR = 8;                // pairs of parasites the mismatch can swap
const SW = 1.2;               // width scale of a strand: 2.2 LED at half height, nothing past 4
const SS = 3;                 // sub-rows a strand is sampled at
const STEP = 1 / 30;
const SPAN = 0.78;            // share of the wheel the sixteen strands cover
const HUE0 = 0.52;
const TCOL = [0.23, 0.30, 0.42];   // slate of the branches
const KT = 1.15;              // the tone map is 1 - exp(-KT x)

// ---- random ----
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const expo = (st) => -log(max(1e-6, rnd(st)));

// ---- colour ----
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- trees ----
function newTree() {
  return {
    L: new Int8Array(NN), R: new Int8Array(NN), par: new Int8Array(NN).fill(-1), h: new Float32Array(NN),
    root: NN - 1, cnt: new Int8Array(NN), mask: new Int32Array(NN), ord: new Int8Array(N), pos: new Int8Array(N),
    po: new Int8Array(N - 1), valid: false,
    lx: new Float32Array(N), lv: new Float32Array(N), ex: new Float32Array(N), mv: new Float32Array(N),
    xd: new Float32Array(NN), hd: new Float32Array(NN), ox: new Float32Array(NN), oh: new Float32Array(NN),
    fl: new Float32Array(NN), fu: new Float32Array(NN),
  };
}

let LT = null, LS = 0, LP = 0;
function walk(v) {
  if (v < N) { LT.ord[LS] = v; LT.pos[v] = LS++; LT.cnt[v] = 1; LT.mask[v] = 1 << v; return; }
  const a = LT.L[v], b = LT.R[v];
  walk(a); walk(b);
  LT.cnt[v] = LT.cnt[a] + LT.cnt[b];
  LT.mask[v] = LT.mask[a] | LT.mask[b];
  LT.po[LP++] = v;
}
// the leaf order, the leaf counts and the post-order of the internal nodes
function layout(T) { LT = T; LS = 0; LP = 0; walk(T.root); }
function flipNode(T, v) { const a = T.L[v]; T.L[v] = T.R[v]; T.R[v] = a; layout(T); }

// a Kingman coalescent over the leaf ids, drawn again while it is deeper than 9 nodes; merge i joins refs A[i] and B[i]
// (a leaf id, or -(j+1) for merge j) at time Tm[i]
function kingman(st, ids) {
  let sp;
  for (let tries = 0; tries < 40; tries++) {
    const lin = ids.slice(), A = [], B = [], Tm = [], d = [];
    let t = 0, dm = 0;
    while (lin.length > 1) {
      const k = lin.length;
      t += expo(st) / (k * (k - 1) / 2);
      const i = floor(rnd(st) * k), x = lin[i];
      lin[i] = lin[k - 1]; lin.pop();
      const j = floor(rnd(st) * lin.length), y = lin[j];
      d.push(1 + max(x < 0 ? d[-x - 1] : 0, y < 0 ? d[-y - 1] : 0));
      dm = max(dm, d[d.length - 1]);
      A.push(x); B.push(y); Tm.push(t);
      lin[j] = -A.length;
    }
    sp = { A, B, Tm };
    if (dm <= 9) break;
  }
  return sp;
}

// writes a topology into a tree: the root takes rootId, the other internal nodes the ids in pool; heights run from hlow to hroot
function install(st, T, sp, rootId, pool, hlow, hroot, noisy) {
  const nm = sp.A.length, id = new Int16Array(nm), hh = new Float32Array(nm), sum = new Float32Array(nm), cn = new Int16Array(nm);
  id[nm - 1] = rootId;
  for (let m = 0; m < nm - 1; m++) id[m] = pool[m];
  const tr = sp.Tm[nm - 1];
  let top = 0;
  for (let m = 0; m < nm; m++) {
    let f = nm > 1 ? 0.55 * sqrt(sp.Tm[m] / tr) + 0.45 * (m / (nm - 1)) : 1;
    if (noisy && m < nm - 1) f *= 0.78 + 0.44 * rnd(st);
    let h = hlow + (hroot - hlow) * f;
    const a = sp.A[m], b = sp.B[m];
    let hc = 0;
    if (a < 0) hc = max(hc, hh[-a - 1]);
    if (b < 0) hc = max(hc, hh[-b - 1]);
    h = max(h, hc + GAP);
    hh[m] = h;
    if (m < nm - 1) top = max(top, h);
  }
  if (nm > 1 && top > hroot - GAP) {
    const c = (hroot - GAP - hlow) / (top - hlow);
    for (let m = 0; m < nm - 1; m++) hh[m] = hlow + (hh[m] - hlow) * c;
  }
  hh[nm - 1] = hroot;
  for (let m = 0; m < nm; m++) {
    const v = id[m], a = sp.A[m], b = sp.B[m];
    let ma, mb;
    if (a >= 0) { ma = T.valid ? T.pos[a] : rnd(st); sum[m] += ma; cn[m]++; } else { ma = sum[-a - 1] / cn[-a - 1]; sum[m] += sum[-a - 1]; cn[m] += cn[-a - 1]; }
    if (b >= 0) { mb = T.valid ? T.pos[b] : rnd(st); sum[m] += mb; cn[m]++; } else { mb = sum[-b - 1] / cn[-b - 1]; sum[m] += sum[-b - 1]; cn[m] += cn[-b - 1]; }
    const ca = a >= 0 ? a : id[-a - 1], cb = b >= 0 ? b : id[-b - 1];
    const sw = ma > mb;
    T.L[v] = sw ? cb : ca; T.R[v] = sw ? ca : cb;
    T.par[ca] = v; T.par[cb] = v;
    T.h[v] = hh[m];
  }
  if (T.par[rootId] < 0) T.root = rootId;
  layout(T);
  T.valid = true;
}

function crossings(st) {
  const hp = st.T[0].pos, qp = st.T[1].pos, pa = st.pa;
  let c = 0;
  for (let j = 0; j < N; j++) {
    const tj = hp[pa[j]], bj = qp[j];
    for (let k = j + 1; k < N; k++) if ((tj - hp[pa[k]]) * (bj - qp[k]) < 0) c++;
  }
  return c;
}

// the host leaf of each parasite: the switches in force, then the mismatch pairs
function rebuildPA(st) {
  const perm = st.perm;
  for (let j = 0; j < N; j++) { perm[j] = j; st.q[j] = j; }
  for (const e of st.sw) { const x = perm[e.a]; perm[e.a] = perm[e.b]; perm[e.b] = x; }
  for (let p = 0; p < NPR; p++) if (st.act[p]) { const a = st.pairs[p][0], b = st.pairs[p][1]; st.q[a] = b; st.q[b] = a; }
  for (let j = 0; j < N; j++) st.pa[j] = perm[st.q[j]];
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], u: 0.5, m: 0.5, kk: 0.06, om: 7, amp: 0.5,
    T: [newTree(), newTree()],
    pa: new Int8Array(N), q: new Int8Array(N), perm: new Int8Array(N), pairs: [], act: new Uint8Array(NPR), sw: [],
    cur: new Int8Array(N), xf: new Float32Array(N), sb: new Float32Array(N).fill(9), tx: new Float32Array(N), sl: new Float32Array(N),
    hue: new Float32Array(N), hf: new Float32Array(N), hq: new Float32Array(N), cp: new Float32Array(N), nextTry: 0.1, nextKick: 20, nextRepl: 100, que: [],
    B: new Float32Array(NPX * 3), TB: new Float32Array(NPX),
  };
  params.st = st;
}

// ---- search and events ----
function flash(T, v, a) { T.fu[v] = max(T.fu[v], a); }

function attempt(st, force) {
  const c0 = crossings(st), A = st.T[0], B = st.T[1];
  let bT = null, bv = 0, bU = -1, bd = 1e9;
  for (let i = 0; i < 3; i++) {
    // one tree's flip, or the same clade flipped in both
    const paired = rnd(st) < 0.4, T = paired || rnd(st) < 0.5 ? A : B, v = N + floor(rnd(st) * (N - 1));
    const u = paired ? findMask(B, A.mask[v]) : -1;
    flipNode(T, v);
    if (u >= 0) flipNode(B, u);
    const d = crossings(st) - c0;
    flipNode(T, v);
    if (u >= 0) flipNode(B, u);
    if (d < bd || (d === bd && u >= 0 && bU < 0)) { bd = d; bT = T; bv = v; bU = u; }
  }
  const pUp = 0.1 + 0.2 * c0 / (c0 + 8) + 0.22 * st.kk;
  const p = bd < 0 ? 1 : bd === 0 ? (bU >= 0 ? 0.2 : 0.45) : pUp * exp(-bd / 3);
  if (force || rnd(st) < p) {
    flipNode(bT, bv); flash(bT, bv, 1);
    if (bU >= 0) { flipNode(B, bU); flash(B, bU, 1); }
    return true;
  }
  flash(bT, bv, 0.2);
  return false;
}

function hostSwitch(st) {
  const hp = st.T[0].pos, a = floor(rnd(st) * N);
  let b = (a + 5) % N;
  for (let i = 0; i < 12; i++) {
    const c = floor(rnd(st) * N);
    if (c !== a && abs(hp[st.pa[a]] - hp[st.pa[c]]) >= 4) { b = c; break; }
  }
  st.sw.push({ a, b, end: st.time + 9 + 12 * rnd(st) });
  while (st.sw.length > 1 + floor(4 * st.kk)) st.sw.shift();
  if (rnd(st) < 0.5) {
    const p = floor(rnd(st) * NPR), r = (p + 1 + floor(rnd(st) * (NPR - 1))) % NPR, x = st.pairs[p][1];
    st.pairs[p][1] = st.pairs[r][0]; st.pairs[r][0] = x;
  }
  rebuildPA(st);
}

// a burst of flips in one clade, a tenth of a second apart
function scramble(st) {
  const T = st.T[rnd(st) < 0.5 ? 0 : 1];
  const want = 4 + floor(4 * st.kk * rnd(st) + 2 * rnd(st));
  let v = T.root, t = st.time, n = 0;
  for (let i = 0; i < 30; i++) {
    const c = N + floor(rnd(st) * (N - 1));
    if (T.cnt[c] >= want - 1 && T.cnt[c] <= want + 3) { v = c; break; }
  }
  const q = (u) => {
    if (u < N) return;
    if (rnd(st) < 0.6 && n < 7) { t += 0.1 + 0.05 * rnd(st); st.que.push({ t, T, v: u }); n++; }
    q(T.L[u]); q(T.R[u]);
  };
  q(v);
}

function replaceClade(st) {
  const A = st.T[0], B = st.T[1], cand = [];
  for (let v = N; v < NN; v++) {
    const c = A.cnt[v], u = findMask(B, A.mask[v]), need = HLOW + GAP * (c - 2);
    if (c >= 3 && c <= 8 && u >= 0 && A.h[v] >= need && B.h[u] >= need) cand.push(v);
  }
  if (!cand.length) return;
  const v = cand[floor(rnd(st) * cand.length)], mask = A.mask[v];
  const ids = [];
  for (let i = 0; i < N; i++) if (mask & (1 << i)) ids.push(i);
  const sp = kingman(st, ids);
  for (let ti = 0; ti < 2; ti++) {
    const T = st.T[ti], u = ti === 0 ? v : findMask(B, mask), pool = [];
    for (let w = N; w < NN; w++) if (w !== u && (T.mask[w] & ~mask) === 0) pool.push(w);
    const od = T.xd.slice(), oh = T.hd.slice(), hcl = T.h[u];
    install(st, T, sp, u, pool, HLOW, hcl, ti === 1);
    for (let i = 0; i < N - 1; i++) {
      const w = T.po[i], a = T.L[w], b = T.R[w];
      const mid = 0.5 * ((a < N ? T.ex[a] : T.xd[a]) + (b < N ? T.ex[b] : T.xd[b]));
      if ((T.mask[w] & ~mask) === 0) {
        T.ox[w] = od[w] - mid; T.oh[w] = oh[w] - T.h[w]; T.xd[w] = od[w]; T.hd[w] = oh[w];
        flash(T, w, 0.7);
      }
    }
  }
}
function findMask(T, mask) {
  for (let v = N; v < NN; v++) if (T.mask[v] === mask) return v;
  return -1;
}

function kick(st) {
  const kk = st.kk;
  const f = rnd(st) < 0.72 - 0.4 * kk ? hostSwitch : scramble;
  f(st);
  if (rnd(st) < kk) f(st);
}

// ---- time ----
function springs(st, h) {
  const om = st.om, e = exp(-om * h), t = st.time;
  for (let ti = 0; ti < 2; ti++) {
    const T = st.T[ti];
    for (let i = 0; i < N; i++) {
      const tg = XM + XSP * T.pos[i], d = T.lx[i] - tg, j = T.lv[i] + om * d;
      T.lx[i] = tg + (d + j * h) * e;
      T.lv[i] = (T.lv[i] - om * j * h) * e;
      T.mv[i] = abs(T.lx[i] - tg);
      T.ex[i] = T.lx[i] + swayAt(ti, T.lx[i], t, st.amp);
    }
    nodes(T);
    const dx = exp(-h * 2.4), dh = exp(-h * 1.8), fa = 1 - exp(-h / 0.07), fd = exp(-h / 0.8);
    for (let v = N; v < NN; v++) {
      T.ox[v] *= dx; T.oh[v] *= dh;
      T.fl[v] += (T.fu[v] - T.fl[v]) * fa;
      T.fu[v] *= fd;
    }
  }
}

function swayAt(ti, x, t, a) {
  return ti === 0
    ? a * (0.65 * sin(0.19 * t + 0.13 * x) + 0.35 * sin(0.31 * t - 0.21 * x + 1.3))
    : a * (0.65 * sin(0.16 * t + 0.12 * x + 2.0) + 0.35 * sin(0.27 * t - 0.19 * x + 0.4));
}

function nodes(T) {
  for (let i = 0; i < N - 1; i++) {
    const v = T.po[i], a = T.L[v], b = T.R[v];
    T.xd[v] = 0.5 * ((a < N ? T.ex[a] : T.xd[a]) + (b < N ? T.ex[b] : T.xd[b])) + T.ox[v];
    T.hd[v] = T.h[v] + T.oh[v];
  }
}

function derive(st) {
  const ks = st.ks;
  st.u = cl(ks[1] / 4, 0, 1); st.m = cl((ks[2] + 1) / 2, 0, 1); st.kk = cl(ks[3], 0, 1);
  st.om = 5.5 + 3.5 * st.u; st.amp = 0.45 + 0.75 * st.kk;
}

function step(st, h) {
  st.time += h;
  const t = st.time, k = st.k, ks = st.ks;
  ks[0] = k[0];
  ks[1] += (k[1] - ks[1]) * (1 - exp(-h / 0.3));
  ks[2] += (k[2] - ks[2]) * (1 - exp(-h / 0.35));
  ks[3] += (k[3] - ks[3]) * (1 - exp(-h / 0.4));
  derive(st);
  const u = st.u, kk = st.kk;
  let ch = false;
  for (let p = 0; p < NPR; p++) {
    const on = st.m * 8.4 > p + 0.5 ? 1 : 0;
    if (on !== st.act[p]) { st.act[p] = on; ch = true; }
  }
  for (let i = st.sw.length - 1; i >= 0; i--) if (st.sw[i].end <= t) { st.sw.splice(i, 1); ch = true; }
  if (ch) rebuildPA(st);

  const rate = 0.8 * pow(8, u);
  st.nextTry -= h;
  while (st.nextTry <= 0) { attempt(st, false); st.nextTry += (0.35 + 0.65 * expo(st)) / rate; }
  st.nextKick -= h;
  if (st.nextKick <= 0) { kick(st); st.nextKick = 26 * pow(4 / 26, kk) * (0.4 + 0.6 * min(2.5, expo(st))); }
  st.nextRepl -= h;
  if (st.nextRepl <= 0) { replaceClade(st); st.nextRepl = 100 * pow(0.3, kk) * (0.5 + 0.5 * min(2.5, expo(st))); }
  for (let i = st.que.length - 1; i >= 0; i--) {
    const e = st.que[i];
    if (e.t <= t) { flipNode(e.T, e.v); flash(e.T, e.v, 1); st.que.splice(i, 1); }
  }

  springs(st, h);

  // a strand that changes host slides along the host leaf line
  const ds = 1.55 - 0.65 * u, T0 = st.T[0];
  for (let j = 0; j < N; j++) {
    if (st.pa[j] !== st.cur[j]) { st.xf[j] = st.tx[j]; st.cur[j] = st.pa[j]; st.sb[j] = 0; }
    st.sb[j] = min(2, st.sb[j] + h / ds);
    const e = sstep(0, 1, st.sb[j]);
    st.tx[j] = st.xf[j] * (1 - e) + T0.ex[st.cur[j]] * e;
    st.sl[j] = sin(PI * e);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) start(st);
  let rest = cl(dt || 0, 0, 0.1);
  while (rest > 1e-6) { const h = min(rest, STEP); step(st, h); rest -= h; }
}

function start(st) {
  st.init = true;
  st.ks = st.k.slice();
  const ids = [], pool = [];
  for (let i = 0; i < N; i++) ids.push(i);
  for (let i = N; i < NN - 1; i++) pool.push(i);
  const sp = kingman(st, ids);
  install(st, st.T[0], sp, NN - 1, pool, HLOW, HR, false);
  install(st, st.T[1], sp, NN - 1, pool, HLOW, HR, true);
  for (let j = 0; j < N; j++) { st.hue[j] = st.T[0].pos[j] / (N - 1); st.hf[j] = 0.02 + 0.025 * rnd(st); st.hq[j] = 6.2832 * rnd(st); st.cp[j] = 1.6 + 0.7 * rnd(st); }
  // mismatch pairs: leaves 5 slots or more apart, so a swap makes a long cross
  const free = ids.slice(), hp0 = st.T[0].pos;
  for (let i = N - 1; i > 0; i--) { const r = floor(rnd(st) * (i + 1)), x = free[i]; free[i] = free[r]; free[r] = x; }
  while (free.length) {
    const a = free.shift();
    let bi = 0;
    for (let i = 0; i < free.length; i++) if (abs(hp0[free[i]] - hp0[a]) >= 5) { bi = i; break; }
    st.pairs.push([a, free.splice(bi, 1)[0]]);
  }
  derive(st);
  for (let p = 0; p < NPR; p++) st.act[p] = st.m * 8.4 > p + 0.5 ? 1 : 0;
  const n0 = floor(4 * st.kk + rnd(st));
  for (let i = 0; i < n0; i++) { hostSwitch(st); st.sw[st.sw.length - 1].end = 4 + 20 * rnd(st); }
  rebuildPA(st);
  st.cur.set(st.pa);
  // the search has been running a while: the opening is part way down, with a flip in the middle of its ease
  const goal = 12 + 20 * st.m + 5 * n0;
  for (let i = 0; i < 60 && crossings(st) > goal; i++) attempt(st, false);
  for (let ti = 0; ti < 2; ti++) {
    const T = st.T[ti];
    for (let i = 0; i < N; i++) { T.lx[i] = XM + XSP * T.pos[i]; T.ex[i] = T.lx[i]; }
    nodes(T);
  }
  for (let j = 0; j < N; j++) { st.tx[j] = st.T[0].ex[st.pa[j]]; st.xf[j] = st.tx[j]; }
  for (let ti = 0; ti < 2; ti++) { st.T[ti].fl.fill(0); st.T[ti].fu.fill(0); }
  // and a clade of four to seven leaves is part way through trading places
  const T = st.T[rnd(st) < 0.5 ? 0 : 1], pick = [];
  for (let v = N; v < NN; v++) if (T.cnt[v] >= 4 && T.cnt[v] <= 7) pick.push(v);
  if (pick.length) { const v = pick[floor(rnd(st) * pick.length)]; flipNode(T, v); flash(T, v, 1); } else attempt(st, true);
  st.nextKick = 26 * pow(4 / 26, st.kk) * (0.3 + 0.5 * rnd(st));
  st.nextRepl = 100 * pow(0.3, st.kk) * (0.4 + 0.6 * rnd(st));
  let w = 0.32;
  while (w > 1e-6) { const h = min(w, STEP); springs(st, h); w -= h; }
  st.nextTry = 0.9;
}

// ---- drawing ----
// a rectangle by exact coverage, the maximum where they meet
function rect(TB, x0, x1, y0, y1, val) {
  const ya = max(0, floor(y0)), yb = min(H - 1, ceil(y1) - 1), xa = max(0, floor(x0)), xb = min(W - 1, ceil(x1) - 1);
  for (let y = ya; y <= yb; y++) {
    const cy = min(y + 1, y1) - max(y, y0);
    if (cy <= 0) continue;
    for (let x = xa; x <= xb; x++) {
      const cx = min(x + 1, x1) - max(x, x0);
      if (cx <= 0) continue;
      const o = y * W + x, c = cx * cy * val;
      if (c > TB[o]) TB[o] = c;
    }
  }
}

function drawTree(TB, T, dir, y0, val) {
  const yOf = (hh) => y0 + dir * hh;
  const stem = (xc, ha, hb, cap) => {
    const ya = yOf(ha), yb = yOf(hb), lo = min(ya, yb) - (cap ? 0 : 1), hi = max(ya, yb) + (cap ? 0 : 1);
    rect(TB, xc - 1, xc + 1, lo, hi, val);
  };
  for (let v = N; v < NN; v++) {
    const a = T.L[v], b = T.R[v], hv = T.hd[v];
    const xa = a < N ? T.ex[a] : T.xd[a], xb = b < N ? T.ex[b] : T.xd[b];
    rect(TB, min(xa, xb) - 1, max(xa, xb) + 1, yOf(hv) - 1, yOf(hv) + 1, val);
    stem(xa, a < N ? 0 : T.hd[a], hv, a < N);
    stem(xb, b < N ? 0 : T.hd[b], hv, b < N);
  }
  const r = T.root, yr = yOf(T.hd[r]);
  rect(TB, T.xd[r] - 1, T.xd[r] + 1, min(dir < 0 ? 0 : H, yr), max(dir < 0 ? 0 : H, yr), val);
}

function strand(B, xt, xb, r, g, b, amp, sig, pw) {
  const dx = xb - xt, L = YB - YT;
  for (let row = YT - 4; row <= YB + 3; row++) {
    for (let s = 0; s < SS; s++) {
      const yy = row + (s + 0.5) / SS, u = (yy - YT) / L, uc = cl(u, 0, 1);
      // an S, vertical at both ends, steeper or gentler by strand so crossings do not all fall on one spot
      let xc = xt, sl = 0;
      if (u >= 1) xc = xb;
      else if (u > 0) {
        const a = pow(uc, pw), c = pow(1 - uc, pw), q = a + c;
        xc = xt + dx * a / q;
        sl = dx * pw * pow(uc * (1 - uc), pw - 1) / (q * q) / L;
      }
      const al = amp * sstep(YT - 4, YT - 1.5, yy) * (1 - sstep(YB + 1.5, YB + 3.8, yy)) / SS;
      if (al <= 0) continue;
      const k2 = 1 / (sig * sig * (1 + sl * sl)), rr = sig * sqrt(1 + sl * sl) * 1.6;
      const x0 = max(0, floor(xc - rr)), x1 = min(W - 1, ceil(xc + rr));
      for (let x = x0; x <= x1; x++) {
        const d = x + 0.5 - xc, w = exp(-pow(d * d * k2, 1.7)) * al;
        const o = (row * W + x) * 3;
        B[o] += r * w; B[o + 1] += g * w; B[o + 2] += b * w;
      }
    }
  }
}

function disc(B, x, y, R, a) {
  const x0 = max(0, floor(x - R)), x1 = min(W - 1, ceil(x + R)), y0 = max(0, floor(y - R)), y1 = min(H - 1, ceil(y + R));
  const R2 = R * R;
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, dy = yy + 0.5 - y, d2 = dx * dx + dy * dy;
      if (d2 >= R2) continue;
      const q = 1 - d2 / R2, w = q * q * a, o = (yy * W + xx) * 3;
      B[o] += w; B[o + 1] += 0.93 * w; B[o + 2] += 0.8 * w;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const B = st.B, TB = st.TB, T0 = st.T[0], T1 = st.T[1];
  B.fill(0); TB.fill(0);
  const tt = st.time, h0 = st.ks[0] + HUE0 + 0.011 * tt + 0.19 * (1 - Math.cos(0.021 * tt));
  for (let j = 0; j < N; j++) {
    hsv(h0 + SPAN * st.hue[j] + 0.09 * sin(st.hf[j] * tt + st.hq[j]), 0.88, 1);
    const f = min(1, max(T0.mv[st.cur[j]] / 6, T1.mv[j] / 6, st.sl[j]));
    strand(B, st.tx[j], T1.ex[j], cr, cg, cb, 1.12 + 0.55 * f, SW * (1 + 0.15 * f), st.cp[j]);
  }
  drawTree(TB, T0, -1, YT, 1);
  drawTree(TB, T1, 1, YB, 1);
  for (let ti = 0; ti < 2; ti++) {
    const T = st.T[ti];
    for (let v = N; v < NN; v++) {
      const f = T.fl[v];
      if (f < 0.03) continue;
      disc(B, T.xd[v], ti === 0 ? YT - T.hd[v] : YB + T.hd[v], 2.8, f * 1.5);
    }
  }
  for (let p = 0; p < NPX; p++) {
    const o = p * 3, tv = TB[p];
    const rr = exp(-KT * B[o]) * (1 - TCOL[0] * tv), gg = exp(-KT * B[o + 1]) * (1 - TCOL[1] * tv), bb = exp(-KT * B[o + 2]) * (1 - TCOL[2] * tv);
    display.setPixel(p % W, (p / W) | 0, ((1 - rr) * 255 + 0.5) | 0, ((1 - gg) * 255 + 0.5) | 0, ((1 - bb) * 255 + 0.5) | 0);
  }
}
