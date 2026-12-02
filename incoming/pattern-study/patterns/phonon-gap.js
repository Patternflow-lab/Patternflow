// ===== Patternflow pattern =====
// Title:   Phonon Gap
// Family:  phononic
// Idea:    A chirp is driven into a chain of 64 masses, alternately light and heavy, that is really integrated in time, and the panel is the chain's own space-time plot, one column to a mass and the newest row on top, so that coral and turquoise ribbons run down the chain while the pitch sits in the acoustic band, crowd into fine stripes as it nears the band edge, are shut out within a few columns once it is in the forbidden gap, turn to a fine column-by-column checker in the optical band, and ring one lightened mass of the chain on its own when the pitch crosses the gap.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the diatomic chain of alternating masses and its acoustic and optical branches with a gap between them (Max Born and Theodore von Karman, 1912, from memory; the dispersion as Charles Kittel sets it out in Introduction to Solid State Physics, from memory); waves in periodic structures (Leon Brillouin, Wave Propagation in Periodic Structures, 1946); band gaps of phononic crystals (Kushwaha, Halevi, Dobrzynski and Djafari-Rouhani, 1993, from memory); the mode that a light or heavy impurity pulls into the gap of a lattice (I. M. Lifshitz, and Montroll and Potts, 1950s, from memory); the velocity Verlet step (Swope, Andersen, Berens and Wilson, 1982, from memory) and its Langevin splitting into kick, drift, friction with noise, drift, kick (Leimkuhler and Matthews, 2013, from memory). Original here: the chirp as a lamp that sweeps over the band structure, its pitch spaced in octaves through the acoustic band and held longest at the gap's lower edge, the two quiet extra voices, the packets of loudness, the warm and cool wash, the heavy-site defect at column 11 and the colours; pattern round 318.
// Round:   318
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Sweep=0.6..6, Mass ratio=-1..1, Defect=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns both colours round the wheel together with their brightness kept, so the two signs of the displacement stay opposite colours. At 0 a positive displacement is coral that goes to amber where it is largest and a negative one is turquoise that goes to mint; at 0.5 they have gone half way round to a green and a rose; at 1 they are back where they began. The ground stays a deep plum.
// Knob 2: Sweep. 0.6 to 6, opening at 2. How fast the pitch of the chirp travels over the band structure: 0.3 times the opening pace at 0.6 and 3 times at 6. At the opening pace one pass from the lowest pitch to the top of the optical band takes between about 10 and 30 seconds, because the sweep is a triangle of 47 s whose speed wanders by up to a half either way and whose turning points wander too. The chain runs for 9 seconds before the first picture at the pace the knob gives, timed to end at the same place in the sweep, so the older rows of the first picture already show it: at 0.6 the pitch has hardly moved down them and at 6 it has run through most of the band.
// Knob 3: Mass ratio. -1 to 1, opening at 0. The heavy masses are r times the light ones, with r = 2.1 x 1.65^knob, so 1.27 at -1, 2.1 where it opens and 3.47 at 1. In units where a light mass and a spring are 1 the acoustic band runs from 0.17 up to sqrt(2/r + 0.03) and the optical band from 1.425 up to sqrt(2 + 2/r + 0.03). At 1.27 the gap is a notch from 1.27 to 1.425 and the picture is mostly travelling waves; at 2.1 it runs from 0.99 to 1.425; at 3.47 it runs from 0.78 to 1.425, the acoustic ribbons slow from 0.93 to 0.67 sites a time unit, the tails fall off faster and the defect is harder to ring.
// Knob 4: Defect. -1 to 1, opening at 0.06. The heavy mass in column 11 is made lighter: its mass is r (1 - 0.85 s) with s = (knob + 1) / 2. At -1 there is no defect; at 0.06 it is 0.55 r, which for r = 2.1 is 1.15, about as light as a light mass; at 1 it is 0.15 r. A lightened heavy mass pulls a mode out of the top of the acoustic band into the gap. For r = 2.1 that mode stands at 1.044 where the knob opens and 1.174 at 1, up from the band edge at 0.991. Low, the chain is clean; high, the column rings sharper and lasts longer and the acoustic waves near the top of their band scatter off it.
//
// The model. The chain is 64 masses in a row, site 0 first. The even sites have mass 1 and the odd sites mass r, and neighbours are joined by springs of stiffness 1. Every mass is also tied to a fixed frame by a spring of 0.03 times its own mass, which adds 0.03 to every squared frequency and keeps the slowest waves from taking the picture over. The squared frequencies are then 0.03 + 1 + 1/r - or + sqrt((1 + 1/r)^2 - 4 sin^2(q) / r), q being the phase a wave gains from one site to the next. The lower branch is acoustic, neighbours moving together, and ends at the zone edge in sqrt(2/r + 0.03) where only the heavy masses move. The upper branch is optical, neighbours moving against each other, and starts at the zone edge in sqrt(2 + 0.03) = 1.425 where only the light masses move. In between no wave exists: a drive there loses a factor e^-kappa from each mass to the next, with cosh(kappa) = sqrt(r s (2 + 2/r - s) / 4) and s the squared frequency less 0.03, and at the middle of the gap for r = 2.1 that is a drop to 0.7 of the amplitude with every mass. A check with a steady drive at one pitch after another bears this out. For r = 2.1 waves reach column 38 for pitches from 0.20 to 0.95 and from 1.45 to 1.70, and nothing does for 1.00 to 1.40 or from 1.75, against the prediction of 0.17 to 0.99 and 1.425 to 1.727.
// The chain is integrated in time by velocity Verlet in its Langevin form, six steps for each row, 30 rows a second, with one model time unit lasting 1/30 s. A wave of long wavelength then goes sqrt(2/(1 + r)) sites a time unit, 24 sites a second at r = 2.1, so a front crosses the 64 columns in 2.7 s at the opening, in about 2.3 s at 1.27 and 3.2 s at 3.47, and as the pitch rises toward the band edge the fronts slow and the stripes crowd. The first mass is pushed through a dashpot of 1.3, which is about the impedance of the chain at low pitch for r = 2.1, by a piston of stroke 1.7 whose velocity follows the chirp. A piston of fixed stroke keeps the wave steady over the band, and the dashpot takes waves that come back instead of throwing them out again. The last 8 masses carry a damping that rises with the square of the distance to 0.9, so the far end eats the waves with a little reflection left at long wavelengths. Everywhere there is a drag of 0.005 and a damping between neighbours of 0.0025 that takes the short waves first. Each mass also gets a Langevin kick of strength 0.01, the thermal bath, which keeps every region alive that the drive does not reach: in the gap it stands at about 0.12 against about 0.55 for the chirp. A bath puts the same energy in every mode and the slow modes then show most, so what it draws is soft broad blobs and not fine speckle. If a state ever goes non-finite the chain is set to rest.
// The chirp is not one steady voice. Its sweep position is a triangle of 47 s with rounded corners, whose pace is 1 plus 0.32 and 0.2 of two sines (83 and 32 s), and whose centre and reach wander on four more (211, 133, 97 and 173 s). That position sets the pitch in four stretches: through the acoustic band in steps of equal ratio from 0.24 to the band top, the first half of the position, which holds the chirp longest at the low pitches where the ribbons are broad; across the gap in the next 14 %, with the lower edge, where the defect's mode stands, taking the longer; through the optical band in the next 16 %; and on above its top to 1.1 times it, in the last 20 %, where nothing propagates. Over 900 s the sweep spends about 57 % of its time in the acoustic band, 14 % in the gap, 19 % in the optical band and 10 % above it. The loudness runs on nine sines of 1.3 to 15.7 s and now and then thins almost out, so that the wave comes in packets; the pitch wobbles by up to 15 % on three more. A second quiet voice sits at about 0.36 and wanders between 0.21 and 0.51 on three sines, with a loudness of its own on two more (19 and 32 s) that averages 0.33 against the chirp's 0.75. A third voice, quieter and higher, sits at about 0.55 and wanders between 0.42 and 0.68, averaging 0.2. A single steady chirp leaves the panel dark while its pitch is in the gap or above the band, and it draws the same scenes again each time it comes round to the same pitch. The two extra voices, the packets and the wobble are here against both: the low voices go on through the gap, and all of them together never line up twice.
// What is drawn. The 64 columns are the 64 masses, left to right from the driver. Row 0 is the newest row, each row below it is one 30th of a second older and the 128 rows hold 4.3 s. A positive displacement is coral going to amber and a negative one turquoise going to mint on a dark plum ground, and the brightness of a LED is the displacement over 1.5 raised to 0.66, which lifts the quiet tails and the bath but keeps the strong waves from washing out. A gain between 0.75 and 1.5, set by how bright the last 20 s have been, lifts a long quiet stretch and eases a long loud one. Acoustic waves show as broad ribbons at about 45 degrees, optical ones as a checker in which neighbouring columns are opposite, the gap as a shut-out that creeps a few columns in from the driver, and the defect as a column of horizontal bands in column 11 that rings after the pitch has gone by. A slow wash of four plane waves of 23, 31, 47 and 71 s goes over the panel and lifts the coral and lowers the turquoise where it is positive and the reverse where it is negative, by up to 0.9 of the displacement, so that the picture slides between warm and cool light. Every colour is written as it should look on the panel and sent out with its chroma divided by the panel's 1.62.
// Where the code departs from the physics. The driver is a piston, not a force, and its stroke is held fixed across the band. The chirp has two extra voices, loudness packets and a pitch wobble, which a plain lamp does not have. The sweep is spaced in octaves in the acoustic band and not at an even rate of frequency, and it crosses the gap and the optical band at the pace that suits the picture. Turning the mass ratio or the defect changes the masses of a running chain, which puts a little energy in. The defect sits at column 11 and not at 40: at column 40 the drive's tail through the gap has fallen to about 1e-6 of its start and nothing rings, and at column 11 it is strong enough to ring the column at r = 2.1, as a thin thread of alternating dots, and about twenty times weaker at r = 3.47, where the tail dies faster. The localised mode is pulled out of the acoustic band by a lighter heavy mass and so lies in the lower part of the gap, 0.99 to about 1.17 at r = 2.1; a heavier light mass would reach higher in the gap, but it blocks most of the optical band. The tether adds a lower edge to the acoustic band. The thermal kick acts on each mass alone and the damping between neighbours is not balanced against it, so the chain is cooler at short wavelengths than a true bath would be. The defect mass has no drag and no kick of its own. The wash is a lamp thrown over the picture and the slow gain is a hand on a dial; neither is part of the chain.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, sqrt, pow, asin, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const N = 64;                  // masses
const OMG = 30;                // model time units a second
const SUB = 6;                 // steps of the chain for each row
const DT = OMG / 30 / SUB;
const ROWS = 128;
const DS = 11;                 // the defect, an odd site and so a heavy one
const PREROLL = 9;             // seconds the chain runs before the first picture
const TS_OPEN = 28;            // where the sweep stands at the start, in seconds of sweep time

