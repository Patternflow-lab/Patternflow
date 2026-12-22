// ===== Patternflow pattern =====
// Title:   First Wall
// Family:  vessel
// Idea:    Looking up the bore of a tokamak from a port in its wall, a vortex of glowing plasma strands winds away through a dark vessel of tiles, and now and then an edge burst throws blue filaments out of it that strike the wall and leave its tiles glowing orange.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 392
// Round:   394
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Squeeze=0..4, Edge=-1..1, Spectrum=0..1
//
// Knob 1: Twist. How tightly the field lines wind round the plasma. At -1 the strands run nearly straight and fan out from one point; at 0 they wind into a vortex; at 1 they coil tight.
// Knob 2: Squeeze. How wide the plasma is. At 0 it is a thin rope; at 2 it fills half the bore; at 4 it nearly reaches the tiles.
// Knob 3: Edge. How restless the plasma's edge is. At -1 a burst comes every quarter minute; at 0 every few seconds; at 1 the edge never rests.
// Knob 4: Spectrum. What the plasma is made of, which sets its colour: hydrogen pink, helium peach, neon red-orange, argon violet.

const W = 64;
const H = 128;
const NPX = W * H;
const F = 52;
const F16 = F * 16;
const PXA16 = 24 * 16;
const PYA16 = 58 * 16;
const ROLLI = 412;
const CXQ = 410;
const CYQ = 0;
const KBQ = 36;
const IB = 602;
const BB = 1741;
const NZR = 64;
const NSM = 56;
const NST = 36;
const NEV = 8;
const NFL = 5;
const NFS = 10;
const GW = 16;
const GH = 32;
const CYCLE = 140000;
const DLEN = 16000;

const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const RC = SIN[(ROLLI + 256) & 1023];
const RS = SIN[ROLLI & 1023];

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
  let x = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else x >>= 1;
    b >>= 2;
  }
  return x;
}

// the pseudo-angle of a point on the vessel's ellipse, 4096 to a turn
function psiOf(xr, yb) {
  const a = xr < 0 ? -xr : xr;
  const b = yb < 0 ? -yb : yb;
  const r = ((b * 1024) / (a + b + 1)) | 0;
  let psi;
  if (xr >= 0) psi = yb >= 0 ? r : 4096 - r;
  else psi = yb >= 0 ? 2048 - r : 2048 + r;
  return psi & 4095;
}

// brightness of a strand by depth, Q8 of one
function fzAt(zq) {
  return (1720320000 / ((zq + 400) * (4096 + ((zq * zq) >> 14)))) | 0;
}

// sample depths along a strand, geometric from 0.3 of a unit: depth, 1/depth, the bend of the vessel, the brightness
const ZS = new Int32Array(NSM);
const RZ = new Int32Array(NSM);
const KZ = new Int32Array(NSM);
const FZ = new Int32Array(NSM);
const GJ = new Int32Array(NSM);
// 65536 over the number of splats a segment takes, for the sixteenth of an LED it spans
const INV = new Int32Array(256);
// the plasma's light rolled off above 160 so a core of many strands keeps its detail instead of blowing out to white
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TM[i] = i <= 160 ? i : 160 + (((i - 160) * 95) / (i - 160 + 95) | 0);
for (let n = 1; n < 256; n++) INV[n] = (65536 / n) | 0;
(function () {
  let z = 307 * 64;
  for (let j = 0; j < NSM; j++) {
    const zq = z >> 6;
    ZS[j] = zq;
    RZ[j] = (16777216 / zq) | 0;
    KZ[j] = (((zq * zq) >> 10) * KBQ) >> 10;
    FZ[j] = fzAt(zq);
    GJ[j] = (F16 * RZ[j]) >> 8;
    z = (z * 1104) >> 10;
  }
})();

// depth rows of the wall, geometric
const ZG = new Int32Array(NZR + 1);
(function () {
  let z = 307;
  for (let i = 0; i <= NZR; i++) {
    ZG[i] = z;
    z = (z * 1096) >> 10;
  }
})();
function zrow(z) {
  let lo = 0;
  let hi = NZR - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (ZG[m] <= z) lo = m;
    else hi = m - 1;
  }
  return lo;
}

