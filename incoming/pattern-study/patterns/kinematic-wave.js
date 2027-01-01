// ===== Patternflow pattern =====
// Title:   Kinematic Wave
// Family:  kinematic-wave
// Idea:    Everything here falls and every shape climbs. Light lies in grains of
//          one LED, heaped into rose masses that hang in the dark. Every second
//          or so a slab comes off the underside of each, from one side to the
//          other, turns teal and drops faster and faster onto the mass below.
//          There it stops dead and burns white, and cools through coral and
//          rose to plum while more comes down on it. So a mass loses at its
//          foot what it gains at its head, and it goes up at a walk while every
//          grain in it only ever goes down. Now and then something nobody sees
//          holds an underside for two or three seconds. Nothing falls under it,
//          the dark opens, and then the whole edge peels away.
//          (A shape that travels against what it is made of is a kinematic
//          wave. Lighthill and Whitham gave it the name in 1955, for floods and
//          for traffic. Sand in a narrow pipe does it too. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 816, sheet 818. Phantom Jam (sheet 51) has the same wave on a ring road, with cars
// Round:   818
// ===============================
// @matrix 64x128
// @knobs Linger=-1..1, Gather=0..2, Near=0..1, Load=-1..1
// Buttons: K3 tap knocks. A white ring runs out from near the middle, what it passes burns again, and a tenth of a second later the undersides begin to peel from there
//
// Knob 1: Linger. How long light lasts. Down here only what has just landed burns, and it is out again in half a second, so thin bright pieces climb through the dark and slabs drop past them. On the way up the masses fill in behind, and then everything that falls draws a teal veil down after it that closes most of the dark
// Knob 2: Gather. How far the lanes the grains fall along stand together. Up here, where it opens, neighbours lie side by side and make masses and slabs. On the way down each bundle of lanes slides along itself by a length of its own and they all stand up, until it is in ribbons that hang nearly straight
// Knob 3: Near. Where it is looked at from. Down here a grain is one LED and the lanes lean to the right on their way down. On the way up it comes nearly twice as close and the lanes stand up and go over to the left
// Knob 4: Load. How much light there is. Down here a slab or two falls through the dark and hardly anything is heaped up. On the way up the masses grow white at the head, one after the other, and up there rose fills the panel and what climbs is the gaps
//
const W = 64, H = 128, N = 112, ALL = 32768; // how many lanes there are, how long each is, how many grains it has room for, and its length, 256 to an LED. What leaves it at the foot comes in at the head
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, -1], TOP = [1, 2, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const ONE = 256; // a grain, from its head to its foot
const PULL = 6720, FAST = 4352; // how hard they are pulled and how fast they fall at most, 64 to an LED a second
const SLAB = [26, 6, 5], LETS = 60; // how many grains come off at once, by how many that goes up and down and how slowly, and how long it is from one slab to the next for every grain in it, 1024 to a second
const SWEEP = 1024; // how much later the next lane lets go, 65536 to the time between two slabs
const SHOCK = 6; // how long the heat takes to go from one grain of a slab to the next when it lands, 512 to a second. Each waits up to an eighth of a second more by itself
const HOLDS = 4, WIDE = [26, 6], LASTS = [2600, 1600], REST = [2400, 1500], TILT = [-240, 160]; // the holds nobody sees: how many at most, half of how many lanes each takes, how long one lasts, how long it is to the next, and how far it goes down from one lane to the next, 256 to an LED
const MANY = [18, 54, 108]; // how many grains a lane has with K4 down, in the middle and up
const AGE = 48; // when many are to come at once, how much older each is than the next, 1024 to a second
const APART = 22, SLIDE = 12; // how far a lane slides along itself with K2 down, in LEDs, and how far all of them do
const TRAIL = [0, 70, 900]; // how long the veil is that a falling grain draws after it with K1 down, in the middle and up, as the time it would take to fall that far, 1024 to a second
const STAYS = [112, 672, 2688]; // how long what has landed stays hot with K1 down, in the middle and up, as the time it takes to lose a fortieth of its heat, 16384 to a second
const SPLIT = 5; // how often a lane slides with the one before it, in eighths
const PUSH = [12, -5]; // how far all of it goes along the lanes while K1 and K4 go from the middle to an end, in LEDs
const LEAN = [9000, -8400], OVER = 4000, STAND = -6000, BEND = 36, STIFF = 230; // how far the lanes lean with K3 down and up, how much further K1 takes them and how far K2 down stands them up, and how they bend, 16384 to an LED for every one further down, and how much less of that K3 does with K2 down, 256 to all
const CLOSE = 36000, EYE = [28, 70]; // how much of the panel K3 leaves when it is up, 65536 to all, and the place it goes to
const OWN = [238, 34]; // no two of them cool alike: how fast the slowest does, and how much faster the fastest, 256 to that
const KNOCK = [1, 220, 72]; // how wide the ring is when the knob is hit, how fast it goes and where it ends, in LEDs
const SOON = 4096; // how long after it the first of them goes, 65536 to the time between two slabs
const INK = [[30, 0, 32], [112, 16, 76], [228, 76, 96], [255, 168, 138], [255, 232, 206]], FALL = [0, 84, 96]; // a grain that lies, from cold to hot, and one that falls

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(65536, 131072, 0, 69468), to: 0, set: 0, part: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    n: new Int32Array(W), y: new Int16Array(W * N), a: new Int16Array(W * N), q: new Uint8Array(W * N), g: new Uint8Array(W * N), // of every lane how many there are, and of every grain where it is, how long it has lain, or less than nothing if it falls, and then how fast, how many of its slab are still above it, or how long until the heat reaches it, and its own light
    hold: Array.from({ length: HOLDS }, () => ({ x: 0, y: 0, wide: 0, lean: 0, left: 0 })), next: 0, clock: 0, beat: 0, cold: 256,
    ring: 0, rx: 0, ry: 0, mx: 0, my: 0,
    fed: new Int32Array(W), own: new Int32Array(W), off: new Int32Array(W), ease: new Int32Array(256), b: new Uint8Array(W * H), ink: new Uint32Array(256),
  };
  for (let i = 0, e = 4096 << 8; i < 256; i++) s.ease[i] = e >> 8, e -= div(e * 3, 128);
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i, 256);
  for (let x = 0; x < W; x++) s.own[x] = x && deal(s, 8) < SPLIT ? s.own[x - 1] : deal(s, 2 * APART + 1) - APART;
}

