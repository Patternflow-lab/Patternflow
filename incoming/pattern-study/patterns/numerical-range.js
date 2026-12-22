// ===== Patternflow pattern =====
// Title:   Numerical Range
// Family:  linearalgebra
// Idea:    Every value x*Tx for the unit vectors x of a drifting 3 x 3 complex matrix T fills a glowing convex gem in the middle of the panel, a three-coloured triangle that the matrix's off-diagonal part rounds into an egg, a cone or a disc, with its edge and its inner Kippenhahn curve drawn exactly and its past outlines leaving it as coloured parallel curves.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: numerical range, the image of the unit sphere under x -> x*Tx, always convex (Otto Toeplitz, 1918; Felix Hausdorff, 1919), the boundary generating curve of a matrix, the dual of det(x Re T + y Im T + z I) = 0 (Rudolf Kippenhahn, 1951), Schur triangular form (Issai Schur, 1909), Steiner's parallel bodies (Jakob Steiner, 1840), all from memory; the wash, the colour drift, the leaning and wandering of the gem and the colour and strength of each outline are drawn for the eye, original drawing, pattern round 287
// Round:   287
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Coupling=0..3, Spread=-1..1, Tempo=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis. At 0 the three eigenvalues start cyan, violet and amber over a deep indigo wash, and then the colours drift on their own.
// Knob 2: Coupling. 0 to 3, opening at 2. How far the matrix is from normal: the size of its three above-diagonal entries, 0.45 x Coupling at most. At 0 the gem is the plain triangle of the eigenvalues with sharp corners, at 2 the corners round and the sides bow out, and at 3 it swells toward a disc.
// Knob 3: Spread. -1 to 1, opening at 0. How far the eigenvalues sit from the middle, 0.72 x exp(0.55 x Spread) in units of the plane before the gem is fitted to the panel: 0.42 at -1, 0.72 at 0, 1.25 at 1. A small spread with strong coupling leaves a round gem, a large one with weak coupling a sharp triangle.
// Knob 4: Tempo. -1 to 1, opening at 0.06. How fast the matrix drifts and the outlines leave, as a factor on its clock: 0.55 at -1, 1 at 0.06 and 2.6 at 1, each side of 0.06 stepping on a log scale.
//
// The model. T is a 3 x 3 complex upper-triangular matrix, which every 3 x 3 matrix is up to a unitary change of basis (Schur): three eigenvalues on the diagonal and three entries a, b, c above it. The panel is the complex plane and the gem is W(T), the set of x*Tx over every unit vector x of C^3. It is the triangle of the eigenvalues when a = b = c = 0, the hull of an ellipse and a point when one eigenvalue is cut off from the other two (a = b = 0 or b = c = 0), and a rounder body as the entries grow. The plane is stretched upright by 1.45 to 1.99 and leans by up to 0.7 rad, which is the same as taking Re T and Im T as two Hermitian matrices and plotting them on axes of different scale, so every statement here holds for A = (1 + s) T / 2 + (1 - s) e^(2 i p) T* / 2 with s the stretch and p the lean.
// The edge is exact. For a direction e^(i th) the farthest the gem reaches is the top eigenvalue h of the Hermitian matrix H(th) = (e^(-i th) A + e^(i th) A*) / 2, and the edge point there is e^(i th) (h + i h'), where h' = tr(P dH/d th) is the derivative of h (Hellmann-Feynman, P the eigenprojector, written with the Lagrange form of P). The three eigenvalues of H come from the trigonometric solution of a cubic. The middle eigenvalue draws the inner Kippenhahn curve over half the directions; the lowest only repeats the edge from the other side.
// The fill is a sample. 9000 points of a Kronecker sequence in four dimensions, the weights (|x1|^2, |x2|^2, |x3|^2) on their simplex, uniform because x is uniform on the sphere, and two relative phases d21 and d31, are each sent to x*Tx = the eigenvalues times the weights + a sqrt(w1 w2) e^(i d21) + b sqrt(w1 w3) e^(i d31) + c sqrt(w2 w3) e^(i (d31 - d21)). Each sample takes the three colours in proportion to its weights, so near an eigenvalue the gem has that eigenvalue's colour, and brightness is the density of the samples on a 2 LED grid, blurred. The three colours turn once round the wheel in 131 s, each wandering 0.6 and 0.35 rad on its own.
// The parameters never settle. The eigenvalues go round their own centres, their distance from the middle and the three entry sizes wander on sines of about 9 to 40 s, each entry sits at zero for a short stretch of its cycle so the gem now and then passes through the cone, the one phase that the entries keep after a change of basis, arg(a c conj b), drifts, and so do the stretch, the lean, the size the gem takes of the panel (0.8 to 1 of the room), and its place, 7 LED across and 17 up and down round a point 6 LED above the middle. The gem is fitted to the panel from the box round its edge.
// Drawn for the eye and not part of the model: the outlines. Every 2 s of the matrix's clock, jittered from 1.1 to 2.9 s, a copy of the edge leaves the gem pushed out along its normal at 8.5 LED a second of that clock, which is Steiner's parallel body of the gem as it was then and round at a distance whatever the gem was. Each copy keeps the shape its gem had, has a strength of 0.35 to 1.4, is stronger on one side and the other, has a colour of its own turned from the wash by up to half the wheel, and is three lines wide when far. Also the wash, which wanders over the wheel on sines of 53, 89 and 137 s, the bloom, the bright dots on the eigenvalues, and a 24 s run of the clock before the first frame.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, pow, abs, acos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const NT = 240;               // support directions round the circle
const NS = 9000;              // unit vectors whose x*Tx fill the gem
const GX = 32, GY = 64;       // density grid, 2 LED a cell
const DT = 1 / 30;
const PRE = 24;               // seconds of the clock run before the first frame
const SAT = 1.7;              // how far the blend of the three colours is pushed from grey
const GAP = 2.0;              // clock seconds between outlines
const SPEED = 8.5;            // LED a clock second that an outline moves out
const S_LO = 12, S_HI = 54;   // LED to the unit of the plane, kept between these
const R_LIFE = 112;           // an outline is gone past this offset

