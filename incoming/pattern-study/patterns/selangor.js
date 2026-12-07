// ===== Patternflow pattern =====
// Title:   Selangor
// Family:  synchrony
// Idea:    Fireflies crowd the mangroves on both banks of a night river and flash in time, tree by tree, so that each beat runs down the banks as a wave of light because every tree pulls its neighbours toward its own clock with a lag, until a lantern drifts down the river and the trees it passes go dark and begin again together.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The synchronous fireflies of the Selangor river, flashing in unison on riverside trees (Hugh Smith, Bangkok, 1935; John Buck, 1938, years from memory); clocks that pull one another into step (Yoshiki Kuramoto, 1975, year from memory); a lag in the pull that turns unison into a travelling wave (Hidetsugu Sakaguchi and Kuramoto, 1986, year from memory); each firefly is a phase and each tree feels the mean of its own and its neighbours' phases; the drawing original, pattern round 377
// Round:   379
// ===============================
// @matrix 64x128
// @knobs Link=-1..1, Swarm=1..3, Pacemaker=0..1, Moon=0..1
//
// Knob 1: Link. How hard the fireflies pull one another. At -1 every one keeps its own clock and the trees only twinkle; at -0.5 each tree gathers into its own beat and hears the next tree only faintly; at 0, the opening, the trees listen to their neighbours and each beat runs down the banks as a wave; at 1 the lag is gone and the whole river flashes as one.
// Knob 2: Swarm. How many fireflies are out. At 1 a few dozen, so the trees are dark between sparse flashes; at 2, the opening, a few hundred; at 3 the crowns are crowded, a quarter of them again.
// Knob 3: Pacemaker. Where the beat starts. At 0, the opening, the farthest trees lead and each flash comes toward you; at 0.5 the trees in the middle lead and the wave spreads both ways; at 1 the nearest trees lead and each flash runs away down the river.
// Knob 4: Moon. A moon behind the trees. At 0.06, the opening, no moon and only the Milky Way; turning it up raises a moon between the crowns, silvers the leaves, thins the stars and lays its path on the water.

const W = 64;
const H = 128;
const HY = 56;
const NT = 12;
const NF = 420;
const STEP_US = 8000;
const OM0 = 419;
const LANT_MS = 26000;
const LAND = 12;
const CLOUD_AT = 126;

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

