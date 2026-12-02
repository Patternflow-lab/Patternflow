// ===== Patternflow pattern =====
// Title:   Bryan Precession
// Family:  bryaneffect
// Idea:    A thin ring breathes between a wide and a tall ellipse while its case turns under it, and because the standing wave lags the case by a fixed fraction of the turn, the lobes of brass nested rings creep backwards against a ring of case ticks, a faint three-lobe overtone slips at half that rate and the ring sways along a line that holds still in space, until a flaw locks the lobes to the case's own axes and the strip chart below, the gyro's reading against the true rate, goes flat across its dead band.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bryan's effect (George Hartley Bryan, 1890, from memory: the pattern of a vibrating bell or ring turns by a fixed fraction of the angle the bell is turned through), the vibrating-ring and hemispherical-resonator gyroscopes that read a turn from it (developed from the 1960s on, from memory), the Bryan factor of a thin inextensible ring in its n-lobe mode, 2 / (n^2 + 1): 0.4 for n = 2, 0.2 for n = 3 and 1 for n = 1, the sway of the whole ring, which keeps its plane like Foucault's pendulum (Leon Foucault, 1851, from memory); derived here from the ring's Lagrangian and checked against the simulation, so the coupling of the two oscillators of a mode is n times the factor, 0.8 for n = 2; about 0.28 for a hemispherical shell (from memory); and the dead band of a gyro with a split mode, whose lock-in is the threshold of Adler's phase equation (Robert Adler, 1946, from memory) and appears in the ring laser gyro the same way. The damping split, the quadrature loop that keeps the wave standing, the drive pulses, the random case rate and every colour are my own rules, pattern round 317
// Round:   317
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rotation=0.4..4, Flaw=0..1, Shell=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette once round the wheel about the grey axis, so the brightness stays put. At 0 the ring is brass and olive gold on a dark teal ground, the case ticks and the chart are steel teal.
// Knob 2: Rotation. 0.4 to 4, opening at 2. The scale of the case's turning rate, 0.22 radian a second per unit: 0.09 at the bottom (the ticks crawl and the strip chart lies nearly flat) and 0.88 at the top (a turn in about seven seconds, the lobes slipping behind the ticks fast and the dead band reached often). The rate itself is a smooth random process that wanders, changes sign now and then and never repeats.
// Knob 3: Flaw. 0 to 1, opening at 0. How far the ring is from perfect: the split between the frequencies of its two flexural modes and, above all, how unevenly they are damped. At 0 the lobes follow the turn freely, 0.4 of it backwards, and the brass line in the angle chart runs in long diagonals. Turned up, the lobes stick to the case's axes while the rate stays inside the dead band (the shaded stripe in the lower chart, as wide as the flaw allows) and break loose, with the amplitude breathing, only when the case outruns it.
// Knob 4: Shell. -1 to 1, opening at 0.06. From one vibrating ring to a hemispherical shell seen from its pole. At -1 a single rim with its Bryan factor 0.4; turned up, nested latitude circles light one after another toward the pole, each moving less than the one outside it, and the factor falls toward 0.28 so the whole bloom precesses more slowly. At the opening the rim and two circles show.
//
// The model. Three pairs of oscillators in the case's frame, run by a Runge-Kutta step of a sixtieth of a second: the two-lobe mode (p has its lobes on the case's own axes, q is turned by 45 degrees, near 0.6 Hz, the main one, at an energy that wanders between 0.5 and 1.5), a three-lobe overtone (1.7 Hz, at an energy of 0.16) and the one-lobe sway (0.33 Hz). Each pair has its own frequencies and damping, and the case turns at the rate Omega(t), which makes the two oscillators of a pair push on each other: p'' - 2 C Omega q' - C Omega' q + w1^2 p + 2 g1 p' = 0 and q'' + 2 C Omega p' + C Omega' p + w2^2 q + 2 g2 q' = 0, with C = n x the Bryan factor. The factor falls out of the ring's Lagrangian: the tangential motion v = -(w integrated) adds mass that the radial motion alone would not, so the coupling is 2 n / (n^2 + 1) of the radial term and the pattern turns at minus C / n times the case rate, 0.4 for the two-lobe mode, 0.2 for the overtone, exactly 1 for the sway. A stiff amplitude loop of velocity feedback holds each pair near its energy, a quadrature loop damps the travelling-wave part so the waves stay standing, and every eight seconds or so a drive pulse lands along the p axis and shoves all three. The case rate is a critically damped filter of white noise with a seven second memory, softly clipped.
// The flaw is the damping split, g2 - g1 up to 1.0 a second, with a mode split of up to 0.1 rad/s. The mode coupling and the damping split fight, and the stalemate is the dead band: the two-lobe pattern stays pinned near the p axis while |Omega| < sqrt(dg^2 + (dw/2)^2) / C, 0.62 rad/s at the top. Past it the angle runs at about sqrt(Omega^2 - Omega_c^2), the Adler curve, which the simulation reproduces to a few percent, and the energy leans toward the p mode and back so that the amplitude breathes.
// What is drawn. Above, in the lab's frame: the rim at radius 20.5 LED whose displacement w = p cos 2(a - Theta) + q sin 2(a - Theta), exaggerated to 4.4 LED, adds to the overtone's and the sway's, brass where it bulges out and olive where it is pulled in, with three ghost copies of the last quarter second so the lobes read; nested rings at 0.79, 0.57 and 0.34 of the radius, whose amplitude falls as radius^1.6; a dim glow along the lobe directions of each mode (the time-averaged energy of its standing wave, so the corners are lit); and a ring of 24 steel ticks that turns with the case, four bold on its own axes and four medium between. Below, a strip chart of the last 48 seconds, 0.75 s a column, newest on the right: first the two-lobe pattern's angle in the case's frame (it repeats every 180 degrees of mode angle, so the line wraps; flat on the middle line means locked to the case axis), then the true case rate in teal with the gyro's reading, taken from the pattern's drift, in brass over the shaded dead band.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, sqrt, atan2, tanh, hypot, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const TOP = 76;              // rows of the polar view, 0 to 75
const CX = 31.5, CY = 37.5;  // its centre
const R0 = 20.5;             // radius of the rim at rest
const SD = 4.4;              // LED of displacement for an amplitude of one
const NM = 2;                // lobes: the n = 2 flexural mode
const W0 = TAU * 0.6;        // the mode's angular frequency
const TICKS = 24;
const RING_R = [0.34, 0.57, 0.79, 1.0];     // the latitude circles, as fractions of R0
const RING_G = RING_R.map((r) => Math.pow(r, 1.6));
const RING_G3 = RING_R.map((r) => Math.pow(r, 2.4));
const RING_A = [0.5, 0.64, 0.8, 1.0];       // and how bright each is at most
const NG = 3;                // ghost copies
const GLAG = [0.09, 0.18, 0.27];
const GW = [0.36, 0.2, 0.1];
const NR = 40;               // frames kept for the ghosts
const HDT = 0.1, NH = 700;   // chart history: a sample every 0.1 s
const CTIME = 0.75;          // seconds a chart column stands for
const SLEN = 48;             // seconds the chart shows
const STEP = 1 / 60;
const S0T = 1.0;             // the energy the amplitude loop aims at, on average
const W3 = W0 * 2.83;        // the three-lobe mode of a thin ring rings 2.83 times higher
const C3 = 3 * 0.2;          // its mode coupling: n times 2 / (n^2 + 1)
const S3T = 0.16;            // and it is kept at a small energy
const W1 = TAU * 0.33;       // the ring's sway on its stem, the one-lobe mode: the whole ring moves
const S1T = 0.85, SD1 = 3.0; // its energy, and the LED a unit of amplitude moves it
const PQ1 = { w1sq: 0, w2sq: 0, g1: 0, g2: 0, c2om: 0, cdom: 0, agc: 0 };
const CAP = 196;

