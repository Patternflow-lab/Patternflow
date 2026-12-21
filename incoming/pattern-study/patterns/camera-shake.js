// ===== Patternflow pattern =====
// Title:   Camera Shake
// Family:  longexposure
// Idea:    The lights of a night street hold still while the shutter is open and the hand holding the camera moves, so every light draws the same gesture at once, a chorus of one stroke in many colours, larger for the near lights when the camera slides and turned about the middle when it twists, and each photograph holds a moment and dissolves into the next.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: camera-shake and camera-toss photography, long exposures of night lights taken with the camera moved on purpose; original, pattern round 605
// Round:   605
// ===============================
// @matrix 64x128
// @knobs Throw=-1..1, Flicks=0..4, Grip=-1..1, Focus=-1..1
//
// Knob 1: Throw. How the camera moves while the shutter is open. At -1 the zoom ring is turned, so every light streaks straight out from the middle; at -0.5 the camera twists, so the lights draw arcs about the middle; at the opening the hand shakes the camera, so every light draws the very same stroke; at 0.5 the camera slides sideways, so the near lights draw the stroke large and the far ones small; at 1 it is thrown, twisting and sliding at once, and the strokes curl into loops that differ by place and distance.
// Knob 2: Flicks. How many flicks of the hand an exposure holds, one at 0 and five at 4, three at the opening. Between flicks the hand rests, and every light burns a bright knot where it rested.
// Knob 3: Grip. How hard the hand moves. At -1 the camera is almost steady and every light is a small knot with a tremor in it; at the opening the strokes are a few times a light's spacing; at 1 they sweep across the panel and cross each other.
// Knob 4: Focus. Where the lens is focused. At -1 on the nearest lights, so the far ones swell into rings, a bright rim round a dim middle; at 1 on the far ones, so the near ones are the rings, and their strokes are hollow tubes.
//
// The street. A scene is a few dozen lights at different distances: lamps in rows that run off to a
// vanishing point, neon signs in small clusters, traffic signals that change, a blinking beacon high
// up and dim lights far off. Sodium lamps and neon flicker with the mains, three phases of it, so
// where a light moves fast its stroke breaks into beads; where it moves slowly the flicker averages
// out. Signals change colour, and a change during an exposure changes the stroke's colour partway.
// After a few photographs the camera turns to another street: an avenue, a bridge, a market, a
// highway, a quiet road.
//
// The photograph. Each exposure opens with the hand at rest, then the hand flicks, rests, flicks.
// Every flick is a minimum-jerk move with a small bow in it and the hand's tremor on top, so each
// light leaves a knot where the hand rests and a stroke that is faint where it was fast. The
// exposure builds in a film of sixteen bits a channel; it is read through a curve that keeps faint
// strokes visible and burns the knots white. When the shutter closes the photograph holds, and when
// the next exposure opens it dissolves under the new strokes. While the shutter is open the lights
// themselves are drawn where they are, so the chorus can be seen moving together.
//
// The device twin, camera-shake.h, draws the same frames: every number is an integer, the sine is
// a table built from Bhaskara's rational approximation, the minimum-jerk and bow profiles and the
// tone curve are tables built with integer arithmetic, and the random generator is a xorshift
// seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const CXQ = 8064, CYQ = 16256; // the middle of the panel, Q8 LEDs
const NL = 56; // the most lights a scene holds
const FADE = 140; // ticks over which the last photograph dissolves
const FM = 41506; // mains flicker as the panel plays it, 38 Hz, Q16 cycles a tick
const FBK = 983; // a beacon's blink, 0.9 Hz
const MAINS_D = 29491, MAINS_LO = 30; // the flicker's lit share of a cycle (0.45) and its floor, Q8
const BEAC_D = 19661; // a beacon is lit for 0.3 of its cycle
const T1 = 7973, T2 = 12998, T3 = 9503, T4 = 14309; // the hand's tremor, 7.3, 11.9, 8.7 and 13.1 Hz
const E0 = 1100, EBLK = 48; // the tone curve's knee and its black level, film units
// Throw's five anchors (-1, -0.5, 0, 0.5, 1): how much of each move the flick carries, Q8
const WP = [40, 64, 256, 16, 90]; // pan, every light alike
const WR = [64, 256, 0, 0, 230]; // twist about the middle
const WZ = [256, 0, 0, 0, 0]; // zoom
const WS = [0, 0, 0, 256, 256]; // slide, by nearness
const WB = [256, 256, 256, 256, 560]; // and how far a throw carries
const GL = [640, 3584, 11776]; // Grip: a flick's length, Q8 LEDs
const GT = [40, 80, 150]; // Grip: the tremor, Q8 LEDs
const GD = [34, 28, 22]; // Grip: a flick's ticks
const GA = [256, 256, 420]; // Grip: the light a hard throw is given, so a long stroke stays seen
const FOC = [3800, 900, 0]; // Focus: the nearness in focus, Q12
// the exposure the photographer gives each kind of street (avenue, bridge, market, highway, quiet road), Q8,
// so a sparse bridge and a crowded market come out about as bright
const SEXP = [225, 400, 191, 261, 358];
const COLS = [
  [255, 118, 22], // sodium
  [205, 222, 255], // white LED
  [255, 196, 120], // warm white
  [255, 30, 46], // neon red
  [255, 46, 170], // neon pink
  [52, 96, 255], // neon blue
  [30, 226, 220], // neon cyan
  [60, 255, 90], // neon green
  [255, 22, 12], // signal red
  [255, 150, 0], // signal amber
  [30, 255, 150], // signal green
  [255, 16, 16], // beacon
];
const K_STEADY = 0, K_MAINS = 1, K_BEACON = 2, K_SIGNAL = 3;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
function at5(A, v) {
  const t = v + 256, i = t >> 7;
  if (i >= 4) return A[4];
  return A[i] + (((A[i + 1] - A[i]) * (t & 127)) >> 7);
}

