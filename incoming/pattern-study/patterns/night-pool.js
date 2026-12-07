// ===== Patternflow pattern =====
// Title:   Night Pool
// Family:  mood
// Idea:    The panel is the ceiling of a dark room beside a lit pool at night: the water throws a slow net of blue light up onto it that folds, loosens and tightens as the surface moves, now and then goes almost still, and every so often a drop lands and a ring of brighter light runs out across the net.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Caustics read from the curvature of the water, the light falling as one over the determinant of the Jacobian of the refraction map (the focusing argument of Nye, Natural Focusing and Fine Structure of Light, 1999, from memory); original, a mood study
// Round:   382
// ===============================
// @matrix 64x128
// @knobs Chop=-1..1, Depth=0..4, Breeze=-1..1, Tint=0..1
//
// Knob 1: Chop. How the water is moving. At -1 long slow swells lay a few wide loops of light across the ceiling; at 0, the opening, a pool after a swimmer has left, loops about a hand wide; at 1 a wind-ruffled surface breaks the light into a fine quick mesh.
// Knob 2: Depth. How far the light falls from the water to the ceiling. At 0 it only wavers in soft bright and dark patches; at 2, the opening, it gathers into thin bright lines; at 4 the lines cross and fold over each other in a dense knotted net.
// Knob 3: Breeze. Which way the air pushes the water. At 0 the waves come from every side and the net is made of round cells; toward -1 or 1 a breeze from the left or the right lines the waves up and the light runs in long parallel ribbons.
// Knob 4: Tint. The colour of the pool lamp. At 0.06, the opening, a cool aqua light on a navy ceiling; turning it walks the lamp round the colour wheel, through green and violet to rose.

const W = 64;
const H = 128;
const GW = 32; // the light is worked out on a 32 by 64 grid, one cell to 2 by 2 LEDs
const GH = 64;
const NW = 6; // waves on the water

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const COS = (a) => SIN[(a + 256) & 1023];

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// integer square root, rounded down, of 0 <= n < 2^30
function isqrt(n) {
  let r = 0;
  let b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; }
    else r >>= 1;
    b >>= 2;
  }
  return r;
}

// ---- tables ----
const FOC = new Uint8Array(512); // light by |det| of the refraction map, 1/128 steps
const ROWG = new Uint8Array(GH); // the ceiling dims away from the pool, Q8
const WASH = new Uint8Array(GH); // and the pool's own glow washes the near end
const RING = new Uint16Array(64); // a drop's ring across its front, by distance in quarter cells
const ISQ = new Uint16Array(GW * GW + GH * GH + 1); // square root in quarter cells of a squared distance in cells
const PAL = new Uint8Array(256 * 3);
const LG = new Uint8Array(GW * GH); // the light of this frame
// the waves: fixed draws, and what the knobs make of them
const WU = new Int16Array(NW); // direction across half a turn, -256..255, spread evenly
const WFL = new Int16Array(NW); // 0 or 512: which way along it the wave runs
const WM = new Int16Array(NW); // wavelength ratio, Q8
const WA = new Int16Array(NW); // weight, Q8
const WF = new Int32Array(NW); // frequency jitter, Q8
const PH0 = new Uint32Array(NW); // phase now, a turn is 2^32
const DX = new Int32Array(NW); // phase step to the next cell across and down
const DY = new Int32Array(NW);
const OM = new Int32Array(NW); // phase a millisecond
const CXX = new Int32Array(NW); // curvature of each wave, Q12 at full sine
const CYY = new Int32Array(NW);
const CXY = new Int32Array(NW);
const PR = new Uint32Array(NW); // a row's phase while drawing
const LF = new Uint32Array(NW); // each wave's speed wanders on its own slow clock, so the six never fall back into step
const LR = [51747, 32786, 72796, 40140, 60493, 28443]; // 83, 131, 59, 107, 71 and 151 s
const AF = new Uint32Array(NW); // and its heading and its strength on two more
const AR = [37449, 23075, 46280, 27565, 41297, 19609]; // 115, 186, 93, 156, 104 and 219 s
const TH = new Int32Array(NW); // heading the knobs give, a turn is 1024
const KK = new Int32Array(NW); // turns a cell, Q16
const CI = new Int32Array(NW); // curvature, Q12

