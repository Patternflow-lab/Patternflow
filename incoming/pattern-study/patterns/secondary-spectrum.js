// ===== Patternflow pattern =====
// Title:   Secondary Spectrum
// Family:  secondary-spectrum
// Idea:    Six bent lamps, each a hair thin, tumble in the dark, and the panel
//          is what a lens makes of them. Where a lamp crosses the depth the
//          lens is set to it is a hair, white and as bright as it gets. Away
//          from there the same light is spread as wide as the lamp is out of
//          focus, so it widens and pales. In front of that depth the glass
//          throws the light to the rim and it is magenta, behind it the light
//          gathers in the middle and it is green. A lamp turns end over end at
//          a steady rate, but where it is sharp runs along it slowly while it
//          stands steep and shoots out of the panel as it comes to lie flat. A
//          thin lamp gives no light along its own length, so one that points
//          at us is dark, and it comes back somewhere else.
//          (Two glasses bring red and blue to one depth and leave green at
//          another. What is left over is called the secondary spectrum. In a
//          real lens it only tints the rims. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 813, sheet 815
// Round:   815
// ===============================
// @matrix 64x128
// @knobs Focus=-1..1, Open=0..4, Slats=0..1, Hoop=0.06..1
// Buttons: K2 tap knocks the lens, and where the lamps are sharp runs along them and swings back
//
// Knob 1: Focus. How far off the lens is set. Down here every lamp lies behind that and the panel is broad green light. On the way up white knots run in along the lamps with magenta behind them, and up there every lamp is in front and the panel is hollow magenta with hard rims
// Knob 2: Open. How wide the lens is open. Down here it is a pinhole, and all six lamps are thin and bright from end to end. On the way up they fan out from the knots, and up there each is a veil across half the panel and only the knots are sharp
// Knob 3: Slats. How far a row of slats in the lens is shut. Down here there are none. On the way up dark gaps open along every lamp, and up there each is five threads that meet in its knot and cross there
// Knob 4: Hoop. How far the lamps are bent round. Down here they are long bows that cross the panel. On the way up they curl, and up there they are closed hoops, sharp in two places each
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL; // how many lamps, and how far apart the LEDs are at which a lamp is worked out. Between those it runs on straight
const TUMBLE = [420, 330], WHEEL = [50, 130]; // how fast a lamp goes end over end, 16384 to a turn a second, at least and how much more at most, and how fast it wheels round in the plane of the panel
const STEEP = 1640, STEEPEST = 28000; // how deep a lamp that leans halfway goes, 2048 to as deep as long, and the most
const PLACE = [8, 48], DEPTH = 13; // how far from the left it lies, LEDs, from and over how many, and how far before or behind the middle depth
const BOW = [500, 900], ROUND = [20, 44, 26, 36, 58, 22]; // how far a lamp is bent with K4 down, 131072 to one LED round, and how large round it is with K4 up, LEDs
const FAR = 44, WIDE = [210, 290, 36]; // how far K1 sets the lens to either side, LEDs, and how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, and what each quarter of the way adds, and adds again
const NEAR = 1024, BROAD = 1536, WIDEST = 856; // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
const THIN = 192, LIGHT = 2662, MOST = 1280, TOE = 50, SIDE = 380; // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is one LED wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how wide it is when it has all its colour
const SLATS = 5, SHUT = 208, LIFT = 180; // how many threads a lamp falls into, how much of the way between them is dark with K3 up, 256 to all, and how much brighter that makes them
const KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5; // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest

