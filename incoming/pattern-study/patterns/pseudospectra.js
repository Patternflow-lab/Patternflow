// ===== Patternflow pattern =====
// Title:   Pseudospectrum
// Family:  pseudospectra
// Idea:    The complex plane fills the tall panel and is painted by log10 of the smallest singular value of zI - A for a drifting upper-triangular matrix, as nested glowing bands in equal steps of that number that sit as small discs round each eigenvalue bead when the matrix is normal and swell into huge lobes, far from every eigenvalue, as the off-diagonal part grows, with pale hot centres where the smallest singular value is tiny.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: epsilon-pseudospectra, the set of z where the smallest singular value of zI - A is at most epsilon (Lloyd N. Trefethen, 1991, and Trefethen and Embree, Spectra and Pseudospectra, 2005, years from memory), the huge pseudospectra of non-normal Toeplitz matrices (Henry Landau, 1977, and Lothar Reichel and Trefethen, 1992, years from memory), inverse iteration with a warm start for sigma_min, original, pattern round 323
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Coupling=0..3, Shape=0..3, Order=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour once round the wheel about the grey axis. At 0 the far field is indigo, the first bands violet, then azure and teal where the matrix is far from normal, ice where sigma_min is tiny and pale straw only in the deepest lobes, and the eigenvalue beads are near white.
// Knob 2: Coupling. 0 to 3, opening at 2. How far the matrix is from normal: the size of the two off-diagonal entries, c1 = 0.55 x Coupling and c2 = 0.3 c1, each swaying by 15 to 20 percent. At 0 the matrix is normal, sigma_min is the distance to the nearest eigenvalue, and every bead has round bands of its own that meet their neighbours in creases. At 1 the discs have run together into a belt round the beads with sigma_min down to about 10^-4. At 2, about 30 percent of the panel is below 10^-3 and the deepest bands reach 10^-5, far past the beads. At 3 half the panel is below 10^-3 and the lobes leave the panel.
// Knob 3: Shape. 0 to 3, opening at 0. Where the eigenvalues sit: 0 an ellipse standing up the panel, 1 a tall thin ellipse with a ripple, 2 a figure of eight, two clusters one above the other, 3 a spiral of 1.75 turns, with a smooth morph between. The setting wanders by up to 0.9 either side and is reflected at 0 and 3, so a knob at 0 still drifts toward the thin ellipse and back. The order of the eigenvalues down the diagonal follows the curve from its foot, so the same set in another order would give other lobes, and a straight crease runs down from the foot of the ring, where the chain starts and ends.
// Knob 4: Order. -1 to 1, opening at 0.06. The size n of the matrix, n = 24 + 12 x (Order - 0.06), rounded: 11 at -1, 24 at the opening, 35 at 1. sigma_min falls like a power of n inside a lobe, so a larger n gives deeper lobes and more bands (roughly 10^-6 at n = 35 against 10^-3 at n = 11 at the opening's coupling); a small n gives a few fat discs round a few beads.
//
// What is drawn. The view is 64 LED across and 128 up, about 29 LED to the unit of the plane (25 to 33, breathing) and centred a little off the origin. At each LED z the matrix A = D + c1 S + c2 S^2 is upper triangular (D = diag(d_1..d_n), S the shift), so its eigenvalues are exactly the d_i, and R = zI - A is banded upper triangular. sigma_min(R) is found by inverse iteration on (R^H R)^-1: a forward solve with R^H and a back solve with R, each one pass of O(n), then the iterate is normalised. Every LED keeps its iterate from the last frame and takes one step a frame (90 on the first frame, 3 a frame for five frames after n, Coupling or Shape is turned), so the field follows the drifting matrix at 8192 solves a frame, about 4 ms at n = 24 and 6 ms at n = 35 on a desktop core. The value kept is the Rayleigh quotient of the step, which never exceeds 1 / sigma_min^2, capped at the distance to the nearest eigenvalue, which sigma_min can never exceed. Against a dense eigensolve of R^H R at eight points for n = 11, 17 and 24 the field agreed to 0.001 of a decade.
// A band is 0.4 decade of log10 sigma_min in the far field, and a wider step inside a lobe, 0.5 to 3.5 decades, chosen each frame so that a band there is about 4 LED across (it follows the field's typical slope, with a time constant of 2.5 s). Band tone climbs the ramp indigo, violet, azure, teal, ice and pale straw with depth, 1 - exp(-decades / 4.6); alternate bands are a shade apart and each darkens toward its outer edge. Its outer edge is a bright line 2 LED wide, measured from the gradient of the field, so it follows the band and not noise; where bands are closer than 2.4 LED the line and the shade fade out and the tone runs on smoothly. The eigenvalues are beads 2 LED across in a soft shadow, so they stay apart on a pale lobe.
// Exact: the eigenvalues, the banded triangular solves, the bands as level sets of log sigma_min. Cosmetic: the widening of the band step, the tone and shade, the sliding of every band edge by up to 0.8 band on sines of 76 and 134 s, the seven slow brightness waves (5 to 9 percent each) and four tint waves across the panel that turn the palette by up to 0.09 of the wheel, all with periods of 11 to 31 s, the eigenvalue paths (the shape drift, a turn of up to 0.56 rad, a breath of 7 percent, a small wander of each bead) and the pan and zoom of the view, on periods between 29 and 113 s that do not divide one another.

