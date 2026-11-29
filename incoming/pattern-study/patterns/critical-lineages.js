// ===== Patternflow pattern =====
// Title:   Critical Lineages
// Family:  branching
// Idea:    A family tree runs down the tall panel one generation at a time, every founder keeps its own colour, the lines that still reach the present burn bright through a dim forest of dead ends, and the mean number of children wanders through dying out, critical and exploding.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the branching process of Francis Galton and Henry William Watson, "On the probability of the extinction of families" (1875, from memory), with the critical case m = 1 whose survivors are long and thin (Andrey Kolmogorov, 1938, from memory), original drawing, pattern round 284
// Round:   286
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mean=0..4, Pace=-1..1, Clumping=0..1
//
// Knob 1: Hue. Turns the eight founder colours round the wheel, 0 to 1 is one full turn. At 0 the clans are azure, blue, violet, magenta, rose, amber, green and teal.
// Knob 2: Mean. 0 to 4, opening at 2. The mean number of children M = 2 ^ ((K2 - 2) / 4): 0.71 at 0, 1.00 at the opening (critical), 1.41 at 4. The m that is drawn is M + 0.1 + 0.35 times a slow sum of five sines, so at the opening the panel wanders between dying out and filling up. At 0 it dies out most of the time and new founders refill it, at 4 the fan sits against its cap of 14.
// Knob 3: Pace. -1 to 1, opening at 0. Generations a second, 2 ^ K3: 0.5 at -1, 1 at the opening, 2 at 1. The picture slides up 4.5 LED a generation, so 2.25 LED a second at the slowest and 9 at the fastest.
// Knob 4: Clumping. 0 to 1, opening at 0.06. How uneven the numbers of children are, with the mean held at m. At 0 the count is Poisson. Towards 1 it becomes a negative binomial with shape 40 ^ (1 - K4) * 0.18 ^ K4: at 1 about 7 parents in 10 have none and a few have four or more, so lines die more often and the survivors branch in bursts.
//
// The model. Each individual of a generation leaves an independent random number of children with mean m: Poisson, or Poisson with a gamma-distributed mean when clumped. The children stand in their parent's order, so the links never cross.
// m(t) = M + 0.1 + 0.35 (0.46 sin + 0.36 sin + 0.27 sin + 0.21 sin + 0.15 sin), periods 19.3, 31.7, 47.9, 76.3 and 121.1 s, which do not meet again. The 0.1 is mine: a panel with a cap of 14 needs m a little over 1 to keep its long threads.
// A generation of more than 14 is culled at random down to 14 (limited resources). A child that would stand more than 8 LED from its parent is culled too, outermost first, so a fan opens at a bounded angle. When fewer than 2 individuals are left, founders arrive at random places in the bottom row, and about one generation in eleven brings one more (it takes a place from a random child when the row is full). A founder leaves a child in each of its first three generations, so a new line is never a lone dot.
// A line is bright while some individual in the present (the bottom row) descends from it, and the flag is passed up the tree whenever a generation is added. A line with no descendant left fades to a dim version of its hue over about a second. 40 generations are kept and 28 fit on the panel. The first update runs 44 generations, so the opening picture already has history.
// What is drawn for the eye and is not the process. The x positions: a new row is laid out left to right with the children centred on the parent, then packed to 4.2 LED apart with the least total shift (pool adjacent violators), inside x 4.5 to 59.5, with a push back from the last 13 LED at either side. Each link is an S, x moves from the parent to the child along (1 - cos(pi t)) / 2, 2.4 LED wide with soft edges, and each individual sits up to one LED off its row so that a crowded fan does not turn into a grid.
// Generations sit 4.5 LED apart and the whole tree slides up between steps; a new row grows out of its parents over the first half of a step. Each lineage has one of eight hand-picked hues, and a new founder takes the hue least used in the last three rows. The wash between the lines takes the hue of the lines nearest to it, at about a fifth of full brightness, and a slow field of colour fills the places no clan has reached. The glow behind a bright line is drawn, not computed.

