// ===== Patternflow pattern =====
// Title:   Galvo Trace
// Family:  galvo
// Idea:    A laser-show scanner mirror, a damped spring on each axis, chases the corners of a rotating star polygon and leaves a green trace that glows white at the beam and fades as it ages.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: galvanometer laser scanner modelled as a damped second-order mirror, laser-show style; the drawing original, pattern round 332
// Round:   332
// ===============================
// @matrix 64x128
// @knobs Corners=7..12, Inertia=0..4, Damping=-1..1, Flyback=0..1
//
// Knob 1: Corners. How many corners the star has, 7 to 12 (the knob rounds to a whole corner), opening at 7. The beam walks every k-th corner, with k from 2 up to the largest step that still closes: 7 draws a heptagram, 8 two squares or an octagram, 9 and 10 take k up to 4, 11 and 12 up to 5. When n and k share a factor the figure is several closed shapes laid over each other, 12 with k at 4 being four triangles. Turning the knob starts a new figure at once. Each figure lasts two to four passes of the star and then gives way to another k, size, turning rate and speed.
// Knob 2: Inertia. How heavy the mirror is. Its natural frequency is 85 rad/s at 0 (a swing of 74 ms), 54 rad/s at the opening 2 (117 ms) and 14 rad/s at 4 (460 ms). At 0 it keeps up with a side drawn in about a tenth of a second and the corners are nearly sharp; at 2 they are rounded; past 2 the beam is given more time on each side, 2.5 times as long from 3.3, and still lags, so the star shrinks into long loops that cut and overshoot the corners and cross the panel slowly. The drive rises with the weight, so the figure keeps about the same reach across the knob.
// Knob 3: Damping. How hard the mirror's own motion is braked, as a damping ratio of 0.25 at -1, 0.41 at 0, the opening, and 1 at 1. At -1 the mirror is under-damped: it overshoots each corner and swings back, so the points grow curls and the sides bow. At 0 a corner overshoots a little. At 1 the mirror is critically damped, nothing overshoots, corners are round, and the drive is raised by 10 to 60 percent to keep the figure at the same size.
// Knob 4: Flyback. How much of the blanked jumps the eye sees. The beam is switched off for every jump to a new starting corner and between the two halves of a pass, but the mirror still has to fly there, ringing as it settles. Up to 0.08, which takes in the opening 0.06, the jumps are dark. Above that they are drawn in a second beam, violet blue, faint at first and at full strength from 0.92, where each jump leaves a wide ribbon that lasts about four seconds, so the green star sits among violet chords.
//
// The picture. A beam of 532 nm green, white at its head, cooling to a dark teal over about three seconds on a black ground, two to three LEDs wide. The star is sized past the panel, on a rounded square, so its points reach all four edges. It turns once in 26 to 72 s and breathes along x every 11.3 s and along y every 17.9 s. It wanders about the middle on 28.4 s and 44.3 s clocks, and each corner swells and shrinks on a clock of its own (periods from 6 to 53 s). None of these divide each other, so the figure does not come back the same.
//
// The mirror. Each axis is a second-order system, position and velocity, stepped every millisecond with the force w^2 times the error minus damping times the velocity, in 32-bit fixed point. The command walks along a side in about a tenth of a second (the side's length against a pentagram's keeps the beam near one speed) and waits 22 ms at the corner, so the mirror lags, rounds the corner and rings at it. A jump is a true step of the command, held 140 ms at the opening, so the mirror flies across with its overshoot. The y mirror is slower than the x mirror by a fifth. The natural frequency is at most 0.085 per step and the damping term at most 0.17, which keeps the step stable at every end of Inertia and Damping.
//
// The trace. Every step stamps the path the beam took into a buffer of one 16-bit time per LED: the time it was last lit, and one bit for which beam. A stamp of up to 12 points along the path, each over 25 LEDs (49 for the second beam), writes an age penalty by distance from the point, so the core is the newest and the edge is already green, and only the newer time stays. Drawing a frame is one read and one colour lookup per LED. The panel is the buffer read at the present time, so nothing is cleared or faded.
//
// The device twin, galvo-trace.h, draws the same frames: the mirror and the stamps are integer arithmetic on tables built at load, the clocks are 32-bit phases that wrap by themselves, every random number is one 32-bit draw, and a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The first update runs 4000 steps, four seconds of beam, so the trace is already on the panel at the opening and the knobs show at once.

