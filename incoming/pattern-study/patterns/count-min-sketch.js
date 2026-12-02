// ===== Patternflow pattern =====
// Title:   Count-Min Sketch
// Family:  cmsketch
// Idea:    A stream of 480 different items arrives in Zipf-skewed order and is counted by a real Count-Min Sketch of five hash rows, each row a luminous ridge of 16 to 64 counters in its own band down the tall panel, so a heavy hitter raises a peak in every row but at a different place in each, while a cream thread hangs from the top through the five cells one queried item hashes to, coral lids on those cells show how far collisions inflated each counter over the true count that a teal tick marks, and the lowest cell, the one that sets the estimate, glows.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Count-Min Sketch, d rows of w counters where an item adds one to the cell h_j(x) in every row j and its count is estimated as the smallest of those d cells, which never falls under the true count (Graham Cormode and S. Muthukrishnan, "An Improved Data Stream Summary: The Count-Min Sketch and its Applications", Journal of Algorithms 55, 2005; first presented 2003 to 2004), from memory; the update is the real one, the hashes are the Carter-Wegman family ((a x + b) mod p) mod w with p = 2^31 - 1 and its own a and b for each row, the true counts are kept beside the sketch, and the sketch runs with the plain update and, over minute-long spells, with conservative update (only the cells holding the minimum are raised); the continuous exponential decay of old counts (half-life 4.9 s), the Zipf stream with its rank shuffles, the refill of a resized table from the stream's last seconds, the fresh hash a row draws every 6 to 11 s and the drawing are the pattern's own
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..4, Skew=-1..1, Width=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the five rows run from blue at the top through violet and orchid to rose and apricot at the bottom, the thread and the estimate are cream, the true counts teal and the overcount caps coral.
// Knob 2: Rate. 0 to 4, opening at 2. Items a second, 40 x 10 ^ (Rate / 4): 40 at 0, 126 at 2 and 400 at 4. Slow, the counters hold a few hundred counts, each ridge twitches with every arrival and the arrival glows (one soft ten-LED flash where an item lands in a row) come as separate pulses; fast, the ridges settle into smooth swells and the glow runs along them in a bright, unbroken shimmer.
// Knob 3: Skew. -1 to 1, opening at 0. The Zipf exponent s of the stream, 1 + Skew, an item of rank r arriving with chance proportional to 1 / r to the s. At -1 every item is as likely as any other and the five ridges stand level at about the same height; at 0 the plain 1 / r, where the top item is 15 percent of the stream and two or three peaks stand in each row; at 1 s = 2 and a single item is 61 percent, one tall spire in every row over a low floor. The stream follows the knob within a few seconds as the old counts die away.
// Knob 4: Width. -1 to 1, opening at 0.06. The width w of every row, 16 x 4 ^ ((Width + 1) / 2): 16 counters at -1 (four LEDs each, about thirty items to a cell, caps as tall as the true counts), 33 at the opening, 64 at 1 (one LED a cell, about seven items to a cell, caps thin). A new width needs new hashes: the rows empty and the last thirty seconds of the stream are poured back in under them in 2.4 s, so the ridges grow again from the floor.

const W = 64, H = 128, NPX = W * H;
const { floor, abs, exp, sqrt, sin, cos, log, pow, min, max, round, PI } = Math;
const TWO_PI = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const D = 5;                     // rows, one hash function each
const WMAX = 64;                 // widest row
const NITEM = 480;               // different items in the stream
const PR = 2147483647;           // the prime of the hash family, 2^31 - 1
const BAND = 23, GAP = 3, TOP = 1;
const PITCH = BAND + GAP;        // 1 + 5 x 23 + 4 x 3 = 128
const TAUC = 7.0;                // e-fold time of the decay of counts, seconds
const HIST = 16384, HMASK = HIST - 1;
const REPLAY = 2.4;              // seconds to pour the stream back into a new width
const BASEF = 0.26, GAMMA = 0.6; // height of a count: 0.26 + 0.74 (c / scale) ^ 0.6 of the band

