// ===== Patternflow pattern =====
// Title:   Evening Peak
// Family:  citylights
// Idea:    A made-up rocky world with a civilisation on it, seen whole from a probe that keeps the Sun off to one side: the planet turns its cities out of the afternoon and across the evening terminator, and there the street lamps strike one by one, a pink glow of neon that warms through red to sodium orange as they move off into the night, so that a band of rose stands just behind the line of sunset and the lace of towns and highways beyond it is gold; the demand on the grid peaks in that same band, lightning in the storms brings its lines down, and when one faults the load it carried shoves onto its neighbours, the ones already near their limit run hot, flash blue-white and trip, and the dark runs along the evening from substation to substation, each one closed again after a few seconds from a live neighbour or its own plant, so the towns come back rose first, a few at a time; by day the same world shows its seas, its ice and its weather, the cloud tops white to the terminator and the Sun's glint on the open sea.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Earth at night in the Black Marble composites of the Suomi NPP day-night band (NASA, 2012), where cities string along coasts, rivers and roads; the satellite pictures of the north-east before and after the blackout of 14 August 2003, when a few lines sagging into trees in Ohio set off a cascade that put out 50 million people in nine seconds; the warm-up of a sodium street lamp, which strikes in the pink of its neon starter gas and turns to the orange of the sodium D lines over several minutes, and cannot strike again until it has cooled (all from memory, not checked); the world, its continents, its grid and its day are made up, the grid is a relative neighbourhood graph of substations, a tripped substation's load is shared among its live neighbours and any part cut off from every plant goes dark with it; original, pattern round 428
// Round:   428
// ===============================
// @matrix 64x128
// @knobs Storms=-1..1, Phase=0..4, Season=-1..1, View=-1..1
//
// Knob 1: Storms. How stormy the world's weather runs. At -1 the sky is clear, the seas show dark blue with the Sun's glint on them, every lamp is sharp and a line comes down about once in fifty seconds; at 0 the cloud is broken, a storm cell over the night side flashes now and then, and a fault comes every twenty seconds or so; at 1 a storm deck covers the world, white to the terminator by day and lit orange from below over the cities by night, lightning flickers in it about once a second, and a line comes down every ten seconds, so the evening is never long without a cascade.
// Knob 2: Phase. Where the Sun stands, from 70 degrees round from the probe to 160. At 0 the world is gibbous and only a strip of night with its fresh rose lights shows at the right; at 2 the terminator runs just left of the middle; at 4 the world is a thin crescent and the night side reaches past local midnight, where two lamps in five go out.
// Knob 3: Season. Which hemisphere has its summer. At -1 the Sun stands 38 degrees south, the north is in winter, its high cities are lit all day long and the terminator leans; at 0 the Sun swings only 10 degrees either side of the equator over the year; at 1 the north has its midnight sun and its cities never light.
// Knob 4: View. Where the probe hangs. At -1 it is 35 degrees south and the southern cities fill the night side; at 0 it is 20 degrees north; at 1 it looks down from 75 degrees north, over the northern ice, and the evening line curls round the pole.

const W = 64;
const H = 128;
const TW = 256; // light and ground texture columns round the world
const TH = 128; // their rows, pole to pole in equal steps of latitude
const CW = 128; // cloud, region and glow columns
const CH = 64; // their rows
const NMAX = 144; // substations
const EMAX = 6; // lines out of one substation
const R16 = 488; // the planet's radius, 1/16 LED
const CX16 = 504; // its centre across, 1/16 LED
const CY16 = 1032; // its centre down, before the probe's drift
const DAY = 150000; // the world's day, ms
const YEAR = 397000; // its year, ms
const CP = 46000; // life of each of the two cloud layers, ms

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

// the arc tangent of q/256 for q from 0 to 256, in 1/65536 of a turn, by halving on the interpolated sine
const ATQ = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  let lo = 0;
  let hi = 8192;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) * 256 <= q * cos16(m)) lo = m;
    else hi = m;
  }
  ATQ[q] = lo;
}
// 2^22 over a whole number, so that a ratio is one multiply
const RC22 = new Int32Array(513);
for (let i = 1; i < 513; i++) RC22[i] = Math.floor(4194304 / i);
// the angle of (u, v), u and v in Q14, in 1/65536 of a turn
function atan16(v, u) {
  let ax = (u < 0 ? -u : u) >> 5;
  let ay = (v < 0 ? -v : v) >> 5;
  if (ax > 512) ax = 512;
  if (ay > 512) ay = 512;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const q = (ay * RC22[ax]) >> 6;
    const i = q >> 8;
    a = i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8);
  } else {
    const q = (ax * RC22[ay]) >> 6;
    const i = q >> 8;
    a = 16384 - (i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8));
  }
  if (u < 0) a = 32768 - a;
  if (v < 0) a = 65536 - a;
  return a & 65535;
}

// the depth of the sphere at r squared (Q28 in steps of 2^16): sqrt(1 - r^2) in Q14
const NZ = new Int32Array(4097);
for (let i = 0; i < 4097; i++) NZ[i] = isqrt((4096 - i) * 65536);

// the latitude of a sine of latitude (steps of 8 in Q14) as a texture row in Q8, row centres on whole numbers
const LATT = new Int32Array(4097);
for (let i = 0; i < 4097; i++) {
  const s = i * 8 - 16384;
  let lo = -16384;
  let hi = 16384;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) <= s) lo = m;
    else hi = m;
  }
  const q = (((lo + 16384) * TH) >> 7) - 128;
  LATT[i] = q < 0 ? 0 : q > (TH - 1) * 256 ? (TH - 1) * 256 : q;
}

// exp(-i/64) in Q16, by repeated multiplication so both twins hold the same numbers
const EXPT = new Int32Array(512);
EXPT[0] = 65536;
for (let i = 1; i < 512; i++) EXPT[i] = (EXPT[i - 1] * 64519) >>> 16;

// the panel's brightness of a linear light (Q12): its square root, 190 at full sun on white
const TONE = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) TONE[i] = (190 * isqrt(i * 4096)) >> 12;

// sunlight on the ground by the sun's height mu (Q14 in steps of 16): mu to the 3/4, Q12
const LS = new Int32Array(1025);
// and on a cloud deck, which scatters the low sun through its depth: mu (Q14 in steps of 32) to the 1/2, Q12
const LC = new Int32Array(513);
for (let i = 0; i <= 1024; i++) {
  const x = i * 16;
  const s = isqrt(x * 16384);
  LS[i] = isqrt(x * s) >> 2;
}
for (let i = 0; i <= 512; i++) LC[i] = isqrt(i * 524288) >> 2;
// the air at the limb by 1 - depth (Q14 in steps of 128), Q8: the path through it lengthens toward the edge
const RIM = new Int32Array(129);
for (let i = 0; i < 129; i++) RIM[i] = (i * i * i * i) >> 20;
// the line of sunsets, by the sun's height from -0.1 to 0.1 in steps of 64, Q8
const TWL = new Int32Array(52);
for (let i = 0; i < 52; i++) {
  const m = i * 64 - 1600;
  const d = m < -260 ? -260 - m : m + 260;
  const w = 256 - ((d * 256) / 1100 | 0);
  TWL[i] = w < 0 ? 0 : w;
}

// a high-pressure sodium lamp from the moment it strikes, in steps of 32 ms: the pink of the starter gas, the red and then
// the orange of thin sodium, and the golden white of sodium at full pressure, as multipliers of the lamp's full light, Q8
const WK = [0, 90, 20, 70, 40, 160, 30, 64, 90, 205, 40, 22, 160, 240, 112, 20, 255, 255, 186, 96];
const WR = new Int32Array(256);
const WG = new Int32Array(256);
const WB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let k = 0;
  while (k + 4 < WK.length - 4 && i > WK[k + 4]) k += 4;
  const i0 = WK[k];
  const i1 = WK[k + 4];
  const f = i1 > i0 ? (((i - i0) * 256) / (i1 - i0)) | 0 : 0;
  WR[i] = WK[k + 1] + (((WK[k + 5] - WK[k + 1]) * f) >> 8);
  WG[i] = WK[k + 2] + (((WK[k + 6] - WK[k + 2]) * f) >> 8);
  WB[i] = WK[k + 3] + (((WK[k + 7] - WK[k + 3]) * f) >> 8);
}

