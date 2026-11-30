// ===== Patternflow pattern =====
// Title:   Half-Center Chain
// Family:  centralpattern
// Idea:    A spinal cord of 28 left-right neuron pairs that tire as they fire is drawn as two tall rails of glowing pills, where the pairs take turns in anti-phase and each burst runs down the cord as a wave that speeds up and slows with a wandering tonic drive, and now and then the tail falls silent and the wave stalls, then turns round and runs backwards.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the half-center (Thomas Graham Brown, 1911), the lamprey swimming generator (Sten Grillner and colleagues from the 1970s, the neuronal network model of Orjan Ekeberg, 1993), the mutually inhibiting neuron pair with fatigue (Kiyotoshi Matsuoka, 1985, years from memory), phase-lagged chains of oscillators (Nancy Kopell and Bard Ermentrout, 1986, from memory), pattern round 292
// Round:   292
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Drive=-1..1, Lag=-1..1
//
// Knob 1: Hue. An offset round the colour wheel, so 0 is never red. At 0 the left pool is aqua-green going to lime as it tires and the right pool magenta going to coral and amber; at 0.25 left is blue-violet over right in yellow, at 0.5 left is hot pink over right in green-cyan, at 0.75 left is yellow over right in violet. The ribbon between them takes the colour of the side that is firing, and the dark teal cord behind follows half of the offset.
// Knob 2: Speed. A clock on the whole network, the knob over 2. At 2 the cord beats at 0.7 Hz at Drive -0.3, 1.25 Hz at Drive 0 (measured on a burst at one segment, the Lab opens here) and 2.1 Hz at Drive 1; at 3 everything runs one and a half times faster, 1.9 Hz at Drive 0, and at 0.4 five times slower, 0.26 Hz at Drive 0, a burst every 3.8 seconds. The afterglow behind a burst is 0.2 s of network time long, so it stretches with the clock.
// Knob 3: Drive. The steady go signal from the brain stem, -1 to 1. Under about -0.4 the middle of the cord is silent and only a dim murmur is left; the head gets 0.27 more drive than the middle and the tail 0.27 less, so at -0.3 the head beats slowly (0.7 Hz) while the tail sleeps, and a slow wander of up to 0.3 on top wakes and quiets the tail as it goes. At 0 the whole cord beats at 1.25 Hz, at 1 at 2.1 Hz with bursts about three quarters as bright and the pills shorter, since the same drive that speeds a neuron also leaks it.
// Knob 4: Lag. How far each segment reads its neighbours early or late, which sets the delay from one segment to the next. At 0 it is zero and the cord alternates left, right in step. At 1 a burst runs head to tail with a lag of 2 cycles over the cord, two waves in it at once (median 2.1 over 400 s, about 0 to 3 from the 5th to the 95th percentile); at 0.06, where the Lab opens, a lag of 1 cycle, a single wave; at -1 it is -1.7 cycles and the wave climbs from tail to head. The knob goes in with a power of 0.38, so the first notch off zero already makes a wave. A slow wander of 0.8 on top, and three slow shapes of lag along the cord, mean even 0.06 spends a fifth to a third of the time with the wave stalled or running backwards.

const W = 64, H = 128, N = 28;
const PITCH = H / N;
// What counts as a full burst, for brightness, and the fatigue that counts as tired.
const YREF = 0.8, VREF = 0.28;
// How hard a segment is pulled by each neighbour, as a share of its own drive.
const GC = 0.4;
// Matsuoka pair, in units of seconds at rate 1: membrane time TAU, fatigue time TF,
// fatigue gain BETA, mutual inhibition WI. It oscillates when 1 + TAU/TF < WI < 1 + BETA.
const TAU = 0.05, TF = 0.5, BETA = 2.5, WI = 2.0;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, tanh } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// The limit cycle of one isolated pair at rate 1 and drive 1, one period of it
// sampled every h seconds, so the cord can start with its pairs already in a
// wave instead of settling out of noise.
function cycle(h) {
  let uL = 0.2, uR = 0, vL = 0, vR = 0, prev = 0, t0 = -1, per = 0;
  const rec = [];
  for (let i = 0, t = 0; i < 6000; i++, t += h) {
    const yL = uL > 0 ? uL : 0, yR = uR > 0 ? uR : 0;
    const d = yL - yR;
    if (t > 8 && d > 0 && prev <= 0) {
      if (t0 < 0) t0 = t;
      else if (!per) per = t - t0;
    }
    prev = d;
    if (t0 >= 0 && !per) rec.push([uL, uR, vL, vR]);
    const nL = uL + (-uL - BETA * vL - WI * yR + 1) / TAU * h, nR = uR + (-uR - BETA * vR - WI * yL + 1) / TAU * h;
    vL += (-vL + yL) / TF * h;
    vR += (-vR + yR) / TF * h;
    uL = nL;
    uR = nR;
    if (per) break;
  }
  return { rec, per };
}

