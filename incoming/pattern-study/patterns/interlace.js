// ===== Patternflow pattern =====
// Title:   Interlace
// Family:  interlace
// Idea:    A television used to draw the even lines of a picture first and the
//          odd ones after, a sixtieth of a second later. Here the odd lines
//          are most of a second late. Both carry the same picture, a few
//          large bent edges that swing across each other, and there are only
//          three inks: violet on the one set of lines, vermilion on the
//          other, cream where the shape is. Where the two pictures agree the
//          lines close to one ground. Where an edge has moved on and its late
//          copy has not, one set of lines is bare and the eye mixes what is
//          left with the cream, lilac on the side it goes to and apricot on
//          the side it comes from. So the colours are only there while
//          something moves, broad where it goes fast, and where an edge
//          stands still and turns back they shut to nothing. Near the bottom
//          the lines are thicker, and there one can see how it is done.
//          (Interlaced scan, and what Hans Munker saw in striped colours,
//          1970. The edges hang on seven pendulums that are tied to each
//          other. From memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 834, sheet 836
// Round:   836
// ===============================
// @matrix 64x128
// @knobs Late=-1..1, Line=1..5, Cross=-1..1, Edges=-1..1
// Buttons: K3 tap throws the two pictures apart.

const W = 64, H = 128, N = 7, TICK = 16, KEPT = 192; // how many edges there are, how many milliseconds a pendulum is carried on at once, and how many of those are kept
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const mul = (a, b, n) => floor((a * b) / 2 ** n); // what a 64 bit product holds, shifted down
const LOW = [-1, 1, -1, -1], HIGH = [1, 5, 1, 1];
const INK = [[92, 0, 255], [255, 74, 0], [255, 234, 202]]; // the lines of now, the lines of a while ago, and the shape on both
const LATE = [600, 300]; // how many milliseconds the one picture is behind the other: 900 in the middle of K1, and 2400 at its top
const PULL = [1100, 960, 1240, 1030, 1170, 900, 1130], TIE = 1250; // how hard a pendulum is pulled back, each a little different, and how hard by its neighbours, 2^24 to a full turn in a tick, twice
const WALL = [5400000, 26000], KEEP = [330000, 40]; // where a pendulum is held back before it goes over, 2^24 to a full turn, and how hard. And how much all of them swing together, and how soon they are back to that
const MID = [-1500, 3200, 6200, -6600, 1200, -4200, 8200], SWAY = [11500, 12800, 9800, 10600, 12600, 11800, 9000]; // where an edge hangs and how far it swings from there, 16384 from the middle to the rim
const SIDE = 1200, LEAN = [-900, 11800, -9600, 5200, -14600, 15400, -5600], TIP = [2900, -2600, 2400, 3100, -2800, 2500, -3000]; // how far all edges lean, and how much more each does at the top of K3, and how far another pendulum tips it, 65536 to a full turn
const BEND = [520, -1000, -1250, 1100, 900, -1150, 1250]; // how much an edge is bent, 65536 to a circle one LED wide
const PACE = [37000, 53000, 61000, 43000, 71000, 47000, 59000], ROLL = 2600; // how fast an edge rolls to and fro, 2^32 to a round in a millisecond, and how far, 65536 to a full turn
const MANY = 845; // how many edges K4 lets in, 256 to one, from its middle to its top
const KICK = 2560, PUSH = 190, SOON = [42, 62], REST = 1500; // how far a tap throws each picture, 256 to an LED, for how many milliseconds, how soon it is there and how soon it is back, and how long until it has all its strength again

