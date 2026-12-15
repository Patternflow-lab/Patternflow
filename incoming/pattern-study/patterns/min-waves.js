// ===== Patternflow pattern =====
// Title:   Min Waves
// Family:  minwaves
// Idea:    A chain of rod-shaped bacterial cells hangs across the dark panel, a green MinD protein piles onto each cell's wall and a red-orange MinE chases it off again, so bright stripes sweep along every cell while the cells lengthen, pinch in two where the stripes spent least time and drift out of view.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 302; after the mass-conserving Min model (Halatek and Frey, 2012), with the MinD/MinE ring model (Huang, Meir and Wingreen, 2003) and the pole-to-pole MinCDE oscillation seen in E. coli (Raskin and de Boer, 1999) as the picture to match
// Round:   304
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.6..4, Stripes=-1..1, MinE=-1..1
//
// Knob 1: Hue. Turns the two labels round the wheel: at 0 MinD is green and the MinE on it pulls the colour through yellow to orange. The cell wall stays teal and the ground navy, and the wall takes the label's colour only where protein sits on it.
// Knob 2: Pace. 0.6 to 4, opening at 2. How fast time runs for the stripes, the growth and the closing septa together. At 0.6 a stripe takes about a minute to cross a 60 LED cell and the chain creeps, at 4 it takes under ten seconds and a cell doubles in under a minute.
// Knob 3: Stripes. -1 to 1, opening at 0. How far the protein spreads before it sticks. Towards -1 it spreads wide, so a cell holds one broad band that runs from pole to pole, and towards 1 it stays near, so a cell holds a train of three or four thin stripes that all travel the same way.
// Knob 4: MinE. -1 to 1, opening near the middle (0.06). How much MinE there is for each MinD. With little of it the green stripes are broad and bright and slow to be chased off, with a lot of it they are fewer and fainter and the colour runs yellow to orange along their edges.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, sqrt, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the model ------------------------------------------------------------
// Along one cell, x in LEDs. Membrane: MinD alone (md) and MinD with MinE on it (mde). Cytosol: MinD with ATP (cDT),
// MinD with ADP (cDD) and MinE (cE). MinD from the cytosol sticks to the wall, and the more MinD is on the wall the
// faster (recruitment, saturating at MMAX). MinE binds the MinD on the wall and the pair falls off together,
// MinD as ADP, which has to swap ADP for ATP (LAM) before it can stick again. Nothing is made or lost.
const KD = 0.0000936, KDD = 6.85, KDE = 5.34, KH = 1, LAM = 1.57, MMAX = 33.5;
const DD0 = 280, DE0 = 28.4, DM0 = 0.0368;   // diffusion in LEDs^2 per model time, at stripe scale 1
const KAPPA = 3.2;       // model time units in one second at pace 1 (a stripe crosses a 60 LED cell in about 20 s)
const SUB = 0.1;         // longest model step
const CAP = 150;         // most grid points in one cell
const GAP = 3;           // dark gap between cells, in LEDs
const RAD = 8.5;         // the cell's radius in LEDs
const GROW = 0.0069;     // lengthening per second at pace 1 (doubles in 100 s)
const TSEP = 14;         // seconds a septum takes to close
const TAVG = 30;         // seconds over which MinD is averaged to find the middle
const PRE = 110;         // seconds run before the first frame

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;   // about N(0, 1)

// scratch for the tridiagonal solves
const TA = new Float64Array(CAP), TB = new Float64Array(CAP), TC = new Float64Array(CAP), TD = new Float64Array(CAP);

export function setup(params) {
  params.st = {
    init: false, rs: (Math.random() * 4294967296) >>> 0, t: 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    mt: 0, cells: [], pc: null, pf: 0.5, lp: [0, 1, 2, 3, 4, 5, 6, 7],
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    ER: new Float32Array(NPX), EG: new Float32Array(NPX), EB: new Float32Array(NPX), TMP: new Float32Array(NPX),
    col: new Float32Array(12), lut: new Float32Array(96), lamp: 1, wob: 0, cx: 32, dy: 0,
  };
}

