// ===== Patternflow pattern =====
// Title:   Wind Chime
// Family:  windchime
// Idea:    A wind chime hangs in an early slate-blue dawn, a swinging clapper with a sail beneath it is pushed about by incommensurate gusts and strikes its aluminium tubes, and each tube it hits flashes where it was struck and shimmers with the standing-wave nodes of its own length while it rocks back against its neighbours.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 345
// Round:   345
// ===============================
// @matrix 64x128
// @knobs Tubes=-1..1, Breeze=0..4, Clapper=-1..1, Damper=-1..1
//
// Knob 1: Tubes. How many tubes hang: three below -0.7, then four, five, six (0, the opening), seven from 0.25 and eight from 0.6. Every count is cut from the same pentatonic ladder, so the shortest tube is about 0.4 of the longest. With three the clapper often finds only air, about 12 blows a minute; with eight the neighbours clink and it is 30.
// Knob 2: Breeze. How hard the wind pushes the sail. At 0 a tube is touched every 15 seconds or so, at 1 about every 6, at 2 (the opening) every 3, at 4 it is a clatter of 50 blows a minute with the whole ring swinging. Gusts come more often as it rises, and the clouds drift faster.
// Knob 3: Clapper. The clapper's mass and where it hangs. At -1 it weighs 0.35 and its 2 LED ball hangs high, so it taps often and lightly (24 a minute, half as loud); at 0 it weighs 1; at 1 it weighs 2.8 and its 4 LED ball hangs low, so it strikes seldom and hard (13 a minute).
// Knob 4: Damper. How long a struck tube rings. At -1 a quarter of the opening, a flash and a flicker; at 0.06, the opening, a second or two, longest on the long tubes; at 1 four times that, so two or three tubes shimmer at once and glow into the sky.
//
// The tubes. Each is a free-free bar drawn with three modes from a sine table, in the ratios 1 : 2.76 : 5.4, with their nodes where a struck bar's nodes are. The clapper hangs at one height, so every tube is hit at its own place along its length and shows its own modes. The first mode runs at 0.62 Hz on the longest tube and rises with pitch.
//
// The motion. The clapper and the sail are a linear double pendulum on each horizontal axis, with a spring that stiffens as it swings, and the whole chime sways on its cord with the clapper. Tubes are pendula of their own length that rock after a blow and strike each other and the clapper with a restitution near 0.6; a blow's momentum is how loud it rings. The wind is two sines on its strength under a breathing envelope of two more, a direction that turns once in 26 s with two wobbles, and random gusts on top, all at clocks that do not divide each other. The chime turns slowly on its cord, which is what puts a near tube in front of a far one.
//
// The opening. The first update runs 24 s of wind ahead, 360 steps an update on a dark panel, until a tube is ringing, and then the dawn comes up over a third of a second. A change of tube count runs 1.5 s ahead the same way and does not darken the panel.
//
// The device twin, wind-chime.h, draws the same frames: the sine is a 257-entry literal, every step of the physics is integer arithmetic at 120 steps a second, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NMAX = 8;
const STEP_US = 8333; // one physics step
const HQ = 273; // a step in 32768ths of a second
const RING = 15; // the ring the tubes hang on, LED
const R256 = RING * 256;
const R16 = RING * 16;
const CXQ = 32 * 16;
const YP = 20; // where the strings leave the plate
const HANG = 48; // the knot on every tube
const YS = 112; // the sail's centre
const LMAX = 62; // the longest tube
const GRAV = 400; // LED/s^2 behind every period
const M2 = 282; // the sail's mass, Q8
const ACC0 = 240; // wind acceleration on the sail for a wind of 1.0, LED/s^2 (Q8 per unit of the Q8 wind)
const PRIME = 2880; // 24 s of wind before the first frame
const BOOT_CHUNK = 360; // steps run on each update while it gets there
const RING_CHUNK = 180; // steps a try for a ringing tube costs
const GB = ((GRAV * 256) / 18) | 0; // the whole chime swaying on its cord, a pendulum of 18 LED
const G2Q = ((GRAV * 256) / 14) | 0; // the sail's link, a short stiff pendulum of 14 LED however far it hangs
const RT256 = 720; // a tube's contact radius

