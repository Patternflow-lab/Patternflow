// ===== Patternflow pattern =====
// Title:   Full Well
// Family:  bloomwell
// Idea:    Every LED is a well that gathers the light falling on it and holds only so much, so a bright lamp fills its wells and the rest runs up and down the column into the next ones, growing into a bar whose tips take the colour that filled first, while the whole sheet of charge is passed down row by row and out of the bottom, and a stray hit now and then lands as a white streak that blooms in its turn.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 436; blooming and the charge transfer of a charge-coupled device (Willard Boyle and George Smith, 1969), read out in time delay and integration
// Round:   436
// ===============================
// @matrix 64x128
// @knobs Well=-1..1, Drift=-2..4, Spill=-1..1, Rays=0..1
//
// Knob 1: Well. How deep each well is against the lamps: at -1 shallow, so nearly every lamp overflows into a tall bar and the bright ones run the height of the panel; at 0 the brightest third bloom; at 1 deep, so the lamps stand as round points and only the brightest grow a stub.
// Knob 2: Drift. How fast the charge is passed down against the lamps drifting down the panel: at 2 the two move together and each lamp keeps filling its own packet; at 0 the charge stands still and each lamp draws a tail up behind it; at 4 the charge outruns the lamps and the tails stream below them; at -2 the charge climbs and the tails are long.
// Knob 3: Spill. Where an overfull well sends its excess: at -1 only up and down its column, the bars a CCD makes; at 0 mostly along the column with a little to each side, so the bars thicken; at 1 only along the row, so the bars lie across the panel.
// Knob 4: Rays. How often a stray hit lands, none at 0, one every few seconds at 0.06, several a second at 1, each a short white streak that overflows and blooms.

const W = 64;
const H = 128;
const N = W * H;
const CAP = 4096; // a full well, the same in each colour
const TICK = 33333; // microseconds a step
const WARM = 450; // steps run before the first frame: 15 s
const NL = 40; // lamps
const SKY = 51; // the lamps drift down 51/256 of a row a step, 6 rows a second
const LEAK = 900; // each step a well loses 900/65536 of its charge, about two seconds' memory
const CTE = 6; // each shift leaves 6/256 of a packet behind