function mkCell(st, n, L) {
  const c = {
    n, L, dx: L / n, r: RAD * (0.9 + 0.2 * rnd(st)),
    md: new Float64Array(CAP), mde: new Float64Array(CAP), cDT: new Float64Array(CAP), cDD: new Float64Array(CAP), cE: new Float64Array(CAP),
    av: new Float64Array(CAP), nz: new Float64Array(32),
    g: 0.6 + 0.8 * rnd(st), cb: 0.88 + 0.24 * rnd(st), hu: 0.08 * (rnd(st) - 0.5), w: [0.03 + 0.07 * rnd(st), 0.03 + 0.07 * rnd(st), 0.03 + 0.07 * rnd(st)], p: [rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU], rr: RAD, ex: 1, v: [0.03 + 0.07 * rnd(st), 0.03 + 0.07 * rnd(st)], q: [rnd(st) * TAU, rnd(st) * TAU], sw: [0.09 + 0.16 * rnd(st), 0.09 + 0.16 * rnd(st), 0.09 + 0.16 * rnd(st)], sq: [rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU], Ld: 40 + 18 * rnd(st), fs: -1, sp: 0, gap: GAP, age: 0, ph: rnd(st) * TAU,
  };
  return c;
}
// a young cell: all the protein spread out, and a clump of MinD on the wall at one end
function seedCell(st, c, eT) {
  const n = c.n, from = rnd(st) < 0.5 ? 0 : 1;
  for (let i = 0; i < n; i++) {
    const u = from ? 1 - i / n : i / n, bump = u < 0.3 ? 0.3 : 0;
    c.md[i] = bump; c.mde[i] = 0; c.cDT[i] = 0.5 * (bump ? 0.3 : 1); c.cDD[i] = 0.5; c.cE[i] = eT; c.av[i] = 0.5;
  }
}

function tri(c, f, rr, fs, gf) {
  const n = c.n;
  let lo = 0;
  for (let i = 0; i < n; i++) {
    const hi = i < n - 1 ? (i === fs ? rr * gf : rr) : 0;
    TA[i] = -lo; TC[i] = -hi; TB[i] = 1 + lo + hi; TD[i] = f[i];
    lo = hi;
  }
  for (let i = 1; i < n; i++) {
    const w = TA[i] / TB[i - 1];
    TB[i] -= w * TC[i - 1]; TD[i] -= w * TD[i - 1];
  }
  f[n - 1] = TD[n - 1] / TB[n - 1];
  for (let i = n - 2; i >= 0; i--) f[i] = (TD[i] - TC[i] * f[i + 1]) / TB[i];
}

// one model step of one cell
function stepCell(st, c, h, s2, eT) {
  const n = c.n, md = c.md, mde = c.mde, cDT = c.cDT, cDD = c.cDD, cE = c.cE, nz = c.nz;
  // slow wobble in how eagerly MinD sticks, smooth along the cell, a few LEDs wide
  const nn = ceil(c.L / 6) + 2, ou = 1 - h / 9, sg = sqrt(2 * h / 9);
  for (let j = 0; j < nn; j++) nz[j] = nz[j] * ou + sg * gs(st);
  const kd = c.dx;
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) * kd / 6, j = floor(q), fr = q - j;
    const m = 1 + 0.5 * (nz[j] * (1 - fr) + nz[j + 1] * fr);
    const sat = 1 / (1 + (md[i] + mde[i]) / MMAX);
    let ra = (KD + KDD * md[i] * m) * cDT[i] * h * sat; if (ra > cDT[i]) ra = cDT[i];
    let re = KDE * md[i] * cE[i] * h; if (re > md[i]) re = md[i]; if (re > cE[i]) re = cE[i];
    let rh = KH * mde[i] * h; if (rh > mde[i]) rh = mde[i];
    let rx = LAM * cDD[i] * h; if (rx > cDD[i]) rx = cDD[i];
    md[i] += ra - re; mde[i] += re - rh;
    cDT[i] += rx - ra; cDD[i] += rh - rx; cE[i] += rh - re;
  }
  // now and then a chance clump of MinD forms on the wall somewhere and starts a stripe of its own
  if (rnd(st) < h / (KAPPA * 5)) {
    const x = rnd(st) * n, wd = 3 / c.dx;
    for (let i = max(0, floor(x - 2 * wd)); i < min(n, ceil(x + 2 * wd)); i++) {
      const q = (i - x) / wd, m = cDT[i] * 0.6 * exp(-0.5 * q * q);
      cDT[i] -= m; md[i] += m;
    }
  }
  const r = h / (c.dx * c.dx), gate = c.fs >= 0 ? (1 - c.sp) * (1 - c.sp) : 1;
  tri(c, cDT, DD0 * s2 * r, c.fs, gate); tri(c, cDD, DD0 * s2 * r, c.fs, gate); tri(c, cE, DE0 * s2 * r, c.fs, gate);
  tri(c, md, DM0 * s2 * r, c.fs, gate); tri(c, mde, DM0 * s2 * r, c.fs, gate);
  // keep the totals where they belong, and let the time average of MinD on the wall build up
  let sd = 0, se = 0;
  for (let i = 0; i < n; i++) { sd += md[i] + mde[i] + cDT[i] + cDD[i]; se += mde[i] + cE[i]; }
  const fd = 1 + 0.05 * (n / sd - 1), fe = 1 + 0.05 * (eT * n / se - 1), a = h / (TAVG * KAPPA);
  for (let i = 0; i < n; i++) {
    md[i] *= fd; mde[i] *= fd; cDT[i] *= fd; cDD[i] *= fd; cE[i] *= fe;
    c.av[i] += (md[i] + mde[i] - c.av[i]) * a;
  }
}

