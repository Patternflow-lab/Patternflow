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
// @knobs Lay=-1..1, Fall=0..5, Pitch=-1..3, Hear=-2..2
// Buttons: K1 tap turns the fall over in a second, so that the thin side is the thick one
//
// Knob 1: which way the screen lies. All the way down it is ruled in bars that run down to the right, in the middle it is dots that may join either way, and all the way up the bars run down to the left
// Knob 2: how steeply the light falls across the panel. All the way down it does not fall at all and the whole panel breathes from dots to a field at once, at the opening one side is thin and the other thick, a turn further the two are cut apart with a narrow run of dots between them, and all the way up the fall folds over into bands
// Knob 3: how far it is from one dot to the next. All the way down that is three LEDs across and three down, at the opening four, and all the way up eight
// Knob 4: how much a light makes of its neighbours. All the way down it hears nothing and the screen is clean diamonds that grow until their corners touch, at the opening the dots hear enough to join into bars, and all the way up they have forgotten the screen and wander as one maze
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, DIAG = W + H - 1, STEP = 16667, FULL = 120, PAD = 8, PRE = 48; // sixty steps a second, how far a light can be on or off, and how many steps are run before the first frame
const RATE = 90, SPIN = 100, BREATH = 300; // how far a light goes in a step toward what it is told, of 2048 for all the way, and how far the fall turns in a step and how far it breathes, 65536 to a turn
const LAYS = [-256, 0, 256]; // K1's stops, bars one way, dots, bars the other
const SWELL = [0, 650, 1500, 5000, 2600, 2600], FOLD = [50, 50, 50, 50, 150, 300], HEAVE = [900, 480, 340, 160, 160, 160]; // K2's, how far the fall goes from the middle to either side, 1024 for as much as one well of the screen, how many turns of it lie across 64 LEDs, of 256, and how far all of it rises and sinks
const PITCH = [1536, 2048, 2560, 3072, 4096], NEAR = 44, WIDE = 75; // K3's, how many LEDs the screen takes to come round, 256 to an LED, and the two reaches of a light's hearing, of 256 of those: the near one across and down, the wide one along the diagonals
const HEAR = [0, 260, 520, 760, 900], GRID = [1000, 800, 610, 330, 40]; // K4's, how much a light makes of what it hears and how deep the wells of the screen are
const INK = [190, 252, 255, 80, 232, 255, 0, 165, 255, 0, 100, 220, 0, 65, 175]; // the colour of a light, from where the least is asked to where the most is
const LOW = [-256, 0, -256, -512], HIGH = [256, 1280, 768, 512], FAST = [10, 16, 10, 12];
const { min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), bytes = (n) => new Int8Array(n), s = params.st = { u: bytes(N), ha: bytes(N), hi: bytes(N), near: bytes(H), ink: new Uint8Array(96 * 3), sine: ints(256), lev: ints(16), ln: ints(H + 2 * PAD), px: ints(DIAG), py: ints(DIAG), k: ints(4), want: ints(4), now: ints(5), first: 1, us: 0, turn: 0, breath: 0, side: 256, goal: 256, ask: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let t = 0; t < 96; t++) { // the colour by how much is asked
    const at = ((t * 1024) / 95) | 0, j = min(3, at >> 8), f = at - (j << 8);
    for (let z = 0; z < 3; z++) s.ink[t * 3 + z] = (INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8;
  }
  for (let v = 0; v < 16; v++) s.lev[v] = ((v * (30 - v) * 256) / 225) | 0; // and how much of it shows by how far the light is on
  let r = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let p = 0; p < N; p++) r = (Math.imul(r, 1664525) + 1013904223) >>> 0, s.u[p] = (r >>> 24) - 128; // every light starts somewhere of its own
  s.turn = Math.floor(Math.random() * 4294967296) >>> 16; // and the fall starts turned any way
}
// The mean along one line of `len` LEDs of `src`, over `r` 256ths of a step to either side, with the ends mirrored
function box(s, src, at, stride, len, r, dst, to, by) {
  const { ln } = s, n = r >> 8, f = r & 255, den = 256 * (2 * n + 1) + 2 * f, rec = ((16777216 + (den >> 1)) / den) | 0;
  for (let j = 0, p = at; j < len; j++, p += stride) ln[PAD + j] = src[p];
  for (let j = 1; j <= n + 1; j++) ln[PAD - j] = ln[PAD + (j < len ? j : len) - 1], ln[PAD + len - 1 + j] = ln[PAD + (len > j ? len - j : 0)];
  let sum = 0;
  for (let d = -n; d <= n; d++) sum += ln[PAD + d];
  for (let j = 0; j < len; j++, to += by) {
    dst[to] = ((sum + (((ln[PAD + j - n - 1] + ln[PAD + j + n + 1]) * f) >> 8)) * rec + 32768) >> 16;
    sum += ln[PAD + j + n + 1] - ln[PAD + j - n];
  }
}
// How much light is asked for at an LED, 1024 for as much as one well of the screen holds back
const fall = (s, x, y) => s.now[0] + ((wave(s, ((((2 * x - 63) * s.now[2] + (2 * y - 127) * s.now[3]) >> 9) * s.now[4]) >> 4) * s.now[1]) >> 14);
function step(s) {
  const { u, ha, hi, near, px, py, k, now } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (s.ask) { s.ask = 0; if (s.side === s.goal) s.goal = -s.goal; }
  if (s.side !== s.goal) s.side += s.side < s.goal ? 8 : -8;
  s.turn = (s.turn + SPIN) & 65535, s.breath = (s.breath + BREATH) & 65535;
  const lay = pick(LAYS, k[0] + 256, 8), L = pick(PITCH, k[2] + 256, 8), hear = pick(HEAR, k[3] + 512, 8), grid = pick(GRID, k[3] + 512, 8);
  const up = lay < 0 ? 256 + lay : 256, down = lay > 0 ? 256 - lay : 256, K = (16777216 / L) | 0, ra = (L * NEAR) >> 8, ri = (L * WIDE) >> 8;
  for (let i = 0; i < DIAG; i++) px[i] = -((((wave(s, 16384 + (i - 96) * K) * grid) >> 14) * up) >> 8), py[i] = -((((wave(s, 16384 + (i - 95) * K) * grid) >> 14) * down) >> 8); // the wells of the screen, along one diagonal and along the other
  now[0] = (((wave(s, s.breath) * pick(HEAVE, k[1], 8)) >> 14) * s.side) >> 8, now[1] = (pick(SWELL, k[1], 8) * s.side) >> 8, now[2] = wave(s, s.turn + 16384), now[3] = wave(s, s.turn), now[4] = pick(FOLD, k[1], 8);
  if (hear) {
    for (let y = 0; y < H; y++) box(s, u, y * W, 1, W, ra, ha, y * W, 1); // the near reach across, and it goes down further on
    for (let c = 0; c < DIAG; c++) { const x = c < H ? 0 : c - H + 1, at = (c - x) * W + x; box(s, u, at, 1 - W, (c < W ? c : W - 1) - x + 1, ri, hi, at, 1 - W); } // the wide reach up one diagonal
    for (let c = 0; c < DIAG; c++) { const x = c < H ? 0 : c - H + 1, y = c < H ? H - 1 - c : 0, at = y * W + x; box(s, hi, at, W + 1, min(W - x, H - y), ri, hi, at, W + 1); } // and down the other
  }
  for (let x = 0; x < W; x++) {
    if (hear) box(s, ha, x, W, H, ra, near, 0, 1);
    for (let y = 0, p = x; y < H; y++, p += W) { // what is heard, what is asked, and the screen
      const d = (hear ? ((near[y] - hi[p]) * hear) >> 5 : 0) + fall(s, x, y) + px[x + y] + py[x - y + 127];
      u[p] = clip(u[p] + (((d * RATE) / 2048) | 0), -FULL, FULL);
    }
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
  const s = params.st, { u, ink, lev } = s;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const c = clip((fall(s, x, y) + 1536) >> 5, 0, 95) * 3, v = lev[clip((u[p] + FULL) >> 4, 0, 15)];
    display.setPixel(x, y, (ink[c] * v) >> 8, (ink[c + 1] * v) >> 8, (ink[c + 2] * v) >> 8);
  }
}