export function setup(params) {
  const s = params.st = {
    at: new Int32Array(4), on: 0, part: 0, tick: 0, head: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    p: new Int32Array(N), v: new Int32Array(N), ph: new Uint32Array(N), past: new Int16Array(KEPT * N),
    way: new Int32Array(N).fill(1), kick: 0, lead: 0, aim: 0, hold: 0, rest: REST,
    edge: new Int32Array(2 * N * 4), used: [0, 0], row: [new Int32Array(W), new Int32Array(W)],
  };
  for (let i = 0; i < N; i++) s.p[i] = (deal(s, 65536) - 32768) * 130, s.v[i] = (deal(s, 65536) - 32768) * 2, s.ph[i] = deal(s, 65536) * 65536;
  for (let n = 0; n < 1200; n++) swing(s);
}

function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return ((h >>> 16) * n) >>> 16;
}
function sine(p) { // 65536 to a full turn, 16384 to one
  const half = p & 32767, t = half > 16384 ? 32768 - half : half, u = (t * t) >> 14;
  const v = min((t * (25733 + ((u * (((u * 1191) >> 14) - 10539)) >> 14))) >> 14, 16384);
  return p & 32768 ? -v : v;
}

function swing(s) { // one tick of the pendulums
  const { p, v } = s;
  let all = 0;
  for (let i = 0; i < N; i++) { const f = v[i] >> 8; all += ((f * f) >> 1) + ((PULL[i] * (16384 - sine((p[i] >> 8) + 16384))) >> 9); }
  const more = clip((KEEP[0] - all) >> 8, -2000, 2000) * KEEP[1]; // what they lose to each other none of them loses for good
  for (let i = 0; i < N; i++) {
    const tie = mul(p[(i + N - 1) % N] + p[(i + 1) % N] - 2 * p[i], TIE, 24), wall = mul(max(abs(p[i]) - WALL[0], 0), WALL[1], 24);
    v[i] += tie - ((PULL[i] * sine(p[i] >> 8)) >> 14) + (p[i] < 0 ? wall : -wall) + mul(v[i], more, 24);
  }
  s.head = (s.head + 1) % KEPT;
  for (let i = 0; i < N; i++) p[i] = clip(p[i] + v[i], -8380000, 8380000), s.past[s.head * N + i] = p[i] >> 8;
}
function late(s) { const u = s.at[0] + 65536; return mul(u, LATE[0] + mul(u, LATE[1], 16), 16); } // how many milliseconds the one picture is behind the other
function then(s, i, ago) { // where a pendulum hung that many milliseconds ago
  const a = ago + TICK - s.tick, n = div(a, TICK), at = s.head - n + KEPT, x = s.past[(at % KEPT) * N + i];
  return x + div((s.past[((at - 1) % KEPT) * N + i] - x) * (a - n * TICK), TICK);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [], at = s.at;
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000;
  for (let i = 0; i < 4; i++) {
    const to = floor(clip(knob[i] ?? [0, 2, 0, 0.06][i], LOW[i], HIGH[i]) * 65536 + 0.5), d = to - at[i];
    at[i] = !s.on || abs(d) < 128 ? to : at[i] + div(d * ms, ms + 40);
  }
  s.on = 1;
  for (let i = 0; i < N; i++) s.ph[i] += PACE[i] * ms;
  for (s.tick += ms; s.tick >= TICK; s.tick -= TICK) swing(s);
  s.rest = min(s.rest + ms, REST);
  if (input && input.btnPressed && input.btnPressed[2]) {
    if (s.kick < 64) for (let i = 0; i < N; i++) s.way[i] = then(s, i, 0) < then(s, i, late(s)) ? -1 : 1; // on the way they are going
    s.aim = s.kick + div((KICK - s.kick) * s.rest, REST), s.hold = PUSH, s.rest = 0;
  }
  const to = s.hold > 0 ? s.aim : 0, soon = ms + SOON[s.hold > 0 ? 0 : 1], lead = to - s.lead;
  s.lead = abs(lead) < 8 ? to : s.lead + div(lead * ms, soon);
  const d = s.lead - s.kick;
  s.kick = abs(d) < 8 ? s.lead : s.kick + div(d * ms, soon), s.hold = max(s.hold - ms, 0);
}

