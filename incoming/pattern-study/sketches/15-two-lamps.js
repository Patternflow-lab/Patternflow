// Sketch: Two Lamps
// Fabric:  pleats
// Idea:    Paper folded in zigzags opens and shuts slowly between two lamps, and every fold is warm on the side that looks left and cool on the side that looks right.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Fold=-1..1, Pleats=0..4, Crease=-1..1, Lamps=-1..1
//
// Knob 1: Fold. At -1 the creases are waves; towards 1 every second crease runs against the others and the zigzags become diamonds.
// Knob 2: Pleats. How many across.
// Knob 3: Crease. Nothing yet.
// Knob 4: Lamps. Nothing yet.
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
const A = hex([0x000000, 0x2c1a14, 0x88503c, 0xe8a878, 0xfff0d8]), C = hex([0x000000, 0x141430, 0x3c3c80, 0x8c8cd0, 0xf0ecff]);
export function update(dt, input) { K = input.knobValues; t += dt; }
const wrap = (v) => v - Math.floor(v);
export function draw(d) {
  clear(); const p = 64 / (1.6 + K[1] * 0.5), rowH = 21;
  const l1 = [4 + 16 * Math.sin(t * 0.17), 58 + 36 * Math.sin(t * 0.13)], l2 = [60 + 16 * Math.sin(t * 0.15 + 2), 74 + 36 * Math.sin(t * 0.11 + 3)];
  for (let y = 0; y < H; y++) {
    const r = y / rowH + t * 0.05, tri = Math.abs(wrap(r / 2) * 2 - 1) * 2 - 1, sn = Math.cos(wrap(r / 2) * 6.283), T = mix(tri, sn, clamp(-K[0], 0, 1) * 0.9 + 0.08), z = wrap(r / 2) < 0.5 ? 1 : -1;
    const fold = 0.5 + 0.5 * Math.sin(t * 0.32 - y * 0.03), amp = 5 + 6.5 * fold, m = 1 - 2 * clamp(K[0], 0, 1), q = p * (1.12 - 0.34 * fold);
    const sway = 4 * Math.sin(t * 0.1 + y * 0.012);
    for (let x = 0; x < W; x++) {
      const X = x - 32 - sway;
      // the ridge lines and the valley lines
      const ri = Math.floor((X - amp * T) / q), rx = ri * q + amp * T, rn = rx + q; // ridge to the left of X, ridge to the right
      const vx = (ri + 0.5) * q + amp * T * m;
      const left = X < vx, w = Math.max(1, left ? vx - rx : rn - vx), g = clamp(left ? 1 - (X - rx) / w : (X - vx) / w, 0, 1);
      // left of the valley the paper falls to the right: it looks to the lamp on the right
      const L = left ? l2 : l1, S = left ? C : A, D = Math.hypot(x - L[0], (y - L[1]) * 0.72), fall = Math.exp(-((D / 38) ** 2)), steep = 1 / Math.sqrt(1 + (w / 9) ** 2);
      const e = fall * (0.5 + 0.9 * steep) * (1 + 0.3 * z * (left ? -1 : 1)) * (0.1 + 0.9 * g ** 1.4);
      put(y * W + x, ramp(S, e), 1);
    }
  }
  show(d);
}
