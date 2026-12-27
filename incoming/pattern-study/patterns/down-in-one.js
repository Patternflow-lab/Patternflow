// ===== Patternflow pattern =====
// Title:   Down in One
// Family:  gulp
// Fabric:  tube
// Idea:    A fat ribbed tube, one bright colour from its lit side to its dark side, shoots out on a peach ground and winds over and under itself. Every four seconds its mouth takes a gulp of paint, a lump as wide as half the panel runs down the whole of it, and behind the lump the tube is another colour.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The blend tool of drawing programs, which stacks copies of one shaded disc along a line until they are a tube, and the squeeze that carries a mouthful down a throat. Pattern round 732
// Round:   732
// ===============================
// @matrix 64x128
// @knobs Coil=-1..1, Rings=1..8, Lumps=-1..1, Colour=0..1
// Buttons: K1 tap gives the tube one more gulp, and the next colour runs down it.
// Knob 1: Coil. How it lies: one big open loop at one end, a tight pile of curls at the other.
// Knob 2: Rings. How many rings it is made of, from a few thick ones to so many that it is smooth.
// Knob 3: Lumps. An even hose that only changes colour at one end, one lump at a time in the middle, and a string of beads at the other.
// Knob 4: Colour. The time of day: a peach ground, then an ice blue one, then deep night with the tube shining on it.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, TURN = 1 << 24, NIP = TURN >> 9; // a tick is in microseconds, 60 a second; a turn of the path, and the piece of one it is walked in
const LONG = 230 * 256, MOST = 96, GULPS = 8, COATS = 4, WIDE = 13 * 64; // the tube, 256ths of an LED; rings at most; lumps at once; colours; the width of the tube from its middle, 64ths of an LED
const GAP = [2560, 1500, 1200, 1010, 880, 780, 700, 640]; // from one ring to the next, 256ths of an LED
const LIE = [[19, 48, 0, 900], [13, 46, 11, 950], [6, 42, 13, 1500]]; // how wide and how tall the big round is, how wide the small one, LEDs, and how many small ones go to a big one, 256ths
const DARK = 0x200848, SETS = [ // the ground at the top and at the foot, the shadow on it, and four coats of paint, each from the lit side to the dark side
  { ground: [0xffe4c0, 0xffc8d8], under: 0xe06898, coat: [[0xc0ffe8, 0x18b0e0, 0x2828b8], [0xfff080, 0xff8c28, 0xd01060], [0xe0d0ff, 0x8858f8, 0x3010a0], [0xe8ff80, 0x28c878, 0x006080]] },
  { ground: [0xc8f8f0, 0xb0d8ff], under: 0x4890d8, coat: [[0xffe0a0, 0xff6850, 0xb01070], [0xc8e0ff, 0x4870f8, 0x3010a0], [0xffff90, 0xf8b020, 0xd84020], [0xffc8e0, 0xf050a0, 0x7018a0]] },
  { ground: [0x181050, 0x300858], under: 0x080020, coat: [[0xa0fff0, 0x10a0e0, 0x2018a0], [0xffe870, 0xff7030, 0xa80860], [0xffb0e8, 0xb838e0, 0x3810a0], [0xd8ff78, 0x18b880, 0x004870]] },
];
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const sine = (p) => { const i = (p >> 14) & 1023, a = SIN[i]; return a + (((SIN[i + 1] - a) * ((p >> 6) & 255)) >> 8); };
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const root = (v) => { let r = 0; for (let b = 2048; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), u: 0, v: 0, gone: 0, dash: 0, wave: 0, pace: 0, rest: 0, slip: 0, born: 0, left: 0, coat: 0, gulps: 0, at: ints(GULPS), hue: ints(GULPS), tone: -1, under: 0, ramp: ints(COATS * 64), ground: ints(H), px: 0, py: 0, lie: ints(4), n: 0, x: ints(MOST), y: ints(MOST), r: ints(MOST), c: ints(MOST), b: ints(MOST) });