const W = 64, H = 128;
const { floor, ceil, exp, log, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const randn = () => sqrt(-2 * log(1 - Math.random())) * cos(TAU * Math.random());

const GAP = 4.5;        // rows between two generations
const YP = 121;         // y of the newest generation just after a step
const KEEP = 40;        // generations kept
const CAP = 14;         // most individuals in a generation
const SP = 4.2;         // least spacing in x
const MAXD = 8;         // farthest a child stands from its parent in x
const LO = 4.5, HI = 59.5;
const PRE = 44;         // generations run before the first frame
const PAL = [192, 230, 268, 306, 340, 44, 110, 160];   // founder hues, degrees, before K1
const NP = PAL.length;
// the wander of m: amplitude and period in seconds
const BIAS = 0.1;       // a panel with a cap needs m a little over 1 to keep its long threads
const WA = [0.46, 0.36, 0.27, 0.21, 0.15];
const WP = [19.3, 31.7, 47.9, 76.3, 121.1];

// ---- random counts
function gammaS(a) {
  if (a < 1) return gammaS(a + 1) * pow(Math.random(), 1 / a);
  const d = a - 1 / 3, c = 1 / sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = randn(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x * x * x * x || log(u) < 0.5 * x * x + d * (1 - v + log(v))) return d * v;
  }
}
function poisson(l) {
  l = min(l, 30);
  const L = exp(-l);
  let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}

// ---- model
function meanKids(S) {
  let s = 0;
  for (let i = 0; i < WA.length; i++) s += WA[i] * sin(TAU * S.t / WP[i] + S.ph[i]);
  return max(0.05, S.M + 0.35 * s + BIAS);
}

function pickHue(S, items) {
  const cnt = new Array(NP).fill(0), gs = S.gens;
  for (let g = max(0, gs.length - 3); g < gs.length; g++) for (const n of gs[g]) cnt[n.hue]++;
  for (const it of items) cnt[it.hue]++;
  let best = 1e9;
  const pool = [];
  for (let i = 0; i < NP; i++) {
    if (cnt[i] < best) { best = cnt[i]; pool.length = 0; }
    if (cnt[i] === best) pool.push(i);
  }
  return pool[floor(Math.random() * pool.length)];
}

// the new row, left to right, the least total shift from where the parents want it with every gap at least s
function relax(items) {
  const n = items.length;
  if (!n) return;
  const s = n > 1 ? min(SP, (HI - LO) / (n - 1)) : 0;
  const val = [], cnt = [];
  for (let i = 0; i < n; i++) {
    val.push(items[i].des - i * s); cnt.push(1);
    while (val.length > 1 && val[val.length - 2] > val[val.length - 1]) {
      const b = val.pop(), cb = cnt.pop(), a = val.pop(), ca = cnt.pop();
      val.push((a * ca + b * cb) / (ca + cb)); cnt.push(ca + cb);
    }
  }
  let i = 0;
  for (let b = 0; b < val.length; b++) {
    const q = cl(val[b], LO, HI - (n - 1) * s);
    for (let k = 0; k < cnt[b]; k++, i++) items[i].x = q + i * s;
  }
}

function nextGen(S) {
  const gs = S.gens, prev = gs.length ? gs[gs.length - 1] : [];
  const m = meanKids(S), r = S.r, items = [];
  for (const p of prev) {
    let k = min(8, poisson(r > 40 ? m : (m * gammaS(r)) / r));
    if (p.fresh > 0 && k < 1) k = 1;   // a founder leaves a child in each of its first three generations, so no line is a lone dot or a two-node dash
    for (let j = 0; j < k; j++)
      items.push({ par: p, hue: p.hue, des: p.x + (j - (k - 1) / 2) * 3.4 + randn() * 1.7 + (31.5 - p.x) * 0.02 + (p.x < 13 ? (13 - p.x) * 0.4 : p.x > 51 ? (51 - p.x) * 0.4 : 0) });
  }
  while (items.length > CAP) items.splice(floor(Math.random() * items.length), 1);
  // a child that would have to stand more than MAXD from its parent is culled too, outermost first
  for (let it = 0; it < 30; it++) {
    relax(items);
    let wi = -1, wd = MAXD;
    for (let i = 0; i < items.length; i++) {
      const e = abs(items[i].x - items[i].par.x);
      if (e > wd) { wd = e; wi = i; }
    }
    if (wi < 0) break;
    items.splice(wi, 1);
  }
  // new founders: always at least two, now and then one more
  let imm = 0;
  if (items.length < 2) imm = 2 - items.length;
  else if (Math.random() < 0.09) { imm = 1; if (items.length >= CAP) items.splice(floor(Math.random() * items.length), 1); }
  for (let q = 0; q < imm; q++) {
    let fx = 0, bd = -1;
    for (let c = 0; c < 6; c++) {
      const x = rnd(LO + 2, HI - 2);
      let dm = 99;
      for (const it of items) dm = min(dm, abs(it.des - x));
      if (dm > bd) { bd = dm; fx = x; }
    }
    let at = 0;
    while (at < items.length && items[at].des <= fx) at++;
    items.splice(at, 0, { par: null, hue: pickHue(S, items), des: fx });
  }
  relax(items);
  const row = items.map((it) => ({ x: it.x, hue: it.hue, par: it.par, alive: true, lum: 1, ph: rnd(0, TAU), dy: cl(randn() * 0.55, -1, 1), fresh: it.par ? it.par.fresh - 1 : 3 }));
  gs.push(row);
  if (gs.length > KEEP) { gs.shift(); for (const n of gs[0]) n.par = null; }
  // who still reaches the present
  const L = gs.length;
  for (let g = 0; g < L - 1; g++) for (const n of gs[g]) n.alive = false;
  for (let g = L - 1; g > 0; g--) for (const n of gs[g]) if (n.alive && n.par) n.par.alive = true;
}

