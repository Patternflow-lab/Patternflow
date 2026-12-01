// ===== Patternflow pattern =====
// Title:   Vesicle Closing
// Family:  amphiphile
// Idea:    Two hundred coarse lipids, each a coral head on a two-bead teal tail, jostle in a stirred navy sea and gather into micelles, then into double strands, then curl shut into rings whose lumen fills with lighter navy, while the rings merge, split and tear open again.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 301; a two-dimensional reduction of the solvent-free lipid model of Ira Cooke, Kurt Kremer and Markus Deserno, 2005.
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Heat=0..4, Dose=-1..1, Stiffness=-1..1
//
// Knob 1: Hue.
// Knob 2: Heat.
// Knob 3: Dose.
// Knob 4: Stiffness.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const ouStep = (v, d, tau, sd) => {
  const a = exp(-d / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};

// ---- the model --------------------------------------------------------------
const NM = 300;              // molecules at most
const NB = NM * 3;           // beads: head, then the two tail beads
let SIG = 2.3;               // tail bead diameter, LED
let B0 = 2.2;                // bond length
let SHH = 2.3;               // head-head range
let SHT = 2.3;               // head-tail range
let WELL = 3.4;              // width of the tail attraction beyond SIG
let CUT = SIG + WELL, EPS = 0.7;
let KREP = 10, KB = 12, MU = 1.6;
let DT = 0.02;
let RE = 12, KE = 0.5;       // the sticky ends: range and strength
const NSUB = 12;
const HW = W / 2, HH = H / 2;
let NX, NY, NC, CW, CH;
function derive() {
  CUT = SIG + WELL;
  NX = floor(W / CUT); NY = floor(H / CUT); NC = NX * NY; CW = W / NX; CH = H / NY;
}
derive();
function retune(o) {
  if (o.SIG !== undefined) SIG = o.SIG;
  if (o.B0 !== undefined) B0 = o.B0;
  if (o.SHH !== undefined) SHH = o.SHH;
  if (o.SHT !== undefined) SHT = o.SHT;
  if (o.WELL !== undefined) WELL = o.WELL;
  if (o.EPS !== undefined) EPS = o.EPS;
  if (o.KREP !== undefined) KREP = o.KREP;
  if (o.KB !== undefined) KB = o.KB;
  if (o.MU !== undefined) MU = o.MU;
  if (o.DT !== undefined) DT = o.DT;
  if (o.RE !== undefined) RE = o.RE;
  if (o.KE !== undefined) KE = o.KE;
  derive();
}

const GX = 32, GY = 64, GN = GX * GY;   // the lumen grid, one cell per 2 LED
const PRE = 8;                          // seconds run before the first frame
const FR = 1 / 30;

// ---- state ------------------------------------------------------------------
export function setup(params) {
  const xi0 = new Int32Array(W), xi1 = new Int32Array(W), xf = new Float32Array(W);
  const yi0 = new Int32Array(H), yi1 = new Int32Array(H), yf = new Float32Array(H);
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / 2 - 0.5, i0 = floor(u);
    xi0[x] = (i0 + GX) % GX; xi1[x] = (i0 + 1 + GX) % GX; xf[x] = u - i0;
  }
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 2 - 0.5, i0 = floor(u);
    yi0[y] = (i0 + GY) % GY; yi1[y] = (i0 + 1 + GY) % GY; yf[y] = u - i0;
  }
  params.st = {
    t: 0, init: false, acc: 0, k: [0, 2, 0, 0.06],
    nm: 0,
    X: new Float64Array(NB), Y: new Float64Array(NB), FX: new Float64Array(NB), FY: new Float64Array(NB),
    COH: new Float32Array(NB), AL: new Float32Array(NM).fill(1), DY: new Uint8Array(NM), EX: new Float32Array(NM),
    head: new Int32Array(1024), next: new Int32Array(NB), xl: new Int32Array(NM), el: new Float32Array(NM),
    kT: 0.3, kb: 4, ktw: 0, nTarget: 200, feed: 0, turn: 0,
    fph: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU], fs: 1, fso: 0,
    spots: [
      { on: false, x: 0, y: 0, t: 0, dur: 1, amp: 0, env: 0, sg: 5 },
      { on: false, x: 0, y: 0, t: 0, dur: 1, amp: 0, env: 0, sg: 5 },
    ],
    rho: new Float32Array(GN), lab: new Int32Array(GN), stk: new Int32Array(GN), sux: new Int32Array(GN), suy: new Int32Array(GN),
    tgt: new Uint8Array(GN), La: new Float32Array(GN), lumens: 0,
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    xi0, xi1, xf, yi0, yi1, yf,
    hue: -9, col: new Float32Array(24),
  };
}

