// ===== Patternflow pattern =====
// Title:   Water Hammer
// Family:  waterhammer
// Idea:    Eight tall pipes, each fed by a tank at the top and shut by a valve at the bottom, ring with pressure fronts that run up and down at their own speeds and flip at the tank, and when a valve slams the water tears away from it into a dark vapour cavity that collapses in a white flash.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Nikolai Joukowsky's water hammer experiments and surge formula (1898), Lorenzo Allievi's equations of the pipe (1902), the method of characteristics for transients (Victor Streeter and Benjamin Wylie, 1960s) and the discrete vapour cavity model of column separation, from memory
// Round:   313
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wave speed=0..4, Closure=-1..1, Friction=0..1
//
// Knob 1: Hue. Turns the palette once round the wheel over the range. At 0 the water at rest is blue (hue 0.60) and the biggest surges run through white to orange (0.08). Each pipe sits up to 0.03 off that, and its water drifts on clocks of its own, 263 to 457 s, 71 to 107 s and a random wander with a memory of 70 s, up to 0.13 of a turn either way, so a lane goes from azure to violet over a minute or two and no two lanes keep step.
// Knob 2: Wave speed. 0 to 4, opening at 2. The time scale of the whole row: 0.4 at 0, 1.0 at 2 and 2.5 at 4. A front crosses a pipe in 0.74 to 2.18 s at 1.0 (150 to 51 LED a second, the eight pipes all different), in 1.8 to 5.5 s at 0 and in 0.3 to 0.9 s at 4. Closure times and ring-down scale with it, so at 0 the pipes still move, slowly.
// Knob 3: Closure. -1 to 1, opening at 0. How fast a valve closes, in wave transits of its pipe: 9 at -1, 0.04 at 0 (3 to 7 LED of ramp) and 0.002 at 1, each time times 0.6 to 1.6. A valve that shuts in under 2 transits throws the full Joukowsky jump, the speed of the water times the pipe's impedance, so at 0 a full closure lifts the head by up to 2.5 times the tank head and the fall after it hits the vapour head. At -1 the jumps are about 40 percent of that and nothing cavitates. Reopening takes 2.5 to 5.5 times as long as closing.
// Knob 4: Friction. 0 to 1, opening at 0.06. The head lost along a pipe at full flow is 0.07 of the tank head at 0, 0.28 at the opening, 0.55 at 0.3 and 1.1 at 1, and the impedance grows by 60 percent over the range, so a rough pipe is a narrow one. The ringing of a shut pipe has lost a fifth of its height after 14 transits at 0, half after about 5 at the opening, after 3 at 0.3 and in under 2 at 1.
//
// The model. Each pipe is solved along its length by the method of characteristics: 49 nodes with a head H and a flow Q, the tank end holding H at 1 with a wobble of up to 7 percent, the valve end passing Q = 1.05 times its opening times the square root of H. Friction is R Q (1 + 0.4 Q) per reach. The pipes differ in wave transit time (0.74 to 2.18 s at speed 1) and in impedance (1.1 to 2.45, the head a full stop of the flow lifts it by). Where the head would fall under the vapour head (0) it is held there and a cavity grows at that node while the water coasts away, the discrete vapour cavity model. When the cavity closes the two columns meet and the spike is the second surge, often higher than the first.
// Each valve has its own schedule: a closure, partial or full, then 1.0 to 6.5 s later a reopening or another opening, for ever, so friction damps the ringing only between restarts. A pipe still for 3.5 s gets its next event at once. At the opening a bubble 10 LED tall or more forms about every 5 s somewhere, one of 17 LED or more about every 12 s.
// The picture. A pipe is 7 LED wide: wall, 5 LED of water, wall, and a gap that takes a fifth of its light. The tank is the top 7 rows, the body 111 rows, the valve the bottom 10, two jaws closing in from the walls with the flow showing in the opening. A row's colour is the head above rest: deep blue at 0, bright blue at 0.4, white at 1.4, orange from 3, violet to dark indigo at the vapour head. A front is a jump in the up-going or down-going wave: a rise lights it white and a drop violet, so a front that reaches the tank comes back the other colour. A cavity is a black band with a pale rim; when it closes a white band runs both ways from it at the wave speed. The tank flares when a front reaches it, the valve flashes when it slams.
// The water at rest is the largest share of the light, so it has clocks of its own: prime periods (37 to 113 s and 263 to 457 s, none shared inside a pipe), another for the steel (53 to 83 s) and a random wander.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const NP = 8;                 // pipes
const NS = 5;                // places along a pipe where its water body wanders in brightness and hue
const N = 48;                 // reaches in a pipe, so N + 1 nodes
const Y0 = 7, NR = 111;       // the pipe body's first row and row count
const YV = 118;               // the valve's first row
const KQ = 0.4;               // friction is R q (1 + KQ |q|); the linear part damps small ringing
const OUV = 0.18, OUH = 0.05;   // how far the water body wanders in brightness and in hue
const TE = 0.03;              // the tank's head wobbles a little and the pipes ring quietly with it
const KD = 0.45;              // how far friction rounds off a front
const HV = 0;                 // vapour head; the tank holds 1
const PREWARM = 70;           // s run before the first frame

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -2.5, 2.5);
}
const F64 = (n) => new Float64Array(n);
// transit time (as a fraction of 0.7 to 2.2 s) and impedance of each pipe
const TU = [0.55, 0.12, 0.85, 0.33, 0.99, 0.04, 0.7, 0.42];
const SU = [1.95, 1.2, 2.45, 1.65, 2.25, 1.1, 1.85, 2.35];
const HUEOFF = [0.0, 0.02, -0.015, 0.03, -0.025, 0.012, -0.008, 0.022];
const HP = [419, 337, 283, 457, 367, 311, 397, 263];     // slow hue clocks, s: all prime
const HQ = [73, 89, 97, 79, 103, 83, 107, 71];            // a second, quicker hue clock, s
const VP = [43, 53, 47, 59, 41, 61, 67, 37];             // brightness clocks of the water at rest, s
const WP = [59, 67, 71, 61, 73, 79, 53, 83];             // the steel's own clock, s
const VQ = [97, 113, 89, 103, 109, 83, 101, 79];         // and a second brightness clock, s

