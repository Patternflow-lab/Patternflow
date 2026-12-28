// ===== Patternflow pattern =====
// Title:   Address Lines
// Family:  addressing
// Idea:    Say a panel finds each LED by thirteen wires, six for the column and seven for the row, and each wire halves what the one before it left. One broad light with a thin line across it is sent to the panel with the wires plugged in out of order. No LED is lost and none is lit twice, but the light arrives in blocks, and in the blocks smaller blocks. Every two seconds or so two wires change places, and all the blocks of that size cross over to where the other ones were. The line shows what was cut from what. Now and then the wires come right by themselves and the light lies there whole
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 762, sheet 764; the row address lines of a HUB75 panel (docs/panel-compatibility.md) and what a picture does when they are set wrong
// Round:   764
// ===============================
// @matrix 64x128
// @knobs Astray=-1..1, Cut=0..4, Lay=-1..1, Tint=0..1
// Buttons: K1 tap plugs every wire back where it belongs, a few at a time, and lets them stray again. When the light is already whole it scatters it
//
// Knob 1: how far the wires stray from their own sockets. All the way down the light is whole and only drifts, a little up it comes apart in large pieces, all the way up it is in pieces everywhere
// Knob 2: the smallest block. All the way down only halves and quarters of the panel are touched, all the way up the cut goes down to four LEDs
// Knob 3: which way the pieces lie, by which wires may stray. All the way down only the column's, so the light stands in upright slats, all the way up only the row's, so it lies in level ones
// Knob 4: the colours, five of them, petrol and clay first and plain white last
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, B = 13; // sockets 0 to 5 are worth 1 to 32 columns, 6 to 12 are worth 1 to 64 rows
const INK = [ // seven steps of light each, from none
  0, 0, 0, 5, 28, 34, 18, 74, 80, 104, 88, 86, 194, 124, 98, 242, 204, 172, 255, 249, 238,
  0, 0, 0, 9, 21, 46, 24, 58, 104, 70, 80, 110, 178, 114, 80, 246, 198, 140, 255, 248, 230,
  0, 0, 0, 27, 13, 42, 70, 36, 92, 112, 76, 84, 180, 140, 88, 238, 212, 156, 255, 250, 234,
  0, 0, 0, 34, 13, 17, 92, 40, 44, 112, 86, 96, 140, 150, 174, 214, 226, 238, 255, 252, 248,
  0, 0, 0, 18, 17, 20, 58, 56, 62, 106, 102, 106, 174, 168, 162, 234, 224, 206, 255, 252, 244,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const LOW_X = [5, 4, 3, 2, 2], LOW_Y = [5, 4, 3, 3, 2], ROOM = [4, 6, 12, 15, 18]; // the smallest wire of the column and of the row that may be touched, and how far out of order they can all get then
const PAIR = []; // the changes of place there are: a socket with the next one in size, along a row, down a column, or from one to the other
for (let i = 0; i < 12; i++) if (i !== 5) PAIR.push(i, i + 1);
for (let i = 0; i < 6; i++) PAIR.push(i, i + 6, i, i + 7);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (p) => (((p * p) >> 12) * (12288 - 2 * p)) >> 12; // 4096 is all the way there
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const size = (q) => (q < 6 ? q : q - 6);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), ink: new Uint8Array(512 * 3), sum: new Uint16Array(N),
    at: ints(B), to: ints(B), last: -1, gone: 0, long: 1, dim: 0, rest: 500, call: 0, hold: 0, us: 0, part: ints(4), turn: ints(4),
    xu: ints(W), yu: ints(W), xv: ints(H), yv: ints(H), gu: ints(W), gv: ints(H),
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[(512 + i) & 1023] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  for (let i = 0; i < B; i++) s.at[i] = s.to[i] = i;
  for (let i = 0; i < 3; i++) s.turn[i] = next(s, 65536);
  s.turn[3] = 60000; // how far they stray comes and goes, and it opens on the way up
}
function aim(s) { // how far out of order they should be, and 0 is home
  const far = 84 + ((sine(s, s.turn[3]) * 60) >> 14), k = s.k[0];
  return s.hold || s.call === 1 ? 0 : s.call === 2 ? 150 : k < 0 ? (far * (256 + k)) >> 8 : far + ((230 - far) * k >> 8);
}
// How wrong the wires are. Out of order is asked for up to a point, but a wire
// that K2 or K3 leaves alone has to be in its own socket, and the less they are
// to stray the fewer small ones may.
function wrong(s, r) {
  const cut = Math.max(0, (s.k[1] + 128 + 2 * Math.min(0, s.k[0])) >> 8), low = (q) => (q < 6 ? LOW_X[cut] : LOW_Y[cut]), g = s.k[2], room = ROOM[cut] * 256;
  const want = aim(s), much = (room * want) >> 8, lean = Math.abs(g), some = (256 - lean) >> 7; // K3 hands out how much of it may be in the row's wires and how much in the column's
  let x = 0, y = 0, over = 0, bad = 0;
  for (let t = 0; t < B; t++) {
    const q = r[t], e = Math.abs(size(q) - size(t)), c = (q < 6) !== (t < 6) ? 1 : 0;
    if (t < 6) x += e; else y += e;
    over += c;
    bad += Math.max(0, e - 1 - Math.min(1, much >> 10)); // none goes so far that a big light is ground to a chessboard
    if (size(t) < low(t) || size(q) < low(q)) bad += e + c;
  }
  bad += Math.max(0, x - ((much * (256 - g)) >> 17) - some) + Math.max(0, y - ((much * (256 + g)) >> 17) - some) + Math.max(0, over - (Math.max(0, 140 - lean) >> 5));
  return bad * 2048 + Math.max(0, Math.abs((x + y + over) * 256 - much) - Math.min(512, want * 8));
}
function swap(r, a, b) { for (let t = 0; t < B; t++) r[t] = r[t] === a ? b : r[t] === b ? a : r[t]; }
function change(s, r, many) { // the best change of place there is, or one of the best, and then the best of the others that can go along with it
  const home = !aim(s);
  let used = 0, last = -1;
  for (let m = 0; m < many; m++) {
    const now = wrong(s, r), lost = now > (home ? 0 : 1024);
    let best = 0x7fffffff, n = 0, pick = -1;
    if (!home) for (let j = 0; j < PAIR.length; j += 2) {
      const a = PAIR[j], b = PAIR[j + 1];
      if ((used >> a & 1) || (used >> b & 1)) continue;
      swap(r, a, b);
      const w = wrong(s, r) + (!lost && (j === s.last || (j > 21 && a < 4)) ? 600 : 0); // the last one is not taken back while there is another, and small blocks seldom go from a row to a column
      swap(r, a, b);
      if ((m || lost) && w >= now) continue;
      if (w < best) best = w, n = 0;
      if (w === best && !next(s, ++n)) pick = j;
    }
    let a = -1, b = -1;
    if (pick >= 0) a = PAIR[pick], b = PAIR[pick + 1];
    else if (lost) for (let t = B - 1; t >= 0 && a < 0; t--) if (r[t] !== t && !(used >> t & 1) && !(used >> r[t] & 1)) a = r[t], b = t; // on the way home, or when no small step helps, a wire goes straight back to its own socket
    if (a < 0) break;
    last = pick, used |= 1 << a | 1 << b;
    swap(r, a, b);
  }
  s.last = last;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  if (s.first) {
    s.first = 0;
    for (let i = 0; i < 60; i++) change(s, s.at, 1);
    s.to.set(s.at);
  }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000), rate = [3650, 2400, 700, 1500];
  s.us -= ms * 1000;
  for (let i = 0; i < 4; i++) { const v = s.part[i] + ms * rate[i], n = div(v, 1000); s.part[i] = v - n * 1000, s.turn[i] = (s.turn[i] + n) & 65535; }
  if (input && input.btnPressed && input.btnPressed[0]) {
    let d = 0;
    for (let t = 0; t < B; t++) d += s.to[t] !== t ? 1 : 0;
    s.call = d ? 1 : 2, s.hold = 0;
  }
  const w = wrong(s, s.to), off = w > (aim(s) ? 6000 : 0); // a turned knob or a tap is in a hurry
  if (s.gone < s.long) {
    s.gone = Math.min(s.long, s.gone + (off ? ms + (ms >> 1) : ms));
    if (s.gone === s.long) s.at.set(s.to);
    return;
  }
  s.rest -= ms, s.hold = Math.max(0, s.hold - ms);
  if (s.call && !off) s.hold = s.call === 1 ? 2200 : 0, s.call = 0, s.rest = 1200;
  if (s.hold || (s.rest > 0 && !off) || (!w && s.k[0] < -250 && !s.call)) return;
  change(s, s.to, off ? 3 : 1);
  s.gone = 0, s.long = 800, s.dim = 0, s.rest = 300 + next(s, 500);
  for (let z = 0; z < 2; z++) { // along a row and then down a column: how far they go, and how many stripes go past an LED on the way
    let far = 0, fine = 7;
    for (let t = 0; t < B; t++) {
      const a = s.at[t], b = s.to[t];
      if (a !== b && ((b > 5) === (z > 0))) far = Math.max(far, 1 << size(b)), fine = Math.min(fine, size(b));
      if (a !== b && ((a > 5) === (z > 0))) far = Math.max(far, 1 << size(a)), fine = Math.min(fine, size(a));
      if (((a > 5) === (z > 0)) && size(t) > 2 && size(t) > size(a)) fine = Math.min(fine, size(a));
    }
    const past = (far * (off ? 224 : 128)) >> fine; // 256 to a stripe and the dark beside it
    s.long = Math.max(s.long, 800 + far * 24, Math.min(2000, past * 2)), s.dim = Math.max(s.dim, clip(past - 1000, 100, 256));
  }
}
function dye(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 112) * 8, 0, 256);
  for (let i = 0; i < 512; i++) {
    const v = i < 208 ? i * 6 : 1248 + div((i - 208) * 288, i - 208 + 150), j = v >> 8, g = v & 255; // where two lights lie on each other it climbs on, but slower and slower
    for (let z = 0; z < 3; z++) {
      const at = (n) => INK[n * 21 + j * 3 + z] * (256 - g) + INK[n * 21 + j * 3 + 3 + z] * g;
      s.ink[i * 3 + z] = (at(l) * (256 - f) + at(l + 1) * f) >> 16;
    }
  }
}
export function draw(display, params) {
  const s = params.st, { sum, ink, xu, yu, xv, yv, gu, gv } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], dye(s);
  const p = div(s.gone * 4096, s.long), still = s.gone === s.long, along = ease(p), before = ease(Math.min(4096, p * 3 >> 1)), then = ease(Math.max(0, (p * 3 >> 1) - 2048));
  const dim = 256 - (s.dim * Math.min(256, Math.min(p, 4096 - p) >> 1) * 248 >> 16); // a block that carries fine stripes goes out on its way and comes up again where it lands, or it would flicker
  xu.fill(0), yu.fill(0), xv.fill(0), yv.fill(0), gu.fill(0), gv.fill(0);
  for (let t = 0; t < B; t++) {
    const a = s.at[t], b = s.to[t], turns = (a < 6) !== (b < 6), e = turns ? before : along, f = turns ? then : along; // a wire that goes from a row to a column takes its blocks along the row a little before it takes them down
    const x = (a < 6 ? (1 << a) * (4096 - e) : 0) + (b < 6 ? (1 << b) * e : 0), y = (a > 5 ? (1 << (a - 6)) * (4096 - f) : 0) + (b > 5 ? (1 << (b - 6)) * f : 0);
    const go = (1 << b) - (1 << a); // what is on its way has something here, and what stays put has nothing
    if (t < 6) { for (let u = 0; u < W; u++) if (u >> t & 1) xu[u] += x, yu[u] += y, gu[u] += go; } else for (let v = 0; v < H; v++) if (v >> (t - 6) & 1) xv[v] += x, yv[v] += y, gv[v] += go;
  }
  const lean = 563 + (sine(s, s.turn[2]) * 200 >> 14), tall = 560 + (sine(s, s.turn[2] * 2 + 9000) * 110 >> 14);
  if (!still) sum.fill(0);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const w = (u - 32) * lean + (v - 64) * tall + s.turn[0] + (sine(s, v * 256 - u * 307 + s.turn[1]) * 13560 >> 14), n = (sine(s, w) + 16384) >> 5; // the broad light
    const r = 1024 - Math.min(1024, Math.abs(sine(s, (v - 64) * 340 - (u - 32) * 560 + s.turn[1] + (n << 4))) >> 2), l = (((n * n >> 10) * 132 + n * 26) >> 10) + ((r * r >> 10) * (64 + (n * 92 >> 10)) >> 10); // and the thin line that lies across it
    const x = xu[u] + xv[v], y = yu[u] + yv[v], i = (y >> 12) * W + (x >> 12);
    if (still) { sum[i] = l << 6; continue; }
    const f = (x >> 9) & 7, g = (y >> 9) & 7, m = gu[u] + gv[v] ? l * dim >> 8 : l, a = m * (8 - f), b = m * f;
    sum[i] = Math.min(65535, sum[i] + a * (8 - g));
    if (f) sum[i + 1] = Math.min(65535, sum[i + 1] + b * (8 - g));
    if (g) { sum[i + W] = Math.min(65535, sum[i + W] + a * g); if (f) sum[i + W + 1] = Math.min(65535, sum[i + W + 1] + b * g); }
  }
  for (let i = 0; i < N; i++) { const j = Math.min(511, 26 + (sum[i] >> 6)) * 3; display.setPixel(i & 63, i >> 6, ink[j], ink[j + 1], ink[j + 2]); }
}
