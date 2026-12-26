// ===== Patternflow pattern =====
// Title:   What Goes Up
// Family:  light
// Fabric:  arches
// Idea:    Light climbs one side of a nest of arches in jade, slows down at the top, and falls the other side in gold. The arches lean one after another, so they open and close like a hand of cards, and each one hides a little of those behind it
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 719; arches drawn row by row from the front to the back, each a rim, a glow inside it and a shade over the ones behind, and light that keeps the time of a thrown ball
// Round:   719
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Arches=1..4, Point=-1..1, Fall=-1..1
// Knob 1: Fan. How far behind the last arch each next one leans. At -1 they sway as one sheaf; at 1 they turn round each other from the foot to the top.
// Knob 2: Arches. How many, from a few wide ones to a dense nest.
// Knob 3: Point. The shape of an arch, from a flat broad vault through a round one to a sharp lancet.
// Knob 4: Fall. How the light is parted. At -1 every arch glows from end to end; at 1 it goes over in single drops with the dark between them.
// Buttons: K1 tap throws a handful of light: it goes up the jade side of every arch, the inmost first, hangs at the top and comes down in gold.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, N = W * H, TICK = 16667, BASE = 37376, THROWS = 3; // microseconds, 60 ticks a second; where the arches stand, 256ths of an LED down; how many handfuls at once
const JADE = [0x000000, 0x0a1e1a, 0x1f5c4c, 0x86c0a0, 0xfff6dc], GOLD = [0x000000, 0x201808, 0x6a5020, 0xd8b468, 0xfff6dc]; // what a level of light looks like going up, and coming down
const GO = [1481000, 421000, 581000, 2620000, 1937000]; // the slow angles, 4294967296ths of a turn in a tick
const FROM = [3937053355, 0, 0, 1500000000, 2500000000]; // where they start
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LIT = 1024, light = new Int32Array(LIT); // what a sum of light looks like, 1023rds of the brightest
for (let i = 0, e = 16777216; i < LIT; i++) light[i] = 1023 - Math.floor((e * 1023) / 16777216), e = Math.floor((e * 65070) / 65536);
const ramp = (S) => Uint32Array.from({ length: LIT }, (_, i) => {
  const n = light[i] >> 8, f = light[i] & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const UP = ramp(JADE), DOWN = ramp(GOLD), PART = Int32Array.from({ length: LIT }, (_, i) => Math.floor(65536 / Math.max(1, i)));
const ACROSS = new Uint32Array(1024); // from an LED outside the rim inward, 32nds of an LED: the rim, the glow inside it, and what is left of the light behind, 256ths each
for (let i = 0, e = 16384, g = 16777216; i < 1024; i++) {
  const d = i - 32, rim = d < 0 ? i * 8 : e >> 6, glow = d < 0 ? i * 8 : g >> 16;
  if (d >= 26) e = (e * 64400) >> 16;
  if (d >= 0) g -= g >> 8;
  ACROSS[i] = rim | (glow << 9) | ((256 - ((clip(d, 0, 32) * 236) >> 5)) << 18);
}
const FLIGHT = new Int32Array(1025); // when the light is so high, 1024ths of the top: it keeps the time of a thrown ball, fast at the foot and slow at the top. 16384ths of the way over
for (let u = 0, i = 0; u <= 8192; u += 2) { const s = sin((u + ((sin(u << 2) * 1434) >> 14)) << 1); while (i <= 1024 && i * 16 <= s) FLIGHT[i++] = u; if (u === 8192) while (i <= 1024) FLIGHT[i++] = u; }
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), tick: 0, age: ints(THROWS).fill(1 << 20), next: 0, point: 1 << 20, wide: ints(1025), run: ints(1024), px: new Uint32Array(N) });