// a quarter of a sine in Q14, 257 steps; the rest of the 1024 is symmetry
const QS = [0,101,201,302,402,503,603,704,804,904,1005,1105,1205,1306,1406,1506,1606,1706,1806,1906,2006,2105,2205,2305,2404,2503,2603,2702,2801,2900,2999,3098,3196,3295,3393,3492,3590,3688,3786,3883,3981,4078,4176,4273,4370,4467,4563,4660,4756,4852,4948,5044,5139,5235,5330,5425,5520,5614,5708,5803,5897,5990,6084,6177,6270,6363,6455,6547,6639,6731,6823,6914,7005,7096,7186,7276,7366,7456,7545,7635,7723,7812,7900,7988,8076,8163,8250,8337,8423,8509,8595,8680,8765,8850,8935,9019,9102,9186,9269,9352,9434,9516,9598,9679,9760,9841,9921,10001,10080,10159,10238,10316,10394,10471,10549,10625,10702,10778,10853,10928,11003,11077,11151,11224,11297,11370,11442,11514,11585,11656,11727,11797,11866,11935,12004,12072,12140,12207,12274,12340,12406,12472,12537,12601,12665,12729,12792,12854,12916,12978,13039,13100,13160,13219,13279,13337,13395,13453,13510,13567,13623,13678,13733,13788,13842,13896,13949,14001,14053,14104,14155,14206,14256,14305,14354,14402,14449,14497,14543,14589,14635,14680,14724,14768,14811,14854,14896,14937,14978,15019,15059,15098,15137,15175,15213,15250,15286,15322,15357,15392,15426,15460,15493,15525,15557,15588,15619,15649,15679,15707,15736,15763,15791,15817,15843,15868,15893,15917,15941,15964,15986,16008,16029,16049,16069,16088,16107,16125,16143,16160,16176,16192,16207,16221,16235,16248,16261,16273,16284,16295,16305,16315,16324,16332,16340,16347,16353,16359,16364,16369,16373,16376,16379,16381,16383,16384,16384];
const SIN = new Int16Array(1024);
for (let i = 0; i <= 256; i++) {
  SIN[i] = QS[i];
  SIN[512 - i] = QS[i];
  if (i) {
    SIN[512 + i] = -QS[i];
    SIN[1024 - i] = -QS[i];
  }
}
const fl = Math.floor;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// the first three modes of a free-free bar along its length, 0..255 from top to bottom, +-256
const PHI = new Int16Array(3 * 256);
for (let s = 0; s < 256; s++) {
  const t = s * 4 - 512;
  PHI[s] = SIN[(t + 256) & 1023] >> 6;
  PHI[256 + s] = SIN[((t * 3) >> 1) & 1023] >> 6;
  PHI[512 + s] = SIN[(2 * t + 256) & 1023] >> 6;
}
const MW = [256, 190, 130]; // how hard a blow drives each mode
const PENT = [0, 2, 4, 7, 9, 12, 14, 16];
const LF = new Int32Array(17); // tube length against semitones up the ladder, Q12
LF[0] = 4096;
for (let s = 1; s < 17; s++) LF[s] = (LF[s - 1] * 62037) >> 16;
// the three things the Clapper knob sets, at 65 steps across -1..1
const M1T = new Int32Array(66);
const RCT = new Int32Array(66);
const YCT = new Int32Array(66);
M1T[0] = 90;
for (let i = 1; i < 66; i++) M1T[i] = (M1T[i - 1] * 67700) >> 16;
for (let i = 0; i < 66; i++) {
  const j = i > 64 ? 64 : i;
  RCT[i] = 34 + ((33 * j) >> 6);
  YCT[i] = 864 + ((160 * j) >> 6);
}
// how fast a ring dies against the Damper knob, Q8
const RATE = new Int32Array(66);
for (let i = 0; i < 66; i++) RATE[i] = fl(256 * Math.pow(4, 1 - Math.min(i, 64) / 32) + 0.5);
// the first mode's speed on show, per semitone up the ladder (phase per microsecond)
const INC1 = new Int32Array(17);
for (let s = 0; s < 17; s++) INC1[s] = fl(0.62 * Math.pow(2, s / 12) * 4294.967296 + 0.5);
const FL = [255, 236, 200, 156, 112, 76, 46, 26, 12, 4, 0, 0];
const WRATE = [588, 361, 313, 225, 164, 105, 64, 0]; // the wind's clocks, phase per microsecond: two on its strength, two wobbling its direction, one turning it, two on the breathing

// a tube across its width, 0 = left limb, 255 = right: lit from the upper left, dark at the limbs, a rim of sky light on the right
const HAZE = [86, 108, 132];
const TUBEF = new Uint8Array(4 * 256 * 3);
for (let f = 0; f < 4; f++)
  for (let i = 0; i < 256; i++) {
    const x = (i + 0.5) / 128 - 1;
    const nz = Math.sqrt(Math.max(0, 1 - x * x));
    const d = Math.max(0, -0.55 * x + 0.83 * nz);
    const edge = 0.3 + 0.7 * Math.sqrt(nz);
    const b = (0.2 + 0.8 * d) * edge;
    const sp = Math.pow(d, 28) * 0.85;
    const rim = x > 0.55 ? ((x - 0.55) / 0.45) * 0.4 : 0;
    const mix = f * 0.14;
    const col = [
      [36, 48, 72],
      [110, 132, 160],
      [180, 200, 222],
    ];
    for (let c = 0; c < 3; c++) {
      let v = b < 0.5 ? col[0][c] + (col[1][c] - col[0][c]) * (b / 0.5) : col[1][c] + (col[2][c] - col[1][c]) * ((b - 0.5) / 0.5);
      v += (246 - v) * sp + (110 - v * 0.4) * rim * (c === 0 ? 0.6 : c === 1 ? 0.85 : 1);
      v += (HAZE[c] - v) * mix;
      TUBEF[(f * 256 + i) * 3 + c] = clamp(fl(v + 0.5), 0, 255);
    }
  }
// a ball lit from the upper left, on a 17 by 17 grid of its own radius
const SPH = new Uint8Array(17 * 17);
for (let j = 0; j < 17; j++)
  for (let i = 0; i < 17; i++) {
    const x = (i - 8) / 8;
    const y = (j - 8) / 8;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const l = Math.max(0, -0.5 * x - 0.55 * y + 0.67 * z);
    SPH[j * 17 + i] = clamp(fl(255 * (0.16 + 0.84 * Math.pow(l, 1.2)) * (0.6 + 0.4 * z) + 0.5), 0, 255);
  }
// the sail's outline, a unit semicircle in 32 steps, Q8
const ELS = new Int32Array(33);
for (let i = 0; i <= 32; i++) ELS[i] = fl(256 * Math.sqrt(1 - (i / 32) * (i / 32)) + 0.5);
// a halo's fall-off against distance from a tube's edge, a LED in sixteenths halved
const HALO = new Uint8Array(64);
for (let i = 0; i < 64; i++) HALO[i] = fl(255 * Math.exp(-((i / 30) * (i / 30))) + 0.5);

