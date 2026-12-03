// ===== Patternflow pattern =====
// Title:   Rotating Calipers
// Family:  calipers
// Idea:    A cloud of wandering points has its convex hull found every frame, and pairs of parallel support lines turn slowly round it like calipers, each pair touching two opposite corners and jumping to the next corner the instant a line lies along a hull edge, while a strip graph below plots the width the calipers read at every angle and the narrowest width, the diameter and the minimum-area rectangle flash as the lines pass them.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: rotating calipers (Michael Shamos, 1978, the name from Godfried Toussaint, 1983, years from memory), the monotone chain hull (A. M. Andrew, 1979, from memory), the minimum-area enclosing rectangle has a side along a hull edge (Herbert Freeman and Ruth Shapira, 1975, from memory); the cloud that morphs from disc to crescent, the width strip and the drawing original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Cloud=-1..3, Pairs=1..4, Points=-1..1, Wobble=0..1
//
// Knob 1: Cloud. The shape the points are scattered in, glided between five: a disc at -1, an ellipse 2.5 times as long as wide at 0 (the opening), a ring at 1, two small clumps far apart at 2 and a crescent at 3. Between two settings the points travel from one shape to the next, so at 1.5 the hull is a long sausage with a bulge. The shape also wanders about the setting by up to 0.4 of a step on rhythms of 83 and 130 s, so no setting holds one shape for long. With 28 points the hull has 9 corners on average on the ellipse, 11 on the ring and 9 on the clumps.
// Knob 2: Pairs. How many pairs of parallel support lines turn together, 1 to 4, caught at whole numbers, 2 at the opening. They stand 180 degrees over the count apart, so two pairs make a rectangle, three a hexagon and four an octagon round the hull, each pair in a colour of its own: teal, coral, green, violet. The more pairs, the fainter each line. A pair added glides in from the one before it.
// Knob 3: Points. How many points the cloud has, from 8 at -1 to 48 at 1, 28 at 0 where it opens. The fewer, the larger each dot. With 8 the hull has 6 corners on average and a line can keep one for 25 s; with 48 on the ring it has 12, up to 18.
// Knob 4: Wobble. How far each point shakes about its place, from none at 0 to 7.5 LED either way at 1, each point on a rhythm of its own (3 to 8 s). At the opening 0.06 the hull is almost still and only the slow drift moves it, and a line has held one corner for 16 s; at 1 no line holds a corner longer than 4 s, corners flicker on and off the hull and the lines jump between them.
//
// The picture. The cloud stands in the upper part of the panel, its hull a faint blue polygon with a soft outline 3 LED wide. Round it turn pairs of parallel lines, a 2 LED core soft out to 4.5, fading with distance from the corner they touch, each in its pair's colour and reaching the panel's edges. A pair's two lines touch an antipodal pair of corners, which sit big in the pair's colour, and a thin chord joins them: the width of the hull in that direction. When a line comes level with a hull edge, the touched corner passes to the next one, and that edge glows in the pair's colour and fades over 0.45 s. Below, a strip graph plots the width of the hull against the angle of the lines, 0 to 180 degrees across the 64 columns, 0.36 LED of height to the LED of width, and each pair is a marker running along it, with a dot on the curve.
// The finds. Three things are read off that curve every frame and shown as a tick under it: the narrowest width (icy mint), the diameter, the widest (warm yellow), and the angle of the rectangle round the hull of least area (pale pink, twice, 90 degrees apart). When a pair's marker passes one of them, the pair's chord flashes in that colour on the hull and the tick flares on the strip. The rectangle's four sides flash pink at the angle of least area, and one of its sides lies along a hull edge, as the least one does, to within a column of the strip (1.4 degrees).
// The drift. The lines turn at 6.7 degrees a second on average, between 3.5 and 10, their speed on two rhythms of 23 and 37 s. The cloud turns once round in 159 s with a sway of 107 s, and swings, stretches and slides on rhythms of 47, 53, 60, 67 and 77 s, and each point also drifts about its place on a rhythm of its own, 26 to 65 s, so the hull is never the same and the lines never meet it twice the same way.
//
// The device twin, rotating-calipers.h, draws the same frames. The points are integers in sixteenths of a LED, the hull is Andrew's monotone chain on integer cross products, every comparison is an integer one, the clocks count microseconds in 32 bits, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const MAXP = 48;
const STAGE_BOTTOM = 92; // last row of the stage the cloud and the lines live in
const GP_TOP = 95; // first row of the graph panel
const BASE_ROW = 122; // the graph's baseline
const BAR_MAX = 25; // tallest bar, in rows
const CX = 512; // the stage's middle, in sixteenths of a LED
const CY = 720;
const FLASH_US = 450000;
const PASS_US = 720000;

// ---- tables, all integer, so the device builds the very same ones
function isqrt(n) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// sine in Q14, 1024 steps a turn: a parabola and one correction step
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const y = (i * (512 - i)) >> 2;
  const v = y + (((((y * y) >> 14) - y) * 230) >> 10);
  SIN[i] = v;
  SIN[i + 512] = -v;
}
// square root of a 0..255 rank, 0..256
const SQ8 = new Int32Array(256);
for (let i = 0; i < 256; i++) SQ8[i] = isqrt(((i * 65536) / 255) | 0);