export function setup(params) {
  const S = {
    hue: 0, speed: 2, drive: 0, lag: 0,
    clock: 0,
    uL: new Float64Array(N), uR: new Float64Array(N), vL: new Float64Array(N), vR: new Float64Array(N),
    yL: new Float64Array(N), yR: new Float64Array(N),
    agL: new Float64Array(N), agR: new Float64Array(N),
    off: new Float64Array(N), loc: new Float64Array(N), am: new Float64Array(N), rd: new Float64Array(N), mm: new Float64Array(2 * N), mq: new Float64Array(2 * N), on: new Float64Array(N),
    rate: new Float64Array(N), cin: new Float64Array(N),
    ph: [], ou: [0, 0, 0], md: [0, 0, 0],
    steer: 0, dwand: 0, lwand: 0,
    warm: false, fib: new Float64Array(W),
    lat: new Float64Array(N), latS: new Float64Array(N),
  };
  for (let i = 0; i < 12; i++) S.ph.push(random() * 2 * PI);
  for (let x = 0; x < W; x++) S.fib[x] = random();
  const cy = cycle(0.004), M = cy.rec.length;
  const sh = random() * M, tw = (random() < 0.5 ? -1 : 1) * (0.5 + 0.7 * random());
  for (let k = 0; k < N; k++) {
    S.off[k] = 0.03 * gauss();
    S.rd[k] = 0.015 * gauss();
    const r = cy.rec[floor((sh + tw * (k / N) * M) % M + M) % M];
    S.uL[k] = r[0] * 1.2;
    S.uR[k] = r[1] * 1.2;
    S.vL[k] = r[2] * 1.2;
    S.vR[k] = r[3] * 1.2;
  }
  params.s = S;
}

// The wandering parts of the drive, the steering and the lag. Several slow sines
// whose periods have no common factor, and a random walk beside them.
function wander(S, h) {
  const t = S.clock, p = S.ph, o = S.ou;
  const a = sqrt(2 * h / 40);
  o[0] += -o[0] * h / 40 + 0.5 * a * gauss();
  o[1] += -o[1] * h / 55 + 0.5 * sqrt(2 * h / 55) * gauss();
  o[2] += -o[2] * h / 34 + 0.5 * sqrt(2 * h / 34) * gauss();
  S.dwand = 0.38 * (0.4 * sin(2 * PI * t / 37.3 + p[0]) + 0.3 * sin(2 * PI * t / 61.7 + p[1]) + 0.2 * sin(2 * PI * t / 101.9 + p[2])) + 0.25 * o[0];
  S.lwand = 0.85 * (0.4 * sin(2 * PI * t / 23.1 + p[3]) + 0.35 * sin(2 * PI * t / 44.3 + p[4]) + 0.25 * sin(2 * PI * t / 79.7 + p[5])) + 0.3 * o[1];
  for (let i = 0; i < 3; i++) S.md[i] += -S.md[i] * h / 30 + 0.55 * sqrt(2 * h / 30) * gauss();
  S.steer = cl(0.9 * (0.5 * sin(2 * PI * t / 29.3 + p[6]) + 0.35 * sin(2 * PI * t / 53.9 + p[7])) + 0.5 * o[2], -1, 1);
}

