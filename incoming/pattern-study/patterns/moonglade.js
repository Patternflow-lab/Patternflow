// ===== Patternflow pattern =====
// Title:   Moonglade
// Family:  light
// Fabric:  glints
// Idea:    The path the moon lays on dark water, seen from the shore. Far out it is narrow and fine, and near by it comes loose into slow blue pools that the waves pull apart and hand on to each other, with the cream of the moon only on their crests
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 718; the glitter path: nine trains of waves in perspective, and an LED is lit by how nearly the water there is tilted to send the moon to the eye
// Round:   718
// ===============================
// @matrix 64x128
// @knobs Breeze=-1..1, Swell=1..4, Eye=-1..1, Moon=-1..1
// Knob 1: Breeze. At -1 the water is nearly a mirror, and the light is one slim ribbon straight down. Up to 1 a breeze pushes the path from side to side, and it winds to the shore like a river.
// Knob 2: Swell. How long the waves are, from a few broad pools to many small ripples.
// Knob 3: Eye. Where it is seen from. At -1 low over the water with the night above it; at 1 from high up, with water to the top of the panel.
// Knob 4: Moon. How high it stands. At -1 it has just come up, copper-rose, and its path is far out; at 1 it is high and white, and the light lies wide and close.
// Buttons: K1 tap drops a stone in: the light shivers, and rings run out through it and carry it to the sides.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, WAVES = 9, RINGS = 3; // microseconds, 60 ticks a second; how many trains of waves, and how many rings at once
const HIGH = [0x000000, 0x060a11, 0x2d3e58, 0x97a5b6, 0xf8ecda]; // what a level of the high moon looks like
const LOW = [0x000000, 0x140c0d, 0x48302c, 0xa07662, 0xe8caa8]; // and of the moon just up
const LONG = [87, 148, 210, 271, 333, 394, 456, 517, 579]; // how many waves of a train there are to a stretch of water, 256ths
const SIDE = [-60, 170, -140, 90, 210, -200, 40, 150, -100]; // how much a train comes from the side, 1024ths
const TALL = [512, 371, 291, 239, 203, 177, 156, 140, 127]; // how steep it is, 1024ths
const GO = [860000, 1490000, 610000, 1130000]; // the slow angles, 4294967296ths of a turn in a tick
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const ramp = (S) => Uint32Array.from({ length: 1024 }, (_, i) => {
  const n = i >> 8, f = i & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const WHITE = ramp(HIGH), COPPER = ramp(LOW);
const root = (v) => { let r = 0; for (let b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const BELL = new Int32Array(1024); // e to the minus a 256th of the place, 1024ths
for (let i = 0, e = 16777216; i < 1024; i++) BELL[i] = e >> 14, e -= e >> 8;
const RING = Int32Array.from({ length: 257 }, (_, i) => { const d = i - 128; return (SIN[(d * 14) & 1023] * BELL[Math.min(1023, (d * d) >> (d > 0 ? 2 : 5))]) >> 10; }); // a stone's rings across, the first one out and the rest behind it, quarters of an LED, Q14
const HUSH = Int32Array.from({ length: 257 }, (_, i) => { const d = i - 128; return BELL[Math.min(1023, (d * d) >> (d > 0 ? 3 : 4))]; }); // how much of an LED's light a ring blurs there, 1024ths
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(4), wave: new Uint32Array(WAVES), age: ints(RINGS).fill(1 << 20), next: 0, stir: 0, hue: -1, moon: new Uint32Array(1024), at: ints(WAVES), by: ints(WAVES), tilt: ints(WAVES), side: ints(WAVES), sum: ints(3), rows: Array.from({ length: RINGS }, () => ints(5)) });
const wide = (k) => { const s = k[1] < 512 ? 100 + (((k[1] - 256) * 170) >> 8) : 270 + (((k[1] - 512) * 200) >> 8); return k[2] > 0 ? (s * (256 + k[2])) >> 8 : s; }; // how many waves there are to a stretch, 256ths

function slopes(s, m, n) { // how far the water is tilted at one LED: to the side, and toward the eye by the long trains and by the short ones
  const { at, by, side, tilt, sum } = s;
  let a = 0, b = 0, c = 0, i = 0;
  for (; i < m; i++) { const v = SIN[at[i] >>> 22]; at[i] = (at[i] + by[i]) | 0, a += v * side[i], b += v * tilt[i]; }
  for (; i < n; i++) { const v = SIN[at[i] >>> 22]; at[i] = (at[i] + by[i]) | 0, a += v * side[i], c += v * tilt[i]; }
  sum[0] = a, sum[1] = b, sum[2] = c;
}
function step(s) {
  const { k, ph, wave, age } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 4; i++) ph[i] += GO[i];
  const quick = (root(wide(k) * 256) * (256 + s.stir)) >> 8; // long waves run faster than short ones, as on deep water, and all of them for a moment after a stone
  s.stir -= (s.stir + 31) >> 5;
  for (let i = 0; i < WAVES; i++) wave[i] += root(LONG[i] * 256) * 130 * quick;
  for (let i = 0; i < RINGS; i++) if (age[i] < 1 << 20) age[i]++;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 4; i++) s.ph[i] = hash(seed + i);
    for (let i = 0; i < WAVES; i++) s.wave[i] = hash(seed + 4 + i);
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.age[s.next] = 0, s.next = (s.next + 1) % RINGS, s.stir = 640;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, wave, at, by, tilt, side, moon } = s, [p0, p1, p2, p3] = Array.from(s.ph, (v) => v >>> 16);
  const low = Math.max(0, -k[3]), high = Math.max(0, k[3]), wind = Math.max(0, k[0]);
  if (s.hue !== low) { // the moon's colour for its height
    s.hue = low;
    for (let i = 0; i < 1024; i++) { let c = 0; for (let b = 16; b >= 0; b -= 8) { const p = (WHITE[i] >> b) & 255, q = (COPPER[i] >> b) & 255; c = (c << 8) | (p + (((q - p) * low) >> 8)); } moon[i] = c; }
  }
  const top = 2600 - k[2] * (k[2] < 0 ? 31 : 36), grow = wide(k); // where the far edge of the water is, 256ths of an LED
  const mid = Math.floor((17664 - top) / 102), el = Math.max(70, mid + 36 + ((k[3] * 50) >> 8) + ((sin(p0) * 26) >> 14)); // how near the middle of the panel is, and where the moon would lie on still water
  const calmer = Math.max(0, -k[0]), rough = 195 - ((calmer * 80) >> 8), bend = 20 + ((k[0] * (k[0] < 0 ? 20 : 236)) >> 8); // how far the path winds from side to side, 256ths
  const mx = 8300 - k[3] * 4 + ((sin(p1) * 500) >> 14), span = 256 + ((high * 130) >> 8) - ((low * 90) >> 8) - ((wind * 40) >> 8) - ((calmer * 70) >> 8), lum = 232 + ((sin(p2) * 24) >> 14);
  const cy = 78, cx = 30, nc = Math.floor((cy * 256 + 1408 - top) / 102); // where a stone falls
  for (let y = 0; y < H; y++) {
    const d = y * 256 + 128 - top; // from the far edge
    if (d <= 0) continue;
    const z = Math.floor(962592768 / (d + 1280)), near = Math.floor((d + 1280) / 102); // how far the water of this row is, Q12, and one over it, 256ths
    const gust = (rough * (218 + ((sin(p3 + near * 90) * 64) >> 14))) >> 8;
    let n = 0, m = 0, reach = 2048; // how far to the side of the path the water can still be tilted to the moon
    for (let i = 0; i < WAVES; i++) {
      const w = (LONG[i] * grow) >> 8, u = (w * (z >> 6) * 115) >> 18; // far waves are too fine to see one by one
      const h = (((((TALL[i] * gust) >> 8) * (256 + ((k[0] * (i - 3) * (k[0] < 0 ? 22 : 0)) >> 8))) >> 8) * Math.floor(16777216 / (4096 + u * u))) >> 12;
      if (h < 8) continue;
      by[n] = Math.imul((w * SIDE[i] * 22) >> 10, z), at[n] = (Math.imul(w * 2249, z) + wave[i] - Math.imul(by[n], 32)) | 0;
      side[n] = (h * SIDE[i]) >> 10, reach += (Math.abs(side[n]) * 563) >> 8, tilt[n++] = h;
      if (i < 4) m = n;
    }
    const turn = Math.floor(67108864 / (((4400 + near * 19) * span) >> 8)), az0 = (near - el) * 3; // one over how wide the path is here
    const keen = 256 + ((Math.min(near - ((Math.min(0, k[2]) * 60) >> 8), 235 - ((Math.max(0, k[2]) * 60) >> 8)) * (900 - wind)) >> 8), edge = Math.min(256, (d * 9) >> 8); // the far edge is lost in the dark
    const steep = 300 + near * 7, dark = Math.floor(4190208 / keen), lost = Math.max(0, 256 - near), slip = (((((sin(d * 13 + p0) * 800) >> 14) + ((sin(d * 29 - p2 * 3) * 520) >> 14)) * (90 + lost)) >> 8) + ((((sin(d * 4 + p1 * 2) * bend) >> 8) * 3300) >> 14), calm = 256 - (((sin(d * 21 + p1 * 2) + sin(d * 9 - p3) + 32768) * 200) >> 24), bright = ((edge * calm) >> 8) * lum;
    let rings = 0;
    for (let i = 0; i < RINGS; i++) {
      const R = 16 + ((s.age[i] * 9) >> 2), r = Math.floor((nc * 256) / near), dv = ((y - cy) * r * 13) >> 8; // the ring's radius, eighths of an LED
      if (s.age[i] >= 420 || Math.abs(dv) > R + 256) continue;
      const o = s.rows[rings++]; // of each ring that crosses this row
      o[0] = R, o[1] = dv, o[2] = r, o[3] = Math.floor(65536 / R), o[4] = (Math.min(s.age[i] * 40, 1700) * (420 - s.age[i])) >> 9, reach += o[4] * 3;
    }
    const half = Math.floor((reach << 8) / turn) + 1, on = (mx + slip) >> 8, x0 = Math.max(0, on - half) & ~3, x1 = Math.min(W - 1, on + half);
    for (let i = 0; i < n; i++) at[i] = (at[i] + Math.imul(by[i], x0)) | 0, by[i] <<= 2;
    slopes(s, m, n);
    const from = 128 - mx - slip, dim = (x) => { const p = ((x * 256 + from) * turn) >> 16; return BELL[Math.min(1023, (p * p) >> 14)]; }; // how much of the path's own light there is at one LED
    let body = dim(x0);
    for (let x = x0; x <= x1; x += 4) { // the waves are added up at every fourth LED, and run straight between
      let [a, b, c] = s.sum;
      slopes(s, m, n);
      const da = (s.sum[0] - a) >> 2, db = (s.sum[1] - b) >> 2, dc = (s.sum[2] - c) >> 2, there = dim(x + 4), slope = (there - body) >> 2;
      for (let q = x; q < x + 4; q++, a += da, b += db, c += dc, body += slope) {
        let sx = a, sz = b + c, blur = 0, sharp = keen, shine = bright;
        for (let j = 0; j < rings; j++) {
          const [R, dv, r, one, amp] = s.rows[j], du = ((q - cx) * r) >> 5, off = clip(du * du + dv * dv - R * R, -512 * R, 512 * R);
          const at = 128 + (((off >> 2) * one) >> 16), e = (RING[at] * amp) >> 10;
          sx += e * ((du * one) >> 6), sz += e * ((dv * one) >> 6), blur += (HUSH[at] * amp) >> 10;
        }
        if (blur) blur = Math.min(1024, blur), sharp -= ((keen - 130) * Math.min(1024, (blur * 300) >> 8)) >> 10, shine -= (bright * blur) >> 12;
        const az = az0 - (((sz >> 14) * 243) >> 8), up = (((az * az) >> 8) * steep) >> 8; // how far the water is from the tilt that would show the moon
        if (!blur && up > dark) continue; // this water is turned away from it
        const ax = (((q * 256 + from) * turn) >> 16) - (((sx >> 14) * 563) >> 8), far = up + ((ax * ax) >> 8);
        if (!blur && far > dark) continue;
        const g = BELL[Math.min(1023, (Math.min(16384, far) * sharp) >> 12)];
        const v = Math.min(1023, (((g * clip(980 - ((near * 260) >> 8) + (((c >> 14) * (550 + near * 2)) >> 8), 340, 1023) + ((body * clip(500 + (((sz >> 14) * 300) >> 8), 60, 1000)) >> 10) * 240) >> 10) * shine) >> 16); // the moon is whitest on the small crests, and what the finest ripples scatter lies dim under it all along the path
        if (v < 230) continue; // under what the panel shows
        display.setPixel(q, y, moon[v] >> 16, (moon[v] >> 8) & 255, moon[v] & 255);
      }
      body = there;
    }
  }
}
