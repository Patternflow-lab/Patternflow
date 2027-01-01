// ===== Patternflow pattern =====
// Title:   Kinematic Wave
// Family:  kinematic-wave
// Idea:    Everything here falls and every shape climbs. Light lies in grains of
//          one LED, heaped into gold masses that hang in the dark. Every second
//          or so a slab comes off the underside of each, from one side to the
//          other, turns violet and drops faster and faster onto the mass below.
//          There it stops dead and burns white, and cools through gold to brown
//          while more comes down on it. So a mass loses at its foot what it
//          gains at its head, and it goes up at a walk while every grain in it
//          only ever goes down. Now and then something nobody sees holds an
//          underside for two or three seconds. Nothing falls under it, the dark
//          opens, and then the whole edge peels away.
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
// @knobs Load=-1..1, Gather=0..2, Near=0..1, Cool=-1..1
// Buttons: K3 tap knocks. A ring runs out from one place, every grain it passes burns again and every underside it reaches lets go
//
// Knob 1: Load. How much light there is. Down here a slab or two falls through the dark and hardly anything is heaped up. From the first click every mass grows at its head, and up there gold fills the panel and what climbs is the gaps
// Knob 2: Gather. How far the lanes the grains fall along stand together. Up here, where it opens, neighbours lie side by side and make masses and slabs. On the way down each lane slides along itself by a length of its own, until all of it is in needles
// Knob 3: Near. How near it is looked at. Down here a grain is one LED. On the way up it all comes closer, until a grain is a square of four LEDs and one can be followed from where it lets go to where it lands
// Knob 4: Cool. How long a grain stays hot. Down here only what has just landed burns, and the masses are dark shapes with a thin bright head. Up there nothing cools and they are white gold from head to foot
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
const SLAB = [12, 4, 5], LETS = 80; // how many grains come off at once, by how many that goes up and down and how slowly, and how long it is from one slab to the next for every grain in it, 1024 to a second
const SWEEP = 1024; // how much later the next lane lets go, 65536 to the time between two slabs
const SHOCK = 8; // how long the heat takes to go from one grain of a slab to the next when it lands
const HOLDS = 4, WIDE = [20, 12], LASTS = [1800, 1600], REST = [1800, 1500], TILT = 230, BOW = 6; // the holds nobody sees: how many at most, half of how many lanes each takes, how long one lasts, how long it is to the next, and how it leans and bends, 256 to an LED
const MANY = [13, 54, 108]; // how many grains a lane has with K1 down, in the middle and up
const APART = 36; // how far a lane slides along itself with K2 down, in LEDs
const LEAN = 9011, BEND = 36, WAVE = 9; // how the lanes lie across the panel, 16384 to an LED, and how much further along one is than another
const CLOSE = 16384, EYE = [27, 70]; // how much of the panel K3 leaves when it is up, 65536 to all, and the place it goes to
const HEAT = [14953, 203162, 255590]; // how fast they cool with K4 down, and by how many halves of that it is less in the middle and up, 65536 to a half
const KNOCK = [6, 150, 90]; // how wide the ring is when the knob is hit, how fast it goes and where it ends, in LEDs
const INK = [[24, 12, 0], [104, 62, 0], [222, 160, 0], [255, 226, 110], [255, 255, 232]], FALL = [84, 10, 190]; // a grain that lies, from cold to hot, and one that falls

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(65536, 131072, 0, 65536), set: 0, part: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    n: new Int32Array(W), y: new Int16Array(W * N), a: new Int16Array(W * N), q: new Uint8Array(W * N), g: new Uint8Array(W * N), // of every lane how many there are, and of every grain where it is, how long it has lain, or less than nothing if it falls, and then how fast, how many of its slab are still above it, or how long until the heat reaches it, and its own light
    hold: Array.from({ length: HOLDS }, () => ({ x: 0, y: 0, wide: 0, lean: 0, bow: 0, left: 0 })), next: 0, clock: 0, beat: 0,
    ring: 0, rx: 0, ry: 0,
    own: new Int32Array(W), lie: new Int32Array(H), off: new Int32Array(W), ease: new Int32Array(256), b: new Uint8Array(W * H), ink: new Uint32Array(256),
  };
  for (let i = 0, e = 4096 << 8; i < 256; i++) s.ease[i] = e >> 8, e -= div(e * 3, 128);
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i);
  for (let y = 0; y < H; y++) s.lie[y] = (LEAN * (y + 10) + BEND * (y - 40) * (y - 40)) >> 14;
  for (let x = 0; x < W; x++) s.own[x] = deal(s, 2 * APART + 1) - APART;
  const at = [deal(s, ALL), 0, 0], lean = [deal(s, 2 * TILT + 1) - TILT, deal(s, 2 * TILT + 1) - TILT, deal(s, 2 * TILT + 1) - TILT];
  at[1] = at[0] + 9000 + deal(s, 4000), at[2] = at[1] + 9000 + deal(s, 4000);
  for (let x = 0; x < W; x++) { // three masses, and then it runs for a while before anyone looks
    const n = s.n[x] = MANY[1];
    for (let i = 0; i < n; i++) {
      const m = div(i * 3, n), up = div((m + 1) * n, 3) - 1 - i, o = x * N + i;
      s.y[o] = (at[m] + mag(x - 32) * lean[m] - up * ONE) & (ALL - 1), s.a[o] = deal(s, 2000), s.g[o] = deal(s, 256);
    }
  }
  for (let i = 0; i < 160; i++) step(s, 48);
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
function tone(i) { // the lower half is what falls, and the upper what lies
  const f = i & 127, j = min(3, f >> 5), g = (f - j * 32) * 8 + (f >> 5 > 3 ? 8 : 0);
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (i < 128 ? div(FALL[z] * f, 127) : INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * g) >> 8)) << (8 * z);
  return all;
}