// the sky: slate by rows, hazy lemon rising at the bottom and strongest at the left, soft streaks of cloud that drift with the wind
const RB = new Uint8Array(H * 3);
const LW = new Uint8Array(H); // how far the row has gone to lemon, 0..255
const CK = new Uint8Array(H); // cloud strength of the row
const TR = new Uint8Array(H * 3); // cloud tint
const DRF = new Uint8Array(H); // how fast the row's cloud goes against the rest
const CL = new Uint8Array(128);
const CXM = new Uint8Array(W); // lemon, stronger at the left
const RIDGE = new Int16Array(W); // the far ridge, Q4
{
  const keys = [[0, 20, 28, 46], [40, 32, 44, 66], [80, 52, 70, 94], [127, 88, 108, 128]];
  for (let y = 0; y < H; y++) {
    let k = 0;
    while (k < 2 && y > keys[k + 1][0]) k++;
    const t = (y - keys[k][0]) / (keys[k + 1][0] - keys[k][0]);
    for (let c = 0; c < 3; c++) RB[y * 3 + c] = fl(keys[k][c + 1] + (keys[k + 1][c + 1] - keys[k][c + 1]) * t + 0.5);
    const g = clamp((y - 84) / 40, 0, 1);
    LW[y] = fl(255 * 0.92 * g * g * (3 - 2 * g) + 0.5);
    const band = Math.max(0, Math.sin(y * 0.19 + 1.0) * Math.sin(y * 0.071 + 0.4)) + 0.6 * Math.max(0, Math.sin(y * 0.43 + 2.0) * Math.sin(y * 0.11 + 2.2));
    CK[y] = clamp(fl(band * 190 * (y < 110 ? 1 : (127 - y) / 17) + 0.5), 0, 255);
    for (let c = 0; c < 3; c++) TR[y * 3 + c] = fl([0.34, 0.34, 0.3][c] * 255 * (0.65 + 0.35 * (y / H)) + 0.5);
    DRF[y] = fl(110 + 145 * (0.5 + 0.5 * Math.sin(y * 0.37 + 0.6)) + 0.5);
  }
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    const v = Math.sin(a) + 0.8 * Math.sin(a * 2 + 1.3) + 0.35 * Math.sin(a * 4 + 0.4) + 0.15 * Math.sin(a * 6 + 2.1);
    CL[i] = clamp(fl(((Math.max(0, v - 0.25) / 1.6) * 255) + 0.5), 0, 255);
  }
  for (let x = 0; x < W; x++) {
    CXM[x] = fl(255 * (1.0 - 0.45 * (x / 63)) * 0.9 + 0.5);
    RIDGE[x] = fl(16 * (123.3 + 1.1 * Math.sin(x * 0.23 + 0.5) + 0.8 * Math.sin(x * 0.51 + 2.0) + 0.5 * Math.sin(x * 0.09)) + 0.5);
  }
}
// the plate the chime hangs from, an ellipse seen from a little above with a darker edge, as a 52 by 15 sprite
const PX0 = 6;
const PY0 = 9;
const PW = 52;
const PH = 15;
const PLATE = new Uint8Array(PW * PH * 4);
for (let j = 0; j < PH; j++)
  for (let i = 0; i < PW; i++) {
    let n = 0, r = 0, g = 0, b = 0;
    for (let sj = 0; sj < 4; sj++)
      for (let si = 0; si < 4; si++) {
        const x = PX0 + i + (si + 0.5) / 4 - 32;
        const y = PY0 + j + (sj + 0.5) / 4;
        const top = (x / 23) * (x / 23) + ((y - 15) / 3.4) * ((y - 15) / 3.4) < 1;
        const bot = (x / 23) * (x / 23) + ((y - 18.2) / 3.4) * ((y - 18.2) / 3.4) < 1;
        const mid = Math.abs(x) < 23 && y >= 15 && y < 18.2;
        if (!(top || bot || mid)) continue;
        n++;
        const lt = 1 - 0.32 * ((x + 23) / 46);
        if (top) {
          const front = y > 16.4 ? 0.9 : 1;
          r += 124 * lt * front; g += 138 * lt * front; b += 156 * lt * front;
        } else {
          r += 52 * lt; g += 64 * lt; b += 84 * lt;
        }
      }
    const p = (j * PW + i) * 4;
    if (n) {
      PLATE[p] = fl(r / n + 0.5);
      PLATE[p + 1] = fl(g / n + 0.5);
      PLATE[p + 2] = fl(b / n + 0.5);
    }
    PLATE[p + 3] = n * 16 - (n === 16 ? 1 : 0);
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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

function newState() {
  return {
    ready: false, boot: false, prime: 0, tries: 0, fade: 0, n: 0, zone: -1, acc: 0,
    tAng: new Int32Array(NMAX), rU: new Int32Array(NMAX), rV: new Int32Array(NMAX),
    tTop: new Int32Array(NMAX), tLen: new Int32Array(NMAX), tS: new Int32Array(NMAX), tIm: new Int32Array(NMAX),
    tW2: new Int32Array(NMAX), tInc: new Int32Array(NMAX * 3), tDk0: new Int32Array(NMAX * 3), dk: new Int32Array(NMAX * 3),
    b: new Int32Array(2), bv: new Int32Array(2),
    x1: new Int32Array(2), v1: new Int32Array(2), x2: new Int32Array(2), v2: new Int32Array(2),
    q: new Int32Array(NMAX * 2), w: new Int32Array(NMAX * 2),
    amp: new Int32Array(NMAX * 3), ph: new Uint32Array(NMAX * 3), hitE: new Int32Array(NMAX), hitS: new Int32Array(NMAX),
    wp: new Uint32Array(8), vp: new Uint32Array(3), cd: 0,
    gu: 0, gv: 0, gwait: 0, ou: 0, ov: 0, wm: 0, cflash: 0,
    breezeQ: 256, cloudQ: 190, m1: 256, rc16: 50, yc16: 944, yc: 59, G1Q: 0, R1: 0, R2: 0, RC: 0, rateQ: 256,
    tilt: new Int32Array(H), fb: new Uint8Array(W * H * 3),
  };
}

// the tubes: how many, their lengths from the ladder, where they hang and how they swing
function layout(st, n) {
  st.n = n;
  let prev = -1;
  for (let j = 0; j < n; j++) {
    const tg = ((((j * 32) / (n - 1)) | 0) + 1) >> 1;
    let best = 16;
    let bd = 99;
    for (let k = 0; k < 8; k++) {
      if (PENT[k] <= prev) continue;
      const d = Math.abs(PENT[k] - tg);
      if (d <= bd) {
        bd = d;
        best = PENT[k];
      }
    }
    prev = best;
    const L = (LMAX * LF[best]) >> 12;
    st.tLen[j] = L;
    st.tTop[j] = HANG - ((L * 57) >> 8);
    st.tIm[j] = (65536 / (200 + ((L * 200) / LMAX | 0))) | 0;
    st.tW2[j] = ((GRAV * 256) / (HANG - YP + ((L * 71) >> 8))) | 0;
    const a = ((j * 1024) / n | 0) + 70;
    st.tAng[j] = a;
    st.rU[j] = (R256 * SIN[(a + 256) & 1023]) >> 14;
    st.rV[j] = (R256 * SIN[a & 1023]) >> 14;
    const lrel = ((L * 256) / LMAX) | 0;
    const tau = (435 * (141 + ((230 * lrel) >> 8))) >> 8;
    for (let m = 0; m < 3; m++) {
      st.tInc[j * 3 + m] = m === 0 ? INC1[best] : m === 1 ? ((INC1[best] * 276) / 100) | 0 : ((INC1[best] * 540) / 100) | 0;
      st.tDk0[j * 3 + m] = (139776 / ((tau * 256) / (256 + 230 * m) | 0)) | 0;
    }
  }
  for (let j = 0; j < NMAX; j++) {
    st.q[j * 2] = st.q[j * 2 + 1] = st.w[j * 2] = st.w[j * 2 + 1] = 0;
    st.hitE[j] = 0;
    for (let m = 0; m < 3; m++) st.amp[j * 3 + m] = 0;
  }
  strikeRows(st);
}

// where along each tube the clapper's height falls, and how a tube tilts with the height
function strikeRows(st) {
  for (let j = 0; j < st.n; j++) st.tS[j] = clamp(((st.yc16 - st.tTop[j] * 16) * 16 / st.tLen[j]) | 0, 0, 255);
  const l1 = st.yc - YP;
  for (let y = 0; y < H; y++) st.tilt[y] = (((y - YP) * 256) / l1) | 0;
}

// the Clapper knob in the physics: mass, ball, how low it hangs, the two pendulum lengths
function clapper(st, k) {
  const kq = clamp(fl((k + 1) * 1024 + 0.5), 0, 2048);
  const i = kq >> 5;
  const fr = kq & 31;
  st.m1 = M1T[i] + (((M1T[i + 1] - M1T[i]) * fr) >> 5);
  st.rc16 = RCT[i] + (((RCT[i + 1] - RCT[i]) * fr) >> 5);
  const yc = YCT[i] + (((YCT[i + 1] - YCT[i]) * fr) >> 5);
  const rows = yc >> 4 !== st.yc;
  st.yc16 = yc;
  st.yc = yc >> 4;
  st.G1Q = (GRAV * 256 / (st.yc - YP)) | 0;
  st.R1 = (((st.m1 + M2) * 256) / st.m1) | 0;
  st.R2 = ((M2 * 256) / st.m1) | 0;
  st.RC = (22938 / st.m1) | 0;
  return rows;
}

function nextGust(st) {
  const gf = 6 + ((st.breezeQ * 10) >> 8);
  st.gwait = (((2000000 + (rnd32() >>> 16) * 146) * 16) / gf) | 0;
}

// a blow of strength a (0..255) on tube i, at the height the clapper hangs
function strike(st, i, a) {
  if (a > 255) a = 255;
  if (a < 12) return;
  const s = st.tS[i];
  for (let m = 0; m < 3; m++) {
    const p = PHI[m * 256 + s];
    const v = st.amp[i * 3 + m] + ((a * (p < 0 ? -p : p) * MW[m]) >> 8);
    st.amp[i * 3 + m] = v > 65535 ? 65535 : v;
  }
  if (a > st.hitE[i]) st.hitE[i] = a;
  st.hitS[i] = s;
}

// one physics step, 1/120 s
function step(st) {
  const n = st.n;
  for (let k = 0; k < 8; k++) st.wp[k] = (st.wp[k] + Math.imul(STEP_US, WRATE[k])) >>> 0;
  const env = 150 + ((SIN[st.wp[5] >>> 22] * 60) >> 14) + ((SIN[st.wp[6] >>> 22] * 45) >> 14);
  const sp = ((180 + ((SIN[st.wp[0] >>> 22] * 50) >> 14) + ((SIN[st.wp[1] >>> 22] * 26) >> 14)) * env) >> 8;
  const psi = ((st.wp[4] >>> 22) + ((250 * SIN[st.wp[2] >>> 22]) >> 14) + ((120 * SIN[st.wp[3] >>> 22]) >> 14)) & 1023;
  const wu = (sp * SIN[(psi + 256) & 1023]) >> 14;
  const wv = (sp * SIN[psi]) >> 14;
  st.gwait -= STEP_US;
  if (st.gwait <= 0) {
    const a = rnd32() >>> 22;
    const g = 230 + (((rnd32() >>> 16) * 150) >> 16);
    st.gu += (g * SIN[(a + 256) & 1023]) >> 14;
    st.gv += (g * SIN[a]) >> 14;
    nextGust(st);
  }
  st.gu -= st.gu < 0 ? -((-st.gu * 70 + 8191) >> 13) : (st.gu * 70 + 8191) >> 13;
  st.gv -= st.gv < 0 ? -((-st.gv * 70 + 8191) >> 13) : (st.gv * 70 + 8191) >> 13;
  const fu = ((wu * st.breezeQ) >> 8) + st.gu;
  const fv = ((wv * st.breezeQ) >> 8) + st.gv;
  st.ou += (fu - st.ou + 64) >> 7;
  st.ov += (fv - st.ov + 64) >> 7;
  st.wm += ((fu < 0 ? -fu : fu) + (fv < 0 ? -fv : fv) - st.wm + 64) >> 7;
  const F0 = fu * ACC0;
  const F1 = fv * ACC0;
  // the clapper and the sail
  for (let a = 0; a < 2; a++) {
    const x1 = st.x1[a];
    const x2 = st.x2[a];
    const d = x2 - x1;
    const q1 = x1 >> 4;
    const q2 = d >> 4;
    const g1 = (((st.G1Q * x1) >> 8) * (256 + ((((q1 * q1) >> 8) * 1137) >> 10))) >> 8;
    const g2 = (((G2Q * d) >> 8) * (256 + ((((q2 * q2) >> 8) * 2) >> 0))) >> 8;
    const a1 = -((st.R1 * g1) >> 8) + ((st.R2 * g2) >> 8) - ((st.v1[a] * 56) >> 8) + (((a ? F1 : F0) * st.RC) >> 8);
    const a2 = -g2 + (a ? F1 : F0) - ((st.v2[a] * 115) >> 8);
    // the clapper's string pulls the plate, so the whole chime sways with it
    const ab = ((((st.m1 + M2) * g1) >> 8) * 171 >> 10) - ((GB * st.b[a]) >> 8) - ((st.bv[a] * 180) >> 8);
    st.bv[a] += (ab * HQ + 16384) >> 15;
    st.b[a] += (st.bv[a] * HQ + 16384) >> 15;
    st.v1[a] += (a1 * HQ + 16384) >> 15;
    st.v2[a] += (a2 * HQ + 16384) >> 15;
    st.x1[a] += (st.v1[a] * HQ + 16384) >> 15;
    st.x2[a] += (st.v2[a] * HQ + 16384) >> 15;
  }
  // the tubes rock
  const tw0 = (F0 * 10) >> 7;
  const tw1 = (F1 * 10) >> 7;
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 2; a++) {
      const k = i * 2 + a;
      const acc = -((st.tW2[i] * st.q[k]) >> 8) - ((st.w[k] * 77) >> 8) + (a ? tw1 : tw0);
      st.w[k] += (acc * HQ + 16384) >> 15;
      st.q[k] += (st.w[k] * HQ + 16384) >> 15;
    }
  // the clapper against each tube
  const rc256 = st.rc16 * 16;
  const lim = RT256 + rc256;
  const im1 = (65536 / st.m1) | 0;
  for (let i = 0; i < n; i++) {
    const dx = st.x1[0] - (st.rU[i] + st.q[i * 2]);
    const dz = st.x1[1] - (st.rV[i] + st.q[i * 2 + 1]);
    const d2 = dx * dx + dz * dz;
    if (d2 >= lim * lim) continue;
    let dist = isqrt(d2);
    if (dist < 1) dist = 1;
    const nx = ((dx * 256) / dist) | 0;
    const nz = ((dz * 256) / dist) | 0;
    const pen = lim - dist;
    st.x1[0] += (nx * pen) >> 8;
    st.x1[1] += (nz * pen) >> 8;
    const vn = ((st.v1[0] - st.w[i * 2]) * nx + (st.v1[1] - st.w[i * 2 + 1]) * nz) >> 8;
    if (vn >= 0) continue;
    const j = (((256 + 150) * -vn) / (im1 + st.tIm[i])) | 0;
    const dvc = (j * im1) >> 8;
    const dvt = (j * st.tIm[i] * 160) >> 16;
    st.v1[0] += (dvc * nx) >> 8;
    st.v1[1] += (dvc * nz) >> 8;
    st.w[i * 2] -= (dvt * nx) >> 8;
    st.w[i * 2 + 1] -= (dvt * nz) >> 8;
    const loud = (j * 9) >> 8;
    strike(st, i, loud);
    if (loud > st.cflash) st.cflash = loud;
  }
  // neighbours against each other
  if (n > 2)
    for (let i = 0; i < n; i++) {
      const o = i + 1 === n ? 0 : i + 1;
      const dx = st.rU[i] + st.q[i * 2] - (st.rU[o] + st.q[o * 2]);
      const dz = st.rV[i] + st.q[i * 2 + 1] - (st.rV[o] + st.q[o * 2 + 1]);
      const d2 = dx * dx + dz * dz;
      if (d2 >= 4 * RT256 * RT256) continue;
      let dist = isqrt(d2);
      if (dist < 1) dist = 1;
      const nx = ((dx * 256) / dist) | 0;
      const nz = ((dz * 256) / dist) | 0;
      const pen = (2 * RT256 - dist) >> 1;
      st.q[i * 2] += (nx * pen) >> 8;
      st.q[i * 2 + 1] += (nz * pen) >> 8;
      st.q[o * 2] -= (nx * pen) >> 8;
      st.q[o * 2 + 1] -= (nz * pen) >> 8;
      const vn = ((st.w[i * 2] - st.w[o * 2]) * nx + (st.w[i * 2 + 1] - st.w[o * 2 + 1]) * nz) >> 8;
      if (vn >= 0) continue;
      const j = (((256 + 140) * -vn) / (st.tIm[i] + st.tIm[o])) | 0;
      const di = (j * st.tIm[i] * 160) >> 16;
      const doo = (j * st.tIm[o] * 160) >> 16;
      st.w[i * 2] += (di * nx) >> 8;
      st.w[i * 2 + 1] += (di * nz) >> 8;
      st.w[o * 2] -= (doo * nx) >> 8;
      st.w[o * 2 + 1] -= (doo * nz) >> 8;
      const loud = (j * 7) >> 8;
      strike(st, i, loud);
      strike(st, o, loud);
    }
  // the rings fade and their phases run
  for (let i = 0; i < n; i++) {
    for (let m = 0; m < 3; m++) {
      const k = i * 3 + m;
      const am = st.amp[k];
      if (am > 0) {
        const nv = am - ((am * st.dk[k]) >> 16) - 1;
        st.amp[k] = nv < 0 ? 0 : nv;
      }
      st.ph[k] = (st.ph[k] + Math.imul(STEP_US, st.tInc[k])) >>> 0;
    }
    st.hitE[i] -= (st.hitE[i] * 2482) >> 16;
  }
  st.cflash -= (st.cflash * 2482) >> 16;
}