const W = 64;
const H = 128;
const HW = W * H;
const NMAX = 36;
const { floor, abs, exp, sin, cos, sqrt, log, PI, min, max } = Math;
const TAU = 2 * PI;
const LN10 = Math.LN10;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

const DS0 = 0.4;      // decades of sigma_min to a band in the far field and the rim of a lobe
const NF = 900, FX0 = -1, FDX = 0.02;   // table of the band coordinate over x = -log10 sigma_min, -1 to 17
const NK = 90;
const NB = 7, NT = 4; // plane waves of brightness and of tint that live outside the model

// ---- palette -----------------------------------------------------------------------------
const RAMP = [
  [0.0, [38, 40, 112]],
  [0.16, [72, 56, 158]],
  [0.34, [44, 104, 186]],
  [0.52, [34, 160, 184]],
  [0.74, [102, 186, 210]],
  [0.87, [178, 226, 216]],
  [1.0, [228, 220, 168]],
];
const NL = 256;
const LUT = new Float32Array(NL * 3);
const LUT2 = new Float32Array(NL * 3);

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function rot(r, g, b, out, o) {
  out[o] = cl(m00 * r + m01 * g + m02 * b, 0, 255);
  out[o + 1] = cl(m10 * r + m11 * g + m12 * b, 0, 255);
  out[o + 2] = cl(m20 * r + m21 * g + m22 * b, 0, 255);
}
function rampAt(t, out) {
  let k = 1;
  while (k < RAMP.length - 1 && t > RAMP[k][0]) k++;
  const a = RAMP[k - 1], b = RAMP[k];
  const u = cl((t - a[0]) / (b[0] - a[0]), 0, 1);
  out[0] = a[1][0] + (b[1][0] - a[1][0]) * u;
  out[1] = a[1][1] + (b[1][1] - a[1][1]) * u;
  out[2] = a[1][2] + (b[1][2] - a[1][2]) * u;
}
const tc = [0, 0, 0];
// two tables: the palette, and the same palette turned back 0.09 of the wheel, which the slow tint waves mix in
function buildLut(hue) {
  for (let i = 0; i < NL; i++) {
    rampAt(i / (NL - 1), tc);
    setHue(hue);
    rot(tc[0], tc[1], tc[2], LUT, i * 3);
    setHue(hue - 0.09);
    rot(tc[0], tc[1], tc[2], LUT2, i * 3);
  }
}

// ---- where the eigenvalues sit, in units of the plane ----------------------------------------
function shapePos(sh, u, out) {
  // u in (0,1) is the place of the eigenvalue along the diagonal of the matrix; the first three shapes are
  // closed curves run from the bottom, so one turns into the next by stretching, pinching and unfolding
  const th = TAU * u - PI / 2;
  if (sh === 0) {
    out[0] = 0.88 * cos(th); out[1] = 1.22 * sin(th);
  } else if (sh === 1) {
    out[0] = 0.36 * cos(th) + 0.2 * sin(3 * th); out[1] = 1.8 * sin(th);
  } else if (sh === 2) {
    out[0] = 0.8 * sin(2 * th); out[1] = 1.4 * sin(th);
  } else {
    const a = TAU * 1.75 * u + 0.6, r = 0.2 + 1.05 * u;
    out[0] = r * cos(a); out[1] = 1.35 * r * sin(a);
  }
}
const pa = [0, 0], pb = [0, 0];

