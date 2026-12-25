// ===== Patternflow pattern =====
// Title:   Groundswell
// Family:  geometry
// Fabric:  lattice
// Idea:    A night of moons hangs on a net, and heavy balls roll about beneath it. Where a ball shoves up, the net stands high and its moons are large, coral and nearly full; where one hangs from it, it sinks and they shrink to thin green crescents. In between they are lilac and half lit. The balls knock into each other and off the walls, so every moon waxes and wanes as they pass.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 698; a lattice drawn through the slope of a height field, the bulging grids of op art, hung with moons in phases, over a small collision simulation
// Round:   698
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Heave=0..4, Herd=-1..1, Roll=-1..1
//
// Knob 1: Weave. What hangs on the net. At -1 the moons of a row have run together into long shaded bands; at 0 they are moons in phases; at 1 every one is a hollow ring.
// Knob 2: Heave. Which way the balls push. At 0 they all hang, and the panel is a drift of small green crescents; at 2 some push up and some hang; at 4 they all push up, and a few great coral moons press against each other and melt together.
// Knob 3: Herd. How many balls there are. At -1 one as wide as the panel, under a coarse net; at 0 five; at 1 a dozen small ones under a fine net of some forty moons.
// Knob 4: Roll. How the net lies. At -1 it is pulled square, the balls are rollers right across it, and the moons stand in level pairs; at 0 it hangs free; to the right it bends round a middle that rises from below the panel, and at 1 the moons circle a small sun.
// Buttons: K1 tap turns the net over: every swell drops into a hollow and every hollow springs up, and so it stays until the next tap.

