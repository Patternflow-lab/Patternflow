// ===== Patternflow pattern =====
// Title:   Current Crowding
// Family:  current-crowding
// Idea:    The whole panel is one thin lit plate. Light runs across it from
//          side to side, and it is as bright as the light is dense. Cuts open
//          in it where they are, out of nothing. Light can not cross a cut and
//          has to go round its two ends, so it piles up there until it burns
//          white, and on both sides of the middle it is dusk. What one cut
//          turns away the others get, so when a long one tears open the light
//          shifts all over the plate, and a cut that lies in the dusk of
//          another hardly grows. A cut runs the faster the more light it
//          holds up. Then it zips shut from one end and the light floods back.
//          (Current in a sheet of metal does this round a slit, and thin
//          films burn out at the ends of their cracks. The flow round one flat
//          ellipse is exact, how the cuts share it is worked out from three
//          places along each. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 814, sheet 816
// Round:   816
// ===============================
// @matrix 64x128
// @knobs Rank=-1..1, Cut=0..4, Threads=0..1, Carry=0.06..1
// Buttons: K3 tap yanks the plate. Every cut gapes and runs, or snaps shut if it is wide open already, and springs back
//
// Knob 1: Rank. How the cuts fall in line. In the middle they lie where they happened. On the way down they file in end to end, down there they are one long seam down the panel, and the light squeezes through between every two. On the way up they step side by side, and up there they stand in a rank and the light has to wind in between them
// Knob 2: Cut. How deep the plate is cut. Down here there are only nicks in a whole bright plate. On the way up they lengthen and gape, and up there the plate is mostly black openings with bright necks between them
// Knob 3: Threads. How far the light is combed into threads. Down here it is one smooth glow. From the first click lines show in it that run the way the light runs, and by the middle they stand on black. They bend round every cut and bunch at its ends. From there on every other one goes out where it is, and up there a handful of threads hang wide apart
// Knob 4: Carry. Whether a cut stops the light or carries it. Down here it is a black gap in a lit plate. On the way up the plate goes dark and the cuts fill with light. From a third up they run on as well and light wells out of their ends, and up there they are long wires that burn in the dark and reach for one another
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL, ROWS = 8; // how many cuts, how far apart the LEDs are at which the light is worked out, and how many rows of those are kept. Between them it runs on straight, except beside a cut
const LIE = 11786, STRAY = 3760, SWING = 4000, TIDE = 2700; // which way the cuts lie, 65536 to all round, how far apart two may lie, how far the light swings to either side of straight across them, and how fast, 65536 to there and back in a second
const SHORT = [112, 96, 432], BAND = 20, LONG = 1750; // how far a cut runs to each side of where it starts, 16 to an LED: at least, what chance adds and what luck adds, how far down the panel from its own place it may start, LEDs, and how far it runs once it carries all the light it can, 1024 to that
const SLOW = 80, FAST = 736, MOST = 1760, BRAKE = 100; // how fast an end runs, 16 to an LED: when no light is held up, what the light adds, and at most, in a second, and how soon it stops, 1024 to a second
const HOLD = [1300, 3000], WAIT = [100, 2400], FIRST = [500, 1500, 60, 2300, 1000, 1900], ZIP = 700; // how long a cut stays, at least and what chance adds, how long until the next, at least and what bad luck adds, and until each of the first, 1024 to a second, and how fast it zips shut, LEDs in a second, 16 to one
const SEAM = [376, 154], RANK = [228, 464, 320], DRAWN = 400; // the place of each cut end to end: how far from one to the next and how long to each side. And side by side: how far apart, how long and how far every other one is shifted, 16 to an LED, and how much shorter they are halfway there, 1024 to all
const THIN = 5, EDGE = 154; // half the width of a hairline, 16 to an LED, and how far past its edge a cut still darkens, 256 to an LED
const TIP = 64, BENT = 112, REACH = 112; // how far from the end of a cut every LED is worked out, how far the light bows between four corners, and how far every corner is worked out, 16 to an LED
const YANK = 150, PULL = 1900, SPRING = 80, REST = 11, GAPE = 130, SHARE = 60; // how long a tap pulls, 1024 to a second, how hard, how hard it is pulled back and how soon it is at rest, how long a cut takes to gape when more light meets it, and how long the light takes to find its way round, 1024 to a second
const STEPS = 1408, ONE = 768, PITCH = 54, DENSE = 2248, TRAIL = 92, GONE = 327; // how many steps of light the tables have, 64 to twice as much, which of them the light in a whole plate is, how close the threads lie, 256 to every other LED, from where on they run together because they are closer than the LEDs, and how far a thread may run ahead of where it was, 1024 to a second ago, before it smears to nothing, 1214 to the next thread
const COLOURS = [[0, 0, 0], [20, 0, 90], [90, 40, 220], [215, 170, 255], [255, 245, 250], [255, 190, 60]]; // what a fifth more of the light each time looks like

const BOW = [0, 3, 4, 3];

let sr = 0, si = 0, gr = 0, gi = 0; // what bend() found