function makePipe(st, i) {
  const T = 0.7 * pow(2.2 / 0.7, cl(TU[i] + 0.04 * (rnd(st) - 0.5), 0, 1));
  return {
    i, x0: 8 * i, T0: T, B: SU[i] * (0.93 + 0.14 * rnd(st)),
    Cd: 1 / sqrt(0.9),
    H: F64(N + 1), Qu: F64(N + 1), Qd: F64(N + 1), V: F64(N + 1), VP: F64(N + 1),
    Hn: F64(N + 1), Qun: F64(N + 1), Qdn: F64(N + 1), Vn: F64(N + 1),
    pk: [],
    t: 0, acc: 0, dt: T / N,
    tau: 1, tauFrom: 1, tauTo: 1, rT0: 0, rDur: 1, nextEv: 1 + 5 * rnd(st),
    quiet: 0, flash: 0, tf: 0,
    ph: [rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU],
    ouV: F64(NS), ouH: F64(NS), orow: F64(NR), hrow: F64(NR),
  };
}

function steady(p, R) {
  const hf = (q) => R * q * (1 + KQ * q);
  let q = 0.9;
  for (let k = 0; k < 40; k++) q = 0.5 * q + 0.5 * p.Cd * sqrt(max(0, 1 - hf(q)));
  for (let i = 0; i <= N; i++) {
    p.H[i] = 1 - hf(q) * (i / N);
    p.Qu[i] = q; p.Qd[i] = q; p.V[i] = 0;
  }
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    pipes: [],
    rowH: F64(NR), rowP: F64(NR), rowN: F64(NR), rowC: F64(NR), rowF: F64(NR),
    hs: F64(N + 1), qs: F64(N + 1), pp: F64(N + 1), nn: F64(N + 1), pg: F64(N + 1), ng: F64(N + 1), rowPg: F64(NR), rowNg: F64(NR),
  };
  for (let i = 0; i < NP; i++) st.pipes.push(makePipe(st, i));
  params.st = st;
}