function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761);
  h ^= h >>> 15, h = Math.imul(h, 1274126177), h ^= h >>> 13, s.seed = h >>> 0;
  return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function way(v, k) { // what a knob says, between what it says down, in the middle and up
  return k < 65536 ? v[0] + (((v[1] - v[0]) * (k >> 4)) >> 12) : v[1] + (((v[2] - v[1]) * ((k - 65536) >> 4)) >> 12);
}
function tone(i, cold) { // the lower half is what falls, and the upper what lies
  const f = i & 127, j = min(3, f >> 5), g = (f - j * 32) * 8, dim = j ? 256 : cold + (((256 - cold) * ((g * g) >> 8)) >> 8);
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (i < 128 ? div(FALL[z] * f, 127) : ((INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * g) >> 8)) * dim) >> 8) << (8 * z);
  return all;
}

function load(s, x, want, goal) { // grains come to a head with room above it, or go from there, and it is the one nearest to where the lane before has just done so
  const { y, a, q, g, fed } = s, o = x * N, near = fed[(x + W - 1) & (W - 1)];
  for (let tries = 0; s.n[x] !== want && tries < 12; tries++) {
    const n = s.n[x];
    let b = 0, most = -ALL;
    for (let i = 0; i < n; i++) {
      const room = n > 1 ? (y[o + i] - y[o + (i ? i - 1 : n - 1)]) & (ALL - 1) : ALL;
      if (room <= 2 * ONE) continue;
      const good = 2 * min(room, 24 * ONE) + (a[o + i] < 0 ? 0 : ALL) - mag(((y[o + i] - near + ALL / 2) & (ALL - 1)) - ALL / 2); // rather something that lies
      if (good > most) most = good, b = i;
    }
    if (most === -ALL) return;
    const i = o + b;
    fed[x] = y[i];
    if (n < want) {
      for (const t of [y, a, q, g]) t.copyWithin(i + 1, i, o + n);
      y[i] = (y[i + 1] - ONE) & (ALL - 1), a[i] = a[i + 1] < 0 ? a[i + 1] : max(0, goal - n - 1) * AGE, q[i] = a[i] < 0 ? 1 : 0, g[i] = deal(s, 256), s.n[x]++;
    } else {
      for (const t of [y, a, q, g]) t.copyWithin(i, i + 1, o + n);
      s.n[x]--;
    }
  }
}