function soft(v0, v1, v) {
  // 255 inside v0, 0 beyond v1, a smoothstep between
  let t = (((v1 - v) * 255) / (v1 - v0)) | 0;
  t = t < 0 ? 0 : t > 255 ? 255 : t;
  return ((t * t * (765 - 2 * t)) / 65025) | 0;
}
// stroke profiles by distance from the middle in eighths of a LED: line, hull edge, chord, flash
const PRIN = [8, 6, 5, 8];
const PREACH = [18, 17, 15, 19];
const PROF = PRIN.map((rin, k) => {
  const t = new Uint8Array(32);
  for (let i = 0; i < 32; i++) t[i] = soft(rin, PREACH[k], i);
  return t;
});
// a round dot by squared distance over squared radius, 256 steps: solid inside 0.42 of the radius
const ND = new Uint8Array(256);
for (let i = 0; i < 256; i++) ND[i] = soft(420, 1000, isqrt(((i * 1000000) >> 8) | 0));
// how a caliper line fades with distance from the corner it touches (in LED, by the long axis), 256 = whole
const FALL = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  let t = (((i - 10) * 255) / 30) | 0;
  t = t < 0 ? 0 : t > 255 ? 255 : t;
  FALL[i] = 256 - (((((t * t * (765 - 2 * t)) / 65025) | 0) * 200) >> 8);
}
// and down the last rows of the stage
const VF = new Int32Array(128);
for (let y = 0; y < 128; y++) VF[y] = y <= 76 ? 256 : Math.max(64, 256 - (y - 76) * 12);

// ---- colours
const BG_STAGE = [5, 7, 18];
const BG_GRAPH = [9, 12, 30];
const FILL = [18, 27, 58];
const EDGE = [112, 138, 212];
const PTC = [140, 160, 215];
const PTH = [205, 218, 250];
const BAR = [20, 30, 70];
const CURVE = [116, 150, 220];
const HAIR = [42, 56, 108];
const PC = [
  [70, 206, 222],
  [240, 118, 100],
  [130, 220, 120],
  [176, 140, 240],
];
const MINC = [208, 255, 240];
const MAXC = [255, 228, 150];
const AREAC = [255, 206, 236];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false,
    n: 0,
    ordN: 0,
    ang: new Int32Array(MAXP),
    rad: new Int32Array(MAXP),
    wp1: new Uint32Array(MAXP),
    wp2: new Uint32Array(MAXP),
    wr1: new Uint32Array(MAXP),
    wr2: new Uint32Array(MAXP),
    dp1: new Uint32Array(MAXP),
    dp2: new Uint32Array(MAXP),
    dr1: new Uint32Array(MAXP),
    dr2: new Uint32Array(MAXP),
    px: new Int32Array(MAXP),
    py: new Int32Array(MAXP),
    ord: new Int32Array(MAXP),
    hv: new Int32Array(2 * MAXP + 2),
    hn: 0,
    onHull: new Uint8Array(MAXP),
    vlit: new Int32Array(MAXP),
    w: new Int32Array(64),
    cmin: 0,
    cmax: 0,
    cA: 0,
    cloudS: 0,
    pa: new Int32Array(4),
    off: new Uint32Array(4),
    theta: 0x1a000000,
    cR1: 0x11111111,
    cR2: 0x6a09e667,
    cS1: 0x3c6ef372,
    cS2: 0x510e527f,
    cW1: 0x1f83d9ab,
    cW2: 0x9b05688c,
    cV1: 0x5be0cd19,
    cV2: 0x428a2f98,
    cH1: 0x71374491,
    cT1: 0x00000000,
    cT2: 0x80000000,
    uid: new Int32Array(4),
    lid: new Int32Array(4),
    wp: new Int32Array(4),
    colPrev: new Int32Array(4),
    prevId: new Int32Array(8).fill(-1),
    flT: new Int32Array(8),
    flA: new Int32Array(8),
    flB: new Int32Array(8),
    fMinT: 0,
    fMinU: 0,
    fMinL: 0,
    fMaxT: 0,
    fMaxU: 0,
    fMaxL: 0,
    fRectT: 0,
    fRectA: 0,
    acc: new Uint8Array(W * H * 3),
    xl: new Int32Array(128),
    xr: new Int32Array(128),
  };
}

// where pair p stands, in phase, when there are np pairs: 180 degrees over np apart
function offOf(np, p) {
  const q = p % np;
  return (q * Math.floor(4294967296 / np)) >>> 0;
}

function init(st, cloudT, np) {
  for (let i = 0; i < MAXP; i++) {
    const r1 = rnd32();
    st.ang[i] = (i * 40503 + (((r1 >>> 16) & 0x0fff) - 0x0800)) & 0xffff;
    st.rad[i] = rnd32() >>> 24;
    st.wp1[i] = rnd32();
    st.wp2[i] = rnd32();
    st.wr1[i] = 540 + ((rnd32() >>> 16) % 900);
    st.wr2[i] = 540 + ((rnd32() >>> 16) % 900);
    st.dp1[i] = rnd32();
    st.dp2[i] = rnd32();
    st.dr1[i] = 66 + ((rnd32() >>> 16) % 100);
    st.dr2[i] = 66 + ((rnd32() >>> 16) % 100);
  }
  st.cloudS = cloudT << 4;
  for (let p = 0; p < 4; p++) {
    st.off[p] = offOf(np, p);
    st.pa[p] = p < np ? 4096 : 0;
    st.colPrev[p] = ((st.theta + st.off[p]) >>> 0) >>> 26;
  }
  st.ready = true;
}

