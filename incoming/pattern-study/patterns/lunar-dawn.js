// ===== Patternflow pattern =====
// Title:   Lunar Dawn
// Family:  terminator
// Idea:    The Moon's sunrise line seen from a low orbit that rides along it, looking ahead and down: the Sun lies on the horizon to the left, so the plains are almost dark, every crater is a bright crescent of far wall with a long black shadow, and on the night side to the right only the rims and peaks tall enough to reach over the curve of the Moon are lit, while the ground streams toward you under a black sky. Once in some minutes the Earth, half lit and four LEDs across, climbs out from behind the Moon's edge.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Galileo's telescope drawings of the Moon in late 1609, printed in Sidereus Nuncius (1610), where bright points stand in the dark beyond the terminator and he reads them as mountain tops catching the Sun before the plain does (from memory, not checked); the low-Sun pictures of the Lunar Reconnaissance Orbiter Camera, the sunrise on Tycho's central peak of 10 June 2011 among them (from memory); crater depth of a fifth of the diameter for simple bowls, shallower flat floors with terraces and a central peak above about 15 km, the Moon's radius of 1737 km and an orbital speed near 1.6 km/s are from memory and rounded; brightness is the Lommel-Seeliger law, the cosine of incidence over the sum of the cosines of incidence and emission, and a shadow is whatever lies below the highest ray that has crossed the row so far on a sphere; the Earth over the Moon's edge is Earthrise, the photograph William Anders took from Apollo 8 on 24 December 1968 (from memory), drawn at its size for this lens, 1.9 degrees across from a radius of 6371 km at 384,400 km (from memory), and half lit because an orbit that rides the terminator sees the Earth at quarter phase; a real orbit shows it once in about two hours, and here the part of the turn that hides it is cut to 49 degrees; original, pattern round 400
// Round:   400
// ===============================
// @matrix 64x128
// @knobs Sun=0..1, Pitch=0..2, Terrain=-1..1, Descent=0..1
//
// Knob 1: Sun. How high the Sun stands over the ground under you. At 0 it is 0.4 of a degree up, the sunrise line runs down the right of the panel and shadows are tens of LEDs long; at 0.5 it is three degrees up and each crater holds a short shadow; at 0.75 it is ten and the shadow is a spot inside the far wall; at 1 it is twenty-five degrees up, the shadows are gone, the plain is a grey held at two thirds of the dawn's level, every crater wall is a bright ring on it and the youngest craters wear rays. It breathes by up to half on clocks of 47 s and 113 s.
// Knob 2: Pitch. Where the camera points. At 0 it looks straight down and the ground is a map that scrolls; at 1 it looks ahead and the craters far up the panel flatten into ellipses; at 2 the Moon's edge stands across the upper panel under a black sky.
// Knob 3: Terrain. What kind of ground the orbit crosses. At -1 it is all mare, a dark plain with small bowls and rings drowned in lava; at 0 maria and highlands take turns; at 1 it is all highland, craters on craters and pale.
// Knob 4: Descent. How far the orbit has come down. At 0 it is 110 km up and the view is wide; at 0.5 it is 50 km; at 1 it is 30 km, the horizon is closer and the craters pass large. Lower than that a Sun this low leaves the panel to one white wall and its shadow. The clock runs up to 2.4 times as fast from higher up, so the ground streams at every height.

const W = 64;
const H = 128;
const RM = 1737; // the Moon's radius, km
const RM6 = RM * 64;
const F2 = 220; // twice the focal length in LEDs
const NCLS = 8; // crater size classes, cells of 2 km to 256 km
const LIM = 171798691; // 2.56 in Q26: a crater's stamp ends at 1.6 radii
const BIG = 1 << 29;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated
function sinA(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
function cosA(a8) {
  return sinA(a8 + 65536);
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// floor of the square root, n below 2^30
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// each row's angle off the optical axis, and one over the length of its ray in LEDs
const PSI = new Int32Array(H);
const NINV = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const j2 = 2 * y - 127;
  let lo = -65535;
  let hi = 65535;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sinA(m) * F2 - cosA(m) * j2 <= 0) lo = m;
    else hi = m;
  }
  PSI[y] = lo;
  const nh8 = isqrt((F2 * F2 + j2 * j2) * 4096) * 4; // the ray's length in half LEDs, Q8
  NINV[y] = Math.floor(134217728 / nh8); // 2^18 over the length in LEDs
}

// one over a sum of cosines in Q10, for the Lommel-Seeliger ratio
const RCP = new Int32Array(4096);
for (let a = 0; a < 4096; a++) RCP[a] = a < 17 ? 65535 : Math.floor(1048576 / a);

// the exposure curve, 255 out: a soft shoulder up to 171, then 26 levels for each doubling in steps of eight,
// so a wall that faces the Sun keeps its shape at fifty times the brightness of the plain
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  if (i < 512) TONE[i] = Math.floor((255 * i * 4907) / (4607 * (i + 300)));
  else {
    const v = 511 + (i - 511) * 8;
    const e = v < 1022 ? 0 : v < 2044 ? 1 : v < 4088 ? 2 : 3;
    const lg = e * 256 + Math.floor(((v - (511 << e)) * 256) / (511 << e));
    TONE[i] = 171 + Math.floor((84 * lg) / 800);
  }
}

// how bright the ground is by province, Q8, with the mare's shore drawn in: maria reflect less than half of what highlands do
const ALBT = new Int32Array(256);
for (let p = 0; p < 256; p++) {
  const t = (p - 64) * 8;
  const e = t <= 0 ? 0 : t >= 1024 ? 1024 : (t * t * (3072 - 2 * t)) >> 20;
  ALBT[p] = 118 + ((138 * e) >> 10);
}