// ---- the directions, off the symmetric ones so no two eigenvalues of H meet exactly on one
const TH = new Float64Array(NT), TC = new Float64Array(NT), TS = new Float64Array(NT);
for (let k = 0; k < NT; k++) { TH[k] = (k + 0.37) * TAU / NT; TC[k] = cos(TH[k]); TS[k] = sin(TH[k]); }

// ---- a gaussian by its squared distance over 2 sigma^2, 64 steps to the unit, out to 4.5
const GL = new Float32Array(300);
for (let i = 0; i < 300; i++) GL[i] = exp(-(i + 0.5) / 64);

// scratch for the sweep
const Hr = new Float64Array(9), Hi = new Float64Array(9), Dr = new Float64Array(9), Di = new Float64Array(9);
const H2r = new Float64Array(9), H2i = new Float64Array(9);

// The edge points of the three branches for every direction. A is 3 x 3 complex, row by row.
// out[j][2k], out[j][2k+1] are x, y of the branch j (0 the top eigenvalue of H) in plane units.
function sweep(Ar, Ai, out) {
  for (let k = 0; k < NT; k++) {
    const c = TC[k], s = TS[k];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const a = i * 3 + j, b = j * 3 + i;
      const sr = Ar[a] + Ar[b], si = Ai[a] + Ai[b], dr = Ar[a] - Ar[b], di = Ai[a] - Ai[b];
      Hr[a] = 0.5 * (c * sr + s * si); Hi[a] = 0.5 * (c * di - s * dr);
      Dr[a] = 0.5 * (-s * sr + c * si); Di[a] = 0.5 * (-s * di - c * dr);
    }
    const q = (Hr[0] + Hr[4] + Hr[8]) / 3;
    const ar = Hr[1], ai = Hi[1], br = Hr[5], bi = Hi[5], cr = Hr[2], ci = Hi[2];
    const m0 = Hr[0] - q, m1 = Hr[4] - q, m2 = Hr[8] - q;
    const p1 = ar * ar + ai * ai + br * br + bi * bi + cr * cr + ci * ci;
    const p2 = m0 * m0 + m1 * m1 + m2 * m2 + 2 * p1;
    const p = sqrt(p2 / 6) + 1e-12;
    const x = ar * br - ai * bi, y = ar * bi + ai * br;
    const det = m0 * m1 * m2 + 2 * (x * cr + y * ci) - m0 * (br * br + bi * bi) - m1 * (cr * cr + ci * ci) - m2 * (ar * ar + ai * ai);
    const phi = acos(cl(det / (2 * p * p * p), -1, 1)) / 3;
    const e0 = q + 2 * p * cos(phi), e2 = q + 2 * p * cos(phi + TAU / 3), e1 = 3 * q - e0 - e2;
    // H squared
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let sr = 0, si = 0;
      for (let l = 0; l < 3; l++) {
        const u = i * 3 + l, v = l * 3 + j;
        sr += Hr[u] * Hr[v] - Hi[u] * Hi[v];
        si += Hr[u] * Hi[v] + Hi[u] * Hr[v];
      }
      H2r[i * 3 + j] = sr; H2i[i * 3 + j] = si;
    }
    let t0 = Dr[0] + Dr[4] + Dr[8], t1 = 0, t2 = 0;
    for (let a = 0; a < 9; a++) { t1 += Hr[a] * Dr[a] + Hi[a] * Di[a]; t2 += H2r[a] * Dr[a] + H2i[a] * Di[a]; }
    for (let j = 0; j < 3; j++) {
      const e = j === 0 ? e0 : j === 1 ? e1 : e2;
      const ea = j === 0 ? e1 : e0, eb = j === 2 ? e1 : e2;
      let den = (e - ea) * (e - eb);
      if (abs(den) < 1e-7) den = den < 0 ? -1e-7 : 1e-7;
      const dh = (t2 - (ea + eb) * t1 + ea * eb * t0) / den;
      out[j][2 * k] = c * e - s * dh;
      out[j][2 * k + 1] = s * e + c * dh;
    }
  }
}

