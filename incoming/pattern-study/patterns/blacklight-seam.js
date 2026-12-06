// ===== Patternflow pattern =====
// Title:   Blacklight Seam
// Family:  uvmineral
// Idea:    A hand-held ultraviolet lamp wanders over a dark mine wall of fluorescent ore, so willemite glows green, calcite red and fluorite blue only where the beam falls and a few seconds longer where it has been, a camera flash now and then lights every grain at once and leaves the whole wall ghosting, and the wall slides by to a new seam.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 358; the shortwave and longwave response and the phosphorescent afterglow of fluorescent mineral specimens, over a hashed wall of bands and nodules
// Round:   360
// ===============================
// @matrix 64x128
// @knobs Lamp=-1..1, Beam=0..4, Afterglow=-1..1, Daylight=0..1
//
// Knob 1: Lamp. Which ultraviolet the lamp gives. At the bottom it is shortwave only, and willemite, calcite and
//   scheelite glow; in the middle both lamps burn and nearly everything does; at the top it is longwave only, and
//   fluorite, autunite and scapolite glow while the beam shows a violet haze on the bare rock.
// Knob 2: Beam. How far the lamp stands from the wall. At the bottom it is a small hot spot a dozen LEDs across;
//   at the top a wide dim wash that takes in most of the wall.
// Knob 3: Afterglow. How long the phosphorescent minerals keep glowing after the beam leaves. At the bottom a
//   moment; at the top the beam paints long green and red trails that take seconds to die.
// Knob 4: Daylight. The room light. At the bottom the wall is dark apart from the glow; at the top the lights
//   are on and it is plain grey and tan rock with black ore, and the fluorescence is hard to see.

const W = 64;
const H = 128;
const N = W * H;
const ZH = 150; // rows in a zone of one mineral assemblage
const NS = 26; // lattice cells for nodules

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hs(a, b, s) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// value noise on a lattice of sp cells, 0..255
function vn(iu, iv, sp, seed) {
  const i0 = (iu / sp) | 0;
  const j0 = (iv / sp) | 0;
  const fu = iu - i0 * sp;
  const fv = iv - j0 * sp;
  let tu = (((fu * 2 + 1) * 256) / (2 * sp)) | 0;
  let tv = (((fv * 2 + 1) * 256) / (2 * sp)) | 0;
  tu = (tu * tu * (768 - 2 * tu)) >> 16;
  tv = (tv * tv * (768 - 2 * tv)) >> 16;
  const a = hs(i0, j0, seed) >>> 24;
  const b = hs(i0 + 1, j0, seed) >>> 24;
  const c = hs(i0, j0 + 1, seed) >>> 24;
  const d = hs(i0 + 1, j0 + 1, seed) >>> 24;
  const top = a * 256 + (b - a) * tu;
  const bot = c * 256 + (d - c) * tu;
  return (top * 256 + (bot - top) * tv) >> 16;
}

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// sixteen minerals. Fluorescence colour, response to shortwave and to longwave light, how much it phosphoresces,
// how long (0 none, 1 short, 2 medium, 3 long), the colour of the rock in room light, and how well it takes the
// violet haze of the lamp.
//   0 bare dolomite   1 franklinite   2 willemite    3 manganese calcite  4 fluorite     5 scheelite
//   6 hackmanite      7 autunite      8 scapolite    9 aragonite         10 zircon     11 wollastonite
//  12 hardystonite   13 barite       14 spodumene    15 spare
const FCOL = new Uint8Array([
  0, 0, 0, 0, 0, 0, 45, 255, 70, 255, 50, 30, 90, 80, 255, 150, 190, 255, 255, 125, 55, 190, 255, 45, 255, 210, 55,
  110, 255, 210, 255, 160, 25, 255, 190, 80, 150, 100, 255, 235, 255, 130, 255, 90, 200, 0, 0, 0,
]);
const SWR = new Uint8Array([0, 0, 255, 250, 20, 255, 255, 40, 20, 180, 255, 230, 40, 255, 230, 0]);
const LWR = new Uint8Array([0, 0, 10, 40, 255, 0, 60, 255, 255, 180, 10, 120, 230, 0, 20, 0]);
const PGN = new Uint8Array([0, 0, 230, 220, 0, 120, 200, 0, 140, 210, 0, 220, 0, 250, 200, 0]);
const TCL = new Uint8Array([0, 0, 3, 2, 0, 1, 2, 0, 1, 3, 0, 2, 0, 3, 2, 0]);
const DCOL = new Uint8Array([
  74, 70, 66, 22, 20, 24, 186, 170, 128, 214, 206, 192, 96, 64, 138, 150, 136, 104, 130, 126, 138, 150, 150, 100, 160,
  158, 148, 206, 200, 186, 126, 92, 60, 222, 218, 206, 210, 206, 198, 196, 196, 176, 206, 180, 190, 90, 90, 90,
]);
const RLT = new Uint8Array([110, 25, 150, 210, 90, 120, 140, 150, 150, 200, 100, 200, 190, 180, 200, 100]);

