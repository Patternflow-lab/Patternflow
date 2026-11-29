// ===== Patternflow pattern =====
// Title:   Hitchhiking
// Family:  selectivesweep
// Idea:    A beneficial mutation sweeps through 64 haplotypes drawn as 64 rows of 64 genome sites in ancestry colours, and drags the stretch of genome around it to one colour until recombination slowly frees its edges again.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: genetic hitchhiking (John Maynard Smith and John Haigh, 1974), selective sweeps (the name and the width of about s over r are from memory), Wright-Fisher population (Sewall Wright 1931, R. A. Fisher 1930), original drawing, pattern round 283
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Selection=0.5..4, Recombination=-1..1, Immigration=-1..1
//
// Knob 1: Hue. Turns the palette once round the wheel, so 0 and 1 are the same colours. The 16 lineage colours sit round the wheel and differ in brightness (mean channel 58 to 118), so none is dark. The palette also turns by itself, 0.008 of a turn a second on average, swinging between almost still and nearly twice that as the minutes go, and each colour wanders about 0.12 of a turn from its place and back over a minute or so.
// Knob 2: Selection. 0.5 to 4, opening at 2. The strength s of the beneficial allele: a row that carries it counts (1 + s) times as much when parents are drawn. s is 0.3 at 0.5, 0.9 at 2 and 3.9 at 4, and a sweep takes about 25 s, 13 s and 7 s.
// Knob 3: Recombination. -1 to 1, opening at 0. The mean number of crossovers in a child, 0.3 times 2.4 to the knob: 0.125 at -1, 0.3 at 0 and 0.72 at 1. Low keeps a swept stretch whole over most of the width, high lets crossovers free its edges while the sweep is still going.
// Knob 4: Immigration. -1 to 1, opening at 0.06. How often a new haplotype arrives, 0.16 a second at -1, 0.36 at the opening and 0.72 at 1. An arrival replaces 10 to 30 neighbouring rows with copies of one haplotype made of two to four stretches in colours that are free (the rarest, when none is), so it comes in as a block.
//
// The model. 64 rows are 64 haplotypes of 64 sites, and each site holds the label of the ancestral lineage that stretch of genome descends from. Every 0.3 s the rows are replaced by a new generation. A child picks two parents among the rows within 3 of its own, each in proportion to its fitness, (1 + s) to the number of beneficial alleles it carries, and copies the first parent's labels up to a crossover and the second parent's after it. The number of crossovers is Poisson with the mean of knob 3, and a crossover falls just before one of eight hotspot sites (6, 15, 20, 29, 36, 41, 50 and 58).
// A beneficial allele is born at a random site from 3 to 60, in one row and up to three neighbours that share its ancestry there. The marker is a paler tint, 2 sites wide, on the rows that carry it, so the sweep shows as a line that grows from one row to all 64. Until it has 8 copies the allele is kept from dying out, since a sweep that is gone in a second is not worth drawing. When every row carries it the marker stays 6 s and fades over 5. A new sweep starts after a random wait, 10 s on average with none running and 50 s with one, two at most, and only while the chance that two rows differ at a site, averaged over the sites, is above 0.45 (0.65 when one is running), so a sweep always has something to sweep through.
// The first update runs 280 generations with the knobs it is given and times the first sweep to be about half done when the picture starts. Colours ease over 0.1 s, and a generation lands about three times a second.
//
// What is exact and what is drawn. Selection, drift, crossover and the spread of the allele are computed, and how wide a stretch the sweep drags along (about s over the crossover rate, after Maynard Smith and Haigh) comes out of the run and is not painted in. Four things are not Wright-Fisher. Mating is local, so the order of the rows is a line of neighbours and a sweep travels along it as a front; with all 64 rows mixed the lineages merge within a minute and every site goes to one colour, which draws vertical stripes. Crossovers fall only at hotspots, so no stretch is under 5 sites wide. An arrival is not a draw from the population: it keeps the allele bit of each row it replaces, so a carrier stays a carrier but wears new ancestry. And a short mutation, 0.03 a generation, recolours one hotspot stretch of one child. The slow turn and the wander of the colours exist so that no two minutes look alike.

