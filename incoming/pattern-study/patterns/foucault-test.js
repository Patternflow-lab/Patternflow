// ===== Patternflow pattern =====
// Title:   Foucault Test
// Family:  knifeedge
// Idea:    Two telescope mirrors stand one above the other under one lamp and show the same few wavelengths of surface error in two ways: the upper one through a knife edge at the focus, where the error appears as lit and shaded relief and the whole mirror goes dark at once when the knife crosses the focus, the lower one through a grating, where the same error bends the dark bars.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the knife-edge test (Leon Foucault, 1859) and the Ronchi test (Vasco Ronchi, 1923) for telescope mirrors; names and years from memory; the wavefront terms, the shared stage and the picture are original, pattern round 282
// Round:   282
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Sweep=0.4..3, Error=-1..1, Rulings=-1..1
//
// Knob 1: Hue. Turns the lamp once round the wheel: warm white shading to amber at 0, then green, blue and rose, back at 1.
// Knob 2: Sweep. 0.4 to 3, opening at 2. How far and how fast the knife stage runs along the axis through the focus: the stage travels 0.17 at 0.4, 0.36 at the opening and 0.48 at 3 (mirror radius per unit of focus offset), and one there-and-back takes 203 s at 0.4, 56 s at the opening and 40 s at 3.
// Knob 3: Error. -1 to 1, opening at 0. How rough the mirror is: the surface error is scaled by 0.5 at -1 (nearly perfect, the knife darkens it almost in one stroke and the bars stay nearly straight), 1.1 at the opening and 2.4 at 1 (rippled and ridged, bars that fold into one another).
// Knob 4: Rulings. -1 to 1, opening at 0.06. How many dark bars the grating throws across the lower mirror: 3 at -1, 6.2 at the opening, 9 at 1.
//
// The model. A point lamp at the mirror's centre of curvature is imaged back onto itself by a spherical mirror, and a flaw in the surface sends each ray a little off the focus, in
// proportion to the slope of the surface error W there, so at the knife plane a ray from pupil point (x, y) lands at u = G (cos a dW/dx + sin a dW/dy) + d (x cos a + y sin a). G scales the error,
// a is the angle of the knife edge, and d is how far the knife stands in front of or behind the focus: a ray from the edge of the mirror is d out of line before it reaches the focus and d
// out the other way after it. A knife at lateral position k lets a ray through where u is below k, so the mirror point is lit by a soft step of (k - u) with a width s for the blur of
// diffraction. A perfect mirror has u = d x, so the dark comes in from one side and sweeps across, flat; at d = 0 the whole mirror goes bright or dark in one go as k crosses the
// focus; and with a flaw the step is shifted by its slope, so the knife turns height into shade, which is the shaded relief. The Ronchi test puts a grating of period p where the knife
// stood: a mirror point is dark when u / p falls in a dark bar, so the bars are contour lines of u, straight for a perfect mirror and bent where the surface is not. Both mirrors read the same W
// and the same angle, and the grating's stand is the knife's stand: its bars flow in and out with d and slide with k, as they do when a grating is racked through focus.
// Added for the picture, not in the model. The surface error W is made of five analytic terms: a turned-down edge (rho to the tenth, stronger on one side), one ring of zonal ridge or trough
// of Gaussian width that drifts in radius and changes sign, a trefoil of 120 degrees from a three-point mount, an astigmatism, and four travelling waves of 1 to 2.5 cycles across the mirror
// that stand for a thermal gradient; their amplitudes and angles wander on sines of 26 to 700 s that do not divide each other. The knife angle wanders by up to 2.1 rad either side, so the
// shading turns round the mirror and the relief swaps sides. The step width is fixed by eye, the bars' dark share wanders between 0.36 and 0.64, and one lamp gradient of up to 18 % lies
// across both glasses and swings round. A glass the knife has darkened keeps 12 % of its light, as scattered light does, and a dark bar keeps 9 %. The bars fade to grey where the surface
// would pack them closer than about 5 LED, so they are never a one-LED line. The lamp spill on the mirror cell follows the mirror's mean light. Nothing is stored: the picture is a function of time.

