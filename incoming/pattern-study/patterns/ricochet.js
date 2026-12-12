// ===== Patternflow pattern =====
// Title:   Ricochet
// Family:  tintbounce
// Idea:    One white lamp wanders among standing panes of coloured glass, each partly silvered, so the light that goes through a pane lights its shadow in the pane's colour and the light it throws back goes on as a beam of that colour; light that has crossed two panes carries both colours multiplied, deepening where they agree and dying where they are opposite, while the panes turn and now and then one swings half round and sweeps its beam across the room.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 432; interreflection, the light surfaces throw on to each other as radiosity counts it (Goral, Torrance, Greenberg and Battaile, 1984), drawn here as ray optics with mirror images of the lamp
// Round:   432
// ===============================
// @matrix 64x128
// @knobs Silver=-1..1, Mirrors=0..3, Height=-1..1, Hues=-1..1
//
// Knob 1: Silver. How much of each pane is mirror: bare coloured glass at -1, where the lamp's light goes through and every shadow is lit in the colour of the pane that throws it, and two shadows that cross are lit in both colours multiplied; a full mirror at 1, where the shadows are black and every lit face throws a beam that can strike a second mirror and go on in both colours; half of each at 0.
// Knob 2: Mirrors. How many stand in the room: 2 at 0, 6 at 2 and 8 at 3, one more every half step.
// Knob 3: Height. How high the lamp hangs over panes of a fixed height: low at -1, where shadows and beams run to the walls, high at 1, where they shrink to short pools beside each pane and the lamp lights the floor wide.
// Knob 4: Hues. How far round the colour wheel the panes' colours spread: all one hue at -1, so light through or off two panes deepens, half the wheel at 0, the whole wheel at 1, so most of it dies where it crosses a second pane.
// Buttons: none.

const W = 64;
const H = 128;
const MAXM = 8; // mirrors simulated; the first n stand in the room
const MAXB = 8; // first beams, the brightest
const MAX2 = 4; // second beams, the brightest
const MAXO = 4; // occluders a beam checks

// sine in Q14, 1024 steps a turn, from a Taylor series in Q24 integers (Trichrome's builder), so the
// twin builds the same table to the last bit
const SIN = new Int32Array(1025);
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
  SIN[1024] = SIN[0];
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

// a lamp's light on the floor at distance d, 4096 under it, falling as (1 + d^2/h^2)^-0.75, softer than
// a bare bulb so a beam still reaches across the room; indexed by 64 d^2/h^2. r^0.75 is r over its
// fourth root, and the fourth root is two integer square roots
const FALL = new Int32Array(4096);
for (let i = 0; i < 4096; i++) {
  const r = 64 + i;
  const s1 = isqrt(r << 16); // 256 r^(1/2)
  const s4 = isqrt(s1 << 16); // 4096 r^(1/4)
  FALL[i] = Math.floor((23170 * s4) / (1024 * r));
}

// the lamp's own light on the floor, warm white, at the exposure the tone curve reads: 11/16 of the
// falloff, times 3/8, in red, green and blue
const DR = new Int32Array(4096);
const DG = new Int32Array(4096);
const DB = new Int32Array(4096);
for (let i = 0; i < 4096; i++) {
  const d = (FALL[i] * 33) >> 7;
  DR[i] = d;
  DG[i] = (d * 236) >> 8;
  DB[i] = (d * 206) >> 8;
}

// the panel's response to light: 255 (1 - e^(-i/1024)), the exponential by an integer recurrence
const TONE = new Uint8Array(4096);
{
  let v = 16777216;
  for (let i = 0; i < 4096; i++) {
    TONE[i] = Math.floor((255 * (16777216 - v) + 8388608) / 16777216);
    v = Math.floor((v * 16760841) / 16777216); // e^(-1/1024) in Q24
  }
}

// whole square roots up to 34, for the lamp's disc
const SQ = new Uint8Array(1156);
for (let i = 0; i < 1156; i++) SQ[i] = isqrt(i);

// smoothstep in Q12 over 256 steps
const SS = new Int32Array(257);
for (let i = 0; i <= 256; i++) SS[i] = Math.floor(((3 * i * i * 256 - 2 * i * i * i) * 4096) / 16777216);

// 256 * 4^((i - 64)/64) for i = 0..128, by integer steps
const EXP4 = new Int32Array(129);
{
  let up = 1 << 24;
  let dn = 1 << 24;
  EXP4[64] = 256;
  for (let i = 1; i <= 64; i++) {
    up = Math.floor((up * 67001) / 65536); // times 4^(1/64)
    dn = Math.floor((dn * 65536) / 67001);
    EXP4[64 + i] = (up + 32768) >> 16;
    EXP4[64 - i] = (dn + 32768) >> 16;
  }
}

// the glass: a wheel of 256 saturated colours, each the share of red, green and blue a face throws back
const STOPS = [
  [255, 36, 36], // red
  [255, 140, 16], // amber
  [210, 236, 24], // lime
  [36, 232, 72], // green
  [16, 214, 206], // teal
  [36, 104, 255], // blue
  [150, 48, 255], // violet
  [255, 36, 176], // magenta
];
const HR = new Int32Array(256);
const HG = new Int32Array(256);
const HB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const s = i >> 5;
  const f = i & 31;
  const a = STOPS[s];
  const b = STOPS[(s + 1) & 7];
  HR[i] = a[0] + (((b[0] - a[0]) * f) >> 5);
  HG[i] = a[1] + (((b[1] - a[1]) * f) >> 5);
  HB[i] = a[2] + (((b[2] - a[2]) * f) >> 5);
}

function rnd32() {
  return Math.floor(Math.random() * 4294967296);
}
// a + a share of (b - a), from one draw: floor(r (b - a) / 2^32) in two halves, so no product
// passes 2^53 and the twin's 64-bit product gives the same
function rndIn(a, b) {
  const r = rnd32();
  const span = b - a;
  const lo = Math.floor(((r & 65535) * span) / 65536);
  return a + Math.floor(((r >>> 16) * span + lo) / 65536);
}
// a mirror image of the lamp kept within 1536 LEDs of the corner, so every sum stays in 32 bits
function clampV(v) {
  return v < -24576 ? -24576 : v > 24576 ? 24576 : v;
}
// floor(a b / 2^16), exact for |a b| < 2^53
function m16(a, b) {
  return Math.floor((a * b) / 65536);
}

const SEC = 1000000;

