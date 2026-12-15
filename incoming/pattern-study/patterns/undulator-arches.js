// ===== Patternflow pattern =====
// Title:   Undulator Arches
// Family:  undulator
// Idea:    The spectrum of an undulator beam across the panel, photon energy up and emission angle across, where every harmonic is an arch that falls away from the axis, the strength K blooms the higher harmonics, and self-amplified spontaneous emission breaks each arch into beads of light that drift along it.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: undulator radiation (H. Motz 1951; harmonic intensities after K.-J. Kim 1986, Bessel-function form), self-amplified spontaneous emission free-electron laser spikes (R. Bonifacio, C. Pellegrini and L. Narducci 1984); simplified: analytic arches, a Gaussian random field for the spikes
// Round:   324
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Strength=0.8..3.2, Periods=5..40, Spikes=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the spectral ramp round the wheel; at 0 the bottom of the panel glows rose red and amber, the middle gold and mint and the top teal and blue, the faint skirts lean to a dusky violet and the strongest beads go white, all on a dark navy ink.
// Knob 2: Strength. The undulator parameter K, 0.8 to 3.2, opening at 2. At 0.8 nearly all the power is in the first three harmonics and the arches bend down steeply; as K grows the fundamental moves down in energy, the arches flatten and crowd, and the power blooms into the harmonics up to the top of the panel.
// Knob 3: Periods. The number of magnet periods N, 5 to 40, opening at 5. Few periods give broad lines whose skirts overlap into a glow between the arches; many periods give thin sharp arches with black between them and longer, fewer beads.
// Knob 4: Spikes. -1 to 1, opening at 0.06. How far the free-electron laser has gone from smooth spontaneous emission to spiky SASE light: at -1 the arches are nearly smooth with a few faint beads still flickering, at the opening a little over half of every line is broken into beads, at 1 each arch is only a string of flickering beads.

// ---- the model ----------------------------------------------------------------------------------
// x is the horizontal emission angle theta, in units of 1/gamma, -1.05 at the left edge to +1.05 at
// the right. y is the photon energy, linear, 0.62 fundamentals at the bottom row so the crown of the
// first harmonic sits just above the bottom edge and its legs leave through it. Harmonic n sits at
//   omega_n(theta) = n omega_1 / (1 + (gamma theta)^2 / (1 + K^2 / 2)),
// so every harmonic is the same arch scaled by n: they nest and never cross, and the gap between
// two of them shrinks off the axis. Odd harmonics carry the on-axis power
//   F_n(K) = n^2 K^2 / (1 + K^2/2)^2 [J_(n-1)/2(Y) - J_(n+1)/2(Y)]^2,  Y = n K^2 / (4 + 2 K^2)
// (Kim 1986), with J from a power series, tabulated over K once. Even harmonics vanish on the axis;
// here they rise with the square of the angle at about the level of their odd neighbours. A line of
// N periods has the width omega_1 / N in energy (sinc^2 in Kim's form; here a Lorentzian skirt of
// that width under a Gaussian core), and the beam's energy spread adds a Gaussian width that grows
// with n. A free-electron laser in SASE breaks each line into spikes: a complex Gaussian field of
// 26 plane waves in arc length along the arch and harmonic number, with phases running at unrelated
// rates, whose intensity (exponential statistics, sharpened to I^1.5 and its peaks rounded) multiplies
// the line. K drifts 12 percent and gamma 6 percent on unrelated periods, so the arches breathe and
// slide; each arch also wobbles on its own (orbit and pointing jitter: its apex moves sideways and
// its bend changes on periods of 30 to 90 s), and a slow shading field moves over everything. Simplified throughout: the
// shapes are analytic, the even harmonics and the off-axis roll-off are plausible rather than
// exact, line widths are widened to stay at least two LEDs thick, the energy axis is rescaled with
// K so the panel holds about fourteen fundamentals at K = 2, the intensities are compressed (F_n to
// the power 0.25), and the continuum under the lines is a smooth cone, not a computed spectrum.

