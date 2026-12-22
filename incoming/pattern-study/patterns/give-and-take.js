// ===== Patternflow pattern =====
// Title:   Give and Take
// Family:  notan
// Idea:    Coloured sheets lie edge to edge, and every shape cut out of a sheet turns over that edge like a page and lands on its neighbour, so what one sheet loses the other gains as a mirror image, smaller shapes cut from the landed piece turn back the other way, and light and dark keep trading places with nothing added and nothing thrown away.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the expansion of the square, an exercise in notan, the balance of dark and light (Arthur Wesley Dow, Composition, 1899; Dorr Bothwell and Marlys Mayfield, Notan, 1968); original, pattern round 647
// Round:   647
// ===============================
// @matrix 64x128
// @knobs Blade=-1..1, Sheets=0..4, Nest=-1..1, Ajar=0..1
//
// Knob 1: Blade. How the scissors go round a shape. At -1 straight snips from point to point, so
// eyes turn to diamonds and flowers to stars; in the middle smooth lobes; at 1 the cut leans and
// curls, and the petals bend over like seaweed.
// Knob 2: Sheets. How many sheets the panel is laid with: two at 0, three at 1, four at 2, six at 3,
// nine at 4. A new count turns the whole panel over like a page, with the new sheets under it.
// Knob 3: Nest. How many times a landed piece is cut again. At -1 a shape is turned over once and
// left; in the middle a smaller shape in it goes back home, and about every other time a third comes
// over again; at 1 the rings go on as long as the piece has room, four or five deep.
// Knob 4: Ajar. How far the pieces stay up off the paper. At 0 they lie flat and the colours meet
// edge to edge; from there they lift, sway and throw longer shadows, until at 1 they stand almost
// upright and the panel is a pop-up book.
//
// The panel is split into sheets, each two that touch far apart in lightness. A cut is half a shape
// with its flat side on the edge between two sheets, and it is kept as a depth an LED: how many
// nested outlines the LED is inside of. Ring n of a piece lies at home when it has been turned an
// even number of times and across the edge when it has been turned an odd number, so what shows on
// both sides follows from the depth alone, and the two halves are always each other's mirror image
// with the colours changed over. An edge runs on where three sheets meet, and a piece cut across the
// corner carries both colours. A sheet that has lain long enough turns away over the side of the
// panel, the shapes on it and all, and the next one is already being cut underneath.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 1300; // ticks run before the panel opens
const NC = 16; // cuts at once
const BUD = 90; // how much of the cuts' shapes is worked out in a tick, half rows of LEDs
const NM = 19; // sheets and the groups they were split from
const MR = 5; // how deep cuts nest
const NQ = 40; // edges between sheets
const FV = 110, FC = 120; // how far off the eye is, LEDs, for a piece and for a whole sheet

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const imin = (a, b) => (a < b ? a : b);
const imax = (a, b) => (a > b ? a : b);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the papers, eight sets of six
const PAL = [
  14, 22, 84, 228, 52, 24, 250, 230, 186, 0, 124, 122, 248, 172, 16, 126, 196, 232,
  20, 52, 190, 250, 118, 158, 252, 216, 50, 74, 8, 60, 250, 238, 214, 236, 66, 40,
  0, 70, 46, 246, 118, 14, 96, 190, 240, 92, 10, 24, 248, 228, 180, 160, 206, 50,
  86, 38, 160, 250, 104, 86, 120, 220, 176, 16, 14, 46, 246, 234, 206, 244, 180, 40,
  20, 16, 26, 214, 24, 32, 246, 240, 226, 0, 160, 168, 246, 150, 160, 214, 140, 30,
  8, 44, 66, 255, 196, 166, 56, 108, 212, 190, 26, 84, 198, 232, 218, 250, 138, 10,
  72, 30, 12, 242, 204, 92, 168, 44, 22, 40, 116, 62, 250, 222, 210, 20, 30, 74,
  34, 12, 66, 184, 226, 44, 238, 62, 142, 0, 112, 200, 236, 232, 250, 252, 112, 40,
];
const NP = 6, NG = 8;
const COUNT = [2, 3, 4, 6, 9]; // sheets at each Sheets
const TH = [256, 178, 112, 64, 32]; // where each nested cut runs, of the first
const RQ = [0, 214, 180, 140, 100]; // and how far out the ribs of a fan reach
const RB = [0, 0, 9000, 13000, 15200]; // and how narrow each nested rib is, Q14
const LOBES = [1, 1, 2, 2, 3, 3, 4, 5];

function isqrt(n) {
  let r = 0, b = 1 << 18;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];
// the angle, of 4096, whose tangent is r/256, for r up to 256
const AT = new Int32Array(257);
for (let r = 0, a = 0; r <= 256; r++) {
  while (a < 512 && sn(a) * 256 < r * cs(a)) a++;
  AT[r] = a;
}
// a turn's ease by 256ths of its time: it starts slowly, falls on the far side and settles
const EASE = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  if (t < 205) {
    const u = tdiv(t * 256, 205);
    EASE[t] = (((u * u) >> 8) * (563 - ((307 * u) >> 8))) >> 8;
  } else {
    const b = (t - 205) * 5;
    EASE[t] = 256 - ((b * (255 - b)) >> 12);
  }
}
// how light each paper is: half by the eye, half by its brightest colour of LED
const LUM = new Int32Array(NP * NG);
for (let i = 0; i < NP * NG; i++) {
  const r = PAL[i * 3], g = PAL[i * 3 + 1], b = PAL[i * 3 + 2];
  LUM[i] = (r * 77 + g * 150 + b * 29 + imax(r, imax(g, b)) * 256) >> 9;
}