let CR = 0, CG = 0, CB = 0;
function hsvTo(h, s, v) {
  h = ((h % 1536) + 1536) % 1536;
  const sec = (h >> 8) % 6;
  const f = h & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * f) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec === 0) { CR = v; CG = t; CB = p; }
  else if (sec === 1) { CR = q; CG = v; CB = p; }
  else if (sec === 2) { CR = p; CG = v; CB = t; }
  else if (sec === 3) { CR = p; CG = q; CB = v; }
  else if (sec === 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}
const dh = (deg) => Math.floor((deg * 1092) / 256); // degrees to Q8 sixths

// keys [light, hue degrees, saturation, value], light rising
const PK = [
  [0, 210, 235, 30],
  [56, 198, 228, 52],
  [110, 184, 215, 104],
  [170, 172, 175, 190],
  [225, 166, 105, 245],
  [255, 162, 40, 255],
];
function setPalette(st) {
  const sh = st.hue * 6; // hue 0..256 to Q8 sixths
  for (let i = 0; i < 256; i++) {
    let j = 1;
    while (j < PK.length - 1 && i > PK[j][0]) j++;
    const a = PK[j - 1], b = PK[j];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    const hd = a[1] + (((b[1] - a[1]) * f) >> 8);
    const s = a[2] + (((b[2] - a[2]) * f) >> 8);
    const v = a[3] + (((b[3] - a[3]) * f) >> 8);
    hsvTo(dh(hd) + sh, s, v);
    PAL[i * 3] = CR; PAL[i * 3 + 1] = CG; PAL[i * 3 + 2] = CB;
  }
  st.pal = st.hue;
}

function build(seed) {
  rs = (seed >>> 0) || 1;
  for (let i = 0; i < 8; i++) rnd();
  for (let a = 0; a < 512; a++) {
    // one over |det|, with a floor so the folds stay a few cells wide
    const q = Math.floor(260000 / (a * 32 + 520));
    FOC[a] = q > 255 ? 255 : q;
  }
  for (let y = 0; y < GH; y++) {
    ROWG[y] = 168 + Math.floor((y * 88) / (GH - 1));
    WASH[y] = Math.floor((y * y * 30) / ((GH - 1) * (GH - 1)));
  }
  for (let i = 0; i < 64; i++) {
    // a ring is a crest a few cells wide with a softer trough behind it
    const d = i - 24; // quarter cells from the front, ahead negative
    let v = 0;
    if (d < 0) { const e = 24 + d; v = e > 0 ? Math.floor((e * e * 170) / 576) : 0; }
    else { const e = 40 - d; v = Math.floor((e * e * 170) / 1600); }
    RING[i] = v;
  }
  for (let i = 0; i < ISQ.length; i++) ISQ[i] = isqrt(i * 16);
  const wm = [256, 331, 205, 422, 293, 179];
  const wa = [256, 214, 190, 150, 130, 110];
  for (let i = 0; i < NW; i++) {
    WU[i] = -256 + Math.floor((i * 512 + 256) / NW) + (rnd() & 31) - 16;
    WFL[i] = rnd() & 512;
    WM[i] = wm[i] + (rnd() & 31) - 16;
    WA[i] = wa[i];
    WF[i] = 224 + (rnd() & 63);
    PH0[i] = rnd();
    LF[i] = rnd();
    AF[i] = rnd();
  }
}

function clampi(v, a, b) { return v < a ? a : v > b ? b : v; }

