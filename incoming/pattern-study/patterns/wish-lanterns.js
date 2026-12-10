// ===== Patternflow pattern =====
// Title:   Wish Lanterns
// Family:  skylantern
// Idea:    Paper sky lanterns rise out of the far bank of a river into a black night, small and dense along the horizon and big and sharp near the viewer, drifting on a wind that grows with height while their flames flicker and their reflections break up on the water, until now and then a mass release lifts a column of them together or one floats close by as a huge soft glow.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Khom loi, the paper sky lanterns of Yi Peng in Chiang Mai and of lantern-release festivals elsewhere, with a thin-lens depth of field; original, pattern round 397 (details from memory, not checked)
// Round:   399
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Focus=0..4, Wind=-1..1, Mist=0..1
//
// Knob 1: Crowd. How many lanterns are up. At -1 a few lone ones climb through an empty sky; at 0 a few dozen; at 1 the sky is full and every release is a big one.
// Knob 2: Focus. Where the lens is focused. At 0 the far lanterns are crisp points and the near ones melt into huge soft discs; at 2 the middle ones are sharp paper lanterns; at 4 the near ones are sharp and the far ones blur into a band of bokeh.
// Knob 3: Wind. Which way the wind blows and how hard. At -1 a strong wind from the right bends every stream to the left, more the higher it goes; at 0 the air is nearly still; at 1 the wind blows from the left.
// Knob 4: Mist. How much the air scatters. At 0 the air is clear, the stars are out and each lantern has a thin halo; at 1 the lights bloom into wide halos, the stars are gone and the far bank dissolves.

const W = 64;
const H = 128;
const HZ = 94; // the horizon row: sky above, river below
const NL = 160; // lantern slots
const CAMH = 18; // eye height over the water, in LEDs at scale 256
const NST = 44; // stars
const CLOSE = NL - 1; // the slot a close pass uses
const NFLT = 7; // candles floating on the water
const FLO0 = CLOSE - NFLT; // their first slot

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// coverage of an edge by the signed distance inside it in eighths of a LED, from -4 to +27
const EDGE = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  let t = (((i - 32 + 5) * 256) / 10) | 0;
  if (t < 0) t = 0;
  if (t > 256) t = 256;
  EDGE[i] = (((t * t) >> 8) * (768 - 2 * t)) >> 8;
}

// a soft round profile by squared radius in Q8, 256 at the middle and 0 at the rim
const BELL = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const p = 256 - i;
  const q = (p * p) >> 8;
  BELL[i] = (q + ((q * p) >> 8)) >> 1;
}

// the lantern's outline, its half width over the row's, by 65 steps from the top to the mouth, Q8
const WTAB = new Int32Array(65);
// how bright the paper is down the body: dim at the top, bright at the flame
const ISH = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  const v = i * 8 - 256;
  const p = (v * v) >> 8;
  const p3 = (((p * p) >> 8) * p) >> 8;
  const f = isqrt((256 - p3) * 256);
  WTAB[i] = (f * (250 - ((i * 50) >> 6))) >> 8;
  ISH[i] = 110 + ((i * i * 146) >> 12);
}
// and across: a little darker toward the sides, by |u| in Q8 over 4
const UI = new Int32Array(65);
for (let j = 0; j < 65; j++) {
  const u = j * 4;
  UI[j] = 256 - ((((u * u) >> 8) * 64) >> 8);
}

// the paper's ribs: thin dark seams a third and two thirds of the way out from the middle
const RIB = new Int32Array(65);
for (let j = 0; j < 65; j++) {
  const d1 = j > 22 ? j - 22 : 22 - j;
  const d2 = j > 44 ? j - 44 : 44 - j;
  const d = d1 < d2 ? d1 : d2;
  RIB[j] = d >= 3 ? 256 : 256 - (3 - d) * 28;
}

// the colour of fire by heat 0..255: deep red, orange, amber, yellow, nearly white
const RR = new Int32Array(256);
const RG = new Int32Array(256);
const RB = new Int32Array(256);
(function () {
  const st = [0, 70, 130, 190, 230, 255];
  const r = [170, 255, 255, 255, 255, 255];
  const g = [24, 84, 140, 190, 226, 240];
  const b = [3, 12, 30, 78, 150, 205];
  for (let s = 0; s + 1 < st.length; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      RR[st[s] + i] = r[s] + ((((r[s + 1] - r[s]) * i) / w) | 0);
      RG[st[s] + i] = g[s] + ((((g[s + 1] - g[s]) * i) / w) | 0);
      RB[st[s] + i] = b[s] + ((((b[s + 1] - b[s]) * i) / w) | 0);
    }
  }
  RR[255] = r[5];
  RG[255] = g[5];
  RB[255] = b[5];
})();
const TINT = [0, -55, 24, -26]; // how much hotter or cooler a lantern's paper runs