export function setup(params) {
  const S = {
    t: 0, f: 0, first: true, d: 0.03, k: null, gens: [],
    M: 1, pace: 1, r: 99, hueOff: 0,
    ph: [2.77, 3.865, 3.176, 4.695, 5.879],
    buf: new Float32Array(W * H * 3),
  };
  params.s = S;
}

function setK(S) {
  const K = S.k;
  S.M = pow(2, (K[1] - 2) / 4);
  S.pace = pow(2, K[2]);
  const c = K[3];
  S.r = exp(mx(log(40), log(0.18), c));
  S.hueOff = 360 * K[0];
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const lim = [[0, 1], [0, 4], [-1, 1], [0, 1]];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (cl(kv[i], lim[i][0], lim[i][1]) - S.k[i]) * al;
  setK(S);
  if (S.first) {
    S.first = false;
    for (let n = 0; n < PRE; n++) { nextGen(S); S.t += 1 / S.pace; }
    for (const row of S.gens) for (const n of row) n.lum = n.alive ? 1 : 0;
    S.f = 0;
  }
  S.d = d;
  S.t += d;
  S.f += d * S.pace;
  while (S.f >= 1) { S.f -= 1; nextGen(S); }
  const k = 1 - exp(-d / 0.9);
  for (const row of S.gens) for (const n of row) n.lum += ((n.alive ? 1 : 0) - n.lum) * k;
}

// ---- the picture
const _c = [0, 0, 0];
function hsv(h, s, v, o) {
  h = (((h % 360) + 360) % 360) / 60;
  const i = floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i) {
    case 0: o[0] = v; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = t; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q;
  }
}

const COV = new Float32Array(W + 2);
// an S-shaped ribbon from (x0, y0) to (x1, y1): x follows a cosine ease of y
function ribbon(B, x0, y0, x1, y1, w, soft, r, g, b, A, add, head) {
  const dy = y1 - y0, dx = x1 - x0, hw = w * 0.5;
  const ys = max(0, floor(y0 - 0.5)), ye = min(H - 1, ceil(y1 + 0.5));
  for (let y = ys; y <= ye; y++) {
    let lo = W, hi = -1;
    for (let ss = 0; ss < 2; ss++) {
      const t = (y + 0.25 + 0.5 * ss - y0) / dy;
      if (t < -0.12 || t > 1.12) continue;
      const tc = cl(t, 0, 1), xr = x0 + dx * (0.5 - 0.5 * cos(PI * tc));
      const sl = (dx * 0.5 * PI * sin(PI * tc)) / dy, cs = 1 / sqrt(1 + sl * sl);
      const ext = (hw + soft) / cs, vis = head < 1 ? sm(head, head - 0.2, t) : 1;
      if (vis <= 0) continue;
      const xa = max(0, floor(xr - ext)), xb = min(W - 1, ceil(xr + ext));
      for (let x = xa; x <= xb; x++) {
        let c = (hw + soft - abs(x + 0.5 - xr) * cs) / (2 * soft);
        if (c <= 0) continue;
        if (c > 1) c = 1;
        COV[x] += c * c * (3 - 2 * c) * 0.5 * vis;
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
    }
    for (let x = lo; x <= hi; x++) {
      const c = COV[x];
      COV[x] = 0;
      if (c <= 0) continue;
      const o = (y * W + x) * 3, a = c * A;
      if (add) { B[o] += r * a; B[o + 1] += g * a; B[o + 2] += b * a; }
      else { B[o] += (r - B[o]) * a; B[o + 1] += (g - B[o + 1]) * a; B[o + 2] += (b - B[o + 2]) * a; }
    }
  }
}

function disc(B, cx, cy, R, r, g, b, A) {
  const xa = max(0, floor(cx - R - 1.5)), xb = min(W - 1, ceil(cx + R + 1.5));
  const ya = max(0, floor(cy - R - 1.5)), yb = min(H - 1, ceil(cy + R + 1.5));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = sqrt(dx * dx + dy * dy);
    const c = (1 - sm(R - 0.9, R + 0.7, d)) * A;
    if (c <= 0) continue;
    const o = (y * W + x) * 3;
    B[o] += (r - B[o]) * c; B[o + 1] += (g - B[o + 1]) * c; B[o + 2] += (b - B[o + 2]) * c;
  }
}