function hsh(k, id, seed) {
  let h = Math.imul(k ^ Math.imul(id + 1, 0x9e3779b1) ^ seed, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  return h & 255;
}

// a value 0..255 that wanders: a new target every seg milliseconds, eased between
function wander(tms, id, seg, seed) {
  const k = Math.floor(tms / seg);
  const f = Math.floor(((tms - k * seg) * 256) / seg);
  const a = hsh(k, id, seed), b = hsh(k + 1, id, seed);
  const sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

function h2(ix, iy, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h & 255;
}

// value noise 0..255 on a lattice of cell LEDs
function vn(x, y, cell, seed) {
  const ix = (x / cell) | 0, iy = (y / cell) | 0;
  const fx = (((x - ix * cell) * 256) / cell) | 0;
  const fy = (((y - iy * cell) * 256) / cell) | 0;
  const a = h2(ix, iy, seed), b = h2(ix + 1, iy, seed);
  const c = h2(ix, iy + 1, seed), d = h2(ix + 1, iy + 1, seed);
  const sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const top = a + (((b - a) * sx) >> 8);
  const bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

// ---- the trees: left bank 0..5, right bank 6..11, near to far ----
const TCX = [3, 13, 21, 25, 28, 30, 61, 50, 42, 38, 35, 34];
const TCY = [36, 49, 53, 54, 55, 55, 30, 48, 52, 54, 55, 55];
const TRX = [18, 12, 8, 5, 3, 2, 17, 11, 7, 5, 3, 2];
const TRY = [38, 17, 10, 6, 4, 3, 36, 16, 9, 6, 4, 3];
const TNM = [72, 56, 40, 24, 12, 6, 72, 56, 40, 24, 12, 6];
const TZ16 = [48, 88, 152, 256, 432, 720];
const RAD = [6, 5, 4, 3, 2, 1];
const A2 = [9, 6, 4, 2, 1, 0];
const SCL = [80, 110, 140, 150, 80, 60];
const WAMP = [2, 2, 1, 1, 0, 0];
const PMIN = [48, 40, 24, 12, 8, 8];
const PCAP = [20, 18, 14, 10, 8, 6];
const LC = new Int32Array(NT);
const TCOL = [
  [205, 255, 60], [190, 255, 70], [200, 255, 55], [185, 255, 75], [195, 255, 60], [180, 255, 80],
  [170, 255, 80], [185, 255, 70], [165, 255, 90], [180, 255, 75], [160, 255, 95], [175, 255, 85],
];

// ---- tables that never change ----
const YE = new Int32Array(W); // the shore: where the water starts, by column
const TYB = new Int32Array(NT); // the row each tree stands on
const LX = new Int32Array(NT * 3), LY = new Int32Array(NT * 3);
const LRX2 = new Int32Array(NT * 3), LRY2 = new Int32Array(NT * 3);
const PROF = new Uint8Array(256); // one flash by phase
const SKYROW = new Uint8Array(HY * 3 + 3);
const KOFF = new Int32Array(7);
const KS = new Uint8Array(169 + 121 + 81 + 49 + 25 + 9);
const MOONK = new Uint8Array(17 * 17);
const REFL = new Uint8Array(80);
const RTM = new Uint8Array(W); // which of the six near trees can turn over into a column
const LANX = new Int32Array(256), LANY = new Int32Array(256);
const LANC = new Uint8Array(256), LANI = new Uint8Array(256);
const LANM = new Int32Array(256);
const FB = new Uint8Array(W * H * 3);
const ID = new Uint8Array(W * H);
const AL = new Uint8Array(W * H);
const LF = new Uint8Array(W * H);
const SKYADD = new Uint8Array(W * H);
const MIRT = new Uint8Array(W * H); // which tree is turned over into each LED of the water, 255 for none

// ---- state ----
const FPH = new Int32Array(NF), FDW = new Int32Array(NF);
const FX = new Int32Array(NF), FY = new Int32Array(NF);
const FTR = new Uint8Array(NF), FTHR = new Uint8Array(NF), FPF = new Uint8Array(NF), FWP = new Int32Array(NF);
const TFIRST = new Int32Array(NT);
const ZX = new Int32Array(NT), ZY = new Int32Array(NT), ZN = new Int32Array(NT);
const NZX = new Int32Array(NT), NZY = new Int32Array(NT);
const FXT = new Int32Array(NT), FYT = new Int32Array(NT);
const TTHR = new Int32Array(NT);
const TOM = new Int32Array(NT), DARK = new Int32Array(NT), TRS = new Int32Array(NT);
const ESUM = new Int32Array(NT), ES = new Int32Array(NT);
const MCOL = new Int32Array(W);
const CLB = new Uint8Array(W * HY); // how much cloud covers the sky at each LED, 0..255
const MVC = new Uint8Array(W * 23); // how thick the mist is, rows 44 to 66
const SKYB = new Uint8Array(W * HY * 3); // the sky as it looks now, clouds and moonlight in
const LTA = new Uint8Array(6 * 7), LTB = new Uint8Array(10 * 10);
const CXI = new Int32Array(W), CXS = new Int32Array(W);
const CYI = new Int32Array(HY), CYS = new Int32Array(HY);

function newState() {
  return {
    built: false,
    tus: 0, tms: 0, tr: 0, acc: 0, hs: 0,
    linkQ: 128, swQ: 128, pmQ: 0, moonQ: 15, actThr: 100,
    lt: -1, lc: 30000, side: 0, lat: 90, ckey: -1, cml: -1,
  };
}

function treeAlpha(i, x, y) {
  let best = -9999;
  for (let j = 0; j < 3; j++) {
    const o = i * 3 + j;
    const dx = x - LX[o], dy = y - LY[o];
    const q = (((dx * dx) << 8) / LRX2[o] | 0) + (((dy * dy) << 8) / LRY2[o] | 0);
    const e = 256 - q;
    if (e > best) best = e;
  }
  if (best < -140) return 0;
  const nz = ((vn(x + i * 13, y, 4, 11 + i) + vn(x, y + i * 7, 2, 53 + i)) >> 1) - 128;
  const e2 = best + ((nz * 140) >> 8);
  const a = e2 * 3;
  return a < 0 ? 0 : a > 255 ? 255 : a;
}

function build() {
  for (let x = 0; x < W; x++) YE[x] = HY + ((Math.abs(2 * x - 63) * 27) >> 6);
  for (let i = 0; i < NT; i++) TYB[i] = YE[TCX[i]];
  for (let i = 0; i < NT; i++) {
    LX[i * 3] = TCX[i];
    LY[i * 3] = TCY[i];
    LRX2[i * 3] = Math.max(1, TRX[i] * TRX[i]);
    LRY2[i * 3] = Math.max(1, TRY[i] * TRY[i]);
    for (let j = 1; j < 3; j++) {
      const a = hsh(j * 3, i, 7), b = hsh(j * 3 + 1, i, 7);
      LX[i * 3 + j] = TCX[i] + (((a - 128) * TRX[i]) >> 8);
      LY[i * 3 + j] = TCY[i] + (((b - 128) * TRY[i]) >> 8);
      const rx = (TRX[i] * (j === 1 ? 190 : 160)) >> 8;
      const ry = (TRY[i] * (j === 1 ? 190 : 160)) >> 8;
      LRX2[i * 3 + j] = Math.max(1, rx * rx);
      LRY2[i * 3 + j] = Math.max(1, ry * ry);
    }
  }
  // the crowns: which tree is in front at each LED, how solid, how bright a leaf
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      ID[o] = 255;
      AL[o] = 0;
      LF[o] = 0;
      if (y > YE[x]) continue;
      let found = 0;
      for (let d = 0; d < 6 && !found; d++) {
        for (let b = 0; b < 2; b++) {
          const i = b * 6 + d;
          const a = treeAlpha(i, x, y);
          if (a > 0) {
            ID[o] = i;
            AL[o] = a;
            LF[o] = 25 + (((vn(x, y, 4, 31 + i) * vn(x + 3, y + 5, 2, 71 + i)) >> 8) * 190 >> 8) + ((vn(x + 5, y + 9, 7, 91 + i) * 40) >> 8);
            found = 1;
            break;
          }
        }
      }
      if (!found && y > HY) {
        ID[o] = LAND;
        AL[o] = 255;
        LF[o] = 20 + ((vn(x, y, 3, 17) * vn(x + 7, y * 2, 5, 19)) >> 9) + (vn(x, y, 9, 23) >> 2);
      }
    }
  }
  for (let x = 0; x < W; x++) {
    let m = 0;
    for (let k = 0; k < 6; k++) {
      const t = (k & 1) * 6 + (k >> 1);
      if (x >= TCX[t] - TRX[t] - 2 && x <= TCX[t] + TRX[t] + 2) m |= 1 << k;
    }
    RTM[x] = m;
  }
  // the water: which crown, turned over about its tree's foot, shows at each LED
  for (let y = 0; y < H; y++) {
    for (let sx = 0; sx < W; sx++) {
      let mt = 255;
      for (let cm = RTM[sx]; cm !== 0; cm &= cm - 1) {
        const k = 31 - Math.clz32(cm & -cm);
        const t = (k & 1) * 6 + (k >> 1);
        if (y <= TYB[t]) continue;
        const ys = 2 * TYB[t] - y;
        if (ys < 0 || ys >= H) continue;
        const q = ys * W + sx;
        if (ID[q] === t && AL[q] >= 128) {
          mt = t;
          break;
        }
      }
      MIRT[y * W + sx] = mt;
    }
  }
  // the sky: dusk still lingering at the horizon, the Milky Way, a few stars
  for (let y = 0; y < HY; y++) {
    const t = ((y * 256) / HY) | 0;
    SKYROW[y * 3] = 5 + ((30 * t) >> 8);
    SKYROW[y * 3 + 1] = 10 + ((50 * t) >> 8);
    SKYROW[y * 3 + 2] = 40 + ((52 * t) >> 8);
  }
  for (let y = 0; y < HY; y++) {
    for (let x = 0; x < W; x++) {
      const cr = Math.abs((x - 6) * 66 + (y - 62) * 46);
      const d = (cr / 80) | 0;
      const band = ((255 * 100) / (100 + d * d)) | 0;
      const mw = (band * (90 + ((vn(x, y, 5, 5) * 165) >> 8))) >> 8;
      SKYADD[y * W + x] = (mw * 45) >> 8;
    }
  }
  for (let k = 0; k < 24; k++) {
    const sx = 14 + ((hsh(k * 2, 99, 3) * 36) >> 8);
    const sy = (hsh(k * 2 + 1, 99, 3) * 50) >> 8;
    const v = 50 + ((hsh(k, 98, 3) * 90) >> 8);
    if (SKYADD[sy * W + sx] < v) SKYADD[sy * W + sx] = v;
  }
  // a flash: a sudden start, then it fades
  PROF[0] = 90;
  for (let i = 1; i < 9; i++) PROF[i] = 255;
  for (let i = 9; i < 256; i++) {
    const v = (PROF[i - 1] * 246) >> 8;
    PROF[i] = v < 6 ? 0 : v;
  }
  // glow kernels, one per depth: a flat disc with a soft edge, the near ones large like out-of-focus lamps
  let off = 0;
  for (let c = 0; c < 6; c++) {
    KOFF[c] = off;
    const R = RAD[c], dim = 2 * R + 1, r2 = R * R + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d2 = dx * dx + dy * dy;
        let w = 0;
        if (d2 <= A2[c]) w = 255;
        else if (d2 < r2) w = (((r2 - d2) * 255) / (r2 - A2[c])) | 0;
        KS[off + (dy + R) * dim + dx + R] = w;
      }
    }
    off += dim * dim;
  }
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const d2 = dx * dx + dy * dy;
      let w = d2 <= 16 ? 255 : d2 < 26 ? (((26 - d2) * 255) / 10) | 0 : 0;
      const hl = d2 > 64 ? 0 : ((((60 * 64) / (64 + d2)) | 0) * (65 - d2) / 65) | 0;
      if (hl > w) w = hl;
      MOONK[(dy + 8) * 17 + dx + 8] = w;
    }
  }
  for (let d = 0; d < 80; d++) REFL[d] = d < 64 ? 205 - ((d * 110) >> 6) : 95;
  // the lantern: from 80 m to under a metre, by how far along it is
  let zq = 720 * 256;
  for (let u = 0; u < 256; u++) {
    const z16 = zq >> 8;
    zq = Math.floor((zq * 64501) / 65536);
    const s = ((40 * 256 * 16) / z16) | 0;
    LANX[u] = s >> 8;   // the width of the river at its distance, scaled when it is drawn
    LANY[u] = HY + (s >> 8);
    const sc = s >> 8;
    LANC[u] = sc >= 14 ? 0 : sc >= 9 ? 1 : sc >= 5 ? 2 : sc >= 3 ? 3 : sc >= 1 ? 4 : 5;
    LANI[u] = u < 24 ? ((u * 190) / 24 | 0) + 50 : 240;
    let m = 0;
    for (let d = 0; d < 6; d++) {
      if (z16 * 16 >= TZ16[d] * 10 && z16 * 10 <= TZ16[d] * 16) m |= (1 << d) | (1 << (d + 6));
    }
    LANM[u] = m;
  }
}

