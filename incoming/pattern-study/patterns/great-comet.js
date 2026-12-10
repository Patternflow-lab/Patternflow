// ===== Patternflow pattern =====
// Title:   Great Comet
// Family:  striae
// Idea:    A great comet low in the evening twilight above a dark ridge, its broad dust tail fanned and curved by sunlight and crossed by striae that swing out like clock hands as they age, a thin blue ion tail streaming straight away from the sun in rays that fold toward its axis, flap when the solar wind turns and now and then break off and drift away, and a green coma that flares in a rare outburst.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the great comets McNaught (C/2006 P1) fanning its striated tail over the Pacific after sunset in January 2007 and NEOWISE (C/2020 F3) with its two tails in July 2020, from memory, not checked; the dust tail is drawn by turning every LED back into the grain size and the ejection time of the dust that lies there, the syndynes and synchrones of Bessel (1836) and Bredikhin (1877) made quantitative by Finson and Probstein (1968); the ion tail's rays and its disconnection events after Niedner and Brandt (1978); original, pattern round 401
// Round:   401
// ===============================
// @matrix 64x128
// @knobs Plane=0..1, Grain=0..4, Wind=-1..1, Twilight=0..1
//
// Knob 1: Plane. How far you stand above the comet's orbital plane. At 0 well above it, and the dust lags behind the comet into a wide fan that curves off to the right; toward 1 you come into the plane, the fan folds shut into a thin blade and the oldest, heaviest grains reach back below the head toward the sun as an anti-tail.
// Knob 2: Grain. The size of the dust. At 0 fine smoke that sunlight pushes hard, a long straight dust tail beside the ion tail; where it opens a mix, the broad striated fan; at 4 coarse grit that sunlight barely moves, a short stubby fan swung out along the orbit.
// Knob 3: Wind. The solar wind. At -1 a slow steady wind, the ion tail faint, smooth and leaning toward the dust; at 0 an ordinary wind; at 1 a fast gusty wind, the ion tail bright, straight away from the sun and flapping in big kinks.
// Knob 4: Twilight. How long after sunset. At 0 the end of twilight, nearly black, the head just over the ridge; where it opens a last band of dusk on the horizon; at 1 just after sunset, a bright blue sky that washes the faint tails out, and the comet higher.

