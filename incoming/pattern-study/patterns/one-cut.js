// ===== Patternflow pattern =====
// Title:   One Cut
// Family:  paper
// Idea:    A sheet of paper hangs in front of coloured lamps and is folded two or three times into a thick dark packet, one stroke of the scissors takes a notch off the packet and the piece drops, and as the sheet opens again the notch comes back as many holes, each the mirror image of its neighbour across the creases, so the lamps shine through a symmetric lace that grows with every round of folding and cutting until a fresh sheet slides in.
// Author:  patternflow-lab
// Date:    2026-12-12
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 442; the fold-and-cut problem (Erik Demaine, Martin Demaine and Anna Lubiw, 1998), a flat folding and one straight cut, each layer of the packet found by reflecting a point back through the folds
// Round:   442
// ===============================
// @matrix 64x128
// @knobs Pleat=-1..1, Folds=1..5, Stroke=-1..1, Paper=-1..1
//
// Knob 1: Pleat. Where the creases go and so which symmetry the lace has: at -1 every fold is across the height, so the holes repeat as mirrored bands down the sheet; at 0 the first fold goes either way and each fold after it crosses the one before, a grid of mirrored cells; at 1 the first fold halves the long side and the square packet left is folded corner to corner, so the holes gather into four- and eight-fold rosettes.
// Knob 2: Folds. How many times the sheet is folded before the cut, so how many holes one cut makes: one fold, two mirror images; five folds, thirty-two. A sheet now and then takes one fold more or one less than the knob says, so two sheets in a row are seldom alike.
// Knob 3: Stroke. The shape of the one stroke: at -1 a straight cut that takes the end off the packet, at 0 a sharp V notch, at 1 a slot with a round end.
// Knob 4: Paper. How much light one layer of the paper lets through: at -1 tissue, so the folded layers read as steps of light and the holes are only a little brighter; at 1 card, so the paper is nearly dark and only the holes and the open light show.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const MAXF = 5;
const HOLD = 200; // steps the open sheet is shown
const FOLD = 60; // steps a fold or an unfold turns
const FPAUSE = 12;
const UPAUSE = 10;
const CUTS = 66; // the cut: 20 to light the seam, 6 held, 40 for the piece to drop
const SWAP = 120; // steps for a fresh sheet to slide in
const WARM = 6; // rounds of folding and cutting before the first frame
const NL = 7; // lamps
const R2 = 16384; // a lamp's reach squared, 16ths of an LED squared: 32 LEDs
const BASE_R = 40;
const BASE_G = 30;
const BASE_B = 66;

// lamp colours: amber, rose, cyan, violet, green, vermilion, gold, azure
// prettier-ignore
const LAMP = [194, 111, 25, 194, 42, 87, 28, 141, 194, 111, 50, 194, 50, 190, 101, 194, 59, 28, 190, 156, 42, 42, 81, 194];
const NLAMP = 8;
// paper tints: warm white, rose, celadon, straw, blue white
// prettier-ignore
const TINT = [255, 236, 206, 255, 212, 220, 214, 240, 222, 255, 230, 160, 222, 230, 255];
const NTINT = 5;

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
// the sine of a in 65536ths of a turn, Q15
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  const f = a & 15;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 4);
}
// a lamp's light against distance squared, out of 256: (1 - t)^3
const BUMP = new Int32Array(257);
for (let i = 0; i <= 256; i++) BUMP[i] = ((256 - i) * (256 - i) * (256 - i)) >> 16;
// smoothstep in Q12
const EASE = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) EASE[i] = (((i * i) >> 12) * (12288 - 2 * i)) >> 12;

