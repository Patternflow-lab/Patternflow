// ===== Patternflow pattern =====
// Title:   Still Turning
// Family:  torsion
// Idea:    One thin sheet of light, loosely rolled, stands in the dark and every row of it can do nothing but turn, each row pulling on the two beside it, so a turn given at one end runs through the whole body as a knot, bounces off the other end and dies away, and wherever the sheet folds over itself its own light piles up into a bright line.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the torsional wave machine John Shive built at Bell Labs in 1959, rows free to turn on one line and coupled to their neighbours (from memory, not checked), here with a rolled translucent sheet in place of the rods; the bright lines are the folds of a projected sheet, where light per LED goes as one over how fast the sheet moves across it; original, pattern round 679
// Round:   679
// ===============================
// @matrix 64x128
// @knobs Wind=-1..1, Roll=0..4, Threads=-1..1, Loose=-1..1
//
// Knob 1: Wind. How far the sheet is wound between its two ends when it is left alone. At 0 it is about half a turn; to the right it is wrung up to nearly five turns; a little to the left it goes flat, and from there it winds the other way, up to four. The winding goes in at the ends and reaches the middle last.
// Knob 2: Roll. How tightly the sheet is rolled round its own axis. At 0 it is a nearly flat band that goes thin when it turns edge on; at 2 it is an open roll with one edge inside; past half way it stands thinner, and at 4 it is a slim scroll of a turn and a half with the far colour at its core.
// Knob 3: Threads. How the sheet's light is shared out. At -1 it is one smooth film; at 0 a film with fine threads in it; at 1 there is no film and only a few bright threads are left.
// Knob 4: Loose. How hard a row pulls on the next. At -1 the sheet is stiff and turns as one piece; at 1 a turn creeps along it, and it stays wrung in several places at once.
// Buttons: K1 tap gives the top end a turn, and it runs down. K2 tap gives the bottom end one, and it runs up; two of them pass through each other. K3 tap turns the middle, and it runs both ways. K4 tap turns the top end and sends the next two colours down with that turn.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NS = 160; // samples across the sheet
const TURN = 1 << 26; // one turn of a row
const REACH = 6400; // the farthest a point of the cross-section may lie from the axis, 4096 to the body's half width
const LEVELS = 256, KICKS = 4, STAGES = 5;
const DONE = (H + 24) * 256; // the new colours have run off the other end
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const tdiv = (a, b) => Math.trunc(a / b);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1025); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sinA = (a) => { // 65536 to the turn
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cosA = (a) => sinA(a + 16384);
const ENV = new Int32Array(257); // the half width along the body, from the middle to a tip, Q8
for (let i = 0; i <= 256; i++) {
  const a = (i * i) >> 8, x = 65536 - ((a * i * 3 + a * a) >> 2), r = isqrt(x);
  ENV[i] = (r + ((r * r) >> 8)) >> 1;
}
const WRING = new Int32Array(257); // how much of its width a row keeps by how hard it is wrung: 256 is an eighth of a turn from one row to the next
for (let i = 0; i <= 256; i++) WRING[i] = tdiv(256 * 256, isqrt(65536 + i * i * 26));

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// two colours at a time, the side near you and the side away: where the sheet is thin, where it is seen through itself, where it folds
const PAIRS = [
  [0x3c0c00, 0xff5a18, 0xffe2b4, 0x080a3c, 0x3040e6, 0xc4d0ff],
  [0x3c001c, 0xff2864, 0xffd8cc, 0x001c26, 0x0096a0, 0xbefff0],
  [0x460f00, 0xff9614, 0xfff0be, 0x1c0432, 0x7c28dc, 0xe6c8ff],
  [0x00202c, 0x50c8ff, 0xf0ffff, 0x26002a, 0xaa1eb4, 0xffc8f0],
  [0x002416, 0x28d28c, 0xe6ffdc, 0x0c0634, 0x4c32e0, 0xd0c8ff],
  [0x461408, 0xffb478, 0xfffaeb, 0x2e0006, 0xdc1428, 0xffbeaa],
];
const lane = (a, b, sh, k) => (((a >> sh) & 255) * (256 - k) + ((b >> sh) & 255) * k) >> 8;
const mix = (a, b, k) => (lane(a, b, 16, k) << 16) | (lane(a, b, 8, k) << 8) | lane(a, b, 0, k);
const TONE = new Int32Array(LEVELS); // how full an LED is by how much sheet lies over it
for (let i = 0, e = 65536; i < LEVELS; i++) {
  TONE[i] = 256 - (e >> 8);
  e -= tdiv(e, 37);
}
// three colours over 0..256, packed in tens so that two of them add without a carry
function shade(c0, c1, c2, g) {
  const h = tdiv((g - 150) * 256, 106); // it turns pale late, only in the folds
  const c = g < 40 ? mix(0, c0, tdiv(g * 256, 40)) : g < 150 ? mix(c0, c1, tdiv((g - 40) * 256, 110)) : mix(c1, c2, (h * h) >> 8);
  return (((c >> 16) & 255) << 20) | (((c >> 8) & 255) << 10) | (c & 255);
}

const newState = () => ({
  init: false, acc: 0, t: 0, rs: 1, k1: 0, k2: 0, k3: 0, k4: 0,
  th: new Int32Array(H), om: new Int32Array(H), set: new Int32Array(H),
  roll: 0, film: 0, wind: 0, loose: 0,
  kw: new Int32Array(KICKS), kn: new Int32Array(KICKS), ks: new Int32Array(KICKS), wait: 0, // where, for how long yet, how hard
  from: 0, to: 0, front: DONE, side: -1, more: 0, shown: -1, // the new colours come in from one side and are this far, Q8 rows
  near: new Int32Array(STAGES * LEVELS), far: new Int32Array(STAGES * LEVELS), // the old pair, three between, the new pair
  X0: new Int32Array(NS), Z0: new Int32Array(NS), X1: new Int32Array(NS), Z1: new Int32Array(NS), wt: new Int32Array(NS),
});
const turnAt = (s, inc) => Math.imul(s.t, inc) >>> 16;
const slow = (s, inc, ph) => sinA((turnAt(s, inc) + ph) & 65535); // inc is 71582788 over the period in seconds

function kick(s, where, size) {
  for (let i = 0; i < KICKS; i++)
    if (!s.kn[i]) {
      s.kw[i] = where;
      s.kn[i] = 24;
      s.ks[i] = size;
      return;
    }
}
// the next two colours come in with a turn, and run through the body as fast as the turn does
function nextPair(s, where, size) {
  kick(s, where, size);
  if (s.front < DONE) {
    s.more = where;
    return;
  }
  s.from = s.to;
  s.to = (s.to + 1 + rnd(s, PAIRS.length - 1)) % PAIRS.length;
  s.side = where;
  s.front = 0;
}

function tick(s) {
  s.t++;
  // the hand on a knob moves in steps, the sheet does not
  s.wind += (s.k1 * 256 - s.wind) >> 5;
  s.roll += (s.k2 * 256 - s.roll) >> 5;
  s.film += (s.k3 * 256 - s.film) >> 4;
  s.loose += (s.k4 * 256 - s.loose) >> 4;
  const { th, om, set } = s, lo = s.loose >> 8, wind = s.wind >> 8;
  // a slow wandering of how far each row would like to stand from the next
  const base = 236000 + wind * 9200, amp = 70 + ((lo + 256) >> 2), p1 = turnAt(s, 1936000), p2 = turnAt(s, -1223000);
  for (let y = 0; y < H - 1; y++) set[y] = base + Math.imul((sinA((y * 620 + p1) & 65535) * 3 + sinA((y * 1130 + p2) & 65535) * 2) >> 4, amp) >> 0;
  const c2 = lo < 0 ? 60 + ((-lo * 90) >> 8) : 60 - ((lo * 52) >> 8); // the speed of a turn, squared, in rows a tick
  const spin = 9000 + ((slow(s, 737000, 0) * 5 + slow(s, 1170000, 20000) * 4) >> 3); // the air turns it, and thinks better of it
  let d0 = 0, o0 = om[0];
  for (let y = 0; y < H; y++) {
    const d1 = y < H - 1 ? th[y + 1] - th[y] - set[y] : 0, o = om[y], o1 = y < H - 1 ? om[y + 1] : o;
    let v = o + ((d1 - d0) >> 8) * c2 + ((o1 - o - o + o0) >> 4);
    v += ((spin * 4 - v) >> 8);
    d0 = d1;
    o0 = o;
    om[y] = v;
  }
  for (let i = 0; i < KICKS; i++) {
    if (!s.kn[i]) continue;
    const n = s.kn[i]--, push = (s.ks[i] * (n > 12 ? 25 - n : n)) >> 3, w = s.kw[i];
    for (let y = w < 0 ? 0 : w > 0 ? H - 14 : 57; y < (w < 0 ? 14 : w > 0 ? H : 71); y++) om[y] += push;
  }
  for (let y = 0; y < H; y++) th[y] += om[y];
  if (iabs(th[64]) > TURN * 4) {
    const back = th[64] > 0 ? TURN * 4 : -TURN * 4;
    for (let y = 0; y < H; y++) th[y] -= back;
  }
  if (--s.wait <= 0) {
    s.wait = 540 + rnd(s, 900);
    const where = rnd(s, 2) ? 1 : -1, way = rnd(s, 4) ? 1 : -1, size = way * (12000 + rnd(s, 18000));
    if (rnd(s, 4)) kick(s, where, size);
    else nextPair(s, where, size);
  }
  if (s.front < DONE) s.front += isqrt(c2 * 256);
  if (s.more && s.front >= DONE) {
    const where = s.more;
    s.more = 0;
    nextPair(s, where, 0);
  }
}

// one end of the sheet's cross-section, seen along its axis; returns how far it reaches
function section(s, X, Z, end) {
  const roll = s.roll >> 8; // Q8 of 0..4
  const w = 256 + ((slow(s, end ? 1301000 : 1789000, end * 21000) * 90) >> 14);
  const base = roll < 512 ? 110 + ((roll * 460) >> 9) : 570 + (((roll - 512) * 980) >> 9); // 1024 to the turn
  const arc = ((base * w) >> 8) * 64, half = arc >> 1, cap = half < 16384 ? sinA(half) : 16384;
  // the same sheet rolled tighter stands thinner
  const slim = arc < 36000 ? 4096 : tdiv(4096 * 256, 256 + (((arc - 36000) * 3) >> 10)), gain = tdiv(16384 * slim, cap), inn = clip((arc - 36000) >> 5, 0, 1100); // the inner edge comes in as the roll closes
  const q1 = turnAt(s, 1025000) + end * 9000, q2 = turnAt(s, 3532000) + end * 22000;
  let mx = 0, mz = 0;
  for (let i = 0; i < NS; i++) {
    const u = i * 2 - (NS - 1), a = tdiv(half * u, NS - 1);
    let r = 1024 - ((inn * (u + NS)) >> 9);
    r += (sinA((u * 96 + q1) & 65535) * 260 + sinA((u * 294 + q2) & 65535) * 110) >> 14;
    const g = (r * gain) >> 10;
    X[i] = (sinA(a & 65535) * g) >> 14;
    Z[i] = (cosA(a & 65535) * g) >> 14;
    mx += X[i];
    mz += Z[i];
  }
  mx = tdiv(mx, NS);
  mz = tdiv(mz, NS);
  let far = 0;
  for (let i = 0; i < NS; i++) {
    X[i] -= mx;
    Z[i] -= mz;
    far = Math.max(far, X[i] * X[i] + Z[i] * Z[i]);
  }
  far = isqrt(far) + 1;
  if (far <= REACH) return far;
  for (let i = 0; i < NS; i++) {
    X[i] = tdiv(X[i] * REACH, far);
    Z[i] = tdiv(Z[i] * REACH, far);
  }
  return REACH;
}

export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], btn = (input && input.btnPressed) || [];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.k2 = clip(Math.floor(kv[1] * 256), 0, 1024);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.t = rnd(s, 65536) * 16;
    s.wind = s.k1 * 256;
    s.roll = s.k2 * 256;
    s.film = s.k3 * 256;
    s.loose = s.k4 * 256;
    s.to = s.from = rnd(s, PAIRS.length);
    s.wait = 300;
    for (let y = 1, a = 0; y < H; y++) s.th[y] = a += 236000 + s.k1 * 9200;
    for (let i = 0; i < 240; i++) tick(s);
  }
  if (btn[0]) kick(s, -1, 52000);
  if (btn[1]) kick(s, 1, 52000);
  if (btn[2]) kick(s, 0, 52000);
  if (btn[3]) nextPair(s, -1, 40000);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const A = new Uint32Array(W + 1), B = new Uint32Array(W + 1), PX = new Int32Array(NS), PP = new Uint32Array(NS), LEAN = new Int32Array(NS);
