// ===== Patternflow pattern =====
// Title:   Cheerios Effect
// Family:  meniscuspull
// Idea:    Fifty-four grains float on a sheet of water seen from above under a low sun, each one bending the surface round it into a dimple or a hump whose slopes catch the light as bright and dark crescents, and grains that bend the water the same way creep together faster and faster until they click into a raft while grains that bend it the other way slide apart, so honey-coloured and pewter-coloured grains sort themselves into rafts that a slow gust and a shiver that comes and goes keep shaking loose and drawing together again
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: capillary attraction between floating bodies, the Cheerios effect: the meniscus round a floating grain obeys the linearised Young-Laplace equation, lap h = h / lambda^2, so far from the grain its height is q K0(r / lambda) with K0 the modified Bessel function and lambda = sqrt(sigma / rho g) the capillary length, and two grains whose menisci overlap feel the force 2 pi sigma q1 q2 K1(d / lambda) / lambda, attractive for like signs and repulsive for unlike ones (Nicolson, 1949; Gifford and Scriven, 1971; Chan, Henry and White, 1981; the review in Dominic Vella and L. Mahadevan, The Cheerios effect, American Journal of Physics, 2005; every year from memory); the polynomial fits to K0 and K1 are those of Abramowitz and Stegun, 9.8.5 to 9.8.8; the overdamped motion, the gust field, the shading and the colours are this pattern's own
// Round:   319
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pull=0.5..4, Mix=-1..1, Stir=0..0.12
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the grey axis, so the brightness stays put. At 0 the water is slate teal with pale sky glints, the lifting grains honey cream and the pressing grains cool pewter.
// Knob 2: Pull. 0.5 to 4, opening at 2. The capillary length lambda, 2.4 LEDs at 0.5, 4.1 at 2 and 8.5 at 4, 1.44 times longer for every step of 1. Low, the dimples hug the grains and two grains 12 LEDs apart close on each other at 0.13 LEDs a second, so they drift past one another unless a gust or a kick makes them touch; high, the dimples run together into one broad bowl and a pair 20 LEDs apart already closes at 0.8 LEDs a second.
// Knob 3: Mix. -1 to 1, opening at 0. The share of the grains that lift the water: none at -1, half at 0, all at 1. A grain's sign eases over about a second, so as the knob goes up a dimple turns into a hump and a pewter grain into a honey one. At 0 the two kinds push each other apart and sort into rafts of one colour; at either end every grain pulls every other and the rafts merge into one.
// Knob 4: Stir. 0 to 0.12, opening at 0.06. How hard the gusts and the random kicks push the grains, as the knob over 0.06 to the power 1.35: 0 at the foot, 1 at the opening and 2.55 at the top. At 0 only a faint gust is left and the rafts keep their shape and slide about; at the top the kicks beat rafts apart in the loud spells and gather them again in the quiet ones.
//
// The sheet. 86 by 150 LEDs of water that wraps on itself, the panel looking onto its middle 64 by 128, with 54 floating grains on it, so 34 on average have their centres in view. A grain has a radius a of 2.4 to 4.6 LEDs (three sizes, jittered) and a charge
// q = s (a / 3.5)^0.8, s being +1 for a grain that lifts the water (light, wax-coated) and -1 for one that presses it down (heavy, wetted). Its meniscus is h = Q0 q K0(r / lambda) outside the grain, with Q0 = 2.3 LEDs, and flat inside. That puts the slope at a grain's
// own edge at 0.44 for a = 3.5 at the opening (0.54 for a = 2.6, 0.36 for 4.4). The menisci of all the grains add, Nicolson's superposition, which is exact for the linear equation.
//
// The motion is overdamped, with no inertia: a velocity is a mobility times a force. Grain i goes toward grain j at mu_i V0 q_i q_j K1(d / lambda) / lambda LEDs a second, and away if q_i q_j is negative, with mu = (3.5 / a)^0.7 and V0 = 40. Close in, K1 goes as lambda / d,
// so the pull goes as 1 / d and a pair speeds up as it closes: two grains of a = 3.5 at the opening take 99 s to come from 24 LEDs apart to 17, 14 s from 17 to 10 and 1.2 s from 10 to touching. The pair energy at touching, V0 K0(7 / lambda), is 1.5 at lambda 2.4,
// 6.7 at the opening and 21.8 at 8.5, to be set against the kick temperature below, 9.2 at a stir of 1. A touch is a hard core: after every sub-step two passes push overlapping discs apart along their line, so the grains pack into patches and chains.
// Distances use the nearest image on the wrapped sheet, and the images next door when lambda reaches across it. The grains move 60 sub-steps a second, the panel shows 30 frames.
//
// The shaking. The gust is seven divergence-free plane-wave modes of the sheet, (1,0) (0,1) (1,1) (1,-1) (0,2) (2,1) and (1,2) whole waves, with wavelengths from 150 LEDs down to 41. Each mode's amplitude wanders between 0.1 and 1 over 20 to 60 s, its phase turns at 0.025 to 0.1 radians
// a second, and its peak speed is 2.6 (0.25 + 0.75 stir) LEDs a second times the amplitude. It carries a raft along and shears it. Each grain also has a velocity of its own, an Ornstein-Uhlenbeck kick with a memory of 1.6 s and 2.4 stir LEDs a second on each axis, which is a temperature
// (D = 9.2 LED^2 a second at a stir of 1). The stir is the knob factor times an envelope that alternates between a quiet target (0.3 to 0.8) and a loud one (1.5 to 2.0), each reached over 16 to 38 s, so a quiet spell gathers the grains into rafts and a loud one frays them and scatters
// the small ones. Over 900 s at the opening (one seed, a count every minute) the touching grains made 15 to 33 clusters, 5 to 21 of them single grains, the largest raft 5 to 17 grains, and the lifters stayed at 26 to 29 of 54. A grain that is over 7 LEDs from every other and drifts into the 5 LEDs
// beside the seam of the sheet, which is out of view, may fade out over 1.3 s, take a new radius and a new roll for its kind (nudged back toward the share Mix asks for) and fade back in: the grains that leave and the grains that arrive are never the same ones.
//
// What is drawn. The slope of the surface is summed from the K1 gradient of every grain within 4 lambda (40 LEDs at most) and four long swells of the water (wavelengths 120 to 185 LEDs, slope amplitude 0.11 to 0.17) and a slow sky gradient, on a grid of 32 by 64 nodes, one to each 2 by 2 LEDs,
// which is lifted to the 64 by 128 panel bilinearly. The sun is low, at an azimuth that wanders by 0.3 radians over a minute or two, and a thin cloud dims it by up to 12 per cent. The picture is the tilt of the water toward the sun, s = -(slope . sun): shade = 0.56 + 0.37 tanh(1.5 s) plus the sky,
// so a hump is bright on its sunward side and a dimple on its far side, with a glint of pale sky where s is 0.42, within 0.17, and a small lift or sink of the shade by the height itself. Each grain is a disc with a bright rim, a gloss that leans to the sun and a soft shadow away from it, its colour
// blended between honey (lifting) and pewter (pressing) by its eased sign.
//
// What was checked, with the file's own sweep (scripts of mine, not in the repo):
// - The Bessel fits against the tables as I remember them, K0 and K1 at x = 0.1, 0.5, 1, 2, 3 and 5: they agree to six places.
// - The round's 240 s run at 30 fps, at the opening, all minimum, all maximum and two random sets (A and B): recur 0.63, 0.56, 0.58, 0.58 and 0.63; at the opening over four seeds 0.60 to 0.65. fillMin 0.92 to 0.99 (lowest at all maximum), fillLast 0.80 to 0.93
//   (lowest at all maximum), first to last quarter -0.7 to +1.7 per cent. 900 s: the four quarters' mean level at the opening 125, 127, 125 and 120 (spread 5.6 per cent), all minimum 125, 124, 124 and 120 (3.7), all maximum 134, 129, 132 and 130 (3.8). The strongest channel is 196.
// - Cost: 1.7 to 4.2 ms a frame in Node (update and draw), the first frame, which runs 40 s of motion, 0.3 to 0.5 s.
//
// What failed first. The first version with a lambda of 4.2 to 17 and a kick of 1.2 coarsened within a minute into one raft of each kind that no kick could shake: the 1 / d pull gives a grain in a raft a binding energy that grows with the number of grains in reach. The lambda now runs 2.4 to 8.5,
// the kick is 2.4 and swings between quiet and loud, and the gust is 2.6. Sums of the slopes of a raft of 20 tilted the water for 25 LEDs round it and left wide dark stretches, so the shade now has a floor of 0.2. At all maximum a single raft of 54 stayed within about 20 LEDs of one place and
// recur was 0.28 to 0.5 from one run to the next; the gust phases now turn four times slower, so a raft goes round the sheet. The lifters drifted from 27 to 20 of 54 in 450 s as grains were re-rolled, which the nudge in the roll took out.
// What was not checked: a finer grid for the slopes (a 2 LED node is wider than the sharpest bend at a grain's edge for a = 2.4), the pair force against a measured one, a surface that is not flat to begin with. The ratios V0, Q0, the kick and the gust are this picture's own choices.