// smoothstep in Q10
function ss(t) {
  if (t <= 0) return 0;
  if (t >= 1024) return 1024;
  return (t * t * (3072 - 2 * t)) >> 20;
}

// crater cross-sections over the square of the radius, 256 steps to one radius squared, in Q14 of the depth
const NPT = 5;
const PN = 660;
const PROF = new Int16Array((NPT + 16) * PN);
(function () {
  const tmp = new Int32Array(PN);
  const blur = (n) => {
    for (let k = 0; k < n; k++) {
      let prev = tmp[0];
      for (let i = 0; i < PN - 1; i++) {
        const cur = tmp[i];
        tmp[i] = (prev + 2 * cur + tmp[i + 1] + 2) >> 2;
        prev = cur;
      }
    }
  };
  const outer = (rho, rim) => {
    // the blanket of ejecta: the rim's height falling as the cube of the distance, gone by 1.6 radii
    const c = Math.floor((rim * 1073741824) / (rho * rho * rho));
    return (c * (1024 - ss(Math.floor(((rho - 1230) * 1024) / 370)))) >> 10;
  };
  for (let t = 0; t < NPT; t++) {
    for (let i = 0; i < PN; i++) {
      const rho = isqrt(i * 4096); // Q10
      let z = 0;
      if (t === 0 || t === 1) {
        // a simple bowl: a parabola from the floor to a rim a fifth of the depth above the plain
        const rim = t === 0 ? 3277 : 2300;
        z = rho <= 1024 ? i * 64 - 16384 + rim : outer(rho, rim);
      } else if (t === 2) {
        // a complex crater: flat floor, a wall with one terrace, a central peak
        const rim = 5200;
        if (rho <= 1024) {
          const u = rho < 512 ? 0 : (rho - 512) * 2;
          let g;
          if (u < 370) g = Math.floor((u * 430) / 370);
          else if (u < 610) g = 430 + Math.floor(((u - 370) * 100) / 240);
          else g = 530 + Math.floor(((u - 610) * 494) / 414);
          z = -16384 + rim + g * 16;
          if (rho < 170) {
            const q = 1024 - Math.floor((rho * rho * 1024) / 28900);
            z += (5200 * ((q * q) >> 10)) >> 10;
          }
        } else z = outer(rho, rim);
      } else if (t === 3) {
        // a flooded crater: lava to near the brim, a low ring left standing
        const rim = 8192;
        if (rho <= 1024) z = rho < 800 ? -8192 : -8192 + Math.floor(((rho - 800) * 16384) / 224);
        else z = outer(rho, rim);
      } else {
        // a swell: a peak with no pit
        const q = 1024 - Math.floor((i * 1024) / 656);
        z = q <= 0 ? 0 : (16384 * ((((q * q) >> 10) * q) >> 10)) >> 10;
      }
      tmp[i] = z;
    }
    blur(t === 1 ? 160 : t === 0 ? 32 : 48);
    for (let i = 0; i < PN; i++) PROF[t * PN + i] = i >= 656 ? 0 : tmp[i];
  }
})();

// the four crater cross-sections again, each with its high ground spread over the height of a row at four widths:
// a rim thinner than a row is read from these, so its crest stands in every row it touches and does not drop
// into the shadow each time it lies across two
const PBW = [24, 48, 96, 200];
(function () {
  for (let t = 0; t < 4; t++)
    for (let L = 0; L < 4; L++) {
      const b = PBW[L];
      for (let i = 0; i < PN; i++) {
        let lo = i - b;
        let hi = i + b;
        if (lo < 0) lo = 0;
        if (hi > PN - 1) hi = PN - 1;
        let z = -32768;
        for (let j = lo; j <= hi; j++) if (PROF[t * PN + j] > z) z = PROF[t * PN + j];
        // and let go of the plain by the stamp's edge
        PROF[(NPT + L * 4 + t) * PN + i] = i >= 656 ? 0 : (z * (1024 - ss((i - 556) * 10))) >> 10;
      }
    }
})();

// the radius of a crater by class and a six-bit draw, Q6 km, and 2^22 over it
const RTAB = new Int32Array(NCLS * 64);
const IRN = new Int32Array(NCLS * 64);
for (let k = 0; k < NCLS; k++)
  for (let t = 0; t < 64; t++) {
    const c6 = 128 << k;
    const r = (c6 * (34 + ((46 * t * t) >> 12))) >> 8;
    RTAB[k * 64 + t] = r;
    IRN[k * 64 + t] = Math.floor(4194304 / r);
  }

// the tint of the ground by province: highlands a warm pale grey, maria cooler
const TR = new Uint8Array(256);
const TG = new Uint8Array(256);
const TB = new Uint8Array(256);
for (let p = 0; p < 256; p++) {
  TR[p] = 236 + ((p * 19) >> 8);
  TG[p] = 240 + ((p * 6) >> 8);
  TB[p] = 250 - ((p * 28) >> 8);
}

// one value of the province lattice; a few dozen are asked for thousands of times a snapshot, so they are kept
function lat(st, i, j, s) {
  const q = (i & 15) | ((j & 15) << 4) | (s << 8);
  const key = (i + (j << 14)) | 0;
  if (st.LK[q] === key) return st.LV[q];
  const v = hash(i, j, st.seed + 11 + s) & 255;
  st.LK[q] = key;
  st.LV[q] = v;
  return v;
}

