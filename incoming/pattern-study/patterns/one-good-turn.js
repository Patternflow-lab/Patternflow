// ===== Patternflow pattern =====
// Title:   One Good Turn
// Family:  line
// Fabric:  bands
// Idea:    A long front comes slowly over the panel from somewhere beyond its edge and lays bands of light behind it, broad ones and narrow ones. Each is bright along its front and falls into its own shadow, so the next one seems to lie under it. A band is mint when it is laid. It turns through sea green to blue as others follow, dims, and goes out in deep blue. The place the front turns about wanders round outside the panel, so no two come in from the same side.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 727. Which band an LED lies in is one number, its angle about a far point plus a wave that runs out from there. The number is worked out at every fourth LED and drawn straight in between, and all the light of a turn is one table that is averaged over the width of an LED, so an edge is never a stair
// Round:   727
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Bands=1..3, Cut=-1..1, Hue=0..1
// Buttons: K1 tap throws the front on, and it lays the next bands in a second.
// Knob 1: Bend. How far the bands are bent, from straight beams through one wave to deep hooks.
// Knob 2: Bands. How many stay behind the front before the oldest goes out, from two to six.
// Knob 3: Cut. How far the bands are cut apart, from one smooth sheet with hardly a seam, through bands that lie over each other, to thin lines with dark between them.
// Knob 4: Hue. Which colours the bands go through, from mint and blue, by sky and violet, orchid and purple, and rose and plum, to orange and wine red.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const ARMS = 3, TURN = 2300000, ORBIT = 148100, WAVE = 353200, SWELL = 262000, SWAY = 1367000, DRIFT = 239000; // as many fronts go round the far point. One comes by every half minute or so, and the point goes round in eight
const FREQ = 72967, BENT = 55050, MOST = 114033; // how fast the wave runs outward, and how much of an arm it bends the bands by, 2^18 for a whole one
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5be9c8f9; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ATAN = [536870912, 316933406, 167458907, 85004756, 42667331, 21354465, 10679838, 5340245, 2670163, 1335087, 667544]; // the turns of a CORDIC, 2^32 a whole one
const BANDS = [ // five sets, the new band first
  [0x84e4c9, 0x53d6c2, 0x3bc0cf, 0x3198ce, 0x3c6dc5, 0x3a49b3],
  [0xa9cce9, 0x6293d3, 0x4161c3, 0x5243be, 0x6e3ab6, 0x5e228a],
  [0xebb5e2, 0xd871c0, 0xbe4cb4, 0x9a41b7, 0x6f33aa, 0x482588],
  [0xeab9b9, 0xd57081, 0xc24260, 0xa72b66, 0x7f2675, 0x501f6e],
  [0xebc492, 0xda8e55, 0xcc5e39, 0xbf3c3a, 0x992745, 0x641c46],
];
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), turn: 0, orbit: 0, wave: 0, swell: 0, sway: 0, drift: 0, run: 0, rush: 0, hue: -1, dyes: new Int32Array(512), node: new Int32Array(17 * 33), near: new Int32Array(17 * 33), sum: [new Int32Array(1281), new Int32Array(1281), new Int32Array(1281)] });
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
    s.turn = (s.turn + TURN + sine(s.sway) * 66 + s.rush * 65536) | 0; // it lingers and then goes on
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
function dye(T, t) { // 512 colours from the new band to the oldest, between the two sets the last knob stands between
  const A = BANDS[t >> 8], B = BANDS[Math.min(4, (t >> 8) + 1)], r = t & 255;
  for (let i = 0; i < 512; i++) {
    const v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    let c = 0;
    for (let k = 16; k >= 0; k -= 8) c = (c << 8) | mix(mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f), r);
    T[i] = c;
  }
}
const FROM = [0, 256, 340, 590, 700, 1024]; // where each of the five bands begins, no two next to each other as wide
function lay(s) { // the light of one arm all the way round, 1024 steps, summed up from the start
  const { k, dyes, sum } = s, [red, green, blue] = sum, now = (s.turn >>> 16) >> 6;
  let on = 4;
  while (FROM[on] > now) on--;
  const done = Math.floor((((s.turn >>> 16) - FROM[on] * 64) * 4) / (FROM[on + 1] - FROM[on])); // how much of the new band is laid, 256ths
  const more = Math.max(0, k[1] - 512), lots = (more * (768 + more)) >> 10; // eased, so the last quarter of the turn shows too
  const stay = k[1] < 512 ? mix(600, 945, k[1] - 256) : mix(945, 1279, lots); // how many bands stay, 256ths
  const low = Math.max(0, -k[2]), fade = mix(560, 330, low), aged = mix(mix(80, 125, lots), 256, low), cut = Math.max(0, k[2]), shift = mix(135, 0, low), dark = mix(mix(205, 60, low), 120, cut), gap = mix(44, 66, lots); // how much dark is left behind a band, in steps of the table
  let r = 0, g = 0, b = 0;
  for (let n = 0; n < 5; n++) {
    const end = FROM[n + 1], per = Math.floor(65536 / (end - FROM[n])), wide = 256 - ((gap * per) >> 8), open = cut ? mix(wide, 72, cut) : mix(wide, 256, low), whole = Math.floor(65536 / open); // the dark is as wide behind a narrow band as behind a broad one
    for (let j = FROM[n]; j < end; j++) {
      red[j] = r, green[j] = g, blue[j] = b;
      const nth = ((on - n + 5) % 5) || (j > now ? 5 : 0), back = (now - j) & 1023, old = Math.floor((mix(nth * 256 + done, (back * 500) >> 8, low) * 1024) / stay); // the band it is of, counted back from the new one, and how far gone that is, 1024 for out
      if (old >= 1024) continue;
      const deep = ((nth ? end - 1 - j : now - j) * per) >> 8, slit = (open < 256 ? clip((open - deep) * 8, 0, 256) : 256) * (back < 193 ? ease(Math.min(256, ((back * mix(700, 520, low)) >> 7) + cut)) : 256) >> 8; // how far behind its front edge this lies
      const lean = Math.min(256, (deep * whole) >> 8), round = (lean * lean * dark) >> 16;
      const v = (((ease(Math.min(256, ((1024 - old) * fade) >> 8)) * (256 - ((((old * old) >> 10) * aged) >> 10))) >> 8) * (((256 - round) * slit) >> 8)) >> 8, c = dyes[Math.min(511, (old >> 1) + ((deep * shift) >> 8))]; // each is brightest at its front edge
      r += ((c >> 16) * v) >> 4, g += (((c >> 8) & 255) * v) >> 4, b += ((c & 255) * v) >> 4; // 16ths
    }
  }
  for (let j = 0; j <= 256; j++) red[1024 + j] = r + red[j], green[1024 + j] = g + green[j], blue[1024 + j] = b + blue[j]; // and a quarter of it once more
}
export function draw(display, params) {
  const s = params.st, { k, dyes, node, near } = s, [red, green, blue] = s.sum;
  const own = clip(((k[3] - 15) * 1087) >> 8, 0, 1023), hue = clip(own + ((sine(s.drift) * 36) >> 14), 0, 1023); // the first set as far as 0.06, where the knob opens, and the colours drift a little way to the next and back in five minutes
  if (s.hue !== hue * 1024 + own) s.hue = hue * 1024 + own, dye(dyes, hue);
  lay(s);
  const x0 = 8192 + ((cosine(s.orbit) * 15360) >> 14), y0 = 16384 + ((sine(s.orbit) * 25088) >> 14); // the far point
  const less = Math.max(0, -k[0]), unbent = (less * (384 - (less >> 1))) >> 8; // eased, so the straight end comes apart slowly
  const amp = (((less ? mix(BENT, 0, unbent) : mix(BENT, MOST, k[0])) >> 4) * (192 + ((sine(s.swell) * 64) >> 14))) >> 4;
  for (let j = 0, n = 0; j < 33; j++) for (let i = 0; i < 17; i++, n++) { // where in its arm every fourth LED lies, 2^32 a whole one, and how fast that changes from an LED to the next, 65536 a whole one
    polar((i * 1024 - x0) << 6, (j * 1024 - y0) << 6);
    const a = O.a, r = O.r, w = (Math.imul(r >> 6, FREQ) + s.wave) | 0;
    node[n] = (Math.imul(a, ARMS) + Math.imul(sine(w), amp)) | 0;
    near[n] = long(Math.floor(128165424 / (r >> 6)), ((amp >> 4) * ((cosine(w) * 7163) >> 14)) >> 12) >> 4;
  }
  for (let y = 0; y < H; y++) {
    const j = (y >> 2) * 17, t = y & 3;
    for (let i = 0; i < 16; i++) {
      const n = j + i, a = (node[n] + (((node[n + 17] - node[n]) | 0) >> 2) * t) | 0, b = (node[n + 1] + (((node[n + 18] - node[n + 1]) | 0) >> 2) * t) | 0, d = ((b - a) | 0) >> 2;
      const u = near[n] * 4 + (near[n + 17] - near[n]) * t, v = near[n + 1] * 4 + (near[n + 18] - near[n + 1]) * t, e = (v - u) >> 2;
      for (let z = 0; z < 4; z++) {
        const x = i * 4 + z, p = ((a + d * z) >>> 16), g = Math.max(64, (u + e * z) >> 2), wide = clip(g >> 6, 4, 255), from = ((p >> 6) - (wide >> 1)) & 1023, to = from + wide, over = Math.floor(65536 / wide); // as much of the table as an LED covers
        let R = ((red[to] - red[from]) * over) >> 20, G = ((green[to] - green[from]) * over) >> 20, B = ((blue[to] - blue[from]) * over) >> 20;
        if ((R | G | B) & 0xf0) display.setPixel(x, y, R, G, B); // under 16 the panel shows nothing
      }
    }
  }
}