function place() {
  let f = 0;
  for (let i = 0; i < NT; i++) {
    TFIRST[i] = f;
    for (let k = 0; k < TNM[i]; k++, f++) {
      // best of eight tries: the one farthest from the fireflies already in this tree
      let px = TCX[i], py = TCY[i], bestd = -1;
      for (let att = 0; att < 48; att++) {
        const x = TCX[i] - TRX[i] + ((hsh(f * 7 + att, 5, 9) * (2 * TRX[i] + 1)) >> 8);
        const y = TCY[i] - TRY[i] + ((hsh(f * 7 + att, 6, 9) * (2 * TRY[i] + 1)) >> 8);
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const o = y * W + x;
        if (ID[o] !== i || AL[o] < 200) continue;
        let dmin = 9999;
        for (let g = TFIRST[i]; g < f; g++) {
          const dx = FX[g] - x, dy = FY[g] - y;
          const d = dx * dx + dy * dy;
          if (d < dmin) dmin = d;
        }
        if (dmin > bestd) {
          bestd = dmin;
          px = x;
          py = y;
        }
        if (bestd >= 9) break;
      }
      FX[f] = px;
      FY[f] = py;
      FTR[f] = i;
      FTHR[f] = hsh(f, 3, 21);
      FDW[f] = ((hsh(f, 4, 21) - 128) * 20) >> 7;
      FWP[f] = hsh(f, 8, 21) * 4;
    }
  }
}