const W = 64;
const H = 128;
const STEP = 1000; // us of beam time in one substep
const NQ = 1200; // age steps of 4 ms in the colour tables: 4.8 s
const PENN = 400; // footprint tables: 1/32 LED^2 a step, out to 12.5 LED^2
const RAMP = 96; // substeps the command takes along one side of a pentagram
const HOLD = 22; // and waits at the corner
const HOPT = 140; // substeps a jump takes
const PRIME = 4000; // substeps run before the first frame
const MAXSTAMP = 12; // points stamped along one substep's path, at most
const EMAX = 100 << 20; // clamps on the spring's error, the mirror's speed and its place, Q20 LED
const UMAX = 12 << 20;
const PMAX = 150 << 20;

// the figure's clocks, a 32-bit phase and its rate a substep
const RATE_BX = 380000; // breath along x, 11.3 s
const RATE_BY = 240000; // breath along y, 17.9 s
const RATE_V = 26843; // the corners' breath, 160 s times 3 + 2i for corner i
const RATE_OX = 151000; // drift along x, 28.4 s
const RATE_OY = 97000; // drift along y, 44.3 s
const RX10 = 38912; // the ring the corners sit on, in 1/1024 LED: 38 LED either way of the middle, a little past the panel's 32
const RY10 = 79872; // 78 LED, past the panel's 64
const SQP = 8; // how square the ring is
const FXC = 3700, FXA = 396; // the breath along x, Q12 of the ring: 0.9 and 0.1 either way
const FYC = 3640, FYA = 456;
const AMPV = 4500; // each corner's own breath, Q14: 0.27 of its radius
const OXA = 9216; // the drift, 1/1024 LED: 9 LED along x
const OYA = 18432; // 18 LED along y

// the mirror
const OMA = 0.33; // the natural frequency falls by 2^-0.33 a unit of Inertia up to 2, and by 2^-0.99 beyond
const OMB = 0.99;
const TSREF = 3604; // the natural frequency, 55 rad/s as a step in Q16, below which the beam is given more time on a side
const TSMAX = 640; // at most 2.5 times as long, Q8

// colour
const LT = 1.25; // seconds the green trace takes to fall to a third
const LTH = 4.5; // and the violet one
const PHE = 3.0, PHS = 1.6; // reach and softness of the violet footprint, LED
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
// where a ray at each angle leaves a rounded square of half-width 1: the corners of the figure reach into the panel's
const SQX = new Int32Array(1024);
const SQY = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const c = Math.cos((i * 2 * Math.PI) / 1024), s = Math.sin((i * 2 * Math.PI) / 1024);
  const m = Math.pow(Math.pow(Math.abs(c), SQP) + Math.pow(Math.abs(s), SQP), 1 / SQP);
  SQX[i] = Math.round((c / m) * 16384);
  SQY[i] = Math.round((s / m) * 16384);
}
// the mirror's natural frequency times a step (Q16) along the Inertia knob, 32 entries a unit of the knob
const OM = new Int32Array(130);
for (let i = 0; i < 130; i++) OM[i] = Math.round(85 * Math.pow(2, -(i <= 64 ? (OMA * i) / 32 : OMA * 2 + (OMB * (i - 64)) / 32)) * 0.001 * 65536);
// the damping ratio (Q16) along the Damping knob, 32 entries a unit of the knob
const ZT = new Int32Array(66);
for (let i = 0; i < 66; i++) ZT[i] = Math.round((0.25 + 0.75 * Math.pow(i / 64, 2.2)) * 65536);
// how far the command is pushed out or drawn in, Q8, so the beam fills the panel whatever the mirror: rows are the
// Inertia knob at 0, 1, 2, 3 and 4, columns the Damping knob at -1, 0 and 1. A heavy, well damped mirror falls short
// of the corners and is driven harder; a ringing one overshoots and is driven less. Measured on this simulation
const GNX = [
  [249, 258, 285],
  [242, 254, 293],
  [233, 250, 303],
  [235, 252, 305],
  [205, 239, 341],
];
const GNY = [
  [243, 255, 293],
  [233, 250, 304],
  [222, 245, 320],
  [221, 243, 315],
  [189, 237, 385],
];