// how fast each mode's ring dies, from the Damper knob
function decay(st) {
  for (let i = 0; i < st.n * 3; i++) st.dk[i] = (st.tDk0[i] * st.rateQ) >> 8;
}

function steps(st, count) {
  for (let i = 0; i < count; i++) step(st);
}

// how loud the loudest tube rings, 0..765
function loudest(st) {
  let best = 0;
  for (let i = 0; i < st.n; i++) {
    const e = (st.amp[i * 3] >> 8) + (st.amp[i * 3 + 1] >> 8) + (st.amp[i * 3 + 2] >> 8);
    if (e > best) best = e;
  }
  return best;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const tb = clamp(kv[0], -1, 1);
  const zone = tb < -0.7 ? 3 : tb < -0.35 ? 4 : tb < -0.12 ? 5 : tb < 0.25 ? 6 : tb < 0.6 ? 7 : 8;
  st.breezeQ = fl(31.22 + 112.64 * clamp(kv[1], 0, 4));
  st.cloudQ = Math.min(330, 40 + ((st.breezeQ * 150) >> 8));
  const rows = clapper(st, clamp(kv[2], -1, 1));
  const kq = clamp(fl((clamp(kv[3], -1, 1) + 1) * 1024 + 0.5), 0, 2048);
  const ri = kq >> 5;
  st.rateQ = RATE[ri] + (((RATE[ri + 1] - RATE[ri]) * (kq & 31)) >> 5);
  const us = fl(dt * 1e6 + 0.5);
  if (!st.ready) {
    st.ready = true;
    for (let k = 0; k < 8; k++) st.wp[k] = rnd32();
    for (let k = 0; k < 3; k++) st.vp[k] = rnd32();
    st.cd = rnd32();
    nextGust(st);
    layout(st, zone);
    st.zone = zone;
    st.boot = true;
    st.prime = PRIME;
    st.tries = 8;
  } else if (zone !== st.zone) {
    layout(st, zone);
    st.zone = zone;
    st.prime = 180;
  } else if (rows) strikeRows(st);
  decay(st);
  // the first 24 s of wind run ahead a chunk an update, on a dark panel, until a tube rings
  if (st.prime > 0) {
    const c = Math.min(st.prime, st.boot ? BOOT_CHUNK : RING_CHUNK);
    steps(st, c);
    st.prime -= c;
  } else if (st.boot) {
    if (st.tries > 0 && loudest(st) <= 90) {
      steps(st, RING_CHUNK);
      st.tries--;
    } else st.boot = false;
  }
  if (st.boot) st.acc = 0;
  else {
    st.acc += us;
    let c = 0;
    while (st.acc >= STEP_US && c < 40) {
      step(st);
      st.acc -= STEP_US;
      c++;
    }
    if (st.acc >= STEP_US) st.acc = 0;
    if (st.fade < 256) st.fade = Math.min(256, st.fade + 32);
  }
  st.vp[0] = (st.vp[0] + Math.imul(us, 116)) >>> 0;
  st.vp[1] = (st.vp[1] + Math.imul(us, 185)) >>> 0;
  st.vp[2] = (st.vp[2] + Math.imul(us, 22)) >>> 0;
  st.cd = (st.cd + ((us * (12 + ((st.wm * st.breezeQ) >> 12))) >>> 6)) >>> 0;
}

