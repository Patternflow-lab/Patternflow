// ===== Patternflow pattern =====
// Title:   Casimir Plates
// Family:  casimir
// Idea:    Two thick lilac-steel plates lie across the middle of the tall panel and between them stand only the waves that fit the gap, a few bands with one hue per mode number whose count follows the gap and the cutoff and which drift sideways each at its own speed, while above and below the plates every wavelength is allowed and a dense pale speckle seethes, and the pull that follows from adding up the modes inside and outside, drawn as swept arrowheads of light streaming onto the plates, draws the sprung plates together until they snap shut, cling for a few seconds and are peeled apart again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: H. B. G. Casimir, "On the attraction between two perfectly conducting plates", Proc. K. Ned. Akad. Wet. 51 (1948), from memory; finite conductivity is Lifshitz (1956), the first measurements Sparnaay (1958) and Lamoreaux (1997), and the pull-in of a sprung plate is the stiction of MEMS switches, all from memory. Exact here: the zero-point energy of a scalar field between two plates in one space dimension, E(d) = 1/2 times the sum of w_n exp(-w_n / L) over w_n = n pi / d, minus the same sum for the free continuum (a Simpson integral), taken numerically at every cutoff L, and the force as the difference -(E(d + h) - E(d - h)) / 2h with h = 0.25 LED; the closed form -pi / (24 d^2) (hbar = c = 1) is never put in. Against it the sum is within 1.7 percent wherever the gap holds three modes (L d / pi >= 3), 0.6 percent from five and 0.23 percent from eight (0.4 percent at the opening knobs and a 25 LED gap), and it falls under it as the cutoff drops under the first mode: to 41 percent at 8 LED and L = 0.17. The plates are a damped spring (damping ratio 1.15) whose far end is lowered slowly, so the equilibrium folds away when the gap reaches two thirds of the rest gap and the plates collapse (saddle-node pull-in), the spring constant being the one at which that fold falls at the rest gap of knob 2, found from the sum at a cutoff of 1.6. The pattern's own: the cling and the peel, the stiffness and the times, the sideways flow of each band (a waveguide dispersion with an invented transverse wavelength), the band brightness (a sharper cutoff than the sum's), the speckle outside as 48 standing waves weighted as free space weights them, and the colours.
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gap=1..3, Cutoff=-1..1, Speed=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the plates are steel and lilac, the bands between them run from amber through green and cyan to violet by mode number, the speckle outside is pale lavender and the arrowheads are cream-amber.
// Knob 2: Gap. 1 to 3, opening at 2. The rest gap of the spring that holds the plates, 17 LED at 1, 25.5 at 2 and 34 at 3, and with it the range the gap travels: at 1 the plates close from about 23 LED to 8, at 3 from about 40 LED to 8, and the wider it is the more bands crowd between them.
// Knob 3: Cutoff. -1 to 1, opening at 0. The band limit, the plasma frequency of the plates: 0.17 per LED at -1, 0.75 at 0, 1.94 at +1. Low, the modes above it fade out of the gap until it holds one dim blob or nothing, the speckle outside slows to broad patches and the pull weakens; high, a 25 LED gap shows nine fine stripes and the speckle is close grained.
// Knob 4: Speed. -1 to 1, opening at 0.06. The pace of everything that moves, 3 to the power of the knob, a third at -1 and three times at +1: the bands drift, the speckle seethes, the plates close and the arrowheads stream that much faster or slower, and a snap comes every 73 s on average at -1, every 26 s at the opening and every 10 s at +1.

