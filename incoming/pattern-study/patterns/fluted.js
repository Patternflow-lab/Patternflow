// ===== Patternflow pattern =====
// Title:   Fluted
// Family:  glass
// Fabric:  refraction
// Idea:    Lamps drift in the dark behind a sheet of fluted glass. Crimson ones rise and golden ones sink, and every flute bends its own copy of them, so a round lamp stands on the panel as a row of tall slivers that swell and thin as it sways. Where two lamps pass each other their light runs together into copper, and past their edges it falls through violet into black.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 699; refraction by a sheet of cylinder lenses, the reeded glass of doors and lampshades, each lens sampling a stretch of the picture behind it far wider than itself
// Round:   699
// ===============================
// @matrix 64x128
// @knobs Pane=-1..1, Flutes=0..4, Behind=-1..1, Melt=-1..1
//
// Knob 1: Pane. How the flutes are cut. At -1 they are rings round one middle, like the lens of a lighthouse; at 0 they stand straight; at 1 a second set crosses them and the glass is a wall of small blocks, each with the whole scene in it.
// Knob 2: Flutes. How many there are. At 0 the panel is two great lenses side by side; at 2 eight flutes; at 4 fourteen thin ones.
// Knob 3: Behind. What burns behind the glass. At -1 giants that fill the panel as they pass; at 0 eight lamps; at 1 a dozen sparks.
// Knob 4: Melt. The glass itself. At -1 it is polished flat and the lamps show bare and round; at 0 the flutes are cut straight; at 1 they have run, and wave from side to side.
// Buttons: K1 tap turns the glass a quarter round, and the slivers swing over with it. The next tap turns it on.

const W = 64, H = 128;
const NX = 65, NY = 81; // the lamps are worked out at every second LED, from 32 LEDs left of the panel to 32 right of it and from 16 above to 16 below
const GX = 33, GY = 65; // and how the glass lies at every second LED of the panel
const TICK = 16667; // microseconds, 60 ticks a second
const MOST = 12; // lamps
const TURN = [0, 2147483648, 1073741824, 3221225472, 536870912, 2684354560]; // the places in line of the six that rise and the six that sink, 2^32 to a whole way
const STEADY = 96; // how much of the light gets through a groove, Q8

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine and cosine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// how bright a lamp is by the square of the way out from its middle to the end of its glow
const LAMP = Int32Array.from({ length: 257 }, (_, q) => {
  const t = Math.min(256, 333 - ((root(q * 256) * 333) >> 8));
  return Math.min(255, (t * t * (t + 77)) / 85248 | 0);
});
// lamps of one kind that lie over each other: their light adds up, and less and less of it once it is bright
const HEAP = Int32Array.from({ length: 512 }, (_, v) => (v < 176 ? v : 255 - Math.floor(((511 - v) * (511 - v) * 79) / 112225)));
// a lamp's colours from the end of its glow to its middle: one that rises, one that sinks, and where the two cross
const RISE = [0x000000, 0x38040e, 0xb01020, 0xf83830, 0xff8a68, 0xffdcc0], SINK = [0x000000, 0x06182c, 0x1c5070, 0x58a8c0, 0xa8e0e8, 0xecfcfc], BOTH = [0x000000, 0x280c1c, 0x903048, 0xe8706c, 0xffb098, 0xffe4d4];
const shade = (P, v, s) => {
  const g = Math.min(4, Math.floor(v / 51)), a = (P[g] >> s) & 255, b = (P[g + 1] >> s) & 255;
  return a + (((b - a) * (v - g * 51) * 5) >> 8);
};
const DYE = new Int32Array(4096); // by how much of each there is, 64 steps of one by 64 of the other
for (let b = 0; b < 64; b++) for (let a = 0; a < 64; a++) {
  const v = Math.min(255, Math.max(a, b) * 4 + Math.min(a, b)), w = a + b ? Math.floor((b * 512) / (a + b)) : 0;
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const m = shade(BOTH, v, s);
    c |= (w < 256 ? mix(shade(RISE, v, s), m, w) : mix(m, shade(SINK, v, s), w - 256)) << s;
  }
  DYE[b * 64 + a] = c;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const lamps = () => new Int32Array(MOST), nodes = () => new Int32Array(GX * GY);
  const s = {
    q: new Uint32Array(MOST), e: lamps(), x: lamps(), y: lamps(), g: lamps(), r: lamps(), w: new Uint32Array(MOST), wr: lamps(), // the lamps: how far along its way each is and how far out of its turn, place Q8, girth Q8, radius Q4, where in its sway and how fast that runs
    F: new Uint32Array(NX * NY), // the light behind the glass, rising lamps in the low half and sinking ones in the high
    G: nodes(), U: nodes(), V: nodes(), // at each node: which flute, 65536ths, and the way across it, Q8
    ph: new Uint32Array(6), k: new Int32Array(4), turn: 0, tv: 0, to: 0, acc: 0,
  };
  for (let i = 0; i < 6; i++) s.ph[i] = rnd32();
  for (let i = 0; i < MOST; i++) {
    born(s, i);
    s.q[i] = s.ph[i & 1] + TURN[i >> 1];
  }
  return s;
}
function born(s, i) {
  const a = rnd32(), b = rnd32();
  s.x[i] = 1536 + (((a >>> 16) * 3328) >> 14);
  s.g[i] = 160 + (((a & 255) * 3) >> 2);
  s.e[i] = ((a >> 8) & 255) * 2097152;
  s.w[i] = b;
  s.wr[i] = (9000000 + ((b & 0xffffff) >> 1)) * (b >>> 31 ? 1 : -1);
}
// how wide lamp i ought to be: four giants to the left, eight in the middle, a dozen sparks to the right
const girth = (i, k3) => (k3 > 0 ? (i < 8 ? mix(340, 176, k3) : (176 * Math.min(256, k3 * 2)) >> 8) : i < 4 ? mix(340, 800, -k3) : i < 8 ? mix(340, 0, Math.min(256, -k3 * 2)) : 0);