// the load on a substation by the hour (its hour angle from noon, 1/256 of a turn): the evening peak, Q8
const PKK = [0, 158, 50, 168, 62, 205, 71, 256, 89, 256, 107, 180, 128, 115, 171, 98, 199, 123, 213, 154, 256, 158];
const PK = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let k = 0;
  while (k + 2 < PKK.length - 2 && i > PKK[k + 2]) k += 2;
  const d0 = PKK[k];
  const d1 = PKK[k + 2];
  PK[i] = PKK[k + 1] + ((((PKK[k + 3] - PKK[k + 1]) * (i - d0)) / (d1 - d0)) | 0);
}
// the share of lamps still burning by the hour, after midnight the shops and offices go dark, Q8
const DIM = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let v = 256;
  if (i >= 132 && i < 150) v = 256 - (((i - 132) * 100) / 18 | 0);
  else if (i >= 150 && i < 200) v = 156;
  else if (i >= 200 && i < 212) v = 156 + (((i - 200) * 100) / 12 | 0);
  DIM[i] = v;
}
// the ground's colours by palette index, linear Q12: sea from shelf to deep, dry plain to forest, upland, ice
const GK = [0, 260, 560, 700, 47, 30, 90, 240, 64, 1500, 1080, 620, 127, 300, 520, 200, 128, 1250, 1050, 830, 191, 460, 470, 330, 192, 2500, 2700, 2950, 255, 3100, 3200, 3300];
const GPR = new Int32Array(256);
const GPG = new Int32Array(256);
const GPB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  let k = 0;
  while (k + 4 < GK.length - 4 && i > GK[k + 4]) k += 4;
  const i0 = GK[k];
  const i1 = GK[k + 4];
  const f = i1 > i0 && i >= i0 ? (((i - i0) * 256) / (i1 - i0)) | 0 : 0;
  const ff = f > 256 ? 256 : f;
  GPR[i] = GK[k + 1] + (((GK[k + 5] - GK[k + 1]) * ff) >> 8);
  GPG[i] = GK[k + 2] + (((GK[k + 6] - GK[k + 2]) * ff) >> 8);
  GPB[i] = GK[k + 3] + (((GK[k + 7] - GK[k + 3]) * ff) >> 8);
}
// cloud cover from the blended noise, a soft threshold, Q8
const CC = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const v = ((i - 132) * 256) / 70 | 0;
  CC[i] = v < 0 ? 0 : v > 248 ? 248 : v;
}
// the cloud of each row before the noise: the equatorial band, the clear subtropics, the storm belts, the poles
const LPK = [0, 30, 10, 22, 20, -50, 30, -40, 44, 30, 56, 34, 70, 6, 90, -10];
const LP = new Int32Array(CH);
for (let r = 0; r < CH; r++) {
  const la = (((r * 2 + 1) * 32768) / (CH * 2) | 0) - 16384;
  const dg = (((la < 0 ? -la : la) * 360) >> 16);
  let k = 0;
  while (k + 2 < LPK.length - 2 && dg > LPK[k + 2]) k += 2;
  const d0 = LPK[k];
  const d1 = LPK[k + 2];
  LP[r] = LPK[k + 1] + ((((LPK[k + 3] - LPK[k + 1]) * (dg - d0)) / (d1 - d0)) | 0);
}
// the Sun's glint on calm sea, by how close the ground's normal comes to halfway between the Sun and the probe:
// from 20 degrees off (cosine 15400 in Q14) in steps of 16, Q8
const GLT = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const q = i >= 61 ? 256 : ((i * 256) / 61) | 0;
  GLT[i] = (((q * q) >> 8) * q) >> 8;
}
// a substation's flash as it trips, by its age in steps of 16 ms, Q8
const FLT = new Int32Array(32);
for (let i = 0; i < 32; i++) {
  const up = i < 3 ? (i + 1) * 85 : 256;
  const dn = i < 3 ? 256 : ((31 - i) * (31 - i) * 256) / 841 | 0;
  FLT[i] = (up * dn) >> 8;
}
// the flash's spread by squared distance in 1/16 LED, in steps of 64, Q8
const FLG = new Int32Array(64);
for (let i = 0; i < 64; i++) FLG[i] = EXPT[i * 4 < 511 ? i * 4 : 511] >> 8;
// lightning in its cloud by its age in steps of 16 ms: three strokes, each sharp to start and fading, Q8
const BLP = [0, 255, 7, 13, 210, 6, 27, 130, 9];
const BLT = new Int32Array(40);
for (let i = 0; i < 40; i++) {
  let v = 0;
  for (let k = 0; k < 9; k += 3) {
    const s0 = BLP[k];
    const n = BLP[k + 2];
    if (i >= s0 && i < s0 + n) {
      const w = ((BLP[k + 1] * (s0 + n - i)) / n) | 0;
      if (w > v) v = w;
    }
  }
  BLT[i] = v;
}
const NBOLT = 4; // bolts at once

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
  const z0 = Math.imul(zi, 4099);
  const z1 = Math.imul(zi + 1, 4099);
  const c000 = hash(xi + z0, yi, seed) & 255;
  const c100 = hash(xi + 1 + z0, yi, seed) & 255;
  const c010 = hash(xi + z0, yi + 1, seed) & 255;
  const c110 = hash(xi + 1 + z0, yi + 1, seed) & 255;
  const c001 = hash(xi + z1, yi, seed) & 255;
  const c101 = hash(xi + 1 + z1, yi, seed) & 255;
  const c011 = hash(xi + z1, yi + 1, seed) & 255;
  const c111 = hash(xi + 1 + z1, yi + 1, seed) & 255;
  const x00 = c000 + (((c100 - c000) * fx) >> 14);
  const x10 = c010 + (((c110 - c010) * fx) >> 14);
  const x01 = c001 + (((c101 - c001) * fx) >> 14);
  const x11 = c011 + (((c111 - c011) * fx) >> 14);
  const y0 = x00 + (((x10 - x00) * fy) >> 14);
  const y1 = x01 + (((x11 - x01) * fy) >> 14);
  return y0 + (((y1 - y0) * fz) >> 14);
}

// the world, built once
const CITY = new Uint8Array(TW * TH); // the cities' own light
const TOWN = new Uint8Array(TW * TH); // towns, suburbs and highway strings
const TRK = new Uint8Array(TW * TH); // the largest town's rank at a texel: ranks under 70 stay dark
const TER = new Uint8Array(TW * TH); // the ground's palette index
const REG = new Uint8Array(CW * CH); // the substation that feeds a texel, 255 for none
const GLW = new Uint8Array(CW * CH); // the lights blurred, for cloud lit from below and the air at the limb
const CLD = new Uint8Array(CW * CH * 2); // two cloud fields
const COSL = new Int32Array(TW);
const SINL = new Int32Array(TW);
const ROWS = new Int32Array(TH);
const ROWC = new Int32Array(TH);
// substations: position (Q14), longitude, texel, base load, whether a plant, whether lit white, lines
const NX = new Int32Array(NMAX);
const NY = new Int32Array(NMAX);
const NZV = new Int32Array(NMAX);
const NLO = new Int32Array(NMAX);
const NPOP = new Int32Array(NMAX);
const NPL = new Uint8Array(NMAX);
const NWH = new Uint8Array(NMAX);
const NMG = new Uint8Array(NMAX); // how far above its base load a substation can carry before it trips, Q8 beyond the grid's mark
const DEG = new Uint8Array(NMAX);
const ADJ = new Uint8Array(NMAX * EMAX);
const QQ = new Uint8Array(NMAX); // a breadth-first queue
const MK = new Uint8Array(NMAX); // marks for it
let nN = 0;

// a texel of the 256 by 128 grid holding a point of the sphere (Q14)
function texelOf(x, y, z) {
  const r = LATT[(z + 16384) >> 3];
  const row = (r + 128) >> 8;
  const col = (atan16(y, x) >> 8) & (TW - 1);
  return (row > TH - 1 ? TH - 1 : row) * TW + col;
}