const newCut = () => ({
  on: 0, ax: 0, m: 0, s0: 0, w: 0, D: 0, sg: 1, lb: 1, rb: 0, ln: 0, tw: 0, am: 0, ai: 0,
  K: 1, off: 0, j: 0, up: 0, dir: 1, mode: 0, tm: 0, tr: 0, t: 0, T: 1, sig: 0, row: 0, left: 0, shut: 0, ph: 0,
  x0: 0, y0: 0, x1: 0, y1: 0,
  A: new Int32Array(MR + 1), // the angle each ring of the piece stands at: 0 home, 2048 turned over
});

function newState() {
  const C = [];
  for (let i = 0; i < NC; i++) C.push(newCut());
  return {
    C,
    BS: new Uint8Array(N * 3), // the sheets with everything on them that lies flat, lit
    HT: new Uint8Array(N), // how high the paper is: 0 in a hole, 1 a sheet, 2 a piece on a sheet
    FB: new Uint8Array(N * 3), // the frame
    SH: new Uint8Array(N), // whose sheet each LED is
    CD: new Uint8Array(N), // whose cut, 255 none
    FL: new Uint8Array(N), // how deep in the nest, 32 to a ring
    nx: new Int32Array(NM), ny: new Int32Array(NM), nw: new Int32Array(NM), nh: new Int32Array(NM),
    nl: new Int32Array(NM), nr: new Int32Array(NM), na: new Int32Array(NM), nu: new Int32Array(NM).fill(-2), nc: new Int32Array(NM),
    Q: new Int32Array(NQ * 4), nq: 0, // the edges: 0 across the panel or 1 down it, where, from, to
    RE: new Int32Array(H), // how deep a shape can go at each step along an edge
    PH: new Int32Array(13), // what shows at each ring of a cut and how high it is, home side then away
    LC: new Int32Array(NM * 3), // the sheets' papers in the light a piece stands in
    OL: new Uint8Array(N * 3), // the picture on the page being turned away
    cn: -1, ch: 0, ct: 0, cT: 1, cx: 0, cy: 0, cw: 0, cg: 0, // the page that turns: 0 while it does, then its side, its clock and its box
    pn: -1, // the node about to turn, waiting for the cuts across its border to shut
    nt: 200, wait: 1, bud: 0, sc: 0, ss: 1, st: 0,
    init: 0, acc: 0, tk: 0, rs: 1, ns: 0, k1: 0, k2: 512, k3: 0, k4: 15, g1: 0,
  };
}
function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >> 16;