const W = 64, H = 128;
const NX = 33, NY = 65, NODES = NX * NY; // the net is worked out at every second LED and read between
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 12; // weights
const LAMP = 37410; // where the light comes from, 65536ths of a turn: the left and a little above
const SIGN = [256, -256, 256, -256, 256, 256, -256, 256, 256, -256, 256, -256];
const GIRTH = [250, 226, 236, 256, 212, 240, 220, 256, 230, 214, 246, 224]; // how big each is among its fellows, Q8
const RATE = [5200000, 6900000, 1500000, 2300000, 900000, 3100000, 1300000, 2100000]; // how fast each clock runs, 2^32 to a turn
const PACE = 2100; // how fast a weight likes to go, 4096ths of an LED a tick
// a moon's lit side from dark to light, where the net stands high, half way and low
const UP = [0x801c3c, 0xd44858, 0xfc8078, 0xffb8a4, 0xffecdc], MID = [0x5c3088, 0x9458c0, 0xc898e4, 0xe4c8f4, 0xf8ecff], DOWN = [0x205868, 0x3898a0, 0x70d0cc, 0xa8ecdc, 0xe4fff4];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine and cosine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const SWELL = Int32Array.from({ length: 1025 }, (_, q) => ((1024 - q) * (1024 - q)) >> 8); // a ball's own shape, by the square of the way out: how high the net stands over it, and how far it is drawn
// the logarithm of n to the base 2, Q16, and the way from straight up to a place, 65536ths of a turn clockwise
const LOG = new Int32Array(257), TAN = new Int32Array(257);
for (let i = 0; i < 256; i++) for (let b = 32768, x = 65536 + i * 256; b; b >>= 1) {
  x = Math.floor((x * x) / 65536);
  if (x >= 131072) x = Math.floor(x / 2), LOG[i] += b;
}
LOG[256] = 65536;
for (let i = 0; i <= 256; i++) for (let b = 8192; b; b >>= 1) if (TAN[i] + b <= 8192 && sin(TAN[i] + b) * 256 <= cos(TAN[i] + b) * i) TAN[i] += b;
const log2 = (n) => {
  const e = 31 - Math.clz32(n), m = (n << (31 - e)) >>> 0, i = (m >>> 23) & 255;
  return (e << 16) + LOG[i] + (((LOG[i + 1] - LOG[i]) * ((m >>> 15) & 255)) >> 8);
};
const bearing = (x, y) => {
  const ax = abs(x), ay = abs(y), lo = Math.min(ax, ay), hi = Math.max(ax, ay, 1), t = Math.floor((lo * 65536) / hi), i = t >> 8;
  let a = i > 255 ? TAN[256] : TAN[i] + (((TAN[i + 1] - TAN[i]) * (t & 255)) >> 8);
  if (ax > ay) a = 16384 - a;
  if (y < 0) a = 32768 - a;
  return x < 0 ? -a : a;
};
const CHORD = Int32Array.from({ length: 65 }, (_, i) => root((4096 - i * i) * 16)); // half as long as a chord of a round moon is, by how far from the middle it is cut, Q8
// a colour by the height of the net, 33 of them from the deepest hollow to the top of a swell
const dye = (k, down, mid, up) => {
  const t = clip(128 + (k - 16) * 12, 0, 256);
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const lo = (down >> s) & 255, half = (mid >> s) & 255, hi = (up >> s) & 255;
    c |= (t < 128 ? mix(lo, half, t * 2) : mix(half, hi, t * 2 - 256)) << s;
  }
  return c;
};
const lerp = (P, i) => {
  const g = i >> 4, f = i & 15;
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c |= (((P[g] >> s) & 255) + (((((P[g + 1] >> s) & 255) - ((P[g] >> s) & 255)) * f) >> 4)) << s;
  return c;
};
const COL = new Int32Array(33 * 64); // the lit side by height and by its light, 64 levels
for (let k = 0; k < 33; k++) {
  for (let i = 0; i < 64; i++) COL[k * 64 + i] = dye(k, lerp(DOWN, i), lerp(MID, i), lerp(UP, i));
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const weights = () => new Int32Array(MOST), nodes = () => new Int32Array(NODES);
  const s = {
    U: nodes(), V: nodes(), HI: nodes(), LI: nodes(), ALL: nodes(), // at each node: where on the net it is, how high, how lit, and how many weights reach it
    // the weights: place and speed in 4096ths of an LED, radius Q8, which way it pushes Q8, and the jump it is in after a knock
    x: weights(), y: weights(), vx: weights(), vy: weights(), r: weights(), side: weights(), way: weights(), z: weights(), zv: weights(), du: weights(), dv: weights(), ex: weights(), ey: weights(),
    FAR: new Int16Array(4096), RAD: new Int32Array(257), PHASE: new Int32Array(257), DUSK: new Int32Array(257), ZOOM: new Int32Array(257), EDGE: new Int32Array(257), // what hangs on the net
    SUM: new Int32Array(1024), PART: new Int32Array(1024), // each moon's own height, from the nodes on it: the sum of them and of their weights
    was: [999, 999, 999], ph: new Uint32Array(8), k: new Int32Array(4), ca: 0, sa: 0, lamp: 0, mid: 0, turn: 0, fine: 0, u: 0, pitch: 2432, rest: 0, over: 0, kick: 0, kv: 0, acc: 0, v: 0,
  };
  for (let i = 0; i < 8; i++) s.ph[i] = rnd32();
  for (let i = 0; i < MOST; i++) {
    const a = rnd32(), b = rnd32();
    s.x[i] = 40000 + (a >>> 16) * 2.75 | 0;
    s.y[i] = ((((i * 2 + 1) * 87381) + ((a & 65535) >> 1)) % 524288) | 0;
    s.vx[i] = ((b >>> 16) - 32768) >> 4;
    s.vy[i] = ((b & 65535) - 32768) >> 4;
    s.side[i] = s.way[i] = SIGN[i];
  }
  return s;
}
const herd = (k3) => (k3 < -170 ? 1 : k3 < -64 ? 2 : k3 <= 0 ? 5 : 5 + ((k3 * 7) >> 8));
const reach = (n) => (n === 1 ? 17400 : n === 2 ? 12000 : n <= 5 ? 9000 : 9000 - (n - 5) * 540);

