// ===== Patternflow pattern =====
// Title:   Moving Heads
// Family:  stage
// Idea:    Seven moving-head lights on a truss along the top of the panel, and five more behind them, throw hard-edged beams of blue and amber down through stage haze to hot oval spots on a glossy black floor, swinging in travelling waves, pulling into a cone or crossing in a weave, splitting in three through a prism when the energy peaks, until a blinder hit washes the lit smoke white or the rig dims to one or two lone beams in another colour.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: concert moving-head fixtures with a prism and a blinder cue, seen from the house through haze (details from memory, not checked); original, pattern round 396
// Round:   398
// ===============================
// @matrix 64x128
// @knobs Aim=-1..1, Sweep=0..4, Haze=-1..1, Hue=0..1
//
// Knob 1: Aim. Where the beams are sent. At -1 every beam is pulled into one cone on the floor; at 0 each beam hangs from its own light and sways; at 1 the beams cross over into a weave.
// Knob 2: Sweep. How far the beams swing. At 0 they hang almost still and only breathe; at 2 they swing a few body widths; at 4 they sweep far off the panel and back.
// Knob 3: Haze. How much smoke is in the air. At -1 the air is almost clear, the beams thin hard lines and the floor spots the brightest thing; at 0 a lit skirt shows round each beam; at 1 the smoke glows milky between the beams.
// Knob 4: Hue. The colour of the rig. The lights alternate between this hue and a partner that drifts between its opposite and a close neighbour.

const W = 64;
const H = 128;
const NFF = 7; // lights on the front truss
const NFB = 5; // lights on the truss behind it
const NF = NFF + NFB;
const NB = NF * 3; // beams: each light, and the two copies a prism adds to the front ones
const OY = 3 * 256; // the front truss, Q8 rows
const OYB = 13 * 256; // the back truss
const FLOORY = 94 * 256; // the nearest floor spot sits here, Q8 rows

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

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

// the hue wheel, 256 steps, full value and a little pulled from saturation
const PR = new Int32Array(256);
const PG = new Int32Array(256);
const PB = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const h6 = i * 6;
  const k = h6 >> 8;
  const f = h6 & 255;
  const s = 238;
  const p = (255 * (255 - s)) >> 8;
  const q = (255 * (255 - ((s * f) >> 8))) >> 8;
  const u = (255 * (255 - ((s * (255 - f)) >> 8))) >> 8;
  let r = 255;
  let g = u;
  let b = p;
  if (k === 1) { r = q; g = 255; b = p; }
  else if (k === 2) { r = p; g = 255; b = u; }
  else if (k === 3) { r = p; g = q; b = 255; }
  else if (k === 4) { r = u; g = p; b = 255; }
  else if (k === 5) { r = 255; g = p; b = q; }
  PR[i] = r;
  PG[i] = g;
  PB[i] = b;
}

// across a beam: flat to the half width and then gone, by distance over half width in 1/32 steps out to 2
const CORE = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  const i3 = i * i * i;
  CORE[i] = Math.floor((256 * 1073741824) / (1073741824 + i3 * i3));
}
// the smoke's skirt round a beam, a cubic that reaches 0 at twice its width
const SKIRT = new Int32Array(65);
for (let i = 0; i < 65; i++) {
  const s = 64 - i;
  SKIRT[i] = (256 * s * s * s) >> 18;
}
// an oval spot by r squared in 1/1024 of the radius squared (1/8 steps), a hot core to 1.5 radii and a halo to 2.2
const SPOT = new Int32Array(620);
for (let i = 0; i < 620; i++) {
  const sc = 288 - i;
  const c = sc > 0 ? (256 * sc * sc) / 82944 | 0 : 0;
  const sh = 620 - i;
  const h = (56 * sh * sh) / 384400 | 0;
  SPOT[i] = c + h;
}
// how much wider a slanted beam is across a row, by slope in 1/32
const SQ = new Int32Array(64);
const INV8 = new Int32Array(256);
for (let i = 0; i < 256; i++) INV8[i] = ((32 << 16) / (i * 8 + 4)) | 0;
for (let i = 0; i < 64; i++) SQ[i] = isqrt((1024 + i * i) * 64);
// how bright a beam is along its length, hot at the light, by position in 1/256
const ALT = new Int32Array(256);
for (let k = 0; k < 256; k++) ALT[k] = 130 + ((22400 / (64 + k)) | 0);
// the faint mirror image under the floor, gone after 56 steps
const ALR = new Int32Array(64);
for (let k = 0; k < 64; k++) {
  const v = k < 56 ? 256 * (56 - k) / 56 | 0 : 0;
  ALR[k] = (v * v) >> 8;
}
// where the sum of the light goes, a soft knee over 200
const TONE = new Int32Array(1024);
for (let v = 0; v < 1024; v++) {
  if (v <= 200) TONE[v] = v;
  else {
    const x = v - 200;
    TONE[v] = 200 + ((55 * x / (x + 55)) | 0);
  }
}

