// ===== Patternflow pattern =====
// Title:   Far Bank
// Family:  nightwater
// Idea:    The far bank of a wide river at night, a skyline of lit windows and quay lamps sitting on the waterline, and under it the whole city again as the water takes it: each light pulled down into a long shaking column that breaks into glints as the surface gets rough.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: reflection in a rippled surface seen at a low angle (the glitter path, Charles Cox and Walter Munk, 1954); the skyline, the water and the drawing original, pattern round 353
// Round:   355
// ===============================
// @matrix 64x128
// @knobs Chop=-1..1, Skyline=0..4, Traffic=-1..1, Moon=-1..1
//
// Knob 1: Chop. How rough the water is. Glassy, the far bank is mirrored almost whole; middling, every light
//   drags a shaking column; at the top the surface is chopped and the columns break into scattered glints.
// Knob 2: Skyline. What stands on the far bank. A line of low sheds and a few lamps; a town; towers and a bridge.
// Knob 3: Traffic. What is on the river. Empty; a boat now and then; a busy channel with wakes crossing.
// Knob 4: Moon. Where the moon is. Set, a moonless city night; rising, it climbs behind the skyline and
//   lays its glitter road across the water; high, the sky goes cold and the stars go out.

const W = 64;
const H = 128;
const Y0 = 56; // the first row of water; the quay is row Y0 - 1
const NWR = H - Y0; // 72 rows of water
const NB = 20; // buildings along the bank
const NBT = 6; // vessels on the river at most
const NJ = 160; // lights on them at most

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}

// the phase of a wave by how many rows below the far bank a row of water is: a ripple is long under
// the viewer and crowds up toward the far bank, so the phase step shrinks from row to row
const ZP = [new Int32Array(NWR + 1), new Int32Array(NWR + 1), new Int32Array(NWR + 1), new Int32Array(NWR + 1), new Int32Array(NWR + 1)];
const ZL0 = [40, 56, 72, 48, 64];
const ZLS = [3, 4, 2, 5, 3];
for (let k = 0; k < 5; k++) {
  for (let d = 0; d < NWR; d++) ZP[k][d + 1] = ZP[k][d] + Math.floor(65536 / (ZL0[k] + d * ZLS[k]));
}
// across the river, in 4096ths of a turn a LED
const XA = new Int32Array(W + 1), XB = new Int32Array(W + 1), XC = new Int32Array(W + 1), XQ = new Int32Array(W + 1), XR = new Int32Array(W + 1);
for (let x = 0; x <= W; x++) {
  XA[x] = x * 110;
  XB[x] = x * -170;
  XC[x] = x * 60;
  XQ[x] = x * 400;
  XR[x] = x * -260;
}

