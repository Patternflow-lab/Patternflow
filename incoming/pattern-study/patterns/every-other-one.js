// ===== Patternflow pattern =====
// Title:   Every Other One
// Family:  photomaton
// Idea:    Deal a picture out row by row, one for this pile and one for that, and each pile turns out to be the whole picture at half the size; dealt again there are four, eight, sixteen, until they are too small to see, and then one more deal lays down the one big picture they were all along. Nothing is ever copied: every small one is made of the dots the others did not get.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the photomaton transformation (Jean-Paul Delahaye and Philippe Mathieu, Pour la Science, 1997, from memory), which is the perfect shuffle dealt backwards; the living poster, the dealing and the drawing original, pattern round 675
// Round:   675
// ===============================
// @matrix 64x128
// @knobs Way=-1..1, Shares=0..4, Climb=-1..1, Handful=0..1
const W = 64, H = 128, N = W * H;
const TICK = 16667;
const FLOOR = 102; // first row of the floor
const REST_Y = 88; // the ball's centre when it stands
const R = 19;
const NW = 12; // colourways
const NI = 8; // inks a colourway: ground, its stripe, the ball's two, floor, dark, shine, table
const INKS = [
  0x1b1f8a, 0x2f4fd8, 0xff4a2a, 0xfff0c8, 0xffb81a, 0x0a0a30, 0xffffff, 0x06060e,
  0xff4f86, 0xff86aa, 0x12c8b0, 0xfff4dc, 0x3a1a78, 0x5c0f3a, 0xffffff, 0x06060e,
  0x0f8a5c, 0x35b87a, 0xffcf33, 0xfff6d8, 0xe8385a, 0x06351f, 0xffffff, 0x06060e,
  0xf26a10, 0xffa03a, 0x3412a0, 0xffeccc, 0x36b8ee, 0x5a1e00, 0xffffff, 0x06060e,
  0x4a1fb8, 0x7a4ae8, 0xb8f03a, 0xf4ffd8, 0xff5aa0, 0x180548, 0xffffff, 0x06060e,
  0x189fd8, 0x62c8f0, 0xff3f78, 0xffffff, 0xffdf40, 0x003a58, 0xffffff, 0x06060e,
  0xd8203a, 0xf04a50, 0x2ad0e0, 0xffefd8, 0x1a2a78, 0x4a0414, 0xffffff, 0x06060e,
  0xf0b010, 0xffd040, 0xd82070, 0xfff8e0, 0x1878c0, 0x5a3400, 0xffffff, 0x06060e,
  0x0a7a88, 0x20a8b0, 0xff8a30, 0xfff2d0, 0x7a2a90, 0x02303a, 0xffffff, 0x06060e,
  0xe8d0a0, 0xfff0d0, 0xe03030, 0x2048b0, 0x20a070, 0x201830, 0xffffff, 0x06060e,
  0x16161e, 0x34344a, 0xff3a50, 0xf8f8f8, 0xd8d8e8, 0x000008, 0xffffff, 0x06060e,
  0x88c818, 0xb0e040, 0x5a18a8, 0xfff8e0, 0xf04828, 0x1c3a00, 0xffffff, 0x06060e,
];
// which colourway each of the sixteen shares wears, counted on from the whole picture's
const WEAR = [0, 3, 7, 5, 2, 8, 4, 10, 6, 1, 9, 11, 5, 4, 3, 2];

const LEAN = [176, 118, 62]; // how far each skin's pole leans our way
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
const ANG = new Uint16Array(N), RAD = new Uint16Array(N); // round the foot of the rays; RAD in 1/16 LED
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x - 31.5, dy = y - FLOOR + 0.5;
    ANG[y * W + x] = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 65536) & 65535;
    RAD[y * W + x] = Math.round(Math.sqrt(dx * dx + dy * dy) * 16);
  }
const ROOT = new Uint8Array(1025); // sqrt(1 - q) in 1/255, q in 1/1024
for (let i = 0; i <= 1024; i++) ROOT[i] = Math.round(Math.sqrt(1 - i / 1024) * 255);
const EASE = new Uint16Array(257);
for (let i = 0; i <= 256; i++) {
  const t = Math.min(1, Math.max(0, (i - 40) / 176));
  EASE[i] = Math.round(t * t * (3 - 2 * t) * 256);
}
const REC = new Int32Array(257);
for (let i = 0; i <= 256; i++) REC[i] = Math.floor(16777216 / (512 - i));

