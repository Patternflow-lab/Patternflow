// ===== Patternflow pattern =====
// Title:   Slot Light
// Family:  slotlight
// Idea:    Standing in a slot canyon and looking up the passage, four layers of banded sandstone wall step away on both sides toward a bright slit of sky, the walls glowing orange and plum from light that has bounced off the sun's patch on the floor, and a slanting shaft of sun that cannot be seen until someone throws a handful of sand through it, when the grains fall in a curtain, glint as they cross the beam and leave a gold haze that takes ten seconds to settle.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the light shafts of Lower Antelope Canyon, where guides throw sand into the beam so that visitors can see it; sandstone strata cut by flash floods; the picture original, pattern round 359
// Round:   361
// ===============================
// @matrix 64x128
// @knobs Strata=-1..1, Sun=0..4, Sand=-1..1, Narrows=-1..1
//
// Knob 1: Strata. How the rock is banded. At the bottom the bands are wide and the folds slow; turned up the walls
//   are cut into tight, swirling layers with darker seams.
// Knob 2: Sun. How high the sun stands. Low, the beam lies across the passage and the walls burn red; high, it
//   drops almost straight down onto the floor and the walls glow gold.
// Knob 3: Sand. How much sand there is. At the bottom the air is clear and the beam is a lit patch with no shaft;
//   turned up, sand is thrown more often and the beam is never quite clear.
// Knob 4: Narrows. How tight the slot is. At the bottom the walls stand back and the passage is wide; at the top
//   they close to a sliver.

const W = 64;
const H = 128;
const NL = 4; // wall layers, nearest first
const NG = 48; // sand grains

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
  return h & 255;
}

// light, 0..255, to a colour: violet in the shade, plum, red, orange, amber, gold, cream
const RK = [
  [0, 6, 2, 14],
  [40, 46, 10, 56],
  [80, 110, 22, 74],
  [120, 190, 48, 50],
  [160, 240, 104, 38],
  [200, 255, 168, 70],
  [230, 255, 214, 130],
  [255, 255, 244, 205],
];
const RAMP = new Uint8Array(256 * 3);
for (let s = 0; s < RK.length - 1; s++) {
  const a = RK[s], b = RK[s + 1];
  for (let i = a[0]; i <= b[0]; i++) {
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    RAMP[i * 3] = a[1] + (((b[1] - a[1]) * f) >> 8);
    RAMP[i * 3 + 1] = a[2] + (((b[2] - a[2]) * f) >> 8);
    RAMP[i * 3 + 2] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
}

// how dark a band is by its phase: a soft ridge and a sharp seam
const ALBT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const t = i < 128 ? i * 2 : (255 - i) * 2; // triangle 0..254
  const sm = (t * t) >> 8; // 0..252
  const seam = i < 20 ? 255 - i * 12 : 0;
  ALBT[i] = clampi(sm + (seam > 0 ? seam >> 1 : 0), 0, 255);
}

// the glow round the sun's patch by r2 / 4
const GL = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const g = Math.floor((255 * 4096) / (4096 + i * i)) - (i >> 4);
  GL[i] = g < 0 ? 0 : g;
}

// the beam across its width, 0..127 from the centre out, to 0..255
const PROF = new Uint8Array(128);
for (let i = 0; i < 128; i++) {
  const t = 127 - i;
  PROF[i] = (t * t) >> 6;
}

// the bright rim a wall has at its edge, by layer and the depth 0..3
const EG = new Uint8Array(16);
for (let k = 0; k < 4; k++) for (let d = 0; d < 4; d++) EG[k * 4 + d] = d < 3 ? (3 - d) * (k + 1) * 6 : 0;
// the sand floor's strata, Q8
const ALBG = new Uint16Array(256);
for (let i = 0; i < 256; i++) ALBG[i] = 205 + (ALBT[i] >> 2);
// the tables a frame makes for itself: the strata at this contrast, and a light's way to a colour of the ramp
const ALBC = new Uint8Array(256), ALBF = new Uint8Array(256);
const TRI = new Uint16Array(600), TRF = new Uint16Array(256);

// the shade a wall takes by its depth, Q8, flat past 15 LEDs
const SH = new Uint8Array(16);
for (let i = 0; i < 16; i++) SH[i] = 255 - (i * 8 > 120 ? 120 : i * 8);

