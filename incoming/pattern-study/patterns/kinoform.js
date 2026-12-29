// ===== Patternflow pattern =====
// Title:   Kinoform
// Family:  kinoform
// Idea:    A lens can be thinned by cutting it into zones and taking the whole thicknesses out of each. What is left bends light just as far, only the bending starts over at every cut. Here two sets of soft bars lie on top of one another. One fans out from a point far above the panel. The other is seen through slanting panes, and through a pane it leans a little more with every line, thirty one degrees one way at one edge and thirty one the other way at the other, so straight bars stand there as bows, and at the next pane it starts over with a jump. Where both sets are on the same side of the middle there is light, and it climbs from a dark brown to ivory. Where they are on opposite sides there is a deep red, and between the two it is black. The panes, the bars and the fan drift past each other, so a bow swells up, runs into a cut and goes on somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 779, sheet 781; the formula was bred, not written, by crossing random formulas and keeping what looked best for four generations (K. Sims, Artificial Evolution for Computer Graphics, 1991); the name is that of the flat lens whose profile is wrapped at every wavelength (L. B. Lesem, P. M. Hirsch and J. A. Jordan, 1969), after the stepped lighthouse lens of A. Fresnel, 1822
// Round:   781
// ===============================
// @matrix 64x128
// @knobs Bend=-1..2, Panes=2..5, Turn=0..2, Source=-1..1
// Buttons: K1 tap makes every pane lean the other way, in about two seconds, and halfway there the cuts are gone and the whole fan stands straight
//
// Knob 1: how far the bars lean from one edge of a pane to the other. All the way down they do not lean at all, so there are no cuts and one straight fan stands over the whole panel. It opens a third of the way up, at 62 degrees, where the bars are bows. All the way up it is 242, the bars curl round on themselves inside each pane and cross the fan as a warped board of blocks
// Knob 2: how many panes there are. It opens all the way down, with one cut or two on the panel. All the way up they are six LEDs wide, there is no room left for a bow, and the cuts themselves are what is seen, a fine blind with the broad fan behind it
// Knob 3: which way the other bars run. All the way down, where it opens, they are rays that come down the panel. On the way up they lie over to the side, and all the way up they lie flat, thin at the top and thicker the nearer they come, and cut the bows into tiers
// Knob 4: where the fan comes from. In the middle, where it opens, that is a little above the panel. All the way down it is far off, the rays are next to parallel, and three or four great bows fill the panel. All the way up it is in the middle of the panel, and what comes down from it also goes up, so the rays break there and stand as sharp corners to the left and right
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667;
const BEND = [0, 5700, 12500, 22000], PANES = [420, 1000, 2300, 5000], TURN = [31500, 40000, 49152], SOURCE = [-640, -330, -176, -90, 0]; // K1's, the lean at the edge of a pane, 65536 to a turn, K2's, 1024 for a pane to 32 LEDs, K3's, the way the rays are laid out, 65536 to a turn, and K4's, where they come from, in half LEDs from the middle of the panel
const BARS = 620, RAYS = 104000, NEAR = 461, DOWN = 9766, OVER = 23000, SLANT = 18774, SWAY = 2600; // how close the bars are, how close the rays are, how near the eye is to where they come from, how much closer they get on the way there, how often light and dark take turns within one ray, and how the panes lie and how far that sways, 65536 to a turn
const PANE = 430, BAR = 547, RAY = 342, BEAT = 240, TILT = 61; // how fast each of them goes, 4294967296 to a turn and for a millionth of a second
const LIGHT = [0, 0, 0, 50, 31, 23, 98, 70, 50, 148, 111, 79, 185, 149, 110, 214, 181, 140, 239, 214, 175, 247, 232, 203, 255, 248, 228]; // both on the same side, from none to the most
const DEEP = [0, 0, 0, 17, 2, 4, 33, 3, 8, 49, 6, 12, 63, 7, 15, 77, 9, 18, 91, 11, 21, 106, 14, 25, 120, 16, 28]; // on opposite sides
const LOW = [-256, 512, 0, -256], HIGH = [512, 1280, 512, 256], FAST = [6, 6, 5, 5]; // the ends of the four knobs, 256 to one, and how fast each follows the hand
const { min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const bars = (s, x, y, th, at) => abs((((((x * wave(s, th + 16384) - y * wave(s, th)) >> 4) * BARS) >> 10) - at) << 16 >> 16) - 16384; // up and down in straight lines, across a way that leans by th
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), ink: new Uint8Array(3072), k: ints(4), want: ints(4), pane: 0, bar: 0, ray: 0, beat: 0, tilt: 0, lean: 16384, to: 16384, tick: 0, first: 1 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let v = 0; v < 512; v++) for (let z = 0; z < 3; z++) { // 512 and up for the light, 511 and down for the red
    const j = (v >> 6) * 3 + z, f = v & 63;
    s.ink[(512 + v) * 3 + z] = (LIGHT[j] * (64 - f) + LIGHT[j + 3] * f) >> 6;
    s.ink[(511 - v) * 3 + z] = (DEEP[j] * (64 - f) + DEEP[j + 3] * f) >> 6;
  }
  const dice = () => Math.floor(Math.random() * 4294967296) | 0;
  s.pane = dice(), s.bar = dice(), s.ray = dice(), s.beat = dice(), s.tilt = dice();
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
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    const d = s.to - s.lean;
    s.lean += clip(((d / 16) | 0) || Math.sign(d), -400, 400);
  }
  s.pane = (s.pane + PANE * us) | 0, s.bar = (s.bar + BAR * us) | 0, s.ray = (s.ray + RAY * us) | 0, s.beat = (s.beat + BEAT * us) | 0, s.tilt = (s.tilt + TILT * us) | 0;
}
export function draw(display, params) {
  const s = params.st, { k, ink } = s;
  const bend = (pick(BEND, k[0] + 256) * s.lean) >> 14, many = pick(PANES, k[1] - 512) * 4, turn = pick(TURN, k[2]), from = pick(SOURCE, (k[3] + 256) * 2);
  const slant = SLANT + ((wave(s, s.tilt >> 16) * SWAY) >> 14), qx = wave(s, slant + 16384) * many, qy = wave(s, slant) * many; // how far through a pane it is from one half LED to the next, 4294967296 for all of it
  const edge = min((abs(qx) + abs(qy)) >> 16, 8192), bar = s.bar >> 16, ray = s.ray >> 8, beat = s.beat >> 16;
  const rx = ((wave(s, turn + 16384) * RAYS) >> 4) * 4, ry = wave(s, turn) * DOWN;
  for (let y = 0; y < H; y++) {
    const Y = 2 * y - 127, far = ((abs(Y - from) * 39) >> 2) + NEAR, px = (rx / far) | 0;
    let p = ((ry / far) | 0) * 256 - 63 * px - ray, q = (Math.imul(Y, qy) - 63 * qx + s.pane) | 0; // p is the ray, 16777216 to one
    for (let x = 0; x < W; x++, p += 2 * px, q = (q + 2 * qx) | 0) {
      const X = 2 * x - 63, f = q >> 16, th = (f * bend) >> 15, gap = 32768 - abs(f);
      let a = bars(s, X, Y, th, bar);
      if (gap < edge) a += (((bars(s, X, Y, -th, bar) - a) * (edge - gap)) / (2 * edge)) | 0; // on a cut there is some of both sides
      const b = wave(s, ((wave(s, p >> 8) * OVER) >> 14) + beat), i = clip(((a * b) >> 19) + 512, 0, 1023) * 3;
      display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]);
    }
  }
}
