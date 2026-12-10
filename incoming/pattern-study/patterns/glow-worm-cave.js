// ===== Patternflow pattern =====
// Title:   Glow Worm Cave
// Family:  grotto
// Idea:    A boat drifts down a winding limestone cave at night under a ceiling of glow-worm lights that stream toward you out of the dark, each one lighting a pool of rock around it and hanging its reflection in the black river below, and now and then a noise runs through the cave as a sphere and the lights it passes go out one after another and come back in their own time.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the glow-worm caves of New Zealand and Australia (Arachnocampa, whose lanterns go out when the cave is startled, from memory); the lights sit on a hashed grid of cells in a pinhole projection of the ceiling, so the whole cave is a pure function of the clock; original, pattern round 391
// Round:   391
// ===============================
// @matrix 64x128
// @knobs Colony=-1..1, Hush=0..4, Stream=-1..1, Fed=0..1
//
// Knob 1: Colony. How many glow-worms the ceiling holds. At -1 about thirty sit far apart in dark rock; at 0 about a hundred and eighty; at 1 about three hundred and sixty pack the roof, each with a smaller pool of light.
// Knob 2: Hush. How quiet the colony is. At 0 every worm is lit and nothing frightens it; at 2 about a sixth are resting and a noise goes through about every twenty seconds; at 4 more than half are resting and a noise comes every five.
// Knob 3: Stream. How fast the river takes the boat. At -1 it barely moves and the water is a still black glass; at 0 it glides; at 1 the lights rush past and the reflections tear into streaks.
// Knob 4: Fed. How well fed the colony is. At 0 the worms are hungry, bright, with wide pools of lit rock; at 1 they are sated, small and dim.

const W = 64;
const H = 128;
const NPX = W * H;
const HZ = 72; // the horizon: where the ceiling and the river meet, far down the cave
const FXQ = 46 * 256; // focal length in LEDs, Q8
const ZMIN = 40; // nearest a light is drawn, in Q4 units (16 to a unit)
const ER = 150; // how far a noise carries, Q4
const HC = 176; // the ceiling's height over the boat at the middle of the cave, Q4
const EYE = 16; // the boat's eye over the water, Q4
// the lights sit in four layers of cells, each twice as far and twice as wide as the last, so that on the screen they are about as dense far away as near
const BZ = [40, 90, 190, 390, 740]; // where the layers meet, Q4; they cross-fade over a ninth of the distance
const BC = [9, 18, 36, 72]; // the width of a cell in each, Q4
// the pools of light on the roof are laid in a map half the size of the panel, with a cell of margin all round, and read back with bilinear weights
const LW = 32;
const LH = 36;
const LS = 34;
const LR = 38;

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

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b !== 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a light's pool of rock and its bright core, by squared distance over squared radius in 256ths
const HP = new Int32Array(257);
const CP = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  HP[t] = ((256 - t) * (256 - t)) >> 8;
  CP[t] = ((256 - t) * (256 - t) * (256 - t)) >> 16;
}

// a tile of rock, 64 by 64 texels, from three octaves of value noise folded into veins
const TEX = new Uint8Array(4096);
function vn(x, y, sh, s) {
  const cs = (1 << sh) - 1;
  const ix = x >> sh, iy = y >> sh;
  const fx = (x & cs) << (8 - sh), fy = (y & cs) << (8 - sh);
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const n = (64 >> sh) - 1;
  const a = hash(ix & n, iy & n, s) & 255, b = hash((ix + 1) & n, iy & n, s) & 255;
  const c = hash(ix & n, (iy + 1) & n, s) & 255, d = hash((ix + 1) & n, (iy + 1) & n, s) & 255;
  const top = a + (((b - a) * sx) >> 8), bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    const v = ((vn(x, y, 3, 41) * 5 + vn(x, y, 2, 42) * 3 + vn(x, y, 1, 43) * 2) / 10) | 0;
    let a = 128 + (((v - 128) * 5) >> 1);
    a = a < 0 ? 0 : a > 255 ? 255 : a;
    const k = Math.abs(vn(x, y, 3, 77) - 128);
    const c = k < 9 ? (9 - k) * 24 : 0;
    a -= c;
    TEX[y * 64 + x] = a < 0 ? 0 : a;
  }