// ---------- drawing ----------
function blend(fb, p, r, g, b, a) {
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
}

// a soft line a little over a LED wide from (xa, y0) to (xb, y1), x in sixteenths, nearly vertical
function vline(fb, xa, y0, xb, y1, hw, r, g, b, al) {
  const n = y1 - y0;
  if (n <= 0) return;
  for (let y = y0; y <= y1 && y < H; y++) {
    if (y < 0) continue;
    const xc = xa + (((xb - xa) * (y - y0)) / n | 0);
    const xs = clamp((xc - hw - 8) >> 4, 0, W - 1);
    const xe = clamp((xc + hw + 8) >> 4, 0, W - 1);
    for (let x = xs; x <= xe; x++) {
      const u = x * 16 + 8 - xc;
      const cov = clamp(hw - (u < 0 ? -u : u) + 8, 0, 16);
      if (cov) blend(fb, (y * W + x) * 3, r, g, b, (cov * al) >> 4);
    }
  }
}

function drawSky(st) {
  const fb = st.fb;
  const cdp = st.cd >>> 17;
  let p = 0;
  for (let y = 0; y < H; y++) {
    const r0 = RB[y * 3], g0 = RB[y * 3 + 1], b0 = RB[y * 3 + 2];
    const lw = LW[y];
    const ck = (CK[y] * st.cloudQ) >> 8;
    const tr = TR[y * 3], tg = TR[y * 3 + 1], tb = TR[y * 3 + 2];
    const offq = cdp * DRF[y]; // in 256ths of a LED, a whole number of rows at the wrap
    const off = offq >> 8;
    const ff = offq & 255;
    for (let x = 0; x < W; x++) {
      let r = r0, g = g0, b = b0;
      if (lw) {
        const m = (lw * CXM[x]) >> 8;
        r += ((184 - r) * m) >> 8;
        g += ((170 - g) * m) >> 8;
        b += ((114 - b) * m) >> 8;
      }
      if (ck) {
        const i0 = (x + off) & 127;
        const c = ((CL[i0] + (((CL[(i0 + 1) & 127] - CL[i0]) * ff) >> 8)) * ck) >> 8;
        r += (c * tr) >> 8;
        g += (c * tg) >> 8;
        b += (c * tb) >> 8;
      }
      fb[p++] = r > 255 ? 255 : r;
      fb[p++] = g > 255 ? 255 : g;
      fb[p++] = b > 255 ? 255 : b;
    }
  }
  // the far ridge along the bottom
  for (let x = 0; x < W; x++)
    for (let y = 121; y < H; y++) {
      const a = clamp(y * 16 + 16 - RIDGE[x], 0, 16);
      if (a) blend(fb, (y * W + x) * 3, 30, 40, 58, a >= 16 ? 256 : a * 16);
    }
}

