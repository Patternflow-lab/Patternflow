// ===== Patternflow pattern =====
// Title:   Green Room
// Family:  ocean
// Idea:    Inside the barrel of a breaking wave looking out, a tall arch of daylight at the end of a tunnel of glass-green water, where the thin lip glows yellow overhead and the floor is deep teal, and now and then the tube squeezes shut and spits a gust of mist out of its mouth.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the tunnel map of a tube seen from inside, one polar table for the panel and a mouth radius for every angle; light through water by thickness (Beer-Lambert); the drawing original, pattern round 375
// Round:   375
// ===============================
// @matrix 64x128
// @knobs Hollow=-1..1, Lip=0..4, Chop=-1..1, Tint=0..1
//
// Knob 1: Hollow. How steep the wave is. At -1 a mellow roller: a wide low mouth full of sky, short walls. At 0, the opening, a tall arch. At 1 a deep, narrow tube whose far end is a small bright slot.
// Knob 2: Lip. How heavy the lip is. At 0 a sheer glassy curtain that glows; at 2, the opening, a lip that hangs across the top left of the mouth; at 4 a thick lip that fills it and throws foam.
// Knob 3: Chop. How rough the water is. At -1 glass, long clean streaks run down the walls; at 0, the opening, wind lines; at 1 the walls break into blown chop and spray.
// Knob 4: Tint. The colour of the day. At 0 low gold sun and green-black water; at 0.06, the opening, still low; at 1 a white noon and the water turns turquoise.

const W = 64;
const H = 128;
const STEP_US = 8000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the centre the tunnel runs to, in half LEDs from the panel's top left corner
const VXH = 64;
const VYH = 112;

const TH = new Uint16Array(W * H); // angle of every LED round the centre, 4096 to a turn, 0 to the right, 1024 up
const IR = new Uint16Array(W * H); // 262144 over the LED's distance from the centre in eighths of an LED

const S0 = new Int32Array(129); // mouth radius by angle for the mellow wave, eighths of an LED
const S1 = new Int32Array(129); // and for the hollow one
const LIPB = new Uint8Array(129); // where the lip hangs over the mouth
const RMQ = new Int32Array(129); // the mouth radius this frame
const THP = new Int32Array(129); // wall thickness by angle this frame, 0 thin to 255 thick
const LGT = new Int32Array(129); // light let through by angle this frame
const COSA = new Int32Array(129);
const FLR = new Uint8Array(129); // where the floor is, 0..255
const SINA = new Int32Array(129);

const NZ1 = new Uint8Array(256); // smooth noise round a circle
const STK = new Uint8Array(256); // streaks round a circle: mostly dark, thin bright lines
const TEXF = new Uint8Array(4096); // 64 by 64 tile, fine
const TEXC = new Uint8Array(4096); // the same blurred
const GLT = new Uint8Array(1024); // glare by squared distance
const EXPT = new Uint8Array(256); // light left after this much water
const PATHW = new Uint16Array(256); // the glitter path by squared distance over 32 half LEDs
const FLT = new Uint16Array(1024); // the spit's flash by squared distance

const PW = new Uint8Array(256 * 3); // wall palette
const PS = new Uint8Array(256 * 3); // sky palette, horizon at 255
const PE = new Uint8Array(256 * 3); // sea palette
const FB = new Uint8Array(W * H * 3);

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// atan for t in Q12 (0 to 4096), in 4096ths of a turn, within 0.2 degrees
function atanq(t) {
  const u = (2097152 + 178 * (4096 - t)) >> 4;
  return (t * u) >> 20;
}

// angle of (xv, yv), y up, in 4096ths of a turn
function iang(yv, xv) {
  const ax = xv < 0 ? -xv : xv;
  const ay = yv < 0 ? -yv : yv;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = atanq(Math.floor((ay * 4096) / ax));
  else a = 1024 - atanq(Math.floor((ax * 4096) / ay));
  if (xv < 0) a = 2048 - a;
  if (yv < 0) a = 4096 - a;
  return a & 4095;
}

