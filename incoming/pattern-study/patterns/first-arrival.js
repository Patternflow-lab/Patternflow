// ===== Patternflow pattern =====
// Title:   First Arrival
// Family:  first-arrival
// Idea:    A dozen straight lines turn slowly about places that wander. Each
//          runs out from its middle to both sides, all at one speed, and the
//          first to be at a place keeps it. The others stop there. So nobody
//          has laid out the rooms they shut in, and they never stay as they
//          are. A line that turns out of the way lets go of all that leaned on
//          it, and that runs on to the next. What it cut off runs away the
//          other way and goes dark. A line lights only the side it has just
//          swept, the more the faster it goes there, so it is bright at its
//          ends and dark round its middle. The light stays in the room.
//          (Lines that grow till they meet one another are a Gilbert
//          tessellation. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 810, sheet 812
// Round:   812
// ===============================
// @matrix 64x128
// @knobs Lines=-1..1, Reach=0..4, Square=0..1, Comb=0.06..1
// Buttons: K4 tap swings every line round
//
// Knob 1: Lines. How many lines there are. Down here there are three, they run from edge to edge, and the panel is a few great dark faces. On the way up line after line runs out between them, and their middles move apart. Up there seventeen shut one another into small rooms
// Knob 2: Reach. How far the light gets from its line. Down here each is a thin wire that glows on one side. On the way up the light goes on into the room, and up there every room is full to its walls and only the lines are dark
// Knob 3: Square. How far the lines are drawn upright and level. Down here each leans its own way. On the way up each turns to the nearer of the two and begins to slide to and fro. Up there they are bars and boxes that lengthen, stop and let go of one another at right angles
// Knob 4: Comb. How far they are all turned one way. Down here each turns by itself. On the way up they fall in with one another, the rooms get long and narrow, and up there all lie slanting side by side and rock together. A tap swings every line round, half of them one way and half the other, and the rooms come undone and close again
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 28, FEW = 768, SOME = 2304, ALL = 1408; // the lines there are, and how many are out with K1 down, halfway and up, 256 to one
const LONG = 170 * 256; // as far as an arm goes if nothing stops it, 256 to an LED
const WALK = 120 * 256, PACE = 190 * 256, GAIN = 520, BACK = 220, SLIP = 200; // how fast an arm runs out at first and at most, how soon it gets there, how fast one that is not wanted draws in and how fast what was cut off runs away, LEDs a second
const LEAD = 5 * 256; // a line that is already through a place keeps it until another is this much nearer
const SOFT = 205; // an arm gets thinner and darker towards an end that is in the open, over twenty LEDs
const BASE = 1500, SHARE = 1700; // the light of a line, 4096 to all: a little that all have, and a share that is spread over its length
const STILL = 900, SPENT = 700; // a line lights what it has just swept. How fast it must go for half of that, 256 to an LED a second, and what is left of one that stands still, 4096 to all
const SENSE = 120, BURN = 150; // how soon the light follows how fast it goes and how long it is
const CLOSE = 4700, OPEN = 3492; // how far apart the middles of the lines are with K1 down, and how much farther halfway, 8192 to where they were dealt
const TILT = 3100, ROCK = 8000; // how far the whole panel leans to and fro, and how far the lines turn together with K4 up, 65536 to a turn
const SWAYX = 10, SWAYY = 12, SLIDE = 12; // how far the middle of a line wanders, and how far it slides with K3 up, LEDs
const REACH = [410, 1400, 2560, 4200, 6600, 12600, 19000, 24500, 30000]; // how far light gets before all of it is gone, at nine places of K2, 256 to an LED
const SHOVE = 2200, CALM = 170, REST = 1200; // how much faster everything goes after a tap, 256 to as fast again, how soon that is over, and how soon the next can be as strong
const OPEN_UP = 240; // how soon an end that was shut gets thin
const LOOSE = 12, FADE = 8192; // how many cut pieces there may be at once. One gets darker once it is shorter than this
const ROWS = 2600; // rows of lines there can be on the panel at once
const FILL = 130, SOAK = 4; // how fast an LED may get brighter or darker, so that a dark place that is opened takes a tenth of a second or two to fill, and longer the farther light gets. What it gets in a frame is also no more than a share of what it lacks, or faint light comes up as a disc with a hard edge. Only a line that comes by makes it dark at once
const INK = [[0, 0, 0], [0, 30, 44], [0, 96, 120], [60, 180, 190], [255, 210, 150], [255, 252, 240]];

