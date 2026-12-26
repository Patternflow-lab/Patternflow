// ===== Patternflow pattern =====
// Title:   What Goes Up
// Family:  light
// Fabric:  arches
// Idea:    A night fountain. Light springs up one stem in sea green, slows down where it turns over, and falls to the left and the right in pale gold, going out before it lands. A new arch is born at the foot every forty seconds, climbs as it opens, and goes out at the top, so the fountain is never the same one for long
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 719; arches of light drawn row by row, each a soft rim that lets the others through, and light that keeps the time of a thrown ball
// Round:   719
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Arches=1..4, Height=-1..1, Fall=-1..1
// Knob 1: Lean. Which way the light falls. In the middle it falls to both sides; at -1 every arch falls to the left and at 1 to the right, bent over as if in a wind.
// Knob 2: Arches. How many are in the air at once, from two or three wide ones to ten.
// Knob 3: Height. From a low broad crown over the bottom half to a tall jet that opens at the top.
// Knob 4: Fall. How far the light falls. At -1 it goes out just past the top of the arch; at 1 it falls all the way down and gathers there.
// Buttons: K1 tap throws a handful of light: it goes up the stem in green, the lowest arches first, hangs where they turn over and comes down on both sides in gold.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, BASE = 37376, MOST = 12, THROWS = 3, FOOT = 8600; // microseconds, 60 ticks a second; where the arches stand, 256ths of an LED down; how many arches and how many handfuls at once; how wide an arch is at its feet, 16384ths
const RISE = [0x000000, 0x0a1a18, 0x20504a, 0x88b8a4, 0xf8f8ec], FALL = [0x000000, 0x221c16, 0x786450, 0xe0ccb0, 0xfffaf0]; // what a level of light looks like going up, and coming down
const GO = [1300000, 421000, 581000, 2620000, 1937000]; // the slow angles, 4294967296ths of a turn in a tick
const FROM = [3400000000, 0, 0, 1500000000, 2500000000]; // where they start
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ROOT = Int32Array.from({ length: 1025 }, (_, i) => root(i << 18));
const wide16 = (v) => { // the root of 16ths of an LED squared, 256ths of an LED
  if (v <= 0) return 0;
  const n = (31 - Math.clz32(v)) & ~1, q = v << (22 - n), i = q >> 14; // 256 to 1023
  return ((ROOT[i] + (((ROOT[i + 1] - ROOT[i]) * ((q >> 6) & 255)) >> 8)) << 6) >> (15 - (n >> 1));
};
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LIT = 2048, light = new Int32Array(LIT); // what a sum of light looks like, 1023rds of the brightest; as many as seven arches can add up to
for (let i = 0, e = 16777216; i < LIT; i++) light[i] = 1023 - Math.floor((e * 1023) / 16777216), e = Math.floor((e * 65070) / 65536);
const ramp = (S) => Uint32Array.from({ length: LIT }, (_, i) => {
  const n = light[i] >> 8, f = light[i] & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const UP = ramp(RISE), DOWN = ramp(FALL), PART = Int32Array.from({ length: LIT }, (_, i) => Math.floor(65536 / Math.max(1, i)));
const ease = (a, b, v) => { const u = clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256); return (u * u * (768 - 2 * u)) >> 16; };
const ACROSS = Int32Array.from({ length: 256 }, (_, i) => (((ease(-16, 56, i - 32) * (256 - ease(56, 160, i - 32))) >> 8) * 205) >> 8); // how much light an arch has, from an LED outside its edge inward, 32nds of an LED: a rim that is brightest two LEDs in, soft to both sides, and dark five LEDs in. 256ths
const FLIGHT = new Int32Array(1025); // when the light is so high, 1024ths of the top: it keeps the time of a thrown ball, fast at the foot and slow at the top. 16384ths of the way over
for (let u = 0, i = 0; u <= 8192; u += 2) { const s = sin((u + ((sin(u << 2) * 1434) >> 14)) << 1); while (i <= 1024 && i * 16 <= s) FLIGHT[i++] = u; if (u === 8192) while (i <= 1024) FLIGHT[i++] = u; }
const long = (v, half) => { const a = Math.abs(v); return Math.max(64, a > half ? a + ((half * 106) >> 8) : half + ((a * 106) >> 8)); }; // how steep the rim is there, for its distance
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), tick: 0, age: ints(THROWS).fill(1 << 20), next: 0, point: 1 << 20, wide: ints(1025), run: ints(1024), sum: new Uint32Array(W) });