function lie(s) {
  const w = (s.k[0] + 256) >> 1, i = w < 128 ? 0 : 1, t = (w - i * 128) * 2;
  for (let j = 0; j < 4; j++) s.lie[j] = mix(LIE[i][j] * (j < 3 ? 256 : 1), LIE[i + 1][j] * (j < 3 ? 256 : 1), t);
}
function spot(s, u, v) { // where the path is, 256ths of an LED: a small round riding on a big one
  const w = s.lie, q = TURN >> 2;
  s.px = 8192 + ((w[0] * sine(u) + w[2] * sine(v)) >> 14), s.py = 16384 + ((w[1] * sine(u + q) + w[2] * sine(v + q)) >> 14);
}
const gapOf = (s) => { const k = clip(s.k[1] - 256, 0, 1792), i = k >> 8; return i < 7 ? mix(GAP[i], GAP[i + 1], k & 255) : GAP[7]; };
function gulp(s) {
  if (s.gulps === GULPS) s.gulps--;
  for (let i = s.gulps; i; i--) s.at[i] = s.at[i - 1], s.hue[i] = s.hue[i - 1];
  s.coat = (s.coat + 1) & 3, s.gulps++, s.at[0] = -4600, s.hue[0] = s.coat, s.left = 250, s.dash = Math.max(s.dash, 130); // it lunges as it swallows
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.pace = (s.pace + 80000) & (TURN - 1), s.rest -= s.rest > 0 ? 1 : 0;
  lie(s), spot(s, s.u, s.v);
  const x = s.px, y = s.py, dv = (NIP * s.lie[3]) >> 8;
  spot(s, s.u + NIP, s.v + dv);
  const far = Math.max(40, root((s.px - x) * (s.px - x) + (s.py - y) * (s.py - y))), want = 105 + ((sine(s.pace) * 45) >> 14) + s.dash; // the mouth goes as fast in a tight curl as in a wide one
  const du = Math.min(Math.floor((TURN * 8) / s.lie[3]), Math.floor((NIP * want) / far)), go = du * far >> 15; // but not round a curl more than twice a second, or it would flash
  s.dash -= (s.dash + 15) >> 4, s.u = (s.u + du) & (TURN - 1), s.v = (s.v + (du >> 8) * s.lie[3]) & (TURN - 1), s.gone = Math.min(LONG, s.gone + go), s.wave = (s.wave + go * 1700 + 80000) & (TURN - 1); // the lumps stay where the tube lies, and drift back along it
  const gap = gapOf(s);
  s.slip += Math.max(0, go - Math.floor(gap / 50)); // the rings creep after the mouth at about one a second and new ones come out of it, or they would run past fast enough to flash
  while (s.slip >= gap) s.slip -= gap, s.born = (s.born + 1) & 0xffff;
  for (let i = 0; i < s.gulps; i++) s.at[i] += 370;
  while (s.gulps && s.at[s.gulps - 1] > LONG + 6000) s.gulps--;
  if (--s.left <= 0) gulp(s);
}
function paint(s) {
  const t = Math.min(511, s.k[3] * 2), A = SETS[t >> 8], B = SETS[(t >> 8) + 1], f = t & 255;
  for (let c = 0; c < COATS; c++) {
    const p = A.coat[c].map((a, i) => blend(a, B.coat[c][i], f));
    for (let i = 0; i < 64; i++) s.ramp[c * 64 + i] = i < 32 ? blend(p[0], p[1], i * 8) : blend(p[1], p[2], (i - 32) * 8);
  }
  const a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (let y = 0; y < H; y++) s.ground[y] = blend(a, b, y * 2);
  s.under = blend(A.under, B.under, f);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    const h = Math.floor(Math.random() * 4294967296);
    s.first = 0, s.k.set(s.want), s.u = (h >>> 8) & (TURN - 1), s.v = (h & 0xffff) << 8, s.coat = h & 3, s.dash = 2200, s.left = 40;
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) gulp(s), s.rest = 60; // a mouthful has to go down before the next
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
// Every ring from the mouth back: where it is and how wide, 64ths of an LED, its coat, and how much of a lump it is.
function rings(s) {
  const gap = gapOf(s), l = s.k[2];
  const swell = l < 0 ? mix(150, 0, -l) : 150, bead = l < 0 ? mix(16, 0, -l) : mix(16, 100, l), dv = (NIP * s.lie[3]) >> 8;
  let u = s.u, v = s.v, n = 0, next = 0, along = 0;
  spot(s, u, v);
  let x = s.px, y = s.py;
  for (let g = 0; g < 900 && n < MOST && along <= s.gone; g++) {
    u = (u - NIP) & (TURN - 1), v = (v - dv) & (TURN - 1), spot(s, u, v);
    const dx = s.px - x, dy = s.py - y, d = Math.max(1, root(dx * dx + dy * dy));
    for (; next <= along + d && next <= s.gone && n < MOST; next = n ? next + gap : s.slip, n++) {
      const f = Math.floor(((next - along) * 256) / d);
      const beads = mix(0, bead, Math.min(256, next >> 5)); // the mouth stays as it is
      let b = 0, c = -1;
      for (let j = 0; j < s.gulps; j++) {
        const z = (next - s.at[j]) >> 4;
        if (c < 0 && z <= 0) c = s.hue[j]; // the newest mouthful that has gone by
        if (z > -288 && z < 288) { const q = 256 - Math.floor((z * z) / 324); b = Math.max(b, (q * q) >> 8); }
      }
      s.x[n] = (x + ((dx * f) >> 8)) >> 2, s.y[n] = (y + ((dy * f) >> 8)) >> 2, s.b[n] = b;
      s.c[n] = c >= 0 ? c : s.gulps ? (s.hue[s.gulps - 1] + 3) & 3 : s.coat;
      s.r[n] = (WIDE * (256 + ((b * swell) >> 8) + ((sine((s.wave - next * 1700) & (TURN - 1)) * beads) >> 14) - (beads >> 2))) >> 8;
    }
    along += d, x = s.px, y = s.py;
  }
  s.n = n;
  return gap;
}
const bare = ints(W), red = ints(W), green = ints(W), blue = ints(W), shade = ints(W); // one row of LEDs: how much of each is still to be covered, what is on it, and the shadow there
export function draw(display, params) {
  const s = params.st, { ramp, x: X, y: Y, r: R, b: B, c: C } = s;
  if (s.tone !== s.k[3]) s.tone = s.k[3], paint(s);
  lie(s);
  const gap = rings(s), n = s.n, back = Math.floor((5120 + gap - 1) / gap), skip = Math.floor((1200 + gap - 1) / gap); // a ring throws its shadow on what lies 20 LEDs or more further down the tube, and every fifth LED is often enough
  const drop = s.gulps && s.at[0] < 0 ? s.hue[0] : -1;
  for (let y = 0; y < H; y++) {
    const cy = y * 64 + 32;
    let open = W;
    bare.fill(256), red.fill(0), green.fill(0), blue.fill(0), shade.fill(0);
    for (let j = 0; j < n + back && open; j++) { // from the mouth back, so that an LED is done as soon as it is covered
      const m = j - back;
      if (m >= 0 && m < n && (s.born - m + 65536) % skip === 0) {
        const r = R[m] + 224, dy = cy - Y[m] - 300;
        if (dy > -r && dy < r) {
          const e = r * r - dy * dy, half = root(e), cx = X[m] + 170, z = Math.min(W - 1, (cx + half - 32) >> 6);
          for (let q = Math.max(0, (cx - half + 31) >> 6); q <= z; q++) if (bare[q]) { const dx = q * 64 + 32 - cx, v = (e - dx * dx) >> 11; if (v > shade[q]) shade[q] = v; }
        }
      }
      if (j >= n) continue;
      const r = R[j], o = r + 32, dy = cy - Y[j];
      if (dy <= -o || dy >= o) continue;
      const e = o * o - dy * dy, half = root(e), cx = X[j], z = Math.min(W - 1, (cx + half - 32) >> 6), inv = Math.floor(524288 / r), coat = C[j] * 64, lump = B[j] >> 3;
      for (let q = Math.max(0, (cx - half + 31) >> 6); q <= z; q++) {
        if (!bare[q]) continue;
        const dx = q * 64 + 32 - cx, edge = (((e - dx * dx) >> 6) * inv) >> 14; // how far inside the rim, 64ths of an LED
        if (edge <= 0) continue;
        const dim = Math.min(256, shade[q]);
        let t = 128 + ((((dx * 72 + dy * 118) >> 6) * inv) >> 13); // from the lit side to the dark side, and more of either at the rim
        if (edge < 170) t += ((t - 128) * (170 - edge)) >> 7;
        let c = ramp[coat + (clip(t - lump + (dim >> 1), 0, 255) >> 2)];
        if (!j) { // the mouth, and the paint in it
          const h = edge - 330; // a lip five LEDs thick, so the mouth is widest as it swallows
          if (h > 0) c = blend(c, drop < 0 ? blend(DARK, ramp[coat + 63], clip(128 + ((dx + dy) >> 3), 0, 255)) : ramp[drop * 64 + (clip(t, 0, 255) >> 2)], Math.min(256, h * 4));
        }
        if (dim) c = blend(c, DARK, (dim * 110) >> 8);
        const w = (Math.min(256, edge * 4) * bare[q]) >> 8;
        red[q] += ((c >> 16) & 255) * w, green[q] += ((c >> 8) & 255) * w, blue[q] += (c & 255) * w, bare[q] -= w;
        if (!bare[q]) open--;
      }
    }
    for (let q = 0; q < W; q++) {
      const m = bare[q];
      if (m) {
        const c = shade[q] ? blend(s.ground[y], s.under, (Math.min(256, shade[q]) * 150) >> 8) : s.ground[y];
        red[q] += ((c >> 16) & 255) * m, green[q] += ((c >> 8) & 255) * m, blue[q] += (c & 255) * m;
      }
      display.setPixel(q, y, red[q] >> 8, green[q] >> 8, blue[q] >> 8);
    }
  }
}