// ---- the colours of the three eigenvalues
const COL = [[0.16, 0.78, 1.0], [0.78, 0.34, 1.0], [1.0, 0.66, 0.24]];
const CUR = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
// a colour turned by an angle about the grey axis, into out
function turn(c, a, out) {
  const cs = cos(a), sn = sin(a), kk = (1 - cs) / 3, hh = sn / sqrt(3);
  out[0] = (cs + kk) * c[0] + (kk - hh) * c[1] + (kk + hh) * c[2];
  out[1] = (kk + hh) * c[0] + (cs + kk) * c[1] + (kk - hh) * c[2];
  out[2] = (kk - hh) * c[0] + (kk + hh) * c[1] + (cs + kk) * c[2];
  return out;
}

export function setup(params) {
  const S = {
    tau: 0, acc: 0, first: true, k: null, hue: 0, coup: 0.6, spread: 0.72, tempo: 1,
    sinceSpawn: 0, nextGap: GAP, rings: [], rt: 0, rh: 0,
    cx: 0, cy: 0, sc: 30,
    // wander: frequency and phase of each driver
    wf: new Float32Array(24), wp: new Float32Array(24),
    // the sample set
    w0: new Float32Array(NS), w1: new Float32Array(NS), w2: new Float32Array(NS),
    q12r: new Float32Array(NS), q12i: new Float32Array(NS), q13r: new Float32Array(NS), q13i: new Float32Array(NS),
    q23r: new Float32Array(NS), q23i: new Float32Array(NS),
    // current matrix
    lr: new Float64Array(3), li: new Float64Array(3), ca: 0, cb: 0, cc: 0, th: 0, st: 1.7, ps: 0, c2: 1, s2: 0, ox: 0, oy: 0, fz: 1,
    Tr: new Float64Array(9), Ti: new Float64Array(9), Ar: new Float64Array(9), Ai: new Float64Array(9),
    br: [new Float64Array(2 * NT), new Float64Array(2 * NT), new Float64Array(2 * NT)],
    bx: new Float32Array(NT), by: new Float32Array(NT),
    ix: new Float32Array(NT / 2), iy: new Float32Array(NT / 2),
    gr: new Float32Array(GX * GY), gg: new Float32Array(GX * GY), gb: new Float32Array(GX * GY),
    tr: new Float32Array(GX * GY), tg: new Float32Array(GX * GY), tb: new Float32Array(GX * GY),
    wr: new Float32Array(GX * GY), wg: new Float32Array(GX * GY), wb: new Float32Array(GX * GY),
    area: 1000, ex: [0, 0, 0], ey: [0, 0, 0],
    buf: new Float32Array(W * H * 3), ring: new Float32Array(W * H * 3), tmp3: new Float32Array(W * H * 3),
    edge: new Float32Array(W * H), tmp: new Float32Array(W * H), wash: new Float32Array(W * H),
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cy = (y + 0.5 - 64) / 64, cxn = (x + 0.5 - 32) / 32;
    S.wash[y * W + x] = 0.8 + 0.5 * exp(-(cxn * cxn * 1.4 + cy * cy * 0.45) * 1.6);
  }
  for (let i = 0; i < 24; i++) {
    S.wf[i] = 0.2 + 0.62 * ((i * 0.6180339887) % 1);
    S.wp[i] = TAU * ((i * 0.7548776662 + 0.21) % 1);
  }
  // a Kronecker sequence in four dimensions: the simplex of weights and two phases
  const g = 1.1673039782614187;                       // the root of x^5 = x + 1
  const al = [1 / g, 1 / (g * g), 1 / (g * g * g), 1 / (g * g * g * g)];
  for (let i = 0; i < NS; i++) {
    const u1 = (0.5 + al[0] * (i + 1)) % 1, u2 = (0.5 + al[1] * (i + 1)) % 1, u3 = (0.5 + al[2] * (i + 1)) % 1, u4 = (0.5 + al[3] * (i + 1)) % 1;
    const s = sqrt(u1), w0 = 1 - s, w1 = s * (1 - u2), w2 = s * u2;
    const d21 = TAU * u3, d31 = TAU * u4;
    S.w0[i] = w0; S.w1[i] = w1; S.w2[i] = w2;
    const m12 = sqrt(w0 * w1), m13 = sqrt(w0 * w2), m23 = sqrt(w1 * w2);
    S.q12r[i] = m12 * cos(d21); S.q12i[i] = m12 * sin(d21);
    S.q13r[i] = m13 * cos(d31); S.q13i[i] = m13 * sin(d31);
    S.q23r[i] = m23 * cos(d31 - d21); S.q23i[i] = m23 * sin(d31 - d21);
  }
  params.s = S;
}

