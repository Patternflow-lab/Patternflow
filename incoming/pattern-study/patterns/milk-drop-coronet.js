// ===== Patternflow pattern =====
// Title:   Milk-Drop Coronet
// Family:  highspeed
// Idea:    A drop of milk falls the height of a dark studio into a pool and a strobe freezes what follows in slow motion: the pool throws up a thin crown wall that spreads and flares, rolls its rim into a ring of fingers whose beads pinch off and fly, then closes over a column that climbs from the middle and sheds its own drop, all shaded as a milky sheet under a lamp that swings from the front to behind the splash, over a drifting gel-coloured backdrop that the rings running out over the glossy pool bend.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Harold Edgerton's strobe photograph of a milk drop, the Coronet (1957, from memory); the crown, fingers and jet are closed forms in the splash's own time, original, pattern round 385
// Round:   387
// ===============================
// @matrix 64x128
// @knobs Height=-1..1, Pool=0..4, Gel=-1..1, Lamp=-1..1
//
// Knob 1: Height. How far the drop fell. At -1 it lands gently and the pool only rings and tosses up a short column; at 0, the opening, a clean crown stands with a few fingers and beads; at 1 a tall, wide crown throws a ring of beads far out.
// Knob 2: Pool. How deep the milk is. At 0 a film lets the crown spread wide and low with no column; at 2, the opening, a medium pool; at 4 a deep one throws a tall column that sheds a drop from its tip.
// Knob 3: Gel. The lights behind the splash. At -1 they are nearly out and the splash stands in the dark; at 0, the opening, two gels turn slowly round a wheel of colours; at 1 they burn brighter and their colours sit a third of the way round the wheel.
// Knob 4: Lamp. Where the light is. At -1 it stands by the camera and the splash is lit flat; at 0, the opening, it is to the left and the crown is modelled with a shadow on its right; at 1 it is behind the splash, which glows from within with a bright rim, and its reflection runs down the pool.

const W = 64;
const H = 128;
const CXQ = 32 * 256; // the middle column, Q8 LEDs
const YCQ = 106 * 256; // the row the splash sits on, Q8
const YH = 93; // where the backdrop's wash settles, and where the far edge of the pool is at the opening
const QV = 46; // sine of the camera's tilt, Q8
const ND = 48; // droplets
const NR = 10; // ripples
const NFM = 28; // fingers at most
const NRG = 64; // rings of a surface
const G = 68352; // gravity, Q8 LEDs a second squared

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

// ---- tables that never change ----
const COSN = new Int32Array(257); // the cosine of an angle whose sine is n/256, Q8
const C1T = new Int32Array(512); // 256 over the square root of one plus a slope squared, by slope in Q8
const BLOBT = new Uint8Array(257); // a soft blob, by squared distance over squared radius in Q8
const EXPT = new Int32Array(160); // 256 e to the minus k over 32
const WAV = new Int32Array(256); // a ring's profile across its width, 16ths of an LED from 4 LEDs in front to 12 behind
const ASN = new Uint16Array(257); // the turn, in 1024ths, whose sine is n/256, up to a quarter
const SQT = new Uint16Array(1407); // the root of a squared distance over 64, for a ball's edge
const DT2 = new Uint16Array(64 * 41); // distance on the pool in 16ths of an LED, by columns across and rows down
const RIMT = new Int32Array(257); // how much an edge catches a lamp behind it, by the cosine of its slope
const MR = new Uint8Array(256); // milk by brightness
const MG = new Uint8Array(256);
const MB = new Uint8Array(256);
const GR = new Uint8Array(256); // gel by position along the gel scale
const GG = new Uint8Array(256);
const GB = new Uint8Array(256);

// ---- the picture a frame builds ----
const AP = new Uint8Array(W * H); // how much milk is on an LED
const SP = new Uint8Array(W * H); // and how bright it is
const RZ = new Int32Array(NRG); // the rings of the crown, height, radius and opacity
const RH = new Int32Array(NRG);
const RA = new Int32Array(NRG);
const JZ = new Int32Array(NRG); // and of the column
const JH = new Int32Array(NRG);
const JA = new Int32Array(NRG);
const ROWR = new Int32Array(H); // the backdrop's colour down a column of it
const ROWG = new Int32Array(H);
const ROWB = new Int32Array(H);
const DXB = new Int32Array(3 * W); // each blob's squared distance across, Q16 of its radius
const DYB = new Int32Array(3 * H); // and down
const BCR = new Int32Array(3); // each blob's colour
const BCG = new Int32Array(3);
const BCB = new Int32Array(3);
const BG = new Uint8Array(W * H * 3); // the backdrop, a strip of it made each frame
const DXF = new Int32Array(W); // the lamp's glare on the pool, squared distance across and down in Q16
const DYF = new Int32Array(H);
const YM = new Int32Array(H); // the row of the backdrop a pool row reflects
const FRS = new Int32Array(H); // how much of the backdrop a pool row reflects, Q8
const HR = new Int32Array(W); // the pool's height across the row being drawn
const ACT = new Int32Array(NR); // the ripples alive in this frame
const AKX = new Int32Array(NR);
const AKY = new Int32Array(NR);
const ARK = new Int32Array(NR);
const AAM = new Int32Array(NR);

