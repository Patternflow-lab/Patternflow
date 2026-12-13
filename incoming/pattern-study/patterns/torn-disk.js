// ===== Patternflow pattern =====
// Title:   Torn Disk
// Family:  framedrag
// Idea:    A disk of hot gas round a spinning black hole, fed in a plane tipped away from the hole's equator, tears into thin rings that the spinning space drags round at their own pace, the inner ones fastest, so the rings tip apart into a slow gyroscope of glowing ellipses round the black shadow, the side of each ring that comes toward you burns white and the far side is bent up over the shadow, and whenever two neighbouring rings tip too far apart their gas cancels, the inner ring falls into the hole as a flash round the shadow's edge, and fresh gas fills its place in the plane of the ring outside it.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 458; Lense-Thirring precession (Josef Lense and Hans Thirring, 1918), a tilted disk tearing round a spinning black hole (Chris Nixon, Andrew King, Daniel Price and others, 2012), Bardeen-Petterson alignment (James Bardeen and Jacobus Petterson, 1975), the shadow's flattened side after James Bardeen (1973) drawn as a circle with a cut, and the bent far side after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Round:   458
// ===============================
// @matrix 64x128
// @knobs Tilt=0..1, Spin=0..1, Misalign=0..1, Hold=0..1
//
// Knob 1: Tilt. Where you look from, from 52 degrees off the feeding plane's axis, where every ring is an ellipse about half as wide as it is tall and you see them cross, to 90 degrees, edge on, where the rings close to lines through the hole and the far side of each is bent up over the shadow.
// Knob 2: Spin. How fast the hole spins, from not at all to nearly as fast as it can: at 0 nothing drags the rings and the disk lies flat in its feeding plane, a calm set of ellipses round a round shadow; turned up the rings come in closer, tip apart faster and tear more often, and the shadow flattens on the side that comes toward you.
// Knob 3: Misalign. How far the feeding plane is tipped from the hole's equator, from 35 to 80 degrees, which is how wide each ring's tipping swings: a little and the rings rock gently out of step; a lot and they turn right over, cross each other at steep angles and tear.
// Knob 4: Hold. How stiffly the gas holds the rings together: at 0 every ring is on its own and they tear apart again and again; turned up they pull on each other, the inner ones settle into the hole's equator and the disk becomes one smooth warp that hardly tears.

const W = 64;
const H = 128;
const NPIX = W * H;
const NR = 9; // rings, inside out
const TICK = 33333; // microseconds a step
const PRE = 1800; // steps run before the first frame, a minute
const CRASH = 45; // steps a torn ring takes to fall in
const DEAD = 24; // steps its place stays empty
const FADE = 150; // steps fresh gas takes to light up
const CX8 = 32 << 8; // the hole on the panel, 256ths of an LED
const CY8 = 64 << 8;
const SC = 461; // LEDs to one gravitational radius, 1.8, as Q8
const HALF = 1 << 19; // half a turn, in 2^20ths of a turn
const TURN = 1 << 20;
const COSTEAR = 12911; // two rings tear past 38 degrees apart, its cosine in Q14
const NTAB = 273; // radius tables, eighths of a gravitational radius from 0 to 34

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

// sqrt(1 - c^2) in Q14 for c from 0 to 1 in 4096 steps
const SQ1M = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) SQ1M[i] = isqrt(16777216 - i * i) * 4;