const rnd = (n) => Math.floor(Math.random() * n);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function newState() {
  const s = {
    acc: 0, tick: 0,
    // the dealer
    lb: 0, px: 6, py: 7, kx: 0, ky: 0, ax: -1, dir: 1, prog: 0, dur: 60, rest: 40, mode: 0,
    tx: 1, ty: 1, climb: 0, wx: true, wy: true, n: 2,
    // the ball
    ph: 0, fly: 40, flyN: 72, apex: 62 * 256, x0: 24 * 256, x1: 40 * 256, sq: 0, hit: 0, skin: 0, roll: 0, spin: 0, rv: 500, sv: 900, tilt: 170, tw: 0,
    // two backdrops, the old and the one bursting over it
    bg: [{ k: 0, a: 0, v: 40, w: 0 }, { k: 0, a: 0, v: 40, w: 0 }], burst: 400, bx: 32, since: 0,
    pic: new Uint16Array(N), yt: new Uint8Array(N), xt: new Uint8Array(W), pal: new Int32Array(2 * 16 * NI), pr: new Int32Array(2 * 16 * NI),
  };
  s.bg[1].w = rnd(NW);
  s.bg[0].w = s.bg[1].w;
  return s;
}

function chooseAxis(s) {
  // where to next: 0 on the way to the favourite, 1 on round to the whole again
  let rx, ry;
  if (s.mode === 0) { rx = s.tx - s.kx; ry = s.ty - s.ky; }
  else { rx = s.wx && s.kx !== 0 || s.wx && s.left0 ? s.px - s.kx : 0; ry = s.wy && s.ky !== 0 || s.wy && s.left0 ? s.py - s.ky : 0; }
  return [rx, ry];
}

function dealer(s) {
  if (s.ax >= 0) {
    if (++s.prog < s.dur) return;
    if (s.ax === 0) s.kx = (s.kx + s.dir + s.px) % s.px; else s.ky = (s.ky + s.dir + s.py) % s.py;
    s.ax = -1;
    s.left0 = false;
    if (s.mode === 0 && s.kx === s.tx && s.ky === s.ty) { s.rest = s.n === 0 ? 300 : 330 + rnd(120); s.mode = 1; s.left0 = true; if (s.n > 0) s.left0 = false; }
    else if (s.mode === 1 && s.kx === 0 && s.ky === 0) { s.rest = 150; s.mode = 0; if (s.n === 0) { s.mode = 1; s.left0 = true; s.rest = 360 + rnd(120); } }
    else { const deep = (s.kx > 3 ? 1 : 0) + (s.ky > 3 ? 1 : 0) + (s.kx > 2 && s.ky > 2 ? 1 : 0); s.rest = deep ? 5 : 22; }
    return;
  }
  if (--s.rest > 0) return;
  let [rx, ry] = chooseAxis(s);
  if (rx === 0 && ry === 0) {
    if (s.mode === 0) { s.mode = 1; s.left0 = true; s.rest = 1; } else { s.mode = 0; s.rest = 60; }
    return;
  }
  s.dir = 1;
  if (Math.abs(ry) * s.px >= Math.abs(rx) * s.py) s.ax = 1; else s.ax = 0;
  if ((s.ax ? ry : rx) < 0) s.dir = -1;
  s.prog = 0;
  const deep = s.kx > 2 && s.ky > 2 || s.kx > 3 || s.ky > 4;
  s.dur = deep ? 40 : 62;
}

