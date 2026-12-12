// ===== Patternflow pattern =====
// Title:   Crypsis
// Family:  crypsis
// Idea:    Patches sit on a window of coloured glass and an unseen bird takes the ones that stand out, the young of the rest settle near their parents with a little change of colour, so over a minute the patches come to match the pane under them and show again whenever a pane changes colour.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: natural selection for crypsis, after Kettlewell's peppered moths and Bond and Kamil's virtual moths on a screen (2002), from memory
// Round:   431
// ===============================
// @matrix 64x128
// @knobs Eye=-1..1, Brood=0..4, Shift=-1..1, Flow=0..1
//
// Knob 1: Eye. What the bird has learned: from 0 up it takes the patches that stand out first, so they hide, and at 1 it hunts twice as often; at -0.5 it takes them at random and they stay a confetti of colours; at -1 the patches taste bitter and the bird leaves the loud ones alone, so they turn as loud as the glass allows, pale on the deep panes and dark on the bright.
// Knob 2: Brood. How many patches there are, 20 at 0, 84 at 2 and 140 at 4.
// Knob 3: Shift. How fast the glass changes, four times slower at -1 and four times faster at 1: the lamps behind it wander and now and then one swings to another colour.
// Knob 4: Flow. How often a newborn takes after a patch from anywhere instead of its nearest neighbour, so at 1 the colours of different panes mix and no pane keeps patches of its own.

