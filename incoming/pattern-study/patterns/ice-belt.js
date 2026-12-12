// ===== Patternflow pattern =====
// Title:   Ice Belt
// Family:  icebelt
// Idea:    An ocean planet tipped seventy degrees on its side, seen from a ship that keeps pace with it round its sun. Its poles take turns under a sun that never sets, while the equator, which sees the sun only edge on at the solstices, keeps a belt of sea ice all year; each winter the ice runs out from the belt over the dark hemisphere and snow covers its islands, each summer it melts back to ponds and open water, and no two years go quite the same way, all of it worked out band by band from the sunlight each latitude gets.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: energy balance climate models (Budyko, 1969; Sellers, 1969; North and Coakley, 1979), the sea ice of Wagner and Eisenman (2015), whose stored heat goes below zero as ice and whose surface cools by conduction through it, and the ice belts such models give a planet with an obliquity past about 55 degrees (Rose, Cronin and Bitz, 2017), all from memory and not checked; the planet, its islands, its winds and its colours are made up; the daily mean sunlight of each band is summed over 64 hour angles, the bands share heat through the water by diffusion in the sine of latitude, and the weather is three Legendre shapes whose amplitudes wander as red noise; original, pattern round 426
// Round:   426
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Flux=0..4, Phase=-1..1, Depth=-1..1
//
// Knob 1: Tilt. The obliquity. At -1 the axis leans 12 degrees and the ice keeps to two caps round the poles that hardly move with the seasons; at 0 it leans 70 degrees and the ice gathers in a belt round the equator while the poles take turns to thaw; at 1 it lies on its side and each pole spends half the year in sunlight and half in the dark.
// Knob 2: Flux. The sunlight, 85 to 115 percent of what the opening gets. At 0 the sea freezes nearly to the poles; at 2 the belt covers about two thirds of the planet; at 3 it no longer lasts the year and the ice follows the winter from pole to pole; at 4 a quarter of the sea freezes, and only in winter.
// Knob 3: Phase. Where the sun stands from the ship. At -1 it is almost behind you and the whole disc is lit; at 0 it is 50 degrees round and a sliver of night shows; at 1 it is 115 degrees round and the planet is a crescent.
// Knob 4: Depth. How deep the sea's mixed layer is, from 5 to 120 metres, and with it how high the sea stands on the islands. At -1 the shallow sea freezes over in the depth of each winter and the islands stand wide; at 0 the belt swings about twenty degrees each season; at 1 the deep sea evens out the seasons, the belt narrows and most islands drown.

const W = 64;
const H = 128;
const NB = 48; // climate bands, equal in the sine of latitude, south to north
const NDJ = 65; // sine of the sun's declination, -1 to 1 in steps of 1/32
const STEPMS = 80; // one climate step, ms
const NSY = 1024; // climate steps a year, so a year is 81.92 s
const DAYMS = 23170; // one turn of the planet, ms
const TW = 128; // texture columns round the planet
const TH = 64; // texture rows, pole to pole in equal steps of latitude
const NZN = 4097;
const NLAT = 4097;
const SPINY = 36; // years the climate runs before the first frame
const CP = 48000; // each of the two cloud layers lives this long, ms, and they cross fade
const GW = 33; // the surface grid, every second LED
const GH = 65;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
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
// the angle of (u, v) in steps of a 1024 turn, u and v under 520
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

// the depth of the sphere at r squared (Q28 in steps of 2^16): sqrt(1 - r^2) in Q14
const NZ = new Int32Array(NZN);
for (let i = 0; i < NZN; i++) NZ[i] = isqrt((4096 - i) * 65536);

// the latitude of a sine of latitude (steps of 8 in Q14) as a texture row in Q8, row centres on whole numbers
const LATT = new Int32Array(NLAT);
(function () {
  for (let i = 0; i < NLAT; i++) {
    const s = i * 8 - 16384;
    let lo = -16384;
    let hi = 16384;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (sin16(m) <= s) lo = m;
      else hi = m;
    }
    let q = ((lo + 16384) >> 1) - 128;
    LATT[i] = q < 0 ? 0 : q > (TH - 1) * 256 ? (TH - 1) * 256 : q;
  }
})();

// each band's sine and cosine of latitude, and the weight (1 - x^2) of each boundary between bands, Q14
const XJ = new Int32Array(NB);
const CJ = new Int32Array(NB);
const WI = new Int32Array(NB + 1);
for (let j = 0; j < NB; j++) {
  XJ[j] = (((2 * j + 1 - NB) * 16384) / NB) | 0;
  CJ[j] = isqrt(268435456 - XJ[j] * XJ[j]);
}
for (let j = 0; j <= NB; j++) {
  const xi = (((2 * j - NB) * 16384) / NB) | 0;
  WI[j] = 16384 - ((xi * xi) >> 14);
}
// the weather's three broadest shapes over the bands, the Legendre polynomials P1 to P3 of the sine of latitude, Q14
const MODE = new Int32Array(3 * NB);
for (let j = 0; j < NB; j++) {
  const x = XJ[j];
  const x2 = (x * x) >> 14;
  const x3 = (x2 * x) >> 14;
  MODE[j] = x;
  MODE[NB + j] = (3 * x2 - 16384) >> 1;
  MODE[2 * NB + j] = (5 * x3 - 3 * x) >> 1;
}