// resample a cell to grid points about 1 LED apart
function regrid(c) {
  const n2 = min(CAP, max(8, Math.round(c.L)));
  const dx2 = c.L / n2, ks = ["md", "mde", "cDT", "cDD", "cE", "av"];
  for (const k of ks) {
    const a = c[k], b = TA;
    for (let i = 0; i < n2; i++) {
      const q = cl((i + 0.5) * dx2 / c.dx - 0.5, 0, c.n - 1), j = min(c.n - 2, floor(q)), f = q - j;
      b[i] = a[j] * (1 - f) + a[j + 1] * f;
    }
    for (let i = 0; i < n2; i++) a[i] = b[i];
  }
  if (c.fs >= 0) c.fs = cl(Math.round((c.fs + 1) * c.dx / dx2) - 1, 1, n2 - 3);
  c.n = n2; c.dx = dx2;
}

// the septum goes where MinD has spent least time
function startSeptum(st, c) {
  const n = c.n, lo = floor(0.4 * n), hi = ceil(0.6 * n) - 2;
  let best = lo, bs = 1e9;
  for (let i = lo; i <= hi; i++) {
    const v = c.av[i] + c.av[i + 1] + 0.12 * (rnd(st) - 0.5) * (c.av[i] + c.av[i + 1] + 0.3);
    if (v < bs) { bs = v; best = i; }
  }
  c.fs = best; c.sp = 0;
}

function split(st, k) {
  const c = st.cells[k], n1 = c.fs + 1, n2 = c.n - n1, dx = c.dx;
  const a = mkCell(st, n1, n1 * dx), b = mkCell(st, n2, n2 * dx);
  for (const key of ["md", "mde", "cDT", "cDD", "cE", "av"]) {
    for (let i = 0; i < n1; i++) a[key][i] = c[key][i];
    for (let i = 0; i < n2; i++) b[key][i] = c[key][n1 + i];
  }
  a.cb = cl(c.cb + 0.12 * (rnd(st) - 0.5), 0.8, 1.2); b.cb = cl(c.cb + 0.12 * (rnd(st) - 0.5), 0.8, 1.2);
  a.hu = cl(c.hu + 0.04 * (rnd(st) - 0.5), -0.04, 0.04); b.hu = cl(c.hu + 0.04 * (rnd(st) - 0.5), -0.04, 0.04);
  a.gap = 0; b.gap = c.gap; a.r = cl(c.r * (0.94 + 0.12 * rnd(st)), 0.86 * RAD, 1.14 * RAD); b.r = cl(c.r * (0.94 + 0.12 * rnd(st)), 0.86 * RAD, 1.14 * RAD);
  for (const d of [a, b]) {
    d.Ld = max(40 + 18 * rnd(st), 1.4 * d.L);
    for (let j = 0; j < 32; j++) d.nz[j] = gs(st);
  }
  if (st.pc === c) {
    const pd = st.pf * c.L;
    if (pd < n1 * dx) { st.pc = a; st.pf = pd / a.L; } else { st.pc = b; st.pf = (pd - n1 * dx) / b.L; }
  }
  st.cells.splice(k, 1, a, b);
}

// where each cell's top is: the spot of the chain that sits at the middle of the panel stays there, and the cells grow away from it
function tops(st, dy) {
  const cells = st.cells, n = cells.length, out = new Array(n);
  const ip = cells.indexOf(st.pc);
  out[ip] = 64 + dy - st.pf * st.pc.L;
  for (let i = ip - 1; i >= 0; i--) out[i] = out[i + 1] - cells[i].gap - cells[i].L;
  for (let i = ip + 1; i < n; i++) out[i] = out[i - 1] + cells[i - 1].L + cells[i - 1].gap;
  return out;
}

