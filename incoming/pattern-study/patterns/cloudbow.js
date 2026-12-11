// ===== Patternflow pattern =====
// Title:   Cloudbow
// Family:  cloudbow
// Idea:    An ocean planet under a deck of low water cloud, seen whole from a probe with the Sun over its shoulder, where the glory's coloured rings sit round the probe's own antisolar point and the white cloudbow arcs round them both, fixed to the probe and the Sun while the cloud cells slide under them, open and close on their own clocks, swell the rings where the drops are small and pinch them where the drops are big, and now and then part to let the sea throw up the Sun's glint.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the glory Venus Express's camera found on the cloud tops of Venus in July 2011, which told the size of the droplets there (from memory, not checked), and the glories and white cloudbows seen from aircraft over marine stratocumulus on Earth, with its open and closed cells; the planet is made up, an ocean world under water cloud; the glory as J0^2 + J2^2 of x sin(theta), the Bessel functions summed over the circle in integers, and the bows as Airy's integral (George Biddell Airy, 1838) squared with z = (theta_r - theta) (16 a^2 / h lambda^2)^(1/3), its values taken from the power series and written into the file, each averaged over seven drop sizes; the probe's view is an orthographic fisheye, so the disc stays the same size while the probe climbs and falls; original, pattern round 420
// Round:   420
// ===============================
// @matrix 64x128
// @knobs Droplet=-1..1, Distance=1.4..4, Cover=-1..1, Sun=-1..1
//
// Knob 1: Droplet. The cloud drops' mean radius, 2 um at -1, 5 um at 0 where it opens, 16 um at 1. Small drops spread the glory into wide coloured rings and make the bow a broad white fogbow; big drops pinch the glory to a small bright knot and draw the bow as a narrow arc, red outside and blue inside, out near 40 degrees.
// Knob 2: Distance. How far the probe is from the planet's centre, 1.4 to 4 radii, opening at 2. The disc stays the same size and the rings do not: close in, the cells are big and the whole bow fits on the disc as a ring round the glory; far out the cells are fine, the zones show as bands, the glory spreads and the bow falls off the disc.
// Knob 3: Cover. The cloud cells. At -1 they are open and thin, a honeycomb of bright walls round dark holes where the sea shows and the glint comes through; at 0, where it opens, each cell opens and closes on its own clock over the zones; at 1 the deck is closed, bright cells with thin dark seams, and the rings run unbroken.
// Knob 4: Sun. How far the Sun stands from straight behind the probe, 3 degrees at -1, 16 at 0, 60 at 1; it opens near 19. Near -1 the glory sits by the middle of the disc; toward 1 it slides up and over the limb while the bow arc crosses the lower disc and the night side comes round the upper left.

const W = 64;
const H = 128;
const CX = 512; // the disc's centre in sixteenths of an LED
const CY = 1024;
const RD = 29; // the disc's radius in LEDs
const R16 = RD * 16;
const RING = 2.5; // the haze past the limb, LEDs
const TW = 512; // the cell map: 0.703 degrees a texel
const TH = 256;
const DW = 256; // the drop size map: 1.40625 degrees a texel
const DH = 128;
const NLV = 96; // drop sizes the rings are tabled for, 3 percent apart
const NT = 577; // the rings by sin(theta / 2) in steps of 1/1024, out to 68.5 degrees
const NCELL = 2048;
const NDCAP = 2900;
const NRCAP = 600;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, Q14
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

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the arcsine of a Q14 sine as an angle in 1/65536 of a turn, by bisecting the sine
const ASN = new Int32Array(2049);
for (let j = 0; j <= 2048; j++) {
  const s = j * 16 - 16384;
  let lo = -16384;
  let hi = 16384;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) <= s) lo = m;
    else hi = m;
  }
  ASN[j] = lo;
}
function asinq(s) {
  let v = s + 16384;
  if (v < 0) v = 0;
  if (v > 32767) v = 32767;
  const j = v >> 4;
  const f = v & 15;
  return ASN[j] + (((ASN[j + 1] - ASN[j]) * f) >> 4);
}
// the angle of a ratio q/1024 up to one, in 1/65536 of a turn
const ATN = new Int32Array(1026);
for (let q = 0; q <= 1025; q++) {
  let lo = 0;
  let hi = 8192;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) * 1024 <= q * cos16(m)) lo = m;
    else hi = m;
  }
  ATN[q] = lo;
}
const NRCP = 2240;
const RCP = new Int32Array(NRCP);
for (let i = 1; i < NRCP; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (x, y) in 1/65536 of a turn, x and y within +-17800
function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const r = (ay * RCP[(ax >> 3) + 1]) >> 11;
    const q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}
// the square root of n (up to 2^31) by its top bits: sqrt(m) of a mantissa m in [2^14, 2^16) times 16
const SQT = new Int32Array(768);
for (let i = 0; i < 768; i++) SQT[i] = isqrt(((i + 256) * 64 + 32) * 256);
function sqrtq(n) {
  if (n <= 0) return 0;
  const msb = 31 - Math.clz32(n);
  const j = (msb - 14) >> 1;
  const m = j >= 0 ? n >> (2 * j) : n << (-2 * j);
  const r = SQT[(m >> 6) - 256];
  return j >= 4 ? r << (j - 4) : r >> (4 - j);
}

// Airy's Ai(-z) for z from -4 to 16 in eighths, Q14, from its power series
const AIRY = [
  16, 20, 26, 33, 42, 54, 68, 86, 108, 135, 168, 209, 258, 317, 388, 472, 572, 690, 829, 989, 1176, 1389, 1633, 1908, 2217, 2560, 2938, 3351,
  3796, 4271, 4770, 5289, 5817, 6345, 6860, 7349, 7794, 8179, 8483, 8688, 8775, 8724, 8520, 8151, 7606, 6884, 5988, 4929, 3726, 2407, 1009, -424,
  -1840, -3185, -4399, -5424, -6206, -6699, -6865, -6684, -6153, -5286, -4122, -2718, -1151, 487, 2094, 3561, 4787, 5677, 6159, 6187, 5747, 4861,
  3588, 2024, 291, -1466, -3094, -4446, -5393, -5838, -5728, -5064, -3900, -2343, -547, 1306, 3019, 4405, 5304, 5608, 5272, 4324, 2867, 1066, -864,
  -2686, -4170, -5123, -5411, -4990, -3903, -2290, -363, 1614, 3363, 4631, 5228, 5059, 4139, 2597, 659, -1379, -3201, -4517, -5111, -4877, -3844,
  -2176, -144, 1913, 3640, 4737, 5004, 4385, 2982, 1041, -1090, -3020, -4385, -4924, -4526, -3259, -1360, 805, 2810, 4253, 4839, 4440, 3129, 1170,
  -1032, -3016, -4358, -4763, -4136, -2606, -501, 1714, 3544, 4572, 4558, 3497, 1626, -625, -2727, -4182, -4636, -3972, -2344,
];