const W = 64, H = 128, NPX = W * H;
const { floor, round, abs, exp, sqrt, sin, cos, tanh, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const NMAX = 34;          // the highest harmonic drawn anywhere
const THMAX = 1.05;       // gamma theta at the panel's edge
const E0 = 0.62;          // photon energy at the bottom row, in fundamentals
const SIGE = 0.014;       // relative energy spread of the beam, widens harmonic n by n * SIGE
const LN2 = 0.6931;

// ---- Bessel functions and the harmonic table over K -------------------------------------------
function besselJ(m, x) {
  let t = 1;
  for (let i = 1; i <= m; i++) t *= x / 2 / i;
  let s = t;
  const q = -(x * x) / 4;
  for (let k = 1; k < 90; k++) {
    t *= q / (k * (k + m));
    s += t;
    if (k > m + 4 && abs(t) < 1e-15 * (abs(s) + 1e-30)) break;
  }
  return s;
}
const KG0 = 0.5, KGS = 0.05, KGN = 70;   // K from 0.5 to 3.95
const WTAB = new Float32Array(KGN * (NMAX + 2));
(function buildTable() {
  const a = new Float64Array(NMAX + 2);
  for (let i = 0; i < KGN; i++) {
    const K = KG0 + KGS * i, K2 = K * K, den = (1 + K2 / 2) * (1 + K2 / 2);
    let mx = 0;
    for (let n = 1; n <= NMAX + 1; n += 2) {
      const Y = (n * K2) / (4 + 2 * K2);
      const d = besselJ((n - 1) / 2, Y) - besselJ((n + 1) / 2, Y);
      a[n] = (n * n * K2 * d * d) / den;
      if (a[n] > mx) mx = a[n];
    }
    // compressed so that a harmonic at a thousandth of the strongest still glows faintly
    for (let n = 1; n <= NMAX + 1; n += 2) WTAB[i * (NMAX + 2) + n] = pow(a[n] / mx, 0.25);
  }
})();
// odd-harmonic weight at K, interpolated in the table
function oddW(n, K) {
  const g = cl((K - KG0) / KGS, 0, KGN - 1.001), i = floor(g), f = g - i;
  return WTAB[i * (NMAX + 2) + n] * (1 - f) + WTAB[(i + 1) * (NMAX + 2) + n] * f;
}

// ---- colour: a cyclic spectral ramp, photon energy up the panel --------------------------------
// deep red, amber, gold, aqua mint, teal, cyan-blue, blue, violet, magenta, back to red.
// Blues and violets are lifted: the panel's CIE table darkens them most. The step from gold to
// mint is kept short, because a yellow-green at half level reads olive on the panel.
const STOPS = [
  [214, 30, 52], [255, 116, 34], [255, 206, 104], [96, 232, 186], [40, 214, 214],
  [48, 160, 255], [84, 108, 255], [158, 90, 255], [226, 66, 196],
];
const STOPAT = [0, 0.111, 0.247, 0.297, 0.444, 0.556, 0.667, 0.778, 0.889, 1];
const RAMPN = 512;
const RAMP = new Float32Array(RAMPN * 3);
(function buildRamp() {
  const ns = STOPS.length;
  let j = 0;
  for (let i = 0; i < RAMPN; i++) {
    const p = i / RAMPN;
    while (p >= STOPAT[j + 1]) j++;
    const f = (p - STOPAT[j]) / (STOPAT[j + 1] - STOPAT[j]), s = f * f * (3 - 2 * f);
    const a = STOPS[j % ns], b = STOPS[(j + 1) % ns];
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = (a[c] + (b[c] - a[c]) * s) / 255;
  }
})();
const SPAN = 0.62;        // how much of the colour cycle the panel's energy range covers
const MUTE = 0.18;        // how far each colour is pulled toward its own grey
const NAVY = [0.10, 0.13, 0.34];
const DUSK = [0.46, 0.36, 0.86];

// ---- SASE field components ----------------------------------------------------------------------
const NK = 26;
const AMP = 1 / sqrt(NK);

// ---- slow drifts: sums of sines on unrelated periods ----------------------------------------
function drift(t, ps, ph) {
  let s = 0, w = 0;
  for (let i = 0; i < ps.length; i++) { const a = i === 2 ? 0.6 : 1; s += a * sin((TAU * t) / ps[i] + ph[i]); w += a; }
  return s / w;
}

function initState(params) {
  const rnd = Math.random;
  const st = {
    t: 0,
    kap: new Float32Array(NK), mu: new Float32Array(NK), ph: new Float64Array(NK), om: new Float32Array(NK),
    slide: new Float64Array(NMAX + 1), dir: new Float32Array(NMAX + 1),
    errF: new Float32Array(NMAX + 1), errP: new Float32Array(NMAX + 1),
    // each arch's own slow wobble: pointing (angle offset), curvature, and a warp of its beads
    wob: new Float32Array((NMAX + 1) * 12),
    phK: [rnd() * TAU, rnd() * TAU, rnd() * TAU], phG: [rnd() * TAU, rnd() * TAU, rnd() * TAU],
    shK: [], kn: [0, 2, 5, 0.06],
    // per-frame tables
    w1: new Float32Array(W), rows: new Float32Array(W), uu: new Float32Array(W), ntop: new Int32Array(W),
    pk: new Float32Array(W * (NMAX + 2)), hc: new Float32Array(W * (NMAX + 2)), hl: new Float32Array(W * (NMAX + 2)),
    inv: new Float32Array(W * (NMAX + 2)), wn: new Float32Array(W),
    yc: new Float32Array(W), sx: new Float32Array(W),
    shx: new Float32Array(W * 8), shy: new Float32Array(H * 8), ey: new Float32Array(H),
    rr: new Float32Array(H), rg: new Float32Array(H), rb: new Float32Array(H),
  };
  for (let k = 0; k < NK; k++) {
    st.kap[k] = 2 * rnd() - 1;
    st.mu[k] = rnd() * TAU;
    st.ph[k] = rnd() * TAU;
    st.om[k] = (2 * rnd() - 1) * 1.7;
  }
  for (let n = 0; n <= NMAX; n++) {
    st.slide[n] = rnd() * 50;
    st.dir[n] = n & 1 ? 1 : -1;
    st.errF[n] = TAU / (24 + 50 * rnd());
    st.errP[n] = rnd() * TAU;
    // four slow sines per arch, periods 30 to 90 s: two for pointing, one for curvature, one for the bead warp
    for (let j = 0; j < 4; j++) {
      st.wob[n * 12 + j * 3] = TAU / (30 + 60 * rnd());
      st.wob[n * 12 + j * 3 + 1] = rnd() * TAU;
      st.wob[n * 12 + j * 3 + 2] = rnd() * TAU;
    }
  }
  // a slow shading field: four plane waves over the panel with unrelated periods and directions
  for (let j = 0; j < 4; j++) {
    const ang = rnd() * TAU, lam = 36 + 54 * rnd();
    st.shK.push([(cos(ang) * TAU) / lam, (sin(ang) * TAU * 0.6) / lam, (TAU / (31 + 17 * j + 9 * rnd())) * (j & 1 ? 1 : -1), rnd() * TAU]);
  }
  for (let j = 0; j < 4; j++) {
    const ky = st.shK[j][1];
    for (let y = 0; y < H; y++) { st.shy[y * 8 + j * 2] = cos(ky * y); st.shy[y * 8 + j * 2 + 1] = sin(ky * y); }
  }
  params.st = st;
  return st;
}

function knobSet(kv) {
  return [
    ((kv[0] % 1) + 1) % 1,
    cl(kv[1], 0.8, 3.2),
    cl(kv[2], 5, 40),
    0.22 + 0.78 * cl((kv[3] + 1) / 2, 0, 1),
  ];
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 5, 0.06];
  const st = params.st || initState(params);
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  for (let k = 0; k < NK; k++) st.ph[k] += st.om[k] * d;
  for (let n = 1; n <= NMAX; n++) st.slide[n] += d * st.dir[n] * 1.5 * (0.55 + 0.45 * sin(st.t / 29 + n * 1.3));
}