// smooth lattice noise in world coordinates, 0 to 255, on a lattice of 2^lg Q6 km
function vnoise(st, u, v, lg, s) {
  const i = u >> lg;
  const j = v >> lg;
  let fu = (u >> (lg - 8)) & 255;
  let fv = (v >> (lg - 8)) & 255;
  fu = (fu * fu * (768 - 2 * fu)) >> 16;
  fv = (fv * fv * (768 - 2 * fv)) >> 16;
  const a = lat(st, i, j, s);
  const b = lat(st, i + 1, j, s);
  const c = lat(st, i, j + 1, s);
  const d = lat(st, i + 1, j + 1, s);
  const top = a * 256 + (b - a) * fu;
  const bot = c * 256 + (d - c) * fu;
  return (top * 256 + (bot - top) * fv) >> 16;
}

// the province under a point: 0 is mare, 255 is highland
function province(st, u, v) {
  const n = (vnoise(st, u, v, 13, 0) * 5 + vnoise(st, u, v, 12, 1) * 3) >> 3;
  const p = (((n - 128) * 3) >> 1) + 128 + st.bias;
  return p < 0 ? 0 : p > 255 ? 255 : p;
}

function newState() {
  const st = {
    built: false,
    first: true,
    fresh: false,
    tr: 0,
    tms: 0,
    seed: 0,
    u0: 0,
    v0: 0,
    vacc: 0,
    ph1: 0, ph2: 0, ph3: 0, ph4: 0, ph5: 0,
    // the camera asked for this frame, and the one the rows were last laid out for
    pit: 0, alt: 0, e20: 0, bias: 0, gain: 512, ms: 0,
    sPit: -1, sAlt: -1, sBias: 0, hAlt: -1, ah2: 0, kc22: 0, ratio: 0, dip: 0, t2: 0,
    yH: 0, cov: 256, dl: 64,
    V: new Int32Array(H), SU: new Int32Array(H), SV: new Int32Array(H), ISU: new Int32Array(H), ISV: new Int32Array(H), MU: new Int32Array(H),
    // three snapshots of the ground: two to show between, one being made
    HA: new Int32Array(W * H), HB: new Int32Array(W * H), HC: new Int32Array(W * H),
    LA: new Int16Array(W * H), LB: new Int16Array(W * H), LC: new Int16Array(W * H),
    vA: 0, vB: 0, ready: 0, f8: 0,
    // the snapshot being made
    bH: null, bL: null, bV: 0, bk: -1, bci: 0, bcj: 0, bi0: 0, bi1: 0, bj0: 0, bj1: 0, bDone: true, work: 0, wTot: 0,
    PV: new Int32Array(9 * 17),
    pvn: 0,
    hr: new Int32Array(W + 2),
    hq: new Int32Array(W + 2),
    LK: new Int32Array(512), LV: new Uint8Array(512),
    // the Earth: how far its centre stands above the Moon's edge, its column, and what the ground drew on the edge's own row
    eh: 0, ehAcc: 0, ex: 0,
    limb: new Int32Array(W),
    // how far the Moon's edge droops at each column, in 256ths of a row
    DR: new Int32Array(W),
  };
  st.LK.fill(0x7fffffff);
  return st;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  const r0 = Math.floor(Math.random() * 4294967296) >>> 0;
  st.seed = (hash(r0 & 0xffff, r0 >>> 16, 77) & 0xffff) | 0;
  st.v0 = (hash(r0, 1, 78) & 0x3ffffff) | 0;
  st.u0 = (hash(r0, 2, 79) & 0x3ffffff) | 0;
  st.ph1 = hash(r0, 3, 80);
  st.ph2 = hash(r0, 4, 80);
  st.ph3 = hash(r0, 5, 80);
  st.ph4 = hash(r0, 6, 80);
  st.ph5 = hash(r0, 7, 80);
  st.ex = (10 + (hash(r0, 8, 81) % 25)) << 8;
  st.eh = (hash(r0, 9, 82) % 36000) - 28000;
  st.built = true;
}

// the horizon from this altitude: its dip, and the constants the rows need
function horizon(st) {
  const Hq = st.alt;
  const RH = RM6 + Hq;
  const K = (2 * RM6 + Hq) * Hq; // Q12 km^2
  const RH2 = RH * RH;
  // the squared sine of the horizon's dip, Q28, by long division
  const q1 = Math.floor((K * 16384) / RH2);
  const r1 = K * 16384 - q1 * RH2;
  st.ah2 = q1 * 16384 + Math.floor((r1 * 16384) / RH2);
  st.kc22 = Math.floor((K * 65536) / RH);
  st.ratio = Math.floor((RH * 16384) / RM6);
  let lo = 0;
  let hi = 65536;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    const sm = sinA(m);
    if (sm * sm < st.ah2) lo = m;
    else hi = m;
  }
  st.dip = hi;
  // a sphere's edge is not straight through this lens: it falls away from the middle column by the square of the
  // distance, times the tangent of the dip, over twice the focal length
  const tq = Math.floor((sinA(hi) << 10) / cosA(hi));
  for (let x = 0; x < W; x++) st.DR[x] = ((2 * x - 63) * (2 * x - 63) * tq * 298) >> 20;
}

// pitch: straight down at 0; at 2 the horizon stands 22.5 degrees above the optical axis
function aim(st, w3, w4) {
  let p = 65536 - ((st.t2 * (49152 - st.dip)) >> 11) + ((w3 * 500 + w4 * 360) >> 14);
  if (p > 65536) p = 65536;
  return p;
}

