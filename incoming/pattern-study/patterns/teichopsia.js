// ===== Patternflow pattern =====
// Title:   Teichopsia
// Family:  teichopsia
// Idea:    A slow wave of spent nerve cells crosses the visual cortex at one steady pace, and because the cortex gives the middle of sight far more room than its edge, the wave shows up as a zigzag arc of shimmering colour that is born small beside the centre and swells and speeds outward, wiping the soft lights it passes into a dim, drained blind patch that fills back in behind it; where two waves meet, both stop.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 505; the visual field is mapped to the cortex by Schwartz's complex logarithm w = log(z + a) (1977), each hemifield to its own hemisphere, and the wave is Leao's spreading depression (1944) that Lashley timed across his own migraine aura (1941)
// Round:   505
// ===============================
// @matrix 64x128
// @knobs Onset=-1..1, Fronts=0..4, Scotoma=-1..1, Teeth=-1..1
//
// Knob 1: Onset. Where on the cortex each wave starts. At -1 right at the centre of sight, so a small half ring opens round the middle and swells; at the opening a few LEDs off the centre, the classic arc that grows into a C and runs for the edge; at 1 out near the edge of the field, so the outward half leaves at once and a wide arc closes in on the centre, slowing and shrinking its teeth as it comes.
// Knob 2: Fronts. How many arcs can cross at once: one at 0, two at the opening, four at 4, where arcs in the same half of the field cut each other off and both stop where they meet. Whatever the count, a new wave starts within a couple of seconds of the last arc leaving the panel.
// Knob 3: Scotoma. What the blind patch behind each arc shows and for how long. At -1 the brain fills it in, so the small lights go but the colour wash stays and it heals quickly; at the opening a dim boiling fog that keeps a third of the colour beneath; at 1 a black hole that trails far behind the arc and heals slowly.
// Knob 4: Teeth. The zigzag of the arc and its weight. At -1 a faint smooth thread; at the opening the fortification teeth, small near the centre and large at the edge, gold and red outside and cyan and violet inside; at 1 tall teeth on a heavy line with wide coloured fringes.

const W = 64;
const H = 128;
const NFM = 4; // most waves at once
const NFT = [1, 2, 2, 3, 4]; // waves at Fronts 0 to 4
const NB = 9; // colour washes
const NL = 30; // small lights
const UMIN = 1159; // ln(3.1) in Q10, the cortex at the centre of sight
const UMAX = 3670; // ln(36), near the side edges of the panel
const NEVER = 30000;
const LEVEL = 84; // the level the eye holds the washes at, brightest colour of 255
const TQM = 24; // how far an LED can sit from its cell's middle, LED/16, with room to spare // the radius a wave that does not die on the way dies at, Q10
// atan of 2^-i in 1/65536 of a turn, for the vectoring CORDIC
const CAT = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0];
// log2(1 + i / 64) in Q16
const L2T = [0, 1466, 2909, 4331, 5732, 7112, 8473, 9814, 11136, 12440, 13727, 14996, 16248, 17484, 18704, 19909, 21098, 22272, 23433, 24579, 25711, 26830, 27936, 29029, 30109, 31178, 32234, 33279, 34312, 35334, 36346, 37346, 38336, 39316, 40286, 41246, 42196, 43137, 44068, 44990, 45904, 46809, 47705, 48593, 49472, 50344, 51207, 52063, 52911, 53751, 54584, 55410, 56229, 57040, 57845, 58643, 59434, 60219, 60997, 61769, 62534, 63294, 64047, 64794, 65536];
// washes and lights, red, green, blue of 256
const WASH = [144, 48, 204, 24, 144, 156, 228, 108, 24, 48, 72, 216, 192, 36, 96, 36, 156, 72, 108, 96, 180, 60, 180, 204, 204, 72, 156];
const LITE = [255, 214, 160, 255, 170, 90, 150, 220, 255, 255, 140, 170, 200, 255, 190, 255, 240, 220];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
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

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// log2 of a positive integer below 2^16, in Q10
function log2q(n) {
  let m = 0;
  while (n >> (m + 1)) m++;
  const f = (n << (16 - m)) - 65536;
  const i = f >> 10;
  const l = L2T[i] + (((L2T[i + 1] - L2T[i]) * (f & 1023)) >> 10);
  return (m << 10) + (l >> 6);
}

// the angle of (X, Y) in 1/65536 of a turn, -32768 to 32768, by a vectoring CORDIC
function atan16(X, Y) {
  let z = 0;
  if (X < 0) {
    X = -X;
    Y = -Y;
    z = 32768;
  }
  for (let i = 0; i < 13; i++) {
    const xs = X >> i;
    const ys = Y >> i;
    if (Y > 0) {
      X += ys;
      Y -= xs;
      z += CAT[i];
    } else {
      X -= ys;
      Y += xs;
      z -= CAT[i];
    }
  }
  return z > 32768 ? z - 65536 : z;
}

