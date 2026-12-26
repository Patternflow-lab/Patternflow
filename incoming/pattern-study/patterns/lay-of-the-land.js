// ===== Patternflow pattern =====
// Title:   Lay of the Land
// Family:  light
// Fabric:  contours
// Idea:    One line of light climbs a hillside in the dark. It keeps level along the slope, so every hollow and shoulder of the land shows in how it bends, and the lines it has just left cool behind it from mint through blue to a thin violet thread.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 726. The contour lines of a map, read off a height made of three slow plane waves, each line as wide as it should be because its distance comes from the height's own slope
// Round:   726
// ===============================
// @matrix 64x128
// @knobs Hills=-1..1, Lines=1..3, Turn=-1..1, Hue=0..1
// Buttons: K1 tap sends the light running up the slope.
// Knob 1: Hills. How hilly the land is, from one plain slope with nearly straight lines to knolls and hollows with lines that close.
// Knob 2: Lines. How many lines the slope is drawn with, from a few broad ones to many fine ones.
// Knob 3: Turn. Which way is up. In the middle the lines lie across the panel, and they stand up leaning one way or the other at the ends.
// Knob 4: Hue. The colour of the light and of the lines it leaves, one row of five: mint, sky, orchid, rose and gold.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // a tick is in microseconds, 60 a second
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const smooth = (a, b, v) => { const t = clip(Math.trunc(((v - a) * 256) / (b - a)), 0, 256); return (t * t * (768 - 2 * t)) >> 16; }; // 0 at a, 256 at b
const SIN = new Int16Array(5121); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 2048; i++) { const v = i * (2048 - i), q = Math.floor((v * 65536) / (20971520 - 4 * v)); SIN[i] = q, SIN[i + 2048] = -q; if (i <= 1024) SIN[i + 4096] = q; }
const sine = (a) => { const i = a >>> 20, f = (a >>> 12) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 65536; b >= 1; b /= 2) if ((r + b) * (r + b) <= v) r += b; return r; };
const INV = new Int32Array(1024); // 2^20 over the root of 256 to 1023
for (let i = 256; i < 1024; i++) INV[i] = Math.floor(268435456 / root(i * 65536));
// How bright a line is, which colour it has and how much it shines around itself, by how far it is from the light in 256ths of the light's round. The light is at 160 and what lies ahead of it comes after.
const GLOW = new Int32Array(256), LEAN = new Int32Array(256), HALO = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const u = i - 160, t = clip(256 + Math.trunc((u * 256) / 180), 0, 256);
  GLOW[i] = Math.max(u > 0 ? smooth(62, 0, u) : (t * t) >> 8, 64);
  LEAN[i] = u > 0 ? clip(512 - u * 8, 0, 512) : clip(Math.trunc(((u + 76) * 512) / 72), 0, 512); // 512 is the light's own colour, 256 the one it cools through, 0 the last
  HALO[i] = (GLOW[i] * GLOW[i] * 72) >> 16;
}
const FACE = new Int32Array(257); // how bright a line is by which way the land faces, from straight down the slope to straight up it
for (let i = 0; i <= 256; i++) FACE[i] = 120 + ((smooth(51, 256, i) * 136) >> 8);
const FLAT = new Int32Array(256), SOFT = new Int32Array(128); // lines go out where the land is level; the light around the bright line, by distance
for (let i = 0; i < 256; i++) FLAT[i] = smooth(156, 58, i);
for (let i = 0; i < 128; i++) { const q = 256 - ((i * i) >> 6); SOFT[i] = (q * q) >> 8; }
const WAVE = [ // three swells in the land: length as 2^32 over LEDs, direction, how fast it moves on in a tick, how high, how steep, and how its direction sways
  { q: 28633115, a: 205074220, v: 2147484, high: 7824, steep: 1311, w: 341782 },
  { q: 44739243, a: 1162087248, v: -3006477, high: 5007, steep: 1311, w: 683564 },
  { q: 65075262, a: 1845667981, v: 3865471, high: 2591, steep: 987, w: 1025346 },
];
const EMBER = [0x000000, 0x4c1410, 0xb43c20, 0xee7638, 0xffc27c], GOLD = [0x000000, 0x46130d, 0xa64925, 0xde9f47, 0xefd783], ROSE = [0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e], ORCHID = [0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1];
const INDIGO = [0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8], LAKE = [0x000000, 0x121c51, 0x294e96, 0x4888c6, 0x95c8e5], VIOLET = [0x000000, 0x2b1350, 0x5c3499, 0x8f62c4, 0xbd98dc], MINT = [0x000000, 0x123c3f, 0x288679, 0x4ac0a5, 0x9ee8cd];
const COOL = [ // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  [MINT, LAKE, VIOLET], [LAKE, INDIGO, ORCHID], [ORCHID, INDIGO, LAKE], [ROSE, ORCHID, INDIGO], [GOLD, EMBER, ROSE],
];
// How a line swells along its own length, 256ths of the way from one swell to the next.
const SWELL = new Int32Array(256), STAGGER = new Int32Array(16); // and how far along it each line's swell is from its neighbours'
for (let i = 0; i < 16; i++) STAGGER[i] = SIN[((i * 5) & 15) << 8] * 125829;
for (let i = 0; i < 256; i++) SWELL[i] = 24 + ((smooth(122, 14, Math.abs(i - 128)) * 232) >> 8);
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), at: ints(3), sway: ints(4), light: 0, off: 0, run: 0, rush: 0, hue: -1000, along: 0, side: [new Uint32Array(257), new Uint32Array(257), new Uint32Array(257)] });