const ROWS = [[84, 124, 255], [140, 108, 250], [196, 104, 230], [236, 112, 184], [250, 170, 92]];
const INK = [16, 12, 34];
const VEIL = [72, 86, 178];   // the haze every row stands in; it and the ink between the bands stay put when Hue turns, so a warm hue never leaves a dark brown ground
const CREAM = [255, 244, 214];
const TEAL = [40, 232, 204];
const CORAL = [255, 108, 84];

// ---- colours, turned round the wheel by Hue with brightness kept ---------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TWO_PI * h), s = sin(TWO_PI * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(v) {
  return [cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255), cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255), cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255)];
}
let cRows = ROWS, cInk = INK, cVeil = VEIL, cCream = CREAM, cTeal = TEAL, cCoral = CORAL, cHue = -1;
function buildColours(h) {
  if (h === cHue) return;
  cHue = h;
  setHue(h);
  // a row never sinks under 245 in its brightest channel, so a warm row is a bright light and not a dark orange
  cRows = ROWS.map((v) => {
    const c = rot(v), m = max(c[0], c[1], c[2]), k = m < 245 ? 245 / m : 1;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  cInk = INK;
  cVeil = VEIL;
  cCream = rot(CREAM);
  cTeal = rot(TEAL);
  cCoral = rot(CORAL);
}

// ---- the knobs ------------------------------------------------------------------------
function knobSet(kv) {
  const k2 = cl(kv[1], 0, 4), k3 = cl(kv[2], -1, 1), k4 = cl(kv[3], -1, 1);
  return {
    hue: cl(kv[0], 0, 1),
    rate: 40 * pow(10, k2 / 4),
    s: 1 + k3,
    w: round(16 * pow(4, (k4 + 1) / 2)),
  };
}

// ---- hashing: ((a x + b) mod p) mod w, a x stays under 2^53 --------------------------------
function drawHashes(st) {
  for (let j = 0; j < D; j++) {
    st.ha[j] = 1 + floor(Math.random() * (PR - 1));
    st.hb[j] = floor(Math.random() * PR);
  }
}
function computeCells(st) {
  const w = st.w;
  for (let j = 0; j < D; j++) {
    const a = st.ha[j], b = st.hb[j], o = j * NITEM;
    for (let i = 0; i < NITEM; i++) st.cell[o + i] = ((a * st.key[i] + b) % PR) % w;
  }
}

// ---- ranks of the stream ----------------------------------------------------------------
function setRanks(st) {
  for (let r = 0; r < NITEM; r++) {
    const it = st.order[r];
    st.lr[it] = log(r + 1);
  }
}
function moveRank(ord, from, to) {
  const it = ord[from];
  if (from > to) for (let i = from; i > to; i--) ord[i] = ord[i - 1];
  else for (let i = from; i < to; i++) ord[i] = ord[i + 1];
  ord[to] = it;
}
// the crowd's favourites change: a middling item climbs into the top three, or the leader falls back
function rankEvent(st) {
  if (Math.random() < 0.7) moveRank(st.order, floor(6 * pow(20, Math.random())), floor(Math.random() * 3));
  else moveRank(st.order, 0, 8 + floor(Math.random() * 33));
  setRanks(st);
}
function pickQuery(st) {
  const r = Math.random() < 0.5 ? floor(Math.random() * 4) : floor(5 * pow(NITEM / 5, Math.random()));
  st.q = st.order[min(r, NITEM - 1)];
}

// ---- the sketch ---------------------------------------------------------------------------
// the height of a count in the band, 0..1; every row and the true counts share the map
function fmap(st, c) {
  const u = c / st.S;
  return BASEF + (1 - BASEF) * pow(u < 0 ? 0 : u > 1 ? 1 : u, GAMMA);
}
function splat(st, j, cellIdx, amp) {
  const xc = (cellIdx + 0.5) * W / st.w;
  const x0 = max(0, floor(xc - 8)), x1 = min(W - 1, floor(xc + 8));
  const o = j * W;
  for (let x = x0; x <= x1; x++) {
    const d = x + 0.5 - xc;
    st.fl[o + x] += amp * exp(-d * d / 26);
  }
}
// one item, weight wt, into the table; the plain update adds to all d cells, the conservative one
// lifts only the cells below (smallest cell + wt)
function addToSketch(st, item, wt, glow) {
  const cnt = st.cnt, cell = st.cell;
  let m = 1e30;
  for (let j = 0; j < D; j++) {
    const v = cnt[j * WMAX + cell[j * NITEM + item]];
    if (v < m) m = v;
  }
  const cu = Math.random() < st.pcu;
  const nv = m + wt;
  for (let j = 0; j < D; j++) {
    const ci = cell[j * NITEM + item], idx = j * WMAX + ci;
    if (cu) {
      if (cnt[idx] < nv) {
        cnt[idx] = nv;
        if (glow) splat(st, j, ci, st.amp);
      }
    } else {
      cnt[idx] += wt;
      if (glow) splat(st, j, ci, st.amp);
    }
  }
}
function drawItem(st) {
  const u = Math.random() * st.cum[NITEM - 1];
  let lo = 0, hi = NITEM - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (st.cum[mid] < u) lo = mid + 1; else hi = mid;
  }
  return lo;
}
function arrive(st, item, glow) {
  st.truth[item] += 1;
  const k = st.hn & HMASK;
  st.hi[k] = item;
  st.ht[k] = st.t;
  st.hn++;
  addToSketch(st, item, 1, glow);
}

// a new width: new hashes, empty rows, and the stream of the last seconds poured back in
function rehash(st, w) {
  const oldW = st.w;
  const od = new Float64Array(oldW);
  const oldDc = st.dc.slice();
  st.w = w;
  drawHashes(st);
  computeCells(st);
  st.cnt.fill(0);
  // the displayed ridge carries over, resampled to the new cells, and sinks to the new counts
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < oldW; i++) od[i] = oldDc[j * WMAX + i];
    for (let c = 0; c < w; c++) {
      const u = (c + 0.5) * oldW / w - 0.5;
      const i0 = floor(u), fr = u - i0;
      const a = od[cl(i0, 0, oldW - 1)], b = od[cl(i0 + 1, 0, oldW - 1)];
      st.dc[j * WMAX + c] = a + (b - a) * fr;
    }
  }
  const idx = [], wts = [];
  let tot = 0;
  const n = min(st.hn, HIST);
  for (let k = st.hn - n; k < st.hn; k++) {
    const age = st.t - st.ht[k & HMASK];
    if (age > 4.5 * TAUC) continue;
    idx.push(k & HMASK);
    const wt = exp(-age / TAUC);
    wts.push(wt);
    tot += wt;
  }
  st.rp = { idx, wts, tot, pos: 0, acc: 0, el: 0 };
}
function stepReplay(st, dt) {
  const rp = st.rp;
  rp.el += dt;
  const target = min(1, rp.el / REPLAY) * rp.tot;
  while (rp.pos < rp.idx.length && (rp.acc < target || rp.el >= REPLAY)) {
    const k = rp.idx[rp.pos];
    addToSketch(st, st.hi[k], exp(-(st.t - st.ht[k]) / TAUC), false);
    rp.acc += rp.wts[rp.pos];
    rp.pos++;
  }
  if (rp.pos >= rp.idx.length) st.rp = null;
}