function shape(s) { // how wide an arch is at each height, squared, Q14
  const p = s.k[2], a = Math.abs(p);
  s.point = p;
  for (let i = 0; i <= 1024; i++) {
    const h = i * 16, h2 = (h * h) >> 14, round = root((16384 - h2) << 14);
    const end = p < 0 ? root((16384 - ((h2 * h2) >> 14)) << 14) : ((16384 - h) * (13926 + ((h * 9) >> 4))) >> 14; // a vault, or a lancet
    const v = ((round + (((end - round) * a) >> 8)) * (4900 + ((h * 11484) >> 14))) >> 14;
    s.wide[i] = (v * v) >> 14;
  }
}
function step(s) {
  const { k, ph, age } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) ph[i] += GO[i];
  s.tick = (s.tick + 1) | 0;
  for (let i = 0; i < THROWS; i++) if (age[i] < 1 << 20) age[i]++;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 5; i++) s.ph[i] = FROM[i] + (hash(seed + i) >>> 5); // near the pose it opens best in, never quite the same
    for (let i = 0; i < 1024; i++) { // the light on its way round, 64 stretches of it
      const c = i >> 4, f = (i & 15) * 16, a = hash(seed + 9 + c) >>> 23, b = hash(seed + 9 + ((c + 1) & 63)) >>> 23, e = (f * f * (768 - 2 * f)) >> 16;
      const t = clip((((a + (((b - a) * e) >> 8) - 256) * 3) >> 2) + 90, 0, 256);
      s.run[i] = (t * t * (768 - 2 * t)) >> 16;
    }
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.age[s.next] = 0, s.next = (s.next + 1) % THROWS;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, wide, run, px, age } = s, [p0, p1, p2, p3, p4] = Array.from(s.ph, (v) => v >>> 16);
  if (s.point !== k[2]) shape(s);
  px.fill(256 << 22); // nine bits of what still shows through, eleven of gold, eleven of jade
  const count = 640 + ((k[1] * 9) >> 2), part = 20 + (((k[3] + 256) * 300) >> 9);
  const lag = (k[0] < 0 ? 37548 + ((k[0] * 25000) >> 8) : 37548 + ((k[0] * 27000) >> 8)) + ((sin(p2) * 8344) >> 14), swing = 256 + ((k[0] * 50) >> 8), turn = p0 + ((sin(p1) * 9387) >> 14);
  const squeeze = 256 - ((Math.max(0, k[2]) * 40) >> 8);
  const seen = (h) => { const i = h >> 4; return wide[i] + (((wide[Math.min(1024, i + 1)] - wide[i]) * (h & 15)) >> 4); };
  for (let i = 0; ; i++) { // from the inmost arch, which stands in front, to the widest
    const z = Math.floor(((2 * i + 1) * 524288) / count); // 4096ths
    if (z > 4300) break;
    const th = turn - ((z * lag) >> 12), c = 8192 + (((sin(th + 16384) * 13 * swing) >> 14)), lean = (sin(th) * 17 * swing) >> 14;
    const w = (((3072 + ((z * 54) >> 4)) * squeeze) >> 8) + ((sin(p3 - ((z * 52152) >> 12)) * 384) >> 14), h = 10240 + ((z * 128) >> 4) + ((sin(p4 - ((z * 41722) >> 12)) * 1280) >> 14);
    const w2 = (w * w) >> 12, inv = Math.floor(1073741824 / h), at = (Math.imul(s.tick, 19 + ((i * 5) & 7)) - i * 23456) & 262143, fade = clip((4300 - z) >> 1, 0, 256);
    const E = (v) => { const u = Math.min(32768, ((BASE - v) * inv) >> 16); return ((u > 16384 ? -seen(32768 - u) : u < 0 ? wide[0] : seen(u)) * w2) >> 10; };
    const X = (v) => { const u = clip(((BASE - v) * inv) >> 16, 0, 16384); return c + ((lean * ((u * (6554 + ((u * 9830) >> 14))) >> 14)) >> 14); };
    let above = 0, before = 0, y = Math.max(0, (BASE - h) >> 8);
    above = E(y * 256 - 128), before = X(y * 256 - 128);
    for (; y < H; y++) {
      const e = E(y * 256), below = E(y * 256 + 128), cx = X(y * 256), after = X(y * 256 + 128);
      const half = root(Math.max(0, e)) << 4, slope = (half * (after - before)) >> 8, curve = (below - above) >> 1; // half its width; and how the rim runs, left and right
      above = below, before = after;
      const long = (v) => { const a = Math.abs(v); return Math.max(64, a > half ? a + ((half * 106) >> 8) : half + ((a * 106) >> 8)); };
      const nl = long(slope - curve), nr = long(slope + curve), ml = Math.floor(4194304 / nl), mr = Math.floor(4194304 / nr);
      const reach = e + 2 * Math.max(nl, nr);
      if (reach <= 0) continue;
      const far = root(reach) << 4, x0 = Math.max(0, (cx - far + 255) >> 8), x1 = Math.min(W - 1, (cx + far) >> 8);
      if (x0 > x1) continue;
      const u = clip(((BASE - y * 256) * inv) >> 16, 0, 16384), j = u >> 4, t = FLIGHT[j] + (((FLIGHT[Math.min(1024, j + 1)] - FLIGHT[j]) * (u & 15)) >> 4), env = ((141 + ((((u * u) >> 14) * 128) >> 14)) * fade) >> 8;
      const glow = (t) => { // how much light passes there now
        const a = (((t * 7) >> 3) - at) & 262143, b = a >> 8, r = run[b] + (((run[(b + 1) & 1023] - run[b]) * (a & 255)) >> 8);
        let g = Math.max(0, 140 + (((r - 140) * part) >> 8));
        for (let n = 0; n < THROWS; n++) { const d = Math.abs(t - (age[n] - i * 7) * 52) >> 4; if (d < 128 && age[n] < 900) g += ((128 - d) * (128 - d) * 230) >> 14; }
        return (Math.min(330, g) * env) >> 8;
      };
      const gl = glow(t), gr = glow(16384 - t), tl = clip((t - 4096) >> 5, 0, 128), ql = (tl * tl * (768 - 2 * tl)) >> 16;
      const rl = ((26 + ((gl * gl * 243) >> 16)) * 130) >> 8, rr = ((26 + ((gr * gr * 243) >> 16)) * 130) >> 8, bl = ((13 + gl) * 150) >> 8, br = ((13 + gr) * 150) >> 8;
      const over = Math.floor(43690 / Math.max(64, half)); // how fast one side goes over into the other
      for (let x = x0, p = y * W + x0; x <= x1; x++, p++) {
        const there = px[p], left = there >>> 22;
        if (left < 6) continue; // hidden
        const dx = x * 256 - cx, m = clip(128 + ((dx * over) >> 8), 0, 256), d = ((e - ((dx * dx) >> 8)) * (ml + (((mr - ml) * m) >> 8))) >> 18;
        if (d <= -32) continue;
        const a = ACROSS[Math.min(1023, d + 32)];
        const v = ((((rl + (((rr - rl) * m) >> 8)) * (a & 511) + (bl + (((br - bl) * m) >> 8)) * ((a >> 9) & 511)) >> 8) * left) >> 8, gold = (v * (ql + (((256 - 2 * ql) * m) >> 8))) >> 8;
        px[p] = (there & 4194303) + (v - gold) + (gold << 11) + (((left * (a >>> 18)) >> 8) << 22);
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const jade = px[p] & 2047, gold = (px[p] >> 11) & 2047, v = Math.min(1023, jade + gold);
    if (v < 9) continue; // under what the panel shows
    const q = Math.min(256, (gold * PART[v]) >> 8), a = UP[v], b = DOWN[v];
    const rb = (((a & 0xff00ff) * (256 - q) + (b & 0xff00ff) * q) >>> 8) & 0xff00ff, g = (((a >> 8) & 255) * (256 - q) + ((b >> 8) & 255) * q) >> 8;
    display.setPixel(p & 63, p >> 6, rb >> 16, g, rb & 255);
  }
}