const W = 64, H = 128, NH = 64, NS = 64, NL = 16, NSL = 2;
const GEN = 0.3, PRE = 280, PROT = 8, WIN = 3, HETMIN = 0.45;
const { floor, exp, min, max, pow, abs, random, sqrt, sin, log } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const TM = [96, 62, 112, 74, 104, 58, 88, 118, 68, 100, 80, 110, 64, 92, 116, 72];
const SAT = [0.9, 0.82, 0.95, 0.86, 0.78, 0.92, 0.84, 0.9, 0.8, 0.94, 0.86, 0.76, 0.92, 0.88, 0.82, 0.9];
const HOFF = 0.58, WOB = 0.12;
const HDR = 0.008; // turns a second, the palette's own slow turn
const WTAU = 45; // s, how long a lineage colour remembers where its hue has wandered to
const HS = [6, 15, 20, 29, 36, 41, 50, 58]; // the hotspots: a crossover falls just before one of these sites
const BE = [0, 6, 15, 20, 29, 36, 41, 50, 58, 64];
function hotCuts(n) { // n distinct hotspots, ascending
  const a = HS.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = floor(random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, n).sort((u, v) => u - v);
}

function makeState() {
  const S = {
    hap: new Uint8Array(NH * NS), chd: new Uint8Array(NH * NS),
    mask: new Uint8Array(NH), cm: new Uint8Array(NH), w: new Float64Array(NH),
    cnt: new Int32Array(NL), cc: new Int32Array(NL), het: 1, occ: new Uint8Array(NL),
    sl: [], pal: new Float32Array(NL * 3), cur: new Float32Array(NH * NS * 3),
    wob: new Float32Array(NL), hd: 0, k: null, acc: 0, time: 0, tIdle: -1, dt: 0.033, tSweep: 4, snap: true,
  };
  for (let j = 0; j < NSL; j++) S.sl.push({ on: false, x: 0, f: 1, st: 0, t: 0, age: 0, amt: 0 });
  return S;
}

// ---- colours
function gauss() { return (random() + random() + random() + random() - 2) * 1.732; } // sd 1
function wander(S, d) {
  const a = d / WTAU;
  for (let i = 0; i < NL; i++) S.wob[i] += -S.wob[i] * a + WOB * sqrt(2 * a) * gauss();
}

function palette(S, k1) {
  const P = S.pal;
  for (let i = 0; i < NL; i++) {
    const h6 = frac(i / NL + HOFF + k1 + S.hd + S.wob[i]) * 6, q = floor(h6), f = h6 - q, sa = SAT[i];
    const p = 1 - sa, qq = 1 - sa * f, t = 1 - sa * (1 - f);
    let r, g, b;
    if (q === 0) { r = 1; g = t; b = p; } else if (q === 1) { r = qq; g = 1; b = p; } else if (q === 2) { r = p; g = 1; b = t; }
    else if (q === 3) { r = p; g = qq; b = 1; } else if (q === 4) { r = t; g = p; b = 1; } else { r = 1; g = p; b = qq; }
    const m = (r + g + b) / 3, lu = 0.3 * r + 0.59 * g + 0.11 * b;
    let kk = TM[i] / (0.7 * m + 0.3 * lu * 1.3);
    const mx = max(r, g, b) * kk;
    if (mx > 250) kk *= 250 / mx;
    P[i * 3] = r * kk; P[i * 3 + 1] = g * kk; P[i * 3 + 2] = b * kk;
  }
}

