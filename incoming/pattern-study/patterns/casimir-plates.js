// ===== Patternflow pattern =====
// Title:   Casimir Plates
// Family:  casimir
// Idea:    Two thick lilac-steel plates lie across the middle of the tall panel and between them stand only the waves that fit the gap, a few bands with one hue per mode number whose count follows the gap and the cutoff and which drift sideways each at its own speed, while above and below the plates every wavelength is allowed and a smooth indigo-to-lavender continuum seethes with fine interference fringes, and the pull that follows from adding up the modes inside and outside, drawn as soft fronts of light closing on the plates from outside and flashing each plate they reach, draws the sprung plates together until they snap shut, cling for a few seconds and are peeled apart again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: H. B. G. Casimir, "On the attraction between two perfectly conducting plates", Proc. K. Ned. Akad. Wet. 51 (1948), from memory; finite conductivity is Lifshitz (1956), the first measurements Sparnaay (1958) and Lamoreaux (1997), and the pull-in of a sprung plate is the stiction of MEMS switches, all from memory. Exact here: the zero-point energy of a scalar field between two plates in one space dimension, E(d) = 1/2 times the sum of w_n exp(-w_n / L) over w_n = n pi / d, minus the same sum for the free continuum (a Simpson integral), taken numerically at every cutoff L, and the force as the difference -(E(d + h) - E(d - h)) / 2h with h = 0.25 LED; the closed form -pi / (24 d^2) (hbar = c = 1) is never put in. Against it the sum is within 1.7 percent wherever the gap holds three modes (L d / pi >= 3), 0.6 percent from five and 0.23 percent from eight (0.4 percent at the opening knobs and a 25 LED gap), and it falls under it as the cutoff drops under the first mode: to 41 percent at 8 LED and L = 0.17. The plates are a damped spring (damping ratio 1.15) whose far end is lowered slowly, so the equilibrium folds away when the gap reaches two thirds of the rest gap and the plates collapse (saddle-node pull-in), the spring constant being the one at which that fold falls at the rest gap of knob 2, found from the sum at a cutoff of 1.6. The pattern's own: the cling and the peel, the stiffness and the times, the sideways flow of each band (a waveguide dispersion with an invented transverse wavelength), the band brightness (a sharper cutoff than the sum's), the continuum outside as 64 plane waves, 24 broad and 40 fine, weighted as free space weights them and summed into a brightness between about 40 and 120, the fronts, and the colours.
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gap=1..3, Cutoff=-1..1, Speed=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the plates are steel and lilac, the bands between them run from amber through green and cyan to violet by mode number, the outside runs from deep indigo to pale lavender and the fronts are lavender white.
// Knob 2: Gap. 1 to 3, opening at 2. The rest gap of the spring that holds the plates, 17 LED at 1, 25.5 at 2 and 34 at 3, and with it the range the gap travels: at 1 the plates close from about 23 LED to 8, at 3 from about 40 LED to 8, and the wider it is the more bands crowd between them.
// Knob 3: Cutoff. -1 to 1, opening at 0. The band limit, the plasma frequency of the plates: 0.17 per LED at -1, 0.75 at 0, 1.94 at +1. Low, the modes above it fade out of the gap until it holds one dim blob or nothing, the fine fringes outside fade to a smooth indigo swell and the pull weakens; high, a 25 LED gap shows nine fine stripes and the fringes outside are close and quick.
// Knob 4: Speed. -1 to 1, opening at 0.06. The pace of everything that moves, 3 to the power of the knob, a third at -1 and three times at +1: the bands drift, the fringes seethe, the plates close and the fronts stream that much faster or slower, and a snap comes every 73 s on average at -1, every 26 s at the opening and every 10 s at +1.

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
const NL = 24, NH = 40, MO = NL + NH;   // travelling waves standing in for the continuum outside: broad ones, and fine ones
const CVO = 12;              // how fast they run, LED a second
const LREF = 1.6;            // the cutoff the spring is set against
const G0 = 5, GS = 0.5, NG = 114;   // the force table, d = 5 to 61.5 LED
const WS = 3.7, W2 = WS * WS, ZETA = 1.15, PEEL = 8;
const LT = 40;               // how far a front runs before the plate takes it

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
  hsv(h0 + 0.70, 0.13, 1); P.ch[0] = cr * 255; P.ch[1] = cg * 255; P.ch[2] = cb * 255;
  hsv(h0 + 0.66, 0.80, 0.2); P.fl[0] = cr; P.fl[1] = cg; P.fl[2] = cb;
  // outside: one family of colour, from deep indigo at level 40 to pale lavender at 120 and over
  for (let i = 0; i < 256; i++) {
    const t = cl((i - 40) / 80, 0, 1);
    hsv(h0 + 0.70 - 0.03 * t, 0.86 - 0.7 * t, i / 255);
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
  // the continuum outside: NL broad waves and NH fine ones, each a plane wave of its own wavenumber, direction and phase.
  // The fine ones lean toward the plates' normal, so their fringes run mostly along the plates.
  P.ok = new Float64Array(MO);
  P.okx = new Float64Array(MO);
  P.oth = new Float64Array(MO);
  P.oa = new Float64Array(MO);
  P.oyc = new Float32Array(MO * H);    // [y * MO + j]
  P.oys = new Float32Array(MO * H);
  P.ou = new Float32Array(MO * W);     // [x * MO + j]
  P.ov = new Float32Array(MO * W);
  for (let j = 0; j < MO; j++) {
    const low = j < NL;
    // wavenumbers evenly spread in the logarithm, each jittered inside its cell so that no two frequencies are in ratio
    const k = low ? 0.04 * pow(0.5 / 0.04, (j + 0.1 + 0.8 * Math.random()) / NL) : 0.7 * pow(1.3 / 0.7, (j - NL + 0.1 + 0.8 * Math.random()) / NH);
    // angle from the vertical
    const lean = low ? 1.6 : 1.0;
    const ang = Math.random() < (low ? 0.4 : 0.12) ? Math.random() * TAU : (Math.random() - 0.5) * lean + (Math.random() < 0.5 ? 0 : PI);
    const kx = k * sin(ang), ky = k * cos(ang);
    P.ok[j] = k;
    P.okx[j] = kx;
    P.oth[j] = Math.random() * TAU;
    for (let y = 0; y < H; y++) {
      P.oyc[y * MO + j] = cos(ky * y);
      P.oys[y * MO + j] = sin(ky * y);
    }
  }
  P.sdH = 1;
  // the pull is drawn as three fronts a side, each with a place on its run toward the plate
  P.cp = new Float64Array(6);
  P.cw = new Float64Array(6);
  P.fr = new Float64Array(6);
  P.fa = new Float64Array(6);
  for (let i = 0; i < 6; i++) {
    P.cp[i] = ((i % 3) / 3 + Math.random() * 0.2) % 1;
    P.cw[i] = Math.random() * TAU;
  }
  P.hc = -9;
  P.mc = new Float32Array(NM * 3);
  P.pa = new Float32Array(6);
  P.ch = new Float32Array(3);
  P.fl = new Float32Array(3);
  P.oc = new Float32Array(256 * 3);
  P.flash = 0;
  P.tau = 0;
  P.s = 0;
}