function newState() {
  return {
    built: 0, pal: -1, hue: 15, chop: 128, depth: 128, breeze: 0, kc: -1, kd: -1, kb: -999,
    tr: 0, tms: 0, ca: 0, cb: 0,
    rx: 0, ry: 0, r0: 0, ron: 0, rnext: 0,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.ca = rnd() >>> 0;
  st.cb = rnd() >>> 0;
  st.rnext = 3200 + (rnd() & 2047);
  st.built = 1;
}

// what the knobs make of the waves
function waves(st) {
  // wavelength of the middle wave, cells in Q8: 26 at -1, 13 at 0, 7 at 1
  const c = st.chop;
  const lam = c < 128 ? 6656 - ((3328 * c) >> 7) : 3328 - ((1536 * (c - 128)) >> 7);
  const kb = Math.floor(16777216 / lam); // turns a cell, Q16
  const ab = st.breeze < 0 ? -st.breeze : st.breeze;
  const spread = 256 - ((ab * 222) >> 7); // of the whole circle, Q8
  const base = 256 + st.breeze * 2; // a breeze from the left or the right turns the waves to cross the panel
  // curvature: soft wavering at 0, folding lines at 2, a knotted net at 4
  const sd = 1500 + st.depth * 17;
  for (let i = 0; i < NW; i++) {
    TH[i] = base + ((WU[i] * spread) >> 8) + WFL[i];
    KK[i] = (kb * WM[i]) >> 8;
    // deep-water waves: a wave twice as long runs 1.4 times as fast; short chop moves quickly
    OM[i] = ((isqrt(KK[i] * 4096) * WF[i]) >> 8) * 110;
    CI[i] = (sd * WA[i]) >> 8;
  }
  st.kc = st.chop; st.kd = st.depth; st.kb = st.breeze;
}

// each frame: the headings and strengths as they have wandered, eight degrees and a fifth either way
function sway() {
  for (let i = 0; i < NW; i++) {
    const s = SIN[AF[i] >>> 22];
    const th = (TH[i] + ((s * 24) >> 14)) & 1023;
    const k = KK[i];
    const cs = COS(th), sn = SIN[th];
    DX[i] = Math.imul(k * cs, 4);
    DY[i] = Math.imul(k * sn, 4);
    const ci = (CI[i] * (256 + ((SIN[((AF[i] >>> 22) + 256) & 1023] * 51) >> 14))) >> 8;
    CXX[i] = -((ci * ((cs * cs) >> 14)) >> 14);
    CYY[i] = -((ci * ((sn * sn) >> 14)) >> 14);
    CXY[i] = -((ci * ((cs * sn) >> 14)) >> 14);
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.chop = Math.floor((k1 + 1) * 128);
  st.depth = Math.floor(k2 * 64);
  st.breeze = Math.floor(k3 * 128);
  st.hue = Math.floor(k4 * 256);
  if (st.pal !== st.hue) setPalette(st);
  if (st.kc !== st.chop || st.kd !== st.depth || st.kb !== st.breeze) waves(st);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  for (let i = 0; i < NW; i++) {
    LF[i] = (LF[i] + Math.imul(LR[i], ms)) >>> 0;
    AF[i] = (AF[i] + Math.imul(AR[i], ms)) >>> 0;
    const om = OM[i] + (((OM[i] >> 6) * SIN[LF[i] >>> 22]) >> 12); // 6 per cent either way
    PH0[i] = (PH0[i] - Math.imul(om, ms)) >>> 0;
  }
  sway();
  // the calm comes and goes on two slow clocks that never line up: 47 s and 73 s
  st.ca = (st.ca + Math.imul(91382, ms)) >>> 0;
  st.cb = (st.cb + Math.imul(58836, ms)) >>> 0;
  // a drop
  if (!st.ron && ((st.tms - st.rnext) | 0) >= 0) {
    st.ron = 1;
    st.r0 = st.tms;
    st.rx = 4 + (rnd() % 24);
    st.ry = 8 + (rnd() % 48);
  }
  if (st.ron && ((st.tms - st.r0) | 0) > 9000) {
    st.ron = 0;
    st.rnext = (st.tms + 14000 + (rnd() % 21000)) >>> 0;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  // the calm: 0.78 to 1 of the curvature
  const calm = 228 + ((SIN[st.ca >>> 22] + SIN[st.cb >>> 22]) * 28 >> 15);
  const ra = st.ron ? (st.tms - st.r0) | 0 : 0;
  const rr = (ra * 3) >> 6; // the ring's radius in quarter cells: 11.7 cells a second
  const rfade = st.ron ? 256 - ((ra * 256) / 9000 | 0) : 0;
  // phases are told from the middle of the grid, so a wave that turns swings about the centre
  for (let i = 0; i < NW; i++) PR[i] = (PH0[i] - Math.imul(DX[i], 16) - Math.imul(DY[i], 32)) >>> 0;
  for (let cy = 0; cy < GH; cy++) {
    const g = ROWG[cy];
    let p0 = PR[0], p1 = PR[1], p2 = PR[2], p3 = PR[3], p4 = PR[4], p5 = PR[5];
    const ddy = cy - st.ry;
    for (let cx = 0; cx < GW; cx++) {
      const s0 = SIN[p0 >>> 22], s1 = SIN[p1 >>> 22], s2 = SIN[p2 >>> 22];
      const s3 = SIN[p3 >>> 22], s4 = SIN[p4 >>> 22], s5 = SIN[p5 >>> 22];
      let hxx = (CXX[0] * s0 + CXX[1] * s1 + CXX[2] * s2 + CXX[3] * s3 + CXX[4] * s4 + CXX[5] * s5) >> 14;
      let hyy = (CYY[0] * s0 + CYY[1] * s1 + CYY[2] * s2 + CYY[3] * s3 + CYY[4] * s4 + CYY[5] * s5) >> 14;
      let hxy = (CXY[0] * s0 + CXY[1] * s1 + CXY[2] * s2 + CXY[3] * s3 + CXY[4] * s4 + CXY[5] * s5) >> 14;
      let m = calm;
      let lift = WASH[cy];
      if (st.ron) {
        const ddx = cx - st.rx;
        const r = ISQ[ddx * ddx + ddy * ddy];
        const d = r - rr + 24;
        if (d >= 0 && d < 64) {
          const b = (RING[d] * rfade) >> 8;
          m += b;
          lift += b >> 2;
        }
      }
      hxx = clampi((hxx * m) >> 8, -16384, 16384);
      hyy = clampi((hyy * m) >> 8, -16384, 16384);
      hxy = clampi((hxy * m) >> 8, -16384, 16384);
      const det = ((4096 + hxx) * (4096 + hyy) - hxy * hxy) >> 12;
      const a = (det < 0 ? -det : det) >> 5;
      const v = ((FOC[a > 511 ? 511 : a] * g) >> 8) + lift;
      LG[cy * GW + cx] = v > 255 ? 255 : v;
      p0 = (p0 + DX[0]) >>> 0; p1 = (p1 + DX[1]) >>> 0; p2 = (p2 + DX[2]) >>> 0;
      p3 = (p3 + DX[3]) >>> 0; p4 = (p4 + DX[4]) >>> 0; p5 = (p5 + DX[5]) >>> 0;
    }
    for (let i = 0; i < NW; i++) PR[i] = (PR[i] + DY[i]) >>> 0;
  }
  // up to the LEDs: each LED sits a quarter of the way between two cell centres
  for (let y = 0; y < H; y++) {
    const cy0 = (y - 1) >> 1;
    const ya = cy0 < 0 ? 0 : cy0;
    const yb = cy0 + 1 > GH - 1 ? GH - 1 : cy0 + 1;
    const wy = (y & 1) ? 1 : 3; // weight of the lower cell, quarters
    const ra0 = ya * GW, rb0 = yb * GW;
    for (let x = 0; x < W; x++) {
      const cx0 = (x - 1) >> 1;
      const xa = cx0 < 0 ? 0 : cx0;
      const xb = cx0 + 1 > GW - 1 ? GW - 1 : cx0 + 1;
      const wx = (x & 1) ? 1 : 3;
      const top = LG[ra0 + xa] * (4 - wx) + LG[ra0 + xb] * wx;
      const bot = LG[rb0 + xa] * (4 - wx) + LG[rb0 + xb] * wx;
      const v = (top * (4 - wy) + bot * wy) >> 4;
      const o = v * 3;
      display.setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
    }
  }
}
