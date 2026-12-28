// ===== Patternflow pattern =====
// Title:   Index of Refraction
// Family:  refract
// Idea:    Light comes through a row of slits and falls through water with a swell running in it. The water bends every line of light off its way, each colour a little further than the last. Where the three still land together the line is white, where they land apart it comes loose into its colours, and where lines crowd over one another the light burns
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 749, sheet 751; light bent by a rippled surface, and the caustics it draws (from memory)
// Round:   751
// ===============================
// @matrix 64x128
// @knobs Swell=-1..1, Lines=0..4, Cross=-1..1, Lamp=0..1
// Buttons: K1 tap throws the three colours apart. Every white line comes open into them, and in three seconds they are together again
//
// Knob 1: how high the swell runs. All the way down the lines lie straight. Turned up they bend, crowd into a bright edge, and at last whole sheets of them slide over one another
// Knob 2: how many lines there are, from eighteen or so to twice as many
// Knob 3: whether the waves run together or across each other. One way the light gathers in long straight bands, the other way the bands bend and break up into short ones
// Knob 4: the three colours the light comes apart into. Orange, sea green and blue; amber, rose and violet; green, grey and violet; red and white; white alone
//
// Four waves cross the lines, and each pushes a point of a line along its own way by its height
// there. The three colours are pushed by 256, 271 and 286 parts, and that is all the colour there
// is. A piece of line has the same light however long it is drawn out, so what is stretched goes
// dim and what is crowded burns, and nothing else is lit or shaded.
//
// The waves run within 56 degrees of straight across the lines. A line is so hardly ever pushed
// back along itself, where it would tie a loop, and folds over its neighbours instead.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, XX = W + 2, YY = H + 2; // a tick is in microseconds, 60 a second. The light is kept with one LED to spare all round
const LAMP = [ // the three colours, from the least bent to the most
  255, 110, 30, 40, 165, 110, 0, 50, 255,
  255, 150, 20, 120, 90, 60, 130, 20, 255,
  0, 220, 140, 120, 110, 120, 140, 20, 255,
  255, 12, 10, 150, 160, 150, 130, 50, 50,
  130, 130, 124, 130, 130, 124, 130, 130, 124,
];
const WIDE = 30, APART = 94; // how much further the last colour is bent than the first, 256 to one, and how much more of that a tap makes, less of it where the water is high or the lines are close
const COS = 15652, SIN = 4842; // the way the lines run, 16384 to one
const WAVES = 4, ASIDE = [-8738, -2549, 4005, 10194]; // how far each wave's way is from straight across the lines, 65536 to a turn
const HIGH = [4126, 3432, 2037, 990], ALONG = [13981, 20165, 28340, 41943], ACROSS = [111848, 161319, 226719, 335544]; // how far each can push, in 256ths of an LED, and what its turn goes on by in 8 LEDs and in a 256th of one. They are 150, 104, 74 and 50 LEDs long
const PACE = [19692, 23648, 28035, 34106]; // and in a tick, the longest the fastest, as in deep water
const CHOP = [-205, -70, 0, 140]; // how knob 3 shares the height out again on its way up, from the long waves to the shortest
const STEP = 2048; // what is worked out is 8 LEDs apart
const STIFF = 4000, BY = 512; // how far from halfway the middle of the 8 may lie and they still be one piece, in 64ths of a 256th of an LED, and how far past the panel light is let go
const LOW = [-256, 0, -256, 0], TOP = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const fall = (x) => { let v = Math.max(0, 32768 - (x >> 1)); for (let i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }; // e to the minus x, x in 256ths, out of 4096
const sine = (s, a) => { const i = (a >>> 22) & 511, v = s.sin[i] + (((s.sin[i + 1] - s.sin[i]) * ((a >>> 6) & 65535)) >> 16); return a > 2147483647 ? -v : v; }; // 2^32 is a turn, 16384 is one
const gapOf = (s) => { const e = 3021 - ((s.k[1] * 1068) >> 10), i = e >> 10, f = e & 1023; return ((1024 + f - ((f * (1024 - f) * 86) >> 18)) << i) >> 2; }; // from one line to the next, in 256ths of an LED: 7.7 LEDs down to 3.8
export function setup(params) {
  const s = params.st = { acc: 0, first: 1, k: ints(4), want: ints(4), sin: ints(513), tone: ints(1024), at: new Uint32Array(WAVES), roll: 0, apart: 0, go: 0, light: [0, 1, 2].map(() => new Uint8Array(XX * YY)), dot: [ints(4), ints(4)], tint: ints(768) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14; s.sin[i] = s.sin[512 - i] = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; }
  for (let i = 0; i < 1024; i++) s.tone[i] = Math.min(255, (4096 - fall((i * i * 11 + i * 1897) >> 8)) >> 4); // how bright so much light looks
  for (let i = 0; i < WAVES; i++) s.at[i] = random();
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const k = s.k, pace = div(65536, 256 + Math.max(0, (k[0] * 230) >> 8) + (Math.max(0, k[1] - 512) >> 3)) * (256 + Math.min(0, (k[2] * 120) >> 8)) >> 8; // high water, waves all one way and lines close together go slower
  for (let i = 0; i < WAVES; i++) s.at[i] += PACE[i] * pace;
  s.roll = (s.roll + div(838861, gapOf(s))) & 65535; // the lines crawl along, three LEDs a second
  s.go -= s.go >> 5, s.apart += (Math.min(8192, s.go) - s.apart) >> 4; // a tap parts the colours in half a second, and they come together again in three. More taps hold them there and part them no further
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], TOP[i]);
  if (s.first) s.k.set(s.want), s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.go = 16384;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function lay(s, B, x0, y0, x1, y1, E) { // a piece of line, four LEDs of it before the water: at every LED it passes, its light is shared by the two on either side
  const flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0), back = flat ? x1 < x0 : y1 < y0, p0 = flat ? (back ? x1 : x0) : back ? y1 : y0, p1 = flat ? (back ? x0 : x1) : back ? y0 : y1, q0 = flat ? (back ? y1 : y0) : back ? x1 : x0, q1 = flat ? (back ? y0 : y1) : back ? x0 : x1;
  const from = Math.max(0, (p0 + 255) >> 8), to = Math.min(flat ? W : H, (p1 + 255) >> 8);
  if (from >= to) return;
  const part = div(16777216, p1 - p0), tilt = ((q1 - q0) * part) >> 8, e = Math.min(65280, (E * (part >> 4)) >> 4), on = flat ? 1 : XX, over = flat ? XX : 1, end = flat ? H : W;
  let q = q0 * 256 + 65536 + (((from * 256 - p0) * tilt) >> 8), o = (from + 1) * on;
  for (let i = from; i < to; i++, q += tilt, o += on) {
    const Q = q >> 16, f = (e * ((q >> 8) & 255)) >> 8, a = o + Q * over;
    if (Q < 0 || Q > end) continue;
    B[a] = Math.min(255, B[a] + ((e - f + 128) >> 8)), B[a + over] = Math.min(255, B[a + over] + ((f + 128) >> 8));
  }
}
export function draw(display, params) {
  const s = params.st, k = s.k, dot = s.dot, wave = [], gap = gapOf(s);
  for (const b of s.light) b.fill(0);
  const high = k[0] < 0 ? 256 + ((k[0] * 236) >> 8) : 256 + ((k[0] * 110) >> 8), cross = k[2] < 0 ? 256 + ((k[2] * 230) >> 8) : 256 + ((k[2] * 45) >> 8);
  const wide = high < 256 ? WIDE : div(WIDE * 256, high), more = div(((s.apart * APART) >> 10) * Math.min(1376, gap), Math.max(256, high) * 86), bent = [256 - more, 256 + (wide >> 1), 256 + wide + more];
  let mx = 0, my = 0;
  for (let i = 0; i < WAVES; i++) {
    const a = (((ASIDE[i] * cross) >> 8) * 65536) >>> 0, u = -sine(s, a), v = sine(s, (a + 1073741824) >>> 0), h = (((HIGH[i] * (256 + ((Math.max(0, k[2]) * CHOP[i]) >> 8))) >> 8) * high) >> 8, q = sine(s, -s.at[i] >>> 0) >> 2, half = sine(s, (ALONG[i] * u) >> 1 >>> 0);
    const w = { x: (h * ((u * COS - v * SIN) >> 14)) >> 8, y: (h * ((u * SIN + v * COS) >> 14)) >> 8, u: ALONG[i] * u, v, c: half * half >> 6, now: 0, next: 0 }; // x and y in 64ths of a 256th
    mx += (w.x * q) >> 18, my += (w.y * q) >> 18, wave.push(w);
  }
  const mu = -(mx * COS + my * SIN) >> 14, mv = -(my * COS - mx * SIN) >> 14, E = root(gap * 16); // the light in the middle of the panel fell in from here
  const push = (d) => { // how far the water pushes the next point of this line
    let x = 0, y = 0;
    for (const w of wave) { const q = w.now >> 16, z = 2 * w.next - w.now - Math.floor((w.c * w.next) / 1048576); x += (w.x * q) >> 12, y += (w.y * q) >> 12, w.now = w.next, w.next = z; } // a sine a step on, from the two before it
    dot[0][d] = x, dot[1][d] = y;
  };
  const past = (X, Y, x, y) => { // the sides of the panel that point is well past, in the first colour and in the last
    let off = 15;
    for (let c = 0; c < 3; c += 2) { const px = X + ((x * bent[c]) >> 14), py = Y + ((y * bent[c]) >> 14); off &= (px < -BY ? 1 : 0) | (px > 16384 + BY ? 2 : 0) | (py < -BY ? 4 : 0) | (py > 32768 + BY ? 8 : 0); }
    return off;
  };
  const out = 5000 + high * 48, across = ((8192 + out) * 17150) >> 14, down = ((16384 + out) * 3465) >> 10, to = div(mv + 18100 + out, gap); // the higher the water, the further off light can come in from
  for (let j = div(mv - 18100 - out, gap); j <= to; j++) {
    const v = j * gap + ((s.roll * gap) >> 16), a = ((v - mv) * 5068) >> 14, b = ((v - mv) * 3310) >> 10, m0 = (mu + Math.max(a - across, -b - down)) >> 11, m1 = (mu + Math.min(a + across, down - b)) >> 11; // where along the line it comes near enough, and where it leaves
    if (m0 > m1) continue;
    for (let i = 0; i < WAVES; i++) { const w = wave[i], a = ((v * w.v) >> 14) * ACROSS[i] + (m0 - 1) * w.u - s.at[i]; w.now = sine(s, a % 4294967296 >>> 0) << 14, w.next = sine(s, (a + w.u) % 4294967296 >>> 0) << 14; }
    let X = 8192 + ((m0 * STEP * COS - v * SIN) >> 14), Y = 16384 + ((m0 * STEP * SIN + v * COS) >> 14);
    push(0), push(1), push(2);
    let was = past(X, Y, dot[0][1], dot[1][1]);
    for (let m = m0; m <= m1; m++, X += STEP * COS >> 14, Y += STEP * SIN >> 14) {
      const x = dot[0], y = dot[1], off = past(X + (STEP * COS >> 14), Y + (STEP * SIN >> 14), x[2], y[2]);
      push(3);
      if (!(was & off)) {
        const bx = (x[0] + x[3] - x[1] - x[2]) >> 4, by = (y[0] + y[3] - y[1] - y[2]) >> 4, one = Math.max(Math.abs(bx), Math.abs(by)) < STIFF ? 2 : 1; // how far the middle is from halfway, on a curve through the four points about it
        for (let c = 0; c < 3; c++) {
          let x0 = X + ((x[1] * bent[c]) >> 14), y0 = Y + ((y[1] * bent[c]) >> 14);
          for (let i = one; i < 3; i += one) {
            const x1 = X + ((STEP * COS * i) >> 15) + (((i > 1 ? x[2] : ((x[1] + x[2]) >> 1) - bx) * bent[c]) >> 14), y1 = Y + ((STEP * SIN * i) >> 15) + (((i > 1 ? y[2] : ((y[1] + y[2]) >> 1) - by) * bent[c]) >> 14);
            if (!((x0 < -256 && x1 < -256) || (y0 < -256 && y1 < -256) || (x0 >= 16384 && x1 >= 16384) || (y0 >= 32768 && y1 >= 32768))) lay(s, s.light[c], x0, y0, x1, y1, E * one);
            x0 = x1, y0 = y1;
          }
        }
      }
      for (let i = 0; i < 3; i++) x[i] = x[i + 1], y[i] = y[i + 1];
      was = off;
    }
  }
  const l = Math.min(3, k[3] >> 6), f = clip((k[3] * 4 - l * 256 - 64) * 2, 0, 256), ink = (i) => (LAMP[l * 9 + i] * (256 - f) + LAMP[l * 9 + 9 + i] * f) >> 8;
  for (let c = 0; c < 3; c++) for (let i = 0; i < 256; i++) s.tint[c * 256 + i] = ((ink(c * 3) * i) >> 8) | (((ink(c * 3 + 1) * i) >> 8) << 10) | (((ink(c * 3 + 2) * i) >> 8) << 20);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y + 1) * XX + x + 1, c = s.tint[s.light[0][o]] + s.tint[256 + s.light[1][o]] + s.tint[512 + s.light[2][o]]; display.setPixel(x, y, s.tone[c & 1023], s.tone[(c >> 10) & 1023], s.tone[c >> 20]); }
}