const W = 64, H = 128, NPX = W * H;
const { floor, abs, exp, sqrt, sin, cos, atan2, log, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const CY = 64;               // the middle row line of the panel
const PT = 5;                // plate thickness
const DC = 8;                // gap at contact
const DMAX = 46;             // widest gap
const CV = 6;                // the speed of light, in LED a second, for how fast the picture runs
const NM = 26;               // most bands between the plates
const MO = 48;               // standing waves standing in for the continuum outside
const KLO = 0.04, KHI = 1.4;
const LREF = 1.6;            // the cutoff the spring is set against
const G0 = 5, GS = 0.5, NG = 114;   // the force table, d = 5 to 61.5 LED
const WS = 3.7, W2 = WS * WS, ZETA = 1.15, PEEL = 8;
const LT = 36;               // how far an arrow flows before the plate takes it

// ---- the zero-point sum ---------------------------------------------------------
// Energy of the allowed modes, E = 1/2 sum of w_n exp(-w_n / L) with w_n = n pi / d, summed term by term.
function modeSum(d, L) {
  const eps = PI / (d * L), q = exp(-eps);
  const nmax = Math.ceil(34 / eps);
  let term = q, s = 0;
  for (let n = 1; n <= nmax; n++) {
    s += n * term;
    term *= q;
  }
  return 0.5 * (PI / d) * s;
}
// Energy of the same modes with no plates, per LED of length: the continuum integral of w exp(-w / L) dw over 2 pi, by Simpson.
function bulk(L) {
  const n = 2000, h = 40 / n;
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const x = i * h, f = x * exp(-x);
    s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f;
  }
  return (L * L / TAU) * (s * h / 3);
}
// The pull dE/dd (positive: the plates are drawn together) at the table's d values, from a difference of the sums.
function buildTable(L, out) {
  const rho = bulk(L), h = 0.25;
  for (let i = 0; i < NG; i++) {
    const d = G0 + GS * i;
    const e1 = modeSum(d + h, L) - rho * (d + h);
    const e0 = modeSum(d - h, L) - rho * (d - h);
    out[i] = (e1 - e0) / (2 * h);
  }
}
function pull(tab, d) {
  const u = (d - G0) / GS, i = floor(u);
  if (i < 0) return tab[0];
  if (i >= NG - 1) return tab[NG - 1];
  return tab[i] + (tab[i + 1] - tab[i]) * (u - i);
}
// The spring constant at which the equilibrium folds away when the far end is at d0: the line k (d0 - d) just touches the pull.
function springFor(tab, d0) {
  let k = 1e9;
  for (let i = 2; i < NG; i++) {
    const d = G0 + GS * i;
    if (d > d0 - 0.5) break;
    const v = tab[i] / (d0 - d);
    if (v < k) k = v;
  }
  return k;
}

// ---- colours --------------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  cr = k === 0 || k === 5 ? v : k === 1 ? q : k === 4 ? t : p;
  cg = k === 1 || k === 2 ? v : k === 0 ? t : k === 3 ? q : p;
  cb = k === 3 || k === 4 ? v : k === 2 ? t : k === 5 ? q : p;
}
function palette(P, h0) {
  P.hc = h0;
  for (let n = 0; n < NM; n++) {
    hsv(h0 + 0.08 + 0.12 * n, 0.56, 1);
    P.mc[n * 3] = cr; P.mc[n * 3 + 1] = cg; P.mc[n * 3 + 2] = cb;
  }
  hsv(h0 + 0.58, 0.30, 0.62); P.pa[0] = cr * 255; P.pa[1] = cg * 255; P.pa[2] = cb * 255;
  hsv(h0 + 0.74, 0.40, 1.0); P.pa[3] = cr * 255; P.pa[4] = cg * 255; P.pa[5] = cb * 255;
  hsv(h0 + 0.10, 0.42, 1); P.ch[0] = cr * 255; P.ch[1] = cg * 255; P.ch[2] = cb * 255;
  hsv(h0 + 0.66, 0.80, 0.2); P.fl[0] = cr; P.fl[1] = cg; P.fl[2] = cb;
  for (let i = 0; i < 64; i++) {
    hsv(h0 + 0.66 + 0.2 * (i / 63 - 0.5), 0.17, 1);
    P.oc[i * 3] = cr * 255; P.oc[i * 3 + 1] = cg * 255; P.oc[i * 3 + 2] = cb * 255;
  }
}

