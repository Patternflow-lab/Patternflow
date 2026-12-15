// ===== Patternflow pattern =====
// Title:   Sprung
// Family:  chainreaction
// Idea:    A floor of set mousetraps, each holding ping-pong balls, waits under a slowly swinging lamp: a ball dropped onto one snaps it, its balls fly off and snap the traps they land on, and whether the reaction fizzles after a few traps or sweeps the whole floor depends on how many traps have been set again since the last one, so long quiet spells of resetting end in reactions of every size.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the mousetrap chain reaction, the demonstration of a fission chain with mousetraps and ping-pong balls; original, pattern round 511; each snapped trap throws its balls on ballistic arcs that bounce with a restitution, a ball that lands hard enough on a set trap snaps it, and snapped traps are set again one by one, so the floor is a branching process held near its critical point by the resetting
// Round:   511
// ===============================
// @matrix 64x128
// @knobs Throw=-1..1, Balls=0..4, Rearm=-1..1, Bounce=-1..1
//
// Knob 1: Throw. How hard a snapping trap throws its balls. At -1 they hop low to the next trap or the one after, so a reaction creeps across the floor as one ragged front; at the opening they fly about two traps and the front breaks into tongues; at 1 they are flung high and far, loom large as they climb towards the lamp, and set off new reactions anywhere on the floor while the first is still burning.
// Knob 2: Balls. How many balls sit on each trap: one at 0, so a snap can only pass the reaction on and it soon dies; three at the opening; five at 4, so every snap throws a burst and almost any reaction takes the floor.
// Knob 3: Rearm. How fast snapped traps are set again. At -1 a trap stays snapped for close to a minute, so after a big reaction the floor lies spent and only small reactions run in the few set patches; at the opening about fourteen seconds; at 1 four seconds, so the floor is set again almost behind the reaction and small reactions crackle all the time.
// Knob 4: Bounce. How lively the balls are. At -1 they land dead, so a ball has one chance to snap a trap; at the opening they bounce twice or three times; at 1 they keep bouncing and rolling, each landing hard enough to snap another trap, and the floor rattles long after the reaction has passed.

