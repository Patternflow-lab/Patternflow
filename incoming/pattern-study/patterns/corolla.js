// ===== Patternflow pattern =====
// Title:   Corolla
// Family:  light
// Idea:    What a drop of water does with the light of one lamp. The drop is never quite round, so the light comes down folded into a thin petal, amber in the throat, then rose and violet, and the part that bounced once inside the drop wraps it from behind in dim blue. As the drop slowly changes shape the flower turns and opens, and no two are alike.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 688; the caustic of an irregular water-drop lens, by tracing rays: a net of 4,900 thirty times a second through a surface with two, three and four lobes, each a damped oscillator, and with rings that run out across it; what bounces once inside the drop comes down turned half round
// Round:   688
// ===============================
// @matrix 64x128
// @knobs Petals=-1..1, Focus=0..4, Veils=-1..1, Lamp=-1..1
//
// Knob 1: Petals. How the drop is out of round. At -1 it is drawn out one way, and the petal is a band that bends into a hook; at 0 it has three lobes, and the petal is a cup; at 1 it has four, and the light curls up into rings.
// Knob 2: Focus. Where behind the drop the light is caught. At 0 the petal is long and narrow and hooks round an open middle; at 2 it is a cup, folded over once; at 4 it is short and wide, and its folds are bright and run out into long points.
// Knob 3: Veils. The rings on the drop. At -1 there are none, and the light is one soft band like silk out of focus; at 0 it is folded into a few sheets; at 1 there are more sheets, and finer.
// Knob 4: Lamp. How much of the drop the lamp reaches. At -1 it only grazes one side, and the light is thin and faint; at 0 the near side is lit and the flower stays open; at 1 all of the drop is, and the petals close right round.
// Buttons: K1 tap draws the drop up round. The light shuts into one small bright bud, and over five seconds it opens again.

