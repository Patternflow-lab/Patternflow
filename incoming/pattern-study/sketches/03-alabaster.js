// Sketch: Alabaster
// Fabric:  stone
// Idea:    A lamp wanders behind a slab of veined stone, and the stone glows only where the lamp is near.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Veins=-1..1, Lamp=0..4, Second=-1..1, Fold=-1..1
//
// Knob 1: Veins. From clear milky stone to stone full of dark veins.
// Knob 2: Lamp. How far behind the stone the lamp stands: close and tight, or far and wide.
// Knob 3: Second. A second, cooler lamp: gone at one end, the only one at the other.
// Knob 4: Fold. How far the stone was folded when it was made.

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
let t = 11;
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const w = 13 + K[1] * 6.5, L = [[31.5 + 15 * Math.sin(t * 0.21), 58 + 34 * Math.sin(t * 0.137 + 1)], [31.5 - 17 * Math.sin(t * 0.17 + 0.6), 66 - 36 * Math.sin(t * 0.113 + 0.7)]];
  const warm = 1 - smooth(0.4, 1, K[2]), cool = smooth(-0.5, 0.5, K[2]), fold = 0.9 + K[3] * 0.8, vein = 0.62 + K[0] * 0.38;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 0.034, Y = y * 0.034;
    const a = noise(X + 3, Y, t * 0.02), b = noise(X + 9, Y + 5, 4 + t * 0.017);
    const u = X + a * fold, v = Y * 0.8 + b * fold;
    const n = noise(u * 1.5, v * 1.5, 2) + 0.5 * noise(u * 3.3, v * 3.3, 7);
    const line = Math.exp(-Math.abs(n) * 7);
    const thick = clamp(0.32 + 0.5 * noise(u * 1.1 + 7, v * 1.1, 3), 0, 1);
    const pass = Math.exp(-thick * 1.3 - line * 2.4 * vein);
    for (let k = 0; k < 2; k++) {
      const q = k ? cool : warm;
      if (q < 0.01) continue;
      const dd = Math.hypot(x - L[k][0], (y - L[k][1]) * 0.8), g = q * pass * (1.9 * Math.exp(-(dd * dd) / (w * w)) + 0.32 * Math.exp(-dd / (w * 1.1)));
      const c = k ? ramp([[0, 0, 0], [0.02, 0.1, 0.22], [0.12, 0.42, 0.62], [0.7, 1.2, 1.3], [1.8, 2.2, 2.2]], g / 1.7) : ramp([[0, 0, 0], [0.3, 0.05, 0.05], [0.95, 0.27, 0.12], [1.8, 0.95, 0.42], [2.8, 2.2, 1.4]], g / 1.7);
      put(y * W + x, c, 1);
    }
  }
  show(d);
}