// the angle of (x, y) in 65536ths of a turn, by halving: sixteen steps of a rotation by the sine table
function atanQ(x, y) {
  let a = 0;
  let lo = 0;
  // fold into the first octant's range by quarter turns
  if (x === 0 && y === 0) return 0;
  for (let q = 0; q < 4; q++) {
    if (x > 0 && y >= 0) break;
    const t = x;
    x = y;
    y = -t;
    lo += 16384;
  }
  // now 0 <= angle < a quarter turn: search it
  let step = 8192;
  a = 0;
  while (step > 0) {
    const m = a + step;
    // is the angle of (x, y) at least m: sin(m) x <= cos(m) y
    if ((sinQ(m) >> 3) * x <= (sinQ(m + 16384) >> 3) * y) a = m;
    step >>= 1;
  }
  return (a + lo) & 65535;
}

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b !== 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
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
    seed: 1,
    init: false,
    tacc: 0,
    P: new Uint8Array(N), // the sheet: how much paper each LED of it holds, 0..255
    whole: false, // layers() counts a sheet with no holes yet
    sx0: 0, // the sheet's edges, LEDs
    sy0: 0,
    sx1: 0,
    sy1: 0,
    Q: new Uint8Array(N), // the sheet sliding out during a swap
    tint: 0,
    otint: 0,
    ft: new Int32Array(MAXF), // each fold: 0 down the width, 1 across the height, 2 and 3 the diagonals
    fc: new Int32Array(MAXF), // its line, in half-LEDs
    fs: new Int32Array(MAXF), // the side that stays, +1 or -1
    pnf: 0, // folds in this sheet's plan
    pk1: 0, // the Pleat and Folds the plan was made with
    pk2: 0,
    nf: 0, // folds lying flat
    fk: 0, // the fold turning now, 1-based
    phase: 0,
    pt: 0,
    cr: 0, // this sheet's coin for a fractional fold count
    rounds: 0,
    spent: 0, // the last fold found nothing left to cut
    area0: 1,
    // the cut: apex in 64ths of a half-LED, the stroke's direction (Q12), the cone's half-angle as cos and sin (Q12), the round end's radius
    ax: 0,
    ay: 0,
    ux: 4096,
    uy: 0,
    cb: 0,
    sb: 4096,
    rr: 0,
    bx0: 0,
    by0: 0,
    bx1: 0,
    by1: 0,
    // lamps
    lpx: new Int32Array(NL),
    lpy: new Int32Array(NL),
    lrx: new Int32Array(NL),
    lry: new Int32Array(NL),
    lcol: new Int32Array(NL), // the gel each lamp is leaving
    lnxt: new Int32Array(NL), // and the one it is going to
    lph: new Int32Array(NL), // how far between them, 65536ths
    lsp: new Int32Array(NL),
    LC: new Int32Array(NL * 3), // each lamp's colour now
    L: new Int32Array(6 * W), // two rows of the light behind the paper, red, green and blue
    lcx: new Int32Array(NL),
    lcy: new Int32Array(NL),
    DX2: new Int32Array(NL * W),
    tkey: -1,
    TT: new Int32Array(6 * 513),
    lk1: 0,
    lk2: 0,
    lk3: 0,
    OUT: new Uint8Array(N * 3),
    LM: new Uint16Array(N), // layers() at each LED for the folds lying flat, kept while nothing changes
    lmj: -1,
    lmv: -1,
    ver: 0, // counts changes to the sheet and its plan
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
  };
}

// layers of paper at a point (in half-LEDs, odd for an LED's middle) with the first k folds lying flat, 255 a layer
function layers(st, k, X, Y) {
  if (k === 0) {
    const x = (X - 1) >> 1;
    const y = (Y - 1) >> 1;
    if (x < 0 || x >= W || y < 0 || y >= H) return 0;
    return st.whole ? (x >= st.sx0 && x < st.sx1 && y >= st.sy0 && y < st.sy1 ? 255 : 0) : st.P[y * W + x];
  }
  const t = st.ft[k - 1];
  const C = st.fc[k - 1];
  let s;
  let rx;
  let ry;
  if (t === 0) {
    s = X - C;
    rx = 2 * C - X;
    ry = Y;
  } else if (t === 1) {
    s = Y - C;
    rx = X;
    ry = 2 * C - Y;
  } else if (t === 2) {
    s = X - Y - C;
    rx = Y + C;
    ry = X - C;
  } else {
    s = X + Y - C;
    rx = C - Y;
    ry = C - X;
  }
  if (s * st.fs[k - 1] < 0) return 0;
  return layers(st, k - 1, X, Y) + layers(st, k - 1, rx, ry);
}

// layers() over every LED with j folds flat, worked out again only when the sheet, its plan or j has changed
function layerMap(st, j) {
  if (st.lmj === j && st.lmv === st.ver) return;
  st.lmj = j;
  st.lmv = st.ver;
  const LM = st.LM;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) LM[y * W + x] = layers(st, j, 2 * x + 1, 2 * y + 1);
}

// layers() from the map at an LED's middle, or worked out where the packet hangs past the frame;
// a fold moves paper at most a quarter of the sheet past its edge, so nothing lies 64 LEDs out
function lay(st, j, X, Y) {
  const x = (X - 1) >> 1;
  const y = (Y - 1) >> 1;
  if (x >= 0 && x < W && y >= 0 && y < H) return st.LM[y * W + x];
  if (x < -64 || x >= W + 64 || y < -64 || y >= H + 64) return 0;
  return layers(st, j, X, Y);
}

function side(st, j, X, Y) {
  const t = st.ft[j];
  const C = st.fc[j];
  const s = t === 0 ? X - C : t === 1 ? Y - C : t === 2 ? X - Y - C : X + Y - C;
  return s * st.fs[j];
}

// the packet with k folds flat, scanned every other LED: its box, LED count and middle
function scan(st, k, out) {
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      if (layers(st, k, 2 * x + 1, 2 * y + 1) > 64) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        n++;
        sx += x;
        sy += y;
      }
    }
  out[0] = x0;
  out[1] = y0;
  out[2] = x1 + 1;
  out[3] = y1 + 1;
  out[4] = n;
  out[5] = n ? Math.floor((sx * 2) / n) + 1 : W;
  out[6] = n ? Math.floor((sy * 2) / n) + 1 : H;
}