// How the net lies: it turns a little one way and the other, and slides along. To the left Roll pulls it square; to the right it bends the net
// round a middle that comes up from far below the panel, twelve moons to a turn once it is in sight, and swings the light round to that middle.
function pose(s, k2, k3, k4) {
  const { ph } = s, thin = k4 < 0 ? 256 + k4 : 256, bend = Math.max(0, k4 * 2), wide = ((k3 < 0 ? 7100 - k3 * 11 : 7100 - ((k3 * 3300) >> 8)) * (k2 < 512 ? 150 + ((k2 * 106) >> 9) : 256 + (((k2 - 512) * 150) >> 9))) >> 8;
  s.pitch = mix(Math.max(2400, wide - ((wide * Math.min(0, k4) * 40) >> 16)), 8579, Math.min(256, bend)); // a cell of the net, 256ths of an LED
  const a = (((sin(ph[2] >>> 16) * 6500 + sin(ph[3] >>> 16) * 3000) >> 14) * (bend ? Math.max(0, 256 - bend) : thin)) >> 8, scale = Math.floor(67108864 / s.pitch);
  s.ca = (cos(a) * scale) >> 18, s.sa = (sin(a) * scale) >> 18; // 1024ths of a cell to 256 LEDs / 4096
  s.lamp = LAMP + a + (((16384 - LAMP) * Math.min(256, k4 > 0 ? k4 : 0)) >> 8);
  s.u = (((sin(ph[4] >>> 16) * 3000) >> 14) * thin) >> 8;
  s.v = (s.v + 16) & 0xffffff;
  s.turn = 0;
  if (k4 < 4) return;
  s.mid = k4 <= 128 ? Math.floor(2097152 / k4) : (256 - k4) * 128; // how far below the panel's middle that middle is, 256ths of an LED
  s.turn = k4 <= 128 ? Math.floor(((s.mid >> 4) * 6434) / s.pitch) * 16 : 12288; // the net to a whole turn round it
  for (s.fine = 0; (s.mid + 36000) >> s.fine > 46000; ) s.fine++;
}