// the beam's brightness by age, and the footprint a stamp leaves
const LUM = new Float64Array(NQ);
const LUMH = new Float64Array(NQ);
for (let a = 0; a < NQ; a++) {
  LUM[a] = Math.exp(-Math.pow((a * 0.004) / LT, 1.4)) * (1 - Math.pow(a / NQ, 6));
  LUMH[a] = Math.exp(-Math.pow((a * 0.004) / LTH, 1.2)) * (1 - Math.pow(a / NQ, 6));
}
const LUT = new Uint8Array(2 * NQ * 3);
{
  const AT = [0, 0.025, 0.08, 0.35, 0.9, 2.0, 4.8];
  // laser green, white at the head, cooling to teal; and the second beam, a violet blue, for the flyback
  const K = [
    [[240, 255, 240], [160, 255, 190], [50, 255, 90], [0, 235, 120], [0, 190, 150], [0, 120, 150], [0, 90, 130]],
    [[255, 240, 255], [215, 170, 255], [185, 125, 255], [160, 100, 255], [135, 80, 245], [100, 55, 205], [65, 35, 160]],
  ];
  for (let a = 0; a < NQ; a++) {
    const t = a * 0.004;
    let s = 0;
    while (s < 5 && t >= AT[s + 1]) s++;
    const u = (t - AT[s]) / (AT[s + 1] - AT[s]);
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 3; c++) LUT[(b * NQ + a) * 3 + c] = Math.round((K[b][s][c] + (K[b][s + 1][c] - K[b][s][c]) * u) * (b ? LUMH[a] : LUM[a]));
  }
}
// the footprint of a stamp as an age penalty: the second beam's is wider and softer
const PEN = new Uint16Array(PENN);
const PENH = new Uint16Array(PENN);
for (let i = 0; i < PENN; i++) {
  const d = Math.sqrt((i + 0.5) / 32);
  for (const [tab, edge, span, lum] of [[PEN, 1.8, 1.1, LUM], [PENH, PHE, PHS, LUMH]]) {
    let p = (edge - d) / span;
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    p = p * p * (3 - 2 * p);
    let a = 0;
    while (a < NQ && lum[a] > p) a++;
    tab[i] = p < 0.02 ? NQ : a;
  }
}
const RECIP = new Int32Array(MAXSTAMP + 1);
for (let i = 1; i <= MAXSTAMP; i++) RECIP[i] = Math.floor(65536 / i);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ts: new Uint16Array(W * H).fill(32768 - NQ),
    tick: 0, acc: 0, primed: false,
    px: 0, py: 0, ux: 0, uy: 0, cx: 0, cy: 0, bx: 8192, by: 16384, ax: 0, ay: 0, tx: 0, ty: 0, mt: 0, ramp: 0,
    kx: 0, ky: 0, dx: 0, dy: 0, gx: 256, gy: 256, tsc: 256, hopPen: NQ, nWant: 7,
    phR: 0x1234abcd, phBX: 0x6a09e667, phBY: 0x3c6ef372, phV: 0x2545f491, phOX: 0x51ed270b, phOY: 0x7f4a7c15,
    n: 7, k: 2, g: 1, L: 7, dir: 1, off: 0, loops: 0, newFig: 1, rate: 113000, sx: 256, sy: 256, rampLen: RAMP,
    cur: 0, a: 0, phase: 0, step: 2, loopLeft: 0, hop: 1, mleft: 0,
  };
}

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