function count(S) {
  const c = S.cnt, h = S.hap, cc = S.cc;
  c.fill(0);
  for (let i = 0; i < NH * NS; i++) c[h[i]]++;
  // the mean over sites of the chance that two rows differ there
  let het = 0;
  for (let x = 0; x < NS; x++) {
    cc.fill(0);
    for (let r = 0; r < NH; r++) cc[h[r * NS + x]]++;
    let q = 0;
    for (let l = 0; l < NL; l++) q += cc[l] * cc[l];
    het += 1 - q / (NH * NH);
  }
  S.het = het / NS;
}

// a colour slot for a new lineage: unused if there is one, the farthest round the wheel from the colours alive
function freshSlot(S) {
  const c = S.cnt, o = S.occ;
  let any = false;
  for (let i = 0; i < NL; i++) if (c[i] === 0 && !o[i]) any = true;
  let best = -1, bs = -1;
  for (let i = 0; i < NL; i++) {
    if (o[i] || (any && c[i] !== 0)) continue;
    let md = 0.5;
    for (let j = 0; j < NL; j++) {
      if (j === i || !(o[j] || c[j] >= 24)) continue;
      let d = frac(abs((i - j) / NL + S.wob[i] - S.wob[j])); if (d > 0.5) d = 1 - d;
      if (d < md) md = d;
    }
    const sc = md + (any ? 0 : -c[i] * 0.001) + 0.05 * random();
    if (sc > bs) { bs = sc; best = i; }
  }
  if (best < 0) best = floor(random() * NL);
  o[best] = 1;
  return best;
}

function init(S) {
  S.occ.fill(0); S.cnt.fill(0);
  const fs = [];
  for (let f = 0; f < 11; f++) fs.push(freshSlot(S));
  let r = 0;
  while (r < NH) {
    const n = 6 + floor(random() * 9), ns = 2 + floor(random() * 3), seg = [], cu = [0].concat(hotCuts(ns - 1), [NS]);
    for (let sgm = 0; sgm < ns; sgm++) seg.push([cu[sgm], cu[sgm + 1], fs[floor(random() * fs.length)]]);
    for (let q = 0; q < n && r < NH; q++, r++) for (const g of seg) for (let xx = g[0]; xx < g[1]; xx++) S.hap[r * NS + xx] = g[2];
  }
  S.mask.fill(0);
  S.occ.fill(0);
  count(S);
}

// ---- the knobs
const selS = (k) => 0.3 * pow(13, (cl(k, 0.5, 4) - 0.5) / 3.5);
const recC = (k) => 0.3 * pow(2.4, cl(k, -1, 1));
const immR = (k) => 0.16 * pow(4.5, (cl(k, -1, 1) + 1) / 2);

function expo(m) { return -m * log(1 - random() * 0.999); }
function poisson(l) { const L = exp(-l); let p = 1, k = 0; do { k++; p *= random(); } while (p > L); return k - 1; }

// ---- one generation
function startSweep(S, j) {
  const sl = S.sl[j], s = selS(S.k[1]) * (0.8 + 0.4 * random());
  let x = 3 + floor(random() * 58);
  for (let tr = 0; tr < 6; tr++) {
    let ok = true;
    for (let q = 0; q < NSL; q++) if (q !== j && S.sl[q].on && abs(S.sl[q].x - x) < 14) ok = false;
    if (ok) break;
    x = 3 + floor(random() * 58);
  }
  sl.on = true; sl.x = x; sl.f = 1 + s; sl.st = 0; sl.t = 0; sl.age = 0; sl.amt = 0;
  const hr = floor(random() * NH), n0 = cl(Math.round(0.4 / s), 1, 4), w = 3 + floor(random() * 6), bit = 1 << j;
  sl.nc = n0; S.mask[hr] |= bit;
  for (let q = 1; q < n0; q++) {
    const r = hr + (q & 1 ? (q + 1) >> 1 : -(q >> 1));
    if (r < 0 || r >= NH) continue;
    S.mask[r] |= bit;
    for (let xx = max(0, x - w); xx <= min(NS - 1, x + w); xx++) S.hap[r * NS + xx] = S.hap[hr * NS + xx];
  }
}