function step(s) {
  const { ph, k, x, y, vx, vy, r, side, way, z, zv, du, dv, ex, ey } = s, k2 = k[1] >> 8, k3 = k[2] >> 8, k4 = k[3] >> 8, n = herd(k3), size = reach(n) - ((reach(n) * Math.max(0, k2 - 512)) >> 11);
  for (let i = 0; i < 8; i++) ph[i] += RATE[i];
  s.kv -= ((s.kick + s.over) >> 6) + ((s.kv * 3) >> 5);
  s.kick += s.kv;
  if (s.rest > 0) s.rest--;
  // the floor leans one way and then another
  const gx = (sin(ph[0] >>> 16) * 58) >> 14, gy = (sin(ph[1] >>> 16) * 104) >> 14, thin = k4 < 0 ? 256 + k4 : 256;
  for (let i = 0; i < MOST; i++) {
    r[i] += ((i < n ? (size * (GIRTH[i] + ((sin((ph[5] >>> 16) + i * 23000) * 34) >> 14))) >> 8 : 0) - r[i]) >> 4;
    if (i >= n) continue;
    const turn = 90 + ((i * 5) % 12) * 30, to = k2 < turn ? -256 : k2 > 512 + turn ? 256 : side[i]; // Heave turns them over one by one
    way[i] += (to - way[i]) >> 6;
    if (abs(to - way[i]) < 8) way[i] = to;
    zv[i] -= (z[i] >> 5) + (zv[i] >> 4);
    z[i] += zv[i];
    vx[i] += gx, vy[i] += gy;
    const go = root(vx[i] * vx[i] + vy[i] * vy[i]);
    if (go < PACE) vx[i] += vx[i] >> 6, vy[i] += vy[i] >> 6;
    else if (go > (PACE * 3) >> 1) vx[i] -= vx[i] >> 4, vy[i] -= vy[i] >> 4;
    x[i] += vx[i], y[i] += vy[i];
    const e = r[i] * 5; // two thirds of the way from its middle to its rim may leave the panel
    let hit = 0;
    if (x[i] < e && vx[i] < 0) hit = -vx[i], vx[i] = hit;
    if (x[i] > 262143 - e && vx[i] > 0) hit = vx[i], vx[i] = -hit;
    if (y[i] < e && vy[i] < 0) hit = Math.max(hit, -vy[i]), vy[i] = -vy[i];
    if (y[i] > 524287 - e && vy[i] > 0) hit = Math.max(hit, vy[i]), vy[i] = -vy[i];
    zv[i] += hit >> 8;
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = (((x[j] - x[i]) >> 8) * thin) >> 8, dy = (y[j] - y[i]) >> 8, near = ((r[i] + r[j]) * 176) >> 12; // 16ths of an LED
    if (abs(dx) >= near || abs(dy) >= near) continue;
    const d = root(dx * dx + dy * dy) + 1;
    if (d >= near) continue;
    const nx = ((dx * 256) / d) | 0, ny = ((dy * 256) / d) | 0, push = (near - d) * 40, meet = ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny) >> 8;
    x[i] -= (nx * push) >> 8, y[i] -= (ny * push) >> 8, x[j] += (nx * push) >> 8, y[j] += (ny * push) >> 8;
    if (meet >= 0) continue;
    vx[i] += (meet * nx) >> 8, vy[i] += (meet * ny) >> 8, vx[j] -= (meet * nx) >> 8, vy[j] -= (meet * ny) >> 8;
    zv[i] -= meet >> 7, zv[j] -= meet >> 7;
    if (s.rest > 0 || side[i] === side[j]) continue;
    side[i] = -side[i], side[j] = -side[j], s.rest = 300; // one that pushed up and one that hangs change places, not more than once in five seconds
  }
  // The net catches on a weight by the cell nearest its top, and hops to the next one when that is nearer.
  pose(s, k2, k3, k4);
  const { ca, sa, pitch } = s, hold = k2 > 512 && k4 < 128 ? ((k2 - 512) * (k4 > 0 ? 256 - k4 * 2 : 256)) >> 8 : 0;
  for (let i = 0; i < n; i++) {
    const px = (x[i] >> 4) - 8064, py = (y[i] >> 4) - 16256;
    const U = s.u + ((px * ca - py * sa) >> 12), V = s.v + ((px * sa + py * ca) >> 12);
    du[i] += (512 - (U & 1023) - du[i]) >> 2, dv[i] += (512 - (V & 1023) - dv[i]) >> 2;
    const a = (du[i] * ca + dv[i] * sa) >> 12, b = (dv[i] * ca - du[i] * sa) >> 12; // and back to 256ths of an LED
    ex[i] = (((((a * pitch) >> 10) * pitch) >> 10) * hold) >> 9, ey[i] = (((((b * pitch) >> 10) * pitch) >> 10) * hold) >> 9;
  }
}

