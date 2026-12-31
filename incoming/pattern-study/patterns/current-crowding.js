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
// Knob 3: Threads. How far the light is combed into threads. Down here it is one smooth glow. From the first click lines show in it that run the way the light runs, and up there only the lines are left on black. They bend round every cut and bunch at its ends
// Knob 4: Carry. Whether a cut stops the light or carries it. Down here it is a black gap in a lit plate. On the way up the plate goes dark and the cuts fill with light, and up there they are wires that burn white in the dark and draw all of it in
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL; // how many cuts, and how far apart the LEDs are at which the light is worked out. Between those it runs on straight, except beside a cut
const LIE = 11786, STRAY = 3760, SWING = 4000, TIDE = 2700; // which way the cuts lie, 65536 to all round, how far apart two may lie, how far the light swings to either side of straight across them, and how fast, 65536 to there and back in a second
const SHORT = [112, 96, 432], BAND = 20; // how far a cut runs to each side of where it starts, 16 to an LED: at least, what chance adds and what luck adds, and how far down the panel from its own place it may start, LEDs
const SLOW = 80, FAST = 736, MOST = 1760, BRAKE = 100; // how fast an end runs, 16 to an LED: when no light is held up, what the light adds, and at most, in a second, and how soon it stops, 1024 to a second
const HOLD = [1300, 3000], WAIT = [100, 2400], FIRST = [500, 1500, 60, 2300, 1000, 1900], ZIP = 700; // how long a cut stays, at least and what chance adds, how long until the next, at least and what bad luck adds, and until each of the first, 1024 to a second, and how fast it zips shut, LEDs in a second, 16 to one
const SEAM = [376, 154], RANK = [200, 544, 320], DRAWN = 400; // the place of each cut end to end: how far from one to the next and how long to each side. And side by side: how far apart, how long and how far every other one is shifted, 16 to an LED, and how much shorter they are halfway there, 1024 to all
const THIN = 5, EDGE = 154, NEAR = [128, 96]; // half the width of a hairline, 16 to an LED, how far past its edge a cut still darkens, 256 to an LED, and how far from a cut every LED is worked out, along it and across, 16 to an LED
const YANK = 150, PULL = 1900, SPRING = 80, REST = 11, GAPE = 130, SHARE = 60; // how long a tap pulls, 1024 to a second, how hard, how hard it is pulled back and how soon it is at rest, how long a cut takes to gape when more light meets it, and how long the light takes to find its way round, 1024 to a second
const STEPS = 1280, ONE = 768, PITCH = 78, DENSE = 2112; // how many steps of light the tables have, 64 to twice as much, which of them the light in a whole plate is, how close the threads lie, 256 to three and a quarter LEDs, and from where on they run together because they are closer than the LEDs
const COLOURS = [[0, 0, 0], [20, 0, 90], [90, 40, 220], [215, 170, 255], [255, 245, 250], [255, 190, 60]]; // what a fifth more of the light each time looks like

let sr = 0, si = 0, gr = 0, gi = 0; // what bend() found

