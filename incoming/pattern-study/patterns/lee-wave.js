// ===== Patternflow pattern =====
// Title:   Lee Wave
// Family:  leewave
// Idea:    A mountain at dusk throws a standing wave into the wind, and where the air is lifted high enough its moisture condenses into stacked lens clouds that hold their place while the wind streams through them, the low ones lit orange from below and the two highest glowing mother-of-pearl.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: trapped lee waves downwind of a ridge, each cloud layer condensing where the lifted streamline crosses its saturation level (lenticular clouds, Scorer 1949, year from memory); nacreous clouds lit by the sun below the horizon; the picture original, pattern round 354
// Round:   356
// ===============================
// @matrix 64x128
// @knobs Wind=-1..1, Moisture=0..4, Ridge=-1..1, Dusk=-1..1
//
// Knob 1: Wind. How fast the air crosses the ridge. Light wind makes short waves and many small lenses;
//   at the top the waves are long, a few big lenses lie across the panel and the streaks run fast.
// Knob 2: Moisture. How damp the air is. Dry, only the highest layers cloud; damp, every layer fills in
//   and the lenses fatten and join.
// Knob 3: Ridge. How high the mountain is. A low range gives a shallow wave; a tall peak lifts the lenses
//   into arches and sends the wave up to the pearl layers.
// Knob 4: Dusk. How far the sun is below the horizon. Just set, the low lenses burn orange from below;
//   deeper, the shadow of the Earth climbs and only the pearl layers still shine; at night they fade to a
//   glimmer and a thin moon comes up behind them and lights every lens silver.
// Now and then: every 97 s the wave swells for 14 s (the lenses thicken and rise, the pearl layers flare),
//   and every 41 s a falling star crosses the upper sky for a second.

const W = 64;
const H = 128;
const NL = 7; // cloud layers, the top two are the pearl ones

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

// smoothstep over 256 steps, 0..255
const SM = new Uint8Array(257);
for (let i = 0; i <= 256; i++) SM[i] = Math.min(255, (i * i * (768 - 2 * i)) >> 16);

// the lift of the air by phase of the wave (256 steps a turn): up fast on the windward side, down slowly
// and frayed on the lee side, so a lens has a sharp upwind edge and a long soft tail
const LENS = new Uint8Array(256);
for (let k = 0; k < 256; k++) {
  const RISE = 72;
  if (k < RISE) LENS[k] = SM[(k * 256) / RISE | 0];
  else {
    const s = ((k - RISE) * 256) / (256 - RISE) | 0; // 0..255 down the lee side
    const o = 256 - s;
    LENS[k] = Math.min(255, (o * o * 255) >> 16);
  }
}

// how dense a lens is by how far you are across it from the top (0) to the bottom (255): thin at both edges
const BELL = new Uint8Array(256);
for (let u = 0; u < 256; u++) {
  const e = (u - 128) * 2; // -256..254
  const e2 = (e * e) >> 8; // 0..256
  const e4 = (e2 * e2) >> 8;
  BELL[u] = clampi(255 - e4, 0, 255);
}

// a lens is thick in the middle and blunt at the tips, not a diamond: thickness TMAX * (0.65 * sqrt(x) + 0.35 * x)
const TMAX = 190; // thickest lens, Q4 LEDs
const RND = new Uint8Array(TMAX + 1);
{
  const isq = (n) => {
    let r = 0;
    while ((r + 1) * (r + 1) <= n) r++;
    return r;
  };
  for (let t = 0; t <= TMAX; t++) {
    const x = (t * 65536) / TMAX | 0; // 0..65536
    const sx = isq(x * 65536); // sqrt(x), 0..65536
    RND[t] = Math.min(TMAX, (TMAX * ((sx * 166 + x * 90) >> 8)) >> 16);
  }
}

// a lens is a stack of thin plates: the density dips a little between three of them from top to bottom
const PLATE = new Uint8Array(256);
for (let u = 0; u < 256; u++) {
  const p = (u * 3) & 255;
  const tri = p < 128 ? p * 2 : (255 - p) * 2; // 0..254
  PLATE[u] = 255 - ((tri * 34) >> 8);
}