// what each LED sees of the wall: where round the vessel, how deep, how bright its tile
const PSI = new Uint16Array(NPX);
const ZQ = new Uint16Array(NPX);
const ALB = new Uint8Array(NPX);
const ZRW = new Uint8Array(NPX);
(function () {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ax4 = x * 16 + 8 - PXA16;
      const ay4 = -(y * 16 + 8 - PYA16);
      const sx4 = (ax4 * RC - ay4 * RS) >> 14;
      const sy4 = (ax4 * RS + ay4 * RC) >> 14;
      const dx = ((sx4 * 256) / F) | 0;
      const dy = ((sy4 * 256) / F) | 0;
      const g = (z) => {
        const xr = ((dx * z) >> 12) + CXQ + ((((z * z) >> 10) * KBQ) >> 10);
        const yr = ((dy * z) >> 12) + CYQ;
        const yb = (yr * IB) >> 10;
        return xr * xr + yb * yb;
      };
      let z = 100;
      let zn = z;
      while (zn < 16000) {
        zn = z + Math.max(12, z >> 4);
        if (g(zn) >= 1048576) break;
        z = zn;
      }
      let lo = z;
      let hi = zn;
      for (let k = 0; k < 10; k++) {
        const m = (lo + hi) >> 1;
        if (g(m) >= 1048576) hi = m;
        else lo = m;
      }
      const zh = hi;
      const xr = ((dx * zh) >> 12) + CXQ + ((((zh * zh) >> 10) * KBQ) >> 10);
      const yr = ((dy * zh) >> 12) + CYQ;
      const yb = (yr * IB) >> 10;
      const psi = psiOf(xr, yb);
      const i = y * W + x;
      PSI[i] = psi;
      ZQ[i] = zh;
      ZRW[i] = zrow(zh);
      // the tile: 32 round the vessel, 0.4 of a unit long, every other row half a tile along
      const zt = (zh * 5) >> 1;
      const row = zt >> 10;
      const fv = zt & 1023;
      const u = (psi + (row & 1) * 64) & 4095;
      const col = u >> 7;
      const fu = u & 127;
      const du = fu < 64 ? fu : 128 - fu;
      const dv = fv < 512 ? fv : 1024 - fv;
      const gu = du < 8 ? ((8 - du) * 255) >> 3 : 0;
      const gv = dv < 60 ? (((60 - dv) * 255) / 60) | 0 : 0;
      let gr = gu > gv ? gu : gv;
      const cz = 256 - (zh >> 5);
      gr = (gr * (cz < 0 ? 0 : cz)) >> 8;
      const base = 150 + (hash(col, row, 17) & 63) - 32;
      // each tile catches a little more light along its far lip
      const bev = ((fv * 44) >> 10) - 22;
      let al = ((base + bev) * (255 - ((gr * 217) >> 8))) >> 8;
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      ALB[i] = al;
    }
  }
})();

// the wall's point on the ellipse for each of 256 steps of the pseudo-angle, Q10 of the half widths
const WXI = new Int32Array(256);
const WYI = new Int32Array(256);
(function () {
  for (let i = 0; i < 256; i++) {
    const p = i * 16 + 8;
    const q = p >> 10;
    const rr = p & 1023;
    const r = q === 0 ? rr : q === 1 ? 1024 - rr : q === 2 ? rr : 1024 - rr;
    const den = (1024 - r) * (1024 - r) + r * r;
    const s = isqrt(den);
    let xi = (((1024 - r) * 1024) / s) | 0;
    let yi = ((r * 1024) / s) | 0;
    if (q === 1 || q === 2) xi = -xi;
    if (q >= 2) yi = -yi;
    WXI[i] = xi;
    WYI[i] = (yi * BB) >> 10;
  }
})();

// how a tile heated by a strike cools, by 128 ms steps
const HT = new Int32Array(64);
HT[0] = 255;
for (let i = 1; i < 64; i++) HT[i] = (HT[i - 1] * 61) >> 6;
// the fog down the bore, by depth row
const FOG = new Int32Array(NZR);
const ZPH = new Int32Array(NZR);
for (let i = 0; i < NZR; i++) {
  FOG[i] = (65536 / (256 + ((ZG[i] * ZG[i]) >> 17))) | 0;
  ZPH[i] = (ZG[i] * 109) >> 10;
}

