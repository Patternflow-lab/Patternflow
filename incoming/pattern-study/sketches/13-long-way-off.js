// Sketch: Long Way Off
// Fabric:  shadows
// Idea:    Posts stand on dark ground and two lamps that are never seen go round them, and each post throws one streak away from each lamp, amber from one and violet from the other.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Posts=-1..1, Field=0..4, Lamps=-1..1, Low=-1..1
//
// Knob 1: Posts. Nothing yet.
// Knob 2: Field. How close together the posts stand.
// Knob 3: Lamps. How far one lamp is ahead of the other.
// Knob 4: Low. How low the lamps hang, which is how long the streaks are.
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
const A = hex([0x000000, 0x301c08, 0x8c5c20, 0xf0c878, 0xfff8e0]), C = hex([0x000000, 0x180c38, 0x503090, 0xa888e8, 0xf0e8ff]);
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear(); const pitch = 26 - K[1] * 2.6, a = t * 0.11;
  const lamps = [[32 + 40 * Math.sin(a), 64 + 70 * Math.cos(a * 0.77 + 1), A], [32 + 40 * Math.sin(a * 0.83 + 2.6 + K[2]), 64 + 74 * Math.cos(a * 0.69 + 3.9 + K[2]), C]];
  for (let j = -1; j < H / pitch + 3; j++) for (let i = -1; i < W / pitch + 2; i++) {
    const X = (i + (j & 1) * 0.5) * pitch - 2 + 3 * Math.sin(j * 2.1 + i), Y = j * pitch * 0.87 + 4 + 3 * Math.sin(i * 1.7 + j * 1.3);
    for (const [lx, ly, S] of lamps) {
      const dx = X - lx, dy = Y - ly, D = Math.hypot(dx, dy) + 0.01, ux = dx / D, uy = dy / D, len = clamp(D * (0.75 + K[3] * 0.35), 5, 70), br = Math.exp(-((D / 80) ** 2));
      if (br < 0.03) continue; const x1 = X + ux * len, y1 = Y + uy * len, m = 9;
      for (let y = Math.max(0, Math.floor(Math.min(Y, y1) - m)); y <= Math.min(H - 1, Math.max(Y, y1) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(X, x1) - m)); x <= Math.min(W - 1, Math.max(X, x1) + m); x++) {
        const s = (x - X) * ux + (y - Y) * uy, v = Math.abs((x - X) * uy - (y - Y) * ux); if (s < -3 || s > len) continue;
        const f = Math.max(0, s / len), w = 2.3 + s * 0.12, e = smooth(w + 0.5 + f * 3, w - 0.9 - f * 2.5, v) * (1 - f) ** 1.4 * smooth(-Math.sqrt(Math.max(0, 5 - v * v)) , 1.5 -Math.sqrt(Math.max(0, 5 - v * v)), s);
        if (e > 0.01) put(y * W + x, ramp(S, e * br * 0.8), 1);
      }
    }
  }
  show(d);
}
