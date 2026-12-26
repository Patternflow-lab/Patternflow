// ===== Patternflow pattern =====
// Title:   Slip Face
// Family:  light
// Fabric:  crests
// Idea:    Dunes from high up on a night with a moon. The sand is dark, and there is light only where a slope climbs to its crest; past the crest it drops away into nothing. The small dunes run faster than the large ones, catch them up, and go in under them.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 716; two families of crest lines at their own spacing and speed, sorted again in every column so that whichever is ahead there keeps the light, and each crest lit by how squarely it faces the moon
// Round:   716
// ===============================
// @matrix 64x128
// @knobs Crest=-1..1, Dunes=0..4, Moon=-1..1, Reach=-1..1
// Knob 1: Crest. How the crests lie. At -1 they are long and nearly straight and run down the panel on a slant; at 0 they bend like an S; at 1 they are rows of half moons with their horns down.
// Knob 2: Dunes. How many there are. At 0 two or three wide ones, at 2 six or seven, at 4 a dozen and more, flatter.
// Knob 3: Moon. Where the light comes from. At 0 a little from the left; at -1 from the right, so that the bright slopes and the plum ones change places; at 1 so far to the left that only the steepest slopes catch it.
// Knob 4: Reach. How far down from the crest the light reaches. At -1 it is a thread along the edge, at 1 it fills the slope.
// Buttons: K1 tap sends a gust; the dunes run, and light streams off every crest into the dark and settles in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MAX = 48; // microseconds, 60 ticks a second; the most crests at once
const MOONLIT = [0x000000, 0x101420, 0x30405c, 0x7490ac, 0xc0d0d8, 0xfff8e8], PLUM = [0x000000, 0x180c18, 0x502848, 0x985878, 0xd49cac, 0xf4d8dc];
const GO = [1300000, 830000, 610000, 1510000, 470000]; // the slow angles: three bends, the gust's edge, the moon
const RUN = [31, 66]; // how fast each family goes, 65536ths a tick of the way from one crest to the next
const NEAR = 2048; // where two crests are closer than this they share their light, 256ths of an LED

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const root = (n) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b; return r; };
const SIN = new Int32Array(1025), HORN = new Int32Array(1025); // Q14: a sine, and as long and as high a row of arches, points down
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
for (let i = 0; i <= 1024; i++) { const v = SIN[i >> 1] >> 2; HORN[i] = 18000 - ((root(v * v + 500000) * 33600) >> 12); }
const ROOT = Int32Array.from({ length: 1025 }, (_, i) => Math.floor(134217728 / root((16384 + i * i) * 4096))); // Q14: one over the length of a slope of 1 in 128ths
const REACH = [0, 1, 2].map(() => new Int32Array(257)); // the light from the foot of a slope to its crest, of 1024: a thread, as it opens, a full slope
for (let i = 0; i <= 256; i++) { const u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12, z = (w * w) >> 12; REACH[0][i] = (z * w) >> 14, REACH[1][i] = (v * 3 + w * 5) >> 5, REACH[2][i] = (u * 3 + v * 5) >> 5; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const horn = (a) => { const i = (a >> 6) & 1023; return HORN[i] + (((HORN[i + 1] - HORN[i]) * (a & 63)) >> 6); };
const ramp = (S, i) => { // ten bits a channel, so that two add without a carry
  const m = S.length - 1, n = Math.min(m - 1, (i * m) >> 10), f = i * m - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = c * 1024 + p + (((q - p) * f) >> 10); }
  return c;
};
const COL = Uint32Array.from({ length: 1024 }, (_, i) => ramp(MOONLIT, i)), DIM = Uint32Array.from({ length: 1024 }, (_, i) => ramp(PLUM, i));
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const newState = () => ({
  seed: 1, acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), at: ints(2), n: ints(2), gust: 0, reach: 9999, LIT: ints(257), A: new Uint16Array(W * H), B: new Uint16Array(W * H),
  y0: ints(MAX), y1: ints(MAX), y2: ints(MAX), base: ints(MAX), pa: ints(MAX), pb: ints(MAX), order: ints(MAX), root: ints(MAX), l1: ints(MAX), l2: ints(MAX),
});
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) s.ph[i] += GO[i];
  for (let f = 0; f < 2; f++) { s.at[f] += RUN[f] + ((RUN[f] * s.gust) >> 10); if (s.at[f] >= 65536) s.at[f] -= 65536, s.n[f]++; }
  s.gust -= (s.gust >> 6) + (s.gust > 0 ? 1 : 0);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 4; i++) s.ph[i] = hash(s.seed + i);
    s.at[0] = hash(s.seed + 9) & 65535, s.at[1] = hash(s.seed + 10) & 65535;
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 4096;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, A, B, LIT, base, pa, pb, order, l1, l2 } = s;
  if (s.reach !== k[3]) { s.reach = k[3]; const t = Math.abs(k[3]), Q = REACH[k[3] < 0 ? 0 : 2]; for (let i = 0; i <= 256; i++) LIT[i] = mix(REACH[1][i], Q[i], t); }
  A.fill(0), B.fill(0); // the moon's light and the sky's on each LED, of 1024
  const line = Math.max(0, -k[0]), arch = Math.max(0, k[0]);
  const gap = k[1] < 512 ? mix(25000, 16600, k[1] >> 1) : mix(16600, 7400, (k[1] - 512) >> 1); // from one large dune to the next, 256ths of an LED; the small ones are closer
  const tall = mix(256, 130, k[1] >> 2), tilt = (line * 300) >> 8, half = 23400 + tilt * 32, longest = mix(9000, 14000, Math.max(0, k[3])), foot = mix(140, 256, Math.max(0, k[3]));
  let m = 0;
  for (let f = 0; f < 2; f++) {
    const G = f ? (gap * 190) >> 8 : gap, far = Math.trunc(half / G) + 1;
    for (let j = -far; j <= far && m < MAX; j++, m++) {
      const h = hash((j - s.n[f]) * 2 + f + s.seed);
      base[m] = 16384 + j * G + ((s.at[f] * (G >> 4)) >> 12) + ((((h & 255) - 128) * G) >> 11);
      pa[m] = (h >>> 8) & 65535, pb[m] = (h >>> 3) & 65535, order[m] = m;
    }
  }
  const p0 = s.ph[0] >>> 16, p1 = 65536 - (s.ph[1] >>> 16), p2 = s.ph[2] >>> 16;
  const bend = (mix(mix(3300, 700, line), 700, arch) * tall) >> 8, own = (mix(mix(1300, 700, line), 900, arch) * tall) >> 8, horns = (arch * 8 * tall) >> 8;
  const crest = (i, x) => { // where a crest is in this column, 256ths of an LED
    const y = base[i];
    let v = y + ((sin(x * 620 + ((y * 3) >> 1) + p0) * bend) >> 14) + ((sin(x * 980 + pa[i] + p1) * own) >> 14) + ((sin(x * 1500 + pb[i] + p2) * (own >> 2)) >> 14) + (x - 32) * tilt;
    if (horns) v += (horn(x * 1500 + pa[i]) * horns) >> 14;
    return v;
  };
  const az = (k[2] < 0 ? mix(5000, -9400, -k[2]) : mix(5000, 9800, k[2])) + ((sin(s.ph[4] >>> 16) * 2600) >> 14), sx = sin(az) >> 4, cx = sin(az + 16384) >> 4, dx = -sin((az * 5) >> 2) >> 4, ex = sin(((az * 5) >> 2) + 16384) >> 4;
  const moon = 1024 + Math.max(0, Math.abs(sx) - 440), sky = Math.min(1024, Math.abs(sx) * 2) * 3 >> 2;
  for (let i = 0; i < m; i++) s.y1[i] = crest(i, -1), s.y2[i] = crest(i, 0);
  for (let x = 0; x < W; x++) {
    const y = s.y2, was = s.y1, next = s.y0;
    s.y0 = was, s.y1 = y, s.y2 = next;
    for (let i = 0; i < m; i++) {
      next[i] = crest(i, x + 1);
      const slope = clip((next[i] - was[i]) >> 1, -2040, 2040), q = s.root[i] = ROOT[Math.abs(slope) >> 1];
      const f1 = Math.max(0, (((slope * sx) >> 8) + cx) * q >> 14), f2 = Math.max(0, (((slope * dx) >> 8) + ex) * q >> 14); // how squarely it faces the moon here, and the sky across from it, of 1024
      l1[i] = Math.min(1023, (((f1 * f1) >> 10) * moon) >> 10), l2[i] = (((f2 * f2) >> 10) * sky) >> 10;
    }
    for (let i = 1; i < m; i++) { const o = order[i]; let j = i - 1; while (j >= 0 && y[order[j]] > y[o]) order[j + 1] = order[j], j--; order[j + 1] = o; }
    for (let i = 1; i < m; i++) {
      const o = order[i], b = order[i - 1], n = i + 1 < m ? order[i + 1] : o, yc = y[o], len = yc - y[b];
      if (yc < -4096 || yc - len > 34000 || len < 64) continue;
      const below = n === o ? 0 : Math.max(0, NEAR - (y[n] - yc)) >> 4, above = Math.max(0, NEAR - len) >> 4, size = Math.min(1024, (len * 5) >> 4); // a small dune is a low one, and gets less
      const a = ((l1[o] + (((l1[n] - l1[o]) * below + (l1[b] - l1[o]) * above) >> 8)) * size) >> 10, c = ((l2[o] + (((l2[n] - l2[o]) * below + (l2[b] - l2[o]) * above) >> 8)) * size) >> 10;
      const long = Math.min(len, longest, 1500 + ((len * foot) >> 8)), inv = Math.trunc(16777216 / long), soft = Math.min(1600, Math.trunc(5900000 / s.root[o])), edge = soft >> 1, sinv = Math.trunc(16777216 / soft);
      for (let v = Math.max(0, (yc - long + 255) >> 8), last = Math.min(H - 1, (yc + edge) >> 8); v <= last; v++) {
        const d = yc - v * 256, e = (LIT[d <= 0 ? 256 : 256 - ((d * inv) >> 16)] * (d >= edge ? 256 : ((d + edge) * sinv) >> 16)) >> 8, p = v * W + x;
        A[p] = Math.max(A[p], (e * a) >> 10), B[p] = Math.max(B[p], (e * c) >> 10);
      }
      if (s.gust > 64) { // light that has left the crest, thinner the further it goes
        const far = 1024 + ((s.gust * (900 + ((sin(x * 2300 + pa[o] + (s.ph[3] >>> 14)) + sin(x * 3700 + pb[o] - (s.ph[3] >>> 15))) >> 6))) >> 9), g = Math.min(256, s.gust >> 3), finv = Math.trunc(16777216 / far);
        for (let v = Math.max(0, (yc + 255) >> 8), last = Math.min(H - 1, (yc + far) >> 8); v <= last; v++) {
          const u = 256 - (((v * 256 - yc) * finv) >> 16), e = (((u * u) >> 8) * g) >> 8, p = v * W + x;
          A[p] = Math.max(A[p], (e * a) >> 9), B[p] = Math.max(B[p], (e * c) >> 9);
        }
      }
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    if (A[p] + B[p] < 40) continue; // under what the panel shows
    const c = COL[A[p]] + DIM[B[p]];
    display.setPixel(x, y, Math.min(255, c >>> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023));
  }
}
