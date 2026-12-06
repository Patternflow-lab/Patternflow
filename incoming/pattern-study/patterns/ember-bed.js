// ===== Patternflow pattern =====
// Title:   Ember Bed
// Family:  embers
// Idea:    A bed of charcoal seen from above and a little aside, black lumps of every size held apart by cracks that glow from deep red to white, where gusts of draught sweep across so the cracks flare at the front and fade slowly behind, ash greys the cooler lumps, and now and then one lump breaks open white-hot and throws sparks up into the smoke.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 370; one temperature per lump with its own slow clocks, Voronoi cracks baked in the tilted plane of the bed, a black-body ramp built in integers
// Round:   370
// ===============================
// @matrix 64x128
// @knobs Craze=-1..1, Draft=0..4, Crust=-1..1, Core=-1..1
//
// Knob 1: Craze. How finely the lumps have checked. At -1 only the big cracks between lumps glow; at 0, the opening, a second net of hair cracks runs through the lumps that are hot; at 1 every lump is crazed like alligator skin and the whole bed glows in small plates.
// Knob 2: Draft. How much air moves over the bed. At 0 the bed sits in still air, sinks a little and goes grey under its ash; at 2, the opening, a slow swell crosses the bed and a gust follows every twelve seconds or so; at 4 the bed is fed and glows, the ash is blown thin, and a gust crosses every five to eight seconds.
// Knob 3: Crust. How much ash lies on the lumps. At -1 the bed is bare and every lump shows its heat; at 0, the opening, the cooler lumps are half under grey ash; at 1 the bed is buried and only the cracks and the hottest lumps show red.
// Knob 4: Core. Where the heat sits. At -1 the middle has burned out and a ring of lumps round it is still alight; at 0.06, the opening, the bed burns about evenly with a warm middle; at 1 the middle is a hot heap and the lumps toward the edge are cold and grey.
//
// The bed. The panel looks down on a heap of charcoal tilted away from the viewer, the near lumps up to about twenty LEDs across and the far ones four or five. About eighty lumps are cut in the plane of the bed by one 32-bit draw, a Voronoi net in integers, and how much every LED glows from its nearest crack is stored once, so the cracks keep their width in LEDs and thin out in the distance. A second, finer net checks the lumps, and a smooth noise wobbles the edges and blotches the tops.
//
// The heat. Each lump has a temperature that rises quickly and falls slowly, a resting heat of its own, two slow clocks of its own between 13 and 91 seconds that nudge it, and a flicker of about a second. A black-body ramp turns the temperature into a colour, deep red through orange and yellow to white, and the heat shows in the cracks first, then as patches on the lump's top. Ash comes back on a lump that stays cool and is blown off by a gust.
//
// The draught. One or two gusts at a time cross the bed along one of eight directions. A gust has a sharp front and a long tail; it lights the cracks at once and warms every lump it passes, so a bright band runs over the bed and leaves an afterglow that fades over a few seconds.
//
// The rare things. Every half minute or so one big lump collapses: it goes white-hot, its whole top glows, the lumps around it warm up, and it throws a handful of sparks that rise, slow, and cool through yellow and orange to red. Smaller sparks pop from hot lumps between the collapses. Above the bed a smoke of two noises rises and is lit from below by the heat of the far rows.
//
// The device twin, ember-bed.h, draws the same frames: every clock is a 32-bit integer in microseconds, the lumps step in fixed 20 ms steps in integers, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const YB = 30; // the first row of the bed; above it is smoke
const HZ = -24; // the row the bed's plane runs off to
const STEP_US = 20000;
const NU = 12;
const NV = 14;
const NID = NU * NV; // lump ids: a cell of the lump net each, with one cell of border
const NU2 = 22;
const NV2 = 27;
const NSP = 24; // sparks
const GN = 1024; // gust profile, 64 LEDs behind the front in sixteenths

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

