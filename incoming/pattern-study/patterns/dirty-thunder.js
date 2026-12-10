// ===== Patternflow pattern =====
// Title:   Dirty Thunder
// Family:  volcano
// Idea:    A night eruption column boils up out of a crater under a black sky, its fresh billows lit orange from the vent and its high ones flickering from inside while lightning forks through the ash, white sparks snapping at the vent and now and then a long bolt walking down to the sea.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 394; the near-vent and plume discharges of an ash column as McNutt and Williams sorted them (2010) and the 2022 Hunga Tonga eruption
// Round:   396
// ===============================
// @matrix 64x128
// @knobs Vigor=-1..1, Charge=0..4, Shear=-1..1, Magma=-1..1
//
// Knob 1: Vigor. How hard the vent throws. At -1 a small ash puff climbs to the middle of the panel; at 0 a column reaches two thirds of the way up and spreads an umbrella; at 1 it fills the panel.
// Knob 2: Charge. How electrified the ash is. At 0 a bolt comes every five seconds; at 2 about every second and a half; at 4 the whole cloud flickers all the time.
// Knob 3: Shear. The wind aloft. At -1 the column leans left, at 0 it stands, at 1 it leans right and bends over.
// Knob 4: Magma. At -1 a cold wet eruption, pale ash and pink lightning; at 1 a fire fountain, the base burns orange and the lightning is blue-white.

const W = 64;
const H = 128;
const NPX = W * H;
const NL = 56;
const NB = 4;
const NSEG = 40;
const NST = 18;
const VX = 32;
const VY = 103;
const SEA = 117;

const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

function fade(f) {
  return (f * f * (768 - 2 * f)) >> 16;
}
function vn(x, y, cx, cy, s, nx, ny) {
  const ix = (x / cx) | 0;
  const iy = (y / cy) | 0;
  const fx = fade((((x - ix * cx) * 256) / cx) | 0);
  const fy = fade((((y - iy * cy) * 256) / cy) | 0);
  let ix1 = ix + 1;
  let iy1 = iy + 1;
  let ia = ix;
  let ib = iy;
  if (nx) {
    ia %= nx;
    ix1 %= nx;
  }
  if (ny) {
    ib %= ny;
    iy1 %= ny;
  }
  const a = hash(ia, ib, s) & 255;
  const b = hash(ix1, ib, s) & 255;
  const c = hash(ia, iy1, s) & 255;
  const d = hash(ix1, iy1, s) & 255;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}
const smooth256 = (t) => (t * t * (768 - 2 * t)) >> 16;
const cl255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// ---- tables ----
// a billow seen as a ball: how much of the LED it covers, how thick it is, and how much a face turned down
// toward the vent or up toward the sky catches, all by the squared distance from the middle (Q12, 64 steps)
const AT = new Int32Array(64);
const TG = new Int32Array(64);
const NZT = new Int32Array(64);
for (let ri = 0; ri < 64; ri++) {
  const r2 = ri * 64 + 32;
  AT[ri] = r2 <= 2700 ? 255 : r2 >= 3800 ? 0 : smooth256((((3800 - r2) * 256) / 1100) | 0);
  const nz = r2 < 4096 ? isqrt((4096 - r2) * 16) : 0;
  TG[ri] = 70 + ((nz * 186) >> 8);
  NZT[ri] = nz;
}
// the widest a billow's disc reaches on a row, in the units of its coordinates, by what is left of 5600 after the row's own
// a veil of thin cloud, two copies of one tile drifting past each other, and how much of it each row of sky takes
const HZT = new Uint8Array(64 * 64);
const HENV = new Int32Array(128);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) HZT[y * 64 + x] = (vn(x, y, 8, 8, 31, 8, 8) * 5 + vn(x, y, 4, 4, 32, 16, 16) * 3) >> 3;
for (let y = 0; y < 128; y++) HENV[y] = y < 30 ? 90 + (((y * 166) / 30) | 0) : y < 76 ? 256 : Math.max(96, 256 - (y - 76) * 6);
const SQT = new Uint8Array(5601);
for (let v = 0; v <= 5600; v++) SQT[v] = isqrt(v);
// grain that roughens the edge of a billow: a 32 by 32 tile of three-octave value noise, wrapped
const GR = new Uint8Array(1024);
{
  const tmp = new Int32Array(1024);
  let mn = 255;
  let mx = 0;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const g = (vn(x, y, 8, 8, 5, 4, 4) * 4 + vn(x, y, 4, 4, 6, 8, 8) * 3 + vn(x, y, 2, 2, 7, 16, 16)) >> 3;
      tmp[y * 32 + x] = g;
      if (g < mn) mn = g;
      if (g > mx) mx = g;
    }
  }
  for (let i = 0; i < 1024; i++) GR[i] = (((tmp[i] - mn) * 255) / (mx - mn)) | 0;
}
const decay = (n, ratio) => {
  const o = new Int32Array(n);
  let v = 255 * 256;
  for (let i = 0; i < n; i++) {
    o[i] = v >> 8;
    v = (v * ratio) >> 8;
  }
  return o;
};
const BT = decay(128, 239); // a bolt's glow by the squared distance to it, 8 steps an LED squared
const FALL = decay(64, 205); // the light a flash gives a billow, by its squared distance (64 steps = 1 LED squared)
const MAGF = decay(128, 250); // the vent's glow up the column
const HEAT = decay(256, 253); // fresh ash cools in the first seconds, 64 ms a step
const HALO = decay(256, 250);
const VGT = decay(64, 232);
const RF = decay(32, 218);