// The 257 colours of a side, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i <= 256; i++) {
    const n = Math.min(3, i >> 6), f = (i - n * 64) * 4;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
    C[i] = c;
  }
}
const lines = (k) => (k < 512 ? mix(1540, 2816, k - 256) : mix(2816, 4480, k - 512)); // in one round of the light, 256ths
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 3; i++) s.at[i] += WAVE[i].v, s.sway[i] += WAVE[i].w;
  s.sway[3] += 683564;
  s.run -= (s.run + 63) >> 6, s.rush += (s.run - s.rush) >> 4; // a tap
  const n = lines(k[1]), go = 62 - ((SIN[(s.light >> 4) + 1024] * 34) >> 12) + s.rush; // it lingers in the middle of the panel
  s.along = (s.along + 2505397) | 0;
  s.light += go, s.off = (s.off + ((go * n) >> 8) - 218) | 0; // the lines stay with the land but for a slow climb of their own
  if (s.light > 65535) s.light -= 65536, s.off = (s.off - n * 256) | 0;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : i === 3 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    for (let i = 0; i < 3; i++) s.at[i] = hash(seed + i), s.sway[i] = hash(seed + 3 + i);
    s.light = 50000, s.along = hash(seed + 6) | 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, side } = s;
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const t = Math.min(1023, k[3] * 4), c = t >> 8;
    for (let i = 0; i < 3; i++) ramp(side[i], COOL[c][i], COOL[c + 1][i], t & 255);
  }
  const up = (2927832187 + k[2] * 3000000 + sine(s.sway[3]) * 18000) | 0; // the way that is up
  const cx = sine((up + 1073741824) | 0), cy = sine(up);
  const tx = (cx * 34316) >> 14, ty = (cy * 34316) >> 14, gx0 = (cx * 2145) >> 14, gy0 = (cy * 2145) >> 14;
  const hill = k[0] < 0 ? mix(226, 60, -k[0]) : mix(226, 600, k[0]);
  const dx = [0, 0, 0], dy = [0, 0, 0], at = [0, 0, 0], A = [0, 0, 0], kx = [0, 0, 0], ky = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const w = WAVE[i], a = (w.a + sine(s.sway[i]) * 24000) | 0, c = sine((a + 1073741824) | 0), d = sine(a);
    dx[i] = Math.floor((w.q * c) / 16384), dy[i] = Math.floor((w.q * d) / 16384);
    at[i] = (s.at[i] - 32 * dx[i] - 64 * dy[i]) | 0;
    A[i] = (w.high * hill) >> 8;
    const g = (w.steep * hill) >> 8;
    kx[i] = (g * c) >> 14, ky[i] = (g * d) >> 14;
  }
  const bx = -cy * 2000, by = cx * 2000, sway = sine(s.along) * 52429; // along the slope
  const n = lines(k[1]), per = Math.floor(16777216 / n); // how high from line to line
  for (let y = 0; y < H; y++) {
    let a0 = (at[0] + y * dy[0]) | 0, a1 = (at[1] + y * dy[1]) | 0, a2 = (at[2] + y * dy[2]) | 0, t = (y - 64) * ty - 32 * tx - s.light * 64, b = (sway + 2147483648 - 32 * bx + (y - 64) * by) | 0;
    for (let x = 0; x < W; x++, a0 = (a0 + dx[0]) | 0, a1 = (a1 + dx[1]) | 0, a2 = (a2 + dx[2]) | 0, t += tx, b = (b + bx) | 0) {
      const i0 = a0 >>> 20, i1 = a1 >>> 20, i2 = a2 >>> 20;
      const h = (t >> 6) + ((SIN[i0] * A[0] + SIN[i1] * A[1] + SIN[i2] * A[2]) >> 12); // how high the land is over the light
      const line = (((h * n) >> 8) + s.off) | 0, id = (line + 32768) >> 16, part = (line - id * 65536) | 0;
      const c0 = SIN[i0 + 1024], c1 = SIN[i1 + 1024], c2 = SIN[i2 + 1024];
      const gx = gx0 + ((c0 * kx[0] + c1 * kx[1] + c2 * kx[2]) >> 12), gy = gy0 + ((c0 * ky[0] + c1 * ky[1] + c2 * ky[2]) >> 12);
      const g = gx * gx + gy * gy;
      if (g < 65536) continue; // level
      const e = (23 - Math.clz32(g)) >> 1, inv = INV[g >> (e * 2)] >> e; // 2^20 over the slope
      const flat = FLAT[Math.min(255, inv >> 4)];
      if (!flat) continue;
      const space = Math.min(16384, (inv * per) >> 10); // from line to line, 256ths of an LED
      const dist = (Math.abs(part) * space) >> 16;
      if (dist > 1600) continue;
      const u = ((h - ((part * per) >> 16) + 40960) & 65535) >> 8, glow = GLOW[u];
      const face = clip(128 + ((((gx * cx + gy * cy) >> 14) * inv) >> 13), 0, 256);
      const swell = (SWELL[(b + STAGGER[id & 15]) >>> 24] * FACE[face]) >> 8;
      const wide = (Math.min(((76 + glow * 2 + ((glow * glow * glow) >> 14)) * (66 + swell)) >> 8, (space * 104) >> 8) * flat) >> 8;
      let v = 0;
      const edge = wide + 154 - dist;
      if (edge > 0) {
        v = (glow * swell) >> 8;
        if (id & 1) v = (v * mix(clip(((space - 870) * 160) >> 8, 0, 256), 256, glow)) >> 8; // where lines crowd, every other one goes out
        v = (v * (256 - ((dist * dist) >> 12))) >> 8;
        if (edge < 256) v = (v * edge) >> 8;
      }
      v = (Math.max(v, (HALO[u] * SOFT[dist >> 4] * swell) >> 16) * flat) >> 8;
      v += (v * (256 - v)) >> 9;
      if (v < 6) continue;
      const l = LEAN[u], i = l > 255 ? 1 : 0, m = l - i * 256, p = side[1 - i][v], q = side[2 - i][v];
      const rb = ((q & 0xff00ff) * (256 - m) + (p & 0xff00ff) * m) >>> 8, gr = ((q & 0xff00) * (256 - m) + (p & 0xff00) * m) >>> 8;
      if (((rb & 0xf000f0) | (gr & 0xf000)) !== 0) display.setPixel(x, y, (rb >> 16) & 255, (gr >> 8) & 255, rb & 255); // under 16 the panel shows nothing
    }
  }
}