function newState() {
  const st = {
    t: 0,
    lx: rndIn(16, 48) << 16,
    ly: rndIn(30, 98) << 16,
    lvx: 0,
    lvy: 0,
    ltx: 0,
    lty: 0,
    lnext: 0,
    cx: new Int32Array(MAXM),
    cy: new Int32Array(MAXM),
    vx: new Int32Array(MAXM),
    vy: new Int32Array(MAXM),
    tx: new Int32Array(MAXM),
    ty: new Int32Array(MAXM),
    next: new Int32Array(MAXM),
    ang: new Int32Array(MAXM), // 2^24 a turn
    w: new Int32Array(MAXM), // 2^24 a turn, per second
    wt: new Int32Array(MAXM),
    wnext: new Int32Array(MAXM),
    len: new Int32Array(MAXM), // half length, 1/16 LED
    off: new Int32Array(MAXM), // place on the colour wheel
    sw: -1, // mirror swinging, or -1
    s0: 0,
    sd: 1,
    sdir: 1,
    snext: 0,
    hue: 0, // 2^16 a step of the wheel
    n: 6,
    silver: 2048,
    rho: 256,
    hq: 224,
    spread: 2048,
    turn: 0,
    warm: false,
  };
  st.ltx = st.lx;
  st.lty = st.ly;
  st.lnext = rndIn(4 * SEC, 9 * SEC);
  for (let i = 0; i < MAXM; i++) {
    // a loose grid, five rows of two, jittered
    const gx = (i & 1) === 0 ? 18 : 46;
    const gy = 16 + (i >> 1) * 24;
    st.cx[i] = (gx + rndIn(0, 9) - 4) << 16;
    st.cy[i] = (gy + rndIn(0, 9) - 4) << 16;
    st.tx[i] = st.cx[i];
    st.ty[i] = st.cy[i];
    st.next[i] = rndIn(2 * SEC, 20 * SEC);
    st.ang[i] = rnd32() & 16777215;
    st.wt[i] = rndIn(0, 2 * 400000) - 400000;
    st.w[i] = st.wt[i];
    st.wnext[i] = rndIn(3 * SEC, 12 * SEC);
    st.len[i] = rndIn(7 * 16, 13 * 16);
    st.off[i] = (i * 101 + rndIn(0, 24)) & 255;
  }
  st.snext = rndIn(10 * SEC, 22 * SEC);
  return st;
}

// signed time from a to b on the wrapping microsecond clock
function due(t, at) {
  return ((t - at) | 0) >= 0;
}

function step(st, us) {
  st.t = (st.t + us) | 0;
  const t = st.t;
  const dts = Math.floor((us * 65536) / SEC); // seconds, Q16
  const n = st.n;
  // the lamp: a new place to drift to every 7 to 16 s
  if (due(t, st.lnext)) {
    st.ltx = rndIn(8 << 4, 56 << 4) << 12;
    st.lty = rndIn(12 << 4, 116 << 4) << 12;
    st.lnext = (t + rndIn(7 * SEC, 16 * SEC)) | 0;
  }
  let ax = m16(st.ltx - st.lx, 5243) - m16(st.lvx, 32768);
  let ay = m16(st.lty - st.ly, 5243) - m16(st.lvy, 32768);
  // it keeps off the mirrors' faces
  const LXq = st.lx >> 12;
  const LYq = st.ly >> 12;
  for (let i = 0; i < n; i++) {
    const ai = (st.ang[i] >> 14) & 1023;
    const ux = SIN[(ai + 256) & 1023];
    const uy = SIN[ai];
    const px = LXq - (st.cx[i] >> 12);
    const py = LYq - (st.cy[i] >> 12);
    const along = (px * ux + py * uy) >> 14;
    const d = (px * -uy + py * ux) >> 14;
    if (along > st.len[i] + 32 || along < -st.len[i] - 32) continue;
    const ad = d < 0 ? -d : d;
    if (ad >= 96) continue;
    const push = 96 - ad;
    const sg = d < 0 ? -1 : 1;
    ax += (sg * push * -uy * 3) >> 3;
    ay += (sg * push * ux * 3) >> 3;
  }
  st.lvx += m16(ax, dts);
  st.lvy += m16(ay, dts);
  st.lx += m16(st.lvx, dts);
  st.ly += m16(st.lvy, dts);
  // the mirrors drift more slowly to new places and turn
  for (let i = 0; i < MAXM; i++) {
    if (due(t, st.next[i])) {
      st.tx[i] = rndIn(10 << 4, 54 << 4) << 12;
      st.ty[i] = rndIn(14 << 4, 114 << 4) << 12;
      st.next[i] = (t + rndIn(12 * SEC, 30 * SEC)) | 0;
    }
    if (due(t, st.wnext[i])) {
      const r = rndIn(0, 4);
      st.wt[i] = r === 0 ? 0 : rndIn(0, 2 * 520000) - 520000;
      st.wnext[i] = (t + rndIn(5 * SEC, 14 * SEC)) | 0;
    }
    let mx = m16(st.tx[i] - st.cx[i], 1311) - m16(st.vx[i], 22938);
    let my = m16(st.ty[i] - st.cy[i], 1311) - m16(st.vy[i], 22938);
    if (i < n) {
      // standing mirrors keep apart
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const dx = (st.cx[i] - st.cx[j]) >> 8; // 1/256 LED
        const dy = (st.cy[i] - st.cy[j]) >> 8;
        const want = ((st.len[i] + st.len[j]) * 12 + 48 * 16) >> 0; // 1/256 LED: 3/4 of both lengths and 3 LEDs
        if (dx > want || dx < -want || dy > want || dy < -want) continue;
        const d = isqrt(dx * dx + dy * dy);
        if (d >= want) continue;
        const o = want - d;
        const dd = d < 16 ? 16 : d;
        mx += Math.floor((o * 512 * Math.trunc((dx * 4096) / dd)) / 4096);
        my += Math.floor((o * 512 * Math.trunc((dy * 4096) / dd)) / 4096);
      }
    }
    st.vx[i] += m16(mx, dts);
    st.vy[i] += m16(my, dts);
    st.cx[i] += m16(st.vx[i], dts);
    st.cy[i] += m16(st.vy[i], dts);
    st.w[i] += m16(m16(st.wt[i] - st.w[i], 39322), dts);
    st.ang[i] = (st.ang[i] + m16(st.w[i], dts)) & 16777215;
  }
  // now and then one swings half round
  if (st.sw >= 0) {
    if (due(t, (st.s0 + st.sd) | 0)) {
      st.ang[st.sw] = (st.ang[st.sw] + st.sdir * 8388608) & 16777215;
      st.sw = -1;
    }
  } else if (due(t, st.snext)) {
    st.sw = rndIn(0, n);
    st.s0 = t;
    st.sd = rndIn(1600000, 2600000);
    st.sdir = rndIn(0, 2) === 0 ? -1 : 1;
    st.snext = (t + rndIn(14 * SEC, 34 * SEC)) | 0;
  }
  st.hue = (st.hue + m16(26214, dts)) & 16777215; // 0.4 of a step a second
}

