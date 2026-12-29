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
// @knobs Fine=-2..2, Ways=0..4, Swell=0..3, Whirl=0..1
// Buttons: K1 tap takes the ghosts away for a second
// Knob 1: how fine the wave is, from a few broad crests to one that is nearly all ghosts
// Knob 2: how the wave lies, from rings through long bars to a crossing of four ways, and then to a star of six in the middle of the panel
// Knob 3: how far a slow swell pushes the wave aside, until its slopes are steep enough to have ghosts of their own
// Knob 4: how far the panel is wrung round its middle, until the white is wound up into a hook
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, FADE = 14; // sixty steps a second, and a turned knob comes in over this many
const FINE = [5.6e6, 12e6, 25e6, 42e6, 62e6], LEAN = [2900, 2900, 2900, 6000, 10000]; // K1's, how much finer the wave gets with every LED, 2^32 to a wave, and how far it lies over, 65536 to a round
const RISE = [-210, -30, 112, 71, 30], FALL = [-190, -236, -236, -138, -40], THIRD = [0, 0, -26, -88, -150], DOWN = [170000, 170000, 170000, 89000, 8000]; // K2's, how the wave bends one way, the other way, and three ways, 256 for as much as K1 says, and how far down its point is, 4096 to an LED
const PUSH = [80, 1000, 1640, 2200], CALM = [256, 160, 100, 52], ROLL = [36, 24, 18, 15]; // K3's, how many waves the swell pushes it, 256 to one, how much of the wave's own bend is left, and how fast the swell rolls by
const SX = 414, SY = 301; // the swell, 64 LEDs from crest to crest and lying at a slant: how much of it goes by in half an LED across and down, 65536 to one
const WRING = 48000, LOOSE = 104; // K4's, how far round the panel is wrung where it is wrung the most, 65536 to a round, and how much the wave slackens with it, 256 for all
const SWAY = [96, 84, 60, 28, 13], EASE = [256, 256, 256, 200, 150]; // how far it all wanders by itself, less where the wave is fine or bends six ways, or it would flicker
const TRUE = [0, 0, 0, 42, 42, 46, 152, 148, 142, 255, 250, 238], GHOST = [0, 0, 0, 74, 0, 8, 226, 16, 18, 255, 116, 100]; // from no light to all of it, for what is there and for what is not
const PACE = [350, 22, 24, 13, 8, 100]; // how far the crests, the point across and up, the fineness, the slant and the shade go in a step, and the swell as ROLL says, 65536 to a round
const LOW = [-512, 0, 0, 0], HIGH = [512, 1024, 768, 256];
const { abs, min, max, floor } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const part = (v, k) => floor(v / k); // rounds down, where a shift would lose what is past 32 places
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + part((stops[i + 1] - stops[i]) * (at - i * 256), 256); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), beat: ints(256), ink: new Uint8Array(17 * 128 * 3), wrung: ints(380), cos: ints(380), sin: ints(380), old: ints(4), now: ints(4), want: ints(4), way: ints(7), held: new Uint16Array(W * H), kept: 0, mix: FADE, first: 1, us: 0, ask: 0, hold: 0, hush: 0 };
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
  for (let i = 0; i < 380; i++) s.wrung[i] = floor((WRING * i * 64) / (i * 64 + 3600)); // by how far off the middle, half of it 30 LEDs out
  for (let i = 0; i < 7; i++) s.way[i] = floor(Math.random() * 4294967296) >>> 16;
}
function step(s) {
  const slow = s.mix < FADE ? 2 : 0; // all of it goes slower while a knob is turned, or what the knob does on top would flicker
  for (let i = 0; i < 7; i++) s.way[i] = (s.way[i] + ((i < 6 ? PACE[i] : pick(ROLL, s.now[2])) >> slow)) & 65535;
  if (s.mix < FADE) s.mix++;
  if (s.mix === FADE) {
    let far = 0;
    for (let i = 0; i < 4; i++) s.old[i] = s.now[i], far |= s.want[i] - s.now[i];
    if (far) { s.mix = 1, s.kept = 0; for (let i = 0; i < 4; i++) s.now[i] = s.want[i]; }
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
function bend(s, fine, rise, fall, turn) {
  const c = wave(s, turn + 16384), n = wave(s, turn), cc = (c * c) >> 14, cn = (c * n) >> 14, nn = (n * n) >> 14;
  return [part(fine * ((rise * cc + fall * nn) >> 8), 16384), part(fine * (((rise - fall) * 2 * cn) >> 8), 16384), part(fine * ((rise * nn + fall * cc) >> 8), 16384)];
}
/** Both waves for one setting of the knobs, worked out from where the panel is wrung: six LEDs above its middle. There they stand still, and the rest slides when the point does. */
function lay(s, k) {
  const { way } = s, sway = (pick(SWAY, k[0] + 512) * pick(EASE, k[1])) >> 8, calm = (pick(CALM, k[2]) * (65536 - LOOSE * k[3])) >> 15;
  const fine = part(pick(FINE, k[0] + 512) * calm * (106496 + ((wave(s, way[3]) * sway) >> 6)), 54525952), turn = pick(LEAN, k[0] + 512) + ((wave(s, way[4]) * sway) >> 8);
  const p = (wave(s, way[1]) * sway) >> 4, q = pick(DOWN, k[1]) + ((wave(s, way[2]) * sway) >> 4), far = part(p * p - q * q, 4096), both = part(p * q, 4096); // the point, 4096 to an LED
  const [a, b, d] = bend(s, fine, pick(RISE, k[1]), pick(FALL, k[1]), turn), deep = part(fine * pick(THIRD, k[1]), 256 * 48), c = part(deep * wave(s, turn * 3 + 16384), 16384), n = part(deep * wave(s, turn * 3), 16384);
  const [e, f, g] = bend(s, 1.8e6, 180, -180, turn + 8192), push = pick(PUSH, k[2]), swell = (wave(s, way[6]) * push) >> 6;
  for (let i = 0; i < 380; i++) { const at = (s.wrung[i] * k[3]) >> 8; s.cos[i] = wave(s, at + 16384), s.sin[i] = wave(s, at); }
  return { push, cos: s.cos.slice(), sin: s.sin.slice(), rows: [new Int32Array(69), new Int32Array(69)], dim: new Int32Array(69), way: way[0] - swell, dusk: way[5] - (swell >> 3),
    u: part(part(-2 * a * p - b * q, 4096) + part(3 * (c * far + 2 * n * both), 4096), 65536), v: part(part(-b * p - 2 * d * q, 4096) + part(3 * (n * far - 2 * c * both), 4096), 65536),
    uu: part(a - part(3 * (c * p + n * q), 4096), 1024), uv: part(b + part(6 * (c * q - n * p), 4096), 1024), vv: part(d + part(3 * (c * p + n * q), 4096), 1024), c: part(c, 16), n: part(n, 16),
    xx: part(e, 1024), xy: part(f, 1024), yy: part(g, 1024), x: part(-2 * e * p - f * q, 268435456), y: part(-f * p - 2 * g * q, 268435456) };
}
const DOT = new Uint16Array(W);
/** The colour of every LED in row j. Row -1 is only for row 0 to be measured against. */
function read(s, l, j, dot, z) {
  const { beat, way } = s, { cos, sin, push, uu, uv, vv, c, n } = l, here = l.rows[j & 1], last = l.rows[~j & 1], { dim } = l, keep = 256 - s.hush, Y = j * 2 - 115, YY = Y * Y;
  for (let i = 0; i < 69; i += 2) { // the wave in every other column, from three to the left of the panel to two past it
    const X = i * 2 - 69, rr = X * X + YY, k = rr >> 6, r = rr & 63, C = cos[k] + (((cos[k + 1] - cos[k]) * r) >> 6), N = sin[k] + (((sin[k + 1] - sin[k]) * r) >> 6);
    const u = (C * X - N * Y) >> 9, v = (N * X + C * Y) >> 9; // where this LED is once the panel is wrung, 64 to an LED
    const g = l.u + (((uu + ((c * u + 3 * n * v) >> 12)) * u + (uv - ((3 * c * v) >> 12)) * v) >> 12), h = l.v + (((vv - ((n * v) >> 12)) * v) >> 12);
    const swell = (wave(s, SX * X + SY * Y + way[6]) * push) >> 6;
    here[i] = ((g * u + h * v) >> 6) + swell; // 65536 to a wave, and all of them counted
    dim[i] = (((l.x + ((l.xx * u + l.xy * v) >> 12)) * u + (l.y + ((l.yy * v) >> 12)) * v) >> 6) + (swell >> 3); // the shade goes along with it all
  }
  for (let x = 0; x < W; x++) {
    const i = x + 3;
    if (i & 1) here[i] = (9 * (here[i - 1] + here[i + 1]) - here[i - 3] - here[i + 3]) >> 4, dim[i] = (dim[i - 1] + dim[i + 1]) >> 1; // the columns between lie on a curve through the four nearest
    if (j < 0) continue;
    const at = here[i], m = clip((max(abs(at - here[i - 1]), abs(at - last[i])) - 31744) >> 7, 0, 16); // more than half a wave from one LED to the next is more than they can show
    const sh = ((dim[i] + l.dusk) >> 8) & 255, k = m ? (m * keep + (16 - m) * 256) >> 4 : 256;
    dot[z + x] = m * 128 + min(127, ((60 * 256 + (beat[((at + l.way) >> 8) & 255] - 60) * k) * (256 - ((sh * 184) >> 8))) >> 17);
  }
}
export function draw(display, params) {
  const s = params.st, { ink, mix, held } = s, two = mix < FADE, z = FADE - mix;
  if (two && !s.kept) { // the picture a turned knob leaves is worked out once and held while it goes
    const l = lay(s, s.old);
    for (let y = -1; y < H; y++) read(s, l, y, held, max(0, y) * W);
    s.kept = 1;
  }
  const l = lay(s, s.now);
  for (let y = -1; y < H; y++) {
    read(s, l, y, DOT, 0);
    if (y < 0) continue;
    for (let x = 0; x < W; x++) {
      const q = DOT[x] * 3, p = two ? held[y * W + x] * 3 : q;
      if (!two) display.setPixel(x, y, ink[p], ink[p + 1], ink[p + 2]);
      else display.setPixel(x, y, part(ink[p] * z + ink[q] * mix, FADE), part(ink[p + 1] * z + ink[q + 1] * mix, FADE), part(ink[p + 2] * z + ink[q + 2] * mix, FADE));
    }
  }
}