// the three eigenvalues, the three entries and the stretch, from the clock
function drive(S) {
  const t = S.tau, u = S.tau * 0.5 + S.rt * 0.5, f = S.wf, p = S.wp;
  for (let k = 0; k < 3; k++) {
    const ang = TAU * k / 3 + 0.021 * t + 0.5 * sin(f[k] * t + p[k]) + 0.28 * sin(f[3 + k] * t + p[3 + k]);
    const rad = S.spread * (0.86 + 0.14 * sin(f[6 + k] * t + p[6 + k])) * (1 + 0.2 * sin(f[9 + k] * t + p[9 + k]));
    S.lr[k] = rad * cos(ang); S.li[k] = rad * sin(ang);
  }
  const dip = (i) => sm(0.05, 0.55, 0.5 + 0.5 * sin(f[12 + i] * t + p[12 + i])) * (0.72 + 0.28 * sin(f[15 + i] * t + p[15 + i]));
  const cm = 0.45 * S.coup;
  S.ca = cm * dip(0); S.cb = cm * dip(1); S.cc = cm * dip(2);
  S.th = 1.3 * sin(0.083 * t + p[18]) + 0.04 * t;
  S.st = 1.72 + 0.17 * sin(f[19] * 0.5 * u + p[19]) + 0.1 * sin(f[20] * 0.4 * u + p[20]);
  // the gem as a whole wanders round the middle of the panel, 7 LED across and 17 up and down at most
  S.ox = 4.5 * sin(f[21] * 0.8 * u + p[3]) + 2.5 * sin(f[22] * 0.7 * u + p[4]);
  S.oy = -10 + 11 * sin(f[23] * 0.8 * u + p[5]) + 6 * sin(f[18] * 0.6 * u + p[6]);
  // how much of the panel the gem takes: from four fifths of the room to all of it
  S.fz = cl(0.92 + 0.1 * sin(f[16] * 0.5 * u + p[7]) + 0.07 * sin(f[17] * 0.4 * u + p[8]), 0.8, 1);
  // the stretch leans: its upright axis turns by ps, 0.7 rad either way
  S.ps = 0.45 * sin(0.061 * u + p[21]) + 0.25 * sin(0.113 * u + p[22]);
  S.c2 = cos(2 * S.ps); S.s2 = sin(2 * S.ps);
  // T, upper triangular, and A = (1 + s) T / 2 + (1 - s) T* e^(2 i ps) / 2
  const Tr = S.Tr, Ti = S.Ti, Ar = S.Ar, Ai = S.Ai;
  Tr.fill(0); Ti.fill(0);
  for (let k = 0; k < 3; k++) { Tr[k * 4] = S.lr[k]; Ti[k * 4] = S.li[k]; }
  Tr[1] = S.ca; Tr[2] = S.cb; Tr[5] = S.cc * cos(S.th); Ti[5] = S.cc * sin(S.th);
  const al = (1 + S.st) / 2, be = (1 - S.st) / 2;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const a = i * 3 + j, b = j * 3 + i;
    Ar[a] = al * Tr[a] + be * (S.c2 * Tr[b] + S.s2 * Ti[b]);
    Ai[a] = al * Ti[a] + be * (S.s2 * Tr[b] - S.c2 * Ti[b]);
  }
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const v = cl(K[3], -1, 1);
  const tp = v < 0.06 ? pow(0.55, (0.06 - v) / 1.06) : pow(2.6, (v - 0.06) / 0.94);
  const a = jump ? 1 : 1 - exp(-d / 0.4);
  S.coup += (cl(K[1], 0, 3) - S.coup) * a;
  S.spread += (0.72 * exp(0.55 * cl(K[2], -1, 1)) - S.spread) * a;
  S.tempo += (tp - S.tempo) * (jump ? 1 : 1 - exp(-d / 0.25));
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

