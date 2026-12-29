// ===== Patternflow pattern =====
// Title:   Molecular Chaos
// Family:  molecularchaos
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Runs=0..1, Width=0..4, Share=-1..1, Hair=0.06..1
// Buttons: K4 tap combs every run into line with one of them
const W = 64, H = 128, N = 5, ONE = 1 << 20, SPAN = 70 * 256, EDGE = -3 * 256, SPEED = 580, MOST = 160;
const MASS = [10, 1, 7, 1, 12]; // three heavy ones and two light ones between them
const EVEN = [72, 72, 72, 72, 72], PLAIN = [112, 40, 80, 32, 96], LORD = [6, 4, 340, 4, 6]; // how they share the width
const LOW = [0, 0, -256, 15], HIGH = [256, 1024, 256, 256];
const INKS = [[[0, 0, 0], [0, 30, 36], [0, 104, 110], [40, 200, 180], [226, 255, 240]], [[0, 0, 0], [44, 32, 22], [138, 108, 76], [230, 200, 150], [255, 250, 236]]]; // on its way to the right, and to the left
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const until = (gap, r) => (r > 0 ? Math.floor(max(0, gap) * 65536 / r) : 1 << 30); // how long a gap lasts that closes at r

function run(s, c, left) { // the whole of one run from when they were all alike, 65536 to 1.05 s
  const { x, v } = s, d = ((c - s.from) * s.hair) >> 5;
  for (let i = 0; i < N; i++) x[i] = s.x0[i], v[i] = s.v0[i] + ((d * s.lean[i]) >> 8);
  for (let n = 0; n < MOST; n++) {
    let soon = left, who = -1, t = until(x[0], -v[0]);
    if (t < soon) soon = t, who = 0;
    t = until(ONE - x[N - 1], v[N - 1]);
    if (t < soon) soon = t, who = N;
    for (let i = 1; i < N; i++) { t = until(x[i] - x[i - 1], v[i - 1] - v[i]); if (t < soon) soon = t, who = i; }
    for (let i = 0; i < N; i++) x[i] += Math.floor(v[i] * soon / 65536);
    left -= soon;
    if (who < 0) return;
    if (who === 0) v[0] = -v[0];
    else if (who === N) v[N - 1] = -v[N - 1];
    else { // nothing is lost when two of them meet
      const a = who - 1, both = (2 * (MASS[a] * v[a] + MASS[who] * v[who]) / (MASS[a] + MASS[who])) | 0;
      v[a] = both - v[a], v[who] = both - v[who];
    }
  }
}
const row = (s, y) => ((((y - 64) * 256 + (s.tall >> 1) + s.tall * 200) / s.tall | 0) - 200) * s.tall; // which run is seen there, 256 to a line
function comb(s) { // every run takes after one of them, and from there they part again
  const y = 8 + roll(s, 112), c = row(s, y);
  run(s, c, s.since >> 4);
  let e = 0;
  for (let i = 0; i < N; i++) e += MASS[i] * (s.v[i] >> 9) * (s.v[i] >> 9);
  const now = max(1, root((e / 31) | 0));
  for (let i = 0; i < N; i++) s.x0[i] = clip(s.x[i], 0, ONE), s.v0[i] = (s.v[i] * SPEED / now) | 0, s.lean[i] = (128 + roll(s, 129)) * (roll(s, 2) ? 1 : -1);
  s.from = c, s.since = 0;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { x: ints(N), v: ints(N), x0: ints(N), v0: ints(N), lean: ints(N), wide: ints(N), k: ints(4), ink: ints(512), line: ints(W * 3), from: 0, since: 0, tall: 256, hair: 0, room: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) {
    const b = 255 - ((i * 243) >> 8), lit = (b * b * 1023 / 65025) | 0, j = lit >> 8, f = lit & 255, ramp = INKS[z];
    for (let c = 0; c < 3; c++) s.ink[z * 256 + i] = s.ink[z * 256 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[j + 1][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.x0[i] = (((i * 256 + 50 + roll(s, 156)) * ONE) / (N * 256)) | 0, s.v0[i] = (80000 + roll(s, 260000)) * (roll(s, 2) ? 1 : -1);
  comb(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, wide } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.tall = 256 + ((k[0] * k[0] * 34) >> 8), s.hair = 172 + k[3] * 3 / 2 | 0;
  const all = k[1] < 512 ? 1434 + ((k[1] * 9318) >> 9) : 10752 + (((k[1] - 512) * 4659) >> 9), to = k[2] < 0 ? EVEN : LORD, far = abs(k[2]);
  let sum = 0;
  for (let i = 0; i < N; i++) sum += wide[i] = PLAIN[i] * 256 + (to[i] - PLAIN[i]) * far;
  s.room = SPAN;
  for (let i = 0; i < N; i++) wide[i] = 200 + ((((wide[i] >> 4) * (all - 1000)) / (sum >> 4)) | 0), s.room -= wide[i];
  s.since += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.since >= 4000000 || input && input.btnPressed && input.btnPressed[3]) comb(s);
}
export function draw(display, params) {
  const s = params.st, { x, v, wide, ink, line } = s;
  for (let y = 0, was = 1 << 30; y < H; y++) {
    const c = row(s, y);
    if (c !== was) {
      run(s, c, s.since >> 4), line.fill(0), was = c;
      for (let i = 0, off = EDGE; i < N; i++) {
        const w = wide[i], a = off + (((x[i] >> 8) * s.room) >> 12), b = a + w, per = (16711680 / w) | 0, right = v[i] > 0;
        off += w;
        for (let u = max(0, a >> 8), end = min(W, (b + 255) >> 8); u < end; u++) {
          const l = max(a, u * 256), r = min(b, u * 256 + 256), f = ((((l + r) >> 1) - a) * per) >> 16, lit = ink[right ? 255 - f : 256 + f], o = u * 3; // it is bright in front and goes dark towards its back
          line[o] += ((lit >> 16) * (r - l)) >> 8, line[o + 1] += (((lit >> 8) & 255) * (r - l)) >> 8, line[o + 2] += ((lit & 255) * (r - l)) >> 8;
        }
      }
    }
    for (let u = 0, o = 0; u < W; u++, o += 3) display.setPixel(u, y, min(255, line[o]), min(255, line[o + 1]), min(255, line[o + 2]));
  }
}