function step(s) {
  const k3 = s.k[2] >> 8;
  s.ph[2] += 2700000, s.ph[3] += 1900000, s.ph[4] += 9100000, s.ph[5] += 6300000;
  // each line keeps its own pace, now quicker and now slower
  const pace = [12800000 + sin(s.ph[2] >>> 16) * 420, 11200000 + sin(s.ph[3] >>> 16) * 380];
  s.ph[0] += pace[0], s.ph[1] += pace[1];
  s.tv += ((s.to - s.turn) >> 7) - (s.tv >> 4) - (s.tv >> 5);
  s.turn += s.tv;
  for (let i = 0; i < MOST; i++) {
    s.r[i] += (((girth(i, k3) * s.g[i]) >> 8) - s.r[i]) >> 3;
    s.w[i] += s.wr[i];
    const was = s.q[i], late = (s.ph[i & 1] + TURN[i >> 1] + s.e[i] - was) | 0;
    s.q[i] = was + pace[i & 1] + (late >> 9);
    if (s.q[i] < was && was - s.q[i] > 2147483648) born(s, i); // off one end and on again at the other, another lamp
    const far = s.r[i] * 24, way = ((s.q[i] >>> 20) * (32768 + far * 2)) >> 12;
    s.y[i] = i & 1 ? way - far : 32768 + far - way;
  }
}

function lamps(s) {
  const { F } = s;
  F.fill(0);
  for (let i = 0; i < MOST; i++) {
    const R = s.r[i] * 2; // how far its glow reaches, Q4
    if (R < 40) continue;
    const cx = (s.x[i] >> 4) + ((sin(s.w[i] >>> 16) * 300) >> 14) + 512, cy = (s.y[i] >> 4) + 256, R2 = R * R, inv = Math.floor(268435456 / R2), one = i & 1 ? 65536 : 1;
    const i0 = Math.max(0, (cx - R + 31) >> 5), i1 = Math.min(NX - 1, (cx + R) >> 5), j0 = Math.max(0, (cy - R + 31) >> 5), j1 = Math.min(NY - 1, (cy + R) >> 5);
    for (let j = j0; j <= j1; j++) {
      const dy = j * 32 - cy;
      for (let q = i0, n = j * NX + i0; q <= i1; q++, n++) {
        const dx = q * 32 - cx, d = dx * dx + dy * dy;
        if (d < R2) F[n] += LAMP[(((d >> 4) * inv) >>> 16) & 511] * one;
      }
    }
  }
  for (let n = 0; n < NX * NY; n++) if (F[n]) F[n] = HEAP[Math.min(F[n] & 65535, 511)] + HEAP[Math.min(F[n] >>> 16, 511)] * 65536;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  const want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3] - 0.06, -256, 256)];
  if (first) for (let i = 0; i < 4; i++) s.k[i] = want[i];
  const tick = () => {
    for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 2;
    step(s);
  };
  if (first) for (let i = 0; i < 60; i++) tick();
  if (input && input.btnPressed && input.btnPressed[0]) s.to += 16384;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, tick();
}

