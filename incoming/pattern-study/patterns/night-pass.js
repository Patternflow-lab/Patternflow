// ===== Patternflow pattern =====
// Title:   Night Pass
// Family:  nightpass
// Idea:    The dark side of the Earth seen through a space station window, looking forward and down: city lights strung along coasts and rivers under moonlit cloud decks, thunderstorms flashing inside the cloud, green airglow along the curved limb, and a dawn that creeps in from the horizon.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 357; the pinhole ground-plane mapping of a pitched camera for the perspective, a hashed value-noise world for the lights, and a mip-mapped scrolling cloud tile
// Round:   359
// ===============================
// @matrix 64x128
// @knobs Cloud=-1..1, Storm=0..4, Gaze=-1..1, Dawn=0..1
//
// Knob 1: Cloud. How much of the ground the cloud deck hides. At the bottom the sky is almost clear and the
//   cities show as sharp lights; at the top it is overcast and they glow through the cloud as broad orange smears.
// Knob 2: Storm. How much lightning there is. At the bottom none; in the middle a storm flashes now and then; at
//   the top three cells fire again and again and light the cloud tops from inside.
// Knob 3: Gaze. Where the window looks. At the bottom it looks nearly straight down and the ground fills the
//   panel; at the top it looks out at the limb, with the thin glowing atmosphere and black space above it.
// Knob 4: Dawn. How near the sunrise is. At the bottom it is deep night; turned up the horizon glows red and gold,
//   and the day side climbs the ground toward you, lighting the cloud tops.

const W = 64;
const H = 128;
const FL = 64; // focal length, in LEDs
const HC = 2048; // camera height above the ground, Q8 cells
const NS = 3; // storms

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hs(a, b, s) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

// the integer square root, exact below 2^52
const isqrt = (n) => Math.floor(Math.sqrt(n));

// value noise on a lattice of sp cells, 0..255
function vn(iu, iv, sp, seed) {
  const i0 = (iu / sp) | 0;
  const j0 = (iv / sp) | 0;
  const fu = iu - i0 * sp;
  const fv = iv - j0 * sp;
  let tu = (((fu * 2 + 1) * 256) / (2 * sp)) | 0;
  let tv = (((fv * 2 + 1) * 256) / (2 * sp)) | 0;
  tu = (tu * tu * (768 - 2 * tu)) >> 16;
  tv = (tv * tv * (768 - 2 * tv)) >> 16;
  const a = hs(i0, j0, seed) >>> 24;
  const b = hs(i0 + 1, j0, seed) >>> 24;
  const c = hs(i0, j0 + 1, seed) >>> 24;
  const d = hs(i0 + 1, j0 + 1, seed) >>> 24;
  const top = a * 256 + (b - a) * tu;
  const bot = c * 256 + (d - c) * tu;
  return (top * 256 + (bot - top) * tv) >> 16;
}

// the same noise with the four corner hashes of the last lattice cell kept in C, for a row of cells that shares them
function vnc(C, iu, iv, sp, seed) {
  const i0 = (iu / sp) | 0;
  const j0 = (iv / sp) | 0;
  if (C[0] !== i0 || C[1] !== j0) {
    C[0] = i0;
    C[1] = j0;
    C[2] = hs(i0, j0, seed) >>> 24;
    C[3] = hs(i0 + 1, j0, seed) >>> 24;
    C[4] = hs(i0, j0 + 1, seed) >>> 24;
    C[5] = hs(i0 + 1, j0 + 1, seed) >>> 24;
  }
  const fu = iu - i0 * sp;
  const fv = iv - j0 * sp;
  let tu = (((fu * 2 + 1) * 256) / (2 * sp)) | 0;
  let tv = (((fv * 2 + 1) * 256) / (2 * sp)) | 0;
  tu = (tu * tu * (768 - 2 * tu)) >> 16;
  tv = (tv * tv * (768 - 2 * tv)) >> 16;
  const a = C[2], b = C[3], c = C[4], d = C[5];
  const top = a * 256 + (b - a) * tu;
  const bot = c * 256 + (d - c) * tu;
  return (top * 256 + (bot - top) * tv) >> 16;
}
const NC = [new Int32Array(6), new Int32Array(6), new Int32Array(6), new Int32Array(6)];

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

// piecewise-linear colour ramps from control points
function ramp(out, n, pts) {
  for (let i = 0; i < n; i++) {
    let k = 0;
    while (k < pts.length - 2 && i >= pts[k + 1][0]) k++;
    const [x0, r0, g0, b0] = pts[k];
    const [x1, r1, g1, b1] = pts[k + 1];
    const t = x1 === x0 ? 0 : clampi(Math.trunc(((i - x0) * 256) / (x1 - x0)), 0, 256);
    out[i * 3] = r0 + (((r1 - r0) * t) >> 8);
    out[i * 3 + 1] = g0 + (((g1 - g0) * t) >> 8);
    out[i * 3 + 2] = b0 + (((b1 - b0) * t) >> 8);
  }
}

// city light by the glow summed into a LED: dim red-orange sodium up to white-hot cores
const PAL = new Uint8Array(256 * 3);
ramp(PAL, 256, [
  [0, 0, 0, 0],
  [12, 26, 7, 0],
  [40, 110, 34, 4],
  [90, 225, 92, 14],
  [150, 255, 150, 44],
  [210, 255, 205, 110],
  [255, 255, 245, 205],
]);

