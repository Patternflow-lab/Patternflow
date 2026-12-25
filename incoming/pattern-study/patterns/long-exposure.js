// ===== Patternflow pattern =====
// Title:   Long Exposure
// Family:  line
// Fabric:  trail
// Idea:    One small light swings on a long pendulum in the dark and its path stays behind it, wide where it came near and thin where it swung away. The path cools from cream through rose to violet and is forgotten, and by then the swing has become another figure.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 704; the harmonograph (Blackburn's pendulum, 1844), two swings at right angles that nearly agree, with a third one toward the eye
// Round:   704
// ===============================
// @matrix 64x128
// @knobs Figure=-1..1, Memory=0..4, Lean=-1..1, Brush=-1..1
//
// Knob 1: Figure. How the two swings answer each other. At -1 they agree and the light runs round one tall loop; at 0 the loop crosses itself; at 1 one swings twice for the other's once and the path bends into a bow.
// Knob 2: Memory. How long the path stays. At 0 there is a light and a short tail; at 2 the last swing and a little more; at 4 the whole figure.
// Knob 3: Lean. Which way the figure leans.
// Knob 4: Brush. How much wider the line is where the light comes near. At -1 it is a thread all the way; at 1 it swells into a broad stroke and thins out again.
// Buttons: K1 tap gives the pendulum a push; it runs through the figure in one breath with a longer trail, and settles into its own pace again.

const W = 64, H = 128, N = W * H;
const CUT = 224; // where the light of one point ends

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
// e to the minus q, q in 64ths, Q8, let down to nothing at the cut
const FALL = new Int32Array(CUT), REST = 499712; // what e to the minus q is there
for (let i = 0, v = 16777216; i < CUT; i++) FALL[i] = Math.floor(((v - REST) * 256) / (16777216 - REST)), (v = Math.floor((v * 64520) / 65536));
function root(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// what is left of the light, from forgotten to new; the edge of a stroke goes through the same colours as its end
const HUES = [0x000000, 0x140c34, 0x40247c, 0x8a4490, 0xd87c80, 0xf8c094, 0xfff0d8];
const TONE = new Uint8Array(512 * 3);
for (let i = 0; i < 512; i++) {
  const at = root(i * 4612), k = Math.min(5, at >> 8), f = at - k * 256; // the root, so that the last of it lingers
  for (let c = 0; c < 3; c++) {
    const a = (HUES[k] >> (16 - 8 * c)) & 255, b = (HUES[k + 1] >> (16 - 8 * c)) & 255;
    TONE[i * 3 + c] = a + (((b - a) * f) >> 8);
  }
}
const OFF = new Int32Array(W);
const SHARP = Int32Array.from({ length: 256 }, (_, i) => (i ? Math.floor(4194304 / (i * i)) : 0)); // how steeply a light of each size falls, by eighths of a size
const RATE = [23, 15, 34, 27]; // the slow changes, in 2^32nds of a turn a microsecond: 187, 286, 126 and 159 seconds
const PACE = 613; // and the pendulum's own swing up and down: seven seconds

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({ E: new Uint16Array(N), ph: Uint32Array.from({ length: 4 }, rnd32), px: rnd32(), py: rnd32(), pz: rnd32(), k1: 0, k2: 0, k3: 0, k4: 0, q: 384, push: 0 });
const slow = (s, i, by) => (sin(s.ph[i] >>> 16) * by) >> 14;

export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 65536;
  s.push -= Math.floor((s.push * (us >> 6)) / 26000);
  for (let i = 0; i < 4; i++) s.ph[i] += us * RATE[i];
  // how often it swings across for each time up and down, Q8: near one, one and a half or two, and never quite
  s.q = 384 + ((s.k1 * 128) >> 8) + slow(s, 0, 14);
  const pace = PACE + ((s.push * 1500) >> 16);
  s.py = (s.py + us * pace) >>> 0;
  s.px = (s.px + us * ((pace * s.q) >> 8)) >>> 0;
  s.pz = (s.pz + us * ((pace * 171) >> 8)) >>> 0;
}