function drawPlate(st, ox) {
  const fb = st.fb;
  for (let j = 0; j < PH; j++)
    for (let i = 0; i < PW; i++) {
      const q = (j * PW + i) * 4;
      const a = PLATE[q + 3];
      const x = PX0 + i + ox;
      if (a && x >= 0 && x < W) blend(fb, ((PY0 + j) * W + x) * 3, PLATE[q], PLATE[q + 1], PLATE[q + 2], a >= 240 ? 256 : a);
    }
}

function drawTube(st, i, xs0, qs, z) {
  const fb = st.fb;
  const L = st.tLen[i];
  const topQ = st.tTop[i] * 16 + ((z * 11) >> 10);
  const botQ = topQ + L * 16;
  const y0 = Math.max(0, topQ >> 4);
  const y1 = Math.min(H - 1, (botQ - 1) >> 4);
  const fi = clamp(3 - (((z + R256) * 4) >> 13), 0, 3);
  const hw = 33 + ((z * 15) >> 16);
  const kW = ((255 * 4096) / (2 * hw)) | 0;
  const invL = ((16 * 65536) / L) | 0;
  const a1 = st.amp[i * 3] >> 8, a2 = st.amp[i * 3 + 1] >> 8, a3 = st.amp[i * 3 + 2] >> 8;
  const c1 = SIN[((st.ph[i * 3] >>> 22) + 256) & 1023], c2 = SIN[((st.ph[i * 3 + 1] >>> 22) + 256) & 1023], c3 = SIN[((st.ph[i * 3 + 2] >>> 22) + 256) & 1023];
  const es = Math.min(255, a1 + a2 + a3);
  const hE = st.hitE[i];
  const hy = topQ + ((st.hitS[i] * L * 16) >> 8);
  const lit = es + hE > 6;
  for (let pass = lit ? 0 : 1; pass < 2; pass++)
    for (let y = y0; y <= y1; y++) {
      const cv = Math.min(y * 16 + 16, botQ) - Math.max(y * 16, topQ);
      if (cv <= 0) continue;
      const rel = y * 16 + 8 - topQ;
      const s = clamp((rel * invL) >> 16, 0, 255);
      const b1 = (((a1 * PHI[s]) >> 8) * c1) >> 14;
      const b2 = (((a2 * PHI[256 + s]) >> 8) * c2) >> 14;
      const b3 = (((a3 * PHI[512 + s]) >> 8) * c3) >> 14;
      const sum = b1 + b2 + b3;
      const dx = clamp((sum * 3) >> 5, -40, 40);
      const xc = xs0 + ((qs * st.tilt[y]) >> 8) + dx;
      const dyr = (((y * 16 + 8 - hy) < 0 ? hy - y * 16 - 8 : y * 16 + 8 - hy) >> 4);
      const fl8 = (hE * FL[dyr > 11 ? 11 : dyr]) >> 8;
      const pos = sum > 0 ? sum : 0;
      const neg = sum < 0 ? -sum : 0;
      let ew = fl8 + ((pos * 3) >> 2) + (es >> 2);
      let et = (es >> 1) + ((a2 + a3) >> 2);
      ew = ew > 255 ? 255 : ew;
      et = et > 255 ? 255 : et;
      if (pass === 0) {
        // the light a ringing tube throws on the sky around it
        const ha = (ew * 3 + et * 2) >> 3;
        if (ha < 3) continue;
        const xs = clamp((xc - hw - 150) >> 4, 0, W - 1);
        const xe = clamp((xc + hw + 150) >> 4, 0, W - 1);
        for (let x = xs; x <= xe; x++) {
          const u = x * 16 + 8 - xc;
          const e = (u < 0 ? -u : u) - hw;
          const h = (HALO[e < 0 ? 0 : e >> 1 > 63 ? 63 : e >> 1] * ha) >> 7;
          if (!h) continue;
          const p = (y * W + x) * 3;
          const v0 = fb[p] + ((h * 140) >> 8), v1 = fb[p + 1] + ((h * 200) >> 8), v2 = fb[p + 2] + ((h * 210) >> 8);
          fb[p] = v0 > 255 ? 255 : v0;
          fb[p + 1] = v1 > 255 ? 255 : v1;
          fb[p + 2] = v2 > 255 ? 255 : v2;
        }
        continue;
      }
      const ar = (ew * 214 + et * 70) >> 8;
      const ag = (ew * 236 + et * 200) >> 8;
      const ab = (ew * 255 + et * 190) >> 8;
      let mrow = 256 - Math.min(110, neg >> 1);
      if (s < 9) mrow = (mrow * 150) >> 8;
      const wr = (s * s) >> 8;
      const xs = clamp((xc - hw - 8) >> 4, 0, W - 1);
      const xe = clamp((xc + hw + 8) >> 4, 0, W - 1);
      for (let x = xs; x <= xe; x++) {
        const u = x * 16 + 8 - xc;
        const cov = clamp(hw - (u < 0 ? -u : u) + 8, 0, 16);
        if (!cov) continue;
        const idx = clamp(((u + hw) * kW) >> 12, 0, 255);
        const t = (fi * 256 + idx) * 3;
        let r = ((TUBEF[t] * mrow) >> 8) + ar + ((wr * 24) >> 8);
        let g = ((TUBEF[t + 1] * mrow) >> 8) + ag + ((wr * 18) >> 8);
        let b = ((TUBEF[t + 2] * mrow) >> 8) + ab;
        blend(fb, (y * W + x) * 3, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, cov * cv);
      }
    }
  // the string, from the plate to the knot, pale against the tube
  const kx = xs0 + ((qs * st.tilt[HANG]) >> 8);
  const zy = (z * 11) >> 14;
  vline(fb, xs0 + ((qs * st.tilt[YP]) >> 8), YP - 1, kx, HANG + zy, 8 + fi, 176, 192, 210, 150 - fi * 18);
}

