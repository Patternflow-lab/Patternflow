// ===== Patternflow pattern =====
// Title:   Glaze Search
// Family:  glazesearch
// Idea:    A hidden picture of drifting colour is painted again and again out of a fixed number of translucent shapes: each new shape is the best of a few random throws aimed where the painting is furthest from the picture, laid over the others in whichever of the picture's eight inks, at whatever strength, brings the two nearest, and the oldest shape is lifted away, so the painting is always a handful of glazes chasing a picture nobody sees.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 446; picture approximation by greedy random search over translucent primitives, as in Michael Fogleman's Primitive (2016)
// Round:   446
// ===============================
// @matrix 64x128
// @knobs Shape=-1..2, Budget=0..4, Glaze=-1..1, Tries=-1..1
//
// Knob 1: Shape. What the painting is cut from: at -1 upright rectangles, at 0 ellipses, at 1 triangles, at 2 thin strokes at any angle. Between two stops each throw takes one or the other, in proportion.
// Knob 2: Budget. How many shapes the painting may hold at once: 3 at 0, 24 at 2, 90 at 4. With few, the picture is a few broad glazes that stay about 3 s each; with many, small shapes pick out its edges.
// Knob 3: Glaze. How much each shape covers what is under it, from a thin glaze at -1 that takes many layers to build a colour to opaque cut paper at 1.
// Knob 4: Tries. How many random throws a shape is chosen from: 1 at -1, 8 at 0, 36 at 1. Each throw is aimed at the worst of four LEDs looked at. With one, a shape keeps whatever size and slant it was thrown with and only its colour is chosen; with many, the best of them is laid, and a shape comes less often.

const W = 64;
const H = 128;
const N = W * H;
const KMAX = 90; // shapes the painting can hold
const NB = 5; // blobs of colour in the hidden picture
const BR = [400, 330, 270, 210, 160]; // their sizes, 16ths of an LED
const TICK = 33333; // microseconds a step
const EVAL = 6; // throws weighed in a step
const AIM = 4; // LEDs looked at to aim a throw
const SPOT = 5; // spots looked at to place a blob
const WARM = 240; // steps run before the first frame: 8 s
const NONE = 255; // a row a shape does not reach

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// the sine of a phase that turns 2^24 a turn, Q15
const sinP = (p) => SIN[(p >> 12) & 4095];