// the spectrum outside, weighted by the same cutoff: free-space amplitude squared goes as k exp(-k / L).
// The broad waves always make a smooth ground, so they are scaled to unit spread; the fine ones keep their
// weight against the cutoff the picture opens with, so a lower cutoff fades them and a higher one brings more.
function outsideWeights(P, L) {
  let pl = 0, ph = 0, pr = 0;
  for (let j = 0; j < MO; j++) {
    const w = P.ok[j] * exp(-P.ok[j] / L);
    if (j < NL) pl += w; else ph += w;
    if (j >= NL) pr += P.ok[j] * exp(-P.ok[j] / 0.9);
  }
  for (let j = 0; j < MO; j++) {
    const w = P.ok[j] * exp(-P.ok[j] / L);
    P.oa[j] = j < NL ? sqrt(2 * w / (pl + 1e-12)) : sqrt(2 * w / pr);
  }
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
  // phases: the bands run at the waveguide frequency of their mode, the outside waves at their own
  const d = cl(P.d, DC, DMAX);
  for (let n = 0; n < NM; n++) {
    const q = (n + 1) * PI / d, kp = P.kap[n];
    P.th[n] = (P.th[n] + CV * sqrt(q * q + kp * kp) * h) % TAU;
  }
  for (let j = 0; j < MO; j++) P.oth[j] = (P.oth[j] + CVO * P.ok[j] * h) % TAU;
  P.tau += h;
  P.flash = max(0, P.flash - h * 1.6);
  // the fronts: speed follows the pull
  const sp = 0.09 + 0.3 * P.s;
  for (let i = 0; i < 6; i++) {
    P.cp[i] += sp * h;
    if (P.cp[i] >= 1) {
      P.cp[i] -= 1;
      P.cw[i] = Math.random() * TAU;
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

  // the continuum outside: every wave at this moment, as cos and sin of its x part
  for (let j = 0; j < MO; j++) {
    const a = P.oa[j], kx = P.okx[j], th = P.oth[j];
    for (let x = 0; x < W; x++) {
      const ph = kx * x - th;
      P.ou[x * MO + j] = a * cos(ph);
      P.ov[x * MO + j] = a * sin(ph);
    }
  }

  // the fronts of the pull: where each one stands on its way to the plate, from the plate face outward
  const amp = 0.52 + 0.5 * P.s;
  const front = P.fr, fa = P.fa;
  let hitT = 0, hitB = 0;
  for (let i = 0; i < 6; i++) {
    const q = P.cp[i];
    front[i] = (1 - q) * LT;
    const fade = q < 0.14 ? q / 0.14 : 1;
    fa[i] = amp * fade * fade * (3 - 2 * fade) * (0.75 + 0.25 * sin(P.cw[i] * 2.3));
    const hit = fa[i] * exp(-(front[i] / 3) * (front[i] / 3));
    if (i < 3) hitT = max(hitT, hit); else hitB = max(hitB, hit);
  }

  const f0 = P.fl;
  const pa = P.pa, ch = P.ch;
  const flareBase = 1 + 0.2 * P.s + 0.45 * P.flash;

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
    const flare = flareBase + 0.55 * (plateU ? hitT : hitB);
    // outside: how far this row is from the plate face, and which three fronts bear on it
    let dist = 0, shade = 1, f1 = 0;
    if (wO > 0) {
      const top = yc < CY;
      dist = top ? yU - PT - yc : yc - (yL + PT);
      shade = dist >= 2.8 ? 1 : 0.55 + 0.45 * (dist < 0 ? 0 : dist / 2.8);
      f1 = top ? 0 : 3;
    }

    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      if (wO > 0) {
        let FL = 0, FH = 0;
        const base = x * MO, ry = y * MO;
        for (let j = 0; j < NL; j++) FL += P.ou[base + j] * P.oyc[ry + j] - P.ov[base + j] * P.oys[ry + j];
        for (let j = NL; j < MO; j++) FH += P.ou[base + j] * P.oyc[ry + j] - P.ov[base + j] * P.oys[ry + j];
        // a smooth ground of broad waves, fine fringes riding on it
        const lv = (70 + 30 * Math.tanh(0.8 * FL) + 22 * Math.tanh(0.9 * FH)) * shade;
        const li = cl(lv, 0, 255) | 0;
        let rr = P.oc[li * 3], gg = P.oc[li * 3 + 1], bb = P.oc[li * 3 + 2];
        // the fronts: a sharp edge toward the plate, a long soft tail behind it
        let al = 0;
        for (let i = 0; i < 3; i++) {
          const fi = f1 + i;
          const df = front[fi] + 1.3 * sin(0.11 * x + P.cw[fi] + 0.5 * P.tau);
          const u = dist - df;
          if (u > 34 || u < -6) continue;
          // a front is brighter in places along its length, and the places drift
          const mx = 0.66 + 0.2 * sin(0.19 * x + P.cw[fi] - 0.8 * P.tau) + 0.14 * sin(0.37 * x + 2 * P.cw[fi] + 0.6 * P.tau);
          al += fa[fi] * mx * (u < 0 ? exp(-(u * u) / 2.9) : exp(-u / 9));
        }
        if (al > 0) {
          al = al > 0.9 ? 0.9 : al;
          rr += (ch[0] - rr) * al; gg += (ch[1] - gg) * al; bb += (ch[2] - bb) * al;
        }
        r += wO * rr; g += wO * gg; b += wO * bb;
      }
      if (rowOk) {
        let sr = f0[0], sg = f0[1], sb = f0[2];
        for (let m = 0; m < nn; m++) {
          const t = P.ay[m] * P.xr[m * W + x], o = (P.mn[m] - 1) * 3;
          sr += P.mc[o] * t; sg += P.mc[o + 1] * t; sb += P.mc[o + 2] * t;
        }
        const mx = max(sr, max(sg, sb));
        const tm = 168 * (1 - exp(-1.3 * mx)) / mx;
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

  for (let p = 0; p < NPX; p++) {
    const o = p * 3;
    display.setPixel(p % W, (p / W) | 0, cl(buf[o], 0, 255) | 0, cl(buf[o + 1], 0, 255) | 0, cl(buf[o + 2], 0, 255) | 0);
  }
}
