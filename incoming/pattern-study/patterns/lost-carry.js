// ===== Patternflow pattern =====
// Title:   Lost Carry
// Family:  carry
// Idea:    x
// Round:   771
// ===============================
// @matrix 64x128
// @knobs Lose=-1..2, Stride=0..15, Slope=-1..2, Arch=0..1
// Buttons: K1 tap turns the places over, so what was carried is lost and what was lost is carried, and then back
//
const W = 64, H = 128, STEP = 16667; // sixty steps a second
const BEAT = 6, REST = [24, 36, 52, 80, 128]; // steps to a beat, and how many beats a line stays lit: every other one, every fourth, eighth and sixteenth, and one in sixteen
const SLOPE = [0, 154, 420, 800], SWAY = 40, BOW = 28; // K3's stops, 256 for one row down to a column across, how far that sways, and how bent the line is with K4 all the way up
const CUT = 400, TIP = 110, SLAT = 700; // how steep the cuts lie, how far that sways, and how much steeper they get in the last third of K1
const FULL = 96, FRESH = 31, HEAD = 12; // how bright a line is of 127, how much brighter one just struck is, and for how many steps
const SMEAR = [256, 187, 155, 136, 123, 113, 106, 99]; // how bright a light is that is drawn over so many rows more than one
const RIGHT = [0, 0, 0, 34, 34, 38, 104, 104, 110, 206, 206, 210, 255, 255, 255], WRONG = [0, 0, 0, 14, 4, 84, 44, 22, 214, 112, 116, 255, 232, 238, 255]; // light that lands where the sum says, and light that does not
const LOW = [-256, 0, -256, 0], HIGH = [512, 3840, 512, 256], FAST = [6, 32, 6, 2];
const { imul, abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: new Uint8Array(W * H), ink: new Uint8Array(768), sine: ints(256), k: ints(4), was: ints(4), want: ints(4), now: ints(6), old: ints(6), first: 1, us: 0, n: 0, sub: 0, base: 0, ask: 0, tie: 0, goal: 0, hold: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 256; i++) { // from no light to all of it, for either of the two
    const c = i > 127 ? WRONG : RIGHT, v = (i & 127) * 4, j = min(3, v >> 7), g = v - (j << 7), most = j < 3 ? 128 : 124;
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = ((c[j * 3 + z] * (most - g) + c[j * 3 + 3 + z] * g) / most) | 0;
  }
  s.n = Math.floor(Math.random() * 4294967296) >>> 16, s.base = Math.floor(Math.random() * 4294967296) >>> 17;
}
// What the knobs make of the sum: how far it goes on a beat, how it slopes, how it is bent, how steep the cuts are, and how far a lost carry sets a light back, 64 rows for the highest place and 32 for the next
function lay(s) {
  const { k, now, old } = s, at = k[2] + 256, i = min(2, at >> 8), turn = (s.tie * s.tie * (768 - 2 * s.tie)) >> 16;
  old.set(now);
  now[0] = 256 + ((k[1] * 258) >> 8), now[1] = SLOPE[i] + (((SLOPE[i + 1] - SLOPE[i]) * (at - (i << 8))) >> 8), now[2] = (k[3] * BOW) >> 2, now[3] = CUT + ((max(0, k[0] - 256) * SLAT) >> 8);
  for (let m = 0; m < 2; m++) { const q = clip(k[0] + 256 - m * 256, 0, 256); now[4 + m] = (q + (((256 - 2 * q) * turn) >> 8)) * (64 >> m); }
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (s.ask && !s.goal && !s.tie) s.ask = 0, s.goal = 256, s.hold = 90;
  if (s.tie !== s.goal) s.tie += s.tie < s.goal ? 8 : -8;
  else if (s.hold) s.hold--;
  else s.goal = 0;
  lay(s);
  if (++s.sub === BEAT) s.sub = 0, s.n = (s.n + 1) & 16777215, s.base = (s.base + s.now[0]) & 32767;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) s.first = 0, lay(s), lay(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { lit, ink, now, old } = s, [stride, lean, bow, cut] = now, go = now.map((v, i) => abs(v - old[i]) * 2);
  const off = [0, now[5], now[4], now[4] + now[5]].map((v) => (v + 128) >> 8), slide = [0, go[5], go[4], go[4] + go[5]];
  lit.fill(0);
  for (let j = REST[4] - 1; j >= 0; j--) { // every line that may still be lit, the oldest first
    const n = (s.n - j) & 16777215, rest = REST[n & 1 ? 0 : n & 2 ? 1 : n & 4 ? 2 : n & 8 ? 3 : 4] * BEAT, age = j * BEAT + s.sub;
    if (age >= rest) continue;
    const u = 256 - ((age * 256 / rest) | 0), v = ((u * (192 + (u >> 2)) * FULL) >> 16) + (age < HEAD ? ((HEAD - age) * FRESH / HEAD) | 0 : 0);
    if (!v) continue;
    const tip = cut + ((s.sine[(((n * 3) >> 3) + 90) & 255] * TIP) >> 14), slope = lean - tip + ((s.sine[(n >> 1) & 255] * SWAY) >> 14), from = imul(n, 21), top = 20 - (imul(n, 13) >> 8), b = ((s.base - imul(j, stride)) >> 8) & 127, late = imul(j, go[0]);
    for (let x = 0; x < W; x++) {
      const c = (x - 50) * (x - 50), a = ((slope * (x - 28) + ((bow * c) >> 6) + from) >> 8) & 127;
      const sum = ((a & 79) + (b & 79)) ^ ((a ^ b) & 48), lost = (((a & b) | ((a | b) & ~sum)) >> 4) & 3; // added with nothing handed on out of two of the places, and which of them had something to hand on
      const back = off[lost], far = min(7, (late + abs(x - 28) * go[1] + ((c * go[2]) >> 6) + slide[lost]) >> 8), y = a + b - back + top + ((tip * (x - 32)) >> 8) - (far >> 1), w = (v * SMEAR[far]) >> 8, ink7 = back ? w | 128 : w; // turned by hand, a light is drawn along the way it has just come
      for (let i = 0; i <= far; i++) { const p = ((y + i) & 127) * W + x; if (w > (lit[p] & 127)) lit[p] = ink7; }
    }
  }
  for (let i = 0; i < W * H; i++) { const c = lit[i] * 3; display.setPixel(i & 63, i >> 6, ink[c], ink[c + 1], ink[c + 2]); }
}
