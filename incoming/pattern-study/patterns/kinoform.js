// ===== Patternflow pattern =====
// Title:   Kinoform
// Family:  kinoform
// Idea:    A lens can be made thin by cutting it into teeth. Each climbs slowly and drops back at once, and it bends light as far as the thick one did. Here two such plates lie on top of one another. One fans out from a point above the panel. The other is a weak lens whose middle is up there too. It is seen through slanting panes, and through a pane it leans a little more with every line and starts over at the next, so its teeth stand there as arches that are cut off short. What is lit is only how far apart the two are in height. Where the fan stands higher it is steel, where the lens does it is vermilion, and where they are level it is black. So the light swells slowly over a tooth and ends in a blade. The plates drift past each other, the blades cross, and at every crossing the colours change sides.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 779, sheet 781; the two plates come out of a formula that was bred and not written, by crossing random formulas and keeping what looked best for four generations (K. Sims, Artificial Evolution for Computer Graphics, 1991); the name is that of the flat lens whose thickness is wrapped at every wavelength (L. B. Lesem, P. M. Hirsch and J. A. Jordan, 1969), after the stepped lighthouse lens of A. Fresnel, 1822
// Round:   781
// ===============================
// @matrix 64x128
// @knobs Bend=-1..2, Lens=1..4, Turn=0..2, Source=-0.25..1
// Buttons: K1 tap makes every pane lean the other way, in about two seconds, or three with K1 all the way up, and halfway there the cuts are gone and the teeth stand straight
//
// Knob 1: how far the teeth lean from one edge of a pane to the other. All the way down they do not lean at all, so there are no panes and straight blades stand from the top of the panel to the bottom. It opens a third of the way up, at 66 degrees, where they are arches cut off at each pane. On the way up the panes get wider and the teeth narrower, and all the way up they lean 187 degrees, so that they come round and lie as great coils one inside the other
// Knob 2: how strong the lens is. All the way down it is hollow and bends the other way, the panes hardly show, and long blades sweep down and across the panel. It opens a third of the way up. From there the teeth lie down and crowd together toward the bottom, and all the way up they cut the fan into a dozen arched tiers
// Knob 3: which way the fan runs. All the way down, where it opens, its blades come down the panel. On the way up they lie over to the side, and all the way up they lie flat and cut the panel into a few wide tiers
// Knob 4: where the fan comes from. It opens a quarter of the way up, where that is a little above the panel. All the way down it is far off, and two or three great bows fill the panel. All the way up it is in the middle of the panel, what comes down from it also goes up, and the blades break there into sharp corners one inside the other
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667;
const BEND = [0, 6000, 13500, 17000], LENS = [-40, 34, 92, 160], EASE = [60, 256, 158, 60], THIN = [48, 256, 80, 24], PANES = [2240, 2240, 1150, 900], BARS = [660, 660, 1040, 1200], OVER = [400, 400, 280, 210], TURN = [31500, 42500, 49152], SOURCE = [-640, -290, -176, -154, -132, -110, -88, -66, -44, -22, 0]; // K1's, the lean at the edge of a pane, 65536 to a turn, K2's, how strong the lens is, 1048576 for a tooth to a half LED squared, how much of the lean is left at each of those and how much of the lens as K1 goes up, of 256, how close the panes are then, how close the teeth, and how fast a tap turns them over, K3's, the way the fan is laid out, 65536 to a turn, and K4's, where it comes from, in half LEDs from the middle of the panel
const RAYS = 125000, NEAR = 461, DOWN = 11000, SLANT = 18774, SWAY = 2600, ROCK = 1500, ASIDE = 50, ABOVE = 150, FAR = -15000; // how close the blades of the fan are, how near the eye is to where they come from, how much closer they get on the way there, how the panes lie, how far that sways and how far the fan does, 65536 to a turn, where the middle of the lens is, in half LEDs from that of the panel, and what is taken off so that it turns about the lower half
const PANE = 470, BAR = 640, RAY = 400, TILT = 61, SWING = 83; // how fast each of them goes, 4294967296 to a turn and for a millionth of a second
const RED = [0, 0, 0, 10, 1, 1, 29, 2, 2, 60, 5, 4, 128, 14, 7, 196, 36, 24, 242, 86, 64, 252, 178, 160, 255, 248, 240]; // from level to a whole tooth apart, for the one plate
const STEEL = [0, 0, 0, 3, 4, 5, 8, 10, 14, 18, 23, 30, 45, 56, 66, 92, 108, 118, 156, 172, 178, 224, 232, 228, 255, 255, 250]; // and for the other
const LOW = [-256, 256, 0, -64], HIGH = [512, 1024, 512, 256], FAST = [6, 6, 5, 3], LAG = 60, RUSH = 150; // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the light goes down, and by how much, of 256
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const bow = (s, x, y, th) => { // how far through its tooth the first plate is, seen leaning by th
  const c = wave(s, th + 16384), n = wave(s, th), X = (x * c - y * n) >> 4, Y = (x * n + y * c) >> 4;
  return (((X * s.bars) >> 10) + (((x * x + y * y + ((ABOVE * Y - ASIDE * X) >> 9) + FAR) * s.lens) >> 4) - s.at) & 65535;
};
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), ink: new Uint8Array(3072), k: ints(4), want: ints(4), row: ints(W), lens: 0, bars: 0, at: 0, pane: 0, bar: 0, ray: 0, tilt: 0, swing: 0, lean: 16384, to: 16384, rush: 0, tick: 0, first: 1 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let v = 0; v < 512; v++) for (let z = 0; z < 3; z++) { // 512 and up for the one, 511 and down for the other
    const j = (v >> 6) * 3 + z, f = v & 63;
    s.ink[(512 + v) * 3 + z] = (RED[j] * (64 - f) + RED[j + 3] * f) >> 6;
    s.ink[(511 - v) * 3 + z] = (STEEL[j] * (64 - f) + STEEL[j + 3] * f) >> 6;
  }
  const dice = () => Math.floor(Math.random() * 4294967296) | 0;
  s.pane = dice(), s.bar = dice(), s.ray = dice(), s.tilt = dice(), s.swing = dice();
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = want[i]; }
  s.first = 0;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (input && input.btnPressed && input.btnPressed[0]) s.to = -s.to;
  s.tick += us;
  while (s.tick >= TICK) {
    s.tick -= TICK;
    const over = pick(OVER, k[0] + 256);
    let behind = 0;
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; behind = max(behind, abs(d)), k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    const dim = clip((behind - LAG) * 128, 0, 16384) - s.rush, d = s.to - s.lean; // it dims at once and comes back slowly
    s.rush += dim > 0 ? (dim >> 2) + 1 : dim >> 5;
    s.lean += clip(((d / 16) | 0) || Math.sign(d), -over, over);
  }
  s.pane = (s.pane + PANE * us) | 0, s.bar = (s.bar + BAR * us) | 0, s.ray = (s.ray + RAY * us) | 0, s.tilt = (s.tilt + TILT * us) | 0, s.swing = (s.swing + SWING * us) | 0;
}
export function draw(display, params) {
  const s = params.st, { k, ink, row } = s;
  const bend = (((pick(BEND, k[0] + 256) * pick(EASE, k[1] - 256)) >> 8) * s.lean) >> 14, turn = pick(TURN, k[2]) + ((wave(s, s.swing >> 16) * ROCK) >> 14), from = pick(SOURCE, (k[3] + 64) * 8);
  const panes = pick(PANES, k[0] + 256), slant = SLANT + ((wave(s, s.tilt >> 16) * SWAY) >> 14), qx = wave(s, slant + 16384) * panes, qy = wave(s, slant) * panes; // how far through a pane it is from one half LED to the next, 4294967296 for all of it
  const edge = (abs(qx) + abs(qy)) >> 16, ray = s.ray >> 8, gain = 256 - ((s.rush * RUSH) >> 14);
  const rx = ((wave(s, turn + 16384) * RAYS) >> 5) * 8, ry = wave(s, turn) * DOWN;
  let r = 0, g = 0, b = 0;
  const ink3 = (d) => (clip((d * gain) >> 15, -512, 511) + 512) * 3;
  const mix = (d, m) => { const j = ink3(d); r += ((ink[j] - r) * m) >> 8, g += ((ink[j + 1] - g) * m) >> 8, b += ((ink[j + 2] - b) * m) >> 8; };
  s.at = s.bar >> 16, s.bars = pick(BARS, k[0] + 256), s.lens = (pick(LENS, k[1] - 256) * pick(THIN, k[0] + 256)) >> 8;
  for (let y = -1, last = 0, over = 0; y < H; y++) { // the row above the first is not drawn, it is there to be measured from
    const Y = 2 * y - 127, far = ((abs(Y - from) * 39) >> 2) + NEAR, px = (rx / far) | 0;
    const down = ((ry / far) | 0) * 256, t = clip((2 * abs(px) + abs(down - over) + abs(px - last) * 32) >> 8, 400, 9000), half = t >> 1, tp = (16777216 / t) | 0; // how much of a tooth of the fan goes into one LED of this row. The two after it are half of that and its inverse
    last = px, over = down;
    if (y < 0) continue;
    const w = 2 * s.bars + ((edge * abs(bend)) >> 13) + ((abs(s.lens) * (Y + ABOVE)) >> 2), wh = w >> 1, wp = (16777216 / w) | 0; // the same for the first plate
    let p = down - 63 * px - ray, q = (Math.imul(Y, qy) - 63 * qx + s.pane) | 0; // p is the fan, 16777216 to a tooth
    for (let x = 0; x < W; x += 4) { // every fourth LED is leant over, and those between lie on a straight line, unless a pane ends there
      const X = 2 * x - 63, e = (q + 8 * qx) | 0, f = q >> 16, g = e >> 16, u = bow(s, X, Y, (f * bend) >> 15);
      if (abs(g - f) < 32768) {
        const on = (bow(s, X + 8, Y, (g * bend) >> 15) - u) << 16 >> 16;
        row[x] = u, row[x + 1] = (u + (on >> 2)) & 65535, row[x + 2] = (u + (on >> 1)) & 65535, row[x + 3] = (u + ((on * 3) >> 2)) & 65535;
      } else for (let i = 0; i < 4; i++) row[x + i] = bow(s, X + 2 * i, Y, ((((q + 2 * i * qx) | 0) >> 16) * bend) >> 15);
      q = e;
    }
    q = (q - 128 * qx) | 0;
    for (let x = 0; x < W; x++, p += 2 * px, q = (q + 2 * qx) | 0) {
      const f = q >> 16, gap = 32768 - abs(f), u = row[x], v = (p >> 8) & 65535, m = min(u, 65536 - u), n = min(v, 65536 - v), i = ink3(u - v);
      r = ink[i], g = ink[i + 1], b = ink[i + 2];
      if (m < wh) mix((u < 32768 ? 65535 : 0) - v, 128 - ((m * wp) >> 16)); // where a tooth drops back inside an LED there is some of both sides
      if (n < half) mix(u - (v < 32768 ? 65535 : 0), 128 - ((n * tp) >> 16));
      if (gap < edge) mix(bow(s, 2 * x - 63, Y, -((f * bend) >> 15)) - v, (((edge - gap) << 7) / edge) | 0); // and where one pane ends there is some of the next
      display.setPixel(x, y, r, g, b);
    }
  }
}