// a lamp's light over 6 by 6 wells at 4 by 4 places within its well, out of 256: small and large
// prettier-ignore
const PSF_S = [1, 6, 7, 2, 0, 0, 6, 35, 42, 11, 1, 0, 7, 42, 51, 13, 1, 0, 2, 11, 13, 3, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 8, 3, 0, 0, 3, 26, 46, 18, 1, 0, 4, 31, 59, 21, 2, 0, 1, 8, 14, 5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 8, 4, 1, 0, 1, 17, 46, 26, 3, 0, 2, 21, 60, 31, 4, 0, 0, 5, 14, 8, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 7, 6, 1, 0, 1, 11, 42, 35, 6, 0, 1, 13, 51, 42, 7, 0, 0, 3, 13, 11, 2, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 4, 1, 0, 0, 4, 26, 31, 8, 0, 0, 8, 46, 59, 14, 1, 0, 3, 18, 21, 5, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 2, 0, 0, 2, 19, 35, 13, 1, 0, 4, 35, 62, 23, 2, 0, 2, 13, 23, 9, 1, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 2, 0, 0, 1, 13, 35, 19, 2, 0, 2, 23, 62, 35, 4, 0, 1, 9, 23, 13, 2, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 3, 1, 0, 0, 8, 31, 26, 4, 0, 1, 14, 60, 46, 8, 0, 0, 5, 21, 17, 3, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 3, 17, 21, 5, 0, 0, 8, 46, 60, 14, 1, 0, 4, 26, 31, 8, 0, 0, 1, 3, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 2, 13, 23, 9, 1, 0, 4, 35, 62, 23, 2, 0, 2, 19, 35, 13, 1, 0, 0, 2, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 1, 9, 23, 13, 2, 0, 2, 23, 62, 35, 4, 0, 1, 13, 35, 19, 2, 0, 0, 2, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 5, 21, 17, 3, 0, 1, 14, 60, 46, 8, 0, 0, 8, 31, 26, 4, 0, 0, 1, 4, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 2, 11, 13, 3, 0, 0, 7, 42, 51, 13, 1, 0, 6, 35, 42, 11, 1, 0, 1, 6, 7, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 8, 14, 5, 0, 0, 4, 31, 60, 21, 2, 0, 3, 26, 46, 17, 1, 0, 1, 4, 8, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 5, 14, 8, 1, 0, 2, 21, 60, 31, 4, 0, 1, 17, 46, 26, 3, 0, 0, 3, 8, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 3, 13, 11, 2, 0, 1, 13, 51, 42, 7, 0, 1, 11, 42, 35, 6, 0, 0, 2, 7, 6, 1, 0, 0, 0, 0, 0, 0, 0];
// prettier-ignore
const PSF_L = [6, 11, 12, 7, 2, 0, 11, 21, 23, 14, 4, 1, 12, 23, 21, 15, 5, 1, 7, 14, 15, 9, 3, 1, 2, 4, 5, 3, 1, 0, 0, 1, 1, 1, 0, 0, 4, 10, 12, 8, 3, 1, 8, 19, 23, 16, 6, 1, 9, 20, 26, 17, 7, 1, 5, 12, 15, 10, 4, 1, 2, 4, 5, 3, 1, 0, 0, 1, 1, 1, 0, 0, 3, 8, 12, 9, 4, 1, 6, 16, 23, 18, 8, 2, 7, 17, 26, 20, 9, 2, 4, 10, 15, 12, 5, 1, 1, 3, 5, 4, 2, 0, 0, 1, 1, 1, 0, 0, 2, 7, 11, 11, 5, 2, 4, 13, 22, 20, 11, 3, 5, 14, 24, 22, 11, 3, 3, 8, 14, 13, 7, 2, 1, 3, 5, 4, 2, 1, 0, 1, 1, 1, 0, 0, 4, 8, 9, 5, 2, 0, 10, 19, 20, 12, 4, 1, 12, 23, 26, 15, 5, 1, 8, 16, 17, 10, 3, 1, 3, 6, 7, 4, 1, 0, 1, 1, 1, 1, 0, 0, 3, 7, 9, 6, 2, 1, 7, 16, 20, 14, 5, 1, 9, 20, 29, 18, 7, 1, 6, 14, 18, 12, 5, 1, 2, 5, 7, 5, 2, 0, 1, 1, 1, 1, 0, 0, 2, 6, 9, 7, 3, 1, 5, 14, 20, 16, 7, 2, 7, 17, 27, 20, 9, 2, 5, 12, 17, 14, 6, 2, 2, 5, 7, 5, 2, 1, 0, 1, 1, 1, 1, 0, 2, 5, 9, 8, 4, 1, 4, 12, 19, 18, 9, 3, 5, 14, 24, 23, 12, 3, 3, 10, 17, 16, 8, 2, 1, 4, 6, 6, 3, 1, 0, 1, 1, 1, 1, 0, 3, 6, 7, 4, 1, 0, 8, 16, 17, 10, 3, 1, 12, 23, 26, 15, 5, 1, 9, 18, 20, 12, 4, 1, 4, 8, 9, 5, 2, 0, 1, 2, 2, 1, 0, 0, 2, 5, 7, 5, 2, 0, 6, 14, 17, 12, 5, 1, 9, 20, 27, 17, 7, 1, 7, 16, 20, 14, 5, 1, 3, 7, 9, 6, 2, 1, 1, 2, 2, 2, 1, 0, 2, 5, 7, 5, 2, 1, 5, 12, 17, 14, 6, 2, 7, 17, 23, 20, 9, 2, 5, 14, 20, 16, 7, 2, 2, 6, 9, 7, 3, 1, 1, 2, 2, 2, 1, 0, 1, 4, 6, 6, 3, 1, 3, 10, 17, 15, 8, 2, 5, 14, 26, 22, 11, 3, 4, 11, 19, 18, 9, 3, 2, 5, 9, 8, 4, 1, 0, 1, 2, 2, 1, 0, 2, 4, 5, 3, 1, 0, 7, 13, 14, 8, 3, 1, 11, 22, 24, 14, 5, 1, 11, 20, 22, 13, 4, 1, 5, 11, 11, 7, 2, 0, 2, 3, 3, 2, 1, 0, 2, 4, 5, 3, 1, 0, 5, 12, 14, 10, 4, 1, 9, 19, 24, 17, 6, 1, 8, 18, 23, 16, 6, 1, 4, 9, 12, 8, 3, 1, 1, 3, 3, 2, 1, 0, 1, 3, 5, 4, 2, 0, 4, 10, 14, 11, 5, 1, 6, 17, 26, 19, 9, 2, 6, 15, 22, 18, 8, 2, 3, 8, 11, 9, 4, 1, 1, 2, 3, 3, 1, 0, 1, 3, 5, 4, 2, 1, 3, 8, 14, 13, 7, 2, 5, 14, 22, 21, 11, 3, 4, 13, 21, 20, 10, 3, 2, 7, 11, 10, 5, 1, 1, 2, 3, 3, 1, 0];