const W = 64;
const H = 128;
const Q = 65536; // positions in 1/65536 LED
const NCX = 7; // traps in an even row; odd rows hold one fewer, set half a step over
const NCY = 14;
const NT = (NCY >> 1) * (2 * NCX - 1); // 91: seven rows of 7 and seven of 6
const NB = 256; // loose balls at most
const BMAX = 5;
const G = 5; // gravity, Q per ms per ms (about 76 LEDs a second squared)
const HC = 96; // the camera's height over the floor, LEDs
const HL = 104; // the lamp's height, LEDs
const R0 = 72; // a ball's radius on the floor, 1/64 LED (1.13 LEDs)
const VTRIG = 300; // the least landing speed that snaps a trap, Q per ms
const VREST = 260; // slower than this a landing ball stops bouncing and rolls
const ZSEAT = 40000; // a ball sitting on a trap is this high, Q
// where the balls sit on a set trap, 1/16 LED from its middle, for one to five balls
const SEAT = [
  [0, 0],
  [-23, 0, 23, 0],
  [-23, 11, 23, 11, 0, -14],
  [-23, -13, 23, -13, -23, 13, 23, 13],
  [-28, -15, 28, -15, -28, 15, 28, 15, 0, 0],
];
// how long a snapped trap waits, ms, at Rearm -1, -0.75 ... 1
const REARM = [52000, 39000, 29000, 20500, 14000, 10200, 7400, 5400, 4000];
// a set trap, 6 x 4 LEDs, top row first: 0 floor, 1 wood, 2 dark wood, 3 steel, 4 spring, 5 brass
const TRAP_SET = [3, 3, 3, 3, 3, 3, 1, 4, 1, 1, 4, 1, 1, 1, 5, 5, 1, 1, 2, 1, 1, 1, 1, 2];
const TRAP_SPRUNG = [2, 1, 1, 1, 1, 2, 1, 4, 1, 1, 4, 1, 1, 1, 5, 5, 1, 1, 3, 3, 3, 3, 3, 3];
// and a snapped trap in the same materials, darker: the spent floor recedes
const MAT = [
  0, 0, 0, 150, 116, 74, 104, 76, 46, 168, 170, 178, 96, 96, 104, 186, 146, 64,
  0, 0, 0, 84, 64, 42, 58, 42, 28, 110, 112, 120, 56, 56, 62, 112, 88, 40,
];
const BALL = [
  [236, 233, 222],
  [250, 128, 34],
];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the floor: dark slate with a faint mottle, built once
const FLOOR = new Uint8Array(W * H * 3);
// light on the floor by squared distance to the point under the lamp, 1/32 LED^2 a step, Q8
const NLUT = 1200;
const LUT = new Int32Array(NLUT);
for (let i = 0; i < NLUT; i++) {
  const d2 = i * 32;
  LUT[i] = 80 + Math.floor((240 * 1600) / (1600 + d2));
}
// 1/(HC - z) and 1/(HL - z) for z in LEDs, Q16
const PER = new Int32Array(80);
const SHD = new Int32Array(80);
for (let z = 0; z < 80; z++) {
  PER[z] = Math.floor((HC * 65536) / (HC - z));
  SHD[z] = Math.floor((z * 65536) / (HL - z));
}
// a ball's shading by d^2/r^2 in 1/256: the rim darkens, Q8
const NZ = new Int32Array(257);
for (let i = 0; i <= 256; i++) NZ[i] = 150 + Math.floor((106 * isqrt((256 - i) * 256)) / 256);

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    seed: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    nb: 3,
    hx: new Int32Array(NT),
    hy: new Int32Array(NT),
    tx: new Int32Array(NT),
    ty: new Int32Array(NT),
    ts: new Uint8Array(NT), // 0 set, 1 snapped
    tc: new Uint8Array(NT), // colour of its balls
    tf: new Int32Array(NT), // ms left of the snap's glint
    ta: new Int32Array(NT), // ms since it was set, for the balls to settle in
    tp: new Int32Array(NT), // progress towards being set again, Q16
    tq: new Int32Array(NT), // where progress sets it, Q16
    bs: new Uint8Array(NB), // 0 free, 1 flying, 2 rolling or at rest
    bc: new Uint8Array(NB),
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    bz: new Int32Array(NB),
    bvx: new Int16Array(NB),
    bvy: new Int16Array(NB),
    bvz: new Int16Array(NB),
    bl: new Int16Array(NB), // ms of rest left
    cur: 0,
    drop: 4000,
    lp1: 0,
    lp2: 0,
    lx: 32 * Q,
    ly: 64 * Q,
    A: new Uint8Array(W * H * 3),
    E: new Uint8Array(W * H),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  const s = st.seed;
  for (let j = 0; j < NCY; j++) {
    const odd = j & 1;
    for (let i = 0; i < NCX - odd; i++) {
      const t = rowStart(j) + i;
      const jx = (hash(i, j, s) % 157) - 78; // up to 1.2 LEDs off the grid, Q/1024
      const jy = (hash(i, j + 50, s) % 105) - 52;
      st.hx[t] = Math.floor(((2 * i + 1 + odd) * W * Q) / (2 * NCX)) + jx * 1024;
      st.hy[t] = Math.floor(((2 * j + 1) * H * Q) / (2 * NCY)) + jy * 1024;
      st.tx[t] = st.hx[t];
      st.ty[t] = st.hy[t];
      st.tc[t] = hash(i, j + 100, s) % 4 === 0 ? 1 : 0;
      st.ta[t] = 100000;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const m = (hash(x >> 2, y >> 2, s + 7) & 15) + (hash(x >> 3, y >> 3, s + 9) & 15) + (hash(x, y, s + 11) & 7);
      const p = (y * W + x) * 3;
      FLOOR[p] = 20 + (m >> 2);
      FLOOR[p + 1] = 23 + (m >> 2);
      FLOOR[p + 2] = 32 + (m >> 2);
    }
  }
  st.lp1 = hash(1, 1, s);
  st.lp2 = hash(2, 1, s);
  st.built = true;
}

const rowStart = (j) => (j >> 1) * (2 * NCX - 1) + (j & 1 ? NCX : 0);

