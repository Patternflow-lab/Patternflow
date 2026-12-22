// ===== Patternflow pattern =====
// Title:   Shared Breath
// Family:  twoballoon
// Idea:    Balloons on one hose share their air. Rubber pushes hardest just as it starts to stretch, so the small ones always blow up the big one, until it tires and hands its air to the next.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: two-balloon experiment, rubber elasticity after Mooney (1940) and Rivlin (1948), pattern round 649
// Round:   649
// ===============================
// @matrix 64x128
// @knobs Greed=-1..1, Balloons=0..4, Air=-1..1, Lamp=-1..1
//
// Knob 1: Greed. What the rubber does once it gives. At -1 it only gets stiffer, so every balloon keeps
// about the same share; in the middle two or three big ones take turns; at 1 one of them holds more than
// half the air and is slow to tire.
// Knob 2: Balloons. How many hang on the hose: five fat ones at 0, twelve in the middle, twenty-four
// small ones at 4.
// Knob 3: Air. How much air is in all of them together. At -1 most hang limp and one is round; at 1 they
// crowd each other over the edges of the panel.
// Knob 4: Lamp. Where the light is. At -1 it falls on them from the upper left and they throw shadows on
// a bright wall; at 1 it is inside them, the wall goes dark, and the thinner the rubber the more shines out.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const MB = 24; // most balloons
const CNT = [5, 8, 12, 17, 24]; // how many hang on the hose
const RL = [1800, 1470, 1220, 1040, 880]; // how wide a limp one is, by how many: half its width, LEDs Q8
const NC = 10; // colours
const NB = 24; // most drops of colour in the hose

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (v) => {
  let r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
};

// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
// the angle whose sine is v (Q14), -256..256
const asin = (v) => {
  let a = 0;
  const m = iabs(v);
  while (a < 256 && SIN[a] < m) a++;
  return v < 0 ? -a : a;
};

// rubber, deep where it is slack and pale where it is stretched, and what is printed on it
const SKIN = [
  [222, 0, 18, 255, 84, 84, 255, 246, 226], // red
  [240, 76, 0, 255, 158, 50, 255, 248, 220], // orange
  [236, 164, 0, 255, 222, 84, 226, 20, 40], // yellow
  [0, 144, 44, 84, 232, 110, 255, 250, 200], // green
  [0, 132, 146, 60, 222, 214, 255, 240, 230], // teal
  [8, 44, 214, 84, 146, 255, 255, 236, 120], // blue
  [104, 16, 204, 182, 104, 255, 255, 220, 240], // violet
  [232, 12, 112, 255, 126, 186, 255, 246, 240], // pink
  [206, 196, 190, 255, 248, 236, 226, 16, 60], // white, red print
  [206, 196, 190, 255, 248, 236, 16, 70, 220], // white, blue print
];
// the wall behind, by turns
const WALL = [
  [16, 104, 124],
  [30, 70, 150],
  [92, 50, 150],
  [150, 44, 92],
  [160, 72, 36],
  [146, 112, 24],
  [36, 116, 66],
];

// A balloon lying along its own axis, 50 cells to its radius, the neck at +a. How near the edge a
// place is: 0 in the middle, 128 at the edge, more outside. And what is printed there, a bit a print.
const RM = new Uint8Array(128 * 128);
const PM = new Uint8Array(128 * 128);
for (let j = 0; j < 128; j++)
  for (let i = 0; i < 128; i++) {
    const a = i * 2 + 1 - 112, b = j * 2 + 1 - 128; // 100ths of a radius
    let A, w; // the same place on a ball, and half the balloon's width there, 100ths
    if (a <= 69) {
      A = a;
      w = a <= -100 ? 0 : isqrt(10000 - a * a);
    } else {
      A = 69 + tdiv((a - 69) * 26, 63);
      w = 72 - tdiv((a - 69) * 62, 63);
    }
    let r2;
    if (a <= -100 || a > 133) r2 = a > 133 ? 255 : a * a + b * b;
    else r2 = w < 1 ? 60000 : A * A + tdiv(tdiv(b * b * 100, w) * (10000 - A * A), w * 100);
    if (a > 133) RM[j * 128 + i] = 255;
    else {
      const v = tdiv(r2 * 128, 10000);
      RM[j * 128 + i] = v > 255 ? 255 : v;
    }
    // latitude from the crown and longitude, both 1024 to the turn
    const la = 256 + asin(clip(tdiv(A * 16384, 100), -16384, 16384));
    const lo = w < 1 ? 0 : asin(clip(tdiv(b * 16384, w), -16384, 16384));
    let m = 0;
    // dots, set in rows round the axis, fewer near the crown
    {
      const row = tdiv(la + 40, 80), fy = la + 40 - row * 80 - 40;
      const cl = SIN[clip(la, 0, 512) & 1023]; // how far round it is there
      const nd = 1 + ((cl * 12) >> 14), st = tdiv(1024, nd);
      const l2 = lo + 1024 + (row & 1 ? st >> 1 : 0), fx = l2 - tdiv(l2, st) * st - (st >> 1);
      const ex = (fx * cl) >> 14;
      if (ex * ex + fy * fy < 540) m |= 1;
    }
    if (tdiv(la, 64) & 1) m |= 2; // hoops
    if (((lo + 1024 + 32) >> 6) & 1) m |= 4; // gores
    if (((lo * 2 + la + 2048) >> 6) & 2) m |= 8; // a twist
    if (((lo + 1024 + (iabs(((la + 512) & 127) - 64) >> 0)) >> 6) & 1) m |= 16; // zigzag down its length
    if (la > 170 && la < 260) m |= 32; // one broad band
    if (la < 120 || (la > 300 && la < 340)) m |= 64; // a cap and a ring
    PM[j * 128 + i] = m;
  }

