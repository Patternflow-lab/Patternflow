// ===== Patternflow pattern =====
// Title:   Firefall
// Family:  cascade
// Idea:    A thin waterfall drops the whole height of a dark cliff in the last light of the day, so the fall burns gold and orange against blue rock, the wind writes its gusts into the ribbon as kinks that run down it at the speed of the water, the flow comes in thicker and thinner stretches that fall with it, gaps in the clouds throw patches of sun onto the cliff that drift across it and cut the glow on the water into lit and shadowed stretches, and the spray at the foot catches the light.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The Firefall of Horsetail Fall in Yosemite, which glows orange for a few minutes on some evenings in February when the setting sun slips under the clouds (from memory); the water's path is the wind's history integrated over the time each drop has been falling, original, pattern round 384
// Round:   386
// ===============================
// @matrix 64x128
// @knobs Wind=-1..1, Flow=0..4, Sunline=-1..1, Tiers=0..1
//
// Knob 1: Wind. Which way the wind blows and how hard. At -1 it blows from the right and lays the whole fall over to the left, with violent gusts, and drags the cloud shadows left across the cliff; at 0, the opening, a light breeze sways the ribbon both ways; at 1 it blows from the left.
// Knob 2: Flow. How much water goes over. At 0 it is a thread that frays into spray before it lands; at 2, the opening, a ribbon some five LEDs wide at the top that spreads as it falls; at 4 a curtain that reaches the foot in one piece, throws a glow on the rock beside it and fills the pool with mist.
// Knob 3: Sunline. How far down the sun reaches. At -1 the fall is a pale blue ghost with only its top lip lit and the cliff stays blue; at 0, the opening, the sun's edge sits just below the foot of the fall and wobbles across it, and the sun breaks through the clouds onto patches of the cliff; at 1 it lights all of the fall and the whole cliff face, a dim copper, and the sky turns red as well.
// Knob 4: Tiers. How many drops the water takes. At 0.06, the opening, one sheer fall; turning it up breaks the fall at one, two, three and four ledges where it lands, spreads sideways and drops again, and each landing throws a veil of spray over the rock.

const W = 64;
const H = 128;
const CX = 32; // the column the fall starts in
const Y0 = 24; // the row it leaves the lip
const YB = 112; // the row it lands
const LEN = YB - Y0;
const NS = 96; // samples of wind kept, sixteen a second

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
const TN2 = new Uint8Array(4096); // smooth noise on a torus 64 texels across
const WT = new Uint8Array(512 * 64); // the water's streaks: 512 sixteenths of a second by 64 lanes
const ROCK = new Uint8Array(W * H); // the cliff face's lightness
const RIM = new Uint8Array(W); // the row the cliff's top edge is on, by column
const SMT = new Uint8Array(257); // a smooth step
const PROF = new Uint8Array(384); // the ribbon's density across, by Q8 fraction of its half width
const HAL = new Uint8Array(256); // the glow the water throws on the rock, by half LEDs from its middle
const MST = new Uint8Array(512); // the mist's shape by squared distance in Q8
const DRP = new Uint8Array(LEN + 1); // how far the wind has had hold of the water, by rows fallen
const IDXQ = new Int32Array(LEN + 1); // sixteenths of a second a drop has fallen in Q8, by rows fallen
const WLR = new Uint8Array(256); // lit water: colour by brightness
const WLG = new Uint8Array(256);
const WLB = new Uint8Array(256);
const WCR = new Uint8Array(256); // water in shadow
const WCG = new Uint8Array(256);
const WCB = new Uint8Array(256);
const KCR = new Uint8Array(256); // rock in shadow
const KCG = new Uint8Array(256);
const KCB = new Uint8Array(256);
const KWR = new Uint8Array(256); // rock the sun reaches
const KWG = new Uint8Array(256);
const KWB = new Uint8Array(256);
const SUNX = new Int32Array(W); // how much of the low sun reaches the cliff, by column, Q8
const TOFF = new Int32Array(5); // where each tier starts, Q8 LEDs from the middle
const TTM = new Int32Array(5); // each tier's own stretch of the streak table