// the assemblages: what a zone of wall is made of, as cumulative shares of 255
const ZM = [
  [3, 2, 1, 4, 0],
  [4, 8, 5, 3, 0],
  [7, 9, 13, 11, 0],
  [6, 14, 12, 10, 0],
];
const ZW = [
  [77, 133, 169, 230, 255],
  [77, 118, 164, 205, 255],
  [71, 117, 158, 199, 255],
  [71, 112, 168, 204, 255],
];
function pick(z, v) {
  const w = ZW[z];
  const k = v < w[0] ? 0 : v < w[1] ? 1 : v < w[2] ? 2 : v < w[3] ? 3 : 4;
  return ZM[z][k];
}

// the way the bands lean, as a normal in Q8, and the grade a grain of ore shows
const BNX = [252, 222, 147, 44];
const BNY = [44, 128, 210, 252];
const GR = new Uint8Array([0, 48, 72, 96, 118, 138, 156, 172, 188, 202, 214, 225, 234, 242, 249, 255]);
const SH = new Uint8Array(16);
for (let g = 0; g < 16; g++) SH[g] = 80 + g * 11;

// the lamp's beam and the glow round it, by the squared distance in beam radii, in 1/255ths
const BM = new Uint8Array(1024);
for (let q = 0; q < 1024; q++) {
  const halo = ((1023 - q) * 9) >> 7;
  const core = q < 255 ? (255 - q + 255 - ((q * q * q) >> 16)) >> 1 : 0;
  BM[q] = Math.min(255, halo + core);
}

// what the flash does after, in steps of 32 ms: the ultraviolet in it, and the white light
const FEN = new Uint8Array(32);
{
  let v = 255;
  for (let i = 0; i < 32; i++) {
    FEN[i] = v;
    if (i >= 1) v = (v * 214) >> 8;
  }
}
const FVN = [255, 215, 150, 90, 45, 15];
const TAU = [0, 400000, 1000000, 2500000];

// per frame tables, indexed by a wall cell's byte (mineral << 4 | grade)
const FLT = new Uint8Array(256);
const PGT = new Uint8Array(256);
const DECT = new Uint8Array(256);
const LKT = new Uint8Array(256);
const AMB = new Uint8Array(256 * 3);

