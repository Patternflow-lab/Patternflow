// ===== Patternflow pattern =====
// Title:   Corolla
// Family:  light
// Idea:    What a drop of water does with one ray of light. The drop is never quite round, and as it slowly changes shape the light it gathers opens into wide, thin wings about a bright heart, veil inside veil, and folds them again.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 688; the caustic of an irregular water-drop lens, by tracing rays: 6,600 of them thirty times a second through a surface with two, three and four lobes, each a damped oscillator, and with rings that run out from its middle
// Round:   688
// ===============================
// @matrix 64x128
// @knobs Wings=-1..1, Focus=0..4, Veils=-1..1, Hollow=-1..1
//
// Knob 1: Wings. How the drop is out of round. At -1 it is drawn out one way, and the light is one long shell with a small tail; at 0 it has three lobes, three wings; at 1 it has four, and the heart splits in two.
// Knob 2: Focus. How far behind the drop the light is caught. At 0 the wings have closed over each other like a cocoon; at 2 they stand open about a small heart; at 4 the heart is a wide curved triangle and the wings are narrow.
// Knob 3: Veils. The ripples on the drop. At -1 it is smooth, and each wing is one soft glow; at 0 a second veil stands inside each; at 1 they are lace.
// Knob 4: Hollow. Which part of the drop the light comes through. At -1 only its middle, and only the heart is left; at 1 only its rim, and the heart goes out and leaves the wings as loops.
// Buttons: K1 tap draws the drop up round. The light gathers into one bright seed, and over five seconds it opens again.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // microseconds, 30 ticks a second
const GX = 72, GY = 118, BINS = 256; // rays across the drop and down it, as the panel is taller than it is wide; steps of the squared radius
const HUE = [[0x6b5636, 0xffcd82, 0xffeccf], [0x6b2c23, 0xff6955, 0xffc6be], [0x561245, 0xcd2da5, 0xecafdc], [0x1f1b66, 0x4b41f5, 0xbab6fb], [0x083f62, 0x1496eb, 0xa5d7f7]];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const ease = (v) => (v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16);
function root(v) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// where the rays go through the drop, Q14 from its middle: one grid, shifted every tick, sixteen ways in turn, so that the light falls between where it fell before
const at = (n) => Int32Array.from({ length: n }, (_, i) => Math.floor(((2 * i - n) * 16384) / n));
const XS = at(GX), YS = at(GY);
const FROM = Uint8Array.from(YS, (y) => {
  const n = y < 0 ? y + YS[1] - YS[0] : y; // the nearer end of the step
  let i = 0;
  while (i < GX / 2 && ((XS[i + 1] * XS[i + 1]) >> 14) + ((n * n) >> 14) >= 16384) i++;
  return i;
}); // the first ray of a row that can meet the drop
const OX = Int32Array.from({ length: 16 }, (_, i) => (((49471 * i + 8000) & 65535) * (XS[1] - XS[0])) >> 16), OY = Int32Array.from({ length: 16 }, (_, i) => (((37345 * i + 8000) & 65535) * (YS[1] - YS[0])) >> 16);
const X1 = new Int32Array(GX), X2 = new Int32Array(GX), XM = new Int32Array(GX), XU = new Int32Array(GX), XV = new Int32Array(GX); // the grid as it is shifted in this tick, its square, what it does to the colour, and the part of where a ray lands that is the same in every row
const RAD = Int32Array.from({ length: BINS }, (_, i) => root((i * 2 + 1) * 524288)); // the radius of a bin, Q14
const SEEN = new Uint8Array(2048); // how bright that much light looks: faint light is lifted, so that the wings show beside the heart
for (let i = 0; i < 2048; i++) {
  const v = root(i * 2097152), r = (v + i * 32) >> 1, w = Math.floor((r * r) / (r + 2500)); // Q16
  SEEN[i] = Math.min(255, Math.floor((w * 256 * 8) / (w * 7 + 65536)));
}
const INV = Uint16Array.from({ length: 2048 }, (_, i) => Math.min(65535, Math.floor(2097152 / (i + 1)))); // to divide by that much light
const TINT = new Uint32Array(65 * 256); // by how much of the light is the outer kind, and how bright it is
for (let f = 0; f <= 64; f++)
  for (let l = 0; l < 256; l++) {
    const w = ease(Math.floor((l * 256) / 150)), h = ease(Math.floor(((l - 178) * 256) / 77));
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const e = Math.min(3, f >> 4), t = f - 16 * e, at = (k) => (((HUE[e][k] >> s) & 255) * (16 - t) + ((HUE[e + 1][k] >> s) & 255) * t) >> 4;
      c = c * 256 + ((((((at(0) * (256 - w) + at(1) * w) >> 8) * l) >> 8) * (256 - h) + ((at(2) * l) >> 8) * h) >> 8);
    }
    TINT[f * 256 + l] = c;
  }