const W = 64, H = 128, P = W + 2, N = P * (H + 2); // the light is kept with a rim of one LED round the panel, so that it runs off the edge as bright as it came
const BOTH = new Uint32Array(3 * P), DOWN = new Uint32Array(P), LIGHT = new Uint16Array(5 * W), OUTER = new Uint16Array(5 * W), WIDE = new Int32Array(W + 4); // a row of light, shared out with the rows above and below; five rows of how much there is, and how much of it is the outer kind; and a row of it with those two away
const TICK = 33333; // microseconds, 30 ticks a second
const GX = 56, GY = 108, BINS = 512; // rays across the drop and down it, as the panel is taller than it is wide; steps of the squared radius
const HUE = [[0x6e160a, 0xff7d2d, 0xffb78b], [0x8c2c14, 0xffc369, 0xffdeac], [0x731240, 0xff8ca5, 0xffbfcd], [0x2c1287, 0xa06eff, 0xcaafff], [0x06208c, 0x3296ff, 0x8ec5ff], [0x003260, 0x32d7eb, 0x8ee9f4]]; // from the innermost light to the outermost: low, full, hottest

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
// where the rays go through the drop, Q14 from its middle: one grid, shifted every tick, thirty-two ways in turn and each row in its own order, so that the light falls between where it fell before
const at = (n) => Int32Array.from({ length: n }, (_, i) => Math.floor(((2 * i - n) * 15300) / n));
const XS = at(GX), YS = at(GY);
const FROM = Uint8Array.from(YS, (y) => {
  const n = y < 0 ? y + YS[1] - YS[0] : y; // the nearer end of the step
  let i = 0;
  while (i < GX / 2 && ((XS[i + 1] * XS[i + 1]) >> 14) + ((n * n) >> 14) >= 14288) i++;
  return i;
}); // the first ray of a row that can meet the drop
const OX = Int32Array.from({ length: 32 }, (_, i) => (((i * 19) & 31) * (XS[1] - XS[0])) >> 5), OY = Int32Array.from({ length: 32 }, (_, i) => (((i * 27) & 31) * (YS[1] - YS[0])) >> 5), ROW = Uint8Array.from({ length: GY }, (_, j) => ((j * j * 7919 + j * 104729) >> 9) & 31);
const X1 = new Int32Array(GX), X2 = new Int32Array(GX), XM = new Int32Array(GX), XU = new Int32Array(GX), XV = new Int32Array(GX); // the grid as it is shifted in this tick, its square, what it does to the colour, and the part of where a ray lands that is the same in every row
const RAD = Int32Array.from({ length: BINS }, (_, i) => root((i * 2 + 1) * 262144)); // the radius of a bin, Q14
const SEEN = new Uint8Array(2048); // how bright that much light looks: faint light is lifted a little, so that the thin part of a petal shows
for (let i = 0; i < 2048; i++) {
  const v = root(i * 2097152), r = (v + i * 224) >> 3, w = Math.floor((r * r) / (r + 4000)); // Q16
  const l = Math.min(255, Math.floor((w * 256 * 9) / (w * 7 + 65536)));
  SEEN[i] = Math.floor((l * (l + 500)) / 755); // and the sheets lie dark, so that the folds are what is seen
}
const INV = Uint16Array.from({ length: 2048 }, (_, i) => Math.min(65535, Math.floor(2097152 / (i + 1)))); // to divide by that much light
const TINT = new Uint32Array(81 * 256); // by how much of the light is the outer kind, and how bright it is
for (let f = 0; f <= 80; f++)
  for (let l = 0; l < 256; l++) {
    const w = ease(Math.floor((l * 256) / 150)), h = ease(Math.floor(((l - 226) * 256) / 29));
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const e = Math.min(4, f >> 4), t = f - 16 * e, at = (k) => (((HUE[e][k] >> s) & 255) * (16 - t) + ((HUE[e + 1][k] >> s) & 255) * t) >> 4;
      c = c * 256 + ((((((at(0) * (256 - w) + at(1) * w) >> 8) * l) >> 8) * (256 - h) + ((at(2) * l) >> 8) * h) >> 8);
    }
    TINT[f * 256 + l] = c;
  }
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [830000, 1640000, 1090000, 1260000, 1860000, 620000, 1460000, 740000, 2040000, 1160000, 2900000, 520000];
// the three ways the drop is out of round: two lobes, three and four. How stiff each is and how it is damped, Q16 a tick
const STIFF = [353, 870, 1841], DAMP = 4800;