// red, green and blue: 0.62, 0.54 and 0.46 um. x = 2 pi a / lambda at a = 4 um, times 32
const XG = [1297, 1489, 1748];
// the primary bow's radius round the antisolar point (42.2, 41.7, 41.1 degrees) and the secondary's (50.6, 51.5,
// 52.7), in 1/65536 of a turn, and the Airy width (h lambda^2 / 16 a^2)^(1/3) at 4 um (11.7, 10.5, 9.4 degrees)
const BR1 = [7687, 7594, 7477];
const BR2 = [9217, 9384, 9596];
const BW = [2121, 1918, 1704];
// seven drop sizes from 0.8 to 1.2 of the mean, Q8, their weights, and their sizes to the 2/3, Q8
const SZ = [205, 222, 239, 256, 273, 290, 307];
const SZW = [1, 2, 3, 4, 3, 2, 1];
const SZ23 = [221, 234, 245, 256, 267, 278, 289];
const GN = 1024; // the glory by theta a / a0 in eighths of 1/65536 of a turn
const BN = 1280; // the bows by (theta_r - theta)(a / a0)^(2/3) in 32nds from -8192
const JN = 1600; // Bessel J0 and J2 by x in 32nds

const SUNC = [255, 252, 246];
const OCEANC = [6, 18, 44];
const HAZEC = [40, 78, 170];
const GLINTC = [170, 160, 140];
const ICEC = [150, 166, 186];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    frame: 0,
    // the per-LED lists
    nd: 0,
    X0: new Int32Array(H),
    X1: new Int32Array(H),
    NB: new Int32Array(H),
    UX: new Int32Array(NDCAP),
    UY: new Int32Array(NDCAP),
    Q2: new Int32Array(NDCAP),
    MU: new Int32Array(NDCAP),
    AL: new Int32Array(NDCAP),
    // what each LED sees while the probe's distance holds
    srView: -1,
    NX: new Int32Array(NDCAP),
    NY: new Int32Array(NDCAP),
    NZ: new Int32Array(NDCAP),
    VX: new Int32Array(NDCAP),
    VY: new Int32Array(NDCAP),
    VZ: new Int32Array(NDCAP),
    LAT: new Int32Array(NDCAP),
    LON: new Int32Array(NDCAP),
    M8: new Int32Array(NDCAP),
    LDA: new Int32Array(NDCAP),
    LMA: new Int32Array(NDCAP),
    AMA: new Int32Array(NDCAP),
    TAUC: new Int32Array(NDCAP),
    LVC: new Int32Array(NDCAP),
    drawn: 0,
    SB: new Int32Array(65 * 33),
    TS: new Int32Array(257 * 3),
    nring: 0,
    RX: new Int32Array(NRCAP),
    RY: new Int32Array(NRCAP),
    RC: new Int32Array(NRCAP),
    RS: new Int32Array(NRCAP),
    RH: new Int32Array(NRCAP),
    // tables
    CGT: new Int32Array(1026),
    J0T: new Int32Array(JN + 2),
    J2T: new Int32Array(JN + 2),
    GT: new Int32Array(GN * 3 + 3),
    BT: new Int32Array(BN * 3 + 3),
    P23: new Int32Array(1025),
    MN0: new Int32Array(257),
    MN1: new Int32Array(257),
    SSF: new Int32Array(33 * 33),
    CF: new Int32Array(256),
    GL: new Int32Array(257),
    TT: new Int32Array(257 * 3),
    PRF: new Int32Array(33 * 33),
    PMEAN: new Int32Array(33),
    HZR: new Int32Array(64),
    IRS: new Int32Array(257),
    LOD: new Int32Array(257),
    LMB: new Int32Array(257),
    // the cells
    SXS: new Int32Array(NCELL),
    SYS: new Int32Array(NCELL),
    SZS: new Int32Array(NCELL),
    CK: new Int32Array(NCELL),
    CP: new Int32Array(NCELL),
    LC: new Int32Array(NCELL),
    TC: new Int32Array(NCELL),
    CPK: new Int32Array(NCELL),
    D1C: new Int32Array(NCELL),
    D2C: new Int32Array(NCELL),
    CROW: new Int32Array(NCELL),
    CLON: new Int32Array(NCELL),
    msA: 0,
    msB: 0,
    LVA: new Int32Array(NLV),
    ALV: new Uint8Array(1025),
    RINGT: new Uint32Array(NLV * NT),
    CE: new Uint16Array(TW * TH),
    DMAP: new Uint8Array(DW * DH),
    ICE: new Int32Array(TW),
    RT: new Int32Array(256),
    // the view
    sr: 8192,
    ax: 0,
    ay: 0,
    az: 16384,
    rot: 0,
    rotAcc: 0,
    drift: 0,
    driftAcc: 0,
    aBase: 256,
    tauMean: 0,
    lodOn: 0,
  };
}

// The camera: x right, y down, z into the panel. The spin axis leans 35 degrees toward the probe and 14 degrees
// clockwise; E1 and E2 span the equator, E2 toward the probe.
const AXV = [0, 0, 0];
const E1V = [0, 0, 0];
const E2V = [0, 0, 0];
{
  const eps = 6372; // 35 degrees
  const zet = -2549; // -14 degrees
  const ce = cos16(eps);
  const se = sin16(eps);
  AXV[0] = (ce * sin16(zet)) >> 14;
  AXV[1] = -((ce * cos16(zet)) >> 14);
  AXV[2] = -se;
  // E2: -z less its part along the axis, normalised: (-z) - (-z . A) A
  const d = -AXV[2]; // (-z) . A
  let ex = -((d * AXV[0]) >> 14);
  let ey = -((d * AXV[1]) >> 14);
  let ez = -16384 - ((d * AXV[2]) >> 14);
  const n = isqrt(ex * ex + ey * ey + ez * ez);
  E2V[0] = Math.floor((ex * 16384) / n);
  E2V[1] = Math.floor((ey * 16384) / n);
  E2V[2] = Math.floor((ez * 16384) / n);
  // E1 = A x E2, so longitude grows toward the right of the disc
  E1V[0] = (AXV[1] * E2V[2] - AXV[2] * E2V[1]) >> 14;
  E1V[1] = (AXV[2] * E2V[0] - AXV[0] * E2V[2]) >> 14;
  E1V[2] = (AXV[0] * E2V[1] - AXV[1] * E2V[0]) >> 14;
}

