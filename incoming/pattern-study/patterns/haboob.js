// ===== Patternflow pattern =====
// Title:   Haboob
// Family:  duststorm
// Idea:    A wall of desert dust a thunderstorm's cold outflow has lifted stands across the whole panel with the sun low behind it, so the thin dust at its billowing top and edges glows amber and cream while the thick body stays umber, the billows boil upward, sheets of dust race over the ground at three speeds, and now and then a hole thins through the wall and the sun burns through it.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The haboob, the wall of dust a collapsing thunderstorm throws out ahead of itself (the word is Arabic, from habb, to blow; from memory), lit from behind the way thin dust always is: it scatters forward, so it glows where it is thin and the sun's side of every billow is bright; original, pattern round 380
// Round:   382
// ===============================
// @matrix 64x128
// @knobs Load=-1..1, Billow=0..4, Lean=-1..1, Sun=0..1
//
// Knob 1: Load. How much dust the outflow carries. At -1 the wall is a low brown bank along the horizon with plain sky above it; at 0, the opening, its top billows about a third of the way down the panel; at 1 it fills the panel to the top edge and almost no sky is left.
// Knob 2: Billow. How big the billows are. At 0 a few huge lobes fill the panel; at 2, the opening, the biggest are thirty LEDs across and a ring of smaller ones sits on each rim; at 4 the whole wall is curdled in small pieces.
// Knob 3: Lean. Which way the wind lays the wall over. At -1 its top is higher on the left, the billows are sheared left and the dust streams left; at 0 it stands level and the dust only boils; at 1 it is higher on the right and streams right.
// Knob 4: Sun. How high the sun stands behind the wall. At 0.06, the opening, it sits low behind the top of the wall and only the thin edges glow; turning it up lifts it into the sky above, where it lights the upper side of every billow in cream.

const W = 64;
const H = 128;
const HZ = 104; // the horizon row
const TN = 256;
const TM = TN * TN;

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

// ---- tables that never change ----
const DT = new Uint8Array(TM); // the dust, a torus 256 texels across
const TILE = new Uint32Array(TM); // the dust in the low byte, its relief in bits 16 to 23
const PUFF = new Uint8Array(1024); // a ball of dust seen side on: thickness by squared distance over the radius squared
const ALPHA = new Uint8Array(256); // how much of what is behind a dust of this thickness hides
const RIM = new Uint8Array(256); // the glow thin dust has at its edges, by thickness
const GL = new Uint8Array(1024); // the sun and its halo by squared distance, steps of 2
const GR = new Uint8Array(1024); // how far the sun's light reaches along the dust's edges, same steps
const CLR = new Uint8Array(512); // the hole's thinning by squared distance, steps of 4
const EVA = new Uint8Array(256); // the hole over its life, 32 ms steps

// ---- tables that follow the knobs ----
const PERS = new Int32Array(H); // how much wider the dust is far off, Q8
const SUR = new Int32Array(H); // texels a LED is wide in this row, Q8
const VR = new Int32Array(H); // texels from the horizon row to this row, Q8
const UR = new Int32Array(H); // the sideways shear of this row, Q8
const ZB = new Int32Array(H); // how much thicker this row is than the picture alone makes it
const ZBX = new Int32Array(W); // and this column, for the wall's lean
const SKR = new Int32Array(H); // the sky behind, by row
const SKG = new Int32Array(H);
const SKB = new Int32Array(H);
const RR = new Int32Array(256); // dust colour by the light on it
const RG = new Int32Array(256);
const RB = new Int32Array(256);
const GCR = new Int32Array(24); // the ground under the horizon
const GCG = new Int32Array(24);
const GCB = new Int32Array(24);
const GPH = new Int32Array(3); // where each of the three sheets of ground dust has got to, Q8 texels
const GU = [60, 90, 140]; // a LED's width along a sheet of ground dust, per sheet, Q8 entries
const GS = [5, 12, 26]; // LEDs a second
const GN = new Uint8Array(257); // a line of dust to cut the ground's sheets from, round the ends
const GO = new Uint8Array(32); // where each row starts along it, slanting a little row to row
const GVA = new Int32Array(3);
const FB = new Uint8Array(W * H * 3); // the last frame's rows, three bytes a LED, nothing where the panel stays dark
const DX2 = new Int32Array(W);
const GRP = new Uint8Array(W); // the dunes' skyline, rows below the horizon