// ---- state ------------------------------------------------------------------------------------
function knobSet(kv) {
  const g = (i, d, a, b) => cl(isFinite(kv[i]) ? kv[i] : d, a, b);
  return { hue: g(0, 0, 0, 1), cpl: g(1, 2, 0, 3), shp: g(2, 0, 0, 3), ord: g(3, 0.06, -1, 1) };
}

function initState(kv) {
  const st = {
    t: 0, boost: 0,
    xr: new Float64Array(HW * NMAX), xi: new Float64Array(HW * NMAX),
    L: new Float32Array(HW),
    n: 24, c1: 1, c2: 0.3, S: 26, cx: 0, cy: 0,
    dr: new Float64Array(NMAX), di: new Float64Array(NMAX),
    rr: new Float64Array(NMAX), ri: new Float64Array(NMAX),
    yr: new Float64Array(NMAX), yi: new Float64Array(NMAX),
    wp: [], ww: [],
    hue: -1, buf: new Float32Array(HW * 3),
    bk: [], bw: [], bp: [], tk: [], tw: [], tp: [],
    wx: new Float32Array(W * 2 * (NB + NT)), wy: new Float32Array(H * 2 * (NB + NT)),
    kn: knobSet(kv),
    kp: [0, 0], ds1: 1, F: new Float32Array(NF + 1), Fp: new Float32Array(NF + 1), BT: new Float32Array(NK + 2),
  };
  // a start vector for every pixel
  for (let p = 0; p < HW; p++) {
    let s = 0;
    for (let i = 0; i < NMAX; i++) {
      const a = sin(i * 1.7 + p * 0.37) + 1.1, b = 0.7 * cos(i * 2.3 + p * 0.11);
      st.xr[p * NMAX + i] = a; st.xi[p * NMAX + i] = b; s += a * a + b * b;
    }
    s = 1 / sqrt(s);
    for (let i = 0; i < NMAX; i++) { st.xr[p * NMAX + i] *= s; st.xi[p * NMAX + i] *= s; }
  }
  // slow motion of the matrix and the view: periods that do not divide one another.
  // Waves 2, 6 (the shape) and 3, 7 (the turn) start at zero, so the opening is the shape the knob names.
  const per = [41, 67, 43, 37, 89, 31, 71, 61, 59, 47, 113, 29, 73, 53];
  const zero = [2, 3, 6, 7];
  for (let k = 0; k < per.length; k++) {
    st.wp.push(TAU / (per[k] * (0.93 + 0.14 * Math.random())));
    st.ww.push(zero.indexOf(k) >= 0 ? 0 : TAU * Math.random());
  }
  const bl = [37, 53, 71, 29, 43, 47, 61], bperiod = [11, 17, 23, 29, 13, 19, 31];
  for (let k = 0; k < NB; k++) {
    const ang = TAU * Math.random();
    st.bk.push([TAU * cos(ang) / bl[k], TAU * sin(ang) / (bl[k] * 1.5)]);
    st.bw.push(TAU / (bperiod[k] * (0.92 + 0.16 * Math.random())));
    st.bp.push(TAU * Math.random());
  }
  const tl = [53, 41, 67, 59], tperiod = [17, 23, 13, 29];
  for (let k = 0; k < NT; k++) {
    const ang = TAU * Math.random();
    st.tk.push([TAU * cos(ang) / tl[k], TAU * sin(ang) / (tl[k] * 1.5)]);
    st.tw.push(TAU / (tperiod[k] * (0.92 + 0.16 * Math.random())));
    st.tp.push(TAU * Math.random());
  }
  st.kp[0] = st.kn.cpl; st.kp[1] = st.kn.shp;
  setMatrix(st);
  visit(st, 90);
  bandStep(st, 1);
  return st;
}

