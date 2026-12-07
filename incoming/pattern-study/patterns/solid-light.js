// ===== Patternflow pattern =====
// Title:   Solid Light
// Family:  solidlight
// Idea:    A line of light thrown from a projector on the floor and drawn round a circle on a far wall sweeps out a thin cone of light in a hazy dark room, seen from a little above, so the curtain opens and closes as it turns, its edges blaze where the eye runs along the sheet, dust glints as the curtain passes, and now and then the circle shuts and a pulse runs up the cone.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: solid-light film installations (Anthony McCall, 1973, year from memory); a thin sheet seen through haze is brightest where the view runs along it, so each cone is one table indexed by the slope of the view ray from its apex; the drawing original, pattern round 375
// Round:   377
// ===============================
// @matrix 64x128
// @knobs Arc=-1..1, Look=0..4, Haze=-1..1, Tint=0..1
//
// Knob 1: Arc. How much of the circle the projector has drawn. At -1 a single blade of light swings round the cone; at 0, the opening, about half the cone is lit as a curtain with a bright head and a fading tail; at 1 the circle is closed and the cone is whole.
// Knob 2: Look. Where you stand. At 0 you are level with the projector and the cones are flat wedges whose far circles are lines; at 2, the opening, you are a little above and the circles open into ellipses; at 4 you look down into the throat of the cones.
// Knob 3: Haze. How much fog is in the room. At -1 the air is clear and only the circles on the wall, the projectors and a few glints show; at 0, the opening, the sheets show with soft edges; at 1 the room is thick, the sheets bloom and the dust is everywhere.
// Knob 4: Tint. The colour of the projectors. At 0 a gold lamp and a pale blue one, at 0.06, the opening, still gold and blue; further round the pair goes through green and violet to red. Whatever it is set to, each lamp's hue also drifts a little on its own.

const W = 64;
const H = 128;
const NC = 2;
const NM = 96;
const STEP_US = 8000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// where cone 0's apex sits on the panel with the camera at any height, Q4 LEDs from the top left
const REFX = 512;
const REFY = 2016;
// each cone: the wall's height above its apex, its apex in the room (x, y up, z toward the viewer), Q4 LEDs
const CHQ = [104 * 16, 76 * 16];
const WX = [0, 15 * 16];
const WY = [0, -6 * 16];
const WZ = [0, -10 * 16];
const RHO0 = [1040, 850]; // slope of each cone, Q12
const EPSQ = 5200; // how soft the bright limb is, Q14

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

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);

function hsv(h, s, v) {
  const sec = (h >> 8) % 6;
  const f = h & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * f) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec === 0) return [v, t, p];
  if (sec === 1) return [q, v, p];
  if (sec === 2) return [p, v, t];
  if (sec === 3) return [p, q, v];
  if (sec === 4) return [t, p, v];
  return [v, p, q];
}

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

// ---- tables that never change ----
const SQ = new Int32Array(257); // sqrt(1 - t^2) in Q14 for t = (i - 128) / 128
const HALOT = new Uint8Array(96); // glow about the cone's edge by distance across it
const FS = new Uint8Array(64); // how bright a sheet is by its height up the cone
const RINGP = new Uint8Array(64); // the circle's line by distance in eighths of an LED
const TONE = new Uint8Array(1024);
const MOTEP = new Uint8Array(16); // a mote's glint by distance from the sheet
const GLT = new Uint16Array(1024); // the projector's flare by squared distance in LEDs
const TEXC = new Uint8Array(4096); // 64 by 64 smooth noise tile for the haze
const HG = new Uint8Array(256); // glow on the head of the drawn line by distance behind it
const PULSET = new Uint8Array(16); // the pulse running up the cone by distance from it, eighths of 1/2 LED
const PAL = new Uint8Array(NC * 768);

