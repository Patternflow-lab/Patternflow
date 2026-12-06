// ===== Patternflow pattern =====
// Title:   Siphonophore
// Family:  siphonophore
// Idea:    A siphonophore, one animal built of hundreds of zooids and longer than the panel is tall, hangs in black water under a drifting lamp: the bells along its swimming stem fire in a running wave that jerks the colony upward, the feeding stem winds into a helix that turns in depth, and when something brushes a tentacle a blue flash runs up it and the tentacle curls.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the anatomy of a physonect siphonophore, a gas float over a swimming stem of paired nectophores over a feeding stem of cormidia (Ernst Haeckel, Report on the Siphonophorae, 1888); the picture original, pattern round 363
// Round:   365
// ===============================
// @matrix 64x128
// @knobs Pulse=-1..1, Reach=0..4, Coil=-1.5..2.5, Stir=-1..1
//
// Knob 1: Pulse. How the swimming bells fire. At the bottom the colony drifts and only the top pair twitches every
//   few seconds. In the middle a wave runs down three bells about every three seconds. At the top five bells
//   slam shut at once, about once a second, and the colony shoots upward, stretches and draws itself in.
// Knob 2: Reach. How far the tentacles are let out. At the bottom they hang as short curls under each feeding
//   zooid. In the middle fourteen of them trail about forty LEDs. At the top they stream to the bottom edge in a
//   wide fan.
// Knob 3: Coil. The shape of the feeding stem. At the bottom it hangs in a long shallow S. Turned up it winds
//   into a tighter and wider helix, and the zooids ride round it, bright when near and dim on the far side.
// Knob 4: Stir. How stirred up the colony is. At the bottom it is dark and slack and prey brushes a tentacle once
//   in forty seconds. In the middle it is every ten. At the top the whole animal sits in a blue bloom, the tentacles
//   are drawn up tight, the feeding zooids burn and flashes run up the lines almost every second.

const W = 64;
const H = 128;
const STEP_US = 16667; // the colony is moved sixty times a second whatever the frame rate is
const NB = 7; // swimming bells
const NC = 8; // cormidia, the feeding units
const NT = 14; // tentacles, two on each of the first seven cormidia
const TK = 10; // a tentacle is drawn through TK + 1 nodes
const NS = 72; // flecks of marine snow
const NSP = 12; // clouds of glowing plankton alive at most
const PNY = 8 * 256; // the float
const NY0 = 16 * 256; // the first bell
const BP = 1536; // the pitch of the bells, 6 LEDs
const CY0 = 60 * 256; // the first cormidium
const CP = 1280; // the pitch of the cormidia, 5 LEDs
const IDLE = -7 * 256; // a tentacle front that is not running

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// a bell by the square of its distance from the middle, 256 at its edge: faint inside, a bright rim, nothing outside
const RIM = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const d = i * 8;
  let v;
  if (d <= 120) v = 52 + ((d * 20) >> 8);
  else if (d <= 232) v = 61 + Math.floor(((d - 120) * 194) / 112);
  else if (d <= 340) v = 255 - Math.floor(((d - 232) * 255) / 108);
  else v = 0;
  RIM[i] = v;
}
// a round soft blob by the square of its distance, 256 at its radius
const BLOB = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const t = 256 - i * 4;
  const v = (t * t) >> 8;
  BLOB[i] = v > 255 ? 255 : v;
}
// the lamp's pool of light by distance, and the bloom round the stem
const BUMP = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const t = 64 - i;
  BUMP[i] = (t * t * 255) >> 12;
}
// the stem is straight in the swimming section and winds in the feeding section
const ENV = new Int16Array(130);
for (let y = 0; y < 130; y++) {
  const v = y <= 16 ? 36 : 36 + (((y - 16) * 7) >> 1);
  ENV[y] = v > 256 ? 256 : v;
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    acc: 0,
    xs: 1,
    stp: 0,
    m: new Uint32Array([0xf0000000, 0xe0000000, 0x70000000, 0x10000000, 0x50000000, 0xa0000000, 0x20000000, 0x90000000, 0x60000000, 0xd0000000, 0x40000000, 0x30000000]),
    th: 0x2000000,
    tp: new Uint32Array(NT),
    WV: new Int32Array([0, 62 * 256, 0, 256]), WT: new Int32Array([0, 62 * 256, 0, 256]), WR: new Int16Array([200, 300, 400, 500]),
    // bells
    cc: new Int16Array(NB), cA: new Uint8Array(NB), cT: new Int16Array(NB),
    pT: 40, esc: -1, evt: 3200,
    vel: 0,
    // tentacles
    fk: new Int32Array(NT).fill(IDLE), cs: new Int16Array(NT), gz: new Int16Array(NC),
    sT: 300, hf: 0,
    // marine snow
    SX: new Int32Array(NS), SY: new Int32Array(NS), SZ: new Uint8Array(NS),
    PXs: new Int32Array(NSP), PYs: new Int32Array(NSP), PAs: new Int16Array(NSP), PLs: new Int16Array(NSP), PKs: new Uint8Array(NSP), PRs: new Int16Array(NSP), PIs: new Uint16Array(NSP), spH: 0, spA: 0,
    // derived
    sway: 0, bob: 0, A: 0, Am: 0, dk: 0, dkm: 0, psi: 0, ly: 60, liw: 400, sq: 0, tr: 0,
    px: 0, pz: 0,
    FB: new Uint8Array(W * H * 3),
    // the knobs, this frame
    p: 128, r: 128, u: 96, q: 136,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.xs = (rnd32() | 1) >>> 0;
  for (let t = 0; t < NT; t++) st.tp[t] = rnd(st);
  for (let i = 0; i < NS; i++) {
    const r1 = rnd(st), r2 = rnd(st);
    st.SX[i] = ((r1 >>> 8) % W) * 256;
    st.SY[i] = ((r2 >>> 8) % H) * 256;
    st.SZ[i] = (r1 & 255) % 3;
  }
}

