// ===== Patternflow pattern =====
// Title:   False Contour
// Family:  false-contour
// Idea:    One light fills the whole panel, black on one side and white on the
//          other. It swings like a weight on a spring, and the further a row is
//          from the middle the further it has turned, so it lies in an S. An
//          LED panel makes a brightness out of slices of half, a quarter, an
//          eighth and so on. Here each of them is more than half a second later
//          than the one before and shows the light where it was by then, and
//          it bends less, only the finest three stay together. So the slices lie
//          across one another like curved panes of glass. In the middle, where
//          nothing bends, they fit whenever the light hangs still. Once it
//          swings the half is ahead of all the rest and a black or a white blade
//          opens along the S, as wide as the light is fast. At the end of every
//          swing it shuts, and on the way back the other one opens.
//          (On a real panel the slices follow one another within a frame, and
//          the same edges show when the eye moves over a soft picture. They
//          are called dynamic false contours. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 815, sheet 817
// Round:   817
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Slices=0..2, Spill=0..1, Rows=0.06..1
// Buttons: K2 tap pushes the slices apart, each a step further than the one before, and they slide home within a few seconds. More taps push them further
//
// Knob 1: Lag. How far the slices have come apart. Down here they are all on time and lie alike, and the light is smooth, with no seam. It is low as well, and most of the panel is dark. From the first click the light comes up, and each slice is later than the one before and bends less. From the middle on they are pushed apart as well while the light still rises, and up there ice lies over most of the panel in broad crossing bends and the dark is left in one corner
// Knob 2: Slices. How finely the light is sliced. Down here every slice is cut in half at the same place, so the panel is black and white with a few edges between. On the way up a black and a white piece grow from that place, then from every new one, each half as wide
// Knob 3: Spill. How far the light runs over, past black as well as past white. Down here black and white lie in two far corners. From the first click the light is turned up about a place not far from black, so all of it moves, and what is past white falls back to black while what is past black comes back as white, so up there black and white lie over one another in bands like the layers of an agate
// Knob 4: Rows. Which way the light lies. Down here it lies in an S from the lower left to the upper right. On the way up it turns as a whole while the S straightens, until the dark is at the bottom and the rows bend the other way
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 2, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, PARTS = 4, BEATS = 512, STEPS = 1024; // how many slices there are, into how many parts they come apart, for the finest three stay together, how much of the past is kept, 64 to a second, and how many steps there are from black to white
const PULL = 1250, SPRING = 5, FORCE = 800, STIR = 131; // the weight: how hard it is pulled down, how stiff the spring is beside that, how much it always has in it, and how hard it is rocked, 4096 to one
const LEAN = 8600, WAVER = 4600, SLOW = 2900; // which way the light hangs, how far that goes to either side, 65536 to a turn, and how slowly
const SLIDE = 900; // how far the light goes up and down as the weight bounces, 4096 to all of it
const PX = 30, PY = 58, LONG = 124; // the point it turns about, and how many LEDs there are from black to white
const LAG = 9200, FAN = 1300, APART = -480, SLIP = [1000, 500]; // how late a slice is for the one before, 256 to a beat, how much less it bends with K1 in the middle, 4096 to all, how far it is pushed from it with K1 up, 4096 to all from black to white, and how far all of them come up on the way to the middle and from there to the end
const TWIST = [13000, -17000], ROLL = 27; // how far a row 64 LEDs from that point is turned, with K4 down and with it up, 65536 to a turn, and how late the last row is for the first, 32 to as much of a beat as that, 256 to one
const WHOLE = -8500; // how far the light turns as a whole with K4 up, 65536 to a turn
const SHOVE = 250, RISE = 600, FALL = 2200; // how far taps push each part from the one before, 4096 to all from black to white, and how long it takes to and how soon that goes, 1024 to a second
const SPILL = 4400, BRIM = 240, FALLS = [220, 110]; // how far K3 turns the light up, 4096 to as much again, how many steps past its ends it stays white or black with K3 down, and within how many it is back at the other after that, at first and with K3 up
const INK = [[4, 0, 3], [50, 12, 32], [110, 46, 72], [132, 178, 206], [186, 216, 234], [252, 254, 255]]; // what a fifth more of the light each time looks like

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(65536, 131072, 0, 0), set: 0, part: 0, left: 0, far: 0, held: 0,
    x: 0, y: 0, u: 0, v: 0, c: 0, n: 0, // where the weight is, how fast it goes, 65536 to one, how long it has, and the last beat that is kept
    hc: new Int16Array(BEATS), hs: new Int16Array(BEATS), ho: new Int16Array(BEATS), // at every beat, which way the light got brighter, 16384 to one, and how far up it was
    t: new Uint8Array(PARTS * STEPS), wide: new Uint8Array(PARTS * 3 * STEPS), was: -1, lag: 0, roll: 0, twist: 0, over: 0, brim: 0, falls: 1,
    ink: new Uint32Array(256), row: new Uint8Array(W),
  };
  const r = Math.floor(Math.random() * 4294967296) >>> 0;
  s.c = (r & 65535) * 64, s.x = 18000 + ((r >>> 16) & 16383), s.y = 60000;
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i);
  for (let i = 1024 + ((r >>> 8) & 1023); i > 0; i--) beat(s); // it has swung for a while before anyone looks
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

