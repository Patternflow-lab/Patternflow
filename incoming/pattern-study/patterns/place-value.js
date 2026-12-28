// ===== Patternflow pattern =====
// Title:   Place Value
// Family:  placevalue
// Idea:    A panel has no half light. It makes one out of sheets that are only on or off, the first worth a half, the next a quarter, the next an eighth, and laid exactly over one another they add up to a smooth slope. Here the first three are taken off the pile and turned, each its own way, so every place where a sheet goes from off to on shows as an edge, and the heavier the sheet the harder the edge. What is left under them stays smooth. Every eleven seconds they turn back through one another, and for a second there is one clean light with no edge in it
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 766, sheet 768; brightness from weighted bits, the way an LED panel is driven (binary code modulation), and the place values of binary numbers
// Round:   768
// ===============================
// @matrix 64x128
// @knobs Spread=-1..1, Weight=0..4, Bend=-1..1, Cell=0..1
// Buttons: K1 tap shuts the sheets into one smooth light, and if they are shut already, throws them open
//
// Knob 1: how far the sheets are turned from one another. All the way down they lie together and the light is one smooth slope, and all the way up they stand right across each other
// Knob 2: how the light is shared out. All the way down the first sheet has all of it and is one hard plate, black on one side, in the middle each sheet has half of what the one before it has, and all the way up the light ones have the most and the heavy one is hardly there
// Knob 3: how the light underneath is bent. In the middle the edges are nearly straight, all the way up they close into rounds, and all the way down they bend away from each other
// Knob 4: how big the cells are that each sheet is made of. All the way down one LED, all the way up a quarter of the panel's width and more, half that for the second sheet, and half again for the next
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, LAST = 3; // sixty steps a second, and three sheets with what is left of the light under them
const DEEP = [256, 40, -110, 130], TURN = 14000, SLIDE = 14, STEEP = 48000; // how far each is turned against the others, how far the first one goes of 65536 to a turn, how many LEDs it slides, and one over 22400 for the slope of the light
const FAN = 50, RUSH = 30, HOLD = 66; // the steps a tap takes to shut them, and how long it holds them shut
const SHARE = [256, 0, 0, 0, 196, 50, 10, 0, 128, 64, 32, 32, 76, 72, 60, 48, 24, 48, 76, 108];
const CELLS = [0, 1, 2, 18, 19, 35, 291, 292, 308, 564, 4660, 4661, 4677, 4933, 9029]; // K4's fifteen steps, and in each the size of a cell for every sheet, as so many doublings, four bits to a sheet
const TINT = [0, 0, 0, 0, 18, 46, 0, 72, 120, 20, 160, 150, 170, 226, 170, 255, 252, 230];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(257), sum: ints(W), ink: new Uint8Array(3072), sheet: ints(20), line: ints(4 * W), k: ints(4), want: ints(4), first: 1, us: 0, fan: 3600, rush: 0, from: 0, far: 0, hold: 0, a: 0, b: 0, c: 0, d: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 1024; i++) { // from black to white in six steps, and the dark ones a little longer
    const v = ((i * (640 + ((i * 384) >> 10))) >> 10) * 5, j = (v >> 10) * 3, g = v & 1023;
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (TINT[j + z] * (1024 - g) + TINT[j + 3 + z] * g) >> 10;
  }
  const some = () => Math.floor(Math.random() * 4294967296) >>> 16;
  s.a = some(), s.b = some(), s.c = some(), s.d = some();
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], top = i === 1 ? 48 : 24; s.k[i] += clip(div(d, 8) || Math.sign(d), -top, top); }
  if (s.rush) { // a tap takes the sheets on to where they shut, or to where they are widest open
    const u = 256 - div(--s.rush * 256, RUSH);
    s.fan = (s.from + ((s.far * ((u * u * (768 - 2 * u)) >> 16)) >> 8)) & 65535;
  } else if (s.hold) s.hold--;
  else s.fan = (s.fan + FAN) & 65535;
  s.a = (s.a + 11) & 65535, s.b = (s.b + 17) & 65535, s.c = (s.c + 13) & 65535, s.d = (s.d + 7) & 65535;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0] && !s.rush) {
    const half = s.fan & 32767, shut = half < 4000 || half > 28768;
    s.from = s.fan, s.rush = RUSH, s.hold = shut ? 0 : HOLD;
    s.far = shut ? (half < 16384 ? 16384 - half : 49152 - half) : 32768 - half;
  }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