// the edge, its box, and the fit of the plane to the panel
function geometry(S, jump) {
  sweep(S.Ar, S.Ai, S.br);
  const b0 = S.br[0];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < NT; k++) {
    const x = b0[2 * k], y = b0[2 * k + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const hw = max(0.05, 0.5 * (x1 - x0)), hh = max(0.05, 0.5 * (y1 - y0));
  const want = cl(min((28 - abs(S.ox)) / hw, (55 - abs(S.oy)) / hh) * S.fz, S_LO, S_HI);
  const mxc = 0.5 * (x0 + x1) - S.ox / want, myc = 0.5 * (y0 + y1) + S.oy / want;
  const a = jump ? 1 : 0.06;
  S.cx += (mxc - S.cx) * a; S.cy += (myc - S.cy) * a;
  S.sc += (want - S.sc) * (jump ? 1 : 0.03);
}

// the edge in LED, the inner branches, and the area
function toLed(S) {
  const b0 = S.br[0], sc = S.sc;
  let area = 0;
  for (let k = 0; k < NT; k++) { S.bx[k] = 32 + sc * (b0[2 * k] - S.cx); S.by[k] = 64 - sc * (b0[2 * k + 1] - S.cy); }
  for (let k = 0; k < NT; k++) {
    const n = (k + 1) % NT;
    area += S.bx[k] * S.by[n] - S.bx[n] * S.by[k];
  }
  S.area = max(60, abs(area) * 0.5);
  const b = S.br[1];
  for (let k = 0; k < NT / 2; k++) { S.ix[k] = 32 + sc * (b[2 * k] - S.cx); S.iy[k] = 64 - sc * (b[2 * k + 1] - S.cy); }
}

function spawn(S) {
  // each outline has its own strength, and leans to one side and to two
  S.rh = 3.2 * (Math.random() - 0.5);
  const r = {
    h: S.rh, age: 0, x: new Float32Array(NT), y: new Float32Array(NT),
    a0: 0.35 + 1.05 * Math.random(), m1: 0.9 * Math.random(), p1: TAU * Math.random(), m2: 0.7 * Math.random(), p2: TAU * Math.random(),
  };
  r.x.set(S.bx); r.y.set(S.by);
  S.rings.push(r);
}

function step(S, jump) {
  const d = DT * S.tempo;
  S.tau += d;
  S.rt += DT;
  drive(S);
  S.sinceSpawn += d;
  for (let q = S.rings.length - 1; q >= 0; q--) {
    const r = S.rings[q]; r.age += d;
    if (r.age * SPEED > R_LIFE) S.rings.splice(q, 1);
  }
  if (S.sinceSpawn >= S.nextGap) {
    S.sinceSpawn -= S.nextGap;
    S.nextGap = GAP * (0.55 + 0.9 * Math.random());
    geometry(S, jump); toLed(S);
    spawn(S);
  }
}

// the fill: every sample to a cell of the density grid, coloured by its weights
function fill(S) {
  const { gr, gg, gb } = S;
  gr.fill(0); gg.fill(0); gb.fill(0);
  const sc = S.sc, cx = S.cx, cy = S.cy, al = (1 + S.st) / 2, be = (1 - S.st) / 2, cs2 = S.c2, sn2 = S.s2;
  const l0r = S.lr[0], l0i = S.li[0], l1r = S.lr[1], l1i = S.li[1], l2r = S.lr[2], l2i = S.li[2];
  const a = S.ca, b = S.cb, cr = S.cc * cos(S.th), ci = S.cc * sin(S.th);
  const { w0, w1, w2, q12r, q12i, q13r, q13i, q23r, q23i } = S;
  // the three colours go slowly round the wheel, once in 131 s, each with a wander of its own
  for (let k = 0; k < 3; k++) {
    turn(COL[k], TAU * S.rt / 131 + 0.75 * sin(S.wf[k + 3] * 0.6 * S.rt) + 0.4 * sin(S.wf[k + 6] * 0.45 * S.rt), CUR[k]);
    // and each colour swells and fades on its own, from 0.6 to 1.3 of itself
    const g = 0.95 + 0.35 * sin(S.wf[k + 9] * 0.5 * S.rt + S.wp[k + 12]);
    CUR[k][0] *= g; CUR[k][1] *= g; CUR[k][2] *= g;
  }
  const c0 = CUR[0], c1 = CUR[1], c2 = CUR[2];
  for (let i = 0; i < NS; i++) {
    const A = w0[i], B = w1[i], C = w2[i];
    const zr = l0r * A + l1r * B + l2r * C + a * q12r[i] + b * q13r[i] + cr * q23r[i] - ci * q23i[i];
    const zi = l0i * A + l1i * B + l2i * C + a * q12i[i] + b * q13i[i] + cr * q23i[i] + ci * q23r[i];
    const xr = al * zr + be * (cs2 * zr + sn2 * zi), xi = al * zi + be * (sn2 * zr - cs2 * zi);
    const gx = (32 + sc * (xr - cx)) * 0.5 - 0.5, gy = (64 - sc * (xi - cy)) * 0.5 - 0.5;
    const ix = floor(gx), iy = floor(gy);
    if (ix < 0 || iy < 0 || ix >= GX - 1 || iy >= GY - 1) continue;
    const fx = gx - ix, fy = gy - iy, o = iy * GX + ix;
    const r = A * c0[0] + B * c1[0] + C * c2[0], g = A * c0[1] + B * c1[1] + C * c2[1], bl = A * c0[2] + B * c1[2] + C * c2[2];
    const k00 = (1 - fx) * (1 - fy), k10 = fx * (1 - fy), k01 = (1 - fx) * fy, k11 = fx * fy;
    gr[o] += r * k00; gr[o + 1] += r * k10; gr[o + GX] += r * k01; gr[o + GX + 1] += r * k11;
    gg[o] += g * k00; gg[o + 1] += g * k10; gg[o + GX] += g * k01; gg[o + GX + 1] += g * k11;
    gb[o] += bl * k00; gb[o + 1] += bl * k10; gb[o + GX] += bl * k01; gb[o + GX + 1] += bl * k11;
  }
}

// [1 2 1] / 4 along x then y on a grid of GX x GY
function blur121(a, t) {
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
    const o = y * GX + x;
    t[o] = 0.25 * a[y * GX + (x > 0 ? x - 1 : 0)] + 0.5 * a[o] + 0.25 * a[y * GX + (x < GX - 1 ? x + 1 : x)];
  }
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
    const o = y * GX + x;
    a[o] = 0.25 * t[(y > 0 ? y - 1 : 0) * GX + x] + 0.5 * t[o] + 0.25 * t[(y < GY - 1 ? y + 1 : y) * GX + x];
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) {
    S.first = false;
    applyKnobs(S, true, 0);
    S.tau = 6;
    drive(S); geometry(S, true);
    for (let n = 0; n < PRE * 30; n++) step(S, true);
    geometry(S, true);
    S.rt = 0;
    S.acc = 0;
  } else applyKnobs(S, false, d);
  S.acc += d;
  while (S.acc >= DT) { step(S, false); S.acc -= DT; }
  geometry(S, false); toLed(S);
  fill(S);
}