// the swing's share of half a turn, 2^24 a turn
function swingOff(st, i) {
  if (st.sw !== i) return 0;
  let s = Math.trunc((((st.t - st.s0) | 0) * 256) / st.sd);
  if (s < 0) s = 0;
  if (s > 256) s = 256;
  return st.sdir * SS[s] * 2048;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  const k2 = Math.max(0, Math.min(12288, Math.floor(kv[1] * 4096)));
  const k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  const k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
  st.silver = (k1 + 4096) >> 1;
  st.n = 2 + ((k2 + 1024) >> 11);
  st.rho = (256 * EXP4[64 - (k3 >> 7)]) >> 8;
  st.hq = (320 * EXP4[64 + (k3 >> 7)]) >> 8;
  st.spread = (k4 + 4096) >> 1;
  st.turn = k4 >> 6;
  let us = Math.round(dt * 1e6);
  if (us > 50000) us = 50000;
  if (!st.warm) {
    st.warm = true;
    for (let k = 0; k < 600; k++) step(st, 33333);
  }
  step(st, us);
}

// ---- the frame ----

// the beams' light in Q12 (4096 for the floor right under the lamp), added with a ceiling at
// 65535 so the device can keep it in 16 bits; after the tone curve the same buffers hold the
// frame's 0..255. TR, TG and TB are what reaches the floor of the lamp's own light, 255 for all of
// it, multiplied down by every pane in the way
const LR = new Uint16Array(W * H);
const LG = new Uint16Array(W * H);
const LB = new Uint16Array(W * H);
const TR = new Uint8Array(W * H);
const TG = new Uint8Array(W * H);
const TB = new Uint8Array(W * H);
function add16(buf, p, v) {
  const s = buf[p] + v;
  buf[p] = s > 65535 ? 65535 : s;
}

// per mirror this frame (1/16 LED, Q14 directions)
const MCX = new Int32Array(MAXM);
const MCY = new Int32Array(MAXM);
const MUX = new Int32Array(MAXM);
const MUY = new Int32Array(MAXM);
const MAX_ = new Int32Array(MAXM);
const MAY = new Int32Array(MAXM);
const MBX = new Int32Array(MAXM);
const MBY = new Int32Array(MAXM);
const MD = new Int32Array(MAXM); // the lamp's signed distance from the mirror's line
const ME = new Int32Array(MAXM); // light on the struck face, Q12
const MLIT = new Int32Array(MAXM); // lit share of the face, Q12
const MHUE = new Int32Array(MAXM);
const OPR = new Int32Array(MAXM); // how much of each channel a pane stops, 0..256
const OPG = new Int32Array(MAXM);
const OPB = new Int32Array(MAXM);

// half-planes: a x + b y + c >= 0, (a, b) a Q14 unit normal, x and y in 1/16 LED, and the shift that
// turns the value into coverage (10 for a one-LED edge, 12 for four)
const HP = 7;
function region() {
  return {
    n: 0,
    a: new Int32Array(HP),
    b: new Int32Array(HP),
    c: new Int32Array(HP),
    s: new Int32Array(HP),
    hw: new Int32Array(HP), // where the coverage is whole
    tp: new Int32Array(HP), // where it starts
    y0: 0,
    y1: -1,
  };
}
function hpAdd(r, a, b, c, s) {
  const k = r.n++;
  r.a[k] = a;
  r.b[k] = b;
  r.c[k] = c;
  r.s[k] = s;
}
// the side of the line from (px, py) to (qx, qy) that holds (ix, iy); false if the two points meet
function hpThrough(r, px, py, qx, qy, ix, iy, s) {
  const dx = qx - px;
  const dy = qy - py;
  const len = isqrt(dx * dx + dy * dy);
  if (len === 0) return false;
  let a = Math.trunc((-dy * 16384) / len);
  let b = Math.trunc((dx * 16384) / len);
  let c = -(a * px + b * py);
  if (a * ix + b * iy + c < 0) {
    a = -a;
    b = -b;
    c = -c;
  }
  hpAdd(r, a, b, c, s);
  return true;
}
// sg (n . (p - C)) - off >= 0 for a mirror's normal n and centre C
function hpSide(r, i, sg, off, s) {
  const nx = -MUY[i];
  const ny = MUX[i];
  hpAdd(r, sg * nx, sg * ny, -sg * (nx * MCX[i] + ny * MCY[i]) - off * 16384, s);
}

// the part [lo, hi] (Q12) of the segment p0-p1 inside a region, or lo >= hi
const CLIP = new Int32Array(2);
function clip(r, p0x, p0y, p1x, p1y) {
  let lo = 0;
  let hi = 4096;
  for (let k = 0; k < r.n; k++) {
    const e0 = r.a[k] * p0x + r.b[k] * p0y + r.c[k];
    const e1 = r.a[k] * p1x + r.b[k] * p1y + r.c[k];
    if (e0 >= 0 && e1 >= 0) continue;
    if (e0 < 0 && e1 < 0) {
      lo = 1;
      hi = 0;
      break;
    }
    const tc = Math.trunc((e0 * 4096) / (e0 - e1));
    if (e0 < 0) {
      if (tc > lo) lo = tc;
    } else if (tc < hi) hi = tc;
  }
  CLIP[0] = lo;
  CLIP[1] = hi;
}

// the shadow mirror k throws from a light at (sx, sy), whose signed distance from k's line is sd
function shadowOf(r, k, sx, sy, sd, rho) {
  r.n = 0;
  const sg = sd < 0 ? -1 : 1;
  const ad = sd < 0 ? -sd : sd;
  hpSide(r, k, -sg, 0, 10);
  const reach = (ad * rho) >> 8;
  if (reach < 4096) hpSide(r, k, sg, -reach, 12);
  if (!hpThrough(r, sx, sy, MAX_[k], MAY[k], MBX[k], MBY[k], 10)) return false;
  if (!hpThrough(r, sx, sy, MBX[k], MBY[k], MAX_[k], MAY[k], 10)) return false;
  return true;
}