// where the passage pinches by row: narrow at the sky, full below
const PINCH = new Uint16Array(H);
for (let y = 0; y < H; y++) {
  const t = y < 56 ? y : 56;
  PINCH[y] = 96 + (((t * (112 - t)) * 160) >> 12);
}

// the light from the top down the walls, Q8
// knots of the canyon's bends
const NK = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) NK[i] = hsh(i, 91);
// 0..255 along the canyon at yq Q4 LEDs, a knot every 1 << sh of them, smoothly between
function vnoise(yq, sh, mul, add) {
  const i = yq >> sh;
  const f = ((yq & ((1 << sh) - 1)) << 8) >> sh;
  const sm = (f * f * (768 - 2 * f)) >> 16;
  const a = NK[(i * mul + add) & 1023], b = NK[((i + 1) * mul + add) & 1023];
  return a + (((b - a) * sm) >> 8);
}

const HF = new Uint16Array(H);
for (let y = 0; y < H; y++) HF[y] = 330 - ((y * 170) >> 7);

// smooth value noise, tiled 64 by 64, for the sand haze
const NZ = new Uint8Array(64 * 64);
{
  const CN = new Uint8Array(16 * 16);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) CN[j * 16 + i] = hsh(i, j + 40);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = x >> 2, j = y >> 2;
      let fx = (x & 3) * 64, fy = (y & 3) * 64;
      fx = (fx * fx * (768 - 2 * fx)) >> 16; // smoothstep, 0..256
      fy = (fy * fy * (768 - 2 * fy)) >> 16;
      const i1 = (i + 1) & 15, j1 = (j + 1) & 15;
      const a = CN[j * 16 + i], b = CN[j * 16 + i1], c = CN[j1 * 16 + i], d = CN[j1 * 16 + i1];
      const top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
      NZ[y * 64 + x] = (top * 256 + (bot - top) * fy) >> 16;
    }
  }
}

// how much of a sand throw is left by the time since it passed a row, in quarter seconds
const DEC = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const g = Math.floor((255 * 6) / (6 + i)); // a slow hyperbola, thick at first, a long tail
  DEC[i] = (g * (64 - i)) >> 6;
}

// a cloud over the sun: Q8 of the light left, by the second of its passing
const CLD = [256, 190, 110, 70, 55, 55, 55, 55, 55, 55, 70, 120, 190, 240, 256];

// ---------------------------------------------------------------- the canyon
// each layer's centre line: two bends of the way along the canyon, the long one every 32 LEDs and the short every 16,
// each a value noise on a table that takes 11 hours to come round, and their size in Q4 LEDs; the half width of its gap in Q4 LEDs
const PN1 = [0, 56, 112, 168]; // how far down the canyon each layer's bends sit from the first, Q4 LEDs
const PA1 = [96, 72, 52, 34];
const PN2 = [0, 11, 23, 34];
const PA2 = [50, 38, 28, 18];
const WF = [14, 18, 12, 16]; // the roughness of the edge, Q4 LEDs
const HWQ = [384, 280, 184, 104];
const AMB = [80, 120, 155, 190]; // the light on each layer's walls before the sun's patch
const CUK = [86, 100, 118, 136]; // each layer's bands run this much closer or wider, Q6
const YFL = [126, 119, 112, 105]; // the floor line of each layer
const YFG = 97; // and the floor line in the far gap

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    sc: 0, // the scroll, 2^20 of a Q4 LED
    sch: 0, // and how many times it has come round
    sd: new Uint32Array([0x13000000, 0x67000000, 0xb2000000]),
    nw: new Uint32Array([0, 0]), // where the haze has got to
    fog: 0, cu: 40, wamp: 40, con: 120, nf: 256, slope: 40, hx: 20, hy: 90, bw: 6,
    suni: 150, patch: 180, ambk: 90, warm: 235, evamp: 120, bhaze: 20, ngr: 20, gapmin: 60000000, gapspan: 50000000,
    ev: new Int32Array([-1, -1]),
    evt: 9000000,
    cl: -1,
    clt: 70000000,
    clk: 256,
    gx: new Int32Array(NG), gy: new Int32Array(NG), gvx: new Int32Array(NG), gvy: new Int32Array(NG),
    gp: new Uint16Array(NG), gl: new Int32Array(NG), // sway phase, and the life left
    XL: new Int16Array(H * NL), XR: new Int16Array(H * NL),
    ENV: new Uint8Array(H),
    GM: new Uint8Array(W * H),
    GR: new Uint8Array(H), // the rows a grain has touched this frame
    KS: new Uint8Array(W), DS: new Uint8Array(W), // a row's layer and depth into it
    RB: new Uint8Array(W * 3), // and its colours before they go to the panel
    WB: new Int32Array(NL), PB: new Int32Array(NL), AH: new Int32Array(NL), CS: new Int32Array(NL),
  };
}

