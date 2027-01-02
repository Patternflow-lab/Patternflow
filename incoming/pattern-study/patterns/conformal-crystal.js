// ===== Patternflow pattern =====
// Title:   Conformal Crystal
// Family:  conformal-crystal
// Idea:    Points that keep away from one another lie in a tray, and the tray
//          is tilted. On the high side a few violet ones are left, far apart
//          in the dark. The farther down, the closer they stand and the paler
//          they get, until they touch and run together into one white ridge.
//          Past the ridge there is no dark left between them. It is a bank of
//          honey coloured light now, and every eighth point of every eighth
//          row comes back in it as a dark round hole. So the same crystal
//          stands there twice, as points in the dark and as holes in the
//          light. The tray tips to another side about every six seconds, and
//          each time the ridge comes to stand a little higher or lower. Where
//          bright points slide fast they melt into plain light, and when they
//          slow down the crystal sets again.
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
// Knob 1: Tilt. How steep the tray is. Down here it lies nearly flat, and small violet points stand evenly over the whole dark panel. It opens halfway up, with a ridge across the middle. On the way to the top more and more of them crowd in, and up here the bank of light has well over half of it, and the holes in it are a honeycomb
// Knob 2: Size. How big a point is, and how much room it takes. Down here they are fine sand. It opens halfway up. On the way to the top they grow into balls, and up here the loners are as big as marbles and the ridge is a slope of pearls that get smaller and smaller
// Knob 3: Split. How much of the heap goes to the opposite side. Down here there is one. On the way up a second one comes in from the far corner, and up here the two are of a size and the dark between them has shrunk to two round eyes with a few loners in them
// Knob 4: Link. How far a point reaches for the next one in its row. Down here they are round. On the way up they stretch into dashes, and up here every row is one unbroken line that bends over into the ridge. The holes past it do the same and are dark furrows in the bank, and all the while the rows are drawn on towards the ridge

