// ===== Patternflow pattern =====
// Title:   Dichotomy
// Family:  superrotation
// Idea:    Venus from high over its south pole, a globe always cut in half: on the day half the thick cloud shines blue-white under the Sun, on the night half the same cloud is a black shape against the heat of the ground glowing up through its gaps, so each streak turns into its own negative as the wind carries it over the terminator, while the whole hemisphere winds into one spiral round a dark collar and a bright two-lobed eye.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the false-colour composites the VIRTIS instrument on Venus Express made of the south pole from the top of its orbit in April 2006, the day side in reflected sunlight and the night side in the 1.7 micron heat that leaks through the clouds, and the polar dipole inside its cold collar that Pioneer Venus found in 1979 and VIRTIS followed (from memory, not checked); the wind is the cloud-top profile, near 100 m/s out to 50 degrees and falling to the pole, so the air goes round in about four days at the equator and nearer three at high latitude, and the spiral is that wind summed over the time the cloud takes to drift to the pole, sped up so one turn at the equator is 64 seconds and the drift to the pole 112; the collar, the eye and the clear lane at mid latitude are scaled by the same wind, which is this pattern's guess and not a measurement; day brightness rises with optical depth and saturates, night brightness is exp(-tau/mu), the thin oxygen airglow brightens the night limb as 1/mu; the two layers the real pictures show (ultraviolet markings near 70 km, infrared holes near 50 km) are folded into one sheet; the cloud front after the discontinuity Akatsuki saw at the equator (Peralta and others, 2020, from memory), drawn here out to 63 degrees and wound by the wind so it can be seen from over the pole; original, pattern round 410
// Round:   410
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Shear=0..4, Opacity=-1..1, Approach=0..1
//
// Knob 1: Phase. Where the spacecraft hangs along its orbit over the pole. At -1 it is 53 degrees down the night side, the disc is nearly all ember and the day is a thin crescent on the far limb; at 0 it is 13 degrees down the night side, the terminator bows across the disc and the rings of cloud sit off centre; at 1 it is 27 degrees over the day side and the night is a crescent of ember.
// Knob 2: Shear. How much faster the air turns at high latitude than at the equator. At 0 the atmosphere turns as one piece, the cloud lies in spokes and blots from limb to pole and there is no vortex at the pole; at 2 it is Venus, a spiral of a little over one turn round a collar and an eye, with a thin lane at 49 degrees; at 4 the spiral is wound twice as tight into rings, the fine cloud is mixed away, the lane is clear and the collar is twice as deep.
// Knob 3: Opacity. How thick the cloud deck is. At -1 it is thin, the night side glows nearly all over and the day side is dim with deep dark lanes; at 0 the night is ember streaks on black; at 1 only the eye and a few holes still glow and the day side is one bright sheet.
// Knob 4: Approach. How far down its orbit the spacecraft has come. At 0 the whole globe hangs in the dark, 58 LEDs across; at 1 the globe is 84 LEDs across, wider than the panel, and the eye and its collar fill the middle with the limb showing as two arcs above and below.

const W = 64;
const H = 128;
const NROW = 64; // rows of cloud kept on the belt, one of them still under the equator
const NV = 62; // rows from the equator to the pole
const TRING = 1800; // ms between rows, so 112 s from equator to pole
const ONE = 16777216; // 1 in Q24
const CSW = 3548; // the sine of 60 degrees in Q12: past it the latitude comes from the distance to the axis
const NSP = 12; // small plumes
const NBP = 5; // broad plumes
const HALO = 2097152; // how far past the limb the haze is drawn, in Q24 of radius squared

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