// ---- state that follows the clock ----
const RPX = new Int32Array(NR);
const RPY = new Int32Array(NR);
const RPT = new Int32Array(NR);
const RPA = new Int32Array(NR);
const RPC = new Int32Array(NR);
const RPL = new Int32Array(NR);
const DPT = new Int32Array(ND);
const DPX = new Int32Array(ND);
const DPY = new Int32Array(ND);
const DPZ = new Int32Array(ND);
const DVX = new Int32Array(ND);
const DVY = new Int32Array(ND);
const DVZ = new Int32Array(ND);
const DPR = new Int32Array(ND);
const DON = new Uint8Array(ND);
const FJ = new Int32Array(NFM); // each finger's own start, length and turn
const FL = new Int32Array(NFM);
const FP = new Int32Array(NFM);

// what the knobs make of the picture, set once a frame
let E = 128, DP = 128, FLU = 128, GI = 256, GOFF = 0;
let LX = 0, LY = 0, LZ = 128, BL = 0, FGW = 0;
let RGR = 0, RGN = 8; // where the first finger stands and how many there are, for the wall's flutes
let CRG = 0, CRM = 0, CZM = 0, CTC = 1000, CLF = 0, CRB = 0, CRR = 0, CZR = 0, CU = 0;
let JZM = 0, JTL = 1000, JR0 = 0, JT0 = 500;
let CR = 0, CG = 0, CB = 0;
let PY = YH; // the far edge of the pool this frame
let FILM = 0; // how much of the pool's surface is a milky film, 0 to 200
let CAS = 256; // how opaque the crown's wall is, Q8: a thin liquid lets the light through

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// value noise along a clock: p is a phase in Q16 cells that wraps with the 32-bit clock, 0 to 255
function nz1(p, s) {
  const u = p >>> 0;
  const i = u >>> 16;
  let f = (u & 0xffff) >> 8;
  f = (f * f * (768 - 2 * f)) >> 16;
  const a = hash(i, 0, s) & 255, b = hash((i + 1) & 0xffff, 0, s) & 255;
  return (a * (256 - f) + b * f) >> 8;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function smooth(v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

// piecewise linear through keys [x, r, g, b] ascending
function ramp(keys, x) {
  if (x <= keys[0][0]) { CR = keys[0][1]; CG = keys[0][2]; CB = keys[0][3]; return; }
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const k0 = keys[i - 1], k1 = keys[i];
      const f = ((x - k0[0]) * 256 / (k1[0] - k0[0])) | 0;
      CR = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      CG = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      CB = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  const k = keys[keys.length - 1];
  CR = k[1]; CG = k[2]; CB = k[3];
}

const MILK = [[0, 8, 8, 16], [60, 56, 56, 82], [120, 150, 146, 164], [180, 226, 216, 218], [230, 255, 246, 230], [255, 255, 254, 244]];
const GEL = [[0, 0, 110, 140], [42, 16, 52, 190], [84, 100, 34, 180], [126, 190, 26, 120], [168, 214, 128, 30], [212, 90, 160, 40], [255, 0, 110, 140]]; // a wheel: it ends where it starts

function buildTables() {
  for (let n = 0; n <= 256; n++) COSN[n] = isqrt(65536 - n * n);
  for (let m = 0; m < 512; m++) C1T[m] = (65536 / isqrt(65536 + m * m)) | 0;
  for (let t = 0; t <= 256; t++) BLOBT[t] = (((256 - t) * (256 - t)) >> 8) > 255 ? 255 : ((256 - t) * (256 - t)) >> 8;
  for (let c = 0; c <= 256; c++) RIMT[c] = ((256 - c) * (256 - c)) >> 8;
  let e = 65536;
  for (let k = 0; k < 160; k++) {
    EXPT[k] = e >> 8;
    e = ((e >> 2) * 63520) >> 14;
  }
  // a ring on the pool: a crest in front, then a trough and smaller crests behind, dying away
  for (let i = 0; i < 256; i++) {
    const u = i - 64; // 16ths of an LED
    let v;
    if (u < 0) {
      const k = ((u * u * 2) / 49) | 0;
      v = k < 160 ? EXPT[k] : 0;
    } else {
      const ph = ((u * 1024) / 60) | 0;
      const c = SIN[(ph + 256) & 1023];
      const k = ((u * 32) / 80) | 0;
      v = (c * (k < 160 ? EXPT[k] : 0)) >> 14;
    }
    WAV[i] = v;
  }
  for (let x = 0; x < W; x++) DXF[x] = (((x - 32) * (x - 32)) << 16) / (54 * 54) | 0;
  for (let y = 0; y < H; y++) DYF[y] = (((y - 120) * (y - 120)) << 16) / (26 * 26) | 0;
  for (let n = 0, ph = 0; n <= 256; n++) {
    while (ph < 256 && (SIN[ph] >> 6) < n) ph++;
    ASN[n] = ph;
  }
  for (let i = 0; i < 1407; i++) SQT[i] = isqrt((i << 6) + 32);
  for (let dy = 0; dy < 41; dy++) {
    for (let dx = 0; dx < 64; dx++) DT2[dy * 64 + dx] = isqrt(dx * dx * 256 + dy * dy * 7921);
  }
  for (let i = 0; i < 256; i++) {
    ramp(MILK, i); MR[i] = CR; MG[i] = CG; MB[i] = CB;
    ramp(GEL, i); GR[i] = CR; GG[i] = CG; GB[i] = CB;
  }
}

function newState() {
  return {
    built: false,
    tms: 0, tr: 0,
    dropOn: 0, dropT0: 0, dropTf: 1000, dropA: 1400, dropX: 0, nextRel: 0,
    evOn: 0, evT0: 0, evA: 1400, evX: 0, evN: 0, evRot: 0, evK: 256, evJ: 256, evFl: 128, evNF: 10, evMask: 0, evF1: 0, evF2: 0, evPin: 0, evRip: 0,
    rpn: 0, dpn: 0,
    bgN: 0, bgOn: 0,
  };
}

// a ring on the pool: a deeper pool runs it faster and higher, a thin liquid lets it ring on
function addRipple(st, xq, yq, amp, spd, life, t0) {
  const k = st.rpn;
  st.rpn = (st.rpn + 1) % NR;
  RPX[k] = xq;
  RPY[k] = yq;
  RPA[k] = (amp * (150 + ((DP * 212) >> 8))) >> 8;
  RPC[k] = (spd * (140 + ((DP * 232) >> 8))) >> 8;
  RPL[k] = (life * (150 + ((FLU * 212) >> 8))) >> 8;
  RPT[k] = t0;
}

function addDroplet(st, x, y, z, vx, vy, vz, r, t0) {
  const k = st.dpn;
  st.dpn = (st.dpn + 1) % ND;
  DPT[k] = t0; DPX[k] = x; DPY[k] = y; DPZ[k] = z; DVX[k] = vx; DVY[k] = vy; DVZ[k] = vz; DPR[k] = r; DON[k] = 1;
}

// the arch of a crown's rim or a column's tip over its life, u in Q8 of the life, Q14
function arch(u) {
  if (u <= 0 || u >= 256) return 0;
  const s = (isqrt(u << 8) + u) >> 1;
  return SIN[s * 2];
}

export function setup(params) {
  params.st = newState();
  RPA.fill(0);
  DON.fill(0);
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables();
  const st = params.st;
  st.tms = 0;
  st.dropOn = 1;
  st.dropA = 1500 + (rnd() % 300);
  st.dropX = 0;
  st.dropTf = 940;
  st.dropT0 = 1650 - 940;
  st.nextRel = 1 << 30;
  st.built = true;
}

// the crown, fingers and column this frame, from the splash's own time
function crownGeom(st, t) {
  const a = st.evA;
  CRM = ((a * (597 + ((E * 855) >> 8))) >> 8);
  CRM = (CRM * (300 - ((DP * 130) >> 8))) >> 8;
  if (CRM > 28 * 256) CRM = 28 * 256;
  CZM = (CRM * (120 + ((E * 380) >> 8))) >> 8;
  CZM = (CZM * (190 + ((DP * 140) >> 8))) >> 8;
  if (CZM > 60 * 256) CZM = 60 * 256;
  CTC = ((900 + ((E * 700) >> 8)) * (360 - ((FLU * 160) >> 8))) >> 8;
  CTC = (CTC * st.evK) >> 8;
  let ef = ((E - 30) * 256 / 110) | 0;
  ef = ef < 0 ? 0 : ef > 256 ? 256 : ef;
  CRG = (26 * ef) >> 8;
  CLF = (((CZM * ef) >> 8) * 115) >> 8;
  CLF = (CLF * (200 + ((FLU * 110) >> 8))) >> 8;
  const tau = ((t - st.evT0) | 0);
  CU = ((tau * 256) / CTC) | 0;
  const u = CU < 0 ? 0 : CU > 256 ? 256 : CU;
  CZR = (CZM * arch(u)) >> 14;
  const sg = isqrt(u << 8);
  const r1 = (a * 282) >> 8;
  const ropen = r1 + (((CRM - r1) * sg) >> 8);
  let cf = ((u - 110) * 256 / 146) | 0;
  cf = cf < 0 ? 0 : cf > 256 ? 256 : cf;
  const cfq = (cf * cf) >> 8;
  CRR = ropen - ((((ropen * cfq) >> 8) * 77) >> 8);
  const b1 = (a * 269) >> 8;
  CRB = b1 + ((((CRM * 140) >> 8) - b1) * sg >> 8);
  JTL = ((1100 + ((DP * 500) >> 8)) * (340 - ((FLU * 120) >> 8))) >> 8;
  JTL = (JTL * st.evK) >> 8;
  JT0 = CTC >> 1;
  let f = 64 + (((((DP * 2355) >> 8) * (102 + ((E * 154) >> 8))) >> 8));
  JZM = (((a * f) >> 8) * st.evJ) >> 8;
  if (JZM > 56 * 256) JZM = 56 * 256;
  JR0 = (a * (118 + ((DP * 38) >> 8))) >> 8;
}

function fingerGrow(i, u) {
  const g = (((u - 24 - (FJ[i] >> 3)) * 256) / 80) | 0;
  return g < 0 ? 0 : g > 256 ? 256 : g;
}

// where finger i's tip is, in globals
let TPX = 0, TPY = 0, TPZ = 0, TPL = 0, TPS = 0, TPC = 0;
function fingerTip(st, i) {
  const nF = st.evNF;
  const ph = (st.evRot + (((i * 1024) / nF) | 0) + FP[i]) & 1023;
  TPS = SIN[ph]; TPC = SIN[(ph + 256) & 1023];
  const g = fingerGrow(i, CU);
  let len = (((CLF * FL[i]) >> 8) * g) >> 8;
  const ud = 100 + (FJ[i] >> 1);
  if (E >= 100 && CU >= ud) len = len >> 2;
  TPL = len;
  const rr = CRR + ((len * 115) >> 8);
  TPX = st.evX + ((rr * TPS) >> 14);
  TPY = (rr * TPC) >> 14;
  TPZ = CZR + ((len * 230) >> 8);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) | 0;
  const t = st.tms;

  E = 128 + Math.floor(k1 * 127);
  E = E < 1 ? 1 : E > 255 ? 255 : E;
  DP = Math.floor(k2 * 64);
  FLU = st.evFl;
  GI = k3 < 0 ? 256 + Math.floor(k3 * 192) : 256 + Math.floor(k3 * 144);
  GOFF = Math.floor(k3 * 80);
  // a film of milk covers a strip of the table, a deep pool the lower third of the picture
  PY = 104 - ((DP * 26) >> 8);
  FILM = ((((((256 - DP) * (256 - DP)) >> 8) * (256 - DP)) >> 8) * 200) >> 8;
  CAS = FLU > 128 ? 256 - (((FLU - 128) * 165) >> 7) : 256;
  for (let y = PY; y < H; y++) {
    YM[y] = PY - (((y - PY) * 282) >> 8);
    FRS[y] = 236 - (((y - PY) * 86) / (H - 1 - PY) | 0);
  }
  const la = Math.floor(k4 * 128);
  const ci = la <= 0 ? 156 + ((la * 156) >> 7) : 156 + ((la * 355) >> 7);
  const ai = ci & 1023;
  LX = -(((SIN[ai] >> 6) * 222) >> 8);
  LY = ((SIN[(ai + 256) & 1023] >> 6) * 222) >> 8;
  LZ = 128;
  let bt = (((ci - 280) * 256) / 200) | 0;
  bt = bt < 0 ? 0 : bt > 256 ? 256 : bt;
  BL = (bt * bt * (768 - 2 * bt)) >> 16;
  let ft = (((120 - ci) * 256) / 120) | 0;
  ft = ft < 0 ? 0 : ft > 256 ? 256 : ft;
  FGW = (ft * ft * (768 - 2 * ft)) >> 16;

  // the drop is let go, falls and lands
  if (!st.dropOn && ((t - st.nextRel) | 0) >= 0) {
    st.dropOn = 1;
    st.dropT0 = st.nextRel;
    st.dropA = 1300 + (rnd() % 600);
    st.dropX = ((rnd() % 17) - 8) * 256;
    st.dropTf = 1150 - ((E * 420) >> 8);
  }
  if (st.dropOn && ((t - st.dropT0 - st.dropTf) | 0) >= 0) {
    st.dropOn = 0;
    st.evOn = 1;
    st.evT0 = st.dropT0 + st.dropTf;
    st.evA = st.dropA;
    st.evX = CXQ + st.dropX;
    st.evRot = rnd() & 1023;
    st.evK = 222 + (rnd() % 69);
    st.evJ = 205 + (rnd() % 100);
    st.evFl = 40 + (rnd() % 176);
    if (st.evN === 0) { st.evK = 256; st.evJ = 256; st.evFl = 128; } // the first splash is plain milk
    st.evN = (st.evN + 1) | 0;
    FLU = st.evFl;
    st.evNF = 7 + ((FLU * 18) >> 8);
    for (let i = 0; i < NFM; i++) {
      FJ[i] = rnd() & 255;
      FL[i] = 150 + (rnd() % 106);
      FP[i] = (rnd() % 41) - 20;
    }
    st.evMask = 0; st.evF1 = 0; st.evF2 = 0; st.evPin = 0;
    st.nextRel = st.evT0 + 1200 + (rnd() % 900);
    addRipple(st, st.evX, YCQ, 230, 4600, 2600, st.evT0);
  }

  if (st.evOn) {
    crownGeom(st, t);
    const tau = (t - st.evT0) | 0;
    if (!st.evF1 && CU >= 128) {
      st.evF1 = 1;
      addRipple(st, st.evX, YCQ, 170, 3800, 2400, st.evT0 + (CTC >> 1));
    }
    if (!st.evF2 && tau >= JT0 + JTL) {
      st.evF2 = 1;
      addRipple(st, st.evX, YCQ, 120, 3000, 2000, st.evT0 + JT0 + JTL);
    }
    // fingers let go of their beads
    if (E >= 100 && CU < 256) {
      for (let i = 0; i < st.evNF; i++) {
        if ((st.evMask >> i) & 1) continue;
        const ud = 100 + (FJ[i] >> 1);
        if (CU >= ud) {
          st.evMask |= 1 << i;
          fingerTip(st, i);
          const vr = 7680 + (rnd() % 10240);
          const vzz = 8960 + E * 40 + (rnd() % 5120);
          addDroplet(st, TPX, TPY, TPZ, (vr * TPS) >> 14, (vr * TPC) >> 14, vzz, 230 + ((255 - FLU) >> 2), t);
        }
      }
    }
    // the column sheds a drop from its tip
    const tj = (tau - JT0) | 0;
    if (!st.evPin && DP > 90 && E > 60 && tj >= ((JTL * 108) >> 8)) {
      st.evPin = 1;
      const uj = ((tj * 256) / JTL) | 0;
      const zt = (JZM * arch(uj)) >> 14;
      addDroplet(st, st.evX, 0, zt, 0, 0, 15360, (JR0 * 230) >> 8, t);
    }
    if ((tau - JT0 - JTL) > 0 && CU >= 256) st.evOn = 0;
  }

  // droplets fly and land
  for (let k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const age = (t - DPT[k]) | 0;
    const z = DPZ[k] + (((DVZ[k] * age) / 1000) | 0) - (((G * (((age * age) / 1000) | 0)) / 2000) | 0);
    if (z <= 0 && age > 0) {
      DON[k] = 0;
      const x = DPX[k] + (((DVX[k] * age) / 1000) | 0);
      const y = DPY[k] + (((DVY[k] * age) / 1000) | 0);
      addRipple(st, x, YCQ + ((QV * y) >> 8), 50 + (DPR[k] >> 2), 3200, 1500, t);
    }
  }

  // the backdrop's gels drift and the lamp's glow rises as it swings behind
  const ph = Math.imul(t, 5) >>> 2;
  const bx0 = 4 + ((nz1(ph >>> 1, 93) * 28) >> 8);
  const bx1 = 60 - ((nz1(ph >>> 1, 94) * 28) >> 8);
  const by0 = 30 + ((nz1(ph >>> 1, 95) * 50) >> 8);
  const by1 = 36 + ((nz1(ph >>> 1, 96) * 50) >> 8);
  // the two gels turn round the wheel, one in 88 seconds and one in 132, so no two minutes of it look alike
  const ga = ((Math.imul(t, 48806) >>> 24) + GOFF) & 255;
  const gb = ((Math.imul(t, 32537) >>> 24) + 128 + GOFF) & 255;
  BCR[0] = (((GR[ga] * 165) >> 8) * GI) >> 8; BCG[0] = (((GG[ga] * 165) >> 8) * GI) >> 8; BCB[0] = (((GB[ga] * 165) >> 8) * GI) >> 8;
  BCR[1] = (((GR[gb] * 145) >> 8) * GI) >> 8; BCG[1] = (((GG[gb] * 145) >> 8) * GI) >> 8; BCB[1] = (((GB[gb] * 145) >> 8) * GI) >> 8;
  BCR[2] = (BL * 190) >> 8; BCG[2] = (BL * 150) >> 8; BCB[2] = (BL * 120) >> 8;
  const r2a = 46 * 46, r2b = 50 * 50;
  for (let x = 0; x < W; x++) {
    DXB[x] = (((x - bx0) * (x - bx0)) << 16) / r2a | 0;
    DXB[64 + x] = (((x - bx1) * (x - bx1)) << 16) / r2b | 0;
    DXB[128 + x] = (((x - 32) * (x - 32)) << 16) / (34 * 34) | 0;
  }
  for (let y = 0; y < H; y++) {
    DYB[y] = (((y - by0) * (y - by0)) << 16) / r2a | 0;
    DYB[128 + y] = (((y - by1) * (y - by1)) << 16) / r2b | 0;
    DYB[256 + y] = (((y - 78) * (y - 78)) << 16) / (46 * 46) | 0;
    const f = y < YH ? ((y * 256) / YH) | 0 : 256;
    const f2 = (f * f) >> 8;
    ROWR[y] = 4 + (((26 + (BCR[0] >> 2)) * f2) >> 8);
    ROWG[y] = 5 + (((32 + (BCG[0] >> 2)) * f2) >> 8);
    ROWB[y] = 10 + (((50 + (BCB[0] >> 2)) * f2) >> 8);
  }
  // the backdrop drifts slowly, so a sixteenth of its rows is made each frame, all of them on the first
  if (!st.bgOn) {
    for (let k = 0; k < 8; k++) bgRows(k * 16);
    st.bgOn = 1;
  } else {
    bgRows((st.bgN & 7) * 16);
  }
  st.bgN = (st.bgN + 1) | 0;
}

// one pixel of milk laid over what is there
function putPx(i, s, a) {
  if (a <= 0) return;
  if (a > 255) a = 255;
  const a0 = AP[i];
  if (a0 === 0) { SP[i] = s; AP[i] = a; } else {
    SP[i] += ((s - SP[i]) * a) >> 8;
    AP[i] = a0 + (((255 - a0) * a) >> 8);
  }
}

// milk at x, and at a height in Q8 rows, shared between two rows
function put(x, yq, s, a) {
  if (x < 0 || x > 63) return;
  const y = yq >> 8;
  const fy = yq & 255;
  if (y >= 0 && y < H) putPx(y * 64 + x, s, (a * (256 - fy)) >> 8);
  if (y + 1 >= 0 && y + 1 < H) putPx((y + 1) * 64 + x, s, (a * fy) >> 8);
}

function shade(ndl, cosq, amb, kt) {
  let d = ndl + 80;
  d = d < 0 ? 0 : (d * 195) >> 8;
  if (d > 256) d = 256;
  const tr = ndl < 0 ? ((-ndl) * kt) >> 8 : 0;
  const s = amb + ((d * 215) >> 8) + tr + ((((BL * RIMT[cosq]) >> 8) * 205) >> 8);
  return s > 255 ? 255 : s;
}

// one half of a thin surface of revolution about the vertical through cxq:
// back = 1 the far side seen from inside, 0 the near side seen from outside
function ringHalf(cxq, n, zs, hs, as, back, flip, amb, kt, asc, rg) {
  const ztop = zs[n - 1];
  for (let j = 0; j < n; j++) {
    const rho = hs[j];
    if (rho < 64) continue;
    const alpha = (as[j] * asc) >> 8;
    if (alpha <= 0) continue;
    const j0 = j > 0 ? j - 1 : 0, j1 = j < n - 1 ? j + 1 : n - 1;
    const dz = zs[j1] - zs[j0];
    let m = dz > 0 ? (((hs[j1] - hs[j0]) * 256) / dz) | 0 : 0;
    m = m < -511 ? -511 : m > 511 ? 511 : m;
    const c1 = C1T[m < 0 ? -m : m];
    const nzq = (-m * c1) >> 8;
    const a1 = (c1 * LX) >> 8;
    const b1 = (c1 * LY) >> 8;
    const c2 = (nzq * LZ) >> 8;
    const invr = (16777216 / rho) | 0;
    const ycq = flip ? YCQ + zs[j] : YCQ - zs[j];
    const qr = (QV * rho) >> 8;
    let ra = 0;
    if (rg !== 0 && ztop > 0) {
      const zn = ((zs[j] * 256) / ztop) | 0;
      ra = (rg * ((zn * zn) >> 8)) >> 8;
    }
    let x0 = (cxq - rho - 128) >> 8, x1 = (cxq + rho + 128) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > 63) x1 = 63;
    for (let x = x0; x <= x1; x++) {
      const dxq = x * 256 + 128 - cxq;
      const adx = dxq < 0 ? -dxq : dxq;
      if (adx >= rho + 128) continue;
      const ea = adx <= rho - 128 ? 256 : rho + 128 - adx;
      const nx = adx >= rho ? 256 : (adx * invr) >> 16;
      const nxs = dxq < 0 ? -nx : nx;
      const cq = COSN[nx];
      const yoff = (qr * cq) >> 8;
      let s, y;
      if (!back) {
        s = shade((((nxs * a1 + cq * b1) >> 8) + c2), cq, amb, kt);
        y = ycq + yoff;
      } else {
        s = shade((((-nxs * a1 + cq * b1) >> 8) - c2), cq, amb, kt);
        y = ycq - yoff;
      }
      if (ra !== 0) {
        // the wall is fluted, a ridge under each finger
        const an = ASN[nx];
        const ph = back ? (nxs < 0 ? 512 + an : 512 - an) : (nxs < 0 ? -an : an);
        const rx = ((ph - RGR) * RGN) & 1023;
        s += (SIN[(rx + 256) & 1023] * ra) >> 14;
        s = s < 0 ? 0 : s > 255 ? 255 : s;
      }
      if (flip) s = (s * 205) >> 8;
      put(x, y, s, (alpha * ea) >> 8);
    }
  }
}