// the input weight of the smear by its decay: a long smear is fed less per row, but not as little as
// conserving the light would, so the long columns of a rough night stay bright
const MX = 40; // the moon's column
const BWT = new Uint16Array(256);
const isq = (n) => {
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
for (let a = 0; a < 256; a++) {
  const n = (256 - a) * 4; // sqrt(256 - a) to the half
  const r2 = isq(n * 4);
  BWT[a] = Math.min(256, 8 * ((r2 + 1) >> 1) + 4);
}

// the tone curve: light that piled up in a LED to the 8-bit step it is shown at
const TONE = new Uint8Array(4096);
{
  let e = 65536;
  for (let i = 0; i < 4096; i++) {
    TONE[i] = (255 * (65536 - e)) >> 16;
    e -= (e * 22) >> 12;
  }
}

// the moon and its halo by squared distance in LEDs
const MOONT = new Uint8Array(160);
for (let r2 = 0; r2 < 160; r2++) {
  if (r2 <= 14) MOONT[r2] = 255;
  else if (r2 <= 26) MOONT[r2] = 255 - (r2 - 14) * 17;
  else {
    const t = r2 - 20;
    MOONT[r2] = Math.floor(12000 / (80 + t * t));
  }
}

// the sky: the city's glow against the horizon, and the moonlight wash
const GLP = new Int32Array(Y0); // glow by row, Q8
const MWP = new Int32Array(Y0); // moon wash by row, Q8
for (let y = 0; y < Y0; y++) {
  const dist = Y0 - 1 - y;
  const g = clampi(256 - dist * 8, 0, 256);
  GLP[y] = (g * g) >> 8;
  MWP[y] = 120 + ((y * 136) / Y0 | 0);
}

// ---------------------------------------------------------------- the bank
const PALIDX = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 0, 5, 5, 6];
const BX = new Int16Array(NB), BWD = new Uint8Array(NB), BHT = new Uint8Array(NB), BTH = new Uint8Array(NB), BPAL = new Uint8Array(NB);
let NBUILT = 0;
{
  let x = 0;
  for (let i = 0; i < NB && x < W; i++) {
    const w = 3 + (hsh(i, 1) % 4);
    BX[i] = x;
    BWD[i] = Math.min(w, W - x);
    const r = hsh(i, 3);
    BHT[i] = 10 + ((r * 20) >> 8) + ((hsh(i, 8) * hsh(i, 8)) >> 12); // 10..44
    BTH[i] = (hsh(i, 4) * 120) >> 8;
    BPAL[i] = PALIDX[hsh(i, 5) & 15];
    x += BWD[i] + (hsh(i, 2) % 3 === 0 ? 1 : 0);
    NBUILT = i + 1;
  }
}
const BEA = [0, 0, 0]; // the three tallest buildings carry a red light
{
  for (let q = 0; q < 3; q++) {
    let best = -1, bh = -1;
    for (let i = 0; i < NBUILT; i++) {
      let skip = false;
      for (let u = 0; u < q; u++) if (BEA[u] === i) skip = true;
      if (!skip && BHT[i] > bh) {
        bh = BHT[i];
        best = i;
      }
    }
    BEA[q] = best;
  }
}
const WPAL = [
  [255, 214, 140], [255, 196, 96], [255, 220, 170], [255, 180, 80],
  [255, 224, 190], [170, 205, 255], [120, 230, 200], [255, 130, 170],
];
// quay lamps
const QX = [];
for (let x = 2, k = 0; x < W - 1; k++) {
  QX.push(x);
  x += 4 + (hsh(k, 41) % 3);
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false, cq: 128, sq: 128, tq: 128, mq: 136,
    tA: 0x1c000000, tB: 0x77000000, tC: 0xb2000000, tD: 0x3a000000, tE: 0xe1000000,
    tS: 0x5a000000,
    ts: 0, tu: 0, winKey: -1,
    L: new Uint8Array(W * Y0 * 3), // the lights of the bank: windows, lamps, stars, the moon
    S: new Uint16Array(W * NWR * 3), // those lights as the water takes them, smeared down
    top: new Uint8Array(W), // the first row of the dark bank in each column
    skr: new Int32Array(Y0), skg: new Int32Array(Y0), skb: new Int32Array(Y0),
    wx: new Uint8Array(1024), wy: new Uint8Array(1024), wc: new Uint8Array(1024 * 3), nw: 0,
    pa: new Int32Array(NWR), pb: new Int32Array(NWR), pc: new Int32Array(NWR), pq: new Int32Array(NWR), pr: new Int32Array(NWR),
    fd: new Int32Array(NWR), ad: new Int32Array(NWR), ar: new Int32Array(NWR), gf: new Int32Array(NWR),
    hgt: new Uint8Array(NB),
    cb1: 0x10000000, cb2: 0x7c000000, cb3: 0xd0000000,
    rs: 0x2545f491, wait: 3000000,
    bx: new Int32Array(NBT), bv: new Int32Array(NBT), by: new Int32Array(NBT), bd: new Int32Array(NBT),
    bl: new Int32Array(NBT), bt: new Int32Array(NBT), ba: new Uint8Array(NBT),
    wk: new Uint8Array(W), gvs: new Int32Array((W >> 2) + 1), exs: new Int32Array((W >> 1) + 1), dk: new Int32Array(64), nd: 0, jm: new Int32Array(NJ), jx: new Int32Array(NJ), jy: new Int32Array(NJ), jc: new Uint8Array(NJ * 3), nj: 0,
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.cq = Math.floor((v0 + 1) * 128 + 0.5);
  st.sq = Math.floor(v1 * 64 + 0.5);
  st.tq = Math.floor((v2 + 1) * 128 + 0.5);
  st.mq = Math.floor((v3 + 1) * 128 + 0.5);

  const us = Math.round(dt * 1e6);
  const uq = Math.floor((us * (190 + ((st.cq * 110) >> 8))) / 256);
  const add = (a, k) => (a + Math.imul(uq, k)) >>> 0;
  st.tA = add(st.tA, 988);
  st.tB = add(st.tB, 731);
  st.tC = add(st.tC, 1330);
  st.tD = add(st.tD, 559);
  st.tE = add(st.tE, 817);
  st.tS = (st.tS + Math.imul(us, 3000)) >>> 0;
  st.cb1 = (st.cb1 + Math.imul(us, 6008)) >>> 0;
  st.cb2 = (st.cb2 + Math.imul(us, 4249)) >>> 0;
  st.cb3 = (st.cb3 + Math.imul(us, 3149)) >>> 0;
  st.tu += us;
  while (st.tu >= 1000000) {
    st.tu -= 1000000;
    st.ts++;
  }
  // the vessels
  const lcg = () => {
    st.rs = (Math.imul(st.rs, 1664525) + 1013904223) >>> 0;
    return st.rs >>> 8;
  };
  const spawn = (k, mid) => {
    const r = lcg();
    let nf = 0; // two ferries at most on the river at a time
    for (let j = 0; j < NBT; j++) if (st.ba[j] && st.bt[j]) nf++;
    const ferry = nf < 2 && st.tq > 100 && (lcg() & 255) < (st.tq - 100) * 2;
    const dir = r & 1 ? 1 : -1;
    const yb = ferry ? Y0 + 34 + (lcg() % 26) : Y0 + 8 + (lcg() % 44);
    const len = ferry ? 18 + ((yb - Y0) >> 3) : 5 + ((yb - Y0) >> 3);
    st.bt[k] = ferry ? 1 : 0;
    st.by[k] = yb;
    st.bl[k] = len;
    st.bd[k] = dir;
    st.bv[k] = ferry ? 640 + (lcg() & 255) : 960 + (lcg() & 511);
    st.bx[k] = mid ? (12 + (lcg() % 40)) * 256 : dir > 0 ? -len * 256 : (W + len) * 256;
    st.ba[k] = 1;
  };
  if (!st.init) {
    const n = st.tq < 20 ? 0 : 1 + ((st.tq * 3) >> 8);
    for (let k = 0; k < n; k++) spawn(k, true);
  }
  for (let k = 0; k < NBT; k++) {
    if (!st.ba[k]) continue;
    st.bx[k] += Math.trunc((st.bd[k] * st.bv[k] * us) / 1000000);
    if (st.bx[k] < -(st.bl[k] + 4) * 256 || st.bx[k] > (W + st.bl[k] + 4) * 256) st.ba[k] = 0;
  }
  st.wait -= us;
  if (st.wait <= 0) {
    st.wait = 12000000 - st.tq * 40000 + (lcg() % 4000000);
    let n = 0, slot = -1;
    for (let k = 0; k < NBT; k++) {
      if (st.ba[k]) n++;
      else if (slot < 0) slot = k;
    }
    if (slot >= 0 && st.tq >= 20 && n < 1 + ((st.tq * 5) >> 8)) spawn(slot, false);
  }
  st.init = true;
}