// the whole chain by one step of model time h
function stepChain(st, h) {
  const k = st.ks, s = 0.3 * Math.pow(1.5, -k[2]), s2 = s * s, eT = 0.54 + 0.22 * k[3];
  const dtr = h / KAPPA;     // seconds at pace 1 that this step stands for
  const cells = st.cells, mt = (st.mt += dtr);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    // each cell's length scale and MinE share wander a little, so no two stripe trains keep the same beat
    const sc = 1 + 0.15 * Math.sin(c.v[0] * mt + c.q[0]), ec = 1 + 0.12 * Math.sin(c.v[1] * mt + c.q[1]);
    stepCell(st, c, h, s2 * sc * sc, eT * ec);
    c.L *= exp(GROW * c.g * dtr); c.dx = c.L / c.n; c.age += dtr;
    c.gap += (GAP - c.gap) * (1 - exp(-dtr / 1.2));
    if (c.dx > 1.35) regrid(c);
    if (c.fs < 0 && c.L >= c.Ld) startSeptum(st, c);
    else if (c.fs >= 0) {
      c.sp += dtr / TSEP;
      if (c.sp >= 1) { split(st, i); i++; }
    }
  }
  // a cell that has grown right out of the view is dropped
  const tp = tops(st, 0), last = cells.length - 1;
  if (cells.length > 2) {
    if (cells[0] !== st.pc && tp[0] + cells[0].L < -6) cells.shift();
    else if (cells[last] !== st.pc && tp[last] > H + 6) cells.pop();
  }
}

function seed(st) {
  const lens = [22 + 8 * rnd(st), 26 + 10 * rnd(st), 30 + 10 * rnd(st), 24 + 10 * rnd(st), 28 + 8 * rnd(st)];
  const eT = 0.54 + 0.22 * st.ks[3];
  for (const L of lens) {
    const n = Math.round(L), c = mkCell(st, n, L);
    seedCell(st, c, eT);
    for (let j = 0; j < 32; j++) c.nz[j] = gs(st);
    c.Ld = 40 + 18 * rnd(st);
    st.cells.push(c);
  }
  st.pc = st.cells[2]; st.pf = 0.5;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.6, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    seed(st);
    st.lp = Array.from({ length: 8 }, () => rnd(st) * TAU);
    // run the first two minutes before the first frame, so the stripes are already travelling and the cells already in a chain
    const pace = st.ks[1] / 1.8, total = PRE * KAPPA * max(1, 1 / pace);
    const nst = ceil(total / SUB);
    for (let i = 0; i < nst; i++) stepChain(st, total / nst);
  }
  const a = 1 - exp(-d / 0.25);
  for (let i = 2; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0]; st.ks[1] = st.k[1];
  const pace = st.ks[1] / 1.8, adv = d * KAPPA * pace;
  const nst = ceil(adv / SUB);
  for (let i = 0; i < nst; i++) stepChain(st, adv / nst);
  st.t += d;
}

// ---- drawing --------------------------------------------------------------
// the shape of a cell at one LED: the signed distance to its edge (negative inside), and how round the surface is facing us there
const rowD = new Float32Array(W), rowN = new Float32Array(W), rowU = new Float32Array(W);
function shapeRow(c, yp, top, cx, tilt) {
  // yp is the row's centre, top the cell's top; fills rowD, rowN (the surface normal's z) and rowU (across the cell, -1..1)
  const r = c.rr, st = yp - top, sb = c.L - st;
  let hw = r, slope2 = 0;
  const ys = c.fs >= 0 ? (c.fs + 1) * c.dx : -1;
  if (ys >= 0 && c.sp > 0) {
    const dy = abs(yp - top - ys);
    if (dy < r) {
      const cp = sqrt(dy * (2 * r - dy)), sl = c.sp * (r - dy) / max(cp, 0.5);
      hw = r - c.sp * (r - cp); slope2 = min(sl * sl, 36);
    }
  }
  const nrm = 1 / sqrt(1 + slope2), ax = cx + tilt * (yp - top - c.L / 2);
  for (let x = 0; x < W; x++) {
    const u = x + 0.5 - ax;
    let d, nzv;
    if (st < r || sb < r) {
      const e = st < r ? r - st : r - sb;
      const q = sqrt(u * u + e * e);
      d = q - r; nzv = sqrt(max(0, 1 - (q * q) / (r * r)));
      rowU[x] = cl(u / r, -1, 1);
    } else {
      d = (abs(u) - hw) * nrm; const w = u / max(hw, 0.8);
      nzv = sqrt(max(0, 1 - w * w)); rowU[x] = cl(w, -1, 1);
    }
    rowD[x] = d; rowN[x] = nzv;
  }
}

