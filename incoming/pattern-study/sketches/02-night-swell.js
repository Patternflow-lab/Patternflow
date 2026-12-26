// Sketch: Night Swell
// Fabric:  lattice
// Idea:    A sea made of small lamps, seen from low over it: the swell lifts them into pale light and lets them sink back into deep teal.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Swell=-1..1, Rows=0..4, Heading=-1..1, Height=-1..1
//
// Knob 1: Swell. From long low rollers to a steep crossing sea.
// Knob 2: Rows. How close the lamps lie.
// Knob 3: Heading. Which way the swell runs.
// Knob 4: Height. How high the eye is: from along the water to nearly over it.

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
let t = 40;
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const rows = Math.round(12 + K[1] * 4), cols = Math.round(7 + K[1] * 2), eye = 4.2 + K[3] * 1.9, tilt = 22 - K[3] * 18;
  const a = K[2] * 1.1 + 0.35, dx = Math.sin(a), dz = Math.cos(a), amp = 0.85 + K[0] * 0.35, cross = 0.35 + K[0] * 0.35;
  for (let r = rows; r >= 0; r--) {
    const z = 2.1 + Math.pow(r / rows, 1.5) * 15;
    for (let c = -cols; c <= cols; c++) {
      const x = (c / cols) * (2.1 + z * 0.62) + (r & 1 ? 0.5 * (2.1 + z * 0.62) / cols : 0);
      const u = x * dx + z * dz, v = x * dz - z * dx;
      const h = amp * (Math.sin(u * 0.85 + t * 0.62) * 0.62 + Math.sin(u * 0.47 + v * 0.3 + t * 0.43) * 0.5 + cross * Math.sin(v * 1.1 - t * 0.48));
      const sx = 31.5 + (x * 52) / z, sy = tilt + ((eye - h) * 60) / z;
      if (sy > H + 3 || sx < -3 || sx > W + 3) continue;
      const up = smooth(-0.9, 1.3, h), fog = Math.exp(-(z - 2) * 0.09);
      const col = ramp([[0.0, 0.08, 0.13], [0.01, 0.2, 0.32], [0.06, 0.5, 0.6], [0.7, 1.05, 0.85], [2.0, 1.75, 1.15]], up);
      spot(sx, sy, clamp(7.5 / z, 0.8, 2.5), col, 0.4 + fog * 1.2);
    }
  }
  show(d);
}