function place(st, m, hx, hy, ang) {
  const c = cos(ang), s = sin(ang), a = 3 * m;
  st.X[a] = hx; st.Y[a] = hy;
  st.X[a + 1] = hx + c * B0; st.Y[a + 1] = hy + s * B0;
  st.X[a + 2] = hx + c * 2 * B0; st.Y[a + 2] = hy + s * 2 * B0;
  st.AL[m] = 1; st.DY[m] = 0; st.EX[m] = 0;
}

// A vesicle, or the part of one that spans `part` of the turn: two rings of lipids, tails to tails, the inner ring's heads facing the lumen.
function ringAt(st, m0, cx, cy, rt, part = 1) {
  let m = m0;
  const ni = floor((part * TAU * (rt - 0.5 - 2 * B0)) / 2.85), no = floor((part * TAU * (rt + 0.5)) / 2.4);
  const ph = Math.random() * TAU;
  for (let i = 0; i < ni; i++) {
    const a = ph + (part * TAU * i) / ni;
    place(st, m++, cx + cos(a) * (rt - 0.5 - 2 * B0), cy + sin(a) * (rt - 0.5 - 2 * B0), a);
  }
  for (let i = 0; i < no; i++) {
    const a = ph + (part * TAU * (i + 0.5)) / no;
    place(st, m++, cx + cos(a) * (rt + 0.5 + 2 * B0), cy + sin(a) * (rt + 0.5 + 2 * B0), a + PI);
  }
  return m - m0;
}

// A straight double strand of n lipids a side, along heading a from (cx, cy).
function strandAt(st, m0, cx, cy, a, n) {
  let m = m0;
  const c = cos(a), s = sin(a), sp = 2.45, off = 0.5 + 2 * B0;
  for (let i = 0; i < n; i++) {
    const u = (i - n / 2) * sp;
    place(st, m++, cx + c * u + s * (-off), cy + s * u + c * off, a - PI / 2);
    place(st, m++, cx + c * (u + sp / 2) + s * off, cy + s * (u + sp / 2) - c * off, a + PI / 2);
  }
  return m - m0;
}

// A micelle: n lipids with their heads out round a ring and their tails to its middle.
function micelleAt(st, m0, cx, cy, n) {
  const r = (n * 2.6) / TAU + 2.4, ph = Math.random() * TAU;
  for (let i = 0; i < n; i++) {
    const a = ph + (TAU * i) / n;
    place(st, m0 + i, cx + cos(a) * r, cy + sin(a) * r, a + PI);
  }
  return n;
}

// ---- physics ----------------------------------------------------------------
const wrapD = (d, L) => (d > L / 2 ? d - L : d < -L / 2 ? d + L : d);