// chart geometry
const A_C = 92.5, A_H = 11;  // the angle band: centre row and half height
const B_C = 116.5, B_H = 10; // the rate band
const B_S = 9;               // LED for the largest rate the case reaches

// ---- colours, written before the panel's own saturation boost --------------------
const GND = [10, 22, 27], HAZE = [28, 56, 62];
const CGND = [13, 29, 35];
const RAYC = [96, 88, 60];
const BRASS = [198, 168, 118], OLIVE = [150, 144, 100];
const TEAL = [84, 128, 134], TEALP = [118, 170, 176];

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

function put(display, x, y, r, g, b) {
  let R = m00 * r + m01 * g + m02 * b, G = m10 * r + m11 * g + m12 * b, B = m20 * r + m21 * g + m22 * b;
  R = R < 0 ? 0 : R; G = G < 0 ? 0 : G; B = B < 0 ? 0 : B;
  const m = R > G ? (R > B ? R : B) : (G > B ? G : B);
  if (m > CAP) { const s = CAP / m; R *= s; G *= s; B *= s; }
  display.setPixel(x, y, (R + 0.5) | 0, (G + 0.5) | 0, (B + 0.5) | 0);
}

// ---- the polar lookup for the top view ------------------------------------------
const NT = W * TOP;
const RHO = new Float32Array(NT), ANG = new Float32Array(NT);
const C2 = new Float32Array(NT), S2 = new Float32Array(NT), C4 = new Float32Array(NT), S4 = new Float32Array(NT);
const C1A = new Float32Array(NT), S1A = new Float32Array(NT);
const C3A = new Float32Array(NT), S3A = new Float32Array(NT);
for (let y = 0; y < TOP; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const dx = x - CX, dy = y - CY;
    const a = atan2(dy, dx);
    RHO[i] = hypot(dx, dy); ANG[i] = a;
    C2[i] = cos(2 * a); S2[i] = sin(2 * a); C4[i] = cos(4 * a); S4[i] = sin(4 * a);
    C3A[i] = cos(3 * a); S3A[i] = sin(3 * a);
    C1A[i] = cos(a); S1A[i] = sin(a);
  }
}

// ---- the model -------------------------------------------------------------------
function gauss() {
  let u = 0;
  while (u < 1e-9) u = Math.random();
  return sqrt(-2 * Math.log(u)) * cos(TAU * Math.random());
}