function rnd(st) {
  let x = st.xs;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  st.xs = x;
  return x;
}

// ---------------------------------------------------------------- the stem
// where the stem is at row yq (Q8): x in st.px, and the depth in st.pz (positive is toward the viewer)
function stemAt(st, yq) {
  const ph = (st.th + Math.imul(yq, st.dkm)) >>> 0;
  const a = (st.Am * ENV[yq >> 8]) >> 8;
  st.px = 8192 + st.sway + ((a * SIN[ph >>> 20]) >> 14);
  st.pz = (a * SIN[((ph >>> 20) + 1024) & 4095]) >> 14;
}

// the colony bobs, and stretches below the float when it jets
function sy(st, yq) {
  return yq + st.bob + ((yq * st.sq) >> 8);
}

function lampF(st, yq) {
  let d = (yq >> 8) - st.ly;
  if (d < 0) d = -d;
  let i = (d * st.liw) >> 8;
  if (i > 63) i = 63;
  return 96 + ((159 * BUMP[i]) >> 8);
}

// ---------------------------------------------------------------- the sim
function firePulse(st, all) {
  const p = st.p;
  const dW = 6 - ((p * 6) >> 8);
  const nf = all ? NB : 2 + ((p * 3) >> 8);
  for (let i = 0; i < nf; i++) st.cT[i] = i * dW + 1;
}

function strike(st, j) {
  st.fk[j] = (TK + 1) * 256;
  st.cs[j] = 255;
  st.hf += 70;
  if (st.hf > 140) st.hf = 140;
}

