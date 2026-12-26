// ===== Patternflow pattern =====
// Title:   Twofold
// Family:  light
// Fabric:  veil
// Idea:    One sheet of light, thin enough to see through, folds over on itself in the dark. One end of it is dyed sea green and the other violet, the light gathers along every fold, and where two layers cross their colours add. It never stops turning over and never lies the same way twice.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Clifford Pickover's map of sines, the one that draws the Clifford attractor, gone through only once to three times so that it folds a sheet instead of breaking it into dust. Pattern round 725
// Round:   725
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Width=1..3, Curl=-1..1, Hue=-1..1
// Buttons: K1 tap shakes the sheet out: it swings through a dozen seconds of folding at once and comes to rest in another shape.
// Knob 1: Folds. How many times the sheet is folded over, from once to three times, and any part of a fold between.
// Knob 2: Width. How wide the sheet is, from a slender ribbon to a broad cloth.
// Knob 3: Curl. How far each fold bends round, from a loose sweep to a tight roll.
// Knob 4: Hue. The two colours the sheet is dyed, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // microseconds, 30 ticks a second
const COLS = 64, ROWS = 64, STEP = 67108864; // points of light laid on the sheet in a tick, and how far apart its rows are, in a sheet of 4294967296; about fifteen ticks of them are seen at once
const DYE = [4, 0x10003, 0x20002, 0x30001, 0x40000]; // a row's share of the two dyes, in quarters: one goes in the low half of a number and the other in the high half
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(5121); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; if (i <= 1024) SIN[i + 4096] = q; }
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 512; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const LEVEL = new Int32Array(1024); // how bright so much light on an LED looks, 1023rds: quick at first, so one layer of the sheet is seen, and slow to reach the top
for (let i = 0; i < 1024; i++) { const r = Math.floor((i * 1024) / (i + 72)); LEVEL[i] = Math.min(1023, (root(r * 1023) * 115 + r * 144) >> 8); }
const FRONT = [ // what light on one end of the sheet looks like going up, for five places of the last knob
  [0x000000, 0x4a2c04, 0xb06c10, 0xf0ac38, 0xffe8a8], // gold
  [0x000000, 0x1c4410, 0x489828, 0x90dc58, 0xe0ffb0], // leaf
  [0x000000, 0x0c5a44, 0x14a878, 0x50e4a8, 0xd4ffe4], // sea
  [0x000000, 0x0c2c64, 0x1c60c8, 0x54a4fc, 0xc8e8ff], // azure
  [0x000000, 0x5c1418, 0xc83c34, 0xfc7c60, 0xffd4bc], // coral
], BACK = [ // and on the other end
  [0x000000, 0x58102c, 0xbc2858, 0xf86488, 0xffc8cc], // rose
  [0x000000, 0x10205c, 0x2450c0, 0x4c94f8, 0xc0e4ff], // blue
  [0x000000, 0x2a1060, 0x6028c0, 0x9c68f4, 0xe0ccff], // violet
  [0x000000, 0x480c54, 0x9c24a4, 0xe060dc, 0xffc8f8], // magenta
  [0x000000, 0x24146c, 0x5034d0, 0x8878fc, 0xd8d0ff], // indigo
];
const FLOW = [9940, -7280, 6060, -8520, 7060, 5320, 4560, 5960]; // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), way: new Uint32Array(8), light: new Uint32Array(W * (H + 2)), soft: new Uint32Array(W * (H + 2)), u: 0, v: 0, ox: 0, oy: 0, room: 0, push: 0, swing: 0, hue: -1000, one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 amounts of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const l = LEVEL[i], n = l >> 8, f = l & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 14 ? c : 0; // under what the panel shows
  }
}
const G = ints(11); // the sheet's shape for one tick: pitch and depth of the sines, where it is in them, how far the second and third fold have gone, and half its width
function shape(s) {
  const { k, way } = s, at = (i) => SIN[way[i] >>> 20], curl = k[2] < 0 ? 170 : 250;
  G[0] = 1170 + ((k[2] * curl + ((at(4) * 78) >> 4)) >> 8), G[1] = 1100 + ((k[2] * curl + ((at(5) * 78) >> 4)) >> 8); // 4096ths of a turn to one across the sheet
  G[2] = 2662 + ((at(6) * 490) >> 12), G[3] = 2662 + ((at(7) * 490) >> 12);
  for (let i = 0; i < 4; i++) G[4 + i] = way[i] >>> 8;
  G[8] = clip(k[0] + 256, 0, 256), G[9] = clip(k[0], 0, 256);
  G[10] = k[1] < 512 ? mix(1150, 5200, k[1] - 256) : mix(5200, 8200, k[1] - 512); // half its width, 4096ths
}
const P = ints(2); // where one grain has come to
// Folds the sheet over once more, m 256ths of the way. The grain at P goes to where the two sines of each way take it.
function fold(m) {
  const x = P[0], y = P[1];
  const X = SIN[((y * G[0] + G[4]) >> 12) & 4095] + ((G[2] * SIN[(((x * G[0] + G[5]) >> 12) & 4095) + 1024]) >> 12), Y = SIN[((x * G[1] + G[6]) >> 12) & 4095] + ((G[3] * SIN[(((y * G[1] + G[7]) >> 12) & 4095) + 1024]) >> 12);
  P[0] = x + (((X - x) * m) >> 8), P[1] = y + (((Y - y) * m) >> 8);
}
// The flat sheet and its first fold. Every sine in that fold runs along the sheet or across it, so the grains lie in rows and columns and share them: two adds are left for each.
function across(at, L, i) {
  const x = ((at >> 16) * G[10]) >> 15;
  L[i] = (G[2] * SIN[(((x * G[0] + G[5]) >> 12) & 4095) + 1024]) >> 12, L[i + 1] = SIN[((x * G[1] + G[6]) >> 12) & 4095];
}
function down(at, L) {
  const y = ((at >> 16) * 6144) >> 15;
  L[0] = SIN[((y * G[0] + G[4]) >> 12) & 4095], L[1] = (G[3] * SIN[(((y * G[1] + G[7]) >> 12) & 4095) + 1024]) >> 12;
}
const C = ints(COLS * 2), R = ints(2);
function step(s) {
  const { k, way, light, soft } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  s.push -= s.push >> 4, s.swing += (s.push - s.swing) >> 2; // a tap
  const fast = 250 + s.swing + (Math.max(0, 2200 - s.room) >> 2); // drawn in to a line it hurries on, so it is a sheet nearly always
  for (let i = 0; i < 8; i++) way[i] += FLOW[i] * fast;
  let lit = 0;
  for (let i = W; i < W * (H + 1); i++) { // what is left of the light fades, and seeps a little into the LEDs beside it
    let v = light[i];
    v = (v - ((v >>> 3) & 0x1fff1fff) - ((v >>> 4) & 0x0fff0fff) + (((light[i - W] + light[i + W]) >>> 5) & 0x07ff07ff) + (((light[i - 1] + light[i + 1]) >>> 6) & 0x03ff03ff)) >>> 0;
    if (v & 0x80008000) v = ((v & 0x80000000 ? 0x7fff0000 : v & 0x7fff0000) | (v & 0x8000 ? 0x7fff : v & 0x7fff)) >>> 0;
    light[i] = v;
    const w = soft[i]; // what is seen comes after it slowly, or the sheet shimmers with every tick's new rows
    if (((v | w) & 0xfffcfffc) === 0) continue;
    v = (w - ((w >>> 2) & 0x3fff3fff) + ((v >>> 2) & 0x3fff3fff)) >>> 0;
    soft[i] = v;
    if ((v >>> 16) + (v & 65535) > 600) lit++;
  }
  s.room += (lit - s.room) >> 3;
  shape(s);
  const ox = s.ox >> 6, oy = s.oy >> 6, second = G[8], third = G[9];
  let mx = 0, my = 0;
  s.u = (s.u + 50658983) & (STEP - 1), s.v = (s.v + 38241335) & (STEP - 1); // the rows and columns move on by a part of the way to the next, so the ticks fill in between each other
  for (let i = 0; i < COLS; i++) across((s.u + Math.imul(i, STEP)) | 0, C, i * 2);
  for (let j = 0; j < ROWS; j++) {
    const at = (s.v + Math.imul(j, STEP)) | 0, g = DYE[clip(((at >> 1) + ((j * 5 & 7) << 25) + 402653184) >> 28, 0, 4)]; // the dyes run into each other over the middle half of the sheet
    down(at, R);
    for (let i = 0; i < COLS * 2; i += 2) {
      P[0] = C[i] + R[0], P[1] = C[i + 1] + R[1];
      if (second) fold(second);
      if (third) fold(third);
      const x = P[0], y = P[1], a = 256 + (((x - ox) * 184) >> 12), b = 256 + (((y - oy) * 176) >> 12); // 8ths of an LED across, quarters down
      mx += x, my += y;
      if (a < 0 || b < 0 || a >= 504 || b >= 508) continue;
      const f = a & 7, h = b & 3, q = (b >> 2) * W + (a >> 3) + W;
      light[q] += (8 - f) * (4 - h) * g, light[q + 1] += f * (4 - h) * g, light[q + W] += (8 - f) * h * g, light[q + W + 1] += f * h * g;
    }
  }
  s.ox += ((((mx >> 12) * 179) >> 2) - s.ox) >> 5, s.oy += ((((my >> 12) * 179) >> 2) - s.oy) >> 5; // the panel follows most of the way, slowly
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0, seen = ints(32);
    s.k.set(s.want);
    let best = -1, pick = 0;
    for (let n = 0; n < 12; n++) { // it starts lying open: the first of twelve ways that covers enough of the panel, or the one that covers most
      for (let i = 0; i < 8; i++) s.way[i] = hash(seed + n * 8 + i);
      shape(s), seen.fill(0);
      let mx = 0, my = 0, sum = 0;
      for (let i = 0; i < 512; i++) {
        across(Math.imul(i, 3242174889), C, 0), down(Math.imul(i, 2447445414), R);
        P[0] = C[0] + R[0], P[1] = C[1] + R[1];
        if (G[8]) fold(G[8]);
        if (G[9]) fold(G[9]);
        seen[(P[1] + 8192) >> 9 & 31] |= 1 << ((P[0] + 8192) >> 9 & 31), mx += P[0], my += P[1];
      }
      for (let i = 0; i < 32; i++) for (let b = seen[i]; b; b &= b - 1) sum++;
      if (sum > best) best = sum, pick = n, s.ox = ((mx >> 9) * 179) >> 2, s.oy = ((my >> 9) * 179) >> 2;
      if (sum > 215) break;
    }
    for (let i = 0; i < 8; i++) s.way[i] = hash(seed + pick * 8 + i);
    s.room = 2600;
    for (let i = 0; i < 48; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 6000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, soft, one, two } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const t = Math.min(1023, (k[3] + 256) * 2), c = t >> 8;
    ramp(one, FRONT[c], FRONT[c + 1], t & 255), ramp(two, BACK[c], BACK[c + 1], t & 255);
  }
  const gain = clip(((s.room * 32) >> 10) + 36, 66, 136); // the same light spread over more LEDs is let through brighter
  for (let v = 0, i = W; v < H; v++) for (let u = 0; u < W; u++, i++) {
    const l = soft[i];
    if (!(l & 0xff80ff80)) continue; // too little on either end to see
    const p = one[Math.min(1023, (Math.max(0, (l & 65535) - 130) * gain) >> 12)], q = two[Math.min(1023, (Math.max(0, (l >>> 16) - 130) * gain) >> 12)];
    let c = p + q;
    const up = (c ^ p ^ q) & 0x01010100; // a colour that has run over stays full
    if (up) c = (c - up) | (up - (up >> 8));
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