function newBall(st) {
  for (let k = 0; k < NB; k++) {
    const i = (st.cur + k) % NB;
    if (st.bs[i] === 0) {
      st.cur = (i + 1) % NB;
      return i;
    }
  }
  // all in use: the loose ball nearest the end of its rest
  let best = -1;
  let bl = 1 << 30;
  for (let i = 0; i < NB; i++) {
    if (st.bs[i] === 2 && st.bl[i] < bl) {
      bl = st.bl[i];
      best = i;
    }
  }
  return best;
}

function rearmBase(k3) {
  const u = (k3 + 4096) * 8; // 0 .. 65536, 8 segments
  let seg = u >> 13;
  if (seg > 7) seg = 7;
  const f = u - (seg << 13);
  return REARM[seg] + (((REARM[seg + 1] - REARM[seg]) * f) >> 13);
}

function snap(st, t) {
  st.ts[t] = 1;
  st.tf[t] = 200;
  st.tp[t] = 0;
  st.tq[t] = 32768 + (rnd() % 65537); // set again after half to one and a half of the base
  const k1 = st.k1s;
  // throw speeds, Q per ms
  const vh = k1 < 0 ? 1180 + ((k1 * 260) >> 12) : 1180 + ((k1 * 1000) >> 12);
  const vz = k1 < 0 ? 2490 + ((k1 * 990) >> 12) : 2490 + ((k1 * 1250) >> 12);
  const n = st.nb;
  const seat = SEAT[n - 1];
  for (let b = 0; b < n; b++) {
    const i = newBall(st);
    if (i < 0) break;
    st.bs[i] = 1;
    st.bc[i] = st.tc[t];
    st.bx[i] = st.tx[t] + seat[2 * b] * 4096;
    st.by[i] = st.ty[t] + seat[2 * b + 1] * 4096;
    st.bz[i] = ZSEAT;
    const a = rnd() & 1023;
    const f = 128 + (rnd() % 208); // 0.5 to 1.3
    const fz = 192 + (rnd() % 116); // 0.75 to 1.2
    const v = (vh * f) >> 8;
    st.bvx[i] = (v * SIN[(a + 256) & 1023]) >> 14;
    st.bvy[i] = (v * SIN[a]) >> 14;
    st.bvz[i] = (vz * fz) >> 8;
    st.bl[i] = 0;
  }
  // the trap jumps as it snaps and comes down a little way off
  let dx = st.tx[t] + ((rnd() % 196609) - 98304);
  let dy = st.ty[t] + ((rnd() % 131073) - 65536);
  if (dx < st.hx[t] - 163840) dx = st.hx[t] - 163840;
  if (dx > st.hx[t] + 163840) dx = st.hx[t] + 163840;
  if (dy < st.hy[t] - 98304) dy = st.hy[t] - 98304;
  if (dy > st.hy[t] + 98304) dy = st.hy[t] + 98304;
  st.tx[t] = dx;
  st.ty[t] = dy;
}

// the trap a ball landed on, if it landed on one
function trapAt(st, x, y) {
  let j = Math.floor((y * NCY) / (H * Q));
  if (j < 0) j = 0;
  if (j >= NCY) j = NCY - 1;
  const odd = j & 1;
  let i = Math.floor(((x * 2 - odd * 599186) * NCX) / (2 * W * Q)); // 599186 is W * Q / NCX
  if (i < 0) i = 0;
  if (i >= NCX - odd) i = NCX - odd - 1;
  const t = rowStart(j) + i;
  const dx = x - st.tx[t];
  const dy = y - st.ty[t];
  if (dx > -262144 && dx < 262144 && dy > -196608 && dy < 196608) return t; // 4 by 3 LEDs
  return -1;
}

function dropBall(st, x, y, z) {
  const i = newBall(st);
  if (i < 0) return;
  st.bs[i] = 1;
  st.bc[i] = rnd() & 3 ? 0 : 1;
  st.bx[i] = x;
  st.by[i] = y;
  st.bz[i] = z;
  st.bvx[i] = (rnd() % 161) - 80;
  st.bvy[i] = (rnd() % 161) - 80;
  st.bvz[i] = 0;
  st.bl[i] = 0;
}