function heaped(k4) { // how many grains K4 wants in a lane, 64 to one
  const few = k4 >> 4;
  return k4 < 65536 ? MANY[0] * 64 + (((MANY[1] - MANY[0]) * ((few * (6144 - (few >> 1))) >> 12)) >> 6) : MANY[1] * 64 + (((MANY[2] - MANY[1]) * ((k4 - 65536) >> 4)) >> 6);
}

function begin(s) { // three masses, and then it runs for a while before anyone looks
  const many = heaped(s.k[3]);
  const at = [deal(s, ALL), 0, 0], lean = [0, 0, 0].map(() => TILT[0] + deal(s, TILT[1]));
  at[1] = at[0] + 9000 + deal(s, 4000), at[2] = at[1] + 9000 + deal(s, 4000);
  for (let x = 0; x < W; x++) {
    const n = s.n[x] = (many + ((x * 37) & 63)) >> 6;
    for (let i = 0; i < n; i++) {
      const m = div(i * 3, n), up = div((m + 1) * n, 3) - 1 - i, o = x * N + i;
      s.y[o] = (at[m] + (x - 32) * lean[m] - up * ONE) & (ALL - 1), s.a[o] = deal(s, 2000), s.g[o] = deal(s, 256);
    }
  }
  for (let i = 0; i < 160; i++) step(s, 48);
}

function step(s, t) {
  const { y, a, q } = s, many = heaped(s.k[3]), goal = heaped(s.to);
  s.clock = (s.clock + t) & 0x3fffffff, s.next -= t;
  const slab = SLAB[0] + ((SLAB[1] * sine((s.clock * SLAB[2]) & 65535) + 8192) >> 14), beat = div(65536 * t, LETS * slab);
  s.beat = (s.beat + beat) & 65535;
  for (const h of s.hold) {
    h.left = max(0, h.left - t);
    if (h.left || s.next > 0) continue;
    s.next = REST[0] + deal(s, REST[1]);
    h.x = deal(s, W), h.y = deal(s, ALL), h.wide = WIDE[0] + deal(s, WIDE[1] + 1), h.lean = TILT[0] + deal(s, TILT[1]), h.left = LASTS[0] + deal(s, LASTS[1]);
  }
  const was = s.ring, now = was ? was + div(KNOCK[1] * 16 * t, 64) : 0; // 256 to an LED
  const at = new Int32Array(HOLDS);
  for (let x = 0; x < W; x++) {
    const want = (many + ((x * 37) & 63)) >> 6, o = x * N;
    if (s.n[x] !== want) load(s, x, want, (goal + ((x * 37) & 63)) >> 6);
    const n = s.n[x], lets = ((s.beat + x * SWEEP) & 65535) < beat;
    let holds = 0;
    for (const h of s.hold) {
      const d = ((x - h.x + 32) & 63) - 32;
      if (h.left && mag(d) < h.wide) at[holds++] = (h.y + d * h.lean) & (ALL - 1);
    }
    const over = mag(((x - s.rx + 32) & 63) - 32) * 384;
    for (let i = n - 1; i >= 0; i--) { // from the foot up, so that each knows what the one below it has done
      const e = o + i, j = i + 1 < n ? e + 1 : o, gap = n > 1 ? (y[j] - y[e]) & (ALL - 1) : ALL;
      if (a[e] >= 0) {
        if (q[e]) q[e] = max(0, q[e] - ((t + 1) >> 1));
        else a[e] = min(32000, a[e] + t);
        let goes = 0;
        if (now) {
          const d = mag(((y[e] - s.ry + ALL / 2) & (ALL - 1)) - ALL / 2) + over;
          if (d >= was && d < now) a[e] = 0;
        }
        if (gap < ONE + 8) continue;
        if (a[j] < 0 && q[j] > 1 && a[j] > -1440 && gap < 3 * ONE) goes = q[j] - 1;
        else if (lets) goes = slab;
        if (!goes) continue;
        let held = false;
        for (let h = 0; h < holds; h++) if (((at[h] - y[e]) & (ALL - 1)) < ONE) held = true;
        if (held) continue;
        if (a[j] < 0 && goes === q[j] - 1) y[e] = (y[j] - ONE) & (ALL - 1), a[e] = a[j];
        else a[e] = -48;
        q[e] = goes;
      } else {
        let v = min(FAST, -a[e] + ((PULL * t) >> 10)), d = (v * t) >> 8, stop = false;
        const free = gap - ONE;
        if (d >= free) {
          d = max(0, free);
          if (a[j] >= 0) stop = true;
          else v = min(v, -a[j]);
        }
        for (let h = 0; h < holds; h++) {
          const to = (at[h] - y[e]) & (ALL - 1);
          if (to <= d) d = to, stop = true;
        }
        y[e] = (y[e] + d) & (ALL - 1);
        if (stop) a[e] = 0, q[e] = min(255, max(0, slab - q[e]) * SHOCK + (s.g[e] >> 2));
        else a[e] = -max(1, v);
      }
    }
  }
  s.ring = now > KNOCK[2] * 256 ? 0 : now;
}