function glow(B, cx, cy, s, r, g, b, A) {
  const e = ceil(2.6 * s);
  const xa = max(0, floor(cx - e)), xb = min(W - 1, ceil(cx + e)), ya = max(0, floor(cy - e)), yb = min(H - 1, ceil(cy + e));
  const q = -0.5 / (s * s);
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, a = exp(q * (dx * dx + dy * dy)) * A;
    const o = (y * W + x) * 3;
    B[o] += r * a; B[o + 1] += g * a; B[o + 2] += b * a;
  }
}

// the wash: a coarse grid of 4 LED cells
const GW = 16, GH = 32;
const WR = new Float32Array(GW * GH), WG = new Float32Array(GW * GH), WB = new Float32Array(GW * GH), WWt = new Float32Array(GW * GH);
const CR = new Float32Array(GW * GH), CG = new Float32Array(GW * GH), CB = new Float32Array(GW * GH);
const BR = new Float32Array(NP * 3), DM = new Float32Array(NP * 3), TR = new Float32Array(NP * 3);

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const B = S.buf, gens = S.gens, L = gens.length, f = S.f, t = S.t, off = S.hueOff;
  for (let i = 0; i < NP; i++) {
    hsv(PAL[i] + off, 0.8, 1, _c); BR[i * 3] = _c[0]; BR[i * 3 + 1] = _c[1]; BR[i * 3 + 2] = _c[2];
    // dead lines: a faded version of the hue, warm hues paler so that they do not turn brown
    const wm = sm(0, 1, 0.5 + 0.5 * cos(TAU * ((((PAL[i] + off - 50) % 360) + 360) % 360 / 360)));
    hsv(PAL[i] + off, mx(0.72, 0.5, wm), mx(1, 1.25, wm), _c); DM[i * 3] = _c[0]; DM[i * 3 + 1] = _c[1]; DM[i * 3 + 2] = _c[2];
    hsv(PAL[i] + off, 0.75, 1, _c); TR[i * 3] = _c[0]; TR[i * 3 + 1] = _c[1]; TR[i * 3 + 2] = _c[2];
  }
  const rev = sm(0, 0.6, f), nodeRev = sm(0.3, 0.9, f);
  const yOf = (g) => YP - GAP * (L - 1 - g) - GAP * f;

  // wash accumulation
  WR.fill(0); WG.fill(0); WB.fill(0); WWt.fill(0);
  const SIG = 7.5, QW = -0.5 / (SIG * SIG);
  for (let g = 0; g < L; g++) {
    const y = yOf(g);
    if (y < -16 || y > H + 16) continue;
    const vv = g === L - 1 ? nodeRev : 1;
    for (const n of gens[g]) {
      const wgt = (0.35 + 0.65 * n.lum) * vv, tr = TR[n.hue * 3], tg = TR[n.hue * 3 + 1], tb = TR[n.hue * 3 + 2];
      const ci0 = max(0, floor((n.x - 15) / 4)), ci1 = min(GW - 1, floor((n.x + 15) / 4));
      const cj0 = max(0, floor((y - 15) / 4)), cj1 = min(GH - 1, floor((y + 15) / 4));
      for (let cj = cj0; cj <= cj1; cj++) {
        const dy = cj * 4 + 2 - y;
        for (let ci = ci0; ci <= ci1; ci++) {
          const dx = ci * 4 + 2 - n.x, w = exp(QW * (dx * dx + dy * dy)) * wgt, o = cj * GW + ci;
          WR[o] += tr * w; WG[o] += tg * w; WB[o] += tb * w; WWt[o] += w;
        }
      }
    }
  }
  for (let cj = 0; cj < GH; cj++) for (let ci = 0; ci < GW; ci++) {
    const o = cj * GW + ci, cx = ci * 4 + 2, cy = cj * 4 + 2;
    // a slow field of colour for the places no clan has reached
    hsv(off + 215 + 75 * sin(0.021 * t + 0.043 * cy + 0.7) + 55 * sin(0.013 * t - 0.061 * cx + 2.1) + 30 * sin(0.034 * t + 0.05 * (cx + cy)), 0.72, 1, _c);
    const lv = (0.145 + 0.025 * sin(0.047 * t + 0.09 * cy + 1.3)) * (0.86 + 0.28 * cy / H);
    const W0 = WWt[o], cov = W0 / (W0 + 0.35), inv = W0 > 1e-6 ? 1 / W0 : 0;
    const tv = (0.215 + 0.04 * sin(0.039 * t - 0.08 * cx + 0.9 * sin(0.017 * t + cy * 0.04))) * (0.86 + 0.28 * cy / H);
    CR[o] = mx(_c[0] * lv, WR[o] * inv * tv, cov);
    CG[o] = mx(_c[1] * lv, WG[o] * inv * tv, cov);
    CB[o] = mx(_c[2] * lv, WB[o] * inv * tv, cov);
  }
  for (let y = 0; y < H; y++) {
    const v = cl((y + 0.5) / 4 - 0.5, 0, GH - 1), j0 = min(GH - 2, floor(v)), fy = v - j0;
    for (let x = 0; x < W; x++) {
      const u = cl((x + 0.5) / 4 - 0.5, 0, GW - 1), i0 = min(GW - 2, floor(u)), fx = u - i0;
      const a = j0 * GW + i0, b = a + 1, c = a + GW, d = c + 1;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, o = (y * W + x) * 3;
      B[o] = CR[a] * w00 + CR[b] * w10 + CR[c] * w01 + CR[d] * w11;
      B[o + 1] = CG[a] * w00 + CG[b] * w10 + CG[c] * w01 + CG[d] * w11;
      B[o + 2] = CB[a] * w00 + CB[b] * w10 + CB[c] * w01 + CB[d] * w11;
    }
  }

  // light behind the bright lines
  for (let g = 1; g < L; g++) {
    const y1 = yOf(g), y0 = yOf(g - 1);
    if (y1 < -10 || y0 > H + 10) continue;
    const head = g === L - 1 ? rev : 1;
    for (const n of gens[g]) {
      if (!n.par || n.lum < 0.04) continue;
      const hh = n.hue * 3, a = n.lum * n.lum * 0.11;
      ribbon(B, n.par.x, y0 + n.par.dy, n.x, y1 + n.dy, 4.4, 2.0, BR[hh], BR[hh + 1], BR[hh + 2], a, true, head);
    }
  }
  // the links, dim ones and bright ones
  for (let g = 1; g < L; g++) {
    const y1 = yOf(g), y0 = yOf(g - 1);
    if (y1 < -10 || y0 > H + 10) continue;
    const head = g === L - 1 ? rev : 1;
    const dimK = 0.36 * (0.72 + 0.28 * cl((y0 + y1) / 256, 0, 1));
    for (const n of gens[g]) {
      if (!n.par) continue;
      const hh = n.hue * 3, l = n.lum;
      const r = mx(DM[hh] * dimK, BR[hh] * 0.95, l), gg = mx(DM[hh + 1] * dimK, BR[hh + 1] * 0.95, l), b = mx(DM[hh + 2] * dimK, BR[hh + 2] * 0.95, l);
      ribbon(B, n.par.x, y0 + n.par.dy, n.x, y1 + n.dy, 2.4, 0.85, r, gg, b, 1, false, head);
    }
  }
  // the individuals
  for (let g = 0; g < L; g++) {
    const y = yOf(g);
    if (y < -6 || y > H + 6) continue;
    const vv = g === L - 1 ? nodeRev : 1;
    if (vv <= 0.01) continue;
    const dimK = 0.5 * (0.72 + 0.28 * cl(y / H, 0, 1));
    for (const n of gens[g]) {
      const hh = n.hue * 3, l = n.lum;
      if (l > 0.04) glow(B, n.x, y + n.dy, 2.4, BR[hh], BR[hh + 1], BR[hh + 2], 0.11 * l * l * vv);
      const pulse = 1 + 0.06 * sin(0.9 * t + n.ph);
      const wr = 0.3 * l, r = mx(DM[hh] * dimK, mx(BR[hh], 1, wr) * pulse, l), gg = mx(DM[hh + 1] * dimK, mx(BR[hh + 1], 1, wr) * pulse, l), b = mx(DM[hh + 2] * dimK, mx(BR[hh + 2], 1, wr) * pulse, l);
      disc(B, n.x, y + n.dy, 1.2 + 0.3 * l, r, gg, b, vv);
    }
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = B[o], g = B[o + 1], b = B[o + 2];
    display.setPixel(x, y, (r < 0 ? 0 : r > 1 ? 255 : r * 255) | 0, (g < 0 ? 0 : g > 1 ? 255 : g * 255) | 0, (b < 0 ? 0 : b > 1 ? 255 : b * 255) | 0);
  }
}