function drawClapper(st, cx16, z, rise, sx16, sw16, sail, px16) {
  const fb = st.fb;
  const cy16 = st.yc16 + ((z * 11) >> 10) - rise;
  const rc = st.rc16;
  // the string up to the plate, then the ball
  vline(fb, px16, YP - 1, cx16, (cy16 >> 4), 8, 150, 168, 190, 200);
  const x0 = Math.max(0, (cx16 - rc - 8) >> 4), x1 = Math.min(W - 1, (cx16 + rc + 8) >> 4);
  const y0 = Math.max(0, (cy16 - rc - 8) >> 4), y1 = Math.min(H - 1, (cy16 + rc + 8) >> 4);
  const fb2 = st.cflash;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - cx16, dy = y * 16 + 8 - cy16;
      const d2 = dx * dx + dy * dy;
      if (d2 > (rc + 8) * (rc + 8)) continue;
      const cov = clamp(rc - isqrt(d2) + 8, 0, 16);
      if (!cov) continue;
      const nx = clamp(((dx * 256) / rc) | 0, -255, 255);
      const ny = clamp(((dy * 256) / rc) | 0, -255, 255);
      const lt = SPH[((ny + 256) >> 5) * 17 + ((nx + 256) >> 5)];
      let r = 30 + ((lt * 190) >> 8) + ((fb2 * 120) >> 8);
      let g = 38 + ((lt * 166) >> 8) + ((fb2 * 140) >> 8);
      let b = 54 + ((lt * 108) >> 8) + ((fb2 * 140) >> 8);
      blend(fb, (y * W + x) * 3, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, cov << 4);
    }
  // the rod down to the sail, then the sail, a disc dark against the horizon
  const sy = YS * 16 - rise - sail;
  vline(fb, cx16, (cy16 + rc) >> 4, sx16, ((sy - 7 * 16) >> 4), 10, 44, 56, 74, 235);
  const hh = 7 * 16;
  for (let y = (sy - hh) >> 4; y <= (sy + hh) >> 4; y++) {
    if (y < 0 || y >= H) continue;
    const t = (((y * 16 + 8 - sy) * 32) / hh) | 0;
    const e = ELS[t < 0 ? -t > 32 ? 32 : -t : t > 32 ? 32 : t];
    const hwr = (sw16 * e) >> 8;
    const xs = clamp((sx16 - hwr - 8) >> 4, 0, W - 1), xe = clamp((sx16 + hwr + 8) >> 4, 0, W - 1);
    const tone = clamp(((y * 16 + 8 - (sy - hh)) * 255) / (2 * hh) | 0, 0, 255);
    const r = 66 - ((tone * 36) >> 8), g = 86 - ((tone * 42) >> 8), b = 104 - ((tone * 46) >> 8);
    for (let x = xs; x <= xe; x++) {
      const u = x * 16 + 8 - sx16;
      const cov = clamp(hwr - (u < 0 ? -u : u) + 8, 0, 16);
      if (cov) blend(fb, (y * W + x) * 3, r, g, b, cov << 4);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  if (st.boot) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const fb = st.fb;
  drawSky(st);
  const al = (((st.vp[2] >>> 22) + ((150 * SIN[st.vp[0] >>> 22]) >> 14) + ((70 * SIN[st.vp[1] >>> 22]) >> 14)) & 1023);
  const ca = SIN[(al + 256) & 1023], sa = SIN[al];
  const bo = (st.b[0] * ca - st.b[1] * sa) >> 18;
  drawPlate(st, (bo + 8) >> 4);
  vline(fb, CXQ, 0, CXQ + bo, 12, 10, 150, 166, 186, 220);
  const n = st.n;
  const xs0 = new Int32Array(NMAX + 1), qs = new Int32Array(NMAX + 1), zz = new Int32Array(NMAX + 1), ord = new Int32Array(NMAX + 1);
  for (let i = 0; i < n; i++) {
    const ang = (st.tAng[i] + al) & 1023;
    xs0[i] = CXQ + bo + ((R16 * SIN[(ang + 256) & 1023]) >> 14);
    zz[i] = (R256 * SIN[ang]) >> 14;
    qs[i] = (st.q[i * 2] * ca - st.q[i * 2 + 1] * sa) >> 18;
  }
  const cx16 = clamp(CXQ + bo + ((st.x1[0] * ca - st.x1[1] * sa) >> 18), 64, 960);
  zz[n] = (st.x1[0] * sa + st.x1[1] * ca) >> 14;
  // far to near
  for (let i = 0; i <= n; i++) {
    let j = i;
    while (j > 0 && zz[ord[j - 1]] > zz[i]) {
      ord[j] = ord[j - 1];
      j--;
    }
    ord[j] = i;
  }
  const rise = ((((st.x1[0] * st.x1[0]) + (st.x1[1] * st.x1[1])) / ((st.yc - YP) * 8192)) | 0);
  const dxs = st.x2[0] - st.x1[0], dzs = st.x2[1] - st.x1[1];
  const sx16 = clamp(CXQ + bo + ((st.x2[0] * ca - st.x2[1] * sa) >> 18), 72, 952);
  // the sail turns its face to the wind
  const oz = (st.ou * sa + st.ov * ca) >> 14, ox = (st.ou * ca - st.ov * sa) >> 14;
  const sw16 = 34 + ((44 * (oz < 0 ? -oz : oz)) / ((ox < 0 ? -ox : ox) + (oz < 0 ? -oz : oz) + 64) | 0);
  const rise2 = (((dxs * dxs) + (dzs * dzs)) / ((YS - st.yc) * 8192)) | 0;
  for (let k = 0; k <= n; k++) {
    const i = ord[k];
    if (i < n) drawTube(st, i, xs0[i], qs[i], zz[i]);
    else drawClapper(st, cx16, zz[n], rise, sx16, sw16, rise2, CXQ + bo);
  }
  // the dawn comes up over a third of a second once the chime is ringing
  const f = st.fade;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, (fb[p] * f) >> 8, (fb[p + 1] * f) >> 8, (fb[p + 2] * f) >> 8);
    }
}
