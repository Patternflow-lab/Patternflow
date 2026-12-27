// ===== Patternflow pattern =====
// Title:   Put Your Foot Down
// Family:  underfoot
// Fabric:  soles
// @matrix 64x128
// @knobs Toes=-1..1, Feet=0..4, Stomp=-1..1, Shoes=0..1
const W = 64, H = 128, TICK = 8333, BEAT = 55, TX = 64, TY = 128, OX = 32, OY = 20, LEN = 88; // a tick is in microseconds, 120 a second, and a beat in ticks; the picture of a sole, one texel to an LED at full size, and where its heel is in it
const CP = [0, 0, 0, 2, 0, 104, 7, 0, 170, 14, 0, 189, 24, -10, 176, 36, -26, 154, 46, -22, 170, 56, -5, 208, 64, 10, 224, 72, 19, 211, 79, 27, 173, 84, 33, 118, 87, 38, 56, 88, 38, 0]; // the outline of a left shoe from heel to toe: how far up, where its middle is and half its width, both in 16ths
const LAMPS = [0xff3c6e, 0x00b478, 0xff7820, 0x0060e0, 0x6e32ff, 0x5abe00, 0xff2828, 0x00c878]; // two lamps to a set, and what they make together is the ground
const SHOES = [ // the sole, the heel and the tread
  0x141c78, 0xff3c3c, 0xfff4dc,
  0xf02828, 0x1428a0, 0xfff0dc,
  0xffb400, 0xf03c78, 0x281478,
  0x008c5a, 0x5a1ea0, 0xffb4d2,
];
const SIZE = [448, 346, 282, 176, 122], LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const HX = 14 * 256 + 100, REST = -1;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (a, b) => Math.trunc(a / b);
const mul = (a, b) => Math.floor((a * b) / 4096);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const half = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's sine, Q14, half a turn in 2048
const sine = (a) => ((a &= 4095) < 2048 ? half(a) : -half(a - 2048));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
const ease = (t) => (((t * t) >> 12) * (12288 - 2 * t)) >> 12; // 0 to 4096 and the same back, slow at both ends
const ints = (n) => new Int32Array(n);

const gap = new Uint8Array(TX * TY), tread = new Uint8Array(TX * TY * 4), SOFT = new Uint8Array(1025); // how far each texel is from the edge of the sole, in quarters and 128 on it, less inside; the four treads; and a soft edge
function lug(style, x, y, d) { // is there rubber here. All in 16ths, x from the middle and y from the heel, d in from the edge
  if (d < 34) return 0;
  const c = x < 5 ? 5 - x : x - 5, m = (v, n) => ((v % n) + n) % n;
  if (style === 0) {
    const r = root((x - 8) * (x - 8) + (y - 992) * (y - 992));
    if (r < 146) return m(r, 58) < 30 ? 1 : 0;
    if (y > 480 && y < 700) return 0;
    const z = m(x + 640, 144) - 72;
    return m(y + (((z < 0 ? -z : z) * 230) >> 8), 84) < 42 ? 1 : 0;
  }
  if (style === 1) {
    if (y > 490 && y < 680) return 0;
    const j = over(y, 104), u = m(x + (j & 1 ? 52 : 0) + 1040, 104) - 52, v = y - j * 104 - 52;
    return u * u + v * v < 1400 ? 1 : 0;
  }
  if (style === 2) return m(y + ((sine((x + 512) * 17) * 36) >> 14) + 200, 106) < 52 ? 1 : 0;
  if (d < 104) return m(y, 128) < 88 ? 1 : 0;
  return c < 16 ? 0 : m(y + ((c * 205) >> 8), 176) < 104 ? 1 : 0;
}
function make() {
  const mid = ints(LEN + 1), wide = ints(LEN + 1);
  for (let y = 0, i = 0; y <= LEN; y++) {
    while (i < 12 && y > CP[i * 3 + 3]) i++;
    const a = i * 3, t = over((y - CP[a]) * 4096, CP[a + 3] - CP[a]), e = ease(t);
    mid[y] = CP[a + 1] + (((CP[a + 4] - CP[a + 1]) * e) >> 12), wide[y] = CP[a + 2] + (((CP[a + 5] - CP[a + 2]) * (i > 1 && i < 11 ? e : t)) >> 12);
  }
  for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
    const x = (i - OX) * 16, y = (j - OY) * 16;
    let best = 1 << 30;
    for (let k = 0; k <= LEN; k++) for (let s = -1; s < 2; s += 2) { const u = mid[k] + s * wide[k] - x, v = k * 16 - y, q = u * u + v * v; if (q < best) best = q; }
    const r = root(best), y1 = j - OY, on = y1 >= 0 && y1 <= LEN && Math.abs(x - mid[clip(y1, 0, LEN)]) <= wide[clip(y1, 0, LEN)];
    gap[j * TX + i] = clip(128 + (on ? -(r >> 2) : r >> 2), 0, 255);
    for (let s = 0; s < 4; s++) { let n = 0; if (on) for (let a = 0; a < 9; a++) n += lug(s, x + ((a % 3) - 1) * 5, y + (over(a, 3) - 1) * 5, r); tread[s * TX * TY + j * TX + i] = over(n * 255, 9); }
  }
  for (let i = 0; i <= 1024; i++) SOFT[i] = Math.min(255, ease(i * 4) >> 4);
}
const F = 8; // feet at most
const newState = () => ({ acc: 0, first: 1, seed: 0, count: 0, k: ints(4), want: ints(4), clock: 0, kind: -1, at: 0, last: -1, body: 0, turn: 0, lamps: 0, was: 0, fade: 256, shake: 0, jolt: 0, wait: 0, feet: 0,
  x: ints(F), y: ints(F), a: ints(F), x0: ints(F), y0: ints(F), a0: ints(F), x1: ints(F), y1: ints(F), a1: ints(F), t: ints(F), n: ints(F), lift: ints(F), way: ints(F), h: ints(F), p: ints(F) });
