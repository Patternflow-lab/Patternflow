// ===== Patternflow pattern =====
// Title:   Conformal Crystal
// Family:  conformal-crystal
// Idea:    Points that keep away from one another lie in a tray, and the tray
//          is tilted. On the high side a few are left, far apart and red. The
//          farther down, the closer they stand and the hotter they look, until
//          they touch and the light runs together into one pale ridge. Behind
//          the ridge they are packed so tight that they put each other out: it
//          turns from white to teal to navy, and only every eighth point of a
//          row still shows, as a dark round hole. The tray never lies still.
//          It tips to another side about every six seconds and the whole heap
//          moves over.
//          (Magnetised balls in a tilted box settle like this. Every triangle
//          of neighbours keeps its three equal angles while the distances
//          change, so the rows have to bend into arches. Pieranski called it
//          gravity's rainbow, and with Rothen showed that it is a conformal
//          map. From memory)
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 826, sheet 828
// Round:   828
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Size=0..4, Split=0..1, Link=0.06..1
// Buttons: K3 tap knocks the tray. From the frame it is pressed the heap slides on the way it was going, and a wave of heat leaves its deepest corner and runs out through the loners. The tray stays tipped to where it went. Tapped again within 1.4 seconds it goes by as much less
//
// Knob 1: Tilt. How steep the tray is. Down here it lies nearly flat, and the points stand evenly over the whole panel with no ridge and no heap. It opens halfway up. On the way to the top they are pressed into one side, the ridge sharpens and the other side empties
// Knob 2: Size. How big a point is, and how much room it takes. Down here they are fine sand. It opens halfway up. On the way to the top they grow into balls with a few to a row, and the ridge becomes a broad band of white
// Knob 3: Split. How much of the heap goes to the opposite side. Down here there is one. From the first clicks a second one comes in from the far corner, and up here the two are of a size and the loners are caught between them
// Knob 4: Link. How far a point reaches for the next one in its row. Down here they are round. On the way up they stretch into dashes, and up here every row is one unbroken line, and the lines are the arches