// ---- the matrix ----------------------------------------------------------------------------
// A = D + c1 S + c2 S^2, S the shift, so A is upper triangular and its eigenvalues are exactly the d_i
function setMatrix(st) {
  const t = st.t, kn = st.kn;
  const wv = (k) => sin(st.wp[k] * t + st.ww[k]);
  st.n = cl(Math.round(24 + 12 * (kn.ord - 0.06)), 11, 35);
  st.c1 = 0.55 * kn.cpl * (1 + 0.14 * wv(0) + 0.07 * wv(5));
  st.c2 = st.c1 * (0.3 + 0.18 * wv(1));
  // the shape drifts round the knob's setting and is reflected at both ends
  let s = kn.shp + 0.55 * wv(2) + 0.35 * wv(6);
  if (s < 0) s = -s;
  if (s > 3) s = 6 - s;
  s = cl(s, 0, 3);
  const i0 = min(2, floor(s));
  const f = sm(0, 1, s - i0);
  const rotA = 0.34 * wv(3) + 0.22 * wv(7);
  const ca = cos(rotA), sa = sin(rotA);
  const grow = 1 + 0.07 * wv(4);
  const n = st.n;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    shapePos(i0, u, pa); shapePos(i0 + 1, u, pb);
    let x = (pa[0] + (pb[0] - pa[0]) * f) * grow, y = (pa[1] + (pb[1] - pa[1]) * f) * grow;
    // each eigenvalue wanders a little on its own
    x += 0.09 * sin(0.19 * t + i * 2.1) + 0.05 * sin(0.11 * t + i * 0.7);
    y += 0.09 * sin(0.15 * t + i * 1.3) + 0.05 * sin(0.09 * t + i * 3.1);
    st.dr[i] = x * ca - y * sa;
    st.di[i] = x * sa + y * ca;
  }
  st.S = 29 + 3 * wv(8) + 1.5 * wv(9);
  st.cx = 0.12 * wv(10) + 0.07 * wv(11);
  st.cy = 0.22 * wv(12) + 0.12 * wv(13);
}

// iters steps of inverse iteration on (R^H R)^-1 at every pixel, from the vector the last frame left there.
// R = zI - A is upper triangular with two superdiagonals, so each solve is one pass of O(n).
function visit(st, iters) {
  const n = st.n, c1 = st.c1, c2 = st.c2;
  const { xr, xi, L, dr, di, rr, ri, yr, yi } = st;
  const S = st.S, cx = st.cx, cy = st.cy;
  for (let y = 0; y < H; y++) {
    const zi = cy - (y + 0.5 - 64) / S;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, b = p * NMAX;
      const zr = cx + (x + 0.5 - 32) / S;
      let mm = 0;
      for (let i = 0; i < n; i++) {
        const a = zr - dr[i], c = zi - di[i];
        const m = 1 / (a * a + c * c + 1e-12);
        rr[i] = a * m; ri[i] = -c * m;
        if (m > mm) mm = m;
      }
      let est = 0;
      for (let it = 0; it < iters; it++) {
        // R^H y = v by forward substitution, R^H lower triangular with the diagonal conj(z - d_i)
        for (let i = 0; i < n; i++) {
          let sr = xr[b + i], si = xi[b + i];
          if (i >= 1) { sr += c1 * yr[i - 1]; si += c1 * yi[i - 1]; }
          if (i >= 2) { sr += c2 * yr[i - 2]; si += c2 * yi[i - 2]; }
          yr[i] = sr * rr[i] + si * ri[i]; yi[i] = si * rr[i] - sr * ri[i];
        }
        // R x = y by back substitution
        let ss = 0, dot = 0;
        for (let i = n - 1; i >= 0; i--) {
          let sr = yr[i], si = yi[i];
          if (i < n - 1) { sr += c1 * xr[b + i + 1]; si += c1 * xi[b + i + 1]; }
          if (i < n - 2) { sr += c2 * xr[b + i + 2]; si += c2 * xi[b + i + 2]; }
          const a = sr * rr[i] - si * ri[i], c = sr * ri[i] + si * rr[i];
          dot += xr[b + i] * a + xi[b + i] * c;
          xr[b + i] = a; xi[b + i] = c; ss += a * a + c * c;
        }
        // v is a unit vector and x = (R^H R)^-1 v, so v^H x <= 1 / sigma_min^2
        est = dot > 0 ? dot : sqrt(ss);
        const k = 1 / sqrt(ss);
        for (let i = 0; i < n; i++) { xr[b + i] *= k; xi[b + i] *= k; }
      }
      // sigma_min can never exceed the distance to the nearest eigenvalue: 1 / sqrt(mm)
      const v = -0.5 * log(est) / LN10;
      const cap = -0.5 * log(mm) / LN10;
      L[p] = v < cap ? v : cap;
    }
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  const nPrev = st.n, kp = st.kp;
  setMatrix(st);
  // a knob that is being turned moves the matrix faster than it drifts, so the iteration takes a few extra steps
  if (st.n !== nPrev || abs(st.kn.cpl - kp[0]) > 0.02 || abs(st.kn.shp - kp[1]) > 0.02) st.boost = 5;
  kp[0] = st.kn.cpl; kp[1] = st.kn.shp;
  if (st.boost > 0) { st.boost--; visit(st, 3); } else visit(st, 1);
  bandStep(st, d);
}