const W = 64, H = 128;
const { max, min, abs, floor, imul, clz32, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const PULL = 452985, STEEP = [3277, 42598, 32768]; // how much closer the points stand from one LED to the next, 2^24 to all of it, and what K1 makes of it, 16384 to one. It starts at so much. K1 adds so much to that and its square takes so much back
const ASIDE = 11469, BREATH = 1966, HEAVY = 2458, ACROSS = 2013000, MOST = 1510000; // it pulls that much harder across the panel, which is half as broad as it is high, that much harder and softer as the tray breathes, and that much harder at the end of K3, 16384 to one. And never more than this
const CROWD = [63, 16]; // how much closer they all stand for K1 and for K3, 2048 to twice as close
const CRUISE = 136000, GRIP = 3072, LEVEL = [-9437184, 320], CLIMB = 2000; // how fast the tray turns to where it is to be tipped, 2^32 to a round in a 1024th of a second, and how soon it has that speed, 2^20 to at once. And how high up the tray the ridge comes to stand each time, from so low to 65536 times so much higher, and how fast it goes there, 2^24 to twice as close
const DRIFT = 70000, HEAVE = 353793; // while it waits the tray goes on the same way at a round in 60 seconds, and it breathes once in 12, 2^32 to a round in a 1024th of a second
const STAY = [5000, 1700], HOP = [10923, 5461]; // how long until it tips again, at least and up to so much more, and how far round, 65536 to a turn
const ALONG = [1600, 560], ROLL = [96, 33, 64, 240]; // how fast the rows run along themselves and across, 2^22 to a point in a 1024th of a second, and how far K1 rolls them, and K3 and K4
const CALM = 1434, SHOVE = 5215, FLING = 330000, WARM = 102, FRONT = 58, AHEAD = 1536, AGAIN = 1024; // a tap: how long before the next counts in full, how far round the tray tips, how fast it sets off, how much hotter the wave is, 512 to the whole scale, how fast it runs, 256 to an LED in a 1024th of a second, how far ahead it starts, and how soon another may follow
const ROOM = [1340, 104858, 29491], GRAIN = [172, 100000, 93000], GROWN = 374; // from one point to the next where the tray pulls nothing, and from the middle of a point to its edge, 256 to an LED, with K2 down. And how often K2 doubles them by itself and by its square, 65536 to once. And the edge as it opens
const LEAST = -448, MANY = 1280, LAST = 832; // how close the points stand is counted in steps, 128 to twice as close, from so few and so many of them. With two heaps each is counted up to so many
const BLUR = [22, 86], SINK = [28, 120], STILL = [640, 1178], SOON = 600000; // points that pass an LED more often than three times a second run together into a sheet of light: from so much to so much of what the rows go in a second, 256 to all of it, the holes from so much to so much of what they go in the bank, and all of them from so close to so close where they hardly move, 256 to an LED. And how soon they do, and how soon they are points again, twice over: in a 6000th of this, or sooner the faster they were
const PROBE = [[3, 22, 41, 60], [6, 35, 64, 92, 121]]; // where on the panel it is measured how fast they go
const HOLE = [500, 760, 4033], DEEP = 113; // the holes in the sheet are of full size where the points stand so close and gone where they stand so far apart, and by how much they are hotter than the light around them, 512 to the whole scale
const INK = [[70, 40, 210], [140, 70, 245], [215, 150, 255], [255, 238, 245], [255, 232, 170], [255, 165, 20], [210, 118, 24], [84, 30, 116]], DARK = [4, 4, 10]; // from a loner to the bottom of the heap

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    at: 0, go: 0, high: 0, level: 0, rise: 0, lie: 0, want: 0, next: 0, way: 1, air: 0, along: 0, across: 0, calm: CALM, since: 8192, // which way the tray is tipped, how fast that changes and how the rows lie, 2^32 to a round
    two: new Int32Array(257), lg: new Int32Array(129), wave: new Uint8Array(512), wheel: new Int16Array(256), ink: new Uint32Array(512),
    room: new Uint16Array(MANY), soft: new Uint16Array(MANY), lim: new Uint16Array(MANY), hot: new Int16Array(MANY), tone: new Int16Array(MANY), sheet: new Uint8Array(MANY), glow: new Uint8Array(MANY), hole: new Uint8Array(MANY), sum: new Int32Array(LAST * 2 + 1), step: new Int32Array(W + 1),
    tr: new Int32Array(W), ti: new Int32Array(W), er: new Int32Array(H), ei: new Int32Array(H), vr: new Int32Array(H), vi: new Int32Array(H),
    seen1: -1, seen2: -1, seen3: -1, seen4: -1, seenv: -1, fast: [0, 0], brisk: [0, 0], was: new Int32Array(40), fresh: 1, p: new Int32Array(8), split: 0, link: 0, room0: 0, du: 0, dq: 0, hx: 0, hy: 0,
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let i = 0; i <= 128; i++) { // and how often a number has to be doubled
    let x = 16777216 + i * 131072, r = 0;
    for (let b = 32768; b; b >>= 1) { x = floor(x * x / 16777216); if (x >= 33554432) x = floor(x / 2), r += b; }
    s.lg[i] = i < 128 ? r : 65536;
  }
  for (let i = 0; i < 512; i++) s.wave[i] = i < 60 ? div(i * 255, 60) : (two(s, -(i - 60) * 1525) * 255) >> 14;
  for (let i = 0; i < 256; i++) s.wheel[i] = cosine(i * 256);
  for (let i = 0; i < 512; i++) {
    const u = i * 7, j = u >> 9, f = u & 511, c = (n) => INK[j][n] + div((INK[j + 1][n] - INK[j][n]) * f, 512);
    s.ink[i] = c(0) * 65536 + c(1) * 256 + c(2);
  }
  s.way = deal(s, 2) ? 1 : -1, s.air = deal(s, 65536) * 65536, s.along = deal(s, 65536) * 65536, s.across = deal(s, 65536) * 65536;
  const a = 49890 + deal(s, 7000) - 3500; // it opens with the heap at the bottom, and already on its way
  s.at = a * 65536, s.go = CRUISE * s.way, s.lie = (2716 * 65536 - (a - 49152) * 32768) >>> 0;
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
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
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
    s.want = (s.want + (HOP[0] + deal(s, HOP[1])) * s.way * 65536) >>> 0, s.next += STAY[0] + deal(s, STAY[1]), s.high = LEVEL[0] + deal(s, 65536) * LEVEL[1];
  }
  if (input && input.btnPressed && input.btnPressed[2]) {
    const c = div(s.calm * 16384, CALM);
    const ahead = clip(((s.want - s.at) | 0) >> 16, -16384, 16384) * s.way; // no farther than a quarter turn ahead, and no faster than that, however often it is tapped
    s.want = (s.want + ((SHOVE * ((c * min(16384, 16384 - ahead)) >> 14)) >> 14) * s.way * 65536) >>> 0, s.go += ((max(0, FLING - s.go * s.way) >> 6) * c >> 8) * s.way, s.calm = 0;
    if (s.since >= AGAIN) s.since = 0;
  }
  s.want = (s.want + DRIFT * s.way * t) >>> 0;
  const steps = (t >> 4) + 1;
  for (let n = 0, gone = 0; n < steps; n++) {
    const h = div(t * (n + 1), steps) - gone;
    gone += h, s.go += ((clip(((s.want - s.at) | 0) >> 10, -CRUISE, CRUISE) - s.go) >> 10) * ((GRIP * h) >> 10), s.at = (s.at + s.go * h) >>> 0, s.lie = (s.lie - (s.go * h >> 1)) >>> 0; // the rows turn half as far
  }
  s.rise += div((clip((s.high - s.level) >> 10, -CLIMB, CLIMB) - s.rise) * t, t + 300), s.level += s.rise * t;
  const gx = cosine(s.at >>> 16), gy = sine(s.at >>> 16);
  s.hx = gx >> 6, s.hy = gy >> 6; // the wave runs up the tray
  const across = min(16384, (gx * gx) >> 14), up = k1 >> 1, twice = (up * up) >> 15, steep = STEEP[0] + ((STEEP[1] * (up >> 1)) >> 14) - ((STEEP[2] * (twice >> 1)) >> 14); // no knob has a corner on its way, or the rows would run off all at once there
  const more = (((16384 + ((((across * across) >> 14) * ASIDE) >> 14)) * (16384 + ((sine(s.air >>> 16) * BREATH) >> 14)) >> 14) * (16384 + ((k3 >> 2) * HEAVY >> 14))) >> 14;
  const pull = (((PULL >> 4) * steep >> 14) * more) >> 10;
  const kr = clip(-(((pull >> 6) * gx) >> 8), -ACROSS, ACROSS), ki = clip(((pull >> 6) * gy) >> 8, -MOST, MOST);
  const { tr, ti, er, ei, vr, vi } = s;
  run([kr, ki], W / 2, (i, a, b, c, d) => { tr[32 + i] = c >> 8, ti[32 + i] = d >> 8; });
  run([-kr, -ki], W / 2, (i, a, b, c, d) => { tr[31 - i] = -c >> 8, ti[31 - i] = -d >> 8; });
  for (let i = 0; i < 32; i++) { // an LED and the one across from it are a sum and a difference, so the device can do two at once
    const a = (tr[i] + tr[63 - i]) >> 1, b = (tr[i] - tr[63 - i]) >> 1, c = (ti[i] + ti[63 - i]) >> 1, d = (ti[i] - ti[63 - i]) >> 1;
    tr[i] = a + b, tr[63 - i] = a - b, ti[i] = c + d, ti[63 - i] = c - d;
  }
  run([-ki, kr], H / 2, (i, a, b, c, d) => { er[63 - i] = a, ei[63 - i] = b, vr[63 - i] = -d, vi[63 - i] = c; });
  run([ki, -kr], H / 2, (i, a, b, c, d) => { er[64 + i] = a, ei[64 + i] = b, vr[64 + i] = d, vi[64 + i] = -c; });
  s.du = (s.along + k1 * ROLL[0] + k4 * ROLL[2]) | 0, s.dq = (s.across + k1 * ROLL[1] + (k4 + k3) * ROLL[3]) | 0;
  s.split = (2560 * k3 - (((k3 * (k3 >> 2)) >> 16) * 2048)) >> 14; // K3 sends the second heap in at once and ever a little slower
  s.link = k4 < 2621 ? k4 * 3 : 7864 + (((k4 - 2621) * 3221) >> 12); // and K4 does most in its first clicks
  const crowd = (k1 * CROWD[0] + k3 * CROWD[1]) >> 5, anew = crowd !== s.seen1 || k2 !== s.seen2 || k4 !== s.seen4;
  if (anew) s.seen1 = crowd, s.seen2 = k2, s.seen4 = k4, grade(s, two(s, -crowd), k2, s.link >> 2);
  const wide = max(64, (s.room0 * two(s, -s.level >> 8)) >> 14);
  // which way the rows go, and how many fit in an LED, 2^20 to one. The points of one row stand half a point on from those of the next
  const ar = div(cosine(s.lie >>> 16) * 16384, wide), ai = div(sine(s.lie >>> 16) * 16384, wide), cr = (ar >> 2) * 1182 >> 8, ci = (ai >> 2) * 1182 >> 8;
  [ar, ai, cr, ci].forEach((c, i) => { s.p[i] = floor(c * (16384 - s.split) / 16384), s.p[i + 4] = floor(c * s.split / 16384); });
  s.sr = ((kr >> 6) * 2955) >> 6, s.si = ((ki >> 6) * 2955) >> 6, s.wr = (imul(kr, 81) + (kr >> 1)) | 0, s.wi = (imul(ki, 81) + (ki >> 1)) | 0; // how the closeness, 65536 to a step, and the angle, 2^32 to a turn, go from one LED to the next
  if (s.split !== s.seen3) {
    s.seen3 = s.split;
    const a = ((16384 - s.split) * (16384 - s.split)) >> 14, b = (s.split * s.split) >> 14;
    if (s.split) for (let i = -LAST; i <= LAST; i++) s.sum[i + LAST] = part(s, i, a) + part(s, -i, b);
  }
  follow(s, t).forEach((fast, i) => { s.brisk[i] += div((fast - s.brisk[i]) * t, t + div(SOON, max(6000, s.brisk[i]))), s.fast[i] += div((s.brisk[i] - s.fast[i]) * t, t + div(SOON, max(6000, s.fast[i]))); }); // twice through the same delay, so that it neither starts nor ends at once
  s.fresh = 0;
  const v = (max(s.fast[0], 1706) >> 6) * 4096 + (max(s.fast[1], 1706) >> 6); // slower than that nothing runs together that does not anyway
  if (anew || v !== s.seenv) s.seenv = v, melt(s);
}
function part(s, i, w) { // w times 2 to the i 64ths, 65536 to one
  const m = (s.two[(i & 63) * 4] * w) >> 13, h = i >> 6;
  return h < 0 ? m >> -h : m << h;
}
function grade(s, tight, k2, link) { // what a point is like at each distance from the next
  const up = k2 >> 4, twice = (up * up) >> 12, grow = ([from, once, more]) => (from * two(s, ((once * up) >> 12) + ((more * twice) >> 12))) >> 14, room = grow(ROOM), grain = grow(GRAIN);
  const full = (room * tight) >> 14, from = lg(s, full), small = lg(s, GROWN) - lg(s, grain), fat = (grain * two(s, div(lg(s, room) - lg(s, 1536), 5))) >> 14; // a point far from the rest is a little bigger
  const cold = ((from + lg(s, room)) >> 1) - 532955 + (small > 0 ? (small * 282) >> 8 : (small * 154) >> 8); // where a big point is white a small one is still violet
  const even = (512 * (16384 + tight)) >> 15;
  s.room0 = full;
  for (let i = MANY - 2; i >= 0; i -= 2) {
    const far = -(i + LEAST) * 512, sp = clip((full * two(s, far)) >> 14, 1, 65535), r = min((fat * two(s, div(far, 5))) >> 14, (grain * 410) >> 8), q = min(8192, div(r * 4096, sp));
    const hot = clip(512 - (((cold - (i + LEAST) * even) >> 6) * 8855 >> 16), 0, 511);
    const over = min(16384, (((q * q) >> 10) * 929 >> 8) + (((q * link) >> 14) * 2365 >> 8)); // how much of the panel the points cover there
    s.room[i] = sp, s.hot[i] = hot;
    const lim = min(2900, div((r + 128) * 4096, sp)), led = min(8192, div(1048576, sp)); // how far from its middle a point ends and how broad an LED is, 4096 to the way to the next point
    s.lim[i] = lim, s.soft[i] = min(65535, div(536870912, max(1, (lim * lim * 3) >> 2, (2 * lim - led) * led))); // and its edge takes one LED
    const part = lg(s, max(1, over)) - 917504; // and how bright they are where they run together: near the ridge nearly as bright as a point, farther out as bright as they are on the whole
    s.glow[i] = min(255, two(s, div(part * (31 + ((apart(sp, STILL[0], STILL[1], 1949) * 84) >> 8)), 256)) >> 6);
    for (const list of [s.room, s.lim, s.soft, s.hot, s.glow]) list[i + 1] = (list[i] + list[i < MANY - 2 ? i + 2 : i]) >> 1; // the step between lies halfway
  }
}

