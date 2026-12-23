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
// Knob 1: Course. What the track is made of: long hills and banked turns at -1, a loop or a roll now and then at 0, one after another at 1.
// Knob 2: Hoops. How close together the lit hoops the track runs through stand: none at 0, a tunnel of them at 4.
// Knob 3: Seat. Where you sit: on top of the rails at 0, round their side to hanging underneath at -1, high above the train at 1.
// Knob 4: Drop. How high the hills are, so how far there is to fall: skimming the waves at -1, straight down from the clouds at 1.

const W = 64, H = 128, N = W * H;
const F = 52, CX = 32 * 256, CY = 58 * 256; // LEDs to the radian, and where on the panel straight ahead is
const KN = 64, AHEAD = 58; // knots of track kept, a metre apart, and how many of them are drawn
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
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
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
  [0xffb046, 0xf0505a, 0x822896, 0x28186e, 0x100c3c, 0x1c6478, 0x0c3c60, 0x061c44, 0x040c24, 0xfff0be, 0xff7a6e, 0x2896a0],
  [0xff8cc8, 0xc83cc8, 0x5a28c8, 0x1e1e96, 0x0a0a46, 0x641e82, 0x321464, 0x140a3c, 0x08061e, 0xffe6f0, 0xf06ed2, 0xa03cb4],
  [0x50f0be, 0x1ea0aa, 0x1e50a0, 0x281e78, 0x140a3c, 0x146e78, 0x0a3c5a, 0x081e3c, 0x040c1e, 0xe6fff0, 0x3cc8b4, 0x1eaa96],
  [0xffe08c, 0xff8c8c, 0x64a0d2, 0x2864c8, 0x143c96, 0x46a0aa, 0x147896, 0x0a4678, 0x06284e, 0xffffe6, 0xffc8b4, 0x50c8be],
  [0xd2ffff, 0x64d2ff, 0x2896f0, 0x1464d2, 0x0a3caa, 0x3cd2c8, 0x0aa0aa, 0x066e96, 0x043c6e, 0xffffff, 0xf0ffff, 0x78f0dc],
  [0xffdc50, 0xff6e28, 0xc81e46, 0x641464, 0x280a3c, 0x8c2846, 0x46143c, 0x1e0a32, 0x0c0618, 0xfffac8, 0xff963c, 0xdc3c50],
];
const HOUR = 2400; // sixtieths of a second an hour lasts
// the track's colours, going round once in 160 m
const PAINT = [0xff2d6f, 0xff7a1a, 0xffd21a, 0x78ff3c, 0x14e6a0, 0x14b4ff, 0x5a5cff, 0xc83cff];
const RAMP = new Uint32Array(64);
for (let i = 0; i < 64; i++) RAMP[i] = mix(PAINT[i >> 3], PAINT[((i >> 3) + 1) & 7], (i & 7) * 32);
// for every LED: 65536 over how far it is from the eye, in half LEDs
const IL = new Int32Array(32 * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < 32; x++) {
    const u = 2 * x + 1, v = 115 - 2 * y;
    IL[y * 32 + x] = tdiv(65536 * 16, isqrt((u * u + v * v + 4 * F * F) * 256));
  }
const REC = new Int32Array(1025); // 65536 over it
for (let i = 1; i <= 1024; i++) REC[i] = tdiv(65536, i);
const COS = new Int32Array(1025); // and how much of it is along the level, 4096 all
for (let i = 0; i <= 1024; i++) COS[i] = isqrt((1048576 - i * i) * 16);