const HM = new Uint8Array(NPX); // the glow round the crater
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x - VX;
    const dy = y - 104;
    const q = (dx * dx * 3 + dy * dy * 2) >> 5;
    HM[y * W + x] = q > 255 ? 0 : HALO[q];
  }
}
// the island: the ridge line of a cone with a crater in it
const TOP = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const ax = x < VX ? VX - x : x - VX;
  let top;
  if (ax <= 1) top = 106;
  else if (ax <= 3) top = 103;
  else top = 103 + (((ax - 3) * 27) >> 6) + ((((vn(x, 0, 5, 1, 91, 0, 0) - 128) * 3) >> 7));
  TOP[x] = top > 116 ? 116 : top;
}
// lava running down the face of the cone
const LV = new Uint8Array(NPX);
{
  const sx = [31, 33, 33];
  const dr = [-17, 12, 3];
  for (let k = 0; k < 3; k++) {
    let xq = sx[k] * 16;
    for (let y = 106; y <= 116; y++) {
      xq += dr[k] + (hash(y, k, 3) & 31) - 16;
      if ((hash(y, k, 4) & 7) === 0) continue;
      const x = xq >> 4;
      if (x < 0 || x > 63 || y < TOP[x]) continue;
      const v = 255 - (y - 106) * 14;
      const i = y * W + x;
      if (v > LV[i]) LV[i] = v;
      if (x + 1 < W && v >> 1 > LV[i + 1]) LV[i + 1] = v >> 1;
    }
  }
}
// moonlight along the ridge, strongest on the side that faces the moon
const CM = new Uint8Array(NPX);
for (let x = 0; x < W; x++) {
  const base = x < VX ? 255 : 120;
  for (let d = 0; d < 5; d++) {
    const y = TOP[x] + d;
    if (y < SEA) CM[y * W + x] = ((base * (5 - d)) / 5) | 0;
  }
}
const SKYR = new Int32Array(H);
const SKYG = new Int32Array(H);
const SKYB = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const f = y > 116 ? 116 : y;
  SKYR[y] = 3 + ((f * 12) / 116) | 0;
  SKYG[y] = 4 + ((f * 10) / 116) | 0;
  SKYB[y] = 13 + ((f * 22) / 116) | 0;
}
// the moon, up and to the left, and the haze round it
const MOONM = new Uint8Array(NPX);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x - 13;
    const dy = y - 21;
    const d2 = dx * dx + dy * dy;
    let v = d2 < 14 ? HALO[d2 * 10 > 255 ? 255 : d2 * 10] >> 1 : 0;
    const q = d2 >> 2;
    const hz = q > 255 ? 0 : HALO[q] >> 3;
    v = v > hz ? v : hz;
    MOONM[y * W + x] = v;
  }
}
const STX = new Int32Array(NST);
const STY = new Int32Array(NST);
const STB = new Int32Array(NST);
const STC = new Int32Array(NST);
for (let s = 0; s < NST; s++) {
  const h = hash(s, 0, 17);
  STX[s] = h & 63;
  STY[s] = 2 + (((h >>> 6) & 0xffff) % 92);
  STB[s] = 70 + ((h >>> 13) & 63) + ((h >>> 20) & 31);
  STC[s] = (h >>> 26) & 3;
}
const STCOL = [[255, 255, 255], [190, 210, 255], [255, 225, 190], [255, 255, 255]];

// the strokes of a bolt: end time, level at the start of the piece, level at its end (Q8), six pieces a kind
const ENVE = [
  [50, 90, 400, 400, 400, 400],
  [70, 130, 200, 260, 520, 520],
  [50, 100, 150, 220, 260, 700],
];
const ENV0 = [
  [255, 140, 0, 0, 0, 0],
  [0, 255, 90, 230, 60, 0],
  [255, 40, 255, 50, 230, 120],
];
const ENV1 = [
  [255, 0, 0, 0, 0, 0],
  [255, 90, 230, 60, 0, 0],
  [200, 40, 200, 50, 200, 0],
];
const DUR = [90, 520, 700];
function envAt(kind, age) {
  let s = 0;
  for (let k = 0; k < 6; k++) {
    const e = ENVE[kind][k];
    if (age < e) {
      const a = ENV0[kind][k];
      return a + ((((ENV1[kind][k] - a) * (age - s)) / (e - s)) | 0);
    }
    s = e;
  }
  return 0;
}

// ---- the billows ----
const LX = new Int32Array(NL);
const LY = new Int32Array(NL);
const LR = new Int32Array(NL);
const LVX = new Int32Array(NL);
const LVY = new Int32Array(NL);
const LAGE = new Int32Array(NL);
const LLIFE = new Int32Array(NL);
const LSEED = new Int32Array(NL);
const LMODE = new Int32Array(NL);
const LALIVE = new Int32Array(NL);
const LOX = new Int32Array(NL);
const LOY = new Int32Array(NL);
const LRG = new Int32Array(NL);
// ---- the bolts ----
const BON = new Int32Array(NB);
const BT0 = new Int32Array(NB);
const BKIND = new Int32Array(NB);
const BPOW = new Int32Array(NB);
const BN = new Int32Array(NB);
const BI = new Int32Array(NB);
const SGX0 = new Int32Array(NB * NSEG);
const SGY0 = new Int32Array(NB * NSEG);
const SGX1 = new Int32Array(NB * NSEG);
const SGY1 = new Int32Array(NB * NSEG);
const SGW = new Int32Array(NB * NSEG);
const LPX = new Int32Array(NB * 4);
const LPY = new Int32Array(NB * 4);
const LPS = new Int32Array(NB * 4);
const BUF = new Uint8Array(NPX * 3);
const BIM = new Uint8Array(NPX);
const COV = new Uint8Array(NPX);
const UNC = new Int32Array(H);
const ACC = new Int16Array(NPX * 3);