// where each row of the panel meets the Moon: distance ahead, km across one LED, and the cosine of emission
function geom(st) {
  const ah2 = st.ah2;
  const kc22 = st.kc22;
  const ratio = st.ratio;
  let yH = H;
  let dPrev = 0;
  for (let y = 0; y < H; y++) {
    const a = PSI[y] + st.sPit;
    const sa = sinA(a);
    const ca = cosA(a);
    const D = sa * sa - ah2;
    if (a <= 0 || sa <= 0 || D <= 0) {
      st.SU[y] = 0;
      dPrev = a <= 0 || sa <= 0 ? -ah2 : D;
      continue;
    }
    if (yH === H) {
      yH = y;
      // how much of its row the Moon's edge covers
      st.cov = y === 0 ? 256 : Math.floor((D * 256) / (D - dPrev));
    }
    const root = isqrt(D);
    const t8 = Math.floor(kc22 / (sa + root)); // the ray's length to the ground, Q8 km
    let su = (t8 * NINV[y]) >> 14;
    if (su > 30000) su = 30000;
    if (su < 64) su = 64;
    st.SU[y] = su;
    st.V[y] = ((t8 >> 2) * ca) >> 14;
    const sb = (ca * ratio) >> 14;
    const m2 = 268435456 - sb * sb;
    // the cosine of emission, held off the floor so the far ground does not burn out
    const mu = m2 <= 0 ? 0 : isqrt(m2) >> 4;
    st.MU[y] = 420 + ((mu * 604) >> 10);
    st.ISU[y] = Math.floor(16777216 / su);
  }
  st.yH = yH;
  for (let y = yH; y < H; y++) {
    let sv = y > yH ? st.V[y - 1] - st.V[y] : st.V[y] - st.V[y + 1 < H ? y + 1 : y];
    if (y === yH) sv *= 2;
    if (sv < 8) sv = 8;
    st.SV[y] = sv;
    st.ISV[y] = Math.floor(1048576 / sv);
  }
}

// lay the rows out for the camera as it is asked for now, and say how far apart two snapshots stand:
// one row of the nearest ground, or the ground a sixth of a second covers if that is more
function layout(st, w3, w4) {
  if (st.alt !== st.hAlt) {
    horizon(st);
    st.hAlt = st.alt;
  }
  const p = aim(st, w3, w4);
  if (p !== st.sPit || st.alt !== st.sAlt) {
    st.sPit = p;
    st.sAlt = st.alt;
    geom(st);
  }
  st.sBias = st.bias;
  let dl = st.yH >= H ? 64 : st.SV[H - 1];
  const far = ((7130 + (((st.alt - 1920) * 1884) >> 10)) * 166) >> 16;
  if (dl < far) dl = far;
  if (dl < 2) dl = 2;
  st.dl = dl;
}

// one crater or swell into a snapshot's heights, or one patch into its albedo
function stamp(st, buf, dU, dV, r6, irn, type, amp) {
  const ext = (r6 * 205) >> 7; // 1.6 radii
  const V = st.V;
  const yH = st.yH;
  if (dV + ext < V[H - 1] || dV - ext > V[yH]) return;
  // rows whose ground line crosses the stamp; the distance falls as y grows
  let lo = yH;
  let hi = H - 1;
  const top = dV + ext;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (V[m] > top) lo = m + 1;
    else hi = m;
  }
  const base = type * PN;
  let work = 0;
  for (let y = lo; y < H; y++) {
    const dv = V[y] - dV;
    if (dv < -ext) break;
    // a crater thinner than a row is left out, and comes in over the next doubling
    const rr = (r6 * st.ISV[y]) >> 12; // the radius in rows, Q8
    let fade = rr - 256;
    if (fade <= 0) continue;
    if (fade > 256) fade = 256;
    const dvn = (((dv * 64) * irn) | 0) >> 15;
    const dv2 = dvn * dvn;
    if (dv2 >= LIM) continue;
    // where the rim crosses this row, the row is this many 512ths of a radius squared tall: the cross-section
    // spread that wide, or the next one up, is the one to read
    let pb = base;
    if (type < 4) {
      const dq = (dvn < 0 ? -dvn : dvn) * 4;
      if (dq >= rr * 6) pb = (NPT + (dq >= rr * 48 ? 12 : dq >= rr * 24 ? 8 : dq >= rr * 12 ? 4 : 0) + type) * PN;
    }
    const su = st.SU[y];
    const isu = st.ISU[y];
    const xc = ((dU * isu) | 0) >> 10; // Q8 LEDs from the middle
    const hw = (ext * isu) >> 10;
    let x0 = (8064 + xc - hw + 255) >> 8;
    let x1 = (8064 + xc + hw) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x0 > x1) continue;
    // the square of the distance from the crater's middle, in radii, stepped along the row
    const sq = Math.floor((su * irn) / 32768); // Q13 a LED
    const un = ((x0 * 256 - 8064 - xc) * sq) >> 8;
    let r2 = un * un + dv2;
    let d1 = 2 * un * sq + sq * sq;
    const d2 = 2 * sq * sq;
    const m = (amp * fade) >> 8;
    let i = y * W + x0;
    for (let x = x0; x <= x1; x++) {
      if (r2 < LIM) buf[i] += (PROF[pb + (r2 >> 18)] * m) >> 14;
      r2 += d1;
      d1 += d2;
      i++;
    }
    work += 10 + x1 - x0;
  }
  st.work += work;
}