// ---- tables that follow the cones ----
const GF = new Int32Array(NC * 257); // height up the cone over the screen height, front sheet, Q14
const GB = new Int32Array(NC * 257); // and the back sheet
const PF = new Int32Array(NC * 257); // azimuth of the front crossing, 4096 a turn
const PB = new Int32Array(NC * 257);
const WF = new Int32Array(NC * 257); // how long the view runs inside the sheet, Q8
const WB = new Int32Array(NC * 257);
const CF = new Int32Array(NC * 257); // that times the arc, this frame
const CB = new Int32Array(NC * 257);
const RGF = new Int32Array(NC * 256); // from the ring's f to eighths of an LED, Q16, by azimuth
const ARCP = new Int32Array(NC * 256); // the drawn line's brightness by angle behind its head
const SILW = new Int32Array(NC * 2);
const SILA = new Int32Array(NC * 2); // azimuth where the right and left edges are
const GSIL = new Int32Array(NC); // height up the cone over screen height at the edge, Q14
const UMt = new Int32Array(NC); // the edge's slope on the screen, Q14
const RXLED = new Int32Array(NC);
const CK = new Int32Array(NC).fill(-1);

// per frame
const AXq = new Int32Array(NC);
const AYq = new Int32Array(NC);
const CYq = new Int32Array(NC);
const RXq = new Int32Array(NC);
const RYq = new Int32Array(NC);
const FBc = new Int32Array(NC);
const KH = new Int32Array(NC);
const HQ = new Int32Array(NC);
const GAIN = new Int32Array(NC);
const YQt = new Int32Array(NC * H);
const ACT = new Uint8Array(NC * H);
const ROWI = new Int32Array(NC * W);
const RLO = new Int32Array(H); // first and last column written in each row of FB
const RHI = new Int32Array(H);
const GBMIN = new Int32Array(NC);
const KRt = new Int32Array(NC * H);
const UMYt = new Int32Array(NC * H);
const SFt = new Int32Array(NC * H);
const RY2t = new Int32Array(NC * H);
const CX2t = new Int32Array(NC * W);
const FB = new Uint8Array(W * H * 3);