// the same angle by one division and a cubic for atan on 0..1, within about
// 16 of 65536 of a turn, for the LEDs on a front
function fatan(X, Y) {
  const ax = X < 0 ? -X : X;
  const ay = Y < 0 ? -Y : Y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const t = ((ay << 12) / ax) | 0;
    a = 2 * t + ((((t * (4096 - t)) >> 12) * (2552 + ((692 * t) >> 12))) >> 12);
  } else {
    const t = ((ax << 12) / ay) | 0;
    a = 16384 - 2 * t - ((((t * (4096 - t)) >> 12) * (2552 + ((692 * t) >> 12))) >> 12);
  }
  if (X < 0) a = 32768 - a;
  return Y < 0 ? -a : a;
}

// The LEDs per cortex unit M = |z + a| under each LED of the lower half, for
// the right half of the field (the left half reads the mirrored column), Q4,
// with a = 2.5 LED.
const TM = new Uint16Array(64 * 64);
for (let yy = 0; yy < 64; yy++) {
  for (let x = 0; x < 64; x++) {
    const P = 2 * x - 63 + 5;
    const Q = 2 * yy + 1;
    TM[yy * 64 + x] = isqrt((P * P + Q * Q) << 6);
  }
}
// The cortex under the middle of each cell of the half grid, lower half,
// right half of the field (the upper half negates v): u = ln|z + a| and
// v = arg(z + a) in Q10, M in Q4 and 1/M in Q14. Cell (i, jj) sits at LED
// (2i + 1, 2jj + 1) from the corner. The cells left of the meridian carry the
// map on across it, so the steps between cells have something to step to.
const CU = new Int16Array(32 * 32);
const CV = new Int16Array(32 * 32);
const CI = new Uint16Array(32 * 32);
const CMT = new Uint16Array(32 * 32);
for (let jj = 0; jj < 32; jj++) {
  for (let i = 0; i < 32; i++) {
    const c = jj * 32 + i;
    const P = 4 * i - 57;
    const Q = 4 * jj + 2;
    const N = P * P + Q * Q;
    const ln = (log2q(N) * 45426) >> 16;
    CU[c] = (ln >> 1) - 710;
    CV[c] = (atan16(P << 8, Q << 8) * 6434) >> 16;
    const m4 = isqrt(N << 6);
    CMT[c] = m4;
    CI[c] = (262144 / m4) | 0;
  }
}
// fade toward the vertical meridian, by column, for the right half, by LED and by cell
const CF = new Int32Array(64);
for (let x = 0; x < 64; x++) {
  const P = 2 * x - 63 + 5;
  CF[x] = P <= 0 ? 0 : P >= 9 ? 256 : (P * 256) / 9 | 0;
}
const CFC = new Int32Array(32);
for (let i = 0; i < 32; i++) {
  const P = 4 * i - 57;
  CFC[i] = P <= 0 ? 0 : P >= 9 ? 256 : (P * 256) / 9 | 0;
}
// the quarter steps between cells: for each LED row, the two rows of cells
// it lies between and the weight of the first, three to the nearer
const YA = new Int32Array(128);
const YB = new Int32Array(128);
const YW = new Int32Array(128);
for (let y = 0; y < 128; y++) {
  const odd = y & 1;
  let a = odd ? y >> 1 : (y >> 1) - 1;
  let b = a + 1;
  if (a < 0) a = 0;
  if (b > 63) b = 63;
  YA[y] = a;
  YB[y] = b;
  YW[y] = odd ? 3 : 1;
}
// a soft round stamp, (1 - q)^2 of r^2 / R^2, and a tighter one for lights
const STW = new Int32Array(257);
const STL = new Int32Array(257);
for (let q = 0; q <= 256; q++) {
  const u = 256 - q;
  STW[q] = (u * u) >> 8;
  STL[q] = (((u * u) >> 8) * u) >> 8;
}

function newState() {
  return {
    built: false,
    first: true,
    seed: 0,
    tr: 0,
    tms: 0,
    nf: 3,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    act: new Int32Array(NFM),
    fs: new Int32Array(NFM),
    fu: new Int32Array(NFM),
    fv: new Int32Array(NFM),
    fR: new Int32Array(NFM),
    fc: new Int32Array(NFM),
    fend: new Int32Array(NFM),
    fab: new Int32Array(NFM),
    fsm: new Int32Array(NFM),
    fw: new Int32Array(NFM),
    qt: 0,
    qw: 1500,
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    bvx: new Int32Array(NB),
    bvy: new Int32Array(NB),
    br: new Int32Array(NB),
    lx: new Int32Array(NL),
    ly: new Int32Array(NL),
    lvx: new Int32Array(NL),
    lvy: new Int32Array(NL),
    lp: new Uint32Array(NL),
    lf: new Int32Array(NL),
    sh: 0,
    gw: 256,
    gq: 65536,
    gs: 0,
    gn: 0,
    b1: 0,
    b2: 0,
    // per frame
    VA: new Int32Array(32 * 64 * 3),
    VL: new Int32Array(32 * 64 * 3),
    BG: new Int32Array(32 * 64),
    BB: new Int32Array(32 * 64),
    vfull: true,
    dc: 0,
    CM: new Uint8Array(32 * 64),
    SM: new Uint8Array(32 * 64),
    BL: new Int32Array(32 * 64),
    RCP: new Int32Array(64),
    RB0: new Int32Array(34),
    RB1: new Int32Array(34),
    TT: new Uint8Array(64 * 64),
    DK: new Int16Array(2048 * NFM),
    AK: new Int16Array(2048 * NFM),
    PRO: new Int32Array(256 * 3),
    pg4: -1,
    pe: 0,
    RQ: new Int32Array(32 * 32),
    TA: new Int32Array(32 * 32),
    TQ: new Int32Array(32 * 32),
    rpe: -1,
    rlam: -1,
    ra0: -1,
    T10: 0,
    H10: 0,
    lam: 0,
    amp: 0,
  };
}