export function setup(params) {
  params.st = newState();
}

function spawn(st, i, anywhere) {
  const top = 4;
  const xt = st.hx + (((st.hy - top) * st.slope) >> 8);
  const r = rnd32() >>> 8;
  st.gx[i] = ((xt + ((r % 11) - 5)) << 4);
  st.gy[i] = (top << 4) + ((r >> 4) % 64);
  st.gvx[i] = ((r >> 8) % 61) - 30 - (st.slope >> 4);
  st.gvy[i] = 150 + ((r >> 12) % 110);
  st.gp[i] = (r >> 3) & 4095;
  st.gl[i] = 5000000 + ((r >> 6) % 4000000);
  if (anywhere) {
    const u = rnd32() >>> 8;
    const dy = ((u % (st.hy - top)) << 4);
    st.gy[i] += dy;
    st.gx[i] -= ((dy >> 4) * st.slope) >> 4;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const sv = Math.floor((v0 + 1) * 128 + 0.5);
  const eq = Math.floor(v1 * 64 + 0.5);
  const aq = Math.floor((v2 + 1) * 128 + 0.5);
  const nq = Math.floor((v3 + 1) * 128 + 0.5);

  st.cu = 14 + ((sv * 44) >> 8);
  st.wamp = 16 + ((sv * 90) >> 8);
  st.con = 110 + ((sv * 120) >> 8);
  st.nf = 397 - ((nq * 282) >> 8);
  st.slope = 72 - ((eq * 55) >> 8);
  st.suni = 120 + ((eq * 100) >> 8);
  st.patch = 120 + ((eq * 60) >> 8);
  st.ambk = 200 + ((eq * 110) >> 8);
  st.warm = 215 + ((eq * 40) >> 8);
  st.fog = aq > 128 ? ((aq - 128) * (aq - 128)) >> 7 : 0; // the air is clear to the middle of the knob
  st.evamp = 60 + ((aq * 195) >> 8);
  st.bhaze = 4 + ((aq * 40) >> 8);
  st.ngr = 10 + ((aq * 34) >> 8);
  st.gapmin = 110000000 - Math.floor((aq * 94000000) / 256);
  st.gapspan = Math.floor(st.gapmin / 2);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  const nsc = add(st.sc, 12);
  if (nsc < st.sc) st.sch++;
  st.sc = nsc;
  st.sd[0] = add(st.sd[0], 7);
  st.sd[1] = add(st.sd[1], 11);
  st.sd[2] = add(st.sd[2], 5);
  st.nw[0] = add(st.nw[0], 3);
  st.nw[1] = add(st.nw[1], 41);

  // the sun creeps along its way
  const s0 = SIN[(st.sd[0] >>> 20) & 4095], s1 = SIN[(st.sd[1] >>> 20) & 4095];
  const e = 84 + ((eq * 20) >> 8);
  st.hy = e + ((s1 * 3) >> 14);
  st.slope += (s0 * 8) >> 14;
  st.hx = 34 + (((s0 * 4) >> 14)) - (((st.hy - 3) * st.slope) >> 8);
  st.bw = 4 + ((256 - eq) >> 6);

  // a handful of sand is thrown now and then
  for (let s = 0; s < 2; s++) {
    if (st.ev[s] >= 0) {
      st.ev[s] += us;
      if (st.ev[s] > 24000000) st.ev[s] = -1;
    }
  }
  st.evt -= us;
  if (st.evt <= 0) {
    const s = st.ev[0] < 0 ? 0 : st.ev[1] < 0 ? 1 : st.ev[0] > st.ev[1] ? 0 : 1;
    st.ev[s] = 0;
    st.evt = st.gapmin + Math.floor(((rnd32() >>> 8) * st.gapspan) / 16777216);
  }
  // and a cloud crosses the sun
  if (st.cl >= 0) {
    st.cl += us;
    if (st.cl >= 14000000) st.cl = -1;
  }
  st.clt -= us;
  if (st.clt <= 0) {
    if (st.cl < 0) st.cl = 0;
    st.clt = 50000000 + Math.floor(((rnd32() >>> 8) * 60000000) / 16777216);
  }
  st.clk = st.cl < 0 ? 256 : CLD[Math.min(14, Math.floor(st.cl / 1000000))];

  // the grains
  let hot = 0;
  for (let s = 0; s < 2; s++) if (st.ev[s] >= 0 && st.ev[s] < 2400000) hot = 1;
  if (!st.init) {
    st.ev[0] = 1500000;
    st.evt = 40000000;
    st.cl = -1;
    for (let i = 0; i < NG; i++) {
      spawn(st, i, true);
      st.gl[i] = 300000 + ((rnd32() >>> 8) % 6000000);
    }
  }
  for (let i = 0; i < NG; i++) {
    st.gl[i] -= us;
    const sway = (SIN[(st.gp[i] + (st.sd[2] >>> 21)) & 4095] * 24) >> 14;
    st.gx[i] += Math.trunc(((st.gvx[i] + sway) * us) / 1000000);
    st.gy[i] += Math.trunc((st.gvy[i] * us) / 1000000);
    if (st.gl[i] <= 0 || st.gy[i] > (st.hy + 6) << 4 || st.gx[i] < 0 || st.gx[i] > (W - 1) << 4) {
      if (i < st.ngr && (hot || (rnd32() >>> 8) % 100 < 4)) spawn(st, i, false);
      else {
        st.gl[i] = 0;
        st.gy[i] = 4000;
      }
    }
  }
  st.init = true;
}

// ---------------------------------------------------------------- draw
export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const yo = st.sch * 4096 + (st.sc >>> 20);
  const off = yo & 8191;
  const scy = st.cu, wamp = st.wamp, con = st.con, nf = st.nf;
  const hx = st.hx, hy = st.hy, slope = st.slope, bw = st.bw;
  const XL = st.XL, XR = st.XR, ENV = st.ENV;
  const KS = st.KS, DS = st.DS, RB = st.RB, GR = st.GR, WB = st.WB, PB = st.PB, AH = st.AH, CS = st.CS;
  const wnx = st.nw[0] >>> 20, wny = st.nw[1] >>> 20;
  const yt = 4;
  const clk = st.clk;
  const exp = 236 + ((SIN[(st.sd[1] >>> 20) & 4095] * 20) >> 14);

  // what is left of the sand that was thrown, at each row, Q8
  for (let y = 0; y < H; y++) {
    let a = st.bhaze;
    for (let s = 0; s < 2; s++) {
      const age = st.ev[s];
      if (age < 0) continue;
      const tp = age - (y - yt) * 40000; // the front falls 25 LEDs a second
      if (tp < 0) continue;
      const q = tp >> 18;
      a += (DEC[q > 63 ? 63 : q] * st.evamp) >> 8;
    }
    ENV[y] = a > 255 ? 255 : a;
  }

  // the edges of every layer
  for (let y = 0; y < H; y++) {
    const Y = (y << 4) + off;
    const Yn = (y << 4) + yo;
    let pl = -1, pr = 100;
    for (let k = 0; k < NL; k++) {
      const pa = vnoise(Yn + PN1[k], 9, 1, 0) - 128;
      const pb = vnoise(Yn + PN2[k], 8, 5, 333) - 128;
      const pw = SIN[(((Y * 36) >> 2) + k * 777) & 4095];
      const path = (pa * PA1[k] * 5 + pb * PA2[k] * 5) >> 9;
      const hw = (((HWQ[k] * nf) >> 8) * PINCH[y]) >> 8;
      const wob = (pw * WF[k]) >> 14;
      let l = (512 + path - hw + wob) >> 4;
      let r = (512 + path + hw + wob) >> 4;
      if (l < pl + 2) l = pl + 2;
      if (r > pr - 2) r = pr - 2;
      if (r < l + 2) r = l + 2;
      pl = l;
      pr = r;
      XL[y * NL + k] = l;
      XR[y * NL + k] = r;
    }
  }

  const bi = st.suni, patchk = st.patch;
  const ambk = st.ambk, warm = st.warm;
  const fw = st.fog;
  // the grains are splashed into a map of light first, and each LED takes what is on it
  const GM = st.GM;
  for (let i = 0; i < NG; i++) {
    if (st.gl[i] <= 0) continue;
    const gx = st.gx[i], gy = st.gy[i];
    const x0 = gx >> 4, y0 = gy >> 4;
    if (y0 < yt || y0 >= H - 1 || x0 < 0 || x0 >= W - 1) continue;
    const fx = gx & 15, fy = gy & 15;
    const xbg = hx + (((hy - y0) * slope) >> 8);
    const ax = x0 - xbg < 0 ? xbg - x0 : x0 - xbg;
    const wd = bw + ((hy - y0) >> 5) + (fw >> 4);
    if (ax >= wd) continue;
    const u = ((ax * 127) / wd) | 0;
    const lit = (PROF[u] * bi * clk) >> 16;
    GR[y0] = 1;
    GR[y0 + 1] = 1;
    for (let q = 0; q < 4; q++) {
      const wx = q & 1 ? fx : 16 - fx, wy = q & 2 ? fy : 16 - fy;
      const a = (wx * wy * lit) >> 8;
      const p = (y0 + (q >> 1)) * W + x0 + (q & 1);
      const v = GM[p] + a;
      GM[p] = v > 255 ? 255 : v;
    }
  }

  const sky = [214, 230, 255];
  const wamp4 = wamp >> 2, con4 = con >> 2;
  const warm2 = warm + 20 > 255 ? 255 : warm + 20;
  for (let i = 0; i < 256; i++) {
    ALBC[i] = 255 - ((ALBT[i] * con) >> 8);
    ALBF[i] = 255 - ((ALBT[i] * con4) >> 8);
    TRF[i] = ((i * warm2) >> 8) * 3;
  }
  for (let i = 0; i < 600; i++) {
    const l = (i * exp) >> 8;
    TRI[i] = (((l > 255 ? 255 : l) * warm) >> 8) * 3;
  }
  for (let k = 0; k < NL; k++) CS[k] = (scy * CUK[k]) >> 6;
  for (let y = 0; y < H; y++) {
    const rb = y * NL;
    const dy2 = (y - hy) * (y - hy) * 3;
    const hf = (HF[y] * ambk) >> 8;
    const Y = (y << 4) + off;
    // which layer each LED of the row is in, and how far into it. The nearest wins.
    KS.fill(255);
    let xl = 0;
    for (let q = 0; q < NL; q++) {
      const e = XL[rb + q];
      for (; xl < e && xl < W; xl++) {
        KS[xl] = q;
        DS[xl] = e - xl;
      }
    }
    let xr = W - 1, prm = 1000;
    for (let q = 0; q < NL; q++) {
      const e = XR[rb + q];
      if (e < prm) {
        prm = e;
        for (; xr > e; xr--) {
          if (KS[xr] > q) {
            KS[xr] = q;
            DS[xr] = xr - e;
          }
        }
      }
    }
    for (let k = 0; k < NL; k++) {
      WB[k] = (Y >> 1) * 5 + k * 600;
      PB[k] = ((Y * 3) >> 4) + k * 70;
      AH[k] = (AMB[k] * hf) >> 8;
    }
    // the beam on this row
    const inBeam = y >= yt && y <= hy;
    const xb = hx + (((hy - y) * slope) >> 8);
    const wd = bw + ((hy - y) >> 5) + (fw >> 4);
    const bx0 = inBeam ? xb - wd + 1 : 1000, bx1 = inBeam ? xb + wd - 1 : -1000;
    const env = ENV[y];
    const bf = (hy - y + 1) * 32 > 256 ? 256 : (hy - y + 1) * 32; // the shaft thins out over its last eight rows
    const gpr = dy2 < 1024;
    const fr = y >= 113;
    // the far wall's light on this row
    const fL0 = y < 14 ? 255 - y * 8 : 143 - (((y - 14) * 70) >> 6);
    const fL = (fL0 * (200 + (clk >> 3))) >> 8;
    const sw = y < 40 ? 200 - y * 5 : 0;
    const fph = y * scy, fsx = (Y >> 1) * 3;
    for (let x = 0; x < W; x++) {
      const k = KS[x] === 255 ? -1 : KS[x];
      const d = DS[x];
      let r, g, b;
      let gl = 0;
      if (gpr) {
        const t = (x - hx) * (x - hx) * 2 + dy2;
        if (t < 1024) gl = (GL[t >> 2] * patchk) >> 8;
      }
      let dxc = 0;
      if (fr) dxc = x - 32 < 0 ? 32 - x : x - 32;
      if (fr && y >= 113 + ((dxc * dxc) >> 6)) {
        // the sand floor
        const ph = (y * 22 + ((SIN[(x * 43 + y * 9) & 4095] * 30) >> 14)) & 255;
        const L = ((150 + ((gl * 5) >> 2) - dxc - ((y - 113) >> 1)) * ALBG[ph]) >> 8;
        const ri = TRI[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
      } else if (k < 0) {
        // the far wall at the end of the passage, banded across
        const ph = (fph + ((SIN[(x * 29 + fsx) & 4095] * wamp4) >> 14)) & 255;
        let L = (((fL + (gl >> 1)) * ALBF[ph]) >> 8);
        if (L > 255) L = 255;
        const ri = TRF[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
        if (sw > 0) {
          r = (r * (256 - sw) + sky[0] * sw) >> 8;
          g = (g * (256 - sw) + sky[1] * sw) >> 8;
          b = (b * (256 - sw) + sky[2] * sw) >> 8;
        }
      } else {
        // a wall: bands that run with the edge, bent by the swirl of the rock
        const wr = SIN[(WB[k] + d * 59) & 4095];
        const ph = (d * CS[k] + PB[k] + ((wr * wamp) >> 14)) & 255;
        const sh = SH[d > 15 ? 15 : d];
        const al = ALBC[ph];
        const al2 = gl ? al + (((255 - al) * gl) >> 8) : al;
        const L = (((AH[k] * sh) >> 8) + gl + EG[k * 4 + (d > 3 ? 3 : d)]) * al2 >> 8;
        const ri = TRI[L];
        r = RAMP[ri]; g = RAMP[ri + 1]; b = RAMP[ri + 2];
      }
      RB[x * 3] = r; RB[x * 3 + 1] = g; RB[x * 3 + 2] = b;
    }
    // sand in the air: a warm fog, hottest by the shaft, over everything but the nearest wall
    if (fw) {
      for (let x = 0; x < W; x++) {
        if (KS[x] === 0) continue;
        const pr = 100 - ((x - xb < 0 ? xb - x : x - xb) << 2);
        const fi = (150 + (pr > 0 ? pr >> 1 : 0)) * 3;
        RB[x * 3] = (RB[x * 3] * (256 - fw) + RAMP[fi] * fw) >> 8;
        RB[x * 3 + 1] = (RB[x * 3 + 1] * (256 - fw) + RAMP[fi + 1] * fw) >> 8;
        RB[x * 3 + 2] = (RB[x * 3 + 2] * (256 - fw) + RAMP[fi + 2] * fw) >> 8;
      }
    }
    // the shaft, in front of everything but the nearest wall
    for (let x = bx0 < 0 ? 0 : bx0, xz = bx1 > W - 1 ? W - 1 : bx1; x <= xz; x++) {
      if (KS[x] === 0) continue;
      const ax = x - xb < 0 ? xb - x : x - xb;
      const u = (ax * 127) / wd | 0;
      const nz = (NZ[((y * 1 - (wny >> 3)) & 63) * 64 + ((x + (wnx >> 4)) & 63)] + NZ[((((y * 2 - (wny >> 2)) >> 0) & 63) * 64) + (((x * 2) + (wnx >> 3)) & 63)]) >> 1;
      let hz = (env * (96 + nz)) >> 8;
      hz = (hz * PROF[u]) >> 8;
      hz = (hz * bi * clk) >> 13;
      hz = (hz * bf) >> 8;
      if (hz > 255) hz = 255;
      const br = (hz * 255) >> 8, bg = (hz * 224) >> 8, bb = (hz * 160) >> 8;
      RB[x * 3] = 255 - (((255 - RB[x * 3]) * (255 - br)) >> 8);
      RB[x * 3 + 1] = 255 - (((255 - RB[x * 3 + 1]) * (255 - bg)) >> 8);
      RB[x * 3 + 2] = 255 - (((255 - RB[x * 3 + 2]) * (255 - bb)) >> 8);
    }
    if (GR[y]) {
      for (let x = 0; x < W; x++) {
        const gm = GM[y * W + x];
        if (!gm) continue;
        GM[y * W + x] = 0;
        if (KS[x] === 0) continue;
        RB[x * 3] = 255 - (((255 - RB[x * 3]) * (255 - gm)) >> 8);
        RB[x * 3 + 1] = 255 - (((255 - RB[x * 3 + 1]) * (255 - ((gm * 232) >> 8))) >> 8);
        RB[x * 3 + 2] = 255 - (((255 - RB[x * 3 + 2]) * (255 - ((gm * 190) >> 8))) >> 8);
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, RB[x * 3], RB[x * 3 + 1], RB[x * 3 + 2]);
    GR[y] = 0;
  }
}