const W = 64, H = 128;
const M = 11, LX = W + 2 * M, LY = H + 2 * M;   // the sheet is LX by LY and the panel looks onto its middle
const NP = 54;
const GW = 32, GH = 64, NG = GW * GH;           // the slope grid, one node to each 2 by 2 LEDs
const SUB = 1 / 60;                             // one sub-step of the motion, seconds
const PRE = 40;                                 // seconds the first update runs before the first frame
const V0 = 40;                                  // LEDs a second for charges 1 and 1 at K1(d / lambda) / lambda = 1
const Q0 = 2.3;                                 // the meniscus height of a grain of charge 1, in LEDs (shading only)
const GUST = 2.6, KICK = 2.4, TAUK = 1.6;
const CAP = 196;
const { floor, ceil, abs, sqrt, exp, log, sin, cos, tanh, PI, min, max, pow, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = (a, b) => a + (b - a) * Math.random();
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

// ---- the Bessel functions ----------------------------------------------------
// Abramowitz and Stegun 9.8.1 to 9.8.8, polynomial fits good to about 1e-7. With t = x / 3.75:
//   I0 = 1 + 3.5156229 t^2 + 3.0899424 t^4 + 1.2067492 t^6 + 0.2659732 t^8 + 0.0360768 t^10 + 0.0045813 t^12
//   I1 = x (0.5 + 0.87890594 t^2 + 0.51498869 t^4 + 0.15084934 t^6 + 0.02658733 t^8 + 0.00301532 t^10 + 0.00032411 t^12)
// For x <= 2, with y = (x / 2)^2:
//   K0 = -ln(x / 2) I0 + (-0.57721566 + 0.42278420 y + 0.23069756 y^2 + 0.03488590 y^3 + 0.00262698 y^4 + 0.00010750 y^5 + 0.0000074 y^6)
//   K1 = ln(x / 2) I1 + (1 + 0.15443144 y - 0.67278579 y^2 - 0.18156897 y^3 - 0.01919402 y^4 - 0.00110404 y^5 - 0.00004686 y^6) / x
// For x >= 2, with z = 2 / x, K0 and K1 are exp(-x) / sqrt(x) times
//   K0: 1.25331414 - 0.07832358 z + 0.02189568 z^2 - 0.01062446 z^3 + 0.00587872 z^4 - 0.00251540 z^5 + 0.00053208 z^6
//   K1: 1.25331414 + 0.23498619 z - 0.03655620 z^2 + 0.01504268 z^3 - 0.00780353 z^4 + 0.00325614 z^5 - 0.00068245 z^6
// K0(x) falls off like sqrt(pi / 2x) e^-x and is -ln(x / 2) - 0.5772 near 0; K1 = -K0' falls like 1 / x near 0, which is the 2D Coulomb force.
const besI0 = (x) => {
  const t = x / 3.75, u = t * t;
  return 1 + u * (3.5156229 + u * (3.0899424 + u * (1.2067492 + u * (0.2659732 + u * (0.0360768 + u * 0.0045813)))));
};
const besI1 = (x) => {
  const t = x / 3.75, u = t * t;
  return x * (0.5 + u * (0.87890594 + u * (0.51498869 + u * (0.15084934 + u * (0.02658733 + u * (0.00301532 + u * 0.00032411))))));
};
const besK0 = (x) => {
  if (x <= 2) {
    const y = (x * x) / 4;
    return -log(x / 2) * besI0(x) + (-0.57721566 + y * (0.4227842 + y * (0.23069756 + y * (0.0348859 + y * (0.00262698 + y * (0.0001075 + y * 0.0000074))))));
  }
  const z = 2 / x;
  return (exp(-x) / sqrt(x)) * (1.25331414 + z * (-0.07832358 + z * (0.02189568 + z * (-0.01062446 + z * (0.00587872 + z * (-0.0025154 + z * 0.00053208))))));
};
const besK1 = (x) => {
  if (x <= 2) {
    const y = (x * x) / 4;
    return log(x / 2) * besI1(x) + (1 + y * (0.15443144 + y * (-0.67278579 + y * (-0.18156897 + y * (-0.01919402 + y * (-0.00110404 + y * -0.00004686)))))) / x;
  }
  const z = 2 / x;
  return (exp(-x) / sqrt(x)) * (1.25331414 + z * (0.23498619 + z * (-0.0365562 + z * (0.01504268 + z * (-0.00780353 + z * (0.00325614 + z * -0.00068245))))));
};
// Tables at 1/32 steps out to x = 7.5, read with a linear blend. The first two entries are the value at x = 1/32, so a grain's own centre does not blow up.
const TS = 32, TN = 7.5 * TS + 2;
const K0T = new Float32Array(TN), K1T = new Float32Array(TN);
for (let i = 0; i < TN; i++) {
  const x = max(i, 1) / TS;
  K0T[i] = besK0(x);
  K1T[i] = besK1(x);
}
const k0 = (x) => {
  const f = x * TS, i = f | 0;
  return i >= TN - 2 ? 0 : K0T[i] + (K0T[i + 1] - K0T[i]) * (f - i);
};
const k1 = (x) => {
  const f = x * TS, i = f | 0;
  return i >= TN - 2 ? 0 : K1T[i] + (K1T[i + 1] - K1T[i]) * (f - i);
};

// A value that wanders: it moves between random targets, each held for its own time. A pick function may replace the uniform draw of a target.
function mkWander(lo, hi, d0, d1, pick) {
  const d = rnd(d0, d1), draw = pick || (() => rnd(lo, hi));
  return { a: draw(), b: draw(), t0: -rnd(0, d), d, d0, d1, draw };
}
function wander(w, t) {
  while (t >= w.t0 + w.d) {
    w.t0 += w.d;
    w.a = w.b;
    w.b = w.draw();
    w.d = rnd(w.d0, w.d1);
  }
  return w.a + (w.b - w.a) * sstep(w.t0, w.t0 + w.d, t);
}

// The stir envelope alternates between a quiet target (0.3 to 0.8) and a loud one (1.5 to 2.0), never two of a kind in a row.
function tidePick() {
  let loud = Math.random() < 0.5;
  return () => {
    loud = !loud;
    return loud ? rnd(1.5, 2.0) : rnd(0.3, 0.8);
  };
}

// ---- the gust modes ------------------------------------------------------------
// Plane waves of the sheet, (m, n) whole waves across and down. The velocity of a mode is along (n / LY, -m / LX) so it has no divergence.
const MODES = [[1, 0], [0, 1], [1, 1], [1, -1], [0, 2], [2, 1], [1, 2]];
const NMODE = MODES.length;
const MDX = new Float64Array(NMODE), MDY = new Float64Array(NMODE), MKX = new Float64Array(NMODE), MKY = new Float64Array(NMODE);
for (let k = 0; k < NMODE; k++) {
  const [m, n] = MODES[k], vx = n / LY, vy = -m / LX, nr = sqrt(vx * vx + vy * vy);
  MDX[k] = vx / nr;
  MDY[k] = vy / nr;
  MKX[k] = (TAU * m) / LX;
  MKY[k] = (TAU * n) / LY;
}

// The ripple: four plane waves of the water, wavelength 22 to 36 LEDs, slope amplitude 0.05 to 0.09, each running its own way at its own speed.
const RIP = [
  [0.55, 0.83, 0.034, 0.37, 0.17],
  [-0.8, 0.6, 0.044, -0.52, 0.13],
  [0.95, -0.3, 0.052, 0.43, 0.11],
  [-0.2, -0.98, 0.039, -0.31, 0.15],
].map(([dx, dy, k, w, a]) => {
  const nr = sqrt(dx * dx + dy * dy);
  return [(dx / nr) * k, (dy / nr) * k, w, a, dx / nr, dy / nr];
});

// ---- colour ---------------------------------------------------------------------
// The water ramp, shade 0 (turned from the sun) to 1 (turned to it), before the panel's own saturation lift.
const RAMP = [
  [0.0, 14, 40, 56],
  [0.3, 26, 72, 90],
  [0.55, 40, 100, 118],
  [0.78, 92, 150, 168],
  [1.0, 172, 202, 214],
];
const GLINT = [188, 214, 224];
const HONEY = [188, 158, 104], HONEY_RIM = [196, 180, 134];
const PEWTER = [136, 152, 170], PEWTER_RIM = [188, 202, 214];
const NLUT = 256;

function turn(c, ca, sa) {
  const k = (1 - ca) / 3, sr = sa / sqrt(3);
  const a = ca + k, b = k - sr, d = k + sr;
  return [a * c[0] + b * c[1] + d * c[2], d * c[0] + a * c[1] + b * c[2], b * c[0] + d * c[1] + a * c[2]];
}

function palette(st, hue) {
  const ang = TAU * hue, ca = cos(ang), sa = sin(ang), L = st.lut;
  for (let i = 0; i < NLUT; i++) {
    const t = i / (NLUT - 1);
    let q = 0;
    while (q < RAMP.length - 2 && t > RAMP[q + 1][0]) q++;
    const u = (t - RAMP[q][0]) / (RAMP[q + 1][0] - RAMP[q][0]);
    const c = turn([RAMP[q][1] + (RAMP[q + 1][1] - RAMP[q][1]) * u, RAMP[q][2] + (RAMP[q + 1][2] - RAMP[q][2]) * u, RAMP[q][3] + (RAMP[q + 1][3] - RAMP[q][3]) * u], ca, sa);
    L[i * 3] = cl(c[0], 0, CAP);
    L[i * 3 + 1] = cl(c[1], 0, CAP);
    L[i * 3 + 2] = cl(c[2], 0, CAP);
  }
  st.glc = turn(GLINT, ca, sa).map((v) => cl(v, 0, CAP));
  st.hn = turn(HONEY, ca, sa);
  st.hr = turn(HONEY_RIM, ca, sa);
  st.pw = turn(PEWTER, ca, sa);
  st.pr = turn(PEWTER_RIM, ca, sa);
}

// ---- the grains -------------------------------------------------------------------
function reroll(st, i, p) {
  const r = Math.random();
  st.a[i] = cl((r < 0.34 ? 2.6 : r < 0.74 ? 3.5 : 4.4) + 0.2 * gauss(), 2.4, 4.6);
  // The new roll of the dice for its kind, nudged back if the lifters have drifted two or more from the share the Mix knob asks for.
  let u = Math.random();
  if (p > 0.02 && p < 0.98) {
    let cnt = 0;
    for (let j = 0; j < NP; j++) if (j !== i && st.u[j] < p) cnt++;
    const want = p * (NP - 1);
    if (cnt > want + 1.5 && u < p) u = p + Math.random() * (1 - p);
    else if (cnt < want - 1.5 && u >= p) u = Math.random() * p;
  }
  st.u[i] = u;
  st.cn[i] = pow(st.a[i] / 3.5, 0.8);
  st.mu[i] = pow(3.5 / st.a[i], 0.7);
}

export function setup(params) {
  const st = {
    k: [0, 2, 0, 0.06], t: 0, acc: 0, init: false,
    x: new Float64Array(NP), y: new Float64Array(NP), a: new Float64Array(NP), u: new Float64Array(NP),
    s: new Float64Array(NP), ep: new Float64Array(NP).fill(1), ph: new Int8Array(NP),
    cn: new Float64Array(NP), mu: new Float64Array(NP),
    vx: new Float64Array(NP), vy: new Float64Array(NP), wx: new Float64Array(NP), wy: new Float64Array(NP), nn: new Float64Array(NP),
    gA: Array.from({ length: NMODE }, () => mkWander(0.1, 1, 20, 60)),
    gP: new Float64Array(NMODE), gW: new Float64Array(NMODE), gAm: new Float64Array(NMODE), gAmv: new Float64Array(NMODE),
    env: mkWander(0, 0, 16, 38, tidePick()), sun: mkWander(-0.3, 0.3, 40, 120), cloud: mkWander(0.88, 1, 30, 80),
    sunT: 0,
    R: new Float32Array(W * H), G: new Float32Array(W * H), B: new Float32Array(W * H),
    fx: new Float32Array(NG), fy: new Float32Array(NG), fh: new Float32Array(NG), fs: new Float32Array(NG),
    lut: new Float32Array(NLUT * 3), glc: [0, 0, 0], hn: [0, 0, 0], hr: [0, 0, 0], pw: [0, 0, 0], pr: [0, 0, 0],
    hueDone: -1,
    rp: RIP.map(() => rnd(0, TAU)),
    sp: [rnd(0, TAU), rnd(0, TAU)],
  };
  for (let k = 0; k < NMODE; k++) {
    st.gP[k] = rnd(0, TAU);
    st.gW[k] = rnd(0.025, 0.1) * (Math.random() < 0.5 ? -1 : 1);
  }
  // Placed one by one at least 9 LEDs from the others; kinds dealt evenly so that Mix has about as many of each as it asks for.
  const order = Array.from({ length: NP }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (let i = 0; i < NP; i++) {
    let px = 0, py = 0;
    for (let tries = 0; tries < 300; tries++) {
      px = rnd(0, LX);
      py = rnd(0, LY);
      let ok = true;
      for (let j = 0; j < i && ok; j++) {
        let dx = st.x[j] - px, dy = st.y[j] - py;
        dx -= LX * round(dx / LX);
        dy -= LY * round(dy / LY);
        if (dx * dx + dy * dy < 81) ok = false;
      }
      if (ok) break;
    }
    st.x[i] = px;
    st.y[i] = py;
    reroll(st, i, 0.5);
    st.u[i] = (order[i] + Math.random()) / NP;
    st.s[i] = 0;
  }
  params.st = st;
}

// ---- the motion -----------------------------------------------------------------------
function step(st, dt, P) {
  const n = NP, { x, y, a, s, ep, cn, mu, vx, vy, wx, wy, nn, u } = st;
  const ke = 1 - exp(-dt / 0.9);
  for (let i = 0; i < n; i++) s[i] += ((u[i] < P.p ? 1 : -1) - s[i]) * ke;
  vx.fill(0, 0, n);
  vy.fill(0, 0, n);
  nn.fill(1e9, 0, n);
  const lam = P.lam, il = 1 / lam, rc = P.rc, rc2 = rc * rc;
  for (let i = 0; i < n; i++) {
    const qi = s[i] * ep[i] * cn[i] * V0;
    for (let j = i + 1; j < n; j++) {
      let dx0 = x[j] - x[i], dy0 = y[j] - y[i];
      dx0 -= LX * round(dx0 / LX);
      dy0 -= LY * round(dy0 / LY);
      const qq = qi * s[j] * ep[j] * cn[j];
      for (let ox = -1; ox <= 1; ox++) {
        const dx = dx0 + ox * LX;
        if (abs(dx) > rc) continue;
        for (let oy = -1; oy <= 1; oy++) {
          const dy = dy0 + oy * LY;
          if (abs(dy) > rc) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 > rc2) continue;
          const d = sqrt(d2) + 1e-6;
          if (ox === 0 && oy === 0) {
            const gap = d - a[i] - a[j];
            if (gap < nn[i]) nn[i] = gap;
            if (gap < nn[j]) nn[j] = gap;
          }
          const f = (qq * k1(d * il)) * il / d;
          const fx = f * dx, fy = f * dy;
          vx[i] += mu[i] * fx;
          vy[i] += mu[i] * fy;
          vx[j] -= mu[j] * fx;
          vy[j] -= mu[j] * fy;
        }
      }
    }
  }
  // The gusts and the kicks.
  const gs = GUST * (0.25 + 0.75 * P.stir), ou = exp(-dt / TAUK), sd = KICK * P.stir * sqrt(1 - ou * ou);
  for (let k = 0; k < NMODE; k++) {
    st.gP[k] += st.gW[k] * dt;
    st.gAm[k] = st.gAmv[k] * gs;
  }
  for (let i = 0; i < n; i++) {
    let ux = 0, uy = 0;
    for (let k = 0; k < NMODE; k++) {
      const c = cos(MKX[k] * x[i] + MKY[k] * y[i] + st.gP[k]) * st.gAm[k];
      ux += c * MDX[k];
      uy += c * MDY[k];
    }
    wx[i] = wx[i] * ou + sd * gauss();
    wy[i] = wy[i] * ou + sd * gauss();
    vx[i] += ux + wx[i];
    vy[i] += uy + wy[i];
    const sp = sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
    if (sp > 12) {
      vx[i] *= 12 / sp;
      vy[i] *= 12 / sp;
    }
    x[i] += vx[i] * dt;
    y[i] += vy[i] * dt;
  }
  // The hard cores: two passes push overlapping discs apart along their line.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let dx = x[j] - x[i], dy = y[j] - y[i];
        dx -= LX * round(dx / LX);
        dy -= LY * round(dy / LY);
        const sj = a[i] + a[j], d2 = dx * dx + dy * dy;
        if (d2 >= sj * sj) continue;
        const d = sqrt(d2);
        let nx, ny;
        if (d < 1e-4) {
          const th = rnd(0, TAU);
          nx = cos(th);
          ny = sin(th);
        } else {
          nx = dx / d;
          ny = dy / d;
        }
        const h = (sj - d) * 0.5;
        x[i] -= nx * h; y[i] -= ny * h;
        x[j] += nx * h; y[j] += ny * h;
      }
  for (let i = 0; i < n; i++) {
    x[i] -= LX * floor(x[i] / LX);
    y[i] -= LY * floor(y[i] / LY);
    // A lone grain at the seam of the sheet, which is out of view, may hand its place to a new one.
    if (st.ph[i] === 0) {
      if (nn[i] > 7 && (x[i] < 5 || x[i] > LX - 5 || y[i] < 5 || y[i] > LY - 5) && Math.random() < dt * 0.25) st.ph[i] = 1;
    } else if (st.ph[i] === 1) {
      ep[i] -= dt / 1.3;
      if (ep[i] <= 0) {
        ep[i] = 0;
        reroll(st, i, P.p);
        st.ph[i] = 2;
      }
    } else {
      ep[i] += dt / 1.3;
      if (ep[i] >= 1) {
        ep[i] = 1;
        st.ph[i] = 0;
      }
    }
  }
}

