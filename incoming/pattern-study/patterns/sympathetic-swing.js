// ===== Patternflow pattern =====
// Title:   Sympathetic Swing
// Family:  hung-lamps
// Idea:    draft
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 822, sheet 824
// Round:   824
// ===============================
// @matrix 64x128
// @knobs Low=-1..1, Long=0..4, Rank=0..1, Bars=0.06..1
// Buttons: K1 tap knocks the lamps apart
//
const W = 64, H = 128, N = 10;
const { max, min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136;
const SIZE = [256, 140, 384, 102, 230, 486, 128, 282, 90, 358], CUTS = [4, 3, 5, 3, 4, 6, 3, 5, 3, 5];
const SWING = [2880, 2100, 350], REACH = [38, 50]; // 2^24 to a turn, in a 1024th of a second
const HOME = [[17, 36], [47, 92]];
const LAMP = 2176, NEAR = 154; // how broad a lamp is, and how soft an edge is at the foot of a wall, 256 to an LED
const FAR = [737, 3359, 7782], TALL = 461; // how far a shadow reaches from the foot of a wall with K1 down, in the middle and up, for as far as the lamp is, 4096 to one, and how tall a wall is, 1024 to one
const INK = [[150, 240, 200], [115, 15, 70]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0,
    seed: Math.floor(Math.random() * 4294967296) >>> 0, ph: new Int32Array(4), u: [0, 0], v: [0, 0], taps: 0,
    wall: [], lamp: [[0, 0], [0, 0]], lit: [new Uint8Array(W * H), new Uint8Array(W * H)],
    fall: new Int32Array(194), soft: new Int32Array(257), rec: new Int32Array(320), gx: new Int32Array(W), gy: new Int32Array(H), fa: new Int32Array(W),
  };
  for (let i = 0, v = 32768; i < 194; i++) s.fall[i] = v >> 1, v = (v * 63570) >> 16;
  for (let i = 0; i <= 256; i++) s.soft[i] = (i * i * (768 - 2 * i)) >> 16;
  for (let i = 0; i < 320; i++) s.rec[i] = div(524288, i * 8 + 4);
  const a = deal(s, 65536), b = deal(s, 65536), c = deal(s, 65536), d = deal(s, 65536), e = deal(s, N);
  for (let i = 0; i < 4; i++) s.ph[i] = deal(s, 65536) * 256;
  for (let i = 0; i < N; i++) {
    const turn = ((i * 25034 + c) & 65535) >> 1, to = turn > 20000 ? 32768 : 0;
    s.wall.push({ x: -1024 + ((((i * 49472 + a) & 65535) * 18432) >> 16), y: div((2 * i + 1) * 16896, N) - 512 + ((((i * 40503 + b) & 65535) - 32768) * 2304 >> 16),
      turn, by: to + 2700 - turn, sway: ((i * 13 + 5) & 7) + 6, size: SIZE[(i + e) % N], cuts: CUTS[(i + e) % N], tall: 720 + ((((i * 47972 + d) & 65535) * 600) >> 16), rx: 0, ry: 0, fx: 0, fy: 0, c: 0, s: 0, l: 0, h: 0 });
  }
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = Math.imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return (((h >>> 8) & 65535) * n) >>> 16;
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  for (let i = 0; i < 3; i++) s.ph[i] = (s.ph[i] + SWING[i] * t) & 0xffffff;
  s.ph[3] = (s.ph[3] + 90 * t) & 0xffffff; // three minutes
  const a = s.ph[0] >> 8, b = s.ph[1] >> 8, e = s.ph[2] >> 8, slow = s.ph[3] >> 8;
  if (input && input.btnPressed && input.btnPressed[0]) {
    const x = sine((a + 16384) & 65535) * sine((e + 16384) & 65535) < 0 ? -1 : 1, y = sine((b + 16384) & 65535) * sine((e + 16384) & 65535) < 0 ? -1 : 1;
    s.v[0] += x * 20000, s.v[1] += y * 26000;
  }
  for (let n = t; n > 0; n -= 8) { // a 128th of a second at a time
    const h = min(8, n);
    for (let i = 0; i < 2; i++) {
      s.v[i] = clip(s.v[i] - (((s.u[i] * 3 + s.v[i] * 2) * h) >> 10), -40000, 40000);
      s.u[i] += (s.v[i] * h) >> 10;
    }
  }
  for (let i = 0; i < 2; i++) if (abs(s.v[i]) < 130 && abs(s.u[i]) < 130) s.u[i] = s.v[i] = 0;
  const ga = sine((e + 16384) & 65535), gb = sine(e);
  for (let i = 0; i < 2; i++) {
    const p = i ? b : a, r = REACH[i] * 256;
    s.lamp[0][i] = HOME[0][i] * 256 + ((((ga * sine(p)) >> 14) * r) >> 14) + s.u[i];
    s.lamp[1][i] = HOME[1][i] * 256 + ((((gb * sine((p + 16384) & 65535)) >> 14) * r) >> 14) - s.u[i];
  }
  const k1 = s.k[0] - 32768, k2 = s.k[1] >> 4, k3 = s.k[2] >> 4, k4 = s.k[3] >> 4; // 4096 to all
  s.z = TALL + div(TALL * 4096, k1 < 0 ? FAR[1] + (((FAR[1] - FAR[0]) * (k1 >> 3)) >> 12) : FAR[1] + (((FAR[2] - FAR[1]) * (k1 >> 3)) >> 12)); // how high the lamps hang, 1024 to one
  s.bar = 256 - ((k4 * 200) >> 12);
  const long = 128 + ((k2 * 3686) >> 12) + ((((k2 * k2) >> 12) * 1230) >> 12); // 256 to one
  for (let i = 0; i < N; i++) {
    const w = s.wall[i], c = 4096 - k3;
    w.fx = w.x + (((32 * 256 - w.x) * k3) >> 12), w.fy = w.y + (((div((2 * i + 1) * 16384, N) - w.y) * k3) >> 12);
    const sway = (sine((slow * w.sway + i * 9000) & 65535) * 5000) >> 14, turn = w.turn + ((w.by * k3 + sway * c) >> 12);
    w.c = sine((turn + 16384) & 65535), w.s = sine(turn & 65535);
    w.l = max(24, ((w.size + (((560 - w.size) * k3) >> 12)) * long) >> 8), w.h = (TALL * (w.tall + (((700 - w.tall) * k3) >> 12))) >> 10;
  }
}