function drawCell(st, c, top, al) {
  const { R, G, B, ER, EG, EB, col } = st, lut = st.lut;
  const fr = col[0], fg = col[1], fb = col[2], wr = col[3], wg = col[4], wb = col[5];
  const y0 = max(0, floor(top - 2)), y1 = min(H - 1, ceil(top + c.L + 2));
  const n = c.n, dx = c.dx, md = c.md, mde = c.mde, cD = c.cDT, cDD = c.cDD;
  // each cell's brightness, shade and width drift a little on their own slow beats
  const tt = st.t, hb = st.k[0] + c.hu + st.wob + 0.05 * Math.sin(c.w[1] * tt + c.p[1]);
  // an automatic exposure, as a camera has: a cell with little MinD on its wall is shown a little brighter, a crowded one a little dimmer
  let pk = 0;
  for (let i = 0; i < n; i++) { const v = md[i] + mde[i]; if (v > pk) pk = v; }
  c.ex += (cl(2.6 / (pk + 0.3), 0.35, 2.6) - c.ex) * 0.04;
  const br = c.cb * st.lamp * (1 + 0.22 * Math.sin(c.w[0] * tt + c.p[0]));
  c.rr = c.r * (1 + 0.06 * Math.sin(c.w[2] * tt + c.p[2]));
  const sx = st.cx + 3.6 * Math.sin(c.sw[0] * tt + c.sq[0]) + 2.2 * Math.sin(c.sw[1] * tt + c.sq[1]), tilt = 0.04 * Math.sin(c.sw[2] * tt + c.sq[2]);
  // the ramp from MinD alone to MinD under MinE, in this cell's own shade of the label
  for (let i = 0; i < 32; i++) hsv(0.335 - 0.265 * (i / 31) + hb, 0.95 + 0.05 * (i / 31), 0.94 - 0.2 * Math.sin(PI * i / 31), lut, i * 3);
  for (let y = y0; y <= y1; y++) {
    const yp = y + 0.5;
    shapeRow(c, yp, top, sx, tilt);
    // the fields at this row
    const q = cl((yp - top) / dx - 0.5, 0, n - 1), j = min(n - 2, floor(q)), f = q - j;
    const g = (md[j] + mde[j]) * (1 - f) + (md[j + 1] + mde[j + 1]) * f;
    const e = mde[j] * (1 - f) + mde[j + 1] * f;
    const cd = (cD[j] + cDD[j]) * (1 - f) + (cD[j + 1] + cDD[j + 1]) * f;
    // the amount of label varies a little along the cell, smoothly and slowly
    const qz = cl((yp - top) / 6, 0, c.L / 6), jz = floor(qz), mz = 1 + 0.3 * (c.nz[jz] * (1 - qz + jz) + c.nz[jz + 1] * (qz - jz));
    // MinD sets the brightness, and the share of MinE on top of it the colour, green to yellow to red
    const pD = min(1, (1 - exp(-c.ex * g)) * br * cl(mz, 0.45, 1.6)), share = e / (g + 0.06);
    const li = floor(31 * cl((share - 0.24) / 0.6, 0, 1) * sstep(0.3, 0.7, pD)) * 3;
    const cy = 0.08 * cl(cd * 1.6, 0, 1);
    for (let x = 0; x < W; x++) {
      const d = rowD[x];
      const a = cl(0.5 - d, 0, 1) * al;
      if (a <= 0) continue;
      const nzv = rowN[x], u = rowU[x];
      const lit = (0.14 + 0.86 * nzv) * (1 - 0.18 * u);
      const o = y * W + x;
      const k = lit * (pD + cy), body = 0.7 + 0.5 * nzv;
      let r = fr * body + lut[li] * k, gg = fg * body + lut[li + 1] * k, b = fb * body + lut[li + 2] * k;
      // the wall: a soft edge about two LEDs wide, teal, taking the protein's colour where it sits on it
      const w = cl(1 + d / 2.2, 0, 1), ww = w * w * (3 - 2 * w) * 0.9, wp = 0.75 * pD;
      r = r * (1 - ww) + (wr * (1 - wp) + lut[li] * wp) * ww; gg = gg * (1 - ww) + (wg * (1 - wp) + lut[li + 1] * wp) * ww; b = b * (1 - ww) + (wb * (1 - wp) + lut[li + 2] * wp) * ww;
      R[o] += (r - R[o]) * a; G[o] += (gg - G[o]) * a; B[o] += (b - B[o]) * a;
      const ea = k * a;
      ACT[y] = 1;
      ER[o] += lut[li] * ea; EG[o] += lut[li + 1] * ea; EB[o] += lut[li + 2] * ea;
    }
  }
}