export function setup(params) {
  const cuts = () => new Int32Array(N), nodes = () => new Int32Array(2 * N * NX);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, tide: 0, tap: 0, way: 1, off: 0, push: 0, jx: 0, jy: 0, carry: 0,
    hx: cuts(), hy: cuts(), dev: cuts(), l0: cuts(), l1: cuts(), g0: cuts(), g1: cuts(), shut: cuts(), hold: cuts(), wait: cuts(), side: cuts(), zip: cuts(), // each cut: where it starts, how it lies, how far it may run each way and how far it has, 65536 to all of it, whether it is on its way shut, and how long it stays
    x: cuts(), y: cuts(), c: cuts(), q: cuts(), e0: cuts(), e1: cuts(), m: cuts(), a: cuts(), b: cuts(), f: cuts(), full: cuts(), met: cuts(), pn: cuts(), pt: cuts(), e: cuts(), o: cuts(), ka: cuts(), kb: cuts(), ia: cuts(), ib: cuts(), // and in this frame: its place, its ends, its middle, half its length and width, where its light bends round, how much of a cut it is yet, how much light meets it across and along, 1024 to one, and what that does to the plate
    vx: nodes(), vy: nodes(), v: nodes(),
    roots: new Int32Array(194), dome: new Int32Array(65), light: new Int32Array(STEPS), thread: new Int32Array(256), lit: -1, combed: -1,
    red: new Uint8Array(1024), green: new Uint8Array(1024), blue: new Uint8Array(1024),
  };
  for (let i = 0; i < 194; i++) s.roots[i] = slow((i + 64) * 4194304) * 2; // 65536 to the root of 4294967296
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
  const by = Math.clz32(n) & 30, m = (n << by) >>> 0, i = (m >>> 24) - 64;
  return (roots[i] + (((roots[i + 1] - roots[i]) * ((m >>> 16) & 255)) >> 8)) >> (by >> 1);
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
function bend(roots, x, y, f) { // the flow round a cut of which the light bends round f, at x along it and y across, 16 to an LED: the root of z times z less f, 128 to an LED, less z, and z over that root, less one, 1024 to one
  const ar = x * x - y * y - f, ai = mag(2 * x * y), ma = mag(ar), by = max(0, 17 - Math.clz32(ma | ai)), p = ma >> by, q = ai >> by, r = root(roots, p * p + q * q) << by;
  const big = root(roots, ((r + ma) >> 1) << 6), small = big ? div(ai << 5, big) : 0;
  const u = ar < 0 ? small : big, v = ar < 0 ? big : small;
  const a = x < 0 ? -u : u, b = y < 0 ? -v : v, c = x * 8 - a, d = y * 8 - b, m = c * a + d * b, n = d * a - c * b;
  sr = -c, si = -d;
  if (r < 4096) gr = clip(div(m * 16, r + 14), -12000, 12000), gi = clip(div(n * 16, r + 14), -12000, 12000);
  else gr = div(m, r >> 4), gi = div(n, r >> 4);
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
  const cc = (cut * cut) >> 10, long = 307 + cut + ((cc * 768) >> 10), wide = 15 + (cut >> 4) + ((max(0, cut - 512) * 330) >> 10), lay = rank < 0 ? min(1147, 461 + ((long * 563) >> 10)) : long;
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
    s.f[i] = a * a - b * b, s.full[i] = min(1024, (e1 - e0) * 21), s.ia[i] = div(1048576, a), s.ib[i] = div(1048576, b);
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
        bend(s.roots, n, w, s.f[l]);
        const e = s.e[l], o = s.o[l], r = clip(gr, -2000, 2000), m = clip(gi, -2000, 2000);
        vx += (((r * e + m * o) >> 10) * off) >> 6, vy += (((r * o - m * e) >> 10) * off) >> 6;
      }
    }
    const by = s.on ? div(t * 256, t + SHARE) : 256;
    s.pn[i] += ((clip(div((vy * c - vx * q) >> 14, 3), -2250, 2250) - s.pn[i]) * by) >> 8, s.pt[i] += ((clip(div((vx * c + vy * q) >> 14, 3), -2250, 2250) - s.pt[i]) * by) >> 8;
  }
  for (let i = 0; i < N; i++) {
    const a = (s.pt[i] * s.ka[i]) >> 10, b = (s.pn[i] * s.kb[i]) >> 10;
    s.e[i] = (a * s.c[i] - b * s.q[i]) >> 14, s.o[i] = (a * s.q[i] + b * s.c[i]) >> 14;
  }
  s.on = 1;
}
function free(s, i, u) { // how far an end may go on, 256 to at full speed. It stops short of another cut
  const x = s.x[i] + ((u * s.c[i]) >> 14), y = s.y[i] + ((u * s.q[i]) >> 14);
  let far = 9999;
  for (let l = 0; l < N; l++) if (l !== i && s.e1[l] - s.e0[l] > 24) far = min(far, gap(s, l, x, y));
  return clip((far - 40) * 5, 0, 256);
}
function lattice(s, j, to) { // what each cut does to the light at one row of the lattice
  const { roots, vx, vy, v } = s;
  for (let l = 0, o = to; l < N; l++) {
    const c = s.c[l], q = s.q[l], e = s.e[l], w = s.o[l], a = (s.pt[l] * s.ka[l]) >> 10, b = (s.pn[l] * s.kb[l]) >> 10, dy = j * CELL * 16 - s.y[l], m = s.m[l], f = s.f[l];
    for (let i = 0; i < NX; i++, o++) {
      if (!s.full[l]) { vx[o] = vy[o] = v[o] = 0; continue; }
      const dx = i * CELL * 16 - s.x[l];
      bend(roots, ((dx * c + dy * q) >> 14) - m, (dy * c - dx * q) >> 14, f);
      vx[o] = (gr * e + gi * w) >> 10, vy[o] = (gr * w - gi * e) >> 10, v[o] = (a * si - b * sr) >> 10;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { roots, light, thread, dome, red, green, blue, jx, jy, carry } = s, k2 = s.k[2] >> 6;
  if (carry !== s.lit) { // how bright each step of light is, 1023 to the most. The more the cuts carry, the darker the plate
    const fall = ((carry * 213) >> 10) - 21, by = 166 + (carry >> 3);
    for (let i = 0; i < STEPS; i++) {
      const y = fall - (((i - ONE) * by) >> 8), f = y & 63, p = 1024 + ((f * (43024 + f * 352)) >> 12), n = y >> 6; // 1024 to one
      light[i] = n > 9 ? 0 : div(1047552, 1024 + (n < 0 ? p >> min(20, -n) : p << n));
    }
    s.lit = carry;
  }
  if (k2 !== s.combed) {
    const deep = (k2 * (2253 - ((k2 * 1229) >> 10))) >> 10; // the first clicks do the most
    for (let i = 0; i < 256; i++) {
      const c = (sine((i * 256 + 16384) & 65535) + 16384) >> 5, n = (c * c) >> 10; // 1024 in the middle of a thread
      thread[i] = 1024 + (((100 + ((n * 1331) >> 10) - 1024) * deep) >> 10);
    }
    s.combed = k2;
  }
  const near = new Int32Array(N), xs = new Int32Array(N), ys = new Int32Array(N);
  lattice(s, 0, 0);
  for (let j = 0; j < NY; j++) {
    const up = (j & 1) * N * NX, down = N * NX - up, cy = j * CELL * 16 + 24;
    lattice(s, j + 1, down);
    for (let i = 0; i < NX - 1; i++) {
      let count = 0;
      const cx = i * CELL * 16 + 24, v0 = (jx * (j * CELL - 64) - jy * (i * CELL - 32)) >> 3;
      let xa = jx, xb = jx, xc = jx, xd = jx, ya = jy, yb = jy, yc = jy, yd = jy, pa = v0, pb = v0 - (jy >> 1), pc = v0 + (jx >> 1), pd = pb + (jx >> 1);
      for (let l = 0, o = up + i, n = down + i; l < N; l++, o += NX, n += NX) {
        if (!s.full[l]) continue;
        const dx = cx - s.x[l], dy = cy - s.y[l], u = ((dx * s.c[l] + dy * s.q[l]) >> 14) - s.m[l], w = (dy * s.c[l] - dx * s.q[l]) >> 14;
        if (mag(u) < s.a[l] + NEAR[0] && mag(w) < s.b[l] + NEAR[1]) { near[count++] = l; continue; }
        xa += s.vx[o], xb += s.vx[o + 1], xc += s.vx[n], xd += s.vx[n + 1], ya += s.vy[o], yb += s.vy[o + 1], yc += s.vy[n], yd += s.vy[n + 1], pa += s.v[o], pb += s.v[o + 1], pc += s.v[n], pd += s.v[n + 1];
      }
      for (let f = 0; f < CELL; f++) {
        let x = xa * 4 + (xc - xa) * f, y = ya * 4 + (yc - ya) * f, p = pa * 4 + (pc - pa) * f;
        const dx = (xb * 4 + (xd - xb) * f - x) >> 2, dy = (yb * 4 + (yd - yb) * f - y) >> 2, dp = (pb * 4 + (pd - pb) * f - p) >> 2, row = j * CELL + f;
        for (let n = 0; n < count; n++) {
          const l = near[n], u = i * CELL * 16 - s.x[l], w = row * 16 - s.y[l];
          xs[n] = u * s.c[l] + w * s.q[l] - s.m[l] * 16384, ys[n] = w * s.c[l] - u * s.q[l];
        }
        for (let h = 0; h < CELL; h++, x += dx, y += dy, p += dp) {
          let vx = x >> 2, vy = y >> 2, v = p >> 2, hole = 0, wire = 0;
          for (let n = 0; n < count; n++) {
            const l = near[n], u = xs[n] >> 14, w = ys[n] >> 14;
            xs[n] += s.c[l] * 16, ys[n] -= s.q[l] * 16;
            if (hole === 256) continue;
            const ua = (u * s.ia[l]) >> 10, ub = (w * s.ib[l]) >> 10, past = ((((1048576 - ua * ua - ub * ub) >> 10) * s.b[l]) >> 7) + EDGE;
            if (past > 0) {
              const all = (min(256, past) * s.full[l]) >> 10;
              if (all > hole) hole = all;
              if (carry) wire = max(wire, (dome[min(64, mag(ua) >> 4)] * min(1434, mag(s.pt[l])) * carry) >> 18);
              if (hole === 256) continue;
            }
            bend(roots, u, w, s.f[l]);
            vx += (gr * s.e[l] + gi * s.o[l]) >> 10, vy += (gr * s.o[l] - gi * s.e[l]) >> 10;
            v += (((s.pt[l] * s.ka[l]) >> 10) * si - ((s.pn[l] * s.kb[l]) >> 10) * sr) >> 10;
          }
          let b = 0;
          if (hole < 256) {
            if (count) vx = clip(vx, -20000, 20000), vy = clip(vy, -20000, 20000);
            const d = max(256, vx * vx + vy * vy), z = 31 - Math.clz32(d), at = min(STEPS - 1, (z - 8) * 64 + ((d >> (z - 6)) & 63));
            b = light[at];
            if (k2) b = (b * (1024 + (((thread[((v * PITCH) >> 8) & 255] - 1024) * clip(DENSE - at * 2, 40, 256)) >> 8))) >> 10;
          }
          if (hole) b = (b * (256 - hole) + min(1023, wire) * hole) >> 8;
          b = min(1023, b);
          display.setPixel(i * CELL + h, row, red[b], green[b], blue[b]);
        }
      }
    }
  }
}
