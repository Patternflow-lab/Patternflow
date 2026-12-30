// ===== Patternflow pattern =====
// Title:   Period Two
// Family:  coupledmap
// Idea:    sketch
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sketch
// Round:   796
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Reach=0..4, Scissor=-1..1, Calm=0..1
// Buttons: K4 tap makes a patch miss a beat
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const AHEAD = 4, BEAT = 480;
const INK = [[0, 52, 44], [20, 84, 50], [96, 112, 30], [232, 148, 48], [255, 236, 196]];
const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; };
export function setup(params) {
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), did: new Int32Array(4).fill(999999), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, beat: 0, wait: 3, half: false, rest: 999, mu: 0, mv: 0, wu: 0, wv: 0,
    base: new Int8Array(N), cur: new Int8Array(N), y: new Int8Array(N), f: new Int8Array(256), off1: new Int32Array(192), off2: new Int32Array(256), sum: new Int32Array(W), tone: new Uint32Array(256) };
  for (let i = 0; i < 256; i++) { const u = min(1023, i * 4 + 2), a = u >> 8; for (let z = 0; z < 3; z++) s.tone[i] |= (INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z); }
  for (let p = 0; p < N; p++) s.base[p] = deal(s, 255) - 127;
  tune(s);
  for (let i = 0; i < 24; i++) step(s, s.base, s.base);
  for (let i = 0; i < 5; i++) miss(s);
  for (let i = 0; i < 6; i++) step(s, s.base, s.base);
  ahead(s);
}
function tune(s) {
  const { k } = s, a = 4096 - ((k[3] * 1500) >> 8), e = 116; // e of 256
  for (let i = 0; i < 256; i++) { const x = i - 128; s.f[i] = max(-127, 127 - ((Math.trunc((a * x * x) / 127)) >> 11)); }
  s.wu = (e * (256 + k[0])) >> 9, s.wv = (e * (256 - k[0])) >> 9;
  s.m = clip(Math.floor(2 * Math.pow(2.83, k[1] / 256) + 0.5), 2, 63);
  const s1 = k[2] > 0 ? k[2] >> 1 : k[2], s2 = k[2] > 0 ? -k[2] : -(k[2] >> 1);
  for (let i = 0; i < 192; i++) s.off1[i] = (((i - 64 - 32) * s1 + 128) >> 8) * W;
  for (let i = 0; i < 256; i++) s.off2[i] = ((i - 64 - 64) * s2 + 128) >> 8;
}
function step(s, src, dst) {
  const { y, f, off1, off2, sum, m, wu, wv } = s, n = 2 * m + 1, rec = Math.trunc(65536 / n);
  for (let p = 0; p < N; p++) y[p] = f[src[p] + 128];
  for (let r = 0; r < N; r += W) {
    let u = 0;
    for (let x = -m; x < m; x++) u += y[((r + off1[x + 64]) & 8128) + (x & 63)];
    for (let x = 0; x < W; x++) {
      u += y[((r + off1[x + m + 64]) & 8128) + ((x + m) & 63)];
      dst[((r + off1[x + 64]) & 8128) + x] = (u * rec + 32768) >> 16;
      u -= y[((r + off1[x - m + 64]) & 8128) + ((x - m) & 63)];
    }
  }
  sum.fill(0);
  for (let q = -m; q < m; q++) { const o = off2[q + 64], b = (q & 127) * W; for (let c = 0; c < W; c++) sum[c] += y[b + ((c + o) & 63)]; }
  for (let q = 0; q < H; q++) {
    const oi = off2[q + m + 64], bi = ((q + m) & 127) * W, oo = off2[q - m + 64], bo = ((q - m) & 127) * W, o = off2[q + 64], b = q * W;
    for (let c = 0; c < W; c++) {
      const v = sum[c] += y[bi + ((c + oi) & 63)], p = b + ((c + o) & 63), t = y[p];
      dst[p] = t + ((wu * (dst[p] - t) * 256 + wv * (((v * rec) >> 8) - t * 256) + 32768) >> 16);
      sum[c] = v - y[bo + ((c + oo) & 63)];
    }
  }
}
function ahead(s) { s.cur.set(s.base); for (let i = 0; i < AHEAD; i++) step(s, s.cur, s.cur); }
function miss(s, big) {
  const { cur, base, f, off1, off2 } = s;
  let high = 0; for (let p = 0; p < N; p++) if (base[p] > 63) high++;
  const more = high > N / 2; let x = 0, y = 0;
  for (let i = 0; i < 8; i++) { x = deal(s, W), y = deal(s, H); if ((base[y * W + x] > 63) === more) break; }
  const w = big ? 14 + deal(s, 8) : 7 + deal(s, 16), h = big ? 26 + deal(s, 16) : 10 + deal(s, 28), c1 = y - (off1[x + 64] >> 6), c2 = x - off2[y + 64];
  for (let q = 0; q < H; q++) for (let c = 0; c < W; c++) {
    const d1 = ((q - (off1[c + 64] >> 6) - c1 + 64) & 127) - 64, d2 = ((c - off2[q + 64] - c2 + 32) & 63) - 32;
    if (d1 >= -h && d1 <= h && d2 >= -w && d2 <= w) { const p = q * W + c; base[p] = f[base[p] + 128], cur[p] = f[cur[p] + 128]; }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, did } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  let moved = false;
  for (let i = 0; i < 4; i++) { k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]); if (k[i] !== did[i]) did[i] = k[i], moved = true; }
  if (moved) tune(s);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = Math.trunc(s.part / 15625);
  s.part -= t * 15625, s.beat += t, s.rest = min(999, s.rest + t);
  if (input && input.btnPressed && input.btnPressed[3] && s.rest > 256) s.rest = 0, miss(s, true);
  if (s.half && s.beat >= BEAT / 2) { s.half = false; if (--s.wait <= 0) s.wait = 3 + deal(s, 4), miss(s); }
  const beat = s.beat >= BEAT;
  if (beat) s.beat -= BEAT, s.half = true, step(s, s.base, s.base);
  if (moved) ahead(s); else if (beat) step(s, s.cur, s.cur);
}
export function draw(display, params) {
  if (!params.st) setup(params);
  const { cur, tone } = params.st;
  for (let p = 0; p < N; p++) { const c = tone[cur[p] + 128]; display.setPixel(p & 63, p >> 6, c & 255, (c >> 8) & 255, (c >> 16) & 255); }
}
