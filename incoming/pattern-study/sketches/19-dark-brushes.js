// Sketch: Dark Brushes
// Fabric:  brushes
// Idea:    A drop of liquid crystal between two crossed polarisers. Wherever its grain points along one of them the light goes out, so dark brushes run from knot to knot, rose on one side of them and pale teal on the other, and they sweep round as the grain turns.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Turn=-1..1, Knots=0..4, Lamp=-1..1, Veil=-1..1
//
// Knob 1: Turn. How far the grain is turned against the polarisers; rose and teal change places on the way.
// Knob 2: Knots. How many points the brushes meet at.
// Knob 3: Lamp. Nothing yet.
// Knob 4: Veil. Nothing yet.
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
const WARM = hex([0x000000, 0x20141c, 0x6c3c50, 0xd09898, 0xfff0e4]), COOL = hex([0x000000, 0x0c1a1e, 0x244c54, 0x74a8a8, 0xe4f4ec]);
const D = Array.from({ length: 9 }, (_, i) => [i % 2 ? 1 : -1, 8 + hash(i, 1, 7) * 48, 8 + i * 14 + hash(i, 2, 7) * 8, hash(i, 3, 7) * 6.28]);
export function draw(d) {
  clear(); const n = 2 + Math.round(K[1] * 1), P = [];
  for (let i = 0; i < n; i++) { const s = D[i]; P.push([s[0], s[1] + 9 * Math.sin(t * 0.11 + s[3]), 128 * (i + 0.5) / n + 9 * Math.cos(t * 0.09 + s[3] * 2)]); }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let th = K[0] * 1.57 + t * 0.3 + 1.6 * noise(x * 0.018, y * 0.018, t * 0.05), core = 1;
    for (const q of P) { const dx = x - q[1], dy = y - q[2], r = Math.hypot(dx, dy); th += q[0] * Math.atan2(dy, dx) + 0.03 * r * q[0]; core *= smooth(-1, 7, r); }
    const c = Math.cos(2 * th), v = Math.abs(c), m = smooth(0.25, 1, v);
    put(p, ramp(c > 0 ? WARM : COOL, m * m * (c > 0 ? 0.85 : 0.6) * core), 1);
  }
  show(d);
}