function buildTables(st) {
  // sqrt(1 - x) by x in 1/1024, Q14
  for (let i = 0; i <= 1025; i++) {
    const v = 16384 - i * 16;
    st.CGT[i] = v <= 0 ? 0 : isqrt(v * 16384);
  }
  // Bessel J0 and J2 by x in 32nds: (1/pi) times the integral over [0, pi] of cos(n t - x sin t), sixty-four midpoints
  for (let i = 0; i <= JN + 1; i++) {
    const xt = Math.floor((i * 333772) / 1024); // x in 1/65536 of a turn
    let s0 = 0;
    let s2 = 0;
    for (let k = 0; k < 64; k++) {
      const tk = (2 * k + 1) * 256;
      const xs = ((xt >> 3) * sin16(tk)) >> 11;
      s0 += cos16(xs);
      s2 += cos16(2 * tk - xs);
    }
    st.J0T[i] = s0 >> 6;
    st.J2T[i] = s2 >> 6;
  }
  // the glory: J0^2 + J2^2 of x sin(theta), over the seven sizes, by theta a / a0; the rings fade
  // out between x sin(theta) = 9 and 14, past the third ring
  for (let j = 0; j <= GN; j++) {
    const sn = sin16(j * 8 + 4);
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let s = 0; s < 7; s++) {
        const xi = (((XG[c] * SZ[s]) >> 4) * sn) >> 14; // x in 512ths
        let idx = xi >> 4;
        const f = xi & 15;
        if (idx > JN) idx = JN;
        const j0 = st.J0T[idx] + (((st.J0T[idx + 1] - st.J0T[idx]) * f) >> 4);
        const j2 = st.J2T[idx] + (((st.J2T[idx + 1] - st.J2T[idx]) * f) >> 4);
        acc += (((j0 * j0) >> 14) + ((j2 * j2) >> 14)) * SZW[s];
      }
      let v = acc >> 4; // Q14
      const xr = (XG[c] * sn) >> 14; // x in 32nds
      if (xr > 288) {
        const e = 256 - (((xr - 288) * 256) / 160 | 0);
        v = e <= 0 ? 0 : (v * e) >> 8;
      }
      // two and a half times over, so the middle burns white and the first rings show
      v = (v * 640) >> 14;
      st.GT[j * 3 + c] = v > 255 ? 255 : v;
    }
  }
  // the bows: Ai(-z)^2 over the seven sizes by v = (theta_r - theta)(a / a0)^(2/3), z = v / w, Q8 of the peak 0.2868
  for (let k = 0; k <= BN; k++) {
    const v = k * 32 - 8192;
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let s = 0; s < 7; s++) {
        const zq = Math.floor((v * SZ23[s]) / (2 * BW[c])); // z in 128ths
        let ii = zq + 512; // from z = -4, in 128ths: the table's eighths in sixteenths
        let a2;
        if (ii < 0) a2 = 0;
        else {
          let i = ii >> 4;
          const f = ii & 15;
          if (i >= 160) a2 = 0;
          else {
            const a = AIRY[i] + (((AIRY[i + 1] - AIRY[i]) * f) >> 4);
            a2 = (a * a) >> 14;
          }
          // past the bow's first dark band (z = 2.3) the supernumeraries fade out by z = 3.4
          if (zq > 256) a2 = zq >= 435 ? 0 : (a2 * (435 - zq)) / 179 | 0;
        }
        acc += a2 * SZW[s];
      }
      const v2 = acc >> 4;
      let o = Math.floor((v2 * 255) / 4699);
      if (o > 255) o = 255;
      st.BT[k * 3 + c] = o;
    }
  }
  // (a / a0)^(2/3) by a / a0 in 1/256 up to 4, Q8: the cube root of the square
  for (let i = 0; i <= 1024; i++) {
    const sq = i * i * 256; // (a/a0)^2 in Q24
    let lo = 0;
    let hi = 1024;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (m * m * m <= sq) lo = m;
      else hi = m;
    }
    st.P23[i] = lo;
  }
  // Minnaert's law with k = 0.75 for the deck seen whole: mu0^k mu^(k-1)
  for (let i = 0; i <= 256; i++) {
    const r2 = isqrt(i << 8);
    const r4 = isqrt(r2 << 8);
    st.MN0[i] = (r2 * r4) >> 8;
    st.MN1[i] = r4 === 0 ? 400 : Math.floor(65536 / r4) > 400 ? 400 : Math.floor(65536 / r4);
  }
  // single scattering off a deep layer: mu0 / (mu0 + mu) by mu0 and mu in 1/32, Q8
  for (let a = 0; a <= 32; a++) {
    for (let b = 0; b <= 32; b++) st.SSF[a * 33 + b] = a + b === 0 ? 0 : Math.floor((256 * a) / (a + b));
  }
  // how much of the light the cloud's top layer scatters once: 1 - exp(-tau / 1.5) with tau in 1/32, Q8
  {
    let e = 16777216;
    for (let i = 0; i < 256; i++) {
      st.CF[i] = 256 - (e >> 16);
      // times exp(-1/48)
      e -= (e >> 6) + (e >> 8) + (e >> 11);
    }
  }
  // how much light the whole cloud turns back, many times scattered: tau / (tau + 8) with tau in 1/32, scaled to 1 at
  // the thickest, Q8
  for (let i = 0; i < 256; i++) st.RT[i] = Math.floor((i * 129280) / ((i + 250) * 255));
  // the glint: Cox and Munk's slope distribution, exp(-tan^2 theta_h / s^2) with s^2 = 0.02, by 1 - cos theta_h in
  // 1/4096 (up to 1/16), Q8
  for (let k = 0; k <= 256; k++) {
    // tan^2 ~ 2 (1 - c) / c^2 ~ 2 (1 - c) for c near 1; x = 2 (k / 4096) / 0.02 = k / 40.96
    const x40 = Math.floor((k * 1000) / 1024); // x in fortieths
    let e = 16777216;
    for (let i = 0; i < x40 && e > 0; i++) e -= (e >> 6) + (e >> 7) + (e >> 10) + (e >> 12);
    st.GL[k] = e >> 16;
  }
  // the sunlight near the terminator, reddened by its long path: by mu0 in 1/256, Q8 per channel
  for (let i = 0; i <= 256; i++) {
    const t = i > 64 ? 256 : i * 4;
    st.TT[i * 3] = 256;
    st.TT[i * 3 + 1] = 150 + ((106 * t) >> 8);
    st.TT[i * 3 + 2] = 92 + ((164 * t) >> 8);
  }
  // a cell's cloud by its openness (0 closed to 256 open, in 1/32) and the radial place e in it (0 at the seed, 1 at
  // the wall, in 1/32). Closed cells are domed and full, with a dark seam along the wall; open ones are a bright wall
  // round a hole that widens to 0.62 of the way out
  for (let o = 0; o <= 32; o++) {
    const hole = ((o * 216) >> 5) - 41; // the hole's edge in 1/256 of e
    const seam = 120 + (((32 - o) * 104) >> 5); // how deep the seam goes, in 1/256
    let sum = 0;
    for (let e = 0; e <= 32; e++) {
      const ev = e * 8;
      // up from the hole's edge over 40/256
      let lit = ev - hole + 6;
      lit = lit <= 0 ? 0 : lit >= 42 ? 256 : (lit * 256) / 42 | 0;
      lit = (lit * lit * (768 - 2 * lit)) >> 16; // smoothstep
      // the seam over the last 52/256
      let sm = ev - 204;
      sm = sm <= 0 ? 0 : sm >= 52 ? 256 : (sm * 256) / 52 | 0;
      sm = (sm * sm * (768 - 2 * sm)) >> 16;
      const dark = (sm * seam) >> 8;
      // the dome: thinner toward the wall while the cell is closed
      const dome = 256 - ((((ev * ev) >> 8) * ((32 - o) * 46 >> 5)) >> 8);
      const v = (((lit * (256 - dark)) >> 8) * dome) >> 8;
      st.PRF[o * 33 + e] = v;
      if (e < 32) sum += v * (2 * e + 1); // area weight: the ring at e has area ~ e
    }
    st.PMEAN[o] = Math.floor(sum / 1024);
  }
  // the haze past the limb by height in 1/16 LED: exp(-h / 0.7 LED), Q8
  {
    let e = 16777216;
    for (let i = 0; i < 64; i++) {
      st.HZR[i] = e >> 16;
      e -= (e >> 4) + (e >> 6) + (e >> 9); // times exp(-1/11)
    }
  }
  // 1 / |a + v| by |a - v|^2 in 1/64 (|a + v|^2 = 4 - |a - v|^2), Q14
  for (let i = 0; i <= 256; i++) {
    const q = isqrt((256 - i) * 256); // 16 sqrt(256 - i)
    st.IRS[i] = q === 0 ? 65535 : Math.min(65535, Math.floor(2097152 / q));
  }
  // the deck darkens toward the limb, 0.4 + 0.6 sqrt(mu), Q8
  for (let i = 0; i <= 256; i++) st.LMB[i] = 102 + ((154 * isqrt(i << 8)) >> 8);
  // at grazing angles a LED sees many cells: blend toward the deck's mean, by mu in 1/256, Q8
  for (let i = 0; i <= 256; i++) {
    let v = 110 - i;
    v = v <= 0 ? 0 : v >= 80 ? 256 : (v * 256) / 80 | 0;
    st.LOD[i] = v;
  }
  // the deck's many-times-scattered light before its albedo, by the sunlight in 1/64 and mu in 1/32, Q8, and the
  // sunlight's colour by its height, Q8 per channel
  for (let a = 0; a <= 64; a++) {
    const lt = a * 4 > 256 ? 256 : a * 4;
    for (let b = 0; b <= 32; b++) {
      const m8 = b * 8;
      const ms = (st.MN0[lt] * st.MN1[m8]) >> 8;
      const ss = st.SSF[(lt >> 3) * 33 + b];
      st.SB[a * 33 + b] = ((((ms * 185) >> 8) + ((ss * 45) >> 8)) * st.LMB[m8]) >> 8;
    }
  }
  for (let i = 0; i <= 256; i++) for (let c = 0; c < 3; c++) st.TS[i * 3 + c] = (SUNC[c] * st.TT[i * 3 + c]) >> 8;
  // the drop sizes the rings are tabled for, a / a0 from 1/4 to 4 in steps of 16^(1/95), Q8, and the nearest one to
  // each size
  {
    let v = 64 * 65536;
    for (let l = 0; l < NLV; l++) {
      st.LVA[l] = (v + 32768) >> 16;
      v = Math.floor((v * 67477) / 65536);
    }
    let l = 0;
    for (let a = 0; a <= 1024; a++) {
      while (l < NLV - 1 && 2 * a > st.LVA[l] + st.LVA[l + 1]) l++;
      st.ALV[a] = l;
    }
  }
  // the glory and the two bows by drop size and sin(theta / 2), as the sunlight's once-scattered part in each colour:
  // ten bits each, red low
  for (let l = 0; l < NLV; l++) {
    const aF = st.LVA[l];
    const P = st.P23[aF];
    const kb = 130 + (aF > 512 ? 60 : (aF * 60) >> 9);
    for (let j = 0; j < NT; j++) {
      const th = 2 * asinq(j * 16);
      let packed = 0;
      const u = (th * aF) >> 8;
      for (let c = 0; c < 3; c++) {
        let gv = 0;
        if (u < GN * 8) {
          const p = (u >> 3) * 3 + c;
          gv = st.GT[p] + (((st.GT[p + 3] - st.GT[p]) * (u & 7)) >> 3);
        }
        const k = ((((BR1[c] - th) * P) >> 8) + 8192) >> 5;
        const v1 = k < 0 ? 0 : st.BT[(k > BN ? BN : k) * 3 + c];
        const k2 = (((((th - BR2[c]) * P) >> 8) * 171 >> 8) + 8192) >> 5;
        const v2 = k2 < 0 ? 0 : st.BT[(k2 > BN ? BN : k2) * 3 + c];
        const bv = v1 + ((v2 * 108) >> 8);
        const term = ((gv * 280) >> 8) + ((bv * kb) >> 8);
        packed |= term << (10 * c);
      }
      st.RINGT[l * NT + j] = packed >>> 0;
    }
  }
}