// ---- the sheets ----
function node(s, u, x, y, w, h) {
  let i = 0;
  while (i < NM - 1 && s.nu[i] !== -2) i++;
  s.nu[i] = u;
  s.nx[i] = x;
  s.ny[i] = y;
  s.nw[i] = w;
  s.nh[i] = h;
  s.nl[i] = -1;
  s.nr[i] = -1;
  return i;
}
function prune(s, i) {
  const l = s.nl[i], r = s.nr[i];
  if (l < 0) return;
  prune(s, l);
  prune(s, r);
  s.nu[l] = -2;
  s.nu[r] = -2;
  s.nl[i] = -1;
}
const leaves = (s, i) => (s.nl[i] < 0 ? 1 : leaves(s, s.nl[i]) + leaves(s, s.nr[i]));
// split a sheet into k, each about its share
function split(s, i, k) {
  if (k < 2) return;
  const x = s.nx[i], y = s.ny[i], w = s.nw[i], h = s.nh[i];
  let a = k >> 1;
  if (k > 2 && rndi(s, 2)) a = k - a;
  let f = tdiv(a * 256, k) + (k === 2 ? rndi(s, 81) - 40 : rndi(s, 41) - 20);
  const down = w < 40 ? 1 : h < 40 ? 0 : h * 2 > w * 3 ? rndi(s, 100) < 78 : rndi(s, 100) < 40;
  if (down) {
    f = (h * f) >> 8;
    s.nl[i] = node(s, i, x, y, w, f);
    s.nr[i] = node(s, i, x, y + f, w, h - f);
  } else {
    f = (w * f) >> 8;
    s.nl[i] = node(s, i, x, y, f, h);
    s.nr[i] = node(s, i, x + f, y, w - f, h);
  }
  const l = s.nl[i], r = s.nr[i];
  split(s, l, a);
  split(s, r, k - a);
}
// every straight run of edge between sheets
function edges(s) {
  const Q = s.Q;
  let n = 0;
  for (let i = 0; i < NM; i++) {
    if (s.nu[i] === -2 || s.nl[i] >= 0) continue;
    for (let ax = 0; ax < 2; ax++) {
      const m = ax ? s.nx[i] + s.nw[i] : s.ny[i] + s.nh[i];
      if (m === (ax ? W : H)) continue;
      let l = ax ? s.ny[i] : s.nx[i], r = l + (ax ? s.nh[i] : s.nw[i]);
      // join it to the runs it touches
      for (let q = 0; q < n * 4; ) {
        if (Q[q] === ax && Q[q + 1] === m && Q[q + 2] <= r && Q[q + 3] >= l) {
          l = imin(l, Q[q + 2]);
          r = imax(r, Q[q + 3]);
          n--;
          for (let k = 0; k < 4; k++) Q[q + k] = Q[n * 4 + k];
          q = 0;
        } else q += 4;
      }
      const q = n * 4;
      Q[q] = ax;
      Q[q + 1] = m;
      Q[q + 2] = l;
      Q[q + 3] = r;
      n++;
    }
  }
  s.nq = n;
}
const touch = (s, i, j) => {
  const dx = imin(s.nx[i] + s.nw[i], s.nx[j] + s.nw[j]) - imax(s.nx[i], s.nx[j]);
  const dy = imin(s.ny[i] + s.nh[i], s.ny[j] + s.nh[j]) - imax(s.ny[i], s.ny[j]);
  return (dx === 0 && dy > 0) || (dy === 0 && dx > 0);
};
// a paper for each sheet under a node: far from its neighbours in lightness, and not one of theirs
function dye(s, i) {
  if (s.nl[i] >= 0) {
    dye(s, s.nl[i]);
    dye(s, s.nr[i]);
    return;
  }
  const was = s.nc[i], b0 = s.sc * NP;
  let best = b0, bv = -99999;
  for (let c = b0; c < b0 + NP; c++) {
    let v = 110;
    for (let o = 0; o < NM; o++) {
      if (o === i || s.nu[o] === -2 || s.nl[o] >= 0 || s.nc[o] < 0) continue;
      if (touch(s, i, o)) v = imin(v, iabs(LUM[s.nc[o]] - LUM[c]));
      if (s.nc[o] === c) v -= 30;
    }
    if (c === was) v -= 60;
    v += rndi(s, 36);
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  s.nc[i] = best;
}
function own(s, i) {
  if (s.nl[i] >= 0) {
    own(s, s.nl[i]);
    own(s, s.nr[i]);
    return;
  }
  for (let y = s.ny[i]; y < s.ny[i] + s.nh[i]; y++) s.SH.fill(i, y * W + s.nx[i], y * W + s.nx[i] + s.nw[i]);
}
// whether sheet j came from node i
function under(s, j, i) {
  while (j >= 0 && j !== i) j = s.nu[j];
  return j === i;
}
// lay a node afresh with as many sheets as before, or as many as asked
function relay(s, i, k) {
  prune(s, i);
  if (k > 1) {
    split(s, i, k);
    for (let j = 0; j < NM; j++) if (s.nu[j] >= 0 && under(s, j, i)) s.nc[j] = -1;
  }
  edges(s);
  if (++s.st >= 4) {
    s.st = 0;
    s.sc = (s.sc + s.ss) % NG;
  }
  dye(s, i);
  own(s, i);
  for (let j = 0; j < NM; j++) if (s.nu[j] !== -2 && under(s, j, i)) s.na[j] = s.tk;
}

// ---- the cuts ----
// how many rings deep a point of the box is: u across, -256 to 256, v off the edge, 0 to 256
function depth(c, u, v, kr, kc) {
  u -= (((c.ln * (60 + ((kc * 5) >> 2))) >> 8) * ((v * v) >> 8)) >> 8;
  const au = iabs(u), rd = au + v, rc = isqrt(u * u + v * v), r = rd + (((rc - rd) * kr) >> 8);
  if (r >= 256) return 0;
  let ph = au >= v ? (au === 0 ? 0 : AT[tdiv(v * 256, au)]) : 1024 - AT[tdiv(au * 256, v)];
  if (u < 0) ph = 2048 - ph;
  ph += (((c.tw * kc) >> 8) * r) >> 8;
  const an = (ph - 1024) * 2, wa = an * c.lb, cw = cs(wa), tr = iabs((wa & 4095) - 2048) * 16 - 16384;
  const wv = tr + (((cw - tr) * kr) >> 8);
  const dip = 16384 - wv, R = 256 - ((((c.am * (320 - (kr >> 2))) >> 8) * dip) >> 15), q = r << 8;
  if (q >= 256 * R) return 0;
  if (c.rb) {
    const b = cs(an * c.rb);
    let n = 1;
    while (n < c.K && q < RQ[n] * R && b > RB[n] && q > 26 * R) n++;
    return n;
  }
  const I = 256 - ((c.ai * dip) >> 15);
  let n = 1;
  while (n < c.K && q < TH[n] * I) n++;
  return n;
}
// work out one row of a cut, on both sides of the edge
function bake(s, i, d) {
  const c = s.C[i], kr = s.k1 < 0 ? 256 + s.k1 : 256, kc = s.k1 > 0 ? s.k1 : 0;
  const w = c.w, D = c.D, st = c.ax ? W : 1;
  const g0 = c.m + d, g1 = c.m - 1 - d;
  let p = c.ax ? (c.s0 - w) * W + g0 : g0 * W + c.s0 - w, q = c.ax ? (c.s0 - w) * W + g1 : g1 * W + c.s0 - w;
  for (let a = 0; a < 2 * w; a++, p += st, q += st) {
    let t = 0;
    for (let k = 0; k < 16; k++)
      t += depth(c, tdiv(((a - w) * 8 + 2 * (k & 3) + 1) * 32, w), tdiv((d * 8 + 2 * (k >> 2) + 1) * 32, D), kr, kc);
    s.FL[p] = s.FL[q] = t * 2;
  }
}
// the sheets under a box and what lies flat on them, and the light on every edge of paper there
function paint(s, x0, y0, x1, y1) {
  // an edge shades or lights the LED to its lower right, so the box takes one more row and column
  x1 = imin(W, x1 + 1);
  y1 = imin(H, y1 + 1);
  const PH = s.PH, BS = s.BS;
  let last = -1, c = null;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = y * W + x, i = s.CD[p];
    let a = s.nc[s.SH[p]] * 3, h = 1;
    if (i !== 255) {
      if (i !== last) {
        last = i;
        c = s.C[i];
        // a ring's height at home and turned over: odd where the piece lies, even where the paper under it shows
        PH[0] = 3;
        PH[6] = 2;
        for (let n = 1; n <= MR; n++) {
          PH[n] = c.A[n] === 0 ? 3 : 0;
          PH[6 + n] = c.A[n] === 2048 ? 5 : 2;
        }
        PH[MR + 1 + 6] = 2;
      }
      const f = s.FL[p], r = f & 31, g = (c.ax ? x : y) - c.m;
      const o = ((g >= 0 ? 1 : -1) === c.sg ? 0 : 6) + (f >> 5), u = PH[o], v = PH[o + (r ? 1 : 0)];
      h = (r > 16 ? v : u) >> 1;
      // what is the piece's is its own sheet's colour, and the rest is the sheet over the edge
      const b = s.nc[s.SH[c.ax ? p - 2 * g - 1 : p - (2 * g + 1) * W]] * 3, own = o < 6;
      const A = own ? a : b, B = own ? b : a, j = u & 1 ? A : B, k = v & 1 ? A : B;
      if (j !== k) {
        BS[p * 3] = PAL[j] + (((PAL[k] - PAL[j]) * r) >> 5);
        BS[p * 3 + 1] = PAL[j + 1] + (((PAL[k + 1] - PAL[j + 1]) * r) >> 5);
        BS[p * 3 + 2] = PAL[j + 2] + (((PAL[k + 2] - PAL[j + 2]) * r) >> 5);
        s.HT[p] = h;
        continue;
      }
      a = j;
    }
    BS[p * 3] = PAL[a];
    BS[p * 3 + 1] = PAL[a + 1];
    BS[p * 3 + 2] = PAL[a + 2];
    s.HT[p] = h;
  }
  // a step up in the paper catches the lamp on its upper left, and shades what is under its lower right
  const HT = s.HT;
  for (let y = imax(1, y0); y < y1; y++) for (let x = imax(1, x0); x < x1; x++) {
    const p = y * W + x, a = HT[p - W - 1], b = HT[p];
    if (a === b) continue;
    const m = a > b ? 158 : 300, q = p * 3;
    BS[q] = imin(255, (BS[q] * m) >> 8);
    BS[q + 1] = imin(255, (BS[q + 1] * m) >> 8);
    BS[q + 2] = imin(255, (BS[q + 2] * m) >> 8);
  }
}
function drop(s, c) {
  c.on = 0;
  for (let y = c.y0; y < c.y1; y++) s.CD.fill(255, y * W + c.x0, y * W + c.x1);
  paint(s, c.x0, c.y0, c.x1, c.y1);
}
const meets = (c, x, y, w, h) => c.x0 < x + w && c.x1 > x && c.y0 < y + h && c.y1 > y;

