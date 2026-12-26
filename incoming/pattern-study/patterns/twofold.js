// ===== Patternflow pattern =====
// Title:   Twofold
// Family:  light
// Fabric:  veil
// Idea:    One sheet of light, thin enough to see through, folds over on itself in the dark. Its two faces have two colours, and the light gathers along every fold. It never stops turning over and never lies the same way twice.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Clifford Pickover's map of sines, the one that draws the Clifford attractor, gone through only once to three times so that it folds a sheet instead of breaking it into dust; which face shows is the sign of the map's Jacobian. Pattern round 725
// Round:   725
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Width=1..3, Curl=-1..1, Hue=-1..1
// Buttons: K1 tap shakes the sheet out: it swings through a dozen seconds of folding at once and comes to rest in another shape.
// Knob 1: Folds. How many times the sheet is folded over, from once to three times, and any part of a fold between.
// Knob 2: Width. How wide the sheet is, from a slender ribbon to a broad cloth.
// Knob 3: Curl. How far each fold bends round, from a loose sweep to a tight roll.
// Knob 4: Hue. The two colours of the two faces, which turn together.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 33333; // microseconds, 30 ticks a second
const COLS = 64, ROWS = 64; // points of light laid on the sheet in a tick; about fourteen ticks of them are seen at once
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(5121); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; if (i <= 1024) SIN[i + 4096] = q; }
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 512; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const LEVEL = new Int32Array(1024); // how bright so much light on an LED looks, 1023rds: quick at first, so one layer of the sheet is seen, and slow to reach the top
for (let i = 0; i < 1024; i++) { const r = Math.floor((i * 1024) / (i + 90)); LEVEL[i] = Math.min(1023, (root(r * 1023) * 115 + r * 144) >> 8); }
const FRONT = [ // what light on one face looks like going up, for five places of the last knob
  [0x000000, 0x3a2408, 0x8c5c18, 0xdca43c, 0xffe6a0], // gold
  [0x000000, 0x122c10, 0x34702c, 0x78bc58, 0xdaf2a8], // leaf
  [0x000000, 0x0a3c30, 0x188468, 0x48d0a0, 0xccfadc], // sea
  [0x000000, 0x141c4c, 0x3448a4, 0x6c88ec, 0xc4d4ff], // ultramarine
  [0x000000, 0x3a1024, 0x94284c, 0xe06478, 0xffc0b0], // rose
], BACK = [
  [0x000000, 0x381414, 0x883830, 0xd4785c, 0xfcc8a4], // copper
  [0x000000, 0x08302c, 0x146c64, 0x3cb49c, 0xb8f0d4], // sea
  [0x000000, 0x0e1a48, 0x244298, 0x4c80d8, 0xb8dcfc], // azure
  [0x000000, 0x221248, 0x54309c, 0x9468dc, 0xd8c0ff], // violet
  [0x000000, 0x20124c, 0x5030a0, 0x8c68e0, 0xd4c0ff], // violet
];
const FLOW = [9940, -7280, 6060, -8520, 7060, 5320, 4560, 5960]; // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), way: new Uint32Array(8), light: new Uint32Array(W * (H + 2)), u: 0, v: 0, r: 1, ox: 0, oy: 0, room: 0, push: 0, swing: 0, hue: -1000, one: new Uint32Array(1024), two: new Uint32Array(1024) });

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
const G = ints(12); // the sheet's shape for one tick: pitch and depth of the sines, where it is in them, how far the second and third fold have gone, half its width, and the two depths multiplied
function shape(s) {
  const { k, way } = s, at = (i) => SIN[way[i] >>> 20], curl = k[2] < 0 ? 170 : 250;
  G[0] = 1010 + ((k[2] * curl + ((at(4) * 78) >> 4)) >> 8), G[1] = 940 + ((k[2] * curl + ((at(5) * 78) >> 4)) >> 8); // 4096ths of a turn to one across the sheet
  G[2] = 2662 + ((at(6) * 490) >> 12), G[3] = 2662 + ((at(7) * 490) >> 12);
  for (let i = 0; i < 4; i++) G[4 + i] = way[i] >>> 8;
  G[8] = clip(k[0] + 256, 0, 256), G[9] = clip(k[0], 0, 256);
  G[10] = k[1] < 512 ? mix(1150, 4900, k[1] - 256) : mix(4900, 8200, k[1] - 512); // half its width, 4096ths
  G[11] = (G[2] * G[3]) >> 12;
}
const P = ints(2); // where one grain has come to
// Folds the sheet over once more. The grain at P goes to where the two sines of each way take it; says whether that turned it over.
function fold(m) {
  const x = P[0], y = P[1], c = G[2], d = G[3], a = ((y * G[0] + G[4]) >> 12) & 4095, b = ((x * G[0] + G[5]) >> 12) & 4095, e = ((x * G[1] + G[6]) >> 12) & 4095, f = ((y * G[1] + G[7]) >> 12) & 4095;
  const X = SIN[a] + ((c * SIN[b + 1024]) >> 12), Y = SIN[e] + ((d * SIN[f + 1024]) >> 12);
  if (m === 256) {
    P[0] = X, P[1] = Y;
    return (((SIN[b] * SIN[f]) >> 12) * G[11] - SIN[a + 1024] * SIN[e + 1024]) >>> 31;
  }
  const p = (G[0] * m * 101) >> 16, q = (G[1] * m * 101) >> 16, flat = (256 - m) * 16; // part of a fold: the sheet is on its way from where it was
  const xx = flat - ((((c * SIN[b]) >> 12) * p) >> 8), yy = flat - ((((d * SIN[f]) >> 12) * q) >> 8), xy = (SIN[a + 1024] * p) >> 8, yx = (SIN[e + 1024] * q) >> 8;
  P[0] = x + (((X - x) * m) >> 8), P[1] = y + (((Y - y) * m) >> 8);
  return (xx * yy - xy * yx) >>> 31;
}
// The flat sheet and its first fold. Every sine in that fold runs along the sheet or across it, so the grains lie in rows and columns and share them: two adds and two multiplies are left for each.
function across(at, L, i) {
  const x = ((at >> 16) * G[10]) >> 15, b = ((x * G[0] + G[5]) >> 12) & 4095, e = ((x * G[1] + G[6]) >> 12) & 4095;
  L[i] = (G[2] * SIN[b + 1024]) >> 12, L[i + 1] = SIN[e], L[i + 2] = (SIN[b] * G[11]) >> 12, L[i + 3] = SIN[e + 1024];
}
function down(at, L) {
  const y = ((at >> 16) * 6144) >> 15, a = ((y * G[0] + G[4]) >> 12) & 4095, f = ((y * G[1] + G[7]) >> 12) & 4095;
  L[0] = SIN[a], L[1] = (G[3] * SIN[f + 1024]) >> 12, L[2] = SIN[f], L[3] = SIN[a + 1024];
}
const chance = (s) => { let r = s.r; r ^= r << 13, r ^= r >>> 17, r ^= r << 5; return (s.r = r) >>> 6; };
const C = ints(COLS * 4), R = ints(4);
function step(s) {
  const { k, way, light } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  s.push -= s.push >> 4, s.swing += (s.push - s.swing) >> 2; // a tap
  const fast = 256 + s.swing + (Math.max(0, 1900 - s.room) >> 3); // drawn in to a line it hurries on, so it is a sheet nearly always
  for (let i = 0; i < 8; i++) way[i] += FLOW[i] * fast;
  let lit = 0;
  for (let i = W; i < W * (H + 1); i++) { // what is left of the light fades, and seeps a little into the LEDs beside it
    let v = light[i];
    v = (v - ((v >>> 4) & 0x0fff0fff) - ((v >>> 5) & 0x07ff07ff) - ((v >>> 6) & 0x03ff03ff) + ((light[i - W] >>> 6) & 0x03ff03ff) + ((light[i + W] >>> 6) & 0x03ff03ff) + ((light[i - 1] >>> 7) & 0x01ff01ff) + ((light[i + 1] >>> 7) & 0x01ff01ff)) >>> 0;
    if (!v) continue;
    if (v & 0x80008000) v = ((v & 0x80000000 ? 0x7fff0000 : v & 0x7fff0000) | (v & 0x8000 ? 0x7fff : v & 0x7fff)) >>> 0;
    light[i] = v;
    if ((v >>> 16) + (v & 65535) > 200) lit++;
  }
  s.room += (lit - s.room) >> 3;
  shape(s);
  const ox = s.ox >> 6, oy = s.oy >> 6, second = G[8], third = G[9];
  let mx = 0, my = 0;
  s.u = (s.u + 3242174889) | 0, s.v = (s.v + 2447445414) | 0; // the rows and columns move on every tick, and each stands a little out of its place
  for (let i = 0; i < COLS; i++) across((s.u + (i << 26) + chance(s)) | 0, C, i * 4);
  for (let j = 0; j < ROWS; j++) {
    down((s.v + (j << 26) + chance(s)) | 0, R);
    for (let i = 0; i < COLS * 4; i += 4) {
      P[0] = C[i] + R[0], P[1] = C[i + 1] + R[1];
      let z = (C[i + 2] * R[2] - C[i + 3] * R[3]) >>> 31;
      if (second) z ^= fold(second);
      if (third) z ^= fold(third);
      const x = P[0], y = P[1], a = 256 + (((x - ox) * 184) >> 12), b = 256 + (((y - oy) * 176) >> 12); // 8ths of an LED across, quarters down
      z <<= 4, mx += x, my += y;
      if (a < 0 || b < 0 || a >= 504 || b >= 508) continue;
      const f = a & 7, h = b & 3, q = (b >> 2) * W + (a >> 3) + W;
      light[q] += ((8 - f) * (4 - h)) << z, light[q + 1] += (f * (4 - h)) << z, light[q + W] += ((8 - f) * h) << z, light[q + W + 1] += (f * h) << z;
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
    s.k.set(s.want), s.r = seed | 1;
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
  const s = params.st, { k, light, one, two } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const t = Math.min(1023, (k[3] + 256) * 2), c = t >> 8;
    ramp(one, FRONT[c], FRONT[c + 1], t & 255), ramp(two, BACK[c], BACK[c + 1], t & 255);
  }
  const gain = clip((s.room * 70) >> 10, 90, 260); // the same light spread over more LEDs is let through brighter
  for (let v = 0, i = W; v < H; v++) for (let u = 0; u < W; u++, i++) {
    const l = light[i];
    if (!l) continue;
    const p = one[Math.min(1023, (Math.max(0, (l & 65535) - 40) * gain) >> 12)], q = two[Math.min(1023, (Math.max(0, (l >>> 16) - 40) * gain) >> 12)];
    let c = p + q;
    const up = (c ^ p ^ q) & 0x01010100; // a colour that has run over stays full
    if (up) c = (c - up) | (up - (up >> 8));
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