const W = 64;
const H = 128;
const NQ = 256; // dust history, one bin every half second
const NI = 128; // ion tail rows, one every 50 ms
const NJ = 32; // angle bins across the ion tail
const NR = 12; // rays in the ion tail
const NS = 14; // stars
const NLF = 112; // grain-size window, sixteenths of a doubling
const RIDGE0 = 118; // the ridge's mean row
const AR = 43; // the anti-sun direction, 1024 steps a turn clockwise from up

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// 2^(k/256) in Q15 by a running product, and its inverse on eight bits of mantissa
const EXPF = new Int32Array(257);
EXPF[0] = 32768;
for (let k = 0; k < 256; k++) EXPF[k + 1] = Math.floor((EXPF[k] * 32857 + 16384) / 32768);
const LG = new Int32Array(256);
(function () {
  let j = 0;
  for (let m = 0; m < 256; m++) {
    const t = 32768 + 128 * m;
    while (j < 255 && EXPF[j + 1] <= t) j++;
    LG[m] = j < 255 && EXPF[j + 1] - t < t - EXPF[j] ? j + 1 : j;
  }
})();
// log2 of a positive whole number in Q8
function log2q(n) {
  const e = 31 - Math.clz32(n);
  const m = e >= 8 ? (n >>> (e - 8)) & 255 : (n << (8 - e)) & 255;
  return e * 256 + LG[m];
}
// 2^(l/256) in Q(q)
function lin(l, q) {
  const e = l >> 8;
  const v = EXPF[l & 255];
  const sh = e + q - 15;
  if (sh >= 16) return v << 16;
  return sh >= 0 ? v << sh : sh > -31 ? v >> -sh : 0;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => rnd() % n;

// tone: a log brightness (Q8 log2, index n stands for n*8 - 4096) to 0..255 by x^g/(1+x^g)
const TONE = new Int32Array(1024);
for (let n = 0; n < 1024; n++) {
  const l = n * 8 - 4096;
  const xg = lin((l * 180) >> 8, 12);
  TONE[n] = Math.floor((236 * xg) / (4096 + xg));
}

// the dust's own tone, steeper so the striae and the falloff from the head read on the panel
const DTONE = new Int32Array(1024);
for (let n = 0; n < 1024; n++) {
  const l = n * 8 - 4096;
  const xg = lin((l * 240) >> 8, 12);
  DTONE[n] = Math.floor((228 * xg) / (4096 + xg));
}

// the grain-size window, log weight in Q8 over NLF sixteenths of a doubling: soft edges, fine grains a little brighter
const LFT = new Int32Array(NLF);
for (let i = 0; i < NLF; i++) {
  let tap = 32768;
  const e0 = 20;
  const e1 = 40;
  if (i < e0) tap = 16384 - SIN[(256 + Math.floor((i * 512) / e0)) & 1023];
  else if (i >= NLF - e1) tap = 16384 - SIN[(256 + Math.floor(((NLF - 1 - i) * 512) / e1)) & 1023];
  let l = tap > 0 ? log2q(tap) - 15 * 256 : -4096;
  if (l < -4096) l = -4096;
  LFT[i] = l;
}
// dust colour by grain class, fine to coarse
const DR = [232, 240, 248, 255, 255, 255, 255, 255];
const DG = [238, 240, 242, 242, 238, 234, 230, 226];
const DB = [255, 248, 238, 228, 218, 208, 200, 192];

// the ion tail: distance along the axis (quarter LEDs) to the row of the conveyor in Q4,
// the lateral scale that undoes the rays' fold toward the axis, and the brightness by distance
const NSQ = 960;
const DINV = new Int32Array(NSQ);
const RS = new Int32Array(NSQ);
const ENV = new Int32Array(NSQ);
for (let sq = 0; sq < NSQ; sq++) {
  DINV[sq] = isqrt(1638400 + 10240 * sq) - 1280;
  const s4 = sq < 4 ? 4 : sq;
  RS[sq] = Math.floor((524288 * (240 + s4)) / (240 * s4));
  const rise = sq < 16 ? (sq * 16) : 256;
  const fall = lin(-Math.floor((sq * 256) / (4 * 95)), 8);
  ENV[sq] = (rise * fall) >> 8;
}
// a ray's cross profile over two bins either side, Q8
const TRI = new Int32Array(33);
for (let i = 0; i <= 32; i++) {
  const c = i > 26 ? -16384 : SIN[(256 + Math.floor((i * 512) / 26)) & 1023];
  TRI[i] = (16384 + c) >> 7;
}
// the coma, by r squared in quarter LEDs squared
const COMA = new Int32Array(256);
const NUC = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  COMA[n] = Math.floor((300 * 28) / (28 + n)) - 30;
  if (COMA[n] < 0) COMA[n] = 0;
  NUC[n] = n < 16 ? Math.floor(((16 - n) * (16 - n) * 255) / 256) : 0;
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    nt: 0, iacc: 0,
    // dust history
    LQ: new Int32Array(NQ), qb: 0,
    lvl: 0, lvlT: 0, lvlN: 0, fl0: 0, fl1: 0, flP: 0, spA: 0, spN: 0, obA: 0, obN: 0,
    // ion tail
    G: new Uint8Array(NI * NJ), gb: 0, PSI: new Int32Array(NI),
    psi: 0, psiT: 0, psiN: 0, deN: 0, deE: 0, deG: 256,
    rOn: new Int32Array(NR), rTh: new Int32Array(NR), rDt: new Int32Array(NR), rA: new Int32Array(NR),
    rAge: new Int32Array(NR), rLife: new Int32Array(NR), rKn: new Int32Array(NR),
    // stars
    sx: new Int32Array(NS), sy: new Int32Array(NS), sm: new Int32Array(NS), sph: new Int32Array(NS), spr: new Int32Array(NS),
    sw: new Int32Array(NS * 9), sc: new Int32Array(NS),
    ridge: new Int32Array(W),
    // per frame
    KO: new Int32Array(NI),
    // the dust's geometry for each LED, kept until a knob moves: tau in Q4 half seconds and the grain class, and the log brightness without the history
    DT: new Uint16Array(W * H), DL: new Int16Array(W * H), dk1: -1, dk2: -1, dk4: -1,
    // the ridge's highest point, the kinks' extremes, the stars' light on the row being drawn
    ridgeTop: 0, koLo: 0, koHi: 0, stc: new Int32Array(W * 3),
    skR: new Int32Array(H), skG: new Int32Array(H), skB: new Int32Array(H),
    swR: new Int32Array(H), swG: new Int32Array(H), swB: new Int32Array(H),
    exR: new Int32Array(H), exG: new Int32Array(H), exB: new Int32Array(H), skL: new Int32Array(H),
    AZ: new Int32Array(W),
    stv: new Int32Array(NS),
    hx: 0, hy: 0, m00: 0, m01: 0, m10: 0, m11: 0, ax: 0, ay: 0, nx: 0, ny: 0,
    lbLo: 0, ks: 256, ig: 256, cg: 256, rsk: 256,
  };
}