// a soft disc of light on the texture: centre column and row in Q8, the cosine of its latitude (Q14), sigma (Q8 texels), amplitude
function splat(dst, rk, uc, vc, cl, sg, amp, rank) {
  const s2 = sg * sg; // Q16
  const reach = (sg * 3) >> 8;
  const r0 = ((vc + 128) >> 8) - reach - 1;
  const r1 = ((vc + 128) >> 8) + reach + 1;
  const clc = cl < 2048 ? 2048 : cl;
  const cr = ((reach + 1) * 16384) / clc | 0;
  const c0 = (uc >> 8) - cr - 1;
  const c1 = (uc >> 8) + cr + 1;
  for (let r = r0 < 0 ? 0 : r0; r <= (r1 > TH - 1 ? TH - 1 : r1); r++) {
    const dy = r * 256 - vc;
    for (let cc = c0; cc <= c1; cc++) {
      const c = cc & (TW - 1);
      let dx = ((cc * 256 + 128 - uc) * clc) >> 14;
      const d2 = dx * dx + dy * dy;
      const q = ((d2 >> 4) * 4096 / (s2 >> 4)) | 0; // over sigma squared, Q12
      const qi = q >> 7; // steps of 1/32 of sigma squared; exp(-q/2) is EXPT at 64 q / 2
      if (qi >= 511) continue;
      const g = EXPT[qi] >> 8;
      const v = (amp * g) >> 8;
      if (v <= 0) continue;
      const k = r * TW + c;
      const s = dst[k] + v;
      dst[k] = s > 255 ? 255 : s;
      if (rk && v > 5 && rank > rk[k]) rk[k] = rank;
    }
  }
}

// a light at a point of the sphere (Q14)
function lightAt(dst, rk, x, y, z, sg, amp, rank) {
  const v8 = LATT[(z + 16384) >> 3];
  const u8 = atan16(y, x);
  const ri = (v8 + 128) >> 8;
  splat(dst, rk, u8, v8, ROWC[ri > TH - 1 ? TH - 1 : ri], sg, amp, rank);
}

