// ===== Patternflow pattern =====
// Title:   Place Value
// Family:  placevalue
// Idea:    A panel has no half light. It makes one out of sheets that are only on or off, the first worth a half, the next a quarter, the next an eighth, and laid exactly over one another they add up to a smooth slope. Here the first two are taken off the pile, and what is left stays together as a third. Each turns and bends its own way, so every place where a sheet goes from off to on shows as an edge, and the heavier the sheet the harder the edge. Every eleven seconds they turn back through one another, but wrung a little, so that they never all lie flat at once. Only a tap does that
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 766, sheet 768; brightness from weighted bits, the way an LED panel is driven (binary code modulation), and the place values of binary numbers
// Round:   768
// ===============================
// @matrix 64x128
// @knobs Spread=-1..1, Weight=0..4, Bend=-1..1, Wring=0..1
// Buttons: K1 tap shuts the sheets into one smooth light, and if they are shut already, throws them open
//
// Knob 1: how far the sheets are turned from one another. All the way down they lie together and the light is one smooth slope, and all the way up they stand right across each other
// Knob 2: how the light is shared out. All the way down the first sheet has all of it and is one hard plate, black on one side, in the middle each sheet has half of what the one before it has, and all the way up the light ones have the most and the heavy one is hardly there
// Knob 3: how the light underneath is bent. In the middle the big edges are nearly straight, all the way up they close into rounds, and all the way down they bend away from each other
// Knob 4: how hard the sheets are wrung, like a cloth held at both ends of the panel. All the way down they turn nearly in one piece, and all the way up one end has gone round one way and the other end the other, and every edge is a hook
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, LAST = 2; // sixty steps a second, and two sheets with what is left of the light as the last
const DEEP = [256, 150, 60], OWN = [0, 100, -120], BIG = [0, -100, 60]; // for each of them, how far it turns, how much it bends by itself, and how much finer it gets
const TURN = 14000, SLIDE = 14, STEEP = 48000, MIDDLE = 590558003, LEAST = 2600, MOST = 16000; // how far the first one goes of 65536 to a turn, how many LEDs it slides, one over 22400 for the slope of the light, the light at the middle of the panel, and how much further open or shut an end of the panel is than its middle, at least and at most
const FAN = 50, RUSH = 48, HOLD = 66, REST = 24, CALM = 96, BLUR = 16; // the round goes on this much a step. The steps a tap takes, how long it holds them shut, and how long till it takes another. From what speed an edge is smeared, and how many steps of going it is smeared over
const SHARE = [220, 36, 0, 196, 50, 10, 128, 64, 64, 80, 84, 92, 40, 88, 128]; // K2's five stops, and in each what every sheet is worth of 256
const TINT = [0, 0, 0, 2, 28, 32, 12, 90, 76, 72, 168, 136, 240, 200, 168, 255, 248, 236];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(257), sum: ints(W), ink: new Uint8Array(3072), coef: ints(18), spin: ints(3), k: ints(4), want: ints(4), first: 1, us: 0, fan: 3600, tie: 0, rush: 0, rest: 0, ask: 0, shut: 0, from: 0, far: 0, hold: 0, was: 3600, had: 0, a: 0, b: 0, c: 0, d: 0, steep: 0, co: 0, mu: 0, mw: 0, sx: 0, sy: 0, ph: 0 };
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
  s.was = s.fan, s.had = s.k[0];
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], top = i === 1 ? 48 : 24; s.k[i] += clip(div(d, 8) || Math.sign(d), -top, top); }
  if (s.rest) s.rest--;
  else if (s.ask) {
    const half = s.fan & 32767, shut = half < 4000 || half > 28768;
    s.ask = 0, s.from = s.fan, s.rush = RUSH, s.rest = RUSH + REST, s.hold = shut ? 0 : HOLD, s.shut = shut ? 0 : 1;
    s.far = shut ? (half < 16384 ? 16384 - half : 49152 - half) : 32768 - half;
  }
  if (s.rush) { // a tap takes the sheets on to where they shut, or to where they are widest open
    const u = 256 - div(--s.rush * 256, RUSH);
    s.fan = (s.from + ((s.far * ((u * u * (768 - 2 * u)) >> 16)) >> 8)) & 65535;
  } else if (s.hold) s.hold--;
  else s.fan = (s.fan + FAN) & 65535, s.shut = 0;
  s.tie = clip(s.tie + (s.shut ? 9 : -4), 0, 256);
  s.a = (s.a + 11) & 65535, s.b = (s.b + 17) & 65535, s.c = (s.c + 13) & 65535, s.d = (s.d + 7) & 65535;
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
// The light is one curve, u u + c w w, from dark to light and back again, with its own middle outside the panel. A sheet is that same curve turned about the middle of the panel.
function lay(s) {
  const { k } = s, bend = Math.abs(k[2]);
  s.co = -25 + ((k[2] * (k[2] < 0 ? 225 : 175)) >> 8);
  s.steep = STEEP + 180 * bend + (k[1] < 512 ? 80 * (512 - k[1]) : 0);
  s.mu = 19968 - 24 * bend + ((wave(s, s.a) * 12) >> 6), s.mw = (wave(s, s.b) * 40) >> 6;
  s.sx = wave(s, s.d + 16384), s.sy = wave(s, s.d);
  s.ph = MIDDLE + wave(s, s.fan) * 6554;
}
// How far open the sheets are at this point of the round. They stay shut a while, and K1 up keeps them shut for less
const gape = (f, k) => { const q = (f * Math.abs(f)) >> 14; return k < 0 ? (q * (256 + ((k * 244) >> 8))) >> 8 : (q * (256 - k) + ((f * k * 3) >> 1)) >> 8; };
// Along a row the light of a sheet is a square, so three numbers give all of it: where it starts, how it goes on, and how that changes
function row(s, y, to) {
  const { coef, spin, k } = s, wrung = ((((y * 2 - 127) * (((LEAST + ((k[3] * MOST) >> 8)) * (256 - s.tie)) >> 8)) >> 7) * (k[0] < 0 ? 256 + ((k[0] * 200) >> 8) : 256 + (k[0] >> 2))) >> 8;
  const open = gape(wave(s, s.fan), k[0]) + wrung, before = gape(wave(s, s.was), s.had) + wrung, big = Math.min(16384, Math.abs(open));
  for (let j = 0; j <= LAST; j++) {
    const at = (open * DEEP[j]) >> 8, r = (at * TURN) >> 14, a = wave(s, s.c + r + 16384), b = wave(s, s.c + r), o = to + j * 3;
    const dx = -8064 - ((((at * s.sx) >> 14) * SLIDE) >> 6), dy = y * 256 - 16256 - ((((at * s.sy) >> 14) * SLIDE) >> 6);
    const st = s.steep + div(s.steep * ((big * BIG[j]) >> 14), 256), c = s.co + ((big * OWN[j]) >> 14);
    const u = ((dx * a + dy * b) >> 14) - s.mu, w = ((dy * a - dx * b) >> 14) - s.mw;
    coef[o] = s.ph + Math.floor((st * Math.floor(((u * u - s.mu * s.mu) * 256 + c * (w * w - s.mw * s.mw)) / 256)) / 65536);
    coef[o + 1] = Math.floor((st * Math.floor((u * a * 256 - c * w * b) / 32768)) / 16384);
    coef[o + 2] = Math.floor((st * (((a * a) >> 14) * 256 + c * ((b * b) >> 14))) / 4194304);
    spin[j] = Math.max(0, Math.abs(r - ((((before * DEEP[j]) >> 8) * TURN) >> 14)) - CALM) * BLUR;
  }
}
export function draw(display, params) {
  const s = params.st, { ink, sum, k, coef, spin } = s, l = Math.min(3, k[1] >> 8), g = k[1] - l * 256;
  lay(s), row(s, 0, 0);
  for (let y = 0; y < H; y++) {
    sum.fill(0), row(s, y + 1, 9);
    for (let j = 0; j <= LAST; j++) {
      const o = j * 3, v0 = coef[o], g0 = coef[o + 1], dd = coef[o + 2], dv = (coef[o + 9] - v0) | 0, dg = coef[o + 10] - g0, dp = coef[o + 11] - dd, rest = j === LAST, p = 65536 >> (rest ? j : j + 1), top = 65536 - p;
      const w = (SHARE[l * 3 + j] * (256 - g) + SHARE[l * 3 + 3 + j] * g) >> 8;
      const thin = (x, g) => { // how much of a sheet one LED takes in, and how far it goes by in a fraction of a second
        const across = g >> 14, down = (dv + x * (dg + x * dp)) >> 14;
        return div(8388608, clip(Math.abs(across) + Math.abs(down) + Math.floor((Math.abs(down * (x - 32) - across * (y - 64)) * spin[j]) / 10430), 128, 131072));
      };
      let v = v0, gx = g0 + dd, next = thin(0, gx), inv = 0, on = 0;
      for (let x = 0; x < W; x++) {
        if (!(x & 7)) inv = next, next = thin(x + 8, gx + 16 * dd), on = (next - inv) >> 3;
        const u = (v >>> 14) & 131071, t = u > 65535 ? 131071 - u : u, q = t & (p - 1), high = q * 2 >= p, fold = high ? t >= top : t < p, near = Math.min(128, ((high !== fold ? p - q : q) * inv) >>> 16);
        sum[x] += (rest ? (fold ? q : high ? q - (((128 - near) * p) >> 8) : q + (((128 - near) * p) >> 8)) >> 6 : t & p ? 128 + near : 128 - near) * w;
        v = (v + gx) | 0, gx += 2 * dd, inv += on;
      }
      coef[o] = coef[o + 9], coef[o + 1] = coef[o + 10], coef[o + 2] = coef[o + 11];
    }
    for (let x = 0; x < W; x++) { const i = (clip(sum[x], 0, 65535) >> 6) * 3; display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]); }
  }
}
