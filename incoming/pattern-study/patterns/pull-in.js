// ===== Patternflow pattern =====
// Title:   Pull-In
// Family:  pull-in
// Idea:    Violet light stands in from the left and lives on the even rows of
//          LEDs. Green stands in from the right and lives on the odd ones. So
//          where they meet they do not stop: each goes on between the teeth of
//          the other. They draw each other while they fill with charge, and
//          their own stiffness holds them off. Past a point it cannot. In one
//          place the edges leap across the dark and lock, burning white. That
//          runs up and down the seam from there, two bright ends going apart,
//          and behind them it has used up what it had. The light goes down to
//          almost nothing, the two let go, and the dark between them opens
//          again while they fill.
//          (Two charged plates on springs hold apart until they have come about
//          a third of the way, and then nothing holds them. Whoever makes very
//          small switches calls it pull-in. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 817, sheet 819
// Round:   819
// ===============================
// @matrix 64x128
// @knobs Near=0..1, Loose=0..4, Folds=0..1, Charge=-1..1
// Buttons: K4 tap strikes. In the frame it is pressed the two sides set off toward each other near the middle, and where they meet it burns and runs out from there
//
// Knob 1: Near. How near the two sides hang. It opens at the bottom, with the dark wide open between them and one long leap every few seconds. On the way up they come in from both edges and go on past each other, until the tips of each stand near the far edge. Then there is nothing to leap across and what runs is bars of light, up and down through the weave
// Knob 2: Loose. How much every row goes its own way. Down here each side is one straight sheet, and it goes over nearly all at once. It opens in the middle, where the edges wind. Up here the rows come loose and stand out like hair
// Knob 3: Folds. How deep the seam is folded. It opens with none. On the way up the two edges grow long points that stand in each other's bays, and the fire has to go round every one of them
// Knob 4: Charge. How far back from its tip a tooth is lit. Down here only the tips are, two dotted lines in the dark. On the way up the light goes back to the edge of the panel, and up there both sides are solid
//
const W = 64, H = 128, ALL = 65536; // lengths go 1024 to an LED, so this is the width of the panel
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [0, 0, 0, -1], SPAN = [131072, 32768, 131072, 65536]; // where the four knobs start, and what takes each from there to 131072
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const NEAR = [17920, 32256, 51200]; // where each side hangs with K1 down, in the middle and up
const FULL = [116000, 76000, 64000]; // and how much charge it takes then, 65536 to one
const WIND = [13312, 6144]; // how far the seam winds
const BOW = 6144; // and how far the two lean toward one another, in turns along it
const EVEN = [4096, 4096, 2700]; // how much of that is left with K1 down, in the middle and up, 4096 to all. Far inside each other they stand straighter, or they would run into the far edge
const BENT = [0, 4096, 6144]; // how much of that there is with K2 down, in the middle and up, 4096 to all
const PHASE = [[313, 2399], [866, -3860], [595, -3234]]; // of each of these three bends: how much of a turn to a row and to a second, 65536 to a turn
const FOLD = [[24576, 2490, 2900], [6144, 4170, -2300]]; // the folds K3 puts in it: how far they go, and the same two
const WIDE = 1800; // and how close together they are with K3 down, 4096 to what they are with it up
const SLID = [-80, -48, 56, 80]; // how many rows the whole seam slides along while a knob is turned over its range, and all that goes on in it with it
const RUSH = 2560; // and no more than this, 131072 to a row, 1024 to a second. So four hands at once do not make it race
const LATE = 9000; // how much later the right side takes them, so that the gap is not the same all along
const START = 290; // how full they are when it is switched on, 320 to all, and one less for every row from where they will touch first
const SPRING = 14; // what brings a row back to where it hangs
const TIE = [8000, 1300]; // how hard the rows of a side hold on to one another with K2 down and from its middle up
const STIFF = [102, 45]; // the left is stiffer, 64 to that
const DRAG = 333; // what slows them
const SQUEEZE = 12000; // and how much more when they close on one another, as the air between two plates does
const TOP = 150000; // nothing goes faster than this, 256 times 1024 to an LED in a step
const PULL = [3000, 10900]; // how hard each side is drawn by one of charge where the two touch
const REACH = 64; // how far apart that is down to a quarter, sixteen to an LED
const FEED = [34, 36, 80]; // how fast they fill where nothing burns, with K1 down, in the middle and up, 16384 to all of it in a step
const EBB = [800, 2100, 80]; // and how unevenly along the seam: how much of a turn to a row and to a second, and how much, 128 to all
const DRAIN = [130, 150, 340]; // how fast a fire uses it up
const STRIKE = 62000; // the charge at which a row burns by itself
const OWN = 11; // how much less it takes when it burns already
const NEXT = 6; // and when its neighbour does
const WARM = 400; // if that one burns at least this much, 4096 to all
const TOUCH = 1000; // what a row burns at in the step the two touch
const ROOM = 24; // if nothing burns within so many rows. So where a long stretch closes at once it still starts in one place and runs
const CATCH = 6; // how fast a fire comes, 256 to all at once
const COOL = 5; // and how fast it goes
const SPARK = [[64, 48, 10], [96, 64, 12]]; // where the two stand deep in each other one row goes by itself every so many steps, and up to so many more
const HIT = 140; // how many steps a strike lasts. It goes out from where it starts, up and down
const EACH = 4; // a row every so many
const RING = 6; // and it takes so many rows to either side with it
const HITS = [500, 1250]; // how hard it drives each side
const STRAY = [0, 1700, 7500]; // how far the teeth stand out of line with K2 down, in the middle and up
const STIR = 6554; // how fast they change places, 65536 to a turn a second
const BACK = [8, 20, 36, 170, 930]; // how far behind the tip the light has gone down to a third with K4 down, a quarter of the way up and so on, four to an LED
const SIT = [[0, 2600, 2900, 1700, 1100], [9000, 4200, 1900, 1500, 1100]]; // how bright that light is at the tip, and how bright the short glow on top of it, 1024 to one of the steps in INK
const BASE = [0, 30, 70, 700, 2000]; // what is there without any charge
const BURN = [1800, 6000, 11000, 10000, 8500]; // what a fire puts on top of it where the two stand between each other
const INTO = [6, 500, 130, 85]; // a fire starts at the tip of a tooth and goes in along it, and when it goes out it goes out all along it: how far in at full, 4096 to one, how much of that an LED takes, and how much it gets in a step with K3 down and up
const CLOSE = [128, 2200]; // when the two come near each other their tips light up before anything burns: how near that is down to half, 16 to an LED, and how much. Once they are past each other it goes down an eighth as fast, so it is still there when the fire comes
const SHADE = [0, 2600]; // how much of its light each side loses between the other, 4096 to all, once it is thirty-two LEDs in. The green loses more, or the two would mix to grey
const LEAST = [400, 800, 1000, 2300, 3300]; // what a tip shows when its charge is all gone, 4096 to what it shows when it is full
const EVERY = 40503; // from one row to the next, 65536 to a turn: with this no two rows near one another stand out alike, and they are spread evenly
const INK = [[[0, 0, 0], [46, 6, 70], [136, 40, 214], [208, 136, 255], [250, 240, 255]], [[0, 0, 0], [24, 42, 0], [112, 154, 0], [208, 236, 70], [252, 255, 226]]]; // violet and green, from dark to what burns