// the bell and the plates together
const BP = new Uint8Array(256);
for (let u = 0; u < 256; u++) BP[u] = (BELL[u] * PLATE[u]) >> 8;

// 65536 / thickness, for turning a row inside a lens into 0..255 across it
const RCP = new Int32Array(256);
for (let t = 1; t < 256; t++) RCP[t] = Math.floor(65536 / t);

// streaks: value noise stretched along the wind, three scales, wrapping every 256 LEDs by 64 rows
const FIB = new Uint8Array(64 * 256);
{
  const vn = (cw, ch, seed, x, y) => {
    const nx = 256 / cw, ny = 64 / ch;
    const ix = (x / cw) | 0, iy = (y / ch) | 0;
    const fx = ((x % cw) * 256) / cw | 0, fy = ((y % ch) * 256) / ch | 0;
    const sx = SM[fx];
    const a = hsh(ix % nx + seed, iy % ny), b = hsh((ix + 1) % nx + seed, iy % ny);
    const c = hsh(ix % nx + seed, (iy + 1) % ny), d = hsh((ix + 1) % nx + seed, (iy + 1) % ny);
    const top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
    return top + (((bot - top) * fy) >> 8);
  };
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 256; x++) {
      const a = vn(32, 4, 11, x, y), b = vn(16, 2, 53, x, y), c = vn(8, 1, 97, x, y);
      const f = (a * 5 + b * 3 + c * 2) / 10 | 0;
      FIB[y * 256 + x] = clampi(((f - 128) * 17 >> 3) + 128, 0, 255);
    }
  }
}

// a pastel spectrum for the pearl layers: pink, gold, green, cyan, blue, violet and round again
const PAL = new Uint8Array(256 * 3);
{
  const tri = (p) => {
    p &= 255;
    return p < 128 ? p * 2 : (255 - p) * 2;
  };
  for (let i = 0; i < 256; i++) {
    PAL[i * 3] = 80 + ((tri(i) * 175) >> 8);
    PAL[i * 3 + 1] = 80 + ((tri(i + 85) * 175) >> 8);
    PAL[i * 3 + 2] = 80 + ((tri(i + 170) * 175) >> 8);
  }
}

// the ridge: a big peak, a lesser one and a far range behind them, each 0..255 and smoothed
const PEAK = new Uint8Array(W), FAR = new Uint8Array(W);
{
  const raw = new Int32Array(W + 4), far = new Int32Array(W + 4);
  for (let x = 0; x < W + 4; x++) {
    const xx = x - 2;
    const d1 = xx < 24 ? 24 - xx : xx - 24;
    const d2 = xx < 52 ? 52 - xx : xx - 52;
    const d3 = xx < 6 ? 6 - xx : xx - 6;
    const a = clampi(255 - d1 * 9, 0, 255);
    const b = clampi(176 - d2 * 11, 0, 255);
    const c = clampi(110 - d3 * 9, 0, 255);
    raw[x] = Math.max(a, b, c) + (hsh(xx, 77) >> 3) - 14;
    const e1 = xx < 42 ? 42 - xx : xx - 42;
    const e2 = xx < 12 ? 12 - xx : xx - 12;
    far[x] = Math.max(clampi(200 - e1 * 7, 0, 255), clampi(150 - e2 * 8, 0, 255)) + (hsh(xx, 31) >> 3) - 10;
  }
  for (let x = 0; x < W; x++) {
    PEAK[x] = clampi((raw[x + 1] + raw[x + 2] * 2 + raw[x + 3]) >> 2, 0, 255);
    FAR[x] = clampi((far[x + 1] + far[x + 2] * 2 + far[x + 3]) >> 2, 0, 255);
  }
}
// a few lit windows at the foot of the range
const VLX = [5, 11, 14, 31, 37, 44, 52, 58];
const VLY = [124, 122, 125, 123, 125, 121, 124, 122];
// the stars, in the top 60 rows, row by row: the column of each, and 1 + the way it twinkles
const STARX = [], STARK = [];
const STARI = new Int16Array(61); // where each row's stars start in the lists
for (let y = 0; y < 60; y++) {
  STARI[y] = STARX.length;
  for (let x = 0; x < W; x++) {
    const h = hsh(x * 3 + 1, y * 5 + 2);
    if (h > 253) {
      STARX.push(x);
      STARK.push(1 + (h & 3));
    }
  }
}
STARI[60] = STARX.length;

