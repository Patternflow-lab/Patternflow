// ===== Patternflow pattern =====
// Title:   Common Ground
// Family:  glass
// Fabric:  panes
// Idea:    Round panes of dark glass hang in a row down the panel, a rose one and a green one in turn, and each leans slowly round like a coin about to lie down. Alone a pane is little more than its rim. Only where a rose one passes a green one does the light come through, so what glows is what the two have in common: a petal, a seed, a sliver. One of them is always the largest, and slowly another takes its place
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 720; flat discs leaning in space and drawn as the ellipses they are seen as, by how far each LED is inside the edge, and the light of two of them multiplied
// Round:   720
// ===============================
// @matrix 64x128
// @knobs Facing=-1..1, Panes=1..4, Meet=-1..1, Film=-1..1
// Knob 1: Facing. How the panes stand. At -1 they lean so far that only thin blades cross; at 1 they all face you, round as moons, and what they share are wide petals.
// Knob 2: Panes. How many there are, from three to seven.
// Knob 3: Meet. How near they hang. At -1 they barely touch, and there is a spark where they do; at 1 they slide over one another and almost all of it is lit.
// Knob 4: Film. How much of the panes themselves you see. At -1 only the shapes they share hang in the dark; at 1 it is stained glass.
// Buttons: K1 tap flicks them: one after another, from the middle, every pane turns all the way over once and comes to rest.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 7; // microseconds, 60 ticks a second; how many panes at most
const WIDE = [6900, 7500, 6300, 5700, 6500, 5000, 5300], COOL = [1, 0, 0, 1, 1, 0, 0]; // half the width of each pane, 256ths of an LED, and which are green
const SIDE = [1500, -1400, -1700, 1900, 1800, -1700, -1600], ROAM = [900, 1100, 1000, 900, 1000, 800, 900], STRAY = [1500, 1700, 1900, 1800, 1600, 1500, 1500]; // how far to the side each hangs, and how far it strays up and down, and across
const DOWN = [5, 3, 1, 0, 2, 4, 6], ORDER = [0, 1, 2, 3, 4, 5, 6]; // who hangs under whom, and who turns first when they are flicked
const ROSE = [0x000000, 0x24131a, 0x7c4456, 0xd48c98, 0xffe2e2], JADE = [0x000000, 0x0f1e18, 0x36624f, 0x80b49c, 0xdcf6ea]; // what a level of light looks like where rose is the stronger, and where green is
const CREAM = [0x000000, 0x221c16, 0x746452, 0xdcc4a6, 0xfff6e4]; // and where there is as much of the one as of the other
const GO = [3460000, 2950000, 4040000, 3220000, 4330000, 3640000, 3890000, 1920000, 2290000, 2760000, 2090000, 3060000, 2490000, 2610000, 1550000, 1790000, 2110000, 1640000, 2440000, 1940000, 2260000, 3720000, -3370000, 4480000, -4000000, 4770000, -4260000, 4130000, 1070000, 830000]; // the slow angles, 4294967296ths of a turn in a tick: how far each pane leans, where it is across, where it is up and down, which way it leans, and which side the light is on, and where the row is drawn together
const FROM = [310000000, 1900000000, 3000000000, 800000000, 2500000000, 1100000000, 3600000000, 600000000, 2300000000, 3700000000, 1300000000, 400000000, 3100000000, 1700000000, 700000000, 2900000000, 1800000000, 3900000000, 200000000, 2200000000, 1200000000, 400000000, 1500000000, 2700000000, 3300000000, 900000000, 3500000000, 2100000000, 0, 2100000000]; // where they start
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
const ONE = ramp(ROSE), TWO = ramp(JADE), BOTH = ramp(CREAM), PART = Int32Array.from({ length: LIT }, (_, i) => Math.floor(65536 / Math.max(2, i)));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // of two colours, 256ths
const ease = (a, b, v) => { const u = clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256); return (u * u * (768 - 2 * u)) >> 16; };
const EDGE = Int32Array.from({ length: 256 }, (_, i) => ease(-29, 29, i - 32)); // how much of an LED the glass covers, from an LED outside the edge inward, 32nds of an LED; 256ths
const RIM = Int32Array.from({ length: 256 }, (_, i) => (ease(-20, 38, i - 32) * (256 - ease(40, 150, i - 32))) >> 8); // the light the edge itself holds
const LAMP = Int32Array.from({ length: 512 }, (_, i) => ((i * i) >> 9)); // the light on the glass, from the dark side to the lit one
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(GO.length), wait: ints(MOST).fill(-1), owed: ints(MOST), rose: ints(W), jade: ints(W) });