// 256 step colour ramps
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
const GAS = [];
for (let g = 0; g < 4; g++) GAS.push([new Int32Array(256), new Int32Array(256), new Int32Array(256)]);
ramp(GAS[0][0], GAS[0][1], GAS[0][2], [0, 40, 100, 170, 220, 255], [0, 70, 200, 255, 255, 255], [0, 0, 20, 90, 190, 255], [0, 60, 110, 170, 230, 255]);
ramp(GAS[1][0], GAS[1][1], GAS[1][2], [0, 40, 100, 170, 220, 255], [0, 70, 230, 255, 255, 255], [0, 40, 130, 210, 240, 255], [0, 10, 60, 140, 200, 255]);
ramp(GAS[2][0], GAS[2][1], GAS[2][2], [0, 40, 100, 170, 220, 255], [0, 80, 230, 255, 255, 255], [0, 0, 40, 110, 190, 240], [0, 0, 0, 20, 100, 200]);
ramp(GAS[3][0], GAS[3][1], GAS[3][2], [0, 40, 100, 170, 220, 255], [0, 30, 90, 150, 210, 255], [0, 0, 40, 120, 200, 255], [0, 90, 255, 255, 255, 255]);
const PR = new Int32Array(256);
const PG = new Int32Array(256);
const PB = new Int32Array(256);
const WR = new Int32Array(256);
const WG = new Int32Array(256);
const WB = new Int32Array(256);
const SR = new Int32Array(256);
const SG = new Int32Array(256);
const SB = new Int32Array(256);
ramp(SR, SG, SB, [0, 60, 140, 220, 255], [0, 10, 60, 150, 220], [0, 12, 70, 150, 210], [0, 22, 100, 190, 230]);
const HR = new Int32Array(256);
const HG = new Int32Array(256);
const HB = new Int32Array(256);
ramp(HR, HG, HB, [0, 30, 80, 140, 200, 255], [0, 40, 150, 255, 255, 255], [0, 0, 20, 80, 170, 235], [0, 0, 0, 0, 40, 160]);
const FR = new Int32Array(256);
const FG = new Int32Array(256);
const FB = new Int32Array(256);
ramp(FR, FG, FB, [0, 40, 100, 170, 255], [0, 0, 20, 120, 240], [0, 10, 90, 200, 250], [0, 60, 255, 255, 255]);

const E1 = new Int32Array(NPX);
const E2 = new Int32Array(NPX);
const HM = new Uint8Array(NZR * 256);
const GB = new Int32Array(GW * GH);
const GT = new Int32Array(GW * GH);
const GRW = new Int32Array(GH * W);
const HX0 = new Int32Array(W);
const HX1 = new Int32Array(W);
const HXF = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const ux = x * 16 - 24;
  const gx = ux >> 6;
  HX0[x] = gx < 0 ? 0 : gx;
  HX1[x] = gx + 1 > GW - 1 ? GW - 1 : gx + 1;
  HXF[x] = (ux & 63) >> 2;
}
const LPS = new Int32Array(256);
const FGM = new Int32Array(NZR);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    twS: 0,
    sqS: 2048,
    edS: 0,
    gsS: 61,
    nextEv: 0,
    ei: 0,
    evK: 0,
    evT: new Int32Array(NEV),
    evTh: new Int32Array(NEV),
    evZ: new Int32Array(NEV),
    pf: 256,
    rps: 1024,
    kink: 0,
    flash: 0,
    dsAge: -1,
    dsK: 0,
    ep: 0,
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

function fire(st, t) {
  const e = st.ei;
  st.ei = e + 1 === NEV ? 0 : e + 1;
  const h = hash(st.evK, 77, st.seed);
  st.evT[e] = t | 0;
  st.evTh[e] = h & 1023;
  st.evZ[e] = 900 + (((h >>> 10) & 1023) * 2);
  st.evK++;
}