// ---- the five shapes, each point's place in it in sixteenths of a LED about the middle
let TX = 0;
let TY = 0;
function shape(k, i, ca, sa, r8, ai) {
  if (k === 0) {
    const rr = (372 * SQ8[r8]) >> 8;
    TX = (rr * ca) >> 14;
    TY = (rr * sa) >> 14;
  } else if (k === 1) {
    const rr = (380 * SQ8[r8]) >> 8;
    TX = (rr * ca) >> 14;
    TY = (((rr * sa) >> 14) * 100) >> 8;
  } else if (k === 2) {
    const rr = (372 * (214 + ((r8 * 42) >> 8))) >> 8;
    TX = (rr * ca) >> 14;
    TY = (rr * sa) >> 14;
  } else if (k === 3) {
    const rb = (108 * SQ8[r8]) >> 8;
    const side = i & 1;
    TX = (side ? 240 : -240) + ((rb * ca) >> 14);
    TY = (side ? -30 : 30) + ((rb * sa) >> 14);
  } else {
    const al = (((ai - 512) * 370) >> 9);
    const aa = al < 0 ? -al : al;
    const taper = SIN[(((aa * 177) >> 8) + 256) & 1023];
    const rr = 380 - ((((215 * taper) >> 14) * r8) >> 8);
    const dir = (al + 512) & 1023;
    TX = ((rr * SIN[(dir + 256) & 1023]) >> 14) + 68;
    TY = (rr * SIN[dir]) >> 14;
  }
}

function place(st, n, amp) {
  // the shape wanders about where the knob puts it, folded back at the ends
  let cw = st.cloudS + ((SIN[st.cT1 >>> 22] * 900) >> 14) + ((SIN[st.cT2 >>> 22] * 700) >> 14);
  cw = cw < 0 ? -cw : cw > 16384 ? 32768 - cw : cw;
  const pos8 = cw >> 4;
  let s = pos8 >> 8;
  if (s > 3) s = 3;
  const f = pos8 - (s << 8);
  const shq = (SIN[st.cH1 >>> 22] * 80) >> 14;
  const sxq = 256 + ((SIN[st.cS1 >>> 22] * 48) >> 14);
  const syq = 256 + ((SIN[st.cS2 >>> 22] * 48) >> 14);
  const psi = ((st.cR1 >>> 22) + ((SIN[st.cR2 >>> 22] * 90) >> 14)) & 1023;
  const cs = SIN[(psi + 256) & 1023];
  const sn = SIN[psi];
  const ox = CX + ((SIN[st.cW1 >>> 22] * 96) >> 14);
  const oy = CY + ((SIN[st.cW2 >>> 22] * 224) >> 14);
  for (let i = 0; i < n; i++) {
    const ai = st.ang[i] >> 6;
    const ca = SIN[(ai + 256) & 1023];
    const sa = SIN[ai];
    const r8 = st.rad[i];
    shape(s, i, ca, sa, r8, ai);
    const x0 = TX;
    const y0 = TY;
    shape(s + 1, i, ca, sa, r8, ai);
    let x = x0 + (((TX - x0) * f) >> 8);
    let y = y0 + (((TY - y0) * f) >> 8);
    x = ((x + ((y * shq) >> 8)) * sxq) >> 8;
    y = (y * syq) >> 8;
    const xr = (x * cs - y * sn) >> 14;
    const yr = (x * sn + y * cs) >> 14;
    let X = ox + xr + ((amp * SIN[st.wp1[i] >>> 22]) >> 14) + ((56 * SIN[st.dp1[i] >>> 22]) >> 14);
    let Y = oy + yr + ((amp * SIN[st.wp2[i] >>> 22]) >> 14) + ((56 * SIN[st.dp2[i] >>> 22]) >> 14);
    X = X < 48 ? 48 : X > 976 ? 976 : X;
    Y = Y < 64 ? 64 : Y > 1376 ? 1376 : Y;
    st.px[i] = X;
    st.py[i] = Y;
  }
}

// ---- the hull: points sorted by x then y then number, Andrew's monotone chain on integer cross products
function less(st, i, j) {
  if (st.px[i] !== st.px[j]) return st.px[i] < st.px[j];
  if (st.py[i] !== st.py[j]) return st.py[i] < st.py[j];
  return i < j;
}
function cross(st, a, b, c) {
  return (st.px[b] - st.px[a]) * (st.py[c] - st.py[a]) - (st.py[b] - st.py[a]) * (st.px[c] - st.px[a]);
}
function buildHull(st, n) {
  const ord = st.ord;
  if (st.ordN !== n) {
    for (let i = 0; i < n; i++) ord[i] = i;
    st.ordN = n;
  }
  for (let a = 1; a < n; a++) {
    const v = ord[a];
    let b = a - 1;
    while (b >= 0 && less(st, v, ord[b])) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = v;
  }
  const hv = st.hv;
  let k = 0;
  for (let j = 0; j < n; j++) {
    const p = ord[j];
    while (k >= 2 && cross(st, hv[k - 2], hv[k - 1], p) <= 0) k--;
    hv[k++] = p;
  }
  const t = k + 1;
  for (let j = n - 2; j >= 0; j--) {
    const p = ord[j];
    while (k >= t && cross(st, hv[k - 2], hv[k - 1], p) <= 0) k--;
    hv[k++] = p;
  }
  st.hn = k > 1 ? k - 1 : k;
}

