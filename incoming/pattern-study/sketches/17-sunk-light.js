// Sketch: Sunk Light
// Fabric:  shafts
// Idea:    Light goes down into deep water in shafts that spread, sway and close, and a broken surface glimmers at the top.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Fan=-1..1, Shafts=0..4, Surface=-1..1, Depth=-1..1
//
// Knob 1: Fan. At -1 the shafts hang almost side by side; towards 1 they spread from one place just over the water.
// Knob 2: Shafts. How many.
// Knob 3: Surface. Nothing yet.
// Knob 4: Depth. Nothing yet.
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
const M = hex([0x000000, 0x0c1030, 0x24408c, 0x64a0dc, 0xd8f4f4]);
export function draw(d) {
  clear(); const cx = 40 + 6 * Math.sin(t * 0.11), up = 52 * 2 ** (-1.5 * K[0]), many = (0.5 + K[1] / 4) * (up + 40) / 92;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const a = (x - cx) / (y + up) * many, n = 0.5 + 0.5 * noise(a * 9 + t * 0.12, 3, t * 0.22), m = 0.5 + 0.5 * noise(a * 21 - t * 0.2, 9, t * 0.35);
    const s = smooth(0.35, 0.95, n * 0.7 + m * 0.4), fall = Math.exp(-y / 62) * (1 - 0.4 * smooth(0.3, 0.8, Math.abs(a)));
    const surf = Math.exp(-y / 7) * (0.5 + 0.5 * noise(x * 0.11, y * 0.5, t * 0.8));
    put(p, ramp(M, (0.12 + 0.95 * s) * fall + surf * 0.4), 1);
  }
  show(d);
}