// the highlights roll off from 230 so that crowded lights go to white and not to a flat patch
const TONE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  TONE[i] = i <= 230 ? i : 255 - ((25 * 25) / (25 + i - 230)) | 0;
}

// the sky down to the horizon and how much haze sits at each row, and the far shore
const SKYR = new Int32Array(H);
const SKYG = new Int32Array(H);
const SKYB = new Int32Array(H);
const HAZE = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const yy = y < HZ ? y : HZ;
  SKYR[y] = (yy * 6 / HZ) | 0;
  SKYG[y] = 1 + ((yy * 7 / HZ) | 0);
  SKYB[y] = 5 + ((yy * 20 / HZ) | 0);
  const d = y < HZ ? HZ - y : 0;
  HAZE[y] = ((256 * 196) / (196 + d * d)) | 0;
}
const SHORE = new Int32Array(W);
(function () {
  for (let x = 0; x < W; x++) {
    const a = hash(x >> 3, 1, 5) % 5;
    const b = hash((x + 8) >> 3, 1, 5) % 5;
    const f = x & 7;
    const c = hash(x >> 1, 2, 5) & 1;
    SHORE[x] = ((a * (8 - f) + b * f) >> 3) + c;
  }
})();

const STX = new Int32Array(NST);
const STY = new Int32Array(NST);
const STB = new Int32Array(NST);
for (let i = 0; i < NST; i++) {
  const h = hash(i, 7, 11);
  STX[i] = h % W;
  STY[i] = (h >>> 8) % 84;
  STB[i] = 34 + ((h >>> 16) % 60);
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    crS: 512,
    foS: 512,
    wiS: 0,
    miS: 60,
    sf: 174,
    wd: 0,
    gust: 0,
    gustT: 0,
    gustD: 0,
    nextGust: 0,
    nextWave: 0,
    nextClose: 0,
    nextNear: 0,
    wvN: 0,
    wvX: 32,
    wvNext: 0,
    spawnAcc: 0,
    nextCull: 0,
    cullI: 0,
    nact: 0,
    dirty: true,
    nord: 0,
    ord: new Int32Array(NL),
    zx: new Int32Array(3),
    glow: 0,
    rp: 0,
    sx: new Int32Array(NL),
    A: new Int32Array(NL),
    sc: new Int32Array(NL),
    vh: new Int32Array(NL),
    age: new Int32Array(NL),
    br: new Int32Array(NL),
    tint: new Int32Array(NL),
    fph: new Uint32Array(NL),
    ffq: new Int32Array(NL),
    mph: new Uint32Array(NL),
    mst: new Int32Array(NL),
    mam: new Int32Array(NL),
    alive: new Int32Array(NL),
    kind: new Int32Array(NL),
    fade: new Int32Array(NL),
    dying: new Int32Array(NL),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  st.built = true;
}

function spawn(st, i, kind, xc, seeded) {
  const h = rnd();
  let s;
  if (kind === 1) s = 760 + (h & 127);
  else if (kind === 2) s = 70 + ((h >>> 3) % 150);
  else if (kind === 4) s = 150 + ((h >>> 3) % 110);
  else {
    const u = (h >>> 4) & 1023;
    s = 26 + (((((u * u) >> 10) * u) >> 10) * 250 >> 10);
  }
  let x;
  if (kind === 2) x = xc + ((h >>> 14) % 37) - 18;
  else if (kind === 1) x = 8 + ((h >>> 14) % 48);
  else if (kind === 4) x = 4 + ((h >>> 14) % 56);
  else {
    const z = (h >>> 14) % 5;
    x = (z < 3 ? (st.zx[z] >> 8) + ((h >>> 18) % 19) - 9 : ((h >>> 18) % 77) - 6) - ((st.wiS * 22) >> 10);
  }
  st.sx[i] = (x << 16) + (((h >>> 6) & 255) << 8);
  st.sc[i] = s;
  st.vh[i] = 230 + ((h >>> 20) % 60);
  st.br[i] = 190 + ((h >>> 24) % 66);
  const tt = (h >>> 9) % 20;
  st.tint[i] = tt < 11 ? 0 : tt < 14 ? 1 : tt < 19 ? 2 : 3;
  const g = rnd();
  st.fph[i] = rnd();
  st.ffq[i] = 50 + (g % 60);
  st.mph[i] = rnd();
  st.mst[i] = 200000 + ((g >>> 8) % 300000);
  st.mam[i] = 30 + ((g >>> 16) % 90);
  st.kind[i] = kind;
  st.fade[i] = 256;
  st.dying[i] = 0;
  st.alive[i] = 1;
  if (seeded) {
    const amax = (CAMH << 16) + ((((HZ + 30) * 65536) / s) | 0) * 256;
    st.A[i] = ((g >>> 4) & 1023) * (amax >> 10);
    st.age[i] = 20000;
  } else {
    st.A[i] = 0;
    st.age[i] = 0;
  }
  st.dirty = true;
}