function ball(s) {
  s.roll = (s.roll + s.rv) & 65535;
  s.spin = (s.spin + s.sv) & 65535;
  s.tw = (s.tw + 113) & 65535;
  s.tilt = LEAN[s.skin] + ((SIN[s.tw >> 6] * 46) >> 14);
  s.burst += 5 + (s.burst >> 5);
  s.since++;
  for (const b of s.bg) b.a = (b.a + b.v) & 0xffffff;
  if (s.hit > 0) {
    s.hit--;
    s.sq = (SIN[((12 - s.hit) * 512 / 12) | 0] * 88) >> 14;
    if (s.hit === 0) {
      s.sq = 0; s.fly = 0;
      s.x0 = s.x1;
      s.x1 = (20 + rnd(25)) * 256;
      const big = rnd(7) === 0;
      s.apex = (big ? 122 : 46 + rnd(28)) * 256;
      s.flyN = big ? 96 : 52 + (((s.apex >> 8) - 46) * 17 / 28 | 0);
      s.big = big;
      s.sv = 500 + rnd(900);
      s.rv = (s.x1 > s.x0 ? 1 : -1) * (200 + rnd(400));
    }
    return;
  }
  if (++s.fly >= s.flyN) {
    s.hit = 12; s.fly = s.flyN;
    if (s.since > 200 && rnd(2) === 0) {
      s.bg[0] = s.bg[1];
      let k = rnd(5); if (k >= s.bg[0].k) k++;
      s.bg[1] = { k, a: rnd(65536) * 16, v: (rnd(2) ? 1 : -1) * (30 + rnd(40)), w: (s.bg[0].w + 1 + rnd(NW - 1)) % NW };
      s.burst = 0; s.bx = s.x1 >> 8; s.since = 0;
    }
  }
  if (s.big && s.fly === (s.flyN >> 1)) s.skin = (s.skin + 1 + rnd(2)) % 3;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const way = clamp(kv[0], -1, 1), n = Math.floor(clamp(kv[1], 0, 4) + 0.5), lb = Math.floor(clamp(kv[3], 0, 1) * 4 + 0.5);
  s.climb = Math.round(clamp(kv[2], -1, 1) * 640);
  let tx = Math.floor((n * (1 + way)) / 2 + 0.499);
  if (lb !== s.lb) { s.lb = lb; s.px = 6 - lb; s.py = 7 - lb; s.kx = 0; s.ky = 0; s.ax = -1; s.rest = 20; s.mode = 0; }
  let ty = n - tx;
  tx = Math.min(tx, s.px - 1); ty = Math.min(ty, s.py - 1);
  s.wx = way > -0.6; s.wy = way < 0.6;
  if (tx !== s.tx || ty !== s.ty || n !== s.n) { s.tx = tx; s.ty = ty; s.n = n; s.mode = 0; if (s.ax < 0) s.rest = Math.min(s.rest, 20); }
  s.acc += Math.round(dt * 1e6);
  while (s.acc >= TICK) { s.acc -= TICK; s.tick++; dealer(s); ball(s); }
}

// ---- the poster ----
function backdrop(s, b, i, x, y, base) {
  let ph, d, w;
  switch (b.k) {
    case 0: // rays
      ph = ANG[i] * 14 + (b.a >> 2) * 14; d = Math.abs((ph & 65535) - 32768) - 16384; w = 8 + ((d * RAD[i]) >> 17); break;
    case 1: // rings
      ph = RAD[i] * 256 - b.a * 3; d = Math.abs((ph & 65535) - 32768) - 16384; w = 8 + (d >> 9); break;
    case 2: // waves
      ph = y * 4096 + ((SIN[(x * 24 + (b.a >> 5)) & 1023] * 5) >> 1) + b.a; d = Math.abs((ph & 65535) - 32768) - 16384; w = 8 + (d >> 9); break;
    case 3: // slanting stripes
      ph = (x + y) * 2600 + b.a * 2; d = Math.abs((ph & 65535) - 32768) - 16384; w = 8 + (d >> 9); break;
    case 4: { // halftone dots
      const yy = y * 16 + (b.a >> 6), xx = x * 16 + (((yy >> 7) & 1) << 6);
      const cx = (xx & 127) - 64 + 8, cy = (yy & 127) - 64, r = 18 + ((y * 58) >> 7); w = 8 + ((r * r - cx * cx - cy * cy) >> 8); break; }
    default: { // zigzags
      const tr = Math.abs((x & 31) - 16); ph = (y + tr) * 4096 + b.a * 2; d = Math.abs((ph & 65535) - 32768) - 16384; w = 8 + (d >> 9); }
  }
  w = w < 0 ? 0 : w > 16 ? 16 : w;
  return (1 << 3) | (w << 6);
}

