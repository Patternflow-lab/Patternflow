// ===== Patternflow pattern =====
// Title:   Periastron
// Family:  wolfrayet
// Idea:    Three massive stars fall round each other with no fixed order, and dust condenses only where the wind of the one Wolf-Rayet star slams into a companion's, so every close pass throws out a hooked arc of hot dust that coasts away in a straight line, cools from white through gold to red and keeps the shape of that one swing, while the dance trades partners, flings a star out on a long loop and pulls it back, and never lays the same tangle twice.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 456; colliding-wind dust in Wolf-Rayet binaries, the pinwheel of WR 104 (Peter Tuthill, John Monnier and William Danchi, 1999) and the triple Apep (Joseph Callingham and others, 2019), with the chaotic three-body problem of Henri Poincare (1890) worked in integers, all from memory
// Round:   456
// ===============================
// @matrix 64x128
// @knobs Hierarchy=0..1, Wind=0..4, Momentum=-1..1, Tilt=0..1
//
// Knob 1: Hierarchy. How the three stars share the weight: at 0 the third star outweighs the Wolf-Rayet star's partner, so the three fall through each other in no order, swap partners and throw hooks every way; at 1 the third is a light star and the Wolf-Rayet binary keeps its own steady pinwheel, which the small star only stirs when it swings close.
// Knob 2: Wind. How fast the dust coasts away from where it forms, from 0.75 to 4.25 LEDs a second: slow wind keeps tight, bright curls round the stars, fast wind stretches each hook into a long open arc that crosses the panel.
// Knob 3: Momentum. The ratio of the companion's wind momentum to the Wolf-Rayet star's, from 0.005 at -1 to 0.6 at 1 on a log scale: a weak companion wind wraps a narrow shock cone round the companion, 20 degrees, and each swing lays one tight arm; a strong one opens the cone to 80 degrees and pushes the meeting point back toward the Wolf-Rayet star, so each swing lays two arms far apart.
// Knob 4: Tilt. How far the stars' plane is turned from facing you: at 0 you look straight down on it and see the hooks and spirals; at 1 the plane is 82 degrees round and the spirals close into narrow upright loops.

const W = 64;
const H = 128;
const NPIX = W * H;
const NG = 5000; // dust grains, a ring
const TICK = 33333; // microseconds a step
const NS = 8; // substeps a step, so a substep is 1/240 s
const AGEMAX = 1800; // a grain is gone after a minute
const CX8 = 32 << 8; // the system's centre on the panel, 256ths of an LED
const CY8 = 64 << 8;
const EPS2 = 6 << 16; // the softening, 6 LED^2 in Q16, so a pass closer than 2.4 LEDs goes soft
const GQ1 = 763539089; // G = 40 LED^3/s^2 a unit mass, as Q24 LEDs a substep^2 against Q8 distances: 40 * 2^40 / 240^2
const KXN = 59652; // the cluster's pull back to the middle, 0.05 / s^2 across, 0.02 / s^2 up and down: k * 16 / 240^2 * 2^32
const KYN = 23861;
const M0 = 8192; // the Wolf-Rayet star, Q12: 2.0, the heaviest by far, so it is the one that stays in the dance
const M1 = 4096; // its O-star partner
const RMAX = 160 << 20; // a star past this from the middle is brought back (it never happens in practice)
const SEP0 = 12 << 8; // the separation at which a pair throws three parcels a step, each with light 240, Q8

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x *= 2;
  let lo = x / 2;
  let hi = x;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a grain's light and warmth by its squared distance from the stars' light, in 4 LED^2 bins out to 90 LEDs:
// half its light at 8 LEDs and falling as the inverse square beyond, half its warmth at 14 LEDs. The warmest dust
// stops at 215, short of the stars' blue-white
const NQ = 2048;
const BR = new Int32Array(NQ);
const TT = new Uint8Array(NQ);
for (let q = 0; q < NQ; q++) {
  BR[q] = Math.floor((256 * 12) / (12 + isqrt(4 * q)));
  TT[q] = Math.floor((215 * 400) / (400 + 4 * q));
}