function spawnFloater(st, i, seeded) {
  const h = rnd();
  const g = rnd();
  st.sc[i] = 60 + (h % 130);
  const x = seeded ? ((h >>> 10) % 72) - 4 : st.wd >= 0 ? -9 : 73;
  st.sx[i] = (x << 16) + (((h >>> 6) & 255) << 8);
  st.A[i] = 0;
  st.vh[i] = 0;
  st.age[i] = 20000;
  st.br[i] = 160 + ((h >>> 20) % 50);
  st.tint[i] = (h >>> 26) % 3 === 0 ? 2 : 0;
  st.fph[i] = rnd();
  st.ffq[i] = 60 + (g % 60);
  st.mph[i] = rnd();
  st.mst[i] = 100000 + ((g >>> 8) % 150000);
  st.mam[i] = 30 + ((g >>> 16) % 50);
  st.kind[i] = 3;
  st.fade[i] = 256;
  st.dying[i] = 0;
  st.alive[i] = 1;
  st.dirty = true;
}

function freeSlot(st, kind) {
  if (kind === 1) return st.alive[CLOSE] ? -1 : CLOSE;
  for (let i = 0; i < FLO0; i++) if (!st.alive[i]) return i;
  return -1;
}

function step(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const cr = st.crS;
  const tgt = 5 + (((96 * cr) >> 10) + ((((20 * cr) >> 10) * cr) >> 10));
  // the wind: the knob, two slow wanderings and now and then a gust
  const wander = ((SIN[phase(t, 512)] * 60) >> 14) + ((SIN[phase(t, 383)] * 40) >> 14);
  if (((t - st.nextGust) | 0) >= 0) {
    st.gustT = t;
    st.gustD = 5000 + (rnd() % 4000);
    const g = rnd();
    st.gust = ((g & 1) ? 1 : -1) * (150 + ((g >>> 4) % 300));
    st.nextGust = (t + 22000 + (rnd() % 30000)) >>> 0;
  }
  let gs = 0;
  const ga = (t - st.gustT) | 0;
  if (ga >= 0 && ga < st.gustD) gs = (st.gust * SIN[((ga * 512) / st.gustD) | 0]) >> 14;
  const wt = ((st.wiS * 900) >> 10) + wander + gs;
  st.wd += (((wt - st.wd) * ms) / 1500) | 0;
  st.rp = (st.rp + ((st.wd * ms) >> 3)) | 0;
  // releases: a column of lanterns lifted together
  if (((t - st.nextWave) | 0) >= 0) {
    st.wvN = 10 + ((22 * cr) >> 10) + (rnd() % 8);
    st.wvX = 10 + (rnd() % 44);
    st.wvNext = t;
    st.nextWave = (t + 60000 + (rnd() % 100000)) >>> 0;
  }
  while (st.wvN > 0 && ((t - st.wvNext) | 0) >= 0) {
    const i = freeSlot(st, 2);
    if (i < 0) {
      st.wvN = 0;
      break;
    }
    spawn(st, i, 2, st.wvX, false);
    st.wvN--;
    st.wvNext = (st.wvNext + 90 + (rnd() % 90)) >>> 0;
  }
  if (((t - st.nextClose) | 0) >= 0) {
    st.nextClose = (t + 70000 + (rnd() % 110000)) >>> 0;
    if (!st.alive[CLOSE]) spawn(st, CLOSE, 1, 0, false);
  }
  // every so often a lantern comes up near the viewer, so the foreground is never empty
  if (((t - st.nextNear) | 0) >= 0) {
    st.nextNear = (t + 8000 + (rnd() % 5000)) >>> 0;
    const i = freeSlot(st, 4);
    if (i >= 0) spawn(st, i, 4, 0, false);
  }
  // the launch zones wander a little
  for (let z = 0; z < 3; z++) st.zx[z] = (14 + z * 18) * 256 + ((SIN[phase(t, 300 + z * 97)] * 3000) >> 14);
  // the lanterns
  let n = 0;
  let glow = 0;
  const wd = st.wd;
  for (let i = 0; i < NL; i++) {
    if (!st.alive[i]) continue;
    const s = st.sc[i];
    if (st.kind[i] === 3) {
      const w = 90 + st.mam[i] + ((st.wd * 120) >> 8) + ((SIN[st.mph[i] >>> 22] * 20) >> 14);
      st.sx[i] += (((((w << 8) * ms / 1000) | 0) * s) >> 8);
      st.fph[i] = (st.fph[i] + Math.imul(st.ffq[i] * ms, 268435)) >>> 0;
      st.mph[i] = (st.mph[i] + Math.imul(ms, st.mst[i])) >>> 0;
      const fx = st.sx[i] >> 8;
      if (fx < -(26 << 8) || fx > (90 << 8)) spawnFloater(st, i, false);
      continue;
    }
    st.age[i] += ms;
    const ar = st.age[i] >= 6000 ? 256 : 60 + ((st.age[i] * 196 / 6000) | 0);
    const vrq = (((196608 * st.vh[i]) >> 8) * ar) >> 8;
    const dA = ((vrq * ms) / 1000) | 0;
    st.A[i] += dA;
    const al = st.A[i] >> 16;
    const af = al > 128 ? 128 : al < 0 ? 0 : al;
    const w = ((wd * (40 + ((af * 216) >> 7))) >> 8) + ((SIN[st.mph[i] >>> 22] * st.mam[i]) >> 14);
    const dx = ((((w << 8) * ms / 1000) | 0) * s) >> 8;
    st.sx[i] += dx;
    st.fph[i] = (st.fph[i] + Math.imul(st.ffq[i] * ms, 268435)) >>> 0;
    st.mph[i] = (st.mph[i] + Math.imul(ms, st.mst[i])) >>> 0;
    if (st.dying[i]) {
      st.fade[i] -= (ms * 256 / 1500) | 0;
      if (st.fade[i] <= 0) {
        st.alive[i] = 0;
        st.dirty = true;
        continue;
      }
    }
    const cy = (HZ << 8) + ((((CAMH << 8) - (st.A[i] >> 8)) * s) >> 8);
    const hq = ((((s * 1365) >> 8) * 307) >> 8);
    const cx = st.sx[i] >> 8;
    if (cy + hq < -(3 << 8) || cx < -(26 << 8) || cx > (90 << 8)) {
      st.alive[i] = 0;
      st.dirty = true;
      continue;
    }
    n++;
    if (cy > (40 << 8) && cy < ((HZ + 6) << 8)) glow += (s * st.br[i]) >> 11;
  }
  st.nact = n;
  st.glow += (((glow > 255 ? 255 : glow) - st.glow) * ms / 800) | 0;
  // fill toward the target, cull above it
  st.spawnAcc += ms * (4 + ((tgt - n > 0 ? tgt - n : 0) >> 1));
  while (st.spawnAcc >= 1000) {
    st.spawnAcc -= 1000;
    if (n >= tgt) {
      st.spawnAcc = 0;
      break;
    }
    const i = freeSlot(st, 0);
    if (i < 0) break;
    spawn(st, i, 0, 0, false);
    n++;
  }
  if (n > tgt + 3 && ((t - st.nextCull) | 0) >= 0) {
    st.nextCull = (t + 100) >>> 0;
    for (let k = 0; k < FLO0; k++) {
      st.cullI = st.cullI + 1 === FLO0 ? 0 : st.cullI + 1;
      const j = st.cullI;
      if (st.alive[j] && !st.dying[j] && st.kind[j] === 0) {
        st.dying[j] = 1;
        break;
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const tcr = Math.floor((k1 + 1) * 512);
  const tfo = Math.floor(k2 * 256);
  const twi = Math.floor(k3 * 1024);
  const tmi = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.crS = tcr;
    st.foS = tfo;
    st.wiS = twi;
    st.miS = tmi;
    for (let z = 0; z < 3; z++) st.zx[z] = (14 + z * 18) * 256;
    const tgt = 5 + (((96 * tcr) >> 10) + ((((20 * tcr) >> 10) * tcr) >> 10));
    for (let i = 0; i < tgt; i++) spawn(st, i, 0, 0, true);
    for (let i = FLO0; i < CLOSE; i++) spawnFloater(st, i, true);
    st.nextGust = (st.tms + 10000 + (rnd() % 15000)) >>> 0;
    st.nextWave = (st.tms + 400000) >>> 0;
    st.nextClose = (st.tms + 45000 + (rnd() % 30000)) >>> 0;
    st.nextNear = (st.tms + 2000 + (rnd() % 6000)) >>> 0;
    st.wd = (twi * 900) >> 10;
    st.glow = 40;
    for (let k = 0; k < 600; k++) step(st, 100);
    st.alive[CLOSE] = 0;
    st.dirty = true;
    st.nextWave = (st.tms + 12000 + (rnd() % 16000)) >>> 0;
    st.nextClose = (st.tms + 40000 + (rnd() % 40000)) >>> 0;
  } else {
    st.crS += (((tcr - st.crS) * ms) / 400) | 0;
    st.foS += (((tfo - st.foS) * ms) / 300) | 0;
    st.wiS += (((twi - st.wiS) * ms) / 400) | 0;
    st.miS += (((tmi - st.miS) * ms) / 400) | 0;
  }
  st.sf = 24 + ((((st.foS * st.foS) >> 10) * 336) >> 10);
  while (ms > 0) {
    const d = ms > 100 ? 100 : ms;
    step(st, d);
    ms -= d;
  }
}

// derived for each lantern, once a frame
const dCX = new Int32Array(NL);
const dCY = new Int32Array(NL);
const dYW = new Int32Array(NL);
const dWQ = new Int32Array(NL);
const dHQ = new Int32Array(NL);
const dRB = new Int32Array(NL);
const dRBV = new Int32Array(NL);
const dIRB = new Int32Array(NL);
const dIRBV = new Int32Array(NL);
const dIWQ = new Int32Array(NL);
const dIHQ = new Int32Array(NL);
const dRH = new Int32Array(NL);
const dRR = new Int32Array(NL);
const dIRR = new Int32Array(NL);
const dIRRV = new Int32Array(NL);
const dRHV = new Int32Array(NL);
const dIKH = new Int32Array(NL);
const dAB = new Int32Array(NL);
const dAH = new Int32Array(NL);
const dAS = new Int32Array(NL);
const dDW = new Int32Array(NL);
const dH0 = new Int32Array(NL);
const dYT = new Int32Array(NL);
const dYB = new Int32Array(NL);
const dAR = new Int32Array(NL);
const dRT = new Int32Array(NL);
const dRU = new Int32Array(NL);

const rr = new Int32Array(W);
const gg = new Int32Array(W);
const bb = new Int32Array(W);

function prep(st) {
  const mi = st.miS;
  const sf = st.sf;
  const bl = st.foS > 512 ? st.foS - 512 : 512 - st.foS;
  // the exposure breathes on two periods, 131 and 185 seconds
  const ex = 256 + ((SIN[phase(st.tms, 512)] * 34) >> 14) + ((SIN[phase(st.tms, 363)] * 26) >> 14);
  if (st.dirty) {
    let n = 0;
    for (let i = 0; i < NL; i++) {
      if (!st.alive[i]) continue;
      let j = n;
      while (j > 0 && st.sc[st.ord[j - 1]] > st.sc[i]) {
        st.ord[j] = st.ord[j - 1];
        j--;
      }
      st.ord[j] = i;
      n++;
    }
    st.nord = n;
    st.dirty = false;
  }
  for (let k = 0; k < st.nord; k++) {
    const i = st.ord[k];
    const s = st.sc[i];
    const cx = st.sx[i] >> 8;
    const yw = (HZ << 8) + CAMH * s;
    const cy = (HZ << 8) + ((((CAMH << 8) - (st.A[i] >> 8)) * s) >> 8);
    const wq = (s * 1365) >> 8;
    const hq = (wq * (st.kind[i] === 3 ? 100 : 307)) >> 8;
    const ds = s > sf ? s - sf : sf - s;
    let cd = (((ds > 24 ? ds - 24 : 0) * 3400) >> 8) + (mi >> 3) + 150 + (mi >> 4);
    if (cd > 1200) cd = 1200;
    const rb = wq > cd ? wq + ((cd * 107) >> 8) : cd + ((wq * 107) >> 8);
    const rbv = hq > cd ? hq + ((cd * 107) >> 8) : cd + ((hq * 107) >> 8);
    let en = (((wq >> 2) * (hq >> 2) * 1024) / ((rb >> 2) * (rbv >> 2))) | 0;
    if (en > 256) en = 256;
    // the flame's flicker, how far along it has warmed up, and how much light reaches the eye
    const fph = st.fph[i];
    const flick = 256 + ((SIN[fph >>> 22] * 20) >> 14) + ((SIN[Math.imul(fph, 3) >>> 22] * 12) >> 14);
    const age = st.age[i];
    const ra = age >= 5000 ? 256 : 70 + (((age * 186) / 5000) | 0);
    const dist = 190 + ((s * 66) >> 8);
    let amp = (((((st.br[i] * ra) >> 8) * flick) >> 8) * (dist > 256 ? 256 : dist)) >> 8;
    amp = (((amp * st.fade[i]) >> 8) * ex) >> 8;
    // the halo reaches less far beyond a disc that is already wide
    const rh = rb + 320 + ((mi * 3) >> 3) + (bl >> 2);
    const rhv = rbv + (rh - rb);
    // the reflection is a disc a little wider than the lantern's own
    const rr2 = rb + ((rh - rb) >> 1);
    const rv2 = rbv + ((rh - rb) >> 1);
    const kh = ((rh * 256) / rb) | 0;
    const kh2 = (kh * kh) >> 8;
    dCX[i] = cx;
    dCY[i] = cy;
    dYW[i] = yw;
    dWQ[i] = wq;
    dHQ[i] = hq;
    dRB[i] = rb;
    dRBV[i] = rbv;
    dIRB[i] = ((1 << 24) / rb) | 0;
    dIRBV[i] = ((1 << 24) / rbv) | 0;
    dIWQ[i] = ((1 << 24) / wq) | 0;
    dIHQ[i] = ((1 << 24) / hq) | 0;
    dRH[i] = rh;
    dRR[i] = rr2;
    dIRR[i] = ((1 << 24) / rr2) | 0;
    dIRRV[i] = ((1 << 24) / rv2) | 0;
    dRHV[i] = rhv;
    dIKH[i] = (65536 / kh2) | 0;
    dAH[i] = (((amp * en) >> 8) * (36 + (mi >> 4) + ((bl * 3) >> 2))) >> 8;
    dAS[i] = amp;
    const w2 = (wq * wq) >> 8;
    dDW[i] = ((w2 * 256) / (w2 + ((cd * cd) >> 8) + 1)) | 0;
    dAB[i] = (((amp * en) >> 8) * (256 - dDW[i])) >> 8;
    dH0[i] = 125 + TINT[st.tint[i]];
    dAR[i] = (amp * en) >> 8;
    // the rows the reflection can reach: the water mirrors the lantern's rows 0.6 to one
    const ya = yw + (((yw - (cy + rv2)) * 427) >> 8);
    const yb = yw + (((yw - (cy - rv2)) * 427) >> 8);
    dRT[i] = (ya >> 8) - 1;
    dRU[i] = (yb >> 8) + 1;
    dYT[i] = ((cy - rhv) >> 8) - 1;
    dYB[i] = ((cy + rhv) >> 8) + 1;
  }
}

function lantern(i, y, hz, mi) {
  const cx = dCX[i];
  const cy = dCY[i];
  const rh = dRH[i];
  let xl = (cx - rh) >> 8;
  let xr = (cx + rh) >> 8;
  if (xl < 0) xl = 0;
  if (xr > W - 1) xr = W - 1;
  if (xl > xr) return;
  const dyq = (y << 8) + 128 - cy;
  const irb = dIRB[i];
  const ry = (dyq * dIRBV[i]) >> 16;
  const ry2 = (ry * ry) >> 8;
  const ikh = dIKH[i];
  const ab = dAB[i];
  const ah = dAH[i];
  const h0 = dH0[i];
  const wq = dWQ[i];
  const hq = dHQ[i];
  const dw = dDW[i];
  const as = dAS[i];
  const dr0 = RR[h0 + 12];
  const dg0 = RG[h0 + 12];
  const db0 = RB[h0 + 12];
  const hr0 = RR[h0 - 10];
  const hg0 = RG[h0 - 10];
  const hb0 = RB[h0 - 10];
  // the paper body, only where the lens has it in focus
  let body = dw > 10 && dyq > -hq - 128 && dyq < hq + 128;
  let vi = 0;
  let wqr = 0;
  let iw = 0;
  let fy = 0;
  let ifx = 0;
  let ify = 0;
  let fr = 0;
  if (body) {
    let vN = (dyq * dIHQ[i]) >> 16;
    if (vN < -256) vN = -256;
    if (vN > 256) vN = 256;
    vi = (vN + 256) >> 3;
    wqr = (wq * WTAB[vi]) >> 8;
    iw = dIWQ[i];
    fy = dyq - ((hq * 200) >> 8);
    ify = ((1 << 24) / ((hq * 115) >> 8)) | 0;
    ifx = ((1 << 24) / ((wq * 140) >> 8)) | 0;
    fr = (fy * ify) >> 16;
    fr = (fr * fr) >> 8;
  }
  let cok = false;
  let cr_c = 0;
  let cg_c = 0;
  let cb_c = 0;
  for (let x = xl; x <= xr; x++) {
    const dxq = (x << 8) + 128 - cx;
    const rx = (dxq * irb) >> 16;
    const ru2 = ((rx * rx) >> 8) + ry2;
    let ar = 0;
    let ag = 0;
    let ab2 = 0;
    // the soft disc and its halo
    if (ru2 < 256) {
      const v = (BELL[ru2] * ab) >> 8;
      ar += (dr0 * v) >> 8;
      ag += (dg0 * v) >> 8;
      ab2 += (db0 * v) >> 8;
      cok = false;
    }
    if (ru2 < 256 || ((x & 1) === 0) || !cok) {
      // the halo is worked out for every LED inside the disc and for every other one outside it
      const ruh = (ru2 * ikh) >> 8;
      let hr = 0;
      let hg = 0;
      let hb = 0;
      if (ruh < 256) {
        const v = (BELL[ruh] * ah) >> 8;
        hr = (hr0 * v) >> 8;
        hg = (hg0 * v) >> 8;
        hb = (hb0 * v) >> 8;
      }
      ar += hr;
      ag += hg;
      ab2 += hb;
      if (ru2 >= 256) {
        cr_c = hr;
        cg_c = hg;
        cb_c = hb;
        cok = (x & 1) === 0;
      }
    } else {
      ar += cr_c;
      ag += cg_c;
      ab2 += cb_c;
      cok = false;
    }
    if (body) {
      const adx = dxq < 0 ? -dxq : dxq;
      const sd = wqr - adx;
      if (sd > -64) {
        let ei = (sd >> 5) + 32;
        if (ei < 0) ei = 0;
        if (ei > 63) ei = 63;
        let cov = EDGE[ei];
        cov = (cov * dw) >> 8;
        if (cov > 0) {
          let ui = ((adx * iw) >> 16) >> 2;
          if (ui > 64) ui = 64;
          const sh = (((ISH[vi] * UI[ui]) >> 8) * RIB[ui]) >> 8;
          const iv = (sh * as) >> 8;
          // the flame at the mouth
          const fx = (dxq * ifx) >> 16;
          let fu = ((fx * fx) >> 8) + fr;
          let fl = 0;
          if (fu < 256) fl = BELL[fu];
          const hs = h0 + ((sh * 40) >> 8) + ((fl * 90) >> 8);
          const hh = hs > 255 ? 255 : hs;
          const vv = ((iv + ((fl * as) >> 9)) * cov) >> 8;
          const oc = (cov * 200) >> 8;
          ar = ((rr[x] * (256 - oc)) >> 8) + ar + ((RR[hh] * vv) >> 8);
          ag = ((gg[x] * (256 - oc)) >> 8) + ag + ((RG[hh] * vv) >> 8);
          ab2 = ((bb[x] * (256 - oc)) >> 8) + ab2 + ((RB[hh] * vv) >> 8);
          rr[x] = ar;
          gg[x] = ag;
          bb[x] = ab2;
          continue;
        }
      }
    }
    if ((ar | ag | ab2) !== 0) {
      rr[x] += ar;
      gg[x] += ag;
      bb[x] += ab2;
    }
  }
}


// the lantern's reflection on row y of the water
function reflect(i, y, pw, aw) {
  const yw = dYW[i];
  const d = (y << 8) + 128 - yw;
  if (d <= 0) return;
  const yp = yw - ((d * 154) >> 8);
  const dyq = yp - dCY[i];
  const cx = dCX[i];
  const rh = dRR[i];
  let xl = (cx - rh) >> 8;
  let xr = (cx + rh) >> 8;
  if (xl < 0) xl = 0;
  if (xr > W - 1) xr = W - 1;
  if (xl > xr) return;
  const irb = dIRR[i];
  const ry = (dyq * dIRRV[i]) >> 16;
  const ry2 = (ry * ry) >> 8;
  if (ry2 >= 256) return;
  const dr = y - HZ;
  const off = (SIN[(y * 47 + pw) & 1023] * (((50 + dr * 5) * (256 + (aw >> 1))) >> 8)) >> 14;
  const shim = 200 + (SIN[(y * 71 + (pw >> 1) + i * 13) & 1023] >> 8);
  const fall = 150 - dr * 3 > 30 ? 150 - dr * 3 : 30;
  const amp = (((((dAR[i] * fall) >> 8) * shim) >> 8) * (256 - ((aw * 110) >> 10))) >> 8;
  const h0 = dH0[i] + 5;
  const cr = RR[h0];
  const cg = RG[h0];
  const cb = RB[h0];
  for (let x = xl; x <= xr; x++) {
    const dxq = (x << 8) + 128 - cx - off;
    const rx = (dxq * irb) >> 16;
    const ru2 = ((rx * rx) >> 8) + ry2;
    if (ru2 < 256) {
      const v = (BELL[ru2] * amp) >> 8;
      rr[x] += (cr * v) >> 8;
      gg[x] += (cg * v) >> 8;
      bb[x] += (cb * v) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  prep(st);
  const t = st.tms;
  // the air drifts on four slow periods that never meet: 150, 210, 233 and 175 seconds
  let mi = (st.miS >> 2) + ((SIN[phase(t, 319)] * 16) >> 14);
  if (mi < 0) mi = 0;
  if (mi > 256) mi = 256;
  const glow = st.glow;
  const hz = (((26 + (glow >> 1) + (mi >> 1)) * (256 + ((SIN[phase(t, 447)] * 80) >> 14) + ((SIN[phase(t, 288)] * 70) >> 14))) >> 8);
  const pw = (t >>> 6) & 1023;
  const aw = st.wiS < 0 ? -st.wiS : st.wiS;
  const ca = ((aw * 180) >> 10) + 14 + ((SIN[phase(t, 383)] * 14) >> 14);
  const rp = st.rp >> 8;
  const mdr = (SIN[phase(t, 245)] * 30) >> 14;
  for (let y = 0; y < H; y++) {
    // the background: sky, haze, and the water mirroring the sky
    let yy = y;
    let mir = 256;
    if (y >= HZ) {
      const d = y - HZ;
      yy = HZ - 1 - d;
      if (yy < 0) yy = 0;
      mir = 190 - ((aw * 150) >> 10) - d * 6 + mdr;
      if (mir < 40) mir = 40;
    }
    const hzA = (HAZE[yy] * hz) >> 8;
    let br0 = ((SKYR[yy] + ((hzA * 220) >> 8) + ((mi * 14) >> 8)) * mir) >> 8;
    let bg0 = ((SKYG[yy] + ((hzA * 105) >> 8) + ((mi * 16) >> 8)) * mir) >> 8;
    let bb0 = ((SKYB[yy] + ((hzA * 38) >> 8) + ((mi * 24) >> 8)) * mir) >> 8;
    if (y >= HZ) {
      bb0 += 3;
      bg0 += 1;
    }
    if (y >= HZ && ca > 0) {
      // ripples crowd together toward the horizon and open out toward the viewer
      const py = (12288 / (y - HZ + 6)) | 0;
      for (let x = 0; x < W; x++) {
        const m = 256 + ((SIN[(x * 30 + py + rp) & 1023] * ca) >> 14);
        rr[x] = (br0 * m) >> 8;
        gg[x] = (bg0 * m) >> 8;
        bb[x] = (bb0 * m) >> 8;
      }
    } else {
      for (let x = 0; x < W; x++) {
        rr[x] = br0;
        gg[x] = bg0;
        bb[x] = bb0;
      }
    }
    if (y < HZ) {
      for (let i = 0; i < NST; i++) {
        if (STY[i] !== y) continue;
        const tw = 190 + ((SIN[phase(t, 600 + i * 37)] * 66) >> 14);
        const v = (((STB[i] * tw) >> 8) * (256 - mi)) >> 8;
        const x = STX[i];
        rr[x] += (v * 150) >> 8;
        gg[x] += (v * 170) >> 8;
        bb[x] += v;
      }
    }
    for (let k = 0; k < st.nord; k++) {
      const i = st.ord[k];
      if (y >= dYT[i] && y <= dYB[i]) lantern(i, y, hz, mi);
      if (y >= HZ && y >= dRT[i] && y <= dRU[i]) reflect(i, y, pw + rp, aw);
    }
    if (y >= HZ - 6 && y < HZ) {
      // the far shore stands against the haze
      for (let x = 0; x < W; x++) {
        if (y >= HZ - SHORE[x]) {
          const keep = 36 + (mi >> 1);
          rr[x] = (rr[x] * keep) >> 8;
          gg[x] = (gg[x] * keep) >> 8;
          bb[x] = (bb[x] * keep) >> 8;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const r = rr[x] > 1023 ? 1023 : rr[x] < 0 ? 0 : rr[x];
      const g = gg[x] > 1023 ? 1023 : gg[x] < 0 ? 0 : gg[x];
      const b = bb[x] > 1023 ? 1023 : bb[x] < 0 ? 0 : bb[x];
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