function beat(s) { // the weight goes on, 64 times a second. It swings and bounces, and each feeds the other, so no two swings are alike
  s.c = (s.c + 1) & 0x3fffffff;
  const X = s.x >> 4, Y = s.y >> 4, r = max(1024, root(X * X + Y * Y)), d = r - 4096 + div(4096, SPRING), f = div(d * SPRING * PULL, r); // 4096 to one, which is how long the spring is when it hangs still
  s.u += (((STIR * sine((s.c * 62) & 65535)) >> 14) - ((X * f) >> 12)) >> 2, s.v += (PULL - ((Y * f) >> 12)) >> 2;
  const U = s.u >> 4, V = s.v >> 4, still = div(PULL * (2 * SPRING - 1), 2 * SPRING);
  const has = ((U * U + V * V) >> 13) + ((((d * d) >> 13) * SPRING * PULL) >> 12) - ((Y * PULL) >> 12) + still, lack = clip(FORCE - has, -4096, 4096); // what it lost it gets back
  s.u = clip(s.u + div(s.u * lack, 1 << 20), -131072, 131072), s.v = clip(s.v + div(s.v * lack, 1 << 20), -131072, 131072);
  s.x += s.u >> 6, s.y += s.v >> 6;
  const a = LEAN + ((WAVER * sine(((s.c * SLOW) >> 8) & 65535)) >> 14), ca = sine((a + 16384) & 65535), sa = sine(a & 65535), cx = div(X * 16384, r), cy = div(Y * 16384, r);
  const i = s.n = (s.n + 1) & (BEATS - 1);
  s.hc[i] = (cx * ca + cy * sa) >> 14, s.hs[i] = (cy * ca - cx * sa) >> 14, s.ho[i] = ((r - 4096) * SLIDE) >> 12;
}