// floor(sqrt(n)) for n up to 2^33
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// the minimum-jerk move 10u^3 - 15u^4 + 6u^5 and the bow 16u^2(1-u)^2, Q14, 256 steps
const MJ = new Int32Array(257), BW = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  MJ[i] = Math.floor((i * i * i * (655360 - 3840 * i + 6 * i * i)) / 67108864);
  BW[i] = (i * i * (256 - i) * (256 - i)) >> 14;
}
function prof(T, u) {
  const i = u >> 8;
  if (i >= 256) return T[256];
  return T[i] + (((T[i + 1] - T[i]) * (u & 255)) >> 8);
}

// a soft point: a cubic B-spline in four taps at sixteen sub-LED phases, Q8, each phase summing to 256
const KX = new Int32Array(64);
for (let i = 0; i < 16; i++) {
  const a = 16 - i;
  const w0 = Math.floor((a * a * a * 256) / 24576);
  const w3 = Math.floor((i * i * i * 256) / 24576);
  const w2 = Math.floor(((-3 * i * i * i + 48 * i * i + 768 * i + 4096) * 256) / 24576);
  KX[i * 4] = w0;
  KX[i * 4 + 1] = 256 - w0 - w2 - w3;
  KX[i * 4 + 2] = w2;
  KX[i * 4 + 3] = w3;
}

// out-of-focus discs: fourteen radii from 1 to 7.5 LEDs, a rim brighter than the middle and a soft
// edge, read by distance in eighths of an LED; each disc's weights sum to 65536
const NQ = 14, ND = 80;
const SQ = new Uint8Array(6400);
for (let i = 0; i < 6400; i++) SQ[i] = isqrt(i);
function discProf(r3, d) {
  if (d < r3 - 8) return 64;
  if (d < r3) return 256;
  if (d < r3 + 8) return (256 * (r3 + 8 - d)) >> 3;
  return 0;
}
const DW = new Int32Array(NQ * ND);
for (let q = 0; q < NQ; q++) {
  const r3 = 8 + 4 * q, R = (r3 >> 3) + 2;
  let sum = 0;
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      const d2 = 64 * (i * i + j * j);
      if (d2 < 6400) sum += discProf(r3, SQ[d2]);
    }
  for (let d = 0; d < ND; d++) DW[q * ND + d] = Math.floor((discProf(r3, d) * 65536) / sum);
}

// the film's tone: a soft knee with a square root, so faint strokes stay above the panel's floor,
// read by film >> 4; and how much a channel's brightest film burns towards white
const TL = new Uint8Array(4096), WL = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  let e = i * 16 + 8 - EBLK;
  if (e < 0) e = 0;
  const x = Math.floor((e * 65536) / (e + E0));
  TL[i] = (isqrt(x * 65536) * 255 + 32768) >> 16;
  let wv = Math.floor(((i * 16 - 9000) * 256) / 30000);
  WL[i] = wv < 0 ? 0 : wv > 230 ? 230 : wv;
}