const dotv = (st, j, nx, ny) => st.px[st.hv[j]] * nx + st.py[st.hv[j]] * ny;

// the width of the hull at 64 angles, 0 to 180 degrees, by sweeping two calipers once round
function sweep(st) {
  const hn = st.hn;
  const w = st.w;
  if (hn < 3) {
    w.fill(0);
    return;
  }
  let a = 4;
  let nx = SIN[(a + 256) & 1023];
  let ny = SIN[a];
  let jh = 0;
  let jl = 0;
  let hi = dotv(st, 0, nx, ny);
  let lo = hi;
  for (let j = 1; j < hn; j++) {
    const d = dotv(st, j, nx, ny);
    if (d > hi) {
      hi = d;
      jh = j;
    }
    if (d < lo) {
      lo = d;
      jl = j;
    }
  }
  w[0] = (hi - lo) >> 14;
  for (let c = 1; c < 64; c++) {
    a = c * 8 + 4;
    nx = SIN[(a + 256) & 1023];
    ny = SIN[a];
    let cur = dotv(st, jh, nx, ny);
    for (let g = 0; g < hn; g++) {
      const nj = jh + 1 === hn ? 0 : jh + 1;
      const d = dotv(st, nj, nx, ny);
      if (d > cur) {
        jh = nj;
        cur = d;
      } else break;
    }
    hi = cur;
    cur = dotv(st, jl, nx, ny);
    for (let g = 0; g < hn; g++) {
      const nj = jl + 1 === hn ? 0 : jl + 1;
      const d = dotv(st, nj, nx, ny);
      if (d < cur) {
        jl = nj;
        cur = d;
      } else break;
    }
    lo = cur;
    w[c] = (hi - lo) >> 14;
  }
}