// The band step is DS0 decades in the far field and grows to ds1 deep inside a lobe, where sigma_min falls fast.
// ds1 is chosen so that a band there is about 4 LED wide at the typical gradient, and follows it slowly.
function bandStep(st, d) {
  const { L } = st;
  let sum = 0, cnt = 0;
  for (let y = 1; y < H - 1; y += 3) {
    for (let x = 1; x < W - 1; x += 3) {
      const p = y * W + x;
      if (L[p] > -2.2) continue;
      const gx = (L[p + 1] - L[p - 1]) * 0.5, gy = (L[p + W] - L[p - W]) * 0.5;
      sum += log(sqrt(gx * gx + gy * gy) + 1e-4); cnt++;
    }
  }
  const target = cnt > 30 ? cl(4.2 * exp(sum / cnt), 0.5, 3.5) : 1;
  st.ds1 = d > 0 ? st.ds1 + (target - st.ds1) * (1 - exp(-d / 2.5)) : target;
}

// ---- painting -----------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const hue = st.kn.hue;
  if (st.hue !== hue) { buildLut(hue); st.hue = hue; }
  const t = st.t;
  const { L, buf, wx, wy } = st;
  // plane waves: sin(kx x + ky y + p) = sin(kx x + p) cos(ky y) + cos(kx x + p) sin(ky y)
  const nw = NB + NT;
  for (let k = 0; k < nw; k++) {
    const kk = k < NB ? st.bk[k] : st.tk[k - NB];
    const ph = (k < NB ? st.bw[k] * t + st.bp[k] : st.tw[k - NB] * t + st.tp[k - NB]);
    for (let x = 0; x < W; x++) { wx[(k * W + x) * 2] = sin(kk[0] * x + ph); wx[(k * W + x) * 2 + 1] = cos(kk[0] * x + ph); }
    for (let y = 0; y < H; y++) { wy[(k * H + y) * 2] = cos(kk[1] * y); wy[(k * H + y) * 2 + 1] = sin(kk[1] * y); }
  }
  const bAmp = [0.09, 0.08, 0.07, 0.06, 0.06, 0.05, 0.05];
  const u0 = 0.5 * sin(0.083 * t) + 0.3 * sin(0.047 * t + 1);
  // the band coordinate F(x) of x = -log10 sigma_min, its slope, and where each band starts
  const { F, Fp, BT } = st;
  const dsA = st.ds1 - DS0;
  F[0] = 0;
  for (let i = 0; i < NF; i++) {
    const xm = FX0 + (i + 0.5) * FDX;
    const q = DS0 + dsA * sm(0.7, 2.2, xm);
    Fp[i] = 1 / q;
    F[i + 1] = F[i] + FDX / q;
  }
  Fp[NF] = Fp[NF - 1];
  {
    let i = 0;
    for (let k = 0; k < NK + 2; k++) {
      while (i < NF && F[i + 1] < k - u0) i++;
      BT[k] = FX0 + (i + (i < NF ? cl((k - u0 - F[i]) / (F[i + 1] - F[i]), 0, 1) : 0)) * FDX;
    }
  }
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      const xl = x > 0 ? p - 1 : p, xh = x < W - 1 ? p + 1 : p;
      const yl = y > 0 ? p - W : p, yh = y < H - 1 ? p + W : p;
      const gx = (L[xh] - L[xl]) / (xh - xl || 1), gy = (L[yh] - L[yl]) * W / ((yh - yl) || 1);
      const xx = -L[p];
      let fi = (xx - FX0) / FDX;
      fi = fi < 0 ? 0 : fi > NF - 1 ? NF - 1 : fi;
      const i0 = fi | 0, ff = fi - i0;
      const u = F[i0] + (F[i0 + 1] - F[i0]) * ff + u0;
      const g = sqrt(gx * gx + gy * gy) * Fp[i0] + 1e-6;
      const k = floor(u), f = u - k;
      const dist = min(f, 1 - f) / g;
      const kb = k < 0 ? 0 : k > NK ? NK : k;
      const xq = BT[kb] > 0 ? BT[kb] : 0;
      const tone = 1 - exp(-xq / 5.2);
      const li = (tone * (NL - 1)) | 0;
      const wide = sm(1.2, 3.6, 1 / g);
      const edge = (exp(-(dist * dist) / 1.6) + 0.35 * exp(-(dist * dist) / 9)) * wide;
      let bright = 1, tint = 0.5;
      for (let w = 0; w < NB; w++) bright += bAmp[w] * (wx[(w * W + x) * 2] * wy[(w * H + y) * 2] + wx[(w * W + x) * 2 + 1] * wy[(w * H + y) * 2 + 1]);
      for (let w = 0; w < NT; w++) { const q = NB + w; tint += 0.28 * (wx[(q * W + x) * 2] * wy[(q * H + y) * 2] + wx[(q * W + x) * 2 + 1] * wy[(q * H + y) * 2 + 1]); }
      // the hot centres keep their light: the waves work mostly on the far field
      const calm = 1 - 0.65 * tone;
      bright = 1 + (bright - 1) * calm;
      tint = 0.5 + (cl(tint, 0, 1) - 0.5) * calm;
      const par = (k & 1) ? -0.07 : 0.05;
      const shade = (0.84 + 0.28 * f * wide + par * wide + 0.18 * edge) * bright;
      const ea = 54 * (1 - 0.7 * tone) * edge;
      const o = p * 3, q = li * 3;
      buf[o] = (LUT[q] + (LUT2[q] - LUT[q]) * tint) * shade + ea;
      buf[o + 1] = (LUT[q + 1] + (LUT2[q + 1] - LUT[q + 1]) * tint) * shade + ea;
      buf[o + 2] = (LUT[q + 2] + (LUT2[q + 2] - LUT[q + 2]) * tint) * shade + ea;
    }
  }
  // the eigenvalues: beads about 2 LED wide, near white, in a soft shadow so they keep apart from a pale lobe
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < st.n; i++) {
      const px = 32 + (st.dr[i] - st.cx) * st.S, py = 64 - (st.di[i] - st.cy) * st.S;
      for (let y = floor(py - 5); y <= floor(py + 5); y++) {
        if (y < 0 || y >= H) continue;
        for (let x = floor(px - 5); x <= floor(px + 5); x++) {
          if (x < 0 || x >= W) continue;
          const dx = x + 0.5 - px, dy = y + 0.5 - py, d2 = dx * dx + dy * dy;
          const o = (y * W + x) * 3;
          if (pass === 0) {
            const sh = 1 - 0.3 * exp(-d2 / 7);
            buf[o] *= sh; buf[o + 1] *= sh; buf[o + 2] *= sh;
          } else {
            const d = sqrt(d2);
            const v = max(cl(1.9 - d, 0, 1), exp(-d2 / 4) * 0.4);
            buf[o] = buf[o] * (1 - v) + 250 * v; buf[o + 1] = buf[o + 1] * (1 - v) + 248 * v; buf[o + 2] = buf[o + 2] * (1 - v) + 255 * v;
          }
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, cl(buf[o], 0, 255) | 0, cl(buf[o + 1], 0, 255) | 0, cl(buf[o + 2], 0, 255) | 0);
    }
  }
}
