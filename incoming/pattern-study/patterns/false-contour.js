// ===== Patternflow pattern =====
// Title:   False Contour
// Family:  false-contour
// Idea:    One straight light fills the whole panel, black on one side and
//          white on the other, and it swings like a weight on a spring. An LED
//          panel makes a brightness out of slices of half, a quarter, an
//          eighth and so on. Here every slice is a little later than the one
//          before and shows the light where it was by then. While the light
//          hangs still the slices fit and there is no seam anywhere. Once it
//          swings they come apart along hard edges, and where the half is late
//          for all the rest a black or a white blade opens, as wide as the
//          light is fast. It is thin near the point the light turns about and
//          widens away from it. At the end of every swing all of it shuts.
//          (On a real panel the slices follow one another within a frame, and
//          the same edges show when the eye moves over a soft picture. They
//          are called dynamic false contours. Here a slice is a tenth of a
//          second late and not a thousandth. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 815, sheet 817
// Round:   817
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Slices=0..2, Spill=0..1, Rows=0.06..1
// Buttons: K2 tap holds the slices back. They fall out of step with the light and find their way home within a second or two
//
// Knob 1: Lag. How late every slice is for the one before. Down here they are all on time and the light is smooth, with no seam. On the way up blades open along the edges, and up there the slices cross one another at angles of their own
// Knob 2: Slices. How many slices the light is made of. Down here there is one, so the panel is half black and half white with one edge between. On the way up the next ones come in, each half as strong and twice as fine, and up there are six
// Knob 3: Spill. How far the light runs over. Down here it ends in white. From the first click it is turned up past white, and what is too much starts again from black, so up there the panel is black and white bars
// Knob 4: Rows. How much later the light is on every row below. Down here all rows are at one moment and the blades are straight. On the way up they bend, and up there two seconds of the swing hang down the panel in curves
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 2, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, BEATS = 1024; // how many slices there are, and how much of the past is kept, 64 to a second
const PULL = 1450, SPRING = 5, FORCE = 960, STIR = 131; // the weight: how hard it is pulled down, how stiff the spring is beside that, how much it always has in it, and how hard it is rocked, 4096 to one
const LEAN = 8600, WAVER = 4600, SLOW = 2900; // which way the light hangs, how far that goes to either side and how slowly, 65536 to a turn
const SLIDE = 900; // how far the light goes up and down with the weight, 4096 to all of it
const PX = 30, PY = 58, LONG = 150; // the point it turns about, and how many LEDs there are from black to white
const LAG = 6600, SPLIT = [40, 10], ROLL = 32768, TWIST = 28000; // how late a slice is for the one before, what K1 adds on the way up, 64 to as much again, and how late the last row is with K4 up, 256 to a beat
const HOLD = 2800, RISE = 160, FALL = 1000; // how far a tap holds each slice back, how long it takes to and how soon that goes, 1024 to a second
const SPILL = 4100, BRIM = 240; // how far K3 turns the light up, 4096 to as much again, and how far past white it stays white with K3 down, 1024 to all
const INK = [[5, 0, 2], [52, 14, 26], [112, 60, 70], [156, 132, 146], [190, 208, 222], [250, 252, 255]];

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(65536, 131072, 0, 0), set: 0, was: -1, part: 0, left: 0, n: 0, tap: 0, held: 0,
    x: 0, y: 65536, u: 0, v: 0, c: 0,
    hc: new Int16Array(BEATS), hs: new Int16Array(BEATS), ho: new Int16Array(BEATS), // which way the light ran and how far up it was
    t: new Uint8Array(N * 1024), on: new Int16Array(N * 1024), ink: new Uint32Array(256), row: new Uint8Array(W), over: 4096, brim: BRIM, lag: LAG, roll: 0, twist: 0,
  };
  const r = Math.floor(Math.random() * 4294967296) >>> 0;
  s.c = (r & 65535) * 64, s.x = 18000 + ((r >>> 16) & 16383), s.y = 60000;
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i);
  for (let i = 0; i < BEATS + ((r >>> 8) & 1023); i++) beat(s); // it has swung for a while before anyone looks
}