// the share of the packet's LEDs (out of 4096) that a candidate fold j would lift
function flapShare(st, k, j) {
  let n = 0;
  let f = 0;
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      const X = 2 * x + 1;
      const Y = 2 * y + 1;
      if (layers(st, k, X, Y) > 64) {
        n++;
        if (side(st, j, X, Y) < 0) f++;
      }
    }
  return n ? Math.floor((f * 4096) / n) : 0;
}

const BOX = new Int32Array(7);

// lay down fold k (1-based) on the packet of the folds before it; false when the packet is too small to fold
function planFold(st, k) {
  scan(st, k - 1, BOX);
  if (BOX[4] === 0) return false;
  const w = BOX[2] - BOX[0];
  const h = BOX[3] - BOX[1];
  const cx = BOX[0] + BOX[2]; // the box's middle in half-LEDs
  const cy = BOX[1] + BOX[3];
  const j = k - 1;
  const r = rndInt(st, 4096);
  const k1 = st.k1;
  let t;
  const big = w > h ? w : h;
  const small = w > h ? h : w;
  const prev = k >= 2 ? st.ft[k - 2] : -1;
  if (k1 < 0 && r < -k1 && h >= 10) t = 1;
  else if (k1 > 0 && r < k1 && (big - small) * 3 <= big && small >= 10) t = 2 + rndInt(st, 2);
  // otherwise the other way from the fold before, unless the packet is half as long again that way
  else if (prev === 1 && w >= 8 && h * 2 < w * 3) t = 0;
  else if (prev === 0 && h >= 8 && w * 2 < h * 3) t = 1;
  // the first fold of a sheet goes either way, as a hand picks it up; toward rosettes it halves
  // the long side, so the square packet left can take a diagonal next
  else if (k === 1 && w >= 8 && h >= 8) t = k1 > 0 && r < k1 ? (h >= w ? 1 : 0) : rndInt(st, 2);
  else t = h >= w ? 1 : 0;
  if (t === 1 && h < 8) t = 0;
  if (t === 0 && w < 8) t = h >= 8 ? 1 : -1;
  if (t < 0) return false;
  // the crease falls up to an eighth of the packet off its middle, so each sheet's creases land somewhere new
  const span = t === 0 ? w : t === 1 ? h : (w + h) >> 1;
  const jit = (rndInt(st, (span >> 2) + 1) - (span >> 3)) * 2;
  st.ft[j] = t;
  st.fs[j] = rndInt(st, 2) ? 1 : -1;
  if (t === 0) st.fc[j] = (cx & ~1) + jit;
  else if (t === 1) st.fc[j] = (cy & ~1) + jit;
  else if (t === 2) st.fc[j] = ((cx - cy) & ~1) + jit;
  else st.fc[j] = ((cx + cy) & ~1) + jit;
  // a diagonal along the packet's own long edge lifts nothing: take the other one
  if (t >= 2 && flapShare(st, k - 1, j) < 600) {
    st.ft[j] = 5 - t;
    st.fc[j] = t === 2 ? ((cx + cy) & ~1) + jit : ((cx - cy) & ~1) + jit;
    if (flapShare(st, k - 1, j) < 600) {
      st.ft[j] = h >= w ? 1 : 0;
      st.fc[j] = (st.ft[j] === 0 ? cx : cy) & ~1;
    }
  }
  return true;
}

// how far into the cut a point in half-LEDs lies: 0 outside, 256 inside, the edge soft over one LED
function cutCover(st, X, Y) {
  if (st.ax === -100000) return 0;
  const rx = X * 64 - st.ax;
  const ry = Y * 64 - st.ay;
  let a = (rx * st.ux + ry * st.uy) >> 12;
  let b = (ry * st.ux - rx * st.uy) >> 12;
  if (b < 0) b = -b;
  // far from the apex the edge is all that matters; held here, the squares stay inside a word
  if (a > 20000) a = 20000;
  if (a < -20000) a = -20000;
  if (b > 20000) b = 20000;
  let e;
  if (a * st.cb + b * st.sb < 0) e = isqrt(a * a + b * b);
  else e = (b * st.cb - a * st.sb) >> 12;
  const d = e - st.rr;
  let c = 128 - 2 * d;
  if (c < 0) c = 0;
  if (c > 256) c = 256;
  return c;
}

// the share of the packet (out of 4096) the planned cut takes
function cutShare(st) {
  let n = 0;
  let c = 0;
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      const X = 2 * x + 1;
      const Y = 2 * y + 1;
      if (layers(st, st.nf, X, Y) > 64) {
        n++;
        if (cutCover(st, X, Y) > 128) c++;
      }
    }
  return n ? Math.floor((c * 4096) / n) : 0;
}