// the cells: seeds spread over the sphere by a golden spiral, each nudged by up to a third of the spacing, with its
// own clock and thickness
function buildCells(st) {
  // the zones by latitude, an ocean world's circulation: a thick closed belt along the equator where the trades meet,
  // open cells in the trades, closed decks under the subtropical highs, the storm belts mixed, and broken cloud over
  // the polar ice. Every 5.625 degrees from -90: how far the cells lean open (+) or closed (-), and how much cloud
  const Z = [
    [70, 110], [70, 110], [60, 120], [30, 170], [-20, 220], [-60, 240], [-60, 245], [20, 200], [110, 130], [130, 120],
    [-90, 230], [-110, 240], [20, 190], [150, 120], [150, 110], [40, 200], [-130, 255], [40, 200], [150, 110],
    [150, 120], [20, 190], [-110, 240], [-90, 230], [130, 120], [110, 130], [20, 200], [-60, 245], [-60, 240], [-20, 220],
    [30, 170], [60, 120], [70, 110], [70, 110],
  ];
  for (let k = 0; k < NCELL; k++) {
    // z from 1 - (2k+1)/N, longitude k times the golden angle (0.381966 of a turn)
    const z = 16384 - Math.floor(((2 * k + 1) * 16384) / NCELL);
    const lon = Math.imul(k, 25033) & 65535;
    const rz = isqrt(268435456 - z * z);
    const cl = cos16(lon);
    const sl = sin16(lon);
    // the nudge, east and north, up to 0.33 of the 4.5 degree spacing
    const j1 = (rnd() % 847) - 423;
    const j2 = (rnd() % 847) - 423;
    const zc = (z * cl) >> 14;
    const zs = (z * sl) >> 14;
    let px = ((rz * cl) >> 14) - ((sl * j1) >> 14) - ((zc * j2) >> 14);
    let py = ((rz * sl) >> 14) + ((cl * j1) >> 14) - ((zs * j2) >> 14);
    let pz = z + ((rz * j2) >> 14);
    const n = isqrt(px * px + py * py + pz * pz);
    px = ((px * 16384) / n) | 0;
    py = ((py * 16384) / n) | 0;
    pz = ((pz * 16384) / n) | 0;
    st.SXS[k] = px;
    st.SYS[k] = py;
    st.SZS[k] = pz;
    // where the cell sits under the two slow waves of opening, toward (1, 1, 1) and across it
    st.D1C[k] = ((px * 9459 + py * 9459 + pz * 9459) >> 14) * 10;
    st.D2C[k] = ((px * 13377 - py * 7723 + pz * 5461) >> 14) * 7;
    // periods from 26 to 71 seconds: the step per ms in 1/2^32 of a turn
    const per = 26000 + (rnd() % 45000);
    st.CK[k] = Math.floor(4294967296 / per) | 0;
    st.CP[k] = rnd() & 65535;
    // the zone at the seed's latitude
    const lq = asinq(pz) + 16384;
    let zi = (lq * 32) >> 15;
    let f = ((lq * 32) & 32767) >> 7;
    if (zi > 31) {
      zi = 31;
      f = 255;
    }
    const za = Z[zi];
    const zb = Z[zi + 1];
    // and the weather on it: broad patches, fixed to the planet, that lean the cells open or closed by up to 69
    const wx = sin16(px * 2 + pz * 3 + 9000) + sin16(py * 3 - pz * 2 - 3000) + sin16(px * 3 - py * 2 + pz + 17000);
    st.LC[k] = za[0] + (((zb[0] - za[0]) * f) >> 8) + ((wx * 23) >> 14);
    const ca = za[1] + (((zb[1] - za[1]) * f) >> 8);
    st.TC[k] = ((190 + (rnd() % 66)) * ca) >> 8;
  }
  // each texel's nearest and second-nearest seed, by splatting each seed over the texels within 11 degrees of it
  const n = TW * TH;
  // the squared chords to the two nearest seeds, Q28 over 256
  const B1 = new Uint16Array(n).fill(65535);
  const B2 = new Uint16Array(n).fill(65535);
  const CID = new Uint16Array(n);
  const CO = new Int32Array(TW);
  const SI = new Int32Array(TW);
  const CLR = new Int32Array(TH);
  const SLR = new Int32Array(TH);
  for (let c = 0; c < TW; c++) {
    CO[c] = cos16(c * 128 + 64);
    SI[c] = sin16(c * 128 + 64);
  }
  for (let r = 0; r < TH; r++) {
    CLR[r] = cos16(r * 128 + 64 - 16384);
    SLR[r] = sin16(r * 128 + 64 - 16384);
  }
  for (let k = 0; k < NCELL; k++) {
    const sx = st.SXS[k];
    const sy = st.SYS[k];
    const sz = st.SZS[k];
    const slat = asinq(sz);
    const slon = atan2q(sy, sx);
    const dr = (slat + 16384) >> 8;
    st.CROW[k] = (dr > DH - 1 ? DH - 1 : dr) * DW;
    st.CLON[k] = slon;
    const rr0 = Math.max(0, ((slat - 2003 + 16384) >> 7) - 1);
    const rr1 = Math.min(TH - 1, ((slat + 2003 + 16384) >> 7) + 1);
    for (let r = rr0; r <= rr1; r++) {
      const cl = CLR[r];
      const sl = SLR[r];
      const span = cl < 1002 ? TW / 2 : Math.min(TW / 2, Math.floor(256384 / cl) + 2);
      const c0 = (slon >> 7) - span;
      const nc = 2 * span + 1 > TW ? TW : 2 * span + 1;
      for (let dc = 0; dc < nc; dc++) {
        const c = (c0 + dc) & (TW - 1);
        const i = r * TW + c;
        const dx = ((cl * CO[c]) >> 14) - sx;
        const dy = ((cl * SI[c]) >> 14) - sy;
        const dz = sl - sz;
        let d = (dx * dx + dy * dy + dz * dz) >> 8;
        if (d > 65535) d = 65535;
        if (d < B1[i]) {
          B2[i] = B1[i];
          B1[i] = d;
          CID[i] = k;
        } else if (d < B2[i]) B2[i] = d;
      }
    }
  }
  // e = the chord to the nearest seed over the half-sum of the two chords: 0 at the seed, 1 on the wall. Each texel
  // keeps its cell and e in 1/32
  for (let i = 0; i < n; i++) {
    const a1 = isqrt(B1[i] << 8);
    const a2 = isqrt(B2[i] << 8);
    const s = a1 + a2;
    let e = s === 0 ? 0 : Math.floor((a1 * 512) / s);
    if (e > 255) e = 255;
    st.CE[i] = (CID[i] << 5) | (e >> 3);
  }
  // the sea ice's edge by longitude: 67 degrees with ragged waves, in 1/65536 of a turn
  for (let c = 0; c < TW; c++) {
    const lon = c * 128;
    st.ICE[c] = 12197 + ((sin16(lon * 3 + 7000) * 364) >> 14) + ((sin16(lon * 7 + 1500) * 182) >> 14) + ((sin16(lon * 13) * 91) >> 14);
  }
  // the drops: two or three air masses, smaller drops where the air is dirtier. A smooth sum over the sphere, by
  // texel, 0.65 to 1.45 of the mean, Q7
  for (let r = 0; r < DH; r++) {
    const lat = r * 256 + 128 - 16384;
    for (let c = 0; c < DW; c++) {
      const lon = c * 256 + 128;
      const v =
        sin16(lon + 9000 + (sin16(lat * 2) >> 2)) * 3 +
        sin16(lon * 2 + lat * 3 + 21000) * 2 +
        sin16(lat * 3 - 4000 + (sin16(lon) >> 1)) * 2;
      // v in Q14 times up to 7
      let m = 128 + ((v * 51) >> 17);
      if (m < 83) m = 83;
      if (m > 186) m = 186;
      st.DMAP[r * DW + c] = m;
    }
  }
}