function forces(st) {
  const { X, Y, FX, FY, COH, head, next } = st, nb = st.nm * 3;
  // the sticky ends: tail tips that are short of neighbours pull on each other over a long range
  const xl = st.xl, el = st.el;
  let ne = 0;
  for (let m = 0; m < st.nm; m++) {
    const e = (7.2 - COH[3 * m + 2]) / 4.5;
    if (e > 0.25) { xl[ne] = 3 * m + 2; el[ne++] = e > 1 ? 1 : e; }
  }
  FX.fill(0, 0, nb); FY.fill(0, 0, nb);
  if (ne > 1) {
    const RE2 = RE * RE;
    for (let a = 0; a < ne; a++) {
      const ia = xl[a], ma = (ia / 3) | 0;
      for (let b = a + 1; b < ne; b++) {
        const ib = xl[b];
        if (((ib / 3) | 0) === ma) continue;
        const dx = wrapD(X[ia] - X[ib], W), dy = wrapD(Y[ia] - Y[ib], H), r2 = dx * dx + dy * dy;
        if (r2 >= RE2) continue;
        const r = sqrt(r2) + 1e-6, f = (KE * el[a] * el[b] * (1 - r / RE)) / r;
        FX[ia] -= f * dx; FY[ia] -= f * dy; FX[ib] += f * dx; FY[ib] += f * dy;
      }
    }
  }
  COH.fill(0, 0, nb);
  head.fill(-1, 0, NC);
  for (let i = 0; i < nb; i++) {
    let cx = (X[i] / CW) | 0, cy = (Y[i] / CH) | 0;
    if (cx >= NX) cx = NX - 1;
    if (cy >= NY) cy = NY - 1;
    const c = cy * NX + cx;
    next[i] = head[c];
    head[c] = i;
  }
  const kb = st.kb;
  const CUT2 = CUT * CUT, SHH2 = SHH * SHH, SHT2 = SHT * SHT;
  const wk = PI / WELL, ew = EPS * wk * 0.5;
  for (let cy = 0; cy < NY; cy++) {
    for (let cx = 0; cx < NX; cx++) {
      const c0 = cy * NX + cx;
      for (let i = head[c0]; i >= 0; i = next[i]) {
        const mi = (i / 3) | 0, ti = i - mi * 3, xi = X[i], yi = Y[i];
        let fxi = 0, fyi = 0;
        for (let s = 0; s < 5; s++) {
          let j;
          if (s === 0) j = next[i];
          else {
            let nx, ny;
            if (s === 1) { nx = cx + 1; ny = cy; }
            else if (s === 2) { nx = cx - 1; ny = cy + 1; }
            else if (s === 3) { nx = cx; ny = cy + 1; }
            else { nx = cx + 1; ny = cy + 1; }
            if (nx < 0) nx += NX; else if (nx >= NX) nx -= NX;
            if (ny >= NY) ny -= NY;
            j = head[ny * NX + nx];
          }
          for (; j >= 0; j = next[j]) {
            let dx = xi - X[j], dy = yi - Y[j];
            if (dx > HW) dx -= W; else if (dx < -HW) dx += W;
            if (dy > HH) dy -= H; else if (dy < -HH) dy += H;
            const r2 = dx * dx + dy * dy;
            if (r2 >= CUT2) continue;
            const mj = (j / 3) | 0;
            if (mj === mi) continue;
            const tj = j - mj * 3;
            let f = 0;
            if (ti === 0 || tj === 0) {
              if (ti === 0 && tj === 0) {
                if (r2 < SHH2) { const r = sqrt(r2); f = (KREP * (SHH - r)) / (r + 1e-6); }
              } else if (r2 < SHT2) { const r = sqrt(r2); f = (KREP * (SHT - r)) / (r + 1e-6); }
            } else {
              const r = sqrt(r2);
              if (r < SIG) { f = (KREP * (SIG - r)) / (r + 1e-6); COH[i] += 1; COH[j] += 1; }
              else {
                const u = wk * (r - SIG), co = cos(u * 0.5);
                f = (-ew * sin(u)) / (r + 1e-6);
                COH[i] += co * co; COH[j] += co * co;
              }
            }
            if (f !== 0) {
              const gx = f * dx, gy = f * dy;
              fxi += gx; fyi += gy;
              FX[j] -= gx; FY[j] -= gy;
            }
          }
        }
        FX[i] += fxi; FY[i] += fyi;
      }
    }
  }
  // bonds and the bend
  for (let m = 0; m < st.nm; m++) {
    const a = 3 * m, b = a + 1, c = a + 2;
    let dx = wrapD(X[b] - X[a], W), dy = wrapD(Y[b] - Y[a], H);
    let r = sqrt(dx * dx + dy * dy) + 1e-9, f = (KB * (r - B0)) / r;
    FX[a] += f * dx; FY[a] += f * dy; FX[b] -= f * dx; FY[b] -= f * dy;
    dx = wrapD(X[c] - X[b], W); dy = wrapD(Y[c] - Y[b], H);
    r = sqrt(dx * dx + dy * dy) + 1e-9; f = (KB * (r - B0)) / r;
    FX[b] += f * dx; FY[b] += f * dy; FX[c] -= f * dx; FY[c] -= f * dy;
    dx = wrapD(X[c] - X[a], W); dy = wrapD(Y[c] - Y[a], H);
    r = sqrt(dx * dx + dy * dy) + 1e-9; f = (kb * (r - 2 * B0)) / r;
    FX[a] += f * dx; FY[a] += f * dy; FX[c] -= f * dx; FY[c] -= f * dy;
  }
}

