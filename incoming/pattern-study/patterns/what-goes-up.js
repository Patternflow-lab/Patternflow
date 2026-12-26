// ===== Patternflow pattern =====
// Title:   What Goes Up
// Family:  light
// Fabric:  arches
// Idea:    Light climbs one side of a nest of glass arches in sea teal, slows down at the top, and falls the other side in lilac. The arches lean one after another, so they open and close like a flower, and where their rims cross the light adds up to cream
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 719; arches of clear glass drawn row by row, each a bright rim that fades inward and lets the others show through, and light that keeps the time of a thrown ball
// Round:   719
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Arches=1..4, Point=-1..1, Fall=-1..1
// Knob 1: Fan. How far behind the last arch each next one leans. At -1 they sway as one sheaf; at 1 each leans its own way and the nest comes apart.
// Knob 2: Arches. How many, from a few wide ones to a dense nest.
// Knob 3: Point. The shape of an arch, from a flat broad vault through a round one to a sharp lancet.
// Knob 4: Fall. How the light is parted. At -1 every arch glows from end to end; at 1 it goes over in single drops with the dark between them.
// Buttons: K1 tap throws a handful of light: it goes up the teal side of every arch, the inmost first, hangs at the top and comes down in lilac.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, BASE = 37376, MOST = 12, THROWS = 3; // microseconds, 60 ticks a second; where the arches stand, 256ths of an LED down; how many arches and how many handfuls at once
const RISE = [0x000000, 0x0a1a1c, 0x1c4a4c, 0x74b0b0, 0xfaf8f0], FALL = [0x000000, 0x181428, 0x4a4070, 0xaca0d2, 0xfff8ee]; // what a level of light looks like going up, and coming down
const GO = [1300000, 421000, 581000, 2620000, 1937000]; // the slow angles, 4294967296ths of a turn in a tick
const FROM = [3937053355, 0, 0, 1500000000, 2500000000]; // where they start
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
const ACROSS = new Int32Array(1024); // how much light an arch has, from an LED outside its edge inward, 32nds of an LED: a rim that is brightest two LEDs in, and the clear glass it fades to eight LEDs in. 256ths
for (let i = 0; i < 1024; i++) ACROSS[i] = (ease(-16, 48, i - 32) * (26 + ((134 * (256 - ease(32, 256, i - 32))) >> 8))) >> 8;
const FLIGHT = new Int32Array(1025); // when the light is so high, 1024ths of the top: it keeps the time of a thrown ball, fast at the foot and slow at the top. 16384ths of the way over
for (let u = 0, i = 0; u <= 8192; u += 2) { const s = sin((u + ((sin(u << 2) * 1434) >> 14)) << 1); while (i <= 1024 && i * 16 <= s) FLIGHT[i++] = u; if (u === 8192) while (i <= 1024) FLIGHT[i++] = u; }
const long = (v, half) => { const a = Math.abs(v); return Math.max(64, a > half ? a + ((half * 106) >> 8) : half + ((a * 106) >> 8)); }; // how steep the rim is there, for its distance
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), tick: 0, age: ints(THROWS).fill(1 << 20), next: 0, point: 1 << 20, wide: ints(1025), run: ints(1024), sum: new Uint32Array(W), rise: ints(W), bend: ints(W) });

