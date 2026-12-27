// ===== Patternflow pattern =====
// Title:   One Fell Swoop
// Family:  onefellswoop
// Idea:    sketch
// Round:   744
// ===============================
// @matrix 64x128
// @knobs Swing=-1..1, Dabs=0..4, Paint=-1..1, Colours=0..1
const W = 64, H = 128, N = W * H, TICK = 16667, Q = 16384, BINS = 384, MID = BINS / 2, LINES = 16;
const PAINTS = 5, SETS = 4, PAINT = [
  0xfff1dc, 0x00a66a, 0xff9cc2, 0xff4a1c, 0x1e1a78,
  0xfff6e0, 0x1fb4ff, 0xff5a4a, 0xffd23a, 0x0c2e9c,
  0xc3a6ff, 0xd8f23c, 0xff2e88, 0xffffff, 0x005e6a,
  0x0c0a2a, 0xff2d6a, 0x19e0d0, 0xf6f24a, 0x6a3cff,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4),
    col: new Uint32Array(N), hgt: ints(N), U: ints(N), V: ints(N), tooth: new Uint8Array(N), nick: ints(BINS), amt: ints(BINS), hue: new Uint32Array(BINS),
    lc: new Uint32Array(BINS * LINES), ld: ints(BINS * LINES),
    dabs: Array.from({ length: 20 }, () => ({ n: 0, x: 0, y: 0, u: 0, v: 0, r: 0, c: 0, at: 0, big: 0 })), many: 0,
    phase: 0, t: 0, front: 0, end: 0, way: 1, px: 0, py: 0, rc: 0, half: 0, half2: 0, flip: 1, rc0: 1, full: 0, len: 0, rough: 64, wipe: 0, order: ints(PAINTS), made: ints(4), sway: 0, arcs: [{ px: 0, py: 0, rc: 0, way: 1, flip: 1, start: 0, end: 0 }, { px: 0, py: 0, rc: 0, way: 1, flip: 1, start: 0, end: 0 }], gapp: ints(BINS), start: 0, count: 0, ground: 0, on: 0, total: 0, span: 60, r: 0, a: 0, lift: 0,
    sin: ints(1026), arc: ints(258), hyp: ints(258), pal: ints(PAINTS) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
