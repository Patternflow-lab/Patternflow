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
// Knob 1: Blade. How the shapes are cut.
// Knob 2: Sheets. How many sheets the panel is laid with.
// Knob 3: Nest. How many times a landed piece is cut again.
// Knob 4: Ajar. How far the pieces stay lifted off the paper.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 1300; // ticks run before the panel opens
const NC = 20; // cuts at once
const NM = 19; // sheets and the groups they were split from
const MR = 5; // how deep cuts nest
const NQ = 40; // edges between sheets
const FV = 110, FC = 210; // how far off the eye is, LEDs, for a piece and for a whole sheet
const TURN = 100; // ticks a sheet takes to turn over

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const imin = (a, b) => (a < b ? a : b);
const imax = (a, b) => (a > b ? a : b);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the papers, five sets of six
const PAL = [
  14, 22, 84, 228, 52, 24, 250, 230, 186, 0, 124, 122, 248, 172, 16, 126, 196, 232,
  20, 52, 190, 250, 118, 158, 252, 216, 50, 74, 8, 60, 250, 238, 214, 236, 66, 40,
  0, 70, 46, 246, 118, 14, 96, 190, 240, 92, 10, 24, 248, 228, 180, 160, 206, 50,
  86, 38, 160, 250, 104, 86, 120, 220, 176, 16, 14, 46, 246, 234, 206, 244, 180, 40,
  20, 16, 26, 214, 24, 32, 246, 240, 226, 0, 160, 168, 246, 150, 160, 214, 140, 30,
];
const NP = 6, NG = 5;
const COUNT = [2, 3, 5, 7, 10]; // sheets at each Sheets
const TH = [256, 186, 128, 78, 38]; // where each nested cut runs, of the first
const RQ = [0, 214, 180, 140, 100]; // and how far out the ribs of a fan reach
const RB = [0, 0, 9000, 13000, 15200]; // and how narrow each nested rib is, Q14
const LOBES = [1, 1, 2, 3, 3, 4, 5, 7];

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
const LUM = new Int32Array(NP * NG);
for (let i = 0; i < NP * NG; i++) LUM[i] = (PAL[i * 3] * 77 + PAL[i * 3 + 1] * 150 + PAL[i * 3 + 2] * 29) >> 8;

const newCut = () => ({
  on: 0, ax: 0, m: 0, s0: 0, w: 0, D: 0, sg: 1, ha: 0, hb: 0, lb: 1, rb: 0, ln: 0, tw: 0, am: 0,
  K: 1, off: 0, j: 0, dir: 1, mode: 0, tm: 0, tr: 0, t: 0, T: 1, sig: 0, row: 0, left: 0, shut: 0, ph: 0,
  x0: 0, y0: 0, x1: 0, y1: 0,
  A: new Int32Array(MR + 1), // the angle each ring of the piece stands at: 0 home, 2048 turned over
});

