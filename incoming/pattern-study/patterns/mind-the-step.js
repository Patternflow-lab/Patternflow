// ===== Patternflow pattern =====
// Title:   Mind the Step
// Family:  geometry
// Fabric:  terrace
// Idea:    Flights of steps lie across one another and every one of them is still climbing. A new flight opens as a point, runs out over the others in a second or two and throws its shadow on them, and its steps keep coming up in the middle and going over the edge. The sides turned to the lamp are turquoise, the ones turned away sink through blue into violet, and the edge of every step is copper in the dark and cream in the light, so when a flight turns the whole of it changes colour.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 701; the distance to a square, cut into steps by a phase that runs outwards, each side lit as a plane of its own
// Round:   701
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Flights=0..4, Hollow=-1..1, March=-1..1
//
// Knob 1: Cut. What the steps run round. At 0 squares that lie as they fell; towards -1 each is drawn out into a long narrow band and turns until all of them cross on the diagonals, like a parquet; towards 1 the corners are worn off until every flight is a round dish, one over the other like scales.
// Knob 2: Flights. How many there are. At 0 one flight fills the panel; at 2 ten lie about; at 4 fifteen small steep ones.
// Knob 3: Hollow. What the steps are made of. At -1 solid, lit slabs with no edge to them; at 0 slabs with a bright edge; at 1 the slabs are gone and only the edges stand on the black.
// Knob 4: March. Which way the steps go. Towards -1 they stop going round the middle and fan out from it, or lie across a band as the rungs of a ladder; towards 1 the flights fall in, one below the other down the middle of the panel, and climb it as chevrons.
// Buttons: K1 tap drops one great flight in the middle, which runs out over the whole panel. Then the others start again on top of it.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 28; // flights there is room for
// Eight steps in the light, the same eight in the dark, and the edge of a step in the dark, in the light and full in the lamp.
const LIGHT = [0x06606c, 0x0a8c94, 0x40d0c8, 0x0a8c94, 0x06606c, 0x044850, 0x043840, 0x044850];
const DARK = [0x5c1c90, 0x7828b0, 0x9c44d0, 0x7828b0, 0x5c1c90, 0x481474, 0x380e60, 0x481474];
const EDGE = [0xe87038, 0xffa860, 0xfff0cc];
// at each whole turn of Flights: how many, how far one reaches in LEDs, how deep a step is in Q8 LEDs, how far the shadow falls, and the ticks from one flight to the next
const COUNT = [3, 6, 10, 13, 15], REACH = [100, 72, 58, 34, 27], STEP = [3328, 2944, 2816, 1728, 1344], SHADE = [1536, 1536, 1536, 1152, 512], EVERY = [170, 155, 136, 66, 42];
const QUARTER = 1073741824, EIGHTH = 536870912; // of a turn, 2^32 to a whole one

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(257); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 128; i++) {
  const v = i * (128 - i), q = Math.floor((v * 65536) / (20480 - v));
  SIN[i] = q;
  SIN[i + 128] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
};
const OVER = new Int32Array(1280); // one over a distance in eighths of an LED, Q16
for (let i = 0; i < 1280; i++) OVER[i] = Math.floor(65536 / (i + 1));
const over = (d) => OVER[Math.min(1279, d >> 5)];
const LONG = new Int32Array(257);
const rnd = () => Math.floor(Math.random() * 4294967296) >>> 0;
const along = (T, k) => {
  const i = Math.min(3, k >> 8);
  return T[i] + (((T[i + 1] - T[i]) * (k - i * 256)) >> 8);
};
const mid = (a, b, q) => a + (((b - a) * q) >> 8);
// q of 32 parts of the colour b in the colour a
const blend = (a, b, q) => {
  const rb = ((a & 0xff00ff) * (32 - q) + (b & 0xff00ff) * q) >>> 5, g = ((a & 0xff00) * (32 - q) + (b & 0xff00) * q) >>> 5;
  return (rb & 0xff00ff) | (g & 0xff00);
};

// Every colour there is: how squarely a side faces the lamp in 32nds, which of the eight steps, and how far across the step from its edge in 32nds.
function paint(s, hollow, step) {
  s.hollow = hollow, s.step = step;
  const solid = hollow < 0 ? -hollow : 0, slab = 256 - (hollow > 0 ? (hollow * 244) >> 8 : 0);
  const line = Math.floor(59000 / step); // half the edge, which is close to two LEDs wide, in 256ths of the step
  for (let l = 0; l < 32; l++) {
    const lit = (l * 264) >> 5, hot = (lit * lit) >> 8, bright = 176 + ((lit * 94) >> 8);
    const dim = ((184 + (solid >> 2) + ((lit * (136 + (solid >> 1))) >> 8)) * slab) >> 8;
    for (let f = 0; f < 32; f++) {
      const at = f * 8 + 4, off = Math.max(0, abs(at - line) - line), e = (Math.max(0, 256 - off * 10) * (256 - solid)) >> 8;
      const sink = 290 - ((at * 150) >> 8), next = (at * solid) >> 8;
      for (let t = 0; t < 8; t++) {
        const u = (t + 1) & 7;
        let c = 0;
        for (let k = 0; k < 24; k += 8) {
          const of = (dye) => (dye >> k) & 255;
          const a = (((mid(mid(of(DARK[t]), of(DARK[u]), next), mid(of(LIGHT[t]), of(LIGHT[u]), next), lit) * dim) >> 8) * sink) >> 8;
          const b = (mid(mid(of(EDGE[0]), of(EDGE[1]), lit), of(EDGE[2]), hot) * bright) >> 8;
          c |= clip(mid(a, b, e), 0, 255) << k;
        }
        s.LUT[(l << 8) | (t << 5) | f] = c;
      }
    }
  }
}