// What hangs on the net. At each place in a quarter of a cell, how far it is from the middle, 1024ths of a cell; and by the height of the net, how
// wide a moon is there and how full. ZOOM is how much a cell is magnified. To the left Weave draws the moons out sideways until they run together.
function weave(s, k1, k2, k4) {
  const full = k4 > 0 ? k4 >> 1 : 0; // moons round a sun show more of their face
  if (s.was[0] === k1 && s.was[1] === k2 && s.was[2] === full) return;
  const wide = k1 < 0 ? 256 + k1 : 256;
  if (s.was[0] !== k1) for (let j = 0, i = 0; j < 64; j++) for (let e = 0; e < 64; e++, i++) {
    const a = ((508 - e * 8) * wide) >> 8, b = 508 - j * 8;
    s.FAR[i] = root(a * a + b * b);
  }
  s.was[0] = k1, s.was[1] = k2, s.was[2] = full;
  const high = top(k2), low = deep(k2), thin = (k1 < 0 ? Math.min(70, -130 - ((k1 * 400) >> 8)) : -130) + full;
  for (let i = 0; i <= 256; i++) {
    const h = i * 2 - 256, a = abs(h);
    s.RAD[i] = mix(325, h > 0 ? 405 - ((Math.max(0, k2 - 512) * 50) >> 9) : 300, a);
    s.PHASE[i] = Math.min(256, mix(thin, 280, i) + (k1 > 0 ? k1 * 2 : 0)); // from a thin crescent to a full moon; a ring is always whole
    s.DUSK[i] = Math.floor(65536 / Math.min(200, (s.RAD[i] * (256 + s.PHASE[i])) >> 9)); // how fast its light fades toward the dark side, as on a ball
    s.ZOOM[i] = Math.floor(65536 / (h > 0 ? 256 - ((high * a * 230) >> 16) : 256 + ((low * a * 230) >> 16))); // how much wider a cell is there, Q8
  }
}
const top = (k2) => (k2 < 512 ? 120 : 120 + (((k2 - 512) * 60) >> 9)); // how hard a swell magnifies, Q8
const deep = (k2) => (k2 < 512 ? 150 - ((k2 * 20) >> 9) : 130); // and how hard a hole crowds

const cellOf = (u, turn) => (turn ? ((u >> 10) + 36) % 12 : (u >> 10) & 31); // which column of moons

