// ===== Patternflow pattern =====
// Title:   Twelve Folds
// Family:  paperfold
// Idea:    A strip folded in half twelve times and opened again is a road that passes every LED once and comes back to where it began. Light runs along it, and only the folds decide what that looks like
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 751; the paperfolding curves (C. Davis and D. Knuth, 1970, from memory), two of them back to back
// Round:   751
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Waves=0..4, Tail=-1..1, Light=0..1
// Buttons: K1 tap folds the strip another way
const W = 64, H = 128, N = 8192, PAIR = 0;
const LIGHT = [
  [[0,0,0],[0,6,64],[0,36,196],[0,140,236],[150,226,242],[255,255,250]],
  [[0,0,0],[70,0,6],[196,6,0],[255,70,0],[255,190,90],[255,250,232]],
  [[0,0,0],[0,24,54],[0,84,110],[0,166,140],[150,226,150],[255,255,232]],
  [[0,0,0],[30,0,64],[130,0,130],[244,30,90],[255,170,130],[255,250,240]],
  [[0,0,0],[22,22,28],[72,74,86],[150,152,164],[222,224,232],[255,255,255]],
];
const WAVE = [192, 384, 768, 1900, 5600];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const random = () => Math.floor(Math.random() * 4294967296);
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
export function setup(params) {
  const s = params.st = { at: new Uint16Array(N), strip: new Uint8Array(N >> 1), prof: new Uint8Array(1024), tint: new Int32Array(256), sin: new Int32Array(1024), k: new Int32Array(4), want: new Int32Array(4), first: 1, t: 20000, a: 9000, b: 30000, i: N, x: 0, y: 0, dir: 0, dir0: 0, ox: 0, oy: 0, sig: 0, rnd: random(), gen: 0, wait: 0, lit: -1, tail: -9999, us: 0 };
  for (let i = 0; i < 1024; i++) s.sin[i] = Math.round(Math.sin(i * Math.PI / 512) * 16384);
}
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
function sign(s) {
  const k = s.k[0], m = k < 0 ? (-k * 12 + 128) >> 8 : 0, n = k > 0 ? (k * 12 + 128) >> 8 : 0; let g = 0;
  for (let b = 0; b < 12; b++) { const r = (s.rnd >>> b) & 1, f = (s.rnd >>> 12) & 1; g |= (b < m ? (b & 1) ^ f : b < n ? f : r) << b; }
  return g;
}
function begin(s) { s.sig = sign(s); s.i = 0; s.x = s.y = 0; s.dir = s.dir0 = (s.rnd >>> 13) & 3; s.ox = (s.rnd >>> 15) & 63; s.oy = (s.rnd >>> 21) & 127; s.gen ^= 8192; s.wait = 0; }
function walk(s, n) {
  while (n-- > 0 && s.i < N) {
    const X = s.x + DX[s.dir], Y = s.y + DY[s.dir], k = ((s.x + X + s.y + Y - 1) >> 1) + s.ox, l = ((s.x + X - s.y - Y - 1) >> 1) + s.oy, x = k & 63, y = (l - (k - x)) & 127;
    s.at[y * W + x] = s.i | s.gen; s.x = X; s.y = Y;
    const j = (s.i & 4095) + 1;
    if (j === 4096) s.dir = (s.dir0 + 2) & 3;
    else { const b = 31 - Math.clz32(j & -j); s.dir = (s.dir + ((((j >> (b + 1)) ^ (s.sig >> b)) & 1) ? 1 : 3)) & 3; }
    s.i++;
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.first = 0; s.k.set(s.want); begin(s); walk(s, N); }
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += i ? div(d, 6) || Math.sign(d) : d; }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.us += us; const ms = div(s.us, 1000); s.us -= ms * 1000;
  s.t += ms * 8; s.a += ms * 3; s.b += ms * 5; s.wait += ms;
  if (input && input.btnPressed && input.btnPressed[0]) s.rnd = random(), begin(s);
  else if (sign(s) !== s.sig && s.wait > 250) begin(s);
  else if (s.wait > 20000) s.rnd = random(), begin(s);
  walk(s, ms * 5);
}
export function draw(display, params) {
  const s = params.st, si = (a) => s.sin[(a >> 6) & 1023];
  if (s.k[3] !== s.lit) {
    s.lit = s.k[3]; const l = Math.min(3, s.lit >> 6), f = s.lit - l * 64, g = clip((f - 16) * 8, 0, 256);
    for (let v = 0; v < 256; v++) { const q = v * 5, i = Math.min(4, q >> 8), h = q - i * 256; let c = 0; for (let z = 2; z >= 0; z--) { const one = (p) => (LIGHT[p][i][z] * (256 - h) + LIGHT[p][i + 1][z] * h) >> 8; c = (c << 8) | ((one(l) * (256 - g) + one(l + 1) * g) >> 8); } s.tint[v] = c; }
  }
  if (s.k[2] !== s.tail) {
    s.tail = s.k[2]; const d = s.tail < 0 ? 1000 + ((s.tail * 960) >> 8) : 1000, g = s.tail > 0 ? 1.5 - s.tail / 256 * 1.05 : 1.5 ;
    for (let i = 0; i < 1024; i++) s.prof[i] = i < 20 ? div(i * 255, 20) : Math.round(255 * Math.pow(clip((d - (i - 20)) / d, 0, 1), g));
  }
  const kw = s.k[1], wi = Math.min(3, kw >> 8), wf = kw - wi * 256, w = (WAVE[wi] * (256 - wf) + WAVE[wi + 1] * wf) >> 8, amp = clip(w * 60, 20000, 50000);
  for (let i = 0; i < 4096; i++) { const u = i << 4; const ph = s.t - ((w * (u - 32768)) >> 8) + ((si(2 * u + s.a) * (amp >> 6)) >> 8) + ((si(5 * u - s.b) * (amp >> 8)) >> 8); s.strip[i] = s.prof[(ph >> 6) & 1023]; }
  for (let p = 0; p < N; p++) {
    const v = s.at[p], i = v & 8191; let b = s.strip[i >> 1];
    if (s.i < N && (v & 8192) === s.gen && s.i - i < 510) b = Math.max(b, 255 - ((s.i - i) >> 1));
    const c = s.tint[b]; display.setPixel(p & 63, p >> 6, c & 255, (c >> 8) & 255, c >> 16);
  }
}
