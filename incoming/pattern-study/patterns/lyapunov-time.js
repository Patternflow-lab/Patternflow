// ===== Patternflow pattern =====
// Title:   Lyapunov Time
// Family:  hardrods
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Runs=0..2, Crowd=0..1, Lean=0.06..1
// Buttons: K2 tap picks one run, and the others take after it
const W = 64, H = 128, N = 5, ONE = 1 << 20, RING = 1 << 14, SPEED = 540, HAIR = 420, MOST = 160, AHEAD = 650000, SOON = 1800000, TERM = 4000000, TORN = 8;
const MASS = [10, 1, 13, 1, 9], ALL = 34; // three heavy ones and two light ones between them
const LOW = [-256, 0, 0, 15], HIGH = [256, 512, 256, 256];
const INKS = [[[0, 0, 0], [50, 50, 66], [132, 132, 152], [214, 212, 220], [255, 253, 250]], [[0, 0, 0], [70, 0, 28], [206, 14, 60], [255, 120, 96], [255, 240, 220]]]; // ahead of the picked one, and behind it
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const until = (gap, r) => (r > 0 ? Math.floor(max(0, gap) * 65536 / r) : 1 << 30); // how long a gap lasts that closes at r

function run(s, h, c) { // the whole of one run from when they were all alike, 65536 to 1.05 s
  const { x, v } = s, d = (c * HAIR) >> 5;
  for (let i = 0; i < N; i++) x[i] = h.x[i], v[i] = h.v[i] + ((d * h.lean[i]) >> 8);
  for (let n = 0, left = h.since >> 4; n < MOST; n++) {
    let soon = left, who = -1;
    for (let i = 0; i < N; i++) { // the last of them runs into the first again, there are no walls
      const j = i ? i - 1 : N - 1, t = until(x[i] - x[j] + (i ? 0 : ONE), v[j] - v[i]);
      if (t < soon) soon = t, who = i;
    }
    for (let i = 0; i < N; i++) x[i] += Math.floor(v[i] * soon / 65536);
    left -= soon;
    if (who < 0) return;
    const a = who ? who - 1 : N - 1, both = (2 * (MASS[a] * v[a] + MASS[who] * v[who]) / (MASS[a] + MASS[who])) | 0; // nothing is lost when two of them meet
    v[a] = both - v[a], v[who] = both - v[who];
  }
}
function row(s, y) { // which run is seen there: as there are fewer of them each takes up more lines
  return clip(64 + ((Math.floor((y - 64) * 256 / s.tall) * s.tall + (s.tall >> 1)) >> 8), 0, H - 1);
}
const kin = (s, y, h) => ((y - h.from) * s.deep) >> 2; // how unlike the picked one that run is, 256 to a line
const lay = (s, c) => (c * s.lean) >> 8; // and how far it is pushed over, 16384 to the ring
function pick(s) { // one run is picked and the others take after it, and from there they part again
  const h = s.now, g = s.was, y = row(s, 24 + roll(s, 80)), c = kin(s, y, h);
  run(s, h, c);
  let e = 0, on = 0;
  for (let i = 0; i < N; i++) on += MASS[i] * s.v[i];
  on = (on / ALL) | 0;
  for (let i = 0; i < N; i++) s.v[i] -= on; // and as many go one way as the other
  for (let i = 0; i < N; i++) e += MASS[i] * (s.v[i] >> 9) * (s.v[i] >> 9);
  const turns = Math.floor(s.x[0] / ONE) * ONE, now = max(1, root((e / ALL) | 0));
  const mid = roll(s, 3) * 2;
  for (let i = 0; i < N; i++) g.x[i] = s.x[i] - turns, g.v[i] = (s.v[i] * SPEED / now) | 0, g.lean[i] = (128 + roll(s, 129)) * (roll(s, 2) ? 1 : -1);
  g.base = (((g.x[mid] + g.v[mid]) >> 6) + roll(s, 3277) - 1638) & (RING - 1), g.from = y, g.since = AHEAD; // one of the heavy ones is to cross the middle of the panel
  s.now = g, s.was = h;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), set = () => ({ x: ints(N), v: ints(N), lean: ints(N), base: 0, from: 64, since: 0 });
  const s = params.st = { x: ints(N), v: ints(N), k: ints(4), ink: ints(512), line: new Uint8ClampedArray(W * 3), lead: ints(N), wall: [ints(N), ints(N)], now: set(), was: set(), tall: 256, lean: 0, span: 0, deep: 0, torn: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let z = 0; z < 2; z++) for (let i = 0; i < 256; i++) {
    const lit = 220 + ((i * 803) >> 8), j = lit >> 8, f = lit & 255, ramp = INKS[z];
    for (let c = 0; c < 3; c++) s.ink[z * 256 + i] = s.ink[z * 256 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[min(4, j + 1)][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.now.x[i] = (((i * 256 + 50 + roll(s, 156)) * ONE) / (N * 256)) | 0, s.now.v[i] = (80000 + roll(s, 260000)) * (roll(s, 2) ? 1 : -1);
  s.deep = 1024, pick(s), pick(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.tall = 8192 - ((k[1] * 31) >> 1), s.lean = k[3] - 15;
  s.span = 104 - ((k[2] * 70) >> 8), s.deep = 1024 + k[2] * 4; // how many LEDs the ring takes up, and as it is seen from further off so are the runs
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.now.since += us, s.was.since += us;
  if (s.now.since >= TERM || s.now.since > SOON && s.torn > TORN || input && input.btnPressed && input.btnPressed[1]) pick(s);
}
export function draw(display, params) {
  const s = params.st, { x, k, ink, line, wall, span } = s, news = 24 + (((s.now.since - AHEAD) / 2500) | 0), all = span * 256, reach = k[0] > 0 ? 256 + k[0] * 2 : 256, dim = (31457280 / (span * reach)) | 0; // the news of who was picked goes 400 lines a second
  for (let z = 0; z < 2; z++) { run(s, z ? s.was : s.now, 0); for (let i = 0; i < N; i += 2) wall[z][i] = x[i] >> 6; }
  s.torn = 0;
  for (let y = 0, last = -1, seen = -1; y < H; y++) {
    const at = row(s, y), z = abs(at - s.now.from) <= news ? 0 : 1, h = z ? s.was : s.now;
    if (at !== last || z !== seen) {
      const c = kin(s, at, h), off = h.base + lay(s, c), same = z === seen;
      run(s, h, c), line.fill(0), last = at, seen = z;
      for (let i = 0; i < N; i += 2) { // light goes from where the picked one has it to where this one has it, and the two light ones are not shown
        const a = wall[z][i], b = x[i] >> 6, wide = abs(clip(b - a, -RING, RING)), side = b > a ? 0 : 256, far = min(all - 256, (wide * reach >> 8) * span >> 6);
        const tail = k[0] < 0 ? max(384, (far * (256 + k[0])) >> 8) : max(256, far), front = (((a - off) & (RING - 1)) * span >> 6) + 8192 + (b > a ? far : -far), left = b > a ? front - tail : front;
        const lead = clip(b - a, -RING, RING);
        if (same && abs(lead - s.lead[i]) > 480 * s.tall >> 8) s.torn++; // lines next to each other no longer agree
        s.lead[i] = lead;
        for (let lo = left - Math.floor((left + tail) / all) * all; lo < W * 256; lo += all) {
          const hi = lo + tail, from = b > a ? hi - far : lo + far;
          for (let u = max(0, lo >> 8), end = min(W, (hi + 255) >> 8), o = u * 3; u < end; u++, o += 3) {
            const p = min(hi, u * 256 + 256) - max(lo, u * 256), tone = ink[side + min(255, ((abs(u * 256 + 128 - from) * dim >> 8) + wide * 5) >> 8)]; // the further apart the brighter
            line[o] += ((tone >> 16) - line[o]) * p >> 8, line[o + 1] += (((tone >> 8) & 255) - line[o + 1]) * p >> 8, line[o + 2] += ((tone & 255) - line[o + 2]) * p >> 8;
          }
        }
      }
    }
    for (let u = 0, o = 0; u < W; u++, o += 3) display.setPixel(u, y, line[o], line[o + 1], line[o + 2]);
  }
}