const GAM0 = 0.005;            // drag on every mass
const WS2 = 0.03;              // tether to the frame, per unit mass
const ETA = 0.0025;            // damping between neighbours
const CD = 1.3;                // the dashpot between the piston and the first mass
const GAMX = 0.9;              // damping at the very end of the chain
const NLAY = 8;                // masses in the absorbing layer
const TEMP = 1e-2;             // the bath
const AMP = 1.7;               // stroke of the piston

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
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

// ---- the colours: a positive displacement and a negative one, from the ground up ----
const POS = [
  [0.00, 16, 9, 24],
  [0.18, 86, 34, 60],
  [0.45, 190, 70, 72],
  [0.75, 236, 120, 80],
  [0.92, 246, 152, 92],
  [1.00, 252, 190, 124],
];
const NEG = [
  [0.00, 16, 9, 24],
  [0.18, 22, 52, 78],
  [0.45, 24, 124, 138],
  [0.75, 50, 190, 186],
  [0.92, 82, 216, 206],
  [1.00, 150, 240, 224],
];
const NL = 256;
function fillRamp(lut, stops) {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
}
function buildColours(st, hue) {
  setHue(hue);
  fillRamp(st.lutP, POS);
  fillRamp(st.lutN, NEG);
  st.hueNow = hue;
}