export function setup(params) {
  const lines = () => new Int32Array(N), arms = () => new Int32Array(2 * N), parts = () => new Int32Array(LOOSE);
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, clock: 0, push: 0, hit: 0, power: 4096, long: 20000,
    cx: lines(), cy: lines(), fast: lines(), from: lines(), rx: lines(), ry: lines(), px: lines(), py: lines(), // where each is and how it wanders and swings
    lit: lines(), here: lines(), steep: lines(), row: lines(), at: lines(), by: lines(), inc: lines(), off: lines(), way: lines(), th: lines(), x: lines(), y: lines(), c: lines(), s: lines(), w: lines(), u: lines(), ww: lines(), uu: lines(),
    len: arms(), run: arms(), seal: arms(), shine: arms(), stop: arms(), was: arms(), top: arms(), d: arms(), n: arms(), live: arms(), free: arms(), glow: new Int16Array(160),
    who: parts(), a: parts(), e: parts(), v: parts(), shut: parts(),
    wall: new Uint8Array(W * H), light: new Int16Array(W * H), seen: new Uint8Array(W * H), own: new Uint8Array(W * H), rows: new Int16Array(ROWS * 9), rowsn: 0, since: 1 << 20, ink: new Uint32Array(256),
  };
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i);
  for (let i = 0; i < 160; i++) s.glow[i] = min(4096, SPENT + div(4600 * i * 16, i * 16 + STILL));
  for (let i = 0; i < N; i++) {
    let far = -1;
    for (let k = 0; k < 14; k++) { // as far from the others as one of a few throws
      const x = 13 + deal(s, 38), y = i < 8 ? 36 + deal(s, 56) : 14 + deal(s, 100);
      let near = 1 << 20;
      for (let j = 0; j < i; j++) near = min(near, (x - s.cx[j]) * (x - s.cx[j]) + (y - s.cy[j]) * (y - s.cy[j]));
      if (near > far) far = near, s.cx[i] = x, s.cy[i] = y;
    }
    s.fast[i] = 107000 + deal(s, 100000), s.from[i] = deal(s, 65536), s.rx[i] = 94000 + deal(s, 80000), s.px[i] = deal(s, 65536), s.ry[i] = 75000 + deal(s, 64000), s.py[i] = deal(s, 65536), s.lit[i] = 2000;
  }
  s.clock = deal(s, 32768) * 65536, s.k[1] = 131072;
  place(s, 0);
  for (let i = 0; i < 100; i++) step(s, 17); // they have run into each other before anyone looks
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.imul(s.clock, rate) >>> 16; // where something is that goes round so fast
function tone(i) {
  const f = i * 5, j = f >> 8;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * (f & 255)) >> 8)) << (8 * z);
  return all;
}