function shape(s) { // how wide an arch is at each height, squared, Q14
  const p = s.k[2], a = p < 0 ? -p : (p * 180) >> 8; // never all the way to a point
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
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0.4, 0.06];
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
  const s = params.st, { k, wide, run, sum, rise, bend, age } = s, [p0, p1, p2, p3, p4] = Array.from(s.ph, (v) => v >>> 16);
  if (s.point !== k[2]) shape(s);
  const count = 520 + ((k[1] * 290) >> 8), part = 10 + (((k[3] + 256) * 300) >> 9);
  const lag = 37548 + ((k[0] * (k[0] < 0 ? 25000 : 12000)) >> 8) + ((sin(p2) * 8344) >> 14), swing = 256 + ((k[0] * 50) >> 8), turn = p0 + ((sin(p1) * 9387) >> 14);
  const stretch = 256 + ((Math.max(0, k[2]) * 50) >> 8);
  const high = (o, v) => ((BASE - v) * o.inv) >> 16; // 16384ths of the arch's height
  const E = (o, v) => { const u = Math.min(32768, high(o, v)), h = u > 16384 ? 32768 - u : u, i = h >> 4, w = wide[i] + (((wide[Math.min(1024, i + 1)] - wide[i]) * (h & 15)) >> 4); return ((u > 16384 ? -w : w) * o.w2) >> 10; }; // half its width, squared; it goes on under nought above the top
  const X = (o, v) => { const u = Math.min(16384, high(o, v)); return o.c + ((o.lean * ((u * (6554 + ((u * 9830) >> 14))) >> 14)) >> 14); }; // where its middle is
  const tone = (v, q) => { // the colour of a sum of light, q 256ths of the way from teal to silver
    const a = UP[v], b = DOWN[v];
    return ((((a & 0xff00ff) * (256 - q) + (b & 0xff00ff) * q) >>> 8) & 0xff00ff) | (((a & 0xff00) * (256 - q) + (b & 0xff00) * q) >>> 8) & 0xff00;
  };
  const arches = [];
  for (let i = 0; i < MOST; i++) { // from the inmost arch, which stands in front, to the widest
    const z = 200 + Math.floor(((2 * i + 1) * 524288) / count); // 4096ths
    if (z > 4300) break;
    const th = turn - ((z * lag) >> 12), c = 8192 + ((sin(th + 16384) * 10 * swing) >> 14), lean = (sin(th) * 13 * swing) >> 14;
    const w = (((3700 + ((z * 50) >> 4)) * stretch) >> 8) + ((sin(p3 - ((z * 52152) >> 12)) * 384) >> 14), h = 12800 + ((z * 136) >> 4) + ((sin(p4 - ((z * 41722) >> 12)) * 1280) >> 14);
    const o = { c, lean, w2: (w * w) >> 12, inv: Math.floor(1073741824 / h), top: Math.max(0, (BASE - h) >> 8), at: (Math.imul(s.tick, 16 + ((i * 5) & 7)) - i * 23456) & 262143, fade: clip((4300 - z) >> 1, 0, 256), e: 0, x: 0, above: 0, before: 0, ul: 0, ur: 0, dl: 0, dr: 0, goes: 0, soft: 0 };
    o.e = E(o, o.top * 256), o.x = X(o, o.top * 256), o.above = E(o, o.top * 256 - 256), o.before = X(o, o.top * 256 - 256);
    arches.push(o);
  }
  for (let y = 0; y < H; y++) {
    sum.fill(0), rise.fill(0), bend.fill(0); // the light on every LED, quarters of a step: sixteen bits going up, sixteen coming down; and the clear glass, 64ths, as what it rises by at an LED and how that changes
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
        const u = Math.min(16384, high(o, y * 256)), j = u >> 4, t = FLIGHT[j] + (((FLIGHT[Math.min(1024, j + 1)] - FLIGHT[j]) * (u & 15)) >> 4), env = ((141 + ((((u * u) >> 14) * 128) >> 14)) * o.fade) >> 8;
        const glow = (t) => { // how much light passes there now
          const a = (((t * 7) >> 3) - o.at) & 262143, b = a >> 8, r = run[b] + (((run[(b + 1) & 1023] - run[b]) * (a & 255)) >> 8);
          let g = Math.max(0, 120 + (((r - 120) * part) >> 8));
          for (let n = 0; n < THROWS; n++) { const d = ((age[n] - i * 4) * 60 - 1600 - t) >> 4, w = d < 0 ? 128 + d : 128 - Math.floor(d / 6); if (w > 0 && age[n] < 900) g += (w * w * 300) >> 14; } // a handful, and the tail behind it
          g = (Math.min(420, g) * env) >> 8;
          return Math.min(400, 24 + ((g * 170) >> 8) + ((g * g * 225) >> 16));
        };
        const bl = glow(t), br = glow(16384 - t), tl = clip((t - 4096) >> 5, 0, 128), q = (tl * tl * (768 - 2 * tl)) >> 16;
        o.dl = ((bl * q) >> 8) + 2, o.ur = ((br * q) >> 8) + 2, o.ul = bl + 4 - o.dl, o.dr = br + 4 - o.ur; // going up and coming down, on the left and on the right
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
        return d <= -16 ? 0 : (Math.imul((p >>> 7) & 0x01ff01ff, ACROSS[Math.min(1023, d + 32)]) >>> 6) & 0x03ff03ff;
      };
      const edge = (x, dir, stop) => { // from the rim inward to the clear glass: every LED at first, then every second one and halves between
        let a = look(x);
        sum[x] += a;
        while (x !== stop && d < 256) {
          const by = d >= 64 && x + dir !== stop ? 2 : 1, b = look(x + by * dir);
          if (by > 1) sum[x + dir] += ((a + b) >>> 1) & 0x7fff7fff;
          sum[x += by * dir] += a = b;
        }
        return at = x, a;
      };
      const mid = clip(cx >> 8, x0, x1);
      let at = 0, a = edge(x0, 1, mid), from = at, b = 0;
      if (mid < x1) b = edge(x1, -1, mid + 1);
      else if (from < x1) at = x1, sum[x1] += b = look(x1);
      else continue;
      const n = at - from;
      if (n < 2) continue;
      const up = ((((b & 65535) - (a & 65535)) * PART[n]) + 2048) >> 12, down = ((((b >>> 16) - (a >>> 16)) * PART[n]) + 2048) >> 12, tilt = (up + (down << 16)) | 0, begin = ((a & 65535) << 4) + ((a >>> 16) << 20) + 0x280028; // a straight run between the two, and as much more as rounding can take away
      rise[from + 1] += begin + tilt, rise[at] -= begin + Math.imul(tilt, n - 1);
      if (n > 2) bend[from + 2] += tilt, bend[at] -= tilt;
    }
    for (let x = 0, r = 0, v = 0; x < W; x++) {
      r = (r + bend[x]) | 0, v = (v + r + rise[x]) | 0;
      const all = sum[x] + ((v >>> 4) & 0x0fff0fff), down = all >>> 16, i = ((all & 65535) + down) >> 2;
      if (i < 9) continue; // under what the panel shows
      const c = tone(i, ((down >> 2) * PART[i]) >> 8);
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
