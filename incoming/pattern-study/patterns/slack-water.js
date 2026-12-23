// ===== Patternflow pattern =====
// Title:   Slack Water
// Family:  wave
// Idea:    Two tall lights, one ember and one ice, stand side by side over dark water, and what is seen is only their reflection: a single stream of light that wavers, swells, pinches off islands and takes them back as the ripples pass, and draws itself straight again when the air drops.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 682; the water is a damped wave equation on 48 by 84 cells, and each LED looks up which part of the lights its own slope of water throws to the eye
// Round:   682
// ===============================
// @matrix 64x128
// @knobs Lamps=-1..1, Wind=0..4, Cross=-1..1, Eye=-1..1
//
// Knob 1: Lamps. How far apart the two lights stand. At -1 they are one thin pale line; at 0 they touch, ember on one side and ice on the other; at 1 they are two streams that trade islands.
// Knob 2: Wind. How rough the water is. At 0 the stream hangs broad and only sways; at 2 it wavers and lets islands go; at 4 it is thin loops from edge to edge.
// Knob 3: Cross. How the two lights lean. At -1 they bow apart in the middle and meet at both ends; at 0 they stand side by side; at 1 they cross like an X.
// Knob 4: Eye. How high the eye is over the water. At -1 it looks straight down; at 1 it looks along the water, fine ripples far off at the top and broad slow ones near the bottom.
// Buttons: K1 tap lets one drop fall into the water; it wakes for a few seconds, and a ring opens through the dark, carrying the light out with it.

const W = 64, H = 128;
const X = 48, Y = 84; // the water, in cells
const N = X * Y;
const TICK = 180000; // microseconds, five or six ticks a second, drawn as a straight line from one to the next
const FULL = 30000; // as high as the water goes, 4096 to a cell
const NG = 10; // breaths of air at once
const SPAN = 128, HEAT = 16; // each light, in quarters of an LED across, at so many heats
const EMBER = [0x000000, 0x30100a, 0x84341a, 0xd0703a, 0xf0b070, 0xffe8c4];
const ICE = [0x000000, 0x08182e, 0x163e68, 0x2c729c, 0x64acc4, 0xc4e6e6];
// e to the minus z squared, z in sixteenths, Q14
const BELL = [16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
// the bell at z in Q12
const bell = (z) => (z >= 16384 ? 0 : BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8));
// a smooth curve through four neighbours, by how far past the second one, in 32nds; the four weights add to 256
const B0 = new Int32Array(32), B1 = new Int32Array(32), B2 = new Int32Array(32), B3 = new Int32Array(32);
for (let i = 0; i < 32; i++) {
  const j = 32 - i;
  B0[i] = Math.floor((j * j * j + 384) / 768);
  B3[i] = Math.floor((i * i * i + 384) / 768);
  B1[i] = Math.floor((4 * 32768 - 6 * 32 * i * i + 3 * i * i * i + 384) / 768);
  B2[i] = 256 - B0[i] - B1[i] - B3[i];
}
// How far the lights are let out where the water squeezes them, Q8, by how many 32nds of an LED of them one LED takes in: a thread
// is never drawn thinner than an eye across a room can follow.
const LET = new Int32Array(1024), HOT = new Int32Array(1024); // and where the lights begin at the heat that goes with it
for (let i = 0; i < 1024; i++) LET[i] = i <= 64 ? 256 : Math.floor(40960 / (i + 96)), HOT[i] = Math.min(HEAT - 1, (i * 3) >> 4) * SPAN + (SPAN >> 1);
// how hard the water is held, Q16: everywhere a little, and harder near an edge, so that nothing comes back from it
const hold = (i, n) => 900 + Math.max(0, 5 - Math.min(i, n - 1 - i)) * 2200;
const HX = new Int32Array(X), HY = new Int32Array(Y);
for (let x = 0; x < X; x++) HX[x] = hold(x, X);
for (let y = 0; y < Y; y++) HY[y] = hold(y, Y);