function load(s, x, want) { // grains come to the head of something in the lane, or go from there
  const { y, a, q, g } = s, o = x * N;
  for (let tries = 0; s.n[x] !== want && tries < 8; tries++) {
    const n = s.n[x], from = deal(s, n);
    let b = -1;
    for (let z = 0; z < n; z++) {
      const i = from + z < n ? from + z : from + z - n, h = i ? i - 1 : n - 1;
      if (n > 1 && ((y[o + i] - y[o + h]) & (ALL - 1)) <= 2 * ONE) continue;
      if (b < 0) b = i;
      if (a[o + i] >= 0) { b = i; break; } // rather something that lies
    }
    if (b < 0) return;
    const i = o + b;
    if (n < want) {
      for (const t of [y, a, q, g]) t.copyWithin(i + 1, i, o + n);
      y[i] = (y[i + 1] - ONE) & (ALL - 1), a[i] = min(0, a[i + 1]), q[i] = a[i] < 0 ? 1 : 0, g[i] = deal(s, 256), s.n[x]++;
    } else {
      for (const t of [y, a, q, g]) t.copyWithin(i, i + 1, o + n);
      s.n[x]--;
    }
  }
}

function step(s, t) {
  const { y, a, q } = s, k1 = s.k[0];
  s.clock = (s.clock + t) & 0x3fffffff, s.next -= t;
  const slab = SLAB[0] + ((SLAB[1] * sine((s.clock * SLAB[2]) & 65535) + 8192) >> 14), beat = div(65536 * t, LETS * slab);
  s.beat = (s.beat + beat) & 65535;
  for (const h of s.hold) {
    h.left = max(0, h.left - t);
    if (h.left || s.next > 0) continue;
    s.next = REST[0] + deal(s, REST[1]);
    h.x = deal(s, W), h.y = deal(s, ALL), h.wide = WIDE[0] + deal(s, WIDE[1] + 1), h.lean = deal(s, 2 * TILT + 1) - TILT, h.bow = deal(s, 2 * BOW + 1) - BOW, h.left = LASTS[0] + deal(s, LASTS[1]);
  }
  const many = k1 < 65536 ? MANY[0] * 64 + (((MANY[1] - MANY[0]) * (k1 >> 4)) >> 6) : MANY[1] * 64 + (((MANY[2] - MANY[1]) * ((k1 - 65536) >> 4)) >> 6);
  const was = s.ring, now = s.ring ? s.ring + div(KNOCK[1] * 16 * t, 64) : 0, r0 = was <= KNOCK[0] * 256 ? -1 : (was >> 4) * (was >> 4), r1 = (now >> 4) * (now >> 4); // 256 to an LED, and squared 256
  const at = new Int32Array(HOLDS);
  for (let x = 0; x < W; x++) {
    const want = (many + ((x * 37) & 63)) >> 6, o = x * N;
    if (s.n[x] !== want) load(s, x, want);
    const n = s.n[x], lets = ((s.beat + x * SWEEP) & 65535) < beat;
    let holds = 0;
    for (const h of s.hold) {
      const d = ((x - h.x + 32) & 63) - 32;
      if (h.left && mag(d) < h.wide) at[holds++] = (h.y + d * h.lean + d * d * h.bow) & (ALL - 1);
    }
    const rx = ((x - s.rx + 32) & 63) - 32, rr = rx * rx * 256;
    for (let i = n - 1; i >= 0; i--) { // from the foot up, so that each knows what the one below it has done
      const e = o + i, j = i + 1 < n ? e + 1 : o, gap = n > 1 ? (y[j] - y[e]) & (ALL - 1) : ALL;
      if (a[e] >= 0) {
        if (q[e]) q[e] = max(0, q[e] - t);
        else a[e] = min(32000, a[e] + t);
        let goes = 0, hit = false;
        if (now) {
          const ry = (((y[e] - s.ry + ALL / 2) & (ALL - 1)) - ALL / 2) >> 4, d = rr + ry * ry;
          hit = d > r0 && d <= r1;
          if (hit) a[e] = 0;
        }
        if (gap < ONE + 8) continue;
        if (a[j] < 0 && q[j] > 1 && a[j] > -1440 && gap < 3 * ONE) goes = q[j] - 1;
        else if (lets || hit) goes = hit ? 24 : slab;
        if (!goes) continue;
        let held = false;
        if (!hit) for (let h = 0; h < holds; h++) if (((at[h] - y[e]) & (ALL - 1)) < ONE) held = true;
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
        if (stop) a[e] = 0, q[e] = min(200, max(0, slab - q[e]) * SHOCK);
        else a[e] = -max(1, v);
      }
    }
  }
  s.ring = now > KNOCK[2] * 256 ? 0 : now;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor((clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) - LOW[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.set || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (input && input.btnPressed && input.btnPressed[2]) s.ring = KNOCK[0] * 256, s.rx = deal(s, W), s.ry = (44 + deal(s, 40)) * 256;
  if (t) step(s, t);
  s.set = 1;
}

export function draw(display, params) {
  const s = params.st, { y: at, a, q, g, b, ease, ink, off, own, lie } = s;
  const k4 = s.k[3], e = k4 < 65536 ? ((HEAT[1] >> 4) * (k4 >> 4)) >> 8 : HEAT[1] + ((((HEAT[2] - 0) >> 4) * ((k4 - 65536) >> 4)) >> 8); // halves, 65536 to one
  const f = e & 65535, cools = (HEAT[0] * (65536 - f + (f >> 1))) / 65536 / (1 << (e >> 16)) | 0;
  b.fill(0);
  for (let x = 0; x < W; x++) {
    const o = x * N, to = x * H;
    for (let i = o; i < o + s.n[x]; i++) {
      const y = at[i] >> 8;
      if (a[i] < 0 || q[i]) { // it leaves a little behind it as it falls
        const far = a[i] < 0 ? -a[i] >> 10 : 0;
        for (let z = 0; z <= far; z++) { const p = to + ((y - z) & (H - 1)), l = 127 - div(127 * z, far + 1); if (b[p] < l) b[p] = l; }
      } else b[to + y] = 128 + (((6 + ((ease[min(255, (a[i] * cools) >> 16)] * 121) >> 12)) * (192 + (g[i] >> 2))) >> 8);
    }
  }
  const loose = 131072 - s.k[1], near = 65536 - (((65536 - CLOSE) * (s.k[2] >> 4)) >> 12);
  for (let x = 0; x < W; x++) off[x] = ((WAVE * sine(x * 1024)) >> 14) + ((own[x] * (loose >> 4) + 4096) >> 13);
  for (let y = 0; y < H; y++) {
    const cy = (((2 * (y - EYE[1]) + 1) * near) >> 17) + EYE[1], lies = lie[cy];
    for (let x = 0; x < W; x++) {
      const l = ((((2 * (x - EYE[0]) + 1) * near) >> 17) + EYE[0] - lies) & (W - 1), v = ink[b[l * H + ((cy + off[l]) & (H - 1))]];
      display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16);
    }
  }
}