// the farthest the wave from (u0, v0) has to run to clear its half of the panel, Q10
function reach(u0, v0) {
  let m = 0;
  for (let k = 0; k < 32; k++) {
    for (let e = 0; e < 3; e++) {
      if (e === 0 && k < 15) continue;
      const c = e === 0 ? 31 * 32 + k : e === 1 ? k * 32 + 31 : k * 32 + 15;
      const du = CU[c] - u0;
      for (let sg = -1; sg <= 1; sg += 2) {
        const dv = sg * CV[c] - v0;
        const d2 = du * du + dv * dv;
        if (d2 > m) m = d2;
      }
    }
  }
  return isqrt(m) + 40;
}

function spawn(st, k, u0, v0, s) {
  st.act[k] = 1;
  st.fs[k] = s;
  st.fu[k] = u0;
  st.fv[k] = v0;
  st.fR[k] = 0;
  st.fc[k] = 1132 + (rnd() % 252);
  st.fend[k] = reach(u0, v0);
  // one wave in eight dies on the way
  st.fab[k] = (rnd() & 7) === 0 ? ((st.fend[k] * (300 + (rnd() % 400))) / 1000) | 0 : NEVER;
  // the seam of the teeth goes where the wave leaves the panel first
  st.fsm[k] = u0 > 2400 ? 1 : 0;
  // The wave never moves its start, so how far each cell of its half lies
  // from the start on the cortex, and in what direction, holds for its life.
  const DK = st.DK;
  const AK = st.AK;
  const o = k * 2048;
  const pos = s > 0;
  for (let j = 0; j < 64; j++) {
    const row = (j >= 32 ? j - 32 : 31 - j) * 32;
    const sv = j >= 32 ? 1 : -1;
    for (let m = 14; m < 32; m++) {
      const ci = row + m;
      const du = CU[ci] - u0;
      const dv = sv * CV[ci] - v0;
      const c = o + j * 32 + (pos ? m : 31 - m);
      DK[c] = isqrt(du * du + dv * dv);
      AK[c] = (st.fsm[k] ? fatan(-du, -dv) : fatan(du, dv)) >> 1;
    }
  }
}

function onsetU(st) {
  const t = (st.k1s + 4096) >> 1;
  const shp = ((((t * t) >> 12) * 2458) + t * 1638) >> 12;
  let u = UMIN + ((shp * (UMAX - UMIN)) >> 12) + ((((rnd() & 511) - 256) * 90) >> 8);
  if (u < UMIN) u = UMIN;
  if (u > UMAX) u = UMAX;
  return u;
}

