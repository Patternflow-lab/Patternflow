// ===== Patternflow pattern =====
// Title:   Stagnation Point
// Family:  reentry
// Idea:    A sample capsule falls back through the night air at hypersonic speed, so a thin white-hot shock cap clings to its blunt nose where the air stops dead, the hot gas sweeps round the shoulders into a wake that is hollow behind the dark body, necks in and then breaks into streaks that run away upward and cool from yellow to red, sparks of ablator stream off, and now and then a piece of the shield peels away and burns out on its own short tail.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Atmospheric entry of a blunt body: the detached bow shock and its stagnation point, the hollow near wake and its neck (after the Hayabusa capsule's return over Woomera, 13 June 2010; from memory); original, pattern round 381
// Round:   383
// ===============================
// @matrix 64x128
// @knobs Skin=-1..1, Pitch=0..4, Depth=-1..1, Breakup=0..1
//
// Knob 1: Skin. What the heat shield is made of. At -1 it is bare ceramic, so the sheath is violet and white and almost nothing flakes off; at 0, the opening, it is charring carbon and the glow runs yellow to orange to red; at 1 it carries copper and the glow and the sparks go green.
// Knob 2: Pitch. How far the capsule is tilted to the air stream. At 0 it leans left, so its shock cap is pushed to one side while the wake still runs straight up; at 2, the opening, it flies nose first; at 4 it leans right.
// Knob 3: Depth. How deep into the air it has fallen. At -1 the air is thin, the shock cap swells into a faint violet bubble and the wake is short; at 0, the opening, the heating is at its peak with a white-hot cap and a long wake; at 1 the air is dense and the glow shrinks to a thin red rim over a short wake.
// Knob 4: Breakup. How much of the shield comes away. At 0 the capsule is whole and sheds a few sparks; at 0.06, the opening, a piece breaks off every half minute or so; at 1 sparks pour off it and pieces peel away every few seconds.

const W = 64;
const H = 128;
const LANES = 12;
const NS = 48; // sparks
const NF = 3; // pieces of shield
const RB = 9; // the body's radius in LEDs
const RBQ = RB * 16;
const NRT = 5184; // squared distance in Q8, over 64, out to 36 LEDs
const CONEQ = 14 * 16; // the backshell's length, Q4 LEDs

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

// value noise along a ring of 256 entries, P cells round it, 0 to 255
function vn1(i, P, s) {
  const g = i * P;
  const ix = g >> 8;
  let f = g & 255;
  f = (f * f * (768 - 2 * f)) >> 16;
  const ix1 = ix + 1 === P ? 0 : ix + 1;
  const a = hash(ix, 0, s) & 255;
  const b = hash(ix1, 0, s) & 255;
  return (a * (256 - f) + b * f) >> 8;
}