function sideOf(i, x, y) {
  return (-MUY[i] * (x - MCX[i]) + MUX[i] * (y - MCY[i])) >> 14;
}

// beams: a mirror image of the lamp, the region its light reaches, the glass it went through
function beam() {
  return { r: region(), vx: 0, vy: 0, m: 0, sg: 0, cr: 0, cg: 0, cb: 0, wt: 0, no: 0, oc: [region(), region(), region(), region()], ok: new Int32Array(MAXO), q0x: 0, q0y: 0, q1x: 0, q1y: 0 };
}
const B1 = [];
for (let i = 0; i < MAXB; i++) B1.push(beam());
const B2 = [];
for (let i = 0; i < MAX2 + 1; i++) B2.push(beam());
const FCAND = []; // first-beam candidates: [energy, mirror, piece]
for (let i = 0; i < MAXM * 4; i++) FCAND.push(new Int32Array(3));
const CAND = []; // second-beam candidates: [energy, first beam, mirror, lo, hi]
for (let i = 0; i < MAXB * MAXM; i++) CAND.push(new Int32Array(5));
const TMP = region();
const LIT = new Int32Array(8); // lit pieces of a face, pairs in Q12
const KEEP = new Int32Array(8);
const PC = new Int32Array(MAXM); // lit pieces of each mirror this frame
const PIECE = new Int32Array(MAXM * 8);

function subtract(cnt, b0, b1) {
  // LIT holds cnt pieces; take [b0, b1] out of them
  let out = 0;
  const keep = KEEP;
  for (let p = 0; p < cnt; p++) {
    const a0 = LIT[2 * p];
    const a1 = LIT[2 * p + 1];
    if (b1 <= a0 || b0 >= a1) {
      if (out < 4) {
        keep[2 * out] = a0;
        keep[2 * out + 1] = a1;
        out++;
      }
      continue;
    }
    if (b0 > a0 && out < 4) {
      keep[2 * out] = a0;
      keep[2 * out + 1] = b0;
      out++;
    }
    if (b1 < a1 && out < 4) {
      keep[2 * out] = b1;
      keep[2 * out + 1] = a1;
      out++;
    }
  }
  for (let p = 0; p < 2 * out; p++) LIT[p] = keep[p];
  return out;
}

// the falloff index for a squared distance (1/256 LED^2) from a light of height hq (1/16 LED)
function fallIdx(d2, q2, lim) {
  return d2 >= lim ? 4095 : (d2 * q2) >> 16;
}

// occluders of a beam: mirrors on its lit side that cross its wedge, as shadows from its image
function occluders(bm, skip, sgs, ms) {
  bm.no = 0;
  for (let k = 0; k < ms; k++) {
    if (k === skip || bm.no >= MAXO) continue;
    // wholly on the beam's side of the mirror it left
    if (sgs * sideOf(bm.m, MAX_[k], MAY[k]) < 0 || sgs * sideOf(bm.m, MBX[k], MBY[k]) < 0) continue;
    clip(bm.r, MAX_[k], MAY[k], MBX[k], MBY[k]);
    if (CLIP[0] >= CLIP[1]) continue;
    const sd = sideOf(k, bm.vx, bm.vy);
    if (sd === 0) continue;
    if (shadowOf(bm.oc[bm.no], k, bm.vx, bm.vy, sd, RHO)) {
      bm.ok[bm.no] = k;
      bm.no++;
    }
  }
}

let RHO = 384;

// Where to look. A region's rows, and each row's span, are found in floating point and widened by
// an LED or two; the LEDs inside are then measured in integers, and an LED a span leaves out has no
// light from that region, so the device's float32 finds the same picture as these doubles. A span
// also has an inside, where every edge is a full LED away, and an LED there is covered without
// measuring.
const PX = new Float64Array(24);
const PY = new Float64Array(24);
const QX = new Float64Array(24);
const QY = new Float64Array(24);
function bounds(r) {
  for (let k = 0; k < r.n; k++) {
    const hw = 1 << (r.s[k] + 7);
    r.hw[k] = hw;
    r.tp[k] = (1 << r.s[k]) - hw;
  }
  let m = 4;
  PX[0] = -32;
  PY[0] = -32;
  PX[1] = W * 16 + 32;
  PY[1] = -32;
  PX[2] = W * 16 + 32;
  PY[2] = H * 16 + 32;
  PX[3] = -32;
  PY[3] = H * 16 + 32;
  for (let k = 0; k < r.n && m > 0; k++) {
    // the half-plane moved out by one LED past where its coverage starts
    const a = r.a[k];
    const b = r.b[k];
    const c = r.c[k] + (1 << (r.s[k] + 7)) + 262144;
    let q = 0;
    for (let i = 0; i < m; i++) {
      const j = i + 1 === m ? 0 : i + 1;
      const fi = a * PX[i] + b * PY[i] + c;
      const fj = a * PX[j] + b * PY[j] + c;
      if (fi >= 0) {
        QX[q] = PX[i];
        QY[q] = PY[i];
        q++;
      }
      if (fi >= 0 !== fj >= 0) {
        const t = fi / (fi - fj);
        QX[q] = PX[i] + (PX[j] - PX[i]) * t;
        QY[q] = PY[i] + (PY[j] - PY[i]) * t;
        q++;
      }
    }
    for (let i = 0; i < q; i++) {
      PX[i] = QX[i];
      PY[i] = QY[i];
    }
    m = q;
  }
  if (m === 0) {
    r.y0 = 1;
    r.y1 = 0;
    return;
  }
  let lo = PY[0];
  let hi = PY[0];
  for (let i = 1; i < m; i++) {
    if (PY[i] < lo) lo = PY[i];
    if (PY[i] > hi) hi = PY[i];
  }
  let y0 = Math.floor((lo - 8) / 16) - 1;
  let y1 = Math.floor((hi - 8) / 16) + 2;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  r.y0 = y0;
  r.y1 = y1;
}