// the angle of a ratio q/512, in steps of a 4096 turn, from 0 to 512, found by walking the sine
const ATN = new Int32Array(513);
(function () {
  let j = 0;
  for (let q = 0; q <= 512; q++) {
    while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
    let k = j;
    if (j < 512) {
      const e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
      const e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q20
const RCP = new Int32Array(1024);
for (let i = 1; i < 1024; i++) RCP[i] = Math.floor(1048576 / i);
// the angle of (u, v) in steps of a 4096 turn; u and v are Q12
function atan2q(v, u) {
  let ax = u < 0 ? -u : u;
  let ay = v < 0 ? -v : v;
  const m = ax > ay ? ax : ay;
  if (m === 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// the globe: its height z (Q12) over the picture plane by radius squared
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);
// latitude as a share of the way from equator to pole (Q10), by the sine of the latitude (Q12 / 4)
const ASN = new Int32Array(1025);
(function () {
  let s = 0;
  for (let i = 0; i <= 1024; i++) {
    while (s < 1023 && sinA((s + 1) * 64) <= i * 16) s++;
    ASN[i] = s;
  }
})();
// the same share by the squared distance from the axis (Q24 / 1024), for the cap past 60 degrees
const ACS = new Int32Array(4097);
(function () {
  let s = 1023;
  for (let i = 0; i <= 4096; i++) {
    const target = (i * 1024 + 512) * 16;
    while (s > 0) {
      const c = cosA(s * 64);
      if (c * c >= target) break;
      s--;
    }
    ACS[i] = s;
  }
})();
// how far the faster wind of the latitudes has carried cloud round by the time it reaches each latitude:
// the wind's excess over the equator rises to full by 50 degrees, and this is its sum along the drift (Q12)
const GS = new Int32Array(1024);
function gOf(s) {
  let u = Math.floor((s * 1024) / 573);
  if (u > 1024) u = 1024;
  return (((u * u) >> 10) * (3072 - 2 * u)) >> 10;
}
(function () {
  let acc = 0;
  for (let i = 0; i < 1024; i++) {
    acc += gOf(i);
    GS[i] = acc >> 8;
  }
})();

// the lane the wind clears between the bands it draws the cloud into: thinnest at 49 degrees, gone by 36 and 62
const LANE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const d = i < 560 ? 560 - i : i - 560;
  LANE[i] = d < 150 ? (16384 + SIN[(Math.floor((d * 512) / 150) + 256) & 1023]) >> 7 : 0;
}

// lighting by the cosine of the Sun's zenith angle (Q8, -256 to 256, index + 256):
// the lit cloud, the night glow's share, and the haze the Sun still reaches past the terminator
const SUNF = new Int32Array(513);
const NMK = new Int32Array(513);
const SUNH = new Int32Array(513);
(function () {
  for (let i = 0; i <= 512; i++) {
    const m = i - 256;
    // the cloud scatters a little light past the line, so the cosine is lifted by 0.09
    let u = Math.floor(((m + 24) * 4096) / 280);
    u = u < 0 ? 0 : u > 4096 ? 4096 : u;
    const r1 = isqrt(u * 4096); // the square root of u, Q12
    const r2 = isqrt(u * r1); // u to the three quarters, Q12
    const f = ((r1 + r2) * 255) >> 13; // between the two: a deep cloud deck darkens slowly toward the terminator
    SUNF[i] = f > 255 ? 255 : f;
    // the night glow is drowned by sunlight from -0.07 to 0.05
    let n = Math.floor(((13 - m) * 256) / 31);
    n = n < 0 ? 0 : n > 256 ? 256 : n;
    NMK[i] = (((n * n) >> 8) * (768 - 2 * n)) >> 8;
    // the high haze is lit a long way round: full by 0.35, gone by -0.3
    let h = Math.floor(((m + 77) * 256) / 166);
    h = h < 0 ? 0 : h > 256 ? 256 : h;
    SUNH[i] = (((h * h) >> 8) * h * 255) >> 16;
  }
})();
// e^-x for x in Q6
const EXPT = new Int32Array(1024);
(function () {
  let e = 32768;
  for (let i = 0; i < 1024; i++) {
    EXPT[i] = (e * 255) >> 15;
    e = (e * 32260) >> 15;
  }
})();
// by the globe's height z / 16: one over the cosine of the view angle (Q8), the airglow's limb brightening, the lit rim
const IMU = new Int32Array(257);
const AGL = new Int32Array(257);
const RIM = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const z = i < 4 ? 4 : i;
  IMU[i] = Math.floor(65536 / z);
  // a thin layer seen edge on: level across the last LED and a half, then gone
  AGL[i] = i < 48 ? 150 : i < 112 ? Math.floor(((112 - i) * (112 - i) * 150) / 4096) : 0;
  const d = i < 72 ? 72 - i : 0;
  RIM[i] = Math.floor((d * d * 200) / 5184);
}
// how bright the sunlit deck is by its optical depth (Q6, 64 is one): dark where it is thin, saturating where it is thick
const REF = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  REF[i] = 30 + Math.floor((228 * i * i) / (i * i + 8100));
}
// haze past the limb by how far radius squared is past one (Q24 / 16384)
const HZ = new Int32Array(128);
for (let i = 0; i < 128; i++) HZ[i] = Math.floor(229500 / (900 + ((i * i * 90) >> 8)));

// the eye and its collar by squared distance from the vortex centre (Q24 / 4096)
const NEY = 900;
const EYE = new Int32Array(NEY);
const COL = new Int32Array(NEY);
const TWT = new Int32Array(NEY);
(function () {
  for (let i = 0; i < NEY; i++) {
    const r = isqrt(i * 4096); // Q12 over 64: r is 0 to 1 over 4096
    const e = r < 860 ? 860 - r : 0;
    EYE[i] = Math.floor((e * e * 255) / 739600);
    // the collar is a ring of thick cloud from 11 to 27 degrees from the pole, thickest near 19
    let c = 0;
    if (r > 780 && r < 1900) {
      const ph = Math.floor(((r - 780) * 1024) / 1120);
      c = (16384 - SIN[(ph + 256) & 1023]) >> 7;
    }
    COL[i] = c;
    TWT[i] = (r * 3) >> 2; // the lobes trail into a spiral
  }
})();
// the front: a wall of cloud that rises over 6 degrees and the thinning tail behind it, 256 steps a turn
const FRT = new Int32Array(256);
for (let j = 0; j < 256; j++) FRT[j] = j < 4 ? 64 * j : j < 50 ? Math.floor(((50 - j) * (50 - j) * 255) / 2304) : 0;
// and where it lives: full under 45 degrees, gone by 63
const FLT = new Int32Array(64);
for (let k = 0; k < 64; k++) FLT[k] = k < 32 ? 255 : k < 45 ? Math.floor(((45 - k) * 255) / 13) : 0;

// a raised cosine over 64 steps
const BUMP = new Int32Array(65);
for (let i = 0; i < 64; i++) BUMP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;

// the colour ramps: sunlit cloud, the ground's heat, the airglow
const DR = new Int32Array(256);
const DG = new Int32Array(256);
const DB = new Int32Array(256);
const NR = new Int32Array(256);
const NG = new Int32Array(256);
const NB = new Int32Array(256);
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
ramp(DR, DG, DB, [0, 30, 80, 130, 185, 255], [0, 10, 30, 86, 160, 215], [0, 18, 56, 124, 190, 232], [0, 66, 126, 186, 232, 252]);
ramp(NR, NG, NB, [0, 26, 76, 140, 205, 255], [0, 52, 150, 222, 248, 255], [0, 2, 18, 58, 118, 196], [0, 0, 0, 4, 22, 96]);
// each ramp's three channels in one word, so a LED reads its colour once
const DCOL = new Int32Array(256);
const NCOL = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  DCOL[i] = DR[i] | (DG[i] << 8) | (DB[i] << 16);
  NCOL[i] = NR[i] | (NG[i] << 8) | (NB[i] << 16);
}

// the size of the globe by the Approach knob: 29 LEDs of radius to 42, in sixteenths of an eighth of an LED
const ZM = new Int32Array(65);
(function () {
  let v = 3712;
  for (let i = 0; i <= 64; i++) {
    ZM[i] = v;
    v = (v * 65916) >> 16;
  }
})();

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // the belt of cloud: the whole sheet at 256 columns, and the broad cloud alone at 64
    tl: new Uint8Array(NROW * 64),
    ts: new Uint8Array(NROW * 256),
    head: 0,
    belt: 0,
    bc: 0,
    wp: new Int32Array(3), wd: new Int32Array(3), wa: new Int32Array(3), wt: new Int32Array(3),
    pc: new Int32Array(NSP + NBP), pd: new Int32Array(NSP + NBP), ph: new Int32Array(NSP + NBP), pa: new Int32Array(NSP + NBP),
    pg: new Int32Array(NSP + NBP), pl: new Int32Array(NSP + NBP),
    row: new Int32Array(256),
    rowc: new Int32Array(256),
    // the camera's wander
    nextEp: 0, ep: 0,
    d1: 0, d2: 0, dps: 0, dz: 0, dcx: 0, dcy: 0,
    td1: 0, td2: 0, tdps: 0, tdz: 0, tdcx: 0, tdcy: 0,
    // the eye
    ma: 2, mb: 2, mT: 0, nextMode: 0,
    // the front
    fT: 0, fOn: 0, fPh: 0, nextFr: 0,
    // per frame, from update
    sx: 0, sy: 0, sz: 0, px: 0, py: 0, pz: 0, ex: 0, ey: 0, ez: 0,
    r8: 240, ir: 4369, cx8: 256, cy8: 512,
    rot: 0, sw: 563, opac: 256, fr: 0,
    fw: new Int32Array(NROW + 1),
    a0: 0, b0: 0, psiE: 0, wA: 256, wB: 0, fAmp: 0, fAng: 0, agP: 0, colK: 150, eyeK: 256, lanK: 60,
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

// a plume is a place on the equator where cloud comes up thicker or thinner for a while
function respawn(st, i) {
  const h = rnd();
  const h2 = rnd();
  st.pc[i] = h & 16383;
  st.pg[i] = 0;
  if (i < NSP) {
    st.pd[i] = ((h >>> 14) & 255) - 128; // drift a row, 1/16384 turn
    st.ph[i] = 760 + ((h >>> 22) % 1100);
    st.pl[i] = 5 + (h2 % 14);
    st.pa[i] = (56 + ((h2 >>> 8) % 72)) * ((h2 >>> 16) & 1 ? 1 : -1);
    if (((h2 >>> 20) & 15) === 0) {
      // now and then a wide clearing
      st.ph[i] = 1900;
      st.pl[i] = 12;
      st.pa[i] = -118;
    }
  } else {
    st.pd[i] = (((h >>> 14) & 255) - 128) >> 1;
    st.ph[i] = 1700 + ((h >>> 22) % 1600);
    st.pl[i] = 10 + (h2 % 11);
    st.pa[i] = (54 + ((h2 >>> 8) % 56)) * ((h2 >>> 16) & 1 ? 1 : -1);
  }
}

function plumeInto(st, i, row, cols, shift) {
  const age = st.pg[i];
  const life = st.pl[i];
  let env = age < 3 ? (age + 1) * 64 : life - age <= 3 ? (life - age) * 64 : 256;
  env = env > 256 ? 256 : env;
  const amp = (st.pa[i] * env) >> 8;
  const hw = st.ph[i];
  const c0 = st.pc[i];
  const step = 16384 >> shift; // 1/16384 turn a column
  const n = Math.floor(hw / step) + 1;
  const cc = c0 >> (14 - shift);
  for (let k = -n; k <= n; k++) {
    const c = (cc + k) & (cols - 1);
    let d = ((c * step + (step >> 1) - c0 + 8192) & 16383) - 8192;
    if (d < 0) d = -d;
    if (d >= hw) continue;
    row[c] += (amp * BUMP[Math.floor((d * 64) / hw)]) >> 8;
  }
}

// one more row of cloud comes up at the equator and the oldest goes into the pole
function birth(st) {
  st.bc++;
  st.head = (st.head + 1) & (NROW - 1);
  const ri = (st.head + 1) & (NROW - 1);
  const row = st.row;
  const rowc = st.rowc;
  // the planet-wide waves: one, two and three crests round the equator, each drifting at its own rate
  if ((st.bc & 7) === 0) {
    const h = rnd();
    st.wd[0] += ((h & 31) - 16) >> 1;
    st.wd[1] += (((h >>> 5) & 31) - 16) >> 1;
    st.wd[2] += (((h >>> 10) & 31) - 16) >> 1;
    st.wt[0] = 6 + ((h >>> 15) & 15);
    st.wt[1] = 5 + ((h >>> 20) & 15);
    st.wt[2] = 4 + ((h >>> 25) & 7);
    st.wd[0] = st.wd[0] < 220 ? 220 : st.wd[0] > 380 ? 380 : st.wd[0];
    st.wd[1] = st.wd[1] < -430 ? -430 : st.wd[1] > -250 ? -250 : st.wd[1];
    st.wd[2] = st.wd[2] < 470 ? 470 : st.wd[2] > 650 ? 650 : st.wd[2];
  }
  for (let i = 0; i < 3; i++) {
    st.wp[i] = (st.wp[i] + st.wd[i]) & 16383;
    st.wa[i] += (st.wt[i] - st.wa[i]) >> 2;
  }
  for (let c = 0; c < 256; c++) {
    let v = 128;
    for (let i = 0; i < 3; i++) v += (st.wa[i] * SIN[((i + 1) * c * 4 - (st.wp[i] >> 4) + 256) & 1023]) >> 14;
    rowc[c] = v;
  }
  for (let i = NSP; i < NSP + NBP; i++) plumeInto(st, i, rowc, 256, 8);
  for (let c = 0; c < 64; c++) {
    const v = rowc[c * 4];
    st.tl[ri * 64 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  // the small cloud: plumes, and a mottle of cells eight columns wide that lasts three rows
  const gy = Math.floor(st.bc / 3);
  const gf = Math.floor(((st.bc - gy * 3) * 256) / 3);
  for (let c = 0; c < 256; c++) {
    const ix = c >> 3;
    const fx = (c & 7) << 5;
    const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
    const jx = (ix + 1) & 31;
    const a = hash(ix, gy, st.seed) & 255;
    const b = hash(jx, gy, st.seed) & 255;
    const cc = hash(ix, gy + 1, st.seed) & 255;
    const d = hash(jx, gy + 1, st.seed) & 255;
    const p = a + (((b - a) * sx) >> 8);
    const q = cc + (((d - cc) * sx) >> 8);
    const g = p + (((q - p) * gf) >> 8);
    row[c] = 128 + (((g - 128) * 52) >> 7);
  }
  for (let i = 0; i < NSP; i++) plumeInto(st, i, row, 256, 8);
  for (let c = 0; c < 256; c++) {
    const v = rowc[c] + row[c] - 128;
    st.ts[ri * 256 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  for (let i = 0; i < NSP + NBP; i++) {
    st.pc[i] = (st.pc[i] + st.pd[i]) & 16383;
    st.pg[i]++;
    if (st.pg[i] >= st.pl[i]) respawn(st, i);
  }
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  st.td1 = ((h & 255) - 128) * 22; // along the Sun's line, about +-4 degrees
  st.td2 = (((h >>> 8) & 255) - 128) * 80; // across it, about +-14
  st.tdps = (((h >>> 16) & 255) - 128) * 46; // the Sun's bearing, about +-8
  st.tdz = ((((h >>> 24) & 255) * 14) >> 8) - 10; // the size, from 4% smaller to 1% larger
  const h2 = hash(st.ep, 78, st.seed);
  st.tdcx = (h2 & 255) - 128; // where the globe sits in the frame, as a share of the room it has
  st.tdcy = ((h2 >>> 8) & 255) - 128;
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
    for (let i = 0; i < 3; i++) {
      st.wp[i] = rnd() & 16383;
      st.wa[i] = [14, 12, 8][i];
      st.wt[i] = st.wa[i];
    }
    st.wd[0] = 300;
    st.wd[1] = -340;
    st.wd[2] = 560;
    for (let i = 0; i < NSP + NBP; i++) {
      respawn(st, i);
      st.pg[i] = rnd() % st.pl[i];
    }
    for (let i = 0; i < NROW + 40; i++) birth(st);
    st.belt = rnd() % TRING;
    st.nextEp = (t + 4000) >>> 0;
    pickEpoch(st);
    st.d1 = st.td1;
    st.d2 = st.td2;
    st.dps = st.tdps;
    st.dz = st.tdz * 16;
    st.dcx = st.tdcx * 16;
    st.dcy = st.tdcy * 16;
    st.ma = 2;
    st.mb = 2;
    st.mT = t;
    st.nextMode = (t + 30000 + (rnd() % 30000)) >>> 0;
    st.nextFr = (t + 14000 + (rnd() % 20000)) >>> 0;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.d1 += (((st.td1 - st.d1) * ms) / 4000) | 0;
    st.d2 += (((st.td2 - st.d2) * ms) / 4000) | 0;
    st.dps += (((st.tdps - st.dps) * ms) / 4000) | 0;
    st.dz += (((st.tdz * 16 - st.dz) * ms) / 4000) | 0;
    st.dcx += (((st.tdcx * 16 - st.dcx) * ms) / 4000) | 0;
    st.dcy += (((st.tdcy * 16 - st.dcy) * ms) / 4000) | 0;
    st.belt += ms;
    while (st.belt >= TRING) {
      st.belt -= TRING;
      birth(st);
    }
  }
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 5000 + (hash(st.ep, 79, st.seed) % 5000)) >>> 0;
  }
  // the eye changes the number of its lobes now and then
  if (((t - st.nextMode) | 0) >= 0) {
    const h = hash(st.ep, 81, st.seed + (t & 0xffff));
    st.ma = st.mb;
    st.mb = st.ma === 2 ? ((h & 1) === 0 ? 1 : 3) : 2;
    st.mT = t;
    st.nextMode = (t + 34000 + (h % 50000)) >>> 0;
  }
  // and a front of cloud sets off round the planet, faster than the wind
  if (((t - st.nextFr) | 0) >= 0) {
    const h = hash(st.ep, 83, st.seed + (t & 0xffff));
    st.fOn = 1;
    st.fT = t;
    st.fPh = h & 4095;
    st.nextFr = (t + 52000 + (h % 60000)) >>> 0;
  }

  // where the spacecraft is: a1 toward the Sun from over the pole, a2 across, and the Sun's bearing on the panel
  const a1 = ((st.k1s * 29127) >> 12) - 9466 + st.d1; // 40 degrees a unit of the knob, from 13 degrees down the night side
  const a2 = st.d2;
  const ps = 87381 + st.dps; // the Sun stands to the upper left
  const s1 = sinA(a1);
  const c1 = cosA(a1);
  const s2 = sinA(a2);
  const c2 = cosA(a2);
  const sp = sinA(ps);
  const cp = cosA(ps);
  st.sx = (c1 * cp) >> 14;
  st.sy = (c1 * sp) >> 14;
  st.sz = s1;
  const c2s1 = (c2 * s1) >> 14;
  const s2s1 = (s2 * s1) >> 14;
  st.px = (-c2s1 * cp + s2 * sp) >> 14;
  st.py = (-c2s1 * sp - s2 * cp) >> 14;
  st.pz = (c2 * c1) >> 14;
  st.ex = (-c2 * sp - s2s1 * cp) >> 14;
  st.ey = (c2 * cp - s2s1 * sp) >> 14;
  st.ez = (s2 * c1) >> 14;
  // how near
  const zi = st.k4s >> 6;
  const zf = st.k4s & 63;
  const z0 = ZM[zi > 64 ? 64 : zi];
  const z1 = ZM[zi >= 64 ? 64 : zi + 1];
  let r8 = (z0 + (((z1 - z0) * zf) >> 6)) >> 4;
  r8 = (r8 * (4096 + st.dz)) >> 12;
  st.r8 = r8;
  st.ir = Math.floor(1048576 / r8);
  // close in, the camera looks at the pole and not at the middle of the disc
  let look = (((r8 - 244) * 256) / 92) | 0;
  look = look < 0 ? 0 : look > 256 ? 256 : look;
  let roomx = 250 - r8;
  roomx = roomx < 24 ? 24 : roomx;
  const roomy = 40;
  st.cx8 = 256 + ((st.dcx * roomx) >> 11) - ((((st.px * r8) >> 14) * look) >> 8);
  st.cy8 = 512 + ((st.dcy * roomy) >> 11) + ((((st.py * r8) >> 14) * look) >> 8);
  // the cloud's turn, the winding and the depth
  st.rot = Math.imul(67109, t) >>> 18;
  st.sw = (st.k2s * 400) >> 11;
  // the vortex is made by that same wind: with none there is no collar and no eye, with twice Venus's the collar is twice as deep
  st.colK = (st.k2s * 150) >> 11;
  st.eyeK = st.k2s >= 2048 ? 256 : st.k2s >> 3;
  st.lanK = (st.k2s * 60) >> 11;
  const k3q = st.k3s;
  st.opac = k3q < 0 ? 220 + ((k3q * 125) >> 12) : 220 + ((k3q * 360) >> 12);
  st.fr = Math.floor((st.belt * 1024) / TRING);
  // fine cloud is mixed away where the winding would draw it thinner than a couple of LEDs
  for (let k = 0; k <= NROW; k++) {
    let s = Math.floor(((k - 1) * 1024 + st.fr) / NV);
    s = s < 0 ? 0 : s > 1023 ? 1023 : s;
    const wr = (st.sw * gOf(s)) >> 10; // turns per equator-to-pole, Q8
    const sl = SIN[(s >> 2) & 255] >> 6; // the sine of the latitude, Q8
    const room = (r8 * (sl + 40)) >> 8;
    let f = 400 - Math.floor((wr * 46) / (room + 1));
    st.fw[k] = f < 30 ? 30 : f > 256 ? 256 : f;
  }
  // the eye: its centre goes round the pole in 83 s, its lobes turn once in 31 s
  const pe = Math.imul(51747, t) >>> 22;
  st.a0 = (150 * SIN[(pe + 256) & 1023]) >> 14;
  st.b0 = (150 * SIN[pe & 1023]) >> 14;
  st.psiE = Math.imul(138547, t) >>> 22;
  const mage = (t - st.mT) | 0;
  st.wB = mage >= 7000 ? 256 : Math.floor((mage * 256) / 7000);
  st.wA = 256 - st.wB;
  // the front runs round in 44 s and lasts 30
  st.fAmp = 0;
  if (st.fOn) {
    const fa = (t - st.fT) | 0;
    if (fa >= 30000) st.fOn = 0;
    else {
      st.fAmp = fa < 3000 ? Math.floor((fa * 256) / 3000) : fa > 24000 ? Math.floor(((30000 - fa) * 256) / 6000) : 256;
      st.fAng = (st.fPh + Math.floor((fa * 4096) / 44000)) & 4095;
    }
  }
  st.agP = Math.imul(23873, t) >>> 22;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const px = st.px;
  const py = st.py;
  const pz = st.pz;
  const ex = st.ex;
  const ey = st.ey;
  const ez = st.ez;
  const ir = st.ir;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const rot = st.rot;
  const sw = st.sw;
  const opac = st.opac;
  const fr = st.fr;
  const head = st.head;
  const tl = st.tl;
  const ts = st.ts;
  const fw = st.fw;
  const a0 = st.a0;
  const b0 = st.b0;
  const psiE = st.psiE;
  const wA = st.wA;
  const wB = st.wB;
  const ma = st.ma;
  const mb = st.mb;
  const fAmp = st.fAmp;
  const fAng = st.fAng;
  const agP = st.agP;
  const colK = st.colK;
  const eyeK = st.eyeK;
  const lanK = st.lanK;
  for (let y = 0; y < H; y++) {
    const Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const Y2 = Yq * Yq;
    if (Y2 >= ONE + HALO) continue; // a LED nothing is written to stays dark
    const ys = Yq * sy;
    const ye = Yq * ey;
    const yp = Yq * py;
    for (let x = 0; x < W; x++) {
      const Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // past the limb: the lit haze, which reaches a little round the night side
        if (rho2 >= ONE + HALO) continue;
        let m = (Xq * sx + ys) >> 18;
        m = m < -256 ? -256 : m > 256 ? 256 : m;
        const hv = (HZ[(rho2 - ONE) >> 14] * SUNH[m + 256]) >> 8;
        const d = DCOL[hv];
        display.setPixel(x, y, d & 255, (d >> 8) & 255, d >> 16);
        continue;
      }
      const Z = ZT[rho2 >> 13];
      const a = (Xq * sx + ys + Z * sz) >> 14;
      const b = (Xq * ex + ye + Z * ez) >> 14;
      const c = (Xq * px + yp + Z * pz) >> 14;
      const ac = c < 0 ? -c : c;
      let s;
      let rp2 = 0;
      if (ac < CSW) s = ASN[ac >> 2];
      else {
        rp2 = a * a + b * b;
        const j = rp2 >> 10;
        s = ACS[j > 4096 ? 4096 : j];
      }
      const phi = atan2q(b, a);
      // the cloud: two rows of the belt at the longitude the wind has carried this latitude to
      const wl = (phi << 2) - ((GS[s] * sw) >> 6);
      const lon = (wl - rot) & 16383;
      const q = s * NV - fr + 1024;
      const k0 = q >> 10;
      const wq = (q & 1023) >> 2;
      const rA = ((head + 1 - k0) & 63) << 6;
      const rB = ((head - k0) & 63) << 6;
      const cs = lon >> 6;
      const fs = (lon & 63) << 2;
      const cs1 = (cs + 1) & 255;
      let u0 = ts[(rA << 2) + cs];
      u0 += ((ts[(rA << 2) + cs1] - u0) * fs) >> 8;
      let u1 = ts[(rB << 2) + cs];
      u1 += ((ts[(rB << 2) + cs1] - u1) * fs) >> 8;
      let tau = u0 + (((u1 - u0) * wq) >> 8);
      const fwk = fw[k0];
      if (fwk < 256) {
        // where the small cloud is mixed away, the sheet is pulled toward the broad cloud alone
        const cl = lon >> 8;
        const fl = lon & 255;
        const cl1 = (cl + 1) & 63;
        let v0 = tl[rA + cl];
        v0 += ((tl[rA + cl1] - v0) * fl) >> 8;
        let v1 = tl[rB + cl];
        v1 += ((tl[rB + cl1] - v1) * fl) >> 8;
        const co = v0 + (((v1 - v0) * wq) >> 8);
        tau = co + (((tau - co) * fwk) >> 8);
      }
      tau -= (LANE[s] * lanK) >> 8;
      // the collar and the eye, measured from the vortex centre
      if (rp2 !== 0 && c > 0) {
        const da = a - a0;
        const db = b - b0;
        const i = (da * da + db * db) >> 12;
        if (i < NEY) {
          tau += (COL[i] * colK) >> 8;
          const e = EYE[i];
          if (e > 0) {
            const pe = atan2q(db, da) >> 2;
            const tw = TWT[i] - psiE;
            let lobe = (16384 + SIN[(pe * ma + tw) & 1023]) * wA;
            lobe += (16384 + SIN[(pe * mb + tw) & 1023]) * wB;
            lobe >>= 15; // 0 to 256
            lobe = (lobe * lobe) >> 8;
            tau -= (((e * (30 + ((lobe * 236) >> 8))) >> 8) * eyeK) >> 8;
          }
        }
      }
      if (fAmp > 0 && s < 720) {
        // the front is wound by the same wind as the cloud it overtakes
        const dl = (((fAng << 2) - wl) & 16383) >> 6;
        const f = FRT[dl];
        if (f > 0) tau += (((f * FLT[s >> 4]) >> 8) * fAmp * 150) >> 16;
      }
      // toward the limb the slant path through the haze washes the markings out
      const zi = Z >> 4;
      if (zi < 96) tau = 128 + (((tau - 128) * (64 + 2 * zi)) >> 8);
      let tq = (tau * opac) >> 8;
      tq = tq < 14 ? 14 : tq > 255 ? 255 : tq;
      // the two lights
      let mi = a >> 4;
      mi = mi < -256 ? -256 : mi > 256 ? 256 : mi;
      mi += 256;
      if (mi >= 269) {
        // full day: the Sun drowns the ground's glow
        let dv = (REF[tq] * SUNF[mi]) >> 8;
        if (zi < 72) dv += (RIM[zi] * SUNH[mi]) >> 8;
        dv = dv > 255 ? 255 : dv;
        const d = DCOL[dv];
        display.setPixel(x, y, d & 255, (d >> 8) & 255, d >> 16);
        continue;
      }
      let r = 0;
      let g = 0;
      let bl = 0;
      if (mi > 179) {
        // twilight: what sunlight is left
        let dv = (REF[tq] * SUNF[mi]) >> 8;
        if (zi < 72) dv += (RIM[zi] * SUNH[mi]) >> 8;
        dv = dv > 255 ? 255 : dv;
        const d = DCOL[dv];
        r = d & 255;
        g = (d >> 8) & 255;
        bl = d >> 16;
      }
      const nm = NMK[mi];
      const xq = (tq * IMU[zi]) >> 8;
      if (xq < 1023) {
        const n = NCOL[(EXPT[xq] * nm) >> 8];
        r += n & 255;
        g += (n >> 8) & 255;
        bl += n >> 16;
      }
      if (zi < 112) {
        // the oxygen airglow, thin, so brightest edge on
        const ag = (((AGL[zi] * nm) >> 8) * (190 + (SIN[((phi >> 1) + agP) & 1023] >> 8))) >> 8;
        r += ag >> 3;
        g += (ag * 96) >> 8;
        bl += (ag * 190) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
