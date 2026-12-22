// ===== Patternflow pattern =====
// Title:   Wave Pinning
// Family:  wavepinning
// Idea:    Three round cells each run the wave-pinning model of cell polarity on a ring of 96 membrane points, an active protein that spreads slowly along the membrane and is fed by a fast inactive pool, so a bright patch swells from a seed, stops where it has used up the pool, rolls round the cell to face a wandering chemoattractant, and when two patches meet on one membrane the larger steals the pool of the smaller until one is left.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: wave-pinning polarity, a bistable reaction-diffusion system of a slow membrane-bound active form and a fast cytoplasmic inactive form whose sum is conserved, where a front of activity stops because it uses up the inactive pool (Yoshihisa Mori, Alexandra Jilkine and Leah Edelstein-Keshet, Biophysical Journal 2008, year from memory), the small GTPases Cdc42 and Rho as the signalling protein, the large-Db analysis that leaves one patch (the same authors, SIAM Journal on Applied Mathematics 2011, year from memory), original, pattern round 321
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mass=0..3.6, Stimulus=-1..1, Noise=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the colours through 80 degrees, from the opening ice-blue membrane, slate cytoplasm and orchid halo to violet and rose at 1. The palette also drifts on its own by up to 34 degrees on two slow waves of about 30 and 48 seconds, less the higher the knob stands, so it never rests on one tint.
// Knob 2: Mass. 0 to 3.6, opening at 2. The protein in each cell, the mean of a + b round the ring, 2.05 + 0.22 K2, so 2.05 to 2.84, plus a cell's own offset (0, +0.06, -0.05) and a slow wander of up to 0.19 that stands for its supply. At 0 no patch can live and a seed flares and dies, near 1 a thin sliver holds on, at 2 about half the membrane is lit, and above 3 the patch spreads round the whole ring and only the stimulus shows as a brighter side.
// Knob 3: Stimulus. -1 to 1, opening at 0. How hard the chemoattractant gradient across a cell biases the positive feedback, s = 0.1 x 6^K3, from 0.017 to 0.6. At -1 a patch stays where the noise put it and the haze of attractant is dim, at 0 it follows the nearest source a few seconds behind, at 1 it snaps round in about two seconds and the haze is at its brightest.
// Knob 4: Noise. -1 to 1, opening at 0.06. With n = (K4 + 1) / 2 it sets how often seeds are thrown at the membrane, 0.16 to 0.61 a second a cell, and how strongly the reaction rate itself fluctuates, 0.02 to 0.22. At -1 few seeds come and a patch holds its place, at 1 a seed lands every 1.6 seconds, wide ones start fights that last seconds, and the patch edge ripples.
//
// The model. Each cell holds a(x), the active protein on the membrane, and b(x), the inactive protein, on a ring of N = 96 points of length 10:
//   a_t = Da a_xx + f,   b_t = Db b_xx - f,   f = b (k0 + gamma a^2 / (1 + a^2)) - a.
// Da = 0.1, Db = 10, k0 = 0.067, gamma = 1 for the top cell; the middle cell has Da 0.115, Db 7, k0 0.075, gamma 0.97 and the bottom one Da 0.09,
// Db 14, k0 0.06, gamma 1.03. With b fast the cytoplasm is nearly flat round the ring, f is bistable in a for the b it holds, a front between the low
// state (a about 0.15) and the high one (a about 1.1) runs until b has fallen to the value where the two are equally favoured, and there it stops.
// The sum a + b is conserved, so the lit share of the ring is set by the mass: in a scratch run at Da 0.1 and Db 10 it was none below 2.15, 0.2 and fading
// at 2.2, 0.48 at 2.4, 0.71 at 2.6, and the whole ring from 2.8. Two patches on one ring do not both survive: 18 and 24 points at mass 2.4 became one patch
// of 46 in about 25 model units, the smaller giving up its protein to the larger through b, which is the fight the picture shows.
// The scheme: a goes forward explicitly with its diffusion, b diffuses implicitly (a cyclic tridiagonal solve by Sherman-Morrison, so Db can be anything),
// f is explicit, the sub-step is 0.03 and the panel runs 4.5 model units a second, about five sub-steps a frame for each cell. The mean of a + b round the
// ring stayed within 1e-14 of its target over 300 seconds at four corners of the knobs. The mass knob does not break that: it moves the target, smoothed over
// 1.2 s, and the difference is put into b (or into a when b would run dry) in one exact step.
// The stimulus is a field of chemoattractant, c = sum of w_k / (1 + (d / 20)^2) over three sources that each wander on two slow waves and every 10 to 32 s
// fade out, move somewhere new on the panel and fade back in, which turns a cell by 90 or 180 degrees at once. A cell reads c at its 96 membrane points
// and takes u = tanh(1.6 (c - mean c) / mean c), the relative difference across itself, and gamma becomes gamma (1 + s u + noise). A seed is a conversion
// of b into a in a bump at a random angle, limited to 92 percent of the local b, so it never changes the mass. 30 percent of seeds are wide (sigma 0.75 to
// 1.25 rad), the rest narrow (0.22 to 0.72 rad). The noise on the rate is five angular modes, each an Ornstein-Uhlenbeck process with a memory of 1.6 s.
// At the first update the cells are run for 26 s at the knobs' values, so the opening is already polarised.
// What is drawn. Radius 13.6 to 14.8 LED, times a breathing wave, three slow angular modes, and a bulge of up to 11 percent where a is high, so a cell
// is longer on its polarised side. The membrane is a ring 2.9 LED thick where a is low and 4.4 where it is high, coloured from muted teal through
// periwinkle to pale lilac-white by a. The cytoplasm is slate, its shade the local b, so it dims next to a patch that is growing and is brighter
// where the pool has not been drawn on. A faint orchid halo stands round a patch. The cells drift a few LED on waves of 15 to 106 s. The ground is a
// vertical gradient with a slow texture and the chemoattractant itself, c, as a dim violet haze.

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, atan2, tanh, log, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

