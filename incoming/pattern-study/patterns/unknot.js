// ===== Patternflow pattern =====
// Title:   Unknot
// Family:  light
// Idea:    A closed band of thin light hangs in the dark and slowly winds round itself. You see through it, so wherever it folds or turns its edge to you its light piles up and burns white. However far it winds, it never ties.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 690; a twisted closed curve swept by a cupped cross-section, its area scattered as points of light into one buffer, so that folds brighten by themselves
// Round:   690
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Curl=0..4, Taper=-1..1, Lamp=-1..1
//
// Knob 1: Twist. How far the band is wound round itself: an open ring at -1, wound close at 1.
// Knob 2: Curl. How it is cupped across: flat as a ribbon at 0, rolled like a petal at 4.
// Knob 3: Taper. Where its width goes: one even band at -1, a broad sail and a thread at 1.
// Knob 4: Lamp. Walks the lamp round it, half a turn back at -1 and half a turn on at 1.
// Buttons: K1 tap unwinds it and winds it the other way, on a soft spring, and it stays so until the next.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const M = 80, J = 7; // places along the band, and across it
// each light from its dimmest to its brightest, and the brightest only comes where the band lies over itself: on the lamp's side, jade and later ice, and on the other, rose and later ember
const NEAR = [[0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6], [0x000000, 0x061c30, 0x1c4e78, 0x6aa4c4, 0xcce4ec, 0xfffcf4]];
const AWAY = [[0x000000, 0x2c0c10, 0x84303a, 0xe07c74, 0xffd0b8], [0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490]];
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000, 357000, 6100000, -3700000], CLOCKS = PACE.length;

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), s = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = s, SIN[i + 512] = -s;
}
// the sine of an angle in 65536ths of a turn
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
const ROOTS = Uint16Array.from({ length: 1024 }, (_, i) => root(i * 4194304));
// the root of a number to one part in five hundred, from its ten highest bits
const len = (v) => { const z = Math.clz32(v) & 30; return v ? ROOTS[(v << z) >>> 22] >> (z >> 1) : 1; };
// between two colours, 256 to the whole way, and a colour from a row of them
const blend = (a, b, t) => { let c = 0; for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((a >> s) & 255) * (256 - t) + ((b >> s) & 255) * t) >> 8); return c; };
function pot(P, v) { const n = P.length - 1, k = Math.min(n - 1, (v * n) >> 8); return blend(P[k], P[k + 1], clip(v * n - k * 256, 0, 256)); }
const RAMP = [...NEAR, ...AWAY].map((P) => Uint32Array.from({ length: 256 }, (_, i) => pot(P, i)));
// how the light at a place shows, level by level: it never quite fills up, so a fold keeps its shading
const TONE = new Uint8Array(4096);
for (let i = 0, e = 16711680; i < 4096; i++, e -= Math.floor(e / 225)) TONE[i] = (16711680 - e) >> 16;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({
  ph: new Uint32Array(CLOCKS), acc: 0, want: [0, 512, 0, 15], is: [0, 512, 0, 15], hand: 1, wind: 4096, spin: 0, box: [0, 0, 0, 0],
  P: new Int32Array(M * 9), G: new Int32Array(M), V: new Int32Array(M * J), F: new Int32Array(M * J), S: new Uint32Array(N), INK: new Uint32Array(256), GLOW: new Uint32Array(256),
});
const wander = (s, i, by) => ((sin16(s.ph[i] >>> 16) * 5 + sin16(s.ph[i + 1] >>> 16) * 3) * by) >> 17; // up to by, either way
function follow(s, by) {
  for (let i = 0; i < 4; i++) { const r = i === 1 ? 2 * by : by; s.is[i] += clip(s.want[i] - s.is[i], -r, r); }
}
function step(s) {
  follow(s, 6);
  for (let k = 0; k < CLOCKS; k++) s.ph[k] = s.ph[k] + PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  s.spin += ((s.hand * 4096 - s.wind) * 3 - s.spin * 100) >> 10, s.wind += s.spin >> 2;
}
// where the band is. P holds nine numbers for each place along it, 256ths of an LED: its middle, then the way across it, then the way it is cupped
function shape(s) {
  const [k1, k2, k3, k4] = s.is, { ph, P, G, V, F, box } = s;
  const spin = ph[0] >>> 16, tw = (((k1 < 0 ? 22000 + ((k1 * 19000) >> 8) : 22000 + ((k1 * 18000) >> 8)) + wander(s, 1, 8000)) * s.wind) >> 12;
  const wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >>> 16;
  // an end of it stays a while where it lies open to the eye and is soon past where it would come to a point
  const top0 = spin + tw, foot0 = spin - tw, top1 = top0 - ((3400 * sin16(2 * top0)) >> 14), foot1 = foot0 - ((3400 * sin16(2 * foot0)) >> 14), mid = (top1 + foot1) >> 1, half = (top1 - foot1) >> 1;
  const wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(s, 4, 130), high = 3200 + wander(s, 5, 300), far = 4000 + wander(s, 2, 460); // 64ths of an LED; 4096 is as near as it was made
  const b1 = wander(s, 6, 900), b2 = wander(s, 8, 520), b3 = wander(s, 10, 700);
  const lean = wander(s, 7, 2600), cr = cos16(lean), sr = sin16(lean), tip = wander(s, 9, 2600), cp = cos16(tip), sp = sin16(tip);
  const heavy = 87 + ((k3 * (k3 < 0 ? 87 : 34)) >> 8), base = 148 + ((k3 * (k3 < 0 ? 0 : -8)) >> 8), cup = (k2 * 5) >> 4; // 16ths of an LED, and 256ths
  const at = ph[11] >>> 16, roll = ph[12] >>> 16, f1 = ph[15] >>> 16, f2 = ph[16] >>> 16;
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < M; i++) {
    const a0 = ((i * 65536) / M) | 0, a = a0 + ((1500 * sin16(2 * a0) - 1400 * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const th = mid + ((half * u) >> 14) + ((((wave * uu) >> 14) * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const near = (((34078720 / (8320 - z1)) | 0) * far) >> 12, o = i * 9; // nearer is larger, 4096 to one
    mx += P[o] = (x1 * near) >> 10, my += P[o + 1] = (y2 * near) >> 10, mz += P[o + 2] = (z1 * near) >> 10;
    // nearer is brighter, and some of the light runs round the band
    G[i] = clip(238 + ((P[o + 2] * 5) >> 10) + (((sin16(a + f1) + sin16(2 * a + f2)) * 84) >> 15), 80, 340);
  }
  mx = (mx / M) | 0, my = (my / M) | 0, mz = (mz / M) | 0;
  let left = 1 << 24, right = -left, top = left, foot = -left;
  for (let i = 0; i < M; i++) {
    const o = i * 9, p = ((i + M - 1) % M) * 9, q = ((i + 1) % M) * 9, a = ((i * 65536) / M) | 0;
    const dx = (P[q] - P[p]) >> 2, dy = (P[q + 1] - P[p + 1]) >> 2, dz = (P[q + 2] - P[p + 2]) >> 2, l = len(dx * dx + dy * dy + dz * dz) || 1;
    const tx = ((dx << 12) / l) | 0, ty = ((dy << 12) / l) | 0, tz = ((dz << 12) / l) | 0; // Q12
    // away from the middle of it, less what of that runs along it; and the third way
    const ex = (P[o] - mx) >> 3, ey = (P[o + 1] - my) >> 5, ez = (P[o + 2] - mz) >> 3, d = (ex * tx + ey * ty + ez * tz) >> 12;
    const e0 = ex - ((d * tx) >> 12), e1 = ey - ((d * ty) >> 12), e2 = ez - ((d * tz) >> 12), m = len(e0 * e0 + e1 * e1 + e2 * e2) || 1;
    const ux = ((e0 << 12) / m) | 0, uy = ((e1 << 12) / m) | 0, uz = ((e2 << 12) / m) | 0, vx = (ty * uz - tz * uy) >> 12, vy = (tz * ux - tx * uz) >> 12, vz = (tx * uy - ty * ux) >> 12;
    // where it comes straight at the eye it draws in and goes dim, or its whole width would pile up there
    // it turns inside out as it goes, like a ring of smoke
    const phi = roll + ((5200 * sin16(a + at)) >> 14), c = cos16(phi), n = sin16(phi), t2 = (tz * tz) >> 12, t4 = (t2 * t2) >> 12, w = ((base + ((heavy * sin16(a + at)) >> 14)) * (8192 - (((t2 + t4) * 7) >> 3))) >> 13, h = (w * cup) >> 8;
    G[i] = (G[i] * (4096 - (t2 >> 1))) >> 12;
    P[o + 3] = (((c * ux + n * vx) >> 14) * w) >> 8, P[o + 4] = (((c * uy + n * vy) >> 14) * w) >> 8, P[o + 5] = (((c * uz + n * vz) >> 14) * w) >> 8;
    P[o + 6] = (((c * vx - n * ux) >> 14) * h) >> 8, P[o + 7] = (((c * vy - n * uy) >> 14) * h) >> 8, P[o + 8] = (((c * vz - n * uz) >> 14) * h) >> 8;
    // its two edges, its middle and halfway to them, for the room it takes: no more than a sixteenth of the cup is left out
    for (let v = -256; v <= 256; v += 128) {
      const g = ((v * v) >> 8) - 102, x = P[o] + ((P[o + 3] * v + P[o + 6] * g) >> 8), y = P[o + 1] + ((P[o + 4] * v + P[o + 7] * g) >> 8);
      left = Math.min(left, x), right = Math.max(right, x), top = Math.min(top, y), foot = Math.max(foot, y);
    }
  }
  // it hangs in the middle of the panel and never leaves it
  const fit = Math.min(4500, (60293120 / (right - left)) | 0, (124518400 / (foot - top)) | 0), ox = 8064 - ((((left + right) >> 1) * fit) >> 12), oy = 16256 - ((((top + foot) >> 1) * fit) >> 12);
  for (let k = 0; k < M * 9; k++) P[k] = (P[k] * fit) >> 12;
  for (let o = 0; o < M * 9; o += 9) P[o] += ox, P[o + 1] += oy;
  box[0] = Math.max(1, (((left * fit) >> 12) + ox - 512) >> 8), box[1] = Math.min(W - 2, (((right * fit) >> 12) + ox + 1024) >> 8);
  box[2] = Math.max(1, (((top * fit) >> 12) + oy - 512) >> 8), box[3] = Math.min(H - 2, (((foot * fit) >> 12) + oy + 1024) >> 8);
  // the lamp goes round it in two and a half minutes, and by hand
  const go = (ph[13] >>> 16) + wander(s, 11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(s, 9, 2600);
  const lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  // how much light each place gives off: its area, by how it faces the lamp, on the side the eye sees
  for (let i = 0; i < M; i++) {
    const o = i * 9, p = ((i + M - 1) % M) * 9, q = ((i + 1) % M) * 9;
    for (let j = 0; j < J; j++) {
      const v = (((j * 256) / 3) | 0) - 256, g = ((v * v) >> 8) - 102;
      const ax = (P[q] - P[p] + (((P[q + 3] - P[p + 3]) * v + (P[q + 6] - P[p + 6]) * g) >> 8)) >> 1, ay = (P[q + 1] - P[p + 1] + (((P[q + 4] - P[p + 4]) * v + (P[q + 7] - P[p + 7]) * g) >> 8)) >> 1, az = (P[q + 2] - P[p + 2] + (((P[q + 5] - P[p + 5]) * v + (P[q + 8] - P[p + 8]) * g) >> 8)) >> 1;
      const bx = P[o + 3] + ((P[o + 6] * v) >> 7), by = P[o + 4] + ((P[o + 7] * v) >> 7), bz = P[o + 5] + ((P[o + 8] * v) >> 7);
      const nx = clip((ay * bz - az * by) >> 10, -32767, 32767), ny = clip((az * bx - ax * bz) >> 10, -32767, 32767), nz = clip((ax * by - ay * bx) >> 10, -32767, 32767);
      const l = len(nx * nx + ny * ny + nz * nz), d = ((nx * lx + ny * ly + nz * lz) >> 14) * (nz < 0 ? -1 : 1), k = j % (J - 1) ? G[i] : G[i] >> 2;
      V[i * J + j] = (((Math.max(0, d + ((l * 38) >> 8)) * 5) >> 2) * k) >> 4, F[i * J + j] = (((Math.max(0, ((l * 90) >> 8) - d) * 5) >> 2) * k) >> 4;
    }
  }
}
// the light of it, scattered: about an LED from one point to the next, each shared out among the four LEDs it falls between
const C = new Int32Array(9), L = new Uint32Array(J * 8);
const part = (v, r) => (v < 0 ? -((-v * r) >> 13) : (v * r) >> 13);
function cast(s) {
  const { P, V, F, S } = s;
  S.fill(0);
  for (let i = 0; i < M; i++) {
    const o = i * 9, e = (i + 1) % M, q = e * 9;
    // how many lines of points to the next place, and how many points between two places across
    let far = 0, wide = 0;
    for (let k = 0; k < 2; k++) {
      const a = P[q + k] - P[o + k], b = P[q + 3 + k] - P[o + 3 + k], g = ((P[q + 6 + k] - P[o + 6 + k]) * 154) >> 8;
      far = Math.max(far, Math.abs(a + g + b), Math.abs(a + g - b)), wide = Math.max(wide, Math.abs(P[o + 3 + k]) + Math.abs(P[o + 6 + k]));
    }
    const n = clip((far + 150) >> 8, 1, 10), m = clip((wide + 384) / 768 | 0, 1, 8), rec = (8192 / (3 * m * n)) | 0, r0 = (8192 / m) | 0, r1 = (32768 / (3 * m)) | 0, r2 = (65536 / (9 * m * m)) | 0;
    // the light of each point in a line, the same for them all: both sides in one word, sixteen bits each
    const each = (A, j) => Math.min(4095, (((A[i * J + j] + A[e * J + j]) >> 4) * rec) >> 11);
    for (let j = 0, k = 0, v = each(V, 0), f = each(F, 0); j < J - 1; j++) {
      const v1 = each(V, j + 1), f1 = each(F, j + 1), sv = part(v1 - v, r0), sf = part(f1 - f, r0);
      for (let c = 0, p = (v + (sv >> 1)) * 65536 + f + (sf >> 1); c < m; c++) L[k++] = p, p += sv * 65536 + sf;
      v = v1, f = f1;
    }
    for (let k = 0; k < n; k++) {
      const t = (((2 * k + 1) * 128) / n) | 0;
      for (const c of [0, 1, 3, 4, 6, 7]) C[c] = P[o + c] + (((P[q + c] - P[o + c]) * t) >> 8);
      // across it the place goes by a square, so two sums a point; 65536 to an LED
      const hx = (C[6] * r2) >> 7, hy = (C[7] * r2) >> 7, gx = ((C[3] - 2 * C[6]) * r1) >> 7, gy = ((C[4] - 2 * C[7]) * r1) >> 7;
      let dx = gx + hx, dy = gy + hy, x = ((C[0] - C[3]) << 8) + ((C[6] * 614) >> 2) + (gx >> 1) + (hx >> 3), y = ((C[1] - C[4]) << 8) + ((C[7] * 614) >> 2) + (gy >> 1) + (hy >> 3);
      for (let c = 0; c < 6 * m; c++) {
        const p = L[c], at = (y >> 16) * W + (x >> 16), fx = (x >> 14) & 3, fy = (y >> 14) & 3, b = p * fx, a = p * 4 - b, up = 4 - fy;
        S[at] += ((a * up) >>> 4) & 0xfff0fff, S[at + 1] += ((b * up) >>> 4) & 0xfff0fff, S[at + W] += ((a * fy) >>> 4) & 0xfff0fff, S[at + W + 1] += ((b * fy) >>> 4) & 0xfff0fff;
        x += dx, y += dy, dx += hx, dy += hy;
      }
    }
  }
}
// the two lights go from one pair to the other and back in three minutes and a third
function dye(s) {
  const t = 128 + (sin16(s.ph[14] >>> 16) >> 7);
  for (let i = 0; i < 256; i++) s.INK[i] = blend(RAMP[0][i], RAMP[1][i], t), s.GLOW[i] = blend(RAMP[2][i], RAMP[3][i], t);
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) for (let k = 0; k < CLOCKS; k++) s.ph[k] = rnd32();
  if (input && input.btnPressed && input.btnPressed[0]) s.hand = -s.hand;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  shape(s), cast(s), dye(s);
}
export function draw(display, params) {
  const { S, INK, GLOW, box: [x0, x1, y0, y1] } = params.st;
  for (let y = y0; y <= y1; y++) for (let x = x0, o = y * W + x; x <= x1; x++, o++) {
    // each LED runs a little into the ones beside it
    const l = S[o - 1], m = S[o + 1], n = S[o - W], q = S[o + W], v = S[o], any = l | m | n | q | v;
    if (!any) continue;
    // two lights to a word, and where one could run over into the other each is added up by itself
    const p = any & 0xc000c000 ? Math.min(65535, (((l >>> 16) + (m >>> 16) + (n >>> 16) + (q >>> 16)) >> 1) + (v >>> 16)) * 65536 + Math.min(65535, (((l & 65535) + (m & 65535) + (n & 65535) + (q & 65535)) >> 1) + (v & 65535)) : (((l + m + n + q) >>> 1) & 0x7fff7fff) + v;
    const a = INK[TONE[p >>> 20]], b = GLOW[TONE[(p >> 4) & 4095]];
    const r = Math.min(255, (a >> 16) + (b >> 16)), g = Math.min(255, ((a >> 8) & 255) + ((b >> 8) & 255)), u = Math.min(255, (a & 255) + (b & 255));
    if (r > 15 || g > 15 || u > 15) display.setPixel(x, y, r, g, u);
  }
}