// ---- knobs ---------------------------------------------------------------------
function knobSet(kv) {
  const g = cl(kv[1], 1, 3), c = cl(kv[2], -1, 1), s = cl(kv[3], -1, 1);
  return {
    h0: cl(kv[0], 0, 1),
    d0: 17 + 8.5 * (g - 1),
    lam: c < 0 ? 0.75 * exp(1.5 * c) : 0.75 * exp(0.95 * c),
    ts: pow(3, s),
  };
}

export function setup(P) {
  P.ready = false;
  P.K = knobSet([0, 2, 0, 0.06]);
  P.buf = new Float32Array(NPX * 3);
  // the plates
  P.d = 30; P.v = 0; P.al = 1.3; P.mode = 0; P.tm = 0; P.stick = 2; P.rate = 0.018; P.k = 1;
  P.lamB = -1;
  P.att = new Float64Array(NG);
  P.attRef = new Float64Array(NG);
  buildTable(LREF, P.attRef);
  // the bands between the plates: phase, transverse wavenumber and a phase of their own
  P.th = new Float64Array(NM);
  P.ph = new Float64Array(NM);
  P.kap = new Float64Array(NM);
  for (let n = 0; n < NM; n++) {
    P.th[n] = Math.random() * TAU;
    P.ph[n] = Math.random() * TAU;
    P.kap[n] = TAU / (40 + 20 * sin(2.3 * n + 0.7));
  }
  P.xr = new Float32Array(NM * W);
  P.mw = new Float32Array(NM);
  P.mn = new Int32Array(NM);
  P.ay = new Float32Array(NM);
  // the speckle outside: MO standing waves with wavenumbers spread evenly in the logarithm
  P.ox = new Float32Array(MO * W);     // [x * MO + j]
  P.oy = new Float32Array(MO * H);     // [y * MO + j]
  P.ok = new Float64Array(MO);
  P.oth = new Float64Array(MO);
  P.oa2 = new Float64Array(MO);
  P.ou = new Float32Array(MO * W);
  P.ov = new Float32Array(MO * W);
  for (let j = 0; j < MO; j++) {
    const k = KLO * pow(KHI / KLO, (j + 0.5) / MO), ang = Math.random() * TAU;
    const kx = k * cos(ang), ky = k * sin(ang);
    const px = Math.random() * TAU, py = Math.random() * TAU;
    P.ok[j] = k;
    P.oth[j] = Math.random() * TAU;
    for (let x = 0; x < W; x++) P.ox[x * MO + j] = cos(kx * x + px);
    for (let y = 0; y < H; y++) P.oy[y * MO + j] = cos(ky * y + py);
  }
  P.onorm = 1;
  // arrows: three a side, each with a place across the panel and a phase along its run
  P.cp = new Float64Array(6);
  P.cx = new Float64Array(6);
  P.cw = new Float64Array(6);
  for (let i = 0; i < 6; i++) {
    P.cp[i] = ((i % 3) / 3 + Math.random() * 0.2) % 1;
    P.cx[i] = 11 + 21 * (i % 3) + (Math.random() - 0.5) * 6;
    P.cw[i] = 8 + Math.random() * 3;
  }
  P.hc = -9;
  P.mc = new Float32Array(NM * 3);
  P.pa = new Float32Array(6);
  P.ch = new Float32Array(3);
  P.fl = new Float32Array(3);
  P.oc = new Float32Array(64 * 3);
  P.flash = 0;
  P.tau = 0;
  P.s = 0;
}

// the spectrum outside, weighted by the same cutoff: free-space amplitude squared goes as k exp(-k / L)
function outsideWeights(P, L) {
  let tot = 0;
  for (let j = 0; j < MO; j++) {
    P.oa2[j] = P.ok[j] * exp(-P.ok[j] / L);
    tot += P.oa2[j];
  }
  P.onorm = 1 / sqrt(tot * 0.25 + 1e-12);
}

