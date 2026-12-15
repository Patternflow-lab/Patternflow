// ===== Patternflow pattern =====
// Title:   Metadynamics
// Family:  metadynamics
// Idea:    Up to six glowing walkers hop between the seven basins of a drifting free-energy landscape that wraps round the panel, each dropping small Gaussian hills of bias where it stands, so amber light piles up in every basin it visits until the basin is full and the walker spills over a saddle in a ring of white, while the bias slowly forgets and the basins drain and fill again for ever.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: metadynamics (Alessandro Laio and Michele Parrinello, 2002, year from memory), the well-tempered form where the hills shrink as the bias grows (Alessandro Barducci, Giovanni Bussi and Michele Parrinello, 2008, from memory), several walkers sharing one bias (Paolo Raiteri and colleagues, 2006, from memory), overdamped Langevin walkers, original code, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Fill=0..4, Heat=-1..1, Swarm=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. The ground slides between azure at 0 and 0.5, violet at 0.25 and teal at 0.75, so it never goes warm and dim into brown, while the bias light turns the whole wheel once. At 0 a thin layer of bias is violet-rose and a deep one amber and pale gold; at 0.25 it runs from orange to green, at 0.5 from green to cyan and at 0.75 from blue to magenta. The level lines follow the ground, the walkers' glow follows the light.
// Knob 2: Fill. 0 to 4, opening at 2. How fast the hills go down. Each walker drops 10 x 4^((K - 2) / 3) hills a second: 4 at 0, 10 at 2, 25 at 4. Averaged over 300 s with four walkers, the bias is 0.20 energy units over the panel at 0 and only 1 percent of the panel is over 1; 0.43 and 11 percent at 2; 0.86 and 37 percent at 4, where a third of the panel is lake and the walkers cross from one pool of light to the next.
// Knob 3: Heat. -1 to 1, opening at 0. The temperature of the walkers, kT = 0.26 x 3^K energy units, 0.087 at -1, 0.26 at 0 and 0.78 at 1, against basins 2.2 to 3.8 deep. A cold walker sits in its basin until the bias has filled it (2.3 basin changes a minute each at -1), a warm one lets the hills decide (4.4 at 0), and a hot one jitters over the saddles with no help from the bias (15 a minute at 1), so the lakes it makes are smaller and the picture is flecked with rings.
// Knob 4: Swarm. -1 to 1, opening at 0.06. How many walkers: 1 up to -0.8, 2 up to -0.4, 3 up to 0, 4 up to 0.4, 5 up to 0.8, then 6. They all drop into the same bias, so with one walker 0 percent of the panel is over 1 unit of bias and a single lake glows at a time (mean 0.10), with four it is 11 percent (0.43) and with six 20 percent (0.60). A walker that leaves fades out over about a second and one that joins fades in.
//
// What the picture is. The panel is a free-energy landscape in two collective variables, wrapped round on itself like a torus, 64 columns by 128 rows. Seven wells, 2.2 to 3.8 deep and 7.5 to 12 LED wide, each a tilted Gaussian, make the basins, and the saddles between them are where the Gaussians meet. The wells drift (by up to 6 columns and 7 rows), breathe (depth 20 percent, width 12 percent) and turn (half a radian) on 56 clocks of 55 to 255 s that share no factor. Basins that have not been visited are dark pits ringed with thin blue level lines; a basin that has been is full of light.
// What is exact and what is drawn. The model is exact: up to six overdamped Langevin walkers (mobility 30 LED squared a second per unit of energy, steps of 1/60 s) move on U + V, where V is the bias on a 64 by 128 grid. Every 0.1 s at Fill 2 each walker adds a Gaussian hill 3.2 LED wide and 0.016 high times its own factor (0.8 to 1.25) times exp(-V / 2), the well-tempered rule, so hills shrink as the bias grows; the bias forgets with a time constant of 140 s, which is why basins keep draining and filling and the walkers never settle. The panel is run for 150 s before the first frame. The drawing is cosmetic: level lines of U + V every 0.87 energy units, drawn two LED thick with a faint halo and dropped where they crowd closer than 2.4 LED, a ring of the bias at every 0.38 units, the colour that goes from violet through rose to amber and pale gold with the bias, a white core and a glow of the last second's hills on each walker, and a ring that runs out from a walker for 1.1 s when the basin it is in changes. Over all of it drift four plane waves of tint and light (periods 83, 61, 107 and 47 s) and two broad lamps on paths that do not close, which belong to no part of the model. Nothing is a label.