// a soft glow: the protein's light blurred over about four LEDs, as out of focus light is
const ACT = new Uint8Array(H), NEAR = new Uint8Array(H);
const GK = Array.from({ length: 19 }, (_, i) => exp(-((i - 9) * (i - 9)) / 32));
const GSUM = GK.reduce((a, b) => a + b, 0);
function glow(st, src, dst, gain) {
  const tmp = st.TMP, x0 = 9, x1 = 55;
  for (let y = 0; y < H; y++) {
    if (!ACT[y]) continue;
    for (let x = x0; x < x1; x++) {
      let v = 0;
      for (let i = 0; i < 19; i++) v += src[y * W + x + i - 9] * GK[i];
      tmp[y * W + x] = v;
    }
  }
  const k = gain / (GSUM * GSUM);
  for (let y = 0; y < H; y++) {
    if (!NEAR[y]) continue;
    for (let x = x0; x < x1; x++) {
      let v = 0;
      for (let i = max(0, 9 - y), e = min(19, H + 9 - y); i < e; i++) { const yy = y + i - 9; if (ACT[yy]) v += tmp[yy * W + x] * GK[i]; }
      dst[y * W + x] += v * k;
    }
  }
}

// the view fades to black towards the top and the bottom, so cells come out of the dark and go back into it
const VIG = Float32Array.from({ length: H }, (_, y) => sstep(0, 18, y + 0.5) * sstep(0, 18, H - y - 0.5));

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, col } = st, lp = st.lp, t = st.t;
  // the lamp drifts a little in brightness and the filter in colour, each on its own slow beat
  st.lamp = 1 + 0.14 * Math.sin(0.0471 * t + lp[0]) + 0.1 * Math.sin(0.0293 * t + lp[1]);
  st.wob = 0.03 * Math.sin(0.0377 * t + lp[2]) + 0.02 * Math.sin(0.0211 * t + lp[3]);
  // the field of view drifts a little over the cells, as a microscope stage does
  st.cx = 32 + 3.5 * Math.sin(0.091 * t + lp[4]) + 2 * Math.sin(0.0563 * t + lp[5]);
  st.dy = 4.5 * Math.sin(0.0703 * t + lp[6]) + 2.5 * Math.sin(0.0447 * t + lp[7]);
  // the colours: cell fill, wall, ground, and the ramp from MinD alone to MinD under MinE
  hsv(0.60, 0.85, 0.2, col, 0);
  hsv(0.5, 0.9, 0.42, col, 3);
  hsv(0.64, 0.9, 0.05, col, 6);
  const gr = col[6], gg = col[7], gb = col[8];
  for (let o = 0; o < NPX; o++) { R[o] = gr; G[o] = gg; B[o] = gb; st.ER[o] = 0; st.EG[o] = 0; st.EB[o] = 0; }
  const cells = st.cells, tp = tops(st, st.dy);
  for (let i = 0; i < cells.length; i++) drawCell(st, cells[i], tp[i], 1);
  for (let y = 0; y < H; y++) { NEAR[y] = 0; for (let i = max(0, y - 9); i <= min(H - 1, y + 9); i++) if (ACT[i]) { NEAR[y] = 1; break; } }
  glow(st, st.ER, R, 0.6); glow(st, st.EG, G, 0.6); glow(st, st.EB, B, 0.6);
  ACT.fill(0);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) { const v = VIG[y]; R[o] *= v; G[o] *= v; B[o] *= v; }
  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) {
      display.setPixel(x, y, cl(R[o], 0, 255) + 0.5 | 0, cl(G[o], 0, 255) + 0.5 | 0, cl(B[o], 0, 255) + 0.5 | 0);
    }
  }
}
