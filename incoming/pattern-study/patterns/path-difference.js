// ===== Patternflow pattern =====
// Title:   Path Difference
// Family:  path-difference
// Idea:    Four sheets of light from one lamp. Two stand, two lie across them,
//          and each is let through an opening with straight sides. By itself a
//          sheet is deep violet, a little brighter along its edges. Where two
//          lie over one another the light is not simply more. They have come
//          different ways, so in one place their waves arrive in step and burn
//          ice blue, four times as bright as one of them, and a little farther
//          on they arrive half a wave apart and nothing is left. It is black
//          there with two lights on it. One way keeps getting longer, so the
//          bright and the black run through the four places where they cross,
//          while the sheets only rock a little. Every few seconds one of them
//          closes to a slit and opens anew, broader or narrower, and its lines
//          are laid another way.
//          (Two waves add before the eye squares them, so two equal lights make
//          anything from none to four. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 819, sheet 821
// Round:   821
// ===============================
// @matrix 64x128
// @knobs Far=0..1, Wide=0..4, Lean=-1..1, Bow=0..1
// Buttons: K1 tap shakes the light. From the frame it is pressed a round front runs out from near the middle, and where it has passed the bright lines are black and the black ones bright. They stay so until the next tap
//
// Knob 1: Far. How far the light has come from the openings. It opens at the bottom, where the sheets have hard sides. On the way up the threads in them grow broad, the sides go, and the four run together into slow glowing pools
// Knob 2: Wide. How wide the openings are. Down here they are slits, and there are four lines in the dark with a spark where they cross. It opens in the middle. Up here the sheets are broader than the panel is, and all four lie over one another
// Knob 3: Lean. How far the sheets lean against one another. Down here they do not, and the whole of a crossing goes bright and black at once. It opens in the middle with two or three broad lines in each. On the way up they turn toward each other and the lines grow finer and more, until the sheets lie long and slanting on one another with thin lines all the way down
// Knob 4: Bow. How far the light is bent on its way. It opens near the bottom, where the sheets are all but straight. On the way up they bow, each to its own side, and the lines in them bow along, until they sweep over the panel in great arcs
//
const W = 64, H = 128, N = 4, LED = 256, SLOW = 1024; // lengths go 256 to an LED, and what drifts is kept 1024 times as fine, so that a second's worth of it is a second's worth of 1024ths
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [0, 0, -1, 0], SPAN = [131072, 32768, 65536, 131072]; // where the four knobs start, and what takes each from there to 131072
const GLIDE = 136; // the picture goes from one click of a knob to the next. It sets off in the frame the knob moves and gets there in this long, 1024 to a second, at one speed all the way, so a hand that goes on turning meets no steps
const OPENS = 3300, FIRST = [1700, 900, 1300, 500]; // how long a sheet takes to open, and to close, 1024 to a second, and how far each has come when it is switched on
const NEXT = [5400, 2600]; // how long until the next one closes, and up to how much longer. They go in turn, so there are always three at least
const TURN = [0, 2, 1, 3]; // in this order
const PLACE = [[-18, 4], [-28, 4], [20, 20], [27, -4]]; // where the middle of each lies, across it and along it from the middle of the panel, in LEDs
const STRAY = [4, 14]; // and how far from there, either way, half of this
const SIDE = [[13, 80], [10, 56], [7, 74], [12, 52]], MORE = [[7, 10], [8, 10], [5, 10], [9, 10]]; // from the middle of each to its sides, across it and along it: a broad one that stands, one that lies, a narrow one that stands and another that lies. And up to how much more
const TILT = 300; // how far each is turned from the other of its two, 65536 to a turn. The two that stand lean nearly alike, and so do the two that lie, so that they never touch and no more than two sheets meet
const ROCK = [4600, 3900], BEAT = [930, 690]; // and the two together rock from side to side, so far and so fast
const ACROSS = 880, ALONG = 576; // the places across a sheet and along it that are kept, four to an LED, enough for the panel from corner to corner and for the bow
const DRIFT = [18, 130]; // how fast they go, across and along, 256 to an LED and a second
const FINE = [440, 320]; // how broad the threads in them are, 256 to an LED
const LEAN = [500, 900]; // how far a sheet leans to one side at least, and up to how much more, 1024 to one. Two that lie across one another have lines between them in both their ways at once
const SWAY = 52; // and how fast that goes on changing
const RATE = [15500, 8000]; // how fast the way of each gets longer or shorter, 65536 to a wave and to a second
const LINES = [0, 1900, 2900, 4600, 7000]; // how much of a wave there is to an LED with a lean of one, for K3 down, a quarter of the way up and so on
const CROSS = [-1500, -700, 0, 2600, 5200]; // how far the two that stand are turned one way and the two that lie the other, for K3, 65536 to a turn. The more they lean against one another the finer the lines
const CALM = [1024, 1024, 1024, 640, 360]; // and how much of the rocking is left then, 1024 to all of it, so that they stay leaning
const RING = 16; // and how much more to every LED from the middle, so that no line is quite straight
const BOW = [0, 310, 540, 730, 900]; // how far the sheets bow, K4, 65536 to an LED aside for one LED along
const FAR = [1024, 2900, 4900, 6900, 9000]; // how many times broader the threads are, K1, 1024 to one
const SHIFT = [0, 1100, 1700, 2000, 2200]; // how far the sheets have gone toward the middle then, 4096 to all the way
const SHINE = [4096, 4100, 4200, 4400, 4700]; // and how much more light there is, 4096 to one
const SHORT = [72, 420, 1024, 1024, 1024], LONG = [1600, 1300, 1024, 1024, 1024]; // how wide an opening is, and how long, K2, 1024 to one
const WHOLE = [46, 76], FILL = [0, 0, 0, 2048, 4096]; // and how much of the way they have gone to this far from the middle then, across and along, in LEDs, 4096 to all of it. Along it is past the panel, and across it leaves some dark beside them. Half of that is squared, so they set off at half the pace and gather it
const GAIN = [6200, 5000, 4096, 3600, 3000]; // and how much light goes through then
const KEEP = [[1024, 920, 840, 770, 700], [1024, 1024, 900, 740, 560]]; // how close the lines are then, for K1 and for K2, 1024 to one. They widen with the sheets, and the bow goes with them
const PUSH = [110000, 90000, 50000, 60000]; // how much of a wave each way gets longer while a knob is turned over its range. So every line sets off in the frame it is turned
const LIT = 3000; // and how far from its middle it is brightest, one way or the other, 4096 to its side
const FALL = 1300; // how much darker it is as far from there as its side is from its middle, 4096 to black
const RUSH = 24; // and no faster than this, 65536 to a wave, 1024 to a second, so that four hands at once do not make them race
const FRONTS = 4, RUN = 90, GONE = 136, FRONT = 46, KICK = 900; // as many taps at once, how many LEDs a front goes in a second and how far before it has left the panel, how broad it is, and how much light it carries, 4096 to what is there
const REACH = 512, SOFT = 256; // how far in from a side the threads are kept, 64 to one of their breadth, and how far before an LED is too big to show them
const BLUR = 96; // the lamp is no point, so they are down to a third this far in, 64 to one of their breadth
const INK = [[0, 0, 0], [22, 0, 44], [66, 10, 120], [60, 84, 200], [90, 196, 230], [196, 240, 240], [244, 252, 255]]; // from no light to all of it

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), rock: [0, 0], on: 0, part: 0, wait: 5600, turn: 0, side: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    g: Array.from({ length: N }, () => new Int32Array(16)), // of each sheet: how old, and how long since it began to close, where it is, across and along, from there to its sides, how fast it goes, its threads, its lean and how that changes, its way and how that changes, where it is brightest, how it is turned and to which side it bows
    hits: new Int32Array(FRONTS), at: new Int32Array(FRONTS * 2),
    c: new Int16Array(REACH + 2), s: new Int16Array(REACH + 2), soft: new Int16Array(SOFT + 1), wave: new Int16Array(320), ink: new Uint32Array(1024),
    x: Array.from({ length: N }, () => new Int16Array(ACROSS * 2)), y: Array.from({ length: N }, () => new Int16Array(ALONG)), way: new Int32Array(N * 7), row: Array.from({ length: 4 }, () => new Int32Array(W)),
  };
  for (let i = 0; i < REACH; i++) { // the light beside a straight edge, without the half of it that is there anyway. Two fractions in how far in it is, 65536 to one
    const f = Math.floor(((4096000 + 59264 * i) * 65536) / (8192000 + 114688 * i + 3104 * i * i)), g = Math.floor((262144000 * 65536) / (524288000 + 16965632 * i + 223488 * i * i + 6670 * i * i * i));
    const a = sine(4 * i * i), b = sine(4 * i * i + 16384), k = fades(div(2048 * i * i, BLUR * BLUR));
    s.c[i] = ((((f * a - g * b) >> 15) * k) + 32768) >> 16, s.s[i] = ((((-f * b - g * a) >> 15) * k) + 32768) >> 16;
  }
  for (let i = 0; i < SOFT; i++) s.soft[i] = fades(div(11 * i * i, 40)) >> 1;
  for (let i = 0; i < 320; i++) s.wave[i] = sine(i * 256);
  for (let i = 0; i < 1024; i++) s.ink[i] = tone(i * 2);
  s.side = deal(s, 4);
  for (let i = 0; i < 2; i++) s.rock[i] = deal(s, 65536) * SLOW;
  for (let i = 0; i < N; i++) sheet(s, i), s.g[i][0] = FIRST[i];
}
function fades(x) { // e to the minus x, near enough. 2048 is one going in, and 32768 coming out
  let v = max(0, 32768 - x);
  for (let i = 0; i < 4; i++) v = (v * v) >> 15;
  return v;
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
  g[2] = ((s.side & (1 + (i & 1)) ? -PLACE[i][0] : PLACE[i][0]) * LED + deal(s, STRAY[0] * LED) - (STRAY[0] * LED) / 2) * SLOW;
  g[3] = ((s.side & (2 - (i & 1)) ? -PLACE[i][1] : PLACE[i][1]) * LED + deal(s, STRAY[1] * LED) - (STRAY[1] * LED) / 2) * SLOW;
  g[4] = SIDE[i][0] * LED + deal(s, MORE[i][0] * LED), g[5] = SIDE[i][1] * LED + deal(s, MORE[i][1] * LED);
  g[6] = deal(s, DRIFT[0] * 2) - DRIFT[0], g[7] = deal(s, DRIFT[1] * 2) - DRIFT[1];
  g[8] = FINE[0] + deal(s, FINE[1]);
  g[9] = (deal(s, 2) * 2 - 1) * (LEAN[0] + deal(s, LEAN[1])) * SLOW, g[10] = deal(s, SWAY * 2) - SWAY;
  g[11] = deal(s, 65536) * SLOW, g[12] = odd * (RATE[0] + deal(s, RATE[1]));
  g[13] = deal(s, LIT * 2) - LIT;
  g[14] = deal(s, TILT * 2) - TILT + (i & 1) * 16384, g[15] = deal(s, 2) * 2 - 1;
}