function isqrt(v) {
  let r = 0;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

function smooth(v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  const r = (v * v * (768 - 2 * v)) >> 16;
  return r > 255 ? 255 : r;
}

// ---- tables that never change ----
const EXPT = new Uint8Array(512); // 255 * exp(-i / 32)
const RT = new Uint16Array(NRT); // distance in Q4 LEDs by squared distance
const INVR = new Uint32Array(NRT); // 65536 over the distance in LEDs
const SH = new Uint8Array(384); // the hot layer by how far across it, 256 at the shock
const VS = new Uint8Array(384); // the violet at the shock front and outside it
const BRT = new Uint8Array(257); // how much of the layer shows by angle off the nose
const HAZ = new Uint8Array(1300); // the halo round the body by squared distance in LEDs
const WB = new Int32Array(128); // the wake's half width by distance behind the body, Q8 LEDs
const HFT = new Int32Array(128); // how hollow the wake still is, 256 to 0
const WIN = new Int32Array(16); // how much of the wake has lit by distance behind the body, 0 to 256
const GRW = new Int32Array(32); // how much of the trail's fattening or thinning has come on by distance behind the body, 0 to 255
const BEND = new Int32Array(128); // how far the wake has turned from the body's axis to the stream, Q8 LEDs
const SWA = new Int32Array(128); // how far the wake sways, Q8 LEDs
const HWT = new Int32Array(CONEQ + 1); // the backshell's half width by distance behind the centre, Q4 LEDs
const PWH = new Uint8Array(64); // the wake across, hollow: two bright sheets, a dark core
const PWF = new Uint8Array(64); // and filled
const EDG = new Uint8Array(64); // the violet at the wake's edge
const GAM = new Uint8Array(256); // lifts the middle of the heat
const STT = new Uint8Array(LANES * 256); // streaks, a ring of 256 along each lane
const SCL = new Int32Array(LANES); // entries along a lane per LED
const SPD = new Int32Array(LANES); // entries along a lane a second
const CHT = new Uint8Array(64 * 64); // the shield's char: cracks over dark cells
const ASN = new Uint8Array(257); // how far round the capsule a point is by how far across it, 0 to 63
const FRG = new Uint8Array(64); // a piece of shield by squared distance in LEDs
const TLP = new Uint8Array(32); // a piece's tail by distance behind it

// ---- tables that follow the knobs ----
const INVD = new Int32Array(257); // 2^20 over the shock's distance from the wall, by angle off the nose
const PR = new Int32Array(256); // the glow's colour by heat
const PG = new Int32Array(256);
const PB = new Int32Array(256);
const VR = new Int32Array(256); // and the violet's
const VG = new Int32Array(256);
const VBL = new Int32Array(256);
const PH = new Int32Array(LANES); // where each lane's streaks have got to, Q8 entries
const XCR = new Int32Array(H); // the wake's centre by row, Q8 LEDs
const IWR = new Int32Array(H); // 2^24 over its half width
const HFR = new Int32Array(H); // how hollow, by row
const RFA = new Int32Array(H); // how bright, by row, down the left of the wake
const RFB = new Int32Array(H); // and the right
const KR1 = new Uint8Array(256); // packets of heat that run up the wake, two rings that never line up
const KR2 = new Uint8Array(256);
const RVR = new Int32Array(H); // how much violet at the edge, by row
const DXQ2 = new Int32Array(W);
const OB = new Uint8Array(W * H); // 1 where the body is
const HB = new Uint8Array(W * H); // heat, 0 to 255
const VB = new Uint8Array(W * H); // violet haze, 0 to 255

// sparks
const SX = new Int32Array(NS);
const SY = new Int32Array(NS);
const SVX = new Int32Array(NS);
const SVY = new Int32Array(NS);
const SL = new Int32Array(NS);
const SL0 = new Int32Array(NS);
const SHT = new Int32Array(NS);
// pieces of shield
const FX = new Int32Array(NF);
const FY = new Int32Array(NF);
const FVX = new Int32Array(NF);
const FVY = new Int32Array(NF);
const FLF = new Int32Array(NF);
const FSZ = new Int32Array(NF);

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

// the glow by heat: bare ceramic, charring carbon, copper
const GBARE = [[0, 0, 0, 0], [50, 56, 12, 96], [110, 120, 64, 220], [170, 176, 176, 255], [255, 244, 246, 255]];
const GCHAR = [[0, 0, 0, 0], [40, 96, 8, 0], [90, 214, 44, 4], [140, 255, 104, 8], [190, 255, 172, 36], [230, 255, 226, 120], [255, 255, 250, 232]];
const GCOP = [[0, 0, 0, 0], [50, 0, 70, 18], [110, 20, 190, 64], [170, 150, 255, 120], [255, 236, 255, 232]];
// the violet haze: blue, magenta, teal
const VBARE = [[0, 0, 0, 0], [255, 56, 84, 255]];
const VCHAR = [[0, 0, 0, 0], [255, 168, 36, 204]];
const VCOP = [[0, 0, 0, 0], [255, 16, 220, 150]];

function buildTables() {
  let e = 65536;
  for (let i = 0; i < 512; i++) {
    EXPT[i] = (e * 255 + 32768) >> 16;
    e = Math.floor((e * 63518 + 32768) / 65536);
  }
  for (let i = 0; i < NRT; i++) {
    RT[i] = isqrt(i * 64);
    INVR[i] = i === 0 ? 0 : Math.floor(1048576 / RT[i]);
  }
  // the hot layer: white at the wall, cooling outward, cut off at the shock
  for (let s = 0; s < 384; s++) {
    const w1 = s < 70 ? 255 : EXPT[Math.min(511, (((s - 70) * 32) / 130) | 0)];
    const sheath = 128 + ((w1 * 127) >> 8);
    const cut = s > 256 ? EXPT[Math.min(511, (((s - 256) * 32) / 20) | 0)] : 255;
    SH[s] = (sheath * cut) >> 8;
    const d = s - 262;
    const bump = EXPT[Math.min(511, (d * d) >> 7)];
    const tail = s > 256 ? (90 * EXPT[Math.min(511, (((s - 256) * 32) / 60) | 0)]) >> 8 : sheath >> 3;
    VS[s] = Math.max((bump * 140) >> 8, tail);
  }
  for (let ci = 0; ci <= 256; ci++) BRT[ci] = smooth((((ci * 2 - 256 + 170) * 256) / 340) | 0);
  for (let i = 0; i < 1300; i++) {
    const h = ((255 * 700) / (700 + i * 5)) | 0;
    HAZ[i] = (h * h) >> 8;
  }
  // the wake's width, narrowing to a neck 24 LEDs behind the body and widening again
  const RW = 14 * 256 + 128;
  const WN = (RW * 112) >> 8;
  for (let s = 0; s < 128; s++) {
    if (s <= 24) WB[s] = RW - (((RW - WN) * smooth(((s * 256) / 24) | 0)) >> 8);
    else WB[s] = WN + (s - 24) * 14;
    HFT[s] = Math.max(0, 256 - (((s * 256) / 34) | 0));
    BEND[s] = ((6656 * (255 - EXPT[Math.min(511, ((s * 32) / 26) | 0)])) / 255) | 0;
    SWA[s] = 380 + (((s * 8 * 256) / 100) | 0);
  }
  for (let s = 0; s < 32; s++) GRW[s] = smooth((((s + 1) * 256) / 28) | 0);
  for (let s = 0; s < 16; s++) WIN[s] = s >= 12 ? 256 : smooth((((s + 1) * 256) / 13) | 0);
  for (let p = 0; p <= CONEQ; p++) HWT[p] = Math.floor((RBQ * (448 - p)) / 448);
  // the wake across
  for (let ni = 0; ni < 64; ni++) {
    const x = ni * 4 + 2;
    const win = 256 - smooth((((x - 200) * 256) / 56) | 0);
    const dh = (((x - 178) * 256) / 52) | 0;
    const ridge = EXPT[Math.min(511, (dh * dh) >> 11)];
    PWH[ni] = ((((ridge * 230) >> 8) * win) >> 8) + ((26 * win) >> 8);
    const df = ((x * 256) / 120) | 0;
    const core = EXPT[Math.min(511, (df * df) >> 11)];
    PWF[ni] = ((((core * 200) >> 8) + 40) * win) >> 8;
    const de = (((x - 250) * 256) / 56) | 0;
    EDG[ni] = EXPT[Math.min(511, (de * de) >> 11)];
  }
  for (let i = 0; i < 256; i++) GAM[i] = (i + isqrt(i * 255)) >> 1;
  for (let i = 0; i < 256; i++) {
    const v1 = 128 + (((vn1(i, 9, 71) * 3 + vn1(i, 23, 72)) >> 2) - 128) * 2;
    const v2 = 128 + (((vn1(i, 7, 73) * 3 + vn1(i, 19, 74)) >> 2) - 128) * 2;
    KR1[i] = v1 < 0 ? 0 : v1 > 255 ? 255 : v1;
    KR2[i] = v2 < 0 ? 0 : v2 > 255 ? 255 : v2;
  }
  // streaks: noise along each lane, one value a lane, with dashes and gaps
  for (let l = 0; l < LANES; l++) {
    for (let i = 0; i < 256; i++) {
      const v = (vn1(i, 7, 31 + l) * 2 + vn1(i, 19, 91 + l) + vn1(i, 41, 17 + l)) >> 2;
      const c = (v - 88) * 4;
      STT[l * 256 + i] = c < 0 ? 0 : c > 255 ? 255 : c;
    }
    SCL[l] = 2;
    const dl = (((l * 2 - (LANES - 1)) * 256) / 14) | 0;
    SPD[l] = 36 + ((EXPT[Math.min(511, (dl * dl) >> 11)] * 44) >> 8) + (hash(l, 5, 9) & 15);
  }
  // the char: dark plates with glowing cracks between them, round a torus of 64 by 64
  for (let ty = 0; ty < 64; ty++) {
    for (let tx = 0; tx < 64; tx++) {
      let d1 = 1 << 30, d2 = 1 << 30, c1 = 0;
      const gx = (tx >> 4);
      const gy = (ty >> 4);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = gx + ox;
          const cy = gy + oy;
          const h = hash(((cx % 4) + 4) % 4, ((cy % 4) + 4) % 4, 5);
          const px = cx * 16 + (h & 7) + 4;
          const py = cy * 16 + ((h >>> 3) & 7) + 4;
          const dx = tx - px;
          const dy = ty - py;
          const dd = dx * dx + dy * dy;
          if (dd < d1) { d2 = d1; d1 = dd; c1 = h; } else if (dd < d2) d2 = dd;
        }
      }
      const edge = isqrt(d2 * 16) - isqrt(d1 * 16);
      const cell = 14 + ((c1 >>> 8) & 15);
      const cr = edge < 20 ? smooth((20 - edge) * 14) : 0;
      CHT[ty * 64 + tx] = Math.min(255, cell + ((cr * 215) >> 8));
    }
  }
  for (let i = 0; i <= 256; i++) {
    // a round capsule seen from the side: how far round the surface a point is, by how far across
    const x = i - 128;
    const r = isqrt(16384 - x * x);
    ASN[i] = x < 0 ? 32 - ((r * 32) / 128 | 0) : 32 + 32 - ((r * 32) / 128 | 0) - (x === 0 ? 1 : 0);
  }
  // a piece of shield and its tail
  for (let i = 0; i < 64; i++) {
    const g = ((255 * 6) / (6 + i)) | 0;
    FRG[i] = (g * g) >> 8;
  }
  for (let j = 0; j < 32; j++) TLP[j] = (210 * EXPT[Math.min(511, ((j * 32) / 9) | 0)]) >> 8;
}