// the thin night atmosphere above the limb by rows above it
const NIGHT = new Uint8Array(64 * 3);
ramp(NIGHT, 64, [
  [0, 104, 56, 26],
  [1, 62, 76, 112],
  [2, 22, 74, 60],
  [3, 16, 86, 46],
  [5, 12, 62, 34],
  [7, 30, 32, 20],
  [10, 26, 10, 10],
  [14, 10, 6, 12],
  [24, 3, 3, 9],
  [63, 0, 0, 4],
]);

// the same rows at sunrise
const DAWN = new Uint8Array(64 * 3);
ramp(DAWN, 64, [
  [0, 255, 232, 176],
  [1, 255, 170, 76],
  [3, 245, 104, 52],
  [6, 196, 72, 84],
  [10, 120, 62, 136],
  [16, 54, 64, 176],
  [26, 26, 46, 138],
  [40, 12, 26, 84],
  [63, 3, 8, 30],
]);

// sunlit cloud tops by sixteenths of the day side's depth
const SUNC = new Uint8Array(64 * 3);
ramp(SUNC, 64, [
  [0, 190, 70, 36],
  [6, 250, 130, 64],
  [16, 255, 196, 128],
  [40, 255, 232, 196],
  [63, 255, 246, 226],
]);

// a light's falloff by 256 times the squared distance in radii
const GLO = new Uint16Array(256); // soft halo
const COR = new Uint16Array(256); // flat-topped core
for (let i = 0; i < 256; i++) {
  const u = ((256 - i) * (256 - i)) >> 8;
  GLO[i] = (u * u) >> 8;
  COR[i] = u;
}

// cloud density from the noise and the cover: an S curve about the middle
const CLT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = clampi((i - 70) * 2, 0, 255);
  CLT[i] = (t * t * (768 - 2 * t)) >> 16;
}

// how likely a cell is to hold a town by the land noise, and how much its region matters
const PN = new Uint8Array(256);
const PM = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let v;
  if (i < 104) v = 2;
  else if (i < 124) v = 2 + Math.trunc(((i - 104) * 190) / 20);
  else if (i < 150) v = 192 - Math.trunc(((i - 124) * 40) / 26);
  else if (i < 200) v = 152 - Math.trunc(((i - 150) * 112) / 50);
  else v = 40 - Math.trunc(((i - 200) * 16) / 55);
  PN[i] = v;
  const q = (i * i) >> 8;
  PM[i] = 150 + ((q * 105) >> 8);
}

// a town's radius (Q8 cells) and brightness from one hash byte: many small, a few huge
const RAD = new Uint8Array(256);
const BRT = new Uint8Array(256);
for (let b = 0; b < 256; b++) {
  const u2 = (b * b) >> 8;
  const u3 = (u2 * b) >> 8;
  RAD[b] = 58 + ((u3 * 110) >> 8);
  BRT[b] = 120 + ((u2 * 130) >> 8);
}

// a lightning flash by 1/61 s ticks: pulses that die away, four patterns
const FLE = new Uint8Array(4 * 72);
{
  const starts = [
    [0, 5, 9],
    [0, 3, 7, 14],
    [0, 8],
    [0, 4, 6, 11, 18],
  ];
  const amps = [
    [255, 200, 160],
    [255, 140, 220, 120],
    [255, 190],
    [220, 255, 120, 200, 100],
  ];
  for (let p = 0; p < 4; p++) {
    for (let t = 0; t < 72; t++) {
      let v = 0;
      for (let k = 0; k < starts[p].length; k++) {
        const dt = t - starts[p][k];
        if (dt < 0) continue;
        let e = amps[p][k];
        for (let j = 0; j < dt && e > 0; j++) e = (e * 205) >> 8;
        v += e;
      }
      FLE[p * 72 + t] = v > 255 ? 255 : v;
    }
  }
}

// the cloud tile: four octaves of periodic value noise, then box-filtered mips
const CT0 = new Uint8Array(64 * 64);
const CT1 = new Uint8Array(32 * 32);
const CT2 = new Uint8Array(16 * 16);
const CT3 = new Uint8Array(8 * 8);
{
  const lat = (i, j, n, k) => hs(i % n, j % n, 4000 + k) >>> 24;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const n = 4 << k;
        const sp = 64 / n;
        const i0 = (x / sp) | 0;
        const j0 = (y / sp) | 0;
        let tu = (((x - i0 * sp) * 2 + 1) * 256) / (2 * sp);
        let tv = (((y - j0 * sp) * 2 + 1) * 256) / (2 * sp);
        tu = ((tu | 0) * (tu | 0) * (768 - 2 * (tu | 0))) >> 16;
        tv = ((tv | 0) * (tv | 0) * (768 - 2 * (tv | 0))) >> 16;
        const a = lat(i0, j0, n, k);
        const b = lat(i0 + 1, j0, n, k);
        const c = lat(i0, j0 + 1, n, k);
        const d = lat(i0 + 1, j0 + 1, n, k);
        const top = a * 256 + (b - a) * tu;
        const bot = c * 256 + (d - c) * tu;
        const v = (top * 256 + (bot - top) * tv) >> 16;
        sum += v * (8 >> k);
      }
      CT0[y * 64 + x] = (sum / 15) | 0;
    }
  }
  const down = (src, dst, n) => {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const s = src[(2 * y) * (2 * n) + 2 * x] + src[(2 * y) * (2 * n) + 2 * x + 1] + src[(2 * y + 1) * (2 * n) + 2 * x] + src[(2 * y + 1) * (2 * n) + 2 * x + 1];
        dst[y * n + x] = (s + 2) >> 2;
      }
    }
  };
  down(CT0, CT1, 32);
  down(CT1, CT2, 16);
  down(CT2, CT3, 8);
}
const CTS = [CT0, CT1, CT2, CT3];