function step(st, ms, drops) {
  const e = 108 + ((st.k4s * 76) >> 12); // restitution, Q8
  const base = rearmBase(st.k3s);
  const inc = Math.floor(67108864 / base); // progress a ms, Q16 << 10
  // the lamp swings slowly on two incommensurate periods
  st.lp1 = (st.lp1 + Math.imul(ms, 81037)) >>> 0;
  st.lp2 = (st.lp2 + Math.imul(ms, 51733)) >>> 0;
  st.lx = 32 * Q + SIN[st.lp1 >>> 22] * 80;
  st.ly = 64 * Q + SIN[st.lp2 >>> 22] * 176;
  for (let t = 0; t < NT; t++) {
    if (st.tf[t] > 0) st.tf[t] -= ms;
    if (st.ta[t] < 100000) st.ta[t] += ms;
    if (st.ts[t] === 1) {
      st.tp[t] += (ms * inc) >> 10;
      if (st.tp[t] >= st.tq[t]) {
        // set again with whatever balls come to hand: one in four orange
        st.ts[t] = 0;
        st.ta[t] = 0;
        st.tc[t] = (rnd() & 3) === 0 ? 1 : 0;
      }
    }
  }
  if (drops) {
    st.drop -= ms;
    if (st.drop <= 0) {
      st.drop = 3000 + (rnd() % 7000);
      const x = (6 + (rnd() % 52)) * Q + (rnd() & 0xffff);
      const y = (6 + (rnd() % 116)) * Q + (rnd() & 0xffff);
      dropBall(st, x, y, 34 * Q);
    }
  }
  let left = ms;
  while (left > 0) {
    const h = left > 8 ? 8 : left;
    left -= h;
    for (let i = 0; i < NB; i++) {
      const s = st.bs[i];
      if (s === 0) continue;
      if (s === 2) {
        st.bl[i] -= h;
        if (st.bl[i] <= 0) {
          st.bs[i] = 0;
          continue;
        }
        let vx = st.bvx[i];
        let vy = st.bvy[i];
        if (vx === 0 && vy === 0) continue;
        st.bx[i] += vx * h;
        st.by[i] += vy * h;
        vx -= (vx * h) >> 8;
        vy -= (vy * h) >> 8;
        if (vx > -6 && vx < 6 && vy > -6 && vy < 6) {
          vx = 0;
          vy = 0;
        }
        st.bvx[i] = vx;
        st.bvy[i] = vy;
      } else {
        st.bvz[i] -= G * h;
        st.bx[i] += st.bvx[i] * h;
        st.by[i] += st.bvy[i] * h;
        st.bz[i] += st.bvz[i] * h;
        if (st.bz[i] <= 0) {
          const hit = -st.bvz[i];
          if (hit > VTRIG) {
            const t = trapAt(st, st.bx[i], st.by[i]);
            if (t >= 0 && st.ts[t] === 0 && st.ta[t] > 300) snap(st, t);
          }
          const up = (hit * e) >> 8;
          st.bz[i] = 0;
          st.bvx[i] = (st.bvx[i] * 205) >> 8;
          st.bvy[i] = (st.bvy[i] * 205) >> 8;
          if (up < VREST) {
            st.bs[i] = 2;
            st.bvz[i] = 0;
            st.bl[i] = 5000 + (rnd() % 6000);
          } else st.bvz[i] = up;
        }
      }
      // the box's walls
      const lo = R0 * 1024;
      if (st.bx[i] < lo) {
        st.bx[i] = 2 * lo - st.bx[i];
        st.bvx[i] = -((st.bvx[i] * 180) >> 8);
      } else if (st.bx[i] > W * Q - lo) {
        st.bx[i] = 2 * (W * Q - lo) - st.bx[i];
        st.bvx[i] = -((st.bvx[i] * 180) >> 8);
      }
      if (st.by[i] < lo) {
        st.by[i] = 2 * lo - st.by[i];
        st.bvy[i] = -((st.bvy[i] * 180) >> 8);
      } else if (st.by[i] > H * Q - lo) {
        st.by[i] = 2 * (H * Q - lo) - st.by[i];
        st.bvy[i] = -((st.bvy[i] * 180) >> 8);
      }
    }
  }
}