const SIDE = new Int32Array(W), TALL = new Int32Array(H); // the light thins toward the edges of the panel, so that nothing is cut off there
for (let x = 0; x < W; x++) SIDE[x] = ease(Math.floor(((2 * Math.min(x, W - 1 - x) + 1) * 256) / 10));
for (let y = 0; y < H; y++) TALL[y] = ease(Math.floor(((2 * Math.min(y, H - 1 - y) + 1) * 256) / 16));
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [660000, 1310000, 870000, 1010000, 1490000, 730000, 1170000, 590000, 1630000, 930000, 2900000, 420000];
// the three ways the drop is out of round: two lobes, three and four. How stiff each is and how it is damped, Q16 a tick
const STIFF = [353, 870, 1841], DAMP = 4800;

// a clock's swing, Q14, from two of them
const sway = (s, k, j) => (150 * sin(s.ph[k] >>> 16) + 106 * sin(s.ph[j] >>> 16)) >> 8;
// where the lobes are being drawn to, Q13
function aim(s, i) {
  const { ph } = s, k1 = s.is[0];
  let a, q;
  if (i === 0) a = 2900 + ((1500 * sway(s, 1, 4)) >> 14), q = (ph[0] >>> 16) * 2 + ((9000 * sway(s, 5, 8)) >> 14);
  else if (i === 1) a = 7600 + ((1500 * sway(s, 3, 6)) >> 14), q = 49152 - (ph[0] >>> 16) + ((7000 * sway(s, 2, 7)) >> 14);
  else a = 2000 + ((1300 * sway(s, 9, 1)) >> 14), q = (ph[11] >>> 16) + ((9000 * sway(s, 6, 3)) >> 14);
  // toward two wings or toward four
  if (k1 < 0) a += i === 0 ? (-k1 * 5200) >> 8 : i === 1 ? (k1 * 2600) >> 8 : (k1 * 1200) >> 8;
  else a += i === 0 ? -((k1 * 1400) >> 8) : i === 1 ? -((k1 * 6400) >> 8) : (k1 * 6400) >> 8;
  s.gx = (a * cos(q)) >> 14, s.gy = (a * sin(q)) >> 14;
}
function sim(s) {
  const { ph, q, v, L } = s;
  for (let k = 0; k < PACE.length; k++) ph[k] = (ph[k] + PACE[k]) >>> 0;
  for (let i = 0; i < 3; i++) {
    aim(s, i);
    // Q13 with 8 more bits
    v[2 * i] += ((s.gx * 256 - q[2 * i]) >> 8) * STIFF[i] >> 8, v[2 * i + 1] += ((s.gy * 256 - q[2 * i + 1]) >> 8) * STIFF[i] >> 8;
    v[2 * i] -= ((v[2 * i] >> 4) * DAMP) >> 12, v[2 * i + 1] -= ((v[2 * i + 1] >> 4) * DAMP) >> 12;
    q[2 * i] += v[2 * i], q[2 * i + 1] += v[2 * i + 1];
  }
  // a tap draws the drop up round, all but still, and then it slackens again
  if (s.held) s.held--, s.round = Math.min(4096, s.round + 200);
  else s.round = Math.max(0, s.round - 30);
  s.slack = 256 - ease(s.round >> 4);
  for (let i = 0; i < 6; i++) L[i] = ((q[i] >> 8) * s.slack) >> 8;
}
// the drop's own curve by the squared radius: how much a ray is bent toward the middle for each step out, Q13
function curve(s) {
  const { T, E, M, slack } = s, k2 = s.is[1], k3 = s.is[2], k4 = s.is[3];
  const al = ((-2100 + k2 * 9 + ((1400 * sway(s, 8, 2)) >> 14)) * (40 + slack)) / 296 | 0, ep = 1500 + ((900 * sway(s, 4, 9)) >> 14), rip = k3 < 0 ? 1100 + ((k3 * 1100) >> 8) : 1100 + ((k3 * 500) >> 8), wave = 160000 + (k3 > 0 ? k3 * 400 : 0), run = s.ph[10] >>> 16, core = clip(20 + ((70 * sway(s, 6, 9)) >> 14), 0, 256);
  for (let i = 0; i < BINS; i++) {
    const r = RAD[i], near = ease(r >> 4);
    T[i] = al - ((ep * i) >> 8) + ((((rip * near) >> 8) * cos(((r * (wave >> 4)) >> 10) - run)) >> 14);
    // how much light goes through: less at the very rim, and less in the middle when the drop is hollow
    const rim = ease((16384 - r) >> 3), mid = k4 > 0 ? 256 - ((k4 * (256 - ease((r - 6000) >> 5))) >> 8) : ease(Math.min(256, (((16384 - r) >> 4) * 256) / Math.max(1, -k4 * 3) | 0));
    E[i] = (((rim * mid) >> 8) * (core + ((ease((r - 4000) >> 5) * (256 - core)) >> 8)) * 42) >> 16;
    M[i] = 28 + ((ease(((r - 5600) * 3) >> 7) * 199) >> 8);
  }
}
// how far the light reaches, from the rays near the rim, so that the picture can be kept on the panel
function frame(s, first) {
  const [cd, sd, cb, sb, cg, sg] = s.L, t = s.T[210];
  let l = 1 << 20, r = -l, a = l, b = -l;
  for (let k = 0; k < 32; k++) {
    const x = (cos(k * 2048) * 15) >> 4, y = (sin(k * 2048) * 15) >> 4, xx = (x * x - y * y) >> 14, xy = -((x * y) >> 13), c3 = (x * xx + y * xy) >> 14, s3 = (x * xy - y * xx) >> 14;
    const U = ((t + cd) * x + cb * xx - sb * xy + cg * c3 - sg * s3 + sd * y) >> 14, V = ((t - cd) * y + sb * xx + cb * xy + sg * c3 + cg * s3 + sd * x) >> 14;
    l = Math.min(l, U), r = Math.max(r, U), a = Math.min(a, V), b = Math.max(b, V);
  }
  // Q8 LEDs to a unit of the drop
  const w = clip(Math.floor((29 * 256 * 16384) / Math.max(1, r - l)), 4200, 7600), h = clip(Math.floor((56 * 256 * 16384) / Math.max(1, b - a)), 6800, 12200), by = first ? 0 : 5;
  s.sx += (w - s.sx) >> by, s.sy += (h - s.sy) >> by;
  s.cx += (8192 - ((((l + r) >> 1) * s.sx) >> 13) - s.cx) >> by, s.cy += (16384 - ((((a + b) >> 1) * s.sy) >> 13) - s.cy) >> by;
}
function trace(s) {
  const { F, T, E, M } = s, p = s.turn = (s.turn + 1) & 15, ox = OX[p], oy = OY[p];
  const [cd, sd, cb, sb, cg, sg] = s.L, { sx, sy, cx, cy } = s;
  const mx = (28 * cos(s.ph[5] >>> 16)) >> 14, my = (28 * sin(s.ph[5] >>> 16)) >> 14;
  for (let i = 0; i < GX; i++) X1[i] = XS[i] + ox, X2[i] = (X1[i] * X1[i]) >> 14, XM[i] = mx * X1[i], XU[i] = ((cg * X1[i]) >> 14) * X2[i], XV[i] = ((sg * X1[i]) >> 14) * X2[i];
  for (let i = 0; i < N; i++) F[i] -= ((F[i] >>> 4) & 0x0fff0fff) + ((F[i] >>> 5) & 0x07ff07ff);
  for (let j = 0; j < GY; j++) {
    const y = YS[j] + oy, yy = (y * y) >> 14, y3 = (yy * y) >> 14, from = FROM[j], end = GX - from;
    const u2 = cb + ((3 * sg * y) >> 14), u1 = cd + ((2 * sb * y - 3 * cg * yy) >> 14), u0 = (sd * y - cb * yy - sg * y3) >> 14;
    const v2 = sb - ((3 * cg * y) >> 14), v1 = sd - ((2 * cb * y + 3 * sg * yy) >> 14), v0 = (cg * y3 - cd * y - sb * yy) >> 14;
    const tint = my * y;
    for (let i = from; i < end; i++) {
      const x = X1[i], b = (X2[i] + yy) >> 6;
      const g0 = E[b];
      if (!g0) continue;
      const t = T[b], xx = X2[i], u = ((XU[i] + u2 * xx + (u1 + t) * x) >> 14) + u0, v = ((XV[i] + v2 * xx + v1 * x + t * y) >> 14) + v0;
      const px = cx + ((u * sx) >> 13) - 128, py = cy + ((v * sy) >> 13) - 128, X = px >> 8, Y = py >> 8;
      if (X < 0 || Y < 0 || X > W - 2 || Y > H - 2) continue;
      const sl = (XM[i] + tint) >> 14, m = clip(M[b] + sl * 3, 0, 255), g = (g0 * (210 + sl * 3)) >> 8, gb = (g * m + (((i * 5 + j * 3 + p * 6) & 15) << 4) + 8) >> 8, c = g - gb + gb * 65536, fx = (px & 255) >> 4, fy = (py & 255) >> 4, w3 = (fx * fy) >> 4, w2 = fy - w3, w1 = fx - w3, w0 = 16 - fx - w2, o = Y * W + X;
      if (!(F[o] & 0x80008000)) F[o] += c * w0;
      if (!(F[o + 1] & 0x80008000)) F[o + 1] += c * w1;
      if (!(F[o + W] & 0x80008000)) F[o + W] += c * w2;
      if (!(F[o + W + 1] & 0x80008000)) F[o + W + 1] += c * w3;
    }
  }
}
function hand(s, kv, by) {
  for (let i = 0; i < 4; i++) {
    const want = clip(Math.floor(kv[i] * 256), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
    s.is[i] += clip(want - s.is[i], i === 1 ? -2 * by : -by, i === 1 ? 2 * by : by);
  }
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) params.st = { F: new Uint32Array(N), ph: new Uint32Array(PACE.length), q: new Int32Array(6), v: new Int32Array(6), L: new Int32Array(6), T: new Int32Array(BINS), E: new Int32Array(BINS + 64), M: new Int32Array(BINS), is: new Int32Array(4), acc: 0, turn: 0, held: 0, round: 0, slack: 256, gx: 0, gy: 0, sx: 0, sy: 0, cx: 0, cy: 0 };
  const s = params.st;
  if (first) {
    hand(s, [0, 2, 0, 0.06], 1024);
    for (let k = 0; k < PACE.length; k++) s.ph[k] = rnd32();
    for (let i = 0; i < 3; i++) aim(s, i), s.q[2 * i] = s.gx * 256, s.q[2 * i + 1] = s.gy * 256;
    for (let i = 0; i < 200; i++) sim(s);
    curve(s), frame(s, true);
    for (let i = 0; i < 24; i++) sim(s), curve(s), frame(s, false), trace(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.held = 34;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    hand(s, kv, 16), sim(s), curve(s), frame(s, false), trace(s);
  }
}
export function draw(display, params) {
  const { F } = params.st, wash = 8 + ((8 * sin(params.st.ph[11] >>> 16)) >> 14);
  for (let y = 0, o = 0; y < H; y++) {
    const tall = TALL[y];
    for (let x = 0; x < W; x++, o++) {
      const v = F[o], b = v >>> 16, n = (v & 65535) + b;
      if (n < 400) continue;
      const i = Math.min(2047, n >> 5);
      let l = SEEN[i];
      if (tall < 256 || SIDE[x] < 256) l = (((l * SIDE[x]) >> 8) * tall) >> 8;
      const c = TINT[(((((b >> 5) * INV[i]) >> 11) * 3 >> 6) + wash) * 256 + l];
      display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
    }
  }
}
