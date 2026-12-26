// ===== Patternflow pattern =====
// Title:   Full Circle
// Family:  glass
// Fabric:  panes
// Idea:    Round panes of thin coloured glass hang in the dark, one before another, and each leans slowly round like a coin about to lie down. One that faces you is a full circle; as it leans it narrows and its light gathers. The rose ones are lit from below and the blue ones from above, so each fades into the dark on its far side, and where a rose one passes a blue one the two make pearl
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 720; flat discs turned in space and drawn as the ellipses they are seen as, by how far each LED is inside the edge
// Round:   720
// ===============================
// @matrix 64x128
// @knobs Facing=-1..1, Panes=1..4, Meet=-1..1, Film=-1..1
// Knob 1: Facing. How the panes stand. At -1 they lean so far that they are thin blades of light; at 0 each leans a little more, then a little less; at 1 they all face you, round as moons.
// Knob 2: Panes. How many there are, from three to seven.
// Knob 3: Meet. At -1 they keep apart, one above the other; at 1 they all lean about one middle, like the rings of a gyroscope.
// Knob 4: Film. How much glass there is inside the rim. At -1 only the hoops are left; at 1 the panes are full of light.
// Buttons: K1 tap flicks them: one after another, every pane turns all the way over once and comes to rest.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 7; // microseconds, 60 ticks a second; how many panes at most
const WIDE = [6700, 6000, 5000, 4700, 2600, 2800, 2900], COOL = [0, 1, 0, 1, 1, 1, 0]; // half the width of each pane, 256ths of an LED, and which are blue
const HOME = [-4300, 3200, 10000, -10300, 6500, -6700, 700], LIFT = [-5400, 3900, 11700, -11600, 8300, -8300, -900]; // where each hangs, 256ths of an LED under the middle, and where when they are apart
const SIDE = [500, -900, 1100, 1900, -4000, -4000, 4600], ROAM = [1500, 1700, 1500, 1300, 1700, 1900, 2000], STRAY = [1300, 1500, 2200, 2600, 1900, 1900, 1700]; // how far to the side, and how far each strays up and down, and across
const ROSE = [0x000000, 0x24141a, 0x744456, 0xd07c98, 0xffdce8], BLUE = [0x000000, 0x121b1d, 0x34575c, 0x70a4ac, 0xd8f2f6]; // what a level of the rose glass's light looks like, and of the blue's
const PEARL = [0x000000, 0x201c1e, 0x685d60, 0xb8a9ac, 0xf8f1ee]; // and where there is as much of the one as of the other
const GO = [2770000, 2360000, 3230000, 2580000, 3470000, 2910000, 3110000, 1540000, 1830000, 2210000, 1670000, 2450000, 1990000, 2090000, 1240000, 1430000, 1690000, 1310000, 1950000, 1550000, 1810000, 2980000, -2700000, 3590000, -3200000, 3820000, -3410000, 3310000, 1070000]; // the slow angles, 4294967296ths of a turn in a tick: how far each pane leans, where it is across, where it is up and down, which way it leans, and where the light is
const FROM = [310000000, 1900000000, 3000000000, 800000000, 2500000000, 1100000000, 3600000000, 600000000, 2300000000, 3700000000, 1300000000, 400000000, 3100000000, 1700000000, 700000000, 2900000000, 1800000000, 3900000000, 200000000, 2200000000, 1200000000, 400000000, 1500000000, 2700000000, 3300000000, 900000000, 3500000000, 2100000000, 0]; // where they start
const ORDER = [1, 2, 4, 0, 6, 3, 5]; // who turns first when they are flicked
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const UNDER = Int32Array.from({ length: 193 }, (_, i) => Math.floor(4194304 / root((i + 64) << 12))); // one over the root of 1 to 4 in 64ths: 8192 for 1
const LIT = 2048, light = new Int32Array(LIT); // light saturates the way film does, 1023rds of the brightest
for (let i = 0, e = 16777216; i < LIT; i++) light[i] = 1023 - Math.floor((e * 1023) / 16777216), e = Math.floor((e * 65392) / 65536);
const ramp = (S) => Uint32Array.from({ length: LIT }, (_, i) => {
  const n = light[i] >> 8, f = light[i] & 255;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 8)); }
  return c;
});
const ONE = ramp(ROSE), TWO = ramp(BLUE), BOTH = ramp(PEARL), PART = Int32Array.from({ length: LIT }, (_, i) => Math.floor(65536 / Math.max(1, i)));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // of two colours, 256ths
const ease = (a, b, v) => { const u = clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256); return (u * u * (768 - 2 * u)) >> 16; };
const EDGE = Int32Array.from({ length: 256 }, (_, i) => ease(-29, 29, i - 32)); // how much of an LED the glass covers, from an LED outside the edge inward, 32nds of an LED; 256ths
const RIM = Int32Array.from({ length: 256 }, (_, i) => { const v = i - 32; return (ease(-20, 38, v) * (256 - ease(40, 150, v))) >> 8; }); // the light the edge itself holds
const LAMP = Int32Array.from({ length: 512 }, (_, i) => (i * i) >> 9); // the light on the glass, from the dark side to the lit one
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(GO.length), wait: ints(MOST).fill(-1), owed: ints(MOST), rose: ints(W), blue: ints(W) });