function newState() {
  return {
    built: false,
    first: true,
    fr: 0,
    tms: 0,
    tr: 0,
    hd: 0,
    tv: 0,
    tc: 2048,
    tw: 0,
    tm: 61,
    vS: 0,
    cS: 2048,
    wS: 0,
    mS: 61,
    spAcc: 0,
    spIv: 400,
    nextB: 0,
    nextV: 0,
    bk: 0,
    hn: 0,
    dr: 0,
    hxa: 0,
    hxb: 0,
    vb: 256,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 30000 + (rnd() & 8191);
  LALIVE.fill(0);
  BON.fill(0);
  st.built = true;
}

function spawn(st) {
  const u = st.vS + 1024;
  const i = st.hd;
  st.hd = i + 1 === NL ? 0 : i + 1;
  const jx = (((rnd() >>> 8) % 11) | 0) - 5;
  LX[i] = (VX + jx) * 256 + (rnd() & 255);
  LY[i] = (VY - 1) * 256;
  const rv = 176 + (rnd() & 127);
  LR[i] = ((896 + ((u * 640) >> 11)) * rv) >> 8;
  LRG[i] = (230 + (u >> 4)) * (190 + (rnd() & 127)) >> 8;
  LVX[i] = 0;
  LVY[i] = -(2304 + ((u * 1792) >> 11));
  LAGE[i] = 0;
  LLIFE[i] = 0;
  LMODE[i] = 0;
  const r = rnd();
  LSEED[i] = (r >>> 8) & 255;
  LOX[i] = (r >>> 16) & 31;
  LOY[i] = (r >>> 21) & 31;
  LALIVE[i] = 1;
}

function stepLobes(st, ms) {
  const wS = st.wS;
  const aw = wS < 0 ? -wS : wS;
  const hn = st.hn;
  const ease = (ms > 64 ? 64 : ms) * 2;
  const u = st.vS + 1024;
  for (let i = 0; i < NL; i++) {
    if (!LALIVE[i]) continue;
    LAGE[i] += ms;
    const age = LAGE[i];
    const h = VY * 256 - LY[i];
    const seed = LSEED[i];
    const ph = (((age * 5 + seed * 131) >> 5) & 1023) | 0;
    const sw = (SIN[ph] * 520) >> 14;
    let wind = ((wS + st.dr) * 3072) >> 10;
    let wsc = (h / 30) | 0;
    wsc = wsc < 0 ? 0 : wsc > 256 ? 256 : wsc;
    wind = (wind * wsc) >> 8;
    if (LMODE[i] === 0) {
      let frac = ((h * 256) / hn) | 0;
      frac = frac < 0 ? 0 : frac;
      let q = 256 - frac;
      q = q < 0 ? 0 : q;
      let vt = -(((2304 + ((u * 1792) >> 11)) * q * q) >> 16);
      vt = (vt * (256 - ((aw * 100) >> 10))) >> 8;
      LVY[i] += ((vt - LVY[i]) * ease) >> 8;
      LVX[i] += ((wind + sw - LVX[i]) * ease) >> 8;
      LR[i] += ((LRG[i] * ms) >> 10);
      let rmax = 3300 + u;
      if (LR[i] > rmax) LR[i] = rmax;
      if (frac >= 232 || age > 24000) {
        LMODE[i] = 1;
        LLIFE[i] = age + 7000 + (seed & 15) * 250;
      }
    } else {
      const dir = seed & 1 ? 1 : -1;
      const sp = (3 + ((seed >> 1) & 3)) * 256;
      LVY[i] += ((-64 - LVY[i]) * ease) >> 8;
      LVX[i] += ((wind + dir * sp - LVX[i]) * ease) >> 9;
      LR[i] += ((150 * ms) >> 10);
      const rmax = 4100 + u;
      if (LR[i] > rmax) LR[i] = rmax;
      if (age >= LLIFE[i]) LALIVE[i] = 0;
    }
    LX[i] += (LVX[i] * ms * 66) >> 16;
    LY[i] += (LVY[i] * ms * 66) >> 16;
    if (LY[i] < -(LR[i] + 256)) LALIVE[i] = 0;
  }
}

// ---- bolts ----
function addSeg(b, ax, ay, bx, by, w) {
  const n = BN[b];
  if (n >= NSEG) return;
  const k = b * NSEG + n;
  SGX0[k] = ax;
  SGY0[k] = ay;
  SGX1[k] = bx;
  SGY1[k] = by;
  SGW[k] = w;
  BN[b] = n + 1;
}
// a bolt's path by midpoint displacement; amp is the sideways wander in 1/256 of the piece's length
function disp(b, ax, ay, bx, by, depth, w, amp) {
  if (depth === 0) {
    addSeg(b, ax, ay, bx, by, w);
    return;
  }
  const dx = bx - ax;
  const dy = by - ay;
  const r = (rnd() & 255) - 128;
  const mx = ((ax + bx) >> 1) + ((-dy * r * amp) >> 16);
  const my = ((ay + by) >> 1) + ((dx * r * amp) >> 16);
  disp(b, ax, ay, mx, my, depth - 1, w, amp);
  disp(b, mx, my, bx, by, depth - 1, w, amp);
}
function pickBolt(st, t, kind) {
  let b = st.bk;
  st.bk = b + 1 === NB ? 0 : b + 1;
  BON[b] = 1;
  BT0[b] = t;
  BKIND[b] = kind;
  BN[b] = 0;
  return b;
}
function setLP(b, k, x, y, s) {
  LPX[b * 4 + k] = x >> 4;
  LPY[b * 4 + k] = y >> 4;
  LPS[b * 4 + k] = s;
}
function fireBolt(st, t, kind) {
  const b = pickBolt(st, t, kind);
  const c = st.cS;
  if (kind === 0) {
    const sx = (VX + ((rnd() % 7) | 0) - 3) * 16;
    const sy = (101 + ((rnd() % 3) | 0)) * 16;
    const ex = sx + ((((rnd() % 13) | 0) - 6) * 16);
    const ey = sy - ((4 + ((rnd() % 8) | 0)) * 16);
    disp(b, sx, sy, ex, ey, 1, 255, 150);
    BPOW[b] = 190 + (rnd() & 63);
    setLP(b, 0, sx, sy, 255);
    setLP(b, 1, ex, ey, 150);
    setLP(b, 2, sx, sy, 0);
    setLP(b, 3, sx, sy, 0);
    return;
  }
  if (kind === 1) {
    let li = -1;
    for (let tries = 0; tries < 8 && li < 0; tries++) {
      const j = (rnd() % NL) | 0;
      if (LALIVE[j]) li = j;
    }
    let sx = VX * 16;
    let sy = 70 * 16;
    if (li >= 0) {
      sx = LX[li] >> 4;
      sy = LY[li] >> 4;
    }
    const ex = sx + ((((rnd() % 41) | 0) - 20) * 16);
    const ey = sy + ((((rnd() % 23) | 0) - 11) * 16);
    disp(b, sx, sy, ex, ey, 2, 200, 130);
    const nb = 1 + ((rnd() % 2) | 0);
    for (let q = 0; q < nb; q++) {
      const j = (rnd() % BN[b]) | 0;
      const vx = SGX1[b * NSEG + j];
      const vy = SGY1[b * NSEG + j];
      const dir = rnd() & 1 ? 1 : -1;
      disp(b, vx, vy, vx + dir * (4 + ((rnd() % 8) | 0)) * 16, vy + ((((rnd() % 11) | 0) - 5) * 16), 1, 130, 140);
    }
    BPOW[b] = 130 + ((rnd() % 90) | 0);
    setLP(b, 0, sx, sy, 255);
    setLP(b, 1, (sx + ex) >> 1, (sy + ey) >> 1, 230);
    setLP(b, 2, ex, ey, 200);
    setLP(b, 3, sx, sy, 0);
    return;
  }
  // a long bolt from the flank of the column to the island or the sea
  const sy = 32 + ((rnd() % 40) | 0);
  let ax = VX * 256;
  let cnt = 0;
  let sum = 0;
  for (let j = 0; j < NL; j++) {
    if (LALIVE[j] && LY[j] > (sy - 10) * 256 && LY[j] < (sy + 10) * 256) {
      sum += LX[j];
      cnt++;
    }
  }
  if (cnt > 0) ax = (sum / cnt) | 0;
  const sx = (ax >> 8) + (((rnd() % 15) | 0) - 7);
  const dir = rnd() & 1 ? 1 : -1;
  let ex = sx + dir * (6 + ((rnd() % 22) | 0));
  ex = ex < 2 ? 2 : ex > 61 ? 61 : ex;
  const ey = (rnd() & 3) === 0 ? SEA + 1 + ((rnd() % 3) | 0) : TOP[ex];
  disp(b, sx * 16, sy * 16, ex * 16, ey * 16, 3, 255, 120);
  const main = BN[b];
  const nb = 1 + ((rnd() % 3) | 0);
  for (let q = 0; q < nb; q++) {
    const j = 1 + ((rnd() % 6) | 0);
    const vx = SGX1[b * NSEG + j];
    const vy = SGY1[b * NSEG + j];
    const d2 = rnd() & 1 ? 1 : -1;
    let ey2 = vy + (6 + ((rnd() % 12) | 0)) * 16;
    ey2 = ey2 > 117 * 16 ? 117 * 16 : ey2;
    disp(b, vx, vy, vx + d2 * (5 + ((rnd() % 10) | 0)) * 16, ey2, 2, 150, 130);
  }
  BPOW[b] = 200 + ((rnd() % 56) | 0);
  setLP(b, 0, sx * 16, sy * 16, 255);
  setLP(b, 1, SGX1[b * NSEG + 1], SGY1[b * NSEG + 1], 210);
  setLP(b, 2, SGX1[b * NSEG + 3], SGY1[b * NSEG + 3], 140);
  setLP(b, 3, ex * 16, ey * 16, 60);
  void main;
  void c;
}

function stepBolts(st, t) {
  for (let b = 0; b < NB; b++) {
    if (BON[b] && ((t - BT0[b]) | 0) >= DUR[BKIND[b]]) BON[b] = 0;
  }
  const c = st.cS;
  if (((t - st.nextB) | 0) >= 0) {
    const pc = 12 + ((c >> 8) << 1);
    const kind = ((rnd() & 255) < pc) ? 2 : 1;
    fireBolt(st, t, kind);
    const base = ((5200 >> (c >> 10)) * (1024 - ((c & 1023) >> 1))) >> 10;
    const sm = 256 + ((SIN[phase(t, 9587)] * 90) >> 14) + ((SIN[phase(t, 6101)] * 60) >> 14);
    const iv = (((base * (128 + (rnd() & 255))) >> 8) * 256) / sm;
    st.nextB = (t + (iv | 0)) >>> 0;
  }
  if (((t - st.nextV) | 0) >= 0) {
    fireBolt(st, t, 0);
    const base = ((3000 >> (c >> 10)) * (1024 - ((c & 1023) >> 1))) >> 10;
    const iv = (base * (128 + (rnd() & 255))) >> 8;
    st.nextV = (t + iv) >>> 0;
  }
}

function step(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const a = ms > 256 ? 256 : ms;
  st.vS += ((st.tv - st.vS) * a) >> 10;
  st.cS += ((st.tc - st.cS) * a) >> 10;
  st.wS += ((st.tw - st.wS) * a) >> 10;
  st.mS += ((st.tm - st.mS) * a) >> 10;
  const u = st.vS + 1024;
  const aw = st.wS < 0 ? -st.wS : st.wS;
  const pulse = ((SIN[phase(t, 3948)] * 3) >> 2) + ((SIN[phase(t, 2165)] * 3) >> 2);
  let hn = (((40 * 256 + ((u * 60 * 256) >> 11)) * (256 - ((aw * 60) >> 10))) >> 8) | 0;
  hn = (hn * (256 + (pulse >> 9))) >> 8;
  st.hn = hn;
  // two slow swings of the wind, and the vent breathing on a 70 second turn
  st.dr = ((SIN[phase(t, 683)] * 5 + SIN[phase(t, 1531)] * 3) * 60) >> 17;
  st.vb = 256 + ((SIN[phase(t, 960)] * 90) >> 14);
  // the wind carries the veil of cloud as it carries the ash
  st.hxa = (st.hxa + ms * (53 + ((st.wS + st.dr) >> 3))) | 0;
  st.hxb = (st.hxb - ms * (37 + ((st.wS + st.dr) >> 4))) | 0;
  st.spAcc += ms;
  const iv = (((590 - ((u * 250) >> 11)) * (320 - (st.vb >> 2))) >> 8) | 0;
  while (st.spAcc >= st.spIv) {
    st.spAcc -= st.spIv;
    spawn(st);
    st.spIv = (iv * (192 + (rnd() & 127))) >> 8;
  }
  stepLobes(st, ms);
  stepBolts(st, t);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tv = Math.floor(k1 * 1024);
  st.tc = Math.floor(k2 * 1024);
  st.tw = Math.floor(k3 * 1024);
  st.tm = Math.floor(k4 * 1024);
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  if (st.first) {
    st.first = false;
    st.vS = st.tv;
    st.cS = st.tc;
    st.wS = st.tw;
    st.mS = st.tm;
    st.nextB = st.tms + 2000;
    st.nextV = st.tms + 500;
    st.spIv = 200;
    // the column stands when the pattern opens: run it forward until the first billows have reached the top
    for (let n = 0; n < 340; n++) step(st, 50);
    BON.fill(0);
    st.nextB = (st.tms + 900) >>> 0;
  }
  step(st, ms);
}

function lcol(v, c) {
  return v < 128 ? (c * v) >> 7 : c + (((255 - c) * (v - 128)) >> 7);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const mg = ((st.mS + 1024) * 255) >> 11;
  const cS = st.cS;
  // light: the vent's, the lightning's and the ash's own
  const MCr = 150 + (((255 - 150) * mg) >> 8);
  const MCg = 60 + (((110 - 60) * mg) >> 8);
  const MCb = 90 + (((18 - 90) * mg) >> 8);
  const FCr = 255 - ((135 * mg) >> 8);
  const FCg = 150 + ((30 * mg) >> 8);
  const FCb = 235 + ((20 * mg) >> 8);
  const AMr = 6 + ((3 * mg) >> 8);
  const AMg = 6 - ((mg * 2) >> 8);
  const AMb = 11 - ((6 * mg) >> 8);
  // the bolts that are lit now
  let fg = 0;
  for (let b = 0; b < NB; b++) {
    BI[b] = 0;
    if (!BON[b]) continue;
    const k = BKIND[b];
    const e = envAt(k, (t - BT0[b]) | 0);
    const inten = (e * BPOW[b]) >> 8;
    BI[b] = inten;
    fg += (inten * (k === 2 ? 120 : k === 1 ? 36 : 10)) >> 8;
  }
  fg = fg > 255 ? 255 : fg;
  // background: sky, stars, island, sea
  const vb = st.vb;
  const haloK = (mg * 190 * vb) >> 16;
  const hsR = (MCr * haloK) >> 8;
  const hsG = (MCg * haloK) >> 8;
  const hsB = (MCb * haloK) >> 8;
  const hlR = (MCr * haloK) >> 10;
  const hlG = (MCg * haloK) >> 10;
  const hlB = (MCb * haloK) >> 10;
  const flr = (fg * FCr) >> 8;
  const flg = (fg * FCg) >> 8;
  const flb = (fg * FCb) >> 8;
  const sh = (t >> 6) | 0;
  // the veil of thin cloud thickens and thins over a minute or two, and lightning inside it lights it
  const sk = 256 + ((SIN[phase(t, 1213)] * 70 + SIN[phase(t, 479)] * 45) >> 14);
  const hzk = ((256 + fg) * sk) >> 8;
  const ox1 = (st.hxa >> 16) & 63;
  const oy1 = (Math.imul(t, 11) >> 16) & 63;
  const ox2 = (st.hxb >> 16) & 63;
  const oy2 = (Math.imul(t, 17) >> 16) & 63;
  const hzR = 28 + ((28 * mg) >> 8);
  const hzG = 32 + ((4 * mg) >> 8);
  const hzB = 52 - ((20 * mg) >> 8);
  const amp = (cS * 60) >> 12;
  // a quarter of the LEDs are painted anew each frame, one in four of a 2 by 2 lattice
  // whose odd rows lean by one; the rest keep what they had. The first frame paints all four.
  const passes = st.fr === 0 ? 4 : 1;
  for (let pass = 0; pass < passes; pass++) {
    const ph = passes === 4 ? pass : st.fr & 3;
    const ry = ph >> 1;
    const cp = ph & 1;
    for (let y = ry; y < H; y += 2) UNC[y] = -1;
    // the billows, nearest first: a pixel that is nearly covered is left alone
    for (let j = NL - 1; j >= 0; j--) {
      const i = (st.hd + j) % NL;
      if (!LALIVE[i]) continue;
      const lr = LR[i];
      const age = LAGE[i];
      const cx = LX[i] >> 8;
      const cy = LY[i] >> 8;
      // light on this billow
      const dxv = cx < VX ? VX - cx : cx - VX;
      const dyv = cy < VY ? VY - cy : cy - VY;
      const dv = dxv > dyv ? dxv + (dyv >> 1) : dyv + (dxv >> 1);
      const hi = age >> 6;
      const dvs = (dv * (352 - mg)) >> 8;
      let fm = (HEAT[hi > 255 ? 255 : hi] * 128 + MAGF[dvs > 127 ? 127 : dvs] * 128) >> 8;
      const mb = (mg * 2 * vb) >> 8;
      fm = (fm * mb) >> 8;
      fm = (fm * (200 + (LSEED[i] & 63))) >> 8;
      const hv = HEAT[hi > 255 ? 255 : hi];
      const hot = (((hv * hv) >> 8) * mb) >> 8;
      let ff = 0;
      for (let b = 0; b < NB; b++) {
        const bi = BI[b];
        if (bi === 0) continue;
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          const s = LPS[b * 4 + k];
          if (s === 0) continue;
          const dx = cx - LPX[b * 4 + k];
          const dy = cy - LPY[b * 4 + k];
          const q = (dx * dx + dy * dy) >> 6;
          sum += (s * FALL[q > 63 ? 63 : q]) >> 8;
        }
        ff += (sum * bi) >> 8;
      }
      const s0 = hash(i, (t >> 7) | 0, 41) & 255;
      const s1 = hash(i, ((t >> 7) | 0) + 1, 41) & 255;
      const sn = s0 + (((s1 - s0) * ((t & 127) * 2)) >> 8);
      const sp = sn > 128 ? (sn - 128) * 2 : 0;
      ff += (sp * amp) >> 8;
      ff = ff > 255 ? 255 : ff;
      let la = 235;
      const left = LMODE[i] === 1 ? LLIFE[i] - age : 99999;
      if (left < 3000) la = (235 * left) / 3000 | 0;
      const mw = hot >= 256 ? 0 : 256 - hot;
      const hoR = (hot * MCr) >> 8;
      const hoG = (hot * MCg) >> 8;
      const hoB = (hot * MCb) >> 8;
      const fmR = (fm * MCr) >> 8;
      const fmG = (fm * MCg) >> 8;
      const fmB = (fm * MCb) >> 8;
      const ffR = (ff * FCr) >> 8;
      const ffG = (ff * FCg) >> 8;
      const ffB = (ff * FCb) >> 8;
      const rl = lr < 512 ? 512 : lr;
      const KQ = (4194304 / rl) | 0;
      let fl = 256 + ((rl - 2600) >> 4);
      fl = fl < 256 ? 256 : fl > 430 ? 430 : fl;
      const KV = (KQ * fl) >> 8;
      const rpx = (rl >> 8) + 2;
      const rpy = (((rl * 256) / fl) >> 8) + 2;
      const ya = Math.max(0, cy - rpy);
      const yb = Math.min(H - 1, cy + rpy);
      const xa = Math.max(0, cx - rpx);
      const xb = Math.min(W - 1, cx + rpx);
      const ox = LOX[i];
      const oy = LOY[i];
      for (let y = ya + ((ry - ya) & 1); y <= yb; y += 2) {
        const vq = (((y * 256 + 128 - LY[i]) * KV) >> 16) | 0;
        const rem = 5600 - vq * vq;
        if (rem < 0) continue;
        const dxq = (((SQT[rem] + 2) * rl) >> 6) + 256;
        const xlo = Math.max(xa, (LX[i] - dxq - 128) >> 8);
        const xhi = Math.min(xb, (LX[i] + dxq - 128) >> 8);
        const par = (cp - (y >> 1)) & 1;
        const jlo = (xlo - par + 1) >> 1;
        const cnt = ((xhi - par) >> 1) - jlo + 1;
        if (cnt <= 0) continue;
        let m = (cnt >= 32 ? -1 : (1 << cnt) - 1) << jlo;
        m &= UNC[y];
        if (m === 0) continue;
        const gy = (((vq >> 2) + oy) & 31) << 5;
        const row = y * W;
        while (m !== 0) {
          const jb = 31 - Math.clz32(m & -m);
          m &= m - 1;
          const x = (jb << 1) + par;
          const cv = COV[row + x];
          const uq = (((x * 256 + 128 - LX[i]) * KQ) >> 16) | 0;
          const r2 = uq * uq + vq * vq;
          if (r2 > 5600) continue;
          const g = GR[(((uq >> 2) + ox) & 31) | gy];
          const g2 = GR[(((uq >> 1) + oy) & 31) | (((vq >> 1) + ox) & 31) << 5];
          let q = r2 + ((g - 128) * 9) + ((g2 - 128) * 6);
          if (q >= 4096) continue;
          if (q < 0) q = 0;
          const ri = q >> 6;
          const a = (AT[ri] * la) >> 8;
          if (a === 0) continue;
          const nz = NZT[ri];
          let lb = cl255(((vq * 840) >> 8) + ((nz * 146) >> 8));
          lb = (lb * lb) >> 8;
          let mo = cl255((((-141 * uq) - (141 * vq)) >> 6) + ((nz * 159) >> 8));
          mo = (mo * mo) >> 8;
          const tgv = TG[ri];
          const gm = 70 + ((g * 186) >> 8);
          const lbm = (lb * gm) >> 8;
          const tgm = (tgv * gm) >> 8;
          const mom = (((mo * (150 + (g >> 1))) >> 8) * mw) >> 8;
          const cr = cl255(AMr + ((lbm * fmR) >> 8) + ((tgm * (ffR + hoR)) >> 8) + ((mom * 120) >> 8));
          const cg = cl255(AMg + ((lbm * fmG) >> 8) + ((tgm * (ffG + hoG)) >> 8) + ((mom * 140) >> 8));
          const cb = cl255(AMb + ((lbm * fmB) >> 8) + ((tgm * (ffB + hoB)) >> 8) + ((mom * 190) >> 8));
          const w = (a * (256 - cv)) >> 8;
          const k = (row + x) * 3;
          ACC[k] += (cr * w) >> 8;
          ACC[k + 1] += (cg * w) >> 8;
          ACC[k + 2] += (cb * w) >> 8;
          const nc = cv + w;
          COV[row + x] = nc;
          if (nc >= 228) UNC[y] &= ~(1 << jb);
        }
      }
    }
    for (let s = 0; s < NST; s++) {
      const i = STY[s] * W + STX[s];
      if (STY[s] >= TOP[STX[s]] || (((STY[s] & 1) << 1) | ((STX[s] + (STY[s] >> 1)) & 1)) !== ph) continue;
      const c = STCOL[STC[s]];
      const tw = 200 + ((SIN[(phase(t, 1561 + s * 211) + s * 37) & 1023] * 55) >> 14);
      const bb = (STB[s] * tw) >> 8;
      const wv = 256 - COV[i];
      ACC[i * 3] += (((c[0] * bb) >> 8) * wv) >> 8;
      ACC[i * 3 + 1] += (((c[1] * bb) >> 8) * wv) >> 8;
      ACC[i * 3 + 2] += (((c[2] * bb) >> 8) * wv) >> 8;
    }
    for (let y = ry; y < H; y += 2) {
      const hy1 = ((y + oy1) & 63) << 6;
      const hy2 = ((((y * 3) >> 1) + oy2) & 63) << 6;
    const hk = (hzk * HENV[y]) >> 8;
      const sr = SKYR[y] + ((flr * (y + 30)) >> 9);
      const sg = SKYG[y] + ((flg * (y + 30)) >> 9);
      const sb = SKYB[y] + ((flb * (y + 30)) >> 9);
      for (let x = (cp - (y >> 1)) & 1; x < W; x += 2) {
        const i = y * W + x;
        const k = i * 3;
        const hm = HM[i];
        let r;
        let g;
        let b;
        if (y < TOP[x]) {
          const mn = MOONM[i];
          let hz = ((HZT[hy1 | ((x + ox1) & 63)] + HZT[hy2 | ((((x * 3) >> 1) + ox2) & 63)]) >> 1) - 100;
        hz = ((hz & ~(hz >> 31)) * 5 * hk) >> 8;
          r = sr + ((hm * hsR) >> 8) + ((mn * 215) >> 8) + ((hz * hzR) >> 8);
          g = sg + ((hm * hsG) >> 8) + ((mn * 225) >> 8) + ((hz * hzG) >> 8);
          b = sb + ((hm * hsB) >> 8) + ((mn * 250) >> 8) + ((hz * hzB) >> 8);
        } else if (y < SEA) {
          const lv = LV[i];
          const cm = CM[i];
          r = 5 + ((hm * hlR) >> 8) + (flr >> 2) + ((cm * 36) >> 8);
          g = 4 + ((hm * hlG) >> 8) + (flg >> 2) + ((cm * 42) >> 8);
          b = 6 + ((hm * hlB) >> 8) + (flb >> 2) + ((cm * 64) >> 8);
          if (lv !== 0) {
            const fl = (lv * (170 + (hash(i, sh >> 2, 3) & 85)) * mg) >> 16;
            r += (fl * 255) >> 8;
            g += (fl * 90) >> 8;
            b += (fl * 14) >> 8;
          }
        } else {
          const ax = x < VX ? VX - x : x - VX;
          const rp = hash(y, (x + (sh >> 1)) >> 1, 9) & 255;
          const rf = (((RF[ax > 31 ? 31 : ax] * (110 + rp) * mg) >> 16) * vb) >> 8;
          r = 2 + ((rf * MCr) >> 8) + (flr >> 3);
          g = 4 + ((rf * MCg) >> 8) + (flg >> 3);
          b = 11 + ((rf * MCb) >> 8) + (flb >> 3);
        }
        const wv = 256 - COV[i];
        r = ACC[k] + ((r * wv) >> 8);
        g = ACC[k + 1] + ((g * wv) >> 8);
        b = ACC[k + 2] + ((b * wv) >> 8);
        BUF[k] = r > 255 ? 255 : r;
        BUF[k + 1] = g > 255 ? 255 : g;
        BUF[k + 2] = b > 255 ? 255 : b;
        ACC[k] = 0;
        ACC[k + 1] = 0;
        ACC[k + 2] = 0;
        COV[i] = 0;
      }
    }
    // the crater
    {
      const vg = (((((70 + ((mg * 185) >> 8)) * (200 + (hash((t >> 5) | 0, 3, 5) & 55))) >> 8) | 0) * vb) >> 8;
      for (let dy = -9; dy <= 9; dy++) {
        const y = VY + 1 + dy;
        for (let dx = -12; dx <= 12; dx++) {
          const x = VX + dx;
          const q = (dx * dx * 3 + dy * dy * 4) >> 2;
          if (q > 63) continue;
          if ((((y & 1) << 1) | ((x + (y >> 1)) & 1)) !== ph) continue;
          const v = (VGT[q] * vg) >> 8;
          const k = (y * W + x) * 3;
          const cr = BUF[k] + ((v * (MCr + 40 > 255 ? 255 : MCr + 40)) >> 8);
          const cg = BUF[k + 1] + ((v * MCg) >> 8);
          const cb = BUF[k + 2] + ((v * MCb) >> 8);
          BUF[k] = cr > 255 ? 255 : cr;
          BUF[k + 1] = cg > 255 ? 255 : cg;
          BUF[k + 2] = cb > 255 ? 255 : cb;
        }
      }
    }
  }
  // the bolts
  let y0 = H;
  let y1 = -1;
  for (let b = 0; b < NB; b++) {
    const bi = BI[b];
    if (bi === 0) continue;
    for (let n = 0; n < BN[b]; n++) {
      const k = b * NSEG + n;
      const ax = SGX0[k];
      const ay = SGY0[k];
      const bx = SGX1[k];
      const by = SGY1[k];
      const w = (SGW[k] * bi) >> 8;
      if (w === 0) continue;
      const ex = bx - ax;
      const ey = by - ay;
      const len = isqrt(ex * ex + ey * ey);
      const ux = len > 0 ? ((ex * 256) / len) | 0 : 0;
      const uy = len > 0 ? ((ey * 256) / len) | 0 : 0;
      const xa = Math.max(0, (Math.min(ax, bx) >> 4) - 3);
      const xb = Math.min(W - 1, (Math.max(ax, bx) >> 4) + 3);
      const ya = Math.max(0, (Math.min(ay, by) >> 4) - 3);
      const yb = Math.min(H - 1, (Math.max(ay, by) >> 4) + 3);
      if (ya < y0) y0 = ya;
      if (yb > y1) y1 = yb;
      for (let y = ya; y <= yb; y++) {
        const py = y * 16 + 8;
        for (let x = xa; x <= xb; x++) {
          const px = x * 16 + 8;
          const rx = px - ax;
          const ry = py - ay;
          const s = (rx * ux + ry * uy) >> 8;
          let d2;
          if (s < 0) d2 = rx * rx + ry * ry;
          else if (s > len) d2 = (px - bx) * (px - bx) + (py - by) * (py - by);
          else {
            const p = (rx * uy - ry * ux) >> 8;
            d2 = p * p;
          }
          const q = d2 >> 5;
          if (q >= 128) continue;
          const v = (BT[q] * w) >> 8;
          const i = y * W + x;
          if (v > BIM[i]) BIM[i] = v;
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    if (y >= y0 && y <= y1) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const k = i * 3;
        let r = BUF[k];
        let g = BUF[k + 1];
        let b = BUF[k + 2];
        const v = BIM[i];
        if (v !== 0) {
          BIM[i] = 0;
          r += lcol(v, FCr);
          g += lcol(v, FCg);
          b += lcol(v, FCb);
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
        }
        display.setPixel(x, y, r, g, b);
      }
    } else {
      for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 3;
        display.setPixel(x, y, BUF[k], BUF[k + 1], BUF[k + 2]);
      }
    }
  }
  st.fr++;
}
