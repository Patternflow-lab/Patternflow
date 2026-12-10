// ===== Patternflow pattern =====
// Title:   Blue Whirl
// Family:  whirlfire
// Idea:    A fire whirl stands on a pool of fuel floating on black water, a tall yellow column of soot-glowing flame wound into a helix that wanders and leans and throws spiralling embers, until the fuel burns thin and the vortex breaks down all at once into a small, quiet, soot-free blue cone with a violet ring at its tip, which burns on until a splash of fresh fuel lights the yellow whirl again.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the blue whirl, a fire whirl over water that turns soot-free and blue when its vortex breaks down, reported in 2016 from the University of Maryland (Joseph Chung, Michael Gollner, Elaine Oran and others; names, year and details from memory, not checked); the flame is a noise texture wound round a cylinder that is read once per LED, the water is the flame's own rows turned over; original, pattern round 392
// Round:   392
// ===============================
// @matrix 64x128
// @knobs Spin=-1..1, Fuel=0..4, Draft=-1..1, Breakdown=-1..1
//
// Knob 1: Spin. How hard the vortex turns. At -1 it is a lazy, fat, ragged flame that hardly winds; at 0 a fire whirl with a visible helix; at 1 a tall, thin, fast column with a white core and a swarm of embers.
// Knob 2: Fuel. How much fuel floats on the water. At 0 the pool is a small ring and the flame is low and short-lived; at 2 the ring is wide and the whirl tall; at 4 the pool nearly fills the vessel and the flame stays yellow much longer.
// Knob 3: Draft. Which way the air draws the flame. At -1 the column leans hard to the left and the embers stream left; at 0 it stands upright; at 1 it leans right.
// Knob 4: Breakdown. How far the whirl has broken down into the blue one. At -1 it can never go blue; at 0 it breaks down by itself every half minute or so and is lit again by a splash of fuel; at 1 it is a blue whirl for good.

const W = 64;
const H = 128;
const NPX = W * H;
const WY = 100; // the row of the water surface
const NRF = 28; // rows above the water that the reflection reads
const NE = 56; // embers
const NB = 24; // embers in a burst
const NEV = 6; // events kept
const NRG = 96; // points on a ring
const TWR = 2048000; // a turn of the 128 texel texture in Q4 texels times 1000
const RSEED = 9217;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

// asin(i / 256) in texels of a 128 texel turn, Q4, found by walking the sine table
const ASN = new Int32Array(257);
(function () {
  let j = 0;
  for (let i = 0; i <= 256; i++) {
    const target = i * 64;
    while (j < 256 && SIN[j + 1] <= target) j++;
    let k = j;
    if (j < 256 && target - SIN[j] > SIN[j + 1] - target) k = j + 1;
    ASN[i] = k * 2;
  }
})();