function newState() {
  return {
    built: false,
    tms: 0, tr: 0, fc: 0,
    cxq: 8192, cyq: 22528, // the body's centre, Q8 LEDs
    sa: 0, ca: 16384, fsa: 0, fca: 16384, tan: 0, tfl: 0,
    ds: 256, hf: 256, hz: 200, wl: 40, wbf: 256, wsc: 256,
    ska: 150, roll: 0, ra: 0, cg: 256,
    sc: 0, evc: 9000, flash: 0,
    ls: -1,
  };
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables();
  const st = params.st;
  for (let l = 0; l < LANES; l++) PH[l] = (rnd() & 0xffff) << 8;
  st.evc = (7000 + (rnd() % 5000)) * 256;
  st.built = true;
}

function spawnSpark(st, hot) {
  for (let i = 0; i < NS; i++) {
    if (SL[i] > 0) continue;
    const r = rnd();
    const side = r & 1 ? 1 : -1;
    const lat = (RB * 256 * (7 + ((r >>> 1) & 3))) >> 3;
    const al = ((r >>> 3) & 7) * 40;
    SX[i] = st.cxq + side * ((st.ca * lat) >> 14) + ((st.sa * al) >> 14);
    SY[i] = st.cyq + side * ((st.sa * lat) >> 14) - ((st.ca * al) >> 14);
    const sp = (30 + ((r >>> 8) & 31)) * 256;
    const out = (3 + ((r >>> 13) & 7)) * 256 * side;
    SVX[i] = ((st.fsa * sp) >> 14) + ((st.ca * out) >> 14);
    SVY[i] = -((st.fca * sp) >> 14) + ((st.sa * out) >> 14);
    SL0[i] = SL[i] = 380 + ((r >>> 16) & 511);
    SHT[i] = hot ? 255 : 190 + ((r >>> 25) & 63);
    return;
  }
}