export function draw(display, params) {
  const s = params.st, { F, G, U, V, ph } = s, k = (i) => (s.k[i] + 128) >> 8, k1 = k(0), k2 = k(1), k4 = k(3);
  lamps(s);
  const n = 512 + ((k2 * 768) >> 8); // flutes across the panel, Q8
  const clear = k4 < 0 ? -k4 : 0, melt = k4 > 0 ? k4 : 0, wide = mix(1000, 0, clear); // how wide a stretch of the dark each flute shows, Q4 LED
  const ca = cos(s.turn), sa = sin(s.turn), gx = (ca * n) >> 12, gy = (sa * n) >> 12; // 65536ths of a flute an LED
  const ring = k1 < 0, cross = k1 > 0 ? k1 : 0, dist = ring ? Math.min(24000, Math.floor((1024 * (256 + k1)) / -k1)) : 0; // how far off the middle of the rings is
  const cx = 512 - ((ca * dist) >> 14), cy = 1024 - ((sa * dist) >> 14);
  const p0 = ph[4] >>> 16, p1 = ph[5] >>> 16;
  for (let j = 0, m = 0; j < GY; j++) for (let i = 0; i < GX; i++, m++) {
    const px = i * 4 - 64, py = j * 4 - 128; // half LEDs from the middle
    let g = (px * gx + py * gy) >> 1, u = ca >> 6, v = sa >> 6;
    if (ring) {
      const dx = i * 32 - cx, dy = j * 32 - cy, d = root(dx * dx + dy * dy) + 1;
      g = ((d - dist) * n) >> 2, u = ((dx * 256) / d) | 0, v = ((dy * 256) / d) | 0;
    }
    if (melt) { // the flutes run, in two slow waves along them
      const a = (py * ca - px * sa) >> 14;
      g += (((sin(a * 420 + p0) * 9 + sin(a * 910 - p1) * 5) >> 7) * ((n * melt) >> 8)) >> 5;
    }
    G[m] = g, U[m] = u, V[m] = v;
  }
  const deep = mix(STEADY, 256, clear), slant = 256 - clear;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = (y >> 1) * GX + (x >> 1), q = (y & 1) * 2 + (x & 1);
    const at = (T) => (q === 0 ? T[m] : q === 1 ? (T[m] + T[m + 1]) >> 1 : q === 2 ? (T[m] + T[m + GX]) >> 1 : (T[m] + T[m + 1] + T[m + GX] + T[m + GX + 1]) >> 2);
    const g = at(G), u = at(U), v = at(V);
    const f = (g & 65535) - 32768, over = (wide * f) >> 16, bow = (((f >> 8) * (f >> 8)) * wide) >> 17;
    let X = x * 16 + 8 + ((bow * v - over * u) >> 8), Y = y * 16 + 8 + ((bow * u - over * v) >> 8);
    let edge = 32768 - abs(f), sh = 250 + ((f * slant) >> 16);
    if (cross) { // a second set of flutes across the first, every other row of them set half a block over
      const px = x * 2 - 64, py = y * 2 - 128, h = ((py * gx - px * gy) >> 1) + ((g >> 16) & 1) * cross * 128, e = (h & 65535) - 32768, w2 = (((wide * e) >> 16) * cross) >> 8;
      X += (w2 * v) >> 8, Y -= (w2 * u) >> 8;
      edge = Math.min(edge, 32768 - abs(e) + (256 - cross) * 128);
      sh += (e * cross) >> 17;
    }
    sh = (sh * Math.min(256, Math.floor((edge * 32) / n) + deep)) >> 8;
    X = clip(X + 512, 0, 2047), Y = clip(Y + 256, 0, 2559);
    const o = (Y >> 5) * NX + (X >> 5), a = (X & 31) >> 1, b = (Y & 31) >> 1;
    const light = ((F[o] * (16 - a) + F[o + 1] * a) * (16 - b) + (F[o + NX] * (16 - a) + F[o + NX + 1] * a) * b) >>> 0;
    if (!light) continue;
    const c = DYE[(clip(((light >>> 24) * sh) >> 10, 0, 63) << 6) + clip((((light >> 8) & 255) * sh) >> 10, 0, 63)];
    display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
  }
}
