// Sketch: First Light
// Fabric:  limb
// Idea:    The edge of a dark world just before its sun comes up: one thin bright line, ember at the rock and blue where the air thins, and the brightest place slides along it.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Air=-1..1, Edge=0..4, Sun=-1..1, Hour=-1..1
//
// Knob 1: Air. How deep the air is: a hairline or a tall glow.
// Knob 2: Edge. How large the world is: a small ball low in the frame, or a horizon.
// Knob 3: Sun. Where along the edge the sun is about to rise.
// Knob 4: Hour. How near it is: deep night, or the moment before.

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
let t = 0;
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const r = 26 + K[1] * K[1] * 9 + K[1] * 8, cy = 78 + r * 0.98 - (4 - K[1]) * 4, cx = 31.5, hour = 0.62 + K[3] * 0.42 + 0.12 * Math.sin(t * 0.17), az = K[2] * 0.75 + 0.34 * Math.sin(t * 0.11 + 0.5), air = 3.4 * Math.exp(K[0] * 0.8);
  const sx = Math.sin(az), sy = -Math.cos(az);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x - cx, v = y - cy, q = Math.hypot(u, v), h = q - r, c = (u * sx + v * sy) / q, ang = Math.acos(clamp(c, -1, 1)) * Math.sqrt(r / 40);
    const near = Math.exp(-ang * ang * (3.4 - hour * 2)), wide = Math.exp(-ang * 1.35);
    if (h < -6) continue;
    const p = y * W + x, edge = h < 0 ? Math.exp(h * 1.6) : 1, hh = Math.max(0, h), ripple = 1 + 0.16 * noise(Math.atan2(u, -v) * r * 0.11 + t * 0.12, hh * 0.35, t * 0.12);
    put(p, [2.4, 0.95, 0.26], edge * hour * near * Math.exp(-hh / (air * 0.75)) * 1.9 * ripple);
    put(p, [1.3, 1.15, 0.9], edge * hour * near * near * Math.exp(-hh / (air * 0.4)) * 1.3);
    put(p, [0.06, 0.3, 0.8], edge * (0.25 + hour * wide) * (1 - Math.exp(-(hh + 0.6) / air)) * Math.exp(-hh / (air * 2.6)) * 1.5 * ripple);
    put(p, [0.04, 0.2, 0.5], edge * 0.5 * Math.exp(-hh / 1.6) * (0.35 + wide));
  }
  show(d);
}
