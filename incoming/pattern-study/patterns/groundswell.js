// ===== Patternflow pattern =====
// Title:   Groundswell
// Family:  geometry
// Fabric:  lattice
// Idea:    A net of round dots lies over heavy things that roll about beneath it. Where one passes the net swells and its dots open into bright lime discs; where one hangs from the net it sinks, and the dots crowd down a magenta hole. The weights knock into each other and off the walls, and the net jumps when they do.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 698; a lattice of dots drawn through the slope of a height field, the bulging grids of op art, over a small collision simulation
// Round:   698
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Heave=0..4, Herd=-1..1, Roll=-1..1
//
// Knob 1: Weave. What the net is made of. At -1 it is broad stripes, at 0 round dots, at 1 thin wire.
// Knob 2: Heave. Which way the weights push. At 0 they all hang from the net and it is full of holes; at 2 two push up and one hangs; at 4 they all push up so hard that each breaks the net into one great disc.
// Knob 3: Herd. How many weights there are. At -1 one, as wide as the panel, under a coarse net; at 0 three; at 1 a dozen small ones under a fine net.
// Knob 4: Roll. What shape they are. At -1 they are rollers that lie right across the panel; at 0 balls; at 1 hoops.
// Buttons: K1 tap snaps the net through: every swell drops into a hole and every hole springs up, and so it stays until the next tap.