function newState() {
  const psi0 = TAU * Math.random();
  const st = {
    p: cos(psi0), q: sin(psi0), pd: 0, qd: 0,
    th: TAU * Math.random(), x: 0.9 * gauss(), v: 0, om: 0, dom: 0, z: gauss(), s0t: 1, m3: { p: 0.3 * cos(psi0 * 1.7), q: 0.3 * sin(psi0 * 1.7), pd: 0, qd: 0 }, m1: { p: 0.6 * cos(psi0 * 2.3), q: 0.6 * sin(psi0 * 2.3), pd: 0, qd: 0 },
    t: 0, acc: 0, nS: 0, kickAt: 4 + 8 * Math.random(),
    psiPrev: 0, psiU: 0, kjump: 0, blank: 0,
    S0: 1, S1: 1, S2: 0, sw: 1,
    ks: [0, 2, 0, 0.06], hue: -9, rt: 0,
    hPsi: new Float32Array(NH), hPr: new Float32Array(NH), hSw: new Float32Array(NH), hS0: new Float32Array(NH),
    hOm: new Float32Array(NH), hRd: new Float32Array(NH), hOc: new Float32Array(NH), hOs: new Float32Array(NH),
    rt_: new Float32Array(NR), rp: new Float32Array(NR), rq: new Float32Array(NR), rth: new Float32Array(NR), rp3: new Float32Array(NR), rq3: new Float32Array(NR), rp1: new Float32Array(NR), rq1: new Float32Array(NR), rn: 0,
    pw: [], sm: [1, 1, 0], sm1: [0.85, 0.85, 0], sm3: [0.16, 0.16, 0], ringW: [0, 0, 0, 1],
  };
  for (let i = 0; i < 12; i++) st.pw.push(TAU * Math.random());
  return st;
}

// what the knobs give
function params(st) {
  const k = st.ks;
  const flaw = k[2];
  const shell = (k[3] + 1) / 2;
  const kb = 0.4 - 0.12 * shell;     // 2 / (n^2 + 1) for the ring, about 0.28 for the shell
  const C = NM * kb;
  const dg = 0.5 * flaw;             // half the difference of the two damping rates
  const dw = 0.1 * flaw;             // the split of the two mode frequencies
  return { oms: 0.22 * k[1], C, dg, dw, kb, oc: hypot(dg, dw / 2) / C };
}

function derivs(p, q, pd, qd, P, out) {
  const L = p * qd - q * pd, r2 = p * p + q * q + 0.05;
  const mu = L / r2;                 // the quadrature loop: a torque against the angular momentum of (p, q)
  out[0] = pd;
  out[1] = qd;
  out[2] = -P.w1sq * p - 2 * P.g1 * pd + P.c2om * qd + P.cdom * q + P.agc * pd + mu * q;
  out[3] = -P.w2sq * q - 2 * P.g2 * qd - P.c2om * pd - P.cdom * p + P.agc * qd - mu * p;
}

const K1 = [0, 0, 0, 0], K2 = [0, 0, 0, 0], K3 = [0, 0, 0, 0], K4 = [0, 0, 0, 0];
const PP = { w1sq: 0, w2sq: 0, g1: 0, g2: 0, c2om: 0, cdom: 0, agc: 0 };
const PQ = { w1sq: 0, w2sq: 0, g1: 0, g2: 0, c2om: 0, cdom: 0, agc: 0 };

function rk4(m, P, h) {
  const p = m.p, q = m.q, pd = m.pd, qd = m.qd;
  derivs(p, q, pd, qd, P, K1);
  derivs(p + 0.5 * h * K1[0], q + 0.5 * h * K1[1], pd + 0.5 * h * K1[2], qd + 0.5 * h * K1[3], P, K2);
  derivs(p + 0.5 * h * K2[0], q + 0.5 * h * K2[1], pd + 0.5 * h * K2[2], qd + 0.5 * h * K2[3], P, K3);
  derivs(p + h * K3[0], q + h * K3[1], pd + h * K3[2], qd + h * K3[3], P, K4);
  m.p += h / 6 * (K1[0] + 2 * K2[0] + 2 * K3[0] + K4[0]);
  m.q += h / 6 * (K1[1] + 2 * K2[1] + 2 * K3[1] + K4[1]);
  m.pd += h / 6 * (K1[2] + 2 * K2[2] + 2 * K3[2] + K4[2]);
  m.qd += h / 6 * (K1[3] + 2 * K2[3] + 2 * K3[3] + K4[3]);
}

// the energy of a mode pair, from the analytic signals of its two oscillators
function energy(m, w1, w2) {
  const Pi = -m.pd / w1, Qi = -m.qd / w2;
  return m.p * m.p + Pi * Pi + m.q * m.q + Qi * Qi;
}

// the angle of the standing wave in mode space
function modeAngle(m, w1, w2) {
  const Pi = -m.pd / w1, Qi = -m.qd / w2;
  return 0.5 * atan2(2 * (m.p * m.q + Pi * Qi), m.p * m.p + Pi * Pi - m.q * m.q - Qi * Qi);
}