// ---- the chain -------------------------------------------------------------------
const omegaTop = (r) => sqrt(2 * (1 + 1 / r) + WS2);
const omegaAc = (r) => sqrt(2 / r + WS2);

function initState() {
  return {
    x: new Float64Array(N), v: new Float64Array(N), a: new Float64Array(N),
    im: new Float64Array(N), c1: new Float64Array(N), c2: new Float64Array(N),
    hist: new Float32Array(ROWS * N), head: 0,
    lutP: new Float32Array((NL + 1) * 3), lutN: new Float32Array((NL + 1) * 3),
    mb: 0.4, hueNow: -1, phase: 0, phase2: 0, phase3: 0, w3: 0.55, amp3: 0.2, acc: 0, ts: 0, rt: 0,
    r: 2, s: 0.5, sp: 1, w: 0.5, w2: 0.36, amp: 1, amp2: 0.3, wob: 1,
  };
}
const knobsOf = (kv) => [cl(kv[0], 0, 1), cl(kv[1], 0.6, 6), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
const rOf = (k3) => 2.1 * pow(1.65, k3);
const sOf = (k4) => 0.5 + 0.5 * k4;

function setMasses(st) {
  const r = st.r, md = r * (1 - 0.85 * st.s);
  for (let i = 0; i < N; i++) st.im[i] = 1 / (i === DS ? md : (i & 1 ? r : 1));
  for (let i = 0; i < N; i++) {
    const t = i - (N - NLAY - 0.5);
    const g = i === DS ? 0 : GAM0 + (t > 0 ? GAMX * (t / NLAY) * (t / NLAY) : 0);
    const e = exp(-g * DT);
    st.c1[i] = e;
    st.c2[i] = sqrt(TEMP * st.im[i] * (1 - e * e));
  }
}

// how loud the chirp is: nine slow sines, so the wave comes in packets of every length and now and then thins almost out
const LT = [1.3, 1.9, 2.6, 3.4, 4.5, 6.0, 8.1, 11.3, 15.7];
const LA = [0.20, 0.22, 0.22, 0.22, 0.20, 0.18, 0.16, 0.14, 0.12];
const LP = [0.6, 2.9, 4.4, 1.2, 5.3, 3.4, 0.2, 4.9, 2.2];
function loudness(t) {
  let m = 0;
  for (let k = 0; k < 9; k++) m += LA[k] * sin(TAU * t / LT[k] + LP[k]);
  return max(0.05, 0.75 + 0.8 * m);
}
// how far the pitch wanders from the sweep
function wobble(t) {
  return 1 + 0.07 * sin(TAU * t / 5.3 + 1.1) + 0.05 * sin(TAU * t / 8.9 + 3.7) + 0.03 * sin(TAU * t / 3.1 + 5.5);
}
// the second voice: its pitch, and how loud it is
function bassPitch(t) {
  return 0.36 + 0.07 * sin(TAU * t / 37.0 + 2.1) + 0.05 * sin(TAU * t / 61.3 + 0.4) + 0.03 * sin(TAU * t / 23.9 + 4.8);
}
function bassLoud(t) {
  return 1.5 * (0.22 + 0.16 * sin(TAU * t / 19.3 + 0.9) + 0.08 * sin(TAU * t / 31.7 + 3.3));
}
// and a third, quieter and higher
function highPitch(t) {
  return 0.55 + 0.06 * sin(TAU * t / 29.3 + 5.1) + 0.04 * sin(TAU * t / 47.9 + 1.7) + 0.03 * sin(TAU * t / 17.3 + 3.9);
}
function highLoud(t) {
  return 0.20 + 0.14 * sin(TAU * t / 13.7 + 2.4) + 0.08 * sin(TAU * t / 26.9 + 0.3);
}

// where the sweep stands, from 0 to 1: a triangle with rounded corners, uneven in pace, whose centre and reach drift
const TS = [47, 83.3, 31.7, 211, 133, 97, 173];
const PH = [1.3, 4.1, 2.2, 0.7, 5.2, 3.3, 1.9];
const CORNER = (2 / PI) * asin(0.93);
function sweepPos(ts) {
  const th = TAU * ts / TS[0] * (1 + 0.32 * sin(TAU * ts / TS[1] + PH[0]) + 0.2 * sin(TAU * ts / TS[2] + PH[1])) + PH[2];
  const tri = (2 / PI) * asin(0.93 * sin(th)) / CORNER;
  const c = 0.46 + 0.06 * sin(TAU * ts / TS[3] + PH[3]) + 0.04 * sin(TAU * ts / TS[4] + PH[4]);
  const a = 0.38 + 0.07 * sin(TAU * ts / TS[5] + PH[5]) + 0.04 * sin(TAU * ts / TS[6] + PH[6]);
  return cl(c + a * tri, 0.02, 1);
}
// the pitch for a sweep position: octaves through the acoustic band, the lower edge of the gap taking its time, then
// straight through the optical band and on above its top
function chirpPitch(u, r) {
  const wlo = 0.24, wa = omegaAc(r), wo = sqrt(2 + WS2), wt = omegaTop(r), whi = 1.1 * wt;
  const s1 = 0.50, s2 = 0.64, s3 = 0.80;
  if (u < s1) return wlo * pow(wa / wlo, pow(u / s1, 1.35));
  if (u < s2) return wa + (wo - wa) * pow((u - s1) / (s2 - s1), 1.8);
  if (u < s3) return wo + (wt - wo) * ((u - s2) / (s3 - s2));
  return wt + (whi - wt) * ((u - s3) / (1 - s3));
}

const normal = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

function force(x, v, a, im) {
  a[0] = (x[1] - x[0]) * im[0] - WS2 * x[0];
  for (let i = 1; i < N - 1; i++) a[i] = (x[i - 1] + x[i + 1] - 2 * x[i] + ETA * (v[i - 1] + v[i + 1] - 2 * v[i])) * im[i] - WS2 * x[i];
  a[N - 1] = (x[N - 2] - x[N - 1] + ETA * (v[N - 2] - v[N - 1])) * im[N - 1] - WS2 * x[N - 1];
}

// kick, drift, friction with noise, drift, kick
function steps(st, n) {
  const x = st.x, v = st.v, a = st.a, im = st.im, c1 = st.c1, c2 = st.c2;
  const wd = chirpPitch(st.w, st.r) * st.wob, wd2 = st.w2, wd3 = st.w3;
  const e0 = exp(-CD * im[0] * DT);
  for (let k = 0; k < n; k++) {
    st.phase += wd * DT;
    if (st.phase > 1e4) st.phase -= TAU * floor(st.phase / TAU);
    st.phase2 += wd2 * DT;
    if (st.phase2 > 1e4) st.phase2 -= TAU * floor(st.phase2 / TAU);
    st.phase3 += wd3 * DT;
    if (st.phase3 > 1e4) st.phase3 -= TAU * floor(st.phase3 / TAU);
    const vd = -AMP * (st.amp * wd * sin(st.phase) + st.amp2 * wd2 * sin(st.phase2) + st.amp3 * wd3 * sin(st.phase3));
    force(x, v, a, im);
    for (let i = 0; i < N; i++) v[i] += 0.5 * DT * a[i];
    for (let i = 0; i < N; i++) x[i] += 0.5 * DT * v[i];
    v[0] = vd + (v[0] - vd) * e0;
    for (let i = 1; i < N; i++) v[i] = c1[i] * v[i] + c2[i] * normal();
    for (let i = 0; i < N; i++) x[i] += 0.5 * DT * v[i];
    force(x, v, a, im);
    for (let i = 0; i < N; i++) v[i] += 0.5 * DT * a[i];
  }
  let bad = false;
  for (let i = 0; i < N; i++) if (!(abs(x[i]) < 50) || !(abs(v[i]) < 50)) bad = true;
  if (bad) { x.fill(0); v.fill(0); }
}

function pushRow(st) {
  const o = st.head * N;
  for (let i = 0; i < N; i++) st.hist[o + i] = st.x[i];
  st.head = (st.head + 1) % ROWS;
}

function advance(st, d, kv) {
  const sm = (tau) => 1 - exp(-d / tau);
  st.r += (rOf(kv[2]) - st.r) * sm(0.4);
  st.s += (sOf(kv[3]) - st.s) * sm(0.3);
  st.sp += (kv[1] / 2 - st.sp) * sm(0.3);
  st.rt += d;
  st.ts += d * st.sp;
  st.w = sweepPos(st.ts);
  st.amp = loudness(st.rt);
  st.wob = wobble(st.rt);
  st.w2 = bassPitch(st.rt);
  st.amp2 = bassLoud(st.rt);
  st.w3 = highPitch(st.rt);
  st.amp3 = highLoud(st.rt);
  setMasses(st);
  st.acc += d * 30;
  let n = floor(st.acc);
  st.acc -= n;
  if (n > 6) n = 6;
  for (let k = 0; k < n; k++) {
    steps(st, SUB);
    pushRow(st);
  }
  // how bright the picture has been on average over the last 20 s or so, for the gain in draw
  const o = ((st.head - 1 + ROWS) % ROWS) * N;
  let sum = 0;
  for (let i = 0; i < N; i++) { const m = abs(st.hist[o + i]) / XS; sum += m >= 1 ? 1 : pow(m, PW); }
  st.mb += (sum / N - st.mb) * sm(20);
}

// ---- hooks -----------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = knobsOf((input && input.knobValues) || [0, 2, 0, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState();
    st.r = rOf(kv[2]); st.s = sOf(kv[3]); st.sp = kv[1] / 2;
    st.ts = TS_OPEN - PREROLL * st.sp;
    setMasses(st);
    for (let i = 1; i < N; i++) st.v[i] = sqrt(TEMP * st.im[i]) * normal();
    buildColours(st, kv[0]);
    // The chain runs for 9 s before the first picture with the knobs as given, and the sweep is timed to stand at
    // TS_OPEN when it ends, so the first picture shows the pace the Sweep knob chose in the pitch of its older rows.
    const rows = floor(PREROLL * 30);
    for (let k = 0; k < rows; k++) advance(st, 1 / 30, kv);
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  if (abs(kv[0] - st.hueNow) > 0.002) buildColours(st, kv[0]);
  advance(st, d, kv);
}