export function setup(params) {
  const cuts = () => new Int32Array(N), nodes = () => new Int32Array(ROWS * N * NX), rows = () => new Int32Array(ROWS * NX), squares = () => new Uint8Array(NY * (NX - 1)), leds = () => new Int32Array(CELL * CELL);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, tide: 0, tap: 0, way: 1, off: 0, push: 0, jx: 0, jy: 0, carry: 0,
    hx: cuts(), hy: cuts(), dev: cuts(), l0: cuts(), l1: cuts(), g0: cuts(), g1: cuts(), shut: cuts(), hold: cuts(), wait: cuts(), side: cuts(), zip: cuts(), // each cut: where it starts, how it lies, how far it may run each way and how far it has, 65536 to all of it, whether it is on its way shut, and how long it stays
    x: cuts(), y: cuts(), c: cuts(), q: cuts(), e0: cuts(), e1: cuts(), m: cuts(), a: cuts(), b: cuts(), f: cuts(), foc: cuts(), core: cuts(), glow: cuts(), pa: cuts(), pb: cuts(), full: cuts(), met: cuts(), pn: cuts(), pt: cuts(), e: cuts(), o: cuts(), ka: cuts(), kb: cuts(), ia: cuts(), ib: cuts(), // and in this frame: its place, its ends, its middle, half its length and width, where its light bends round, how much of a cut it is yet, how much light meets it across and along, 1024 to one, and what that does to the plate
    vx: nodes(), vy: nodes(), v: nodes(), sx: rows(), sy: rows(), sv: rows(), // what each cut does to the light at a few rows of the lattice, and all of them together
    trail: new Int32Array((NY + 1) * NX), sharp: rows(), lag: 0, blur: 1024, combing: false, // where the threads were a moment ago, 16 to one, and how sharp they are, 256 to all
    near: squares(), bent: squares(), split: squares(), over: squares(), deep: squares(), // what the cuts do to each square, a bit for each cut: it ends there or close by, it runs on through, it darkens some of the square or the whole
    px: leds(), py: leds(), pv: leds(), ps: leds(), hole: leds(), wire: leds(), // and the sixteen LEDs of one square
    roots: new Int32Array(226), back: new Int32Array(226), dome: new Int32Array(65), light: new Int32Array(STEPS), comb: new Int32Array(STEPS), thread: new Int32Array(512), lit: -1, combed: -1,
    red: new Uint8Array(1024), green: new Uint8Array(1024), blue: new Uint8Array(1024),
  };
  for (let i = 0; i < 226; i++) s.roots[i] = slow((i + 32) * 8388608), s.back[i] = div(1073741824, s.roots[i]); // the root of every 8388608th number, and one over it
  for (let i = 0; i <= 64; i++) s.dome[i] = slow((4096 - i * i) * 16); // 256 to all
  for (let i = 0; i < 1024; i++) {
    const at = i * 5, n = min(4, at >> 10), f = at - n * 1024, [p, q] = [COLOURS[n], COLOURS[n + 1]];
    s.red[i] = p[0] + (((q[0] - p[0]) * f) >> 10), s.green[i] = p[1] + (((q[1] - p[1]) * f) >> 10), s.blue[i] = p[2] + (((q[2] - p[2]) * f) >> 10);
  }
  s.tide = deal(s, 65536) * 256;
  for (let i = 0; i < N; i++) {
    start(s, i);
    s.wait[i] = FIRST[i]; // the plate is whole when it opens
  }
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function slow(n) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function root(roots, n) { // of anything under 2147483648, by a table and straight on between its steps
  if (n <= 0) return 0;
  const by = (Math.clz32(n) - 1) & 30, m = n << by, i = (m >> 23) - 32;
  return (roots[i] + (((roots[i + 1] - roots[i]) * ((m >> 15) & 255)) >> 8)) >> (by >> 1);
}
function start(s, i) { // a new cut, as far from the others as chance finds
  let best = -1;
  for (let n = 0; n < 8; n++) {
    const x = 96 + deal(s, 832), y = clip(((2 * i + 1) * H * 8) / N - BAND * 16 + deal(s, BAND * 32), 96, H * 16 - 96) | 0;
    let far = 99999;
    for (let l = 0; l < N; l++) if (l !== i && s.l0[l]) far = min(far, gap(s, l, x, y));
    if (far > best) best = far, s.hx[i] = x, s.hy[i] = y;
  }
  const luck = deal(s, 256), late = deal(s, 256), run = SHORT[0] + ((luck * luck * SHORT[2]) >> 16);
  s.x[i] = s.hx[i], s.y[i] = s.hy[i];
  s.dev[i] = deal(s, STRAY) - (STRAY >> 1), s.l0[i] = run + deal(s, SHORT[1]), s.l1[i] = run + deal(s, SHORT[1]);
  s.g0[i] = s.g1[i] = s.shut[i] = s.zip[i] = 0, s.hold[i] = HOLD[0] + deal(s, HOLD[1]), s.wait[i] = WAIT[0] + ((late * late * WAIT[1]) >> 16), s.side[i] = deal(s, 2);
  s.pn[i] = s.pt[i] = 300, s.met[i] = 8000;
}
function gap(s, l, x, y) { // how far a place is from cut l, near enough, 16 to an LED
  const dx = x - s.x[l], dy = y - s.y[l], u = max(0, mag(((dx * s.c[l] + dy * s.q[l]) >> 14) - s.m[l]) - s.a[l]), v = max(0, mag((dy * s.c[l] - dx * s.q[l]) >> 14) - s.b[l]);
  return max(u, v) + ((min(u, v) * 3) >> 3);
}
function bend(s, x, y, l) { // the flow round cut l, of which the light bends round f, at x along it and y across, 16 to an LED: the root of z times z less f, 128 to an LED, less z, and z over that root, less one, 1024 to one
  const { roots, back } = s;
  const ar = x * x - y * y - s.f[l], ai = mag(2 * x * y), ma = max(mag(ar), s.core[l]), z = Math.clz32(ma | ai), p = (ma << z) >>> 17, q = (ai << z) >>> 17;
  const n = p * p + q * q, h = (n >> 23) - 32, t = (n >> 15) & 255, r0 = roots[h], b0 = back[h];
  const r = ((r0 + (((roots[h + 1] - r0) * t) >> 8)) << 10) >> (z - 7), by = b0 + (((back[h + 1] - b0) * t) >> 8);
  const n2 = (r + ma) << 5, z2 = (Math.clz32(n2) - 1) >> 1, m = n2 << (z2 * 2), h2 = (m >> 23) - 32, t2 = (m >> 15) & 255, r2 = roots[h2], b2 = back[h2];
  const big = (r2 + (((roots[h2 + 1] - r2) * t2) >> 8)) >> z2, small = ((ai >> (10 - z2)) * (b2 + (((back[h2 + 1] - b2) * t2) >> 8))) >> 15;
  const u = ar < 0 ? small : big, v = ar < 0 ? big : small;
  const a = x < 0 ? -u : u, b = y < 0 ? -v : v, c = x * 8 - a, d = y * 8 - b, k = 28 - z;
  sr = -c, si = -d;
  gr = (((c * a + d * b) >> k) * by) >> 15, gi = (((d * a - c * b) >> k) * by) >> 15;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const w = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), to = i === 0 ? (w + 65536) >> 1 : i === 1 ? w >> 2 : i === 2 ? w : Math.floor(max(0, w - 3932) * 65536 / 61604), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (input.btnPressed[2]) s.tap = YANK, s.way = s.k[1] > 40000 ? -1 : 1;
  for (let n = t; n > 0; ) {
    const h = min(n, 10);
    n -= h;
    if (s.tap > 0) s.push += s.way * PULL * h;
    s.tap = max(0, s.tap - h);
    s.push -= ((s.off >> 10) * SPRING + (s.push >> 10) * REST) * h, s.off += (s.push >> 10) * h;
  }
  if (!s.tap && mag(s.off) < 1100 && mag(s.push) < 4000) s.off = s.push = 0;
  s.tide = (s.tide + TIDE * 256 * t / 1024) & 16777215;
  const rank = (s.k[0] - 32768) >> 5, rk = mag(rank), cut = clip((s.k[1] >> 6) + (s.off >> 6), 0, 1200), carry = ((s.k[3] >> 6) * (1946 - (((s.k[3] >> 6) * 922) >> 10))) >> 10; // 1024 to all
  const cc = (cut * cut) >> 10, bare = 307 + cut + ((cc * 768) >> 10), long = bare + ((max(0, LONG - bare) * clip((((s.k[3] >> 6) - 330) * 1511) >> 10, 0, 1024)) >> 10), wide = 15 + (cut >> 4) + ((max(0, cut - 512) * 330) >> 10), lay = rank < 0 ? min(1147, 461 + ((long * 563) >> 10)) : bare;
  const lc = sine(LIE + 16384), lq = sine(LIE), slim = 1024 - ((((rk * (1024 - rk)) >> 10) * DRAWN) >> 8); // they draw in while they pass one another
  for (let i = 0; i < N; i++) {
    const th = (LIE + ((s.dev[i] * (1024 - rk)) >> 10)) & 65535, c = sine((th + 16384) & 65535), q = sine(th);
    const n = 2 * i + 1 - N; // which of the places in line is its own, in halves from the middle
    const px = W * 8 + (rank < 0 ? (n * SEAM[0] * lc) >> 15 : (-n * RANK[0] * lq + (i & 1 ? 2 : -2) * RANK[2] * lc) >> 15), py = H * 8 + (rank < 0 ? (n * SEAM[0] * lq) >> 15 : (n * RANK[0] * lc + (i & 1 ? 2 : -2) * RANK[2] * lq) >> 15);
    s.c[i] = c, s.q[i] = q, s.x[i] = s.hx[i] + (((px - s.hx[i]) * rk) >> 10), s.y[i] = s.hy[i] + (((py - s.hy[i]) * rk) >> 10);
    const own = ((rank < 0 ? SEAM[1] : RANK[1]) * lay) >> 10, m0 = (s.l0[i] * long) >> 10, m1 = (s.l1[i] * long) >> 10, t0 = ((m0 + (((own - m0) * rk) >> 10)) * slim) >> 10, t1 = ((m1 + (((own - m1) * rk) >> 10)) * slim) >> 10;
    if (s.wait[i] > 0) s.wait[i] -= t;
    else if (!s.shut[i]) {
      const held = (((s.pn[i] * s.pn[i]) >> 10) * (1024 - carry) + ((s.pt[i] * s.pt[i]) >> 10) * carry) >> 10; // how much light it holds up
      const run = min(MOST, SLOW + ((((held * FAST) >> 10) * root(s.roots, (s.a[i] + 8) * 6554)) >> 10)) * t; // 16384 to an LED
      const r0 = 65536 - s.g0[i], r1 = 65536 - s.g1[i]; // and it slows down over the last of its way
      s.g0[i] += min(min(r0, 24 + div(r0 * t, t + BRAKE)), div(((run * free(s, i, s.e0[i] - 32)) >> 8) * 64, t0)), s.g1[i] += min(min(r1, 24 + div(r1 * t, t + BRAKE)), div(((run * free(s, i, s.e1[i] + 32)) >> 8) * 64, t1));
      s.hold[i] -= s.g0[i] + s.g1[i] > 124000 ? t : (t + 2) >> 2;
      if (s.hold[i] < 0) s.shut[i] = 1;
    } else {
      s.zip[i] = min(1024, s.zip[i] + t);
      const by = div(((ZIP * s.zip[i]) >> 10) * t * 64, s.side[i] ? t0 : t1);
      if (s.side[i]) s.g0[i] -= by;
      else s.g1[i] -= by;
    }
    const e0 = -((t0 * (s.g0[i] >> 2)) >> 14), e1 = max(e0, (t1 * (s.g1[i] >> 2)) >> 14), across = mag(s.pn[i]), along = mag(s.pt[i]), more = max(across, along) + ((min(across, along) * 3) >> 3), to = clip(more, 500, 1740);
    s.met[i] += div((to * 16 - s.met[i]) * t, t + GAPE);
    s.e0[i] = e0, s.e1[i] = e1, s.m[i] = (e0 + e1) >> 1;
    if (s.shut[i] && e1 - e0 < 4) start(s, i), s.e0[i] = s.e1[i] = s.m[i] = 0;
    const a = s.a[i] = max(11, (e1 - e0) >> 1), b = s.b[i] = min((a * 5) >> 3, THIN + ((((a * wide) >> 10) * s.met[i]) >> 14));
    s.f[i] = a * a - b * b, s.foc[i] = root(s.roots, s.f[i]), s.core[i] = (s.f[i] >> 7) + 64, s.full[i] = min(1024, (e1 - e0) * 21), s.ia[i] = div(1048576, a), s.ib[i] = div(1048576, b);
    const k = (div(a * 1024, a - b) * s.full[i]) >> 10;
    s.ka[i] = (k * carry) >> 10, s.kb[i] = (k * (1024 - carry)) >> 10;
  }
  const flow = (LIE - 16384 + ((sine(s.tide >> 8) * SWING) >> 14) + ((carry * 12500) >> 10)) & 65535; // with the cuts carrying, along them
  s.jx = sine((flow + 16384) & 65535) >> 4, s.jy = sine(flow) >> 4, s.carry = carry;
  for (let i = 0; i < N; i++) { // what light meets each: the plate's own and what the others turn its way
    let vx = s.jx * 3, vy = s.jy * 3;
    const c = s.c[i], q = s.q[i];
    for (let l = 0; l < N; l++) {
      if (l === i || !s.full[l]) continue;
      for (let h = -1; h < 2; h++) {
        const u = s.m[i] + ((h * s.a[i] * 5) >> 3), dx = s.x[i] + ((u * c) >> 14) - s.x[l], dy = s.y[i] + ((u * q) >> 14) - s.y[l];
        const n = ((dx * s.c[l] + dy * s.q[l]) >> 14) - s.m[l], w = (dy * s.c[l] - dx * s.q[l]) >> 14, off = min(64, max(mag(n) - s.a[l], mag(w) - s.b[l])); // where one slides over another what it does fades, so that nothing leaps
        if (off <= 0) continue;
        bend(s, n, w, l);
        const e = s.e[l], o = s.o[l], r = clip(gr, -2000, 2000), m = clip(gi, -2000, 2000);
        vx += (((r * e + m * o) >> 10) * off) >> 6, vy += (((r * o - m * e) >> 10) * off) >> 6;
      }
    }
    const by = s.on ? div(t * 256, t + SHARE) : 256;
    s.pn[i] += ((clip(div((vy * c - vx * q) >> 14, 3), -2250, 2250) - s.pn[i]) * by) >> 8, s.pt[i] += ((clip(div((vx * c + vy * q) >> 14, 3), -2250, 2250) - s.pt[i]) * by) >> 8;
  }
  for (let i = 0; i < N; i++) {
    const a = s.pa[i] = (s.pt[i] * s.ka[i]) >> 10, b = s.pb[i] = (s.pn[i] * s.kb[i]) >> 10;
    s.glow[i] = min(1434, mag(s.pt[i])) * carry;
    s.e[i] = (a * s.c[i] - b * s.q[i]) >> 14, s.o[i] = (a * s.q[i] + b * s.c[i]) >> 14;
  }
  s.lag = div(t * 256, t + TRAIL), s.on = 1;
}
function free(s, i, u) { // how far an end may go on, 256 to at full speed. It stops short of another cut
  const x = s.x[i] + ((u * s.c[i]) >> 14), y = s.y[i] + ((u * s.q[i]) >> 14);
  let far = 9999;
  for (let l = 0; l < N; l++) if (l !== i && s.e1[l] - s.e0[l] > 24) far = min(far, gap(s, l, x, y));
  return clip((far - 40) * 5, 0, 256);
}
function lattice(s, j, lines) { // what each cut does to the light at rows j + 1 and j + 2 of the lattice, and all of them together. j is even
  const { vx, vy, v, sx, sy, sv, jx, jy } = s;
  for (let r = max(0, j + 1); r < j + 3; r++)
    for (let i = 0, o = (r & (ROWS - 1)) * NX; i < NX; i++, o++) sx[o] = jx, sy[o] = jy, sv[o] = (jx * (r * CELL - 64) - jy * (i * CELL - 32)) >> 3;
  for (let l = 0; l < N; l++) {
    if (!s.full[l]) continue;
    const c = s.c[l], q = s.q[l], e = s.e[l], w = s.o[l], pa = s.pa[l], pb = s.pb[l], inner = s.foc[l] - REACH, outer = s.foc[l] + REACH;
    for (let kind = 0; kind < 5; kind++) { // every other one both ways first, then the ones in the middle of four of those, then the ones between two
      const row = kind === 0 ? (j < 0 ? 0 : -1) : kind === 1 ? j + 4 : kind === 2 ? j + 3 : kind === 3 ? j + 2 : j + 1, odd = kind === 2 || kind === 3 ? 1 : 0;
      if (row < 0 || row > NY) continue;
      const at = (r) => ((r & (ROWS - 1)) * N + l) * NX, o = at(row), a = at(max(0, row - 1)), b = at(row + 1), dy = row * CELL * 16 - s.y[l], sc = c * CELL * 32, sq = q * CELL * 32;
      const strip = ((64 * (kind === 2 ? mag(c) + mag(q) : max(mag(c), mag(q)))) >> 14) + 4, first = kind < 2 || (kind === 3 && (row === 0 || row === NY)) ? 99 : kind === 4 ? 1 : 0, last = kind === 4 ? NX - 1 : NX; // the ones at the edge have no four neighbours
      let x = dy * q - s.x[l] * c - s.m[l] * 16384 + odd * (sc >> 1), y = dy * c + s.x[l] * q - odd * (sq >> 1);
      for (let i = odd, p = o + odd; i < NX; i += 2, p += 2, x += sc, y -= sq) {
        const au = mag(x >> 14), av = mag(y >> 14);
        if (i >= first && i < last && (av >= REACH || au >= outer || (av >= strip && au <= inner))) { // far enough from its ends the light is what the four round about have between them
          const [f, g, h, k] = kind === 2 ? [a + i - 1, a + i + 1, b + i - 1, b + i + 1] : [a + i, b + i, p - 1, p + 1];
          vx[p] = (vx[f] + vx[g] + vx[h] + vx[k]) >> 2, vy[p] = (vy[f] + vy[g] + vy[h] + vy[k]) >> 2;
          if (lines) v[p] = (v[f] + v[g] + v[h] + v[k]) >> 2;
          continue;
        }
        bend(s, x >> 14, y >> 14, l);
        vx[p] = (gr * e + gi * w) >> 10, vy[p] = (gr * w - gi * e) >> 10;
        if (lines) v[p] = (pa * si - pb * sr) >> 10;
      }
    }
    for (let r = max(0, j + 1); r < j + 3; r++)
      for (let i = 0, to = (r & (ROWS - 1)) * NX, o = to * N + l * NX; i < NX; i++, to++, o++) {
        sx[to] += vx[o], sy[to] += vy[o];
        if (lines) sv[to] += v[o];
      }
  }
  if (lines) for (let r = max(0, j + 1); r < j + 3; r++) // a thread that runs faster than three a second past one LED smears, so that it does not flicker
    for (let i = 0, o = (r & (ROWS - 1)) * NX, p = r * NX; i < NX; i++, o++, p++) {
      const at = sv[o] * 16;
      s.trail[p] = s.combing ? s.trail[p] + (((at - s.trail[p]) * s.lag) >> 8) : at;
      s.sharp[o] = clip(((GONE - ((mag(at - s.trail[p]) >> 4) * s.blur >> 10)) * 37) >> 4, 0, 256);
    }
}
function mark(s) { // which squares are so close to a cut that the light does not run straight across them, and which it darkens
  const { near, bent, split, over, deep } = s;
  near.fill(0), bent.fill(0), split.fill(0), over.fill(0), deep.fill(0);
  for (let l = 0; l < N; l++) {
    if (!s.full[l]) continue;
    const c = s.c[l], q = s.q[l], a = s.a[l], b = s.b[l], la = a + BENT, lb = max(b + 45, BENT), px = s.x[l] + ((s.m[l] * c) >> 14), py = s.y[l] + ((s.m[l] * q) >> 14), ex = (la * mag(c) + lb * mag(q)) >> 14, ey = (la * mag(q) + lb * mag(c)) >> 14;
    const i0 = clip((px - ex - 24) >> 6, 0, NX - 1), i1 = clip((px + ex + 40) >> 6, 0, NX - 1), j0 = clip((py - ey - 24) >> 6, 0, NY), j1 = clip((py + ey + 40) >> 6, 0, NY);
    for (let j = j0; j < j1; j++) {
      let u = (i0 * 64 + 24 - px) * c + (j * 64 + 24 - py) * q, w = (j * 64 + 24 - py) * c - (i0 * 64 + 24 - px) * q;
      for (let i = i0; i < i1; i++, u += c * 64, w -= q * 64) {
        const au = mag(u >> 14), aw = mag(w >> 14), tu = mag(au - s.foc[l]), far = aw < BENT && tu < BENT ? aw * aw + tu * tu : 99999, o = j * (NX - 1) + i;
        if (far < TIP * TIP) near[o] |= 1 << l;
        else {
          if (aw < 46 && au < s.foc[l]) split[o] |= 1 << l;
          if (far < BENT * BENT) bent[o] |= 1 << l;
        }
        if (au >= a + 45 || aw >= b + 45) continue;
        const t = (((max(0, au - 34) * s.ia[l]) >> 10) * b) >> 10;
        if (aw < root(s.roots, b * b + b * 20 - t * t) + 36) over[o] |= 1 << l;
        let all = b > 40 && au < a && aw < b; // and whether its four corners lie in the open part, and so all of it
        for (let n = 0; all && n < 4; n++) {
          const right = n & 1 ? 24 : -24, below = n & 2 ? 24 : -24, cu = (u + right * c + below * q) >> 14, cw = (w + below * c - right * q) >> 14, e = (cu * s.ia[l]) >> 10, g = (cw * s.ib[l]) >> 10;
          all = mag(cu) < a - 7 && (((1048576 - e * e - g * g) >> 10) * b) >> 7 > 264 - EDGE;
        }
        if (all) deep[o] |= 1 << l;
      }
    }
  }
}
function level(vx, vy) { // how many steps of light that is
  const d = vx * vx + vy * vy + 256, z = 31 - Math.clz32(d);
  return (z << 6) + (d >> (z - 6)) - 576;
}
function across(a, b, c, d, bow, to) { // straight on between four corners, 16 to one, and bowed out between them
  d = d - c - (b - a), c = (c - a) * 4, b = (b - a) * 4, a *= 16, bow *= 2;
  for (let f = 0, o = 0; f < CELL; f++, a += c, b += d)
    for (let h = 0; h < CELL; h++, o++) to[o] += (a + b * h + bow * (BOW[h] - BOW[f])) >> 4;
}
function holes(s, i, j, over) { // how much of each LED of a square lies in a cut, and how bright that carries
  const { hole, wire, carry } = s;
  hole.fill(0), wire.fill(0);
  for (let l = 0; over >> l; l++) {
    if (!((over >> l) & 1)) continue;
    const c = s.c[l] * 16, q = s.q[l] * 16, u0 = i * CELL * 16 - s.x[l], w0 = j * CELL * 16 - s.y[l];
    let x = u0 * s.c[l] + w0 * s.q[l] - s.m[l] * 16384, y = w0 * s.c[l] - u0 * s.q[l];
    for (let f = 0, o = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL)
      for (let h = 0; h < CELL; h++, o++, x += c, y -= q) {
        const w = y >> 14;
        if (mag(w) > s.b[l] + 10) continue;
        const u = x >> 14, ua = (u * s.ia[l]) >> 10, ub = (w * s.ib[l]) >> 10, past = min((s.a[l] + 10 - mag(u)) * 16, ((((1048576 - ua * ua - ub * ub) >> 10) * s.b[l]) >> 7) + EDGE);
        if (past <= 0) continue;
        hole[o] = max(hole[o], (min(256, past) * s.full[l]) >> 10);
        if (carry) wire[o] = max(wire[o], (s.dome[min(64, mag(ua) >> 4)] * s.glow[l]) >> 18);
      }
  }
}
function special(s, i, j, up, down, lines) { // a square near the end of a cut, or one that a cut runs through: the light in it, cut by cut
  const { px, py, pv, hole, wire, vx, vy, v, sx, sy, sv } = s, sq = j * (NX - 1) + i, near = s.near[sq], bent = s.bent[sq], split = s.split[sq], over = s.over[sq], a = up + i, b = down + i;
  px.fill(0), py.fill(0), pv.fill(0);
  holes(s, i, j, over);
  const g = [[sx[a], sx[a + 1], sx[b], sx[b + 1], 0], [sy[a], sy[a + 1], sy[b], sy[b + 1], 0], [sv[a], sv[a + 1], sv[b], sv[b + 1], 0]]; // the four corners, and how far the light bows out between them
  for (let l = 0, all = near | split | bent; all >> l; l++) {
    if (!((all >> l) & 1)) continue;
    const o = up * N + l * NX + i, n = down * N + l * NX + i, u = i * CELL * 16 - s.x[l], w = j * CELL * 16 - s.y[l], c = s.c[l] * 16, q = s.q[l] * 16, e = s.e[l], m = s.o[l], pa = s.pa[l], pb = s.pb[l], mid = [0, 0, 0];
    let x = u * s.c[l] + w * s.q[l] - s.m[l] * 16384, y = w * s.c[l] - u * s.q[l];
    if ((bent >> l) & 1) { // what it is halfway along the upper side
      bend(s, (x + c * 2) >> 14, (y - q * 2) >> 14, l);
      mid[0] = (gr * e + gi * m) >> 10, mid[1] = (gr * m - gi * e) >> 10, mid[2] = (pa * si - pb * sr) >> 10;
      if (!((split >> l) & 1)) {
        g[0][4] += mid[0] * 2 - vx[o] - vx[o + 1], g[1][4] += mid[1] * 2 - vy[o] - vy[o + 1], g[2][4] += mid[2] * 2 - v[o] - v[o + 1];
        continue;
      }
    }
    const own = [vx, vy, v].map((d) => [d[o], d[o + 1], d[n], d[n + 1]]);
    for (let k = 0; k < 3; k++) for (let d = 0; d < 4; d++) g[k][d] -= own[k][d];
    if ((near >> l) & 1) {
      for (let f = 0, t = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL)
        for (let h = 0; h < CELL; h++, t++, x += c, y -= q) {
          if (hole[t] === 256) continue;
          bend(s, x >> 14, y >> 14, l);
          px[t] += (gr * e + gi * m) >> 10, py[t] += (gr * m - gi * e) >> 10, pv[t] += (pa * si - pb * sr) >> 10;
        }
      continue;
    }
    // The cut runs through this square. On the side of the first corner the light runs straight on, and on the other side it is the same turned about.
    const here = y, turned = (k, d, x, y) => -d - (k === 0 ? 2 * e : k === 1 ? 2 * m : (pa * (y >> 14) - pb * (x >> 14)) >> 6);
    const t = own.map((d, k) => {
      const [a0, a1, a2, a3, a4] = [0, 1, 2, 3, 4].map((h) => {
        const right = h === 4 ? 2 : (h & 1) * 4, below = h === 4 ? 0 : (h >> 1) * 4, gx = x + right * c + below * q, gy = y + below * c - right * q, was = h === 4 ? mid[k] : d[h];
        return gy < 0 !== here < 0 ? turned(k, was, gx, gy) : was;
      });
      return [a0 * 16, (a1 - a0) * 4, (a2 - a0) * 4, a3 - a2 - a1 + a0, (bent >> l) & 1 ? (a4 * 2 - a0 - a1) * 2 : 0];
    });
    for (let f = 0, o = 0; f < CELL; f++, x += q - c * CELL, y += c + q * CELL)
      for (let h = 0; h < CELL; h++, o++, x += c, y -= q) {
        const [dx, dy, dv] = t.map((d, k) => {
          const was = (d[0] + d[1] * h + d[2] * f + d[3] * h * f + d[4] * (BOW[h] - BOW[f])) >> 4;
          return y < 0 !== here < 0 ? turned(k, was, x, y) : was;
        });
        px[o] += dx, py[o] += dy, pv[o] += dv;
      }
  }
  across(...g[0], px), across(...g[1], py), across(...g[2], pv);
  s.ps.fill(0), across(s.sharp[a], s.sharp[a + 1], s.sharp[b], s.sharp[b + 1], 0, s.ps);
  for (let o = 0; o < CELL * CELL; o++) {
    const at = level(clip(px[o], -20000, 20000), clip(py[o], -20000, 20000));
    let b = s.light[at];
    if (lines) b = clip(b + ((s.thread[((pv[o] * PITCH) >> 8) & 511] * ((s.comb[at] * s.ps[o]) >> 8)) >> 14), 0, 1023);
    px[o] = hole[o] ? (b * (256 - hole[o]) + min(1023, wire[o]) * hole[o]) >> 8 : b;
  }
}