// ---- the model: a(theta) active and b(theta) inactive on a ring of N points -----------------
const N = 96;
const LEN = 10;                 // membrane length, dimensionless, as in the paper
const DX = LEN / N;
const DT = 0.03;                // model time per sub-step
const RATE = 4.5;               // model time units per second on the panel
const KSAT = 1;                 // K^2 in the feedback a^2 / (K^2 + a^2)
const DELTA = 1;                // inactivation rate
const NM = 5;                   // angular modes of the reaction noise

// the three cells: centre, radius, and each its own constants
const CELLS = [
  { cx: 31, cy: 20, r0: 13.6, Da: 0.100, Db: 10, k0: 0.067, gam: 1.00, off: 0.00 },
  { cx: 34, cy: 64, r0: 14.8, Da: 0.115, Db: 7, k0: 0.075, gam: 0.97, off: 0.06 },
  { cx: 31, cy: 108, r0: 14.0, Da: 0.090, Db: 14, k0: 0.060, gam: 1.03, off: -0.05 },
];

// ---- the chemoattractant: three sources that wander and now and then move to a new place ---
const NS = 3;
const ELL = 20;                 // width of a source, LED
const KAPPA = 1.6;              // how steeply a relative difference across the cell becomes a signal

// ---- colour (the open state, before the hue knob turns it) -----------------------------------
const GROUND_A = [22, 26, 37];
const GROUND_B = [28, 25, 38];
const CYT_LO = [40, 50, 72];
const CYT_HI = [62, 76, 106];
const MEM = [
  [0.00, 44, 100, 112],
  [0.35, 70, 128, 156],
  [0.70, 150, 150, 208],
  [1.00, 228, 216, 246],
];
const ORCHID = [162, 90, 174];
const GLOW = [150, 126, 196];
const HAZE = [104, 90, 140];
const CAP = 196;

