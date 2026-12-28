// ===== Patternflow pattern =====
// Title:   Two-Colourable
// Family:  twocolour
// Idea:    A few long curves run right across the panel and each one is a lamp, but it only shines to one side, and on the other side there is only a breath of the other light. Wherever it crosses another the bright side has to change over, and however the curves wander this always comes out: no bright field ever ends up beside a bright one. One lamp leads and the others are embers. Mostly they run side by side, and now and then two touch, and the field between them closes to a splinter and opens again turned over
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 752, sheet 754; the theorem that the fields between any closed curves need only two colours, and light that falls away from a long lamp as one over the distance, and faster far off (both from memory)
// Round:   754
// ===============================
// @matrix 64x128
// @knobs Cross=-1..1, Curves=0..4, Bend=-1..1, Tint=0..1
// Buttons: K1 tap sends one more curve across the panel, and everything it has passed has changed sides
//
// Knob 1: how the curves cross. They open side by side and cross now and then. All the way down they never do, higher up they cross at any angle, and all the way up they all cross at one place
// Knob 2: how many curves there are, from two to six. It opens at three
// Knob 3: how they run. All the way down they are straight as rulers, and all the way up they swing from side to side
// Knob 4: the two lights. Red and petrol, amber and blue, sea glass and violet, rose and ice, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, MOST = 8, STEP = 4, COLS = W / STEP + 1;
const LIGHT = [ // two lamps, and each from nothing to its hottest
  0, 0, 0, 54, 0, 10, 160, 4, 18, 244, 46, 20, 255, 150, 90, 255, 242, 222, 0, 0, 0, 0, 18, 26, 6, 66, 82, 60, 138, 154, 150, 206, 212, 255, 255, 250,
  0, 0, 0, 50, 12, 0, 160, 54, 0, 246, 130, 14, 255, 206, 110, 255, 248, 224, 0, 0, 0, 4, 6, 50, 6, 30, 150, 20, 100, 230, 130, 200, 250, 240, 250, 255,
  0, 0, 0, 0, 26, 34, 0, 96, 96, 20, 190, 150, 160, 246, 196, 250, 255, 236, 0, 0, 0, 22, 0, 56, 80, 14, 150, 150, 60, 236, 214, 160, 255, 248, 240, 255,
  0, 0, 0, 46, 0, 34, 150, 0, 76, 240, 40, 110, 255, 150, 170, 255, 240, 236, 0, 0, 0, 0, 20, 40, 0, 74, 110, 60, 160, 200, 170, 232, 246, 250, 255, 255,
  0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250, 0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250,
];
const LEAN = [1450, 1770, 1210, 1610, 1350, 1900, 1150, 0], SLIDE = [2110, 1670, 2460, 1890, 2650, 1780, 2250, 0], RUN = [2210, -2690, 3010, -2030, 2470, -3190, 2830, 2600]; // how fast each curve leans and slides and runs along itself, all different, so no picture comes round again
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); }; // 16384 is one
const apart = (k) => 170 - ((k * (k < 0 ? 86 : 170)) >> 8); // how much they keep to one way, 256 for never crossing
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, hush: 9999, over: 0, taps: 0, sin: ints(1024), seed: ints(32), glow: ints(2048), level: ints(128), one: ints(1024), two: ints(1024), at: ints(MOST), cs: ints(MOST), sn: ints(MOST), sway: ints(MOST), beat: ints(MOST), hour: ints(MOST), run: ints(MOST), power: ints(MOST), d: ints(MOST), go: ints(MOST), who: ints(MOST), down: ints(MOST), tilt: ints(MOST), knot: ints(MOST * COLS), next: ints(MOST * COLS), shine: ints(MOST * COLS), soon: ints(MOST * COLS) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 2048; i++) s.glow[i] = div(div(4096 * 88, 88 + i) * 320, 320 + i); // sixteen to an LED. Half gone four LEDs away, and faster further off
  for (let i = 0; i < 128; i++) { const v = 65536 + i * i * 64; let r = 256; while (r * r < v) r++; s.level[i] = div(65536, r); } // how much nearer a steep curve is than it looks, by its slope in thirty-seconds
  for (let i = 0; i < 32; i++) s.seed[i] = Math.floor(Math.random() * 4294967296) >>> 16;
  for (let i = 0; i < MOST; i++) s.run[i] = s.seed[17 + i] << 8;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  const near = apart(s.k[0]);
  for (let i = 0; i < MOST; i++) s.run[i] += d * (RUN[i] + (((RUN[0] - RUN[i]) * near) >> 8) + ((sine(s, (s.run[0] >> 8) - (s.run[i] >> 8)) * near) >> 9)); // each at its own pace, but the less they cross the harder the first one pulls the rest into step
  if (s.hush < 1800) { s.hush += d; if (s.hush >= 1800) s.hush = 9999, s.over ^= 1; } // it is off the panel, and what it turned over stays so
  else if (input && input.btnPressed && input.btnPressed[0]) s.hush = 0, s.taps++;
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 36 + i] * (256 - f) + LIGHT[l * 36 + 36 + i] * f) >> 8;
  for (let i = 0, left = 65536; i < 1024; i++, left -= (left * 7) >> 11) { // the more light there already is, the less one more lamp adds
    const q = ((65536 - left) * 5) >> 6, j = Math.min(4, q >> 10) * 3, h = q - ((j / 3) << 10);
    let a = 0, b = 0;
    for (let z = 2; z >= 0; z--) a = (a << 10) | ((one(j + z) * (1024 - h) + one(j + 3 + z) * h) >> 10), b = (b << 10) | ((one(18 + j + z) * (1024 - h) + one(21 + j + z) * h) >> 10);
    s.one[i] = a, s.two[i] = b;
  }
}
function lay(s) { // where the curves are now
  const cross = s.k[0], near = apart(cross), meet = Math.max(0, cross * 2 - 256), many = 512 + (s.k[1] >> 1) + Math.max(0, s.k[1] - 512), n = (many + 255) >> 8;
  const bend = s.k[2] < 0 ? 256 + s.k[2] : 256 + ((s.k[2] * 460) >> 8), base = s.seed[0] + turn(s, 460);
  for (let i = 0; i < n; i++) {
    const spread = i * 25033 - ((i * 25033 + 16384) & ~32767), lean = (sine(s, turn(s, LEAN[i]) + s.seed[1 + i]) * 2400) >> 14; // a golden turn on from the last, and leaning a little
    const way = base + spread + lean - (((spread + lean) * ((near * near) >> 8)) >> 8), c = sine(s, way + 16384), q = sine(s, way), reach = 5200 + ((Math.abs(q) * 5600) >> 14);
    const slid = (sine(s, turn(s, SLIDE[i]) + s.seed[9 + i]) * reach) >> 14, rank = div((many - 256 - i * 512) * 12800, many) + (slid >> 2);
    let o = slid + (((rank - slid) * near) >> 8) - ((slid * meet * 15) >> 12);
    if (i === n - 1) o -= ((((n << 8) - many) * ((n << 8) - many)) * 5) >> 3; // the last one waits outside, and all of the panel is on its lit side
    const own = 1500 + ((s.seed[17 + i] * 1700) >> 16), often = 400 + ((s.seed[24 + i] * 260) >> 16);
    s.cs[i] = c, s.sn[i] = q;
    s.sway[i] = ((own + (((2300 - own) * near) >> 8)) * bend) >> 8, s.beat[i] = often + (((500 - often) * near) >> 8), s.hour[i] = s.run[i] >> 8;
    s.at[i] = o - ((((s.sway[i] * sine(s, s.hour[i])) >> 14) * meet) >> 8);
    const lead = (sine(s, turn(s, 1650) + div(i * 16777216, many)) + 16384) >> 1; // the lead goes round
    s.power[i] = ((116 + ((((lead * lead) >> 14) * 420) >> 14)) * (420 - ((many * 26) >> 8))) >> 8; // and the more there are the less each one gives
  }
  if (s.hush < 1800) { // the one a tap sends across
    const way = s.seed[8] + s.taps * 25033, t = div(s.hush * 256, 1800);
    s.cs[n] = sine(s, way + 16384), s.sn[n] = sine(s, way), s.at[n] = (t - 128) * 220, s.sway[n] = (2300 * bend) >> 8, s.beat[n] = 480, s.hour[n] = s.run[7] >> 8, s.power[n] = ease(clip(Math.min(t, 256 - t) * 6, 0, 256)) + (ease(clip(Math.min(t, 256 - t) * 6, 0, 256)) >> 1);
    return n + 1;
  }
  return n;
}
function rows(s, n, y) { // how far off each curve is along one row, 4096 to an LED, at every fourth LED, and what light it sends there
  const { at, cs, sn, sway, beat, hour, power, level, glow, next, soon } = s, yy = y * 2 - 127;
  for (let i = 0; i < n; i++) for (let j = 0; j < COLS; j++) {
    const xx = j * STEP * 2 - 63, a = ((((yy * cs[i] - xx * sn[i]) >> 8) * beat[i]) >> 7) + hour[i];
    const steep = ((Math.abs(((sway[i] * beat[i]) >> 8) * s.sin[((a >> 6) + 256) & 1023]) >> 14) * 25) >> 13;
    const v = ((((xx * cs[i] + yy * sn[i]) >> 3) - at[i] * 16 - ((sway[i] * sine(s, a)) >> 10)) * level[Math.min(127, steep)]) >> 8;
    next[i * COLS + j] = v, soon[i * COLS + j] = (glow[Math.min(2047, Math.abs(v) >> 8)] * power[i]) >> 8;
  }
}
export function draw(display, params) {
  const s = params.st, { d, go, who, down, tilt, knot, next, shine, soon, power, glow, one, two } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const n = lay(s), all = n * COLS;
  rows(s, n, 0);
  for (let top = 0; top < H; top += STEP) {
    for (let i = 0; i < all; i++) knot[i] = next[i], shine[i] = soon[i];
    rows(s, n, top + STEP);
    for (let j = 0; j < COLS - 1; j++) { // a square of four LEDs by four
      let turned = s.over ? -4096 : 4096, a = 0, b = 0, ar = 0, br = 0, ad = 0, bd = 0, ax = 0, bx = 0, m = 0;
      for (let i = 0; i < n; i++) {
        const o = i * COLS + j, v = knot[o], w = knot[o + 1], t = next[o], u = next[o + 1];
        if (v > 12288 && w > 12288 && t > 12288 && u > 12288 || v < -12288 && w < -12288 && t < -12288 && u < -12288) { // three LEDs off or more, so it is all one side, and its light is as good as straight
          const l = shine[o], r = shine[o + 1] - l, f = soon[o] - l, x = soon[o + 1] - soon[o] - r;
          if (v < 0) turned = -turned;
          if (i & 1) a += l, ar += r, ad += f, ax += x; else b += l, br += r, bd += f, bx += x;
        } else who[m] = i, d[m] = v * 4, go[m] = w - v, down[m] = t - v, tilt[m++] = (u - t - w + v) >> 2;
      }
      for (let y = 0; y < STEP; y++) {
        const up = (ar * 4 + ax * y) >> 2, vp = (br * 4 + bx * y) >> 2;
        let p = a * 4 + ad * y, q = b * 4 + bd * y;
        for (let x = 0; x < STEP; x++, p += up, q += vp) {
          let side = turned, g = p >> 2, h = q >> 2;
          for (let i = 0; i < m; i++) {
            const v = (d[i] + go[i] * x) >> 2, e = v < 0 ? -v : v, l = (glow[Math.min(2047, e >> 8)] * power[who[i]]) >> 8;
            if (e < 2800) side = (side * div(v * 4096, 2800)) >> 12; else if (v < 0) side = -side;
            if (who[i] & 1) g += l; else h += l;
          }
          const lit = (side + 4096) >> 5, dark = ((256 - lit) * 84) >> 8, c = one[Math.min(1023, (g * lit + h * dark) >> 12)] + two[Math.min(1023, (h * lit + g * dark) >> 12)]; // in the dark a little of the other light comes through
          display.setPixel(j * STEP + x, top + y, Math.min(255, c & 1023), Math.min(255, (c >> 10) & 1023), Math.min(255, c >> 20));
        }
        for (let i = 0; i < m; i++) d[i] += down[i], go[i] += tilt[i];
      }
    }
  }
}
