// ===== Patternflow pattern =====
// Title:   Light Table
// Family:  sandlight
// Idea:    Sand spread thin on a lit glass table lets the lamp through only where it lies thin, so an unseen hand drawing in it with a fingertip, three fingers or the side of the palm leaves glowing strokes edged by the dark ridges it pushes up, pinches sand from the thickest heap to trickle back as dark lines, and now and then smooths the whole table flat to start again.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sand animation on backlit glass, as Caroline Leaf began it in 1969 (year from memory); Beer-Lambert attenuation for the light through the sand and an angle of repose for the slumping; original code, pattern round 489.
// Round:   489
// ===============================
// @matrix 64x128
// @knobs Palm=-1..1, Depth=0..4, Grit=-1..1, Tint=-1..1
//
// Knob 1: Palm. What the hand draws with. At -1 only a fingertip and three fingers, so the table fills with fine grooves, combed lines and spirals; at the opening half the strokes are a fingertip's and half the side of the palm, which pushes broad bands clear with soft amber edges; at 1 nearly every stroke is a palm, and the hand levels the sand more often than it combs.
// Knob 2: Depth. How much sand lies on the table. At 0 about half a layer, so the table is pale sand and a stroke is white glass; at the opening a little over two layers of dark brown sand where only the strokes glow; at 4 four layers, nearly black, with tall ridges, and a palm no longer reaches the glass.
// Knob 3: Grit. How steep a wall of sand stands. At -1 fine dry sand whose walls slump, so a stroke blurs into a soft band within seconds; at the opening a wall stands in two or three LEDs; at 1 coarse sand holds sharp walls and its grain shows.
// Knob 4: Tint. The colour of the lamp under the glass: candle orange at -1, white at the opening, blue daylight at 1.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const LAYER = 256; // height of one layer of sand
const NT = 1024; // transmission table, a 32nd of a layer an entry
const RMAX = 11; // the widest tool
const PRE = 720; // steps before the first frame, 12 s
const XLO = 4 * 16; // where the hand keeps, in 16ths of an LED
const XHI = 59 * 16;
const YLO = 4 * 16;
const YHI = 123 * 16;

// gestures
const LIFT = 0;
const STROKE = 1;
const SPIRAL = 2;
const COMB = 3;
const DOTS = 4;
const POUR = 5;
const LEVEL = 6;
const WIPE = 7;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

// light through sand by depth, Q8, each channel its own Beer-Lambert rate:
// the sand drinks blue fastest, so a thin layer glows amber and a thick one is dark
const TR = new Int32Array(NT);
const TG = new Int32Array(NT);
const TB = new Int32Array(NT);
{
  let r = 32768;
  let g = 32768;
  let b = 32768;
  for (let k = 0; k < NT; k++) {
    TR[k] = r >> 7;
    TG[k] = g >> 7;
    TB[k] = b >> 7;
    r = Math.floor((r * 64319) / 65536);
    g = Math.floor((g * 63421) / 65536);
    b = Math.floor((b * 61565) / 65536);
  }
}

// how much of the sand's own face shows by depth: none where the lamp shines through
const OPR = new Int32Array(NT);
const OPG = new Int32Array(NT);
const OPB = new Int32Array(NT);
for (let k = 0; k < NT; k++) {
  const op = 256 - TG[k];
  OPR[k] = (70 * op) >> 8;
  OPG[k] = (52 * op) >> 8;
  OPB[k] = (36 * op) >> 8;
}

// the glass is brightest in the middle, Q8
const VIG = new Int32Array(N);
// a fixed grain in the sand, -128..127
const GRN = new Int32Array(N);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63;
    const dy = 2 * y - 127;
    const r2 = dx * dx * 4 + dy * dy;
    VIG[y * W + x] = 256 - ((r2 * 60) >> 15);
    let s = Math.imul(y * W + x + 1, 0x9e3779b1);
    s ^= s >>> 15;
    s = Math.imul(s, 0x85ebca77);
    s ^= s >>> 13;
    s = Math.imul(s, 0xc2b2ae3d);
    s ^= s >>> 16;
    GRN[y * W + x] = ((s >>> 24) & 255) - 128;
  }
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + ((n / x) | 0)) >> 1;
  }
  return x;
}