export function setup(params) {
  const row = () => new Int32Array(N * NX), line = () => new Int32Array(W * CELL), lamps = () => new Int32Array(N);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, slot: 0, turn: 0,
    tap: 0, way: 1, off: 0, push: 0, // how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes
    x: lamps(), y: lamps(), z: lamps(), a: lamps(), bow: lamps(), hoop: lamps(), p: lamps(), rate: lamps(), wheel: lamps(), // each lamp: where, how deep, which way it runs, how it is bent, and how far it has tumbled, 16777216 to a turn
    c: lamps(), q: lamps(), bend: lamps(), deep: lamps(), lit: lamps(),
    d0: row(), d1: row(), w0: row(), w1: row(), r0: row(), r1: row(), m: line(), g: line(),
    half: new Int32Array(2 * NEAR + 2), over: new Int32Array(2 * NEAR + 2), share: new Int32Array(WIDEST + 1), pale: new Int32Array(WIDEST + 1),
    rim: new Int32Array(256), dome: new Int32Array(257), tone: new Uint8Array(2048),
  };
  for (let i = 0; i < 2 * NEAR + 2; i++) { // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1); // 4096 to as far as the lamp
    s.half[i] = div(16777216, 4096 + r), s.over[i] = div(16777216, max(r, 820));
  }
  for (let i = 0; i <= WIDEST; i++) s.share[i] = div(1048576, max(THIN, i * 16 + 8)), s.pale[i] = max(0, min(MOST, div(LIGHT * 256, max(THIN, i * 16 + 8))) - TOE);
  for (let i = 0; i < 256; i++) s.rim[i] = (min(256, i * 16) * (90 + ((420 * fade(max(0, i - 8) * 128)) >> 16))) >> 8;
  for (let i = 0; i <= 256; i++) s.dome[i] = (root((65536 - i * i) * 4096) * 358) >> 14;
  for (let i = 0; i < 2048; i++) s.tone[i] = (255 * (65536 - fade(i * 12)) + 32768) >> 16;
  s.turn = deal(s, 65536);
  for (let i = 0; i < N; i++) {
    s.rate[i] = (TUMBLE[0] + deal(s, TUMBLE[1])) * (i & 1 ? 1 : -1), s.wheel[i] = (WHEEL[0] + deal(s, WHEEL[1])) * (deal(s, 2) ? 1 : -1);
    s.p[i] = div((i * 256 + 128 + deal(s, 77)) * 32768, N) - 4194304;
    place(s, i);
  }
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function root(n) {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function fade(x) { // e to the minus x, 4096 to one, 65536 to all
  const t = (x * 5909) >> 12, f = t & 4095;
  return t >> 12 > 16 ? 0 : (65536 - ((f * (45426 - ((f * (15743 - ((f * (3638 - ((f * 553) >> 12))) >> 12))) >> 12))) >> 12)) >> (t >> 12);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function place(s, i) { // where a lamp comes back. Never the way the last one ran, and never the height
  const slot = (s.slot * 5) % N;
  s.slot = (s.slot + 1) % N;
  s.turn = (s.turn + 11000 + deal(s, 5200)) & 65535, s.a[i] = s.turn * 256;
  s.x[i] = PLACE[0] * 16 + deal(s, PLACE[1] * 16), s.y[i] = div((slot * 256 + 51 + deal(s, 154)) * H, N * 16), s.z[i] = deal(s, 2 * DEPTH * 256) - DEPTH * 256;
  s.bow[i] = (BOW[0] + deal(s, BOW[1])) * (deal(s, 2) ? 1 : -1);
  const to = (H * 8 - s.y[i]) * sine((s.turn + 16384) & 65535) - (W * 8 - s.x[i]) * sine(s.turn); // which side the middle of the panel is on, so that a hoop closes there
  s.hoop[i] = div(131072, ROUND[i]) * (to < 0 ? -1 : 1);
}
const reach = (i, v) => (i === 0 ? (v + 65536) >> 1 : i === 1 ? v >> 2 : i === 2 ? v : Math.floor((v - 3932) * 65536 / 61604)); // where each knob is on its way, 65536 to all

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = reach(i, Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5)), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = KNOCK, s.way = s.k[0] > 32768 ? -1 : 1;
  for (let n = t; n > 0; ) {
    const h = min(n, 10);
    n -= h;
    if (s.tap > 0) s.push += s.way * SHOVE * 64 * h;
    s.tap = max(0, s.tap - h);
    s.push -= ((s.off >> 10) * SPRING + (s.push >> 10) * REST) * h, s.off += (s.push >> 10) * h;
  }
  for (let i = 0; i < N; i++) {
    s.p[i] += s.rate[i] * t, s.a[i] = (s.a[i] + s.wheel[i] * t) & 16777215;
    if (mag(s.p[i]) >= 4194304) s.p[i] -= s.p[i] < 0 ? -8388608 : 8388608, place(s, i); // it points at us and is dark
  }
}