// a light's colour in 1024 steps of how bright it is: green-cyan for the near ones, blue for the far
function grad(stops) {
  const out = new Int32Array(3072);
  for (let k = 0; k + 1 < stops.length; k++) {
    const a = stops[k], b = stops[k + 1];
    for (let i = a[0]; i <= b[0]; i++)
      for (let c = 0; c < 3; c++) out[i * 3 + c] = a[1 + c] + (((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0]) | 0);
  }
  return out;
}
const PG = grad([[0, 0, 0, 0], [60, 0, 10, 12], [200, 2, 70, 62], [450, 30, 190, 150], [750, 150, 250, 205], [1023, 235, 255, 240]]);
const PB = grad([[0, 0, 0, 0], [60, 0, 6, 16], [200, 4, 40, 110], [450, 40, 120, 230], [750, 150, 200, 255], [1023, 225, 240, 255]]);

// the glow of the far end of the cave, where there are too many lights to tell apart, and its reflection
const HAZE = new Int16Array(NPX);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x - 32, dy = y - HZ;
    HAZE[y * W + x] = (22000 / (200 + dx * dx * 5 + dy * dy * 10)) | 0;
  }

// the rock itself, seen faintly all over the ceiling: for each pixel above the horizon, how far ahead and how far across it lies on the arch of the roof, Q4
const AZ = new Int16Array(NPX);
const AX = new Int16Array(NPX);
for (let y = 0; y < HZ - 2; y++)
  for (let x = 0; x < W; x++) {
    const num = 2 * x + 1 - 64, den = 2 * (HZ - y) - 1;
    const R2 = ((num * num) << 16) / (den * den) | 0;
    const T = ((R2 >> 4) * HC) >> 5;
    if (T > 200000) continue;
    const s12 = isqrt((4096 + T) * 4096);
    const hh = (2 * HC * 4096) / (4096 + s12) | 0;
    AZ[y * W + x] = (hh * 92 / den) | 0;
    AX[y * W + x] = (num * hh / den) | 0;
  }

// where the axis of the cave runs sideways at distance zq, Q4: two slow bends
function bend(zq) {
  const a = (Math.imul(zq, 15) >>> 4) & 1023;
  const b = ((Math.imul(zq, 33) >>> 4) + 300) & 1023;
  return ((SIN[a] * 52) >> 14) + ((SIN[b] * 18) >> 14);
}