function newState() {
  const C = [];
  for (let i = 0; i < NC; i++) C.push(newCut());
  return {
    C,
    BS: new Uint8Array(N * 3), // the sheets with everything on them that lies flat
    HT: new Uint8Array(N), // how high the paper is: 0 in a hole, 1 a sheet, 2 a piece on a sheet
    FB: new Uint8Array(N * 3), // the frame
    SH: new Uint8Array(N), // whose sheet each LED is
    CD: new Uint8Array(N), // whose cut, 255 none
    FL: new Uint8Array(N), // how deep in the nest, 32 to a ring
    nx: new Int32Array(NM), ny: new Int32Array(NM), nw: new Int32Array(NM), nh: new Int32Array(NM),
    nl: new Int32Array(NM), nr: new Int32Array(NM), nu: new Int32Array(NM).fill(-2), nc: new Int32Array(NM),
    Q: new Int32Array(NQ * 6), nq: 0, // edges: across, where, from, to, the sheet before and the one after
    PC: new Int32Array(12), PH: new Int32Array(12), // a cut's paper and height by ring, home side then away
    cn: -1, ca: 0, ct: 0, // the node being turned, about which line, for how long
    pn: -1, // the node waiting for its cuts to shut
    nt: 600, wait: 1, sc: 0, st: 0,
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
// every edge two sheets share
function edges(s) {
  let n = 0;
  const Q = s.Q;
  for (let i = 0; i < NM; i++) {
    if (s.nu[i] === -2 || s.nl[i] >= 0) continue;
    for (let j = 0; j < NM; j++) {
      if (s.nu[j] === -2 || s.nl[j] >= 0 || i === j || n >= NQ) continue;
      let l, r, ax = -1, m = 0;
      if (s.ny[i] + s.nh[i] === s.ny[j]) {
        ax = 0;
        m = s.ny[j];
        l = imax(s.nx[i], s.nx[j]);
        r = imin(s.nx[i] + s.nw[i], s.nx[j] + s.nw[j]);
      } else if (s.nx[i] + s.nw[i] === s.nx[j]) {
        ax = 1;
        m = s.nx[j];
        l = imax(s.ny[i], s.ny[j]);
        r = imin(s.ny[i] + s.nh[i], s.ny[j] + s.nh[j]);
      }
      if (ax < 0 || r <= l) continue;
      const q = n * 6;
      Q[q] = ax;
      Q[q + 1] = m;
      Q[q + 2] = l;
      Q[q + 3] = r;
      Q[q + 4] = i;
      Q[q + 5] = j;
      n++;
    }
  }
  s.nq = n;
}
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
    for (let q = 0; q < s.nq * 6; q += 6) {
      const o = s.Q[q + 4] === i ? s.Q[q + 5] : s.Q[q + 5] === i ? s.Q[q + 4] : -1;
      if (o < 0 || s.nc[o] < 0) continue;
      const d = iabs(LUM[s.nc[o]] - LUM[c]);
      if (d < v) v = d;
    }
    for (let o = 0; o < NM; o++) if (o !== i && s.nu[o] !== -2 && s.nl[o] < 0 && s.nc[o] === c) v -= 30;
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
// lay a node afresh with as many sheets as before, or as many as asked
function relay(s, i, k) {
  prune(s, i);
  if (k > 1) {
    split(s, i, k);
    for (let j = 0; j < NM; j++) if (s.nu[j] >= 0) {
      let u = j;
      while (u >= 0 && u !== i) u = s.nu[u];
      if (u === i) s.nc[j] = -1;
    }
  }
  edges(s);
  if (++s.st >= 4) {
    s.st = 0;
    s.sc = (s.sc + 1 + rndi(s, NG - 1)) % NG;
  }
  dye(s, i);
  own(s, i);
}

// ---- the cuts ----
// how many rings deep a point of the box is: u across, -256 to 256, v off the edge, 0 to 256
function depth(c, u, v, kr, kc) {
  u -= (((c.ln * (70 + kc)) >> 8) * ((v * v) >> 8)) >> 8;
  const au = iabs(u), rd = au + v, rc = isqrt(u * u + v * v), r = rd + (((rc - rd) * kr) >> 8);
  if (r >= 256) return 0;
  let ph = au >= v ? (au === 0 ? 0 : AT[tdiv(v * 256, au)]) : 1024 - AT[tdiv(au * 256, v)];
  if (u < 0) ph = 2048 - ph;
  ph += (((c.tw * kc) >> 8) * r) >> 8;
  const an = (ph - 1024) * 2, wa = an * c.lb, cw = cs(wa), tr = iabs((wa & 4095) - 2048) * 16 - 16384;
  const wv = tr + (((cw - tr) * kr) >> 8);
  const R = 256 - ((c.am * (16384 - wv)) >> 15), q = r << 8;
  if (q >= 256 * R) return 0;
  if (c.rb) {
    const b = cs(an * c.rb);
    let n = 1;
    while (n < c.K && q < RQ[n] * R && b > RB[n] && q > 26 * R) n++;
    return n;
  }
  let n = 1;
  while (n < c.K && q < TH[n] * R) n++;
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
    s.CD[p] = s.CD[q] = i;
  }
}
// the sheets under a box and what lies flat on them
function paint(s, x0, y0, x1, y1) {
  const PC = s.PC, PH = s.PH, BS = s.BS;
  let last = -1, c = null;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = y * W + x, i = s.CD[p];
    let a = s.nc[s.SH[p]] * 3, h = 1;
    if (i !== 255) {
      if (i !== last) {
        last = i;
        c = s.C[i];
        const A = s.nc[c.ha] * 3, B = s.nc[c.hb] * 3;
        PC[0] = A;
        PH[0] = 1;
        PC[6] = B;
        PH[6] = 1;
        for (let n = 1; n <= MR; n++) {
          const e = c.A[n];
          PC[n] = e === 0 ? A : B;
          PH[n] = e === 0 ? 1 : 0;
          PC[6 + n] = e === 2048 ? A : B;
          PH[6 + n] = e === 2048 ? 2 : 1;
        }
      }
      const f = s.FL[p], n = f >> 5, r = f & 31, g = (c.ax ? x : y) - c.m;
      const o = (g >= 0 ? 1 : -1) === c.sg ? 0 : 6;
      a = PC[o + n];
      h = PH[o + n + (r > 16 ? 1 : 0)];
      if (r) {
        const b = PC[o + n + 1];
        BS[p * 3] = PAL[a] + (((PAL[b] - PAL[a]) * r) >> 5);
        BS[p * 3 + 1] = PAL[a + 1] + (((PAL[b + 1] - PAL[a + 1]) * r) >> 5);
        BS[p * 3 + 2] = PAL[a + 2] + (((PAL[b + 2] - PAL[a + 2]) * r) >> 5);
        s.HT[p] = h;
        continue;
      }
    }
    BS[p * 3] = PAL[a];
    BS[p * 3 + 1] = PAL[a + 1];
    BS[p * 3 + 2] = PAL[a + 2];
    s.HT[p] = h;
  }
}
function drop(s, c) {
  c.on = 0;
  for (let y = c.y0; y < c.y1; y++) s.CD.fill(255, y * W + c.x0, y * W + c.x1);
  paint(s, c.x0, c.y0, c.x1, c.y1);
}
const meets = (c, x, y, w, h) => c.x0 < x + w && c.x1 > x && c.y0 < y + h && c.y1 > y;