// how a lamp up and to the left lights a ball, 0..40, and its own reflection in the skin, 0..63: 64
// cells across 2.8 radii
const LF = new Uint8Array(64 * 64);
const GL = new Uint8Array(64 * 64);
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) {
    let u = tdiv((i * 2 + 1 - 64) * 280, 128), v = tdiv((j * 2 + 1 - 64) * 280, 128); // 100ths
    const d = u * u + v * v;
    if (d > 9600) {
      const q = isqrt(d);
      u = tdiv(u * 98, q);
      v = tdiv(v * 98, q);
    }
    const z = isqrt(10000 - u * u - v * v);
    const f = -u * 46 - v * 58 + z * 67; // cosine, 10000ths
    let l = f > 0 ? tdiv(f * 34, 10000) : 0;
    // light the wall sends back to the far rim
    const b = u * 60 + v * 70 - z * 20;
    if (b > 4600) l += tdiv((b - 4600) * 9, 4600);
    LF[j * 64 + i] = clip(l + 5, 0, 40);
    // a window, bent round the shoulder
    const p = u + v + 84, q = u - v;
    const g = 100 - tdiv(p * p * 100, 420) - tdiv(q * q * 100, 1900);
    GL[j * 64 + i] = g > 0 ? clip(tdiv(g * 63, 60), 0, 63) : 0;
  }

// how much light falls on the wall, 0..255, every fourth LED, and the wall as lit in a frame, Q8
const GW = 17, GH = 33;
const WL = new Uint8Array(GW * GH);
for (let y = 0; y < GH; y++)
  for (let x = 0; x < GW; x++) {
    const dx = x * 4 - 14, dy = y * 4 - 24;
    WL[y * GW + x] = 96 + tdiv(150 * 5200, 5200 + dx * dx + dy * dy);
  }
const WF = new Int32Array(GW * GH * 3);

const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};

const newBalloon = () => ({
  l: 65536, // how far it is stretched, Q16
  k: 1 << 20, // how stiff its rubber has got, Q20
  p: 0, q: 0, g: 0, v: 0, // its pressure Q14, what it took this tick, how wide its neck is open, its air Q8
  nx: 0, ny: 0, x: 0, y: 0, ux: 0, uy: 0, // its nozzle and its middle, LEDs Q8, and which way it points, Q14
  ra: 0, rb: 0, rr: 0, // half its length and width, LEDs Q8, and the square, LEDs Q4
  c: 0, pr: 0, ph: 0, off: 0, em: 0, z: 0,
  RP: new Int32Array(128), rk: -1, BT: new Uint8Array(64), S: new Int8Array(H), E: new Int8Array(H), r0: 0, r1: 0,
});
const newState = () => ({
  init: 0, t: 0, acc: 0, rs: 1, n: 12, k1: 0, k2: 512, k3: 0, k4: 15, kp: 999,
  B: Array.from({ length: MB }, newBalloon),
  PT: new Int32Array(258), // pressure by stretch, Q14, 32 to the unit
  Q: new Int32Array(MB + 2), // pressure along the hose, Q14
  hf: new Int32Array(MB + 2), // what flows past each nozzle
  D: Array.from({ length: NB }, () => ({ on: 0, y: 0, c: 0, a: 0 })),
  fx: 0, fy: 0, fr: 0, ft: 0, // where one burst and how long ago
  pop: 1500, // ticks to the next burst
  ph: 0, // how far along the hose's bends have moved
});

