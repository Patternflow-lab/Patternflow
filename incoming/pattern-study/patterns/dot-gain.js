// ===== Patternflow pattern =====
// Title:   Dot Gain
// Family:  dotgain
// Idea:    A printer's screen that has not dried. Every LED is told how much light the panel wants where it stands, and that amount falls from one side of the panel to the other while the fall slowly turns. Over it lies a screen at forty five degrees, a lattice of places where a light would sooner be lit, so where little is asked there are small dots and each sits on its own place. A light also listens. It counts the lit ones close by against the ones a little farther off, and it goes with the near ones. So where more is asked a dot does not only swell. It reaches for the next one along the diagonal and the two close into a bar. Bars that run one way meet bars that run the other in chevrons, and past the half the picture has turned over into black dots in a lit field. Thin light is nearly white and thick light is a deep blue.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 776, sheet 778; the halftone screen of the printing trade and the dot gain a press adds to it, wet dots spreading until they join; and lateral inhibition, a short reach that agrees and a longer one that disagrees, as in N. V. Swindale's model of ocular dominance stripes (1980)
// Round:   778
// Card:    maze-break
// ===============================
// @matrix 64x128
// @knobs Lay=-1..1, Fall=0..5, Pitch=0..4, Hear=-2..2
// Buttons: K1 tap turns the fall over in a second, so that the thin side is the thick one
//
// Knob 1: which way the screen lies. All the way down it is ruled in bars that run down to the right, in the middle it is dots that may join either way, and all the way up the bars run down to the left
// Knob 2: how steeply the light falls across the panel. All the way down it does not fall at all and the whole panel breathes from dots to a field at once, at the opening one side is thin and the other thick, a turn further the two are cut apart with a narrow run of dots between them, and all the way up the fall folds over into bands
// Knob 3: how far it is from one dot to the next. All the way down, where it opens, that is four LEDs across and four down, and all the way up it is eight and the dots are the size of a fingertip
// Knob 4: how much a light makes of its neighbours. All the way down it hears nothing and the screen is clean diamonds that grow until their corners touch, at the opening the dots hear enough to join into bars, and all the way up they have forgotten the screen and wander as one maze
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, DIAG = W + H - 1, HW = W >> 1, HH = H >> 1, HD = HW + HH - 1, STEP = 16667, FULL = 120, PAD = 8, PRE = 48, SPAN = 190, LOOSE = 16; // sixty steps a second, how far a light can be on or off, how many steps are run before the first frame, how far the fall is kept either side of the middle, and for how many steps the lights let go of one another after the screen has moved under them
const RATE = 90, SPIN = 100, BREATH = 300; // how far a light goes in a step toward what it is told, of 2048 for all the way, and how far the fall turns in a step and how far it breathes, 65536 to a turn
const NET = 207, LEAN = 40; // K1's, what the mesh gives back for joining the two rulings, of 256, so that as much is lit as before, and how much deeper one ruling is than the other, which changes over as the fall turns
const SWELL = [0, 800, 1500, 1600, 1700, 1800], FOLD = [50, 50, 50, 120, 230, 360], HEAVE = [1300, 600, 340, 220, 180, 160]; // K2's, how far the fall goes from the middle to either side, 1024 for as much as one well of the screen, how many turns of it lie across 64 LEDs, of 256, and how far all of it rises and sinks
const PITCH = [2048, 2560, 3072, 3584, 4096], WIDE = 60; // K3's, how many LEDs the screen takes to come round, 256 to an LED, and how far along the diagonals a light hears, of 512 of those
const HEAR = [0, 231, 462, 720, 800], GRID = [1000, 800, 610, 200, 0], ROUGH = [0, 0, 0, 400, 600]; // K4's, how much a light makes of what it hears, how deep the wells of the screen are, and how deep the grain that takes their place, a place of its own for every LED
const INK = [190, 252, 255, 80, 232, 255, 0, 165, 255, 0, 100, 220, 0, 65, 175]; // the colour of a light, from where the least is asked to where the most is
const LOW = [-256, 0, 0, -512], HIGH = [256, 1280, 1024, 512], FAST = [10, 16, 10, 12];
const { min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { u: new Int8Array(N), lo: new Int8Array(HW * HH), tint: new Uint8Array(N), shade: new Uint8Array(96 * 16 * 3), sine: ints(256), ln: ints(HH + 2 * PAD), raw: ints(HW), rows: ints(3 * W), dr: ints(W), px: ints(DIAG), py: ints(DIAG), ax: ints(W), by: ints(H), ft: ints(2 * SPAN + 1), tt: new Uint8Array(2 * SPAN + 1), k: ints(4), want: ints(4), first: 1, odd: 0, loose: 0, us: 0, turn: 0, breath: 0, salt: 0, side: 256, goal: 256, ask: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let t = 0; t < 96; t++) { // the colour by how much is asked, and how much of it shows by how far the light is on
    const at = ((t * 1024) / 95) | 0, j = min(3, at >> 8), f = at - (j << 8);
    for (let v = 0; v < 16; v++) for (let z = 0; z < 3; z++) s.shade[(t * 16 + v) * 3 + z] = (((INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8) * (((v * (30 - v) * 256) / 225) | 0)) >> 8;
  }
  let r = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let p = 0; p < N; p++) r = (Math.imul(r, 1664525) + 1013904223) >>> 0, s.u[p] = (r >>> 24) - 128; // every light starts somewhere of its own
  s.turn = Math.floor(Math.random() * 4294967296) >>> 16; // the fall starts turned any way
  s.salt = Math.floor(Math.random() * 4294967296) | 0; // and the grain is another one every time
}
// The mean along one diagonal of `len` places of the coarse copy, over `r` 256ths of a step to either side, with the ends mirrored
function box(s, at, stride, len, r) {
  const { ln, lo } = s, n = r >> 8, f = r & 255, den = 256 * (2 * n + 1) + 2 * f, rec = ((16777216 + (den >> 1)) / den) | 0;
  for (let j = 0, p = at; j < len; j++, p += stride) ln[PAD + j] = lo[p];
  for (let j = 1; j <= n + 1; j++) ln[PAD - j] = ln[PAD + (j < len ? j : len) - 1], ln[PAD + len - 1 + j] = ln[PAD + (len > j ? len - j : 0)];
  let sum = 0;
  for (let d = -n; d <= n; d++) sum += ln[PAD + d];
  for (let j = 0; j < len; j++, at += stride) {
    lo[at] = ((sum + (((ln[PAD + j - n - 1] + ln[PAD + j + n + 1]) * f) >> 8)) * rec + 32768) >> 16;
    sum += ln[PAD + j + n + 1] - ln[PAD + j - n];
  }
}
// One row of the panel, every light added to the one on its left and the one on its right
function three(s, y, to) {
  const { u, rows } = s, at = y * W;
  rows[to] = 2 * u[at] + u[at + 1], rows[to + W - 1] = u[at + W - 2] + 2 * u[at + W - 1];
  for (let x = 1; x < W - 1; x++) rows[to + x] = u[at + x - 1] + u[at + x] + u[at + x + 1];
}
function step(s) {
  const { u, lo, tint, raw, rows, dr, px, py, ax, by, ft, tt, k } = s;
  const lay0 = k[0], pitch0 = k[2];
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (k[0] !== lay0 || k[2] !== pitch0) s.loose = LOOSE;
  else if (s.loose) s.loose--;
  if (s.ask) { s.ask = 0; if (s.side === s.goal) s.goal = -s.goal; }
  if (s.side !== s.goal) s.side += s.side < s.goal ? 8 : -8;
  s.turn = (s.turn + SPIN) & 65535, s.breath = (s.breath + BREATH) & 65535;
  const lay = k[0], L = pick(PITCH, k[2], 8), heard = pick(HEAR, k[3] + 512, 8), deep = pick(GRID, k[3] + 512, 8), rough = pick(ROUGH, k[3] + 512, 8);
  const hold = min(256, (deep * 107) >> 8), hear = heard - ((((heard * s.loose) >> 4) * hold) >> 8), grid = deep + ((deep * s.loose) >> 5); // while the screen moves under them the lights let go, and the screen bites harder
  const lean = (wave(s, 2 * s.turn) * LEAN) >> 14, up = ((lay < 0 ? 256 + lay : 256) * (256 - lean)) >> 8, down = 256 + lean, net = lay > 0 ? lay : 0, mesh = (grid * NET) >> 8, K = (16777216 / L) | 0, reach = (L * WIDE) >> 9;
  for (let i = 0; i < DIAG; i++) px[i] = -((((wave(s, 16384 + (i - 96) * K) * grid) >> 14) * up) >> 8), py[i] = -((((wave(s, 16384 + (i - 95) * K) * grid) >> 14) * down) >> 8); // the wells of the screen, ruled along one diagonal and along the other
  const all = (((wave(s, s.breath) * pick(HEAVE, k[1], 8)) >> 14) * s.side) >> 8, swell = (pick(SWELL, k[1], 8) * s.side) >> 8, fold = pick(FOLD, k[1], 8), cs = wave(s, s.turn + 16384), sn = wave(s, s.turn);
  for (let x = 0; x < W; x++) ax[x] = (2 * x - 63) * cs;
  for (let y = 0; y < H; y++) by[y] = (2 * y - 127) * sn + (SPAN << 14);
  for (let i = 0; i <= 2 * SPAN; i++) ft[i] = all + ((wave(s, (i - SPAN) * 2 * fold) * swell) >> 14), tt[i] = clip((ft[i] + 1536) >> 5, 0, 95); // how much light is asked for along the fall, 1024 for as much as one well holds back, and the colour that goes with it
  s.odd ^= 1;
  if (hear && s.odd) { // the wide reach, on a copy with a quarter of the lights, and every other step is often enough for it
    for (let y = 0; y < HH; y++) {
      for (let x = 0, p = y * 2 * W; x < HW; x++, p += 2) raw[x] = u[p] + u[p + 1] + u[p + W] + u[p + W + 1];
      for (let x = 0; x < HW; x++) lo[y * HW + x] = (raw[x ? x - 1 : 0] + 2 * raw[x] + raw[x < HW - 1 ? x + 1 : HW - 1] + 8) >> 4;
    }
    for (let c = 0; c < HD; c++) { const x = c < HH ? 0 : c - HH + 1; box(s, (c - x) * HW + x, 1 - HW, (c < HW ? c : HW - 1) - x + 1, reach); } // up one diagonal
    for (let c = 0; c < HD; c++) { const x = c < HH ? 0 : c - HH + 1, y = c < HH ? HH - 1 - c : 0; box(s, y * HW + x, HW + 1, min(HW - x, HH - y), reach); } // and down the other
  }
  three(s, 0, 0);
  for (let y = 0, p = 0, a = 0, c = 0; y < H; y++) { // the near reach is the eight round a light and itself, as they stood before this step
    const b = y < H - 1 ? (a === c ? W : 3 * W - a - c) : c, q = (y >> 1) * HW, e = by[y];
    if (y < H - 1) three(s, y + 1, b);
    for (let x = 0; x < W; x++) { // what is asked, the screen, and what is heard
      const i = (ax[x] + e) >> 14;
      dr[x] = ft[i] + px[x + y] + py[x - y + 127] + (((rows[a + x] + rows[c + x] + rows[b + x] - 9 * lo[q + (x >> 1)]) * hear) >> 8), tint[p + x] = tt[i];
    }
    if (net) for (let x = 0; x < W; x++) { const g = px[x + y] - py[x - y + 127]; dr[x] += (net * ((g < 0 ? -g : g) - mesh)) >> 8; } // two rulings added make dots, and the higher of the two makes a mesh
    if (rough) for (let x = 0; x < W; x++) { let h = Math.imul(p + x + s.salt, -1640531535); h ^= h >>> 15, h = Math.imul(h, -2048144777), dr[x] += ((h >> 24) * rough) >> 7; }
    for (let x = 0; x < W; x++, p++) u[p] = clip(u[p] + ((dr[x] * RATE + 1024) >> 11), -FULL, FULL);
    a = c, c = b;
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) { s.first = 0; for (let i = 0; i < PRE; i++) step(s); }
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const { u, tint, shade } = params.st;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const c = (tint[p] * 16 + ((u[p] + FULL) >> 4)) * 3;
    display.setPixel(x, y, shade[c], shade[c + 1], shade[c + 2]);
  }
}