// cut a row of shapes along one edge
function program(s) {
  if (s.nq === 0) return;
  const q = rndi(s, s.nq) * 6, Q = s.Q, L = Q[q + 3] - Q[q + 2];
  if (L < 14) return;
  const a = Q[q + 4], b = Q[q + 5], ax = Q[q], m = Q[q + 1];
  const da = ax ? s.nw[a] : s.nh[a], db = ax ? s.nw[b] : s.nh[b];
  const most = imin(4, tdiv(L, 14));
  let n = 1 + rndi(s, most);
  if (n > 2 && rndi(s, 2)) n--;
  let fr = 0;
  for (let i = 0; i < NC; i++) if (!s.C[i].on) fr++;
  if (fr < n) return;
  const w = imin(tdiv(L - 1 - n, 2 * n), 29);
  let D = imin(imin(da, db) - 2, imin(36, (w * (200 + rndi(s, 260))) >> 8));
  const x0 = Q[q + 2] + ((L - n * (2 * w + 1)) >> 1) + 1;
  let ok = 0;
  while (D >= 8 && !ok) {
    ok = 1;
    const l = x0 - 1, r = x0 + n * (2 * w + 1), bx = ax ? m - D - 1 : l, by = ax ? l : m - D - 1, bw = ax ? 2 * D + 2 : r - l, bh = ax ? r - l : 2 * D + 2;
    for (let i = 0; i < NC; i++) if (s.C[i].on && meets(s.C[i], bx, by, bw, bh)) ok = 0;
    if (s.pn >= 0 && bx < s.nx[s.pn] + s.nw[s.pn] && bx + bw > s.nx[s.pn] && by < s.ny[s.pn] + s.nh[s.pn] && by + bh > s.ny[s.pn]) return;
    if (!ok) D -= 4;
  }
  if (!ok) return;
  const lb = LOBES[rndi(s, 8)], am = lb === 1 ? 30 + rndi(s, 80) : 60 + rndi(s, 100);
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
    c.ha = sg < 0 ? a : b;
    c.hb = sg < 0 ? b : a;
    c.lb = lb;
    c.rb = rb;
    c.am = am;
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
    // two rows of the shape a tick
    for (let k = 0; k < 2 && c.left > 0; k++) {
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
  const lf = s.k4 > 24 ? tdiv((s.k4 - 24) * 560, 232) : 0;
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
      if (c.tm <= 0 || goal > 0) {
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
      c.tm = c.up && c.j === goal ? 280 + rndi(s, 520) : 8 + rndi(s, 26);
    }
  }
  // where each ring stands
  let sig = 0;
  for (let n = 1; n <= MR; n++) {
    const li = lf === 0 ? 0 : (lf * (220 + ((sn(s.tk * (23 + (n & 1) * 6) + c.ph + n * 700) * 44) >> 14))) >> 8;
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
function tick(s) {
  s.tk = (s.tk + 1) >>> 0;
  for (let i = 0; i < NC; i++) if (s.C[i].on) step(s, s.C[i], i);
  if (s.cn >= 0) {
    if (++s.ct >= TURN) {
      const i = s.cn;
      s.cn = -1;
      paint(s, s.nx[i], s.ny[i], s.nx[i] + s.nw[i], s.ny[i] + s.nh[i]);
      s.nt = 500 + rndi(s, 500);
    }
  } else if (s.pn >= 0) {
    const i = s.pn, x = s.nx[i], y = s.ny[i], w = s.nw[i], h = s.nh[i];
    let busy = 0;
    for (let k = 0; k < NC; k++) if (s.C[k].on && meets(s.C[k], x, y, w, h)) {
      s.C[k].shut = 1;
      busy = 1;
    }
    if (!busy) {
      s.cn = i;
      s.ct = 0;
      s.ca = w > h ? 1 : w < h ? 0 : rndi(s, 2);
      relay(s, i, leaves(s, i));
    }
  } else if (--s.nt <= 0) {
    // a sheet to turn over, or now and then a group of them as one
    const t = rndi(s, 100);
    let i = rndi(s, NM);
    for (let k = 0; k < 60; k++, i = i + 1 === NM ? 0 : i + 1) {
      if (s.nu[i] === -2) continue;
      const lf = s.nl[i] < 0;
      if (t < 8 ? s.nu[i] === -1 : t < 40 ? !lf && s.nu[i] >= 0 : lf) {
        s.pn = i;
        break;
      }
      if (k > 40 && lf) {
        s.pn = i;
        break;
      }
    }
  }
  if (s.cn >= 0) s.pn = s.cn;
  else if (s.nt > 0) s.pn = -1;
  if (--s.wait <= 0) {
    s.wait = 5 + rndi(s, 10);
    program(s);
  }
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
    s.CD.fill(255);
    s.nc.fill(-1);
    node(s, -1, 0, 0, W, H);
    relay(s, 0, ns);
    paint(s, 0, 0, W, H);
    s.ns = ns;
    s.init = 1;
    for (let k = 0; k < PRE; k++) tick(s);
  }
  if (ns !== s.ns) {
    // the whole panel turns over, with the new count on its back
    s.ns = ns;
    if (s.cn !== 0 || s.ct > 40) {
      s.BS.set(s.FB);
      s.HT.fill(1);
      s.cn = 0;
      s.ct = 0;
      s.ca = 0;
    }
    s.pn = 0;
    for (let i = 0; i < NC; i++) s.C[i].on = 0;
    s.CD.fill(255);
    relay(s, 0, ns);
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
// one ring of a piece in the air, or its shadow
function flap(s, c, n, shade) {
  const FB = s.FB, FL = s.FL, a = c.A[n], C = cs(a), S = sn(a), D = c.D, w = c.w, hi = 32 * n, lo = hi - 32;
  const st = c.ax ? W : 1, sd = c.ax ? 1 : W, top = c.ax ? W : H, sid = c.ax ? H : W, K = s.nc[c.ha] * 3;
  const br = light(C, S, c.sg), r = imin(255, (PAL[K] * br) >> 8), g = imin(255, (PAL[K + 1] * br) >> 8), b = imin(255, (PAL[K + 2] * br) >> 8);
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
      const al = (f >= hi ? 32 : f - lo) - (f <= hi ? 0 : f >= hi + 32 ? 32 : f - hi);
      if (al <= 0) continue;
      if (shade) {
        const m = 256 - ((dk * al) >> 5);
        FB[p] = (FB[p] * m) >> 8;
        FB[p + 1] = (FB[p + 1] * m) >> 8;
        FB[p + 2] = (FB[p + 2] * m) >> 8;
      } else {
        FB[p] += ((r - FB[p]) * al) >> 5;
        FB[p + 1] += ((g - FB[p + 1]) * al) >> 5;
        FB[p + 2] += ((b - FB[p + 2]) * al) >> 5;
      }
    }
  }
}
// a whole sheet, or a group of them, turning over about its middle
function card(s) {
  const i = s.cn, FB = s.FB, ax = s.ca, X = s.nx[i], Y = s.ny[i], w = s.nw[i], h = s.nh[i];
  for (let y = Y; y < Y + h; y++) for (let x = X, p = (y * W + X) * 3; x < X + w; x++, p += 3) {
    FB[p] = 20;
    FB[p + 1] = 14;
    FB[p + 2] = 24;
  }
  const u = tdiv(s.ct * 256, TURN), a = (((u * u) >> 8) * (768 - 2 * u)) >> 5; // eased, 0 to 2048
  const C = cs(a), S = sn(a), aC = iabs(C), sS = C < 0 ? -S : S, br = light(C, S, 1), back = C < 0;
  const hl = (ax ? w : h) << 7, hc = (ax ? h : w) << 7, m0 = ((ax ? X : Y) << 8) + hl, c0 = ((ax ? Y : X) << 8) + hc;
  const top = ax ? W : H, sid = ax ? H : W, st = ax ? W : 1;
  for (let y = 0; y < top; y++) {
    const t = (y << 8) + 128 - m0, den = (aC * FC + ((t * sS) >> 8)) >> 8;
    if (den <= 0) continue;
    if (iabs(t) > den * 5) continue;
    const d = tdiv(t * FC * 32, den) * 2;
    if (d < -hl || d >= hl) continue;
    const z = 16384 - tdiv((d * sS) >> 8, FC), sy = (m0 + d) >> 8;
    let e = c0 + ((((128 - c0) >> 2) * z) >> 12), p = ax ? y : y * W;
    const ez = z >> 6;
    for (let x = 0; x < sid; x++, e += ez, p += st) {
      const v = e >> 8;
      if (e < c0 - hc || e >= c0 + hc) continue;
      const q = ax ? v * W + sy : sy * W + v;
      let r, g, b;
      if (back) {
        const k = s.nc[s.SH[q]] * 3;
        r = PAL[k];
        g = PAL[k + 1];
        b = PAL[k + 2];
      } else {
        r = s.BS[q * 3];
        g = s.BS[q * 3 + 1];
        b = s.BS[q * 3 + 2];
      }
      FB[p * 3] = imin(255, (r * br) >> 8);
      FB[p * 3 + 1] = imin(255, (g * br) >> 8);
      FB[p * 3 + 2] = imin(255, (b * br) >> 8);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, BS = s.BS, HT = s.HT;
  FB.set(BS);
  // each step up in the paper catches the lamp on its upper left and shades what is under its lower right
  for (let p = W + 1; p < N; p++) {
    const a = HT[p - W - 1], b = HT[p];
    if (a === b || (p & 63) === 0) continue;
    const m = a > b ? 158 : 300, q = p * 3;
    FB[q] = imin(255, (FB[q] * m) >> 8);
    FB[q + 1] = imin(255, (FB[q + 1] * m) >> 8);
    FB[q + 2] = imin(255, (FB[q + 2] * m) >> 8);
  }
  for (let i = 0; i < NC; i++) if (s.C[i].on && s.C[i].mode === 1) trace(s, s.C[i]);
  for (let e = 1; e >= 0; e--)
    for (let i = 0; i < NC; i++) {
      const c = s.C[i];
      if (!c.on) continue;
      for (let n = 1; n <= c.K; n++) if (c.A[n] !== 0 && c.A[n] !== 2048) flap(s, c, n, e);
    }
  if (s.cn >= 0) card(s);
  for (let p = 0, q = 0; p < N; p++, q += 3) display.setPixel(p & 63, p >> 6, FB[q], FB[q + 1], FB[q + 2]);
}