// pressure by stretch: the skin's pull over the ball's curve, 1/l - 1/l^7, and a second term that wins
// late, more of it for a rubber that shares
function rubber(s) {
  s.kp = s.k1;
  const al = s.k1 < 0 ? 36 + tdiv(-s.k1 * 230, 256) : 36 - tdiv(s.k1 * 25, 256); // Q10
  for (let i = 0; i < 258; i++) {
    if (i <= 32) {
      s.PT[i] = 0;
      continue;
    }
    const a = tdiv(32 << 14, i); // 1/l Q14
    const a2 = (a * a) >> 14, a4 = (a2 * a2) >> 14, a7 = (((a4 * a2) >> 14) * a) >> 14;
    const l2 = i * i; // Q10
    let p = a - a7;
    p += (((p * al) >> 10) * l2) >> 10;
    if (i > 180) p += (i - 180) * (i - 180) * 3; // the end of its stretch
    s.PT[i] = p;
  }
}

// half its width along a row, by the square of how it leans
const HW = new Int32Array(32).map((_, i) => tdiv(700 * isqrt(65536 + i * 4096 + 2048), 256));
const HR = HW.map((w) => tdiv(1 << 18, w));
const hoseX = (s, y) => 8192 + ((SIN[(((y * 11) >> 8) + s.ph) & 1023] * 5000) >> 14); // y and x LEDs Q8

function hang(s, b, fresh) {
  b.l = fresh ? 65536 : 78000 + rnd(s, 40000);
  b.k = 1 << 20;
  // the colour fewest of the others wear
  let best = 1000;
  for (let i = 0; i < NC; i++) {
    let u = rnd(s, 8);
    for (let j = 0; j < s.n; j++) if (s.B[j] !== b && s.B[j].z && iabs(s.B[j].c - i) < (i > 7 ? 2 : 1)) u += 8;
    if (u < best) {
      best = u;
      b.c = i;
    }
  }
  b.pr = rnd(s, 8);
  b.ph = rnd(s, 1024);
  b.off = 0;
  b.rk = -1;
  b.z = fresh ? 0 : 256;
}

function setup(s, i) {
  s.n = CNT[i];
  for (let j = 0; j < s.n; j++) {
    hang(s, s.B[j], false);
    s.B[j].ux = 0;
    s.B[j].uy = 0;
    s.Q[j + 1] = 8000;
  }
}

