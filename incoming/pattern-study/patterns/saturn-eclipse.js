// ===== Patternflow pattern =====
// Title:   Saturn Eclipse
// Family:  contrejour
// Idea:    Saturn seen from its own shadow with the Sun straight behind it, a black planet with a thin lit rim and rings that glow only where they are thin, so the dense B ring goes dark and the Cassini Division and the C ring light up, the planet's shadow cuts the near rings, and the rings turn at the Kepler rate under bright spokes and the rare flash of an impact.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the view Cassini took of Saturn in eclipse on 15 September 2006, with the Sun behind the planet and the rings lit by forward scattering (from memory, not checked); ring radii, the Cassini Division, the Encke gap, the F ring and the optical depths are from memory and rounded; brightness of a backlit ring is optical depth over the sine of the tilt times its own exponential, the shadow is the planet's cylinder cut by the ring plane, the clock turns each radius at the Kepler rate; original, pattern round 393
// Round:   393
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Phase=0..4, Density=-1..1, Roll=-1..1
//
// Knob 1: Tilt. How far the rings are opened to you. At -1 they are seen nearly edge on, a thin line through the planet where only the faint rings glow; at 0 they open about fifteen degrees; at 1 they are wide ellipses and the dense B ring starts to glow.
// Knob 2: Phase. How far the Sun is from straight behind the planet. At 0 it is exactly behind, the planet is black, the shadow covers the near rings and the rim is a thin even line; at 2 a thin crescent shows and the shadow has slid; at 4 the crescent is fat and the shadow lets the near rings cross the planet.
// Knob 3: Density. How much ring material there is. At -1 the rings are thin and it is the dense B ring that glows; at 0 the B ring is dark and the A and C rings and the Cassini Division glow; at 1 only the thinnest parts glow and the A ring goes dark too.
// Knob 4: Roll. Which way the system is turned in the frame. At -1 the rings run across the panel at about thirty five degrees from the horizontal; at 0 they run from top to bottom; at 1 they lean the other way.