// a blob's light against its distance² over its radius², 128ths: 256 e^-(i/128), less what is left at 4
const GAU = new Int32Array(512);
{
  let g = 256 * 256;
  for (let i = 0; i < 512; i++) {
    GAU[i] = Math.max(0, (g >> 8) - 5);
    g = Math.floor((g * 65026) / 65536);
  }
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
// division rounded down and up for a divisor above 0, the same in the twin
const fdiv = (a, b) => Math.floor(a / b);
const cdiv = (a, b) => -Math.floor(-a / b);

// the hidden picture's colours, red, green, blue: amber, rose, azure, lime, violet, gold, teal, coral
// prettier-ignore
const PAL = [255, 140, 30, 255, 60, 120, 40, 140, 255, 140, 255, 60, 170, 80, 255, 255, 210, 60, 30, 230, 190, 255, 100, 70];
const NPAL = 8;
// each ink's length squared, whole and over 256, to find the ink nearest a colour
const PN = [];
const PN2 = [];
for (let i = 0; i < NPAL; i++) {
  PN.push(PAL[i * 3] * PAL[i * 3] + PAL[i * 3 + 1] * PAL[i * 3 + 1] + PAL[i * 3 + 2] * PAL[i * 3 + 2]);
  PN2.push(PN[i] >> 8);
}
// the shapes kept, the glaze and the throws, at nine places on their knobs
const BUDGET = [3, 5, 8, 14, 24, 36, 52, 70, 90];
const ALPHA = [38, 56, 80, 108, 140, 168, 196, 226, 256];
const TRIES = [1, 2, 3, 5, 8, 12, 18, 26, 36];
// and the most a throw adds to its 3 LEDs, 16ths of an LED: a painting of few shapes throws them larger
const REACH = [960, 880, 800, 720, 640, 560, 480, 420, 360];
// and the fewest steps between two shapes: a painting of few shapes keeps each about 3 s
const PACE = [29, 17, 10, 5, 1, 1, 1, 1, 1];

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

function lerp9(tab, t) {
  const p = t * 8;
  const i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    T: new Uint8Array(N * 3), // the hidden picture
    C: new Uint8Array(N * 3), // the painting
    trow: 0, // the next rows of the picture to bring up to date
    // the blobs: where they rest, how far and how fast they wander, their size and colour
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    ax: new Int32Array(NB),
    ay: new Int32Array(NB),
    p1: new Int32Array(NB),
    p2: new Int32Array(NB),
    r1: new Int32Array(NB),
    r2: new Int32Array(NB),
    br: new Int32Array(NB),
    bc: new Int32Array(NB),
    BX: new Int32Array(NB), // where each is this step, 16ths of an LED
    BY: new Int32Array(NB),
    IR: new Int32Array(NB), // 128 * 65536 over its radius²
    jump: 0,
    // the shapes, oldest at tail: the rows each reaches, its span on each row, colour and glaze
    SY0: new Int32Array(KMAX),
    SY1: new Int32Array(KMAX),
    SA: new Uint8Array(KMAX * H),
    SB: new Uint8Array(KMAX * H),
    SR: new Int32Array(KMAX),
    SG: new Int32Array(KMAX),
    SBL: new Int32Array(KMAX),
    SAL: new Int32Array(KMAX),
    tail: 0,
    count: 0,
    // the throw being weighed and the best so far
    CA: new Uint8Array(H),
    CB: new Uint8Array(H),
    BA: new Uint8Array(H),
    BB: new Uint8Array(H),
    cy0: 0,
    cy1: -1,
    by0: 0,
    by1: -1,
    bestD: 0,
    bestR: 0,
    bestG: 0,
    bestB: 0,
    tries: 0, // throws made for this shape
    since: 0, // steps since the last shape was laid
    lay: false, // the best throw waits to be laid
    newest: -1,
    flash: 0,
    VX: new Int32Array(4), // a throw's corners, 16ths of an LED
    VY: new Int32Array(4),
    k1: 4096,
    k2: 2458,
    k3: 1638,
    k4: 2048,
  };
}

// ---- the hidden picture ----

function blob(st, j) {
  // it goes where the others are not: the farthest of a few spots from the middles of the others
  let far = -1;
  for (let t = 0; t < SPOT; t++) {
    const x = 160 + rndInt(st, 705);
    const y = 240 + rndInt(st, 1569);
    let m = 0x7fffffff;
    for (let i = 0; i < NB; i++) {
      if (i === j || st.bc[i] < 0) continue;
      const dx = x - st.bx[i];
      const dy = y - st.by[i];
      const d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > far) {
      far = m;
      st.bx[j] = x;
      st.by[j] = y;
    }
  }
  st.ax[j] = 160 + rndInt(st, 321); // it wanders 10 to 30 LEDs either way across, 15 to 45 up and down
  st.ay[j] = 240 + rndInt(st, 481);
  // but its middle stays on the panel
  st.ax[j] = Math.min(st.ax[j], st.bx[j], 1024 - st.bx[j]);
  st.ay[j] = Math.min(st.ay[j], st.by[j], 2048 - st.by[j]);
  st.p1[j] = rndInt(st, 65536) << 8;
  st.p2[j] = rndInt(st, 65536) << 8;
  st.r1[j] = 3000 + rndInt(st, 6000); // across and back in 1 to 3 minutes
  st.r2[j] = 2400 + rndInt(st, 4800);
  // each place in the picture keeps one size, 25 LEDs to 10 across its middle, so the picture holds the same light whichever blobs it has
  st.br[j] = BR[j];
  let c = rndInt(st, NPAL);
  for (let i = 0; i < NB; i++) if (i !== j && st.bc[i] === c) c = (c + 1 + rndInt(st, NPAL - 1)) % NPAL;
  st.bc[j] = c;
  st.IR[j] = Math.floor(8388608 / ((st.br[j] * st.br[j]) >> 4));
}

