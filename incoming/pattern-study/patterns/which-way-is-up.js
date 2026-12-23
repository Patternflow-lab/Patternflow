// ===== Patternflow pattern =====
// Title:   Which Way Is Up
// Family:  frontseat
// Idea:    From the front seat of a roller coaster you never seem to tip over, the world does: the sea climbs up one side, goes over the top and comes down the other, while the rails ahead tell you a second early which way it will go next.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 668
// Round:   668
// ===============================
// @matrix 64x128
// @knobs Course=-1..1, Hoops=0..4, Seat=-1..1, Drop=-1..1
//
// Knob 1: Course. What the track is made of: long hills at -1, then banked turns, loops at 0, half loops, and one corkscrew after another at 1.
// Knob 2: Hoops. How close together the lit hoops the track runs through stand: none at 0, a tunnel of them at 4.
// Knob 3: Seat. Where you sit: on top of the rails at 0, round their side to hanging underneath at -1, in the back row at 1, high up, with everybody's arms in front of you.
// Knob 4: Drop. How high the hills are, so how far there is to fall: skimming the waves at -1, straight down from the clouds at 1.

const W = 64, H = 128, N = W * H;
const F = 52, CX = 32 * 256, CY = 58 * 256; // LEDs to the radian, and where on the panel straight ahead is
const KN = 64, AHEAD = 52; // knots of track kept, a metre apart, and how many of them are drawn
const SHORT = 9 * 256; // how long a stretch of rail may look and still go down as one stroke
const NEAR = 180; // 256ths of a metre: nothing nearer than this is drawn
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>>= 2;
  }
  return r;
}
const mul = (a, b) => (a * b + 8192) >> 14;
function mix(a, b, k) {
  const rb = a & 0xff00ff, g = a & 0xff00;
  return (((rb * 256 + ((b & 0xff00ff) - rb) * k) >>> 8) & 0xff00ff) | (((g * 256 + ((b & 0xff00) - g) * k) >>> 8) & 0xff00);
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// Hours of the day. The sky from its edge up, the sea from its edge down, the sun, the cloud, the crest of a wave
const SETS = [
  [0xffb046, 0xf0505a, 0x9c2c96, 0x56207c, 0x34125c, 0x30a0a4, 0x18868e, 0x106a7e, 0x0e566c, 0xfff0be, 0xff7a6e, 0x2896a0],
  [0x5078d2, 0x2c44b0, 0x182c86, 0x101e64, 0x0a1446, 0x3c5ac8, 0x203cac, 0x182c90, 0x12206c, 0xf0f4ff, 0x6478c8, 0x7896e6],
  [0x50f0be, 0x1ea0aa, 0x146e8c, 0x0c4c70, 0x083450, 0x1ea078, 0x0c7c54, 0x085c3a, 0x06482c, 0xe6fff0, 0x3cc8b4, 0x1eaa96],
  [0xffe08c, 0xff8c8c, 0xa88cd2, 0x6c70cc, 0x4450a8, 0x5ac8c8, 0x1ea0b4, 0x0c78a0, 0x08587e, 0xffffe6, 0xffc8b4, 0x50c8be],
  [0xffdc50, 0xff6e28, 0xd21e3c, 0x8c1440, 0x560c38, 0xaa3244, 0x861e3c, 0x64142e, 0x4a1026, 0xfffac8, 0xff963c, 0xdc3c50],
  [0xff8cc8, 0xc83cc8, 0x5a28c8, 0x2c1eb4, 0x1a1284, 0x8c32b4, 0x5a1e96, 0x38126e, 0x260c50, 0xffe6f0, 0xf06ed2, 0xa03cb4],
  [0xf0ff78, 0x8cdc50, 0x28a064, 0x0f6c50, 0x0a4a3a, 0x6ea028, 0x32782d, 0x1a5426, 0x123c1e, 0xffffe0, 0xc8f08c, 0xb4e650],
  [0xd2ffff, 0x64d2ff, 0x2896f0, 0x1464d2, 0x0a3caa, 0x50e6dc, 0x14bed2, 0x0a8cc8, 0x0666a8, 0xffffff, 0xf0ffff, 0x78f0dc],
];
const HOURS = SETS.length, HOUR = 1800; // sixtieths of a second an hour lasts
// the track's colours, going round once in 585 m
const PAINT = [0xff2d6f, 0xff7a1a, 0xffd21a, 0x78ff3c, 0x14e6a0, 0x14b4ff, 0x5a5cff, 0xc83cff];
const RAMP = new Uint32Array(64);
for (let i = 0; i < 64; i++) RAMP[i] = mix(PAINT[i >> 3], PAINT[((i >> 3) + 1) & 7], (i & 7) * 32);
const GW = W / 4 + 1, GH = H / 4 + 1; // the corners of the 4 by 4 blocks the sky and the sea are worked out at
// for every fourth LED of every fourth row: 65536 over how far it is from the eye, in half LEDs
const IL = new Int32Array(GW * GH);
for (let y = 0; y < GH; y++)
  for (let x = 0; x < GW; x++) {
    const u = 8 * x - 63, v = 115 - 8 * y;
    IL[y * GW + x] = tdiv(65536 * 16, isqrt((u * u + v * v + 4 * F * F) * 256));
  }
const REC = new Int32Array(1025); // 65536 over it
for (let i = 1; i <= 1024; i++) REC[i] = tdiv(65536, i);
const COS = new Int32Array(1025); // and how much of it is along the level, 4096 all
for (let i = 0; i <= 1024; i++) COS[i] = isqrt((1048576 - i * i) * 16);
const INV = new Int32Array(256); // 32768 over the root of it
for (let i = 1; i < 256; i++) INV[i] = isqrt(tdiv(1 << 30, i));
// the sun and the air round it, by how far off the sun it is, and its road on the water
const GLOW = new Int32Array(420), ROAD = new Int32Array(104);
for (let i = 0; i < 420; i++) GLOW[i] = clip(tdiv(23000, 100 + 2 * i) - 25, 0, 180);
for (let i = 0; i < 104; i++) ROAD[i] = Math.max(tdiv(18900, 70 + 4 * i) - 39, 0);

function newState() {
  return {
    rs: 1, init: false, t: 0, us: 0, run: 0, row: 0, k1: 0, k3: 0, k4: 0, step: 8,
    px: new Int32Array(KN), py: new Int32Array(KN), pz: new Int32Array(KN),
    t0: new Int32Array(KN * 3), n0: new Int32Array(KN * 3), r0: new Int32Array(KN * 3), q0: new Uint32Array(KN * 3), // and the pilot's hands and his dice there
    head: 0, count: 0, // the knot the eye is at, and the next one to be laid
    p: [0, 0, 0], tv: [0, 16384, 0], nv: [0, 0, 16384], mode: 0, left: 0, len: 1, side: 1, bend: 0, want: 0, pr: 0, w: 0, seq: 0, from: 0, last: -99, hands: 0, c1: 0, c4: 0,
    sky: new Uint32Array(4096), // 256 heights from straight down to straight up, 16 colours each from still to rough
  };
}
// ---- laying the track: a pilot flies ahead and the rails go where he went
const LOOP = 1, ROLL = 2, IMMEL = 3, DIVE = 4, STEER = 0, TURN = 5;
function lay(s) {
  const pr = s.pr, lean = s.w, seed = s.rs;
  const T = s.tv, U = s.nv, P = s.p, top = 16 + (((s.k4 + 256) * 20) >> 8);
  const R = [mul(T[1], U[2]) - mul(T[2], U[1]), mul(T[2], U[0]) - mul(T[0], U[2]), mul(T[0], U[1]) - mul(T[1], U[0])];
  if (s.left <= 0) {
    // hills, banked turns, loops, half loops and corkscrews stand in a row, and Course is how far along it he picks
    const q = s.seq++, h = P[2] >> 8, half = top >> 1, spread = rnd(s, 240), v = (((s.k1 + 256) * 3) >> 1) + (q < 2 ? 0 : spread - 120);
    const way = v < 130 ? STEER : v < 330 ? TURN : v < 450 ? LOOP : v < 560 ? (h > half && h > 21 ? DIVE : IMMEL) : ROLL, level = iabs(T[2]) < 6000 && U[2] > 12000;
    const was = s.mode;
    s.side = rnd(s, 2) ? 1 : -1;
    s.bend = q < 2 ? 0 : (rnd(s, 5) - 2) * 450;
    s.mode = STEER;
    if (!q && way !== ROLL) {
      s.want = 4;
      s.left = 26;
    } else if (way === TURN) {
      s.mode = TURN;
      s.left = 24 + rnd(s, 24);
      s.want = 5 + rnd(s, half);
    } else if (way === STEER || (was !== STEER && was !== TURN)) {
      // over a hill or down it, and always between two that go over
      s.want = h > half ? 4 + rnd(s, 5) : top - rnd(s, top >> 2);
      s.left = 14 + (((256 - s.k1) * 14) >> 9) + rnd(s, 8);
    } else if (way === ROLL ? U[2] > 7000 && (h > 8 || T[2] > -3000) : level) {
      s.mode = way;
      s.len = s.left = way === LOOP ? 46 : way === ROLL ? 30 : 41;
    } else {
      s.want = h;
      s.left = 8;
    }
  }
  s.left--;
  let ox = 0, oy = 0, oz = 0;
  const turn = (A, k) => {
    ox += mul(A[0], k);
    oy += mul(A[1], k);
    oz += mul(A[2], k);
  };
  let slip = 0;
  const at = s.len - s.left;
  if (s.mode === LOOP) {
    turn(R, 2238);
    oz += 197 * s.side;
    slip = 18 * s.side;
  } else if (s.mode === ROLL) {
    turn(T, 3431 * s.side);
    turn(R, 819);
  } else if (s.mode === IMMEL) turn(at <= 25 ? R : T, at <= 25 ? 2059 : 3217 * s.side);
  else if (s.mode === DIVE) turn(at <= 16 ? T : R, at <= 16 ? 3217 * s.side : 2059);
  else {
    const to = clip((s.want * 256 - P[2]) * 6, -14100, 12300);
    s.pr += clip(clip(((to - T[2]) * 90) >> 8, -1800, 2130) - s.pr, -500, 500);
    s.w += (((s.mode === TURN ? s.side * 1230 : s.bend) - s.w) * 31) >> 8;
    const flat = Math.max(isqrt(T[0] * T[0] + T[1] * T[1]), 3000);
    ox += tdiv(T[1] * s.pr, flat);
    oy -= tdiv(T[0] * s.pr, flat);
    oz -= s.w;
    // lean into it, or come back upright
    turn(T, U[2] < 0 ? (R[2] < 0 ? -1970 : 1970) : clip(((s.w * 11 + R[2]) * 77) >> 8, -2460, 2460));
  }
  const i = s.count++ % KN;
  s.q0[i * 3] = pr;
  s.q0[i * 3 + 1] = lean;
  s.q0[i * 3 + 2] = seed;
  s.px[i] = P[0];
  s.py[i] = P[1];
  s.pz[i] = P[2];
  for (let a = 0; a < 3; a++) {
    s.t0[i * 3 + a] = T[a];
    s.n0[i * 3 + a] = U[a];
    s.r0[i * 3 + a] = R[a];
    P[a] += ((T[a] + 32) >> 6) + ((R[a] * slip) >> 14);
  }
  for (const v of [T, U]) {
    const x = v[0] + mul(oy, v[2]) - mul(oz, v[1]), y = v[1] + mul(oz, v[0]) - mul(ox, v[2]), z = v[2] + mul(ox, v[1]) - mul(oy, v[0]);
    v[0] = x;
    v[1] = y;
    v[2] = z;
  }
  unit(T);
  const d = mul(T[0], U[0]) + mul(T[1], U[1]) + mul(T[2], U[2]);
  for (let a = 0; a < 3; a++) U[a] -= mul(T[a], d);
  unit(U);
}
// Course or Drop has moved: back to the knot a second ahead, and the rails from there on again. While the hand is on the
// knob it stays the same knot and the same dice, so the track bends with it
function relay(s) {
  if (s.t - s.last > 45 || s.from < s.head + 9) s.from = s.head + 16;
  s.last = s.t;
  const i = s.from % KN;
  s.p = [s.px[i], s.py[i], s.pz[i]];
  for (let a = 0; a < 3; a++) {
    s.tv[a] = s.t0[i * 3 + a];
    s.nv[a] = s.n0[i * 3 + a];
  }
  s.pr = s.q0[i * 3] | 0;
  s.w = s.q0[i * 3 + 1] | 0;
  s.rs = s.q0[i * 3 + 2];
  s.count = s.from;
  s.left = s.seq = 0;
  s.mode = STEER;
  while (s.count < s.head + KN - 1) lay(s);
}
function unit(v) {
  const l = isqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  for (let a = 0; a < 3; a++) v[a] = tdiv(v[a] * 16384, l);
}
const SKYAT = [0, 20, 90, 240, 512], SEAAT = [0, 40, 170, 512];
function tint(s, i, e) {
  const t = s.t + HOURS * HOUR + 700 - e, n = tdiv(t, HOUR);
  return mix(SETS[n % HOURS][i], SETS[(n + 1) % HOURS][i], clip((t - (n + 1) * HOUR + 360) * 256 / 360 | 0, 0, 256));
}
// how much of a wave's colour, or a cloud's, 16 steps of roughness get: a wave is brightest along its top, a cloud has an edge
const WAVE = [0, 0, 0, 0, 0, 0, 0, 0, 14, 36, 64, 96, 130, 164, 196, 220], PUFF = [0, 0, 0, 0, 0, 0, 24, 56, 90, 116, 132, 144, 152, 160, 166, 170];
// one of the 256 heights a LED can look at, in every step of roughness
function skies(s, i) {
  const e = i >= 128 ? (i - 128) * 4 : 508 - i * 4, late = i * 4;
  let j = 0, c, over;
  if (i >= 128) {
    while (j < 3 && e >= SKYAT[j + 1]) j++;
    c = mix(tint(s, j, late), tint(s, j + 1, late), tdiv((e - SKYAT[j]) * 256, SKYAT[j + 1] - SKYAT[j]));
    over = tint(s, 10, 700);
  } else {
    while (j < 2 && e >= SEAAT[j + 1]) j++;
    c = mix(tint(s, 5 + j, late), tint(s, 6 + j, late), tdiv((e - SEAAT[j]) * 256, SEAAT[j + 1] - SEAAT[j]));
    over = tint(s, 11, 300);
  }
  if (i === 128) c = mix(c, tint(s, 5, late), 70); // the edge of the sea is not a stair
  if (i === 127) c = mix(c, tint(s, 0, late), 70);
  for (let k = 0; k < 16; k++) s.sky[i * 16 + k] = mix(c, over, i >= 128 ? PUFF[k] : WAVE[k]);
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.step = [0, 24, 12, 6, 3][clip(Math.floor(kv[1] + 0.5), 0, 4)];
  const top = 16 + (((s.k4 + 256) * 20) >> 8);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() >>> 0 || 1;
    s.p[2] = (top - 6) * 256;
    for (let i = 0; i < 256; i++) skies(s, i);
    while (s.count < KN - 1) lay(s);
  } else if (s.k1 !== s.c1 || s.k4 !== s.c4) relay(s);
  s.c1 = s.k1;
  s.c4 = s.k4;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const h = s.pz[s.head % KN] >> 8;
  const v = isqrt((40 + 10 * Math.max(top + 2 - h, 0)) << 16); // a metre a second, 256ths
  s.run += v * us; // a metre is 256 million
  s.us += us;
  while (s.us >= 16667) {
    s.us -= 16667;
    s.t++;
    const i = ((s.head + 2) % KN) * 3 + 2;
    s.hands += s.t0[i] < -5200 && s.n0[i] > 0 ? (300 - s.hands) >> 4 : -((s.hands + 15) >> 4); // hands up while the track falls away
    for (let i = 0; i < 4; i++) skies(s, (s.row = (s.row + 1) & 255)); // round the whole of it once a second
  }
  while (s.run >= 256000000) {
    s.run -= 256000000;
    s.head++;
    lay(s);
  }
}

