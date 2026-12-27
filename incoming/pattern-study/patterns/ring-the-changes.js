// ===== Patternflow pattern =====
// Title:   Ring the Changes
// Family:  splitshadow
// Fabric:  coins
// Idea:    A fat ring lies flat on the back of a white screen, and its shadow is ink. It is flicked up toward the three lamps behind it, and the one dark shadow bursts into three in clear colours that cross into three more. It comes down on its rim, rolls round and round it like a dropped coin, faster and lower, and the colours are drawn back in until it claps flat and is ink again. Then the small one goes up.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Euler's disc, the coin that rings faster and faster until it stops dead, after Moffatt, 2000, seen only by its shadows. A ring lit from a point throws an ellipse, so each shadow is worked out whole and not a point at a time. Pattern round 733
// Round:   733
// ===============================
// @matrix 64x128
// @knobs Split=-1..1, Rings=1..6, Hole=-1..1, Colour=0..1
// Buttons: K1 tap flicks every ring up at once. For a second and a half after that it does nothing.
// Knob 1: Split. At one end the three lamps stand close together and a ring in the air has one dark shadow with a thin edge of colour. Turned up they move apart and pull it into three.
// Knob 2: Rings. How many there are, from one as wide as the panel to six.
// Knob 3: Hole. A solid coin at one end, a thin hoop at the other.
// Knob 4: Colour. The lamps change, and the screen and all seven colours of shadow with them.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 8333, MOST = 6, FAR = 6400, FLAT = 384; // a tick is in microseconds, 120 a second; rings at most; how far behind the screen the lamps are, 64ths of an LED; and how nearly edge on to a lamp a ring may be
const LAY = [ // where each ring lies and how wide it is from the middle, in LEDs, for one ring and up to six
  [32, 62, 34],
  [25, 38, 35, 46, 103, 21],
  [21, 30, 31, 49, 75, 18, 20, 106, 23],
  [20, 25, 26, 50, 55, 16, 17, 78, 18, 45, 106, 22],
  [20, 22, 22, 50, 45, 16, 17, 67, 17, 47, 85, 18, 18, 109, 19],
  [20, 20, 21, 49, 38, 16, 16, 59, 16, 46, 74, 17, 18, 94, 17, 47, 111, 17],
];
const SETS = [ // the three lamps, and the ink where none of them reaches
  [0xf54600, 0x009655, 0x001987, 0x0a0420],
  [0xa90007, 0x04bf00, 0x460064, 0x0a0420],
  [0xac2a01, 0x0d6e00, 0x0003dd, 0x0a0420],
];
const LOW = [-256, 256, -256, 0], HIGH = [256, 1536, 256, 256]; // where the knobs begin and end, 256ths
const SOFT = [-3, 1, -1, 3]; // the lamps are not points, so the edge of a shadow is four edges, one for each quarter of a row
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const low = (v, n) => Math.floor(v / 2 ** n); // a shift of a number too long for one
const over = (a, b) => Math.trunc(a / b);
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const SIN = new Int16Array(1025), ARC = new Int16Array(1026); // Q14: Bhaskara's rational sine, and how wide a circle is so far from its middle
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
for (let i = 0; i <= 1024; i++) ARC[i] = root((1048576 - i * i) * 256);
const sine = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); }; // 65536 to a turn
const newState = () => ({ acc: 0, first: 1, seed: 0, count: 0, rest: 0, lamp: 0, tone: -1, k: ints(4), want: ints(4), x: ints(MOST), y: ints(MOST), dx: ints(MOST), dy: ints(MOST), r: ints(MOST), z: ints(MOST), z0: ints(MOST), top: ints(MOST), tilt: ints(MOST), tilt0: ints(MOST), tilt1: ints(MOST), land: ints(MOST), turn: ints(MOST), way: ints(MOST), mode: ints(MOST), t: ints(MOST), air: ints(MOST), roll: ints(MOST), lie: ints(MOST), light: ints(4) });

