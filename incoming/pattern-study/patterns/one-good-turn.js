// ===== Patternflow pattern =====
// Title:   One Good Turn
// Family:  line
// Fabric:  blades
// Idea:    One gold thread sweeps slowly over the panel from somewhere beyond its edge and lays blades of colour behind it, each a flat piece with a clean edge where the thread stood at a beat. A blade stays where it was laid. It steps down from gold green through jade to deep sea colours as the next ones follow, and goes out. The place the thread turns about wanders round outside the panel, so no two sweeps come from the same side.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 727. Which blade an LED lies in is one number, its angle about a far point plus a wave that runs out from there. The number is worked out at every fourth LED and drawn straight in between, and all the light of a turn is one table that is averaged over the width of an LED, so an edge is never a stair
// Round:   727
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Blades=1..3, Cut=-1..1, Hue=0..1
// Buttons: K1 tap throws the thread on, and it lays the next blades in a second.
// Knob 1: Bend. How far the thread and its blades are bent, from straight planks to deep hooks.
// Knob 2: Blades. How many stay behind the thread, from three to seven.
// Knob 3: Cut. How far the blades are cut apart, from one smooth sheet through flat steps to slats with the dark between them.
// Knob 4: Hue. The blades and the thread together, from emerald into blue with an amber thread through blue with a coral one, violet and rose with a gold one to red with a violet one.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const ARMS = 5, TURN = 3400000, ORBIT = 148100, WAVE = 353200, SWELL = 262000, SWAY = 1367000, DRIFT = 239000; // as many threads go round the far point. One comes by every half minute or so, and the point goes round in eight
const FREQ = 72967, BENT = 91750, MOST = 170394; // how fast the wave runs outward, and how much of an arm it bends the blades by, 2^18 for a whole one
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd2239a; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ATAN = [536870912, 316933406, 167458907, 85004756, 42667331, 21354465, 10679838, 5340245, 2670163, 1335087, 667544]; // the turns of a CORDIC, 2^32 a whole one
const BLADES = [ // five sets, the new blade first: emerald where it opens, blue, violet, rose, sunset
  [0xadec8a, 0x51e0a0, 0x5ae3c6, 0x3bc0cf, 0x4388cc, 0x4f4fb7],
  [0xcadef1, 0x71a3d8, 0x416ec6, 0x4247bd, 0x5937ad, 0x472282],
  [0xeed0f2, 0xbc81d9, 0x8f53c9, 0x6539b4, 0x4339a6, 0x2d4186],
  [0xf2d5cb, 0xdc8997, 0xca4876, 0xaf317d, 0x812b86, 0x542a7b],
  [0xe09b88, 0xd06653, 0xc64444, 0xc12e51, 0x9f235e, 0x732469],
];
const THREADS = [ // and the thread each goes with, dark to hot: amber, three golds, violet
  [0x000000, 0x4b1c10, 0xb86433, 0xdc984e, 0xe9c27d, 0xf4e3b0],
  [0x000000, 0x481628, 0xac4558, 0xd77a84, 0xe4a79f, 0xf2d5cb],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x23145b, 0x4f2faf, 0x7549c4, 0x9d76d3, 0xc9b0e6],
];
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), turn: 0, orbit: 0, wave: 0, swell: 0, sway: 0, drift: 0, run: 0, rush: 0, hue: -1, dyes: new Int32Array(512), thread: new Int32Array(512), node: new Int32Array(17 * 33), near: new Int32Array(17 * 33), sum: [new Int32Array(1281), new Int32Array(1281), new Int32Array(1281)] });
const O = { a: 0, r: 0 };
function polar(x, y) { // the angle of a place and how far off it is, 1.6468 times too far
  let a = 0;
  if (x < 0) a = -2147483648, x = -x, y = -y;
  for (let i = 0; i < 11; i++) { const u = x >> i, v = y >> i; if (y > 0) x += v, y -= u, a = (a + ATAN[i]) | 0; else x -= v, y += u, a = (a - ATAN[i]) | 0; }
  O.a = a, O.r = x;
}
function long(x, y) { // only how long it is, just as much too long
  x = Math.abs(x);
  for (let i = 0; i < 4; i++) { const u = x >> i, v = y >> i; if (y > 0) x += v, y -= u; else x -= v, y += u; }
  return x;
}
function step(s, ticks) {
  const { k } = s;
  for (let n = 0; n < ticks; n++) {
    for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
    s.run -= (s.run + 31) >> 5, s.rush += (s.run - s.rush) >> 3; // a tap
    s.turn = (s.turn + TURN + sine(s.sway) * 93 + s.rush * 65536) | 0; // it lingers and then goes on
    s.orbit = (s.orbit + ORBIT) | 0, s.wave = (s.wave + WAVE) | 0, s.swell = (s.swell + SWELL) | 0, s.sway = (s.sway + SWAY) | 0, s.drift = (s.drift + DRIFT) | 0;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : i === 3 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    s.turn = hash(seed) | 0, s.orbit = hash(seed + 1) | 0, s.wave = hash(seed + 2) | 0, s.swell = hash(seed + 3) | 0, s.sway = hash(seed + 4) | 0, s.drift = hash(seed + 5) | 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const due = Math.floor(s.acc / TICK);
  if (due) s.acc -= due * TICK, step(s, due);
}
function dye(T, all, t, far) { // 512 colours between the ones the last knob chooses, from the new blade to the oldest, or for the thread from dim to hot. There the stronger light wins, as the mean of two far colours is grey
  const A = all[t >> 8], B = all[Math.min(4, (t >> 8) + 1)], r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = Math.min(256, 512 - r * 2), b = Math.min(256, r * 2);
  for (let i = 0; i < 512; i++) {
    const v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    let c = 0;
    for (let k = 16; k >= 0; k -= 8) {
      const g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (far ? Math.max((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}
function lay(s) { // the light of one arm all the way round, 1024 steps, eight blades of 128, summed up from the start
  const { k, dyes, sum } = s, gold = s.thread[312], [red, green, blue] = sum, now = (s.turn >>> 16) >> 6, on = now >> 7, part = (s.turn >>> 16) & 8191;
  const stay = k[1] < 512 ? mix(820, 1440, k[1] - 256) : mix(1440, 1912, k[1] - 512), inv = Math.floor(16777216 / (stay - ((Math.max(0, -k[0]) * stay * 36) >> 16))); // how many blades stay, 256ths, a few less of the straight ones as they are wider
  const lots = k[1] - 512, aged = 205 + ((lots * (lots < 0 ? 110 : 16)) >> 8); // with a few of them each stays brighter
  const down = Math.max(0, -k[2]), melt = (down * (768 + down)) >> 10, cut = Math.max(0, k[2]), dusk = (Math.max(0, lots) * 105) >> 8, open = 256 - ((cut * 150) >> 8), soak = 140 + ((melt * 290 + Math.max(0, lots) * 0) >> 8), keep = 256 - ((melt * 140 + (lots < 0 ? -lots * 110 : -lots * 430)) >> 8), fade = mix(lots < 0 ? 124 : mix(124, 106, lots), 78, melt);
  let r = 0, g = 0, b = 0;
  for (let i = 0; i <= 1280; i++) {
    red[i] = r, green[i] = g, blue[i] = b;
    const j = i & 1023, loc = j & 127, back = (now - j) & 1023, nth = ((on - (j >> 7)) & 7) || (j > now ? 8 : 0); // the blade it is of, counted back from the thread
    const under = 127 - loc, deep = (under * under) >> 6; // how far in under the one before it
    const flat = nth * 256 + (part >> 5), old = Math.min(1024, (mix(flat, back * 2, melt) * inv) >> 14); // how far gone that blade is, 1024 for out
    if (old >= 1024) continue;
    const slit = cut ? clip((open - Math.abs(2 * loc - 127) * 2) * 6, 0, 256) : 256; // the cut takes a blade away from both its edges
    const lain = (Math.min(256, flat) * (256 - Math.max(melt, cut))) >> 8, shade = 256 - ((((deep * (108 + ((dusk * (Math.min(256, old) - 64)) >> 8))) >> 8) * lain) >> 8); // once it is laid it goes down at its old edge, in light and further on in colour, and stays high at its new one
    const v = (((ease(Math.min(256, ((1024 - old) * fade) >> 8)) * (256 - ((((old * old) >> 10) * aged) >> 10))) >> 8) * ((shade * slit) >> 8)) >> 8, c = dyes[Math.min(511, (((old >> 1) * keep) >> 8) + ((((under * 11570) >> 15) * 420 * lain) >> 16))], warm = back < soak ? (ease(Math.floor(((soak - back) * 256) / soak)) * 200) >> 8 : 0; // the thread still shines on what it has just laid
    const cr = mix(c >> 16, gold >> 16, warm), cg = mix((c >> 8) & 255, (gold >> 8) & 255, warm), cb = mix(c & 255, gold & 255, warm);
    r += (cr * v) >> 4, g += (cg * v) >> 4, b += (cb * v) >> 4; // 16ths
  }
}
export function draw(display, params) {
  const s = params.st, { k, dyes, thread, node, near } = s, [red, green, blue] = s.sum;
  const own = clip(((k[3] - 15) * 1087) >> 8, 0, 1023), hue = clip(own + ((sine(s.drift) * 36) >> 14), 0, 1023); // the first set as far as 0.06, where the knob opens, and the blades drift a little way to the next and back in five minutes
  if (s.hue !== hue * 1024 + own) s.hue = hue * 1024 + own, dye(dyes, BLADES, hue, 0), dye(thread, THREADS, own, 1);
  lay(s);
  const x0 = 8192 + ((cosine(s.orbit) * 15360) >> 14), y0 = 16384 + ((sine(s.orbit) * 25088) >> 14); // the far point
  const amp = (((k[0] < 0 ? mix(BENT, 0, -k[0]) : mix(BENT, MOST, k[0])) >> 4) * (192 + ((sine(s.swell) * 64) >> 14))) >> 4;
  for (let j = 0, n = 0; j < 33; j++) for (let i = 0; i < 17; i++, n++) { // where in its arm every fourth LED lies, 2^32 a whole one, and how fast that changes from an LED to the next, 65536 a whole one
    polar((i * 1024 - x0) << 6, (j * 1024 - y0) << 6);
    const a = O.a, r = O.r, w = (Math.imul(r >> 6, FREQ) + s.wave) | 0;
    node[n] = (Math.imul(a, ARMS) + Math.imul(sine(w), amp)) | 0;
    near[n] = long(Math.floor(213609040 / (r >> 6)), ((amp >> 4) * ((cosine(w) * 7163) >> 14)) >> 12) >> 4;
  }
  const now = s.turn >>> 16;
  for (let y = 0; y < H; y++) {
    const j = (y >> 2) * 17, t = y & 3;
    for (let i = 0; i < 16; i++) {
      const n = j + i, a = (node[n] + (((node[n + 17] - node[n]) | 0) >> 2) * t) | 0, b = (node[n + 1] + (((node[n + 18] - node[n + 1]) | 0) >> 2) * t) | 0, d = ((b - a) | 0) >> 2;
      const u = near[n] * 4 + (near[n + 17] - near[n]) * t, v = near[n + 1] * 4 + (near[n + 18] - near[n + 1]) * t, e = (v - u) >> 2;
      for (let z = 0; z < 4; z++) {
        const x = i * 4 + z, p = ((a + d * z) >>> 16), g = Math.max(64, (u + e * z) >> 2), wide = clip(g >> 6, 4, 255), from = ((p >> 6) - (wide >> 1)) & 1023, to = from + wide, over = Math.floor(65536 / wide); // as much of the table as an LED covers
        let R = ((red[to] - red[from]) * over) >> 20, G = ((green[to] - green[from]) * over) >> 20, B = ((blue[to] - blue[from]) * over) >> 20;
        const off = ((now - p) << 16) >> 16; // how far behind the thread it lies
        if (off > -g * 2 && off < g * 3) {
          const d = Math.trunc((off * 256) / g), core = ease(clip(clip(170 + ((g * 90) >> 10), 170, 350) - Math.abs(d - 90), 0, 256)), c = thread[255 + ((core * 130) >> 8)]; // the thread itself, two LEDs wide, and thicker where it goes slowly
          R = mix(R, c >> 16, core), G = mix(G, (c >> 8) & 255, core), B = mix(B, c & 255, core);
        }
        if ((R | G | B) & 0xf0) display.setPixel(x, y, R, G, B); // under 16 the panel shows nothing
      }
    }
  }
}