function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function root(n) {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function tone(i) {
  const j = min(4, div(i, 51)), f = i - j * 51;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (INK[j][z] + div((INK[j + 1][z] - INK[j][z]) * f, 51)) << (8 * z);
  return all;
}

function beat(s) { // a weight on a spring, 64 times a second. It swings and bounces, and each feeds the other, so no two swings are alike
  s.c = (s.c + 1) & 0x3fffffff;
  const X = s.x >> 4, Y = s.y >> 4, r = max(1024, root(X * X + Y * Y)), d = r - 4096 + div(4096, SPRING), f = div(d * SPRING * PULL, r); // 4096 to one. The spring hangs still at one below
  s.u += (STIR * sine((s.c * 62) & 65535) >> 14) - ((X * f) >> 12) >> 2, s.v += PULL - ((Y * f) >> 12) >> 2;
  const U = s.u >> 4, V = s.v >> 4;
  const e = ((U * U + V * V) >> 13) + ((((d * d) >> 13) * SPRING * PULL) >> 12) - ((Y * PULL) >> 12) + div(PULL * (2 * SPRING - 1), 2 * SPRING), lack = clip(FORCE - e, -4096, 4096);
  s.u = clip(s.u + div(s.u * lack, 1 << 20), -131072, 131072), s.v = clip(s.v + div(s.v * lack, 1 << 20), -131072, 131072);
  s.x += s.u >> 6, s.y += s.v >> 6;
  const a = LEAN + ((WAVER * sine((s.c * SLOW) >> 8 & 65535)) >> 14), cl = sine((a + 16384) & 65535), sl = sine(a & 65535), cx = div(X * 16384, r), cy = div(Y * 16384, r);
  const i = s.n = (s.n + 1) & (BEATS - 1);
  s.hc[i] = (cx * cl + cy * sl) >> 14, s.hs[i] = (cy * cl - cx * sl) >> 14, s.ho[i] = ((r - 4096) * SLIDE) >> 12;
}

function cut(s, slices) { // the light in every slice, for a thousand steps from black to white
  const soft = max(1, div(s.over * 14400, 4096 * LONG)), { t, brim } = s; // one LED, 16 to a step
  for (let b = 0; b < N; b++) {
    const light = div(255 * (64 - (32 >> b)), 63) - div(255 * (64 - (64 >> b)), 63), h = 8192 >> b, own = b ? clip(slices - b * 256, 0, 256) : 256, g = (h * own) >> 8;
    for (let i = 0; i < 1024; i++) {
      const at = b * 1024 + i, p = i * 16 + 8, q = p & (h * 4 - 1);
      if (!own) { s.on[at] = s.on[at - 1024]; } // it does what the one before does
      else { // or on both sides of every place where that one comes on, a piece as wide as this turns over
        const a = 2 * h - g, z = 2 * h + g, low = brim && p < a ? -65536 : -q, high = brim && p >= 16384 - 2 * h + g ? 65536 : 4 * h - q;
        const d = b ? (q < a ? max(q - a, low) : q < 2 * h ? min(q - a, 2 * h - q) : q < z ? max(2 * h - q, q - z) : min(q - z, high)) : (p < h ? max(p - h, brim ? -65536 : -p) : min(p - h, brim ? 65536 : 2 * h - p));
        s.on[at] = clip(128 + div(d * 256, soft), 0, 256);
      }
      t[at] = (light * s.on[at] + 128) >> 8;
    }
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const w = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), to = i === 0 ? w + 65536 : i === 3 ? div(max(0, w - 3932) * 512, 481) : w, d = to - s.k[i];
    if (d) s.k[i] = !s.set || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = RISE;
  s.held = s.tap > 0 ? min(4096, s.held + div(4096 * t, RISE)) : s.held - div(s.held * t + (s.held ? FALL : 0), t + FALL), s.tap = max(0, s.tap - t);
  const k0 = (s.k[0] - 65536) >> 4, spill = s.k[2] >> 4;
  s.lag = (k0 < 0 ? (LAG * (4096 + k0)) >> 12 : LAG + ((((LAG * k0) >> 12) * (SPLIT[0] + ((SPLIT[1] * k0) >> 12))) >> 6)) + ((HOLD * s.held) >> 12);
  const k3 = s.k[3] >> 4;
  s.roll = (k3 * (ROLL >> 4)) >> 8, s.twist = (k3 * TWIST) >> 12;
  const less = max(0, 4096 - spill * 4);
  s.over = 4096 + ((SPILL * ((spill * (2458 + ((spill * 1638) >> 12))) >> 12)) >> 12), s.brim = (((less * less) >> 12) * BRIM) >> 12;
  const k2 = s.k[1] >> 5, mark = s.over * 8192 + k2 * 2 + (s.brim ? 1 : 0);
  if (mark !== s.was) s.was = mark, cut(s, 256 + ((((k2 * (2867 + ((k2 * 1229) >> 12))) >> 12) * 5) >> 4));
  s.left += us * 64;
  while (s.left >= 1000000) s.left -= 1000000, beat(s);
  s.set = 1;
}

export function draw(display, params) { // every slice where the light was when its turn came
  const s = params.st, { hc, hs, ho, t, ink, row, over, brim } = s, now = s.n * 256 + div(s.left, 3907) - 256, by = div(div(262144, LONG) * (over >> 2), 1024);
  for (let y = 0; y < H; y++) {
    const a = (s.twist * (y - PY)) >> 7, ca = sine((a + 16384) & 65535), sa = sine(a & 65535);
    row.fill(0);
    for (let b = 0; b < N; b++) {
      const z = now - b * s.lag - ((s.roll * y) >> 7), i = (z >> 8) & (BEATS - 1), j = (i + 1) & (BEATS - 1), g = z & 255;
      const u = hc[i] + (((hc[j] - hc[i]) * g) >> 8), v = hs[i] + (((hs[j] - hs[i]) * g) >> 8), o = ho[i] + (((ho[j] - ho[i]) * g) >> 8);
      const c = (u * ca - v * sa) >> 14, e = (v * ca + u * sa) >> 14, step = (c * by) >> 12, at = b * 1024;
      let f = over * 128 + ((o * over) >> 4) + ((e * by) >> 12) * (y - PY) - step * PX;
      for (let x = 0; x < W; x++, f += step) {
        let q = f >> 10;
        if (q < 0) q = q + brim >= 0 ? 0 : (q + brim) & 1023;
        else if (q > 1023) q = q - brim <= 1023 ? 1023 : (q - brim) & 1023;
        row[x] += t[at + q];
      }
    }
    for (let x = 0; x < W; x++) { const v = ink[row[x]]; display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16); }
  }
}
