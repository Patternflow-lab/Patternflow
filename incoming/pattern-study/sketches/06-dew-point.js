// Sketch: Dew Point
// Fabric:  drops
// Idea:    A dark pane in cold air: drops swell, touch and become one, and each holds the same two lamps, rose on one side and sea green on the other.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Lamps=-1..1, Cold=0..4, Tilt=-1..1, Rim=-1..1
//
// Knob 1: Lamps. Where the two lamps stand, from both on one side to far apart.
// Knob 2: Cold. How many drops, and how small.
// Knob 3: Tilt. How the pane leans: drops sit still, or run down.
// Knob 4: Rim. From a thin lit edge to a drop filled with light.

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
const A = [];
const born = () => ({ x: Math.random() * 68 - 2, y: Math.random() * 132 - 2, r: 0.5, v: 0 });
function go(dt) {
  t += dt;
  const most = 12 + K[1] * 15, grow = 1.35 - K[1] * 0.2;
  if (A.length < most && Math.random() < dt * 14) A.push(born());
  for (const a of A) { a.r += dt * grow * 0.55 / (1 + a.r * 0.28); const run = Math.max(0, a.r - (9.5 - K[1] * 1.1 - Math.max(0, K[2]) * 4)); a.v += dt * (run * 9 - a.v * 1.4); a.y += a.v * dt; }
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
    const a = A[i], b = A[j], q = Math.hypot(a.x - b.x, a.y - b.y);
    if (q < (a.r + b.r) * 0.92) { const p = a.r ** 3, s = b.r ** 3, w = p / (p + s); a.x = a.x * w + b.x * (1 - w); a.y = a.y * w + b.y * (1 - w); a.r = Math.cbrt(p + s); a.v = Math.max(a.v, b.v); A.splice(j, 1); j--; }
  }
  for (let i = A.length - 1; i >= 0; i--) if (A[i].y - A[i].r > H + 2) A.splice(i, 1);
}
let first = true;
export function update(dt, input) { K = input.knobValues; if (first) for (let i = 0; i < 500; i++) go(1 / 30); first = false; go(dt); }
export function draw(d) {
  clear();
  const s = 0.35 + 0.25 * Math.sin(t * 0.17), l1 = [Math.cos(2.5 + s - K[0] * 0.9), Math.sin(2.5 + s - K[0] * 0.9)], l2 = [Math.cos(-0.7 + s + K[0] * 0.9), Math.sin(-0.7 + s + K[0] * 0.9)], pw = 2.6 - K[3] * 1.5;
  for (const a of A) {
    const see = smooth(1, 2.6, a.r);
    if (!see) continue;
    for (let y = Math.max(0, Math.ceil(a.y - a.r - 1)); y <= Math.min(H - 1, a.y + a.r + 1); y++) for (let x = Math.max(0, Math.ceil(a.x - a.r - 1)); x <= Math.min(W - 1, a.x + a.r + 1); x++) {
      const u = (x - a.x) / a.r, v = (y - a.y) / a.r, q = Math.hypot(u, v), in_ = clamp((1 - q) * a.r + 0.5, 0, 1);
      if (!in_) continue;
      const e = Math.pow(q, pw), w1 = Math.pow(Math.max(0, (u * l1[0] + v * l1[1])), 1.8) * e, w2 = Math.pow(Math.max(0, (u * l2[0] + v * l2[1])), 1.8) * e;
      const p = y * W + x;
      put(p, [1.7, 0.6, 0.62], w1 * in_ * see * 1.1); put(p, [0.12, 0.72, 0.66], w2 * in_ * see * 0.9);
    }
    if (a.r > 3) spot(a.x - l1[0] * a.r * 0.45, a.y - l1[1] * a.r * 0.45, 0.8, [1.4, 1.1, 0.8], 0.5);
  }
  show(d);
}