// cut a row of shapes along an edge, wherever two of them leave the most room
function program(s) {
  if (s.nq === 0) return;
  const Q = s.Q, RE = s.RE, SH = s.SH, CD = s.CD, pn = s.pn;
  let best = 0, w = 0, D = 0, n = 0, x0 = 0, ax = 0, m = 0;
  for (let e = 0; e < 2; e++) {
    const q = rndi(s, s.nq) * 4, x = Q[q], m1 = Q[q + 1], l0 = Q[q + 2], L = Q[q + 3] - l0, st = x ? 1 : W;
    // how deep a shape can go at each step along it
    for (let z = 0; z < L; z++) {
      const p = x ? (l0 + z) * W + m1 : m1 * W + l0 + z, a = SH[p], b = SH[p - st];
      let d = 0;
      while (d < 40) {
        const g1 = m1 + d, g0 = m1 - 1 - d;
        if (g0 < 0 || g1 >= (x ? W : H)) break;
        const u = p + d * st, v = p - (d + 1) * st;
        if (SH[u] !== a || SH[v] !== b || CD[u] !== 255 || CD[v] !== 255) break;
        d++;
      }
      if (pn >= 0 && under(s, a, pn) !== under(s, b, pn)) d = 0;
      RE[z] = d;
    }
    for (let t = 0; t < 10; t++) {
      const nr = rndi(s, 100), n1 = nr < 50 ? 1 : nr < 76 ? 2 : nr < 90 ? 3 : 4;
      const wm = imin(31, tdiv(L - 1 - n1, 2 * n1));
      if (wm < 7) continue;
      const w1 = 7 + rndi(s, wm - 6), sp = n1 * (2 * w1 + 1) + 1, z0 = rndi(s, L - sp + 1);
      let d = 40;
      for (let z = z0; z < z0 + sp; z++) if (RE[z] < d) d = RE[z];
      d = imin(d - 1, (w1 * 7) >> 2);
      if (d < 7 || d * 2 < w1) continue;
      const v = n1 * w1 * d;
      if (v > best) {
        best = v;
        w = w1;
        D = d;
        n = n1;
        x0 = l0 + z0 + 1;
        ax = x;
        m = m1;
      }
    }
  }
  let fr = 0;
  for (let i = 0; i < NC; i++) if (!s.C[i].on) fr++;
  // a small gap is mostly left as it is
  if (n === 0 || fr < n || rndi(s, 320) > best) return;
  let lb = LOBES[rndi(s, 8)];
  if (lb * 4 > w) lb = imax(1, w >> 2);
  // the cut inside keeps the outline, deepens it, or rounds off a shallow one
  const it = rndi(s, 100), am = it < 30 ? 30 + rndi(s, 45) : lb === 1 ? 20 + rndi(s, 90) : 70 + rndi(s, 90);
  const ai = it < 30 ? am >> 3 : it < 72 ? am : am + 50;
  const rb = w >= 11 && D >= 11 && rndi(s, 100) < 32 ? 3 + rndi(s, 5) : 0;
  let sg = rndi(s, 2) ? 1 : -1, ln = 90 + rndi(s, 160);
  if (rndi(s, 2)) ln = -ln;
  const tw = 500 + rndi(s, 500), alt = rndi(s, 100) < 45, mir = rndi(s, 100) < 50, off = rndi(s, 229) - 128;
  for (let k = 0, i = 0; k < n; k++) {
    while (s.C[i].on) i++;
    const c = s.C[i];
    c.on = 1;
    c.ax = ax;
    c.m = m;
    c.w = w;
    c.D = D;
    c.s0 = x0 + w + k * (2 * w + 1);
    c.sg = sg;
    c.lb = lb;
    c.rb = rb;
    c.am = am;
    c.ai = ai;
    c.ln = ln;
    c.tw = ln < 0 ? -tw : tw;
    c.K = imin(MR, imax(1, tdiv(imin(w, D), 4)));
    c.off = off;
    c.j = 0;
    c.dir = 1;
    c.mode = 3;
    c.tm = k * 16;
    c.row = 0;
    c.left = D;
    c.shut = 0;
    c.sig = 0;
    c.ph = rndi(s, 4096);
    c.A.fill(0);
    c.x0 = ax ? m - D : c.s0 - w;
    c.x1 = ax ? m + D : c.s0 + w;
    c.y0 = ax ? c.s0 - w : m - D;
    c.y1 = ax ? c.s0 + w : m + D;
    // the place is taken at once, and the shape is worked out row by row
    for (let y = c.y0; y < c.y1; y++) {
      s.CD.fill(i, y * W + c.x0, y * W + c.x1);
      s.FL.fill(0, y * W + c.x0, y * W + c.x1);
    }
    if (alt) sg = -sg;
    if (mir) ln = -ln;
  }
}
// where a ring lies once it has been turned f times
function rest(s, c, f, lift) {
  if (f === 0) return 0;
  return f & 1 ? 2048 - lift : lift;
}
function step(s, c, i) {
  if (c.left > 0) {
    // a few rows of the shape, as many as this tick still has time for
    while (c.left > 0 && s.bud > 0) {
      s.bud -= c.w;
      bake(s, i, c.row);
      c.row = c.row + 1 === c.D ? 0 : c.row + 1;
      c.left--;
    }
    if (c.left === 0 && c.mode !== 3) c.sig = -1;
    if (c.mode === 3) {
      if (c.left === 0) c.mode = 0;
      return;
    }
  }
  let goal = 1 + (((s.k3 + 256) * 2 + c.off) >> 8);
  goal = goal < 1 ? 1 : goal > c.K ? c.K : goal;
  if (c.shut || c.dir < 0) goal = 0;
  const lf = s.k4 > 24 ? tdiv((s.k4 - 24) * 900, 232) : 0;
  let e = 0;
  if (c.mode === 0) {
    if (c.tm > 0 && !c.shut) c.tm--;
    if (c.j < goal) {
      if (c.tm <= 0) {
        c.j++;
        c.mode = 1;
        c.tr = 0;
      }
    } else if (c.j > goal) {
      if (c.tm <= 0 || goal > 0 || c.shut) {
        c.mode = 2;
        c.dir = goal > 0 ? 1 : -1;
        c.up = 0;
        c.t = 0;
        c.T = 60 + 2 * c.D;
      }
    } else if (goal === 0) {
      drop(s, c);
      return;
    } else if (c.tm <= 0) {
      c.dir = -1;
      c.tm = 0;
    }
  } else if (c.mode === 1) {
    c.tr += 56;
    if (c.tr >= 2048) {
      c.mode = 2;
      c.up = 1;
      c.t = 0;
      c.T = 60 + 2 * c.D;
    }
  } else {
    c.t += c.shut ? 2 : 1;
    e = EASE[imin(256, tdiv(c.t * 256, c.T))];
    if (c.t >= c.T) {
      c.mode = 0;
      if (!c.up) c.j--;
      c.tm = c.up && c.j === goal ? 170 + rndi(s, 360) : 6 + rndi(s, 20);
    }
  }
  // where each ring stands
  let sig = 0;
  for (let n = 1; n <= MR; n++) {
    const o = imin(n, c.j), li = lf === 0 ? 0 : (lf * (220 + ((sn(s.tk * (23 + (o & 1) * 6) + c.ph + o * 700) * 44) >> 14))) >> 8;
    let a;
    if (n >= c.j && c.mode === 2) {
      const a0 = rest(s, c, c.up ? c.j - 1 : c.j, li), a1 = rest(s, c, c.up ? c.j : c.j - 1, li);
      a = a0 + (((a1 - a0) * e) >> 8);
    } else a = rest(s, c, n < c.j ? n : c.mode === 1 ? c.j - 1 : c.j, li);
    c.A[n] = a;
    sig = sig * 3 + (a === 0 ? 0 : a === 2048 ? 1 : 2);
  }
  if (sig !== c.sig) {
    c.sig = sig;
    paint(s, c.x0, c.y0, c.x1, c.y1);
  }
}
// a node's page turns away over the side of the panel, and what it covered is already laid afresh
function turn(s, i, k) {
  compose(s);
  s.OL.set(s.FB);
  const x = s.nx[i], y = s.ny[i], w = s.nw[i], h = s.nh[i];
  for (let q = 0; q < NC; q++) if (s.C[q].on && meets(s.C[q], x, y, w, h)) s.C[q].on = 0;
  for (let r = y; r < y + h; r++) s.CD.fill(255, r * W + x, r * W + x + w);
  // it hangs on a side of the panel, the one it swings over quickest
  const f = rndi(s, 2);
  let b = 999;
  for (let q = 0; q < 4; q++) {
    const o = q ^ f, d = o < 2 ? w : h;
    if ((o === 0 ? x === 0 : o === 1 ? x + w === W : o === 2 ? y === 0 : y + h === H) && d < b) {
      b = d;
      s.ch = o;
    }
  }
  s.cn = 0;
  s.cx = x;
  s.cy = y;
  s.cw = w;
  s.cg = h;
  s.ct = 0;
  s.cT = 50 + b;
  relay(s, i, k);
  paint(s, x, y, x + w, y + h);
}
function tick(s) {
  s.tk = (s.tk + 1) >>> 0;
  s.bud = BUD;
  for (let k = 0; k < NC; k++) {
    const i = (s.tk + k) & (NC - 1);
    if (s.C[i].on) step(s, s.C[i], i);
  }
  if (s.cn >= 0) {
    if (++s.ct >= s.cT) s.cn = -1;
  } else if (s.pn >= 0) {
    const i = s.pn, x = s.nx[i], y = s.ny[i], w = s.nw[i], h = s.nh[i];
    let busy = 0;
    for (let k = 0; k < NC; k++) {
      const c = s.C[k];
      if (c.on && meets(c, x, y, w, h) && (c.x0 < x || c.y0 < y || c.x1 > x + w || c.y1 > y + h)) {
        c.shut = 1;
        busy = 1;
      }
    }
    if (!busy) {
      turn(s, i, leaves(s, i));
      s.pn = -1;
      s.nt = 60 + rndi(s, 160);
    }
  } else if (--s.nt <= 0) {
    // the sheet that has lain longest turns, often together with the one it was split from
    let i = -1;
    for (let j = 0; j < NM; j++) if (s.nu[j] !== -2 && s.nl[j] < 0 && (i < 0 || s.na[j] < s.na[i])) i = j;
    const t = rndi(s, 100);
    if (t < 9) i = 0;
    else if (t < 60 && s.nu[i] > 0) i = s.nu[i];
    while (s.nx[i] > 0 && s.ny[i] > 0 && s.nx[i] + s.nw[i] < W && s.ny[i] + s.nh[i] < H) i = s.nu[i];
    s.pn = i;
  }
  if (--s.wait <= 0) {
    s.wait = 5 + rndi(s, 10);
    program(s);
  }
}

