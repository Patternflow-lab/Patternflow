// ===== Patternflow pattern =====
// Title:   Reversibility
// Family:  reversal
// Idea:    Every LED is a pendulum let go from a place of its own, a little apart from the next one's, and all of them are pushed alike. It brightens as it climbs and is cut off where it goes over the top. When they are together the panel is one sheet of light with one hard edge across it. Time runs on, the sheet folds and is drawn out into blades, the blades into threads, and where they get finer than an LED there is only an even dusk. Then time turns round, and every LED goes back the way it came until the sheet is whole again, not one out of place
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 762; the driven pendulum, and Loschmidt's objection to Boltzmann in 1876, that every motion can be run backwards (from memory)
// Round:   762
// ===============================
// @matrix 64x128
// @knobs Moment=-1..1, Push=0..4, Cuts=-1..1, Tint=0..1
// Buttons: K1 tap turns time round, and it runs fast for a moment
//
// Knob 1: a hand on time. In the middle it runs through the whole sheet, out to the threads on either side, and back. All the way down it stays out among the threads of the past, all the way up among those still to come, and a turn moves the hand at once
// Knob 2: how hard the pendulums are pushed. All the way down they only swing or go over and over, and it stays in broad blades to the end, all the way up about half the panel is dusk out there. A turn sends them all home first and out again under the new push
// Knob 3: how many times a turn of the pendulum is cut, from one to three. A new cut opens at the top as a thin line
// Knob 4: the two lights, one for each way of turning
//
// Everything after this line is whole numbers, and firmware does the same sums.
// A step is undone by the same sums in the other order, so nothing is ever rounded away.
const W = 64, H = 128, N = W * H, FAR = 360, NEAR = 45, START = 240, SHOW = 200, RATE = 7680; // time is counted in steps, thirty a second, and kept in 256ths of one
const INK = [ // five steps of light for the pendulums that turn one way, five for the others
  8, 7, 6, 46, 42, 38, 128, 120, 110, 212, 204, 192, 255, 252, 244, 2, 4, 24, 14, 28, 96, 60, 90, 190, 170, 190, 236, 250, 252, 255,
  0, 10, 12, 6, 48, 50, 50, 128, 122, 160, 212, 200, 246, 255, 250, 18, 4, 14, 84, 30, 54, 190, 100, 120, 240, 184, 186, 255, 246, 240,
  4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 16, 2, 4, 74, 8, 12, 176, 34, 30, 238, 130, 104, 255, 240, 226,
  4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 16, 0, 36, 64, 14, 120, 140, 70, 220, 214, 170, 250, 250, 240, 255,
  4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 8, 7, 6, 46, 42, 38, 128, 120, 110, 212, 204, 192, 255, 252, 244,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, k: ints(4), first: 1, lit: -1, cut: -1, seed: 1, sin: ints(1024), push: ints(1024), sum: ints(1025), wide: ints(N), lost: ints(N), worst: ints(N), tint: new Uint8Array(17 * 128 * 3),
    at: new Uint16Array(N), go: new Int16Array(N), // where each pendulum is, and how far it goes in a step, 16 to one
    n: 0, t: 0, way: 1, rush: 0, pace: 256, hand: 0, used: 0, out: 0, show: 0, wave: [0, 0], off: [0, 0],
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[(512 + i) & 1023] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  const a = 58000 + next(s, 3000), c = sine(s, a + 16384), d = sine(s, a), cx = 30000 + next(s, 5000), cy = 1000 + next(s, 1400); // the panel is laid askew over all the ways a pendulum can start, near the top, where the least thing decides
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 2 - 63, Y = y * 2 - 127;
    s.at[y * W + x] = cx + ((X * c - Y * d) >> 6), s.go[y * W + x] = cy + ((X * d + Y * c) * 3 >> 9);
  }
  roll(s, 0), roll(s, 1);
}
function roll(s, i) { // the second push goes round at a pace of its own. It is a new one each time, and can only be changed while they are all together
  s.wave[i] = (380 + next(s, 160)) * (next(s, 2) * 2 - 1), s.off[i] = next(s, 65536);
}
function force(s) {
  const i = s.n < 0 ? 0 : 1, a = s.off[i] + s.wave[i] * s.n, hard = (s.used * 72 + Math.max(0, s.used - 512) * 136) >> 8;
  for (let j = 0; j < 1024; j++) s.push[j] = (s.sin[j] * 297 + sine(s, j * 64 - a) * hard) >> 14;
}
function on(s) {
  const { at, go, push } = s;
  force(s);
  for (let i = 0; i < N; i++) go[i] -= push[at[i] >> 6], at[i] += go[i] >> 4;
  if (!++s.n) home(s, 1);
}
function undo(s) {
  const { at, go, push } = s;
  s.n--, force(s);
  for (let i = 0; i < N; i++) at[i] -= go[i] >> 4, go[i] += push[at[i] >> 6];
  if (!s.n) home(s, 0);
}
function home(s, i) {
  if (s.k[1] === s.used) roll(s, i); // with a new push they go the same way again, so what is seen is what the push does
  s.used = s.k[1];
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], was = s.k[0];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  const c = s.k[0] * (FAR - NEAR), e = 256 - Math.abs(s.k[0]), wide = NEAR * 256 + (e * e >> 8) * (FAR - NEAR), lo = c - wide, hi = c + wide;
  if (s.first) { s.first = 0, s.used = s.k[1], s.way = s.k[0] < 0 ? -1 : 1, s.t = clip(-START * 256, lo, hi); while (s.n > s.t >> 8) undo(s); while (s.n < s.t >> 8) on(s); } else s.hand += (s.k[0] - was) * FAR;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.acc += us * RATE;
  const go = div(s.acc, 1000000), fast = go * 4;
  s.acc -= go * 1000000;
  if (input && input.btnPressed && input.btnPressed[0]) s.way = -s.way, s.rush = s.rush ? s.rush : 512;
  let to = s.t;
  if (s.k[1] !== s.used && !s.show) { // everybody home, and while the hand is still turning, a little way out again under each new push
    s.out = Math.max(s.out, Math.abs(to)), s.way = to < 0 ? -1 : 1;
    to = to < 0 ? Math.min(0, to + fast) : Math.max(0, to - fast);
    if (!to && !s.n) s.used = s.k[1], s.show = SHOW * 256;
  } else if (to > hi) to = Math.max(hi, to - fast), s.way = -1;
  else if (to < lo) to = Math.min(lo, to + fast), s.way = 1;
  else {
    const h = clip(s.hand, -fast, fast);
    s.hand -= h;
    if (Math.abs(to) >= s.out) s.out = 0;
    to = clip(to + h + s.way * (s.show ? go * 2 : s.out ? fast : go * (256 + s.rush) >> 8), lo, hi);
    if (to === hi) s.way = -1; else if (to === lo) s.way = 1;
  }
  if (Math.abs(to) >= s.show) s.show = 0;
  s.rush = Math.max(0, s.rush - div(us, 4000));
  if (go) s.pace = clip(div(Math.abs(to - s.t) * 256, go), s.pace - (go >> 4), s.pace + (go >> 1)); // 256 is the usual one. It is quick to blur and slow to clear
  s.t = to;
  while (s.n < to >> 8) on(s);
  while (s.n > to >> 8) undo(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 112) * 8, 0, 256), ink = ints(30);
  for (let i = 0; i < 30; i++) ink[i] = (INK[l * 30 + i] * (256 - f) + INK[l * 30 + 30 + i] * f) >> 8;
  for (let i = 0; i < 128; i++) {
    const j = Math.min(3, i >> 5), g = Math.min(32, i - j * 32 + (i >> 6));
    for (let z = 0; z < 3; z++) {
      const a = ink[j * 3 + z] * (32 - g) + ink[j * 3 + 3 + z] * g, b = ink[j * 3 + 15 + z] * (32 - g) + ink[j * 3 + 18 + z] * g;
      for (let m = 0; m < 17; m++) s.tint[(m * 128 + i) * 3 + z] = (a * (16 - m) + b * m) >> 9;
    }
  }
}
function cuts(s) { // what a pendulum gives by where it is: more and more up to the top, and there it is cut off. Kept as a running sum, so that any stretch of it can be read at once
  const many = 512 + s.k[2], whole = many >> 8, part = many & 255; // 256 to a cut. A new one opens at the top as a thin line
  for (let i = 0, v = 0; i < 1024; i++) {
    const c = i * many >> 2, last = c >> 16 === whole, b = last ? Math.min(65535, div((c & 65535) * 256, part)) : c & 65535;
    v = b > 63000 ? (65536 - b) * 127 >> 12 : Math.min(127, (b >> 8) * (b >> 8) >> 9);
    s.sum[i + 1] = s.sum[i] + (last ? v * Math.min(32, part) >> 5 : v);
  }
}
export function draw(display, params) {
  const s = params.st, { at, go, tint, sum, wide, lost, worst } = s, f = s.t & 255, many = 512 + s.k[2], pace = s.pace * many >> 8;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  if (s.k[2] !== s.cut) s.cut = s.k[2], cuts(s);
  const apart = (a, b) => { const d = (at[a] - at[b]) & 65535; return d > 32768 ? 65536 - d : d; };
  const round = (i, y, f) => { const x = i & 63; return f(x ? i - 1 : i + 1, x < 63 ? i + 1 : i - 1, y ? i - 64 : i + 64, y < 127 ? i + 64 : i - 64); };
  for (let i = 0; i < N; i++) { // how far each one has lost its neighbours, and how wide a stretch of the turn there is between them
    const near = round(i, i >> 6, (l, r, u, d) => apart(i, l) + apart(i, r) + apart(i, u) + apart(i, d));
    wide[i] = near >> 7, lost[i] = clip(((near * many >> 8) - 20000) >> 7, 0, 255);
  }
  for (let i = 0; i < N; i++) worst[i] = round(i, i >> 6, (l, r, u, d) => Math.max(lost[i], lost[l], lost[r], lost[u], lost[d]));
  for (let i = 0; i < N; i++) {
    // An LED gives the light of the whole stretch. Where the blades are finer than it, or go past more than twice a second, that comes to one even dusk, and what is left clear in it has to be three LEDs across
    const gone = Math.max(lost[i], round(i, i >> 6, (l, r, u, d) => Math.min(worst[i], worst[l], worst[r], worst[u], worst[d]))), v = go[i];
    const dusk = Math.max(gone, clip((Math.abs(v) * pace >> 13) - 1000, 0, 256)), n = wide[i] + 1, from = (((at[i] + 32768 + (v * f >> 12)) >> 6) - (n >> 1)) & 1023, to = from + n; // the part of a step that is not taken yet is only drawn
    const a = div(sum[to & 1023] - sum[from] + (to > 1023 ? sum[1024] : 0), n);
    const e = (((clip((v >> 9) + 8, 0, 16) * (256 - gone) + 8 * gone) >> 8) * 128 + ((a * (256 - dusk) + (sum[1024] >> 10) * dusk) >> 8)) * 3;
    display.setPixel(i & 63, i >> 6, tint[e], tint[e + 1], tint[e + 2]);
  }
}