const many = (s) => clip((s.k[1] + 128) >> 8, 1, MOST);
function flick(s, i, hard) { // up it goes and over, to come down on its rim
  const h = hash(s.seed + s.count++), g = hash(s.seed + s.count++), n = many(s);
  if (!s.tilt[i]) s.turn[i] = h & 65535;
  s.z0[i] = s.z[i], s.tilt0[i] = s.tilt[i] & 32767, s.land[i] = 6300 + ((h >>> 16) & 2047), s.tilt1[i] = (s.k[2] > 128 ? (s.tilt0[i] < 16384 ? 0 : 32768) : s.tilt0[i] < 20000 ? 32768 : 65536) + s.land[i]; // a thin hoop does not turn over, or its edges going by would flash
  s.top[i] = hard ? 2800 - (s.z[i] >> 1) : 1350 + (g & 511), s.air[i] = hard ? 190 + (g & 15) : 146 + ((g >>> 9) & 31);
  s.dx[i] = (((g >>> 14) & 511) - 256) * 12, s.dy[i] = (((g >>> 23) & 511) - 256) * 12;
  s.way[i] = h >>> 31 ? 1 : -1, s.roll[i] = 260 + ((h >>> 27) & 15) * 5, s.lie[i] = 24 + ((g >>> 4) & 31) + n * 14, s.mode[i] = 0, s.t[i] = 0;
}
function step(s) {
  const { k, x, y, r, z, tilt, turn, mode, t } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 4 || (d > 0 ? 1 : 0); }
  s.rest -= s.rest > 0 ? 1 : 0, s.lamp = (s.lamp + 26) & 65535;
  const n = many(s), lay = LAY[n - 1];
  let up = n > 4 ? -1 : 0; // how many are in the air: one at a time, or two when there are five or six
  for (let i = 0; i < MOST; i++) up += r[i] && !mode[i] ? 1 : 0;
  for (let i = 0; i < MOST; i++) {
    const to = i < n ? lay[i * 3 + 2] * 1024 : 0;
    if (!r[i] && !to) continue;
    if (!r[i]) x[i] = lay[i * 3] << 10, y[i] = lay[i * 3 + 1] << 10, z[i] = 0, tilt[i] = 0, mode[i] = 2, t[i] = 0, s.lie[i] = 1; // one more swells up out of nothing
    r[i] += clip(to - r[i], -200, 200);
    if (i < n) x[i] += ((lay[i * 3] << 10) + s.dx[i] - x[i]) >> (mode[i] ? 6 : 5), y[i] += ((lay[i * 3 + 1] << 10) + s.dy[i] - y[i]) >> (mode[i] ? 6 : 5);
    const R = r[i] >> 4;
    t[i]++;
    if (mode[i] === 0) {
      const f = Math.floor((t[i] * 4096) / s.air[i]);
      if (t[i] >= s.air[i]) mode[i] = 1, t[i] = 0, tilt[i] = s.land[i], z[i] = (R * sine(tilt[i])) >> 14;
      else tilt[i] = s.tilt0[i] + (((s.tilt1[i] - s.tilt0[i]) * f) >> 12), z[i] = s.z0[i] + (((((R * sine(s.land[i])) >> 14) - s.z0[i]) * f) >> 12) + ((s.top[i] * ((f * (4096 - f)) >> 12)) >> 10);
    } else if (mode[i] === 1) {
      const q = t[i] < s.roll[i] ? root(Math.floor(((s.roll[i] - t[i]) * 65536) / s.roll[i])) : 0; // how far over it still leans, 256ths of what it came down at
      tilt[i] = (s.land[i] * q) >> 8, z[i] = (R * sine(tilt[i])) >> 14;
      if (q < 4) mode[i] = 2, t[i] = 0, tilt[i] = 0, z[i] = 0;
      else turn[i] = (turn[i] + s.way[i] * Math.min(1150, Math.floor(116480 / root(q << 8)))) & 65535;
    } else if (t[i] >= s.lie[i] && up < 1) flick(s, i, 0), up++;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // the first lies flat and goes up at once, and the others are still rolling
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.lamp = hash(s.seed + s.count++) & 65535;
    const n = many(s), lay = LAY[n - 1];
    for (let i = 0; i < n; i++) s.x[i] = lay[i * 3] << 10, s.y[i] = lay[i * 3 + 1] << 10, s.r[i] = lay[i * 3 + 2] << 10, s.mode[i] = i ? 1 : 2, s.lie[i] = i ? 40 : 8, s.land[i] = 7000, s.way[i] = i & 1 ? 1 : -1, s.roll[i] = 330, s.t[i] = i * 40, s.turn[i] = (s.lamp + i * 23000) & 65535;
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) { s.rest = 190; for (let i = 0; i < MOST; i++) if (s.r[i]) flick(s, i, 1); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const EDGES = MOST * 3 * 2, on = ints(EDGES), ey = ints(EDGES), ex = ints(EDGES), lean = ints(EDGES), wide = ints(EDGES * 4), tall = ints(EDGES * 4), inv = ints(EDGES * 4), from = ints(EDGES), till = ints(EDGES); // each ring's shadow from each lamp is an outer ellipse and an inner one: where its middle is, how far it leans, and four times over, how wide and how tall it is, 64ths of an LED
const sum = [ints(W + 2), ints(W + 2), ints(W + 2)]; // a row of LEDs under each lamp: how much more of each is in shadow than of the one before, 256ths
const dark = ints(3);
function ellipse(e, rr, R, wx, wy, wz, gx, gy, m, sx, sy, soft) { // the cone from a lamp through a ring, cut by the screen: a x^2 + 2b xy + c y^2 + 2p x + 2q y = u
  const far = wx * wx + wy * wy + wz * wz - rr * rr; // Q12
  const a = 65536 + low(2 * gx * wx, 10) + low(low(gx * gx, 12) * far, 24), b = low(gy * wx + gx * wy, 10) + low(low(gx * gy, 12) * far, 24), c = 65536 + low(2 * gy * wy, 10) + low(low(gy * gy, 12) * far, 24); // Q16
  const rm = low(rr * rr * m, 14), p = low(rm * gx, 20), q = low(rm * gy, 20), u = low(rm * m, 14), det = low(a * c - b * b, 16); // Q12, and Q16
  on[e] = 0;
  if (a <= 0 || det <= 0) return;
  const x = over(b * q - c * p, det), y = over(b * p - a * q, det), v = u - low(p * x + q * y, 12); // Q12
  if (v <= 0) return;
  const w = root(over(v * 65536, a)), h = root(low(v * over(a * 65536, det), 16)); // Q6
  on[e] = 1, ex[e] = sx + (x >> 6), ey[e] = sy + (y >> 6), lean[e] = over(b * 4096, a), from[e] = 128, till[e] = 0;
  for (let j = 0; j < 4; j++) {
    const d = (soft * SOFT[j]) >> 3, o = e * 4 + j;
    tall[o] = h + (R ? d : -d), wide[o] = w + (R ? d : -d), inv[o] = tall[o] > 0 && wide[o] > 0 ? Math.floor(4194304 / tall[o]) : 0;
  }
  from[e] = clip((ey[e] - h - soft) >> 6, 0, H), till[e] = clip((ey[e] + h + soft) >> 6, -1, H - 1);
}
export function draw(display, params) {
  const s = params.st, { k, light } = s;
  if (s.tone !== k[3]) { s.tone = k[3]; const t = Math.min(511, k[3] * 2); for (let i = 0; i < 4; i++) light[i] = blend(SETS[t >> 8][i], SETS[(t >> 8) + 1][i], t & 255); }
  const apart = k[0] < 0 ? mix(448, 2304, 256 + k[0]) : mix(2304, 4480, k[0]), hole = k[2] < 0 ? mix(0, 133, 256 + k[2]) : mix(133, 205, k[2]);
  const lx = [], ly = [];
  for (let l = 0; l < 3; l++) lx[l] = 2048 + ((apart * sine(s.lamp + l * 21845 + 16384)) >> 14), ly[l] = 4096 + ((((apart * 5) >> 2) * sine(s.lamp + l * 21845)) >> 14);
  for (let i = 0; i < MOST; i++) for (let l = 0; l < 3; l++) {
    const e = (i * 3 + l) * 2, R = s.r[i] >> 4;
    on[e] = on[e + 1] = 0;
    if (R < 64) continue;
    const cx = s.x[i] >> 4, cy = s.y[i] >> 4, cz = s.z[i], st = sine(s.tilt[i]), wx = cx - lx[l], wy = cy - ly[l], wz = cz - FAR;
    let nx = (st * sine(s.turn[i] + 16384)) >> 14, ny = (st * sine(s.turn[i])) >> 14, K = -((nx * wx + ny * wy + sine(s.tilt[i] + 16384) * wz) >> 14); // which way it faces, and how squarely the lamp sees it
    if (K < 0) K = -K, nx = -nx, ny = -ny;
    K = Math.max(K, FLAT);
    const gx = over(nx * 4096, K), gy = over(ny * 4096, K), m = Math.floor((FAR * 16384) / (FAR - cz)), soft = (cz * 9) >> 8; // Q20 and Q14
    const sx = lx[l] + low(wx * m, 14), sy = ly[l] + low(wy * m, 14), inner = Math.min((R * (i & 1 ? hole - ((hole * (256 - hole) * 180) >> 16) : hole)) >> 8, R - 170); // every other ring has a smaller hole
    ellipse(e, R, 1, wx, wy, wz, gx, gy, m, sx, sy, soft);
    if (inner > 40) ellipse(e + 1, inner, 0, wx, wy, wz, gx, gy, m, sx, sy, soft);
  }
  const [A, B, C, ink] = light, ar = A & 0xff00ff, ag = (A >> 8) & 255, br = B & 0xff00ff, bg = (B >> 8) & 255, cr = C & 0xff00ff, cg = (C >> 8) & 255, ir = (ink & 0xff00ff) * 256, ig = ((ink >> 8) & 255) * 256;
  for (let y = 0; y < H; y++) {
    for (let e = 0; e < EDGES; e++) if (on[e] && y >= from[e] && y <= till[e]) {
      const add = sum[(e >> 1) % 3], g = e & 1 ? -1 : 1;
      for (let j = 0; j < 4; j++) {
        const o = e * 4 + j, dy = y * 64 + 8 + j * 16 - ey[e], up = Math.abs(dy);
        if (up >= tall[o] || !inv[o]) continue;
        const q = up * inv[o], i = q >> 12, h = (wide[o] * (ARC[i] + (((ARC[i + 1] - ARC[i]) * ((q >> 4) & 255)) >> 8))) >> 14, mid = ex[e] - ((lean[e] * dy) >> 12);
        const a = clip(mid - h, 0, W * 64), b = clip(mid + h, 0, W * 64);
        add[a >> 6] += g * (64 - (a & 63)), add[(a >> 6) + 1] += g * (a & 63), add[b >> 6] -= g * (64 - (b & 63)), add[(b >> 6) + 1] -= g * (b & 63);
      }
    }
    dark.fill(0);
    for (let q = 0; q < W; q++) {
      let rb = ir, g = ig;
      for (let l = 0; l < 3; l++) {
        dark[l] += sum[l][q];
        const v = clip(256 - dark[l], 0, 256), dx = q - (lx[l] >> 6), dy = (y & 124) - (ly[l] >> 6), f = (Math.max(150, 256 - ((dx * dx * 460 + dy * dy * 220) >> 16)) * v) >> 8; // a lamp lights the screen less the farther off it stands
        rb += (l === 0 ? ar : l === 1 ? br : cr) * f, g += (l === 0 ? ag : l === 1 ? bg : cg) * f;
      }
      display.setPixel(q, y, (rb >>> 24) & 255, g >> 8, (rb >>> 8) & 255);
    }
    for (let l = 0; l < 3; l++) sum[l].fill(0);
  }
}