function lay(s, k, ago) { // where the edges of one of the two pictures lie: which way they face, how far off the middle and how bent
  const cross = (s.at[2] + 65536) >> 3, count = mul(s.at[3] + 65536, MANY, 16);
  let n = 0;
  for (let i = 0; i < N; i++) {
    const on = i ? clip(((count - i * 256 + 256) * 5) >> 3, 0, 256) : 256; // one that is not let in yet waits outside
    if (!on) continue;
    const tip = (((TIP[i] * then(s, (i + 3) % N, ago)) >> 15) * (5000 + ((cross * 11384) >> 14))) >> 14;
    const a = SIDE + ((LEAN[i] * cross) >> 14) + tip + ((ROLL * sine((s.ph[i] >>> 16) - ((PACE[i] * ago) >> 16))) >> 14);
    const nx = sine(a + 16384), ny = sine(a), b = BEND[i], ax = abs(nx), ay = abs(ny), side = (ay + ax * 2) >> 1;
    const off = ((7000 + ((ay * 8200) >> 14)) * (MID[i] + ((SWAY[i] * then(s, i, ago) * 3) >> 16))) >> 14;
    const far = ((ax + ay * 2) >> 1) + (b < 0 ? mul((side * side) >> 8, -b, 17) : 0) + 400;
    const o = (k * N + n++) * 4;
    s.edge[o] = nx, s.edge[o + 1] = ny, s.edge[o + 2] = ((off * on - far * (256 - on)) >> 8) + (k ? -s.way[i] : s.way[i]) * s.kick, s.edge[o + 3] = b;
  }
  s.used[k] = n;
}
function cover(s, k, y) { // how much of each LED in this row lies in the shape, 256 to all of it. Where two edges overlap it turns over
  const row = s.row[k], X = -8064, Y = y * 256 - 16256;
  row.fill(0);
  for (let n = 0; n < s.used[k]; n++) {
    const o = (k * N + n) * 4, nx = s.edge[o], ny = s.edge[o + 1], b = s.edge[o + 3], t = (nx * Y - ny * X) >> 14;
    const e = mul((ny * ny) >> 14, b, 14); // the distance to the edge, 65536 to an LED, and how it grows from one LED to the next, and how that does
    let q = (((nx * X + ny * Y) >> 14) - s.edge[o + 2]) * 256 + mul(t * t, b, 17), d = nx * 4 - mul(ny, mul(t, b, 8), 14) + (e >> 1);
    for (let x = 0; x < W; x++, q += d, d += e) {
      const c = clip(128 - (q >> 8), 0, 256);
      if (c) row[x] += c - ((row[x] * c) >> 7);
    }
  }
  return row;
}
export function draw(display, params) {
  const s = params.st, wide = ((s.at[1] - 65536) * 7) >> 5;
  lay(s, 0, 0), lay(s, 1, late(s));
  for (let y = 0; y < H; y++) {
    let w = (y & 1) * 256; // which picture the line belongs to, 256 to the one of now. They are twice as thick from a seam on that comes up from below, and again from the next
    for (let j = 1; j < 5; j++) w += ((((y >> j) & 1) * 256 - w) * clip(y * 256 - 24320 - j * 8192 + wide, 0, 256)) >> 8;
    const a = w > 0 ? cover(s, 0, y) : s.row[0], b = w < 256 ? cover(s, 1, y) : s.row[1];
    for (let x = 0; x < W; x++) {
      const c = [0, 0, 0];
      for (let i = 0; i < 3; i++) c[i] = ((INK[0][i] * 256 + (INK[2][i] - INK[0][i]) * a[x]) * w + (INK[1][i] * 256 + (INK[2][i] - INK[1][i]) * b[x]) * (256 - w)) >> 16;
      display.setPixel(x, y, c[0], c[1], c[2]);
    }
  }
}