function step(st) {
  const tms = st.tms;
  // the lantern comes now and then, and the trees it passes go dark
  let mask = 0;
  if (st.lt < 0) {
    st.lc -= 8;
    if (st.lc <= 0) {
      st.lt = 0;
      st.side = rnd() & 1;
      st.lat = 25 + (rnd() % 110);
      st.lc = 90000 + (rnd() % 60000);
    }
  } else {
    st.lt += 8;
    if (st.lt >= LANT_MS) st.lt = -1;
  }
  if (st.lt >= 0) mask = LANM[((st.lt * 255) / LANT_MS) | 0];
  for (let t = 0; t < NT; t++) {
    if ((mask >> t) & 1) {
      DARK[t] += 12;
      if (DARK[t] > 255) DARK[t] = 255;
      TRS[t] = 1;
    } else {
      DARK[t] -= 3;
      if (DARK[t] < 0) DARK[t] = 0;
      if (TRS[t] && DARK[t] < 200) {
        TRS[t] = 0;
        const base = rnd() & 65535;
        for (let f = TFIRST[t]; f < TFIRST[t] + TNM[t]; f++) FPH[f] = (base + (rnd() % 6000) - 3000) & 65535;
      }
    }
  }
  // where each tree is in its beat, summed as the fireflies moved on in the step before
  for (let t = 0; t < NT; t++) {
    if (ZN[t] > 0) {
      NZX[t] = (ZX[t] / ZN[t]) | 0;
      NZY[t] = (ZY[t] / ZN[t]) | 0;
    } else {
      NZX[t] = 0;
      NZY[t] = 0;
    }
  }
  // what each tree hears: itself, its neighbours down the bank and across the river, each a little behind or ahead
  const lq = st.linkQ;
  const gl0 = lq >= 150 ? 256 : ((lq * 256) / 150) | 0;
  const gain = (gl0 * (110 + ((wander(tms, 77, 21000, st.hs) * 146) >> 8))) >> 8;
  const nk = lq <= 40 ? 0 : lq >= 120 ? 256 : (((lq - 40) * 256) / 80) | 0;
  const hi = lq > 128 ? (lq - 128) * 2 : 0;
  const alpha = (210 * (256 - hi)) >> 8;
  const pmD8 = 1280 - 5 * st.pmQ;
  for (let t = 0; t < NT; t++) {
    const bk = t >= 6 ? 1 : 0, d = t - bk * 6;
    const dd = Math.abs(d * 256 - pmD8);
    let fx = 256 * NZX[t], fy = 256 * NZY[t], ws = 256;
    for (let b2 = 0; b2 < 2; b2++) {
      for (let dk = d - 2; dk <= d + 2; dk++) {
        if (dk < 0 || dk > 5) continue;
        const k = b2 * 6 + dk;
        if (k === t) continue;
        const ad = Math.abs(dk - d);
        let w;
        if (b2 === bk) w = ad === 1 ? 256 : 96;
        else w = ad === 0 ? 150 : ad === 1 ? 60 : 0;
        w = (w * nk) >> 8;
        if (w === 0) continue;
        const kd = Math.abs(dk * 256 - pmD8);
        let lag = 0;
        if (kd < dd) lag = alpha;
        else if (kd > dd) lag = -alpha;
        else lag = b2 === bk ? 0 : (b2 > bk ? -6 : 6);
        const c = SIN[(lag + 256) & 1023], s = SIN[lag & 1023];
        // rotate the neighbour's beat back by the lag
        const rx = (NZX[k] * c + NZY[k] * s) >> 14;
        const ry = (NZY[k] * c - NZX[k] * s) >> 14;
        fx += w * rx;
        fy += w * ry;
        ws += w;
      }
    }
    FXT[t] = (fx / ws) | 0;
    FYT[t] = (fy / ws) | 0;
  }
  // every firefly moves on in its own beat and is pulled toward what its tree hears
  const gk = (200 * gain) >> 8;
  const dsc = 256 + (256 - gain) * 3;
  for (let t = 0; t < NT; t++) {
    ESUM[t] = 0;
    ZX[t] = 0;
    ZY[t] = 0;
    ZN[t] = 0;
  }
  for (let f = 0; f < NF; f++) {
    const t = FTR[f];
    const idx = FPH[f] >> 6;
    let dph = TOM[t] + ((FDW[f] * dsc) >> 8);
    if (DARK[t] === 0) {
      const coup = (FYT[t] * SIN[(idx + 256) & 1023] - FXT[t] * SIN[idx]) >> 14;
      dph += (gk * coup) >> 14;
    }
    const ph = (FPH[f] + dph) & 65535;
    FPH[f] = ph;
    let pf = 0;
    if (FTHR[f] < TTHR[t]) {
      pf = PROF[ph >> 8];
      const nx = ph >> 6;
      ZX[t] += SIN[(nx + 256) & 1023];
      ZY[t] += SIN[nx];
      ZN[t]++;
    }
    if (DARK[t] > 0) pf = (pf * (255 - DARK[t])) >> 8;
    FPF[f] = pf;
    ESUM[t] += pf;
  }
  for (let t = 0; t < NT; t++) {
    const e = (ESUM[t] / TNM[t]) | 0;
    ES[t] += (e - ES[t]) >> 2;
  }
}

