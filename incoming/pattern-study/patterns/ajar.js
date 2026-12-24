// ===== Patternflow pattern =====
// Title:   Ajar
// Family:  light
// Idea:    Sheets of darkness lie one over another, each with the same opening cut a little wider, and light comes up from underneath. It catches the nearest edges and fades from sheet to sheet, while the opening wanders, bends and breathes.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 689; one slow height field cut into terraces, each shaded by how many LEDs away its own edge and the next one are, which is its height over its slope
// Round:   689
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Sheets=0..4, Open=-1..1, Pools=-1..1
//
// Knob 1: Bend.
// Knob 2: Sheets.
// Knob 3: Open.
// Knob 4: Pools.
// Buttons: K1 tap opens it.

const W = 64, H = 128, GW = 33, GH = 65, N = GW * GH; // the field is worked out at every other LED
const TICK = 16667; // microseconds, 60 ticks a second
const LAYERS = 16; // more sheets than are ever lit
// what the light is at the bottom, from the edge of the opening to its deepest place, and what it is on the sheets, from the lowest up; the last is the dark of the room
const DEEP = [0x041830, 0x0c5080, 0x38b8e0, 0xb0ecf0, 0xffffff], PAPER = [0x40c8ff, 0x2070f0, 0x3038c0, 0x301880, 0x140c40, 0x000000];
// how far the clocks go in a tick, 2^32 to a turn: two for the bends, two for the pools, two for the tide, two for where up the panel it is
const PACE = [945600, -649500, 1150700, -843000, 535400, 600500, 262000, 801000];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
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
const ease = (v) => (v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16);
function root(v) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// how high the sheets lie this far to the side of the middle of the opening, by 64ths: a valley with a round floor
const SIDE = new Int32Array(258);
for (let i = 0; i < 258; i++) SIDE[i] = Math.floor((root(i * i * 4096 + 655 * 655) - 655) * 1.9);
const PER = new Int32Array(1024), FIRM = new Int32Array(256); // LEDs to a sheet by its slope, and how firm an edge that slope makes
for (let i = 0; i < 1024; i++) PER[i] = Math.floor(4194304 / (i * 8 + 4 + 66));
for (let i = 0; i < 256; i++) {
  const g = Math.max(0, Math.floor(4194304 / (i * 256 + 128)) - 66);
  FIRM[i] = Math.floor((g * 256) / (g + 197));
}
// by sixteenths of an LED: the light on a sheet away from its edge, the shadow under the next one, and the edge itself
const FALL = new Int32Array(256), SHADE = new Int32Array(256), EDGE = new Int32Array(256);
for (let i = 0, a = 1 << 24, b = 1 << 24; i < 256; i++) {
  FALL[i] = 13 + Math.floor((a >> 16) * 243 / 256);
  SHADE[i] = 15 + ((ease(Math.floor((i * 256) / 144)) * 241) >> 8);
  EDGE[i] = ((b >> 16) * Math.min(256, i * 16 + 60)) >> 8;
  a -= Math.floor(a / 120), b -= Math.floor(b / 24);
}
// a colour between two, 256 to the whole way
const blend = (p, q, t) => {
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((p >> s) & 255) * (256 - t) + ((q >> s) & 255) * t) >> 8);
  return c;
};
const pot = (P, v) => {
  const k = clip(v >> 8, 0, P.length - 2);
  return blend(P[k], P[k + 1], clip(v - k * 256, 0, 256));
};
const CORE = new Uint32Array(256);
for (let i = 0; i < 256; i++) CORE[i] = pot(DEEP, i * 4);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function follow(s, by) {
  const { want, is } = s;
  let moved = 0;
  for (let i = 0; i < 4; i++) {
    const d = clip(want[i] - is[i], i === 1 ? -2 * by : -by, i === 1 ? 2 * by : by);
    is[i] += d, moved |= d;
  }
  if (!moved) return;
  const k1 = is[0], k2 = is[1], k3 = is[2], k4 = is[3];
  s.a1 = 1720 + ((k1 * (k1 < 0 ? 1430 : 490)) >> 8);
  s.a2 = 700 + ((k1 * (k1 < 0 ? 530 : 1020)) >> 8);
  s.f2 = 1206 + ((k1 * (k1 < 0 ? 0 : 490)) >> 8);
  s.many = k2 < 512 ? 192 + ((k2 * 170) >> 9) : 362 + (((k2 - 512) * 282) >> 9);
  s.deep = 1640 + ((k3 * (k3 < 0 ? 900 : 1900)) >> 8);
  s.pool = 256 + ((k4 * (k4 < 0 ? 210 : 190)) >> 8);
}
function step(s) {
  follow(s, 8);
  for (let k = 0; k < 8; k++) s.ph[k] = (s.ph[k] + PACE[k]) >>> 0;
  s.gust -= Math.floor((s.gust + 179) / 180);
  s.puff += (s.gust - s.puff) >> 4;
  const { ph, lit } = s;
  // the light climbs from sheet to sheet
  s.tide = (620 * sin(ph[4] >>> 16) + 520 * sin(ph[5] >>> 16)) >> 14;
  let to = 235 * 16 + s.tide + ((s.puff * 3) >> 2);
  for (let i = 0; i < LAYERS; i++) lit[i] += (to - lit[i]) >> 3, to = lit[i];
}
function field(s) {
  const { h, q, ph, a1, a2, f2, pool, many } = s, p0 = ph[0] >>> 16, p1 = ph[1] >>> 16, p2 = ph[2] >>> 16, p3 = ph[3] >>> 16;
  const up = (1180 * sin(ph[6] >>> 16) + 520 * sin(ph[7] >>> 16)) >> 14;
  let low = 1 << 30;
  for (let j = 0, o = 0; j < GH; j++) {
    const y = j - 32, c = (a1 * sin(y * 619 + p0) + a2 * sin(y * f2 + p1)) >> 14, yy = y * 128 - up, high = (yy * yy) >> 12, w2 = y * 783 + p2, w3 = y * 1337 + p3;
    for (let i = 0; i < GW; i++, o++) {
      const d = i * 256 - 4096 - c, m = Math.min(16383, mag(d)), k = m >> 6;
      const v = high + SIDE[k] + (((SIDE[k + 1] - SIDE[k]) * (m & 63)) >> 6) + ((pool * ((1640 * sin(w2 + ((d * 6780) >> 10)) + 820 * sin(w3 - ((d * 8084) >> 10))) >> 14)) >> 8);
      h[o] = v;
      if (v < low) low = v;
    }
  }
  // the deepest place is always this far down, so the light never goes out
  s.floor = Math.max(500, s.deep + s.tide + ((s.puff * 5) >> 3));
  for (let o = 0; o < N; o++) h[o] = ((h[o] - low - s.floor) * many) >> 8;
  for (let j = 0, o = 0; j < GH; j++) {
    const u = j ? GW : 0, d = j < GH - 1 ? GW : 0, sy = u && d ? 0 : 1;
    for (let i = 0; i < GW; i++, o++) {
      const l = i ? 1 : 0, r = i < GW - 1 ? 1 : 0, a = mag(h[o + r] - h[o - l]) << (l & r ? 0 : 1), b = mag(h[o + d] - h[o - u]) << sy;
      q[o] = PER[Math.min(1023, (a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3)) >> 3)];
    }
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) params.st = { h: new Int32Array(N), q: new Int32Array(N), A: new Int32Array(GW), B: new Int32Array(GW), ph: new Uint32Array(8), lit: new Int32Array(LAYERS), acc: 0, gust: 0, puff: 0, tide: 0, floor: 0, want: new Int32Array(4), is: new Int32Array(4), a1: 0, a2: 0, f2: 0, many: 0, deep: 0, pool: 0 };
  const s = params.st, { want } = s;
  want[0] = clip(Math.floor(kv[0] * 256), -256, 256), want[1] = clip(Math.floor(kv[1] * 256), 0, 1024), want[2] = clip(Math.floor(kv[2] * 256), -256, 256), want[3] = clip(Math.floor(kv[3] * 256), -256, 256);
  if (first) {
    s.is[0] = 1; // so that follow() has something to do
    follow(s, 2048);
    for (let k = 0; k < 8; k++) s.ph[k] = rnd32();
    for (let k = 0; k < 200; k++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 4096;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  field(s);
}
const BODY = new Uint32Array(LAYERS), RIM = new Uint32Array(LAYERS);
export function draw(display, params) {
  const s = params.st, { h, q, A, B, lit, many } = s;
  // this frame's colour of each sheet, by how high it lies, and of its edge, which takes some of the colour below
  for (let n = 0; n < LAYERS; n++) {
    const at = Math.floor((n * 256 * 256) / many), l = clip(lit[n] >> 4, 0, 256), c = pot(PAPER, Math.floor((at * 410) / 256)), under = n ? pot(PAPER, Math.floor(((at - Math.floor(65536 / many)) * 410) / 256)) : DEEP[3];
    BODY[n] = blend(0, c, l);
    RIM[n] = blend(0, blend(c, under, 150), l);
  }
  const depth = Math.floor(16711680 / Math.max(1, (s.floor * many) >> 8)); // so that the deepest place is 255
  for (let y = 0; y < H; y++) {
    const o = (y >> 1) * GW, t = y & 1 ? 3 : 1, e = 4 - t;
    for (let i = 0; i < GW; i++) A[i] = h[o + i] * e + h[o + GW + i] * t, B[i] = q[o + i] * e + q[o + GW + i] * t;
    for (let x = 0; x < W; x++) {
      const i = x >> 1, f = x & 1 ? 3 : 1, g = 4 - f, v = (A[i] * g + A[i + 1] * f) >> 4, per = (B[i] * g + B[i + 1] * f) >> 4;
      let r, gg, b;
      if (v < 0) {
        const c = CORE[Math.min(255, (-v * depth) >> 16)], k = 40 + ((SHADE[Math.min(255, (-v * per) >> 16)] * 216) >> 8);
        r = ((c >> 16) * k) >> 8, gg = (((c >> 8) & 255) * k) >> 8, b = ((c & 255) * k) >> 8;
      } else {
        const n = v >> 12;
        if (n >= LAYERS) continue;
        const z = v & 4095, near = Math.min(255, (z * per) >> 16), far = Math.min(255, ((4095 - z) * per) >> 16), firm = FIRM[per >> 8];
        const w = (EDGE[near] * firm * 205) >> 16, l = (((FALL[near] * SHADE[far]) >> 8) * (140 + ((firm * 65) >> 8)) >> 8) * (256 - w) >> 8, c = BODY[n], m = RIM[n];
        r = ((c >> 16) * l + (m >> 16) * w) >> 8, gg = (((c >> 8) & 255) * l + ((m >> 8) & 255) * w) >> 8, b = ((c & 255) * l + (m & 255) * w) >> 8;
      }
      if (r < 12 && gg < 12 && b < 12) continue;
      display.setPixel(x, y, r, gg, b);
    }
  }
}
