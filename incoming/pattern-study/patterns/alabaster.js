// ===== Patternflow pattern =====
// Title:   Alabaster
// Family:  mineral
// Fabric:  stone
// Idea:    A slab of veined stone passes slowly in the dark with a lamp behind it. The stone glows only where the lamp is near, honey going down to brown, and a second lamp, a violet one, comes and goes at the edge of the first.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 703; the stone is value noise bent by value noise (domain warping), its veins the places where a second field crosses zero, and light is let through by Beer's law
// Round:   703
// ===============================
// @matrix 64x128
// @knobs Veins=-1..1, Lamp=0..4, Second=-1..1, Fold=-1..1
//
// Knob 1: Veins. What stone it is. At -1 it is clear and milky with hardly a line in it; at 0 a few dark veins cross it; at 1 it is broken all through into small pale panes.
// Knob 2: Lamp. How far behind the stone the lamps stand. At 0 one is close, a small hot place in the dark; at 4 it is far back and the whole slab warms.
// Knob 3: Second. The violet lamp. At -1 it is out and there is only honey; at 0 it hangs back behind the first; at 1 the warm one is out and the stone is lit violet.
// Knob 4: Fold. How far the stone was folded while it was soft. At -1 the veins are nearly straight seams; at 1 they turn back on themselves.
// Buttons: K1 tap brings the lamps right up against the stone; the slab lights through to its edges and sinks back over four seconds.

const W = 64, H = 128;
const GX = 34, GY = 68; // the stone is kept at every second LED, as a loop of rows the panel slides along
const REACH = 3400; // how far from a lamp there is light, in steps of four square LEDs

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
// e to the minus q, q in 64ths, Q12
const FALL = new Int32Array(512);
for (let i = 0, v = 268435456; i < 512; i++) FALL[i] = (v + 32768) >> 16, (v = Math.floor((v * 64520) / 65536));
const fall = (q) => (q > 511 ? 0 : FALL[q]);
function root(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// The two lights on the stone, from none to full, ten bits a channel so that two add without a carry.
const CANDLE = [0x000000, 0x1e1002, 0x56340a, 0xa06c1c, 0xd8a044, 0xf4d08c, 0xfff0cc];
const DUSK = [0x000000, 0x100c22, 0x302054, 0x604688, 0x9a80ba, 0xc8b4e0, 0xf0e8f8];
function pour(P) {
  const out = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const at = i * 6, k = Math.min(5, at >> 8), f = at - k * 256;
    let c = 0;
    for (let j = 16; j >= 0; j -= 8) {
      const a = (P[k] >> j) & 255, b = (P[k + 1] >> j) & 255;
      c = c * 1024 + a + (((b - a) * f) >> 8);
    }
    out[i] = c;
  }
  return out;
}
const HONEY = pour(CANDLE), MAUVE = pour(DUSK);