const W = 64, H = 128;
const NX = 33, NY = 65, NODES = NX * NY; // the net is worked out at every second LED and read between
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 12; // weights
const SIGN = [256, -256, 256, -256, 256, 256, -256, 256, 256, -256, 256, -256];
const GIRTH = [250, 226, 236, 256, 212, 240, 220, 256, 230, 214, 246, 224]; // how big each is among its fellows, Q8
const RATE = [5200000, 6900000, 1500000, 2300000, 900000, 3100000, 1300000, 2100000]; // how fast each clock runs, 2^32 to a turn
const PACE = 1900; // how fast a weight likes to go, 4096ths of an LED a tick
// from dark to light: a stripe where the cloth stands high and where it hangs, and the cloth between stripes in the same two places
const UP = [0x281604, 0x643f10, 0xb08430, 0xf0cc7c, 0xffeebc], DOWN = [0x1e1e08, 0x4a4c18, 0x8c9038, 0xc8d078, 0xecf4bc];
const BEDUP = [0x031c16, 0x03201a, 0x04261e, 0x052c24, 0x06362a], BEDDOWN = [0x031c16, 0x04281e, 0x063c2c, 0x0a5a40, 0x107c56];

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
const FAR = new Int16Array(4096); // how far a place in a quarter of a cell is from the dot in its middle, 1024ths of a cell
for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) FAR[j * 64 + i] = root((508 - i * 8) * (508 - i * 8) + (508 - j * 8) * (508 - j * 8));
// the colour of a dot by the height of the net under it, 33 of them from the deepest hole to the top of a swell, and by its light, 64 levels
const dye = (down, up) => {
  const col = new Int32Array(33 * 64);
  for (let k = 0; k < 33; k++) for (let i = 0; i < 64; i++) {
    const g = i >> 4, f = i & 15, t = clip(128 + (k - 16) * 12, 0, 256);
    for (let s = 16; s >= 0; s -= 8) {
      const at = (P) => ((P[g] >> s) & 255) + (((((P[g + 1] >> s) & 255) - ((P[g] >> s) & 255)) * f) >> 4);
      col[k * 64 + i] |= mix(at(down), at(up), t) << s;
    }
  }
  return col;
};
const COL = dye(DOWN, UP), BED = dye(BEDDOWN, BEDUP);

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const weights = () => new Int32Array(MOST), nodes = () => new Int32Array(NODES);
  const s = {
    U: nodes(), V: nodes(), HI: nodes(), LI: nodes(), ALL: nodes(), // at each node: where on the net it is, how high, how lit, and how many weights reach it
    // the weights: place and speed in 4096ths of an LED, radius Q8, which way it pushes Q8, and the jump it is in after a knock
    x: weights(), y: weights(), vx: weights(), vy: weights(), r: weights(), side: weights(), way: weights(), z: weights(), zv: weights(), du: weights(), dv: weights(), ex: weights(), ey: weights(),
    SHEEN: new Int32Array(1024), LINE: new Int16Array(4096), RAD: new Int32Array(257), WIRE: new Int32Array(257), ZOOM: new Int32Array(257), LEVEL: new Int32Array(257), // what the net is made of
    PULL: new Int32Array(1025), SWELL: new Int32Array(1025), // a weight's own shape, by the square of the way out
    was: [999, 999, 999, 999], ph: new Uint32Array(8), k: new Int32Array(4), ca: 0, sa: 0, co: 0, si: 0, u: 0, pitch: 2432, rest: 0, over: 0, kick: 0, kv: 0, acc: 0, v: 0,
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

// How the net lies: it turns a little one way and the other, and slides along; under rollers it lies square to the panel.
function pose(s, k2, k3, k4) {
  const { ph } = s, thin = k4 < 0 ? 256 + k4 : 256, wide = ((k3 < 0 ? 3600 - k3 * 5 : 3600 - ((k3 * 500) >> 8)) * (k2 < 512 ? 176 + ((k2 * 80) >> 9) : 256 + (((k2 - 512) * 150) >> 9))) >> 8;
  s.pitch = Math.max(1100, wide - ((wide * (k4 > 0 ? k4 : 0) * 115) >> 16)); // a cell of the net, 256ths of an LED
  const a = (((sin(ph[2] >>> 16) * 6500 + sin(ph[3] >>> 16) * 3000) >> 14) * thin) >> 8, scale = Math.floor(67108864 / s.pitch);
  s.ca = (cos(a) * scale) >> 18, s.sa = (sin(a) * scale) >> 18; // 1024ths of a cell to 256 LEDs / 4096
  s.co = cos(a) >> 6, s.si = sin(a) >> 6;
  s.u = (((sin(ph[4] >>> 16) * 3000) >> 14) * thin) >> 8;
  s.v = (s.v + 14) & 0xffffff;
}

function step(s) {
  const { ph, k, x, y, vx, vy, r, side, way, z, zv, du, dv, ex, ey } = s, k2 = k[1] >> 8, k3 = k[2] >> 8, k4 = k[3] >> 8, n = herd(k3), round = reach(n) - ((reach(n) * (k4 > 0 ? k4 : 0) * 100) >> 16), size = round + ((round * (k2 > 512 ? k2 - 512 : 0)) >> 11);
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
    const dx = (((x[j] - x[i]) >> 8) * thin) >> 8, dy = (y[j] - y[i]) >> 8, near = ((r[i] + r[j]) * (176 + (k4 > 0 ? k4 >> 2 : 0))) >> 12; // 16ths of an LED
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
  // The net catches on a weight by the dot nearest its top, and hops to the next one when that is nearer.
  pose(s, k2, k3, k4);
  const { ca, sa, pitch } = s, hold = k2 > 512 ? k2 - 512 : 0;
  for (let i = 0; i < n; i++) {
    const px = (x[i] >> 4) - 8064, py = (y[i] >> 4) - 16256;
    const U = s.u + ((px * ca - py * sa) >> 12), V = s.v + ((px * sa + py * ca) >> 12);
    du[i] += (512 - (U & 1023) - du[i]) >> 2, dv[i] += (512 - (V & 1023) - dv[i]) >> 2;
    const a = (du[i] * ca + dv[i] * sa) >> 12, b = (dv[i] * ca - du[i] * sa) >> 12; // and back to 256ths of an LED
    ex[i] = (((((a * pitch) >> 10) * pitch) >> 10) * hold) >> 9, ey[i] = (((((b * pitch) >> 10) * pitch) >> 10) * hold) >> 9;
  }
}

// What the net is made of. At each place in a quarter of a cell, how far it is from the dot in the middle and how far inside a line through
// the dots, 1024ths of a cell, and by the height of the net how much wider a dot and a line are there. Weave draws the dots in and the lines out.
function weave(s, k1, k2) {
  if (s.was[0] === k1 && s.was[1] === k2) return;
  // half as wide as a line: along the cloth, the second one that lies between two of those, and across; and half as wide as a tile
  const back = -k1, u = back > 0 ? Math.min(256, 512 - back * 2) : 0, w = Math.max(0, 256 - back * 2);
  const along = mix(mix(140, 54, u), -200, w), across = mix(mix(-200, 54, u), -200, w), between = 140 - ((u * u * 340) >> 16), tile = mix(200, 462, k1);
  if (s.was[0] !== k1) for (let j = 0, i = 0; j < 64; j++) for (let e = 0; e < 64; e++, i++) {
    const a = 508 - e * 8, b = 508 - j * 8;
    s.LINE[i] = k1 < 0 ? Math.max(along - b, between - (512 - b), across - a) : tile - Math.max(a, b);
  }
  s.was[0] = k1, s.was[1] = k2;
  const high = top(k2), low = deep(k2);
  for (let i = 0; i <= 256; i++) {
    const h = i * 2 - 256, a = abs(h);
    s.RAD[i] = k1 < 0 ? mix(mix(-200, mix(120, h > 0 ? 300 : 230, a), u), mix(340, h > 0 ? 480 : 400, a), w) : mix(340, h > 0 ? 480 : 400, a);
    s.WIRE[i] = k1 < 0 ? (a * (u - w)) >> 11 : 0;
    s.ZOOM[i] = Math.floor(65536 / (h > 0 ? 256 - ((high * a * 230) >> 16) : 256 + ((low * a * 230) >> 16))); // how much wider a cell is there, Q8
    s.LEVEL[i] = 36 + ((a * (a + 40) * 16) >> 16);
  }
}
// A weight's own shape: how high the net stands over it, and how far the net is drawn to it, both by the square of the way out. A ball, or a hoop.
function mould(s, k4) {
  const ring = Math.max(0, k4);
  if (s.was[3] === ring) return;
  s.was[3] = ring;
  const crest = ring * 2; // where it stands highest: the middle of a ball, half way out in a hoop
  for (let q = 0; q <= 1024; q++) {
    const o = 1024 - q, ball = (o * o) >> 8, t = (q * o) >> 8, hoop = -(((((t * 12) / 5) | 0) * (1024 - 2 * q)) >> 10);
    const g = q < crest ? (crest - q) * 2 : (((q - crest) * 1024) / (1024 - crest)) | 0, near = 1024 - g, far = 1024 - ((g * g) >> 10);
    s.PULL[q] = mix(ball, hoop, ring);
    s.SWELL[q] = q < crest ? (far * far) >> 8 : mix((near * near) >> 8, (far * far) >> 8, ring);
  }
}

const top = (k2) => (k2 < 512 ? 190 : 190 + (((k2 - 512) * 44) >> 9)); // how hard a swell magnifies, Q8
const deep = (k2) => (k2 < 512 ? 150 + ((k2 * 60) >> 9) : 210); // and how hard a hole crowds

// Where on the net each node looks: a weight draws the net to its middle or pushes it away, and where two reach one node they share it.
function lay(s, k2, k4) {
  const { U, V, HI, LI, ALL, x, y, r, way, z, ex, ey, PULL, SWELL } = s;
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
        const q = (d * inv) >>> 20, p = (PULL[q] * m) >> 8, f = SWELL[q];
        U[n] += ((dx * p) >> 8) - ((gx * PULL[q]) >> 12), V[n] += ((dy * p) >> 8) - ((gy * PULL[q]) >> 12); // 256ths of an LED
        HI[n] += (f * force) >> 12, ALL[n] += f >> 4;
        LI[n] += (((dx + dy) * PULL[q]) >> 12) * lamp;
      }
    }
  }
  const tide = k2 < 512 ? ((k2 * 60) >> 9) - 108 : (((k2 - 512) * 150) >> 9) - 48, { ca, sa, ph } = s, p0 = ph[6] >>> 16, p1 = ph[7] >>> 16;
  const wave = (i, j) => sin(i * 500 + j * 700 + p0) * 120 + sin(i * 250 - j * 1400 + p1) * 130;
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0, far = wave(0, j), at = 0, by = 0; i < NX; i++, n++, at += by) {
    if (!(i & 7)) at = far, far = wave(i + 8, j), by = (far - at) >> 3; // worked out at every eighth node
    let u = U[n], v = V[n], h = HI[n];
    if (ALL[n] > 256) {
      const share = Math.floor(65536 / ALL[n]);
      u = (u * share) >> 16, v = (v * share) >> 16, h = (h * share) >> 16;
    }
    u = i * 512 - 8064 - u, v = j * 512 - 16256 - v;
    U[n] = s.u + ((u * ca - v * sa) >> 12), V[n] = s.v + ((u * sa + v * ca) >> 12);
    HI[n] = clip(h + tide + (at >> 14), -256, 256);
    LI[n] = (s.LEVEL[(HI[n] + 256) >> 1] * clip(256 - (LI[n] >> 8), 130, 360)) >> 4; // 16ths of a step in COL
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
  const s = params.st, { U, V, HI, LI, LINE, RAD, WIRE, ZOOM, SHEEN } = s;
  const k = (i) => (s.k[i] + 128) >> 8;
  weave(s, k(0), k(1));
  mould(s, k(3));
  lay(s, k(1), k(3));
  // a dot is lit from the top left, as a pearl is; a stripe is not
  const cell = s.pitch >> 4, dot = Math.min(256, 256 + k(0)), lx = ((s.co - s.si) * dot) >> 11, ly = ((s.co + s.si) * dot) >> 11, sharp = cell * (3 + ((dot * 3) >> 8)), round = !k(0); // a pearl has a sharper rim than a stripe
  if (dot) for (let j = 0, n = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    const far = FAR[((j < 16 ? j : 31 - j) * 64 + (i < 16 ? i : 31 - i)) * 4 + 130]; // from the middle of a pearl to the middle of this place
    SHEEN[n++] = Math.max(-290, -(((i * 32 - 496) * lx + (j * 32 - 496) * ly) * 5 >> 8) - ((Math.max(0, far - 170) * dot * 5) >> 10));
  }
  for (let j = 0; j < 64; j++) for (let i = 0, n = j * NX; i < 32; i++, n++) {
    // four LEDs share their height and light, and look at the net each in its own place
    const sum = (F) => F[n] + F[n + 1] + F[n + NX] + F[n + NX + 1], h = sum(HI) >> 2, li = sum(LI) >> 2, g = (h + 256) >> 1, row = ((h + 264) >> 4) * 64;
    const rad = RAD[g], wire = WIRE[g], zoom = (ZOOM[g] * sharp) >> 6, b = BED[row + clip(li >> 4, 0, 63)];
    for (let q = 0; q < 4; q++) {
      const at = (F) => (q === 0 ? F[n] : q === 1 ? (F[n] + F[n + 1]) >> 1 : q === 2 ? (F[n] + F[n + NX]) >> 1 : sum(F) >> 2);
      const u = at(U) & 1023, v = at(V) & 1023, o = ((v < 512 ? v : 1023 - v) >> 3) * 64 + ((u < 512 ? u : 1023 - u) >> 3);
      const e = round ? rad - FAR[o] : Math.max(rad - FAR[o], LINE[o] + wire), cover = clip(((e * zoom) >> 11) + 110, 0, 256);
      const c = COL[row + clip((li + (dot ? SHEEN[(v >> 5) * 32 + (u >> 5)] : 0)) >> 4, 0, 63)];
      const over = (sh) => (((c >> sh) & 255) * cover + ((b >> sh) & 255) * (256 - cover)) >> 8;
      display.setPixel(i * 2 + (q & 1), j * 2 + (q >> 1), over(16), over(8), over(0));
    }
  }
}
