// ===== Patternflow pattern =====
// Title:   In a New Light
// Family:  light
// Fabric:  beams
// Idea:    Square beams roll over slowly in the dark between two lamps, a gold one on the left and a violet one on the right. One beam is far bigger than the rest. A face turns gold as it comes round to the one lamp, goes dark, and comes up violet on the other side.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Lambert's cosine law on the flat faces of a square prism, two lamps of one colour each, painted front to back. Pattern round 729
// Round:   729
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Beams=1..3, Width=-1..1, Hue=0..1
// Buttons: K1 tap wrings the beams. They twist up like a cloth and come undone over a few seconds, each on another side.
// Knob 1: Tilt. How the beams lie, from all of them standing side by side, through crossing one another, to all of them lying flat.
// Knob 2: Beams. How many beams there are, from the big one alone to five.
// Knob 3: Width. How thick the beams are, from thin rods to slabs that fill the panel.
// Knob 4: Hue. The colours of the two lamps, which move together: gold with violet, coral with blue, rose with azure, pink with teal, and at the far end orchid with emerald.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // a tick is in microseconds, 30 a second
const MANY = 5, LONG = 304, EACH = 10; // how many beams at most, how many places along one, two to an LED, and what is kept for each place
const PART = 8, PARTS = LONG / PART + 1; // the light is worked out at every eighth of those places
const NEAR = 1024, SHADE = 128; // levels of light either way, and how far the shadow beside a beam reaches, in eighths of an LED
const BEAMS = [ // for each beam its middle, across and down in 16ths of an LED, and its slant in 4096ths of a turn, when they all stand, at the opening, and when they all lie; then half its two thicknesses in 256ths of an LED, which way it twists, which side it comes in from, and how much of the light it gets, 256ths
  [[528, 1000, 990], [540, 1000, 742], [512, 920, 170], 2944, 2944, 1, 0, 256],
  [[130, 1200, 1050], [420, 1440, 1648], [512, 1560, 1930], 2050, 2300, -1, -1, 384],
  [[880, 700, 1000], [600, 440, 150], [512, 330, -60], 2300, 1900, 1, 1, 384],
  [[740, 1024, 1070], [600, 900, 1300], [512, 1240, 2130], 1250, 1450, -1, 1, 384],
  [[330, 1024, 1000], [380, 1720, 220], [512, 1900, 80], 1800, 1500, 1, -1, 480],
];
const ORDER = [3, 0, 1, 2, 4]; // from the front to the back
const ROLL = [6172000, -7360000, 5460000, -8300000, 7000000]; // how fast each beam rolls, 4294967296ths of a turn in a tick
const FLOW = [2961000, 3872000, 2506000, 3417000, 3190000, 2050000, 2710000, 2330000, 3010000, 2620000, 4555000, 3872000, 3645000, 3417000]; // and the rest: the sway of each beam, its drift up and down, the two lamps across and up and down
const HOT = [ // what the left lamp does to a face, from the dark to full light, for five hues
  [0x000000, 0x4c160e, 0x90391f, 0xcc7a35, 0xe9c56e], // gold
  [0x000000, 0x4a0c16, 0x8f282a, 0xc75b45, 0xe1a17a], // coral
  [0x000000, 0x420c27, 0x84224e, 0xc44d77, 0xdf90a6], // rose
  [0x000000, 0x2e0e47, 0x612689, 0x9951c3, 0xc690de], // orchid
  [0x000000, 0x0c0f48, 0x1c3587, 0x2e64bd, 0x66a4d7], // sky
];
const COLD = [ // and the right one
  [0x000000, 0x210f4b, 0x431e86, 0x6f3ebc, 0x9d76d3], // violet
  [0x000000, 0x0f104e, 0x22338c, 0x3659be, 0x7196d5], // blue
  [0x000000, 0x0c2539, 0x1b576f, 0x2c9299, 0x69d3c2], // teal
  [0x000000, 0x0c2a20, 0x1d6547, 0x339f62, 0x7ed98a], // emerald
  [0x000000, 0x142a0c, 0x34661e, 0x6da534, 0xc6df69], // leaf
];
const LIFT = 380, POOL = 6400, GAIN = 640; // how far the lamps stand off the beams, 16ths of an LED, how far their light carries, and how strong it is
const QUARTER = 1073741824, LOW = [-256, 256, -256, 0]; // a quarter of a turn, and where the knobs begin, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(4096); // Q12, Bhaskara's rational sine
for (let i = 0; i < 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; }
const wave = (w) => { const i = w >>> 20, a = SIN[i]; return a + (((SIN[(i + 1) & 4095] - a) * ((w >>> 12) & 255)) >> 8); }; // the sine of so many 4294967296ths of a turn, between the places of the table
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const DIM = new Uint16Array(SHADE); // how much light is left behind a beam, by how far off its edge is, 256ths
for (let i = 0; i < SHADE; i++) { const u = i * 2; DIM[i] = 56 + ((200 * ((u * u * (768 - 2 * u)) >> 16)) >> 8); }
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), roll: new Uint32Array(MANY), way: new Uint32Array(14), push: ints(MANY), spin: ints(MANY), wring: 0, pull: 0, tap: 1000, n: 0, hue: -1000, at: new Int16Array(MANY * LONG * EACH), row: ints(MANY * 6), glow: ints(PARTS * 12), done: new Uint8Array(PARTS), colour: new Uint32Array(NEAR * 2) });