const W = 64, H = 128, MR = 29.5, CEN = 31.5, GN = 66, GC = GN * GN;
const { floor, sqrt, exp, sin, cos, atan2, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (v) => ((v = v < 0 ? 0 : v > 1 ? 1 : v), v * v * (3 - 2 * v));

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- constants
const PRE = 28;             // seconds of stage time run before the first frame
const SIG = 0.13;           // half width of the knife's soft step, in u
const PER = 0.50;           // grating period, in u
const FLOOR_K = 0.12;       // light left on a mirror the knife has darkened
const BAR_DARK = 0.09, BAR_LIT = 0.88;
const SPILL = 0.30, BG0 = 0.115, SPILL_R = 9;   // lamp spill on the cell: base and reach
const HB = 0.085;           // lamp hue at Hue = 0, amber
// four travelling waves of the thermal gradient: wavenumber (rad per mirror radius), direction, drift (rad/s), amplitude, wander
const WV = [
  { k: 3.1, th: 0.4, om: 0.18, am: 0.021, w: 0.0319, f: 0.6 },
  { k: 4.6, th: 1.95, om: -0.13, am: 0.017, w: 0.0211, f: 2.4 },
  { k: 6.2, th: 3.4, om: 0.10, am: 0.010, w: 0.0467, f: 4.1 },
  { k: 7.9, th: 5.05, om: -0.24, am: 0.006, w: 0.0143, f: 1.3 },
];

// ---- the static grid: one mirror, with a one-cell margin so slopes can be taken at its rim
const SX = new Float32Array(GC), SY = new Float32Array(GC);
const P10 = new Float32Array(GC), P10X = new Float32Array(GC), P10Y = new Float32Array(GC);
const T3A = new Float32Array(GC), T3B = new Float32Array(GC), A2A = new Float32Array(GC), A2B = new Float32Array(GC);
const RHO = new Float32Array(GC);
const WF = new Float32Array(GC), GA = new Float32Array(GC), KI = new Float32Array(GC), RI = new Float32Array(GC), PH = new Float32Array(GC);
let WI, QI, MI;
// ---- the static panel: which cell and region every LED belongs to
const REG = new Uint8Array(W * H), CELL = new Int32Array(W * H), PCOV = new Float32Array(W * H);
const EU = new Float32Array(W * H), EL = new Float32Array(W * H), RINGB = new Float32Array(W * H), VIGN = new Float32Array(W * H);
const LUTR = new Float32Array(256), LUTG = new Float32Array(256), LUTB = new Float32Array(256);
const tmp = [0, 0, 0];
const SA = [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)];
const CA = [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)];
const SB = [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)];
const CB = [new Float32Array(GN), new Float32Array(GN), new Float32Array(GN), new Float32Array(GN)];

function buildGrid() {
  const wl = [], pl = [], ml = [];
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const c = j * GN + i, dx = i - 1 - CEN, dy = j - 1 - CEN, dist = sqrt(dx * dx + dy * dy);
      const X = dx / MR, Y = dy / MR, r = dist / MR, r2 = r * r, r4 = r2 * r2, r10 = r4 * r4 * r2;
      SX[c] = X; SY[c] = Y; RHO[c] = r;
      P10[c] = r10; P10X[c] = r10 * X; P10Y[c] = r10 * Y;
      T3A[c] = X * X * X - 3 * X * Y * Y; T3B[c] = 3 * X * X * Y - Y * Y * Y;
      A2A[c] = X * X - Y * Y; A2B[c] = 2 * X * Y;
      const inner = i > 0 && i < GN - 1 && j > 0 && j < GN - 1;
      if (inner && dist < MR + 3.6) wl.push(c);
      if (inner && dist < MR + 2.0) pl.push(c);
      if (inner && dist < MR + 0.5) ml.push(c);
    }
  WI = Int32Array.from(wl);
  QI = Int32Array.from(pl);
  MI = Int32Array.from(ml);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, ly = y & 63;
      const dx = x - CEN, dy = ly - CEN, dist = sqrt(dx * dx + dy * dy);
      const du = sqrt(dx * dx + (y - CEN) * (y - CEN)), dl = sqrt(dx * dx + (y - 95.5) * (y - 95.5));
      CELL[p] = (ly + 1) * GN + (x + 1);
      EU[p] = exp(-max(0, du - MR) / SPILL_R);
      EL[p] = exp(-max(0, dl - MR) / SPILL_R);
      // the cell: a dim metal ring 2.2 LED wide, its inner edge in shadow, lit from the upper left
      const th = atan2(dy, dx), sheen = 0.5 + 0.5 * cos(th + 2.36);
      const lip = sm((dist - MR - 0.9) / 1.2);
      RINGB[p] = (0.10 + 0.20 * sheen) * (0.45 + 0.55 * lip);
      if (dist < MR + 0.5) { REG[p] = 2; PCOV[p] = min(1, MR + 0.5 - dist); }
      else if (dist < MR + 2.7) { REG[p] = 1; PCOV[p] = 0; }
      else { REG[p] = 0; PCOV[p] = 0; }
      // the lamp's falloff over the glass, a little darker toward the rim
      const r = dist / MR;
      VIGN[p] = 0.97 - 0.14 * r * r;
    }
}
buildGrid();

export function setup(params) {
  params.s = { k: null, t: 0, phi: 0, mu: 0.5, ml: 0.5 };
}