// lamp colours, red, green and blue out of 255: sodium, mercury, neon, ice, warm white, violet, green, amber
// prettier-ignore
const PAL = [255, 150, 40, 110, 255, 190, 255, 50, 90, 130, 180, 255, 255, 236, 210, 190, 100, 255, 90, 255, 110, 255, 196, 70];
const NPAL = 8;
// how bright a lamp is: a few bright ones and many faint
const LEVELS = [3, 4, 5, 6, 8, 10, 12, 15, 19, 24, 30, 40, 52, 70, 100, 150];
// light a lamp gives at nine places on Well, Q10: four times as much at -1 and a quarter at 1
const GAIN = [2400, 1700, 1200, 850, 600, 424, 300, 212, 150];
// the share of an overfull well's excess that goes along its column, out of 256, at nine places on Spill
const VERT = [256, 255, 253, 250, 245, 200, 128, 60, 0];
// the chance of a stray hit a step, out of 65536, at nine places on Rays
const RAYP = [0, 600, 1300, 2200, 3400, 5200, 8000, 12000, 17500];
// how much a lamp's brightness breathes, Q14 of its sine: steady, a quarter, a half
const BREATH = [0, 64, 128];
// a lamp's speed down the panel against the sky's, out of 256: most near it, a few well off it
const SPEED = [150, 200, 236, 250, 256, 262, 285, 340];
const RAYQ = 2 * CAP; // a stray hit leaves this much in each half LED of its track

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / ONE) + 512) / 1024);
  }
  for (let j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
  for (let j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
}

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

// a well's charge to the LED: 1024 steps of a full well to 0..255, a third straight and two thirds by the square root
const TONE = new Uint8Array(1025);
for (let i = 0; i <= 1024; i++) TONE[i] = Math.floor(((i * 255) / 1024 + ((isqrt(i * 1024) * 255) >> 10) * 2) / 3);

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

function newState() {
  return {
    R: new Uint16Array(N),
    G: new Uint16Array(N),
    B: new Uint16Array(N),
    lx: new Int32Array(NL),
    ly: new Int32Array(NL),
    lvx: new Int32Array(NL),
    lvy: new Int32Array(NL),
    lc: new Int32Array(NL),
    lv: new Int32Array(NL),
    lsz: new Int32Array(NL),
    lph: new Int32Array(NL),
    lpf: new Int32Array(NL),
    lbr: new Int32Array(NL),
    seed: 1,
    acc: 0,
    tacc: 0,
    init: false,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
  };
}

function spawn(st, i, top) {
  st.lx[i] = rndInt(st, W * 256);
  st.ly[i] = top ? -(4 * 256) - rndInt(st, 24 * 256) : rndInt(st, H * 256);
  st.lvy[i] = (SKY * SPEED[rndInt(st, 8)]) >> 8;
  st.lvx[i] = rndInt(st, 9) - 4;
  st.lc[i] = rndInt(st, NPAL);
  st.lv[i] = LEVELS[rndInt(st, 16)];
  st.lsz[i] = rndInt(st, 4) === 0 ? 1 : 0;
  st.lph[i] = rndInt(st, 1024);
  st.lpf[i] = 1 + rndInt(st, 4);
  st.lbr[i] = BREATH[rndInt(st, 3)];
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NL; i++) spawn(st, i, false);
  st.R.fill(0);
  st.G.fill(0);
  st.B.fill(0);
  st.acc = 0;
}

function addc(Q, M, p, v) {
  let q = Q[p] + v;
  if (q > CAP) {
    if (q > 65535) q = 65535;
    M[p >> 5] |= 1 << (p & 31);
  }
  Q[p] = q;
}

// a lamp's light into the wells under it; the sheet sits acc/256 of a row below its wells
function deposit(st, i, amt) {
  const xq = st.lx[i];
  const yq = st.ly[i] - st.acc;
  const ix = xq >> 8;
  const iy = yq >> 8;
  const ph = ((((yq & 255) >> 6) << 2) + ((xq & 255) >> 6)) * 36;
  const tab = st.lsz[i] ? PSF_L : PSF_S;
  const c = st.lc[i] * 3;
  const ar = (amt * PAL[c]) >> 8;
  const ag = (amt * PAL[c + 1]) >> 8;
  const ab = (amt * PAL[c + 2]) >> 8;
  for (let j = 0; j < 6; j++) {
    const y = iy - 2 + j;
    if (y < 0 || y >= H) continue;
    for (let k = 0; k < 6; k++) {
      const w = tab[ph + j * 6 + k];
      if (w === 0) continue;
      let x = ix - 2 + k;
      if (x < 0) x += W;
      else if (x >= W) x -= W;
      const p = y * W + x;
      addc(st.R, MR, p, (ar * w) >> 8);
      addc(st.G, MG, p, (ag * w) >> 8);
      addc(st.B, MB, p, (ab * w) >> 8);
    }
  }
}