function tick(s) {
  const { B, Q, PT, D } = s, n = s.n, rl = RL[CNT.indexOf(n)];
  const ft = 300 - (s.k1 > 0 ? (s.k1 * 190) >> 8 : 0); // how soon a big one tires
  s.t++;
  if ((s.t & 7) === 0) s.ph = (s.ph + ((s.t >> 3) & 1 ? 0 : 1)) & 1023;
  // the air the pump wants in all of them, Q8, coming and going like a breath
  const br = 256 + ((SIN[s.t & 1023] * 72) >> 14) + ((SIN[((s.t * 195) >> 9) & 1023] * 46) >> 14);
  const av = 17 * 256 + s.k3 * 10; // Q8 a balloon
  const want = ((n * av) >> 8) * br;
  let sum = 0;
  for (let j = 0; j < n; j++) {
    const b = B[j], l12 = b.l >> 4, l8 = b.l >> 8, L8 = (l8 * l8) >> 8;
    b.v = (L8 * l8) >> 8;
    sum += b.v;
    const nz = (SIN[(((s.t * 37) >> 6) + b.ph) & 1023] + SIN[(((s.t * 23) >> 6) + b.ph * 3) & 1023]) >> 6; // +-512
    const tg = 4096 + Math.min((L8 * ft) >> 8, 6400) + nz;
    b.k += ((tg << 8) - b.k) >> 9;
    b.g = tdiv(52 * L8, L8 + 512);
    b.q = 0;
  }
  const pm = tdiv(clip((want - sum) >> 5, -560, 560) * 32, n);
  for (let r = 0; r < 4; r++) {
    Q[0] = Q[1];
    Q[n + 1] = Q[n];
    let left = Q[0];
    for (let j = 0; j < n; j++) {
      const b = B[j], here = Q[j + 1];
      const i = b.l >> 11, e = PT[i] + (((PT[i + 1] - PT[i]) * (b.l & 2047)) >> 11);
      b.p = (e * (b.k >> 8)) >> 12;
      const q = b.off ? here * (b.off > 45 ? 3 : 0) : ((here - b.p) * b.g) >> 4;
      if (!b.off) {
        const l8 = b.l >> 8, L8 = (l8 * l8) >> 8;
        b.l = clip(b.l + tdiv(q * 256, 3 * L8), 65600, 430000);
        b.q += q;
      }
      let h = here + (((left + Q[j + 2] - 2 * here) * 85) >> 8) - (q >> 3) + (r ? 0 : pm);
      left = here;
      Q[j + 1] = clip(h, 0, 60000);
    }
  }
  // where they hang
  for (let j = 0; j < n; j++) {
    const b = B[j];
    b.ny = -512 + tdiv((j * 2 + 1) * 132 * 128, n);
    b.nx = hoseX(s, b.ny);
    const r = ((b.l >> 8) * rl) >> 8; // LEDs Q8
    const el = b.l < 131072 ? (131072 - b.l) >> 8 : 0; // how limp, 0..256
    b.ra = r + ((r * el * 90) >> 16);
    b.rb = r - ((r * el * 52) >> 16);
    if (b.z < 256) {
      b.z += 8;
      b.ra = (b.ra * b.z) >> 8;
      b.rb = (b.rb * b.z) >> 8;
    }
    if (b.off) {
      // torn into strips, they snap back to the neck and hang there
      const k = b.off > 98 ? b.off - 98 : 0; // 12..0
      b.ra = 700 + tdiv(s.fr * k * k, 160);
      b.rb = 520 + tdiv(s.fr * k, 13);
    }
    if (b.ra < 300) b.ra = 300;
    if (b.rb < 300) b.rb = 300;
    b.rr = ((b.ra >> 4) * (b.rb >> 4)) >> 4; // Q4
    // which way it would point if nothing leaned on it: across the panel, one up and one down
    let wx = clip((8192 - b.nx) * 4, -16384, 16384), wy = (j & 1 ? 1 : -1) * (15000 - ((iabs(wx) * 11) >> 4));
    wx += SIN[(s.t * 2 + b.ph * 5) & 1023] >> 3;
    if (b.ux === 0 && b.uy === 0) {
      b.ux = wx;
      b.uy = wy;
    } else {
      b.ux += (wx - b.ux) >> 6;
      b.uy += (wy - b.uy) >> 6;
    }
    aim(b);
  }
  for (let j = 0; j < n; j++)
    for (let i = j + 1; i < n; i++) {
      const a = B[j], b = B[i];
      if (a.off || b.off) continue;
      const dx = (b.x - a.x) >> 4, dy = (b.y - a.y) >> 4, R = ((a.ra + b.ra) * 15) >> 8; // Q4
      if (iabs(dx) >= R || iabs(dy) >= R) continue;
      const d2 = dx * dx + dy * dy, R2 = R * R;
      if (d2 >= R2) continue;
      const k = 256 - tdiv(d2 * 16, (R2 >> 4) + 1); // how deep, 0..256
      const ma = tdiv(b.rr * 256, a.rr + b.rr); // the smaller gives way
      a.x -= (dx * 16 * ((k * ma) >> 8)) >> 11;
      a.y -= (dy * 16 * ((k * ma) >> 8)) >> 11;
      b.x += (dx * 16 * ((k * (256 - ma)) >> 8)) >> 11;
      b.y += (dy * 16 * ((k * (256 - ma)) >> 8)) >> 11;
    }
  for (let j = 0; j < n; j++) {
    const b = B[j];
    // the edges of the panel push back a little
    const m = (b.ra * 5) >> 3;
    if (b.x < m) b.x += (m - b.x) >> 4;
    if (b.x > W * 256 - m) b.x -= (b.x - W * 256 + m) >> 4;
    if (b.y < m) b.y += (m - b.y) >> 4;
    if (b.y > H * 256 - m) b.y -= (b.y - H * 256 + m) >> 4;
    b.ux = (b.x - b.nx) * 2;
    b.uy = (b.y - b.ny) * 2;
    if (b.ux === 0 && b.uy === 0) b.uy = 100;
    aim(b);
    // what it gives up goes down the hose in drops of its own colour
    if (b.q < 0 && !b.off) {
      b.em -= b.q >> 4;
      if (b.em > 26000) {
        b.em = 0;
        for (const d of D)
          if (!d.on) {
            d.on = 1;
            d.y = b.ny;
            d.c = b.c;
            d.a = 0;
            break;
          }
      }
    }
  }
  drops(s);
  burst(s);
}