// the smoke: two tiles of smooth noise, 64 by 64, that drift past each other
function vnoise(x, y, cells, seed) {
  const xq = (x * cells * 256) >> 6;
  const yq = (y * cells * 256) >> 6;
  const ix = xq >> 8;
  const iy = yq >> 8;
  let fx = xq & 255;
  let fy = yq & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (ix + 1) % cells;
  const y1 = (iy + 1) % cells;
  const a = hash(ix, iy, seed) & 255;
  const b = hash(x1, iy, seed) & 255;
  const c = hash(ix, y1, seed) & 255;
  const d = hash(x1, y1, seed) & 255;
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}
// pulled apart round the middle so the smoke has clear patches and dense ones
function clamp8(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}
const FA = new Uint8Array(64 * 64);
const FB = new Uint8Array(64 * 64);
for (let y = 0; y < 64; y++) {
  for (let x = 0; x < 64; x++) {
    FA[y * 64 + x] = clamp8(((((vnoise(x, y, 4, 11) * 170 + vnoise(x, y, 8, 12) * 85) >> 8) - 128) * 9 >> 2) + 128);
    FB[y * 64 + x] = clamp8(((((vnoise(x, y, 4, 21) * 170 + vnoise(x, y, 16, 22) * 85) >> 8) - 128) * 9 >> 2) + 128);
  }
}

