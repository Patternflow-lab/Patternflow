// ===== Patternflow pattern =====
// Title:   Radiation Pressure
// Family:  radiationpressure
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Cut=0..1, Bounces=0..2, Girth=-1..1, Open=0.06..1
// Buttons: K3 tap strikes from another side at once
const W = 64, H = 128, N = 7, RAYS = 12, HOPS = 4, DEEP = 7, OUT = 40, STEP = 8, TURN = 65536, HALF = 32768, RIGHT = 16384;
const GIRTH = [4080, 3180, 2560, 2050, 1640, 1230, 900], FLATS = [9, 8, 7, 7, 6, 5, 5], SPIN = [-9, 14, -21, 17, 26, -31, 37];
const LOW = [0, 0, -256, 15], HIGH = [256, 512, 256, 256];
const FIRST = [[0, 0, 0], [6, 14, 90], [14, 50, 235], [70, 150, 255], [180, 215, 255], [255, 250, 240]];
const NEXT = [[0, 0, 0], [70, 0, 60], [200, 10, 110], [255, 60, 110], [255, 170, 170], [255, 250, 240]];
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const sn = (s, a) => { const i = (a >> 4) & 4095, f = a & 15; return s.sine[i] + (((s.sine[(i + 1) & 4095] - s.sine[i]) * f) >> 4); };
const cs = (s, a) => sn(s, a + RIGHT);
const asn = (s, v) => { const m = min(16383, abs(v)), i = m >> 4, a = s.arc[i] + (((s.arc[i + 1] - s.arc[i]) * (m & 15)) >> 4); return v < 0 ? -a : a; };
const girth = (s, i) => (GIRTH[i] * s.big) >> 8;