// the floor as it stood when the panel came on: a minute of reactions, then a
// quiet spell of resetting, and a ball about to land on a set trap
function prefill(st) {
  for (let k = 0; k < 1500; k++) step(st, 40, true);
  for (let k = 0; k < 600; k++) step(st, 40, false);
  // the lamp starts over the middle of the floor, swinging up or down
  st.lp2 = rnd() & 1 ? 0 : 0x80000000;
  st.lx = 32 * Q + SIN[st.lp1 >>> 22] * 80;
  st.ly = 64 * Q + SIN[st.lp2 >>> 22] * 176;
  // the set trap nearest the point under the lamp
  let t = -1;
  let best = 1 << 30;
  for (let c = 0; c < NT; c++) {
    if (st.ts[c] !== 0) continue;
    const dx = (st.tx[c] - st.lx) >> 16;
    const dy = (st.ty[c] - st.ly) >> 16;
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      t = c;
    }
  }
  if (t < 0) t = rnd() % NT;
  dropBall(st, st.tx[t], st.ty[t], 9 * Q);
  for (let k = 0; k < 140; k++) step(st, 25, false);
  st.drop = 5000;
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  st.nb = 1 + Math.floor(k2 + 0.5);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms, true);
}

// a ball's shadow on the floor, soft, darker and sharper the lower it is
function shadow(st, x, y, z) {
  const A = st.A;
  const zl = z >> 16;
  const k = SHD[zl > 60 ? 60 : zl];
  const sx = x + ((((x - st.lx) >> 10) * k) >> 6);
  const sy = y + ((((y - st.ly) >> 10) * k) >> 6);
  const rs = 96 + (zl << 1); // 1/64 LED
  const wd = 48 + (zl << 1); // edge width, 1/64 LED
  const str = Math.floor((150 * 16) / (16 + zl));
  const cx = sx >> 10; // 1/64 LED
  const cy = sy >> 10;
  const rr = rs + (wd >> 1);
  const x0 = (cx - rr) >> 6;
  const x1 = (cx + rr) >> 6;
  const y0 = (cy - rr) >> 6;
  const y1 = (cy + rr) >> 6;
  const r2 = rs * rs;
  const inv = Math.floor(65536 / (2 * rs * wd >> 6));
  for (let py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const dy = (py << 6) + 32 - cy;
    for (let px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const dx = (px << 6) + 32 - cx;
      let c = ((((r2 - dx * dx - dy * dy) >> 6) * inv) >> 8) + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      const d = 256 - ((str * c) >> 8);
      const p = (py * W + px) * 3;
      A[p] = (A[p] * d) >> 8;
      A[p + 1] = (A[p + 1] * d) >> 8;
      A[p + 2] = (A[p + 2] * d) >> 8;
    }
  }
}