const ISX = new Int32Array(H); // bed units per LED across, Q12
const QR = new Int32Array(H); // foreshortening down the panel, Q8
const VR = new Int32Array(H); // how far down the bed the row is, bed units Q12
let SEED = 0;
const MAP = new Uint32Array(W * H); // per LED: lump id, the lump crack's glow, the check crack's glow, noise
const CNT = new Int32Array(NID), CSX = new Int32Array(NID), CSY = new Int32Array(NID);
const CX = new Int32Array(NID), CY = new Int32Array(NID); // lump centre, LEDs
const BASE = new Int32Array(NID), RA = new Int32Array(NID), RB = new Int32Array(NID);
const PA = new Uint32Array(NID), PB = new Uint32Array(NID), FQ = new Int32Array(NID), FPH = new Uint32Array(NID);
const CZC = new Int32Array(NID), FALLC = new Int32Array(NID), FAC = new Int32Array(NID);
const TC = new Int32Array(NID); // temperature, Q8 of 0..255
const AC = new Int32Array(NID); // ash, Q8 of 0..255
const WID = new Int32Array(NID); // how far a collapse has opened the cracks, 0..255
const HF = new Int32Array(NID); // the heap's share of this lump this frame, Q8
const TF = new Int32Array(NID), CWB = new Int32Array(NID), CZE = new Int32Array(NID); // this frame, per lump
const TG = new Int32Array(NID), FT = new Int32Array(NID), AB = new Int32Array(NID), LUMC = new Int32Array(NID);
const NBA = new Int32Array(NID), NBN = new Int32Array(NID);
const NBL = new Uint8Array(NID * 10); // the lumps each lump touches
const CAND = new Uint8Array(NID);
const SEAM1 = new Uint8Array(256), SEAM2 = new Uint8Array(256);
const CMT = new Uint8Array(256), SPT = new Uint8Array(256); // by the LED's noise: how far the cracks show, how hard the skin glows
const PRR = new Uint8Array(256), PRG = new Uint8Array(256), PRB = new Uint8Array(256); // black-body ramp
const SPR = new Uint8Array(256), SPG = new Uint8Array(256), SPB = new Uint8Array(256); // sparks by brightness
const CWR = new Int32Array(H), CWR2 = new Int32Array(H), FF = new Int32Array(H), HFALL = new Int32Array(H);
const HZR = new Uint8Array(H); // the mist the far rows sit in
const GPROF = new Uint8Array(GN);
const NZ = new Uint8Array(1024); // smoke noise tile, 32 by 32
const DIRX = [256, 181, 0, -181, -256, -181, 0, 181];
const DIRY = [0, 181, 256, 181, 0, -181, -256, -181];
const GA = [0, 0], GD = [0, 0], GP0 = [0, 0], GV = [0, 0], GAMP = [0, 0];
const GCX = [new Int32Array(W), new Int32Array(W)];
const GRY = [new Int32Array(H), new Int32Array(H)];
const CH = new Int32Array(W), CACC = new Int32Array(W), CT = new Int32Array(W);