function side(s, o, n, start, c, from, r, fine, lean, ring, way, lit, gain) { // the light of one sheet across it or along it. All of it is this across times this along
  const one = div(4194304, fine), two = (one * one) >> 14, over = div(1048576, r + 1536);
  for (let i = 0; i <= n; i += 2) {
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
    if (!gain) { // along it there is only more light or less, and no wave
      o[i] = (re + im) >> 3;
      if (i) o[i - 1] = (o[i - 2] + o[i]) >> 1; // and halfway between two
      continue;
    }
    const z = at - from, near = z >> 4, dark = clip(((x * over) >> 8) - lit, -6144, 6144);
    const t = way + ((lean * z) >> 8) + ((ring * near * near) >> 8), e = (gain * max(1000, 4300 - (((dark * dark) >> 12) * FALL >> 12))) >> 12;
    const sn = s.wave[(t >> 8) & 255], cs = s.wave[((t >> 8) & 255) + 64];
    o[i * 2] = (((re * cs - im * sn) >> 14) * e) >> 14, o[i * 2 + 1] = (((re * sn + im * cs) >> 14) * e) >> 14;
    if (i) o[i * 2 - 2] = (o[i * 2 - 4] + o[i * 2]) >> 1, o[i * 2 - 1] = (o[i * 2 - 3] + o[i * 2 + 1]) >> 1;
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
  for (let h = 0; h < FRONTS; h++) if (s.hits[h] && (s.hits[h] += t) * RUN > GONE * 1024) { // what it did is there to stay
    s.hits[h] = 0;
    for (let i = 1; i < N; i += 2) s.g[i][11] = (s.g[i][11] + 32768 * SLOW) & 0x3ffffff;
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    let h = 0;
    while (h < FRONTS - 1 && s.hits[h]) h++;
    if (!s.hits[h]) { // its chance is its own, so that the sheets to come are those that would have come
      const seed = s.seed;
      s.seed = (seed ^ s.g[0][11]) >>> 0, s.hits[h] = 90 + t, s.at[h * 2] = 24 + deal(s, 16), s.at[h * 2 + 1] = 48 + deal(s, 32), s.seed = seed;
    }
  }
  if ((s.wait -= t) <= 0) {
    s.g[TURN[s.turn]][1] = 1, s.turn = (s.turn + 1) & 3, s.wait += NEXT[0] + deal(s, NEXT[1]);
  }
  for (let i = 0; i < 2; i++) s.rock[i] = (s.rock[i] + BEAT[i] * t) & 0x3ffffff;
  for (let i = 0; i < N; i++) {
    const g = s.g[i];
    g[0] = min(OPENS, g[0] + t);
    if (g[1] && (g[1] += t) > OPENS) sheet(s, i);
    g[2] += g[6] * t, g[3] += g[7] * t, g[9] += g[10] * t;
    g[11] = (g[11] + g[12] * t + (i & 1 ? push : -push) * SLOW) & 0x3ffffff;
  }
  const [k1, k2, k3, k4] = s.k, far = five(FAR, k1), shift = five(SHIFT, k1), short = five(SHORT, k2), long = five(LONG, k2), half = five(FILL, k2), fill = (half + ((half * half) >> 12)) >> 1, keep = (five(KEEP[0], k1) * five(KEEP[1], k2)) >> 10, lines = (five(LINES, k3) * keep) >> 10, bow = (five(BOW, k4) * keep) >> 10, cross = five(CROSS, k3), calm = five(CALM, k3);
  const gain = (((five(SHINE, k1) * five(GAIN, k2)) >> 12) * 2896) >> 12; // times the root of a half
  for (let i = 0; i < N; i++) {
    const g = s.g[i], a = div((g[0] - g[1] > 0 ? g[0] - g[1] : 0) * 4096, OPENS), open = (((a * a) >> 12) * (12288 - 2 * a)) >> 12, odd = g[15], turn = g[14] + (i & 1 ? -cross : cross) + ((((sine(s.rock[i & 1] >> 10) * ROCK[i & 1]) >> 14) * calm) >> 10);
    const x = g[2] >> 10, y = g[3] >> 10, fine = (g[8] * far) >> 10;
    let w = (g[4] * short) >> 10, h = (g[5] * long) >> 10;
    w += ((WHOLE[0] * LED - w) * fill) >> 12, h += ((WHOLE[1] * LED - h) * fill) >> 12, w = (w * open) >> 12;
    // Across and along the way it is turned. A place on the panel is so far along the one and so far along the other, 16384 to an LED
    const sn = sine(turn), cs = sine(turn + 16384), v0 = min(0, -sn * (W - 1)) + min(0, cs * (H - 1));
    const wide = mag(cs) * (W - 1) + mag(sn) * (H - 1), tall = mag(sn) * (W - 1) + mag(cs) * (H - 1), cx = ((W - 1) * cs + (H - 1) * sn) >> 7, cy = ((H - 1) * cs - (W - 1) * sn) >> 7; // and the middle of the panel
    const ex = cx + ((x * (4096 - shift)) >> 12), ey = cy + ((y * (4096 - shift)) >> 12), mid = ey * 64 - v0;
    const most = min(bent(max(mid, tall - mid), bow), (ACROSS - 4) * 4096 - wide); // the furthest a place on the panel is moved aside
    const u0 = min(0, cs * (W - 1)) + min(0, sn * (H - 1)) - (odd < 0 ? most : 0);
    s.way.set([cs, sn, u0, v0, mid, bow * odd, most], i * 7);
    side(s, s.x[i], ((wide + most) >> 12) + 1, u0 >> 6, ex, cx + x, w, fine, (lines * (g[9] >> 10)) >> 10, RING * odd, g[11] >> 10, g[13], gain);
    side(s, s.y[i], (tall >> 12) + 1, v0 >> 6, ey, 0, h, fine, 0, 0, 0, 0, 0);
  }
}
function bent(d, bow) { // how far a sheet has gone aside this far along from its middle, 16384 to an LED
  const z = clip(d >> 8, -9600, 9600);
  return (((z * z) >> 6) * bow) >> 8;
}

export function draw(display, params) {
  const { x: across, y: along, way, row, ink, hits, at } = params.st, fronts = [];
  for (let h = 0; h < FRONTS; h++) {
    if (!hits[h]) continue;
    const far = (hits[h] * RUN) >> 6, near = max(0, far - FRONT * 16), out = (far * far) >> 8, back = (near * near) >> 8; // from its front to its back, squared
    fronts.push([at[h * 2], at[h * 2 + 1], out, back, div(1048576, out - back + 1), min(4096, far * 18)]);
  }
  for (let y = 0; y < H; y++) {
    for (let i = 0; i < 4; i++) row[i].fill(0);
    for (let i = 0; i < N; i++) { // the two that stand go in the first two, and the two that lie in the others
      const g = way.subarray(i * 7, i * 7 + 7), bow = mag(g[5]), a = across[i], b = along[i], re = row[(i & 1) * 2], im = row[(i & 1) * 2 + 1];
      let u = y * g[1] - g[2], v = y * g[0] - g[3], aside = min(bent(v - g[4], bow), g[6]);
      for (let x = 0; x < W; ) {
        const next = min(bent(v - g[1] * 8 - g[4], bow), g[6]), step = (next - aside) >> 3; // eight LEDs at a time go aside as if the bow were straight
        let o = g[5] < 0 ? -aside : aside;
        for (const end = x + 8; x < end; x++) {
          const j = ((u + o) >> 12) * 2, k = b[v >> 12];
          re[x] += a[j] * k, im[x] += a[j + 1] * k;
          u += g[0], v -= g[1], o += g[5] < 0 ? -step : step;
        }
        aside = next;
      }
    }
    for (let x = 0; x < W; x++) {
      let p = row[0][x] >> 12, q = row[1][x] >> 12, r = row[2][x] >> 12, m = row[3][x] >> 12;
      for (const [cx, cy, out, back, one, all] of fronts) { // where a front passes, the light of the two that lie is turned by half a wave. So what was bright goes black and what was black goes bright. It is turned the way that leads through bright and never through black, or a place halfway between would go out for a moment and come on again
        const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d >= out) continue;
        if (d <= back) {
          r = -r, m = -m;
          continue;
        }
        const u = (((out - d) * one) >> 8) * all >> 12, f = (((u * u) >> 12) * (12288 - 2 * u)) >> 12, more = 4096 + (((f * (4096 - f)) >> 10) * KICK >> 12);
        const cs = sine(f * 8 + 16384) >> 2, w = clip(r, -30000, 30000), v = clip(m, -30000, 30000), ahead = (clip(p, -60000, 60000) >> 3) * (v >> 3) > (clip(q, -60000, 60000) >> 3) * (w >> 3), sn = ahead ? -(sine(f * 8) >> 2) : sine(f * 8) >> 2;
        r = (((w * cs - v * sn) >> 12) * more) >> 12, m = (((w * sn + v * cs) >> 12) * more) >> 12;
        p = (clip(p, -60000, 60000) * more) >> 12, q = (clip(q, -60000, 60000) * more) >> 12;
      }
      const re = clip(p + r, -30000, 30000), im = clip(q + m, -30000, 30000);
      const v = ink[min(1023, (re * re + im * im) >> 17)];
      display.setPixel(x, y, v & 255, (v >> 8) & 255, (v >> 16) & 255);
    }
  }
}