// a young crater's bright halo and rays, into the albedo
function rays(st, h, dU, dV, k, rt, age) {
  const q = k * 64 + rt;
  const r6 = RTAB[q];
  stamp(st, st.bL, dU, dV, r6 * 2, IRN[q] >> 1, 4, 170);
  // only the youngest of the larger ones still have their rays
  if (k < 3 || age > 0) return;
  const hr = hash(h, k, 91);
  const n = 5 + (hr & 3);
  const qb = (k - 1) * 64 + 40;
  const rb = RTAB[qb];
  let ang = hr >>> 22;
  for (let a = 0; a < n; a++) {
    ang = (ang + 110 + ((hr >>> (a * 3)) & 127)) & 1023;
    const cu = SIN[(ang + 256) & 1023];
    const cv = SIN[ang];
    const len = 3 + ((hr >>> (a * 2 + 8)) & 3);
    for (let b = 0; b < len; b++) {
      const d = (r6 * (b * 7 + 14)) >> 3;
      stamp(st, st.bL, dU + ((cu * d) >> 14), dV + ((cv * d) >> 14), rb, IRN[qb], 4, 190 - b * 12);
    }
  }
}

// what one cell of one size class holds, into the snapshot being made
function cell(st, k, ci, cj) {
  const lg = 7 + k;
  const c6 = 1 << lg;
  const HT = st.bH;
  const h = hash(ci, cj, st.seed + k * 7919);
  const uc = ci * c6 + (c6 >> 2) + ((((h >>> 8) & 63) * c6) >> 7);
  const vc = cj * c6 + (c6 >> 2) + ((((h >>> 14) & 63) * c6) >> 7);
  const p = province(st, uc, vc);
  st.work += 24;
  // highlands are packed at every size; maria keep one small bowl in eight cells and one large crater in five
  let dens = k >= 5 ? (p * 170) >> 8 : 30 + ((p * 190) >> 8);
  if (k >= 5 && dens < 56) dens = 56;
  if ((h & 255) < dens) {
    const rt = (h >>> 20) & 63;
    const age = (h >>> 26) & 15;
    const r6 = RTAB[k * 64 + rt];
    const irn = IRN[k * 64 + rt];
    // on the maria a crater older than the lava is drowned to a low ring
    const drowned = p < 90 && age > 5 && k >= 3;
    let type;
    let amp; // the depth in Q14 km
    if (k >= 5) {
      // complex craters: 2.6 km deep at 15 km across, 3.2 at 40, 4 at 80, and shallower with age
      const dep = k === 5 ? 36000 + r6 * 5 : k === 6 ? 44000 + r6 * 3 : 56000 + r6;
      if (drowned) {
        type = 3;
        amp = dep >> 2;
      } else {
        type = 2;
        amp = (dep * (40 - age)) >> 5;
      }
    } else if (drowned) {
      type = 3;
      amp = r6 * 24;
    } else if (age < 2) {
      type = 0;
      amp = r6 * 102; // fresh: 0.4 of the radius
    } else {
      type = 1;
      amp = r6 * (30 + (15 - age) * 4);
    }
    stamp(st, HT, (uc - st.u0) | 0, (vc - st.bV) | 0, r6, irn, type, amp);
    if (type === 0 && k >= 2) rays(st, h, (uc - st.u0) | 0, (vc - st.bV) | 0, k, rt, age);
  }
  if (k >= 3 && k <= 5) {
    // the highlands roll: swells and hollows a class wide
    const h2 = hash(ci, cj, st.seed + 501 + k);
    if ((h2 & 255) < ((p * 200) >> 8)) {
      const um = ci * c6 + ((((h2 >>> 8) & 127) * c6) >> 7);
      const vm = cj * c6 + ((((h2 >>> 15) & 127) * c6) >> 7);
      const q = k * 64 + 32 + ((h2 >>> 22) & 31);
      const rm = RTAB[q] * 2;
      const am = rm * (5 + ((h2 >>> 27) & 7));
      stamp(st, HT, (um - st.u0) | 0, (vm - st.bV) | 0, rm, IRN[q] >> 1, 4, h2 >>> 31 ? -am : am);
    }
  }
  if (k === 5 && p < 70) {
    // a wrinkle ridge on the mare: a low sinuous welt, a string of small swells
    const h3 = hash(ci, cj, st.seed + 777);
    if ((h3 & 255) < 170) {
      let ur = ci * c6 + ((((h3 >>> 8) & 127) * c6) >> 7);
      let vr = cj * c6 + ((((h3 >>> 15) & 63) * c6) >> 7);
      const lean = ((h3 >>> 21) & 63) - 32;
      const q = 2 * 64 + 20 + ((h3 >>> 27) & 31);
      const rr = RTAB[q];
      const ar = rr * 20;
      const n = 22 + ((h3 >>> 4) & 15);
      let wig = (h3 >>> 12) & 1023;
      for (let b = 0; b < n; b++) {
        stamp(st, HT, (ur - st.u0) | 0, (vr - st.bV) | 0, rr, IRN[q], 4, ar);
        wig = (wig + 37) & 1023;
        ur += (lean + (SIN[wig] >> 9)) * 2;
        vr += 96;
      }
    }
  }
}

// step to the next size class that shows at all, and the cells of it the panel can see
function nextClass(st) {
  const yH = st.yH;
  for (;;) {
    st.bk--;
    if (st.bk < 0 || yH >= H) {
      st.bDone = true;
      return;
    }
    const k = st.bk;
    const lg = 7 + k;
    const rmax = RTAB[k * 64 + 63];
    // the farthest row where this class is as thick as a row
    let yk = yH;
    while (yk < H && st.SV[yk] > rmax) yk++;
    if (yk >= H) continue;
    const ext = (rmax * 205) >> 7;
    const half = ((32 * st.SU[yk]) >> 6) + ext;
    st.bi0 = (st.u0 - half) >> lg;
    st.bi1 = (st.u0 + half) >> lg;
    st.bj0 = (st.bV + st.V[H - 1] - ext) >> lg;
    st.bj1 = (st.bV + st.V[yk] + ext) >> lg;
    st.bci = st.bi0;
    st.bcj = st.bj0;
    return;
  }
}

