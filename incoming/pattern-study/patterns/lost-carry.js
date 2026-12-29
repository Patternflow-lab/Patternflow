// ===== Patternflow pattern =====
// Title:   Lost Carry
// Family:  carry
// Idea:    x
// Round:   771
// ===============================
// @matrix 64x128
// @knobs Lose=-1..1, Apart=0..6, Slope=-1..2, Arch=0..1
// Buttons: K1 tap turns the places over, so what was carried is lost and what was lost is carried, and then back
//
const W = 64, H = 128, STEP = 16667; // sixty steps a second
const BEAT = 6, REST = [24, 36, 52, 80, 128]; // steps to a beat, and how many beats a line stays lit: every other one, every fourth, eighth and sixteenth, and one in sixteen
const SLOPE = [-230, 154, 420, 800], STRIDE = [130, 768, 820, 860], FAN = [0, 24, 210, 390], WAVE = [0, 5200, 6500, 8500, 10500, 9300, 7300, 6000, 5200], TURN = [150, 165, 185, 215, 260, 330, 420, 510, 590]; // K3's stops, 256 for one row down to a column across. K2's, how far one line is turned from the next. K4's, how high the line is bent, 256 to a row, and how much of a turn that takes from one column to the next, 65536 for a whole one, over 4
const CUT = [120, 420, 300], TIP = 170, SWING = 30000; // how steep the cuts lie, how far that sways, how much steeper they get with K1, and how far their ends lean one way and the other
const FULL = 112, FRESH = 15, HEAD = 12; // how bright a line is of 127, how much brighter one just struck is, and for how many steps
const GLOW = [256, 150, 96, 56]; // how bright the rows behind a line are
const SMEAR = [256, 160, 120, 100, 86, 76, 69, 63]; // how bright a light is that is drawn over so many rows more than one
const RIGHT = [0, 0, 0, 34, 34, 38, 104, 104, 110, 206, 206, 210, 255, 255, 255], WRONG = [0, 0, 0, 14, 4, 84, 44, 22, 214, 112, 116, 255, 232, 238, 255]; // light that lands where the sum says, and light that does not
const LOW = [-256, 0, -256, 0], HIGH = [256, 1536, 512, 256], FAST = [6, 12, 6, 2];
const { imul, abs, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { lit: new Uint8Array(W * H), ink: new Uint8Array(768), sine: ints(256), k: ints(4), want: ints(4), now: ints(5), old: ints(5), bend: ints(W), bent: ints(W), first: 1, us: 0, n: 0, sub: 0, base: 0, ask: 0, tie: 0, goal: 0, hold: 0 };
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
// What the knobs make of the sum: how far it goes on a beat, how far one line is turned from the next, how steep the cuts are, how far a lost carry sets a light back, 64 rows for the highest place and 32 for the next, and the line itself
function lay(s) {
  const { k, now, old, bend, bent } = s, turn = (s.tie * s.tie * (768 - 2 * s.tie)) >> 16, lean = pick(SLOPE, k[2] + 256, 8), high = pick(WAVE, k[3], 5), round = pick(TURN, k[3], 5) * 4;
  old.set(now), bent.set(bend);
  now[0] = pick(STRIDE, k[1], 9), now[1] = pick(FAN, k[1], 9), now[2] = pick(CUT, k[0] + 256, 8);
  for (let m = 0; m < 2; m++) { const q = clip(k[0] + 256 - m * 256, 0, 256); now[3 + m] = (q + (((256 - 2 * q) * turn) >> 8)) * (64 >> m); }
  for (let x = 0; x < W; x++) bend[x] = lean * (x - 28) + ((high * (16384 - wave(s, 16384 + (52 - x) * round))) >> 14);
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
  const s = params.st, { lit, ink, now, old, bend, bent } = s, [stride, fan, cut] = now, go = now.map((v, i) => abs(v - old[i]) * 5);
  const off = [0, now[4], now[3], now[3] + now[4]].map((v) => (v + 128) >> 8), slide = [0, go[4], go[3], go[3] + go[4]];
  lit.fill(0);
  for (let j = REST[4] - 1; j >= 0; j--) { // every line that may still be lit, the oldest first
    const n = (s.n - j) & 16777215, rest = REST[n & 1 ? 0 : n & 2 ? 1 : n & 4 ? 2 : n & 8 ? 3 : 4] * BEAT, age = j * BEAT + s.sub;
    if (age >= rest) continue;
    const u = 256 - ((age * 256 / rest) | 0), v = ((u * (384 - (u >> 1)) * FULL) >> 16) + (age < HEAD ? ((HEAD - age) * FRESH / HEAD) | 0 : 0);
    if (!v) continue;
    const tip = cut + ((wave(s, imul(n, 96)) * TIP) >> 14), turned = (wave(s, imul(n, 1810)) * fan) >> 14, slope = turned - tip, lead = ((wave(s, imul(n, 128)) * SWING) >> 14) + imul(n, 21), b = (s.base - imul(j, stride) - lead) >> 8, late = imul(j, go[0]), top = 20 + (imul(n, 8) >> 8);
    for (let x = 0; x < W; x++) {
      const a = (slope * (x - 28) + bend[x] + lead) >> 8, sum = ((a & 79) + (b & 79)) ^ ((a ^ b) & 48), lost = (((a & b) | ((a | b) & ~sum)) >> 4) & 3; // added with nothing handed on out of two of the places, and which of them had something to hand on
      const back = off[lost], run = late + abs(bend[x] - bent[x]) * 5 + abs(x - 28) * go[1] + slide[lost], far = min(7, run >> 8), y = a + b - back + top + ((tip * (x - 28)) >> 8), w = (v * SMEAR[min(7, (run + abs(x - 28) * go[2] * 3) >> 8)]) >> 8, tint = back ? 128 : 0; // turned by hand, a light is drawn along the way it has just come
      for (let i = 0; i < far + 4; i++) { const l = i > far ? (w * GLOW[i - far]) >> 8 : w, p = ((y - i) & 127) * W + x; if (l > (lit[p] & 127)) lit[p] = l | tint; }
    }
  }
  for (let i = 0; i < W * H; i++) { const c = lit[i] * 3; display.setPixel(i & 63, i >> 6, ink[c], ink[c + 1], ink[c + 2]); }
}