// The light is one curve, u u + c w w, from dark to light and back again, with its own middle outside the panel. A sheet is that same curve turned about the middle of the panel.
function lay(s) {
  const { k, sheet } = s, f = wave(s, s.fan), open = (((f * Math.abs(f)) >> 14) * (k[0] < 0 ? 256 + ((k[0] * 244) >> 8) : 256 + k[0])) >> 8;
  const bend = Math.abs(k[2]), c = -25 + ((k[2] * (k[2] < 0 ? 275 : 281)) >> 8), steep = STEEP + 240 * bend + (k[1] < 512 ? 80 * (512 - k[1]) : 0);
  const mu = 19968 - 44 * bend + ((wave(s, s.a) * 12) >> 6), mw = (wave(s, s.b) * 40) >> 6, c0 = wave(s, s.c + 16384), s0 = wave(s, s.c), px = -((mu * c0 - mw * s0) >> 14), py = -((mu * s0 + mw * c0) >> 14);
  const sx = wave(s, s.d + 16384), sy = wave(s, s.d);
  for (let j = 0; j <= LAST; j++) {
    const at = (open * DEEP[j]) >> 8, r = (at * TURN) >> 14, co = wave(s, r + 16384), si = wave(s, r), a = wave(s, s.c + r + 16384), b = wave(s, s.c + r), aa = (a * a) >> 14, bb = (b * b) >> 14, ab = (a * b) >> 14, o = j * 5;
    sheet[o] = 8192 + ((px * co - py * si) >> 14) + ((((at * sx) >> 14) * SLIDE) >> 6), sheet[o + 1] = 16384 + ((px * si + py * co) >> 14) + ((((at * sy) >> 14) * SLIDE) >> 6);
    sheet[o + 2] = Math.floor(steep * (aa * 256 + c * bb) / 4194304), sheet[o + 3] = Math.floor(steep * ab * (256 - c) / 2097152), sheet[o + 4] = Math.floor(steep * (bb * 256 + c * aa) / 4194304);
  }
  return (590558003 + f * 6554 - Math.floor(steep * Math.floor((mu * mu * 256 + c * mw * mw) / 256) / 65536)) | 0; // so that the middle of the panel is about half lit whenever they shut
}
export function draw(display, params) {
  const s = params.st, { ink, sum, sheet, line, k } = s, ph = lay(s), l = Math.min(3, k[1] >> 8), g = k[1] - l * 256, cells = CELLS[k[3] < 26 ? 0 : 1 + (((k[3] - 26) * 15) >> 8)];
  for (let y = 0; y < H; y++) {
    sum.fill(0);
    for (let j = 0; j <= LAST; j++) {
      const shift = (cells >> (4 * j)) & 15, cell = 1 << shift, row = y & (cell - 1), o = j * 5, at = j * W;
      if (!row) { // the sheet's next row of cells
        const cx = sheet[o], cy = sheet[o + 1], A = sheet[o + 2], B = sheet[o + 3], C = sheet[o + 4], rest = j === LAST, p = 65536 >> (rest ? j : j + 1), top = 65536 - p, side = cell * 256, dd = 2 * A * cell * cell;
        const w = (SHARE[l * 4 + j] * (256 - g) + SHARE[l * 4 + 4 + j] * g) >> 8, dy = y * 256 + (cell - 1) * 128 - cy, dx = (cell - 1) * 128 - cx, few = 7 >> shift, soft = shift < 3 ? shift : 2;
        let v = (ph + Math.floor((A * dx * dx + B * dx * dy + C * dy * dy) / 65536)) | 0, gx = Math.floor((A * (2 * dx + side) + B * dy) / 256) * cell, gy = Math.floor((2 * C * dy + B * dx) / 256) * cell, inv = 0;
        for (let x = 0, i = 0; x < W; x += cell, i++) {
          if (!(i & few)) inv = div(8388608, Math.max(128, (Math.abs(gx) + Math.abs(gy)) >> (14 + soft))); // how much of a sheet one LED takes in, for an edge one LED soft, and a cell comes on in the time an edge takes to go a quarter of it
          const u = (v >>> 14) & 131071, t = u > 65535 ? 131071 - u : u, q = t & (p - 1), high = q * 2 >= p, fold = high ? t >= top : t < p, near = Math.min(128, ((high !== fold ? p - q : q) * inv) >>> 16);
          const lit = (rest ? (fold ? q : high ? q - (((128 - near) * p) >> 8) : q + (((128 - near) * p) >> 8)) >> 5 : t & p ? 128 + near : 128 - near) * w;
          for (let n = x; n < x + cell; n++) line[at + n] = lit;
          v = (v + gx) | 0, gx += dd, gy += B * cell * cell;
        }
      }
      for (let x = 0; x < W; x++) sum[x] += line[at + x];
    }
    for (let x = 0; x < W; x++) { const i = (clip(sum[x], 0, 65535) >> 6) * 3; display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]); }
  }
}