function ray(st) {
  let x = rndInt(st, W * 256);
  let y = rndInt(st, H * 256);
  const a = rndInt(st, 1024);
  const len = 6 + rndInt(st, 16);
  const dx = SIN[(a + 256) & 1023] >> 7;
  const dy = SIN[a] >> 7;
  for (let k = 0; k < len; k++) {
    const ix = x >> 8;
    const iy = y >> 8;
    if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
      const p = iy * W + ix;
      addc(st.R, MR, p, (RAYQ * 218) >> 8);
      addc(st.G, MG, p, (RAYQ * 235) >> 8);
      addc(st.B, MB, p, RAYQ);
    }
    x += dx;
    y += dy;
  }
}

// a step's leak, then each overfull well keeps CAP and its excess splits once: sv/256 along its column, half
// up and half down, the rest along its row, half each way; each part runs on until a well has room. Only
// light coming in can overfill a well, so the deposits mark the wells they fill past CAP, and the runs walk
// from one marked well to the next instead of over the whole sheet.
const MW = N >> 5;
const MR = new Int32Array(MW);
const MG = new Int32Array(MW);
const MB = new Int32Array(MW);
const EMAX = 4096;
const EP = new Uint16Array(EMAX);
const EV = new Uint16Array(EMAX);
const EH = new Uint16Array(EMAX);
const DC = new Int32Array(W);
const CY = new Int32Array(W);
function fill(Q, pp, c) {
  const q = Q[pp];
  if (q >= CAP) return c;
  const room = CAP - q;
  const t = c < room ? c : room;
  Q[pp] = q + t;
  return c - t;
}
function settle(Q, M, sv) {
  for (let p = 0; p < N; p++) {
    const q = Q[p];
    // rounded up, so the last of a tail runs out to black
    Q[p] = q - ((q * LEAK + 65535) >> 16);
  }
  let n = 0;
  for (let w = 0; w < MW; w++) {
    let m = M[w];
    if (m === 0) continue;
    M[w] = 0;
    for (let p = w << 5; m !== 0; p++, m >>>= 1) {
      if ((m & 1) === 0) continue;
      const q = Q[p];
      if (q <= CAP) continue;
      Q[p] = CAP;
      if (n === EMAX) continue;
      const e = q - CAP;
      const ev = (e * sv) >> 8;
      EP[n] = p;
      EV[n] = ev;
      EH[n] = e - ev;
      n++;
    }
  }
  if (n === 0) return;
  // down: each column's carry falls from one overfull well to the next one below it
  DC.fill(0);
  CY.fill(-1);
  for (let i = 0; i < n; i++) {
    const p = EP[i];
    const x = p & (W - 1);
    const y = p >> 6;
    let c = DC[x];
    for (let r = CY[x] + 1; c > 0 && r < y; r++) c = fill(Q, r * W + x, c);
    const ev = EV[i];
    DC[x] = c + ev - (ev >> 1);
    CY[x] = y;
  }
  for (let x = 0; x < W; x++) {
    let c = DC[x];
    for (let r = CY[x] + 1; c > 0 && r < H; r++) c = fill(Q, r * W + x, c);
  }
  // up: the same, climbing
  DC.fill(0);
  CY.fill(H);
  for (let i = n - 1; i >= 0; i--) {
    const p = EP[i];
    const x = p & (W - 1);
    const y = p >> 6;
    let c = DC[x];
    for (let r = CY[x] - 1; c > 0 && r > y; r--) c = fill(Q, r * W + x, c);
    DC[x] = c + (EV[i] >> 1);
    CY[x] = y;
  }
  for (let x = 0; x < W; x++) {
    let c = DC[x];
    for (let r = CY[x] - 1; c > 0 && r >= 0; r--) c = fill(Q, r * W + x, c);
  }
  // sides: along each row, right from one overfull well to the next, then left the same way
  let i = 0;
  while (i < n) {
    const row = EP[i] & ~(W - 1);
    let j = i;
    while (j < n && (EP[j] & ~(W - 1)) === row) j++;
    let c = 0;
    let cx = -1;
    for (let k = i; k < j; k++) {
      const x = EP[k] & (W - 1);
      for (let xx = cx + 1; c > 0 && xx < x; xx++) c = fill(Q, row + xx, c);
      const eh = EH[k];
      c += eh - (eh >> 1);
      cx = x;
    }
    for (let xx = cx + 1; c > 0 && xx < W; xx++) c = fill(Q, row + xx, c);
    c = 0;
    cx = W;
    for (let k = j - 1; k >= i; k--) {
      const x = EP[k] & (W - 1);
      for (let xx = cx - 1; c > 0 && xx > x; xx--) c = fill(Q, row + xx, c);
      c += EH[k] >> 1;
      cx = x;
    }
    for (let xx = cx - 1; c > 0 && xx >= 0; xx--) c = fill(Q, row + xx, c);
    i = j;
  }
}