// ---- drawing helpers
// a soft dot of width s (sigma, LED) at x, y, added to one channel of a layer
function dot(L, x, y, s, amp) {
  const R = 3 * s, inv = 64 / (2 * s * s);
  const x0 = max(0, floor(x - R)), x1 = min(W - 1, floor(x + R)), y0 = max(0, floor(y - R)), y1 = min(H - 1, floor(y + R));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y, dy2 = dy * dy;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, u = ((dx * dx + dy2) * inv) | 0;
      if (u < 300) L[yy * W + xx] += amp * GL[u];
    }
  }
}

// a polyline of soft dots, each segment cut into steps of about 0.8 LED, into a layer of one channel
function line(L, xs, ys, n, s, amp, brk) {
  const k = amp * 0.8 / (s * 2.5066);
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const x0 = xs[i], y0 = ys[i], x1 = xs[j], y1 = ys[j];
    const dx = x1 - x0, dy = y1 - y0, len = sqrt(dx * dx + dy * dy);
    if (brk > 0 && len > brk) continue;
    if (len < 1e-4) continue;
    const m = max(1, Math.ceil(len / 0.8)), a = k * len / m / 0.8;
    for (let q = 0; q < m; q++) {
      const t = (q + 0.5) / m;
      const x = x0 + dx * t, y = y0 + dy * t;
      if (x < -4 || x > W + 4 || y < -4 || y > H + 4) continue;
      dot(L, x, y, s, a);
    }
  }
}

// bilinear dots, 4 pixels each, along a ring: the width is set later by blurring
function thin(L, xs, ys, n, ox, oy, per, am, col) {
  // ox, oy: the offset of each point along its own normal
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const x0 = xs[i] + ox[i], y0 = ys[i] + oy[i], x1 = xs[j] + ox[j], y1 = ys[j] + oy[j];
    const dx = x1 - x0, dy = y1 - y0, len = sqrt(dx * dx + dy * dy);
    if (len < 1e-4) continue;
    const m = max(1, Math.ceil(len / 0.7)), a = per * am[i] * len / m / 0.7;
    for (let q = 0; q < m; q++) {
      const t = (q + 0.5) / m;
      const gx = x0 + dx * t - 0.5, gy = y0 + dy * t - 0.5;
      const ix = floor(gx), iy = floor(gy);
      if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue;
      const fx = gx - ix, fy = gy - iy, o = iy * W + ix;
      const k0 = a * (1 - fx) * (1 - fy), k1 = a * fx * (1 - fy), k2 = a * (1 - fx) * fy, k3 = a * fx * fy;
      for (let c = 0; c < 3; c++) {
        const q = o * 3 + c, v = col[c];
        L[q] += k0 * v; L[q + 3] += k1 * v; L[q + 3 * W] += k2 * v; L[q + 3 * W + 3] += k3 * v;
      }
    }
  }
}