// ---- state that follows the wind and the clock ----
const WR = new Int32Array(128); // the wind, a ring of samples
const FR = new Int32Array(128); // the flow at the lip, a ring of samples
const PW = new Int32Array(NS + 2); // running sums of the wind, newest first
const XC = new Int32Array(H); // where the ribbon is in this row, Q8 LEDs
const HW = new Int32Array(H); // its half width, Q8
const INV = new Int32Array(H);
const DEN = new Int32Array(H); // how much water there is in this row
const LGT = new Int32Array(H); // how much sun reaches the water in this row, after the clouds
const LBR = new Int32Array(H); // how far the sun's edge has let the cliff light up in this row, before the clouds
const DG = new Int32Array(17 * 33); // where the clouds let the sun onto the cliff, a point every four LEDs, 0 to 255
const VG = new Int32Array(33); // the cloud field down the fall's column, a point every four rows
const RW = new Int32Array(17); // the DG row for the row being drawn
const QR = new Int32Array(64); // how much sun lands on the cliff in each column of the row being drawn
const LSH = new Int32Array(H); // how light or dark the cliff is on this row where a ledge juts out, Q8
const LEDGE = [300, 340, 370, 370, 300, 130, 120, 150, 185, 215, 240, 252]; // from three rows above a ledge to eight below
const SPS = new Int32Array(H); // the spray a ledge throws up, by row
const SPX = new Int32Array(H); // and where it is, Q8
const TR0 = new Int32Array(H); // the row's place in the streak table
const TR1 = new Int32Array(H);
const TFR = new Int32Array(H);
const TLN = new Int32Array(H);
const RK = new Uint8Array(H); // 0 rock and sky, 1 the fall, 2 a ledge
const LDA = new Int32Array(H); // for a ledge row, where the water that landed on it is, Q8
const LDB = new Int32Array(H); // and where the next drop starts
const EY2 = new Int32Array(H); // the mist's squared distance down the plume, Q8
const SKR = new Int32Array(40);
const SKG = new Int32Array(40);
const SKB = new Int32Array(40);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// value noise on a torus of P cells, 0 to 255
function vnoise(tx, ty, P, s) {
  const gx = tx * P, gy = ty * P;
  const ix = gx >> 8, iy = gy >> 8;
  let fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const ix1 = ix + 1 === P ? 0 : ix + 1;
  const iy1 = iy + 1 === P ? 0 : iy + 1;
  const a = hash(ix, iy, s) & 255, b = hash(ix1, iy, s) & 255;
  const c = hash(ix, iy1, s) & 255, d = hash(ix1, iy1, s) & 255;
  const top = a * (256 - fx) + b * fx;
  const bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

// value noise on the plane at Q8 lattice coordinates, no wrap, 0 to 255
function vq(xq, yq, s) {
  const ix = xq >> 8, iy = yq >> 8;
  let fx = xq & 255, fy = yq & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const a = hash(ix, iy, s) & 255, b = hash(ix + 1, iy, s) & 255;
  const c = hash(ix, iy + 1, s) & 255, d = hash(ix + 1, iy + 1, s) & 255;
  const top = a * (256 - fx) + b * fx;
  const bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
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

function isqrt(v) {
  let r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

function smooth(v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

let CR = 0, CG = 0, CB = 0;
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

const WLIT = [[0, 96, 30, 14], [60, 176, 70, 22], [120, 246, 128, 38], [180, 255, 186, 68], [230, 255, 228, 138], [255, 255, 248, 212]];
const WSHD = [[0, 22, 32, 58], [90, 70, 98, 146], [180, 148, 184, 222], [255, 216, 232, 252]];
const RSHD = [[0, 3, 4, 10], [90, 11, 14, 32], [180, 22, 27, 54], [255, 44, 52, 80]];
const SWARM = [[0, 14, 16, 56], [110, 72, 38, 92], [200, 214, 104, 70], [256, 255, 164, 62]];
const SCOOL = [[0, 10, 12, 38], [256, 52, 70, 120]];
const RSUN = [[0, 24, 8, 8], [90, 118, 46, 20], [180, 222, 108, 36], [255, 255, 178, 70]];

function buildTables() {
  for (let i = 0; i <= 256; i++) SMT[i] = smooth(i) > 255 ? 255 : smooth(i);
  for (let u = 0; u < 384; u++) {
    let p = (65536 - u * u) >> 8;
    if (p < 0) p = 0;
    const q = (p * p) >> 8;
    PROF[u] = q > 255 ? 255 : q;
  }
  for (let i = 0; i < 256; i++) {
    const cut = 256 - smooth((((i - 14) * 256) / 26) | 0);
    HAL[i] = (((255 * 120) / (120 + i * i) | 0) * cut) >> 8;
  }
  for (let d = 0; d <= LEN; d++) DRP[d] = smooth(((d * 256) / 18) | 0) > 255 ? 255 : smooth(((d * 256) / 18) | 0);
  for (let i = 0; i < 512; i++) {
    const s = smooth(256 - i);
    MST[i] = s > 255 ? 255 : s;
  }
  for (let d = 0; d <= LEN; d++) IDXQ[d] = isqrt(59 * d * 65536);
  for (let i = 0; i < 256; i++) {
    ramp(WLIT, i); WLR[i] = CR; WLG[i] = CG; WLB[i] = CB;
    ramp(WSHD, i); WCR[i] = CR; WCG[i] = CG; WCB[i] = CB;
    ramp(RSHD, i); KCR[i] = CR; KCG[i] = CG; KCB[i] = CB;
    ramp(RSUN, i > 205 ? 255 : i + 50); KWR[i] = CR; KWG[i] = CG; KWB[i] = CB;
  }
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) TN2[y * 64 + x] = (vnoise(x * 4, y * 4, 8, 61) * 3 + vnoise(x * 4, y * 4, 16, 62)) >> 2;
  }
  // the streaks: for each lane a smooth run of values over 32 seconds that closes on itself
  for (let ln = 0; ln < 64; ln++) {
    for (let t = 0; t < 512; t++) {
      const i1 = t >> 3, f1 = (t & 7) * 32;
      const s1 = (f1 * f1 * (768 - 2 * f1)) >> 16;
      const a1 = hash(i1, ln, 71) & 255, b1 = hash((i1 + 1) & 63, ln, 71) & 255;
      const n1 = (a1 * (256 - s1) + b1 * s1) >> 8;
      const i2 = t >> 2, f2 = (t & 3) * 64;
      const s2 = (f2 * f2 * (768 - 2 * f2)) >> 16;
      const a2 = hash(i2, ln, 72) & 255, b2 = hash((i2 + 1) & 127, ln, 72) & 255;
      const n2 = (a2 * (256 - s2) + b2 * s2) >> 8;
      let v = ((n1 * 2 + n2) / 3 | 0) - 70;
      v = v * 3;
      WT[t * 64 + ln] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  // the cliff: streaks where water has run, blocks, and strata
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a = vq(x * 190, y * 21, 51);
      const b = vq(x * 60, y * 40, 52);
      const c = vq(x * 20, y * 90, 54);
      const g = vq(x * 500, y * 420, 53);
      let v = ((a * 4 + b * 2 + c + g) / 8 | 0) - 112;
      v = 64 + v * 2;
      ROCK[y * W + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  for (let x = 0; x < W; x++) {
    let r = 17 + ((vnoise((x * 4) & 255, 10, 7, 31) - 128) >> 4);
    const dx = x > CX ? x - CX : CX - x;
    if (dx <= 2) r = Y0;
    else if (dx <= 4) r = r < Y0 - 3 ? Y0 - 3 : r;
    RIM[x] = r;
  }
  for (let x = 0; x < W; x++) SUNX[x] = 256 - ((x * 100) >> 6);
}

function newState() {
  return {
    built: false,
    tms: 0, tr: 0, fr: 0, n: 0,
    wS: 80, wLean: 0,
    gNext: 0, gStart: 0, gDur: 0, gAmp: 0,
    sNext: 0, sStart: 0, sDur: 0, sAmp: 0,
    nT: 1, lt: -1,
    fa: 156, tm: 100, rockLit: 0, skyWarm: 128, xi: 8192, mstr: 128, mwx: 2400, minv: 7000, mx: 0, mdx: 0, spw: 2400, spi: 7000, cf: 0, hg: 252,
  };
}

function pushSample(st, n) {
  // gusts
  if (st.gDur === 0 && n >= st.gNext) {
    st.gStart = n;
    st.gDur = 24 + (rnd() % 32);
    const amp = 60 + ((st.wS * 100) >> 8) + (rnd() % 40);
    const al = st.wLean < 0 ? -st.wLean : st.wLean;
    const sign = al > 20 ? (st.wLean < 0 ? -1 : 1) : (rnd() & 1) ? 1 : -1;
    st.gAmp = sign * amp;
  }
  let g = 0;
  if (st.gDur !== 0) {
    const i = n - st.gStart;
    if (i >= st.gDur) {
      st.gDur = 0;
      st.gNext = n + 80 + (((240 - st.wS) * 200) >> 8) + (rnd() % 240);
    } else {
      g = (SIN[((i * 512) / st.gDur) | 0] * st.gAmp) >> 14;
    }
  }
  const n1 = nz1(Math.imul(n, 3724), 41);
  const n2 = nz1(Math.imul(n, 1138), 42);
  const n3 = nz1(Math.imul(n, 9300), 43);
  const n4 = nz1(Math.imul(n, 90), 44); // the breeze's own slow turning, a lull and a lean every minute or so
  WR[n & 127] = st.wLean + (((n1 - 128) * st.wS) >> 8) + (((n2 - 128) * st.wS) >> 9) + (((n3 - 128) * st.wS) >> 10) + (((n4 - 128) * 80) >> 8) + g;
  // surges in the flow
  if (st.sDur === 0 && n >= st.sNext) {
    st.sStart = n;
    st.sDur = 36 + (rnd() % 40);
    st.sAmp = 130 + (rnd() % 120);
  }
  let sg = 0;
  if (st.sDur !== 0) {
    const i = n - st.sStart;
    if (i >= st.sDur) {
      st.sDur = 0;
      st.sNext = n + 300 + (rnd() % 500);
    } else {
      sg = (SIN[((i * 512) / st.sDur) | 0] * st.sAmp) >> 14;
    }
  }
  const f1 = nz1(Math.imul(n, 2300), 47);
  const f2 = nz1(Math.imul(n, 7800), 48);
  FR[n & 127] = 256 + (((f1 - 128) * 90) >> 8) + (((f2 - 128) * 40) >> 8) + sg;
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables();
  for (let i = 0; i < 5; i++) {
    TOFF[i] = i === 0 ? 0 : ((rnd() % 13) - 6) * 256;
    TTM[i] = (rnd() & 511) << 8;
  }
  const st = params.st;
  st.gNext = 1040 + (rnd() % 120);
  st.sNext = 1200 + (rnd() % 300);
  st.n = 904;
  st.fr = 0;
  for (let n = 905; n <= 1000; n++) {
    st.n = n;
    pushSample(st, n);
  }
  st.built = true;
}

// bilinear read of the 64 by 64 noise at Q8 texel coordinates
function samp2(xq, yq) {
  const ix = (xq >> 8) & 63, iy = (yq >> 8) & 63;
  const ix1 = (ix + 1) & 63, iy1 = (iy + 1) & 63;
  const fx = xq & 255, fy = yq & 255;
  const top = TN2[iy * 64 + ix] * (256 - fx) + TN2[iy * 64 + ix1] * fx;
  const bot = TN2[iy1 * 64 + ix] * (256 - fx) + TN2[iy1 * 64 + ix1] * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const lean = Math.floor(k1 * 100);
  const absLean = lean < 0 ? -lean : lean;
  const S = 80 + (((absLean * 160) / 100) | 0);
  const fl = Math.floor(k2 * 64);
  const fa = Math.min(255, 56 + ((fl * 200) >> 8));
  const nT = 1 + Math.min(4, Math.floor(k4 * 5));
  const s3 = Math.floor(k3 * 128);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.wS = S;
  st.wLean = lean;
  st.fa = fa;
  st.hg = 96 + fa; // the glow on the rock grows with the flow
  st.nT = nT;

  // the wind and the flow are sampled sixteen times a second
  const acc = st.fr + ((ms * 1049) >> 8);
  const steps = acc >> 8;
  st.fr = acc & 255;
  for (let k = 0; k < steps; k++) {
    st.n++;
    pushSample(st, st.n);
  }
  const n = st.n;
  const fr = st.fr; // how far into the newest sample the clock is
  PW[0] = 0;
  for (let j = 0; j < NS; j++) PW[j + 1] = PW[j] + WR[(n - j) & 127];
  const w0 = WR[n & 127];

  // where the sun's edge lies, and the clouds that cut it
  let tm;
  if (s3 < 0) tm = 24 + (((s3 + 128) * 96) >> 7);
  else tm = 120 + ((s3 * 40) >> 7);
  tm += (SIN[(Math.imul(t, 61) >>> 16) & 1023] * 8) >> 14;
  tm += (SIN[(Math.imul(t, 97) >>> 16) & 1023] * 5) >> 14;
  const rockLit = 200 + (s3 > 0 ? -((s3 * 100) >> 7) : (s3 * 200) >> 7);
  const skyWarm = 80 + (((s3 + 128) * 170) >> 8);
  st.rockLit = rockLit;
  st.skyWarm = skyWarm;
  const cphA = Math.imul(t, 4800) >>> 16; // a texel in three and a half seconds
  const cphB = Math.imul(t, 6600) >>> 16;
  const cphC = Math.imul(t, 3000) >>> 16;
  // clouds: two drifting fields, read every four LEDs. The sun lands on the cliff where they thin.
  const thr = 128 - ((s3 * 54) >> 7);
  const grid = (st.cf & 3) === 0; // the clouds creep, so the field is read one frame in four
  st.cf = (st.cf + 1) & 3;
  for (let gy = 0; gy <= 32 && grid; gy++) {
    for (let gx = 0; gx <= 16; gx++) {
      const n1 = samp2(gx * 900 + cphA - lean * 20, gy * 720 + cphC);
      const n2 = samp2(gx * 1400 + 1024 - cphB - lean * 32, gy * 1100 + 4096 + (cphA >> 1));
      const v = ((n1 * 3 + n2 * 2) / 5) | 0;
      let d = (v - thr) * 6;
      d = d < 0 ? 0 : d > 255 ? 255 : d;
      DG[gy * 17 + gx] = (d * SUNX[gx > 15 ? 63 : gx * 4]) >> 8;
      if (gx === 8) VG[gy] = v;
    }
  }
  for (let y = 0; y < H; y++) {
    const v = (((tm - y) * 256) / 14 | 0) + 128;
    const lb = SMT[v < 0 ? 0 : v > 256 ? 256 : v];
    const gy = y >> 2, fy = y & 3;
    const cv = (VG[gy] * (4 - fy) + VG[gy + 1] * fy) >> 2;
    let cn = (100 - cv) * 8;
    cn = cn < 0 ? 0 : cn > 255 ? 255 : cn;
    LGT[y] = (lb * (256 - ((cn * 235) >> 8))) >> 8;
    LBR[y] = lb;
  }

  // the rows: where the water is, how wide, how thick, and which bit of the streak table it reads
  for (let y = 0; y < H; y++) RK[y] = 0;
  const hwBase = 150 + fa * 3;
  const hwSlope = 6 + (fa >> 5);
  const brk = ((256 - fa) * 3) >> 1;
  const dnf = fa + (fa < 156 ? ((156 - fa) * 100) >> 7 : 0); // a thin fall still shines
  for (let i = 0; i < nT; i++) {
    const a = Y0 + ((i * LEN) / nT | 0);
    const b = Y0 + (((i + 1) * LEN) / nT | 0);
    const offq = TOFF[i];
    for (let y = a; y < b; y++) {
      const d = y - a;
      RK[y] = 1;
      const h8 = IDXQ[d] - fr;
      let c, fe;
      if (h8 <= 0) {
        c = 0;
        fe = FR[n & 127];
      } else if (h8 <= fr) {
        c = (h8 * w0) >> 8;
        fe = FR[n & 127];
      } else {
        const g8 = h8 - fr;
        const kk = g8 >> 8, ff = g8 & 255;
        c = ((fr * w0) >> 8) + PW[kk + 1] - PW[1] + ((WR[(n - kk - 1) & 127] * ff) >> 8);
        const k = h8 >> 8, f2 = h8 & 255;
        fe = (FR[(n - k) & 127] * (256 - f2) + FR[(n - k - 1) & 127] * f2) >> 8;
      }
      XC[y] = CX * 256 + offq + ((((c * 10) >> 4) * DRP[d]) >> 8);
      const hw = hwBase + ((d * hwSlope * 256) >> 8) + (fe > 256 ? ((fe - 256) * 3) : 0);
      HW[y] = hw;
      INV[y] = ((1 << 24) / hw) | 0;
      let dn = (dnf * fe) >> 8;
      dn = (dn * (256 - ((d * brk) >> 8))) >> 8;
      dn = dn > 255 ? 255 : dn < 0 ? 0 : dn;
      if (b - y <= 8) dn = (dn * ((b - y) * 28 + 32)) >> 8;
      DEN[y] = dn;
      const s8 = (n << 8) + fr - IDXQ[d] + TTM[i];
      TR0[y] = ((s8 >> 8) & 511) * 64;
      TR1[y] = (((s8 >> 8) + 1) & 511) * 64;
      TFR[y] = s8 & 255;
    }
    if (i > 0) {
      // a ledge: the water that landed spreads along it to where the next drop starts
      RK[a - 1] = 2;
      RK[a] = 2;
      LDA[a - 1] = XC[a - 2];
      LDB[a - 1] = XC[a + 1];
      LDA[a] = XC[a - 2];
      LDB[a] = XC[a + 1];
    }
  }

  // sky rows
  for (let y = 0; y < 40; y++) {
    const tt = y >= 22 ? 256 : ((y * 256) / 22) | 0;
    ramp(SWARM, tt);
    const wr = CR, wg = CG, wb = CB;
    ramp(SCOOL, tt);
    SKR[y] = CR + (((wr - CR) * skyWarm) >> 8);
    SKG[y] = CG + (((wg - CG) * skyWarm) >> 8);
    SKB[y] = CB + (((wb - CB) * skyWarm) >> 8);
  }

  // the mist where the water lands
  st.xi = XC[YB - 1];
  const fb = FR[n & 127];
  let ms2 = (fa * 3 * (fb > 128 ? fb : 128)) >> 9;
  ms2 = ms2 > 400 ? 400 : ms2;
  st.mstr = ms2;
  st.mwx = 900 + fa * 12;
  st.minv = ((1 << 24) / st.mwx) | 0;
  const rup = 8 + ((fa * 10) >> 8);
  const rdn = 12 + ((fa * 10) >> 8);
  for (let y = 90; y < H; y++) {
    const dy = y - 108;
    const ey = dy < 0 ? ((-dy * 256) / rup) | 0 : ((dy * 256) / rdn) | 0;
    EY2[y] = (ey * ey) >> 8;
  }
  // spray where the water lands on a ledge, and the rock that juts out there
  for (let y = 0; y < H; y++) { SPS[y] = 0; LSH[y] = 256; }
  st.spw = 2400 + fa * 10;
  st.spi = ((1 << 24) / st.spw) | 0;
  let sps = (ms2 * 300) >> 8;
  if (sps > 260) sps = 260;
  for (let i = 1; i < nT; i++) {
    const a = Y0 + ((i * LEN) / nT | 0);
    const sx = XC[a - 2];
    for (let k = 0; k < 12; k++) LSH[a - 3 + k] = LEDGE[k];
    for (let dy = -16; dy <= 9; dy++) {
      const s = ((dy < 0 ? (16 + dy) * 16 : 252 - dy * 28) * sps) >> 8;
      if (s > SPS[a + dy]) {
        SPS[a + dy] = s;
        SPX[a + dy] = sx;
      }
    }
  }
  st.mx = Math.imul(t, 40000) >>> 16;
  st.mdx = (SIN[(Math.imul(t, 733) >>> 16) & 1023] * 600) >> 14;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const rockLit = st.rockLit;
  const nT = st.nT;
  for (let y = 0; y < H; y++) {
    const rk = RK[y];
    const light = LGT[y];
    const xc = XC[y];
    const hw = HW[y];
    const inv = INV[y];
    const dn0 = DEN[y];
    const lr = (LBR[y] * rockLit) >> 8;
    let nzx = -1, nzv = 0, qx = -1, qv = 0, skx = -1, skv = 0;
    const sp = SPS[y];
    let slo = 64, shi = -1; // the columns a ledge's spray can reach in this row
    let vr = 0, vg = 0, vb = 0; // and its colour in this row's light
    if (sp > 0) {
      vr = (WLR[170] * light + WCR[170] * (256 - light)) >> 8;
      vg = (WLG[170] * light + WCG[170] * (256 - light)) >> 8;
      vb = (WLB[170] * light + WCB[170] * (256 - light)) >> 8;
      slo = (SPX[y] - st.spw - 256) >> 8;
      shi = (SPX[y] + st.spw + 256) >> 8;
      if (slo < 0) slo = 0;
      if (shi > 63) shi = 63;
    }
    let mlo = 64, mhi = -1; // the columns the mist can reach in this row
    if (y >= 90) {
      mlo = (st.xi - st.mwx - 512) >> 8;
      mhi = (st.xi + st.mwx + 512) >> 8;
      if (mlo < 0) mlo = 0;
      if (mhi > 63) mhi = 63;
    }
    if (lr > 0) {
      const gy = y >> 2, fy = y & 3;
      for (let g = 0; g < 17; g++) RW[g] = ((((DG[gy * 17 + g] * (4 - fy) + DG[gy * 17 + 17 + g] * fy) >> 2) * lr) >> 8);
      for (let g = 0; g < 16; g++) {
        const a = RW[g], b = RW[g + 1], x4 = g * 4;
        QR[x4] = a;
        QR[x4 + 1] = (a * 3 + b) >> 2;
        QR[x4 + 2] = (a + b) >> 1;
        QR[x4 + 3] = (a + b * 3) >> 2;
      }
    }
    const t0 = TR0[y], t1 = TR1[y], tf = TFR[y];
    const hdn = (((dn0 * light) >> 8) * st.hg) >> 8;
    const lsh = LSH[y];
    for (let x = 0; x < W; x++) {
      let r, g, b;
      if (y < Y0 && y < RIM[x]) { // no cliff top reaches below the lip's row
        // sky
        const sy = y < 40 ? y : 39;
        if ((x & 62) !== skx) {
          skx = x & 62;
          skv = samp2(skx * 70 + (st.mx >> 3), y * 150 + 2000);
        }
        const sn = 120 + (skv >> 1);
        r = (SKR[sy] * sn) >> 8; g = (SKG[sy] * sn) >> 8; b = (SKB[sy] * sn) >> 8;
      } else {
        const lum = ROCK[y * W + x];
        r = KCR[lum]; g = KCG[lum]; b = KCB[lum];
        if (lr > 0) {
          const q = QR[x];
          if (q > 0) {
            r += (KWR[lum] * q) >> 8; g += (KWG[lum] * q) >> 8; b += (KWB[lum] * q) >> 8;
          }
        }
        if (rk !== 0) {
          const dxq = x * 256 + 128 - xc;
          const a = dxq < 0 ? -dxq : dxq;
          if (lsh !== 256) {
            const ws = 256 - (a >> 5);
            if (ws > 0) {
              const f = 256 + (((lsh - 256) * ws) >> 8);
              r = (r * f) >> 8; g = (g * f) >> 8; b = (b * f) >> 8;
            }
          }
          // glow on the rock
          if (a < 5120) {
            const h = (HAL[a >> 7] * hdn) >> 9;
            if (h > 0) {
              const hr = (h * (96 + (lum >> 1))) >> 8;
              r += hr; g += (hr * 115) >> 8; b += (hr * 28) >> 8;
            }
          }
          if (rk === 2) {
            const lo = (LDA[y] < LDB[y] ? LDA[y] : LDB[y]) - 512;
            const hi = (LDA[y] < LDB[y] ? LDB[y] : LDA[y]) + 512;
            const xq = x * 256 + 128;
            if (xq > lo && xq < hi) {
              const e2 = xq < lo + 768 ? xq - lo : xq > hi - 768 ? hi - xq : 768;
              const fb = ((e2 * 255) / 768 | 0);
              const fl = WT[t0 + ((x * 3) & 63)];
              let wbf = 96 + (fl >> 2) + (fb >> 2);
              wbf = wbf > 255 ? 255 : wbf;
              const fr = (WLR[wbf] * light + WCR[wbf] * (256 - light)) >> 8;
              const fg = (WLG[wbf] * light + WCG[wbf] * (256 - light)) >> 8;
              const fbl = (WLB[wbf] * light + WCB[wbf] * (256 - light)) >> 8;
              const al = (fb * 230) >> 8;
              r = (r * (256 - al) + fr * al) >> 8;
              g = (g * (256 - al) + fg * al) >> 8;
              b = (b * (256 - al) + fbl * al) >> 8;
            }
          }
          if (a < ((hw * 346) >> 8)) {
            const lq = dxq + 40 * 256;
            const ln = lq >> 8, lf = lq & 255;
            const a00 = WT[t0 + ln], a10 = WT[t0 + ln + 1], a01 = WT[t1 + ln], a11 = WT[t1 + ln + 1];
            const top = a00 * (256 - lf) + a10 * lf;
            const bot = a01 * (256 - lf) + a11 * lf;
            const stk = ((top * (256 - tf) + bot * tf) >> 16);
            let uq = (a * inv) >> 16;
            uq += ((stk - 128) * 50) >> 8;
            const pr = uq < 0 ? PROF[0] : uq > 383 ? 0 : PROF[uq];
            const dn = (pr * dn0) >> 8;
            if (dn > 0) {
              let wb = (dn * (130 + ((stk * 150) >> 8))) >> 8;
              wb = wb > 255 ? 255 : wb;
              const wr = (WLR[wb] * light + WCR[wb] * (256 - light)) >> 8;
              const wg = (WLG[wb] * light + WCG[wb] * (256 - light)) >> 8;
              const wbl = (WLB[wb] * light + WCB[wb] * (256 - light)) >> 8;
              let al = dn + (dn >> 1);
              al = al > 256 ? 256 : al;
              r = (r * (256 - al) + wr * al) >> 8;
              g = (g * (256 - al) + wg * al) >> 8;
              b = (b * (256 - al) + wbl * al) >> 8;
            }
          }
        }
      }
      if (x >= mlo && x <= mhi) {
        const dxm = x * 256 + 128 - st.xi;
        const am = dxm < 0 ? -dxm : dxm;
        const ex = (am * st.minv) >> 16;
        const e = ((ex * ex) >> 8) + EY2[y];
        if (e < 256) {
          if ((x & 62) !== nzx) {
            nzx = x & 62; // the mist's grain is wider than two LEDs, so a pair shares one read
            nzv = samp2(nzx * 100 + st.mdx + 5000, y * 100 + 20000 - st.mx);
          }
          let c = nzv * 3 - 250;
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          const e2 = e < 128 ? e * 2 : 256;
          const core = e2 < 256 ? (MST[e2] * 70) >> 8 : 0;
          let m = ((((MST[e] * c) >> 8) + core) * st.mstr) >> 8;
          if (m > 255) m = 255;
          if (m > 0) {
            const mb = 110 + (m >> 1);
            const mr = (WLR[mb] * light + WCR[mb] * (256 - light)) >> 8;
            const mg = (WLG[mb] * light + WCG[mb] * (256 - light)) >> 8;
            const mbl = (WLB[mb] * light + WCB[mb] * (256 - light)) >> 8;
            r += (mr * m) >> 9; g += (mg * m) >> 9; b += (mbl * m) >> 9;
          }
        }
      }
      if (x >= slo && x <= shi) {
        const dxs = x * 256 + 128 - SPX[y];
        const ex = ((dxs < 0 ? -dxs : dxs) * st.spi) >> 16;
        const e = (ex * ex) >> 8;
        if (e < 256) {
          if ((x & 62) !== qx) {
            qx = x & 62;
            qv = samp2(qx * 100 + st.mdx + 12000, y * 100 + 26000 - st.mx);
          }
          let c = qv * 2 - 70;
          c = c < 0 ? 0 : c > 255 ? 255 : c;
          let m = ((((MST[e] * c) >> 8) + (MST[e] >> 1)) * sp) >> 8;
          if (m > 255) m = 255;
          r += (vr * m * 11) >> 12; g += (vg * m * 11) >> 12; b += (vb * m * 11) >> 12;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
