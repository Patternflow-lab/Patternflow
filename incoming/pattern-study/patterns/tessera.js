// ===== Patternflow pattern =====
// Title:   Tessera
// Family:  geometry
// Idea:    A rose window that never settles. Five sets of ruled lines cross the whole panel and bow about its middle, and every piece of glass between them is coloured by how many lines lie before it, so flowers keep opening there and run outward ring by ring. The lead swells and turns in surges, and a lamp wanders behind the glass and leaves the rest of it in embers.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 693; de Bruijn's multigrid painted by the sum of its floors, its phases moved so that they add up to nothing and the colours keep their shares, and one displacement of the radius added to every family, which bows the lines into petals or carries a shock
// Round:   693
// ===============================
// @matrix 64x128
// @knobs Bow=-1..1, Folds=0..4, Inlay=-1..1, Size=-1..1
//
// Knob 1: Bow. How the lines bend about the middle. An open flower at 0; toward 1 they draw in to rings of petals; toward -1 they are wound into a whirl.
// Knob 2: Folds. How many sets of lines there are: three make a dome of kites, four a net, five stars and pentagons (where it opens), seven a thicket of small petals.
// Knob 3: Inlay. How the glass is set. In dark lead at 0; toward -1 the lead melts away and the flat colours touch; toward 1 every tile is hollowed out into outline within outline.
// Knob 4: Size. How large the tiles are: four or five fill the panel at -1, some hundreds at 1.
// Buttons: K1 tap strikes the middle. A ring bends every line it crosses on its way to the edges, the glass jumps outward and settles, the lamp flares until the whole panel is lit, and the window turns the other way.

const W = 64, H = 128, SETS = 7, COLOURS = 8, LEVELS = 64, RINGS = 1136; // sets of lines at most; steps of the radius, 16 to an LED
const TICK = 16667; // microseconds, 60 ticks a second
const HITS = 3, REACH = 272; // knocks on their way out at once, and how far to each side of itself one bends the lines
const PAINT = [0x0c0e30, 0x182c7c, 0x1f6f9c, 0x6fc4b8, 0xf4e8c4, 0xf2703c, 0xa01c40, 0x3c1048]; // ink, navy, blue, mint, cream, coral, crimson, plum, and ink again
const STONE = [0x1c2c80, 0x2c48b0, 0x24a0c0, 0x80dcc8, 0xf4e8c4, 0xf4783c, 0xc02850, 0x5c24a0]; // the deeper colours of leaded glass
const DUSK = [0x05061a, 0x0a1450, 0x0a2c58, 0x0a4a5c, 0x7a2410, 0x66100c, 0x480820, 0x260a48]; // what each sinks to away from the lamp: cream to ember, mint to deep blue
// how fast each clock runs, 2^32 to a turn: the two that swell it, the one that turns it, two that carry it about, two that slide the sets, the wave, and two for the way the colours lean and the lamp goes, and one for the paint
const RATE = [15949858, 9797770, 7974929, 1936769, 1287381, 1583593, 6038161, 17089134, 808886, 489889, 737976];

