// ===== Patternflow pattern =====
// Title:   Regatta
// Family:  regatta
// Idea:    Seen from straight above, a fleet of dinghies beats up a teal course against a wind that swings left and right, each boat tacking on its own reading of the shifts and the polar curve of its hull, rounds the orange windward mark, flies a red, yellow or magenta spinnaker down the run and round the gate to start again, while dark puffs drift down the sea and speed up and heel every boat they cross.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 352; the oscillating-shift beat of dinghy racing (lifts, headers and tacking on the laylines) and the polar speed curve of a sailing hull
// Round:   352
// ===============================
// @matrix 64x128
// @knobs Fleet=-5..6, Shift=0..4, Puffs=-1..1, Course=0..1
//
// Knob 1: Fleet. Boats.
// Knob 2: Shift. Wind.
// Knob 3: Puffs. Puffs.
// Knob 4: Course. Marks.

const W = 64;
const H = 128;
const NB = 14;
const STEP_US = 16666;
const PRIME = 3000;
const PEAK = 7000;

const SIN = new Int16Array(2048);
{
  for (let i = 0; i <= 512; i++) {
    const x = (i * 51472) >> 9;
    const x2 = (x * (x >> 4)) >> 11;
    let t = 32768;
    t = 32768 - Math.floor((x2 * (t >> 3)) / (72 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (42 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (20 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (6 * 4096));
    let v = (x * t) >> 16;
    if (i === 512) v = 16384;
    SIN[i] = v;
    SIN[1024 - i] = v;
    SIN[1024 + i] = -v;
    if (i > 0) SIN[2048 - i] = -v;
  }
}
const cosq = (a) => SIN[(a + 512) & 2047];
const wrap = (a) => ((a + 1024) & 2047) - 1024;

const isqrt = (n) => {
  let res = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// angle of a ratio in 2048ths of a turn, for 0..1 in 1024 steps
const ATAN = new Uint16Array(1025);
{
  let a = 0;
  for (let r = 0; r <= 1024; r++) {
    while (a < 256 && SIN[a] * 1024 < r * SIN[a + 512]) a++;
    let best = a;
    if (a > 0) {
      const hi = SIN[a] * 1024 - r * SIN[a + 512];
      const lo = r * SIN[a - 1 + 512] - SIN[a - 1] * 1024;
      if (lo < hi) best = a - 1;
    }
    ATAN[r] = best;
  }
}
// bearing of the vector (x up, y right), clockwise from up
function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATAN[((ay << 10) / ax) | 0];
  else a = 512 - ATAN[((ax << 10) / ay) | 0];
  if (x < 0) a = 1024 - a;
  if (y < 0) a = 2048 - a;
  return a & 2047;
}

function curve(out, step, xs, ys) {
  let k = 0;
  for (let i = 0; i < out.length; i++) {
    const a = i * step;
    while (k < xs.length - 2 && a > xs[k + 1]) k++;
    out[i] = ys[k] + ((((ys[k + 1] - ys[k]) * (a - xs[k])) / (xs[k + 1] - xs[k])) | 0);
  }
}
// speed of a hull by its angle to the true wind, 0..1024 in steps of 8 (180 degrees)
const POL = new Uint8Array(129);
curve(POL, 8, [0, 114, 171, 216, 239, 296, 398, 512, 597, 683, 768, 853, 939, 1024], [10, 24, 70, 128, 150, 185, 215, 240, 255, 250, 230, 200, 172, 160]);
// how far the boom stands out by the same angle
const SAIL = new Int16Array(129);
curve(SAIL, 8, [0, 200, 250, 340, 512, 700, 853, 1024], [130, 140, 170, 230, 320, 400, 460, 480]);

// the shapes, in 1/256 LED
const HW = [140, 270, 333, 371, 397, 397, 389, 371, 346, 307, 261, 218, 166, 115, 77, 38];
const KW = [51, 179, 307, 435, 563, 691, 819, 922, 998, 1050, 1075, 1075, 1075, 1050, 966, 640];
const BELLY = new Int16Array(17);
for (let i = 0; i <= 16; i++) BELLY[i] = 128 + (i <= 7 ? ((560 * i) / 7) | 0 : ((560 * (16 - i)) / 9) | 0);
const KC = [[255, 34, 40], [255, 206, 24], [240, 24, 196]];

// the sea
const mkRipple = (waves) => {
  const T = new Uint8Array(64 * 128);
  for (let x = 0; x < 64; x++)
    for (let y = 0; y < 128; y++) {
      let s = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k];
        s += (SIN[(w[0] * 32 * x + w[1] * 16 * y + w[2]) & 2047] * w[3]) >> 4;
      }
      let v = 128 + ((s * 8) >> 10);
      T[x * 128 + y] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  return T;
};
const TA = mkRipple([[1, 13, 0, 5], [2, 22, 500, 4], [-3, 17, 900, 4], [5, 8, 1300, 3], [-6, 5, 200, 3], [0, 30, 1700, 2]]);
const TB = mkRipple([[2, 10, 300, 5], [-1, 19, 1100, 4], [4, 26, 1700, 3], [-5, 12, 600, 4], [3, 6, 1400, 3], [1, 34, 100, 2]]);

// sea colour by puff depth (16) and ripple (32)
const SEA = new Uint8Array(16 * 32 * 3);
{
  for (let p = 0; p < 16; p++)
    for (let r = 0; r < 32; r++) {
      const s = r * 8 + 4;
      const t = p * 17;
      const cr = (16 * s) >> 8, cg = 38 + ((80 * s) >> 8), cb = 52 + ((66 * s) >> 8);
      const pr = (10 * s) >> 8, pg = 12 + ((18 * s) >> 8), pb = 34 + ((40 * s) >> 8);
      let R = cr + (((pr - cr) * t) >> 8);
      let G = cg + (((pg - cg) * t) >> 8);
      let B = cb + (((pb - cb) * t) >> 8);
      if (s > 150) {
        const e = ((s - 150) * t) >> 7;
        R += e >> 1;
        G += e;
        B += e;
      }
      const o = (p * 32 + r) * 3;
      SEA[o] = R > 255 ? 255 : R;
      SEA[o + 1] = G > 255 ? 255 : G;
      SEA[o + 2] = B > 255 ? 255 : B;
    }
}
// the foam breaks up by a fixed noise
const NZ = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let h = (Math.imul(i, 374761393) + 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  NZ[i] = ((h ^ (h >>> 16)) >>> 0) & 127;
}
// a mark: coverage and a bright core, by squared distance in 1/256 LED / 512
const MC = new Uint8Array(1480);
const MS = new Uint8Array(1480);
for (let i = 0; i < 1480; i++) {
  const d = Math.sqrt(i * 512) / 256;
  let c = ((2.3 - d) * 256 + 128) | 0;
  c = c < 0 ? 0 : c > 256 ? 256 : c;
  const halo = ((3.5 - d) * 40) | 0;
  MC[i] = c > 255 ? 255 : c > halo ? c : halo < 0 ? 0 : halo;
  let sh = ((1.2 - d) * 255) | 0;
  MS[i] = sh < 0 ? 0 : sh > 255 ? 255 : sh;
}
const GAIN = new Uint16Array(257);
for (let i = 0; i <= 256; i++) GAIN[i] = isqrt(i << 8);

// the wind: three swells of direction, in Q4 units a LED
const WX = [144, -192, 272];
const WY = [112, 128, 416];
const WI = [1733239, 2584216, 6015360];
// the puffs: three plane waves
const PX = [288, -384, 160];
const PY = [416, 224, -352];
const QI = [5802121, 699051, 4291891473];
const RI = [838861, 503316];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const i32 = () => new Int32Array(NB);
  return {
    primed: false, acc: 0, tick: 0, fr: 0,
    nb: 8, amp: 96, ui: -1, c256: 15, useM1: false, m1a: 0,
    m0x: 0, m0y: 0, m1x: 0, m1y: 0, g0x: 18432, g1x: 47104, gy: 112640, tx: 0, ty: 0,
    w: [0x2f1a9c40, 0x7be0a113, 0x15d3f6e8], q: [0x41c0d2a7, 0x9a3e7710, 0xe5b1c3d4], r: [0x1234abcd, 0x7654fedc],
    bx: i32(), by: i32(), bth: i32(), bdes: i32(), bsp: i32(), bside: i32(), bleg: i32(), bgate: i32(),
    bk: i32(), bup: i32(), bdn: i32(), bgaze: i32(), bhy: i32(), bturn: i32(), bcol: i32(), brad: i32(), brho: i32(),
    bdelay: i32(), block: i32(), bspin: i32(), bspinT: i32(), balpha: i32(), bheel: i32(), bboost: i32(), bphi: i32(),
    bpuff: i32(), bsa: i32(), bage: i32(), bbias: i32(),
    wake: new Uint8Array(32 * 64), sea: new Uint8Array(W * H * 3), lut: new Uint8Array(193),
    order: new Int32Array(NB), bgr: 0, bgg: 0, bgb: 0,
  };
}

function windDir(st, xq, yq) {
  const w = st.w;
  const a1 = ((xq * WX[0] + yq * WY[0]) >> 14) - (w[0] >>> 21);
  const a2 = ((xq * WX[1] + yq * WY[1]) >> 14) - (w[1] >>> 21);
  const a3 = ((xq * WX[2] + yq * WY[2]) >> 14) - (w[2] >>> 21);
  const s = (SIN[a1 & 2047] * 32 + SIN[a2 & 2047] * 20 + SIN[a3 & 2047] * 12) >> 6;
  return (s * st.amp) >> 14;
}

function puffAt(st, xq, yq) {
  const q = st.q;
  const a1 = ((xq * PX[0] + yq * PY[0]) >> 10) - (q[0] >>> 17);
  const a2 = ((xq * PX[1] + yq * PY[1]) >> 10) - (q[1] >>> 17);
  const a3 = ((xq * PX[2] + yq * PY[2]) >> 10) - (q[2] >>> 17);
  const f = SIN[(a1 >> 4) & 2047] + SIN[(a2 >> 4) & 2047] + SIN[(a3 >> 4) & 2047];
  return st.lut[(f + 49152) >> 9];
}

function buildLut(st, ui) {
  const thr = 150 - ((58 * ui) >> 8);
  const g = GAIN[ui];
  for (let i = 0; i < 193; i++) {
    let t = (((i - thr + 12) * 256) / 24) | 0;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const s = (t * t * (768 - 2 * t)) >> 16;
    const v = (s * g) >> 8;
    st.lut[i] = v > 255 ? 255 : v;
  }
}

function marks(st) {
  const c = st.c256;
  st.m0x = (8192 - 20 * c) << 2;
  st.m0y = (3584 + 10 * c) << 2;
  st.m1x = (8192 + 24 * c) << 2;
  st.m1y = st.m0y;
  st.useM1 = c >= 77;
  const a = (c - 56) * 12;
  st.m1a = a < 0 ? 0 : a > 255 ? 255 : a;
}

// where boat i steers for on leg `leg`, on side s: beside the mark, on the side the turn will not take it
function aim(st, i, leg, s) {
  const rho = st.brho[i];
  if (leg === 0) {
    st.tx = st.m0x - (st.useM1 ? 1 : s) * rho;
    st.ty = st.m0y;
  } else if (leg === 1 && st.useM1) {
    st.tx = st.m1x;
    st.ty = st.m1y - rho;
  } else {
    st.tx = (st.bgate[i] ? st.g1x : st.g0x) - s * rho;
    st.ty = st.gy;
  }
}

function reroll(st, i, x) {
  const r = rnd32();
  const r2 = rnd32();
  const r3 = rnd32();
  st.bgate[i] = (x >> 10) + ((((r >>> 27) - 16) * 13) >> 4) < 32 ? 0 : 1;
  st.bhy[i] = 700 + ((r2 >>> 8) % 1800);
  st.brho[i] = 3686 + ((r2 >>> 20) % 1229);
  st.brad[i] = 38 + (r2 & 31);
  st.bgaze[i] = 3072 + ((r2 >>> 14) & 31) * 760;
  let k = st.bk[i] + (((r3 >>> 4) % 9) - 4);
  k = k < 226 ? 226 : k > 290 ? 290 : k;
  st.bk[i] = k;
  st.bbias[i] = (rnd32() >>> 23) - 256;
  st.bboost[i] = 205 + ((r3 >>> 20) % 100);
  if (r3 >>> 28 === 0) st.bsp[i] = (st.bsp[i] * 5) >> 3;
}

function decide(st, i) {
  const x = st.bx[i];
  const y = st.by[i];
  const th = st.bth[i];
  let s = st.bside[i];
  let leg = st.bleg[i];
  aim(st, i, leg, s);
  const ddx = (st.tx - x) >> 6;
  const ddy = (st.ty - y) >> 6;
  const rr = st.brad[i];
  if (ddx * ddx + ddy * ddy < rr * rr || st.bage[i] > 7200) {
    if (leg === 0) {
      leg = 1;
      st.bspinT[i] = 255;
    } else if (leg === 1 && st.useM1) leg = 2;
    else {
      leg = 0;
      st.bspinT[i] = 0;
    }
    st.bleg[i] = leg;
    st.bage[i] = 0;
    reroll(st, i, x);
    aim(st, i, leg, s);
  }
  const gz = st.bgaze[i];
  const phi = windDir(st, x + ((SIN[th] * gz) >> 14), y - ((cosq(th) * gz) >> 14));
  const beta = atan2q(st.tx - x, y - st.ty);
  // each boat leans to its own side of the course, further out the further it is from the mark, and the more the wind swings
  const dxT = st.tx - x;
  const dyT = y - st.ty;
  let off = ((dxT < 0 ? -dxT : dxT) > (dyT < 0 ? -dyT : dyT) ? (dxT < 0 ? -dxT : dxT) : dyT < 0 ? -dyT : dyT) * 460 >> 10;
  off = off > 24576 ? 24576 : off;
  off = ((((off * st.bbias[i]) >> 8) * st.amp) / 128) | 0;
  const betaV = atan2q(dxT + off, dyT);
  const rel = wrap(beta - phi);
  const twa = rel < 0 ? -rel : rel;
  const up = st.bup[i];
  const dn = st.bdn[i];
  let des;
  if (twa < up || twa > dn) {
    const a = twa < up ? up : dn;
    const hs = phi + s * a;
    const ho = phi - s * a;
    let flip = cosq(ho - betaV) - cosq(hs - betaV) > st.bhy[i] && st.block[i] === 0;
    const sx = SIN[hs & 2047];
    if ((x < 6144 && sx < 0) || (x > 59392 && sx > 0)) flip = true;
    if (flip) {
      s = -s;
      st.block[i] = 120 + ((rnd32() >>> 22) % 150);
    }
    des = phi + s * a;
  } else {
    s = rel >= 0 ? 1 : -1;
    des = beta;
  }
  st.bside[i] = s;
  st.bdes[i] = des & 2047;
  st.bphi[i] = windDir(st, x, y);
  st.bpuff[i] = puffAt(st, x, y);
  st.bage[i] += 6;
  st.block[i] = st.block[i] > 6 ? st.block[i] - 6 : 0;
}

function splat(st, cx, cy, w, d) {
  if (cx < 0 || cx > 31 || cy < 0 || cy > 63) return;
  const v = (d * (w > 128 ? 256 : w << 1)) >> 8;
  const o = cx * 64 + cy;
  if (st.wake[o] < v) st.wake[o] = v;
}

function move(st, i) {
  let th = st.bth[i];
  const d = wrap(st.bdes[i] - th);
  const t = st.bturn[i];
  th = (th + (d > t ? t : d < -t ? -t : d)) & 2047;
  st.bth[i] = th;
  const al = wrap(th - st.bphi[i]);
  const aa = al < 0 ? -al : al;
  const hs = SIN[th];
  const hc = cosq(th);
  let tg = (PEAK * POL[aa >> 3]) >> 8;
  tg = (tg * st.bk[i]) >> 8;
  tg = (tg * (256 + ((st.bpuff[i] * 140) >> 8))) >> 8;
  tg = (tg * st.bboost[i]) >> 8;
  let sp = st.bsp[i];
  sp += tg > sp ? (tg - sp) >> 6 : (tg - sp) >> 4;
  st.bsp[i] = sp;
  const x = st.bx[i] + ((sp * hs) >> 20);
  const y = st.by[i] - ((sp * hc) >> 20);
  st.bx[i] = x;
  st.by[i] = y;
  // trim, heel
  const tb = (al < 0 ? -1 : 1) * SAIL[aa >> 3];
  const dsa = tb - st.bsa[i];
  st.bsa[i] += dsa > 12 ? 12 : dsa < -12 ? -12 : dsa;
  let ht = st.bpuff[i] + (aa < 340 ? 60 : 0);
  ht = ht > 255 ? 255 : ht;
  st.bheel[i] += (ht - st.bheel[i]) >> 4;
  st.bboost[i] += (256 - st.bboost[i]) >> 10;
  // the wake, from the stern
  if (st.balpha[i] > 0) {
    const sx = x - ((hs * 4096) >> 14);
    const sy = y + ((hc * 4096) >> 14);
    const qx = (sx >> 1) - 512;
    const qy = (sy >> 1) - 512;
    const cx = qx >> 10;
    const cy = qy >> 10;
    const fx = (qx >> 2) & 255;
    const fy = (qy >> 2) & 255;
    let dd = sp >> 3;
    dd = dd > 255 ? 255 : dd;
    splat(st, cx, cy, ((256 - fx) * (256 - fy)) >> 8, dd);
    splat(st, cx + 1, cy, (fx * (256 - fy)) >> 8, dd);
    splat(st, cx, cy + 1, ((256 - fx) * fy) >> 8, dd);
    splat(st, cx + 1, cy + 1, (fx * fy) >> 8, dd);
  }
}

function step(st) {
  const t = ++st.tick;
  for (let k = 0; k < 3; k++) {
    st.w[k] = (st.w[k] + WI[k]) >>> 0;
    st.q[k] = (st.q[k] + QI[k]) >>> 0;
  }
  st.r[0] = (st.r[0] + RI[0]) >>> 0;
  st.r[1] = (st.r[1] + RI[1]) >>> 0;
  for (let i = 0; i < NB; i++) {
    if (st.bdelay[i] > 0) st.bdelay[i]--;
    else {
      if ((t + i) % 6 === 0) decide(st, i);
      move(st, i);
    }
    const sp = st.bspin[i];
    const stt = st.bspinT[i];
    if (sp < stt) st.bspin[i] = sp + 2 > stt ? stt : sp + 2;
    else if (sp > stt) st.bspin[i] = sp - 4 < stt ? stt : sp - 4;
    const at = i < st.nb ? 255 : 0;
    const a = st.balpha[i];
    if (a < at) st.balpha[i] = a + 4 > at ? at : a + 4;
    else if (a > at) st.balpha[i] = a - 4 < at ? at : a - 4;
  }
  const c = t & 3;
  for (let cx = c; cx < 32; cx += 4) {
    const o = cx * 64;
    for (let cy = 0; cy < 64; cy++) {
      const w = st.wake[o + cy];
      if (w) st.wake[o + cy] = w - (w > 90 ? (w >> 5) + (w >> 7) : (w >> 6)) - (w < 30 ? 1 : 0);
    }
  }
}

function prime(st) {
  st.primed = true;
  marks(st);
  buildLut(st, st.ui);
  for (let i = 0; i < NB; i++) {
    const r1 = rnd32();
    const r2 = rnd32();
    const r3 = rnd32();
    st.bx[i] = (6 + (r1 % 52)) << 10;
    st.by[i] = (102 + ((r1 >>> 8) % 20)) << 10;
    st.bside[i] = r1 >>> 31 ? 1 : -1;
    st.bdelay[i] = i === 0 ? 0 : r2 % 840;
    st.bk[i] = 232 + ((r2 >>> 12) % 47);
    st.bup[i] = 228 + ((r2 >>> 20) % 40);
    st.brho[i] = 3686 + ((r2 >>> 4) % 1229);
    st.bdn[i] = 842 + (r3 % 69);
    st.bhy[i] = 700 + ((r3 >>> 8) % 1800);
    st.bgaze[i] = 3072 + ((r3 >>> 16) & 31) * 760;
    st.bturn[i] = 5 + ((r3 >>> 22) % 3);
    st.bcol[i] = (r3 >>> 26) % 3;
    st.brad[i] = 38 + ((r1 >>> 20) & 31);
    st.bgate[i] = (r1 >>> 30) & 1;
    st.bleg[i] = 0;
    st.bbias[i] = (rnd32() >>> 23) - 256;
    st.bboost[i] = 256;
    st.balpha[i] = i < st.nb ? 255 : 0;
    const phi = windDir(st, st.bx[i], st.by[i]);
    st.bphi[i] = phi;
    st.bth[i] = (phi + st.bside[i] * st.bup[i]) & 2047;
    st.bdes[i] = st.bth[i];
    st.bsa[i] = st.bside[i] * 170;
  }
  for (let n = 0; n < PRIME; n++) step(st);
  for (let x = 0; x < W; x++) seaColumn(st, x);
}

function seaColumn(st, x) {
  const sea = st.sea;
  const q = st.q;
  const oA = st.r[0] >>> 25, fA = (st.r[0] >>> 17) & 255;
  const oB = st.r[1] >>> 25, fB = (st.r[1] >>> 17) & 255;
  const base = x * 128;
  let a1 = x * PX[0] + ((PX[0] + PY[0]) >> 1) - (q[0] >>> 17);
  let a2 = x * PX[1] + ((PX[1] + PY[1]) >> 1) - (q[1] >>> 17);
  let a3 = x * PX[2] + ((PX[2] + PY[2]) >> 1) - (q[2] >>> 17);
  const lut = st.lut;
  for (let y = 0; y < H; y++) {
    const f = SIN[(a1 >> 4) & 2047] + SIN[(a2 >> 4) & 2047] + SIN[(a3 >> 4) & 2047];
    a1 += PY[0];
    a2 += PY[1];
    a3 += PY[2];
    const pz = lut[(f + 49152) >> 9];
    const ya = (y - oA) & 127;
    const yb = (y - oB) & 127;
    const ta = (TA[base + ya] * (256 - fA) + TA[base + ((ya - 1) & 127)] * fA) >> 8;
    const tb = (TB[base + yb] * (256 - fB) + TB[base + ((yb - 1) & 127)] * fB) >> 8;
    const r = (ta * 5 + tb * 3) >> 3;
    const k = (((pz >> 4) << 5) | (r >> 3)) * 3;
    const o = (base + y) * 3;
    sea[o] = SEA[k];
    sea[o + 1] = SEA[k + 1];
    sea[o + 2] = SEA[k + 2];
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const f = kv[0] < -5 ? -5 : kv[0] > 6 ? 6 : kv[0];
  const sh = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const p = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const c = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.nb = Math.floor(8 + f + 0.5);
  st.amp = Math.floor(sh * 48 + 0.5);
  const ui = Math.floor((p + 1) * 128 + 0.5);
  st.c256 = Math.floor(c * 256 + 0.5);
  marks(st);
  if (st.ui !== ui) {
    st.ui = ui;
    buildLut(st, ui);
  }
  if (!st.primed) prime(st);

  st.acc += Math.round(dt * 1e6);
  while (st.acc >= STEP_US) {
    st.acc -= STEP_US;
    step(st);
  }
  for (let x = 0; x < W; x++) if (((x + st.fr) & 3) === 0) seaColumn(st, x);
  st.fr++;
}

// the sea and the foam at one LED, into st.bgr, bgg, bgb
function under(st, x, y) {
  const o = (x * 128 + y) * 3;
  let r = st.sea[o], g = st.sea[o + 1], b = st.sea[o + 2];
  const w = st.wake[(x >> 1) * 64 + (y >> 1)];
  if (w) {
    let a = (w - 28 - ((NZ[((x & 15) << 4) | (y & 15)] * 3) >> 2)) * 4;
    if (a > 0) {
      a = a > 255 ? 190 : (a * 190) >> 8;
      r += ((222 - r) * a) >> 8;
      g += ((240 - g) * a) >> 8;
      b += ((248 - b) * a) >> 8;
    }
  }
  st.bgr = r;
  st.bgg = g;
  st.bgb = b;
}

function drawBoat(display, st, i) {
  const al = st.balpha[i];
  if (al === 0) return;
  const x0 = st.bx[i] >> 2;
  const y0 = st.by[i] >> 2;
  const th = st.bth[i];
  const fx = SIN[th], fy = -cosq(th), rx = cosq(th), ry = SIN[th];
  const sa = st.bsa[i];
  const sgn = sa < 0 ? -1 : 1;
  const asa = sa < 0 ? -sa : sa;
  const al2 = wrap(th - st.bphi[i]);
  const aa = al2 < 0 ? -al2 : al2;

  // the spinnaker
  const h = st.bspin[i];
  if (h > 12) {
    const Lk = (2048 * h) >> 8;
    const inv = ((16 << 16) / Lk) | 0;
    const U0 = 384;
    let sk = ((880 - aa) * 5) >> 2;
    sk = sk < 0 ? 0 : sk > 640 ? 640 : sk;
    const cu = U0 + (Lk >> 1);
    const kx = x0 + ((cu * fx) >> 14);
    const ky = y0 + ((cu * fy) >> 14);
    const col = KC[st.bcol[i]];
    const R = 1500;
    const xa = Math.max(0, (kx - R) >> 8), xb = Math.min(W - 1, (kx + R) >> 8);
    const ya = Math.max(0, (ky - R) >> 8), yb = Math.min(H - 1, (ky + R) >> 8);
    for (let px = xa; px <= xb; px++) {
      const dx = (px << 8) + 128 - x0;
      for (let py = ya; py <= yb; py++) {
        const dy = (py << 8) + 128 - y0;
        const u = (dx * fx + dy * fy) >> 14;
        if (u < U0 - 64 || u > U0 + Lk + 64) continue;
        const v = (dx * rx + dy * ry) >> 14;
        let idx = ((u - U0) * inv) >> 16;
        idx = idx < 0 ? 0 : idx > 15 ? 15 : idx;
        const hw = (KW[idx] * h) >> 8;
        const vc = -sgn * ((sk * idx) >> 4);
        const dv = v - vc;
        let cov = hw - (dv < 0 ? -dv : dv) + 128;
        if (cov <= 0) continue;
        cov = cov > 256 ? 256 : cov;
        const a = (cov * al) >> 8;
        under(st, px, py);
        // a lighter band down the middle
        const lite = (dv < 0 ? -dv : dv) * 3 < hw ? 64 : 0;
        const cr = col[0] + (((255 - col[0]) * lite) >> 8), cg = col[1] + (((255 - col[1]) * lite) >> 8), cb = col[2] + (((255 - col[2]) * lite) >> 8);
        display.setPixel(px, py, st.bgr + (((cr - st.bgr) * a) >> 8), st.bgg + (((cg - st.bgg) * a) >> 8), st.bgb + (((cb - st.bgb) * a) >> 8));
      }
    }
  }

  // the hull and the mainsail
  const sinB = SIN[asa & 2047], cosB = cosq(asa);
  const hscale = 256 - ((st.bheel[i] * 80) >> 8);
  const R = 1434;
  const xa = Math.max(0, (x0 - R) >> 8), xb = Math.min(W - 1, (x0 + R) >> 8);
  const ya = Math.max(0, (y0 - R) >> 8), yb = Math.min(H - 1, (y0 + R) >> 8);
  for (let px = xa; px <= xb; px++) {
    const dx = (px << 8) + 128 - x0;
    for (let py = ya; py <= yb; py++) {
      const dy = (py << 8) + 128 - y0;
      const u = (dx * fx + dy * fy) >> 14;
      const v = (dx * rx + dy * ry) >> 14;
      let covH = 0;
      if (u > -960 && u < 960) {
        const hw = (HW[(u + 960) >> 7] * hscale) >> 8;
        covH = hw - (v < 0 ? -v : v) + 128;
        covH = covH < 0 ? 0 : covH > 256 ? 256 : covH;
      }
      let covS = 0;
      const pu = u - 230;
      const pv = v * sgn;
      const tau = (pu * -cosB + pv * sinB) >> 14;
      if (tau > -128 && tau < 1203) {
        const o = (pu * sinB + pv * cosB) >> 14;
        let ti = (tau * 975) >> 16;
        ti = ti < 0 ? 0 : ti > 16 ? 16 : ti;
        const hi = BELLY[ti];
        const d = (o + 128 < hi - o ? o + 128 : hi - o) + 128;
        covS = d < 0 ? 0 : d > 256 ? 256 : d;
      }
      let covD = 0;
      if (u > -960 && u < 960) {
        const vd = v - sgn * 358;
        covD = HW[(u + 960) >> 7] - (vd < 0 ? -vd : vd) + 128;
        covD = covD < 0 ? 0 : covD > 256 ? 256 : covD;
      }
      if (covH <= 0 && covS <= 0 && covD <= 0) continue;
      under(st, px, py);
      let r = st.bgr, g = st.bgg, b = st.bgb;
      if (covD > 0) {
        const k = 256 - ((((covD * 115) >> 8) * al) >> 8);
        r = (r * k) >> 8;
        g = (g * k) >> 8;
        b = (b * k) >> 8;
      }
      if (covS > 0) {
        const a = (covS * al) >> 8;
        r += ((208 - r) * a) >> 8;
        g += ((234 - g) * a) >> 8;
        b += ((248 - b) * a) >> 8;
      }
      if (covH > 0) {
        const a = (covH * al) >> 8;
        r += ((250 - r) * a) >> 8;
        g += ((252 - g) * a) >> 8;
        b += ((255 - b) * a) >> 8;
      }
      display.setPixel(px, py, r, g, b);
    }
  }
}

function drawMark(display, st, mx, my, al) {
  const x0 = mx >> 2, y0 = my >> 2;
  const xa = Math.max(0, (x0 - 1024) >> 8), xb = Math.min(W - 1, (x0 + 1024) >> 8);
  const ya = Math.max(0, (y0 - 1024) >> 8), yb = Math.min(H - 1, (y0 + 1024) >> 8);
  for (let px = xa; px <= xb; px++) {
    const dx = (px << 8) + 128 - x0;
    for (let py = ya; py <= yb; py++) {
      const dy = (py << 8) + 128 - y0;
      const k = (dx * dx + dy * dy) >> 9;
      if (k >= 1480) continue;
      const c = (MC[k] * al) >> 8;
      if (c === 0) continue;
      const s = MS[k];
      under(st, px, py);
      const r = 255, g = 112 + (((222 - 112) * s) >> 8), b = 10 + (((70 - 10) * s) >> 8);
      display.setPixel(px, py, st.bgr + (((r - st.bgr) * c) >> 8), st.bgg + (((g - st.bgg) * c) >> 8), st.bgb + (((b - st.bgb) * c) >> 8));
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const sea = st.sea;
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const o = (x * 128 + y) * 3;
      display.setPixel(x, y, sea[o], sea[o + 1], sea[o + 2]);
    }
  // foam
  for (let cx = 0; cx < 32; cx++)
    for (let cy = 0; cy < 64; cy++) {
      if (st.wake[cx * 64 + cy] === 0) continue;
      for (let dx = 0; dx < 2; dx++)
        for (let dy = 0; dy < 2; dy++) {
          const x = cx * 2 + dx, y = cy * 2 + dy;
          under(st, x, y);
          display.setPixel(x, y, st.bgr, st.bgg, st.bgb);
        }
    }
  drawMark(display, st, st.m0x, st.m0y, 255);
  if (st.m1a > 0) drawMark(display, st, st.m1x, st.m1y, st.m1a);
  drawMark(display, st, st.g0x, st.gy, 255);
  drawMark(display, st, st.g1x, st.gy, 255);
  const order = st.order;
  for (let i = 0; i < NB; i++) {
    let j = i;
    while (j > 0 && st.by[order[j - 1]] > st.by[i]) {
      order[j] = order[j - 1];
      j--;
    }
    order[j] = i;
  }
  for (let n = 0; n < NB; n++) drawBoat(display, st, order[n]);
}