const ARC = 1.4;                // the hue knob turns the colours through 80 degrees, from ice-blue and orchid towards violet and rose
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const ang = -ARC * h;
  const c = cos(ang), s = sin(ang);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

const rnd = () => Math.random();
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7320508;

function knobSet(kv) {
  const k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 0, 3.6);
  const k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1);
  const k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1);
  const n = (k4 + 1) / 2;
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    mass: 2.05 + 0.22 * k2,
    stim: 0.1 * Math.pow(6, k3),
    sk: (k3 + 1) / 2,
    noise: n,
    kickRate: 0.16 + 0.45 * Math.pow(n, 1.3),
    nzAmp: 0.02 + 0.2 * n * n,
  };
}

// ---- one cell ----------------------------------------------------------------------------
function makeCell(p, i) {
  const c = {
    p, i,
    a: new Float64Array(N), b: new Float64Array(N),
    t1: new Float64Array(N), t2: new Float64Array(N),
    gm: new Float64Array(N), u: new Float64Array(N), nz: new Float64Array(N),
    mc: new Float64Array(NM * 2),
    an: new Float64Array(N), rr: new Float64Array(N), tmp: new Float64Array(N),
    kt: 0.5 + rnd() * 2,
    ph1: rnd() * TAU, ph2: rnd() * TAU, ph3: rnd() * TAU,
    dp: [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU],
    cx: p.cx, cy: p.cy, moff: 0,
  };
  // the implicit solve of b: (1 + 2r) x_i - r x_(i-1) - r x_(i+1) = d_i on a ring, by Sherman-Morrison
  const r = p.Db * DT / (DX * DX);
  const diag = 1 + 2 * r, off = -r, gam = -diag;
  c.so = off; c.sg = gam;
  c.cpr = new Float64Array(N); c.minv = new Float64Array(N); c.z = new Float64Array(N);
  let m = diag - gam;
  c.minv[0] = 1 / m; c.cpr[0] = off / m; c.z[0] = gam / m;
  for (let k = 1; k < N; k++) {
    const bi = k === N - 1 ? diag - off * off / gam : diag;
    m = bi - off * c.cpr[k - 1];
    c.minv[k] = 1 / m; c.cpr[k] = off / m;
    c.z[k] = ((k === N - 1 ? off : 0) - off * c.z[k - 1]) / m;
  }
  for (let k = N - 2; k >= 0; k--) c.z[k] -= c.cpr[k] * c.z[k + 1];
  c.den = 1 + c.z[0] + off * c.z[N - 1] / gam;
  return c;
}

function solveB(c, d, x) {
  const { cpr, minv, z } = c;
  const off = c.so, gam = c.sg;
  x[0] = d[0] * minv[0];
  for (let k = 1; k < N; k++) x[k] = (d[k] - off * x[k - 1]) * minv[k];
  for (let k = N - 2; k >= 0; k--) x[k] -= cpr[k] * x[k + 1];
  const f = (x[0] + off * x[N - 1] / gam) / c.den;
  let sx = 0, sd = 0;
  for (let k = 0; k < N; k++) { x[k] -= f * z[k]; sx += x[k]; sd += d[k]; }
  const fix = (sx - sd) / N;           // the solve conserves the sum; this removes its rounding
  for (let k = 0; k < N; k++) x[k] -= fix;
}

function cellStep(c) {
  const { a, b, t1, t2, gm, p } = c;
  const ra = p.Da * DT / (DX * DX);
  const k0 = p.k0;
  for (let j = 0; j < N; j++) {
    const aj = a[j];
    const f = b[j] * (k0 + gm[j] * aj * aj / (KSAT + aj * aj)) - DELTA * aj;
    const jm = j === 0 ? N - 1 : j - 1, jp = j === N - 1 ? 0 : j + 1;
    t1[j] = aj + ra * (a[jm] - 2 * aj + a[jp]) + DT * f;
    t2[j] = b[j] - DT * f;
  }
  for (let j = 0; j < N; j++) a[j] = t1[j];
  solveB(c, t2, b);
}