const soon = (v) => v + ((v * (4096 - v) * 5) >> 15); // a knob that has done two thirds of what it does when it is halfway
function place(s, t) { // where every line lies now, and how fast it goes
  const q = soon(s.k[2] >> 4), comb = soon(div(max(0, s.k[3] - 3932) * 64, 963)), free = 4096 - ((comb * 3900) >> 12);
  const k = s.k[0] + 65536, out = CLOSE + (((k >> 5) * OPEN) >> 11) - q; // how far apart their middles are
  const dir = 16384 + ((sine(turn(s, 40000)) * ((TILT * (4096 - q)) >> 12)) >> 14) + ((sine(turn(s, 210000)) * ((ROCK * (4096 - free)) >> 12)) >> 14);
  for (let i = 0; i < N; i++) {
    const slide = q * SLIDE, x = clip(W * 8192 + (s.cx[i] * 2 - W) * out + sine(turn(s, s.rx[i]) + s.px[i]) * SWAYX + ((sine(turn(s, s.rx[i] * 2) + s.py[i]) * (slide >> 4)) >> 8), 16384, (W - 2) * 16384), y = clip(H * 8192 + (s.cy[i] * 2 - H) * out + sine(turn(s, s.ry[i]) + s.py[i]) * SWAYY + ((sine(turn(s, s.ry[i] * 2) + s.px[i]) * (slide >> 3)) >> 8), 16384, (H - 2) * 16384);
    const swing = (sine(turn(s, s.fast[i]) + s.from[i]) * (4096 - q)) >> 12, th = dir + ((((i & 1) * 16384 + swing) * free) >> 12);
    const c = sine(th + 16384), n = sine(th), steep = mag(n) >= mag(c) ? 1 : 0, major = steep ? n : c, minor = steep ? c : n, z = steep ? y : x;
    s.steep[i] = steep, s.way[i] = major > 0 ? 1 : -1, s.by[i] = div(minor * 16384, major), s.inc[i] = div(4194304, mag(major));
    s.row[i] = (z + 8192) >> 14, s.off[i] = ((s.row[i] * 16384 - z) >> 6) * s.way[i];
    s.at[i] = (steep ? x : y) + ((((s.row[i] * 16384 - z) >> 2) * (s.by[i] >> 2)) >> 10);
    if (t) {
      const e = (((th - s.th[i] + 32768) & 65535) - 32768) * 1024, X = clip(x - s.x[i], -131072, 131072) >> 2, Y = clip(y - s.y[i], -131072, 131072) >> 2;
      s.ww[i] += div((clip(div(e, t), -60000, 60000) - s.ww[i]) * t, t + SENSE), s.uu[i] += div((div(((c * Y - n * X) >> 12) * 16, t) - s.uu[i]) * t, t + SENSE);
      s.w[i] += div((s.ww[i] - s.w[i]) * t, t + SENSE), s.u[i] += div((s.uu[i] - s.u[i]) * t, t + SENSE); // twice over, or a click would light a whole line in one frame
    }
    s.th[i] = th, s.x[i] = x, s.y[i] = y, s.c[i] = c, s.s[i] = n;
  }
}

function race(s, t) { // every arm runs out from the middle of its line, all of them together, and the first at a place keeps it
  const { wall, len, was, top, d, n, live, stop, run } = s, many = s.many;
  wall.fill(0);
  let left = 0;
  for (let a = 0; a < 2 * N; a++) {
    const i = a >> 1, want = i * 256 < many;
    was[a] = len[a], stop[a] = 0, n[a] = 0;
    if (!want && !s.here[i]) { len[a] = run[a] = 0; continue; }
    run[a] = min(PACE, max(WALK, run[a] + ((GAIN * t) >> 2))), top[a] = min(max(want ? min(LONG, (many - i * 256) * 90) : 0, len[a] - ((BACK * t) >> 2)), len[a] + (((run[a] >> 4) * t) >> 6));
    d[a] = ((a & 1 ? -s.off[i] : s.off[i]) * s.inc[i]) >> 8, live[left++] = a;
    if (a & 1) continue;
    const near = s.steep[i] ? W : 1, side = s.steep[i] ? 1 : W, wide = s.steep[i] ? W : H, x = s.at[i] >> 14;
    for (let z = x; z < x + 2; z++) if (z >= 0 && z < wide && !wall[s.row[i] * near + z * side]) wall[s.row[i] * near + z * side] = i + 1;
  }
  for (let tau = 0; left; tau += 256) for (let j = 0, all = left, a = left = 0; j < all; j++) {
    live[left++] = a = live[j]; // the ones that still run
    const i = a >> 1, held = was[a] - 512, to = tau < held ? min(tau + LEAD, held) : tau;
    const steep = s.steep[i], near = steep ? W : 1, side = steep ? 1 : W, wide = steep ? W : H, high = steep ? H : W, way = a & 1 ? -s.way[i] : s.way[i];
    while (d[a] < to || tau >= LONG + 512) {
      const m = n[a] + 1, y = s.row[i] + way * m, x = (s.at[i] + way * s.by[i] * m) >> 14;
      if (y < 0 || y >= high || x < -1 || x >= wide || d[a] + s.inc[i] > top[a]) { left--; break; }
      const o = y * near + x * side, p = x >= 0 ? wall[o] : 0, q = x < wide - 1 ? wall[o + side] : 0;
      if ((p && p !== i + 1) || (q && q !== i + 1)) { stop[a] = 1, left--; break; }
      if (x >= 0) wall[o] = i + 1;
      if (x < wide - 1) wall[o + side] = i + 1;
      n[a] = m, d[a] += s.inc[i];
    }
  }
}