// one ramp of thermal light by warmth 0-255: deep red through gold to white for the dust, on to blue-white for the
// stars. Each stop is at full strength, and how bright an LED is comes from its light alone, so the coolest dust far
// out is not dimmed twice
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const st = [
    [0, 255, 26, 6],
    [50, 255, 48, 10],
    [110, 255, 100, 22],
    [170, 255, 165, 60],
    [215, 255, 228, 170],
    [255, 190, 210, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      PR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      PG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      PB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}

// light to the LED: from 22, the dimmest the panel shows, bending over a little short of white. The faintest light,
// below FLOOR, is taken off first, so the sky between the arcs stays black and every LED lit is one the panel shows
const FLOOR = 64;
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 228) / (i + 300)) : 0;

// a star: a point far brighter than any dust round it, so its blue-white holds, with a glow by squared distance in
// sixteenths of an LED squared out to 3 LEDs
const SQ = 144;
const STAR = new Int32Array(SQ);
for (let q = 0; q < SQ; q++) STAR[q] = Math.floor((9600 * 4) / (4 + q)) - 200;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    // the stars: places in Q20 LEDs, velocities in Q24 LEDs a substep, masses in Q12
    x: [0, 0, 0],
    y: [0, 0, 0],
    vx: [0, 0, 0],
    vy: [0, 0, 0],
    m: [M0, M1, 4096],
    // the grains: where each formed (Q8 LEDs), its velocity (Q12 LEDs a step), the step it formed and its light
    gx: new Int16Array(NG),
    gy: new Int16Array(NG),
    gz: new Int16Array(NG),
    gvx: new Int16Array(NG),
    gvy: new Int16Array(NG),
    gvz: new Int16Array(NG),
    gt: new Int32Array(NG).fill(-100000),
    gw: new Uint8Array(NG),
    gi: 0,
    T: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
  st.m[2] = 4915 - ((st.k1 * 4096) >> 12); // 1.2 down to 0.2
}

// keep the centre of mass in the middle and at rest
function recentre(st) {
  const m = st.m;
  const M = m[0] + m[1] + m[2];
  const cx = Math.trunc((m[0] * st.x[0] + m[1] * st.x[1] + m[2] * st.x[2]) / M);
  const cy = Math.trunc((m[0] * st.y[0] + m[1] * st.y[1] + m[2] * st.y[2]) / M);
  const px = Math.trunc((m[0] * st.vx[0] + m[1] * st.vx[1] + m[2] * st.vx[2]) / M);
  const py = Math.trunc((m[0] * st.vy[0] + m[1] * st.vy[1] + m[2] * st.vy[2]) / M);
  for (let i = 0; i < 3; i++) {
    st.x[i] -= cx;
    st.y[i] -= cy;
    st.vx[i] -= px;
    st.vy[i] -= py;
  }
}

// the circular speed at separation d8 (Q8) round mass M (Q12), in Q24 LEDs a substep
function vcirc(M, d8) {
  return isqrt(Math.trunc((Math.trunc((GQ1 * M) / 4096) * 65536) / d8));
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  const m = st.m;
  // the binary: 8 to 11 LEDs apart, a little short of circular speed
  const d8 = (8 << 8) + rndInt(st, 768);
  const a = next(st) & 4095;
  const c = SIN[(a + 1024) & 4095];
  const s = SIN[a];
  const M01 = m[0] + m[1];
  const v = Math.trunc((vcirc(M01, d8) * (3500 + rndInt(st, 500))) / 4096);
  const r0 = Math.trunc((d8 * m[1]) / M01) * 4096; // Q20
  const r1 = Math.trunc((d8 * m[0]) / M01) * 4096;
  st.x[0] = -Math.trunc((r0 * c) / 16384);
  st.y[0] = -Math.trunc((r0 * s) / 16384);
  st.x[1] = Math.trunc((r1 * c) / 16384);
  st.y[1] = Math.trunc((r1 * s) / 16384);
  const v0 = Math.trunc((v * m[1]) / M01);
  const v1 = Math.trunc((v * m[0]) / M01);
  st.vx[0] = Math.trunc((v0 * s) / 16384);
  st.vy[0] = -Math.trunc((v0 * c) / 16384);
  st.vx[1] = -Math.trunc((v1 * s) / 16384);
  st.vy[1] = Math.trunc((v1 * c) / 16384);
  // the third: 16 to 22 LEDs out, falling in at well under circular speed
  const D8 = (16 << 8) + rndInt(st, 1536);
  const b = next(st) & 4095;
  const cb = SIN[(b + 1024) & 4095];
  const sb = SIN[b];
  const v3 = Math.trunc((vcirc(M01 + m[2], D8) * (2400 + rndInt(st, 1000))) / 4096);
  st.x[2] = Math.trunc((D8 * 4096 * cb) / 16384);
  st.y[2] = Math.trunc((D8 * 4096 * sb) / 16384);
  st.vx[2] = -Math.trunc((v3 * sb) / 16384);
  st.vy[2] = Math.trunc((v3 * cb) / 16384);
  recentre(st);
}

