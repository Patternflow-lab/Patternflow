// ===== Patternflow pattern =====
// Title:   In a New Light
// Family:  light
// Fabric:  beams
// Idea:    One big beam lies on a slant in the dark between two slender violet ones and rolls over slowly. A gold lamp lights it from below and a violet one from above, so a side comes round into gold, goes dark, and comes up violet. Only the big one ever gets the gold.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Lambert's cosine law on the bulging sides of a square beam, two long lamps of one colour each, painted front to back. Pattern round 729
// Round:   729
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Beams=1..3, Width=-1..1, Hue=0..1
// Buttons: K1 tap wrings the beams. They twist up like a cloth, one after another, and come undone over a few seconds with another side to the light.
// Knob 1: Tilt. How the beams lie, from standing side by side, through a slant, to lying one above another.
// Knob 2: Beams. How many beams there are, from the big one alone to five, and the big one gets slimmer as the others come in.
// Knob 3: Width. How thick the beams are, from thin rods to slabs that nearly fill the panel.
// Knob 4: Hue. The colours of the two lamps, which move together: gold with violet, coral with indigo, rose with blue, orchid with azure, and at the far end violet with aqua.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // a tick is in microseconds, 30 a second
const MANY = 5, LONG = 152, EACH = 10; // how many beams at most, how many places along one, an LED each, and what is kept for each place
const PART = 16, PARTS = ((LONG / PART) | 0) + 2; // the light is worked out at every sixteenth of those places
const NEAR = 1024, SHADE = 32; // levels of light either way, and how far the shadow beside a beam reaches, in eighths of an LED
const BEAMS = [ // from the front to the back, for each beam its middle, across and down in 16ths of an LED, and its slant in 4096ths of a turn, when they all stand, at the opening, and when they all lie; then half its two thicknesses in 256ths of an LED, which way it twists, which side it comes in from, and how much of the light it gets, 256ths
  [[0, 1180], [0, 640], [0, 150], 4700, 4300, 1, 0, 235],
  [[-430, 24], [-700, -10], [-600, 28], 1250, 1100, -1, -1, 250],
  [[430, -28], [700, 12], [600, -32], 1100, 1250, 1, 1, 250],
  [[-600, 36], [-1050, -17], [-920, 46], 1250, 1150, 1, -1, 270],
  [[600, -40], [1050, 20], [920, -50], 1150, 1250, -1, 1, 270],
];
const ROLL = [4320000, -5152000, 3822000, -5810000, 4900000]; // how fast each beam rolls, 4294967296ths of a turn in a tick
const FLOW = [2073000, 2710000, 1754000, 2392000, 2233000, 1435000, 1897000, 1631000, 2107000, 1834000, 3188000, 2710000, 2552000, 2392000]; // and the rest: the sway of each beam, its drift up and down, the two lamps across and up and down
const HOT = [ // what the lower lamp does to a face, from the dark to full light, for five hues
  [0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c],
  [0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c],
  [0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c],
  [0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c],
  [0x000000, 0x692410, 0xcf6d28, 0xf3b950, 0xfae79c],
];
const COLD = [ // and the upper one
  [0x000000, 0x2a0e62, 0x471e94, 0x6b37c1, 0xa476eb],
  [0x000000, 0x2a0e62, 0x471e94, 0x6b37c1, 0xa476eb],
  [0x000000, 0x2a0e62, 0x471e94, 0x6b37c1, 0xa476eb],
  [0x000000, 0x2a0e62, 0x471e94, 0x6b37c1, 0xa476eb],
  [0x000000, 0x2a0e62, 0x471e94, 0x6b37c1, 0xa476eb],
];
const SWAY = 180, FRONT = 300;
const COLDER = 150;
const LIFT = 520, POOL = 23000, ROUND = 536870912; // how far the lamps stand off the beams, 16ths of an LED, how far their light carries, and how far a face bulges to either side, 4294967296ths of a turn
const QUARTER = 1073741824, LOW = [-256, 256, -256, 0]; // a quarter of a turn, and where the knobs begin, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(4096); // Q12, Bhaskara's rational sine
for (let i = 0; i < 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; }
const wave = (w) => { const i = w >>> 20, a = SIN[i]; return a + (((SIN[(i + 1) & 4095] - a) * ((w >>> 12) & 255)) >> 8); }; // the sine of so many 4294967296ths of a turn, between the places of the table
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ROOT = new Uint16Array(257); // 256 times the square root of a number under 257
for (let i = 0; i < 257; i++) ROOT[i] = root(i << 16);
const far = (v) => { const s = ((31 - Math.clz32(v)) >> 1) * 2 - 6, i = v >> s, a = ROOT[i]; return ((a + (((ROOT[i + 1] - a) * ((v >> (s - 8)) & 255)) >> 8)) << (s >> 1)) >> 8; }; // the square root of 16384 and up
const part = (c, m) => ((((c & 0xff00ff) * m) >>> 8) & 0xff00ff) + ((((c & 0xff00) * m) >>> 8) & 0xff00); // m 256ths of a colour
const DIM = new Uint16Array(SHADE); // how much light is left behind a beam, by how far off its edge is, 256ths
for (let i = 0; i < SHADE; i++) { const u = i * 8; DIM[i] = 56 + ((200 * ((u * u * (768 - 2 * u)) >> 16)) >> 8); }
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), roll: new Uint32Array(MANY), way: new Uint32Array(14), push: ints(MANY), spin: ints(MANY), wring: 0, pull: 0, tap: 1000, n: 0, hue: -1000, at: new Int16Array(MANY * LONG * EACH), row: ints(MANY * 4), line: new Uint32Array(W), left: ints(W), lamp: ints(W), lamps: ints(7), three: ints(3), glow: ints(PARTS * 12), done: new Uint8Array(PARTS), colour: new Uint32Array(NEAR * 2) });