const turn = (a, b, c, d, n) => [floor((a * c - b * d) / n), floor((a * d + b * c) / n)];
function row(s, y) { // what is the same for a whole row of LEDs
  const n = 127 - y, [pr, pi, qr, qi, Pr, Pi, Qr, Qi] = s.p, { er, ei, vr, vi } = s;
  return [...turn(pr, pi, er[y], ei[y], 67108864), ...turn(qr, qi, er[y], ei[y], 67108864), ...turn(Pr, Pi, er[n], ei[n], 67108864), ...turn(Qr, Qi, er[n], ei[n], 67108864),
    (turn(pr, pi, vr[y], vi[y], 16384)[0] - turn(Pr, Pi, vr[n], vi[n], 16384)[0] + s.du) | 0, (turn(qr, qi, vr[y], vi[y], 16384)[1] - turn(Qr, Qi, vr[n], vi[n], 16384)[1] + s.dq) | 0];
}
const near = (s, x, y) => (((127 - 2 * y) * s.si + 63 * s.sr) >> 1) - x * s.sr + (s.split ? 0 : s.level >> 1);
const bend = (s, x, y) => (imul(2 * y - 127, s.wr >> 1) + imul(63, s.wi >> 1) - imul(x, s.wi)) | 0;
function both(s, i, by) { // how close they stand with two heaps is the length of what e^-kz and e^kz come to together
  const m = max(1, s.sum[clip(i, -LAST, LAST) + LAST] + ((s.wheel[by >>> 24] * ((s.split * (16384 - s.split)) >> 13)) >> 12)), h = 31 - clz32(m), f = (h > 7 ? m >> (h - 7) : m << (7 - h)) & 127;
  return clip((h - 16) * 64 + (s.lg[f] >> 10) + (s.level >> 17) - LEAST, 0, MANY - 1);
}
function follow(s, t) { // how fast the rows go over the panel, 256 to an LED a second, where they go fastest: by themselves, and in the bank
  let most = 0, deep = 0, j = 0;
  for (const y of PROBE[1]) {
    const [a, b, c, d, A, B, C, D, u0, q0] = row(s, y);
    for (const x of PROBE[0]) {
      const i = s.split ? both(s, near(s, x, y) >> 16, bend(s, x, y)) : clip((near(s, x, y) >> 16) - LEAST, 0, MANY - 1);
      let u = (u0 + imul(a, s.tr[x]) - imul(b, s.ti[x])) | 0, q = (q0 + imul(d, s.tr[x]) + imul(c, s.ti[x])) | 0;
      if (s.split) u = (u - imul(A, s.tr[63 - x]) + imul(B, s.ti[63 - x])) | 0, q = (q - imul(D, s.tr[63 - x]) - imul(C, s.ti[63 - x])) | 0;
      const go = max(abs((u - s.was[j]) | 0), abs((q - s.was[j + 1]) | 0)) >> 8; // 2^14 to a point
      const room = s.room[i], far = (min(go, 65536) * min(room, 8192)) >> 14;
      most = max(most, (far * clip(7424 - room, 0, 4096)) >> 12); // where the points stand far apart it does not matter how fast they are
      if (room < HOLE[1]) deep = max(deep, far);
      s.was[j++] = u, s.was[j++] = q;
    }
  }
  return s.fresh || !t ? [0, 0] : [div(min(most, 8192) * 1024, t), div(min(deep, 8192) * 1024, t)];
}
function apart(room, lo, hi, by) { // from 0 where they run together to 256 where each stands by itself
  const g = clip(((min(room, hi) - lo) * by) >> 12, 0, 256);
  return (g * g * (768 - 2 * g)) >> 16;
}
function melt(s) {
  const f = max(s.fast[0], 1706), h = max(s.fast[1], 1706), e = (h * SINK[0]) >> 8, g = max(e + 64, (h * SINK[1]) >> 8), last = div(1048576, g - e), a = max(STILL[0], f * 7 >> 8), b = max(STILL[1], f * 17 >> 8), c = (f * BLUR[0]) >> 8, d = max(c + 64, (f * BLUR[1]) >> 8), by = div(1048576, b - a), per = div(1048576, d - c);
  for (let i = MANY - 2; i >= 0; i -= 2) {
    const room = s.room[i], hot = s.hot[i], still = 256 - apart(room, a, b, by), quick = 256 - apart(room, c, d, per); // a dim point is no flash, and it stays. The paler it is the less of it is left
    const sheet = s.sheet[i] = min(255, max(still, (quick * min(256, hot * 2)) >> 8));
    s.tone[i] = max(0, hot - (((255 - s.glow[i]) * sheet) >> 8)); // thin light is no dull white, it is the violet before
    const open = ((still * clip(((hot - 190) * 3) >> 1, 0, 256)) >> 8) * (256 - apart(room, HOLE[0], HOLE[1], HOLE[2])) >> 8; // the holes come out of the white little by little
    s.hole[i] = (((DEEP * open) >> 8) * (16 + ((apart(room * 8, e, g, last) * 240) >> 8))) >> 8; // and while they are fast they are faint
    for (const list of [s.sheet, s.tone, s.hole]) list[i + 1] = (list[i] + list[i < MANY - 2 ? i + 2 : i]) >> 1;
  }
}