// A region walked down its rows. On the row at Y an edge's coverage starts where e >= tp and is
// whole where e >= hw, that is 16 a x >= t - 8 a - b Y - c: for x >= ceil(G / D) where the edge
// faces right and x <= floor(G / D) where it faces left, with D = 16 |a| and G stepping by the same
// amount each row (a ceiling is the floor of G + D - 1). G / D is kept as a quotient and a
// remainder, so a row costs a few adds and the spans are exact. SP[0..1] gets the LEDs a row's
// region lights, SP[2..3] those it covers whole.
const SP = new Int32Array(4);
function walker() {
  return {
    nr: 0, // edges facing right, then left, then level, in K
    nl: 0,
    nz: 0,
    K: new Int32Array(HP),
    D: new Int32Array(HP),
    qs: new Int32Array(HP),
    rs: new Int32Array(HP),
    qp: new Int32Array(HP),
    rp: new Int32Array(HP),
    qi: new Int32Array(HP),
    ri: new Int32Array(HP),
  };
}
const WB = walker();
const WO = [walker(), walker(), walker(), walker()];
function walkFrom(w, r, y) {
  const Y = y * 16 + 8;
  let nr = 0;
  let nl = 0;
  let nz = 0;
  for (let k = 0; k < r.n; k++) {
    const a = r.a[k];
    if (a > 0) nr++;
    else if (a < 0) nl++;
    else nz++;
  }
  w.nr = nr;
  w.nl = nl;
  w.nz = nz;
  let jr = 0;
  let jl = nr;
  let jz = nr + nl;
  for (let k = 0; k < r.n; k++) {
    const a = r.a[k];
    const b = r.b[k];
    let j;
    if (a === 0) {
      // a level edge: e itself, stepped by 16 b a row
      j = jz++;
      w.K[j] = k;
      w.qp[j] = b * Y + r.c[k];
      w.qs[j] = b * 16;
      continue;
    }
    const sg = a > 0 ? 1 : -1;
    const D = 16 * a * sg;
    const base = -8 * a - b * Y - r.c[k];
    let gp = sg * (r.tp[k] + base);
    let gi = sg * (r.hw[k] + base);
    if (a > 0) {
      j = jr++;
      gp += D - 1;
      gi += D - 1;
    } else j = jl++;
    const st = -16 * b * sg;
    w.K[j] = k;
    w.D[j] = D;
    let q = Math.floor(gp / D);
    w.qp[j] = q;
    w.rp[j] = gp - q * D;
    q = Math.floor(gi / D);
    w.qi[j] = q;
    w.ri[j] = gi - q * D;
    q = Math.floor(st / D);
    w.qs[j] = q;
    w.rs[j] = st - q * D;
  }
}
// one quotient and remainder on by a row: the remainder carries into the quotient at D
function stepQ(w, j, D) {
  let rn = w.rp[j] + w.rs[j];
  let c = rn >= D ? 1 : 0;
  w.rp[j] = rn - D * c;
  w.qp[j] += w.qs[j] + c;
  rn = w.ri[j] + w.rs[j];
  c = rn >= D ? 1 : 0;
  w.ri[j] = rn - D * c;
  w.qi[j] += w.qs[j] + c;
}
// this row's span into SP, and the walk on to the next row
function walkRow(w, r) {
  let x0 = 0;
  let x1 = W - 1;
  let i0 = 0;
  let i1 = W - 1;
  const nr = w.nr;
  const nrl = nr + w.nl;
  for (let j = 0; j < nr; j++) {
    const f = w.qp[j];
    const g = w.qi[j];
    if (f > x0) x0 = f;
    if (g > i0) i0 = g;
    stepQ(w, j, w.D[j]);
  }
  for (let j = nr; j < nrl; j++) {
    const f = w.qp[j];
    const g = w.qi[j];
    if (f < x1) x1 = f;
    if (g < i1) i1 = g;
    stepQ(w, j, w.D[j]);
  }
  for (let j = nrl; j < nrl + w.nz; j++) {
    const k = w.K[j];
    const er = w.qp[j];
    w.qp[j] = er + w.qs[j];
    if (er < r.tp[k]) {
      x0 = 1;
      x1 = 0;
    } else if (er < r.hw[k]) {
      i0 = 1;
      i1 = 0;
    }
  }
  SP[0] = x0;
  SP[1] = x1;
  SP[2] = i0;
  SP[3] = i1;
}

// a region's coverage of the LEDs xa..xb on the row at Y into cv[off + x], each edge stepped along
// the row by adding
const EK = new Int32Array(HP);
const DK = new Int32Array(HP);
function edges(r, Y, xa, xb, cv, off) {
  if (xa > xb) return;
  const n = r.n;
  const X = xa * 16 + 8;
  for (let k = 0; k < n; k++) {
    EK[k] = r.a[k] * X + r.b[k] * Y + r.c[k] + r.hw[k];
    DK[k] = r.a[k] * 16;
  }
  for (let x = xa; x <= xb; x++) {
    let cov = 256;
    for (let k = 0; k < n; k++) {
      const c = EK[k] >> r.s[k];
      EK[k] += DK[k];
      if (c < cov) cov = c < 0 ? 0 : c;
    }
    cv[off + x] = cov;
  }
}
// the coverage of a row's span: the whole-covered inside set to 256 and the edges measured
const CV = new Int32Array(W);
const OCV = new Int32Array(W * MAXO);
function rowCover(r, Y, x0, x1, i0, i1, cv, off) {
  if (i0 > i1 || i0 > x1 || i1 < x0) {
    edges(r, Y, x0, x1, cv, off);
    return;
  }
  const a = i0 > x0 ? i0 : x0;
  const b = i1 < x1 ? i1 : x1;
  edges(r, Y, x0, a - 1, cv, off);
  for (let x = a; x <= b; x++) cv[off + x] = 256;
  edges(r, Y, b + 1, x1, cv, off);
}

// the lamp's shadow behind pane k: what gets through is multiplied into TR, TG and TB
function shade(r, k) {
  const fr = 256 - OPR[k];
  const fg = 256 - OPG[k];
  const fb = 256 - OPB[k];
  walkFrom(WB, r, r.y0);
  for (let y = r.y0; y <= r.y1; y++) {
    const Y = y * 16 + 8;
    walkRow(WB, r);
    const x0 = SP[0];
    const x1 = SP[1];
    if (x0 > x1) continue;
    const i0 = SP[2];
    const i1 = SP[3];
    const row = y * W;
    rowCover(r, Y, x0, x1, i0, i1, CV, 0);
    for (let x = x0; x <= x1; x++) {
      const p = row + x;
      const cov = CV[x];
      if (cov >= 256) {
        TR[p] = (TR[p] * fr) >> 8;
        TG[p] = (TG[p] * fg) >> 8;
        TB[p] = (TB[p] * fb) >> 8;
        continue;
      }
      if (cov <= 0) continue;
      TR[p] = (TR[p] * (256 - ((cov * OPR[k]) >> 8))) >> 8;
      TG[p] = (TG[p] * (256 - ((cov * OPG[k]) >> 8))) >> 8;
      TB[p] = (TB[p] * (256 - ((cov * OPB[k]) >> 8))) >> 8;
    }
  }
}