const W = 64, H = 128;
const { max, min, abs, floor, imul, clz32, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const PULL = 452985, STEEP = [3277, 16384, 29491]; // how much closer the points stand from one LED to the next, 2^24 to all of it, and what K1 makes of it at its three stops, 16384 to one
const ASIDE = 6554, BREATH = 1966, HEAVY = 2458, MOST = 1510000; // it pulls that much harder across the panel, which is half as broad as it is high, that much harder and softer as the tray breathes, and that much harder at the end of K3, 16384 to one. And never more than this
const STIFF = 10486, DRAG = 22020; // how the tray goes to where it is tipped: 65536 to one
const DRIFT = 46729, HEAVE = 353793; // the tray turns on by itself once in 90 seconds and breathes once in 12, 2^32 to a round in 1024ths of a second
const STAY = [5700, 1700], HOP = [13038, 7823]; // how long until it tips again, at least and up to so much more, and how far round, 65536 to a turn
const ALONG = [492, 170], ROLL = [96, 33]; // how fast the rows run along themselves and across, 2^22 to a point in a 1024th of a second, and how far K1 rolls them
const CALM = 1434, SHOVE = 6467, FLING = 440402, WARM = 102, FRONT = 58, AHEAD = 3072, AGAIN = 1024; // a tap: how long before the next counts in full, how far round the tray tips, how fast it sets off, how much hotter the wave is, 512 to the whole scale, how fast it runs, 256 to an LED in a 1024th of a second, how far ahead it starts, and how soon another may follow
const ROOM = [1638, 2355, 3328], GRAIN = [243, 333, 922]; // what K2 does at its three stops: from one point to the next where the tray pulls nothing, and from the middle of a point to its edge, 256 to an LED
const COSA = 15833, SINA = 4212; // how the rows lie in the middle of the panel, 16384 to one
const LEAST = -448, MANY = 1280; // how close the points stand is counted in steps, 128 to twice as close
const LAST = 832;
const INK = [[190, 55, 5], [245, 115, 15], [255, 185, 90], [255, 240, 215], [225, 255, 250], [70, 215, 215], [0, 130, 160], [0, 45, 90]], DARK = [4, 4, 10]; // from a loner to the bottom of the heap

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    gx: 0, gy: 0, ux: 0, uy: 0, want: 0, next: 0, way: 1, air: 0, along: 0, across: 0, calm: CALM, since: 8192, // which way the tray is tipped and how fast that changes, 2^20 to one
    two: new Int32Array(257), lg: new Int32Array(129), root: new Uint16Array(1024), ease: new Uint16Array(MANY), close: new Int32Array(MANY), wave: new Uint8Array(512), wheel: new Int16Array(256), ink: new Uint32Array(512),
    room: new Uint16Array(MANY), edge: new Uint16Array(MANY), lim: new Uint16Array(MANY), hot: new Int16Array(MANY), sheet: new Uint8Array(MANY), glow: new Uint8Array(MANY), hole: new Uint8Array(MANY), sum: new Int32Array(LAST * 2 + 1),
    tr: new Int32Array(W), ti: new Int32Array(W), er: new Int32Array(H), ei: new Int32Array(H), vr: new Int32Array(H), vi: new Int32Array(H),
    seen: -1, seen4: -1, seen3: -1, split: 0, link: 0, room0: 0, kr: 0, ki: 0, du: 0, dq: 0, hx: 0, hy: 0,
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let i = 0; i <= 128; i++) { // and how often a number has to be doubled
    let x = 16777216 + i * 131072, r = 0;
    for (let b = 32768; b; b >>= 1) { x = floor(x * x / 16777216); if (x >= 33554432) x = floor(x / 2), r += b; }
    s.lg[i] = i < 128 ? r : 65536;
  }
  for (let i = 0, r = 0; i < 1024; i++) { while ((r + 1) * (r + 1) <= i * 4096) r++; s.root[i] = r; }
  for (let i = 0; i < MANY; i++) s.close[i] = two(s, -(i + LEAST) * 512), s.ease[i] = two(s, div(-(i + LEAST) * 512, 5));
  for (let i = 0; i < 512; i++) s.wave[i] = i < 60 ? div(i * 255, 60) : (two(s, -(i - 60) * 1525) * 255) >> 14;
  for (let i = 0; i < 256; i++) s.wheel[i] = cosine(i * 256);
  for (let i = 0; i < 512; i++) {
    const u = i * 7, j = u >> 9, f = u & 511, c = (n) => INK[j][n] + div((INK[j + 1][n] - INK[j][n]) * f, 512);
    s.ink[i] = c(0) * 65536 + c(1) * 256 + c(2);
  }
  s.way = deal(s, 2) ? 1 : -1, s.air = deal(s, 65536) * 65536, s.along = deal(s, 65536) * 65536, s.across = deal(s, 65536) * 65536;
  const a = 49890 + deal(s, 7000) - 3500; // it opens with the heap at the bottom, and already on its way
  s.gx = cosine(a) * 64, s.gy = sine(a) * 64, s.ux = div(-s.gy * 3 * s.way, 10), s.uy = div(s.gx * 3 * s.way, 10);
  s.want = ((a + 9400 * s.way) & 65535) * 65536, s.next = STAY[0] + deal(s, STAY[1]);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return (((h >>> 8) & 65535) * n) >>> 16;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