export function draw(display, params) {
  const s = params.st, { room, soft, lim, hot, tone, sheet, glow, hole, step, ink, wave, tr, ti, split, hx, hy, sr, wi } = s;
  const reach = s.link >> 5, stretch = (s.link * 5) >> 8, thin = (1475 - (s.link >> 7)) ** 2, warm = s.since < 2600;
  for (let y = 0; y < H; y++) {
    const [a, b, c, d, A, B, C, D, u0, q0] = row(s, y);
    let at = near(s, 0, y), by = bend(s, 0, y), la = s.since * FRONT + AHEAD + (((127 - 2 * y) * hy - 63 * hx) >> 1);
    if (split) { // for every other LED, and the one between lies halfway
      for (let x = 0; x <= W; x += 2, at -= 2 * sr, by = (by - 2 * wi) | 0) step[x] = both(s, at >> 16, by);
      for (let x = 1; x < W; x += 2) step[x] = (step[x - 1] + step[x + 1]) >> 1;
    }
    for (let x = 0; x < W; x++, la += hx) {
      const i = split ? step[x] : clip((at - x * sr >> 16) - LEAST, 0, MANY - 1);
      let u = (u0 + imul(a, tr[x]) - imul(b, ti[x])) | 0, q = (q0 + imul(d, tr[x]) + imul(c, ti[x])) | 0, v = 0;
      if (split) u = (u - imul(A, tr[63 - x]) + imul(B, ti[63 - x])) | 0, q = (q - imul(D, tr[63 - x]) - imul(C, ti[63 - x])) | 0;
      const flat = sheet[i];
      if (flat < 255) {
        const g = (q >> 10) + 2048, l = lim[i], e = abs((g & 4095) - 2048) * 3547 >> 12, o = abs((((u >> 10) - ((g >> 12) << 11) + 2048) & 4095) - 2048); // from the nearest row, and along it from the nearest point
        let far = max(0, o - reach) ** 2 + e * e;
        if (l > 1773) far = min(far, max(0, 2048 - o - reach) ** 2 + (3547 - e) * (3547 - e)); // big ones reach over from the next row
        v = min(256, ((max(0, l * l - far) >> 4) * soft[i]) >> 17);
      }
      if (flat) v += ((glow[i] - v) * flat) >> 8;
      let h = tone[i];
      if (hole[i]) { // every eighth of them, as a hole
        const g = (q >> 13) + 2048, e = abs((g & 4095) - 2048) * 3547 >> 12, o = max(0, abs((((u >> 13) - ((g >> 12) << 11) + 2048) & 4095) - 2048) - stretch);
        h += (hole[i] * clip((((thin - o * o - e * e) >> 8) * room[i] * 11 >> 16) + 128, 0, 256)) >> 8;
      }
      if (warm && la > 0) h += (wave[min(511, la >> 8)] * clip(WARM + 150 - hot[i], 0, WARM)) >> 8;
      const t = ink[min(511, h)], p = (n, l) => n + (((l - n) * v) >> 8);
      display.setPixel(x, y, p(DARK[0], t >>> 16), p(DARK[1], (t >> 8) & 255), p(DARK[2], t & 255));
    }
  }
}
