// ===== Patternflow pattern =====
// Title:   Detailed Balance
// Family:  exchange
// Idea:    x
// Round:   774
// ===============================
// @matrix 64x128
// @knobs Weigh=0..2, Heat=0..5, Folds=-2..2, Walls=0..1
// Buttons: K1 tap turns the slope over
const W = 64, H = 128, STEP = 16667;
const LOW = [0, 0, -512, 0], HIGH = [512, 1280, 512, 256];
const BLUE = [-256, -40, 256], COLD = [1300, 420, 100, 36, 14, 7], FOLD = [260, 1000, 1950, 3900, 6500], TALL = [9000, 4300, 3300, 2700, 2300];
const RED = [0, 0, 0, 84, 4, 4, 236, 50, 24, 255, 126, 84, 255, 235, 215], COOL = [0, 0, 0, 4, 8, 84, 16, 44, 226, 72, 124, 255, 208, 230, 255];
const { floor, min, max, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (t, at) => { const i = min(t.length - 2, at >> 8); return t[i] + (((t[i + 1] - t[i]) * (at - i * 256)) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); };
export function setup(params) {
  const s = params.st = { sine: new Int32Array(256), odds: new Int32Array(257), heavy: new Int32Array(256), ink: [new Uint8Array(384), new Uint8Array(384)], v: new Uint8Array(W * H), a: new Uint8Array(W * H), b: new Uint8Array(W * H), hill: new Int16Array(33 * 65), k: [0, 0, 0, 0], want: [0, 0, 0, 0], first: 1, us: 0, turn: 0, drift: 0, sway: 0, beat: 0, over: 0, pass: 0, busy: 0, r: floor(Math.random() * 4294967296) | 0 };
  let x = 268435456, y = 0, e = 65535;
  for (let i = 0; i < 256; i++) { s.sine[i] = (y + 8192) >> 14; const u = floor((x * 16772163 - y * 411733) / 16777216); y = floor((y * 16772163 + x * 411733) / 16777216), x = u; }
  for (let i = 0; i < 256; i++) s.odds[i] = e, e = floor(e * 63520 / 65536);
  for (let i = 0; i < 128; i++) for (let z = 0; z < 3; z++) { const j = min(3, i >> 5), f = i - j * 32; s.ink[0][i * 3 + z] = RED[j * 3 + z] + (((RED[j * 3 + 3 + z] - RED[j * 3 + z]) * f) >> 5); s.ink[1][i * 3 + z] = COOL[j * 3 + z] + (((COOL[j * 3 + 3 + z] - COOL[j * 3 + z]) * f) >> 5); }
  for (let i = 0; i < W * H; i++) s.v[i] = i & 255;
  for (let i = W * H - 1; i > 0; i--) { s.r = (imul(s.r, 1664525) + 1013904223) | 0; const j = floor((s.r >>> 16) * (i + 1) / 65536), t = s.v[i]; s.v[i] = s.v[j], s.v[j] = t; }
  for (let i = 0; i < W * H; i++) s.a[i] = max(0, s.v[i] - 128), s.b[i] = max(0, 127 - s.v[i]);
}
function slope(s) {
  const at = s.k[2] + 512, c = wave(s, s.turn + 16384), n = wave(s, s.turn), fold = pick(FOLD, at), tall = pick(TALL, at), px = wave(s, s.sway) >> 10, py = wave(s, s.sway * 3 + 9000) >> 9;
  for (let r = 0; r < 65; r++) { const y = 4 * r - 111 - py; for (let q = 0; q < 33; q++) { const x = 4 * q - 63 - px;
    const u = (x * y * c + ((y * y - x * x) >> 1) * n) >> 14;
    s.hill[r * 33 + q] = (wave(s, ((u * fold) >> 8) + s.drift) * tall) >> 14; } }
}
function trade(s, cold) {
  const { v, hill, heavy, odds } = s, down = s.pass & 1, odd = (s.pass >> 1) & 1, d = down ? W : 1, cut = s.k[3];
  let r = s.r;
  for (let y = down ? odd : 0; y < H - down; y += 1 + down) for (let x = down ? 0 : (odd + y) & 1; x < W - 1 + down; x += 2 - down) {
    const i = y * W + x, p = v[i], q = v[i + d];
    r = (imul(r, 1664525) + 1013904223) | 0;
    if (cut > 24) { const l = 2 * x + y, w0 = floor(l / 28), w1 = floor((l + (down ? 1 : 2)) / 28); if (w0 !== w1 && ((w1 & 1 ? y : 127 - y) < (((cut - 24) * 142) >> 8) ) && (r & 0x3f000) ) continue; }
    const h = (y >> 1) * 33 + (x >> 1), g = (heavy[p] - heavy[q]) * (hill[h + (down ? 33 : 1)] - hill[h]);
    if (g < 0) { const o = floor(-g * cold / 131072); if (o > 255 || (r >>> 16) >= odds[o]) continue; }
    v[i] = q, v[i + d] = p;
  }
  s.r = r, s.pass++;
}
function step(s) {
  let far = 0;
  for (let i = 0; i < 4; i++) { const w = s.want[i] - s.k[i]; if (w) far = 1; s.k[i] += clip(w, -16, 16); }
  s.busy = far ? 40 : max(0, s.busy - 1);
  const be = pick(BLUE, s.k[0]);
  for (let i = 0; i < 256; i++) s.heavy[i] = i > 127 ? (i - 127) * 2 : ((128 - i) * be) >> 7;
  s.beat = (s.beat + 90) & 65535, s.sway = (s.sway + 23) & 65535, s.drift = (s.drift + 19) & 65535;
  s.turn = (s.turn + 60 + max(0, wave(s, s.beat) >> 6) + (s.over ? 1024 : 0)) & 65535; if (s.over) s.over--;
  slope(s);
  const cold = pick(COLD, s.k[1]);
  for (let n = s.busy ? 6 : 3; n > 0; n--) trade(s, cold);
  for (let i = 0; i < W * H; i++) { const q = s.v[i], a = q > 127 ? q - 128 : 0, b = q > 127 ? 0 : 127 - q; s.a[i] += (a - s.a[i] + (a > s.a[i] ? 3 : 0)) >> 2; s.b[i] += (b - s.b[i] + (b > s.b[i] ? 3 : 0)) >> 2; }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.over = 32;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, [R, B] = s.ink;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const a = s.a[i] * 3, b = s.b[i] * 3; display.setPixel(x, y, min(255, R[a] + B[b]), min(255, R[a + 1] + B[b + 1]), min(255, R[a + 2] + B[b + 2])); }
}