// one substep: every pair's softened pull and the cluster's pull to the middle, a kick and then a drift
const AX = [0, 0, 0];
const AY = [0, 0, 0];
function substep(st) {
  const m = st.m;
  for (let i = 0; i < 3; i++) {
    AX[i] = -Math.trunc((st.x[i] * KXN) / 4294967296);
    AY[i] = -Math.trunc((st.y[i] * KYN) / 4294967296);
  }
  for (let i = 0; i < 2; i++) {
    for (let j = i + 1; j < 3; j++) {
      const dx = (st.x[j] - st.x[i]) >> 12;
      const dy = (st.y[j] - st.y[i]) >> 12;
      const r2 = dx * dx + dy * dy + EPS2;
      const r3 = r2 * isqrt(r2);
      const gi = Math.trunc((GQ1 * m[i]) / 4096);
      const gj = Math.trunc((GQ1 * m[j]) / 4096);
      AX[i] += Math.trunc((gj * dx) / r3);
      AY[i] += Math.trunc((gj * dy) / r3);
      AX[j] -= Math.trunc((gi * dx) / r3);
      AY[j] -= Math.trunc((gi * dy) / r3);
    }
  }
  for (let i = 0; i < 3; i++) {
    st.vx[i] += AX[i];
    st.vy[i] += AY[i];
    st.x[i] += st.vx[i] >> 4;
    st.y[i] += st.vy[i] >> 4;
  }
}

