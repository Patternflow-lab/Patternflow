// Sketch: Long Exposure
// Fabric:  trail
// Idea:    One small light swings on a long pendulum in the dark, and its path stays in the eye, cooling from white to lilac to deep violet as it is forgotten.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Figure=-1..1, Memory=0..4, Lean=-1..1, Drift=-1..1
//
// Knob 1: Figure. How the two swings answer each other: a loop, a bow, a knot.
// Knob 2: Memory. How long the path stays.
// Knob 3: Lean. Which way the figure leans.
// Knob 4: Drift. How fast the figure turns into the next one, and which way.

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
const E = new Float32Array(N);
const S = [[0, 0, 0], [0.07, 0.03, 0.2], [0.24, 0.1, 0.62], [0.62, 0.3, 1.15], [1.3, 0.95, 1.8], [2.8, 2.5, 2.7]];
let t = 0, turn = 0.9;
function where(s) {
  const q = 1.5 + K[0] * 0.5;
  const x = 23 * Math.sin(s * q + turn), y = 54 * Math.sin(s);
  const a = K[2] * 0.42, c = Math.cos(a), n = Math.sin(a);
  return [31.5 + x * c - y * n * 0.5, 63.5 + y * mix(1, c, 0.6) + x * n];
}
function go(dt) {
  const keep = Math.exp(-dt / (0.8 + K[1] * K[1] * 1.1));
  for (let p = 0; p < N; p++) E[p] *= keep;
  const n = 24;
  for (let i = 0; i < n; i++) {
    t += (dt * 1.15) / n;
    turn += (dt * (0.05 + K[3] * 0.25)) / n;
    const [x, y] = where(t);
    for (let j = Math.max(0, Math.floor(y - 3)); j <= Math.min(H - 1, y + 4); j++)
      for (let k = Math.max(0, Math.floor(x - 3)); k <= Math.min(W - 1, x + 4); k++) {
        const a = Math.exp(-((k - x) ** 2 + (j - y) ** 2) / 1.5);
        const p = j * W + k;
        if (a > E[p]) E[p] += (a - E[p]) * 0.6;
      }
  }
}
let first = true;
export function update(dt, input) {
  K = input.knobValues;
  if (first) for (let i = 0; i < 600; i++) go(1 / 30);
  first = false;
  go(dt);
}
export function draw(d) {
  clear();
  for (let p = 0; p < N; p++) if (E[p] > 0.01) put(p, ramp(S, Math.pow(E[p], 0.62)), 1);
  const [x, y] = where(t);
  spot(x, y, 2.4, [1.3, 1.1, 1.4], 1);
  show(d);
}