// ---------------------------------------------------------------- the wall
// one cell of the wall at an absolute row: mineral << 4 | grade
function cell(x, r) {
  const zrow = r + (((vn(x, r, 28, 11) - 128) * 40) >> 7);
  const zi = (zrow / ZH) | 0;
  let z = hs(zi, 0, 41) >>> 30;
  if (z === hs(zi - 1, 0, 41) >>> 30) z = (z + 1) & 3;
  const hz = hs(zi, 1, 42);
  const ai = (hz >>> 4) & 3;
  const nx = BNX[ai];
  const ny = BNY[ai];
  const bw = (5 + ((hz >>> 8) & 7)) << 8;
  const wq = (vn(x, r, 14, 13) - 128) * 12;
  const s = ((hz & 1) !== 0 ? 63 - x : x) * nx + r * ny + 2048 + wq;
  const bi = (s / bw) | 0;
  const b = hs(bi, zi, 17);
  const bm = pick(z, (b >>> 8) & 255);
  const bg = 7 + ((b >>> 20) & 7);
  const pu = 80 + ((b >>> 4) & 63);
  // the crystals: the nearest of a jittered lattice of points, one mineral to a crystal
  const cs = 4 + ((hz >>> 12) & 3);
  const gx = (x / cs) | 0;
  const gy = (r / cs) | 0;
  let best = 1 << 30;
  let hk = 0;
  let ox = 0;
  let oy = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = hs(gx + i, gy + j, 61);
      const fx = (gx + i) * cs + ((((h >>> 8) & 255) * cs) >> 8);
      const fy = (gy + j) * cs + ((((h >>> 16) & 255) * cs) >> 8);
      const d = (x - fx) * (x - fx) + (r - fy) * (r - fy);
      if (d < best) {
        best = d;
        hk = h;
        ox = x - fx;
        oy = r - fy;
      }
    }
  }
  const hq = hs(hk, 0, 62);
  let m = hq >>> 24 < pu ? bm : pick(z, (hq >>> 8) & 255);
  // each crystal face leans a little, so it is lighter on one side
  const fac = (ox * (((hq >>> 12) & 7) - 3) + oy * (((hq >>> 16) & 7) - 3)) >> 2;
  let g = bg + (hq & 7) - 3 + fac + ((vn(x, r, 9, 23) - 128) >> 5) + ((hs(x, r, 71) >>> 30) - 1);
  // a rounded nodule, with a rim of another mineral
  const cx = (x / NS) | 0;
  const cy = (r / NS) | 0;
  const nh = hs(cx, cy, 29);
  if (nh >>> 28 < 6) {
    const rn = 6 + ((nh >>> 8) & 3);
    const span = NS - 2 * rn - 1;
    const px = cx * NS + rn + 1 + (((nh >>> 12) & 255) % span);
    const py = cy * NS + rn + 1 + (((nh >>> 20) & 255) % span);
    const dx = x - px;
    const dy = r - py;
    const d2 = dx * dx + dy * dy;
    const rr = rn + ((vn(x, r, 7, 31) - 128) >> 6);
    if (d2 < rr * rr) {
      const n2 = hs(cx, cy, 30);
      if (d2 > (rr - 2) * (rr - 2)) {
        m = pick(z, (n2 >>> 20) & 255);
        g = 8 + ((n2 >>> 4) & 3);
      } else {
        m = pick(z, (n2 >>> 8) & 255);
        g = 9 + (((rr * rr - d2) * 6) / (rr * rr)) | 0;
      }
    }
  }
  return (m << 4) | clampi(g, 1, 15);
}

function genRow(st, r, y) {
  const row = y * W;
  for (let x = 0; x < W; x++) st.wm[row + x] = cell(x, r);
  st.ph.fill(0, row, row + W);
}

// slide the wall k rows: dir 1 brings new rock in at the bottom, -1 at the top
function shiftWall(st, k, dir) {
  if (dir > 0) {
    st.wm.copyWithin(0, k * W);
    st.ph.copyWithin(0, k * W);
    for (let j = 0; j < k; j++) genRow(st, st.top + H + j, H - k + j);
    st.top += k;
  } else {
    st.wm.copyWithin(k * W, 0, (H - k) * W);
    st.ph.copyWithin(k * W, 0, (H - k) * W);
    for (let j = 0; j < k; j++) genRow(st, st.top - k + j, j);
    st.top -= k;
  }
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    lq: 128, bq: 128, aq: 128, dq: 15,
    p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0, p9: 0, pa: 0, pb: 0,
    px: 128, py: 256, cq: 0, sq: 0, ia: 1, ib: 1, i0: 255, rb: 40,
    top: 0, pan: -1, panLen: 0, panDir: 1, panDone: 0, pw: 0,
    fa: -1, fw: 0, fe: 0, fv: 0,
    us: 0, fresh: false,
    sw: 256, lw: 256, lkr: 0, lkg: 0, lkb: 0,
    wm: new Uint8Array(N),
    ph: new Uint8Array(N),
  };
}

export function setup(params) {
  params.st = newState();
}

function frac(r, span) {
  return Math.floor(((r >>> 8) * span) / 16777216);
}

function init(st) {
  st.top = 1048576 + (rnd32() >>> 12);
  st.pw = 14000000 + frac(rnd32(), 20000000);
  st.fw = 40000000 + frac(rnd32(), 60000000);
  st.p1 = 0x8a2257d0;
  st.p2 = 0x422b0bd0;
  st.p3 = 0xd75da530;
  st.p4 = 0xa2e16ef0;
  st.p5 = 0x993261c0;
  st.p6 = 0xc80dac80;
  st.p7 = 0;
  st.p8 = 0x6000000;
  st.p9 = 0x3100000;
  st.pa = 0x5c00000;
  st.pb = 0xa100000;
  for (let y = 0; y < H; y++) genRow(st, st.top + y, y);
  st.init = true;
  // the beam has been moving a while: let the phosphor remember where
  for (let i = 0; i < 48; i++) {
    advance(st, 125000);
    pass(st, null);
  }
}