function startFigure(st, first) {
  const n = st.nWant;
  st.n = n;
  const kmax = (n - 1) >> 1;
  let k = 2 + ((rnd32() >>> 16) % (kmax - 1));
  if (!first && k === st.k) k = 2 + ((k - 1) % (kmax - 1));
  st.k = k;
  st.g = gcd(n, k);
  st.L = n / st.g;
  const r = rnd32();
  st.dir = r >>> 31 ? 1 : -1;
  st.off = (r >>> 12) & 1023;
  st.loops = (2 + ((rnd32() >>> 16) % 3)) * st.g;
  // this figure's own turn rate, size and speed
  const q = rnd32();
  st.rate = 60000 + (q & 31) * 3500;
  st.sx = 216 + ((q >>> 5) & 15) * 2 + 10;
  st.sy = 216 + ((q >>> 9) & 15) * 2 + 10;
  st.rampLen = 84 + ((q >>> 13) & 15) * 2;
  st.newFig = 1;
  st.phase = 1;
  st.loopLeft = 0;
  st.mleft = 0;
}

// where the beam is told to go: vertex i of the figure now
function aim(st) {
  const n = st.n;
  const a = (st.off + st.dir * (st.phR >>> 22) + ((((st.cur << 10) + (n >> 1)) / n) | 0)) & 1023;
  const fx = FXC + ((FXA * SIN[st.phBX >>> 22]) >> 14);
  const fy = FYC + ((FYA * SIN[st.phBY >>> 22]) >> 14);
  const rx = Math.imul(Math.imul(RX10, fx) >> 12, st.sx) >> 8;
  const ry = Math.imul(Math.imul(RY10, fy) >> 12, st.sy) >> 8;
  // each corner breathes on a clock of its own
  const rf = 16384 + ((AMPV * SIN[(Math.imul(st.phV, 3 + 2 * st.cur) + Math.imul(st.cur, 0x9e3779b9)) >>> 22]) >> 14);
  let x = Math.imul(Math.imul(rx, SQX[a]) >> 14, rf) >> 14;
  let y = Math.imul(Math.imul(ry, SQY[a]) >> 14, rf) >> 14;
  // the whole figure drifts about the middle of the panel
  st.tx = (Math.imul(x, st.gx) >> 8) + ((OXA * SIN[st.phOX >>> 22]) >> 14);
  st.ty = (Math.imul(y, st.gy) >> 8) + ((OYA * SIN[st.phOY >>> 22]) >> 14);
}

// a jump: the command goes at once to vertex cur, and the beam follows
function jump(st) {
  st.hop = 1;
  st.mleft = (HOPT * st.tsc) >> 8;
  st.ramp = 0;
  st.mt = 0;
  aim(st);
  st.ax = st.tx;
  st.ay = st.ty;
}

