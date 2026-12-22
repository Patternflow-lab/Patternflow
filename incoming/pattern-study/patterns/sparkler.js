// ===== Patternflow pattern =====
// Title:   Sparkler
// Family:  sparkler
// Idea:    A hand-held sparkler burns in the dark and its tip, swung slowly about the panel on a sum of unrelated hand motions, throws iron sparks in every direction that slow in the air, bend down under gravity and split at random into shorter side sparks that split again, each cooling from white through yellow and orange to a red ember as it goes.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 346; the iron-filing sparkler and the way its sparks burst into branches, from memory
// Round:   346
// ===============================
// @matrix 64x128
// @knobs Forks=1..4, Fling=0.5..4, Wave=0..1, Fuel=-1..1
//
// Knob 1: Forks. How far a spark branches, 1 where it opens to 4. At 1, 59 sparks in a hundred split once into two or three branches and the branches never split, so the panel is spears with a fork in some of them; at 2 the branches split too (68 in a hundred for a spark, 39 for its branches), and at 4 it is 86, 50, 37 and 30 in a hundred down four generations of branches, five generations deep, so the spears turn to feathers. A branch leaves 18 to 49 degrees to either side of the spark's heading, lives 43 to 68 per cent as long as its parent, is thrown on at 0.59 to 1.09 of the parent's speed plus a kick of its own, and it and its parent flash white for about a tenth of a second. The tip sends fewer sparks as Forks goes up (52 a second at 1, 26 at 4 with Fuel where it opens), so about 100 stay alive at every setting.
// Knob 2: Fling. How hard the tip throws against gravity, 0.5 to 4, opening at 2. A spark leaves at 0.35 to 1.35 of the launch speed, 28 LED a second at 0.5, 66 at 2 and 116 at 4. Drag takes 3.4 per cent of a spark's speed every sixtieth of a second, halving it in a third of a second, and gravity adds 56 LED a second each second, so no spark falls faster than 27 LED a second: a middling spark runs 12 LED before drag holds it at 0.5 and drops as a glitter rain, 27 LED at 2, 48 LED at 4 in a long radial spear.
// Knob 3: Wave. How wide the hand swings, 0 to 1, opening at 0. At 0 the hand only wanders, the tip keeping inside a box 12 LED across and 16 down while the sparks fall in a fountain; at 1 it sweeps 51 LED across and 70 down at 36 LED a second on average and 85 at the fastest. A spark leaves with the hand's own velocity added to its throw, so a swing drags the sparks out into a curved band.
// Knob 4: Fuel. How much the tip burns, -1 to 1, opening at 0.06. Sparks leave at 9 a second at -1, 52 at the opening and 96 at 1 (Forks at 1), about 18, 104 and 191 alive at once, and the white core of the tip grows from 2.4 LED across to 3.1 and 3.7. At -1 it is a few embers; at 1 a dense fall.
//
// The hand. The tip's x runs on two clocks of 3.85 and 2.44 s and its y on two of 3.33 and 2.00 s, no one a multiple of another, on top of a slow wander of 21.8 s in x and 16.3 s in y that Wave leaves alone, so the tip does not retrace its path.
//
// The sparks. A spark is a position and a velocity in Q8 LED, the tick 1/60 s. It is born at the tip with the tip's velocity added to a throw in a random direction (the directions thin and thicken round the tip on a clock of 12 s), and it has a life of 0.57 to 1.6 s, the phase through it read off a table that cools it from white-hot through yellow and orange to a red ember at 10 of 255, which is 70 red, so it never fades through brown. A spark decides when it is born whether it will split and when, somewhere from 18 to 70 per cent of the way through its life. A spark is drawn as a streak, a tail 12 ticks of travel long with a floor of 1.5 LED, laid down as soft dabs 1.75 LED across at the half level, so a line is about 2 LED thick, no more than 1.5 LED apart, dimming and cooling toward the tail. The tip is a white core with an orange halo that flickers on two clocks of 7.3 and 11.9 Hz. No number is drawn. At most 256 sparks are alive: a new one takes a free slot, and with none free it takes the slot after the last one used, which holds the oldest, but the tip stops sending at 232, so only branches fill the last of it and only at the heaviest settings.
//
// The device twin, sparkler.h, draws the same frames: the state is integers and the tables are built at load, and every random number is one 32-bit draw in the same order, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The first three updates run the tip 2.5 s ahead, 50 ticks at a time and with nothing drawn, so the panel opens with sparks in the air.