// the inward normal of fold j's line, Q12, towards the side that stays
function inward(st, j, out) {
  const t = st.ft[j];
  const f = st.fs[j];
  if (t === 0) {
    out[0] = 4096 * f;
    out[1] = 0;
  } else if (t === 1) {
    out[0] = 0;
    out[1] = 4096 * f;
  } else if (t === 2) {
    out[0] = 2896 * f;
    out[1] = -2896 * f;
  } else {
    out[0] = 2896 * f;
    out[1] = 2896 * f;
  }
}

const NRM = new Int32Array(2);

// a notch across one of the creases: a point on a fold's line where the packet stops, the stroke coming in across it
function creaseCut(st) {
  const x0 = st.bx0 * 2;
  const y0 = st.by0 * 2;
  const x1 = st.bx1 * 2;
  const y1 = st.by1 * 2;
  for (let tries = 0; tries < 16; tries++) {
    const j = rndInt(st, st.nf);
    const t = st.ft[j];
    const C = st.fc[j];
    let X;
    let Y;
    if (t === 0) {
      X = C;
      Y = y0 + rndInt(st, y1 - y0 + 1);
    } else if (t === 1) {
      Y = C;
      X = x0 + rndInt(st, x1 - x0 + 1);
    } else if (t === 2) {
      X = x0 + rndInt(st, x1 - x0 + 1);
      Y = X - C;
    } else {
      X = x0 + rndInt(st, x1 - x0 + 1);
      Y = C - X;
    }
    inward(st, j, NRM);
    const nx = NRM[0];
    const ny = NRM[1];
    // paper two LEDs in, none two LEDs out: the crease is an edge of the packet here
    const iX = (X + ((nx * 4) >> 12)) | 1;
    const iY = (Y + ((ny * 4) >> 12)) | 1;
    const oX = (X - ((nx * 4) >> 12)) | 1;
    const oY = (Y - ((ny * 4) >> 12)) | 1;
    if (layers(st, st.nf, iX, iY) <= 64 || layers(st, st.nf, oX, oY) > 64) continue;
    // how deep the packet runs from here, up to 20 LEDs
    let deep = 0;
    for (let i = 1; i <= 20; i++) {
      const sX = (X + ((nx * 2 * i) >> 12)) | 1;
      const sY = (Y + ((ny * 2 * i) >> 12)) | 1;
      if (layers(st, st.nf, sX, sY) <= 64) break;
      deep = i;
    }
    if (deep < 3) continue;
    const depth = 3 + (((deep - 2) * (1200 + rndInt(st, 1300))) >> 12); // LEDs
    // not where an earlier round has already cut: the paper at the apex and halfway to it must be whole
    // and along the crease to either side of the notch, so a bridge of paper stays between holes
    let fresh = true;
    const half = (depth * 3) >> 2;
    for (let i = 0; i < 5 && fresh; i++) {
      const a = i < 2 ? depth * (i + 1) : (depth * 3) >> 1; // along the inward normal, in half-LEDs
      const b = i < 2 ? 0 : (i - 3) * (half + 4); // along the crease
      const fX = (X + ((nx * a - ny * b) >> 12)) | 1;
      const fY = (Y + ((ny * a + nx * b) >> 12)) | 1;
      const have = layers(st, st.nf, fX, fY);
      st.whole = true;
      const full = layers(st, st.nf, fX, fY);
      st.whole = false;
      if (have * 8 < full * 7) fresh = false;
    }
    if (!fresh) continue;
    // the scissors seldom meet the crease square: a slant up to 38 degrees either way turns the mirrored pair from a diamond into a chevron
    const phi = (atanQ(-nx, -ny) + (((rndInt(st, 8193) - 4096) * 7000) >> 12)) & 65535;
    st.ux = sinQ(phi + 16384) >> 3;
    st.uy = sinQ(phi) >> 3;
    st.ax = X * 64 + ((nx * depth * 128) >> 12);
    st.ay = Y * 64 + ((ny * depth * 128) >> 12);
    shapeCut(st, depth * 2);
    return true;
  }
  return false;
}

// the stroke's shape from Stroke: a cone's half-angle and a round end, for a notch reach half-LEDs deep
function shapeCut(st, reach) {
  const k3 = st.k3;
  let beta;
  let rr = 0;
  if (k3 <= 0) beta = 5100 - ((11284 * k3) >> 12);
  else {
    beta = 5100 - ((5100 * k3) >> 12);
    rr = (reach * 64 * ((1720 * k3) >> 12)) >> 12;
  }
  beta += rndInt(st, 2049) - 1024;
  st.cb = sinQ(beta + 16384) >> 3;
  st.sb = sinQ(beta) >> 3;
  st.rr = rr;
}