// ---------------------------------------------------------------- draw
function windows(st) {
  // which windows are lit, and in what colour: rebuilt once a second and whenever Skyline moves
  const sk = st.sq;
  let n = 0;
  const dens = 90 + ((sk * 150) >> 8); // of 256
  for (let i = 0; i < NBUILT; i++) {
    const f = clampi((sk - BTH[i]) * 2, 0, 256);
    const h = 2 + ((BHT[i] * f) >> 8);
    st.hgt[i] = h;
    const p = WPAL[BPAL[i]];
    for (let k = 1; k <= BWD[i] - 2; k += 2) {
      for (let r = 1; r < h - 1; r += 2) {
        const id = i * 128 + k * 16 + (r >> 1);
        const per = 30 + (id % 7) * 11;
        const e = Math.floor((st.ts + (id % 29)) / per);
        const on = hsh(id, 7 + (e & 63)) < dens;
        if (!on) continue;
        const br = 150 + ((hsh(id, 9) * 105) >> 8);
        st.wx[n] = BX[i] + k;
        st.wy[n] = Y0 - 1 - r;
        st.wc[n * 3] = (p[0] * br) >> 8;
        st.wc[n * 3 + 1] = (p[1] * br) >> 8;
        st.wc[n * 3 + 2] = (p[2] * br) >> 8;
        n++;
      }
    }
  }
  st.nw = n;
}

