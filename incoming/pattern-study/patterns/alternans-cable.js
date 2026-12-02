// ===== Patternflow pattern =====
// Title:   Alternans Cable
// Family:  alternans
// Idea:    A strand of paced heart muscle is drawn as a kymograph that scrolls down the panel, each beat a slanted crimson band that fades to amber over a navy rest, and as the pacing cycle shortens the bands go long and short with nodal lines where the alternation flips, while stray beats from random cells run into them and the muscle sometimes drops a beat and picks it up again.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Action potential duration restitution (Nolasco and Dahlen, 1968), period doubling in paced heart cells (Guevara, Ward, Shrier and Glass, 1984), spatially discordant alternans (Pastore, Girouard, Laurita, Akar and Rosenbaum, 1999), the two-current cell model of Mitchell and Schaeffer (2003), pattern round 291
// Round:   291
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Cycle=-1..1, Coupling=-1..1
//
// Knob 1: Hue. Adds the knob times 360 degrees to every hue, so one turn comes back. At 0 a beat starts rose-magenta, goes deep crimson on its plateau and ends yellow-amber over a navy rest; at 0.25 it is lime over plum, at 0.5 cyan-blue over brown, at 0.75 violet over dark green.
// Knob 2: Speed. How fast the record scrolls down the panel, 15 rows a second per unit of Speed, one row being 30 ms of muscle time. At 2 that is 30 rows a second, so the 128 rows hold 4.3 s, a paced beat comes every 0.6 s and the newest beat reaches the bottom edge in 4.3 s; at 0.2 it crawls at 3 rows a second and at 3 it runs at 45.
// Knob 3: Cycle. The pacing period of the left end, 515 ms at the opening position plus 45 ms for each unit of the knob, so 470 ms at -1 and 560 ms at +1. With the rests and the stray beats the paced beats come a median 482 ms apart at -1, 534 ms at 0 and 606 ms at +1. A shorter cycle leaves the next beat less time to recover: a paced beat takes 214 ms to cross the cable at -1 and 103 ms at +1, so the bands lean 7 rows against 3, and the shortest tenth of the beats at the middle of the cable last 177 ms (6 rows) at -1 and 244 ms (8 rows) at +1.
// Knob 4: Coupling. How strongly neighbouring cells pull each other along, 0.7 times 2 to the power of the knob, so 0.35 at -1 and 1.4 at +1. At the opening Cycle a beat crosses the 64 cells in 180 ms at -1, 133 ms at the opening position and 88 ms at +1, so the bands lean 6 rows, 4 rows and 3 rows. Weak coupling lets stretches of cable keep their own beat and the bands break into narrow columns with a node between each; strong coupling holds the cable to one phase and the bands run across it as long slabs.
// Buttons: K1 tap sets off an extra beat at a random cell now, once that cell is rested; it runs both ways along the cable, meets the paced beat coming the other way, and where they meet both stop.

const W = 64, H = 128, N = 64, NR = H + 3;
const DT = 0.2;          // ms of muscle time per integration step
const ROW = 30;          // ms of muscle time per kymograph row
// Mitchell-Schaeffer cell: dv/dt = h v^2 (1 - v) / TIN - v / TOUT + coupling,
// dh/dt = (1 - h) / TOPEN while v is under VG, - h / TCLOSE above it.
const TIN = 0.3, TOUT = 6, VG = 0.13, TOPEN = 100, TCLOSE = 300;
const { floor, exp, sin, min, PI, random } = Math;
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

export function setup(params) {
  const S = {
    hue: 0, speed: 2, cycle: 0, coup: 0,
    v: new Float64Array(N), h: new Float64Array(N).fill(1), nv: new Float64Array(N),
    tc: new Float64Array(N).fill(TCLOSE), up: new Float64Array(N).fill(-1e9),
    t: 0, acc: 0, rowNext: ROW, bclNow: 640, nextStim: 20, stimEnd: -1, lastStim: -1e9, check: -1, retry: false,
    pauseCool: 6, ectopic: false, ecEnd: -1, ecAt: -1, ecCool: 3, ecCell: 60, ou: 0,
    nl: new Float64Array(N), lk: new Float64Array(N), ns: new Float64Array(N), nw: new Float64Array(N), nb: new Float64Array(N),
    rv: new Float32Array(NR * N), rh: new Float32Array(NR * N), re: new Float32Array(NR * N),
    p1: random() * 6.28, p2: random() * 6.28, p3: random() * 6.28, p4: random() * 6.28,
    warm: false, c1: [0, 0, 0], c2: [0, 0, 0],
  };
  params.s = S;
}