function moveBlobs(st) {
  for (let j = 0; j < NB; j++) {
    st.p1[j] = (st.p1[j] + st.r1[j]) & 0xffffff;
    st.p2[j] = (st.p2[j] + st.r2[j]) & 0xffffff;
    st.BX[j] = st.bx[j] + ((sinP(st.p1[j]) * st.ax[j]) >> 15);
    st.BY[j] = st.by[j] + ((sinP(st.p2[j]) * st.ay[j]) >> 15);
  }
}

// bring rows y0..y1 of the hidden picture up to date
function pictureRows(st, y0, y1) {
  const { T, BX, BY, br, bc, IR } = st;
  for (let y = y0; y <= y1; y++) {
    const Y = y * 16 + 8;
    // a dark ground, navy at the top easing to plum at the foot
    const gr = 4 + ((y * 14) >> 7);
    const gg = 3;
    const gb = 18 - ((y * 6) >> 7);
    for (let x = 0; x < W; x++) {
      const X = x * 16 + 8;
      let r = gr;
      let g = gg;
      let b = gb;
      for (let j = 0; j < NB; j++) {
        const R2 = br[j] << 1;
        const dx = X - BX[j];
        const dy = Y - BY[j];
        if (dx >= R2 || dx <= -R2 || dy >= R2 || dy <= -R2) continue;
        const i = (((dx * dx + dy * dy) >> 4) * IR[j]) >> 16;
        if (i >= 512) continue;
        // flat-topped: the light falls as e^-((d/r)^4 / 2), a full colour with a short fringe
        const i2 = (i * i) >> 8;
        if (i2 >= 512) continue;
        const w = GAU[i2];
        const c = bc[j] * 3;
        r += (PAL[c] * w) >> 8;
        g += (PAL[c + 1] * w) >> 8;
        b += (PAL[c + 2] * w) >> 8;
      }
      const q = (y * W + x) * 3;
      T[q] = r > 255 ? 255 : r;
      T[q + 1] = g > 255 ? 255 : g;
      T[q + 2] = b > 255 ? 255 : b;
    }
  }
}

// ---- throws ----

// the span of a convex polygon of n corners on every row, into A and B; returns false if it misses the panel
function polySpans(st, n, A, B) {
  const { VX, VY } = st;
  let ymin = VY[0];
  let ymax = VY[0];
  for (let k = 1; k < n; k++) {
    if (VY[k] < ymin) ymin = VY[k];
    if (VY[k] > ymax) ymax = VY[k];
  }
  let y0 = cdiv(ymin - 8, 16);
  let y1 = fdiv(ymax - 8, 16);
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  st.cy0 = y0;
  st.cy1 = y1;
  let any = false;
  for (let y = y0; y <= y1; y++) {
    const Y = y * 16 + 8;
    let xmin = 1 << 20;
    let xmax = -(1 << 20);
    for (let k = 0; k < n; k++) {
      let xa = VX[k];
      let ya = VY[k];
      let xb = VX[(k + 1) % n];
      let yb = VY[(k + 1) % n];
      if (ya === yb) continue;
      if (ya > yb) {
        const tx = xa;
        xa = xb;
        xb = tx;
        const ty = ya;
        ya = yb;
        yb = ty;
      }
      if (Y < ya || Y > yb) continue;
      const X = xa + fdiv((Y - ya) * (xb - xa), yb - ya);
      if (X < xmin) xmin = X;
      if (X > xmax) xmax = X;
    }
    let xs = cdiv(xmin - 8, 16);
    let xe = fdiv(xmax - 8, 16);
    if (xs < 0) xs = 0;
    if (xe > W - 1) xe = W - 1;
    if (xmin > xmax || xs > xe) {
      A[y] = NONE;
      B[y] = 0;
    } else {
      A[y] = xs;
      B[y] = xe;
      any = true;
    }
  }
  return any;
}