// separable gaussian blur of a layer, radius r, in place (tmp is scratch)
const KER = {};
function kernel(sig) {
  const key = (sig * 100) | 0;
  if (KER[key]) return KER[key];
  const r = Math.ceil(sig * 3), k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = exp(-i * i / (2 * sig * sig)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  return (KER[key] = k);
}
function blur(L, tmp, sig) {
  const k = kernel(sig), r = (k.length - 1) >> 1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 3;
    for (let x = 0; x < W; x++) {
      let s0 = 0, s1 = 0, s2 = 0;
      const i0 = x < r ? -x : -r, i1 = x + r >= W ? W - 1 - x : r;
      for (let i = i0; i <= i1; i++) {
        const w = k[i + r], o = row + (x + i) * 3;
        s0 += w * L[o]; s1 += w * L[o + 1]; s2 += w * L[o + 2];
      }
      const o = row + x * 3;
      tmp[o] = s0; tmp[o + 1] = s1; tmp[o + 2] = s2;
    }
  }
  for (let y = 0; y < H; y++) {
    const j0 = y < r ? -y : -r, j1 = y + r >= H ? H - 1 - y : r;
    for (let x = 0; x < W; x++) {
      let s0 = 0, s1 = 0, s2 = 0;
      for (let j = j0; j <= j1; j++) {
        const w = k[j + r], o = ((y + j) * W + x) * 3;
        s0 += w * tmp[o]; s1 += w * tmp[o + 1]; s2 += w * tmp[o + 2];
      }
      const o = (y * W + x) * 3;
      L[o] = s0; L[o + 1] = s1; L[o + 2] = s2;
    }
  }
}