const scaleOf = (k) => 0.4 * pow(6.25, k / 4);
const frictionOf = (k) => 0.05 * pow(16, pow(k, 0.25));
const closeOf = (k) => exp(-3.2 - 4.2 * k + 1.2 * k * k);   // closure time in wave transits: 9 at -1, 0.04 at 0, 0.002 at 1

function setRamp(p, to, dur) {
  p.tauFrom = p.tau; p.tauTo = to; p.rT0 = p.t; p.rDur = max(dur, 1e-3);
}

function nextEvent(st, p, Te) {
  const k3 = st.ks[2];
  let tc = Te * closeOf(k3) * (0.6 + 1.0 * rnd(st));
  tc = min(tc, 11);
  const r = rnd(st);
  const wasOpen = p.tauTo > 0.85;
  let to, dur;
  if (wasOpen) {
    to = r < 0.6 ? 0 : 0.12 + 0.55 * rnd(st);
    dur = tc;
  } else if (p.tauTo < 0.01 || r < 0.55) {
    to = 0.8 + 0.2 * rnd(st);
    dur = tc * (2.5 + 3 * rnd(st));
  } else {
    to = rnd(st) < 0.45 ? 0 : 0.25 + 0.5 * rnd(st);
    dur = tc * (0.8 + 1.5 * rnd(st));
  }
  dur = min(dur, 14);
  setRamp(p, to, dur);
  p.nextEv = p.t + dur + 1.0 + 5.5 * pow(rnd(st), 1.3);
}

// a cavity that was big enough to see has closed: a flash that runs both ways along the pipe
function collapse(p, i, vv) {
  const sg = cl(0.45 + 1.6 * vv, 0.45, 1);
  for (const k of p.pk) {
    if (k.age < 0.8 && abs(k.y - i) < 6) { k.s = max(k.s, sg); return; }
  }
  if (p.pk.length < 4) p.pk.push({ y: i, age: 0, s: sg });
}

