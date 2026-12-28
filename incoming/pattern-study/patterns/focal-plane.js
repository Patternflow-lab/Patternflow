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
const FAR = [492, 4300, 8356, 12600, 19000], SWELL = [3072, 3400, 3072, 1900, 900]; // K1's five stops, how far off the middle of the sheet is, 4096 for one focal length, and how high the swell goes, 4096 for the whole of that
const RIM = [-4096, -1900, 2458, 3000, 1600], BASE = [4096, 4096, 4096, 2400, 2700], FOLD = [0, 0, 0, 200, 288]; // K2's, how much stronger a lens is at its rim than in its middle, how strong it is there, and how far it is folded
const ROUND = [1200, 440, 1000, 1550, 2100], SADDLE = [-1200, 440, 1000, 1550, 2100], LINE = [256, 256, 190, 20, -260]; // K3's, how the light is bent across and down, and how much of it is straight
const WIDE = [25856, 17152, 11264, 7168, 5632], TALL = [4608, 8704, 15360, 26624, 46080], TILT = [-1800, 900, 3650, 5600, 6800], ALONG = [360, 360, 360, 300, 220]; // K4's, how wide and tall a lens is, how far round the sheet is, and how strong a lens is along, 256 for as strong as K1 says
const ACROSS = 200, BOW = 102; // how strong it is across, and how its rows are bowed
const NEXT = 11474, ABOVE = 17732, BRICK = 26214, HUE = 18567; // how far on the swell is one lens over and one lens down, 65536 to a turn, how far each file is set down from the last, 65536 for a whole lens, and how far on it is one lens over with that counted in
const PITCH = 745, DRIFT = 5368709, SLIDE = 170; // one over 88 LEDs, from one light to the next, and how fast the light goes and the sheet
const SWAY = 1500, OFF = 11842, TURN = 1600; // how far the sheet sways, and how far round the light is and sways from that
const DARK = 130, SHADE = 160, WARM = 3584; // how much of 256 a picture loses that is too fine, and a lens in focus on its lower side, and how far off the sheet begins to be cold, which it is altogether one focal length on
const DOWN = 20, HELD = 50, UP = 130; // a tap, in steps
const NEAR = [0, 0, 0, 48, 15, 6, 110, 40, 14, 220, 110, 50, 255, 200, 150, 255, 248, 238], DEEP = [0, 0, 0, 0, 15, 58, 0, 50, 120, 30, 130, 220, 150, 215, 255, 245, 252, 255]; // the light, from none to all, in the sheet where it touches and where it is far off
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 768, 256];
const { imul, abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
const pick = (stops, at, bits) => { const i = min(3, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const many = (v) => (67108864 / v) | 0; // lenses to an LED, 262144 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(257), sum: ints(2050), one: ints(1025), ink: new Uint8Array(3072), cu: ints(561), cv: ints(561), k: ints(4), want: ints(4), first: 1, us: 0, swell: 0, way: 0, lean: 0, ph: 0, slid: 0, ask: 0, age: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 1; i < 1025; i++) s.one[i] = (4194304 / i) | 0;
  for (let n = 0; n < 2049; n++) { // two lights, a short rise and a long fall each, added up so that any stretch of them is one subtraction
    const i = (n + 512) & 1023, z = 1024 - i;
    s.sum[n + 1] = s.sum[n] + ((i < 24 ? (i * 511) / 24 : (z * (z + 1000)) / 3913) | 0);
  }
  for (let i = 0; i < 512; i++) { // from no light to all of it
    const v = i * 5, j = (v >> 9) * 3, g = v & 511;
    for (let z = 0; z < 3; z++) s.ink[i * 6 + z] = (NEAR[j + z] * (512 - g) + NEAR[j + 3 + z] * g) >> 9, s.ink[i * 6 + 3 + z] = (DEEP[j + z] * (512 - g) + DEEP[j + 3 + z] * g) >> 9;
  }
  const some = () => Math.floor(Math.random() * 4294967296) >>> 16;
  s.swell = 45056 + (some() >> 3), s.way = some(), s.lean = some(), s.ph = imul(38200 + (some() >> 3), 65536); // it opens with a large lens lying low in the middle and the light just come up in it
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += ((d / 8) | 0) || Math.sign(d); }
  s.swell = (s.swell + 95) & 65535, s.way = (s.way + 23) & 65535, s.lean = (s.lean + 17) & 65535, s.ph = (s.ph + DRIFT) | 0;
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
// Whatever does not change over the panel in one frame
function lay(s) {
  const { k } = s, k3 = k[2] + 256, k4 = k[3] + 256, sway = (wave(s, s.lean) * SWAY) >> 14, lean = pick(TILT, k4, 7) + sway, way = OFF + sway + ((wave(s, s.way) * TURN) >> 14), line = pick(LINE, k3, 8) * PITCH;
  s.far = pick(FAR, k[0] + 256, 7), s.high = pick(SWELL, k[0] + 256, 7), s.rim = pick(RIM, k[1], 8), s.base = pick(BASE, k[1], 8), s.fold = pick(FOLD, k[1], 8);
  s.cx = pick(ROUND, k3, 8), s.cy = pick(SADDLE, k3, 8), s.wide = pick(WIDE, k4, 7), s.tall = pick(TALL, k4, 7), s.iw = many(s.wide), s.ih = many(s.tall), s.along = pick(ALONG, k4, 7);
  s.cr = wave(s, lean + 16384), s.sr = wave(s, lean), s.ax = (line * (wave(s, way + 16384) >> 2)) >> 12, s.ay = (line * (wave(s, way) >> 2)) >> 12;
  s.fine = (40263680 / max(s.far, 6000) | 0) >> 5;
}
// Which lens a place on the sheet is in, 65536 to a lens, and which quarter of it where they are folded, as one number
function under(s, u, v) {
  const i = u >> 16, w = (v + imul(i, BRICK)) | 0;
  s.i = i, s.j = w >> 16, s.q = s.fold ? ((u >> 15) & 1) | ((w >> 14) & 2) : 3;
  return imul(i, 262144) | ((s.j & 65535) << 2) | s.q;
}
// That lens, and how far off it is
function lens(s) {
  const { i, j, q } = s;
  let push = 256, d = s.far + ((((wave(s, imul(i, NEXT) + imul(j, ABOVE) + s.swell) * s.high) >> 14) * s.far) >> 12);
  if (s.age) {
    const a = (((((i << 16) + 32768 - s.slid) | 0) >> 8) * (s.wide >> 8)) >> 8, b = (((((j << 16) + 32768 - imul(i, BRICK)) | 0) >> 8) * (s.tall >> 8)) >> 8, t = s.age - (max(abs(a), abs(b)) >> 1);
    const e = t < 0 || t >= UP ? 0 : t < DOWN ? (t * 256 / DOWN) | 0 : t < HELD ? 256 : ((UP - t) * 256 / (UP - HELD)) | 0;
    push = 256 - ((e * e * (768 - 2 * e)) >> 16), d = (d * push) >> 8;
  }
  return { i, j, sx: q & 1 ? 1 : -1, sy: q & 2 ? 1 : -1, d, push, focus: (max(0, 4096 - abs(d - 4096)) * SHADE) >> 12 };
}
// Through that lens at a corner of the grid: where on the light it looks, how much of the light it takes in to either side, how bright that is, and how cold. The colour goes by the swell itself and not by the lens, so it runs on from one lens to the next
function look(s, l, n) {
  const { d } = l, px = (n % 17) * 1024 - 8064, py = ((n / 17) | 0) * 1024 - 16256;
  const X = ((s.cu[n] - (l.i << 16)) | 0) - 32768, Y = ((s.cv[n] + imul(l.i, BRICK) - (l.j << 16)) | 0) - 32768, X2 = ((X >> 2) * (X >> 2)) >> 11, Y2 = ((Y >> 2) * (Y >> 2)) >> 11, r = X2 + Y2; // 32768 from its middle to its rim
  const m = (d * (s.base + ((s.rim * (s.rim < 0 ? r - (((X2 >> 3) * (Y2 >> 3)) >> 9) : r - ((((r >> 2) * (r >> 2)) >> 11) * 205 >> 10))) >> 15))) >> 12;
  const mx = (m * ACROSS) >> 8, my = (m * s.along) >> 8, bx = X + (((2 * l.sx * X - 32768 - X) * s.fold) >> 8), by = Y + (((2 * l.sy * Y - 32768 - Y) * s.fold) >> 8);
  const fx = (((bx * s.wide) >> 18) * (mx >> 2)) >> 12, fy = (((by * s.tall) >> 18) * (my >> 2)) >> 12;
  const ux = px - ((fx * s.cr - fy * s.sr) >> 10), uy = py - ((fx * s.sr + fy * s.cr) >> 10), vx = ux >> 4, vy = uy >> 4;
  const g = min(65535, abs((s.ax >> 8) + ((s.cx * vx) >> 11)) + abs((s.ay >> 8) + ((s.cy * vy) >> 11)));
  const h = clip((((g * ((max(abs(4096 - mx), abs(4096 - my)) + 2 * abs(m - ((d * s.base) >> 12)) + ((abs(m) * s.fold) >> 8) + 1200) >> 6)) >> 6) * 26) >> 6, 40, 32767);
  const dim = ((256 - min(DARK, (h * s.fine) >> 12)) * (256 - ((l.focus * ((Y + 32768) >> 8)) >> 8))) >> 8;
  const high = wave(s, (imul(s.cu[n] >> 4, HUE) >> 12) + (imul(s.cv[n] >> 4, ABOVE) >> 12) + s.swell - 18150), cold = clip((((s.far + ((((high * s.high) >> 14) * s.far) >> 12)) * l.push >> 8) - WARM) >> 4, 0, 256); // 18150 is half a lens over and half a lens down
  return [(Math.floor((ux * s.ax + uy * s.ay + vx * vx * s.cx + vy * vy * s.cy) / 65536) + (s.ph >>> 16)) | 0, h, dim, cold];
}
export function draw(display, params) {
  const s = params.st, { sum, one, ink, cu, cv } = s;
  lay(s);
  for (let n = 0; n < 561; n++) { // where in the sheet every fourth LED over and down is
    const px = (n % 17) * 1024 - 8064, py = ((n / 17) | 0) * 1024 - 16256, qy = (py * s.cr - px * s.sr) >> 14, qx = ((px * s.cr + py * s.sr) >> 14) + (((qy >> 4) * (qy >> 4) * BOW) >> 16);
    cu[n] = ((qx * s.iw) >> 10) + s.slid, cv[n] = (qy * s.ih) >> 10;
  }
  for (let by = 0; by < H; by += 4) for (let bx = 0; bx < W; bx += 4) { // four LEDs by four, and in them every lens that shows there
    const n = (by >> 2) * 17 + (bx >> 2), u = cu[n], v = cv[n], uX = ((cu[n + 1] - u) | 0) >> 2, uY = ((cu[n + 17] - u) | 0) >> 2, vX = (cv[n + 1] - v) >> 2, vY = (cv[n + 17] - v) >> 2;
    const here = new Map(), all = under(s, u, v), whole = [1, 17, 18].every((m) => under(s, cu[n + m], cv[n + m]) === all);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const name = whole ? all : under(s, (u + x * uX + y * uY) | 0, v + x * vX + y * vY);
      let l = here.get(name);
      if (!l) {
        l = lens(s);
        const a = look(s, l, n), b = look(s, l, n + 1), c = look(s, l, n + 17), e = look(s, l, n + 18);
        l.on = a.map((v, z) => [imul(v, 16), imul(b[z] - v, 4), imul(c[z] - v, 4), (e[z] - b[z] - c[z] + v) | 0]);
        here.set(name, l);
      }
      const [at, h, dim, cold] = l.on.map(([v, over, down, both]) => (v + imul(over, x) + imul(down, y) + imul(both, x * y)) >> 4);
      const mid = (at & 65535) + 32768, from = (mid - h) >> 6, to = (mid + h) >> 6, warm = 256 - cold;
      const light = (((imul(sum[to] - sum[from], one[to - from]) >>> 14) * dim) >> 16) * 6; // the mean of the light it takes in
      display.setPixel(bx + x, by + y, (ink[light] * warm + ink[light + 3] * cold) >> 8, (ink[light + 1] * warm + ink[light + 4] * cold) >> 8, (ink[light + 2] * warm + ink[light + 5] * cold) >> 8);
    }
  }
}