// the corners a pair of lines at angle a (0..1023) touches: the points with the most and the least of the normal
let SU = 0;
let SL = 0;
let SHI = 0;
let SLO = 0;
function support(st, a) {
  const nx = SIN[(a + 256) & 1023];
  const ny = SIN[a];
  let jh = 0;
  let jl = 0;
  let hi = dotv(st, 0, nx, ny);
  let lo = hi;
  for (let j = 1; j < st.hn; j++) {
    const d = dotv(st, j, nx, ny);
    if (d > hi) {
      hi = d;
      jh = j;
    }
    if (d < lo) {
      lo = d;
      jl = j;
    }
  }
  SU = st.hv[jh];
  SL = st.hv[jl];
  SHI = hi;
  SLO = lo;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kc = kv[0] < -1 ? -1 : kv[0] > 3 ? 3 : kv[0];
  let np = Math.floor(kv[1] + 0.5);
  np = np < 1 ? 1 : np > 4 ? 4 : np;
  const kp = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const kw = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const cloudT = Math.floor((kc + 1) * 256 + 0.5);
  const n = Math.floor(28 + 20 * kp + 0.5);
  const amp = Math.floor(kw * 120);
  if (!st.ready) init(st, cloudT, np);
  st.n = n;

  const us = Math.round(dt * 1e6);
  st.cR1 = (st.cR1 + Math.imul(us, 27)) >>> 0;
  st.cR2 = (st.cR2 + Math.imul(us, 40)) >>> 0;
  st.cS1 = (st.cS1 + Math.imul(us, 81)) >>> 0;
  st.cS2 = (st.cS2 + Math.imul(us, 56)) >>> 0;
  st.cW1 = (st.cW1 + Math.imul(us, 91)) >>> 0;
  st.cW2 = (st.cW2 + Math.imul(us, 71)) >>> 0;
  st.cV1 = (st.cV1 + Math.imul(us, 187)) >>> 0;
  st.cV2 = (st.cV2 + Math.imul(us, 116)) >>> 0;
  st.cH1 = (st.cH1 + Math.imul(us, 64)) >>> 0;
  st.cT1 = (st.cT1 + Math.imul(us, 52)) >>> 0;
  st.cT2 = (st.cT2 + Math.imul(us, 33)) >>> 0;
  for (let i = 0; i < MAXP; i++) {
    st.wp1[i] += Math.imul(us, st.wr1[i]);
    st.wp2[i] += Math.imul(us, st.wr2[i]);
    st.dp1[i] += Math.imul(us, st.dr1[i]);
    st.dp2[i] += Math.imul(us, st.dr2[i]);
  }
  // the lines turn, their speed on two rhythms
  const rate = 160 + ((55 * SIN[st.cV1 >>> 22]) >> 14) + ((22 * SIN[st.cV2 >>> 22]) >> 14);
  st.theta = (st.theta + Math.imul(us, rate)) >>> 0;

  // what the knobs ask for glides in
  const fS = Math.min(200, (us * 48) >> 16);
  st.cloudS += (((cloudT << 4) - st.cloudS) * fS) >> 8;
  const fP = Math.min(200, (us * 56) >> 16);
  for (let p = 0; p < 4; p++) {
    st.pa[p] += (((p < np ? 4096 : 0) - st.pa[p]) * fP) >> 8;
    const d = (offOf(np, p) - st.off[p]) | 0;
    st.off[p] = (st.off[p] + (((d >> 8) * fP) >> 8)) >>> 0;
  }

  place(st, n, amp);
  buildHull(st, n);
  const hn = st.hn;
  // which points are corners, and how lit they are
  st.onHull.fill(0);
  if (hn >= 3) for (let j = 0; j < hn; j++) st.onHull[st.hv[j]] = 1;
  const fv = Math.min(200, (us * 140) >> 16);
  for (let i = 0; i < MAXP; i++) {
    if (i >= n) st.vlit[i] = 0;
    else st.vlit[i] += (((st.onHull[i] ? 255 : 0) - st.vlit[i]) * fv) >> 8;
  }
  sweep(st);

  // what the curve holds: the narrowest width, the widest (the diameter), the rectangle of least area
  let cmin = 0;
  let cmax = 0;
  for (let c = 1; c < 64; c++) {
    if (st.w[c] < st.w[cmin]) cmin = c;
    if (st.w[c] > st.w[cmax]) cmax = c;
  }
  let cA = 0;
  let best = st.w[0] * st.w[32];
  for (let c = 1; c < 32; c++) {
    const ar = st.w[c] * st.w[c + 32];
    if (ar < best) {
      best = ar;
      cA = c;
    }
  }
  st.cmin = cmin;
  st.cmax = cmax;
  st.cA = cA;

  // the pairs: corners touched, the width, a jump of corner, a pass over what the curve holds
  for (let p = 0; p < 4; p++) {
    const pal = st.pa[p] >> 4;
    const ph = (st.theta + st.off[p]) >>> 0;
    const colNew = ph >>> 26;
    const moved = (colNew - st.colPrev[p]) & 63;
    st.uid[p] = -1;
    st.lid[p] = -1;
    if (pal > 0 && hn >= 3) {
      support(st, ph >>> 23);
      st.uid[p] = SU;
      st.lid[p] = SL;
      st.wp[p] = (SHI - SLO) >> 14;
      if (pal >= 128) {
        for (let s = 0; s < 2; s++) {
          const k = 2 * p + s;
          const id = s ? SL : SU;
          const pv = st.prevId[k];
          if (pv >= 0 && pv !== id && st.flT[k] <= 270000) {
            st.flA[k] = pv;
            st.flB[k] = id;
            st.flT[k] = FLASH_US;
          }
        }
        if (moved > 0 && moved <= 16) {
          const inRange = (c) => ((c - st.colPrev[p] - 1) & 63) < moved;
          if (inRange(cmin)) {
            st.fMinT = PASS_US;
            st.fMinU = SU;
            st.fMinL = SL;
          }
          if (inRange(cmax)) {
            st.fMaxT = PASS_US;
            st.fMaxU = SU;
            st.fMaxL = SL;
          }
          if (inRange(cA) || inRange(cA + 32)) {
            st.fRectT = PASS_US;
            st.fRectA = cA * 8 + 4;
          }
        }
      }
      st.prevId[2 * p] = SU;
      st.prevId[2 * p + 1] = SL;
    } else {
      st.prevId[2 * p] = -1;
      st.prevId[2 * p + 1] = -1;
    }
    st.colPrev[p] = colNew;
  }
  for (let k = 0; k < 8; k++) st.flT[k] = st.flT[k] > us ? st.flT[k] - us : 0;
  st.fMinT = st.fMinT > us ? st.fMinT - us : 0;
  st.fMaxT = st.fMaxT > us ? st.fMaxT - us : 0;
  st.fRectT = st.fRectT > us ? st.fRectT - us : 0;
}

// ---- drawing
let A = null; // the frame being composed, 64 x 128 x 3

function put(x, y, r, g, b, al) {
  const o = (y * 64 + x) * 3;
  A[o] += ((r - A[o]) * al) >> 8;
  A[o + 1] += ((g - A[o + 1]) * al) >> 8;
  A[o + 2] += ((b - A[o + 2]) * al) >> 8;
}

function fillRect(x0, y0, x1, y1, col, al) {
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < 0) y0 = 0;
  if (y1 > 127) y1 = 127;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, col[0], col[1], col[2], al);
}