function splat(x4, y4, a, e) {
  const ux = x4 - 8;
  const uy = y4 - 8;
  const ix = ux >> 4;
  const iy = uy >> 4;
  const fx = ux & 15;
  const fy = uy & 15;
  const w11 = fx * fy;
  const w10 = fx * 16 - w11;
  const w01 = fy * 16 - w11;
  const w00 = 256 - fx * 16 - fy * 16 + w11;
  if (ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
    const o = iy * W + ix;
    e[o] += (a * w00) >> 8;
    e[o + 1] += (a * w10) >> 8;
    e[o + W] += (a * w01) >> 8;
    e[o + W + 1] += (a * w11) >> 8;
    return;
  }
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  if (ix >= 0 && iy >= 0) e[iy * W + ix] += (a * w00) >> 8;
  if (ix + 1 < W && iy >= 0) e[iy * W + ix + 1] += (a * w10) >> 8;
  if (ix >= 0 && iy + 1 < H) e[(iy + 1) * W + ix] += (a * w01) >> 8;
  if (ix + 1 < W && iy + 1 < H) e[(iy + 1) * W + ix + 1] += (a * w11) >> 8;
}

// one segment of a strand or a filament, a splat to every LED along it; the wall hides it where its end is behind the wall
function segment(px4, py4, pa, x4, y4, a, z, e) {
  const ax = x4 - px4;
  const ay = y4 - py4;
  const d = (ax < 0 ? -ax : ax) + (ay < 0 ? -ay : ay);
  if (d >= 4000) return;
  const cx = (x4 - 8) >> 4;
  const cy = (y4 - 8) >> 4;
  const ccx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
  const ccy = cy < 0 ? 0 : cy > H - 1 ? H - 1 : cy;
  if (z > ZQ[ccy * W + ccx] + 150) return;
  const n = (d >> 4) + 1;
  const inv = INV[n];
  for (let q = 0; q < n; q++) {
    const f = ((q * 2 + 1) * inv) >> 9;
    splat(px4 + ((ax * f) >> 8), py4 + ((ay * f) >> 8), pa + (((a - pa) * f) >> 8), e);
  }
}

function glow(x4, y4, a) {
  const ux = x4 - 32;
  const uy = y4 - 32;
  const ix = ux >> 6;
  const iy = uy >> 6;
  if (ix < -1 || ix >= GW || iy < -1 || iy >= GH) return;
  const fx = (ux & 63) >> 2;
  const fy = (uy & 63) >> 2;
  const w00 = (16 - fx) * (16 - fy);
  const w10 = fx * (16 - fy);
  const w01 = (16 - fx) * fy;
  const w11 = fx * fy;
  if (ix >= 0 && iy >= 0) GB[iy * GW + ix] += (a * w00) >> 8;
  if (ix + 1 < GW && iy >= 0) GB[iy * GW + ix + 1] += (a * w10) >> 8;
  if (ix >= 0 && iy + 1 < GH) GB[(iy + 1) * GW + ix] += (a * w01) >> 8;
  if (ix + 1 < GW && iy + 1 < GH) GB[(iy + 1) * GW + ix + 1] += (a * w11) >> 8;
}