function integrate(st) {
  const { X, Y, FX, FY } = st, nb = st.nm * 3, amp = sqrt(2 * MU * st.kT * DT), mf = MU * DT;
  const sp = st.spots;
  const hot = sp[0].on || sp[1].on;
  for (let i = 0; i < nb; i++) {
    let a = amp;
    if (hot) {
      let boost = 1;
      for (let s = 0; s < 2; s++) {
        const o = sp[s];
        if (!o.on) continue;
        const dx = wrapD(X[i] - o.x, W), dy = wrapD(Y[i] - o.y, H);
        boost += o.amp * o.env * exp(-(dx * dx + dy * dy) / (2 * o.sg * o.sg));
      }
      a = amp * sqrt(boost);
    }
    let x = X[i] + FX[i] * mf + a * gauss(), y = Y[i] + FY[i] * mf + a * gauss();
    if (x < 0) x += W; else if (x >= W) x -= W;
    if (y < 0) y += H; else if (y >= H) y -= H;
    X[i] = x; Y[i] = y;
  }
}

// ---- the stirring flow ------------------------------------------------------
// A stream function on the torus, four waves whose phases drift at their own rates, so nothing repeats: the sea
// turns, shears and sometimes pulls a vesicle thin. Speeds are LED a second.
const FM = [[1, 1, 1.5, 53], [0, 1, 1.1, 83], [1, -1, 1.3, 71], [1, 2, 0.9, 109]];
const FV = [0, 0];
function flowAt(st, x, y) {
  let u = 0, v = 0;
  for (let k = 0; k < 4; k++) {
    const m = FM[k], th = TAU * (m[0] * x / W + m[1] * y / H) + st.fph[k];
    const km = TAU * sqrt((m[0] / W) * (m[0] / W) + (m[1] / H) * (m[1] / H)), c = (cos(th) * m[2]) / km;
    u += c * ((TAU * m[1]) / H);
    v -= c * ((TAU * m[0]) / W);
  }
  FV[0] = u * st.fs; FV[1] = v * st.fs;
}

// ---- events ---------------------------------------------------------------
function freeSpot(st) {
  let bx = Math.random() * W, by = Math.random() * H, bd = -1;
  const { X, Y } = st, nb = st.nm * 3;
  for (let t = 0; t < 12; t++) {
    const x = Math.random() * W, y = Math.random() * H;
    let dm = 1e9;
    for (let i = 0; i < nb; i += 3) {
      const dx = wrapD(X[i] - x, W), dy = wrapD(Y[i] - y, H), d = dx * dx + dy * dy;
      if (d < dm) dm = d;
    }
    if (dm > bd) { bd = dm; bx = x; by = y; }
  }
  return [bx, by];
}

function addMolecule(st) {
  if (st.nm >= NM) return;
  const [x, y] = freeSpot(st), m = st.nm++;
  place(st, m, x, y, Math.random() * TAU);
  st.AL[m] = 0;
}

function dropMolecule(st) {
  // the loosest of a handful is let go; now and then any one
  let pick = -1, bc = 1e9;
  const tries = Math.random() < 0.25 ? 1 : 14;
  for (let t = 0; t < tries; t++) {
    const m = floor(Math.random() * st.nm);
    if (st.DY[m]) continue;
    const c = st.COH[3 * m + 1] + st.COH[3 * m + 2];
    if (c < bc) { bc = c; pick = m; }
  }
  if (pick >= 0) st.DY[pick] = 1;
}

function removeMolecule(st, m) {
  const l = --st.nm;
  if (m !== l) {
    for (let k = 0; k < 3; k++) {
      st.X[3 * m + k] = st.X[3 * l + k]; st.Y[3 * m + k] = st.Y[3 * l + k];
      st.COH[3 * m + k] = st.COH[3 * l + k];
    }
    st.AL[m] = st.AL[l]; st.DY[m] = st.DY[l]; st.EX[m] = st.EX[l];
  }
}

function fireSpot(st, o) {
  let pick = floor(Math.random() * st.nm), bc = -1;
  for (let t = 0; t < 16; t++) {
    const m = floor(Math.random() * st.nm), c = st.COH[3 * m + 2];
    if (c > bc) { bc = c; pick = m; }
  }
  o.on = true;
  o.x = st.X[3 * pick + 1]; o.y = st.Y[3 * pick + 1];
  o.t = 0; o.dur = 1.4 + 1.6 * Math.random(); o.amp = 3 + 4 * Math.random(); o.sg = 4 + 3 * Math.random(); o.env = 0;
}