// a shaded ball at xq, yq (Q8 LEDs) of radius rq and a vertical stretch of ratio (256 is round)
function sphere(xq, yq, rq, ratio, a0, flip) {
  if (rq < 64) return;
  const ry = (rq * ratio) >> 8;
  const rm = rq > ry ? rq : ry;
  let x0 = (xq - rq - 128) >> 8, x1 = (xq + rq + 128) >> 8;
  let y0 = (yq - ry - 128) >> 8, y1 = (yq + ry + 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const invx = (16777216 / rq) | 0;
  const invy = (16777216 / ry) | 0;
  for (let py = y0; py <= y1; py++) {
    const nyn = (((py * 256 + 128 - yq) * invy) >> 16);
    for (let px = x0; px <= x1; px++) {
      const nxn = (((px * 256 + 128 - xq) * invx) >> 16);
      const r2 = nxn * nxn + nyn * nyn;
      if (r2 >= 90000) continue;
      const dist = SQT[r2 >> 6];
      let ea = (((256 - dist) * rm) >> 8) + 128;
      if (ea <= 0) continue;
      if (ea > 256) ea = 256;
      const cx = nxn > 256 ? 256 : nxn < -256 ? -256 : nxn;
      const cz = nyn > 256 ? -256 : nyn < -256 ? 256 : -nyn;
      const cy = COSN[dist > 256 ? 256 : dist];
      const ndl = (cx * LX + cy * LY + cz * LZ) >> 8;
      let s = shade(ndl, cy, 46, 100);
      if (ndl > 215) s += (ndl - 215) * 3;
      if (s > 255) s = 255;
      if (flip) s = (s * 205) >> 8;
      putPx(py * 64 + px, s, (a0 * ea) >> 8);
    }
  }
}

function bgAt(x, y) {
  if (y < 0) y = 0;
  if (y > H - 1) y = H - 1;
  let r = ROWR[y], g = ROWG[y], b = ROWB[y];
  for (let k = 0; k < 3; k++) {
    const tq = (DXB[k * 64 + x] + DYB[k * 128 + y]) >> 8;
    if (tq < 256) {
      const w = BLOBT[tq];
      r += (BCR[k] * w) >> 8;
      g += (BCG[k] * w) >> 8;
      b += (BCB[k] * w) >> 8;
    }
  }
  CR = r > 255 ? 255 : r;
  CG = g > 255 ? 255 : g;
  CB = b > 255 ? 255 : b;
}

function bgRows(y0) {
  for (let y = y0; y < y0 + 16; y++) {
    for (let x = 0; x < W; x++) {
      bgAt(x, y);
      const i = (y * W + x) * 3;
      BG[i] = CR; BG[i + 1] = CG; BG[i + 2] = CB;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  AP.fill(0);
  SP.fill(0);

  // the splash
  let nc = 0, nj = 0;
  let jzt = 0;
  if (st.evOn) {
    const zr = CZR;
    if (zr >= 160) {
      const kk = zr >> 8;
      for (let j = 0; j <= kk; j++) {
        const z = j << 8;
        const tt = ((z << 8) / zr) | 0;
        const tp = (tt * isqrt(tt << 8)) >> 8;
        RZ[nc] = z;
        RH[nc] = CRB + ((((CRR - CRB) * tp) >> 8));
        RA[nc] = Math.max(150, 244 - ((tt * 70) >> 8));
        nc++;
      }
      if (zr - (kk << 8) > 40) {
        RZ[nc] = zr; RH[nc] = CRR; RA[nc] = 255; nc++;
      }
    }
    const tj = ((t - st.evT0 - JT0) | 0);
    if (tj > 0 && tj < JTL) {
      const uj = ((tj * 256) / JTL) | 0;
      jzt = (JZM * arch(uj)) >> 14;
      const rb = (JR0 * 250) >> 8;
      const top = jzt - rb;
      const rn = (JR0 * 100) >> 8;
      if (top > 0) {
        const kk = top >> 8;
        for (let j = 0; j <= kk && nj < NRG - 2; j++) {
          const z = j << 8;
          const tt = ((z << 8) / top) | 0;
          let bq = z < 1536 ? (((1536 - z) * 256) / 1536) | 0 : 0;
          bq = (bq * bq) >> 8;
          JZ[nj] = z;
          JH[nj] = JR0 + ((((rn - JR0) * ((tt * tt) >> 8)) >> 8)) + ((((JR0 * bq) >> 8) * 700) >> 8);
          JA[nj] = 250;
          nj++;
        }
      }
    }
  }
  const cx0 = st.evX;
  RGR = st.evRot;
  RGN = st.evNF;
  // reflections first, dim and upside down
  if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 0, 1, 62, 150, (100 * CAS) >> 8, 0);
  if (nj > 0) ringHalf(cx0, nj, JZ, JH, JA, 0, 1, 52, 120, 100, 0);
  if (st.dropOn) {
    const age = ((t - st.dropT0) | 0);
    const w = ((age * 256) / st.dropTf) | 0;
    const wq = w > 256 ? 256 : w < 0 ? 0 : w;
    const z0 = YCQ + 12 * 256;
    const zi = st.dropA;
    const z = z0 - ((((z0 - zi) * ((wq * wq) >> 8)) >> 8));
    const osc = 256 + ((SIN[(age * 3) & 1023] * 30) >> 14);
    sphere(st.dropX + CXQ, YCQ + z, st.dropA, osc, 100, 1);
  }
  for (let k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const age = (t - DPT[k]) | 0;
    const z = DPZ[k] + (((DVZ[k] * age) / 1000) | 0) - (((G * (((age * age) / 1000) | 0)) / 2000) | 0);
    if (z <= 0 || z > 30 * 256) continue;
    const x = DPX[k] + (((DVX[k] * age) / 1000) | 0);
    const y = DPY[k] + (((DVY[k] * age) / 1000) | 0);
    sphere(x, YCQ + z + ((QV * y) >> 8), DPR[k], 256, 100, 1);
  }
  if (st.evOn) {
    if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 1, 0, 84, 170, CAS, CRG);
    if (nj > 0) {
      ringHalf(cx0, nj, JZ, JH, JA, 1, 0, 52, 120, 256, 0);
      ringHalf(cx0, nj, JZ, JH, JA, 0, 0, 52, 120, 256, 0);
      sphere(cx0, YCQ - jzt + ((JR0 * 250) >> 8), (JR0 * 250) >> 8, 256, 250, 0);
    } else if (st.evOn && ((t - st.evT0 - JT0) | 0) > 0 && ((t - st.evT0 - JT0) | 0) < JTL && jzt > 0) {
      sphere(cx0, YCQ - (jzt >> 1), jzt >> 1, 256, 250, 0);
    }
    if (nc > 0) ringHalf(cx0, nc, RZ, RH, RA, 0, 0, 62, 150, CAS, CRG);
    // the rim, a lip of beads, and the fingers
    if (nc > 0 && CZR >= 160) {
      let nr = CRR >> 6;
      nr = nr < 16 ? 16 : nr > 72 ? 72 : nr;
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < nr; k++) {
          const ph = ((k * 1024) / nr) | 0;
          const yy = (CRR * SIN[(ph + 256) & 1023]) >> 14;
          if ((yy < 0) !== (pass === 0)) continue;
          const xx = (CRR * SIN[ph]) >> 14;
          sphere(cx0 + xx, YCQ - CZR + ((QV * yy) >> 8), 190, 256, 255, 0);
        }
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < st.evNF; i++) {
          fingerTip(st, i);
          if ((TPY < 0) !== (pass === 0)) continue;
          if (TPL < 200) continue;
          const detached = E >= 100 && CU >= 100 + (FJ[i] >> 1);
          const steps = (TPL >> 8) + 1;
          for (let q = 1; q <= steps; q++) {
            const f = (q * 256) / steps | 0;
            const rr = CRR + (((TPL * 115) >> 8) * f >> 8);
            const px = cx0 + ((rr * TPS) >> 14);
            const py = (rr * TPC) >> 14;
            const pz = CZR + (((TPL * 230) >> 8) * f >> 8);
            sphere(px, YCQ - pz + ((QV * py) >> 8), 150 - ((f * 40) >> 8), 256, 255, 0);
          }
          if (!detached) {
            const rb = 150 + ((255 - FLU) >> 1) + ((TPL * 30) >> 12);
            sphere(TPX, YCQ - TPZ + ((QV * TPY) >> 8), rb, 256, 255, 0);
          }
        }
      }
    }
  }
  // the falling drop and the droplets over it
  if (st.dropOn) {
    const age = ((t - st.dropT0) | 0);
    const w = ((age * 256) / st.dropTf) | 0;
    const wq = w > 256 ? 256 : w < 0 ? 0 : w;
    const z0 = YCQ + 12 * 256;
    const zi = st.dropA;
    const z = z0 - ((((z0 - zi) * ((wq * wq) >> 8)) >> 8));
    const osc = 256 + ((SIN[(age * 3) & 1023] * 30) >> 14);
    sphere(st.dropX + CXQ, YCQ - z, st.dropA, osc, 255, 0);
  }
  for (let k = 0; k < ND; k++) {
    if (!DON[k]) continue;
    const age = (t - DPT[k]) | 0;
    const z = DPZ[k] + (((DVZ[k] * age) / 1000) | 0) - (((G * (((age * age) / 1000) | 0)) / 2000) | 0);
    if (z <= 0) continue;
    const x = DPX[k] + (((DVX[k] * age) / 1000) | 0);
    const y = DPY[k] + (((DVY[k] * age) / 1000) | 0);
    sphere(x, YCQ - z + ((QV * y) >> 8), DPR[k], 256, 255, 0);
  }

  // the ripples alive in this frame
  let na = 0;
  for (let k = 0; k < NR; k++) {
    const age = (t - RPT[k]) | 0;
    if (RPA[k] <= 0 || age < 0 || age >= RPL[k]) continue;
    const rem = 256 - (((age * 256) / RPL[k]) | 0);
    const am = (RPA[k] * ((rem * rem) >> 8)) >> 8;
    if (am < 4) continue;
    AKX[na] = RPX[k] >> 8;
    AKY[na] = RPY[k] >> 8;
    ARK[na] = ((RPC[k] * age) / 16000) | 0;
    AAM[na] = am;
    na++;
  }

  for (let y = 0; y < H; y++) {
    const pool = y >= PY;
    const fw = (y - PY) * 40;
    const film = (FILM * (fw > 256 ? 256 : fw)) >> 8; // the film thins out towards the far edge
    if (pool) {
      for (let x = 0; x < W; x++) HR[x] = 0;
      for (let k = 0; k < na; k++) {
        let dy = y - AKY[k];
        dy = dy < 0 ? -dy : dy;
        if (dy > 40) continue;
        // only the columns the ring's band reaches, a sixteen-LED stretch either side of the middle
        const dyv = dy * 89;
        const hi = ARK[k] + 191;
        if (hi <= dyv) continue;
        const lo = ARK[k] - 64;
        let dxl = lo > dyv ? (isqrt(lo * lo - dyv * dyv) >> 4) - 1 : 0;
        if (dxl < 0) dxl = 0;
        const dxh = (isqrt(hi * hi - dyv * dyv) >> 4) + 1;
        const am = AAM[k];
        for (let s = 0; s < 2; s++) {
          let xa = s ? AKX[k] + dxl : AKX[k] - dxh;
          let xb = s ? AKX[k] + dxh : AKX[k] - dxl;
          if (xa < 0) xa = 0;
          if (xb > 63) xb = 63;
          for (let x = xa; x <= xb; x++) {
            let dx = x - AKX[k];
            dx = dx < 0 ? -dx : dx;
            const i = DT2[dy * 64 + dx] - ARK[k] + 64;
            if (i >= 0 && i < 256) HR[x] += (WAV[i] * am) >> 8;
          }
        }
      }
    }
    for (let x = 0; x < W; x++) {
      let r, g, b;
      if (!pool) {
        const bi = (y * W + x) * 3;
        r = BG[bi]; g = BG[bi + 1]; b = BG[bi + 2];
      } else {
        const h = HR[x];
        let by = YM[y] + ((h * 8) >> 8);
        by = by < 0 ? 0 : by > H - 1 ? H - 1 : by;
        const bi = (by * W + x) * 3;
        const fr = FRS[y];
        const gain = 256 + h;
        r = (((BG[bi] * fr) >> 8) * gain >> 8) + (((256 - fr) * 14) >> 8);
        g = (((BG[bi + 1] * fr) >> 8) * gain >> 8) + (((256 - fr) * 16) >> 8);
        b = (((BG[bi + 2] * fr) >> 8) * gain >> 8) + (((256 - fr) * 24) >> 8);
        const sl = x > 0 ? h - HR[x - 1] : 0;
        const hl = (sl * -LX) >> 8;
        if (hl > 0) { r += hl; g += hl; b += hl; }
        if (FGW > 0) {
          const tq = (DXF[x] + DYF[y]) >> 8;
          if (tq < 256) {
            const gw = (FGW * BLOBT[tq]) >> 8;
            r += (gw * 240) >> 8; g += (gw * 226) >> 8; b += (gw * 202) >> 8;
          }
        }
        r += (film * 110) >> 8; g += (film * 108) >> 8; b += (film * 122) >> 8;
      }
      const i = y * 64 + x;
      const a = AP[i];
      if (a > 0) {
        const s = SP[i];
        r += (((MR[s] - r) * a) >> 8);
        g += (((MG[s] - g) * a) >> 8);
        b += (((MB[s] - b) * a) >> 8);
      }
      display.setPixel(x, y, r < 0 ? 0 : r > 255 ? 255 : r, g < 0 ? 0 : g > 255 ? 255 : g, b < 0 ? 0 : b > 255 ? 255 : b);
    }
  }
}