function newState() {
  return {
    init: 0,
    rs: 1,
    fv: 0, nk: 2, gv: 0, cv: 0,
    film: new Uint16Array(W * H * 3),
    photo: new Uint8Array(W * H * 3),
    n: 0,
    bx: new Int32Array(NL), by: new Int32Array(NL), iz: new Int32Array(NL), amp: new Int32Array(NL),
    col: new Int32Array(NL), kind: new Int32Array(NL), ph: new Int32Array(NL), stm: new Int32Array(NL),
    coc: new Int32Array(NL), lx: new Int32Array(NL), ly: new Int32Array(NL), eacc: new Int32Array(NL), cnt: new Int32Array(NL),
    stype: -1, slen: 0, expN: 0, shots: 0,
    mode: 0, tt: 0, holdD: 0, seg: 0, segT: 0, segD: 0, done: 0, fadeT: FADE, hv: 0,
    // the camera: pan Q8, twist Q16 turns, zoom Q12, slide Q8 at full nearness; and the flick's start
    px: 0, py: 0, ro: 0, zm: 0, sx: 0, sy: 0,
    b0: new Int32Array(6),
    phi: 0, bow: 0, rsg: 1, zsg: 1,
    gc: 0, bc: 0, t1: 0, t2: 0, t3: 0, t4: 0,
    acc: 0,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function addLight(s, x, y, iz, amp, col, kind) {
  if (s.n >= NL) return;
  const i = s.n++;
  s.bx[i] = x;
  s.by[i] = y;
  s.iz[i] = iz < 64 ? 64 : iz > 4000 ? 4000 : iz;
  s.amp[i] = amp;
  s.col[i] = col;
  s.kind[i] = kind;
  s.ph[i] = kind === K_MAINS ? rndi(s, 3) * 21845 : kind === K_BEACON ? rndi(s, 65536) : 0;
  s.stm[i] = kind === K_SIGNAL ? 60 + rndi(s, 480) : 0;
}

// a row of n lights between two ends given on the panel with their nearness, evenly spaced in depth
function row(s, ax, ay, aiz, bx, by, biz, n, amp, col, kind) {
  const za = Math.floor(1048576 / aiz), zb = Math.floor(1048576 / biz);
  for (let k = 0; k < n; k++) {
    const l = Math.floor((k * 256) / (n - 1));
    const z = za + (((zb - za) * l) >> 8);
    const x = Math.floor((ax * za * (256 - l) + bx * zb * l) / (z * 256));
    const y = Math.floor((ay * za * (256 - l) + by * zb * l) / (z * 256));
    const iz = Math.floor(1048576 / z);
    addLight(s, x, y, iz, (amp * (96 + ((iz * 160) >> 12))) >> 8, col, kind);
  }
}

function sign(s, x, y, iz) {
  const c1 = 3 + rndi(s, 5);
  const c2 = rndi(s, 3) === 0 ? 3 + rndi(s, 5) : c1;
  const k = 2 + rndi(s, 3);
  const shape = rndi(s, 3);
  const sp = ((3 + rndi(s, 3)) * iz) >> 3; // Q8 LEDs: wider when near
  const kind = rndi(s, 10) < 7 ? K_MAINS : K_STEADY;
  for (let j = 0; j < k; j++) {
    const dx = shape === 1 ? 0 : j * sp, dy = shape === 0 ? 0 : shape === 1 ? j * sp : (j & 1) * sp;
    addLight(s, x + dx, y + dy, iz, 200, j & 1 ? c2 : c1, kind);
  }
}

function scatter(s, k, vy) {
  for (let j = 0; j < k; j++) {
    const rx = rndi(s, 60), ry = rndi(s, 100), c = rndi(s, 3), rz = rndi(s, 600), ra = rndi(s, 60);
    let y = (vy >> 8) - 50 + ry;
    y = y < 4 ? 4 : y > 124 ? 124 : y;
    addLight(s, (2 + rx) << 8, y << 8, 140 + rz, 120 + ra, c, c === 0 ? K_MAINS : K_STEADY);
  }
}

const pm = (s) => (rndi(s, 2) ? 1 : -1);

// a lane of cars from near the panel's edge to the vanishing point, each a pair of lights
function cars(s, ax, ay, vx, vy, n, col) {
  const za = 437, zb = 3496; // nearness 2400 down to 300
  for (let k = 0; k < n; k++) {
    const l = Math.floor((k * 256) / n) + rndi(s, 20);
    const z = za + (((zb - za) * l) >> 8);
    const x = Math.floor((ax * za * (256 - l) + vx * zb * l) / (z * 256));
    const y = Math.floor((ay * za * (256 - l) + vy * zb * l) / (z * 256));
    const iz = Math.floor(1048576 / z), w = (iz * 3) >> 3;
    const amp = (200 * (96 + ((iz * 160) >> 12))) >> 8;
    addLight(s, x - w, y, iz, amp, col, K_STEADY);
    addLight(s, x + w, y, iz, amp, col, K_STEADY);
  }
}

function lamps(s) {
  const r = rndi(s, 20);
  return r < 12 ? 0 : r < 17 ? 2 : 1;
}

function newScene(s) {
  let t = s.stype < 0 ? 0 : rndi(s, 4);
  if (s.stype >= 0 && t >= s.stype) t++;
  s.stype = t;
  s.n = 0;
  let a, b, c, d, e, f;
  if (t === 0 || t === 4) {
    // an avenue, or a quiet road: rows of lamps overhead that run down to a vanishing point low on
    // the panel, cars queued below it, signals and shop signs at the crossing
    const vx = (20 + rndi(s, 24)) * 256, vy = (58 + rndi(s, 20)) * 256;
    const quiet = t === 4;
    const l1 = lamps(s), l2 = rndi(s, 10) < 7 ? l1 : lamps(s);
    const nn = quiet ? 4 + rndi(s, 3) : 5 + rndi(s, 4);
    a = rndi(s, 20);
    b = rndi(s, 20);
    c = rndi(s, 800);
    d = rndi(s, 4);
    e = rndi(s, 300);
    row(s, vx - (34 + a) * 256, (b - 6) * 256, 3000 + c, vx - (4 + d) * 256, vy - 6 * 256, 480 + e, nn, 230, l1, l1 === 0 ? K_MAINS : K_STEADY);
    if (!quiet || rndi(s, 2)) {
      a = rndi(s, 20);
      b = rndi(s, 20);
      c = rndi(s, 800);
      d = rndi(s, 4);
      e = rndi(s, 300);
      row(s, vx + (34 + a) * 256, (b - 6) * 256, 3000 + c, vx + (4 + d) * 256, vy - 6 * 256, 480 + e, nn, 230, l2, l2 === 0 ? K_MAINS : K_STEADY);
    }
    a = rndi(s, 12);
    b = rndi(s, 3);
    cars(s, vx - (16 + a) * 256, 126 * 256, vx - 256, vy + 2 * 256, quiet ? 2 + b : 3 + b, 8);
    if (!quiet) {
      a = rndi(s, 12);
      b = rndi(s, 3);
      cars(s, vx + (16 + a) * 256, 126 * 256, vx + 256, vy + 2 * 256, 2 + b, 2);
      const sg = 1 + rndi(s, 2);
      for (let j = 0; j < sg; j++) {
        a = pm(s);
        b = rndi(s, 8);
        c = rndi(s, 8);
        d = rndi(s, 700);
        addLight(s, vx + a * (5 + b) * 256, vy - (2 + c) * 256, 900 + d, 220, 8, K_SIGNAL);
      }
      const ns = 1 + rndi(s, 3);
      for (let j = 0; j < ns; j++) {
        a = pm(s);
        b = rndi(s, 22);
        c = rndi(s, 30);
        d = rndi(s, 1800);
        let x = (vx >> 8) + a * (10 + b);
        x = x < 2 ? 2 : x > 58 ? 58 : x;
        sign(s, x * 256, vy - (6 + c) * 256, 1200 + d);
      }
    } else {
      a = rndi(s, 52);
      b = rndi(s, 30);
      c = rndi(s, 200);
      addLight(s, (6 + a) * 256, (8 + b) * 256, 220 + c, 240, 11, K_BEACON);
    }
    scatter(s, quiet ? 6 + rndi(s, 5) : 4 + rndi(s, 5), vy - 10 * 256);
  } else if (t === 3) {
    // a highway from an overpass: lamps on either side and down the middle running up to a
    // vanishing point high on the panel, lanes of red going away and white coming on
    const vx = (20 + rndi(s, 24)) * 256, vy = (10 + rndi(s, 18)) * 256;
    const nn = 7 + rndi(s, 4);
    a = rndi(s, 20);
    b = rndi(s, 16);
    c = rndi(s, 600);
    row(s, vx - (30 + a) * 256, (108 + b) * 256, 3200 + c, vx - 7 * 256, vy + 4 * 256, 420, nn, 230, 0, K_MAINS);
    a = rndi(s, 20);
    b = rndi(s, 16);
    c = rndi(s, 600);
    row(s, vx + (30 + a) * 256, (106 + b) * 256, 3200 + c, vx + 7 * 256, vy + 4 * 256, 420, nn, 230, 0, K_MAINS);
    if (rndi(s, 2)) {
      a = rndi(s, 10);
      row(s, vx + (a - 5) * 256, 132 * 256, 3600, vx, vy + 6 * 256, 420, nn - 2, 200, 1, K_STEADY);
    }
    a = rndi(s, 8);
    b = rndi(s, 3);
    cars(s, vx - (22 + a) * 256, 132 * 256, vx - 3 * 256, vy + 6 * 256, 3 + b, 8);
    a = rndi(s, 8);
    b = rndi(s, 3);
    cars(s, vx + (22 + a) * 256, 132 * 256, vx + 3 * 256, vy + 6 * 256, 2 + b, 2);
    scatter(s, 6 + rndi(s, 5), vy + 46 * 256);
    if (rndi(s, 2)) {
      a = rndi(s, 52);
      b = rndi(s, 10);
      addLight(s, (6 + a) * 256, (2 + b) * 256, 260, 240, 11, K_BEACON);
    }
  } else if (t === 1) {
    // a bridge: a long row of lamps across the middle, a promenade near the bottom, the far bank's
    // lights along the horizon and a beacon or two above
    const vy = (40 + rndi(s, 30)) * 256;
    const c0 = rndi(s, 2) ? 2 : 1;
    a = rndi(s, 20);
    b = rndi(s, 16);
    c = rndi(s, 1000);
    d = rndi(s, 20);
    e = rndi(s, 300);
    f = rndi(s, 8);
    row(s, -(10 + a) * 256, vy + (10 + b) * 256, 2600 + c, (74 + d) * 256, vy + 2 * 256, 350 + e, 10 + f, 220, c0, K_STEADY);
    a = rndi(s, 14);
    b = rndi(s, 12);
    c = rndi(s, 4);
    row(s, -12 * 256, (104 + a) * 256, 3600, 76 * 256, (96 + b) * 256, 2400, 5 + c, 210, 0, K_MAINS);
    scatter(s, 7 + rndi(s, 7), vy - 4 * 256);
    const nb = 1 + rndi(s, 2);
    for (let j = 0; j < nb; j++) {
      a = rndi(s, 52);
      b = rndi(s, 30);
      c = rndi(s, 300);
      addLight(s, (6 + a) * 256, vy - (20 + b) * 256, 200 + c, 240, 11, K_BEACON);
    }
  } else {
    // a market: neon signs near and far all down the street, strings of small warm lights across
    const ns = 5 + rndi(s, 4);
    for (let j = 0; j < ns; j++) {
      a = rndi(s, 54);
      b = rndi(s, 15);
      c = rndi(s, 2300);
      sign(s, (2 + a) * 256, (6 + ((j * 116) / ns | 0) + b) * 256, 1500 + c);
    }
    const ya = 10 + rndi(s, 30);
    a = rndi(s, 20);
    b = rndi(s, 1000);
    c = rndi(s, 6);
    row(s, -6 * 256, ya * 256, 3400, 70 * 256, (ya + a) * 256, 1500 + b, 8 + c, 150, 2, K_STEADY);
    const yb = 70 + rndi(s, 30);
    a = rndi(s, 20);
    b = rndi(s, 1000);
    c = rndi(s, 6);
    row(s, 70 * 256, yb * 256, 3000, -6 * 256, (yb + a) * 256, 1200 + b, 7 + c, 140, 2, K_STEADY);
  }
  // a fuller street lights each lamp a little less, so every photograph carries about the same light
  let g = isqrt(Math.floor((24 * 65536) / s.n));
  if (g > 420) g = 420;
  for (let i = 0; i < s.n; i++) {
    const v = (s.amp[i] * g) >> 8;
    s.amp[i] = v > 256 ? 256 : v;
  }
  s.slen = 3 + rndi(s, 4);
  s.expN = 0;
}

function startExposure(s) {
  if (s.expN >= s.slen) newScene(s);
  s.expN++;
  s.mode = 0;
  s.tt = 0;
  s.seg = 0;
  s.segT = 0;
  s.segD = 14 + rndi(s, 10);
  s.done = 0;
  s.fadeT = 0;
  // the photographer frames the street a little differently each time
  const b = s.b0;
  b[0] = (rndi(s, 20) - 10) * 256;
  b[1] = (rndi(s, 20) - 10) * 256;
  b[2] = 0;
  b[3] = 0;
  b[4] = 0;
  b[5] = 0;
  s.phi = rnd(s) & 65535;
  s.rsg = pm(s);
  s.zsg = pm(s);
  camAt(s, 0, 0, 1);
  place(s);
  for (let i = 0; i < s.n; i++) {
    s.lx[i] = PX[i];
    s.ly[i] = PY[i];
  }
}

// how far this flick carries each part of the camera's move, from the knobs as they are now
function flickD(s, D) {
  const L = at3(GL, s.gv);
  const Lb = (L * at5(WB, s.fv)) >> 8;
  const dp = (Lb * at5(WP, s.fv)) >> 8;
  const ds = ((Lb * at5(WS, s.fv)) >> 8) * 3;
  const c = cosQ(s.phi), n = sinQ(s.phi);
  D[0] = (dp * c) >> 14;
  D[1] = (dp * n) >> 14;
  D[2] = s.rsg * ((((Lb * at5(WR, s.fv)) >> 8) * 290) >> 8);
  D[3] = s.zsg * ((((Lb * at5(WZ, s.fv)) >> 8) * 114) >> 8);
  D[4] = (ds * c) >> 14;
  D[5] = (ds * n) >> 14;
  // the bow, across the stroke
  D[6] = (((-dp * n) >> 14) * s.bow) >> 8;
  D[7] = (((dp * c) >> 14) * s.bow) >> 8;
  D[8] = (((-ds * n) >> 14) * s.bow) >> 8;
  D[9] = (((ds * c) >> 14) * s.bow) >> 8;
}
const DD = new Int32Array(10);

function newFlick(s) {
  const r = rndi(s, 100);
  if (r < 45) s.phi += 32768 + rndi(s, 12000) - 6000;
  else if (r < 80) {
    const t = pm(s) * 16384;
    s.phi += t + rndi(s, 8000) - 4000;
  } else s.phi += rndi(s, 10000) - 5000;
  s.phi &= 65535;
  s.bow = rndi(s, 231) - 115;
  const b = s.b0;
  // turn back towards the middle when the camera has wandered
  const L = at3(GL, s.gv);
  const lim = (L >> 4) + 96;
  const qx = b[0] >> 4, qy = b[1] >> 4, rx = b[4] >> 4, ry = b[5] >> 4;
  const c = cosQ(s.phi), n = sinQ(s.phi);
  if ((qx * qx + qy * qy > lim * lim && qx * c + qy * n > 0) || (rx * rx + ry * ry > 4 * lim * lim && rx * c + ry * n > 0)) s.phi = (s.phi + 32768) & 65535;
  if ((b[2] > 9000 && s.rsg > 0) || (b[2] < -9000 && s.rsg < 0)) s.rsg = -s.rsg;
  else if (rndi(s, 4) === 0) s.rsg = -s.rsg;
  if ((b[3] > 1800 && s.zsg > 0) || (b[3] < -1400 && s.zsg < 0)) s.zsg = -s.zsg;
  s.seg = 1;
  s.segT = 0;
  const d = at3(GD, s.gv) + rndi(s, 16) - 8;
  s.segD = d < 12 ? 12 : d;
}

// the camera at a moment: q is the time into the segment, Q8 ticks; k and n the substep
function camAt(s, q, k, n) {
  const b = s.b0;
  let px = b[0], py = b[1], ro = b[2], zm = b[3], sx = b[4], sy = b[5];
  if (s.seg === 1) {
    let u = Math.floor((q * 256) / s.segD);
    if (u > 65536) u = 65536;
    const m = prof(MJ, u), w = prof(BW, u);
    px += ((DD[0] * m) >> 14) + ((DD[6] * w) >> 14);
    py += ((DD[1] * m) >> 14) + ((DD[7] * w) >> 14);
    ro += (DD[2] * m) >> 14;
    zm += (DD[3] * m) >> 14;
    sx += ((DD[4] * m) >> 14) + ((DD[8] * w) >> 14);
    sy += ((DD[5] * m) >> 14) + ((DD[9] * w) >> 14);
  }
  const ta = at3(GT, s.gv);
  const a1 = s.t1 + Math.floor((T1 * k) / n), a2 = s.t2 + Math.floor((T2 * k) / n);
  const a3 = s.t3 + Math.floor((T3 * k) / n), a4 = s.t4 + Math.floor((T4 * k) / n);
  px += (ta * (sinQ(a1) + ((sinQ(a2) * 5) >> 3))) >> 14;
  py += (ta * (sinQ(a3) + ((sinQ(a4) * 5) >> 3))) >> 14;
  CAM[0] = px;
  CAM[1] = py;
  CAM[2] = cosQ(ro);
  CAM[3] = sinQ(ro);
  CAM[4] = 4096 + zm;
  CAM[5] = sx;
  CAM[6] = sy;
}
const CAM = new Int32Array(7);
const PX = new Int32Array(NL), PY = new Int32Array(NL);

function place(s) {
  const c = CAM[2], n = CAM[3];
  let z = CAM[4];
  z = z < 1600 ? 1600 : z > 12000 ? 12000 : z; // a zoom ring has its ends
  for (let i = 0; i < s.n; i++) {
    const dx = s.bx[i] - CXQ, dy = s.by[i] - CYQ;
    const rx = (((dx * c - dy * n) >> 14) * z) >> 12;
    const ry = (((dx * n + dy * c) >> 14) * z) >> 12;
    PX[i] = CXQ + rx + CAM[0] + ((CAM[5] * s.iz[i]) >> 12);
    PY[i] = CYQ + ry + CAM[1] + ((CAM[6] * s.iz[i]) >> 12);
  }
}

// how much of [p, p + d) a light is lit for, of a cycle 65536 long lit for its first D
function onTime(p, d, D) {
  const e = p + d;
  let t = 0;
  let a = p > 0 ? p : 0, b = e < D ? e : D;
  if (b > a) t += b - a;
  a = p > 65536 ? p : 65536;
  b = e < 65536 + D ? e : 65536 + D;
  if (b > a) t += b - a;
  return t;
}

function stamp(s, i, x, y, e) {
  if (e <= 0) return;
  const F = s.film, C = COLS[s.col[i]];
  const cr = C[0], cg = C[1], cb = C[2];
  const r = s.coc[i];
  if (r < 16) {
    const ix = x >> 8, iy = y >> 8, fx = ((x >> 4) & 15) * 4, fy = ((y >> 4) & 15) * 4;
    for (let b = 0; b < 4; b++) {
      const yy = iy - 1 + b;
      if (yy < 0 || yy >= H) continue;
      const wy = KX[fy + b];
      for (let a = 0; a < 4; a++) {
        const xx = ix - 1 + a;
        if (xx < 0 || xx >= W) continue;
        const v = (e * KX[fx + a] * wy) >> 12;
        const q = (yy * W + xx) * 3;
        let t = F[q] + ((v * cr) >> 11);
        F[q] = t > 65535 ? 65535 : t;
        t = F[q + 1] + ((v * cg) >> 11);
        F[q + 1] = t > 65535 ? 65535 : t;
        t = F[q + 2] + ((v * cb) >> 11);
        F[q + 2] = t > 65535 ? 65535 : t;
      }
    }
    return;
  }
  let qd = (r - 12) >> 3;
  if (qd >= NQ) qd = NQ - 1;
  const r3 = 8 + 4 * qd, R = (r3 >> 3) + 2, lim = (r3 + 8) * (r3 + 8);
  const cx = x >> 5, cy = y >> 5, ix = x >> 8, iy = y >> 8, base = qd * ND;
  for (let yy = iy - R; yy <= iy + R + 1; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = (yy << 3) - cy, dy2 = dy * dy;
    if (dy2 >= lim) continue;
    for (let xx = ix - R; xx <= ix + R + 1; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = (xx << 3) - cx, d2 = dx * dx + dy2;
      if (d2 >= lim) continue;
      const v = (e * DW[base + SQ[d2]]) >> 12;
      if (v === 0) continue;
      const q = (yy * W + xx) * 3;
      let t = F[q] + ((v * cr) >> 11);
      F[q] = t > 65535 ? 65535 : t;
      t = F[q + 1] + ((v * cg) >> 11);
      F[q + 1] = t > 65535 ? 65535 : t;
      t = F[q + 2] + ((v * cb) >> 11);
      F[q + 2] = t > 65535 ? 65535 : t;
    }
  }
}

// the film read as the panel will show it, with what is left of the last photograph under it
function tone(F, q) {
  const fr = F[q], fg = F[q + 1], fb = F[q + 2];
  let r = TL[fr >> 4], g = TL[fg >> 4], b = TL[fb >> 4];
  const m = fr > fg ? (fr > fb ? fr : fb) : fg > fb ? fg : fb;
  const wv = WL[m >> 4];
  if (wv) {
    r += ((255 - r) * wv) >> 8;
    g += ((255 - g) * wv) >> 8;
    b += ((255 - b) * wv) >> 8;
  }
  TC[0] = r;
  TC[1] = g;
  TC[2] = b;
}
const TC = new Int32Array(3);

function fadeOf(s) {
  if (s.mode === 1) return 256;
  if (s.fadeT >= FADE) return 0;
  const v = Math.floor((s.fadeT * 256) / FADE);
  return 256 - ((v * v * (768 - 2 * v)) >> 16);
}

function closeShutter(s) {
  const F = s.film, P = s.photo, f = fadeOf(s);
  for (let q = 0; q < W * H * 3; q += 3) {
    tone(F, q);
    for (let c = 0; c < 3; c++) {
      const v = TC[c] + ((P[q + c] * f) >> 8);
      P[q + c] = v > 255 ? 255 : v;
    }
  }
  F.fill(0);
  s.mode = 1;
  s.tt = 0;
  // the first photograph holds a little longer, so the panel opens on it
  s.holdD = s.shots === 0 ? 100 : 64 + rndi(s, 36);
  s.shots++;
}

function tick(s) {
  // the lens and the signals
  const fz = at3(FOC, s.cv);
  for (let i = 0; i < s.n; i++) {
    const d = s.iz[i] - fz;
    s.coc[i] = ((d < 0 ? -d : d) * 84) >> 12;
    if (s.kind[i] === K_SIGNAL && --s.stm[i] <= 0) {
      const c = s.col[i];
      s.col[i] = c === 8 ? 10 : c === 10 ? 9 : 8;
      s.stm[i] = c === 10 ? 90 : 300 + rndi(s, 240);
    }
  }
  const target = 1 + s.nk;
  if (s.mode === 1) {
    if (++s.tt >= s.holdD) startExposure(s);
  } else {
    s.tt++;
    if (s.fadeT < FADE) s.fadeT++;
    if (s.seg === 1) flickD(s, DD);
    // as many substeps as keep the fastest sharp light under three quarters of an LED a step
    camAt(s, (s.segT + 1) << 8, 1, 1);
    place(s);
    let md = 0;
    for (let i = 0; i < s.n; i++) {
      if (s.coc[i] >= 32) continue;
      let d = PX[i] - s.lx[i];
      if (d < 0) d = -d;
      if (d > md) md = d;
      d = PY[i] - s.ly[i];
      if (d < 0) d = -d;
      if (d > md) md = d;
    }
    const gl = (at3(GA, s.gv) * SEXP[s.stype]) >> 8;
    let n = Math.floor((md + 191) / 192);
    n = n < 1 ? 1 : n > 20 ? 20 : n;
    for (let i = 0; i < s.n; i++) {
      s.eacc[i] = 0;
      s.cnt[i] = 0;
    }
    for (let k = 1; k <= n; k++) {
      camAt(s, (s.segT << 8) + Math.floor((k * 256) / n), k, n);
      place(s);
      const wk = Math.floor((k * 256) / n) - Math.floor(((k - 1) * 256) / n);
      const ga = s.gc + Math.floor((FM * (k - 1)) / n), gb = s.gc + Math.floor((FM * k) / n);
      const ba = s.bc + Math.floor((FBK * (k - 1)) / n), bb = s.bc + Math.floor((FBK * k) / n);
      for (let i = 0; i < s.n; i++) {
        let fl = 256;
        const kd = s.kind[i];
        if (kd === K_MAINS) fl = MAINS_LO + Math.floor(((256 - MAINS_LO) * onTime((ga + s.ph[i]) & 65535, gb - ga, MAINS_D)) / (gb - ga));
        else if (kd === K_BEACON) fl = Math.floor((256 * onTime((ba + s.ph[i]) & 65535, bb - ba, BEAC_D)) / (bb - ba));
        s.eacc[i] += (((((s.amp[i] * fl) >> 8) * wk) >> 8) * gl) >> 8;
        const m = 1 + (s.coc[i] >> 5);
        if (++s.cnt[i] >= m || k === n) {
          stamp(s, i, PX[i], PY[i], s.eacc[i]);
          s.eacc[i] = 0;
          s.cnt[i] = 0;
        }
      }
    }
    for (let i = 0; i < s.n; i++) {
      s.lx[i] = PX[i];
      s.ly[i] = PY[i];
    }
    // the lights themselves come up as the shutter opens and go as the last rest ends
    let hv = s.tt * 24;
    if (s.seg === 0 && s.done >= target && s.done > 0) {
      const r = 256 - Math.floor((s.segT * 256) / s.segD);
      if (r < hv) hv = r;
    }
    s.hv = hv > 256 ? 256 : hv < 0 ? 0 : hv;
    // the timeline
    if (++s.segT >= s.segD) {
      if (s.seg === 1) {
        const b = s.b0;
        b[0] += DD[0];
        b[1] += DD[1];
        b[2] += DD[2];
        b[3] += DD[3];
        b[4] += DD[4];
        b[5] += DD[5];
        s.done++;
        s.seg = 0;
        s.segT = 0;
        s.segD = s.done >= target ? 14 + rndi(s, 10) : 8 + rndi(s, 18);
      } else if (s.done < target) newFlick(s);
      else closeShutter(s);
    }
  }
  s.gc = (s.gc + FM) & 65535;
  s.bc = (s.bc + FBK) & 65535;
  s.t1 = (s.t1 + T1) & 65535;
  s.t2 = (s.t2 + T2) & 65535;
  s.t3 = (s.t3 + T3) & 65535;
  s.t4 = (s.t4 + T4) & 65535;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.fv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  s.nk = nk > 4 ? 4 : nk;
  s.gv = cl(kv[2], -256, 256);
  s.cv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.t1 = rnd(s) & 65535;
    s.t2 = rnd(s) & 65535;
    s.t3 = rnd(s) & 65535;
    s.t4 = rnd(s) & 65535;
    newScene(s);
    startExposure(s);
    // the first photograph is all but taken when the panel opens: run to halfway through its last flick
    for (let t = 0; t < 2000; t++) {
      if (s.seg === 1 && s.done + 1 >= 1 + s.nk && s.segT * 2 >= s.segD) break;
      tick(s);
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const RB = new Int32Array(W * 3);
const HF = new Int32Array(H), HN = new Int32Array(NL * 4), HXA = new Int32Array(NL * 4), HA = new Int32Array(NL * 4 * 3);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  // the lights where they are now, sorted into the rows they touch
  HF.fill(-1);
  let ne = 0;
  if (s.mode === 0 && s.hv > 0) {
    for (let i = 0; i < s.n; i++) {
      const r = s.coc[i];
      if (r >= 48) continue;
      let hi = (s.amp[i] * s.hv) >> 8;
      if (s.kind[i] === K_BEACON && ((s.bc + s.ph[i]) & 65535) >= BEAC_D) hi = 0;
      if (r > 24) hi = Math.floor((hi * 24) / r);
      if (hi <= 0) continue;
      const C = COLS[s.col[i]];
      const x = s.lx[i], y = s.ly[i], ix = x >> 8, iy = y >> 8, fx = (x >> 4) & 15, fy = (y >> 4) & 15;
      for (let b = 0; b < 2; b++) {
        const yy = iy + b;
        if (yy < 0 || yy >= H) continue;
        for (let a = 0; a < 2; a++) {
          const xx = ix + a;
          if (xx < 0 || xx >= W) continue;
          const w = (a ? fx : 16 - fx) * (b ? fy : 16 - fy);
          const v = (hi * w) >> 8;
          HXA[ne] = xx;
          HA[ne * 3] = (((C[0] + 255) >> 1) * v) >> 8;
          HA[ne * 3 + 1] = (((C[1] + 255) >> 1) * v) >> 8;
          HA[ne * 3 + 2] = (((C[2] + 255) >> 1) * v) >> 8;
          HN[ne] = HF[yy];
          HF[yy] = ne++;
        }
      }
    }
  }
  const F = s.film, P = s.photo, f = fadeOf(s);
  for (let y = 0; y < H; y++) {
    let e = HF[y];
    const heads = e >= 0;
    if (heads) {
      RB.fill(0);
      while (e >= 0) {
        const o = HXA[e] * 3;
        RB[o] += HA[e * 3];
        RB[o + 1] += HA[e * 3 + 1];
        RB[o + 2] += HA[e * 3 + 2];
        e = HN[e];
      }
    }
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      tone(F, q);
      let r = TC[0], g = TC[1], b = TC[2];
      if (f) {
        r += (P[q] * f) >> 8;
        g += (P[q + 1] * f) >> 8;
        b += (P[q + 2] * f) >> 8;
      }
      if (heads) {
        r += RB[x * 3];
        g += RB[x * 3 + 1];
        b += RB[x * 3 + 2];
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