// a colour of the ramp at 0 to 1019, ten bits a channel, so that two add without a carry
function pot(P, l) {
  if (l < 40) return 0; // too dark for the panel to show
  const k = Math.min(4, Math.floor(l / 204)), f = l - 204 * k;
  let c = 0;
  for (let i = 16; i >= 0; i -= 8) {
    const a = (P[k] >> i) & 255, b = (P[k + 1] >> i) & 255;
    c = c * 1024 + a + Math.trunc(((b - a) * f) / 204);
  }
  return c;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}
function newState() {
  const s = { rs: 1, acc: 0, h: new Int16Array(N), o: new Int16Array(N), G: [], ph: [0, 0, 0], eye: 999, lamps: 999, WARM: new Uint32Array(SPAN * HEAT), COLD: new Uint32Array(SPAN * HEAT), APART: new Int32Array(H), cross: 999, AT: new Int32Array(H), PER: new Int32Array(H), CAST: new Int32Array(H), D: new Int32Array(X), L: new Int32Array(X), V: [0, 0, 0, 0].map(() => new Int32Array(35)), Q: [0, 0].map(() => new Int32Array(35)), k1: 0, k2: 0, k3: 0, k4: 0, drop: 0, dx: 0, dy: 0, dip: 0, quick: 0, wind: 0 };
  for (let g = 0; g < NG; g++) s.G.push({ n: 0, d: 0, x: 0, y: 0, rx: 0, ry: 0, a: 0 });
  return s;
}
// a new breath of air: how many ticks, where, how wide and how long, how strong and which way first
function breath(s, g) {
  g.n = 0;
  g.d = 60 + rnd(s, 70);
  g.x = rnd(s, X * 256);
  g.y = rnd(s, Y * 256);
  g.rx = 1040 * (200 + rnd(s, 160)) >> 8;
  g.ry = 680 * (200 + rnd(s, 160)) >> 8;
  const calm = 150 + ((sin(s.ph[0] >>> 16) * 45 + sin(s.ph[1] >>> 16) * 40) >> 14); // the air rises and drops over minutes
  g.a = (40 * calm) >> 8;
  if (rnd(s, 2)) g.a = -g.a;
}
const FX = new Int32Array(X);
function push(o, x, y, rx, ry, a) {
  const x0 = Math.max(1, (x - 3 * rx) >> 8), x1 = Math.min(X - 2, (x + 3 * rx) >> 8), y0 = Math.max(1, (y - 3 * ry) >> 8), y1 = Math.min(Y - 2, (y + 3 * ry) >> 8);
  for (let i = x0; i <= x1; i++) { const d = i * 256 - x; FX[i] = bell(Math.min(16384, Math.floor(((d < 0 ? -d : d) * 4096) / rx))); }
  for (let j = y0; j <= y1; j++) {
    const d = j * 256 - y, f = (a * bell(Math.min(16384, Math.floor(((d < 0 ? -d : d) * 4096) / ry)))) >> 10; // Q4
    if (f) for (let i = x0, c = j * X + x0; i <= x1; i++, c++) o[c] = clip(o[c] + ((f * FX[i] + 131072) >> 18), -FULL, FULL);
  }
}
function step(s) {
  const { h, o } = s;
  s.ph[0] = (s.ph[0] + 9300000) >>> 0;
  s.ph[1] = (s.ph[1] + 5600000) >>> 0;
  const cx = 3775, cy = 1342; // the water is seen at a slant, so a ring runs across faster than it runs down
  for (let y = 1; y < Y - 1; y++) for (let x = 1, c = y * X + 1; x < X - 1; x++, c++) {
    const v = h[c], w = v - o[c];
    o[c] = clip(v + w + ((cx * (h[c - 1] + h[c + 1] - 2 * v) + cy * (h[c - X] + h[c + X] - 2 * v) - w * Math.max(HX[x], HY[y]) + 32768) >> 16), -FULL, FULL);
  }
  for (const g of s.G) {
    if (g.n >= g.d) breath(s, g);
    g.n++;
    push(o, g.x, g.y, g.rx, g.ry, (sin(Math.floor((g.n * 65536) / g.d)) * g.a) >> 14);
  }
  s.h = o;
  s.o = h;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.wind = 96 + ((s.k2 * 11) >> 8) + ((s.k2 * s.k2 * 90) >> 16) + 2; // how steep the water is taken to be
  if (s.k4 !== s.eye) {
    // Where each row of the panel looks: at which row of the water, and how many cells to an LED. And how far a slope there throws
    // the light, Q8: the further off the water, the nearer it lands.
    s.eye = s.k4;
    const e = s.k4 + 256, per = (e * 480) >> 8; // Q8, how much nearer the bottom row is than the top one, less one
    const top = Math.min(39000, 23000 + e * 40); // cells to an LED at the top row, Q16
    let at = 0;
    for (let y = 0; y < H; y++) { s.PER[y] = Math.floor((top * 256) / (256 + ((per * y) >> 7))); s.CAST[y] = Math.min(272, Math.floor(4600000 / s.PER[y])); s.AT[y] = at; at += s.PER[y] + (s.PER[y] >> 1); }
    const room = (Y - 10) << 16, gap = at > room ? 0 : (room - at) >> 1;
    if (at > room) for (let y = 0; y < H; y++) s.AT[y] = Math.floor(s.AT[y] / 256) * Math.floor(room / (at >> 8));
    for (let y = 0; y < H; y++) s.AT[y] += (5 << 16) + gap;
  }
  if (s.k1 !== s.lamps || s.k3 !== s.cross) {
    // how far each light stands from the middle on each row, 32nds of an LED
    s.cross = s.k3;
    const base = s.k1 > 0 ? (s.k1 * 440) >> 8 : 0;
    for (let y = 0; y < H; y++) {
      const v = 2 * y - 127, bow = 16129 - v * v; // from one end to the other, and how near the middle
      s.APART[y] = base + (s.k3 > 0 ? (((v * s.k3 * 5) >> 8) - ((base * s.k3) >> 8)) : (((bow >> 5) * -s.k3) >> 8));
    }
  }
  if (s.k1 !== s.lamps) {
    s.lamps = s.k1;
    const wide = s.k1 < 0 ? 20 + ((s.k1 * 7) >> 8) : 20, off = s.k1 < 0 ? 16 + ((s.k1 * 16) >> 8) : 16 - ((s.k1 * 16) >> 8); // quarters of an LED
    for (let j = 0; j < HEAT; j++) {
      const hot = 400 + j * 25;
      for (let i = 0; i < SPAN; i++) {
        const u = i - (SPAN >> 1);
        const lamp = (P, at) => pot(P, Math.min(1019, (bell(Math.min(16384, Math.floor((Math.abs(u - at) * 2896) / wide))) * hot) >> 14));
        s.WARM[j * SPAN + i] = lamp(EMBER, -off);
        s.COLD[j * SPAN + i] = lamp(ICE, off);
      }
    }
  }
  if (first) {
    s.rs = rnd32() || 1;
    s.ph[0] = rnd(s, 65536) * 65536, s.ph[1] = rnd(s, 65536) * 65536;
    for (const g of s.G) breath(s, g), (g.n = rnd(s, g.d));
    for (let i = 0; i < 400; i++) step(s);
  }
  // A drop falls as deep into calm water as into rough, as far as the water can hold it. It wakes the water, which runs three times
  // as fast for it and slows down again as the ring goes out.
  if (input && input.btnPressed && input.btnPressed[0]) s.drop = 6, s.quick = 512, s.dx = X * 128 - 768 + rnd(s, 1536), s.dy = Y * 100 + rnd(s, Y * 40), s.dip = -Math.min(5000, Math.floor(1800000 / s.wind));
  s.acc += (clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * (256 + s.quick)) >> 8;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    if (s.quick > 0) s.quick -= (s.quick >> 5) + 1;
    if (s.drop > 0) s.drop--, push(s.h, s.dx, s.dy, 760, 560, s.dip), push(s.o, s.dx, s.dy, 760, 560, s.dip);
    step(s);
  }
}
export function draw(display, params) {
  const s = params.st, { h, o, AT, PER, CAST, D, L, V, Q, APART } = s, f = Math.floor((s.acc * 32) / TICK), e = 32 - f;
  // Which part of the lights an LED sees is worked out at every second LED of every second row, 32 to an LED and from the middle
  // between the lights, and the LEDs between two are half way between.
  for (let j = -1; j <= 65; j++) {
    // the water along this row, from the six rows of cells about it, between one tick and the next
    const y = 2 * j, k = clip(y, 0, H - 1), per = PER[k], at = AT[k] + (y - k) * (per + (per >> 1)), r = ((at >> 16) - 2) * X, q = (at >> 11) & 31, b0 = B0[q], b1 = B1[q], b2 = B2[q], b3 = B3[q];
    const c0 = b0, c1 = 2 * b0 + b1, c2 = b0 + 2 * b1 + b2, c3 = b1 + 2 * b2 + b3, c4 = b2 + 2 * b3, c5 = b3;
    let p = (X << 15) - 67 * (per >> 1);
    const x0 = (p >> 16) - 2, x1 = ((p + 68 * per) >> 16) + 3;
    for (let i = x0, c = r + x0; i <= x1; i++, c++) {
      D[i] = e * (c0 * o[c] + c1 * o[c + X] + c2 * o[c + 2 * X] + c3 * o[c + 3 * X] + c4 * o[c + 4 * X] + c5 * o[c + 5 * X]) + f * (c0 * h[c] + c1 * h[c + X] + c2 * h[c + 2 * X] + c3 * h[c + 3 * X] + c4 * h[c + 4 * X] + c5 * h[c + 5 * X]);
    }
    // how it leans across, and what that throws to the eye
    for (let i = x0 + 1; i < x1; i++) L[i] = (D[i + 1] - D[i - 1]) >> 13;
    const v = V[j & 3], far = (s.wind * CAST[k]) >> 8;
    for (let x = 0, u = -67 * 16; x < 35; x++, p += 2 * per, u += 64) {
      const i = p >> 16, n = (p >> 11) & 31;
      v[x] = u + ((((B0[n] * L[i - 1] + B1[n] * L[i] + B2[n] * L[i + 1] + B3[n] * L[i + 2]) >> 8) * far) >> 11);
    }
    if (j < 1) continue;
    // How much of the lights an LED takes in: how far its neighbours look from where it does. Light drawn out wide is thin and
    // deep, light squeezed into a thread is hot.
    const m = V[(j - 1) & 3], n = V[(j - 2) & 3], w = Q[(j - 1) & 1], z = Q[j & 1];
    for (let x = 1; x < 34; x++) {
      const c = m[x], dx = Math.abs(c - m[x - 1]) + Math.abs(m[x + 1] - c), dy = Math.abs(c - n[x]) + Math.abs(v[x] - c);
      w[x] = Math.min(1023, (dx > dy ? dx + ((dy * 3) >> 3) : dy + ((dx * 3) >> 3)) >> 2);
    }
    if (j < 2) continue;
    // the two rows of LEDs from the last but one to the last
    for (let i = 0; i < 2; i++) {
      const y = 2 * (j - 2) + i, apart = APART[y];
      let c = n[1], d = z[1];
      if (i) c = (c + m[1]) >> 1, d = (d + w[1]) >> 1;
      for (let x = 0; x < W; x += 2) {
        let c2 = n[(x >> 1) + 2], d2 = z[(x >> 1) + 2];
        if (i) c2 = (c2 + m[(x >> 1) + 2]) >> 1, d2 = (d2 + w[(x >> 1) + 2]) >> 1;
        lit(display, s, x, y, c, d, apart);
        lit(display, s, x + 1, y, (c + c2) >> 1, (d + d2) >> 1, apart);
        c = c2, d = d2;
      }
    }
  }
}
function lit(display, s, x, y, v, w, apart) {
  const g = LET[w], j = HOT[w], a = ((v + apart) * g) >> 11, b = ((v - apart) * g) >> 11;
  const c = (a >= -64 && a < 64 ? s.WARM[j + a] : 0) + (b >= -64 && b < 64 ? s.COLD[j + b] : 0);
  if (c) display.setPixel(x, y, Math.min(255, c >> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023));
}