function nextMove(st) {
  if (st.loopLeft > 0) {
    st.loopLeft--;
    st.cur = (st.cur + st.step) % st.n;
    st.hop = 0;
    // the side's length against a pentagram's: the beam keeps something like one speed whichever figure it draws
    const r = ((SIN[((512 * st.k) / st.n) | 0] * 1024) / 15582) | 0;
    const len = (st.rampLen * r) >> 10;
    st.mleft = ((len + HOLD) * st.tsc) >> 8;
    st.ramp = (len * st.tsc) >> 8;
    st.mt = 0;
    st.ax = st.tx;
    st.ay = st.ty;
    aim(st);
  } else if (st.phase === 0 && st.L >= 4) {
    // the first arm is drawn: back to where the loop began, to draw the other arm in reverse
    st.phase = 1;
    st.cur = st.a;
    st.step = st.n - st.k;
    st.loopLeft = st.L - (st.L >> 1);
    jump(st);
  } else {
    if (!st.newFig && --st.loops <= 0) startFigure(st, false);
    if (st.newFig) {
      st.cur = (rnd32() >>> 16) % st.n;
      st.newFig = 0;
    } else {
      // a chord that is not a side of the figure
      const n = st.n, g = st.g, kk = Math.min(st.k, n - st.k);
      let c1 = 0, c2 = 0;
      for (let c = n >> 1; c >= 1; c--) {
        if (c === kk || (g > 1 && c % g === 0)) continue;
        if (!c1) c1 = c;
        else {
          c2 = c;
          break;
        }
      }
      const r = rnd32();
      const c = r & 1 && c2 ? c2 : c1;
      st.cur = (r >>> 1) & 1 ? (st.cur + c) % n : (st.cur + n - c) % n;
    }
    st.a = st.cur;
    st.phase = 0;
    st.step = st.k;
    st.loopLeft = st.L >= 4 ? st.L >> 1 : st.L;
    jump(st);
  }
}

function stamp(st, x8, y8, extra, kind) {
  const ts = st.ts, tq = st.tick >>> 2;
  const r = kind ? 3 : 2, cx0 = (x8 >> 8) - r, cy0 = (y8 >> 8) - r;
  for (let j = 0; j <= 2 * r; j++) {
    const cy = cy0 + j;
    if (cy < 0 || cy >= H) continue;
    const dy = cy * 256 + 128 - y8, dy2 = dy * dy;
    for (let i = 0; i <= 2 * r; i++) {
      const cx = cx0 + i;
      if (cx < 0 || cx >= W) continue;
      const dx = cx * 256 + 128 - x8;
      const d = (dx * dx + dy2) >> 11;
      if (d >= PENN) continue;
      const pen = (kind ? PENH[d] : PEN[d]) + extra;
      if (pen >= NQ) continue;
      const k = cy * W + cx;
      if (pen < ((tq - ts[k]) & 0x7fff)) ts[k] = ((tq - pen) & 0x7fff) | (kind << 15);
    }
  }
}

function stampLine(st, x0, y0, x1, y1, extra, kind) {
  const dx = x1 - x0, dy = y1 - y0;
  const m = Math.max(Math.abs(dx), Math.abs(dy));
  let ns = 1 + (m >> 8);
  if (ns > MAXSTAMP) ns = MAXSTAMP;
  const r = RECIP[ns];
  for (let i = 1; i <= ns; i++) {
    const w = i * r;
    stamp(st, x0 + ((dx * w) >> 16), y0 + ((dy * w) >> 16), extra, kind);
  }
}