// One integration step of the whole cable.
function step(S, D) {
  const { v, h, nv, tc, up, lk } = S;
  const t = S.t;
  // Each cell holds its plateau a little longer or shorter than its neighbours,
  // a slow drift along the cable plus a noise that forgets over about 3 s, so
  // the stretch that alternates, and the node between stretches, keeps moving.
  if (((t / DT) | 0) % 600 === 0) {
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1);
      const g = 0.55 * sin(2 * PI * (1.3 * x + t / 9300) + S.p1) + 0.45 * sin(2 * PI * (2.3 * x - t / 14100) + S.p2) + 0.5 * (x - 0.5);
      tc[i] = TCLOSE * (1 + 0.05 * g + S.ns[i]);
    }
    // Every 120 ms of muscle time the noise forgets a little and takes a new
    // draw, smoothed over about five cells.
    const w = S.nw;
    for (let i = 0; i < N; i++) w[i] = random() + random() + random() - 1.5;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < N; i++) S.nb[i] = (w[i > 0 ? i - 1 : 0] + w[i] + w[i < N - 1 ? i + 1 : N - 1]) / 3;
      w.set(S.nb);
    }
    for (let i = 0; i < N; i++) S.ns[i] = 0.965 * S.ns[i] + 0.1 * w[i];
    // The links between cells drift too: some stretches conduct a little
    // faster, some slower, and the stretches move.
    for (let i = 0; i < N; i++) w[i] = random() + random() + random() - 1.5;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < N; i++) S.nb[i] = (w[i > 0 ? i - 1 : 0] + w[i] + w[i < N - 1 ? i + 1 : N - 1]) / 3;
      w.set(S.nb);
    }
    for (let i = 0; i < N; i++) {
      S.nl[i] = 0.985 * S.nl[i] + 0.2 * w[i];
      S.lk[i] = D * (1 + cl(1.3 * S.nl[i], -0.35, 0.35));
    }
  }
  const stim = t < S.stimEnd, ec = t < S.ecEnd;
  for (let i = 0; i < N; i++) {
    const vi = v[i], hi = h[i];
    const fl = i > 0 ? lk[i - 1] * (v[i - 1] - vi) : 0, fr = i < N - 1 ? lk[i] * (v[i + 1] - vi) : 0;
    let dv = (hi * vi * vi * (1 - vi)) / TIN - vi / TOUT + fl + fr;
    if (stim && i < 3) dv += 0.6;
    if (ec && i >= S.ecCell - 1 && i <= S.ecCell + 1) dv += 0.6;
    nv[i] = vi + DT * dv;
    h[i] = hi + DT * (vi < VG ? (1 - hi) / TOPEN : -hi / tc[i]);
  }
  for (let i = 0; i < N; i++) {
    const o = v[i];
    v[i] = nv[i];
    if (o < 0.5 && v[i] >= 0.5) up[i] = t;
  }
  S.t += DT;
  // The pacing stimulus, and what happens when the muscle is not ready for it.
  if (S.check > 0 && S.t >= S.check) {
    S.check = -1;
    if (up[1] < S.lastStim) S.retry = true;
  }
  if (S.retry && h[0] > 0.52 && v[0] < 0.08) {
    S.retry = false;
    S.nextStim = S.t;
  }
  if (S.t >= S.nextStim) {
    S.stimEnd = S.t + 2;
    S.lastStim = S.t;
    S.check = S.t + 10;
    // The period follows the knob 9 ms a beat, wanders a few percent, and now
    // and then the pacemaker rests a beat longer. A stray beat from a random
    // cell comes in most beats, at some time inside the cycle.
    const target = 515 + 45 * S.cycle;
    S.bclNow += cl(target - S.bclNow, -9, 9);
    S.ou = 0.6 * S.ou + 0.0616 * (random() + random() + random() - 1.5);
    let bcl = S.bclNow * (1 + cl(S.ou, -0.12, 0.12) + 0.012 * sin((2 * PI * S.t) / 5300 + S.p3) + 0.008 * sin((2 * PI * S.t) / 8100 + S.p4));
    S.ecCool--;
    if (S.ecCool <= 0 && random() < 0.62) {
      S.ecAt = S.t + bcl * (0.3 + 0.5 * random());
      S.ecCell = 6 + floor(random() * 52);
      S.ecCool = 1;
    }
    S.pauseCool--;
    if (S.pauseCool <= 0 && random() < 0.09) {
      bcl *= 1.32;
      S.pauseCool = 7;
    }
    S.nextStim = S.t + bcl;
  }
  if (S.ecAt > 0 && S.t >= S.ecAt) {
    S.ecAt = -1;
    S.ectopic = true;
  }
  // A stray beat waits until its cell is rested, then fires three cells.
  if (S.ectopic && v[S.ecCell] < 0.08 && h[S.ecCell] > 0.5) {
    S.ectopic = false;
    S.ecEnd = S.t + 2;
  }
}