export function setup(params) {
  const rows = () => new Int32Array(H);
  const s = params.st = {
    k: new Int32Array(4), on: 0, part: 0, left: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    a: [rows(), rows()], v: [rows(), rows()], rest: [rows(), rows()], // the two sides: where each row of them ends, how fast it goes, and where it would hang
    q: rows(), f: rows(), in: rows(), gap: rows().fill(ALL), feed: rows(), b: rows(), // of each row the charge, how hard it burns and how far in from the tip, how far apart the two are, and how fast it fills
    ph: new Int32Array(6), own: 0, slid: 0, tie: 0, drain: 0, full: 0, hit: 0, at: 0, wait: 200,
    sit: new Int32Array(261), was: -1, ink: [new Uint32Array(256), new Uint32Array(256)],
  };
  for (let i = 0; i < 6; i++) s.ph[i] = deal(s, 65536) << 10;
  s.own = deal(s, 65536) << 10;
  s.at = 52 + deal(s, 24), s.ph[2] = ((16384 - PHASE[2][0] * s.at) & 65535) << 10; // they lean nearest to one another there
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) s.ink[z][i] = tone(z, i);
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
function way(v, k) { // what a knob says, between what it says down, in the middle and up
  return k < 65536 ? v[0] + (((v[1] - v[0]) * (k >> 4)) >> 12) : v[1] + (((v[2] - v[1]) * ((k - 65536) >> 4)) >> 12);
}
function early(k) { // the first clicks up from the bottom count for more
  const g = k >> 5;
  return (g * (8192 - g)) >> 7;
}
function soon(k) { // the first clicks away from the middle count for more
  const g = (k - 65536) >> 4;
  return 65536 + ((g * (12288 - mag(g))) >> 9);
}
function five(v, k) { // the same with five places
  const i = min(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
function tone(z, i) {
  const f = i * 4, j = min(3, div(f, 255)), g = f - j * 255;
  let all = 0;
  for (let c = 0; c < 3; c++) all |= (INK[z][j][c] + div((INK[z][j + 1][c] - INK[z][j][c]) * g, 255)) << (8 * c);
  return all;
}

function slide(s, by) { // the seam goes along, and every row hands what it is doing to the next on its own side. The folds go half as far
  for (let i = 0; i < 3; i++) s.ph[i] = (s.ph[i] + ((PHASE[i][0] * by) >> 7)) & 0x3ffffff;
  s.ph[3] = (s.ph[3] + ((EBB[0] * by) >> 7)) & 0x3ffffff;
  for (let i = 0; i < 2; i++) s.ph[4 + i] = (s.ph[4 + i] + ((FOLD[i][1] * by) >> 8)) & 0x3ffffff;
  s.slid += by;
  const n = (s.slid >> 18) * 2;
  if (!n) return;
  s.slid -= n << 17, s.at -= n;
  for (let z = 0; z < 2; z++) for (let y = 0; y < H; y++) s.a[z][y] -= s.rest[z][y];
  for (const r of [s.a[0], s.a[1], s.v[0], s.v[1], s.q, s.f, s.in, s.gap]) {
    s.b.set(r);
    for (let y = 0; y < H; y++) r[y] = s.b[H - 1 - mag(H - 1 - mag(y + n))];
  }
  for (let z = 0; z < 2; z++) for (let y = 0; y < H; y++) s.a[z][y] += s.rest[z][y];
}

function hang(s, first) { // where the two would hang if nothing pulled. When that moves it takes them along, so a knob has moved every row in the frame it is turned
  const bent = way(BENT, soon(s.k[1])), even = max(0, 4096 - bent), near = way(NEAR, s.k[0]) + ((even * 3) >> 1), fold = early(s.k[2]) >> 5, tight = WIDE + (((4096 - WIDE) * (s.k[2] >> 5)) >> 12), feed = way(FEED, s.k[0]), leans = (bent * way(EVEN, s.k[0])) >> 12;
  s.drain = way(DRAIN, s.k[0]);
  for (let y = 0; y < H; y++) {
    const [p, q, r] = PHASE.map((w, i) => sine((s.ph[i] >> 10) + w[0] * y));
    const wind = (WIND[0] * p + WIND[1] * q) >> 14, bow = (BOW * r) >> 14;
    s.feed[y] = feed + ((feed * EBB[2] * sine((s.ph[3] >> 10) + EBB[0] * y)) >> 21);
    for (let z = 0; z < 2; z++) {
      let crease = 0;
      for (let i = 0; i < 2; i++) crease += (FOLD[i][0] * sine((s.ph[4 + i] >> 10) + ((FOLD[i][1] * (y - 64) * tight) >> 12) - z * LATE)) >> 14;
      if (z) crease = -crease;
      const lean = bow + (z ? -wind : wind), to = near + ((lean * leans) >> 12) + ((crease * fold) >> 12);
      s.a[z][y] = clip(first ? to : s.a[z][y] + to - s.rest[z][y], 0, ALL);
      s.rest[z][y] = to;
    }
  }
  s.tie = TIE[1] + (((TIE[0] - TIE[1]) * even) >> 12);
  s.full = way(FULL, s.k[0]) + even * 4;
}

function alone(f, y) { // nothing burns near here
  for (let i = max(0, y - ROOM); i <= min(H - 1, y + ROOM); i++) if (f[i]) return false;
  return true;
}

function step(s) { // 256 to a second
  const { q, f, gap } = s, gone = s.hit ? div(HIT - s.hit, EACH) : -H; // how far a strike has got
  for (let y = 0; y < H; y++) {
    const g = ALL - s.a[0][y] - s.a[1][y];
    if (g <= 0 && gap[y] > 0 && q[y] > 20000 && alone(f, y)) f[y] = TOUCH;
    gap[y] = g;
  }
  for (let z = 0; z < 2; z++) {
    const at = s.a[z], v = s.v[z], rest = s.rest[z], tie = (s.tie * STIFF[z]) >> 6;
    let up = at[0] - rest[0];
    for (let y = 0; y < H; y++) {
      const off = at[y] - rest[y], down = y < H - 1 ? at[y + 1] - rest[y + 1] : off, c = q[y] >> 4, far = div(4096 * REACH, REACH + (max(0, gap[y]) >> 6));
      const slow = DRAG + (v[y] > 0 ? (SQUEEZE * far) >> 12 : 0);
      let go = ((((((c * c) >> 12) * ((far * far) >> 12)) >> 12) * PULL[z]) >> 12) + ((-off * SPRING) >> 8) + ((((up + down - 2 * off) >> 3) * tie) >> 5) - (((v[y] >> 4) * slow) >> 12);
      const hurt = RING - mag(mag(y - s.at) - gone);
      if (hurt > 0) go += hurt * HITS[z];
      v[y] = clip(v[y] + go, -TOP, TOP);
      up = off;
      const to = at[y] + (v[y] >> 8);
      at[y] = clip(to, 0, ALL);
      if (at[y] !== to) v[y] = 0;
    }
  }
  if (!--s.wait) {
    const y = deal(s, H);
    s.wait = way(SPARK[0], s.k[0]) + deal(s, way(SPARK[1], s.k[0]));
    if (gap[y] < -8192 && q[y] > (s.full >> 2) * 3) f[y] = max(f[y], 600);
  }
  const runs = INTO[2] + (((INTO[3] - INTO[2]) * (s.k[2] >> 5)) >> 12);
  let above = 0;
  for (let y = 0; y < H; y++) {
    const had = f[y], heat = max(above, y < H - 1 ? f[y + 1] : 0), to = gap[y] < 0 && (had || heat > WARM) && q[y] + max(had * OWN, heat > WARM ? heat * NEXT : 0) > STRIKE ? 4096 : 0, hurt = RING - mag(mag(y - s.at) - gone);
    above = had;
    f[y] = had + (((to - had) * (to ? CATCH : COOL)) >> 8);
    s.in[y] = f[y] < 64 ? 0 : max(s.in[y], min(s.in[y] + runs, ((f[y] * f[y]) >> 12) * INTO[0]));
    if (hurt > 0) {
      q[y] += max(0, ((100000 - q[y]) * hurt) >> 6);
      if (gap[y] < 0) f[y] = max(f[y], hurt * 150);
    }
    q[y] += ((had > WARM ? 0 : (s.full - q[y]) * s.feed[y]) - ((q[y] * (f[y] >> 2)) >> 10) * s.drain) >> 14;
  }
  if (s.hit) s.hit--;
}

function turn(s, t) {
  for (let i = 0; i < 3; i++) s.ph[i] = (s.ph[i] + PHASE[i][1] * t) & 0x3ffffff;
  s.ph[3] = (s.ph[3] + EBB[1] * t) & 0x3ffffff;
  for (let i = 0; i < 2; i++) s.ph[4 + i] = (s.ph[4 + i] + FOLD[i][2] * t) & 0x3ffffff;
  s.own = (s.own + STIR * t) & 0x3ffffff;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  let by = 0;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (!d) continue;
    const went = !s.on || mag(d) < 128 ? d : div(d * t, t + GLIDE);
    s.k[i] += went, by += went * SLID[i];
  }
  if (!s.on) {
    hang(s, true);
    for (let y = 0; y < H; y++) s.q[y] = div((s.full >> 6) * (START - mag(y - s.at)), 5);
  }
  if (s.on && by) slide(s, clip(by, -RUSH * t, RUSH * t));
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[3]) s.hit = HIT, s.at = 56 + deal(s, 17);
  turn(s, t), hang(s, false);
  s.left += t;
  while (s.left >= 4) s.left -= 4, step(s);
}