// The colours of the light, t 256ths of the way from hue c to the next: the left lamp's upwards from the middle, the right one's downwards.
function ramp(C, c, t) {
  for (let i = 0; i < NEAR; i++) {
    const v = Math.min(1023, Math.floor((i * i * 4) / (i * 2 + 80))), n = v >> 8, f = v & 255;
    for (let e = 0; e < 2; e++) {
      const A = (e ? COLD : HOT)[c], B = (e ? COLD : HOT)[c + 1];
      let o = 0;
      for (let b = 16; b >= 0; b -= 8) o = (o << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      C[e ? NEAR - i : NEAR + i] = o;
    }
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  if (s.tap < 1000) s.tap++;
  s.pull -= (s.pull + 31) >> 5, s.wring += (s.pull - s.wring) >> 3; // a tap wrings them
  for (let i = 0; i < MANY; i++) {
    if (s.tap === 1 + i * 5) s.push[i] = 300; // a tap gets to one beam after another
    s.push[i] -= (s.push[i] + 15) >> 4, s.spin[i] += (s.push[i] - s.spin[i]) >> 2;
    s.roll[i] += ROLL[i] + s.spin[i] * (i & 1 ? -262144 : 262144);
  }
  for (let i = 0; i < 14; i++) s.way[i] += FLOW[i];
}
// The light on a place that faces (nx, ny, nz): the left lamp's less the right one's. Places are in 16ths of an LED, and 1024 is a full light.
function light(L, x, y, z, nx, ny, nz) {
  let v = 0;
  for (let e = 0; e < 2; e++) {
    const X = L[e * 2] - x, Y = L[e * 2 + 1] - y, Z = LIFT - z, on = X * nx + Y * ny + Z * nz;
    if (on <= 0) continue;
    const d2 = X * X + Y * Y + Z * Z, q = Math.floor(on / Math.max(1, root(d2))), l = ((((q * Math.floor((POOL * 1024) / (POOL + (d2 >> 6)))) >> 10) * GAIN) >> 10);
    v += e ? -l : l;
  }
  return v;
}
// Each beam, laid out along its length: where its two edges and the ridge between its two faces are, and the light across each face.
function place(s) {
  const { k, way, at, row, glow, done } = s, lie = k[0], count = k[1] * 2 - 256, wide = k[2] < 0 ? mix(256, 100, -k[2]) : mix(256, 400, k[2]);
  const twist = 900 + s.wring; // 1048576ths of a turn for each place
  const L = ints(4); // the lamps, which go up and down beside the big beam, one on either side
  s.n = Math.min(MANY, (count + 255) >> 8);
  for (let i = 0; i < s.n; i++) {
    const [stand, open, down, ha, hb, sign, side, m] = BEAMS[i], to = lie < 0 ? stand : down, t = lie < 0 ? -lie : lie;
    const bx = mix(open[0], to[0], t), by = mix(open[1], to[1], t), g = (mix(open[2], to[2], t) * 1048576 + wave(way[i]) * mix(180, 90, t) * 256) >>> 0, ca = wave((g + QUARTER) >>> 0), sa = wave(g);
    const here = i ? clip(count - i * 256, 0, 256) : 256, off = side * (256 - here) * 5; // a beam that is only partly there is on its way in from the side
    const px = bx - ((sa * off) >> 12), py = by + ((wave(way[5 + i]) * 190) >> 12) + ((ca * off) >> 12), girth = i ? wide : (wide * (k[1] < 512 ? mix(340, 256, k[1] - 256) : mix(256, 210, k[1] - 512))) >> 8, a = (ha * girth) >> 8, b = (hb * girth) >> 8;
    if (!i) for (let e = 0; e < 2; e++) {
      const l = (((e ? 1 : -1) * 440 + ((wave(way[10 + e]) * 320) >> 12)) * (2048 + (Math.abs(sa) >> 1))) >> 12, u = (e ? -1 : 1) * 380 + ((wave(way[12 + e]) * 130) >> 12);
      L[e * 2] = px + ((ca * l - sa * u) >> 12), L[e * 2 + 1] = py + ((sa * l + ca * u) >> 12);
    }
    // The place along the beam nearest its beginning that is still on the panel, 16ths of an LED.
    const s0 = ((Math.min(0, ca * 1008) + Math.min(0, sa * 2032) - ca * px - sa * py) >> 12) - 8, s1 = ((Math.max(0, ca * 1008) + Math.max(0, sa * 2032) - ca * px - sa * py) >> 12) + 8, n = Math.min(LONG, ((s1 - s0) >> 3) + 1);
    const start = (s.roll[i] + s0 * sign * twist * 512) >>> 0, turn = sign * twist * 4096;
    row[i * 6] = ca, row[i * 6 + 1] = sa, row[i * 6 + 2] = -(ca * px + sa * py) - s0 * 4096, row[i * 6 + 3] = sa * px - ca * py, row[i * 6 + 4] = n;
    done.fill(0);
    for (let j = 0; j < n; j++) {
      const w = (start + j * turn) >>> 0, q = w >>> 30, r = (w & (QUARTER - 1)) >>> 0, S = wave(r), C = wave(r + QUARTER), h0 = q & 1 ? b : a, h1 = q & 1 ? a : b, m0 = (h0 * S) >> 12, m1 = (h1 * C) >> 12, U = m0 + m1, R = m0 - m1, o = (i * LONG + j) * EACH;
      at[o] = U, at[o + 1] = R, at[o + 2] = Math.min(32767, Math.floor(2097152 / Math.max(1, U - R))), at[o + 3] = Math.min(32767, Math.floor(2097152 / Math.max(1, R + U)));
      const c = Math.floor(j / PART), z0 = (j & (PART - 1)) * (256 / PART);
      for (let e = 0; e < 2; e++) {
        const f = (4 - q - e) & 3; // the same face has the same number all along the beam
        for (let p = c; p < c + 2; p++) if (!(done[p] & (1 << f))) {
          done[p] |= 1 << f;
          const z = (start + p * PART * turn + f * QUARTER) >>> 0, N = wave(z), M = wave((z + QUARTER) >>> 0), hn = f & 1 ? b : a, ht = f & 1 ? a : b, l = s0 + p * PART * 8, cx = px + ((ca * l) >> 12), cy = py + ((sa * l) >> 12), nx = (-sa * N) >> 12, ny = (ca * N) >> 12;
          let v = 0, mid = 0;
          for (let h = -1; h < 2; h++) {
            const u = (hn * N + h * ht * M) >> 16, y = light(L, cx - ((sa * u) >> 12), cy + ((ca * u) >> 12), (hn * M - h * ht * N) >> 16, nx, ny, M), O = (p * 4 + f) * 3;
            if (h < 0) v = y; else if (!h) mid = y; else { glow[O] = (v * m) >> 8, glow[O + 1] = ((4 * mid - 3 * v - y) * m) >> 8, glow[O + 2] = ((v + y - 2 * mid) * m) >> 7; }
          }
        }
        const O = (c * 4 + f) * 3;
        for (let h = 0; h < 3; h++) at[o + 4 + e * 3 + h] = mix(glow[O + h], glow[O + 12 + h], z0);
      }
    }
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], i === 1 ? 768 : 256);
  let moved = s.first;
  if (s.first) {
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.first = 0, s.k.set(s.want);
    for (let i = 0; i < 14; i++) s.way[i] = hash(seed + i);
    for (let i = 0; i < MANY; i++) s.roll[i] = hash(seed + 14 + i);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 0, s.pull = 6400;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s), moved = 1;
  if (moved) place(s);
}
export function draw(display, params) {
  const s = params.st, { k, at, row, colour, n } = s;
  if (s.hue !== k[3]) { s.hue = k[3]; const t = Math.min(1023, k[3] * 4); ramp(colour, t >> 8, t & 255); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let left = 256, lamp = 256, r = 0, g = 0, b = 0;
    for (let e = 0; e < MANY; e++) { // from the front beam to the back one
      const i = ORDER[e];
      if (i >= n) continue;
      const q = i * 6, u = (y * row[q] - x * row[q + 1]) * 16 + row[q + 3] >> 8, j = (x * row[q] + y * row[q + 1]) * 16 + row[q + 2] >> 15; // across it in 256ths of an LED, and along it
      if (j < 0 || j >= row[q + 4]) continue;
      const o = (i * LONG + j) * EACH, U = at[o], away = (u < 0 ? -u : u) - U;
      if (away < 128) { // on it
        const R = at[o + 1], in0 = clip(u - R + 128, 0, 256), cover = Math.min(256, 128 - away);
        for (let e = 0; e < 2; e++) {
          const part = e ? 256 - in0 : in0;
          if (!part) continue;
          const t = clip(((e ? u + U : u - R) * at[o + 2 + e]) >> 11, 0, 1024), O = o + 4 + e * 3, v = at[O] + ((t * (at[O + 1] + ((t * at[O + 2]) >> 10))) >> 10);
          const c = colour[NEAR + clip((v * lamp) >> 9, 1 - NEAR, NEAR - 1)], m = (((part * cover) >> 8) * left) >> 8;
          r += ((c >> 16) & 255) * m, g += ((c >> 8) & 255) * m, b += (c & 255) * m;
        }
        if (cover === 256) break;
        left = (left * (256 - cover)) >> 8;
      }
      if (away < SHADE * 32) lamp = (lamp * DIM[Math.max(0, away) >> 5]) >> 8;
    }
    r >>= 8, g >>= 8, b >>= 8;
    if ((r | g | b) & 0xf0) display.setPixel(x, y, r, g, b); // under 16 the panel shows nothing
  }
}