// a soft stroke from (ax, ay) to (bx, by) in sixteenths of a LED, walked along its long axis; with fall the
// stroke fades with distance from (tx, ty) and down the last rows of the stage
function stroke(ax, ay, bx, by, kind, col, a, fall, tx, ty, y0c, y1c) {
  const dx = bx - ax;
  const dy = by - ay;
  const adx = dx < 0 ? -dx : dx;
  const ady = dy < 0 ? -dy : dy;
  if (adx === 0 && ady === 0) return;
  const L = isqrt(dx * dx + dy * dy);
  const prof = PROF[kind];
  const reach8 = PREACH[kind];
  const rq = reach8 * 2;
  const r = col[0];
  const g = col[1];
  const b = col[2];
  if (adx >= ady) {
    const cosf = ((adx << 8) / L) | 0;
    const sl = ((dy * 4096) / dx) | 0;
    const vq = ((((rq << 8) / cosf) | 0) + 8);
    let xs0 = (ax < bx ? ax : bx) >> 4;
    let xs1 = (ax < bx ? bx : ax) >> 4;
    if (xs0 < 0) xs0 = 0;
    if (xs1 > 63) xs1 = 63;
    for (let x = xs0; x <= xs1; x++) {
      const xc = x * 16 + 8;
      const yc = ay + (((xc - ax) * sl) >> 12);
      let ys0 = (yc - vq) >> 4;
      let ys1 = (yc + vq) >> 4;
      if (ys0 < y0c) ys0 = y0c;
      if (ys1 > y1c) ys1 = y1c;
      let f = 256;
      if (fall) {
        const al = (xc > tx ? xc - tx : tx - xc) >> 4;
        f = FALL[al > 63 ? 63 : al];
      }
      for (let y = ys0; y <= ys1; y++) {
        const dyq = y * 16 + 8 - yc;
        const d = (((dyq < 0 ? -dyq : dyq) * cosf) >> 8) >> 1;
        if (d >= reach8) continue;
        let al = (prof[d] * a) >> 8;
        if (fall) al = (al * ((f * VF[y]) >> 8)) >> 8;
        if (al > 0) put(x, y, r, g, b, al);
      }
    }
  } else {
    const cosf = ((ady << 8) / L) | 0;
    const sl = ((dx * 4096) / dy) | 0;
    const vq = ((((rq << 8) / cosf) | 0) + 8);
    let ys0 = (ay < by ? ay : by) >> 4;
    let ys1 = (ay < by ? by : ay) >> 4;
    if (ys0 < y0c) ys0 = y0c;
    if (ys1 > y1c) ys1 = y1c;
    for (let y = ys0; y <= ys1; y++) {
      const yc = y * 16 + 8;
      const xc = ax + (((yc - ay) * sl) >> 12);
      let xs0 = (xc - vq) >> 4;
      let xs1 = (xc + vq) >> 4;
      if (xs0 < 0) xs0 = 0;
      if (xs1 > 63) xs1 = 63;
      let f = 256;
      if (fall) {
        const al = (yc > ty ? yc - ty : ty - yc) >> 4;
        f = (FALL[al > 63 ? 63 : al] * VF[y]) >> 8;
      }
      for (let x = xs0; x <= xs1; x++) {
        const dxq = x * 16 + 8 - xc;
        const d = (((dxq < 0 ? -dxq : dxq) * cosf) >> 8) >> 1;
        if (d >= reach8) continue;
        let al = (prof[d] * a) >> 8;
        if (fall) al = (al * f) >> 8;
        if (al > 0) put(x, y, r, g, b, al);
      }
    }
  }
}

// a round dot of radius rq (sixteenths of a LED) at (cx, cy)
function dot(cx, cy, rq, col, a, y0c, y1c) {
  let x0 = (cx - rq) >> 4;
  let x1 = (cx + rq) >> 4;
  let y0 = (cy - rq) >> 4;
  let y1 = (cy + rq) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < y0c) y0 = y0c;
  if (y1 > y1c) y1 = y1c;
  const rr = rq * rq;
  const inv = ((1 << 24) / rr) | 0;
  for (let y = y0; y <= y1; y++) {
    const dyq = y * 16 + 8 - cy;
    const dy2 = dyq * dyq;
    for (let x = x0; x <= x1; x++) {
      const dxq = x * 16 + 8 - cx;
      const d2 = dxq * dxq + dy2;
      if (d2 >= rr) continue;
      const al = (ND[(d2 * inv) >> 16] * a) >> 8;
      if (al > 0) put(x, y, col[0], col[1], col[2], al);
    }
  }
}