const lamOf = (k2) => 2.4 * pow(8.5 / 2.4, (k2 - 0.5) / 3.5);

function advance(st, dt) {
  st.t += dt;
  const stir = pow(st.k[3] / 0.06, 1.35) * wander(st.env, st.t);
  st.stirNow = stir;
  const P = { lam: lamOf(st.k[1]), p: 0.5 + 0.5 * st.k[2], stir };
  P.rc = min(4.4 * P.lam, 60);
  for (let k = 0; k < NMODE; k++) st.gAmv[k] = wander(st.gA[k], st.t);
  st.acc += dt;
  while (st.acc >= SUB) {
    step(st, SUB, P);
    st.acc -= SUB;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  if (!st.init) {
    st.init = true;
    // The sheet opens already worked: the grains have had a minute to find each other.
    for (let i = 0; i < PRE * 30; i++) advance(st, 1 / 30);
  }
  advance(st, cl(dt || 0, 0, 0.1));
}

// ---- drawing --------------------------------------------------------------------------
const XI = new Int16Array(W), XF = new Float32Array(W), YJ = new Int16Array(H), YF = new Float32Array(H);
for (let p = 0; p < W; p++) {
  const g = cl((p - 0.5) / 2, 0, GW - 1.0001);
  XI[p] = floor(g);
  XF[p] = g - floor(g);
}
for (let p = 0; p < H; p++) {
  const g = cl((p - 0.5) / 2, 0, GH - 1.0001);
  YJ[p] = floor(g);
  YF[p] = g - floor(g);
}

function field(st, lam, t, lx, ly) {
  const { fx, fy, fh, fs, x, y, a, s, ep, cn } = st;
  fx.fill(0);
  fy.fill(0);
  fh.fill(0);
  const R = min(4 * lam, 40), R2 = R * R, il = 1 / lam;
  for (let i = 0; i < NP; i++) {
    const qi = s[i] * ep[i] * cn[i] * Q0;
    if (abs(qi) < 0.02) continue;
    const ai = a[i], ia = 1 / ai;
    for (let ox = -1; ox <= 1; ox++) {
      const px = x[i] - M + ox * LX;
      if (px < -R || px > W + R) continue;
      for (let oy = -1; oy <= 1; oy++) {
        const py = y[i] - M + oy * LY;
        if (py < -R || py > H + R) continue;
        const i0 = max(0, ceil((px - R - 1) / 2)), i1 = min(GW - 1, floor((px + R - 1) / 2));
        const j0 = max(0, ceil((py - R - 1) / 2)), j1 = min(GH - 1, floor((py + R - 1) / 2));
        for (let j = j0; j <= j1; j++) {
          const dy = 2 * j + 1 - py;
          for (let ii = i0; ii <= i1; ii++) {
            const dx = 2 * ii + 1 - px, r2 = dx * dx + dy * dy;
            if (r2 > R2) continue;
            const r = sqrt(r2), xx = (r < ai ? ai : r) * il, m = qi * k1(xx) * il, ir = r < ai ? ia : 1 / r, o = j * GW + ii;
            fx[o] -= m * dx * ir;
            fy[o] -= m * dy * ir;
            fh[o] += qi * k0(xx);
          }
        }
      }
    }
  }
  // The ripples and the slow sky, on the same nodes.
  const rp = st.rp, sp = st.sp;
  for (let j = 0; j < GH; j++) {
    const yy = 2 * j + 1;
    for (let ii = 0; ii < GW; ii++) {
      const xx = 2 * ii + 1, o = j * GW + ii;
      for (let q = 0; q < RIP.length; q++) {
        const r = RIP[q], c = cos(r[0] * xx + r[1] * yy - r[2] * t + rp[q]) * r[3];
        fx[o] += c * r[4];
        fy[o] += c * r[5];
      }
      fs[o] = 0.11 * sin(0.043 * xx + 0.029 * yy + 0.071 * t + sp[0]) + 0.08 * sin(-0.021 * xx + 0.047 * yy - 0.053 * t + sp[1]);
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.k[0];
  if (st.hueDone !== hue) {
    palette(st, hue);
    st.hueDone = hue;
  }
  const t = st.t, lam = lamOf(st.k[1]);
  const az = -2.25 + wander(st.sun, t), lx = cos(az), ly = sin(az), gain = wander(st.cloud, t);
  field(st, lam, t, lx, ly);
  const { R, G, B, fx, fy, fh, fs, lut, glc } = st;
  for (let py = 0, o = 0; py < H; py++) {
    const j = YJ[py], v = YF[py], r0 = j * GW, r1 = r0 + GW;
    for (let px = 0; px < W; px++, o++) {
      const i0 = XI[px], u = XF[px];
      const a00 = r0 + i0, a10 = a00 + 1, a01 = r1 + i0, a11 = a01 + 1;
      const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
      const hx = fx[a00] * w00 + fx[a10] * w10 + fx[a01] * w01 + fx[a11] * w11;
      const hy = fy[a00] * w00 + fy[a10] * w10 + fy[a01] * w01 + fy[a11] * w11;
      const hh = fh[a00] * w00 + fh[a10] * w10 + fh[a01] * w01 + fh[a11] * w11;
      const sk = fs[a00] * w00 + fs[a10] * w10 + fs[a01] * w01 + fs[a11] * w11;
      const sl = -(hx * lx + hy * ly);
      const gq = (sl - 0.42) / 0.17;
      const gl = exp(-gq * gq) * 0.55;
      let sh = 0.56 + 0.37 * tanh(1.5 * sl) + sk + 0.05 * tanh(hh / 2.5);
      sh = cl(sh * gain, 0, 1);
      const li = (sh * (NLUT - 1) + 0.5) | 0, l3 = li * 3;
      R[o] = lut[l3] + (glc[0] - lut[l3]) * gl;
      G[o] = lut[l3 + 1] + (glc[1] - lut[l3 + 1]) * gl;
      B[o] = lut[l3 + 2] + (glc[2] - lut[l3 + 2]) * gl;
    }
  }
  drawGrains(st, lx, ly);
  for (let py = 0, o = 0; py < H; py++)
    for (let px = 0; px < W; px++, o++) display.setPixel(px, py, floor(min(CAP, R[o])), floor(min(CAP, G[o])), floor(min(CAP, B[o])));
}

function drawGrains(st, lx, ly) {
  const { R, G, B, x, y, a, s, ep } = st;
  const list = [];
  for (let i = 0; i < NP; i++)
    for (let ox = -1; ox <= 1; ox++) {
      const px = x[i] - M + ox * LX;
      if (px < -8 || px > W + 8) continue;
      for (let oy = -1; oy <= 1; oy++) {
        const py = y[i] - M + oy * LY;
        if (py < -8 || py > H + 8) continue;
        list.push(i, px, py);
      }
    }
  // The shadows first, so that a grain never sits under its neighbour's.
  for (let q = 0; q < list.length; q += 3) {
    const i = list[q], px = list[q + 1], py = list[q + 2], ai = a[i], e = ep[i];
    const sx = px - lx * 1.9, sy = py - ly * 1.9, rr = ai + 3;
    const x0 = max(0, floor(sx - rr)), x1 = min(W - 1, ceil(sx + rr)), y0 = max(0, floor(sy - rr)), y1 = min(H - 1, ceil(sy + rr));
    for (let yy = y0; yy <= y1; yy++)
      for (let xx = x0; xx <= x1; xx++) {
        const d = sqrt((xx + 0.5 - sx) ** 2 + (yy + 0.5 - sy) ** 2);
        const k = 1 - 0.42 * e * (1 - sstep(ai - 0.5, ai + 2.4, d));
        const o = yy * W + xx;
        R[o] *= k; G[o] *= k; B[o] *= k;
      }
  }
  for (let q = 0; q < list.length; q += 3) {
    const i = list[q], px = list[q + 1], py = list[q + 2], ai = a[i], e = ep[i], m = (1 - s[i]) * 0.5;
    const cin = [st.hn[0] + (st.pw[0] - st.hn[0]) * m, st.hn[1] + (st.pw[1] - st.hn[1]) * m, st.hn[2] + (st.pw[2] - st.hn[2]) * m];
    const crm = [st.hr[0] + (st.pr[0] - st.hr[0]) * m, st.hr[1] + (st.pr[1] - st.hr[1]) * m, st.hr[2] + (st.pr[2] - st.hr[2]) * m];
    const gx = px + lx * 0.38 * ai, gy = py + ly * 0.38 * ai, gr = 0.3 * ai + 0.5;
    const x0 = max(0, floor(px - ai - 1)), x1 = min(W - 1, ceil(px + ai + 1)), y0 = max(0, floor(py - ai - 1)), y1 = min(H - 1, ceil(py + ai + 1));
    for (let yy = y0; yy <= y1; yy++)
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - px, dy = yy + 0.5 - py, d = sqrt(dx * dx + dy * dy);
        const cov = cl(ai + 0.5 - d, 0, 1) * e;
        if (cov <= 0) continue;
        const rho = d / ai, dl = d > 1e-3 ? (dx * lx + dy * ly) / d : 0;
        const dome = 0.84 + 0.2 * dl * rho;
        const ring = sstep(0.6, 0.92, rho) * (0.72 + 0.28 * dl);
        const gg = exp(-((xx + 0.5 - gx) ** 2 + (yy + 0.5 - gy) ** 2) / (2 * gr * gr)) * 0.3;
        let r = cin[0] * dome + (crm[0] - cin[0] * dome) * ring, g = cin[1] * dome + (crm[1] - cin[1] * dome) * ring, b = cin[2] * dome + (crm[2] - cin[2] * dome) * ring;
        r += (CAP - r) * gg; g += (CAP - g) * gg; b += (CAP - b) * gg;
        const o = yy * W + xx;
        R[o] += (r - R[o]) * cov;
        G[o] += (g - G[o]) * cov;
        B[o] += (b - B[o]) * cov;
      }
  }
}