function events(st, d) {
  const k = st.k, heat = k[1] / 4;
  // the flow and the temperature
  for (let i = 0; i < 4; i++) st.fph[i] += (TAU * d) / FM[i][3];
  st.fso = ouStep(st.fso, d, 25, 0.5);
  st.fs = (0.6 + 0.8 * heat) * (0.75 + 0.5 * tanh(st.fso));
  st.ktw = ouStep(st.ktw, d, 40, 0.5);
  st.kT = (0.16 + 0.3 * heat + 0.12 * heat * heat) * (1 + 0.16 * tanh(st.ktw));
  // the hot spots tear the sea
  const rate = 0.05 + 0.08 * heat;
  for (const o of st.spots) {
    if (o.on) {
      o.t += d;
      flowAt(st, o.x, o.y);
      o.x = (o.x + FV[0] * d + W) % W; o.y = (o.y + FV[1] * d + H) % H;
      if (o.t > o.dur) { o.on = false; o.env = 0; }
      else o.env = sin((PI * o.t) / o.dur);
    } else if (Math.random() < rate * d) fireSpot(st, o);
  }
  // the dose: lipids come in and go out
  const nT = floor(110 + 190 * (0.5 + 0.5 * k[2]) + 0.5);
  st.nTarget = nT;
  let alive = 0;
  for (let m = 0; m < st.nm; m++) if (!st.DY[m]) alive++;
  st.feed += d * 5;
  while (st.feed >= 1) {
    st.feed -= 1;
    if (alive < nT) { addMolecule(st); alive++; }
    else if (alive > nT) { dropMolecule(st); alive--; }
  }
  st.turn += d * 0.35;
  if (st.turn >= 1) {
    st.turn -= 1;
    if (alive >= nT - 1 && alive <= nT + 1) { dropMolecule(st); addMolecule(st); }
  }
  for (let m = st.nm - 1; m >= 0; m--) {
    if (st.DY[m]) { st.AL[m] -= d / 0.8; if (st.AL[m] <= 0) removeMolecule(st, m); }
    else if (st.AL[m] < 1) st.AL[m] = min(1, st.AL[m] + d / 0.8);
  }
}

// ---- stepping ---------------------------------------------------------------
function frameStep(st, d, full) {
  const k = st.k;
  events(st, d);
  const s = 0.5 + 0.5 * cl(k[3], -1, 1);
  st.kb = 0.8 + 11 * s * s;
  const X = st.X, Y = st.Y;
  for (let q = 0; q < NSUB; q++) { forces(st); integrate(st); }
  // advected by the flow
  const nb = st.nm * 3;
  for (let i = 0; i < nb; i++) {
    flowAt(st, X[i], Y[i]);
    let x = X[i] + FV[0] * d, y = Y[i] + FV[1] * d;
    if (x < 0) x += W; else if (x >= W) x -= W;
    if (y < 0) y += H; else if (y >= H) y -= H;
    X[i] = x; Y[i] = y;
  }
  st.t += d;
  // the tips that are short of neighbours glow
  const EX = st.EX, COH = st.COH;
  for (let m = 0; m < st.nm; m++) {
    const c = COH[3 * m + 2], tgt = cl((7.2 - c) / 4.5, 0, 1) * sstep(0.8, 2.5, c);
    EX[m] += (tgt - EX[m]) * 0.25;
  }
  if (full) lumens(st, d);
}