function spawnRay(st, k, center) {
  st.rOn[k] = 1;
  st.rAge[k] = 0;
  if (center) {
    st.rTh[k] = 16 * 256 + (rr(257) - 128);
    st.rDt[k] = 0;
    st.rA[k] = 150 + rr(60);
    st.rLife[k] = 120 + rr(120);
  } else {
    const off = rr(9 * 256) + rr(9 * 256) - 9 * 256;
    st.rTh[k] = 16 * 256 + off;
    st.rDt[k] = (rr(9) - 4) * 2;
    st.rA[k] = 60 + rr(196);
    st.rLife[k] = 30 + rr(110);
  }
  st.rKn[k] = rr(1024);
}

// one bin of dust production, every half second
function qStep(st) {
  st.qb = (st.qb + 1) & (NQ - 1);
  if (st.nt >= st.lvlN) {
    st.lvlT = rr(257) - 128;
    st.lvlN = st.nt + 400 + rr(800);
  }
  st.lvl += (st.lvlT - st.lvl) >> 5;
  st.flP++;
  if (st.flP >= 4) {
    st.fl0 = st.fl1;
    st.fl1 = rr(321) - 160;
    st.flP = 0;
  }
  const fl = st.fl0 + (((st.fl1 - st.fl0) * st.flP) >> 2);
  if (st.nt >= st.spN) {
    st.spA = 480 + rr(320);
    st.spN = st.nt + 100 + rr(300);
  } else st.spA = (st.spA * 3) >> 2;
  if (st.nt >= st.obN) {
    st.obA = 480 + rr(160);
    st.obN = st.nt + 2000 + rr(2000);
  } else st.obA = (st.obA * 15) >> 4;
  st.LQ[st.qb] = st.lvl + fl + st.spA + st.obA;
}