const rnd = (s) => hash(s.seed + s.count++);
const BEATS = [4, 6, 5, 4, 2, 4, 4, 4];
const SLIDE = 0, STEP = 1, TAP = 2, JUMP = 3, FALL = 4, HANG = 5;
const many = (s) => (s.k[1] < 180 ? 1 : s.k[1] < 660 ? 2 : s.k[1] < 900 ? 4 : 8);
function go(s, f, x, y, a, lift, n, way) { // send every dancer's foot f, 0 the left and 1 the right, to a place, in n ticks. Every other dancer does it with the other foot
  for (let d = 0; d * 2 < Math.max(2, s.feet); d++) {
    const i = d * 2 + (s.feet < 2 ? 0 : f ^ (d & 1)), m = d & 1 ? -1 : 1;
    if (i >= s.feet) continue;
    s.x0[i] = s.x[i], s.y0[i] = s.y[i], s.a0[i] = s.a[i], s.x1[i] = s.feet < 2 ? over(x * m, 5) : x * m, s.y1[i] = y, s.a1[i] = a * m, s.t[i] = -d * 4, s.n[i] = n, s.lift[i] = lift, s.way[i] = way;
  }
}
const home = (f) => (f ? HX : -HX);
function beat(s) { // one beat of one of the dances
  const i = s.at, f = i & 1, L = 256, B = BEAT;
  switch (s.kind) {
    case 0: go(s, f, home(f), 0, 0, 256, B - 3, STEP); break; // on the spot
    case 1: for (let g = 0; g < 2; g++) go(s, g, home(g), 0, i === 5 ? 0 : f ? -350 : 350, 0, B - 8, SLIDE); break; // the twist
    case 2: for (let g = 0; g < 2; g++) go(s, g, home(g), 0, i === 4 ? 0 : (g ? 1 : -1) * (f ? -300 : 300), 0, B - 8, SLIDE); break; // toes out and toes in
    case 3: go(s, i >> 1, home(i >> 1), 0, 0, 0, B - 4, TAP); break;
    case 4: if (!i) { s.turn += s.jolt; for (let g = 0; g < 2; g++) go(s, g, home(g), 0, 0, 400, B * 2 - 6, JUMP); } break;
    case 5: go(s, f, i < 2 ? -over(home(f), 3) : home(f), i < 2 ? (f ? -20 : 18) * L : 0, i < 2 ? 200 : 0, 256, B - 3, STEP); break; // one across the other and back
    case 6: for (let g = 0; g < 2; g++) go(s, g, home(g), i === 3 ? 0 : (g === f ? 24 : -24) * L, 0, i === 3 ? 230 : 0, B - 6, i === 3 ? STEP : SLIDE); break; // scissors
    case 7: if (!i) go(s, 1, home(1), 0, 0, 300, B * 4 - 6, HANG), go(s, 0, 0, 0, 0, 0, B - 20, SLIDE); else if (i === 1) go(s, 0, 0, 0, 4096, 0, B * 2, SLIDE); else if (i === 3) go(s, 0, home(0), 0, 4096, 0, B - 8, SLIDE); break; // round on one
  }
}
function pick(s) {
  let k = s.kind;
  if (k === 7) for (let i = 0; i < F; i++) s.a[i] = s.a1[i] = s.a0[i] = 0;
  while (k === s.kind || k === s.last) k = rnd(s) & 7;
  s.last = s.kind, s.kind = k, s.at = 0;
  if (k === 4) s.jolt = rnd(s) & 1 ? 2048 : -2048;
}
function enter(s) { // they come down out of nowhere, the left foot first
  s.feet = many(s), s.kind = 8, s.at = 0, s.clock = 0;
  for (let i = 0; i < F; i++) s.x[i] = home(i & 1), s.y[i] = s.a[i] = 0, s.h[i] = 1500, s.p[i] = 0;
  go(s, 0, home(0), 0, 0, 420, 42, FALL), go(s, 1, home(1), 0, 0, 640, 78, FALL);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (many(s) !== s.feet) enter(s);
  if (++s.clock >= BEAT) {
    s.clock = 0;
    if (++s.at >= (s.kind === 8 ? 2 : BEATS[s.kind])) pick(s);
    if (s.kind < 8) beat(s);
  }
  const d = s.turn - s.body;
  s.body += d >> 4 || (d > 0 ? 1 : 0);
  s.shake -= s.shake >> 4 || (s.shake > 0 ? 1 : 0), s.wait++;
  if (s.fade < 256) s.fade += 8;
  const high = s.k[2] < 0 ? 256 + ((s.k[2] * 236) >> 8) : 256 + ((s.k[2] * 330) >> 8);
  for (let i = 0; i < s.feet; i++) {
    if (s.t[i] >= s.n[i]) continue;
    const t = ++s.t[i], n = s.n[i], way = s.way[i];
    if (t <= 0) continue;
    const u = over(t * 4096, n), w = 4096 - u, e = way === SLIDE ? (u < 2048 ? ease(u) : ease(u)) : way === HANG ? 0 : ease(clip(((u - 600) * 5) >> 2, 0, 4096));
    s.x[i] = s.x0[i] + (((s.x1[i] - s.x0[i]) * e) >> 12), s.y[i] = s.y0[i] + (((s.y1[i] - s.y0[i]) * e) >> 12), s.a[i] = s.a0[i] + (((s.a1[i] - s.a0[i]) * e) >> 12);
    if (way === SLIDE) s.h[i] = s.p[i] = 0;
    else if (way === TAP) s.h[i] = 0, s.p[i] = (sine(u >> 1) * 300) >> 14;
    else {
      const m = way === FALL ? 0 : way === HANG ? 700 : 2048, up = u < m, q = up ? 4096 - over(u * 4096, m) : over((u - m) * 4096, 4096 - m), z = 4096 - ((q * q) >> 12), v = way === HANG && !up ? clip((w * 5) >> 0, 0, 4096) : 0;
      s.h[i] = (((s.lift[i] * (way === HANG && !up ? 4096 - (((4096 - v) * (4096 - v)) >> 12) : z)) >> 12) * high) >> 8;
      s.p[i] = way === STEP ? (((up ? -170 : 170) * sine(q >> 1)) >> 14) * high >> 8 : 0; // off the toe and on to the heel
    }
    if (t === n) {
      s.h[i] = s.p[i] = 0;
      if (s.lift[i]) s.shake = Math.max(s.shake, (s.lift[i] * high) >> 8);
      if (way === JUMP && !i) s.was = s.lamps, s.lamps = (s.lamps + 1) & 3, s.fade = 0;
    }
  }
}
export function setup(params) { make(); params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, enter(s);
  if (input && input.btnPressed && input.btnPressed[0] && s.wait > 60) { s.wait = 0, s.last = s.kind, s.kind = 4, s.at = 0, s.clock = 0, s.jolt = rnd(s) & 1 ? 2048 : -2048; for (let i = 0; i < F; i++) s.a[i] &= 4095, s.a[i] -= s.a[i] > 2048 ? 4096 : 0; beat(s); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const near = ints(W), far = ints(W), row = new Uint32Array(W), REC = ints(256), WEAR = ints(256); // what is left of either lamp along a row; the row itself; and how soft and how strong a shadow is by the height
const from = ints(F * 3), a11 = ints(F * 3), a12 = ints(F * 3), a21 = ints(F * 3), a22 = ints(F * 3), cx = ints(F * 3), cy = ints(F * 3), z0 = ints(F), zv = ints(F), use = ints(F * 3);
let x0 = 0, x1 = 0;
function span(u, du, top) { // the LEDs of a row where u is on the picture
  if (!du) { if (u < 0 || u >= top) x1 = -1; return; }
  const a = Math.floor(-u / du), b = Math.floor((top - 1 - u) / du);
  if (du > 0) x0 = Math.max(x0, a * du + u < 0 ? a + 1 : a), x1 = Math.min(x1, b);
  else x0 = Math.max(x0, b * du + u >= top ? b + 1 : b), x1 = Math.min(x1, a);
}
export function draw(display, params) {
  const s = params.st, k1 = s.k[0], bend = Math.abs(k1), kk = s.k[1], ki = Math.min(3, kk >> 8);
  const size = ((SIZE[ki] + (((SIZE[ki + 1] - SIZE[ki]) * (kk - ki * 256)) >> 8)) * (256 - ((bend * 44) >> 8))) >> 8; // 256ths of an LED to a texel
  const toes = (k1 * 290) >> 8, n = s.feet, sx = s.shake ? ((sine(s.wait * 700) * Math.min(s.shake, 700)) >> 14) : 0;
  const A = blend(LAMPS[s.was * 2], LAMPS[s.lamps * 2], s.fade), B = blend(LAMPS[s.was * 2 + 1], LAMPS[s.lamps * 2 + 1], s.fade);
  const kt = s.k[3] <= 15 ? 0 : (s.k[3] - 15) * 3.1875 | 0, set = Math.min(3, kt >> 8), cut = set > 2 ? 9999 : ((kt & 255) * 100) >> 8, next = Math.min(3, set + 1); // the next pair comes on from the heel up
  for (let i = 0; i < n; i++) {
    const d = i >> 1, face = n > 2 && !(d & 1) ? 2048 : 0, m = i & 1 ? 1 : -1, b = s.body + face, cb = sine(b + 1024), sb = sine(b);
    const px = s.x[i] + m * ((bend * 1100) >> 8) * (n > 1 ? 1 : 0), py = s.y[i], ang = s.a[i] + m * toes + b, ca = sine(ang + 1024), sa = sine(ang);
    const mx = n > 4 ? (d < 2 ? 16 : 48) : 32, my = n > 2 ? (d & 1 ? 96 : 32) : 64;
    const X = mx * 256 + ((((px * cb) >> 14) + ((py * sb) >> 14)) * size >> 8) + sx, Y = my * 256 + ((((px * sb) >> 14) - ((py * cb) >> 14)) * size >> 8);
    const ux = (-m * ca * size) >> 10, uy = (-m * sa * size) >> 10, vx = (sa * size) >> 10, vy = (-ca * size) >> 10; // LEDs to a texel, Q12
    const p = s.p[i], pivot = p > 0 ? OY + 10 : OY + 66; // it turns on its heel or on its toe
    z0[i] = s.h[i] * 16 - p * pivot * 16 / 64 | 0, zv[i] = p; // the height, 256ths, of texel v is (z0 * 4 + v * p) / 64... kept in 16ths
    for (let q = 0; q < 3; q++) { // the sole, and the shadow each lamp throws of it. A leaning sole's shadow is only sheared, so all three are straight lines through the same picture
      const j = i * 3 + q, ox = q ? (q > 1 ? 17 : -17) * size : 0, oy = q ? 8 * size : 0; // LEDs a height of one moves the shadow, 256ths
      const grow = q ? 256 + (Math.min(1400, s.h[i]) * 40 >> 8) : 256;
      const fux = ux * grow >> 8, fuy = uy * grow >> 8, fvx = (vx * grow >> 8) + (ox * p >> 10), fvy = (vy * grow >> 8) + (oy * p >> 10);
      const det = (fux * fvy >> 12) - (fvx * fuy >> 12), base = s.h[i] - (p * pivot >> 6);
      const c0 = X + (ox * base >> 8), c1 = Y + (oy * base >> 8);
      a11[j] = over(fvy * 4096, det), a12[j] = over(-fvx * 4096, det), a21[j] = over(-fuy * 4096, det), a22[j] = over(fux * 4096, det);
      // texel (OX, OY + 44) sits at the middle of the foot, and the shear counts from texel row 0
      cx[j] = c0 + (q ? (ox * p >> 10) * (OY + 44) >> 4 : 0), cy[j] = c1 + (q ? (oy * p >> 10) * (OY + 44) >> 4 : 0);
      use[j] = q ? (s.h[i] || p ? 1 : 0) : base > 130 && s.h[i] > 130 ? 0 : 1;
    }
  }
  const aa = over(180 * 256, size); // half an LED's worth of edge, in 256ths of a texel
  for (let i = 0; i < 256; i++) REC[i] = over(1 << 22, aa + i * 8 * 7), WEAR[i] = 256 - Math.min(140, i * 7 >> 2); // by 8ths of a height... 
  const order = [0, 1, 2, 3, 4, 5, 6, 7].slice(0, n).sort((a, b) => s.h[b] + Math.abs(s.p[b]) - s.h[a] - Math.abs(s.p[a]) || a - b);
  for (let y = 0; y < H; y++) {
    const da = (y - 26) * (y - 26), db = (y - 50) * (y - 50);
    for (let x = 0; x < W; x++) near[x] = 256 - ((da + (x - 4) * (x - 4) * 2) >> 7), far[x] = 256 - ((db + (x - 60) * (x - 60) * 2) >> 7);
    const Y = y * 256 + 128;
    const begin = (j) => { x0 = 0, x1 = W - 1; const ex = 128 - cx[j], ey = Y - cy[j]; const u = ((a11[j] * ex + a12[j] * ey) >> 8) + OX * 4096, v = ((a21[j] * ex + a22[j] * ey) >> 8) + (OY + 44) * 4096; span(u, a11[j], 63 * 4096), span(v, a21[j], 127 * 4096); U = u + a11[j] * x0, V = v + a21[j] * x0; };
    let U = 0, V = 0;
    const look = (T, o) => { const p = o + (V >> 12) * TX + (U >> 12), fu = (U >> 4) & 255, fv = (V >> 4) & 255; return ((T[p] * (256 - fu) + T[p + 1] * fu) * (256 - fv) + (T[p + TX] * (256 - fu) + T[p + TX + 1] * fu) * fv) >> 8; }; // 256ths
    for (let i = 0; i < n; i++) for (let q = 1; q < 3; q++) {
      const j = i * 3 + q, on = q > 1 ? far : near;
      if (!use[j]) continue;
      begin(j);
      for (let x = x0; x <= x1; x++, U += a11[j], V += a21[j]) {
        const z = Math.max(0, s.h[i] + (((V >> 12) - (s.p[i] > 0 ? OY + 10 : OY + 66)) * s.p[i] >> 6)), g = look(gap, 0) - 32768, r = REC[Math.min(255, z >> 3)];
        const e = clip(512 - (g * r >> 15), 0, 1024);
        if (e) on[x] = on[x] * (256 - (SOFT[e] * WEAR[Math.min(255, z >> 3)] >> 8)) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const a = near[x], b = far[x];
      row[x] = (Math.min(255, 26 + (((A >> 16) * a + (B >> 16) * b) >> 8)) << 16) | (Math.min(255, 8 + ((((A >> 8) & 255) * a + ((B >> 8) & 255) * b) >> 8)) << 8) | Math.min(255, 48 + (((A & 255) * a + (B & 255) * b) >> 8));
    }
    for (const i of order) {
      const j = i * 3;
      if (!use[j]) continue;
      begin(j);
      for (let x = x0; x <= x1; x++, U += a11[j], V += a21[j]) {
        const v = V >> 12, z = Math.max(0, s.h[i] + ((v - (s.p[i] > 0 ? OY + 10 : OY + 66)) * s.p[i] >> 6));
        if (z > 134) continue;
        const g = look(gap, 0) - 32768, e = clip(512 - (g * REC[z >> 3] >> 15), 0, 1024);
        if (!e) continue;
        const on = v - OY < cut ? next : set, st = cut > 100 ? set : on, c = 256 - Math.min(256, z * 3), t = look(tread, st * TX * TY) >> 8, w = (110 * (256 - c) + t * c) >> 8;
        const rim = clip(256 + (g >> 2 >> 2), 0, 256) >> 2, q = st * 3;
        const col = blend(blend(v < OY + 30 ? SHOES[q + 1] : SHOES[q], 0, rim), SHOES[q + 2], w);
        row[x] = blend(row[x], col, SOFT[e] * Math.min(256, 300 - z * 2) >> 8);
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, row[x] >> 16, (row[x] >> 8) & 255, row[x] & 255);
  }
}
