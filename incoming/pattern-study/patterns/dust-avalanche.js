// ===== Patternflow pattern =====
// Title:   Dust Avalanche
// Family:  blowout
// Idea:    A young star's ring of rubble tipped a little toward us behind a coronagraph's black mask, a slender eye of starlight scattered by dust: now and then two bodies in the ring shatter, the star's light pushes the finest of the dust outward, every grain that crosses the ring on its way out breaks more loose, and the avalanche peels off the ring as a spiral stream that brightens, turns bluer and runs off the panel.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 463; the debris disk of Beta Pictoris that Bradford Smith and Richard Terrile imaged behind a coronagraph (1984), the dust avalanches Grigorieva, Artymowicz and Thebault modelled in it (2007), and the needles an eccentric parent ring throws, after Eve Lee and Eugene Chiang (2016), from memory
// Round:   463
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Blowout=0..4, Eccentricity=-1..1, Stir=-1..1
//
// Knob 1: Tilt. How far the ring is turned toward us: at -1 exactly edge on, a needle through the mask; at 0 twenty degrees, a slender eye round a dark hollow whose near side shines brighter, the way dust throws light forward; at 1 seventy-five degrees, an open ring with the avalanches curling off it in spirals.
// Knob 2: Blowout. How hard the star's light pushes the finest dust against its pull: at 0 not at all, every grain stays on the ring and nothing avalanches; at 2 as hard as gravity pulls, the finest grains leave and each that crosses the ring on its way out knocks two more loose; at 4 twice as hard, most of the dust streams away and the finest knock loose up to four.
// Knob 3: Eccentricity. How far a planet has stretched the ring's orbits, all the same way: at 0 a circle round the star; toward 1 the ring's near end swings in to six tenths of its size at the top of the panel and its far end out to 1.4 below, so the star sits off centre, the near end burns brighter and the dust let go there, faster, flies out past the far end; toward -1 the same upside down.
// Knob 4: Stir. How stirred the ring is: twice as thick and twice as many collisions for every 0.6 of the knob, from a thin, calm ring at -1 that breaks a body every twenty seconds or so to a thick, churning one at 1 that sheds an avalanche every few seconds.

const W = 64;
const H = 128;
const CX8 = 8064; // the star, at LED 31.5, 63.5, in 256ths of an LED
const CY8 = 16256;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 2700; // steps run before the first frame, 45 seconds
const NB = 960; // bodies of the ring, sharing its forced eccentricity
const NC = 256; // large fragments of the latest break-ups, shearing round the ring
const NS = 2048; // small grains the starlight pushes out
const NR = 1281; // radius tables, in eighths of an LED, out to 160 LEDs
const GW = 32; // the light is gathered on a grid of 2x2-LED cells
const GH = 64;
const MASK = 30; // the coronagraph's mask, its radius squared in LEDs, 5.5 LEDs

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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root; exact below 2^52, and the twin's integer root gives the same
const isqrt = (n) => (n > 0 ? Math.floor(Math.sqrt(n)) : 0);

// Kepler: how far a circular orbit turns in a step at each radius, in 2^32 of a turn, a period of 60 seconds at 30
// LEDs and r^1.5 about it
const OM = new Uint32Array(NR);
// the starlight a grain catches and sends on, 1 / r^2, 65536 at 6 LEDs
const IR2 = new Int32Array(NR);
for (let k = 0; k < NR; k++) {
  const kk = k < 16 ? 16 : k;
  OM[k] = Math.floor(4542191149056 / (kk * isqrt(kk * 1048576)));
  IR2[k] = Math.floor(150994944 / (kk * kk));
}
// 2^24 / q, for a grain's radius from its release radius over its radius in Q12; up to 3, for grains let go near the
// far end of their parent's orbit, which fall inward
const NQ = 12288;
const RQ = new Int32Array(NQ + 1);
for (let q = 1; q <= NQ; q++) RQ[q] = Math.floor(16777216 / q);
RQ[0] = 16777216;