// one row gets a fresh hash: a new a and b, and the stream of the last thirty seconds counted into it at once
function refreshRow(st, j) {
  st.ha[j] = 1 + floor(Math.random() * (PR - 1));
  st.hb[j] = floor(Math.random() * PR);
  const a = st.ha[j], b = st.hb[j], o = j * NITEM, w = st.w, row = j * WMAX;
  for (let i = 0; i < NITEM; i++) st.cell[o + i] = ((a * st.key[i] + b) % PR) % w;
  for (let c = 0; c < WMAX; c++) st.cnt[row + c] = 0;
  const n = min(st.hn, HIST);
  for (let k = st.hn - n; k < st.hn; k++) {
    const age = st.t - st.ht[k & HMASK];
    if (age > 4.5 * TAUC) continue;
    st.cnt[row + st.cell[o + st.hi[k & HMASK]]] += exp(-age / TAUC);
  }
  st.morph[j] = 0.5;
}

// ---- state -------------------------------------------------------------------------------------
function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, w: kn.w, wPend: kn.w, wTim: 0,
    key: new Int32Array(NITEM), order: new Int32Array(NITEM), lr: new Float64Array(NITEM),
    pw: new Float64Array(NITEM), cum: new Float64Array(NITEM), truth: new Float64Array(NITEM),
    ha: new Float64Array(D), hb: new Float64Array(D), cell: new Uint8Array(D * NITEM),
    cnt: new Float64Array(D * WMAX), dc: new Float64Array(D * WMAX),
    S: 20, pcu: 0, cuT: 0, modeT: 60 + 40 * Math.random(), rfT: 38 + 5 * Math.random(), rfOrder: [], morph: new Float64Array(D),
    nextArr: 0, evT: 44 + 25 * Math.random(), amp: 0.1,
    hi: new Int32Array(HIST), ht: new Float64Array(HIST), hn: 0, rp: null,
    q: 0, qT: 7, xq: new Float64Array(D), qc: new Float64Array(D), qt: 0, mw: new Float64Array(D), minRow: 0,
    fl: new Float32Array(D * W), rid: new Float32Array(D * W), tmp: new Float32Array(W),
    buf: new Float32Array(NPX * 3), tcov: new Float32Array(NPX),
    sy1: new Float32Array(H), cy1: new Float32Array(H), sy2: new Float32Array(H), cy2: new Float32Array(H),
    sx1: new Float32Array(W), cx1: new Float32Array(W), sx2: new Float32Array(W), cx2: new Float32Array(W),
    pre: true,
  };
  const used = new Set();
  for (let i = 0; i < NITEM; i++) {
    let k;
    do { k = 1 + floor(Math.random() * 2097151); } while (used.has(k));
    used.add(k);
    st.key[i] = k;
    st.order[i] = i;
  }
  for (let i = NITEM - 1; i > 0; i--) {
    const k = floor(Math.random() * (i + 1));
    const tt = st.order[i]; st.order[i] = st.order[k]; st.order[k] = tt;
  }
  setRanks(st);
  for (let i = 0; i < NITEM; i++) st.pw[i] = exp(-kn.s * st.lr[i]);
  for (let y = 0; y < H; y++) {
    st.sy1[y] = sin(0.23 * y); st.cy1[y] = cos(0.23 * y);
    st.sy2[y] = sin(-0.31 * y); st.cy2[y] = cos(-0.31 * y);
  }
  drawHashes(st);
  computeCells(st);
  params.st = st;
  for (let i = 0; i < 300; i++) step(st, 0.1);   // thirty seconds of the stream before the first frame
  st.pre = false;
  st.q = st.order[0];                            // it opens on the favourite
  st.qT = 5 + 3 * Math.random();
  // the picture starts settled: the easing catches up with the counters
  for (let j = 0; j < D; j++) for (let c = 0; c < st.w; c++) st.dc[j * WMAX + c] = fmap(st, st.cnt[j * WMAX + c]);
  for (let j = 0; j < D; j++) {
    const ci = st.cell[j * NITEM + st.q];
    st.xq[j] = (ci + 0.5) * W / st.w;
    st.qc[j] = fmap(st, st.cnt[j * WMAX + ci]);
  }
  st.qt = fmap(st, st.truth[st.q]);
  st.mw[st.minRow] = 1;
  st.fl.fill(0);
  ridge(st);
  return st;
}