function stepPipe(st, p, R) {
  const B = p.B * (1 + 0.6 * st.ks[3]), dt = p.dt, Rr = R / N;    // a rougher pipe is a narrower one, and rings harder per unit of flow
  const { H, Qu, Qd, V, Hn, Qun, Qdn, Vn } = p;
  const rt = (p.t - p.rT0) / p.rDur;
  const tau0 = p.tau;
  p.tau = rt >= 1 ? p.tauTo : p.tauFrom + (p.tauTo - p.tauFrom) * (rt < 0 ? 0 : rt);
  if (p.tau < 1e-4 && tau0 >= 1e-4) {
    p.flash = max(p.flash, cl(Qd[N - 1] * 1.2, 0.2, 1));
  }
  for (let i = 1; i < N; i++) {
    const qa = Qd[i - 1], qb = Qu[i + 1];
    const CP = H[i - 1] + B * qa - Rr * qa * (1 + KQ * abs(qa));
    const CM = H[i + 1] - B * qb + Rr * qb * (1 + KQ * abs(qb));
    let hp = 0.5 * (CP + CM), qu, qd, v = V[i];
    if (hp <= HV || v > 0) {
      hp = HV;
      qu = (CP - HV) / B; qd = (HV - CM) / B;
      v += (qd - qu) * dt;
      if (v <= 0) {
        if (p.VP[i] > 0.04 * p.dt * N) collapse(p, i, p.VP[i] / (p.dt * N));
        p.VP[i] = 0; v = 0; hp = 0.5 * (CP + CM); qu = qd = (CP - CM) / (2 * B);
      }
    } else {
      qu = qd = (CP - CM) / (2 * B);
    }
    if (v > p.VP[i]) p.VP[i] = v;
    Hn[i] = hp > 9 ? 9 : hp; Qun[i] = qu; Qdn[i] = qd; Vn[i] = v;
  }
  // the tank holds the head at 1
  {
    const qb = Qu[1];
    const CM = H[1] - B * qb + Rr * qb * (1 + KQ * abs(qb));
    const Te = dt * N, tt = p.t;
    const ht = 1 + TE * (sin(TAU * tt / (1.93 * Te) + p.ph[0]) + 0.8 * sin(TAU * tt / (3.31 * Te) + p.ph[1]) + 0.6 * sin(TAU * tt / (0.91 * Te) + p.ph[2]));
    Hn[0] = ht; Qun[0] = Qdn[0] = (ht - CM) / B; Vn[0] = 0;
    const jq = abs(Qdn[0] - Qd[0]) * 7;
    if (jq > p.tf) p.tf = jq;
  }
  // the valve: flow through it is Cd tau sqrt(H)
  {
    const qa = Qd[N - 1];
    const CP = H[N - 1] + B * qa - Rr * qa * (1 + KQ * abs(qa));
    const c = (p.Cd * p.tau) * (p.Cd * p.tau);
    let q = 0, hp = CP, v = V[N];
    if (c > 1e-10 && CP > 0) {
      q = 0.5 * (-c * B + sqrt(c * c * B * B + 4 * c * CP));
      hp = CP - B * q;
    }
    if (hp <= HV || v > 0) {
      hp = HV;
      q = (CP - HV) / B;
      v += (0 - q) * dt;
      if (v <= 0) {
        v = 0;
        q = 0; hp = CP;
        if (c > 1e-10 && CP > 0) {
          q = 0.5 * (-c * B + sqrt(c * c * B * B + 4 * c * CP));
          hp = CP - B * q;
        }
        if (p.VP[N] > 0.04 * p.dt * N) collapse(p, N, p.VP[N] / (p.dt * N));
        p.VP[N] = 0;
      }
    }
    if (v > p.VP[N]) p.VP[N] = v;
    Hn[N] = hp > 9 ? 9 : hp; Qun[N] = q; Qdn[N] = q; Vn[N] = v;
  }
  // friction also rounds a front off: the harder the pipe rubs, the wider its fronts
  const kd = KD * R / (R + 0.35);
  if (kd > 0.002) {
    let prev = Hn[0];
    for (let i = 1; i < N; i++) {
      const cur = Hn[i];
      if (Vn[i] <= 0 && Vn[i - 1] <= 0 && Vn[i + 1] <= 0) Hn[i] = cur + kd * 0.5 * (prev - 2 * cur + Hn[i + 1]);
      prev = cur;
    }
  }
  p.H = Hn; p.Hn = H; p.Qu = Qun; p.Qun = Qu; p.Qd = Qdn; p.Qdn = Qd; p.V = Vn; p.Vn = V;
}

function advance(st, p, dtf, R, scale) {
  const Te = p.T0 / scale;
  p.dt = Te / N;
  p.acc += dtf;
  const lim = 400;
  let n = 0;
  while (p.acc >= p.dt && n < lim) {
    p.t += p.dt;
    p.acc -= p.dt;
    stepPipe(st, p, R);
    n++;
    if (p.t >= p.nextEv) nextEvent(st, p, Te);
  }
  if (n >= lim) p.acc = 0;
  // an idle pipe gets its next event sooner
  let tv = 0;
  for (let i = 1; i <= N; i++) tv += abs(p.Qd[i] - p.Qd[i - 1]);
  if (tv < 0.03) p.quiet += dtf; else p.quiet = 0;
  if (p.quiet > 3.5 && p.nextEv > p.t + 0.5) p.nextEv = p.t + 0.3 * rnd(st);
  p.flash *= exp(-dtf / 0.35);
  p.tf *= exp(-dtf / 0.3);
  for (let k = p.pk.length - 1; k >= 0; k--) {
    p.pk[k].age += dtf;
    if (p.pk[k].age > 1.6) p.pk.splice(k, 1);
  }
}