// One step of the cord, h seconds of network time.
function step(S, h) {
  S.clock += h;
  wander(S, h);
  const { uL, uR, vL, vR, yL, yR, off, loc, rate, cin, am, rd, mm, mq, on: onv } = S;
  const lam = cl(S.lag + S.lwand, -1.5, 1.5);
  const mu = 0.8 * lam;
  const sl = sqrt(2 * h / 12), sa = sqrt(2 * h / 7);
  for (let k = 0; k < N; k++) {
    loc[k] += -loc[k] * h / 12 + 0.1 * sl * gauss();
    am[k] += -am[k] * h / 7 + 0.22 * sa * gauss();
    // The head gets more drive than the tail.
    const e = S.drive + S.dwand + 0.55 * (0.5 - k / (N - 1)) + off[k] + loc[k];
    const q = e + 0.4, qg = S.drive + S.dwand + 0.4;
    const on = sm(0, 0.1, q);
    const r = 0.5 + 1.9 * (1 - exp(-max(qg, 0) / 0.9));
    rate[k] = r * (1 + rd[k]);
    onv[k] = on;
    cin[k] = 1.3 * on * (0.55 + 0.45 * cl(q / 0.5, 0, 1.5)) * cl(1 + am[k], 0.5, 1.5) / sqrt(r);
  }
  // Spontaneous murmur of every pool, which only shows where the drive is too low for a rhythm.
  const sm2 = sqrt(2 * h / 1.3);
  for (let i = 0; i < 2 * N; i++) mm[i] += -mm[i] * h / 1.3 + 0.7 * sm2 * gauss();
  for (let i = 0; i < 2 * N; i++) {
    const a = mm[i], b = mm[i >= 2 ? i - 2 : i], d = mm[i < 2 * N - 2 ? i + 2 : i];
    mq[i] = 0.5 * a + 0.25 * (b + d);
  }
  const fade = exp(-h / 0.2), { agL, agR } = S;
  for (let k = 0; k < N; k++) {
    yL[k] = uL[k] > 0 ? uL[k] : 0;
    yR[k] = uR[k] > 0 ? uR[k] : 0;
    const nl = yL[k] / YREF, nr = yR[k] / YREF;
    agL[k] = nl > agL[k] * fade ? nl : agL[k] * fade;
    agR[k] = nr > agR[k] * fade ? nr : agR[k] * fade;
  }
  for (let k = 0; k < N; k++) {
    const r = rate[k], c = cin[k];
    // The lag is not the same all down the cord: three slow shapes of it come and go.
    const z = (k + 0.5) / N, ml = mu + 0.8 * 0.4 * (S.md[0] * cos(PI * z) + S.md[1] * cos(2 * PI * z) + S.md[2] * sin(PI * z));
    // The neighbours' burst, taken as a share of what they could give so that the
    // head's extra drive does not make the coupling lean one way, read a little
    // late from the segment above and a little early from the one below.
    let cp = 0;
    if (k > 0) cp += tanh(1.1 * ((yL[k - 1] - yR[k - 1]) + ml * 2 * (vL[k - 1] - vR[k - 1])) / max(cin[k - 1], 0.4));
    if (k < N - 1) cp += tanh(1.1 * ((yL[k + 1] - yR[k + 1]) - ml * 2 * (vL[k + 1] - vR[k + 1])) / max(cin[k + 1], 0.4));
    if (k === 0 || k === N - 1) cp *= 1.35;
    cp *= GC * c;
    const bias = 0.3 * S.steer;
    const iL = c * (1 + bias) + cp, iR = c * (1 - bias) - cp;
    const ns = 0.25 * c * sqrt(h * r);
    const duL = (-uL[k] - BETA * vL[k] - WI * yR[k] + iL) * r / TAU;
    const duR = (-uR[k] - BETA * vR[k] - WI * yL[k] + iR) * r / TAU;
    const dvL = (-vL[k] + yL[k]) * r / TF;
    const dvR = (-vR[k] + yR[k]) * r / TF;
    uL[k] = cl(uL[k] + duL * h + ns * gauss(), -4, 4);
    uR[k] = cl(uR[k] + duR * h + ns * gauss(), -4, 4);
    vL[k] += dvL * h;
    vR[k] += dvR * h;
  }
}

