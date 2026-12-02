// ===== Patternflow pattern =====
// Title:   Quantum Eraser
// Family:  quantumeraser
// Idea:    Entangled photon pairs are drawn one at a time from the exact quantum-eraser distribution and counted into three glowing strips: on top every signal hit, a flat pale cloud however the analyser is turned, and below the same hits sorted by the partner photon's analyser, cyan for plus and magenta for minus, each striped with fringes that sit on the other's dark bands.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the quantum eraser (the proposal that double-slit fringes return when the which-path marker is measured in a basis that cannot tell the slits apart, Scully and Druehl, 1982, from memory; Scully, Englert and Walther, 1991, from memory); the entangled-photon experiment that sorted the signal hits by which detector the idler reached (Kim, Yu, Kulik, Shih and Scully, 2000, the delayed-choice quantum eraser, from memory); the polarization version in which the markers are polarization states and a polarizer turned by an angle erases them (Walborn, Terra Cunha, Padua and Monken, 2002, from memory); the trade between which-path distinguishability and fringe visibility (Greenberger and Yasin, 1988, and Englert, 1996, D^2 + V^2 <= 1, from memory). Original here: the three-strip layout in which the top strip is exactly the sum of the two lower ones, the exact overlapping-marker distribution carried through, the quick and slow glow of a hit, the glow clock that runs faster while a knob moves, the slow wander of phase, analyser and overlap, and the colours; pattern round 318.
// Round:   318
// ===============================
// @matrix 64x128
// @knobs Hue=-0.1..0.3, Photons=0.5..3, Slit gap=-1..1, Analyser=-1..0.6
//
// Knob 1: Hue. -0.1 to 0.3, opening at 0. Turns the cyan and magenta pair round the wheel together. At 0 the plus set is cyan and the minus set magenta; at -0.1 they are blue and coral, at 0.1 green and violet, at 0.3 lime-yellow and azure. The pale top strip turns only 0.4 as far, so it stays pale. All of it sways a few degrees by itself over minutes.
// Knob 2: Photons. 0.5 to 3, opening at 2. How many photon pairs arrive a second, on a log scale: 70 a second at 0.5, 244 at 2, 560 at 3. Low, the strips are a few hundred separate glows with the fringes only hinted; high, a thousand or more are alive at once and the bands are smooth. The picture keeps its brightness, because a hit is the dimmer the more of them there are, except below about 160 a second, where it dims by up to a fifth (at 70) so that single hits do not blow out.
// Knob 3: Slit gap. -1 to 1, opening at 0. The distance between the two slits, which sets the fringe period Lambda: 16 LEDs at -1 (four fringes across the panel), 9.4 at 0, 5.5 at 1 (eleven fringes). Turning it makes the fringes crowd or spread about the middle of the panel.
// Knob 4: Analyser. -1 to 0.6, opening at 0.06. The angle theta that the idler's analyser is turned from the which-path basis: 0 degrees at -1, 45 at 0.6, about 30 where it opens. At 0 the plus and minus strips are flat like the top one, because the idler is read in the basis that says which slit; at 45 the fringes in each are as strong as they can be (visibility sin 2 theta). The angle also wanders up to 9 degrees either side of the knob by itself, so the fringes swell and fade.
//
// The model. The signal photon goes through a double slit and lands at x on a screen. Its partner, the idler, leaves the slits carrying a marker, a real two-component state: m1 if the signal took slit 1 and m2 if it took slit 2, lying an angle gamma apart (a polarization angle, so the Bloch-sphere angle is twice it) with overlap c = cos gamma. The code puts them at plus and minus gamma / 2 about 0 degrees. The idler is then read against two orthogonal states e+ and e-, the first at 45 degrees minus theta, so that theta = 0 is the which-path basis when the markers are orthogonal and theta = 45 the basis that cannot tell them apart. The signal amplitudes from the two slits are a(x) e^{+i th / 2} and a(x) e^{-i th / 2}, with th = 2 pi (x - 31.5) / Lambda + phi, and the chance of landing at x with outcome plus or minus is the squared length of psi1 <e|m1> + psi2 <e|m2>. Worked out, with s = sin 2 theta and E(x) the single-slit envelope, P(x, +) = E/2 (1 + s c + (s + c) cos th) and P(x, -) = E/2 (1 - s c + (c - s) cos th). Their sum is E (1 + c cos th) and has no theta in it, which is why the top strip cannot tell what the analyser does. With orthogonal markers (c = 0) the sum is E alone, no fringes, and each sorted set is E/2 (1 plus or minus s cos th): fringes of visibility sin 2 theta, the plus bands on the minus set's dark ones. E(x) is a sinc squared whose first zero lies 90 LEDs from its centre, so the fringes still show at both side edges (the envelope is at about half its peak there); the centre drifts up to 3.8 LEDs either way on sines of 41.3 and 67.1 s.
// What the overlap does is not what one might expect. With pure markers it does not lower the visibility of the sorted sets: their visibilities are (s + c) / (1 + s c) and (c - s) / (1 - s c), which at 45 degrees are both 1 for any c. It leaks fringes of visibility c into the top strip and tilts the shares of the two sets to (1 plus or minus s c) / 2, so the plus strip is brighter than the minus one when c is large. The code lets c = cos gamma breathe between 0 (gamma = 90 degrees) and 0.26 (75 degrees), mostly near 0, on sines of 71.3 and 113.9 s. At its largest the top strip carries faint fringes. That is the physics, and the one place where the top strip is not exactly featureless.
// Photon pairs arrive at random at R a second (a Poisson stream). For each, x is read off the running sum of E(x) (1 + c cos th), a 276-step table over -2.5 to 66.5 that is rebuilt every frame, at a random number, and the idler comes out plus if a second random number is under P(x, +) / (P(x, +) + P(x, -)) at that x, minus otherwise. The place across the strip is the only thing the physics fixes. Where up and down it lands is random. The fringe phase phi slides on five sines of 21.3 to 211 s, about 0.45 of a fringe either way and never faster than 0.035 of a fringe a second; with a longer glow than that the fringes would smear.
//
// What is drawn. Three strips, 41, 41 and 40 rows with three dark rows between them, the top at rows 0 to 40, the plus set at 44 to 84 and the minus set at 88 to 127, each 64 LEDs across with its fringes running up and down. A hit is a Gaussian glow 0.75 LED wide and 1.4 tall, about 2 x 3 LEDs, that lands in the plus or the minus strip and fades in two parts: 30% of its light in 0.6 s and the rest over 9 s at 70 photons a second, 6.6 s at 244 and 5.3 s at 560, so that 300 to 1500 hits are alive in each sorted strip. The top strip is the sum of the two sorted fields, the same hits at the same heights, and is drawn pale, in no outcome's colour, because a colour would sort them. Each hit carries the share of the picture that keeps a flat strip at the same brightness, whatever the rate. Hits go through a soft knee and a power curve into a ramp: deep indigo, then teal to cyan to ice for the plus set, plum to magenta to pale pink for the minus set, lilac to near-white for the top. While a knob is moving the glow's clock runs up to 7 times faster, fading and refilling the strips in a second or two. The pattern opens already filled, by running the glow for four slow fadings with the knobs it was given. Every colour is written as it should look on the panel and sent out with its chroma divided by the panel's 1.62.
//
// Where it departs from the physics. The strips are a display of counts with a phosphor: no detector fades a click over seconds, and the quick and slow parts, the knob-driven clock and the brightness that is kept constant are the screen's, not the experiment's. The phase, analyser angle, overlap and envelope centre move; a real eraser holds them still or sets them by hand. The sorting is instant: there is no delayed choice, no idler path longer than the signal's. The two slits' amplitudes are equal plane waves under a sinc squared; there is no near-field, no loss, no dark counts, and the screen is one-dimensional with a random height. Gamma is limited to 75 to 90 degrees. The photons are not entangled in the code, they are drawn from the joint distribution that entanglement gives.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, pow, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- the panel: three strips -------------------------------------------------------
const FH = 41;                       // rows a strip's field keeps
const SY = [0, 44, 88];              // first LED row of the top, + and - strips; 3 dark rows lie between them
const XLO = -2.5, XSPAN = 69;        // photons land from x = -2.5 to 66.5, so the side edges are not starved
const YLO = -2.5, YSPAN = FH + 4;    // and the same above and below a strip
const SGX = 0.75, SGY = 1.4;         // a hit is a Gaussian glow of this width in LEDs, x and y
const TF = 0.6;                      // seconds the quick part of a hit's glow takes to fade
const SHARE_F = 0.30;                // the share of a strip's light that comes from the quick part
const XC = 31.5;                     // the middle of the panel, where the fringes are counted from
const XENV = 90;                     // first zero of the single-slit envelope, LEDs from its centre