function step(st, h, pa) {
  // the case rate: a critically damped filter of white noise, seven seconds of memory
  const tau = 7;
  st.v += (-(2 / tau) * st.v - st.x / (tau * tau)) * h + (0.85 * 2 / Math.pow(tau, 1.5)) * sqrt(h) * gauss();
  st.x += st.v * h;
  const lim = 1.7;
  const tx = tanh(st.x / lim);
  const om = pa.oms * lim * tx;
  st.om = om;
  st.dom = pa.oms * (1 - tx * tx) * st.v;

  // the amplitude loop's set-point drifts, as a real one does with temperature
  st.z += -st.z / 14 * h + sqrt(2 / 14 * h) * gauss();
  st.s0t = 1.0 + 0.55 * tanh(0.8 * st.z);

  const w1 = W0 - pa.dw / 2, w2 = W0 + pa.dw / 2;
  const v1 = W3 - pa.dw / 2, v2 = W3 + pa.dw / 2;
  const m3 = st.m3, m1 = st.m1;
  const u1 = W1 - pa.dw / 4, u2 = W1 + pa.dw / 4;
  PP.agc = cl(2.2 * (1 - energy(st, w1, w2) / st.s0t), -3, 2.2);
  PP.w1sq = w1 * w1; PP.w2sq = w2 * w2;
  PP.g1 = 0.04; PP.g2 = 0.04 + 2 * pa.dg;
  PP.c2om = 2 * pa.C * om; PP.cdom = pa.C * st.dom;
  PQ.agc = cl(2.2 * (1 - energy(m3, v1, v2) / S3T), -3, 2.2);
  PQ.w1sq = v1 * v1; PQ.w2sq = v2 * v2;
  PQ.g1 = 0.04; PQ.g2 = 0.04 + 2 * pa.dg;
  PQ.c2om = 2 * C3 * om; PQ.cdom = C3 * st.dom;

  PQ1.agc = cl(2.2 * (1 - energy(m1, u1, u2) / S1T), -3, 2.2);
  PQ1.w1sq = u1 * u1; PQ1.w2sq = u2 * u2;
  PQ1.g1 = 0.04; PQ1.g2 = 0.04 + 2 * pa.dg;
  PQ1.c2om = 2 * om; PQ1.cdom = st.dom;

  rk4(st, PP, h);
  rk4(m3, PQ, h);
  rk4(m1, PQ1, h);
  st.th += om * h;
  if (st.th > 1e4 || st.th < -1e4) st.th = st.th % TAU;
  st.t += h;

  // a drive pulse: along the p axis, now one way and now the other, with some scatter
  if (st.t >= st.kickAt) {
    const before = modeAngle(st, w1, w2);
    const kap = 0.35 + 0.5 * Math.random(), al = (Math.random() < 0.5 ? 0 : PI) + 0.8 * gauss();
    st.pd += kap * W0 * cos(al);
    st.qd += kap * W0 * sin(al);
    let dj = modeAngle(st, w1, w2) - before;
    while (dj > PI / 2) dj -= PI;
    while (dj < -PI / 2) dj += PI;
    st.kjump += dj;                  // the gyro blanks the step that a pulse makes in the angle
    const k3 = 0.15 + 0.3 * Math.random(), a3 = TAU * Math.random();
    m3.pd += k3 * W3 * cos(a3);
    m3.qd += k3 * W3 * sin(a3);
    const k1 = 0.2 + 0.4 * Math.random(), a1 = TAU * Math.random();
    m1.pd += k1 * W1 * cos(a1);
    m1.qd += k1 * W1 * sin(a1);
    st.kickAt = st.t + 3 + 5 * -Math.log(Math.max(1e-6, Math.random()));
    st.blank = 1.6;
  }

  // frames kept for the ghosts
  const j = st.rn % NR;
  st.rt_[j] = st.t; st.rp[j] = st.p; st.rq[j] = st.q; st.rth[j] = st.th;
  st.rp3[j] = m3.p; st.rq3[j] = m3.q; st.rp1[j] = m1.p; st.rq1[j] = m1.q;
  st.rn++;

  st.acc += h;
  if (st.acc >= HDT) {
    st.acc -= HDT;
    diag(st, w1, w2);
    const n = ++st.nS, i = n % NH;
    st.hPsi[i] = st.psiU; st.hSw[i] = st.sw; st.hS0[i] = st.S0; st.hOm[i] = om;
    st.hOc[i] = pa.oc; st.hOs[i] = 1 / (1.7 * Math.max(pa.oms, 0.2));
    // the gyro's reading: minus the pattern's drift over the last 1.5 s, over the mode coupling
    st.hPr[i] = st.psiU - st.kjump;
    const back = n >= 15 ? st.hPr[(n - 15) % NH] : st.hPr[i];
    // the reading is held while the drive pulse's ringing dies away
    st.blank -= HDT;
    const rd = cl(-(st.hPr[i] - back) / (15 * HDT) / pa.C, -2.2 * pa.oms, 2.2 * pa.oms);
    st.hRd[i] = st.blank > 0 && n > 1 ? st.hRd[(n - 1) % NH] : rd;
  }
}