export function draw(display, params) {
  const s = params.st, { E, q, k4 } = s;
  E.fill(0);
  const lean = clip(s.k3 + slow(s, 3, 60), -256, 256);
  const tall = 832 + slow(s, 1, 56), wide = ((344 + slow(s, 2, 56)) * (256 - (((lean < 0 ? -lean : lean) * 118) >> 8))) >> 8; // sixteenths of an LED
  const px = s.px >>> 16, py = s.py >>> 16, pz = s.pz >>> 16;
  const thin = 264 + (k4 < 0 ? k4 >> 2 : k4 >> 1), swell = 290 + (k4 < 0 ? (k4 * 290) >> 8 : (((k4 * 900) >> 8) * (1152 - s.k2)) >> 9); // a broad stroke is narrower the more of it is kept, so that the figure stays open
  // how much of the path is remembered, in 65536ths of a swing
  const kept = 10500 + s.k2 * 124 - (s.k2 > 512 ? (s.k2 - 512) * 26 : 0), long = kept + (((kept >> 4) * (s.push >> 6)) >> 6);
  const share = Math.floor(268435456 / long);
  let hx = 0, hy = 0, hs = 0;
  // back along the path from the light: it is not kept anywhere, so a knob bends all of it at once
  for (let u = 0; u < long; ) {
    const ax = px - ((u * q) >> 8), ay = py - u;
    const up = (sin(ay) * tall) >> 14, x = 504 + ((sin(ax) * wide) >> 14) - ((up * lean * 86) >> 16), y = 1016 + up;
    const near = (sin(pz - ((u * 171) >> 8)) + 16384) >> 7; // 0 far, 256 near
    const size = (thin + ((near * near * swell) >> 16)) & ~7; // Q8
    if (!u) hx = x, hy = y, hs = 380 + (size >> 1);
    const left = 256 - (((u >> 4) * share) >> 16), light = ((170 + ((near * 85) >> 8)) * left * left) >> 16;
    const sharp = SHARP[size >> 3], reach = (size * 30) >> 8;
    const x1 = Math.max(0, (x - reach + 15) >> 4), x2 = Math.min(W - 1, (x + reach) >> 4), y1 = Math.max(0, (y - reach + 15) >> 4), y2 = Math.min(H - 1, (y + reach) >> 4);
    if (light < 2) break;
    for (let i = x1; i <= x2; i++) OFF[i] = ((i * 16 - x) * (i * 16 - x) * sharp) >> 14;
    for (let j = y1; j <= y2; j++) {
      const down = ((j * 16 - y) * (j * 16 - y) * sharp) >> 14;
      for (let i = x1, p = j * W + x1; i <= x2; i++, p++) {
        const d = OFF[i] + down;
        if (d >= CUT) continue;
        const e = FALL[d] * light;
        if (e > E[p]) E[p] = e;
      }
    }
    // on by half the width of the line
    const vy = Math.abs((sin(ay + 16384) * tall) >> 14), vx = Math.abs((((sin(ax + 16384) * wide) >> 14) * q) >> 8);
    u += Math.floor((size * 500) / (Math.max(vx, vy) + (Math.min(vx, vy) >> 1) + 60));
  }
  // the light itself, a little larger than its line
  const sharp = Math.floor(268435456 / (hs * hs));
  for (let p = 0, y = 0; y < H; y++) {
    const dd = (y * 16 - hy) * (y * 16 - hy);
    for (let x = 0; x < W; x++, p++) {
      const t = (E[p] >> 7) * 3;
      let r = TONE[t], g = TONE[t + 1], b = TONE[t + 2];
      if (dd < 25600) {
        const d = (((x * 16 - hx) * (x * 16 - hx) + dd) * sharp) >> 14;
        if (d < CUT) r += ((255 - r) * FALL[d]) >> 8, g += ((226 - g) * FALL[d]) >> 8, b += ((190 - b) * FALL[d]) >> 8;
      }
      if (r > 15 || g > 15 || b > 15) display.setPixel(x, y, r, g, b);
    }
  }
}