// dust
const MX = new Int32Array(NM); // Q8 LEDs in the room
const MY = new Int32Array(NM);
const MZ = new Int32Array(NM);
const MV = new Int32Array(NM); // rise, Q12 LEDs a step
const MPH = new Int32Array(NM);
const MGX = new Int32Array(NM); // where each glint lands this frame, Q4, and how bright, per cone
const MGY = new Int32Array(NM);
const MGI = new Int32Array(NM * NC);

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i <= 256; i++) {
    const t14 = (i - 128) * 128;
    SQ[i] = isqrt(268435456 - t14 * t14);
  }
  for (let k = 0; k < 96; k++) {
    const d = k * 4 - 144;
    const ww = d < 0 ? 576 : 256;
    HALOT[k] = Math.floor((255 * ww) / (ww + d * d));
  }
  for (let i = 0; i < 64; i++) {
    const s1000 = Math.floor((i * 1000) / 64) + 8;
    FS[i] = Math.floor((256 * 350) / (350 + s1000)) > 255 ? 255 : Math.floor((256 * 350) / (350 + s1000));
  }
  for (let i = 0; i < 64; i++) {
    const core = Math.floor((255 * 49) / (49 + i * i));
    const glow = Math.floor((70 * 676) / (676 + i * i));
    const v = core + glow;
    RINGP[i] = v > 255 ? 255 : v;
  }
  for (let j = 0; j < 1024; j++) {
    const v = Math.floor((300 * 2 * j) / (2 * j + 260));
    TONE[j] = v > 255 ? 255 : v;
  }
  for (let i = 0; i < 16; i++) MOTEP[i] = Math.floor((255 * 16) / (16 + i * i));
  for (let i = 0; i < 1024; i++) {
    const g = Math.floor((255 * 6) / (6 + i)) + Math.floor((110 * 40) / (40 + i));
    GLT[i] = g;
  }
  for (let i = 0; i < 256; i++) {
    const th = i * 16 + 8;
    HG[i] = Math.floor((160 * 300) / (300 + ((th * th) >> 6)));
  }
  for (let i = 0; i < 16; i++) PULSET[i] = Math.floor((255 * 12) / (12 + i * i));
  for (let i = 0; i < 4096; i++) TEXC[i] = rnd() & 255;
  for (let p = 0; p < 4; p++) {
    const t = new Uint8Array(4096);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) s += TEXC[((y + dy) & 63) * 64 + ((x + dx) & 63)];
        t[y * 64 + x] = Math.floor(s / 9);
      }
    for (let i = 0; i < 4096; i++) TEXC[i] = t[i];
  }
  for (let i = 0; i < 4096; i++) {
    const v = 128 + (TEXC[i] - 128) * 5;
    TEXC[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
}

// the tables that depend on how high the camera is and how steep a cone is
function buildCone(c, C, S, rho12) {
  const rho14 = rho12 << 2;
  const pS = (rho14 * S) >> 14;
  const a14 = ((C * C) >> 14) - ((pS * pS) >> 14);
  const sqa = isqrt(a14 << 14);
  UMt[c] = Math.floor((rho14 << 14) / sqa);
  const o = c * 257;
  for (let i = 0; i <= 256; i++) {
    const s14 = SQ[i];
    const pm = (pS * s14) >> 14;
    const t14 = (i - 128) * 128;
    for (let k = 0; k < 2; k++) {
      const num = k === 0 ? C + pm : C - pm;
      const g14 = Math.floor((num << 14) / a14);
      const invg = Math.floor(268435456 / g14);
      let sn = (((C - invg) * 16384) / pS) | 0;
      sn = sn < -16384 ? -16384 : sn > 16384 ? 16384 : sn;
      const c1 = ((t14 * 16384) / sqa) | 0;
      const cs = ((c1 * 16384) / g14) | 0;
      const den = isqrt(s14 * s14 + EPSQ * EPSQ);
      const w8 = Math.floor((g14 * 256) / den);
      if (k === 0) {
        GF[o + i] = g14;
        PF[o + i] = iang(sn, cs);
        WF[o + i] = w8;
      } else {
        GB[o + i] = g14;
        PB[o + i] = iang(sn, cs);
        WB[o + i] = w8;
      }
    }
  }
  let gm = 1 << 30;
  for (let i = 0; i <= 256; i++) if (GB[o + i] < gm) gm = GB[o + i];
  GBMIN[c] = gm;
  // the two edges of the cone seen on the screen
  const sR = Math.floor((pS << 14) / C);
  const cR = isqrt(268435456 - sR * sR);
  const pr = iang(sR, cR);
  SILA[c * 2] = pr;
  SILA[c * 2 + 1] = (2048 - pr) & 4095;
  GSIL[c] = Math.floor((C << 14) / a14);
  // how far a unit of the circle's f is, in eighths of an LED, round the circle
  const rxled = (rho12 * (CHQ[c] >> 4)) >> 12;
  RXLED[c] = rxled;
  for (let i = 0; i < 256; i++) {
    const cc = SIN[(i * 4 + 256) & 1023];
    const ss = SIN[(i * 4) & 1023];
    const sr10 = ((ss << 10) / S) | 0;
    const g2 = ((cc * cc) >> 18) + ((sr10 * sr10) >> 10);
    const g10 = isqrt(g2 << 10);
    RGF[c * 256 + i] = Math.floor((rxled * 65536) / (g10 < 1 ? 1 : g10));
  }
}

// the line the projector draws, bright at its head and fading to its tail, by angle behind the head
function arcTables(st, c) {
  const La = st.len[c] >> 4; // 4096 a turn
  const full = La >= 3968;
  const o = c * 256;
  for (let i = 0; i < 256; i++) {
    const th = i * 16 + 8;
    let p;
    if (full) {
      p = 200 + (HG[i] >> 2);
    } else if (th >= La) {
      p = 0;
    } else {
      const x = Math.floor((th * 256) / La);
      p = 256 - ((x * 150) >> 8);
      if (x > 192) p = (p * ((255 - x) * 4)) >> 8;
      p += HG[i];
      if (i >= 248) p = (p * (255 - i) * 36) >> 8;
      if (p > 255) p = 255;
    }
    ARCP[o + i] = p;
  }
}

const NSEG = [0, 0];

function newState() {
  return {
    built: false,
    tus: 0, tms: 0, tr: 0, acc: 0, fl: 0, hs: 0,
    arc: 128, look: 128, haze: 128, tint: 15,
    pal: -1, e: 100, hdr: new Int32Array(NC), hrk: -1,
    head: new Uint32Array(NC),
    spd: new Int32Array(NC),
    len: new Int32Array(NC), // Q16 of a turn
    rho: new Int32Array(NC),
    dx: new Int32Array(NC),
    ev: 0, evc: 20000, evd: 1, ec: 0, evn: 0, sg: 0, pp: 0, pa: 0, fa: 0,
  };
}

function lenTarget(st, c) {
  const arc = st.arc;
  let base = 5900 + (((65536 - 5900) * arc) >> 8);
  const fac = (arc < 256 - arc ? arc : 256 - arc) * 2;
  const w = wander(st.tms, 20 + c, 17000 + c * 7000, st.hs) - 128;
  base += ((w * 86) * fac) >> 8;
  if (base < 4000) base = 4000;
  if (base > 65536) base = 65536;
  if (st.ev !== 0 && st.ec === c) base += (((65536 - base) * st.sg) >> 8);
  return base;
}

// one 8 ms step: the heads, the lengths and the dust, and the surge that shuts a circle now and then
function step(st) {
  const t = st.tms;
  for (let c = 0; c < NC; c++) {
    const wv = wander(t, 40 + c, 9000 + c * 5000, st.hs);
    const base = c === 0 ? 746900 : -1108400;
    st.spd[c] = ((base * (166 + ((wv * 180) >> 8))) / 256) | 0;
    st.head[c] = (st.head[c] + st.spd[c]) >>> 0;
    const tgt = lenTarget(st, c);
    st.len[c] += ((tgt - st.len[c]) * 5) >> 10;
  }
  // dust rises on a slow breeze
  for (let i = 0; i < NM; i++) {
    const k = t >>> 6;
    MY[i] += MV[i] >> 4;
    MX[i] += (SIN[((k * 3 + MPH[i]) >> 1) & 1023] * 3) >> 14;
    MZ[i] += (SIN[((k * 5 + MPH[i] * 3) >> 1) & 1023] * 3) >> 14;
    if (MY[i] > 170 * 256) {
      MX[i] = ((rnd() % 100) - 50) * 256;
      MZ[i] = ((rnd() % 70) - 35) * 256;
      MY[i] = -(rnd() % (20 * 256));
      MV[i] = 2200 + (rnd() % 3400);
    }
  }
  st.evc -= 8;
  if (st.fa > 0) st.fa -= 2;
  if (st.ev === 0) {
    st.sg = 0;
    if (st.evc <= 0) {
      st.ev = 1;
      st.ec = st.evn & 1;
      st.evn++;
      st.evd = 2800;
      st.evc = st.evd;
    }
  } else if (st.ev === 1) {
    const f = 256 - Math.floor(((st.evc < 0 ? 0 : st.evc) * 256) / st.evd);
    st.sg = (f * f * (768 - 2 * f)) >> 16;
    if (st.evc <= 0) {
      st.ev = 2;
      st.evd = 1700;
      st.evc = st.evd;
      st.sg = 256;
      st.pp = 0;
      st.pa = 255;
      st.fa = 255;
    }
  } else if (st.ev === 2) {
    const f = 256 - Math.floor(((st.evc < 0 ? 0 : st.evc) * 256) / st.evd);
    st.pp = Math.floor((f * CHQ[st.ec]) / 256);
    if (st.evc <= 0) {
      st.ev = 3;
      st.evd = 2500;
      st.evc = st.evd;
      st.pa = 0;
    }
  } else if (st.ev === 3) {
    if (st.evc <= 0) {
      st.ev = 4;
      st.evd = 9000;
      st.evc = st.evd;
    }
  } else {
    const f = Math.floor(((st.evc < 0 ? 0 : st.evc) * 256) / st.evd);
    st.sg = (f * f * (768 - 2 * f)) >> 16;
    if (st.evc <= 0) {
      st.ev = 0;
      st.sg = 0;
      st.evc = 38000 + (rnd() % 52000);
    }
  }
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.hs = rnd() & 0xffff;
  for (let c = 0; c < NC; c++) {
    st.head[c] = rnd() >>> 0;
    st.len[c] = 30000;
  }
  for (let i = 0; i < NM; i++) {
    MX[i] = ((rnd() % 100) - 50) * 256;
    MZ[i] = ((rnd() % 70) - 35) * 256;
    MY[i] = (rnd() % (170 * 256)) - 20 * 256;
    MV[i] = 2200 + (rnd() % 3400);
    MPH[i] = rnd() & 1023;
  }
  st.tms = 20000 + (rnd() % 20000);
  st.built = true;
  st.evc = 12000 + (rnd() % 20000);
  for (let i = 0; i < 400; i++) step(st);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.arc = Math.floor((k1 + 1) * 128);
  st.look = Math.floor(k2 * 64);
  st.haze = Math.floor((k3 + 1) * 128);
  st.tint = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tus = (st.tus + us) >>> 0;
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

function palette(st) {
  const h0 = (100 + Math.floor((st.tint * 1380) / 256)) % 1536;
  for (let c = 0; c < NC; c++) {
    const h = (h0 + c * 700 + st.hdr[c] + 1536) % 1536;
    const col = hsv(h, c === 0 ? 215 : 190, 255);
    const white = [255, 252, 244];
    const stops = [
      [0, 0, 0, 0],
      [30, (col[0] * 22) >> 8, (col[1] * 22) >> 8, (col[2] * 22) >> 8],
      [90, (col[0] * 90) >> 8, (col[1] * 90) >> 8, (col[2] * 90) >> 8],
      [150, (col[0] * 200) >> 8, (col[1] * 200) >> 8, (col[2] * 200) >> 8],
      [210, lerp(col[0], white[0], 90), lerp(col[1], white[1], 90), lerp(col[2], white[2], 90)],
      [255, lerp(col[0], white[0], 210), lerp(col[1], white[1], 210), lerp(col[2], white[2], 210)],
    ];
    for (let i = 0; i < 256; i++) {
      let s = 0;
      while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
      const a = stops[s], b = stops[s + 1];
      const span = b[0] - a[0];
      const t = Math.floor(((i - a[0]) * 256) / span);
      PAL[c * 768 + i * 3] = lerp(a[1], b[1], t);
      PAL[c * 768 + i * 3 + 1] = lerp(a[2], b[2], t);
      PAL[c * 768 + i * 3 + 2] = lerp(a[3], b[3], t);
    }
  }
}

function prep(st) {
  const t = st.tms, hs = st.hs;
  const sway = wander(t, 50, 21000, hs) - 128;
  let e = 17 + ((st.look * 148) >> 8) + (sway >> 3);
  e = (e < 12 ? 12 : e > 170 ? 170 : e) & ~1;
  st.e = e;
  const C = SIN[(e + 256) & 1023], S = SIN[e & 1023];
  for (let c = 0; c < NC; c++) {
    let rho = RHO0[c] + (((wander(t, 30 + c, 29000 + 11000 * c, hs) - 128) * 190) >> 7);
    rho &= ~7;
    st.rho[c] = rho;
    st.dx[c] = ((wander(t, 60 + c, 25000 + 9000 * c, hs) - 128) * 100) >> 7;
    const key = (e << 12) + (rho >> 3);
    if (CK[c] !== key) {
      CK[c] = key;
      buildCone(c, C, S, rho);
    }
    const hq = CHQ[c];
    HQ[c] = hq;
    const wx = WX[c] + st.dx[c], wy = WY[c], wz = WZ[c];
    AXq[c] = REFX + wx;
    AYq[c] = REFY - ((wy * C - wz * S) >> 14);
    CYq[c] = (hq * C) >> 14;
    let rx = (rho * hq) >> 12;
    let ry = (rx * S) >> 14;
    if (ry < 24) ry = 24;
    RXq[c] = rx;
    RYq[c] = ry;
    let fb = Math.floor(786432 / ry);
    if (fb > 12288) fb = 12288;
    FBc[c] = fb;
    KH[c] = Math.floor(4194304 / hq);
    arcTables(st, c);
    const head = st.head[c] >>> 20;
    const ao = c * 256;
    const o = c * 257;
    for (let i = 0; i <= 256; i++) {
      CF[o + i] = (WF[o + i] * ARCP[ao + (((head - PF[o + i]) & 4095) >> 4)]) >> 8;
      CB[o + i] = (WB[o + i] * ARCP[ao + (((head - PB[o + i]) & 4095) >> 4)]) >> 8;
    }
    SILW[c * 2] = ARCP[ao + (((head - SILA[c * 2]) & 4095) >> 4)];
    SILW[c * 2 + 1] = ARCP[ao + (((head - SILA[c * 2 + 1]) & 4095) >> 4)];
    // haze lifts the sheets; the one that is surging is a touch brighter
    GAIN[c] = 40 + ((290 * st.haze) >> 8);
    const um = UMt[c];
    const gs = GSIL[c];
    const kh = KH[c];
    for (let y = 0; y < H; y++) {
      const yo = c * H + y;
      const yq = AYq[c] - (y * 16 + 8);
      if (yq < 24) {
        YQt[yo] = 0;
        KRt[yo] = 0;
        UMYt[yo] = 0;
        SFt[yo] = 0;
        ACT[yo] = 0;
      } else {
        YQt[yo] = yq;
        KRt[yo] = Math.floor((Math.floor(Math.floor(8388608 / yq) * 2048) / um)) * 8;
        UMYt[yo] = (um * yq) >> 14;
        const hs2 = (yq * gs) >> 14;
        const si = (hs2 * kh) >> 16;
        SFt[yo] = si < 64 ? FS[si] : 0;
        ACT[yo] = SFt[yo] !== 0 || ((yq * GBMIN[c]) >> 14) < hq ? 1 : 0;
      }
      let dyu = yq - CYq[c];
      let rr = ((dyu * 4096) / ry) | 0;
      rr = rr < -32767 ? -32767 : rr > 32767 ? 32767 : rr;
      RY2t[yo] = (rr * rr) >> 12;
    }
    for (let x = 0; x < W; x++) {
      const dxq = x * 16 + 8 - AXq[c];
      let rr = ((dxq * 4096) / rx) | 0;
      rr = rr < -32767 ? -32767 : rr > 32767 ? 32767 : rr;
      CX2t[c * W + x] = (rr * rr) >> 12;
    }
  }
  // each cone's hue wanders a little, so the room is never quite the colour it was
  const hr0 = (((wander(t, 72, 19000, hs) - 128) * 140) >> 7) & ~7;
  const hr1 = (((wander(t, 73, 23000, hs) - 128) * 140) >> 7) & ~7;
  const hk = (hr0 + 256) * 512 + (hr1 + 256);
  if (st.pal !== st.tint || st.hrk !== hk) {
    st.pal = st.tint;
    st.hrk = hk;
    st.hdr[0] = hr0;
    st.hdr[1] = hr1;
    palette(st);
  }
  motes(st, C, S);
}

// where each mote is on the screen and how brightly each cone's sheet lights it
function motes(st, C, S) {
  const nm = 6 + (((NM - 6) * st.haze) >> 8);
  const heads = [st.head[0] >>> 20, st.head[1] >>> 20];
  for (let i = 0; i < NM; i++) {
    MGI[i * 2] = 0;
    MGI[i * 2 + 1] = 0;
    if (i >= nm) continue;
    const xw = MX[i], yw = MY[i], zw = MZ[i];
    MGX[i] = REFX + (xw >> 4);
    MGY[i] = REFY - ((((yw >> 4) * C) - ((zw >> 4) * S)) >> 14);
    for (let c = 0; c < NC; c++) {
      const xr = xw - ((WX[c] + st.dx[c]) << 4);
      const yr = yw - (WY[c] << 4);
      const zr = zw - (WZ[c] << 4);
      if (yr < 2048 || yr >= HQ[c] << 4) continue;
      const r = isqrt(xr * xr + zr * zr);
      const dr = r - ((st.rho[c] * yr) >> 12);
      const ad = dr < 0 ? -dr : dr;
      if (ad >= 384) continue;
      const phi = iang(zr, xr);
      const w = ARCP[c * 256 + (((heads[c] - phi) & 4095) >> 4)];
      if (w === 0) continue;
      let v = (MOTEP[ad >> 5] * w) >> 8;
      v = (v * FS[((yr >> 4) * KH[c]) >> 16]) >> 8;
      let tw = 150 + (SIN[((st.tms >>> 5) + MPH[i] * 3) & 1023] >> 7);
      tw = tw < 20 ? 20 : tw;
      MGI[i * 2 + c] = (v * tw * 5) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  prep(st);
  const hz = st.haze;
  const depth = 20 + ((170 * hz) >> 8);
  const ox = (st.tms >>> 9) & 63;
  const oy = (-(st.tms >>> 8)) & 63;
  const fa = st.fa;
  const hd0 = st.head[0] >>> 20, hd1 = st.head[1] >>> 20;
  FB.fill(0);
  for (let y = 0; y < H; y++) {
    ROWI.fill(0);
    let lo = W, hi = -1;
    for (let c = 0; c < NC; c++) {
      const yo = c * H + y;
      const ro = c * W;
      const Yq = YQt[yo];
      const axq = AXq[c];
      const hd = c === 0 ? hd0 : hd1;
      if (Yq !== 0 && ACT[yo] !== 0) {
        const um = UMYt[yo];
        let xa = (axq - um - 112) >> 4;
        let xb = ((axq + um + 112) >> 4) + 1;
        xa = xa < 0 ? 0 : xa;
        xb = xb > W - 1 ? W - 1 : xb;
        if (xa < lo) lo = xa;
        if (xb > hi) hi = xb;
        const gain = GAIN[c];
        const kh = KH[c];
        const hq = HQ[c];
        const pulse = st.pa > 0 && st.ec === c;
        const sf = SFt[yo];
        for (let x = xa; x <= xb; x++) {
          const Xq = x * 16 + 8 - axq;
          const ax = Xq < 0 ? -Xq : Xq;
          let I = 0;
          const idx = ax <= um + 16 ? (Xq * KRt[yo]) >> 16 : 999;
          if (idx >= -128 && idx <= 128) {
            const ti = c * 257 + idx + 128;
            const hF = (Yq * GF[ti]) >> 14;
            if (hF < hq) {
              let fs = FS[(hF * kh) >> 16];
              if (pulse) {
                const dh = (hF - st.pp) >> 3;
                if (dh > -16 && dh < 16) fs += (PULSET[dh < 0 ? -dh : dh] * st.pa) >> 7;
              }
              I += (CF[ti] * fs) >> 8;
            }
            const hB = (Yq * GB[ti]) >> 14;
            if (hB < hq) {
              let fs = FS[(hB * kh) >> 16];
              if (pulse) {
                const dh = (hB - st.pp) >> 3;
                if (dh > -16 && dh < 16) fs += (PULSET[dh < 0 ? -dh : dh] * st.pa) >> 7;
              }
              I += (CB[ti] * fs) >> 8;
            }
            const tx = TEXC[(((y + oy) & 63) << 6) | ((x + ox) & 63)];
            const mod = 256 + (((tx - 128) * depth) >> 8);
            I = (I * gain) >> 8;
            I = (I * mod) >> 8;
          }
          const d = ax - um;
          if (d > -112 && d < 112) I += (((HALOT[(d + 144) >> 2] * sf) >> 8) * SILW[c * 2 + (Xq < 0 ? 1 : 0)]) >> 9;
          ROWI[ro + x] = I;
        }
      }
      // the circle on the wall: only the columns where it can be
      const ry2 = RY2t[yo];
      const fb = FBc[c];
      const hiF = 4096 + fb - ry2;
      if (hiF > 0) {
        const loF = 4096 - fb - ry2;
        const rxq = RXq[c];
        const xo = (isqrt(hiF * 4096) * rxq) >> 12;
        const xi = loF > 0 ? (isqrt(loF * 4096) * rxq) >> 12 : -1;
        let nsp = 0;
        let s0 = 0, e0 = 0, s1 = 0, e1 = 0;
        if (xi < 0) {
          s0 = ((axq - xo - 8) >> 4) - 1;
          e0 = ((axq + xo - 8) >> 4) + 1;
          nsp = 1;
        } else {
          s0 = ((axq - xo - 8) >> 4) - 1;
          e0 = ((axq - xi - 8) >> 4) + 1;
          s1 = ((axq + xi - 8) >> 4) - 1;
          e1 = ((axq + xo - 8) >> 4) + 1;
          if (s1 <= e0) {
            e0 = e1;
            nsp = 1;
          } else nsp = 2;
        }
        let lx = -9, lphi = 0;
        for (let sp = 0; sp < nsp; sp++) {
          let xs = sp === 0 ? s0 : s1;
          let xe = sp === 0 ? e0 : e1;
          xs = xs < 0 ? 0 : xs;
          xe = xe > W - 1 ? W - 1 : xe;
          if (xs < lo) lo = xs;
          if (xe > hi) hi = xe;
          for (let x = xs; x <= xe; x++) {
            const f = CX2t[c * W + x] + ry2;
            if (f > 4096 - fb && f < 4096 + fb) {
              const Xq = x * 16 + 8 - axq;
              const dyu = AYq[c] - (y * 16 + 8) - CYq[c];
              // the LED to the right of one just worked out takes its angle
              const phi = (x & 1) !== 0 && x === lx + 1 ? lphi : iang(-dyu * rxq, Xq * RYq[c]);
              lx = x;
              lphi = phi;
              const w = ARCP[c * 256 + (((hd - phi) & 4095) >> 4)];
              const dd = ((f - 4096) * RGF[c * 256 + (phi >> 4)]) >> 16;
              const ad = dd < 0 ? -dd : dd;
              if (ad < 64) ROWI[ro + x] += (RINGP[ad] * w * (3 * 256 + (st.ec === c ? fa * 3 : 0))) >> 16;
            }
          }
        }
      }
    }
    RLO[y] = lo;
    RHI[y] = hi;
    let o = (y * W + (lo < 0 ? 0 : lo)) * 3;
    for (let x = lo; x <= hi; x++, o += 3) {
      const i0 = ROWI[x], i1 = ROWI[W + x];
      if ((i0 | i1) === 0) continue;
      const t0 = TONE[(i0 >> 1) > 1023 ? 1023 : i0 >> 1];
      const t1 = TONE[(i1 >> 1) > 1023 ? 1023 : i1 >> 1];
      const r = PAL[t0 * 3] + PAL[768 + t1 * 3];
      const g = PAL[t0 * 3 + 1] + PAL[768 + t1 * 3 + 1];
      const b = PAL[t0 * 3 + 2] + PAL[768 + t1 * 3 + 2];
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
  // the projectors' flare
  for (let c = 0; c < NC; c++) {
    const axl = AXq[c] >> 4, ayl = AYq[c] >> 4;
    const gk = 140 + (st.len[c] >> 9);
    for (let y = ayl - 14; y <= ayl + 14; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = axl - 14; x <= axl + 14; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x * 16 + 8 - AXq[c], dy = y * 16 + 8 - AYq[c];
        const d2 = (dx * dx + dy * dy) >> 8;
        if (d2 > 200) continue;
        let v = (GLT[d2] * gk) >> 8;
        v = v > 255 ? 255 : v;
        const o = (y * W + x) * 3;
        const p = c * 768 + v * 3;
        if (x < RLO[y]) RLO[y] = x;
        if (x > RHI[y]) RHI[y] = x;
        const r = FB[o] + PAL[p], g = FB[o + 1] + PAL[p + 1], b = FB[o + 2] + PAL[p + 2];
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // glints of dust in a sheet, spread over the four LEDs round them
  for (let i = 0; i < NM; i++) {
    for (let c = 0; c < NC; c++) {
      const gi = MGI[i * 2 + c];
      if (gi < 6) continue;
      const v = gi > 255 ? 255 : gi;
      const px = MGX[i] - 8, py = MGY[i] - 8;
      const x0 = px >> 4, y0 = py >> 4, fx = px & 15, fy = py & 15;
      for (let k = 0; k < 4; k++) {
        const qx = x0 + (k & 1), qy = y0 + (k >> 1);
        if (qx < 0 || qx >= W || qy < 0 || qy >= H) continue;
        const wgt = ((k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy));
        const o = (qy * W + qx) * 3;
        const p = c * 768 + v * 3;
        if (qx < RLO[qy]) RLO[qy] = qx;
        if (qx > RHI[qy]) RHI[qy] = qx;
        const r = FB[o] + ((PAL[p] * wgt * 2) >> 8), g = FB[o + 1] + ((PAL[p + 1] * wgt * 2) >> 8), b = FB[o + 2] + ((PAL[p + 2] * wgt * 2) >> 8);
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    let f = (y * W + RLO[y]) * 3;
    for (let x = RLO[y]; x <= RHI[y]; x++, f += 3) if ((FB[f] | FB[f + 1] | FB[f + 2]) !== 0) display.setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
  }
}