function polar(s, x, y) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  if (!big) { s.r = s.a = 0; return; }
  const q = div(small * 4096, big), i = q >> 4, f = q & 15, { arc, hyp } = s;
  s.r = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  let a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q - a;
  if (x < 0) a = 32768 - a;
  s.a = (y < 0 ? -a : a) & 65535;
}
const rnd = (s, n) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0; return (s.seed >>> 8) % n; };
const mix = (a, b, f) => { // f of 256 of the way from a to b, four bytes at once
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8 & 0xff00ff) | (((a >>> 8 & 0xff00ff) * g + (b >>> 8 & 0xff00ff) * f) & 0xff00ff00)) >>> 0;
};
const pure = (c) => (c ? (255 << ((c - 1) * 8)) >>> 0 : 0);
function arc(s, n) { // the map for one half of the swoop: how far along the blade an LED is, and how far round
  const A = s.arcs[n], { U, V } = s;
  s.half2 = n, s.rc = A.rc, s.way = A.way, s.flip = A.flip, s.start = A.start, s.end = A.end, s.front = 0;
  for (let i = 0; i < N; i++) {
    polar(s, (i % W) * 64 + 32 - A.px, (i >> 6) * 64 + 32 - A.py);
    U[i] = (s.r - A.rc) * A.flip, V[i] = ((s.a - A.start) * A.way) & 65535;
  }
}
function far(s, A, a0, way, box, cap) { // how far round before the middle of the blade is out of the box
  let t = 0;
  while (t < cap) { const a = a0 + way * t, x = A.px + ((cosine(s, a) >> 3) * (A.rc >> 3) >> 8), y = A.py + ((sine(s, a) >> 3) * (A.rc >> 3) >> 8); if (x < -box || x > W * 64 + box || y < -box || y > H * 64 + box) break; t += s.rc0; }
  return Math.min(t, cap);
}
function plan(s) {
  s.made.set(s.k);
  const k = s.k[0], tight = k + 256; // 0 is straight, 512 is loops
  const rc0 = tight < 256 ? 44 * 64 + div((256 - tight) * (256 - tight) * 330, 1024) : 44 * 64 - (tight - 256) * 5, wipe = 0;
  s.half = 40 * 64 - (tight < 256 ? 0 : (tight - 256) * 5), s.wipe = 0;
  const snake = !wipe && (s.count & 1), turn = rnd(s, 2) ? 1 : -1, down = rnd(s, 2) * 32768 + Q;
  const dir = (wipe ? rnd(s, 4) * Q : down + (snake ? turn * (1000 + rnd(s, 3000) + (tight < 256 ? tight * 14 : 3584 + (tight - 256) * 30)) : rnd(s, 9000) - 4500)) & 65535; // which way it is heading half way
  const rc = snake || wipe ? rc0 : rc0 + (tight < 256 ? rc0 >> 1 : rc0 * (512 - tight) >> 9), side = (dir - turn * Q) & 65535; // the pivot is to that side
  const jx = 32 * 64 + (wipe ? 0 : snake ? (rnd(s, 13) - 6) * 64 : cosine(s, side) * 9 >> 8), jy = 64 * 64 + (wipe ? 0 : (rnd(s, 25) - 12) * 64);
  const [A, B] = s.arcs, step = Math.max(8, div(4 * 64 * 10430, rc)), t2 = snake ? -turn : turn;
  s.rc0 = step;
  // the pivot of a left turn is on the left. from the pivot, the blade is the other way
  A.rc = B.rc = rc, A.way = turn, B.way = t2;
  A.px = jx - (cosine(s, side) * (rc >> 3) >> 11), A.py = jy - (sine(s, side) * (rc >> 3) >> 11), A.flip = 1;
  const s2 = snake ? (side + 32768) & 65535 : side;
  B.px = jx - (cosine(s, s2) * (rc >> 3) >> 11), B.py = jy - (sine(s, s2) * (rc >> 3) >> 11), B.flip = snake ? -1 : 1;
  const cap = tight < 256 ? 26000 : 26000 + (tight - 256) * (snake ? 90 : 20);
  const back = far(s, A, side, -turn, wipe ? 10 * 64 : -7 * 64, cap), on = far(s, B, s2, t2, wipe ? 14 * 64 : 14 * 64, cap);
  A.start = (side - turn * back) & 65535, A.end = back, B.start = s2, B.end = on;
  for (let i = 0, a = 128, b = rnd(s, 256), at = 0, n = 6; i < BINS; i++) { if (at === n) a = b, b = rnd(s, 256), at = 0, n = 4 + rnd(s, 6); const t = div(at++ * 256, n); s.nick[i] = a + ((b - a) * (t * t * (768 - 2 * t) >> 16) >> 8), s.amt[i] = 0, s.hue[i] = 0; }
  s.rough = 100 + (s.k[2] * 40 >> 8);
  s.many = 0;
  const n = [2, 3, 5, 8, 12][(s.k[1] + 128) >> 8], gap = div(s.half * 2, n), { order } = s, size = 256 + (s.k[2] < 0 ? s.k[2] * 90 >> 8 : s.k[2] * 40 >> 8);
  for (let i = 0; i < PAINTS; i++) order[i] = i;
  for (let i = PAINTS - 1; i > 0; i--) { const j = rnd(s, i + 1), t = order[i]; order[i] = order[j], order[j] = t; }
  const add = (n, u, v, r, c, at) => { const d = s.dabs[s.many++], A = s.arcs[n], a = A.start + A.way * v, q = A.rc + u * A.flip; d.n = n, d.u = u, d.v = v, d.r = r, d.c = c, d.x = A.px + ((cosine(s, a) * (q >> 3)) >> 11), d.y = A.py + ((sine(s, a) * (q >> 3)) >> 11), d.at = at; };
  for (let i = 0; i < n; i++) { const u = -s.half + gap * i + (gap >> 1); add(0, u, div((6 * 64 + rnd(s, 400)) * 10430, Math.max(rc + u, 600)), clip(gap * 5 >> 3, 160, 11 * 64) * size >> 8, order[i % PAINTS], 2 + div(i * 20, n)); }
  for (let i = 0; i < 2; i++) { const e = rnd(s, n), u = -s.half + gap * e + (gap >> 1); add(1, u, (B.end >> 3) + rnd(s, B.end >> 1), clip(gap * 5 >> 3, 200, 9 * 64) * size >> 8, order[(e + 2) % PAINTS], 22 + i * 4); }
  arc(s, 0);
  s.phase = 0, s.t = 0, s.full = A.end + B.end, s.span = 62;
}
function line(s, at, l) { // the blade moves on to angle at: what it picks up and what it leaves
  const { amt, hue, nick, lc, ld, dabs, gapp } = s, pour = 256 + (s.k[2] < 0 ? s.k[2] * 150 >> 8 : s.k[2]), len = s.len;
  for (let j = 0; j < s.many; j++) {
    const d = dabs[j];
    if (d.n !== s.half2) continue;
    const e = ((at - d.v) * (s.rc + d.u * s.flip >> 6)) / 163 | 0; // 64ths of an LED
    if (e >= d.r || e <= -d.r) continue;
    const h = root(d.r * d.r - e * e), b0 = Math.max(0, MID + ((d.u - h) >> 5)), b1 = Math.min(BINS - 1, MID + ((d.u + h) >> 5));
    for (let b = b0; b <= b1; b++) {
      const o = (b - MID) * 32 + 16 - d.u, z = root(Math.max(0, d.r * d.r - e * e - o * o)), p = z * pour * len >> 11;
      if (p <= 0) continue;
      hue[b] = mix(hue[b], pure(d.c), Math.min(256, div(p * (d.n ? 1400 : 512), amt[b] + p))), amt[b] += p;
    }
  }
  const o = l * BINS;
  let pa = amt[0], ph = hue[0];
  for (let b = 1; b < BINS - 1; b++) { // it spreads sideways a little
    const a = amt[b], c = hue[b], f = amt[b + 1] + pa;
    if (f + a) { const m = f >> 5; if (m) { const w = div(m * 256, a + m + 1); hue[b] = mix(c, pa > amt[b + 1] ? ph : hue[b + 1], Math.min(w, 200)); } amt[b] = a - (a >> 4) + m; }
    pa = a, ph = c;
  }
  const edge = (s.half >> 5);
  for (let b = 0; b < BINS; b++) {
    if (Math.abs(b - MID) > edge) { lc[o + b] = 0, ld[o + b] = 0; continue; }
    gapp[b] += ((rnd(s, 256) - gapp[b]) * 40 >> 8);
    const want = 50 + (nick[b] >> 2), give = Math.min(want, amt[b] >> 4);
    amt[b] -= Math.min(amt[b], (give * len * 256) >> 14);
    lc[o + b] = hue[b], ld[o + b] = s.wipe ? give : clip(give * 6 - (gapp[b] - 60) * 2, 0, 256) * give >> 8;
  }
}
function sweep(s, to) {
  const from = s.front, { U, V, col, hgt, lc, ld, nick } = s, far = (s.rc + Math.min(s.half, 4000)) >> 6;
  if (to <= from) return;
  const n = clip(div((to - from) * far, 10430) + 1, 1, LINES), step = div(to - from, n) + 1;
  s.len = Math.max(1, div(step * far, 163)); // 64ths of an LED to a line
  for (let l = 0; l < n; l++) line(s, from + l * step, l);
  for (let i = 0; i < N; i++) {
    let v = V[i] - from;
    if (!from && v > 65200) v = 0;
    if (v < 0 || v >= to - from) continue;
    const u = U[i] + (MID * 32), b = u >> 5, f = (u & 31) << 3;
    if (b < 0 || b >= BINS - 1) continue;
    const o = Math.min(n - 1, div(v, step)) * BINS + b, d = (ld[o] * (256 - f) + ld[o + 1] * f) >> 8;
    if (!d) continue;
    const c = ld[o] ? ld[o + 1] ? mix(lc[o], lc[o + 1], f) : lc[o] : lc[o + 1];
    const cover = clip(d * 9, 0, 256);
    col[i] = mix(col[i], c, cover);
    const e = s.half - Math.abs(U[i]), lip = e < 128 && !s.wipe ? 60 : 0, h = 40 + (nick[b] * s.rough >> 8) + (d >> 1) + lip;
    hgt[i] += (h - hgt[i]) * cover >> 8;
  }
  s.front = to;
}
function drop(s, d, r) { // a dab is squeezed on to the canvas, a little out of round
  const o = r + (r >> 2), x0 = Math.max(0, (d.x - o) >> 6), x1 = Math.min(W - 1, (d.x + o) >> 6), y0 = Math.max(0, (d.y - o) >> 6), y1 = Math.min(H - 1, (d.y + o) >> 6);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x;
    polar(s, x * 64 + 32 - d.x, y * 64 + 32 - d.y);
    const e = r + ((sine(s, s.a * 3 + d.u * 90) + sine(s, s.a * 2 + d.v * 50)) * r >> 18), a = clip((e - s.r + 32) << 2, 0, 256);
    if (!a) continue;
    const z = 256 - clip(div(s.r * 256, e), 0, 256), lift = z < 128 ? 256 - ((128 - z) * (128 - z) >> 6) : 256;
    s.col[i] = mix(s.col[i], pure(d.c), a), s.hgt[i] += (70 + (lift * Math.min(r, 420) >> 9) - s.hgt[i]) * a >> 8;
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t++, s.sway = (s.sway + 300) & 65535;
  if (s.phase !== 1 && (Math.abs(k[0] - s.made[0]) > 30 || Math.abs(k[1] - s.made[1]) > 130 || Math.abs(k[2] - s.made[2]) > 30)) s.tapped = 1;
  if (s.tapped && s.phase !== 1) { s.tapped = 0, s.count++, plan(s); for (let j = 0; j < s.many; j++) drop(s, s.dabs[j], s.dabs[j].r); s.phase = 1, s.t = 0; }
  if (s.phase === 0) {
    for (let j = 0; j < s.many; j++) { const d = s.dabs[j], e = s.t - d.at; if (e === 0 || e === 2 || e === 4) drop(s, d, d.r * (6 + e * 3 >> 1) >> 3 > d.r ? d.r : d.r * (10 + e * 3 >> 1) >> 3); }
    if (s.t > 34) s.phase = 1, s.t = 0;
  } else if (s.phase === 1) {
    const x = div(s.t * 1024, s.span), e = (x * x >> 10) * (3072 - 2 * x) >> 10, to = div(s.full * e, 1024), cut = s.arcs[0].end; // slow, fast, slow
    if (s.half2 === 0) { sweep(s, Math.min(to, cut)); if (to > cut) arc(s, 1); }
    if (s.half2 === 1) sweep(s, to - cut);
    if (s.t >= s.span) s.phase = 2, s.t = 0;
  } else if (s.t > 6) s.count++, plan(s);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want);
    for (let i = 0; i < N; i++) s.tooth[i] = rnd(s, 256);
    s.count = 0, s.hgt.fill(60), plan(s);
    for (let j = 0; j < s.many; j++) drop(s, s.dabs[j], s.dabs[j].r);
    s.phase = 1, s.t = 0;
    while (s.phase === 1) step(s);
    s.count = 1, plan(s);
    for (let j = 0; j < s.many; j++) drop(s, s.dabs[j], s.dabs[j].r);
    s.phase = 1, s.t = 6;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { col, hgt, U, V, pal } = s, at = s.k[3] * (SETS - 1), set = Math.min(SETS - 2, at >> 8), f = clip((at - set * 256 - 64) * 2, 0, 256);
  for (let i = 0; i < PAINTS; i++) pal[i] = mix(PAINT[set * PAINTS + i], PAINT[(set + 1) * PAINTS + i], f);
  const la = 8192 + (sine(s, s.sway) * 7000 >> 14), deep = 320 + (s.k[2] * 120 >> 8), lx = cosine(s, la) * deep >> 14, ly = sine(s, la) * deep >> 14;
  const blade = s.phase === 1 || (s.phase === 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = col[i], w1 = c & 255, w2 = c >>> 8 & 255, w3 = c >>> 16 & 255, w4 = c >>> 24, w0 = Math.max(0, 256 - w1 - w2 - w3 - w4);
    let rb = ((pal[0] & 0xff00ff) * w0 + (pal[1] & 0xff00ff) * w1 + (pal[2] & 0xff00ff) * w2 + (pal[3] & 0xff00ff) * w3 + (pal[4] & 0xff00ff) * w4) / 256 >>> 0;
    let g = ((pal[0] >> 8 & 255) * w0 + (pal[1] >> 8 & 255) * w1 + (pal[2] >> 8 & 255) * w2 + (pal[3] >> 8 & 255) * w3 + (pal[4] >> 8 & 255) * w4) >> 8;
    let r = rb >>> 16 & 255, b = rb & 255;
    const L = x ? hgt[i - 1] : hgt[i], R = x < W - 1 ? hgt[i + 1] : hgt[i], T = y ? hgt[i - W] : hgt[i], B = y < H - 1 ? hgt[i + W] : hgt[i];
    let sh = clip(((R - L) * lx + (B - T) * ly) >> 8, -120, 120), spec = sh > 44 ? (sh - 44) * 3 >> 1 : 0; // the light is up on the left
    let m = 236 + sh;
    if (blade && s.on >= 0) {
      let dv = V[i] - s.front; if (dv > 32768) dv -= 65536; if (dv < -32768) dv += 65536;
      const u = U[i], e = div(dv * ((s.rc + u * s.flip) >> 6), 163);
      if (u > -s.half - 100 && u < s.half + 100 && e > -480 && e < 330) {
        if (e > 60) { // the paint it pushes in front
          const q = clip((u >> 5) + MID, 0, BINS - 1), a = s.amt[q], fat = Math.min(a >> 4, 260);
          if (s.phase === 1 && e - 60 < fat) {
            const h = s.hue[q], a1 = h & 255, a2 = h >>> 8 & 255, a3 = h >>> 16 & 255, a4 = h >>> 24, a0 = Math.max(0, 256 - a1 - a2 - a3 - a4), z = e - 60 < fat >> 1 ? 0 : (e - 60 - (fat >> 1)) * 100 / fat | 0;
            r = ((pal[0] >> 16 & 255) * a0 + (pal[1] >> 16 & 255) * a1 + (pal[2] >> 16 & 255) * a2 + (pal[3] >> 16 & 255) * a3 + (pal[4] >> 16 & 255) * a4) >> 8;
            g = ((pal[0] >> 8 & 255) * a0 + (pal[1] >> 8 & 255) * a1 + (pal[2] >> 8 & 255) * a2 + (pal[3] >> 8 & 255) * a3 + (pal[4] >> 8 & 255) * a4) >> 8;
            b = ((pal[0] & 255) * a0 + (pal[1] & 255) * a1 + (pal[2] & 255) * a2 + (pal[3] & 255) * a3 + (pal[4] & 255) * a4) >> 8;
            m = 270 - z * 2, spec = 0;
          }
        } else if (e > -200) { const q = e > -20 ? 24 : e > -90 ? 250 : e > -150 ? 170 : 70; r = q, g = q, b = Math.min(255, q + 14), m = 256, spec = 0; }
        else m = m * (130 + ((-200 - e) * 126 / 280 | 0)) >> 8;
      }
    }
    display.setPixel(x, y, clip((r * m >> 8) + spec, 0, 255), clip((g * m >> 8) + spec, 0, 255), clip((b * m >> 8) + spec, 0, 255));
  }
}
