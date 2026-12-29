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
// @knobs Hair=-1..1, Width=0..4, Share=-1..1, Runs=0.06..1
// Buttons: K4 tap picks one run, and the others take after it
const W = 64, H = 128, N = 5, ONE = 1 << 20, SPAN = 100 * 256, SPEED = 520, MOST = 160, TERM = 3600000;
const MASS = [10, 1, 7, 1, 12]; // three heavy ones and two light ones between them
const EVEN = [72, 72, 72, 72, 72], PLAIN = [90, 20, 150, 16, 84], LORD = [5, 3, 344, 3, 5]; // how they share the width
const LOW = [-256, 0, -256, 15], HIGH = [256, 1024, 256, 256];
const INKS = [[[0, 0, 0], [0, 30, 36], [0, 104, 110], [40, 200, 180], [226, 255, 240]], [[0, 0, 0], [44, 32, 22], [138, 108, 76], [230, 200, 150], [255, 250, 236]]]; // on its way to the right, and to the left
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const until = (gap, r) => (r > 0 ? Math.floor(max(0, gap) * 65536 / r) : 1 << 30); // how long a gap lasts that closes at r

function run(s, h, c) { // the whole of one run from when they were all alike, 65536 to 1.05 s
  const { x, v } = s, d = ((c - h.from) * s.hair) >> 5;
  for (let i = 0; i < N; i++) x[i] = h.x[i], v[i] = h.v[i] + ((d * h.lean[i]) >> 8);
  for (let n = 0, left = h.since >> 4; n < MOST; n++) {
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
function row(s, y) { // which run is seen there: one line after another joins the line it is paired with, and then the pairs do
  const whole = s.join >> 8, turn = (((y >> whole + 1) * 5 + 3) * 29 & 63) * 4, n = whole + (turn < (s.join & 255) ? 1 : 0), low = (1 << n) - 1;
  return ((y & ~low | 22 & low) - 64) * 256;
}
const aside = (h, c) => h.base + (((c - h.from) * h.tilt) >> 8); // and how far to the side
function pick(s) { // one run is picked and the others take after it, and from there they part again
  const h = s.now, g = s.was, c = row(s, 24 + roll(s, 80)), at = aside(h, c);
  run(s, h, c);
  let e = 0;
  for (let i = 0; i < N; i++) e += MASS[i] * (s.v[i] >> 9) * (s.v[i] >> 9);
  const now = max(1, root((e / 31) | 0));
  for (let i = 0; i < N; i++) g.x[i] = clip(s.x[i], 0, ONE), g.v[i] = (s.v[i] * SPEED / now) | 0, g.lean[i] = (128 + roll(s, 129)) * (roll(s, 2) ? 1 : -1);
  g.base = ((at % (2 * SPAN)) + 2 * SPAN) % (2 * SPAN), g.tilt = (90 + roll(s, 110)) * (h.tilt > 0 ? -1 : 1), g.from = c, g.since = 0;
  s.now = g, s.was = h;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), set = () => ({ x: ints(N), v: ints(N), lean: ints(N), base: 0, tilt: 0, from: 0, since: 0 });
  const s = params.st = { x: ints(N), v: ints(N), wide: ints(N), k: ints(4), ink: ints(512), line: ints(W * 3), now: set(), was: set(), join: 0, hair: 0, room: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) {
    const b = 255 - ((i * 243) >> 8), lit = (b * b * 1023 / 65025) | 0, j = lit >> 8, f = lit & 255, ramp = INKS[z];
    for (let c = 0; c < 3; c++) s.ink[z * 256 + i] = s.ink[z * 256 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[j + 1][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.now.x[i] = (((i * 256 + 50 + roll(s, 156)) * ONE) / (N * 256)) | 0, s.now.v[i] = (80000 + roll(s, 260000)) * (roll(s, 2) ? 1 : -1);
  s.now.base = roll(s, 2 * SPAN), s.now.tilt = roll(s, 2) ? 1 : -1;
  pick(s), pick(s), s.now.since = 500000;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, wide } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.hair = k[0] < 0 ? ((k[0] + 256) * 220) >> 8 : 220 + ((k[0] * 400) >> 8), s.join = (k[3] - 15) * 1280 / 241 | 0;
  const all = k[1] < 512 ? 1500 + ((k[1] * 12934) >> 9) : 14434 + (((k[1] - 512) * 7000) >> 9), to = k[2] < 0 ? EVEN : LORD, far = abs(k[2]);
  let sum = 0;
  for (let i = 0; i < N; i++) sum += wide[i] = PLAIN[i] * 256 + (to[i] - PLAIN[i]) * far;
  s.room = SPAN;
  for (let i = 0; i < N; i++) wide[i] = 280 + ((((wide[i] >> 4) * (all - 1400)) / (sum >> 4)) | 0), s.room -= wide[i];
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.now.since += us, s.was.since += us;
  if (s.now.since >= TERM || input && input.btnPressed && input.btnPressed[3]) pick(s);
}
export function draw(display, params) {
  const s = params.st, { x, v, wide, ink, line, now, was } = s, news = 512 + ((now.since * 8 / 125) | 0); // the news of who was picked goes 250 lines a second
  for (let y = 0, last = 1 << 30, seen = null; y < H; y++) {
    const c = row(s, y), h = abs(c - now.from) <= news ? now : was;
    if (c !== last || h !== seen) {
      run(s, h, c), line.fill(0), last = c, seen = h;
      const at = aside(h, c);
      for (let m = Math.floor(at / SPAN); m * SPAN < at + W * 256; m++) for (let i = 0, off = 0; i < N; i++) { // its walls are mirrors
        const w = wide[i], z = off + (((x[i] >> 8) * s.room) >> 12), a = (m & 1 ? (m + 1) * SPAN - z - w : m * SPAN + z) - at, b = a + w, per = (16711680 / max(w, 1500)) | 0, right = v[i] > 0 === !(m & 1);
        off += w;
        for (let u = max(0, a >> 8), end = min(W, (b + 255) >> 8); u < end; u++) {
          const l = max(a, u * 256), r = min(b, u * 256 + 256), mid = (l + r) >> 1, lit = ink[right ? ((b - mid) * per) >> 16 : 256 + (((mid - a) * per) >> 16)], o = u * 3; // it is bright in front and goes dark towards its back
          line[o] += ((lit >> 16) * (r - l)) >> 8, line[o + 1] += (((lit >> 8) & 255) * (r - l)) >> 8, line[o + 2] += ((lit & 255) * (r - l)) >> 8;
        }
      }
    }
    for (let u = 0, o = 0; u < W; u++, o += 3) display.setPixel(u, y, min(255, line[o]), min(255, line[o + 1]), min(255, line[o + 2]));
  }
}
