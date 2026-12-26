// Sketch: Hanging Light
// Fabric:  curtain
// Idea:    Two curtains of light hang one behind the other, bright along the hem and gone at the top, and their folds slide along them.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Fold=-1..1, Rays=0..4, Hang=-1..1, Hue=-1..1
//
// Knob 1: Fold. How deep the folds are; at 1 they close into coils.
// Knob 2: Rays. Nothing yet.
// Knob 3: Hang. Nothing yet.
// Knob 4: Hue. Nothing yet.
const W = 64, H = 128, N = W * H;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
const clear = () => { R.fill(0); G.fill(0); B.fill(0); };
const put = (p, c, a) => { R[p] += c[0] * a; G[p] += c[1] * a; B[p] += c[2] * a; };
function show(d) {
  for (let p = 0; p < N; p++) {
    const r = 255 * (1 - Math.exp(-R[p])), g = 255 * (1 - Math.exp(-G[p])), b = 255 * (1 - Math.exp(-B[p]));
    if (Math.max(r, g, b) > 14) d.setPixel(p % W, (p / W) | 0, r | 0, g | 0, b | 0);
  }
}
const hex = (S) => S.map((h) => [16, 8, 0].map((s) => -Math.log(1 - Math.min(250, (h >> s) & 255) / 255)));
const ramp = (S, t) => { const u = clamp(t, 0, 0.9999) * (S.length - 1), i = u | 0, f = u - i; return [0, 1, 2].map((k) => mix(S[i][k], S[i + 1][k], f)); };
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  const at = (k) => mix(mix(hash(X, Y, Z + k), hash(X + 1, Y, Z + k), u), mix(hash(X, Y + 1, Z + k), hash(X + 1, Y + 1, Z + k), u), v);
  return mix(at(0), at(1), w) * 2 - 1;
}
let K = [0, 2, 0, 0.06], t = 0;
export function setup() {}
export function update(dt, input) { K = input.knobValues; t += dt; }
const lo = [0.5, 1.3, 0.95], hi = [0.75, 0.16, 0.95];
export function draw(d) {
  clear(); const n = 640, T = t * 0.2;
  for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) {
    const s = i / n * 7 + c * 11, q = i / n * 7;
    const X = 32 + (q - 3.5) * 15 + (15 + 6 * K[0]) * Math.sin(s * 1.5 + T) + 6 * Math.sin(s * 2.9 - T * 1.3), Z = 0.5 + 0.3 * Math.sin(s * 1.5 + T + 1.5) + 0.2 * Math.cos(s * 2.9 - T);
    const base = 122 - c * 40 - Z * 34 + 4 * Math.sin(s * 2 + T * 2), len = 70 * (1.1 - 0.35 * Z) * (0.85 + 0.25 * noise(s * 1.4, T * 0.8, 3)), ray = 0.6 + 0.5 * noise(s * 6 + T * 1.2, T * 0.8, 5);
    const x0 = Math.floor(X), f = X - x0, a = (c ? 0.045 : 0.07) * ray; if (x0 < -1 || x0 >= W) continue;
    for (let y = Math.max(0, Math.floor(base - len * 1.5)); y <= Math.min(H - 1, base + 3); y++) {
      const h = (base - y) / len, e = a * (h < 0 ? smooth(-3 / len, 0, h) : Math.exp(-h * 1.9) * smooth(1.5, 0.6, h) * (1 + 0.7 * Math.exp(-h * 12))), m = smooth(0.1, 0.85, h);
      const c3 = [0, 1, 2].map((k) => mix(lo[k], hi[k], m)); if (x0 >= 0) put(y * W + x0, c3, e * (1 - f) * 1.8); if (x0 + 1 < W) put(y * W + x0 + 1, c3, e * f * 1.8);
    }
  }
  show(d);
}
