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
// Knob 1: Hue. Turns the palette once round the wheel, so 0 and 1 are the same colours. The 14 lineage colours are spread evenly round the wheel in OKLCH, with lightness from 0.45 (blue) to 0.78 (amber and yellow-green), chroma about 0.1 and less for green and pink, then scaled to one mean channel of 98 so no colour is dark and none is neon. The palette also turns by itself, 0.01 of a turn a second on average, swinging between almost still and nearly twice that, and each colour wanders about 0.07 of a turn from its place and back over a minute.
// Knob 2: Selection. 0.5 to 4, opening at 2. The strength s of the beneficial allele: a row that carries it counts (1 + s) times as much when parents are drawn. s is 0.3 at 0.5, 0.9 at 2 and 3.9 at 4, and a sweep takes about 38 s, 19 s and 11 s.
// Knob 3: Recombination. -1 to 1, opening at 0. The mean number of crossovers in a child, 0.3 times 2.4 to the knob: 0.125 at -1, 0.3 at 0 and 0.72 at 1. Low lets the carriers' flanks hitchhike with the band and leaves tall slabs, high frays the band and every edge faster.
// Knob 4: Immigration. -1 to 1, opening at 0.06. How often a small tile of a new colour arrives, 1 a second at -1, 1.8 at the opening and 3 at 1. A tile covers 3 to 10 rows and 1 to 3 hotspot blocks of the genome, and it is never set down on the band of a sweep that is on show.
//
// The model. 64 rows are 64 haplotypes of 64 sites, and each site holds the label of the ancestral lineage that stretch of genome descends from. Every 0.3 s the rows are replaced by a new generation. A child picks two parents among the rows within 2 of its own, each in proportion to its fitness, (1 + s) to the number of beneficial alleles it carries, and copies the first parent's labels up to a crossover and the second parent's after it. The number of crossovers is Poisson with the mean of knob 3, and a crossover falls just before one of eight hotspot sites (6, 15, 20, 29, 36, 41, 50 and 58).
// A beneficial allele is born at a random site in one row and up to three neighbours. It arises on a background of its own: the 3 to 5 hotspot blocks round the site take one new lineage colour, chosen among the clearer ones, so the sweep is one colour from the start. The marker is a paler tint, 2 sites wide, on the rows that carry the allele, and the band (those blocks) is drawn a little brighter and clearer while the sweep is on show. The band grows from a short bar to a stripe of all 64 rows, and crossovers with other parents fray its edges as it goes. Until it has 8 copies the allele is kept from dying out, since a sweep that is gone in a second is not worth drawing. When every row carries it the marker stays 6 s and fades over 5, and then new mutations eat into the band, one block of one to three rows at a time, for about a minute.
// A new sweep starts after a random wait, 18 s on average with none running and 90 s with one, two at most, and only while the chance that two rows differ at a site, averaged over the sites, is above 0.45 (0.65 when one is running), so a sweep always has something to sweep through. The first update runs 280 generations with the knobs it is given and times the first sweep to be about half done when the picture starts. Colours ease over 0.1 s, and a generation lands about three times a second.
//
// What is exact and what is drawn. Selection, drift, crossover and the spread of the allele are computed, and how much of the flanks hitchhike (about s over the crossover rate, after Maynard Smith and Haigh) comes out of the run and is not painted in. Several things are not Wright-Fisher. Mating is local, so the order of the rows is a line of neighbours and a sweep travels along it as a front; with all 64 rows mixed the lineages merge within a minute and every site goes to one colour, which draws vertical stripes. Crossovers fall only at hotspots, so no stretch is under 5 sites wide. The band's one colour is painted on at birth. An arrival is not a draw from the population: it recolours a tile and keeps the allele bit of each row it covers. Short mutations, 0.2 a generation, recolour one hotspot block of one to three rows. The slow turn and the wander of the colours exist so that no two minutes look alike.

const W = 64, H = 128, NH = 64, NS = 64, NL = 14, NSL = 2;
const GEN = 0.3, PRE = 280, PROT = 8, WIN = 2, HETMIN = 0.45;
const { floor, exp, min, max, pow, abs, random, sqrt, sin, cos, log, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const HOFF = 0.02, WOB = 0.07, GAIN = 98; // GAIN: the mean channel the palette is scaled to
const slotC = (i) => 0.1 + 0.02 * sin(i * 2.3); // chroma of lineage colour i
const BLIT = 0.12, BSAT = 0.25; // a band on show: brighter by BLIT and its chroma raised by BSAT
const MUTG = 0.2; // short mutations a generation anywhere
const MUTB = 1.5; // mutations a generation inside a band just after its sweep, falling to none over FRAY
const SWI = 18; // s, the mean wait for the next sweep once none is running (five times that with one running)
const FRAY = 60; // s, how long new mutations keep eating into a band after its sweep is over
const HDR = 0.01; // turns a second, the palette's own slow turn
const WTAU = 50; // s, how long a lineage colour remembers where its hue has wandered to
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
    sl: [], scar: [], fm: new Float32Array(NS), pal: new Float32Array(NL * 3), cur: new Float32Array(NH * NS * 3),
    wob: new Float32Array(NL), hd: 0, k: null, acc: 0, time: 0, tIdle: -1, dt: 0.033, tSweep: 4, snap: true,
  };
  for (let j = 0; j < NSL; j++) { S.sl.push({ on: false, x: 0, f: 1, st: 0, t: 0, age: 0, amt: 0, cl: 0, cr: 0 }); S.scar.push({ cl: 0, cr: 0, left: 0 }); }
  return S;
}

