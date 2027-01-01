// ===== Patternflow pattern =====
// Title:   Path Difference
// Family:  path-difference
// Idea:    Four sheets of light from one lamp, each let through an opening with
//          straight sides: a broad one, one that lies, one that stands and a
//          small one. By itself a sheet is deep blue, with fine threads along
//          its edges. Where two lie over one another the light is not simply
//          more. They have come different ways, so in one place their waves
//          arrive in step and burn coral, four times as bright as one of them,
//          and a little farther on they arrive half a wave apart and nothing
//          is left. It is black there with two lights on it. One way keeps
//          getting longer, so the bright and the black run through the overlap
//          while the sheets hardly move. Every few seconds one of them closes
//          to a slit and opens somewhere else, and the lines are laid anew.
//          (Two waves add before the eye squares them, so two equal lights make
//          anything from none to four. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 819, sheet 821
// Round:   821
// ===============================
// @matrix 64x128
// @knobs Far=0..1, Wide=0..4, Lines=-1..1, Rings=0..1
// Buttons: K1 tap shakes the light. From the frame it is pressed a round front runs out from near the middle, and every line it passes moves on by one and lies where it lay
//
// Knob 1: Far. How far the light has come from the openings. It opens at the bottom, where the sheets have hard sides. On the way up the threads in them grow broad, the sides go, and the four run together into slow glowing pools
// Knob 2: Wide. How wide the openings are. Down here they are slits, and there are four lines in the dark with a spark where they cross. It opens in the middle. Up here every sheet fills the panel and all four lie over one another everywhere
// Knob 3: Lines. How far the sheets lean against one another. Down here they do not, and the whole of an overlap goes bright and black at once. It opens in the middle with a few broad lines in each. Up here there are a dozen thin ones
// Knob 4: Rings. How round the waves are. It opens near the bottom, where the lines are nearly straight. On the way up they bend, and close into rings round the middle of every sheet
//
const W = 64, H = 128, N = 4, LED = 256, SLOW = 1024; // lengths go 256 to an LED, and what drifts is kept 1024 times as fine, so that a second's worth of it is a second's worth of 1024ths
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [0, 0, -1, 0], SPAN = [131072, 32768, 65536, 131072]; // where the four knobs start, and what takes each from there to 131072
const GLIDE = 116; // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
const OPENS = 3300; // how long a sheet takes to open, and to close, 1024 to a second
const NEXT = [5400, 2600]; // how long until the next one closes, and up to how much longer. They go in turn, so three are always there
const TURN = [0, 2, 1, 3]; // in this order
const PLACE = [[27, 40], [37, 98], [20, 78], [46, 50]]; // where the middle of each lies, in LEDs
const STRAY = [8, 12]; // and how far from there, either way, half of this
const SIDE = [[18, 34], [32, 12], [9, 50], [15, 22]], MORE = [[6, 8], [8, 5], [4, 10], [5, 8]]; // from the middle of each to its sides, across and up: a broad one, one that lies, one that stands and a small one. And up to how much more
const TILT = [1800, 4200], SPIN = [260, 420]; // how far each is turned, one way or the other, and how fast it turns, 65536 to a turn and to a second
const ACROSS = 576; // the places along a side that are worked out, four to an LED, enough for the panel from corner to corner
const DRIFT = [90, 130]; // how fast they go, 256 to an LED and a second
const FINE = [440, 320]; // how broad the threads in them are, 256 to an LED
const LEAN = [[1300, 200], [-1300, 0], [-1000, -500], [100, 800]]; // the ways a sheet may lean, 1024 to one. Two that lean alike have one broad line between them, two that do not have many thin ones
const SWAY = [260, 52]; // how much that differs from one to the next, and how fast it goes on changing
const RATE = [15500, 8000]; // how fast the way of each gets longer or shorter, 65536 to a wave and to a second
const LINES = [0, 1300, 2700, 4200, 6400]; // how much of a wave there is to an LED with a lean of one, for K3 down, a quarter of the way up and so on
const RINGS = [4, 32, 66, 106, 150]; // and how much more to every LED from the middle, K4
const CALM = 32; // how far from the middle a line stands still while K4 is turned, in LEDs. Those within go one way and those without the other
const FAR = [1024, 2250, 4000, 6200, 8700]; // how many times broader the threads are, K1, 1024 to one
const SHIFT = [0, 800, 1250, 1550, 1800]; // how far the sheets have gone toward the middle then, 4096 to all the way
const SHINE = [4096, 4100, 4200, 4400, 4700]; // and how much more light there is, 4096 to one
const SHORT = [72, 420, 1024, 1024, 1024], LONG = [1600, 1300, 1024, 1024, 1024]; // how far apart the sides of an opening are that came apart last, and the other two, K2, 1024 to one
const WHOLE = 76, FILL = [0, 0, 0, 2000, 4096]; // and how much of the way they have gone to this far from the middle then, in LEDs, which is past the panel, 4096 to all of it
const GAIN = [6200, 5000, 4096, 3600, 3000]; // and how much light goes through then
const KEEP = [[1024, 920, 840, 770, 700], [1024, 1024, 900, 580, 360]]; // how close the lines are then, for K1 and for K2, 1024 to one. They widen with the sheets
const PUSH = [110000, 90000, 130000, 90000]; // how much of a wave each way gets longer while a knob is turned over its range. So every line sets off in the frame it is turned
const LIT = 3000; // and how far from its middle it is brightest, one way or the other, 4096 to its side
const FALL = 1300; // how much darker it is as far from there as its side is from its middle, 4096 to black
const RUSH = 24; // and no faster than this, 65536 to a wave, 1024 to a second, so that four hands at once do not make them race
const FRONTS = 3, RUN = 80, FRONT = 20, KICK = 1700; // as many taps at once, how many LEDs a front goes in a second, how broad it is, and how much light it carries, 4096 to what is there
const REACH = 512, SOFT = 256; // how far in from a side the threads are kept, 64 to one of their breadth, and how far before an LED is too big to show them
const BLUR = 3; // the lamp is no point, so they are down to a third this far in
const HALF = 2896; // the root of a half, 4096 to one
const INK = [[0, 0, 0], [4, 8, 52], [14, 42, 146], [116, 60, 168], [244, 120, 136], [255, 208, 202], [255, 248, 244]]; // from no light to all of it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, wait: 2600, turn: 0, side: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    g: Array.from({ length: N }, () => new Int32Array(18)), // of each sheet: how old, and how long since it began to close, where it is, from there to its sides, how fast it goes, its threads, its lean and how that changes, its way and how that changes, and where it is brightest
    hits: new Int32Array(FRONTS), at: new Int32Array(FRONTS * 2),
    c: new Int16Array(REACH + 2), s: new Int16Array(REACH + 2), soft: new Int16Array(SOFT + 1), ink: new Uint32Array(2048),
    x: Array.from({ length: N }, () => new Int16Array(ACROSS * 2)), y: Array.from({ length: N }, () => new Int16Array(ACROSS * 2)), to0: new Int32Array(N * 6),
  };
  for (let i = 0; i < REACH; i++) { // the light beside a straight edge, without the half of it that is there anyway
    const u = i / 64, f = (1 + 0.926 * u) / (2 + 1.792 * u + 3.104 * u * u), g = 1 / (2 + 4.142 * u + 3.492 * u * u + 6.67 * u * u * u), a = sine(4 * i * i), b = sine(4 * i * i + 16384);
    const k = fades((u * u) / (BLUR * BLUR));
    s.c[i] = Math.floor((f * a - g * b) * k + 0.5), s.s[i] = Math.floor((-f * b - g * a) * k + 0.5);
  }
  for (let i = 0; i < SOFT; i++) {
    const u = i / 64;
    s.soft[i] = Math.floor(fades(u * u * 0.55) * 16384 + 0.5);
  }
  for (let i = 0; i < 2048; i++) s.ink[i] = tone(i);
  s.side = deal(s, 4);
  for (let i = 0; i < N; i++) sheet(s, i), s.g[i][0] = OPENS;
}
function fades(x) { // e to the minus x, near enough
  let v = max(0, 1 - x / 16);
  return v *= v, v *= v, v *= v, v * v;
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761);
  h ^= h >>> 15, h = Math.imul(h, 1274126177), h ^= h >>> 13, s.seed = h >>> 0;
  return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function five(v, k) { // what a knob says, between five places
  const i = min(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
function tone(i) { // 256 is one sheet by itself
  const f = div(i * 1800, i + 640), j = min(5, f >> 8), g = min(256, f - j * 256);
  let all = 0;
  for (let c = 0; c < 3; c++) all |= (INK[j][c] + (((INK[j + 1][c] - INK[j][c]) * g) >> 8)) << (8 * c);
  return all;
}

function sheet(s, i) { // a new one in the place of the old
  const g = s.g[i], odd = i & 1 ? 1 : -1;
  g[0] = g[1] = 0;
  g[2] = ((s.side & 1 ? W - 1 - PLACE[i][0] : PLACE[i][0]) * LED + deal(s, STRAY[0] * LED) - (STRAY[0] * LED) / 2) * SLOW;
  g[3] = ((s.side & 2 ? H - 1 - PLACE[i][1] : PLACE[i][1]) * LED + deal(s, STRAY[1] * LED) - (STRAY[1] * LED) / 2) * SLOW;
  g[4] = SIDE[i][0] * LED + deal(s, MORE[i][0] * LED), g[5] = SIDE[i][1] * LED + deal(s, MORE[i][1] * LED);
  g[6] = deal(s, DRIFT[0] * 2) - DRIFT[0], g[7] = deal(s, DRIFT[1] * 2) - DRIFT[1];
  g[8] = FINE[0] + deal(s, FINE[1]);
  const lean = LEAN[deal(s, 4)];
  g[9] = (lean[0] + deal(s, SWAY[0] * 2) - SWAY[0]) * SLOW, g[10] = (lean[1] + deal(s, SWAY[0] * 2) - SWAY[0]) * SLOW;
  g[11] = deal(s, SWAY[1] * 2) - SWAY[1], g[12] = deal(s, SWAY[1] * 2) - SWAY[1];
  g[13] = deal(s, 65536) * SLOW, g[14] = odd * (RATE[0] + deal(s, RATE[1]));
  g[15] = deal(s, LIT * 2) - LIT;
  g[16] = odd * (TILT[0] + deal(s, TILT[1])) * SLOW, g[17] = (deal(s, 2) * 2 - 1) * (SPIN[0] + deal(s, SPIN[1]));
}

function side(s, o, start, c, from, r, fine, lean, rings, calm, way, lit, gain) { // the light of one sheet along one side of the panel. All of it is this across times this down
  const one = div(4194304, fine), two = (one * one) >> 14, over = div(1048576, r + 1536);
  for (let i = 0; i < ACROSS; i++) {
    const at = start + i * 64, x = at - c;
    let re = 0, im = 0;
    for (let e = 0; e < 2; e++) {
      const d = e ? -r - x : r - x, a = mag(d), u = (a * one) >> 8, j = u >> 8, soft = (a * two) >> 16;
      let p = 8192, q = 8192;
      if (j < REACH && soft < SOFT) {
        const f = u & 255, k = s.soft[soft];
        p += ((s.c[j] + (((s.c[j + 1] - s.c[j]) * f) >> 8)) * k) >> 14, q += ((s.s[j] + (((s.s[j + 1] - s.s[j]) * f) >> 8)) * k) >> 14;
      }
      if (d < 0 !== e > 0) re -= p, im -= q;
      else re += p, im += q;
    }
    const z = at - from, near = z >> 4, dark = clip(((x * over) >> 8) - lit, -6144, 6144);
    const t = way + ((lean * z) >> 8) + ((rings * (near * near - calm)) >> 8), e = (gain * max(1000, 4300 - (((dark * dark) >> 12) * FALL >> 12))) >> 12;
    const sn = sine(t), cs = sine(t + 16384);
    o[i * 2] = (((re * cs - im * sn) >> 14) * e) >> 14, o[i * 2 + 1] = (((re * sn + im * cs) >> 14) * e) >> 14;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  let push = 0;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    const went = !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]);
    s.k[i] += went, s.left[i] -= t;
    if (s.on) push += (mag(went) * (PUSH[i] >> 7)) >> 10;
  }
  s.on = 1;
  push = clip(push, -RUSH * t, RUSH * t);
  for (let h = 0; h < FRONTS; h++) if (s.hits[h] && (s.hits[h] += t) * RUN > (H + FRONT) * 1024) s.hits[h] = 0;
  if (input && input.btnPressed && input.btnPressed[0]) {
    let h = 0;
    while (h < FRONTS - 1 && s.hits[h]) h++;
    if (!s.hits[h]) { // its chance is its own, so that the sheets to come are those that would have come
      const seed = s.seed;
      s.seed = (seed ^ s.g[0][13]) >>> 0, s.hits[h] = 90 + t, s.at[h * 2] = 24 + deal(s, 16), s.at[h * 2 + 1] = 48 + deal(s, 32), s.seed = seed;
    }
  }
  if ((s.wait -= t) <= 0) {
    if (!s.turn) s.side ^= 1 + deal(s, 3); // the other way round, upside down or both, and the four follow one by one
    s.g[TURN[s.turn]][1] = 1, s.turn = (s.turn + 1) & 3, s.wait += NEXT[0] + deal(s, NEXT[1]);
  }
  for (let i = 0; i < N; i++) {
    const g = s.g[i];
    g[0] = min(OPENS, g[0] + t);
    if (g[1] && (g[1] += t) > OPENS) sheet(s, i);
    g[16] = (g[16] + g[17] * t) & 0x3ffffff, g[2] += g[6] * t, g[3] += g[7] * t, g[9] += g[11] * t, g[10] += g[12] * t;
    g[13] = (g[13] + g[14] * t + (i & 1 ? push : -push) * SLOW) & 0x3ffffff;
  }
  const [k1, k2, k3, k4] = s.k, far = five(FAR, k1), shift = five(SHIFT, k1), short = five(SHORT, k2), long = five(LONG, k2), fill = five(FILL, k2), keep = (five(KEEP[0], k1) * five(KEEP[1], k2)) >> 10, lines = (five(LINES, k3) * keep) >> 10, rings = (((five(RINGS, k4) * keep) >> 10) * keep) >> 10;
  const gain = (((five(SHINE, k1) * five(GAIN, k2)) >> 12) * HALF) >> 12;
  for (let i = 0; i < N; i++) {
    const g = s.g[i], a = div((g[0] - g[1] > 0 ? g[0] - g[1] : 0) * 4096, OPENS), open = (((a * a) >> 12) * (12288 - 2 * a)) >> 12, odd = i & 1 ? 1 : -1;
    const x = g[2] >> 10, y = g[3] >> 10, fine = (g[8] * far) >> 10;
    let w = (g[4] * (i & 1 ? long : short)) >> 10, h = (g[5] * (i & 1 ? short : long)) >> 10;
    w += ((WHOLE * LED - w) * fill) >> 12, h += ((WHOLE * LED - h) * fill) >> 12;
    if (i & 1) h = (h * open) >> 12; // these open and close like a blind, and the others like a door
    else w = (w * open) >> 12;
    // Along and across the way it is turned. A place on the panel is so far along the one and so far along the other, 16384 to an LED
    const sn = sine(g[16] >> 10), cs = sine((g[16] >> 10) + 16384), u0 = min(0, cs * (W - 1)) + min(0, sn * (H - 1)), v0 = min(0, -sn * (W - 1)) + min(0, cs * (H - 1));
    s.to0.set([cs, sn, u0, v0], i * 4);
    const ex = x + (((31.5 * LED - x) * shift) >> 12), ey = y + (((63.5 * LED - y) * shift) >> 12);
    const u = (p, q) => (p * (cs >> 2) + q * (sn >> 2)) >> 12, v = (p, q) => (q * (cs >> 2) - p * (sn >> 2)) >> 12;
    side(s, s.x[i], u0 >> 6, u(ex, ey), u(x, y), w, fine, (lines * (g[9] >> 10)) >> 10, rings * odd, CALM * CALM * 256, g[13] >> 10, g[15], gain);
    side(s, s.y[i], v0 >> 6, v(ex, ey), v(x, y), h, fine, (lines * (g[10] >> 10)) >> 10, rings * odd, 0, 0, 0, HALF);
  }
}

