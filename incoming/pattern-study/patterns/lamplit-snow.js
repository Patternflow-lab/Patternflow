// ===== Patternflow pattern =====
// Title:   Lamplit Snow
// Family:  snowlamp
// Idea:    A snowy avenue at night seen from the middle of the road, where sodium lamps stand in a long perspective line and the snow near the camera falls as big soft discs, each flake lit only by the lamps near it, while gusts sweep sideways through the depth, one lamp now and then gutters and relights, and a lens knob pulls the focus from the nearest flakes out to the far end of the street.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 356; the circle of confusion of a thin lens for the blur and Beer-Lambert extinction for the fog
// Round:   358
// ===============================
// @matrix 64x128
// @knobs Snow=-1..1, Wind=0..4, Focus=-1..1, Dusk=0..1
//
// Knob 1: Snow. How hard it snows. At the bottom a few flurries fall through clear air and the whole avenue
//   shows; at the top the flakes crowd in and the fog eats the far lamps one by one.
// Knob 2: Wind. Which way the wind blows and how hard. The middle is calm; toward 0 it comes from the right, toward 4
//   from the left, and the flakes lean into long streaks.
// Knob 3: Focus. Where the lens is focused. At the bottom the nearest flakes are sharp and the street melts into
//   glowing discs; at the top the far lamps are sharp and the near flakes swell to huge dim discs.
// Knob 4: Dusk. How much sky is left. At the bottom it is the dead of night; turned up it is the blue hour and the
//   snow takes the sky's colour beside the lamps' orange.

const W = 64;
const H = 128;
const YH = 56; // the horizon row
const FL = 56; // the focal length, in LEDs
const NL = 6; // lamps
const NFM = 288; // flakes at the most
const HC8 = 410; // the camera's height, Q8 metres
const HC16 = 104858; // and Q16
const XL16 = 235930; // a lamp's way off the road's middle, 3.6 m, Q16
const XL8 = 922; // and Q8
const ZMIN = 78643; // the nearest a flake lives, 1.2 m, Q16
const KAP = 100; // the lens opening, Q8
const BUD = 6500; // LEDs the flakes may visit in a frame

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// what is left of a beam after a run of fog: Q16 by thirty-seconds of an optical depth
const TX = new Uint32Array(256);
{
  let e = 65536;
  for (let i = 0; i < 256; i++) {
    TX[i] = e;
    e = (e * 63520) >>> 16;
  }
}

// the light a lamp puts on the snow by sixteenths of a squared metre of distance along the ground
const PL = new Uint16Array(1024);
{
  const isqrt = (n) => {
    let r = 0;
    let b = 1 << 28;
    while (b > n) b >>= 2;
    while (b) {
      if (n >= r + b) {
        n -= r + b;
        r = (r >> 1) + b;
      } else r >>= 1;
      b >>= 2;
    }
    return r;
  };
  const raw = new Int32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const t = 1024 + i * 2;
    raw[i] = Math.trunc(Math.trunc(Math.trunc((1 << 28) / t) * 32 / isqrt(t * 16)) * 1024 / t);
  }
  const tail = raw[1023];
  for (let i = 0; i < 1024; i++) PL[i] = Math.trunc(((raw[i] - tail) * 115) / (raw[0] - tail));
}

// a lamp's halo and the veil round it, by sixteenths of the squared distance in halo radii
const GL = new Uint16Array(256);
for (let i = 0; i < 256; i++) GL[i] = Math.trunc(60000 / (256 + i * 70)) + Math.trunc(9000 / (300 + i * 6));

// a disc is brighter at its rim, Q8, by the squared distance from the centre in radii
const RIM = new Uint16Array(256);
for (let j = 0; j < 256; j++) {
  const u = (j * j) >> 8;
  RIM[j] = 215 + ((u * u) >> 10);
}