// a clock's swing, Q14, from two of them
const sway = (s, k, j) => (150 * sin(s.ph[k] >>> 16) + 106 * sin(s.ph[j] >>> 16)) >> 8;
// which side the lamp is on. It lingers at the sides, where the light stands tall, and passes quickly over and under
function walk(s) {
  const a = s.ph[5] >>> 16;
  s.lamp = a - ((1200 * sin(a * 2 + 3640)) >> 14);
}
// where the lobes are being drawn to, Q13
function aim(s, i) {
  const { ph } = s, k1 = s.is[0];
  let a, q;
  if (i === 0) a = 4600 + ((1600 * sway(s, 1, 4)) >> 14), q = (ph[0] >>> 16) * 2 + ((9000 * sway(s, 5, 8)) >> 14);
  else if (i === 1) a = 8200 + ((1500 * sway(s, 3, 6)) >> 14), q = s.lamp * 3 + 53248 - ((5000 * sin(s.lamp * 2)) >> 14) + ((5500 * clip(sway(s, 9, 4) * 4, -16384, 16384)) >> 14);
  else a = 3500 + ((1300 * sway(s, 9, 1)) >> 14), q = (ph[11] >>> 16) + ((9000 * sway(s, 6, 3)) >> 14);
  // toward two lobes or toward four
  if (k1 < 0) a += i === 0 ? (-k1 * 5200) >> 8 : i === 1 ? (k1 * 2600) >> 8 : (k1 * 1200) >> 8;
  else a += i === 0 ? -((k1 * 1400) >> 8) : i === 1 ? -((k1 * 6400) >> 8) : (k1 * 6400) >> 8;
  s.gx = (a * cos(q)) >> 14, s.gy = (a * sin(q)) >> 14;
}
function sim(s) {
  const { ph, q, v, L } = s;
  for (let k = 0; k < PACE.length; k++) ph[k] = (ph[k] + PACE[k]) >>> 0;
  walk(s);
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
  const { T, E, M, slack } = s, k2 = s.is[1], k3 = s.is[2], k4 = s.is[3], lo = ((k4 * (k4 < 0 ? 4 : 50)) >> 8) - 1, hi = 38 + ((k4 * (k4 < 0 ? 2 : 50)) >> 8);
  s.dim = 256 - ((k4 * (k4 < 0 ? 96 : 216)) >> 8);
  // the lamp, by how far a ray is to its side of the drop
  for (let i = 0; i < 64; i++) {
    const e = ease(Math.floor(((i - 32 + lo) * 256) / hi));
    s.LIT[i] = (((e * e) >> 8) * s.dim) >> 8;
  }
  const al = ((-2600 + k2 * 9 + ((2000 * sway(s, 8, 2)) >> 14)) * slack + 2400 * (256 - slack)) >> 8, ep = 1500 + ((900 * sway(s, 4, 9)) >> 14), rip = ((3300 + ((k3 * (k3 < 0 ? 3300 : 500)) >> 8)) * slack) >> 8, wave = 270000 + (k3 > 0 ? k3 * 400 : 0), run = s.ph[10] >>> 16, deep = 96 - ((k3 * (k3 < 0 ? 196 : 60)) >> 8), fine = 80 + (k3 > 0 ? k3 >> 2 : 0);
  for (let i = 0; i < BINS; i++) {
    const r = RAD[i], near = ease((r - 6800) >> 5);
    T[i] = al - ((ep * i) >> 9) + ((((rip * near) >> 8) * cos(((r * (wave >> 4)) >> 10) - run)) >> 14);
    // how much light goes through: none at the very rim, and little inside a third of the way out, where it would all come down in a knot; and in pleats toward the rim, so that a sheet has a grain
    const lit = (ease((15200 - r) >> 5) * ((ease((r - 5500) >> 5) * ease((r - 5500) >> 5)) >> 8) * 2040) >> 16, pleat = deep + (((cos(r * fine - (s.ph[8] >>> 16)) + 16384) * (256 - deep)) >> 15);
    E[i] = (lit * (256 + (((pleat - 256) * ease((r - 7600) >> 4)) >> 8))) >> 8;
    M[i] = 28 + ((ease((r - 8300) >> 5) * 199) >> 8);
  }
}
// the frame follows the light: where the rays of the last tick came down, and how far from the middle, so that the flower stays whole and in the middle of the panel
function frame(s, by) {
  const { sum } = s, n = sum[0] >> 6;
  if (n < 1) return;
  const x = (sum[1] / n) | 0, y = (sum[2] / n) | 0; // Q6 LEDs
  if (s.slack < 240) by = 4; // the bud is drawn to the middle quicker, and is not made larger
  else {
    const w = clip(Math.floor((s.sx * (800 + ((60 * sway(s, 7, 3)) >> 14))) / Math.max(64, (sum[3] / n) | 0)), 2200, 14000), h = clip(Math.floor((s.sy * (2300 + ((120 * sway(s, 6, 8)) >> 14))) / Math.max(128, (sum[4] / n) | 0)), 4800, Math.min(24000, w * 3));
    s.sx += (w - s.sx) >> by, s.sy += (h - s.sy) >> by;
  }
  const reach = s.slack * 9;
  s.cx += ((2048 + ((reach * cos(s.lamp)) >> 16) - x) * 4) >> by, s.cy += ((4096 + ((reach * sin(s.lamp)) >> 15) - y) * 4) >> by;
}
function trace(s) {
  const { F, T, E, M, LIT } = s, p = s.turn = (s.turn + 1) & 31, ox = OX[p];
  const [cd, sd, cb, sb, cg, sg] = s.L, { sx, sy, cx, cy } = s;
  const mx = (28 * cos(s.lamp)) >> 14, my = (28 * sin(s.lamp)) >> 14;
  for (let i = 0; i < GX; i++) X1[i] = XS[i] + ox, X2[i] = (X1[i] * X1[i]) >> 14, XM[i] = mx * X1[i], XU[i] = ((cg * X1[i]) >> 14) * X2[i], XV[i] = ((sg * X1[i]) >> 14) * X2[i];
  if (s.slack < 128) for (let i = 0; i < N; i++) F[i] -= (F[i] >>> 3) & 0x1fff1fff; // while the drop is pulled round, the light is quick
  else for (let i = 0; i < N; i++) F[i] -= (F[i] >>> 6) & 0x03ff03ff;
  let dark = 0; // where the lamp begins
  while (dark < 64 && LIT[dark] < 3) dark++;
  dark = (dark - 32) * 16384;
  let n = 0, U = 0, V = 0, du = 0, dv = 0; // all the light there is, where its middle is and how far it lies from the panel's
  for (let j = 0; j < GY; j++) {
    const y = YS[j] + OY[(p + ROW[j]) & 31], yy = (y * y) >> 14, y3 = (yy * y) >> 14, tint = my * y;
    let from = FROM[j], end = GX - from;
    while (from < end && XM[from] + tint < dark) from++;
    while (from < end && XM[end - 1] + tint < dark) end--;
    if (from === end) continue;
    const u2 = cb + ((3 * sg * y) >> 14), u1 = cd + ((2 * sb * y - 3 * cg * yy) >> 14), u0 = (sd * y - cb * yy - sg * y3) >> 14;
    const v2 = sb - ((3 * cg * y) >> 14), v1 = sd - ((2 * cb * y + 3 * sg * yy) >> 14), v0 = (cg * y3 - cd * y - sb * yy) >> 14;
    for (let i = from; i < end; i++) {
      const x = X1[i], b = (X2[i] + yy) >> 5;
      const sl = (XM[i] + tint) >> 14;
      let g = (E[b] * LIT[sl + 32]) >> 8;
      if (g < 30 || b < 190) { // of the faint ones, and toward the middle, where they fall close together, every other ray and twice as bright
        if (g < 10 || (i + j + p) & 1) continue;
        g *= 2;
      }
      const t = T[b], xx = X2[i], u = ((XU[i] + u2 * xx + (u1 + t) * x) >> 14) + u0, v = ((XV[i] + v2 * xx + v1 * x + t * y) >> 14) + v0;
      const px = cx + ((u * sx) >> 13) + 128, py = cy + ((v * sy) >> 13) + 128, X = px >> 8, Y = py >> 8;
      const e = g >> 3;
      n += e, U += e * X, V += e * Y, du += e * Math.abs(X - 32), dv += e * Math.abs(Y - 64);
      if (X < 0 || Y < 0 || X > W || Y > H) continue;
      const m = clip(M[b] + sl * 3, 0, 255), gb = (g * m + (((i * 5 + j * 3 + p * 6) & 15) << 4) + 8) >> 8, c = g - gb + gb * 65536, fx = (px & 255) >> 4, fy = (py & 255) >> 4, w3 = (fx * fy) >> 4, w2 = fy - w3, w1 = fx - w3, w0 = 16 - fx - w2, o = Y * P + X;
      if (!((F[o] | F[o + 1] | F[o + P] | F[o + P + 1]) & 0x80008000)) F[o] += c * w0, F[o + 1] += c * w1, F[o + P] += c * w2, F[o + P + 1] += c * w3;
    }
  }
  s.sum[0] = n, s.sum[1] = U, s.sum[2] = V, s.sum[3] = du, s.sum[4] = dv;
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
  if (first) params.st = { F: new Uint32Array(N), ph: new Uint32Array(PACE.length), q: new Int32Array(6), v: new Int32Array(6), L: new Int32Array(6), T: new Int32Array(BINS), E: new Int32Array(BINS + 128), M: new Int32Array(BINS), LIT: new Int32Array(64), sum: new Int32Array(5), is: new Int32Array(4), acc: 0, turn: 0, held: 0, round: 0, slack: 256, dim: 256, gx: 0, gy: 0, lamp: 0, sx: 5000, sy: 9000, cx: 8192, cy: 16384 };
  const s = params.st;
  if (first) {
    hand(s, [0, 2, 0, 0.06], 1024);
    for (let k = 0; k < PACE.length; k++) s.ph[k] = rnd32();
    walk(s);
    for (let i = 0; i < 3; i++) aim(s, i), s.q[2 * i] = s.gx * 256, s.q[2 * i + 1] = s.gy * 256;
    for (let i = 0; i < 200; i++) sim(s);
    curve(s);
    for (let i = 0; i < 16; i++) trace(s), frame(s, 1);
    s.F.fill(0);
    for (let i = 0; i < 24; i++) sim(s), curve(s), frame(s, 5), trace(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.held = 34;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    hand(s, kv, 16), sim(s), curve(s), frame(s, 5), trace(s);
  }
}
export function draw(display, params) {
  const { F } = params.st, wash = 14 + ((14 * sway(params.st, 8, 11)) >> 14);
  // three eighths of the light bounces once inside the drop and comes down again on the far side, turned half round and all of the outer kind
  const both = (y) => {
    for (let x = 0, r = (y % 3) * P, o = y * P, m = N - 1 - o; x < P; x++, m--) {
      const v = F[o + x], w = F[m], b = (v >>> 16) + ((((w & 65535) + (w >>> 16)) * 3) >> 3);
      BOTH[r + x] = (v & 65535) + Math.min(65535, b) * 65536;
    }
  };
  both(0), both(1);
  for (let y = 0; y < H + 2; y++) {
    if (y < H) {
      both(y + 2);
      // an LED shares its light with the eight round it, down and then across
      const row = (y % 5) * W, r0 = (y % 3) * P, r1 = ((y + 1) % 3) * P, r2 = ((y + 2) % 3) * P;
      for (let x = 0; x < P; x++) DOWN[x] = ((BOTH[r0 + x] >>> 2) & 0x3fff3fff) + ((BOTH[r1 + x] >>> 1) & 0x7fff7fff) + ((BOTH[r2 + x] >>> 2) & 0x3fff3fff);
      for (let x = 0; x < W; x++) {
        const two = ((DOWN[x] >>> 2) & 0x3fff3fff) + ((DOWN[x + 1] >>> 1) & 0x7fff7fff) + ((DOWN[x + 2] >>> 2) & 0x3fff3fff), b = two >>> 16, n = (two & 65535) + b;
        LIGHT[row + x] = n >> 3, OUTER[row + x] = b >> 5;
      }
    }
    if (y < 2) continue;
    // the rays are a net, and it must not show: what an LED differs from those two away is held back by three sixteenths of their light, so that a ripple goes and a fold stays
    const Y = y - 2, up = (Math.max(0, Y - 2) % 5) * W, at = (Y % 5) * W, low = (Math.min(H - 1, Y + 2) % 5) * W;
    for (let x = 0; x < W; x++) WIDE[x + 2] = LIGHT[up + x] + 2 * LIGHT[at + x] + LIGHT[low + x];
    WIDE[0] = WIDE[1] = WIDE[2], WIDE[W + 2] = WIDE[W + 3] = WIDE[W + 1];
    for (let x = 0; x < W; x++) {
      const a = (WIDE[x] + 2 * WIDE[x + 2] + WIDE[x + 4]) >> 4, t = (a * 3) >> 4, e = LIGHT[at + x] - a, n = a + (e > t ? e - t : e < -t ? e + t : 0);
      if (n < 112) continue;
      const c = TINT[((((OUTER[at + x] * INV[Math.min(2047, LIGHT[at + x] >> 2)]) >> 11) * 3 >> 6) + wash) * 256 + SEEN[Math.min(2047, n >> 2)]];
      display.setPixel(x, Y, c >>> 16, (c >> 8) & 255, c & 255);
    }
  }
}
