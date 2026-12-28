// ===== Patternflow pattern =====
// Title:   Focal Plane
// Family:  lenslet
// Idea:    One light, and in front of it a sheet of lenses set edge to edge. A lens that touches the light shows it as it is. Lifted off, it shows less and less of it larger and larger, until at its own focal length one point of the light fills all of it with one even colour. Past that the light comes back upside down and small, and the farther the lens goes the more of it fits in. The sheet is not flat. A slow swell goes through it, so at any moment some lenses lie near the light, some stand in focus and some are far off, and their pictures slide against the way the light moves
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 768, sheet 770; the magnification of a thin lens held in front of a picture, one less its distance over its focal length, and Gabriel Lippmann's plate of small lenses (1908)
// Round:   770
// ===============================
// @matrix 64x128
// @knobs Lift=-1..1, Edge=0..4, Curl=-1..3, Shape=-1..1
// Buttons: K1 tap pushes the sheet down on to the light from the middle outwards, and it comes up again
//
// Knob 1: how far the sheet is held off the light. All the way down it lies on it and the light is one piece, warm and as large as the panel, in the middle some lenses are in focus and some are past it, and all the way up every lens has a whole small picture of its own
// Knob 2: what happens where one lens meets the next. All the way down they are melted together and the light runs over from one to the other in drops, in the middle they are cut apart, and all the way up each is folded down its middle, so the light joins up again and runs over the panel in a net of ribbons
// Knob 3: how the light behind the sheet is bent. At the opening it is nearly straight, down from there it bends away on both sides like a saddle, and up from there it closes round until all of it is rings
// Knob 4: the shape of a lens. All the way down they are low slabs lying on one another, in the middle nearly square, and all the way up they are long reeds, and the light in them is drawn out into slashes
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667; // sixty steps a second. An LED is 256
const FAR = [492, 4915, 9830, 17694, 25558]; // K1's five stops, how far off the middle of the sheet is, 4096 for one focal length
const RIM = [-4096, -900, 2458, 700, 0], BASE = [4096, 4096, 4096, 3000, 2600], FOLD = [0, 0, 0, 176, 256]; // K2's, how much stronger a lens is at its rim than in its middle, how strong it is there, and how far it is folded
const ROUND = [900, 335, 700, 1200, 1900], SADDLE = [-900, 335, 700, 1200, 1900], LINE = [256, 256, 256, 150, 0]; // K3's, how the light is bent across and down, and how much of it is straight
const WIDE = [25856, 17152, 11264, 6144, 3328], TALL = [4608, 8704, 15360, 26624, 46080]; // K4's
const ACROSS = 200, ALONG = 360, BOW = 102; // the lens is stronger along than across, 256 for as strong as K1 says, and its rows are a little bowed
const SWELL = 3072, NEXT = 11474, ABOVE = 17732, BRICK = 26214; // how high the swell goes, 4096 for the whole of FAR, how far on it is one lens over and one lens down, 65536 to a turn, and how far each file is set down from the last, 65536 for a whole lens
const PITCH = 546, DRIFT = 3579139, SLIDE = 102; // one over 120 LEDs, from one light to the next, and how fast the light goes and the sheet
const LEAN = 3650, SWAY = 1500, OFF = 8192, TURN = 1600; // how far round the sheet is, how far it sways, and how far round from that the light is and sways
const DARK = 160, SHADE = 160, WARM = 2458, COLD = 8192; // how much of 256 a picture loses that is too fine, and a lens in focus on its lower side, how far off a lens begins to be cold, and how much farther it is all cold
const DOWN = 20, HELD = 50, UP = 130; // a tap, in steps
const NEAR = [0, 0, 0, 24, 8, 4, 110, 40, 14, 220, 110, 50, 255, 200, 150, 255, 248, 238], DEEP = [0, 0, 0, 0, 8, 34, 0, 50, 120, 30, 130, 220, 150, 215, 255, 245, 252, 255]; // the light, from none to all, in a lens that touches and in one far off
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 768, 256];
const { imul, abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
const pick = (stops, at, bits) => { const i = min(3, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const many = (v) => (67108864 / v) | 0; // lenses to an LED, 262144 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(257), sum: ints(1026), ink: new Uint8Array(3072), k: ints(4), want: ints(4), first: 1, us: 0, swell: 0, way: 0, lean: 0, ph: 0, slid: 0, ask: 0, age: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 1025; i++) { // one light, a short rise and a long fall, added up so that any stretch of it is one subtraction
    const z = 1024 - i;
    s.sum[i + 1] = s.sum[i] + ((i < 62 ? (i * 1023) / 62 : (z * (z + 480) * 341) / 462401) | 0);
  }
  for (let i = 0; i < 512; i++) { // from no light to all of it
    const v = i * 5, j = (v >> 9) * 3, g = v & 511;
    for (let z = 0; z < 3; z++) s.ink[i * 6 + z] = (NEAR[j + z] * (512 - g) + NEAR[j + 3 + z] * g) >> 9, s.ink[i * 6 + 3 + z] = (DEEP[j + z] * (512 - g) + DEEP[j + 3 + z] * g) >> 9;
  }
  const some = () => Math.floor(Math.random() * 4294967296) >>> 16;
  s.swell = some(), s.way = some(), s.lean = some(), s.ph = imul(some(), 65536);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += ((d / 8) | 0) || Math.sign(d); }
  s.swell = (s.swell + 61) & 65535, s.way = (s.way + 23) & 65535, s.lean = (s.lean + 17) & 65535, s.ph = (s.ph + DRIFT) | 0;
  s.slid = (s.slid + ((SLIDE * many(pick(WIDE, s.k[3] + 256, 7))) >> 14)) | 0;
  if (s.age) s.age = s.age < 200 ? s.age + 1 : 0;
  if (s.ask && !s.age) s.ask = 0, s.age = 1;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, sum, ink } = s, k2 = k[1], k3 = k[2] + 256, k4 = k[3] + 256;
  const far = pick(FAR, k[0] + 256, 7), rim = pick(RIM, k2, 8), base = pick(BASE, k2, 8), fold = pick(FOLD, k2, 8);
  const cx = pick(ROUND, k3, 8), cy = pick(SADDLE, k3, 8), line = pick(LINE, k3, 8) * PITCH, wide = pick(WIDE, k4, 7), tall = pick(TALL, k4, 7), iw = many(wide), ih = many(tall);
  const lean = LEAN + ((wave(s, s.lean) * SWAY) >> 14), way = lean + OFF + ((wave(s, s.way) * TURN) >> 14), cr = wave(s, lean + 16384), sr = wave(s, lean);
  const ax = (line * (wave(s, way + 16384) >> 2)) >> 12, ay = (line * (wave(s, way) >> 2)) >> 12, gx = ax >> 8, gy = ay >> 8;
  const all = sum[1024] * 64, fine = (40263680 / max(far, 6000) | 0) >> 5;
  const upTo = (v) => { const u = v & 65535, i = u >> 6; return (v >> 16) * all + sum[i] * 64 + (sum[i + 1] - sum[i]) * (u & 63); }; // all the light from 0 to there
  let li = 0, lj = 0, d = -1, cold = 0, focus = 0;
  for (let y = 0; y < H; y++) {
    const py = y * 256 - 16256;
    for (let x = 0; x < W; x++) {
      // which lens this LED is under, and where in it, 32768 from its middle to its rim
      const px = x * 256 - 8064, qy = (py * cr - px * sr) >> 14, qx = ((px * cr + py * sr) >> 14) + (((qy >> 4) * (qy >> 4) * BOW) >> 16);
      const u = (((qx * iw) >> 10) + s.slid) | 0, i = u >> 16, v = (((qy * ih) >> 10) + imul(i, BRICK)) | 0, j = v >> 16;
      if (d < 0 || i !== li || j !== lj) { // another lens, and how far off it is
        li = i, lj = j;
        d = far + ((((wave(s, imul(i, NEXT) + imul(j, ABOVE) + s.swell) * SWELL) >> 14) * far) >> 12);
        if (s.age) {
          const a = (((((i << 16) + 32768 - s.slid) | 0) >> 8) * (wide >> 8)) >> 8, b = (((((j << 16) + 32768 - imul(i, BRICK)) | 0) >> 8) * (tall >> 8)) >> 8, t = s.age - (max(abs(a), abs(b)) >> 1);
          const e = t < 0 || t >= UP ? 0 : t < DOWN ? (t * 256 / DOWN) | 0 : t < HELD ? 256 : ((UP - t) * 256 / (UP - HELD)) | 0;
          d = (d * (256 - ((e * e * (768 - 2 * e)) >> 16))) >> 8;
        }
        cold = clip((d - WARM) >> 5, 0, COLD >> 5), focus = (max(0, 4096 - abs(d - 4096)) * SHADE) >> 12;
      }
      const X = (u & 65535) - 32768, Y = (v & 65535) - 32768, X2 = (X * X) >> 15, Y2 = (Y * Y) >> 15, r = X2 + Y2;
      const m = (d * (base + ((rim * (rim < 0 ? r - ((X2 * Y2) >> 15) : r - ((((r >> 2) * (r >> 2)) >> 11) * 205 >> 10))) >> 15))) >> 12;
      const mx = (m * ACROSS) >> 8, my = (m * ALONG) >> 8, bx = X + (((2 * abs(X) - 32768 - X) * fold) >> 8), by = Y + (((2 * abs(Y) - 32768 - Y) * fold) >> 8);
      // where on the light it looks, and how much of the light it takes in
      const fx = (((bx * wide) >> 18) * (mx >> 2)) >> 12, fy = (((by * tall) >> 18) * (my >> 2)) >> 12;
      const ux = px - ((fx * cr - fy * sr) >> 10), uy = py - ((fx * sr + fy * cr) >> 10), vx = ux >> 4, vy = uy >> 4;
      const p = (imul(ux, ax) + imul(uy, ay) + imul(imul(vx, vx), cx) + imul(imul(vy, vy), cy) + s.ph) >>> 16;
      const g = min(65535, abs(gx + ((cx * vx) >> 11)) + abs(gy + ((cy * vy) >> 11)));
      const h = clip((((g * ((max(abs(4096 - mx), abs(4096 - my)) + 2 * abs(m - ((d * base) >> 12)) + ((m * fold) >> 8) + 1200) >> 6)) >> 6) * 26) >> 6, 40, 32767);
      const dim = ((256 - min(DARK, (h * fine) >> 12)) * (256 - ((focus * ((Y + 32768) >> 8)) >> 8))) >> 8;
      const l = min(511, (((((upTo(p + h) - upTo(p - h)) / (2 * h)) | 0) * dim) >> 9)) * 6, warm = 256 - cold;
      display.setPixel(x, y, (ink[l] * warm + ink[l + 3] * cold) >> 8, (ink[l + 1] * warm + ink[l + 4] * cold) >> 8, (ink[l + 2] * warm + ink[l + 5] * cold) >> 8);
    }
  }
}