// ---- the colours ------------------------------------------------------------------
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
// The panel raises saturation by 1.62 about luma, so every colour below is written as it should
// look on the panel and goes out with its chroma divided by 1.62.
const PRE = 1 / 1.62;
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}

const GROUND = [12, 9, 40];
const GAPC = [2, 1, 8];
const CYAN = [[0, 12, 9, 40], [0.22, 8, 52, 118], [0.5, 22, 138, 190], [0.8, 84, 212, 226], [1, 196, 246, 242]];
const MAG = [[0, 12, 9, 40], [0.22, 76, 22, 108], [0.5, 186, 52, 166], [0.8, 240, 98, 190], [1, 255, 198, 230]];
const PALE = [[0, 12, 9, 40], [0.22, 52, 40, 112], [0.5, 138, 116, 196], [0.8, 208, 190, 236], [1, 246, 240, 252]];
const NL = 1024, FSCALE = 128;       // LUT steps, and how many per unit of field
const CAP = 205;                     // no channel goes above this

function rampAt(stops, x) {
  let k = 0;
  while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
  const a = stops[k], b = stops[k + 1];
  const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
}
// field -> brightness: a soft knee, so overlapping glows never blow out
const tone = (f) => pow(1 - exp(-1.0 * f), 1.6);
function buildLut(lut, stops, div) {
  for (let i = 0; i < NL; i++) {
    const c = rot(rampAt(stops, tone((i / FSCALE) / div)));
    let r = c[0], g = c[1], b = c[2];
    const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (m > CAP) { const s = CAP / m; r *= s; g *= s; b *= s; }
    lut[i * 3] = r; lut[i * 3 + 1] = g; lut[i * 3 + 2] = b;
  }
}
function buildColours(st, hue) {
  setHue(0.4 * hue);                 // the pale sum of the two turns only part of the way, so it stays pale
  buildLut(st.lutT, PALE, 2.4);
  setHue(hue);
  buildLut(st.lutP, CYAN, 1);
  buildLut(st.lutM, MAG, 1);
  const g = rot(GAPC);
  st.gap[0] = g[0]; st.gap[1] = g[1]; st.gap[2] = g[2];
  st.hueBuilt = hue;
}