// what the gas does at each radius, in eighths of a gravitational radius (M): r8 = 32 i
//   G2  1 - 2/r, Q14: how far light from there bends
//   IG  1/sqrt(1 - 2/r), Q14: the bent ray's reach
//   BT  the orbit's speed as a share of light's, 1/sqrt(r - 2), at most 0.7, Q14
//   GS  sqrt(1 - 3/r), at least 1/4, Q14: the slowing of the clock on the orbit
//   EM  the light it gives, as 6.5/r, 640 at 6.5 M
//   TK  its warmth, as (6.5/r)^(3/4), 200 at 6.5 M
//   WO  how far round its orbit it goes a step, in 2^24ths of a turn: two and a half seconds round at 6.5 M
//   PR  how far the spinning space turns its plane a step at full spin, in 2^20ths of a turn: once in 50 s at 6.5 M,
//       falling as r^3
const G2 = new Int32Array(NTAB);
const IG = new Int32Array(NTAB);
const BT = new Int32Array(NTAB);
const GS = new Int32Array(NTAB);
const EM = new Int32Array(NTAB);
const TK = new Int32Array(NTAB);
const WO = new Int32Array(NTAB);
const PR = new Int32Array(NTAB);
for (let i = 0; i < NTAB; i++) {
  const r8 = Math.max(i * 32, 576);
  G2[i] = Math.max(1024, 16384 - Math.floor(8388608 / r8));
  IG[i] = Math.min(65535, Math.floor(268435456 / isqrt(G2[i] * 16384)));
  BT[i] = Math.min(11469, Math.floor(262144 / isqrt(Math.max(1, r8 - 512))));
  GS[i] = Math.max(4096, isqrt(Math.max(0, 268435456 - Math.floor(206158430208 / r8))));
  const x16 = Math.floor((65536 * 1664) / r8); // 6.5/r in Q16
  const s1 = isqrt(x16 * 65536); // its square root, Q16
  const s2 = isqrt(s1 * 65536); // its fourth root, Q16
  EM[i] = Math.min(2048, Math.floor((640 * x16) / 65536));
  TK[i] = Math.min(255, Math.floor((200 * Math.floor((s1 * s2) / 65536)) / 65536));
  WO[i] = Math.floor((223696 * Math.floor((x16 * s1) / 65536)) / 65536);
  const x3 = Math.floor((Math.floor((x16 * x16) / 65536) * x16) / 65536);
  PR[i] = Math.floor((699 * x3) / 65536);
}

// how many points each ring has, by its radius at no spin: sixteen to a gravitational radius of its radius
const NP = new Int32Array(NR);
const P0 = new Int32Array(NR + 1);
{
  let r = 1664;
  for (let k = 0; k < NR; k++) {
    NP[k] = (r * 16) >> 8;
    P0[k + 1] = P0[k] + NP[k];
    r = Math.floor((r * 6) / 5);
  }
}
const NPT = P0[NR];

// one ramp of the gas's own heat by warmth 0-255: deep red through orange and gold to white and a cool blue-white
// where it is hottest and coming straight at you. Each stop is at full strength; how bright an LED is comes from its
// light alone
const RR = new Uint8Array(256);
const RG = new Uint8Array(256);
const RB = new Uint8Array(256);
{
  const st = [
    [0, 255, 30, 10],
    [70, 255, 84, 20],
    [140, 255, 156, 56],
    [200, 255, 220, 160],
    [255, 210, 224, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      RR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      RG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      RB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}

// light to the LED: from 22, the dimmest the panel shows, bending over short of white, after the faintest light,
// below FLOOR, is taken off so the sky stays black
const FLOOR = 40;
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 226) / (i + 300)) : 0;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}