const W = 64;
const H = 128;
const N = W * H;
const { floor, abs, exp, sin, cos, sqrt, log, pow, PI, min, max, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const fr = (v) => v - floor(v);

// ---- the model -------------------------------------------------------------
const NW = 7;              // basins
const NK = 6;              // walkers
const MU = 30;             // mobility, px^2 per second per unit of energy
const KT0 = 0.26;          // thermal energy at Heat = 0
const HS = 3.2;            // hill width, px
const HR = 10;             // hill radius cut, px
const W0 = 0.016;          // hill height at the start, energy units
const DTB = 2.0;           // bias temperature of the well-tempered rule
const TAUF = 140;          // the bias forgets with this time constant, s
const STRIDE = 0.1;        // seconds between hills at Fill = 2
const PRE = 150;           // model seconds run before the first frame

// centre x, y, depth, width along the first axis, along the second, angle
const LAT = [];
for (let i = 0; i < NW; i++) LAT.push([(10 + fr(i * 0.6180339 + 0.1) * W), (8 + (i / NW) * H)]);
const DEP = [3.4, 2.4, 3.8, 2.6, 3.0, 2.2, 3.2];
const SXY = [[9, 11], [8, 9], [10, 11], [8.5, 10], [9.5, 12], [7.5, 9], [9, 10.5]];
const ANG = [0.4, -0.6, 0, 0.8, 0.2, 0.5, -0.3];
const PER = [];
for (let i = 0; i < NW; i++) {
  const r = [];
  for (let k = 0; k < 8; k++) r.push(55 + 200 * fr(0.6180339 * (i * 8 + k + 1) + 0.37));
  PER.push(r);
}

// ---- colour ----------------------------------------------------------------
let CR = 0, CG = 0, CB = 0;
function hsv(h, s, v) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: CR = v; CG = t; CB = p; break;
    case 1: CR = q; CG = v; CB = p; break;
    case 2: CR = p; CG = v; CB = t; break;
    case 3: CR = p; CG = q; CB = v; break;
    case 4: CR = t; CG = p; CB = v; break;
    default: CR = v; CG = p; CB = q; break;
  }
}
// a dim orange is brown on the panel: pull it to a pale peach instead
function hsvSafe(h, s, v) {
  const hh = h - floor(h);
  const d = (hh > 0.5 ? hh - 1 : hh) - 0.07;
  const bw = exp(-(d * d) / 0.0035) * (1 - sm(0.45, 0.8, v));
  hsv(h, s * (1 - 0.45 * bw), v * (1 + 0.5 * bw));
}

// ---- state -----------------------------------------------------------------
export function setup(params) {
  params.s = null;
}

function make() {
  const ph = (n) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = TAU * Math.random(); return a; };
  const S = {
    k: null, t: 0, ph: [], V: new Float32Array(N), G: new Float32Array(N), U: new Float32Array(N), F: new Float32Array(N),
    cx: new Float64Array(NW), cy: new Float64Array(NW), A: new Float64Array(NW), ia: new Float64Array(NW), ib: new Float64Array(NW), ic: new Float64Array(NW),
    gv: new Float64Array(NW),
    x: new Float64Array(NK), y: new Float64Array(NK), aw: new Float64Array(NK), wf: new Float64Array(NK), tf: new Float64Array(NK),
    acc: new Float64Array(NK), lab: new Int32Array(NK), cool: new Float64Array(NK), tint: new Float64Array(NK),
    dec: 0, sub: 0, rings: [], hz: ph(12), lamp: ph(8),
    kx: new Float32Array(2 * HR + 2), ky: new Float32Array(2 * HR + 2),
    sa: [], ca: [], sb: [], cb: [], lx: new Float32Array(W), ly: new Float32Array(H), lx2: new Float32Array(W), ly2: new Float32Array(H),
    buf: new Float32Array(N * 3),
  };
  for (let i = 0; i < NW; i++) S.ph.push(ph(8));
  for (let j = 0; j < 4; j++) { S.sa.push(new Float32Array(W)); S.ca.push(new Float32Array(W)); S.sb.push(new Float32Array(H)); S.cb.push(new Float32Array(H)); }
  for (let i = 0; i < NK; i++) {
    S.x[i] = Math.random() * W; S.y[i] = Math.random() * H;
    S.wf[i] = 0.8 + 0.45 * Math.random(); S.tf[i] = 0.85 + 0.3 * Math.random();
    S.acc[i] = Math.random(); S.tint[i] = (Math.random() - 0.5) * 0.08;
    S.lab[i] = 0;
  }
  return S;
}