function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < GO.length; i++) ph[i] += GO[i];
  for (let i = 0; i < MOST; i++) { // a flick goes out from the middle, and each pane turns all the way over once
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
  const s = params.st, { k, ph, rose, jade } = s, at = (i) => ph[i] >>> 16, panes = [];
  const lx = (sin(at(28)) * 11000) >> 14, many = k[1] < 512 ? 2 * k[1] + 256 : k[1] + 768, apart = 1720 - ((k[2] * (k[2] < 0 ? 400 : 700)) >> 8), film = 60 + ((k[3] * (k[3] < 0 ? 60 : 110)) >> 8); // which side the light is on; three panes, five, seven; how far apart they hang; how much a pane shows alone
  for (let z = 0, over = 0; z < MOST; z++) {
    const i = DOWN[z], on = clip(many - i * 256, 0, 256), place = Math.floor(((over + (on >> 1)) * 4096) / many); // how far down the row, 4096ths
    if (!on) continue;
    over += on;
    const w = at(29) + place * 9, swell = sin(w), r = ((WIDE[i] - (((k[1] - 512) * WIDE[i]) >> 11)) * (4096 + ((swell * 640) >> 14))) >> 12; // the more there are, the smaller; and where the row is drawn together they are larger
    const cx = SIDE[i] + ((sin(at(7 + i)) * STRAY[i]) >> 14), cy = (((place - 2048) * apart) >> 8) + ((sin(w + 16384) * 1400) >> 14) + ((sin(at(14 + i)) * ROAM[i]) >> 14);
    const lean = 8000 + ((sin(at(i)) * 2300) >> 14), tip = k[0] < 0 ? mix(lean, 12000 + (lean >> 3), -k[0]) : mix(lean, 3000 + (lean >> 3), k[0]); // how far it leans, 16384ths of a quarter turn
    const turn = tip + s.owed[i], flat = sin(turn + 16384), face = root(flat * flat + 3000000), away = Math.abs(sin(turn)); // how much of it faces you, how much is turned away
    const slant = Math.floor((away * 4096) / face); // how far the depth of a point on it runs per LED, Q12
    const b = at(21 + i), kx = (slant * (sin(b + 16384) >> 2)) >> 12, ky = (slant * (sin(b) >> 2)) >> 12; // and which way
    // The pane is where a*x*x + 2*b*x*y + c*y*y < 1, with x and y in half widths.
    const a = 1024 + ((kx * kx) >> 14), bb = (kx * ky) >> 14, c = 1024 + ((ky * ky) >> 14), inv = Math.floor(268435456 / r); // Q10
    const thin = Math.max(256, (r * face) >> 14), five = Math.min(4096, Math.floor(4915200 / thin)), core = root(16777216 + five * five) - five; // half its short side, five LEDs of it, Q12, and how far out the light of the edge no longer reaches
    const gain = (Math.floor(80000 / root((Math.min(256, face >> 6) + 40) << 8)) * on) >> 8; // the light gathers as it narrows
    panes.push({ to: COOL[i] ? jade : rose, up: COOL[i] ? -11000 : 11000, r, cx: 8064 + cx, cy: 16256 + cy, a, b: bb, c, inv, gain, all: a + c - 1024, skew: Math.trunc((-bb * 256) / a), led: inv >> 8, deep: 4096 - ((core * core) >> 12) });
  }
  for (let y = 0; y < H; y++) {
    rose.fill(0), jade.fill(0);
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
        const l = LAMP[clip(310 + ((((X * lx + Y * o.up) >> 12) * 5) >> 8), 0, 511)]; // from below on the rose ones, from above on the green, and from one side on both
        if (F > o.deep) { o.to[x] += (l * o.gain) >> 8; continue; }
        const g = Math.max(1, ((u >> 3) * (u >> 3) + (v >> 3) * (v >> 3)) >> 6), n = (31 - Math.clz32(g)) & ~1, q = n >= 6 ? g >> (n - 6) : g << (6 - n); // 64 to 255
        const d = (Math.max(-16384, F) * ((o.r * UNDER[q - 64]) >> 13)) >> (10 + (n >> 1)); // LEDs inside the edge, 32nds
        if (d <= -29) continue;
        const j = Math.min(255, d + 32);
        o.to[x] += (((EDGE[j] * (l + ((RIM[j] * (l + 90)) >> 8))) >> 8) * o.gain) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = rose[x], b = jade[x], v = Math.min(LIT - 1, (((p * 2 + b * 3) * film) >> 9) + ((p * b * 3) >> 11)); // little of either, and much of the two together
      if (v < 24) continue; // under what the panel shows
      const n = p + b < LIT ? 0 : 3, q = Math.min(512, ((b >> n) * PART[Math.min(LIT - 1, (p + b) >> n)]) >> 7), c = q < 256 ? blend(ONE[v], BOTH[v], q) : blend(BOTH[v], TWO[v], q - 256); // how much of the light is green, 512ths
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
