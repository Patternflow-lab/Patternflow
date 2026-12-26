// ===== Patternflow pattern =====
// Title:   Slip Face
// Family:  light
// Fabric:  crests
// Idea:    Dunes from high up while the sun goes down. A wide slope glows from a dark magenta foot to an amber crest, and there it drops away into nothing. Smaller ridges run faster. They come up out of the dark at the foot of a slope, climb it with their shadow in front of them, and melt into it below the crest.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 716; wide crests and small ridges, each at their own spacing and speed, amber where a crest leans to the right and magenta where it leans to the left; a ridge shows only while its middle is on the lit slope it climbs; new colours and knobs, 26 December
// Round:   716
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Dunes=0..4, Colour=-1..1, Reach=-1..1
// Knob 1: Bend. How far the crests bend. At -1 they are ruled straight across the panel; at 0 they bend like an S; at 1 they swing up and down in deep waves.
// Knob 2: Dunes. How many there are. At 0 one or two huge slopes; at 2 two or three; at 4 six or seven, close together.
// Knob 3: Colour. All the colours move together. At -1 violet and blue; at 0 magenta with amber crests; at 1 red and gold.
// Knob 4: Reach. How far up from the crest the light reaches. At -1 it is a thin line along the edge; at 1 it fills the slope.
// Buttons: K1 tap sends a gust; the dunes run, and light streams off every crest into the dark and settles in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MAX = 32, SIDE = 9; // microseconds, 60 ticks a second; the most crests at once; how far to each side a slope is read, LEDs
// Six colours from dark to the brightest, for Colour at -1, 0 and 1. The panel shows them 1.62 times as saturated as they are written.
const SUN = [[0x000000, 0x191045, 0x3c2384, 0x764fbc, 0xb386d9, 0xe4c8ef], [0x000000, 0x3a1031, 0x982c5a, 0xd16b54, 0xe3af58, 0xf2df9a], [0x000000, 0x461b0f, 0xa55127, 0xdc9943, 0xecd167, 0xf7efb0]]; // on what leans to the right
const DUSK = [[0x000000, 0x130e41, 0x2b247e, 0x5047b0, 0x9187d6, 0xccc7ec], [0x000000, 0x250f35, 0x6f225e, 0xaa376f, 0xd46d86, 0xe7b1a2], [0x000000, 0x441312, 0x9d3c26, 0xd37742, 0xe2ad63, 0xf1dba5]]; // and to the left
const GO = [2000000, 830000, 1510000, 470000, 610000]; // the slow angles: two bends, the gust's edge, where the light is brightest twice
const RUN = [50, 130]; // how fast the wide ones and the ridges go, 65536ths a tick of the way from one crest to the next

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // 0 to 256
const root = (n) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b; return r; };
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const ROOT = Int32Array.from({ length: 1025 }, (_, i) => Math.floor(134217728 / root((16384 + i * i) * 4096))); // Q14: one over the length of a slope of 1 in 128ths
const REACH = [0, 1, 2].map(() => new Int32Array(257)); // the light from the foot of a slope to its crest, of 1024: a thin line, as it opens, a full slope
for (let i = 0; i <= 256; i++) { const u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12; REACH[0][i] = (v + w) >> 3, REACH[1][i] = (v * 3 + w) >> 4, REACH[2][i] = (u + v * 3) >> 4; }
const COL = new Uint32Array(1024), DIM = new Uint32Array(1024); // the two lights, ten bits a channel, so that two add without a carry
const paint = (T, P, k) => {
  T.fill(0);
  for (let b = 0; b < 24; b += 8) {
    const S = P[1].map((c, n) => mix((c >> b) & 255, (P[k < 0 ? 0 : 2][n] >> b) & 255, Math.abs(k)));
    for (let i = 0; i < 1024; i++) { const n = (i * 5) >> 10; T[i] += (S[n] + (((S[n + 1] - S[n]) * (i * 5 - n * 1024)) >> 10)) << ((b * 5) >> 2); }
  }
};
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const newState = () => ({
  seed: 1, acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), at: ints(2), n: ints(2), gust: 0, reach: 9999, colour: 9999, LIT: ints(257), A: ints(H), B: ints(H),
  Y: ints((W + 2 * SIDE) * MAX), base: ints(MAX), pa: ints(MAX), pb: ints(MAX), pc: ints(MAX),
});
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) s.ph[i] += GO[i];
  const pace = k[1] < 512 ? mix(140, 256, k[1] >> 1) : mix(256, 480, (k[1] - 512) >> 1); // so that a few wide dunes and many close ones cross the panel alike
  for (let f = 0; f < 2; f++) { s.at[f] += (RUN[f] * pace * (2048 + s.gust)) >> 19; if (s.at[f] >= 65536) s.at[f] -= 65536, s.n[f]++; }
  s.gust -= (s.gust >> 7) + (s.gust > 0 ? 1 : 0);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 3; i++) s.ph[i] = hash(s.seed + i);
    s.at[0] = hash(s.seed + 9) & 65535, s.at[1] = hash(s.seed + 10) & 65535;
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 4096;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, A, B, LIT, Y, base, pa, pb, pc, gust } = s;
  if (s.reach !== k[3]) { s.reach = k[3]; const t = Math.abs(k[3]), Q = REACH[k[3] < 0 ? 0 : 2]; for (let i = 0; i <= 256; i++) LIT[i] = mix(REACH[1][i], Q[i], t); }
  if (s.colour !== k[2]) s.colour = k[2], paint(COL, SUN, k[2]), paint(DIM, DUSK, k[2]);
  const flex = k[0] + 256, full = Math.max(0, k[3]), less = Math.max(0, -k[3]), thin = (less * (768 - less)) >> 9;
  const gap = k[1] < 512 ? mix(27000, 13000, k[1] >> 1) : mix(13000, 5400, (k[1] - 512) >> 1); // from one wide crest to the next, 256ths of an LED
  const longest = Math.min(thin ? mix(12000, 2600, thin) : mix(12000, 24000, full), (gap * mix(178, 204, full)) >> 8), short = mix(mix(4600, 6400, full), 1800, thin); // how far the light reaches on a wide slope and on a ridge
  const bend = (flex * 2300) >> 8, wave = (((flex * flex) >> 9) * 4200) >> 9, own = (Math.min(1500, gap >> 3) * flex) >> 8, arch = mix(300, 1000, Math.min(256, flex)), room = 18384 + bend + wave + own; // how far a crest swings, and how far from the middle of the panel one can stand and still be seen
  const few = clip((gap - 6500) >> 4, 0, 256), blow = 256 - ((Math.max(0, k[1] - 512) * 5) >> 4); // there is no room for ridges when the dunes are many
  let m = 0, wide = 0;
  for (let f = 0; f < (few ? 2 : 1); f++) {
    const G = f ? (gap * 170) >> 8 : gap, up = Math.trunc(room / G) + 1, down = Math.trunc((room + longest) / G) + 1;
    for (let j = -up; j <= down && m < MAX; j++, m++) {
      const h = hash((j - s.n[f]) * 2 + f + s.seed);
      base[m] = 16384 + j * G + ((s.at[f] * (G >> 4)) >> 12) + ((((h & 255) - 128) * G) >> 11), pb[m] = 340 + ((h >>> 24) & 127), pc[m] = 16 + ((h >>> 8) & 31), pa[m] = f ? 16384 - pc[m] * pb[m] : (h >>> 8) & 65535;
    }
    if (!f) wide = m;
  }
  const p0 = s.ph[0] >>> 16, p1 = 65536 - (s.ph[1] >>> 16), p2 = s.ph[2] >>> 14, p3 = s.ph[2] >>> 15;
  const crest = (i, x) => { // where a crest is in this column, 256ths of an LED
    const y = base[i] + ((sin(x * 560 + ((base[i] * 3) >> 1) + p0) * bend) >> 14) + ((sin(x * 1350 + base[i] + p0 + 9000) * wave) >> 14) + (x - 32) * 60;
    return i < wide ? y + ((sin(x * 980 + pa[i] + p1) * own) >> 14) : y - ((sin(x * pb[i] + pa[i]) * arch) >> 14); // a ridge is a low arch
  };
  const lean = 86 + ((sin(s.ph[3] >>> 16) * 75) >> 14), mx = 32 + ((sin(s.ph[4] >>> 16) * 16) >> 14), my = 64 + ((sin(s.ph[3] >>> 15) * 34) >> 14); // which light has more, and where both are brightest
  for (let x = -SIDE, p = 0; x < W + SIDE; x++) for (let i = 0; i < MAX; i++, p++) if (i < m) Y[p] = crest(i, x);
  for (let i = wide; i < m; i++) { // how much of a ridge there is, from where its middle stands between two wide crests
    const o = (pc[i] + SIDE) * MAX, yc = Y[o + i];
    let w = 0;
    while (w < wide && Y[o + w] <= yc) w++;
    const behind = w ? yc - Y[o + w - 1] : 65536, ahead = w < wide ? Y[o + w] - yc : 65536;
    pc[i] = (((smooth(clip((behind - 2400) >> 4, 0, 256)) * smooth(clip(((longest - 300 - ahead) * 5) >> 6, 0, 256))) >> 8) * ((smooth(clip((ahead - 2000) >> 4, 0, 256)) * few) >> 8)) >> 8;
  }
  for (let x = 0; x < W; x++) {
    const o = (x + SIDE) * MAX, far = SIDE * MAX;
    A.fill(0), B.fill(0); // how much of each light falls on each LED of this column, of 1024
    for (let i = 0, w = 0; i < m; i++) {
      const yc = Y[o + i];
      let long = longest, shade = 0, e = 256;
      if (i < wide) {
        if (i) long = Math.min(long, yc - Y[o + i - 1]);
        if (long < 256) continue;
      } else {
        if (pc[i] < 8) continue;
        while (w < wide && Y[o + w] <= yc) w++;
        while (w > 0 && Y[o + w - 1] > yc) w--;
        const behind = w ? yc - Y[o + w - 1] : 65536, ahead = w < wide ? Y[o + w] - yc : 65536; // from the wide crest it left, and to the one it climbs to
        const ends = smooth(clip(((sin(x * pb[i] + pa[i]) + 7000) * 45) >> 12, 0, 256));
        e = (((pc[i] * ends) >> 8) * smooth(clip((ahead - 1100) >> 3, 0, 256)) * smooth(clip((behind - 1200) >> 4, 0, 256))) >> 16;
        if (e < 8) continue;
        long = mix(1300, short, ends), shade = (e * smooth(clip((ahead - 1700) >> 4, 0, 256))) >> 8;
      }
      if (yc < -13000 || yc - long > 32768) continue;
      const steep = clip((Y[o + MAX + i] - Y[o - MAX + i]) >> 1, -2040, 2040), slope = clip(((Y[o + far + i] - Y[o - far + i]) * 57) >> 10, -2040, 2040), dy = (yc >> 8) - my;
      const share = smooth(clip(lean + ((slope * 90) >> 8) + x * 2, 0, 256)), glow = ((1024 - Math.min(420, ((x - mx) * (x - mx) * 2 + dy * dy) >> 4)) * e) >> 8; // of the light that is the sun's, and how much light there is
      let a = (glow * share) >> 8, c = (glow * (256 - share)) >> 8;
      const both = Math.min(a, c) >> 2;
      a = Math.min(1023, a + both), c = Math.min(1023, c + both);
      if (shade) for (let v = Math.max(0, (yc + 128) >> 8), last = Math.min(H - 1, (yc + 2900) >> 8); v <= last; v++) { // its shadow on the slope in front of it
        const u = clip(256 - (((v * 256 - yc) * 22) >> 8), 0, 256), left = 1024 - ((((u * u) >> 8) * shade * 15) >> 10);
        A[v] = (A[v] * left) >> 10, B[v] = (B[v] * left) >> 10;
      }
      const inv = Math.trunc(16777216 / long), soft = Math.min(1700, Math.trunc(6400000 / ROOT[Math.abs(steep) >> 1])), edge = soft >> 1, sinv = Math.trunc(16777216 / soft);
      for (let v = Math.max(0, (yc - long + 255) >> 8), last = Math.min(H - 1, (yc + edge) >> 8); v <= last; v++) {
        const d = yc - v * 256, e = (LIT[d <= 0 ? 256 : 256 - ((d * inv) >> 16)] * (d >= edge ? 256 : ((d + edge) * sinv) >> 16)) >> 8;
        A[v] = Math.max(A[v], (e * a) >> 10), B[v] = Math.max(B[v], (e * c) >> 10);
      }
      if (gust > 64) { // light that has left the crest, thinner the further it goes
        const far = 1024 + ((((gust * (900 + ((sin(x * 2300 + pa[i] + p2) + sin(x * 3700 + pa[i] - p3)) >> 6))) >> 9) * blow) >> 8), g = Math.min(256, gust >> 2), finv = Math.trunc(16777216 / far);
        for (let v = Math.max(0, (yc + 255) >> 8), last = Math.min(H - 1, (yc + far) >> 8); v <= last; v++) {
          const u = 256 - (((v * 256 - yc) * finv) >> 16), e = (((u * u) >> 8) * g) >> 8;
          A[v] = Math.max(A[v], (e * a) >> 9), B[v] = Math.max(B[v], (e * c) >> 9);
        }
      }
    }
    for (let v = 0; v < H; v++) {
      if (A[v] + B[v] < 40) continue; // under what the panel shows
      const c = COL[A[v]] + DIM[B[v]];
      display.setPixel(x, v, Math.min(255, c >>> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023));
    }
  }
}