// the square root of a light share, so a blurred flake keeps some of its light: sqrt(256 * f) for f in 0..256
const ISQ = new Uint16Array(257);
for (let i = 0; i <= 256; i++) {
  let r = 0;
  let b = 1 << 16;
  let n = i * 256;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  ISQ[i] = r;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

// the snow's own unevenness, a tile of 64 by 64 texels, each an eighth of a metre
const TEX = new Uint8Array(64 * 64);
{
  const CN = new Uint8Array(9 * 9);
  for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) CN[j * 9 + i] = hsh(i & 7, (j & 7) + 40);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = x >> 3, j = y >> 3, fx = (x & 7) * 32, fy = (y & 7) * 32;
      const a = CN[j * 9 + i], b = CN[j * 9 + i + 1], c = CN[(j + 1) * 9 + i], d = CN[(j + 1) * 9 + i + 1];
      const top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
      const coarse = (top * 256 + (bot - top) * fy) >> 16;
      TEX[y * 64 + x] = (coarse * 3 + hsh(x, y + 90)) >> 2;
    }
  }
}

// ribbons of drifting snow: long across, short down, a tile of 64 by 64 texels
const VT = new Uint8Array(64 * 64);
{
  const CV = new Uint8Array(5 * 33);
  for (let j = 0; j < 33; j++) for (let i = 0; i < 5; i++) CV[j * 5 + i] = hsh(i & 3, (j & 31) + 70);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = x >> 4, j = y >> 1, fx = (x & 15) * 16, fy = (y & 1) * 128;
      const a = CV[j * 5 + i], b = CV[j * 5 + i + 1], c = CV[(j + 1) * 5 + i], d = CV[(j + 1) * 5 + i + 1];
      const top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
      const v = (top * 256 + (bot - top) * fy) >> 16;
      VT[y * 64 + x] = (v * v) >> 8;
    }
  }
}

// the tone curve: light that piled up in a LED, Q8 and up to four times, to the 8-bit step it is shown at
const TONE = new Uint8Array(1024);
{
  let e = 65536;
  for (let i = 0; i < 1024; i++) {
    TONE[i] = (255 * (65536 - e)) >> 16;
    e -= (e * 26) >> 12;
  }
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    sq: 128, wq: 128, fq: 128, dq: 15,
    pa: 0x31000000, pv: 0x5a000000, pw: 0x93000000, pg: 0x11000000,
    gage: -1, gwait: 18000000, gamp: 0,
    fage: -1, fwait: 50000000, fwho: 0,
    nfl: 140, cam: 0, ws: 0, wph: 0, sqe: 128, pk: 0x4c000000, pj: 0xa7000000,
    LZ: new Int32Array(NL), LS: new Int32Array(NL), LG: new Int32Array(NL), LH: new Int32Array(NL),
    LF: new Int32Array(NL),
    FX: new Int32Array(NFM), FY: new Int32Array(NFM), FZ: new Int32Array(NFM), FV: new Int32Array(NFM),
    FP: new Uint32Array(NFM), FR: new Int32Array(NFM), FA: new Int32Array(NFM), FS: new Int32Array(NFM),
    FB: new Int32Array(NFM), PX: new Int32Array(NFM), PY: new Int32Array(NFM),
    A: new Uint16Array(W * H * 3),
  };
}

function spawnFlake(st, i, initial) {
  const a = rnd32(), b = rnd32(), c = rnd32(), d = rnd32();
  const u = a >>> 20;
  const s = (((u * u) >> 12) * u) >> 12;
  const z = ZMIN + ((6348 * s) >> 4);
  const hw = ((z * 36) >> 6) + 98304;
  const ym = HC16 + z + 98304;
  st.FZ[i] = z;
  st.FX[i] = ((2 * hw) >> 12) * ((a >>> 8) & 4095) - hw;
  st.FY[i] = initial ? (ym >> 12) * (b >>> 20) : ym - 16 * (b >>> 20);
  st.FV[i] = 150 + ((b >>> 8) & 127);
  st.FS[i] = 180 + ((c >>> 20) % 150);
  st.FB[i] = 210 + ((c >>> 8) & 63);
  st.FP[i] = c >>> 0;
  st.FR[i] = 1000 + (((d >>> 20) * 2000) >> 12);
  st.FA[i] = 10 + ((((d >>> 8) & 2047) * 35) >> 11);
  st.PX[i] = -30000;
}

