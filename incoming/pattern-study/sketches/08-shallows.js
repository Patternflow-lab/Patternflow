// Sketch: Shallows
// Fabric:  caustic
// Idea:    Sunlight through a little water, and nothing else: a net of light lies on a dark floor and is pulled about by the surface.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Net=-1..1, Depth=0..4, Slant=-1..1, Shade=-1..1
//
// Knob 1: Net. From wide lazy loops to a fine quick mesh.
// Knob 2: Depth. How deep the floor is, so how sharply the light gathers.
// Knob 3: Slant. How the light comes in: the net is drawn out to one side.
// Knob 4: Shade. How much of the floor lies in shadow.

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
const D = new Float32Array(N), Q = new Float32Array(N), WV = [];
for (let i = 0; i < 9; i++) { const a = hash(i, 1, 9) * 6.2832; WV.push([Math.cos(a), Math.sin(a), 0.6 + 0.9 * hash(i, 2, 9), hash(i, 3, 9) * 6.28]); }
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear(); D.fill(0);
  const f = 0.24 * (1 + K[0] * 0.45), dep = (1.3 + K[1] * 0.85) / (1 + K[0] * 0.5);
  for (let y = -14; y < H + 14; y += 0.7) for (let x = -14; x < W + 14; x += 0.7) {
    let gx = 0, gy = 0;
    for (const [c, s, k, p] of WV) { const h = Math.cos((x * c + y * s) * f * k + p + t * 0.75 * Math.sqrt(k)); gx += c * h; gy += s * h; }
    const X = x + gx * dep * 0.5 + (gx + gy) * K[2] * dep * 0.35, Y = y + gy * dep * 0.5 + gx * K[2] * dep * 0.4, i = Math.floor(X), j = Math.floor(Y);
    if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) continue;
    const u = X - i, v = Y - j, q = j * W + i;
    D[q] += (1 - u) * (1 - v); D[q + 1] += u * (1 - v); D[q + W] += (1 - u) * v; D[q + W + 1] += u * v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = x ? x - 1 : 0, r = x < W - 1 ? x + 1 : x, u = y ? y - 1 : 0, w = y < H - 1 ? y + 1 : y;
    const v = (4 * D[y * W + x] + 2 * (D[y * W + l] + D[y * W + r] + D[u * W + x] + D[w * W + x]) + D[u * W + l] + D[u * W + r] + D[w * W + l] + D[w * W + r]) / 16 / 2.04;
    const sh = smooth(-0.25 + K[3] * 0.5, 0.55 + K[3] * 0.4, noise(x * 0.022 + 2, y * 0.022 - t * 0.025, t * 0.03) + 0.25);
    put(y * W + x, ramp([[0, 0, 0], [0, 0.1, 0.16], [0.01, 0.32, 0.42], [0.25, 0.85, 0.85], [1.5, 2.0, 1.7]], clamp((v - 0.5) * 0.34, 0, 1)), sh);
  }
  show(d);
}