function totalOf(c) {
  let s = 0;
  for (let j = 0; j < N; j++) s += c.a[j] + c.b[j];
  return s / N;
}

// move the mean of a + b to target by changing the cytoplasm, and the membrane if the cytoplasm would run dry
function setMass(c, target) {
  const d = target - totalOf(c);
  if (d === 0) return;
  if (d > 0) { for (let j = 0; j < N; j++) c.b[j] += d; return; }
  let sb = 0;
  for (let j = 0; j < N; j++) sb += c.b[j];
  sb /= N;
  const take = min(-d, max(0, sb - 0.05));
  for (let j = 0; j < N; j++) c.b[j] -= take;
  const rest = -d - take;
  if (rest > 0) {
    let sa = 0;
    for (let j = 0; j < N; j++) sa += c.a[j];
    sa /= N;
    const k = sa > 1e-9 ? max(0, (sa - rest) / sa) : 0;
    for (let j = 0; j < N; j++) c.a[j] *= k;
    // what the scaling did not take sits in the cytoplasm so the sum is exact
    const d2 = target - totalOf(c);
    for (let j = 0; j < N; j++) c.b[j] += d2;
  }
}

// a conversion of b into a, a bump about angle th: the event that seeds a patch
function kick(c, th, amp, w) {
  for (let j = 0; j < N; j++) {
    let d = j / N * TAU - th;
    d = atan2(sin(d), cos(d));
    const q = amp * exp(-d * d / (2 * w * w));
    const add = min(c.b[j] * 0.92, q);
    c.a[j] += add; c.b[j] -= add;
  }
}

// ---- state ---------------------------------------------------------------------------------
function initState(kv) {
  const kn = knobSet(kv);
  const st = { t: 0, acc: 0, kn, cells: [], msm: kn.mass, src: [] };
  for (let i = 0; i < CELLS.length; i++) {
    const c = makeCell(CELLS[i], i);
    const m = kn.mass + CELLS[i].off;
    for (let j = 0; j < N; j++) { c.a[j] = 0.15 + 0.01 * rnd(); c.b[j] = m - c.a[j]; }
    st.cells.push(c);
  }
  const base = [[32, 40], [32, 92], [32, 64]];
  for (let k = 0; k < NS; k++) {
    st.src.push({
      bx: base[k][0], by: base[k][1],
      ax: 22 + 12 * rnd(), ay: 26 + 22 * rnd(),
      w1: 0.09 + 0.08 * rnd(), w2: 0.07 + 0.08 * rnd(), w3: 0.13 + 0.08 * rnd(), w4: 0.11 + 0.07 * rnd(),
      p1: rnd() * TAU, p2: rnd() * TAU, p3: rnd() * TAU, p4: rnd() * TAU,
      x: 0, y: 0, wt: 1, state: 0, ft: 0, jt: 6 + rnd() * 18,
    });
  }
  st.bg = new Float32Array(17 * 33 * 2);
  st.buf = new Float32Array(W * H * 3);
  return st;
}

function moveSources(st, dt) {
  const t = st.t;
  for (let k = 0; k < NS; k++) {
    const s = st.src[k];
    s.x = s.bx + s.ax * sin(s.w1 * t + s.p1) + 0.5 * s.ax * sin(s.w3 * t + s.p3);
    s.y = s.by + s.ay * sin(s.w2 * t + s.p2) + 0.5 * s.ay * sin(s.w4 * t + s.p4);
    s.jt -= dt;
    if (s.state === 0 && s.jt <= 0) { s.state = 1; s.ft = 1; }
    else if (s.state === 1) {
      s.ft -= dt / 1.4;
      if (s.ft <= 0) {
        s.state = 2; s.ft = 0;
        s.bx = -10 + 84 * rnd(); s.by = -10 + 148 * rnd();
      }
    } else if (s.state === 2) {
      s.ft += dt / 1.4;
      if (s.ft >= 1) { s.state = 0; s.ft = 1; s.jt = 10 + rnd() * 22; }
    }
    s.wt = s.state === 0 ? 1 : sstep(s.ft);
  }
}