// a cut at the far edge or corner of the packet in a random direction
function edgeCut(st, cx, cy) {
  for (let tries = 0; tries < 6; tries++) {
    let phi = rndInt(st, 65536);
    if (st.k3 < 0) {
      // towards a corner of the box, give or take an eighth of a right angle, so the stroke crosses it slantwise
      const c = rndInt(st, 4);
      const tx = (c & 1 ? st.bx1 : st.bx0) * 2 - cx;
      const ty = (c & 2 ? st.by1 : st.by0) * 2 - cy;
      phi = (atanQ(tx, ty) + rndInt(st, 4096) - 2048) & 65535;
    }
    st.ux = sinQ(phi + 16384) >> 3;
    st.uy = sinQ(phi) >> 3;
    // walk out from the middle an LED at a time to the packet's edge
    let last = 0;
    let miss = 0;
    for (let i = 1; i < 160 && miss < 2; i++) {
      const X = cx + ((st.ux * 2 * i) >> 12);
      const Y = cy + ((st.uy * 2 * i) >> 12);
      if (layers(st, st.nf, X | 1, Y | 1) > 64) {
        last = i;
        miss = 0;
      } else miss++;
    }
    const D = last * 2;
    if (D < 6) continue;
    // a straight stroke takes only the tip of a corner; a notch or a slot goes deeper
    const reach = st.k3 < 0 ? (D * (600 + rndInt(st, 700) + (((st.k3 + 4096) * 300) >> 12))) >> 12 : (D * (1000 + rndInt(st, 500))) >> 12;
    const back = D - reach;
    st.ax = cx * 64 + ((st.ux * back * 64) >> 12);
    st.ay = cy * 64 + ((st.uy * back * 64) >> 12);
    shapeCut(st, reach);
    return true;
  }
  return false;
}

function planCut(st) {
  scan(st, st.nf, BOX);
  st.bx0 = BOX[0];
  st.by0 = BOX[1];
  st.bx1 = BOX[2];
  st.by1 = BOX[3];
  // from a sharp V up, most strokes go in across a crease; a straight stroke takes a corner
  const pc = st.k3 < 0 ? ((st.k3 + 4096) * 3) >> 2 : 3072;
  // a packet folded down to a thin strip cannot be notched finely: it may lose a bigger share
  const thin = st.bx1 - st.bx0 < 20 || st.by1 - st.by0 < 20 ? 300 : 0;
  for (let k = 0; k < 4; k++) {
    const ok = st.nf > 0 && rndInt(st, 4096) < pc ? creaseCut(st) : edgeCut(st, BOX[5], BOX[6]);
    if (!ok) continue;
    const share = cutShare(st);
    // a straight stroke may take a bigger corner: the hole it leaves is one plain polygon
    if (share >= 80 && share <= (st.k3 < 0 ? 300 - ((st.k3 * 200) >> 12) : 300) + thin) return true;
  }
  // nothing found worth cutting: a cut that misses
  st.ax = -100000;
  st.ay = -100000;
  st.rr = 0;
  return false;
}

function applyCut(st) {
  if (st.ax === -100000) return;
  st.ver++;
  const P = st.P;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (P[i] === 0) continue;
      let X = 2 * x + 1;
      let Y = 2 * y + 1;
      for (let j = 0; j < st.nf; j++) {
        if (side(st, j, X, Y) < 0) {
          const t = st.ft[j];
          const C = st.fc[j];
          let nx;
          let ny;
          if (t === 0) {
            nx = 2 * C - X;
            ny = Y;
          } else if (t === 1) {
            nx = X;
            ny = 2 * C - Y;
          } else if (t === 2) {
            nx = Y + C;
            ny = X - C;
          } else {
            nx = C - Y;
            ny = C - X;
          }
          X = nx;
          Y = ny;
        }
      }
      const c = cutCover(st, X, Y);
      if (c) P[i] = (P[i] * (256 - c)) >> 8;
    }
}

// a new sheet: the first one fills the frame, each after it is cut from the pad a little smaller or shorter
function freshSheet(st, first) {
  const P = st.P;
  P.fill(0);
  const sw = first ? 60 : 60 - 4 * rndInt(st, 4);
  const sh = first ? 114 : 114 - 2 * rndInt(st, 18);
  const x0 = 32 - (sw >> 1);
  const y0 = 7 + rndInt(st, 115 - sh);
  st.sx0 = x0;
  st.sy0 = y0;
  st.sx1 = x0 + sw;
  st.sy1 = y0 + sh;
  let a = 0;
  for (let y = y0; y < y0 + sh; y++)
    for (let x = x0; x < x0 + sw; x++) {
      P[y * W + x] = 255;
      a++;
    }
  st.area0 = a * 255;
  st.rounds = 0;
  st.spent = 0;
  st.ver++;
}

function paperArea(st) {
  let a = 0;
  for (let i = 0; i < N; i++) a += st.P[i];
  return a;
}

// the folds this sheet gets: Folds give or take three quarters of a fold, settled by the sheet's coin
function wantFolds(st) {
  const v = st.k2 + (((st.cr - 2048) * 3) >> 1);
  let n = (v + 2048) >> 12;
  return n > MAXF ? MAXF : n < 1 ? 1 : n;
}