function step(s, t) {
  s.power += div((4096 - s.power) * t, t + REST), s.hit -= div(s.hit * t, t + CALM), s.push += div((s.hit - s.push) * t, t + 40), s.clock = (s.clock + t + ((s.push * t) >> 8)) & 0x7fffffff;
  const k = s.k[0] + 65536;
  s.many = FEW + (k < 65536 ? ((k >> 4) * SOME) >> 12 : SOME + ((((k - 65536) >> 4) * ALL) >> 12));
  place(s, t), race(s, t);
  const { len, run, seal, free, stop, was, top, d } = s;
  for (let a = 0; a < 2 * N; a++) {
    const i = a >> 1;
    if (!s.here[i] && i * 256 >= s.many) continue;
    const to = stop[a] ? max(0, d[a]) : top[a];
    if (stop[a]) {
      run[a] = 0;
      if (was[a] > to + 768) { // the rest of it is cut off and runs on by itself
        let z = 0;
        for (let j = 1; j < LOOSE; j++) if (s.e[j] - s.a[j] < s.e[z] - s.a[z]) z = j;
        s.who[z] = a, s.a[z] = to, s.e[z] = was[a], s.v[z] = 60 * 256, s.shut[z] = 4096;
      }
    }
    len[a] = to, free[a] = stop[a] ? 0 : min(4096, free[a] + t);
    const full = free[a] < 90 ? 4096 : 0;
    seal[a] += div((full - seal[a]) * t, t + (full ? 60 : OPEN_UP)), s.shine[a] += div((full - s.shine[a]) * t, t + OPEN_UP); // it stops the light at once and gives its own bit by bit
  }
  for (let j = 0; j < LOOSE; j++) if (s.a[j] < s.e[j]) {
    s.v[j] = min(SLIP * 256, s.v[j] + ((500 * t) >> 2)), s.a[j] += ((s.v[j] >> 4) * t) >> 6, s.shut[j] -= div(s.shut[j] * t, t + OPEN_UP);
    if (s.a[j] >= s.e[j]) s.a[j] = s.e[j] = 0;
  }
  let all = 0, long = 0;
  for (let i = 0; i < N; i++) all += s.here[i], long += ((len[2 * i] + len[2 * i + 1] + 2560) >> 8) * s.here[i];
  s.long += div((div(long, max(1, all >> 8)) - s.long) * t, t + 200); // as long as they are on average
  for (let i = 0; i < N; i++) {
    const on = i * 256 < s.many || len[2 * i] + len[2 * i + 1] > 512, d = (on ? 4096 : 0) - s.here[i];
    s.here[i] += mag(d) < 64 ? d : div(d * t, t + 60);
    const to = min(4095, BASE + div(SHARE * s.long, len[2 * i] + len[2 * i + 1] + 2560));
    s.lit[i] = s.here[i] < 64 ? BASE : s.lit[i] + div((to - s.lit[i]) * t, t + BURN);
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[3]) s.hit = max(s.hit, ((SHOVE - div(s.many, 5) - (s.k[1] >> 10) - (s.k[2] >> 9) - (max(0, s.k[3] - 3932) >> 7)) * s.power) >> 12), s.power = (s.power * 3) >> 3; // all at once the first time, and less while it has not come to rest
  s.since = min(1 << 20, s.since + t);
  if (t) step(s, t);
}