// the stars: one bit a LED, the sparse few LEDs whose hash falls under 2
const STB = new Uint8Array((W * H) >> 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if ((hs(x, y, 777) >>> 24) < 2) STB[(y * W + x) >> 3] |= 1 << ((y * W + x) & 7);
  }
}

// cloud density by the noise at this frame's cover
const CLC = new Uint8Array(256);

// the bends of the limb: it falls away toward both sides, in rows
const CURV = new Uint8Array(W);
for (let x = 0; x < W; x++) {
  const dx = 2 * x - 63;
  CURV[x] = (dx * dx * 5) >> 12;
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    cq: 128, sq: 128, gq: 128, dq: 15,
    cqe: 128, dqe: 15,
    camV: 0, camU: 0,
    pk: 0, pj: 0, pd: 0, pe: 0, pu: 0, pu2: 0, pv: 0, pg: 0, ph: 0, pf: 0, pw3: 0, pw4: 0,
    wuA: 0, wvA: 0, wuB: 0, wvB: 0,
    seed: 0, sdA: 0, sdB: 0,
    yhQ8: 0, tp: 0, cp: 0, sqp: 0, hctp: 0,
    sact: new Int32Array(NS), su: new Int32Array(NS), sd: new Int32Array(NS), sr: new Int32Array(NS),
    sw: new Int32Array(NS), sage: new Int32Array(NS), spat: new Int32Array(NS),
    sfu: new Int32Array(NS), sfd: new Int32Array(NS), sfr: new Int32Array(NS), sbur: new Int32Array(NS),
    Ia: new Uint8Array(W * H),
    Ib: new Uint8Array(W * H),
    Fa: new Uint8Array(W * H),
    Ca: new Uint8Array(W * H),
    stripA: new Uint8Array(65),
    stripB: new Uint8Array(65),
    VV: new Uint8Array(W + 1),
  };
}

export function setup(params) {
  params.st = newState();
}

function init(st) {
  st.seed = rnd32();
  st.sdA = (st.seed & 0x3fffffff) | 0;
  st.sdB = ((st.seed >>> 8) ^ 0x2545f491) | 0;
  st.camV = 8192 << 16;
  st.camU = 0;
  for (let i = 0; i < NS; i++) {
    st.sact[i] = 0;
    st.sage[i] = -1;
    st.sw[i] = 1500000;
  }
  st.init = true;
}

// where a point on the ground lands on the panel: lateral u and forward d from the camera, Q8 cells
const P = { x: 0, y: 0, s: 0, g: 0 };
function proj(st, u, d) {
  const g = d + st.hctp;
  if (g < 192) return false;
  const num = HC - Math.trunc((st.tp * d) / 65536);
  const s = Math.trunc((st.cp * g) / 65536);
  P.y = 1024 + Math.trunc((1024 * num) / g);
  P.x = 512 + Math.trunc((1024 * u) / s);
  P.s = s;
  P.g = g;
  return true;
}

// the vertical radius that goes with a horizontal one, both Q4, at most 250 LEDs
const ryOf = (rx, rat) => {
  const v = Math.trunc((rx * rat) / 65536);
  return v > 4000 ? 4000 : v;
};

// add one light into a buffer: centre and radii Q4. A broad soft light is worked out once for each block of
// 2 or 4 LEDs a side (sh 1 or 2) at the block's centre, so a halo as wide as the panel costs a fraction of its area.
const CX = new Int32Array(W);
function disc(A, cx, cy, rx, ry, lut, wt, sh) {
  if (wt <= 0) return;
  // a light that misses the panel costs nothing, and its distances stay inside 32 bits
  if (cx + rx < 0 || cx - rx >= W * 16 || cy + ry < 0 || cy - ry >= H * 16) return;
  const bs = 1 << sh, bh = 8 << sh;
  const x0 = (clampi((cx - rx) >> 4, 0, W - 1) >> sh) << sh, x1 = clampi((cx + rx) >> 4, 0, W - 1);
  const y0 = (clampi((cy - ry) >> 4, 0, H - 1) >> sh) << sh, y1 = clampi((cy + ry) >> 4, 0, H - 1);
  const ix = Math.trunc(268435456 / (rx * rx));
  const iy = Math.trunc(268435456 / (ry * ry));
  let n = 0;
  for (let x = x0; x <= x1; x += bs) {
    const dx = (x << 4) + bh - cx;
    CX[n++] = (dx * dx * ix) >> 4;
  }
  for (let y = y0; y <= y1; y += bs) {
    const dy = (y << 4) + bh - cy;
    const ty = (dy * dy * iy) >> 4;
    let i = 0;
    for (let x = x0; x <= x1; x += bs, i++) {
      const idx = (CX[i] + ty) >> 16;
      if (idx > 255) continue;
      const add = (lut[idx] * wt) >> 8;
      if (add === 0) continue;
      for (let yy = y; yy < y + bs; yy++) {
        for (let xx = x; xx < x + bs; xx++) {
          const p = yy * W + xx;
          const v = A[p] + add;
          A[p] = v > 255 ? 255 : v;
        }
      }
    }
  }
}