function newState() {
  return {
    seed: 1,
    om: new Int32Array(NR), // where each ring's plane crosses the hole's equator, 2^20ths of a turn
    db: new Int32Array(NR), // how far each ring's tip differs from the feeding plane's, 2^20ths of a turn
    u: new Int32Array(NR), // how far round its orbit each ring has gone, 2^24ths of a turn
    cr: new Int32Array(NR), // steps since the ring tore, 0 if it has not
    fd: new Int32Array(NR), // steps since fresh gas filled the ring, up to FADE
    off: new Uint16Array(NPT), // each point's place round its ring, 2^16ths of a turn
    w: new Uint8Array(NPT), // and how bright it is
    dr: new Int8Array(NPT), // and how far in or out of the ring it sits, 4096ths of the ring's radius
    flare: 0, // the light of falling gas, kept for the shadow's edge
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// fresh gas round ring k: four to seven knots on an even ring, and every point up to a sixtieth of the radius in or out
function knots(st, k) {
  const nk = 4 + (next(st) & 3);
  const c = [0, 0, 0, 0, 0, 0, 0];
  const s = [0, 0, 0, 0, 0, 0, 0];
  for (let j = 0; j < nk; j++) {
    const v = next(st);
    c[j] = v & 65535;
    s[j] = 2500 + ((v >>> 16) & 4095);
  }
  for (let p = P0[k]; p < P0[k + 1]; p++) {
    const v = next(st);
    const o = v & 65535;
    st.off[p] = o;
    let x = 90 + ((v >>> 16) & 31);
    for (let j = 0; j < nk; j++) {
      let e = (o - c[j]) & 65535;
      if (e > 32768) e = 65536 - e;
      if (e < s[j]) x += 150 - Math.floor((e * 150) / s[j]);
    }
    st.w[p] = Math.min(255, x);
    st.dr[p] = ((v >>> 21) & 127) - 64;
  }
}

// a ring's radius now, 256ths of M: the rings stand a fifth further out each from 6.5 M to 28 M, the inner ones come
// in as the hole spins up, the innermost to 4 M, and a torn ring falls toward 2.2 M
const RN = new Int32Array(NR);
{
  let r = 1664;
  for (let k = 0; k < NR; k++) {
    RN[k] = r;
    r = Math.floor((r * 6) / 5);
  }
}
function radius(st, k) {
  const a = (st.k2 * 4088) >> 12;
  let r = RN[k] - (((384 * a) >> 12) * (NR - 1 - k)) / (NR - 1);
  r = Math.floor(r);
  const c = st.cr[k];
  if (c > 0 && c <= CRASH) r -= Math.floor(((r - 563) * c * c) / (CRASH * CRASH));
  return r;
}

const wrap = (x) => ((x + HALF) & (TURN - 1)) - HALF;

function step(st) {
  const a = (st.k2 * 4088) >> 12; // spin, Q12
  const hold = st.k4;
  const b0 = 101941 + ((131072 * st.k3) >> 12); // the feeding plane's tip, 35 to 80 degrees
  // how strongly a ring pulls on its neighbours and how fast the inner ones settle into the hole's equator
  const cp = (2185 * ((hold * hold) >> 12)) >> 12; // Q16 a step
  const om = st.om;
  const db = st.db;
  const nom = new Int32Array(NR);
  const ndb = new Int32Array(NR);
  for (let k = 0; k < NR; k++) {
    const r8 = radius(st, k);
    const ri = Math.min(NTAB - 1, r8 >> 5);
    const pr = (PR[ri] * a) >> 12;
    let o = om[k] + pr;
    let d = db[k];
    if (cp > 0) {
      const oi = k > 0 ? om[k - 1] : om[k];
      const di = k > 0 ? db[k - 1] : db[k];
      const oo = k < NR - 1 ? om[k + 1] : 0;
      const dd = k < NR - 1 ? db[k + 1] : 0;
      o += Math.floor((cp * (wrap(oi - om[k]) + wrap(oo - om[k]))) / 65536);
      d += Math.floor((cp * (di + dd - 2 * db[k])) / 65536);
      // the spinning space and the gas's stiffness together lay the ring into the hole's equator
      const al = Math.min(16384, ((pr * ((hold * hold) >> 12)) >> 12) * 6);
      d -= Math.floor(((b0 + d) * al) / 65536);
    }
    nom[k] = o & (TURN - 1);
    ndb[k] = Math.max(-b0, Math.min(HALF - b0, d));
  }
  for (let k = 0; k < NR; k++) {
    om[k] = nom[k];
    db[k] = ndb[k];
  }
  // tearing: two live neighbours whose planes are more than 38 degrees apart cancel each other's gas and the inner
  // one falls in. The outermost ring tears against the feeding plane itself
  for (let k = 0; k < NR; k++) {
    if (st.cr[k] || st.fd[k] < FADE) continue;
    if (k < NR - 1 && (st.cr[k + 1] || st.fd[k + 1] < 40)) continue;
    const bA = ((b0 + db[k]) >> 8) & 4095;
    const bB = ((b0 + (k < NR - 1 ? db[k + 1] : 0)) >> 8) & 4095;
    const dO = ((om[k] - (k < NR - 1 ? om[k + 1] : 0)) >> 8) & 4095;
    const c =
      ((SIN[(bA + 1024) & 4095] * SIN[(bB + 1024) & 4095]) >> 14) +
      ((((SIN[bA] * SIN[bB]) >> 14) * SIN[(dO + 1024) & 4095]) >> 14);
    if (c < COSTEAR) st.cr[k] = 1;
  }
  for (let k = 0; k < NR; k++) {
    const c = st.cr[k];
    if (c > 0) {
      if (c <= CRASH) st.flare += 6 * c;
      st.cr[k] = c + 1;
      if (c + 1 > CRASH + DEAD) {
        // fresh gas from outside fills the place in the outer ring's plane
        st.cr[k] = 0;
        st.fd[k] = 0;
        st.om[k] = k < NR - 1 ? om[k + 1] : 0;
        st.db[k] = k < NR - 1 ? db[k + 1] : 0;
        knots(st, k);
      }
    } else if (st.fd[k] < FADE) st.fd[k]++;
    const ri = Math.min(NTAB - 1, radius(st, k) >> 5);
    st.u[k] = (st.u[k] + WO[ri]) & 16777215;
  }
  st.flare -= st.flare >> 4;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    for (let k = 0; k < NR; k++) {
      st.u[k] = next(st) & 16777215;
      st.fd[k] = FADE;
      knots(st, k);
    }
    // a minute of turning before the first frame, so the panel opens on a disk already torn
    for (let k = 0; k < PRE; k++) step(st);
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

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  // half the last frame's light stays, a short trail behind each point along its orbit
  for (let o = 0; o < NPIX; o++) {
    L[o] >>>= 1;
    TM[o] >>>= 1;
  }
  const a = (st.k2 * 4088) >> 12;
  const b0 = 101941 + ((131072 * st.k3) >> 12);
  // you look from Tilt's angle off the feeding plane's axis, tipped away from the hole's axis, so the hole's axis is
  // g off your line of sight; the screen's up is the line where the feeding plane meets the hole's equator
  const ti = 151462 + ((110682 * st.k1) >> 12);
  const gi = ((ti + b0) >> 8) & 4095;
  const sg = SIN[gi];
  const cg = SIN[(gi + 1024) & 4095];
  // the shadow: a circle of 5.2 M pushed toward the side going away from you and cut flat on the side coming toward
  // you, both by the spin and by how far across you see the hole's axis
  const so = Math.abs(sg);
  const a2 = (a * a) >> 12;
  const a3 = (a2 * a) >> 12;
  const csh = ((((461 * a) >> 12) + ((179 * a3) >> 12)) * so) >> 14;
  const rsh = 1330 - ((((90 * a2) >> 12) * so) >> 14);
  const cut = 1330 - (((((308 * a) >> 12) + ((510 * a2) >> 12)) * so) >> 14);
  const ey = sg > 0 ? -1 : 1; // the side coming toward you, on the screen's up-down
  const cyc = -ey * csh; // the circle's centre
  const rsh2 = rsh * rsh;
  let inner = 0;
  for (let k = 0; k < NR; k++) {
    const c = st.cr[k];
    if (c > CRASH) continue;
    const r8 = radius(st, k);
    const ri = Math.min(NTAB - 1, r8 >> 5);
    const be = ((b0 + st.db[k]) >> 8) & 4095;
    const oi = (st.om[k] >> 8) & 4095;
    const sb = SIN[be];
    const cb = SIN[(be + 1024) & 4095];
    const sO = SIN[oi];
    const cO = SIN[(oi + 1024) & 4095];
    // the ring's two axes against the screen's right, up and toward you
    const b1R = -((sO * cg) >> 14);
    const b1U = cO;
    const b1O = -((sO * sg) >> 14);
    const cbc = (cb * cO) >> 14;
    const b2R = -((cbc * cg) >> 14) - ((sb * sg) >> 14);
    const b2U = -((cb * sO) >> 14);
    const b2O = -((cbc * sg) >> 14) + ((sb * cg) >> 14);
    // light from the ring: fresh gas brightens, falling gas heats up
    let lk = EM[ri];
    if (st.fd[k] < FADE) lk = Math.floor((lk * st.fd[k]) / FADE);
    if (c > 0) lk += Math.floor((lk * c * 3) / CRASH);
    if (k < 3) inner += lk;
    const g2 = G2[ri];
    const ig = IG[ri];
    const bt = BT[ri];
    const gs = GS[ri];
    const tk = TK[ri];
    const u = st.u[k] >> 8; // 2^16ths of a turn
    for (let p = P0[k]; p < P0[k + 1]; p++) {
      const ph = ((u + st.off[p]) & 65535) >> 4;
      const su = SIN[ph];
      const cu = SIN[(ph + 1024) & 4095];
      const rp = r8 + ((r8 * st.dr[p]) >> 12);
      const xu = (cu * b1R + su * b2R) >> 14;
      const yu = (cu * b1U + su * b2U) >> 14;
      const co = (cu * b1O + su * b2O) >> 14; // the cosine between where it is and you
      const cv = (cu * b2O - su * b1O) >> 14; // and between where it goes and you
      // bent light: the ray leaves at alpha from the outward line, where 1 - cos alpha = (1 - cos psi)(1 - 2/r), and
      // reaches past the hole at r sin alpha / sqrt(1 - 2/r)
      const ca = 16384 - (((16384 - co) * g2) >> 14);
      const sa = SQ1M[Math.min(4096, Math.abs(ca) >> 2)];
      const sp = SQ1M[Math.min(4096, Math.abs(co) >> 2)];
      if (sp < 256) continue;
      const b8 = (((rp * sa) >> 14) * ig) >> 14;
      const bx = Math.trunc((b8 * xu) / sp);
      const by = Math.trunc((b8 * yu) / sp);
      // swallowed by the shadow?
      const dy = by - cyc;
      if (bx * bx + dy * dy < rsh2 && by * ey < cut) continue;
      // the orbit's own clock and its rush toward or away from you
      const gq = Math.floor((gs * 16384) / (16384 - ((bt * cv) >> 14)));
      const g2q = (gq * gq) >> 14;
      const v = (((lk * st.w[p]) >> 8) * g2q) >> 14;
      if (v <= 0) continue;
      const t = Math.min(255, (tk * gq) >> 14);
      splat(CX8 + ((bx * SC) >> 8), CY8 - ((by * SC) >> 8), v, t);
    }
  }
  // the shadow's edge: light that has gone round the hole, brightest on the side coming toward you, flaring white as
  // gas falls in
  const pb = 12 + ((inner * 3) >> 7) + (st.flare >> 5);
  const pt = Math.min(255, 200 + (st.flare >> 5));
  for (let j = 0; j < 256; j++) {
    const th = j << 4;
    const px = (rsh * SIN[(th + 1024) & 4095]) >> 14;
    let py = cyc + ((rsh * SIN[th]) >> 14);
    if (py * ey > cut) py = cut * ey;
    const side = py * ey; // up to the cut toward you
    const v = Math.max(4, (pb * (512 + Math.floor((side * 192) / rsh))) >> 9);
    splat(CX8 + ((px * SC) >> 8), CY8 - ((py * SC) >> 8), v, pt);
  }
  for (let o = 0; o < NPIX; o++) {
    const l = L[o];
    if (l <= FLOOR) continue;
    const t = Math.min(255, Math.floor(TM[o] / l));
    const lum = TONE[Math.min(4095, l - FLOOR)];
    display.setPixel(o & 63, o >> 6, (RR[t] * lum) >> 8, (RG[t] * lum) >> 8, (RB[t] * lum) >> 8);
  }
}
