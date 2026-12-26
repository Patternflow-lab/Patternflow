// Sketch: Under Strain
// Fabric:  grains
// Idea:    Grains of a rock that was squeezed long ago, seen between two polarisers. A squeezed grain does not go dark all at once: the dark crosses it as a band, so every grain is a petal with a shadow sweeping over it, some of them pale green and some of them rose.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Strain=-1..1, Grains=1..4, Cross=-1..1, Lens=-1..1
//
// Knob 1: Strain. How many bands of dark a grain has; at -1 it goes dark all at once.
// Knob 2: Grains. Nothing yet.
// Knob 3: Cross. Nothing yet.
// Knob 4: Lens. Nothing yet.
const W = 64, H = 128, PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  const at = (k) => mix(mix(hash(X, Y, Z + k), hash(X + 1, Y, Z + k), u), mix(hash(X, Y + 1, Z + k), hash(X + 1, Y + 1, Z + k), u), v);
  return mix(at(0), at(1), w) * 2 - 1;
}
const hex = (s) => [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
const ramp = (...c) => { const S = c.map(hex); return (t) => { const u = clamp(t, 0, 0.9999) * (S.length - 1), i = u | 0; return [0, 1, 2].map((k) => mix(S[i][k], S[i + 1][k], u - i)); }; };
const GREEN = ramp("000000", "0a1a14", "24523e", "7cb08c", "e4f0d4"), ROSE = ramp("000000", "200c14", "6a2c40", "cc7c84", "fbe0d4");
// where a grain lies, its angle, how fast it turns, which way the dark crosses it, how bright it is, and its size and colour
const GRAINS = Array.from({ length: 26 }, (_, i) => [hash(i, 1, 3) * 76 - 6, ((i + 0.5) / 26) * 140 - 6 + (hash(i, 2, 3) - 0.5) * 18, hash(i, 3, 3) * PI, 0.05 + 0.1 * hash(i, 4, 3), hash(i, 5, 3) * 6.28, 0.7 + 0.6 * hash(i, 6, 3), hash(i, 7, 3)]);
let K = [0, 2, 0, 0.06], t = 0;
export function setup() {}
export function update(dt, input) {
  K = (input && input.knobValues) || K;
  t += dt;
}
export function draw(d) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const wx = x + noise(x * 0.06, y * 0.06, 3) * 3, wy = y + noise(x * 0.06, y * 0.06, 8) * 3;
      let a = 1e9, b = 1e9, g = GRAINS[0];
      for (const q of GRAINS) {
        const r = Math.hypot(wx - q[0] - Math.sin(t * 0.05 + q[4]) * 3, wy - q[1] - Math.cos(t * 0.04 + q[4]) * 3) - q[6] * 8;
        if (r < a) b = a, a = r, g = q;
        else if (r < b) b = r;
      }
      const band = ((x - g[0]) * Math.cos(g[4]) + (y - g[1]) * Math.sin(g[4])) * 0.035 * (1 + K[0]), s = Math.sin(g[2] + t * g[3] * 1.6 + band);
      const c = (g[6] < 0.62 ? GREEN : ROSE)(Math.pow(s * s, 2.2) * smooth(0, 2.4, b - a) * g[5] * 0.85);
      if (Math.max(...c) > 14) d.setPixel(x, y, c[0] | 0, c[1] | 0, c[2] | 0);
    }
}