function gauss() {
  let u = Math.random();
  if (u < 1e-9) u = 1e-9;
  return sqrt(-2 * log(u)) * cos(TAU * Math.random());
}

function wells(S, t) {
  const w = TAU * t;
  for (let i = 0; i < NW; i++) {
    const L = LAT[i], P = PER[i], p = S.ph[i];
    S.cx[i] = L[0] + 4.5 * sin(w / P[0] + p[0]) + 1.8 * sin(w / P[1] + p[1]);
    S.cy[i] = L[1] + 5.5 * sin(w / P[2] + p[2]) + 2.0 * sin(w / P[3] + p[3]);
    S.A[i] = DEP[i] * (1 + 0.2 * sin(w / P[4] + p[4]));
    const sx = SXY[i][0] * (1 + 0.12 * sin(w / P[5] + p[5])), sy = SXY[i][1] * (1 + 0.12 * sin(w / P[6] + p[6]));
    const th = ANG[i] + 0.5 * sin(w / P[7] + p[7]);
    const ca = cos(th), sa = sin(th), ix = 1 / (sx * sx), iy = 1 / (sy * sy);
    S.ia[i] = ca * ca * ix + sa * sa * iy;
    S.ic[i] = sa * sa * ix + ca * ca * iy;
    S.ib[i] = ca * sa * (ix - iy);
  }
}

const wrapx = (d) => d - W * round(d / W);
const wrapy = (d) => d - H * round(d / H);

// energy gradient at a point; also leaves A_i g_i of every basin in S.gv
const GR = [0, 0];
function gradU(S, x, y) {
  let gx = 0, gy = 0;
  for (let i = 0; i < NW; i++) {
    const dx = wrapx(x - S.cx[i]), dy = wrapy(y - S.cy[i]);
    const q = S.ia[i] * dx * dx + 2 * S.ib[i] * dx * dy + S.ic[i] * dy * dy;
    const g = q < 30 ? S.A[i] * exp(-0.5 * q) : 0;
    S.gv[i] = g;
    gx += g * (S.ia[i] * dx + S.ib[i] * dy);
    gy += g * (S.ib[i] * dx + S.ic[i] * dy);
  }
  GR[0] = gx; GR[1] = gy;
}

function vAt(V, x, y) {
  const px = x - 0.5, py = y - 0.5, ix = floor(px), iy = floor(py), fx = px - ix, fy = py - iy;
  const x0 = ((ix % W) + W) % W, x1 = (x0 + 1) % W, y0 = ((iy % H) + H) % H, y1 = (y0 + 1) % H;
  return (V[y0 * W + x0] * (1 - fx) + V[y0 * W + x1] * fx) * (1 - fy) + (V[y1 * W + x0] * (1 - fx) + V[y1 * W + x1] * fx) * fy;
}

function hill(S, x, y, w, arr, sg, rad, kx, ky) {
  const x0 = floor(x) - rad, y0 = floor(y) - rad, n = 2 * rad + 1, is2 = -0.5 / (sg * sg);
  for (let j = 0; j < n; j++) {
    const dx = x0 + j + 0.5 - x, dy = y0 + j + 0.5 - y;
    kx[j] = exp(dx * dx * is2); ky[j] = exp(dy * dy * is2);
  }
  for (let j = 0; j < n; j++) {
    const yy = (((y0 + j) % H) + H) % H, wy = w * ky[j];
    if (wy < 1e-7) continue;
    for (let i = 0; i < n; i++) {
      const xx = (((x0 + i) % W) + W) % W;
      arr[yy * W + xx] += wy * kx[i];
    }
  }
}