// ---- colours
function gauss() { return (random() + random() + random() + random() - 2) * 1.732; } // sd 1
function wander(S, d) {
  const a = d / WTAU;
  for (let i = 0; i < NL; i++) S.wob[i] += -S.wob[i] * a + WOB * sqrt(2 * a) * gauss();
}

const enc = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055);
// OKLCH to sRGB, with the chroma pulled in until the colour fits the gamut
function lch(L, C, h, o, q) {
  const a0 = cos(h), b0 = sin(h);
  for (let it = 0; it < 16; it++) {
    const a = C * a0, b = C * b0;
    let l = L + 0.3963377774 * a + 0.2158037573 * b, m = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.291485548 * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    if (it === 15 || (r >= 0 && r <= 1 && g >= 0 && g <= 1 && bl >= 0 && bl <= 1)) {
      o[q] = enc(cl(r, 0, 1)); o[q + 1] = enc(cl(g, 0, 1)); o[q + 2] = enc(cl(bl, 0, 1));
      return;
    }
    C *= 0.9;
  }
}

// OKLCH lightness 0.45 to 0.78 by hue (highest for amber and yellow-green, lowest for blue), chroma about 0.1 (less for green and pink), then all scaled to one mean channel
function palette(S, k1) {
  const P = S.pal;
  let tot = 0;
  for (let i = 0; i < NL; i++) {
    const h = (i / NL + HOFF + k1 + S.hd + S.wob[i]) * 2 * PI;
    const L = cl(0.54 + 0.1 * cos(h - 1.48) + 0.04 * max(0, cos(h - 2)) + 0.05 * max(0, cos(h - 5.9)) + 0.025 * sin(i * 1.7 + 0.5), 0.45, 0.78);
    const C = slotC(i) * (1 - 0.3 * max(0, cos(h - 2.4))) * (1 - 0.4 * max(0, cos(h - 5.76)));
    lch(L, C, h, P, i * 3);
    tot += P[i * 3] + P[i * 3 + 1] + P[i * 3 + 2];
  }
  let g = GAIN / (tot / (NL * 3));
  for (let i = 0; i < NL; i++) {
    const mx = max(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) * g, gg = mx > 250 ? g * 250 / mx : g;
    P[i * 3] *= gg; P[i * 3 + 1] *= gg; P[i * 3 + 2] *= gg;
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
function freshSlot(S, clear) {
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
    const sc = md + (any ? 0 : -c[i] * 0.001) + 0.05 * random() + (clear ? 5 * (slotC(i) - 0.1) : 0);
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
    const n = 3 + floor(random() * 6), ns = 2 + floor(random() * 3), seg = [], cu = [0].concat(hotCuts(ns - 1), [NS]);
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
const immR = (k) => 1.0 * pow(3, (cl(k, -1, 1) + 1) / 2);

function expo(m) { return -m * log(1 - random() * 0.999); }
function poisson(l) { const L = exp(-l); let p = 1, k = 0; do { k++; p *= random(); } while (p > L); return k - 1; }

// ---- one generation
function startSweep(S, j) {
  const sl = S.sl[j], s = selS(S.k[1]) * (0.8 + 0.4 * random());
  let x = 4 + floor(random() * 56);
  for (let tr = 0; tr < 6; tr++) {
    let ok = true;
    for (let q = 0; q < NSL; q++) if (q !== j && S.sl[q].on && abs(S.sl[q].x - x) < 14) ok = false;
    if (ok) break;
    x = 4 + floor(random() * 56);
  }
  sl.on = true; sl.x = x; sl.f = 1 + s; sl.st = 0; sl.t = 0; sl.age = 0; sl.amt = 0;
  // the mutation arises on a background of its own: 3 to 5 hotspot blocks round the site take one new lineage colour
  let bx = 0;
  while (BE[bx + 1] <= x) bx++;
  let b0 = max(0, bx - 1 - floor(random() * 2)), b1 = min(BE.length - 2, bx + floor(random() * 3));
  while (b1 - b0 < 2) { if (b0 > 0) b0--; else b1++; }
  sl.cl = BE[b0]; sl.cr = BE[b1 + 1];
  S.occ.fill(0);
  const col = freshSlot(S, true);
  S.occ.fill(0);
  const hr = floor(random() * NH), n0 = cl(Math.round(0.4 / s), 1, 4), bit = 1 << j;
  sl.nc = n0;
  for (let q = 0; q < n0; q++) {
    const r = hr + (q & 1 ? (q + 1) >> 1 : -(q >> 1));
    if (r < 0 || r >= NH) continue;
    S.mask[r] |= bit;
    for (let xx = sl.cl; xx < sl.cr; xx++) S.hap[r * NS + xx] = col;
  }
}

// a small tile of one fresh colour: 3 to 10 rows, 1 to 3 blocks wide, set down clear of the core of any sweep on show
function immigrate(S) {
  const n = Math.round(3 * pow(3.4, random())), nb = 1 + floor(random() * 3), nBlk = BE.length - 1;
  for (let tr = 0; tr < 10; tr++) {
    const r0 = floor(random() * (NH - n + 1)), b0 = floor(random() * (nBlk - nb + 1)), xa = BE[b0], xb = BE[b0 + nb];
    let ok = true;
    for (let j = 0; j < NSL; j++) {
      if (S.sl[j].on && xa < S.sl[j].cr && xb > S.sl[j].cl) ok = false;
      if (S.scar[j].left > FRAY * 0.6 && xa < S.scar[j].cr && xb > S.scar[j].cl) ok = false;
    }
    if (!ok) continue;
    S.occ.fill(0);
    const l = freshSlot(S, false);
    S.occ.fill(0);
    for (let r = r0; r < r0 + n; r++) for (let x = xa; x < xb; x++) S.hap[r * NS + x] = l;
    return;
  }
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
      if (sl.t > 11) {
        sl.on = false;
        for (let r = 0; r < NH; r++) mask[r] &= ~bit;
        S.scar[j].cl = sl.cl; S.scar[j].cr = sl.cr; S.scar[j].left = FRAY;
      }
    }
  }
  if (rising > 0) S.tIdle = -1;
  else if (S.tIdle < 0) S.tIdle = expo(SWI);
  if (rising === 0) S.tSweep = min(S.tSweep, S.tIdle);
  S.tSweep -= GEN;
  if (S.tSweep <= 0 && rising < 2 && S.het >= (rising ? HETMIN + 0.2 : HETMIN)) {
    for (let j = 0; j < NSL; j++) if (!S.sl[j].on) { startSweep(S, j); rising++; break; }
    S.tSweep = rising === 0 ? expo(SWI) : expo(SWI * 5);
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
  // short mutation: one hotspot block of one to three children takes a fresh colour
  if (random() < MUTG) {
    S.occ.fill(0);
    const l = freshSlot(S, false), r0 = floor(random() * NH), nr = 1 + floor(random() * 3), b = floor(random() * (BE.length - 1));
    S.occ.fill(0);
    for (let r = r0; r < min(NH, r0 + nr); r++) for (let x = BE[b]; x < BE[b + 1]; x++) chd[r * NS + x] = l;
  }
  // a band that has swept to fixation is eaten by new mutations, one block of one to three rows at a time
  for (let j = 0; j < NSL; j++) {
    const sc = S.scar[j];
    if (sc.left <= 0) continue;
    sc.left -= GEN;
    for (let n = poisson(MUTB * sc.left / FRAY); n > 0; n--) {
      const bs = [];
      for (let b = 0; b < BE.length - 1; b++) if (BE[b] >= sc.cl && BE[b + 1] <= sc.cr) bs.push(b);
      if (!bs.length) break;
      const b = bs[floor(random() * bs.length)], r0 = floor(random() * NH), nr = 1 + floor(random() * 3);
      S.occ.fill(0);
      const l = freshSlot(S, false);
      S.occ.fill(0);
      for (let r = r0; r < min(NH, r0 + nr); r++) for (let x = BE[b]; x < BE[b + 1]; x++) chd[r * NS + x] = l;
    }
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
    const T = 66 / pow(selS(S.k[1]), 0.4);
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
  const MK = 0.5, fm = S.fm;
  // while a sweep is on show its band is a little brighter and clearer than the rest
  fm.fill(0);
  for (let j = 0; j < NSL; j++) {
    const sl = S.sl[j];
    if (sl.amt < 0.01) continue;
    for (let x = sl.cl; x < sl.cr; x++) fm[x] = max(fm[x], sl.amt);
  }
  for (let r = 0; r < NH; r++) {
    const m = mask[r];
    for (let x = 0; x < NS; x++) {
      const l = hap[r * NS + x] * 3, o = (r * NS + x) * 3;
      let R = P[l], G = P[l + 1], B = P[l + 2];
      const bo = fm[x];
      if (bo > 0) {
        const gr = (R + G + B) / 3, ds = 1 + BSAT * bo, k = 1 + BLIT * bo;
        R = cl((gr + (R - gr) * ds) * k, 0, 255); G = cl((gr + (G - gr) * ds) * k, 0, 255); B = cl((gr + (B - gr) * ds) * k, 0, 255);
      }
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
