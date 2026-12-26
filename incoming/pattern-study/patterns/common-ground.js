// ===== Patternflow pattern =====
// Title:   Common Ground
// Family:  glass
// Fabric:  panes
// Idea:    Round panes of dark glass hang in a row down the panel, an amber one and a green one in turn, and each leans slowly round like a coin about to lie down. Alone a pane is little more than its rim. Only where an amber one passes a green one does the light come through, so what glows is what the two have in common: a petal, a seed, a sliver. One of them is always the largest, and slowly another takes its place
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 720; flat discs leaning in space and drawn as the ellipses they are seen as, by how far each LED is inside the edge, and the light of two of them multiplied
// Round:   720
// ===============================
// @matrix 64x128
// @knobs Facing=-1..1, Panes=1..4, Meet=-1..1, Film=-1..1
// Knob 1: Facing. How the panes stand. At -1 they lean so far that only thin blades cross; at 1 they all face you, round as moons, and what they share are wide petals.
// Knob 2: Panes. How many there are, from two to six.
// Knob 3: Meet. How near they hang. At -1 they barely touch, and there is a spark where they do; at 1 they slide over one another and almost all of it is lit.
// Knob 4: Film. How much of the panes themselves you see. At -1 only the shapes they share hang in the dark; at 1 it is stained glass.
// Buttons: K1 tap flicks them: one after another, from the middle, every pane turns all the way over once and comes to rest.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 6; // microseconds, 60 ticks a second; how many panes at most
const WIDE = [7300, 7900, 6500, 6300, 6100, 5700], COOL = [1, 0, 0, 1, 1, 0]; // half the width of each pane, 256ths of an LED, and which are green
const SIDE = [1500, -1300, -1600, 1700, 1700, -1700], ROAM = [900, 1100, 1000, 900, 1000, 800], STRAY = [1500, 1700, 1900, 1800, 1600, 1500]; // how far to the side each hangs, and how far it strays up and down, and across
const DOWN = [5, 3, 1, 0, 2, 4], ORDER = [0, 1, 2, 3, 4, 5]; // who hangs under whom, and who turns first when they are flicked
const AMBER = [0x000000, 0x21150c, 0x764e2f, 0xcc9864, 0xffeacc], GREEN = [0x000000, 0x0f1b14, 0x3b5d47, 0x84ab8c, 0xdef1de]; // what a level of light looks like where amber is the stronger, and where green is
const GOLD = [0x000000, 0x23190f, 0x78603e, 0xdabc8a, 0xfff2da]; // and where there is as much of the one as of the other
const GO = [2080000, 1780000, 2420000, 1930000, 2590000, 2180000, 1960000, 2340000, 2820000, 2140000, 3120000, 2540000, 1580000, 1820000, 2150000, 1670000, 2480000, 1980000, 2230000, -2020000, 2690000, -2400000, 2860000, -2560000, 1070000, 830000, 8900000]; // the slow angles, 4294967296ths of a turn in a tick: how far each pane leans, where it is across, where it is up and down, which way it leans, and which side the light is on, where the row is drawn together, and where the light is that runs down it
const FROM = [201000000, 1168000000, 3529000000, 382000000, 3345000000, 1207000000, 185000000, 2722000000, 767000000, 1302000000, 2296000000, 3841000000, 3850000000, 2272000000, 1803000000, 2958000000, 835000000, 1888000000, 511000000, 1808000000, 3755000000, 2772000000, 2270000000, 2656000000, 2512000000, 4086000000, 4034000000]; // where they start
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
const ONE = ramp(AMBER), TWO = ramp(GREEN), BOTH = ramp(GOLD), PART = Int32Array.from({ length: LIT }, (_, i) => Math.floor(65536 / Math.max(2, i)));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // of two colours, 256ths
const ease = (a, b, v) => { const u = clip(Math.floor(((v - a) * 256) / (b - a)), 0, 256); return (u * u * (768 - 2 * u)) >> 16; };
const SOFT = Int32Array.from({ length: 256 }, (_, i) => ease(-24, 96, i - 32)); // how much light the glass has gathered, from an LED outside the edge inward, 32nds of an LED; 256ths
const RIM = Int32Array.from({ length: 256 }, (_, i) => (ease(-26, 26, i - 32) * (256 - ease(20, 130, i - 32))) >> 8); // and how much the edge itself holds
const LAMP = Int32Array.from({ length: 512 }, (_, i) => ((i * i) >> 9)); // the light on the glass, from the dark side to the lit one
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(GO.length), wait: ints(MOST).fill(-1), owed: ints(MOST), amber: ints(W), green: ints(W) });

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
  const s = params.st, { k, ph, amber, green } = s, at = (i) => ph[i] >>> 16, panes = [];
  const many = k[1] < 512 ? 2 * k[1] : k[1] + 512, apart = 1720 - ((k[2] * (k[2] < 0 ? 400 : 430)) >> 8) - ((Math.max(0, 512 - k[1]) * 480) >> 8) + ((Math.min(0, k[0]) * 330) >> 8), film = 150 + ((k[3] * (k[3] < 0 ? 78 : 130)) >> 8), both = Math.floor(18000 / film), edge = 26 - ((Math.min(0, k[3]) * 60) >> 8), steep = 1400 + Math.max(0, 512 - k[1]) * 3, near = 256 - ((k[2] * (k[2] < 0 ? 460 : 300)) >> 8), across = (((sin(at(24)) * 11000) >> 14) * steep) >> 12; // which side the light is on; two panes, four, six; how far apart they hang, and two hang nearer, and thin ones; how much a pane shows alone, how much two do, how much the rims do; and how fast the light falls away across a pane
  for (let z = 0, over = 0; z < MOST; z++) {
    const i = DOWN[z], on = clip(many - i * 256, 0, 256), place = Math.floor(((over + (on >> 1)) * 4096) / many); // how far down the row, 4096ths
    if (!on) continue;
    over += on;
    const w = at(25) + place * 9, swell = sin(w), r = ((WIDE[i] - (((k[1] - 512) * WIDE[i]) >> 11)) * (4096 + ((swell * 640) >> 14))) >> 12; // the more there are, the smaller; and where the row is drawn together they are larger
    const cx = ((SIDE[i] * near) >> 8) + ((sin(at(6 + i)) * STRAY[i]) >> 14), cy = (((place - 2048) * apart) >> 8) + ((sin(w + 16384) * 1400) >> 14) + ((sin(at(12 + i)) * ROAM[i]) >> 14);
    const lean = 7200 + ((sin(at(i)) * 2300) >> 14), tip = k[0] < 0 ? mix(lean, 10500 + (lean >> 3), -k[0]) : mix(lean, 3000 + (lean >> 3), k[0]); // how far it leans, 16384ths of a quarter turn
    const turn = tip + s.owed[i], flat = sin(turn + 16384), face = root(flat * flat + 3000000), away = Math.abs(sin(turn)); // how much of it faces you, how much is turned away
    const slant = Math.floor((away * 4096) / face); // how far the depth of a point on it runs per LED, Q12
    const b = at(18 + i), kx = (slant * (sin(b + 16384) >> 2)) >> 12, ky = (slant * (sin(b) >> 2)) >> 12; // and which way
    // The pane is where a*x*x + 2*b*x*y + c*y*y < 1, with x and y in half widths.
    const a = 1024 + ((kx * kx) >> 14), bb = (kx * ky) >> 14, c = 1024 + ((ky * ky) >> 14), inv = Math.floor(268435456 / r); // Q10
    const thin = Math.max(256, (r * face) >> 14), side = Math.min(4096, Math.floor(4300800 / thin)), core = root(16777216 + side * side) - side; // half its short side, four LEDs and more of it, Q12, and how far out the light of the edge no longer reaches
    const gain = (Math.floor(80000 / root((Math.min(256, face >> 6) + 40) << 8)) * on) >> 8; // the light gathers as it narrows
    const share = COOL[i] ? 3 : 2, within = (core * core) >> 12;
    panes.push({ to: COOL[i] ? green : amber, up: ((COOL[i] ? -11000 : 11000) * steep) >> 12, r, cx: 8064 + cx, cy: 16256 + cy, a, b: bb, c, inv, glass: (gain * film * share) >> 9, rim: (gain * edge * share) >> 8, all: a + c - 1024, skew: Math.trunc((-bb * 256) / a), led: inv >> 8, within });
  }
  for (let y = 0; y < H; y++) {
    const dim = 200 + ((sin(at(26) - y * 420 + 65536) * 56) >> 14); // the light runs slowly down the row, 256ths
    amber.fill(0), green.fill(0);
    for (const o of panes) {
      const dy = y * 256 - o.cy;
      if (Math.abs(dy) > o.r + 256) continue;
      const Y = (dy * o.inv) >> 16, in1 = Math.max(0, Math.abs(Y) - o.led), D = o.a * 16 - ((((in1 * in1) >> 12) * o.all) >> 8); // the row in half widths, Q12, and how much of the pane is on it, Q14
      if (D <= 0) continue;
      const I = ((o.a * o.within) >> 8) - ((((Y * Y) >> 12) * o.all) >> 8), mid = o.cx + ((o.skew * dy) >> 8); // and how much of it is past the light of the edge
      const half = Math.floor((root(D) * o.r * 8) / o.a) + 384 + Math.abs(o.skew), x0 = Math.max(0, (mid - half) >> 8), x1 = Math.min(W - 1, (mid + half + 255) >> 8);
      const core = I > 0 ? Math.floor((root(I) * o.r * 8) / o.a) : -256, i0 = (mid - core + 255) >> 8, i1 = (mid + core) >> 8;
      const glass = (o.glass * dim) >> 8, rim = (o.rim * dim) >> 8, run = (o.inv * across) >> 8;
      let lamp = 20316160 + ((x0 * 256 - o.cx) * o.inv >> 16) * across + Y * o.up; // from below on the amber ones, from above on the green, and from one side on both
      for (let x = x0; x <= x1; x++, lamp += run) {
        const l = LAMP[clip(lamp >> 16, 0, 511)];
        if (x >= i0 && x <= i1) { o.to[x] += (l * glass) >> 8; continue; }
        const X = ((x * 256 - o.cx) * o.inv) >> 16, u = (o.a * X + o.b * Y) >> 10, v = (o.b * X + o.c * Y) >> 10; // half the slope of the sum
        if (Math.abs(u) > 90000 || Math.abs(v) > 90000) continue;
        const g = Math.max(1, ((u >> 3) * (u >> 3) + (v >> 3) * (v >> 3)) >> 6), n = (31 - Math.clz32(g)) & ~1, q = n >= 6 ? g >> (n - 6) : g << (6 - n); // 64 to 255
        const d = (Math.max(-16384, 4096 - ((X * u + Y * v) >> 12)) * ((o.r * UNDER[q - 64]) >> 13)) >> (10 + (n >> 1)); // LEDs inside the edge, 32nds: the sum is 4096 in the middle and 0 at the edge
        if (d <= -29) continue;
        const j = Math.min(255, d + 32);
        o.to[x] += (((SOFT[j] * l) >> 8) * glass + ((RIM[j] * (l + 60)) >> 8) * rim) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = amber[x], b = green[x];
      if (p + b < 24) continue; // under what the panel shows
      const v = Math.min(LIT - 1, p + b - (Math.min(p, b) >> 2) + ((((p * b) >> 9) * both) >> 8)); // little of either, much of the two together
      let c = b ? TWO[v] : ONE[v];
      if (p && b) { // how much of the light is green, 512ths
        const g = (b * 171) >> 8, n = p + g < LIT ? 0 : 3, q = Math.min(512, ((g >> n) * PART[Math.min(LIT - 1, (p + g) >> n)]) >> 7);
        c = q < 256 ? blend(ONE[v], BOTH[v], q) : blend(BOTH[v], TWO[v], q - 256);
      }
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