function cast(s, lit, lx, ly) {
  const { soft, rec } = s, Z = s.z, bar = s.bar, gap = (256 - bar) >> 1;
  lit.fill(255);
  const I = (v) => (v >> 8) * bar + clip((v & 255) - gap, 0, bar);
  for (const w of s.wall) {
    let nx = -w.s, ny = w.c, D = ((lx - w.fx) * nx + (ly - w.fy) * ny) >> 14;
    if (D < 0) D = -D, nx = -nx, ny = -ny;
    if (D < 16) continue;
    const L = w.l, sl = ((lx - w.fx) * w.c + (ly - w.fy) * w.s) >> 14, Q = min(65535, div(D * w.h, Z - w.h)), wq = 256 + ((Q * 22) >> 6), half = wq >> 1, rq = div(1 << 24, wq), M = div(65536, 1536 + (L * 3 >> 3));
    // where it can be at all, a little more than that
    const dq = -nx / 64, eq = -ny / 64, ds = w.c / 64, es = w.s / 64, X0 = 128 - w.fx, Y0 = 128 - w.fy, q0 = -(X0 * nx + Y0 * ny) / 16384, s0 = (X0 * w.c + Y0 * w.s) / 16384;
    const A = sl - L - LAMP, B = sl + L + LAMP;
    const planes = [[q0 + 128, dq, eq], [Q + half - q0, -dq, -eq], [-(D * (s0 - L - NEAR) + q0 * A), -(D * ds + dq * A), -(D * es + eq * A)], [D * (s0 + L + NEAR) + q0 * B, D * ds + dq * B, D * es + eq * B]];
    for (let y = 0; y < H; y++) {
      let from = 0, to = W - 1;
      for (const [c, cx, cy] of planes) {
        const at = c + cy * y;
        if (cx > 1e-3) { const b = -at / cx; if (b > from + 1) from = b > W ? W : Math.floor(b) - 1; }
        else if (cx < -1e-3) { const b = -at / cx; if (b < to - 1) to = b < -1 ? -1 : Math.floor(b) + 2; }
        else if (at < -600) to = -1;
      }
      if (from > to) continue;
      const X = from * 256 + X0, Y = y * 256 + Y0;
      let q22 = -(X * nx + Y * ny), s22 = X * w.c + Y * w.s;
      for (let x = from, i = y * W + from; x <= to; x++, i++, q22 -= 256 * nx, s22 += 256 * w.c) {
        const q = q22 >> 14, near = clip(q + 128, 0, 256), over = Q - q;
        if (!near || over <= -half || !lit[i]) continue;
        const u = div(D << 12, D + max(0, q)), at = sl + ((((s22 >> 14) - sl) * u) >> 12), hw = (LAMP * (4096 - u) + NEAR * u) >> 12, m = L - abs(at);
        if (m <= -hw) continue;
        let a = m >= hw ? 256 : soft[clip(128 + ((m * rec[hw >> 3]) >> 12), 0, 256)];
        if (over < half) a = (a * soft[128 + ((over * rq) >> 17)]) >> 8;
        if (bar < 256) { const p = ((at * M) >> 8) + 128, b = max(1, (hw * M) >> 9); a = (a * min(256, div((I(p + b) - I(p - b)) << 8, 2 * b))) >> 8; }
        a = (a * near) >> 8;
        lit[i] = (lit[i] * (256 - a)) >> 8;
      }
    }
  }
}
function stand(s) { // the walls themselves, from above
  const [la, lb] = s.lit, bar = s.bar, gap = (256 - bar) >> 1;
  const I = (v) => (v >> 8) * bar + clip((v & 255) - gap, 0, bar);
  for (const w of s.wall) {
    const flat = abs(w.c) >= abs(w.s), M = div(65536, 1536 + (w.l * 3 >> 3)), b = max(1, (128 * M) >> 9);
    const reach = (w.l * (flat ? abs(w.c) : abs(w.s))) >> 14, mid = flat ? w.fx : w.fy, end = flat ? W : H, wide = flat ? H : W;
    const slope = flat ? div(w.s << 12, w.c) : div(w.c << 12, w.s);
    for (let i = max(0, (mid - reach - 128) >> 8), z = min(end - 1, (mid + reach + 128) >> 8); i <= z; i++) {
      const on = i * 256 + 128 - mid, c = (flat ? w.fy : w.fx) + ((on * slope) >> 12);
      for (let j = (c >> 8) - 1; j <= (c >> 8) + 1; j++) {
        if (j < 0 || j >= wide) continue;
        const X = flat ? on : j * 256 + 128 - w.fx, Y = flat ? j * 256 + 128 - w.fy : on;
        const d = abs((Y * w.c - X * w.s) >> 14), at = (X * w.c + Y * w.s) >> 14;
        let a = (clip(290 - d, 0, 256) * clip(w.l - abs(at) + 128, 0, 256)) >> 8;
        if (bar < 256) { const p = ((at * M) >> 8) + 128; a = (a * min(256, div((I(p + b) - I(p - b)) << 8, 2 * b))) >> 8; }
        const o = flat ? j * W + i : i * W + j;
        la[o] = (la[o] * (256 - a)) >> 8, lb[o] = (lb[o] * (256 - a)) >> 8;
      }
    }
  }
}
function pool(s, v) { // how bright a lamp is so far off, 16384 right under it
  const d = v >> 4, q = d * d, i = min(192, q >> 15);
  return s.fall[i] + (((s.fall[i + 1] - s.fall[i]) * ((q >> 7) & 255)) >> 8);
}

export function draw(display, params) {
  const s = params.st, { lamp, lit, gx, fa } = s, [A, B] = lit;
  cast(s, A, lamp[0][0], lamp[0][1]), cast(s, B, lamp[1][0], lamp[1][1]), stand(s);
  for (let x = 0; x < W; x++) gx[x] = pool(s, x * 256 + 128 - lamp[0][0]), fa[x] = pool(s, x * 256 + 128 - lamp[1][0]);
  for (let y = 0, i = 0; y < H; y++) {
    const ya = pool(s, y * 256 + 128 - lamp[0][1]), yb = pool(s, y * 256 + 128 - lamp[1][1]);
    for (let x = 0; x < W; x++, i++) {
      const a = (A[i] * (2200 + ((((gx[x] * ya) >> 14) * 1896) >> 14))) >> 8, b = (B[i] * (2200 + ((((fa[x] * yb) >> 14) * 1896) >> 14))) >> 8;
      display.setPixel(x, y, min(255, (INK[0][0] * a + INK[1][0] * b) >> 12), min(255, (INK[0][1] * a + INK[1][1] * b) >> 12), min(255, (INK[0][2] * a + INK[1][2] * b) >> 12));
    }
  }
}