function diag(st, w1, w2) {
  const Pr = st.p, Pi = -st.pd / w1, Qr = st.q, Qi = -st.qd / w2;
  const s0 = Pr * Pr + Pi * Pi + Qr * Qr + Qi * Qi;
  const s1 = Pr * Pr + Pi * Pi - Qr * Qr - Qi * Qi;
  const s2 = 2 * (Pr * Qr + Pi * Qi);
  st.S0 = s0; st.S1 = s1; st.S2 = s2;
  const psi = 0.5 * atan2(s2, s1);
  let d = psi - st.psiPrev;
  while (d > PI / 2) d -= PI;
  while (d < -PI / 2) d += PI;
  st.psiU += d; st.psiPrev = psi;
  st.sw = sqrt(s1 * s1 + s2 * s2) / (s0 + 1e-6) * cl(s0 / 0.2, 0, 1);
}

function advance(st, dt, pa) {
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  const h = dt / n;
  for (let i = 0; i < n; i++) step(st, h, pa);
}

function setKnobs(st, kv, d, snap) {
  const k = [cl(kv[0], 0, 1), cl(kv[1], 0.4, 4), cl(kv[2], 0, 1), cl(kv[3], -1, 1)];
  st.ks[0] = k[0];
  for (let i = 1; i < 4; i++) st.ks[i] = snap ? k[i] : st.ks[i] + (k[i] - st.ks[i]) * (1 - exp(-d / (i === 2 ? 0.5 : 0.3)));
}

function initState(kv) {
  const st = newState();
  setKnobs(st, kv, 0, true);
  const pa = params(st);
  // a minute of running, so that the chart is full and the picture has met its knobs
  const n = floor((SLEN + 6) / STEP);
  for (let i = 0; i < n; i++) step(st, STEP, pa);
  const w1 = W0 - pa.dw / 2, w2 = W0 + pa.dw / 2;
  diag(st, w1, w2);
  st.sm[0] = st.S0; st.sm[1] = st.S1; st.sm[2] = st.S2;
  return st;
}

export function setup(params_) {
  params_.st = null;
}

export function update(dt, input, params_) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params_.st || (params_.st = initState(kv));
  const d = cl(dt || 0, 0, 0.1);
  setKnobs(st, kv, d, false);
  const pa = params(st);
  st.rt += d;
  if (d > 0) advance(st, d, pa);
  if (abs(st.ks[0] - st.hue) > 0.002) { setHue(st.ks[0]); st.hue = st.ks[0]; }
  // the shell: the nested rings light one after another
  const s = (st.ks[3] + 1) / 2;
  st.ringW[3] = 1;
  st.ringW[2] = sst(0.02, 0.32, s);
  st.ringW[1] = sst(0.3, 0.62, s);
  st.ringW[0] = sst(0.58, 0.9, s);
  // the energy of the standing wave, a little smoothed
  const a = 1 - exp(-d / 0.25);
  st.sm[0] += (st.S0 - st.sm[0]) * a;
  st.sm[1] += (st.S1 - st.sm[1]) * a;
  st.sm[2] += (st.S2 - st.sm[2]) * a;
  smoothStokes(st.sm1, st.m1, W1 - pa.dw / 4, W1 + pa.dw / 4, a);
  smoothStokes(st.sm3, st.m3, W3 - pa.dw / 2, W3 + pa.dw / 2, a);
}

function smoothStokes(sm, m, w1, w2, a) {
  const Pi = -m.pd / w1, Qi = -m.qd / w2;
  sm[0] += (m.p * m.p + Pi * Pi + m.q * m.q + Qi * Qi - sm[0]) * a;
  sm[1] += (m.p * m.p + Pi * Pi - m.q * m.q - Qi * Qi - sm[1]) * a;
  sm[2] += (2 * (m.p * m.q + Pi * Qi) - sm[2]) * a;
}

// ---- the history, read at any time ------------------------------------------------
function histAt(st, arr, t) {
  const f = cl(t, 0, st.nS * HDT) / HDT;
  const i0 = floor(f), fr = f - i0;
  if (i0 >= st.nS) return arr[st.nS % NH];
  return arr[i0 % NH] * (1 - fr) + arr[(i0 + 1) % NH] * fr;
}

// the ghost frame nearest to a time
function ghostAt(st, t) {
  let best = 0, bd = 1e9;
  const n = Math.min(st.rn, NR);
  for (let k = 1; k <= n; k++) {
    const j = (st.rn - k) % NR;
    const e = abs(st.rt_[j] - t);
    if (e < bd) { bd = e; best = j; }
  }
  return best;
}

// ---- drawing ---------------------------------------------------------------------
const gP = new Float64Array(NG + 1), gQ = new Float64Array(NG + 1), gP3 = new Float64Array(NG + 1), gQ3 = new Float64Array(NG + 1), gP1 = new Float64Array(NG + 1), gQ1 = new Float64Array(NG + 1);
// per chart column: angle line low and high, wrap flag, rate lines, dead band, standing-ness, energy
const cAy0 = new Float32Array(W), cAy1 = new Float32Array(W), cAw = new Uint8Array(W);
const cOy0 = new Float32Array(W), cOy1 = new Float32Array(W), cRy0 = new Float32Array(W), cRy1 = new Float32Array(W);
const cOc = new Float32Array(W), cSw = new Float32Array(W);