// ---- one step of the plates ------------------------------------------------------
function physics(P, h) {
  const d0n = P.K.d0;
  if (P.mode === 1) {
    P.d = DC; P.v = 0;
    P.tm += h;
    if (P.tm > P.stick) {
      P.mode = 2;
      const top = min(1.5, 0.97 * DMAX / d0n);
      P.al = 1.18 + (top - 1.18) * Math.random();
      P.flash = 1;
    }
    return;
  }
  const fd = pull(P.att, P.d) / P.k;
  if (P.mode === 0) P.al -= P.rate * h;
  const d0 = P.al * d0n;
  // the peel: a pull on the plates just stronger than the cling, until the spring wins by itself
  const peel = P.mode === 2 ? PEEL + max(0, fd - (d0 - P.d)) : 0;
  const a = W2 * (d0 - P.d - fd + peel) - 2 * ZETA * WS * P.v;
  P.v += a * h;
  P.d += P.v * h;
  if (P.mode === 2 && P.d > DC + 2 && d0 - P.d - fd > 0) {
    P.mode = 0;
    P.rate = 0.008 + 0.018 * Math.random();
  }
  if (P.d <= DC) {
    P.d = DC; P.v = 0;
    P.mode = 1; P.tm = 0;
    P.stick = 1.3 + 2.8 * Math.random();
    P.flash = 1;
  }
  if (P.d > DMAX) { P.d = DMAX; if (P.v > 0) P.v = 0; }
}

function advance(P, h) {
  let rem = h;
  while (rem > 1e-9) {
    const hh = min(rem, 0.02);
    rem -= hh;
    physics(P, hh);
  }
  // phases: the bands run at the waveguide frequency of their mode, the speckle at its own
  const d = cl(P.d, DC, DMAX);
  for (let n = 0; n < NM; n++) {
    const q = (n + 1) * PI / d, kp = P.kap[n];
    P.th[n] = (P.th[n] + CV * sqrt(q * q + kp * kp) * h) % TAU;
  }
  for (let j = 0; j < MO; j++) P.oth[j] = (P.oth[j] + CV * P.ok[j] * h) % TAU;
  P.tau += h;
  P.flash = max(0, P.flash - h * 1.6);
  // the arrows: speed follows the pull
  const sp = 0.09 + 0.3 * P.s;
  for (let i = 0; i < 6; i++) {
    P.cp[i] += sp * h;
    if (P.cp[i] >= 1) {
      P.cp[i] -= 1;
      P.cx[i] = 11 + 21 * (i % 3) + (Math.random() - 0.5) * 8;
      P.cw[i] = 8 + Math.random() * 3;
    }
  }
}

export function update(dt, input, P) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const K = knobSet(kv);
  P.K = K;
  if (abs(K.lam - P.lamB) > 0.002) {
    buildTable(K.lam, P.att);
    outsideWeights(P, K.lam);
    P.lamB = K.lam;
  }
  P.k = springFor(P.attRef, K.d0);
  if (abs(K.h0 - P.hc) > 1e-4) palette(P, K.h0);
  const strength = () => {
    const f = pull(P.att, cl(P.d, DC, DMAX));
    return cl(log(max(f, 1e-9) / 6e-5) / log(33), 0, 1);
  };
  if (!P.ready) {
    P.ready = true;
    // run the plates on in model time until one has been peeled apart and has had a while to close again, so the first frame is mid-approach
    let peeled = false, extra = 0;
    const limit = 12 + 70 * Math.random();
    for (let i = 0; i < 3600; i++) {
      advance(P, 1 / 30);
      P.s = strength();
      if (P.mode === 2) peeled = true;
      else if (peeled && P.mode === 0) {
        extra += 1 / 30;
        if (extra > limit * 0.12) break;
      }
    }
    P.flash = 0;
    if (P.mode === 0) P.al = max(P.al, 1.12 + 0.2 * Math.random());
  }
  advance(P, dt * K.ts);
  P.s = strength();
}

// ---- drawing --------------------------------------------------------------------
function overlap(a0, a1, b0, b1) {
  const lo = a0 > b0 ? a0 : b0, hi = a1 < b1 ? a1 : b1;
  return hi > lo ? hi - lo : 0;
}