// how this sheet is folded, every round the same, as a paper snowflake is: made on the whole sheet
function planSheet(st) {
  st.cr = rndInt(st, 4096);
  const want = wantFolds(st);
  st.whole = true;
  st.pnf = 0;
  for (let k = 1; k <= want; k++) {
    if (!planFold(st, k)) break;
    st.pnf = k;
  }
  st.whole = false;
  st.pk1 = st.k1;
  st.pk2 = st.k2;
  st.ver++;
}

function startRound(st) {
  // Pleat or Folds turned since the plan was made: fold this sheet a new way from now on
  if (Math.abs(st.k1 - st.pk1) > 600 || Math.abs(st.k2 - st.pk2) > 600) planSheet(st);
  st.nf = 0;
  st.lk1 = st.k1;
  st.lk2 = st.k2;
  st.lk3 = st.k3;
}

// a gel no lamp is showing
function freeLamp(st) {
  for (;;) {
    const c = rndInt(st, NLAMP);
    let used = false;
    for (let i = 0; i < NL; i++) if (st.lcol[i] === c) used = true;
    if (!used) return c;
  }
}

function init(st) {
  let s = rnd32();
  if (s === 0) s = 0x9e3779b9;
  st.seed = s;
  for (let i = 0; i < NL; i++) {
    st.lcol[i] = -1;
    st.lnxt[i] = -1;
  }
  for (let i = 0; i < NL; i++) {
    st.lcol[i] = freeLamp(st);
    st.lnxt[i] = freeLamp(st);
    st.lph[i] = rndInt(st, 65536);
    st.lsp[i] = 78 + rndInt(st, 59); // 8 to 14 seconds a gel
    st.lpx[i] = rndInt(st, 65536) << 8;
    st.lpy[i] = rndInt(st, 65536) << 8;
    st.lrx[i] = 4000 + rndInt(st, 5000);
    st.lry[i] = 3000 + rndInt(st, 4000);
  }
  st.tint = rndInt(st, NTINT);
  freshSheet(st, true);
  planSheet(st);
  // rounds already folded and cut, so the sheet opens as lace
  for (let w = 0; w < WARM; w++) {
    startRound(st);
    st.nf = st.pnf;
    planCut(st);
    applyCut(st);
    st.rounds++;
  }
  st.nf = 0;
  st.phase = 0;
  st.pt = 0;
}

function stepLamps(st) {
  for (let i = 0; i < NL; i++) {
    st.lpx[i] = (st.lpx[i] + st.lrx[i]) & 0xffffff;
    st.lpy[i] = (st.lpy[i] + st.lry[i]) & 0xffffff;
    // each lamp drifts from one gel to the next
    st.lph[i] += st.lsp[i];
    if (st.lph[i] >= 65536) {
      st.lph[i] -= 65536;
      st.lcol[i] = st.lnxt[i];
      st.lnxt[i] = freeLamp(st);
    }
  }
}

// a fresh sheet is folded quickly, the first few times
const fdur = (st) => (st.rounds < 4 ? 32 : FOLD);