// one row of the ion tail, every 50 ms
function ionStep(st) {
  st.nt++;
  const nt = st.nt;
  // disconnection: the rays stop, the tail already made drifts off, a new one forms in a new direction
  if (st.deE === 0 && nt >= st.deN) {
    st.deE = nt + 50 + rr(30);
    for (let k = 0; k < NR; k++) if (st.rOn[k] && st.rLife[k] - st.rAge[k] > 6) st.rLife[k] = st.rAge[k] + 6;
  }
  if (st.deE !== 0) {
    st.deG = st.deG > 40 ? st.deG - 40 : 0;
    if (nt >= st.deE) {
      st.deE = 0;
      st.deN = nt + 800 + rr(1200);
      st.psiT = rr(241) - 120;
      st.psi = st.psiT;
    }
  } else st.deG = st.deG < 244 ? st.deG + 12 : 256;
  // the solar wind turns now and then
  if (nt >= st.psiN) {
    st.psiT = rr(161) - 80;
    st.psiN = nt + 100 + rr(400);
  }
  st.psi += ((st.psiT - st.psi) * 3) >> 5;
  // rays
  let n = 0;
  for (let k = 0; k < NR; k++) {
    if (!st.rOn[k]) continue;
    st.rAge[k]++;
    if (st.rAge[k] >= st.rLife[k]) {
      st.rOn[k] = 0;
      continue;
    }
    st.rTh[k] += st.rDt[k];
    if (st.rTh[k] < 256 || st.rTh[k] > 31 * 256) st.rOn[k] = 0;
    else n++;
  }
  if (st.deE === 0) {
    if (!st.rOn[0]) spawnRay(st, 0, true);
    if (n < 7 && rr(4) === 0) {
      for (let k = 1; k < NR; k++) {
        if (!st.rOn[k]) {
          spawnRay(st, k, false);
          break;
        }
      }
    }
  }
  st.gb = (st.gb + 1) & (NI - 1);
  const base = st.gb * NJ;
  const G = st.G;
  for (let j = 0; j < NJ; j++) G[base + j] = 0;
  const acc = new Int32Array(NJ);
  for (let k = 0; k < NR; k++) {
    if (!st.rOn[k]) continue;
    const age = st.rAge[k];
    const left = st.rLife[k] - age;
    let e = age < left ? age : left;
    e = e > 10 ? 256 : (e * 256) / 10 | 0;
    st.rKn[k] = (st.rKn[k] + 37 + k * 5) & 1023;
    const kn = 176 + (SIN[st.rKn[k]] >> 8);
    const a = (((st.rA[k] * e) >> 8) * kn) >> 8;
    const th = st.rTh[k];
    const j0 = (th >> 8) - 2;
    for (let j = j0; j <= j0 + 4; j++) {
      if (j < 0 || j >= NJ) continue;
      let d = j * 256 + 128 - th;
      if (d < 0) d = -d;
      d >>= 4;
      if (d > 32) continue;
      acc[j] += (a * TRI[d]) >> 8;
    }
  }
  for (let j = 0; j < NJ; j++) {
    const v = (acc[j] * st.deG) >> 8;
    G[base + j] = v > 255 ? 255 : v;
  }
  st.PSI[st.gb] = st.psi;
  if (nt % 10 === 0) qStep(st);
}

