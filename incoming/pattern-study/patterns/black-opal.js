// ===== Patternflow pattern =====
// Title:   Black Opal
// Family:  opal
// Idea:    A polished black opal cabochon the size of the whole panel, tilted slowly in lamplight, so that patches of lattice flash one after another through red, green and blue as the highlight crosses them.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: play of colour in precious opal, Bragg diffraction from ordered silica spheres (J. V. Sanders, 1964; P. J. Darragh, A. J. Gaskin and J. V. Sanders, 1976); the picture original, pattern round 360
// Round:   362
// ===============================
// @matrix 64x128
// @knobs Cells=-1..1, Roll=0..4, Dome=-1..1, Body=-1..1
//
// Knob 1: Cells. How the stone is broken into patches. At the bottom they are pinpoints; in the middle they are
//   angular harlequin patches; turned up they stretch into long ribbons.
// Knob 2: Roll. How the stone is turned in the light. At the bottom it is nearly still and one patch holds its colour;
//   turned up it is rocked through wide arcs and the flash runs across it.
// Knob 3: Dome. How much the stone bulges. At the bottom it is nearly flat and a whole region flashes at once; turned
//   up the dome is steep and only a small spot is lit.
// Knob 4: Body. The stone's body colour. At the bottom it is black and the colours are deep; turned up the body turns
//   milky and the colours go pale.