function ridge(st) {
  const w = st.w, tmp = st.tmp, cwid = W / w;
  const guard = 0.95 * cl((2.4 - cwid) / 1.2, 0, 1);  // on narrow cells a tall peak keeps its height: it is not smoothed away
  const kap = max(0.5, cl((cwid - 1) / 1.5, 0, 1));  // low noise is blurred a little, wide cells more
  const shoulder = 0.62 * cl(2 - cwid, 0, 1);
  for (let j = 0; j < D; j++) {
    const o = j * WMAX;
    let mean = 0;
    for (let c = 0; c < w; c++) mean += st.dc[o + c];
    mean /= w;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) * w / W - 0.5;
      const i0 = floor(u), fr = u - i0;
      const a = st.dc[o + cl(i0, 0, w - 1)], b = st.dc[o + cl(i0 + 1, 0, w - 1)];
      const sm = fr * fr * (3 - 2 * fr);
      let v = a + (b - a) * sm;
      const ex = st.dc[o + min(w - 1, floor((x + 0.5) * w / W))] - mean;
      const own = mean + guard * cl(ex / 0.22, 0, 1) * ex;     // only a cell standing well over the row keeps its height
      if (ex > 0 && own > v) v = own;
      tmp[x] = v;
    }
    for (let x = 0; x < W; x++) {
      const l = tmp[x > 0 ? x - 1 : 0], r = tmp[x < W - 1 ? x + 1 : W - 1];
      let v = tmp[x] + kap * (0.25 * l + 0.5 * tmp[x] + 0.25 * r - tmp[x]);
      const sh = shoulder * (l > r ? l : r);            // a one-cell peak stands on shoulders, three LEDs wide at its foot
      if (sh > v) v = sh;
      st.rid[j * W + x] = BAND * v;
    }
  }
}