const SIDE = new Uint32Array(192); // how a point's light is shared by its depth: the side near you in the top half, the side away in the bottom one
for (let i = 0; i < 192; i++) {
  const d = clip((i - 64) * 4, 0, 256), n = (d * d * (768 - 2 * d)) >> 18;
  SIDE[i] = (n << 16) | (64 - n);
}
function row(display, s, y, L, lit) {
  const o = clip(((s.front >> 8) - (s.side < 0 ? y : H - 1 - y)) >> 2, 0, STAGES - 1) * LEVELS;
  for (let x = 0; x < W; x++) {
    const v = L[x], a = Math.imul(v >>> 16, lit) >>> 14, b = Math.imul(v & 65535, lit) >>> 14, c = s.near[o + (a > 255 ? 255 : a)] + s.far[o + (b > 255 ? 255 : b)];
    const r = c >> 20, g = (c >> 10) & 1023, u = c & 1023;
    display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, u > 255 ? 255 : u);
  }
}
export function draw(display, params) {
  const s = params.st, { th, X0, Z0, X1, Z1, wt } = s;
  if (s.shown !== s.from * PAIRS.length + s.to) {
    s.shown = s.from * PAIRS.length + s.to;
    const p = PAIRS[s.from], q = PAIRS[s.to], c = [];
    for (let k = 0; k < STAGES; k++) {
      for (let i = 0; i < 6; i++) c[i] = mix(p[i], q[i], k * 64);
      for (let i = 0; i < LEVELS; i++) {
        s.near[k * LEVELS + i] = shade(c[0], c[1], c[2], TONE[i]);
        s.far[k * LEVELS + i] = shade(c[3], c[4], c[5], TONE[i]);
      }
    }
  }
  const e0 = section(s, X0, Z0, 0), e1 = section(s, X1, Z1, 1);
  for (let i = 0; i < NS; i++) {
    X1[i] -= X0[i];
    Z1[i] -= Z0[i];
  }
  // light along the width: a film and threads in it, and the two edges fade out
  const film = s.film >> 8, k = film < 0 ? ((film + 256) * 150) >> 8 : 150 + ((film * 362) >> 8); // 0..512
  const core = clip((s.roll >> 8) - 512, 0, 512) * 3; // rolled past half, its outside keeps to the near colour and its core to the far one
  for (let i = 0; i < NS; i++) {
    LEAN[i] = 96 + ((core * (NS - 1 - i * 2)) >> 13);
    const m = i % 10, d = iabs(m * 2 - 9), th1 = d < 2 ? 256 : d < 4 ? 120 : 0; // ten samples to a thread
    const e = Math.min(i, NS - 1 - i), edge = e < 10 ? e * 24 + 24 : 256;
    wt[i] = (((125 * (512 - k) + ((th1 * 5) >> 1) * k) >> 9) * edge) >> 11;
  }
  const len = 14600 + ((slow(s, 1590000, 5000) * 900) >> 14), cy = 16384 + ((slow(s, 1021000, 40000) * 900) >> 14), perLen = tdiv(16777216, len);
  const w1 = turnAt(s, 1490000), w2 = turnAt(s, 2017000), w3 = turnAt(s, 1193000), w4 = turnAt(s, 811000);
  let last = 0;
  // every other row is worked out, and the row between lies halfway from the one before it
  for (let y = 1; y < H; y += 2) {
    const v = (iabs(y * 256 + 128 - cy) * perLen) >> 16, was = last;
    let R = 0;
    last = 0;
    A.fill(0);
    B.fill(0);
    if (v < 256) {
      const tw = iabs(th[y < H - 1 ? y + 1 : y] - th[y - 1]) >> 16, keep = WRING[tw > 256 ? 256 : tw];
      R = 5000 + ((sinA((y * 300 + w1) & 65535) * 1000 + sinA((y * 560 - w2) & 65535) * 560) >> 14);
      R = (((R * keep) >> 8) * ENV[v]) >> 8;
      last = 50 + tdiv(R * 270, 6200);
      if (v > 224) last = (last * (256 - v)) >> 5; // the tips fade, so they can grow and shrink without a step
    }
    if (was | last) {
      // the body sways, by less where it is wide, so it never meets the panel's two sides
      let reach = ((e0 + (((e1 - e0) * y) >> 7)) * R) >> 12;
      if (reach > 7800) {
        R = tdiv(R * 7800, reach);
        reach = 7808;
      }
      const sway = (sinA((y * 210 + w3) & 65535) * 2100 + sinA((y * 430 - w4) & 65535) * 1100) >> 14, cx = 8064 + ((sway * (7900 - reach)) >> 12);
      const a = (th[y] >> 10) & 65535, co = cosA(a), si = sinA(a), cR = (co * R) >> 14, sR = (si * R) >> 14, c8 = co >> 6, s8 = si >> 6;
      for (let i = 0; i < NS; i++) {
        const X = X0[i] + ((X1[i] * y) >> 7), Z = Z0[i] + ((Z1[i] * y) >> 7), x1 = cx + ((X * cR + Z * sR) >> 12);
        const p1 = (Math.imul(wt[i], SIDE[((Z * c8 - X * s8) >> 15) + LEAN[i]]) >>> 6) & 0xff00ff;
        const x0 = (PX[i] + x1) >> 1, p0 = ((PP[i] + p1) >>> 1) & 0xff00ff, i0 = x0 >> 8, i1 = x1 >> 8;
        PX[i] = x1;
        PP[i] = p1;
        const q0 = Math.imul(p0, (x0 & 255) >> 4), q1 = Math.imul(p1, (x1 & 255) >> 4);
        A[i0] += (p0 << 4) - q0;
        A[i0 + 1] += q0;
        B[i1] += (p1 << 4) - q1;
        B[i1 + 1] += q1;
      }
    }
    row(display, s, y - 1, A, was ? (was + last) >> 1 : 0);
    row(display, s, y, B, last);
  }
}