function newWave(st, k, side) {
  const u0 = onsetU(st);
  const v0 = (((rnd() & 2047) - 1024) * 1130) >> 10;
  let s = rnd() & 1 ? 1 : -1;
  if (side) s = side;
  spawn(st, k, u0, v0, s);
  // now and then the same wave starts in both hemispheres at once
  if ((rnd() % 9) === 0) {
    for (let j = 0; j < st.nf; j++) {
      if (j !== k && !st.act[j]) {
        spawn(st, j, u0, v0, -s);
        st.fab[j] = st.fab[k];
        st.fc[j] = st.fc[k];
        break;
      }
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let b = 0; b < NB; b++) {
    // one wash to each ninth of the panel to begin with
    st.bx[b] = ((b % 3) * 11 + (hash(b, 1, st.seed) % 11)) << 20;
    st.by[b] = (((b / 3) | 0) * 21 + (hash(b, 2, st.seed) % 21)) << 20;
    st.bvx[b] = (hash(b, 3, st.seed) % 520) - 260;
    st.bvy[b] = (hash(b, 4, st.seed) % 720) - 360;
    st.br[b] = 2200 + (hash(b, 5, st.seed) % 1300);
  }
  for (let l = 0; l < NL; l++) {
    st.lx[l] = (hash(l, 11, st.seed) % 32) << 20;
    st.ly[l] = (hash(l, 12, st.seed) % 64) << 20;
    st.lvx[l] = (hash(l, 13, st.seed) % 90) - 45;
    st.lvy[l] = (hash(l, 14, st.seed) % 90) - 45;
    st.lp[l] = hash(l, 15, st.seed);
    st.lf[l] = 200000 + (hash(l, 16, st.seed) % 500000);
  }
  st.b1 = hash(1, 21, st.seed);
  st.b2 = hash(2, 21, st.seed);
  st.built = true;
}

// The opening, laid out from the knobs the first update brings: as many waves
// as Fronts allows, each already some way across, so the first seconds show
// what the knobs make; the slots Fronts leaves empty wait to be let in.
const OPEN = [60, 24, 76, 40];
function opening(st) {
  let s0 = 0;
  for (let k = 0; k < NFM; k++) {
    if (k >= st.nf) {
      st.fw[k] = 1500 + 700 * k;
      continue;
    }
    if (st.act[k]) continue;
    // the first wave picks its side, the rest take turns
    newWave(st, k, k === 0 ? 0 : k & 1 ? -s0 : s0);
    if (k === 0) s0 = st.fs[0];
    const r = ((st.fend[k] * OPEN[k]) / 100 | 0) << 14;
    for (let j = 0; j < NFM; j++) if (st.act[j] && st.fR[j] === 0) st.fR[j] = r;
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
  const t1 = Math.floor(k1 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  st.nf = NFT[Math.floor(k2 + 0.5)];
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
    opening(st);
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }

  // how long the blind patch lasts behind the arc, and how slowly it heals
  const g3 = st.k3s + 4096;
  st.T10 = 60 + ((g3 * 300) >> 12);
  st.H10 = 120 + ((g3 * 760) >> 12);
  // the teeth: wavelength on the cortex and height against it
  const g4 = st.k4s + 4096;
  st.lam = 230 + ((g4 * 60) >> 12);
  st.amp = g4 < 4096 ? (g4 * 115) >> 12 : 115 + (((g4 - 4096) * 110) >> 12);

  // the waves
  for (let k = 0; k < NFM; k++) {
    if (st.act[k]) {
      st.fR[k] += st.fc[k] * ms;
      const R10 = st.fR[k] >> 14;
      if (R10 > st.fend[k] + st.T10 + st.H10 || R10 > st.fab[k] + st.T10 + st.H10 + 200) {
        st.act[k] = 0;
        st.fw[k] = 1500 + (rnd() % 5000) + (k >= 3 ? 3000 : 0);
      }
    } else if (k < st.nf) {
      st.fw[k] -= ms;
      if (st.fw[k] <= 0) newWave(st, k);
    }
  }
  // Sight is never long without an arc: when none has been on the panel for a
  // second or two, a wave starts in any free slot, on the side with fewer
  // waves going, while the others still heal.
  let front = 0;
  let sd = 0;
  for (let k = 0; k < NFM; k++) {
    if (!st.act[k]) continue;
    const R10 = st.fR[k] >> 14;
    if (R10 < st.fend[k] - 40 && R10 < st.fab[k] + 200) front = 1;
    sd += st.fs[k];
  }
  if (front) st.qt = 0;
  else {
    st.qt += ms;
    if (st.qt > st.qw) {
      for (let k = 0; k < NFM; k++) {
        if (!st.act[k]) {
          newWave(st, k, sd > 0 ? -1 : sd < 0 ? 1 : 0);
          st.qt = 0;
          st.qw = 1000 + (rnd() % 1500);
          break;
        }
      }
    }
  }

  // the colour washes and the small lights drift, each wash about its own
  // ninth of the panel so that together they keep it covered
  for (let b = 0; b < NB; b++) {
    st.bx[b] += st.bvx[b] * ms;
    st.by[b] += st.bvy[b] * ms;
    const hx = (b % 3) * 11 + 5;
    const hy = ((b / 3) | 0) * 21 + 10;
    if ((st.bx[b] < (hx - 9) << 20 && st.bvx[b] < 0) || (st.bx[b] > (hx + 9) << 20 && st.bvx[b] > 0)) st.bvx[b] = -st.bvx[b];
    if ((st.by[b] < (hy - 16) << 20 && st.bvy[b] < 0) || (st.by[b] > (hy + 16) << 20 && st.bvy[b] > 0)) st.bvy[b] = -st.bvy[b];
  }
  for (let l = 0; l < NL; l++) {
    st.lx[l] += st.lvx[l] * ms;
    st.ly[l] += st.lvy[l] * ms;
    if ((st.lx[l] < 0 && st.lvx[l] < 0) || (st.lx[l] > 32 << 20 && st.lvx[l] > 0)) st.lvx[l] = -st.lvx[l];
    if ((st.ly[l] < 0 && st.lvy[l] < 0) || (st.ly[l] > 64 << 20 && st.lvy[l] > 0)) st.lvy[l] = -st.lvy[l];
    st.lp[l] = (st.lp[l] + Math.imul(st.lf[l], ms)) >>> 0;
  }
  st.sh = (st.sh + ms * 3) & 1023;
  st.b1 = (st.b1 + Math.imul(ms, 2311347)) >>> 0;
  st.b2 = (st.b2 + Math.imul(ms, 1650731)) >>> 0;
  // the eye adapts, so the washes brighten or dim toward one level in a few
  // seconds however they lie
  if (st.gn > 0) {
    const m = (st.gs / st.gn) | 0;
    st.gq += (((LEVEL - m) * st.gw * ms) / ((LEVEL * 3000) >> 8)) | 0;
    if (st.gq < 128 << 8) st.gq = 128 << 8;
    if (st.gq > 640 << 8) st.gq = 640 << 8;
    st.gw = st.gq >> 8;
  }
}

// The view: washes and lights on a half-size grid, and the two together,
// packed ten bits a colour. They drift a third of a cell a second, so each
// frame works out one row in four, ph to 3 apart, or every row when ph is -1.
function view(st, ph) {
  const VA = st.VA;
  const VL = st.VL;
  const BB = st.BB;
  const sj = ph < 0 ? 1 : 4;
  const j00 = ph < 0 ? 0 : ph;
  for (let j = j00; j < 64; j += sj) {
    VA.fill(0, j * 96, j * 96 + 96);
    VL.fill(0, j * 96, j * 96 + 96);
  }
  for (let b = 0; b < NB; b++) {
    const R8 = st.br[b];
    const inv = ((256 << 20) / (R8 * R8)) | 0;
    const cx = st.bx[b] >> 12;
    const cy = st.by[b] >> 12;
    let i0 = (cx - R8) >> 8;
    let i1 = (cx + R8) >> 8;
    let j0 = (cy - R8) >> 8;
    let j1 = (cy + R8) >> 8;
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > 31) i1 = 31;
    if (j1 > 63) j1 = 63;
    const c0 = WASH[b * 3];
    const c1 = WASH[b * 3 + 1];
    const c2 = WASH[b * 3 + 2];
    for (let j = ph < 0 ? j0 : j0 + ((ph - j0) & 3); j <= j1; j += sj) {
      const dy = (j << 8) + 128 - cy;
      for (let i = i0; i <= i1; i++) {
        const dx = (i << 8) + 128 - cx;
        const q = (((dx * dx + dy * dy) >> 4) * inv) >> 16;
        if (q >= 256) continue;
        const p = STW[q];
        const o = (j * 32 + i) * 3;
        VA[o] += c0 * p;
        VA[o + 1] += c1 * p;
        VA[o + 2] += c2 * p;
      }
    }
  }
  for (let l = 0; l < NL; l++) {
    const R8 = 400;
    const inv = ((256 << 20) / (R8 * R8)) | 0;
    const cx = st.lx[l] >> 12;
    const cy = st.ly[l] >> 12;
    let i0 = (cx - R8) >> 8;
    let i1 = (cx + R8) >> 8;
    let j0 = (cy - R8) >> 8;
    let j1 = (cy + R8) >> 8;
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > 31) i1 = 31;
    if (j1 > 63) j1 = 63;
    const lc = (l % 6) * 3;
    const tw = 190 + ((SIN[st.lp[l] >>> 22] * 66) >> 14);
    const c0 = (LITE[lc] * tw) >> 8;
    const c1 = (LITE[lc + 1] * tw) >> 8;
    const c2 = (LITE[lc + 2] * tw) >> 8;
    for (let j = ph < 0 ? j0 : j0 + ((ph - j0) & 3); j <= j1; j += sj) {
      const dy = (j << 8) + 128 - cy;
      for (let i = i0; i <= i1; i++) {
        const dx = (i << 8) + 128 - cx;
        const q = (((dx * dx + dy * dy) >> 4) * inv) >> 16;
        if (q >= 256) continue;
        const p = STL[q];
        const o = (j * 32 + i) * 3;
        VL[o] += c0 * p;
        VL[o + 1] += c1 * p;
        VL[o + 2] += c2 * p;
      }
    }
  }
  // the washes through the eye's gain, and how bright the rows came out
  const gw = st.gw;
  let gs = 0;
  for (let j = j00; j < 64; j += sj) {
    for (let c = j * 32; c < j * 32 + 32; c++) {
      const o = c * 3;
      let c0 = (((VA[o] >> 8) * gw) >> 8) + (VL[o] >> 8);
      let c1 = (((VA[o + 1] >> 8) * gw) >> 8) + (VL[o + 1] >> 8);
      let c2 = (((VA[o + 2] >> 8) * gw) >> 8) + (VL[o + 2] >> 8);
      if (c0 > 255) c0 = 255;
      if (c1 > 255) c1 = 255;
      if (c2 > 255) c2 = 255;
      BB[c] = c0 | (c1 << 10) | (c2 << 20);
      gs += c0 > c1 ? (c0 > c2 ? c0 : c2) : c1 > c2 ? c1 : c2;
    }
  }
  st.gs = gs;
  st.gn = ph < 0 ? 2048 : 512;
}