// the distance from (px, py) to the segment (ax, ay)-(bx, by)
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return sqrt(ex * ex + ey * ey);
}

const ECHO = [1, 0.5, 0.24];
// the arms of an arrow, as fractions of its half width and its height: curved in a little so it flies as a swept front
const AX = [0, 0.5, 1], AY = [0, 0.5, 1];

function arrow(P, buf, xc, w, yA, dir, amp) {
  const h = 0.62 * w;
  const yE = yA - dir * h;
  const y0 = max(0, floor(min(yA, yE) - 4)), y1 = Math.min(H - 1, Math.ceil(max(yA, yE) + 4));
  const x0 = max(0, floor(xc - w - 4)), x1 = Math.min(W - 1, Math.ceil(xc + w + 4));
  const c0 = P.ch[0], c1 = P.ch[1], c2 = P.ch[2];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let dd = 99;
      for (let side = -1; side <= 1; side += 2) {
        for (let q = 0; q < 2; q++) {
          const e = segDist(px, py, xc + side * w * AX[q], yA - dir * h * AY[q], xc + side * w * AX[q + 1], yA - dir * h * AY[q + 1]);
          if (e < dd) dd = e;
        }
      }
      const o = (y * W + x) * 3;
      const halo = cl((3.6 - dd) / 2.2, 0, 1) * amp;
      if (halo > 0) {
        const k = 1 - 0.55 * halo;
        buf[o] *= k; buf[o + 1] *= k; buf[o + 2] *= k;
      }
      const a = cl(1.8 + 0.5 - dd, 0, 1) * amp;
      if (a <= 0) continue;
      buf[o] += (c0 - buf[o]) * a;
      buf[o + 1] += (c1 - buf[o + 1]) * a;
      buf[o + 2] += (c2 - buf[o + 2]) * a;
    }
  }
}