// ---- drawing ------------------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 5, 0.06] }, params);
  const st = params.st, t = st.t;
  const [hue, Kk, N, S] = st.kn;

  // the beam this moment: K and gamma breathe on unrelated periods
  const Kd = Kk * (1 + 0.12 * drift(t, [41, 67, 113], st.phK));
  const g = 1 + 0.06 * drift(t, [53, 89, 131], st.phG);
  const aK = 1 / (1 + (Kd * Kd) / 2);
  const Etop = 14 * pow((1 + (Kk * Kk) / 2) / 3, 0.8);
  const om1 = (g * g * (1 + (Kk * Kk) / 2)) * aK;   // on-axis fundamental, in units of the knob's own
  const kScale = 0.40 * pow(5 / N, 0.35);         // SASE spikes get longer with more periods
  const hL = 0.9 / N;                              // natural line half width, in harmonic units
  const contLevel = (0.11 * pow(5 / N, 0.35) + 0.08) * (1 + 0.5 * max(0, 2 - Kk));

  // per column: the fundamental's energy, rows per harmonic, angle
  for (let x = 0; x < W; x++) {
    const u = (g * THMAX * (x - 31.5)) / 32;
    const D = 1 + u * u * aK;
    st.uu[x] = u;
    st.w1[x] = om1 / D;
    st.rows[x] = (st.w1[x] * H) / (Etop - E0);
    st.ntop[x] = min(NMAX, floor(Etop / st.w1[x]) + 4);
  }
  // per row: energy and colour
  const off = 0.0 + hue;
  for (let y = 0; y < H; y++) {
    const E = E0 + ((Etop - E0) * (H - 0.5 - y)) / H;
    st.ey[y] = E;
    let p = off + SPAN * ((E - E0) / (Etop - E0));
    p -= floor(p);
    const i = floor(p * RAMPN) * 3;
    const r0 = RAMP[i], g0 = RAMP[i + 1], b0 = RAMP[i + 2], av = (r0 + g0 + b0) / 3;
    st.rr[y] = r0 + (av - r0) * MUTE; st.rg[y] = g0 + (av - g0) * MUTE; st.rb[y] = b0 + (av - b0) * MUTE;
  }

  // per harmonic and column: strength, width, and the SASE beads along the arch
  const NS = NMAX + 2;
  const kap = st.kap, mu = st.mu, ph = st.ph;
  for (let n = 1; n <= NMAX; n++) {
    const odd = n & 1;
    const wo = odd ? oddW(n, Kd) : 0.5 * (oddW(n - 1, Kd) + oddW(n + 1, Kd));
    const err = 1 + 0.22 * sin(t * st.errF[n] + st.errP[n]);
    // this arch's own wobble: orbit and pointing jitter move its apex sideways and change its bend
    const wb = n * 12;
    const du = 0.05 * (sin(t * st.wob[wb] + st.wob[wb + 1]) + sin(t * st.wob[wb + 3] + st.wob[wb + 4]));
    const cb = 1 + 0.14 * sin(t * st.wob[wb + 6] + st.wob[wb + 7]);
    const wA = 5 * sin(t * st.wob[wb + 9] + st.wob[wb + 10]), wP = st.wob[wb + 2];
    for (let x = 0; x < W; x++) {
      const un = st.uu[x] - du * g;
      const w1n = om1 / (1 + un * un * aK * cb);
      st.wn[x] = w1n;
      st.inv[x * NS + n] = 1 / w1n;
      // arc length along this arch, from the axis
      st.yc[x] = ((n * w1n - E0) * H) / (Etop - E0);
    }
    let s = 0;
    st.sx[0] = 0;
    for (let x = 1; x < W; x++) { const dy = st.yc[x] - st.yc[x - 1]; s += sqrt(1 + dy * dy); st.sx[x] = s; }
    const s0 = 0.5 * (st.sx[31] + st.sx[32]);
    const sl = st.slide[n];
    for (let x = 0; x < W; x++) {
      const o = x * NS + n;
      if (n > st.ntop[x]) { st.pk[o] = 0; continue; }
      const u = st.uu[x], u2 = u * u;
      const ang = odd ? 1 - (0.3 * u2) / (1 + u2) : (0.8 * u2) / (0.3 + u2) * min(1, 0.45 + Kd / 3);
      const hmin = 0.95 / st.rows[x];
      const hG = n * SIGE * (1 + 0.7 * u2);
      const hc = sqrt(hmin * hmin + hG * hG);
      // the SASE field at this point of the arch
      // the beads slide at a rate that differs along the arch: a bounded warp of the field
      const sp = st.sx[x] - s0;
      const sa = (sp - sl - wA * sin(sp / 13 + wP)) * kScale;
      let re = 0, im = 0;
      for (let k = 0; k < NK; k++) {
        const a = kap[k] * sa + mu[k] * n + ph[k];
        re += cos(a); im += sin(a);
      }
      const I0 = (re * re + im * im) * AMP * AMP;
      // sharpened a little (I^1.5) so beads part cleanly, and its rare tall peaks rounded off
      let I = I0 * sqrt(I0) * 0.75;
      if (I > 2) I = 2 + (I - 2) / (1 + (I - 2) / 1.4);
      const m = 1 - S + S * I;
      st.pk[o] = wo * ang * err * pow(hmin / hc, 0.45) * m;
      st.hc[o] = hc;
      st.hl[o] = hL;
    }
  }

  // shading field: per column the four waves' phases
  for (let j = 0; j < 4; j++) {
    const w = st.shK[j];
    for (let x = 0; x < W; x++) { const a = w[0] * x + w[2] * t + w[3]; st.shx[x * 8 + j * 2] = sin(a); st.shx[x * 8 + j * 2 + 1] = cos(a); }
  }

  for (let y = 0; y < H; y++) {
    const E = st.ey[y], R = st.rr[y], G = st.rg[y], B = st.rb[y];
    const efall = 1 - (0.3 * E) / Etop;
    for (let x = 0; x < W; x++) {
      const w1 = st.w1[x];
      const r = E / w1;
      const n0 = round(r);
      const nlo = max(1, n0 - 3), nhi = min(st.ntop[x], n0 + 3);
      let V = 0;
      const ob = x * NS;
      for (let n = nlo; n <= nhi; n++) {
        const o = ob + n, pk = st.pk[o];
        if (pk <= 0) continue;
        const dd = E * st.inv[o] - n;
        const hc = st.hc[o], hl = st.hl[o];
        const gq = dd / hc;
        const gs = exp(-LN2 * gq * gq);
        const lz = (hl * hl) / (hl * hl + dd * dd);
        V += pk * (gs > lz ? gs : lz);
      }
      // the shading field
      const sx = x * 8, sy = y * 8;
      let sh = 0;
      for (let j = 0; j < 8; j += 2) sh += st.shx[sx + j] * st.shy[sy + j + 1] + st.shx[sx + j + 1] * st.shy[sy + j];
      const f = 1 + 0.4 * tanh(0.62 * sh);   // bounded to 0.6..1.4
      // the spontaneous continuum: a broad cone on the axis
      const u = st.uu[x];
      const C = contLevel * (0.35 + 0.65 * exp(-u * u * 1.1)) * efall;
      const Lv = V * 1.0 * f;
      const wh = Lv > 0.6 ? (Lv - 0.6) * 0.7 : 0;
      // faint skirts lean toward a dusky violet, so dim amber does not go brown nor dim gold olive
      let dk = Lv < 0.5 ? 1 - Lv / 0.5 : 0;
      dk = dk * (1.6 - dk) * 0.55;
      const lr = R + (DUSK[0] - R) * dk, lg = G + (DUSK[1] - G) * dk, lb = B + (DUSK[2] - B) * dk;
      let cr = (lr * Lv + (R * 0.35 + NAVY[0]) * C * f + wh) * 255;
      let cg = (lg * Lv + (G * 0.35 + NAVY[1]) * C * f + wh) * 255;
      let cb = (lb * Lv + (B * 0.35 + NAVY[2]) * C * f + wh) * 255;
      if (cr > 200) cr = 200 + 55 * (1 - exp(-(cr - 200) / 55));
      if (cg > 200) cg = 200 + 55 * (1 - exp(-(cg - 200) / 55));
      if (cb > 200) cb = 200 + 55 * (1 - exp(-(cb - 200) / 55));
      display.setPixel(x, y, cr | 0, cg | 0, cb | 0);
    }
  }
}