function spawnLamp(st, k, zFar) {
  const a = rnd32(), b = rnd32();
  st.LZ[k] = zFar + 622592 + ((a >>> 8) % 425984);
  st.LS[k] = (b >>> 3) & 1 ? 1 : -1;
  st.LG[k] = 130 + ((b >>> 8) % 120);
  st.LH[k] = 419430 + ((((b >>> 16) & 255) - 128) * 24);
  st.LF[k] = 256;
}

export function setup(params) {
  params.st = newState();
}

// the lamp that is the r-th nearest the camera
function nthNearest(st, r) {
  let best = 0;
  for (let k = 0; k < NL; k++) {
    let rank = 0;
    for (let j = 0; j < NL; j++) if (st.LZ[j] < st.LZ[k] || (st.LZ[j] === st.LZ[k] && j < k)) rank++;
    if (rank === r) best = k;
  }
  return best;
}

const LZ0 = [327680, 1048576, 1769472, 2490368, 3211264, 3932160];
const GUST = new Uint16Array(8); // the gust's shape by the second: 0..256
GUST[0] = 0; GUST[1] = 170; GUST[2] = 256; GUST[3] = 256; GUST[4] = 220; GUST[5] = 130; GUST[6] = 50; GUST[7] = 0;

function init(st) {
  for (let k = 0; k < NL; k++) {
    const a = rnd32();
    st.LZ[k] = LZ0[k] + ((a >>> 8) % 131072);
    st.LS[k] = (a >>> 3) & 1 ? 1 : -1;
    st.LG[k] = 130 + ((a >>> 4) % 120);
    st.LH[k] = 419430 + (((a >>> 24) - 128) * 24);
    st.LF[k] = 256;
  }
  for (let i = 0; i < NFM; i++) spawnFlake(st, i, true);
  st.init = true;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.init) init(st);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.sq = Math.floor((v0 + 1) * 128 + 0.5);
  st.wq = Math.floor(v1 * 64 + 0.5);
  st.fq = Math.floor((v2 + 1) * 128 + 0.5);
  st.dq = Math.floor(v3 * 256 + 0.5);
  const us = Math.round(dt * 1e6);
  const tk = us >>> 8;
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.pk = add(st.pk, 17);
  st.pj = add(st.pj, 37);
  // the weather: how thick the air is wanders by a fifth of the knob's range either way, over minutes
  st.sqe = clampi(st.sq + ((SIN[(st.pk >>> 20) & 4095] * 48 + SIN[(st.pj >>> 20) & 4095] * 36) >> 14), 0, 256);
  st.nfl = 90 + ((st.sqe * 170) >> 8);
  st.pa = add(st.pa, 29);
  st.pv = add(st.pv, 13);
  st.pw = add(st.pw, 31);
  st.pg = add(st.pg, 47);

  // a gust now and then, from either side
  if (st.gage >= 0) {
    st.gage += us;
    if (st.gage >= 7000000) st.gage = -1;
  }
  st.gwait -= us;
  if (st.gwait <= 0) {
    if (st.gage < 0) {
      const a = rnd32();
      st.gage = 0;
      st.gamp = (a >>> 31 ? 1 : -1) * (300 + (((a >>> 8) & 4095) >> 3));
    }
    st.gwait = 30000000 + Math.floor(((rnd32() >>> 8) * 50000000) / 16777216);
  }
  let genv = 0;
  if (st.gage >= 0) {
    const j = Math.floor(st.gage / 1000000);
    const f = Math.floor((st.gage % 1000000) / 3906);
    genv = GUST[j] + (((GUST[j + 1] - GUST[j]) * f) >> 8);
  }
  const gust = (st.gamp * genv) >> 8;
  const base = (st.wq - 128) * 6;
  const sway = SIN[(st.pg >>> 20) & 4095];
  // how hard the air carries snow along, and where the ribbons it draws have got to
  const wv = base + gust;
  const wa = wv < 0 ? -wv : wv;
  st.ws = clampi((wa * 3) >> 3, 0, 256);
  st.wph = (st.wph + ((wv * tk * 5) >> 10)) >>> 0;

  // the lamp that gutters, and the lamps going by
  if (st.fage >= 0) {
    st.fage += us;
    if (st.fage >= 7000000) {
      st.fage = -1;
      st.LF[st.fwho] = 256;
    } else {
      const t = st.fage;
      let g;
      if (t < 500000) g = 256 - ((t * 256) >> 19 >> 0);
      else if (t < 2300000) g = 0;
      else {
        const q = Math.floor(((t - 2300000) * 256) / 4500000);
        g = (q * q) >> 8;
      }
      st.LF[st.fwho] = g < 0 ? 0 : g > 256 ? 256 : g;
    }
  }
  st.fwait -= us;
  if (st.fwait <= 0) {
    if (st.fage < 0) {
      st.fage = 0;
      st.fwho = nthNearest(st, (rnd32() >>> 8) % 3);
    }
    st.fwait = 60000000 + Math.floor(((rnd32() >>> 8) * 80000000) / 16777216);
  }

  const vcam = 220 + ((SIN[(st.pv >>> 20) & 4095] * 60) >> 14) + ((SIN[(st.pw >>> 20) & 4095] * 40) >> 14);
  const dz = (vcam * tk * 67) >> 10;
  st.cam += dz;
  // find the farthest lamp, then move them all
  let zf = 0;
  for (let k = 0; k < NL; k++) {
    st.LZ[k] -= dz;
    if (st.LZ[k] > zf) {
      zf = st.LZ[k];
    }
  }
  for (let k = 0; k < NL; k++) {
    if (st.LZ[k] < 144179) {
      if (k === st.fwho) st.fage = -1;
      spawnLamp(st, k, zf);
      zf = st.LZ[k];
    }
  }

  const sg = sway;
  for (let i = 0; i < NFM; i++) {
    st.FY[i] -= (st.FV[i] * tk * 67) >> 10;
    const w = base + gust + ((sg * 120) >> 14) + ((SIN[(((st.pg >>> 20) + (st.FZ[i] >> 10)) & 4095)] * 90) >> 14);
    st.FX[i] += (w * tk * 67) >> 10;
    st.FZ[i] -= ((vcam + (w >> 4)) * tk * 67) >> 10;
    st.FP[i] = (st.FP[i] + Math.imul(us, st.FR[i])) >>> 0;
    const hw = ((st.FZ[i] * 36) >> 6) + 98304;
    if (st.FX[i] > hw) st.FX[i] -= 2 * hw;
    else if (st.FX[i] < -hw) st.FX[i] += 2 * hw;
    if (st.FY[i] < 0 || st.FZ[i] < ZMIN) {
      const keepY = st.FY[i] >= 0;
      const y0 = st.FY[i];
      spawnFlake(st, i, false);
      if (keepY) st.FY[i] = y0;
    }
  }
}