function step(S, h, live) {
  const k = S.k;
  S.t += h;
  wells(S, S.t);
  const rate = pow(4, (cl(k[1], 0, 4) - 2) / 3);
  const kT = KT0 * pow(3, cl(k[2], -1, 1));
  const nw = 3.5 + 2.5 * cl(k[3], -1, 1);
  const al = 1 - exp(-h / 0.8);
  for (let i = 0; i < NK; i++) {
    const on = i + 0.5 < nw ? 1 : 0;
    S.aw[i] += (on - S.aw[i]) * al;
    gradU(S, S.x[i], S.y[i]);
    const gx = GR[0], gy = GR[1];
    // best basin and hysteresis for the crossing ring
    let b = 0, bv = -1;
    for (let j = 0; j < NW; j++) if (S.gv[j] > bv) { bv = S.gv[j]; b = j; }
    S.cool[i] -= h;
    if (b !== S.lab[i] && bv > 2.2 * S.gv[S.lab[i]]) {
      if (live && S.cool[i] <= 0 && S.aw[i] > 0.5 && S.rings.length < 14) S.rings.push({ x: S.x[i], y: S.y[i], age: 0, i });
      S.lab[i] = b; S.cool[i] = 1.5;
    }
    // bias force: finite difference of the grid
    const vx = (vAt(S.V, S.x[i] + 1, S.y[i]) - vAt(S.V, S.x[i] - 1, S.y[i])) * 0.5;
    const vy = (vAt(S.V, S.x[i], S.y[i] + 1) - vAt(S.V, S.x[i], S.y[i] - 1)) * 0.5;
    const th = kT * S.tf[i], sg = sqrt(2 * MU * th * h);
    S.x[i] += -MU * (gx + vx) * h + sg * gauss();
    S.y[i] += -MU * (gy + vy) * h + sg * gauss();
    S.x[i] -= W * floor(S.x[i] / W);
    S.y[i] -= H * floor(S.y[i] / H);
    // hills
    if (S.aw[i] > 0.3) {
      S.acc[i] += rate * h / STRIDE;
      let guard = 8;
      while (S.acc[i] >= 1 && guard-- > 0) {
        S.acc[i] -= 1;
        const v0 = vAt(S.V, S.x[i], S.y[i]);
        const f = exp(-max(0, v0) / DTB);
        const w = W0 * S.wf[i] * f;
        hill(S, S.x[i], S.y[i], w, S.V, HS, HR, S.kx, S.ky);
        if (live) hill(S, S.x[i], S.y[i], 0.08 * S.aw[i] * (0.4 + 0.6 * f) / sqrt(rate), S.G, 2.0, 6, S.kx, S.ky);
      }
      if (S.acc[i] > 1) S.acc[i] = 0;
    }
  }
  S.dec += h;
  if (S.dec >= STRIDE) {
    const d = exp(-S.dec / TAUF);
    S.dec = 0;
    const V = S.V;
    for (let p = 0; p < N; p++) V[p] *= d;
  }
  for (let r = S.rings.length - 1; r >= 0; r--) {
    S.rings[r].age += h;
    if (S.rings[r].age > 1.1) S.rings.splice(r, 1);
  }
}

export function update(dt, input, params) {
  if (!params.s) params.s = make();
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    const nw = 3.5 + 2.5 * cl(S.k[3], -1, 1);
    for (let i = 0; i < NK; i++) S.aw[i] = i + 0.5 < nw ? 1 : 0;
    const n = round(PRE * 15);
    for (let i = 0; i < n; i++) step(S, 1 / 15, false);
    S.G.fill(0); S.rings.length = 0;
    for (let i = 0; i < NK; i++) S.cool[i] = 1;
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
    const n = max(1, Math.ceil(d / (1 / 60)));
    for (let i = 0; i < n; i++) step(S, d / n, true);
  }
  const gd = exp(-d / 1.0), G = S.G;
  for (let p = 0; p < N; p++) G[p] *= gd;
}

// ---- drawing ---------------------------------------------------------------
const NBF = 1.15;           // energy-level lines of U + V per unit of energy
const NBV = 2.6;           // sediment levels per unit of bias
let HZ = 0;

const LN = { w: 0, n: 0 };
function line(q, nb, gx, gy) {
  const t = q * nb, n = round(t), e = abs(t - n), g = sqrt(gx * gx + gy * gy) * nb + 1e-5;
  const dpx = e / g, sp = 1 / g;
  LN.w = (0.8 * exp(-dpx * dpx / 1.1) + 0.2 * exp(-dpx * dpx / 7)) * cl((sp - 2.4) / 2.2, 0, 1);
  LN.n = n;
  return LN;
}