function advance(st, us) {
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.p1 = add(st.p1, 300);
  st.p2 = add(st.p2, 720);
  st.p3 = add(st.p3, 1500);
  st.p4 = add(st.p4, 190);
  st.p5 = add(st.p5, 470);
  st.p6 = add(st.p6, 1050);
  st.p7 = add(st.p7, 13000);
  st.p8 = add(st.p8, 180);
  st.p9 = add(st.p9, 227);
  st.pa = add(st.pa, 89);
  st.pb = add(st.pb, 263);
  st.us = us;
  st.fresh = true;
  // where the beam is, in quarter LEDs, and how it leans
  const S = SIN;
  st.px = 128 + ((S[st.p1 >>> 20] * 52 + S[st.p2 >>> 20] * 24 + S[st.p3 >>> 20] * 12) >> 14) + ((S[st.p7 >>> 20] * 2) >> 14);
  st.py = 256 + ((S[st.p4 >>> 20] * 112 + S[st.p5 >>> 20] * 50 + S[st.p6 >>> 20] * 22) >> 14) + ((S[(st.p7 >>> 20) + 700 & 4095] * 2) >> 14);
  const a = 512 + ((S[st.p8 >>> 20] * 700) >> 14);
  st.cq = S[(a + 1024) & 4095] >> 6;
  st.sq = S[a & 4095] >> 6;
  // the lamp drifts nearer and farther from the wall
  const wob = 256 + ((S[st.pa >>> 20] * 56 + S[st.pb >>> 20] * 30) >> 14);
  const r4 = ((36 + ((st.bq * 80) >> 8) + ((st.bq * st.bq * 64) >> 16)) * wob) >> 8;
  const r1 = (r4 * 333) >> 8;
  const r2 = (r4 * 218) >> 8;
  st.ia = Math.floor((255 * 65536) / (r1 * r1));
  st.ib = Math.floor((255 * 65536) / (r2 * r2));
  st.rb = 2 * r1 + 2;
  const breath = 244 + ((S[st.p9 >>> 20] * 10) >> 14);
  st.i0 = ((255 - ((st.bq * 140) >> 8)) * breath) >> 8;
  tables(st, us);
}