// The colours of the light, t 256ths of the way from hue c to the next: the left lamp's upwards from the middle, the right one's downwards.
function ramp(C, c, t) {
  for (let i = 0; i < NEAR; i++) {
    const u = Math.floor((i * i * 4) / (i * 2 + 80)), v = u < 720 ? u : 720 + Math.floor((303 * (u - 720)) / (u - 417)), n = v >> 8, f = v & 255; // a soft knee, so that the middle of a pool of light has no rim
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
// The lamps are long ones that lie along the big beam, so what is far off along it (away) counts for half. The slender beams get the upper one alone (from).
function light(L, from, x, y, z, nx, ny, nz) {
  let v = 0;
  for (let e = from; e < 2; e++) {
    const X = L[e * 2] - x, Y = L[e * 2 + 1] - y, Z = L[4] - z, on = X * nx + Y * ny + Z * nz;
    if (on <= 0) continue;
    const away = (X * L[5] + Y * L[6]) >> 12, d2 = Math.max(16384, X * X + Y * Y + Z * Z - ((away * away) >> 1)), l = Math.floor(on / ((far(d2) * (POOL + (d2 >> 6))) >> 13));
    v += e ? -(from ? l : (l * COLDER) >> 8) : l;
  }
  return v;
}
// The light across one face, which is turned to z and lies deep off the middle of the beam at (cx, cy): at one side, in the middle and at the other, and from those the curve through the three.
function shine(s, from, O, z, deep, half, cx, cy, ca, sa, most) {
  const { glow, lamps, three } = s, N = wave(z), M = wave((z + QUARTER) >>> 0);
  for (let h = -1; h < 2; h++) {
    const v = (z + h * ROUND) >>> 0, n = wave(v), u = (deep * N + h * half * M) >> 16;
    three[h + 1] = light(lamps, from, cx - ((sa * u) >> 12), cy + ((ca * u) >> 12), (deep * M - h * half * N) >> 16, (-sa * n) >> 12, (ca * n) >> 12, wave((v + QUARTER) >>> 0));
  }
  glow[O] = (three[0] * most) >> 8, glow[O + 1] = ((4 * three[1] - 3 * three[0] - three[2]) * most) >> 8, glow[O + 2] = ((three[0] + three[2] - 2 * three[1]) * most) >> 7;
}
// Each beam, laid out along its length: where its two edges and the ridge between its two faces are, and the light across each face.
function place(s) {
  const { k, way, at, row, glow, done, lamps } = s, lie = k[0], count = k[1] < 512 ? k[1] : k[1] * 3 - 1024, wide = k[2] < 0 ? mix(256, 90, -k[2]) : mix(256, 362, k[2]);
  const twist = 1800 + s.wring * 2; // 1048576ths of a turn for each place
  s.n = Math.min(MANY, (count + 255) >> 8);
  for (let i = 0; i < s.n; i++) {
    const [stand, open, down, ha, hb, sign, side, most] = BEAMS[i], to = lie < 0 ? stand : down, t = lie < 0 ? -lie : lie, m = lie < 0 ? mix(most, 220, t) : most;
    const g = (mix(BEAMS[0][1][1], BEAMS[0][lie < 0 ? 0 : 2][1], t) * 1048576 + wave(way[0]) * mix(SWAY, 90, t) * 256 + (i ? mix(open[1], to[1], t) * 1048576 + wave(way[i > 2 ? i - 2 : i]) * 70 * 256 : 0)) >>> 0, ca = wave((g + QUARTER) >>> 0), sa = wave(g);
    const here = i ? clip(count - i * 256, 0, 256) : 256, off = mix(open[0], to[0], t) + side * ((256 - here) * 5 - ((Math.max(0, count - 768) * (i > 2 ? 11 : 5)) >> 4)) + (i ? (wave(way[5 + i]) * 90) >> 12 : 0); // a beam that is only partly there is on its way in from the side, and past three they close up
    if (!i) s.cx = 510 + ((wave(way[9]) * 60) >> 12), s.cy = 1020 + ((wave(way[5]) * 190) >> 12);
    const px = s.cx - ((sa * off) >> 12), py = s.cy + ((ca * off) >> 12);
    const girth = i ? wide : (wide * (k[1] < 512 ? mix(310, 256, k[1] - 256) : mix(256, 150, k[1] - 512))) >> 8, slim = lie < 0 ? mix(256, 200, t) : 256, a = (ha * girth * slim) >> 16, b = (hb * girth * slim) >> 16;
    if (!i) { // the lamps go up and down beside the big beam, one on either side, and a stouter beam pushes them away
      const room = Math.max(256, girth);
      for (let e = 0; e < 2; e++) {
        const l = (((e ? 1 : -1) * 440 + ((wave(way[10 + e]) * 320) >> 12)) * (2048 + (Math.abs(sa) >> 1))) >> 12, u = (((e ? -1 : 1) * FRONT + ((wave(way[12 + e]) * 130) >> 12)) * room) >> 8;
        lamps[e * 2] = px + ((ca * l - sa * u) >> 12), lamps[e * 2 + 1] = py + ((sa * l + ca * u) >> 12);
      }
      lamps[4] = (LIFT * room) >> 8, lamps[5] = ca, lamps[6] = sa;
    }
    // The places along the beam nearest its beginning and its end that are still on the panel, 16ths of an LED.
    const mid = ca * px + sa * py, s0 = ((Math.min(0, ca * 1024) + Math.min(0, sa * 2032) - mid) >> 12) - 8, s1 = ((Math.max(0, ca * 1024) + Math.max(0, sa * 2032) - mid) >> 12) + 8, n = ((s1 - s0) >> 4) + 1;
    const start = (s.roll[i] + s0 * sign * twist * 256) >>> 0, turn = sign * twist * 4096;
    row[i * 4] = ca, row[i * 4 + 1] = sa, row[i * 4 + 2] = -mid - s0 * 4096, row[i * 4 + 3] = sa * px - ca * py;
    done.fill(0);
    for (let j = 0; j < n; j++) {
      const w = (start + j * turn) >>> 0, q = w >>> 30, r = (w & (QUARTER - 1)) >>> 0, m0 = ((q & 1 ? b : a) * wave(r)) >> 12, m1 = ((q & 1 ? a : b) * wave(r + QUARTER)) >> 12, c = j >> 4, z0 = (j & 15) * 16, o = (i * LONG + j) * EACH;
      at[o] = m0 + m1, at[o + 1] = m0 - m1;
      for (let e = 0; e < 2; e++) {
        const f = (4 - q - e) & 3, O = (c * 4 + f) * 3, broad = (e ? m0 : m1) * 2, thin = Math.min(256, broad >> 1); // the same face has the same number all along the beam, and one that is nearly edge on is dimmer, or it is a dotted line
        for (let p = c; p < c + 2; p++) if (!(done[p] & (1 << f))) {
          done[p] |= 1 << f;
          shine(s, i ? 1 : 0, (p * 4 + f) * 3, (start + p * PART * turn + f * QUARTER) >>> 0, f & 1 ? b : a, f & 1 ? a : b, px + ((ca * (s0 + p * PART * 16)) >> 12), py + ((sa * (s0 + p * PART * 16)) >> 12), ca, sa, m);
        }
        at[o + 2 + e] = Math.min(32767, Math.floor(2097152 / Math.max(1, broad)));
        for (let h = 0; h < 3; h++) at[o + 4 + e * 3 + h] = (mix(glow[O + h], glow[O + 12 + h], z0) * thin) >> 8;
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
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 0, s.pull = 4000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s), moved = 1;
  if (moved) place(s);
}
export function draw(display, params) {
  const s = params.st, { k, at, row, line, left, lamp, colour, n } = s;
  if (s.hue !== k[3]) { s.hue = k[3]; const t = Math.min(1023, k[3] * 4); ramp(colour, t >> 8, t & 255); }
  for (let y = 0; y < H; y++) {
    line.fill(0), left.fill(256), lamp.fill(256); // the colours of the row, how much of each LED is still free, and how much light gets there
    for (let i = 0; i < n; i++) { // from the front beam to the back one
      const ca = row[i * 4], sa = row[i * 4 + 1], along = y * sa * 16 + row[i * 4 + 2], across = y * ca * 16 + row[i * 4 + 3];
      const place = (x) => (i * LONG + ((x * ca * 16 + along) >> 16)) * EACH, off = (x) => (across - x * sa * 16) >> 8; // the place along it, and how far across it, 256ths of an LED
      const level = (o, u, e) => { const O = o + 4 + e * 3, t = clip(((e ? u + at[o] : u - at[o + 1]) * at[o + 2 + e]) >> 11, 0, 1024); return at[O] + ((t * (at[O + 1] + ((t * at[O + 2]) >> 10))) >> 10); };
      const paint = (v, x) => colour[NEAR + clip((v * lamp[x]) >> 9, 1 - NEAR, NEAR - 1)];
      const inside = (x) => { const o = place(x), u = off(x), d = u - at[o + 1]; return Math.abs(u) - at[o] > -512 || (d > -128 && d < 128) ? null : [d < 0 ? 1 : 0, level(o, u, d < 0 ? 1 : 0)]; }; // which face an LED is on and its light, if it is on one face alone
      for (let x0 = 0, a = inside(0), b; x0 < W; x0 += 4, a = b) {
        b = inside(x0 + 4);
        if (a && b && a[0] === b[0] && left[x0] + left[x0 + 1] + left[x0 + 2] + left[x0 + 3] === 1024) { // four LEDs on one face, with the light in a straight line between the two ends
          for (let h = 0; h < 4; h++) line[x0 + h] = paint(a[1] + (((b[1] - a[1]) * h) >> 2), x0 + h), left[x0 + h] = 0;
          continue;
        }
        for (let x = x0; x < x0 + 4; x++) {
          if (!left[x]) continue;
          const o = place(x), u = off(x), past = Math.abs(u) - at[o]; // how far past its edge
          if (past < 128) {
            const near = clip(u - at[o + 1] + 128, 0, 256), cover = Math.min(256, ((128 - past) * 102) >> 8);
            const c = (near && part(paint(level(o, u, 0), x), near)) + (near < 256 && part(paint(level(o, u, 1), x), 256 - near));
            line[x] += part(c, (cover * left[x]) >> 8), left[x] = (left[x] * (256 - cover)) >> 8;
          }
          if (past < SHADE * 32) lamp[x] = (lamp[x] * DIM[Math.max(0, past) >> 5]) >> 8;
        }
      }
    }
    for (let x = 0; x < W; x++) { const c = line[x]; if (c & 0xf0f0f0) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); } // under 16 the panel shows nothing
  }
}