function frame(st, d) {
  st.time += d;
  const a = 1 - exp(-d / 0.4);
  st.ks[0] = st.k[0];
  for (let j = 1; j < 4; j++) st.ks[j] += (st.k[j] - st.ks[j]) * a;
  const R = frictionOf(st.ks[3]), sc = scaleOf(st.ks[1]);
  for (let i = 0; i < NP; i++) advance(st, st.pipes[i], d, R, sc);
  // the water body of each pipe wanders in brightness and hue, place by place, on no schedule
  const av = exp(-d / 38), ah = exp(-d / 70), sv = sqrt(1 - av * av), sh = sqrt(1 - ah * ah);
  for (let i = 0; i < NP; i++) {
    const p = st.pipes[i];
    for (let j = 0; j < NS; j++) {
      p.ouV[j] = p.ouV[j] * av + OUV * sv * gauss(st);
      p.ouH[j] = p.ouH[j] * ah + OUH * sh * gauss(st);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    const R = frictionOf(st.ks[3]);
    for (let i = 0; i < NP; i++) steady(st.pipes[i], R);
    for (let t = 0; t < PREWARM; t += 1 / 30) frame(st, 1 / 30);
  }
  frame(st, cl(dt || 0, 0, 0.1));
}

// ---------- colour ----------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// the head ramp: [head above rest, hue offset, saturation, value, share of the slow hue drift, share of the slow brightness clock]
const RAMP = [
  [-1.0, 0.20, 0.95, 0.19, 0.3, 0.2],
  [-0.9, 0.19, 0.92, 0.24, 0.4, 0.4],
  [-0.65, 0.15, 0.90, 0.31, 0.6, 0.7],
  [-0.3, 0.07, 0.88, 0.38, 0.9, 1.0],
  [0.0, 0.0, 0.88, 0.46, 1.0, 1.0],
  [0.38, -0.015, 0.78, 0.76, 0.9, 1.0],
  [0.9, -0.04, 0.40, 0.92, 0.5, 0.6],
  [1.4, 0.0, 0.06, 0.96, 0.0, 0.1],
  [2.1, -0.50, 0.40, 0.96, 0.2, 0.05],
  [3.0, -0.52, 0.85, 0.96, 0.25, 0],
  [5.0, -0.55, 1.0, 0.95, 0.25, 0],
];
const NA = RAMP.length;
let kr = 0, kg = 0, kb = 0;
function ramp(d, hue, drift, rv) {
  let a = 0;
  while (a < NA - 2 && d > RAMP[a + 1][0]) a++;
  const A = RAMP[a], B = RAMP[a + 1];
  const t = cl((d - A[0]) / (B[0] - A[0]), 0, 1);
  hsv(hue + A[1] + drift * A[4], A[2], A[3] * (1 + (rv - 1) * A[5]));
  const r0 = cr, g0 = cg, b0 = cb;
  hsv(hue + B[1] + drift * B[4], B[2], B[3] * (1 + (rv - 1) * B[5]));
  kr = r0 + (cr - r0) * t; kg = g0 + (cg - g0) * t; kb = b0 + (cb - b0) * t;
}

// pipe steel: cold grey-blue on its own clock
function steel(hue, w, sr, up = 0) {
  hsv(hue + 0.02 + 0.15 * sin(w + 4.7 * sr), 0.32 + 0.1 * sin(w * 0.61 + 1.1), 0.30 + up + 0.16 * sin(w * 1.3 - 7.1 * sr));
}
const soft = (v) => 1 + 0.48 * tanh((v - 1) / 0.48);    // brightness never runs far from rest
const GLOWSIDE = 0.2;         // share of a row's light the gap beside it takes
const FTH = 0.03;             // a jump smaller than this per reach is not a front
const LAT = [0.84, 0.97, 1.0, 0.97, 0.84];
const GLOW = [];
for (let k = -5; k <= 5; k++) GLOW.push(0.16 * exp(-k * k / 7));

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const t = st.time, sc = scaleOf(st.ks[1]);
  const { rowH, rowP, rowN, rowC, rowF, hs, qs, pp, nn, pg, ng, rowPg, rowNg } = st;
  const hue0 = st.ks[0] + 0.6;
  const img = params.img || (params.img = new Float32Array(W * H * 3));
  img.fill(0);
  for (let pi = 0; pi < NP; pi++) {
    const p = st.pipes[pi];
    const x0 = p.x0;
    const w1 = TAU * t / HP[pi] + p.ph[0], w2 = TAU * t / HQ[pi] + p.ph[1], w3 = TAU * t / VP[pi] + p.ph[2], w4 = TAU * t / VQ[pi] + p.ph[3];
    const hue = hue0 + HUEOFF[pi];
    const { H: Hh, Qu, Qd, V } = p;
    const B = p.B * (1 + 0.6 * st.ks[3]);
    // smoothed head along the pipe
    for (let i = 0; i <= N; i++) {
      const a = Hh[i > 0 ? i - 1 : 0], b = Hh[i], c = Hh[i < N ? i + 1 : N];
      hs[i] = 0.25 * a + 0.5 * b + 0.25 * c;
      const j0 = i > 0 ? i - 1 : 0, j1 = i < N ? i + 1 : N;
      qs[i] = 0.125 * (Qu[j0] + Qd[j0]) + 0.25 * (Qu[i] + Qd[i]) + 0.125 * (Qu[j1] + Qd[j1]);
    }
    // fronts: down-going waves ride f = H + B Q, up-going ones g = H - B Q; a front is a jump in them
    for (let i = 0; i <= N; i++) { pp[i] = 0; nn[i] = 0; }
    for (let i = 0; i < N; i++) {
      const f0 = hs[i] + B * qs[i], f1 = hs[i + 1] + B * qs[i + 1];
      const g0 = hs[i] - B * qs[i], g1 = hs[i + 1] - B * qs[i + 1];
      let ad = -(f1 - f0) * 0.5, au = (g1 - g0) * 0.5;
      ad = ad > FTH ? ad - FTH : ad < -FTH ? ad + FTH : 0;
      au = au > FTH ? au - FTH : au < -FTH ? au + FTH : 0;
      const pos = (ad > 0 ? ad : 0) + (au > 0 ? au : 0), neg = (ad < 0 ? -ad : 0) + (au < 0 ? -au : 0);
      pp[i] += 0.5 * pos; pp[i + 1] += 0.5 * pos;
      nn[i] += 0.5 * neg; nn[i + 1] += 0.5 * neg;
    }
    // a wide glow of the same fronts
    for (let i = 0; i <= N; i++) {
      let a = 0, b = 0;
      for (let k = -5; k <= 5; k++) {
        const j = i + k < 0 ? 0 : i + k > N ? N : i + k, w = GLOW[k + 5];
        a += pp[j] * w; b += nn[j] * w;
      }
      pg[i] = a; ng[i] = b;
    }
    // rows
    for (let r = 0; r < NR; r++) {
      const u = (r + 0.5) / NR * N, i0 = min(N - 1, floor(u)), f = u - i0;
      rowH[r] = hs[i0] + (hs[i0 + 1] - hs[i0]) * f;
      const pa = 0.25 * pp[max(0, i0 - 1)] + 0.5 * pp[i0] + 0.25 * pp[i0 + 1];
      const pb = 0.25 * pp[i0] + 0.5 * pp[i0 + 1] + 0.25 * pp[min(N, i0 + 2)];
      rowP[r] = pa + (pb - pa) * f;
      const na = 0.25 * nn[max(0, i0 - 1)] + 0.5 * nn[i0] + 0.25 * nn[i0 + 1];
      const nb = 0.25 * nn[i0] + 0.5 * nn[i0 + 1] + 0.25 * nn[min(N, i0 + 2)];
      rowN[r] = na + (nb - na) * f;
      rowPg[r] = pg[i0] + (pg[i0 + 1] - pg[i0]) * f;
      rowNg[r] = ng[i0] + (ng[i0 + 1] - ng[i0]) * f;
      rowC[r] = 0; rowF[r] = 0;
    }
    // vapour cavities and collapse flashes, as bumps on the rows
    for (let i = 0; i <= N; i++) {
      const yc = (i / N) * NR - 0.5;
      const vv = V[i] / (p.dt * N);
      if (vv > 0.02) {
        const hh = 2 + 16 * sqrt(vv - 0.02);
        const lo = max(0, floor(yc - hh - 1.5)), hi = min(NR - 1, ceil(yc + hh + 1.5));
        for (let r = lo; r <= hi; r++) {
          const c = 1 - sstep(hh - 1.0, hh + 1.4, abs(r - yc));
          if (c > rowC[r]) rowC[r] = c;
        }
      }
    }
    // collapse flashes: a bright band runs up and one down at the wave speed, and fades
    for (const k of p.pk) {
      const yc = (k.y / N) * NR - 0.5, run = k.age * NR / (p.T0 / sc), amp = k.s * exp(-k.age / 0.5);
      for (let r = 0; r < NR; r++) {
        const e1 = (r - (yc - run)) / 2.4, e2 = (r - (yc + run)) / 2.4;
        rowF[r] += amp * (exp(-e1 * e1) + exp(-e2 * e2));
      }
    }
    // the water body's wander, along the rows
    for (let r = 0; r < NR; r++) {
      const u = cl((r + 0.5) / NR * NS - 0.5, 0, NS - 1), j0 = min(NS - 2, floor(u)), f = sstep(0, 1, u - j0);
      p.orow[r] = p.ouV[j0] + (p.ouV[j0 + 1] - p.ouV[j0]) * f;
      p.hrow[r] = p.ouH[j0] + (p.ouH[j0 + 1] - p.ouH[j0]) * f;
    }
    // paint
    const w5 = TAU * t / WP[pi] + p.ph[1] * 1.7;
    for (let r = 0; r < NR; r++) {
      const y = Y0 + r;
      const d = rowH[r] - 1;
      const srow = r / NR;
      const drift = 0.13 * tanh((0.05 * sin(w1 + 1.7 * srow) + 0.09 * sin(w2 - 3.1 * srow) + p.hrow[r]) / 0.13), rv = soft(1 + 0.4 * sin(w3 + 2.6 * srow) + 0.26 * sin(w4 - 4.1 * srow) + p.orow[r]);
      ramp(d, hue, drift, rv);
      let R = kr, G = kg, Bc = kb;
      const sh = 0.93 + 0.12 * r / NR;
      R *= sh; G *= sh; Bc *= sh;
      const rp = 1 - exp(-3.2 * rowP[r] - 1.6 * rowPg[r]), rn = 1 - exp(-3.2 * rowN[r] - 1.6 * rowNg[r]);
      if (rp > 0.01) { R += (1 - R) * rp * 0.9; G += (0.97 - G) * rp * 0.9; Bc += (0.92 - Bc) * rp * 0.9; }
      if (rn > 0.01) {
        hsv(hue + 0.19, 0.6, 0.95);
        R += (cr - R) * rn * 0.85; G += (cg - G) * rn * 0.85; Bc += (cb - Bc) * rn * 0.85;
      }
      const fl = rowF[r];
      if (fl > 0.01) { const w = min(1, fl); R += (1 - R) * w; G += (1 - G) * w; Bc += (1 - Bc) * w; }
      const cv = rowC[r];
      if (cv > 0.01) {
        const dark = sstep(0.35, 0.65, cv);
        const rim = exp(-((cv - 0.5) * (cv - 0.5)) / 0.04);
        R *= 1 - 0.96 * dark; G *= 1 - 0.96 * dark; Bc *= 1 - 0.96 * dark;
        R += 0.75 * rim * (1 - dark * 0.2); G += 0.9 * rim * (1 - dark * 0.2); Bc += 1.0 * rim * (1 - dark * 0.2);
      }
      for (let c = 1; c <= 5; c++) {
        const o = (y * W + x0 + c) * 3, l = LAT[c - 1];
        img[o] = R * l; img[o + 1] = G * l; img[o + 2] = Bc * l;
      }
      {
        // the gap beside the pipe takes a share of its light
        const o = (y * W + x0 + 7) * 3;
        img[o] = R * GLOWSIDE; img[o + 1] = G * GLOWSIDE; img[o + 2] = Bc * GLOWSIDE;
      }
      steel(hue, w5, srow);
      const sr = cr + R * 0.28, sg = cg + G * 0.28, sb = cb + Bc * 0.28;
      for (let w = 0; w < 2; w++) {
        const o = (y * W + x0 + w * 6) * 3;
        img[o] = sr; img[o + 1] = sg; img[o + 2] = sb;
      }
    }
    // the tank
    {
      const q0 = Qd[0];
      const driftT = 0.13 * tanh((0.05 * sin(w1) + 0.09 * sin(w2) + p.ouH[0]) / 0.13), rvT = soft(1 + 0.4 * sin(w3) + 0.26 * sin(w4) + p.ouV[0]);
      const wob = 0.04 * sin(TAU * t / (3.1 + 0.37 * pi) + p.ph[3]) + 0.025 * sin(TAU * t / (1.7 + 0.21 * pi) + p.ph[1]) - 0.1 * cl(q0 - 1, -2, 2) * 0.5;
      for (let y = 0; y < Y0; y++) {
        const v = (0.6 + 0.05 * y / 6 + wob + 0.34 * min(1, p.tf)) * rvT;
        hsv(hue + driftT, 0.88, cl(v, 0, 1));
        for (let c = 1; c <= 5; c++) {
          const o = (y * W + x0 + c) * 3;
          img[o] = cr; img[o + 1] = cg; img[o + 2] = cb;
        }
        steel(hue, w5, 0);
        for (let w = 0; w < 2; w++) {
          const o = (y * W + x0 + w * 6) * 3;
          img[o] = cr; img[o + 1] = cg; img[o + 2] = cb;
        }
      }
    }
    // the valve
    {
      const dv = cl(Hh[N], 0, 4) - 1;
      const driftV = 0.13 * tanh((0.05 * sin(w1 + 1.7) + 0.09 * sin(w2 - 3.1) + p.ouH[NS - 1]) / 0.13), rvV = soft(1 + 0.4 * sin(w3 + 2.6) + 0.26 * sin(w4 - 4.1) + p.ouV[NS - 1]);
      ramp(dv, hue, driftV, rvV);
      const hr = kr, hg = kg, hb = kb;
      const fl = p.flash;
      const q = cl(Qd[N], -2, 2);
      for (let y = YV; y < H; y++) {
        const fr = y - YV;
        const flange = fr < 2 || fr > 7;
        for (let c = 0; c <= 6; c++) {
          const o = (y * W + x0 + c) * 3;
          let R, G, Bc;
          if (c === 0 || c === 6 || flange) {
            steel(hue, w5, 1, 0.1);
            R = cr + hr * 0.35; G = cg + hg * 0.35; Bc = cb + hb * 0.35;
          } else {
            const open = cl(p.tau * 2.5 + 0.5 - abs(c - 3), 0, 1);
            steel(hue, w5, 1, 0.12);
            const jr = cr + hr * 0.3, jg = cg + hg * 0.3, jb = cb + hb * 0.3;
            ramp(0.15 + 0.5 * cl(abs(q), 0, 1.4), hue, driftV, rvV);
            R = jr + (kr - jr) * open; G = jg + (kg - jg) * open; Bc = jb + (kb - jb) * open;
          }
          R += (1 - R) * fl * 0.9; G += (1 - G) * fl * 0.9; Bc += (1 - Bc) * fl * 0.9;
          img[o] = R; img[o + 1] = G; img[o + 2] = Bc;
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, (cl(img[o], 0, 1) * 255 + 0.5) | 0, (cl(img[o + 1], 0, 1) * 255 + 0.5) | 0, (cl(img[o + 2], 0, 1) * 255 + 0.5) | 0);
    }
  }
}