// sets a balloon at the end of its neck, along the way it points
function aim(b) {
  const x = b.ux >> 2, y = b.uy >> 2;
  let m = isqrt(x * x + y * y);
  if (m < 1) m = 1;
  b.ux = tdiv(x * 16384, m);
  b.uy = tdiv(y * 16384, m);
  const o = (b.ra * 338) >> 8;
  b.x = b.nx + ((b.ux * (o >> 1)) >> 13);
  b.y = b.ny + ((b.uy * (o >> 1)) >> 13);
}

function drops(s) {
  const { D, B, Q } = s, n = s.n, st = tdiv(132 * 256, n);
  for (const d of D) {
    if (!d.on) continue;
    d.a++;
    const j = clip(tdiv(d.y + 512, st), 0, n - 1);
    // down the pressure
    const g = (Q[j] || Q[1]) - (Q[j + 2] || Q[n]);
    const v = clip(g >> 3, -260, 260);
    d.y += v;
    if (d.a > 30 && B[j].q > 9000 && iabs(d.y - B[j].ny) < 700) d.on = 0;
    if (d.a > 900 || d.y < -600 || d.y > H * 256 + 600) d.on = 0;
  }
}

function burst(s) {
  const { B } = s, n = s.n;
  if (s.ft > 0) s.ft--;
  if (s.pop > 0) s.pop--;
  for (let j = 0; j < n; j++) {
    const b = B[j];
    if (b.off) {
      // everything near is thrown back
      if (b.off > 100)
        for (let i = 0; i < n; i++) {
          const e = B[i], dx = (e.x - s.fx) >> 5, dy = (e.y - s.fy) >> 5, d2 = dx * dx + dy * dy;
          if (i === j || e.off || d2 > 160000) continue;
          e.ux += (dx * (160000 - d2)) >> 14;
          e.uy += (dy * (160000 - d2)) >> 14;
        }
      if (--b.off === 0) {
        hang(s, b, true);
        b.ux = 0;
        b.uy = 0;
      }
      continue;
    }
    if (s.pop === 0 && b.l > 290000) {
      s.pop = 1200 + rnd(s, 1500);
      s.fx = b.x;
      s.fy = b.y;
      s.fr = b.ra;
      s.ft = 24;
      b.off = 110;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (s.kp !== s.k1) rubber(s);
  const c = (s.k2 + 128) >> 8;
  if (!s.init) {
    s.rs = rnd32() >>> 0;
    s.ph = rnd(s, 1024);
    setup(s, c);
    for (let i = 0; i < 700; i++) tick(s);
    s.init = 1;
  }
  if (s.n !== CNT[c]) setup(s, c);
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a balloon's colours from its shaded side to its shine, the skin and then the print, which only comes
// out as the rubber opens: on a limp one its parts are narrower than an LED
function dye(s, b, sk) {
  b.rk = sk;
  const K = SKIN[b.c], P = b.RP, pr = sk < 10 ? 70 + sk * 17 : 268 - sk * 3;
  for (let m = 0; m < 2; m++)
    for (let v = 0; v < 64; v++) {
      let rgb = 0;
      for (let c = 0; c < 3; c++) {
        const base = K[c] + tdiv((K[c + 3] - K[c]) * sk, 32);
        const e = m ? base + tdiv((K[c + 6] - base) * pr, 256) : base;
        const q = v < 32 ? tdiv(e * (v + 3), 34) : e + tdiv((255 - e) * (v - 31), 34);
        rgb = (rgb << 8) | q;
      }
      P[m * 64 + v] = rgb;
    }
}

// the run of LEDs a balloon covers in each row, S to E - 1, from its middle row up and then down, each
// looked for where the last one was. A row that only grazes it, where a cell's width may leave a gap, and
// every row of a torn one have E negative: there each LED is asked again.
function spans(b) {
  const { x0, x1, lim, S, E } = b, ay = (b.ay >> 6) * 64, by = (b.by >> 6) * 64;
  const my = clip(b.y >> 8, 0, H - 1), mx = clip(b.x >> 8, 0, W - 1), ry = (my * 256 + 128 - b.y) >> 2;
  const rx = (x0 * 256 + 128 - b.x) >> 2;
  const Am = 56 * 65536 + rx * (b.ax >> 6) + ry * (b.ay >> 6) - x0 * b.ax;
  const Cm = 64 * 65536 + rx * (b.bx >> 6) + ry * (b.by >> 6) - x0 * b.bx;
  b.A = Am - my * ay;
  b.C = Cm - my * by;
  b.r0 = my;
  b.r1 = my - 1;
  let s0 = mx, e0 = mx + 1;
  for (let way = 1; way >= -1; way -= 2) {
    let s = s0, e = e0;
    for (let y = my; y >= 0 && y < H; y += way) {
      const A = b.A + y * ay, C = b.C + y * by;
      const on = (x) => {
        const a = (A + b.ax * x) >> 16, c = (C + b.bx * x) >> 16;
        return (a | c) & ~127 ? 255 : RM[c * 128 + a]; // how near the edge
      };
      if (on(s) < lim) {
        while (s > x0 && on(s - 1) < lim) s--;
      } else {
        const z = Math.min(e + 2, x1), was = s;
        while (s < z && on(s) >= lim) s++;
        if (s >= z) {
          s = was - 1;
          while (s >= x0 && s > was - 3 && on(s) >= lim) s--;
          if (s < x0 || s === was - 3) break;
          e = s + 1;
          while (s > x0 && on(s - 1) < lim) s--;
        }
      }
      if (e <= s) e = s + 1;
      if (on(e - 1) < lim) while (e < x1 && on(e) < lim) e++;
      else while (on(e - 1) >= lim) e--;
      let gaps = false;
      if (on((s + e) >> 1) + 16 > lim) {
        for (let g = 1; g < 5 && s - g >= x0; g++)
          if (on(s - g) < lim) {
            s -= g;
            g = 0;
          }
        for (let g = 0; g < 4 && e + g < x1; g++)
          if (on(e + g) < lim) {
            e += g + 1;
            g = -1;
          }
        gaps = true;
      }
      S[y] = s;
      E[y] = gaps || b.off ? -e : e;
      if (y === my) {
        s0 = s;
        e0 = e;
      }
      if (way > 0) b.r1 = y;
      else b.r0 = y;
    }
  }
}

// a row of LEDs: whose each is, whose the one above was, how near, which cell, how much of it, and the wall
const OW = new Int8Array(W), UP = new Int8Array(W), QB = new Int32Array(W), MI = new Uint16Array(W);
const AL = new Int16Array(W), R3 = new Int32Array(W), G3 = new Int32Array(W), B3 = new Int32Array(W);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const { B, D } = s, n = s.n;
  // how much of the light is inside the balloons and how much is left on the wall, 0..256
  const back = ((s.k4 + 256) * (s.k4 + 256)) >> 10, front = 256 - ((back * 226) >> 8);
  // the wall's colour, turning from one to the next
  const wt = (s.t >> 2) & 1023, wi = (s.t >> 12) % WALL.length;
  const w0 = WALL[wi], w1 = WALL[(wi + 1) % WALL.length], wf = clip(wt - 700, 0, 324);
  const wk = 236 - ((back * 200) >> 8);
  const wc = [0, 1, 2].map((c) => ((w0[c] + tdiv((w1[c] - w0[c]) * wf, 324)) * wk) >> 8);
  for (let j = 0; j < n; j++) {
    const b = B[j];
    b.r0 = H;
    if (b.off && b.off < 40) continue;
    const st = b.off ? 6 : clip((b.l - 65536) >> 13, 0, 31); // how stretched, 0..31
    if (b.rk !== st) dye(s, b, st);
    // the light that comes through the skin, by how near the edge: least at the rim, where it is thick
    const thru = 12 + st;
    b.lit = Math.max(0, ((back * (44 + st * 7)) >> 8) - 12);
    for (let i = 0; i < 64; i++) {
      const e = i > 31 ? 31 : i; // 32 is the edge
      b.BT[i] = (back * (12 + ((thru * (1024 - e * e)) >> 10))) >> 8;
    }
    b.ka = tdiv(838860800, b.ra);
    b.kb = tdiv(838860800, b.rb);
    b.ax = -(((b.ka >> 6) * (b.ux >> 2)) >> 6);
    b.ay = -(((b.ka >> 6) * (b.uy >> 2)) >> 6);
    b.bx = -(((b.kb >> 6) * (b.uy >> 2)) >> 6);
    b.by = ((b.kb >> 6) * (b.ux >> 2)) >> 6;
    b.iv = tdiv(95800000, b.ra); // cells to an LED, Q14
    b.lim = 128 + tdiv(32768, b.ra);
    const R = b.ra + 256;
    b.x0 = clip(Math.min(b.x - R, b.nx - 300) >> 8, 0, W);
    b.x1 = clip((Math.max(b.x + R, b.nx + 300) >> 8) + 1, 0, W);
    // its shadow, down and to the right, and the ring its own light reaches
    b.sx = b.x + 500 + (b.ra >> 3);
    b.sy = b.y + 760 + (b.ra >> 3);
    b.sr = (b.rb >> 4) + 44;
    b.si = tdiv(1 << 26, b.sr * b.sr);
    b.gr = tdiv(b.rb * 3, 32) + 60;
    b.gi = tdiv(1 << 26, b.gr * b.gr);
    spans(b);
  }
  // the wall every fourth LED: its colour, the shadow each balloon throws on it, and what shines out of
  // each balloon
  for (let i = 0; i < GW * GH; i++) for (let c = 0; c < 3; c++) WF[i * 3 + c] = wc[c] * WL[i] * 2;
  for (let j = 0; j < n; j++) {
    const b = B[j];
    if (b.off) continue;
    const K = SKIN[b.c], g = b.sr >> 6;
    for (let y = Math.max(0, (b.sy >> 10) - g - 1), z = Math.min(GH, (b.sy >> 10) + g + 2); y < z; y++) {
      const dy = (y * 1024 + 128 - b.sy) >> 4, h = b.sr * b.sr - dy * dy;
      if (h <= 0) continue;
      for (let x = Math.max(0, (b.sx >> 10) - g - 1), v = Math.min(GW, (b.sx >> 10) + g + 2); x < v; x++) {
        const dx = (x * 1024 + 128 - b.sx) >> 4, e = h - dx * dx;
        if (e <= 0) continue;
        const k = (Math.min((((e >> 6) * b.si) >> 14) * 3, 100) * front) >> 8;
        for (let c = 0; c < 3; c++) {
          const q = (y * GW + x) * 3 + c;
          WF[q] -= ((WF[q] >> 7) * k * (290 - K[c])) >> 8;
        }
      }
    }
  }
  for (let j = 0; j < n; j++) {
    const b = B[j];
    if (b.off || !b.lit) continue;
    const K = SKIN[b.c], g = b.gr >> 6;
    for (let y = Math.max(0, (b.y >> 10) - g - 1), z = Math.min(GH, (b.y >> 10) + g + 2); y < z; y++) {
      const dy = (y * 1024 + 128 - b.y) >> 4, h = b.gr * b.gr - dy * dy;
      if (h <= 0) continue;
      for (let x = Math.max(0, (b.x >> 10) - g - 1), v = Math.min(GW, (b.x >> 10) + g + 2); x < v; x++) {
        const dx = (x * 1024 + 128 - b.x) >> 4, e = h - dx * dx;
        if (e <= 0) continue;
        const k = ((((e >> 6) * b.gi) >> 14) * b.lit) >> 6;
        for (let c = 0; c < 3; c++) WF[(y * GW + x) * 3 + c] += K[c] * k;
      }
    }
  }
  for (let i = 0; i < GW * GH * 3; i++) WF[i] = Math.min(WF[i], 65280) >> 4; // Q4
  UP.fill(-1);
  for (let y = 0; y < H; y++) {
    const yc = y * 256 + 128;
    // whose each LED is: the balloon whose middle is nearest, by its own size
    OW.fill(-1);
    QB.fill(1 << 20);
    for (let j = 0; j < n; j++) {
      const b = B[j];
      if (y < b.r0 || y > b.r1) continue;
      const s = b.S[y], e = iabs(b.E[y]);
      let A = b.A + y * ((b.ay >> 6) * 64) + s * b.ax, C = b.C + y * ((b.by >> 6) * 64) + s * b.bx;
      for (let x = s; x < e; x++, A += b.ax, C += b.bx) {
        const m = ((C >> 9) & 0x3f80) + (A >> 16), r2 = RM[m];
        if (b.E[y] < 0 && (r2 >= b.lim || (b.off && !(PM[m] & 4)))) continue;
        const q = (r2 - 128) * b.rr;
        if (q < QB[x]) {
          QB[x] = q;
          OW[x] = j;
          MI[x] = m;
        }
      }
    }
    // where the wall still shows
    let x0 = W, x1 = 0;
    const gy = (y >> 2) * GW * 3, fy = y & 3;
    for (let x = 0; x < W; x++) {
      const o = OW[x];
      const al = o < 0 ? 0 : clip(128 + (((128 - RM[MI[x]]) * B[o].ra) >> 8), 0, 256);
      AL[x] = al;
      if (al === 256) continue;
      const q = gy + (x >> 2) * 3, fx = x & 3;
      for (let c = 0; c < 3; c++) {
        const u = WF[q + c] * (4 - fy) + WF[q + c + GW * 3] * fy, v = WF[q + c + 3] * (4 - fy) + WF[q + c + 3 + GW * 3] * fy;
        (c ? (c > 1 ? B3 : G3) : R3)[x] = (u * 4 + (v - u) * fx) >> 8;
      }
      if (x < x0) x0 = x;
      x1 = x + 1;
    }
    if (s.ft) {
      // the puff of a burst, running outward over the wall
      const R = (s.fr >> 5) + (24 - s.ft) * 6, dy = (yc - s.fy) >> 5, R2 = R * R;
      const h = dy * dy;
      for (let x = x0; x < x1; x++) {
        const dx = (x * 256 + 128 - s.fx) >> 5, d2 = dx * dx + h;
        if (AL[x] === 256 || d2 >= R2) continue;
        const k = tdiv(d2 * 40, R2), e = (((k * k) >> 4) * s.ft) >> 4;
        R3[x] = Math.min(R3[x] + e, 255);
        G3[x] = Math.min(G3[x] + e, 255);
        B3[x] = Math.min(B3[x] + e, 255);
      }
    }
    // the hose: a white tube, lit from the left, and the colour that runs in it
    {
      const hx = hoseX(s, yc), sl = iabs(hoseX(s, yc + 128) - hoseX(s, yc - 128)); // x a row, Q8
      const hw = HW[(sl * sl) >> 12], hr = HR[(sl * sl) >> 12];
      let cr = 255, cg = 246, cb = 232;
      for (const d of D) {
        const e = 1100 - iabs(yc - d.y);
        if (!d.on || e <= 0) continue;
        const K = SKIN[d.c], k = e > 640 ? 256 : (e * 102) >> 8; // the ends thin out
        cr += ((K[3] - cr) * k) >> 8;
        cg += ((K[4] - cg) * k) >> 8;
        cb += ((K[5] - cb) * k) >> 8;
      }
      const a = clip((hx - hw) >> 8, 0, W), z = clip(((hx + hw) >> 8) + 1, 0, W);
      for (let x = a; x < z; x++) {
        const t = ((x * 256 + 128 - hx) * hr) >> 12;
        if (t <= -64 || t >= 64 || AL[x] === 256) continue;
        const e = iabs(t + 14), lv = ((250 - ((e * e) >> 5)) * (256 - ((back * 170) >> 8))) >> 8;
        R3[x] = (cr * lv) >> 8;
        G3[x] = (cg * lv) >> 8;
        B3[x] = (cb * lv) >> 8;
      }
    }
    for (let x = 0; x < W; x++) {
      const o = OW[x], al = AL[x];
      let r = R3[x], g = G3[x], bl = B3[x];
      if (o >= 0) {
        const b = B[o], m = MI[x];
        const u = ((x * 256 + 128 - b.x) * b.iv) >> 22, v = ((yc - b.y) * b.iv) >> 22;
        const i = clip(v + 32, 0, 63) * 64 + clip(u + 32, 0, 63);
        let l = b.BT[RM[m] >> 2] + ((LF[i] * front) >> 8) + ((GL[i] * 5) >> 3);
        // a crease where it leans on another
        if ((x > 0 && OW[x - 1] >= 0 && OW[x - 1] !== o) || (UP[x] >= 0 && UP[x] !== o)) l = (l * 5) >> 3;
        const c = b.RP[((PM[m] >> b.pr) & 1) * 64 + (l > 63 ? 63 : l)];
        if (al === 256) {
          r = c >> 16;
          g = (c >> 8) & 255;
          bl = c & 255;
        } else {
          r += (((c >> 16) - r) * al) >> 8;
          g += ((((c >> 8) & 255) - g) * al) >> 8;
          bl += (((c & 255) - bl) * al) >> 8;
        }
      }
      display.setPixel(x, y, r, g, bl);
    }
    UP.set(OW);
  }
}
