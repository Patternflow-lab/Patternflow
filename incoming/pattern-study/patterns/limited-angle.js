// ===== Patternflow pattern =====
// Title:   Limited Angle
// Family:  limitedangle
// Idea:    Three thin slabs of light and one block that takes light away drift about in the dark, and none of them is ever drawn. What is drawn is what a scanner would make of them. It looks along one direction, adds up all there is on every line that runs that way, and lays each sum back over the whole length of its line. A scanner does that from every side until the thing itself stands there. Here the panel is cut into strips and each strip is given two directions only, 22 degrees from those of the strip beside it. So a slab stands in every strip as a straight beam that leans another way, and the edges of the strips cut the beams like facets. Where a slab comes to lie along the direction of a strip, all of it falls on a few lines, and a wide dim plane closes into one thin white blade and opens again. It is all one light, from black by way of a cold grey to a warm white.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 778, sheet 780; back projection, the way the first body scanners put a picture together again out of its shadows (J. Radon, 1917; G. N. Ramachandran and A. V. Lakshminarayanan, 1971), stopped after a few directions, which is where its name comes from, a scan that cannot go all the way round; sheet 67, Radon Transform, draws the same sums as a diagram
// Round:   780
// ===============================
// @matrix 64x128
// @knobs Span=-1..2, Ways=1..4, Echo=0..3, Grain=-1..1
// Buttons: K1 tap swings every slab half way round and the strips by a quarter in about four seconds, up to ten where the panel is full of lines, and there they stay
//
// Knob 1: how far the directions turn from one end of the panel to the other. All the way down they do not turn at all, so there are no strips and long straight beams cross the panel from edge to edge. It opens a third of the way up, at 165 degrees, where the beams lean over from strip to strip and stand round an arch. All the way up it is more than a whole turn, the strips are about six LEDs wide, and the beams break into a slanting zigzag of short pieces with the dark between them
// Knob 2: how far apart two directions are. All the way down it is twelve degrees and each runs over into the next, so the edges are gone and the light bends round in smooth folds. A little farther up the folds break into steps. It opens a third of the way up at 22 degrees. All the way up it is 71, and what is left is two or three broad planes, each with its own beams, that cut across one another
// Knob 3: how many times a beam is there. Every sum is laid back on its own line and four more times to either side of it, and every other one of those takes light away. All the way down, where it opens, only the first is there. On the first third of the way up the others come up out of the dark, five LEDs from one to the next, and every beam comes apart into light and dark stripes. From there on they get broader and farther apart. All the way up they are 14 LEDs apart, and what was one arch is a set of heavy arches, one inside the other, black and white
// Knob 4: how much of what lies round about is taken away from every line. In the middle, where it opens, it is a little, and the planes are flat with dark beside them. All the way down it is the other way about, a good deal is added and the line itself is taken away, so the panel is full of light and the slabs stand in it as black blades. All the way up almost everything goes that is not an edge, and thin bright wires are left on black. While a hand turns any of them faster than the picture can follow, the light goes down to about a third and comes back when it has caught up
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, TICK = 16667;
const HALF = 168, SAMP = 2 * HALF, PAD = 40, ALL = SAMP + 2 * PAD, ONE = 1 << 20, HELD = 32, TOP = 6000; // what is measured, two samples to an LED and 84 LEDs to either side of the middle, some more at both ends, one direction from the next, how many directions there is room for, and the most there can be of the light
const SLAB = [[96, 5, 96], [70, 3, 130], [44, 12, 60], [15, 15, -120]]; // how long and how wide each is, in LEDs, and how dense, 64 for one, less than none for the block that takes light away
const TURN = [347, -426, 282, 177], WANDER = [125, 157, 190, 223], CLIMB = [98, 122, 147, 171], ACROSS = 22, UP = 34, SCAN = 59, AXIS = 46; // how fast each turns and goes about, how far, how fast the directions turn and how fast the strips do, 4294967296 to a turn and for a millionth of a second
const SPAN = [0, 30000, 56000, 90000], WAYS = [2200, 4096, 7500, 13000], MOST = 22; // K1's, how far the directions turn over the panel, 65536 to a turn, K2's, how far it is from one to the next, and the most directions there can be over the panel
const ECHO = [-200, 200, -130, 130]; // how much of a sum is laid back beside its own line, on the first, second, third and fourth line to either side of it, of 256; together it is none
const ROUND = [39, 38, 36, 24, 9], FULL = [-220, 150, 256, 640, 1240], LESS = [-520, -60, 110, 540, 1230]; // K4's, how many samples to either side are round about, how much of what is measured is kept, and how much of what is round about is taken away, of 256
const INK = [0, 0, 0, 18, 20, 30, 96, 100, 112, 232, 230, 224, 255, 255, 250]; // from none to the most, dark blue, a cold grey, a warm white
const LOW = [-256, 256, 0, -256], HIGH = [512, 1024, 768, 256], FAST = [5, 4, 4, 4], LAG = 80, RUSH = 190; // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the light goes down, and by how much, of 256
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const dice = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) >>> 16;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), ink: new Uint8Array(1536), dose: ints(ALL + 3), sum: ints(ALL + 1), seen: new Int16Array(HELD * SAMP), which: ints(HELD), cos: ints(HELD), sin: ints(HELD), k: ints(4), want: ints(4), turn: ints(4), wander: ints(4), climb: ints(4), scan: 0, axis: 0, whip: 0, rush: 0, tick: 0, first: 1, seed: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let v = 0, left = 65536; v < 512; v++) { // light tends to a most and never gets there
    const at = min(1023, ((65536 - left) * 1060) >> 16), j = at >> 8, f = at & 255;
    for (let z = 0; z < 3; z++) s.ink[v * 3 + z] = (INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8;
    left -= (left * 430) >> 16;
  }
  s.seed = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let b = 0; b < 4; b++) s.turn[b] = dice(s) << 16, s.wander[b] = dice(s) << 16, s.climb[b] = dice(s) << 16;
  s.scan = dice(s) << 16, s.axis = dice(s) << 16;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = want[i]; }
  s.first = 0;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (input && input.btnPressed && input.btnPressed[0]) s.whip = min(65536, s.whip + 32768); // half a turn to go
  s.tick += us;
  while (s.tick >= TICK) {
    s.tick -= TICK;
    let far = 0;
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; far = max(far, abs(d)); k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    const d = clip((far - LAG) * 64, 0, 16384) - s.rush; s.rush += d > 0 ? (d >> 3) + 1 : d >> 5; // it dims at once and comes back slowly
    if (s.whip) { const d = min(max(56, 160 - k[2] * 2 - ((abs(k[3]) * 7) >> 4) - (max(0, -k[0]) >> 1)), (s.whip >> 5) + 1); s.whip = max(0, s.whip - d); s.axis = (s.axis + d * 32768) | 0; for (let b = 0; b < 4; b++) s.turn[b] = (s.turn[b] + (TURN[b] < 0 ? -d : d) * 65536) | 0; }
  }
  for (let b = 0; b < 4; b++) s.turn[b] = (s.turn[b] + TURN[b] * us) | 0, s.wander[b] = (s.wander[b] + WANDER[b] * us) | 0, s.climb[b] = (s.climb[b] + CLIMB[b] * us) | 0;
  s.scan = (s.scan + SCAN * us) | 0, s.axis = (s.axis + AXIS * us) | 0;
}
// What there is of the slabs along every line that runs in one direction, and the same with less of what lies round about
function measure(s, c, n, th, grain, to) {
  const { dose, sum, seen } = s, apart = 1200 + ((s.k[2] * 25) >> 3), far = s.k[2] ? 4 : 0, loud = min(256, s.k[2]); // 256 to an LED from one echo to the next
  dose.fill(0);
  let rise = 0, v = 0, all = 0;
  const edge = (at, by) => { // from here on it rises by so much more for every sample
    if (at < 0) { v += ((by >> 3) * -at) >> 4, rise += by; return; }
    const j = at >> 7, late = (by * (at & 127)) >> 7;
    if (j < ALL) dose[j + 1] += by - late, dose[j + 2] += late;
  };
  for (let b = 0; b < 4; b++) {
    const [long, wide, dense] = SLAB[b], a = (s.turn[b] >> 16) - th;
    const x = ACROSS * wave(s, s.wander[b] >> 16) >> 6, y = UP * wave(s, s.climb[b] >> 16) >> 6;
    const mid = ((x * c + y * n) >> 14) + (HALF + PAD) * 128, A = (long * abs(wave(s, a + 16384))) >> 7, B = (wide * abs(wave(s, a))) >> 7, o1 = max(A, B, 320), o2 = max(192, min(A, B));
    const by = ((clip(((long * wide * dense * 128) / o1) | 0, -TOP, TOP) * 1024) / o2) | 0;
    for (let e = -far; e <= far; e++) {
      const m = mid + e * apart, z = e ? (((by * ECHO[abs(e) - 1]) >> 8) * loud) >> 8 : by;
      edge(m - o1 - o2, z), edge(m - o1 + o2, -z), edge(m + o1 - o2, -z), edge(m + o1 + o2, z);
    }
  }
  for (let j = 0; j < ALL; j++) rise += dose[j], v += rise, dose[j] = v >> 4, all += v >> 4, sum[j + 1] = all;
  // round about is wide to begin with and a few samples in the end, and less of it is left in on the way there
  const u = (grain + 256) * 2, near = pick(ROUND, u), full = pick(FULL, u), less = pick(LESS, u), part = (32768 / (2 * near + 1)) | 0;
  for (let j = 0, p = PAD; j < SAMP; j++, p++) seen[to + j] = clip((dose[p] * full - (((sum[p + near + 1] - sum[p - near]) >> 3) * part >> 12) * less) >> 8, -TOP, TOP);
}
export function draw(display, params) {
  const s = params.st, { k, seen, which, cos, sin, ink } = s, axis = s.axis >> 16, scan = s.scan >> 16, cb = wave(s, axis + 16384), sb = wave(s, axis);
  const LEN = (W * abs(cb) + H * abs(sb)) >> 14, span = pick(SPAN, k[0] + 256), step = max(pick(WAYS, k[1] - 256), (span / MOST) | 0), nv = ((span * 512) / step) | 0;
  const dx = ((cb * nv) / (LEN * 8)) | 0, dy = ((sb * nv) / (LEN * 8)) | 0, soft = max(abs(dx), abs(dy), (256 - (k[1] - 256) * 2) * 4096, 4096); // from one LED to the next across the strips, and how wide the seam between two of them is
  const light = 256 - ((s.rush * RUSH) >> 14);
  which.fill(-1000000);
  const ask = (v) => { // the row of samples for direction v, measured when it is first asked for
    const j = v & (HELD - 1);
    if (which[j] !== v) { const th = scan + v * step; which[j] = v, cos[j] = wave(s, th + 16384), sin[j] = wave(s, th), measure(s, cos[j], sin[j], th, k[3] - ((k[3] * min(k[2] * 4, 256)) >> 9), j * SAMP); }
    return j;
  };
  for (let y = 0; y < H; y++) {
    const Y = 2 * y - 127;
    let E = (Y * dy - 63 * dx) >> 1, last = -1000000, a = 0, b = 0, c = 0, ua = 0, ub = 0, uc = 0, ca = 0, cc = 0, cd = 0;
    for (let x = 0; x < W; x++, E += dx) {
      const v = (E + (ONE >> 1)) >> 20;
      if (v !== last) {
        last = v;
        const i = ask(v), j = ask(v - 1), m = ask(v + 1), at = (i) => i * SAMP * 8192 + ((-63 * cos[i] + Y * sin[i]) >> 1) + HALF * 8192 + 4096;
        a = at(i), b = at(j), c = at(m), ca = cos[i], cc = cos[j], cd = cos[m];
      }
      const g = E - v * ONE, own = seen[(a + x * ca) >> 13];
      let z = own;
      if (2 * g >= soft) z += seen[(c + x * cd) >> 13];
      else if (2 * g <= -soft) z += seen[(b + x * cc) >> 13];
      else { const w = 128 + ((((g >> 4) * 256) / (soft >> 4)) | 0); z += (seen[(b + x * cc) >> 13] * (256 - w) + seen[(c + x * cd) >> 13] * w) >> 8; }
      const i = clip((z * light) >> 12, 0, 511) * 3;
      display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]);
    }
  }
}
