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
const TUMBLE = [270, 210], WHEEL = 66; // how fast a lamp goes end over end, 16384 turns to 1024: at least, and how much more at most. And how fast it wheels in the plane of the panel at most
const STEEP = 1640, STEEPEST = 28000; // how deep a lamp that leans halfway goes, 2048 to as deep as long, and the most
const PLACE = [8, 48], DEPTH = 13; // how far from the left it lies, LEDs, from and over how many, and how far before or behind the middle depth
const BOW = [500, 900], ROUND = [20, 44, 26, 36, 58, 22]; // how far a lamp is bent with K4 down, 131072 to one LED round, and how large round it is with K4 up, LEDs
const FAR = 54, WIDE = [210, 290, 80]; // how far K1 sets the lens to either side, LEDs, and how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, and what each quarter of the way adds, and adds again
const THIN = 192, LIGHT = 2662, MOST = 1280, TOE = 36, SIDE = 380; // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is one LED wide, 65536 to 1638, the brightest and what is taken off so that the palest go dark, 1024 to one, and how wide it is when it has all its colour
const SLATS = 5, SHUT = 208, LIFT = 180; // how many threads a lamp falls into, how much of the way between them is dark with K3 up, 256 to all, and how much brighter that makes them
const KNOCK = 175, SHOVE = 300, SPRING = 66, REST = 5; // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest

export function setup(params) {
  const row = () => new Int32Array(N * NX), line = () => new Int32Array(W), lamps = () => new Int32Array(N);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, slot: 0, turn: 0,
    tap: 0, way: 1, off: 0, push: 0, // how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes
    x: lamps(), y: lamps(), z: lamps(), a: lamps(), bow: lamps(), hoop: lamps(), p: lamps(), rate: lamps(), wheel: lamps(), // each lamp: where, how deep, which way it runs, how it is bent, and how far it has tumbled, 16777216 to a turn
    c: lamps(), q: lamps(), bend: lamps(), deep: lamps(), lit: lamps(),
    d0: row(), d1: row(), w0: row(), w1: row(), m: line(), g: line(),
    rim: new Int32Array(256), dome: new Int32Array(257), tone: new Uint8Array(2048),
  };
  for (let i = 0; i < 256; i++) s.rim[i] = (min(256, i * 16) * (77 + ((307 * fade(max(0, i - 8) * 128)) >> 16))) >> 8;
  for (let i = 0; i <= 256; i++) s.dome[i] = (root((65536 - i * i) * 4096) * 358) >> 14;
  for (let i = 0; i < 2048; i++) s.tone[i] = (255 * (65536 - fade(i * 12)) + 32768) >> 16;
  s.turn = deal(s, 65536);
  for (let i = 0; i < N; i++) {
    s.rate[i] = (TUMBLE[0] + deal(s, TUMBLE[1])) * (i & 1 ? 1 : -1), s.wheel[i] = deal(s, 2 * WHEEL) - WHEEL;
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
  const slot = (s.slot++ * 5) % N;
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

function nodes(s, j, d, w, open, set) { // how far each lamp is from the LEDs of one row of the lattice, 256 to an LED, and how wide it is there, less than nothing in front
  for (let l = 0; l < N; l++) {
    if (!s.lit[l]) continue;
    const c = s.c[l], q = s.q[l], k = s.bend[l], y = j * CELL * 16 - s.y[l], z = s.z[l] - set;
    for (let i = 0; i < NX; i++) {
      const x = i * CELL * 16 - s.x[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v;
      const r = root(max(0, 4194304 + (((n >> 2) * k) >> 1))), o = l * NX + i; // how far from the middle of its round, 2048 to as far as the lamp
      d[o] = div(n * 2048, 2048 + r);
      w[o] = ((z + ((div(u * 2048, max(r, 410)) * s.deep[l]) >> 11)) * open) >> 12;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { m, g, rim, dome, tone } = s, k0 = s.k[0] >> 4, k1 = s.k[1] >> 4, k2 = s.k[2] >> 8, k3 = s.k[3] >> 4;
  const open = WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10), set = (((k0 - 2048) * FAR) >> 3) + (s.off >> 8), curl = (k3 * (k3 + 4096)) >> 13;
  for (let l = 0; l < N; l++) {
    const a = s.a[l] >> 8, p = (s.p[l] >> 8) & 65535, flat = max(1, sine((p + 16384) & 65535));
    s.c[l] = sine((a + 16384) & 65535), s.q[l] = sine(a), s.deep[l] = clip(div(sine(p) * STEEP, flat), -STEEPEST, STEEPEST), s.lit[l] = min(256, (flat * 3) >> 7);
    s.bend[l] = s.bow[l] + (((s.hoop[l] - s.bow[l]) * curl) >> 12);
  }
  let { d0, d1, w0, w1 } = s;
  nodes(s, 0, d1, w1, open, set);
  for (let j = 0; j < NY; j++) {
    [d0, d1, w0, w1] = [d1, d0, w1, w0];
    nodes(s, j + 1, d1, w1, open, set);
    for (let f = 0; f < CELL; f++) {
      m.fill(0), g.fill(0);
      for (let l = 0; l < N; l++) {
        const lit = s.lit[l];
        if (!lit) continue;
        let o = l * NX, dr = d0[o] * 4 + (d1[o] - d0[o]) * f, wr = w0[o] * 4 + (w1[o] - w0[o]) * f; // 1024 to an LED from here
        for (let x0 = 0; x0 < W; x0 += CELL) {
          let d = dr, w = wr;
          o++, dr = d0[o] * 4 + (d1[o] - d0[o]) * f, wr = w0[o] * 4 + (w1[o] - w0[o]) * f;
          if ((d ^ dr) >= 0 && min(mag(d), mag(dr)) > max(mag(w), mag(wr)) + (THIN + 128) * 4) continue; // it does not reach here
          const dd = (dr - d) >> 2, dw = (wr - w) >> 2;
          for (let x = x0; x < x0 + CELL; x++, d += dd, w += dw) {
            const a = mag(d) >> 2, wide = THIN + (mag(w) >> 2), e = wide - a + 128;
            if (e <= 0) continue;
            const r = div(16777216, wide), light = min(MOST, (r * LIGHT) >> 16) - TOE;
            if (light <= 0) continue;
            let i = (light * lit) >> 8;
            i = w < 0 ? (i * rim[min(255, e >> 4)]) >> 8 : (((i * dome[min(256, (a * r) >> 16)]) >> 8) * min(256, e)) >> 8;
            if (k2) {
              const at = mag(((((((d >> 2) * r) >> 16) * SLATS) >> 1) + 128 & 255) - 128) * 2;
              i = (i * clip(div((256 - ((k2 * SHUT) >> 8) - at) * wide, SLATS * 256) + 128 + max(0, 128 - k2 * 4), 0, 256)) >> 8, i += (i * k2 * LIFT) >> 16;
            }
            const h = clip(div(w * 64, SIDE), -256, 256), both = 256 - mag(h);
            m[x] += (i * (h < 0 ? 256 : both)) >> 8, g[x] += (i * (h > 0 ? 256 : both)) >> 8;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        const p = m[x], q = g[x];
        display.setPixel(x, j * CELL + f, tone[min(2047, p >> 1)], tone[min(2047, (q * 29) >> 6)], tone[min(2047, (p * 17 + q * 19) >> 6)]);
      }
    }
  }
}