const W = 64;
const H = 128;
const R8 = 176; // the planet's radius in eighths of an LED
const R2 = R8 * R8;
const NIDX = 2048;
const IMIN = 140;
const IMAX = 1010;
const NTX = 64; // radial rows of the ring texture
const NCL = 8; // clouds kept: spokes and impacts
const LAYT = 24000; // life of one texture layer, ms
const HZ = 660; // from here out only the thin E and G ring haze is left, drawn without texture
const NCM = 128; // buckets of eight in the radial map of where the clouds are
const RSEED = 4417;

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

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of a ratio q/256, in steps of a 1024 turn, from 0 to 128, found by walking the sine table
const ATN = new Int32Array(257);
(function () {
  let j = 0;
  for (let q = 0; q <= 256; q++) {
    while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
    let k = j;
    if (j < 128) {
      const e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
      const e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q24, so that a ratio is one multiply
const RCP = new Int32Array(520);
for (let i = 1; i < 520; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (u, v) in steps of a 1024 turn
function atan2q(v, u) {
  const ax = u < 0 ? -u : u;
  const ay = v < 0 ? -v : v;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

// brightness of a backlit ring by its slant optical depth x (Q6): x e^-x, its peak made 255
const GT = new Int32Array(1024);
(function () {
  const E = new Int32Array(1024);
  E[0] = 32768;
  for (let i = 0; i < 1023; i++) E[i + 1] = (E[i] * 32260) >> 15;
  let peak = 0;
  for (let i = 0; i < 1024; i++) if (i * E[i] > peak) peak = i * E[i];
  const unit = Math.floor(peak / 190);
  for (let i = 0; i < 1024; i++) {
    const g = Math.floor((i * E[i]) / unit);
    GT[i] = g > 190 ? 190 : g;
  }
})();

// ring structure: knots of ratio to the planet's radius (thousandths) and optical depth (Q10)
const KN = [
  1100, 0, 1140, 12, 1236, 26,
  1238, 40, 1288, 80, 1296, 260, 1304, 90, 1400, 100, 1447, 110, 1452, 12, 1458, 115, 1527, 150,
  1528, 420, 1600, 650, 1640, 1000, 1700, 1700, 1760, 2300, 1830, 2800, 1951, 3300,
  1953, 300, 1960, 120, 2000, 100, 2020, 160,
  2027, 480, 2100, 520, 2150, 600, 2212, 700, 2214, 20, 2220, 20, 2222, 700, 2262, 820, 2268, 780,
  2270, 4, 2300, 6, 2310, 150, 2326, 380, 2342, 150, 2352, 30, 2480, 16, 2700, 8, 2740, 8, 2760, 34, 2860, 34, 2890, 8, 3000, 4, 3080, 0,
];
function tauBase(rm) {
  const n = KN.length / 2;
  if (rm <= KN[0]) return 0;
  for (let i = 0; i + 1 < n; i++) {
    const x0 = KN[2 * i];
    const x1 = KN[2 * i + 2];
    if (rm < x1) {
      const y0 = KN[2 * i + 1];
      const y1 = KN[2 * i + 3];
      return y0 + ((((y1 - y0) * (rm - x0)) / (x1 - x0)) | 0);
    }
  }
  return 0;
}
// a 1-D value noise, 0 to 255, with lattice spacing sp (thousandths)
function vn1(x, sp, seed) {
  const i = Math.floor(x / sp);
  const f = Math.floor(((x - i * sp) * 256) / sp);
  const s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const a = hash(i, 5, seed) & 255;
  const b = hash(i + 1, 5, seed) & 255;
  return a + (((b - a) * s) >> 8);
}
function tauAt(rm) {
  let t = tauBase(rm);
  if (t === 0) return 0;
  const m = 256 + ((vn1(rm, 61, RSEED) - 128) * 70 >> 7) + ((vn1(rm, 23, RSEED + 1) - 128) * 40 >> 7);
  t = (t * m) >> 8;
  return t < 0 ? 0 : t > 8191 ? 8191 : t;
}

// the ring's optical depth by r squared / 256, blurred about half an LED
const TAU = new Int32Array(NIDX);
const SQS = new Int32Array(NIDX);
const OMQ = new Int32Array(NTX);
(function () {
  for (let i = 0; i < NIDX; i++) {
    const rq3 = isqrt(i * 256 + 128);
    const rm = Math.floor((rq3 * 1000) / 176);
    SQS[i] = isqrt(Math.max(0, i * 256 + 128 - R2));
    if (i >= IMIN - 20 && i < IMAX + 20) {
      let s = 0;
      for (let j = -4; j <= 4; j++) s += tauAt(rm + j * 5);
      TAU[i] = Math.floor(s / 9);
    }
  }
  for (let k = 0; k < NTX; k++) {
    const rq3 = isqrt((IMIN + 8 * k + 4) * 256 + 128);
    const x = Math.floor((rq3 * 1000) / 176);
    const denom = x * isqrt(x * 1000);
    OMQ[k] = Math.floor(50000000000 / denom);
  }
})();

// the tint of each radius, Q8 factors on red, green and blue: the C ring greyer, the B ring copper, the Cassini Division rosy, the A ring pale gold
const TNK = [1100, 270, 250, 330, 1500, 250, 250, 300, 1530, 256, 215, 150, 1900, 256, 200, 120, 1950, 256, 235, 190, 2030, 256, 235, 200, 2100, 256, 246, 210, 2270, 256, 250, 220, 2330, 256, 256, 256, 2400, 256, 256, 256];
const TNR = new Int32Array(NIDX);
const TNG = new Int32Array(NIDX);
const TNB = new Int32Array(NIDX);
(function () {
  const n = TNK.length / 4;
  for (let i = IMIN - 20; i < IMAX + 20; i++) {
    const rm = Math.floor((isqrt(i * 256 + 128) * 1000) / 176);
    let k = 0;
    while (k + 2 < n && rm >= TNK[4 * (k + 1)]) k++;
    const x0 = TNK[4 * k];
    const x1 = TNK[4 * k + 4];
    let f = Math.floor(((rm - x0) * 256) / (x1 - x0));
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    TNR[i] = TNK[4 * k + 1] + (((TNK[4 * k + 5] - TNK[4 * k + 1]) * f) >> 8);
    TNG[i] = TNK[4 * k + 2] + (((TNK[4 * k + 6] - TNK[4 * k + 2]) * f) >> 8);
    TNB[i] = TNK[4 * k + 3] + (((TNK[4 * k + 7] - TNK[4 * k + 3]) * f) >> 8);
  }
})();

// the colour ramps
const RR = new Int32Array(256);
const RG = new Int32Array(256);
const RB = new Int32Array(256);
const PR = new Int32Array(256);
const PG = new Int32Array(256);
const PB = new Int32Array(256);
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
ramp(RR, RG, RB, [0, 28, 70, 120, 170, 215, 255], [0, 46, 135, 205, 244, 255, 255], [0, 10, 64, 140, 196, 226, 244], [0, 0, 12, 58, 118, 170, 214]);
ramp(PR, PG, PB, [0, 40, 110, 190, 255], [0, 70, 200, 255, 255], [0, 40, 150, 230, 250], [0, 8, 50, 150, 215]);

// the planet: its depth z by r squared / 64, and the glow past its edge
const ZT = new Int32Array(R2 / 64 + 2);
const GLN = 700;
const GLW = new Int32Array(GLN);
(function () {
  for (let i = 0; i < ZT.length; i++) ZT[i] = isqrt(Math.max(0, R2 - i * 64 - 32));
  for (let i = 0; i < GLN; i++) {
    const d = isqrt(i * 64 + 32) - R8; // eighths of an LED past the limb
    GLW[i] = d < 0 ? 0 : Math.floor((255 * 80) / (80 + d * d));
  }
})();

// a tiling value noise over nxt by nyt cells, lattice spacing 1 << lgx by 1 << lgy, 0 to 255
function octg(nxt, nyt, lgx, lgy, seed, x, y) {
  const nx = nxt >> lgx;
  const ny = nyt >> lgy;
  const ix = x >> lgx;
  const iy = y >> lgy;
  const fx = (x & ((1 << lgx) - 1)) << (8 - lgx);
  const fy = (y & ((1 << lgy) - 1)) << (8 - lgy);
  const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const jx = (ix + 1) & (nx - 1);
  const jy = (iy + 1) & (ny - 1);
  const a = hash(ix, iy, seed) & 255;
  const b = hash(jx, iy, seed) & 255;
  const c = hash(ix, jy, seed) & 255;
  const d = hash(jx, jy, seed) & 255;
  const p = a + (((b - a) * sx) >> 8);
  const q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}
// the ring's streaks, 256 steps round and 64 radial rows, and its broad blotches, 64 steps round and 64 rows
const TX = new Uint8Array(NTX * 256);
const TL = new Uint8Array(NTX * 64);
(function () {
  for (let y = 0; y < NTX; y++) {
    for (let x = 0; x < 256; x++) {
      let v = (octg(256, NTX, 6, 0, RSEED + 10, x, y) * 110 + octg(256, NTX, 5, 1, RSEED + 11, x, y) * 90 + octg(256, NTX, 3, 0, RSEED + 12, x, y) * 56) >> 8;
      v = 128 + (((v - 128) * 380) >> 8);
      TX[y * 256 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    for (let x = 0; x < 64; x++) {
      let v = (octg(64, NTX, 4, 3, RSEED + 20, x, y) * 170 + octg(64, NTX, 3, 2, RSEED + 21, x, y) * 86) >> 8;
      v = 128 + (((v - 128) * 420) >> 8);
      TL[y * 64 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
})();

// three small moons at the F ring and beyond: ratio to the planet's radius in thousandths, and their Kepler rate in steps a millisecond (Q20)
const MRM = [2318, 2352, 2510];
const MQ3 = new Int32Array(3);
const MOM = new Int32Array(3);
const MIX = new Int32Array(3);
(function () {
  for (let m = 0; m < 3; m++) {
    MQ3[m] = Math.floor((MRM[m] * 176) / 1000);
    MOM[m] = Math.floor(50000000000 / (MRM[m] * isqrt(MRM[m] * 1000)));
    MIX[m] = (MQ3[m] * MQ3[m]) >> 8;
  }
})();
// the soft round dot of a moon by squared distance / 16 in eighths of an LED
const MG = new Int32Array(80);
for (let i = 0; i < 80; i++) MG[i] = Math.floor((255 * 9) / (9 + i * i));

// a raised cosine over 64 steps
const BUMP = new Int32Array(64);
for (let i = 0; i < 64; i++) BUMP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    nextEp: 0, ep: 0,
    dT: 0, dR: 0, dA: 0, psi: 0, dcx: 0, dcy: 0, dz: 0, dx: 0,
    tdT: 0, tdR: 0, tdA: 0, tpsi: 0, tdcx: 0, tdcy: 0, tdz: 0, tdx: 0,
    nextCl: 0, ci: 0,
    clOn: new Int32Array(NCL), clT: new Int32Array(NCL), clIc: new Int32Array(NCL), clWi: new Int32Array(NCL),
    clTh: new Int32Array(NCL), clWt: new Int32Array(NCL), clAmp: new Int32Array(NCL), clLife: new Int32Array(NCL),
    // per frame, from update
    zm: 256, sT: 0, cT: 0, cR: 0, sR: 0, inv: 0, ob: 256, rmaxb: 0, sA: 0, cA: 0, cP: 0, sP: 0, aS: 0, bS: 0, sc: 0, gain: 256,
    cx8: 256, cy8: 512,
    w0: 256, w1: 0, to0: 0, to1: 0, ro0: 0, ro1: 0,
    om: new Int32Array(NTX), s0: new Int32Array(NTX), s1: new Int32Array(NTX), b0: new Int32Array(NTX), b1: new Int32Array(NTX), cm: new Uint8Array(NCM), ph1: 0, ph2: 0, ph3: 0,
    mth: new Int32Array(3), mx: new Int32Array(3), my: new Int32Array(3), mv: new Int32Array(3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let m = 0; m < 3; m++) st.mth[m] = hash(m, 9, st.seed) & 1023;
  st.built = true;
}

function spawn(st, t, kind) {
  const e = st.ci;
  st.ci = e + 1 === NCL ? 0 : e + 1;
  const h = hash(st.ep + e * 7, t & 0xffff, st.seed);
  st.clOn[e] = 1;
  st.clT[e] = t | 0;
  if (kind === 0) {
    st.clIc[e] = 310 + (h % 120);
    st.clWi[e] = 18 + ((h >>> 8) % 26);
    st.clTh[e] = (h >>> 14) & 1023;
    st.clWt[e] = 3 + ((h >>> 24) % 4);
    st.clAmp[e] = 110 + ((h >>> 5) & 63);
    st.clLife[e] = 14000 + ((h >>> 12) % 12000);
  } else {
    st.clIc[e] = 500 + (h % 110);
    st.clWi[e] = 3 + ((h >>> 8) % 4);
    st.clTh[e] = (h >>> 14) & 1023;
    st.clWt[e] = 2 + ((h >>> 24) % 3);
    st.clAmp[e] = 255;
    st.clLife[e] = 16000 + ((h >>> 12) % 9000);
  }
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  st.tdT = ((h & 255) - 128) * 48; // a8 of a turn: about +-8 degrees
  st.tdR = (((h >>> 8) & 255) - 128) * 110;
  st.tdA = (((h >>> 16) & 255) - 128) * 60;
  st.tpsi = st.tpsi + ((((h >>> 24) & 255) - 128) * 1100);
  // a whole number of turns changes nothing but keeps the sums small
  if (st.tpsi >= 524288 && st.psi >= 524288) {
    st.tpsi -= 524288;
    st.psi -= 524288;
  } else if (st.tpsi < -524288 && st.psi < -524288) {
    st.tpsi += 524288;
    st.psi += 524288;
  }
  const h2 = hash(st.ep, 78, st.seed);
  st.tdcx = ((h2 & 255) - 128) * 12;
  st.tdcy = (((h2 >>> 8) & 255) - 128) * 12;
  st.tdz = (((h2 >>> 16) & 255) - 128) * 56 >> 7;
  st.tdx = (((h2 >>> 24) & 255) - 128) * 90 >> 7;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.nextEp = (t + 8000) >>> 0;
    st.tpsi = (hash(1, 2, st.seed) & 1023) * 256;
    pickEpoch(st);
    st.dT = st.tdT;
    st.dR = st.tdR;
    st.dA = st.tdA;
    st.psi = st.tpsi;
    st.dcx = st.tdcx;
    st.dcy = st.tdcy;
    st.dz = st.tdz;
    st.dx = st.tdx;
    st.nextCl = (t + 2500) >>> 0;
    spawn(st, t - 3000, 0);
    spawn(st, t - 1500, 0);
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.dT += (((st.tdT - st.dT) * ms) / 3500) | 0;
    st.dR += (((st.tdR - st.dR) * ms) / 3500) | 0;
    st.dA += (((st.tdA - st.dA) * ms) / 3500) | 0;
    st.psi += (((st.tpsi - st.psi) * ms) / 4000) | 0;
    st.dcx += (((st.tdcx - st.dcx) * ms) / 3500) | 0;
    st.dcy += (((st.tdcy - st.dcy) * ms) / 3500) | 0;
    st.dz += (((st.tdz - st.dz) * ms) / 3500) | 0;
    st.dx += (((st.tdx - st.dx) * ms) / 3500) | 0;
  }
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 7000 + (hash(st.ep, 79, st.seed) % 8000)) >>> 0;
  }
  if (((t - st.nextCl) | 0) >= 0) {
    const h = hash(st.ep, st.ci + 5, st.seed + t);
    if ((h & 7) === 0) spawn(st, t, 1);
    else spawn(st, t, 0);
    st.nextCl = (t + 2500 + (h % 6000)) >>> 0;
  }
  // the camera: tilt, roll and the Sun's phase and bearing
  let tA = 2200 + (((st.k1s + 4096) * 17500) >> 13) + st.dT; // 3 to 27 degrees
  if (tA < 1500) tA = 1500;
  const rA = 65536 + (((st.k4s * 40000) >> 12)) + st.dR; // roll about the vertical
  let aA = 1500 + st.k2s * 8 + st.dA; // 2 to 47 degrees
  if (aA < 600) aA = 600;
  st.sT = sinA(tA);
  st.cT = cosA(tA);
  st.cR = cosA(rA);
  st.sR = sinA(rA);
  st.sA = sinA(aA);
  st.cA = cosA(aA);
  st.cP = cosA(st.psi >> 0);
  st.sP = sinA(st.psi >> 0);
  st.inv = Math.floor(67108864 / st.sT);
  st.rmaxb = (540 * st.sT) >> 14;
  const hq = 231 + ((((st.sT * st.sT) >> 14) * 27) >> 14);
  st.ob = Math.floor(65536 / hq);
  st.aS = (st.sA * st.cP) >> 14;
  st.bS = ((((st.sA * st.sP) >> 14) * st.sT) >> 14) - ((st.cT * st.cA) >> 14);
  // density over the sine of the tilt, Q8 (so that x is Q6: tau Q10 * sc >> 12)
  let dn;
  const k3q = st.k3s; // Q12
  if (k3q < -2048) dn = 64 + (((k3q + 4096) * 64) >> 11);
  else if (k3q < 0) dn = 128 + (((k3q + 2048) * 128) >> 11);
  else if (k3q < 2048) dn = 256 + ((k3q * 256) >> 11);
  else dn = 512 + (((k3q - 2048) * 512) >> 11);
  st.sc = Math.floor((dn * 16384) / st.sT);
  st.gain = ((340 - (aA >> 7)) * (256 + st.dx)) >> 8;
  st.zm = 256 + st.dz;
  st.cx8 = 256 + (st.dcx >> 4);
  st.cy8 = 512 + (st.dcy >> 4);
  // the two texture layers
  const a0 = t % LAYT;
  const a1 = (t + LAYT / 2) % LAYT;
  const n0 = Math.floor(t / LAYT);
  const n1 = Math.floor((t + LAYT / 2) / LAYT);
  st.w0 = (16384 - SIN[((((a0 * 699) >> 14) + 256) & 1023)]) >> 7;
  st.w1 = 256 - st.w0;
  const h0 = hash(n0, 3, st.seed);
  const h1 = hash(n1, 4, st.seed);
  st.to0 = h0 & 1023;
  st.ro0 = (h0 >>> 10) & 63;
  st.to1 = h1 & 1023;
  st.ro1 = (h1 >>> 10) & 63;
  // how far each radial row of texture has sheared, with the layer's own offset, for the streaks (s) and the blotches (b)
  for (let k = 0; k < NTX; k++) {
    st.om[k] = OMQ[k];
    st.s0[k] = ((OMQ[k] * a0) >> 20) + st.to0;
    st.s1[k] = ((OMQ[k] * a1) >> 20) + st.to1;
    st.b0[k] = ((OMQ[k] * a0) >> 23) + st.to0;
    st.b1[k] = ((OMQ[k] * a1) >> 23) + st.to1;
  }
  // three slow brightness waves that turn round the rings, a two-armed spiral, a three-armed one and a lopsidedness
  st.ph1 = Math.imul(20260, t) >>> 20;
  st.ph2 = Math.imul(12960, t) >>> 20;
  st.ph3 = Math.imul(8200, t) >>> 20;
  // the moons: where each is on its orbit, whether the planet hides it or its shadow darkens it
  for (let m = 0; m < 3; m++) {
    const th = (st.mth[m] + (Math.imul(MOM[m], t) >>> 20)) & 1023;
    const u = (MQ3[m] * SIN[(th + 256) & 1023]) >> 14;
    const v = (MQ3[m] * SIN[th]) >> 14;
    const b = (v * st.sT) >> 14;
    const bp = (b * st.ob) >> 8;
    let vis = 255;
    if (b < 0 && u * u + bp * bp < R2) vis = 0;
    const pp = (st.aS * u + st.bS * v) >> 14;
    if (-pp - SQS[MIX[m]] > 4) vis = 0;
    st.mx[m] = st.cx8 + ((((u * st.cR - b * st.sR) >> 14) * st.zm) >> 8);
    st.my[m] = st.cy8 + ((((u * st.sR + b * st.cR) >> 14) * st.zm) >> 8);
    st.mv[m] = vis;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const cT = st.cT;
  const cR = st.cR;
  const sR = st.sR;
  const inv = st.inv;
  const ob = st.ob;
  const rmaxb = st.rmaxb;
  const sc = st.sc;
  const gain = st.gain;
  const cP = st.cP;
  const sP = st.sP;
  const sA = st.sA;
  const cA = st.cA;
  const aS = st.aS;
  const bS = st.bS;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const zi = Math.floor(65536 / st.zm);
  const Xl0 = ((4 - cx8) * zi) >> 3;
  const dA = zi * cR;
  const dB = -zi * sR;
  const w0 = st.w0;
  const w1 = st.w1;
  const t = st.tms;
  // active clouds
  const ncl = [];
  for (let c = 0; c < NCL; c++) {
    if (!st.clOn[c]) continue;
    const age = (t - st.clT[c]) | 0;
    if (age < 0 || age >= st.clLife[c]) {
      st.clOn[c] = 0;
      continue;
    }
    let e = age < 400 ? Math.floor((age * 256) / 400) : Math.floor(((st.clLife[c] - age) * 256) / (st.clLife[c] - 400));
    e = (e * e) >> 8;
    ncl.push(c, age, (st.clAmp[c] * e) >> 8);
  }
  // which radial buckets of eight each live cloud reaches
  const cm = st.cm;
  cm.fill(0);
  for (let j = 0; j * 3 < ncl.length; j++) {
    const ci = ncl[j * 3];
    let b0 = (st.clIc[ci] - st.clWi[ci] + 1 - IMIN) >> 3;
    let b1 = (st.clIc[ci] + st.clWi[ci] - 1 - IMIN) >> 3;
    b0 = b0 < 0 ? 0 : b0;
    b1 = b1 > NCM - 1 ? NCM - 1 : b1;
    for (let q = b0; q <= b1; q++) cm[q] |= 1 << j;
  }
  for (let y = 0; y < H; y++) {
    // the ring-plane frame, turned and zoomed, found for the row's first LED and then stepped
    const Yl = ((y * 8 + 4 - cy8) * zi) >> 3;
    let A = Xl0 * cR + Yl * sR;
    let B = Yl * cR - Xl0 * sR;
    const mrow = [0, 0, 0];
    let anyMoon = 0;
    for (let m = 0; m < 3; m++) {
      const dy = y * 8 + 4 - st.my[m];
      if (st.mv[m] > 0 && dy > -40 && dy < 40) {
        mrow[m] = 1;
        anyMoon = 1;
      }
    }
    for (let x = 0; x < W; x++) {
      const a = A >> 19;
      const b = B >> 19;
      A += dA;
      B += dB;
      const bp = (b * ob) >> 8;
      const pr2 = a * a + bp * bp;
      const inDisk = pr2 < R2;
      let r = 0;
      let g = 0;
      let bl = 0;
      let ringL = 0;
      let tr = 256;
      let tg = 256;
      let tb = 256;
      const ab = b < 0 ? -b : b;
      if (ab <= rmaxb && !(inDisk && b < 0)) {
        const v = (b * inv) >> 12;
        const r2 = a * a + v * v;
        const idx = r2 >> 8;
        if (idx >= IMIN && idx < IMAX) {
          const tau = TAU[idx];
          if (tau > 0) {
            let xq = (tau * sc) >> 12;
            if (xq > 1023) xq = 1023;
            const gv = GT[xq];
            // the planet's shadow on the ring plane, not worked out for the haze
            let sh = 256;
            if (idx < HZ) {
              const p = (aS * a + bS * v) >> 14;
              const m = -p - SQS[idx];
              sh = 128 - m * 32;
              sh = sh > 256 ? 256 : sh < 14 ? 14 : sh;
            }
            let L = gv;
            if (idx < HZ && gv >= 48 && sh > 40) {
              // the streaks, two layers shearing at the Kepler rate of their radius
              const th = atan2q(v, a);
              const k = idx - IMIN >= NTX * 8 ? NTX - 1 : (idx - IMIN) >> 3;
              const om = st.om[k];
              let tt = (th - st.s0[k]) & 1023;
              let col = tt >> 2;
              let f = (tt & 3) << 6;
              let row = ((k + st.ro0) & 63) * 256;
              let t0 = TX[row + col];
              t0 += ((TX[row + ((col + 1) & 255)] - t0) * f) >> 8;
              tt = (th - st.s1[k]) & 1023;
              col = tt >> 2;
              f = (tt & 3) << 6;
              row = ((k + st.ro1) & 63) * 256;
              let t1 = TX[row + col];
              t1 += ((TX[row + ((col + 1) & 255)] - t1) * f) >> 8;
              const tv = (t0 * w0 + t1 * w1) >> 8;
              // the broad blotches, two layers like the streaks but shearing at a tenth of the rate
              tt = (th - st.b0[k]) & 1023;
              row = ((k + st.ro0) & 63) * 64;
              col = tt >> 4;
              f = (tt & 15) << 4;
              let l0 = TL[row + col];
              l0 += ((TL[row + ((col + 1) & 63)] - l0) * f) >> 8;
              tt = (th - st.b1[k]) & 1023;
              row = ((k + st.ro1) & 63) * 64;
              col = tt >> 4;
              f = (tt & 15) << 4;
              let l1 = TL[row + col];
              l1 += ((TL[row + ((col + 1) & 63)] - l1) * f) >> 8;
              const lv = (l0 * w0 + l1 * w1) >> 8;
              const mt = 256 + (((tv - 128) * 130) >> 7);
              L = (((gv * mt) >> 8) * (256 + (((lv - 128) * 170) >> 7))) >> 8;
              // spokes and impacts
              const mk = cm[(idx - IMIN) >> 3];
              for (let j = 0; mk !== 0 && j * 3 < ncl.length; j++) {
                if ((mk & (1 << j)) === 0) continue;
                const c = j * 3;
                const ci = ncl[c];
                const d = idx - st.clIc[ci];
                const wi = st.clWi[ci];
                if (d >= wi || -d >= wi) continue;
                const ph = th - ((om * ncl[c + 1]) >> 20) - st.clTh[ci];
                let dth = ((ph + 512) & 1023) - 512;
                if (dth < 0) dth = -dth;
                const wt = st.clWt[ci];
                if (dth >= wt) continue;
                const br = BUMP[((d < 0 ? -d : d) * 64 / wi) | 0];
                const bt = BUMP[((dth * 64) / wt) | 0];
                L += (((ncl[c + 2] * br) >> 8) * bt) >> 8;
              }
              const az = 256 + ((SIN[((th << 1) - (idx >> 1) - st.ph1) & 1023] * 56 + SIN[(th * 3 + (idx >> 2) - st.ph2) & 1023] * 40 + SIN[(th - st.ph3) & 1023] * 30) >> 14);
              L = (L * az) >> 8;
            }
            L = (((L * gain) >> 8) * sh) >> 8;
            ringL = L > 255 ? 255 : L;
            if (idx < HZ) {
              tr = TNR[idx];
              tg = TNG[idx];
              tb = TNB[idx];
            }
          }
        }
      }
      if (inDisk) {
        const z = ZT[pr2 >> 6];
        // deep in the disk and away from the Sun's side nothing is lit, so the sums are skipped
        if (z < 20 || cA * z < sA * (R8 + 4)) {
          const tp = (a * cP + bp * sP) >> 14;
          const li = (sA * tp - cA * z) >> 14;
          let lb = li > 0 ? (li * 1400) >> 8 : 0;
          if (z < 20) {
            let dw = (tp * 93) >> 6;
            dw = dw > 256 ? 256 : dw < -256 ? -256 : dw;
            const e = (((20 - z) * 12) * (96 + ((dw + 256) >> 2))) >> 8;
            if (e > lb) lb = e;
          }
          if (lb > 0) {
            lb = lb > 255 ? 255 : lb;
            r += PR[lb];
            g += PG[lb];
            bl += PB[lb];
          }
        }
      } else {
        const di = pr2 >> 6;
        if (di < GLN) {
          const tp = (a * cP + bp * sP) >> 14;
          let dw = (tp * 93) >> 6;
          dw = dw > 256 ? 256 : dw < -256 ? -256 : dw;
          const gw = (GLW[di] * (96 + ((dw + 256) >> 2))) >> 8;
          const q = gw > 255 ? 255 : gw;
          r += PR[q];
          g += PG[q];
          bl += PB[q];
        }
      }
      if (ringL > 0) {
        r += (RR[ringL] * tr) >> 8;
        g += (RG[ringL] * tg) >> 8;
        bl += (RB[ringL] * tb) >> 8;
      }
      for (let m = 0; anyMoon && m < 3; m++) {
        if (!mrow[m]) continue;
        const dx = x * 8 + 4 - st.mx[m];
        if (dx <= -40 || dx >= 40) continue;
        const dy = y * 8 + 4 - st.my[m];
        const q = (dx * dx + dy * dy) >> 4;
        if (q >= 80) continue;
        const lv = MG[q];
        r += RR[lv];
        g += RG[lv];
        bl += RB[lv];
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