// the error field and the stage, at stage time t, as the numbers draw() needs
function stage(S) {
  const t = S.t, kv = S.k, M = S.M || (S.M = {});
  // surface error terms
  M.Ae = 0.040 * (1 + 0.30 * sin(0.0371 * t + 0.7));
  M.te = 0.6 + 0.9 * sin(0.0173 * t) + 0.6 * sin(0.0411 * t + 1.3);
  M.ate = 0.55;
  M.rz = 0.52 + 0.17 * sin(0.0293 * t + 2.1) + 0.07 * sin(0.0711 * t + 0.4);
  M.wz = 0.15 + 0.02 * sin(0.0517 * t + 4.0);
  M.Az = 0.017 * (0.65 * sin(0.0331 * t + 1.1) + 0.45 * sin(0.0127 * t + 3.3));
  M.At = 0.030 * (1 + 0.45 * sin(0.0419 * t + 5.2));
  const p3 = 0.5 + 0.3 * sin(0.0187 * t + 0.2);
  M.a3 = cos(3 * p3); M.b3 = sin(3 * p3);
  M.Aa = 0.030 * (0.55 * sin(0.0233 * t + 2.7) + 0.45 * sin(0.0091 * t + 0.9));
  const p2 = 0.8 + 0.5 * sin(0.0161 * t + 1.4);
  M.a2 = cos(2 * p2); M.b2 = sin(2 * p2);
  // knife and grating
  const k2 = kv[1], k3 = kv[2], k4 = kv[3];
  M.G = 0.5 * pow(4.8, (cl(k3, -1, 1) + 1) / 2);
  const alpha = 0.80 * sin(0.0419 * t + 0.3) + 0.70 * sin(0.0211 * t + 1.9) + 0.60 * sin(0.0463 * t + 4.4);
  M.ca = cos(alpha); M.sa = sin(alpha);
  const ad = (0.12 + 0.12 * k2) * (1 + 0.25 * sin(0.0211 * t + 2.2));
  M.d = 0.07 * sin(0.0373 * t + 0.9) + 0.04 * sin(0.0137 * t + 3.6) + ad * sin(S.phi);
  M.kn = -0.01 + 0.10 * sin(0.0731 * t + 0.5) + 0.05 * sin(0.0293 * t + 3.1);
  const nr = 6 + 3 * cl(k4, -1, 1);
  M.dR = nr * PER / 2 * (1 + 0.10 * sin(0.0337 * t + 1.7)) + 0.35 * M.d;
  M.sR = 1.3 * M.kn + 0.4 * sin(0.0271 * t + 2.6);
  M.ds = 0.5 + 0.09 * sin(0.0529 * t + 0.3) + 0.05 * sin(0.0197 * t + 2.0);
  const beta = 0.9 + 1.4 * sin(0.0313 * t + 0.8) + 0.9 * sin(0.0127 * t + 4.1);
  M.lx = 0.18 * cos(beta); M.ly = 0.18 * sin(beta);
  M.ll = 0.90 + 0.06 * sin(0.0173 * t + 2.9);
}