const lighten = (c, k) => [c[0] + (((255 - c[0]) * k) >> 8), c[1] + (((255 - c[1]) * k) >> 8), c[2] + (((255 - c[2]) * k) >> 8)];
const ease = (t, T) => {
  const e = ((t * 255) / T) | 0;
  return (e * e) >> 8;
};
const curveY = (w) => BASE_ROW * 16 - ((w * 23) >> 6 > 400 ? 400 : (w * 23) >> 6);

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  A = st.acc;
  const n = st.n;
  const hn = st.hn;
  const hv = st.hv;
  const px = st.px;
  const py = st.py;

  // the ground
  for (let y = 0; y < H; y++) {
    const c = y < GP_TOP ? BG_STAGE : BG_GRAPH;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      A[o] = c[0];
      A[o + 1] = c[1];
      A[o + 2] = c[2];
    }
  }

  // ---- the graph: the width of the hull at each angle
  const w = st.w;
  for (let c = 0; c < 64; c++) {
    let h = (w[c] * 23) >> 10;
    let fr = ((w[c] * 23) & 1023) >> 2;
    if (h >= BAR_MAX) {
      h = BAR_MAX;
      fr = 0;
    }
    for (let y = BASE_ROW - h; y < BASE_ROW; y++) {
      const k = 150 + (((BASE_ROW - y) * 106) >> 5);
      put(c, y, (BAR[0] * k) >> 8, (BAR[1] * k) >> 8, (BAR[2] * k) >> 8, 256);
    }
    if (h > 1) fillRect(c, BASE_ROW - h, c, BASE_ROW - h + 1, CURVE, 256);
    else if (h > 0) put(c, BASE_ROW - h, CURVE[0], CURVE[1], CURVE[2], 256);
    if (fr > 0) put(c, BASE_ROW - h - 1, CURVE[0], CURVE[1], CURVE[2], fr);
  }
  fillRect(0, BASE_ROW, 63, BASE_ROW, HAIR, 256);
  // what the curve holds, as ticks under it, and their flare
  const eMin = st.fMinT > 0 ? ease(st.fMinT, PASS_US) : 0;
  const eMax = st.fMaxT > 0 ? ease(st.fMaxT, PASS_US) : 0;
  const eRect = st.fRectT > 0 ? ease(st.fRectT, PASS_US) : 0;
  const ticks = [
    [st.cmin, MINC, eMin],
    [st.cmax, MAXC, eMax],
    [st.cA, AREAC, eRect],
    [(st.cA + 32) & 63, AREAC, eRect],
  ];
  for (const [c, col, e] of ticks) {
    if (hn < 3) break;
    fillRect(c, BASE_ROW + 1, c + 1, BASE_ROW + 3, col, 200 + ((e * 55) >> 8));
    if (e > 0) {
      fillRect(c, BASE_ROW + 4, c + 1, BASE_ROW + 5, col, e);
      dot(c * 16 + 16, curveY(w[c]), 88, col, e, GP_TOP, 127);
    }
  }
  // each pair is a marker running along the curve
  for (let p = 0; p < 4; p++) {
    const pal = st.pa[p] >> 4;
    if (pal === 0 || hn < 3) continue;
    const A32 = (st.theta + st.off[p]) >>> 0;
    const mx = (A32 >>> 22) & 1023;
    const mxp = mx < 8 ? 8 : mx > 1016 ? 1016 : mx;
    stroke(mxp, 98 * 16, mxp, BASE_ROW * 16, 2, PC[p], (120 * pal) >> 8, false, 0, 0, 96, BASE_ROW);
  }
  for (let p = 0; p < 4; p++) {
    const pal = st.pa[p] >> 4;
    if (pal === 0 || hn < 3) continue;
    const A32 = (st.theta + st.off[p]) >>> 0;
    const mx = (A32 >>> 22) & 1023;
    dot(mx, curveY(st.wp[p]), 56, PC[p], pal, GP_TOP, 127);
    dot(mx, curveY(st.wp[p]), 26, lighten(PC[p], 150), pal, GP_TOP, 127);
  }

  // ---- the cloud's hull: a faint fill and a 2 LED outline
  if (hn >= 3) {
    const xl = st.xl;
    const xr = st.xr;
    for (let y = 0; y <= STAGE_BOTTOM; y++) {
      xl[y] = 100000;
      xr[y] = -100000;
    }
    for (let j = 0; j < hn; j++) {
      const a = hv[j];
      const b = hv[j + 1 === hn ? 0 : j + 1];
      const ax = px[a];
      const ay = py[a];
      const bx = px[b];
      const by = py[b];
      if (ay === by) continue;
      const y0 = ay < by ? ay : by;
      const y1 = ay < by ? by : ay;
      const sl = (((bx - ax) * 4096) / (by - ay)) | 0;
      const r0 = (y0 + 7) >> 4;
      const r1 = ((y1 + 7) >> 4) - 1;
      for (let y = r0; y <= r1; y++) {
        const x = ax + ((((y * 16 + 8) - ay) * sl) >> 12);
        if (x < xl[y]) xl[y] = x;
        if (x > xr[y]) xr[y] = x;
      }
    }
    for (let y = 0; y <= STAGE_BOTTOM; y++) {
      if (xl[y] > xr[y]) continue;
      let x0 = (xl[y] + 7) >> 4;
      let x1 = (xr[y] - 8) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > 63) x1 = 63;
      for (let x = x0; x <= x1; x++) put(x, y, FILL[0], FILL[1], FILL[2], 256);
    }
    for (let j = 0; j < hn; j++) {
      const a = hv[j];
      const b = hv[j + 1 === hn ? 0 : j + 1];
      stroke(px[a], py[a], px[b], py[b], 1, EDGE, 235, false, 0, 0, 0, STAGE_BOTTOM);
    }
  }
  // ---- the points: corners of the hull brighter and larger, and larger the fewer there are
  const r0 = 28 + (((48 - n) * 20) >> 5);
  for (let i = 0; i < n; i++) {
    const v = st.vlit[i];
    const col = [PTC[0] + (((PTH[0] - PTC[0]) * v) >> 8), PTC[1] + (((PTH[1] - PTC[1]) * v) >> 8), PTC[2] + (((PTH[2] - PTC[2]) * v) >> 8)];
    dot(px[i], py[i], r0 + ((14 * v) >> 8), col, 165 + ((80 * v) >> 8), 0, STAGE_BOTTOM);
  }

  // ---- the calipers
  if (hn >= 3) {
    // the more pairs are shown, the fainter each line
    const sumPa = st.pa[0] + st.pa[1] + st.pa[2] + st.pa[3];
    const lineA = 256 - (((sumPa - 4096) * 22) >> 12);
    for (let p = 0; p < 4; p++) {
      const pal = st.pa[p] >> 4;
      if (pal === 0 || st.uid[p] < 0) continue;
      const u = st.uid[p];
      const l = st.lid[p];
      // the width between the two corners the pair touches
      stroke(px[u], py[u], px[l], py[l], 2, PC[p], (110 * pal) >> 8, false, 0, 0, 0, STAGE_BOTTOM);
      const a = (((st.theta + st.off[p]) >>> 0) >>> 23) & 1023;
      const tdx = (-SIN[a] * 3200) >> 14;
      const tdy = (SIN[(a + 256) & 1023] * 3200) >> 14;
      for (let s = 0; s < 2; s++) {
        const q = s ? l : u;
        const k = 2 * p + s;
        const boost = st.flT[k] > 0 ? ease(st.flT[k], FLASH_US) : 0;
        const col = boost > 0 ? lighten(PC[p], (boost * 140) >> 8) : PC[p];
        stroke(px[q] - tdx, py[q] - tdy, px[q] + tdx, py[q] + tdy, 0, col, ((((175 * lineA) >> 8) + ((80 * boost) >> 8)) * pal) >> 8, true, px[q], py[q], 0, STAGE_BOTTOM);
      }
    }
    // the edge a line has just left, glowing
    for (let k = 0; k < 8; k++) {
      if (st.flT[k] === 0) continue;
      const a = st.flA[k];
      const b = st.flB[k];
      if (a >= n || b >= n) continue;
      const e = ease(st.flT[k], FLASH_US);
      const col = lighten(PC[k >> 1], 120);
      stroke(px[a], py[a], px[b], py[b], 3, col, (e * 230) >> 8, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[a], py[a], 56, col, e >> 1, 0, STAGE_BOTTOM);
      dot(px[b], py[b], 56, col, e >> 1, 0, STAGE_BOTTOM);
    }
    // the finds
    if (eMin > 0 && st.fMinU < n && st.fMinL < n) {
      const u = st.fMinU;
      const l = st.fMinL;
      stroke(px[u], py[u], px[l], py[l], 3, MINC, eMin, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[u], py[u], 92, MINC, eMin, 0, STAGE_BOTTOM);
      dot(px[l], py[l], 92, MINC, eMin, 0, STAGE_BOTTOM);
    }
    if (eMax > 0 && st.fMaxU < n && st.fMaxL < n) {
      const u = st.fMaxU;
      const l = st.fMaxL;
      stroke(px[u], py[u], px[l], py[l], 3, MAXC, eMax, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[u], py[u], 92, MAXC, eMax, 0, STAGE_BOTTOM);
      dot(px[l], py[l], 92, MAXC, eMax, 0, STAGE_BOTTOM);
    }
    if (eRect > 0) {
      // the rectangle of least area: four support lines, two at the angle and two at right angles to it
      const a1 = st.fRectA & 1023;
      const n1x = SIN[(a1 + 256) & 1023];
      const n1y = SIN[a1];
      const n2x = -n1y;
      const n2y = n1x;
      support(st, a1);
      const h1 = SHI;
      const l1 = SLO;
      support(st, (a1 + 256) & 1023);
      const h2 = SHI;
      const l2 = SLO;
      const cx = [0, 0, 0, 0];
      const cy = [0, 0, 0, 0];
      const us2 = [l1, h1, h1, l1];
      const vs2 = [l2, l2, h2, h2];
      for (let q = 0; q < 4; q++) {
        cx[q] = Math.floor((us2[q] * n1x + vs2[q] * n2x) / 268435456);
        cy[q] = Math.floor((us2[q] * n1y + vs2[q] * n2y) / 268435456);
      }
      for (let q = 0; q < 4; q++) {
        const r = (q + 1) & 3;
        stroke(cx[q], cy[q], cx[r], cy[r], 3, AREAC, eRect, false, 0, 0, 0, STAGE_BOTTOM);
      }
      for (let q = 0; q < 4; q++) dot(cx[q], cy[q], 64, AREAC, eRect, 0, STAGE_BOTTOM);
    }
    // the corners each pair touches, the first pair's the largest, so that a corner shared by pairs shows each colour
    for (let p = 0; p < 4; p++) {
      const pal = st.pa[p] >> 4;
      if (pal === 0 || st.uid[p] < 0) continue;
      const rq = 66 - 9 * p;
      for (let s = 0; s < 2; s++) {
        const q = s ? st.lid[p] : st.uid[p];
        dot(px[q], py[q], rq, PC[p], pal, 0, STAGE_BOTTOM);
        dot(px[q], py[q], (rq * 5) >> 3, lighten(PC[p], 150), pal, 0, STAGE_BOTTOM);
      }
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, A[o], A[o + 1], A[o + 2]);
    }
}