// ---- the experiment ------------------------------------------------------------------
// Everything that moves is a sum of sines whose periods in seconds do not divide each other.
// Fringe phase, in turns: it slides by about 0.45 of a fringe either way and never faster than 0.035 turn a second.
const phaseOf = (t) =>
  0.094 * sin(TAU * t / 53.7 + 1.1) + 0.043 * sin(TAU * t / 34.1 + 2.3) + 0.017 * sin(TAU * t / 21.3 + 4.0) +
  0.125 * sin(TAU * t / 131 + 0.4) + 0.168 * sin(TAU * t / 211 + 3.1);
// where the middle of the single-slit envelope sits, in LEDs from the middle of the panel
const envDrift = (t) => 2.6 * sin(TAU * t / 41.3 + 0.7) + 1.2 * sin(TAU * t / 67.1 + 2.9);
// how far the analyser strays from the knob, in degrees (taken away as the knob goes to 0)
const analyserWander = (t) => 9 * (0.5 * sin(TAU * t / 29.3 + 0.9) + 0.3 * sin(TAU * t / 47.9 + 2.6) + 0.2 * sin(TAU * t / 17.3 + 5.1));
// the marker overlap c = cos gamma, between 0 and 0.26 and mostly near 0
function overlapOf(t) {
  const b = 0.5 + 0.5 * (0.6 * sin(TAU * t / 71.3 + 1.7) + 0.4 * sin(TAU * t / 113.9 + 4.4));
  return 0.26 * b * b;
}
// the whole palette sways a little round the colour the Hue knob names
const hueDrift = (t) => 0.025 * (0.6 * sin(TAU * t / 89 + 0.3) + 0.4 * sin(TAU * t / 139 + 2.0));

function clampKnobs(kv) {
  return [cl(kv[0], -0.1, 0.3), cl(kv[1], 0.5, 3), cl(kv[2], -1, 1), cl(kv[3], -1, 0.6)];
}