const fl = Math.floor;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = fl((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q, SIN[i + 512] = -q;
}
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
// two to the power of e, Q12 in and Q14 out
const TWO = new Int32Array(257);
for (let i = 0, v = 1 << 24; i <= 256; i++) TWO[i] = v >> 10, v = fl((v * 1051419) / 1048576);
function two(e) { const i = (e >> 4) & 255, v = TWO[i] + (((TWO[i + 1] - TWO[i]) * (e & 15)) >> 4), n = e >> 12; return n < 0 ? v >> -n : v << n; }
// how much of the lamp is left so many 16ths of an LED to one side of it, Q14
const glow = (d) => two(-((((d * d) >> 4) * 747) >> 12));
// how far each LED of a quarter is from the middle, 16ths of an LED; and for each of those how far a bowed line has come, Q8, and how far a whirl has turned
const FAR = new Int32Array(32 * 64), BOWED = new Int32Array(RINGS), WOUND = new Int32Array(RINGS);
for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) FAR[y * 32 + x] = root(64 * ((2 * x + 1) * (2 * x + 1) + (2 * y + 1) * (2 * y + 1)));
for (let i = 0; i < RINGS; i++) BOWED[i] = root(256 * (i * i + 23040)) - 2428, WOUND[i] = fl((56743 * i) / (i + 720));

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const mix = (a, b, w) => { let c = 0; for (let s = 0; s < 24; s += 8) c |= ((((a >> s) & 255) * (256 - w) + ((b >> s) & 255) * w) >> 8) << s; return c; };

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) {
    params.st = { ph: Uint32Array.from(RATE, rnd32), turn: rnd32(), tint: (rnd32() >>> 8) * 8, k: new Int32Array(4), want: new Int32Array(4), hit: new Int32Array(HITS).fill(-1), acc: 0, way: 1, spin: 16384, jolt: 0, kick: 0, push: new Int32Array(RINGS), wc: new Int32Array(RINGS), ws: new Int32Array(RINGS) };
  }
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    s.want[i] = clip(fl(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
    if (first) s.k[i] = s.want[i];
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    s.hit[2] = s.hit[1], s.hit[1] = s.hit[0], s.hit[0] = 0;
    s.way = -s.way, s.jolt = 2600;
  }
  s.acc += clip(fl(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function step(s) {
  for (let i = 0; i < RATE.length; i++) s.ph[i] += RATE[i];
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
  s.spin += (s.way * 16384 - s.spin) >> 4;
  // it turns in surges, a little further one way than back
  s.turn = (s.turn + ((((1139276 >> 7) * 16384 + 30262 * cos16(s.ph[2] >>> 16)) >> 14) * s.spin >> 7)) >>> 0;
  s.tint -= fl(20000000 / (768 + (s.k[1] >> 8))); // the lines run outward, and rings of colour with them, one in some four seconds
  if (s.tint < 0) s.tint += 134217728;
  for (let i = 0; i < HITS; i++) if (s.hit[i] >= 0 && ++s.hit[i] > 110) s.hit[i] = -1;
  s.kick += (s.jolt - s.kick) >> 2, s.jolt -= s.jolt >> 4;
}

export function draw(display, params) {
  const s = params.st, k = [0, 1, 2, 3].map((i) => (s.k[i] + 128) >> 8), swing = (i, by) => (sin16(s.ph[i] >>> 16) * by) >> 14;
  const bow = 110 + ((k[0] * (k[0] < 0 ? 366 : 210)) >> 8), folds = 768 + k[1], more = folds - 1280;
  // how far apart the lines of a set are, Q8 of an LED, and how many there are to an LED, Q16
  const apart = (7000 * two(swing(0, 1200) + swing(1, 700) + s.kick - k[3] * 12 + ((750 * more) >> 8) - ((((77 * more) >> 8) * more) >> 8))) >> 14, per = fl(16777216 / apart);
  // each set: which way it looks, how far along it is, and how much of it there is yet
  const X = [], Y = [], at = [], own = [], slide = swing(5, 3000), tx = swing(3, 3000), ty = swing(4, 6000);
  // one small slope laid under every set alike, so that the rings of colour do not sit dead round the middle
  const lean = 160 + swing(9, 40), lx = (cos16(s.ph[8] >>> 16) * lean * 3) >> 15, ly = (sin16(s.ph[8] >>> 16) * lean) >> 14;
  for (let i = 0; i < SETS && folds > i * 256; i++) {
    const w = Math.min(256, folds - i * 256), u = (w * w * (768 - 2 * w)) >> 16, a = fl((i * 16777216) / folds) + (s.turn >>> 16) - 16384, c = cos16(a), n = sin16(a);
    X.push(((((c * per) >> 14) + lx) * u) >> 8), Y.push(((((n * per) >> 14) + ly) * u) >> 8), own.push(u);
    const p = (s.tint >> 8) + ((slide * cos16(2 * a + (s.ph[6] >>> 16))) >> 14) + ((tx * c + ty * n) >> 14);
    at.push(((p * u) >> 8) + 128 * (256 - u));
  }
  // what the radius adds to every set: the bow, the wave, the knocks; and how far it is wound
  const bend = bow > 0 ? (bow * per * 5) >> 10 : 0, wound = bow < 0;
  for (let i = 0; i < RINGS; i++) {
    s.push[i] = ((bend * BOWED[i]) >> 8) + ((sin16(((i * 855) >> 4) - (s.ph[7] >>> 16)) * per) >> 14);
    if (wound) { const a = (WOUND[i] * -bow) >> 8; s.wc[i] = cos16(a), s.ws[i] = sin16(a); }
  }
  for (const h of s.hit) if (h >= 0) {
    const mid = (h * 222) >> 4;
    for (let i = Math.max(0, mid - REACH); i < Math.min(RINGS, mid + REACH); i++) s.push[i] += ((16384 + cos16((i - mid) * 120)) * 29491) >> 14;
  }
  // the lead between the tiles, thinner where the petals crowd, and the deeper colours the glass has inside it
  const lead = Math.min(256, 256 + k[2]), frame = Math.max(0, k[2]), dark = (lead * 150) >> 8, P = [];
  // the paints move up by one in some twelve seconds, each melting into the next, and a lamp wanders behind the glass, which a knock turns up: the colours for each step of its light, and its light along the panel and across
  const hue = s.ph[10] >>> 21, melt = (a, i) => mix(a[(i + (hue >> 8)) & 7], a[(i + (hue >> 8) + 1) & 7], hue & 255);
  for (let l = 0; l <= LEVELS; l++) for (let i = 0; i < COLOURS; i++) P.push(mix(melt(DUSK, i), mix(melt(PAINT, i), melt(STONE, i), dark), l * 4));
  const lampX = 504 + ((sin16((s.ph[3] + s.ph[8]) >>> 16) * 200) >> 14), lampY = 1016 + ((sin16((s.ph[4] + s.ph[9]) >>> 16) * 560) >> 14), power = 150 + (s.kick >> 4);
  const along = Array.from({ length: W / 2 }, (_, x) => glow(32 * x + 8 - lampX)); // one for two LEDs
  const gap = (((lead * (256 - ((Math.max(0, k[0]) * 200) >> 8))) >> 8) * apart * 9) >> 16, rim = 1894 - ((900 * root(frame * 256)) >> 8), rims = fl(1048576 / rim), full = Math.min(256, frame * 4);
  for (let y = 0; y < H; y++) for (let x = 0, lamp = glow(16 * y - lampY) * power; x < W; x++) {
    const r = FAR[(y < 64 ? 63 - y : y - 64) * 32 + (x < 32 ? 31 - x : x - 32)], g = s.push[r];
    let px = (2 * x - 63) * 128, py = (2 * y - 127) * 128;
    if (wound) { const c = s.wc[r], n = s.ws[r], q = ((2 * x - 63) * c - (2 * y - 127) * n) >> 7; py = ((2 * x - 63) * n + (2 * y - 127) * c) >> 7, px = q; }
    // how many lines lie before it, and how near the nearest is, doubled, and odd if that one lies ahead
    let n = 1000, near = 131072;
    for (let i = 0; i < X.length; i++) {
      const u = ((px * X[i] + py * Y[i]) >> 8) + at[i] + ((g * own[i]) >> 8), f = (u << 16) >> 16;
      n += u >> 16, near = Math.min(near, f < 0 ? 1 - 2 * f : 2 * f);
    }
    const d = ((near >> 1) * apart) >> 16, L = Math.min(LEVELS, (along[x >> 1] * (lamp >> 8)) >> 20) * COLOURS;
    let c = P[L + (n & 7)];
    if (frame && d > gap + 200) {
      const q = (((d - gap - 200) * rims) >> 12) + 128, f = q & 255;
      if (q & 256) c = mix(c, 0, (Math.min(256, ((Math.min(f, 256 - f) * rim) >> 8) + 128) * full) >> 8);
    }
    if (lead < 64 && d < 128) c = mix(c, P[L + ((near & 1 ? n + 1 : n - 1) & 7)], 128 - d);
    if (lead) c = mix(0, c, 256 - (((256 - clip(d - gap + 128, 0, 256)) * Math.min(64, lead)) >> 6));
    display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  }
}