// ---------------------------------------------------------------- draw
const alen = (a, b) => {
  a = a < 0 ? -a : a;
  b = b < 0 ? -b : b;
  return a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3);
};

// one soft disc with a bright rim, added into A: centre and radius Q4, colour already weighed
function disc(A, cx, cy, r, cr, cg, cb) {
  const rr = r + 12;
  const x0 = clampi((cx - rr) >> 4, 0, W - 1), x1 = clampi((cx + rr) >> 4, 0, W - 1);
  const y0 = clampi((cy - rr) >> 4, 0, H - 1), y1 = clampi((cy + rr) >> 4, 0, H - 1);
  const r2 = r * r;
  const ir = Math.trunc(1048576 / (2 * r));
  const iu = Math.trunc(16777216 / r2);
  const lim = (r + 12) * (r + 12);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - cy;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 4) + 8 - cx;
      const d2 = dx * dx + dy2;
      if (d2 >= lim) continue;
      const s = ((r2 - d2) * ir) >> 20;
      let cov = 128 + s * 21;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      let u = (d2 * iu) >> 16;
      if (u > 255) u = 255;
      const wt = (RIM[u] * cov) >> 8;
      const p = (y * W + x) * 3;
      A[p] += (cr * wt) >> 8;
      A[p + 1] += (cg * wt) >> 8;
      A[p + 2] += (cb * wt) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const A = st.A;
  const dq = st.dq, sq = st.sq, fq = st.fq;
  const sigma = 49 + ((st.sqe * st.sqe * 500) >> 16);
  const night = (a, b) => a + (((b - a) * dq) >> 8);

  // the focus, as an inverse distance Q12
  const invZf = fq < 128 ? 2560 - ((fq * 1741) >> 7) : 819 - (((fq - 128) * 682) >> 7);

  // the sky, one colour a row
  const SKY = new Int32Array((YH + 1) * 3);
  for (let y = 0; y <= YH; y++) {
    const t = Math.trunc((y * 256) / YH);
    const tt = (t * t) >> 8;
    const hz = ((sigma - 49) * 40) >> 8;
    SKY[y * 3] = night(4, 14) + (((night(46, 190) + hz - night(4, 14)) * tt) >> 8);
    SKY[y * 3 + 1] = night(6, 30) + (((night(34, 130) + hz - night(6, 30)) * tt) >> 8);
    SKY[y * 3 + 2] = night(18, 84) + (((night(38, 150) + hz - night(18, 84)) * tt) >> 8);
  }
  const amr = night(13, 60), amg = night(20, 84), amb = night(40, 130);
  const hzr = SKY[YH * 3], hzg = SKY[YH * 3 + 1], hzb = SKY[YH * 3 + 2];

  // the lamps' flickers and where each stands on the panel
  const LX = new Int32Array(NL), LY = new Int32Array(NL), LT = new Int32Array(NL), LN = new Int32Array(NL);
  for (let k = 0; k < NL; k++) {
    const z16 = st.LZ[k];
    const zq = z16 >> 8;
    let j = (sigma * zq) >> 15;
    if (j > 255) j = 255;
    LT[k] = TX[j] >> 8;
    const br = 256 + ((SIN[(((st.pa >>> 20) * (k + 2)) + k * 701) & 4095] * 40) >> 14);
    LN[k] = (((st.LG[k] * st.LF[k]) >> 8) * br) >> 8;
    LX[k] = 512 + Math.trunc((FL * 16 * st.LS[k] * XL16) / z16);
    LY[k] = YH * 16 + Math.trunc((FL * 16 * (HC16 - st.LH[k])) / z16);
  }

  // the sky and the snow underfoot
  for (let y = 0; y < H; y++) {
    const row = y * W * 3;
    if (y <= YH) {
      const r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
      for (let x = 0; x < W; x++) {
        A[row + x * 3] = r;
        A[row + x * 3 + 1] = g;
        A[row + x * 3 + 2] = b;
      }
      continue;
    }
    if (y > 72 && (y & 1)) continue;
    const den = y * 16 + 8 - YH * 16;
    const zq = Math.trunc((FL * HC8 * 16) / den);
    let j = (sigma * zq) >> 15;
    if (j > 255) j = 255;
    const T = TX[j] >> 8;
    const act = [];
    for (let k = 0; k < NL; k++) {
      const dzq = zq - (st.LZ[k] >> 8);
      if (dzq > -2048 && dzq < 2048) act.push([st.LS[k] * XL8, dzq * dzq, LN[k]]);
    }
    const dX = Math.trunc((zq * 65536) / FL);
    // the lens: tracks and unevenness go soft on the rows that are out of focus
    const zig = Math.trunc(1048576 / zq);
    const dfg = zig > invZf ? zig - invZf : invZf - zig;
    const bl = clampi((((KAP * FL * dfg) >> 16) - 8) * 6, 0, 256);
    const keep = 256 - ((bl * 110) >> 8);
    // the snow's unevenness shows near, and is gone by nine metres
    const amt = (clampi(((2304 - zq) * 118) >> 10, 0, 118) * keep) >> 8;
    const zw = zq + (st.cam >> 8);
    const tv = (zw >> 5) & 63, tf = zw & 31;
    for (let x = 0; x < W; x += 2) {
      const xq = ((2 * x - 63) * dX) >> 17;
      let e = 0;
      for (let a = 0; a < act.length; a++) {
        const dx = xq - act[a][0];
        const idx = (dx * dx + act[a][1]) >> 12;
        if (idx < 1024) e += (PL[idx] * act[a][2]) >> 8;
      }
      let tm = 256;
      if (amt) {
        const xw = xq + 8192;
        const tu = (xw >> 5) & 63, tg = xw & 31;
        const t0 = TEX[tv * 64 + tu], t1 = TEX[tv * 64 + ((tu + 1) & 63)];
        const t2 = TEX[((tv + 1) & 63) * 64 + tu], t3 = TEX[((tv + 1) & 63) * 64 + ((tu + 1) & 63)];
        const top = t0 * 32 + (t1 - t0) * tg, bot = t2 * 32 + (t3 - t2) * tg;
        const tx = (top * 32 + (bot - top) * tf) >> 10;
        tm = 256 + (((tx - 128) * amt) >> 7);
      }
      const tq0 = xq < 0 ? -xq : xq;
      const vd = tq0 - 1178;
      const vk = vd > 0 ? 256 - clampi((vd * 90) >> 8, 0, 110) : 256;
      const tmv = (tm * vk) >> 8;
      e = (e * tmv) >> 8;
      let r = ((e * 256) >> 8) + ((amr * tmv) >> 10), g = ((e * 176) >> 8) + ((amg * tmv) >> 10), b = ((e * 98) >> 8) + ((amb * tmv) >> 10);
      // two tracks in the snow
      const tq = xq < 0 ? -xq : xq;
      const td = tq - 230;
      if (td > -40 && td < 40) {
        const dep = ((70 - (((td < 0 ? -td : td) * 70) >> 6)) * keep) >> 8;
        r = (r * (256 - dep)) >> 8;
        g = (g * (256 - dep)) >> 8;
        b = (b * (256 - dep)) >> 8;
      }
      const p = row + x * 3;
      A[p] = (r * T + hzr * (256 - T)) >> 8;
      A[p + 1] = (g * T + hzg * (256 - T)) >> 8;
      A[p + 2] = (b * T + hzb * (256 - T)) >> 8;
    }
    for (let x = 1; x < W - 1; x += 2) {
      const p = row + x * 3;
      A[p] = (A[p - 3] + A[p + 3]) >> 1;
      A[p + 1] = (A[p - 2] + A[p + 4]) >> 1;
      A[p + 2] = (A[p - 1] + A[p + 5]) >> 1;
    }
    A[row + 63 * 3] = A[row + 62 * 3];
    A[row + 63 * 3 + 1] = A[row + 62 * 3 + 1];
    A[row + 63 * 3 + 2] = A[row + 62 * 3 + 2];
  }

  // the snow's odd rows nearer than the middle take the mean of the two beside them
  for (let y = 73; y < H; y += 2) {
    const row = y * W * 3;
    const up = row - W * 3, dn = y === H - 1 ? up : row + W * 3;
    for (let q = 0; q < W * 3; q++) A[row + q] = (A[up + q] + A[dn + q]) >> 1;
  }

  // snow in the wind: ribbons of it streaming across the whole street
  if (st.ws > 0) {
    const ws = st.ws;
    for (let y = 0; y < H; y++) {
      const vr = (y >> 1) * 64;
      const row = y * W * 3;
      for (let x = 0; x < W; x++) {
        const u = (((x << 8) + st.wph) >> 9) & 63;
        const d = (VT[vr + u] * ws) >> 8;
        const p = row + x * 3;
        A[p] += (d * 56) >> 8;
        A[p + 1] += (d * 64) >> 8;
        A[p + 2] += (d * 90) >> 8;
      }
    }
  }

  // the lamps: halo and veil, then the bulb as a disc
  for (let k = 0; k < NL; k++) {
    const z16 = st.LZ[k];
    if (z16 < 144179) continue;
    const rh = Math.trunc(76300000 / z16);
    if (rh < 24) continue;
    const rh2 = rh * rh;
    const ir = Math.trunc(16777216 / rh2);
    const lx = LX[k], ly = LY[k];
    const amp = (LN[k] * LT[k]) >> 8;
    const R = rh * 4;
    const x0 = clampi((lx - R) >> 4, 0, W - 1), x1 = clampi((lx + R) >> 4, 0, W - 1);
    const y0 = clampi((ly - R) >> 4, 0, H - 1), y1 = clampi((ly + R) >> 4, 0, H - 1);
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 4) + 8 - ly;
      const dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 4) + 8 - lx;
        const idx = ((dx * dx + dy2) * ir) >> 20;
        if (idx > 255) continue;
        const g = (GL[idx] * amp) >> 8;
        const p = (y * W + x) * 3;
        A[p] += g;
        A[p + 1] += (g * 150) >> 8;
        A[p + 2] += (g * 62) >> 8;
      }
    }
  }

  // the poles, dark against the light behind them
  for (let k = 0; k < NL; k++) {
    const z16 = st.LZ[k];
    if (z16 < 144179 || z16 > 4500000) continue;
    const px = 512 + Math.trunc((FL * 16 * st.LS[k] * 262144) / z16);
    const w = Math.max(14, Math.trunc(6460000 / z16));
    const ytop = LY[k] >> 4;
    const ybase = (YH * 16 + Math.trunc((FL * 16 * HC16) / z16)) >> 4;
    const x0 = clampi((px - w - 16) >> 4, 0, W - 1), x1 = clampi((px + w + 16) >> 4, 0, W - 1);
    const y0 = clampi(ytop, 0, H - 1), y1 = clampi(ybase, 0, H - 1);
    const iw = Math.trunc(65536 / (w + 8));
    for (let x = x0; x <= x1; x++) {
      let dx = (x << 4) + 8 - px;
      dx = dx < 0 ? -dx : dx;
      const cov = 256 - ((dx * iw) >> 8);
      if (cov <= 0) continue;
      const keep = 256 - ((205 * cov) >> 8);
      for (let y = y0; y <= y1; y++) {
        const p = (y * W + x) * 3;
        A[p] = (A[p] * keep) >> 8;
        A[p + 1] = (A[p + 1] * keep) >> 8;
        A[p + 2] = (A[p + 2] * keep) >> 8;
      }
    }
  }

  // the bulbs: sharp, or an out-of-focus disc with the same light spread over its area
  for (let k = 0; k < NL; k++) {
    const z16 = st.LZ[k];
    if (z16 < 144179) continue;
    if (Math.trunc(76300000 / z16) < 24) continue;
    const amp = (LN[k] * LT[k]) >> 8;
    const zi = Math.trunc(268435456 / z16);
    const df = zi > invZf ? zi - invZf : invZf - zi;
    const coc = (KAP * FL * df) >> 16;
    const r0 = Math.max(16, Math.trunc(11700000 / z16));
    let rd = r0 + coc;
    if (rd > 300) rd = 300;
    const f = Math.trunc((r0 * r0 * 256) / (rd * rd));
    const pw = (amp * (ISQ[ISQ[f > 256 ? 256 : f]] * 3 + 256)) >> 10;
    disc(A, LX[k], LY[k], rd, (pw * 600) >> 8, (pw * 520) >> 8, (pw * 340) >> 8);
  }

  // the flakes, as many as the frame has time for
  let bud = BUD;
  for (let i = 0; i < st.nfl; i++) {
    const z16 = st.FZ[i];
    const ph = st.FP[i] >>> 20;
    const wob = (st.FA[i] * SIN[ph & 4095]) >> 6;
    const xx = st.FX[i] + wob;
    const sx = 512 + Math.trunc((FL * 16 * xx) / z16);
    const sy = YH * 16 + Math.trunc((FL * 16 * (HC16 - st.FY[i])) / z16);
    const zi = Math.trunc(268435456 / z16);
    const df = zi > invZf ? zi - invZf : invZf - zi;
    const coc = (KAP * FL * df) >> 16;
    const r0 = Math.max(11, Math.trunc(((3523584 * st.FS[i]) >> 8) / z16));
    let rd = r0 > coc ? r0 : coc;
    if (rd > 144) rd = 144;
    if (sx < -rd - 200 || sx > W * 16 + rd + 200 || sy < -rd || sy > H * 16 + rd) {
      st.PX[i] = -30000;
      continue;
    }
    // the light each lamp puts on it
    let L = 0;
    for (let k = 0; k < NL; k++) {
      let ddx = xx - st.LS[k] * XL16, ddy = st.FY[i] - st.LH[k], ddz = z16 - st.LZ[k];
      if (ddx > 786432 || ddx < -786432 || ddz > 786432 || ddz < -786432) continue;
      const up = ddy > 0;
      if (ddy > 786432) ddy = 786432;
      if (ddy < -786432) ddy = -786432;
      const q = ((ddx >> 6) * (ddx >> 6) + (ddy >> 6) * (ddy >> 6) + (ddz >> 6) * (ddz >> 6)) >> 8;
      if (q >= 400000) continue;
      let l = Math.trunc(2400000 / (6144 + q));
      if (up) l = (l * 90) >> 8;
      L += (l * LN[k]) >> 8;
    }
    const f0 = Math.trunc((r0 * r0 * 256) / (rd * rd));
    const f = (f0 + ISQ[ISQ[f0 > 256 ? 256 : f0]]) >> 1;
    const lw = (L * st.FB[i]) >> 8;
    // a flake fades as it lands on the snow and as it comes up to the lens
    const fyf = st.FY[i] < 32768 ? (st.FY[i] * 256) >> 15 : 256;
    const fzf = z16 < 131072 ? Math.trunc(((z16 - ZMIN) * 256) / 52429) : 256;
    // and thins into the fog with distance, as the lamps do
    let jf = (sigma * (z16 >> 8)) >> 15;
    if (jf > 255) jf = 255;
    const fd = ((fyf < fzf ? fyf : fzf) * (TX[jf] >> 8)) >> 8;
    const cr = (((((lw * 700) >> 8) + amr * 7 + amb * 2) * f) >> 8) * fd >> 8;
    const cg = (((((lw * 480) >> 8) + amg * 7 + amb * 2) * f) >> 8) * fd >> 8;
    const cb = (((((lw * 260) >> 8) + amb * 9) * f) >> 8) * fd >> 8;
    // moving fast, a flake is a streak: spread it over the way it came this frame
    let n = 1;
    const px = st.PX[i], py = st.PY[i];
    const sdx = px > -30000 ? (sx - px) * 3 : 0, sdy = px > -30000 ? (sy - py) * 3 : 0;
    if (px > -30000) {
      n = 1 + Math.trunc(alen(sdx, sdy) / (rd + 8));
      if (n > 4) n = 4;
    }
    const vis = ((((rd + 12) * 2) >> 4) + 1) * ((((rd + 12) * 2) >> 4) + 1) * n;
    if (vis > bud) {
      st.PX[i] = sx;
      st.PY[i] = sy;
      continue;
    }
    bud -= vis;
    if (n === 1) disc(A, sx, sy, rd, cr, cg, cb);
    else {
      const wr = Math.trunc(cr / n), wg = Math.trunc(cg / n), wb = Math.trunc(cb / n);
      for (let m = 0; m < n; m++) {
        disc(A, sx - Math.trunc((sdx * m) / n), sy - Math.trunc((sdy * m) / n), rd, wr, wg, wb);
      }
    }
    st.PX[i] = sx;
    st.PY[i] = sy;
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let r = A[p], g = A[p + 1], b = A[p + 2];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