// discs for the tools, radius 1..RMAX: each cell and the cell just outside
// the rim that its sand is pushed to, straight out from the middle
const SOFF = new Int32Array(RMAX + 2);
const SCNT = new Int32Array(RMAX + 2);
const SDX = [];
const SDY = [];
const STX = [];
const STY = [];
for (let r = 1; r <= RMAX; r++) {
  SOFF[r] = SDX.length;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r + r) continue;
      SDX.push(dx);
      SDY.push(dy);
      if (d2 === 0) {
        STX.push(0);
        STY.push(0);
        continue;
      }
      const l8 = isqrt(d2 << 16);
      const nx = (r + 1) * dx * 256;
      const ny = (r + 1) * dy * 256;
      STX.push(((2 * nx + (nx >= 0 ? l8 : -l8)) / (2 * l8)) | 0);
      STY.push(((2 * ny + (ny >= 0 ? l8 : -l8)) / (2 * l8)) | 0);
    }
  }
  SCNT[r] = SDX.length - SOFF[r];
}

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
    init: false,
    seed: 1,
    tacc: 0,
    n: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    h: new Int32Array(N),
    // where the slide looks, a span of each row, this step and the next
    lo: new Int32Array(H).fill(W),
    hi: new Int32Array(H).fill(-1),
    nlo: new Int32Array(H).fill(W),
    nhi: new Int32Array(H).fill(-1),
    cr: new Int32Array(NT), // the lamp through the sand by depth, this frame
    cg: new Int32Array(NT),
    cb: new Int32Array(NT),
    tot: 0,
    clear: 0,
    lastWipe: 0,
    // the gesture under way
    gk: LIFT,
    gt: 0,
    gd: 30,
    gr: 2,
    gc: 200,
    gs: 0,
    gx: [0, 0, 0],
    gy: [0, 0, 0],
    ga: 0,
    gb: 0,
    gq: 0,
    carry: 0,
    rate: 0,
    hx: 1,
    hy: 0,
    tx: 256, // the hand's heading, Q8
    ty: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how deep the sand lies on average, by Depth
const depthOf = (st) => 128 + ((st.k2 * 112) >> 10);
// the steepest step between two cells that holds, by Grit
const slopeOf = (st) => 280 + ((st.k3 * 200) >> 12);
// how much the grain shows, by Grit
const grainOf = (st) => 40 + ((st.k3 * 24) >> 12);

// -------- the sand --------

// cells in rows y0..y1 and columns x0..x1 changed, so the slide looks at
// them and the cells beside them
function mark(lo, hi, y0, y1, x0, x1) {
  const a = y0 - 1 < 0 ? 0 : y0 - 1;
  const b = y1 + 1 > H - 1 ? H - 1 : y1 + 1;
  const l = x0 - 1 < 0 ? 0 : x0 - 1;
  const r = x1 + 1 > W - 1 ? W - 1 : x1 + 1;
  if (l > r) return;
  for (let y = a; y <= b; y++) {
    if (l < lo[y]) lo[y] = l;
    if (r > hi[y]) hi[y] = r;
  }
}

function clampX(x) {
  return x < 0 ? 0 : x > W - 1 ? W - 1 : x;
}
function clampY(y) {
  return y < 0 ? 0 : y > H - 1 ? H - 1 : y;
}