function newState() {
  return {
    rs: 1, init: false, t: 0, us: 0, run: 0, row: 0, k1: 0, k3: 0, k4: 0, step: 8,
    px: new Int32Array(KN), py: new Int32Array(KN), pz: new Int32Array(KN),
    t0: new Int32Array(KN * 3), n0: new Int32Array(KN * 3), r0: new Int32Array(KN * 3),
    head: 0, count: 0, // the knot the eye is at, and the next one to be laid
    p: [0, 0, 0], tv: [0, 16384, 0], nv: [0, 0, 16384], mode: 0, left: 0, len: 1, side: 1, want: 0, pr: 0, w: 0, seq: 0,
    sky: new Uint32Array(1024),
  };
}
// ---- laying the track: a pilot flies ahead and the rails go where he went
const LOOP = 1, ROLL = 2, IMMEL = 3, DIVE = 4, STEER = 0, TURN = 5;
function lay(s) {
  const T = s.tv, U = s.nv, P = s.p, top = 16 + (((s.k4 + 256) * 20) >> 8);
  const R = [mul(T[1], U[2]) - mul(T[2], U[1]), mul(T[2], U[0]) - mul(T[0], U[2]), mul(T[0], U[1]) - mul(T[1], U[0])];
  if (s.left <= 0) {
    const inv = clip(100 + ((s.k1 * 150) >> 8), 0, 245), r = rnd(s, 256), h = P[2] >> 8, q = s.seq++;
    s.side = rnd(s, 2) ? 1 : -1;
    s.mode = STEER;
    if (!q) {
      s.want = 4;
      s.left = 26;
    } else if (r < inv && iabs(T[2]) < 6000 && U[2] > 12000) {
      const k = rnd(s, 3);
      s.mode = h > 24 ? DIVE : k === 0 && h < 20 ? IMMEL : k === 1 ? ROLL : LOOP;
      s.len = s.left = s.mode === LOOP ? 46 : s.mode === ROLL ? 30 : 41;
    } else if (r < inv + 80) {
      s.mode = TURN;
      s.left = 24 + rnd(s, 24);
      s.want = 5 + rnd(s, top >> 1);
    } else {
      s.want = h > top >> 1 ? 4 + rnd(s, 5) : top - rnd(s, top >> 2);
      s.left = 18 + rnd(s, 16);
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
    s.w += (((s.mode === TURN ? s.side * 1230 : 0) - s.w) * 31) >> 8;
    const flat = Math.max(isqrt(T[0] * T[0] + T[1] * T[1]), 3000);
    ox += tdiv(T[1] * s.pr, flat);
    oy -= tdiv(T[0] * s.pr, flat);
    oz -= s.w;
    // lean into it, or come back upright
    turn(T, U[2] < 0 ? (R[2] < 0 ? -1970 : 1970) : clip(((s.w * 11 + R[2]) * 77) >> 8, -2460, 2460));
  }
  const i = s.count++ % KN;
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
function unit(v) {
  const l = isqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  for (let a = 0; a < 3; a++) v[a] = tdiv(v[a] * 16384, l);
}
const SKYAT = [0, 20, 90, 240, 512], SEAAT = [0, 40, 170, 512];
function tint(s, i, e) {
  const t = s.t + 6 * HOUR + 700 - e, n = tdiv(t, HOUR);
  return mix(SETS[n % 6][i], SETS[(n + 1) % 6][i], clip((t - (n + 1) * HOUR + 360) * 256 / 360 | 0, 0, 256));
}
function skies(s, i) {
  let e = i - 512, c;
  if (e >= 0) {
    let j = 0;
    while (j < 3 && e >= SKYAT[j + 1]) j++;
    c = mix(tint(s, j, i), tint(s, j + 1, i), tdiv((e - SKYAT[j]) * 256, SKYAT[j + 1] - SKYAT[j]));
  } else {
    e = -e - 1;
    let j = 0;
    while (j < 2 && e >= SEAAT[j + 1]) j++;
    c = mix(tint(s, 5 + j, i), tint(s, 6 + j, i), tdiv((e - SEAAT[j]) * 256, SEAAT[j + 1] - SEAAT[j]));
  }
  s.sky[i] = c;
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.step = [0, 16, 8, 4, 2][clip(Math.floor(kv[1] + 0.5), 0, 4)];
  const top = 16 + (((s.k4 + 256) * 20) >> 8);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() >>> 0 || 1;
    s.p[2] = (top - 6) * 256;
    for (let i = 0; i < 1024; i++) skies(s, i);
    while (s.count < KN - 1) lay(s);
  }
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const h = s.pz[s.head % KN] >> 8;
  const v = isqrt((40 + 10 * Math.max(top + 2 - h, 0)) << 16); // a metre a second, 256ths
  s.run += v * us; // a metre is 256 million
  s.us += us;
  while (s.us >= 16667) {
    s.us -= 16667;
    s.t++;
    for (let i = 0; i < 16; i++) skies(s, (s.row = (s.row + 1) & 1023)); // round the whole of it once a second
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
  const hm = Math.max(ha, hb) + 128;
  const ra = Math.max((Math.min(y0, y1) - hm) >> 8, 0), rb = Math.min((Math.max(y0, y1) + hm) >> 8, H - 1);
  const xa = Math.max((Math.min(x0, x1) - hm) >> 8, 0), xb = Math.min((Math.max(x0, x1) + hm) >> 8, W - 1);
  if (ra > rb || xa > xb) return;
  const dx = x1 - x0, dy = y1 - y0, sh = Math.max(iabs(dx), iabs(dy)) > 16383 ? 5 : 0;
  const L = Math.max(isqrt((dx >> sh) * (dx >> sh) + (dy >> sh) * (dy >> sh)) << sh, 1);
  const ux = tdiv(dx * 4096, L), uy = tdiv(dy * 4096, L), hs = tdiv((hb - ha) * 4096, L);
  const steep = iabs(dx) <= 4 * iabs(dy) && iabs(dy) > 64;
  const sl = steep ? tdiv(dx * 256, dy) : 0, ex = steep ? (hm * tdiv(L * 1024, iabs(dy))) >> 10 : 0;
  for (let y = ra; y <= rb; y++) {
    const qy = y * 256 + 128 - y0;
    let a = xa, b = xb;
    if (steep) {
      const xc = x0 + ((qy * sl) >> 8);
      a = Math.max(a, (xc - ex) >> 8);
      b = Math.min(b, (xc + ex) >> 8);
    }
    for (let x = a; x <= b; x++) {
      const qx = x * 256 + 128 - x0;
      const al = (qx * ux + qy * uy) >> 12, pd = (qy * ux - qx * uy) >> 12;
      const cov = Math.min(ha + ((clip(al, 0, L) * hs) >> 12) + 128 - iabs(pd), al + 220, L - al + 220, 256);
      if (cov > 0) {
        const p = y * W + x;
        buf[p] = mix(buf[p], col, cov);
      }
    }
  }
}
// the same between two points in front of the eye, w wide in 256ths of a metre and never under least
function rod(ax, ay, az, bx, by, bz, w, least, col) {
  if (az < NEAR && bz < NEAR) return;
  if (az < NEAR) {
    const t = tdiv((NEAR - az) * 4096, bz - az);
    ax += ((bx - ax) * t) >> 12;
    ay += ((by - ay) * t) >> 12;
    az = NEAR;
  } else if (bz < NEAR) {
    const t = tdiv((NEAR - bz) * 4096, az - bz);
    bx += ((ax - bx) * t) >> 12;
    by += ((ay - by) * t) >> 12;
    bz = NEAR;
  }
  const m = tdiv(F * 65536, az), n = tdiv(F * 65536, bz);
  const x0 = (ax * m) >> 8, y0 = (ay * m) >> 8, x1 = (bx * n) >> 8, y1 = (by * n) >> 8;
  if (Math.max(iabs(x0), iabs(y0), iabs(x1), iabs(y1)) > 131071) return;
  stroke(CX + x0, CY - y0, Math.max((w * m) >> 9, least), CX + x1, CY - y1, Math.max((w * n) >> 9, least), col);
}
const cc = new Int32Array(KN * 3), cr = new Int32Array(KN * 3), cn = new Int32Array(KN * 3), order = new Int32Array(KN);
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
  const up = s.k3 >= 0 ? 440 + s.k3 * 4 : (440 * SIN[(256 - s.k3 * 2) & 1023]) >> 14, out = s.k3 >= 0 ? 0 : (440 * SIN[(-s.k3 * 2) & 1023]) >> 14;
  for (let a = 0; a < 3; a++) A[a] += (U[a] * up + lerp(s.r0[i0 * 3 + a], s.r0[i1 * 3 + a]) * out) >> 14;
  const d = mul(T[0], U[0]) + mul(T[1], U[1]) + mul(T[2], U[2]);
  for (let a = 0; a < 3; a++) U[a] -= mul(T[a], d);
  unit(U);
  const R = [mul(T[1], U[2]) - mul(T[2], U[1]), mul(T[2], U[0]) - mul(T[0], U[2]), mul(T[0], U[1]) - mul(T[1], U[0])];
  // the sky and the sea
  const sun = tint(s, 9, 512), cloud = tint(s, 10, 700), crest = tint(s, 11, 300), tt = s.t, az = s.t >> 5;
  const SX = SIN[(az + 85) & 1023], SY = SIN[(az + 341) & 1023];
  const sr = (R[0] * SX + R[1] * SY) >> 14, su = (U[0] * SX + U[1] * SY) >> 14, sf = (T[0] * SX + T[1] * SY) >> 14;
  for (let y = 0, p = 0; y < H; y++) {
    const v = 115 - 2 * y;
    for (let x = 0; x < W; x++, p++) {
      const u = 2 * x - 63, il = IL[y * 32 + (iabs(u) >> 1)];
      const e = (((R[2] * u + U[2] * v + T[2] * 2 * F) >> 4) * il) >> 16; // 1024 straight up
      let c = s.sky[clip((e >> 1) + 512, 0, 1023)], glit = 0;
      const sd = (((sr * u + su * v + sf * 2 * F) >> 2) * il) >> 16; // 4096 at the sun
      const hgt = e >= 0 ? 60 * 256 : A[2], ae = Math.max(iabs(e), 1);
      const D = (hgt * REC[ae]) >> 6; // how far off it meets the water, or the cloud
      if (D < 90 * 256) {
        const fade = 256 - tdiv(D, 90);
        const dx = (((R[0] * u + U[0] * v + T[0] * 2 * F) >> 4) * il) >> 16, dy = (((R[1] * u + U[1] * v + T[1] * 2 * F) >> 4) * il) >> 16;
        const wx = ((dx * D) >> 10) + A[0], wy = ((dy * D) >> 10) + A[1];
        if (e < 0) {
          const a1 = SIN[((wx >> 1) + (wy >> 3) + tt) & 1023], a2 = SIN[((wy >> 1) - (wx >> 2) + (a1 >> 6) + (tt >> 1)) & 1023];
          const k = a1 + a2;
          if (k > 0) {
            glit = (k * fade) >> 15;
            c = mix(c, crest, (((k * 170) >> 15) * fade) >> 8);
          }
        } else {
          const a1 = SIN[((wx >> 5) + (wy >> 6) + (tt >> 3)) & 1023], a2 = SIN[((wy >> 4) - (wx >> 6) + (a1 >> 6)) & 1023];
          const k = a1 + a2 - 6000;
          if (k > 0) c = mix(c, cloud, (((k * 200) >> 15) * fade) >> 8);
        }
      }
      if (e >= 0) {
        const g = 4096 - sd;
        if (g < 1500) c = mix(c, sun, g < 22 ? 256 : tdiv(230 * 100, 100 + g) - 14);
      } else if (ae < 700) {
        // the sun's road on the water, wider the nearer it comes
        const g = COS[ae] - sd;
        if (g < 700) c = mix(c, sun, clip((((tdiv(256 * 70, 70 + g) - 23) * (60 + glit)) >> 8) - (ae >> 4), 0, 256));
      }
      buf[p] = c;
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
  // the farthest first
  let n = 0;
  for (let i = AHEAD - 2; i >= 0; i--) {
    const z = cc[i * 3 + 2];
    if (z < -900) continue;
    let j = n++;
    while (j > 0 && cc[order[j - 1] * 3 + 2] < z) {
      order[j] = order[j - 1];
      j--;
    }
    order[j] = i;
  }
  const pt = (i, r, u, a) => cc[i * 3 + a] + ((cr[i * 3 + a] * r + cn[i * 3 + a] * u) >> 14);
  for (let k = 0; k < n; k++) {
    const i = order[k], j = i + 1, z = cc[i * 3 + 2], no = s.head + i;
    const fog = clip(300 - (z >> 6), 70, 256), hue = (no * 26) >> 6;
    const ca = mix(0, RAMP[hue & 63], fog), cb = mix(0, RAMP[(hue + 28) & 63], fog);
    const bar = (a, r0, u0, b, r1, u1, w, l, c) => rod(pt(a, r0, u0, 0), pt(a, r0, u0, 1), pt(a, r0, u0, 2), pt(b, r1, u1, 0), pt(b, r1, u1, 1), pt(b, r1, u1, 2), w, l, c);
    bar(i, 0, -205, j, 0, -205, 128, 115, mix(0, ca, 115));
    if (!(no & 1)) bar(i, -192, 0, i, 192, 0, 87, 77, cb);
    bar(i, -192, 0, j, -192, 0, 67, 128, ca);
    bar(i, 192, 0, j, 192, 0, 67, 128, ca);
    if (z < 2600) {
      const hi = mix(ca, 0xffffff, 150 - (z >> 5));
      bar(i, -182, 22, j, -182, 22, 18, 0, hi);
      bar(i, 202, 22, j, 202, 22, 18, 0, hi);
    }
    if (s.step && no % s.step === 0) {
      const m = z > 6000 ? 10 : z > 2500 ? 14 : 20, hc = mix(0, RAMP[(hue + 32 + (tdiv(no, s.step) % 3) * 6) & 63], fog);
      for (let q = 0; q < m; q++) {
        const a0 = tdiv(q * 1024, m), a1 = tdiv((q + 1) * 1024, m) & 1023;
        bar(i, (SIN[a0] * 870) >> 14, 435 + ((SIN[(a0 + 256) & 1023] * 870) >> 14), i, (SIN[a1] * 870) >> 14, 435 + ((SIN[(a1 + 256) & 1023] * 870) >> 14), 77, 115, hc);
      }
    }
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