// the span of an ellipse on every row
function ellipseSpans(st, cx, cy, rx, ry, A, B) {
  let y0 = cdiv(cy - ry - 8, 16);
  let y1 = fdiv(cy + ry - 8, 16);
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  st.cy0 = y0;
  st.cy1 = y1;
  let any = false;
  const ry2 = ry * ry;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy;
    const e = ry2 - dy * dy;
    if (e < 0) {
      A[y] = NONE;
      B[y] = 0;
      continue;
    }
    const hw = fdiv(rx * isqrt(e), ry);
    let xs = cdiv(cx - hw - 8, 16);
    let xe = fdiv(cx + hw - 8, 16);
    if (xs < 0) xs = 0;
    if (xe > W - 1) xe = W - 1;
    if (xs > xe) {
      A[y] = NONE;
      B[y] = 0;
    } else {
      A[y] = xs;
      B[y] = xe;
      any = true;
    }
  }
  return any;
}

// throw one shape of the kind Shape gives, into CA and CB
function throwShape(st) {
  const p = st.k1;
  const s0 = p >> 12;
  let kind = s0 >= 3 ? 3 : s0;
  if (s0 < 3 && rndInt(st, 4096) < (p & 4095)) kind = s0 + 1;
  // it is thrown at the worst of a few LEDs picked at random: where the painting is furthest from the picture
  const { T, C } = st;
  let cx = 0;
  let cy = 0;
  let worst = -1;
  for (let s = 0; s < AIM; s++) {
    const x = rndInt(st, W);
    const y = rndInt(st, H);
    const q = (y * W + x) * 3;
    const e = Math.abs(C[q] - T[q]) + Math.abs(C[q + 1] - T[q + 1]) + Math.abs(C[q + 2] - T[q + 2]);
    if (e > worst) {
      worst = e;
      cx = x * 16 + 8;
      cy = y * 16 + 8;
    }
  }
  // sizes run from 3 LEDs to 43 at the opening budget, most of them small
  const sz = 48 + ((rndInt(st, 256) * rndInt(st, 256) * lerp9(REACH, st.k2)) >> 16);
  const { VX, VY } = st;
  if (kind === 0) {
    const hx = 8 + ((sz * rndInt(st, 257)) >> 8);
    const hy = 8 + ((((sz * 3) >> 1) * rndInt(st, 257)) >> 8);
    VX[0] = cx - hx;
    VY[0] = cy - hy;
    VX[1] = cx + hx;
    VY[1] = cy - hy;
    VX[2] = cx + hx;
    VY[2] = cy + hy;
    VX[3] = cx - hx;
    VY[3] = cy + hy;
    return polySpans(st, 4, st.CA, st.CB);
  }
  if (kind === 1) {
    const rx = 12 + ((sz * rndInt(st, 257)) >> 8);
    const ry = 12 + ((((sz * 3) >> 1) * rndInt(st, 257)) >> 8);
    return ellipseSpans(st, cx, cy, rx, ry, st.CA, st.CB);
  }
  if (kind === 2) {
    for (let k = 0; k < 3; k++) {
      VX[k] = cx + (((rndInt(st, 513) - 256) * sz * 2) >> 8);
      VY[k] = cy + (((rndInt(st, 513) - 256) * sz * 3) >> 8);
    }
    return polySpans(st, 3, st.CA, st.CB);
  }
  // a stroke: a long thin quad at any angle
  const a = rndInt(st, 2048);
  const c = SIN[(a + 1024) & 4095];
  const s = SIN[a & 4095];
  const L = sz + (sz >> 1);
  const w = 10 + rndInt(st, 20);
  const lx = (c * L) >> 15;
  const ly = (s * L) >> 15;
  const nx = (-s * w) >> 15;
  const ny = (c * w) >> 15;
  VX[0] = cx - lx + nx;
  VY[0] = cy - ly + ny;
  VX[1] = cx + lx + nx;
  VY[1] = cy + ly + ny;
  VX[2] = cx + lx - nx;
  VY[2] = cy + ly - ny;
  VX[3] = cx - lx - nx;
  VY[3] = cy - ly - ny;
  return polySpans(st, 4, st.CA, st.CB);
}