function put(U, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= Y0) return;
  const p = (y * W + x) * 3;
  U[p] = Math.min(255, U[p] + r);
  U[p + 1] = Math.min(255, U[p + 1] + g);
  U[p + 2] = Math.min(255, U[p + 2] + b);
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const L = st.L, S = st.S, top = st.top;
  const cq = st.cq, sq = st.sq, tq = st.tq, mq = st.mq;
  const key = st.ts * 512 + (sq >> 1);
  if (key !== st.winKey) {
    windows(st);
    st.winKey = key;
  }

  // ---- the sky, one colour a row, and the dark bank in front of it
  const glow = 70 + ((sq * 150) >> 8); // the city's glow, Q8
  const wash = (mq * mq) >> 9; // the moon's wash, 0..128
  for (let y = 0; y < Y0; y++) {
    const gp = (GLP[y] * glow) >> 8, mw = (MWP[y] * wash) >> 8;
    st.skr[y] = ((gp * 120) >> 8) + ((mw * 9) >> 8) + 1;
    st.skg[y] = ((gp * 54) >> 8) + ((mw * 20) >> 8) + 2;
    st.skb[y] = ((gp * 34) >> 8) + ((mw * 50) >> 8) + 6;
  }
  top.fill(Y0);
  for (let i = 0; i < NBUILT; i++) {
    const t = Y0 - st.hgt[i];
    for (let x = BX[i]; x < BX[i] + BWD[i]; x++) if (t < top[x]) top[x] = t;
  }

  // ---- the moon: where it stands, its colour, and how much of a glitter path it lays on the water
  const mrise = (mq * (512 - mq)) >> 9; // it climbs fast at first, then slows toward the top of the sky
  const mmy = Y0 + 8 - ((mrise * (Y0 - 4)) >> 7);
  const pcol = [255 - ((mq * 20) >> 8), 190 + ((mq * 50) >> 8), 120 + ((mq * 135) >> 8)];
  const pdr = Y0 - 1 - mmy; // the row of water its mirror image falls on
  const pam = clampi((mq - 24) * 4, 0, 256);

  // ---- the lights
  L.fill(0);
  const starVis = clampi(256 - ((wash * 3) >> 1) - ((glow * 110) >> 8), 0, 256);
  if (starVis > 8) {
    const ph = st.tS >>> 20;
    for (let k = 0; k < 30; k++) {
      const sx = (hsh(k, 31) * W) >> 8, sy = (hsh(k, 32) * 36) >> 8;
      const tw = 200 + ((SIN[(ph * (1 + (k % 3)) + k * 371) & 4095] * 55) >> 14);
      const br = (((70 + (hsh(k, 33) >> 1)) * tw >> 8) * starVis) >> 8;
      put(L, sx, sy, br, br, br + (br >> 2));
    }
  }
  {
    const my = mmy, mx = MX;
    const cr = pcol[0], cg = pcol[1], cb = pcol[2];
    for (let y = my - 11; y <= my + 11; y++) {
      if (y < 0 || y >= Y0) continue;
      for (let x = mx - 11; x <= mx + 11; x++) {
        if (x < 0 || x >= W || y >= top[x]) continue;
        const r2 = (x - mx) * (x - mx) + (y - my) * (y - my);
        if (r2 >= 160) continue;
        const t = MOONT[r2];
        if (t === 0) continue;
        put(L, x, y, (cr * t) >> 8, (cg * t) >> 8, (cb * t) >> 8);
      }
    }
  }
  for (let n = 0; n < st.nw; n++) {
    const p = (st.wy[n] * W + st.wx[n]) * 3;
    L[p] = st.wc[n * 3];
    L[p + 1] = st.wc[n * 3 + 1];
    L[p + 2] = st.wc[n * 3 + 2];
  }
  for (let k = 0; k < QX.length; k++) {
    const x = QX[k];
    put(L, x, Y0 - 1, 255, 140, 50);
    put(L, x - 1, Y0 - 1, 70, 36, 14);
    put(L, x + 1, Y0 - 1, 70, 36, 14);
    put(L, x, Y0 - 2, 60, 30, 10);
  }

  const cbs = [st.cb1 >>> 24, st.cb2 >>> 24, st.cb3 >>> 24];
  for (let q = 0; q < 3; q++) {
    const i = BEA[q];
    if (st.hgt[i] < 20 || cbs[q] >= 40) continue;
    put(L, BX[i] + (BWD[i] >> 1), Y0 - st.hgt[i] - 1, 255, 30, 16);
    put(L, BX[i] + (BWD[i] >> 1), Y0 - st.hgt[i] - 2, 50, 8, 4);
  }

  // ---- the vessels: the dark of each, and its lights, kept to draw after the water
  let nd = 0;
  st.nj = 0;
  const dk = st.dk;
  const lit = (x, y, r, g, b, yb) => {
    if (st.nj >= NJ) return;
    const j = st.nj++;
    st.jx[j] = x;
    st.jy[j] = y;
    st.jc[j * 3] = r;
    st.jc[j * 3 + 1] = g;
    st.jc[j * 3 + 2] = b;
    const ym = 2 * yb - y;
    st.jm[j] = ym - Y0;
  };
  for (let k = 0; k < NBT; k++) {
    if (!st.ba[k]) continue;
    const cx = st.bx[k] >> 8, yb = st.by[k], len = st.bl[k], dir = st.bd[k];
    const x0 = cx - (len >> 1), x1 = x0 + len;
    if (x1 < 0 || x0 >= W) continue;
    if (st.bt[k] === 0) {
      const ch = len >= 9 ? 2 : 1;
      dk[nd++] = x0; dk[nd++] = x1 - 1; dk[nd++] = yb - 1; dk[nd++] = yb - 1;
      const c0 = cx - (len >> 2), c1 = cx + (len >> 2);
      dk[nd++] = c0; dk[nd++] = c1; dk[nd++] = yb - 1 - ch; dk[nd++] = yb - 2;
      for (let x = c0 + 1; x < c1; x += 2) lit(x, yb - 2, 255, 190, 90, yb);
      lit(cx - dir * (len >> 3), yb - 2 - ch, 255, 244, 220, yb);
      if (dir > 0) {
        lit(x1 - 1, yb - 1, 24, 255, 70, yb);
        lit(x0, yb - 1, 150, 150, 130, yb);
      } else {
        lit(x0, yb - 1, 255, 30, 16, yb);
        lit(x1 - 1, yb - 1, 150, 150, 130, yb);
      }
    } else {
      dk[nd++] = x0; dk[nd++] = x1 - 1; dk[nd++] = yb - 2; dk[nd++] = yb - 1;
      dk[nd++] = x0 + 2; dk[nd++] = x1 - 3; dk[nd++] = yb - 6; dk[nd++] = yb - 3;
      for (let x = x0 + 3; x < x1 - 3; x += 2) {
        lit(x, yb - 3, 255, 200, 110, yb);
        lit(x + 1, yb - 5, 255, 232, 190, yb);
      }
      lit(cx, yb - 7, 255, 244, 220, yb);
      if (dir > 0) {
        lit(x1 - 1, yb - 1, 24, 255, 70, yb);
        lit(x0, yb - 1, 150, 150, 130, yb);
      } else {
        lit(x0, yb - 1, 255, 30, 16, yb);
        lit(x1 - 1, yb - 1, 150, 150, 130, yb);
      }
    }
  }
  st.nd = nd;

  // ---- per row of water: the waves, the smear
  const pA = st.tA >>> 20, pB = st.tB >>> 20, pC = st.tC >>> 20, pD = st.tD >>> 20, pE = st.tE >>> 20;
  const fon = clampi(285 - ((cq * 255) >> 8), 24, 256); // the share of the surface that is facing the right way
  const thr = -800 + ((cq * 1200) >> 8);
  const amp = 30 + ((cq * 760) >> 8); // sideways shake, Q8 LEDs
  for (let d = 0; d < NWR; d++) {
    st.pa[d] = (ZP[0][d] - pA) & 4095;
    st.pb[d] = (ZP[1][d] - pB) & 4095;
    st.pc[d] = (ZP[2][d] - pC) & 4095;
    st.pq[d] = (ZP[3][d] - pD) & 4095;
    st.pr[d] = (ZP[4][d] - pE) & 4095;
    const fd = clampi(40 + d * 16, 40, 256); // the ripples are fine and faint toward the far bank
    st.fd[d] = fd;
    st.ad[d] = (amp * fd) >> 8;
    st.ar[d] = clampi(130 + ((cq * 110) >> 8) + ((d * 30) >> 6), 0, 248);
    st.gf[d] = (255 * fon * (256 - fd)) >> 16;
  }

  // ---- the smear: each row of water is the row of lights it mirrors, run through a decay that pulls it down
  for (let d = 0; d < NWR; d++) {
    const a = st.ar[d], bw = BWT[a];
    const m = Y0 - 1 - d;
    const o = d * W * 3, po = (d - 1) * W * 3;
    if (m < 0) {
      for (let q = 0; q < W * 3; q++) S[o + q] = d === 0 ? 0 : (S[po + q] * a) >> 8;
    } else {
      const um = m * W * 3;
      for (let x = 0; x < W; x++) {
        const xl = x > 0 ? x - 1 : 0, xr = x < W - 1 ? x + 1 : W - 1;
        for (let c = 0; c < 3; c++) {
          const f = (L[um + xl * 3 + c] + 6 * L[um + x * 3 + c] + L[um + xr * 3 + c]) >> 3;
          const prev = d > 0 ? S[po + x * 3 + c] : 0;
          const v = ((prev * a) >> 8) + ((f * bw) >> 7);
          S[o + x * 3 + c] = v > 4095 ? 4095 : v;
        }
      }
    }
    // the vessels' own lights, mirrored about their own waterline
    for (let j = 0; j < st.nj; j++) {
      if (st.jm[j] !== d) continue;
      const x = st.jx[j];
      for (let c = 0; c < 3; c++) {
        const v = (st.jc[j * 3 + c] * bw) >> 7;
        for (let u = -1; u <= 1; u++) {
          const xx = x + u;
          if (xx < 0 || xx >= W) continue;
          const q = o + xx * 3 + c;
          const nv = S[q] + (v * (u === 0 ? 6 : 1) >> 3);
          S[q] = nv > 4095 ? 4095 : nv;
        }
      }
    }
    // the moon's glitter path, from the horizon down to the moon's own mirror image, wider toward the eye
    if (pam > 0 && d <= pdr) {
      const hw = 1 + (d >> 4);
      const amt = Math.floor((pam * (d + 6)) / (pdr + 6));
      for (let c = 0; c < 3; c++) {
        const v = (((amt * pcol[c]) >> 8) * bw) >> 7;
        for (let u = -hw; u <= hw; u++) {
          const xx = MX + u;
          if (xx < 0 || xx >= W) continue;
          const q = o + xx * 3 + c;
          const nv = S[q] + Math.floor((v * (hw + 1 - (u < 0 ? -u : u))) / (hw + 1));
          S[q] = nv > 4095 ? 4095 : nv;
        }
      }
    }
  }

  // ---- show: the bank, then the water with the waves laid over the smear
  for (let y = 0, p = 0; y < Y0; y++) {
    for (let x = 0; x < W; x++, p += 3) {
      const dark = y >= top[x];
      const r = (dark ? 2 : st.skr[y]) + L[p], g = (dark ? 2 : st.skg[y]) + L[p + 1], b = (dark ? 4 : st.skb[y]) + L[p + 2];
      if (r < 20 && g < 20 && b < 20) continue; // under 20 the panel shows nothing, so nothing is written
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  for (let d = 0; d < NWR; d++) {
    const y = Y0 + d;
    const m = Y0 - 1 - d;
    const pa = st.pa[d], pb = st.pb[d], pc = st.pc[d], pq = st.pq[d], pr = st.pr[d];
    const fd = st.fd[d], ad = st.ad[d], gf = st.gf[d];
    const o = d * W * 3;
    const sr = m >= 0 ? st.skr[m] : 1, sg = m >= 0 ? st.skg[m] : 2, sb = m >= 0 ? st.skb[m] : 6;
    // the wakes crossing this row
    const wk = st.wk;
    let wany = false;
    for (let k = 0; k < NBT; k++) {
      if (!st.ba[k]) continue;
      const cx = st.bx[k] >> 8, len = st.bl[k], dir = st.bd[k];
      const dyw = y - st.by[k];
      const adw = dyw < 0 ? -dyw : dyw;
      const smax = st.bt[k] ? 46 : 30;
      const wmax = st.bt[k] ? 255 : 200;
      const sx0 = cx - dir * (len >> 1);
      if (adw <= 1) {
        for (let s = 0; s < smax; s++) {
          const x = sx0 - dir * s;
          if (x < 0 || x >= W) continue;
          const v = (wmax * (smax - s) / smax) | 0;
          if (!wany) { wk.fill(0); wany = true; }
          if (v > wk[x]) wk[x] = v;
        }
      } else {
        const s = (adw * 213) >> 6;
        if (s < smax) {
          const xa = sx0 - dir * s, hw = 2 + (s >> 3);
          const amp2 = (wmax * (smax - s) / smax) | 0;
          for (let x = xa - hw; x <= xa + hw; x++) {
            if (x < 0 || x >= W) continue;
            const v = (amp2 * (hw + 1 - (x > xa ? x - xa : xa - x)) / (hw + 1)) | 0;
            if (!wany) { wk.fill(0); wany = true; }
            if (v > wk[x]) wk[x] = v;
          }
        }
      }
    }
    // the glint gate is sampled every 4 LEDs and the sideways shake every 2, and laid between linearly
    const gvs = st.gvs, exs = st.exs;
    for (let h = 0; h <= W >> 2; h++) {
      const x = h * 4;
      gvs[h] = (SIN[(pa + XA[x]) & 4095] + SIN[(pb + XB[x]) & 4095] + SIN[(pc + XC[x]) & 4095]) >> 6;
    }
    for (let h = 0; h <= W >> 1; h++) {
      const x = h * 2;
      exs[h] = ((SIN[(pq + XQ[x]) & 4095] + SIN[(pr + XR[x]) & 4095]) * ad) >> 15;
    }
    for (let x = 0; x < W; x++) {
      const g0 = gvs[x >> 2], g1 = gvs[(x >> 2) + 1];
      const v = g0 + (((g1 - g0) * (x & 3)) >> 2);
      const gs = clampi(((v - thr) * 3) >> 1, 0, 255);
      const wv = wany ? wk[x] : 0;
      let g = gf + ((gs * fd) >> 8);
      let dx = (x & 1) ? (exs[x >> 1] + exs[(x >> 1) + 1]) >> 1 : exs[x >> 1];
      if (wv) {
        g = g + ((wv * 3) >> 2);
        if (g > 300) g = 300;
        dx += (SIN[(pq * 3 + XQ[x] * 2) & 4095] * wv) >> 12;
      }
      let xs = (x << 8) + dx;
      if (xs < 0) xs = 0;
      if (xs > (W - 1) * 256 - 1) xs = (W - 1) * 256 - 1;
      const i0 = xs >> 8, f = xs & 255;
      const q0 = o + i0 * 3, q1 = q0 + 3;
      // the dark bank mirrored too, over the mirrored sky
      const k0 = m >= 0 && m >= top[i0] ? 1 : 0, k1 = m >= 0 && m >= top[i0 + 1] ? 1 : 0;
      const sk = k0 * (256 - f) + k1 * f; // 0..256 of the bank
      const bk = (256 - sk) * 150 >> 8; // the sky shows through at 0.6, less where the bank stands
      let r = (((S[q0] + (((S[q1] - S[q0]) * f) >> 8)) * g) >> 8);
      let gg = (((S[q0 + 1] + (((S[q1 + 1] - S[q0 + 1]) * f) >> 8)) * g) >> 8);
      let b = (((S[q0 + 2] + (((S[q1 + 2] - S[q0 + 2]) * f) >> 8)) * g) >> 8);
      r = TONE[r > 4095 ? 4095 : r] + ((sr * bk) >> 8) + ((wv * 84) >> 8);
      gg = TONE[gg > 4095 ? 4095 : gg] + ((sg * bk) >> 8) + ((wv * 92) >> 8);
      b = TONE[b > 4095 ? 4095 : b] + ((sb * bk) >> 8) + ((wv * 112) >> 8);
      if (r < 20 && gg < 20 && b < 20) continue;
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }

  // ---- the vessels themselves
  for (let q = 0; q < st.nd; q += 4) {
    for (let y = st.dk[q + 2]; y <= st.dk[q + 3]; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = st.dk[q]; x <= st.dk[q + 1]; x++) {
        if (x < 0 || x >= W) continue;
        display.setPixel(x, y, 0, 0, 0);
      }
    }
  }
  for (let j = 0; j < st.nj; j++) {
    const x = st.jx[j], y = st.jy[j];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    display.setPixel(x, y, st.jc[j * 3], st.jc[j * 3 + 1], st.jc[j * 3 + 2]);
  }
}
