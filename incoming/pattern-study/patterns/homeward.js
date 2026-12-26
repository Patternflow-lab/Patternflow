// ===== Patternflow pattern =====
// Title:   Homeward
// Family:  light
// Fabric:  strands
// Idea:    Two roads at night, seen from a hill with the eye held open. The cars are gone and only their lamps are left, rose going away and gold coming home, and the light falls off each road on its outer side. The two lean together, cross and part, as slowly as if you were walking along the hill.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 721; the light trails of a long exposure, with every lamp a head and a fading tail on one strand of a road laid out in perspective, and the light swept off each road to one side
// Round:   721
// ===============================
// @matrix 64x128
// @knobs Bends=-1..1, Lanes=1..4, Veil=-1..1, Hue=-1..1
// Knob 1: Bends. How the roads wind, from nearly straight to one hairpin after another.
// Knob 2: Lanes. How many strands run beside each other, from one each way to ten.
// Knob 3: Veil. How far the light falls off the roads, from bare lines to a veil that reaches the edge of the panel.
// Knob 4: Hue. The two colours, away and home, which turn together: blue and rose, violet and coral, rose and gold, red and lime, amber and jade.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, EW = W + 4, EH = H + 4; // microseconds, 60 ticks a second; the light is gathered with two LEDs to spare on every side
const NS = 64, NL = 10, NT = NL * 2, CAR = 512, MID = 1800; // the road is cut into 64 pieces; ten strands away and ten home; steps of tail from one lamp to the next; and half the dark between the two roads, 256ths of an LED at your feet
const GO = [820000, 1030555, 810000, 1290000, 1010000], FROM = [3014354560, 1503238553, 1503238553, 1900000000, 2500000000]; // five slow waves, one for where the bends are, two for how far the second road runs ahead of the first, one for how deep they go and one for the sway: how fast each turns, 4294967296ths of a turn in a tick, and where it starts
const AWAY = [ // what a level of light looks like going up, for five places of the last knob
  [0x000000, 0x042c3c, 0x10647c, 0x4ca4b4, 0xb8e4e0],
  [0x000000, 0x180c40, 0x402890, 0x8060c8, 0xccbcf0],
  [0x000000, 0x2c081c, 0x701a44, 0xbc507c, 0xf0b4bc],
  [0x000000, 0x340c08, 0x8c2c20, 0xd46c50, 0xf4c0a0],
  [0x000000, 0x341804, 0x945010, 0xdc9840, 0xf8dca0],
], HOME = [ // and coming down
  [0x000000, 0x30101c, 0x883050, 0xd87088, 0xf8c8b8],
  [0x000000, 0x34120c, 0x9c3c28, 0xe88058, 0xf8d4a0],
  [0x000000, 0x341c04, 0xa06418, 0xe8b04c, 0xf8e8b0],
  [0x000000, 0x242804, 0x6c7c14, 0xbccc48, 0xf0f4b0],
  [0x000000, 0x043020, 0x10805c, 0x44c894, 0xc0f4d0],
];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const FULL = 2048, LEVEL = new Int32Array(FULL); // light saturates the way film does, a quick part and a slow one, 1023rds
for (let i = 0, a = 16777216, b = 16777216; i < FULL; i++) {
  LEVEL[i] = Math.floor((757 * (16777216 - a) + 266 * (16777216 - b)) / 16777216);
  if (i >= 6) a = Math.floor((a * 65026) / 65536), b = Math.floor((b * 65472) / 65536);
}
const OVER = Int32Array.from({ length: 512 }, (_, i) => Math.floor(16777216 / (i + 512))); // one over 512 to 1023, 16777216ths
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const PACE = Int32Array.from({ length: NT }, (_, i) => 140 + (hash(i + 40) & 47)), GAP = Int32Array.from({ length: NT }, (_, i) => 206 + (hash(i + 80) & 127)), SET = Int32Array.from({ length: NT }, (_, i) => (hash(i + 120) & 127) - 64); // of every strand, how fast its lamps go, 65536ths of the way to the next one in a tick, how close they follow, 256ths, and how far it lies off its place, 256ths of an LED
const lamp = (r, car) => 168 + ((hash(r * 256 + (car & 255)) >>> 3) % 89); // how bright each lamp is, 256ths
const Y = new Int32Array(NS + 1), SIZE = new Int32Array(NS + 1), LONG = new Int32Array(NS + 1), GLOW = new Int32Array(NS + 1); // from your feet to the far end: how high on the panel, how near, how much road lies before it, 65536ths of the way from lamp to lamp, and how bright a lamp is there
for (let i = 0; i <= NS; i++) {
  const p = (NS - i) * 4, q = (p * p) >> 8, far = clip((i - 40) * 11, 0, 256);
  Y[i] = 2300 + ((p * 27000 + q * 4900) >> 8), SIZE[i] = 32 + ((p * 90 + q * 134) >> 8);
  LONG[i] = i ? LONG[i - 1] + Math.floor(400000 / (96 + SIZE[i])) : 0;
  GLOW[i] = ((76 + ((SIZE[i] * 180) >> 8)) * (256 - ((far * far * (704 - 2 * far)) >> 16))) >> 8;
}
const TAIL = new Int32Array(CAR * 3); // how a lamp fades behind itself, over the next three, 256ths
for (let i = 0, a = 65535; i < CAR * 3; i++) { const u = Math.min(256, i * 2); TAIL[i] = ((a >> 8) * ((u * u * (768 - 2 * u)) >> 16)) >> 8, a -= (a * 260) >> 16; }
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(5), run: new Uint32Array(NT), hue: -1000, x: ints(NS + 1), ax: ints(NS + 1), ay: ints(NS + 1), half: ints(NS + 1), row: ints(EW), away: new Uint16Array(EW * EH), home: new Uint16Array(EW * EH), one: new Uint32Array(1024), two: new Uint32Array(1024) });