// a beam's light into LR, LG and LB, through the panes in its way
const OA = new Int32Array(MAXO * 2); // the occluders on this row: where they meet the beam
const OI = new Int32Array(MAXO);
const ON = new Int32Array(MAXO); // the row each occluder's walk is on
function paint(bm, q2, lim) {
  const r = bm.r;
  const kr = (bm.wt * bm.cr) >> 8;
  const kg = (bm.wt * bm.cg) >> 8;
  const kb = (bm.wt * bm.cb) >> 8;
  walkFrom(WB, r, r.y0);
  for (let o = 0; o < bm.no; o++) ON[o] = -1;
  for (let y = r.y0; y <= r.y1; y++) {
    const Y = y * 16 + 8;
    walkRow(WB, r);
    const x0 = SP[0];
    const x1 = SP[1];
    if (x0 > x1) continue;
    const i0 = SP[2];
    const i1 = SP[3];
    const row = y * W;
    let no = 0;
    for (let o = 0; o < bm.no; o++) {
      const q = bm.oc[o];
      if (y < q.y0 || y > q.y1) continue;
      // an occluder's walk picks up again where a row of the beam's was skipped
      if (ON[o] !== y) walkFrom(WO[o], q, y);
      walkRow(WO[o], q);
      ON[o] = y + 1;
      if (SP[0] > SP[1] || SP[1] < x0 || SP[0] > x1) continue;
      // only where it meets the beam's own span
      const ox0 = SP[0] > x0 ? SP[0] : x0;
      const ox1 = SP[1] < x1 ? SP[1] : x1;
      OA[no * 2] = ox0;
      OA[no * 2 + 1] = ox1;
      rowCover(q, Y, ox0, ox1, SP[2], SP[3], OCV, no * W);
      OI[no] = o;
      no++;
    }
    const dy = Y - bm.vy;
    const dy2 = dy * dy;
    rowCover(r, Y, x0, x1, i0, i1, CV, 0);
    for (let x = x0; x <= x1; x++) {
      const X = x * 16 + 8;
      const cov = CV[x];
      if (cov <= 0) continue;
      let tr = 256;
      let tg = 256;
      let tb = 256;
      let hit = false;
      for (let o = 0; o < no; o++) {
        if (x < OA[o * 2] || x > OA[o * 2 + 1]) continue;
        const oc = OCV[o * W + x];
        if (oc <= 0) continue;
        const k = bm.ok[OI[o]];
        tr = (tr * (256 - ((oc * OPR[k]) >> 8))) >> 8;
        tg = (tg * (256 - ((oc * OPG[k]) >> 8))) >> 8;
        tb = (tb * (256 - ((oc * OPB[k]) >> 8))) >> 8;
        hit = true;
      }
      if (hit && tr + tg + tb === 0) continue;
      const p = row + x;
      const dx = X - bm.vx;
      const f = FALL[fallIdx(dx * dx + dy2, q2, lim)];
      const fc = (f * cov) >> 8;
      let lr = (fc * kr) >> 12;
      let lg = (fc * kg) >> 12;
      let lb = (fc * kb) >> 12;
      if (hit) {
        lr = (lr * tr) >> 8;
        lg = (lg * tg) >> 8;
        lb = (lb * tb) >> 8;
      }
      add16(LR, p, lr);
      add16(LG, p, lg);
      add16(LB, p, lb);
    }
  }
}

