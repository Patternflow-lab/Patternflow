// ===== Patternflow pattern =====
// Title:   Dot Gain
// Family:  dotgain
// Idea:    A printer's screen that has not dried. Every LED is told how much light the panel wants where it stands, and that amount falls from one side of the panel to the other while the fall slowly turns. Over it lies a screen at forty five degrees, a lattice of places where a light would sooner be lit, so where little is asked there are small dots and each sits on its own place. A light also listens. It counts the lit ones close by against the ones a little farther off, and it goes with the near ones. So where more is asked a dot does not only swell. It reaches for the next one along the diagonal and the two close into a bar. Which diagonal that is changes as the fall turns, and where bars of one kind meet bars of the other they stand in chevrons. Past the half the picture has turned over into black dots in a lit field. Thin light is a pale cyan that is nearly white, and thick light is a deep blue.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 776, sheet 778; the halftone screen of the printing trade and the dot gain a press adds to it, wet dots spreading until they join; and lateral inhibition, a short reach that agrees and a longer one that disagrees, as in N. V. Swindale's model of ocular dominance stripes (1980)
// Round:   778
// Card:    maze-break
// ===============================
// @matrix 64x128
// @knobs Lay=-1..1, Fall=2..6, Pitch=0..4, Hear=-2..2
// Buttons: K1 tap turns the fall over in a second, so that the thin side is the thick one
//
// Knob 1: how the screen is ruled. All the way down it is one ruling, and the light lies in bars that run down to the right, thick where a lot is asked and thin where little is. In the middle, where it opens, a second ruling crosses the first and the light is dots. All the way up both rulings spread toward the bottom of the panel, so the dots at the top are as small as before and the ones at the bottom are three times as far apart, and at the sides they are drawn out long
// Knob 2: how the light falls across the panel. All the way down, where it opens, it is a straight slope, one side thin and the other thick. From there the slope folds over, until halfway up three bands of it lie across the panel. Then the bands bend round a middle, and all the way up they are rings round a middle that wanders. The fall also goes farther either way as it is turned, so by the top the thin rings are dark and the thick ones are lit from edge to edge, with dots only where the two meet
// Knob 3: how far it is from one dot to the next. All the way down, where it opens, that is four LEDs across and four down, and all the way up it is fourteen and a dot is as wide as a thumb. While it is turned the lights let go of one another and the screen is seen clean, and a quarter of a second after the hand stops they join again. K1 does the same
// Knob 4: how much a light makes of its neighbours. All the way down it hears nothing and the screen is clean dots that grow until their corners touch. A little above that the dots hear one another and join into bars, a few at first and more the farther it is turned, as far as the middle, where it opens. From there the screen gives way to a grain as coarse as a fingertip that drifts down the panel and across it, until all the way up the light crawls after the grain in worms and no screen rules it
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, DIAG = W + H - 1, HW = W >> 1, HH = H >> 1, HD = HW + HH - 1, STEP = 16667, FULL = 120, PAD = 8, PRE = 48, SPAN = 190, LOOSE = 16; // sixty steps a second, how far a light can be on or off, how many steps are run before the first frame, how far the fall is kept either side of the middle, and for how many steps the lights let go of one another after the screen has moved under them
const RATE = 90, SPIN = 100, BREATH = 300; // how far a light goes in a step toward what it is told, of 2048 for all the way, and how far the fall turns in a step and how far it breathes, 65536 to a turn
const CROSSED = [0, 170, 215, 243, 256], SPREAD = [0, 110, 154, 177, 192], LEAN = 40; // K1's, how deep the second ruling is from all the way down to the middle, of 256, how much of its closeness a ruling has lost by the far corner from the middle to all the way up, of 256, and how much deeper one ruling is than the other, which changes over as the fall turns
const SWELL = [1500, 2000, 2200, 2300, 2400], FOLD = [50, 240, 330, 320, 300], HEAVE = [340, 220, 180, 220, 300], ROUND = [0, 0, 60, 160, 256]; // K2's, how far the fall goes from the middle to either side, 1024 for as much as one well of the screen, how many turns of it lie across 64 LEDs, of 256, how far all of it rises and sinks, and how far the slope is bent round a middle, of 256
const PITCH = [2048, 2816, 3840, 5120, 7168], WIDE = 60; // K3's, how many LEDs the screen takes to come round, 256 to an LED, and how far along the diagonals a light hears, of 512 of those
const HEAR = [0, 350, 400, 440, 462, 520, 600, 700, 620], GRID = [1400, 880, 790, 690, 610, 400, 150, 0, 0], ROUGH = [0, 0, 0, 0, 0, 500, 900, 1200, 1300], DRIFT = 5, CROSS = 7; // K4's, how much a light makes of what it hears, how deep the wells of the screen are, how deep the grain that takes their place, and how far the two sheets of the grain slide in a step, 256 for two LEDs
const INK = [190, 252, 255, 80, 232, 255, 0, 165, 255, 0, 100, 220, 0, 65, 175]; // the colour of a light, from where the least is asked to where the most is
const LOW = [-256, 512, 0, -512], HIGH = [256, 1536, 1024, 512], FAST = [4, 16, 6, 12];
const { min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { u: new Int8Array(N), lo: new Int8Array(HW * HH), pot: new Int8Array(HW * HH), tint: new Uint8Array(N), shade: new Uint8Array(64 * 16 * 3), sine: ints(256), ln: ints(HH + 2 * PAD), raw: ints(HW), rows: ints(3 * W), dr: ints(W), px: ints(DIAG), py: ints(DIAG), ax: ints(W), by: ints(H), ft: ints(2 * SPAN + 1), tt: new Uint8Array(2 * SPAN + 1), k: ints(4), want: ints(4), first: 1, odd: 0, loose: 0, us: 0, turn: 0, breath: 0, drift: 0, cross: 0, side: 256, goal: 256, ask: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let t = 0; t < 64; t++) { // the colour by how much is asked, and how much of it shows by how far the light is on
    const at = ((t * 1024) / 63) | 0, j = min(3, at >> 8), f = at - (j << 8);
    for (let v = 0; v < 16; v++) for (let z = 0; z < 3; z++) s.shade[(t * 16 + v) * 3 + z] = (((INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8) * (((v * (30 - v) * 256) / 225) | 0)) >> 8;
  }
  let r = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let p = 0; p < N; p++) r = (Math.imul(r, 1664525) + 1013904223) >>> 0, s.u[p] = (r >>> 24) - 128; // every light starts somewhere of its own
  s.turn = Math.floor(Math.random() * 4294967296) >>> 16; // the fall starts turned any way
  r = Math.floor(Math.random() * 4294967296) >>> 0; // and the grain is another one every time: every place a number of its own, less what is left of them when they are smoothed far
  for (let p = 0; p < HW * HH; p++) r = (Math.imul(r, 1664525) + 1013904223) >>> 0, s.lo[p] = (r >>> 24) - 128;
  soft(s);
  for (let p = 0; p < HW * HH; p++) s.pot[p] = s.lo[p];
  for (let i = 0; i < 3; i++) soft(s);
  for (let p = 0; p < HW * HH; p++) s.pot[p] = clip((s.pot[p] - s.lo[p]) * 3, -127, 127), s.lo[p] = 0;
}
// The coarse copy smoothed once, every place with the four next to it, and what goes off one edge comes on at the other
function soft(s) {
  const { ln, lo } = s;
  for (let y = 0; y < HH; y++) {
    for (let x = 0; x < HW; x++) ln[x] = lo[y * HW + x];
    for (let x = 0; x < HW; x++) lo[y * HW + x] = (ln[(x + HW - 1) & (HW - 1)] + 2 * ln[x] + ln[(x + 1) & (HW - 1)] + 2) >> 2;
  }
  for (let x = 0; x < HW; x++) {
    for (let y = 0; y < HH; y++) ln[y] = lo[y * HW + x];
    for (let y = 0; y < HH; y++) lo[y * HW + x] = (ln[(y + HH - 1) & (HH - 1)] + 2 * ln[y] + ln[(y + 1) & (HH - 1)] + 2) >> 2;
  }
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
  const { u, lo, pot, tint, raw, rows, dr, px, py, ax, by, ft, tt, k } = s;
  const lay0 = k[0], pitch0 = k[2];
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (k[0] !== lay0 || k[2] !== pitch0) s.loose = min(LOOSE, s.loose + 2);
  else if (s.loose) s.loose--;
  if (s.ask) { s.ask = 0; if (s.side === s.goal) s.goal = -s.goal; }
  if (s.side !== s.goal) s.side += s.side < s.goal ? 8 : -8;
  s.turn = (s.turn + SPIN) & 65535, s.breath = (s.breath + BREATH) & 65535, s.drift = (s.drift + DRIFT) & (256 * HH - 1), s.cross = (s.cross + CROSS) & (256 * HW - 1);
  const lay = k[0], L = pick(PITCH, k[2], 8), heard = pick(HEAR, k[3] + 512, 7), deep = pick(GRID, k[3] + 512, 7), rough = pick(ROUGH, k[3] + 512, 7);
  const hold = min(256, (deep * 107) >> 8), hear = heard - ((((heard * s.loose) >> 4) * hold) >> 8), grid = deep + ((deep * s.loose * 102) >> 10); // while the screen moves under them the lights let go, and the screen bites harder
  const lean = (((wave(s, 2 * s.turn) * LEAN) >> 14) * ((min(heard, 462) * 142) >> 8)) >> 8, second = lay < 0 ? pick(CROSSED, lay + 256, 6) : 256, up = (second * (256 - lean)) >> 8, down = ((256 + lean) * (512 - second)) >> 8, K = (16777216 / L) | 0, wide = lay > 0 ? (K * pick(SPREAD, lay, 6)) >> 8 : 0, reach = (L * WIDE) >> 9;
  for (let i = 0; i < DIAG; i++) { // the wells of the screen, ruled along one diagonal and along the other, and K1 past the middle spreads both rulings toward the bottom of the panel
    const j = DIAG - 1 - i;
    px[i] = -((((wave(s, 16384 + (i - 96) * K - (((i * i - 9216) * wide) / 380 | 0)) * grid) >> 14) * up) >> 8), py[i] = -((((wave(s, 16384 + (i - 95) * K + (((j * j - 9025) * wide) / 380 | 0)) * grid) >> 14) * down) >> 8);
  }
  const all = (((wave(s, s.breath) * pick(HEAVE, k[1] - 512, 8)) >> 14) * s.side) >> 8, swell = (pick(SWELL, k[1] - 512, 8) * s.side) >> 8, fold = pick(FOLD, k[1] - 512, 8), round = pick(ROUND, k[1] - 512, 8), bowl = (round * 155) >> 8, cs = wave(s, s.turn + 16384), sn = wave(s, s.turn);
  for (let x = 0; x < W; x++) ax[x] = (2 * x - 63) * cs + (2 * x - 63) * (2 * x - 63) * bowl; // the fall is a slope that turns, and K2 past its middle bends it round a place of its own
  for (let y = 0; y < H; y++) by[y] = (2 * y - 127) * sn + (2 * y - 127) * (2 * y - 127) * bowl + (SPAN << 14) - round * 9600;
  for (let i = 0; i <= 2 * SPAN; i++) ft[i] = all + ((wave(s, (i - SPAN) * 2 * fold) * swell) >> 14), tt[i] = clip(((ft[i] + 1536) / 48) | 0, 0, 63); // how much light is asked for along the fall, 1024 for as much as one well holds back, and the colour that goes with it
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
    if (rough) { // the grain, two sheets of it that slide over one another, one down the panel and one across
      if (!(y & 1)) {
        const o = s.drift >> 8, f = s.drift & 255, v = s.cross >> 8, g = s.cross & 255, ra = (((y >> 1) + o) & (HH - 1)) * HW, rb = (((y >> 1) + o + 1) & (HH - 1)) * HW, rc = (((y >> 1) + 23) & (HH - 1)) * HW;
        for (let x = 0; x < HW; x++) raw[x] = (((pot[ra + x] * (256 - f) + pot[rb + x] * f + pot[rc + ((x + v) & (HW - 1))] * (256 - g) + pot[rc + ((x + v + 1) & (HW - 1))] * g) >> 8) * rough) >> 6;
      }
      for (let x = 0; x < W; x++) dr[x] += raw[x >> 1];
    }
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