export function draw(display, params) {
  const s = params.st, { q, f, sit, ink, b } = s, k4 = s.k[3];
  if (k4 !== s.was) {
    s.was = k4;
    const back = five(BACK, k4);
    for (let i = 0, e = five(SIT[0], k4) * 256, p = five(SIT[1], k4) * 256; i < 261; i++) sit[i] = (e + p) >> 8, e -= div(e, back), p -= div(p, 10);
  }
  const base = five(BASE, k4), least = five(LEAST, k4), burns = five(BURN, k4), stray = way(STRAY, soon(s.k[1])), part = s.slid >> 6; // and how far it has slid from one row to the next of the same side
  for (let y = 0; y < H; y++) { // how long each tooth is. Most keep close to the edge they stand in and a few go far
    const own = 2 * sine((s.own >> 10) + y * EVERY);
    const a = s.a[y & 1], r = s.rest[y & 1], n = y < H - 2 ? y + 2 : y;
    b[y] = clip(a[y] + (((a[n] - r[n] - a[y] + r[y]) * part) >> 12) + (((stray >> 2) * ((own * mag(own)) >> 15)) >> 11), 0, ALL);
  }
  for (let y = 0; y < H; y++) {
    const z = y & 1, long = b[y], meets = max(y ? b[y - 1] : 0, y < H - 1 ? b[y + 1] : 0), n = y < H - 2 ? y + 2 : y, full = q[y] + (((q[n] - q[y]) * part) >> 12), mine = (f[y] * f[y]) >> 12, fire = mine + (((((f[n] * f[n]) >> 12) - mine) * part) >> 12), into = s.in[y] + (((s.in[n] - s.in[y]) * part) >> 12);
    const has = min(4480, div(full * 17, s.full >> 8)), tip = least + (((4096 - least) * has) >> 12), glows = (div(CLOSE[1] * CLOSE[0], CLOSE[0] + (s.gap[y] > 0 ? s.gap[y] >> 6 : -s.gap[y] >> 9)) * tip) >> 12, hot = (((min(4096, fire) * ((has * has) >> 12)) >> 12) * burns) >> 12, deep = clip(-s.gap[y] >> 3, 0, 4096);
    for (let x = 0; x < W; x++) {
      const at = z ? W - 1 - x : x, left = long - at * 1024, c = min(1024, left);
      if (c <= 0) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const by = clip(meets - (W - 1 - at) * 1024, 0, 1024), glow = base + ((tip * sit[min(260, left >> 8)]) >> 12) + max(0, glows - (left >> 2)), dark = (((by * min(4096, left)) >> 12) * deep) >> 12;
      const v = ink[z][min(255, (((glow * (4096 - ((SHADE[z] * dark) >> 10))) >> 12) + ((((clip(into - ((left * INTO[1]) >> 10), 0, 4096) * hot) >> 12) * by) >> 10)) >> 4)];
      display.setPixel(x, y, ((v & 255) * c) >> 10, (((v >> 8) & 255) * c) >> 10, (((v >> 16) & 255) * c) >> 10);
    }
  }
}