function shape(s) { // how wide an arch is at each height, squared, Q14
  const q = s.k[2], p = -200 + ((q * (q < 0 ? 56 : 60)) >> 8), a = p < 0 ? -p : (p * 180) >> 8; // never all the way to a point
  s.point = q;
  for (let i = 0; i <= 1024; i++) {
    const h = i * 16, h2 = (h * h) >> 14, round = (root((16384 - h2) << 14) * 226 + root((16384 - h) << 14) * 30) >> 8;
    const end = p < 0 ? root((16384 - ((h2 * h2) >> 14)) << 14) : ((16384 - h) * (13926 + ((h * 9) >> 4))) >> 14; // a vault, or a lancet
    const v = ((round + (((end - round) * a) >> 8)) * (FOOT + ((h * (16384 - FOOT)) >> 14))) >> 14;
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
  const s = params.st, { k, wide, run, sum, age } = s, [p0, p1, p2, p3, p4] = Array.from(s.ph, (v) => v >>> 16);
  if (s.point !== k[2]) shape(s);
  const count = 300 + ((k[1] * 520) >> 8), one = Math.abs(k[0]), gleam = 256 - (Math.max(0, k[1] - 512) >> 3) - ((one * 72) >> 8); // the more arches there are, and the more of them on one side, the less each of them shines
  const lag = 20000 + ((sin(p2) * 8344) >> 14), turn = p0 + ((sin(p1) * 9387) >> 14);
  const tilt = (sin(p2 << 1) * (256 - ((one * 200) >> 8))) >> 8, slim = 256 - ((k[2] * (k[2] < 0 ? 40 : 20)) >> 8) - ((one * 36) >> 8), fade = 260 - ((k[3] * (k[3] < 0 ? 1700 : 560)) >> 8); // which side has more room; how wide the arches are, 256ths; and how soon the light goes out on its way down
  const high = (o, v) => ((BASE - v) * o.inv) >> 16; // 16384ths of the arch's height
  const E = (o, v) => { const u = Math.min(32768, high(o, v)), h = u > 16384 ? 32768 - u : u, i = h >> 4, w = wide[i] + (((wide[Math.min(1024, i + 1)] - wide[i]) * (h & 15)) >> 4); return ((u > 16384 ? -w : w) * o.w2) >> 10; }; // half its width, squared; it goes on under nought above the top
  const X = (o, v) => { const u = Math.min(16384, high(o, v)); return o.c + ((o.lean * ((u * (6554 + ((u * 9830) >> 14))) >> 14)) >> 14); }; // where its middle is
  const tone = (v, q) => { // the colour of a sum of light, q 256ths of the way from green to gold
    const a = UP[v], b = DOWN[v];
    return ((((a & 0xff00ff) * (256 - q) + (b & 0xff00ff) * q) >>> 8) & 0xff00ff) | (((a & 0xff00) * (256 - q) + (b & 0xff00) * q) >>> 8) & 0xff00;
  };
  const climb = Math.imul(s.tick, 26) + 20000, born = climb >>> 16, arches = []; // 65536ths of the way from one arch to the next: they are born at the foot, rise, and go out at the top
  for (let i = 0; i < MOST; i++) { // from the lowest arch to the highest, one to the right and one to the left
    const z = Math.floor(((i << 16) + (climb & 65535)) * 16 / count), id = i - born; // how far up, 4096ths, and which one it is
    if (z > 4500) break;
    const way = id & 1 ? 2 * Math.max(0, k[0]) - 256 : 256 + 2 * Math.min(0, k[0]), side = way < 0 ? -1 : 1; // which way it falls, 256ths: an arch that changes sides closes up in the middle and opens again on the other
    const h = 15500 + ((z * 84) >> 4) + ((sin(p4 - ((z * 41722) >> 12)) * 2200) >> 14) + ((k[2] * (k[2] < 0 ? (15500 + ((z * 84) >> 4)) * 100 >> 8 : 2800)) >> 8);
    const w = Math.max(256, (((((1800 + ((z * 21) >> 4)) * (slim + ((side * tilt * 50) >> 14))) >> 8) + ((sin(p3 - ((z * 52152) >> 12)) * 500) >> 14)) * Math.abs(way)) >> 8), c = 8192 - ((tilt * 2300) >> 14) - ((k[0] * 3700) >> 8) + side * ((w * FOOT) >> 14); // the inner foot stands at the stem
    const lean = 2 * way + ((sin(turn - ((z * lag) >> 12)) * 1500) >> 14) + ((k[0] * 1800) >> 8);
    const o = { side, c, lean, w2: (w * w) >> 12, inv: Math.floor(1073741824 / h), top: Math.max(0, (BASE - h) >> 8), at: (Math.imul(s.tick, 10 + ((id * 5) & 7)) - Math.imul(id, 23456)) & 262143, fade: (((clip((z * 72) >> 8, 0, 256) * clip(((4500 - z) * 100) >> 8, 0, 256)) >> 8) * gleam) >> 8, late: (z * 6) >> 10, e: 0, x: 0, above: 0, before: 0, ul: 0, ur: 0, dl: 0, dr: 0, goes: 0, soft: 0 };
    o.e = E(o, o.top * 256), o.x = X(o, o.top * 256), o.above = E(o, o.top * 256 - 256), o.before = X(o, o.top * 256 - 256);
    arches.push(o);
  }
  for (let y = 0; y < H; y++) {
    sum.fill(0); // the light on every LED, quarters of a step: sixteen bits going up, sixteen coming down
    for (let i = 0; i < arches.length; i++) {
      const o = arches[i];
      if (y < o.top) continue;
      const e = o.e, cx = o.x, below = E(o, y * 256 + 256), after = X(o, y * 256 + 256);
      const half = wide16(e), slope = (half * (after - o.before)) >> 9, curve = (below - o.above) >> 2; // half its width; and how the rim runs, left and right
      o.above = e, o.before = cx, o.e = below, o.x = after;
      const nl = long(slope - curve, half), nr = long(slope + curve, half), ml = Math.floor(4194304 / nl), mr = Math.floor(4194304 / nr);
      const reach = e + Math.max(nl, nr);
      if (reach <= 0) continue;
      const far = wide16(reach), x0 = Math.max(0, (cx - far + 255) >> 8), x1 = Math.min(W - 1, (cx + far) >> 8);
      if (x0 > x1) continue;
      if (!(y & 1) || !o.goes) { // the light changes slowly, so it is worked out every second row
        const u = Math.min(16384, high(o, y * 256)), j = u >> 4, t = FLIGHT[j] + (((FLIGHT[Math.min(1024, j + 1)] - FLIGHT[j]) * (u & 15)) >> 4), env = ((44 + ((((u * u) >> 14) * 224) >> 14)) * o.fade) >> 8;
        const glow = (t) => { // how much light passes there now
          const a = (((t * 7) >> 3) - o.at) & 262143, b = a >> 8, r = run[b] + (((run[(b + 1) & 1023] - run[b]) * (a & 255)) >> 8);
          let g = Math.max(0, 120 + (((r - 120) * 120) >> 8));
          for (let n = 0; n < THROWS; n++) { const d = ((age[n] - o.late) * 60 - 1600 - t) >> 4, w = d < 0 ? 128 + d : 128 - (d >> 3); if (w > 0 && age[n] < 900) g += (w * w * 340) >> 14; } // a handful, and the tail behind it
          g = (Math.min(420, g) * env) >> 8;
          return Math.min(316, 20 + ((g * 176) >> 8) + ((g * g * 225) >> 16)); // as much as sixteen bits hold once the rim is on it
        };
        const near = clip((u * 5) >> 7, 0, 256), up = (glow(t) * (80 + ((near * 176) >> 8))) >> 8, down = Math.min(316, (glow(16384 - t) * Math.max(0, 256 - (((16384 - u) * fade) >> 14))) >> 8), tl = clip((t - 4096) >> 5, 0, 128), q = (tl * tl * (768 - 2 * tl)) >> 16, a = ((up * q) >> 8) + 2, b = ((down * q) >> 8) + 2; // it changes colour as it turns over
        if (o.side > 0) o.ul = up + 4 - a, o.dl = a, o.ur = b, o.dr = down + 4 - b; // going up and coming down, on the left and on the right
        else o.ul = b, o.dl = down + 4 - b, o.ur = up + 4 - a, o.dr = a;
        o.goes = Math.max(1024, half), o.soft = Math.floor(11184810 / o.goes); // and how fast one side goes over into the other, 65536ths an LED
      }
      const { ul, ur, dl, dr, goes, soft } = o;
      const left = ((ul << 7) + (dl << 23)) >>> 0, right = ((ur << 7) + (dr << 23)) >>> 0, su = ((ur - ul) * soft) >> 9, sd = ((dr - dl) * soft) >> 9, tends = (su + (sd << 16)) | 0; // both in one number, 128ths
      const first = (((ul + ur) << 6) - ((su * (cx >> 2)) >> 6) + ((((dl + dr) << 6) - ((sd * (cx >> 2)) >> 6)) << 16)) | 0, sm = ((mr - ml) * soft) >> 16, m0 = ((ml + mr) >> 1) - ((sm * (cx >> 2)) >> 6); // where they would stand at the first LED
      const xa = (cx - ((goes * 3) >> 2) + 255) >> 8, xb = (cx + ((goes * 3) >> 2)) >> 8; // the LEDs it goes over between
      let d = 0;
      const look = (x) => { // how far inside the edge, 32nds of an LED, and the light there
        const dx = x * 256 - cx, off = e - ((dx * dx) >> 8), p = x < xa ? left : x > xb ? right : first + Math.imul(tends, x);
        d = (off * (x < xa ? ml : x > xb ? mr : m0 + sm * x)) >> 18;
        return d <= -16 ? 0 : (Math.imul((p >>> 7) & 0x01ff01ff, ACROSS[Math.min(255, d + 32)]) >>> 6) & 0x03ff03ff;
      };
      const edge = (x, dir, stop) => { // from the edge inward to where the light ends
        let a = look(x);
        sum[x] += a;
        while (x !== stop && (a || d < 56)) sum[x += dir] += a = look(x);
      };
      const mid = clip(cx >> 8, x0, x1);
      edge(x0, 1, mid);
      if (mid < x1) edge(x1, -1, mid + 1);
    }
    for (let x = 0; x < W; x++) {
      const down = sum[x] >>> 16, i = ((sum[x] & 65535) + down) >> 2;
      if (i < 9) continue; // under what the panel shows
      const c = tone(i, ((down >> 2) * PART[i]) >> 8);
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