function trace(s, a, from, to, shut, on, l0) { // the rows of an arm that lie from here to there, or of a piece of it: how much light they stop, and how much the LEDs beside them get
  const { wall, own, rows } = s, i = a >> 1, steep = s.steep[i], near = steep ? W : 1, side = steep ? 1 : W, wide = steep ? W : H, high = steep ? H : W, way = a & 1 ? -s.way[i] : s.way[i];
  const inc = s.inc[i], spin = ((a & 1 ? -s.w[i] : s.w[i]) * 1608) >> 8, cut = (min(256, div(92672, 256 + (mag(s.by[i]) >> 6))) * s.less) >> 8, tip = s.len[a], loose = from > 0, plus = steep ? s.way[i] : -s.way[i];
  let m = a & 1, d = (((a & 1 ? -s.off[i] : s.off[i]) * inc) >> 8) + m * inc;
  if (loose && from > d) { const skip = div(from - d + inc - 1, inc); m += skip, d += skip * inc; }
  for (const end = to + (!loose && s.stop[a] ? inc : 0); (d <= end || (!m && !loose)) && s.rowsn < ROWS; m++, d += inc) {
    const y = s.row[i] + way * m, at = s.at[i] + way * s.by[i] * m, x = at >> 14, f = (at >> 6) & 255;
    if (y < 0 || y >= high || x < -2 || x > wide) break;
    const go = s.u[i] + ((spin * (d >> 4)) >> 12), up = go > 0 ? plus : -plus, u = up > 0 ? f : 256 - f; // its bright side is the one it leaves, and how far in the edge is
    const A = up > 0 ? x : x + 1, B = A + up, C = B + up, D = A - up, o = y * near + A * side; // the LED the edge is in on its dark side, the one on its bright side, and what lies beside them
    const past = d > to && m > 0; // the LED where it runs into the other. What lies beside it may be beyond that one
    const soft = (max(0, loose ? d - from : tip - d) * SOFT) >> 8, is = min(4096, on + soft), c = min(255, (shut + soft) >> 4), l = past ? 0 : (((l0 * s.glow[min(159, mag(go) >> 4)]) >> 12) * is) >> 12;
    if (A >= 0 && A < wide && wall[o] < c) wall[o] = c, own[o] = i;
    if (B >= 0 && B < wide && wall[o + up * side] < c) wall[o + up * side] = c, own[o + up * side] = i;
    const j = s.rowsn++ * 9;
    rows[j] = o, rows[j + 1] = up * side, rows[j + 2] = (A >= 0 && A < wide ? 1 : 0) | (B >= 0 && B < wide ? 2 : 0) | (!past && C >= 0 && C < wide ? 4 : 0) | (!past && D >= 0 && D < wide ? 8 : 0);
    rows[j + 3] = max(0, l - (((512 - u) * cut) >> 8)), rows[j + 4] = max(0, max((l * min(256, (u * 3) >> 1)) >> 8, l - (((256 - u) * cut) >> 8)));
    const part = min(256, ((256 - u) * 3) >> 1);
    rows[j + 5] = (l * part) >> 8, rows[j + 6] = 256 - part, rows[j + 7] = i, rows[j + 8] = at >> 8;
  }
}