function cut(s, slices) { // how much light every part gives at every step from black to white
  const soft = max(1, div(s.over * 14400, 4096 * LONG)); // one LED, 16 to a step
  s.t.fill(0);
  for (let b = 0; b < N; b++) {
    let k = max(1, b);
    while (k > 1 && slices <= k * 256) k--; // one whose turn has not come does what the one before does
    const light = div(255 * (64 - (32 >> b)), 63) - div(255 * (64 - (64 >> b)), 63), h = 8192 >> k, g = b ? (h * clip(slices - k * 256, 0, 256)) >> 8 : 0, from = 2 * h - g, to = 2 * h + g;
    for (let i = 0; i < STEPS; i++) { // on both sides of every place where that one comes on, a piece so wide turns over
      const p = i * 16 + 8, q = p & (4 * h - 1), low = p < from ? -65536 : -q, high = p >= 16384 - 4 * h + to ? 65536 : 4 * h - q;
      const d = q < from ? max(q - from, low) : q < 2 * h ? min(q - from, 2 * h - q) : q < to ? max(2 * h - q, q - to) : min(q - to, high); // how far it is from the next edge
      s.t[min(b, PARTS - 1) * STEPS + i] += (light * clip(128 + div(d * 256, soft), 0, 256) + 128) >> 8;
    }
  }
  for (let i = 0; i < 3 * STEPS; i++) { // and past both ends, where it falls back in a few steps and starts again
    const q = i - STEPS, out = (q < 0 ? -1 - q : q - STEPS) - s.brim, m = max(0, out) % (s.falls + STEPS);
    let at = q, lit = 256;
    if (q < 0 || q >= STEPS) {
      at = STEPS - 1;
      if (out < 0) at = q < 0 ? 0 : STEPS - 1;
      else if (m < s.falls) lit = div((s.falls - m) * 256, s.falls), lit = q < 0 ? 256 - lit : lit;
      else at = q < 0 ? STEPS - 1 - m + s.falls : m - s.falls;
    }
    for (let b = 0; b < PARTS; b++) s.wide[b * 3 * STEPS + i] = (s.t[b * STEPS + at] * lit) >> 8;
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
  if (input && input.btnPressed && input.btnPressed[1]) s.far += (4096 - s.far) >> 1;
  s.far -= div(s.far * t + (s.far ? FALL : 0), t + FALL);
  s.held = min(s.far, s.held + div(4096 * t, RISE));
  const k1 = (s.k[0] - 65536) >> 4, k2 = s.k[1] >> 5, k3 = s.k[2] >> 4, k = s.k[3] >> 4, k4 = k + ((((k * (4096 - k)) >> 12) * (2048 - k)) >> 12), sq = (k2 * k2) >> 12, up = 4096 - k3, fan = min(4096, k1 + 4096), less = max(0, 4096 - k3 * 8); // 4096 to all
  s.lag = (LAG * ((fan * (2867 + ((fan * 1229) >> 12))) >> 12)) >> 12, s.shove = (SHOVE * s.held + APART * max(0, k1)) >> 12, s.fan = (FAN * ((fan * fan) >> 12)) >> 12, s.whole = (WHOLE * k4) >> 12, s.slip = (SLIP[0] * min(0, k1) + SLIP[1] * max(0, k1)) >> 12;
  s.twist = TWIST[0] + (((TWIST[1] - TWIST[0]) * k4) >> 12), s.roll = (mag(s.twist) * ROLL) >> 5;
  s.over = 4096 + ((SPILL * ((k3 * (5734 - ((k3 * 1638) >> 12))) >> 12)) >> 12), s.brim = (((less * less) >> 12) * BRIM) >> 12, s.falls = FALLS[1] + ((((up * up) >> 12) * (FALLS[0] - FALLS[1])) >> 12);
  const is = k3 * 8192 + k2;
  if (is !== s.was) s.was = is, cut(s, 256 + (((k2 + ((sq * sq) >> 12)) * 5) >> 5)); // the faster the finer the pieces are
  s.left += us * 64;
  while (s.left >= 1000000) s.left -= 1000000, beat(s);
  s.set = 1;
}

export function draw(display, params) { // every part where the light was when its turn came
  const s = params.st, { hc, hs, ho, wide, ink, row, over } = s, now = s.n * 256 + div(s.left, 3907) - 256, by = div(div(262144, LONG) * (over >> 2), 1024); // 1024 to a step, and over an LED 4096 times as much
  for (let y = 0; y < H; y++) {
    const turn = ((y - PY) * (y - PY) * s.twist) >> 12;
    row.fill(0);
    for (let b = 0; b < PARTS; b++) {
      const a = s.whole + ((turn * (4096 - b * s.fan)) >> 12), ca = sine((a + 16384) & 65535), sa = sine(a & 65535);
      const z = now - b * s.lag - ((s.roll * y) >> 7), i = (z >> 8) & (BEATS - 1), j = (i + 1) & (BEATS - 1), g = z & 255;
      const u = hc[i] + (((hc[j] - hc[i]) * g) >> 8), v = hs[i] + (((hs[j] - hs[i]) * g) >> 8), o = ho[i] + (((ho[j] - ho[i]) * g) >> 8) + b * s.shove + s.slip;
      const step = (((u * ca - v * sa) >> 14) * by) >> 12, down = (((v * ca + u * sa) >> 14) * by) >> 12, at = (b * 3 + 1) * STEPS;
      let f = STEPS * 100 + over * 103 + ((o * over) >> 4) + down * (y - PY) - step * PX;
      for (let x = 0; x < W; x++, f += step) row[x] += wide[at + clip(f >> 10, -STEPS, 2 * STEPS - 1)];
    }
    for (let x = 0; x < W; x++) { const v = ink[row[x]]; display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16); }
  }
}