// the LEDs on the disc and in the haze ring past it, with what stays the same while the probe moves
function buildLeds(st) {
  let nd = 0;
  let nr = 0;
  const rin = R16 + 10; // LEDs up to 0.6 LED past the limb get the disc at part coverage
  const rout = R16 + Math.floor(RING * 16);
  for (let y = 0; y < H; y++) {
    st.X0[y] = 1;
    st.X1[y] = 0;
    st.NB[y] = nd;
    const py = y * 16 + 8 - CY;
    for (let x = 0; x < W; x++) {
      const px = x * 16 + 8 - CX;
      const rr = px * px + py * py;
      if (rr < rin * rin) {
        if (st.X0[y] > st.X1[y]) st.X0[y] = x;
        st.X1[y] = x;
        let ux = Math.floor((px * 16384) / R16);
        let uy = Math.floor((py * 16384) / R16);
        let q2 = (ux * ux + uy * uy) >> 14;
        // the part of the LED on the disc
        const r = isqrt(rr);
        let al = Math.floor(((R16 + 8 - r) * 256) / 16);
        if (al > 256) al = 256;
        if (al < 0) al = 0;
        if (q2 > 16300) {
          const sc = isqrt(Math.floor((16300 * 268435456) / (q2 === 0 ? 1 : q2)));
          ux = (ux * sc) >> 14;
          uy = (uy * sc) >> 14;
          q2 = (ux * ux + uy * uy) >> 14;
        }
        st.UX[nd] = ux;
        st.UY[nd] = uy;
        st.Q2[nd] = q2;
        const mu = isqrt((16384 - q2) * 16384);
        const m8 = mu >> 6;
        st.MU[nd] = mu;
        st.AL[nd] = al;
        st.M8[nd] = m8;
        st.LDA[nd] = st.LOD[m8];
        st.LMA[nd] = st.LMB[m8];
        // the haze's air mass, 1 / mu, Q8 over 40
        let am = 256;
        if (m8 >= 40) {
          am = Math.floor(10240 / (m8 + 1));
          if (am > 256) am = 256;
        }
        st.AMA[nd] = am;
        nd++;
      }
      if (rr >= (R16 - 8) * (R16 - 8) && rr < rout * rout) {
        const r = isqrt(rr);
        st.RX[nr] = x;
        st.RY[nr] = y;
        st.RC[nr] = Math.floor((px * 16384) / r);
        st.RS[nr] = Math.floor((py * 16384) / r);
        let h = r - R16 + 4;
        st.RH[nr] = h < 0 ? 0 : h > 63 ? 63 : h;
        nr++;
      }
    }
  }
  st.nd = nd;
  st.nring = nr;
}