// the arc across its width, in LED/16 from -128 to 128, with the colour rims
// the Teeth knob brings: a soft bump, and a fuller one for the core
function bump(e, c, w) {
  const d = e - c;
  if (d >= w || d <= -w) return 0;
  const v = ((w * w - d * d) * 255) / (w * w) | 0;
  return (v * v) >> 8;
}
function full(e, w) {
  if (e >= w || e <= -w) return 0;
  return ((w * w - e * e) * 255) / (w * w) | 0;
}
function profile(st) {
  const PRO = st.PRO;
  const g4 = st.k4s + 4096;
  // worked out again only when the knob has moved
  if (g4 === st.pg4) return st.pe;
  st.pg4 = g4;
  const cw = 12 + ((g4 * 12) >> 12);
  const fw = (g4 * 22) >> 12;
  const hw = 4 + ((fw * 3) >> 2);
  for (let i = 0; i < 256; i++) {
    const e = i - 128;
    const core = full(e, cw);
    const out = bump(e, cw - 2, hw);
    const inn = bump(e, 2 - cw, hw);
    const fo = (out * fw) / 22 | 0;
    const fi = (inn * fw) / 22 | 0;
    PRO[i * 3] = core;
    PRO[i * 3 + 1] = fo;
    PRO[i * 3 + 2] = fi;
  }
  // how far from the middle the profile reaches
  let pe = 0;
  for (let i = 0; i < 256; i++) {
    if (PRO[i * 3] | PRO[i * 3 + 1] | PRO[i * 3 + 2]) {
      const d = i < 128 ? 128 - i : i - 128;
      if (d > pe) pe = d;
    }
  }
  st.pe = pe + 1;
  return st.pe;
}

