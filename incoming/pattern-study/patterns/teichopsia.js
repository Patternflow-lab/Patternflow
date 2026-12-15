// ===== Patternflow pattern =====
// Title:   Teichopsia
// Family:  teichopsia
// Idea:    A slow wave of spent nerve cells crosses the visual cortex at one steady pace, and because the cortex gives the middle of sight far more room than its edge, the wave shows up as a zigzag arc of shimmering colour that is born small beside the centre and swells and speeds outward, wiping the soft lights it passes into a grey blind patch that fills back in behind it; where two waves meet, both stop.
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
// Knob 2: Fronts. How many waves can run at once: one at 0, three at the opening, six at 4, where arcs in the same half of the field cut each other off and both stop where they meet.
// Knob 3: Scotoma. What the blind patch behind each arc shows and for how long. At -1 the brain fills it in, so the small lights go but the colour wash stays and it heals quickly; at the opening a grey boiling fog; at 1 a black hole that trails far behind the arc and heals slowly.
// Knob 4: Teeth. The zigzag of the arc. At -1 a smooth thin silver line; at the opening the fortification teeth, small near the centre and large at the edge, gold outside and blue inside; at 1 tall needle teeth with fainter echo lines on both sides.

const W = 64;
const H = 128;
const NFM = 6; // most waves at once
const NFT = [1, 2, 3, 4, 6]; // waves at Fronts 0 to 4
const NB = 9; // colour washes
const NL = 30; // small lights
const UMIN = 1159; // ln(3.1) in Q10, the cortex at the centre of sight
const UMAX = 3670; // ln(36), near the side edges of the panel
const INV = -32768;
const NEVER = 30000; // the radius a wave that does not die on the way dies at, Q10
// atan of 2^-i in 1/65536 of a turn, for the vectoring CORDIC
const CAT = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0];
// log2(1 + i / 64) in Q16
const L2T = [0, 1466, 2909, 4331, 5732, 7112, 8473, 9814, 11136, 12440, 13727, 14996, 16248, 17484, 18704, 19909, 21098, 22272, 23433, 24579, 25711, 26830, 27936, 29029, 30109, 31178, 32234, 33279, 34312, 35334, 36346, 37346, 38336, 39316, 40286, 41246, 42196, 43137, 44068, 44990, 45904, 46809, 47705, 48593, 49472, 50344, 51207, 52063, 52911, 53751, 54584, 55410, 56229, 57040, 57845, 58643, 59434, 60219, 60997, 61769, 62534, 63294, 64047, 64794, 65536];
// washes and lights, red, green, blue of 256
const WASH = [120, 40, 170, 20, 120, 130, 190, 90, 20, 40, 60, 180, 160, 30, 80, 30, 130, 60, 90, 80, 150, 50, 150, 170, 170, 60, 130];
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

// The cortex under each LED of the lower half, for the right half of the
// field (the left half reads the mirrored column, the upper half negates v):
// u = ln|z + a| and v = arg(z + a) in Q10, with a = 2.5 LED, the LEDs per
// cortex unit M = |z + a| in Q4 and its inverse in Q14.
const TU = new Int16Array(64 * 64);
const TV = new Int16Array(64 * 64);
const TM = new Uint16Array(64 * 64);
const TI = new Uint16Array(64 * 64);
for (let yy = 0; yy < 64; yy++) {
  for (let x = 0; x < 64; x++) {
    const i = yy * 64 + x;
    const P = 2 * x - 63 + 5;
    const Q = 2 * yy + 1;
    if (P <= 0) {
      TU[i] = INV;
      continue;
    }
    const N = P * P + Q * Q;
    const ln = (log2q(N) * 45426) >> 16;
    TU[i] = (ln >> 1) - 710;
    TV[i] = (atan16(P << 8, Q << 8) * 6434) >> 16;
    const m4 = isqrt(N << 6);
    TM[i] = m4;
    TI[i] = (262144 / m4) | 0;
  }
}
// The same for the middle of each cell of the half grid, lower half, right
// half: cell (i, jj) sits at LED (2i + 1, 2jj + 1) from the corner.
const CU = new Int16Array(32 * 32);
const CV = new Int16Array(32 * 32);
const CI = new Uint16Array(32 * 32);
const CMT = new Uint16Array(32 * 32);
for (let jj = 0; jj < 32; jj++) {
  for (let i = 0; i < 32; i++) {
    const c = jj * 32 + i;
    const P = 4 * i - 57;
    const Q = 4 * jj + 2;
    if (P <= 0) {
      CU[c] = INV;
      continue;
    }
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
    sp: 0,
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
    b1: 0,
    b2: 0,
    // per frame
    VA: new Int32Array(32 * 64 * 3),
    VL: new Int32Array(32 * 64 * 3),
    BG: new Int32Array(32 * 64),
    CM: new Uint8Array(32 * 64),
    SM: new Uint8Array(32 * 64),
    PRO: new Int32Array(256 * 3),
    T10: 0,
    H10: 0,
    lam: 0,
    amp: 0,
  };
}