// Where on the net each node looks: a weight draws the net to its middle or pushes it away, and where two reach one node they share it.
function lay(s, k2, k4) {
  const { U, V, HI, LI, ALL, SUM, PART, x, y, r, way, z, ex, ey } = s;
  U.fill(0), V.fill(0), HI.fill(0), LI.fill(0), ALL.fill(0);
  const high = top(k2), low = deep(k2), thin = k4 < 0 ? 256 + k4 : 256;
  for (let w = 0; w < MOST; w++) {
    const R = r[w] >> 4;
    if (R < 32) continue;
    const mx = x[w] >> 8, my = y[w] >> 8, R2 = R * R, inv = Math.floor(1073741824 / R2), force = clip((way[w] * (256 + (z[w] >> 4) + (s.kick >> 8))) >> 8, -330, 330);
    const gx = force > 0 ? (ex[w] * thin) >> 8 : 0, gy = force > 0 ? ey[w] : 0;
    const m = force > 0 ? Math.min(236, (force * high) >> 8) : (force * low) >> 8, lamp = ((force * 300) / R) | 0;
    const j0 = Math.max(0, (my - R + 31) >> 5), j1 = Math.min(NY - 1, (my + R) >> 5);
    const half = thin < 24 ? 4096 : Math.floor((R * 256) / thin), i0 = Math.max(0, (mx - half + 31) >> 5), i1 = Math.min(NX - 1, (mx + half) >> 5);
    for (let j = j0; j <= j1; j++) {
      const dy = j * 32 - my, dy2 = dy * dy;
      for (let i = i0, n = j * NX + i0; i <= i1; i++, n++) {
        const dx = ((i * 32 - mx) * thin) >> 8, d = dx * dx + dy2;
        if (d >= R2) continue;
        const q = (d * inv) >>> 20, f = SWELL[q], p = (f * m) >> 8;
        U[n] += ((dx * p) >> 8) - ((gx * f) >> 12), V[n] += ((dy * p) >> 8) - ((gy * f) >> 12); // 256ths of an LED
        HI[n] += (f * force) >> 12, ALL[n] += f >> 4;
        LI[n] += (((dx + dy) * f) >> 12) * lamp;
      }
    }
  }
  const tide = k2 < 512 ? ((k2 * 42) >> 9) - 90 : (((k2 - 512) * 170) >> 9) - 48, { ca, sa, ph, turn, mid, fine } = s, far0 = turn ? log2(Math.max(16384, mid) >> fine) * 2 : 0, p0 = ph[6] >>> 16, p1 = ph[7] >>> 16;
  const wave = (i, j) => sin(i * 500 + j * 700 + p0) * 140 + sin(i * 250 - j * 1400 + p1) * 150;
  SUM.fill(0), PART.fill(0);
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0, far = wave(0, j), at = 0, by = 0; i < NX; i++, n++, at += by) {
    if (!(i & 7)) at = far, far = wave(i + 8, j), by = (far - at) >> 3; // worked out at every eighth node
    let u = U[n], v = V[n], h = HI[n];
    if (ALL[n] > 256) {
      const share = Math.floor(65536 / ALL[n]);
      u = (u * share) >> 16, v = (v * share) >> 16, h = (h * share) >> 16;
    }
    u = i * 512 - 8064 - u, v = j * 512 - 16256 - v;
    if (turn && !((i | j) & 1)) { // round a middle: worked out at every second node
      const X = u >> fine, Y = (mid - v) >> fine;
      U[n] = s.u + ((bearing(X, Y) * (turn >> 4)) >> 12), V[n] = s.v - ((((log2(Math.max(1, X * X + Y * Y)) - far0) >> 4) * ((turn * 113) >> 11)) >> 12);
    } else if (!turn) U[n] = s.u + ((u * ca - v * sa) >> 12), V[n] = s.v + ((u * sa + v * ca) >> 12);
    HI[n] = clip(h + tide + (at >> 14), -256, 256);
    LI[n] = (560 * clip(256 - (LI[n] >> 8), 130, 360)) >> 8; // 16ths of a step in COL
  }
  // the nodes between lie half way, and the net meets itself below its middle
  const halve = (n, a, b) => {
    const by = U[b] - U[a];
    U[n] = U[a] + ((by > 6144 ? by - 12288 : by < -6144 ? by + 12288 : by) >> 1), V[n] = (V[a] + V[b]) >> 1;
  };
  if (turn) {
    for (let j = 0; j < NY; j += 2) for (let i = 1, n = j * NX + 1; i < NX; i += 2, n += 2) halve(n, n - 1, n + 1);
    for (let j = 1; j < NY; j += 2) for (let i = 0, n = j * NX; i < NX; i++, n++) halve(n, n - NX, n + NX);
  }
  for (let n = 0; n < NODES; n++) {
    const c = ((V[n] >> 5) & 992) + cellOf(U[n], turn), w = Math.max(8, 700 - abs((U[n] & 1023) - 512) - abs((V[n] & 1023) - 512));
    SUM[c] += HI[n] * w, PART[c] += w;
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3] - 0.06, -256, 256)];
  if (first) for (let i = 0; i < 4; i++) s.k[i] = want[i];
  const tick = () => {
    for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 2;
    step(s);
  };
  if (first) for (let i = 0; i < 150; i++) tick();
  if (input && input.btnPressed && input.btnPressed[0]) s.over = 131072 - s.over;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, tick();
}