function beamPaint(bm, q2, lim) {
  bounds(bm.r);
  for (let o = 0; o < bm.no; o++) bounds(bm.oc[o]);
  paint(bm, q2, lim);
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  const n = st.n;
  RHO = st.rho;
  const LX = st.lx >> 12;
  const LY = st.ly >> 12;
  const hq = st.hq;
  const h2 = hq * hq;
  const q2 = Math.floor(4194304 / h2);
  const lim = 64 * h2;
  const base = (st.hue >> 16) & 255;
  // the mirrors as they stand this frame
  for (let i = 0; i < n; i++) {
    const a = (st.ang[i] + swingOff(st, i)) & 16777215;
    const ai = a >> 14;
    const fr = (a >> 4) & 1023;
    const s0 = SIN[ai & 1023];
    const s1 = SIN[(ai + 1) & 1023];
    const c0 = SIN[(ai + 256) & 1023];
    const c1 = SIN[(ai + 257) & 1023];
    const uy = s0 + (((s1 - s0) * fr) >> 10);
    const ux = c0 + (((c1 - c0) * fr) >> 10);
    MUX[i] = ux;
    MUY[i] = uy;
    MCX[i] = st.cx[i] >> 12;
    MCY[i] = st.cy[i] >> 12;
    const L = st.len[i];
    MAX_[i] = MCX[i] - ((ux * L) >> 14);
    MAY[i] = MCY[i] - ((uy * L) >> 14);
    MBX[i] = MCX[i] + ((ux * L) >> 14);
    MBY[i] = MCY[i] + ((uy * L) >> 14);
    MD[i] = sideOf(i, LX, LY);
    MHUE[i] = (base + st.turn + ((st.off[i] * st.spread) >> 12)) & 255;
  }
  // how much of each struck face the lamp sees, past the other mirrors
  for (let i = 0; i < n; i++) {
    let cnt = 1;
    LIT[0] = 0;
    LIT[1] = 4096;
    const ad = MD[i] < 0 ? -MD[i] : MD[i];
    PC[i] = 0;
    if (ad < 16) {
      MLIT[i] = 0;
      ME[i] = 0;
      continue;
    }
    for (let j = 0; j < n && cnt > 0; j++) {
      if (j === i) continue;
      const sd = MD[j];
      if (sd === 0) continue;
      if (!shadowOf(TMP, j, LX, LY, sd, st.rho)) continue;
      clip(TMP, MAX_[i], MAY[i], MBX[i], MBY[i]);
      if (CLIP[0] < CLIP[1]) cnt = subtract(cnt, CLIP[0], CLIP[1]);
    }
    let lit = 0;
    for (let p = 0; p < cnt; p++) lit += LIT[2 * p + 1] - LIT[2 * p];
    MLIT[i] = lit;
    const dx = LX - MCX[i];
    const dy = LY - MCY[i];
    const d2 = dx * dx + dy * dy;
    const d = isqrt(d2);
    const cs = Math.trunc((ad * 4096) / (d < 1 ? 1 : d));
    ME[i] = (FALL[fallIdx(d2, q2, lim)] * cs) >> 12;
    PC[i] = cnt;
    for (let p = 0; p < 2 * cnt; p++) PIECE[i * 8 + p] = LIT[p];
  }
  // first beams, from the brightest lit pieces
  let nb = 0;
  const gl = st.silver;
  let nf = 0;
  for (let i = 0; i < n && gl > 0; i++) {
    if (MLIT[i] <= 0) continue;
    for (let p = 0; p < PC[i]; p++) {
      const c = FCAND[nf++];
      c[0] = (ME[i] * (PIECE[i * 8 + 2 * p + 1] - PIECE[i * 8 + 2 * p])) >> 12;
      c[1] = i;
      c[2] = p;
    }
  }
  for (let k = 0; k < MAXB && k < nf; k++) {
    let bi = -1;
    let be = 0;
    for (let c = 0; c < nf; c++) {
      if (FCAND[c][0] > be) {
        be = FCAND[c][0];
        bi = c;
      }
    }
    if (bi < 0) break;
    FCAND[bi][0] = -1;
    const i = FCAND[bi][1];
    const p = FCAND[bi][2];
    const sd = MD[i];
    const sg = sd < 0 ? -1 : 1;
    const ad = sd * sg;
    const nx = -MUY[i];
    const ny = MUX[i];
    const vx = clampV(LX - ((2 * sd * nx) >> 14));
    const vy = clampV(LY - ((2 * sd * ny) >> 14));
    const hue = MHUE[i];
    const t0 = PIECE[i * 8 + 2 * p];
    const t1 = PIECE[i * 8 + 2 * p + 1];
    const ex = MBX[i] - MAX_[i];
    const ey = MBY[i] - MAY[i];
    const q0x = MAX_[i] + ((ex * t0) >> 12);
    const q0y = MAY[i] + ((ey * t0) >> 12);
    const q1x = MAX_[i] + ((ex * t1) >> 12);
    const q1y = MAY[i] + ((ey * t1) >> 12);
    const bm = B1[nb];
    const r = bm.r;
    r.n = 0;
    hpSide(r, i, sg, 0, 10);
    const reach = (ad * st.rho) >> 8;
    if (reach < 4096) hpSide(r, i, -sg, -reach, 12);
    if (!hpThrough(r, vx, vy, q0x, q0y, q1x, q1y, 10)) continue;
    if (!hpThrough(r, vx, vy, q1x, q1y, q0x, q0y, 10)) continue;
    bm.vx = vx;
    bm.vy = vy;
    bm.m = i;
    bm.sg = sg;
    bm.cr = HR[hue];
    bm.cg = HG[hue];
    bm.cb = HB[hue];
    bm.wt = (gl * 63) >> 7;
    bm.q0x = q0x;
    bm.q0y = q0y;
    bm.q1x = q1x;
    bm.q1y = q1y;
    occluders(bm, i, sg, n);
    nb++;
  }
  // second beams: where a first beam lands on another mirror, the brightest MAX2
  let nc = 0;
  for (let b = 0; b < nb; b++) {
    const bm = B1[b];
    for (let j = 0; j < n; j++) {
      if (j === bm.m) continue;
      if (bm.sg * sideOf(bm.m, MAX_[j], MAY[j]) < 0 || bm.sg * sideOf(bm.m, MBX[j], MBY[j]) < 0) continue;
      clip(bm.r, MAX_[j], MAY[j], MBX[j], MBY[j]);
      if (CLIP[0] >= CLIP[1]) continue;
      let cnt = 1;
      LIT[0] = CLIP[0];
      LIT[1] = CLIP[1];
      for (let o = 0; o < bm.no && cnt > 0; o++) {
        clip(bm.oc[o], MAX_[j], MAY[j], MBX[j], MBY[j]);
        if (CLIP[0] < CLIP[1]) cnt = subtract(cnt, CLIP[0], CLIP[1]);
      }
      let best = -1;
      let bl = 0;
      for (let p = 0; p < cnt; p++) {
        const l = LIT[2 * p + 1] - LIT[2 * p];
        if (l > bl) {
          bl = l;
          best = p;
        }
      }
      if (best < 0) continue;
      const lenq = (bl * st.len[j]) >> 11; // 1/16 LED
      if (lenq < 16) continue;
      const dx = MCX[j] - bm.vx;
      const dy = MCY[j] - bm.vy;
      const e = (FALL[fallIdx(dx * dx + dy * dy, q2, lim)] * lenq) >> 4;
      const c = CAND[nc++];
      c[0] = (e * ((bm.cr + bm.cg + bm.cb) >> 2)) >> 8;
      c[1] = b;
      c[2] = j;
      c[3] = LIT[2 * best];
      c[4] = LIT[2 * best + 1];
    }
  }
  let n2 = 0;
  const g2 = (gl * gl) >> 12;
  if (g2 > 0) {
    for (let k = 0; k < MAX2 && k < nc; k++) {
      // the brightest left, first found on ties
      let bi = -1;
      let be = -1;
      for (let c = 0; c < nc; c++) {
        if (CAND[c][0] > be) {
          be = CAND[c][0];
          bi = c;
        }
      }
      if (bi < 0 || be <= 0) break;
      const c = CAND[bi];
      c[0] = -1;
      const src = B1[c[1]];
      const j = c[2];
      const ex = MBX[j] - MAX_[j];
      const ey = MBY[j] - MAY[j];
      const r0x = MAX_[j] + ((ex * c[3]) >> 12);
      const r0y = MAY[j] + ((ey * c[3]) >> 12);
      const r1x = MAX_[j] + ((ex * c[4]) >> 12);
      const r1y = MAY[j] + ((ey * c[4]) >> 12);
      // struck on the side the light came from: the middle of the aperture it left
      const mxq = (src.q0x + src.q1x) >> 1;
      const myq = (src.q0y + src.q1y) >> 1;
      const ss = sideOf(j, mxq, myq);
      if (ss === 0) continue;
      const sg = ss < 0 ? -1 : 1;
      const dv = sideOf(j, src.vx, src.vy);
      const nx = -MUY[j];
      const ny = MUX[j];
      const vx = clampV(src.vx - ((2 * dv * nx) >> 14));
      const vy = clampV(src.vy - ((2 * dv * ny) >> 14));
      const ad = dv < 0 ? -dv : dv;
      const bm = B2[n2];
      const r = bm.r;
      r.n = 0;
      hpSide(r, j, sg, 0, 10);
      const reach = (ad * st.rho) >> 8;
      if (reach < 4096) hpSide(r, j, -sg, -reach, 12);
      if (!hpThrough(r, vx, vy, r0x, r0y, r1x, r1y, 10)) continue;
      if (!hpThrough(r, vx, vy, r1x, r1y, r0x, r0y, 10)) continue;
      const hue = MHUE[j];
      bm.vx = vx;
      bm.vy = vy;
      bm.m = j;
      bm.sg = sg;
      bm.cr = (src.cr * HR[hue]) >> 8;
      bm.cg = (src.cg * HG[hue]) >> 8;
      bm.cb = (src.cb * HB[hue]) >> 8;
      bm.wt = (g2 * 63) >> 7;
      bm.q0x = r0x;
      bm.q0y = r0y;
      bm.q1x = r1x;
      bm.q1y = r1y;
      occluders(bm, j, sg, n);
      n2++;
    }
  }

  // ---- light ----
  // the share of each channel a pane stops: all of it where it is silvered, and where it is bare
  // glass, all but its own colour
  const bare = 4096 - gl;
  for (let i = 0; i < n; i++) {
    const h = MHUE[i];
    OPR[i] = 256 - ((bare * HR[h]) >> 12);
    OPG[i] = 256 - ((bare * HG[h]) >> 12);
    OPB[i] = 256 - ((bare * HB[h]) >> 12);
  }
  LR.fill(0);
  LG.fill(0);
  LB.fill(0);
  TR.fill(255);
  TG.fill(255);
  TB.fill(255);
  for (let i = 0; i < n; i++) {
    if (MD[i] === 0) continue;
    if (!shadowOf(TMP, i, LX, LY, MD[i], st.rho)) continue;
    bounds(TMP);
    shade(TMP, i);
  }
  for (let b = 0; b < nb; b++) beamPaint(B1[b], q2, lim);
  for (let b = 0; b < n2; b++) beamPaint(B2[b], q2, lim);
  // ---- the frame: the lamp's warm white through the panes, the beams, the panel's response ----
  for (let x = 0; x < W; x++) {
    const dx = x * 16 + 8 - LX;
    DX2[x] = dx * dx;
  }
  for (let y = 0; y < H; y++) {
    const dy = y * 16 + 8 - LY;
    const dy2 = dy * dy;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const q = fallIdx(DX2[x] + dy2, q2, lim);
      let r = LR[p];
      let g = LG[p];
      let b = LB[p];
      // 255 is all of it, so what gets through is t + t/128 of 256
      const tr = TR[p];
      const tg = TG[p];
      const tb = TB[p];
      r += (DR[q] * (tr + (tr >> 7))) >> 8;
      g += (DG[q] * (tg + (tg >> 7))) >> 8;
      b += (DB[q] * (tb + (tb >> 7))) >> 8;
      r = TONE[r > 4095 ? 4095 : r];
      g = TONE[g > 4095 ? 4095 : g];
      b = TONE[b > 4095 ? 4095 : b];
      LR[p] = r;
      LG[p] = g;
      LB[p] = b;
      display.setPixel(x, y, r, g, b);
    }
  }
  // the panes, a thin slab of glass in their colour: the lit face bright, the other dim
  for (let i = 0; i < n; i++) {
    const L = st.len[i];
    const sg = MD[i] < 0 ? -1 : 1;
    const h = MHUE[i];
    const lit = MLIT[i] > 0 ? 80 + ((ME[i] * 175) >> 12) : 60;
    const ux = MUX[i];
    const uy = MUY[i];
    const r = TMP;
    r.n = 0;
    hpSide(r, i, 1, -24, 10);
    hpSide(r, i, -1, -24, 10);
    hpAdd(r, ux, uy, -(ux * MCX[i] + uy * MCY[i]) + (L + 24) * 16384, 10);
    hpAdd(r, -ux, -uy, ux * MCX[i] + uy * MCY[i] + (L + 24) * 16384, 10);
    bounds(r);
    const fr = (HR[h] * lit) >> 8;
    const fg = (HG[h] * lit) >> 8;
    const fb = (HB[h] * lit) >> 8;
    const br = (fr * 3) >> 2;
    const bg = (fg * 3) >> 2;
    const bb = (fb * 3) >> 2;
    walkFrom(WB, r, r.y0);
    for (let y = r.y0; y <= r.y1; y++) {
      const Y = y * 16 + 8;
      walkRow(WB, r);
      if (SP[0] > SP[1]) continue;
      const py = Y - MCY[i];
      for (let x = SP[0]; x <= SP[1]; x++) {
        const px = x * 16 + 8 - MCX[i];
        const dl = (px * -uy + py * ux) >> 14;
        const al = (px * ux + py * uy) >> 14;
        let ex = (al < 0 ? -al : al) - L;
        if (ex < 0) ex = 0;
        const ad = dl < 0 ? -dl : dl;
        const d = ad > ex ? ad : ex;
        let cov = (24 - d) * 16;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const front = sg * dl >= 0;
        const p = y * W + x;
        const cr = front ? fr : br;
        const cg = front ? fg : bg;
        const cb = front ? fb : bb;
        LR[p] = (LR[p] * (256 - cov) + cr * cov) >> 8;
        LG[p] = (LG[p] * (256 - cov) + cg * cov) >> 8;
        LB[p] = (LB[p] * (256 - cov) + cb * cov) >> 8;
        display.setPixel(x, y, LR[p], LG[p], LB[p]);
      }
    }
  }
  // the lamp itself
  for (let y = (LY >> 4) - 3; y <= (LY >> 4) + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = (LX >> 4) - 3; x <= (LX >> 4) + 3; x++) {
      if (x < 0 || x >= W) continue;
      const dx = x * 16 + 8 - LX;
      const dy = y * 16 + 8 - LY;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1156) continue;
      let cov = (34 - SQ[d2]) * 16;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const p = y * W + x;
      LR[p] = (LR[p] * (256 - cov) + 255 * cov) >> 8;
      LG[p] = (LG[p] * (256 - cov) + 250 * cov) >> 8;
      LB[p] = (LB[p] * (256 - cov) + 236 * cov) >> 8;
      display.setPixel(x, y, LR[p], LG[p], LB[p]);
    }
  }
}
const DX2 = new Int32Array(W);