function buildPalette(skin) {
  for (let i = 0; i < 256; i++) {
    const lo = skin < 128;
    const f = lo ? skin * 2 : (skin - 128) * 2;
    ramp(lo ? GBARE : GCHAR, i);
    const a = CR, b = CG, c = CB;
    ramp(lo ? GCHAR : GCOP, i);
    PR[i] = a + (((CR - a) * f) >> 8);
    PG[i] = b + (((CG - b) * f) >> 8);
    PB[i] = c + (((CB - c) * f) >> 8);
    ramp(lo ? VBARE : VCHAR, i);
    const va = CR, vb = CG, vc = CB;
    ramp(lo ? VCHAR : VCOP, i);
    VR[i] = va + (((CR - va) * f) >> 8);
    VG[i] = vb + (((CG - vb) * f) >> 8);
    VBL[i] = vc + (((CB - vc) * f) >> 8);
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
  const skin = Math.floor((k1 + 1) * 128);
  const pitch = Math.floor((k2 - 2) * 128);
  const brk = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.fc = (st.fc + 1) & 65535;
  const sn = (R) => SIN[(Math.imul(t, R) >>> 16) & 1023];

  // depth wanders a little round where the knob puts it
  let alt = Math.floor(k3 * 256) + ((sn(2684) * 50) >> 14) + ((sn(353) * 50) >> 14);
  alt = alt < -256 ? -256 : alt > 256 ? 256 : alt;
  const aa = alt < 0 ? -alt : alt;
  st.hf = 256 - ((aa * 150) >> 8);
  st.ds = alt < 0 ? 256 + ((-alt * 282) >> 8) : 256 - ((alt * 118) >> 8);
  st.wl = alt < 0 ? 40 + ((alt * 20) >> 8) : 40 - ((alt * 16) >> 8);
  st.wbf = alt < 0 ? 256 + ((alt * 130) >> 8) : 256 - ((alt * 110) >> 8);
  st.wsc = alt < 0 ? 256 + ((-alt) >> 2) : 256 - (alt >> 3);
  st.hz = alt < 0 ? 200 + ((-alt * 90) >> 8) : 200 - ((alt * 120) >> 8);
  // and the whole heating swells and eases on its own slow clocks
  st.wl += ((sn(3000) * 14) >> 14) + ((sn(4500) * 8) >> 14);
  st.wsc += (sn(3700) * 60) >> 14;
  st.hf += (sn(3100) * 30) >> 14;
  st.hz += (sn(2800) * 40) >> 14;
  // what the shield sheds fattens and lengthens the trail
  st.wsc = (st.wsc * (240 + brk)) >> 8;
  st.wl = (st.wl * (240 + (brk >> 1))) >> 8;

  // the flow's tilt and the body's tilt to it, in steps of 1024 a turn
  const fl = ((sn(3000) * 24) >> 14) + ((sn(1900) * 14) >> 14);
  const al = fl + ((pitch * 91) >> 8) + ((sn(4100) * 20) >> 14) + ((sn(2900) * 12) >> 14);
  st.sa = SIN[al & 1023];
  st.ca = SIN[(al + 256) & 1023];
  st.fsa = SIN[fl & 1023];
  st.fca = SIN[(fl + 256) & 1023];
  st.tan = ((st.sa * 256) / st.ca) | 0;
  st.tfl = ((st.fsa * 256) / st.fca) | 0;
  // the capsule drifts about the middle and rolls slowly on its axis
  st.cxq = 8192 + ((sn(3700) * 1280) >> 14) + ((sn(2300) * 768) >> 14) + ((sn(559) * 512) >> 14);
  st.cyq = 22528 + ((sn(3300) * 1536) >> 14) + ((sn(2100) * 1024) >> 14) + ((sn(521) * 640) >> 14);
  st.cg = 200 + ((brk * 220) >> 8);
  st.ra += ms * 11;
  st.roll = (st.ra >> 8) & 63;

  if (skin !== st.ls) {
    buildPalette(skin);
    st.ls = skin;
  }
  // the streaks stand out more on a skin that flakes, and more as it breaks up
  const ak = skin < 128 ? 128 - skin : skin - 128;
  st.ska = 120 + ((brk * 130) >> 8) + (skin < 128 ? -(ak >> 2) : ak >> 1);

  // how far the shock stands off the wall, by angle off the nose
  for (let ci = 0; ci <= 256; ci++) {
    const u = 256 - ci;
    const dq = (((64 + (((144 - 64) * u) >> 8)) * st.ds) >> 8) + ((sn(4000) * 5) >> 14);
    INVD[ci] = Math.floor(1048576 / (dq < 12 ? 12 : dq));
  }

  // the wake, row by row
  const cyi = st.cyq >> 8;
  const lAx = st.wl < 8 ? 8 : st.wl;
  const a1 = 150 + ((brk * 60) >> 8);
  const a2 = 110 + ((brk * 60) >> 8);
  const pa = Math.imul(t, 5600) >>> 16;
  const pb = Math.imul(t, 5100) >>> 16;
  const pc = Math.imul(t, 3400) >>> 16;
  const pd = Math.imul(t, 5000) >>> 16;
  for (let y = 0; y < H; y++) {
    const s = cyi - y;
    if (s < 0) {
      XCR[y] = 0;
      IWR[y] = 0;
      RFA[y] = 0;
      RFB[y] = 0;
      continue;
    }
    const si = s > 127 ? 127 : s;
    const sway = ((SIN[(pc + s * 9) & 1023] * SWA[si]) >> 14) + ((SIN[(pd + s * 17) & 1023] * (SWA[si] >> 1)) >> 14);
    XCR[y] = st.cxq + s * st.tfl + (((st.tan - st.tfl) * BEND[si]) >> 8) + sway;
    const wq = (WB[si] * (256 + (((st.wsc - 256) * (s < 32 ? GRW[s] : 255)) >> 8))) >> 8;
    IWR[y] = Math.floor(16777216 / wq);
    HFR[y] = HFT[si];
    const fade = EXPT[Math.min(511, ((s * 32) / lAx) | 0)];
    const kl = 256 + (((KR1[(s * 2 - pa) & 255] - 128) * a1) >> 8) + (((KR2[(s * 3 - pb) & 255] - 128) * a2) >> 8);
    const kr = 256 + (((KR1[(s * 2 - pa + 97) & 255] - 128) * a1) >> 8) + (((KR2[(s * 3 - pb + 61) & 255] - 128) * a2) >> 8);
    const wn = s < 16 ? WIN[s] : 256;
    RFA[y] = (((((fade * kl) >> 8) * st.wbf) >> 8) * wn) >> 8;
    RFB[y] = (((((fade * kr) >> 8) * st.wbf) >> 8) * wn) >> 8;
    RVR[y] = (fade * st.hz) >> 8;
  }
  // streaks run away on every lane, the middle ones fastest
  for (let l = 0; l < LANES; l++) PH[l] = (PH[l] + ((SPD[l] * ms * 262) >> 10)) & 0xffffff;

  // sparks
  for (let i = 0; i < NS; i++) {
    if (SL[i] <= 0) continue;
    SX[i] += (SVX[i] * ms * 33) >> 15;
    SY[i] += (SVY[i] * ms * 33) >> 15;
    SL[i] -= ms;
  }
  st.sc += ms * (6 + ((brk * 60) >> 8) + (skin < 128 ? (skin * 6) >> 7 : 6 + (((skin - 128) / 16) | 0)));
  while (st.sc >= 1000) {
    st.sc -= 1000;
    spawnSpark(st, false);
  }

  // now and then a piece of the shield peels away
  st.evc -= ms * (256 + brk * 8);
  if (st.evc <= 0) {
    for (let i = 0; i < NF; i++) {
      if (FLF[i] > 0) continue;
      const r = rnd();
      const side = r & 1 ? 1 : -1;
      const lat = (RB * 256 * 9) >> 3;
      const sp = (10 + ((r >>> 4) & 7)) * 256;
      FX[i] = st.cxq + side * ((st.ca * lat) >> 14);
      FY[i] = st.cyq + side * ((st.sa * lat) >> 14);
      FVX[i] = ((st.fsa * sp) >> 14) + side * (5 + ((r >>> 8) & 3)) * 256;
      FVY[i] = -((st.fca * sp) >> 14);
      FLF[i] = 2600 + ((r >>> 12) & 1023);
      FSZ[i] = 3 + ((r >>> 22) & 1);
      for (let k = 0; k < 10; k++) spawnSpark(st, true);
      st.flash = 256;
      break;
    }
    st.evc = (22000 + (rnd() % 24000)) * 256;
  }
  st.flash = st.flash > ms ? st.flash - ms : 0;
  for (let i = 0; i < NF; i++) {
    if (FLF[i] <= 0) continue;
    FX[i] += (FVX[i] * ms * 33) >> 15;
    FY[i] += (FVY[i] * ms * 33) >> 15;
    FVY[i] -= (ms * 9 * 256) >> 10;
    FLF[i] -= ms;
  }
}

function plot(x, y, h) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const k = y * W + x;
  if (h > HB[k]) HB[k] = h > 255 ? 255 : h;
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  HB.fill(0);
  VB.fill(0);
  OB.fill(0);
  const cxq4 = st.cxq >> 4;
  const cyq4 = st.cyq >> 4;
  const cxi = st.cxq >> 8;
  const cyi = st.cyq >> 8;
  const hf = st.hf;
  const flare = 256 + st.flash;
  const roll = st.roll;

  // the halo and the shock cap round the body
  for (let x = 0; x < W; x++) {
    const d = (x << 4) - cxq4;
    DXQ2[x] = d * d;
  }
  const y0 = cyi - 36 < 0 ? 0 : cyi - 36;
  const y1 = cyi + 36 > H - 1 ? H - 1 : cyi + 36;
  const x0 = cxi - 36 < 0 ? 0 : cxi - 36;
  const x1 = cxi + 36 > W - 1 ? W - 1 : cxi + 36;
  const SA = st.sa, CA = st.ca;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) - cyq4;
    const dy2 = dy * dy;
    const pr = -dy * CA;
    for (let x = x0; x <= x1; x++) {
      const d2 = DXQ2[x] + dy2;
      const i = d2 >> 6;
      if (i >= NRT) continue;
      const k = y * W + x;
      const rq = RT[i];
      const dx = (x << 4) - cxq4;
      const p = (dx * SA + pr) >> 14;
      let hw = 0;
      if (p > 0 && rq >= RBQ && p <= CONEQ) hw = HWT[p];
      if (rq < RBQ || hw) {
        const q = (dx * CA + dy * SA) >> 14;
        if (rq < RBQ || (q < hw && q > -hw)) {
          // the body: char glowing between its cracks, rolling on its axis
          const u = (ASN[(((q + RBQ) * 255) / (2 * RBQ)) | 0] + roll) & 63;
          const v = ((p + RBQ) >> 2) & 63;
          const hot = ((p > 0 ? 110 : 150 + (((-p * 100) / RBQ) | 0)) * st.cg) >> 8;
          const hb = (CHT[v * 64 + u] * hot) >> 8;
          HB[k] = hb > 255 ? 255 : hb;
          OB[k] = 1;
          continue;
        }
      }
      let cs = -((p * INVR[i]) >> 12);
      cs = cs < -256 ? -256 : cs > 256 ? 256 : cs;
      const ci = (cs + 256) >> 1;
      const sq = ((rq - RBQ) * INVD[ci]) >> 12;
      if (sq < 384) {
        const lay = (((SH[sq] * BRT[ci]) >> 8) * ((hf * flare) >> 8)) >> 8;
        HB[k] = lay > 255 ? 255 : lay;
        VB[k] = (VS[sq] * st.hz) >> 8;
      }
      const hz = (HAZ[d2 >> 8] * st.hz) >> 9;
      if (hz > VB[k]) VB[k] = hz;
    }
  }

  // the wake
  for (let y = 0; y < H; y++) {
    const iw = IWR[y];
    if (!iw) continue;
    const s = cyi - y;
    const xc = XCR[y];
    const wq = Math.floor(16777216 / iw);
    const xa = ((xc - wq) >> 8) < 0 ? 0 : (xc - wq) >> 8;
    const xb = ((xc + wq) >> 8) + 1 > W - 1 ? W - 1 : ((xc + wq) >> 8) + 1;
    const hfr = HFR[y];
    const rfa = RFA[y];
    const rfb = RFB[y];
    const rv = RVR[y];
    for (let x = xa; x <= xb; x++) {
      if (OB[y * W + x]) continue;
      const ql = (x << 8) - xc;
      const n = (ql * iw) >> 16;
      const an = n < 0 ? -n : n;
      if (an >= 256) continue;
      const ni = an >> 2;
      const prof = (PWF[ni] * (256 - hfr) + PWH[ni] * hfr) >> 8;
      // between two lanes
      const pos = (((n + 256) * (LANES - 1) * 16) / 512) | 0;
      const l0 = pos >> 4;
      const fr = pos & 15;
      const l1 = l0 + 1 < LANES ? l0 + 1 : l0;
      const a0 = STT[l0 * 256 + ((s * SCL[l0] + (PH[l0] >> 8)) & 255)];
      const a1 = STT[l1 * 256 + ((s * SCL[l1] + (PH[l1] >> 8)) & 255)];
      const sv = (a0 * (16 - fr) + a1 * fr) >> 4;
      const sk = st.ska + (s << 1) > 250 ? 250 : st.ska + (s << 1);
      const m = 256 - sk + ((sv * sk) >> 8);
      const tq = n + 256;
      const rf = (rfa * (512 - tq) + rfb * tq) >> 9;
      let b = (((prof * m) >> 8) * rf) >> 8;
      b = (b * 333) >> 8;
      b = GAM[b > 255 ? 255 : b];
      const k = y * W + x;
      if (b > HB[k]) HB[k] = b;
      let vv = (EDG[ni] * rv) >> 8;
      vv = vv > 255 ? 255 : vv;
      if (vv > VB[k]) VB[k] = vv;
    }
  }

  // sparks
  for (let i = 0; i < NS; i++) {
    if (SL[i] <= 0) continue;
    const px = SX[i] >> 8;
    const py = SY[i] >> 8;
    const lf = ((SL[i] * 256) / SL0[i]) | 0;
    const hv = (SHT[i] * (64 + ((lf * 192) >> 8))) >> 8;
    plot(px, py, hv);
    plot(px + 1, py, hv);
    plot(px, py + 1, hv);
    plot(px + 1, py + 1, hv);
    const vy = SVY[i] < 0 ? -SVY[i] : SVY[i];
    const nt = ((vy >> 8) / 9) | 0;
    for (let j = 1; j <= nt; j++) {
      const tx = px - (((SVX[i] * j * 9) / (vy + 1)) | 0);
      const ty = py + (SVY[i] < 0 ? j : -j);
      const th = ((hv * (nt + 1 - j)) / (nt + 2)) | 0;
      plot(tx, ty, th);
      plot(tx + 1, ty, th);
    }
  }
  // pieces of shield
  for (let i = 0; i < NF; i++) {
    if (FLF[i] <= 0) continue;
    const px = FX[i] >> 8;
    const py = FY[i] >> 8;
    const life = FLF[i] < 800 ? ((FLF[i] * 256) / 800) | 0 : 256;
    const rr = FSZ[i];
    for (let dy = -rr; dy <= rr; dy++) {
      for (let dx = -rr; dx <= rr; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 > 63) continue;
        plot(px + dx, py + dy, (FRG[d2] * life) >> 8);
      }
    }
    const tl = 14 + (rr << 1);
    for (let j = 1; j < tl && j < 32; j++) {
      const h = (TLP[j] * life) >> 8;
      const tx = px + ((st.tfl * j) >> 8);
      plot(tx, py - j, h);
      plot(tx - 1, py - j, h >> 1);
      plot(tx + 1, py - j, h >> 1);
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const h = HB[k];
      const v = VB[k];
      if (!(h | v)) continue;
      const r = PR[h] + VR[v];
      const g = PG[h] + VG[v];
      const b = PB[h] + VBL[v];
      const m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m < 8) continue;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