function two(s, x) { // 2 to the x 65536ths, 16384 to one
  const i = x >> 16, f = (x >> 8) & 255, m = s.two[f] + (((s.two[f + 1] - s.two[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
function lg(s, n) { // how often one has to be doubled to make n, 65536 to once
  const b = 31 - clz32(n), m = b > 15 ? n >> (b - 15) : n << (15 - b), f = (m >> 8) & 127;
  return b * 65536 + s.lg[f] + (((s.lg[f + 1] - s.lg[f]) * (m & 255)) >> 8);
}
function root(s, n) { // 64 times the square root
  if (n < 1024) return s.root[n];
  const h = (23 - clz32(n)) & 30;
  return s.root[n >> h] << (h >> 1);
}

// Points at even distances all over the plane are laid out anew: where a point z of the panel looks them up is the integral of e^-kz, and k is the pull of the tray, as one number that has a direction.
// Turned and stretched but never sheared, so three that were neighbours at equal angles still are. e^-kz is one list along the panel times one list down it, and so is its integral but for a sum.
// mul and the rest take complex numbers, 2^24 to one
const mul = (a, b) => [floor((a[0] * b[0] - a[1] * b[1]) / 16777216), floor((a[0] * b[1] + a[1] * b[0]) / 16777216)];
const less = (k, n, a) => { const b = mul([div(k[0], n), div(k[1], n)], a); return [16777216 - b[0], -b[1]]; }; // 1 - k a / n
function run(k, many, put) { // from the middle out: e^-kz and (1 - e^-kz) / k at z = 0.5, 1.5, 2.5 and so on
  const one = [16777216, 0], h = [k[0] >> 1, k[1] >> 1];
  const by = less(k, 1, less(k, 2, less(k, 3, less(k, 4, one)))), on = less(k, 2, less(k, 3, less(k, 4, less(k, 5, one))));
  const e = less(h, 1, less(h, 2, less(h, 3, less(h, 4, one)))), t = less(h, 2, less(h, 3, less(h, 4, less(h, 5, one))));
  let er = e[0] >> 4, ei = e[1] >> 4, tr = t[0] >> 9, ti = t[1] >> 9; // 2^20 and 2^16 to one
  const br = by[0] >> 2, bi = by[1] >> 2, nr = on[0] >> 4, ni = on[1] >> 4;
  for (let i = 0; ; ) {
    put(i, er, ei, tr, ti);
    if (++i === many) return;
    tr += floor((er * nr - ei * ni) / 16777216), ti += floor((er * ni + ei * nr) / 16777216);
    const r = floor((er * br - ei * bi) / 4194304);
    ei = floor((er * bi + ei * br) / 4194304), er = r;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  const [k1, k2, k3, k4] = s.k;
  s.calm = min(CALM, s.calm + t), s.since = min(8192, s.since + t), s.air = (s.air + HEAVE * t) >>> 0, s.next -= t;
  s.along = (s.along + ALONG[0] * t) | 0, s.across = (s.across + ALONG[1] * t) | 0;
  if (s.next <= 0) { // the tray tips to another side, three times in four back towards where it came from
    if (deal(s, 4)) s.way = -s.way;
    s.want = (s.want + (HOP[0] + deal(s, HOP[1])) * s.way * 65536) >>> 0, s.next += STAY[0] + deal(s, STAY[1]);
  }
  if (input && input.btnPressed && input.btnPressed[2]) {
    const c = div(s.calm * 16384, CALM), f = (FLING >> 6) * c >> 14;
    s.want = (s.want + ((SHOVE * c) >> 14) * s.way * 65536) >>> 0, s.ux -= ((s.gy >> 6) * f * s.way) >> 8, s.uy += ((s.gx >> 6) * f * s.way) >> 8, s.calm = 0;
    if (s.since >= AGAIN) s.since = 0;
  }
  s.want = (s.want + DRIFT * t) >>> 0;
  const wx = cosine(s.want >>> 16) * 64, wy = sine(s.want >>> 16) * 64, steps = (t >> 4) + 1;
  for (let n = 0, gone = 0; n < steps; n++) {
    const h = div(t * (n + 1), steps) - gone;
    gone += h;
    s.ux += (((((wx - s.gx) >> 6) * STIFF - (s.ux >> 6) * DRAG) >> 10) * h) >> 10, s.uy += (((((wy - s.gy) >> 6) * STIFF - (s.uy >> 6) * DRAG) >> 10) * h) >> 10;
    s.gx += (s.ux * h) >> 10, s.gy += (s.uy * h) >> 10;
  }
  const gx = s.gx >> 6, gy = s.gy >> 6, up = k1 >> 1, steep = up < 16384 ? STEEP[0] + ((STEEP[1] - STEEP[0]) * up >> 14) : STEEP[1] + ((STEEP[2] - STEEP[1]) * (up - 16384) >> 14);
  const more = (((16384 + ((min(16384, (gx * gx) >> 14) * ASIDE) >> 14)) * (16384 + ((sine(s.air >>> 16) * BREATH) >> 14)) >> 14) * (16384 + ((k3 >> 2) * HEAVY >> 14))) >> 14;
  const pull = (((PULL >> 4) * steep >> 14) * more) >> 10;
  const kr = s.kr = clip(-(((pull >> 6) * gx) >> 8), -MOST, MOST), ki = s.ki = clip(((pull >> 6) * gy) >> 8, -MOST, MOST);
  const { tr, ti, er, ei, vr, vi } = s;
  run([kr, ki], W / 2, (i, a, b, c, d) => { tr[32 + i] = c >> 8, ti[32 + i] = d >> 8; });
  run([-kr, -ki], W / 2, (i, a, b, c, d) => { tr[31 - i] = -c >> 8, ti[31 - i] = -d >> 8; });
  run([-ki, kr], H / 2, (i, a, b, c, d) => { er[63 - i] = a, ei[63 - i] = b, vr[63 - i] = -d, vi[63 - i] = c; });
  run([ki, -kr], H / 2, (i, a, b, c, d) => { er[64 + i] = a, ei[64 + i] = b, vr[64 + i] = d, vi[64 + i] = -c; });
  s.du = (s.along + k1 * ROLL[0]) | 0, s.dq = (s.across + k1 * ROLL[1]) | 0;
  const wide = max(1024, root(s, ((gx >> 4) * (gx >> 4) + (gy >> 4) * (gy >> 4)))); // the wave runs up the tray
  s.hx = div((gx >> 4) * 16384, wide), s.hy = div((gy >> 4) * 16384, wide);
  s.split = (two(s, (k3 - 65536) * 5) * min(16384, k3 * 6)) >> 15; // K3 is even to the eye: each click takes the second heap as far again
  s.link = k4 < 2621 ? k4 * 3 : min(65536, 7864 + (((k4 - 2621) * 3755) >> 12)); // and K4 does most in its first clicks
  if (k2 !== s.seen || k4 !== s.seen4) s.seen = k2, s.seen4 = k4, grade(s, k2, s.link >> 2);
  if (s.split !== s.seen3) {
    s.seen3 = s.split;
    const a = ((16384 - s.split) * (16384 - s.split)) >> 14, b = (s.split * s.split) >> 14;
    if (s.split) for (let i = -LAST; i <= LAST; i++) s.sum[i + LAST] = part(s, i, a) + part(s, -i, b);
  }
}
function part(s, i, w) { // w times 2 to the i 64ths, 65536 to one
  const m = (s.two[(i & 63) * 4] * w) >> 13, h = i >> 6;
  return h < 0 ? m >> -h : m << h;
}
function grade(s, k2, link) { // what a point is like at each distance from the next
  const up = k2 >> 1, z = up < 16384 ? 0 : 1, f = up - z * 16384, e = z ? f : (f * (32768 - f)) >> 14;
  const room = ROOM[z] + (((ROOM[z + 1] - ROOM[z]) * f) >> 14), grain = GRAIN[z] + (((GRAIN[z + 1] - GRAIN[z]) * e) >> 14);
  const from = lg(s, room), small = lg(s, GRAIN[1]) - lg(s, grain), fat = (grain * two(s, div(from - lg(s, 1536), 5))) >> 14; // a point far from the rest is a little bigger
  const cold = from - 532955 + (small > 0 ? (small * 282) >> 8 : (small * 154) >> 8); // where a big point is white a small one is still red
  s.room0 = room;
  for (let i = 0; i < MANY; i++) {
    const sp = clip((room * s.close[i]) >> 14, 1, 65535), r = min((fat * s.ease[i]) >> 14, (grain * 410) >> 8), q = min(8192, div(r * 4096, sp));
    const hot = clip(512 - (((cold - (i + LEAST) * 512) >> 6) * 8855 >> 16), 0, 511);
    const g = clip(div((sp - 640) * 256, 538), 0, 256), sheet = 256 - ((g * g * (768 - 2 * g)) >> 16);
    const over = min(16384, (((q * q) >> 10) * 929 >> 8) + (((q * link) >> 14) * 2365 >> 8)); // how much of the panel the points cover there
    const h = clip(div((hot - 307) * 256, 77), 0, 256);
    s.room[i] = sp, s.edge[i] = r + 128, s.lim[i] = min(2900, div((r + 128) * 4096, sp)), s.hot[i] = hot;
    s.sheet[i] = min(255, sheet), s.glow[i] = min(255, two(s, div((lg(s, max(1, over)) - 917504) * 3, 25)) >> 6);
    s.hole[i] = (((h * h * (768 - 2 * h)) >> 16) * sheet * 113) >> 16;
  }
}

export function draw(display, params) {
  const s = params.st, { room, edge, lim, hot, sheet, glow, hole, sum, ink, wheel, wave, tr, ti, er, ei, vr, vi, kr, ki, split, hx, hy } = s;
  const reach = s.link >> 5, warm = s.since < 2600, one = 16384 - split;
  // how the rows lie, and how many fit in an LED, 2^20 to one. The points of one row stand half a point on from those of the next
  const ar = div(COSA * 16384, s.room0), ai = div(SINA * 16384, s.room0), cr = (ar >> 2) * 1182 >> 8, ci = (ai >> 2) * 1182 >> 8;
  const part = (c, w) => floor(c * w / 16384), turn = (a, b, c, d, n) => [floor((a * c - b * d) / n), floor((a * d + b * c) / n)];
  const pr = part(ar, one), pi = part(ai, one), qr = part(cr, one), qi = part(ci, one), Pr = part(ar, split), Pi = part(ai, split), Qr = part(cr, split), Qi = part(ci, split);
  const sr = ((kr >> 6) * 2955) >> 6, si = ((ki >> 6) * 2955) >> 6, wr = (imul(kr, 81) + (kr >> 1)) | 0, wi = (imul(ki, 81) + (ki >> 1)) | 0; // how the closeness, 65536 to a step, and the angle, 2^32 to a turn, go from one LED to the next
  for (let y = 0; y < H; y++) {
    const n = 127 - y, [a, b] = turn(pr, pi, er[y], ei[y], 67108864), [c, d] = turn(qr, qi, er[y], ei[y], 67108864), [A, B] = turn(Pr, Pi, er[n], ei[n], 67108864), [C, D] = turn(Qr, Qi, er[n], ei[n], 67108864);
    const u0 = (turn(pr, pi, vr[y], vi[y], 16384)[0] - turn(Pr, Pi, vr[n], vi[n], 16384)[0] + s.du) | 0, q0 = (turn(qr, qi, vr[y], vi[y], 16384)[1] - turn(Qr, Qi, vr[n], vi[n], 16384)[1] + s.dq) | 0;
    let at = ((127 - 2 * y) * si + 63 * sr) >> 1, by = (imul(2 * y - 127, wr >> 1) + imul(63, wi >> 1)) | 0, la = s.since * FRONT + AHEAD + (((127 - 2 * y) * hy - 63 * hx) >> 1);
    for (let x = 0; x < W; x++, at -= sr, by = (by - wi) | 0, la += hx) {
      let i = at >> 16;
      if (split) { // how close they stand is the length of what e^-kz and e^kz come to together
        const m = max(1, sum[clip(i, -LAST, LAST) + LAST] + ((wheel[by >>> 24] * ((split * one) >> 13)) >> 12)), h = 31 - clz32(m), f = (h > 7 ? m >> (h - 7) : m << (7 - h)) & 127;
        i = (h - 16) * 64 + (s.lg[f] >> 10);
      }
      i = clip(i - LEAST, 0, MANY - 1);
      let u = (u0 + imul(a, tr[x]) - imul(b, ti[x])) | 0, q = (q0 + imul(d, tr[x]) + imul(c, ti[x])) | 0, v = 0;
      if (split) u = (u - imul(A, tr[63 - x]) + imul(B, ti[63 - x])) | 0, q = (q - imul(D, tr[63 - x]) - imul(C, ti[63 - x])) | 0;
      const flat = sheet[i];
      if (flat < 255) {
        const g = q >> 10, e = (g & 4095) * 3547 >> 12, o = abs((((u >> 10) - ((g >> 12) << 11) + 2048) & 4095) - 2048), m = max(0, o - reach), n = max(0, 2048 - o - reach), far = min(m * m + e * e, n * n + (3547 - e) * (3547 - e));
        if (far < lim[i] * lim[i]) v = clip(edge[i] - ((root(s, far) * room[i]) >> 18), 0, 256);
      }
      if (flat) v += ((glow[i] - v) * flat) >> 8;
      if (!v) { display.setPixel(x, y, DARK[0], DARK[1], DARK[2]); continue; }
      let h = hot[i];
      if (hole[i]) { // every eighth of them, as a hole
        const g = q >> 13, e = (g & 4095) * 3547 >> 12, o = abs((((u >> 13) - ((g >> 12) << 11) + 2048) & 4095) - 2048), far = min(o * o + e * e, (2048 - o) * (2048 - o) + (3547 - e) * (3547 - e));
        h += (hole[i] * clip((((1475 - (root(s, far) >> 6)) * room[i]) >> 10) + 128, 0, 256)) >> 8;
      }
      if (warm && la > 0) h += (wave[min(511, la >> 8)] * (hot[i] < 256 ? WARM : hot[i] > 332 ? 31 : WARM - (hot[i] - 256))) >> 8;
      const t = ink[min(511, h)], p = (n, l) => n + (((l - n) * v) >> 8);
      display.setPixel(x, y, p(DARK[0], t >>> 16), p(DARK[1], (t >> 8) & 255), p(DARK[2], t & 255));
    }
  }
}