// Henyey-Greenstein forward scattering with g = 0.45, by the cosine of the angle between the starlight and our line
// of sight, 513 steps from straight back at 0 to straight at us at 512; 4096 is the light sent sideways
// (1 + g^2 - 2 g cos) is (384800 - 1125 (i - 256)) / 320000, and its 3/2 power is that times its square root
const PH = new Int32Array(513);
{
  const d0 = 384800;
  const top = 4096 * d0 * isqrt(d0 * 65536);
  for (let i = 0; i <= 512; i++) {
    const d = d0 - 1125 * (i - 256);
    PH[i] = Math.floor(top / (d * isqrt(d * 65536)));
  }
}

// the tone: the square root of the light over the light plus 3000, so the ring keeps its shading from its faint side
// to its forward-scattering side instead of burning flat, less a toe so the faintest dust stays black
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  const t0 = (255 * isqrt(Math.floor((i * 16777216) / (i + 750)))) >> 12;
  TONE[i] = t0 <= 12 ? 0 : Math.floor(((t0 - 12) * 255) / 243);
}
// the ramp of one A-type star's light scattered by the dust: pearl where large grains send it on, a cooler white
// where the small grains do, 16 mixes by the small grains' share of the light, 256 levels each
const PAL = new Uint8Array(16 * 256 * 3);
{
  const big = [
    [0, 0, 0, 0],
    [24, 20, 20, 22],
    [70, 70, 64, 58],
    [150, 150, 138, 120],
    [255, 205, 190, 168],
  ];
  const small = [
    [0, 0, 0, 0],
    [24, 16, 20, 28],
    [70, 54, 66, 84],
    [150, 120, 140, 166],
    [255, 170, 190, 215],
  ];
  const ramp = (st, t) => {
    for (let k = 0; k < st.length - 1; k++) {
      const a = st[k];
      const b = st[k + 1];
      if (t >= a[0] && t <= b[0]) {
        const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
        return [a[1] + (((b[1] - a[1]) * f) >> 8), a[2] + (((b[2] - a[2]) * f) >> 8), a[3] + (((b[3] - a[3]) * f) >> 8)];
      }
    }
    return [0, 0, 0];
  };
  for (let m = 0; m < 16; m++)
    for (let t = 0; t < 256; t++) {
      const p = ramp(big, t);
      const q = ramp(small, t);
      const o = (m * 256 + t) * 3;
      PAL[o] = p[0] + (((q[0] - p[0]) * m) >> 4);
      PAL[o + 1] = p[1] + (((q[1] - p[1]) * m) >> 4);
      PAL[o + 2] = p[2] + (((q[2] - p[2]) * m) >> 4);
    }
}

// each column's and each row's place on the grid: the cell before it and how far toward the next, in 256ths
const CXI = new Int32Array(W);
const CXF = new Int32Array(W);
const CYI = new Int32Array(H);
const CYF = new Int32Array(H);
for (let x = 0; x < W; x++) {
  let g = x * 128 - 64;
  if (g < 0) g = 0;
  if (g > (GW - 1) * 256 - 1) g = (GW - 1) * 256 - 1;
  CXI[x] = g >> 8;
  CXF[x] = g & 255;
}
for (let y = 0; y < H; y++) {
  let g = y * 128 - 64;
  if (g < 0) g = 0;
  if (g > (GH - 1) * 256 - 1) g = (GH - 1) * 256 - 1;
  CYI[y] = g >> 8;
  CYF[y] = g & 255;
}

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
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