// the wind of each texture row, in 1/65536 of a texel each ms: easterly trades within 30 degrees of the equator,
// westerlies to 60, easterlies again round the poles; about a texel a second at the most
const UW = new Int32Array(TH);
for (let r = 0; r < TH; r++) {
  const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384;
  UW[r] = 12 - ((cos16(la * 6) * 58) >> 14);
}

// the daily mean of the sun's height for each band and declination, Q14, summed over 64 hour angles
const QT = new Int32Array(NB * NDJ);
for (let d = 0; d < NDJ; d++) {
  const sd = d * 512 - 16384;
  const cd = isqrt(268435456 - sd * sd);
  for (let j = 0; j < NB; j++) {
    const a = (XJ[j] * sd) >> 14;
    const b = (CJ[j] * cd) >> 14;
    let sum = 0;
    for (let h = 0; h < 64; h++) {
      const m = a + ((b * SIN[(h * 16 + 256) & 1023]) >> 14);
      if (m > 0) sum += m;
    }
    QT[j * NDJ + d] = sum >> 6;
  }
}

// smoothstep of a Q14 fraction
function smooth14(f) {
  return (((f * f) >> 14) * (49152 - 2 * f)) >> 14;
}

// value noise on a cube lattice at a point of the unit sphere (Q14) times a frequency
function vnoise(px, py, pz, fq, seed) {
  const X = px * fq + 1048576;
  const Y = py * fq + 1048576;
  const Z = pz * fq + 1048576;
  const xi = X >> 14;
  const yi = Y >> 14;
  const zi = Z >> 14;
  const fx = smooth14(X & 16383);
  const fy = smooth14(Y & 16383);
  const fz = smooth14(Z & 16383);
  const c = (i, j, k) => hash(xi + i + Math.imul(zi + k, 4099), yi + j, seed) & 255;
  const x00 = c(0, 0, 0) + (((c(1, 0, 0) - c(0, 0, 0)) * fx) >> 14);
  const x10 = c(0, 1, 0) + (((c(1, 1, 0) - c(0, 1, 0)) * fx) >> 14);
  const x01 = c(0, 0, 1) + (((c(1, 0, 1) - c(0, 0, 1)) * fx) >> 14);
  const x11 = c(0, 1, 1) + (((c(1, 1, 1) - c(0, 1, 1)) * fx) >> 14);
  const y0 = x00 + (((x10 - x00) * fy) >> 14);
  const y1 = x01 + (((x11 - x01) * fy) >> 14);
  return y0 + (((y1 - y0) * fz) >> 14);
}

// four textures round the planet, 128 by 64, four bytes a texel: the height of the land, a finer grain that breaks the
// ice edge into floes, ridges of a third noise where the pack ice splits into leads, and the clouds
const TEX = new Uint8Array(TW * TH * 4);
function buildTex(seed) {
  for (let r = 0; r < TH; r++) {
    const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384; // latitude, 1/65536 turn
    const sl = sin16(la);
    const cl = cos16(la);
    for (let c = 0; c < TW; c++) {
      const lo = ((c * 2 + 1) * 65536) / (TW * 2) | 0;
      const px = (cl * cos16(lo)) >> 14;
      const py = (cl * sin16(lo)) >> 14;
      const pz = sl;
      let n = vnoise(px, py, pz, 2, seed) * 128 + vnoise(px, py, pz, 4, seed + 1) * 72 + vnoise(px, py, pz, 8, seed + 2) * 38 + vnoise(px, py, pz, 16, seed + 3) * 18;
      n >>= 8;
      n = 128 + (((n - 128) * 400) >> 8);
      TEX[(r * TW + c) * 4] = n < 0 ? 0 : n > 255 ? 255 : n;
      let g = vnoise(px, py, pz, 7, seed + 5) * 120 + vnoise(px, py, pz, 13, seed + 6) * 86 + vnoise(px, py, pz, 21, seed + 7) * 50;
      g >>= 8;
      g = 128 + (((g - 128) * 420) >> 8);
      TEX[(r * TW + c) * 4 + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      let d = (vnoise(px, py, pz, 3, seed + 9) * 160 + vnoise(px, py, pz, 6, seed + 10) * 96) >> 8;
      d = 255 - (d > 128 ? d - 128 : 128 - d) * 2;
      TEX[(r * TW + c) * 4 + 2] = d < 0 ? 0 : d;
      let k = vnoise(px, py, pz, 5, seed + 12) * 130 + vnoise(px, py, pz, 11, seed + 13) * 80 + vnoise(px, py, pz, 23, seed + 14) * 46;
      k >>= 8;
      k = 128 + (((k - 128) * 380) >> 8);
      TEX[(r * TW + c) * 4 + 3] = k < 0 ? 0 : k > 255 ? 255 : k;
    }
  }
}

// light on the ground by the sun's height mu (Q14 in steps of 64, offset 16 for a little twilight), Q8
const SH = new Int32Array(273);
for (let i = 0; i < 273; i++) {
  const m = i - 16;
  if (m <= -16) SH[i] = 0;
  else if (m <= 0) SH[i] = ((m + 16) * (m + 16)) >> 4;
  else {
    const s = isqrt(m * 65536) >> 4; // sqrt of m/256, Q8
    SH[i] = 16 + (((m * 128 + s * 128) * 240) >> 16);
  }
}
// the limb's thin air by 1 - depth (Q14 in steps of 128), Q8, nothing until half way down from the top
const LIMB = new Int32Array(129);
for (let i = 64; i < 129; i++) {
  const q = ((i - 64) * (i - 64) * (i - 64)) >> 10; // ((i - 64)/64)^3 in Q8
  LIMB[i] = q > 255 ? 255 : q;
}
// sun glint off open water by n.h (Q14, the top 1024 steps of 16), Q8
const GL = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  let p = i * 4; // 0..256
  for (let k = 0; k < 4; k++) p = (p * p) >> 8;
  GL[i] = p;
}