// weigh the throw in CA, CB at glaze a: the ink that brings the painting nearest the picture under it,
// and how much nearer, as the change in squared difference (below 0 is better)
function weigh(st, a) {
  const { T, C, CA, CB } = st;
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  const ka = 256 - a;
  for (let y = st.cy0; y <= st.cy1; y++) {
    const xa = CA[y];
    if (xa === NONE) continue;
    const xb = CB[y];
    for (let x = xa, q = (y * W + xa) * 3; x <= xb; x++, q += 3) {
      sr += (T[q] << 8) - ka * C[q];
      sg += (T[q + 1] << 8) - ka * C[q + 1];
      sb += (T[q + 2] << 8) - ka * C[q + 2];
      n++;
    }
  }
  if (n === 0) return false;
  const na = n * a;
  const fr = sr <= 0 ? 0 : Math.min(255, fdiv(sr, na));
  const fg = sg <= 0 ? 0 : Math.min(255, fdiv(sg, na));
  const fb = sb <= 0 ? 0 : Math.min(255, fdiv(sb, na));
  // the shape takes the ink nearest that colour, at the strength nearest it: the difference grows
  // with the square of the distance from that colour, so the nearest ink is also the best one
  let bi = -1;
  let bs = 0;
  let bd = 0;
  for (let i = 0; i < NPAL; i++) {
    const dt = fr * PAL[i * 3] + fg * PAL[i * 3 + 1] + fb * PAL[i * 3 + 2];
    const dd = dt >> 4;
    const s = fdiv(dd * dd, PN2[i]);
    if (s > bs) {
      bs = s;
      bi = i;
      bd = dt;
    }
  }
  let cr = 0;
  let cg = 0;
  let cb = 0;
  if (bi >= 0) {
    cr = Math.min(255, fdiv(PAL[bi * 3] * bd, PN[bi]));
    cg = Math.min(255, fdiv(PAL[bi * 3 + 1] * bd, PN[bi]));
    cb = Math.min(255, fdiv(PAL[bi * 3 + 2] * bd, PN[bi]));
  }
  let d = 0;
  for (let y = st.cy0; y <= st.cy1; y++) {
    const xa = CA[y];
    if (xa === NONE) continue;
    const xb = CB[y];
    for (let x = xa, q = (y * W + xa) * 3; x <= xb; x++, q += 3) {
      let c = C[q];
      let t = T[q];
      let e1 = c + (((cr - c) * a) >> 8) - t;
      let e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
      c = C[q + 1];
      t = T[q + 1];
      e1 = c + (((cg - c) * a) >> 8) - t;
      e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
      c = C[q + 2];
      t = T[q + 2];
      e1 = c + (((cb - c) * a) >> 8) - t;
      e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
    }
  }
  if (st.bestD <= d) return true;
  st.bestD = d;
  st.bestR = cr;
  st.bestG = cg;
  st.bestB = cb;
  st.by0 = st.cy0;
  st.by1 = st.cy1;
  for (let y = st.cy0; y <= st.cy1; y++) {
    st.BA[y] = CA[y];
    st.BB[y] = CB[y];
  }
  return true;
}

// paint every shape kept, oldest first, over the bare ground
function repaint(st) {
  const { C, SY0, SY1, SA, SB, SR, SG, SBL, SAL } = st;
  for (let q = 0; q < N * 3; q += 3) {
    C[q] = 2;
    C[q + 1] = 2;
    C[q + 2] = 6;
  }
  for (let m = 0; m < st.count; m++) {
    const k = (st.tail + m) % KMAX;
    const a = SAL[k];
    const r = SR[k];
    const g = SG[k];
    const b = SBL[k];
    const o = k * H;
    for (let y = SY0[k]; y <= SY1[k]; y++) {
      const xa = SA[o + y];
      if (xa === NONE) continue;
      const xb = SB[o + y];
      for (let x = xa, q = (y * W + xa) * 3; x <= xb; x++, q += 3) {
        C[q] += ((r - C[q]) * a) >> 8;
        C[q + 1] += ((g - C[q + 1]) * a) >> 8;
        C[q + 2] += ((b - C[q + 2]) * a) >> 8;
      }
    }
  }
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let j = 0; j < NB; j++) st.bc[j] = -1;
  for (let j = 0; j < NB; j++) blob(st, j);
  st.jump = 450 + rndInt(st, 450);
  moveBlobs(st);
  pictureRows(st, 0, H - 1);
  st.tail = 0;
  st.count = 0;
  st.tries = 0;
  st.since = 0;
  st.bestD = 0;
  st.lay = false;
  st.newest = -1;
  st.flash = 0;
  repaint(st);
}