function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < GO.length; i++) ph[i] += GO[i];
  for (let i = 0; i < MOST; i++) { // a flick goes down the row, and each pane turns all the way over once
    if (s.wait[i] >= 0 && !s.wait[i]--) s.owed[i] += 65536;
    s.owed[i] -= (s.owed[i] + 63) >> 6;
  }
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < GO.length; i++) s.ph[i] = FROM[i] + (hash(seed + i) >>> 5); // near the pose it opens best in, never quite the same
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < MOST; i++) s.wait[i] = ORDER[i] * 9;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, ph, rose, blue } = s, at = (i) => ph[i] >>> 16;
  const far = Math.max(0, -k[2]), near = Math.max(0, k[2]), glass = 256 + ((k[3] * (k[3] < 0 ? 256 : 200)) >> 8) - ((near * 140) >> 8), hoop = 150 - ((k[3] * 90) >> 8);
  const lx = 5200 + ((sin(at(28)) * 7400) >> 14), many = k[1] < 512 ? 2 * k[1] + 256 : k[1] + 768, panes = []; // three, five, seven
  for (let i = 0; i < MOST; i++) {
    const on = clip(many - i * 256, 0, 256);
    if (!on) continue;
    const r = mix(WIDE[i] - (((k[1] - 512) * WIDE[i]) >> 11), 3400 + (WIDE[i] >> 1), near); // the more there are, the smaller
    let cx = SIDE[i] + ((sin(at(7 + i)) * STRAY[i]) >> 14), cy = (sin(at(14 + i)) * ROAM[i]) >> 14;
    cx = mix(mix(cx, cx >> 1, near), (cx * 3) >> 1, far), cy = mix(mix(HOME[i] + cy, (HOME[i] >> 2) + (cy >> 1), near), LIFT[i] + (cy >> 1), far);
    const lean = 7700 + ((sin(at(i)) * 3300) >> 14), tip = k[0] < 0 ? mix(lean, 12000 + (lean >> 3), -k[0]) : mix(lean, 3000 + (lean >> 3), k[0]); // how far it is tipped, 16384ths of a quarter turn, on K1
    const turn = tip + s.owed[i], flat = sin(turn + 16384), face = root(flat * flat + 3000000), away = Math.abs(sin(turn)); // how much of it faces you, how much is turned away
    const slant = Math.floor((away * 4096) / face); // how far the depth of a point on it runs per LED, Q12
    const b = at(21 + i), kx = (slant * (sin(b + 16384) >> 2)) >> 12, ky = (slant * (sin(b) >> 2)) >> 12; // and which way
    const open = Math.min(256, face >> 6), gain = (Math.floor(80000 / root((open + 40) << 8)) * on) >> 8; // the light gathers as it narrows
    // The pane is where a*x*x + 2*b*x*y + c*y*y < 1, with x and y in half widths.
    const a = 1024 + ((kx * kx) >> 14), bb = (kx * ky) >> 14, c = 1024 + ((ky * ky) >> 14), inv = Math.floor(268435456 / r); // Q10
    const thin = Math.max(256, (r * face) >> 14), five = Math.min(4096, Math.floor(4915200 / thin)), core = root(16777216 + five * five) - five; // half its short side, five LEDs of it, Q12, and how far out the light of the edge no longer reaches
    panes.push({ to: COOL[i] ? blue : rose, up: COOL[i] ? -5 : 5, r, cx: 8064 + cx, cy: 16256 + cy, a, b: bb, c, inv, gain, all: a + c - 1024, skew: Math.trunc((-bb * 256) / a), led: inv >> 8, deep: 4096 - ((core * core) >> 12) });
  }
  for (let y = 0; y < H; y++) {
    rose.fill(0), blue.fill(0);
    for (const o of panes) {
      const dy = y * 256 - o.cy;
      if (Math.abs(dy) > o.r + 256) continue;
      const Y = (dy * o.inv) >> 16, in1 = Math.max(0, Math.abs(Y) - o.led), D = o.a * 16 - ((((in1 * in1) >> 12) * o.all) >> 8); // the row in half widths, Q12, and how much of the pane is on it, Q14
      if (D <= 0) continue;
      const half = Math.floor((root(D) * o.r * 8) / o.a) + 384 + Math.abs(o.skew), mid = o.cx + ((o.skew * dy) >> 8), x0 = Math.max(0, (mid - half) >> 8), x1 = Math.min(W - 1, (mid + half + 255) >> 8);
      for (let x = x0; x <= x1; x++) {
        const X = ((x * 256 - o.cx) * o.inv) >> 16, u = (o.a * X + o.b * Y) >> 10, v = (o.b * X + o.c * Y) >> 10; // half the slope of the sum
        if (Math.abs(u) > 90000 || Math.abs(v) > 90000) continue;
        const F = 4096 - ((X * u + Y * v) >> 12); // 4096 in the middle, 0 at the edge
        const l = LAMP[clip(250 + ((((X * lx + Y * 13000) >> 12) * o.up) >> 8), 0, 511)]; // from below on the rose ones, from above on the blue
        if (F > o.deep) { o.to[x] += ((((6 + l) * glass) >> 8) * o.gain) >> 8; continue; }
        const g = Math.max(1, ((u >> 3) * (u >> 3) + (v >> 3) * (v >> 3)) >> 6), n = (31 - Math.clz32(g)) & ~1, q = n >= 6 ? g >> (n - 6) : g << (6 - n); // 64 to 255
        const d = (Math.max(-16384, F) * ((o.r * UNDER[q - 64]) >> 13)) >> (10 + (n >> 1)); // LEDs inside the edge, 32nds
        if (d <= -29) continue;
        const j = Math.min(255, d + 32);
        o.to[x] += (((EDGE[j] * ((((6 + l) * glass) >> 8) + ((((RIM[j] * (l + 20)) >> 8) * hoop) >> 8))) >> 8) * o.gain) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = rose[x], b = blue[x], v = Math.min(LIT - 1, p > b ? p + (b >> 1) : b + (p >> 1)); // the second light counts for half, so nothing burns where they cross
      if (v < 24) continue; // under what the panel shows
      const n = p + b < LIT ? 0 : 3, q = Math.min(512, ((b >> n) * PART[Math.min(LIT - 1, (p + b) >> n)]) >> 7), c = q < 256 ? blend(ONE[v], BOTH[v], q) : blend(BOTH[v], TWO[v], q - 256); // how much of the light is blue, 512ths
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