// sparks
const SPX = new Int32Array(NSP), SPY = new Int32Array(NSP), SVX = new Int32Array(NSP), SVY = new Int32Array(NSP);
const SPL = new Int32Array(NSP), SPL0 = new Int32Array(NSP), SPB0 = new Int32Array(NSP);

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash2(a, b) {
  let h = (Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// the site of a cell of the lump net and of the finer net, in Q12 bed units
const s1u = (iu, iv) => (iu - 6) * 4096 + 200 + (hash2(SEED ^ 0x1234, iu * NV + iv) % 3700);
const s1v = (iu, iv) => (iv - 1) * 4096 + 200 + (hash2(SEED ^ 0x5678, iu * NV + iv) % 3700);
const s2u = (iu, iv) => (iu - 11) * 2048 + 110 + (hash2(SEED ^ 0x2345, iu * NV2 + iv) % 1830);
const s2v = (iu, iv) => (iv - 1) * 2048 + 110 + (hash2(SEED ^ 0x6789, iu * NV2 + iv) % 1830);

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// smooth value noise on a lattice of 2^sh in Q12 bed units, 0..255
function vnoise(pu, pv, sh, salt) {
  const ix = pu >> sh, iy = pv >> sh;
  const m = (1 << sh) - 1;
  let fx = ((pu & m) << 8) >> sh, fy = ((pv & m) << 8) >> sh;
  fx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  fy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const a = hash2(ix + salt, iy) & 255, b = hash2(ix + 1 + salt, iy) & 255;
  const c = hash2(ix + salt, iy + 1) & 255, d = hash2(ix + 1 + salt, iy + 1) & 255;
  const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

let tr = 0, tg = 0, tb = 0;
function stopAt(stops, i) {
  let s = 0;
  while (s < stops.length - 2 && i > stops[s + 1][0]) s++;
  const a = stops[s], b = stops[s + 1];
  const span = b[0] - a[0];
  const t = span > 0 ? (((i - a[0]) * 256) / span) | 0 : 0;
  tr = a[1] + (((b[1] - a[1]) * t) >> 8);
  tg = a[2] + (((b[2] - a[2]) * t) >> 8);
  tb = a[3] + (((b[3] - a[3]) * t) >> 8);
}

// the black-body ramp: index is how hot, 0 cold to 255 white
const HEAT = [
  [0, 0, 0, 0], [22, 26, 2, 0], [52, 84, 6, 0], [88, 170, 18, 0], [124, 232, 52, 2],
  [160, 255, 104, 6], [194, 255, 156, 26], [224, 255, 206, 84], [244, 255, 234, 172], [255, 255, 250, 228],
];
const SPARK = [
  [0, 0, 0, 0], [40, 100, 10, 0], [96, 214, 44, 2], [156, 255, 106, 8], [214, 255, 176, 52], [255, 255, 238, 176],
];

function build(seed) {
  let vacc = 0;
  for (let y = 0; y < H; y++) {
    const d = y - HZ;
    ISX[y] = Math.floor(30720 / d);
    if (y >= YB) {
      const q = 140 + Math.floor(((d - 54) * 105) / 97);
      QR[y] = q > 255 ? 255 : q;
      const dv = Math.floor((ISX[y] * 256) / QR[y]);
      VR[y] = vacc + (dv >> 1);
      vacc += dv;
    }
    const t = y < YB ? 0 : y - YB;
    CWR[y] = 256 - Math.floor((t * 100) / 97);
    CWR2[y] = 256 - Math.floor((t * 60) / 97);
  }
  SEED = seed;
  // smoke noise tile, wrapping
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const f = (px, py, s) => {
        const ix = px >> s, iy = py >> s;
        const m = (1 << s) - 1;
        let fx = ((px & m) << 8) >> s, fy = ((py & m) << 8) >> s;
        fx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
        fy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
        const w = 32 >> s;
        const v = (jx, jy) => hash2(seed ^ 0xa5a5, (jx % w) * 64 + (jy % w)) & 255;
        const t0 = v(ix, iy) + (((v(ix + 1, iy) - v(ix, iy)) * fx) >> 8);
        const t1 = v(ix, iy + 1) + (((v(ix + 1, iy + 1) - v(ix, iy + 1)) * fx) >> 8);
        return t0 + (((t1 - t0) * fy) >> 8);
      };
      NZ[y * 32 + x] = (f(x, y, 3) * 3 + f(x, y, 2)) >> 2;
    }
  // tables
  let a1 = 158, b1 = 97, a2 = 150, b2 = 105;
  for (let i = 0; i < 256; i++) {
    if (i < 6) {
      SEAM1[i] = 255;
      SEAM2[i] = 255;
    } else {
      SEAM1[i] = a1 + b1 > 255 ? 255 : a1 + b1;
      a1 = (a1 * 200) >> 8;
      b1 = (b1 * 235) >> 8;
      SEAM2[i] = a2 + b2 > 255 ? 255 : a2 + b2;
      a2 = (a2 * 185) >> 8;
      b2 = (b2 * 218) >> 8;
    }
  }
  for (let i = 0; i < 256; i++) {
    const cm = (i - 90) * 4;
    CMT[i] = cm < 40 ? 40 : cm > 255 ? 255 : cm;
    SPT[i] = (i * 3 + 255) >> 2;
  }
  CNT.fill(0);
  CSX.fill(0);
  CSY.fill(0);
  const dd = new Int32Array(9);
  for (let y = YB; y < H; y++) {
    const q = QR[y], isx = ISX[y], pv = VR[y];
    for (let x = 0; x < W; x++) {
      const pu = ((2 * x - 63) * isx) >> 1;
      // lump net, cell 4096
      let cu = (pu >> 12) + 6, cv = (pv >> 12) + 1;
      let best = 0, bd = 0x7fffffff, n = 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++, n++) {
          const du = pu - s1u(cu + di, cv + dj), dv = ((pv - s1v(cu + di, cv + dj)) * q) >> 8;
          const d2 = du * du + dv * dv;
          dd[n] = d2;
          if (d2 < bd) {
            bd = d2;
            best = n;
          }
        }
      const ia = cu + ((best / 3) | 0) - 1, ja = cv + (best % 3) - 1;
      const a = ia * NV + ja;
      const au0 = s1u(ia, ja), av0 = s1v(ia, ja);
      let dm = 255 * 16;
      n = 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++, n++) {
          if (n === best) continue;
          const au = au0 - s1u(cu + di, cv + dj), av = ((av0 - s1v(cu + di, cv + dj)) * q) >> 8;
          const dab = isqrt(au * au + av * av);
          if (dab <= 0) continue;
          const ds = Math.floor((dd[n] - bd) / (2 * dab));
          const e = Math.floor((ds * 16) / isx);
          if (e < dm) dm = e;
        }
      // check net, cell 2048
      cu = (pu >> 11) + 11;
      cv = (pv >> 11) + 1;
      best = 0;
      bd = 0x7fffffff;
      n = 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++, n++) {
          const du = pu - s2u(cu + di, cv + dj), dv = ((pv - s2v(cu + di, cv + dj)) * q) >> 8;
          const d2 = du * du + dv * dv;
          dd[n] = d2;
          if (d2 < bd) {
            bd = d2;
            best = n;
          }
        }
      const ib = cu + ((best / 3) | 0) - 1, jb = cv + (best % 3) - 1;
      const au1 = s2u(ib, jb), av1 = s2v(ib, jb);
      let dk = 255 * 16;
      n = 0;
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++, n++) {
          if (n === best) continue;
          const au = au1 - s2u(cu + di, cv + dj), av = ((av1 - s2v(cu + di, cv + dj)) * q) >> 8;
          const dab = isqrt(au * au + av * av);
          if (dab <= 0) continue;
          const ds = Math.floor((dd[n] - bd) / (2 * dab));
          const e = Math.floor((ds * 16) / isx);
          if (e < dk) dk = e;
        }
      const n1 = vnoise(pu, pv, 10, 1000), n2 = vnoise(pu, pv, 9, 5000);
      let d1 = dm + (((n1 - 128) * 14) >> 7);
      d1 = d1 < 0 ? 0 : d1 > 255 ? 255 : d1;
      let d2 = dk + (((n2 - 128) * 8) >> 7);
      d2 = d2 < 0 ? 0 : d2 > 255 ? 255 : d2;
      let tx = ((n1 * 3 + n2) >> 2) + ((NZ[((x * 5 + 7) & 31) | (((y * 5) & 31) << 5)] - 128) >> 3);
      tx = tx < 0 ? 0 : tx > 255 ? 255 : tx;
      const s1 = (SEAM1[(d1 * CWR[y]) >> 8] * CMT[tx]) >> 8, s2 = SEAM2[(d2 * CWR2[y]) >> 8];
      MAP[y * W + x] = (a | (s1 << 8) | (s2 << 16) | (tx << 24)) >>> 0;
      CNT[a]++;
      CSX[a] += x;
      CSY[a] += y;
    }
  }
  // the lumps each lump touches, for the light they throw on one another
  NBN.fill(0);
  for (let y = YB; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = MAP[y * W + x] & 255;
      for (let k = 0; k < 2; k++) {
        const nx = x + (k ? 0 : 1), ny = y + (k ? 1 : 0);
        if (nx >= W || ny >= H) continue;
        const b = MAP[ny * W + nx] & 255;
        if (a === b) continue;
        for (let w = 0; w < 2; w++) {
          const u = w ? b : a, v = w ? a : b;
          let f = 0;
          for (let j = 0; j < NBN[u]; j++) if (NBL[u * 10 + j] === v) f = 1;
          if (!f && NBN[u] < 10) NBL[u * 10 + NBN[u]++] = v;
        }
      }
    }
  for (let c = 0; c < NID; c++) {
    CX[c] = CNT[c] ? Math.floor(CSX[c] / CNT[c]) : 32;
    CY[c] = CNT[c] ? Math.floor(CSY[c] / CNT[c]) : 80;
    CAND[c] = CNT[c] >= 60 && CY[c] >= 56 ? 1 : 0;
    const h = hash2(seed ^ 0x9abc, c);
    BASE[c] = (h & 7) < 2 ? 165 + ((h >>> 4) % 75) : 60 + ((h >>> 4) % 95);
    FAC[c] = 150 + ((h >>> 12) % 106);
    RA[c] = 47 + (hash2(seed ^ 0x1111, c) % 165);
    RB[c] = 97 + (hash2(seed ^ 0x2222, c) % 234);
    PA[c] = hash2(seed ^ 0x3333, c);
    PB[c] = hash2(seed ^ 0x4444, c);
    FQ[c] = 2400 + (hash2(seed ^ 0x5555, c) % 7000);
    FPH[c] = hash2(seed ^ 0x6666, c);
    CZC[c] = 120 + (hash2(seed ^ 0x7777, c) % 136);
    FALLC[c] = 3 + (hash2(seed ^ 0x8888, c) % 5);
  }
  for (let i = 0; i < 256; i++) {
    stopAt(HEAT, i);
    // under 14 of 255 the panel is dark, so the ramp starts at black and the frame skips the write
    if (tr < 14 && tg < 14 && tb < 14) tr = tg = tb = 0;
    PRR[i] = tr;
    PRG[i] = tg;
    PRB[i] = tb;
    stopAt(SPARK, i);
    SPR[i] = tr;
    SPG[i] = tg;
    SPB[i] = tb;
  }
  for (let y = 0; y < H; y++) {
    const f = y < YB ? 90 : y < 70 ? 90 + Math.floor(((y - YB) * 150) / 40) : 240 + Math.floor(((y - 70) * 16) / 57);
    FF[y] = f > 256 ? 256 : f;
    let hf = 255;
    for (let k = 0; k < YB - 1 - y; k++) hf = (hf * 228) >> 8;
    HFALL[y] = y < YB && hf >= 24 ? hf : 0;
    HZR[y] = y >= YB && y < 50 ? Math.floor((36 * (50 - y)) / 20) : 0;
  }
  let g = 255;
  for (let i = 0; i < GN; i++) {
    if (i < 128) GPROF[i] = (i * 255) >> 7;
    else {
      GPROF[i] = g;
      g = (g * 4075) >> 12;
      if (g < 1) g = 0;
    }
  }
}