function newState() {
  return { F: [], LUT: new Int32Array(8192), hollow: 9999, step: 0, k: new Int32Array(4), acc: 0, next: 30, slot: 0, lamp: 0 };
}
// how far the flights have fallen in for the march, and how far they are held on the diagonals, of 256
const fallen = (s) => {
  const v = clip((s.k[3] >> 8) - 20, 0, 236);
  return v + ((v * 22) >> 8);
};
const held = (s) => {
  const v = clip(-20 - (s.k[0] >> 8), 0, 236);
  return Math.max(fallen(s), v + ((v * 22) >> 8));
};
// A new flight, in the one of six places furthest from the last three; or in the middle, and large.
function begin(s, great) {
  const { F } = s;
  let hx = 0, hy = 0, most = -1;
  for (let i = 0; i < 6; i++) {
    const h = rnd(), x = 512 + (((h & 0xffff) * 15) >> 6), y = 1024 + (((h >>> 16) * 15) >> 5);
    let d = 1 << 30;
    for (let j = Math.max(0, F.length - 3); j < F.length; j++) d = Math.min(d, abs(F[j].hx - x) + abs(F[j].hy - y));
    if (d > most) most = d, hx = x, hy = y;
  }
  const h = rnd(), g = rnd(), line = fallen(s);
  if (great) hx = 8192, hy = 16384;
  if (F.length === MOST) F.shift();
  s.slot = (s.slot + 1) % 6;
  const sy = s.slot * 6656 - 256; // its place in the march
  F.push({
    hx, hy, sy, x: hx + (((8192 - hx) * line) >> 8), y: hy + (((sy - hy) * line) >> 8),
    a: h, spin: (h & 1 ? 1 : -1) * (700000 + ((h >>> 8) & 0xffff) * 14), hand: h & 2 ? 1 : -1,
    r: 0, size: great ? 900 : 180 + (((g & 255) * 70) >> 8), ph: g, rate: 640 + ((g >>> 8) & 383), age: 0,
  });
}
function tick(s, want) {
  for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 3;
  const { F } = s, k1 = s.k[0] >> 8, k2 = (s.k[1] + 128) >> 8, count = along(COUNT, k2), line = fallen(s), square = held(s);
  const reach = (along(REACH, k2) * (256 - ((k1 * (k1 > 0 ? 80 : -155)) >> 8))) >> 2; // dishes are smaller, and bands narrow
  const haste = 4 + (Math.max(0, k2 - 512) >> 7); // small flights run out sooner
  s.lamp = (s.lamp + 1) & 4095;
  if (F.length < count) s.next = Math.min(s.next, 10);
  if (--s.next <= 0) begin(s, false), s.next = along(EVERY, k2);
  for (let i = 0; i < F.length; i++) {
    const f = F[i], full = (reach * f.size) >> 6, off = (f.a & (QUARTER - 1)) - EIGHTH; // from the nearest diagonal
    f.a = (f.a + (f.spin >> 8) * (256 - square) - (off >> 12) * square) >>> 0;
    f.x += (f.hx + (((8192 - f.hx) * line) >> 8) - f.x) >> 3, f.y += (f.hy + (((f.sy - f.hy) * line) >> 8) - f.y) >> 3;
    f.ph = (f.ph - f.rate - Math.max(0, 90 - f.age) * 24) >>> 0;
    if (f.age < 1023) f.age++;
    if (i === 1 && F.length > count) f.r += 1200; // the oldest but one runs out under all the others and becomes the floor
    else f.r += (((full - f.r) * haste) >> 8) + (full > f.r ? 10 : 0);
  }
  if (F.length > count && F.length > 1 && F[1].r > 46000) F.shift();
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    for (let i = 0; i < 900; i++) tick(s, want); // a quarter of a minute before anyone looks
  }
  if (input && input.btnPressed && input.btnPressed[0]) begin(s, true), s.next = 100;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, tick(s, want);
}

