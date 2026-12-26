// ===== Patternflow pattern =====
// Title:   Lay of the Land
// Family:  light
// Fabric:  contours
// Idea:    One line of light climbs a hillside in the dark. It keeps level along the slope, so every hollow and shoulder of the land shows in how it bends, and the lines it has just left cool behind it from gold through rose to thin violet threads.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 726. The contour lines of a map, read off a height made of three slow plane waves, each line as wide as it should be because its distance comes from the height's own slope
// Round:   726
// ===============================
// @matrix 64x128
// @knobs Hills=-1..1, Lines=1..3, Turn=-1..1, Hue=0..1
// Buttons: K1 tap sends the light running up the slope.
// Knob 1: Hills. How hilly the land is, from one plain slope with nearly straight lines to knolls and hollows that the lines go around.
// Knob 2: Lines. How many lines the slope is drawn with, from a few broad ones to many fine ones.
// Knob 3: Turn. Which way is up. In the middle the lines lie across the panel, and they stand up leaning one way or the other at the ends.
// Knob 4: Hue. The colour of the light and of the lines it leaves, one row of five: gold, ember, orchid, blue and azure.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // a tick is in microseconds, 60 a second
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const smooth = (a, b, v) => { const t = clip(Math.trunc(((v - a) * 256) / (b - a)), 0, 256); return (t * t * (768 - 2 * t)) >> 16; }; // 0 at a, 256 at b
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 65536; b >= 1; b /= 2) if ((r + b) * (r + b) <= v) r += b; return r; };
const INV = new Int32Array(768); // 2^20 over the root of 256 to 1023
for (let i = 0; i < 768; i++) INV[i] = Math.floor(268435456 / root((i + 256) * 65536));
// How bright a line is and which colour it has, by how far it is from the light in 256ths of the light's round. The light is at 160 and what lies ahead of it comes after.
const GLOW = new Int32Array(256), LEAN = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const u = i - 160, t = clip(256 + Math.trunc((u * 256) / 160), 0, 256);
  GLOW[i] = u > 0 ? smooth(46, 0, u) : (t * t * t) >> 16;
  LEAN[i] = u > 0 ? clip(512 - u * 8, 0, 512) : clip(Math.trunc(((u + 76) * 512) / 72), 0, 512); // 512 is the light's own colour, 256 the one it cools through, 0 the last
}
const FACE = new Int32Array(257); // how bright a line is by which way the land faces, from straight down the slope to straight up it
for (let i = 0; i <= 256; i++) FACE[i] = 120 + ((smooth(51, 256, i) * 136) >> 8);
const FLAT = new Int32Array(256); // lines go out where the land is level
for (let i = 0; i < 256; i++) FLAT[i] = smooth(156, 58, i);
const WAVE = [ // three swells in the land: length as 2^32 over LEDs, direction, how fast it moves on in a tick, how high, how steep, and how its direction sways
  { q: 28633115, a: 205074220, v: 2147484, high: 7824, steep: 1311, w: 341782 },
  { q: 44739243, a: 1162087248, v: -3006477, high: 5007, steep: 1311, w: 683564 },
  { q: 65075262, a: 1845667981, v: 3865471, high: 2591, steep: 987, w: 1025346 },
];
const HONEY = [0x000000, 0x40200c, 0x9c5a20, 0xe0a24c, 0xffdf9c], EMBER = [0x000000, 0x4c1410, 0xbc3c1c, 0xf26c30, 0xffbc70], ROSE = [0x000000, 0x471637, 0x9f2f61, 0xd16579, 0xe19f8e], PLUM = [0x000000, 0x361236, 0x7c2f72, 0xb45fa0, 0xdc9ac4], ORCHID = [0x000000, 0x2c1245, 0x6b3789, 0xa168b2, 0xce9dd1];
const VIOLET = [0x000000, 0x2b1350, 0x5c3499, 0x8f62c4, 0xbd98dc], INDIGO = [0x000000, 0x181556, 0x422f9e, 0x6d55c5, 0xa08ad8], LAKE = [0x000000, 0x121c51, 0x22509e, 0x3c86d2, 0x90ccec], AZURE = [0x000000, 0x0c2a60, 0x1862ba, 0x30a0f0, 0xa0e0ff], TEAL = [0x000000, 0x0a3038, 0x187078, 0x38a8ac, 0x90dcd8];
const COOL = [ // the light's own colours from dark to bright, those it cools through and the last of them, at five places of the last knob
  [HONEY, ROSE, VIOLET], [EMBER, ROSE, PLUM], [ORCHID, INDIGO, LAKE], [LAKE, INDIGO, VIOLET], [AZURE, LAKE, TEAL],
];
// How a line swells along its own length, 256ths of the way from one swell to the next.
const SWELL = new Int32Array(256), STAGGER = new Int32Array(16); // and how far along it each line's swell is from its neighbours'
for (let i = 0; i < 16; i++) STAGGER[i] = SIN[((i * 5) & 15) << 6] * 125829;
for (let i = 0; i < 256; i++) SWELL[i] = 44 + ((smooth(126, 24, Math.abs(i - 128)) * 212) >> 8);
const ints = (n) => new Int32Array(n);
const NX = 17, NY = 33, PLACE = ints(NX * NY), SPACE = ints(NX * NY), SHADE = ints(NX * NY); // the land every four LEDs: where between two lines, how far apart they are, and how level it is and which way it faces in the two halves of one number
const PR = ints(NX), SR = ints(NX), HR = ints(NX); // the same along one row of LEDs, four times over
const LINE = new Array(64).fill(0).map(() => ({ reach: 0, glow: 0, melt: 0, wide: 0, thin: 0, stagger: 0, tint: 0 })); // what is the same all along a line
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), at: ints(3), sway: ints(4), light: 0, off: 0, run: 0, rush: 0, hue: -1000, along: 0, tint: new Uint32Array(33 * 65) });

