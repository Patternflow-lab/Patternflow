// ===== Patternflow pattern =====
// Title:   One Good Turn
// Family:  line
// Fabric:  sweep
// Idea:    A single curved line of light turns slowly in the dark, and everywhere it has been stays lit behind it and cools, from apricot at the line through rose and violet to a deep night blue. The line itself is never more than its own bright edge; what is seen is the way it came, opening like a shell.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 727. Each LED keeps only the moment the line last went over it, to a sixteenth of a tick, and how strong the line was there. The light is worked out from how long ago that was, so the whole trail answers a knob at once
// Round:   727
// ===============================
// @matrix 64x128
// @knobs Hinge=-1..1, Trail=1..3, Bend=-1..1, Hue=-1..1
// Buttons: K1 tap throws the line round, and it fills the panel with light.
// Knob 1: Hinge. Where on itself the line turns, from its middle, which opens two wings alike, to its end, which opens one wide wing.
// Knob 2: Trail. How long the light stays behind the line, from a thin blade of it to the whole round.
// Knob 3: Bend. How far the line bends, from a straight rod to a deep S.
// Knob 4: Hue. What the light cools through, five ways: gold to garnet, peach to plum, apricot to night blue, shell pink to ultramarine, and pale green to navy.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const PAST = 16, LONGEST = 16384, CLOCK = 0xfffff; // the clock counts sixteenths of a tick in 20 bits, and nothing is seen for longer than LONGEST of them
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const FADE = new Int32Array(513); // how bright the light still is, 1023rds, over the 512 parts of its stay: a short way down from the line's own light, and then a long one
for (let i = 0; i <= 512; i++) { const u = 512 - i, v = (u * u) >> 9, z = (((v * v) >> 9) * v) >> 9; FADE[i] = Math.min(1023, (u * 760 + v * 180 + ((z * z) >> 9) * 84) >> 9); }
const HUES = [ // five ways to cool, dark to bright
  [0x000000, 0x380c1c, 0x842430, 0xd06438, 0xf0a858, 0xfcdc94],
  [0x000000, 0x2c1030, 0x842458, 0xd44c68, 0xf48c84, 0xfcc8ac],
  [0x000000, 0x1c1c60, 0x582c90, 0xc03c80, 0xf0686c, 0xfcbc8c],
  [0x000000, 0x18205c, 0x3444a8, 0x7478d4, 0xc0a0e0, 0xfcd4dc],
  [0x000000, 0x0c2454, 0x205c98, 0x3c9cbc, 0x78d0c4, 0xd4f4d0],
];
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), turn: 0, roam: 0, rise: 0, grow: 0, sway: 0, lean: 0, run: 0, rush: 0, now: 0, hue: -1000, at: [pose(), pose()], mark: new Uint32Array(W * H), tint: new Uint32Array(512), light: new Int32Array(513), span: 8640, stay: 1941 });
const pose = () => ({ x: 0, y: 0, c: 0, s: 0, long: 256, inv: 0, hub: 0, bend: 0, near: 0, tame: 0 }); // where the line is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, where along it it turns, how far it bends, which end is nearer, and how fast the distance to it can change from an LED to the next, upside down
function place(s, p) {
  const { k } = s, c = cosine(s.turn), n = sine(s.turn);
  const hinge = k[0] < 0 ? mix(80, 0, -k[0]) : mix(80, 256, k[0]);
  p.c = c, p.s = n, p.hub = -hinge * 16;
  p.long = ((15800 + ((sine(s.grow) * 1500) >> 14)) * (256 - ((hinge * 84) >> 8))) >> 8;
  p.inv = Math.floor(67108864 / p.long);
  p.bend = (p.long * (k[2] < 0 ? mix(196, 0, -k[2]) : mix(196, 420, k[2]))) >> 8;
  const off = (p.long * hinge) >> 8, w = hinge * 16, up = (((w * (((w * w) >> 12) - 1843)) >> 12) * p.bend) >> 12; // the line passes through the place it turns about
  p.x = 8192 + ((sine(s.roam) * 2000) >> 14) + ((c * off - n * up) >> 14);
  p.y = 16384 + ((sine(s.rise) * 3600) >> 14) + ((n * off + c * up) >> 14);
  p.near = (sine(s.lean) * 68) >> 14;
  p.tame = Math.floor(65536 / (256 + ((k[2] < 0 ? mix(196, 0, -k[2]) : mix(196, 420, k[2])) * 11 >> 2)));
}
const O = { f: 0, u: 0 }; // how far an LED is to one side of the line, 256ths of an LED, and how far along it, 4096 at the end
function side(p, X, Y) {
  const u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  O.u = u, O.f = Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12);
}
const strong = (p, u) => 183 + ((u * p.near) >> 12); // how strong the line is there, the nearer end more
const ends = (p, u) => clip(((p.long - ((Math.abs(u) * p.long) >> 12) + 90) * 21) >> 8, 0, 16); // and how much of the LED it covers, 16ths, where it runs out
const since = (s, m) => Math.min(512, (Math.min(LONGEST, (s.now - (m >>> 12)) & CLOCK) * s.stay) >> 15); // which part of its stay a mark is in
function sweep(s, a, b, ticks) { // marks every LED the line went over between two places
  const { mark } = s, span = ticks * PAST;
  for (let y = 0; y < H; y++) {
    const ax = (128 - a.x) * a.c + (y * 256 + 128 - a.y) * a.s, ay = (y * 256 + 128 - a.y) * a.c - (128 - a.x) * a.s;
    const bx = (128 - b.x) * b.c + (y * 256 + 128 - b.y) * b.s, by = (y * 256 + 128 - b.y) * b.c - (128 - b.x) * b.s;
    for (let x = 0; x < W;) {
      side(b, (bx + x * 256 * b.c) >> 14, (by - x * 256 * b.s) >> 14);
      const f = O.f, u = O.u;
      side(a, (ax + x * 256 * a.c) >> 14, (ay - x * 256 * a.s) >> 14);
      const g = O.f;
      if (f > 0 === g > 0) { // the same side before and after: go on to the next LED that could have been crossed
        const d = Math.min(Math.abs(f), Math.abs(g)), t = ((Math.abs(u) - 4300) * b.long) >> 20;
        x += Math.max(1, (d * Math.min(a.tame, b.tame)) >> 16, t);
        continue;
      }
      if (u > -4200 && u < 4200) {
        const e = ends(b, u);
        if (e > 0) {
          const i = y * W + x, m = mark[i], l = (strong(b, u) * clip(((Math.abs(u - b.hub) - 320) * 65) >> 8, 0, 256)) >> 8, when = Math.trunc((span * g) / (g - f));
          if (!m || e * l * 1023 >= FADE[since(s, m)] * (m & 255) * (((m >>> 8) & 15) + 1)) mark[i] = ((((s.now - span + when) & CLOCK) << 12) | ((e - 1) << 8) | l) >>> 0;
        }
      }
      x++;
    }
  }
}
function step(s, ticks) {
  const { k } = s;
  for (let n = 0; n < ticks; n++) {
    for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
    s.run -= (s.run + 31) >> 5, s.rush += (s.run - s.rush) >> 3; // a tap
    s.turn = (s.turn + 3000000 + ((sine(s.sway) * 700000) >> 14) + ((cosine((s.turn * 2) | 0) * 1000000) >> 14) + s.rush * 65536) | 0; // it goes slowest standing up, when the S has the whole panel
    s.roam = (s.roam + 2107800) | 0, s.rise = (s.rise + 1652000) | 0, s.grow = (s.grow + 3076000) | 0, s.sway = (s.sway + 1196000) | 0, s.lean = (s.lean + 1538000) | 0;
    s.now = (s.now + PAST) & CLOCK;
  }
  const t = k[1] - 256; // how long the light stays: 1.2 seconds, 9, 16
  s.span = t < 256 ? mix(1152, 8640, t) : mix(8640, 15360, t - 256);
  s.stay = Math.floor(16777216 / s.span);
  s.at.reverse();
  place(s, s.at[1]);
  sweep(s, s.at[0], s.at[1], ticks);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    s.turn = hash(seed) | 0, s.roam = hash(seed + 1) | 0, s.rise = hash(seed + 2) | 0, s.grow = hash(seed + 3) | 0, s.sway = hash(seed + 4) | 0, s.lean = hash(seed + 5) | 0;
    s.now = 0;
    place(s, s.at[1]);
    for (let i = 0; i < 256; i++) step(s, 4); // it has been turning for a while
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s, 1);
}
function tint(T, k) { // 512 amounts of light, in the colours the last knob chooses
  const t = clip(k * 2 + 482, 0, 1023), A = HUES[t >> 8], B = HUES[Math.min(4, (t >> 8) + 1)]; // the third where the knob opens, at 0.06
  for (let i = 0; i < 512; i++) {
    const v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t & 255);
    T[i] = c & 0xf0f0f0 ? c : 0; // under 16 the panel shows nothing
  }
}
export function draw(display, params) {
  const s = params.st, { mark, light, tint: T } = s, p = s.at[1];
  if (s.hue !== s.k[3]) s.hue = s.k[3], tint(T, s.k[3]);
  for (let i = 0; i <= 512; i++) { // the line gives its light in slow breaths, two waves of them that never quite repeat, and each breath stays behind as one petal
    const age = (i * s.span) >> 9, when = s.now - age, breath = clip(140 + ((sine(Math.imul(when, 2048000)) * 190 + sine(Math.imul(when, 684032)) * 60) >> 14), 0, 256), lip = clip(320 - age, 0, 256);
    light[i] = Math.min(1023, (FADE[i] * mix(breath, 256, lip)) >> 8);
  }
  const seen = (m) => { // the light a mark still gives
    const c = T[(light[since(s, m)] * (m & 255)) >> 9], e = ((m >>> 8) & 15) + 1;
    return e === 16 ? c : ((((c & 0xff00ff) * e) >>> 4) & 0xff00ff) | ((((c & 0xff00) * e) >>> 4) & 0xff00);
  };
  for (let i = 0; i < W * H; i++) {
    const m = mark[i];
    if (!m) continue;
    if (((s.now - (m >>> 12)) & CLOCK) >= LONGEST) { mark[i] = 0; continue; }
    const c = seen(m);
    if (c & 0xf0f0f0) display.setPixel(i & 63, i >> 6, c >> 16, (c >> 8) & 255, c & 255);
  }
  for (let y = 0; y < H; y++) { // the line itself, over the light of the round before, and soft at its edge
    const px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    for (let x = 0; x < W;) {
      side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
      const d = Math.abs(O.f), e = d < 320 && O.u > -4300 && O.u < 4300 ? (ends(p, O.u) * Math.min(256, 320 - d)) >> 4 : 0;
      if (e > 0) {
        const m = mark[y * W + x], a = m ? seen(m) : 0, b = T[(light[0] * strong(p, O.u)) >> 9];
        const R = mix(a >> 16, b >> 16, e), G = mix((a >> 8) & 255, (b >> 8) & 255, e), B = mix(a & 255, b & 255, e);
        if ((R | G | B) > 15) display.setPixel(x, y, R, G, B);
      }
      x += Math.max(1, ((d - 320) * p.tame) >> 16);
    }
  }
}