function poster(s) {
  const pic = s.pic, r2 = s.burst * s.burst;
  // where the ball is
  const f = s.hit > 0 ? 0 : s.fly, fn = s.flyN;
  const h = s.hit > 0 ? 0 : Math.floor((s.apex * 4 * f * (fn - f)) / (fn * fn)); // Q8
  const cx = s.hit > 0 ? s.x1 : s.x0 + Math.floor(((s.x1 - s.x0) * f) / fn);
  const ry = Math.floor((R * 256 * (256 - s.sq)) / 256), rx = Math.floor((R * 256 * (256 + (s.sq >> 1))) / 256);
  const cy = REST_Y * 256 - h + (R * 256 - ry) - 128;
  const sr = 256 - Math.min(150, h >> 7); // the shadow draws in as the ball climbs
  const sx = Math.floor((R * sr) / 256), bcx = s.bx;
  for (let y = 0; y < H; y++) {
    const by = y - 106, by2 = by * by;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, bx = x - bcx;
      const sc = bx * bx + by2 < r2 ? 1 : 0;
      let v;
      if (y >= FLOOR) {
        const ex = ((x * 256 - cx) / sx) | 0, ey = (((y - 109) * 256) / 5) | 0;
        let w = 8 + ((65536 - ex * ex - ey * ey) >> 12); w = w < 0 ? 0 : w > 14 ? 14 : w;
        const g = (y - FLOOR) >> 3;
        v = 4 | (5 << 3) | ((w > g ? w : g) << 6);
      } else v = backdrop(s, s.bg[sc], i, x, y);
      pic[i] = v | (sc << 11);
    }
  }
  // the ball
  const co = SIN[((s.roll >> 6) + 256) & 1023], si = SIN[s.roll >> 6], ct = SIN[(s.tilt + 256) & 1023], stl = SIN[s.tilt];
  const y0 = Math.max(0, (cy - ry) >> 8), y1 = Math.min(H - 1, (cy + ry + 255) >> 8), xa = Math.max(0, (cx - rx) >> 8), xb = Math.min(W - 1, (cx + rx + 255) >> 8);
  const irx = Math.floor(16777216 / rx), iry = Math.floor(16777216 / ry);
  const pl = []; for (let k = 0; k < 3; k++) { const a = ((s.spin >> 6) + k * 171) & 1023; pl.push(SIN[(a + 256) & 1023], SIN[a]); }
  for (let y = y0; y <= y1; y++)
    for (let x = xa; x <= xb; x++) {
      const u = ((x * 256 - cx) * irx) >> 16, v = ((y * 256 - cy) * iry) >> 16; // Q8
      const q = u * u + v * v;
      if (q >= 65536 + 3400) continue;
      const i = y * W + x, sc = pic[i] & 2048;
      if (q >= 58000) {
        // the dark rim, and its outside edge over whatever is behind
        let w = 16 - ((q - 62000) >> 8); w = w < 0 ? 0 : w > 16 ? 16 : w;
        if (q >= 62000) { const p = pic[i], a = ((p >> 6) & 31) > 8 ? (p >> 3) & 7 : p & 7; pic[i] = a | (5 << 3) | (w << 6) | sc; }
        else pic[i] = 5 | (5 << 3) | sc;
        continue;
      }
      const wz = ROOT[q >> 6];
      const uu = (u * co + v * si) >> 14, vv = (v * co - u * si) >> 14;
      const va = (vv * ct - wz * stl) >> 14, wa = (vv * stl + wz * ct) >> 14;
      let par = 0, near = 9999;
      for (let k = 0; k < 3; k++) { const d = (uu * pl[2 * k] + wa * pl[2 * k + 1]) >> 14; if (d > 0) par ^= 1; const e = d < 0 ? -d : d; if (e < near) near = e; }
      const av = va < 0 ? -va : va;
      if (s.skin === 1) { const m = (va + 300) % 150; par = m > 75 ? 1 : 0; near = m > 75 ? Math.min(m - 75, 150 - m) : Math.min(m, 75 - m); }
      else if (s.skin === 2) { if (va > 0) par ^= 1; if (av < near) near = av; }
      let a = par ? 2 : 3, bb = par ? 3 : 2, w = near < 14 ? 8 - (near >> 1) - 1 : 0;
      if (s.skin !== 1 && av > 238) { a = 4; bb = 4; w = 0; } // the cap at the pole
      if (w < 0) w = 0;
      // light from the upper left: a shaded crescent and a highlight
      const nl = (-u * 9 - v * 11 + wz * 12) >> 4;
      if (nl < 40 && w === 0) { bb = 5; w = Math.min(9, (40 - nl) >> 4); }
      else if (nl > 272) { bb = 6; w = Math.min(13, (nl - 272) >> 1) + 3; }
      pic[i] = a | (bb << 3) | (w << 6) | sc;
    }
}

// ---- the deal ----
// from a place in the arrangement s/256 of the way through a deal to its place before the deal
function before(x, n, lb, s) {
  const half = n >> 1;
  if (lb === 0) {
    const rec = REC[s], j = (x * rec) >> 16, jb = half - 1 - (((n - 1 - x) * rec) >> 16);
    if (j < half && (jb < 0 || !(x & 1))) return 2 * j;
    return 2 * jb + 1;
  }
  if (s === 0) return x;
  const b = 1 << lb, p = 512 - s, m = half >> lb;
  let j = (((x * REC[s]) >> 16) >> lb), r = x - ((j * b * p) >> 8);
  if (j < m && r < b) return 2 * j * b + r;
  const xr = n - 1 - x;
  j = ((xr * REC[s]) >> 16) >> lb; r = xr - ((j * b * p) >> 8);
  if (j < m && r < b) return (2 * (m - 1 - j) + 1) * b + b - 1 - r;
  return -1;
}
const turn = (p, k, bits, lb) => { const hi = p >> lb, m = (1 << bits) - 1; return ((((hi << k) | (hi >> (bits - k))) & m) << lb) | (p & ((1 << lb) - 1)); };

