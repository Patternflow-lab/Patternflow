// Sketch: Grand Design
// Fabric:  swarm
// Idea:    A thousand faint suns on slightly turned orbits crowd into arms: amber in the middle, blue where the arms are, and the whole wheel turning.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Arms=-1..1, Tilt=0..4, Winding=-1..1, Age=-1..1
//
// Knob 1: Arms. How the orbits are turned: one bar, two arms, or a loose many-armed fleece.
// Knob 2: Tilt. From face on to edge on.
// Knob 3: Winding. How tightly the arms are wound.
// Knob 4: Age. From young and blue to old and amber.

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
const P = [], D1 = new Float32Array(N), D2 = new Float32Array(N), Q = new Float32Array(N);
for (let i = 0; i < 2600; i++) { const u = (i + 0.5) / 2600; P.push({ r: 3 + 56 * Math.pow(u, 0.78), a: hash(i, 1, 1) * 6.2832, j: hash(i, 2, 1) - 0.5, z: (hash(i, 3, 1) - 0.5), b: 0.4 + hash(i, 4, 1) }); }
const blur = (A) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) Q[y * W + x] = (A[y * W + Math.max(0, x - 1)] + 2 * A[y * W + x] + A[y * W + Math.min(W - 1, x + 1)]) / 4; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) A[y * W + x] = (Q[Math.max(0, y - 1) * W + x] + 2 * Q[y * W + x] + Q[Math.min(H - 1, y + 1) * W + x]) / 4; };
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear(); D1.fill(0); D2.fill(0);
  const inc = Math.cos(0.25 + K[1] * 0.31), face = 1.02 + 0.06 * Math.sin(t * 0.05), cf = Math.cos(face), sf = Math.sin(face), arms = 2, ecc = 0.2 + (K[0] + 1) * 0.09, wind = 0.052 + K[2] * 0.034;
  for (const p of P) {
    const spin = t * 5.2 / (p.r + 9), th = p.a + spin, tw = p.r * wind * 2 - t * 0.12;
    const m = K[0] < 0 ? arms : arms + K[0] * 1, e = ecc * (1 + p.j * 0.5);
    const rr = p.r * (1 - e * Math.cos(m * (th - tw)) * 0.8), an = th + e * Math.sin(m * (th - tw)) * 0.55;
    const x0 = rr * Math.cos(an), y0 = rr * Math.sin(an) * inc + p.z * (5 * Math.exp(-p.r * 0.07) + 1.2) * Math.sqrt(1 - inc * inc);
    const x = 31.5 + x0 * cf - y0 * sf, y = 63.5 + x0 * sf + y0 * cf, X = Math.floor(x), Y = Math.floor(y);
    if (X < 0 || Y < 0 || X >= W - 1 || Y >= H - 1) continue;
    const fx = x - X, fy = y - Y, A = p.r < 15 + p.j * 10 ? D1 : D2, q = Y * W + X, b = p.b;
    A[q] += b * (1 - fx) * (1 - fy); A[q + 1] += b * fx * (1 - fy); A[q + W] += b * (1 - fx) * fy; A[q + W + 1] += b * fx * fy;
  }
  blur(D1); blur(D2); blur(D1);
  const old = K[3] * 0.5 + 0.5;
  for (let p = 0; p < N; p++) {
    const x = (p % W) - 31.5, y = ((p / W) | 0) - 63.5, u = x * cf + y * sf, v = (-x * sf + y * cf) / mix(inc, 1, 0.45), g = Math.exp(-(u * u + v * v) / 90) * 1.7 + 0.35 * Math.exp(-Math.hypot(u, v) / 13);
    put(p, [1.35, 0.72, 0.28], g * mix(0.7, 1.1, old) + D1[p] * 0.35);
    const s = Math.pow(D2[p], 1.35) * 0.95;
    put(p, [mix(0.16, 0.95, old * old), mix(0.42, 0.5, old), mix(1.05, 0.22, old * old)], s);
  }
  show(d);
}