export function draw(display, params) {
  const s = params.st, { light, comb, thread, red, green, blue, carry, sx, sy, sv, px } = s, k2 = s.k[2] >> 6, k3 = s.k[3] >> 6, lines = k2 > 0;
  if (k3 !== s.lit || k2 !== s.combed) {
    const up = clip(((k3 - 400) * 1681) >> 10, 0, 1024), fall = ((carry * 213) >> 10) - 21 - ((up * 40) >> 10), by = 166 + (carry >> 3) + ((up * 530) >> 10), top = (1024 - ((up * 250) >> 10)) * 1023; // from two fifths up the light wells out of the ends of the cuts
    const deep = (k2 * (2253 - ((k2 * 1229) >> 10))) >> 10; // the first clicks do the most
    const out = clip(((k2 - 400) * 1681) >> 10, 0, 1024), high = 1331 + ((out * 100) >> 10), low = 100 - ((out * 80) >> 10), mean = 1024 - low - ((high * (2048 - out) * 3) >> 14); // and the upper ones put out every other thread where it is
    s.blur = 1024 - (out >> 1);
    for (let i = 0; i < STEPS; i++) { // how bright each step of light is, 1023 to the most. The more the cuts carry, the darker the plate
      const y = fall - (((i - ONE) * by) >> 8), f = y & 63, p = 1024 + ((f * (43024 + f * 352)) >> 12), n = y >> 6; // 1024 to one
      const b = n > 9 ? 0 : div(top, 1024 + (n < 0 ? p >> min(20, -n) : p << n));
      comb[i] = (b * clip(DENSE - i * 2, 40, 256)) >> 4, light[i] = b - ((((mean * deep) >> 10) * comb[i]) >> 14);
    }
    for (let i = 0; i < 512; i++) { // and how much brighter or darker a thread is than that, from the middle of one to the next but one
      const c = (sine((i * 256 + 16384) & 65535) + 16384) >> 5, n = (c * c) >> 10; // 1024 in the middle of a thread
      thread[i] = ((((n * (i > 127 && i < 384 ? (high * (1024 - out)) >> 10 : high)) >> 10) + low + mean - 1024) * deep) >> 10;
    }
    s.lit = k3, s.combed = k2;
  }
  mark(s), lattice(s, -2, lines);
  for (let j = 0; j < NY; j++) {
    const up = (j & (ROWS - 1)) * NX, down = ((j + 1) & (ROWS - 1)) * NX;
    if (!(j & 1)) lattice(s, j, lines);
    for (let i = 0; i < NX - 1; i++) {
      const sq = j * (NX - 1) + i, a = up + i, b = down + i, full = s.deep[sq], over = s.over[sq];
      if (full && (!carry || full === over)) { // all of it lies in the open part of a cut
        for (let f = 0; f < CELL; f++)
          for (let h = 0; h < CELL; h++) {
            let wire = 0;
            if (carry) for (let l = 0; over >> l; l++) if ((over >> l) & 1) wire = max(wire, (s.dome[min(64, mag(((((i * CELL + h) * 16 - s.x[l]) * s.c[l] + ((j * CELL + f) * 16 - s.y[l]) * s.q[l] - s.m[l] * 16384) >> 14) * s.ia[l]) >> 14)] * s.glow[l]) >> 18);
            wire = min(1023, wire);
            display.setPixel(i * CELL + h, j * CELL + f, red[wire], green[wire], blue[wire]);
          }
        continue;
      }
      if (s.near[sq] | s.bent[sq] | s.split[sq]) {
        special(s, i, j, up, down, lines);
        for (let o = 0; o < CELL * CELL; o++) display.setPixel(i * CELL + (o & 3), j * CELL + (o >> 2), red[px[o]], green[px[o]], blue[px[o]]);
        continue;
      }
      holes(s, i, j, over);
      for (let f = 0; f < CELL; f++) { // and anywhere else how bright it is runs straight on from side to side
        const side = (o) => level((sx[a + o] * 4 + (sx[b + o] - sx[a + o]) * f) >> 2, (sy[a + o] * 4 + (sy[b + o] - sy[a + o]) * f) >> 2), m = side(0), n = side(1);
        const keen = (o, at) => (comb[at] * (s.sharp[a + o] * 4 + (s.sharp[b + o] - s.sharp[a + o]) * f)) >> 10, c0 = keen(0, m), c1 = keen(1, n);
        const p0 = (sv[a] * 4 + (sv[b] - sv[a]) * f) * PITCH, dp = ((sv[a + 1] * 4 + (sv[b + 1] - sv[a + 1]) * f) * PITCH - p0) >> 2;
        for (let h = 0; h < CELL; h++) {
          let z = light[m] * 4 + (light[n] - light[m]) * h;
          if (lines) z += (thread[((p0 + dp * h) >> 10) & 511] * (c0 * 4 + (c1 - c0) * h)) >> 14;
          const o = f * CELL + h, shut = s.hole[o];
          z = (clip(z >> 2, 0, 1023) * (256 - shut) + min(1023, s.wire[o]) * shut) >> 8;
          display.setPixel(i * CELL + h, j * CELL + f, red[z], green[z], blue[z]);
        }
      }
    }
  }
  s.combing = lines;
}