// a ball, seen from above: nearer the camera the higher it is, white or
// orange with a rim, and a highlight towards the lamp
function ball(st, x, y, z, col, alpha) {
  const A = st.A;
  const E = st.E;
  const zl = z >> 16;
  const pk = PER[zl > 60 ? 60 : zl];
  const cx = (32 * 64) + ((((x >> 10) - 32 * 64) * pk) >> 16);
  const cy = (64 * 64) + ((((y >> 10) - 64 * 64) * pk) >> 16);
  const r = (R0 * pk) >> 16;
  const r2 = r * r;
  const inv = Math.floor(65536 / r);
  const ir2 = Math.floor(16777216 / r2);
  // the highlight, a third of the radius towards the lamp
  let hx = (st.lx >> 10) - cx;
  let hy = (st.ly >> 10) - cy;
  hx = (hx * r) >> 9;
  hy = (hy * r) >> 9;
  const lim = (r * 5) >> 4;
  if (hx > lim) hx = lim;
  if (hx < -lim) hx = -lim;
  if (hy > lim) hy = lim;
  if (hy < -lim) hy = -lim;
  const c = BALL[col];
  const up = zl * 3; // nearer the lamp, brighter
  const x0 = (cx - r - 32) >> 6;
  const x1 = (cx + r + 32) >> 6;
  const y0 = (cy - r - 32) >> 6;
  const y1 = (cy + r + 32) >> 6;
  for (let py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const dy = (py << 6) + 32 - cy;
    for (let px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const dx = (px << 6) + 32 - cx;
      const d2 = dx * dx + dy * dy;
      let cov = (((r2 - d2) * inv) >> 15) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      let q = (d2 * ir2) >> 16;
      if (q > 256) q = 256;
      const sh = NZ[q];
      const p = (py * W + px) * 3;
      const a0 = (c[0] * sh) >> 8;
      const a1 = (c[1] * sh) >> 8;
      const a2 = (c[2] * sh) >> 8;
      A[p] += ((a0 - A[p]) * cov) >> 8;
      A[p + 1] += ((a1 - A[p + 1]) * cov) >> 8;
      A[p + 2] += ((a2 - A[p + 2]) * cov) >> 8;
      const ex = dx - hx;
      const ey = dy - hy;
      let s = 96 + up - (((ex * ex + ey * ey) * ir2) >> 15);
      if (s > 0) {
        s = (s * cov) >> 8;
        if (s > 255) s = 255;
        const pe = py * W + px;
        if (s > E[pe]) E[pe] = s;
      }
    }
  }
}