function nodes(s, j, d, w, out, open, set) { // how far each lamp is from the LEDs of one row of the lattice, 256 to an LED, how wide it is there, less than nothing in front, and whether it reaches there, 0, or lies all to one side, 1 or 2
  const { half, over } = s;
  for (let l = 0; l < N; l++) {
    if (!s.lit[l]) continue;
    const c = s.c[l], q = s.q[l], k = s.bend[l], y = j * CELL * 16 - s.y[l], z = s.z[l] - set, deep = s.deep[l];
    for (let i = 0; i < NX; i++) {
      const x = i * CELL * 16 - s.x[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v, o = l * NX + i;
      const r = max(0, 4194304 + (((n >> 2) * k) >> 1)), at = r < 16777216 ? (r + 8192) >> 14 : NEAR + 1 + ((r + 131072) >> 18); // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      d[o] = (n * half[at]) >> 12, w[o] = ((z + ((((u * over[at]) >> 12) * deep) >> 11)) * open) >> 12;
      out[o] = mag(d[o]) - mag(w[o]) <= THIN + 128 ? 0 : d[o] < 0 ? 1 : 2;
    }
  }
}
const thread = (n) => mag(((n + 128) & 255) - 128) * 2; // how far from the middle of the nearest thread, 256 to halfway to the next

export function draw(display, params) {
  const s = params.st, { m, g, share, pale, rim, dome, tone } = s, k0 = s.k[0] >> 4, k1 = s.k[1] >> 4, k2 = s.k[2] >> 8, k3 = s.k[3] >> 4;
  const open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10)) * (1024 - k2)) >> 10, set = (((k0 - 2048) * FAR) >> 3) + (s.off >> 8), curl = (k3 * (k3 + 4096)) >> 13;
  const cut = 256 - ((k2 * SHUT) >> 8), slack = 128 + max(0, 128 - k2 * 4); // how much of the way from the middle of a thread to the next gap is lit, 256 to all
  for (let l = 0; l < N; l++) {
    const a = s.a[l] >> 8, p = (s.p[l] >> 8) & 65535, flat = max(1, sine((p + 16384) & 65535));
    s.c[l] = sine((a + 16384) & 65535), s.q[l] = sine(a), s.deep[l] = clip(div(sine(p) * STEEP, flat), -STEEPEST, STEEPEST), s.lit[l] = min(256, (flat * 3) >> 7);
    s.bend[l] = s.bow[l] + (((s.hoop[l] - s.bow[l]) * curl) >> 12);
  }
  let { d0, d1, w0, w1, r0, r1 } = s;
  nodes(s, 0, d1, w1, r1, open, set);
  for (let j = 0; j < NY; j++) {
    [d0, d1, w0, w1, r0, r1] = [d1, d0, w1, w0, r1, r0];
    nodes(s, j + 1, d1, w1, r1, open, set);
    m.fill(0), g.fill(0);
    for (let l = 0; l < N; l++) {
      const lit = s.lit[l], more = lit + ((lit * k2 * LIFT) >> 16); // and what light the slats leave is brighter
      if (!lit) continue;
      for (let o = l * NX, left = 0; left < W; o++, left += CELL) { // four LEDs by four at once
        if (r0[o] & r0[o + 1] & r1[o] & r1[o + 1]) continue; // it does not reach here
        const da = d0[o], db = d0[o + 1], dc = d1[o], de = d1[o + 1], wa = w0[o], wb = w0[o + 1], wc = w1[o], we = w1[o + 1];
        const a0 = mag(da), a1 = mag(db), a2 = mag(dc), a3 = mag(de), b0 = THIN + mag(wa), b1 = THIN + mag(wb), b2 = THIN + mag(wc), b3 = THIN + mag(we);
        if (((wa ^ wb) | (wa ^ wc) | (wa ^ we)) >= 0 && min(min(b0, b1), min(b2, b3)) >= BROAD) { // it is wide here
          const i0 = min(WIDEST, b0 >> 4), i1 = min(WIDEST, b1 >> 4), i2 = min(WIDEST, b2 >> 4), i3 = min(WIDEST, b3 >> 4);
          if (pale[i0] + pale[i1] + pale[i2] + pale[i3] === 0) continue;
          const s0 = (((da * share[i0]) >> 12) * SLATS) >> 1, s1 = (((db * share[i1]) >> 12) * SLATS) >> 1, s2 = (((dc * share[i2]) >> 12) * SLATS) >> 1, s3 = (((de * share[i3]) >> 12) * SLATS) >> 1; // 256 from one thread to the next
          if (k2 && ((s0 ^ s1) | (s0 ^ s2) | (s0 ^ s3)) >> 8 === 0 && max(max((cut - thread(s0)) * b0, (cut - thread(s1)) * b1), max((cut - thread(s2)) * b2, (cut - thread(s3)) * b3)) + slack * 1280 <= 0) continue; // all of it lies between two threads
          if (wa < 0 ? min(min(b0 - a0, b1 - a1), min(b2 - a2, b3 - a3)) >= (k2 ? 256 : BROAD) : min(min(b0 * 7 - a0 * 8, b1 * 7 - a1 * 8), min(b2 * 7 - a2 * 8, b3 * 7 - a3 * 8)) >= 0) { // and no edge of it is near
            let p0 = pale[i0] * more, p1 = pale[i1] * more, p2 = pale[i2] * more, p3 = pale[i3] * more;
            if (wa < 0) p0 = (p0 * rim[min(255, (b0 - a0) >> 4)]) >> 12, p1 = (p1 * rim[min(255, (b1 - a1) >> 4)]) >> 12, p2 = (p2 * rim[min(255, (b2 - a2) >> 4)]) >> 12, p3 = (p3 * rim[min(255, (b3 - a3) >> 4)]) >> 12;
            else p0 = (p0 * dome[(a0 * share[i0]) >> 12]) >> 12, p1 = (p1 * dome[(a1 * share[i1]) >> 12]) >> 12, p2 = (p2 * dome[(a2 * share[i2]) >> 12]) >> 12, p3 = (p3 * dome[(a3 * share[i3]) >> 12]) >> 12;
            const down = (p2 - p0) >> 2, turn = (((p3 - p1) >> 2) - down) >> 2, wide = ((b0 + b3) * 205) >> 11, on = wa < 0 ? m : g;
            for (let at = left, by = (p1 - p0) >> 2, f = 0; f < CELL; f++, at += W, p0 += down, by += turn) {
              if (!k2) {
                on[at] += p0 >> 4, on[at + 1] += (p0 + by) >> 4, on[at + 2] += (p0 + 2 * by) >> 4, on[at + 3] += (p0 + 3 * by) >> 4;
                continue;
              }
              let t = s0 * 4 + (s2 - s0) * f;
              const dt = (s1 * 4 + (s3 - s1) * f - t) >> 2;
              for (let x = at, i = p0; x < at + CELL; x++, t += dt, i += by) on[x] += ((i >> 4) * clip((((cut - thread(t >> 2)) * wide) >> 8) + slack, 0, 256)) >> 8;
            }
            continue;
          }
        }
        for (let f = 0; f < CELL; f++) {
          let d = da * 4 + (dc - da) * f, w = wa * 4 + (wc - wa) * f; // 1024 to an LED from here
          const dd = (db * 4 + (de - db) * f - d) >> 2, dw = (wb * 4 + (we - wb) * f - w) >> 2;
          for (let x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const a = mag(d) >> 2, wide = THIN + (mag(w) >> 2), e = wide - a + 128;
            if (e <= 0) continue;
            const at = min(WIDEST, wide >> 4);
            let i = (pale[at] * more) >> 8;
            if (k2)               i = (i * clip(((((cut - thread((((a * share[at]) >> 12) * SLATS) >> 1)) * wide) >> 8) * 205 >> 10) + slack, 0, 256)) >> 8;
            i = w < 0 ? (i * rim[min(255, e >> 4)]) >> 8 : (((i * dome[min(256, (a * share[at]) >> 12)]) >> 8) * min(256, e)) >> 8;
            if (w <= -4 * SIDE) m[x] += i;
            else if (w >= 4 * SIDE) g[x] += i;
            else {
              const h = (w * 43) >> 8, both = 256 - mag(h);
              m[x] += (i * (h < 0 ? 256 : both)) >> 8, g[x] += (i * (h > 0 ? 256 : both)) >> 8;
            }
          }
        }
      }
    }
    for (let i = 0; i < W * CELL; i++) {
      const p = m[i], q = g[i];
      if (p + q === 0) display.setPixel(i & 63, j * CELL + (i >> 6), 0, 0, 0);
      else display.setPixel(i & 63, j * CELL + (i >> 6), tone[min(2047, p >> 1)], tone[min(2047, (q * 29) >> 6)], tone[min(2047, (p * 17 + q * 19) >> 6)]);
    }
  }
}
