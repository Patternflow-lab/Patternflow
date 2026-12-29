// ===== Patternflow pattern =====
// Title:   Folding Frequency
// Family:  aliasing
// Idea:    One wave lies across the panel and gets finer the farther it is from a point near the middle. Where a crest is wider than two LEDs the panel shows it as it is, in white. Past that the LEDs are too far apart to follow, and what they show is a wave that is not there, coarser and running its own way, in red. The panel has one such ghost for every way the wave can slip a whole crest between two LEDs
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 771, sheet 773. Two samples to a wave is Harry Nyquist's limit of 1928, and the frequency where what is finer folds back is called the folding frequency
// Round:   773
// ===============================
// @matrix 64x128
// @knobs Fine=-2..2, Ways=0..3, Cell=0..3, Tilt=-1..1
// Buttons: K1 tap takes the ghosts away for a second
// Knob 1: how fine the wave is, from a few crests as wide as a hand to one that is nearly all ghosts
// Knob 2: how the wave lies, from rings through one straight bar to a crossing of four ways and then of six
// Knob 3: how many LEDs share one reading of it, from each its own to blocks of ten
// Knob 4: how far the wave is laid back, from upright to a floor that runs away from the eye
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, FADE = 22; // sixty steps a second, and a turned knob comes in over this many
const FINE = [7.4e6, 18e6, 41e6, 70e6, 108e6]; // K1's, how much finer the wave gets with every LED, 2^32 to a wave
const RISE = [230, 256, 112, 30], FALL = [180, -8, -236, -40], THIRD = [0, 0, 26, 170]; // K2's, how the wave bends one way, the other way, and three ways, 256 for as much as K1 says
const CELL = [1, 2, 3, 4, 5, 6, 8, 10], SHARE = [16, 32, 48, 64, 80, 96, 128, 160], SWAY = [96, 84, 60, 28, 13];
const TRUE = [0, 0, 0, 42, 42, 46, 152, 148, 142, 255, 250, 238], GHOST = [0, 0, 0, 74, 0, 8, 226, 16, 18, 255, 116, 100]; // from no light to all of it, for what is there and for what is not
const PACE = [560, 13, 14, 29, 5]; // how far the crests, the point across and up, the fineness and the slant go in a step, 65536 to a round
const LOW = [-512, 0, 0, -256], HIGH = [512, 768, 768, 256];
const { imul, abs, min, max, floor } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const part = (v, k) => floor(v / k); // rounds down, where a shift would lose what is past 32 places
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + part((stops[i + 1] - stops[i]) * (at - i * 256), 256); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), beat: ints(256), ink: new Uint8Array(17 * 128 * 3), old: ints(4), now: ints(4), want: ints(4), way: ints(5), mix: FADE, first: 1, us: 0, ask: 0, hold: 0, hush: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 256; i++) { // one crest: up in a sixteenth of a wave, and slowly down
    const d = i < 16 ? i * 16 : 256 - floor(((i - 16) * 256) / 240);
    s.beat[i] = (d * d + d * 96) >> 8;
  }
  for (let m = 0; m < 17; m++) for (let i = 0; i < 128; i++) {
    const j = min(2, floor(i / 43)), f = i - j * 43, most = j < 2 ? 43 : 41;
    for (let z = 0; z < 3; z++) {
      const a = TRUE[j * 3 + z] * (most - f) + TRUE[j * 3 + 3 + z] * f, b = GHOST[j * 3 + z] * (most - f) + GHOST[j * 3 + 3 + z] * f;
      s.ink[(m * 128 + i) * 3 + z] = floor((a * (16 - m) + b * m) / (most * 16));
    }
  }
  for (let i = 0; i < 5; i++) s.way[i] = floor(Math.random() * 4294967296) >>> 16;
}
function step(s) {
  const slow = s.mix < FADE ? 2 : 0; // all of it goes slower while a knob is turned, or what the knob does on top would flicker
  for (let i = 0; i < 5; i++) s.way[i] = (s.way[i] + (PACE[i] >> slow)) & 65535;
  if (s.mix < FADE) s.mix++;
  if (s.mix === FADE) {
    let far = 0;
    for (let i = 0; i < 4; i++) s.old[i] = s.now[i], far |= s.want[i] - s.now[i];
    if (far) { s.mix = 1; for (let i = 0; i < 4; i++) s.now[i] = s.want[i]; }
  }
  if (s.ask && !s.hold) s.ask = 0, s.hold = 120;
  if (s.hold) s.hold--;
  s.hush = clip(s.hush + (s.hold > 50 ? 20 : -6), 0, 256);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.old[i] = s.now[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
/** The wave for one setting of the knobs: what each row of cells needs to know of it. */
function lay(s, k) {
  const { way } = s, at = (k[2] * 7 + 384) / 768 | 0, cell = CELL[at];
  const lean = k[3] + 256, sway = part(pick(SWAY, k[0] + 512) * 512, 512 + lean), fine = part(pick(FINE, k[0] + 512) * (106496 + ((wave(s, way[3]) * sway) >> 6)), 6656 * SHARE[at]), rise = pick(RISE, k[1]), fall = pick(FALL, k[1]), third = pick(THIRD, k[1]);
  const turn = 2700 + ((wave(s, way[4]) * sway) >> 8), c = wave(s, turn + 16384), n = wave(s, turn), c3 = wave(s, turn * 3 + 16384), n3 = wave(s, turn * 3);
  const cc = (c * c) >> 14, cn = (c * n) >> 14, nn = (n * n) >> 14;
  const a = part(fine * ((rise * cc + fall * nn) >> 8), 16384), b = part(fine * (((rise - fall) * 2 * cn) >> 8), 16384), d = part(fine * ((rise * nn + fall * cc) >> 8), 16384);
  const deep = part(fine * third, 256 * 48), kc = part(deep * c3, 16384), kn = part(deep * n3, 16384);
  return { cell, a, b, d, kc, kn, tilt: lean * 199, x: -30000 + ((wave(s, way[1]) * sway) >> 4), y: -200000 + lean * 310 + ((wave(s, way[2]) * sway) >> 4) }; // the point is so far from the middle of the foot of the panel, 4096 to an LED
}
/** One row of cells: the wave along it, as what to add up for the first, second and third power of the way across. */
function row(l, j, out, o) {
  const hy = j * 2 * l.cell + l.cell - 1, w = floor(4294967295 / (65536 + ((l.tilt * (hy - 41)) >> 8))), E = part(-63 * w, 32) - l.x, v = part((hy - 255) * w, 32) - l.y, vv = part(v * v, 4096);
  const s2 = part(w * w, 262144), s3 = part(s2 * w, 131072);
  const F2 = l.a - part(3 * l.kn * v, 4096), F1 = part(l.b * v, 4096) - part(3 * l.kc * vv, 4096), F0 = part(part(l.d + part(l.kn * v, 4096), 256) * vv, 16);
  const kE = part(l.kc * E, 4096);
  out[o + 3] = part(l.kc * s3, 65536);
  out[o + 2] = part((3 * kE + F2) * s2, 65536);
  out[o + 1] = part(part(part((3 * kE + 2 * F2) * E, 4096) + F1, 256) * w, 512);
  out[o] = part(part(part((kE + F2) * E, 4096) + F1, 1024) * E, 4) + F0;
}
const LIGHT = new Uint8Array(W * 2), SIDE = new Uint8Array(W * 2);
/** The light and the side of every cell in row j. */
function read(s, l, j, z) {
  const { beat } = s, { cell } = l, keep = 256 - s.hush, near = (j & 1) * 4, next = 4 - near;
  if (l.done !== j) row(l, j, l.line, near);
  row(l, j + 1, l.line, next), l.done = j + 1;
  const L = l.line, p0 = (L[near] + s.way[0] * 65536) | 0, p1 = L[near + 1] | 0, p2 = L[near + 2] | 0, p3 = L[near + 3] | 0;
  const g0 = part(L[near + 1] * cell, 524288), g1 = part(L[near + 2] * cell, 16384), g2 = part(L[near + 3] * cell * 3, 2048); // how much of a wave goes by from one cell to the next, 4096 to a wave
  const h0 = part(L[next] - L[near], 1048576), h1 = part(L[next + 1] - L[near + 1], 65536), h2 = part(L[next + 2] - L[near + 2], 4096), h3 = part(L[next + 3] - L[near + 3], 256);
  for (let i = 0, h = cell - 1; h < 128 + cell; i++, h += 2 * cell) {
    if (i * cell >= W) break;
    const ph = (imul(imul(imul(p3, h) + p2, h) + p1, h) + p0) >>> 24;
    const gx = ((((g2 * h) >> 4) + g1) * h >> 4) + g0, gy = ((((((h3 * h) >> 4) + h2) * h >> 4) + h1) * h >> 4) + h0, g = max(abs(gx), abs(gy));
    const m = clip((g - 1984) >> 3, 0, 16), far = clip((floor(g / cell) - 18000) >> 6, 0, 256), c = ((256 - far) * (m ? (m * keep + (16 - m) * 256) >> 4 : 256)) >> 8;
    const mean = 60 - ((far * 48) >> 8);
    LIGHT[z + i] = min(127, (mean * 256 + (beat[ph] - mean) * c) >> 9), SIDE[z + i] = m;
  }
}
export function draw(display, params) {
  const s = params.st, { ink, mix } = s, sheets = mix < FADE ? [lay(s, s.old), lay(s, s.now)] : [lay(s, s.now)];
  for (const l of sheets) l.line = new Float64Array(8), l.done = -1;
  const last = sheets.length - 1, [A, B] = [sheets[0], sheets[last]];
  for (let y = 0; y < H; y++) {
    if (y % A.cell === 0) read(s, A, y / A.cell, 0);
    if (last && y % B.cell === 0) read(s, B, y / B.cell, W);
    for (let x = 0; x < W; x++) {
      const i = floor(x / A.cell), p = (SIDE[i] * 128 + LIGHT[i]) * 3;
      if (!last) { display.setPixel(x, y, ink[p], ink[p + 1], ink[p + 2]); continue; }
      const k = W + floor(x / B.cell), q = (SIDE[k] * 128 + LIGHT[k]) * 3, z = FADE - mix;
      display.setPixel(x, y, part(ink[p] * z + ink[q] * mix, FADE), part(ink[p + 1] * z + ink[q + 1] * mix, FADE), part(ink[p + 2] * z + ink[q + 2] * mix, FADE));
    }
  }
}
