// Sketch: Swash
// Fabric:  swash
// Idea:    A thin wave runs up dark sand from below and slides back, and the sand stays wet and green for a while behind its bright edge.
// SPDX-License-Identifier: CC-BY-SA-4.0
// @matrix 64x128
// @knobs Edge=-1..1, Waves=0..4, Reach=-1..1, Wet=-1..1
//
// Knob 1: Edge. How the edge of the water runs, from nearly level to long tongues.
// Knob 2: Waves. How soon the next one comes.
// Knob 3: Reach. How far up the sand they go.
// Knob 4: Wet. How long the sand stays wet.
const W = 64, H = 128, N = W * H;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const X = Math.floor(x), f = x - X; return mix(hash(X, y), hash(X + 1, y), f * f * (3 - 2 * f)) * 2 - 1; };
const INK = [0x000000, 0x04141c, 0x0c3a40, 0x3c8c80, 0xc4ecd0, 0xffffff].map((h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]);
const WET = new Float32Array(N), F = new Float32Array(N);
let K = [0, 2, 0, 0.06], waves = [], count = 0, started = false;
function step(dt) {
  for (const w of waves) w.age += dt / w.life;
  waves = waves.filter((w) => w.age < 1);
  const last = waves[waves.length - 1];
  if (!last || last.age > mix(0.7, 0.14, K[1] / 4)) waves.push({ age: 0, life: 7 + Math.random() * 4, id: count++, far: 66 + Math.random() * 46, y: new Float32Array(W), up: 1 });
  const dry = 1 - dt * 0.22 * 3 ** -K[3];
  for (let p = 0; p < N; p++) WET[p] *= dry;
  for (const w of waves) {
    w.up = 1 - 2 * w.age; // 1 as it starts up, 0 where it stops, -1 when it is gone
    const h = (1 - w.up * w.up) * w.far * (1 + K[2] * 0.35), deep = 1 + K[0] * 0.85;
    for (let x = 0; x < W; x++) {
      w.y[x] = 132 - h * (0.72 + deep * (0.5 * noise(x / 23, w.id * 7) + 0.14 * noise(x / 8, w.id * 7 + 3)));
      if (w.up > -0.05) for (let y = Math.max(0, Math.ceil(w.y[x])); y < H; y++) WET[y * W + x] = Math.max(WET[y * W + x], 0.2 + 0.16 * Math.exp((w.y[x] - y) / 14));
    }
  }
}
export function setup() {}
export function update(dt, input) {
  K = (input && input.knobValues) || K;
  if (!started) { started = true; for (let i = 0; i < 400; i++) step(1 / 30); }
  step(dt);
}
export function draw(d) {
  F.set(WET);
  for (const w of waves) {
    const lit = w.up > 0 ? 1.4 : 1.4 * (1 - smooth(0, 0.9, -w.up));
    for (let x = 0; x < W; x++) {
      const slope = (w.y[Math.min(W - 1, x + 1)] - w.y[Math.max(0, x - 1)]) / 2, c = 1 / Math.sqrt(1 + slope * slope);
      for (let y = Math.max(0, Math.floor(w.y[x] - 8)); y < Math.min(H, w.y[x] + 9 / c); y++) {
        const e = (y - w.y[x]) * c;
        F[y * W + x] += lit * (e < 0 ? Math.exp(-e * e * 0.9) : Math.exp(-e * 0.42));
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const u = (1 - Math.exp(-F[p])) * (INK.length - 1.001), i = Math.floor(u), [r, g, b] = [0, 1, 2].map((k) => mix(INK[i][k], INK[i + 1][k], u - i));
    if (Math.max(r, g, b) > 12) d.setPixel(p % W, Math.floor(p / W), Math.floor(r), Math.floor(g), Math.floor(b));
  }
}