function advance(S, total) {
  while (total > 1e-9) {
    const h = min(total, 0.004);
    step(S, h);
    total -= h;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.speed = cl(k[1], 0.4, 3);
  S.drive = cl(k[2], -1, 1);
  const kl = cl(k[3], -1, 1);
  S.lag = kl < 0 ? -pow(-kl, 0.38) : pow(kl, 0.38);
  if (!S.warm) {
    S.warm = true;
    advance(S, 14);
  }
  advance(S, cl(dt || 0, 0, 0.1) * S.speed / 2);
}

const RAD = 1.95;
// Bright bursts are squeezed rather than cut off, so a hard burst and a harder one still differ.
const soft = (a) => (a < 0 ? 0 : (1.3 * a) / (1 + 0.3 * a));
const rgbOf = (h, sa, v) => {
  const o = [0, 0, 0];
  hsv(h, sa, v, o);
  return o;
};

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const { yL, yR, vL, vR, agL, agR, lat, latS, fib } = S;
  const t = S.clock, K = S.hue;
  // The motor output of each segment, left minus right, smoothed down the cord.
  for (let k = 0; k < N; k++) {
    const qu = 0.22 * (1 - S.on[k]);
    lat[k] = tanh(1.2 * ((yL[k] - yR[k]) / YREF + 1.6 * qu * (max(S.mq[2 * k], 0) - max(S.mq[2 * k + 1], 0)))) / 0.834;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < N; k++) latS[k] = 0.25 * lat[max(k - 1, 0)] + 0.5 * lat[k] + 0.25 * lat[min(k + 1, N - 1)];
    for (let k = 0; k < N; k++) lat[k] = latS[k];
  }
  // Left pool aqua-green going to lime as it tires, right pool magenta going to
  // amber. The two ends are mixed in RGB so the middle is coral, not red.
  const cL = rgbOf(0.46 + K, 0.85, 1), tL = rgbOf(0.33 + K, 0.95, 1);
  const cR = rgbOf(0.87 + K, 0.8, 1), tR = rgbOf(0.07 + K, 0.95, 1);
  const cord = rgbOf(0.5 + 0.5 * K, 0.85, 1);
  const out = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const fy = (y + 0.5) / PITCH - 0.5;
    const k = min(N - 1, floor((y + 0.5) / PITCH));
    const dy = y + 0.5 - (k + 0.5) * PITCH;
    const k0 = cl(floor(fy), 0, N - 1), k1 = min(N - 1, k0 + 1), fr = cl(fy - k0, 0, 1);
    const lt = lat[k0] * (1 - fr) + lat[k1] * fr;
    const xc = 32 - 5.5 * lt;
    const quiet = 1 - S.on[k];
    const mL = max(S.mq[2 * k], 0) * 0.22 * quiet, mR = max(S.mq[2 * k + 1], 0) * 0.22 * quiet;
    const gL = min(soft(max(yL[k] / YREF, 0.55 * agL[k]) + mL), 1.15), gR = min(soft(max(yR[k] / YREF, 0.55 * agR[k]) + mR), 1.15);
    const lenL = 10 + 9 * gL, lenR = 10 + 9 * gR;
    const ftL = cl(vL[k] / VREF, 0, 1), ftR = cl(vR[k] / VREF, 0, 1);
    const ady = abs(dy);
    const rib = 0.14 + 0.16 * S.on[k] + 0.6 * abs(lt);
    const side = 0.5 + 0.5 * cl(lt * 2.5, -1, 1);
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      const bg = (0.05 + 0.03 * sin(0.13 * y - 0.5 * t + 6.28 * fib[x])) * (0.6 + 0.4 * fib[x]);
      let r = cord[0] * bg, g = cord[1] * bg, b = cord[2] * bg;
      for (let sd = 0; sd < 2; sd++) {
        const u = sd === 0 ? px - 4 : 60 - px;
        if (u < -RAD - 2 || u > 21) continue;
        const len = sd === 0 ? lenL : lenR;
        const ex = u < RAD ? RAD - u : u > len - RAD ? u - (len - RAD) : 0;
        const dist = sqrt(ex * ex + ady * ady);
        const act = sd === 0 ? gL : gR, ft = sd === 0 ? ftL : ftR;
        let pf = dist < RAD ? sm(RAD, 0.7, dist) : 0;
        // A little halo round a firing pill, which fills the gap only a bit.
        pf += 0.14 * act * exp(-dist * dist / 5);
        if (pf < 0.004) continue;
        const tt = cl(u / len, 0, 1);
        const shade = 1 - 0.5 * ft * tt * tt;
        const v = pf * (0.08 + 0.92 * pow(act, 1.2)) * shade;
        const mx = cl((0.2 + 0.8 * tt) * ft * (1 - 0.5 * act), 0, 1) * (0.25 + 0.75 * act);
        const A = sd === 0 ? cL : cR, B = sd === 0 ? tL : tR;
        const wh = 0.1 * act * act * act * pf;
        r += v * (A[0] + (B[0] - A[0]) * mx) + wh;
        g += v * (A[1] + (B[1] - A[1]) * mx) + wh;
        b += v * (A[2] + (B[2] - A[2]) * mx) + wh;
      }
      // The ribbon, bending towards the side that fires.
      const dx = px - xc;
      const rv = exp(-dx * dx / 5.2) * rib + 0.1 * exp(-dx * dx / 26) * rib;
      if (rv > 0.01) {
        const wr = 0.25 + 0.2 * rv;
        out[0] = (cR[0] + (cL[0] - cR[0]) * side) * (1 - wr) + wr;
        out[1] = (cR[1] + (cL[1] - cR[1]) * side) * (1 - wr) + wr;
        out[2] = (cR[2] + (cL[2] - cR[2]) * side) * (1 - wr) + wr;
        r += rv * out[0];
        g += rv * out[1];
        b += rv * out[2];
      }
      display.setPixel(x, y, Math.round(min(1, r) * 255), Math.round(min(1, g) * 255), Math.round(min(1, b) * 255));
    }
  }
}