// a tool of radius r pressed at a cell: each cell inside gives cut/256 of
// its sand to the cell just outside the rim, the middle one ahead
function push(st, cx, cy, r, cut) {
  const h = st.h;
  const o = SOFF[r];
  const c = SCNT[r];
  mark(st.lo, st.hi, cy - r - 1, cy + r + 1, cx - r - 1, cx + r + 1);
  for (let e = 0; e < c; e++) {
    const x = cx + SDX[o + e];
    const y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const i = y * W + x;
    const q = (h[i] * cut) >> 8;
    if (q <= 0) continue;
    let tx;
    let ty;
    if (SDX[o + e] === 0 && SDY[o + e] === 0) {
      tx = cx + st.hx * (r + 1);
      ty = cy + st.hy * (r + 1);
    } else {
      tx = cx + STX[o + e];
      ty = cy + STY[o + e];
    }
    tx = clampX(tx);
    ty = clampY(ty);
    h[i] -= q;
    h[ty * W + tx] += q;
  }
}

// a pinch: all the sand inside the disc goes into the hand
function grab(st, cx, cy, r) {
  const h = st.h;
  const o = SOFF[r];
  const c = SCNT[r];
  mark(st.lo, st.hi, cy - r, cy + r, cx - r, cx + r);
  for (let e = 0; e < c; e++) {
    const x = cx + SDX[o + e];
    const y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const i = y * W + x;
    st.carry += h[i];
    h[i] = 0;
  }
}

// a trickle from the hand, spread over three by three cells
function drop(st, cx, cy, a) {
  if (a <= 0) return;
  const h = st.h;
  mark(st.lo, st.hi, cy - 1, cy + 1, cx - 1, cx + 1);
  let left = a;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const w = dx === 0 || dy === 0 ? 2 : 1;
      const q = (a * w) >> 4;
      const x = clampX(cx + dx);
      const y = clampY(cy + dy);
      h[y * W + x] += q;
      left -= q;
    }
  }
  h[clampY(cy) * W + clampX(cx)] += left;
}

// the flat of the hand: each cell inside moves a share of the way to a level,
// the disc's own mean when to is below 0, which keeps the sand where it is,
// or to, which spreads it from wherever it is thick to wherever it is thin
function level(st, cx, cy, r, sh, to) {
  const h = st.h;
  const o = SOFF[r];
  const c = SCNT[r];
  let sum = 0;
  let cnt = 0;
  for (let e = 0; e < c; e++) {
    const x = cx + SDX[o + e];
    const y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    sum += h[y * W + x];
    cnt++;
  }
  if (cnt === 0) return;
  mark(st.lo, st.hi, cy - r, cy + r, cx - r, cx + r);
  const mean = to < 0 ? (sum / cnt) | 0 : to;
  let moved = 0;
  for (let e = 0; e < c; e++) {
    const x = cx + SDX[o + e];
    const y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const i = y * W + x;
    const d = (mean - h[i]) >> sh;
    h[i] += d;
    moved += d;
  }
  if (to >= 0) return;
  // what the rounding moved goes back where the hand is
  const i = clampY(cy) * W + clampX(cx);
  h[i] -= moved;
  if (h[i] < 0) h[i] = 0;
}

// sand slides down any step steeper than the slope; the passes alternate
// direction so neither way is favoured. A row where nothing moved last time
// and nothing beside it changed since holds still, so the pass skips it.
function slide(h, i, j, s) {
  const d = h[i] - h[j];
  if (d > s) {
    const m = (d - s) >> 2;
    h[i] -= m;
    h[j] += m;
    return m;
  }
  if (d < -s) {
    const m = (-d - s) >> 2;
    h[i] += m;
    h[j] -= m;
    return m;
  }
  return 0;
}

