// ===== Patternflow pattern =====
// Title:   Twofold
// Family:  light
// Fabric:  veil
// Idea:    One sheet of silk, thin enough to see through, folds over on itself in the dark. One end of it is dyed ice green and the other plum, the light gathers along every fold, and where two layers cross their colours add. It never stops turning over and never lies the same way twice.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Clifford Pickover's map of sines, the one that draws the Clifford attractor, gone through only once so that it folds a sheet instead of breaking it into dust. Pattern round 725
// Round:   725
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Width=1..3, Pleats=-1..1, Hue=-1..1
// Buttons: K1 tap shakes the sheet out: it swings through a dozen seconds of folding at once and comes to rest in another shape.
// Knob 1: Folds. How far the sheet is folded, from hanging nearly flat to turned right over, with two and three layers of it showing through each other.
// Knob 2: Width. How wide the sheet is cut, from a ribbon to a cloth larger than the panel.
// Knob 3: Pleats. How deeply it is pleated, from plain silk to deep folds with dark in the hollows.
// Knob 4: Hue. The two dyes, which move together along one row of seven: gold with ice, jade with sky, ice with plum in the middle, sky with rose, plum with apricot.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ROW = W + 1, TICK = 33333; // a row carries one dark LED at its end, so that light does not seep round to the other side; a tick is in microseconds, 30 a second
const MANY = 80, HEM = 10; // rows and columns of light laid on the sheet in a tick, of which about fifteen ticks are seen at once, and how many of them the edge takes to thin away
const RIM = new Uint8Array(MANY).map((_, i) => Math.min(HEM, i + 1, MANY - i)); // how full of light each is, tenths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(5121); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; if (i <= 1024) SIN[i + 4096] = q; }
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 512; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const LEVEL = new Int32Array(1024); // how bright so much light on an LED looks, 1023rds: quick at first, so one layer of the sheet is seen, and held back at the top, so the edge of a fold does not burn white
for (let i = 0; i < 1024; i++) { const r = Math.floor((i * 1024) / (i + 300)); const l = (root(r * 1023) * 115 + r * 144) >> 8; LEVEL[i] = l - (Math.max(0, l - 480) * 5 >> 3); }
const DYE = [ // what light on the sheet looks like going up, for seven dyes; one end of it takes one of them and the other end the next but one
  [0x000000, 0x4a3408, 0xa07c24, 0xe0bc60, 0xfff4cc], // gold
  [0x000000, 0x0c4a34, 0x1c9068, 0x64d0a0, 0xe8fce0], // jade
  [0x000000, 0x0c484c, 0x1c8c94, 0x68ccd0, 0xf0fcf0], // ice
  [0x000000, 0x1c3468, 0x3c68b4, 0x7ca8e8, 0xe8f0ff], // sky
  [0x000000, 0x401c50, 0x803c94, 0xc480cc, 0xfce4f0], // plum
  [0x000000, 0x501838, 0xac4470, 0xe88cac, 0xffe8e4], // rose
  [0x000000, 0x502810, 0xb0642c, 0xf0a868, 0xfff0d4], // apricot
];
const FLOW = [9940, -7280, 6060, -8520, 7060, 5320, 4560, 5960]; // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), way: new Uint32Array(8), light: new Uint32Array(ROW * (H + 2)), soft: new Uint32Array(ROW * (H + 2)), u: 0, v: 0, n: 0, ox: 0, oy: 0, room: 0, zoom: 0, gain: 0, push: 0, swing: 0, hue: -1000, one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 amounts of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const l = LEVEL[i], n = l >> 8, f = l & 255;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) {
      c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
    }
    C[i] = c;
  }
}
const G = ints(10); // the sheet's shape for one tick: pitch and depth of the sines, where it is in them, how far it is folded, and half its width
function shape(s) {
  const { k, way } = s, at = (i) => SIN[way[i] >>> 20];
  G[0] = 700 + ((at(4) * 60) >> 12), G[1] = 640 + ((at(5) * 60) >> 12); // 4096ths of a turn to one across the sheet
  G[2] = 2662 + ((at(6) * 490) >> 12), G[3] = 2662 + ((at(7) * 490) >> 12);
  for (let i = 0; i < 4; i++) G[4 + i] = way[i] >>> 8;
  G[8] = (k[0] < 0 ? mix(152, 84, -k[0]) : mix(152, 232, k[0])) - (Math.max(0, k[1] - 512) * 3 >> 5); // a wide sheet folds a little less, or it kinks
  G[9] = k[1] < 512 ? mix(2900, 8200, k[1] - 256) : mix(8200, 9600, k[1] - 512); // half its width, 4096ths
}
// The sheet, part of the way from flat to folded. Every sine in the fold runs along it or across it, so the grains lie in rows and columns and share them: two adds are left for each.
function across(at, L, i) {
  const x = ((at >> 16) * 9200) >> 15, m = G[8];
  L[i] = ((G[2] * SIN[(((x * G[0] + G[5]) >> 12) & 4095) + 1024]) >> 12) * m + x * (256 - m) >> 8, L[i + 1] = SIN[((x * G[1] + G[6]) >> 12) & 4095] * m >> 8;
}
function down(at, L) {
  const y = ((at >> 16) * G[9]) >> 15, m = G[8];
  L[0] = SIN[((y * G[0] + G[4]) >> 12) & 4095] * m >> 8, L[1] = ((G[3] * SIN[(((y * G[1] + G[7]) >> 12) & 4095) + 1024]) >> 12) * m + y * (256 - m) >> 8;
}
const C = ints(MANY * 2), R = ints(2), D = ints(HEM + 1); // D: the light and dye of a row's grains, from the edge inward
function step(s, hurry) {
  const { k, way, light, soft } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  s.push -= s.push >> 4, s.swing += (s.push - s.swing) >> 2; // a tap
  const fast = 185 + s.swing;
  for (let i = 0; i < 8; i++) way[i] += FLOW[i] * fast;
  let lit = 0;
  const seen = Math.floor(6000 / s.gain) + 130;
  for (let v = 0, i = ROW; v < H; v++, i++) for (let u = 0; u < W; u++, i++) { // what is left of the light fades, and seeps a little into the LEDs beside it
    let v = light[i];
    v = (v - ((v >>> 3) & 0x1fff1fff) - ((v >>> 4) & 0x0fff0fff) + (((light[i - ROW] + light[i + ROW]) >>> 5) & 0x07ff07ff) + (((light[i - 1] + light[i + 1]) >>> 6) & 0x03ff03ff)) >>> 0;
    if (v & 0xc000c000) v = (v & 0xc0000000 ? 0x3fff0000 : v & 0x3fff0000) | (v & 0xc000 ? 0x3fff : v & 0x3fff);
    light[i] = v;
    const w = soft[i]; // what is seen comes after it slowly, or the sheet shimmers with every tick's new rows
    if (((v | w) & 0xfffcfffc) === 0) continue;
    v = (w - ((w >>> 2) & 0x3fff3fff) + ((v >>> 2) & 0x3fff3fff)) >>> 0;
    soft[i] = v;
    if ((v >>> 16) + (v & 65535) > seen) lit++;
  }
  s.room += (lit - s.room) >> 3;
  shape(s);
  s.zoom = clip(s.zoom + (((k[1] < 512 ? mix(3400, 5500, k[1] - 256) : mix(5500, 6000, k[1] - 512)) - s.room) >> hurry), 8000, 20000 + Math.max(0, 8200 - G[9]) * 2); // the eye goes nearer or further back, slowly, so that about a third of the panel is dark
  const z = s.zoom >> 6, sx = (184 * z) >> 8, sy = (176 * z) >> 8;
  s.gain = (z * z * 26) >> 13; // and the sheet is as bright from near as from far
  const ox = s.ox >> 6, oy = s.oy >> 6, gap = Math.floor(4294967296 / MANY), thick = ((G[9] + 1600) * 39 >> 10) * (256 + (Math.max(0, -k[0]) * 90 >> 8)) >> 8; // what a grain weighs: less on a narrow sheet, where they lie closer, and more on a flat one, which has a single layer to show
  s.n = (s.n + 3) & 7, s.u = (s.u + 40527185) % gap, s.v = (s.v + 30593067) % gap; // the rows and columns move on by a part of the way to the next, so the ticks fill in between each other
  let mx = 0, my = 0;
  for (let i = 0; i < MANY; i++) {
    across((s.u + Math.imul(i, gap)) ^ 0x80000000, C, i * 2);
    mx += C[i * 2], my += C[i * 2 + 1], C[i * 2] *= sx, C[i * 2 + 1] *= sy;
  }
  for (let j = 0; j < MANY; j++) {
    const at = (s.v + Math.imul(j, gap)) ^ 0x80000000, t = (at >> 24) + 128, d = (j * 5 + s.n & 7) << 17;
    const w = Math.abs((((((at >> 16) * G[9]) >> 15) * 5) << 18) >> 24), dip = 96 - (w * 6 >> 4), round = (128 - w) * (128 - w) * (128 + 2 * w) >> 14, pleat = k[2] < 0 ? mix(dip, 80 - (w >> 3), -k[2]) : mix(dip, 18 + (round * round * 10 >> 10), k[2]); // pleats run along the sheet, five of them at its middle width
    const full = Math.floor((pleat * thick >> 8) * 200 * RIM[j] / HEM), x = t * t * (765 - 2 * t) >> 16, p = Math.floor(x * full / HEM), q = Math.floor((253 - x) * full / HEM); // one dye gives way to the other along the sheet
    for (let e = 1; e <= HEM; e++) D[e] = (p * e + d >> 20) | (q * e + d >> 20) << 16; // one in the low half of a number, the other in the high half
    down(at, R);
    mx += R[0], my += R[1];
    const bx = (R[0] - ox) * sx, by = (R[1] - oy) * sy;
    for (let i = 0; i < MANY; i++) {
      const a = 256 + (C[i * 2] + bx >> 12), b = 256 + (C[i * 2 + 1] + by >> 12); // 8ths of an LED across, quarters down
      if (a < 0 || b < 0 || a >= 504 || b >= 508) continue;
      const g = D[RIM[i]], f = a & 7, h = b & 3, o = (b >> 2) * ROW + (a >> 3) + ROW;
      light[o] += (8 - f) * (4 - h) * g, light[o + 1] += f * (4 - h) * g, light[o + ROW] += (8 - f) * h * g, light[o + ROW + 1] += f * h * g;
    }
  }
  mx = Math.trunc(mx / MANY), my = Math.trunc(my / MANY);
  s.ox += (((mx * 230) >> 2) - s.ox) >> 5, s.oy += (((my * 230) >> 2) - s.oy) >> 5; // the panel follows most of the way, slowly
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
        const x = C[0] + R[0], y = C[1] + R[1];
        seen[(y + 16384) >> 10 & 31] |= 1 << ((x + 16384) >> 10 & 31), mx += x, my += y;
      }
      for (let i = 0; i < 32; i++) for (let b = seen[i]; b; b &= b - 1) sum++;
      if (sum > best) best = sum, pick = n, s.ox = ((mx >> 9) * 230) >> 2, s.oy = ((my >> 9) * 230) >> 2;
      if (sum > 215) break;
    }
    for (let i = 0; i < 8; i++) s.way[i] = hash(seed + pick * 8 + i);
    s.room = 5000, s.zoom = 16000, s.gain = 100;
    for (let i = 0; i < 48; i++) { step(s, i < 40 ? 2 : 5); if (i < 20) s.room = 5000; } // the light has to come up before it is judged
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 6000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, 5);
}
export function draw(display, params) {
  const s = params.st, { k, soft, one, two } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const t = Math.min(1023, (k[3] + 256) * 2), c = t >> 8;
    ramp(one, DYE[c], DYE[c + 1], t & 255), ramp(two, DYE[c + 2], DYE[c + 3], t & 255);
  }
  const gain = s.gain;
  for (let v = 0, i = ROW; v < H; v++, i++) for (let u = 0; u < W; u++, i++) {
    const l = soft[i];
    if (!(l & 0xffe0ffe0)) continue; // too little on either end to see
    const p = one[Math.min(1023, (Math.max(0, (l & 65535) - 30) * gain) >> 12)], q = two[Math.min(1023, (Math.max(0, (l >>> 16) - 30) * gain) >> 12)];
    let c = p + q;
    const up = (c ^ p ^ q) & 0x01010100; // a colour that has run over stays full
    if (up) c = (c - up) | (up - (up >> 8));
    if (c & 0xf0f0f0) display.setPixel(u, v, (c >> 16) & 255, (c >> 8) & 255, c & 255); // under 16 the panel shows nothing
  }
}