// The lumen: wherever the lipids wall off a pocket of sea, it is lit.
function lumens(st, d) {
  const { rho, lab, stk, sux, suy, tgt, La, X, Y } = st, nb = st.nm * 3;
  rho.fill(0);
  for (let i = 0; i < nb; i++) {
    const bx = X[i] / 2, by = Y[i] / 2;
    const i0 = floor(bx - 1.6), i1 = floor(bx + 1.6), j0 = floor(by - 1.6), j1 = floor(by + 1.6);
    for (let j = j0; j <= j1; j++) {
      const jj = (j + GY) % GY, dy = j + 0.5 - by;
      for (let ii = i0; ii <= i1; ii++) {
        const dx = ii + 0.5 - bx, q = ((dx * dx + dy * dy) * 4) / 6.25;
        if (q < 1) rho[jj * GX + ((ii + GX) % GX)] += 1 - q;
      }
    }
  }
  for (let c = 0; c < GN; c++) lab[c] = rho[c] > 0.55 ? -2 : -1;
  tgt.fill(0);
  let ncomp = 0, big = -1, bigA = 0;
  const area = [], bw = [], bh = [];
  for (let c0 = 0; c0 < GN; c0++) {
    if (lab[c0] !== -1) continue;
    let sp = 0, a = 0, minx = 0, maxx = 0, miny = 0, maxy = 0;
    stk[sp] = c0; sux[sp] = 0; suy[sp] = 0; sp++;
    lab[c0] = ncomp;
    while (sp > 0) {
      sp--;
      const c = stk[sp], ux = sux[sp], uy = suy[sp], cx = c % GX, cy = (c / GX) | 0;
      a++;
      if (ux < minx) minx = ux;
      if (ux > maxx) maxx = ux;
      if (uy < miny) miny = uy;
      if (uy > maxy) maxy = uy;
      for (let n = 0; n < 4; n++) {
        const nx = (cx + (n === 0 ? 1 : n === 1 ? GX - 1 : 0)) % GX, ny = (cy + (n === 2 ? 1 : n === 3 ? GY - 1 : 0)) % GY, nc = ny * GX + nx;
        if (lab[nc] !== -1) continue;
        lab[nc] = ncomp;
        stk[sp] = nc; sux[sp] = ux + (n === 0 ? 1 : n === 1 ? -1 : 0); suy[sp] = uy + (n === 2 ? 1 : n === 3 ? -1 : 0); sp++;
      }
    }
    area.push(a); bw.push(maxx - minx + 1); bh.push(maxy - miny + 1);
    if (a > bigA) { bigA = a; big = ncomp; }
    ncomp++;
    if (ncomp > 200) break;
  }
  let n = 0;
  const ok = new Uint8Array(ncomp);
  for (let q = 0; q < ncomp; q++) {
    if (q === big) continue;
    if (area[q] >= 6 && area[q] <= 330 && bw[q] <= 26 && bh[q] <= 26 && area[q] >= 0.42 * bw[q] * bh[q]) { ok[q] = 1; n++; }
  }
  st.lumens = n;
  const up = 1 - exp(-d / 0.3), dn = 1 - exp(-d / 0.18);
  for (let c = 0; c < GN; c++) {
    const l = lab[c], t = l >= 0 && ok[l] ? 1 : 0;
    La[c] += (t - La[c]) * (t > La[c] ? up : dn);
  }
}

// A start worth looking at: one vesicle or two, a few strands, micelles, loose lipids, set down apart.
function seed(st, n) {
  st.nm = 0;
  const items = [];
  let left = n;
  const nr = n > 235 ? 2 : 1, rr = [];
  for (let i = 0; i < nr; i++) rr.push(16.5 + 2 * Math.random());
  for (const r of rr) items.push({ k: "ring", r, rad: r + 7.5, n: 0 });
  for (const it of items) { it.n = floor((TAU * (it.r - 4.7)) / 2.85) + floor((TAU * (it.r + 0.5)) / 2.4); left -= it.n; }
  while (left > 40) { const L = floor(7 + Math.random() * 8); items.push({ k: "strand", L, rad: L * 1.25 + 7, n: 2 * L }); left -= 2 * L; if (items.length > 6) break; }
  while (left > 6) { const nn = min(left, floor(6 + Math.random() * 3)); items.push({ k: "mic", nn, rad: 9, n: nn }); left -= nn; if (items.length > 12) break; }
  const pos = [];
  for (const it of items) {
    let best = [Math.random() * W, Math.random() * H], bd = -1e9;
    for (let t = 0; t < 60; t++) {
      const x = Math.random() * W, y = Math.random() * H;
      let dm = 1e9;
      for (const p of pos) { const dd = sqrt(wrapD(p.x - x, W) ** 2 + wrapD(p.y - y, H) ** 2) - p.rad - it.rad; if (dd < dm) dm = dd; }
      if (dm > bd) { bd = dm; best = [x, y]; }
      if (dm > 1) break;
    }
    pos.push({ x: best[0], y: best[1], rad: it.rad });
    if (it.k === "ring") st.nm += ringAt(st, st.nm, best[0], best[1], it.r);
    else if (it.k === "strand") st.nm += strandAt(st, st.nm, best[0], best[1], Math.random() * TAU, it.L);
    else st.nm += micelleAt(st, st.nm, best[0], best[1], it.nn);
  }
  while (st.nm < n && st.nm < NM) {
    const [x, y] = freeSpot(st);
    place(st, st.nm++, x, y, Math.random() * TAU);
  }
  for (let i = 0; i < st.nm * 3; i++) { st.X[i] = ((st.X[i] % W) + W) % W; st.Y[i] = ((st.Y[i] % H) + H) % H; }
}