// the sheet moves one row; each packet leaves CTE/256 of itself behind
function shiftDown(Q) {
  for (let p = N - 1; p >= W; p--) Q[p] = (Q[p - W] * (256 - CTE) + Q[p] * CTE) >> 8;
  for (let p = 0; p < W; p++) Q[p] = (Q[p] * CTE) >> 8;
}
function shiftUp(Q) {
  for (let p = 0; p < N - W; p++) Q[p] = (Q[p + W] * (256 - CTE) + Q[p] * CTE) >> 8;
  for (let p = N - W; p < N; p++) Q[p] = (Q[p] * CTE) >> 8;
}

function lerp9(tab, v, span) {
  // v from 0 to span inclusive, read off nine evenly spaced points
  const s = v * 8;
  const i = Math.floor(s / span);
  if (i >= 8) return tab[8];
  const f = s - i * span;
  return tab[i] + Math.floor(((tab[i + 1] - tab[i]) * f) / span);
}

function step(st) {
  const gain = lerp9(GAIN, st.k1 + 4096, 8192);
  const sv = lerp9(VERT, st.k3 + 4096, 8192);
  const rayp = lerp9(RAYP, st.k4, 4096);
  const shift = (SKY * st.k2) >> 13;
  for (let i = 0; i < NL; i++) {
    st.lph[i] = (st.lph[i] + st.lpf[i]) & 1023;
    const tw = 256 + ((SIN[st.lph[i]] * st.lbr[i]) >> 14);
    deposit(st, i, (st.lv[i] * gain * tw) >> 10);
    let x = st.lx[i] + st.lvx[i];
    if (x < 0) x += W * 256;
    else if (x >= W * 256) x -= W * 256;
    st.lx[i] = x;
    st.ly[i] += st.lvy[i];
    if (st.ly[i] >= (H + 4) * 256) spawn(st, i, true);
  }
  if (rayp > 0 && rndInt(st, 65536) < rayp) ray(st);
  settle(st.R, MR, sv);
  settle(st.G, MG, sv);
  settle(st.B, MB, sv);
  const Qs = [st.R, st.G, st.B];
  st.acc += shift;
  while (st.acc >= 256) {
    st.acc -= 256;
    for (let c = 0; c < 3; c++) shiftDown(Qs[c]);
  }
  while (st.acc <= -256) {
    st.acc += 256;
    for (let c = 0; c < 3; c++) shiftUp(Qs[c]);
  }
}

export function setup(params) {
  params.st = newState();
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(-8192, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    for (let k = 0; k < WARM; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const f = st.acc;
  const wa = f >= 0 ? 256 - f : 256 + f;
  const wb = f >= 0 ? f : -f;
  const R = st.R;
  const G = st.G;
  const B = st.B;
  // every well is at most CAP once a step has settled, so each value below stays within TONE
  for (let y = 0; y < H; y++) {
    // the sheet between its wells: a part of the row above it when it moves down, below it when it moves up;
    // past the edge there is nothing, so the edge row is only part lit
    const o = f >= 0 ? -W : W;
    const edge = f >= 0 ? y === 0 : y === H - 1;
    const row = y * W;
    if (edge) {
      for (let x = 0; x < W; x++) {
        const p = row + x;
        display.setPixel(x, y, TONE[(R[p] * wa) >> 10], TONE[(G[p] * wa) >> 10], TONE[(B[p] * wa) >> 10]);
      }
      continue;
    }
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const r0 = R[p];
      const g0 = G[p];
      const b0 = B[p];
      const r = ((r0 << 8) + (R[p + o] - r0) * wb) >> 10;
      const g = ((g0 << 8) + (G[p + o] - g0) * wb) >> 10;
      const b = ((b0 << 8) + (B[p + o] - b0) * wb) >> 10;
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