// a ball on the floor or sitting on a trap, with its shadow drawn in the same
// pass: at this height the lamp puts the shadow straight under it, a ring a
// little wider than the ball, and both fade with alpha
function floorBall(st, x, y, col, alpha) {
  const A = st.A;
  const E = st.E;
  const cx = x >> 10;
  const cy = y >> 10;
  let hx = (((st.lx >> 10) - cx) * R0) >> 9;
  let hy = (((st.ly >> 10) - cy) * R0) >> 9;
  if (hx > 22) hx = 22;
  if (hx < -22) hx = -22;
  if (hy > 22) hy = 22;
  if (hy < -22) hy = -22;
  const c = BALL[col];
  const x0 = (cx - 120) >> 6;
  const x1 = (cx + 120) >> 6;
  const y0 = (cy - 120) >> 6;
  const y1 = (cy + 120) >> 6;
  for (let py = y0 < 0 ? 0 : y0; py <= y1 && py < H; py++) {
    const dy = (py << 6) + 32 - cy;
    for (let px = x0 < 0 ? 0 : x0; px <= x1 && px < W; px++) {
      const dx = (px << 6) + 32 - cx;
      const d2 = dx * dx + dy * dy;
      // the shadow: radius 1.5 LEDs, edge 0.75, strength 150
      let k = ((((9216 - d2) >> 6) * 455) >> 8) + 128;
      if (k <= 0) continue;
      if (k > 256) k = 256;
      const d = 256 - ((((150 * k) >> 8) * alpha) >> 8);
      const p = (py * W + px) * 3;
      A[p] = (A[p] * d) >> 8;
      A[p + 1] = (A[p + 1] * d) >> 8;
      A[p + 2] = (A[p + 2] * d) >> 8;
      // the ball: radius R0, 1/r = 910, 1/r^2 = 3236 in their scales
      let cov = (((5184 - d2) * 910) >> 15) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * alpha) >> 8;
      let q = (d2 * 3236) >> 16;
      if (q > 256) q = 256;
      const sh = NZ[q];
      A[p] += ((((c[0] * sh) >> 8) - A[p]) * cov) >> 8;
      A[p + 1] += ((((c[1] * sh) >> 8) - A[p + 1]) * cov) >> 8;
      A[p + 2] += ((((c[2] * sh) >> 8) - A[p + 2]) * cov) >> 8;
      const ex = dx - hx;
      const ey = dy - hy;
      let s = 96 - (((ex * ex + ey * ey) * 3236) >> 15);
      if (s > 0) {
        s = (s * cov) >> 8;
        const pe = py * W + px;
        if (s > E[pe]) E[pe] = s;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const A = st.A;
  const E = st.E;
  A.set(FLOOR);
  E.fill(0);

  // the traps
  for (let t = 0; t < NT; t++) {
    const pat = st.ts[t] === 0 ? TRAP_SET : TRAP_SPRUNG;
    const mo = st.ts[t] === 0 ? 0 : 18;
    const x0 = (st.tx[t] >> 16) - 3;
    const y0 = (st.ty[t] >> 16) - 2;
    for (let v = 0; v < 4; v++) {
      const py = y0 + v;
      if (py < 0 || py >= H) continue;
      for (let u = 0; u < 6; u++) {
        const px = x0 + u;
        if (px < 0 || px >= W) continue;
        const m = pat[v * 6 + u];
        if (m === 0) continue;
        const p = (py * W + px) * 3;
        A[p] = MAT[mo + m * 3];
        A[p + 1] = MAT[mo + m * 3 + 1];
        A[p + 2] = MAT[mo + m * 3 + 2];
      }
    }
    // a 1-LED shadow under the trap's far edge
    const sy = y0 + 4;
    if (sy < H) {
      for (let u = 1; u < 7; u++) {
        const px = x0 + u;
        if (px < 0 || px >= W) continue;
        const p = (sy * W + px) * 3;
        A[p] = (A[p] * 150) >> 8;
        A[p + 1] = (A[p + 1] * 150) >> 8;
        A[p + 2] = (A[p + 2] * 150) >> 8;
      }
    }
  }

  // the balls on the floor and on the set traps, each with its shadow; then
  // the flying balls' shadows, which fall on those too, and the flying balls
  const n = st.nb;
  const seat = SEAT[n - 1];
  for (let i = 0; i < NB; i++) {
    if (st.bs[i] !== 2) continue;
    const al = st.bl[i] >= 2000 ? 256 : (st.bl[i] * 256) / 2000 | 0;
    floorBall(st, st.bx[i], st.by[i], st.bc[i], al);
  }
  for (let t = 0; t < NT; t++) {
    if (st.ts[t] !== 0) continue;
    const al = st.ta[t] >= 400 ? 256 : (st.ta[t] * 256) / 400 | 0;
    for (let b = 0; b < n; b++) floorBall(st, st.tx[t] + seat[2 * b] * 4096, st.ty[t] + seat[2 * b + 1] * 4096, st.tc[t], al);
  }
  for (let i = 0; i < NB; i++) if (st.bs[i] === 1) shadow(st, st.bx[i], st.by[i], st.bz[i]);
  for (let i = 0; i < NB; i++) if (st.bs[i] === 1) ball(st, st.bx[i], st.by[i], st.bz[i], st.bc[i], 256);

  // the glint of a snapping bar
  for (let t = 0; t < NT; t++) {
    const f = st.tf[t];
    if (f <= 0) continue;
    const b = (f * 255) / 200 | 0;
    const cx = st.tx[t] >> 16;
    const cy = (st.ty[t] >> 16) + 1;
    for (let k = -3; k <= 3; k++) {
      const v = k === 0 ? b : (b * (4 - (k < 0 ? -k : k))) >> 2;
      const px = cx + k;
      if (px >= 0 && px < W && cy >= 0 && cy < H && v > E[cy * W + px]) E[cy * W + px] = v;
      const py = cy + (k >> 1);
      if (k !== 0 && (k === -2 || k === 2) && py >= 0 && py < H && cx >= 0 && cx < W) {
        const w = b >> 1;
        const pe = py * W + cx;
        if (w > E[pe]) E[pe] = w;
      }
    }
  }

  // light: the lamp's pool, then the glints on top
  const lx = st.lx >> 16;
  const ly = st.ly >> 16;
  for (let y = 0; y < H; y++) {
    const dy = y - ly;
    const dy2 = dy * dy;
    let dx = -lx;
    for (let x = 0; x < W; x++, dx++) {
      let li = (dx * dx + dy2) >> 5;
      if (li >= NLUT) li = NLUT - 1;
      const L = LUT[li];
      const p = (y * W + x) * 3;
      const e = E[y * W + x];
      let r = ((A[p] * L) >> 8) + e;
      let g = ((A[p + 1] * L) >> 8) + ((e * 240) >> 8);
      let b = ((A[p + 2] * L) >> 8) + ((e * 210) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      display.setPixel(x, y, r, g, b);
    }
  }
}
