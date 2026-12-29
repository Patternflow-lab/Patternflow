// ===== Patternflow pattern =====
// Title:   Folding Frequency
// Family:  aliasing
// Idea:    One wave lies across the panel and gets finer the farther it is from a point. Where a crest is wider than two LEDs the panel shows it as it is, in white. Past that the LEDs are too far apart to follow, and what they show is a wave that is not there, coarser and running its own way, in red. It has the same shape as the real one, down to the point in the middle, because the wave has slipped exactly one crest between two LEDs. A slow swell bends both and a fold of shade passes over them
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 771, sheet 773. Two samples to a wave is Harry Nyquist's limit of 1928, and the frequency where what is finer folds back is called the folding frequency
// Round:   773
// ===============================
// @matrix 64x128
// @knobs Fine=-2..2, Ways=0..3, Swell=0..3, Posts=0..1
// Buttons: K1 tap takes the ghosts away for a second
// Knob 1: how fine the wave is, from a few broad crests to one that is nearly all ghosts
// Knob 2: how the wave lies, from rings through long bars to a crossing of four ways and then of six
// Knob 3: how far a slow swell pushes the wave aside, until its slopes are steep enough to have ghosts of their own
// Knob 4: how far the panel has parted into four posts, each of them one reading wide in the end
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, FADE = 22; // sixty steps a second, and a turned knob comes in over this many
const FINE = [5.6e6, 12e6, 25e6, 44e6, 68e6]; // K1's, how much finer the wave gets with every LED, 2^32 to a wave
const RISE = [230, 256, 112, 30], FALL = [180, -8, -236, -40], THIRD = [0, 0, 26, 110]; // K2's, how the wave bends one way, the other way, and three ways, 256 for as much as K1 says
const PUSH = [80, 480, 1140, 2048], CALM = [256, 200, 130, 60], ROLL = [36, 24, 18, 15]; // K3's, how many waves the swell pushes it, 256 to one, how much of the wave's own bend is left, and how fast the swell rolls by
const SX = 3393024, SY = 39444288; // the swell, 64 LEDs from crest to crest and lying at a slant: how much of it goes by in a sixteenth of an LED across, and in one down
const POST = [0, 20, 32, 54, 64]; // K4's, where one post ends and the next begins
const SWAY = [96, 84, 60, 28, 13], EASE = [256, 256, 256, 150]; // how far it all wanders by itself, less where the wave is fine or bends six ways, or it would flicker
const TRUE = [0, 0, 0, 42, 42, 46, 152, 148, 142, 255, 250, 238], GHOST = [0, 0, 0, 74, 0, 8, 226, 16, 18, 255, 116, 100]; // from no light to all of it, for what is there and for what is not
const PACE = [350, 22, 24, 13, 8, 100]; // how far the crests, the point across and up, the fineness, the slant and the shade go in a step, and the swell as ROLL says, 65536 to a round
const LOW = [-512, 0, 0, 0], HIGH = [512, 768, 768, 256];
const { imul, abs, min, max, floor } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const part = (v, k) => floor(v / k); // rounds down, where a shift would lose what is past 32 places
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + part((stops[i + 1] - stops[i]) * (at - i * 256), 256); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), beat: ints(256), ink: new Uint8Array(17 * 128 * 3), old: ints(4), now: ints(4), want: ints(4), way: ints(7), mix: FADE, first: 1, us: 0, ask: 0, hold: 0, hush: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 256; i++) { // one crest: up in a sixteenth of a wave, and slowly down
    const d = i < 16 ? i * 16 : 256 - floor(((i - 16) * 256) / 240);
    s.beat[i] = min(255, (d * d + d * 96) >> 8);
  }
  for (let m = 0; m < 17; m++) for (let i = 0; i < 128; i++) {
    const j = min(2, floor(i / 43)), f = i - j * 43, most = j < 2 ? 43 : 41;
    for (let z = 0; z < 3; z++) {
      const a = TRUE[j * 3 + z] * (most - f) + TRUE[j * 3 + 3 + z] * f, b = GHOST[j * 3 + z] * (most - f) + GHOST[j * 3 + 3 + z] * f;
      s.ink[(m * 128 + i) * 3 + z] = floor((a * (16 - m) + b * m) / (most * 16));
    }
  }
  for (let i = 0; i < 7; i++) s.way[i] = floor(Math.random() * 4294967296) >>> 16;
}
function step(s) {
  const slow = s.mix < FADE ? 2 : 0; // all of it goes slower while a knob is turned, or what the knob does on top would flicker
  for (let i = 0; i < 7; i++) s.way[i] = (s.way[i] + ((i < 6 ? PACE[i] : pick(ROLL, s.now[2])) >> slow)) & 65535;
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
/** A wave that bends so much along the slant and so much across it: what goes with x times x, x times y and y times y. */
function bend(s, fine, rise, fall, turn, to) {
  const c = wave(s, turn + 16384), n = wave(s, turn), cc = (c * c) >> 14, cn = (c * n) >> 14, nn = (n * n) >> 14;
  to.a = part(fine * ((rise * cc + fall * nn) >> 8), 16384), to.b = part(fine * (((rise - fall) * 2 * cn) >> 8), 16384), to.d = part(fine * ((rise * nn + fall * cc) >> 8), 16384);
}
/** Both waves for one setting of the knobs: what each row of LEDs needs to know of them. */
function lay(s, k) {
  const { way } = s, sway = (pick(SWAY, k[0] + 512) * pick(EASE, k[1])) >> 8, calm = pick(CALM, k[2]), fine = part(pick(FINE, k[0] + 512) * calm * (106496 + ((wave(s, way[3]) * sway) >> 6)), 27262976), third = pick(THIRD, k[1]);
  const turn = 2900 + ((wave(s, way[4]) * sway) >> 8), push = pick(PUSH, k[2]), cut = max(0, k[3] - 15), l = { push: push * 1024, line: new Float64Array(6), done: -1, post: new Int32Array(W), thin: 256 - ((cut * (23838 - 33 * cut)) >> 14) }, f = l.fold = { kc: 0, kn: 0 };
  bend(s, fine, pick(RISE, k[1]), pick(FALL, k[1]), turn, l);
  const deep = part(fine * third, 256 * 48);
  l.kc = part(deep * wave(s, turn * 3 + 16384), 16384), l.kn = part(deep * wave(s, turn * 3), 16384);
  l.x = (wave(s, way[1]) * sway) >> 4, l.y = 146000 + ((wave(s, way[2]) * sway) >> 4); // the point is so far from the middle of the panel, 4096 to an LED
  bend(s, 1.8e6, 180, -180, turn + 8192, f);
  f.x = l.x >> 1, f.y = l.y >> 1;
  const o = new Float64Array(3);
  row(l, 64, o, 0), l.at = floor(o[0] + (o[1] + (o[2] + l.kc3 * 512) * 512) * 512) + wave(s, ((SX * 512 + SY * 64) >>> 16) + way[6]) * l.push; // both are counted from the middle of the panel, so it is the rest that slides when the point does
  row(f, 64, o, 0), f.at = floor(o[0] + (o[1] + o[2] * 512) * 512);
  l.k1 = (push * 5205) >> 12, l.k2 = (push * 3782) >> 12; // how steep the swell is halfway up, 4096 to a wave, across and down
  for (let x = 0, p = 0; x < W; x++) { // where the wave is read for each column: at the column itself, or as K4 goes up ever nearer the middle of the post it stands in
    if (x === POST[p + 1]) p++;
    const mid = (POST[p] + POST[p + 1] - 1) * 8;
    l.post[x] = mid + (((x * 16 - mid) * l.thin) >> 8);
  }
  return l;
}
/** One row of LEDs: the wave along it, as what to add up for the first and second power of the way across, 16 to an LED. The third is the same in every row. */
function row(l, j, out, o) {
  const E = -129024 - l.x, v = j * 4096 - 260096 - l.y, vv = part(v * v, 4096), kE = part(l.kc * E, 4096);
  const F2 = l.a - part(3 * l.kn * v, 4096), F1 = part(l.b * v, 4096) - part(3 * l.kc * vv, 4096), F0 = part(part(l.d + part(l.kn * v, 4096), 256) * vv, 16);
  l.kc3 = part(l.kc, 4096);
  out[o + 2] = part(3 * kE + F2, 256);
  out[o + 1] = part(part((3 * kE + 2 * F2) * E, 4096) + F1, 16);
  out[o] = part(part(part((kE + F2) * E, 4096) + F1, 1024) * E, 4) + F0;
}
const DOT = new Uint16Array(W * 2), SHADE = new Float64Array(3);
/** The colour of every LED in row j. */
function read(s, l, j, z) {
  const { beat, way } = s, { post, thin, push, k1, k2 } = l, keep = 256 - s.hush, near = (j & 1) * 3, next = 3 - near, L = l.line;
  if (l.done !== j) row(l, j, L, near);
  row(l, j + 1, L, next), l.done = j + 1;
  row(l.fold, j, SHADE, 0);
  const p0 = (L[near] - l.at + way[0] * 65536) | 0, p1 = L[near + 1] | 0, p2 = L[near + 2] | 0, p3 = l.kc3;
  const q0 = (SHADE[0] - l.fold.at + way[5] * 65536) | 0, q1 = SHADE[1] | 0, q2 = SHADE[2] | 0, t0 = imul(SY, j);
  const g0 = p1 >> 16, g1 = p2 >> 7, g2 = p3 * 3; // how much of a wave goes by from one LED to the next, 4096 to a wave
  const h0 = part(L[next] - L[near], 1048576), h1 = part(L[next + 1] - L[near + 1], 4096), h2 = part(L[next + 2] - L[near + 2], 16);
  for (let i = 0; i < W; i++) {
    const x = post[i], a = i * 16, at = ((imul(SX, x) + t0) >>> 16) + way[6], n = wave(s, at + 16384);
    const ph = (imul(imul(imul(p3, x) + p2, x) + p1, x) + p0 + imul(wave(s, at), push)) >>> 24, sh = (imul(imul(q2, a) + q1, a) + q0) >>> 24;
    const gx = (((((((g2 * x) >> 8) + g1) * x) >> 8) + g0 + ((k1 * n) >> 14)) * thin) >> 8, gy = (((((h2 * x) >> 8) + h1) * x) >> 8) + h0 + ((k2 * n) >> 14);
    const g = max(abs(gx), abs(gy)), m = clip((g - 1984) >> 3, 0, 16), c = m ? (m * keep + (16 - m) * 256) >> 4 : 256;
    DOT[z + i] = m * 128 + min(127, ((60 * 256 + (beat[ph] - 60) * c) * (256 - ((sh * 184) >> 8))) >> 17);
  }
}
export function draw(display, params) {
  const s = params.st, { ink, mix } = s, two = mix < FADE, A = lay(s, two ? s.old : s.now), B = two ? lay(s, s.now) : A, z = FADE - mix;
  for (let y = 0; y < H; y++) {
    read(s, A, y, 0);
    if (two) read(s, B, y, W);
    for (let x = 0; x < W; x++) {
      const p = DOT[x] * 3, q = DOT[W + x] * 3;
      if (!two) display.setPixel(x, y, ink[p], ink[p + 1], ink[p + 2]);
      else display.setPixel(x, y, part(ink[p] * z + ink[q] * mix, FADE), part(ink[p + 1] * z + ink[q + 1] * mix, FADE), part(ink[p + 2] * z + ink[q + 2] * mix, FADE));
    }
  }
}