// dust where the Wolf-Rayet star's wind meets companion p's, at a rate that falls as the cube of their separation.
// Each step the pair throws two to ten parcels of dust, more as the rate climbs, and each parcel carries dust in
// proportion to the rate, so a slow trickle is a faint unbroken arc rather than a few bright specks. A parcel leaves
// the meeting point on the cone the shock wraps round the companion at the wind's speed. A real wind is many times
// faster than the stars move, so the parcel keeps none of the pair's own motion; here, with the dance slowed to be
// seen, keeping it left dust hanging still among the stars
function dust(st, p) {
  const dx = (st.x[p] - st.x[0]) >> 12;
  const dy = (st.y[p] - st.y[0]) >> 12;
  const d2 = dx * dx + dy * dy + 1;
  // (SEP0 / d)^2 in Q12, then to the power 3/2
  let q = Math.trunc((SEP0 * SEP0 * 4096) / d2);
  if (q > 16384) q = 16384;
  const g = Math.trunc((q * isqrt(q * 4096)) / 4096);
  // a parcel's light, 240 at SEP0 and all a parcel holds from 12 LEDs in; past 31 LEDs the dust is too thin to see
  const wq = Math.min(255, (g * 240) >> 12);
  if (wq < 8) return;
  const d8 = isqrt(d2);
  const ux = Math.trunc((dx * 16384) / d8);
  const uy = Math.trunc((dy * 16384) / d8);
  // the shock cone's half-angle and the meeting point, by the momentum ratio: 20 degrees and 0.93 of the way from the
  // Wolf-Rayet star at 0.005, 50 degrees and 0.75 at 0.055, 80 degrees and 0.56 at 0.6
  const th0 = 569 + ((st.k3 * 341) >> 12);
  const f0 = 3068 - ((st.k3 * 758) >> 12);
  const sx = Math.max(-32000, Math.min(32000, (st.x[0] + Math.trunc(((st.x[p] - st.x[0]) * f0) / 4096)) >> 12));
  const sy = Math.max(-32000, Math.min(32000, (st.y[0] + Math.trunc(((st.y[p] - st.y[0]) * f0) / 4096)) >> 12));
  // the meeting point's own velocity, Q24 LEDs a substep to Q12 LEDs a step
  const vsx = Math.trunc((st.vx[0] * (4096 - f0) + st.vx[p] * f0) / 4096) >> 9;
  const vsy = Math.trunc((st.vy[0] * (4096 - f0) + st.vy[p] * f0) / 4096) >> 9;
  const vw = 102 + ((st.k2 * 120) >> 12); // 0.75 + 0.875 Wind LEDs a second, as Q12 LEDs a step
  // how fast the line through the pair turns, in sine steps a step, from their relative velocity in Q8 LEDs a step:
  // a tight pair turns the cone a long way between steps, and each parcel is turned back to where it pointed when
  // it formed
  const rvx = (st.vx[p] - st.vx[0]) >> 13;
  const rvy = (st.vy[p] - st.vy[0]) >> 13;
  const om = Math.max(-512, Math.min(512, Math.trunc(((dx * rvy - dy * rvx) * 652) / d2)));
  // two parcels a step, more as the rate climbs and more again as the cone sweeps faster, so its arcs stay unbroken
  const np = 2 + Math.min(4, g >> 12) + (Math.abs(om) >> 7);
  for (let n = 0; n < np; n++) {
    const u = next(st);
    const th = th0 - 96 + ((u & 255) >> 1) + ((u >>> 8) & 63); // within 8 degrees of the cone's half-angle
    // the dust forms near the orbits' plane, on the cone's two limbs, within 6 degrees of it
    const ps = (((u >>> 16) & 1 ? 2048 : 0) + ((u >>> 17) & 127) - 64) & 4095;
    const ct = SIN[(th + 1024) & 4095];
    const sn = SIN[th];
    const cp = SIN[(ps + 1024) & 4095];
    const sp = SIN[ps];
    const sc = (sn * cp) >> 14;
    // formed a fraction f of a step ago, where the meeting point was then, and coasting since, so a step's parcels
    // fill the meeting point's path instead of starting from one point
    const f = (u >>> 25) << 5;
    const ph = -Math.trunc((om * f) / 4096) & 4095;
    const cr = SIN[(ph + 1024) & 4095];
    const sr = SIN[ph];
    const ax = ((ct * ux) >> 14) - ((sc * uy) >> 14);
    const ay = ((ct * uy) >> 14) + ((sc * ux) >> 14);
    const dxq = ((ax * cr) >> 14) - ((ay * sr) >> 14);
    const dyq = ((ax * sr) >> 14) + ((ay * cr) >> 14);
    const dzq = (sn * sp) >> 14;
    const k = st.gi;
    st.gi = k + 1 >= NG ? 0 : k + 1;
    const gvx = (vw * dxq) >> 14;
    const gvy = (vw * dyq) >> 14;
    const gvz = (vw * dzq) >> 14;
    st.gx[k] = sx + (((gvx - vsx) * f) >> 12);
    st.gy[k] = sy + (((gvy - vsy) * f) >> 12);
    st.gz[k] = (gvz * f) >> 12;
    st.gvx[k] = gvx;
    st.gvy[k] = gvy;
    st.gvz[k] = gvz;
    st.gt[k] = st.T;
    st.gw[k] = (wq * (150 + (((next(st) >>> 24) * 105) >> 8))) >> 8;
  }
}