function tables(st, us) {
  const sw = Math.min(256, (256 - st.lq) * 2);
  const lw = Math.min(256, st.lq * 2);
  const ag = Math.min(255, (st.aq * 288) >> 8);
  const mult = 12 + ((st.aq * 244) >> 8);
  const dc = [0, 0, 0, 0];
  for (let c = 1; c < 4; c++) {
    const tau = (TAU[c] * mult) >> 6;
    const d = ((us << 8) / tau) | 0;
    dc[c] = clampi(256 - d, 0, 255);
  }
  const day = Math.max(st.dq, st.fv);
  const lkw = (50 * sw + 140 * lw) >> 8;
  st.lkr = (130 * lkw) >> 8;
  st.lkg = (50 * lkw) >> 8;
  st.lkb = (255 * lkw) >> 8;
  for (let w = 0; w < 256; w++) {
    const m = w >> 4;
    const g = w & 15;
    let rf = (SWR[m] * sw + LWR[m] * lw) >> 8;
    if (rf > 255) rf = 255;
    FLT[w] = (rf * GR[g]) >> 8;
    const pg = (((rf * PGN[m]) >> 8) * GR[g]) >> 8;
    PGT[w] = Math.min(255, (pg * ag) >> 6);
    DECT[w] = dc[TCL[m]];
    LKT[w] = (RLT[m] * SH[g]) >> 8;
    for (let c = 0; c < 3; c++) AMB[w * 3 + c] = (((DCOL[m * 3 + c] * day) >> 8) * SH[g]) >> 8;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.lq = Math.floor((v0 + 1) * 128 + 0.5);
  st.bq = Math.floor(v1 * 64 + 0.5);
  st.aq = Math.floor((v2 + 1) * 128 + 0.5);
  st.dq = Math.floor(v3 * 256 + 0.5);
  if (!st.init) init(st);
  const us = Math.min(Math.round(dt * 1e6), 200000);

  // the wall slides now and then
  if (st.pan >= 0) {
    st.pan += us;
    const D = 2400000;
    const u = st.pan >= D ? 4096 : ((st.pan * 4096) / D) | 0;
    const t = (u * u) >> 12;
    const s = (t * (12288 - 2 * u)) >> 12;
    const pos = (st.panLen * s) >> 12;
    let k = pos - st.panDone;
    if (k > 12) k = 12;
    if (k > 0) {
      shiftWall(st, k, st.panDir);
      st.panDone += k;
    }
    if (st.pan >= D && st.panDone >= st.panLen) {
      st.pan = -1;
      st.pw = 5000000 + frac(rnd32(), 11000000);
    }
  } else {
    st.pw -= us;
    if (st.pw <= 0) {
      const a = rnd32();
      st.panLen = 80 + frac(a, 160);
      st.panDir = 1;
      st.panDone = 0;
      st.pan = 0;
    }
  }

  // and a camera flash
  if (st.fa >= 0) {
    st.fa += us;
    const i = st.fa >> 15;
    if (i >= 32) {
      st.fa = -1;
      st.fe = 0;
      st.fv = 0;
      st.fw = 40000000 + frac(rnd32(), 60000000);
    } else {
      st.fe = FEN[i];
      st.fv = i < 6 ? FVN[i] : 0;
    }
  } else {
    st.fw -= us;
    if (st.fw <= 0) {
      st.fa = 0;
      st.fe = 255;
      st.fv = 255;
    }
  }
  advance(st, us);
}

// one pass over the wall: light the beam and the flash on it, let the phosphor remember and forget, and paint
function pass(st, display) {
  const wm = st.wm;
  const ph = st.ph;
  const adv = st.fresh;
  st.fresh = false;
  const e0 = st.fe;
  const px = st.px;
  const py = st.py;
  const cq = st.cq;
  const sq = st.sq;
  const ia = st.ia;
  const ib = st.ib;
  const i0 = st.i0;
  const y0 = Math.max(0, (py - st.rb) >> 2);
  const y1 = Math.min(H - 1, (py + st.rb) >> 2);
  const x0 = Math.max(0, (px - st.rb) >> 2);
  const x1 = Math.min(W - 1, (px + st.rb) >> 2);
  const cq4 = cq * 4;
  const sq4 = sq * 4;
  const lkr = st.lkr;
  const lkg = st.lkg;
  const lkb = st.lkb;
  for (let y = 0; y < H; y++) {
    const dy4 = y * 4 + 2 - py;
    let ux = (2 - px) * cq + dy4 * sq;
    let vx = dy4 * cq - (2 - px) * sq;
    // the beam's box: a row in it, and the xn LEDs of the row from xa
    const xa = y >= y0 && y <= y1 ? x0 : 0;
    const xn = y >= y0 && y <= y1 ? x1 + 1 - x0 : 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const w = wm[i];
      let e = e0;
      if (((x - xa) >>> 0) < xn) {
        const u = ux >> 8;
        const v = vx >> 8;
        const q = ((u * u * ia) >> 16) + ((v * v * ib) >> 16);
        if (q < 1024) {
          const b = (BM[q] * i0) >> 8;
          if (b > e) e = b;
        }
      }
      ux += cq4;
      vx -= sq4;
      let p = ph[i];
      const m = w >> 4;
      if (adv && (e > 0 || p > 0)) {
        let np = (p * DECT[w]) >> 8;
        const pg = (e * PGT[w]) >> 8;
        if (pg > np) np = pg;
        ph[i] = np;
        p = np;
      }
      if (display) {
        let r = AMB[w * 3];
        let g = AMB[w * 3 + 1];
        let b = AMB[w * 3 + 2];
        if (e > 0 || p > 0) {
          let tot = ((e * FLT[w]) >> 8) + p;
          if (tot > 255) tot = 255;
          const lk = (((e * LKT[w]) >> 8) * (255 - tot)) >> 8;
          r += ((FCOL[m * 3] * tot) >> 8) + ((lk * lkr) >> 8);
          g += ((FCOL[m * 3 + 1] * tot) >> 8) + ((lk * lkg) >> 8);
          b += ((FCOL[m * 3 + 2] * tot) >> 8) + ((lk * lkb) >> 8);
        }
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  pass(params.st, display);
}