// the height of the teeth in LED/16 where the cortex has M4 LEDs to the unit (Q4)
function teeth(lam, A0, M4) {
  const lm = (lam * M4) >> 10;
  if (lm <= 40) return 0;
  let a = (A0 * M4) >> 10;
  if (a > 96) a = 96;
  return lm >= 72 ? a : (a * (((lm - 40) * 256) / 32 | 0)) >> 8;
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  view(st, st.vfull ? -1 : st.dc);
  st.vfull = false;
  st.dc = (st.dc + 1) & 3;
  const pe = profile(st);
  const VA = st.VA;
  const VL = st.VL;
  const BG = st.BG;
  const BB = st.BB;
  const gw = st.gw;
  const CM = st.CM;
  const SM = st.SM;
  const BL = st.BL;
  const RCP = st.RCP;
  const PRO = st.PRO;
  const g3 = st.k3s;
  const T10 = st.T10;
  const H10 = st.H10;
  const lam = st.lam;
  const amp = st.amp;
  const D = (41722 * lam) >> 10;
  const A0 = (amp * lam) >> 8;
  // the arc's weight: a faint thread with no teeth, a heavy line with tall ones
  const wt = 80 + (((st.k4s + 4096) * 200) >> 12);

  // The height of the teeth at each cell and each LED, how close to the
  // toothed line a cell's middle has to be for one of its four LEDs to be
  // lit, and so how far from the front, on the cortex, a cell can be lit.
  const RQ = st.RQ;
  const TA = st.TA;
  const TQ = st.TQ;
  const TT = st.TT;
  if (pe !== st.rpe || lam !== st.rlam || A0 !== st.ra0) {
    st.rpe = pe;
    st.rlam = lam;
    st.ra0 = A0;
    for (let c = 0; c < 32 * 32; c++) {
      const a = teeth(lam, A0, CMT[c]);
      TA[c] = a;
      TQ[c] = pe + TQM + (a > 0 ? ((48 * a) / ((lam * CMT[c]) >> 10)) | 0 : 0);
      RQ[c] = (((TQ[c] + a + 1) * CI[c]) >> 8) + 2;
    }
    for (let i = 0; i < 64 * 64; i++) TT[i] = teeth(lam, A0, TM[i]);
  }

  // Each wave lays over the cells of its own half of the field its blind
  // patch, the tissue it has spent (where another wave's arc stops), and the
  // cells whose middle lies near its toothed line.
  BL.fill(0);
  CM.fill(0);
  SM.fill(0);
  const DK = st.DK;
  const AK = st.AK;
  const fk = [];
  const fade = new Int32Array(NFM);
  const RW = new Int32Array(NFM);
  const RD = new Int32Array(NFM);
  const SAME = new Int32Array(NFM);
  for (let k = 0; k < NFM; k++) {
    if (!st.act[k]) continue;
    fk.push(k);
    const R = st.fR[k] >> 14;
    const rr = R - 40 > 0 ? R - 40 : 0;
    const rt = R - T10 > 0 ? R - T10 : 0;
    const rh = R - T10 - H10 > 0 ? R - T10 - H10 : 0;
    const rf = R - T10 - H10 - 300 > 0 ? R - T10 - H10 - 300 : 0;
    const iR = R > rr ? ((1 << 16) / (R - rr)) | 0 : 0;
    const iH = rt > rh ? ((1 << 16) / (rt - rh)) | 0 : 0;
    const ab = st.fab[k];
    const ae = ab + 200;
    let f = R < 120 ? (R * 256) / 120 | 0 : 256;
    if (R > ab) f = R > ae ? 0 : (f * (ae - R)) / 200 | 0;
    fade[k] = f;
    RW[k] = R;
    const rd = ((R << 12) / D) | 0;
    RD[k] = rd;
    const bit = 1 << k;
    const pos = st.fs[k] > 0;
    const o = k * 2048;
    for (let j = 0; j < 64; j++) {
      const row = (j >= 32 ? j - 32 : 31 - j) * 32;
      // m counts cells out from the meridian on the wave's side
      for (let m = 15; m < 32; m++) {
        const c = j * 32 + (pos ? m : 31 - m);
        const d = DK[o + c];
        if (d < R) {
          if (d >= rh) {
            let b;
            if (d >= rr) b = ((R - d) * iR) >> 8;
            else if (d >= rt) b = 256;
            else b = ((d - rh) * iH) >> 8;
            if (d > ab) b = d >= ae ? 0 : (b * (((ae - d) * 327) >> 8)) >> 8;
            b = (b * CFC[m]) >> 8;
            if (b > BL[c]) BL[c] = b;
          }
          if (d > rf && d < ae) SM[c] |= bit;
        }
        if (f) {
          const e = d - R;
          const ci = row + m;
          const rq = RQ[ci];
          if (e < rq && e > -rq) {
            // the toothed line through the middle of the cell
            const tri = (((AK[o + c] * rd) >> 11) & 255) - 128;
            let el = ((e * CMT[ci]) >> 10) - ((TA[ci] * (2 * (tri < 0 ? -tri : tri) - 128)) >> 7);
            if (el < 0) el = -el;
            if (el < TQ[ci]) CM[c] |= bit;
          }
        }
      }
    }
  }
  const nk = fk.length;
  for (let n = 0; n < nk; n++) {
    const k = fk[n];
    for (let m = 0; m < nk; m++) {
      const j = fk[m];
      if (j !== k && st.fs[j] === st.fs[k]) SAME[k] |= 1 << j;
    }
  }

  // The background of each cell with the blind patch laid over it, packed
  // ten bits a colour.
  const b1 = st.b1 >>> 22;
  const b2 = st.b2 >>> 22;
  for (let j = 0; j < 64; j++) {
    const by = 14 + ((SIN[((j * 56) + b2) & 1023] * 8) >> 14);
    for (let i = 0; i < 32; i++) {
      const c = j * 32 + i;
      const blind = BL[c];
      if (blind <= 0) {
        BG[c] = BB[c];
        continue;
      }
      const o = c * 3;
      const a0 = ((VA[o] >> 8) * gw) >> 8;
      const a1 = ((VA[o + 1] >> 8) * gw) >> 8;
      const a2 = ((VA[o + 2] >> 8) * gw) >> 8;
      let c0 = a0 + (VL[o] >> 8);
      let c1 = a1 + (VL[o + 1] >> 8);
      let c2 = a2 + (VL[o + 2] >> 8);
      // what the blind patch shows: a dim fog that keeps a third of the
      // colour beneath, so it reads as the scene draining, not as grey LEDs
      const lum = (a0 * 77 + a1 * 150 + a2 * 29) >> 8;
      const fg = ((lum * 100) >> 8) + by + ((SIN[((i * 80) + b1) & 1023] * 8) >> 14);
      let t0 = fg + (((a0 - lum) * 90) >> 8);
      let t1 = fg + (((a1 - lum) * 90) >> 8);
      let t2 = fg + 3 + (((a2 - lum) * 90) >> 8);
      if (t0 < 0) t0 = 0;
      if (t1 < 0) t1 = 0;
      if (t2 < 0) t2 = 0;
      let f0;
      let f1;
      let f2;
      if (g3 < 0) {
        const m = -g3;
        f0 = (a0 * m + t0 * (4096 - m)) >> 12;
        f1 = (a1 * m + t1 * (4096 - m)) >> 12;
        f2 = (a2 * m + t2 * (4096 - m)) >> 12;
      } else {
        f0 = (t0 * (4096 - g3) + 2 * g3) >> 12;
        f1 = (t1 * (4096 - g3) + 2 * g3) >> 12;
        f2 = (t2 * (4096 - g3) + 3 * g3) >> 12;
      }
      c0 = (c0 * (256 - blind) + f0 * blind) >> 8;
      c1 = (c1 * (256 - blind) + f1 * blind) >> 8;
      c2 = (c2 * (256 - blind) + f2 * blind) >> 8;
      if (c0 > 255) c0 = 255;
      if (c1 > 255) c1 = 255;
      if (c2 > 255) c2 = 255;
      BG[c] = c0 | (c1 << 10) | (c2 << 20);
    }
  }

  // every LED, two rows to a row of cells: the half grid a quarter step at a
  // time, then the arcs where a front passes
  const RB0 = st.RB0;
  const RB1 = st.RB1;
  for (let j = 0; j < 64; j++) {
    const r0 = (j > 0 ? j - 1 : 0) * 32;
    const r1 = j * 32;
    const r2 = (j < 63 ? j + 1 : 63) * 32;
    for (let i = 0; i < 32; i++) {
      const m3 = BG[r1 + i] * 3;
      RB0[i + 1] = ((BG[r0 + i] + m3) >> 2) & 0x0ff3fcff;
      RB1[i + 1] = ((m3 + BG[r2 + i]) >> 2) & 0x0ff3fcff;
    }
    RB0[0] = RB0[1];
    RB1[0] = RB1[1];
    RB0[33] = RB0[32];
    RB1[33] = RB1[32];
    for (let h2 = 0; h2 < 2; h2++) {
      const y = 2 * j + h2;
      const RB = h2 ? RB1 : RB0;
      const ja = YA[y];
      const jb = YB[y];
      const wa = YW[y];
      const wb = 4 - wa;
      const yy = y >= 64 ? y - 64 : 63 - y;
      for (let i = 0; i < 32; i++) {
        const rm = RB[i + 1] * 3;
        RCP[2 * i] = RB[i] + rm;
        RCP[2 * i + 1] = rm + RB[i + 2];
      }
      const crow = j * 32;
      const tr = yy * 64;
      for (let i = 0; i < 32; i++) {
        const cm = CM[crow + i];
        if (!cm) continue;
        const cs = SM[crow + i];
        for (let h = 0; h < 2; h++) {
          const x = 2 * i + h;
          const ia = h ? i : i > 0 ? i - 1 : 0;
          const ib = h ? (i < 31 ? i + 1 : 31) : i;
          const xa = h ? 3 : 1;
          const xb = 4 - xa;
          const caa = ja * 32 + ia;
          const cab = ja * 32 + ib;
          const cba = jb * 32 + ia;
          const cbb = jb * 32 + ib;
          const waa = wa * xa;
          const wab = wa * xb;
          const wba = wb * xa;
          const wbb = wb * xb;
          const P = RCP[x];
          let c0 = (P & 1023) >> 2;
          let c1 = (P >> 12) & 255;
          let c2 = (P >> 22) & 255;
          for (let q = cm; q; q &= q - 1) {
          const k = 31 - Math.clz32(q & -q);
          if (cs & SAME[k]) continue;
          const pos = st.fs[k] > 0;
          // the teeth: their height on the cortex, faded where they would be finer than the LEDs
          const xm = tr + (pos ? x : 63 - x);
          const M4 = TM[xm];
          const a = TT[xm];
          const o = k * 2048;
          const e = ((DK[o + caa] * waa + DK[o + cab] * wab + DK[o + cba] * wba + DK[o + cbb] * wbb) >> 4) - RW[k];
          let el = (e * M4) >> 10;
          const lim = pe + a;
          if (el >= lim || el <= -lim) continue;
          // where along the front, stepped across the seam behind the wave's start
          const a0 = AK[o + caa];
          let a1 = AK[o + cab];
          let a2 = AK[o + cba];
          let a3 = AK[o + cbb];
          if (a1 - a0 > 16384) a1 -= 32768;
          else if (a0 - a1 > 16384) a1 += 32768;
          if (a2 - a0 > 16384) a2 -= 32768;
          else if (a0 - a2 > 16384) a2 += 32768;
          if (a3 - a0 > 16384) a3 -= 32768;
          else if (a0 - a3 > 16384) a3 += 32768;
          const p8 = (((a0 * waa + a1 * wab + a2 * wba + a3 * wbb) >> 4) * RD[k]) >> 11;
          const tri = (p8 & 255) - 128;
          const tz = tri < 0 ? -tri : tri;
          el -= (a * (2 * tz - 128)) >> 7;
          if (el <= -pe || el >= pe) continue;
          const pi = (el + 128) * 3;
          // where the teeth are finer than the LEDs the colour stops running
          // along them, and the small ring flickers as a whole instead
          const lm = (lam * M4) >> 10;
          const fine = lm <= 40 ? 0 : lm >= 72 ? 256 : (lm - 40) * 8;
          const sh = 150 + ((SIN[(((p8 * fine) >> 6) + st.sh) & 1023] * 106) >> 14);
          const v = (((fade[k] * sh * CF[pos ? x : 63 - x]) >> 16) * wt) >> 8;
          const pc = (PRO[pi] * v) >> 8;
          const po = (PRO[pi + 1] * v) >> 8;
          const pn = (PRO[pi + 2] * v) >> 8;
          // gold and red outside, cyan and violet inside, shifting along each tooth
          const s2 = 128 + (((tz * 2 - 128) * fine) >> 8);
          c0 += pc + ((po * 255 + pn * (60 + ((s2 * 80) >> 8))) >> 8);
          c1 += ((pc * 236) >> 8) + ((po * (170 - ((s2 * 100) >> 8)) + pn * (200 - ((s2 * 110) >> 8))) >> 8);
          c2 += ((pc * 205) >> 8) + ((po * (40 + ((s2 * 30) >> 8)) + pn * 255) >> 8);
        }
          if (c0 > 255) c0 = 255;
          if (c1 > 255) c1 = 255;
          if (c2 > 255) c2 = 255;
          RCP[x] = (c0 << 2) | (c1 << 12) | (c2 << 22);
        }
      }
      for (let x = 0; x < W; x++) {
        const P = RCP[x];
        display.setPixel(x, y, (P & 1023) >> 2, (P >> 12) & 255, (P >> 22) & 255);
      }
    }
  }
}