// ---- drawing ---------------------------------------------------------------------
const CAP = 205;      // no channel goes above this
const XS = 1.5;       // the displacement that fills a LED
const PW = 0.66;      // the compression

// A slow wash of four plane waves, each with its own direction, length and pace, goes over the panel. Where it is
// positive the coral shows brighter and the turquoise dimmer, where it is negative the other way, by up to WASH.
const WASH = 0.9;
const WV = [
  { lx: 37, ly: 53, T: -23, p: 0.9, a: 0.30 },
  { lx: -61, ly: 41, T: 31, p: 3.8, a: 0.28 },
  { lx: 29, ly: -97, T: 47, p: 5.6, a: 0.22 },
  { lx: 83, ly: 33, T: -71, p: 2.4, a: 0.20 },
];
const NW = WV.length;
const colS = new Float32Array(NW * W), colC = new Float32Array(NW * W);
const rowS = new Float32Array(NW * H), rowC = new Float32Array(NW * H);
const gain = new Float32Array(W);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const hist = st.hist, lp = st.lutP, ln = st.lutN;
  // a gain that lifts a long quiet stretch and eases a long loud one, within 0.75 and 1.5
  const ag = cl(pow(0.40 / st.mb, 1.3), 0.75, 1.5) / XS;
  for (let k = 0; k < NW; k++) {
    const w = WV[k];
    for (let x = 0; x < W; x++) { const a = TAU * x / w.lx; colS[k * W + x] = sin(a); colC[k * W + x] = cos(a); }
    for (let y = 0; y < H; y++) { const b = TAU * (y / w.ly - st.rt / w.T) + w.p; rowS[k * H + y] = sin(b); rowC[k * H + y] = cos(b); }
  }
  for (let y = 0; y < H; y++) {
    const o = ((st.head - 1 - y + ROWS * 2) % ROWS) * N;
    for (let x = 0; x < W; x++) {
      let g = 0;
      for (let k = 0; k < NW; k++) g += WV[k].a * (colS[k * W + x] * rowC[k * H + y] + colC[k * W + x] * rowS[k * H + y]);
      gain[x] = WASH * g;
    }
    for (let c = 0; c < W; c++) {
      const xv = hist[o + c];
      const mag = abs(xv) * (1 + (xv >= 0 ? gain[c] : -gain[c])) * ag;
      const b = mag >= 1 ? 1 : pow(mag, PW);
      const j = ((b * NL) | 0) * 3;
      const lut = xv >= 0 ? lp : ln;
      let r = lut[j], g = lut[j + 1], bl = lut[j + 2];
      const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (mx > CAP) { const s = CAP / mx; r *= s; g *= s; bl *= s; }
      display.setPixel(c, y, (r + 0.5) | 0, (g + 0.5) | 0, (bl + 0.5) | 0);
    }
  }
}