// the climate's constants, W/m2 in Q4 and degrees in Q8. The sea is a column of stored heat in degrees of open water:
// above zero it is open water at that temperature, below zero it is sea ice as thick as the heat it lacks, whose
// surface is as cold as the heat that can leak up through it allows (Wagner and Eisenman, 2015, from memory)
const AQ4 = 4050; // outgoing longwave at 0 degrees: 253 W/m2
const BQ = 56; // its rise per degree: 3.5 W/m2/K
const DK = 300; // heat carried between bands
const KCL = 23406; // the land's quick response, a heat capacity of 0.7 W yr/m2/K
const GQ = 80; // heat between land and sea, 5 W/m2/K
const LK = 960; // heat between neighbouring bands of land, 60 W/m2/K, so the snow line is not a step
const FB4 = 64; // heat from the deep sea into the ice, 4 W/m2
const CW = 174; // what open water keeps of the sunlight, of 256
const CI = 104; // what thick ice keeps; ice thinner than 8 degrees' worth of heat keeps more, the thinner the more
const RP = 2048;
const KI = 8192; // the ice's conduction, 2 W/m/K, as 2 * 16 * 256
const LF = 1725; // metres of ice (Q8) per degree of heat lacked, times the sea's response
const KCA = [27306, 12603, 5461, 2340, 1024]; // the sea's response at Depth -1, -0.5, 0, 0.5, 1

function coalbLand(t8) {
  if (t8 >= 0) return 186;
  if (t8 <= -1024) return 92;
  return 186 + ((t8 * 6016) >> 16);
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    acc: 0,
    sc: 0,
    dms: 0,
    To: new Int32Array(NB), // the sea's stored heat, Q16 degrees of open water; below zero it is ice
    TL: new Int32Array(NB), // land temperature, Q16 degrees
    Qn: new Int32Array(NB),
    Ts: new Int32Array(NB), // the sea's surface, Q8 degrees
    Ts8: new Int32Array(NB + 1),
    FI: new Int32Array(NB + 1),
    FL: new Int32Array(NB + 1),
    To8: new Int32Array(NB + 1),
    TL8: new Int32Array(NB + 1),
    eps: 12743, sQ4: 21839, kc: 1672, alpha: 12743, ldq: 210, sea: 176,
    ff: 0, pe: 0, ps: 0, pk: 0,
    ns: 0, // climate steps taken, for the weather's draws
    WA: new Int32Array(3), // the weather's amplitude in each shape, W/m2 in Q4
    OA: new Int32Array(TH), // each cloud layer's shift of each row, Q8 texels
    OB: new Int32Array(TH),
    G: new Uint8Array(GW * GH * 3), // the surface grid
    wA: 128,
    nextEp: 0, ep: 0, epT: 0,
    fe: 0, fr: 0, fz: 464, fy: 1024, fa: 0,
    te: 0, tr2: 0, tz: 464, ty: 1024, ta: 0,
    ce: 0, cr: 0, cz: 464, cy: 1024, ca: 0,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 20000 + (rnd() & 8191);
  st.sc = (940 + (rnd() & 63)) & 1023;
  st.dms = rnd() % DAYMS;
  buildTex(st.seed);
  st.built = true;
}

// the sine of the sun's declination at a climate step
function sinDecl(st, sc) {
  return (sin16(st.eps) * cos16(sc * 64)) >> 14;
}