// a tiling 128 by 128 noise, three scales of value noise, stretched to use the whole byte range
const NZ = new Uint8Array(16384);
(function () {
  const oct = (lg, seed, x, y) => {
    const n = 128 >> lg;
    const ix = x >> lg;
    const iy = y >> lg;
    const fx = (x & ((1 << lg) - 1)) << (8 - lg);
    const fy = (y & ((1 << lg) - 1)) << (8 - lg);
    const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
    const sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
    const jx = (ix + 1) & (n - 1);
    const jy = (iy + 1) & (n - 1);
    const a = hash(ix, iy, seed) & 255;
    const b = hash(jx, iy, seed) & 255;
    const c = hash(ix, jy, seed) & 255;
    const d = hash(jx, jy, seed) & 255;
    const p = a + (((b - a) * sx) >> 8);
    const q = c + (((d - c) * sx) >> 8);
    return p + (((q - p) * sy) >> 8);
  };
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      let v = (oct(4, RSEED, x, y) * 128 + oct(3, RSEED + 1, x, y) * 77 + oct(2, RSEED + 2, x, y) * 51) >> 8;
      v = 128 + (((v - 128) * 400) >> 8);
      NZ[y * 128 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
})();

// the two heat palettes, temperature 0..255 to colour: soot-lit orange and the clean blue
const YR = new Int32Array(256);
const YG = new Int32Array(256);
const YB = new Int32Array(256);
const BR = new Int32Array(256);
const BG = new Int32Array(256);
const BB = new Int32Array(256);
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + (((cr[s + 1] - cr[s]) * i) / w | 0);
      og[st[s] + i] = cg[s] + (((cg[s + 1] - cg[s]) * i) / w | 0);
      ob[st[s] + i] = cb[s] + (((cb[s + 1] - cb[s]) * i) / w | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
ramp(YR, YG, YB, [0, 22, 56, 96, 140, 190, 255], [0, 34, 150, 232, 255, 255, 255], [0, 3, 22, 70, 138, 200, 244], [0, 1, 2, 5, 18, 72, 190]);
ramp(BR, BG, BB, [0, 24, 70, 120, 170, 215, 255], [0, 4, 14, 40, 110, 190, 238], [0, 6, 52, 150, 235, 250, 255], [0, 30, 150, 255, 255, 255, 255]);

// the profile across a column, by |u| in Q8 of its radius out to 1.4 of it: a body and a soft edge, and a thin lit shell
const PY = new Int32Array(384);
const PBL = new Int32Array(384);
(function () {
  for (let a = 0; a < 384; a++) {
    const f2 = (a * a) >> 8;
    const f4 = (f2 * f2) >> 8;
    const f6 = (f4 * f2) >> 8;
    PY[a] = Math.floor(65536 / (256 + ((f6 * 670) >> 8)));
    let e = 256;
    if (a > 240) e = a >= 296 ? 0 : Math.floor(((296 - a) * 256) / 56);
    PBL[a] = ((90 + ((f2 * 166) >> 8)) * e) >> 8;
  }
})();

// shapes over the height in Q8 of the flame's own height, 0 at the water to 2 above the tip
const RSY = new Int32Array(512);
const RSB = new Int32Array(512);
const VFY = new Int32Array(512);
const VFB = new Int32Array(512);
const OFS = new Int32Array(512);
const FLR = new Int32Array(512);
(function () {
  for (let q = 0; q < 512; q++) {
    RSY[q] = q <= 256 ? 256 - ((q * q) >> 9) : 0;
    RSB[q] = q <= 256 ? 256 - q : 0;
    VFY[q] = q <= 256 ? 256 - ((q * q) >> 9) - (q >> 3) : (96 * (512 - q)) >> 8;
    VFB[q] = q <= 200 ? 256 : q < 256 ? Math.floor(((256 - q) * 256) / 56) : (70 * (512 - q)) >> 8;
    OFS[q] = q <= 77 ? 0 : q <= 256 ? Math.floor(((q - 77) * 140) / 179) : 140 + (((q - 256) * 40) >> 8);
    FLR[q] = q <= 128 ? 110 - ((q * 110) >> 7) : 0;
  }
})();

// a helical arm: a peak every 256, 96 wide
const ARM = new Int32Array(256);
for (let p = 0; p < 256; p++) {
  const c = p < 128 ? p : 256 - p;
  if (c < 48) {
    const w = 256 - ((c * c * 256) / 2304 | 0);
    ARM[p] = (w * w) >> 8;
  }
}

// light spilling sideways from the column, by LEDs of distance; and the glass at either side
const HALO = new Int32Array(64);
for (let d = 0; d < 64; d++) HALO[d] = Math.floor((256 * 30) / (30 + d * d));
const WALL = new Int32Array(4);
WALL[0] = 40;
WALL[1] = 150;
WALL[2] = 70;
WALL[3] = 0;
// puffs of brightness climbing the column, each its own width, speed, sign and side: a raised cosine
const NPF = 10;
const PGL = new Int32Array(H);
const PGR = new Int32Array(H);
const BUMP = new Int32Array(64);
for (let i = 0; i < 64; i++) BUMP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;
// a slow swell on the water, a gain at every corner of an 8 LED grid of 9 by 5, each two sines at frequencies picked once
const NWN = 45;
const WFQ = new Int32Array(NWN * 2);
const WOF = new Int32Array(NWN * 2);
for (let i = 0; i < NWN * 2; i++) {
  WFQ[i] = 900 + (hash(i, 601, 7) % 4200);
  WOF[i] = hash(i, 602, 7) & 1023;
}
const WGN = new Int32Array(NWN);
const WRW = new Int32Array(9);
// how much of the flame the water gives back, by rows below the surface
const RFL = new Int32Array(NRF);
for (let d = 0; d < NRF; d++) RFL[d] = Math.floor((230 * 60) / (60 + d * 6));

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    spS: 2048, fuS: 2048, drS: 0, bkS: 250,
    mA: 0, mv: 0, mode: 0, nextEv: 0, evK: 0,
    evT: new Int32Array(NEV), evKind: new Int32Array(NEV), evId: new Int32Array(NEV),
    evX: new Int32Array(NEV), evY: new Int32Array(NEV),
    ei: 0,
    rot1: 0, rot2: 0, rise1: 0, rise2: 0, pp: 0,
    vx: 0, vh: 256, vw: 256, vb: 256, tvx: 0, tvh: 256, tvw: 256, tvb: 256,
    em: new Int32Array(NPX),
    fb: new Uint8Array(NRF * W * 3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let i = 0; i < NEV; i++) st.evT[i] = (st.tms - 100000) | 0;
  st.built = true;
}

// every spell stands a little differently: off to one side, taller or squat, fat or thin, brighter or dimmer
function pick(st) {
  const h = hash(st.evK, 31, st.seed);
  st.tvx = ((h & 255) - 128) * 16;
  st.tvh = 205 + ((h >>> 8) & 127);
  st.tvw = 220 + ((h >>> 15) & 63);
  st.tvb = 214 + ((h >>> 21) & 63);
}

function fire(st, t, kind) {
  const e = st.ei;
  st.ei = e + 1 === NEV ? 0 : e + 1;
  st.evT[e] = t | 0;
  st.evKind[e] = kind;
  st.evId[e] = ++st.evK;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const tsp = Math.floor((k1 + 1) * 2048);
  const tfu = Math.floor(k2 * 1024);
  const tdr = Math.floor(k3 * 4096);
  const tbk = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.spS = tsp;
    st.fuS = tfu;
    st.drS = tdr;
    st.bkS = tbk;
    st.nextEv = (t + 9000 + (hash(1, 9, st.seed) % 3000)) >>> 0;
    fire(st, t - 30000, 0);
    pick(st);
    st.vx = st.tvx;
    st.vh = st.tvh;
    st.vw = st.tvw;
    st.vb = st.tvb;
  } else {
    st.spS += ((tsp - st.spS) * ms / 300) | 0;
    st.fuS += ((tfu - st.fuS) * ms / 300) | 0;
    st.drS += ((tdr - st.drS) * ms / 300) | 0;
    st.bkS += ((tbk - st.bkS) * ms / 300) | 0;
    st.vx += ((st.tvx - st.vx) * ms / 1500) | 0;
    st.vh += ((st.tvh - st.vh) * ms / 1500) | 0;
    st.vw += ((st.tvw - st.vw) * ms / 1500) | 0;
    st.vb += ((st.tvb - st.vb) * ms / 1500) | 0;
  }
  const sp = st.spS >> 4;
  const fu = st.fuS >> 4;
  // the whirl's schedule: a yellow spell, a breakdown, a blue spell, a splash of fuel
  if (((t - st.nextEv) | 0) >= 0) {
    const h = hash(st.evK, 5, st.seed);
    if (st.mode === 0) {
      st.mode = 1;
      fire(st, t, 1);
      pick(st);
      st.nextEv = (t + 18000 + (h % 22000)) >>> 0;
    } else {
      st.mode = 0;
      fire(st, t, 0);
      pick(st);
      st.nextEv = (t + 14000 + (h % 20000) + ((fu * 40) | 0)) >>> 0;
    }
  }
  const mT = st.mode ? 256 : 0;
  if (st.mode) {
    st.mA = Math.min(mT, st.mA + ((ms * 100) >> 10));
  } else {
    st.mA = Math.max(mT, st.mA - ((ms * 291) >> 10));
  }
  let mv = st.mA + (st.bkS >> 4);
  mv = mv < 0 ? 0 : mv > 256 ? 256 : mv;
  st.mv = mv;
  const rr = 300 + sp * 3;
  st.rot1 = (st.rot1 + ms * rr) % TWR;
  st.rot2 = (st.rot2 + ((ms * rr * 13) >> 3)) % TWR;
  const rise = 160 + ((sp + fu) >> 2);
  st.rise1 = (st.rise1 + ms * rise) % TWR;
  st.rise2 = (st.rise2 + ((ms * rise * 13) >> 3)) % TWR;
  st.pp = (st.pp + ms * (300 + sp * 2)) % 1024000;
}

