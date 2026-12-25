// ===== Patternflow pattern =====
// Title:   Trading Places
// Family:  geometry
// Fabric:  counterchange
// Idea:    A dark ground, and over it a sky with one low light along its edge. Blades lie across both, each the part that two circles share, and whatever a blade lies on it turns over: it is dark against the sky and lit against the ground, and where two of them cross it is turned back again. One row of them stands and the next lies down. When a gust goes through, the two trade places.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 710
// Round:   710
// ===============================
// @matrix 64x128
// @knobs Blade=-1..1, Rows=0..4, Lay=-1..1, Day=-1..1
// Knob 1: Blade. What each one is cut to. At -1 half of them are gone and the rest are whole circles, and only where two overlap is there still a blade; at 0 a leaf with two points; at 1 a long thin splinter.
// Knob 2: Rows. How many there are. At 0 two, and a blade in them is more than half as tall as the panel; at 2 three or four; at 4 seven rows of small ones.
// Knob 3: Lay. How they lie. At 0 a row that stands and a row that lies, in turn; at -1 all of them stand and lean together like reeds; from 0 to 1 they leave their rows one at a time, and at 1 they lie in rings that open from the middle of the panel.
// Knob 4: Day. Where the edge of the sky is. At the opening it slants across the panel; at -1 it is gone over the top, and it is night, the blades lit and out of focus; at 1 it has sunk under the foot, and it is day, the blades cut out in black.
// Buttons: K1 tap sends a ring out from the middle, and everything it goes over trades light for dark and stays that way until the next tap.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const M = 13; // blades in a row
const GAP = 31, LONG = 4700, THIN = 74, STEP = 4600; // from row to row in LEDs, and in 256ths of an LED half a blade's length, its width out of 256, and from blade to blade
const SIZE = [570, 420, 312, 226, 160]; // how big it all is for the second knob, 256ths
const GO = [3131000, 1924000, 5055000, 2506000, 1822700, 205000, 114000, 478500, 296200, 387300]; // how far each slow angle turns in a tick, 2^32 to a turn
const OPEN = [18, 40, 30, 90, 30, 0, 60, 150, 128, 60]; // where each one opens, 256 to a turn
const DYE = [0x04060f, 0x0a1c50, 0x204ca0, 0x5c94dc, 0xb4d8f4, 0xfff6dc];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const div = (a, b) => Math.trunc(a / b);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const SOFT = new Int32Array(257); // an edge, 0 outside to 256 inside
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
const LUT = new Uint32Array(129); // dark to light
for (let i = 0; i <= 128; i++) {
  const v = i * 10, n = Math.min(4, v >> 8), f = v - n * 256;
  for (let s = 16; s >= 0; s -= 8) LUT[i] |= mix((DYE[n] >> s) & 255, (DYE[n + 1] >> s) & 255, f) << s;
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const hash = (s, k, j) => {
  let h = Math.imul(Math.imul(k, 7919) + j * 104729 + s, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca77);
  return (h ^ (h >>> 13)) >>> 0;
};
const size = (v) => {
  const n = Math.min(3, v >> 8);
  return mix(SIZE[n], SIZE[n + 1], v - n * 256);
};
const turn = (a, b, t) => a + (((((b - a + 32768) & 65535) - 32768) * t) >> 8); // the short way round

function newState() {
  return { P: new Int16Array(N), ph: new Uint32Array(10), k: new Int32Array(4), want: new Int32Array(4), ring: new Int32Array(2), at: 0, row: 0, seed: 0, acc: 0, fresh: 1, flip: 128 };
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < 10; i++) s.ph[i] += GO[i];
  s.at += div(1700000, GAP * size(s.k[1] >> 8));
  if (s.at >= 65536) s.at -= 65536, s.row++;
  for (let i = 0; i < 2; i++) if (s.ring[i] && ++s.ring[i] > 72) s.ring[i] = 0, s.flip = -s.flip;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    s.fresh = 0;
    s.seed = rnd32() | 0;
    for (let i = 0; i < 10; i++) s.ph[i] = (OPEN[i] << 24) + (rnd32() >>> 6);
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.ring[s.ring[0] ? 1 : 0] = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// How hard it blows at a place, 0 to 256.
const gust = (s, o) => SOFT[clip(((sin((s.ph[0] >>> 16) + ((o * 179) >> 8)) + sin((s.ph[1] >>> 16) + ((o * 110) >> 8)) + sin((s.ph[2] >>> 16) + ((o * 289) >> 8))) * 420) >> 16, 0, 256)];

// One row of blades, cy down the panel.
function row(s, id, cy, big) {
  const h = hash(s.seed, id, 1), g = hash(s.seed, id, 2), odd = id & 1, dir = odd ? -1 : 1, ph = h & 0xff00;
  const k1 = s.k[0] >> 8, k3 = s.k[2] >> 8, k4 = s.k[3] >> 8, up = Math.max(0, -k3), over = Math.max(0, k3), round = Math.max(0, -k1), sharp = Math.max(0, k1), gone = Math.min(256, round * 2);
  const soft = k4 < 0 ? 330 - ((k4 * 800) >> 8) : mix(330, 180, k4), slope = (((h >>> 16) & 255) - 128) * 10;
  const whole = (((LONG * big) >> 8) * (196 + (((g & 255) * 150) >> 8))) >> 8, thin = (whole * mix(THIN, 22, sharp)) >> 8;
  const l = whole + ((whole * sharp * 115) >> 16), w = mix(thin, l, round), st = (((STEP * big) >> 8) * (256 - ((sharp * 100) >> 8))) >> 8, apart = odd ? st : (st * 430) >> 8; // a row that lies down needs more room
  let out = (5460 * big) >> 8; // how far out this row is when the rows are rings
  for (let e = div((cy - 16384) * 256, GAP * big), i = 0; i < 6; i++) {
    const d = clip(e, -256, 256);
    out += (out * d * (d > 0 ? 141 : 91)) >> 16, e -= d;
  }
  for (let j = 0; j < M; j++) {
    const r = hash(s.seed, id, 3 + j), b0 = (j - 2) * apart + ((apart * ((g >>> 8) & 255)) >> 8) + ((r & 255) - 128) * 5;
    const b = gust(s, ((b0 * 25 - cy * 20) >> 8) * 4);
    let X = b0, Y = cy + (((X - 8192) * (slope - 1043)) >> 16) + (((r >>> 8) & 255) - 128) * 4, len = l, half = w;
    let a = (odd ? -16384 : 0) + dir * 3700 + (slope >> 1) + (((b * 16000) >> 8) * dir) + ((sin((s.ph[3] >>> 16) + ((X * 300) >> 8) + ph) * 900) >> 14);
    if (round && (j + 1) & 2) len = mix(l, 0, gone), half = mix(w, 0, gone);
    if (up) {
      const X2 = (((j * 2 - 3) * 1230 * Math.max(205, big)) >> 8) + odd * 1024, b2 = gust(s, ((X2 * 208) >> 8) - ((cy * 104) >> 8));
      X = mix(X, X2, up), Y = mix(Y, cy, up);
      a = turn(a, -16384 + ((sin((s.ph[4] >>> 16) + ((X2 * 626 + cy * 313) >> 8)) * 3650) >> 14) + ((b2 * 6258) >> 8), up);
    }
    if (over) { // one at a time they grow small in the row and large again in the ring
      const e = clip(over * 6 - ((r >>> 16) & 255) * 5, 0, 256) * 2 - 256, grown = e < 0 ? -e : e;
      if (e >= 0) {
        const t = j * 8192 + odd * 4096, l2 = j < 8 ? Math.min((out * 116) >> 8, clip(27000 - out, 0, 7000)) : 0;
        X = 8192 + ((cos(t) * out) >> 14), Y = 16384 + ((sin(t) * out) >> 14), a = t + 16384 - dir * 3000;
        half = div(half * l2, Math.max(1, len)), len = l2;
      }
      len = (len * grown) >> 8, half = (half * grown) >> 8;
    }
    if (len > 800 && half > 60) blade(s.P, X, Y, a, len, Math.min(half, len), soft);
  }
}
// What two circles share, len and half its half length and half width. Where it lies the light and the dark change places.
function blade(P, X, Y, a, len, half, blur) {
  const soft = Math.min(blur, half + 128);
  const R = (div(len * len, half) + half) >> 3, D = R - (half >> 2); // the circles, 64ths of an LED
  const c = cos(a), n = sin(a), big = len + div(R * soft * 4, len) + 256, y0 = Math.max(0, (Y - big) >> 8), y1 = Math.min(H - 1, (Y + big) >> 8), x0 = Math.max(0, (X - big) >> 8), x1 = Math.min(W - 1, (X + big) >> 8);
  if (x0 > x1 || y0 > y1) return;
  const lim = (R * soft) >> 1, K = div(1 << 29, lim + 64), RR = R * R;
  for (let y = y0; y <= y1; y++) {
    let u = (x0 * 256 + 128 - X) * c + (y * 256 + 128 - Y) * n, v = (y * 256 + 128 - Y) * c - (x0 * 256 + 128 - X) * n;
    for (let x = x0, p = y * W + x0; x <= x1; x++, p++, u += c * 256, v -= n * 256) {
      const g = u >> 16, m = v >> 16, z = (m < 0 ? -m : m) + D, f = RR - g * g - z * z;
      if (f <= -lim) continue;
      P[p] = f >= lim ? -P[p] : (P[p] * (128 - SOFT[128 + (((f >> 6) * K) >> 16)])) >> 7;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { P, ph } = s, sw = (i) => sin(ph[i] >>> 16), big = size(s.k[1] >> 8), gap = GAP * big, k4 = s.k[3] >> 8;
  P.fill(s.flip);
  const down = 16384 - ((s.at * gap) >> 16), far = 16384 + 54 * big;
  for (let n = -div(far, gap) - 1; n * gap <= far + gap; n++) row(s, s.row + n, down + n * gap, big);
  for (let i = 0; i < 2; i++) if (s.ring[i]) blade(P, 8064, 16256, 0, s.ring[i] * 270, s.ring[i] * 270, 512);
  // the line between the sky and the dark, never quite straight and never quite still
  const an = -6200 + ((sw(5) * 2300 + sw(6) * 1300) >> 14), nx = sin(an), ny = -cos(an), of = ((sw(7) * 7600 + sw(8) * 4600) >> 14) + ((k4 * 28160) >> 8) + 1000, shine = k4 * 88; // the light stays behind when the line goes
  for (let x = 0; x < W; x++) {
    const X = x * 256 - 8064, wave = of + ((sin((ph[9] >>> 16) - X * 2) * 1280) >> 14);
    for (let y = 0; y < H; y++) {
      const d = ((X * nx + (y * 256 - 16256) * ny) >> 14) + wave, glow = d - shine; // and the light goes down sooner in the sky
      let v = P[y * W + x];
      v = d >= 600 ? v : d <= -600 ? -v : (v * (SOFT[(d * 54 + 32768) >> 8] - 128)) >> 7;
      const l = LUT[((64 + (v >> 1)) * (236 - (glow < 0 ? (Math.min(18000, -glow) * 137) >> 14 : (Math.min(10000, glow) * 220) >> 14))) >> 8];
      display.setPixel(x, y, l >> 16, (l >> 8) & 255, l & 255);
    }
  }
}