function knock(s) { // from a grain near the middle of the panel
  const x = s.rx = (s.mx + deal(s, 24) + W - 12) & (W - 1), to = s.my + deal(s, 40 * ONE) - 20 * ONE;
  let most = ALL;
  for (let i = x * N; i < x * N + s.n[x]; i++) {
    const d = mag(((s.y[i] - to + ALL / 2) & (ALL - 1)) - ALL / 2);
    if (d < most) most = d, s.ry = s.y[i];
  }
  s.ring = KNOCK[0] * 256, s.beat = (65536 - x * SWEEP - SOON) & 65535; // and the next slabs come off from there on
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor((clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) - LOW[i]) * 65536 + 0.5), d = to - s.k[i];
    if (i === 3) s.to = to;
    if (d) s.k[i] = !s.set || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (!s.set) begin(s);
  s.set = 1;
  if (input && input.btnPressed && input.btnPressed[2]) knock(s);
  for (let n = div(t + 19, 20), left = t; n > 0; n--) {
    const d = div(left, n);
    left -= d, step(s, d);
  }
}

export function draw(display, params) {
  const s = params.st, { y: has, a, q, g, b, ease, ink, off, own } = s;
  const k1 = s.k[0], k2 = (131072 - s.k[1]) >> 5, k3 = s.k[2] >> 4, trail = way(TRAIL, k1), cools = div(1048576, way(STAYS, k1)), cold = min(256, k1 >> 8);
  if (cold !== s.cold) for (let i = 128; i < 160; i++) ink[i] = tone(i, cold);
  s.cold = cold;
  b.fill(0);
  for (let x = 0; x < W; x++) {
    const o = x * N, to = x * H;
    for (let i = o; i < o + s.n[x]; i++) {
      const y = has[i] >> 8;
      if (a[i] < 0 || q[i]) { // it leaves a little behind it as it falls
        const far = a[i] < 0 ? (-a[i] * trail) >> 16 : 0, top = a[i] < 0 ? 64 + min(63, -a[i] >> 4) : 127;
        for (let z = 0; z <= far; z++) { const p = to + ((y - z) & (H - 1)), l = top - div(top * z, far + 1); if (z && b[p] >= l) break; b[p] = l; }
      } else b[to + y] = 134 + ((ease[min(255, (((a[i] * cools) >> 16) * (OWN[0] + ((OWN[1] * g[i]) >> 8))) >> 8)] * 121) >> 12);
    }
  }
  const loose = (k2 * (1434 + ((k2 * 2662) >> 12))) >> 12, near = 65536 - (((65536 - CLOSE) * k3) >> 12), lean = LEAN[0] + (((LEAN[1] - LEAN[0]) * ((k3 * (4096 - ((loose * STIFF) >> 8))) >> 12)) >> 12) + (((k1 - 65536) * OVER) >> 16) + ((k2 * STAND) >> 12);
  const push = ((k1 - 65536) * PUSH[0] + (s.k[3] - 65536) * PUSH[1]) >> 8;
  for (let x = 0; x < W; x++) off[x] = ((own[x] * loose + SLIDE * k2) >> 4) + push + mag(x - 32) * 7 - 112; // the lanes do not all go on to the next LED at once
  for (let y = 0; y < H; y++) {
    const far = ((2 * (y - EYE[1]) + 1) * near) >> 9, at = far + EYE[1] * 256, bow = (at >> 4) - 640, lies = (lean * far + BEND * bow * bow) >> 14; // 256 to an LED
    for (let x = 0; x < W; x++) {
      const l = ((((2 * (x - EYE[0]) + 1) * near) >> 9) + EYE[0] * 256 - lies) >> 8 & (W - 1), r = at + off[l], v = ink[b[l * H + ((r >> 8) & (H - 1))]];
      if (x === 32 && y === 64) s.mx = l, s.my = r & (ALL - 1);
      display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16);
    }
  }
}