// a block size for a light of these radii
const shFor = (rx, ry) => (rx >= 800 && ry >= 400 ? 2 : rx >= 96 && ry >= 64 ? 1 : 0);

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.init) init(st);
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.cq = Math.floor((v0 + 1) * 128 + 0.5);
  st.sq = Math.floor(v1 * 64 + 0.5);
  st.gq = Math.floor((v2 + 1) * 128 + 0.5);
  st.dq = Math.floor(v3 * 256 + 0.5);
  const us = Math.min(Math.round(dt * 1e6), 200000);
  const tk = us >>> 8;
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.pk = add(st.pk, 31);
  st.pj = add(st.pj, 53);
  st.pd = add(st.pd, 34);
  st.pe = add(st.pe, 61);
  st.pu = add(st.pu, 11);
  st.pu2 = add(st.pu2, 7);
  st.pv = add(st.pv, 19);
  st.pg = add(st.pg, 48);
  st.ph = add(st.ph, 31);
  st.pf = add(st.pf, 2900);
  st.pw3 = add(st.pw3, 17);
  st.pw4 = add(st.pw4, 41);

  // the weather and the light wander by a sixth of the range either way over minutes
  st.cqe = clampi(st.cq + ((SIN[(st.pk >>> 20) & 4095] * 44 + SIN[(st.pj >>> 20) & 4095] * 32 + SIN[(st.pw3 >>> 20) & 4095] * 24) >> 14), 0, 256);
  st.dqe = clampi(st.dq + ((SIN[(st.pd >>> 20) & 4095] * 40 + SIN[(st.pe >>> 20) & 4095] * 26 + SIN[(st.pw4 >>> 20) & 4095] * 20) >> 14), 0, 256);

  // the track: forward at a pace that breathes, sideways in a slow S
  const vc = 3600 + ((SIN[(st.pv >>> 20) & 4095] * 500) >> 14);
  const dv16 = (vc * tk * 67) >> 14;
  st.camV = (st.camV + dv16) >>> 0;
  const cuNew = (SIN[(st.pu >>> 20) & 4095] * 3 + SIN[(st.pu2 >>> 20) & 4095] * 2) >> 6;
  const du8 = cuNew - st.camU;
  st.camU = cuNew;
  const dv8 = dv16 >> 8;

  // the cloud layers drift on their own winds
  st.wuA = (st.wuA + ((2400 * tk * 67) >> 14)) & 4194303;
  st.wvA = (st.wvA + ((1500 * tk * 67) >> 14)) & 4194303;
  st.wuB = (st.wuB + ((900 * tk * 67) >> 14)) & 4194303;
  st.wvB = (st.wvB + ((3100 * tk * 67) >> 14)) & 4194303;

  // the camera: the gaze sets the pitch, tan(pitch) from where the horizon falls
  st.yhQ8 = -6144 + st.gq * 124;
  st.tp = (16256 - st.yhQ8) * 4;
  const one = 65536 + Math.trunc((st.tp * st.tp) / 65536);
  st.sqp = isqrt(one * 65536);
  st.cp = Math.trunc(4294967296 / st.sqp);
  st.hctp = Math.trunc((HC * st.tp) / 65536);

  // the storms
  const nst = st.sq === 0 ? 0 : st.sq <= 160 ? 1 : st.sq <= 224 ? 2 : 3;
  const rate = 7000000 - st.sq * 20000;
  for (let i = 0; i < NS; i++) {
    if (st.sact[i]) {
      st.sd[i] -= dv8;
      st.su[i] -= du8;
      if (st.sd[i] < 1536 || (i >= nst && st.sage[i] < 0)) st.sact[i] = 0;
    }
    if (!st.sact[i] && i < nst) {
      const a = rnd32();
      const b = rnd32();
      st.sact[i] = 1;
      st.sd[i] = (7 + ((a >>> 8) % 17)) * 256;
      st.su[i] = ((((a >>> 20) & 4095) - 2048) * st.sd[i]) >> 12;
      st.sr[i] = 480 + ((b >>> 8) % 400);
      st.sage[i] = -1;
      st.sw[i] = 400000 + ((b >>> 4) & 1023) * 1000 + (i === 0 ? 0 : 1500000);
      st.sbur[i] = 0;
    }
    if (st.sact[i]) {
      if (st.sage[i] >= 0) {
        st.sage[i] += us;
        if ((st.sage[i] >> 14) >= 72) st.sage[i] = -1;
      }
      st.sw[i] -= us;
      if (st.sw[i] <= 0 && st.sage[i] < 0) {
        const a = rnd32();
        const b = rnd32();
        st.sage[i] = 0;
        st.spat[i] = (a >>> 4) & 3;
        st.sfu[i] = ((((a >>> 8) & 4095) - 2048) * st.sr[i]) >> 12;
        st.sfd[i] = ((((a >>> 20) & 4095) - 2048) * st.sr[i]) >> 12;
        st.sfr[i] = 400 + ((b >>> 8) & 255);
        if (st.sbur[i] > 0) {
          st.sbur[i]--;
          st.sw[i] = 250000 + ((b >>> 20) & 1023) * 500;
        } else {
          st.sw[i] = rate + ((b >>> 4) & 4095) * 1200;
          if (((b >>> 16) & 7) === 0) st.sbur[i] = 3;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- draw
// a road: one soft LED-wide line between two points, Q4, weight 0..255, added into A
function line(A, x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0;
  const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  const n = (adx > ady ? adx : ady) >> 4;
  if (n < 1 || n > 90) return;
  if ((x0 < -512 && x1 < -512) || (x0 > 1536 && x1 > 1536) || (y0 < -512 && y1 < -512) || (y0 > 2560 && y1 > 2560)) return;
  const sx = Math.trunc((dx * 256) / n), sy = Math.trunc((dy * 256) / n);
  let px = x0 * 256 - 2048, py = y0 * 256 - 2048;
  for (let k = 0; k <= n; k++) {
    const ix = px >> 12, iy = py >> 12;
    const fx = (px >> 8) & 15, fy = (py >> 8) & 15;
    const w00 = ((16 - fx) * (16 - fy) * w) >> 8, w10 = (fx * (16 - fy) * w) >> 8;
    const w01 = ((16 - fx) * fy * w) >> 8, w11 = (fx * fy * w) >> 8;
    for (let q = 0; q < 4; q++) {
      const xx = ix + (q & 1), yy = iy + (q >> 1);
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const v = A[yy * W + xx] + (q === 0 ? w00 : q === 1 ? w10 : q === 2 ? w01 : w11);
      A[yy * W + xx] = v > 255 ? 255 : v;
    }
    px += sx;
    py += sy;
  }
}

const NODE = 128;
const nOk = [new Uint8Array(NODE), new Uint8Array(NODE)];
const nX = [new Int32Array(NODE), new Int32Array(NODE)];
const nY = [new Int32Array(NODE), new Int32Array(NODE)];
const nW = [new Int32Array(NODE), new Int32Array(NODE)];

function cityPass(st) {
  const Ia = st.Ia, Ib = st.Ib;
  const tp = st.tp;
  const ivc = st.camV >>> 16;
  const fracV8 = (st.camV >>> 8) & 255;
  // the nearest the ground gets: the bottom row's distance, less a margin
  const trb = 127 * 512;
  const dnb = tp + trb;
  let dmin;
  if (dnb > 0) {
    const nb = 65536 - Math.trunc((tp * trb) / 65536);
    dmin = Math.max(256, Math.trunc((HC * nb) / dnb) - 768);
  } else dmin = 99999;
  const dmax = 24 * 256;
  const sd0 = st.sdA, sd1 = (st.sdA + 1) | 0, sd2 = st.sdB, sd3 = (st.sdB + 1) | 0, sd4 = (st.sdA + 2) | 0, sd5 = (st.sdA + 3) | 0;
  const kNear = Math.max(0, ((dmin - 128 + fracV8) / 256) | 0);
  const ubase = (st.camU >> 8) - 64 + 4096;
  let cur = 0;
  let prevK = -9;
  for (let k = kNear; k < 32; k++) {
    const dq = k * 256 + 128 - fracV8;
    if (dq < dmin) continue;
    if (dq > dmax) break;
    const iv = ivc + k;
    const g = dq + st.hctp;
    if (g < 192) continue;
    const s = Math.trunc((st.cp * g) / 65536);
    const wl = (s * 34) >> 6;
    const u0 = (st.camU - wl) >> 8;
    const u1 = ((st.camU + wl) >> 8) + 1;
    const pv = cur ^ 1;
    const havePrev = prevK === k - 1;
    for (let q = 0; q < 4; q++) NC[q][0] = -1;
    nOk[cur].fill(0);
    let leftOk = false, leftX = 0, leftY = 0, leftW = 0;
    for (let iu = u0; iu <= u1; iu++) {
      const ua = iu + 4096;
      const ni = ua - ubase;
      const n = (vnc(NC[0], ua, iv, 9, sd0) * 3 + vnc(NC[1], ua, iv, 4, sd1)) >> 2;
      const pn = PN[n];
      if (pn === 0) { leftOk = false; continue; }
      const h = hs(ua, iv, sd4);
      const b0 = h >>> 24;
      if (b0 >= (pn > 127 ? 255 : pn * 2)) { leftOk = false; continue; }
      const m = (vnc(NC[2], ua, iv, 5, sd2) * 3 + vnc(NC[3], ua, iv, 2, sd3)) >> 2;
      const p = (pn * PM[m]) >> 8;
      if (b0 >= p * 2) { leftOk = false; continue; }
      const b1 = (h >>> 16) & 255;
      const cu = iu * 256 + 8 + ((((h >>> 8) & 255) * 240) >> 8) - st.camU;
      const cd = dq - 128 + 8 + (((h & 255) * 240) >> 8);
      if (!proj(st, cu, cd)) { leftOk = false; continue; }
      const town = b0 < p;
      const brt = town ? BRT[b1] : 70;
      const nw = brt >> 1;
      if (ni >= 0 && ni < NODE) {
        nOk[cur][ni] = 1;
        nX[cur][ni] = P.x;
        nY[cur][ni] = P.y;
        nW[cur][ni] = nw;
      }
      // roads to the node on the left and the node nearer the camera
      if (leftOk && (hs(ua, iv, sd5) >>> 24) < 100) line(Ia, leftX, leftY, P.x, P.y, ((leftW + nw) * 3) >> 3);
      if (havePrev && ni >= 0 && ni < NODE && nOk[pv][ni] && (hs(ua, iv, sd5 + 1) >>> 24) < 100) {
        line(Ia, nX[pv][ni], nY[pv][ni], P.x, P.y, ((nW[pv][ni] + nw) * 3) >> 3);
      }
      leftOk = true; leftX = P.x; leftY = P.y; leftW = nw;
      if (!town) continue;
      // the core and the halo, each at least about a LED wide, dimmed by the area they lose
      const rad = RAD[b1];
      let rxc = Math.min(1300, Math.trunc((rad * 1024) / P.s));
      let rxg = rxc * 3;
      const rat = Math.trunc((HC * st.sqp) / P.g);
      let ryc = ryOf(rxc, rat);
      let ryg = ryOf(rxg, rat);
      let wc = brt;
      let wg = brt >> 2;
      if (rxc < 20) {
        wc = (wc * rxc) / 20 | 0;
        rxc = 20;
      }
      if (ryc < 14) {
        wc = (wc * ryc) / 14 | 0;
        ryc = 14;
      }
      if (rxg < 36) {
        wg = (wg * rxg) / 36 | 0;
        rxg = 36;
      }
      if (ryg < 24) {
        wg = (wg * ryg) / 24 | 0;
        ryg = 24;
      }
      disc(Ib, P.x, P.y, rxg, ryg, GLO, wg, shFor(rxg, ryg));
      disc(Ia, P.x, P.y, rxc, ryc, COR, wc, shFor(rxc >> 1, ryc >> 1));
    }
    prevK = k;
    cur = pv;
  }
}

function flashPass(st) {
  for (let i = 0; i < NS; i++) {
    if (!st.sact[i]) continue;
    // the storm's own cloud: a tall anvil that stands over the deck whatever the cover
    if (proj(st, st.su[i], st.sd[i])) {
      const ks = 128 + st.sq; // the cells grow with the knob
      const rx = Math.min(4000, Math.trunc((st.sr[i] * 9 * 512 * ks) / (P.s * 256)));
      const rat = Math.trunc((HC * st.sqp) / P.g);
      const rxa = Math.max(rx, 48), rya = Math.max(ryOf(rx, rat), 32);
      disc(st.Ca, P.x, P.y, rxa, rya, GLO, 220, shFor(rxa, rya));
      // the cell glows from inside between the flashes, a slow breathing and a quick flutter
      const amb = ((28 + (((SIN[((st.pf >>> 20) + i * 1365) & 4095] + 16384) * 40) >> 15) + (((SIN[((st.pf >>> 18) + i * 700) & 4095] + 16384) * 28) >> 15)) * ks) >> 8;
      disc(st.Fa, P.x, P.y, rxa, rya, GLO, amb, shFor(rxa, rya));
    }
    if (st.sage[i] < 0) continue;
    const amp = FLE[st.spat[i] * 72 + (st.sage[i] >> 14)];
    if (amp === 0) continue;
    if (!proj(st, st.su[i] + st.sfu[i], st.sd[i] + st.sfd[i])) continue;
    const rx = Math.min(1300, Math.trunc((st.sfr[i] * 1024) / P.s));
    const rat = Math.trunc((HC * st.sqp) / P.g);
    const ry = ryOf(rx, rat);
    const rxh = Math.max(rx * 3, 40), ryh = Math.max(ry * 3, 28);
    disc(st.Fa, P.x, P.y, rxh, ryh, GLO, amp, shFor(rxh, ryh));
    disc(st.Fa, P.x, P.y, Math.max(rx >> 1, 24), Math.max(ry >> 1, 16), COR, (amp * 3) >> 2, 0);
  }
}

// the lights too far to tell apart, as a glow along the horizon: the town density sampled every 8 LEDs for one row
// into FW, and drawn on that row and the one below it
const FW = new Uint8Array(W);
function farRow(st, d, s) {
  const iv = ((st.camV >>> 8) + d) >>> 8;
  const sd0 = st.sdA, sd1 = (st.sdA + 1) | 0, sd2 = st.sdB;
  // fades in over the last eighth of the nearer lights
  const rmp = d > 20 * 256 ? ((d - 20 * 256) >> 5) : 0;
  let amp = rmp > 64 ? 64 : rmp;
  if (d > 70 * 256) amp = (amp * (256 - (d > 130 * 256 ? 160 : ((d - 70 * 256) * 160) / (60 * 256) | 0))) >> 8;
  let prev = 0;
  for (let k = 0; k <= 8; k++) {
    const x = k === 8 ? 63 : k * 8;
    const u = st.camU + (((2 * x - 63) * s) >> 7);
    const iu = (u >> 8) + 4096;
    let sum = 0;
    for (let j = -1; j <= 1; j++) {
      const n = (vn(iu, iv + j * 3, 9, sd0) * 3 + vn(iu, iv + j * 3, 4, sd1)) >> 2;
      const m = vn(iu, iv + j * 3, 5, sd2);
      sum += PN[n] * PM[m];
    }
    const v = (sum * amp) >> 17;
    if (k > 0) {
      const x0 = (k - 1) * 8;
      const span = x - x0;
      for (let j = 1; j <= span; j++) FW[x0 + j] = prev + ((((v - prev) * j) / span) | 0);
    } else {
      FW[0] = v;
    }
    prev = v;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  st.Ia.fill(0);
  st.Ib.fill(0);
  st.Fa.fill(0);
  st.Ca.fill(0);
  cityPass(st);
  flashPass(st);

  const dqe = st.dqe;
  const cqe = st.cqe;
  const tp = st.tp;
  const yhRow = ((st.yhQ8 - 128) >> 8) + 1;
  const cover = (cqe - 128) >> 1;

  // the sky above the limb, by rows above it: night and dawn blended
  const SKY = new Uint8Array(64 * 3);
  for (let i = 0; i < 64 * 3; i++) SKY[i] = NIGHT[i] + (((DAWN[i] - NIGHT[i]) * dqe) >> 8);
  const starK = 256 - dqe;

  // where the sun's day begins on the ground: beyond this forward distance, Q8 cells
  const dterm = (60 - ((dqe * 46) >> 8)) * 256;

  const A = st.Ia, B = st.Ib, F = st.Fa, CA = st.Ca, VV = st.VV;
  for (let i = 0; i < 256; i++) CLC[i] = CLT[clampi(i + cover, 0, 255)];
  const TRB = 512;
  const ph1 = st.pg >>> 20, ph2 = st.ph >>> 20;
  let farY = -9;
  for (let y = 0; y < H; y++) {
    const tr = (2 * y - 127) * TRB;
    const dn = tp + tr;
    // the ground's row geometry
    let d = 60000;
    if (dn > 0) {
      const nn = 65536 - Math.trunc((tp * tr) / 65536);
      d = Math.min(60000, Math.trunc((HC * nn) / dn));
    }
    const g = d + st.hctp;
    const s = Math.trunc((st.cp * g) / 65536);
    const isGround = y >= yhRow;
    let tuA0 = 0, stepA = 0, lvlA = 0, tuB0 = 0, stepB = 0, lvlB = 0, con = 256;
    if (isGround) {
      const su16 = s * 4;
      const tr2 = (2 * (y + 1) - 127) * TRB;
      const dn2 = tp + tr2;
      const dnext = dn2 <= 0 ? d : Math.min(60000, Math.trunc((HC * (65536 - Math.trunc((tp * tr2) / 65536))) / dn2));
      const vstep = Math.abs(dnext - d) << 8;
      const vabs = (st.camV + (d << 8)) >>> 0;
      // the cloud's contrast fades with the texels' size on the panel and with distance; far rows are flat
      const mA = su16 * 2 > vstep * 2 ? su16 * 2 : vstep * 2;
      const cm = mA < 393216 ? 256 : mA > 1572864 ? 0 : 256 - Math.trunc(((mA - 393216) * 256) / 1179648);
      const cd = d < 14000 ? 256 : d > 36000 ? 0 : 256 - Math.trunc(((d - 14000) * 256) / 22000);
      con = cm < cd ? cm : cd;
      if (con > 0) {
        // layer A: 2 texels a cell; layer B: 3
        for (let L = 0; L < 2; L++) {
          const sc = L === 0 ? 2 : 3;
          const strip = L === 0 ? st.stripA : st.stripB;
          const wu = L === 0 ? st.wuA : st.wuB;
          const wv = L === 0 ? st.wvA : st.wvB;
          const step = su16 * sc;
          const vs = vstep * sc;
          const m = step > vs ? step : vs;
          const lv = m < 98304 ? 0 : m < 196608 ? 1 : m < 393216 ? 2 : 3;
          const tv = (Math.imul(vabs, sc) + wv) & 4194303;
          const tex = CTS[lv];
          const sz = 64 >> lv;
          const r0 = (tv >> (16 + lv)) & (sz - 1);
          const r1 = (r0 + 1) & (sz - 1);
          const fr = (tv >> (8 + lv)) & 255;
          for (let i = 0; i < sz; i++) {
            const a = tex[r0 * sz + i], b = tex[r1 * sz + i];
            strip[i] = a + (((b - a) * fr) >> 8);
          }
          strip[sz] = strip[0];
          const tu0 = (Math.imul(st.camU << 8, sc) + wu - ((step * 63) >> 1)) & 4194303;
          if (L === 0) { tuA0 = tu0; stepA = step; lvlA = lv; } else { tuB0 = tu0; stepB = step; lvlB = lv; }
        }
        // the noise the clouds take, every other LED and the last, the ones between averaged
        const szA = 64 >> lvlA, szB = 64 >> lvlB;
        for (let x = 0; x < W; x = x === 62 ? 63 : x + 2) {
          const iA = (tuA0 + x * stepA) & 4194303;
          const ia = (iA >> (16 + lvlA)) & (szA - 1);
          const a0 = st.stripA[ia], a1 = st.stripA[ia + 1];
          const va = a0 + (((a1 - a0) * ((iA >> (8 + lvlA)) & 255)) >> 8);
          const iB = (tuB0 + x * stepB) & 4194303;
          const ib = (iB >> (16 + lvlB)) & (szB - 1);
          const b0 = st.stripB[ib], b1 = st.stripB[ib + 1];
          const vb = b0 + (((b1 - b0) * ((iB >> (8 + lvlB)) & 255)) >> 8);
          VV[x] = clampi(128 + (((((va * 5 + vb * 3) >> 3) - 128) * con * 3) >> 9), 0, 255);
        }
        for (let x = 1; x < 63; x += 2) VV[x] = (VV[x - 1] + VV[x + 1] + 1) >> 1;
        VV[W] = VV[W - 1];
      } else {
        VV.fill(128);
      }
      if (d > 20 * 256) {
        if (y - farY >= 2) {
          farRow(st, d, s);
          farY = y;
        }
        const fb = y * W;
        for (let x = 0; x < W; x++) {
          const t = B[fb + x] + FW[x];
          B[fb + x] = t > 255 ? 255 : t;
        }
      }
    }
    // the day side: how far this row is into it, and its colour
    let sunw = 0;
    let sr = 0, sg = 0, sb = 0;
    if (isGround && d > dterm) {
      sunw = ((d - dterm) * 256) / 2048 | 0;
      if (sunw > 256) sunw = 256;
      sunw = (sunw * dqe) >> 8;
      let ci = ((d - dterm) >> 8);
      if (ci > 63) ci = 63;
      sr = SUNC[ci * 3]; sg = SUNC[ci * 3 + 1]; sb = SUNC[ci * 3 + 2];
    }
    // moonlight on the cloud and the haze of the air toward the horizon
    const far = d > 9000 ? ((d - 9000) >> 6) : 0;
    const ml = 256 - (far > 120 ? 120 : far);
    const mr = (ml * 52) >> 8, mg = (ml * 58) >> 8, mb = (ml * 72) >> 8;
    const hzf = d > 5000 ? (d > 14000 ? 160 : ((d - 5000) * 160) / 9000 | 0) : 0;
    const hwarm = (dqe * hzf) >> 8;
    const hr = ((hzf * 14) >> 8) + ((hwarm * 90) >> 8);
    const hg = ((hzf * 18) >> 8) + ((hwarm * 46) >> 8);
    const hb = ((hzf * 30) >> 8) + ((hwarm * 26) >> 8);
    const row = y * W;
    const allSky = y < yhRow, allGround = y >= yhRow + 4;
    for (let x = 0; x < W; x++) {
      const yh = yhRow + CURV[x];
      if (allSky || (!allGround && y < yh)) {
        // sky: the airglow ripples a little in height as gravity waves cross it
        let ys = yh - 1 - y;
        if (ys < 66) {
          ys += ((SIN[(x * 96 + ph1) & 4095] + SIN[(x * 37 + ph2) & 4095]) * 3) >> 16;
          if (ys < 0) ys = 0;
        }
        let r = 0, gg = 0, b = 0;
        if (ys < 64) {
          r = SKY[ys * 3]; gg = SKY[ys * 3 + 1]; b = SKY[ys * 3 + 2];
        }
        // stars
        if (starK > 0 && ys > 5) {
          const bi = row + x;
          if ((STB[bi >> 3] >> (bi & 7)) & 1) {
            const sv = (((hs(x, y, 778) >>> 24) * 130) >> 8) + 60;
            const sk = (sv * starK) >> 8;
            r += (sk * 220) >> 8; gg += (sk * 230) >> 8; b += sk;
          }
        }
        display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
        continue;
      }
      // ground
      const p0 = row + x;
      const vv = VV[x];
      let c = CLC[vv];
      c += CA[p0];
      if (c > 255) c = 255;
      const sh = (vv - VV[x + 1]) * 2;
      const bright = clampi(60 + vv + sh, 60, 255);
      const cb = (c * bright) >> 8;
      const p = p0;
      let r, gg, b;
      const ap = A[p], bp = B[p];
      if ((ap | bp) !== 0) {
        const kc = 256 - ((c * 170) >> 8);
        const kg = 96 + ((c * 160) >> 8);
        let lum = (ap * kc + bp * kg) >> 8;
        if (lum > 255) lum = 255;
        if (sunw > 0) lum = (lum * (256 - sunw)) >> 8;
        r = PAL[lum * 3] + ((cb * mr) >> 8) + hr;
        gg = PAL[lum * 3 + 1] + ((cb * mg) >> 8) + hg;
        b = PAL[lum * 3 + 2] + ((cb * mb) >> 8) + hb;
      } else {
        r = ((cb * mr) >> 8) + hr;
        gg = ((cb * mg) >> 8) + hg;
        b = ((cb * mb) >> 8) + hb;
      }
      const f = F[p];
      if (f > 0) {
        const lit = (cb * f * 3) >> 10;
        const hot = (f * f) >> 9;
        r += ((lit * 200) >> 8) + ((hot * 220) >> 8);
        gg += ((lit * 190) >> 8) + ((hot * 210) >> 8);
        b += lit + hot;
      }
      if (sunw > 0) {
        const cs = (cb * sunw) >> 8;
        r += (cs * sr) >> 8; gg += (cs * sg) >> 8; b += (cs * sb) >> 8;
        r += (sunw * 10) >> 8; gg += (sunw * 20) >> 8; b += (sunw * 44) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
}