// one climate step of m/1024 year at season sc
function climateStep(st, sc, m) {
  const sd = sinDecl(st, sc);
  const dq = sd + 16384;
  const d = dq >> 9;
  const df = dq & 511;
  const To = st.To;
  const TL = st.TL;
  const FI = st.FI;
  const FL = st.FL;
  const Ts = st.Ts;
  const Qn = st.Qn;
  // the weather: each shape's amplitude wanders, forgetting itself over an eighth of a year, about 12 W/m2 either way
  const WA = st.WA;
  for (let k = 0; k < 3; k++) {
    const rr = (hash(st.ns, k, st.seed) & 4095) - 2048;
    WA[k] += ((rr * 83) >> 12) - (WA[k] >> 7);
  }
  st.ns = (st.ns + 1) >>> 0;
  for (let j = 0; j < NB; j++) {
    const q0 = QT[j * NDJ + d];
    const q1 = d < NDJ - 1 ? QT[j * NDJ + d + 1] : q0;
    const q = (st.sQ4 * (q0 + (((q1 - q0) * df) >> 9))) >> 14;
    Qn[j] = q;
    const e8 = To[j] >> 8;
    if (e8 >= 0) Ts[j] = e8;
    else {
      // the ice's surface: what the sun leaves after the longwave, over the ice's conduction and the longwave's rise
      const f = ((CI * q) >> 8) - AQ4;
      if (f >= 0) Ts[j] = 0;
      else {
        const h8 = ((-e8 * LF) / st.kc) | 0;
        Ts[j] = ((f * h8) / ((BQ * h8 + KI) >> 8)) | 0;
      }
    }
  }
  // heat is carried by the water, which under the ice stays at freezing, so a cold ice surface does not pull heat
  // across from its neighbours faster than a step can take
  for (let j = 1; j < NB; j++) {
    const w1 = To[j] > 0 ? To[j] >> 8 : 0;
    const w0 = To[j - 1] > 0 ? To[j - 1] >> 8 : 0;
    FI[j] = (((WI[j] * (w1 - w0)) >> 12) * DK) >> 8;
    FL[j] = (LK * ((TL[j] >> 8) - (TL[j - 1] >> 8))) >> 8;
  }
  FI[0] = 0;
  FI[NB] = 0;
  FL[0] = 0;
  FL[NB] = 0;
  for (let j = 0; j < NB; j++) {
    const q = Qn[j];
    const e8 = To[j] >> 8;
    const cs = e8 >= 0 ? CW : e8 <= -RP ? CI : CW + ((((CW - CI) * e8) / RP) | 0);
    const t8 = Ts[j];
    const l8 = TL[j] >> 8;
    const wx = (WA[0] * MODE[j] + WA[1] * MODE[NB + j] + WA[2] * MODE[2 * NB + j]) >> 14;
    const fs = ((cs * q) >> 8) - AQ4 - ((BQ * t8) >> 8) + FB4 + FI[j + 1] - FI[j] + wx;
    const fl = ((coalbLand(l8) * q) >> 8) - AQ4 - ((BQ * l8) >> 8) + ((GQ * (t8 - l8)) >> 8) + FL[j + 1] - FL[j] + wx;
    To[j] += ((fs * st.kc) >> 12) * m;
    TL[j] += ((fl * KCL) >> 12) * m;
  }
}