// ---- drawing
const CXQ = new Int32Array(H);
const RQ = new Int32Array(H);
const IRQ = new Int32Array(H);
const X0 = new Int32Array(H);
const X1 = new Int32Array(H);
const VHL = new Int32Array(H);
const VHS = new Int32Array(H);
const OFR = new Int32Array(H);
const FLO = new Int32Array(H);
const AR1 = new Int32Array(H);
const AR2 = new Int32Array(H);
const VR1 = new Int32Array(H);
const VR2 = new Int32Array(H);
const HR = new Int32Array(H);
const COL = new Int32Array(256);
const PROF = new Int32Array(384);

function splat(em, xq, yq, r, g, b) {
  const x0 = xq >> 8, y0 = yq >> 8;
  const fx = xq & 255, fy = yq & 255;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const w = ((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8;
    if (w === 0) continue;
    const i = yy * W + xx;
    const v = em[i];
    let rr = (v >>> 20) + ((r * w) >> 8);
    let gg = ((v >>> 10) & 1023) + ((g * w) >> 8);
    let bb = (v & 1023) + ((b * w) >> 8);
    if (rr > 1023) rr = 1023;
    if (gg > 1023) gg = 1023;
    if (bb > 1023) bb = 1023;
    em[i] = (rr << 20) | (gg << 10) | bb;
  }
}

function ring(em, cxq, cyq, rxq, ryq, amp, hotp, r, g, b) {
  for (let k = 0; k < NRG; k++) {
    const ang = (k * 1024 / NRG) | 0;
    const cs = SIN[(ang + 256) & 1023];
    const sn = SIN[ang];
    const hot = 170 + (SIN[(ang * 2 - hotp) & 1023] >> 8);
    const fr = 200 + (sn >> 8);
    const a = (((amp * hot) >> 8) * fr) >> 8;
    splat(em, cxq + ((rxq * cs) >> 14), cyq + ((ryq * sn) >> 14), (r * a) >> 8, (g * a) >> 8, (b * a) >> 8);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const em = st.em;
  const fb = st.fb;
  em.fill(0);
  const mv = st.mv;
  const na = 256 - mv;
  const sp = st.spS >> 4;
  const fu = st.fuS >> 4;
  const dr = st.drS >> 4;

  // the flame's height and the pool's size from the knobs, between the two states
  let hy = 30 + ((sp * 40) >> 8) + ((fu * 26) >> 8);
  const hb = 27 + ((sp * 14) >> 8) + ((fu * 12) >> 8);
  let flare = 0;
  let flash = 0;
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age >= 0 && age < 4000) {
      if (st.evKind[e] === 0) flare += 256 - ((age * 256) >> 12);
      else if (age < 700) flash += 256 - ((age * 256) / 700 | 0);
    }
  }
  flare = flare > 256 ? 256 : flare;
  flash = flash > 256 ? 256 : flash;
  hy += (flare * 16) >> 8;
  let Hf = hy + (((hb - hy) * mv) >> 8);
  const pul = (SIN[phase(t, 2711)] * 3 + SIN[phase(t, 1493)] * 2 + SIN[phase(t, 811)] * 2) >> 7;
  Hf += (Hf * pul) >> 12;
  Hf = (Hf * st.vh) >> 8;
  if (Hf < 20) Hf = 20;
  const ry = 3000 - ((sp * 1500) >> 8) + ((fu * 500) >> 8);
  const rty = (ry * (190 - (sp >> 2))) >> 8;
  const rb = 2250 + sp;
  const rtb = (rb * 92) >> 8;
  let hot = 256 + ((fu * 40) >> 8) + ((sp * 50) >> 8) + ((flare * 50) >> 8) + ((flash * 120) >> 8) + ((mv * 90) >> 8) + ((SIN[phase(t, 1777)] * 36 + SIN[phase(t, 4177)] * 24) >> 14);
  hot = (hot * st.vb) >> 8;
  const wander = (SIN[phase(t, 2311)] * 4 + SIN[phase(t, 3719)] * 3 + SIN[phase(t, 1213)] * 2) >> 6;
  const sway = (SIN[phase(t, 3137)] * 3 + SIN[phase(t, 1913)] * 2 + SIN[phase(t, 5011)]) >> 6;
  const pa = (((700 + sp * 3) * na) + (150 * mv)) >> 8;
  const pp = (st.pp / 1000) | 0;
  const tw = 10 + ((sp * 14) >> 8);
  const armamt = (((130 + (sp >> 2)) * na) + (90 * mv)) >> 8;
  const rot1 = (st.rot1 / 1000) | 0;
  const rot2 = (st.rot2 / 1000) | 0;
  const rise1 = (st.rise1 / 1000) | 0;
  const rise2 = (st.rise2 / 1000) | 0;

  // the colours and the column's profile, mixed by how blue it is
  const dip = (mv * na * 90) >> 14;
  for (let i = 0; i < 256; i++) {
    const r = (YR[i] * na + BR[i] * mv) >> 8;
    const g = (((YG[i] * na + BG[i] * mv) >> 8) * (256 - dip)) >> 8;
    const b = (YB[i] * na + BB[i] * mv) >> 8;
    COL[i] = (r << 16) | (g << 8) | b;
  }
  for (let i = 0; i < 384; i++) PROF[i] = (PY[i] * na + PBL[i] * mv) >> 8;
  const wam = 128 + (na >> 1);
  const wtr = (256 * na + 140 * mv) >> 8;
  const wtg = (150 * na + 220 * mv) >> 8;
  const wtb = (60 * na + 256 * mv) >> 8;
  const hcr = (170 * na + 40 * mv) >> 8;
  const hcg = (70 * na + 80 * mv) >> 8;
  const hcb = (14 * na + 230 * mv) >> 8;

  for (let h = 0; h <= WY; h++) {
    PGL[h] = 256;
    PGR[h] = 256;
  }
  for (let k = 0; k < NPF; k++) {
    const hk = hash(k, 91, st.seed);
    const per = 2600 + (hk & 2047);
    const tt = (t + ((hk >>> 11) & 8191)) >>> 0;
    const ep = Math.floor(tt / per);
    const age = tt - ep * per;
    const hj = hash(ep, k, st.seed + 9);
    const env = SIN[((age * 512) / per) | 0] >> 6;
    const A = ((((hj & 255) - 128) * 3 * env) >> 9);
    const vel = 10 + ((hj >>> 8) & 15);
    const hp = ((age * vel) / 1000) | 0;
    const w = 6 + ((hj >>> 12) & 7) * 2;
    const inv = ((64 * 256) / w) | 0;
    const bias = (((((hj >>> 16) & 255) - 128) * 3) >> 1);
    const AL = (A * (256 + bias)) >> 8;
    const AR = (A * (256 - bias)) >> 8;
    const lo = hp - w + 1 < 0 ? 0 : hp - w + 1;
    const hi = hp + w - 1 > WY ? WY : hp + w - 1;
    for (let h = lo; h <= hi; h++) {
      const d = h > hp ? h - hp : hp - h;
      const bm = BUMP[(d * inv) >> 8];
      PGL[h] += (AL * bm) >> 8;
      PGR[h] += (AR * bm) >> 8;
    }
  }

  for (let i = 0; i < NWN; i++) {
    WGN[i] = 256 + ((SIN[(phase(t, WFQ[i * 2]) + WOF[i * 2]) & 1023] * 90 + SIN[(phase(t, WFQ[i * 2 + 1]) + WOF[i * 2 + 1]) & 1023] * 50) >> 14);
  }

  // each row of the column: where its middle is, how wide, how bright, and where to read the texture
  for (let y = 0; y < H; y++) {
    if (y > WY) {
      HR[y] = 0;
      X0[y] = 1;
      X1[y] = 0;
      continue;
    }
    const h = WY - y;
    let s = ((h * 256) / Hf) | 0;
    if (s > 511) s = 511;
    const sn = s > 256 ? 256 : s;
    const ryv = rty + (((ry - rty) * RSY[s]) >> 8);
    const rbv = rtb + (((rb - rtb) * RSB[s]) >> 8);
    let R = ryv + (((rbv - ryv) * mv) >> 8);
    if (s > 256) R += ((s - 256) * R) >> 9;
    R = (R * st.vw) >> 8;
    if (R < 256) R = 256;
    const lean = (((dr * ((sn * sn) >> 8)) * 18) >> 8) + ((sway * ((sn * sn) >> 8)) >> 8);
    const prec = (((SIN[(pp - h * 9) & 1023] * pa) >> 14) * sn) >> 8;
    let cx = (32 << 8) + wander + st.vx + ((dr * 1200) >> 8) + lean + prec;
    cx = cx < (6 << 8) ? (6 << 8) : cx > (57 << 8) ? (57 << 8) : cx;
    CXQ[y] = cx;
    RQ[y] = R;
    IRQ[y] = (16777216 / R) | 0;
    const half = (R * 358) >> 8;
    const a0 = (cx - half) >> 8;
    const a1 = (cx + half) >> 8;
    X0[y] = a0 < 0 ? 0 : a0;
    X1[y] = a1 > W - 1 ? W - 1 : a1;
    const vf = (VFY[s] * na + VFB[s] * mv) >> 8;
    const gl = PGL[h] < 60 ? 60 : PGL[h] > 520 ? 520 : PGL[h];
    const gr = PGR[h] < 60 ? 60 : PGR[h] > 520 ? 520 : PGR[h];
    const vb0 = (vf * hot) >> 8;
    const vhl = (vb0 * gl) >> 8;
    const vhr = (vb0 * gr) >> 8;
    VHL[y] = vhl;
    VHS[y] = X1[y] >= X0[y] ? (((vhr - vhl) << 8) / (X1[y] - X0[y] + 1)) | 0 : 0;
    OFR[y] = (OFS[s] * na) >> 8;
    FLO[y] = FLR[s];
    AR1[y] = rot1 + tw * h;
    AR2[y] = rot2 + 2 * tw * h + 800;
    VR1[y] = h * 7 - rise1;
    VR2[y] = h * 13 - rise2;
    const hr = (((vf * R) >> 11) * ((gl + gr) >> 1)) >> 8;
    HR[y] = hr > 255 ? 255 : hr;
  }

  // the pool on the water, and the splash of fresh fuel and the shock of a breakdown
  const bx = CXQ[WY];
  let rpx = ((RQ[WY] * 300) >> 8) + (fu << 2);
  rpx += (SIN[phase(t, 2017)] * rpx) >> 16;
  const rrx = (rpx * na + (1920 * mv)) >> 8;
  ring(em, bx, WY << 8, rrx, rrx >> 2, 150 + (fu >> 2) + ((mv * 40) >> 8), (t >> 3) & 1023, (230 * na + 60 * mv) >> 8, (150 * na + 150 * mv) >> 8, (40 * na + 255 * mv) >> 8);
  const tx = CXQ[(WY - Hf) < 0 ? 0 : WY - Hf];
  if (mv > 30) {
    ring(em, tx, (WY - Hf) << 8, 2300 + (sp << 2), 700, ((mv - 30) * 480) >> 8, (t >> 2) & 1023, 230, 160, 255);
  }
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age >= 0 && age < 2200) {
      const rad = 800 + age * 8;
      const am = ((256 - ((age * 256) / 2200 | 0)) * 120) >> 8;
      if (st.evKind[e] === 0) ring(em, bx, WY << 8, rad, rad >> 2, am, 0, 255, 220, 120);
      else ring(em, bx, WY << 8, rad, rad >> 2, am, 0, 160, 190, 255);
    }
  }

  // the embers, each a function of its own clock
  const dens = ((na * (60 + (sp >> 2) + (fu >> 2))) >> 8);
  for (let i = 0; i < NE; i++) {
    const hi = hash(i, 77, st.seed);
    const per = 1100 + (hi & 1023);
    const off = (hi >>> 10) & 8191;
    const tt = (t + off) >>> 0;
    const ep = Math.floor(tt / per);
    const age = tt - ep * per;
    const life = per - 150;
    if (age >= life) continue;
    const hj = hash(ep, i, st.seed + 5);
    if (((hj >>> 8) & 255) >= dens) continue;
    for (let tr = 0; tr < 3; tr++) {
      const a = age - tr * 70;
      if (a < 0) break;
      const row = WY - (((a * (6 + (hj & 7))) >> 8) + ((a * a) >> 17));
      if (row < 0) break;
      const rho = 90 + ((hj >>> 16) & 127) + (a >> 4);
      const ang = ((hj >>> 4) & 1023) + ((a * (300 + sp * 2)) >> 10);
      const R = RQ[row];
      const xq = CXQ[row] + ((((R * rho) >> 8) * SIN[ang & 1023]) >> 14) + ((dr * ((a * a) >> 12)) >> 6);
      const yq = (WY << 8) - (((a * (6 + (hj & 7))) >> 0) + ((a * a) >> 9));
      const te = 255 - ((a * 255) / life | 0);
      const front = 200 + (SIN[(ang + 256) & 1023] >> 9);
      let amp = (((na * te) >> 8) * front) >> 8;
      amp = (amp * (tr === 0 ? 256 : tr === 1 ? 150 : 70)) >> 8;
      splat(em, xq, yq, (YR[te] * amp) >> 8, (YG[te] * amp) >> 8, (YB[te] * amp) >> 8);
    }
  }

  // the panel
  for (let y = 0; y < H; y++) {
    if (y <= WY) {
      const hr = HR[y];
      const cxi = CXQ[y] >> 8;
      const x0 = X0[y];
      const x1 = X1[y];
      const irq = IRQ[y];
      const cxq = CXQ[y];
      const vhl = VHL[y];
      const vhs = VHS[y];
      const ofr = OFR[y];
      const flo = FLO[y];
      const ar1 = AR1[y];
      const ar2 = AR2[y];
      const rowA = ((VR1[y] >> 4) & 127) << 7;
      const rowB = ((VR2[y] >> 4) & 127) << 7;
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0;
        if (hr > 0) {
          const d = x > cxi ? x - cxi : cxi - x;
          const hh = (hr * HALO[d]) >> 8;
          r = (hh * hcr) >> 9;
          g = (hh * hcg) >> 9;
          b = (hh * hcb) >> 9;
          if (x < 4 || x > 59) {
            const wl = (hr * WALL[x < 4 ? x : 63 - x]) >> 9;
            r += (wl * hcr) >> 8;
            g += (wl * hcg) >> 8;
            b += (wl * hcb) >> 8;
          }
        }
        if (x >= x0 && x <= x1) {
          const u = (((x << 8) - cxq) * irq) >> 16;
          const au = u < 0 ? -u : u;
          const a = u < 0 ? -ASN[au > 256 ? 256 : au] : ASN[au > 256 ? 256 : au];
          const n1 = NZ[rowA | (((a + ar1) >> 4) & 127)];
          const n2 = NZ[rowB | ((((a << 1) + ar2) >> 4) & 127)];
          const nz = (n1 * 150 + n2 * 106) >> 8;
          const nzc = 128 + (((nz - 128) * (na + 70)) >> 8);
          let nzm = flo + ((nzc * (256 - flo)) >> 8) + ((ARM[((((a + ar1) * 2) >> 3)) & 255] * armamt) >> 8);
          nzm = nzm > 255 ? 255 : nzm;
          const v = nzm - ofr;
          if (v > 0 && au < 384) {
            const vht = vhl + ((vhs * (x - x0)) >> 8);
            let T = (((v * PROF[au]) >> 8) * vht) >> 8;
            T = T > 255 ? 255 : T;
            const c = COL[T];
            r += c >> 16;
            g += (c >> 8) & 255;
            b += c & 255;
          }
        }
        const e = em[y * W + x];
        if (e !== 0) {
          r += e >>> 20;
          g += (e >>> 10) & 1023;
          b += e & 1023;
        }
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        if (y > WY - NRF) {
          const o = ((y - (WY - NRF + 1)) * W + x) * 3;
          fb[o] = r;
          fb[o + 1] = g;
          fb[o + 2] = b;
        }
        display.setPixel(x, y, r, g, b);
      }
    } else {
      const dd = y - WY;
      const refl = RFL[dd - 1];
      const wb = (dd - 1) >> 3;
      const wf = ((dd - 1) & 7) << 5;
      for (let i = 0; i < 9; i++) WRW[i] = WGN[wb * 9 + i] + (((WGN[wb * 9 + 9 + i] - WGN[wb * 9 + i]) * wf) >> 8);
      for (let x = 0; x < W; x++) {
        const sh = (((SIN[(x * 37 + dd * 61 + (t >> 4)) & 1023] * dd) >> 8) * wam) >> 16;
        let xs = x + sh;
        xs = xs < 0 ? 0 : xs > W - 1 ? W - 1 : xs;
        const o = ((WY - dd - (WY - NRF + 1)) * W + xs) * 3;
        const md = 200 + (SIN[(dd * 61 + x * 9 - (t >> 3)) & 1023] >> 9) + (SIN[(dd * 140 + x * 3 - (t >> 3)) & 1023] >> 8);
        const wx = x >> 3;
        const wg = WRW[wx] + (((WRW[wx + 1] - WRW[wx]) * ((x & 7) << 5)) >> 8);
        const rf = (((refl * md) >> 8) * wg) >> 8;
        let r = (fb[o] * rf) >> 8;
        let g = (fb[o + 1] * rf) >> 8;
        let b = (fb[o + 2] * rf) >> 8;
        r = (r * wtr) >> 8;
        g = (g * wtg) >> 8;
        b = (b * wtb) >> 8;
        const e = em[y * W + x];
        if (e !== 0) {
          r += e >>> 20;
          g += (e >>> 10) & 1023;
          b += e & 1023;
        }
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        display.setPixel(x, y, r, g, b);
      }
    }
  }
}