function lamp(k1) {
  for (let v = 0; v < 256; v++) {
    const I = v / 255, dk = 1 - I;
    hsv(HB + k1 - 0.03 * dk, 0.26 + 0.64 * pow(dk, 1.3), pow(I, 0.9), tmp);
    LUTR[v] = tmp[0] * 255; LUTG[v] = tmp[1] * 255; LUTB[v] = tmp[2] * 255;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  let first = false;
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    first = true;
  } else {
    const al = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  const adv = (h) => {
    S.t += h;
    // the stage runs through the focus at a rate the Sweep knob sets, with a wobble of its own
    const rate = pow(cl(S.k[1], 0.4, 3) / 2, 0.8) / 56 * (1 + 0.2 * sin(0.0521 * S.t + 1.0));
    S.phi += TAU * rate * h;
  };
  if (first) {
    S.t = 0; S.phi = 2.2;
    for (let i = 0; i < PRE * 10; i++) adv(0.1);
  } else adv(d);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  stage(S);
  const M = S.M, t = S.t;
  // pass 1: the surface error on the cells near the glass
  const asa = [];
  for (let m = 0; m < 4; m++) {
    const w = WV[m], am = w.am * (1 + 0.35 * sin(w.w * t + w.f)), th = w.th + 0.3 * sin(0.0173 * t + m * 1.7);
    const kx = w.k * cos(th), ky = w.k * sin(th), pp = w.om * t + w.f;
    asa.push(am);
    for (let g = 0; g < GN; g++) {
      const a = kx * (g - 1 - CEN) / MR + pp, b = ky * (g - 1 - CEN) / MR;
      SA[m][g] = sin(a); CA[m][g] = cos(a);
      SB[m][g] = sin(b); CB[m][g] = cos(b);
    }
  }
  const Ae = M.Ae, ca = cos(M.te), sa = sin(M.te), ae = M.ate;
  const rz = M.rz, iw2 = 1 / (2 * M.wz * M.wz), Az = M.Az, At = M.At, a3 = M.a3, b3 = M.b3, Aa = M.Aa, a2 = M.a2, b2 = M.b2;
  for (let n = 0; n < WI.length; n++) {
    const c = WI[n], gi = c % GN, gj = (c / GN) | 0;
    let w = -Ae * (P10[c] + ae * (ca * P10X[c] + sa * P10Y[c]));
    const dr = RHO[c] - rz;
    w += Az * exp(-dr * dr * iw2);
    w += At * (a3 * T3A[c] + b3 * T3B[c]) + Aa * (a2 * A2A[c] + b2 * A2B[c]);
    // the four waves: sin(a + b) = sin a cos b + cos a sin b, the two halves taken from the tables
    w += asa[0] * (SA[0][gi] * CB[0][gj] + CA[0][gi] * SB[0][gj]);
    w += asa[1] * (SA[1][gi] * CB[1][gj] + CA[1][gi] * SB[1][gj]);
    w += asa[2] * (SA[2][gi] * CB[2][gj] + CA[2][gi] * SB[2][gj]);
    w += asa[3] * (SA[3][gi] * CB[3][gj] + CA[3][gi] * SB[3][gj]);
    WF[c] = w;
  }
  // pass 2: slopes along the knife, then the knife's image and the grating's phase, one ring of cells wider than the glass so pass 3 can look at neighbours
  const G = M.G, kca = M.ca, ksa = M.sa, d = M.d, kn = M.kn, dR = M.dR, sR = M.sR, half = MR / 2;
  const iS = 1 / (2 * SIG), ds = M.ds;
  for (let n = 0; n < QI.length; n++) {
    const c = QI[n];
    const gx = (WF[c + 1] - WF[c - 1]) * half, gy = (WF[c + GN] - WF[c - GN]) * half;
    const ga = G * (kca * gx + ksa * gy), xa = kca * SX[c] + ksa * SY[c];
    GA[c] = ga;
    KI[c] = FLOOR_K + (1 - FLOOR_K) * sm((kn - (ga + d * xa)) * iS + 0.5);
    PH[c] = (ga + dR * xa + sR) / PER;
  }
  // pass 3: the grating's image, with its edges blurred where the bars would crowd
  let sumK = 0, sumR = 0;
  for (let n = 0; n < MI.length; n++) {
    const c = MI[n];
    const fx = (PH[c + 1] - PH[c - 1]) * 0.5, fy = (PH[c + GN] - PH[c - GN]) * 0.5, f = sqrt(fx * fx + fy * fy);
    const e = 0.07 + 0.55 * f;
    let ph = PH[c];
    ph -= floor(ph);
    const tri = abs(ph - 0.5);
    let prof = sm((tri - 0.5 * ds) / (2 * e) + 0.5);
    // finer than a 6 LED period and the bars begin to melt into their mean
    const melt = sm((f - 0.15) / 0.09);
    prof = prof + (0.5 - prof) * melt;
    RI[c] = BAR_DARK + (BAR_LIT - BAR_DARK) * prof;
    sumK += KI[c]; sumR += RI[c];
  }
  const al = 0.08;
  S.mu += (sumK / MI.length - S.mu) * al;
  S.ml += (sumR / MI.length - S.ml) * al;
  lamp(S.k[0]);
  const mu = S.mu, ml = S.ml;
  const ringGain = 0.55 + 0.6 * 0.5 * (mu + ml), lx = M.lx, ly = M.ly, ll = M.ll;
  for (let p = 0; p < W * H; p++) {
    const x = p & 63, y = p >> 6, reg = REG[p];
    let r, g, b;
    if (reg === 0) {
      const I = cl(BG0 + SPILL * (EU[p] * mu + EL[p] * ml), 0, 1) * 255;
      const v = I | 0;
      r = LUTR[v]; g = LUTG[v]; b = LUTB[v];
    } else {
      const ri = (cl(RINGB[p] * ringGain, 0, 1) * 255) | 0;
      r = LUTR[ri]; g = LUTG[ri]; b = LUTB[ri];
      if (reg === 2) {
        const c = CELL[p], I = (y < 64 ? KI[c] : RI[c]) * (VIGN[p] + 0.0 + lx * SX[c] + ly * SY[c]) * ll / 0.97, v = (cl(I, 0, 1) * 255) | 0, cv = PCOV[p];
        r += (LUTR[v] - r) * cv; g += (LUTG[v] - g) * cv; b += (LUTB[v] - b) * cv;
      }
    }
    display.setPixel(x, y, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
  }
}