export function setup(params) {
  params.st = newState();
  const st = params.st;
  build();
  place();
  rs = (rnd32() | 1) >>> 0;
  st.hs = rnd() & 0xffff;
  st.tms = 20000 + (rnd() % 20000);
  st.lc = 25000 + (rnd() % 20000);
  st.lt = -1;
  for (let f = 0; f < NF; f++) FPH[f] = rnd() & 65535;
  DARK.fill(0);
  TRS.fill(0);
  ES.fill(0);
  st.built = true;
  for (let i = 0; i < 1500; i++) {
    st.tms += 8;
    prep(st);
    step(st);
  }
}

function prep(st) {
  const tms = st.tms;
  const act = 150 + ((wander(tms, 5, 24000, st.hs) * 106) >> 8);
  const sw = 24 + ((st.swQ * 232) >> 8);
  st.actThr = (act * sw) >> 8;
  const pmD8 = 1280 - 5 * st.pmQ;
  for (let t = 0; t < NT; t++) {
    const d = t >= 6 ? t - 6 : t;
    const dd = Math.abs(d * 256 - pmD8);
    const wq = 94249;
    const bump = ((256 * wq) / (wq + dd * dd)) | 0;
    TOM[t] = OM0 + (((wander(tms, 20 + t, 17000, st.hs) - 128) * 6) >> 7) + ((bump * 8) >> 8);
    const own = 90 + ((wander(tms, 40 + t, 7000 + t * 500, st.hs) * 166) >> 8);
    const th = (((st.actThr * own) >> 8) * (80 + ((bump * 176) >> 8))) >> 8;
    TTHR[t] = (th * (256 + st.swQ)) >> 8;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1 ? 1 : kv[1] > 3 ? 3 : kv[1];
  const k3 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.linkQ = Math.floor((k1 + 1) * 128);
  st.swQ = Math.floor((k2 - 1) * 128);
  st.pmQ = Math.floor(k3 * 256);
  st.moonQ = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tus = (st.tus + us) >>> 0;
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  prep(st);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

// drifting cloud: two layers of value noise on lattices that slide past at different speeds, so the sky never repeats
function cloudLayer(lat, nx, cellShift, ax, ay, second) {
  const cs = 1 << cellShift;
  const ix0 = ax >> cellShift, iy0 = ay >> cellShift;
  const ny = (((HY << 8) + cs - 1) >> cellShift) + 2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) lat[j * nx + i] = h2(ix0 + i, iy0 + j, second ? 311 : 303);
  const fxo = ax & (cs - 1), fyo = ay & (cs - 1);
  for (let x = 0; x < W; x++) {
    const u = (x << 8) + fxo;
    CXI[x] = u >> cellShift;
    const fx = (u & (cs - 1)) >> (cellShift - 8);
    CXS[x] = (fx * fx * (768 - 2 * fx)) >> 16;
  }
  for (let y = 0; y < HY; y++) {
    const u = (y << 8) + fyo;
    CYI[y] = u >> cellShift;
    const fy = (u & (cs - 1)) >> (cellShift - 8);
    CYS[y] = (fy * fy * (768 - 2 * fy)) >> 16;
  }
  for (let y = 0; y < HY; y++) {
    const row = CYI[y] * nx, sy = CYS[y];
    for (let x = 0; x < W; x++) {
      const li = row + CXI[x];
      const a = lat[li], b = lat[li + 1], c = lat[li + nx], d = lat[li + nx + 1];
      const sx = CXS[x];
      const top = a + (((b - a) * sx) >> 8);
      const bot = c + (((d - c) * sx) >> 8);
      const v = top + (((bot - top) * sy) >> 8);
      const o = y * W + x;
      if (!second) CLB[o] = v;
      else {
        const dd = (CLB[o] * 5 + v * 3) >> 3;
        const cd = (dd - CLOUD_AT) * 3;
        CLB[o] = cd < 0 ? 0 : cd > 255 ? 204 : (cd * 204) >> 8;
      }
    }
  }
}

function clouds(tms) {
  cloudLayer(LTA, 6, 12, Math.imul(tms, 59) >>> 8, Math.imul(tms, 17) >>> 8, 0);
  cloudLayer(LTB, 10, 11, Math.imul(tms, 101) >>> 8, Math.imul(tms, 23) >>> 8, 1);
}

// the sky at every LED: dusk, Milky Way and stars, lit by the moon, behind the cloud
function skyColors(skyK, mwK) {
  for (let y = 0; y < HY; y++) {
    const yy = y * 3;
    const r0 = (SKYROW[yy] * skyK) >> 8, g0 = (SKYROW[yy + 1] * skyK) >> 8, b0 = (SKYROW[yy + 2] * skyK) >> 8;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const add = (SKYADD[o] * mwK) >> 8;
      const ck = 255 - CLB[o];
      const r = ((r0 + ((add * 200) >> 8)) * ck) >> 8;
      const g = ((g0 + ((add * 225) >> 8)) * ck) >> 8;
      const b = ((b0 + add) * ck) >> 8;
      SKYB[o * 3] = r > 255 ? 255 : r;
      SKYB[o * 3 + 1] = g > 255 ? 255 : g;
      SKYB[o * 3 + 2] = b > 255 ? 255 : b;
    }
  }
}