// the farthest the wave from (u0, v0) has to run to clear its half of the panel, Q10
function reach(u0, v0) {
  let m = 0;
  for (let k = 0; k < 64; k++) {
    for (let e = 0; e < 3; e++) {
      const i = e === 0 ? 63 * 64 + k : e === 1 ? k * 64 + 63 : k * 64 + 30;
      if (TU[i] === INV) continue;
      const du = TU[i] - u0;
      for (let sg = -1; sg <= 1; sg += 2) {
        const dv = sg * TV[i] - v0;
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
    st.bvx[b] = (hash(b, 3, st.seed) % 260) - 130;
    st.bvy[b] = (hash(b, 4, st.seed) % 360) - 180;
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
const OPEN = [46, 14, 70, 28, 58, 6];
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
  st.T10 = 90 + ((g3 * 260) >> 12);
  st.H10 = 200 + ((g3 * 420) >> 12);
  // the teeth: wavelength on the cortex and height against it
  const g4 = st.k4s + 4096;
  st.lam = 300 - ((g4 * 75) >> 12);
  st.amp = g4 < 4096 ? (g4 * 115) >> 12 : 115 + (((g4 - 4096) * 110) >> 12);

  // the waves
  for (let k = 0; k < NFM; k++) {
    if (st.act[k]) {
      st.fR[k] += st.fc[k] * ms;
      const R10 = st.fR[k] >> 14;
      if (R10 > st.fend[k] + st.T10 + st.H10 || R10 > st.fab[k] + st.T10 + st.H10 + 200) {
        st.act[k] = 0;
        st.fw[k] = 3000 + (rnd() % 11000) + (k >= 3 ? 6000 : 0);
      }
    } else if (k < st.nf) {
      st.fw[k] -= ms;
      if (st.fw[k] <= 0) newWave(st, k);
    }
  }

  // the colour washes and the small lights drift
  for (let b = 0; b < NB; b++) {
    st.bx[b] += st.bvx[b] * ms;
    st.by[b] += st.bvy[b] * ms;
    if ((st.bx[b] < -(4 << 20) && st.bvx[b] < 0) || (st.bx[b] > 36 << 20 && st.bvx[b] > 0)) st.bvx[b] = -st.bvx[b];
    if ((st.by[b] < -(4 << 20) && st.bvy[b] < 0) || (st.by[b] > 68 << 20 && st.bvy[b] > 0)) st.bvy[b] = -st.bvy[b];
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
}

// the view: washes and lights on a half-size grid
function view(st) {
  const VA = st.VA;
  const VL = st.VL;
  VA.fill(0);
  VL.fill(0);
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
    for (let j = j0; j <= j1; j++) {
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
    for (let j = j0; j <= j1; j++) {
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
}

// the arc across its width, LED/16 from -8 to 8, with the fringes and the
// echo lines the Teeth knob brings
function bump(e, c, w) {
  const d = e - c;
  if (d >= w || d <= -w) return 0;
  const v = ((w * w - d * d) * 255) / (w * w) | 0;
  return (v * v) >> 8;
}
function profile(st) {
  const PRO = st.PRO;
  const g4 = st.k4s + 4096;
  const cw = 10 + ((g4 * 6) >> 12);
  const fw = (g4 * 22) >> 12;
  const ec = g4 > 5120 ? ((g4 - 5120) * 200) >> 12 : 0;
  for (let i = 0; i < 256; i++) {
    const e = i - 128;
    const core = bump(e, 0, cw);
    const out = bump(e, 20, 8 + fw) + ((bump(e, 56, 12) * ec) >> 8);
    const inn = bump(e, -20, 8 + fw) + ((bump(e, -56, 12) * ec) >> 8);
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
  return pe + 1;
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
  view(st);
  const pe = profile(st);
  const VA = st.VA;
  const VL = st.VL;
  const BG = st.BG;
  const CM = st.CM;
  const SM = st.SM;
  const PRO = st.PRO;
  const g3 = st.k3s;
  const T10 = st.T10;
  const H10 = st.H10;
  const lam = st.lam;
  const amp = st.amp;
  const D = (41722 * lam) >> 10;
  const A0 = (amp * lam) >> 8;

  // per wave, this frame
  const fk = [];
  const RR = new Int32Array(NFM);
  const R2 = new Int32Array(NFM);
  const Rr2 = new Int32Array(NFM);
  const Rt2 = new Int32Array(NFM);
  const Rh2 = new Int32Array(NFM);
  const Rf2 = new Int32Array(NFM);
  const iR = new Int32Array(NFM);
  const iH = new Int32Array(NFM);
  const Ab2 = new Int32Array(NFM);
  const Ae2 = new Int32Array(NFM);
  const iA = new Int32Array(NFM);
  const fade = new Int32Array(NFM);
  const RD = new Int32Array(NFM);
  const IR2 = new Int32Array(NFM);
  const SAME = new Int32Array(NFM);
  for (let k = 0; k < NFM; k++) {
    if (!st.act[k]) continue;
    const R = st.fR[k] >> 14;
    fk.push(k);
    RR[k] = R;
    R2[k] = R * R;
    const rr = R - 40 > 0 ? R - 40 : 0;
    const rt = R - T10 > 0 ? R - T10 : 0;
    const rh = R - T10 - H10 > 0 ? R - T10 - H10 : 0;
    const rf = R - T10 - H10 - 300 > 0 ? R - T10 - H10 - 300 : 0;
    Rr2[k] = rr * rr;
    Rt2[k] = rt * rt;
    Rh2[k] = rh * rh;
    Rf2[k] = rf * rf;
    iR[k] = R2[k] > Rr2[k] ? ((1 << 24) / (R2[k] - Rr2[k])) | 0 : 0;
    iH[k] = Rt2[k] > Rh2[k] ? ((1 << 24) / (Rt2[k] - Rh2[k])) | 0 : 0;
    const ab = st.fab[k];
    const ae = ab + 200;
    Ab2[k] = ab * ab;
    Ae2[k] = ae * ae;
    iA[k] = ((1 << 24) / (Ae2[k] - Ab2[k])) | 0;
    let f = R < 120 ? (R * 256) / 120 | 0 : 256;
    if (R > ab) f = R > ae ? 0 : (f * (ae - R)) / 200 | 0;
    fade[k] = f;
    RD[k] = ((R << 12) / D) | 0;
    IR2[k] = ((1 << 20) / (2 * R + 1)) | 0;
  }
  const nk = fk.length;
  for (let n = 0; n < nk; n++) {
    const k = fk[n];
    for (let m = 0; m < nk; m++) {
      const j = fk[m];
      if (j !== k && st.fs[j] === st.fs[k]) SAME[k] |= 1 << j;
    }
  }

  // The half grid: the background with the blind patch laid over it, packed
  // ten bits a colour; which fronts pass near each cell; and which waves have
  // spent the tissue there, so another wave's arc stops where it meets them.
  const b1 = st.b1 >>> 22;
  const b2 = st.b2 >>> 22;
  for (let j = 0; j < 64; j++) {
    const jj = j >= 32 ? j - 32 : 31 - j;
    const sv = j >= 32 ? 1 : -1;
    const by = 24 + ((SIN[((j * 56) + b2) & 1023] * 8) >> 14);
    for (let i = 0; i < 32; i++) {
      const c = j * 32 + i;
      const o = c * 3;
      const a0 = VA[o] >> 8;
      const a1 = VA[o + 1] >> 8;
      const a2 = VA[o + 2] >> 8;
      let c0 = a0 + (VL[o] >> 8);
      let c1 = a1 + (VL[o + 1] >> 8);
      let c2 = a2 + (VL[o + 2] >> 8);
      let blind = 0;
      let cm = 0;
      let sm = 0;
      if (nk) {
        const cP = jj * 32 + i;
        const cN = jj * 32 + 31 - i;
        const uP = CU[cP];
        const uN = CU[cN];
        // how far from a front, on the cortex, a cell can still be lit by its teeth
        const rP = ((pe + teeth(lam, A0, CMT[cP]) + 24) * CI[cP] * 5) >> 10;
        const rN = ((pe + teeth(lam, A0, CMT[cN]) + 24) * CI[cN] * 5) >> 10;
        for (let n = 0; n < nk; n++) {
          const k = fk[n];
          const pos = st.fs[k] > 0;
          const u = pos ? uP : uN;
          if (u === INV) continue;
          const du = u - st.fu[k];
          const dv = sv * CV[pos ? cP : cN] - st.fv[k];
          const d2 = du * du + dv * dv;
          if (d2 < R2[k]) {
            if (d2 >= Rh2[k]) {
              let b;
              if (d2 >= Rr2[k]) b = ((R2[k] - d2) * iR[k]) >> 16;
              else if (d2 >= Rt2[k]) b = 256;
              else b = ((d2 - Rh2[k]) * iH[k]) >> 16;
              if (d2 > Ab2[k]) {
                b = d2 >= Ae2[k] ? 0 : (b * (((Ae2[k] - d2) * iA[k]) >> 16)) >> 8;
              }
              b = (b * CFC[pos ? i : 31 - i]) >> 8;
              if (b > blind) blind = b;
            }
            if (d2 > Rf2[k] && d2 < Ae2[k]) sm |= 1 << k;
          }
          if (fade[k]) {
            const rc = pos ? rP : rN;
            const hi = RR[k] + rc;
            const lo = RR[k] - rc;
            if (d2 < hi * hi && (lo <= 0 || d2 > lo * lo)) cm |= 1 << k;
          }
        }
      }
      if (blind > 0) {
        // what the blind patch shows
        const lum = (a0 * 77 + a1 * 150 + a2 * 29) >> 8;
        const fg = ((lum * 100) >> 8) + by + ((SIN[((i * 80) + b1) & 1023] * 8) >> 14);
        let f0;
        let f1;
        let f2;
        if (g3 < 0) {
          const m = -g3;
          f0 = (a0 * m + fg * (4096 - m)) >> 12;
          f1 = (a1 * m + fg * (4096 - m)) >> 12;
          f2 = (a2 * m + (fg + 3) * (4096 - m)) >> 12;
        } else {
          f0 = (fg * (4096 - g3) + 2 * g3) >> 12;
          f1 = (fg * (4096 - g3) + 2 * g3) >> 12;
          f2 = ((fg + 3) * (4096 - g3) + 3 * g3) >> 12;
        }
        c0 = (c0 * (256 - blind) + f0 * blind) >> 8;
        c1 = (c1 * (256 - blind) + f1 * blind) >> 8;
        c2 = (c2 * (256 - blind) + f2 * blind) >> 8;
      }
      if (c0 > 255) c0 = 255;
      if (c1 > 255) c1 = 255;
      if (c2 > 255) c2 = 255;
      BG[c] = c0 | (c1 << 10) | (c2 << 20);
      CM[c] = cm;
      SM[c] = sm;
    }
  }

  // every LED: the half grid a quarter step at a time, and the arcs where a front passes
  const RB = new Int32Array(32);
  for (let y = 0; y < H; y++) {
    const yy = y >= 64 ? y - 64 : 63 - y;
    const sv = y >= 64 ? 1 : -1;
    let ja;
    let jb;
    let wa;
    let wb;
    if (y & 1) {
      ja = y >> 1;
      jb = ja + 1;
      wa = 3;
      wb = 1;
    } else {
      jb = y >> 1;
      ja = jb - 1;
      wa = 1;
      wb = 3;
    }
    if (ja < 0) ja = 0;
    if (jb > 63) jb = 63;
    for (let i = 0; i < 32; i++) RB[i] = ((BG[ja * 32 + i] * wa + BG[jb * 32 + i] * wb) >> 2) & 0x0ff3fcff;
    const crow = (y >> 1) * 32;
    for (let x = 0; x < W; x++) {
      let ia;
      let ib;
      let xa;
      let xb;
      if (x & 1) {
        ia = x >> 1;
        ib = ia + 1;
        xa = 3;
        xb = 1;
      } else {
        ib = x >> 1;
        ia = ib - 1;
        xa = 1;
        xb = 3;
      }
      if (ia < 0) ia = 0;
      if (ib > 31) ib = 31;
      const P = RB[ia] * xa + RB[ib] * xb;
      let c0 = (P & 1023) >> 2;
      let c1 = (P >> 12) & 255;
      let c2 = (P >> 22) & 255;
      const cm = CM[crow + (x >> 1)];
      if (cm) {
        const cs = SM[crow + (x >> 1)];
        const iP = yy * 64 + x;
        const iN = yy * 64 + 63 - x;
        for (let n = 0; n < nk; n++) {
          const k = fk[n];
          if (!((cm >> k) & 1) || (cs & SAME[k])) continue;
          const pos = st.fs[k] > 0;
          const ti = pos ? iP : iN;
          const u = TU[ti];
          if (u === INV) continue;
          const du = u - st.fu[k];
          const dv = sv * TV[ti] - st.fv[k];
          const d2 = du * du + dv * dv;
          const R = RR[k];
          // the teeth: their height on the cortex, faded where they would be finer than the LEDs
          const M4 = TM[ti];
          const a = teeth(lam, A0, M4);
          const rc = ((pe + a) * TI[ti]) >> 8;
          const lo = R - rc;
          const hi = R + rc;
          if (d2 >= hi * hi || (lo > 0 && d2 <= lo * lo)) continue;
          // the distance past the front, by two divisions near it and a square root far off
          let e;
          if (d2 > 4 * R2[k]) {
            e = isqrt(d2) - R;
          } else {
            const X = d2 - R2[k];
            const e1 = ((X >> 4) * IR2[k]) >> 16;
            e = (X / (2 * R + 1 + e1)) | 0;
          }
          let el = (e * M4) >> 10;
          const ph = st.fsm[k] ? fatan(-du, -dv) : fatan(du, dv);
          const p8 = (ph * RD[k]) >> 12;
          const tri = (p8 & 255) - 128;
          const tz = tri < 0 ? -tri : tri;
          el -= (a * (2 * tz - 128)) >> 7;
          if (el <= -128 || el >= 128) continue;
          const pi = (el + 128) * 3;
          const sh = 150 + ((SIN[(p8 * 4 + st.sh) & 1023] * 106) >> 14);
          const v = (fade[k] * sh * CF[pos ? x : 63 - x]) >> 16;
          const pc = (PRO[pi] * v) >> 8;
          const po = (PRO[pi + 1] * v) >> 8;
          const pn = (PRO[pi + 2] * v) >> 8;
          // gold and red outside, cyan and violet inside, shifting along each tooth
          const s2 = tz * 2;
          c0 += pc + ((po * 255 + pn * (60 + ((s2 * 80) >> 8))) >> 8);
          c1 += ((pc * 236) >> 8) + ((po * (170 - ((s2 * 100) >> 8)) + pn * (200 - ((s2 * 110) >> 8))) >> 8);
          c2 += ((pc * 205) >> 8) + ((po * (40 + ((s2 * 30) >> 8)) + pn * 255) >> 8);
        }
        if (c0 > 255) c0 = 255;
        if (c1 > 255) c1 = 255;
        if (c2 > 255) c2 = 255;
      }
      display.setPixel(x, y, c0, c1, c2);
    }
  }
}