function strike(s) { // the lamp goes somewhere else and is aimed at one of them, so that it will be driven across the panel
  let most = -1, bx = 0, by = 0, ba = 0;
  for (let i = 0; i < 24 || most < 0 && i < 200; i++) { // of two dozen tries, the one whose light gets a good way in before it is stopped and has the most of the panel behind it, far from the last way
    const who = roll(s, N), a = roll(s, TURN), dx = cs(s, a), dy = sn(s, a), side = ((roll(s, 257) - 128) * girth(s, who)) >> 9;
    let x = (s.x[who] >> 8) - ((side * dy) >> 14), y = (s.y[who] >> 8) + ((side * dx) >> 14);
    if (x < 0 || x > W * 256 || y < 0 || y > H * 256) continue;
    const X = x, Y = y;
    while (x > -512 && x < W * 256 + 512 && y > -512 && y < H * 256 + 512) x -= dx >> 5, y -= dy >> 5;
    s.aim = a, s.lx = x, s.ly = y;
    trace(s, s.path[2], 0);
    const g = s.path[2].hop[0], off = abs(((a - s.was + HALF) & (TURN - 1)) - HALF), left = ((W * 128 - g.X) * dx + (H * 128 - g.Y) * dy) >> 14;
    const worth = 20000 + min(g.t, 14000) + clip(left, -8000, 8000) + (off < 7000 ? 0 : 9000) - (g.id < 0 ? 12000 : 0) - (g.t < 5000 ? 30000 : 0);
    if (worth > most) most = worth, bx = x, by = y, ba = a;
  }
  s.aim = s.was = ba, s.lx = bx, s.ly = by, s.since = 0, s.clear = 0;
}
function trace(s, p, u) { // one ray, u from -2048 to 2048 across the beam, written down as the hops it makes
  let a = s.aim + ((u * s.open) >> 12), from = -1;
  let x = s.lx - ((((u * s.wide) >> 12) * sn(s, s.aim)) >> 14), y = s.ly + ((((u * s.wide) >> 12) * cs(s, s.aim)) >> 14);
  p.n = 0;
  for (let h = 0; h < s.hops; h++) {
    const dx = cs(s, a), dy = sn(s, a);
    let far = 1 << 20, hit = -1, side = 0, tall = 0;
    if (dx > 63) far = min(far, ((((W + OUT) * 256 - x) * 64 / dx) | 0) * 256); else if (dx < -63) far = min(far, (((-OUT * 256 - x) * 64 / dx) | 0) * 256);
    if (dy > 63) far = min(far, ((((H + OUT) * 256 - y) * 64 / dy) | 0) * 256); else if (dy < -63) far = min(far, (((-OUT * 256 - y) * 64 / dy) | 0) * 256);
    for (let i = 0; i < N; i++) {
      if (i === from) continue;
      const ox = (s.x[i] >> 8) - x, oy = (s.y[i] >> 8) - y, r = s.r[i], t = (ox * dx + oy * dy) >> 14, off = (ox * dy - oy * dx) >> 14;
      if (abs(ox) < r && abs(oy) < r && ox * ox + oy * oy < (r - 40) * (r - 40)) { far = 0, hit = -1; break; } // two of them lie over one another and it is caught between
      if (t <= 0 || off <= -r || off >= r) continue;
      const v = (off * 16384 / r) | 0, turn = asn(s, v), back = (cs(s, turn) * r) >> 14;
      if (t - back > -64 && t - back < far) far = max(0, t - back), hit = i, side = turn;
    }
    const g = p.hop[p.n++];
    g.x = x, g.y = y, g.a = a, g.t = far, g.id = -1;
    x += (dx * (far >> 2)) >> 12, y += (dy * (far >> 2)) >> 12;
    g.X = x, g.Y = y;
    if (hit < 0) break;
    let face = a + HALF + side, id = hit * 16; // the way the mirror faces there
    if (s.cut) {
      const step = (TURN / FLATS[hit]) | 0, w = (face - s.spin[hit]) & (TURN - 1), k = min(FLATS[hit] - 1, (w / step) | 0);
      face += ((k * step + (step >> 1) - w) * s.cut) >> 8, id += k + 1;
    }
    g.id = id, g.hit = hit;
    a = (2 * face - a + HALF) & (TURN - 1), from = hit;
  }
}
const edge = (ax, ay, bx, by, y) => (ay < by ? ax + (((bx - ax) * (y - ay) / (by - ay)) | 0) : bx + (((ax - bx) * (y - by) / (ay - by)) | 0));
function tube(s, g, h, flux, w0, into) { // the light between two rays, thinner the further they are apart
  const dx = cs(s, g.a), dy = sn(s, g.a), t = min(g.t, h.t), same = g.id === h.id;
  const x0 = g.x, y0 = g.y, x3 = h.x, y3 = h.y, hx = cs(s, h.a), hy = sn(s, h.a);
  const x1 = same ? g.X : x0 + ((dx * (t >> 2)) >> 12), y1 = same ? g.Y : y0 + ((dy * (t >> 2)) >> 12), x2 = same ? h.X : x3 + ((hx * (t >> 2)) >> 12), y2 = same ? h.Y : y3 + ((hy * (t >> 2)) >> 12);
  const w1 = max(w0, abs((x2 - x1) * dy - (y2 - y1) * dx) >> 8), long = max(256, t); // how wide it is where it starts and where it ends, 16384 to an LED
  const px = [x0 >> 1, x1 >> 1, x2 >> 1, x3 >> 1], py = [y0 >> 1, y1 >> 1, y2 >> 1, y3 >> 1];
  const top = max(0, (min(py[0], py[1], py[2], py[3]) + 63) >> 7), end = min(H, (max(py[0], py[1], py[2], py[3]) + 63) >> 7);
  for (let y = top; y < end; y++) {
    const yc = y * 128 + 64;
    let l = 1 << 28, r = -l;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      if (py[i] <= yc === py[j] <= yc) continue;
      const x = edge(px[i], py[i], px[j], py[j], yc);
      l = min(l, x), r = max(r, x);
    }
    const a = max(0, (l + 63) >> 7), b = min(W, (r + 63) >> 7);
    if (a >= b) continue;
    const wide = (x) => { const on = clip((((x * 256 + 128 - x0) * dx + (yc * 2 - y0) * dy) >> 14), 0, long); return w0 + (((w1 - w0) / 64 | 0) * (on >> 2) / (long >> 2) | 0) * 64; };
    let w = wide(a);
    const by = b - a > 1 ? ((wide(b - 1) - w) / (b - 1 - a)) | 0 : 0;
    for (let x = a, o = y * W + a; x < b; x++, o++, w += by) into[o] = min(4095, into[o] + ((flux / w) | 0));
  }
  return w1;
}
function between(s, p, q, u, v, deep) {
  let same = p.n === q.n, k = 0;
  for (; k < min(p.n, q.n); k++) {
    if (p.hop[k].id !== q.hop[k].id) { same = false; break; }
    if (abs(((q.hop[k].a - p.hop[k].a + HALF) & (TURN - 1)) - HALF) > 2200 && deep < 4) { same = false; break; }
  }
  if (!same && deep < DEEP) {
    const m = (u + v) >> 1, t = s.path[deep + 2];
    trace(s, t, m), between(s, p, t, u, m, deep + 1), between(s, t, q, m, v, deep + 1);
    return;
  }
  s.tubes++;
  let w = max(1, ((v - u) * s.wide) >> 6) | 0; // 4096 across, 256 to an LED, comes to 16384 to an LED
  const flux = w * 4096;
  for (let i = 0; i < min(p.n, q.n); i++) {
    w = tube(s, p.hop[i], q.hop[i], i === s.hops - 1 && i ? (flux >> 8) * s.last : flux, w, i < 2 ? s.one : s.two);
    if (p.hop[i].id !== q.hop[i].id) break;
  }
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), path = () => ({ n: 0, hop: Array.from({ length: HOPS }, () => ({ x: 0, y: 0, X: 0, Y: 0, a: 0, t: 0, id: -1, hit: -1 })) });
  const s = params.st = { x: ints(N), y: ints(N), vx: ints(N), vy: ints(N), fx: ints(N), fy: ints(N), r: ints(N), spin: ints(N), sine: ints(4096), arc: ints(1025), ink: ints(1024), one: ints(W * H), two: ints(W * H), k: ints(4), path: Array.from({ length: DEEP + 3 }, path), tick: 0, big: 256, hops: 3, last: 256, wide: 1792, open: 0, cut: 0, aim: 0, was: 0, lx: 0, ly: 0, since: 0, clear: 0, tubes: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 2048; i++) {
    const p = (i * (2048 - i)) >> 7;
    s.sine[i] = (262144 * p / (163840 - 4 * p)) | 0, s.sine[i + 2048] = -s.sine[i];
  }
  for (let i = 0, a = 0; i <= 1024; i++) { while (a < RIGHT && sn(s, a) < i * 16) a += 4; s.arc[i] = a; }
  for (let z = 0; z < 2; z++) for (let i = 0; i < 512; i++) {
    const I = i < 256 ? i : 256 + (i - 256) * 15, r2 = root(I * 65536), lit = clip(((r2 * 11 + root(r2 * 16384) * 5) * 88 / 16384 | 0) - 100, 0, 1279), j = lit >> 8, f = lit & 255, ramp = z ? NEXT : FIRST; // between the root and the root of the root
    for (let c = 0; c < 3; c++) s.ink[z * 512 + i] = s.ink[z * 512 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[j + 1][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.x[i] = (8 + roll(s, 48)) * TURN, s.y[i] = ((10 + i * 5 % 7 * 16 + roll(s, 8)) * TURN), s.spin[i] = roll(s, TURN), s.r[i] = GIRTH[i];
  strike(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], { x, y, vx, vy, fx, fy, r } = s;
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.cut = s.k[0], s.big = 256 + (s.k[2] < 0 ? (s.k[2] * 190) >> 8 : (s.k[2] * 110) >> 8), s.open = (s.k[3] - 15) * 60;
  const hop = s.k[1] + 255; s.hops = 1 + (hop >> 8), s.last = (hop & 255) + 1;
  for (let i = 0; i < N; i++) r[i] = girth(s, i);
  if (input && input.btnPressed && input.btnPressed[2]) strike(s);
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  fx.fill(0), fy.fill(0);
  let through = 0;
  for (let i = 0; i < 24; i++) { // what the light does to them
    const p = s.path[0];
    trace(s, p, i * 170 - 1955);
    if (p.hop[0].id < 0) through++;
    for (let h = 0; h < p.n && p.hop[h].id >= 0; h++) {
      const g = p.hop[h], a = h + 1 < p.n ? p.hop[h + 1].a : g.a + HALF;
      fx[g.hit] += cs(s, g.a) - cs(s, a), fy[g.hit] += sn(s, g.a) - sn(s, a);
    }
  }
  while (s.tick >= STEP * 1000) {
    s.tick -= STEP * 1000, s.since += STEP, s.clear = through > 22 ? s.clear + STEP : 0;
    for (let i = 0; i < N; i++) {
      const m = (GIRTH[i] >> 5) + 20;
      vx[i] += ((fx[i] >> 4) * 90 / m) | 0, vy[i] += ((fy[i] >> 4) * 90 / m) | 0; // LED a second, 65536 to one
      vx[i] -= vx[i] >> 7, vy[i] -= vy[i] >> 7;
      x[i] += (vx[i] / 125) | 0, y[i] += (vy[i] / 125) | 0, s.spin[i] = (s.spin[i] + SPIN[i]) & (TURN - 1);
      const edge = GIRTH[i] * 256 + 2 * TURN;
      if (x[i] < -edge && vx[i] < 0 || x[i] > W * TURN + edge && vx[i] > 0) vx[i] = -vx[i] >> 1;
      if (y[i] < -edge && vy[i] < 0 || y[i] > H * TURN + edge && vy[i] > 0) vy[i] = -vy[i] >> 1;
    }
    for (let i = 1; i < N; i++) for (let j = 0; j < i; j++) {
      const dx = (x[j] - x[i]) >> 8, dy = (y[j] - y[i]) >> 8, R = r[i] + r[j];
      if (abs(dx) >= R || abs(dy) >= R || dx * dx + dy * dy >= R * R) continue;
      const d = max(1, root(dx * dx + dy * dy)), nx = (dx * 16384 / d) | 0, ny = (dy * 16384 / d) | 0, v = (((vx[i] - vx[j]) >> 8) * nx + ((vy[i] - vy[j]) >> 8) * ny) >> 14, a = GIRTH[i] >> 4, b = GIRTH[j] >> 4, all = a * a + b * b;
      const push = R - d; // apart, the small one further
      x[i] -= ((push * b / (a + b)) | 0) * (nx >> 6), y[i] -= ((push * b / (a + b)) | 0) * (ny >> 6), x[j] += ((push * a / (a + b)) | 0) * (nx >> 6), y[j] += ((push * a / (a + b)) | 0) * (ny >> 6);
      if (v <= 0) continue;
      const to = (v * 9 / 5) | 0, p = (to * b / all * b) | 0, q = (to * a / all * a) | 0;
      vx[i] -= (p * nx) >> 6, vy[i] -= (p * ny) >> 6, vx[j] += (q * nx) >> 6, vy[j] += (q * ny) >> 6;
    }
  }
  if (s.clear > 450 && s.since > 1300 || s.since > 5000) strike(s);
}
export function draw(display, params) {
  const s = params.st, { one, two, ink } = s;
  one.fill(0), two.fill(0), s.tubes = 0;
  let p = s.path[0], q = s.path[1];
  const STRIDE = (4096 / 16) | 0;
  trace(s, p, -2048);
  for (let i = 0; i < 16; i++) {
    trace(s, q, (i + 1) * STRIDE - 2048);
    between(s, p, q, i * STRIDE - 2048, (i + 1) * STRIDE - 2048, 0);
    const t = p; p = q, q = t;
  }
  const at = (v) => (v < 256 ? v : 256 + (((v - 256) / 15) | 0));
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const a = ink[at(one[o])], b = ink[512 + at(two[o])];
    display.setPixel(x, y, min(255, (a >> 16) + (b >> 16)), min(255, ((a >> 8) & 255) + ((b >> 8) & 255)), min(255, (a & 255) + (b & 255)));
  }
}
