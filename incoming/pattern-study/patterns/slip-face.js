// ===== Patternflow pattern =====
// Title:   Slip Face
// Family:  light
// Fabric:  crests
// Idea:    Dunes from high up on a night with a moon. The sand is dark, and a wide slope glows only up to its crest, where it drops away into nothing. Small half moons run faster. They climb the glowing slope with their shadow in front of them, melt into the crest and come out again on the far side.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 716; wide crests and half moons, each at their own spacing and speed, lit by how squarely the crest faces the moon there; a half moon shows only while its middle is on the lit slope it climbs, and takes light from it
// Round:   716
// ===============================
// @matrix 64x128
// @knobs Crest=-1..1, Dunes=0..4, Moon=-1..1, Reach=-1..1
// Knob 1: Crest. How the crests lie. At -1 they are long and run down the panel on a slant; at 0 they bend like an S; at 1 every one is a row of horns that point down.
// Knob 2: Dunes. How many there are. At 0 one or two wide slopes; at 4 three or four, closer and flatter.
// Knob 3: Moon. Where the light comes from. At 0 a little from the left; at -1 from the right, so that the sand and the dusk change sides; at 1 so far to the left that the other side goes dark.
// Knob 4: Reach. How far up from the crest the light reaches. At -1 it is a narrow band along the edge, at 1 it fills the slope.
// Buttons: K1 tap sends a gust; the dunes run, and light streams off every crest into the dark and settles in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MAX = 32, SIDE = 9; // microseconds, 60 ticks a second; the most crests at once; how far to each side a slope is read, LEDs
const SAND = [0x000000, 0x181412, 0x4e443c, 0xa29486, 0xdecfba, 0xfff2dc], DUSK = [0x000000, 0x15121c, 0x383050, 0x6a5f84, 0xaaa0ba, 0xe4dcea];
const GO = [1300000, 830000, 1510000, 470000, 610000]; // the slow angles: two bends, the gust's edge, the moon twice
const RUN = [40, 130]; // how fast the wide ones and the half moons go, 65536ths a tick of the way from one crest to the next

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // 0 to 256
const root = (n) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b; return r; };
const SIN = new Int32Array(1025), HORN = new Int32Array(1025); // Q14: a sine, and as long a row of arches, points down
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
for (let i = 0; i <= 1024; i++) { const v = SIN[i >> 1] >> 2; HORN[i] = 31000 - ((root(v * v + 8000000) * 46000) >> 12); }
const ROOT = Int32Array.from({ length: 1025 }, (_, i) => Math.floor(134217728 / root((16384 + i * i) * 4096))); // Q14: one over the length of a slope of 1 in 128ths
const REACH = [0, 1, 2].map(() => new Int32Array(257)); // the light from the foot of a slope to its crest, of 1024: a narrow band, as it opens, a full slope
for (let i = 0; i <= 256; i++) { const u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12, z = (w * w) >> 12; REACH[0][i] = (w * 3 + z) >> 4, REACH[1][i] = (v * 3 + w * 5) >> 5, REACH[2][i] = (u * 3 + v * 5) >> 5; }
const wave = (T, a) => { const i = (a >> 6) & 1023; return T[i] + (((T[i + 1] - T[i]) * (a & 63)) >> 6); };
const sin = (a) => wave(SIN, a);
const ramp = (S, i) => { // ten bits a channel, so that two add without a carry
  const m = S.length - 1, n = Math.min(m - 1, (i * m) >> 10), f = i * m - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = c * 1024 + p + (((q - p) * f) >> 10); }
  return c;
};
const COL = Uint32Array.from({ length: 1024 }, (_, i) => ramp(SAND, i)), DIM = Uint32Array.from({ length: 1024 }, (_, i) => ramp(DUSK, i));
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const newState = () => ({
  seed: 1, acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), at: ints(2), n: ints(2), gust: 0, reach: 9999, LIT: ints(257), A: ints(H), B: ints(H),
  Y: ints((W + 2 * SIDE) * MAX), base: ints(MAX), pa: ints(MAX), pb: ints(MAX), pc: ints(MAX),
});
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) s.ph[i] += GO[i];
  for (let f = 0; f < 2; f++) { s.at[f] += RUN[f] + ((RUN[f] * s.gust) >> 11); if (s.at[f] >= 65536) s.at[f] -= 65536, s.n[f]++; }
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
  const line = Math.max(0, -k[0]), arch = Math.max(0, k[0]), full = Math.max(0, k[3]), thin = Math.max(0, -k[3]);
  const gap = k[1] < 512 ? mix(20500, 14800, k[1] >> 1) : mix(14800, 9000, (k[1] - 512) >> 1); // from one wide crest to the next, 256ths of an LED
  const tall = mix(256, 130, k[1] >> 2), tilt = (line * 150) >> 8, half = 28000 + tilt * 32, blow = 256 - ((Math.max(0, k[1] - 512) * 5) >> 4);
  const longest = mix(mix(13000, 16000, full), 8200, thin), short = mix(mix(4600, 6400, full), 2600, thin), cap = mix(mix(1024, 840, full), 1300, thin); // how far the light reaches on a wide slope and on a half moon, and how bright it is
  let m = 0, wide = 0;
  for (let f = 0; f < 2; f++) {
    const G = f ? (gap * 170) >> 8 : gap, far = Math.trunc(half / G) + 1;
    for (let j = -far; j <= far && m < MAX; j++, m++) {
      const h = hash((j - s.n[f]) * 2 + f + s.seed);
      base[m] = 16384 + j * G + ((s.at[f] * (G >> 4)) >> 12) + ((((h & 255) - 128) * G) >> 11), pb[m] = 470 + ((h >>> 23) & 255), pc[m] = 16 + ((h >>> 8) & 31), pa[m] = f ? 16384 - pc[m] * pb[m] : (h >>> 8) & 65535;
    }
    if (!f) wide = m;
  }
  const p0 = s.ph[0] >>> 16, p1 = 65536 - (s.ph[1] >>> 16), p2 = s.ph[2] >>> 14, p3 = s.ph[2] >>> 15;
  const bend = (mix(mix(3400, 2300, line), 900, arch) * tall) >> 8, own = (mix(mix(1500, 900, line), 800, arch) * tall) >> 8, horns = (arch * 8 * tall) >> 8, moon = (mix(2300, 900, line) * tall) >> 8;
  const crest = (i, x) => { // where a crest is in this column, 256ths of an LED
    const y = base[i] + ((sin(x * 560 + ((base[i] * 3) >> 1) + p0) * bend) >> 14) + (x - 32) * tilt;
    if (i >= wide) return y - ((sin(x * pb[i] + pa[i]) * moon) >> 14); // a half moon, horns down
    return y + ((sin(x * 980 + pa[i] + p1) * own) >> 14) + (horns ? (wave(HORN, x * 1500 + pa[i]) * horns) >> 14 : 0);
  };
  const az = (k[2] < 0 ? mix(5000, -7800, -k[2]) : mix(5000, 8000, k[2])) + ((sin(s.ph[3] >>> 16) * 2600) >> 14), over = (az * 5) >> 2;
  const sx = sin(az) >> 4, cx = sin(az + 16384) >> 4, dx = -sin(over) >> 4, ex = sin(over + 16384) >> 4;
  const low = 1160 + Math.max(0, Math.abs(sx) - 440) * 5, sky = (Math.min(1024, Math.abs(sx) * 2) * 7) >> 3;
  const mx = 26 - ((k[2] * 34) >> 8) + ((sin(s.ph[4] >>> 16) * 9) >> 14), my = 64 + ((sin(s.ph[3] >>> 15) * 34) >> 14);
  for (let x = -SIDE, p = 0; x < W + SIDE; x++) for (let i = 0; i < MAX; i++, p++) if (i < m) Y[p] = crest(i, x);
  for (let i = wide; i < m; i++) { // how much of a half moon there is, from where its middle stands between two wide crests
    const o = (pc[i] + SIDE) * MAX, yc = Y[o + i];
    let w = 0;
    while (w < wide && Y[o + w] <= yc) w++;
    pc[i] = (smooth(clip(((w ? yc - Y[o + w - 1] : 65536) - 2400) >> 4, 0, 256)) * smooth(clip((longest - 300 - (w < wide ? Y[o + w] - yc : 65536)) * 5 >> 6, 0, 256))) >> 8;
  }
  for (let x = 0; x < W; x++) {
    const o = (x + SIDE) * MAX, far = SIDE * MAX;
    A.fill(0), B.fill(0); // the moon's light and the sky's on each LED of this column, of 1024
    for (let i = 0, w = 0; i < m; i++) {
      const yc = Y[o + i], steep = clip((Y[o + MAX + i] - Y[o - MAX + i]) >> 1, -2040, 2040), slope = clip(((Y[o + far + i] - Y[o - far + i]) * 57) >> 10, -2040, 2040), q = ROOT[Math.abs(slope) >> 1];
      const f1 = Math.max(0, (((slope * sx) >> 8) + cx) * q >> 14), f2 = Math.max(0, (((slope * dx) >> 8) + ex) * q >> 14), g = (f1 * f1) >> 10, g2 = (g * g) >> 10, g4 = (g2 * g2) >> 10; // how squarely it faces the moon here, and the sky across from it, of 1024
      const dy = (yc >> 8) - my, pool = 1024 - Math.min(520, (((x - mx) * (x - mx) * 3 + dy * dy) * 700) >> 13), pond = 1024 - Math.min(740, (((x + mx - 63) * (x + mx - 63) * 3 + dy * dy) * 600) >> 13); // the moon is brightest in one place, the sky across from it, and both wander
      let a = (((((g * 640 + ((g4 * g4) >> 10) * 384) >> 10) * low) >> 10) * pool) >> 10, c = (((((f2 * f2) >> 10) * sky) >> 10) * pond) >> 10, long = longest, shade = 0;
      if (i < wide) {
        if (i) long = Math.min(long, yc - Y[o + i - 1]);
        if (long < 256) continue;
      } else {
        while (w < wide && Y[o + w] <= yc) w++;
        while (w > 0 && Y[o + w - 1] > yc) w--;
        const behind = w ? yc - Y[o + w - 1] : 65536, ahead = w < wide ? Y[o + w] - yc : 65536; // from the wide crest it left, and to the one it climbs to
        const ends = smooth(clip(((sin(x * pb[i] + pa[i]) + mix(7000, 16000, line)) * 45) >> 12, 0, 256));
        const e = (((pc[i] * ends) >> 8) * smooth(clip((ahead - 1100) >> 3, 0, 256)) * smooth(clip((behind - 1200) >> 4, 0, 256))) >> 16;
        if (e < 8) continue;
        a = (a * e * 17) >> 12, c = (c * e * 17) >> 12, long = mix(1300, short, ends), shade = (e * smooth(clip((ahead - 1700) >> 4, 0, 256))) >> 8;
      }
      c = (c * Math.min(1024, 1300 - a)) >> 10;
      if (yc < -13000 || yc - long > 32768) continue;
      a = Math.min(1023, (a * cap) >> 10), c = Math.min(1023, (c * cap) >> 10);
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