function immigrate(S) {
  const n = Math.round(10 * pow(3, random()));
  const r0 = floor(random() * (NH - n + 1));
  const nseg = 2 + floor(random() * 3);
  S.occ.fill(0);
  const cuts = [0].concat(hotCuts(nseg - 1), [NS]);
  for (let q = 0; q < nseg; q++) {
    const l = freshSlot(S);
    for (let r = r0; r < r0 + n; r++) for (let x = cuts[q]; x < cuts[q + 1]; x++) S.hap[r * NS + x] = l;
  }
  S.occ.fill(0);
}

function step(S) {
  const k = S.k, hap = S.hap, mask = S.mask, w = S.w;
  count(S);
  // sweeps: bookkeeping
  let rising = 0;
  for (let j = 0; j < NSL; j++) {
    const sl = S.sl[j];
    if (!sl.on) continue;
    const bit = 1 << j;
    let nc = 0;
    for (let r = 0; r < NH; r++) if (mask[r] & bit) nc++;
    sl.nc = nc;
    sl.age += GEN;
    if (sl.st === 0) {
      if (nc === NH) { sl.st = 1; sl.t = 0; } else if (nc === 0 || sl.age > 500) { sl.on = false; for (let r = 0; r < NH; r++) mask[r] &= ~bit; } else rising++;
    }
    if (sl.st === 1) {
      sl.t += GEN;
      if (sl.t > 11) { sl.on = false; for (let r = 0; r < NH; r++) mask[r] &= ~bit; }
    }
  }
  if (rising > 0) S.tIdle = -1;
  else if (S.tIdle < 0) S.tIdle = expo(12);
  if (rising === 0) S.tSweep = min(S.tSweep, S.tIdle);
  S.tSweep -= GEN;
  if (S.tSweep <= 0 && rising < 2 && S.het >= (rising ? HETMIN + 0.2 : HETMIN)) {
    for (let j = 0; j < NSL; j++) if (!S.sl[j].on) { startSweep(S, j); rising++; break; }
    S.tSweep = rising === 0 ? expo(10) : expo(50);
  }
  // fitness
  let tot = 0;
  for (let i = 0; i < NH; i++) {
    let f = 1;
    const m = mask[i];
    if (m) for (let j = 0; j < NSL; j++) if (m & (1 << j)) f *= S.sl[j].f;
    w[i] = f; tot += f;
  }
  const c = recC(k[2]), chd = S.chd, cm = S.cm;
  // a young beneficial mutant is kept from dying out before it has PROT copies: one carrier copies itself
  let keep = -1, keepBit = 0;
  for (let j = 0; j < NSL; j++) {
    const sl = S.sl[j];
    if (!sl.on || sl.st !== 0 || sl.nc >= PROT) continue;
    const bit = 1 << j, car = [];
    for (let r = 0; r < NH; r++) if (mask[r] & bit) car.push(r);
    if (car.length) { keep = car[floor(random() * car.length)]; keepBit = bit; }
  }
  const bp = [];
  for (let r = 0; r < NH; r++) {
    // both parents come from the rows within WIN of this one, in proportion to fitness
    const lo = max(0, r - WIN), hi = min(NH - 1, r + WIN);
    let ws = 0;
    for (let q = lo; q <= hi; q++) ws += w[q];
    let a = hi, b = hi, u = random() * ws, v = random() * ws;
    for (let q = lo; q <= hi; q++) { u -= w[q]; if (u <= 0) { a = q; break; } }
    for (let q = lo; q <= hi; q++) { v -= w[q]; if (v <= 0) { b = q; break; } }
    if (r === keep && keepBit) { a = r; b = r; }
    bp.length = 0;
    if (a !== b && c > 0) {
      const nb = poisson(c);
      for (let q = 0; q < nb; q++) bp.push(HS[floor(random() * HS.length)]);
      bp.sort((x, y) => x - y);
    }
    let cur = a, bi = 0;
    for (let x = 0; x < NS; x++) {
      while (bi < bp.length && bp[bi] === x) { cur = cur === a ? b : a; bi++; }
      chd[r * NS + x] = hap[cur * NS + x];
    }
    let m = 0;
    for (let j = 0; j < NSL; j++) {
      const sl = S.sl[j];
      if (!sl.on) continue;
      let nbp = 0;
      for (let q = 0; q < bp.length; q++) if (bp[q] <= sl.x) nbp++;
      if (mask[nbp & 1 ? b : a] & (1 << j)) m |= 1 << j;
    }
    cm[r] = m;
  }
  // short mutation: a fresh colour on a stretch of one child
  if (random() < 0.03) {
    S.occ.fill(0);
    const l = freshSlot(S), r = floor(random() * NH), b = floor(random() * (BE.length - 1));
    for (let x = BE[b]; x < BE[b + 1]; x++) chd[r * NS + x] = l;
    S.occ.fill(0);
  }
  S.hap = chd; S.chd = hap; S.mask = cm; S.cm = mask;
  if (random() < immR(k[3]) * GEN) immigrate(S);
}