function newState() {
  return {
    built: false, mc: 0, acc: 0, fr: 0, dq: 128, crz: 128, crust: 128, core: 15,
    gt: 120, et: 900, pt: 60, nspark: 0,
  };
}

export function setup(params) {
  params.st = newState();
  const seed = rnd32();
  rs = seed | 1;
  build(seed);
  for (let c = 0; c < NID; c++) {
    TC[c] = (BASE[c] * 256);
    AC[c] = ((255 - BASE[c]) >> 1) * 256;
    WID[c] = 0;
    HF[c] = 256;
  }
  params.st.built = true;
  for (let i = 0; i < 400; i++) step(params.st);
}

function gustAt(cx, cy) {
  let g = 0;
  for (let s = 0; s < 2; s++) {
    if (!GA[s]) continue;
    const sc = (DIRX[GD[s]] * (cx - 32) + DIRY[GD[s]] * (cy - 80)) >> 4;
    const dl = GP0[s] - sc;
    if (dl >= 0 && dl < GN) g += (GPROF[dl] * GAMP[s]) >> 8;
  }
  return g > 255 ? 255 : g;
}

function spawn(st, c, n, hot) {
  for (let k = 0; k < n; k++) {
    let s = 0;
    while (s < NSP && SPL[s] > 0) s++;
    if (s >= NSP) return;
    const r = rnd();
    SPX[s] = (CX[c] << 8) + (((r & 15) - 8) << 8);
    SPY[s] = (CY[c] << 8) + (((r >>> 4) & 7) << 8);
    SVX[s] = ((r >>> 8) & 127) - 64;
    SVY[s] = -(130 + ((r >>> 15) & 127) + (hot ? 90 : 0));
    SPL0[s] = 70 + ((r >>> 22) % 90);
    SPL[s] = SPL0[s];
    SPB0[s] = 200 + ((r >>> 26) & 55);
  }
}