// start a snapshot of the ground as it lies when the camera is at v
function begin(st, hb, lb, v) {
  hb.fill(0);
  lb.fill(0);
  st.bH = hb;
  st.bL = lb;
  st.bV = v;
  st.bk = NCLS;
  st.bDone = false;
  st.work = 0;
  nextClass(st);
}

// carry the snapshot on, class by class from the largest, until this much of its work is done
function carry(st, need) {
  while (!st.bDone && st.work < need) {
    cell(st, st.bk, st.bci, st.bcj);
    if (++st.bci > st.bi1) {
      st.bci = st.bi0;
      if (++st.bcj > st.bj1) nextClass(st);
    }
  }
  if (st.bDone) st.wTot = st.work;
}

// the province along one row of the coarse grid the shading reads
function pvRow(st, gy) {
  const yH = st.yH;
  let y = gy * 8;
  if (y > H - 1) y = H - 1;
  if (y < yH) y = yH;
  for (let gx = 0; gx < 9; gx++) {
    const x = gx * 8;
    st.PV[gy * 9 + gx] = yH >= H ? 0 : province(st, (st.u0 + (((2 * x - 63) * st.SU[y]) >> 7)) | 0, (st.v0 + st.V[y]) | 0);
  }
}

// light the ground row by row from the Sun's side, write the LEDs if a display is given, and return the mean square level of the lit ones
function shade(st, display) {
  const yH = st.yH;
  const e15 = st.e20 >> 5;
  const e2 = (e15 * e15) >> 15;
  const ce10 = (32768 - (e2 >> 1) + Math.floor(((e2 * e2) >> 15) / 24)) >> 5;
  const se20 = (e15 - Math.floor(((e2 * e15) >> 15) / 6) + Math.floor(((((e2 * e2) >> 15) * e15) >> 15) / 120)) << 5;
  const gain = st.gain;
  const PV = st.PV;
  const two = st.ready === 2;
  const f8 = two ? st.f8 : 0;
  const HA = st.HA;
  const HB = two ? st.HB : st.HA;
  const LA = st.LA;
  const LB = two ? st.LB : st.LA;
  let hr = st.hr;
  let hq = st.hq;
  const limb = st.limb;
  const DR = st.DR;
  let sum = 0;
  let lit = 0;
  for (let y = yH; y < H; y++) {
    const su = st.SU[y];
    const isu = st.ISU[y];
    const mu = st.MU[y];
    // the top three rows of ground are the ones the drooping edge cuts
    const edge = yH > 0 && y - yH < 3;
    const cb = (y - yH) * 256 + st.cov;
    const dE = (su * 9659) >> 16; // the Sun sinks this much from one LED to the next, Q20 rad
    const E0 = st.e20 + ((63 * dE) >> 1);
    const dS = (dE * ce10) >> 10;
    const S0 = se20 + ((63 * dS) >> 1);
    // a shadow's edge is as soft as one LED of the ray's climb
    let soft = ((st.e20 >> 6) * su) >> 12;
    if (soft < 96) soft = 96;
    const ks = Math.floor(65536 / soft);
    // how far the ray climbs from one LED to the next, Q6, and how much less each time as the ground curves away
    let zi = ((E0 >> 6) * su) >> 6;
    const dzi = (dE * su) >> 12;
    let zc = 0;
    let M = -BIG;
    const base = y * W;
    const isv = st.ISV[y] >> 6;
    // the row above is kept for the slope toward the camera
    const t = hq;
    hq = hr;
    hr = t;
    // the ground of this row, between the two snapshots, with one LED more at each end so every LED has two neighbours
    for (let x = 0; x < W; x++) {
      const a = HA[base + x];
      hr[x + 1] = a + (((HB[base + x] - a) * f8) >> 8);
    }
    hr[0] = 2 * hr[1] - hr[2];
    hr[W + 1] = 2 * hr[W] - hr[W - 1];
    if (y === yH) {
      for (let x = 0; x < W + 2; x++) hq[x] = hr[x];
      for (let x = 0; x < W; x++) limb[x] = 0;
    }
    const gy = (y >> 3) * 9;
    const fy = y & 7;
    let p1 = (PV[gy] * (8 - fy) + PV[gy + 9] * fy) >> 3;
    let x = 0;
    for (let gx = 0; gx < 8; gx++) {
      // the province across these eight LEDs: its albedo runs from one end to the other, its tint is the middle's
      const p0 = p1;
      p1 = (PV[gy + gx + 1] * (8 - fy) + PV[gy + gx + 10] * fy) >> 3;
      const a0 = ALBT[p0];
      const da = ALBT[p1] - a0;
      const pm = (p0 + p1) >> 1;
      const tr = TR[pm];
      const tg = TG[pm];
      const tb = TB[pm];
      for (let fx = 0; fx < 8; fx++, x++) {
        const z = hr[x + 1] + (zc >> 6);
        zc += zi;
        zi -= dzi;
        const d = M - z;
        let light = 256;
        if (d <= 0) M = z;
        else if (d >= soft) continue;
        else light = 256 - ((d * ks) >> 8);
        const slope = ((hr[x + 2] - hr[x]) * isu) >> 13; // Q14
        const mu0 = ((S0 - x * dS) >> 4) + ((slope * ce10) >> 8); // the cosine of incidence, Q16
        if (mu0 <= 0) continue;
        let a = (mu0 >> 6) + mu;
        if (a > 4095) a = 4095;
        const B = (((mu0 * RCP[a]) >> 12) * light) >> 8; // Lommel-Seeliger, Q14
        const la = LA[base + x];
        // steep ground is fresher and up to twice as bright: under a high Sun every wall is a bright ring
        const sy = ((hq[x + 1] - hr[x + 1]) * isv) >> 8;
        let steep = (((slope < 0 ? -slope : slope) + (sy < 0 ? -sy : sy)) * 6) >> 8;
        if (steep > 240) steep = 240;
        let al = a0 + ((da * fx) >> 3) + la + (((LB[base + x] - la) * f8) >> 8) + steep;
        if (al > 560) al = 560;
        let idx = (((B * al) >> 8) * gain) >> 12;
        if (idx > 511) {
          idx = 511 + ((idx - 511) >> 3);
          if (idx > 1023) idx = 1023;
        }
        let v = TONE[idx];
        let part = false;
        if (edge) {
          const c = cb - DR[x];
          if (c < 256) {
            if (c <= 0) continue;
            v = (v * c) >> 8;
            part = true;
          }
        }
        if (v > 0) {
          sum += v * v;
          lit++;
          const r = (v * tr) >> 8;
          const g = (v * tg) >> 8;
          const b = (v * tb) >> 8;
          // the Moon's edge shares its row with the sky, and the Earth may stand in the rest of it
          if (part) limb[x] = (r << 16) | (g << 8) | b;
          if (display) display.setPixel(x, y, r, g, b);
        }
      }
    }
  }
  // what the exposure follows. With most of the panel lit it is the mean square level of the lit LEDs, so a plain
  // under a high Sun is as bright as a wall at dawn. With between a fifth and two fifths lit, which is the dawn
  // view, it is the light of the whole panel: as shadows come and go the lit ground gives a little and the panel
  // keeps its level. Below that the lit ground is held at half as much again, and no more
  let n;
  if (lit < 1834) n = (lit * 3) >> 1;
  else if (lit <= 3500) n = 2750;
  else if (lit < 6000) n = 2750 + (((lit - 3500) * 333) >> 8);
  else n = lit;
  if (n < 384) n = 384;
  return Math.floor(sum / n);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 2 ? 2 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 1024);
  const t3 = Math.floor(k3 * 1024);
  const t4 = Math.floor(k4 * 1024);
  st.t2 = Math.floor(k2 * 1024);
  // slow drifts on clocks that do not divide one another
  st.ph1 = (st.ph1 + ms * 91382) >>> 0; // 47 s
  st.ph2 = (st.ph2 + ms * 38009) >>> 0; // 113 s
  st.ph3 = (st.ph3 + ms * 70409) >>> 0; // 61 s
  st.ph4 = (st.ph4 + ms * 44278) >>> 0; // 97 s
  st.ph5 = (st.ph5 + ms * 30899) >>> 0; // 139 s
  const w1 = sinA(st.ph1 >>> 14);
  const w2 = sinA(st.ph2 >>> 14);
  const w3 = sinA(st.ph3 >>> 14);
  const w4 = sinA(st.ph4 >>> 14);
  const w5 = sinA(st.ph5 >>> 14);
  // the Sun's height under the orbit, Q20 rad: 0.4 of a degree to twenty-five degrees, a like step for each quarter turn, and it breathes
  const q2 = (t1 * t1) >> 10;
  const q4 = (q2 * q2) >> 10;
  const eb = 6816 + ((111328 * q2) >> 10) + ((318080 * q4) >> 10);
  let sw = eb >> 1;
  if (sw > 40000) sw = 40000;
  st.e20 = eb + (((sw >> 3) * (w1 * 5 + w2 * 3)) >> 14);
  // altitude: 110 km down to 30 km
  const ab = 1920 + ((5120 * (((1024 - t4) * (1024 - t4)) >> 10)) >> 10);
  st.alt = ab + ((((ab >> 4) * w5) >> 14) >> 1);
  // the knob leans the provinces toward mare or highland, gently near the middle so each quarter turn is another ground
  st.bias = (t3 * (t3 < 0 ? -t3 : t3)) >> 12;
  // the orbit: 1.7 km a second at 30 km, and the clock runs up to 2.4 times as fast from higher up
  const vr = 7130 + (((st.alt - 1920) * 1884) >> 10);
  st.vacc += ms * vr;
  st.v0 = (st.v0 + (st.vacc >> 16)) | 0;
  st.vacc &= 65535;
  // the Earth lies ahead in the plane of the orbit and climbs as fast as the orbit turns; of the turn that hides it only 49 degrees are flown
  st.ehAcc += ms * Math.floor((vr * 41722) / (RM6 + st.alt));
  st.eh += st.ehAcc >> 16;
  st.ehAcc &= 65535;
  if (st.eh >= 8000) st.eh -= 36000;
  // a knob has moved the camera or the ground: the snapshots are of another view, and one is made at once
  let jump = st.ready === 0 || st.bias !== st.sBias;
  if (!jump) {
    const dp = aim(st, w3, w4) - st.sPit;
    const da = st.alt - st.sAlt;
    jump = dp > 256 || dp < -256 || da > st.sAlt >> 6 || -da > st.sAlt >> 6;
  }
  if (jump) {
    layout(st, w3, w4);
    st.vA = st.v0;
    begin(st, st.HA, st.LA, st.vA);
    carry(st, BIG);
    st.ready = 1;
    st.f8 = 0;
    for (let gy = 0; gy < 17; gy++) pvRow(st, gy);
  } else {
    if (st.ready === 1) {
      // the second snapshot, one step ahead, and the third begun
      layout(st, w3, w4);
      st.vB = (st.vA + st.dl) | 0;
      begin(st, st.HB, st.LB, st.vB);
      carry(st, BIG);
      st.ready = 2;
      begin(st, st.HC, st.LC, (st.vB + st.dl) | 0);
    }
    while (((st.v0 - st.vB) | 0) >= 0) {
      // the camera has reached the far snapshot: the one being made takes its place
      carry(st, BIG);
      const h = st.HA;
      const l = st.LA;
      st.HA = st.HB;
      st.LA = st.LB;
      st.HB = st.HC;
      st.LB = st.LC;
      st.HC = h;
      st.LC = l;
      st.vA = st.vB;
      st.vB = st.bV;
      layout(st, w3, w4);
      begin(st, st.HC, st.LC, (st.vB + st.dl) | 0);
    }
    // how far the camera is between the two, and the snapshot being made keeps ahead of that
    const span = (st.vB - st.vA) | 0;
    let f = Math.floor(((((st.v0 - st.vA) | 0) * 65536 + st.vacc) / (span * 256)));
    if (f > 255) f = 255;
    st.f8 = f;
    carry(st, (st.wTot * (f + 24 > 256 ? 256 : f + 24)) >> 8);
    st.pvn = st.pvn + 1 === 17 ? 0 : st.pvn + 1;
    pvRow(st, st.pvn);
  }
  if (st.first) {
    st.first = false;
    // meter the scene before the first frame
    st.gain = 700;
    for (let n = 0; n < 5; n++) meter(st, shade(st, null), 1000);
  }
  st.ms = ms;
  st.fresh = true;
}