function initState(kv) {
  const n = W * FH;
  return {
    t: 0, tn: 0, ks: kv.slice(),
    f1f: new Float32Array(n), f1s: new Float32Array(n), f2f: new Float32Array(n), f2s: new Float32Array(n),
    flush: 0,
    lutT: new Float32Array(NL * 3), lutP: new Float32Array(NL * 3), lutM: new Float32Array(NL * 3),
    gap: [0, 0, 0], hueBuilt: -9,
    phi: 0, xe: XC, lam: 9.4, lamTarget: 9.4, thK: 30, c: 0, s: 0, tau: 3, rate: 100, amp: 1,
    wx: new Float32Array(5), wy: new Float32Array(5),
  };
}

// splat a Gaussian glow of total weight a at (x, y) into the quick and the slow field of a strip
function splat(st, Ff, Fs, x, y, af, as) {
  const wx = st.wx, wy = st.wy;
  const ix = floor(x + 0.5) - 2, iy = floor(y + 0.5) - 2;
  let sx = 0, sy = 0;
  for (let i = 0; i < 5; i++) {
    const dx = ix + i - x, dy = iy + i - y;
    wx[i] = exp(-dx * dx / (2 * SGX * SGX)); sx += wx[i];
    wy[i] = exp(-dy * dy / (2 * SGY * SGY)); sy += wy[i];
  }
  const k = 1 / (sx * sy);
  for (let j = 0; j < 5; j++) {
    const yy = iy + j;
    if (yy < 0 || yy >= FH) continue;
    const kj = k * wy[j];
    for (let i = 0; i < 5; i++) {
      const xx = ix + i;
      if (xx < 0 || xx >= W) continue;
      const w = kj * wx[i];
      Ff[yy * W + xx] += af * w;
      Fs[yy * W + xx] += as * w;
    }
  }
}

// The place x of the signal photon is drawn from the whole pattern, the sum over both outcomes of the
// idler, E(x) (1 + c cos th). The table is the running sum of that, read at its inverse.
const NG = 276;
const CD = new Float64Array(NG + 1);
function buildCdf(st) {
  let sum = 0;
  CD[0] = 0;
  const dx = XSPAN / NG;
  for (let k = 0; k < NG; k++) {
    const x = XLO + (k + 0.5) * dx;
    const z = PI * (x - st.xe) / XENV;
    const e = z === 0 ? 1 : sin(z) / z;
    sum += e * e * (1 + st.c * cos(TAU * (x - XC) / st.lam + st.phi)) * dx;
    CD[k + 1] = sum;
  }
}

// One photon pair. Its place x is read off the table above at a random number u, and the idler comes out +
// with its share q of that place if a second random number v falls under q.
function photon(st, age) {
  const u = Math.random(), v = Math.random();
  const target = u * CD[NG];
  let lo = 0, hi = NG;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (CD[mid] <= target) lo = mid; else hi = mid;
  }
  const x = XLO + (lo + (target - CD[lo]) / (CD[hi] - CD[lo] + 1e-12)) * (XSPAN / NG);
  const cs = cos(TAU * (x - XC) / st.lam + st.phi);
  const q = (1 + st.s * st.c + (st.s + st.c) * cs) / (2 * (1 + st.c * cs));
  const y = YLO + YSPAN * Math.random();
  const g = 1 + st.flush;
  const af = st.amp * (SHARE_F / TF) * exp(-age * g / TF);
  const as = st.amp * ((1 - SHARE_F) / st.tau) * exp(-age * g / st.tau);
  if (v < q) splat(st, st.f1f, st.f1s, x, y, af, as);
  else splat(st, st.f2f, st.f2s, x, y, af, as);
}

function derive(st) {
  const k = st.ks;
  st.rate = 70 * pow(8, (k[1] - 0.5) / 2.5);
  st.tau = 9 * pow(70 / st.rate, 0.25);
  st.lamTarget = 16 * pow(5.5 / 16, (k[2] + 1) / 2);
  st.thK = 45 * cl((k[3] + 1) / 1.6, 0, 1);
}