// a soft bump of width w round angle c, 0 to 256
function gb(a, c, w) {
  let d = (a - c) & 4095;
  if (d > 2048) d -= 4096;
  return Math.floor((256 * w * w) / (w * w + d * d));
}

function ell(hw, hh, c, sn) {
  const cc = (hh * c) >> 6;
  const ss = (hw * sn) >> 6;
  const den = isqrt(cc * cc + ss * ss);
  return Math.floor((hw * hh * 2048) / den);
}

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);

function stops(tbl, st) {
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (s < st.length - 2 && i > st[s + 1][0]) s++;
    const a = st[s], b = st[s + 1];
    const span = b[0] - a[0];
    const t = span > 0 ? Math.floor(((i - a[0]) * 256) / span) : 0;
    tbl[i * 3] = lerp(a[1], b[1], t);
    tbl[i * 3 + 1] = lerp(a[2], b[2], t);
    tbl[i * 3 + 2] = lerp(a[3], b[3], t);
  }
}

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = 2 * x + 1 - VXH;
      const dy = 2 * y + 1 - VYH;
      const i = y * W + x;
      TH[i] = iang(-dy, dx);
      const rq = isqrt(16 * (dx * dx + dy * dy));
      IR[i] = rq < 5 ? 65535 : Math.min(65535, Math.floor(262144 / rq));
    }
  }
  for (let i = 0; i <= 128; i++) {
    const a = (i * 32) & 4095;
    const c = SIN[((a >> 2) + 256) & 1023];
    const sn = SIN[(a >> 2) & 1023];
    COSA[i] = c;
    SINA[i] = sn;
    let m = ell(34, 32, c, sn);
    m = (m * (256 - ((56 * gb(a, 3072, 700)) >> 8))) >> 8;
    m = (m * (256 + ((30 * gb(a, 0, 600)) >> 8))) >> 8;
    S0[i] = m;
    m = ell(17, 54, c, sn);
    m = (m * (256 - ((70 * gb(a, 3072, 700)) >> 8))) >> 8;
    m = (m * (256 + ((36 * gb(a, 0, 600)) >> 8))) >> 8;
    S1[i] = m;
    LIPB[i] = Math.min(255, gb(a, 1700, 760));
    FLR[i] = Math.min(255, gb(a, 3072, 760));
  }
  for (let i = 0; i < 256; i++) NZ1[i] = rnd() & 255;
  for (let i = 0; i < 256; i++) {
    const v = (NZ1[(i + 255) & 255] + 2 * NZ1[i] + NZ1[(i + 1) & 255]) >> 2;
    STK[i] = v < 150 ? 0 : Math.min(255, (v - 150) * 3);
  }
  for (let p = 0; p < 2; p++) {
    const t = new Uint8Array(256);
    for (let i = 0; i < 256; i++) t[i] = (NZ1[(i + 255) & 255] + 2 * NZ1[i] + NZ1[(i + 1) & 255]) >> 2;
    for (let i = 0; i < 256; i++) NZ1[i] = t[i];
  }
  // a tile of noise: coarse blobs and fine speckle
  for (let i = 0; i < 4096; i++) TEXF[i] = rnd() & 255;
  for (let p = 0; p < 2; p++) {
    const t = new Uint8Array(4096);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) s += TEXF[((y + dy) & 63) * 64 + ((x + dx) & 63)];
        t[y * 64 + x] = Math.floor(s / 9);
      }
    for (let i = 0; i < 4096; i++) TEXF[i] = t[i];
  }
  for (let i = 0; i < 4096; i++) {
    const v = 128 + (TEXF[i] - 128) * 4;
    TEXF[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  for (let p = 0; p < 2; p++) {
    const src = p === 0 ? TEXF : TEXC;
    const t = new Uint8Array(4096);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) s += src[((y + dy) & 63) * 64 + ((x + dx) & 63)];
        t[y * 64 + x] = Math.floor(s / 9);
      }
    for (let i = 0; i < 4096; i++) TEXC[i] = t[i];
  }
  for (let i = 0; i < 1024; i++) {
    const r2 = i * 16;
    const halo = Math.floor((255 * 700) / (700 + r2));
    const k = Math.floor((255 * 30) / (30 + r2));
    const g = ((halo * 170) >> 8) + ((k * k) >> 8);
    GLT[i] = g > 255 ? 255 : g;
  }
  for (let i = 0; i < 256; i++) PATHW[i] = Math.floor(256 / (1 + i));
  for (let i = 0; i < 1024; i++) FLT[i] = Math.floor(65536 / (256 + i * 3));
  for (let i = 0; i < 256; i++) EXPT[i] = Math.floor((255 * 256) / (256 + i * 2 + ((i * i) >> 7)));
}


