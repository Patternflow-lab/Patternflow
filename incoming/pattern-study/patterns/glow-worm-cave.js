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
// Knob 1: Colony. How many glow-worms the ceiling holds. At -1 a few dozen sit far apart in dark rock; at 0 about a hundred and twenty; at 1 they pack the roof in clouds and chains.
// Knob 2: Hush. How often the cave is startled. At 0 nothing ever frightens the colony; at 2 a noise goes through about every twenty seconds; at 4 one comes every five and the dark has hardly lifted before the next.
// Knob 3: Stream. How fast the river takes the boat. At -1 it barely moves and the water is a still black glass; at 0 it glides; at 1 the lights rush past and the reflections tear into streaks.
// Knob 4: Fed. How well fed the colony is. At 0 the worms are hungry, bright, with wide pools of lit rock; at 1 they are sated, small and dim.

const W = 64;
const H = 128;
const NPX = W * H;
const HZ = 72; // the horizon: where the ceiling and the river meet, far down the cave
const FXQ = 46 * 256; // focal length in LEDs, Q8
const ZMIN = 40; // nearest a light is drawn, in Q4 units (16 to a unit)
const HC = 176; // the ceiling's height over the boat at the middle of the cave, Q4
const EYE = 16; // the boat's eye over the water, Q4
// the lights sit in four layers of cells, each twice as far and twice as wide as the last, so that on the screen they are about as dense far away as near
const BZ = [40, 90, 190, 390, 740]; // where the layers meet, Q4; they cross-fade over a ninth of the distance
const BC = [9, 18, 36, 72]; // the width of a cell in each, Q4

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
    p: 250, ivl: 20000, dks: 190, rh: 29, ampF: 250, ramp: 130, tl: 256, amb: 60, alq: 256,
    nextEv: 7000, evK: 0,
    evT: [-99999, -99999, -99999, -99999], evX: [0, 0, 0, 0], evZ: [0, 0, 0, 0], evH: [0, 0, 0, 0],
    ag: new Int16Array(NPX),
    ab: new Int16Array(NPX),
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
  st.p = 40 + ((cq * 420) >> 8);
  st.vq8 = 64 + ((gq * gq * 448) >> 16);
  st.ramp = 60 + ((gq * 340) >> 8);
  st.ivl = hq === 0 ? 0 : 5000 + (((256 - hq) * (256 - hq) * 60000) >> 16);
  st.dks = 120 + ((hq * 136) >> 8);
  st.rh = 46 - ((fq * 22) >> 8);
  st.ampF = 256 - ((fq * 110) >> 8);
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
  const ag = st.ag, ab = st.ab;
  ag.fill(0);
  ab.fill(0);
  const t = st.tms;
  const zq = st.zq;
  const seed = st.seed;
  const bc = bend(zq);
  const sl = (bend(zq + 16) - bend(zq - 16)) * 8; // how the axis is leaning where the boat is, Q8
  const wavePh = Math.imul(t, 1393) >>> 16;
  const rh = st.rh;

  // one light's core and its pool of rock, put in the two colour maps; ys is how far its picture is stretched down, 256 for none
  function splat(sx, sy, R8, rc8, ys, haloA, coreA, wd, u0, v0, stp, rock) {
    const S = (R8 * R8) >> 8;
    const rcp = (16777216 / S) | 0;
    const Sc = (rc8 * rc8) >> 8;
    const rcc = (16777216 / Sc) | 0;
    const ry8 = ((R8 * 256) / ys) | 0;
    let y0 = (sy - ry8) >> 8, y1 = (sy + ry8) >> 8, x0 = (sx - R8) >> 8, x1 = (sx + R8) >> 8;
    if (y0 < 0) y0 = 0;
    if (x0 < 0) x0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x1 > W - 1) x1 = W - 1;
    for (let py = y0; py <= y1; py++) {
      const dy = py * 256 + 128 - sy;
      const dys = (dy * ys) >> 8;
      const dy2 = dys * dys;
      for (let px = x0; px <= x1; px++) {
        const dx = px * 256 + 128 - sx;
        const d2 = (dx * dx + dy2) >> 8;
        let v = 0;
        if (d2 < S) {
          v = HP[(d2 * rcp) >> 16];
          if (rock) {
            const u = u0 + ((dx * stp) >> 8), w = v0 + ((dy * stp) >> 8);
            const iu = u >> 8, iw = w >> 8, fu = u & 255, fw = w & 255;
            const r0 = (iw & 63) << 6, r1 = ((iw + 1) & 63) << 6;
            const c0 = iu & 63, c1 = (iu + 1) & 63;
            const a = TEX[r0 + c0], b = TEX[r0 + c1], c = TEX[r1 + c0], d = TEX[r1 + c1];
            const top = a + (((b - a) * fu) >> 8), bot = c + (((d - c) * fu) >> 8);
            const tx = top + (((bot - top) * fw) >> 8);
            v = (v * (24 + ((tx * 232) >> 8))) >> 8;
          }
          v = (v * haloA) >> 8;
        }
        if (d2 < Sc) v += (CP[(d2 * rcc) >> 16] * coreA) >> 8;
        if (v > 0) {
          const i = py * W + px;
          const g = (v * (256 - wd)) >> 8;
          ag[i] += g;
          ab[i] += v - g;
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
        const pf = 70 + (((hash(ix >> 1, iz >> 1, seed + 5 + bd) & 255) * 190) >> 8);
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
          R8 = R8 > 3328 ? 3328 : R8 < 512 ? 512 : R8;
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
          let al = 256;
          const h3 = hash(ix, iz, seed + 9 + s * 977 + bd * 131);
          const Xw = X + bz;
          for (let e = 0; e < 4; e++) {
            const age = (t - evT[e]) | 0;
            if (age < 0 || age > 24000) continue;
            const dx = Xw - st.evX[e], dz = Z - st.evZ[e], dh = hq - st.evH[e];
            const d = isqrt(dx * dx + dz * dz + dh * dh);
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
            al = (al * ae) >> 8;
          }
          alSum += al * lod;
          alWt += lod;
          if (al === 0) continue;
          const ZA = 256 - ((zr * 150) >> 10);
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
          const haloA = amp >> 1;
          const coreA = amp * 4;
          splat(sx, sy, R8, rc8, 256, haloA, coreA, wd, (h3 & 63) << 8, ((h3 >>> 6) & 63) << 8, ((zr * 192) / 46) | 0, true);
          const tlen = (FXQ * (((st.tl * (10 + ((h2 >>> 29) << 1))) >> 8)) / zr) >> 8;
          if (tlen >= 3) strand(sx, sy, tlen > 24 ? 24 : tlen, wd, (amp >> 1) + 70, (h2 >>> 3) & 3);
        }
      }
  }

  // the rock is lit by the colony, so it goes dark when the worms do: how many of them are lit, smoothed
  const alAvg = alWt > 0 ? (alSum / alWt) | 0 : 256;
  st.alq += (alAvg - st.alq) >> 3;
  const aml = 64 + ((st.alq * 192) >> 8);
  // the rock, lit a little by everything: the tile of rock laid on the roof and carried by as the boat goes
  for (let i = 0; i < NPX; i++) {
    const z = AZ[i];
    if (z === 0 || z > 300) continue;
    const tx = TEX[((((zq + z) >> 3) & 63) << 6) | (((AX[i] + 640) >> 3) & 63)];
    const fz = z > 200 ? ((300 - z) * 256) / 100 | 0 : 256;
    ag[i] += (((tx * fz * st.amb) >> 16) * aml) >> 8;
  }
  for (let i = 0; i < HZ * W; i++) ab[i] += (HAZE[i] * aml) >> 8;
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