// ---------------------------------------------------------------- layers
const YC = [90, 77, 64, 51, 39, 26, 13]; // where each layer rests
const LAMM = [256, 328, 214, 371, 288, 246, 409]; // each layer's wavelength against the first, Q8
const AB = [300, 310, 320, 330, 340, 250, 260]; // how hard the wave lifts each layer, Q4 LEDs
const DEF = [150, 135, 120, 105, 90, 52, 46]; // how far a layer is from saturation, Q4 LEDs
const PH0 = [300, 2100, 1100, 3300, 700, 2500, 1700]; // where each layer's wave starts, of 4096
const DRIFT = [5, -3, 4, -6, 3, 7, -5]; // how fast each wave creeps, Q32 steps a microsecond
const SPD = [34, 40, 46, 52, 58, 70, 82]; // how fast the streaks cross, Q24 LEDs a microsecond

// the sky by row, twilight and night, 7 keys from the top to the bottom of the panel
const TWR = new Uint8Array(H), TWG = new Uint8Array(H), TWB = new Uint8Array(H);
const NTR = new Uint8Array(H), NTG = new Uint8Array(H), NTB = new Uint8Array(H);
{
  const KY = [0, 28, 56, 78, 92, 104, 116, 127];
  const tr = [6, 12, 24, 44, 120, 236, 255, 110], tg = [10, 22, 52, 92, 120, 128, 120, 40], tb = [38, 84, 128, 146, 128, 64, 30, 20];
  const nr = [1, 2, 4, 8, 12, 16, 18, 8], ng = [2, 3, 6, 8, 10, 12, 12, 6], nb = [8, 12, 20, 26, 26, 22, 18, 10];
  for (let y = 0; y < H; y++) {
    let k = 0;
    while (k < 6 && y >= KY[k + 1]) k++;
    const t = ((y - KY[k]) * 256) / (KY[k + 1] - KY[k]) | 0;
    TWR[y] = tr[k] + (((tr[k + 1] - tr[k]) * t) >> 8);
    TWG[y] = tg[k] + (((tg[k + 1] - tg[k]) * t) >> 8);
    TWB[y] = tb[k] + (((tb[k + 1] - tb[k]) * t) >> 8);
    NTR[y] = nr[k] + (((nr[k + 1] - nr[k]) * t) >> 8);
    NTG[y] = ng[k] + (((ng[k + 1] - ng[k]) * t) >> 8);
    NTB[y] = nb[k] + (((nb[k + 1] - nb[k]) * t) >> 8);
  }
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false, wq: 128, mq: 128, rq: 128, dq: 136,
    wph: new Uint32Array(NL), adv: new Uint32Array(NL),
    br: new Uint32Array(NL), tc: 0, tS: 0x5a000000, evs: 61000000, evm: 39000000, mcnt: 0,
    thq: new Int32Array(NL * W), top16: new Int32Array(NL * W), bot16: new Int32Array(NL * W), phs: new Int32Array(NL * W),
    ridge: new Int32Array(W), far: new Int32Array(W),
    ry0: new Int32Array(NL * W), ry1: new Int32Array(NL * W), xs: new Int32Array(NL), xe: new Int32Array(NL), rb: new Int32Array(W), gb: new Int32Array(W), bb: new Int32Array(W),
    skr: new Int32Array(H), skg: new Int32Array(H), skb: new Int32Array(H),
    lcr: new Int32Array(H), lcg: new Int32Array(H), lcb: new Int32Array(H), lit: new Int32Array(H), glo: new Int32Array(H),
  };
}