const NP = 64; // droplets in the tube
const PAn = new Int32Array(NP); // angle, 4096 to a turn
const PZn = new Int32Array(NP); // depth, Q12, 4096 at the mouth, small near the glass
const PVn = new Int32Array(NP); // speed, Q12 a second
const PRn = new Int32Array(NP); // how far out from the axis, Q8 of the wall
const PBn = new Int32Array(NP); // brightness 0..255, 0 is off
const PKn = new Int32Array(NP); // 0 droplet, 1 spit

function hsh(k, id, seed) {
  let h = Math.imul(k ^ Math.imul(id + 1, 0x9e3779b1) ^ seed, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  return h & 255;
}

// a value 0..255 that wanders: a new target every seg milliseconds, eased between
function wander(tms, id, seg, seed) {
  const k = Math.floor(tms / seg);
  const f = Math.floor(((tms - k * seg) * 256) / seg);
  const a = hsh(k, id, seed), b = hsh(k + 1, id, seed);
  const sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

function spawn(st, i, burst) {
  PAn[i] = rnd() & 4095;
  if (burst) {
    PZn[i] = 4000 - (rnd() % 80);
    PVn[i] = 7000 + (rnd() % 6000);
    PRn[i] = 10 + (rnd() % 90);
    PBn[i] = 150 + (rnd() % 105);
    PKn[i] = 1;
  } else {
    PZn[i] = 700 + (rnd() % 3400);
    PVn[i] = 600 + (rnd() % 900);
    PRn[i] = 30 + (rnd() % 200);
    PBn[i] = 90 + (rnd() % 150);
    PKn[i] = 0;
  }
}

function newState() {
  return {
    built: false,
    tus: 0, tms: 0, tr: 0, acc: 0,
    fl: 0, hs: 0,
    hollow: 128, lip: 128, chop: 128, sun: 15,
    pal: -1, fr: 0, primed: false,
    ev: 0, evc: 9000, evd: 1, amp: 0, closeout: 0, la: 0, lk: 0, pinch: 0, flash: 0, wo: 0,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.hs = rnd() & 0xffff;
  for (let i = 0; i < NP; i++) spawn(st, i, 0);
  st.built = true;
  // start part way through a section so the first frame is a living one
  st.tms = 20000 + (rnd() % 20000);
  for (let i = 0; i < 400; i++) step(st);
}

// one 8 ms step: the droplets, and the section that squeezes the tube shut now and then
function step(st) {
  for (let i = 0; i < NP; i++) {
    if (PBn[i] === 0) {
      continue;
    }
    PZn[i] -= (PVn[i] * 131) >> 14;
    if (PZn[i] < 300) {
      if (PKn[i] === 1) PBn[i] = 0;
      else {
        spawn(st, i, 0);
        PZn[i] = 4000 - (rnd() % 400);
      }
    }
  }
  st.evc -= 8;
  if (st.flash > 0) st.flash -= 3;
  if (st.wo > 0) st.wo -= 2;
  if (st.ev === 0) {
    st.pinch = 0;
    if (st.evc <= 0) {
      st.ev = 1;
      st.evd = 3400 + (rnd() % 2200);
      st.evc = st.evd;
      st.amp = 120 + (rnd() % 120);
      st.closeout = rnd() % 5 === 0 ? 1 : 0;
      if (st.closeout) st.amp = 236;
      st.la = rnd() & 4095;
      st.lk = 90 + (rnd() % 166);
    }
  } else if (st.ev === 1) {
    const f = 256 - Math.floor(((st.evc < 0 ? 0 : st.evc) * 256) / st.evd);
    const e = (f * f * (768 - 2 * f)) >> 16;
    st.pinch = (st.amp * e) >> 8;
    if (st.evc <= 0) {
      st.ev = 2;
      st.evc = st.closeout ? 1400 : 600;
      if (st.closeout) st.wo = 255;
      else st.flash = 255;
      let n = 0;
      for (let i = 0; i < NP && n < 40; i++) {
        if (PBn[i] === 0 || PKn[i] === 0) {
          spawn(st, i, 1);
          n++;
        }
      }
    }
  } else if (st.ev === 2) {
    st.pinch = st.amp;
    if (st.evc <= 0) {
      st.ev = 3;
      st.evd = st.closeout ? 3200 : 5200;
      st.evc = st.evd;
    }
  } else {
    const f = Math.floor(((st.evc < 0 ? 0 : st.evc) * 256) / st.evd);
    const e = (f * f * (768 - 2 * f)) >> 16;
    st.pinch = (st.amp * e) >> 8;
    if (st.evc <= 0) {
      st.ev = 0;
      st.pinch = 0;
      st.evc = 36000 + (rnd() % 70000);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.hollow = Math.floor((k1 + 1) * 128);
  st.lip = Math.floor(k2 * 64);
  st.chop = Math.floor((k3 + 1) * 128);
  st.sun = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tus = (st.tus + us) >>> 0;
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const spd = 28 + ((wander(st.tms, 8, 13000, st.hs) * 26) >> 8);
  st.fl = (st.fl + Math.imul(us, spd)) >>> 0;
  st.fr = st.fr === 2 ? 0 : st.fr + 1;
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;

  if (st.pal !== st.sun) {
    st.pal = st.sun;
    const hi = st.sun;
    const wl = [[0, 6, 22, 30], [40, 6, 44, 56], [85, 6, 92, 88], [125, 18, 142, 98], [160, 80, 188, 88], [195, 180, 214, 94], [225, 244, 232, 130], [245, 255, 246, 186], [255, 255, 252, 232]];
    const wh = [[0, 6, 24, 36], [40, 6, 52, 70], [85, 8, 104, 108], [125, 24, 162, 128], [160, 94, 208, 154], [195, 184, 234, 174], [225, 238, 248, 206], [245, 250, 255, 232], [255, 255, 255, 246]];
    const a = new Uint8Array(768), b = new Uint8Array(768);
    stops(a, wl);
    stops(b, wh);
    for (let i = 0; i < 768; i++) PW[i] = lerp(a[i], b[i], hi);
    const sl = [[0, 56, 100, 172], [120, 110, 158, 206], [200, 196, 208, 204], [255, 255, 222, 160]];
    const sh = [[0, 50, 112, 184], [120, 110, 178, 220], [200, 204, 228, 234], [255, 255, 248, 220]];
    stops(a, sl);
    stops(b, sh);
    for (let i = 0; i < 768; i++) PS[i] = lerp(a[i], b[i], hi);
    const el = [[0, 6, 46, 62], [100, 16, 112, 116], [200, 84, 176, 152], [255, 255, 238, 182]];
    const eh = [[0, 6, 60, 84], [100, 20, 138, 136], [200, 114, 204, 182], [255, 255, 252, 222]];
    stops(a, el);
    stops(b, eh);
    for (let i = 0; i < 768; i++) PE[i] = lerp(a[i], b[i], hi);
  }

  const t = st.tms, hs = st.hs;
  const w0 = wander(t, 0, 11000, hs), w1 = wander(t, 1, 9000, hs), w2 = wander(t, 2, 8000, hs);
  const w3 = wander(t, 3, 12000, hs), w4 = wander(t, 4, 13000, hs), w5 = wander(t, 5, 14000, hs);
  const w6 = wander(t, 6, 7000, hs), w7 = wander(t, 7, 15000, hs), w9 = wander(t, 9, 10000, hs);
  const w10 = wander(t, 10, 9000, hs), w11 = wander(t, 11, 16000, hs), w12 = wander(t, 12, 12000, hs);
  const roll = w2 - 128;
  const SZ = 214 + ((w0 * 48) >> 8);
  const EC = (w3 - 128) >> 2;
  const EF = (w9 - 128) >> 3;
  const PP = st.pinch;
  const HK = st.hollow;
  const LB = (st.pinch * st.lk) >> 8;
  const LD = ((st.lip * (230 + (w1 >> 2))) >> 8);
  const rg = t >>> 9;
  const rg2 = t >>> 8;
  const cs = st.chop;
  for (let i = 0; i <= 128; i++) {
    const a = (i * 32) & 4095;
    const base = S0[i] + (((S1[i] - S0[i]) * HK) >> 8);
    let r = (base * SZ) >> 8;
    const rag = 200 + (NZ1[(i * 2 + rg) & 255] >> 2);
    const lip = (((LIPB[i] * LD) >> 8) * rag) >> 8;
    r = (r * (256 - lip)) >> 8;
    r = (r * (256 + ((EC * COSA[i]) >> 14) + ((EF * SINA[i]) >> 14))) >> 8;
    r = (r * (256 + (((NZ1[(i * 3 + rg2) & 255] - 128) * cs) >> 10))) >> 8;
    r = (r * (276 - ((cs * 48) >> 8))) >> 8;
    r = (r * (256 - PP)) >> 8;
    RMQ[i] = r < 20 ? 20 : r;
    THP[i] = 120 - ((100 * gb(a, 1650, 520)) >> 8) + ((34 * gb(a, 3072, 600)) >> 8);
    LGT[i] = 100 + ((150 * gb(a, 1500 + ((w5 - 128) << 1), 800)) >> 8) + ((60 * gb(a, 3072 + ((w11 - 128) << 2), 900)) >> 8) + ((LB * gb(a, st.la, 700)) >> 8) + ((st.wo * 60) >> 8);
  }
  const sxh = -10 + ((w7 - 128) >> 3), syh = -2 + ((w4 - 128) >> 5);
  const hy = 10 + ((w4 - 128) >> 5);
  const GN = 220 + ((w10 * 72) >> 8);
  const HZ = (w12 - 128) >> 2;
  const RF = cs >= 128 ? 0 : Math.min(255, (128 - cs) * 2);
  const fl = st.fl >>> 14;
  const wedge1 = ((t >>> 6) + (w6 << 1)) & 255;
  const wedge2 = ((-(t >>> 7)) + (w7 << 1)) & 255;
  const woh = st.wo;
  const AW1 = 60 + ((cs * 240) >> 8), AW2 = 20 + ((cs * 160) >> 8);
  const all = !st.primed;
  const ph = st.fr;
  for (let y = 0; y < H; y++) {
    if (!all && (y + ph) % 3 !== 0) continue;
    const dyh = 2 * y + 1 - VYH;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dxh = 2 * x + 1 - VXH;
      const a = (TH[i] + roll) & 4095;
      const idx = a >> 5, fr = a & 31;
      const rm = RMQ[idx] + (((RMQ[idx + 1] - RMQ[idx]) * fr) >> 5);
      const s = (rm * IR[i]) >> 6;
      let r, g, b;
      if (s >= 4096) {
        // out of the mouth: sky, sun, sea
        const gd = ((dxh - sxh) * (dxh - sxh) + (dyh - syh) * (dyh - syh)) >> 2;
        const gl = GLT[gd > 1023 ? 1023 : gd];
        if (dyh < hy) {
          const hg = hy - dyh;
          let k = 255 - (hg > 70 ? 255 : (hg * hg) >> 5) - (hg > 70 ? 0 : hg);
          const cl = TEXC[(((hg >> 2) & 63) << 6) | (((dxh >> 3) + (fl >> 10)) & 63)];
          k += (cl - 128) >> 4;
          k = k + (gl >> 1) + HZ;
          k = k < 0 ? 0 : k > 255 ? 255 : k;
          r = PS[k * 3]; g = PS[k * 3 + 1]; b = PS[k * 3 + 2];
          if (gl > 100) {
            const q = (gl - 100) * 2;
            r += q; g += q; b += q >> 1;
          }
          if (gd < 10) {
            r = 255; g = 252; b = 226;
          }
        } else {
          const dep = dyh - hy;
          let k = 150 - (dep > 40 ? 70 : dep * 2);
          const bw = TEXC[((((dep * dep) >> 3) + (fl >> 9)) & 63) << 6 | ((dxh >> 3) & 63)];
          k += (bw - 128) >> 2;
          const gs = TEXF[((((dep * 3) + (fl >> 8)) & 63) << 6) | (((dxh + 128) >> 1) & 63)];
          const pq = ((dxh - sxh) * (dxh - sxh)) >> 5;
          const pathw = pq > 255 ? 0 : PATHW[pq];
          if (gs > 140) k += ((gs - 140) * (30 + pathw)) >> 7;
          k += (gl >> 2) + (HZ >> 1);
          k = k < 0 ? 0 : k > 255 ? 255 : k;
          r = PE[k * 3]; g = PE[k * 3 + 1]; b = PE[k * 3 + 2];
          if (k > 230) {
            const q = (k - 230) * 3;
            r += q; g += q; b += q >> 1;
          }
          // glass water mirrors the sky
          if (RF > 0) {
            const dd = dep > 35 ? 70 : dep * 2;
            let k2 = 255 - ((dd * dd) >> 5) - dd;
            k2 += ((bw - 128) >> 2) + HZ;
            k2 = k2 < 0 ? 0 : k2 > 255 ? 255 : k2;
            r += (((PS[k2 * 3] * 110) >> 8) - r) * RF >> 8;
            g += (((PS[k2 * 3 + 1] * 210) >> 8) - g) * RF >> 8;
            b += (((PS[k2 * 3 + 2] * 220) >> 8) - b) * RF >> 8;
          }
        }
        // the edge of the mouth is a bright line where thin water meets the day
        const e = s - 4096;
        if (e < 120) {
          const q = (120 - e) * 2;
          r += (q * 200) >> 8; g += (q * 220) >> 8; b += (q * 160) >> 8;
        }
      } else {
        const sq = s;
        const ti = ((a >> 6) + (w6 >> 2)) & 63;
        const zq = ((sq * 14) >> 4) + (fl >> 1);
        const tzi = (zq >> 8) & 63, tzf = zq & 255;
        const tf = (a & 63) << 2;
        const v00 = TEXC[(tzi << 6) | ti], v10 = TEXC[(tzi << 6) | ((ti + 1) & 63)];
        const v01 = TEXC[(((tzi + 1) & 63) << 6) | ti], v11 = TEXC[(((tzi + 1) & 63) << 6) | ((ti + 1) & 63)];
        const va = v00 + (((v10 - v00) * tf) >> 8), vb = v01 + (((v11 - v01) * tf) >> 8);
        const tex = va + (((vb - va) * tzf) >> 8);
        const thp = THP[idx] + (((THP[idx + 1] - THP[idx]) * fr) >> 5);
        const lg = LGT[idx] + (((LGT[idx + 1] - LGT[idx]) * fr) >> 5);
        // soft wedges of light and shade that turn slowly down the tube
        const wa = (a + ((sq * 120) >> 12)) >> 4;
        const w1v = NZ1[(wa + wedge1) & 255], w2v = NZ1[((wa * 2) + wedge2) & 255];
        const rz = (zq + NZ1[(a >> 4) & 255] * 2) & 255;
        const ring = (rz < 128 ? rz : 255 - rz) - 64;
        let thk = thp + (((tex - 128) * (20 + ((cs * 230) >> 8))) >> 8) + (((w1v - 128) * AW1) >> 8) + (((w2v - 128) * AW2) >> 8) + ((ring * (10 + (cs >> 1))) >> 7);
        thk = thk < 0 ? 0 : thk > 255 ? 255 : thk;
        // the tube is dark near the glass and lit toward the mouth
        const df = ((60 + ((sq * 196) >> 12)) * GN) >> 8;
        let L = (lg * EXPT[thk]) >> 8;
        // streaks: converging lines that meander a little along the tube
        const mw = SIN[((sq >> 4) + (fl >> 6)) & 1023] >> 12;
        const sk = STK[(((a + ((sq * 300) >> 12)) >> 4) + mw) & 255];
        L += (sk * lg * (330 - cs)) >> 18;
        const fsw = FLR[idx];
        if (fsw > 8) {
          const sk2 = STK[((((a * 3) + ((sq * 500) >> 12)) >> 4) + mw + wedge1) & 255];
          L += (fsw * (((sk2 * 3) >> 2) + (sq >> 5) + ((ring + 64) >> 2))) >> 9;
        }
        L += ((TEXF[(((zq >> 5) & 63) << 6) | ((a >> 5) & 63)] - 128) * cs) >> 10;
        if (L < 0) L = 0;
        L = 22 + ((L * df) >> 8);
        if (sq > 3500) L += ((sq - 3500) * lg) >> 12;
        if (L > 255) L = 255;
        r = PW[L * 3]; g = PW[L * 3 + 1]; b = PW[L * 3 + 2];
      }
      if (woh > 0) {
        // the closeout is white water: a foam that streams past, not a flat wash
        const wf = (woh * (96 + (TEXC[((((y + (fl >> 8)) & 63) << 6) | (x & 63))] >> 1))) >> 7;
        r += ((255 - r) * wf) >> 9; g += ((255 - g) * wf) >> 9; b += ((255 - b) * wf) >> 9;
      }
      const o = i * 3;
      FB[o] = r > 255 ? 255 : r; FB[o + 1] = g > 255 ? 255 : g; FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  // the spit's flash lifts the mouth, added on the way out so it never sticks in a row that was not redrawn
  st.primed = true;
  const fk = st.flash;
  for (let y = 0; y < H; y++) {
    let f = y * W * 3;
    const dy = y - 56;
    for (let x = 0; x < W; x++, f += 3) {
      if (fk > 0) {
        const dx = x - 32;
        const d2 = (dx * dx + dy * dy) >> 2;
        const kk = (fk * FLT[d2 > 1023 ? 1023 : d2]) >> 8;
        const r = FB[f] + ((kk * 120) >> 8), g = FB[f + 1] + ((kk * 130) >> 8), b = FB[f + 2] + ((kk * 100) >> 8);
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      } else display.setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
    }
  }
  // droplets: bright points that rush at the glass
  for (let i = 0; i < NP; i++) {
    const pb = PBn[i];
    if (pb === 0) continue;
    const a = PAn[i];
    const idx = a >> 5, fr = a & 31;
    const rm = RMQ[idx] + (((RMQ[idx + 1] - RMQ[idx]) * fr) >> 5);
    const rq = Math.floor((rm * PRn[i] * 16) / PZn[i]);
    const ai = (a >> 2) & 1023;
    const dxh = (rq * SIN[(ai + 256) & 1023]) >> 16;
    const dyh = (rq * SIN[ai]) >> 16;
    const px = (VXH + dxh) >> 1, py = (VYH - dyh) >> 1;
    const big = PKn[i] === 1 ? 1 : PZn[i] < 900 ? 1 : 0;
    for (let ddy = 0; ddy <= big; ddy++)
      for (let ddx = 0; ddx <= big; ddx++) {
        const qx = px + ddx, qy = py + ddy;
        if (qx < 0 || qx >= W || qy < 0 || qy >= H) continue;
        const o = (qy * W + qx) * 3;
        let r = FB[o], g = FB[o + 1], b = FB[o + 2];
        if (fk > 0) {
          const dx = qx - 32, dy = qy - 56;
          const d2 = (dx * dx + dy * dy) >> 2;
          const kk = (fk * FLT[d2 > 1023 ? 1023 : d2]) >> 8;
          r += (kk * 120) >> 8; g += (kk * 130) >> 8; b += (kk * 100) >> 8;
        }
        r += (pb * 230) >> 8; g += (pb * 240) >> 8; b += (pb * 190) >> 8;
        display.setPixel(qx, qy, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
  }
}