function step(st, dt) {
  const kn = st.kn;
  st.t += dt;

  // a new width, once the knob has rested on it
  if (kn.w !== st.w) {
    if (kn.w !== st.wPend) { st.wPend = kn.w; st.wTim = 0; }
    else {
      st.wTim += dt;
      if (st.wTim > 0.4) { rehash(st, kn.w); st.wPend = kn.w; }
    }
  } else { st.wPend = st.w; st.wTim = 0; }

  if (st.t >= st.evT) { rankEvent(st); st.evT = st.t + 20 + 40 * Math.random(); }
  if (st.t >= st.rfT && !st.rp) {
    if (!st.rfOrder.length) {
      st.rfOrder = [0, 1, 2, 3, 4];
      for (let i = 4; i > 0; i--) { const k = floor(Math.random() * (i + 1)); const tt = st.rfOrder[i]; st.rfOrder[i] = st.rfOrder[k]; st.rfOrder[k] = tt; }
    }
    refreshRow(st, st.rfOrder.pop());
    st.rfT = st.t + 6 + 5 * Math.random();
  }
  if (st.t >= st.modeT) { st.cuT = 1 - st.cuT; st.modeT = st.t + 50 + 50 * Math.random(); }
  st.pcu += (st.cuT - st.pcu) * (1 - exp(-dt / 3));

  // old counts die away, truth and sketch alike
  const dec = exp(-dt / TAUC);
  const cnt = st.cnt;
  for (let i = 0; i < D * WMAX; i++) cnt[i] *= dec;
  const tr = st.truth;
  for (let i = 0; i < NITEM; i++) tr[i] *= dec;

  // the stream: Zipf weights follow the knob within a second or two
  const ke = 1 - exp(-dt);
  let acc = 0;
  for (let i = 0; i < NITEM; i++) {
    const tw = exp(-kn.s * st.lr[i]);
    st.pw[i] += (tw - st.pw[i]) * ke;
    acc += st.pw[i];
    st.cum[i] = acc;
  }
  st.amp = 0.1 * pow(126 / kn.rate, 0.2);
  const glow = !st.pre;
  if (st.nextArr < st.t - 0.2) st.nextArr = st.t - 0.2;
  let guard = 0;
  while (st.nextArr <= st.t && guard < 80) {
    arrive(st, drawItem(st), glow);
    st.nextArr += -log(1 - Math.random()) / kn.rate;
    guard++;
  }
  if (st.rp) stepReplay(st, dt);

  // the glow of arrivals dies fast
  const fd = exp(-dt / 0.15);
  for (let i = 0; i < D * W; i++) st.fl[i] *= fd;

  // what is shown eases toward what is counted; the scale follows the tallest counter slowly
  let top = 8;
  for (let j = 0; j < D; j++) for (let c = 0; c < st.w; c++) { const v = cnt[j * WMAX + c]; if (v > top) top = v; }
  const goal = top * 1.06;
  st.S += (goal - st.S) * (1 - exp(-dt / (goal > st.S ? 0.5 : 3)));
  for (let j = 0; j < D; j++) {
    const o = j * WMAX;
    const kc = 1 - exp(-dt / (0.14 + st.morph[j]));
    st.morph[j] *= exp(-dt / 1.2);
    for (let c = 0; c < st.w; c++) st.dc[o + c] += (fmap(st, cnt[o + c]) - st.dc[o + c]) * kc;
  }

  // the query: where it lands in each row, which cell is the least, and its true count
  st.qT -= dt;
  if (st.qT <= 0) { pickQuery(st); st.qT = 6 + 4 * Math.random(); }
  const cv = [0, 0, 0, 0, 0];
  for (let j = 0; j < D; j++) {
    const ci = st.cell[j * NITEM + st.q];
    cv[j] = cnt[j * WMAX + ci];
    const xt = (ci + 0.5) * W / st.w;
    st.xq[j] += (xt - st.xq[j]) * (1 - exp(-dt / (0.16 + 0.05 * j)));
  }
  let best = st.minRow;
  for (let j = 0; j < D; j++) if (cv[j] < cv[best] * 0.97) best = j;
  st.minRow = best;
  const kq = 1 - exp(-dt / 0.2);
  for (let j = 0; j < D; j++) {
    st.qc[j] += (fmap(st, cv[j]) - st.qc[j]) * kq;
    st.mw[j] += ((j === st.minRow ? 1 : 0) - st.mw[j]) * (1 - exp(-dt / 0.25));
  }
  st.qt += (fmap(st, min(tr[st.q], cv[st.minRow])) - st.qt) * kq;
  if (!st.pre) ridge(st);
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

// ---- painting --------------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}
// an axis-aligned box, area-covered
function box(xa, ya, xb, yb, c, a0) {
  if (xb < xa) { const t = xa; xa = xb; xb = t; }
  if (yb < ya) { const t = ya; ya = yb; yb = t; }
  const x0 = max(0, floor(xa)), x1 = min(W - 1, Math.ceil(xb) - 1);
  const y0 = max(0, floor(ya)), y1 = min(H - 1, Math.ceil(yb) - 1);
  for (let y = y0; y <= y1; y++) {
    const cy = min(yb, y + 1) - max(ya, y);
    if (cy <= 0) continue;
    for (let x = x0; x <= x1; x++) {
      const cx = min(xb, x + 1) - max(xa, x);
      if (cx > 0) blend((y * W + x) * 3, c[0], c[1], c[2], cx * cy * a0);
    }
  }
}
function disk(cx, cy, R, c, a0, soft) {
  const x0 = max(0, floor(cx - R - 1)), x1 = min(W - 1, Math.ceil(cx + R + 1));
  const y0 = max(0, floor(cy - R - 1)), y1 = min(H - 1, Math.ceil(cy + R + 1));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      let k;
      if (soft) { k = 1 - d / R; if (k <= 0) continue; k *= k; } else { k = R + 0.5 - d; if (k <= 0) continue; if (k > 1) k = 1; }
      blend((y * W + x) * 3, c[0], c[1], c[2], k * a0);
    }
}
// a thread: stamps of radius 1 (two LEDs thick) along a path, kept as coverage and blended once
function stamp(tc, cx, cy) {
  const x0 = max(0, floor(cx - 2)), x1 = min(W - 1, Math.ceil(cx + 2));
  const y0 = max(0, floor(cy - 2)), y1 = min(H - 1, Math.ceil(cy + 2));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
      const k = 1.5 - d;
      if (k <= 0) continue;
      const i = y * W + x, v = k > 1 ? 1 : k;
      if (v > tc[i]) tc[i] = v;
    }
}
function threadTo(tc, x0, y0, x1, y1) {
  const dy = y1 - y0;
  const len = sqrt((x1 - x0) * (x1 - x0) + dy * dy);
  const n = max(2, Math.ceil(len / 0.6));
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    const b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
    stamp(tc, (b0 + b1) * x0 + (b2 + b3) * x1, b0 * y0 + b1 * (y0 + 0.55 * dy) + b2 * (y1 - 0.55 * dy) + b3 * y1);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buildColours(st.kn.hue);
  buf = st.buf;
  const t = st.t, w = st.w;

  // moving grain of the grounds, from per-column and per-row sines
  for (let x = 0; x < W; x++) {
    st.sx1[x] = sin(0.37 * x + 0.21 * t); st.cx1[x] = cos(0.37 * x + 0.21 * t);
    st.sx2[x] = sin(0.11 * x - 0.17 * t); st.cx2[x] = cos(0.11 * x - 0.17 * t);
  }

  // the ground between the bands, and the margin above the first
  for (let y = 0; y < H; y++) {
    const rowIn = y - TOP;
    const inBand = rowIn >= 0 && (rowIn % PITCH) < BAND;
    if (inBand) continue;
    for (let x = 0; x < W; x++) {
      const tex = 0.5 + 0.25 * (st.sx1[x] * st.cy1[y] + st.cx1[x] * st.sy1[y]) + 0.25 * (st.sx2[x] * st.cy2[y] + st.cx2[x] * st.sy2[y]);
      const k = 0.85 + 0.3 * tex;
      const p = (y * W + x) * 3;
      buf[p] = cInk[0] * k; buf[p + 1] = cInk[1] * k; buf[p + 2] = cInk[2] * k;
    }
  }

  // the five rows: a haze of the row's colour above, the ridge of counters below
  for (let j = 0; j < D; j++) {
    const y0 = TOP + j * PITCH, yb = y0 + BAND;
    const col = cRows[j];
    const gr0 = 0.5 * (col[0] + cCream[0]), gg0 = 0.5 * (col[1] + cCream[1]), gb0 = 0.5 * (col[2] + cCream[2]);
    const vr = cVeil[0] * 0.75 + col[0] * 0.25, vg = cVeil[1] * 0.75 + col[1] * 0.25, vb = cVeil[2] * 0.75 + col[2] * 0.25;   // this row's haze
    const hr = col[0] * 0.62 + cCream[0] * 0.38, hg = col[1] * 0.62 + cCream[1] * 0.38, hb = col[2] * 0.62 + cCream[2] * 0.38;     // the light over its ridge
    let mean = 0;
    for (let x = 0; x < W; x++) mean += st.rid[j * W + x];
    mean /= W;
    for (let x = 0; x < W; x++) {
      const ry = yb - st.rid[j * W + x];
      const ex = cl((st.rid[j * W + x] - mean) / (BAND - mean + 0.5), 0, 1);   // how far this column stands over the row's floor
      const fv = st.fl[j * W + x];
      for (let y = y0; y < yb; y++) {
        const p = (y * W + x) * 3;
        const tex = 0.5 + 0.25 * (st.sx1[x] * st.cy1[y] + st.cx1[x] * st.sy1[y]) + 0.25 * (st.sx2[x] * st.cy2[y] + st.cx2[x] * st.sy2[y]);
        const dpt = y + 0.5 - ry;                 // below the ridge when positive
        const cov = cl(y + 1 - ry, 0, 1);
        let r, g, b;
        if (cov < 1) {
          const up = dpt < 0 ? -dpt : 0;
          const vk = 0.17 + 0.07 * tex, gk = 0.44 * exp(-up / 3.0);
          r = cInk[0] * 0.6 + vr * vk + hr * gk; g = cInk[1] * 0.6 + vg * vk + hg * gk; b = cInk[2] * 0.6 + vb * vk + hb * gk;
        } else { r = 0; g = 0; b = 0; }
        if (cov > 0) {
          const dd = dpt > 0 ? dpt : 0;
          const gr = 0.36 + 0.64 * exp(-dd / 5.0);
          const tk = gr * (0.93 + 0.14 * tex);
          let fr_ = col[0] * tk, fg_ = col[1] * tk, fb_ = col[2] * tk;
          const heat = ex * exp(-dd / 6) * 0.5;
          fr_ += (gr0 - fr_) * heat; fg_ += (gg0 - fg_) * heat; fb_ += (gb0 - fb_) * heat;
          if (dd < 1.5) {
            const rim = (1 - dd / 1.5) * 0.45;
            fr_ += (255 - fr_) * rim; fg_ += (255 - fg_) * rim; fb_ += (255 - fb_) * rim;
          }
          r = r * (1 - cov) + fr_ * cov; g = g * (1 - cov) + fg_ * cov; b = b * (1 - cov) + fb_ * cov;
        }
        if (fv > 0.01) {
          const wg = exp(-(dpt > 0 ? dpt / 5 : -dpt / 2.6)) * fv * 0.9;
          r += (gr0 - r) * wg; g += (gg0 - g) * wg; b += (gb0 - b) * wg;
        }
        buf[p] = r; buf[p + 1] = g; buf[p + 2] = b;
      }
    }
  }

  // the query: a thread hangs from the top through the one cell it hashes to in each row
  const tc = st.tcov;
  tc.fill(0);
  const ytop = [0, 0, 0, 0, 0];
  for (let j = 0; j < D; j++) ytop[j] = TOP + j * PITCH + BAND - BAND * st.qc[j];
  threadTo(tc, st.xq[0], 0, st.xq[0], ytop[0]);
  for (let j = 0; j < D - 1; j++) threadTo(tc, st.xq[j], TOP + j * PITCH + BAND, st.xq[j + 1], ytop[j + 1]);

  const cw = max(2, W / w), hw = cw / 2;
  for (let j = 0; j < D; j++) {
    const yb = TOP + j * PITCH + BAND;
    const xq = st.xq[j];
    const yc = ytop[j], yt = yb - BAND * min(st.qt, st.qc[j]);
    const m = st.mw[j];
    const lit = [cRows[j][0] + (cCream[0] - cRows[j][0]) * 0.55, cRows[j][1] + (cCream[1] - cRows[j][1]) * 0.55, cRows[j][2] + (cCream[2] - cRows[j][2]) * 0.55];
    box(xq - hw, yc, xq + hw, yb, lit, 0.7);                                // the cell the item lands in
    if (m > 0.02) box(xq - hw, yc, xq + hw, yb, cCream, 0.45 * m);
    if (yt - yc > 0.05) {                                                   // what collisions added: a lid wider than the cell
      const lh = min(yt - yc, 16);
      box(xq - hw - 1, yc, xq + hw + 1, yc + lh, cCoral, 0.95);
      disk(xq, yc + 0.5 * lh, 3.2 + 0.25 * lh, cCoral, 0.22, true);
    }
    box(xq - hw - 4, yt - 2, xq + hw + 4, yt + 2, cInk, 0.45);
    box(xq - hw - 3, yt - 1, xq + hw + 3, yt + 1, cTeal, 0.96);            // the true count
    if (m > 0.02) {
      disk(xq, yc, 8, cCream, 0.34 * m, true);
      disk(xq, yc, 2.4, cCream, 0.95 * m, false);
    }
  }
  for (let i = 0; i < NPX; i++) {
    const a = tc[i];
    if (a > 0.01) blend(i * 3, cCream[0], cCream[1], cCream[2], a * 0.88);
  }

  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl(buf[p], 0, 255) | 0, cl(buf[p + 1], 0, 255) | 0, cl(buf[p + 2], 0, 255) | 0);
  }
}