// low mist: two value-noise layers on a slow drift, thickest at the horizon
function mist(t) {
  const md = t >> 7;
  for (let y = 44; y <= 66; y++) {
    const pr = 255 - Math.abs(y - HY) * 20;
    for (let x = 0; x < W; x++) {
      const mi = (vn(x + md, y * 3 + 30, 12, 123) * pr) >> 8;
      const ml2 = (vn(x * 2 + (md >> 1) + 200, y * 3, 16, 77) * pr) >> 8;
      let v = (mi * ml2) >> 7;
      if (v > 200) v = 200;
      MVC[(y - 44) * W + x] = v;
    }
  }
}

function addSprite(cx, cy, c, v, cr, cg, cb) {
  const R = RAD[c], dim = 2 * R + 1, ko = KOFF[c];
  for (let dy = -R; dy <= R; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= W) continue;
      const w = KS[ko + (dy + R) * dim + dx + R];
      if (w === 0) continue;
      const vv = (w * v) >> 8;
      const o = (y * W + x) * 3;
      const r = FB[o] + ((cr * vv) >> 8), g = FB[o + 1] + ((cg * vv) >> 8), b = FB[o + 2] + ((cb * vv) >> 8);
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const tms = st.tms;
  const ml = st.moonQ;
  const skyK = 256 + ((ml * 380) >> 8);
  const mwK = 256 - ((ml * 180) >> 8);
  // the light the trees throw along the river at their feet, by column
  for (let x = 0; x < W; x++) MCOL[x] = 0;
  for (let t = 0; t < NT; t++) {
    const e = ES[t];
    if (e === 0) continue;
    const r = TRX[t] + 12;
    const x0 = TCX[t] - r < 0 ? 0 : TCX[t] - r, x1 = TCX[t] + r > W - 1 ? W - 1 : TCX[t] + r;
    for (let x = x0; x <= x1; x++) {
      const dx = x - TCX[t];
      MCOL[x] += (e * 256 * (TRX[t] + 3)) / (256 + dx * dx * 4) / 8 | 0;
    }
  }
  const ckey = tms >> 7;
  let fresh = false;
  if (ckey !== st.ckey) {
    st.ckey = ckey;
    clouds(ckey << 7);
    mist(ckey << 7);
    fresh = true;
  }
  if (fresh || ml !== st.cml) {
    st.cml = ml;
    skyColors(skyK, mwK);
  }
  // the scene above the water: sky, crowns lit by their own flashes
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const f = o * 3;
      if (y > YE[x]) {
        FB[f] = 0;
        FB[f + 1] = 0;
        FB[f + 2] = 0;
        continue;
      }
      const a = AL[o];
      let sr = 0, sg = 0, sb = 0;
      if (a < 255 && y < HY) {
        sr = SKYB[f];
        sg = SKYB[f + 1];
        sb = SKYB[f + 2];
      }
      const id = ID[o];
      if (y >= 44 && y <= 66 && (id >= NT || id % 6 >= 2)) {
        // low mist, lit by the trees' flashes
        const mv = MVC[(y - 44) * W + x];
        let li = (MCOL[x] * mv) >> 8;
        if (li > 200) li = 200;
        sr += ((mv * 40) >> 8) + ((li * 200) >> 8);
        sg += ((mv * 60) >> 8) + ((li * 240) >> 8);
        sb += ((mv * 80) >> 8) + ((li * 70) >> 8);
      }
      if (id >= NT && a === 255) {
        const lum = LF[o];
        let lit = (MCOL[x] * lum) >> 10;
        if (lit > 160) lit = 160;
        sr += ((lum * 30) >> 8) + ((lit * 200) >> 8);
        sg += ((lum * 70) >> 8) + ((lit * 240) >> 8);
        sb += ((lum * 70) >> 8) + ((lit * 70) >> 8);
      }
      if (a === 0 || (id >= NT && a === 255)) {
        FB[f] = sr > 255 ? 255 : sr;
        FB[f + 1] = sg > 255 ? 255 : sg;
        FB[f + 2] = sb > 255 ? 255 : sb;
        continue;
      }
      let lr = 0, lg = 0, lb = 0;
      if (id < NT) {
        const lum = LF[o];
        let gl = (ES[id] * lum * 16) >> 8;
        if (gl > 205) gl = 205;
        const tc = TCOL[id];
        lr = ((gl * tc[0]) >> 8) + ((lum * (24 + ((ml * 90) >> 8))) >> 8);
        lg = ((gl * tc[1]) >> 8) + ((lum * (56 + ((ml * 110) >> 8))) >> 8);
        lb = ((gl * tc[2]) >> 8) + ((lum * (60 + ((ml * 150) >> 8))) >> 8);
      }
      const r = ((sr * (255 - a)) >> 8) + ((lr * a) >> 8);
      const g = ((sg * (255 - a)) >> 8) + ((lg * a) >> 8);
      const b = ((sb * (255 - a)) >> 8) + ((lb * a) >> 8);
      FB[f] = r > 255 ? 255 : r;
      FB[f + 1] = g > 255 ? 255 : g;
      FB[f + 2] = b > 255 ? 255 : b;
    }
  }
  // the moon
  if (ml > 20) {
    for (let dy = -8; dy <= 8; dy++) {
      for (let dx = -8; dx <= 8; dx++) {
        const w = MOONK[(dy + 8) * 17 + dx + 8];
        if (w === 0) continue;
        const x = 33 + dx, y = 13 + dy;
        const vv = (((w * ml) >> 8) * (255 - CLB[y * W + x])) >> 8;
        const o = (y * W + x) * 3;
        const r = FB[o] + ((vv * 215) >> 8), g = FB[o + 1] + ((vv * 228) >> 8), b = FB[o + 2] + ((vv * 255) >> 8);
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
  // the fireflies, at most so many lit lamps a tree
  LC.fill(0);
  for (let f = 0; f < NF; f++) {
    const pf = FPF[f];
    const t = FTR[f];
    const c = t >= 6 ? t - 6 : t;
    if (pf < PMIN[c] || LC[t] >= PCAP[c]) continue;
    LC[t]++;
    const ph = (tms >> 4) * 3 + FWP[f];
    const wx = (SIN[ph & 1023] * WAMP[c]) >> 14;
    const wy = (SIN[(ph + 311) & 1023] * WAMP[c]) >> 14;
    const tc = TCOL[t];
    addSprite(FX[f] + wx, FY[f] + wy, c, (pf * SCL[c]) >> 8, tc[0], tc[1], tc[2]);
    if (c < 3 && pf >= 96) addSprite(FX[f] + wx, FY[f] + wy, c + 3, (pf * 190) >> 8, tc[0], tc[1], tc[2]);
  }
  // the water: each tree turned over about the row it stands on, the sky about the horizon, all shaken by ripples
  const tq = tms >> 2;
  for (let y = 1; y < H; y++) {
    let rq = 0;
    for (let x = 0; x < W; x++) {
      if ((x & 3) === 0) rq = SIN[(y * 19 + (x >> 2) * 11 + tq) & 1023];
      const ye = YE[x];
      if (y <= ye) continue;
      const d = y - ye;
      const ra = 1 + (d >> 5);
      let sx = x + ((rq * (ra > 3 ? 3 : ra)) >> 14);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const mt = MIRT[y * W + sx];
      const so = mt === 255 ? -1 : ((2 * TYB[mt] - y) * W + sx) * 3;
      const m = REFL[d < 80 ? d : 79];
      const o = (y * W + x) * 3;
      let r, g, b;
      if (so >= 0) {
        r = FB[so];
        g = FB[so + 1];
        b = FB[so + 2];
      } else {
        let ys = 2 * HY - y;
        if (ys < 0) ys = 0;
        const mq = ys * W + sx;
        r = SKYB[mq * 3];
        g = SKYB[mq * 3 + 1];
        b = SKYB[mq * 3 + 2];
        if (ID[mq] < NT && AL[mq] >= 128) {
          r = FB[mq * 3];
          g = FB[mq * 3 + 1];
          b = FB[mq * 3 + 2];
        }
      }
      FB[o] = (r * m * 200) >> 16;
      FB[o + 1] = (g * m * 240) >> 16;
      FB[o + 2] = (b * m * 255) >> 16;
    }
  }
  // the lantern, afloat on the river, with its light running down the water
  if (st.lt >= 0) {
    const u = ((st.lt * 255) / LANT_MS) | 0;
    const dxl = (LANX[u] * st.lat) >> 8;
    const lx = 32 + (st.side ? dxl : -dxl);
    const ly = LANY[u];
    const sc = ly - HY;
    const len = 2 * sc + 6;
    for (let k = 2; k < len; k++) {
      const y = ly + k;
      if (y >= H) break;
      const x = lx + ((SIN[(y * 41 + tq * 5) & 1023] * (1 + (k >> 4))) >> 14);
      const v = ((((LANI[u] * (len - k)) / (len * 2)) | 0) * (150 + (SIN[(y * 53 + tq * 6) & 1023] >> 7))) >> 8;
      for (let dx = -(sc >> 3); dx <= (sc >> 3); dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const o = (y * W + xx) * 3;
        const r = FB[o] + ((v * 255) >> 8), g = FB[o + 1] + ((v * 150) >> 8), b = FB[o + 2] + ((v * 60) >> 8);
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
    addSprite(lx, ly, LANC[u], LANI[u], 255, 150, 60);
    addSprite(lx, ly, LANC[u] + 2 > 5 ? 5 : LANC[u] + 2, LANI[u], 255, 205, 130);
  }
  for (let y = 0; y < H; y++) {
    let f = y * W * 3;
    for (let x = 0; x < W; x++, f += 3) {
      let r = FB[f], g = FB[f + 1], b = FB[f + 2];
      if ((r | g | b) === 0) continue;
      if (g > 236) {
        // the bright cores bloom toward white
        let bl = (g - 236) * 10;
        bl = bl > 200 ? 200 : bl;
        r += ((255 - r) * bl) >> 9;
        g += ((255 - g) * bl) >> 9;
        b += ((255 - b) * bl) >> 9;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