function relax(st) {
  const h = st.h;
  const lo = st.lo;
  const hi = st.hi;
  const nlo = st.nlo;
  const nhi = st.nhi;
  const s = slopeOf(st);
  if ((st.n & 1) === 0) {
    for (let y = 0; y < H; y++) {
      const x0 = lo[y];
      const x1 = hi[y];
      if (x0 > x1) continue;
      let ml = W;
      let mh = -1;
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (x < W - 1 && slide(h, i, i + 1, s) !== 0) {
          if (x < ml) ml = x;
          mh = x + 1;
        }
        if (y < H - 1 && slide(h, i, i + W, s) !== 0) {
          if (x < ml) ml = x;
          if (x > mh) mh = x;
        }
      }
      if (mh >= 0) mark(nlo, nhi, y - 1, y + 1, ml, mh);
    }
  } else {
    for (let y = H - 1; y >= 0; y--) {
      const x0 = lo[y];
      const x1 = hi[y];
      if (x0 > x1) continue;
      let ml = W;
      let mh = -1;
      for (let x = x1; x >= x0; x--) {
        const i = y * W + x;
        if (x > 0 && slide(h, i, i - 1, s) !== 0) {
          ml = x - 1;
          if (x > mh) mh = x;
        }
        if (y > 0 && slide(h, i, i - W, s) !== 0) {
          if (x < ml) ml = x;
          if (x > mh) mh = x;
        }
      }
      if (mh >= 0) mark(nlo, nhi, y - 1, y + 1, ml, mh);
    }
  }
  lo.set(nlo);
  hi.set(nhi);
  nlo.fill(W);
  nhi.fill(-1);
}

// count the sand and the glowing cells, and bring the sand to the depth Depth asks
function recount(st) {
  const h = st.h;
  let tot = 0;
  let clear = 0;
  for (let i = 0; i < N; i++) {
    tot += h[i];
    if (h[i] < 48) clear++;
  }
  st.tot = tot;
  st.clear = (clear * 4096) >> 13;
  const want = depthOf(st) * N;
  let a = ((want - tot) / N) | 0;
  if (a > 64) a = 64;
  if (a < -64) a = -64;
  if (a > 2 || a < -2) {
    for (let i = 0; i < N; i++) {
      const v = h[i] + a;
      h[i] = v < 0 ? 0 : v;
    }
    mark(st.lo, st.hi, 0, H - 1, 0, W - 1);
  }
}

// -------- the hand --------

const between = (st, lo, hi) => lo + rndInt(st, hi - lo + 1);

// a point on the gesture's curve, u in 4096ths, 16ths of an LED
function bez(st, u) {
  const a = (4096 - u) >> 4;
  const b = u >> 4;
  const aa = a * a;
  const ab = 2 * a * b;
  const bb = b * b;
  const x = (aa * st.gx[0] + ab * st.gx[1] + bb * st.gx[2]) >> 16;
  const y = (aa * st.gy[0] + ab * st.gy[1] + bb * st.gy[2]) >> 16;
  const dx = (st.gx[1] - st.gx[0]) * a + (st.gx[2] - st.gx[1]) * b;
  const dy = (st.gy[1] - st.gy[0]) * a + (st.gy[2] - st.gy[1]) * b;
  return [x, y, dx, dy];
}

// the heading the hand moves along, Q8, and its nearest of eight directions
function heading(st, dx, dy) {
  let ax = dx < 0 ? -dx : dx;
  let ay = dy < 0 ? -dy : dy;
  // keep the square under 2^30
  while (ax > 16383 || ay > 16383) {
    dx >>= 1;
    dy >>= 1;
    ax >>= 1;
    ay >>= 1;
  }
  const l = isqrt(dx * dx + dy * dy);
  if (l === 0) return;
  st.tx = ((dx * 256) / l) | 0;
  st.ty = ((dy * 256) / l) | 0;
  st.hx = ax * 2 > ay ? (dx > 0 ? 1 : -1) : 0;
  st.hy = ay * 2 > ax ? (dy > 0 ? 1 : -1) : 0;
}

function randomPoint(st, xy) {
  xy[0] = between(st, XLO, XHI);
  xy[1] = between(st, YLO, YHI);
}

