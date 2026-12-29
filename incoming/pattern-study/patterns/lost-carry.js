// ===== Patternflow pattern =====
// Title:   Lost Carry
// Family:  carry
// Idea:    x
// Round:   771
// ===============================
// @matrix 64x128
// @knobs Lose=-2..1, Stride=0..14, Slope=-1..2, Arch=0..1
// Buttons: K1 tap turns the places over, so what was carried is lost and what was lost is carried, and then back
//
const W = 64, H = 128, STEP = 16667; // sixty steps a second
const BEAT = 6, REST = [24, 36, 52, 80, 128]; // steps to a beat, and how many beats a line stays lit: every other one, every fourth, eighth and sixteenth, and one in sixteen
const SLOPE = [0, 154, 420, 1100], SWAY = 40, BOW = 30, SLANT = 200, TIP = 220; // K3's stops, 256 for one row down to a column across, how far that sways, how bent the line is with K4 all the way up, and how steep the cuts lie and how far that sways
const FRESH = 31, HEAD = 12; // how much brighter than the rest a line just struck is, and for how many steps
const RIGHT = [0, 0, 0, 34, 34, 38, 104, 104, 110, 206, 206, 210, 255, 255, 255], WRONG = [0, 0, 0, 14, 4, 84, 44, 22, 214, 112, 116, 255, 232, 238, 255]; // light that lands where the sum says, and light that does not
const LOW = [-512, 0, -256, 0], HIGH = [256, 3584, 512, 256], FAST = [8, 32, 8, 3];
const { imul, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
export function setup(params) {
  const s = params.st = { lit: new Uint8Array(W * H), ink: new Uint8Array(768), sine: new Int32Array(256), run: new Int32Array(W), k: new Int32Array(4), want: new Int32Array(4), first: 1, us: 0, n: 0, sub: 0, base: 0, ask: 0, tie: 0, goal: 0, hold: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 256; i++) { // from no light to all of it, for either of the two
    const c = i > 127 ? WRONG : RIGHT, v = (i & 127) * 4, j = min(3, v >> 7) * 3, g = v - ((j / 3) << 7);
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (c[j + z] * (124 - g) + c[j + 3 + z] * g) / 124;
  }
  s.n = Math.floor(Math.random() * 4294967296) >>> 16, s.base = Math.floor(Math.random() * 4294967296) >>> 17;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (s.ask && !s.goal && !s.tie) s.ask = 0, s.goal = 256, s.hold = 90;
  if (s.tie !== s.goal) s.tie += s.tie < s.goal ? 8 : -8;
  else if (s.hold) s.hold--;
  else s.goal = 0;
  if (++s.sub === BEAT) s.sub = 0, s.n = (s.n + 1) & 16777215, s.base = (s.base + 256 + s.k[1]) & 32767;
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
  const s = params.st, { lit, ink, run, k } = s, at = k[2] + 256, i3 = min(2, at >> 8), lean = SLOPE[i3] + (((SLOPE[i3 + 1] - SLOPE[i3]) * (at - (i3 << 8))) >> 8);
  const stride = 256 + k[1], turn = (s.tie * s.tie * (768 - 2 * s.tie)) >> 16, off = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 3; i++) { // how far a lost carry sets a light back, 64 rows for the highest place, 32 and 16
    const q = clip(k[0] + 512 - i * 256, 0, 256), back = ((q + (((256 - 2 * q) * turn) >> 8)) * (64 >> i) + 128) >> 8;
    for (let m = 0; m < 8; m++) if ((m << i) & 4) off[m] += back;
  }
  lit.fill(0);
  for (let j = REST[4] - 1; j >= 0; j--) { // every line that may still be lit, the oldest first
    const n = (s.n - j) & 16777215, rest = REST[n & 1 ? 0 : n & 2 ? 1 : n & 4 ? 2 : n & 8 ? 3 : 4] * BEAT, age = j * BEAT + s.sub;
    if (age >= rest) continue;
    const u = 256 - ((age * 256 / rest) | 0), v = ((u * (192 + (u >> 2)) * 96) >> 16) + (age < HEAD ? ((HEAD - age) * FRESH / HEAD) | 0 : 0);
    if (!v) continue;
    const slope = lean + ((s.sine[(n >> 1) & 255] * SWAY) >> 14), tip = SLANT + ((s.sine[(n * 3 >> 3) + 90 & 255] * TIP) >> 14), from = imul(n, 21), top = 20 - (imul(n, 13) >> 8), b = ((s.base - imul(j, stride)) >> 8) & 127;
    for (let x = 0; x < W; x++) {
      const a = (((slope - tip) * (x - 24) + ((k[3] * BOW * (x - 40) * (x - 40)) >> 8) + from) >> 8) & 127;
      const sum = ((a & 71) + (b & 71)) ^ ((a ^ b) & 56), lost = (((a & b) | ((a | b) & ~sum)) >> 3) & 7; // added with nothing handed on out of three of the places, and which of them had something to hand on
      const back = off[lost], y = (a + b - back + top + ((tip * (x - 32)) >> 8)) & 127, p = y * W + x;
      if (v > (lit[p] & 127)) lit[p] = back ? v | 128 : v;
    }
  }
  for (let i = 0; i < W * H; i++) { const c = lit[i] * 3; display.setPixel(i & 63, i >> 6, ink[c], ink[c + 1], ink[c + 2]); }
}