// The colours of 1024 levels of light, t 256ths of the way from A to B.
function ramp(C, A, B, t) {
  for (let i = 0; i < 1024; i++) {
    const n = i >> 8, f = i & 255;
    let c = 0, top = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | v, top = Math.max(top, v);
    }
    C[i] = top > 12 ? c : 0; // under what the panel shows
  }
}
// One piece of a strand, laid along the way it runs furthest: an LED at a time, and across it as many LEDs as it is wide.
function thread(to, along, over, most, wide, p, q, pl, p1, q1, ql, half) {
  const run = p1 - p, long = run >> 5;
  let slope = 0, dw = 0; // how far it leans, and how the light changes along it
  if (long > 511) { const e = 22 - Math.clz32(long), inv = OVER[(long >> e) - 512]; slope = (((q1 - q) >> 8) * inv) >> (5 + e), dw = ((ql - pl) * (inv >> 3)) >> (4 + e); }
  let m = (p + 32768) >> 16, end = (p1 + 32768) >> 16;
  const off = m * 65536 - p;
  let v = q + 32768 + (((slope >> 4) * (off >> 4)) >> 8), w = pl * 64 + (((dw >> 4) * (off >> 8)) >> 4);
  if (m < 0) v -= slope * m, w -= dw * m, m = 0;
  if (end > most) end = most;
  for (let o = m * along; m <= end; m++, o += along, v += slope, w += dw) {
    const c = (Math.min(p1, m * 65536 + 32768) - Math.max(p, m * 65536 - 32768)) >> 8, lit = (Math.max(0, w >> 6) * c) >> 8; // how much of this LED it runs past, 256ths
    let l = v - half, r = v + half, i = l >> 16, j = r >> 16;
    if (i < 0) i = 0, l = 0;
    if (j > wide) j = wide, r = wide * 65536 + 65535;
    if (i > j) continue;
    let d = o + i * over;
    if (i === j) { to[d] = Math.min(65535, to[d] + ((lit * ((r - l) >> 8)) >> 8)); continue; }
    to[d] = Math.min(65535, to[d] + ((lit * (256 - ((l >> 8) & 255))) >> 8));
    for (d += over, i++; i < j; i++, d += over) to[d] = Math.min(65535, to[d] + lit);
    to[d] = Math.min(65535, to[d] + ((lit * ((r >> 8) & 255)) >> 8));
  }
}
const over = (a, b) => a + b - ((a * b + 128) >> 8); // two lights on one LED, which never pass white
const far = (a, b) => { const p = Math.abs(a), q = Math.abs(b); return p > q ? p + ((q * 3) >> 3) : q + ((p * 3) >> 3); }; // how long a side is, near enough
// The light that falls off a road to one side: every row is swept outward, and each row leans on the one above so that nothing ends on a line.
function haze(to, side, row, rate, air) {
  row.fill(0);
  for (let v = 0, o = 0; v < EH; v++, o += EW) for (let n = 0, u = side ? 0 : EW - 1, w = side ? 1 : -1, a = 0; n < EW; n++, u += w) {
    const l = to[o + u], c = row[u] += (a - row[u]) >> 3;
    to[o + u] = Math.min(65535, l + ((c * air) >> 12)), a += ((l * 16 - a) * rate) >> 8;
  }
}
function step(s) {
  const { k, ph, run } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 5; i++) ph[i] += GO[i];
  for (let i = 0; i < NT; i++) run[i] += PACE[i];
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 5; i++) s.ph[i] = FROM[i] + (hash(seed + i) >>> 5); // near the pose it opens best in, never quite the same
    for (let i = 0; i < NT; i++) s.run[i] = hash(seed + i + 9);
    s.k.set(s.want);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x, ax, ay, half, away, home, one, two } = s, at = (i) => s.ph[i] >>> 16;
  const n = 256 + (k[1] - 256) * 3, apart = mix(740, 760, Math.floor((k[1] - 256) / 3)); // how many strands each way, 256ths, and how far apart they lie at your feet
  const turn = k[0] < 0 ? mix(68000, 21000, -k[0]) : mix(68000, 128000, k[0]), deep = (k[0] < 0 ? mix(5000, 1100, -k[0]) : mix(5000, 5400, k[0])) + ((sin(at(3)) * 850) >> 14); // how far round the bends go from end to end, and how wide
  const gain = 58 + ((Math.max(0, 512 - k[1]) * 150) >> 8); // a strand on its own burns brighter
  away.fill(0), home.fill(0);
  for (let r = 0; r < NT; r++) {
    const back = r >= NL, lane = back ? r - NL : r, here = clip(n - lane * 256, 0, 256);
    if (!here) continue;
    if (!lane) { // where this road lies
      const from = at(0) + (back ? (sin(at(1)) * 8500 + sin(at(2)) * 5500) >> 14 : 0), wind = back ? (turn * 3) >> 2 : turn, sway = (sin(at(4)) * 900) >> 14;
      for (let i = 0; i <= NS; i++) { const p = (NS - i) * 4; x[i] = 8576 + ((sway * p) >> 8) + ((sin(from + ((i * wind) >> 6)) * ((deep * (18 + ((p * (384 - ((p * 146) >> 8))) >> 8))) >> 8)) >> 14); }
      for (let i = 0; i <= NS; i++) { // which way is across the road here, as it lies on the ground
        const a = Math.max(0, i - 1), b = Math.min(NS, i + 1), dx = x[b] - x[a], dy = ((Y[a] - Y[b]) * 27) >> 4, l = Math.max(1, far(dx, dy));
        ax[i] = Math.floor((dy * SIZE[i]) / l), ay[i] = Math.trunc((((dx * 152) >> 8) * SIZE[i]) / l);
        const u = Math.abs(x[b] - x[a]), v = Math.abs(Y[b] - Y[a]); half[i] = Math.floor(((30000 + SIZE[i] * 186) * far(u, v)) / Math.max(1, Math.max(u, v))); // half as wide as a strand is, measured straight across the panel, 65536ths
      }
    }
    const off = (MID + lane * apart + SET[r]) * (back ? 1 : -1), power = back ? (gain * 7) >> 3 : gain, to = back ? home : away; // gold is the brighter colour, so it burns a little lower
    let x0 = 0, y0 = 0, l0 = 0;
    for (let i = 0; i <= NS; i++) {
      const g = (LONG[i] * GAP[r]) >> 8, m = (back ? s.run[r] + g : s.run[r] - g) >>> 0, car = m >>> 16, u = (m >> 7) & 511; // which lamp went by here last, and how long ago
      const x1 = (x[i] + ((off * ax[i]) >> 8)) * 256, y1 = (Y[i] + ((off * ay[i]) >> 8)) * 256;
      const l1 = (((TAIL[u] * lamp(r, car) + TAIL[u + CAR] * lamp(r, car - 1) + TAIL[u + CAR * 2] * lamp(r, car - 2)) >> 8) * power * ((GLOW[i] * here) >> 8)) >> 8; // 0 to 256, and more where tails overlap
      if (i && (l0 | l1) && !(x0 < 0 && x1 < 0) && !(y0 < 0 && y1 < 0) && !(x0 > 4390912 && x1 > 4390912) && !(y0 > 8585216 && y1 > 8585216)) {
        if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) {
          if (x0 <= x1) thread(to, 1, EW, W + 3, H + 3, x0, y0, l0, x1, y1, l1, half[i]);
          else thread(to, 1, EW, W + 3, H + 3, x1, y1, l1, x0, y0, l0, half[i]);
        } else if (y0 <= y1) thread(to, EW, 1, H + 3, W + 3, y0, x0, l0, y1, x1, l1, half[i]);
        else thread(to, EW, 1, H + 3, W + 3, y1, x1, l1, y0, x0, l0, half[i]);
      }
      x0 = x1, y0 = y1, l0 = l1;
    }
  }
  const rate = k[2] < 0 ? mix(28, 72, -k[2]) : mix(28, 8, k[2]), air = k[2] < 0 ? mix(360, 24, -k[2]) : mix(360, 1240, k[2]); // how quickly it falls away, and how much of it there is, 256ths
  haze(away, 0, s.row, rate, air), haze(home, 1, s.row, rate, air);
  if (s.hue !== k[3]) {
    s.hue = k[3];
    const u = Math.min(1023, (k[3] + 256) * 2), c = u >> 8;
    ramp(one, AWAY[c], AWAY[c + 1], u & 255), ramp(two, HOME[c], HOME[c + 1], u & 255);
  }
  for (let v = 0; v < H; v++) for (let u = 0, o = (v + 2) * EW + 2; u < W; u++, o++) {
    if (!(away[o] | home[o])) continue;
    const a = away[o], b = home[o], m = Math.min(a, b), p = one[LEVEL[(a - m) >> 5]], q = two[LEVEL[Math.min(65535, b + (m >> 1)) >> 5]]; // where they cross, the road home takes the light of both
    const c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
    if (c) display.setPixel(u, v, c >> 16, (c >> 8) & 255, c & 255);
  }
}