function stepSim(st, d) {
  st.t += d;
  const t = st.t;
  derive(st);
  st.phi = TAU * phaseOf(t);
  st.xe = XC + envDrift(t);
  st.c = overlapOf(t);
  const wob = analyserWander(t) * cl(st.thK / 12, 0, 1);
  const th = (st.thK + wob) * PI / 180;
  st.s = sin(2 * th);
  st.lam = st.lamTarget;
  // While a knob is moving the glow's clock runs g times faster: hits come g times as often and fade g times as
  // quickly, so the new fringes are in within a second or two.
  // One hit carries the same share of the picture however fast they come: a flat strip averages about 1.
  const g = 1 + st.flush;
  st.amp = (XSPAN * YSPAN) * cl(pow(st.rate / 160, 0.3), 0.72, 1) / (0.5 * st.rate);
  const df = exp(-d * g / TF), ds = exp(-d * g / st.tau);
  const a = st.f1f, b = st.f1s, c = st.f2f, e = st.f2s;
  for (let i = 0; i < a.length; i++) {
    let v = a[i] * df; a[i] = v < 1e-5 ? 0 : v;
    v = b[i] * ds; b[i] = v < 1e-5 ? 0 : v;
    v = c[i] * df; c[i] = v < 1e-5 ? 0 : v;
    v = e[i] * ds; e[i] = v < 1e-5 ? 0 : v;
  }
  buildCdf(st);
  while (st.tn < t) {
    photon(st, t - st.tn);
    st.tn += -log(1 - Math.random()) / (st.rate * g);
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = clampKnobs((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    derive(st);
    const pre = 4 * st.tau;
    st.t = -pre;
    st.tn = -pre;
    for (let n = 0, N = Math.ceil(pre * 30); n < N; n++) stepSim(st, 1 / 30);
    st.t = 0;
    buildColours(st, kv[0] + hueDrift(0));
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  const sm = (tau) => 1 - exp(-d / tau);
  const l0 = log(st.lamTarget), v0 = sin(2 * PI * st.thK / 180), r0 = st.rate;
  st.ks[0] = kv[0];
  st.ks[1] += (kv[1] - st.ks[1]) * sm(0.2);
  st.ks[2] += (kv[2] - st.ks[2]) * sm(0.25);
  st.ks[3] += (kv[3] - st.ks[3]) * sm(0.15);
  derive(st);
  if (d > 0) {
    // turning the Slit gap, the Analyser or Photons drains the slow glow, so the new fringes show within a second or two
    const ch = 6 * abs(log(st.lamTarget) - l0) + 3 * abs(sin(2 * PI * st.thK / 180) - v0) + 1.5 * abs(log(st.rate / r0));
    st.flush += (cl(ch / d, 0, 6) - st.flush) * sm(st.flush < ch / d ? 0.15 : 1.2);
  }
  const hue = kv[0] + hueDrift(st.t);
  if (abs(hue - st.hueBuilt) > 0.002) buildColours(st, hue);
  stepSim(st, d);
}

// ---- drawing -----------------------------------------------------------------------
function put(display, x, y, lut, f) {
  const i = (f * FSCALE) | 0;
  const k = (i < NL ? i : NL - 1) * 3;
  display.setPixel(x, y, (lut[k] + 0.5) | 0, (lut[k + 1] + 0.5) | 0, (lut[k + 2] + 0.5) | 0);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const f1f = st.f1f, f1s = st.f1s, f2f = st.f2f, f2s = st.f2s;
  const gr = (st.gap[0] + 0.5) | 0, gg = (st.gap[1] + 0.5) | 0, gb = (st.gap[2] + 0.5) | 0;
  for (let y = 0; y < H; y++) {
    const s = y < SY[1] - 3 ? 0 : y < SY[1] ? -1 : y < SY[2] - 3 ? 1 : y < SY[2] ? -1 : 2;
    if (s < 0) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, gr, gg, gb);
      continue;
    }
    const j = (y - SY[s]) * W;
    if (s === 0) for (let x = 0; x < W; x++) put(display, x, y, st.lutT, f1f[j + x] + f1s[j + x] + f2f[j + x] + f2s[j + x]);
    else if (s === 1) for (let x = 0; x < W; x++) put(display, x, y, st.lutP, f1f[j + x] + f1s[j + x]);
    else for (let x = 0; x < W; x++) put(display, x, y, st.lutM, f2f[j + x] + f2s[j + x]);
  }
}