function step(st) {
  const budget = lerp9(BUDGET, st.k2);
  const a = lerp9(ALPHA, st.k3);
  const tries = lerp9(TRIES, st.k4);
  const pace = lerp9(PACE, st.k2);
  if (st.since < 1000) st.since++;
  // the hidden picture drifts, and now and then a blob of it goes and another comes somewhere else
  if (--st.jump <= 0) {
    st.jump = 450 + rndInt(st, 450);
    blob(st, rndInt(st, NB));
  }
  moveBlobs(st);
  pictureRows(st, st.trow, st.trow + 15);
  st.trow = (st.trow + 16) & (H - 1);
  if (st.flash > 0) st.flash--;
  if (st.lay) {
    // lay the best throw over the others, lift the oldest away if the painting is full, and repaint
    while (st.count >= budget) {
      st.tail = (st.tail + 1) % KMAX;
      st.count--;
    }
    const k = (st.tail + st.count) % KMAX;
    st.count++;
    st.SY0[k] = st.by0;
    st.SY1[k] = st.by1;
    const o = k * H;
    for (let y = st.by0; y <= st.by1; y++) {
      st.SA[o + y] = st.BA[y];
      st.SB[o + y] = st.BB[y];
    }
    st.SR[k] = st.bestR;
    st.SG[k] = st.bestG;
    st.SBL[k] = st.bestB;
    st.SAL[k] = a;
    st.newest = k;
    st.flash = 8;
    st.lay = false;
    st.tries = 0;
    st.since = 0;
    st.bestD = 0;
    repaint(st);
    return;
  }
  // a painting holding more than the budget lets go of its oldest shapes, one a step
  if (st.count > budget) {
    st.tail = (st.tail + 1) % KMAX;
    st.count--;
    if (st.count === 0) st.newest = -1;
    repaint(st);
    return;
  }
  for (let e = 0; e < EVAL && st.tries < tries; e++) {
    st.tries++;
    if (throwShape(st)) weigh(st, a);
  }
  if (st.tries >= tries) {
    // a shape only goes on if it brings the painting nearer, and not before its time
    if (st.bestD >= 0) st.tries = 0;
    else if (st.since >= pace) st.lay = true;
  }
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(12288, Math.floor((kv[0] + 1) * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 1024)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor((kv[2] + 1) * 2048)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor((kv[3] + 1) * 2048)));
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
  const { C } = st;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      display.setPixel(x, y, C[q], C[q + 1], C[q + 2]);
    }
  }
  // the newest shape's edge glints as it lands
  if (st.newest >= 0 && st.flash > 0) {
    const k = st.newest;
    const o = k * H;
    const f = st.flash * 14;
    for (let y = st.SY0[k]; y <= st.SY1[k]; y++) {
      const xa = st.SA[o + y];
      if (xa === NONE) continue;
      const xb = st.SB[o + y];
      const edge = y === st.SY0[k] || y === st.SY1[k] || st.SA[o + y - 1] === NONE || st.SA[o + y + 1] === NONE;
      for (let x = xa; x <= xb; x++) {
        if (!edge && x !== xa && x !== xb) continue;
        const q = (y * W + x) * 3;
        display.setPixel(x, y, C[q] + (((255 - C[q]) * f) >> 8), C[q + 1] + (((255 - C[q + 1]) * f) >> 8), C[q + 2] + (((255 - C[q + 2]) * f) >> 8));
      }
    }
  }
}