export function draw(display, params_) {
  if (!params_.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params_);
  const st = params_.st;
  if (st.hue < -100) { setHue(st.ks[0]); st.hue = st.ks[0]; }
  drawPolar(display, st, st.rt, st.pw);
  drawChart(display, st, st.rt, st.pw);
}

function drawPolar(display, st, rt, pw) {
  const th = st.th;
  const c2t = cos(2 * th), s2t = sin(2 * th);
  const c4t = cos(4 * th), s4t = sin(4 * th);
  // the state in the lab's frame: w(a) = Pl cos 2a + Ql sin 2a, and the same with 3 for the overtone
  const c3t = cos(3 * th), s3t = sin(3 * th);
  const Pl = st.p * c2t - st.q * s2t, Ql = st.p * s2t + st.q * c2t;
  const P3 = st.m3.p * c3t - st.m3.q * s3t, Q3 = st.m3.p * s3t + st.m3.q * c3t;
  const c1t = cos(th), s1t = sin(th);
  const P1 = st.m1.p * c1t - st.m1.q * s1t, Q1 = st.m1.p * s1t + st.m1.q * c1t;
  gP[0] = Pl; gQ[0] = Ql; gP3[0] = P3; gQ3[0] = Q3; gP1[0] = P1; gQ1[0] = Q1;
  for (let g = 0; g < NG; g++) {
    const j = ghostAt(st, st.t - GLAG[g]);
    const c = cos(2 * st.rth[j]), s = sin(2 * st.rth[j]);
    gP[g + 1] = st.rp[j] * c - st.rq[j] * s;
    gQ[g + 1] = st.rp[j] * s + st.rq[j] * c;
    const e = cos(3 * st.rth[j]), f = sin(3 * st.rth[j]);
    gP3[g + 1] = st.rp3[j] * e - st.rq3[j] * f;
    gQ3[g + 1] = st.rp3[j] * f + st.rq3[j] * e;
    const h1 = cos(st.rth[j]), h2 = sin(st.rth[j]);
    gP1[g + 1] = st.rp1[j] * h1 - st.rq1[j] * h2;
    gQ1[g + 1] = st.rp1[j] * h2 + st.rq1[j] * h1;
  }
  // lobe energy in the lab's frame, from the smoothed Stokes numbers
  const S0 = st.sm[0];
  const S1l = st.sm[1] * c4t - st.sm[2] * s4t, S2l = st.sm[1] * s4t + st.sm[2] * c4t;
  const eAmp = cl(S0 / S0T, 0.2, 1.4);
  const c6t = cos(6 * th), s6t = sin(6 * th);
  const T1a = st.sm1[1] * c2t - st.sm1[2] * s2t, T1b = st.sm1[1] * s2t + st.sm1[2] * c2t, T1o = st.sm1[0];
  const T3a = st.sm3[1] * c6t - st.sm3[2] * s6t, T3b = st.sm3[1] * s6t + st.sm3[2] * c6t, T3o = st.sm3[0];
  const rw = st.ringW;
  // the ring swells and shrinks a little over minutes, as warm metal does
  const Rw = R0 * (1 + 0.04 * sin(TAU * rt / 89 + pw[8]) + 0.03 * sin(TAU * rt / 137 + pw[9]));
  const sg = 0.95, sh = 3.0;

  for (let y = 0; y < TOP; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const rho = RHO[i], c2 = C2[i], s2 = S2[i];
      // ground and haze
      const an = ANG[i];
      const hb = 0.42 + 0.58 * exp(-(rho * rho) / (30 * 30)) +
        0.22 * sin(TAU * (rt / 83) + an + rho / 21 + pw[0]) + 0.2 * sin(TAU * (rt / 127) + 2 * an - rho / 17 + pw[1]) +
        0.17 * sin(TAU * (rt / 191) + 3 * an + rho / 13 + pw[5]) + 0.17 * sin(TAU * (rt / 263) - an + rho / 9 + pw[6]);
      const hz = cl(hb, 0, 1);
      let r = GND[0] + (HAZE[0] - GND[0]) * hz, g = GND[1] + (HAZE[1] - GND[1]) * hz, b = GND[2] + (HAZE[2] - GND[2]) * hz;
      // the four lobe directions
      const en = cl((S0 + C4[i] * S1l + S4[i] * S2l) / (2 * S0T), 0, 1.4);
      const rf = (0.45 + 0.55 * exp(-((rho - 24) * (rho - 24)) / (18 * 18))) * sst(5, 16, rho);
      const ra = cl(0.24 * en * rf * (0.5 + 0.5 * eAmp), 0, 0.45);
      r += (RAYC[0] - r) * ra; g += (RAYC[1] - g) * ra; b += (RAYC[2] - b) * ra;
      // and the glow of the sway (two lobes) and of the overtone (six), in teal
      const c3a = C3A[i], s3a = S3A[i];
      const e1 = cl((T1o + C2[i] * T1a + S2[i] * T1b) / (2 * S1T), 0, 1.5);
      const e3 = cl((T3o + (c3a * c3a - s3a * s3a) * T3a + 2 * c3a * s3a * T3b) / (2 * S3T), 0, 1.5);
      const rb = cl(0.17 * (e1 + 0.8 * e3) * rf, 0, 0.4);
      r += (TEAL[0] - r) * rb; g += (TEAL[1] - g) * rb; b += (TEAL[2] - b) * rb;

      // the case's ticks
      if (rho > 23.5 && rho < 32) {
        const u0 = (ANG[i] - th) / (TAU / TICKS) + 0.5;
        const k0 = floor(u0);
        const across = abs(u0 - k0 - 0.5) * (TAU / TICKS) * rho;
        const idx = ((k0 % TICKS) + TICKS) % TICKS;
        const bold = idx % 6 === 0, med = !bold && idx % 3 === 0;
        const hw = bold ? 1.6 : med ? 1.2 : 1.0;
        const r0 = bold ? 24.0 : med ? 25.4 : 27.0, r1 = bold ? 31.2 : med ? 30.8 : 30.2;
        const ta = sst(hw + 0.5, hw - 0.5, across) * sst(r0 - 0.5, r0 + 0.5, rho) * sst(r1 + 0.5, r1 - 0.5, rho);
        if (ta > 0.001) {
          const c = bold ? TEALP : TEAL;
          const k = ta * (bold ? 0.95 : med ? 0.85 : 0.6);
          r += (c[0] - r) * k; g += (c[1] - g) * k; b += (c[2] - b) * k;
        }
      }

      // the rings, the inner ones first and the rim last with its ghosts under it
      const c3 = C3A[i], s3 = S3A[i], c1 = C1A[i], s1 = S1A[i];
      const rr = rho > 3 ? rho : 3;
      for (let j = 0; j < 4; j++) {
        const wj = rw[j];
        if (wj < 0.01) continue;
        const a2 = RING_G[j] * SD, a3 = RING_G3[j] * SD, Rj = RING_R[j] * Rw;
        if (abs(rho - Rj) > (a2 + a3 + SD1) * 1.8 + 7) continue;
        const wv = Pl * c2 + Ql * s2, wv3 = P3 * c3 + Q3 * s3;
        const disp = a2 * wv + a3 * wv3;
        // the sway moves every circle by the same amount, the whole ring at once
        const dr = a2 * 2 * (-Pl * s2 + Ql * c2) + a3 * 3 * (-P3 * s3 + Q3 * c3) + SD1 * (-P1 * s1 + Q1 * c1);
        const sway = SD1 * (P1 * c1 + Q1 * s1);
        const dd = (rho - Rj - disp - sway) / sqrt(1 + (dr * dr) / (rr * rr));
        const al = cl((exp(-(dd * dd) / (2 * sg * sg)) + 0.22 * exp(-(dd * dd) / (2 * sh * sh))) * RING_A[j] * wj, 0, 1);
        if (j === 3) {
          for (let q = NG; q >= 1; q--) {
            const dq = a2 * (gP[q] * c2 + gQ[q] * s2) + a3 * (gP3[q] * c3 + gQ3[q] * s3);
            const drq = a2 * 2 * (-gP[q] * s2 + gQ[q] * c2) + a3 * 3 * (-gP3[q] * s3 + gQ3[q] * c3) + SD1 * (-gP1[q] * s1 + gQ1[q] * c1);
            const ddq = (rho - Rj - dq - SD1 * (gP1[q] * c1 + gQ1[q] * s1)) / sqrt(1 + (drq * drq) / (rr * rr));
            const lq = exp(-(ddq * ddq) / (2 * sg * sg)) * GW[q - 1];
            if (lq > 0.01) {
              const tq = cl(0.5 + 0.12 * dq, 0, 1);
              r += (OLIVE[0] + (BRASS[0] - OLIVE[0]) * tq - r) * lq;
              g += (OLIVE[1] + (BRASS[1] - OLIVE[1]) * tq - g) * lq;
              b += (OLIVE[2] + (BRASS[2] - OLIVE[2]) * tq - b) * lq;
            }
          }
        }
        if (al < 0.003) continue;
        const tint = cl(0.5 + 0.12 * disp, 0, 1);
        r += (OLIVE[0] + (BRASS[0] - OLIVE[0]) * tint - r) * al;
        g += (OLIVE[1] + (BRASS[1] - OLIVE[1]) * tint - g) * al;
        b += (OLIVE[2] + (BRASS[2] - OLIVE[2]) * tint - b) * al;
      }
      put(display, x, y, r, g, b);
    }
  }
}