function step(st) {
  st.tick = (st.tick + 1) >>> 0;
  st.phR = (st.phR + st.rate) >>> 0;
  st.phBX = (st.phBX + RATE_BX) >>> 0;
  st.phBY = (st.phBY + RATE_BY) >>> 0;
  st.phV = (st.phV + RATE_V) >>> 0;
  st.phOX = (st.phOX + RATE_OX) >>> 0;
  st.phOY = (st.phOY + RATE_OY) >>> 0;
  if (--st.mleft <= 0) nextMove(st);
  if (st.mt < st.ramp) {
    st.mt++;
    const w = ((st.mt << 12) / st.ramp) | 0;
    st.cx = (st.ax + (((st.tx - st.ax) * w) >> 12)) << 10;
    st.cy = (st.ay + (((st.ty - st.ay) * w) >> 12)) << 10;
  } else {
    st.cx = st.tx << 10;
    st.cy = st.ty << 10;
  }

  let e = st.cx - st.px;
  e = e < -EMAX ? -EMAX : e > EMAX ? EMAX : e;
  let u = st.ux + (Math.imul(e >> 10, st.kx) >> 10) - (Math.imul((st.ux + 128) >> 8, st.dx) >> 8);
  u = u < -UMAX ? -UMAX : u > UMAX ? UMAX : u;
  st.ux = u;
  let p = st.px + u;
  st.px = p < -PMAX ? -PMAX : p > PMAX ? PMAX : p;
  e = st.cy - st.py;
  e = e < -EMAX ? -EMAX : e > EMAX ? EMAX : e;
  u = st.uy + (Math.imul(e >> 10, st.ky) >> 10) - (Math.imul((st.uy + 128) >> 8, st.dy) >> 8);
  u = u < -UMAX ? -UMAX : u > UMAX ? UMAX : u;
  st.uy = u;
  p = st.py + u;
  st.py = p < -PMAX ? -PMAX : p > PMAX ? PMAX : p;

  const x8 = 8192 + (st.px >> 12), y8 = 16384 + (st.py >> 12);
  if (!st.hop) stampLine(st, st.bx, st.by, x8, y8, 0, 0);
  else if (st.hopPen < NQ) stampLine(st, st.bx, st.by, x8, y8, st.hopPen, 1);
  st.bx = x8;
  st.by = y8;

  if ((st.tick & 0x7fff) === 0) {
    const ts = st.ts, tq = st.tick >>> 2;
    for (let i = 0; i < W * H; i++) if (((tq - ts[i]) & 0x7fff) >= NQ) ts[i] = (tq - NQ) & 0x7fff;
  }
}

function gainOf(t, i, j, f, g) {
  const a = t[i][j] + (((t[i][j + 1] - t[i][j]) * g) >> 8);
  const b = t[i + 1][j] + (((t[i + 1][j + 1] - t[i + 1][j]) * g) >> 8);
  return a + (((b - a) * f) >> 8);
}

function lerpTab(tab, t) {
  const i = t >> 8, f = t & 255;
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 8);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [7, 2, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 7 ? 7 : n > 12 ? 12 : n;
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const t2 = Math.floor(k2 * 8192);
  const om = lerpTab(OM, t2);
  const omy = (om * 13107) >> 14;
  const zt = lerpTab(ZT, Math.floor((k3 + 1) * 8192));
  st.kx = (om * om) >> 12;
  st.ky = (omy * omy) >> 12;
  st.dx = (zt * om) >> 15;
  st.dy = (zt * omy) >> 15;
  // a heavy mirror is given more time on each side, so it can get there
  st.tsc = Math.min(TSMAX, Math.max(256, ((TSREF << 8) / om) | 0));
  {
    const i = Math.min(3, Math.floor(k2)), j = Math.min(1, Math.floor(k3 + 1));
    const f = Math.floor((k2 - i) * 256), g = Math.floor((k3 + 1 - j) * 256);
    st.gx = gainOf(GNX, i, j, f, g);
    st.gy = gainOf(GNY, i, j, f, g);
  }
  const f = k4 <= 0.08 ? 0 : (k4 - 0.08) / 0.84;
  const fq = Math.min(256, Math.floor(f * 256));
  st.hopPen = fq <= 0 ? NQ : NQ - ((NQ * fq) >> 8);
  st.nWant = n;

  if (!st.primed) {
    st.primed = true;
    startFigure(st, true);
    for (let i = 0; i < PRIME; i++) step(st);
  } else if (n !== st.n) startFigure(st, false);

  let us = Math.round(dt * 1e6);
  us = us > 100000 ? 100000 : us;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const ts = st.ts, tq = st.tick >>> 2;
  let i = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = ts[i++];
      const age = (tq - v) & 0x7fff;
      if (age >= NQ) display.setPixel(x, y, 0, 0, 0);
      else {
        const o = ((v >> 15) * NQ + age) * 3;
        display.setPixel(x, y, LUT[o], LUT[o + 1], LUT[o + 2]);
      }
    }
}