export function draw(display, P) {
  const K = P.K, lam = K.lam;
  const d = cl(P.d, DC, DMAX);
  const buf = P.buf;
  const yU = CY - d / 2, yL = CY + d / 2;       // the inner faces of the two plates

  // the bands between the plates: which modes count, their weights, and their flow across
  let nn = 0;
  const nmax = Math.min(NM, floor(d / 2.6));
  for (let n = 1; n <= nmax; n++) {
    const u = n * PI / (d * lam);
    const wgt = exp(-u * u * u) / pow(n, 0.15);
    if (n > 1 && wgt < 0.01) break;
    P.mw[nn] = 2.2 * wgt;
    P.mn[nn] = n;
    const kp = P.kap[n - 1], th = P.th[n - 1], ph = P.ph[n - 1];
    for (let x = 0; x < W; x++) {
      const l = 0.5 + 0.5 * cos(kp * x - th + ph);
      P.xr[nn * W + x] = 0.05 + 0.95 * l * l * l;
    }
    nn++;
  }

  // the speckle outside: U and V are the cosine and sine parts of every wave at this moment
  const MOd = MO;
  for (let j = 0; j < MOd; j++) {
    const a = sqrt(P.oa2[j]) * P.onorm, c = a * cos(P.oth[j]), s = a * sin(P.oth[j]);
    for (let x = 0; x < W; x++) {
      const xv = P.ox[x * MOd + j];
      P.ou[x * MOd + j] = c * xv;
      P.ov[x * MOd + j] = s * xv;
    }
  }

  const f0 = P.fl;
  const pa = P.pa;
  const flare = 1 + 0.22 * P.s + 0.5 * P.flash;

  for (let y = 0; y < H; y++) {
    const y0 = y, y1 = y + 1, yc = y + 0.5;
    const wU = overlap(y0, y1, yU - PT, yU);
    const wL = overlap(y0, y1, yL, yL + PT);
    const wI = overlap(y0, y1, yU, yL);
    const wO = max(0, 1 - wU - wL - wI);

    // per-row work for the bands
    let rowOk = false;
    if (wI > 0) {
      const s = cl(yc, yU, yL) - yU;
      for (let m = 0; m < nn; m++) {
        const sn = sin(PI * P.mn[m] * s / d);
        P.ay[m] = P.mw[m] * sn * sn;
      }
      rowOk = true;
    }
    const plateU = wU > 0, plateL = wL > 0;
    let pdepth = 0;
    if (plateU) pdepth = cl((yc - (yU - PT)) / PT, 0, 1);
    else if (plateL) pdepth = cl(((yL + PT) - yc) / PT, 0, 1);
    const prof = 0.5 + 0.4 * pdepth + (pdepth > 0.78 ? 0.2 : 0);
    // the outside darkens toward the plate's outer face, so the plate stands off the speckle
    let shade = 1;
    if (wO > 0) {
      const dist = yc < CY ? yU - PT - yc : yc - (yL + PT);
      shade = dist >= 2.8 ? 1 : 0.3 + 0.7 * (dist < 0 ? 0 : dist / 2.8);
    }

    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      if (wO > 0) {
        let F = 0, G = 0;
        const base = x * MOd, ry = y * MOd;
        for (let j = 0; j < MOd; j++) {
          const yv = P.oy[ry + j];
          F += P.ou[base + j] * yv;
          G += P.ov[base + j] * yv;
        }
        const I = F * F + G * G;
        const v = (0.36 + 0.56 * (1 - exp(-1.2 * I))) * shade;
        const ph = atan2(G, F) / TAU + 0.5;
        const li = floor(ph * 63.99) * 3;
        r += wO * P.oc[li] * v; g += wO * P.oc[li + 1] * v; b += wO * P.oc[li + 2] * v;
      }
      if (rowOk) {
        let sr = f0[0], sg = f0[1], sb = f0[2];
        for (let m = 0; m < nn; m++) {
          const t = P.ay[m] * P.xr[m * W + x], o = (P.mn[m] - 1) * 3;
          sr += P.mc[o] * t; sg += P.mc[o + 1] * t; sb += P.mc[o + 2] * t;
        }
        const mx = max(sr, max(sg, sb));
        const tm = 190 * (1 - exp(-1.3 * mx)) / mx;
        r += wI * sr * tm; g += wI * sg * tm; b += wI * sb * tm;
      }
      if (plateU || plateL) {
        const wp = plateU ? wU : wL;
        const sh = 0.5 + 0.5 * sin(0.11 * x + 0.45 * P.tau + (plateU ? 0 : 2.1));
        const sh2 = 0.5 + 0.5 * sin(0.047 * x - 0.3 * P.tau + 1.3);
        const m = 0.55 * sh + 0.45 * sh2;
        const k2 = prof * flare;
        r += wp * cl((pa[0] + (pa[3] - pa[0]) * m) * k2, 0, 255);
        g += wp * cl((pa[1] + (pa[4] - pa[1]) * m) * k2, 0, 255);
        b += wp * cl((pa[2] + (pa[5] - pa[2]) * m) * k2, 0, 255);
      }
      const o = (y * W + x) * 3;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
    }
  }

  // the arrows: the pull from outside, three a side, each with two fainter echoes behind it
  const amp = 0.62 + 0.38 * P.s;
  for (let i = 0; i < 6; i++) {
    const top = i < 3;
    const face = top ? yU - PT : yL + PT, dir = top ? 1 : -1;
    for (let e = 0; e < 3; e++) {
      let q = P.cp[i] - 0.14 * e;
      if (q < 0) q += 1;
      const env = sin(PI * q);
      if (env < 0.03) continue;
      const yA = face - dir * (1 - q) * LT - dir * 1.5;
      arrow(P, buf, P.cx[i], P.cw[i], yA, dir, amp * env * ECHO[e]);
    }
  }

  for (let p = 0; p < NPX; p++) {
    const o = p * 3;
    display.setPixel(p % W, (p / W) | 0, cl(buf[o], 0, 255) | 0, cl(buf[o + 1], 0, 255) | 0, cl(buf[o + 2], 0, 255) | 0);
  }
}