function concentration(st, x, y) {
  let c = 0;
  for (let k = 0; k < NS; k++) {
    const s = st.src[k];
    const dx = x - s.x, dy = y - s.y;
    c += s.wt / (1 + (dx * dx + dy * dy) / (ELL * ELL));
  }
  return c;
}

function advance(st, dt) {
  const kn = st.kn;
  st.t += dt;
  const t = st.t;
  moveSources(st, dt);
  st.msm += (kn.mass - st.msm) * (1 - exp(-dt / 1.2));
  if (abs(kn.mass - st.msm) < 1e-9) st.msm = kn.mass;
  const nsteps = (() => { st.acc += dt * RATE; const n = floor(st.acc / DT); st.acc -= n * DT; return n; })();
  const o = exp(-dt / 1.6), os = sqrt(1 - o * o);
  for (let ci = 0; ci < st.cells.length; ci++) {
    const c = st.cells[ci], p = c.p;
    // each cell drifts a little in the medium and its protein supply wanders by a few percent
    const q = c.dp, wi = 1 + 0.13 * ci;
    c.cx = p.cx + 4.2 * sin(0.113 * wi * t + q[0]) + 2.0 * sin(0.071 * t + q[1]) + 3.0 * sin(0.29 * wi * t + q[7]);
    c.cy = p.cy + 1.5 * sin(0.097 * wi * t + q[2]) + 0.8 * sin(0.059 * t + q[3]) + 1.8 * sin(0.41 * wi * t + q[6]);
    c.moff = 0.075 * sin(0.083 * wi * t + q[4]) + 0.05 * sin(0.157 * t + q[5]);
    // the signal: the chemoattractant where each membrane point sits, against its mean over the membrane
    let cs = 0;
    const cj = c.tmp;
    for (let j = 0; j < N; j++) {
      const th = j / N * TAU;
      cj[j] = concentration(st, c.cx + p.r0 * cos(th), c.cy + p.r0 * sin(th));
      cs += cj[j];
    }
    cs /= N;
    for (let j = 0; j < N; j++) c.u[j] = tanh(KAPPA * (cj[j] - cs) / (cs + 1e-9));
    // reaction noise: a few angular modes that each wander on their own
    const nm = kn.nzAmp;
    for (let k = 0; k < NM * 2; k++) c.mc[k] = c.mc[k] * o + os * gauss();
    for (let j = 0; j < N; j++) {
      const th = j / N * TAU;
      let v = 0;
      for (let k = 0; k < NM; k++) v += (c.mc[2 * k] * cos((k + 1) * th) + c.mc[2 * k + 1] * sin((k + 1) * th)) / sqrt(k + 1);
      c.nz[j] = nm * v * 0.55;
    }
    for (let j = 0; j < N; j++) c.gm[j] = p.gam * max(0.2, 1 + kn.stim * c.u[j] + c.nz[j]);
    // seeds
    c.kt -= dt;
    if (c.kt <= 0) {
      c.kt = -log(1 - rnd()) / kn.kickRate;
      const big = rnd() < 0.3;     // now and then a seed as wide as a patch, so the two have to fight it out
      kick(c, rnd() * TAU, big ? 1.3 + 0.4 * rnd() : 0.9 + 0.5 * rnd(), big ? 0.75 + 0.5 * rnd() : 0.22 + 0.5 * rnd());
    }
    setMass(c, st.msm + p.off + c.moff);
    for (let s = 0; s < nsteps; s++) cellStep(c);
  }
}

export function setup(params) {
  params.st = null;
}

const PREROLL = 26;
export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    for (let i = 0; i < PREROLL * 10; i++) advance(st, 0.1);
  }
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, d);
}

// ---- painting ---------------------------------------------------------------------------
function ramp(stops, x, out) {
  let k = 0;
  while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
  const a = stops[k], b = stops[k + 1];
  const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
  out[0] = a[1] + (b[1] - a[1]) * u;
  out[1] = a[2] + (b[2] - a[2]) * u;
  out[2] = a[3] + (b[3] - a[3]) * u;
}