const mix = (a, b, w) => { // two inks, w/16
  const rb = (a & 0xff00ff) * (16 - w) + (b & 0xff00ff) * w, g = (a & 0xff00) * (16 - w) + (b & 0xff00) * w;
  return ((rb >>> 4) & 0xff00ff) | ((g >>> 4) & 0xff00);
};

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const s = params.st, lb = s.lb, bx = 6 - lb, by = 7 - lb, pic = s.pic, yt = s.yt, xt = s.xt;
  poster(s);
  const q = s.ax < 0 ? 0 : Math.floor((s.prog * (256 + 128)) / s.dur);
  // rows: one table for each column of the picture
  let kyw = 0;
  for (let c = 0; c < W; c++) {
    let v = s.ky * 256;
    if (s.ax === 1) v += s.dir * clamp(q - c * 2, 0, 256);
    v = (v + by * 256) % (by * 256);
    const k = v >> 8, e = EASE[v & 255];
    if (c === 32) kyw = k * 256 + e;
    if (c > 0 && s.ax !== 1) { for (let y = 0; y < H; y++) yt[c * H + y] = yt[y]; continue; }
    for (let y = 0; y < H; y++) { const p = before(y, H, lb, e); yt[c * H + y] = p < 0 ? 255 : turn(p, k, by, lb); }
  }
  const weight = (u, max) => { // how far the first and second deals show in the colours, 0..16
    const a = u < 256 ? u : u < max * 256 ? 256 : u < max * 256 + 256 ? max * 256 + 256 - u : 0;
    const b = u < 256 ? 0 : u < 512 ? u - 256 : u < max * 256 ? 256 : u < max * 256 + 256 ? max * 256 + 256 - u : 0;
    return [a >> 4, b >> 4];
  };
  const [w0, w1] = weight(kyw, Math.min(Math.max(2, s.ty), by - 1));
  const pal = s.pal, pr = s.pr;
  for (let sc = 0; sc < 2; sc++)
    for (let zx = 0; zx < 4; zx++)
      for (let k = 0; k < NI; k++) {
        const c = (z) => INKS[((s.bg[sc].w + WEAR[zx * 4 + z]) % NW) * NI + k];
        const a0 = c(0), a1 = mix(a0, c(1), w0), b2 = mix(a0, c(2), w1), b3 = mix(a1, mix(a1, c(3), w1), 16);
        const o = (sc * 16 + zx * 4) * NI + k;
        pal[o] = a0; pal[o + NI] = a1; pal[o + 2 * NI] = b2; pal[o + 3 * NI] = b3;
      }
  let last = -1;
  for (let y = 0; y < H; y++) {
    let v = s.kx * 256;
    if (s.ax === 0) v += s.dir * clamp(q - y, 0, 256);
    v += s.climb > 0 ? (s.climb * (127 - y)) >> 7 : (-s.climb * y) >> 7;
    v = (v + bx * 256) % (bx * 256);
    const k = v >> 8, e = EASE[v & 255], u = k * 256 + e;
    if (u !== last) {
      last = u;
      for (let x = 0; x < W; x++) { const p = before(x, W, lb, e); xt[x] = p < 0 ? 255 : turn(p, k, bx, lb); }
      const [x0, x1] = weight(u, Math.min(Math.max(2, s.tx + (Math.abs(s.climb) >> 8)), bx - 1));
      for (let sc = 0; sc < 2; sc++)
        for (let j = 0; j < 32; j++) {
          const o = sc * 128, a0 = pal[o + j], a1 = mix(a0, pal[o + 32 + j], x0);
          pr[o + j] = a0; pr[o + 32 + j] = a1; pr[o + 64 + j] = mix(a0, pal[o + 64 + j], x1); pr[o + 96 + j] = mix(a1, pal[o + 96 + j], x1);
        }
    }
    for (let x = 0; x < W; x++) {
      const c = xt[x], r = c === 255 ? 255 : yt[c * H + y];
      if (r === 255) { display.setPixel(x, y, 6, 6, 14); continue; }
      const p = pic[r * W + c], o = ((p >> 11) * 16 + ((c >> lb) & 3) * 4 + ((r >> lb) & 3)) * NI;
      const col = mix(pr[o + (p & 7)], pr[o + ((p >> 3) & 7)], (p >> 6) & 31);
      display.setPixel(x, y, col >> 16, (col >> 8) & 255, col & 255);
    }
  }
}