// one physics step of 20 ms
function step(st) {
  const dq = st.dq;
  if (dq >= 4) {
    st.gt--;
    if (st.gt <= 0) {
      const r = rnd();
      const s = GA[0] ? (GA[1] ? -1 : 1) : 0;
      if (s >= 0) {
        GA[s] = 1;
        GD[s] = r & 7;
        GV[s] = 7 + ((r >>> 3) % 7);
        GAMP[s] = 70 + ((dq * 110) >> 8);
        GP0[s] = -150 * 16;
      }
      const iv = Math.floor(80000 / (dq + 1));
      st.gt = ((iv * (160 + ((r >>> 8) & 127))) >> 8) + 40;
    }
  }
  for (let s = 0; s < 2; s++)
    if (GA[s]) {
      GP0[s] += GV[s];
      if (GP0[s] > 150 * 16) GA[s] = 0;
    }
  st.et--;
  if (st.et <= 0) {
    const r = rnd();
    let c = (r >>> 4) % NID, tries = 0;
    while (!CAND[c] && tries < NID) {
      c = c + 1 >= NID ? 0 : c + 1;
      tries++;
    }
    TC[c] = 255 * 256;
    AC[c] = 0;
    WID[c] = 255;
    for (let k = 0; k < NID; k++) {
      if (!CNT[k] || k === c) continue;
      const dx = Math.abs(CX[k] - CX[c]), dy = Math.abs(CY[k] - CY[c]) * 2;
      const d = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
      const boost = 150 - d * 6;
      if (boost > 0 && boost * 256 > TC[k]) TC[k] = boost * 256;
    }
    spawn(st, c, 10, 1);
    st.et = 1000 + (r % 1200);
  }
  st.pt--;
  if (st.pt <= 0) {
    const r = rnd();
    let c = (r >>> 4) % NID, tries = 0;
    while ((!CNT[c] || TC[c] < 150 * 256) && tries < 24) {
      c = c + 1 >= NID ? 0 : c + 1;
      tries++;
    }
    if (tries < 24) spawn(st, c, 2 + ((r >>> 12) & 1), 0);
    st.pt = 10 + ((r >>> 14) % 70) + ((256 - dq) >> 1);
  }
  const mcv = st.mc;
  for (let c = 0; c < NID; c++) {
    if (!CNT[c]) continue;
    const w = (SIN[(Math.imul(mcv, RA[c]) + PA[c]) >>> 22] + SIN[(Math.imul(mcv, RB[c]) + PB[c]) >>> 22]) >> 1;
    let tb = BASE[c] + ((w * 60) >> 14);
    tb = (tb * HF[c]) >> 8;
    if (tb > 255) tb = 255;
    // a steady draught feeds the bed, no draught lets it sink
    const dd = dq - 128;
    tb += dd >= 0 ? ((255 - tb) * dd) >> 9 : -((tb * -dd) >> 9);
    const g = gustAt(CX[c], CY[c]);
    // the draught: a long swell crossing the bed, brighter where it crests
    const dw = SIN[(Math.imul(mcv, 1200) + Math.imul(CX[c] * 3 + CY[c] * 2, 11534336)) >>> 22];
    const pk = dw > 0 ? (dw * dw) >> 14 : 0;
    let tt = tb + (((255 - tb) * (g >> 1)) >> 8);
    tt += ((255 - tt) * ((pk * dq) >> 14)) >> 9;
    const T = TC[c];
    const dT = tt * 256 - T;
    TC[c] = dT > 0 ? T + ((dT * 28) >> 8) : T + ((dT * FALLC[c]) >> 8);
    // ash comes back on cool lumps, and a gust blows it off
    const tn = TC[c] >> 8;
    const at = (255 - tn) >> 1;
    const A = AC[c];
    const dA = at * 256 - A;
    AC[c] = dA > 0 ? A + (dA >> 9) : A + ((dA * 6) >> 8);
    if (g > 40) AC[c] -= g * 4;
    if (AC[c] < 0) AC[c] = 0;
    if (WID[c] > 0) WID[c] -= WID[c] > 128 ? 1 : 2;
    if (WID[c] < 0) WID[c] = 0;
    if (g > 150 && (rnd() & 15) === 0 && tn > 120) spawn(st, c, 1, 0);
  }
  for (let s = 0; s < NSP; s++) {
    if (SPL[s] <= 0) continue;
    SPL[s]--;
    SPX[s] += SVX[s];
    SPY[s] += SVY[s];
    SVY[s] += 1;
    SVX[s] += ((rnd() & 3) - 1);
    if (SVY[s] > 40) SVY[s] = 40;
    if (SPY[s] < -2560 || SPY[s] > 129 * 256 || SPX[s] < -256 || SPX[s] > 65 * 256) SPL[s] = 0;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.crz = Math.floor((k1 + 1) * 128);
  st.dq = Math.floor(k2 * 64);
  st.crust = Math.floor((k3 + 1) * 128);
  st.core = Math.floor(k4 * 256);

  const us = Math.round(dt * 1e6);
  st.mc = (st.mc + us) >>> 0;
  st.fr = (st.fr + 1) | 0;
  // where the heap sits this frame, and each lump's share of it
  const hx = 32 + ((SIN[(Math.imul(st.mc, 61)) >>> 22] * 10) >> 14);
  const hy = 92 + ((SIN[(Math.imul(st.mc, 39) + 0x40000000) >>> 22] * 14) >> 14);
  for (let c = 0; c < NID; c++) {
    if (!CNT[c]) continue;
    const dx = CX[c] - hx, dy = ((CY[c] - hy) * 3) >> 2;
    let m = 256 - Math.floor(((dx * dx + dy * dy) * 256) / 2025);
    m = m < 0 ? 0 : m;
    // core above 0 heaps the heat in the middle and starves the rim, below 0 the other way
    const hf = 256 + ((st.core * (m * 3 - 384)) >> 9);
    HF[c] = hf < 24 ? 24 : hf;
  }
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

let PRr = 0, PRg = 0, PRb = 0;

// the colour of one LED of the bed, into PRr, PRg and PRb
function bedPixel(x, y) {
  const m = MAP[y * W + x];
  const c = m & 255, tx = m >>> 24;
  let s = ((m >>> 8) & 255) + ((((m >>> 16) & 255) * CZE[c]) >> 8) + CWB[c];
  if (s > 255) s = 255;
  let gl = 0;
  if (GA[0]) {
    const dl = GP0[0] - ((GCX[0][x] + GRY[0][y]) >> 4);
    if (dl >= 0 && dl < GN) gl += (GPROF[dl] * GAMP[0]) >> 8;
  }
  if (GA[1]) {
    const dl = GP0[1] - ((GCX[1][x] + GRY[1][y]) >> 4);
    if (dl >= 0 && dl < GN) gl += (GPROF[dl] * GAMP[1]) >> 8;
  }
  let h = (s * (TG[c] + gl)) >> 8;
  const hs = ((SPT[tx] * FT[c]) >> 8) - 135;
  if (hs > 0) h += hs;
  const f = FF[y];
  h = ((h * f) >> 8) + HZR[y];
  if (h > 255) h = 255;
  let r = PRR[h], g = PRG[h], b = PRB[h];
  const t = AB[c] - tx;
  if (t > 0 && h < 255) {
    const al = (((t >= 64 ? 255 : t * 4) * (255 - h)) >> 8);
    if (al > 0) {
      let lum = ((LUMC[c] + (h >> 1)) * f) >> 8;
      lum += (128 - tx) >> 1;
      lum = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      r += ((lum - r) * al) >> 8;
      g += ((((lum * 244) >> 8) - g) * al) >> 8;
      b += ((((lum * 226) >> 8) - b) * al) >> 8;
    }
  }
  PRr = r;
  PRg = g;
  PRb = b;
  return h;
}

function smokePixel(x, y, ox1, oy1, ox2, oy2) {
  const base = (CH[x] * HFALL[y]) >> 7;
  const n = (NZ[(((x * 4 + ox1) & 31) | (((y * 2 + oy1) & 31) << 5))] + NZ[(((x * 7 + ox2) & 31) | (((y * 3 + oy2) & 31) << 5))]) >> 1;
  let h = (base * (70 + ((n * 186) >> 8))) >> 8;
  if (h > 255) h = 255;
  PRr = PRR[h];
  PRg = PRG[h];
  PRb = PRB[h];
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  // per lump
  const mcv = st.mc;
  for (let c = 0; c < NID; c++) {
    let t = TC[c] >> 8;
    const fl = (SIN[(Math.imul(mcv, FQ[c]) + FPH[c]) >>> 22] * 22) >> 14;
    t += (t * fl) >> 8;
    TF[c] = t < 0 ? 0 : t > 255 ? 255 : t;
    let af = (((AC[c] >> 8) * st.crust) >> 7) * (384 - st.dq) >> 8;
    af = af > 255 ? 255 : af;
    AB[c] = af <= 0 ? 0 : af < 32 ? (af * 23) >> 3 : af + 60;
    CWB[c] = (WID[c] * 100) >> 8;
    CZE[c] = (st.crz * CZC[c]) >> 8;
    TG[c] = TF[c] + 12;
    FT[c] = (FAC[c] * TF[c]) >> 8;
    NBA[c] = TF[c] * 2;
  }
  for (let c = 0; c < NID; c++) for (let j = 0; j < NBN[c]; j++) NBA[c] += TF[NBL[c * 10 + j]];
  for (let c = 0; c < NID; c++) LUMC[c] = 24 + (((Math.floor(NBA[c] / (2 + NBN[c]))) * 3) >> 3) + ((st.crust * st.crust) >> 10);
  for (let s = 0; s < 2; s++) {
    if (!GA[s]) continue;
    for (let x = 0; x < W; x++) GCX[s][x] = DIRX[GD[s]] * (x - 32);
    for (let y = YB; y < H; y++) GRY[s][y] = DIRY[GD[s]] * (y - 80);
  }
  CACC.fill(0);
  for (let y = YB; y < H; y++)
    for (let x = 0; x < W; x++) {
      const h = bedPixel(x, y);
      if (y < YB + 8) CACC[x] += h > HZR[y] ? h - HZR[y] : 0;
      if (PRr | PRg | PRb) display.setPixel(x, y, PRr, PRg, PRb);
    }
  for (let x = 0; x < W; x++) CT[x] = (CACC[x > 0 ? x - 1 : 0] + 2 * CACC[x] + CACC[x < W - 1 ? x + 1 : W - 1]) >> 2;
  for (let x = 0; x < W; x++) CH[x] = (CT[x > 0 ? x - 1 : 0] + 2 * CT[x] + CT[x < W - 1 ? x + 1 : W - 1]) >> 4;
  const t8 = mcv >>> 12;
  const oy1 = (t8 * 3) >> 5, ox1 = (t8 >> 7) & 31, oy2 = (t8 * 5) >> 6, ox2 = 31 - ((t8 >> 7) & 31);
  for (let y = 0; y < YB; y++) {
    if (!HFALL[y]) continue;
    for (let x = 0; x < W; x++) {
      smokePixel(x, y, ox1, oy1, ox2, oy2);
      if (PRr | PRg | PRb) display.setPixel(x, y, PRr, PRg, PRb);
    }
  }
  // sparks, over the picture
  for (let s = 0; s < NSP; s++) {
    if (SPL[s] <= 0) continue;
    const life = (SPL[s] * 255) / SPL0[s] | 0;
    const bri = (SPB0[s] * life) >> 8;
    const idx = life > 255 ? 255 : life;
    for (let tdot = 0; tdot < 3; tdot++) {
      const qx = SPX[s] - SVX[s] * tdot * 4, qy = SPY[s] - SVY[s] * tdot * 4;
      const px = qx >> 8, py = qy >> 8;
      const fx = qx & 255, fy = qy & 255;
      const tb2 = tdot === 0 ? bri : tdot === 1 ? bri >> 1 : bri >> 2;
      for (let k = 0; k < 4; k++) {
        const ox = px + (k & 1), oy = py + (k >> 1);
        if (ox < 0 || ox >= W || oy < 0 || oy >= H) continue;
        const wgt = ((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8;
        const a = (tb2 * wgt) >> 8;
        if (a <= 0) continue;
        if (oy >= YB) bedPixel(ox, oy);
        else smokePixel(ox, oy, ox1, oy1, ox2, oy2);
        const r = PRr + ((SPR[idx] * a) >> 8), g = PRg + ((SPG[idx] * a) >> 8), b = PRb + ((SPB[idx] * a) >> 8);
        display.setPixel(ox, oy, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
}