function spinUp(st) {
  // a guess from the year's mean sunlight with no heat carried, then 36 years in long steps and one in short
  for (let j = 0; j < NB; j++) {
    let qs = 0;
    for (let k = 0; k < 32; k++) {
      const sd = (sin16(st.eps) * cos16(k * 2048)) >> 14;
      const dq = sd + 16384;
      const d = dq >> 9;
      const df = dq & 511;
      const q0 = QT[j * NDJ + d];
      const q1 = d < NDJ - 1 ? QT[j * NDJ + d + 1] : q0;
      qs += q0 + (((q1 - q0) * df) >> 9);
    }
    const q = (st.sQ4 * (qs >> 5)) >> 14;
    let t8 = 2560;
    for (let it = 0; it < 6; it++) {
      const cs = t8 >= 0 ? CW : CI;
      t8 = ((((cs * q) >> 8) - AQ4) * 256 / BQ) | 0;
      if (t8 > 12800) t8 = 12800;
      if (t8 < -12800) t8 = -12800;
    }
    st.To[j] = t8 << 8;
    st.TL[j] = t8 << 8;
  }
  const m = st.kc > 8192 ? 2 : 4;
  let sc = st.sc;
  for (let i = 0; i < (SPINY * NSY) / m; i++) {
    climateStep(st, sc, m);
    sc = (sc + m) & 1023;
  }
  for (let i = 0; i < NSY; i++) {
    climateStep(st, sc, 1);
    sc = (sc + 1) & 1023;
  }
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  const h2 = hash(st.ep, 78, st.seed);
  const e = 1092 + ((h & 4095) * 4370 >> 12);
  st.te = (h >>> 12) & 1 ? e : -e;
  st.tr2 = 4551 + ((((h >>> 13) & 1023) - 512) * 2184 >> 9);
  st.tz = 512 + (((h >>> 23) & 511) * 128 >> 9);
  st.ty = 1024 + (((h2 & 511) - 256) * 192 >> 8);
  st.ta = (((h2 >>> 9) & 1023) - 512) * 2184 >> 9;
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
  st.eps = 12743 + (t1 < 0 ? (t1 * 10558) >> 12 : (t1 * 3641) >> 12);
  st.sQ4 = 21840 + (((t2 - 2048) * 1638) >> 10);
  {
    const u = t4 + 4096; // 0..8192
    const seg = u >= 8192 ? 3 : u >> 11;
    const f = u - seg * 2048;
    st.kc = KCA[seg] + (((KCA[seg + 1] - KCA[seg]) * f) >> 11);
  }
  st.alpha = 9102 + (t3 < 0 ? (t3 * 8192) >> 12 : (t3 * 11833) >> 12);
  st.sea = 176 + ((t4 * 40) >> 12);
  if (st.first) {
    st.first = false;
    spinUp(st);
    st.pe = st.eps;
    st.ps = st.sQ4;
    st.pk = st.kc;
    st.nextEp = (t + 15000) >>> 0;
    pickEpoch(st);
    st.fe = st.ce = st.te;
    st.fr = st.cr = st.tr2;
    st.fz = st.cz = st.tz;
    st.fy = st.cy = st.ty;
    st.fa = st.ca = st.ta;
    st.epT = t;
  }
  // a knob that changes the climate sends the years by quickly until it settles, four years over some ten seconds
  if (st.eps !== st.pe || st.sQ4 !== st.ps || st.kc !== st.pk) {
    st.pe = st.eps;
    st.ps = st.sQ4;
    st.pk = st.kc;
    st.ff = 4096;
  }
  if (st.ff > 0) {
    let n = (st.ff * ms) >> 12;
    if (n < 1) n = 1;
    if (n > st.ff) n = st.ff;
    st.ff -= n;
    for (let i = 0; i < n; i++) {
      climateStep(st, st.sc, 1);
      st.sc = (st.sc + 1) & 1023;
    }
  }
  // the climate, a step each 80 ms
  st.acc += ms;
  while (st.acc >= STEPMS) {
    st.acc -= STEPMS;
    climateStep(st, st.sc, 1);
    st.sc = (st.sc + 1) & 1023;
  }
  st.dms = (st.dms + ms) % DAYMS;
  // the leads widen and close on two slow tides, 37 and 59 s
  st.ldq = 206 + ((sin16(((t % 37000) * 1771) >> 10) * 14 + sin16(((t % 59000) * 1137) >> 10) * 9) >> 14);
  // two layers of cloud, each carried by the winds for 48 s from a new place and faded in and out across the other
  {
    const aA = t % CP;
    const aB = (t + CP / 2) % CP;
    const bA = hash(Math.floor(t / CP), 91, st.seed) & 32767;
    const bB = hash(Math.floor((t + CP / 2) / CP), 92, st.seed) & 32767;
    for (let r = 0; r < TH; r++) {
      st.OA[r] = (bA + ((UW[r] * aA) >> 8)) & 32767;
      st.OB[r] = (bB + ((UW[r] * aB) >> 8)) & 32767;
    }
    const h2 = (aA * 512) / CP | 0; // 0..511
    st.wA = h2 < 256 ? h2 : 511 - h2;
  }
  // the ship's view drifts to a new place every 14 to 23 s
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    st.fe = st.ce;
    st.fr = st.cr;
    st.fz = st.cz;
    st.fy = st.cy;
    st.fa = st.ca;
    pickEpoch(st);
    st.epT = t;
    st.nextEp = (t + 14000 + (hash(st.ep, 79, st.seed) % 9000)) >>> 0;
  }
  {
    let p = (((t - st.epT) | 0) * 16384 / 6000) | 0;
    if (p > 16384) p = 16384;
    if (p < 0) p = 0;
    const s = smooth14(p);
    st.ce = st.fe + (((st.te - st.fe) * s) >> 14);
    st.cr = st.fr + (((st.tr2 - st.fr) * s) >> 14);
    st.cz = st.fz + (((st.tz - st.fz) * s) >> 14);
    st.cy = st.fy + (((st.ty - st.fy) * s) >> 14);
    st.ca = st.fa + (((st.ta - st.fa) * s) >> 14);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  // the camera in the frame of the orbit: o1 toward the sun, o3 the orbit's pole
  const al = st.alpha + st.ca;
  const sa = sin16(al);
  const ca = cos16(al);
  const se = sin16(st.ce);
  const ce = cos16(st.ce);
  const sr = sin16(st.cr);
  const cr = cos16(st.cr);
  // screen x and y before the roll, and the view toward you
  const X0 = [-sa, ca, 0];
  const Y0 = [(se * ca) >> 14, (se * sa) >> 14, -ce];
  const V = [(ce * ca) >> 14, (ce * sa) >> 14, se];
  const X = [(cr * X0[0] - sr * Y0[0]) >> 14, (cr * X0[1] - sr * Y0[1]) >> 14, (cr * X0[2] - sr * Y0[2]) >> 14];
  const Y = [(sr * X0[0] + cr * Y0[0]) >> 14, (sr * X0[1] + cr * Y0[1]) >> 14, (sr * X0[2] + cr * Y0[2]) >> 14];
  const toC = (w) => [(w[0] * X[0] + w[1] * X[1] + w[2] * X[2]) >> 14, (w[0] * Y[0] + w[1] * Y[1] + w[2] * Y[2]) >> 14, (w[0] * V[0] + w[1] * V[1] + w[2] * V[2]) >> 14];
  // the planet's axis and two meridians, in the orbit's frame, then on the screen
  const lam = st.sc * 64 + ((st.acc * 4) / 5 | 0);
  const sl = sin16(lam);
  const cl = cos16(lam);
  const sE = sin16(st.eps);
  const cE = cos16(st.eps);
  const A0 = [(sE * cl) >> 14, (sE * sl) >> 14, cE];
  const B0 = [(cE * cl) >> 14, (cE * sl) >> 14, -sE];
  const C0 = [-sl, cl, 0];
  const th = (st.dms * 2896) >> 10;
  const sth = sin16(th);
  const cth = cos16(th);
  const M1 = [(cth * B0[0] + sth * C0[0]) >> 14, (cth * B0[1] + sth * C0[1]) >> 14, (cth * B0[2] + sth * C0[2]) >> 14];
  const M2 = [(cth * C0[0] - sth * B0[0]) >> 14, (cth * C0[1] - sth * B0[1]) >> 14, (cth * C0[2] - sth * B0[2]) >> 14];
  const a = toC(A0);
  const m1 = toC(M1);
  const m2 = toC(M2);
  const s = toC([16384, 0, 0]);
  // half way between the sun and you, for the glint
  let hx = s[0];
  let hy = s[1];
  let hz = s[2] + 16384;
  {
    const hn = isqrt(hx * hx + hy * hy + hz * hz);
    hx = ((hx << 14) / hn) | 0;
    hy = ((hy << 14) / hn) | 0;
    hz = ((hz << 14) / hn) | 0;
  }
  // the bands now, Q8
  const To8 = st.To8;
  const TL8 = st.TL8;
  const Ts8 = st.Ts8;
  for (let j = 0; j < NB; j++) {
    To8[j] = st.To[j] >> 8;
    TL8[j] = st.TL[j] >> 8;
    Ts8[j] = st.Ts[j];
  }
  To8[NB] = To8[NB - 1];
  TL8[NB] = TL8[NB - 1];
  Ts8[NB] = Ts8[NB - 1];
  const R16 = st.cz;
  const IR = Math.floor(67108864 / R16);
  const cx16 = 512;
  const cy16 = st.cy;
  // the surface on a grid at every second LED, 33 by 65, lit and with the glint in it; the LEDs between take the
  // mean of their neighbours. A texel is about two LEDs across at the disc's centre, so the grid keeps most of the
  // detail and does a quarter of the work
  const G = st.G;
  const OA = st.OA;
  const OB = st.OB;
  const wB = 255 - st.wA;
  for (let gy = 0; gy < GH; gy++) {
    const v0 = ((gy * 32 + 8 - cy16) * IR) >> 12;
    for (let gx = 0; gx < GW; gx++) {
      const gi = (gy * GW + gx) * 3;
      const u0 = ((gx * 32 + 8 - cx16) * IR) >> 12;
      const r2 = u0 * u0 + v0 * v0;
      // no LED inside the disc reads a point more than an LED's diagonal past the edge
      if (r2 >= 293000000) {
        G[gi] = G[gi + 1] = G[gi + 2] = 0;
        continue;
      }
      let u = u0;
      let v = v0;
      let nz = 0;
      if (r2 >= 268435456) {
        // just past the edge: the point on the limb, for the LEDs inside that lean on it
        const rr = isqrt(r2);
        u = ((u0 * 16380) / rr) | 0;
        v = ((v0 * 16380) / rr) | 0;
      } else {
        const ri = r2 >> 16;
        nz = NZ[ri] + (((NZ[ri + 1] - NZ[ri]) * (r2 & 65535)) >> 16);
      }
      const mu = (u * s[0] + v * s[1] + nz * s[2]) >> 14;
      if (mu < -768) {
        G[gi] = G[gi + 1] = G[gi + 2] = 0;
        continue;
      }
      const pz = (u * a[0] + v * a[1] + nz * a[2]) >> 14;
      const px = (u * m1[0] + v * m1[1] + nz * m1[2]) >> 14;
      const py = (u * m2[0] + v * m2[1] + nz * m2[2]) >> 14;
      const lon = atan2q(py >> 5, px >> 5);
      let pzi = pz + 16384;
      pzi = pzi < 0 ? 0 : pzi > 32767 ? 32767 : pzi;
      const lq = LATT[pzi >> 3];
      // textures, bilinear
      const c0 = lon >> 3;
      const c1 = (c0 + 1) & (TW - 1);
      const fx = lon & 7;
      const r0 = lq >> 8;
      const r1 = r0 < TH - 1 ? r0 + 1 : r0;
      const fy = lq & 255;
      const i00 = (r0 * TW + c0) * 4;
      const i01 = (r0 * TW + c1) * 4;
      const i10 = (r1 * TW + c0) * 4;
      const i11 = (r1 * TW + c1) * 4;
      const h0 = TEX[i00] + (((TEX[i01] - TEX[i00]) * fx) >> 3);
      const h1 = TEX[i10] + (((TEX[i11] - TEX[i10]) * fx) >> 3);
      const hgt = h0 + (((h1 - h0) * fy) >> 8);
      const g0 = TEX[i00 + 1] + (((TEX[i01 + 1] - TEX[i00 + 1]) * fx) >> 3);
      const g1 = TEX[i10 + 1] + (((TEX[i11 + 1] - TEX[i10 + 1]) * fx) >> 3);
      const grn = g0 + (((g1 - g0) * fy) >> 8);
      // the band's temperatures here
      let bq = ((pzi * NB * 8) >> 10) - 128;
      bq = bq < 0 ? 0 : bq > (NB - 1) * 256 ? (NB - 1) * 256 : bq;
      const bj = bq >> 8;
      const bf = bq & 255;
      let r;
      let g;
      let b;
      let wo = 0;
      let tw; // the warmth the clouds read
      const land = hgt - st.sea;
      if (land > 0) {
        // land, colder with height, and snow on it below freezing
        const tl = TL8[bj] + (((TL8[bj + 1] - TL8[bj]) * bf) >> 8);
        tw = tl;
        const tg = tl - land * 40;
        let sn = ((-tg + (grn - 128) * 20) * 5) >> 4;
        sn = sn < 0 ? 0 : sn > 255 ? 255 : sn;
        const hl = land > 60 ? 60 : land;
        const lr = 50 + (hl >> 1);
        const lg = 54 + (hl >> 2);
        const lb = 44 + (hl >> 3);
        const wr = 226 - (hl >> 2);
        r = lr + (((wr - 18 - lr) * sn) >> 8);
        g = lg + (((wr - lg) * sn) >> 8);
        b = lb + (((wr + 14 - lb) * sn) >> 8);
        const coast = land < 6 ? 6 - land : 0;
        r -= coast * 4;
        g -= coast * 3;
      } else {
        // sea, and sea ice where it lacks heat, broken into floes near its edge by the grain's 4 degrees either way;
        // the cover is whole at 2 degrees' worth of heat lacked and the ice at its thickest look at 16
        const to = To8[bj] + (((To8[bj + 1] - To8[bj]) * bf) >> 8);
        const ts = Ts8[bj] + (((Ts8[bj + 1] - Ts8[bj]) * bf) >> 8);
        tw = ts;
        const frz = -to + (grn - 128) * 10;
        let ice = frz >> 1;
        ice = ice < 0 ? 0 : ice > 255 ? 255 : ice;
        let thk = frz >> 4;
        thk = thk < 0 ? 0 : thk > 255 ? 255 : thk;
        // open water, deep blue, and paler green-blue over the shelves round the islands
        const sh = -land > 24 ? 0 : 24 + land;
        const sr0 = 10 + ((sh * 3) >> 2);
        const sg0 = 34 + sh * 2;
        const sb0 = 86 + sh;
        const gs = (grn - 128) >> 3;
        let ir = 84 + ((thk * 104) >> 8) + gs;
        let ig = 112 + ((thk * 100) >> 8) + gs;
        let ib = 140 + ((thk * 88) >> 8) + (gs >> 1);
        // where the ice's surface is at melting, in summer, ponds of meltwater darken it toward blue
        let wet = (ts + 640) >> 1;
        if (wet > 0) {
          wet = wet > 150 ? 150 : wet;
          ir += ((66 - ir) * wet) >> 8;
          ig += ((108 - ig) * wet) >> 8;
          ib += ((150 - ib) * wet) >> 8;
        }
        if (thk > 0) {
          // leads: the old pack splits along the ridges of the third texture, and the splits open and close with time
          const l0 = TEX[i00 + 2] + (((TEX[i01 + 2] - TEX[i00 + 2]) * fx) >> 3);
          const l1 = TEX[i10 + 2] + (((TEX[i11 + 2] - TEX[i10 + 2]) * fx) >> 3);
          let ld = ((l0 + (((l1 - l0) * fy) >> 8)) - st.ldq) * 5;
          if (ld > 0) {
            ld = ld > 140 ? 140 : ld;
            ld = (ld * thk) >> 8;
            ir += ((56 - ir) * ld) >> 8;
            ig += ((84 - ig) * ld) >> 8;
            ib += ((118 - ib) * ld) >> 8;
          }
        }
        r = sr0 + (((ir - sr0) * ice) >> 8);
        g = sg0 + (((ig - sg0) * ice) >> 8);
        b = sb0 + (((ib - sb0) * ice) >> 8);
        wo = 255 - ice;
      }
      // clouds: the two layers, each row shifted by its own wind, read from the nearer row, and more of them over
      // warm water than over ice
      {
        const lc = lon * 32;
        const rw = fy < 128 ? r0 : r1;
        const rc = rw * TW;
        let xa = (lc + OA[rw]) & 32767;
        let k0 = TEX[((rc + (xa >> 8)) << 2) + 3];
        const na = k0 + (((TEX[((rc + (((xa >> 8) + 1) & 127)) << 2) + 3] - k0) * (xa & 255)) >> 8);
        xa = (lc + OB[rw]) & 32767;
        k0 = TEX[((rc + (xa >> 8)) << 2) + 3];
        const nb = k0 + (((TEX[((rc + (((xa >> 8) + 1) & 127)) << 2) + 3] - k0) * (xa & 255)) >> 8);
        const n = (na * st.wA + nb * wB) >> 8;
        let wm = tw >> 6;
        wm = wm < -24 ? -24 : wm > 48 ? 48 : wm;
        let cl = (n - 160 + wm) * 3;
        if (cl > 0) {
          cl = cl > 210 ? 210 : cl;
          r += ((224 - r) * cl) >> 8;
          g += ((230 - g) * cl) >> 8;
          b += ((240 - b) * cl) >> 8;
          wo = (wo * (256 - cl)) >> 8;
        }
      }
      // the light, and the sun's glint off what water shows
      if (wo > 0 && mu > 0) {
        const nh = (u * hx + v * hy + nz * hz) >> 14;
        if (nh > 15360) {
          const k = (nh - 15360) >> 4;
          const gl = (GL[k > 64 ? 64 : k] * wo) >> 8;
          r += (gl * 230) >> 8;
          g += (gl * 220) >> 8;
          b += (gl * 190) >> 8;
        }
      }
      let li = (mu >> 6) + 16;
      li = li < 0 ? 0 : li > 272 ? 272 : li;
      const L = SH[li];
      r = r < 0 ? 0 : (r * L) >> 8;
      g = g < 0 ? 0 : (g * L) >> 8;
      b = b < 0 ? 0 : (b * L) >> 8;
      G[gi] = r > 255 ? 255 : r;
      G[gi + 1] = g > 255 ? 255 : g;
      G[gi + 2] = b > 255 ? 255 : b;
    }
  }
  // the LEDs: the surface from the grid, and the limb's air each
  for (let y = 0; y < H; y++) {
    const v = ((y * 16 + 8 - cy16) * IR) >> 12;
    if (v <= -18022 || v >= 18022) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const v2 = v * v;
    const gr = (y >> 1) * GW;
    const oy = y & 1;
    for (let x = 0; x < W; x++) {
      const u = ((x * 16 + 8 - cx16) * IR) >> 12;
      if (u <= -18022 || u >= 18022) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const r2 = u * u + v2;
      if (r2 >= 268435456) {
        // the thin air beyond the edge, on the lit side
        const o = (r2 - 268435456) >> 18; // 0.. about 300
        let r = 0;
        let g = 0;
        let b = 0;
        if (o < 96) {
          const lm = (((u * s[0] + v * s[1]) >> 14) + 6000) >> 6;
          if (lm > 0) {
            const k = (((96 - o) * (96 - o)) >> 5) * (lm > 255 ? 255 : lm) >> 8;
            r = (k * 40) >> 8;
            g = (k * 92) >> 8;
            b = (k * 190) >> 8;
          }
        }
        display.setPixel(x, y, r, g, b);
        continue;
      }
      const i0 = (gr + (x >> 1)) * 3;
      let r;
      let g;
      let b;
      if (x & 1) {
        if (oy) {
          const i2 = i0 + GW * 3;
          r = (G[i0] + G[i0 + 3] + G[i2] + G[i2 + 3]) >> 2;
          g = (G[i0 + 1] + G[i0 + 4] + G[i2 + 1] + G[i2 + 4]) >> 2;
          b = (G[i0 + 2] + G[i0 + 5] + G[i2 + 2] + G[i2 + 5]) >> 2;
        } else {
          r = (G[i0] + G[i0 + 3]) >> 1;
          g = (G[i0 + 1] + G[i0 + 4]) >> 1;
          b = (G[i0 + 2] + G[i0 + 5]) >> 1;
        }
      } else if (oy) {
        const i2 = i0 + GW * 3;
        r = (G[i0] + G[i2]) >> 1;
        g = (G[i0 + 1] + G[i2 + 1]) >> 1;
        b = (G[i0 + 2] + G[i2 + 2]) >> 1;
      } else {
        r = G[i0];
        g = G[i0 + 1];
        b = G[i0 + 2];
      }
      // the limb's air, from seven eighths of the way out
      const ri = r2 >> 16;
      const nz = NZ[ri] + (((NZ[ri + 1] - NZ[ri]) * (r2 & 65535)) >> 16);
      if (nz < 8192) {
        const mu = (u * s[0] + v * s[1] + nz * s[2]) >> 14;
        let lk = (mu + 3000) >> 6;
        if (lk > 0) {
          lk = lk > 255 ? 255 : lk;
          const k = (LIMB[(16384 - nz) >> 7] * lk) >> 8;
          r += (k * 34) >> 8;
          g += (k * 80) >> 8;
          b += (k * 170) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