function newState() {
  return {
    seed: 1,
    // the ring: semi-major axis in eighths of an LED, mean anomaly at step 0 and its turn a step in 2^32 of a turn, and
    // the tilt of its own orbit (Q14 radians) and where that orbit crosses the ring's plane
    bk: new Uint16Array(NB),
    bth: new Uint32Array(NB),
    bom: new Uint32Array(NB),
    bin: new Int16Array(NB),
    bnd: new Uint16Array(NB),
    // the large fragments: the same, and the step they broke off, -1 for none
    ck: new Uint16Array(NC),
    cth: new Uint32Array(NC),
    com: new Uint32Array(NC),
    cin: new Int16Array(NC),
    cnd: new Uint16Array(NC),
    cborn: new Int32Array(NC).fill(-1),
    cnx: 0,
    // the small grains: the radius they broke loose at in eighths of an LED, the angle there, how far round they have
    // swept since in 2^32 of a turn, their size as a share of the push the Blowout gives the finest (Q12), one over the
    // square of their speed then against a circular orbit's and that speed (Q12), their height there (Q8), age in
    // steps (-1 for none), and how many breaks led to them
    gk: new Int16Array(NS),
    gph: new Uint32Array(NS),
    gth: new Uint32Array(NS),
    gs: new Int16Array(NS),
    gif: new Int16Array(NS),
    gf: new Int16Array(NS),
    gz: new Int16Array(NS),
    gage: new Int32Array(NS).fill(-1),
    ggen: new Uint8Array(NS),
    gnx: 0,
    n: 0, // steps so far
    wait: 0, // to the next break-up
    trk: 0, // the grinding's share of a grain, in 65536ths
    big: 0, // steps to the next giant one
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how stirred the disk is, 4096 at the opening and twice as much for every 0.6 of the knob: it thickens the disk and
// sets how often bodies collide
const stirOf = (st) => {
  const e = 4096 + ((st.k4 * 6827) >> 12); // 2^(k4 / 0.6) in Q12 by a cubic in the exponent's fraction
  const ip = e >> 12;
  const f = e & 4095;
  const fr = 4096 + ((f * (2839 + ((f * (984 + ((f * 273) >> 12))) >> 12))) >> 12);
  return ip >= 0 ? (fr << ip) >> 1 : fr >> (1 - ip);
};
// the push of the light on the finest grain over the star's pull, Q12: 0.2 at no Blowout, 0.7 at the opening, 1.2
const betaOf = (st) => st.k2 >> 1;
// the ring's forced eccentricity, Q12 and signed: up to 0.4, the nearest point of every orbit at the top of the panel
// for plus and at the bottom for minus
const eccOf = (st) => -((st.k3 * 1638) >> 12);

// the ring's shape for the eccentricity it last had: by mean anomaly in 4096ths of a turn, the radius over the
// semi-major axis (Q12) and the angle from the nearest point, to second order in e, built again when the Eccentricity
// moves
const ORF = new Int32Array(4096);
const OAT = new Int16Array(4096);
let TE = 1 << 30;
function shapeFor(e) {
  if (e === TE) return;
  TE = e;
  const ee = (e * e) >> 12;
  for (let m = 0; m < 4096; m++) {
    const m2 = (m * 2) & 4095;
    ORF[m] = 4096 - ((e * COS(m)) >> 14) + ((ee * (16384 - COS(m2))) >> 15);
    const da = ((e * SIN[m]) >> 13) + ((((ee * SIN[m2]) >> 14) * 5) >> 2); // Q12 radians
    OAT[m] = (m + ((da * 652) >> 12)) & 4095;
  }
}
// where a body of the ring is, for a semi-major axis k in eighths of an LED and mean anomaly m: its radius in 256ths
// of an LED and its angle from the nearest point
let OR = 0;
let OA = 0;
function orbitAt(k, m) {
  OR = ((k << 5) * ORF[m]) >> 12;
  OA = OAT[m];
}

// steps a small grain lasts before it is ground finer than light can see: 30 seconds bound, 40 flying off
const LIFE_BOUND = 1800;
const LIFE_FREE = 2400;
// a body of the ring at its place: 30 LEDs out, give or take one and a half
function placeRing(st, i) {
  const k = 240 + ((gauss(st) * 12) >> 12);
  st.bk[i] = k;
  st.bth[i] = next(st);
  st.bom[i] = OM[k];
  st.bin[i] = (gauss(st) * 500) >> 12;
  st.bnd[i] = rndInt(st, 4096);
}

// a small grain broken loose at radius k (eighths of an LED), angle ph, height z (Q8), with a little of its orbit
// already swept, going fs (Q12) of the square of a circular orbit's speed there. Its size comes from a collisional
// cascade, the number rising as the 3.5th power toward the finest: by the light they catch, a share u^2 of the finest
// grain's push for u even between 0 and 1. Below a quarter the grain is big enough to keep its parent's orbit and
// shine as part of the ring, so it is left to the ring.
function spawn(st, k, ph, th, z, gen, fs) {
  const u = (next(st) >>> 20) + 1;
  if (u <= 1024) return;
  const i = st.gnx;
  st.gnx = st.gnx + 1 === NS ? 0 : st.gnx + 1;
  st.gk[i] = k;
  st.gph[i] = ph >>> 0;
  st.gth[i] = th >>> 0;
  st.gs[i] = (u * u) >> 12;
  st.gif[i] = Math.floor(16777216 / fs);
  st.gf[i] = isqrt(fs * 4096);
  st.gz[i] = z;
  st.gage[i] = 0;
  st.ggen[i] = gen;
}

// a body of the ring where it is now, and the height and speed a grain it lets go of starts with
let BK = 0;
let BR = 0;
let BA = 0;
let BZ = 0;
let BF = 0;
function ringBody(st, e) {
  const i = rndInt(st, NB);
  const k = st.bk[i];
  const m = (st.bth[i] + Math.imul(st.bom[i], st.n)) >>> 0;
  orbitAt(k, m >>> 20);
  BK = i;
  BR = OR;
  BA = OA;
  BZ = (((OR * st.bin[i]) >> 14) * SIN[(OA - st.bnd[i]) & 4095]) >> 14;
  BF = 4096 + ((e * COS(OA)) >> 14); // the square of its speed over a circular orbit's, 1 + e cos
  return m;
}

// a body in the ring shatters: a cloud of large fragments that keep its orbit and shear round, and a spray of small
// grains the light takes
function breakUp(st, nc, ns) {
  const e = eccOf(st);
  const m = ringBody(st, e);
  const i = BK;
  const k = st.bk[i];
  for (let j = 0; j < nc; j++) {
    const c = st.cnx;
    st.cnx = st.cnx + 1 === NC ? 0 : st.cnx + 1;
    let kc = k + ((gauss(st) * 8) >> 12);
    if (kc < 16) kc = 16;
    st.ck[c] = kc;
    st.com[c] = OM[kc];
    st.cth[c] = (m + gauss(st) * 11000 - Math.imul(OM[kc], st.n)) >>> 0;
    st.cin[c] = st.bin[i] + ((gauss(st) * 160) >> 12);
    st.cnd[c] = st.bnd[i];
    st.cborn[c] = st.n;
  }
  // the spray leaves from a little stretch of the orbit at a little different times, so the push of the light draws
  // it out into a streak with the finest grains ahead
  const r = BR >> 5;
  const ph = BA << 20;
  const z = BZ;
  const fs = BF;
  for (let j = 0; j < ns; j++) {
    const kc = r + ((gauss(st) * 6) >> 12);
    spawn(st, kc, ph + gauss(st) * 6000, (next(st) >>> 9) & 4194303, z, 0, fs);
  }
}

// two steps of every small grain along its orbit, taken every other step. A grain let go of at r0 going f times a circular orbit's speed there,
// with the light pushing beta of the star's pull, goes on a conic through r0, r = r0 / (1 - b (1 - cos theta)) with
// b = 1 - (1 - beta) / f^2, bound below a half and flying off above, and sweeps theta at f r0^2 / r^2 of the circular
// rate. The Blowout sets beta for every grain at once, so turning it opens or closes every orbit. A grain running out
// through the ring may break another loose.
function stepGrains(st) {
  const bm = betaOf(st);
  const e = eccOf(st);
  const pc = (stirOf(st) * 1200) >> 12; // a chance in 65536 in two steps at the heart of the ring
  for (let i = 0; i < NS; i++) {
    let age = st.gage[i];
    if (age < 0) continue;
    const k0 = st.gk[i];
    const be = 4096 - (((4096 - ((st.gs[i] * bm) >> 12)) * st.gif[i]) >> 12);
    const q = 4096 - ((be * (16384 - COS(st.gth[i] >>> 20))) >> 14); // r0 / r, Q12
    age += 2;
    if (q * 1120 <= k0 * 4096 || age > (be < 2048 ? LIFE_BOUND : LIFE_FREE)) {
      st.gage[i] = -1;
      continue;
    }
    st.gage[i] = age;
    const d1 = Math.floor((OM[k0] * q) / 4096);
    const d2 = Math.floor((d1 * q) / 4096);
    st.gth[i] = (st.gth[i] + Math.floor((d2 * st.gf[i]) / 2048)) >>> 0;
    // a grain flying off, on its way out through the ring: a chance of a new break by how much of the ring is here,
    // once in its life
    if (st.ggen[i] < 4 && be > 2048 && st.gth[i] >>> 31 === 0) {
      const rk = (k0 * RQ[q]) >> 12;
      const a = (st.gph[i] + st.gth[i]) >>> 20;
      const ca = COS(a);
      const d = rk - ((240 * (4096 - ((e * ca) >> 14))) >> 12);
      if (d > -40 && d < 40) {
        const dens = 4096 - ((d * d * 41) >> 4);
        if ((next(st) >>> 16) < ((pc * dens) >> 12)) {
          // the faster the grain, the more it breaks loose: two fragments, and one more for each half of the star's
          // pull the light pushes it with past one
          const z = (st.gz[i] * RQ[q]) >> 12;
          const g = st.ggen[i] + 1;
          st.ggen[i] = g + 7; // a grain breaks loose once, then flies on spent
          const fs = 4096 + ((e * ca) >> 14);
          for (let f = 0; f < be; f += 2048) spawn(st, rk, st.gph[i] + st.gth[i] + gauss(st) * 3000, 0, z, g, fs);
        }
      }
    }
  }
}

// one step of the ring: break-ups come at random, more often the more stirred the disk, and a giant one every few
// minutes; between them the grinding lets go of a steady trickle that keeps the halo
function stepRing(st) {
  const cr = stirOf(st);
  st.wait -= cr;
  if (st.wait <= 0) {
    breakUp(st, 20, 60);
    st.wait = (150 + rndInt(st, 450)) * 4096;
  }
  st.big--;
  if (st.big <= 0) {
    breakUp(st, 100, 300);
    st.big = 7200 + rndInt(st, 10800);
  }
  st.trk += cr;
  if (st.trk >= 65536) {
    const e = eccOf(st);
    while (st.trk >= 65536) {
      st.trk -= 65536;
      ringBody(st, e);
      spawn(st, BR >> 5, BA << 20, 0, BZ, 3, BF);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  shapeFor(eccOf(st));
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    for (let i = 0; i < NB; i++) placeRing(st, i);
    st.wait = 4096;
    st.big = 3600 + rndInt(st, 7200);
    for (let k = 0; k < PRE; k++) {
      if ((st.n & 1) === 0) stepGrains(st);
      stepRing(st);
      st.n++;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    if ((st.n & 1) === 0) stepGrains(st);
    stepRing(st);
    st.n++;
  }
}

const LT = new Int32Array(GW * GH); // the light of the ring and the fragments on the grid
const LS = new Int32Array(GW * GH); // the share the finest grains send bluer
const LM = new Int32Array(GW * GH); // the small grains' light on the grid, for the mix only
const LF = new Int32Array(W * H); // the small grains' light on the LEDs themselves
const MC = new Uint8Array(GW * GH); // each cell's mix of the two ramps, 0 to 15
const MG = new Uint8Array(GW * GH); // and the mix of its small grains alone
const RLO = new Int32Array(GH); // the first and last cell of each grid row with any light
const RHI = new Int32Array(GH);

// the light l of a body of the ring or a fragment on the grid at X, Y in 256ths of an LED, shared among the four nearest
// cells
function splat(X, Y, l) {
  const gx = (X - 128) >> 1;
  const gy = (Y - 128) >> 1;
  const ix = gx >> 8;
  const iy = gy >> 8;
  if (ix < -1 || iy < -1 || ix >= GW || iy >= GH) return;
  const fx = gx & 255;
  const fy = gy & 255;
  const wx = 256 - fx;
  const wy = 256 - fy;
  if (iy >= 0) {
    const o = iy * GW + ix;
    if (ix >= 0) {
      const f = wx * wy;
      LT[o] += (l * f) >> 16;
    }
    if (ix + 1 < GW) {
      const f = fx * wy;
      LT[o + 1] += (l * f) >> 16;
    }
  }
  if (iy + 1 < GH) {
    const o = (iy + 1) * GW + ix;
    if (ix >= 0) {
      const f = wx * fy;
      LT[o] += (l * f) >> 16;
    }
    if (ix + 1 < GW) {
      const f = fx * fy;
      LT[o + 1] += (l * f) >> 16;
    }
  }
}

// a small grain's light l on the LEDs themselves at X, Y in 256ths of an LED, as a spot two LEDs wide: a box of that width
// laid on the three nearest LEDs each way, half on the middle one and the rest by how far off it the grain sits, so it
// never shrinks to a lone LED; and on the grid cell under the spot, with the part b of it sent bluer, for the mix
function speck(X, Y, l, b) {
  const ux = X + 128;
  const uy = Y + 128;
  const cx = ux >> 9;
  const cy = uy >> 9;
  if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return;
  const c = cy * GW + cx;
  LM[c] += l;
  if (b > 0) LS[c] += b;
  const ix = ux >> 8;
  const iy = uy >> 8;
  const dx = (ux & 255) - 128;
  const dy = (uy & 255) - 128;
  const xa = (128 - dx) >> 1;
  const xc = (128 + dx) >> 1;
  const ya = (128 - dy) >> 1;
  const yc = (128 + dy) >> 1;
  if (ix >= 1 && ix <= W - 2 && iy >= 1 && iy <= H - 2) {
    let o = (iy - 1) * W + ix;
    let r = l * ya;
    LF[o - 1] += (r * xa) >> 16;
    LF[o] += r >> 9;
    LF[o + 1] += (r * xc) >> 16;
    o += W;
    r = l << 7;
    LF[o - 1] += (r * xa) >> 16;
    LF[o] += r >> 9;
    LF[o + 1] += (r * xc) >> 16;
    o += W;
    r = l * yc;
    LF[o - 1] += (r * xa) >> 16;
    LF[o] += r >> 9;
    LF[o + 1] += (r * xc) >> 16;
    return;
  }
  for (let j = -1; j <= 1; j++) {
    const yy = iy + j;
    if (yy < 0 || yy >= H) continue;
    const r = l * (j < 0 ? ya : j > 0 ? yc : 128);
    const o = yy * W + ix;
    if (ix >= 1) LF[o - 1] += (r * xa) >> 16;
    LF[o] += r >> 9;
    if (ix + 1 < W) LF[o + 1] += (r * xc) >> 16;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LT.fill(0);
  LS.fill(0);
  LM.fill(0);
  LF.fill(0);
  // the view: the ring turned toward us by the Tilt, in 4096ths of a turn, and every height scaled by the Stir
  const ta = st.k1 < 0 ? 228 + ((228 * st.k1) >> 12) : 228 + ((625 * st.k1) >> 12);
  const sT = SIN[ta & 4095];
  const cT = COS(ta);
  const sf = stirOf(st);
  const bm = betaOf(st);
  const e = eccOf(st);
  shapeFor(e);
  const n = st.n;
  // a grain at u, v, w (Q8: along the disk, toward us, up) that sends light l, the scattering cosine sin(a) cos(tilt);
  // a body of the ring or a fragment (blue below 0) goes on the grid as a soft spot, a small grain on the LEDs as a spot
  // two LEDs wide
  const put = (u, v, w, a, l, blue) => {
    const X = CX8 + ((v * sT + w * cT) >> 14);
    const Y = CY8 + u;
    const c = (SIN[a] * cT) >> 14;
    const lv = (l * PH[(c + 16384) >> 6]) >> 12;
    if (lv > 0) {
      const lc = lv > 32767 ? 32767 : lv;
      if (blue < 0) splat(X, Y, lc);
      else speck(X, Y, lc, (lc * blue) >> 12);
    }
  };
  for (let i = 0; i < NB; i++) {
    const k = st.bk[i];
    const m = ((st.bth[i] + Math.imul(st.bom[i], n)) >>> 20) & 4095;
    orbitAt(k, m);
    const r8 = OR;
    const a = OA;
    const w = (((((r8 * st.bin[i]) >> 14) * SIN[(a - st.bnd[i]) & 4095]) >> 14) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, (IR2[r8 >> 5] * 5) >> 7, -1);
  }
  for (let i = 0; i < NC; i++) {
    if (st.cborn[i] < 0) continue;
    const age = n - st.cborn[i];
    if (age > 14400) {
      st.cborn[i] = -1;
      continue;
    }
    const fade = (age < 60 ? 8192 - age * 68 : 4096) - ((age * 291) >> 10);
    if (fade <= 0) continue;
    orbitAt(st.ck[i], ((st.cth[i] + Math.imul(st.com[i], n)) >>> 20) & 4095);
    const r8 = OR;
    const a = OA;
    const w = (((((r8 * st.cin[i]) >> 14) * SIN[(a - st.cnd[i]) & 4095]) >> 14) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, (((IR2[r8 >> 5] * 3) >> 5) * fade) >> 12, -1);
  }
  for (let i = 0; i < NS; i++) {
    const age = st.gage[i];
    if (age < 0) continue;
    const k0 = st.gk[i];
    const be = 4096 - (((4096 - ((st.gs[i] * bm) >> 12)) * st.gif[i]) >> 12);
    const q = 4096 - ((be * (16384 - COS(st.gth[i] >>> 20))) >> 14);
    if (q * 1120 <= k0 * 4096) continue;
    const rq = RQ[q];
    const r8 = ((k0 << 5) * rq) >> 12;
    const a = ((st.gph[i] + st.gth[i]) >>> 20) & 4095;
    const fade = (age < 30 && st.ggen[i] === 0 ? 4096 + (30 - age) * 400 : 4096) - ((age * 11) >> 4);
    const l = ((IR2[r8 >> 5] >> 4) * fade * 25) >> 13;
    const w = (((st.gz[i] * rq) >> 12) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, l, st.gs[i]);
  }
  // each cell's mix, once, by the bluer share of its light, and where each row's light starts and ends
  for (let gy = 0; gy < GH; gy++) {
    let lo = GW;
    let hi = -1;
    for (let gx = 0; gx < GW; gx++) {
      const o = gy * GW + gx;
      const t = LT[o] + LM[o];
      if (t === 0) {
        MC[o] = 0;
        MG[o] = 0;
        continue;
      }
      const s = LS[o];
      if (s > 0) {
        const m = Math.floor((s * 16) / t);
        MC[o] = m > 15 ? 15 : m;
        const mg = Math.floor((s * 16) / LM[o]);
        MG[o] = mg > 15 ? 15 : mg;
      } else {
        MC[o] = 0;
        MG[o] = 0;
      }
      if (lo === GW) lo = gx;
      hi = gx;
    }
    RLO[gy] = lo;
    RHI[gy] = hi;
  }
  for (let y = 0; y < H; y++) {
    const iy = CYI[y];
    const fy = CYF[y];
    const dy = 2 * y - 127;
    const ny = (iy + (fy >> 7)) * GW;
    const lo = RLO[iy] < RLO[iy + 1] ? RLO[iy] : RLO[iy + 1];
    const hi = RHI[iy] > RHI[iy + 1] ? RHI[iy] : RHI[iy + 1];
    if (hi < 0) continue;
    const x0 = lo * 2 - 2 > 0 ? lo * 2 - 2 : 0;
    const x1 = hi * 2 + 3 < W - 1 ? hi * 2 + 3 : W - 1;
    for (let x = x0; x <= x1; x++) {
      const dx = 2 * x - 63;
      if (dx * dx + dy * dy < MASK * 4) continue;
      const ix = CXI[x];
      const fx = CXF[x];
      const o = iy * GW + ix;
      const t00 = LT[o];
      const t01 = LT[o + 1];
      const t10 = LT[o + GW];
      const t11 = LT[o + GW + 1];
      const sp = LF[y * W + x];
      if ((t00 | t01 | t10 | t11 | sp) === 0) continue;
      const a0 = t00 + (((t01 - t00) * fx) >> 8);
      const a1 = t10 + (((t11 - t10) * fx) >> 8);
      const v = a0 + (((a1 - a0) * fy) >> 8) + sp;
      const t = TONE[v >= 16380 ? 4095 : v >> 2];
      if (t < 6) continue;
      // the cell's mix, or where the small grains outshine the soft light under them, theirs alone
      const c = ny + ix + (fx >> 7);
      const p = ((sp * 2 > v ? MG[c] : MC[c]) * 256 + t) * 3;
      display.setPixel(x, y, PAL[p], PAL[p + 1], PAL[p + 2]);
    }
  }
}