// each LED's view ray, the normal where it meets the planet, and the latitude and longitude there, for the disc's
// half-angle sin sr
function buildView(st, sr) {
  st.srView = sr;
  const s2 = (sr * sr) >> 14;
  for (let i = 0; i < st.nd; i++) {
    const ux = st.UX[i];
    const uy = st.UY[i];
    const q2 = st.Q2[i];
    const mu = st.MU[i];
    const cg = st.CGT[(q2 * s2) >> 18];
    const k1 = cg - ((mu * sr) >> 14);
    const nx = (ux * k1) >> 14;
    const ny = (uy * k1) >> 14;
    const nz = -((mu * cg + q2 * sr) >> 14);
    st.NX[i] = nx;
    st.NY[i] = ny;
    st.NZ[i] = nz;
    st.VX[i] = (ux * sr) >> 14;
    st.VY[i] = (uy * sr) >> 14;
    st.VZ[i] = cg;
    st.LAT[i] = asinq((nx * AXV[0] + ny * AXV[1] + nz * AXV[2]) >> 14);
    const e1 = (nx * E1V[0] + ny * E1V[1] + nz * E1V[2]) >> 14;
    const e2 = (nx * E2V[0] + ny * E2V[1] + nz * E2V[2]) >> 14;
    st.LON[i] = atan2q(e1, e2);
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables(st);
  buildCells(st);
  buildLeds(st);
  st.built = true;
}

const wave = (k, t, a) => (SIN[(Math.imul(k, t) >>> 22) & 1023] * a) >> 14;

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1.4 ? 1.4 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) | 0;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.tms = 200000;
    st.rotAcc = 0;
  } else {
    st.k1s += ((t1 - st.k1s) * ms / 300) | 0;
    st.k2s += ((t2 - st.k2s) * ms / 300) | 0;
    st.k3s += ((t3 - st.k3s) * ms / 300) | 0;
    st.k4s += ((t4 - st.k4s) * ms / 300) | 0;
  }
  const t = st.tms;
  // the drops: 2 um at -1, 5 at 0, 16 at 1, as a / 4 um in Q8
  const q1 = st.k1s;
  st.aBase = q1 < 0 ? 320 + ((q1 * 192) >> 12) : 320 + ((q1 * 704) >> 12);
  // the probe's distance in planet radii, Q12: sin of the disc's half-angle R / D, Q14, with a slow sway of 4%
  let sr = Math.floor(67108864 / st.k2s);
  sr += (sr * wave(25718, t, 655)) >> 14;
  if (sr > 12600) sr = 12600;
  st.sr = sr & ~31;
  // the Sun: the antisolar point's offset from the disc's middle, in 1/65536 of a turn, toward the upper left by the
  // knob, 3 degrees at -1, 16 at 0, 60 at 1, and wandering on four slow waves as the probe's path swings
  const q4 = st.k4s;
  const deg = q4 < 0 ? 1024 + ((q4 * 832) >> 12) : 1024 + ((q4 * 2816) >> 12); // in 1/64 degree
  const base = (deg * 182) >> 6; // degrees to turn units
  const ox = -((base * 5604) >> 14) + wave(38009, t, 1092) + wave(91384, t, 364);
  const oy = -((base * 15396) >> 14) + wave(48258, t, 910) + wave(28443, t, 546);
  const al = isqrt(ox * ox + oy * oy); // the angle off the axis
  const ps = al === 0 ? 0 : atan2q(oy, ox);
  const sa = sin16(al);
  st.ax = (sa * cos16(ps)) >> 14;
  st.ay = (sa * sin16(ps)) >> 14;
  st.az = cos16(al);
  // the planet turns once in 260 seconds; the dirtier and cleaner air drifts east over it once in 900
  st.rotAcc = (st.rotAcc + ms * 16519) >>> 0;
  st.rot = (st.rotAcc >>> 16) & 65535;
  st.driftAcc = (st.driftAcc + ms * 4772) >>> 0;
  st.drift = (st.driftAcc >>> 16) & 65535;
  // the cells: two slow waves of opening run over the planet, so open cells come in pockets that grow and close
  // again, and each cell rides them on its own clock. Cover leans the whole deck open or closed
  const q3 = st.k3s;
  const lean = 128 - ((q3 * 220) >> 12);
  // and thins the cloud toward -1, to 0.57 of its water
  const af = q3 < 0 ? 256 + ((q3 * 110) >> 12) : 256;
  const w1 = Math.imul(t, 28633) >>> 16; // one turn in 150 s
  const w2 = Math.imul(t, 19661) >>> 16; // one turn in 218 s
  // half the cells a frame, the even ones and then the odd. Where the drops under a cell are big it drizzles and the
  // cell opens; where they are small the deck stays closed
  const aBase = st.aBase;
  for (let half = 0; half < 2; half++) {
    if (st.frame > 0 && half !== (st.frame & 1)) continue;
    let msum = 0;
    for (let k = half; k < NCELL; k += 2) {
      const reg = (sin16(st.D1C[k] + w1) + sin16(st.D2C[k] - w2 + 20000)) >> 1;
      const ph = ((Math.imul(st.CK[k], t) >>> 16) + st.CP[k]) & 65535;
      let aF = (aBase * st.DMAP[st.CROW[k] + (((st.CLON[k] - st.drift) & 65535) >> 8)]) >> 7;
      if (aF > 1024) aF = 1024;
      if (aF < 64) aF = 64;
      let o = lean + st.LC[k] + ((reg * 96) >> 14) + ((sin16(ph) * 44) >> 14) + (st.ALV[aF] - 55) * 2;
      if (o < 0) o = 0;
      if (o > 256) o = 256;
      const tf = (st.TC[k] * af) >> 8;
      st.CPK[k] = ((o >> 3) * 33) | (tf << 16);
      msum += (st.PMEAN[o >> 3] * tf) >> 8;
    }
    if (half === 0) st.msA = msum;
    else st.msB = msum;
  }
  st.tauMean = (st.msA + st.msB) >> 11;
  // what each LED sees, again whenever the probe's distance moves by a 512th of the disc
  const sq = sr & ~31;
  if (sq !== st.srView) buildView(st, sq);
  st.frame++;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const NX = st.NX;
  const NY = st.NY;
  const NZ = st.NZ;
  const VX = st.VX;
  const VY = st.VY;
  const VZ = st.VZ;
  const LAT = st.LAT;
  const LON = st.LON;
  const CE = st.CE;
  const PRF = st.PRF;
  const CPK = st.CPK;
  const RINGT = st.RINGT;
  const TAUC = st.TAUC;
  const LVC = st.LVC;
  const sr = st.sr;
  const ax = st.ax;
  const ay = st.ay;
  const az = st.az;
  const rot = st.rot;
  const rd = (st.rot - st.drift) & 65535;
  const aBase = st.aBase;
  const tauMean = st.tauMean;
  // the cloud and the drops under each LED change slowly: a third of the LEDs read them each frame, all on the first
  const all = st.drawn === 0;
  let cyc = st.drawn % 3;
  st.drawn++;
  for (let y = 0; y < H; y++) {
    const x0 = st.X0[y];
    const x1 = st.X1[y];
    let i = st.NB[y];
    for (let x = x0; x <= x1; x++, i++) {
      // the Sun on the ground; past the terminator nothing is lit
      const turn = cyc === 0;
      cyc = cyc === 2 ? 0 : cyc + 1;
      const mu0 = -((NX[i] * ax + NY[i] * ay + NZ[i] * az) >> 14);
      if (mu0 < 64) continue;
      // sin(theta / 2), theta the angle from the antisolar point, Q14, from |v - a|^2 in Q28
      const dx = VX[i] - ax;
      const dy = VY[i] - ay;
      const dz = VZ[i] - az;
      const dd = dx * dx + dy * dy + dz * dz;
      const sh = sqrtq(dd) >> 1;
      const lat = LAT[i];
      const uq = (LON[i] + rot - 64) & 65535;
      const c0 = uq >> 7;
      let tau;
      let lv;
      if (all || turn) {
        // the cloud: four texels, each its cell's thickness at its place in the cell
        let vq = lat + 16384 - 64; // rows of 128
        if (vq < 0) vq = 0;
        if (vq > (TH - 1) * 128) vq = (TH - 1) * 128;
        const r0 = vq >> 7;
        const fr = vq & 127;
        const o1 = r0 < TH - 1 ? TW : 0;
        const fc = uq & 127;
        const c1 = (c0 + 1) & (TW - 1);
        const i0 = r0 * TW;
        let ce = CE[i0 + c0];
        let pk = CPK[ce >> 5];
        const t00 = (PRF[(pk & 65535) + (ce & 31)] * (pk >> 16)) >> 8;
        ce = CE[i0 + c1];
        pk = CPK[ce >> 5];
        const t01 = (PRF[(pk & 65535) + (ce & 31)] * (pk >> 16)) >> 8;
        ce = CE[i0 + o1 + c0];
        pk = CPK[ce >> 5];
        const t10 = (PRF[(pk & 65535) + (ce & 31)] * (pk >> 16)) >> 8;
        ce = CE[i0 + o1 + c1];
        pk = CPK[ce >> 5];
        const t11 = (PRF[(pk & 65535) + (ce & 31)] * (pk >> 16)) >> 8;
        const ta = t00 * 128 + (t01 - t00) * fc;
        const tb = t10 * 128 + (t11 - t10) * fc;
        tau = (ta * 128 + (tb - ta) * fr) >> 14;
        const lod = st.LDA[i];
        if (lod > 0) tau += ((tauMean - tau) * lod) >> 8;
        if (tau > 255) tau = 255;
        TAUC[i] = tau;
        // the drops, on their own drifting map, as the nearest tabled size
        const dr = (lat + 16384) >> 8;
        const dm = st.DMAP[(dr > DH - 1 ? DH - 1 : dr) * DW + (((LON[i] + rd) & 65535) >> 8)]; // Q7
        let aF = (aBase * dm) >> 7; // a / a0, Q8
        if (aF > 1024) aF = 1024;
        if (aF < 64) aF = 64;
        lv = st.ALV[aF] * NT;
        LVC[i] = lv;
      } else {
        tau = TAUC[i];
        lv = LVC[i];
      }
      // the light
      const lit = mu0 >> 6; // Q8
      const lq = lit > 256 ? 256 : lit;
      const mu8 = st.M8[i];
      const cf = st.CF[tau]; // the top layer's once-scattered part, Q8
      const rt = st.RT[tau]; // the whole cloud's albedo, Q8
      const ss = st.SSF[(lit >> 3) * 33 + (mu8 >> 3)]; // Q8
      const sc = (ss * cf) >> 8;
      const base = (st.SB[(lq >> 2) * 33 + (mu8 >> 3)] * rt) >> 8;
      // the glory and the bows, from the table for the nearest drop size
      let gr = 0;
      let gg = 0;
      let gb = 0;
      const j = sh >> 4;
      if (j < NT - 1) {
        const e0 = RINGT[lv + j];
        const e1 = RINGT[lv + j + 1];
        const f = sh & 15;
        gr = (e0 & 1023) + ((((e1 & 1023) - (e0 & 1023)) * f) >> 4);
        gg = ((e0 >> 10) & 1023) + (((((e1 >> 10) & 1023) - ((e0 >> 10) & 1023)) * f) >> 4);
        gb = (e0 >>> 20) + ((((e1 >>> 20) - (e0 >>> 20)) * f) >> 4);
      }
      // cloud: the many-times-scattered light plus the once-scattered light with its rings, in the sunlight's colour
      const tt = lq * 3;
      let r = ((base + ((gr * sc) >> 8)) * st.TS[tt]) >> 8;
      let g = ((base + ((gg * sc) >> 8)) * st.TS[tt + 1]) >> 8;
      let b = ((base + ((gb * sc) >> 8)) * st.TS[tt + 2]) >> 8;
      // the sea under it, or the polar ice, and blue haze over it all, thicker toward the limb
      const ls = (lit * (256 - rt)) >> 8;
      const hz = (lit * st.AMA[i]) >> 9;
      const alat = lat < 0 ? -lat : lat;
      let ice = 0;
      if (alat > st.ICE[c0]) {
        ice = alat - st.ICE[c0];
        ice = ice >= 273 ? 256 : (ice * 15) >> 4;
        r += ((OCEANC[0] + (((ICEC[0] - OCEANC[0]) * ice) >> 8)) * ls + HAZEC[0] * hz) >> 8;
        g += ((OCEANC[1] + (((ICEC[1] - OCEANC[1]) * ice) >> 8)) * ls + HAZEC[1] * hz) >> 8;
        b += ((OCEANC[2] + (((ICEC[2] - OCEANC[2]) * ice) >> 8)) * ls + HAZEC[2] * hz) >> 8;
      } else {
        r += (OCEANC[0] * ls + HAZEC[0] * hz) >> 8;
        g += (OCEANC[1] * ls + HAZEC[1] * hz) >> 8;
        b += (OCEANC[2] * ls + HAZEC[2] * hz) >> 8;
      }
      // the Sun's glint off the sea, only through gaps: the direct beam down and back up through the cloud
      const nh = (((mu0 + (mu8 << 6)) >> 1) * st.IRS[dd >> 22 > 256 ? 256 : dd >> 22]) >> 13;
      const gk = (16384 - nh) >> 2;
      if (gk < 256 && ice < 256) {
        const trn = ((256 - cf) * (256 - cf)) >> 8;
        const gl = ((((gk < 0 ? 256 : st.GL[gk]) * (256 - ice)) >> 8) * trn) >> 8;
        r += (GLINTC[0] * gl) >> 8;
        g += (GLINTC[1] * gl) >> 8;
        b += (GLINTC[2] * gl) >> 8;
      }
      const a = st.AL[i];
      if (a < 256) {
        r = (r * a) >> 8;
        g = (g * a) >> 8;
        b = (b * a) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  // the haze past the limb, where the Sun reaches it
  const cr = st.CGT[((sr * sr) >> 14) >> 4];
  for (let n = 0; n < st.nring; n++) {
    const nx = (cr * st.RC[n]) >> 14;
    const ny = (cr * st.RS[n]) >> 14;
    const m0 = -((nx * ax + ny * ay - sr * az) >> 14);
    if (m0 <= -1500) continue;
    let lt = m0 + 1500;
    lt = lt > 6000 ? 256 : (lt * 256) / 6000 | 0;
    const a = (st.HZR[st.RH[n]] * lt) >> 8;
    const rr = (HAZEC[0] * a) >> 9;
    const gg = (HAZEC[1] * a) >> 9;
    const bb = (HAZEC[2] * a) >> 9;
    if (rr > 0 || gg > 0 || bb > 0) display.setPixel(st.RX[n], st.RY[n], rr, gg, bb);
  }
}
