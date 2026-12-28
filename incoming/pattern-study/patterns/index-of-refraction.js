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
// Buttons: K1 tap stills the water. The lines swing over and back, lie straight for a moment, and another swell comes in
//
// Knob 1: how high the swell runs. All the way down the lines lie straight. Turned up they bend, crowd into a bright edge, and at last whole sheets of them slide over one another
// Knob 2: how many lines there are, from fifteen or so to a close weave
// Knob 3: whether the waves run together or across each other. One way the light gathers in long straight bands, the other way the bands bend and break up into short ones
// Knob 4: the three colours the light comes apart into. Orange, sea green and blue; amber, rose and violet; green, grey and violet; red and white; white alone
//
// Every line is a row of points 2 LEDs apart. Four waves cross it, and each pushes a point along
// its own way by its height there. The three colours are pushed by 256, 271 and 286 parts, and that
// is all the colour there is. A piece of line has the same light however long it is drawn out, so
// what is stretched goes dim and what is crowded burns, and nothing else is lit or shaded.
//
// The waves run within 56 degrees of straight across the lines. A line is so never pushed back
// along itself, where it would tie a loop, and only ever folds over its neighbours.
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
const WIDE = 30, APART = 110; // how much further the last colour is bent than the first, 256 to one, and how much more of that a tap makes
const COS = 15652, SIN = 4842; // the way the lines run, 16384 to one
const WAVES = 4, ASIDE = [-8738, -2549, 4005, 10194]; // how far each wave's way is from straight across the lines, 65536 to a turn
const HIGH = [4126, 3432, 2037, 990], ALONG = [3495, 5041, 7085, 10486], ACROSS = [111848, 161319, 226719, 335544]; // how far each can push, in 256ths of an LED, and what its turn goes on by in 2 LEDs and in a 256th of one. They are 150, 104, 74 and 50 LEDs long
const PACE = [19692, 23648, 28035, 34106]; // and in a tick, the longest the fastest, as in deep water
const CHOP = [-205, -70, 0, 140]; // how knob 3 shares the height out again on its way up, from the long waves to the shortest
const FAR = 17, BY = 2048; // how far a line is followed each way from its middle, 8 LEDs to one, and how far past the panel light is let go
const LOW = [-256, 0, -256, 0], TOP = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const fall = (x) => { let v = Math.max(0, 32768 - (x >> 1)); for (let i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }; // e to the minus x, x in 256ths, out of 4096
const sine = (s, a) => { const i = (a >>> 22) & 511, v = s.sin[i] + (((s.sin[i + 1] - s.sin[i]) * ((a >>> 6) & 65535)) >> 16); return a > 2147483647 ? -v : v; }; // 2^32 is a turn, 16384 is one
const gapOf = (s) => { const e = 3123 - ((s.k[1] * 1500) >> 10), i = e >> 10, f = e & 1023; return ((1024 + f - ((f * (1024 - f) * 86) >> 18)) << i) >> 2; }; // from one line to the next, in 256ths of an LED: 8.3 LEDs down to 3
export function setup(params) {
  const s = params.st = { acc: 0, first: 1, k: ints(4), want: ints(4), sin: ints(513), tone: ints(1024), part: ints(65), at: new Uint32Array(WAVES), roll: 0, apart: 0, go: 0, light: [0, 1, 2].map(() => new Uint8Array(XX * YY)), dot: [0, 1, 2, 3, 4, 5].map(() => ints(5)), tint: ints(768) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14; s.sin[i] = s.sin[512 - i] = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; }
  for (let i = 0; i < 1024; i++) s.tone[i] = Math.min(255, (4096 - fall((i * i * 11 + i * 1897) >> 8)) >> 4); // how bright so much light looks
  for (let i = 1; i <= 64; i++) s.part[i] = div(65536, i);
  for (let i = 0; i < WAVES; i++) s.at[i] = random();
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const k = s.k, pace = div(65536, 256 + Math.max(0, (k[0] * 230) >> 8)) * (256 + Math.min(0, (k[2] * 77) >> 8)) >> 8; // high water, and waves all one way, go slower
  for (let i = 0; i < WAVES; i++) s.at[i] += PACE[i] * pace;
  s.roll = (s.roll + div(838861, gapOf(s))) & 65535; // the lines crawl along, three LEDs a second
  s.go -= s.go >> 5, s.apart += (s.go - s.apart) >> 3; // a tap parts the colours in a sixth of a second, and they come together again in three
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
function lay(s, B, x0, y0, x1, y1, E) { // a piece of line, two LEDs of it before the water
  const dx = x1 - x0, dy = y1 - y0, n = clip((Math.max(Math.abs(dx), Math.abs(dy)) + 255) >> 8, 1, 64), r = s.part[n], ix = (dx * r) >> 8, iy = (dy * r) >> 8, e = (E * r) >> 8;
  let x = x0 * 256 + 65536, y = y0 * 256 + 65536;
  for (let i = 0; i < n; i++, x += ix, y += iy) {
    const X = x >> 16, Y = y >> 16;
    if (X < 0 || Y < 0 || X > W || Y > H) continue;
    const fx = (x >> 8) & 255, d = (e * ((y >> 8) & 255)) >> 8, u = e - d, ur = (u * fx) >> 8, dr = (d * fx) >> 8, o = Y * XX + X; // its light, shared by the four LEDs round it
    B[o] = Math.min(255, B[o] + ((u - ur + 128) >> 8)), B[o + 1] = Math.min(255, B[o + 1] + ((ur + 128) >> 8));
    B[o + XX] = Math.min(255, B[o + XX] + ((d - dr + 128) >> 8)), B[o + XX + 1] = Math.min(255, B[o + XX + 1] + ((dr + 128) >> 8));
  }
}
export function draw(display, params) {
  const s = params.st, k = s.k, dot = s.dot, wave = [], gap = gapOf(s);
  for (const b of s.light) b.fill(0);
  const high = k[0] < 0 ? 256 + ((k[0] * 236) >> 8) : 256 + ((k[0] * 120) >> 8), cross = k[2] < 0 ? 256 + ((k[2] * 230) >> 8) : 256 + ((k[2] * 45) >> 8);
  const wide = high < 256 ? WIDE : div(WIDE * 256, high), more = (s.apart * APART) >> 14, bent = [256 - more, 256 + (wide >> 1), 256 + wide + more];
  let mx = 0, my = 0;
  for (let i = 0; i < WAVES; i++) {
    const a = (((ASIDE[i] * cross) >> 8) * 65536) >>> 0, u = -sine(s, a), v = sine(s, (a + 1073741824) >>> 0), h = (((HIGH[i] * (256 + ((Math.max(0, k[2]) * CHOP[i]) >> 8))) >> 8) * high) >> 8, q = sine(s, -s.at[i] >>> 0) >> 2;
    const w = { x: (h * ((u * COS - v * SIN) >> 14)) >> 8, y: (h * ((u * SIN + v * COS) >> 14)) >> 8, u: ALONG[i] * u, v, at: 0 }; // x and y in 64ths of a 256th
    mx += (w.x * q) >> 18, my += (w.y * q) >> 18, wave.push(w);
  }
  const mu = -(mx * COS + my * SIN) >> 25, mv = -(my * COS - mx * SIN) >> 14, E = root(gap * 4); // the light in the middle of the panel fell in from here, eight LEDs to one the first way
  const see = (d, n, v) => { // where the water sends the point n of this line
    let x = 0, y = 0;
    for (const w of wave) { const q = sine(s, (w.at + n * w.u) % 4294967296 >>> 0) >> 2; x += (w.x * q) >> 12, y += (w.y * q) >> 12; }
    const u = n * 512, X = 8192 + ((u * COS - v * SIN) >> 14), Y = 16384 + ((u * SIN + v * COS) >> 14);
    let off = 15;
    for (let c = 0; c < 3; c++) {
      const px = dot[c * 2][d] = X + ((x * bent[c]) >> 14), py = dot[c * 2 + 1][d] = Y + ((y * bent[c]) >> 14);
      off &= (px < -BY ? 1 : 0) | (px > 16384 + BY ? 2 : 0) | (py < -BY ? 4 : 0) | (py > 32768 + BY ? 8 : 0);
    }
    return off; // the sides of the panel it is well past, in all three colours
  };
  const out = 18000 + high * 64, to = div(mv + out, gap); // the higher the water, the further off light can come in from
  for (let j = div(mv - out, gap); j <= to; j++) {
    const v = j * gap + ((s.roll * gap) >> 16);
    for (let i = 0; i < WAVES; i++) wave[i].at = (((v * wave[i].v) >> 14) * ACROSS[i] - s.at[i]) % 4294967296 >>> 0;
    let was = see(0, (mu - FAR) * 4, v);
    for (let m = mu - FAR; m < mu + FAR; m++) {
      const off = see(4, m * 4 + 4, v);
      if (!(was & off)) {
        for (let i = 1; i < 4; i++) see(i, m * 4 + i, v);
        for (let c = 0; c < 6; c += 2) for (let i = 0; i < 4; i++) {
          const x0 = dot[c][i], y0 = dot[c + 1][i], x1 = dot[c][i + 1], y1 = dot[c + 1][i + 1];
          if ((x0 < -256 && x1 < -256) || (y0 < -256 && y1 < -256) || (x0 >= 16384 && x1 >= 16384) || (y0 >= 32768 && y1 >= 32768)) continue;
          lay(s, s.light[c >> 1], x0, y0, x1, y1, E);
        }
      }
      for (let c = 0; c < 6; c++) dot[c][0] = dot[c][4];
      was = off;
    }
  }
  const l = Math.min(3, k[3] >> 6), f = clip((k[3] * 4 - l * 256 - 64) * 2, 0, 256), ink = (i) => (LAMP[l * 9 + i] * (256 - f) + LAMP[l * 9 + 9 + i] * f) >> 8;
  for (let c = 0; c < 3; c++) for (let i = 0; i < 256; i++) s.tint[c * 256 + i] = ((ink(c * 3) * i) >> 8) | (((ink(c * 3 + 1) * i) >> 8) << 10) | (((ink(c * 3 + 2) * i) >> 8) << 20);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y + 1) * XX + x + 1, c = s.tint[s.light[0][o]] + s.tint[256 + s.light[1][o]] + s.tint[512 + s.light[2][o]]; display.setPixel(x, y, s.tone[c & 1023], s.tone[(c >> 10) & 1023], s.tone[c >> 20]); }
}