function buildWorld(seed) {
  for (let c = 0; c < TW; c++) {
    const lo = ((c * 2 + 1) * 65536) / (TW * 2) | 0;
    COSL[c] = cos16(lo);
    SINL[c] = sin16(lo);
  }
  for (let r = 0; r < TH; r++) {
    const la = (((r * 2 + 1) * 32768) / (TH * 2) | 0) - 16384;
    ROWS[r] = sin16(la);
    ROWC[r] = cos16(la);
  }
  // the land: four octaves of noise, the sea level set so that about a third of the surface is dry
  const ELV = CITY; // borrowed until the lights are laid
  const hist = new Int32Array(256);
  for (let r = 0; r < TH; r++) {
    const sl = ROWS[r];
    const cl = ROWC[r];
    for (let c = 0; c < TW; c++) {
      const px = (cl * COSL[c]) >> 14;
      const py = (cl * SINL[c]) >> 14;
      let m = (vnoise(px, py, sl, 2, seed + 1) * 150 + vnoise(px, py, sl, 4, seed + 2) * 72 + vnoise(px, py, sl, 9, seed + 3) * 34) >> 8;
      m += ((vnoise(px, py, sl, 19, seed + 4) - 128) * 24) >> 8;
      m = m < 0 ? 0 : m > 255 ? 255 : m;
      ELV[r * TW + c] = m;
      hist[m] += cl >> 6;
    }
  }
  let tot = 0;
  for (let i = 0; i < 256; i++) tot += hist[i];
  let sea = 255;
  let acc = 0;
  while (sea > 0 && acc + hist[sea] < ((tot * 34) / 100 | 0)) {
    acc += hist[sea];
    sea--;
  }
  // distance to the sea in texels, up to 15, by two chamfer sweeps that wrap round the world
  const DIS = TRK; // borrowed
  for (let k = 0; k < TW * TH; k++) DIS[k] = ELV[k] > sea ? 15 : 0;
  for (let it = 0; it < 2; it++) {
    for (let r = 0; r < TH; r++) {
      for (let c = 0; c < TW; c++) {
        const k = r * TW + c;
        let d = DIS[k];
        if (d === 0) continue;
        const l = DIS[r * TW + ((c - 1) & (TW - 1))] + 1;
        if (l < d) d = l;
        if (r > 0) {
          const u = DIS[k - TW] + 1;
          if (u < d) d = u;
        }
        DIS[k] = d;
      }
    }
    for (let r = TH - 1; r >= 0; r--) {
      for (let c = TW - 1; c >= 0; c--) {
        const k = r * TW + c;
        let d = DIS[k];
        if (d === 0) continue;
        const l = DIS[r * TW + ((c + 1) & (TW - 1))] + 1;
        if (l < d) d = l;
        if (r < TH - 1) {
          const u = DIS[k + TW] + 1;
          if (u < d) d = u;
        }
        DIS[k] = d;
      }
    }
  }
  // the ground: sea by depth, land by wetness and height, ice at the poles and on the high ranges
  for (let r = 0; r < TH; r++) {
    const sl = ROWS[r];
    const cl = ROWC[r];
    const dg = ((sl < 0 ? -sl : sl) * 90) >> 14;
    for (let c = 0; c < TW; c++) {
      const k = r * TW + c;
      const m = ELV[k];
      let v;
      if (m <= sea) {
        const d = (sea - m) * 3;
        v = d > 47 ? 47 : d;
        if (dg > 78) v = 200 + ((dg - 78) * 4 > 55 ? 55 : (dg - 78) * 4);
      } else {
        const px = (cl * COSL[c]) >> 14;
        const py = (cl * SINL[c]) >> 14;
        const wet = (vnoise(px, py, sl, 3, seed + 5) * 170 + vnoise(px, py, sl, 7, seed + 6) * 86) >> 8;
        const coast = DIS[k] < 6 ? (6 - DIS[k]) * 10 : 0;
        let wv = wet + coast - (dg > 18 && dg < 34 ? 30 : 0);
        wv = wv < 0 ? 0 : wv > 255 ? 255 : wv;
        if (m > sea + 52) v = 128 + (wv >> 2);
        else v = 64 + (wv >> 2);
        if (dg > 72 || m > sea + 84) v = 200 + ((dg - 66) > 0 ? (dg - 66) * 2 : 0);
        if (v > 255) v = 255;
      }
      TER[k] = v;
    }
  }
  // substations at the cities, mostly on the coasts, none on the ice
  nN = 0;
  for (let k = 0; k < 6000 && nN < NMAX; k++) {
    const h1 = hash(k, 101, seed);
    const h2 = hash(k, 102, seed);
    const z = ((h1 & 32767) - 16384) | 0;
    if (z > 15000 || z < -15000) continue;
    const lo = (h1 >>> 15) & 65535;
    const cz = isqrt(268435456 - z * z);
    const x = (cz * cos16(lo)) >> 14;
    const y = (cz * sin16(lo)) >> 14;
    const t = texelOf(x, y, z);
    if (TER[t] < 64 || TER[t] >= 200) continue;
    const d = DIS[t];
    // people gather where the land is kind: a slow field leaves whole interiors empty and crowds some coasts
    let fe = (vnoise(x, y, z, 3, seed + 7) - 100) * 5;
    fe = fe < 0 ? 0 : fe > 256 ? 256 : fe;
    const acp = ((d <= 2 ? 255 : d <= 5 ? 120 : 50) * fe) >> 8;
    if ((h2 & 255) >= acp) continue;
    let ok = true;
    for (let j = 0; j < nN; j++) {
      if (((x * NX[j] + y * NY[j] + z * NZV[j]) >> 14) > 16334) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    NX[nN] = x;
    NY[nN] = y;
    NZV[nN] = z;
    NLO[nN] = lo;
    NPOP[nN] = 30 + ((225 * 14) / (14 + nN) | 0);
    NPL[nN] = nN % 6 === 0 || (h2 >>> 8) % 11 === 0 ? 1 : 0;
    NWH[nN] = (h2 >>> 16) % 7 === 0 ? 1 : 0;
    NMG[nN] = hash(k, 103, seed) % 56;
    DEG[nN] = 0;
    nN++;
  }
  // the lines: a relative neighbourhood graph, short sea crossings allowed, the rest over land
  for (let i = 0; i < nN; i++) {
    for (let j = i + 1; j < nN; j++) {
      const dij = (NX[i] * NX[j] + NY[i] * NY[j] + NZV[i] * NZV[j]) >> 14;
      if (dij < 15700) continue; // farther than 17 degrees
      if (DEG[i] >= EMAX || DEG[j] >= EMAX) continue;
      let rng = true;
      for (let k = 0; k < nN; k++) {
        if (k === i || k === j) continue;
        const dik = (NX[i] * NX[k] + NY[i] * NY[k] + NZV[i] * NZV[k]) >> 14;
        if (dik <= dij) continue;
        const djk = (NX[j] * NX[k] + NY[j] * NY[k] + NZV[j] * NZV[k]) >> 14;
        if (djk > dij) {
          rng = false;
          break;
        }
      }
      if (!rng) continue;
      if (dij < 16330) {
        let wet = 0;
        for (let s = 1; s < 4; s++) {
          const mx = NX[i] * (4 - s) + NX[j] * s;
          const my = NY[i] * (4 - s) + NY[j] * s;
          const mz = NZV[i] * (4 - s) + NZV[j] * s;
          const ln = isqrt(((mx >> 4) * (mx >> 4) + (my >> 4) * (my >> 4) + (mz >> 4) * (mz >> 4))) || 1;
          const t = texelOf(((mx >> 4) * 16384) / ln | 0, ((my >> 4) * 16384) / ln | 0, ((mz >> 4) * 16384) / ln | 0);
          if (TER[t] < 64) wet++;
        }
        if (wet > 0) continue;
      }
      ADJ[i * EMAX + DEG[i]] = j;
      DEG[i]++;
      ADJ[j * EMAX + DEG[j]] = i;
      DEG[j]++;
    }
  }
  // every island of the grid holds a plant: the largest city of one that has none
  MK.fill(0);
  for (let i = 0; i < nN; i++) {
    if (MK[i]) continue;
    let qh = 0;
    let qt = 0;
    QQ[qt++] = i;
    MK[i] = 1;
    let plant = 0;
    let big = i;
    while (qh < qt) {
      const a = QQ[qh++];
      if (NPL[a]) plant = 1;
      if (NPOP[a] > NPOP[big]) big = a;
      for (let e = 0; e < DEG[a]; e++) {
        const b = ADJ[a * EMAX + e];
        if (!MK[b]) {
          MK[b] = 1;
          QQ[qt++] = b;
        }
      }
    }
    if (!plant) NPL[big] = 1;
  }
  // the lights: each city a bright core, its suburbs, the towns strung along its lines, and towns scattered near the coasts
  CITY.fill(0);
  TOWN.fill(0);
  TRK.fill(0);
  for (let i = 0; i < nN; i++) {
    const p = NPOP[i];
    lightAt(CITY, null, NX[i], NY[i], NZV[i], 190 + p, 80 + ((p * 175) >> 8), 0);
    // the sprawl round it, ranked so that only the largest cities show it
    lightAt(TOWN, TRK, NX[i], NY[i], NZV[i], 420 + p * 2, 44 + (p >> 3), 20 + (p >> 2));
    const ns = p >> 3;
    for (let s = 0; s < ns; s++) {
      const h = hash(i, 200 + s, seed);
      const a = h & 65535;
      const rr = 150 + ((h >>> 16) & 255) * (60 + p) / 256 | 0; // up to about 3 degrees out, Q14 radians
      // a step off the city along the tangent plane
      const ex = -NY[i];
      const ey = NX[i];
      const el = isqrt(ex * ex + ey * ey) || 1;
      const tx = (ex * 16384) / el | 0;
      const ty = (ey * 16384) / el | 0;
      const bx = (NY[i] * 0 - NZV[i] * ty) >> 14;
      const by = (NZV[i] * tx) >> 14;
      const bz = (NX[i] * ty - NY[i] * tx) >> 14;
      const ca = cos16(a);
      const sa = sin16(a);
      const ox = ((tx * ca + bx * sa) >> 14) * rr >> 14;
      const oy = ((ty * ca + by * sa) >> 14) * rr >> 14;
      const oz = ((bz * sa) >> 14) * rr >> 14;
      const qx = NX[i] + ox;
      const qy = NY[i] + oy;
      const qz = NZV[i] + oz;
      const t = texelOf(qx, qy, qz);
      if (TER[t] < 64 || TER[t] >= 200) continue;
      lightAt(TOWN, TRK, qx, qy, qz, 150 + ((h >>> 24) & 63), 50 + ((h >>> 8) & 63), (h >>> 20) & 191);
    }
  }
  for (let i = 0; i < nN; i++) {
    for (let e = 0; e < DEG[i]; e++) {
      const j = ADJ[i * EMAX + e];
      if (j < i) continue;
      const dij = (NX[i] * NX[j] + NY[i] * NY[j] + NZV[i] * NZV[j]) >> 14;
      const n = 1 + ((isqrt((16384 - dij) * 32768) / 460) | 0); // a town every 1.6 degrees or so
      for (let s = 1; s < n; s++) {
        const h = hash(i * 64 + j, 300 + s, seed);
        if ((h & 3) === 0) continue;
        const mx = NX[i] * (n - s) + NX[j] * s;
        const my = NY[i] * (n - s) + NY[j] * s;
        const mz = NZV[i] * (n - s) + NZV[j] * s;
        const ln = isqrt((((mx / n) | 0) * ((mx / n) | 0) + ((my / n) | 0) * ((my / n) | 0) + ((mz / n) | 0) * ((mz / n) | 0))) || 1;
        const qx = (((mx / n) | 0) * 16384) / ln | 0;
        const qy = (((my / n) | 0) * 16384) / ln | 0;
        const qz = (((mz / n) | 0) * 16384) / ln | 0;
        lightAt(TOWN, TRK, qx, qy, qz, 170 + ((h >>> 8) & 63), 34 + ((h >>> 16) & 63), 120 + ((h >>> 24) % 136));
      }
    }
  }
  for (let k = 0; k < 7000; k++) {
    const h1 = hash(k, 401, seed);
    const h2 = hash(k, 402, seed);
    const z = ((h1 & 32767) - 16384) | 0;
    if (z > 15000 || z < -15000) continue;
    const lo = (h1 >>> 15) & 65535;
    const cz = isqrt(268435456 - z * z);
    const x = (cz * cos16(lo)) >> 14;
    const y = (cz * sin16(lo)) >> 14;
    const t = texelOf(x, y, z);
    if (TER[t] < 64 || TER[t] >= 200) continue;
    const d = DIS[t];
    let fe = (vnoise(x, y, z, 3, seed + 7) - 90) * 4;
    fe = fe < 0 ? 0 : fe > 256 ? 256 : fe;
    if ((h2 & 255) >= (((d <= 3 ? 200 : d <= 7 ? 90 : 30) * fe) >> 8)) continue;
    lightAt(TOWN, TRK, x, y, z, 170 + ((h2 >>> 8) & 63), 44 + ((h2 >>> 16) & 63), (h2 >>> 24) % 150);
  }
  // the built-up land itself: a dim gold over most of the plains, thickest near the coasts, thin in the uplands and gone on the ice
  for (let r = 0; r < TH; r++) {
    const sl = ROWS[r];
    const cl = ROWC[r];
    for (let c = 0; c < TW; c++) {
      const k = r * TW + c;
      const tk = TER[k];
      if (tk < 64 || tk >= 200) continue;
      const px = (cl * COSL[c]) >> 14;
      const py = (cl * SINL[c]) >> 14;
      let u = (vnoise(px, py, sl, 6, seed + 21) * 160 + vnoise(px, py, sl, 13, seed + 22) * 96) >> 8;
      u += DIS[k] < 8 ? (8 - DIS[k]) * 9 : 0;
      if (tk >= 128) u -= 40;
      u = (u - 120) >> 1;
      if (u <= 0) continue;
      const v = TOWN[k] + (u > 40 ? 40 : u);
      TOWN[k] = v > 255 ? 255 : v;
      TRK[k] = 255;
    }
  }
  // which substation feeds each texel of the coarse grid, and the lights blurred onto it
  for (let r = 0; r < CH; r++) {
    const la = (((r * 2 + 1) * 32768) / (CH * 2) | 0) - 16384;
    const sl = sin16(la);
    const cl = cos16(la);
    for (let c = 0; c < CW; c++) {
      const px = (cl * COSL[c * 2]) >> 14; // the 256-column angles at even columns sit half a fine texel off; close enough to choose a feeder
      const py = (cl * SINL[c * 2]) >> 14;
      let best = 255;
      let bd = 16180; // within 9 degrees
      for (let i = 0; i < nN; i++) {
        const d = (px * NX[i] + py * NY[i] + sl * NZV[i]) >> 14;
        if (d > bd) {
          bd = d;
          best = i;
        }
      }
      REG[r * CW + c] = best;
      const k = r * 2 * TW + c * 2;
      const s = CITY[k] + CITY[k + 1] + CITY[k + TW] + CITY[k + TW + 1] + TOWN[k] + TOWN[k + 1] + TOWN[k + TW] + TOWN[k + TW + 1];
      CLD[r * CW + c] = s >> 3; // the coarse light, borrowed until the blur
    }
  }
  // four passes of a three by three box, back and forth between the second cloud field and the glow
  for (let it = 0; it < 4; it++) {
    const src = it === 2 ? GLW : CLD;
    const so0 = it === 1 || it === 3 ? CW * CH : 0;
    for (let r = 0; r < CH; r++) {
      for (let c = 0; c < CW; c++) {
        let s = 0;
        for (let dr = -1; dr <= 1; dr++) {
          const rr = r + dr < 0 ? 0 : r + dr > CH - 1 ? CH - 1 : r + dr;
          for (let dc = -1; dc <= 1; dc++) s += src[so0 + rr * CW + ((c + dc) & (CW - 1))];
        }
        const v = (s * 57) >> 9;
        if (it === 0 || it === 2) CLD[CW * CH + r * CW + c] = v;
        else GLW[r * CW + c] = v;
      }
    }
  }
  // the night light as the panel reads it: the cities and the towns their rank lets through, in one texture, softened by a
  // [1 2 1] pass each way so that no lit place is narrower than two texels and a town is a smudge, never a lone LED
  for (let k = 0; k < TW * TH; k++) {
    let gt = (TRK[k] - 70) * 6;
    gt = gt < 0 ? 0 : gt > 256 ? 256 : gt;
    const v = CITY[k] + ((TOWN[k] * gt) >> 8);
    TOWN[k] = v > 255 ? 255 : v;
  }
  for (let r = 0; r < TH; r++) {
    for (let c = 0; c < TW; c++) {
      const k = r * TW + c;
      CITY[k] = (TOWN[r * TW + ((c - 1) & (TW - 1))] + TOWN[k] * 2 + TOWN[r * TW + ((c + 1) & (TW - 1))] + 2) >> 2;
    }
  }
  for (let r = 0; r < TH; r++) {
    const ru = r > 0 ? r - 1 : 0;
    const rd = r < TH - 1 ? r + 1 : TH - 1;
    for (let c = 0; c < TW; c++) TOWN[r * TW + c] = (CITY[ru * TW + c] + CITY[r * TW + c] * 2 + CITY[rd * TW + c] + 2) >> 2;
  }
  CITY.set(TOWN);
  // two cloud fields, stretched along the parallels, on the row's climate
  for (let r = 0; r < CH; r++) {
    const la = (((r * 2 + 1) * 32768) / (CH * 2) | 0) - 16384;
    const sl = sin16(la);
    const cl = cos16(la);
    for (let c = 0; c < CW; c++) {
      const px = (cl * COSL[c * 2]) >> 14;
      const py = (cl * SINL[c * 2]) >> 14;
      for (let l = 0; l < 2; l++) {
        const s = seed + 40 + l * 16;
        let n = vnoise(px, py, sl * 2, 3, s) * 112 + vnoise(px, py, sl * 2, 6, s + 1) * 74 + vnoise(px, py, sl * 2, 13, s + 2) * 44 + vnoise(px, py, sl * 2, 26, s + 3) * 26;
        n >>= 8;
        n = 128 + (((n - 128) * 320) >> 8) + LP[r];
        CLD[(l * CH + r) * CW + c] = n < 0 ? 0 : n > 255 ? 255 : n;
      }
    }
  }
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    spq: 0, yq: 0, wq: new Int32Array(3), // the day, the year and the probe's three drifts, 1/1024 of a 1/65536 turn
    lyB: new Int32Array(2), lyO: new Int32Array(2), lyN: new Int32Array(2), lyV: new Int32Array(2), // cloud layers: birth, offset, count, drift
    // the grid
    ns: new Uint8Array(NMAX), // 0 live, 1 tripping, 2 dark, 3 striking
    tm: new Int32Array(NMAX), // time left in a state, ms
    ag: new Int32Array(NMAX), // time since the lamps struck, ms
    nb: new Int32Array(NMAX), // how much of a substation's light is on, Q8
    fl: new Int32Array(NMAX), // time since its flash, ms, or -1
    ex: new Int32Array(NMAX), // load shoved onto it by fallen neighbours, Q8, easing off as the operators reroute
    sg: new Int32Array(NMAX), // how far its voltage sags under the load, Q8
    ht: new Int32Array(NMAX), // the heat in its lines from running over the limit: they sag until one touches a tree
    nh: new Int32Array(NMAX), // its hour, 1/65536 of a turn from noon
    nv: new Int32Array(NMAX * 3), // its position this frame
    nextF: 0,
    // lightning: the substation it strikes near, its age, its strength, how far off the substation, 1/16 LED
    bn: new Int32Array(NBOLT), bt: new Int32Array(NBOLT), ba: new Int32Array(NBOLT),
    bx: new Int32Array(NBOLT), by: new Int32Array(NBOLT),
    nextL: 0,
    // per frame, from update
    spin: 0, cy16: CY16, sb: 0, cb: 0, ha: 0,
    S: new Int32Array(3), so: 0, HV: new Int32Array(3),
    lw: new Int32Array(2), lo: new Int32Array(2),
    par: 0, full: true, HOLD: new Uint8Array(W * H * 3), // a third of the LEDs are shaded each frame, the rest keep the last
    FB: new Uint8Array(W * H * 3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  buildWorld(st.seed);
  st.built = true;
}

// the probe's drifts, ms: its latitude, its height on the panel, the Sun's angle
const WP = [233000, 181000, 311000];
const WQ0 = [9000, 41000, 22000];

function cloudLayer(st, l) {
  const n = st.lyN[l];
  st.lyO[l] = hash(n, 50 + l, st.seed) & 65535;
  st.lyV[l] = ((hash(n, 60 + l, st.seed) & 255) - 128) * 16; // drift against the ground, 1/65536 turn per 64 ms
}

// the substations cut off from every live plant start to fall
function island(st, t) {
  MK.fill(0);
  let qh = 0;
  let qt = 0;
  for (let i = 0; i < nN; i++) {
    if (NPL[i] && (st.ns[i] === 0 || st.ns[i] === 3)) {
      MK[i] = 1;
      QQ[qt++] = i;
    }
  }
  while (qh < qt) {
    const a = QQ[qh++];
    for (let e = 0; e < DEG[a]; e++) {
      const b = ADJ[a * EMAX + e];
      if (!MK[b] && (st.ns[b] === 0 || st.ns[b] === 3)) {
        MK[b] = 1;
        QQ[qt++] = b;
      }
    }
  }
  for (let i = 0; i < nN; i++) {
    if (!MK[i] && (st.ns[i] === 0 || st.ns[i] === 3)) {
      st.ns[i] = 1;
      st.tm[i] = 150 + (hash(i, t, st.seed) % 450);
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
    st.spq = (hash(1, 7, st.seed) & 65535) << 10;
    st.yq = 16384 << 10;
    for (let i = 0; i < 3; i++) st.wq[i] = WQ0[i] << 10;
    st.lyB[0] = (t - 12000) | 0;
    st.lyB[1] = (t - 35000) | 0;
    st.lyN[0] = 0;
    st.lyN[1] = 1;
    cloudLayer(st, 0);
    cloudLayer(st, 1);
    for (let i = 0; i < nN; i++) {
      st.ns[i] = 0;
      st.ag[i] = 60000;
      st.nb[i] = 256;
      st.fl[i] = -1;
      st.ex[i] = 0;
    }
    st.nextF = (t + 4000 + (hash(2, 7, st.seed) % 4000)) | 0;
    for (let k = 0; k < NBOLT; k++) st.bn[k] = -1;
    st.nextL = (t + 1500) | 0;
  } else {
    st.par = st.par === 2 ? 0 : st.par + 1;
    st.k1s += ((t1 - st.k1s) * ms / 300) | 0;
    st.k2s += ((t2 - st.k2s) * ms / 300) | 0;
    st.k3s += ((t3 - st.k3s) * ms / 300) | 0;
    st.k4s += ((t4 - st.k4s) * ms / 300) | 0;
  }
  st.spq = (st.spq + ms * ((67108864 / DAY) | 0)) & 67108863;
  st.yq = (st.yq + ms * ((67108864 / YEAR) | 0)) & 67108863;
  for (let i = 0; i < 3; i++) st.wq[i] = (st.wq[i] + ms * ((67108864 / WP[i]) | 0)) & 67108863;
  const spin = st.spq >> 10;
  st.spin = spin;
  // the probe: View sets its latitude, 35 degrees south to 75 north, and it sways 7 degrees; the planet's centre sways 2 LEDs up and down
  const beta = 3641 + ((st.k4s * 10012) >> 12) + ((sin16(st.wq[0] >> 10) * 1274) >> 14);
  st.sb = sin16(beta);
  st.cb = cos16(beta);
  st.cy16 = CY16 + ((sin16(st.wq[1] >> 10) * 32) >> 14);
  // the Sun: Phase sets its angle round from the probe, 70 to 160 degrees, swaying 6; Season and the year set its latitude
  const ha = 12743 + ((st.k2s * 4096) >> 10) + ((sin16(st.wq[2] >> 10) * 1092) >> 14);
  st.ha = ha;
  const dl = ((st.k3s * 6918) >> 12) + ((sin16(st.yq >> 10) * 1820) >> 14);
  const sd = sin16(dl);
  const cd = cos16(dl);
  const S = st.S;
  S[0] = (cd * cos16(ha)) >> 14;
  S[1] = -((cd * sin16(ha)) >> 14);
  S[2] = sd;
  // halfway between the Sun and the probe, for the glint
  {
    const hx = S[0] + st.cb;
    const hy = S[1];
    const hz = S[2] + st.sb;
    const hl = isqrt(hx * hx + hy * hy + hz * hz) || 1;
    st.HV[0] = ((hx * 16384) / hl) | 0;
    st.HV[1] = ((hy * 16384) / hl) | 0;
    st.HV[2] = ((hz * 16384) / hl) | 0;
  }
  // clouds: two layers a half life apart, each drifting its own way over the ground
  for (let l = 0; l < 2; l++) {
    if (((t - st.lyB[l]) | 0) >= CP) {
      st.lyB[l] = (st.lyB[l] + CP) | 0;
      st.lyN[l] += 2;
      cloudLayer(st, l);
    }
    const age = (t - st.lyB[l]) | 0;
    st.lw[l] = age < CP / 2 ? ((age * 512) / CP) | 0 : (((CP - age) * 512) / CP) | 0;
    st.lo[l] = (st.lyO[l] + ((age >> 6) * st.lyV[l] >> 8)) & 65535;
  }

  // the grid: where each substation is, its hour and its load against its limit
  const cs = cos16(spin);
  const ss = sin16(spin);
  const g = 256; // the demand at the peak, Q8 of a substation's base load
  const mg = 280; // the limit before a substation's own margin
  st.so = (st.k1s * 140) >> 12; // the storms thicken the cloud, in steps of the cover's noise
  let changed = false;
  for (let i = 0; i < nN; i++) {
    const x = (NX[i] * cs - NY[i] * ss) >> 14;
    const y = (NX[i] * ss + NY[i] * cs) >> 14;
    st.nv[i * 3] = x;
    st.nv[i * 3 + 1] = y;
    st.nv[i * 3 + 2] = NZV[i];
    st.nh[i] = (NLO[i] + spin + ha) & 65535;
    if (st.fl[i] >= 0) {
      st.fl[i] += ms;
      if (st.fl[i] >= 512) st.fl[i] = -1;
    }
    const s = st.ns[i];
    if (s === 0) {
      st.ag[i] = st.ag[i] + ms > 60000 ? 60000 : st.ag[i] + ms;
      st.nb[i] = 256;
      st.ex[i] -= (st.ex[i] * ms) >> 15;
      const ld = ((NPOP[i] * PK[st.nh[i] >> 8] * g) >> 16) + (st.ex[i] >> 8);
      const cap = (NPOP[i] * (mg + NMG[i])) >> 8;
      const u = ((ld * 256) / cap) | 0;
      const sg = u > 170 ? ((u - 170) * 2 > 200 ? 200 : (u - 170) * 2) : 0;
      st.sg[i] = sg;
      if (u > 256) st.ht[i] += (u - 256) * ms;
      else st.ht[i] -= (st.ht[i] * ms) >> 12;
      if (st.ht[i] > 120000) {
        st.ns[i] = 1;
        st.tm[i] = 120 + (hash(i, t, st.seed + 1) % 300);
        st.ht[i] = 0;
      }
    } else if (s === 1) {
      st.tm[i] -= ms;
      if (st.tm[i] <= 0) {
        st.ns[i] = 2;
        st.fl[i] = 0;
        // the operators need a while to isolate the fault before they try it again
        st.tm[i] = 6000 + (hash(i, t, st.seed + 2) % 5000);
        changed = true;
        // its load goes to its live neighbours, three quarters of it shared among them
        let live = 0;
        for (let e = 0; e < DEG[i]; e++) if (st.ns[ADJ[i * EMAX + e]] === 0) live++;
        if (live > 0) {
          const ld = ((NPOP[i] * PK[st.nh[i] >> 8] * g) >> 16) + (st.ex[i] >> 8);
          const sh = ((ld * 3) >> 2) / live | 0;
          for (let e = 0; e < DEG[i]; e++) {
            const b = ADJ[i * EMAX + e];
            if (st.ns[b] === 0) st.ex[b] += sh << 8;
          }
        }
        st.ex[i] = 0;
      }
    } else if (s === 2) {
      // a dark substation is closed again from a live neighbour, or from its own plant; the lamps strike a second and a half later
      st.tm[i] -= ms;
      if (st.tm[i] <= 0) {
        let ok = NPL[i] === 1;
        for (let e = 0; e < DEG[i] && !ok; e++) {
          const b = st.ns[ADJ[i * EMAX + e]];
          if (b === 0 || b === 3) ok = true;
        }
        if (ok) {
          st.ns[i] = 3;
          st.tm[i] = 1500;
        } else st.tm[i] = 400;
      }
    } else if (s === 3) {
      st.tm[i] -= ms;
      if (st.tm[i] <= 0) {
        st.ns[i] = 0;
        st.ag[i] = 0;
      }
    }
    if (st.ns[i] !== 0) {
      st.nb[i] -= (ms * 256) / 140 | 0;
      if (st.nb[i] < 0) st.nb[i] = 0;
    }
  }
  if (changed) island(st, t);
  // a fault: now and then a line goes down under a substation in the evening, more often the stormier the weather
  if (((t - st.nextF) | 0) >= 0) {
    const M = st.k1s >= 0 ? 20000 - ((st.k1s * 5) >> 1) : 20000 - st.k1s * 7; // storms bring the lines down
    let hit = -1;
    for (let k = 0; k < 16 && hit < 0; k++) {
      const i = rnd() % nN;
      if (st.ns[i] !== 0) continue;
      const z = (st.nv[i * 3] * st.cb + NZV[i] * st.sb) >> 14;
      if (z < 2000) continue;
      if (PK[st.nh[i] >> 8] < 200) continue;
      hit = i;
    }
    if (hit >= 0) {
      // the bolt comes down on the line, and the substation trips a stroke later
      bolt(st, hit, 256, 0, 0);
      st.ns[hit] = 1;
      st.tm[hit] = 300;
      st.nextF = (t + (M >> 1) + (rnd() % M)) | 0;
    } else st.nextF = (t + 2500) | 0;
  }
  // lightning: the bolts age, and now and then a storm cell flashes over a town on the night side
  for (let k = 0; k < NBOLT; k++) {
    if (st.bn[k] < 0) continue;
    st.bt[k] += ms;
    if (st.bt[k] >= 640) st.bn[k] = -1;
  }
  if (((t - st.nextL) | 0) >= 0) {
    const ML = 2600 - ((st.k1s * 1400) >> 12);
    st.nextL = (t + (ML >> 1) + (rnd() % ML)) | 0;
    for (let k = 0; k < 6; k++) {
      const i = rnd() % nN;
      const vx = st.nv[i * 3];
      const vy = st.nv[i * 3 + 1];
      if (((vx * st.cb + NZV[i] * st.sb) >> 14) < 1000) continue;
      if (((vx * S[0] + vy * S[1] + NZV[i] * S[2]) >> 14) > -600) continue;
      if (cloudAt(st, NLO[i], NZV[i]) < 160) continue;
      const a = 150 + (rnd() & 105);
      const ox = (rnd() & 127) - 64;
      const oy = (rnd() & 127) - 64;
      bolt(st, i, a, ox, oy);
      break;
    }
  }
}

// a bolt near substation i, in a free slot or the oldest
function bolt(st, i, a, ox, oy) {
  let k = 0;
  for (let j = 1; j < NBOLT; j++) {
    if (st.bn[k] < 0) break;
    if (st.bn[j] < 0 || st.bt[j] > st.bt[k]) k = j;
  }
  st.bn[k] = i;
  st.bt[k] = 0;
  st.ba[k] = a;
  st.bx[k] = ox;
  st.by[k] = oy;
}

// the cloud cover over a point of the ground, Q8, from the nearest texels of the two layers
function cloudAt(st, L, nz) {
  let cvr = (LATT[(nz + 16384) >> 3] >> 1) - 64;
  if (cvr < 0) cvr = 0;
  const cj = cvr >> 8;
  const a0 = ((((L + st.lo[0]) >> 1) - 128) & 32767) >> 8;
  const b0 = ((((L + st.lo[1]) >> 1) - 128) & 32767) >> 8;
  const cn = (CLD[cj * CW + a0] * st.lw[0] + CLD[CW * CH + cj * CW + b0] * st.lw[1]) >> 8;
  const ci = cn + st.so;
  return CC[ci < 0 ? 0 : ci > 255 ? 255 : ci];
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const FB = st.FB;
  const HOLD = st.HOLD;
  const full = st.full;
  const par = st.par;
  const S0 = st.S[0];
  const S1 = st.S[1];
  const S2 = st.S[2];
  const sb = st.sb;
  const cb = st.cb;
  const spin = st.spin;
  const ha = st.ha;
  const cy16 = st.cy16;
  const lw0 = st.lw[0];
  const lw1 = st.lw[1];
  const lo0 = st.lo[0];
  const lo1 = st.lo[1];
  const NB = st.nb;
  const AG = st.ag;
  const SG = st.sg;
  const so = st.so;
  const H0 = st.HV[0];
  const H1 = st.HV[1];
  const H2 = st.HV[2];
  const R2 = R16 * R16;
  const top = ((cy16 - R16 - 48) >> 4) < 0 ? 0 : (cy16 - R16 - 48) >> 4;
  const bot = ((cy16 + R16 + 48) >> 4) > H - 1 ? H - 1 : (cy16 + R16 + 48) >> 4;
  for (let y = top; y <= bot; y++) {
    const dy16 = y * 16 + 8 - cy16;
    const Y = -(((dy16 * 16384) / R16) | 0);
    const yy = dy16 * dy16;
    for (let x = 0; x < W; x++) {
      const dx16 = x * 16 + 8 - CX16;
      const d2 = dx16 * dx16 + yy;
      const fi = (y * W + x) * 3;
      // how much of the LED the disc covers, Q8
      let cov = d2 >= R2 + R16 * 16 ? 0 : 256;
      if (cov > 0 && d2 > R2 - R16 * 16) {
        const c16 = (((R2 - d2) / (2 * R16)) | 0) + 8;
        cov = c16 <= 0 ? 0 : c16 >= 16 ? 256 : c16 * 16;
      }
      if (cov === 0) {
        HOLD[fi] = 0;
        HOLD[fi + 1] = 0;
        HOLD[fi + 2] = 0;
        continue;
      }
      if (!full && (x + 2 * y + par) % 3 !== 0) continue;
      const X = ((dx16 * 16384) / R16) | 0;
      let r2 = ((X * X + Y * Y) >> 16);
      if (r2 > 4096) r2 = 4096;
      const Z = NZ[r2];
      // the normal in the world's frame that does not turn: x toward the probe's meridian, z north
      const nx = (Z * cb - Y * sb) >> 14;
      const ny = X;
      let nz = (Y * cb + Z * sb) >> 14;
      if (nz > 16384) nz = 16384;
      else if (nz < -16384) nz = -16384;
      const e = (nx * S0 + ny * S1 + nz * S2) >> 14; // the Sun's height
      const lb = atan16(ny, nx);
      const L = (lb - spin) & 65535; // the longitude on the ground
      let vr = LATT[(nz + 16384) >> 3];
      // the fine texel
      const uu = (L - 128) & 65535;
      const i0 = uu >> 8;
      const fu = uu & 255;
      const i1 = (i0 + 1) & (TW - 1);
      const j0 = vr >> 8;
      const fv = vr & 255;
      const j1 = j0 + 1 > TH - 1 ? TH - 1 : j0 + 1;
      // the coarse texel, for clouds, feeders and glow
      const cu = ((L >> 1) - 128) & 32767;
      const ci0 = cu >> 8;
      const cfu = cu & 255;
      const ci1 = (ci0 + 1) & (CW - 1);
      let cvr = (vr >> 1) - 64;
      if (cvr < 0) cvr = 0;
      const cj0 = cvr >> 8;
      const cfv = cvr & 255;
      const cj1 = cj0 + 1 > CH - 1 ? CH - 1 : cj0 + 1;
      // cloud: the two layers, each moved by its own drift
      let cl = 0;
      let cn = 0;
      {
        const a = ((L + lo0) >> 1) - 128;
        const au = a & 32767;
        const a0 = au >> 8;
        const af = au & 255;
        const a1 = (a0 + 1) & (CW - 1);
        const p0 = CLD[cj0 * CW + a0] + (((CLD[cj0 * CW + a1] - CLD[cj0 * CW + a0]) * af) >> 8);
        const p1 = CLD[cj1 * CW + a0] + (((CLD[cj1 * CW + a1] - CLD[cj1 * CW + a0]) * af) >> 8);
        const c0 = p0 + (((p1 - p0) * cfv) >> 8);
        const b = ((L + lo1) >> 1) - 128;
        const bu = b & 32767;
        const b0 = bu >> 8;
        const bf = bu & 255;
        const b1 = (b0 + 1) & (CW - 1);
        const o = CW * CH;
        const q0 = CLD[o + cj0 * CW + b0] + (((CLD[o + cj0 * CW + b1] - CLD[o + cj0 * CW + b0]) * bf) >> 8);
        const q1 = CLD[o + cj1 * CW + b0] + (((CLD[o + cj1 * CW + b1] - CLD[o + cj1 * CW + b0]) * bf) >> 8);
        const c1 = q0 + (((q1 - q0) * cfv) >> 8);
        cn = (c0 * lw0 + c1 * lw1) >> 8;
        const ci = cn + so;
        cl = CC[ci < 0 ? 0 : ci > 255 ? 255 : ci];
      }
      let r = 0;
      let g = 0;
      let b = 0;
      // day: the ground and the cloud in sunlight, softened over a degree at the terminator
      if (e > -400) {
        const mu = e + 300 > 16383 ? 16383 : e + 300 < 0 ? 0 : e + 300;
        const dl = LS[mu >> 4];
        const dc = LC[mu >> 5];
        const tk = TER[j0 * TW + i0];
        const lr = GPR[tk];
        const lg = GPG[tk];
        const lbb = GPB[tk];
        // the cloud tops by the depth of the cloud: towers brightest, thin decks grey, lit flatter than the ground
        const cw = 3100 + cn * 7;
        const ic = 256 - cl;
        let vr2 = (((lr * dl) >> 12) * ic + ((cw * dc) >> 12) * cl) >> 8;
        let vg2 = (((lg * dl) >> 12) * ic + (((cw + 50) * dc) >> 12) * cl) >> 8;
        let vb2 = (((lbb * dl) >> 12) * ic + (((cw + 110) * dc) >> 12) * cl) >> 8;
        // the Sun's glint on open water, gone under cloud
        if (tk < 48 && cl < 200) {
          const nh = (nx * H0 + ny * H1 + nz * H2) >> 14;
          if (nh > 15400) {
            const gi = (nh - 15400) >> 4;
            const gg = (GLT[gi > 63 ? 63 : gi] * (256 - cl)) >> 8;
            vr2 += (gg * 2900) >> 8;
            vg2 += (gg * 2700) >> 8;
            vb2 += (gg * 2300) >> 8;
          }
        }
        // the air over the day side, a blue veil thickening toward the limb
        const rim = RIM[(16384 - Z) >> 7];
        vr2 += (dl * (10 + rim)) >> 11;
        vg2 += (dl * (24 + rim * 2)) >> 11;
        vb2 += (dl * (56 + rim * 4)) >> 11;
        r = TONE[vr2 > 4096 ? 4096 : vr2];
        g = TONE[vg2 > 4096 ? 4096 : vg2];
        b = TONE[vb2 > 4096 ? 4096 : vb2];
      }
      // the line of sunsets, on the cloud tops most of all
      if (e > -1600 && e < 1600) {
        const tw = TWL[(e + 1600) >> 6];
        const k = (tw * (14 + (cl >> 2) + (RIM[(16384 - Z) >> 7] >> 1))) >> 8;
        r += (k * 230) >> 8;
        g += (k * 80) >> 8;
        b += (k * 60) >> 8;
      }
      // night: the lamps, struck when the Sun is a degree or two down
      const eon = -250 - (hash(i0, j0, 77) & 511);
      if (e < eon) {
        // the limb thins the light, and the last few LEDs lose it: the towns and the cloud there crowd into a line
        let lf = Z >> 5;
        if (lf > 256) lf = 256;
        lf = (lf * lf) >> 8;
        lf += lf >> 3;
        const rg = REG[cj0 * CW + ci0];
        if (rg !== 255 && NB[rg] > 0) {
          const k00 = j0 * TW + i0;
          const k01 = j0 * TW + i1;
          const k10 = j1 * TW + i0;
          const k11 = j1 * TW + i1;
          const c0 = CITY[k00] + (((CITY[k01] - CITY[k00]) * fu) >> 8);
          const c1 = CITY[k10] + (((CITY[k11] - CITY[k10]) * fu) >> 8);
          const lt = c0 + (((c1 - c0) * fv) >> 8);
          if (lt > 0) {
            let ae = ((eon - e) * 3) >> 6;
            const an = AG[rg] >> 5;
            if (an < ae) ae = an;
            // a sagging voltage keeps the lamps dim and red
            const sg = SG[rg];
            const top = sg > 0 ? 255 - sg : 255;
            if (ae > top) ae = top;
            const hr = (lb + ha) & 65535;
            let v = (lt * (NB[rg] - ((NB[rg] * sg * 3) >> 10))) >> 8;
            v = (v * DIM[hr >> 8]) >> 8;
            v = (v * (256 - ((cl * 3) >> 2))) >> 8;
            v = (v * lf) >> 8;
            if (NWH[rg]) {
              r += (v * 230) >> 8;
              g += (v * 214) >> 8;
              b += (v * 168) >> 8;
            } else {
              r += (v * WR[ae]) >> 8;
              g += (v * WG[ae]) >> 8;
              b += (v * WB[ae]) >> 8;
            }
          }
        }
        // cloud lit from below by the towns under it
        if (cl > 0 && rg !== 255) {
          const g0 = GLW[cj0 * CW + ci0] + (((GLW[cj0 * CW + ci1] - GLW[cj0 * CW + ci0]) * cfu) >> 8);
          const g1 = GLW[cj1 * CW + ci0] + (((GLW[cj1 * CW + ci1] - GLW[cj1 * CW + ci0]) * cfu) >> 8);
          const gl = ((((g0 + (((g1 - g0) * cfv) >> 8)) * cl * NB[rg]) >> 14) * lf) >> 8;
          r += (gl * 170) >> 8;
          g += (gl * 74) >> 8;
          b += (gl * 26) >> 8;
        }
      }
      // the night side's air at the limb, faintly lit by the towns beneath it
      if (e < 400) {
        const rim = RIM[(16384 - Z) >> 7];
        if (rim > 0) {
          const g0 = GLW[cj0 * CW + ci0] + (((GLW[cj0 * CW + ci1] - GLW[cj0 * CW + ci0]) * cfu) >> 8);
          const g1 = GLW[cj1 * CW + ci0] + (((GLW[cj1 * CW + ci1] - GLW[cj1 * CW + ci0]) * cfu) >> 8);
          const gl = g0 + (((g1 - g0) * cfv) >> 8);
          const k = (((((rim * rim) >> 8) * rim) >> 8) * 76) >> 8;
          const kg = (rim * gl) >> 9;
          r += ((k * 90) >> 8) + ((kg * 200) >> 8);
          g += ((k * 96) >> 8) + ((kg * 110) >> 8);
          b += ((k * 150) >> 8) + ((kg * 40) >> 8);
        }
      }
      if (cov < 256) {
        r = (r * cov) >> 8;
        g = (g * cov) >> 8;
        b = (b * cov) >> 8;
      }
      HOLD[fi] = r > 255 ? 255 : r;
      HOLD[fi + 1] = g > 255 ? 255 : g;
      HOLD[fi + 2] = b > 255 ? 255 : b;
    }
  }
  st.full = false;
  FB.set(HOLD);
  // the flashes of substations as they trip
  for (let i = 0; i < nN; i++) {
    const f = st.fl[i];
    if (f < 0) continue;
    const vx = st.nv[i * 3];
    const vy = st.nv[i * 3 + 1];
    const vz = st.nv[i * 3 + 2];
    const zz = (vx * cb + vz * sb) >> 14;
    if (zz < 0) continue;
    const sx = CX16 + ((vy * R16) >> 14);
    const sy = cy16 - ((((vz * cb - vx * sb) >> 14) * R16) >> 14);
    const amp = FLT[f >> 4];
    const x0 = (sx >> 4) - 3;
    const y0 = (sy >> 4) - 3;
    for (let yy = y0; yy <= y0 + 6; yy++) {
      if (yy < 0 || yy >= H) continue;
      const dy = yy * 16 + 8 - sy;
      for (let xx = x0; xx <= x0 + 6; xx++) {
        if (xx < 0 || xx >= W) continue;
        const dx = xx * 16 + 8 - sx;
        const q = (dx * dx + dy * dy) >> 6;
        if (q >= 64) continue;
        const v = (FLG[q] * amp) >> 8;
        const fi = (yy * W + xx) * 3;
        const r = FB[fi] + ((v * 170) >> 8);
        const g = FB[fi + 1] + ((v * 235) >> 8);
        const b = FB[fi + 2] + ((v * 255) >> 8);
        FB[fi] = r > 255 ? 255 : r;
        FB[fi + 1] = g > 255 ? 255 : g;
        FB[fi + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // lightning, lighting its cloud from inside
  for (let k = 0; k < NBOLT; k++) {
    const i = st.bn[k];
    if (i < 0) continue;
    const vx = st.nv[i * 3];
    const vy = st.nv[i * 3 + 1];
    const vz = st.nv[i * 3 + 2];
    const zz = (vx * cb + vz * sb) >> 14;
    if (zz < 0) continue;
    const sx = CX16 + ((vy * R16) >> 14) + st.bx[k];
    const sy = cy16 - ((((vz * cb - vx * sb) >> 14) * R16) >> 14) + st.by[k];
    const amp = (BLT[st.bt[k] >> 4] * st.ba[k]) >> 8;
    if (amp === 0) continue;
    const x0 = (sx >> 4) - 3;
    const y0 = (sy >> 4) - 3;
    for (let yy = y0; yy <= y0 + 6; yy++) {
      if (yy < 0 || yy >= H) continue;
      const dy = yy * 16 + 8 - sy;
      for (let xx = x0; xx <= x0 + 6; xx++) {
        if (xx < 0 || xx >= W) continue;
        const dx = xx * 16 + 8 - sx;
        const q = (dx * dx + dy * dy) >> 6;
        if (q >= 64) continue;
        const v = (FLG[q] * amp) >> 8;
        const fi = (yy * W + xx) * 3;
        const r = FB[fi] + ((v * 190) >> 8);
        const g = FB[fi + 1] + ((v * 200) >> 8);
        const b = FB[fi + 2] + ((v * 360) >> 8);
        FB[fi] = r > 255 ? 255 : r;
        FB[fi + 1] = g > 255 ? 255 : g;
        FB[fi + 2] = b > 255 ? 255 : b;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fi = (y * W + x) * 3;
      display.setPixel(x, y, FB[fi], FB[fi + 1], FB[fi + 2]);
    }
  }
}