function setCurve(st, len16) {
  // start anywhere, a bend, and an end about len16 away
  const p = [0, 0];
  randomPoint(st, p);
  const a = rndInt(st, 4096);
  const ex = p[0] + ((SIN[(a + 1024) & 4095] * len16) >> 14);
  const ey = p[1] + ((SIN[a] * len16) >> 14);
  st.gx[0] = p[0];
  st.gy[0] = p[1];
  st.gx[2] = ex < XLO ? XLO : ex > XHI ? XHI : ex;
  st.gy[2] = ey < YLO ? YLO : ey > YHI ? YHI : ey;
  const mx = (st.gx[0] + st.gx[2]) >> 1;
  const my = (st.gy[0] + st.gy[2]) >> 1;
  const bend = ((between(st, 0, 8192) - 4096) * len16) >> 13;
  // the bend goes off sideways from the chord
  const cx = mx - (((st.gy[2] - st.gy[0]) * bend) >> 10);
  const cy = my + (((st.gx[2] - st.gx[0]) * bend) >> 10);
  st.gx[1] = cx < XLO ? XLO : cx > XHI ? XHI : cx;
  st.gy[1] = cy < YLO ? YLO : cy > YHI ? YHI : cy;
}

function curveLen(st) {
  const d1 = isqrt(((st.gx[1] - st.gx[0]) >> 4) ** 2 + ((st.gy[1] - st.gy[0]) >> 4) ** 2);
  const d2 = isqrt(((st.gx[2] - st.gx[1]) >> 4) ** 2 + ((st.gy[2] - st.gy[1]) >> 4) ** 2);
  return d1 + d2;
}

// whether the hand reaches for its palm this time, by Palm
const palmy = (st) => rndInt(st, 8192) < st.k1 + 4096;

function choose(st) {
  const c = st.clear;
  let k;
  if (st.n - st.lastWipe > st.gq && st.gq > 0) k = WIPE;
  else if (c > 900) k = rndInt(st, 8) < 5 ? POUR : LEVEL;
  else if (c < 100) k = rndInt(st, 4) < 3 ? STROKE : SPIRAL;
  else {
    const p = (st.k1 + 4096) >> 1; // 0..4096, the palm's share
    const wComb = 600 - ((p * 450) >> 12);
    const wLevel = 120 + ((p * 380) >> 12);
    const w = [1100, 640, wComb, 520, 620, wLevel];
    const kinds = [STROKE, SPIRAL, COMB, DOTS, POUR, LEVEL];
    let sum = 0;
    for (let j = 0; j < 6; j++) sum += w[j];
    let r = rndInt(st, sum);
    k = STROKE;
    for (let j = 0; j < 6; j++) {
      if (r < w[j]) {
        k = kinds[j];
        break;
      }
      r -= w[j];
    }
  }
  st.gk = k;
  st.gt = 0;
  const palm = palmy(st);
  if (k === STROKE) {
    st.gr = palm ? between(st, 4, 6) : between(st, 1, 2);
    st.gc = palm ? between(st, 60, 110) : between(st, 200, 250);
    setCurve(st, between(st, 30, 90) * 16);
    st.gd = (curveLen(st) * (palm ? 28 : 20)) >> 4;
  } else if (k === COMB) {
    st.gr = 1;
    st.gs = between(st, 4, 6);
    st.gc = between(st, 170, 240);
    setCurve(st, between(st, 40, 100) * 16);
    st.gd = (curveLen(st) * 22) >> 4;
  } else if (k === SPIRAL) {
    st.gr = palm ? between(st, 3, 5) : between(st, 1, 2);
    st.gc = between(st, 170, 240);
    const p = [0, 0];
    randomPoint(st, p);
    const rr = between(st, 10, 24) * 16;
    st.gx[0] = p[0] < XLO + rr ? XLO + rr : p[0] > XHI - rr ? XHI - rr : p[0];
    st.gy[0] = p[1] < YLO + rr ? YLO + rr : p[1] > YHI - rr ? YHI - rr : p[1];
    st.gx[1] = between(st, 2, 4) * 16; // inner radius
    st.gx[2] = rr; // outer radius
    st.ga = rndInt(st, 4096); // starting angle
    st.gb = (rndInt(st, 2) === 0 ? 1 : -1) * between(st, 5000, 9000); // how far it turns
    st.gd = ((rr >> 4) * 13 * between(st, 5, 9)) >> 4;
  } else if (k === DOTS) {
    st.gr = palm ? between(st, 3, 5) : between(st, 2, 3);
    st.gc = 210;
    st.gs = between(st, 4, 8); // how many
    setCurve(st, between(st, 30, 80) * 16);
    st.gd = st.gs * 16;
  } else if (k === POUR) {
    // a pinch from the thickest of a few places, then a trickle
    let best = 0;
    let bi = 0;
    for (let j = 0; j < 24; j++) {
      const x = between(st, 4, 59);
      const y = between(st, 4, 123);
      const v = st.h[y * W + x];
      if (v > best) {
        best = v;
        bi = y * W + x;
      }
    }
    st.carry = 0;
    grab(st, bi & (W - 1), bi >> 6, between(st, 3, 4));
    setCurve(st, between(st, 30, 80) * 16);
    st.gd = (curveLen(st) * 30) >> 4;
    st.rate = ((st.carry / (st.gd > 0 ? st.gd : 1)) | 0) + 1;
  } else if (k === LEVEL) {
    st.gr = between(st, 8, 11);
    setCurve(st, between(st, 20, 50) * 16);
    st.gd = (curveLen(st) * 28) >> 4;
  } else {
    // the whole table, row by row, six rows of a sweep each
    st.gr = RMAX;
    st.gd = 6 * 110;
    st.lastWipe = st.n;
    st.gq = 10800 + rndInt(st, 7200);
  }
  if (st.gd < 8) st.gd = 8;
}

