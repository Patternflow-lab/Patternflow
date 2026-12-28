// ===== Patternflow pattern =====
// Title:   Right of Way
// Family:  rightofway
// Idea:    Two streams of thin lines cross the panel, one along the rows and one along the columns, and no line may run over another. Each looks only at the LED in front of it. If that is free it goes on, and if a line of the other stream is lying there it stands and waits, and waiting heats it until its head is white. The ones behind it run up and wait too, so what is held up stands in steps of hatching, level against upright, and when the first line gets through the whole step goes off after it. They do not come alone. Lines next to each other set off together, twenty or more abreast and often in a slant, so what meets in the middle is one body against another
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 764, sheet 766; the traffic of two streams that cross (O. Biham, A. A. Middleton and D. Levine, 1992), from memory, with cars many times longer than the road is wide
// Round:   766
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Reach=0..4, Share=-1..1, Tint=0..1
// Buttons: K1 tap turns every line round where it stands, and they all go back the way they came. The upright ones turn down again by themselves before the minute is out
//
// Knob 1: how many lines there are. All the way down ribbons of a few cross a nearly empty panel, and all the way up a whole side sets off at once and they hold one another up everywhere. Turned up, more of them start at once where there is room, and turned down, some draw in and go out
// Knob 2: how long a line is, from a few LEDs to more than the width of the panel
// Knob 3: which stream has more of them. All the way down nearly all of them are level and all the way up nearly all are upright, and a few of the other are left to stand in the way
// Knob 4: the colours of the two streams, five pairs, and the last pair is one bone white
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, UP = 32, LANES = UP + 64, GAP = 3, TALL = 26, WIDE = 14, ALL = UP * TALL + 64 * WIDE; // a lane every other LED, first the upright ones, the LEDs two lines in a lane keep between them, and how many lines a lane can hold
const TICK = 50000, HOT = 12, COOL = 18, BASE = 80, FADE = 204, HALT = 12, WIDTH = 20, DEEP = 4, REST = 30, LEAN = 6, LATE = 48, MORE = 16, FULL = 9; // twenty steps a second, what a step of waiting adds and a step of going takes, the light of a line that never waited, the steps it takes to turn round, how many lanes a body is wide, how many lines deep and how long it is till the next, how far it may lean and how late its last line may come, how much more room brings a body at once, and how full the panel should be
const REACH = [7, 12, 20, 32, 48];
const INK = [ // for each pair, six steps of light for the level lines and six for the upright ones
  0, 0, 0, 30, 32, 34, 74, 80, 84, 140, 148, 152, 210, 216, 216, 255, 255, 250, 0, 0, 0, 50, 26, 2, 124, 72, 8, 214, 142, 24, 252, 214, 116, 255, 251, 228,
  0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238, 0, 0, 0, 46, 6, 24, 120, 14, 48, 214, 46, 74, 252, 156, 128, 255, 242, 222,
  0, 0, 0, 40, 16, 8, 104, 46, 22, 182, 98, 56, 238, 184, 140, 255, 244, 228, 0, 0, 0, 8, 20, 54, 18, 50, 126, 54, 110, 206, 160, 204, 244, 244, 250, 255,
  0, 0, 0, 30, 32, 34, 74, 80, 84, 140, 148, 152, 210, 216, 216, 255, 255, 250, 0, 0, 0, 2, 32, 28, 4, 82, 70, 28, 150, 126, 150, 220, 200, 240, 254, 246,
  0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238, 0, 0, 0, 30, 30, 28, 76, 74, 68, 146, 140, 128, 214, 206, 190, 255, 250, 238,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const home = (l) => (l < UP ? l * TALL : UP * TALL + (l - UP) * WIDE); // where a lane keeps its lines
const next = (s) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return s.seed >>> 16; };
const cell = (l, p) => (l < UP ? p * W + l * 2 : (l - UP) * 2 * W + p);
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = {
    k: ints(4), first: 1, lit: -1, seed: 1, ink: new Uint8Array(2 * 256 * 3), held: new Uint8Array(N), lev: new Uint8Array(N), who: new Uint8Array(N),
    n: ints(LANES), rod: [ints(ALL), ints(ALL), ints(ALL), ints(ALL), ints(ALL), ints(ALL)],
    way: [1, 1], halt: [0, 0], turn: [0, 0], some: [0, 0], rest: [0, 0], more: [0, 0], due: ints(LANES), kin: ints(LANES), wait: ints(LANES), busy: 0, us: 0, tick: 0,
  };
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  s.turn[0] = 260 + (next(s) >> 8), s.turn[1] = 420 + (next(s) >> 8);
}
// A line is where its upper or left end is, how long it is, the two numbers it
// drew when it came, one for its length and one for when it has to go, how hot
// it is, and whether it went on in the last step.
function out(s, l, i) { const e = home(l) + --s.n[l]; for (const a of s.rod) for (let j = i; j < e; j++) a[j] = a[j + 1]; }
function add(s, l, i, at, len, u, rank) { for (const a of s.rod) for (let j = home(l) + s.n[l]; j > i; j--) a[j] = a[j - 1]; s.n[l]++, s.rod[0][i] = at, s.rod[1][i] = len, s.rod[2][i] = u, s.rod[3][i] = rank, s.rod[4][i] = s.rod[5][i] = 0; }
const reach = (s, u) => { const q = Math.min(3, s.k[1] >> 8), l = REACH[q] * 256 + (REACH[q + 1] - REACH[q]) * (s.k[1] - q * 256); return Math.max(2, (l * (128 + u)) >> 16); };
function room(s, z) { // of 256 lines that come, how many may stay: more of the stream K3 leans to, and never none of the other, or nothing would be in the way
  const k = s.k[0], c = 128 + (k < 0 ? (k * 72) >> 8 : k >> 1), g = z ? s.k[2] : -s.k[2];
  return Math.min(256, (c * (256 + (g < 0 ? (g * 232) >> 8 : g))) >> 8);
}
function lane(s, l) {
  const [at, len, own, rank, heat, went] = s.rod, z = l < UP ? 1 : 0, far = z ? H : W, d = s.way[z], b = home(l), full = s.some[z], held = s.held;
  const mark = (p, v) => { if (p >= 0 && p < far) held[cell(l, p)] = v, s.busy += v ? 1 : -1; };
  for (let m = 0; m < s.n[l]; m++) { // the one in front goes first
    const i = d > 0 ? b + s.n[l] - 1 - m : b + m, want = rank[i] < full ? reach(s, own[i]) : 0;
    for (let c = want ? 1 : 3; c > 0 && len[i] > want; c--) { mark(d > 0 ? at[i] : at[i] + len[i] - 1, 0); if (d > 0) at[i]++; len[i]--; }
    if (!len[i]) { out(s, l, i), m--; continue; }
    went[i] = 0;
    if (s.halt[z]) continue;
    const h = d > 0 ? at[i] + len[i] : at[i] - 1;
    const near = d > 0 ? i + 1 < b + s.n[l] && at[i + 1] - h < GAP : i > b && h - at[i - 1] - len[i - 1] + 1 < GAP;
    if (near || (h >= 0 && h < far && held[cell(l, h)])) { heat[i] = Math.min(255, heat[i] + HOT); continue; }
    mark(h, 1), went[i] = 1, heat[i] = Math.max(0, heat[i] - COOL);
    if (len[i] < want) { len[i]++; if (d < 0) at[i]--; } // a line grows by leaving its other end where it is
    else mark(d > 0 ? at[i] : at[i] + len[i] - 1, 0), at[i] += d;
    if (d > 0 ? at[i] >= far : at[i] + len[i] <= 0) out(s, l, i), m--;
  }
  if (s.wait[l]) { s.wait[l]--; return; }
  if (!s.due[l] || s.halt[z] || s.n[l] === (z ? TALL : WIDE)) return;
  for (let c = 0; c < 2; c++) if (held[cell(l, d > 0 ? c : far - 1 - c)]) return;
  const e = b + s.n[l], u = clip(s.kin[l] + (next(s) >> 11) - 16, 0, 255), n = reach(s, u), r = (next(s) * full) >> 16;
  if (d > 0 ? e > b && at[b] < GAP : e > b && at[e - 1] + len[e - 1] > far - GAP) return;
  s.due[l]--, add(s, l, d > 0 ? b : e, d > 0 ? -n : far, n, u, r);
}
function plant(s, l, p, u, r) { // a line that starts where it is, as one LED, and grows
  const [at, len] = s.rod, b = home(l), e = b + s.n[l];
  if (s.n[l] === (l < UP ? TALL : WIDE) || s.held[cell(l, p)]) return;
  let i = b;
  while (i < e && at[i] < p) i++;
  if ((i > b && p - at[i - 1] - len[i - 1] < GAP) || (i < e && at[i] - p <= GAP)) return;
  s.held[cell(l, p)] = 1, s.busy++, add(s, l, i, p, 1, u, r);
}
function send(s, z, here) { // the next body of lines: which lanes, how many one behind the other, and how long
  const m = s.some[z], lanes = z ? UP : LANES - UP, far = z ? H : W, wide = Math.max(1, (m * (WIDTH + ((next(s) * WIDTH) >> 16))) >> 7), deep = 1 + ((next(s) * (DEEP + ((Math.min(0, s.k[0]) * 3) >> 8))) >> 16), u = next(s) >> 8, lean = ((next(s) * (2 * LEAN + 1)) >> 16) - LEAN, mid = 8 + ((next(s) * (far - 16)) >> 16);
  let from = 0, fewest = -1;
  for (let t = 0; t < 2; t++) { // of two places, the emptier one
    const a = ((next(s) * (lanes + (wide >> 1))) >> 16) - (wide >> 1), b = Math.max(0, a), e = Math.min(lanes, a + wide);
    let n = 0;
    for (let i = b; i < e; i++) { const l = z ? i : UP + i; n += s.n[l] + s.due[l]; }
    n = div(n * 256, e - b);
    if (fewest < 0 || n < fewest) fewest = n, from = a;
  }
  const b = Math.max(0, from), e = Math.min(lanes, from + wide);
  for (let i = b; i < e; i++) {
    const l = z ? i : UP + i, late = Math.min(LATE, ((lean < 0 ? e - 1 - i : i - b) * Math.abs(lean)) >> 1);
    if (here) { const p = mid - s.way[z] * late; if (p >= 0 && p < far) plant(s, l, p, u, (next(s) * m) >> 16); continue; }
    if (!s.due[l]) s.wait[l] = late;
    s.due[l] = Math.min(4, s.due[l] + deep), s.kin[l] = u;
  }
  if (!here) s.rest[z] = ((REST + reach(s, u) * deep) * (192 + (next(s) >> 9))) >> 8;
}
function step(s) {
  const full = (s.some[0] + s.some[1]) * FULL;
  s.tick++;
  for (let z = 0; z < 2; z++) {
    const now = room(s, z);
    if (!s.first && now > s.some[z]) s.more[z] += now - s.some[z];
    s.some[z] = now;
    if (s.more[z] >= MORE) s.more[z] -= MORE, send(s, z, 1); // when a knob asks for more they start where there is room
    s.rest[z] -= s.busy * 3 < full * 2 ? 4 : s.busy * 4 > full * 5 ? 0 : 1; // and when too few LEDs are lit, and not at all when there are too many
    if (s.rest[z] <= 0) send(s, z, 0);
    if (s.halt[z]) { if (--s.halt[z] === HALT >> 1) s.way[z] = -s.way[z]; } else if ((!z || s.way[1] < 0) && --s.turn[z] <= 0) s.halt[z] = HALT, s.turn[z] = 300 + (next(s) >> 7);
  }
  for (let y = 0; y < 2; y++) { const z = (y + s.tick) & 1; for (let l = z ? 0 : UP, e = z ? UP : LANES; l < e; l++) lane(s, l); }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  if (s.first) { for (let i = 0; i < 700 || (i < 1400 && s.busy < (s.some[0] + s.some[1]) * FULL); i++) step(s); s.first = 0; }
  if (input && input.btnPressed && input.btnPressed[0]) for (let z = 0; z < 2; z++) if (!s.halt[z]) s.halt[z] = HALT;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 200000);
  while (s.us >= TICK) s.us -= TICK, step(s);
}
function dye(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 112) * 8, 0, 256);
  for (let i = 0; i < 512; i++) {
    const v = (i & 255) * 5, j = (i >> 8) * 18 + (v >> 8) * 3, g = v & 255;
    for (let z = 0; z < 3; z++) { const at = (n) => INK[n * 36 + j + z] * (256 - g) + INK[n * 36 + j + 3 + z] * g; s.ink[i * 3 + z] = (at(l) * (256 - f) + at(l + 1) * f) >> 16; }
  }
}
export function draw(display, params) {
  const s = params.st, { lev, who, ink } = s, [at, len, , , heat, went] = s.rod, f = div(s.us * 256, TICK);
  if (s.k[3] !== s.lit) s.lit = s.k[3], dye(s);
  lev.fill(0);
  for (let l = 0; l < LANES; l++) {
    const z = l < UP ? 1 : 0, far = z ? H : W, d = s.way[z], h = s.halt[z], face = h ? (h > HALT >> 1 ? 256 - (HALT - h) * 21 : 128 + ((HALT >> 1) - h) * 21) : 256; // the light runs from one end of a line to the other as it turns
    for (let i = home(l), end = i + s.n[l]; i < end; i++) {
      const a = at[i], n = len[i], seen = Math.min(far, a + n) - Math.max(0, a), top = BASE + (((255 - BASE) * Math.min(heat[i], seen * 24)) >> 8), part = div(65536, n);
      for (let c = -went[i]; c < n; c++) { // from its tail to its head
        const p = d > 0 ? a + c : a + n - 1 - c;
        if (p < 0 || p >= far) continue;
        const t = Math.min(256, ((n - 1 - c) * part) >> 8), e = (t * face + (256 - t) * (256 - face)) >> 8;
        let v = (top * (256 - ((e * FADE) >> 8))) >> 8;
        if (went[i] && c === n - 1) v = (v * f) >> 8;
        if (c < 0) v = (v * (256 - f)) >> 8;
        const o = cell(l, p);
        if (v > lev[o]) lev[o] = v, who[o] = 1 - z;
      }
    }
  }
  for (let i = 0; i < N; i++) { const j = (lev[i] + (who[i] ? 0 : 256)) * 3; display.setPixel(i & 63, i >> 6, ink[j], ink[j + 1], ink[j + 2]); }
}
