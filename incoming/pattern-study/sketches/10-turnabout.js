// Sketch: Turnabout
// Fabric:  beads
// Idea:    Two strings of beads wind round each other from top to bottom, peach and violet, and pass in front and behind as the whole thing turns.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Waist=-1..1, Turns=0..4, Strings=-1..1, Beads=-1..1
//
// Knob 1: Waist. Where the strings are wide: an hourglass, a column, a spindle.
// Knob 2: Turns. How many times they wind.
// Knob 3: Strings. One string, two, or two that have slid together.
// Knob 4: Beads. Small and many, or few and large.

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
  const n = Math.round(24 - K[3] * 9), T = [], turns = 0.45 + K[1] * 0.42, gap = Math.PI * (1 - Math.max(0, K[2]) * 0.72);
  for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) {
    const v = ((i + (t * 0.35) % 1) / n) * 1.12 - 0.06, c = 2 * v - 1, w = 19 * (K[0] < 0 ? mix(1, 0.25 + 0.95 * c * c, -K[0]) : mix(1, 1.15 - 0.95 * c * c, K[0])) * (0.86 + 0.14 * Math.sin(t * 0.3 + v * 5));
    const a = v * turns * 6.2832 + t * 0.55 + s * gap + 0.35 * Math.sin(t * 0.21 + v * 3);
    T.push([Math.cos(a) * w, v * H, Math.sin(a), s]);
  }
  T.sort((a, b) => a[2] - b[2]);
  for (const [x, y, z, s] of T) {
    const near = z * 0.5 + 0.5, r = (1.5 + near * 1.9) * (1 + K[3] * 0.35), vis = s && K[2] < 0 ? 1 + K[2] : 1;
    if (vis < 0.03) continue;
    // a bead hides what is behind it
    for (let j = Math.max(0, Math.ceil(y - r * 1.6)); j <= Math.min(H - 1, y + r * 1.6); j++) for (let i = Math.max(0, Math.ceil(31.5 + x - r * 1.6)); i <= Math.min(W - 1, 31.5 + x + r * 1.6); i++) { const q = Math.hypot(i - 31.5 - x, j - y) / r, k = 1 - 0.85 * vis * (1 - smooth(0.9, 1.5, q)); const p = j * W + i; R[p] *= k; G[p] *= k; B[p] *= k; }
    spot(31.5 + x, y, r, s ? [0.34, 0.26, 0.95] : [1.0, 0.42, 0.34], (0.16 + near * near * 1.35) * vis);
    spot(31.5 + x - r * 0.3, y - r * 0.35, r * 0.45, s ? [0.95, 0.9, 1.4] : [1.4, 1.05, 0.8], near * near * 0.9 * vis);
  }
  show(d);
}