const knee = (x) => (x < 0.78 ? x : 0.78 + 0.22 * (1 - exp(-(x - 0.78) / 0.22)));

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, k = S.k;
  const hueG = 0.62 + 0.12 * sin(TAU * k[0]), hueS = k[0];
  wells(S, t);
  const { U, V, F, buf, G } = S;

  // the landscape
  U.fill(0);
  for (let i = 0; i < NW; i++) {
    const A = S.A[i], ia = S.ia[i], ib = S.ib[i], ic = S.ic[i];
    for (let y = 0; y < H; y++) {
      const dy = wrapy(y + 0.5 - S.cy[i]);
      const cyy = ic * dy * dy, byy = 2 * ib * dy;
      for (let x = 0; x < W; x++) {
        const dx = wrapx(x + 0.5 - S.cx[i]);
        const q = ia * dx * dx + byy * dx + cyy;
        if (q < 18) U[y * W + x] -= A * exp(-0.5 * q);
      }
    }
  }
  for (let p = 0; p < N; p++) F[p] = U[p] + V[p];

  // slow light that belongs to no part of the model
  for (let j = 0; j < 4; j++) {
    const kx = [1, 1, 0, 2][j], ky = [1, -2, 3, 0][j], per = [83, 61, 107, 47][j];
    const th = TAU * t / per + S.hz[j * 3 + 2];
    for (let x = 0; x < W; x++) { const a = TAU * kx * x / W + S.hz[j * 3]; S.sa[j][x] = sin(a); S.ca[j][x] = cos(a); }
    for (let y = 0; y < H; y++) { const b = TAU * ky * y / H + th; S.sb[j][y] = sin(b); S.cb[j][y] = cos(b); }
  }
  const lw = TAU * t;
  const l1x = 32 + 30 * sin(lw / 97 + S.lamp[0]), l1y = 64 + 58 * sin(lw / 131 + S.lamp[1]);
  const l2x = 32 + 30 * sin(lw / 73 + S.lamp[2]), l2y = 64 + 58 * sin(lw / 149 + S.lamp[3]);
  for (let x = 0; x < W; x++) {
    const a = wrapx(x + 0.5 - l1x), b = wrapx(x + 0.5 - l2x);
    S.lx[x] = exp(-a * a / (2 * 20 * 20)); S.lx2[x] = exp(-b * b / (2 * 22 * 22));
  }
  for (let y = 0; y < H; y++) {
    const a = wrapy(y + 0.5 - l1y), b = wrapy(y + 0.5 - l2y);
    S.ly[y] = exp(-a * a / (2 * 34 * 34)); S.ly2[y] = exp(-b * b / (2 * 38 * 38));
  }

  for (let y = 0; y < H; y++) {
    const ym = ((y + H - 1) % H) * W, y0 = y * W, yp = ((y + 1) % H) * W;
    for (let x = 0; x < W; x++) {
      const p = y0 + x, xm = (x + W - 1) % W, xp = (x + 1) % W;
      const u = U[p], v = V[p];
      const gx = (F[y0 + xp] - F[y0 + xm]) * 0.5, gy = (F[yp + x] - F[ym + x]) * 0.5;
      const vx = (V[y0 + xp] - V[y0 + xm]) * 0.5, vy = (V[yp + x] - V[ym + x]) * 0.5;

      let w1 = S.sa[0][x] * S.cb[0][y] + S.ca[0][x] * S.sb[0][y];
      let w2 = S.sa[1][x] * S.cb[1][y] + S.ca[1][x] * S.sb[1][y];
      let w3 = S.sa[2][x] * S.cb[2][y] + S.ca[2][x] * S.sb[2][y];
      let w4 = S.sa[3][x] * S.cb[3][y] + S.ca[3][x] * S.sb[3][y];
      const hz = 0.045 * (w1 + 0.7 * w3), bz = 1 + 0.09 * (w2 + w4);
      const la = S.lx[x] * S.ly[y], lb = S.lx2[x] * S.ly2[y];

      const fu = cl((u + 4.2) / 4.9, 0, 1);
      const s = 1 - exp(-max(0, v) / 1.1);
      // the ground: deep indigo in the basins, teal on the ridges
      hsvSafe(hueG + hz * 0.6 - 0.08 * fu, 0.9 - 0.15 * fu, (0.2 + 0.2 * fu) * bz);
      let r = CR, g = CG, b = CB;
      // lit level lines of U + V, a thin tube with a faint halo, pulsing from level to level
      const lf = line(F[p], NBF, gx, gy);
      if (lf.w > 0) {
        const pl = 0.72 + 0.28 * sin(TAU * lf.n * 0.17 - t * 0.9);
        hsvSafe(hueG + hz * 0.6 - 0.04, 0.5, 0.8 * bz);
        const a = lf.w * pl * 0.62 * (1 - 0.5 * s);
        r += CR * a; g += CG * a; b += CB * a;
      }
      // the sediment: layers of light from rose at the thin edge to amber and pale gold at the top
      if (s > 0.01) {
        const tq = v * NBV, band = 0.5 + 0.5 * cos(TAU * tq);
        const hs = hueS + hz * 0.6 + 0.86 + 0.26 * sm(0.0, 0.85, s);
        hsvSafe(hs, 0.86 - 0.55 * sm(0.75, 1.0, s) - 0.16 * band * s, (0.92 + 0.08 * s) * (1 + 0.4 * (bz - 1)));
        const m = pow(s, 0.95);
        r = r * (1 - m) + CR * m; g = g * (1 - m) + CG * m; b = b * (1 - m) + CB * m;
        const lv = line(v, NBV, vx, vy);
        const aw = lv.w * (1 - exp(-max(0, v) / 0.35)) * 0.5;
        if (aw > 0.01) {
          hsvSafe(hs, 0.3, 1);
          r += CR * aw; g += CG * aw; b += CB * aw;
        }
      }
      // hill glow, the walkers' tails
      const gl = G[p];
      if (gl > 0.004) {
        hsvSafe(hueS + 0.08, 0.3, 1);
        const a = gl * 0.6;
        r += CR * a; g += CG * a; b += CB * a;
      }
      // the lamps
      if (la > 0.01) { hsvSafe(hueS + 0.08, 0.55, 1); const a = 0.16 * la; r += CR * a; g += CG * a; b += CB * a; }
      if (lb > 0.01) { hsvSafe(hueG + 0.05, 0.6, 1); const a = 0.13 * lb; r += CR * a; g += CG * a; b += CB * a; }
      const q = p * 3;
      S.buf[q] = r; S.buf[q + 1] = g; S.buf[q + 2] = b;
    }
  }

  // rings where a walker crossed a saddle
  for (const rg of S.rings) {
    const age = rg.age / 1.1, rad = 3 + 17 * pow(age, 0.7), env = pow(1 - age, 1.6);
    hsvSafe(hueS + 0.1, 0.3, 1);
    const cr = CR, cg = CG, cb = CB;
    const x0 = floor(rg.x - rad - 5), x1 = floor(rg.x + rad + 5), y0 = floor(rg.y - rad - 5), y1 = floor(rg.y + rad + 5);
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - rg.y, py = ((yy % H) + H) % H;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - rg.x, d = abs(sqrt(dx * dx + dy * dy) - rad);
        const a = (0.6 * exp(-d * d / 2.4) + 0.2 * exp(-d * d / 12)) * env;
        if (a <= 0) continue;
        const px = ((xx % W) + W) % W, q = (py * W + px) * 3;
        buf[q] += cr * a; buf[q + 1] += cg * a; buf[q + 2] += cb * a;
      }
    }
  }

  // walkers
  for (let i = 0; i < NK; i++) {
    const aw = S.aw[i];
    if (aw < 0.02) continue;
    hsvSafe(hueS + 0.1 + S.tint[i], 0.12, 1);
    const cr = CR, cg = CG, cb = CB;
    const x0 = floor(S.x[i] - 8), y0 = floor(S.y[i] - 8);
    for (let j = 0; j < 17; j++) {
      const dy = y0 + j + 0.5 - S.y[i], py = (((y0 + j) % H) + H) % H;
      for (let m = 0; m < 17; m++) {
        const dx = x0 + m + 0.5 - S.x[i], d2 = dx * dx + dy * dy;
        const a = aw * (1.5 * exp(-d2 / 1.1) + 0.45 * exp(-d2 / 7) + 0.18 * exp(-d2 / 28));
        const px = (((x0 + m) % W) + W) % W, q = (py * W + px) * 3;
        buf[q] += cr * a; buf[q + 1] += cg * a; buf[q + 2] += cb * a;
      }
    }
  }

  for (let p = 0; p < N; p++) {
    const q = p * 3;
    const r = knee(buf[q]), g = knee(buf[q + 1]), b = knee(buf[q + 2]);
    display.setPixel(p % W, (p / W) | 0, (r * 255) | 0, (g * 255) | 0, (b * 255) | 0);
  }
}