const _nx = new Float32Array(NT), _ny = new Float32Array(NT), _am = new Float32Array(NT), _wa = [0, 0, 0], _ea = [0, 0, 0], _rc = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const buf = S.buf;
  // the wash, the outlines and the edge wander over the wheel on three slow sines of their own
  const hb = 1.6 * sin(TAU * S.rt / 89) + 1.1 * sin(TAU * S.rt / 137) + 0.6 * sin(TAU * S.rt / 53);
  const wa = turn([0.06, 0.065, 0.2], 0.55 * sin(TAU * S.rt / 89 + 1), _wa), ea = turn([0.6, 0.78, 0.95], hb, _ea);
  // the wash
  for (let p = 0; p < W * H; p++) { const v = S.wash[p], o = p * 3; buf[o] = wa[0] * v; buf[o + 1] = wa[1] * v; buf[o + 2] = wa[2] * v; }
  // two broad lights drift over the wash, each at its own pace and in its own turn of the wheel
  for (let q = 0; q < 2; q++) {
    const rt = S.rt, wf = S.wf;
    const gx = 32 + 30 * sin(0.17 * rt + 1.9 * q + wf[2 + q] * 0.4 * rt * 0.3), gy = 64 + 56 * sin(0.13 * rt * (1 + 0.5 * q) + 2.3 * q);
    const amp = 0.11 * (1 + 0.55 * sin(0.11 * rt + 3 * q)), sx = 1 / (2 * 22 * 22), sy = 1 / (2 * 30 * 30);
    turn([0.12, 0.2, 0.55], 0.9 * sin(0.07 * rt + 2 * q) + 0.5 * q, _rc);
    for (let x = 0; x < W; x++) { const d = x + 0.5 - gx; _nx[x] = exp(-d * d * sx); }
    for (let y = 0; y < H; y++) {
      const d = y + 0.5 - gy, ey = amp * exp(-d * d * sy);
      for (let x = 0; x < W; x++) { const v = ey * _nx[x], o = (y * W + x) * 3; buf[o] += _rc[0] * v; buf[o + 1] += _rc[1] * v; buf[o + 2] += _rc[2] * v; }
    }
  }
  // the outlines, thin first and blurred after, each in the colour of its own turn of the wheel,
  // and a far one is three thin lines side by side so that it is wider
  const ring = S.ring;
  ring.fill(0);
  for (const r of S.rings) {
    const off = r.age * SPEED, fade = sm(0, 5, off) * exp(-off / 95);
    for (let k = 0; k < NT; k++) _am[k] = max(0.05, r.a0 * (1 + r.m1 * cos(TH[k] - r.p1) + r.m2 * cos(2 * TH[k] - r.p2)));
    turn([0.26, 0.42, 0.82], hb + r.h, _rc);
    const amp = 1.75 * fade * 1.6, wide = off > 24 ? 0.04 * off : 0, n = wide > 0 ? 3 : 1;
    for (let q = 0; q < n; q++) {
      const o2 = off + (q - (n - 1) / 2) * wide, w = n === 1 ? 1 : q === 1 ? 0.6 : 0.4;
      for (let k = 0; k < NT; k++) { _nx[k] = o2 * TC[k]; _ny[k] = -o2 * TS[k]; }
      thin(ring, r.x, r.y, NT, _nx, _ny, amp * w, _am, _rc);
    }
  }
  blur(ring, S.tmp3, 1.3);
  for (let p = 0; p < W * H * 3; p++) buf[p] += ring[p];
  // the fill: grid to LED, bilinear, two passes of blur and a wider one for the bloom
  const { gr, gg, gb, tr, tg, tb, wr, wg, wb } = S;
  blur121(gr, tr); blur121(gg, tg); blur121(gb, tb);
  blur121(gr, tr); blur121(gg, tg); blur121(gb, tb);
  wr.set(gr); wg.set(gg); wb.set(gb);
  for (let n = 0; n < 3; n++) { blur121(wr, tr); blur121(wg, tg); blur121(wb, tb); }
  const mass = NS * 4 / S.area, gain = 0.25 / (mass * 0.62), bloom = 0.14 / (mass * 0.62);
  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) * 0.5 - 0.5, iy = cl(floor(gy), 0, GY - 2), fy = cl(gy - iy, 0, 1);
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) * 0.5 - 0.5, ix = cl(floor(gx), 0, GX - 2), fx = cl(gx - ix, 0, 1);
      const o = iy * GX + ix, k00 = (1 - fx) * (1 - fy), k10 = fx * (1 - fy), k01 = (1 - fx) * fy, k11 = fx * fy;
      let a = gr[o] * k00 + gr[o + 1] * k10 + gr[o + GX] * k01 + gr[o + GX + 1] * k11;
      let b = gg[o] * k00 + gg[o + 1] * k10 + gg[o + GX] * k01 + gg[o + GX + 1] * k11;
      let c = gb[o] * k00 + gb[o + 1] * k10 + gb[o + GX] * k01 + gb[o + GX + 1] * k11;
      // the mixture of three colours drifts to grey in the middle: push it back out
      const mm = (a + b + c) / 3;
      a = max(0, mm + SAT * (a - mm)); b = max(0, mm + SAT * (b - mm)); c = max(0, mm + SAT * (c - mm));
      const wa = wr[o] * k00 + wr[o + 1] * k10 + wr[o + GX] * k01 + wr[o + GX + 1] * k11;
      const wbv = wg[o] * k00 + wg[o + 1] * k10 + wg[o + GX] * k01 + wg[o + GX + 1] * k11;
      const wc = wb[o] * k00 + wb[o + 1] * k10 + wb[o + GX] * k01 + wb[o + GX + 1] * k11;
      const p = (y * W + x) * 3;
      buf[p] += gain * a + bloom * wa; buf[p + 1] += gain * b + bloom * wbv; buf[p + 2] += gain * c + bloom * wc;
    }
  }
  // the edge and its bloom, then the inner curves
  const edge = S.edge;
  edge.fill(0);
  line(edge, S.bx, S.by, NT, 1.0, 1.0, 0);
  for (let p = 0; p < W * H; p++) {
    const v = edge[p], o = p * 3;
    buf[o] += ea[0] * v; buf[o + 1] += ea[1] * v; buf[o + 2] += ea[2] * v;
  }
  const ic = S.edge;
  ic.fill(0);
  line(ic, S.ix, S.iy, NT / 2, 0.95, 0.9, 9);
  for (let p = 0; p < W * H; p++) {
    const v = ic[p], o = p * 3;
    buf[o] += 1.0 * v; buf[o + 1] += 0.9 * v; buf[o + 2] += 0.95 * v;
  }
  // the eigenvalues
  const e = S.tmp;
  e.fill(0);
  for (let k = 0; k < 3; k++) {
    const al = (1 + S.st) / 2, be = (1 - S.st) / 2, zr = S.lr[k], zi = S.li[k];
    const x = 32 + S.sc * (al * zr + be * (S.c2 * zr + S.s2 * zi) - S.cx), y = 64 - S.sc * (al * zi + be * (S.s2 * zr - S.c2 * zi) - S.cy);
    dot(e, x, y, 1.25, 0.95);
  }
  for (let p = 0; p < W * H; p++) {
    const v = e[p], o = p * 3;
    buf[o] += 1.0 * v; buf[o + 1] += 0.97 * v; buf[o + 2] += 0.9 * v;
  }
  // tone map, hue about the grey axis, out
  const ang = S.hue * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const tm = (v) => (v < 0.6 ? v : 0.6 + 0.4 * (1 - exp(-(v - 0.6) / 0.4)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    const mm = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mm > 0.6) { const f = tm(mm) / mm; r *= f; g *= f; b *= f; }
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