// the dust's geometry: for each LED, which grain size left the nucleus how long ago to be there
const LC = 1556; // log2 of 67.5 in Q8: tau in half seconds is Y / (c X) with c = 1/33.75 s
function buildDust(st) {
  const DT = st.DT;
  const DL = st.DL;
  for (let y = 0; y < H; y++) {
    const v = y * 16 + 8 - st.hy;
    const u = 8 - st.hx;
    let Xa = st.m00 * u + st.m01 * v;
    let Ya = st.m10 * u + st.m11 * v;
    const dX = st.m00 * 16;
    const dY = st.m10 * 16;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      DT[p] = 0xffff;
      if (Xa > 0 && Ya > 0) {
        const lx = log2q(Xa) - 4096;
        const ly = log2q(Ya) - 4096;
        const ltb = ly - lx + LC;
        if (ltb < 2048) {
          const lts = ltb - 256;
          const lb = lx - 2 * lts;
          const wi = (lb - st.lbLo) >> 4;
          if (wi >= 0 && wi < NLF) {
            DT[p] = lin(ltb, 4) | ((7 - ((wi * 8) / NLF | 0)) << 12);
            DL[p] = LFT[wi] - ((lx * 3) >> 1) - 2 * lts + 4300;
          }
        }
      }
      Xa += dX;
      Ya += dY;
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.DT.fill(0xffff);
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  // the ridge: three slow hills and a few small notches
  const p1 = rr(1024);
  const p2 = rr(1024);
  const p3 = rr(1024);
  for (let x = 0; x < W; x++) {
    let y = RIDGE0 * 16 + 8;
    y += (SIN[(p1 + x * 9) & 1023] * 40) >> 14;
    y += (SIN[(p2 + x * 23) & 1023] * 18) >> 14;
    y += (SIN[(p3 + x * 61) & 1023] * 6) >> 14;
    st.ridge[x] = y;
  }
  st.ridgeTop = st.ridge[0];
  for (let x = 1; x < W; x++) if (st.ridge[x] < st.ridgeTop) st.ridgeTop = st.ridge[x];
  // stars: a few, placed away from one another
  for (let s = 0; s < NS; s++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 20; tries++) {
      x = 32 + rr(60 * 16);
      y = 48 + rr(100 * 16);
      let ok = true;
      for (let q = 0; q < s; q++) {
        const dx = (x - st.sx[q]) >> 4;
        const dy = (y - st.sy[q]) >> 4;
        if (dx * dx + dy * dy < 100) ok = false;
      }
      if (ok) break;
    }
    st.sx[s] = x;
    st.sy[s] = y;
    st.sm[s] = 60 + rr(170);
    st.sph[s] = rr(1024);
    st.spr[s] = 9 + rr(23);
    st.sc[s] = rr(4);
    const cx = x >> 4;
    const cy = y >> 4;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ex = (cx + dx) * 16 + 8 - x;
        const ey = (cy + dy) * 16 + 8 - y;
        const d2 = (ex * ex + ey * ey) >> 4;
        st.sw[s * 9 + (dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 26, 8) : 0;
      }
    }
  }
  // fill the history: about two minutes of dust and the whole ion tail, an outburst a minute or so back
  st.lvlN = 0;
  st.spN = 40;
  st.obN = 2600 - 1200 - rr(600);
  st.deN = 2600 + 400 + rr(400);
  st.psiN = 0;
  st.deG = 256;
  for (let i = 0; i < 2600; i++) ionStep(st);
  for (let x = 0; x < W; x++) {
    const e = lin(-Math.floor((x * 256) / 14), 8);
    st.AZ[x] = 40 + ((300 * e) >> 8);
  }
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  st.iacc += ms;
  while (st.iacc >= 50) {
    ionStep(st);
    st.iacc -= 50;
  }
  const t = st.tms;
  // the head: lower in the dusk the later it is
  st.hx = 18 * 16 + ((st.k4s * 5 * 16) >> 12);
  st.hy = 106 * 16 - ((st.k4s * 40 * 16) >> 12);
  // dust: the anti-sun direction r and the lag along the orbit l on the screen, and the inverse that takes a LED back to (X, Y)
  // the lag along the orbit seen from E above the plane: its part across the anti-sun line shrinks with sin E,
  // its part back toward the sun (the comet is moving away from the sun, gamma = 24 degrees) stays
  const sE = 16384 - ((st.k1s * 15237) >> 12); // sin E falls evenly from 1 to sin 4 degrees
  const rx = SIN[AR];
  const ry = -SIN[(AR + 256) & 1023];
  const pa = (sE * 14975) >> 14; // cos gamma sin E
  const lx = ((pa * -ry) >> 14) - ((rx * 6664) >> 14);
  const ly = ((pa * rx) >> 14) - ((ry * 6664) >> 14);
  const det = (rx * ly - ry * lx) >> 14;
  st.m00 = ((ly * 4096) / det) | 0;
  st.m01 = ((-lx * 4096) / det) | 0;
  st.m10 = ((-ry * 4096) / det) | 0;
  st.m11 = ((rx * 4096) / det) | 0;
  // grain sizes: the window's low end in Q8 log2 of beta
  const lbc = -1280 + (((2048 - st.k2s) * 461) >> 10);
  st.lbLo = lbc - NLF * 8;
  if (st.k1s !== st.dk1 || st.k2s !== st.dk2 || st.k4s !== st.dk4) {
    st.dk1 = st.k1s;
    st.dk2 = st.k2s;
    st.dk4 = st.k4s;
    buildDust(st);
  }
  // ion tail axis: leans from the anti-sun line toward the dust as the wind slows
  const lean = 24 - ((st.k3s * 20) >> 12);
  const ai = (AR + lean) & 1023;
  st.ax = SIN[ai] >> 2;
  st.ay = -SIN[(ai + 256) & 1023] >> 2;
  st.nx = -st.ay;
  st.ny = st.ax;
  st.ks = 256 + ((st.k3s * 200) >> 12);
  st.ig = 300 + ((st.k3s * 240) >> 12);
  st.rsk = 256 - ((st.k3s * 120) >> 12);
  // kinks: each row sits at its distance along the direction the wind had when it left
  const ia = st.iacc;
  let koLo = 1 << 30;
  let koHi = -(1 << 30);
  for (let i = 0; i < NI; i++) {
    const a = i * 50 + ia;
    const d16 = ((a * 16) / 50 | 0) + ((a * a) / 25000 | 0);
    const ps = (st.PSI[(st.gb - i) & (NI - 1)] * st.ks) >> 8;
    const k = (d16 * ps) >> 12;
    st.KO[i] = k;
    if (k < koLo) koLo = k;
    if (k > koHi) koHi = k;
  }
  st.koLo = koLo;
  st.koHi = koHi;
  // coma: an outburst swells it
  st.cg = 256 + ((st.obA * 3) >> 2);
  // sky: the sun's depression in Q8 degrees and the twilight it leaves
  const dep = 13 * 256 - ((st.k4s * 11 * 256) >> 12);
  const lS = -Math.floor((dep * 256) / (256 * 3)); // log2 of the sky's light in Q8
  for (let y = 0; y < H; y++) {
    let h = RIDGE0 * 16 - (y * 16 + 8);
    if (h < 0) h = 0;
    // warm band on the horizon, cool band above it, a floor of airglow
    const lw = lS + 760 - Math.floor(((h + 32) * 256) / (16 * 2));
    const lc = lS + 260 - Math.floor((h * 256) / (16 * 22));
    const iw = lw < -4000 ? 0 : TONE[((lw + 4096) >> 3) > 1023 ? 1023 : (lw + 4096) >> 3];
    const ic = lc < -4000 ? 0 : TONE[((lc + 4096) >> 3) > 1023 ? 1023 : (lc + 4096) >> 3];
    const hr = h > 16 * 60 ? 256 : Math.floor((h * 256) / (16 * 60));
    st.swR[y] = (iw * 255) >> 8;
    st.swG[y] = (iw * 110) >> 8;
    st.swB[y] = (iw * 20) >> 8;
    st.skR[y] = 1 + ((ic * (22 - ((16 * hr) >> 8))) >> 8);
    st.skG[y] = 2 + ((ic * (96 - ((70 * hr) >> 8))) >> 8);
    st.skB[y] = 5 + ((ic * (150 - ((40 * hr) >> 8))) >> 8);
    st.skL[y] = (iw * 2 + ic * 3) >> 2;
    // the comet's light through the air: dimmer and redder near the horizon
    const e = 256 - lin(-Math.floor(((h + 24) * 256) / (16 * 9)), 8);
    st.exR[y] = e;
    st.exG[y] = (e * (e + 768)) >> 10;
    st.exB[y] = (e * (e + 256)) >> 9;
  }
  // stars twinkle, fade in the dusk and near the horizon
  for (let s = 0; s < NS; s++) {
    const y = st.sy[s] >> 4;
    const ph = (st.sph[s] + (Math.imul(t, st.spr[s]) >>> 9)) & 1023;
    let v = st.sm[s] - st.skL[y] * 2;
    if (v < 0) v = 0;
    v = (v * (200 + (SIN[ph] >> 8))) >> 8;
    v = (v * st.exR[y]) >> 8;
    st.stv[s] = v;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const LQ = st.LQ;
  const G = st.G;
  const KO = st.KO;
  const qb = st.qb;
  const gb = st.gb;
  const qacc16 = ((st.nt % 10) * 50 + st.iacc) * 16 / 500 | 0;
  const iacc16 = (st.iacc * 16) / 50 | 0;
  const ax = st.ax;
  const ay = st.ay;
  const nx = st.nx;
  const ny = st.ny;
  const ig = st.ig;
  const rsk = st.rsk;
  const cg = st.cg;
  const hx = st.hx;
  const hy = st.hy;
  const DT = st.DT;
  const DL = st.DL;
  for (let y = 0; y < H; y++) {
    const v = y * 16 + 8 - hy;
    let u = 8 - hx;
    let sa = ax * u + ay * v;
    let wa = nx * u + ny * v;
    const ds = ax * 16;
    const dw = nx * 16;
    const exR = st.exR[y];
    const exG = st.exG[y];
    const exB = st.exB[y];
    const vv = v * v;
    const comaRow = v > -160 && v < 160;
    // the ion tail reaches no column outside i0..i1: its widest fold on this row and the kinks' extremes
    let i0 = W;
    let i1 = -1;
    const saE = sa + ds * (W - 1);
    const sm = sa > saE ? sa : saE;
    if (sm > 0) {
      let sqm = sm >> 14;
      if (sqm > NSQ - 1) sqm = NSQ - 1;
      const B = ((252 << 20) / (RS[sqm] * rsk) | 0) + 2;
      const wlo = (st.koLo - B) * 4096;
      const whi = (st.koHi + B) * 4096 + 4095;
      if (dw > 0) {
        i0 = ((wlo - wa) / dw | 0) - 1;
        i1 = ((whi - wa) / dw | 0) + 1;
      } else if (dw < 0) {
        i0 = ((whi - wa) / dw | 0) - 1;
        i1 = ((wlo - wa) / dw | 0) + 1;
      } else if (wa >= wlo && wa <= whi) {
        i0 = 0;
        i1 = W - 1;
      }
    }
    // stars on this row, added up by column before the pass
    const stc = st.stc;
    let mlo = 0;
    let mhi = 0;
    for (let s = 0; s < NS; s++) {
      const dy = y - (st.sy[s] >> 4);
      if (dy < -1 || dy > 1 || st.stv[s] <= 0) continue;
      const cx = st.sx[s] >> 4;
      const sc = st.sc[s];
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= W) continue;
        const wv = (st.sw[s * 9 + (dy + 1) * 3 + dx + 1] * st.stv[s]) >> 8;
        const r = sc === 0 ? (wv * 200) >> 8 : sc === 3 ? wv : (wv * 235) >> 8;
        const g = sc === 0 ? (wv * 220) >> 8 : sc === 3 ? (wv * 226) >> 8 : (wv * 240) >> 8;
        const b = sc === 0 ? wv : sc === 3 ? (wv * 186) >> 8 : (wv * 230) >> 8;
        const on = x < 32 ? (mlo >>> x) & 1 : (mhi >>> (x - 32)) & 1;
        if (on) {
          stc[x * 3] += r;
          stc[x * 3 + 1] += g;
          stc[x * 3 + 2] += b;
        } else {
          stc[x * 3] = r;
          stc[x * 3 + 1] = g;
          stc[x * 3 + 2] = b;
          if (x < 32) mlo |= 1 << x;
          else mhi |= 1 << (x - 32);
        }
      }
    }
    const py = y * 16 + 8;
    for (let x = 0; x < W; x++, sa += ds, wa += dw, u += 16) {
      // under the ridge: ground, whatever is behind it
      const rg = st.ridge[x];
      if (py >= rg + 8) {
        display.setPixel(x, y, 1, 1, 2);
        continue;
      }
      let r = st.skR[y] + ((st.swR[y] * st.AZ[x]) >> 8);
      let g = st.skG[y] + ((st.swG[y] * st.AZ[x]) >> 8);
      let b = st.skB[y] + ((st.swB[y] * st.AZ[x]) >> 8);
      let cr = 0;
      let cgg = 0;
      let cb = 0;
      // dust: the history at the time this LED's grains left the nucleus
      const dt = DT[y * W + x];
      if (dt !== 0xffff) {
        let ti16 = (dt & 4095) - qacc16;
        if (ti16 < 0) ti16 = 0;
        const ti = ti16 >> 4;
        if (ti < NQ - 1) {
          const fr = ti16 & 15;
          let q = (LQ[(qb - ti) & (NQ - 1)] * (16 - fr) + LQ[(qb - ti - 1) & (NQ - 1)] * fr) >> 4;
          if (ti > NQ - 40) q -= (ti - (NQ - 40)) * 48;
          let n = (q + DL[y * W + x] + 4096) >> 3;
          if (n > 0) {
            if (n > 1023) n = 1023;
            const d = DTONE[n];
            const k = dt >> 12;
            cr += (d * DR[k]) >> 8;
            cgg += (d * DG[k]) >> 8;
            cb += (d * DB[k]) >> 8;
          }
        }
      }
      // ion tail: the conveyor row at this distance and the ray bin at this angle
      if (x >= i0 && x <= i1 && sa > 0) {
        const sq = sa >> 14;
        if (sq < NSQ) {
          let i16 = DINV[sq] - iacc16;
          if (i16 < 0) i16 = 0;
          const i = i16 >> 4;
          if (i < NI) {
            const w16 = (wa >> 12) - KO[i];
            const j16 = ((((w16 * RS[sq]) >> 12) * rsk) >> 8) + 248;
            if (j16 >= 0 && j16 < (NJ - 1) * 16) {
              const j = j16 >> 4;
              const fj = j16 & 15;
              const bs = ((gb - i) & (NI - 1)) * NJ;
              const gv = (G[bs + j] * (16 - fj) + G[bs + j + 1] * fj) >> 4;
              const iv = (((gv * ENV[sq]) >> 8) * ig) >> 8;
              cr += (iv * 46) >> 8;
              cgg += (iv * 112) >> 8;
              cb += (iv * 255) >> 8;
            }
          }
        }
      }
      // coma and nucleus
      if (comaRow && u > -160 && u < 160) {
        const n = (u * u + vv) >> 6;
        if (n < 256) {
          const c = (COMA[n] * cg) >> 8;
          cr += (c * 96) >> 8;
          cgg += (c * 230) >> 8;
          cb += (c * 150) >> 8;
          const nu = NUC[n];
          cr += nu;
          cgg += nu;
          cb += (nu * 220) >> 8;
        }
      }
      // stars
      if (x < 32 ? (mlo >>> x) & 1 : (mhi >>> (x - 32)) & 1) {
        cr += stc[x * 3];
        cgg += stc[x * 3 + 1];
        cb += stc[x * 3 + 2];
      }
      r += (cr * exR) >> 8;
      g += (cgg * exG) >> 8;
      b += (cb * exB) >> 8;
      // the ridge's edge
      if (py > rg - 8) {
        const f = rg + 8 - py;
        r = 1 + (((r - 1) * f) >> 4);
        g = 1 + (((g - 1) * f) >> 4);
        b = 2 + (((b - 2) * f) >> 4);
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