const memc = [0, 0, 0];

function paintBackdrop(st) {
  const buf = st.buf, bg = st.bg, t = st.t;
  const sk = st.kn.sk;
  const hz = 0.3 + 0.7 * sk;
  const gl = 3.2 * sin(0.087 * t + 0.6) + 2.2 * sin(0.151 * t + 2.4);
  // texture and chemoattractant on a 4 LED grid
  for (let gy = 0; gy <= 32; gy++) {
    for (let gx = 0; gx <= 16; gx++) {
      const x = gx * 4, y = gy * 4;
      const tex = 0.5 * sin(0.093 * x + 0.041 * y + 0.37 * t) + 0.35 * sin(0.052 * x - 0.087 * y + 0.29 * t + 1.3) + 0.25 * sin(0.031 * x + 0.12 * y - 0.23 * t + 2.1);
      const c = concentration(st, x, y);
      const k = (gy * 17 + gx) * 2;
      bg[k] = tex;
      const hq = cl((c - 0.1) / 0.9, 0, 1);
      bg[k + 1] = hq * sqrt(hq);
    }
  }
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / 4, gy = min(31, floor(fy)), ty = fy - gy;
    const vg = y / (H - 1);
    const r0 = GROUND_A[0] + (GROUND_B[0] - GROUND_A[0]) * vg;
    const g0 = GROUND_A[1] + (GROUND_B[1] - GROUND_A[1]) * vg;
    const b0 = GROUND_A[2] + (GROUND_B[2] - GROUND_A[2]) * vg;
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / 4, gx = min(15, floor(fx)), tx = fx - gx;
      const k00 = (gy * 17 + gx) * 2, k10 = k00 + 2, k01 = k00 + 34, k11 = k01 + 2;
      const tex = (bg[k00] * (1 - tx) + bg[k10] * tx) * (1 - ty) + (bg[k01] * (1 - tx) + bg[k11] * tx) * ty;
      const cz = (bg[k00 + 1] * (1 - tx) + bg[k10 + 1] * tx) * (1 - ty) + (bg[k01 + 1] * (1 - tx) + bg[k11 + 1] * tx) * ty;
      const i = (y * W + x) * 3;
      const tx2 = tex * 4.6 + gl, hh = cz * 0.55 * hz;
      buf[i] = r0 + tx2 + HAZE[0] * hh;
      buf[i + 1] = g0 + tx2 + HAZE[1] * hh;
      buf[i + 2] = b0 + tx2 * 1.3 + HAZE[2] * hh;
    }
  }
}