// the exposure follows the mean square level of the lit LEDs: a few bright slopes are not burned out to lift a dark plain.
// A high Sun is metered lower, as a camera stops down at noon: from four degrees up the level falls, to two thirds at twenty-five,
// so a plain under a high Sun is a grey with room above it for rings and rays
function meter(st, sq, ms) {
  const target = 22528 - ((12400 * ss((((st.e20 - 73000) >> 10) * 23) >> 3)) >> 10);
  let g = st.gain;
  if (ms >= 1000) {
    let r = sq < 1 ? 262144 : Math.floor((target * 4096) / sq);
    if (r > 262144) r = 262144;
    g = (g * isqrt(r * 4096)) >> 12;
  } else {
    let err = (target - sq) >> 3;
    if (err < -2816) err = -2816;
    g += (((g * err) >> 8) * ms) >> 14;
  }
  st.gain = g < 24 ? 24 : g > 6000 ? 6000 : g;
}

// the Earth over the Moon's edge: a disc 1.9 degrees across, half of it lit from the Sun's side, cut by the edge it rises behind.
// Sixteen points to an LED, so it climbs without stepping
function earth(st, display) {
  const eh = st.eh;
  if (eh < -900 || eh > 7600) return;
  const yH = st.yH;
  const target = st.dip - eh - st.sPit;
  let yc;
  if (target < PSI[0]) {
    yc = -Math.floor(((PSI[0] - target) << 8) / (PSI[1] - PSI[0]));
    if (yc < -1024) return;
  } else {
    let y0 = 0;
    while (y0 < H - 2 && PSI[y0 + 1] <= target) y0++;
    yc = (y0 << 8) + Math.floor(((target - PSI[y0]) << 8) / (PSI[y0 + 1] - PSI[y0]));
  }
  yc += 128;
  const xc = st.ex;
  const yr = yc < 0 ? 0 : yc >> 8 > H - 1 ? H - 1 : yc >> 8;
  // 0.0166 rad of radius, in LEDs across and, a little more, in LEDs up the panel
  const rx = Math.floor(1112000 / NINV[yr]);
  const ry = Math.floor((rx * 2383) / NINV[yr]);
  const irx = Math.floor(262144 / rx);
  const iry = Math.floor(262144 / ry);
  // the lit half leans up as the Sun climbs
  const tau = ((st.e20 >> 4) * 2608) >> 12;
  const cT = cosA(tau);
  const sT = sinA(tau);
  const line = (yH << 8) + 128 - st.cov;
  let ya = (yc - ry - 128) >> 8;
  let yb = (yc + ry + 128) >> 8;
  let xa = (xc - rx - 128) >> 8;
  let xb = (xc + rx + 128) >> 8;
  if (ya < 0) ya = 0;
  if (yb > yH + 2) yb = yH + 2;
  if (yb > H - 1) yb = H - 1;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      let acc = 0;
      const lx = line + st.DR[x];
      for (let j = 0; j < 4; j++) {
        const yy = (y << 8) + j * 64 - 96;
        if (yy >= lx) break;
        const py = ((yy - yc) * iry) >> 8;
        for (let i = 0; i < 4; i++) {
          const px = (((x << 8) + i * 64 - 96 - xc) * irx) >> 8;
          if (px * px + py * py >= 1048576) continue;
          let q = ((-px * cT - py * sT) >> 14) * 8;
          if (q <= 0) continue;
          if (q > 1024) q = 1024;
          acc += q;
        }
      }
      if (acc === 0) continue;
      const v = (acc * 235) >> 14;
      let r = (v * 176) >> 8;
      let g = (v * 212) >> 8;
      let b = v;
      if ((y << 8) + 128 > lx) {
        const c = st.limb[x];
        r += c >> 16;
        g += (c >> 8) & 255;
        b += c & 255;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const sq = shade(st, display);
  earth(st, display);
  // the meter reads the frame it has just shown, once
  if (st.fresh) {
    st.fresh = false;
    meter(st, sq, st.ms);
  }
}