const W = 64;
const H = 128;
const NPX = W * H;
const L = 8; // lamps behind the glass
const MAXP = 140; // patches at most
const DIE = 524288; // us the bird takes over a patch
const GHOST = 262144; // us the white of a taken patch lasts
const GH = 8; // ghosts at once
const VIEW = 48; // patches the bird sees at once

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers (exact in a double here and
// in int64 on the twin), so the two copies build the same table to the last bit
const SIN = new Int32Array(1024);
{
  const ONE = 16777216;
  for (let i = 0; i <= 256; i++) {
    const x = Math.floor((i * 26353590) / 256); // pi/2 in Q24 is 26353590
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
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a rough square root: floor(16 sqrt(i)) for i < 1024, and v cut to its top eight to ten bits above
// that, about a three-hundredth of the root, which is less than a tenth of an LED here
const TSQ = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) TSQ[i] = isqrt(i << 8);
function rsqrt(v) {
  if (v < 1024) return TSQ[v] >> 4;
  const sh = ((31 - Math.clz32(v) - 8) >> 1) << 1;
  return (TSQ[v >> sh] << (sh >> 1)) >> 4;
}

// 256 * 4^(-i/64) for i = -128..128, by integer steps so the twin builds the same table
const EXP = new Int32Array(257);
{
  let up = 1 << 24;
  let dn = 1 << 24;
  EXP[128] = 256;
  for (let i = 1; i <= 128; i++) {
    up = Math.floor((up * 67001) / 65536); // times 4^(1/64) = 1.02190
    dn = Math.floor((dn * 65536) / 67001);
    EXP[128 - i] = (up >> 16) | 0;
    EXP[128 + i] = (dn >> 16) | 0;
  }
}

// how likely the bird is to take a patch: 256 * 2^(i/16) for i = 0..191
const EXPW = new Int32Array(192);
{
  const base = new Int32Array(16);
  let v = 256 * 65536;
  for (let j = 0; j < 16; j++) {
    base[j] = Math.floor(v / 65536);
    v = Math.floor((v * 68438) / 65536); // times 2^(1/16) = 1.04427
  }
  for (let i = 0; i < 192; i++) EXPW[i] = base[i & 15] << (i >> 4);
}

// the light a lamp gives through frosted glass, 256 * (0.35 + 0.65 e^(-d/22 LED)), d in quarter LEDs
const GLOW = new Int32Array(641);
{
  let v = 16777216;
  for (let j = 0; j <= 640; j++) {
    GLOW[j] = 90 + (((v >> 8) * 166) >> 16);
    v = Math.floor((v * 16587645) / 16777216); // times e^(-1/88)
  }
}

// the colours of the glass, eight tones in a loop, bright ones and deep ones, 32 steps between each two
const STOPS = [
  [255, 160, 40], // amber
  [140, 20, 30], // wine
  [235, 60, 140], // rose
  [80, 30, 150], // deep violet
  [50, 90, 240], // cobalt
  [20, 180, 200], // teal
  [20, 100, 45], // bottle green
  [240, 215, 60], // gold
];
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const a = STOPS[i >> 5];
  const b = STOPS[((i >> 5) + 1) & 7];
  const f = i & 31;
  PR[i] = a[0] + (((b[0] - a[0]) * f) >> 5);
  PG[i] = a[1] + (((b[1] - a[1]) * f) >> 5);
  PB[i] = a[2] + (((b[2] - a[2]) * f) >> 5);
}

// four patch outlines, ellipses with semi-axes in quarter LEDs, 15 x 15 each: how much of an LED
// the patch covers (0..256) and how dark its rim is (0..256)
const MS = 15;
const AX = [14, 16, 18, 12];
const AY = [18, 20, 22, 17];
const MCOV = new Int32Array(4 * MS * MS);
const MRIM = new Int32Array(4 * MS * MS);
const MHX = AX.map((a) => (a - 1) >> 2); // the half width and half height an outline covers
const MHY = AY.map((a) => (a - 1) >> 2);
for (let m = 0; m < 4; m++)
  for (let v = -7; v <= 7; v++)
    for (let u = -7; u <= 7; u++) {
      const e = Math.floor((u * u * 4096) / (AX[m] * AX[m])) + Math.floor((v * v * 4096) / (AY[m] * AY[m]));
      let c = (256 - e) * 3;
      if (c < 0) c = 0;
      if (c > 256) c = 256;
      let r = e < 120 ? 0 : ((e - 120) * 15) >> 3;
      if (r > 256) r = 256;
      const k = m * MS * MS + (v + 7) * MS + (u + 7);
      MCOV[k] = c;
      MRIM[k] = r;
    }

// where the bird looks on a patch, in LEDs from its middle
const OX = [0, -2, 2, -3, 3, -2, 2];
const OY = [0, -3, -3, 0, 0, 3, 3];

// how fast each lamp wanders, in 1/256 of a 2^32 turn per scaled us: 460 s to 1050 s a swing
const RX = [2400, 1950, 1650, 1350, 2150, 1150, 1800, 1450];
const RY = [1550, 2250, 1250, 1900, 1050, 2050, 1400, 1750];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
// a draw in lo..hi: rndSmall for spans up to 65536, rndBig for spans of microseconds
const rndSmall = (lo, hi) => lo + (((rnd32() >>> 16) * (hi - lo)) >>> 16);
const rndBig = (lo, hi) => lo + (((rnd32() >>> 16) * ((hi - lo) >>> 12)) >>> 4);

// the glass, kept from frame to frame and redrawn on every fourth row: its colours, and the light
// it lets through at each LED
const QR = new Uint8Array(NPX);
const QG = new Uint8Array(NPX);
const QB = new Uint8Array(NPX);
const LB = new Uint8Array(NPX);
const PI = new Uint8Array(NPX); // the lamp whose pane each LED is in
// the frame
const RB = new Uint8Array(NPX);
const GB = new Uint8Array(NPX);
const BB = new Uint8Array(NPX);
const DX2 = new Int32Array(L * W);
const ROWS = new Int32Array(H); // each row's sum of the glass's brightest channel, before exposure
const LEVEL = 115; // the mean brightest channel the exposure holds the glass at
const DY2 = new Int32Array(L);
const WT = new Int32Array(MAXP);
// the lamps at this moment: place (1/16 LED) and colour
const LX = new Int32Array(L);
const LY = new Int32Array(L);
const CR = new Int32Array(L);
const CG = new Int32Array(L);
const CB = new Int32Array(L);
const CM = new Int32Array(L); // the brightest channel
const SEAM = new Int32Array(L * L); // for each two lamps, 256 * 65536 / (48 * their distance)
const SLIM = new Int32Array(L * L); // and 48 times their distance, where the lead's shadow ends

function newState() {
  const st = {
    t: 0,
    phx: new Uint32Array(L),
    phy: new Uint32Array(L),
    hue: new Uint32Array(L), // top 8 bits are the palette step
    hv: new Int32Array(L), // drift of the hue, 1/256 hue unit per scaled us
    jr: new Int32Array(L), // what is left of a swing, palette steps in Q16
    fl: 0, // scaled us to the next swing
    sk: 0, // us to the next strike
    n: 0,
    x: new Int32Array(MAXP),
    y: new Int32Array(MAXP),
    r: new Int32Array(MAXP),
    g: new Int32Array(MAXP),
    b: new Int32Array(MAXP),
    m: new Int32Array(MAXP),
    age: new Int32Array(MAXP),
    die: new Int32Array(MAXP),
    gx: new Int32Array(GH),
    gy: new Int32Array(GH),
    gm: new Int32Array(GH),
    gt: new Int32Array(GH),
    gi: 0,
    warm: false,
    fc: 0, // frames drawn
    full: false, // the glass has been drawn whole once
    ex: 256 << 8, // the exposure, Q16
    gain: 4096,
    hunt: 4096, // the time between strikes, in 1/4096 of 12.6 s over the number of patches
    nT: 84,
    mul: 256,
    flow: 246,
  };
  for (let i = 0; i < L; i++) {
    st.phx[i] = rnd32();
    st.phy[i] = rnd32();
    st.hue[i] = (i << 29) + (rnd32() >>> 3);
    const v = rndSmall(500, 1500);
    st.hv[i] = rnd32() & 1 ? v : -v;
  }
  for (let k = 0; k < GH; k++) st.gt[k] = GHOST;
  st.fl = rndBig(5000000, 20000000);
  return st;
}

function lamps(st) {
  for (let i = 0; i < L; i++) {
    LX[i] = 512 + ((416 * SIN[st.phx[i] >>> 22]) >> 14);
    LY[i] = 1024 + ((928 * SIN[st.phy[i] >>> 22]) >> 14);
    const c = st.hue[i] >>> 24;
    CR[i] = PR[c];
    CG[i] = PG[c];
    CB[i] = PB[c];
    CM[i] = CR[i] > CG[i] ? (CR[i] > CB[i] ? CR[i] : CB[i]) : CG[i] > CB[i] ? CG[i] : CB[i];
  }
  for (let i = 0; i < L; i++)
    for (let k = 0; k < i; k++) {
      const dx = LX[i] - LX[k];
      const dy = LY[i] - LY[k];
      let d = isqrt(dx * dx + dy * dy);
      if (d < 16) d = 16;
      const v = Math.floor(16777216 / (48 * d));
      SEAM[i * L + k] = v;
      SEAM[k * L + i] = v;
      SLIM[i * L + k] = 48 * d;
      SLIM[k * L + i] = 48 * d;
    }
}

// the light at an LED from its nearest and second nearest lamp (squared distances, 1/256 LED^2):
// brightest by the lamp, and dark along the lead between two panes, which is where the two are
// equally far; (b2 - b1) / (2 * the lamps' distance) is the LED's distance from that line, so the
// lead is as wide far from the lamps as near them
function glowOf(b1, b2, i1, i2) {
  let j = rsqrt(b1) >> 2;
  if (j > 640) j = 640;
  const q = i1 * L + i2;
  const db = b2 - b1;
  let s = 256;
  if (db < SLIM[q]) s = (db * SEAM[q]) >> 16;
  return (GLOW[j] * (64 + ((192 * s) >> 8))) >> 8;
}

let GI = 0; // the pane groundAt() found
function groundAt(x, y) {
  const qx = x * 16 + 8;
  const qy = y * 16 + 8;
  let b1 = 1 << 30;
  let b2 = 1 << 30;
  let i1 = 0;
  let i2 = 0;
  for (let i = 0; i < L; i++) {
    const dx = qx - LX[i];
    const dy = qy - LY[i];
    const d = dx * dx + dy * dy;
    if (d < b1) {
      b2 = b1;
      i2 = i1;
      b1 = d;
      i1 = i;
    } else if (d < b2) {
      b2 = d;
      i2 = i;
    }
  }
  GI = i1;
  return glowOf(b1, b2, i1, i2);
}

// how much patch i stands out from the glass around it, 0..1275: the colour difference, and the
// difference in brightness (the brightest channel) counted twice more
function conspicuous(st, i) {
  const r = st.r[i];
  const g = st.g[i];
  const b = st.b[i];
  let m = r > g ? r : g;
  if (b > m) m = b;
  let s = 0;
  for (let k = 0; k < 7; k++) {
    let x = st.x[i] + OX[k];
    let y = st.y[i] + OY[k];
    if (x < 0) x = 0;
    else if (x >= W) x = W - 1;
    if (y < 0) y = 0;
    else if (y >= H) y = H - 1;
    const gl = groundAt(x, y);
    const dr = r - CR[GI];
    const dg = g - CG[GI];
    const db = b - CB[GI];
    const dm = m - CM[GI];
    s += (gl * ((dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db) + 2 * (dm < 0 ? -dm : dm))) >> 8;
  }
  return (s * 37) >> 8;
}

// a newborn in slot i: the emptiest of three spots, and a parent near it (or anywhere, by Flow)
function respawn(st, i) {
  let bx = 0;
  let by = 0;
  let bd = -1;
  for (let c = 0; c < 3; c++) {
    const x = rndSmall(4, W - 4);
    const y = rndSmall(5, H - 5);
    let d = 1 << 30;
    for (let j = 0; j < st.n; j++) {
      if (j === i) continue;
      const dx = st.x[j] - x;
      const dy = st.y[j] - y;
      const e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  st.x[i] = bx;
  st.y[i] = by;
  st.m[i] = rndSmall(0, 4);
  st.age[i] = 0;
  st.die[i] = 0;
  let p = -1;
  const others = i < st.n ? st.n - 1 : st.n;
  if (others > 0) {
    if (rnd32() >>> 20 < st.flow) {
      p = rndSmall(0, others);
      if (i < st.n && p >= i) p++;
    } else {
      let d = 1 << 30;
      for (let j = 0; j < st.n; j++) {
        if (j === i || st.die[j] > 0) continue;
        const dx = st.x[j] - bx;
        const dy = st.y[j] - by;
        const e = dx * dx + dy * dy;
        if (e < d) {
          d = e;
          p = j;
        }
      }
    }
  }
  if (p < 0) {
    const v = rnd32();
    st.r[i] = v & 255;
    st.g[i] = (v >>> 8) & 255;
    st.b[i] = (v >>> 16) & 255;
    return;
  }
  if ((rnd32() & 7) === 0) {
    // now and then a leap to one of the glass colours
    const c = rndSmall(0, 256);
    st.r[i] = PR[c];
    st.g[i] = PG[c];
    st.b[i] = PB[c];
    return;
  }
  let r = st.r[p] + rndSmall(-32, 33);
  let g = st.g[p] + rndSmall(-32, 33);
  let b = st.b[p] + rndSmall(-32, 33);
  st.r[i] = r < 0 ? 0 : r > 255 ? 255 : r;
  st.g[i] = g < 0 ? 0 : g > 255 ? 255 : g;
  st.b[i] = b < 0 ? 0 : b > 255 ? 255 : b;
}

// the bird picks a patch among those it sees, the ones that stand out far more likely than the ones
// that match, or with a bitter taste the other way round
function strike(st) {
  lamps(st);
  // the bird sees VIEW patches at a time, a run of them from a random one on
  const s0 = st.n <= VIEW ? 0 : rndSmall(0, st.n);
  let lo = 1 << 30;
  let hi = -1;
  for (let i = 0; i < st.n; i++) {
    let c = -1;
    const k = i >= s0 ? i - s0 : i + st.n - s0;
    if (k < VIEW && st.die[i] === 0 && st.age[i] >= 1000000) {
      c = conspicuous(st, i);
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    WT[i] = c;
  }
  if (hi < 0) return;
  // likelihood doubles every 16 / gain steps of standing out, counted from the patch that stands
  // out least; with a bitter taste (gain below 0) it is counted the other way, from the loudest
  const g = st.gain;
  let tot = 0;
  for (let i = 0; i < st.n; i++) {
    const c = WT[i];
    let w = 0;
    if (c >= 0) {
      let e = g >= 0 ? ((c - lo) * g) >> 12 : ((hi - c) * -g) >> 12;
      if (e > 191) e = 191;
      w = EXPW[e];
    }
    WT[i] = w;
    tot += w;
  }
  let r = rnd32() % tot;
  let i = 0;
  while (i < st.n - 1 && r >= WT[i]) {
    r -= WT[i];
    i++;
  }
  st.die[i] = DIE;
}

function step(st, us) {
  st.t = (st.t + us) >>> 0;
  const d = (us * st.mul) >> 8; // scaled us: the glass's own clock
  const mv = (us * 210) >> 6; // a swing turns 50 palette steps a second, whatever Shift says
  for (let i = 0; i < L; i++) {
    st.phx[i] = (st.phx[i] + ((RX[i] * d) >> 8)) >>> 0;
    st.phy[i] = (st.phy[i] + ((RY[i] * d) >> 8)) >>> 0;
    st.hue[i] = (st.hue[i] + ((st.hv[i] * d) >> 8)) >>> 0;
    const j = st.jr[i];
    if (j > 0) {
      const s = j < mv ? j : mv;
      st.jr[i] = j - s;
      st.hue[i] = (st.hue[i] + (s << 8)) >>> 0;
    } else if (j < 0) {
      const s = -j < mv ? -j : mv;
      st.jr[i] = j + s;
      st.hue[i] = (st.hue[i] - (s << 8)) >>> 0;
    }
  }
  st.fl -= d;
  if (st.fl <= 0) {
    st.fl += rndBig(20000000, 45000000);
    const i = rndSmall(0, L);
    const mag = rndSmall(64, 161) << 16;
    st.jr[i] = rnd32() & 1 ? mag : -mag;
  }
  for (let k = 0; k < GH; k++) if (st.gt[k] < GHOST) st.gt[k] += us;
  for (let i = 0; i < st.n; i++) {
    if (st.age[i] < 1 << 30) st.age[i] += us;
    if (st.die[i] > 0) {
      st.die[i] -= us;
      if (st.die[i] <= 0) {
        const g = st.gi;
        st.gi = (g + 1) & (GH - 1);
        st.gx[g] = st.x[i];
        st.gy[g] = st.y[i];
        st.gm[g] = st.m[i];
        st.gt[g] = 0;
        respawn(st, i);
      }
    }
  }
  while (st.n > st.nT) st.n--;
  while (st.n < st.nT) {
    const i = st.n;
    respawn(st, i);
    st.n++;
  }
  st.sk -= us;
  if (st.sk <= 0) {
    st.sk += ((Math.floor(12600000 / st.n) >> 4) * st.hunt) >> 8;
    strike(st);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  const k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  const k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
  st.gain = k1 >= 0 ? 4096 : 4096 + 2 * k1;
  st.hunt = k1 > 0 ? 4096 - (k1 >> 1) : 4096;
  st.nT = k2 <= 8192 ? 20 + ((k2 * 32) >> 12) : 84 + (((k2 - 8192) * 28) >> 12);
  st.mul = EXP[128 - (k3 >> 6)];
  st.flow = k4;
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    for (let k = 0; k < 4800; k++) step(st, 50000);
    for (let k = 0; k < GH; k++) st.gt[k] = GHOST;
  }
  step(st, us);
}

// rows y0, y0 + ys, ... of the glass, lit through the exposure
function glassRows(st, y0, ys) {
  const ex = st.ex >> 8;
  for (let y = y0; y < H; y += ys) {
    for (let i = 0; i < L; i++) {
      const dy = y * 16 + 8 - LY[i];
      DY2[i] = dy * dy;
    }
    let rs = 0;
    for (let x = 0; x < W; x++) {
      let b1 = 1 << 30;
      let b2 = 1 << 30;
      let i1 = 0;
      let i2 = 0;
      for (let i = 0; i < L; i++) {
        const d = DX2[i * W + x] + DY2[i];
        if (d < b1) {
          b2 = b1;
          i2 = i1;
          b1 = d;
          i1 = i;
        } else if (d < b2) {
          b2 = d;
          i2 = i;
        }
      }
      const gl = glowOf(b1, b2, i1, i2);
      rs += (CM[i1] * gl) >> 8;
      let ge = (gl * ex) >> 8;
      if (ge > 255) ge = 255;
      const p = y * W + x;
      LB[p] = ge;
      PI[p] = i1;
      QR[p] = (CR[i1] * ge) >> 8;
      QG[p] = (CG[i1] * ge) >> 8;
      QB[p] = (CB[i1] * ge) >> 8;
    }
    ROWS[y] = rs;
  }
}

// a pane in a swing turns faster than the quarter redraw keeps up with, and its rows would stripe,
// so its LEDs take the lamp's new colour every frame under the light they already have
function swingPanes(st) {
  for (let i = 0; i < L; i++) {
    if (st.jr[i] === 0) continue;
    const r = CR[i];
    const g = CG[i];
    const b = CB[i];
    for (let p = 0; p < NPX; p++) {
      if (PI[p] !== i) continue;
      const ge = LB[p];
      QR[p] = (r * ge) >> 8;
      QG[p] = (g * ge) >> 8;
      QB[p] = (b * ge) >> 8;
    }
  }
}

// the exposure follows the glass's mean level over about four seconds, between 0.8 and 1.3, so a
// window gone deep is lit a little more and one gone bright a little less
function expose(st, first) {
  let t = 0;
  for (let y = 0; y < H; y++) t += ROWS[y];
  let m = t >> 13;
  if (m < 16) m = 16;
  let e = Math.floor((LEVEL * 256) / m);
  if (e < 205) e = 205;
  else if (e > 333) e = 333;
  if (first) st.ex = e << 8;
  else st.ex += ((e << 8) - st.ex) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  lamps(st);
  for (let i = 0; i < L; i++)
    for (let x = 0; x < W; x++) {
      const dx = x * 16 + 8 - LX[i];
      DX2[i * W + x] = dx * dx;
    }
  // the glass, every fourth row, or all of it the first time, measured once to set the exposure
  // and drawn again with it
  if (!st.full) {
    st.full = true;
    glassRows(st, 0, 1);
    expose(st, true);
    glassRows(st, 0, 1);
  } else {
    glassRows(st, st.fc & 3, 4);
    expose(st, false);
    swingPanes(st);
  }
  st.fc++;
  RB.set(QR);
  GB.set(QG);
  BB.set(QB);
  // the patches, their pigment lit by the same glass, a little darker at the rim
  for (let i = 0; i < st.n; i++) {
    const fade = st.age[i] >> 12 > 256 ? 256 : st.age[i] >> 12;
    const cx = st.x[i];
    const cy = st.y[i];
    const m = st.m[i];
    const mo = m * MS * MS;
    const hx = MHX[m];
    const hy = MHY[m];
    for (let v = -hy; v <= hy; v++) {
      const y = cy + v;
      if (y < 0 || y >= H) continue;
      for (let u = -hx; u <= hx; u++) {
        const x = cx + u;
        if (x < 0 || x >= W) continue;
        const k = mo + (v + 7) * MS + (u + 7);
        const cov = (MCOV[k] * fade) >> 8;
        if (cov === 0) continue;
        const p = y * W + x;
        const gl = (LB[p] * (256 - ((MRIM[k] * 115) >> 8))) >> 8;
        const sr = (st.r[i] * gl) >> 8;
        const sg = (st.g[i] * gl) >> 8;
        const sb = (st.b[i] * gl) >> 8;
        RB[p] += ((sr - RB[p]) * cov) >> 8;
        GB[p] += ((sg - GB[p]) * cov) >> 8;
        BB[p] += ((sb - BB[p]) * cov) >> 8;
      }
    }
  }
  // the bird's eye closing on a patch
  for (let i = 0; i < st.n; i++) {
    if (st.die[i] <= 0) continue;
    const q = st.die[i] >> 12; // 128 .. 0
    const rr = 48 + ((q * 7) >> 3);
    const br = 160 + (((128 - q) * 3) >> 2);
    const cx = st.x[i];
    const cy = st.y[i];
    for (let v = -11; v <= 11; v++) {
      const y = cy + v;
      if (y < 0 || y >= H) continue;
      for (let u = -11; u <= 11; u++) {
        const x = cx + u;
        if (x < 0 || x >= W) continue;
        const dd = rsqrt(u * u * 256 + v * v * 256);
        let e = dd - rr;
        if (e < 0) e = -e;
        if (e >= 24) continue;
        const a = (((24 - e) * br) * 2731) >> 16;
        const p = y * W + x;
        RB[p] += ((255 - RB[p]) * a) >> 8;
        GB[p] += ((250 - GB[p]) * a) >> 8;
        BB[p] += ((235 - BB[p]) * a) >> 8;
      }
    }
  }
  // what is left of a patch just taken: a white shape that fades
  for (let g = 0; g < GH; g++) {
    if (st.gt[g] >= GHOST) continue;
    const a = 256 - (st.gt[g] >> 10);
    const cx = st.gx[g];
    const cy = st.gy[g];
    const m = st.gm[g];
    const mo = m * MS * MS;
    const hx = MHX[m];
    const hy = MHY[m];
    for (let v = -hy; v <= hy; v++) {
      const y = cy + v;
      if (y < 0 || y >= H) continue;
      for (let u = -hx; u <= hx; u++) {
        const x = cx + u;
        if (x < 0 || x >= W) continue;
        const c = (MCOV[mo + (v + 7) * MS + (u + 7)] * a) >> 8;
        if (c === 0) continue;
        const p = y * W + x;
        RB[p] += ((255 - RB[p]) * c) >> 8;
        GB[p] += ((250 - GB[p]) * c) >> 8;
        BB[p] += ((235 - BB[p]) * c) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, RB[p], GB[p], BB[p]);
    }
}
