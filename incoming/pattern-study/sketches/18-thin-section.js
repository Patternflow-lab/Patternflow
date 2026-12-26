// Sketch: Thin Section
// Fabric:  grains
// Idea:    A slice of ice so thin that light goes through it. Every grain lets the light by at its own angle, so as the light turns, one grain after another comes up in peach or in pale blue and goes dark again.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Turn=-1..1, Grains=0..4, Strain=-1..1, Seam=-1..1
//
// Knob 1: Turn. Which way the light is turned; the bright grains and the dark ones change places on the way.
// Knob 2: Grains. How many.
// Knob 3: Strain. Nothing yet.
// Knob 4: Seam. Nothing yet.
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
const M = [hex([0x000000, 0x20141c, 0x6c3c48, 0xd09488, 0xfff0dc]), hex([0x000000, 0x141830, 0x3c4478, 0x909cc8, 0xf0f4ff])];
const S = Array.from({ length: 44 }, (_, i) => [i < 14 ? (i % 2) * 36 + 12 + (hash(i, 5, 2) - 0.5) * 22 : ((i - 14) % 3) * 36 - 24 + ((i - 14) % 3 > 1 ? 36 : 0) + (hash(i, 5, 2) - 0.5) * 16, i < 14 ? Math.floor(i / 2) * 21 + (i % 2 ? 10 : -2) + (hash(i, 6, 2) - 0.5) * 12 : Math.floor((i - 14) / 3) * 22 - 36 + (hash(i, 6, 2) - 0.5) * 12, hash(i, 2, 1) * 3.14, hash(i, 9, 4) > 0.5 ? 1 : 0, hash(i, 3, 1)]);
export function draw(d) {
  clear(); const ph = t * 0.2 + K[0] * 1.57, z = 0.6 + K[1] * 0.2;
  const C = S.map((s, i) => [s[0] + 5 * Math.sin(t * 0.07 + i), s[1] + 5 * Math.cos(t * 0.06 + i * 2)]);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let a = 1e9, b = 1e9, k = 0; const n = 5 * noise(x * 0.05, y * 0.05, 3), m = 5 * noise(x * 0.05, y * 0.05, 9), X = 32 + (x - 32) * z + n, Y = 64 + (y - 64) * z + m;
    for (let i = 0; i < C.length; i++) { const q = Math.hypot(X - C[i][0], Y - C[i][1]) * (0.85 + 0.3 * S[i][4]); if (q < a) b = a, a = q, k = i; else if (q < b) b = q; }
    const s = S[k], th = s[2] + 0.05 * ((x - C[k][0]) * Math.cos(s[4] * 9) + (y - C[k][1]) * Math.sin(s[4] * 9)) + 0.5 * noise(x * 0.05, y * 0.05, k);
    const v = Math.sin(th - ph) ** 2, e = smooth(0, 3, b - a);
    put(p, ramp(M[s[3]], v ** 3 * 0.8 * (0.25 + 0.75 * e)), 1);
  }
  show(d);
}