// ---- the dust tile ----
function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// value noise on a torus of P cells, 0 to 255
function vnoise(tx, ty, P, s) {
  const gx = tx * P, gy = ty * P;
  const ix = gx >> 8, iy = gy >> 8;
  let fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const ix1 = ix + 1 === P ? 0 : ix + 1;
  const iy1 = iy + 1 === P ? 0 : iy + 1;
  const a = hash(ix, iy, s) & 255, b = hash(ix1, iy, s) & 255;
  const c = hash(ix, iy1, s) & 255, d = hash(ix1, iy1, s) & 255;
  const top = a * (256 - fx) + b * fx;
  const bot = c * (256 - fx) + d * fx;
  return (top * (256 - fy) + bot * fy) >> 16;
}

function isqrt(v) {
  let r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

// one ball of dust added to the tile, the thicker of it and what is there
function puff(cx, cy, R, amp) {
  const R2 = R * R;
  for (let dy = -R; dy <= R; dy++) {
    const row = ((cy + dy) & 255) * TN;
    for (let dx = -R; dx <= R; dx++) {
      const r2 = dx * dx + dy * dy;
      if (r2 >= R2) continue;
      const v = (PUFF[((r2 << 10) / R2) | 0] * amp) >> 8;
      const k = row + ((cx + dx) & 255);
      if (v > DT[k]) DT[k] = v;
    }
  }
}

function buildTile() {
  // half a hemisphere and half a cone: round in the middle, soft at the rim
  for (let i = 0; i < 1024; i++) PUFF[i] = (isqrt(((1024 - i) * 65025) >> 10) + (((1024 - i) * 255) >> 10)) >> 1;
  // a thin haze to start from, so the gaps between the balls are not clear air
  for (let ty = 0; ty < TN; ty++) {
    for (let tx = 0; tx < TN; tx++) {
      const n = (vnoise(tx, ty, 3, 11) * 3 + vnoise(tx, ty, 8, 12) * 2 + vnoise(tx, ty, 20, 13)) / 6 | 0;
      DT[ty * TN + tx] = (n * 90) >> 8;
    }
  }
  // big balls on a jittered grid, and a ring of middling balls round the rim of each
  for (let g = 0; g < 25; g++) {
    const cx = (g % 5) * 51 + (rnd() % 51);
    const cy = ((g / 5) | 0) * 51 + (rnd() % 51);
    const R = 26 + (rnd() % 10);
    puff(cx, cy, R, 230 + (rnd() % 26));
    const nm = 8 + (rnd() % 3);
    for (let k = 0; k < nm; k++) {
      const a = ((k * 1024) / nm | 0) + (rnd() % 60);
      const rr = (R * (150 + (rnd() % 50))) >> 8;
      const mx = cx + ((SIN[(a + 256) & 1023] * rr) >> 14);
      const my = cy + ((SIN[a & 1023] * rr) >> 14);
      const Rm = (R * (88 + (rnd() % 26))) >> 8;
      puff(mx, my, Rm, 240 + (rnd() % 16));
    }
  }
}

// the relief of the dust as light from the upper left finds it: bright where the dust falls away toward the light, dark where it rises
function lightTile(a, k) {
  const ax = a >> 1;
  for (let ty = 0; ty < TN; ty++) {
    const r0 = ty * TN;
    const r1 = ((ty - a) & 255) * TN;
    for (let tx = 0; tx < TN; tx++) {
      const h = DT[r0 + tx];
      const e = 128 + (((h - DT[r1 + ((tx - ax) & 255)]) * k) >> 6);
      TILE[r0 + tx] = (h | ((e < 0 ? 0 : e > 255 ? 255 : e) << 16)) >>> 0;
    }
  }
}

function smooth(v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

function buildTables() {
  for (let y = 0; y < H; y++) PERS[y] = y < HZ ? 256 + (((HZ - y) * 150 / HZ) | 0) : 256;
  for (let i = 0; i < 256; i++) {
    const a = smooth((((i - 70) * 256) / 140) | 0);
    ALPHA[i] = a > 255 ? 255 : a;
  }
  for (let i = 0; i < 256; i++) {
    const u = smooth((((i - 50) * 256) / 90) | 0);
    const d = smooth((((i - 140) * 256) / 100) | 0);
    const r = (u * (256 - d)) >> 8;
    RIM[i] = r > 255 ? 255 : r;
  }
  for (let i = 0; i < 1024; i++) {
    const d2 = i * 2;
    let disc = 0;
    if (d2 < 10) disc = 255;
    else if (d2 < 26) disc = ((26 - d2) * 255) >> 4;
    const halo = ((255 * 900) / (900 + d2 * 9)) | 0;
    const g = disc + ((halo * halo) >> 9);
    GL[i] = g > 255 ? 255 : g;
    GR[i] = ((255 * 600) / (600 + 2 * i)) | 0;
  }
  for (let i = 0; i < 512; i++) {
    const c = smooth((((520 - i * 4) * 256) / 520) | 0);
    CLR[i] = c > 255 ? 255 : c;
  }
  for (let i = 0; i < 256; i++) {
    let v;
    if (i < 48) v = smooth(((i * 256) / 48) | 0);
    else if (i < 160) v = 256;
    else v = smooth((((256 - i) * 256) / 96) | 0);
    EVA[i] = v > 255 ? 255 : v;
  }
}

let CR = 0, CG = 0, CB = 0;
// piecewise linear through keys [x, r, g, b] ascending
function ramp(keys, x) {
  if (x <= keys[0][0]) { CR = keys[0][1]; CG = keys[0][2]; CB = keys[0][3]; return; }
  for (let i = 1; i < keys.length; i++) {
    if (x <= keys[i][0]) {
      const k0 = keys[i - 1], k1 = keys[i];
      const f = ((x - k0[0]) * 256 / (k1[0] - k0[0])) | 0;
      CR = k0[1] + (((k1[1] - k0[1]) * f) >> 8);
      CG = k0[2] + (((k1[2] - k0[2]) * f) >> 8);
      CB = k0[3] + (((k1[3] - k0[3]) * f) >> 8);
      return;
    }
  }
  const k = keys[keys.length - 1];
  CR = k[1]; CG = k[2]; CB = k[3];
}

// the dust, low sun and high sun
const DLOW = [[0, 14, 7, 4], [70, 84, 34, 14], [140, 196, 92, 28], [200, 255, 158, 52], [255, 255, 222, 140]];
const DHIGH = [[0, 22, 13, 8], [70, 104, 60, 30], [140, 206, 128, 56], [200, 250, 192, 104], [255, 255, 240, 190]];
// the sky, low sun and high sun, by row from the top (0) to the horizon (256)
const SLOW = [[0, 70, 38, 28], [96, 184, 100, 42], [256, 252, 156, 62]];
const SHIGH = [[0, 60, 50, 68], [96, 156, 128, 114], [256, 236, 188, 128]];

function newState() {
  return {
    built: false,
    tms: 0, tr: 0,
    u0: 0, v0: 0, ua: 0, va: 0, su0: 500,
    lb: -1, ls: -1, la: -1, ek: 0, rk: 0, wd: 1, sb: 500,
    sunX: 32, sunY: 52, sg: 256,
    ev: 0, evc: 0, evt: 0, eva: 0,
    fc: 0, all: 1,
  };
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables();
  buildTile();
  lightTile(3, 72);
  for (let i = 0; i < 256; i++) GN[i] = (vnoise(i, 0, 12, 21) * 3 + vnoise(i, 0, 40, 22)) >> 2;
  GN[256] = GN[0];
  for (let i = 0; i < 32; i++) GO[i] = (i * 21 + (hash(i, 7, 23) & 31)) & 255;
  for (let x = 0; x < W; x++) {
    const n = vnoise((x * 4) & 255, 40, 8, 5) - 128;
    GRP[x] = 7 + (n > 0 ? n >> 4 : n >> 5);
  }
  const st = params.st;
  st.u0 = (rnd() & 0xffff) << 8;
  st.v0 = (rnd() & 0xffff) << 8;
  for (let b = 0; b < 3; b++) GPH[b] = (rnd() & 0xffff) << 8;
  st.evc = 9000 + (rnd() % 8000);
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
  const load = Math.floor((k1 + 1) * 128);
  const bil = Math.floor(k2 * 64);
  const leanKnob = Math.floor(k3 * 128);
  const sun = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.fc = (st.fc + 1) & 65535;

  // how wide a LED is in the dust, row by row, breathing a little so the wall never stands at the same size twice
  if (bil !== st.lb) {
    st.sb = 200 + ((bil * 600) >> 8);
    st.lb = bil;
  }
  const su0 = (st.sb * (256 + ((SIN[(Math.imul(t, 849) >>> 16) & 1023] * 40) >> 14))) >> 8;
  st.su0 = su0;
  for (let y = 0; y < H; y++) SUR[y] = (su0 * PERS[y]) >> 8;
  VR[HZ] = 0;
  for (let y = HZ - 1; y >= 0; y--) VR[y] = VR[y + 1] - SUR[y];
  for (let y = HZ + 1; y < H; y++) VR[y] = VR[y - 1] + SUR[y];
  // the wind lays the wall over: the texture shears, two slow waves sway its rows, and the top of the wall climbs on one side
  const lean = leanKnob + ((SIN[(Math.imul(t, 528) >>> 16) & 1023] * 32) >> 14); // the wind veers
  for (let x = 0; x < W; x++) ZBX[x] = ((x - 32) * lean * 5) >> 7;
  const pa = Math.imul(t, 1266) >>> 16;
  const pb = Math.imul(t, 2165) >>> 16;
  const wa = su0 * 3;
  const wb = (su0 * 5) >> 2;
  for (let y = 0; y < HZ; y++) {
    UR[y] = -((lean * (HZ - y) * 3) >> 2) + ((SIN[(pa + y * 13) & 1023] * wa) >> 14) + ((SIN[(pb + y * 29) & 1023] * wb) >> 14);
  }
  for (let y = HZ; y < H; y++) UR[y] = 0;
  // how much dust the outflow carries comes in gusts
  const yt = 64 - ((load * 52) >> 8) + ((SIN[(Math.imul(t, 692) >>> 16) & 1023] * 5) >> 14);
  for (let y = 0; y < H; y++) ZB[y] = y < yt ? (y - yt) * 6 : (y - yt) * 5;
  const la = 3 + ((sun * 6) >> 8);
  if (la !== st.la) {
    st.ek = 88 + ((sun * 36) >> 8);
    st.rk = 150 - ((sun * 80) >> 8);
    lightTile(la, 72 + ((sun * 50) >> 8));
    st.la = la;
  }
  if (sun !== st.ls) {
    // the colours follow how high the sun stands
    for (let i = 0; i < 256; i++) {
      ramp(DLOW, i);
      const lr = CR, lg = CG, lb = CB;
      ramp(DHIGH, i);
      RR[i] = lr + (((CR - lr) * sun) >> 8);
      RG[i] = lg + (((CG - lg) * sun) >> 8);
      RB[i] = lb + (((CB - lb) * sun) >> 8);
    }
    for (let y = 0; y < H; y++) {
      const f = y >= HZ ? 256 : ((y * 256) / HZ) | 0;
      ramp(SLOW, f);
      const lr = CR, lg = CG, lb = CB;
      ramp(SHIGH, f);
      SKR[y] = lr + (((CR - lr) * sun) >> 8);
      SKG[y] = lg + (((CG - lg) * sun) >> 8);
      SKB[y] = lb + (((CB - lb) * sun) >> 8);
    }
    for (let i = 0; i < 24; i++) {
      const f = 256 - i * 10;
      GCR[i] = 12 + ((SKR[HZ - 1] * f) >> 11);
      GCG[i] = 6 + ((SKG[HZ - 1] * f) >> 11);
      GCB[i] = 4 + ((SKB[HZ - 1] * f) >> 11);
    }
    st.ls = sun;
  }

  // the dust boils up and drifts with the wind, and the sun wanders a little
  const rise = 40 + ((SIN[(Math.imul(t, 1428) >>> 16) & 1023] * 15) >> 14); // tenths of a LED a second
  st.va += rise * su0 * 26 * ms;
  const dv = (st.va / 1000) | 0;
  st.va -= dv * 1000;
  st.v0 = (st.v0 + dv) & 0xffffff;
  const wind = ((SIN[(Math.imul(t, 1002) >>> 16) & 1023] * 12) >> 14) + ((lean * 28) >> 7); // tenths of a LED a second
  st.ua += wind * su0 * 26 * ms;
  const du = (st.ua / 1000) | 0;
  st.ua -= du * 1000;
  st.u0 = (st.u0 + du) & 0xffffff;
  // three sheets of dust race over the ground, the nearest fastest, all the way the wind blows
  st.wd = wind < 0 ? -1 : 1;
  for (let b = 0; b < 3; b++) {
    GVA[b] += st.wd * GS[b] * GU[b] * ms;
    const dg = (GVA[b] / 1000) | 0;
    GVA[b] -= dg * 1000;
    GPH[b] = (GPH[b] + dg) & 0xffffff;
  }
  st.sunX = 32 + ((SIN[(Math.imul(t, 594) >>> 16) & 1023] * 14) >> 14);
  st.sunY = 54 - ((sun * 46) >> 8) + ((SIN[(Math.imul(t, 945) >>> 16) & 1023] * 5) >> 14);
  st.sg = 256 + ((SIN[(Math.imul(t, 808) >>> 16) & 1023] * 28) >> 14);

  // now and then a hole thins through the wall
  if (!st.ev) {
    st.evc -= ms;
    if (st.evc <= 0) {
      st.ev = 1;
      st.evt = st.tms;
    }
  }
  if (st.ev) {
    const age = (st.tms - st.evt) >>> 0;
    const i = age >> 5;
    if (i >= 256) {
      st.ev = 0;
      st.eva = 0;
      st.evc = 14000 + (rnd() % 26000);
    } else st.eva = EVA[i];
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const u0 = st.u0 >> 8;
  const v0 = st.v0 >> 8;
  const sx = st.sunX, sy = st.sunY;
  const eva = st.eva;
  const ek = st.ek, rk = st.rk;
  // half the rows are cut afresh a frame, the other half stay as they were: the dust moves a tenth of a LED between frames
  const part = st.fc & 1;
  const full = st.all;
  st.all = 0;
  for (let x = 0; x < W; x++) DX2[x] = (x - sx) * (x - sx);
  for (let y = 0; y < H; y++) {
    if (!full && (y & 1) !== part) continue;
    const su = SUR[y];
    const vq = v0 + VR[y] + 256 * 4096;
    const iy = (vq >> 8) & 255;
    const fy = vq & 255;
    const r0 = iy * TN;
    const r1 = ((iy + 1) & 255) * TN;
    let uq = u0 + UR[y] - 32 * su + 256 * 4096;
    const zb = ZB[y];
    const dy2 = (y - sy) * (y - sy);
    const sr = (SKR[y] * st.sg) >> 8, sg = (SKG[y] * st.sg) >> 8, sb = (SKB[y] * st.sg) >> 8;
    for (let x = 0; x < W; x++, uq += su) {
      let r, g2, b2;
      if (y >= HZ + GRP[x]) {
        // the ground, with a sheet of dust racing over it
        const gy = y - HZ;
        const band = gy >> 3;
        const q = ((GPH[band] + x * GU[band]) & 0xffff) + (GO[gy] << 8);
        const gq = q & 0xffff;
        const gi0 = gq >> 8;
        const gf = gq & 255;
        const gn = (GN[gi0] * (256 - gf) + GN[gi0 + 1] * gf) >> 8;
        let a = (gn - 110) * 3;
        a = a < 0 ? 0 : a > 255 ? 255 : a;
        a = (a * (60 + band * 30)) >> 8;
        const ag = 256 - a;
        r = (GCR[gy] * ag + RR[150] * a) >> 8;
        g2 = (GCG[gy] * ag + RG[150] * a) >> 8;
        b2 = (GCB[gy] * ag + RB[150] * a) >> 8;
      } else {
        const ix = (uq >> 8) & 255;
        const ix1 = (ix + 1) & 255;
        const fx = uq & 255;
        const w00 = TILE[r0 + ix], w10 = TILE[r0 + ix1], w01 = TILE[r1 + ix], w11 = TILE[r1 + ix1];
        // the dust and its relief ride one word, 16 bits each, so one multiply blends both
        const top = ((w00 << 8) + Math.imul(w10 - w00, fx)) >>> 0;
        const bot = ((w01 << 8) + Math.imul(w11 - w01, fx)) >>> 0;
        const dTop = top & 0xffff, dBot = bot & 0xffff;
        const eTop = top >>> 16, eBot = bot >>> 16;
        const d = ((dTop << 8) + (dBot - dTop) * fy) >> 16;
        const e = ((eTop << 8) + (eBot - eTop) * fy) >> 16;
        const gi = (DX2[x] + dy2) >> 1;
        let dd = d + zb + ZBX[x];
        if (eva > 0 && gi < 1024) {
          const ci = (DX2[x] + dy2) >> 2;
          if (ci < 512) dd -= (((CLR[ci] * eva) >> 7) * (384 - d)) >> 8;
        }
        dd = dd < 0 ? 0 : dd > 255 ? 255 : dd;
        const al = ALPHA[dd];
        if (al !== 255) {
          // behind the dust: sky, with the sun
          let br = sr, bg = sg, bb = sb;
          if (gi < 1024) {
            const gl = GL[gi];
            br += (gl * 255) >> 8;
            bg += (gl * 236) >> 8;
            bb += (gl * 190) >> 8;
          }
          if (al === 0) {
            r = br;
            g2 = bg;
            b2 = bb;
          } else {
            const rg = gi < 1024 ? 70 + ((GR[gi] * 186) >> 8) : 70;
            let bi = 92 + (((e - 128) * ek) >> 6) + ((((RIM[dd] * rk) >> 8) * rg) >> 8) + ((HZ - y) >> 2);
            bi = bi < 0 ? 0 : bi > 255 ? 255 : bi;
            const ag = 256 - al;
            r = (br * ag + RR[bi] * al) >> 8;
            g2 = (bg * ag + RG[bi] * al) >> 8;
            b2 = (bb * ag + RB[bi] * al) >> 8;
          }
        } else {
          const rg = gi < 1024 ? 70 + ((GR[gi] * 186) >> 8) : 70;
          let bi = 92 + (((e - 128) * ek) >> 6) + ((((RIM[dd] * rk) >> 8) * rg) >> 8) + ((HZ - y) >> 2);
          bi = bi < 0 ? 0 : bi > 255 ? 255 : bi;
          r = RR[bi];
          g2 = RG[bi];
          b2 = RB[bi];
        }
      }
      const m = r > g2 ? (r > b2 ? r : b2) : g2 > b2 ? g2 : b2;
      const o = (y * W + x) * 3;
      if (m < 8) {
        FB[o] = 0;
        FB[o + 1] = 0;
        FB[o + 2] = 0;
      } else {
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g2 > 255 ? 255 : g2;
        FB[o + 2] = b2 > 255 ? 255 : b2;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      if (FB[o] | FB[o + 1] | FB[o + 2]) display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  }
}