// ---- update and draw --------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  if (!st.init) {
    st.init = true;
    seed(st, floor(110 + 190 * (0.5 + 0.5 * st.k[2]) + 0.5));
    for (let q = 0; q < PRE / FR; q++) frameStep(st, FR, false);
    lumens(st, 10);
  }
  const d = cl(dt || 0, 0, 0.1);
  st.acc += d;
  let steps = 0;
  while (st.acc >= FR && steps < 3) {
    frameStep(st, FR, st.acc < 2 * FR || steps === 2);
    st.acc -= FR;
    steps++;
  }
}

export function stats(st) {
  return { nm: st.nm, lumens: st.lumens, kT: +st.kT.toFixed(3), kb: +st.kb.toFixed(2) };
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, La, xi0, xi1, xf, yi0, yi1, yf } = st;
  for (let y = 0, o = 0; y < H; y++) {
    const r0 = yi0[y] * GX, r1 = yi1[y] * GX, fy = yf[y], gy = 1 - fy;
    for (let x = 0; x < W; x++, o++) {
      const i0 = xi0[x], i1 = xi1[x], fx = xf[x], gx = 1 - fx;
      const l = (La[r0 + i0] * gx + La[r0 + i1] * fx) * gy + (La[r1 + i0] * gx + La[r1 + i1] * fx) * fy;
      R[o] = 10 + 14 * l; G[o] = 20 + 30 * l; B[o] = 58 + 62 * l;
    }
  }
  const X = st.X, Y = st.Y;
  const over = (o, r, g, b, a) => { R[o] += (r - R[o]) * a; G[o] += (g - G[o]) * a; B[o] += (b - B[o]) * a; };
  const seg = (x1, y1, x2, y2, rad, r, g, b, al) => {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy + 1e-9, ext = rad + 1.2;
    const x0 = floor(min(x1, x2) - ext), xe = ceil(max(x1, x2) + ext), y0 = floor(min(y1, y2) - ext), ye = ceil(max(y1, y2) + ext);
    for (let y = y0; y <= ye; y++) {
      const yy = y < 0 ? y + H : y >= H ? y - H : y, py = y + 0.5;
      for (let x = x0; x <= xe; x++) {
        const px = x + 0.5, t = cl(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1), ex = px - x1 - t * dx, ey = py - y1 - t * dy;
        const a = al * cl((rad + 0.9 - sqrt(ex * ex + ey * ey)) / 1.3, 0, 1);
        if (a > 0.003) over(yy * W + (x < 0 ? x + W : x >= W ? x - W : x), r, g, b, a);
      }
    }
  };
  const col = [255, 112, 88, 30, 214, 204, 255, 190, 120];
  for (let m = 0; m < st.nm; m++) {
    const a = 3 * m, al = st.AL[m];
    const hx = X[a], hy = Y[a];
    const t1x = hx + wrapD(X[a + 1] - hx, W), t1y = hy + wrapD(Y[a + 1] - hy, H);
    const t2x = t1x + wrapD(X[a + 2] - t1x, W), t2y = t1y + wrapD(Y[a + 2] - t1y, H);
    seg(hx, hy, t1x, t1y, 1.0, col[3], col[4], col[5], 0.85 * al);
    seg(t1x, t1y, t2x, t2y, 1.0, col[3], col[4], col[5], 0.85 * al);
    if (st.EX[m] > 0.1) seg(t2x, t2y, t2x, t2y, 1.5, col[6], col[7], col[8], 0.75 * st.EX[m] * al);
  }
  for (let m = 0; m < st.nm; m++) seg(X[3 * m], Y[3 * m], X[3 * m], Y[3 * m], 1.35, col[0], col[1], col[2], st.AL[m]);
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