export function setup(params) {
  params.st = newState();
  for (let i = 0; i < NL; i++) {
    params.st.wph[i] = (PH0[i] << 20) >>> 0;
    params.st.adv[i] = (i * 0x23456789) >>> 0;
    params.st.br[i] = (i * 0x1d2a3b4c) >>> 0;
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
  st.wq = Math.floor((v0 + 1) * 128 + 0.5);
  st.mq = Math.floor(v1 * 64 + 0.5);
  st.rq = Math.floor((v2 + 1) * 128 + 0.5);
  st.dq = Math.floor((v3 + 1) * 128 + 0.5);
  const us = Math.round(dt * 1e6);
  const wind = 90 + (st.wq >> 1); // streak speed, 90..218 of 256
  for (let i = 0; i < NL; i++) {
    st.wph[i] = (st.wph[i] + Math.imul(us, DRIFT[i] * 12)) >>> 0;
    st.adv[i] = (st.adv[i] + Math.imul(us, (SPD[i] * wind) >> 8)) >>> 0;
    st.br[i] = (st.br[i] + Math.imul(us, 90 + i * 23)) >>> 0;
  }
  st.tc = (st.tc + Math.imul(us, 311)) >>> 0;
  st.tS = (st.tS + Math.imul(us, 3000)) >>> 0;
  st.evs += us; // a swell every 97 s
  if (st.evs >= 97000000) st.evs -= 97000000;
  st.evm += us; // a falling star every 41 s
  if (st.evm >= 41000000) {
    st.evm -= 41000000;
    st.mcnt = (st.mcnt + 1) & 255;
  }
  st.init = true;
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const wq = st.wq, mq = st.mq, rq = st.rq, dq = st.dq;
  // every 97 s the wave swells for 14 s: the lenses thicken, rise and the pearl clouds flare
  const sg = st.evs < 14000000 ? SIN[((st.evs / 54688) | 0) << 3] >> 6 : 0; // 0..255

  // ---- the shadow of the Earth climbs the sky as the sun sinks: rows above it are in sunlight
  const ST = 128 - ((dq * 100) >> 8) - ((dq * dq * 52) >> 16);
  const dsky = clampi(((dq - 40) * 256) / 216 | 0, 0, 256); // twilight to night
  const hw = clampi(256 - ((dq * 3) >> 1), 0, 256); // the glow on the horizon
  for (let y = 0; y < H; y++) {
    const q = ST - y; // rows above the shadow line
    st.lit[y] = clampi((q * 256) / 12 | 0, 0, 256);
    // the colour of the light on a cloud: deep orange at the shadow line, gold, then white up high
    let r, g, b;
    if (q <= 0) {
      r = 90; g = 30; b = 60;
    } else if (q < 14) {
      const t = (q * 256) / 14 | 0;
      r = 255; g = 60 + ((t * 70) >> 8); b = 30 + ((t * 20) >> 8);
    } else if (q < 46) {
      const t = ((q - 14) * 256) / 32 | 0;
      r = 255; g = 130 + ((t * 80) >> 8); b = 50 + ((t * 100) >> 8);
    } else {
      const t = clampi(((q - 46) * 256) / 60 | 0, 0, 256);
      r = 255 - ((t * 20) >> 8); g = 210 + ((t * 25) >> 8); b = 150 + ((t * 105) >> 8);
    }
    st.lcr[y] = r; st.lcg[y] = g; st.lcb[y] = b;
    // the warm light the horizon sends up under the low clouds
    st.glo[y] = (hw * clampi(((y - 36) * 256) / 70 | 0, 0, 256)) >> 8;
    // damp air hazes the lower sky, and the haze goes out with the light
    const mist = (((mq * clampi(((y - 56) * 256) / 60 | 0, 0, 256)) >> 8) * (288 - dsky)) >> 8;
    st.skr[y] = TWR[y] + (((NTR[y] - TWR[y]) * dsky) >> 8) + ((mist * 30) >> 8);
    st.skg[y] = TWG[y] + (((NTG[y] - TWG[y]) * dsky) >> 8) + ((mist * 36) >> 8);
    st.skb[y] = TWB[y] + (((NTB[y] - TWB[y]) * dsky) >> 8) + ((mist * 46) >> 8);
  }

  // ---- the ridge
  const rr = 14 + ((rq * 26) >> 8);
  let fMin = H, rMin = H; // the first rows either range reaches
  for (let x = 0; x < W; x++) {
    st.ridge[x] = 16 * 118 - ((rr * 16 * PEAK[x]) >> 8); // Q4 LEDs
    st.far[x] = 16 * 113 - ((((rr >> 1) + 10) * 16 * FAR[x]) >> 8);
    if ((st.far[x] >> 4) < fMin) fMin = st.far[x] >> 4;
    if ((st.ridge[x] >> 4) < rMin) rMin = st.ridge[x] >> 4;
  }

  // ---- the layers: for every column, where the lens is and how thick
  const lamBase = 14 * 16 + ((wq * 62 * 16) >> 8); // Q4 LEDs
  const rf = 80 + ((rq * 176) >> 8); // how hard the ridge lifts, Q8
  const mo = ((mq * 180) >> 8) + ((sg * 44) >> 8); // moisture, Q4 LEDs, and the swell
  for (let i = 0; i < NL; i++) {
    const lam = (lamBase * LAMM[i]) >> 8; // Q4 LEDs
    const k8 = Math.floor(16777216 / lam); // phase per LED, Q8 of 4096ths of a turn
    const ph = st.wph[i] >>> 20;
    const bs = SIN[(st.br[i] >>> 20) & 4095];
    const A = (((((((AB[i] * rf) >> 8) * (256 + (bs >> 8))) >> 8) * (256 + ((sg * 110) >> 8))) >> 8) * (192 + (wq >> 1))) >> 8;
    const arch = AB[i] >> 4;
    const mi = i < 5 ? mo : mo >> 2;
    const o = i * W;
    const yc16 = YC[i] * 16;
    let xs = W, xe = -1; // the first and last column with any cloud in it
    for (let x = 0; x < W; x++) {
      const th = (((k8 * (x - 32)) >> 8) + ph) & 4095;
      st.phs[o + x] = th;
      const lk = th >> 4;
      let T = ((LENS[lk] * A) >> 8) + mi - DEF[i];
      if (T > TMAX) T = TMAX;
      if (T < 0) T = 0;
      if (T > 0 && lk > 80) {
        // the lee tail frays into strands that the wind carries off: thinner between them, never cut
        const nz = FIB[((i * 9 + 5) & 63) * 256 + ((x - (st.adv[i] >>> 24)) & 255)];
        const wm = (lk < 150 ? lk - 80 : 70) * 2; // 0..140
        T = (T * (256 - wm + ((nz * wm) >> 7))) >> 8;
        if (T > TMAX) T = TMAX;
      }
      T = RND[T];
      st.thq[o + x] = T;
      if (T > 0) {
        if (x < xs) xs = x;
        xe = x;
      }
      const eta = (SIN[(th + 1024) & 4095] * arch) >> 14;
      const c = yc16 - eta;
      st.top16[o + x] = c - ((T * 158) >> 8); // the top is a dome and the underside is flatter
      st.bot16[o + x] = c + ((T * 98) >> 8);
      // the rows this column's cloud (and a pearl lens's glow) can touch; none where there is no cloud
      if (T > 0) {
        st.ry0[o + x] = (st.top16[o + x] - (i >= 5 ? 64 : 0)) >> 4;
        st.ry1[o + x] = (st.bot16[o + x] + (i >= 5 ? 48 : 15)) >> 4;
      } else {
        st.ry0[o + x] = 1;
        st.ry1[o + x] = 0;
      }
    }
    st.xs[i] = xs;
    st.xe[i] = xe;
  }

  // ---- paint
  const starS = clampi(30 + ((dq * 150) >> 8), 0, 255);
  // a thin moon comes up behind the clouds when the night is deep, and lights them silver
  const mst = clampi(((dq - 165) * 256) / 65 | 0, 0, 256);
  const mx16 = 47 * 16, my16 = (30 - ((mst * 10) >> 8)) * 16;
  // a falling star: 1.1 s every 41 s, down one side of the sky
  const mOn = st.evm < 1100000;
  let mbx0 = 0, mbx1 = -1, mby0 = 0, mby1 = -1, mEnv = 0;
  const mpx = [0, 0, 0, 0, 0, 0, 0, 0], mpy = [0, 0, 0, 0, 0, 0, 0, 0];
  if (mOn) {
    const t = (st.evm / 4297) | 0; // 0..255 over the fall
    const dirx = hsh(st.mcnt, 3) & 1 ? 1 : -1;
    const tx = dirx * 26 * 16, ty = 14 * 16;
    const hx = (12 + (hsh(st.mcnt, 1) % 40)) * 16 + ((tx * t) >> 8);
    const hy = (3 + (hsh(st.mcnt, 2) % 22)) * 16 + ((ty * t) >> 8);
    let xa = hx, xb = hx, ya = hy, yb = hy;
    for (let k = 0; k < 8; k++) {
      mpx[k] = hx - ((tx * k * 14) >> 8);
      mpy[k] = hy - ((ty * k * 14) >> 8);
      if (mpx[k] < xa) xa = mpx[k];
      if (mpx[k] > xb) xb = mpx[k];
      if (mpy[k] < ya) ya = mpy[k];
      if (mpy[k] > yb) yb = mpy[k];
    }
    mbx0 = (xa >> 4) - 2; mbx1 = (xb >> 4) + 2; mby0 = (ya >> 4) - 2; mby1 = (yb >> 4) + 2;
    mEnv = (t < 32 ? t * 8 : t > 224 ? (255 - t) * 8 : 255) * (starS + 70) >> 8;
  }
  const rb = st.rb, gb = st.gb, bb = st.bb;
  const tSq = st.tS >>> 20;
  const tcq = st.tc >>> 26;
  for (let y = 0; y < H; y++) {
    const lt = st.lit[y];
    const gl = st.glo[y];
    const y16 = y << 4;
    const sr = st.skr[y], sgc = st.skg[y], sbc = st.skb[y];
    for (let x = 0; x < W; x++) {
      rb[x] = sr; gb[x] = sgc; bb[x] = sbc;
    }
    // stars
    for (let k = STARI[y < 60 ? y : 60]; k < STARI[y < 60 ? y + 1 : 60]; k++) {
      const x = STARX[k];
      const tw = 150 + (SIN[(tSq * STARK[k] + x * 97 + y * 53) & 4095] >> 7);
      const s = (starS * tw) >> 8;
      rb[x] += s >> 1; gb[x] += s >> 1; bb[x] += s;
    }
    // the falling star
    if (mOn && y >= mby0 && y <= mby1) {
      for (let x = mbx0 < 0 ? 0 : mbx0; x <= mbx1 && x < W; x++) {
        let w = 0;
        for (let k = 0; k < 8; k++) {
          const dx = x * 16 + 8 - mpx[k], dy = y * 16 + 8 - mpy[k];
          const d2 = dx * dx + dy * dy;
          if (d2 < 576) {
            const wk = (((576 - d2) * (256 - k * 30)) >> 9) * mEnv >> 8;
            if (wk > w) w = wk;
          }
        }
        if (w > 255) w = 255;
        rb[x] += ((250 - rb[x]) * w) >> 8; gb[x] += ((246 - gb[x]) * w) >> 8; bb[x] += ((236 - bb[x]) * w) >> 8;
      }
    }
    // the moon
    if (mst > 0 && y > 8 && y < 52) {
      for (let x = 32; x < W; x++) {
        const dx = x * 16 + 8 - mx16, dy = y * 16 + 8 - my16;
        const d2 = dx * dx + dy * dy;
        if (d2 < 50176) {
          const h = (((50176 - d2) >> 9) * mst) >> 8; // the haze round the moon
          rb[x] += (h * 3) >> 4; gb[x] += (h * 4) >> 4; bb[x] += (h * 6) >> 4;
          const c1 = clampi(128 + (((6889 - d2) * 205) >> 11), 0, 255);
          if (c1 > 0) {
            // a crescent: the disc less a second disc pushed toward the lit side
            const ex = dx - 40, ey = dy + 20;
            const c2 = clampi(128 + (((5476 - (ex * ex + ey * ey)) * 205) >> 11), 0, 255);
            const cc = (((c1 * (256 - c2)) >> 8) * mst) >> 8;
            rb[x] += ((236 - rb[x]) * cc) >> 8; gb[x] += ((238 - gb[x]) * cc) >> 8; bb[x] += ((226 - bb[x]) * cc) >> 8;
          }
        }
      }
    }
    // the layers, the far ones first; the ones that reach this row are next to each other
    for (let i = 0; i < NL; i++) {
      const yc = YC[i];
      if (y < yc - 11 || y > yc + 11) continue;
      const xe = st.xe[i];
      for (let x = st.xs[i]; x <= xe; x++) {
        const o = i * W + x;
        if (y < st.ry0[o] || y > st.ry1[o]) continue;
        const T = st.thq[o];
        const t16 = st.top16[o], b16 = st.bot16[o];
        const lo = y16 > t16 ? y16 : t16;
        const hi = y16 + 16 < b16 ? y16 + 16 : b16;
        const ov = hi - lo;
        if (ov <= 0) {
          if (i >= 5) {
            // a soft glow round a pearl lens, only a few rows deep
            const pc = y16 + 8;
            const dd = pc < t16 ? t16 - pc : pc - b16;
            if (dd < 40 && T > 12) {
              const hv = (((40 - dd) * (40 - dd)) >> 3) * (T > 120 ? 120 : T) >> 8;
              const hidx = ((st.phs[o] >> 3) - (st.adv[i] >>> 24) + tcq) & 255;
              const hl = (hv * lt) >> 8;
              rb[x] += ((((PAL[hidx * 3] * 150 + 255 * 100) >> 8) - rb[x]) * hl) >> 8;
              gb[x] += ((((PAL[hidx * 3 + 1] * 150 + 255 * 100) >> 8) - gb[x]) * hl) >> 8;
              bb[x] += ((((PAL[hidx * 3 + 2] * 150 + 255 * 100) >> 8) - bb[x]) * hl) >> 8;
            }
          }
          continue;
        }
        const tt = T > 255 ? 255 : T;
        let u = (((lo + hi) - 2 * t16) * RCP[tt]) >> 9;
        u = u < 0 ? 0 : u > 255 ? 255 : u;
        const xi = x * 256 - (st.adv[i] >>> 16); // Q8 LEDs, the streaks travel with the wind, left to right
        const xr = (xi >> 8) & 255, fr = xi & 255;
        const row = ((y + i * 17) & 63) * 256;
        const f0 = FIB[row + xr], f1 = FIB[row + ((xr + 1) & 255)];
        const f = f0 + (((f1 - f0) * fr) >> 8);
        const b0 = BP[u];
        let dens = ((b0 * (190 + ((f * 66) >> 8))) >> 8) + (b0 >> 3);
        dens = (dens * (ov * 16 > 255 ? 255 : ov * 16)) >> 8;
        if (dens > 255) dens = 255;
        if (dens < 6) continue;
        let cr, cg, cb;
        if (i < 5) {
          // lit from below by the low sun, in shadow otherwise
          const sh = (u * u) >> 8; // brighter toward the bottom of the lens
          const rim = u > 190 ? (u - 190) * 3 : 0; // a bright lower edge
          const li = ((86 + ((sh * 130) >> 8) + rim + ((f - 128) >> 1)) * lt) >> 8;
          const gg = (gl * sh) >> 8;
          cr = ((st.lcr[y] * li) >> 8) + ((gg * 150) >> 8) + 16;
          cg = ((st.lcg[y] * li) >> 8) + ((gg * 64) >> 8) + 13;
          cb = ((st.lcb[y] * li) >> 8) + ((gg * 28) >> 8) + 34;
          if (lt < 256) {
            // a cloud already in the Earth's shadow keeps a pale cool rim on its top, from the sky overhead
            const sk = u < 90 ? (((90 - u) * 3) * (256 - lt)) >> 8 : 0;
            const ml = (mst * (256 - lt)) >> 8; // moonlight on the part that sunlight has left
            const mb = (ml * (170 - (u >> 2))) >> 8;
            cr += ((sk * 70) >> 8) + ((mb * 44) >> 8);
            cg += ((sk * 92) >> 8) + ((mb * 52) >> 8);
            cb += ((sk * 134) >> 8) + ((mb * 70) >> 8);
          }
        } else {
          // mother-of-pearl: the colour runs smoothly across the lens and slowly along it, with a pale sheen
          const idx = ((st.phs[o] >> 3) - (st.adv[i] >>> 24) + (f >> 3) + (u >> 1) + tcq) & 255;
          const li = (((176 + (f >> 2)) * lt) >> 8) + ((mst * 64) >> 8) + ((sg * lt) >> 10);
          cr = (((PAL[idx * 3] * 190 + 255 * 66) >> 8) * li) >> 8;
          cg = (((PAL[idx * 3 + 1] * 190 + 255 * 66) >> 8) * li) >> 8;
          cb = (((PAL[idx * 3 + 2] * 190 + 255 * 66) >> 8) * li) >> 8;
        }
        rb[x] += ((cr - rb[x]) * dens) >> 8;
        gb[x] += ((cg - gb[x]) * dens) >> 8;
        bb[x] += ((cb - bb[x]) * dens) >> 8;
      }
    }
    // the far range, hazy, then the near ridge
    if (y >= fMin) {
      const hz = 256 - dsky;
      for (let x = 0; x < W; x++) {
        const fc = clampi(y16 + 16 - st.far[x], 0, 16) * 16; // how much of this LED the far range covers
        if (fc > 0) {
          const r = rb[x], g = gb[x], b = bb[x];
          const fr = 10 + ((r * 70) >> 8) + ((hz * 8) >> 8), fg = 12 + ((g * 70) >> 8) + ((hz * 6) >> 8), fb = 22 + ((b * 80) >> 8) + ((hz * 10) >> 8);
          rb[x] = r + (((fr - r) * fc) >> 8); gb[x] = g + (((fg - g) * fc) >> 8); bb[x] = b + (((fb - b) * fc) >> 8);
        }
      }
    }
    if (y >= rMin) {
      for (let x = 0; x < W; x++) {
        const rt = st.ridge[x];
        const mc = clampi(y16 + 16 - rt, 0, 16) * 16;
        if (mc > 0) {
          let mr = 2, mg = 3, mb = 6;
          if (y16 - rt < 32) {
            // the rim of the near ridge catches the glow on the horizon
            const rl = (hw * (256 - (y16 - rt) * 8)) >> 8;
            mr += (rl * 70) >> 8; mg += (rl * 28) >> 8; mb += (rl * 30) >> 8;
          }
          const r = rb[x], g = gb[x], b = bb[x];
          rb[x] = r + (((mr - r) * mc) >> 8); gb[x] = g + (((mg - g) * mc) >> 8); bb[x] = b + (((mb - b) * mc) >> 8);
        }
      }
    }
    // a few lit windows at the foot of the range
    if (y >= 118) {
      for (let k = 0; k < 8; k++) {
        if (VLY[k] === y) {
          const x = VLX[k];
          const tw = 150 + (SIN[(tSq * (1 + (k & 3)) + k * 517) & 4095] >> 7);
          rb[x] = 190 * tw >> 8; gb[x] = 120 * tw >> 8; bb[x] = 40 * tw >> 8;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const r = rb[x], g = gb[x], b = bb[x];
      if (r < 20 && g < 20 && b < 20) continue;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