function step(st) {
  stepLamps(st);
  st.pt++;
  const ph = st.phase;
  if (ph === 0) {
    // a knob turned while the sheet hangs open: start folding soon
    const moved = Math.abs(st.k1 - st.lk1) > 600 || Math.abs(st.k2 - st.lk2) > 600 || Math.abs(st.k3 - st.lk3) > 600;
    if (moved && st.pt < HOLD - 30) st.pt = HOLD - 30;
    // a sheet with few holes is folded again soon; the richer the lace, the longer it hangs
    const hold = st.rounds < 8 ? HOLD - 160 + st.rounds * 20 : HOLD;
    if (st.pt >= hold) {
      startRound(st);
      st.pt = 0;
      if (st.pnf > 0) {
        st.phase = 1;
        st.fk = 1;
      }
    }
  } else if (ph === 1) {
    if (st.pt >= fdur(st) + FPAUSE) {
      st.nf = st.fk;
      st.pt = 0;
      if (st.fk < st.pnf) st.fk++;
      else {
        // nothing left on this sheet to cut: open it again and take a fresh one
        if (planCut(st)) st.phase = 2;
        else {
          st.spent = 1;
          st.phase = 3;
          st.fk = st.nf;
        }
      }
    }
  } else if (ph === 2) {
    if (st.pt >= CUTS) {
      applyCut(st);
      st.phase = 3;
      st.fk = st.nf;
      st.pt = 0;
    }
  } else if (ph === 3) {
    if (st.pt >= fdur(st) + UPAUSE) {
      st.pt = 0;
      st.fk--;
      st.nf = st.fk;
      if (st.fk === 0) {
        st.rounds++;
        if (st.spent || paperArea(st) * 100 < st.area0 * 50 || st.rounds >= 14) {
          st.Q.set(st.P);
          st.otint = st.tint;
          st.tint = (st.tint + 1 + rndInt(st, NTINT - 1)) % NTINT;
          freshSheet(st, false);
          planSheet(st);
          st.phase = 4;
        } else st.phase = 0;
      } else st.nf = st.fk - 1;
    }
  } else if (st.pt >= SWAP) {
    st.phase = 0;
    st.pt = 0;
  }
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(4096, Math.min(20480, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// light through e16/16 layers of each sheet's paper, red, green and blue, Q16: the new sheet's, then the old one's
function transTable(st) {
  const k4 = st.k4;
  const T8 = k4 > 0 ? 128 - ((k4 * 92) >> 12) : 128 - ((k4 * 80) >> 12);
  const key = T8 * 64 + st.tint * 8 + st.otint;
  if (key === st.tkey) return;
  st.tkey = key;
  const TT = st.TT;
  let p = 65536;
  for (let n = 0; n < 32; n++) {
    const q = (p * T8) >> 8;
    for (let c = 0; c < 6; c++) {
      const tn = TINT[(c < 3 ? st.tint : st.otint) * 3 + (c % 3)];
      for (let f = 0; f < 16; f++) TT[c * 513 + n * 16 + f] = ((p + (((q - p) * f) >> 4)) * tn) >> 8;
    }
    p = q;
  }
  for (let c = 0; c < 6; c++) TT[c * 513 + 512] = (p * TINT[(c < 3 ? st.tint : st.otint) * 3 + (c % 3)]) >> 8;
}

// the light behind the paper along row y, each lamp that reaches it adding its share, into half k of L:
// worked out on even columns, odd columns halfway between their neighbours
function lightRow(st, y, k) {
  const L = st.L;
  const o = k * 3 * W;
  for (let x = 0; x < W; x += 2) {
    L[o + x] = BASE_R;
    L[o + W + x] = BASE_G;
    L[o + 2 * W + x] = BASE_B;
  }
  const LC = st.LC;
  const DX2 = st.DX2;
  for (let i = 0; i < NL; i++) {
    const dy = y * 16 + 8 - st.lcy[i];
    const ey = (dy * dy) >> 4;
    if (ey >= R2) continue;
    const lr = LC[i * 3];
    const lg = LC[i * 3 + 1];
    const lb = LC[i * 3 + 2];
    for (let x = 0; x < W; x += 2) {
      const q = DX2[i * W + x] + ey;
      if (q < R2) {
        const w = BUMP[q >> 6];
        L[o + x] += (lr * w) >> 8;
        L[o + W + x] += (lg * w) >> 8;
        L[o + 2 * W + x] += (lb * w) >> 8;
      }
    }
  }
  for (let c = o; c < o + 3 * W; c += W) {
    for (let x = 1; x < W - 1; x += 2) L[c + x] = (L[c + x - 1] + L[c + x + 1]) >> 1;
    L[c + W - 1] = L[c + W - 2];
  }
}

// one frame into OUT
function render(st) {
  transTable(st);
  const OUT = st.OUT;
  const TT = st.TT;
  const P = st.P;
  const ph = st.phase;
  const pt = st.pt;
  // lamps: colours, middles in 16ths of an LED, and each column's distance squared
  for (let i = 0; i < NL; i++) {
    const e = EASE[st.lph[i] >> 4];
    const a = st.lcol[i] * 3;
    const b = st.lnxt[i] * 3;
    for (let c = 0; c < 3; c++) st.LC[i * 3 + c] = LAMP[a + c] + (((LAMP[b + c] - LAMP[a + c]) * e) >> 12);
    st.lcx[i] = 512 + ((sinQ(st.lpx[i] >> 8) * 352) >> 15);
    st.lcy[i] = 1024 + ((sinQ(st.lpy[i] >> 8) * 704) >> 15);
    for (let x = 0; x < W; x++) {
      const d = x * 16 + 8 - st.lcx[i];
      st.DX2[i * W + x] = (d * d) >> 4;
    }
  }
  // the turning fold: 4096 over its cosine, signed
  let k = 0;
  let invc = 0;
  let inva = 0;
  if (ph === 1 || ph === 3) {
    k = st.fk;
    layerMap(st, k - 1);
    const fd = fdur(st);
    let u = pt > fd ? 4096 : Math.floor((pt * 4096) / fd);
    if (ph === 3) u = 4096 - u;
    const th = EASE[u] * 8; // 65536ths of a turn, up to half a turn
    let c = sinQ(th + 16384) >> 3;
    if (c > -100 && c < 100) c = c < 0 ? -100 : 100;
    invc = Math.floor(16777216 / c);
    inva = invc < 0 ? -invc : invc;
    if (inva > 65536) inva = 65536; // past sixteen layers' worth the slanted flap is dark anyway
  }
  // the cut: how bright the seam is and how far the piece has dropped (16ths of an LED)
  let seam = 0;
  let drop = -1;
  let palpha = 0;
  if (ph === 2) {
    layerMap(st, st.nf);
    seam = pt < 20 ? (pt * 256) / 20 : pt < 26 ? 256 : Math.max(0, 256 - (pt - 26) * 8);
    seam = Math.floor(seam);
    if (pt >= 26) {
      const t = pt - 26;
      drop = (t * t * 3) >> 2;
      palpha = 256 - t * 6;
      if (palpha < 0) palpha = 0;
    }
  }
  // the swap: how far both sheets have slid down, rows
  let offO = 0;
  let offN = 0;
  if (ph === 4) {
    const u = pt >= SWAP ? 4096 : Math.floor((pt * 4096) / SWAP);
    offO = (EASE[u] * 134) >> 12;
    offN = offO - 134;
  }
  const L = st.L;
  let cur = 0;
  lightRow(st, 0, 0);
  for (let y = 0; y < H; y++) {
    const Y = 2 * y + 1;
    // the light behind the paper: worked out on even rows, odd rows halfway between their neighbours
    const odd = y & 1;
    let oa = cur;
    let ob = cur;
    if (odd && y + 1 < H) {
      ob = cur ^ 1;
      lightRow(st, y + 1, ob);
    }
    oa *= 3 * W;
    ob *= 3 * W;
    for (let x = 0; x < W; x++) {
      const X = 2 * x + 1;
      let br = odd ? (L[oa + x] + L[ob + x]) >> 1 : L[oa + x];
      let bg = odd ? (L[oa + W + x] + L[ob + W + x]) >> 1 : L[oa + W + x];
      let bb = odd ? (L[oa + 2 * W + x] + L[ob + 2 * W + x]) >> 1 : L[oa + 2 * W + x];
      if (br > 255) br = 255;
      if (bg > 255) bg = 255;
      if (bb > 255) bb = 255;
      // the paper in front of it, 255 a layer, and the layers seen edge-on counted again for their slant
      let n = 0;
      let ti = 0;
      let glow = 0;
      if (ph === 0) n = P[y * W + x];
      else if (ph === 1 || ph === 3) {
        const j = k - 1;
        const t = st.ft[j];
        const C = st.fc[j];
        let s;
        let qx = X;
        let qy = Y;
        if (t === 0) {
          s = X - C;
          qx = C + ((s * invc) >> 12);
        } else if (t === 1) {
          s = Y - C;
          qy = C + ((s * invc) >> 12);
        } else if (t === 2) {
          s = X - Y - C;
          const d = ((invc - 4096) * s) >> 13;
          qx = X + d;
          qy = Y - d;
        } else {
          s = X + Y - C;
          const d = ((invc - 4096) * s) >> 13;
          qx = X + d;
          qy = Y + d;
        }
        const fsd = st.fs[j];
        if (s * fsd >= 0) n = lay(st, j, X, Y);
        qx = (qx & ~1) | 1;
        qy = (qy & ~1) | 1;
        if (side(st, j, qx, qy) < 0) {
          const f = lay(st, j, qx, qy);
          if (f) n += (f * inva) >> 12;
        }
      } else if (ph === 2) {
        const l = lay(st, st.nf, X, Y);
        if (l) {
          const c = cutCover(st, X, Y);
          n = (l * (256 - c)) >> 8;
          if (seam) {
            const g = 256 - (c > 128 ? c - 128 : 128 - c) * 2;
            if (g > 0) glow = (g * seam) >> 8;
          }
        }
        if (drop >= 0 && palpha) {
          const yy = y * 16 - drop;
          if (yy >= 0) {
            const Y2 = 2 * (yy >> 4) + 1;
            const l2 = lay(st, st.nf, X, Y2);
            if (l2) {
              const c2v = cutCover(st, X, Y2);
              n += (((l2 * c2v) >> 8) * palpha) >> 8;
            }
          }
        }
      } else {
        // two sheets sliding down, the old one out and the new one in
        const yo = y - offO;
        const yn = y - offN;
        if (yo >= 0 && yo < H) {
          n = st.Q[yo * W + x];
          ti = 3 * 513;
        }
        if (yn >= 0 && yn < H) {
          const m = P[yn * W + x];
          if (m) {
            n += m;
            ti = 0;
          }
        }
      }
      const p = (y * W + x) * 3;
      if (n === 0 && glow === 0) {
        OUT[p] = br;
        OUT[p + 1] = bg;
        OUT[p + 2] = bb;
        continue;
      }
      let e16 = (n * 257) >> 12;
      if (e16 > 512) e16 = 512;
      // backlit paper: the light through the paper's tint and its layers
      let r = (br * TT[ti + e16]) >> 16;
      let g = (bg * TT[ti + 513 + e16]) >> 16;
      let b = (bb * TT[ti + 1026 + e16]) >> 16;
      if (glow) {
        r += ((255 - r) * glow) >> 8;
        g += ((255 - g) * glow) >> 8;
        b += ((255 - b) * glow) >> 8;
      }
      OUT[p] = r;
      OUT[p + 1] = g;
      OUT[p + 2] = b;
    }
    if (odd && y + 1 < H) cur ^= 1;
  }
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
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
  render(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
