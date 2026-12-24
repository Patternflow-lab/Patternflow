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

const W = 64, H = 128, GW = 33, GH = 65, N = GW * GH; // the ground is worked out at every other LED
const TICK = 16667; // microseconds, 60 ticks a second
const LAYERS = 16; // more sheets than are ever lit
const WIDE = 9000; // a gentle slope is shaded as if it were this steep, so that no sheet lies flat and black; 65536 is one sixteenth of an LED to a sheet's 4096
// the light underneath, from the side of the opening to the middle of it, and the sheets, from the lowest up; the last is the dark of the room
const DEEP = [0x401008, 0xc05018, 0xffa040, 0xffd898, 0xfff4e0], PAPER = [0xff6848, 0xd43890, 0x7838e8, 0x3450f0, 0x182c90, 0x000000];
// how far the clocks go in a tick, 2^32 to a turn: two for the bends, two for which side is steep, two for how far it stands open, two for where the light is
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
// how high the ground lies this far to the side of the middle of the opening, by 64ths of a 4096th of half the panel: a valley with a round floor
const SIDE = new Int32Array(258);
for (let i = 0; i < 258; i++) SIDE[i] = Math.floor(((root(i * i * 4096 + 429025) - 655) * 19) / 10);
const PER = new Int32Array(1024), FIRM = new Int32Array(256); // how many LEDs there are to a sheet, by how steep the ground is, and how plain an edge that makes
for (let i = 0; i < 1024; i++) PER[i] = Math.floor(4194304 / (i * 8 + 70));
for (let i = 0; i < 256; i++) {
  const g = Math.max(0, Math.floor(4194304 / (i * 256 + 128)) - 66);
  FIRM[i] = Math.floor((g * 256) / (g + 197));
}
// by sixteenths of an LED: the light on a sheet away from its edge, the shadow the next one throws on it, and the edge itself, which comes up over two LEDs
const FALL = new Int32Array(256), SHADE = new Int32Array(256), EDGE = new Int32Array(256);
for (let i = 0, a = 1 << 24, b = 1 << 24; i < 256; i++) {
  const up = ease(i * 9 + 8);
  FALL[i] = (up * (5 + (((a >> 16) * 243) >> 8))) >> 8;
  SHADE[i] = 15 + ((ease(Math.floor((i * 256) / 160)) * 241) >> 8);
  EDGE[i] = (up * (b >> 16)) >> 8;
  a -= Math.floor(a / 135), b -= Math.floor(b / 34);
}
// a colour between two, 256 to the whole way
function blend(p, q, t) {
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((p >> s) & 255) * (256 - t) + ((q >> s) & 255) * t) >> 8);
  return c;
}
const pot = (P, v) => {
  const k = clip(v >> 8, 0, P.length - 2);
  return blend(P[k], P[k + 1], clip(v - k * 256, 0, 256));
};
const CORE = new Uint32Array(256);
for (let i = 0; i < 256; i++) CORE[i] = pot(DEEP, i * 4);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the knobs are followed over half a second
function follow(s, by) {
  const { want, is } = s;
  let moved = 0;
  for (let i = 0; i < 4; i++) {
    const d = clip(want[i] - is[i], i === 1 ? -2 * by : -by, i === 1 ? 2 * by : by);
    is[i] += d, moved |= d;
  }
  if (!moved) return;
  const k1 = is[0], k2 = is[1], k3 = is[2], k4 = is[3];
  s.a1 = 1500 + ((k1 * (k1 < 0 ? 1800 : 300)) >> 8);
  s.a2 = 520 + ((k1 * (k1 < 0 ? 400 : 900)) >> 8);
  s.f2 = 1750 + ((k1 * (k1 < 0 ? 0 : 350)) >> 8);
  s.many = k2 < 512 ? 150 + ((k2 * 220) >> 9) : 370 + (((k2 - 512) * 330) >> 9);
  s.deep = 1150 + ((k3 * (k3 < 0 ? 750 : 2000)) >> 8);
  s.hump = 470 + ((k4 * (k4 < 0 ? 430 : 1300)) >> 8);
}
function step(s) {
  const { ph, lit } = s;
  follow(s, 8);
  for (let k = 0; k < 8; k++) ph[k] = (ph[k] + PACE[k]) >>> 0;
  s.gust -= Math.floor((s.gust + 179) / 180);
  s.puff += (s.gust - s.puff) >> 4;
  s.tide = (330 * sin(ph[4] >>> 16) + 290 * sin(ph[5] >>> 16)) >> 14;
  // the light climbs from sheet to sheet
  let to = 3500 + s.tide + s.puff;
  for (let i = 0; i < LAYERS; i++) lit[i] += (to - lit[i]) >> 3, to = lit[i];
}
function ground(s) {
  const { h, q, ph, a1, a2, f2, many } = s, p0 = ph[0] >>> 16, p1 = ph[1] >>> 16, p2 = ph[2] >>> 16, p3 = ph[3] >>> 16;
  // which way the opening runs, some way either side of level, and how far down the panel the middle of it is
  const way = -3000 + ((5500 * sin(ph[6] >>> 15) + 2750 * sin(p1)) >> 14), ct = sin(way + 16384), st = sin(way);
  s.at = (2600 * sin(ph[7] >>> 16) + 1300 * sin(ph[4] >>> 16)) >> 14;
  let low = 1 << 30;
  for (let j = 0, o = 0; j < GH; j++) {
    const y = (j - 32) * 256;
    for (let i = 0; i < GW; i++, o++) {
      // u is along the opening and d across it, 4096 to half the width of the panel
      const x = (i - 16) * 256, u = (x * ct + y * st) >> 14, d = ((y * ct - x * st) >> 14) - s.at - ((a1 * sin(((u * 900) >> 8) + p0) + a2 * sin(((u * f2) >> 8) + p1)) >> 14);
      const m = Math.min(16383, mag(d)), k = m >> 6, side = SIDE[k] + (((SIDE[k + 1] - SIDE[k]) * (m & 63)) >> 6);
      // one side is steeper than the other, the ground has a slow swell in it, and the floor rises and sinks along the way
      const skew = (110 * sin(((u * 700) >> 8) + p2)) >> 14, swell = (40 * sin(((u * 1337) >> 8) + p3 - ((d * 8084) >> 10))) >> 14;
      const v = ((side * (256 + (d < 0 ? -skew : skew) + swell)) >> 8) + ((s.hump * sin(((u * 1000) >> 8) + p2 + p3 + 9000)) >> 14);
      h[o] = v;
      if (v < low) low = v;
    }
  }
  // the lowest place is always as far down as the opening is open, so the light never goes out
  s.floor = Math.max(300, s.deep + s.tide + ((s.puff * 5) >> 3));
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
  if (first) params.st = { h: new Int32Array(N), q: new Int32Array(N), A: new Int32Array(GW), B: new Int32Array(GW), body: new Uint32Array(LAYERS), rim: new Uint32Array(LAYERS), ph: new Uint32Array(8), lit: new Int32Array(LAYERS), acc: 0, gust: 0, puff: 0, tide: 0, floor: 0, at: 0, want: new Int32Array(4), is: new Int32Array(4), a1: 0, a2: 0, f2: 0, many: 0, deep: 0, hump: 0 };
  const s = params.st, { want } = s;
  for (let i = 0; i < 4; i++) want[i] = clip(Math.floor(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (first) {
    s.is[1] = -1, follow(s, 2048);
    for (let k = 0; k < 8; k++) s.ph[k] = rnd32();
    for (let k = 0; k < 200; k++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 4096;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  ground(s);
}
export function draw(display, params) {
  const s = params.st, { h, q, A, B, body, rim, lit, ph, many } = s;
  // this frame's colour of each sheet, by how high it lies, and of its edge, which takes some of the colour below
  for (let n = 0, under = DEEP[3]; n < LAYERS; n++) {
    const l = clip(lit[n] >> 4, 0, 256), c = pot(PAPER, Math.floor((n * 122880) / many));
    body[n] = blend(0, c, l);
    rim[n] = blend(0, blend(c, under, 150), l);
    under = c;
  }
  const depth = Math.floor(16711680 / Math.max(1, (s.floor * many) >> 8)); // so that the lowest place is 255
  const lamp = 1024 + ((s.at * 5) >> 6) + ((330 * sin(ph[6] >>> 16)) >> 14); // where it is brightest, sixteenths of an LED down the panel
  for (let y = 0; y < H; y++) {
    const o = (y >> 1) * GW, t = y & 1 ? 3 : 1, e = 4 - t, glow = 62 + ((ease(256 - ((mag(y * 16 + 8 - lamp) * 41) >> 8)) * 194) >> 8);
    for (let i = 0; i < GW; i++) A[i] = h[o + i] * e + h[o + GW + i] * t, B[i] = q[o + i] * e + q[o + GW + i] * t;
    for (let x = 0; x < W; x++) {
      const i = x >> 1, f = x & 1 ? 3 : 1, g = 4 - f, v = (A[i] * g + A[i + 1] * f) >> 4, slope = (B[i] * g + B[i + 1] * f) >> 4;
      let r, gg, b;
      if (v < 0) {
        // the opening, dark under its edge
        const c = CORE[(Math.min(255, (-v * depth) >> 16) * glow) >> 8], k = 40 + ((SHADE[Math.min(255, (-v * slope) >> 16)] * 216) >> 8);
        r = ((c >> 16) * k) >> 8, gg = (((c >> 8) & 255) * k) >> 8, b = ((c & 255) * k) >> 8;
      } else {
        const n = v >> 12;
        if (n >= LAYERS) continue;
        // a sheet, bright by its own edge and dark under the next
        const z = v & 4095, per = Math.min(slope, WIDE), near = Math.min(255, (z * per) >> 16), far = Math.min(255, ((4095 - z) * per) >> 16), firm = FIRM[slope >> 8];
        const w = (EDGE[near] * firm * 215) >> 16, l = ((((FALL[near] * SHADE[far]) >> 8) * (140 + ((firm * 65) >> 8))) >> 8) * (256 - w) >> 8, wg = (w * glow) >> 8, lg = (l * glow) >> 8, c = body[n], m = rim[n];
        r = ((c >> 16) * lg + (m >> 16) * wg) >> 8, gg = (((c >> 8) & 255) * lg + ((m >> 8) & 255) * wg) >> 8, b = ((c & 255) * lg + (m & 255) * wg) >> 8;
      }
      if (r < 12 && gg < 12 && b < 12) continue;
      display.setPixel(x, y, r, gg, b);
    }
  }
}