function drawChart(display, st, rt, pw) {
  const T = st.t;
  for (let x = 0; x < W; x++) {
    const te = T - (W - 1 - x) * CTIME;
    let ya0 = 1e9, ya1 = -1e9, yo0 = 1e9, yo1 = -1e9, yr0 = 1e9, yr1 = -1e9, sw = 0, am = 0, oc = 0;
    for (let k = 0; k < 5; k++) {
      const t = te - CTIME * (1 - k / 4);
      const psi = histAt(st, st.hPsi, t);
      const ya = A_C - (psi - PI * Math.round(psi / PI)) * (A_H / (PI / 2));
      const sc = histAt(st, st.hOs, t);
      const yo = B_C - cl(histAt(st, st.hOm, t) * sc, -1.1, 1.1) * B_S;
      const yr = B_C - cl(histAt(st, st.hRd, t) * sc, -1.1, 1.1) * B_S;
      if (ya < ya0) ya0 = ya;
      if (ya > ya1) ya1 = ya;
      if (yo < yo0) yo0 = yo;
      if (yo > yo1) yo1 = yo;
      if (yr < yr0) yr0 = yr;
      if (yr > yr1) yr1 = yr;
      sw += histAt(st, st.hSw, t) / 5;
      am += histAt(st, st.hS0, t) / 5;
      oc += histAt(st, st.hOc, t) * sc / 5;
    }
    cAy0[x] = ya0; cAy1[x] = ya1; cAw[x] = ya1 - ya0 > A_H * 1.1 ? 1 : 0;
    cOy0[x] = yo0; cOy1[x] = yo1; cRy0[x] = yr0; cRy1[x] = yr1;
    cOc[x] = oc * B_S; cSw[x] = cl(0.3 + 0.7 * sw, 0, 1) * cl(0.4 + 0.7 * am, 0, 1);
  }
  const hs = 0.5 + 0.5 * sin(TAU * rt / 131 + pw[2]);
  const g2 = (v) => exp(-(v * v) / (2 * 0.85 * 0.85));
  for (let y = TOP; y < H; y++) {
    const inA = y >= A_C - A_H - 1 && y <= A_C + A_H + 1;
    const inB = y >= B_C - B_H - 1 && y <= B_C + B_H + 1;
    for (let x = 0; x < W; x++) {
      const mod = 0.22 * sin(TAU * (rt / 113 + x / 120 + y / 150) + pw[3]) + 0.19 * sin(TAU * (rt / 181 - x / 80 + y / 100) + pw[4]) +
        0.16 * sin(TAU * (rt / 241 + x / 60 - y / 70) + pw[7]);
      const gl = cl(0.95 + (inA || inB ? 0.25 : 0) + mod + 0.12 * hs * (1 - (y - TOP) / (H - TOP)), 0.5, 1.5);
      let r = CGND[0] * gl, g = CGND[1] * gl, b = CGND[2] * gl;
      const age = 0.55 + 0.45 * (x / (W - 1));

      // the rule that parts the two views
      const rl = 0.5 * exp(-((y - (TOP + 0.5)) * (y - (TOP + 0.5))) / (2 * 0.9 * 0.9));
      r += (TEAL[0] - r) * rl; g += (TEAL[1] - g) * rl; b += (TEAL[2] - b) * rl;

      if (inA) {
        // guides: the p axis in the middle, the q axis at both edges
        const ga = 0.34 * g2(y - A_C) + 0.2 * Math.max(g2(y - (A_C - A_H)), g2(y - (A_C + A_H)));
        r += (TEAL[0] - r) * ga; g += (TEAL[1] - g) * ga; b += (TEAL[2] - b) * ga;
        // the angle line; where it wraps round the band, only the points are lit
        const y0 = cAy0[x], y1 = cAy1[x];
        const dist = cAw[x] ? Math.min(abs(y - y0), abs(y - y1)) : y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
        const al = exp(-(dist * dist) / (2 * 1.05 * 1.05)) * cSw[x] * age;
        r += (BRASS[0] - r) * al; g += (BRASS[1] - g) * al; b += (BRASS[2] - b) * al;
      } else if (inB) {
        // the dead band, and the zero line
        const oc = cOc[x], dy = abs(y - B_C);
        const dba = 0.22 * sst(oc + 0.6, oc - 0.6, dy) + (oc > 0.8 ? 0.4 * exp(-((dy - oc) * (dy - oc)) / (2 * 0.6 * 0.6)) : 0);
        const tk = dba + 0.28 * g2(dy);
        r += (TEAL[0] - r) * tk; g += (TEAL[1] - g) * tk; b += (TEAL[2] - b) * tk;
        // the true rate in teal, wider
        const o0 = cOy0[x], o1 = cOy1[x];
        const dO = y < o0 ? o0 - y : y > o1 ? y - o1 : 0;
        const lo = exp(-(dO * dO) / (2 * 1.35 * 1.35)) * age * 0.9;
        r += (TEALP[0] - r) * lo; g += (TEALP[1] - g) * lo; b += (TEALP[2] - b) * lo;
        // the gyro's reading in brass
        const r0 = cRy0[x], r1 = cRy1[x];
        const dR = y < r0 ? r0 - y : y > r1 ? y - r1 : 0;
        const ar = exp(-(dR * dR) / (2 * 0.8 * 0.8)) * cSw[x] * age;
        r += (BRASS[0] - r) * ar; g += (BRASS[1] - g) * ar; b += (BRASS[2] - b) * ar;
      }
      put(display, x, y, r, g, b);
    }
  }
}