function lift(st) {
  st.gk = LIFT;
  st.gt = 0;
  st.gd = between(st, 6, 30);
}

function hand(st) {
  if (st.gk === LIFT) {
    st.gt++;
    if (st.gt >= st.gd) choose(st);
    return;
  }
  const u = ((st.gt * 4096) / st.gd) | 0;
  const k = st.gk;
  if (k === STROKE || k === LEVEL || k === POUR) {
    const p = bez(st, u);
    heading(st, p[2], p[3]);
    const cx = (p[0] + 8) >> 4;
    const cy = (p[1] + 8) >> 4;
    if (k === STROKE) push(st, cx, cy, st.gr, st.gc);
    else if (k === LEVEL) level(st, cx, cy, st.gr, 2, -1);
    else {
      const a = st.carry < st.rate ? st.carry : st.rate;
      st.carry -= a;
      drop(st, cx, cy, a);
    }
  } else if (k === COMB) {
    const p = bez(st, u);
    heading(st, p[2], p[3]);
    for (let f = -1; f <= 1; f++) {
      const ox = (-st.ty * st.gs * f) >> 4;
      const oy = (st.tx * st.gs * f) >> 4;
      push(st, (p[0] + ox + 8) >> 4, (p[1] + oy + 8) >> 4, 1, st.gc);
    }
  } else if (k === SPIRAL) {
    const ang = (st.ga + ((st.gb * u) >> 12)) & 4095;
    const rr = st.gx[1] + (((st.gx[2] - st.gx[1]) * u) >> 12);
    const x = st.gx[0] + ((SIN[(ang + 1024) & 4095] * rr) >> 14);
    const y = st.gy[0] + ((SIN[ang] * rr) >> 14);
    const s = st.gb > 0 ? 1 : -1;
    heading(st, -SIN[ang] * s, SIN[(ang + 1024) & 4095] * s);
    push(st, (x + 8) >> 4, (y + 8) >> 4, st.gr, st.gc);
  } else if (k === DOTS) {
    const per = 16;
    const j = (st.gt / per) | 0;
    const ph = st.gt - j * per;
    if (ph < 9) {
      const uj = (((j * 2 + 1) * 4096) / (st.gs * 2)) | 0;
      const p = bez(st, uj);
      const r = 1 + (((st.gr - 1) * ph) / 8 | 0);
      push(st, (p[0] + 8) >> 4, (p[1] + 8) >> 4, r, st.gc);
    }
  } else {
    // the wipe: six rows, swept across and back with the flat hand, which
    // wavers a little and spreads the sand to the table's mean depth
    const row = (st.gt / 110) | 0;
    const ph = st.gt - row * 110;
    const to = (st.tot / N) | 0;
    const y = 10 + row * 21 + ((SIN[(ph * 41 + row * 1365) & 4095] * 3) >> 14);
    const xx = row & 1 ? 63 - ((ph * 64) / 110 | 0) : (ph * 64) / 110 | 0;
    st.hx = row & 1 ? -1 : 1;
    st.hy = 0;
    level(st, xx, y, RMAX, 1, to);
    level(st, xx, y + 10 > H - 1 ? H - 1 : y + 10, RMAX - 2, 1, to);
  }
  st.gt++;
  if (st.gt > st.gd) lift(st);
}

