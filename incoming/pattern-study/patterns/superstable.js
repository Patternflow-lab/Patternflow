// ===== Patternflow pattern =====
// Title:   Superstable
// Family:  lyapunov
// Idea:    Every LED keeps one number between nothing and everything and moves it four times a beat by the same rule, more brings more until there is too much and then it falls. How strongly it grows is read off three settings that change across the panel, taken in turn. Some LEDs settle into a round they repeat for ever and some never do, and the light is how firmly each one has settled: the bright lines are where a push dies out at once, and the dark is where nothing settles at all. Many LEDs could settle in either of two ways and stay with the one they came to first, so there are two sheets, teal and crimson, that lie one over the other
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 767, sheet 769; the population rule of R. May (1976) with its growth switched in turn between settings and drawn by its Lyapunov exponent (M. Markus and B. Hess, 1989), from memory, here kept running instead of drawn once, with a few rows starting afresh in every beat
// Round:   769
// ===============================
// @matrix 64x128
// @knobs Sway=0..1, Order=0..4, Twist=0..1, Pleats=0..1
// Buttons: K1 tap throws every LED out of its round and starts them all from another number, so they settle again from the bright lines outward, and where two sheets lie one over the other the one behind comes to the front
//
// The three settings are the three sides of a room. In the room stand solid shapes of settled LEDs, and the panel is a flat cut through them that drifts a little by itself.
// Knob 1: how far the picture swings from side to side on its way down the panel. All the way down every edge runs straight, and all the way up the same edges snake across the whole width. The swings climb slowly by themselves, and a turn of the knob winds them up faster
// Knob 2: what order the settings take their turns in. Every whole number is another order, and another set of shapes stands in the room: level bands, a hanging loop, a horn on a slab, one slow bend, upright rods. In between they melt from one into the next
// Knob 3: the picture wrung like a cloth, the top turned one way and the bottom the other, while the whole of it goes three quarters of a turn round. All the way down it hangs flat. On the way up crimson bows into a bowl and sinks with teal closing over it, and at the top end teal is the tongue and crimson hooks round it
// Knob 4: how many pleats the panel is folded into. All the way down it is one piece pulled tall. Turned up, creases come in from the top and the bottom, each pleat the mirror of the one before, until four are stacked up
//
// Everything after this line is whole numbers but for one product, which is a 32-bit float in both, and firmware does the same sums.
const W = 64, H = 128, N = W * H;
const MID = [13670, 12857, 12411], ACROSS = [6014, -3832, -797], DOWN = [-1313, -588, -7033], DEEP = [3690, 6039, -1194]; // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
const SWING = [140, 330, 380], RATE = [4618244, 5506368, 3869340]; // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
const SWAY = 60, CLIMB = 7000000, WIND = 4, WRING = 560, SPIN = 98304, TALL = 208, CREASE = 816; // what the knobs come to at their ends: how many LEDs a swing goes to each side and how much of one it climbs in a beat and in a step of the knob, how far the top row is turned in 1024ths of a whole turn and three quarters of a turn for all of them, how tall one pleat stands with 256 for the whole panel, and how many more come in
const ORDER = [2, 2, 2, 2, 0, 2, 0, 1, 2, 1, 0, 1, 2, 2, 1, 1, 0, 1, 0, 1]; // which setting each of the four moves of a beat takes, for each whole number of knob 2
const BEAT = 33333, FULL = 1 << 30, START = [32768, 13107], LOST = 4000, QUICK = 12, HEAL = 36, HOLD = 2, REST = 15; // thirty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, how long the light keeps up after a knob has turned, how long more rows start again, how many beats a row waits for its light, and how long a tap has to be waited for
const INK = [ // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
];
const HIGH = [256, 1024, 256, 256], MOST = [999, 96, 32, 999]; // where the knobs end, and how far each may go in a beat
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const F = new Float32Array(1), B = new Int32Array(F.buffer);
const bits = (v) => (F[0] = v, B[0]); // how a float is written down, which is its logarithm near enough
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { k: ints(4), to: ints(4), first: 1, us: 0, quick: 0, heal: 0, next: 0, rest: 0, from: 0, x: new Uint16Array(N), e: new Int16Array(N), m: new Uint16Array(N), was: new Int16Array(N), grow: ints(1024), sin: ints(1024), ph: ints(3), sway: 0, ink: ints(1056 * 2) };
  for (let i = 0; i < 1024; i++) s.grow[i] = (bits(i || 1) - bits(256)) >> 12; // what the four settings add, 512 to a doubling of each
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 3; i++) s.ph[i] = Math.floor(Math.random() * 4294967296) | 0;
  for (let i = 0; i < 1056; i++) { // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const v = Math.max((768 - i) * 89 - 1000, 0), t = i < 768 ? Math.min(1279, div(v * 1434, 6000 + v)) : Math.min(256, ((i - 768) * 89) >> 5), j = i < 768 ? (t >> 8) * 3 : 18, f = t & 255;
    for (let n = 0; n < 2; n++) for (let z = 2; z >= 0; z--) { const p = n * 21 + j + z; s.ink[i * 2 + n] = (s.ink[i * 2 + n] << 8) | (i < 768 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8); }
  }
  s.x.fill(START[0]);
}
function beat(s) {
  const { k, x, e, m, was, grow, sin } = s, c = [0, 0, 0], go = [0, 0, 0];
  for (let i = 0; i < 4; i++) { const d = s.to[i] - k[i], a = MOST[i]; if (d) k[i] += clip(div(d, 2) || Math.sign(d), -a, a), s.quick = QUICK, s.heal = HEAL; } // the picture follows the knobs
  if (s.quick) s.quick--;
  if (s.heal) s.heal--;
  if (s.rest) s.rest--;
  const keep = s.quick ? 2 : 4, few = s.quick ? 1 : 2, many = s.heal ? 4 : 2; // the light keeps up while a knob turns
  s.next = (s.next + many) & 127; // a few rows start again in every beat, so that each LED is where its own settings put it and not where the picture was before
  for (let i = 0; i < 3; i++) go[i] = (sin[s.ph[i] >>> 22] * SWING[i]) >> 14, s.ph[i] = (s.ph[i] + RATE[i]) | 0;
  s.sway = (s.sway + CLIMB) | 0;
  const fold = TALL + ((k[3] * CREASE) >> 8);
  for (let i = 0; i < 3; i++) c[i] = MID[i] * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4);
  const at = Math.min(3, k[1] >> 8) * 4, f = k[1] - at * 64, move = [0, 1, 2, 3].map((n) => { // the setting of each of the four moves, part of the way from one order to the next
    const i = ORDER[at + n], j = ORDER[at + n + 4], mix = (a) => (a[i] * (256 - f) + a[j] * f) >> 8;
    return [mix(c), mix(ACROSS), mix(DOWN)];
  });
  const most = (r) => clip(r, 6144, 16380), f32 = Math.fround;
  for (let y = 0, i = 0; y < H; y++) {
    const p = (((2 * y - 127) * fold) >> 5) + 1024 & 4095, d = p < 2048 ? p - 1024 : 3072 - p; // where the row is in its pleat, in sixteenths of an LED from the middle
    const turn = (k[2] * (WRING * (2 * y - 127) - SPIN) >> 15) & 1023, si = sin[turn], co = sin[(turn + 256) & 1023], x0 = ((k[0] * SWAY * sin[(y * 20 + k[0] * WIND + (s.sway >>> 22)) & 1023]) >> 18) - 504;
    const rows = move.map(([c, u, v]) => { const a = (u * co + v * si) >> 14, b = (v * co - u * si) >> 14; return [c * 16 + a * x0 + b * d, a * 16]; }); // where the row starts and how much the next LED adds
    const since = (s.next - y) & 127, late = since < many * HOLD ? 31 : few, slow = late > 9 ? 31 : 4; // the light of a row that has just started again waits until it has settled
    if (since < many) x.fill(START[s.from], y * W, y * W + W);
    let [a, b, g, w] = rows.map((n) => n[0]);
    const [da, db, dg, dw] = rows.map((n) => n[1]);
    for (let q = 0; q < W; q++, i++) {
      const old = x[i], r0 = most(a >> 12), r1 = most(b >> 12), r2 = most(g >> 12), r3 = most(w >> 12);
      const w0 = old * (65536 - old), z1 = ((w0 >> 14) * r0) >> 14, w1 = z1 * (65536 - z1), z2 = ((w1 >> 14) * r1) >> 14, w2 = z2 * (65536 - z2), z3 = ((w2 >> 14) * r2) >> 14, w3 = z3 * (65536 - z3);
      const all = bits(f32(f32(FULL - w0) * f32(FULL - w1)) * f32(f32(FULL - w2) * f32(FULL - w3)));
      const sum = Math.max((all >> 15) - 63232, -10752) + grow[(r0 + r1 + r2 + r3) >> 6]; // how much a push grows or dies in the four moves
      x[i] = ((w3 >> 14) * r3) >> 14, m[i] += (old - m[i]) >> slow;
      const f = e[i], near = (y ? e[i - W] : f) + (q ? e[i - 1] : f) + (q < W - 1 ? e[i + 1] : f) + (y < H - 1 ? e[i + W] : f); // the light runs over into the ones round it, so one that settles alone in the dark does not show
      const then = was[i], calm = then + ((sum - then) >> late);
      e[i] = f + ((calm + then - f) >> (keep + (f > 0))) + (((near - 4 * f) * 3) >> 5), was[i] = calm; // over a few beats, for the ones that take two or four to come round. The ones that settle nowhere take longer to change, so the dark stays quiet
      a += da, b += db, g += dg, w += dw;
    }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.to[i] = clip(Math.floor(kv[i] * 256 + 0.5), 0, HIGH[i]); if (s.first) s.k[i] = s.to[i]; }
  if (s.first) { s.first = 0; for (let i = 0; i < 60; i++) beat(s); }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.from ^= 1, s.x.fill(START[s.from]), s.e.fill(LOST), s.quick = 0, s.rest = REST;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= BEAT) s.us -= BEAT, beat(s);
}
export function draw(display, params) {
  const { e, m, ink } = params.st;
  for (let i = 0; i < N; i++) {
    const p = clip((e[i] + 24576) >> 5, 0, 1055) * 2, h = clip(((m[i] - 20000) * 9) >> 10, 0, 256), a = ink[p], b = ink[p + 1], c = a & 0xff00ff, f = (a >> 8) & 255; // which of the two ways it settled is where it stands when the beat begins
    const rb = (c + ((((b & 0xff00ff) - c) * h) >> 8)) & 0xff00ff;
    display.setPixel(i & 63, i >> 6, rb & 255, f + ((((b >> 8) & 255) - f) * h >> 8), rb >> 16);
  }
}