// a number from -32768 to 32767 that belongs to one corner of a grid
function corner(x, y) {
  let h = (Math.imul(x & 65535, 374761393) + Math.imul(y & 65535, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 65535) - 32768;
}
// and smoothly between the corners; x and y Q16
function noise(x, y) {
  const X = x >> 16, Y = y >> 16, a = (x >> 8) & 255, b = (y >> 8) & 255;
  const u = (a * a * (768 - 2 * a)) >> 16, v = (b * b * (768 - 2 * b)) >> 16;
  const p = corner(X, Y), q = corner(X, Y + 1), m = p + (((corner(X + 1, Y) - p) * u) >> 8), n = q + (((corner(X + 1, Y + 1) - q) * u) >> 8);
  return m + (((n - m) * v) >> 8);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function newState() {
  return { ph: [0, 0, 0, 0, 0], VEIN: new Int16Array(GX * GY), THICK: new Uint8Array(GX * GY), last: 0, seed: 0, at: 0, part: 0, fold: 999, k1: 999, k3: 0, w: 0, LINE: new Uint8Array(1024), SHINE: new Int16Array(REACH), DEEP: new Uint16Array(256), flare: 0, up: 0, n: [new Int32Array(GX), new Int32Array(GX)] };
}
const RATE = [171, 109, 139, 83, 47]; // turns, in 2^32nds a microsecond

// one row of the stone, two LEDs of it
function cut(s, j) {
  const fold = 232 + ((s.fold * 150) >> 8), y = (Math.imul(j, 5400) + s.seed) | 0, o = (((j % GY) + GY) % GY) * GX;
  for (let i = 0; i < GX; i++) {
    const x = i * 5400;
    const u = (x + ((noise((x + 196608) | 0, y) * fold) >> 7)) | 0, v = (y + ((noise((x + 589824) | 0, (y + 327680) | 0) * fold) >> 7)) | 0;
    s.VEIN[o + i] = (noise((u + (u >> 1)) | 0, (v + (v >> 1)) | 0) >> 3) + (noise(Math.imul(u >> 2, 13), Math.imul(v >> 2, 13)) >> 4); // Q12
    s.THICK[o + i] = clip(82 + (noise((u + 458752) | 0, (v + 131072) | 0) >> 8), 0, 255);
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const k1 = kn(kv[0], -256, 256), k2 = kn(kv[1], 0, 1024), fold = kn(kv[3], -256, 256) >> 3 << 3;
  s.k3 = kn(kv[2], -256, 256);
  if (first) {
    for (let i = 0; i < 5; i++) s.ph[i] = rnd32();
    s.seed = rnd32() >>> 5;
    for (let i = 0; i < 256; i++) s.DEEP[i] = fall((i * 83) >> 8) >> 4; // what a thickness lets through, Q8
  }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (let i = 0; i < 5; i++) s.ph[i] = (s.ph[i] + us * RATE[i]) >>> 0;
  // the slab goes by, a little over one LED a second
  s.part += us;
  while (s.part >= 1600000) s.part -= 1600000, s.at = (s.at + 1) | 0;
  if (fold !== s.fold) {
    s.fold = fold;
    for (let j = 0; j < GY - 2; j++) cut(s, s.at + j);
    s.last = s.at + GY - 3;
  }
  while (s.last - s.at < GY - 3) s.last++, cut(s, s.last);
  if (k1 !== s.k1) {
    // How dark the stone is by how far it is from a vein: one vein where the field crosses zero, and as the knob turns up one more on either side.
    s.k1 = k1;
    const deep = 98 + ((k1 * (k1 < 0 ? 90 : 44)) >> 8), more = k1 > 0 ? (k1 * 104) >> 8 : 0;
    for (let i = 0; i < 1024; i++) {
      const n = i * 8, line = (d) => fall(Math.min(511, (d < 0 ? -d : d) * 7 >> 6)) >> 4;
      const sum = line(n) * deep + line((n - 2100) * 2) * more;
      s.LINE[i] = Math.min(255, fall(Math.min(511, sum >> 7)) >> 4);
    }
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.up = 300000;
  if (s.up > 0) s.up -= us, s.flare = Math.min(65536, s.flare + ((us * 14) >> 6));
  else s.flare -= Math.floor((s.flare * (us >> 6)) / 20000);
  const w = (((11 * 256 + k2 * 5) * (256 + ((s.flare * 200) >> 16))) >> 8) >> 3 << 3; // how wide the light falls, Q8 LEDs
  if (w !== s.w) {
    s.w = w;
    const per = Math.floor(17179869184 / (w * w)), far = Math.floor(3813004 / w); // 64 / w squared and 64 / 1.1 w
    for (let i = 0; i < REACH; i++) {
      const near = fall(Math.min(511, (i * 4 * per) >> 12)), wide = fall(Math.min(511, (root(i * 1024) * far) >> 12));
      s.SHINE[i] = (near * 285 + wide * 48) >> 12;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { VEIN, THICK, LINE, DEEP, SHINE, ph, n } = s, slow = (i) => sin(ph[i] >>> 16);
  // where the two lamps are, sixteenths of an LED, and how much each gives, Q8
  const ax = 504 + ((slow(0) * 250) >> 14), ay = 930 + ((slow(1) * 560) >> 14), bx = 504 - ((slow(2) * 290) >> 14), by = 1080 - ((slow(3) * 600) >> 14);
  const ease = (v) => (v * v * (768 - 2 * v)) >> 16, more = (s.flare * 90) >> 16;
  const warm = ((256 - ease(clip(((s.k3 - 96) * 410) >> 8, 0, 256))) * (256 + more)) >> 8, cold = (ease(clip(s.k3 + 128 + ((slow(4) * 60) >> 14), 0, 256)) * (256 + more)) >> 8;
  const slip = Math.floor(s.part / 6250); // 256ths of a row of the stone
  for (let y = 0; y < H; y++) {
    const pos = y * 128 + slip, j = s.at + (pos >> 8), f = pos & 255, a = (((j % GY) + GY) % GY) * GX, b = ((((j + 1) % GY) + GY) % GY) * GX, V = n[0], T = n[1];
    for (let i = 0; i < GX; i++) V[i] = VEIN[a + i] * 256 + (VEIN[b + i] - VEIN[a + i]) * f, T[i] = THICK[a + i] * 256 + (THICK[b + i] - THICK[a + i]) * f;
    const da = ((y * 16 - ay) * 13) >> 4, db = ((y * 16 - by) * 13) >> 4, ya = da * da, yb = db * db;
    for (let x = 0; x < W; x++) {
      const i = x >> 1, v = x & 1 ? (V[i] + V[i + 1]) >> 9 : V[i] >> 8, t = x & 1 ? (T[i] + T[i + 1]) >> 9 : T[i] >> 8;
      const pass = LINE[Math.min(1023, (v < 0 ? -v : v) >> 3)] * DEEP[t];
      const ea = x * 16 - ax, eb = x * 16 - bx, qa = (ea * ea + ya) >> 10, qb = (eb * eb + yb) >> 10;
      const c = HONEY[Math.min(255, (((pass * (qa < REACH ? SHINE[qa] : 0)) >> 8) * warm) >> 16)] + MAUVE[Math.min(255, (((pass * (qb < REACH ? SHINE[qb] : 0)) >> 8) * cold) >> 16)];
      const R = Math.min(255, c >>> 20), G = Math.min(255, (c >>> 10) & 1023), B = Math.min(255, c & 1023);
      if (R > 15 || G > 15 || B > 15) display.setPixel(x, y, R, G, B);
    }
  }
}