function newState() {
  return {
    built: false,
    seed: 0,
    tr: 0, tms: 0,
    zq: 0, zacc: 0, vq8: 176,
    p: 250, rcap: 2048, ivl: 20000, dks: 190, dzT: -15360, rh: 29, ampF: 250, ramp: 130, tl: 256, amb: 85, alq: 256,
    nextEv: 7000, evK: 0,
    evT: [-99999, -99999, -99999, -99999], evX: [0, 0, 0, 0], evZ: [0, 0, 0, 0], evH: [0, 0, 0, 0],
    ag: new Int16Array(NPX),
    ab: new Int16Array(NPX),
    hf: new Int32Array(LS * LR),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.zq = 4000 + (rnd() & 8191);
  st.tms = 20000 + (rnd() & 8191);
  st.nextEv = st.tms + 7000;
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
  const cq = Math.floor((k1 + 1) * 128);
  const hq = Math.floor(k2 * 64);
  const gq = Math.floor((k3 + 1) * 128);
  const fq = Math.floor(k4 * 256);
  st.p = 70 + ((cq * 400) >> 8);
  st.rcap = 2560 - ((cq * 1024) >> 8);
  st.vq8 = 64 + ((gq * gq * 448) >> 16);
  st.ramp = 60 + ((gq * 340) >> 8);
  st.ivl = hq === 0 ? 0 : 5000 + (((256 - hq) * (256 - hq) * 60000) >> 16);
  st.dks = 120 + ((hq * 136) >> 8);
  st.dzT = ((hq * hq * 6) >> 4) - 20480;
  st.rh = 50 - ((fq * 28) >> 8);
  st.ampF = 300 - ((fq * 220) >> 8);
  st.amb = 110 - ((fq * 55) >> 8);
  st.tl = 330 - ((fq * 190) >> 8);
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.zacc += st.vq8 * ms;
  const stp = Math.floor(st.zacc / 16000);
  st.zq += stp;
  st.zacc -= stp * 16000;
  // a noise starts somewhere ahead in the cave, at a time that is its own
  if (st.ivl > 0 && ((t - st.nextEv) | 0) >= 0) {
    let slot = 0;
    for (let e = 1; e < 4; e++) if (((t - st.evT[e]) | 0) > ((t - st.evT[slot]) | 0)) slot = e;
    st.evK++;
    const h = hash(st.evK, 7, 5 + st.seed);
    const z0 = st.zq + 140 + (h % 360);
    st.evT[slot] = t;
    st.evZ[slot] = z0;
    st.evX[slot] = bend(z0) + (((h >>> 10) & 127) - 64);
    st.evH[slot] = 24 + ((h >>> 17) & 63);
    st.nextEv = (t + (((st.ivl * (60 + (hash(st.evK, 9, 5 + st.seed) % 80))) / 100) | 0)) >>> 0;
  }
  if (st.ivl === 0) st.nextEv = (t + 3000) >>> 0;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ag = st.ag, ab = st.ab, hf = st.hf;
  ag.fill(0);
  ab.fill(0);
  hf.fill(0);
  const t = st.tms;
  const zq = st.zq;
  const seed = st.seed;
  const bc = bend(zq);
  const sl = (bend(zq + 16) - bend(zq - 16)) * 8; // how the axis is leaning where the boat is, Q8
  const wavePh = Math.imul(t, 1393) >>> 16;
  const rh = st.rh;

  // one light's pool of light on the roof, in the half-size map; the rock is laid over it afterwards
  function halo(sx, sy, R8, A) {
    const cx = sx >> 1, cy = sy >> 1, r = R8 >> 1;
    const S = (r * r) >> 8;
    const rcp = (16777216 / S) | 0;
    let x0 = (cx - r) >> 8, x1 = (cx + r) >> 8, y0 = (cy - r) >> 8, y1 = (cy + r) >> 8;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > LW - 1) x1 = LW - 1;
    if (y1 > LH - 1) y1 = LH - 1;
    for (let py = y0; py <= y1; py++) {
      const dy = py * 256 + 128 - cy;
      const dy2 = dy * dy;
      let i = (py + 1) * LS + x0 + 1;
      for (let px = x0; px <= x1; px++, i++) {
        const dx = px * 256 + 128 - cx;
        const d2 = (dx * dx + dy2) >> 8;
        if (d2 < S) hf[i] += (HP[(d2 * rcp) >> 16] * A) >> 8;
      }
    }
  }

  // one light's bright core, full size, in the two colour maps
  function core(sx, sy, rc8, coreA, wd) {
    const Sc = (rc8 * rc8) >> 8;
    const rcc = (16777216 / Sc) | 0;
    let x0 = (sx - rc8) >> 8, x1 = (sx + rc8) >> 8, y0 = (sy - rc8) >> 8, y1 = (sy + rc8) >> 8;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let py = y0; py <= y1; py++) {
      const dy = py * 256 + 128 - sy;
      const dy2 = dy * dy;
      for (let px = x0; px <= x1; px++) {
        const dx = px * 256 + 128 - sx;
        const d2 = (dx * dx + dy2) >> 8;
        if (d2 < Sc) {
          const v = (CP[(d2 * rcc) >> 16] * coreA) >> 8;
          if (v > 0) {
            const i = py * W + px;
            const g = (v * (256 - wd)) >> 8;
            ag[i] += g;
            ab[i] += v - g;
          }
        }
      }
    }
  }

  // the sticky thread a worm hangs below itself, with beads on it that catch its light, spread over two columns so that it slides smoothly
  function strand(sx, sy, len, wd, a, bph) {
    const cx = (sx - 128) >> 8, fr = (sx - 128) & 255;
    const cy = (sy - 128) >> 8, fy = (sy - 128) & 255;
    for (let k = 2; k <= len + 1; k++) {
      let v = (a * (256 - (((k - 1) * 256) / (len + 1) | 0))) >> 8;
      if (((k + bph) & 3) === 0) v += v >> 1;
      const g = (v * (256 - wd)) >> 8;
      const vb = v - g;
      for (let j = 0; j < 2; j++) {
        const py = cy + k + j;
        if (py < 0 || py >= H) continue;
        const wy = j ? fy : 256 - fy;
        for (let c = 0; c < 2; c++) {
          const px = cx + c;
          if (px < 0 || px >= W) continue;
          const wx = c ? fr : 256 - fr;
          const wgt = (wx * wy) >> 8;
          const i = py * W + px;
          ag[i] += (g * wgt) >> 8;
          ab[i] += (vb * wgt) >> 8;
        }
      }
    }
  }

  const evT = st.evT;
  let alSum = 0, alWt = 0;
  for (let bd = 0; bd < 4; bd++) {
    const cw = BC[bd];
    const zlo = BZ[bd], zhi = BZ[bd + 1];
    const wlo = bd ? (zlo / 9) | 0 : 8, whi = bd < 3 ? (zhi / 9) | 0 : 40;
    const iz0 = Math.floor((zq + zlo - wlo) / cw), iz1 = Math.floor((zq + zhi + whi) / cw);
    const nx = ((((9 * (zhi + whi)) / 10) | 0) + 70) / cw | 0;
    for (let iz = iz0; iz <= iz1; iz++)
      for (let ix = -nx; ix <= nx; ix++) {
        // the roof is patchy: some stretches are crowded and some bare
        const pf = 120 + (((hash(ix >> 1, iz >> 1, seed + 5 + bd) & 255) * 136) >> 8);
        for (let s = 0; s < 3; s++) {
          const h = hash(ix, iz, seed + s * 977 + bd * 131);
          let thr = ((st.p - s * 128) * pf) >> 8;
          thr = thr > 256 ? 256 : thr;
          let ap = (thr - (h & 255)) * 12;
          if (ap <= 0) continue;
          if (ap > 256) ap = 256;
          const Z = iz * cw + ((((h >>> 16) & 255) * cw) >> 8);
          const zr = Z - zq;
          if (zr < ZMIN) continue;
          // across the seam between two layers one fades out as the other fades in
          let la = bd ? (zr - (zlo - wlo)) * 256 / (2 * wlo) : (zr - ZMIN) * 256 / 16;
          la = la < 0 ? 0 : la > 256 ? 256 : la | 0;
          let lb = (zhi + whi - zr) * 256 / (2 * whi);
          lb = lb < 0 ? 0 : lb > 256 ? 256 : lb | 0;
          const lod = (la * lb) >> 8;
          if (lod === 0) continue;
          const X = ix * cw + ((((h >>> 8) & 255) * cw) >> 8);
          const hq = HC - ((X * X) >> 7) + ((((h >>> 24) & 255) - 128) * 13 >> 7);
          if (hq < 10) continue;
          const bz = bend(Z);
          const xr = X + bz - bc - ((sl * zr) >> 8);
          const sx = 8192 + ((FXQ * xr / zr) | 0);
          let R8 = (rh * FXQ / zr) | 0;
          R8 = R8 > st.rcap ? st.rcap : R8 < 512 ? 512 : R8;
          if (sx + R8 < 0 || sx - R8 > W * 256) continue;
          const sy = HZ * 256 - ((FXQ * hq / zr) | 0);
          if (sy + R8 < 0) continue;
          const h2 = hash(ix, iz, seed + 3 + s * 977 + bd * 131);
          const base = 150 + (h2 & 127);
          const m = 2600 + ((h2 >>> 7) & 4095);
          const ph = ((Math.imul(t, m) >>> 16) + ((h2 >>> 19) & 1023)) & 1023;
          const wph = (wavePh + Z * 3) & 1023;
          const f = 176 + ((SIN[ph] * 40 + SIN[wph] * 40) >> 14);
          // the noises: each one is a sphere that grows through the cave, and a light it has passed is out for a while
          const h3 = hash(ix, iz, seed + 9 + s * 977 + bd * 131);
          // some of the colony rests, each worm on its own slow turn
          let al = (SIN[((Math.imul(t, 700 + ((h3 & 31) << 4)) >>> 16) + (h3 >>> 18)) & 1023] - st.dzT) >> 4;
          al = al < 0 ? 0 : al > 256 ? 256 : al;
          const Xw = X + bz;
          for (let e = 0; e < 4; e++) {
            const age = (t - evT[e]) | 0;
            if (age < 0 || age > 24000) continue;
            const dx = Xw - st.evX[e], dz = Z - st.evZ[e], dh = hq - st.evH[e];
            const d = isqrt(dx * dx + dz * dz + dh * dh);
            if (d >= ER) continue;
            const u = age - ((d * 1000) >> 7);
            if (u < 0) continue;
            const dark = ((2500 + ((h3 >>> 5) & 8191)) * st.dks) >> 8;
            let ae = 256;
            if (u < 160) ae = 256 - ((u * 205) >> 7);
            else if (u < 160 + dark) ae = 0;
            else if (u < 160 + dark + 2400) {
              const r = ((u - 160 - dark) * 109) >> 10;
              ae = (r * r * (768 - 2 * r)) >> 16;
            }
            // the noise dies away toward the edge of its sphere, and a worm it reaches never goes quite out
            if (d > 100) ae = 256 - (((256 - ae) * ((ER - d) * 5)) >> 8);
            ae = ae < 44 ? 44 : ae;
            al = (al * ae) >> 8;
          }
          alSum += al * lod;
          alWt += lod;
          if (al === 0) continue;
          const ZA = 256 - ((zr * 100) >> 10);
          let amp = (base * f) >> 8;
          amp = (amp * ZA) >> 8;
          amp = (amp * lod) >> 8;
          amp = (amp * al) >> 8;
          amp = (amp * ap) >> 8;
          amp = (amp * st.ampF) >> 8;
          let wd = (zr - 80) >> 1;
          wd = wd < 0 ? 0 : wd > 256 ? 256 : wd;
          let rc8 = (3 * FXQ / zr) | 0;
          rc8 = rc8 < 280 ? 280 : rc8 > 800 ? 800 : rc8;
          halo(sx, sy, R8, (amp * 3) >> 2);
          core(sx, sy, rc8, amp * 5, wd);
          const tlen = (FXQ * (((st.tl * (10 + ((h2 >>> 29) << 1))) >> 8)) / zr) >> 8;
          if (tlen >= 3) strand(sx, sy, tlen > 24 ? 24 : tlen, wd, (amp >> 1) + 70, (h2 >>> 3) & 3);
        }
      }
  }

  // the rock is lit by the colony, so it goes dark when the worms do: how many of them are lit, smoothed
  const alAvg = alWt > 0 ? (alSum / alWt) | 0 : 256;
  st.alq += (alAvg - st.alq) >> 3;
  const aml = 64 + ((st.alq * 192) >> 8);
  // the roof, one pass: the pools of light read back from the half-size map, the rock tile laid over them in perspective and carried by as the boat goes, a little light on the rock from everything, and the glow at the far end
  for (let y = 0; y < HZ; y++) {
    const lrow = ((y >> 1) + 1) * LS + 1;
    const m = y & 1 ? LS : -LS;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const li = lrow + (x >> 1);
      const n = x & 1 ? 1 : -1;
      let lt = (9 * hf[li] + 3 * hf[li + n] + 3 * hf[li + m] + hf[li + n + m]) >> 4;
      if (lt > 160) lt = 160 + ((lt - 160) >> 1);
      const z = AZ[i];
      let a = ag[i];
      let b = ab[i] + ((HAZE[i] * aml) >> 8);
      if (z !== 0 && z <= 300) {
        const tx = TEX[((((zq + z) >> 3) & 63) << 6) | (((AX[i] + 640) >> 3) & 63)];
        const fz = z > 200 ? ((300 - z) * 256) / 100 | 0 : 256;
        a += (((tx * fz * st.amb) >> 16) * aml) >> 8;
        if (lt > 0) {
          const v = (lt * (24 + ((tx * 232) >> 8))) >> 8;
          let wd = ((z - 60) * 21) >> 4;
          wd = wd < 0 ? 0 : wd > 256 ? 256 : wd;
          const g = (v * (256 - wd)) >> 8;
          a += g;
          b += v - g;
        }
      } else if (lt > 0) b += (lt * 140) >> 8;
      ag[i] = a;
      ab[i] = b;
    }
  }
  // the river: the roof upside down, shaken sideways and a little up and down by two sets of ripples
  for (let y = HZ + 1; y < H; y++) {
    const k = y - HZ;
    const ph0 = ((Math.imul(t, 3011) >>> 16) + y * 53) & 1023;
    const ph1 = ((Math.imul(t, 1721) >>> 16) - y * 29 + 400) & 1023;
    const rf = 200 - ((k * 100) >> 6);
    for (let x = 0; x < W; x++) {
      const dx = ((SIN[(ph0 + x * 17) & 1023] + SIN[(ph1 + x * 9) & 1023]) * st.ramp) >> 22;
      const dy = (SIN[(ph1 + x * 21) & 1023] * st.ramp) >> 24;
      const sy = HZ - ((k * 15) >> 4) + dy, sx = x + dx;
      if (sy < 0 || sy >= HZ || sx < 0 || sx >= W) continue;
      const j = sy * W + sx;
      const i = y * W + x;
      ag[i] = (ag[j] * rf) >> 8;
      ab[i] = (ab[j] * rf) >> 8;
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let a = ag[i], b = ab[i];
      if ((a | b) < 24) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      a = a > 1023 ? 1023 : a;
      b = b > 1023 ? 1023 : b;
      let r = PG[a * 3] + PB[b * 3];
      let g = PG[a * 3 + 1] + PB[b * 3 + 1];
      let bl = PG[a * 3 + 2] + PB[b * 3 + 2];
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      bl = bl > 255 ? 255 : bl;
      display.setPixel(x, y, r, g, bl);
    }
}