const W = 64;
const H = 128;
const NP = 256; // the pool: the most sparks alive at once
const TICK_US = 16666; // 60 ticks a second
const PRE_TICKS = 150;
const PRE_CHUNK = 50;
const DRAG = 2230; // of the speed a tick, Q16
const GRAV = 4; // Q8 LED a tick squared
const TLK = 12; // a tail is this many ticks of travel long
const VMIN = 90; // slowest a new branch is thrown, Q8 LED a tick
const SOFT = 232; // no new spark leaves the tip while this many are alive
const XMIN = -40 * 256, XMAX = (W + 40) * 256, YMIN = -80 * 256, YMAX = (H + 12) * 256;
const NG = 704;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (n) => {
  let v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
};

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// piecewise-linear colour ramps: {position, r, g, b}
function ramp(out, stops) {
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
    const a = stops[s], b = stops[s + 1];
    const span = b[0] - a[0];
    const d = clampi(i - a[0], 0, span);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = a[c + 1] + ((((b[c + 1] - a[c + 1]) * d) / span) | 0);
  }
}
// a spark's colour by its temperature, 255 white-hot down to a red ember
const TC = new Uint8Array(256 * 3);
ramp(TC, [[0, 0, 0, 0], [10, 70, 6, 0], [40, 190, 30, 2], [90, 255, 84, 6], [140, 255, 138, 22], [190, 255, 196, 70], [230, 255, 236, 160], [255, 255, 252, 236]]);
// temperature over a life, 256 steps: fast out of white, a long orange, a short red
const TCURVE = new Uint8Array(256);
for (let p = 0; p < 256; p++) {
  const q = 255 - p;
  TCURVE[p] = 10 + (((245 * (((q * 2 + isqrt(q * 255)) / 3) | 0)) / 255) | 0);
}
// one soft dab of a line, 1.75 LED across at the half level: weight by the distance from the LED's centre, Q8
const KT = new Uint16Array(448);
for (let d = 0; d < 448; d++) {
  const t = (((448 - d) * 256) / 448) | 0;
  KT[d] = (t * t * (768 - 2 * t)) >> 16;
}
// the glow round the burning tip by squared distance in eighths of a LED squared: a white core and an orange halo
const GL = new Uint8Array(NG);
for (let i = 0; i < NG; i++) {
  const rq = isqrt(i * 32); // 16 times the distance in LED
  const c = clampi((((51 - rq) * 256) / 30) | 0, 0, 256);
  const core = (((c * c * (768 - 2 * c)) >> 16) * 255) >> 8;
  const u = ((2304 * 256) / (2304 + rq * rq)) | 0;
  const halo = (((u * u) >> 8) * 150) >> 8;
  GL[i] = Math.min(255, core + halo);
}
const GLC = new Uint8Array(256 * 3);
ramp(GLC, [[0, 0, 0, 0], [18, 120, 24, 2], [40, 190, 50, 6], [90, 240, 100, 16], [150, 255, 160, 50], [210, 255, 225, 150], [255, 255, 252, 232]]);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, pre: 0, acc: 0,
    px: new Int32Array(NP), py: new Int32Array(NP), vx: new Int32Array(NP), vy: new Int32Array(NP),
    ph: new Int32Array(NP), stp: new Int32Array(NP), fk: new Int32Array(NP),
    fl: new Uint8Array(NP), gn: new Uint8Array(NP), lf: new Uint8Array(NP), av: new Uint8Array(NP),
    head: 0, live: 0, eacc: 0,
    // forks waiting in a tick: where, how fast, which generation and how long the parent lives
    qx: new Int32Array(NP), qy: new Int32Array(NP), qvx: new Int32Array(NP), qvy: new Int32Array(NP), qg: new Uint8Array(NP), ql: new Uint8Array(NP),
    // 32-bit clocks
    cx1: 0x2545f491, cx2: 0x4f1bbcdc, cy1: 0x1b873593, cy2: 0x6a09e667, cwx: 0x3c6ef372, cwy: 0x510e527f, clob: 0x1f83d9ab, cf1: 0x9b05688c, cf2: 0x5be0cd19,
    ax: 0, ay: 0, axT: 0, ayT: 0, tx: 0, ty: 0, nx: 0, ny: 0, hvx: 0, hvy: 0,
    pf: new Int32Array(5), v0: 245, em: 400, rs2: 300,
    fb: new Uint8Array(W * H * 3),
  };
}

