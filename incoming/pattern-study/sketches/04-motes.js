// Sketch: Motes
// Fabric:  beam
// Idea:    Light falls into a dark room through one opening, and there is nothing in it but dust: a mote is seen while it crosses the beam and gone when it leaves.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Opening=-1..1, Dust=0..4, Sun=-1..1, Air=-1..1
//
// Knob 1: Opening. One narrow shaft, one wide one, or a shaft cut into slats.
// Knob 2: Dust. How much dust hangs in the air.
// Knob 3: Sun. From which side the light falls.
// Knob 4: Air. How the air moves: settling, still, or rising.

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
const M = [];
export function update(dt, input) {
  K = input.knobValues;
  if (!M.length) for (let i = 0; i < 150; i++) M.push({ x: Math.random() * 74 - 5, y: Math.random() * 138 - 5, z: Math.random(), a: Math.random() * 7 });
  t += dt;
  for (const m of M) {
    const s = 0.35 + m.z, u = noise(m.x * 0.03, m.y * 0.03, t * 0.12), v = noise(m.x * 0.03 + 9, m.y * 0.03, t * 0.12);
    m.x += dt * s * (u * 9 + 1);
    m.y += dt * s * (v * 9 + 2.2 - K[3] * 9);
    if (m.x < -5) m.x += 74; if (m.x > 69) m.x -= 74;
    if (m.y < -5) m.y += 138; if (m.y > 133) m.y -= 138;
  }
}
const inside = (x, y) => {
  const a = K[2] * 0.5 + 0.34 + 0.05 * Math.sin(t * 0.23), sx = 31.5 - Math.sin(a) * 74, sy = -22, dx = x - sx, dy = y - sy;
  const along = dx * Math.sin(a) + dy * Math.cos(a), off = dx * Math.cos(a) - dy * Math.sin(a);
  const w = (11 + K[0] * 6) * (0.75 + along * 0.0075), q = off / w;
  let v = Math.exp(-Math.pow(Math.abs(q), 3.4));
  const cut = smooth(0.15, 0.9, K[0]);
  if (cut) v *= mix(1, smooth(-0.25, 0.55, Math.cos(q * 6.6)), cut);
  return v * Math.exp(-along * 0.0055);
};
export function draw(d) {
  clear();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const b = inside(x, y);
    if (b < 0.02) continue;
    const s = 0.62 + 0.45 * noise(x * 0.045 + t * 0.05, y * 0.03 - t * (0.05 - K[3] * 0.12), t * 0.06);
    put(y * W + x, ramp([[0, 0, 0], [0.06, 0.13, 0.24], [0.2, 0.36, 0.56], [0.6, 0.85, 1.05]], b * s * 1.5), 1);
  }
  const n = Math.round(24 + K[1] * 31);
  for (let i = 0; i < n; i++) { const m = M[i], b = inside(m.x, m.y); if (b > 0.03) spot(m.x, m.y, 0.8 + m.z * 0.75, [2.2, 1.7, 1.1], b * (0.5 + 1.2 * m.z) * (0.75 + 0.25 * Math.sin(t * 1.3 + m.a))); }
  show(d);
}
