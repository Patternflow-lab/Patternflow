// Sketch: Under Cover
// Fabric:  threads
// Idea:    Fine level threads lie one behind the other over something that is never shown, and rise where it passes.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Body=-1..1, Threads=0..4, Rise=-1..1, Dusk=-1..1
//
// Knob 1: Body. What is underneath: one large thing, two, or a restless many.
// Knob 2: Threads. How many threads.
// Knob 3: Rise. How far they are lifted.
// Knob 4: Dusk. Where the light falls: on the far threads or the near ones.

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
let t = 30;
export function update(dt, input) { K = input.knobValues; t += dt; }
export function draw(d) {
  clear();
  const n = Math.round(9 + K[1] * 4), many = smooth(0, 1, K[0]), one = smooth(0, 1, -K[0]);
  const Bd = [[31.5 + 14 * Math.sin(t * 0.31), 0.5 + 0.3 * Math.sin(t * 0.19), 15, 1], [31.5 - 16 * Math.sin(t * 0.23 + 0.8), 0.45 - 0.34 * Math.sin(t * 0.16 + 0.4), 11, 0.8 * (1 - one)]];
  const top = new Float32Array(W).fill(H + 9);
  for (let i = n - 1; i >= 0; i--) {
    const v = (i + 0.5) / n, y0 = 22 + v * 100, far = mix(0.25, 1.1, v), sel = 1 - 0.8 * Math.abs(v - (0.55 + K[3] * 0.45));
    const c = ramp([[0.3, 0.16, 0.62], [0.72, 0.24, 0.52], [1.35, 0.52, 0.4], [1.7, 0.95, 0.6]], v * 0.85 + 0.1);
    for (let x = 0; x < W; x++) {
      let h = 0;
      for (const [bx, bv, br, ba] of Bd) h += ba * Math.exp(-(((x - bx) / br) ** 2) - ((v - bv) / 0.2) ** 2);
      h += many * 0.8 * Math.max(0, noise(x * 0.09, v * 7, t * 0.35)) + 0.03 * noise(x * 0.2, v * 30, t * 0.4);
      const y = y0 - h * (24 + K[2] * 17), lift = clamp(h, 0, 1), a = (0.18 + 0.95 * lift) * sel * mix(0.7, 1, far);
      for (let j = Math.max(0, Math.floor(y - 2)); j <= Math.min(H - 1, y + 12); j++) {
        if (j >= top[x]) break;
        const q = j - y; put(j * W + x, c, q < 0 ? a * Math.exp(-q * q / 0.55) : a * (Math.exp(-q * q / 0.7) + 0.2 * lift * Math.exp(-q / 4)));
      }
      top[x] = Math.min(top[x], y - 0.6);
    }
  }
  show(d);
}