// where the tip is: a slow wander of the hand, and the swing Wave asks for on two pairs of clocks
function handPos(st) {
  const sx = (SIN[st.cx1 >>> 22] * 10 + SIN[st.cx2 >>> 22] * 6) >> 4;
  const sy = (SIN[st.cy1 >>> 22] * 10 + SIN[st.cy2 >>> 22] * 6) >> 4;
  st.nx = 8192 + ((sx * st.ax) >> 14) + ((SIN[st.cwx >>> 22] * 1280) >> 14);
  st.ny = 13800 + ((sy * st.ay) >> 14) + ((SIN[st.cwy >>> 22] * 1792) >> 14);
}

// a spark into the next free slot after the last one used; with none free it takes the slot the walk began at, which holds
// the oldest spark still alive
function spawn(st, x, y, vx, vy, life, g, r2) {
  let s = st.head, n = 0;
  while (st.av[s] && n < NP) {
    s = (s + 1) & (NP - 1);
    n++;
  }
  if (n === NP) {
    s = st.head;
    st.live--;
  }
  st.head = (s + 1) & (NP - 1);
  st.av[s] = 1;
  st.live++;
  st.px[s] = x;
  st.py[s] = y;
  st.vx[s] = vx;
  st.vy[s] = vy;
  st.ph[s] = 0;
  st.stp[s] = (65536 / life) | 0;
  st.fl[s] = g ? 255 : 0;
  st.gn[s] = g;
  st.lf[s] = life;
  // whether it will split, and how far through its life
  st.fk[s] = (r2 & 255) < st.pf[g] ? 11800 + ((r2 >>> 8) & 255) * 134 : 0;
}

function emit(st) {
  const r1 = rnd32(), r2 = rnd32();
  const ang = r1 & 1023;
  const a = (ang + ((SIN[((ang << 1) + (st.clob >>> 22)) & 1023] * 90) >> 14)) & 1023;
  const spd = (st.v0 * (90 + ((r1 >>> 10) & 255))) >> 8;
  const vx = ((SIN[(a + 256) & 1023] * spd) >> 14) + st.hvx;
  const vy = ((SIN[a] * spd) >> 14) + st.hvy;
  const life = 34 + ((r1 >>> 18) & 63);
  const x = st.tx + (((r1 >>> 24) & 15) - 7) * 24;
  const y = st.ty + (((r1 >>> 28) & 15) - 7) * 24;
  spawn(st, x, y, vx, vy, life, 0, r2);
}

function burst(st, q) {
  const g = st.qg[q], vx = st.qvx[q], vy = st.qvy[q], x = st.qx[q], y = st.qy[q];
  const n = 2 + (rnd32() >>> 31);
  for (let c = 0; c < n; c++) {
    const r1 = rnd32(), r2 = rnd32();
    const sgn = c === 0 ? 1 : c === 1 ? -1 : (r1 & 1 ? 1 : -1);
    const a = (sgn * (50 + ((r1 >>> 1) % 90))) & 1023;
    const cs = SIN[(a + 256) & 1023], sn = SIN[a];
    let cvx = (vx * cs - vy * sn) >> 14;
    let cvy = (vx * sn + vy * cs) >> 14;
    const ax = cvx < 0 ? -cvx : cvx, ay = cvy < 0 ? -cvy : cvy;
    const mag = ax > ay ? ax + ((ay * 3) >> 3) : ay + ((ax * 3) >> 3);
    // thrown on from the parent's speed, with a kick of its own
    const want = ((mag * (150 + ((r1 >>> 8) & 127))) >> 8) + ((st.v0 * (120 + ((r1 >>> 22) & 63))) >> 8);
    if (mag < 16) {
      cvx = 0;
      cvy = want;
    } else {
      cvx = (cvx * want / mag) | 0;
      cvy = (cvy * want / mag) | 0;
    }
    const life = clampi((st.ql[q] * (110 + ((r1 >>> 15) & 63))) >> 8, 14, 90);
    spawn(st, x, y, cvx, cvy, life, g + 1, r2);
  }
}