export function draw(display, params) {
  const s = params.st, { wall, own, light, seen, ink, rows } = s, r = s.k[1], g = min(7, r >> 15), less = div(1048576, REACH[g] + (((REACH[g + 1] - REACH[g]) * ((r - g * 32768) >> 3)) >> 12)), slant = (less * 181) >> 7;
  s.less = less, s.rowsn = 0, wall.fill(0), light.fill(0);
  for (let a = 0; a < 2 * N; a++) if (s.here[a >> 1]) trace(s, a, 0, s.len[a], s.seal[a], s.shine[a], (s.lit[a >> 1] * s.here[a >> 1]) >> 12);
  for (let z = 0; z < LOOSE; z++) if (s.a[z] < s.e[z]) trace(s, s.who[z], max(1, s.a[z]), s.e[z], s.shut[z], s.shut[z], (((s.lit[s.who[z] >> 1] * s.here[s.who[z] >> 1]) >> 12) * min(FADE, s.e[z] - s.a[z])) >> 13);
  const all = s.rowsn * 9;
  for (let j = 0; j < all; j += 9) if (rows[j + 2] & 4) { // where its light sets out
    const up = rows[j + 1], o = rows[j] + 2 * up, i = rows[j + 7], x = o & 63, y = o >> 6, X = s.steep[i] ? rows[j + 8] : x * 64, Y = s.steep[i] ? y * 64 : rows[j + 8];
    let open = 256;
    for (let z = min(3, s.steep[i] ? (up > 0 ? W - 1 - x : x) : up > 0 ? H - 1 - y : y), end = rows[j + 2] & 2 ? -1 : 0; z >= end; z--) { // the nearer another line lies on that side, the less there is, if the two are almost alike
      const p = o + z * up, n = own[p];
      if (wall[p] < 60 || n === i) continue;
      const lean = mag(s.s[i] * s.c[n] - s.c[i] * s.s[n]) >> 14, off = mag(s.c[n] * (Y - (s.y[n] >> 8)) - s.s[n] * (X - (s.x[n] >> 8))) >> 14;
      open = min(open, clip(max(((off * s.inc[i]) >> 8) - 64, (lean - 5700) >> 4), 0, 256));
    }
    for (let z = 3; z < 6; z++) rows[j + z] = (rows[j + z] * open) >> 8;
    if (!wall[o] && light[o] < rows[j + 3]) light[o] = rows[j + 3];
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) { // it goes on from LED to LED and gets less, down the panel and back up
    let v = x ? light[o - 1] - less : 0;
    if (y) v = max(max(v, light[o - W] - less), max(x ? light[o - W - 1] : 0, x < W - 1 ? light[o - W + 1] : 0) - slant);
    light[o] = max(light[o], v - wall[o] * 17);
  }
  for (let y = H - 1, o = W * H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--, o--) {
    let v = x < W - 1 ? light[o + 1] - less : 0;
    if (y < H - 1) v = max(max(v, light[o + W] - less), max(x ? light[o + W - 1] : 0, x < W - 1 ? light[o + W + 1] : 0) - slant);
    light[o] = max(light[o], v - wall[o] * 17);
  }
  for (let j = 0; j < all; j += 9) if (rows[j + 2] & 2) { // the LED on its bright side
    const o = rows[j] + rows[j + 1], c = o + rows[j + 1];
    light[o] = max(max(light[o], rows[j + 4]), rows[j + 2] & 4 && !wall[c] ? light[c] : 0);
  }
  for (let j = 0; j < all; j += 9) if (rows[j + 2] & 1) { // and the one on its dark side
    const o = rows[j], next = rows[j + 2] & 8 ? light[o - rows[j + 1]] : 0;
    light[o] = max(light[o], max(rows[j + 5] + ((next * rows[j + 6]) >> 8), (next * 3) >> 2));
  }
  const most = min(255, (s.since * (FILL + min(110, less))) >> 8), soft = min(256, s.since * SOAK);
  s.since = 0;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    let to = light[o];
    if (y > 0 && y < H - 1) { // one LED with three brighter ones round it gets as much as the darkest of the three
      const a = light[o - 1], b = light[o + 1], c = light[o - W], d = light[o + W];
      to = max(to, min(max(min(a, b), min(c, d)), min(max(a, b), max(c, d))));
    }
    to >>= 4;
    const v = ink[seen[o] = clip(to, wall[o] > 60 ? 0 : seen[o] - most, seen[o] + min(most, 1 + (((to - seen[o]) * soft) >> 8)))];
    display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16);
  }
}