// how much lies turned over and will lie for a second yet
function lying(s) {
  let a = 0;
  for (let i = 0; i < NC; i++) if (s.C[i].on && s.C[i].mode === 0 && s.C[i].tm > 90 && !s.C[i].shut) a += s.C[i].w * s.C[i].D;
  return a;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], 0, 256);
  const ns = COUNT[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.g1 = s.k1;
    s.sc = rndi(s, NG);
    s.ss = 1 + 2 * rndi(s, 4);
    s.CD.fill(255);
    s.nc.fill(-1);
    node(s, -1, 0, 0, W, H);
    relay(s, 0, ns);
    paint(s, 0, 0, W, H);
    s.ns = ns;
    s.init = 1;
    // and it opens on a moment when enough has just been given and taken
    for (let k = 0; k < PRE || (k < 3 * PRE && lying(s) < 700); k++) tick(s);
  }
  if (ns !== s.ns) {
    // the whole panel is one page, and under it lies the new count
    s.ns = ns;
    s.pn = -1;
    if (s.cn < 0 || s.cw < W || s.cg < H || s.ct > 30) turn(s, 0, ns);
    else {
      for (let i = 0; i < NC; i++) s.C[i].on = 0;
      s.CD.fill(255);
      relay(s, 0, ns);
      paint(s, 0, 0, W, H);
    }
  }
  if (s.k1 !== s.g1) {
    s.g1 = s.k1;
    for (let i = 0; i < NC; i++) if (s.C[i].on) s.C[i].left = s.C[i].D;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// how much of the lamp a paper turned by an angle catches, Q8: sg is the side it hangs on
function light(C, S, sg) {
  let v = (8192 * sg * S + 14189 * C) >> 14;
  if (C < 0) v = -v;
  return 110 + ((imax(0, v) * 168) >> 14);
}

// the blade going round a shape before it turns
function trace(s, c) {
  const FB = s.FB, FL = s.FL, lv = c.j * 32 - 16, st = c.ax ? W : 1, sd = c.ax ? 1 : W;
  const g = (c.j & 1 ? 1 : -1) * c.sg;
  for (let d = 0; d < c.D; d++) {
    const y = g > 0 ? c.m + d : c.m - 1 - d;
    let p = c.ax ? (c.s0 - c.w) * W + y : y * W + c.s0 - c.w;
    for (let a = -c.w; a < c.w; a++, p += st) {
      if (FL[p] < lv) continue;
      if (a > -c.w && a < c.w - 1 && d < c.D - 1 && FL[p - st] >= lv && FL[p + st] >= lv && FL[p + g * sd] >= lv) continue;
      const u = 2 * a + 1, au = iabs(u), v = 2 * d + 1;
      let an = au >= v ? AT[tdiv(v * 256, au)] : 1024 - AT[tdiv(au * 256, v)];
      if (u > 0) an = 2048 - an;
      if (an > c.tr) continue;
      const q = p * 3;
      if (an > c.tr - 130) FB[q] = FB[q + 1] = FB[q + 2] = 255;
      else {
        FB[q] = (FB[q] * 90) >> 8;
        FB[q + 1] = (FB[q + 1] * 90) >> 8;
        FB[q + 2] = (FB[q + 2] * 90) >> 8;
      }
    }
  }
}
// the rings of a piece from n to `to`, which stand at one angle, or their shadow
function flap(s, c, n, to, shade) {
  const FB = s.FB, FL = s.FL, a = c.A[n], C = cs(a), S = sn(a), D = c.D, w = c.w, hi = 32 * to, lo = 32 * n - 32;
  const st = c.ax ? W : 1, top = c.ax ? W : H, sid = c.ax ? H : W, SH = s.SH, LC = s.LC;
  if (!shade) {
    const br = light(C, S, c.sg);
    for (let i = 0; i < NM; i++) if (s.nu[i] !== -2 && s.nl[i] < 0) for (let k = 0; k < 3; k++) LC[i * 3 + k] = imin(255, (PAL[s.nc[i] * 3 + k] * br) >> 8);
  }
  const dk = 140 - (S >> 8), ld = 9011 * c.sg;
  // from the edge out to the tip, one row of LEDs at a time
  const fw = shade ? C + ((S * ld) >> 14) : C, dir = fw >= 0 ? 1 : -1;
  for (let k = 0; k < 2 * D; k++) {
    const t = dir * (k * 256 + 128); // toward home, LEDs Q8
    let d, z, sh = 0;
    if (shade) {
      if (iabs(fw) < 256) return;
      d = tdiv(t << 6, fw >> 8);
      if (d >= D << 8) return;
      z = 16384;
      sh = (((d * S) >> 14) * 115) >> 8;
    } else {
      const den = (C * FV + ((t * S) >> 8)) >> 8;
      if (den === 0 || den > 0 !== dir > 0) return;
      d = tdiv(t * FV * 64, den);
      if (d >= D << 8 || d < 0) return;
      z = 16384 - tdiv((d * S) >> 8, FV);
    }
    const o = dir * k + (dir < 0 ? -1 : 0), y = c.sg > 0 ? c.m + o : c.m - 1 - o;
    if (y < 0 || y >= top) return;
    const di = d >> 8, sy = c.sg > 0 ? c.m + di : c.m - 1 - di;
    // the span of LEDs the row covers
    const hw = tdiv(w << 14, z) + 2;
    let q0 = imax(-hw, -c.s0) + (sh >> 8) - (sh ? 1 : 0), q1 = imin(hw + (sh >> 8) + 1, sid - c.s0);
    if (q0 < -c.s0) q0 = -c.s0;
    let e = (((2 * q0 + 1) * z) >> 1) - (sh << 6);
    let p = (c.ax ? (c.s0 + q0) * W + y : y * W + c.s0 + q0) * 3;
    const src = c.ax ? c.s0 * W + sy : sy * W + c.s0;
    for (let q = q0; q < q1; q++, e += z, p += st * 3) {
      const si = e >> 14;
      if (si < -w || si >= w) continue;
      const f = FL[src + si * st];
      if (f <= lo) continue;
      const al = (f >= lo + 32 ? 32 : f - lo) - (f <= hi ? 0 : f >= hi + 32 ? 32 : f - hi);
      if (al <= 0) continue;
      if (shade) {
        const m = 256 - ((dk * al) >> 5);
        FB[p] = (FB[p] * m) >> 8;
        FB[p + 1] = (FB[p + 1] * m) >> 8;
        FB[p + 2] = (FB[p + 2] * m) >> 8;
      } else {
        const k = SH[src + si * st] * 3;
        FB[p] += ((LC[k] - FB[p]) * al) >> 5;
        FB[p + 1] += ((LC[k + 1] - FB[p + 1]) * al) >> 5;
        FB[p + 2] += ((LC[k + 2] - FB[p + 2]) * al) >> 5;
      }
    }
  }
}
// the page on its way over the side of the panel, and its shadow on what it uncovers
function page(s) {
  const FB = s.FB, OL = s.OL, o = s.ch, ax = o < 2 ? 1 : 0, far = o & 1, X = s.cx, Y = s.cy;
  const u = tdiv(s.ct * 256, s.cT), a = (u * (64 + ((192 * u) >> 8))) >> 6; // 0 to 1024
  const C = cs(a), S = sn(a), br = light(C, S, 1);
  const ext = ax ? s.cw : s.cg, hc = (ax ? s.cg : s.cw) << 7, c0 = ((ax ? Y : X) << 8) + hc, m = ax ? X : Y;
  const sid = ax ? H : W, st = ax ? W : 1, sd = ax ? 1 : W, l0 = (c0 - hc) >> 8, l1 = (c0 + hc) >> 8;
  const reach = (ext * (far ? C : C + ((S * 9011) >> 14))) >> 6;
  for (let k = 0; k < ext; k++) {
    const y = far ? m + ext - 1 - k : m + k, t = k * 256 + 128;
    // the shadow
    let q = imin(imax(reach - t + 256, 0), 512);
    if (q > 0) {
      q = 256 - ((q * (60 + (C >> 8))) >> 9);
      for (let x = l0, p = (l0 * st + y * sd) * 3; x < l1; x++, p += st * 3) {
        FB[p] = (FB[p] * q) >> 8;
        FB[p + 1] = (FB[p + 1] * q) >> 8;
        FB[p + 2] = (FB[p + 2] * q) >> 8;
      }
    }
    const den = (C * FC + ((t * S) >> 8)) >> 8;
    if (den <= 0) continue;
    const d = tdiv(t * FC * 32, den) * 2, ea = imin(256, (ext << 8) - d + 128);
    if (ea <= 0) continue;
    const di = imin(ext - 1, d >> 8), sy = (far ? m + ext - 1 - di : m + di) * sd;
    const z = 16384 - tdiv((d * S) >> 8, FC), ez = z >> 6;
    let e = c0 + ((((128 - c0) >> 2) * z) >> 12), p = y * sd * 3;
    for (let x = 0; x < sid; x++, e += ez, p += st * 3) {
      let al = imin(e - c0 + hc, c0 + hc - e) + 128;
      if (al <= 0) continue;
      al = imin(al, ea);
      const v = imin(l1 - 1, imax(l0, e >> 8)), w = (v * st + sy) * 3;
      FB[p] += ((imin(255, (OL[w] * br) >> 8) - FB[p]) * al) >> 8;
      FB[p + 1] += ((imin(255, (OL[w + 1] * br) >> 8) - FB[p + 1]) * al) >> 8;
      FB[p + 2] += ((imin(255, (OL[w + 2] * br) >> 8) - FB[p + 2]) * al) >> 8;
    }
  }
}

// the sheets, what lies on them, what is in the air and the page that turns
function compose(s) {
  s.FB.set(s.BS);
  for (let i = 0; i < NC; i++) if (s.C[i].on && s.C[i].mode === 1) trace(s, s.C[i]);
  for (let e = 1; e >= 0; e--)
    for (let i = 0; i < NC; i++) {
      const c = s.C[i];
      if (!c.on) continue;
      for (let n = 1, m; n <= MR; n = m + 1) {
        m = n;
        while (m < MR && c.A[m + 1] === c.A[n]) m++;
        if (c.A[n] !== 0 && c.A[n] !== 2048) flap(s, c, n, m, e);
      }
    }
  if (s.cn >= 0) page(s);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  compose(s);
  const FB = s.FB;
  for (let p = 0, q = 0; p < N; p++, q += 3) display.setPixel(p & 63, p >> 6, FB[q], FB[q + 1], FB[q + 2]);
}