// One of 65 amounts of light in the colours of a ramp, t 256ths of the way from A to B.
function shade(A, B, t, i) {
  const n = Math.min(3, i >> 4), f = (i - n * 16) * 16;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) c = (c << 8) | mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
  return c;
}
function tint(T, k) { // every colour a line can have, from the last to the light's own, dark to bright
  const t = Math.min(1023, k * 4), c = t >> 8;
  for (let i = 0; i <= 64; i++) {
    const C = [2, 1, 0].map((j) => shade(COOL[c][j], COOL[c + 1][j], t & 255, i));
    for (let l = 0; l <= 32; l++) {
      const n = l > 15 ? 1 : 0, f = (l - n * 16) * 16;
      let v = 0;
      for (let b = 16; b >= 0; b -= 8) v = (v << 8) | mix((C[n] >> b) & 255, (C[n + 1] >> b) & 255, f);
      T[l * 65 + i] = v & 0xf0f0f0 ? v : 0; // under 16 the panel shows nothing
    }
  }
}
const lines = (k) => (k < 512 ? mix(1300, 2500, k - 256) : mix(2500, 4100, k - 512)); // in one round of the light, 256ths
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 3; i++) s.at[i] += WAVE[i].v, s.sway[i] += WAVE[i].w;
  s.sway[3] += 683564;
  s.run -= (s.run + 63) >> 6, s.rush += (s.run - s.rush) >> 4; // a tap
  const n = lines(k[1]), go = 62 - ((SIN[(s.light >> 6) + 256] * 34) >> 12) + s.rush; // it lingers in the middle of the panel
  s.along = (s.along + 2505397) | 0;
  s.light += go, s.off += ((go * n) >> 8) - 218; // the lines stay with the land but for a slow climb of their own
  if (s.light > 65535) s.light -= 65536, s.off -= n * 256;
  s.off &= 4194303; // 64 lines
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : i === 3 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    for (let i = 0; i < 3; i++) s.at[i] = hash(seed + i), s.sway[i] = hash(seed + 3 + i);
    s.light = 57000, s.along = hash(seed + 6) | 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, tint: T } = s;
  if (s.hue !== k[3]) s.hue = k[3], tint(T, k[3]);
  const up = (2927832187 + k[2] * 3000000 + sine(s.sway[3]) * 18000) | 0; // the way that is up
  const cx = sine((up + 1073741824) | 0), cy = sine(up);
  const tx = (cx * 34316) >> 14, ty = (cy * 34316) >> 14, gx0 = (cx * 2145) >> 14, gy0 = (cy * 2145) >> 14;
  const hill = k[0] < 0 ? mix(210, 40, -k[0]) : mix(210, 430, k[0]);
  const dx = [0, 0, 0], dy = [0, 0, 0], at = [0, 0, 0], A = [0, 0, 0], kx = [0, 0, 0], ky = [0, 0, 0]; // steps of four LEDs
  for (let i = 0; i < 3; i++) {
    const w = WAVE[i], a = (w.a + sine(s.sway[i]) * 24000) | 0, c = sine((a + 1073741824) | 0), d = sine(a);
    dx[i] = Math.floor((w.q * c) / 4096), dy[i] = Math.floor((w.q * d) / 4096);
    at[i] = (s.at[i] - 8 * dx[i] - 16 * dy[i]) | 0;
    A[i] = (w.high * hill) >> 8;
    const g = (w.steep * hill) >> 8;
    kx[i] = (g * c) >> 14, ky[i] = (g * d) >> 14;
  }
  const n = lines(k[1]), per = Math.floor(16777216 / n); // how high from line to line
  let low = 1 << 30, high = -low;
  for (let j = 0, o = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++) {
    const c = [0, 0, 0];
    let h = ((j * 4 - 64) * ty + (i * 4 - 32) * tx - s.light * 64) >> 6, gx = 0, gy = 0, sum = 0;
    for (let w = 0; w < 3; w++) {
      const a = (at[w] + i * dx[w] + j * dy[w]) | 0;
      c[w] = sine((a + 1073741824) | 0), sum += sine(a) * A[w], gx += c[w] * kx[w], gy += c[w] * ky[w];
    }
    h += sum >> 14, gx = gx0 + (gx >> 14), gy = gy0 + (gy >> 14); // how high the land is over the light, and which way it goes up
    PLACE[o] = (h * n) >> 8, low = Math.min(low, PLACE[o]), high = Math.max(high, PLACE[o]);
    const g = gx * gx + gy * gy;
    if (g < 65536) { SPACE[o] = 16384, SHADE[o] = 128 << 16; continue; } // level
    const e = (23 - Math.clz32(g)) >> 1, inv = INV[(g >> (e * 2)) - 256] >> e; // 2^20 over the slope
    SPACE[o] = Math.min(16384, (inv * per) >> 10); // from line to line, 256ths of an LED
    SHADE[o] = FLAT[Math.min(255, inv >> 4)] | (FACE[clip(128 + ((((gx * cx + gy * cy) >> 14) * inv) >> 13), 0, 256)] << 16);
  }
  for (let id = (low + s.off + 45875) >> 16; id <= (high + s.off + 45875) >> 16; id++) {
    const u = (((((id * 65536 - s.off) >> 8) * per >> 8) + 40960) & 65535) >> 8, glow = Math.max(GLOW[u], id & 1 ? 0 : id & 2 ? 84 : 60), wide = 90 + glow * 2 + ((glow * glow * glow) >> 16), L = LINE[id & 63]; // every other line is there only near the light
    L.reach = ((wide * 322) >> 8) + 154, L.glow = glow, L.melt = (GLOW[u] * 184) >> 8, L.wide = wide, L.thin = id & 1 ? 256 - glow : 0, L.stagger = STAGGER[id & 15], L.tint = ((LEAN[u] + 8) >> 4) * 65;
  }
  const bx = -cy * 2000, by = cx * 2000, sway = sine(s.along) * 52429; // along the slope
  for (let y = 0; y < H; y++) {
    const f = y & 3, o = (y >> 2) * NX;
    for (let i = 0; i < NX; i++) {
      PR[i] = PLACE[o + i] * (4 - f) + PLACE[o + NX + i] * f, SR[i] = SPACE[o + i] * (4 - f) + SPACE[o + NX + i] * f, HR[i] = SHADE[o + i] * (4 - f) + SHADE[o + NX + i] * f;
    }
    let b = (sway + 2147483648 - 32 * bx + (y - 64) * by) | 0;
    for (let i = 0, x = 0; i < NX - 1; i++) {
      const dp = PR[i + 1] - PR[i], ds = SR[i + 1] - SR[i], dq = HR[i + 1] - HR[i];
      for (let m = 0, p = PR[i] * 4 + (s.off + 45875) * 16, r = SR[i] * 4, q = HR[i] * 4; m < 4; m++, x++, p += dp, r += ds, q += dq, b = (b + bx) | 0) {
        const id = p >> 20, part = ((p >> 4) & 65535) - 45875, space = r >> 4, dist = (Math.abs(part) * space) >> 16, L = LINE[id & 63];
        const melt = part < 0 ? ((256 - ((-part * 1457) >> 18)) * L.melt) >> 8 : 0; // on the side it has climbed from, a line's light runs out slowly, seven tenths of the way to the next
        if (dist > L.reach && melt < 6) continue;
        const flat = (q & 65535) >> 4, swell = (SWELL[(b + L.stagger) >>> 24] * (q >> 20)) >> 8;
        const wide = (Math.min((L.wide * (66 + swell)) >> 8, (space * (part < 0 ? 118 : 72)) >> 8) * flat) >> 8, edge = clip(wide + 154 - dist, 0, 256);
        const crowd = 256 - (((256 - clip(((space - 870) * 160) >> 8, 0, 256)) * L.thin) >> 8); // where lines crowd, every other one goes out
        let v = (((L.glow * swell) >> 8) * crowd) >> 8;
        v = (((v * (256 - ((dist * dist) >> 12))) >> 8) * edge) >> 8;
        v = (Math.max(v, (melt * swell) >> 8) * flat) >> 8;
        const c = T[L.tint + ((v * (1792 - 3 * v)) >> 12)];
        display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
      }
    }
  }
}
