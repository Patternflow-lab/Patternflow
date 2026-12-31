// Title:   Added Mass
// Family:  arrest-line
// Round:   810
// @matrix 64x128
// @knobs Stream=0..1, Push=0..4, Long=0..1, Few=0.06..1
// Buttons: K2 tap shoves
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0.06], TOP = [1, 4, 1, 1];
const GLIDE = 41;
const N = 800, RIM = 4, TOPS = 12, BW = W + 2 * RIM, BH = H + 2 * TOPS;
const WALL = 700;
const STEP = 46;
const KEPT = 32, EVERY = 128;
const ROOM = 1946, SPREAD = 1382;
const HARD = 2600, EASE = 157, FAST = 28160, WARM = 14;
const SWAY = [[104000, 26], [241000, 14], [131000, 42], [229000, 12]], SPIN = [44492, 73463, 9387];
const HOLE = [-256, 320, 800], THIN = 635, LONG = 2944, SOFT = 576, SHOVE = 960, PULL = 230;
const WIND = 11264;
const EXPO = [1720, 500];
const RISE = 655, FALL = 3686;
const INK = [[0, 0, 0], [0, 50, 34], [16, 140, 96], [150, 232, 190], [255, 255, 246]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, clock: 0, tap: 65536, since: 0, now: 0,
    x: new Int32Array(N), y: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N), l: new Int32Array(N), a: new Int32Array(N),
    hx: new Int16Array(N * KEPT), hy: new Int16Array(N * KEPT),
    px: new Int32Array(N), py: new Int32Array(N), ax: new Int32Array(N), ay: new Int32Array(N), p: new Int32Array(N), who: new Int16Array(N), w: new Int32Array(N),
    f: new Int32Array(1024), g: new Int32Array(1024), ink: new Uint32Array(256), kern: new Int32Array(40), b: new Uint8Array(W * H), few: -1, first: new Int32Array(200), live: N, wide: 1024, hole: 0, half: 0, pull: 0, wind: 0,
  };
  for (let i = 0; i < 1024; i++) {
    const r = max(737, root((2 * i + 1) * 8192)), u = 4096 - r, f = ((((HARD * ((u * u) >> 12)) >> 12) * (1229 + div(2650112, r))) >> 12);
    s.g[i] = f, s.f[i] = div(f * 41472, r * 77); // 4096 / 7.6
  }
  for (let i = 0; i < 256; i++) s.ink[i] = tone(INK, i);
  for (let i = 0; i < N; i++) {
    s.x[i] = (((i * 49472 + deal(s, 3000)) & 65535) * BW) >> 4, s.y[i] = (((i * 37345 + deal(s, 3000)) & 65535) * BH) >> 4, s.a[i] = 256;
    for (let z = 0; z < KEPT; z++) s.hx[i * KEPT + z] = s.x[i] >> 6, s.hy[i * KEPT + z] = s.y[i] >> 6;
  }
  s.clock = deal(s, 65536) * 65536;
  const k = [0, 131072, 0, 3932];
  for (let i = 0; i < 4; i++) s.k[i] = k[i];
  for (let i = 0; i < 160; i++) move(s, STEP);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) {
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.imul(s.clock, rate) >>> 16;
function root(n) { // the whole part
  let r = 0;
  for (let b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function tone(ink, i) {
  const last = ink.length - 1, j = min(last - 1, (i * last) >> 8), f = i * last - j * 256;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (ink[j][z] + (((ink[j + 1][z] - ink[j][z]) * f) >> 8)) << (8 * z);
  return all;
}

function move(s, h) {
  const { x, y, vx, vy, l, a, px, py, ax, ay, p, who, w, first, f, g } = s, [k1, k2, k3, k4] = s.k;
  s.clock = (s.clock + h) | 0, s.tap = min(65536, s.tap + h);
  const wide = 1024 + (((k4 - 3932) >> 4) * SPREAD * 17 >> 16);
  let live = s.live;
  if (wide !== s.wide) { // K4 goes nearer: they all move off from the middle, and whatever leaves the box is let go
    for (let i = live - 1; i >= 0; i--) {
      const X = BW * 2048 + div((x[i] - BW * 2048) * (wide >> 1), s.wide >> 1), Y = BH * 2048 + div((y[i] - BH * 2048) * (wide >> 1), s.wide >> 1);
      if (X < 0 || X >= BW * 4096 || Y < 0 || Y >= BH * 4096) live--, copy(s, i, live);
      else x[i] = X, y[i] = Y;
    }
    s.gap = wide < s.wide ? 4096 - div(wide * 4096, s.wide) : 0, s.wide = wide;
  } else s.gap = 0;
  const lit = div(div(N * 65536, wide) * 16, wide);
  for (let n = 0; live > lit && n < 4; n++) { const i = deal(s, live); if (x[i] < RIM * 4096 || x[i] >= (RIM + W) * 4096 || y[i] < TOPS * 4096 || y[i] >= (TOPS + H) * 4096) live--, copy(s, i, live); }
  while (live < lit) { // and as many come in where there is room, along the rim
    const i = live++, u = deal(s, 65536), v = deal(s, 65536), side = deal(s, 4), dx = max(8192, div((s.gap || 0) * BW, 2)), dy = max(16384, div((s.gap || 0) * BH, 2));
    if (side > 1) x[i] = (u * BW) >> 4, y[i] = (v * (dy >> 8)) >> 8, y[i] = side === 2 ? y[i] : BH * 4096 - 1 - y[i];
    else y[i] = (u * BH) >> 4, x[i] = (v * (dx >> 8)) >> 8, x[i] = side ? x[i] : BW * 4096 - 1 - x[i];
    vx[i] = 0, vy[i] = s.wind, l[i] = 0, a[i] = 0;
    for (let z = 0; z < KEPT; z++) s.hx[i * KEPT + z] = x[i] >> 6, s.hy[i * KEPT + z] = y[i] >> 6;
  }
  for (let i = 0; i < live; i++) a[i] = min(256, a[i] + h);
  s.live = live;
  // what they do to one another
  const reach = (ROOM * wide) >> 10, reach2 = reach * reach, inv = div(1 << 26, reach2 >> 8), nx = div(BW * 256, reach), ny = div(BH * 256, reach), cells = nx * ny;
  for (let c = 0; c <= cells; c++) first[c] = 0;
  const cell = (i) => div((y[i] >> 4) * ny, BH * 256) * nx + div((x[i] >> 4) * nx, BW * 256);
  for (let i = 0; i < live; i++) first[cell(i) + 1]++;
  for (let c = 0; c < cells; c++) first[c + 1] += first[c];
  for (let i = live - 1; i >= 0; i--) { const c = cell(i), q = --first[c + 1]; who[q] = i, px[q] = x[i] >> 4, py[q] = y[i] >> 4, w[q] = a[i], ax[q] = ay[q] = p[q] = 0; }
  for (let c = 0; c < cells; c++) first[c] = first[c + 1];
  first[cells] = live;
  const pair = (i, from, to, oy) => {
    const X = px[i], Y = py[i] + oy;
    for (let j = from; j < to; j++) {
      const dx = X - px[j], dy = Y - py[j], r2 = dx * dx + dy * dy;
      if (r2 >= reach2) continue;
      const z = min(1023, ((r2 >> 8) * inv) >> 16);
      let fx = (dx * f[z] + 32) >> 6, fy = (dy * f[z] + 32) >> 6, u = g[z];
      if (w[i] === 256 && w[j] === 256) ax[i] += fx, ay[i] += fy, p[i] += u, ax[j] -= fx, ay[j] -= fy, p[j] += u;
      else ax[i] += (fx * w[j]) >> 8, ay[i] += (fy * w[j]) >> 8, p[i] += (u * w[j]) >> 8, ax[j] -= (fx * w[i]) >> 8, ay[j] -= (fy * w[i]) >> 8, p[j] += (u * w[i]) >> 8;
    }
  };
  for (let cy = 0, c = 0; cy < ny; cy++) for (let cx = 0; cx < nx; cx++, c++) {
    const so = cy < ny - 1 ? c + nx : cx, oy = cy < ny - 1 ? 0 : -BH * 256, left = cx ? 1 : 0, right = cx < nx - 1 ? 1 : 0;
    for (let i = first[c]; i < first[c + 1]; i++) {
      pair(i, i + 1, first[c + 1 + right], 0);
      pair(i, first[so - left], first[so + right + 1], oy);
    }
  }
  // and what the thing that is not drawn does to them
  const m = (i) => (sine(turn(s, SWAY[i][0])) * SWAY[i][1]) >> 8;
  const bx = (RIM + W / 2) * 64 + m(0) + m(1), by = (TOPS + H / 2) * 64 + m(2) + m(3), th = (turn(s, SPIN[0]) + ((sine(turn(s, SPIN[1])) * SPIN[2]) >> 14)) & 65535, co = sine((th + 16384) & 65535), si = sine(th);
  const half = ((k3 >> 4) * LONG) >> 12, t = s.tap, up = t < RISE ? div(t * 4096, RISE) : max(0, 4096 - div((t - RISE) * 4096, FALL)), hit = (((up * up) >> 12) * (12288 - 2 * up)) >> 12;
  const hole = (((k2 < 65536 ? HOLE[0] + (((HOLE[1] - HOLE[0]) * (k2 >> 4)) >> 12) : HOLE[1] + (((k2 - 65536) >> 4) * HOLE[2] >> 12)) * (1024 - (((k3 >> 4) * THIN) >> 12))) >> 10) + ((SHOVE * hit) >> 12), pull = max(0, 65536 - k2) >> 8;
  const fair = div(1048576, wide), wind = -((WIND * (k1 >> 4)) >> 12), blow = wind - s.wind, grow = hole - s.hole, was = s.half, more = pull - s.pull, felt = grow || more || half !== was, stiff = max(0, hole) + (half >> 1) + 512;
  s.wind = wind, s.hole = hole, s.half = half, s.pull = pull;
  s.since += h;
  const keep = s.since >= EVERY;
  if (keep) s.since -= EVERY, s.now = (s.now + 1) & (KEPT - 1);
  for (let q = 0; q < live; q++) {
    const i = who[q];
    let wx = (px[q] >> 2) - bx, wy = (py[q] >> 2) - by, fx = (ax[q] * fair) >> 10, fy = (ay[q] * fair) >> 10, u = p[q];
    wy = wy > BH * 32 ? wy - BH * 64 : wy < -BH * 32 ? wy + BH * 64 : wy;
    let r0 = 0, wx0 = wx, wy0 = wy;
    if (was && half !== was) { const z = clip((wx * co + wy * si) >> 14, -was, was); wx0 -= (z * co) >> 14, wy0 -= (z * si) >> 14; }
    if (half) { const z = clip((wx * co + wy * si) >> 14, -half, half); wx -= (z * co) >> 14, wy -= (z * si) >> 14; }
    let jx = 0, jy = 0;
    if (felt || pull || (mag(wx) < hole + SOFT && mag(wy) < hole + SOFT)) {
      const r = max(1, root(wx * wx + wy * wy)), d = min(1071, hole + SOFT - r);
      if (felt) { // what the hand does is felt at once, and less the farther off
        const o = half === was ? r : root(wx0 * wx0 + wy0 * wy0), out = div((o - r + grow) * stiff, stiff + max(0, r - hole)) - ((more * min(r, 1536)) >> 9);
        jx = div(wx * out * 64, r), jy = div(wy * out * 64, r);
      }
      let by4 = 0;
      if (d > 0) { const z = (d * d * 514) >> 16; by4 += z * 4, u += (z * 77) >> 8; }
      if (pull) by4 -= (div(div(PULL * min(r, 896), 224) * 3840, 3840 + r) * pull) >> 8;
      fx += div(wx * by4, r), fy += div(wy * by4, r);
    }
    fx += px[q] < 256 ? (256 - px[q]) * WALL >> 6 : px[q] > (BW - 1) * 256 ? ((BW - 1) * 256 - px[q]) * WALL >> 6 : 0;
    const kx = vx[i] + ((fx * h + 32) >> 6), ky = vy[i] + blow + ((fy * h + 32) >> 6);
    vx[i] = clip(kx - ((((kx * h) >> 6) * EASE + 2048) >> 12), -FAST, FAST), vy[i] = clip(ky - (((((ky - wind) * h) >> 6) * EASE + 2048) >> 12), -FAST, FAST);
    x[i] = clip(x[i] + jx + ((vx[i] * h + 128) >> 8), 0, BW * 4096 - 1), y[i] = wrap(y[i] + jy + ((vy[i] * h + 128) >> 8), BH * 4096);
    l[i] += ((u - l[i]) * h * WARM) >> 12;
    if (keep) s.hx[i * KEPT + s.now] = clip(x[i] - ((vx[i] * s.since) >> 8), 0, BW * 4096 - 1) >> 6, s.hy[i * KEPT + s.now] = wrap(y[i] - ((vy[i] * s.since) >> 8), BH * 4096) >> 6;
  }
}
function copy(s, i, j) { // the last of them takes the place of one that is gone
  s.x[i] = s.x[j], s.y[i] = s.y[j], s.vx[i] = s.vx[j], s.vy[i] = s.vy[j], s.l[i] = s.l[j], s.a[i] = s.a[j];
  for (let z = 0; z < KEPT; z++) s.hx[i * KEPT + z] = s.hx[j * KEPT + z], s.hy[i * KEPT + z] = s.hy[j * KEPT + z];
}
const wrap = (v, all) => (v < 0 ? v + all : v >= all ? v - all : v);

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = 0;
  s.left += us * 64;
  let n = div(s.left, 15625); // 4096 to a second
  s.left -= n * 15625;
  for (let i = div(n + STEP - 1, STEP); i > 0; i--) { const h = div(n, i); n -= h, move(s, h); }
}

export function draw(display, params) {
  const s = params.st, { b, ink, kern, hx, hy, a, l, x, y, live } = s, few = min(4096, div((s.wide - 1024) * 4096, SPREAD));
  b.fill(0);
  const far = 64 + ((few * 26) >> 12), flat = (few * 38) >> 12; // how broad a line is
  if (few !== s.few) { s.few = few; for (let d = 0; d < 32; d++) kern[d] = d * 4 >= far ? 0 : min(256, root(div(65536 * (far - max(flat, d * 4)), far - flat))); }
  const spot = (X, Y, v) => { // 64 to an LED, off the corner of the box
    for (let j = (Y - far + 64) >> 6; j * 64 < Y + far; j++) {
      const r = (j < 0 ? j + BH : j >= BH ? j - BH : j) - TOPS;
      if (r < 0 || r >= H) continue;
      const u = (v * kern[mag(j * 64 - Y) >> 2]) >> 8;
      for (let i = (X - far + 64) >> 6; i * 64 < X + far; i++) {
        const c = i - RIM;
        if (c < 0 || c >= W) continue;
        const z = (u * kern[mag(i * 64 - X) >> 2]) >> 8;
        if (z > b[r * W + c]) b[r * W + c] = z;
      }
    }
  };
  const open = EXPO[0] + ((EXPO[1] * few) >> 12);
  for (let i = 0; i < live; i++) {
    const u = l[i] >> 4, v = (min(255, 14 + ((u * u * 3) >> 9)) * a[i]) >> 8;
    if (!v) continue;
    let X = x[i] >> 6, Y = y[i] >> 6, left = open, len = s.since, lies = -1;
    spot(X, Y, v);
    for (let z = 0; left > 0; z++) {
      const q = i * KEPT + ((s.now - z) & (KEPT - 1));
      let dx = hx[q] - X, dy = hy[q] - (Y < 0 ? Y + BH * 64 : Y >= BH * 64 ? Y - BH * 64 : Y);
      dy = dy > BH * 32 ? dy - BH * 64 : dy < -BH * 32 ? dy + BH * 64 : dy;
      if (len > left) dx = div(dx * left, len), dy = div(dy * left, len);
      left -= len, len = EVERY;
      const flatly = mag(dx) > mag(dy) ? 1 : 0;
      if (lies >= 0 && lies !== flatly) spot(X, Y, v);
      if (dx || dy) lies = flatly;
      if (flatly) { // every column it crosses
        const e = dx > 0 ? 1 : -1, t = X + dx;
        for (let c = dx > 0 ? (X + 63) >> 6 : X >> 6; e > 0 ? c * 64 < t : c * 64 > t; c += e) {
          const C = c - RIM;
          if (C < 0 || C >= W) continue;
          const m = Y + div(dy * (c * 64 - X), dx);
          for (let j = (m - far + 64) >> 6; j * 64 < m + far; j++) {
            const R = ((j + BH) % BH) - TOPS;
            if (R < 0 || R >= H) continue;
            const o = (v * kern[mag(j * 64 - m) >> 2]) >> 8;
            if (o > b[R * W + C]) b[R * W + C] = o;
          }
        }
      } else if (dy) {
        const e = dy > 0 ? 1 : -1, t = Y + dy;
        for (let r = dy > 0 ? (Y + 63) >> 6 : Y >> 6; e > 0 ? r * 64 < t : r * 64 > t; r += e) {
          const R = ((r + BH) % BH) - TOPS;
          if (R < 0 || R >= H) continue;
          const m = X + div(dx * (r * 64 - Y), dy);
          for (let j = (m - far + 64) >> 6; j * 64 < m + far; j++) {
            const C = j - RIM;
            if (C < 0 || C >= W) continue;
            const o = (v * kern[mag(j * 64 - m) >> 2]) >> 8;
            if (o > b[R * W + C]) b[R * W + C] = o;
          }
        }
      }
      X += dx, Y += dy;
    }
    spot(X, Y, v);
  }
  for (let q = 0; q < W * H; q++) { const c = ink[b[q]]; display.setPixel(q % W, q >> 6, c & 255, (c >> 8) & 255, c >> 16); }
}
