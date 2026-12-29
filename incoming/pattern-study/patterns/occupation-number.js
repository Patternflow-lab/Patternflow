// ===== Patternflow pattern =====
// Title:   Occupation Number
// Family:  halvings
// Idea:    8192 lights, one for every LED, cut in half thirteen times over, and every half turns by the same angle as the one before it. Draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original
// Round:   787
// ===============================
// @matrix 64x128
// @knobs Gather=0..1, Width=0..2, Whole=0..1, Apart=0.06..1
// Buttons: K4 tap
const W = 64, H = 128, BW = 66, LEVELS = 13;
const REST = 450, IN = 3400, BURN = 650, OUT = 3400, ROUND = REST + IN + BURN + OUT;
const LONG = [8192, 4096, 4096, 2048, 2048, 1024, 1024, 512, 512, 256, 256, 128, 128]; // half of each halving, 256 to an LED, down and across in turn
const DRAWN = [0, 0, 0, 0, 64, 128, 192, 256, 256, 256, 256, 256, 256];
const CODES = ['++0+-+00+++0+','+++-+0+---++-','+-+000+-0-0+0','+-+---+-0--+-','+0+--+00--+-+','++0--00--++-0','++0-++--+++--','0-++-+--00-++','++00+--+++0-0','0-0+---++-+-0','00-++00-++-+0','++--+--++-0--','0+++-+-+---0-','+0-0--++-+-+0','0+-++-++-0-0+','0-+--0000+-+0'];
const STOPS = [[0, 0, 0, 0], [256, 34, 0, 92], [512, 110, 0, 150], [1024, 235, 40, 120], [2048, 255, 170, 50], [4096, 255, 240, 170], [8192, 255, 255, 255]];
const { min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
function deal(s, n) { const c = CODES[roll(s, CODES.length)], m = roll(s, 2) ? 1 : -1; for (let i = 0; i < LEVELS; i++) s.code[(n & 7) * LEVELS + i] = (c[i] === '+' ? m : c[i] === '-' ? -m : 0); s.ox[n & 7] = (roll(s, 2) ? 1 : -1) * (600 + roll(s, 2200)), s.oy[n & 7] = (roll(s, 2) ? 1 : -1) * (2000 + roll(s, 5500)), s.dealt = n; }
export function setup(params) {
  const s = params.st = { k: [0, 512, 0, 15], sin: new Int32Array(1025), code: new Int32Array(8 * LEVELS), buf: new Uint16Array(BW * 130), tone: new Uint8Array(512 * 3), vx: new Int32Array(LEVELS), vy: new Int32Array(LEVELS), a: new Int32Array(128), f: new Int32Array(64), ox: new Int32Array(8), oy: new Int32Array(8), clock: 0, part: 0, dealt: -1, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i <= 1024; i++) s.sin[i] = Math.round(16384 * Math.sin(i * Math.PI / 512));
  for (let i = 0; i < 512; i++) { const d = i < 256 ? i * 8 : (i - 256) * 64; let j = 0; while (j < STOPS.length - 2 && d > STOPS[j + 1][0]) j++; const a = STOPS[j], b = STOPS[j + 1], f = clip(div((d - a[0]) * 256, b[0] - a[0]), 0, 256); for (let z = 0; z < 3; z++) s.tone[i * 3 + z] = a[z + 1] + (((b[z + 1] - a[z + 1]) * f) >> 8); }
  for (let n = 0; n < 5; n++) deal(s, n);
  s.clock = 3 * ROUND + REST - 200;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], lo = [0, 0, 0, 15], hi = [256, 512, 256, 256];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), lo[i], hi[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000); s.part -= ms * 1000, s.clock += ms;
  if (input && input.btnPressed && input.btnPressed[3]) s.clock = (div(s.clock, ROUND) + 1) * ROUND + REST + IN;
  while (s.dealt < div(s.clock, ROUND) + 1) deal(s, s.dealt + 1);
}
const turned = (t) => { // how far a halving has turned, 65536 to a whole turn
  if (t < REST) return 0; t -= REST;
  if (t < IN) { const u = 4096 - div(t * 4096, IN); return 16384 - ((((u * u) >> 12) * 16384) >> 12); } t -= IN;
  if (t < BURN) return 16384; t -= BURN;
  const u = div(t * 4096, OUT); return 16384 + ((((u * u) >> 12) * 16384) >> 12);
};
function vectors(s, t, from, to) {
  const n = div(t, ROUND), a = turned(t - n * ROUND), { k, code, sin } = s, cut = min(3328 - k[2] * 10, 1792 + k[1] * 3);
  let sum = 0;
  for (let i = 0; i < to; i++) {
    sum += code[(n & 7) * LEVELS + i] * clip(cut - i * 256, 0, 256);
    if (i < from) continue;
    const th = (((a * sum) >> 8) + (i & 1 ? 0 : 16384)) & 65535, r = ((LONG[i] * (256 - ((DRAWN[i] * k[0]) >> 8))) >> 8) * (i & 1 ? k[1] : 512) >> 9;
    const w = (q) => { const j = q >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (q & 63)) >> 6); };
    s.vx[i] = (r * w((th + 16384) & 65535) + 8192) >> 14, s.vy[i] = (r * w(th) + 8192) >> 14;
  }
}
export function draw(display, params) {
  const s = params.st, { k, vx, vy, a, f, buf, tone } = s, lag = ((k[3] - 15) * 2100) >> 8;
  buf.fill(0);
  vectors(s, s.clock, 0, 2);
  const n0 = div(s.clock, ROUND), si = s.sin[turned(s.clock - n0 * ROUND) >> 6], ox = (s.ox[n0 & 7] * si) >> 14, oy = (s.oy[n0 & 7] * si) >> 14, x0 = vx[0], y0 = vy[0], x1 = vx[1], y1 = vy[1];
  for (let q = 0; q < 4; q++) {
    vectors(s, s.clock - q * lag, 2, LEVELS);
    a[0] = 8192 + 128 + ox + (q & 2 ? x0 : -x0) + (q & 1 ? x1 : -x1), a[1] = 16384 + 128 + oy + (q & 2 ? y0 : -y0) + (q & 1 ? y1 : -y1), f[0] = f[1] = 0;
    for (let i = 2, n = 2; i < 8; i++, n *= 2) for (let j = 0; j < n; j += 2) { const x = a[j], y = a[j + 1]; a[j] = x - vx[i], a[j + 1] = y - vy[i], a[j + n] = x + vx[i], a[j + n + 1] = y + vy[i]; }
    for (let i = 8, n = 2; i < 13; i++, n *= 2) for (let j = 0; j < n; j += 2) { const x = f[j], y = f[j + 1]; f[j] = x - vx[i], f[j + 1] = y - vy[i], f[j + n] = x + vx[i], f[j + n + 1] = y + vy[i]; }
    for (let i = 0; i < 128; i += 2) for (let j = 0; j < 64; j += 2) {
      const x = a[i] + f[j], y = a[i + 1] + f[j + 1], u = x >> 8, v = y >> 8;
      if (u < 0 || u > 64 || v < 0 || v > 128) continue;
      const fx = (x & 255) >> 3, fy = (y & 255) >> 3, o = v * BW + u;
      buf[o] = min(65535, buf[o] + (32 - fx) * (32 - fy)), buf[o + 1] = min(65535, buf[o + 1] + fx * (32 - fy)), buf[o + BW] = min(65535, buf[o + BW] + (32 - fx) * fy), buf[o + BW + 1] = min(65535, buf[o + BW + 1] + fx * fy);
    }
  }
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const d = buf[(v + 1) * BW + u + 1] >> 2, i = (d < 2048 ? d >> 3 : 256 + min(255, d >> 6)) * 3; display.setPixel(u, v, tone[i], tone[i + 1], tone[i + 2]); }
}