// slow random drifts that keep the set from coming round to the same picture: aim, wave spacing, sweep, chase, tilt, and
// how far the second colour of the rig sits from the first
const RWLO = [-320, -34, 190, 0, -700, 0];
const RWSP = [641, 69, 111, 1024, 1401, 1];
function retarget(st, k, t) {
  st.evK++;
  const h = hash(st.evK, 20 + k, st.seed);
  if (k === 5) {
    // mostly opposite, now and then a neighbour
    st.rwT[5] = (h >>> 8) % 3 === 0 ? 10 + ((h >>> 12) % 80) : 100 + ((h >>> 12) % 21);
    st.rwN[5] = (t + 12000 + (h % 18000)) >>> 0;
    return;
  }
  st.rwT[k] = RWLO[k] + ((h >>> 8) % RWSP[k]);
  st.rwN[k] = (t + 5000 + (h % 9000)) >>> 0;
}
// where each head is told to rest for the next while, picked at random
function retune(st, i, t) {
  st.evK++;
  const h = hash(st.evK, 40 + i, st.seed);
  st.scT[i] = ((h >>> 8) % 8001) - 4000;
  st.scN[i] = (t + 8000 + (h % 17000)) >>> 0;
  st.cT[i] = ((h >>> 5) & 1) !== 0 ? 256 : 0; // which of the rig's two colours the head takes up next
}
// the wash of a hit: warm, cool or plain white
const WCOL = [255, 236, 205, 205, 226, 255, 255, 255, 255];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    aimS: 0,
    swS: 2048,
    hzS: 0,
    huS: 61,
    nextHit: 0,
    hitT: 0,
    nextDark: 0,
    darkT: 0,
    evK: 0,
    hitK: 0,
    htG: 256,
    htW: 256,
    wc0: 255,
    wc1: 236,
    wc2: 205,
    dkMask: 0,
    dkX: 0,
    dkY: 0,
    dkH: 128,
    dkD: 120,
    rwC: new Int32Array(6),
    rwT: new Int32Array(6),
    rwN: new Uint32Array(6),
    scX: new Int32Array(NF),
    scT: new Int32Array(NF),
    scN: new Uint32Array(NF),
    cf: new Int32Array(NF),
    cT: new Int32Array(NF),
    // per frame, from update to draw
    wash: 0,
    ambR: 0,
    ambG: 0,
    ambB: 0,
    fxA: 0, fyA: 0, fxB: 0, fyB: 0,
    y0: new Int32Array(NB * 2),
    y1: new Int32Array(NB * 2),
    ys: new Int32Array(NB * 2),
    iv: new Int32Array(NB * 2),
    xs: new Int32Array(NB * 2),
    xe: new Int32Array(NB * 2),
    w0: new Int32Array(NB * 2),
    w1: new Int32Array(NB * 2),
    sqf: new Int32Array(NB * 2),
    amp: new Int32Array(NB * 2),
    sk: new Int32Array(NB * 2),
    ska: new Int32Array(NB * 2),
    ccr: new Int32Array(NB * 2),
    ccg: new Int32Array(NB * 2),
    ccb: new Int32Array(NB * 2),
    scr: new Int32Array(NB * 2),
    scg: new Int32Array(NB * 2),
    scb: new Int32Array(NB * 2),
    spx: new Int32Array(NB),
    spy: new Int32Array(NB),
    srx: new Int32Array(NB),
    sry: new Int32Array(NB),
    spa: new Int32Array(NB),
    six: new Int32Array(NB),
    siy: new Int32Array(NB),
    sxl: new Int32Array(NB),
    syl: new Int32Array(NB),
    lit: new Int32Array(NF),
    lox: new Int32Array(NF),
    loy: new Int32Array(NF),
    rr: new Int32Array(W),
    gg: new Int32Array(W),
    bb: new Int32Array(W),
    sr: new Int32Array(W >> 1),
    sg: new Int32Array(W >> 1),
    sb: new Int32Array(W >> 1),
    mr: new Int32Array(W >> 1),
    mg: new Int32Array(W >> 1),
    mb: new Int32Array(W >> 1),
    qr: new Int32Array(W >> 1),
    qg: new Int32Array(W >> 1),
    qb: new Int32Array(W >> 1),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  st.hitT = (st.tms - 100000) | 0;
  st.darkT = (st.tms - 100000) | 0;
  st.nextHit = (st.tms + 12000 + (rnd() % 6000)) >>> 0;
  st.nextDark = (st.tms + 27000 + (rnd() % 9000)) >>> 0;
  for (let k = 0; k < 6; k++) {
    retarget(st, k, st.tms);
    st.rwC[k] = st.rwT[k];
  }
  for (let i = 0; i < NF; i++) {
    retune(st, i, st.tms);
    st.scX[i] = st.scT[i];
    st.cf[i] = st.cT[i];
  }
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const tai = Math.floor(k1 * 1024);
  const tsw = Math.floor(k2 * 1024);
  const thz = Math.floor(k3 * 1024);
  const thu = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.aimS = tai;
    st.swS = tsw;
    st.hzS = thz;
    st.huS = thu;
  } else {
    st.aimS += ((tai - st.aimS) * ms / 300) | 0;
    st.swS += ((tsw - st.swS) * ms / 300) | 0;
    st.hzS += ((thz - st.hzS) * ms / 300) | 0;
    st.huS += ((thu - st.huS) * ms / 300) | 0;
  }

  // cues: a blinder hit and a blackout come at random, and no two look alike
  if (((t - st.nextHit) | 0) >= 0) {
    st.hitT = t | 0;
    st.evK++;
    st.hitK = st.evK;
    const h = hash(st.evK, 5, st.seed);
    st.nextHit = (t + 24000 + (h % 30000)) >>> 0;
    st.htG = 150 + ((h >>> 8) % 107);
    st.htW = 120 + ((h >>> 12) % 120);
    const wc = ((h >>> 20) % 3) * 3;
    st.wc0 = WCOL[wc];
    st.wc1 = WCOL[wc + 1];
    st.wc2 = WCOL[wc + 2];
  }
  if (((t - st.nextDark) | 0) >= 0) {
    st.darkT = t | 0;
    st.evK++;
    const h = hash(st.evK, 7, st.seed);
    st.nextDark = (t + 34000 + (h % 40000)) >>> 0;
    const h2 = hash(st.evK, 8, st.seed);
    const i1 = (h >>> 8) % NF;
    let i2 = (h >>> 14) % (NF - 1);
    if (i2 >= i1) i2++;
    st.dkMask = ((h >>> 20) & 3) === 0 ? 1 << i1 : (1 << i1) | (1 << i2);
    st.dkX = (h2 % 6145) - 3072;
    st.dkY = ((h2 >>> 13) % 1537) - 768;
    st.dkH = (h2 >>> 23) & 255;
    st.dkD = 90 + ((h >>> 22) % 50);
  }
  const ha = (t - st.hitT) | 0;
  let gather = 0;
  let wash = 0;
  if (ha >= 0 && ha < 2600) {
    gather = ha < 700 ? ((ha * 256) / 700) | 0 : ha < 1500 ? 256 : 256 - (((ha - 1500) * 256) / 1100 | 0);
    gather = (gather * st.htG) >> 8;
    if (ha >= 700 && ha < 2700) {
      const lin = ha < 800 ? (((ha - 700) * 256) / 100) | 0 : 256 - (((ha - 800) * 256) / 1900 | 0);
      wash = (((lin * lin) >> 8) * st.htW) >> 8;
    }
  }
  const da = (t - st.darkT) | 0;
  let dw = 0;
  if (da >= 0 && da < 2650) {
    dw = da < 250 ? ((da * 256) / 250) | 0 : da < 1650 ? 256 : 256 - ((((da - 1650) * 256) / 1000) | 0);
  }
  const dim = 256 - ((dw * st.dkD) >> 8);
  st.wash = wash;
  for (let k = 0; k < 6; k++) {
    if (((t - st.rwN[k]) | 0) >= 0) retarget(st, k, t);
    st.rwC[k] += ((st.rwT[k] - st.rwC[k]) * ms / 1800) | 0;
  }
  for (let i = 0; i < NF; i++) {
    if (((t - st.scN[i]) | 0) >= 0) retune(st, i, t);
    st.scX[i] += ((st.scT[i] - st.scX[i]) * ms / 2500) | 0;
    st.cf[i] += ((st.cT[i] - st.cf[i]) * ms / 2000) | 0;
  }

  // the energy of the set, 0..256, from three slow waves that do not line up
  let en = 128 + ((SIN[phase(t, 1637)] * 40 + SIN[phase(t, 1002)] * 30 + SIN[phase(t, 652)] * 24) >> 14);
  if (en < 20) en = 20;
  if (en > 256) en = 256;

  const pPan = phase(t, 5557);
  const pPan2 = phase(t, 9343);
  const pTilt = phase(t, 3923);
  const pTilt2 = phase(t, 6091);
  const pCh = phase(t, 11677) + st.rwC[3];
  const dph = 60 + ((SIN[phase(t, 521)] * 100) >> 14) + st.rwC[1];
  const hz = st.hzS + 1024 + ((SIN[phase(t, 107)] * 170) >> 14) + ((SIN[phase(t, 1013)] * 200) >> 14) + ((wash * 600) >> 8); // 0..2048 and more in a hit
  const hzc = hz < 0 ? 0 : hz > 2300 ? 2300 : hz;
  const hs = st.rwC[5]; // how far the partner hue sits from the main
  const hbase = (((st.huS * 256) >> 10) + 150) & 255;
  let aim = st.aimS + ((SIN[phase(t, 211)] * 420) >> 14) + st.rwC[0];
  if (aim > 1024) aim = 1024;
  if (aim < -1024) aim = -1024;
  const ampx = ((((((768 + ((st.swS * 5120) >> 12)) * (120 + (en >> 1))) >> 8) * (256 - ((gather * 245) >> 8))) >> 8) * st.rwC[2]) >> 8;
  const pr = en > 150 ? ((en - 150) * 4 > 256 ? 256 : (en - 150) * 4) : 0;
  const spq = (pr * 1280) >> 8; // the prism's spread, Q8 LEDs

  // how far each head wanders: little when the sweep is low, less when the beams are held in a cone or a weave
  const wsc = 32 + ((st.swS * 224) >> 11);
  const aimw = 256 - (((aim < 0 ? -aim : aim) * 150) >> 10);
  let tr = 0;
  let tg = 0;
  let tb = 0;
  let tot = 0;
  for (let i = 0; i < NF; i++) {
    const back = i >= NFF;
    const c = back ? i - NFF - 2 : i - 3;
    const oxq = back ? 8192 + c * 2816 : 8192 + c * 2176;
    const oyq = back ? OYB : OY;
    // where the beam is sent: its own spot, pulled into a cone, or crossed over
    let bx = oxq;
    if (aim < 0) bx = oxq + (((8192 + c * 256 - oxq) * -aim) >> 10);
    else bx = oxq + (((8192 - c * (back ? 2816 : 2176) - oxq) * aim) >> 10);
    // a hit pulls every beam straight down before it fires
    bx = bx + (((oxq - bx) * gather) >> 8);
    if (gather > 0) bx += ((((hash(i, st.hitK, st.seed) % 2049) - 1024) * gather) >> 8);
    const lone = ((st.dkMask >> i) & 1) !== 0;
    const pp = back ? pPan + 512 : pPan;
    const pp2 = back ? pPan2 + 300 : pPan2;
    const sa = back ? (ampx * 190) >> 8 : ampx;
    const sw = ((SIN[(pp + c * dph) & 1023] * sa) >> 14) + ((SIN[(pp2 - c * (dph >> 1)) & 1023] * (sa >> 2)) >> 14);
    const wx = (((((SIN[phase(t, 521 + i * 131)] * 2800) >> 14) + st.scX[i]) * wsc >> 8) * aimw) >> 8; // each head wanders on its own
    const txq = bx + sw + wx + (lone ? (st.dkX * dw) >> 8 : 0);
    const tyw = ((SIN[(pTilt + c * dph * 2) & 1023] * 2048) >> 14) + ((SIN[(pTilt2 + c * 60) & 1023] * 768) >> 14) + st.rwC[4] + ((SIN[phase(t, 457 + i * 71)] * 1000) >> 14) + (lone ? (st.dkY * dw) >> 8 : 0);
    const tyq = back ? 90 * 256 + (tyw >> 1) : 108 * 256 + tyw;
    const p = tyq - FLOORY;
    // how lit this light is: the middle ones always, the rest as the energy rises
    const ac = c < 0 ? -c : c;
    let lt = 176 + ((en * 82) >> 8) - ac * 8;
    if (lone) lt += ((256 - lt) * dw) >> 8;
    const ch = 160 + ((SIN[(pCh + c * (back ? 205 : 146) + (back ? 400 : 0)) & 1023] * 50) >> 14);
    let a = (lt * ch) >> 8;
    a = (a * (230 + ((SIN[phase(t, 181 + i * 43)] * 70) >> 14))) >> 8;
    if (!lone) a = (a * dim) >> 8;
    a = a + ((gather * 40) >> 8);
    if (back) a = (a * 118) >> 8;
    st.lit[i] = a;
    st.lox[i] = oxq;
    st.loy[i] = oyq;
    const hue = (hbase + ((st.cf[i] * hs) >> 8) + (back ? 14 : 0) + ((i * 13) % 9) - 4 + ((SIN[phase(t, 241 + i * 53)] * 12) >> 14) + (lone ? (((st.dkH - 128) * dw) >> 10) : 0)) & 255;
    const cr = PR[hue];
    const cg = PG[hue];
    const cb = PB[hue];
    tr += cr * a;
    tg += cg * a;
    tb += cb * a;
    tot += a;
    const w0 = back ? 80 + (hzc >> 6) : 96 + (hzc >> 5);
    const w1 = back ? 150 + (p >> 5) + (hzc >> 5) : 200 + (p >> 5) + (hzc >> 4);
    const span = tyq - oyq;
    const mq = (((txq - oxq) * 256) / span) | 0; // slope, Q8
    const mi = (mq < 0 ? -mq : mq) >> 3;
    const sq = SQ[mi > 63 ? 63 : mi];
    const iv = ((1 << 23) / span) | 0;
    const skm = 768 + (hzc >> 1);
    const ska = 20 + ((hzc * 150) >> 11);
    for (let j = 0; j < 3; j++) {
      const b = i * 3 + j;
      const jj = j - 1;
      let ba = a;
      let hu2 = hue;
      let txj = txq;
      if (jj !== 0) {
        ba = back ? 0 : (((a * pr) >> 8) * 150) >> 8;
        txj = txq + jj * spq;
        hu2 = (hue + jj * 12) & 255;
      }
      const r2 = PR[hu2];
      const g2 = PG[hu2];
      const b2 = PB[hu2];
      // the hot core leans toward white
      st.ccr[b] = (r2 * 150 + 255 * 106) >> 8;
      st.ccg[b] = (g2 * 150 + 255 * 106) >> 8;
      st.ccb[b] = (b2 * 150 + 255 * 106) >> 8;
      st.scr[b] = r2;
      st.scg[b] = g2;
      st.scb[b] = b2;
      st.amp[b] = ba;
      st.ska[b] = ska;
      st.sk[b] = skm;
      st.w0[b] = w0;
      st.w1[b] = w1;
      st.sqf[b] = sq;
      st.y0[b] = oyq >> 8;
      st.y1[b] = tyq >> 8;
      st.ys[b] = oyq;
      st.iv[b] = iv;
      st.xs[b] = oxq;
      st.xe[b] = txj;
      // the mirror image on the floor: the same beam turned back from the spot, short and faint
      const r = b + NB;
      st.amp[r] = (ba * 90) >> 8;
      st.ska[r] = ska >> 1;
      st.sk[r] = skm;
      st.ccr[r] = st.scr[b];
      st.ccg[r] = st.scg[b];
      st.ccb[r] = st.scb[b];
      st.scr[r] = r2;
      st.scg[r] = g2;
      st.scb[r] = b2;
      st.w0[r] = w1;
      st.w1[r] = w0;
      st.sqf[r] = sq;
      const y0r = (tyq >> 8) + 1;
      st.y0[r] = y0r;
      st.y1[r] = y0r + 22 > H ? H : y0r + 22;
      st.ys[r] = tyq;
      st.iv[r] = iv;
      st.xs[r] = txj;
      st.xe[r] = oxq;
      // the spot
      st.spx[b] = txj;
      st.spy[b] = tyq;
      const rx = (back ? 500 : 760) + (p >> 3) + (hzc >> 2);
      st.srx[b] = rx;
      st.sry[b] = (rx * 88) >> 8;
      st.six[b] = ((32 << 16) / rx) | 0;
      st.siy[b] = ((32 << 16) / st.sry[b]) | 0;
      st.sxl[b] = ((rx * 8) / 5) | 0;
      st.syl[b] = ((st.sry[b] * 8) / 5) | 0;
      st.spa[b] = (ba * 300) >> 8;
    }
  }
  // the lit smoke takes the average colour of the lights
  if (tot > 0) {
    const e = tot > 1792 ? 1792 : tot;
    const k = (hzc * e) >> 11;
    st.ambR = (((tr / tot) | 0) * k) >> 11;
    st.ambG = (((tg / tot) | 0) * k) >> 11;
    st.ambB = (((tb / tot) | 0) * k) >> 11;
  } else {
    st.ambR = 0;
    st.ambG = 0;
    st.ambB = 0;
  }
  // the smoke drifts past itself, and its drift wanders so it never returns to the same cloud
  st.fxA = ((t >>> 9) + ((SIN[phase(t, 97)] * 48) >> 14)) & 63;
  st.fyA = ((t >>> 10) + ((SIN[phase(t, 131)] * 48) >> 14)) & 63;
  st.fxB = ((Math.imul(t >>> 8, 5) >>> 3) + ((SIN[phase(t, 113)] * 48) >> 14)) & 63;
  st.fyB = ((t >>> 11) + ((SIN[phase(t, 79)] * 48) >> 14)) & 63;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const rr = st.rr;
  const gg = st.gg;
  const bb = st.bb;
  const sr = st.sr;
  const sg = st.sg;
  const sb = st.sb;
  const mr = st.mr;
  const mg = st.mg;
  const mb = st.mb;
  const qr = st.qr;
  const qg = st.qg;
  const qb = st.qb;
  const HW = W >> 1;
  const wash = st.wash;
  for (let y = 0; y < H; y++) {
    const ev = (y & 3) === 0;
    for (let x = 0; x < W; x++) {
      rr[x] = 0;
      gg[x] = 0;
      bb[x] = 0;
    }
    if (ev) {
      for (let p = 0; p < HW; p++) {
        sr[p] = 0;
        sg[p] = 0;
        sb[p] = 0;
      }
    }
    const yq = y * 256 + 128;
    for (let b = 0; b < NB * 2; b++) {
      if (y < st.y0[b] || y >= st.y1[b]) continue;
      const amp0 = st.amp[b];
      if (amp0 < 4) continue;
      const t15 = (((yq - st.ys[b]) * st.iv[b]) >> 8);
      const xc = st.xs[b] + (((st.xe[b] - st.xs[b]) * t15) >> 15);
      const hw = st.w0[b] + (((st.w1[b] - st.w0[b]) * t15) >> 15);
      const hq = (hw * st.sqf[b]) >> 8;
      const hqe = hq < 160 ? 160 : hq;
      const kt = t15 >> 7;
      let amp = b < NB ? (amp0 * ALT[kt]) >> 8 : (amp0 * ALR[kt > 63 ? 63 : kt]) >> 8;
      if (amp < 2) continue;
      if (b >= NB && (y & 1)) continue;
      {
        const fxm = (xc >> 8) < 0 ? 0 : (xc >> 8) > 63 ? 63 : xc >> 8;
        const fvm = FA[((y + st.fyA) & 63) * 64 + ((fxm + st.fxA) & 63)];
        amp = (amp * (192 + ((fvm * 74) >> 8))) >> 8;
      }
      const ampc = hq < 160 ? (amp * hq / 160) | 0 : amp;
      // the core
      const inv = INV8[(hqe >> 3) > 255 ? 255 : (hqe >> 3)];
      const rc = (hqe * 53) >> 5;
      let xa = (xc - rc) >> 8;
      let xb = (xc + rc) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const kr = (ampc * st.ccr[b]) >> 8;
      const kg = (ampc * st.ccg[b]) >> 8;
      const kb = (ampc * st.ccb[b]) >> 8;
      for (let x = xa; x <= xb; x++) {
        let d = x * 256 + 128 - xc;
        if (d < 0) d = -d;
        const idx = (d * inv) >> 16;
        if (idx > 63) continue;
        const c = CORE[idx];
        rr[x] += (kr * c) >> 8;
        gg[x] += (kg * c) >> 8;
        bb[x] += (kb * c) >> 8;
      }
      // the skirt of lit smoke, in blocks two lights wide, on every fourth row
      if (!ev || b >= NFF * 3) continue; // only the front lights light the smoke round their beams
      const wsq = (hqe * st.sk[b]) >> 8;
      const ws = wsq > 1408 ? 1408 : wsq;
      const inv2 = INV8[ws >> 3];
      const rs = (ws * 53) >> 5;
      let pa = (xc - rs) >> 9;
      let pb = (xc + rs) >> 9;
      if (pa < 0) pa = 0;
      if (pb > HW - 1) pb = HW - 1;
      const sa = (amp * st.ska[b]) >> 8;
      const pr = st.scr[b];
      const pg = st.scg[b];
      const pbl = st.scb[b];
      for (let p = pa; p <= pb; p++) {
        let d = p * 512 + 256 - xc;
        if (d < 0) d = -d;
        const idx = (d * inv2) >> 16;
        if (idx > 63) continue;
        const a = (sa * SKIRT[idx]) >> 8;
        sr[p] += (a * pr) >> 8;
        sg[p] += (a * pg) >> 8;
        sb[p] += (a * pbl) >> 8;
      }
    }
    // the floor spots
    for (let b = 0; b < NB; b++) {
      const dy = yq - st.spy[b];
      const ryl = st.syl[b];
      if (dy > ryl || -dy > ryl) continue;
      const pa = st.spa[b];
      if (pa < 4) continue;
      const vv = (dy * st.siy[b]) >> 16;
      const v2 = vv * vv;
      const ix = st.six[b];
      const sx = st.spx[b];
      const rxl = st.sxl[b];
      let xa = (sx - rxl) >> 8;
      let xb = (sx + rxl) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const cr = st.ccr[b];
      const cg = st.ccg[b];
      const cb = st.ccb[b];
      for (let x = xa; x <= xb; x++) {
        const uu = (((x * 256 + 128 - sx) * ix) >> 16);
        const r2 = uu * uu + v2;
        const idx = r2 >> 3;
        if (idx > 330) continue;
        const a = (pa * SPOT[idx]) >> 8;
        rr[x] += (a * cr) >> 8;
        gg[x] += (a * cg) >> 8;
        bb[x] += (a * cb) >> 8;
      }
    }
    // the lenses on the trusses
    for (let i = 0; i < NF; i++) {
      const a0 = st.lit[i];
      if (a0 < 4) continue;
      const dy = yq - st.loy[i];
      if (dy > 512 || -dy > 512) continue;
      const sx = st.lox[i];
      const vv = (dy * 32 / 512) | 0;
      const v2 = vv * vv;
      for (let x = (sx - 768) >> 8; x <= (sx + 768) >> 8; x++) {
        if (x < 0 || x >= W) continue;
        const uu = (((x * 256 + 128 - sx) * 64) >> 8);
        const r2 = uu * uu + v2;
        const idx = r2 >> 3;
        if (idx > 287) continue;
        const a = (a0 * SPOT[idx]) >> 8;
        rr[x] += (a * 255) >> 8;
        gg[x] += (a * 250) >> 8;
        bb[x] += (a * 240) >> 8;
      }
    }
    // the smoke itself: its density, lit by what hangs in it and, in a hit, from the truss.
    // Worked out for a block of two lights by four rows and kept for the three rows below.
    if (ev) {
      const yA = (y + st.fyA) & 63;
      const yB = (y + st.fyB) & 63;
      const gy = 253 - y * 2 > 40 ? 253 - y * 2 : 40;
      for (let p = 0; p < HW; p++) {
        const x = p * 2;
        const fa = FA[yA * 64 + ((x + st.fxA) & 63)];
        const fb = FB[yB * 64 + ((63 - x + st.fxB) & 63)];
        const fm = 90 + ((fa + fb) >> 1) * 2;
        const am = (gy * fm) >> 8;
        let r = ((sr[p] * fm) >> 8) + ((st.ambR * am) >> 8);
        let g = ((sg[p] * fm) >> 8) + ((st.ambG * am) >> 8);
        let b = ((sb[p] * fm) >> 8) + ((st.ambB * am) >> 8);
        if (wash > 0) {
          const wa = (((wash * gy) >> 8) * fm) >> 9;
          r += (wa * st.wc0) >> 8;
          g += (wa * st.wc1) >> 8;
          b += (wa * st.wc2) >> 8;
        }
        mr[p] = r;
        mg[p] = g;
        mb[p] = b;
        qr[p] = r > 200 ? TONE[r > 1023 ? 1023 : r] : r;
        qg[p] = g > 200 ? TONE[g > 1023 ? 1023 : g] : g;
        qb[p] = b > 200 ? TONE[b > 1023 ? 1023 : b] : b;
      }
    }
    for (let p = 0; p < HW; p++) {
      const m0 = mr[p];
      const m1 = mg[p];
      const m2 = mb[p];
      for (let x = p * 2; x < p * 2 + 2; x++) {
        if ((rr[x] | gg[x] | bb[x]) === 0) {
          display.setPixel(x, y, qr[p], qg[p], qb[p]);
          continue;
        }
        let r = rr[x] + m0;
        let g = gg[x] + m1;
        let b = bb[x] + m2;
        if (r > 200) r = TONE[r > 1023 ? 1023 : r];
        if (g > 200) g = TONE[g > 1023 ? 1023 : g];
        if (b > 200) b = TONE[b > 1023 ? 1023 : b];
        display.setPixel(x, y, r, g, b);
      }
    }
  }
}