function tick(st) {
  st.cx1 = (st.cx1 + Math.imul(TICK_US, 1117)) >>> 0;
  st.cx2 = (st.cx2 + Math.imul(TICK_US, 1759)) >>> 0;
  st.cy1 = (st.cy1 + Math.imul(TICK_US, 1291)) >>> 0;
  st.cy2 = (st.cy2 + Math.imul(TICK_US, 2143)) >>> 0;
  st.cwx = (st.cwx + Math.imul(TICK_US, 197)) >>> 0;
  st.cwy = (st.cwy + Math.imul(TICK_US, 263)) >>> 0;
  st.clob = (st.clob + Math.imul(TICK_US, 359)) >>> 0;
  st.cf1 = (st.cf1 + Math.imul(TICK_US, 31357)) >>> 0;
  st.cf2 = (st.cf2 + Math.imul(TICK_US, 51107)) >>> 0;
  st.ax += (st.axT - st.ax) >> 4;
  st.ay += (st.ayT - st.ay) >> 4;
  handPos(st);
  st.hvx = clampi(st.nx - st.tx, -768, 768);
  st.hvy = clampi(st.ny - st.ty, -768, 768);
  st.tx = st.nx;
  st.ty = st.ny;

  let nf = 0;
  for (let i = 0; i < NP; i++) {
    if (!st.av[i]) continue;
    let vx = st.vx[i], vy = st.vy[i];
    vx -= (vx * DRAG / 65536) | 0;
    vy += GRAV - ((vy * DRAG / 65536) | 0);
    const x = st.px[i] + vx, y = st.py[i] + vy;
    const p = st.ph[i] + st.stp[i];
    if (p >= 65536 || y > YMAX || y < YMIN || x < XMIN || x > XMAX) {
      st.av[i] = 0;
      st.live--;
      continue;
    }
    st.vx[i] = vx;
    st.vy[i] = vy;
    st.px[i] = x;
    st.py[i] = y;
    st.ph[i] = p;
    if (st.fl[i]) st.fl[i] = (st.fl[i] * 176) >> 8;
    if (st.fk[i] && p >= st.fk[i]) {
      st.fk[i] = 0;
      st.fl[i] = 255;
      st.qx[nf] = x; st.qy[nf] = y; st.qvx[nf] = vx; st.qvy[nf] = vy; st.qg[nf] = st.gn[i]; st.ql[nf] = st.lf[i];
      nf++;
    }
  }
  for (let q = 0; q < nf; q++) burst(st, q);

  st.eacc += st.em;
  while (st.eacc >= 256) {
    st.eacc -= 256;
    if (st.live < SOFT) emit(st);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [1, 2, 0, 0.06];
  const fq = clampi(Math.floor(kv[0] * 256 + 0.5), 256, 1024);
  const flq = clampi(Math.floor(kv[1] * 256 + 0.5), 128, 1024);
  const wq = clampi(Math.floor(kv[2] * 256 + 0.5), 0, 256);
  const uq = clampi(Math.floor((kv[3] + 1) * 128 + 0.5), 0, 256);
  const base = 150 + ((((fq - 256) * 70) / 768) | 0);
  const DEC = [256, 150, 110, 90];
  // sparks a spark of each generation is expected to leave behind, counted in spark lifetimes, so the tip can send fewer
  // when each spark brings a tree
  let mass = 256, cum = 256;
  for (let g = 0; g < 4; g++) {
    st.pf[g] = (((clampi(fq - g * 256, 0, 256) * base) >> 8) * DEC[g]) >> 8;
    cum = (((cum * ((st.pf[g] * 640) >> 8)) >> 8) * 141) >> 8;
    mass += cum;
  }
  st.pf[4] = 0;
  st.v0 = 120 + (((flq - 128) * 107) >> 8);
  st.em = ((70 + ((uq * 566) >> 8) + ((uq * uq * 104) >> 16)) * 256 / mass) | 0;
  const rs = 230 + ((uq * 130) >> 8);
  st.rs2 = (rs * rs) >> 8;
  st.axT = 150 + 20 * wq;
  st.ayT = 200 + 28 * wq;

  if (!st.ready) {
    if (st.pre === 0) {
      st.ax = st.axT;
      st.ay = st.ayT;
      handPos(st);
      st.tx = st.nx;
      st.ty = st.ny;
    }
    for (let n = 0; n < PRE_CHUNK && st.pre < PRE_TICKS; n++, st.pre++) tick(st);
    if (st.pre >= PRE_TICKS) st.ready = true;
    return;
  }
  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < 8) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// screen one colour over three bytes of the frame
function put(fb, p, r, g, b) {
  const dr = fb[p], dg = fb[p + 1], db = fb[p + 2];
  fb[p] = dr + r - ((dr * r + 255) >> 8);
  fb[p + 1] = dg + g - ((dg * g + 255) >> 8);
  fb[p + 2] = db + b - ((db * b + 255) >> 8);
}

// one soft dab at (X, Y), Q8 LED: the four by four LEDs it can reach, weighted by the distance from their centres
function stamp(fb, X, Y, r, g, b) {
  const ix = X >> 8, iy = Y >> 8, fx = X & 255, fy = Y & 255;
  let d0 = 128 - fx, d1 = d0 - 256;
  const wx0 = KT[d1 < 0 ? -d1 : d1], wx1 = KT[d0 < 0 ? -d0 : d0], wx2 = KT[d0 + 256], wx3 = d0 + 512 < 448 ? KT[d0 + 512] : 0;
  const e0 = 128 - fy, e1 = e0 - 256;
  const wy = [KT[e1 < 0 ? -e1 : e1], KT[e0 < 0 ? -e0 : e0], KT[e0 + 256], e0 + 512 < 448 ? KT[e0 + 512] : 0];
  for (let j = 0; j < 4; j++) {
    const y = iy - 1 + j;
    if (y < 0 || y >= H || wy[j] === 0) continue;
    const w = wy[j];
    let p = (y * W + ix - 1) * 3;
    for (let k = 0; k < 4; k++, p += 3) {
      const x = ix - 1 + k;
      if (x < 0 || x >= W) continue;
      const ww = ((k === 0 ? wx0 : k === 1 ? wx1 : k === 2 ? wx2 : wx3) * w) >> 8;
      if (ww === 0) continue;
      put(fb, p, (r * ww) >> 8, (g * ww) >> 8, (b * ww) >> 8);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  if (!st.ready) return;
  const fb = st.fb;
  fb.fill(0);

  for (let i = 0; i < NP; i++) {
    if (!st.av[i]) continue;
    const X = st.px[i], Y = st.py[i];
    if (X < -512 || X > (W + 2) * 256 || Y < -512 || Y > (H + 2) * 256) continue;
    let T = TCURVE[st.ph[i] >> 8];
    const f = st.fl[i];
    if (f) T += ((255 - T) * f) >> 8;
    let tx = -st.vx[i] * TLK, ty = -st.vy[i] * TLK;
    let mj = Math.max(tx < 0 ? -tx : tx, ty < 0 ? -ty : ty);
    if (mj < 384) {
      // a slow spark still leaves a short streak, up the way it is falling
      if (mj < 8) { tx = 0; ty = -384; } else { tx = (tx * 384 / mj) | 0; ty = (ty * 384 / mj) | 0; }
      mj = 384;
    }
    let ns = ((mj / 384) | 0) + 1;
    if (ns > 16) ns = 16;
    for (let s = 0; s < ns; s++) {
      const tap = (((ns - s) * 256) / ns) | 0;
      const wg = (((tap + ((tap * tap) >> 8)) >> 1) * 220) >> 8;
      // the streak is cooler toward its tail
      const Ts = (T * (256 - (((s * 120) / ns) | 0))) >> 8;
      stamp(fb, X + ((tx * s / ns) | 0), Y + ((ty * s / ns) | 0), (TC[Ts * 3] * wg) >> 8, (TC[Ts * 3 + 1] * wg) >> 8, (TC[Ts * 3 + 2] * wg) >> 8);
    }
  }

  // the burning tip
  const flick = 216 + ((SIN[st.cf1 >>> 22] * 24 + SIN[st.cf2 >>> 22] * 16) >> 14);
  const tx = st.tx, ty = st.ty, cxp = tx >> 8, cyp = ty >> 8;
  for (let j = -10; j <= 10; j++) {
    const y = cyp + j;
    if (y < 0 || y >= H) continue;
    const dy = (y << 8) + 128 - ty, dy2 = dy * dy;
    for (let k = -10; k <= 10; k++) {
      const x = cxp + k;
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - tx;
      const idx = ((((dx * dx + dy2) >> 8) * 8) / st.rs2) | 0;
      if (idx >= NG) continue;
      const I = (GL[idx] * flick) >> 8;
      if (I < 2) continue;
      put(fb, (y * W + x) * 3, GLC[I * 3], GLC[I * 3 + 1], GLC[I * 3 + 2]);
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
