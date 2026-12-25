// Sketch: Low Lamp
// Fabric:  relief
// Idea:    A small lamp is carried low over a dark carved surface, and only the slopes that face it are seen.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Carving=-1..1, Height=0..4, Path=-1..1, Rise=-1..1
//
// Knob 1: Carving. From broad dunes to close-set grooves.
// Knob 2: Height. How high the lamp is carried: skimming and small, or high and wide.
// Knob 3: Path. Where the lamp is carried.
// Knob 4: Rise. How deep the carving is.

const W = 64, H = 128, N = W * H;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
const clear = () => { R.fill(0); G.fill(0); B.fill(0); };
const put = (p, c, a) => { R[p] += c[0] * a; G[p] += c[1] * a; B[p] += c[2] * a; };
// a soft round light of radius r
function spot(x, y, r, c, a) {
  const e = r * 2.2, k = 1 / (r * r);
  for (let j = Math.max(0, Math.ceil(y - e)); j <= Math.min(H - 1, y + e); j++)
    for (let i = Math.max(0, Math.ceil(x - e)); i <= Math.min(W - 1, x + e); i++) put(j * W + i, c, a * Math.exp(-((i - x) ** 2 + (j - y) ** 2) * k));
}
function show(d) {
  for (let p = 0; p < N; p++) {
    const r = 255 * (1 - Math.exp(-R[p])), g = 255 * (1 - Math.exp(-G[p])), b = 255 * (1 - Math.exp(-B[p]));
    if (Math.max(r, g, b) > 14) d.setPixel(p % W, (p / W) | 0, r | 0, g | 0, b | 0);
  }
}
const ramp = (S, t) => { const u = clamp(t, 0, 0.9999) * (S.length - 1), i = u | 0, f = u - i; return [0, 1, 2].map((k) => mix(S[i][k], S[i + 1][k], f)); };
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  const at = (k) => mix(mix(hash(X, Y, Z + k), hash(X + 1, Y, Z + k), u), mix(hash(X, Y + 1, Z + k), hash(X + 1, Y + 1, Z + k), u), v);
  return mix(at(0), at(1), w) * 2 - 1;
}
let K = [0, 2, 0, 0.06];
export function setup() {}
let t = 6;
const Z = new Float32Array((W + 2) * (H + 2));
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const f = 5.2 + K[0] * 3, hgt = 6 + K[1] * 4, L = [31.5 + 24 * Math.sin(t * 0.33 + K[2] * 1.4), 63.5 + 46 * Math.sin(t * 0.21 + K[2] * 2.2 + 0.7)], deep = 2.7 * (1 + K[3] * 0.65) * 4 / (f + 1);
  for (let y = 0; y < H + 2; y++) for (let x = 0; x < W + 2; x++) { const X = x * 0.026, Y = y * 0.02, q = noise(X, Y, t * 0.018) + 0.3 * noise(X * 2.1 + 4, Y * 2.1, 3 + t * 0.02) + x * 0.012; Z[y * (W + 2) + x] = Math.sin(q * f * 2.2 + Y * 2) * deep; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y + 1) * (W + 2) + x + 1, gx = (Z[p + 1] - Z[p - 1]) / 2, gy = (Z[p + W + 2] - Z[p - W - 2]) / 2, k = 1 / Math.sqrt(1 + gx * gx + gy * gy);
    const lx = L[0] - x, ly = L[1] - y, lz = hgt - Z[p] * 0.5, q = Math.sqrt(lx * lx + ly * ly + lz * lz), dot = Math.max(0, (-gx * lx - gy * ly + lz) * k / q), fall = Math.exp(-q * q / ((26 + K[1] * 8) ** 2));
    const b = Math.pow(dot, 2.2) * fall * 1.05, back = Math.max(0, (gx * lx + gy * ly) * k / q) * fall * 0.7;
    put(y * W + x, ramp([[0, 0, 0], [0.02, 0.14, 0.08], [0.12, 0.5, 0.24], [0.75, 1.15, 0.5], [2.4, 2.3, 1.3]], b), 1);
    put(y * W + x, [0.05, 0.16, 0.34], back);
  }
  show(d);
}
