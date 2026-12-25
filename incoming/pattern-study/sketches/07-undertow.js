// Sketch: Undertow
// Fabric:  fronds
// Idea:    Long soft arms rooted under the frame all lean the way the water goes, a moment after each other, dark teal at the root and coral where they end.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Current=-1..1, Arms=0..4, Curl=-1..1, Reach=-1..1
//
// Knob 1: Current. Which way the water pulls and how hard; at 0 it only breathes.
// Knob 2: Arms. How many there are.
// Knob 3: Curl. How far the ends curl.
// Knob 4: Reach. How tall they stand.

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
let t = 20;
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const n = Math.round(4 + K[1] * 3);
  for (let i = 0; i < n; i++) {
    const z = hash(i, 3, 3), u = n > 1 ? i / (n - 1) : 0.5;
    let x = 6 + 52 * ((i * 0.618 + 0.3) % 1), y = H + 6, a = -Math.PI / 2 + (hash(i, 5, 1) - 0.5) * 0.35;
    const len = (66 + 46 * hash(i, 7, 2)) * (1 + K[3] * 0.38), steps = 60, ds = len / steps, dim = 0.35 + 0.75 * z;
    for (let k = 0; k <= steps; k++) {
      const s = k / steps, lag = t * 0.62 - s * 1.7 + x * 0.018;
      const want = -Math.PI / 2 + (0.5 * Math.sin(lag) + 0.4 * Math.sin(lag * 0.57 + 1.3 + i) + K[0] * 1.1) * (0.25 + 0.75 * s) + (K[2] * 1.9 + 0.35) * s * s * s * (i % 2 ? 1 : -1);
      a += (want - a) * 0.16;
      x += Math.cos(a) * ds; y += Math.sin(a) * ds;
      if (y > H + 4 || y < -4) continue;
      const c = ramp([[0.0, 0.07, 0.1], [0.0, 0.2, 0.25], [0.02, 0.36, 0.38], [0.32, 0.4, 0.34], [1.7, 0.62, 0.38]], s * s * 0.3 + s * 0.65);
      spot(x, y, mix(2.6, 1.0, s) * (0.7 + 0.5 * z), c, 0.42 * dim);
    }
    spot(x, y, 2.3 * (0.7 + 0.5 * z), [2.0, 0.8, 0.45], dim);
  }
  show(d);
}