export function draw(display, params) {
  const s = params.st, { U, V, HI, LI, FAR, RAD, PHASE, DUSK, ZOOM, EDGE, SUM, PART, turn } = s;
  const k = (i) => (s.k[i] + 128) >> 8, k1 = k(0), k4 = k(3);
  weave(s, k1, k(1), k4);
  lay(s, k(1), k4);
  for (let c = 0; c < 1024; c++) if (PART[c]) SUM[c] = (Math.trunc(SUM[c] / PART[c]) + 256) >> 1; // and from here on it is where to look in the tables
  const lu = cos(s.lamp) >> 6, lv = sin(s.lamp) >> 6, sharp = ((s.pitch >> 4) * 15) >> 1, wide = k1 < 0 ? 256 + k1 : 256, hole = mix(-100, 170, k1), squeeze = Math.max(0, wide * 2 - 256); // moons that touch are lit as one
  for (let g = 0; g <= 256; g++) EDGE[g] = (Math.min(ZOOM[g], 290) * sharp) >> 6; // how sharp a rim is there, an LED wide
  for (let j = 0; j < 64; j++) for (let i = 0, n = j * NX; i < 32; i++, n++) {
    // four LEDs share their height and light, and look at the net each in its own place
    const sum = (F) => F[n] + F[n + 1] + F[n + NX] + F[n + NX + 1], h = sum(HI) >> 2, li = sum(LI) >> 2, row = (h + 264) >> 4;
    const near = (m) => (turn && U[m] - U[n] > 6144 ? U[m] - 12288 : turn && U[m] - U[n] < -6144 ? U[m] + 12288 : U[m]), b = near(n + 1), d = near(n + NX), e4 = near(n + NX + 1); // the net meets itself below its middle
    for (let q = 3; q >= 0; q--) {
      const y4 = q === 0 ? V[n] : q === 1 ? (V[n] + V[n + 1]) >> 1 : q === 2 ? (V[n] + V[n + NX]) >> 1 : sum(V) >> 2, x4 = q === 0 ? U[n] : q === 1 ? (U[n] + b) >> 1 : q === 2 ? (U[n] + d) >> 1 : (U[n] + b + d + e4) >> 2;
      const u = x4 & 1023, v = y4 & 1023, far = FAR[((v < 512 ? v : 1023 - v) >> 3) * 64 + ((u < 512 ? u : 1023 - u) >> 3)];
      const own = SUM[((y4 >> 5) & 992) + cellOf(x4, turn)], g = k1 < 0 ? mix((h + 256) >> 1, own, wide) : own, rad = RAD[g];
      const e = k1 > 0 ? Math.min(rad - far, far - ((rad * hole) >> 8)) : rad - far, open = ((e * EDGE[g]) >> 11) + 128;
      if (q === 3 && open < -350) break; // the last of the four is nearly two LEDs from its moon, so all four are night, and night is dark
      if (open <= 0) continue;
      // how far toward the light this place is, and how far to the side; the edge of the dark is half an ellipse
      const x = k1 < 0 ? ((u - 512) * squeeze) >> 8 : u - 512, y = v - 512, along = (x * lu + y * lv) >> 8, side = abs((y * lu - x * lv) >> 8);
      const edge = (((rad * PHASE[g]) >> 8) * CHORD[Math.min(64, (side * Math.floor(16384 / rad)) >> 8)]) >> 8, moon = PHASE[g] > 255 ? 256 : clip(((along + edge) * DUSK[g]) >> 8, 0, 256);
      if (moon === 0) continue;
      const lit = COL[row * 64 + clip((li + ((along * 440) >> 9) - ((far * far) >> 11)) >> 4, 0, 63)], t = (Math.min(256, open) * moon) >> 8, dim = (sh) => (((lit >> sh) & 255) * t) >> 8;
      display.setPixel(i * 2 + (q & 1), j * 2 + (q >> 1), dim(16), dim(8), dim(0));
    }
  }
  // the little sun in the middle of the rolled net, and the dark about it
  if (k4 <= 128) return;
  const size = (k4 - 128) * 14, rim = size * 2 + 128, top = 64 + ((256 - k4) >> 1);
  for (let y = Math.max(0, top - 15); y < Math.min(H, top + 15); y++) for (let x = 17; x < 47; x++) {
    const dx = x * 256 - 8064, dy = (y - 64) * 256 + 128 - s.mid, d = root(dx * dx + dy * dy);
    if (d > rim) continue;
    const c = COL[32 * 64 + clip(60 - (d >> 6), 0, 63)], t = clip(size - d + 128, 0, 256), dim = (sh) => (((c >> sh) & 255) * t) >> 8;
    display.setPixel(x, y, dim(16), dim(8), dim(0));
  }
}