function pushRow(S) {
  const rv = S.rv, rh = S.rh, re = S.re;
  rv.copyWithin(N, 0, (NR - 1) * N);
  rh.copyWithin(N, 0, (NR - 1) * N);
  re.copyWithin(N, 0, (NR - 1) * N);
  for (let i = 0; i < N; i++) {
    rv[i] = S.v[i];
    rh[i] = S.h[i];
    const age = S.t - S.up[i];
    re[i] = S.v[i] > 0.5 ? exp(-age / 30) : 0;
  }
}

function advance(S, ms) {
  S.acc += ms;
  const D = 0.7 * Math.pow(2, S.coup);
  while (S.acc >= DT) {
    S.acc -= DT;
    step(S, D);
    if (S.t >= S.rowNext) {
      pushRow(S);
      S.rowNext += ROW;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0], d = cl(dt || 0, 0, 0.1);
  S.hue = k[0];
  S.speed = cl(k[1], 0.2, 3);
  S.cycle = cl(k[2], -1, 1);
  S.coup = cl(k[3], -1, 1);
  if (!S.warm) {
    // The record is already there when the panel lights: six seconds of
    // muscle time settle the cable from a 600 ms cycle onto the knob's, and
    // the last 3.9 s stay in the rows.
    S.warm = true;
    S.bclNow = 600;
    advance(S, 130 * ROW + 6000);
  }
  if (input.btnPressed && input.btnPressed[0]) {
    S.ectopic = true;
    S.ecCell = 6 + floor(random() * 52);
  }
  advance(S, d * S.speed * 15 * ROW);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const rv = S.rv, rh = S.rh, re = S.re, c1 = S.c1, c2 = S.c2;
  const frac = cl((S.t - (S.rowNext - ROW)) / ROW, 0, 1);
  const hb = S.hue;
  for (let y = 0; y < H; y++) {
    const j = y + 1 - frac, a = floor(j), w = j - a;
    const o0 = a * N, o1 = o0 + N;
    for (let x = 0; x < W; x++) {
      const V = rv[o0 + x] * (1 - w) + rv[o1 + x] * w;
      const Hh = rh[o0 + x] * (1 - w) + rh[o1 + x] * w;
      const E = re[o0 + x] * (1 - w) + re[o1 + x] * w;
      // Cubed, so the half-and-half pixel where a band ends fades to black
      // instead of an olive that is half amber and half navy.
      const ap0 = sm(0.38, 0.62, V), ap = ap0 * ap0 * ap0;
      // On the plateau h runs from where the beat started (high after a long
      // rest) down to 0.2, where the cell lets go: rose, crimson, amber.
      const q = cl((0.92 - Hh) / 0.72, 0, 1);
      // Rose at the upstroke, a deep crimson body, then a quick turn through
      // red-orange into a yellow-amber tail (40 degrees) that is brighter than
      // the body, since a dim orange reads brown on the panel.
      hsv(hb + 0.91 + 0.08 * sm(0, 0.5, q) + 0.124 * sm(0.5, 0.85, q), 0.86 - 0.5 * E, min(1, 0.38 + 0.05 * (1 - q) + 0.36 * sm(0.55, 0.9, q) + 0.5 * E), c1);
      hsv(hb + 0.63 - 0.03 * sm(0.2, 0.9, Hh), 0.85, 0.07 + 0.11 * sm(0.2, 0.9, Hh), c2);
      display.setPixel(
        x, y,
        (c2[0] + (c1[0] - c2[0]) * ap) * 255 + 0.5 | 0,
        (c2[1] + (c1[1] - c2[1]) * ap) * 255 + 0.5 | 0,
        (c2[2] + (c1[2] - c2[2]) * ap) * 255 + 0.5 | 0,
      );
    }
  }
}