function step(st) {
  st.n++;
  hand(st);
  relax(st);
  if (st.n % 15 === 0) recount(st);
}

// a layer spread by hand, with a few soft swirls in it, then a drawing begun
function begin(st) {
  st.seed = rnd32() | 1;
  const h = st.h;
  const d = depthOf(st);
  const p1 = rndInt(st, 4096);
  const p2 = rndInt(st, 4096);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const s = SIN[(x * 37 + y * 11 + p1) & 4095] + SIN[(y * 23 - x * 19 + p2) & 4095];
      h[y * W + x] = d + ((s * d) >> 17);
    }
  }
  mark(st.lo, st.hi, 0, H - 1, 0, W - 1);
  st.n = 0;
  st.lastWipe = 0;
  st.gq = 7200 + rndInt(st, 7200);
  recount(st);
  lift(st);
  for (let s = 0; s < PRE; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// the lamp: neutral at the middle, warm one way, cool the other
function lamp(k4) {
  const nR = 250;
  const nG = 244;
  const nB = 228;
  if (k4 < 0) {
    const a = -k4;
    return [nR + (((255 - nR) * a) >> 12), nG + (((150 - nG) * a) >> 12), nB + (((56 - nB) * a) >> 12)];
  }
  return [nR + (((150 - nR) * k4) >> 12), nG + (((204 - nG) * k4) >> 12), nB + (((255 - nB) * k4) >> 12)];
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const h = st.h;
  const L = lamp(st.k4);
  const LR = L[0];
  const LG = L[1];
  const LB = L[2];
  const gam = grainOf(st);
  const cr = st.cr;
  const cg = st.cg;
  const cb = st.cb;
  for (let k = 0; k < NT; k++) {
    cr[k] = (LR * TR[k]) >> 8;
    cg[k] = (LG * TG[k]) >> 8;
    cb[k] = (LB * TB[k]) >> 8;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = h[i];
      const hl = x > 0 ? h[i - 1] : v;
      const hr = x < W - 1 ? h[i + 1] : v;
      const hu = y > 0 ? h[i - W] : v;
      const hd = y < H - 1 ? h[i + W] : v;
      // light spreads a little in the sand, so an LED sees its neighbours' depth too
      let he = ((4 * v + hl + hr + hu + hd) >> 3) + ((GRN[i] * gam) >> 8);
      if (he < 0) he = 0;
      let k = he >> 3;
      if (k > NT - 1) k = NT - 1;
      const vg = VIG[i];
      let r = (cr[k] * vg) >> 8;
      let g = (cg[k] * vg) >> 8;
      let b = (cb[k] * vg) >> 8;
      // the sand's own face, lit faintly from above and the left
      let e = 28 + ((hr - hl + hd - hu) >> 5);
      if (e < 0) e = 0;
      if (e > 64) e = 64;
      r += (OPR[k] * e) >> 7;
      g += (OPG[k] * e) >> 7;
      b += (OPB[k] * e) >> 7;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