function step(st) {
  for (let k = 0; k < NS; k++) substep(st);
  recentre(st);
  // a star flung past RMAX is turned back
  for (let i = 0; i < 3; i++) {
    if (st.x[i] > RMAX || st.x[i] < -RMAX) st.vx[i] = -st.vx[i];
    if (st.y[i] > RMAX || st.y[i] < -RMAX) st.vy[i] = -st.vy[i];
  }
  st.T++;
  dust(st, 1);
  dust(st, 2);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    // a minute of the dance before the first frame, so the panel opens on a full tangle
    for (let k = 0; k < AGEMAX; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const L = new Uint32Array(NPIX); // light
const TM = new Uint32Array(NPIX); // light times warmth

// add light v of warmth t at (x, y) in 256ths of an LED to the four LEDs round it
function splat(x, y, v, t) {
  const u = x - 128;
  const w = y - 128;
  const ix = u >> 8;
  const iy = w >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const fx = u & 255;
  const fy = w & 255;
  const a = (v * (256 - fy)) >> 8;
  const c = (v * fy) >> 8;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      const e = (a * (256 - fx)) >> 8;
      L[o] += e;
      TM[o] += e * t;
    }
    if (ix + 1 < W) {
      const e = (a * fx) >> 8;
      L[o + 1] += e;
      TM[o + 1] += e * t;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      const e = (c * (256 - fx)) >> 8;
      L[o] += e;
      TM[o] += e * t;
    }
    if (ix + 1 < W) {
      const e = (c * fx) >> 8;
      L[o + 1] += e;
      TM[o + 1] += e * t;
    }
  }
}

function star(x, y, k) {
  const cx = x >> 8;
  const cy = y >> 8;
  for (let j = cy - 3; j <= cy + 3; j++) {
    if (j < 0 || j >= H) continue;
    const dy = ((j << 8) + 128 - y) >> 6;
    for (let i = cx - 3; i <= cx + 3; i++) {
      if (i < 0 || i >= W) continue;
      const dx = ((i << 8) + 128 - x) >> 6;
      const q = dx * dx + dy * dy;
      if (q >= SQ) continue;
      const v = (STAR[q] * k) >> 8;
      if (v <= 0) continue;
      const o = j * W + i;
      L[o] += v;
      TM[o] += v * 255;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  L.fill(0);
  TM.fill(0);
  // the view: the stars' plane turned round the upright axis by Tilt, up to 82 degrees
  const ti = (st.k4 * 933) >> 12;
  const ci = SIN[(ti + 1024) & 4095];
  const si = SIN[ti];
  // the stars' light centre, which warms the dust: the three weighted by mass
  const m = st.m;
  const M = m[0] + m[1] + m[2];
  const lx = Math.trunc((m[0] * st.x[0] + m[1] * st.x[1] + m[2] * st.x[2]) / M) >> 12;
  const ly = Math.trunc((m[0] * st.y[0] + m[1] * st.y[1] + m[2] * st.y[2]) / M) >> 12;
  const T = st.T;
  for (let k = 0; k < NG; k++) {
    const age = T - st.gt[k];
    if (age >= AGEMAX) continue;
    const y8 = st.gy[k] + ((st.gvy[k] * age) >> 4);
    const Y = CY8 + y8;
    if (Y < -256 || Y >= (H + 1) << 8) continue;
    const x8 = st.gx[k] + ((st.gvx[k] * age) >> 4);
    const z8 = st.gz[k] + ((st.gvz[k] * age) >> 4);
    // an old grain can be hundreds of LEDs out, past 32-bit products, so the turn is floored from the exact product
    const X = CX8 + Math.floor((x8 * ci - z8 * si) / 16384);
    if (X < -256 || X >= (W + 1) << 8) continue;
    // and its distance from the light is clamped where the table ends anyway, before it is squared
    const ax = Math.max(-2048, Math.min(2048, (x8 - lx) >> 4));
    const ay = Math.max(-2048, Math.min(2048, (y8 - ly) >> 4));
    const az = Math.max(-2048, Math.min(2048, z8 >> 4));
    let q = (ax * ax + ay * ay + az * az) >> 10; // 4 LED^2 bins
    if (q >= NQ) q = NQ - 1;
    splat(X, Y, (st.gw[k] * BR[q] * 5) >> 8, TT[q]);
  }
  for (let i = 0; i < 3; i++) {
    const X = CX8 + Math.floor(((st.x[i] >> 12) * ci) / 16384);
    const Y = CY8 + (st.y[i] >> 12);
    star(X, Y, i === 0 ? 256 : 200);
  }
  for (let o = 0; o < NPIX; o++) {
    const l = L[o];
    if (l <= FLOOR) continue;
    const t = Math.min(255, Math.floor(TM[o] / l));
    const lum = TONE[Math.min(4095, l - FLOOR)];
    display.setPixel(o & 63, o >> 6, (PR[t] * lum) >> 8, (PG[t] * lum) >> 8, (PB[t] * lum) >> 8);
  }
}