// a stamp of heat on the wall, 3 rows deep by 5 round, age in ms since the strike
function heat(th, zq, age) {
  if (age < 0) return;
  const ai = age >> 7;
  if (ai > 63) return;
  const hv = HT[ai];
  const xi = SIN[(th + 256) & 1023] >> 4;
  const yi = SIN[th & 1023] >> 4;
  const pi = psiOf(xi, yi) >> 4;
  const zi = zrow(zq);
  for (let dz = -1; dz <= 1; dz++) {
    const r = zi + dz;
    if (r < 0 || r >= NZR) continue;
    for (let dp = -2; dp <= 2; dp++) {
      const w = dz === 0 ? (dp === 0 ? 256 : dp === 1 || dp === -1 ? 200 : 110) : dp === 0 ? 160 : dp === 1 || dp === -1 ? 100 : 40;
      const c = r * 256 + ((pi + dp) & 255);
      const v = HM[c] + ((hv * w) >> 8);
      HM[c] = v > 255 ? 255 : v;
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
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const ttw = Math.floor(k1 * 1024);
  const tsq = Math.floor(k2 * 1024);
  const ted = Math.floor(k3 * 1024);
  const tgs = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.twS = ttw;
    st.sqS = tsq;
    st.edS = ted;
    st.gsS = tgs;
    st.nextEv = t + 1500;
    fire(st, t - 2200);
    fire(st, t - 5200);
  } else {
    const a = ms > 256 ? 256 : ms;
    st.twS += ((ttw - st.twS) * a) >> 10;
    st.sqS += ((tsq - st.sqS) * a) >> 10;
    st.edS += ((ted - st.edS) * a) >> 10;
    st.gsS += ((tgs - st.gsS) * a) >> 10;
  }
  // edge bursts
  if (((t - st.nextEv) | 0) >= 0) {
    fire(st, t);
    const ed = st.edS;
    const base = 1200 + (((1024 - ed) * (1024 - ed)) >> 8);
    const jit = hash(st.evK, 5, st.seed) & 1023;
    st.nextEv = (t + ((base * (614 + (jit >> 1))) >> 10)) >>> 0;
  }
  // the disruption: once every two or three minutes the plasma kinks, flashes and goes out, and comes back
  const k = Math.floor(t / CYCLE);
  let ds = -1;
  let dk = 0;
  for (let q = k - 1; q <= k; q++) {
    if (q < 0) continue;
    const s0 = q * CYCLE + 60000 + (hash(q, 41, st.seed) % 60000);
    const a = (t - s0) | 0;
    if (a >= 0 && a < DLEN) {
      ds = a;
      dk = q;
    }
  }
  st.dsAge = ds;
  st.dsK = dk;
  let pf = 256;
  let rps = 1024;
  let kink = 0;
  let flash = 0;
  if (ds >= 0) {
    if (ds < 3500) {
      kink = ((ds * 120) / 3500) | 0;
      pf = 256 + (((ds * 90) / 3500) | 0);
    } else if (ds < 3800) {
      flash = 256;
      pf = 346 - ((((ds - 3500) * 256) / 300) | 0);
      kink = 120;
      rps = 1024 - ((((ds - 3500) * 560) / 300) | 0);
    } else if (ds < 5000) {
      flash = ds < 4200 ? 256 - ((((ds - 3800) * 256) / 400) | 0) : 0;
      pf = 90;
      rps = 464;
      kink = 120 - ((((ds - 3800) * 120) / 1200) | 0);
    } else {
      const u = (((ds - 5000) * 256) / 11000) | 0;
      const e = (u * (512 - u)) >> 8;
      pf = 90 + ((e * 166) >> 8);
      rps = 464 + ((e * 560) >> 8);
    }
  }
  st.ep = ds >= 3650 ? dk + 1 : dk;
  st.pf = pf;
  st.rps = rps;
  st.kink = kink;
  st.flash = flash;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  E1.fill(0);
  E2.fill(0);
  GB.fill(0);
  HM.fill(0);
  {
    let p = st.gsS * 3 + ((SIN[phase(t, 157)] * 300) >> 14);
    if (p < 0) p = 0;
    if (p > 3071) p = 3071;
    let lo = p >> 10;
    if (lo > 2) lo = 2;
    const fr = (p - (lo << 10)) >> 2;
    for (let i = 0; i < 256; i++) {
      const r = GAS[lo][0][i] + (((GAS[lo + 1][0][i] - GAS[lo][0][i]) * fr) >> 8);
      const g = GAS[lo][1][i] + (((GAS[lo + 1][1][i] - GAS[lo][1][i]) * fr) >> 8);
      const b = GAS[lo][2][i] + (((GAS[lo + 1][2][i] - GAS[lo][2][i]) * fr) >> 8);
      PR[i] = r;
      PG[i] = g;
      PB[i] = b;
      WR[i] = (r * 70 + SR[i] * 186) >> 8;
      WG[i] = (g * 70 + SG[i] * 186) >> 8;
      WB[i] = (b * 70 + SB[i] * 186) >> 8;
    }
  }
  const pf = st.pf;
  const wob = (SIN[phase(t, 211)] >> 6) + (SIN[phase(t, 331)] >> 7);
  const rp = ((((205 + ((st.sqS * 150) >> 10)) * st.rps) >> 10) * (1024 + wob)) >> 10;
  const twi = 142 + ((st.twS * 118) >> 10) + ((SIN[phase(t, 477)] * 50) >> 14) + ((SIN[phase(t, 191)] * 30) >> 14);
  const pcx = ((SIN[phase(t, 1100)] * 200) >> 14) + ((SIN[phase(t, 733)] * 130) >> 14);
  const pcy = ((SIN[phase(t, 1500)] * 260) >> 14) + ((SIN[phase(t, 619)] * 160) >> 14);
  const rip = ((st.edS + 1024) * 60) >> 11;
  const kink = st.kink;
  // the strikes of the bursts, as heat on the wall
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age >= 380) {
      for (let f = 0; f < NFL; f++) heat((st.evTh[e] + f * 23) & 1023, st.evZ[e] + (f - 2) * 90, age - 380 - f * 30);
    }
  }
  if (st.dsAge >= 3500) {
    for (let q = 0; q < 28; q++) {
      const h = hash(q, st.dsK, 311);
      heat(h & 1023, 700 + ((h >>> 10) % 4800), st.dsAge - 3500 - ((h >>> 20) & 511));
    }
  }
  // the strands
  const ph900 = phase(t, 900);
  for (let k = 0; k < NST; k++) {
    const h = hash(k, 3, st.seed + st.ep * 7919);
    const th0 = ((h & 1023) + phase(t, 1700 + ((h >>> 12) & 2047)) + (SIN[phase(t, 713)] >> 8)) & 1023;
    const fr = 230 + ((h >>> 10) & 281);
    const rho = (rp * fr) >> 9;
    const amp = ((70 + ((h >>> 20) & 127)) * (230 + (SIN[phase(t, 1100 + k * 37)] >> 10)) * pf) >> 16;
    if (amp <= 0) continue;
    let px4 = 0;
    let py4 = 0;
    let pa = 0;
    const tw = twi + ((h >>> 5) & 31) - 16;
    const ph29 = phase(t, 1700 + k * 29);
    for (let j = 0; j < NSM; j++) {
      const z = ZS[j];
      const th = (th0 + ((tw * z) >> 10) + (kink !== 0 ? (kink * SIN[(z * 3 + k * 61 + ph900) & 1023]) >> 14 : 0) + ((rip * SIN[((z >> 1) + k * 97 + ph29) & 1023]) >> 14)) & 1023;
      const ux = ((rho * SIN[(th + 256) & 1023]) >> 14) + pcx;
      const uy = ((((rho * SIN[th]) >> 14) * BB) >> 10) + pcy + ((kink * 3) >> 1);
      const xr = ux - CXQ - KZ[j];
      const yr = uy - CYQ;
      const sxo = (xr * GJ[j]) >> 16;
      const syo = (yr * GJ[j]) >> 16;
      const x4 = PXA16 + ((sxo * RC + syo * RS) >> 14);
      const y4 = PYA16 - ((syo * RC - sxo * RS) >> 14);
      const a = (amp * FZ[j]) >> 7;
      if (j > 0) segment(px4, py4, pa, x4, y4, a, z, E1);
      if ((j & 1) === 0) glow(x4, y4, a >> 2);
      px4 = x4;
      py4 = y4;
      pa = a;
    }
  }
  // the filaments of the bursts, thrown out to the wall
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age < 0 || age > 1700) continue;
    const grow = age < 380 ? age : 380;
    const rad = rp + ((((1024 - rp) * grow) / 380) | 0);
    let br = age < 80 ? age * 3 : age < 380 ? 240 : 240 - (((age - 380) * 240) / 1100 | 0);
    if (br <= 0) continue;
    br = (br * (pf > 256 ? 256 : pf)) >> 8;
    for (let f = 0; f < NFL; f++) {
      const th0 = (st.evTh[e] + f * 23) & 1023;
      const zc = st.evZ[e] + (f - 2) * 90;
      let px4 = 0;
      let py4 = 0;
      let pa = 0;
      for (let i = 0; i < NFS; i++) {
        const z = zc + (i - 5) * 82;
        const arch = 1024 - (i - 5) * (i - 5) * 20;
        const th = (th0 + ((twi * (z - zc)) >> 10)) & 1023;
        const r = (rad * arch) >> 10;
        const ux = (r * SIN[(th + 256) & 1023]) >> 14;
        const uy = (((r * SIN[th]) >> 14) * BB) >> 10;
        const gj = (F16 * ((16777216 / z) | 0)) >> 8;
        const kz = (((z * z) >> 10) * KBQ) >> 10;
        const xr = ux - CXQ - kz;
        const yr = uy - CYQ;
        const sxo = (xr * gj) >> 16;
        const syo = (yr * gj) >> 16;
        const x4 = PXA16 + ((sxo * RC + syo * RS) >> 14);
        const y4 = PYA16 - ((syo * RC - sxo * RS) >> 14);
        const a = (br * fzAt(z)) >> 9;
        if (i > 0) segment(px4, py4, pa, x4, y4, a, z, E2);
        px4 = x4;
        py4 = y4;
        pa = a;
      }
    }
  }
  // the glow, blurred once and read back with a bilinear tap
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const l = gx > 0 ? GB[gy * GW + gx - 1] : 0;
      const r = gx < GW - 1 ? GB[gy * GW + gx + 1] : 0;
      GT[gy * GW + gx] = (GB[gy * GW + gx] * 2 + l + r) >> 2;
    }
  }
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const u = gy > 0 ? GT[(gy - 1) * GW + gx] : 0;
      const d = gy < GH - 1 ? GT[(gy + 1) * GW + gx] : 0;
      GB[gy * GW + gx] = (GT[gy * GW + gx] * 2 + u + d) >> 2;
    }
  }
  // the light the plasma throws on the wall, round the vessel and down the bore
  const lk = (((200 + (rp >> 3)) * pf) >> 8) + ((st.flash * 700) >> 8);
  for (let i = 0; i < 256; i++) {
    const dx = WXI[i] - pcx;
    const dy = WYI[i] - pcy;
    const u = (dx * dx + dy * dy) >> 12;
    LPS[i] = ((lk * 150) / (150 + u)) | 0;
  }
  const mode = phase(t, 1900);
  for (let i = 0; i < NZR; i++) {
    const m = 256 + ((SIN[(ZPH[i] * 2 - mode) & 1023] * 70) >> 14);
    FGM[i] = (FOG[i] * m) >> 8;
  }
  for (let gy = 0; gy < GH; gy++) {
    const o = gy * GW;
    for (let x = 0; x < W; x++) {
      const a0 = GB[o + HX0[x]];
      GRW[gy * W + x] = a0 + (((GB[o + HX1[x]] - a0) * HXF[x]) >> 4);
    }
  }
  const flash3 = (st.flash * 300) >> 8;
  for (let y = 0; y < H; y++) {
    const uy = y * 16 - 24;
    const gy = uy >> 6;
    const fy = (uy & 63) >> 2;
    const g0 = (gy < 0 ? 0 : gy) * W;
    const g1 = (gy + 1 > GH - 1 ? GH - 1 : gy + 1) * W;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ga = GRW[g0 + x];
      const gl = ga + (((GRW[g1 + x] - ga) * fy) >> 4);
      let ei = (E1[i] + gl + flash3) >> 2;
      ei = TM[ei > 1023 ? 1023 : ei];
      const e2 = E2[i] >> 2;
      const fi = e2 > 255 ? 255 : e2;
      const pi = PSI[i] >> 4;
      const zr = ZRW[i];
      const alb = ALB[i];
      let wi = (((alb * LPS[pi]) >> 8) * FGM[zr]) >> 8;
      wi = wi + 10 + (alb >> 5);
      wi = wi > 255 ? 255 : wi;
      const hi = HM[zr * 256 + pi];
      let r = PR[ei] + WR[wi];
      let g = PG[ei] + WG[wi];
      let b = PB[ei] + WB[wi];
      if (fi !== 0) {
        r += FR[fi];
        g += FG[fi];
        b += FB[fi];
      }
      if (hi !== 0) {
        const al = alb + 40;
        r += (HR[hi] * al) >> 8;
        g += (HG[hi] * al) >> 8;
        b += (HB[hi] * al) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