function stepSim(st) {
  const m = st.m;
  st.stp++;
  m[0] = (m[0] + 1747000) >>> 0;
  m[1] = (m[1] + 3110000) >>> 0;
  m[2] = (m[2] + 1256000) >>> 0;
  m[3] = (m[3] + 805000) >>> 0;
  m[4] = (m[4] + 2170000) >>> 0;
  m[5] = (m[5] + 3630000) >>> 0;
  m[6] = (m[6] + 1520000) >>> 0;
  m[7] = (m[7] + 2470000) >>> 0;
  m[8] = (m[8] + 1130000) >>> 0;
  m[9] = (m[9] + 2890000) >>> 0;
  m[10] = (m[10] + 1390000) >>> 0;
  m[11] = (m[11] + 1010000) >>> 0;
  st.th = (st.th + 3000000 + ((SIN[m[8] >>> 20] * 4296) >> 6)) >>> 0;
  for (let t = 0; t < NT; t++) st.tp[t] = (st.tp[t] + 2300000 + t * 260000 + ((SIN[m[9] >>> 20] * 1953) >> 6)) >>> 0;
  // four wanderers that go to a new place now and then and never come back the same way
  for (let w = 0; w < 4; w++) {
    if (--st.WR[w] <= 0) {
      const r = rnd(st);
      st.WR[w] = 160 + ((r >>> 8) % 360);
      const f = r & 255;
      st.WT[w] = w === 0 ? (f - 128) * 22 : w === 1 ? (8 + ((f * 112) >> 8)) * 256 : w === 2 ? (f - 128) * 12 : 150 + ((f * 190) >> 8);
    }
    const d = st.WT[w] - st.WV[w];
    st.WV[w] += (d >> 8) + (d > 0 ? 1 : 0);
  }
  st.sway = ((SIN[m[0] >>> 20] * 1024) >> 14) + ((SIN[m[1] >>> 20] * 512) >> 14) + st.WV[0];
  st.bob = ((SIN[m[10] >>> 20] * 768) >> 14) + st.WV[2];
  st.Am = (st.A * ((256 + ((SIN[m[2] >>> 20] * 60) >> 14)) * st.WV[3] >> 8)) >> 8;
  st.dkm = (st.dk * (256 + ((SIN[m[11] >>> 20] * 40) >> 14))) >> 8;
  st.psi = (SIN[m[7] >>> 20] * 32768) >>> 0;
  st.ly = (st.WV[1] >> 8) + ((SIN[m[4] >>> 20] * 12 + SIN[m[5] >>> 20] * 8) >> 14);
  st.liw = Math.floor(16384 / (38 + ((SIN[m[6] >>> 20] * 14) >> 14)));

  // the swimming bells
  st.pT--;
  if (st.esc < 0 && st.pT <= 0) {
    firePulse(st, false);
    const T = 330 - ((st.p * 268) >> 8);
    st.pT = (T * (160 + (rnd(st) & 191))) >> 8;
  }
  st.evt--;
  if (st.esc < 0 && st.evt <= 0) {
    st.esc = 75;
    st.evt = 2700 + (rnd(st) % 4200);
    for (let j = 0; j < NT; j++) st.cs[j] = 255;
    st.hf = 140;
  }
  if (st.esc >= 0) {
    if (st.esc === 75 || st.esc === 53 || st.esc === 31) firePulse(st, true);
    if (--st.esc < 0) st.esc = -1;
  }
  let kick = 0;
  for (let i = 0; i < NB; i++) {
    if (st.cT[i] > 0 && --st.cT[i] === 0) st.cA[i] = 3;
    const c0 = st.cc[i];
    let c = c0;
    if (st.cA[i] > 0) {
      st.cA[i]--;
      c += 100;
      if (c > 255) c = 255;
    } else if (c > 0) {
      c -= (c >> 3) + 1;
      if (c < 0) c = 0;
    }
    st.cc[i] = c;
    if (c > c0) kick += c - c0;
  }
  let vel = st.vel + ((kick * (2 + (st.p >> 6))) >> 8);
  vel -= vel >> 5;
  if (vel > 400) vel = 400;
  st.vel = vel;
  st.sq = ((vel * 7) >> 5) + ((st.p * 14) >> 8);
  st.tr = vel * 16;

  // the tentacles
  st.sT--;
  if (st.sT <= 0) {
    const u2 = 256 - st.q;
    const I = 40 + ((u2 * u2 * 2400) >> 16);
    st.sT = (I * (160 + (rnd(st) & 191))) >> 8;
    strike(st, rnd(st) % NT);
  }
  if (st.hf > 0) st.hf -= (st.hf >> 4) + 1;
  for (let j = 0; j < NT; j++) {
    const f0 = st.fk[j];
    if (f0 > IDLE) {
      const f1 = f0 - 128;
      st.fk[j] = f1;
      if (f0 > 0 && f1 <= 0) st.gz[j >> 1] = 255;
    }
    const c = st.cs[j];
    if (c > 0) st.cs[j] = c - (c >> 6) - 1;
  }
  for (let j = 0; j < NC; j++) {
    const g = st.gz[j];
    if (g > 0) st.gz[j] = g - (g >> 4) - 1;
  }

  // clouds of plankton the colony stirs up swell and fade blue here and there
  st.spA += 6 + (st.q >> 3) + (vel >> 2);
  while (st.spA >= 256) {
    st.spA -= 256;
    let i = st.spH;
    let n = 0;
    while (n < NSP && st.PAs[i] < st.PLs[i]) {
      i = i + 1 === NSP ? 0 : i + 1;
      n++;
    }
    if (n === NSP) {
      st.spA = 255;
      break;
    }
    const r = rnd(st), r2 = rnd(st);
    st.spH = i + 1 === NSP ? 0 : i + 1;
    st.PXs[i] = (r >>> 4) % (W * 256);
    st.PYs[i] = (r2 >>> 4) % (H * 256);
    const life = 90 + (r & 63) + ((r2 & 63) << 1);
    st.PAs[i] = 0;
    st.PLs[i] = life;
    st.PKs[i] = 84 + ((r >>> 24) & 63);
    st.PRs[i] = 1280 + ((r2 >>> 24) * 12);
    st.PIs[i] = Math.floor(65536 / (life >> 1));
  }
  for (let i = 0; i < NSP; i++) {
    if (st.PAs[i] < st.PLs[i]) st.PAs[i]++;
  }

  // the marine snow falls past while the colony climbs
  for (let i = 0; i < NS; i++) {
    const z = st.SZ[i];
    const dn = z === 0 ? 6 : z === 1 ? 11 : 19;
    const vk = z === 0 ? 256 : z === 1 ? 384 : 640;
    let y = st.SY[i] + dn + ((vel * vk) >> 8);
    let x = st.SX[i] + ((SIN[m[3] >>> 20] * (z + 1)) >> 11);
    if (y >= H * 256) {
      y -= H * 256;
      x = ((rnd(st) >>> 8) % W) * 256;
    }
    if (x < 0) x += W * 256;
    if (x >= W * 256) x -= W * 256;
    st.SX[i] = x;
    st.SY[i] = y;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1.5 ? -1.5 : kv[2] > 2.5 ? 2.5 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.p = Math.floor((v0 + 1) * 128 + 0.5); // pulse, 0..256
  st.r = Math.floor(v1 * 64 + 0.5); // reach, 0..256
  st.u = Math.floor((v2 + 1.5) * 64 + 0.5); // coil, 0..256
  st.q = Math.floor((v3 + 1) * 128 + 0.5); // stir, 0..256
  st.A = 512 + ((st.u * 2560) >> 8);
  const lam = 15872 - 20 * st.u;
  st.dk = Math.floor(4294967296 / lam);

  const us = Math.round(dt * 1e6);
  st.acc += us;
  let steps = 0;
  if (!st.init) {
    st.init = true;
    steps = 150; // the colony is already swimming when the panel wakes
    st.acc = 0;
  }
  while (st.acc >= STEP_US && steps < 6) {
    st.acc -= STEP_US;
    steps++;
  }
  if (st.acc > STEP_US * 4) st.acc = 0;
  for (let k = 0; k < steps; k++) stepSim(st);
}

// ---------------------------------------------------------------- draw
function add(FB, i, r, g, b) {
  let v = FB[i] + r;
  FB[i] = v > 255 ? 255 : v;
  v = FB[i + 1] + g;
  FB[i + 1] = v > 255 ? 255 : v;
  v = FB[i + 2] + b;
  FB[i + 2] = v > 255 ? 255 : v;
}

// one anti-aliased dab of colour, a quarter-LED accurate
function dab(FB, X, Y, r, g, b) {
  const ix = X >> 8, iy = Y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const fx = X & 255, fy = Y & 255;
  const gx = 256 - fx, gy = 256 - fy;
  const w0 = (gx * gy) >> 8, w1 = (fx * gy) >> 8, w2 = (gx * fy) >> 8, w3 = (fx * fy) >> 8;
  const i = (iy * W + ix) * 3;
  add(FB, i, (r * w0) >> 8, (g * w0) >> 8, (b * w0) >> 8);
  add(FB, i + 3, (r * w1) >> 8, (g * w1) >> 8, (b * w1) >> 8);
  add(FB, i + W * 3, (r * w2) >> 8, (g * w2) >> 8, (b * w2) >> 8);
  add(FB, i + W * 3 + 3, (r * w3) >> 8, (g * w3) >> 8, (b * w3) >> 8);
}

// a soft line, a dab every half LED
function seg(FB, x0, y0, x1, y1, r, g, b) {
  const dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  let n = (ax > ay ? ax : ay) >> 7;
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const sx = Math.trunc(dx / n), sy2 = Math.trunc(dy / n);
  r >>= 1; g >>= 1; b >>= 1;
  let x = x0, y = y0;
  for (let k = 0; k <= n; k++) {
    dab(FB, x, y, r, g, b);
    x += sx;
    y += sy2;
  }
}

// a soft line, a dab every LED and half a dab at each end, so the line is as bright as the one above
function seg1(FB, x0, y0, x1, y1, r, g, b) {
  const dx = x1 - x0, dy = y1 - y0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  let n = ((ax > ay ? ax : ay) + 255) >> 8;
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const sx = Math.trunc(dx / n), sy2 = Math.trunc(dy / n);
  const hr = r >> 1, hg = g >> 1, hb = b >> 1;
  let x = x0, y = y0;
  dab(FB, x, y, hr, hg, hb);
  for (let k = 1; k < n; k++) {
    x += sx;
    y += sy2;
    dab(FB, x, y, r, g, b);
  }
  dab(FB, x1, y1, hr, hg, hb);
}

// an ellipse shaded by a table of the squared distance, hw and hh half its width and height, Q8
function ell(FB, X, Y, hw, hh, tbl, asym, r, g, b) {
  const rf = asym ? 300 : 290; // the bell table is empty past 1.15 radii, and the blob is under 20 of 255 past 1.1
  const rx = (hw * rf) >> 8, ry = (hh * rf) >> 8;
  let x0 = (X - rx) >> 8, x1 = (X + rx) >> 8, y0 = (Y - ry) >> 8, y1 = (Y + ry) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const iw = Math.floor(16777216 / hw), ih = Math.floor(16777216 / hh);
  for (let y = y0; y <= y1; y++) {
    const v = (((y << 8) - Y) * ih) >> 16;
    const v2 = v * v;
    const k = asym && v < 0 ? 256 + ((-v * asym) >> 8) : 256;
    for (let x = x0; x <= x1; x++) {
      let u = (((x << 8) - X) * iw) >> 16;
      if (k !== 256) u = (u * k) >> 8;
      const idx = (u * u + v2) >> 11;
      if (idx > 63) continue;
      let t = tbl[idx];
      if (t === 0) continue;
      if (asym && v > 0) {
        t = (t * (256 + (v >> 2))) >> 8;
        if (t > 255) t = 255;
      }
      add(FB, (y * W + x) * 3, (r * t) >> 8, (g * t) >> 8, (b * t) >> 8);
    }
  }
}

// a big soft ellipse shaded two LEDs across and two down at a time, for the plankton
function ell2(FB, X, Y, hw, hh, tbl, r, g, b) {
  const rx = (hw * 290) >> 8, ry = (hh * 290) >> 8;
  let x0 = ((X - rx) >> 8) & ~1, x1 = ((X + rx) >> 8) | 1, y0 = ((Y - ry) >> 8) & ~1, y1 = ((Y + ry) >> 8) | 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const iw = Math.floor(16777216 / hw), ih = Math.floor(16777216 / hh);
  for (let y = y0; y < y1; y += 2) {
    const v = ((((y << 8) + 128) - Y) * ih) >> 16;
    const v2 = v * v;
    for (let x = x0; x < x1; x += 2) {
      const u = ((((x << 8) + 128) - X) * iw) >> 16;
      const idx = (u * u + v2) >> 11;
      if (idx > 63) continue;
      const t = tbl[idx];
      if (t === 0) continue;
      const cr = (r * t) >> 8, cg = (g * t) >> 8, cb = (b * t) >> 8;
      const i = (y * W + x) * 3;
      add(FB, i, cr, cg, cb);
      add(FB, i + 3, cr, cg, cb);
      add(FB, i + W * 3, cr, cg, cb);
      add(FB, i + W * 3 + 3, cr, cg, cb);
    }
  }
}

// each bell, zooid and tentacle has its own slow swell of light, 100 to 255 of 255
function swell(ph) {
  return 178 + ((SIN[ph >>> 20] * 77) >> 14);
}

// the near side of the helix is bright, the far side dim
function depthF(z) {
  const v = 180 + ((z * 12) >> 10);
  return v < 100 ? 100 : v > 255 ? 255 : v;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const FB = st.FB;
  FB.fill(0);
  const stir = st.q;

  // the bloom: a blue glow round the stem that the stirred colony gives off
  {
    const hs = ((stir * stir) >> 8) + (stir >> 1) + st.hf;
    if (hs > 0) {
      const hwid = 8 + (stir >> 5);
      const hiw = Math.floor(16384 / hwid);
      for (let y = 6; y < H; y += 2) {
        const yq = y * 256;
        stemAt(st, yq);
        const xc = (st.px + 128) >> 8;
        const s = (hs * lampF(st, yq)) >> 8;
        let x0 = xc - hwid, x1 = xc + hwid;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        for (let x = x0; x <= x1; x++) {
          let d = x - xc;
          if (d < 0) d = -d;
          let i = (d * hiw) >> 8;
          if (i > 63) i = 63;
          const a = (BUMP[i] * s) >> 8;
          const o = (y * W + x) * 3;
          add(FB, o, a >> 3, (a * 5) >> 3, a);
          add(FB, o + W * 3, a >> 3, (a * 5) >> 3, a);
        }
      }
    }
  }

  // marine snow, streaked when the colony is moving
  for (let i = 0; i < NS; i++) {
    const z = st.SZ[i];
    const b = z === 0 ? 26 : z === 1 ? 44 : 70;
    const vk = z === 0 ? 256 : z === 1 ? 384 : 640;
    const len = (st.vel * vk) >> 6;
    if (len > 256) seg(FB, st.SX[i], st.SY[i] - len, st.SX[i], st.SY[i], (b * 3) >> 2, b, (b * 5) >> 2);
    else dab(FB, st.SX[i], st.SY[i], (b * 3) >> 2, b, (b * 5) >> 2);
  }

  // the plankton clouds
  for (let i = 0; i < NSP; i++) {
    const a = st.PAs[i], l = st.PLs[i];
    if (a >= l) continue;
    const e = a < l - a ? a : l - a;
    const amp = (((e * st.PIs[i]) >> 8) * st.PKs[i]) >> 8;
    if (amp > 0) ell2(FB, st.PXs[i], st.PYs[i], st.PRs[i], st.PRs[i], BLOB, (amp * 30) >> 8, (amp * 120) >> 8, (amp * 230) >> 8);
  }

  // the stem
  {
    let xp = 0, yp = 0;
    for (let k = 0; k < 117; k++) {
      const yq = (10 + k) * 256;
      stemAt(st, yq);
      const ys = sy(st, yq);
      const s = (depthF(st.pz) * lampF(st, yq)) >> 8;
      if (k > 0) seg(FB, xp, yp, st.px, ys, (46 * s) >> 8, (118 * s) >> 8, (196 * s) >> 8);
      xp = st.px;
      yp = ys;
    }
  }

  // the float
  {
    const yq = PNY;
    stemAt(st, yq);
    const lf = lampF(st, yq);
    ell(FB, st.px, sy(st, yq), 3 * 256, 3 * 256, BLOB, 0, (255 * lf) >> 8, (170 * lf) >> 8, (205 * lf) >> 8);
    dab(FB, st.px, sy(st, yq) - 3 * 256, (255 * lf) >> 8, (120 * lf) >> 8, 20);
  }

  // the swimming bells, a pair of rows that swing round the stem
  for (let i = 0; i < NB; i++) {
    const yq = NY0 + i * BP;
    stemAt(st, yq);
    const c = st.cc[i];
    const phi = ((i & 1 ? 0x80000000 : 0) + st.psi) >>> 0;
    const R = 1536 + (((256 - c) * 3) >> 2);
    const xb = st.px + ((R * SIN[((phi >>> 20) + 1024) & 4095]) >> 14);
    const zb = st.pz + ((R * SIN[phi >>> 20]) >> 14);
    const yb = sy(st, yq);
    const s = (((depthF(zb) * lampF(st, yq)) >> 8) * swell(st.tp[i])) >> 8;
    const hw = (1792 * (256 - ((c * 115) >> 8))) >> 8;
    const hh = (2048 * (256 - ((c * 90) >> 8))) >> 8;
    let sr = (s * (256 + ((c * 40) >> 8))) >> 8;
    if (sr > 255) sr = 255;
    ell(FB, xb, yb, hw, hh, RIM, 46, (112 * sr) >> 8, (214 * sr) >> 8, (255 * sr) >> 8);
    // the nectosac and a glint on the glass
    const sc = (s * (200 + ((c * 56) >> 8))) >> 8;
    ell(FB, xb, yb + (hh >> 2), 800, 800, BLOB, 0, (255 * sc) >> 8, (90 * sc) >> 8, (150 * sc) >> 8);
    dab(FB, xb - (hw >> 1), yb - (hh >> 1), (190 * sr) >> 8, (230 * sr) >> 8, (255 * sr) >> 8);
  }

  // the feeding zooids, a bract beside each
  const sb0 = (stir * 90) >> 8;
  for (let j = 0; j < NC; j++) {
    const yq = CY0 + j * CP;
    stemAt(st, yq);
    const phi = ((j & 1 ? 0x80000000 : 0) + st.psi) >>> 0;
    const cx = SIN[((phi >>> 20) + 1024) & 4095], cz = SIN[phi >>> 20];
    const xg = st.px + ((900 * cx) >> 14);
    const zg = st.pz + ((900 * cz) >> 14);
    const yg = sy(st, yq);
    const lf = lampF(st, yq);
    const s = (((depthF(zg) * lf) >> 8) * swell((st.tp[j] + 0x55555555) >>> 0)) >> 8;
    let g = st.gz[j];
    if (g < sb0) g = sb0;
    ell(FB, xg, yg, 800, 800, BLOB, 0, (255 * s) >> 8, ((56 + ((g * 100) >> 8)) * s) >> 8, ((14 + ((g * 70) >> 8)) * s) >> 8);
    ell(FB, xg, yg, 360, 360, BLOB, 0, (255 * s) >> 8, ((150 + ((g * 80) >> 8)) * s) >> 8, ((50 + ((g * 120) >> 8)) * s) >> 8);
    // the bract
    const xr = st.px - ((1500 * cx) >> 14);
    const zr = st.pz - ((1500 * cz) >> 14);
    const sb = (depthF(zr) * lf) >> 8;
    ell(FB, xr, yg - 128, 800, 1200, RIM, 46, (100 * sb) >> 8, (205 * sb) >> 8, (255 * sb) >> 8);
  }

  // the tentacles, a fan of beaded lines
  const L = 512 + st.r * 72;
  const SxU = 256 + ((st.r * 768) >> 8);
  const cb = (stir * 110) >> 8;
  for (let t = 0; t < NT; t++) {
    const j = t >> 1;
    const yq = CY0 + j * CP;
    stemAt(st, yq);
    const phi = ((j & 1 ? 0x80000000 : 0) + st.psi) >>> 0;
    const cx = SIN[((phi >>> 20) + 1024) & 4095];
    const xa = st.px + ((900 * cx) >> 14);
    const ya = sy(st, yq);
    const fan = (t & 1 ? 1 : -1) * (2 + ((t * 7) & 3));
    let cs = st.cs[t];
    if (cs < cb) cs = cb;
    const len = (L * (256 - ((cs * 150) >> 8))) >> 8;
    const fs = len >= 9728 ? 256 : 80 + Math.trunc((len * 176) / 9728); // a short tentacle glows and beads dimmer
    const swA = (len * 26) >> 8;
    const swC = swA + cs * 6;
    const tj = st.tp[t];
    const sw = 128 + (swell((tj + 0xaaaaaaaa) >>> 0) >> 1);
    let xp = 0, yp = 0;
    for (let k = 0; k <= TK; k++) {
      const tq = k * 25; // 0..250
      const x0 = xa + fan * ((((SxU * tq) >> 8) * tq) >> 8);
      const ph = (tj + Math.imul(k, 0x1c000000)) >>> 0;
      let x = x0 + ((((swC * tq) >> 8) * SIN[ph >>> 20]) >> 14);
      const y = ya + ((len * tq) >> 8) + ((st.tr * tq) >> 8);
      if (x < 768) x = 768;
      if (x > 62 * 256 - 768) x = 62 * 256 - 768;
      const lf = (((144 + (lampF(st, y) >> 1)) * sw) >> 8);
      // the flash: bright at the front, a trail behind it out to the tip
      const kq = k * 256;
      let fl = 0;
      const f = st.fk[t];
      if (f > IDLE && kq >= f) {
        fl = 255 - Math.trunc(((kq - f) * 255) / 1536);
        if (fl < 0) fl = 0;
      }
      if (k > 0) {
        const sl = (((lf * (256 - ((tq * 80) >> 8))) >> 8) * (96 + tq)) >> 8;
        const lr = ((70 * sl) >> 8) + ((70 * fl) >> 8), lg = ((165 * sl) >> 8) + ((190 * fl) >> 8), lb = ((255 * sl) >> 8) + ((255 * fl) >> 8);
        seg1(FB, xp, yp, x, y, lr * 2, lg * 2, lb * 2);
      }
      if (k === 3 || k === 7) {
        const gl = (((lf * fs) >> 8) * (256 - ((tq * 80) >> 8))) >> 8;
        ell(FB, x, y, 1024, 1024, BLOB, 0, (gl * 22) >> 8, (gl * 64) >> 8, (gl * 112) >> 8);
      }
      if (k > 1 && (k & 1) === 1) {
        const bl = (((lf * fs) >> 8) * (225 + ((SIN[((ph + 0x40000000) >>> 0) >>> 20] * 30) >> 14))) >> 8;
        dab(FB, x, y, (255 * bl) >> 8, (110 * bl) >> 8, (22 * bl) >> 8);
        dab(FB, x, y + 128, (255 * bl) >> 9, (110 * bl) >> 9, (22 * bl) >> 9);
        if (fl > 0) dab(FB, x, y, (140 * fl) >> 8, (225 * fl) >> 8, (255 * fl) >> 8);
      }
      xp = x;
      yp = y;
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