export function update(dt, input, params) {
  if (!params.s) params.s = makeState();
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    init(S);
    for (let i = 0; i < NL; i++) S.wob[i] = WOB * gauss();
    const T = 45 / pow(selS(S.k[1]), 0.4);
    S.tSweep = max(10, PRE - Math.round(0.5 * T)) * GEN;
    S.tIdle = 1e9;
    for (let g = 0; g < PRE; g++) step(S);
    S.snap = true;
    return;
  }
  const al = 1 - exp(-d / 0.25);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.dt = d;
  S.time += d;
  S.hd += HDR * (1 + 0.6 * sin(S.time * 0.07 + 1.3) + 0.3 * sin(S.time * 0.031)) * d;
  wander(S, d);
  S.acc += d;
  let n = 0;
  while (S.acc >= GEN && n < 4) { S.acc -= GEN; step(S); n++; }
  if (S.acc > GEN) S.acc = GEN;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  palette(S, S.k[0]);
  const P = S.pal, hap = S.hap, mask = S.mask, C = S.cur;
  const ea = S.snap ? 1 : 1 - exp(-S.dt / 0.1);
  S.snap = false;
  for (let j = 0; j < NSL; j++) {
    const sl = S.sl[j];
    const want = sl.on && !(sl.st === 1 && sl.t > 6) ? 1 : sl.on ? max(0, 1 - (sl.t - 6) / 5) : 0;
    sl.amt += (want - sl.amt) * (1 - exp(-S.dt / 0.3));
  }
  const MK = 0.5;
  for (let r = 0; r < NH; r++) {
    const m = mask[r];
    for (let x = 0; x < NS; x++) {
      const l = hap[r * NS + x] * 3, o = (r * NS + x) * 3;
      let R = P[l], G = P[l + 1], B = P[l + 2];
      if (m) {
        for (let j = 0; j < NSL; j++) {
          const sl = S.sl[j];
          if (!(m & (1 << j)) || sl.amt < 0.01) continue;
          const x0 = min(sl.x, NS - 2);
          if (x === x0 || x === x0 + 1) { const a = MK * sl.amt; R += (255 - R) * a; G += (255 - G) * a; B += (255 - B) * a; }
        }
      }
      C[o] += (R - C[o]) * ea; C[o + 1] += (G - C[o + 1]) * ea; C[o + 2] += (B - C[o + 2]) * ea;
    }
  }
  for (let y = 0; y < H; y++) {
    const r = y >> 1;
    for (let x = 0; x < W; x++) {
      const o = (r * NS + x) * 3;
      display.setPixel(x, y, C[o] | 0, C[o + 1] | 0, C[o + 2] | 0);
    }
  }
}