const W = 64;
const H = 128;
const GI = 20; // cells across and down the table; the finest mosaic needs 16 by 29
const GJ = 36;
const NC = GI * GJ;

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

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// the spectrum a lattice shows as it turns, 0 violet to 255 deep red
const SK = [
  [0, 70, 0, 130],
  [30, 100, 30, 255],
  [60, 0, 70, 255],
  [90, 0, 210, 255],
  [115, 0, 255, 130],
  [135, 50, 255, 0],
  [160, 235, 255, 0],
  [185, 255, 150, 0],
  [215, 255, 30, 0],
  [255, 150, 0, 20],
];
const PAL = new Uint8Array(256 * 3);
for (let s = 0; s < SK.length - 1; s++) {
  const a = SK[s], b = SK[s + 1];
  for (let i = a[0]; i <= b[0]; i++) {
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    PAL[i * 3] = a[1] + (((b[1] - a[1]) * f) >> 8);
    PAL[i * 3 + 1] = a[2] + (((b[2] - a[2]) * f) >> 8);
    PAL[i * 3 + 2] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
}

// how bright a patch is by its distance from the flash, squared; a bump that is zero past 255
const BUMP = new Uint8Array(256);
for (let i = 0; i < 256; i++) BUMP[i] = ((256 - i) * (256 - i) * 255) >> 16;

// how much of a patch's light survives at 1/8 LED from the seam
const SEAM = new Uint16Array(16);
for (let i = 0; i < 16; i++) {
  const t = i > 8 ? 8 : i; // a smoothstep over the first LED
  SEAM[i] = 30 + ((((t * t * (24 - 2 * t)) >> 1) * 226) >> 8);
}

// the colour a patch is made of, by its number: more green and blue than red
const LAMT = new Uint8Array(256);
for (let i = 0; i < 256; i++) LAMT[i] = 40 + ((i * i) >> 9) + ((i * 51) >> 8);

// where each size of mosaic stops, Q8 LEDs, at the knob's quarters
const CWK = [1280, 1920, 2816, 3328, 2304];
const CHK = [1280, 1920, 2816, 6144, 12800];
const RXK = [1232, 800, 560];

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    T: 0, // microseconds, wraps
    ph: new Uint32Array([0x20000000, 0x50000000, 0x08000000, 0x70000000, 0x30000000, 0x68000000, 0x40000000, 0x10000000]),
    seed: 0,
    // the lattice of each cell, from its hash
    JX: new Uint8Array(NC), JY: new Uint8Array(NC), D0X: new Uint8Array(NC), D0Y: new Uint8Array(NC),
    GXA: new Int8Array(NC), GYA: new Int8Array(NC), LAM: new Uint8Array(NC),
    RA: new Uint8Array(NC), RB: new Uint8Array(NC), PA: new Uint8Array(NC), PB: new Uint8Array(NC),
    // and where each has got to this frame
    SX: new Int16Array(NC), SY: new Int16Array(NC), DX: new Int16Array(NC), DY: new Int16Array(NC),
    DV2: new Int32Array(3 * GI),
    XQ: new Int32Array(W),
    OWN: new Uint16Array(W * H), // which patch a LED belongs to, and how far it is from the seam, refreshed a band at a time
    E8: new Uint8Array(W * H),
    CG: new Int8Array(NC), // how far its colour runs across a patch, whichever way the dome and the strain tilt it
    BSC: new Uint8Array(NC), LTC: new Uint8Array(NC), // each patch's body shade and its colour's place in the spectrum
    gk: -1, gd: -2, fc: 0,
    PW: new Uint8Array(256 * 3), // the spectrum, paler as the body goes milky
    wm: -1,
    invW: 5000, invH: 5000, cwm: 2816, ni: 8, nj: 14,
    kxq: 82, kyq: 41,
    hx: 0, hy: 0, hsx: 0, hsy: 0, fq: 128, bam: 72,
    evt: 40000000, evk: 0, eve: -1, evx: 0, evy: 0,
    bR: 4, bG: 5, bB: 12, sgl: 100,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.seed = rnd32();
  for (let c = 0; c < NC; c++) {
    const h1 = hsh(c * 2 + 1, st.seed), h2 = hsh(c * 2 + 2, st.seed ^ 0x5bd1e995), h3 = hsh(c * 2 + 3, st.seed ^ 0x2545f491);
    st.JX[c] = h1 & 255;
    st.JY[c] = (h1 >>> 8) & 255;
    st.D0X[c] = (h1 >>> 16) & 255;
    st.D0Y[c] = (h1 >>> 24) & 255;
    st.GXA[c] = (h2 & 255) - 128;
    st.GYA[c] = ((h2 >>> 8) & 255) - 128;
    st.LAM[c] = (h2 >>> 16) & 255;
    st.BSC[c] = 160 + (st.LAM[c] >> 2);
    st.LTC[c] = LAMT[st.LAM[c]];
    const cv = h2 >>> 24, cm = 40 + (((cv & 127) * 64) >> 7);
    st.CG[c] = (cv & 128) ? -cm : cm;
    st.RA[c] = 60 + (h3 % 100);
    st.RB[c] = 55 + ((h3 >>> 8) % 100);
    st.PA[c] = (h3 >>> 16) & 255;
    st.PB[c] = (h3 >>> 24) & 255;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const kq1 = Math.floor((v0 + 1) * 128 + 0.5);
  const rq = Math.floor(v1 * 64 + 0.5);
  const kq3 = Math.floor((v2 + 1) * 128 + 0.5);
  const kq4 = Math.floor((v3 + 1) * 128 + 0.5);

  // the mosaic
  {
    const s = kq1 >> 6, f = kq1 & 63; // segment 0..4, 64 steps each
    const s1 = s > 3 ? 4 : s + 1;
    const f6 = s > 3 ? 0 : f;
    const cwq = CWK[s] + (((CWK[s1] - CWK[s]) * f6) >> 6);
    const chq = CHK[s] + (((CHK[s1] - CHK[s]) * f6) >> 6);
    st.invW = Math.floor(16777216 / cwq);
    st.invH = Math.floor(16777216 / chq);
    st.cwm = cwq < chq ? cwq : chq;
    st.ni = Math.min(GI - 2, Math.floor((W * 256) / cwq) + 2);
    st.nj = Math.min(GJ - 2, Math.floor((H * 256) / chq) + 2);
    st.gk = st.invW * 16384 + st.invH;
  }
  // the dome
  {
    const s = kq3 >> 7, f = kq3 & 127;
    const s1 = s > 1 ? 2 : s + 1;
    const f7 = s > 1 ? 0 : f;
    const rxq = RXK[s] + (((RXK[s1] - RXK[s]) * f7) >> 7);
    st.kxq = Math.floor(65536 / rxq);
    st.kyq = st.kxq >> 1;
  }
  st.bam = (kq4 * kq4 * kq4) >> 16;
  const wm = st.bam >> 1;
  if (wm !== st.wm) {
    st.wm = wm;
    for (let i = 0; i < 768; i++) st.PW[i] = ((PAL[i] * (256 - wm)) >> 8) + ((255 * wm) >> 8);
  }
  st.fq = 110 + (st.bam >> 1);
  st.bR = 3 + ((st.bam * 107) >> 8);
  st.bG = 4 + ((st.bam * 108) >> 8);
  st.bB = 10 + ((st.bam * 120) >> 8);
  st.sgl = 255 - (st.bam >> 1);

  // the stone turns
  const spd = 30 + ((rq * 147) >> 7) + ((rq * rq * 5) >> 10);
  const amp = 150 + ((rq * 106) >> 8);
  const us = Math.round(dt * 1e6);
  st.T = (st.T + us) >>> 0;
  const ue = (us * spd) >> 8;
  const add = (a, k) => (a + Math.imul(ue, k)) >>> 0;
  st.ph[0] = add(st.ph[0], 81);
  st.ph[1] = add(st.ph[1], 137);
  st.ph[2] = add(st.ph[2], 240);
  st.ph[3] = add(st.ph[3], 60);
  st.ph[4] = add(st.ph[4], 116);
  st.ph[5] = add(st.ph[5], 328);
  st.ph[6] = add(st.ph[6], 105);
  st.ph[7] = add(st.ph[7], 70);
  const sn = (i) => SIN[st.ph[i] >>> 20];
  const hxr = (90 * sn(0) + 60 * sn(1) + 25 * sn(2)) >> 12; // positions run in quarters of a unit, so the sum of a few slow terms steps a quarter at a time
  const hyr = (140 * sn(3) + 60 * sn(4) + 20 * sn(5)) >> 12;
  st.hx = (hxr * amp) >> 8;
  st.hy = (hyr * amp) >> 8;
  // the glint the polish throws, on a path of its own
  st.hsx = (150 * sn(6)) >> 12;
  st.hsy = (190 * sn(7)) >> 12;

  // now and then the stone is rocked and the flash runs across it
  st.evt -= ue;
  if (st.eve < 0 && st.evt <= 0) {
    st.evk++;
    const hh = hsh(st.evk, st.seed ^ 0x1b873593);
    const a = hh & 4095;
    st.evx = (SIN[(a + 1024) & 4095] * 190) >> 12;
    st.evy = (SIN[a] * 190) >> 12;
    st.eve = 0;
    st.evt = 45000000 + Math.floor(((hh >>> 8) * 70000000) / 16777216);
  }
  let evb = 0;
  if (st.eve >= 0) {
    st.eve += us;
    if (st.eve >= 4500000) st.eve = -1;
    else evb = SIN[Math.floor((st.eve * 2048) / 4500000)];
  }
  st.hx += (st.evx * evb) >> 14;
  st.hy += (st.evy * evb) >> 14;
  st.fq += (evb * 50) >> 14;
  st.fc++;
  st.init = true;
}

// ---------------------------------------------------------------- draw
export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const { SX, SY, DX, DY, JX, JY, D0X, D0Y, GXA, GYA, LAM, RA, RB, PA, PB } = st;
  const invW = st.invW, invH = st.invH, kxq = st.kxq, kyq = st.kyq, hx = st.hx, hy = st.hy;
  const T = st.T | 0;
  const fq = st.fq, bam = st.bam, cwm = st.cwm;
  const DV2 = st.DV2, PW = st.PW, OWN = st.OWN, E8 = st.E8, BSC = st.BSC, LTC = st.LTC, CG = st.CG, XQ = st.XQ;
  const bR = st.bR, bG = st.bG, bB = st.bB, hsx = st.hsx, hsy = st.hsy, sgl = st.sgl;
  const ni = st.ni, nj = st.nj;

  // where every patch's seed and lattice are this frame
  for (let cj = 0; cj <= nj; cj++) {
    for (let ci = 0; ci <= ni; ci++) {
      const c = cj * GI + ci;
      const ra = RA[c], rb = RB[c], pa = PA[c] << 24, pb = PB[c] << 24;
      const sa = SIN[(Math.imul(T, ra) + pa) >>> 20], sb = SIN[(Math.imul(T, rb) + pb) >>> 20];
      const da = SIN[(Math.imul(T, rb + 37) + pb + 0x55000000) >>> 20], db = SIN[(Math.imul(T, ra + 53) + pa + 0x2a000000) >>> 20];
      SX[c] = ((ci - 1) << 8) + 40 + ((JX[c] * 176) >> 8) + ((sa * 18) >> 14);
      SY[c] = ((cj - 1) << 8) + 40 + ((JY[c] * 176) >> 8) + ((sb * 18) >> 14);
      DX[c] = (((D0X[c] - 128) * 282) >> 6) + ((da * 82) >> 12);
      DY[c] = (((D0Y[c] - 128) * 282) >> 6) + ((db * 82) >> 12);
    }
  }

  // which patch each LED belongs to: all of them when the mosaic has changed, else two rows a frame.
  // The seeds drift a few units a second, a LED is twenty units wide, so a row can wait a whole turn of sixty-four frames
  const full = st.gk !== st.gd;
  st.gd = st.gk;
  const ya = full ? 0 : (st.fc & 63) * 2;
  const yb = full ? H : ya + 2;
  for (let y = ya; y < yb; y++) {
    const V = (y * invH) >> 8;
    const cj = V >> 8;
    // the seeds above, level with and below this row are each a fixed distance from it
    for (let dj = 0; dj < 3; dj++) {
      const row = (cj + dj) * GI;
      for (let ci = 0; ci <= ni; ci++) {
        const dv = V - SY[row + ci];
        DV2[dj * GI + ci] = dv * dv;
      }
    }
    for (let x = 0; x < W; x++) {
      const U = (x * invW) >> 8;
      const ci = U >> 8;
      let d1 = 1 << 30, d2 = 1 << 30, c1 = 0;
      for (let dj = 0; dj < 3; dj++) {
        const row = (cj + dj) * GI + ci;
        const rv = dj * GI + ci;
        for (let di = 0; di < 3; di++) {
          const du = U - SX[row + di];
          const d = du * du + DV2[rv + di];
          if (d < d1) { d2 = d1; d1 = d; c1 = row + di; } else if (d < d2) d2 = d;
        }
      }
      const e8 = ((((d2 - d1) >> 9) * cwm) >> 13);
      OWN[y * W + x] = c1;
      E8[y * W + x] = e8 > 15 ? 15 : e8;
    }
  }

  for (let x = 0; x < W; x++) XQ[x] = (((x - 32) * kxq) >> 2) - hx;
  for (let y = 0; y < H; y++) {
    const V = (y * invH) >> 8;
    const Nyr = ((y - 64) * kyq) >> 2;
    const Ny = Nyr - hy;
    const sy = Nyr - hsy;
    const sy4 = 4 * sy * sy;
    const yo = y * W;
    // along a row the same patch holds for a dozen LEDs, and all that is about the patch is read once
    let cl = -1, sx0 = 0, dxr = 0, gxa = 0, cg = 0, ey = 0, ey2 = 0, ep = 0, ltc = 0, br = 0, bg = 0, bb = 0;
    for (let x = 0; x < W; x++) {
      const U = (x * invW) >> 8;
      const c1 = OWN[yo + x];
      if (c1 !== cl) {
        cl = c1;
        sx0 = SX[c1];
        dxr = DX[c1];
        gxa = GXA[c1];
        ey = Ny + DY[c1] + ((GYA[c1] * (V - SY[c1])) >> 6);
        ey2 = ey * ey;
        ep = ey * 154;
        ltc = LTC[c1];
        cg = CG[c1];
        // the body itself, each patch a little different
        const bs = BSC[c1];
        br = (bR * bs) >> 8; bg = (bG * bs) >> 8; bb = (bB * bs) >> 8;
      }
      const ex = XQ[x] + dxr + ((gxa * (U - sx0)) >> 6);
      const m = ex * ex + ey2;
      let r = br, g = bg, b = bb;
      if (m < 262144) {
        // and glowing round the flash
        const bw = (BUMP[m >> 10] * bam) >> 8;
        r += (bw * 70) >> 8; g += (bw * 90) >> 8; b += (bw * 130) >> 8;
      }
      if (m < 611200) {
        const idx = (m * fq) >> 18;
        if (idx < 256) {
          const I = (BUMP[idx] * SEAM[E8[yo + x]]) >> 8;
          let li = ltc - ((((ex * 205 + ep) * 300) >> 18)) + ((cg * (U - sx0)) >> 8);
          li = li < 0 ? 0 : li > 255 ? 255 : li;
          r += (PW[li * 3] * I) >> 8; g += (PW[li * 3 + 1] * I) >> 8; b += (PW[li * 3 + 2] * I) >> 8;
        }
      }
      // and the polish's glint, over everything
      if (sy4 < 16384) {
        const sx = XQ[x] + hx - hsx;
        const ms = (sx * sx + sy4) >> 6;
        if (ms < 256) {
          const gb = BUMP[ms];
          const gl = (((gb * gb) >> 8) * sgl) >> 8;
          r += (gl * 255) >> 8; g += (gl * 244) >> 8; b += (gl * 228) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