export function draw(display, params) {
  const s = params.st, { F, LUT } = s, n = F.length, cut = (s.k[0] + 128) >> 8, round = Math.max(0, cut), hollow = (s.k[2] + 128) >> 8, march = (s.k[3] + 128) >> 8;
  const step = along(STEP, (s.k[1] + 128) >> 8), soft = along(SHADE, (s.k[1] + 128) >> 8), fade = Math.floor(65536 / soft);
  if (hollow !== s.hollow || step !== s.step) paint(s, hollow, step);
  // the fan: how many edges go out through each side, and how much of the steps still runs round
  const fan = march < -20 ? -20 - march : 0, arms = fan ? 1 + (fan > 85 ? 1 : 0) + (fan > 170 ? 1 : 0) : 0, bar = Math.max(0, -cut);
  // Cut below 0 draws every square out into a band, up to this far past the square's own end, and in a band the fan turns into rungs
  const long = ((bar * bar) >> 8) * 128, rung = Math.floor((fan * bar) / step);
  const per = Math.floor((256 * Math.max(0, 256 - ((fan * 280) >> 8)) * 256) / step);
  // how much longer the way to a circle's rim is than to a square's side, Q12, by the slope in 256ths
  if (round) for (let t = 0; t < 257; t++) LONG[t] = 4096 + ((((t * (2560 + 96 * t)) >> 12) * round) >> 8);
  const dish = round === 256 && !arms; // a round dish looks the same however it is turned
  // the lamp hangs to the upper left and swings
  const la = 45056 + (sin(s.lamp << 4) >> 2), lx = sin(la + 16384), ly = sin(la);
  // Cut also slides the steps along, three quarters of one to each side.
  // The edge of a step takes this many 32nds of it, and goes out as its flight grows old, so what lies on top stands clear of what lies below. Hollow keeps it.
  const edge = ((Math.floor(118000 / step) + 29) >> 3) * (256 - Math.max(0, hollow));
  const see = F.map((f, i) => {
    const a = dish ? 0 : f.a >>> 16, c = sin(a + 16384), d = sin(a), lu = (lx * c + ly * d) >> 14, lv = (ly * c - lx * d) >> 14;
    const lit = [-lv, lu, lv, -lu].map((q) => clip((q * 15 + 294912) >> 11, 0, 255)); // how squarely its top, right, bottom and left sides face the lamp
    const dark = lit.map((q) => (220 - (mid(q, 140, round) >> 1)) * fade); // a side turned away throws the deeper shadow
    const past = Math.min(long, f.r * 6);
    return { f, c, d, lit, dark, past: past * 256, ph: (f.ph + cut * 192) >>> 0, out: (edge * clip(f.age - 60, 0, 256)) >> 16, r: i ? f.r : 1 << 28, far: i ? f.r + past + ((f.r + past) >> 1) + soft : 1 << 28, u: 0, v: 0, l: 0 }; // the oldest is the floor and has no end
  }).reverse();
  for (let y = 0; y < H; y++) {
    const row = see.filter((q) => abs(y * 256 + 128 - q.f.y) <= q.far);
    for (const q of row) {
      const dx = 128 - q.f.x, dy = y * 256 + 128 - q.f.y;
      q.u = (dx * q.c + dy * q.d) >> 6, q.v = (dy * q.c - dx * q.d) >> 6, q.l = (dx * lx + dy * ly) >> 8;
    }
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, left = 256, shade = 256;
      for (const q of row) {
        const U = q.u + x * 4 * q.c, V = q.v - x * 4 * q.d, end = abs(U) - q.past, side = (U > 0 ? end > abs(V) : end >= abs(V)) ? (U > 0 ? 1 : 3) : V > 0 ? 2 : 0; // top, right, bottom or left
        const wide = (side & 1 ? end : abs(V)) >> 8, off = (side === 0 ? U : side === 1 ? V : side === 2 ? -U : -V) >> 8;
        const d = round ? (wide * LONG[(abs(off) * over(wide)) >> 13]) >> 12 : wide, in_ = q.r - d; // how far out, and how far in from the rim
        let lit = q.lit[side];
        if (in_ <= 0) {
          if (in_ > -soft) shade = Math.min(shade, 256 - (((soft + in_) * q.dark[side]) >> 16));
          continue;
        }
        if (round) lit += ((clip((((q.l + x * lx) >> 4) * over(d) >> 16) + 140, 0, 255) - lit) * round) >> 8;
        let p = ((d * per) >>> 8) + q.ph;
        if (arms) p += (((clip(((off * over(wide)) >> 6) + 32768, 0, 65535) * arms * (256 - bar)) >> 8) + (U >> 8) * rung) * q.f.hand;
        const face = (lit >> 3) << 8, rim = face | ((p >>> 11) & 224);
        let dye = LUT[rim | Math.max((p >>> 11) & 31, q.out)];
        if (in_ < 640) dye = in_ < 384 ? LUT[rim] : blend(dye, LUT[rim], (640 - in_) >> 3); // a flight ends in an edge too
        const w = Math.min(in_, left), m = (w * shade) >> 8;
        r += ((dye >> 16) * m) >> 8, g += (((dye >> 8) & 255) * m) >> 8, b += ((dye & 255) * m) >> 8;
        left -= w, shade = 256;
        if (left <= 0) break;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