export function draw(display, params) {
  const { x: across, y: down, to0, ink, hits, at } = params.st, fronts = [];
  for (let h = 0; h < FRONTS; h++) {
    if (!hits[h]) continue;
    const far = (hits[h] * RUN) >> 6, near = max(0, far - FRONT * 16), out = (far * far) >> 8, back = (near * near) >> 8; // from its front to its back, squared
    fronts.push([at[h * 2], at[h * 2 + 1], out, back, div(1048576, out - back + 1), min(4096, far * 13)]);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let p = 0, q = 0, r = 0, m = 0; // the two that open like a door, and the two that open like a blind
    for (let i = 0; i < N; i++) {
      const cs = to0[i * 4], sn = to0[i * 4 + 1], u = ((x * cs + y * sn - to0[i * 4 + 2]) >> 12) * 2, v = ((y * cs - x * sn - to0[i * 4 + 3]) >> 12) * 2;
      const a = across[i][u], b = across[i][u + 1], c = down[i][v], d = down[i][v + 1];
      if (i & 1) r += a * c - b * d, m += a * d + b * c;
      else p += a * c - b * d, q += a * d + b * c;
    }
    p >>= 12, q >>= 12, r >>= 12, m >>= 12;
    for (const [cx, cy, out, back, one, all] of fronts) { // while a front passes, the light of these two comes a whole wave later, and is where it was when it has gone
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d >= out || d <= back) continue;
      const u = (((out - d) * one) >> 8) * all >> 12, f = (((u * u) >> 12) * (12288 - 2 * u)) >> 12, more = 4096 + (((f * (4096 - f)) >> 10) * KICK >> 12);
      const sn = sine(f * 16) >> 2, cs = sine(f * 16 + 16384) >> 2, w = clip(r, -30000, 30000), v = clip(m, -30000, 30000);
      r = (((w * cs - v * sn) >> 12) * more) >> 12, m = (((w * sn + v * cs) >> 12) * more) >> 12;
      p = (clip(p, -60000, 60000) * more) >> 12, q = (clip(q, -60000, 60000) * more) >> 12;
    }
    const re = clip(p + r, -30000, 30000), im = clip(q + m, -30000, 30000);
    const v = ink[min(2047, (re * re + im * im) >> 16)];
    display.setPixel(x, y, v & 255, (v >> 8) & 255, (v >> 16) & 255);
  }
}