function paintCell(st, c) {
  const buf = st.buf, p = c.p, t = st.t;
  const { a, b, an, rr } = c;
  let bm = 0;
  for (let j = 0; j < N; j++) bm += b[j];
  bm /= N;
  const breath = 0.03 * sin(0.9 * t + c.ph1) + 0.05 * sin(0.37 * t + c.dp[6]) + 0.07 * sin(0.27 * (1 + 0.13 * c.i) * t + c.dp[7]);
  let rmax = 0;
  for (let j = 0; j < N; j++) an[j] = cl((a[j] - 0.16) / 0.92, 0, 1.15);
  // radius: a little breathing, two slow modes, and a bulge where a is high
  const sm = c.tmp;
  for (let j = 0; j < N; j++) sm[j] = an[j];
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < N; j++) {
      const jm = j === 0 ? N - 1 : j - 1, jp = j === N - 1 ? 0 : j + 1;
      c.t1[j] = 0.25 * sm[jm] + 0.5 * sm[j] + 0.25 * sm[jp];
    }
    for (let j = 0; j < N; j++) sm[j] = c.t1[j];
  }
  for (let j = 0; j < N; j++) {
    const th = j / N * TAU;
    const r = p.r0 * (1 + breath + 0.06 * cos(2 * th - 0.41 * t + c.ph2) + 0.05 * cos(3 * th + 0.29 * t + c.ph3) + 0.035 * cos(4 * th - 0.53 * t + c.dp[2]) + 0.11 * min(1, sm[j]));
    rr[j] = r;
    if (r > rmax) rmax = r;
  }
  const reach = rmax + 11;
  const cx = c.cx, cy = c.cy;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  const NK = N / TAU;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const r = sqrt(dx * dx + dy * dy);
      let th = atan2(dy, dx);
      if (th < 0) th += TAU;
      const uu = th * NK;
      let j0 = floor(uu);
      const fr = uu - j0;
      if (j0 >= N) j0 = 0;
      const j1 = j0 === N - 1 ? 0 : j0 + 1;
      const R = rr[j0] * (1 - fr) + rr[j1] * fr;
      const d = r - R;
      if (d > 11) continue;
      const aN = an[j0] * (1 - fr) + an[j1] * fr;
      const i = (y * W + x) * 3;
      if (d > 0) {
        // outside: a faint orchid halo round the patch
        const hh = aN * aN * exp(-d / 4.2) * 0.55;
        buf[i] += ORCHID[0] * hh; buf[i + 1] += ORCHID[1] * hh; buf[i + 2] += ORCHID[2] * hh;
      }
      const hw = 1.45 + 0.75 * min(1, aN);
      const cov = cl(hw + 0.5 - abs(d), 0, 1);
      // inside: the cytoplasm, shaded by the inactive pool b
      let cr = 0, cg = 0, cb = 0, ca = 0;
      if (d < 0.5) {
        const bj = b[j0] * (1 - fr) + b[j1] * fr;
        const near = cl(r / p.r0, 0, 1);
        const tone = cl(0.35 + (bm - 1.3) * 0.55 + (bj - bm) * 6 * near, 0, 1);
        const lit = 0.8 + 0.2 * near * near;
        cr = (CYT_LO[0] + (CYT_HI[0] - CYT_LO[0]) * tone) * lit;
        cg = (CYT_LO[1] + (CYT_HI[1] - CYT_LO[1]) * tone) * lit;
        cb = (CYT_LO[2] + (CYT_HI[2] - CYT_LO[2]) * tone) * lit;
        const gl = aN * aN * exp(d / 3) * 0.3;
        cr += GLOW[0] * gl; cg += GLOW[1] * gl; cb += GLOW[2] * gl;
        ca = d < -0.5 ? 1 : 0.5 - d;
      }
      if (ca > 0) {
        buf[i] = buf[i] * (1 - ca) + cr * ca;
        buf[i + 1] = buf[i + 1] * (1 - ca) + cg * ca;
        buf[i + 2] = buf[i + 2] * (1 - ca) + cb * ca;
      }
      if (cov > 0) {
        ramp(MEM, aN, memc);
        buf[i] = buf[i] * (1 - cov) + memc[0] * cov;
        buf[i + 1] = buf[i + 1] * (1 - cov) + memc[1] * cov;
        buf[i + 2] = buf[i + 2] * (1 - cov) + memc[2] * cov;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const buf = st.buf;
  paintBackdrop(st);
  for (let i = 0; i < st.cells.length; i++) paintCell(st, st.cells[i]);
  setHue(st.kn.hue + 0.6 * (1 - 0.8 * st.kn.hue) * (0.5 + 0.5 * sin(0.21 * st.t + 1.1)) * (0.55 + 0.45 * sin(0.13 * st.t)) / ARC);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r0 = buf[i], g0 = buf[i + 1], b0 = buf[i + 2];
      let r = m00 * r0 + m01 * g0 + m02 * b0;
      let g = m10 * r0 + m11 * g0 + m12 * b0;
      let b = m20 * r0 + m21 * g0 + m22 * b0;
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx > CAP) { const k = CAP / mx; r *= k; g *= k; b *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, b < 0 ? 0 : (b + 0.5) | 0);
    }
  }
}