// ---- drawing
const buf = new Uint32Array(N);
// a stroke between two points of the panel, 256ths of a LED, ha and hb half as wide as it is there
function stroke(x0, y0, ha, x1, y1, hb, col) {
  const hm = Math.max(ha, hb) + 128, tail = 200 + ((hm * 41) >> 8); // and how far past its ends it goes, to meet the next one round a bend
  if (Math.max(x0, x1) + hm < 0 || Math.min(x0, x1) - hm > W * 256 || Math.max(y0, y1) + hm < 0 || Math.min(y0, y1) - hm > H * 256) return;
  const dx = x1 - x0, dy = y1 - y0, sh = Math.max(iabs(dx), iabs(dy)) > 16383 ? 5 : 0;
  const n = (dx >> sh) * (dx >> sh) + (dy >> sh) * (dy >> sh);
  let ux = 4096, uy = 0, L = 0, hs = 0; // along it, Q12, how long it is and how fast it widens
  if (n >= 64) {
    const e = (31 - Math.clz32(n)) & ~1, inv = INV[n >> (e - 6)], d = (e >> 1) + sh;
    ux = (dx * inv) >> d;
    uy = (dy * inv) >> d;
    L = (dx * ux + dy * uy) >> 12;
    hs = clip(((hb - ha) * inv) >> d, -1024, 1024);
  }
  // the box round it, and where a row can meet it at all, unless it lies almost along the row
  const bx = ((hm * iabs(uy)) >> 12) + ((iabs(ux) * tail) >> 12), by = ((hm * iabs(ux)) >> 12) + ((iabs(uy) * tail) >> 12);
  const ra = Math.max((Math.min(y0, y1) - by + 127) >> 8, 0), rb = Math.min((Math.max(y0, y1) + by - 128) >> 8, H - 1);
  const xa = Math.max((Math.min(x0, x1) - bx + 127) >> 8, 0), xb = Math.min((Math.max(x0, x1) + bx - 128) >> 8, W - 1);
  if (ra > rb || xa > xb) return;
  if (iabs(dy) > iabs(dx)) { // the steep ones: what a row needs follows from the row before, and the ends fade a row at a time
    const rec = REC[Math.min(iabs(uy) >> 2, 1024)], ex = ((hm * rec) >> 6) + 16, qy = ra * 256 + 128 - y0, sl = tdiv(dx * 256, dy);
    let xq = qy * sl, lq = (uy < 0 ? -qy : qy) * rec, aq = qy * ux;
    for (let y = ra; y <= rb; y++, xq += sl * 256, lq += (uy < 0 ? -256 : 256) * rec, aq += ux * 256) {
      const xc = x0 + (xq >> 8), a = Math.max(xa, (xc - ex + 127) >> 8), b = Math.min(xb, (xc + ex - 128) >> 8), l = lq >> 6;
      const wide = ha + ((clip(l, 0, L) * hs) >> 12) + 128, most = clip(Math.min(l, L - l) + tail, 0, 256);
      let pd = aq - (a * 256 + 128 - x0) * uy;
      for (let p = y * W + a, end = y * W + b; p <= end; p++, pd -= uy * 256) buf[p] = mix(buf[p], col, clip(wide - iabs(pd >> 12), 0, most));
    }
    return;
  }
  const some = iabs(dx) <= 12 * iabs(dy) && iabs(dy) > 64;
  const sl = some ? tdiv(dx * 256, dy) : 0, ex = some ? ((hm * REC[Math.min(iabs(uy) >> 2, 1024)]) >> 6) + 16 : 0;
  for (let y = ra; y <= rb; y++) {
    const qy = y * 256 + 128 - y0;
    let a = xa, b = xb;
    if (some) {
      const xc = x0 + ((qy * sl) >> 8);
      a = Math.max(a, (xc - ex + 127) >> 8);
      b = Math.min(b, (xc + ex - 128) >> 8);
    }
    if (a > b) continue;
    const qx = a * 256 + 128 - x0;
    let al = qx * ux + qy * uy, pd = qy * ux - qx * uy;
    const wide = ha + ((clip((al >> 12) + (((b - a) * ux) >> 5), 0, L) * hs) >> 12) + 128;
    for (let p = y * W + a, end = y * W + b; p <= end; p++, al += ux * 256, pd -= uy * 256) {
      const l = al >> 12;
      buf[p] = mix(buf[p], col, clip(Math.min(wide - iabs(pd >> 12), Math.min(l, L - l) + tail), 0, 256));
    }
  }
}
// a point as the eye has it, 256ths of a metre right, up and ahead, and where on the panel that is
const point = () => ({ x: 0, y: 0, z: 0, sx: 0, sy: 0, m: 0 });
const many = () => Array.from({ length: KN }, point);
function see(p) {
  if (p.z < NEAR) return;
  p.m = tdiv(F * 65536, p.z);
  p.sx = (p.x * p.m) >> 8;
  p.sy = (p.y * p.m) >> 8;
}
const near = (a, b) => a.z > 1500 && b.z > 1500 && Math.max(iabs(a.sx - b.sx), iabs(a.sy - b.sy)) < SHORT;
const cut = point();
function nearer(p, b) { // p is too near: bring it up to where it can be seen
  const a = Object.assign(cut, p), k = tdiv((NEAR - a.z) * 4096, b.z - a.z);
  a.x += ((b.x - a.x) * k) >> 12;
  a.y += ((b.y - a.y) * k) >> 12;
  a.z = NEAR;
  see(a);
  return a;
}
// a rod between two of them, w wide in 256ths of a metre and never under least
function rod(p, q, w, least, col) {
  if (p.z < NEAR && q.z < NEAR) return;
  const a = p.z < NEAR ? nearer(p, q) : p, b = q.z < NEAR ? nearer(q, p) : q;
  if (Math.max(iabs(a.sx), iabs(a.sy), iabs(b.sx), iabs(b.sy)) > 131071) return;
  stroke(CX + a.sx, CY - a.sy, Math.max((w * a.m) >> 9, least), CX + b.sx, CY - b.sy, Math.max((w * b.m) >> 9, least), col);
}
const cc = new Int32Array(KN * 3), cr = new Int32Array(KN * 3), cn = new Int32Array(KN * 3), order = new Int32Array(KN), span = new Int32Array(KN);
const rl = many(), rr = many(), sp = many(), g0 = point(), g1 = point();
function spot(p, i, r, u) { // r right of knot i and u up from it
  const o = i * 3;
  p.x = cc[o] + ((cr[o] * r + cn[o] * u) >> 14);
  p.y = cc[o + 1] + ((cr[o + 1] * r + cn[o + 1] * u) >> 14);
  p.z = cc[o + 2] + ((cr[o + 2] * r + cn[o + 2] * u) >> 14);
  see(p);
}
// a corner of a block: how far up it looks, 1024 straight up, how near the sun, 4096 at it, and how rough the water or
// the cloud is there, nothing where that is far off
const air = (n) => ({ e: new Int32Array(n), sd: new Int32Array(n), k: new Int32Array(n) });
const edge = [air(GW), air(GW)], cor = air(GW), lift = air(GW);
function corners(row, R, U, T, S, A, tt, o) {
  const v = 115 - 8 * row;
  for (let i = 0; i < GW; i++) {
    const u = 8 * i - 63, il = IL[row * GW + i];
    const e = (((R[2] * u + U[2] * v + T[2] * 2 * F) >> 4) * il) >> 16;
    o.e[i] = clip(e, -1020, 1020);
    o.sd[i] = (((S[0] * u + S[1] * v + S[2] * 2 * F) >> 2) * il) >> 16;
    o.k[i] = -256;
    const D = ((e >= 0 ? 46 * 256 : Math.max(A[2], 64)) * REC[clip(iabs(e), 1, 1024)]) >> 6; // how far off it meets the water, or the cloud
    if (D >= (e >= 0 ? 130 * 256 : 96 * 256)) continue;
    const wx = (((((R[0] * u + U[0] * v + T[0] * 2 * F) >> 4) * il >> 16) * D) >> 10) + A[0];
    const wy = (((((R[1] * u + U[1] * v + T[1] * 2 * F) >> 4) * il >> 16) * D) >> 10) + A[1];
    if (e < 0) {
      const a = SIN[((wx >> 3) + (wy >> 5) + (tt >> 1)) & 1023]; // a swell, and where along itself it breaks
      o.k[i] = (((a + SIN[((wy * 5 >> 4) + (wx >> 4) + (a >> 6) + tt) & 1023]) * (255 - ((D * 85) >> 13))) >> 15) - ((D * 85) >> 13);
    } else {
      const a = SIN[((wx >> 4) - (wy >> 5) + (tt >> 3)) & 1023];
      o.k[i] = Math.max((((a + SIN[((wy >> 3) + (wx >> 5) + (a >> 5)) & 1023]) * (255 - ((D * 60) >> 13))) >> 15) - ((D * 60) >> 13), -256);
    }
  }
}
// your own hands, so far up, first a little larger in the dark and then in the light of the hour
function hands(up, tt, lit) {
  for (let k = -1; k < 2; k += 2) {
    const x = (32 + k * 23) * 256 + (SIN[(tt * 23 + k * 90) & 1023] >> 5), y = 40400 - up * 54 + (SIN[(tt * 17 + k * 200) & 1023] >> 5);
    for (let g = 250; g >= 0; g -= 250) {
      const c = g ? 0x140820 : lit;
      stroke(x + k * 900, y + 9500, 850 + g, x, y, 670 + g, c); // the arm, the palm, the thumb and four fingers
      stroke(x, y, 940 + g, x - k * 60, y - 1350, 1050 + g, c);
      stroke(x - k * 720, y - 300, 340 + g, x - k * 2100, y - 2000, 250 + g, c);
      for (let r = -3; r < 4; r += 2) stroke(x + r * 280, y - 1750, 280 + g, x + r * 445, y - (iabs(r) > 1 ? 3550 : 4150), 215 + g, c);
    }
  }
}
// the rows in front of you, the farthest first: the back of a car, and two heads with their hands up as high as yours
const seen = [point(), point()];
function rows(s, f, up, lit) {
  const at = (p, i, g, r, u) => { // r right of the track and u up from it, g 4096ths of the way from knot i to the next
    const a = seen[0], b = seen[1];
    spot(a, i, r, u);
    spot(b, i + 1, r, u);
    p.x = a.x + (((b.x - a.x) * g) >> 12);
    p.y = a.y + (((b.y - a.y) * g) >> 12);
    p.z = a.z + (((b.z - a.z) * g) >> 12);
    see(p);
  };
  for (let n = 4; n > 0; n--) {
    const far = f + n * 10240 - (256 - s.k3) * 160, i = far >> 12, g = far & 4095;
    if (far < 4096) continue;
    const car = RAMP[(n * 16 + 40) & 63], dark = mix(0, car, 90);
    at(g0, i, g, -130, 70);
    at(g1, i, g, 130, 70);
    rod(g0, g1, 230, 200, dark);
    at(g0, i, g, -150, 170);
    at(g1, i, g, 150, 170);
    rod(g0, g1, 60, 150, car);
    for (let k = -1; k < 2; k += 2) {
      at(g0, i, g, k * 88, 215);
      at(g1, i, g, k * 88, 280);
      rod(g0, g1, 92, 190, mix(0x30101c, lit, (n * 5 + k) % 3 * 50));
      for (let q = -1; q < 2; q += 2) {
        const sway = SIN[(s.t * 19 + n * 300 + k * 90 + q * 40) & 1023] >> 10;
        at(g0, i, g, k * 88 + q * 48, 190);
        at(g1, i, g, k * 88 + q * 60 + ((sway * up) >> 8), 190 + ((up * 230) >> 8));
        if (up > 12) rod(g0, g1, 34, 120, lit);
      }
    }
  }
}
export function draw(display, params) {
  const s = params.st, f = tdiv(s.run, 62500); // 4096ths of a metre past the knot
  const at = (i) => (s.head + i) % KN;
  const A = [0, 0, 0], T = [0, 0, 0], U = [0, 0, 0];
  const i0 = at(0), i1 = at(1), j0 = at(3), j1 = at(4);
  const lerp = (a, b) => a + (((b - a) * f) >> 12);
  A[0] = lerp(s.px[i0], s.px[i1]);
  A[1] = lerp(s.py[i0], s.py[i1]);
  A[2] = lerp(s.pz[i0], s.pz[i1]);
  for (let a = 0; a < 3; a++) {
    U[a] = lerp(s.n0[i0 * 3 + a], s.n0[i1 * 3 + a]);
    T[a] = lerp(s.t0[j0 * 3 + a], s.t0[j1 * 3 + a]);
  }
  unit(T);
  // where the seat is
  const up = s.k3 >= 0 ? 440 + tdiv(s.k3 * 5, 2) : (440 * SIN[(256 - s.k3 * 2) & 1023]) >> 14, out = s.k3 >= 0 ? 0 : (440 * SIN[(-s.k3 * 2) & 1023]) >> 14;
  for (let a = 0; a < 3; a++) A[a] += (U[a] * up + lerp(s.r0[i0 * 3 + a], s.r0[i1 * 3 + a]) * out) >> 14;
  const d = mul(T[0], U[0]) + mul(T[1], U[1]) + mul(T[2], U[2]);
  for (let a = 0; a < 3; a++) U[a] -= mul(T[a], d);
  unit(U);
  const R = [mul(T[1], U[2]) - mul(T[2], U[1]), mul(T[2], U[0]) - mul(T[0], U[2]), mul(T[0], U[1]) - mul(T[1], U[0])];
  // the sky and the sea
  const sun = tint(s, 9, 512), tt = s.t, az = s.t >> 5, sky = s.sky;
  const SX = SIN[(az + 85) & 1023], SY = SIN[(az + 341) & 1023], S = [R, U, T].map((v) => (v[0] * SX + v[1] * SY) >> 14);
  const sunx = S[2] > 1000 ? 32 * 16 + tdiv(F * 16 * S[0], S[2]) : -9999, suny = S[2] > 1000 ? 58 * 16 - tdiv(F * 16 * S[1], S[2]) : 0; // 16ths of a LED
  corners(0, R, U, T, S, A, tt, edge[0]);
  for (let y = 0, p = 0; y < H; y++) {
    if (!(y & 3)) {
      const f0 = edge[(y >> 2) & 1], f1 = edge[((y >> 2) + 1) & 1];
      corners((y >> 2) + 1, R, U, T, S, A, tt, f1);
      for (const q of ["e", "sd", "k"])
        for (let i = 0; i < GW; i++) {
          cor[q][i] = f0[q][i] * 4;
          lift[q][i] = f1[q][i] - f0[q][i];
        }
    } else for (const q of ["e", "sd", "k"]) for (let i = 0; i < GW; i++) cor[q][i] += lift[q][i];
    // four LEDs at a time: the sky or the water first, then the sun, and only where there is any
    for (let i = 0; i < W / 4; i++, p += 4) {
      const e0 = cor.e[i], k0 = cor.k[i], s0 = cor.sd[i], de = cor.e[i + 1] - e0, dk = cor.k[i + 1] - k0, ds = cor.sd[i + 1] - s0;
      for (let q = 0; q < 4; q++) buf[p + q] = sky[(((e0 * 4 + de * q) >> 7) + 128) * 16 + ((k0 * 4 + dk * q + 4096) >> 9)];
      if (s0 <= 2590 * 4 && cor.sd[i + 1] <= 2590 * 4) continue;
      for (let q = 0; q < 4; q++) {
        const e = e0 * 4 + de * q, sd = s0 * 4 + ds * q;
        let m = 0;
        if (e >= 0) {
          if (sd > 3260 * 16) m = GLOW[Math.max(65536 - sd, 0) >> 5];
          if (sd > 4030 * 16) { // its edge is worked out to the LED
            const dx = (i * 4 + q) * 16 + 8 - sunx, dy = y * 16 + 8 - suny;
            m = Math.max(m, clip((8600 - dx * dx - dy * dy) >> 3, 0, 256));
          }
        } else {
          // its road on the water, wider the nearer it comes
          const g = COS[Math.min(-e >> 4, 1024)] - (sd >> 4);
          if (g < 414) m = Math.min(((ROAD[Math.max(g, 0) >> 2] * (60 + Math.max((k0 * 4 + dk * q) >> 4, 0))) >> 8) + (e >> 8), 256);
        }
        if (m > 0) buf[p + q] = mix(buf[p + q], sun, m);
      }
    }
  }
  // the track, seen from here
  for (let i = 0; i < AHEAD; i++) {
    const q = at(i), x = s.px[q] - A[0], y = s.py[q] - A[1], z = s.pz[q] - A[2], q3 = q * 3, o = i * 3;
    const t = [R, U, T];
    for (let a = 0; a < 3; a++) {
      const v = t[a];
      cc[o + a] = (x * v[0] + y * v[1] + z * v[2]) >> 14;
      cr[o + a] = (s.r0[q3] * v[0] + s.r0[q3 + 1] * v[1] + s.r0[q3 + 2] * v[2]) >> 14;
      cn[o + a] = (s.n0[q3] * v[0] + s.n0[q3 + 1] * v[1] + s.n0[q3 + 2] * v[2]) >> 14;
    }
  }
  // a stretch of it is a metre, or two or four of them together where that looks short, and the farthest goes first
  for (let i = 0; i < AHEAD; i++) {
    spot(rl[i], i, -192, 0);
    spot(rr[i], i, 192, 0);
  }
  let n = 0;
  for (let i = 0; i < AHEAD - 1; ) {
    const z = cc[i * 3 + 2], no = s.head + i;
    let m = 1;
    while (m < (z > 14 * 256 ? 4 : 2) && !(no & (m * 2 - 1)) && i + m * 2 < AHEAD && (!s.step || (no % s.step) + m * 2 <= s.step) && near(rl[i], rl[i + m * 2]) && near(rr[i], rr[i + m * 2])) m *= 2;
    if (z >= -900) {
      let j = n++;
      for (; j > 0 && cc[order[j - 1] * 3 + 2] <= z; j--) order[j] = order[j - 1];
      order[j] = i;
      span[i] = m;
    }
    spot(sp[i], i, 0, -205);
    i += m;
    spot(sp[i], i, 0, -205);
  }
  for (let k = 0; k < n; k++) {
    const i = order[k], j = i + span[i], z = cc[i * 3 + 2], no = s.head + i;
    const fog = clip(300 - (z >> 6), 70, 256), hue = (no * 7) >> 6, ca = mix(0, RAMP[hue & 63], fog);
    if (z < 8 * 256) rod(sp[i], sp[j], 72, 90, mix(0, ca, 115));
    if (!(no & (z > 14 * 256 ? 3 : 1))) rod(rl[i], rr[i], 72, 77, mix(0, RAMP[(hue + 28) & 63], fog));
    rod(rl[i], rl[j], 67, 128, ca);
    rod(rr[i], rr[j], 67, 128, ca);
    if (z < 800) {
      const hi = mix(ca, 0xffffff, 150 - (z * 3 >> 4));
      for (let r = -182; r < 300; r += 384) {
        spot(g0, i, r, 22);
        spot(g1, j, r, 22);
        rod(g0, g1, 18, 0, hi);
      }
    }
    // a hoop thins to nothing on its way off, the odd ones first
    const thin = clip((((no % 24 ? (no % 12 ? (no % 6 ? 15 : 24) : 40) : 60) << 8) - z) >> 2, 0, 256);
    if (s.step && no % s.step === 0 && thin) {
      const wide = s.step > 6 ? 77 : s.step > 3 ? 100 : 130; // and the closer they stand the bolder they are
      const m = z > 7000 ? 8 : z > 4000 ? 10 : z > 2200 ? 14 : 20, hc = mix(0, RAMP[(hue + 32 + (tdiv(no, s.step) % 3) * 6) & 63], fog);
      spot(g0, i, 0, 1305);
      for (let q = 1; q <= m; q++) {
        const g = tdiv(q * 1024, m) & 1023;
        spot(g1, i, (SIN[g] * 870) >> 14, 435 + ((SIN[(g + 256) & 1023] * 870) >> 14));
        rod(g0, g1, (wide * thin) >> 8, ((215 * thin) >> 8) - 100, hc);
        Object.assign(g0, g1);
      }
    }
  }
  const lit = mix(sun, 0xf07846, 140), high = Math.min(s.hands, 256);
  if (s.k3 > 0) rows(s, f, high, lit);
  if (high > 12 && s.k3 > -40) hands(high, tt, lit);
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
