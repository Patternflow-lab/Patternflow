// ===== Patternflow pattern =====
// Title:   Stadium Effect
// Family:  weather
// Idea:    Looking straight up from the middle of a hurricane's eye, a round blue sky is ringed by the eyewall standing round it in terraces of cloud that flare outward like the tiers of a stadium, the sun lights the far side of the wall and silvers its rim, small vortices run round the rim and notch it, the camera wheels slowly, and now and then lightning lights one sector from inside.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The stadium effect, the pilots' name for the eye of a strong hurricane seen from inside, where the eyewall leans outward with height like the stands of an arena (the name is from the reconnaissance flights; from memory), with the mesovortices that circle the inner edge of such an eyewall; original, pattern round 382
// Round:   384
// ===============================
// @matrix 64x128
// @knobs Flare=-1..1, Tiers=0..4, Sun=-1..1, Churn=0..1
//
// Knob 1: Flare. How wide the eye opens above you. At -1 it is a small round porthole of sky with the wall closing in; at 0, the opening, the eye is twenty-two LEDs across its radius; at 1 the sky fills the panel's width and only a sliver of wall is left.
// Knob 2: Tiers. How the wall is stepped. At 0 five wide ledges of cloud, the first fourteen LEDs across; at 2, the opening, seven terraces; at 4 sixteen thin layers.
// Knob 3: Sun. Where the sun stands. At -1 it is behind the wall and only the rim on its side glows; at 0 it hangs in the sky near the rim and lights the far side of the wall in gold; at 1 it is overhead, the sky pales and the whole wall is lit evenly.
// Knob 4: Churn. How violent the wall is. At 0 one vortex creeps round the rim and lightning comes every forty to fifty seconds; at 1 five vortices race round it, the terraces are ragged, and lightning lights a sector of the wall every twelve to eighteen seconds.

const W = 64;
const H = 128;
const NPX = W * H;
const TW = 128; // the cloud tile is a torus 128 cells across
const TBL = 470; // radius cells of a quarter LED, out past the corners of the panel and the most the waves can push them
const ARQ = 470; // the wave and haze tables run as far

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the arctangent in 1024 steps a turn, 0 to 128 for the ratio 0 to 1 in Q10, a rational fit good to a third of a step
const ATN = new Uint8Array(1025);
for (let r = 0; r <= 1024; r++) {
  const t = 1024 - r;
  const inner = 131072 + ((45558 * t) >> 10);
  ATN[r] = (r * inner) >>> 20;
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

// value noise on a torus of PX by PY cells, 0 to 255
function vnoise(tx, ty, PX, PY, s) {
  const gx = tx * PX, gy = ty * PY;
  const ix = gx >> 8, iy = gy >> 8;
  let fx = gx & 255, fy = gy & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const ix1 = ix + 1 === PX ? 0 : ix + 1;
  const iy1 = iy + 1 === PY ? 0 : iy + 1;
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

// the angle of (dx, dy) in 1024 steps a turn, 0 along +x and growing toward +y
function atan2q(dy, dx) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  const a = ax < ay ? ax : ay, b = ax < ay ? ay : ax;
  let ang = ATN[((a << 10) / b) | 0];
  if (ay > ax) ang = 256 - ang;
  if (dx < 0) ang = 512 - ang;
  if (dy < 0) ang = (1024 - ang) & 1023;
  return ang;
}

// ---- tables that never change ----
const RHO = new Uint16Array(NPX); // how far each LED is from the middle of the eye, in sixteenths of a LED
const PHI = new Uint16Array(NPX); // and its angle, 1024 a turn
const TILE = new Uint32Array(TW * TW); // cloud: density in the low byte, then how it slopes along the radius and round it
const GVT = new Uint8Array(64); // a bump 64 cells wide, for the vortices' notches and the lightning's sector
const A1 = new Int32Array(ARQ); // how much the near waves bend the wall at each radius, Q8
const A2 = new Int32Array(ARQ); // how much the far waves do
const DEP = new Int32Array(ARQ); // how much haze lies over each radius, Q8
const FACE = new Uint8Array(256); // the body of a terrace from its inner edge to its outer
const LIP = new Uint8Array(256); // the bright lip along its inner edge
const GL = new Uint8Array(1024); // the sun and its halo by squared distance, steps of 2
const TT0 = new Uint8Array(32); // each terrace's own tone
const ENV = new Uint8Array(128); // a bolt's three flashes, 4 ms a step
const STK = new Uint8Array(256); // shafts of rain, by angle round the ring

// ---- tables that follow the frame ----
const RW1 = new Int32Array(256); // how the wall's near terraces are pushed in or out round the ring, sixteenths of a LED
const RW2 = new Int32Array(256); // and the far ones
const EXPO = new Int32Array(256); // how well the sun lights the wall at each angle, Q8
const RIMG = new Int32Array(256); // the silver on the rim, by angle
const LR = new Int32Array(256); // the sun along the radius, signed Q8, for the cloud's relief
const LT = new Int32Array(256); // and along the ring
const FLJ = new Int32Array(256); // a bolt's glow round the ring
const FLR = new Int32Array(TBL); // and along the radius
const TIERK = new Uint8Array(TBL); // which terrace each radius cell falls in, 255 for sky
const TIERF = new Uint8Array(TBL); // how far across it, or for the sky how far out
const TTF = new Int32Array(32);
const FTB = new Int32Array(TBL); // a terrace's face and lip together, by radius
const CUR = new Int32Array(TBL); // how far each radius's cloud has slid round
const RR = new Int32Array(256); // wall colour by brightness
const RG = new Int32Array(256);
const RB = new Int32Array(256);
const SR = new Int32Array(256); // sky colour by how far out toward the rim
const SG = new Int32Array(256);
const SB = new Int32Array(256);
const DX2 = new Int32Array(W);

// ---- how the waves that bend the wall move ----
const M1 = [2, 3, 5, 8, 13, 21];
const AM1 = [22, 18, 14, 10, 7, 5];
const RT1 = [1380, 2210, 1670, 2950, 3790, 1130];
const M2 = [1, 2, 4, 6, 11];
const AM2 = [40, 30, 22, 16, 10];
const RT2 = [920, 1480, 1210, 1830, 2480];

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

// the wall, at dusk and at noon, by brightness
const WDUSK = [[0, 3, 4, 14], [50, 38, 40, 78], [105, 104, 96, 134], [150, 168, 136, 140], [195, 232, 168, 120], [230, 255, 208, 134], [255, 255, 240, 180]];
const WNOON = [[0, 4, 6, 18], [50, 40, 50, 92], [105, 108, 118, 166], [150, 160, 170, 205], [195, 212, 216, 236], [230, 244, 244, 250], [255, 255, 255, 255]];
// the sky, by how far out from the zenith to the rim
const SDUSK = [[0, 6, 10, 40], [110, 22, 40, 110], [200, 70, 100, 190], [255, 160, 170, 225]];
const SNOON = [[0, 12, 36, 120], [110, 36, 90, 200], [200, 96, 156, 235], [255, 190, 215, 248]];

function smooth(v) {
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  return (v * v * (768 - 2 * v)) >> 16;
}

function buildTile() {
  const hgt = new Uint8Array(TW * TW);
  for (let ty = 0; ty < TW; ty++) {
    for (let tx = 0; tx < TW; tx++) {
      const x = tx * 2, y = ty * 2; // vnoise wants a coordinate in 0..255
      const n = (vnoise(x, y, 4, 3, 31) * 8 + vnoise(x, y, 8, 6, 32) * 5 + vnoise(x, y, 16, 12, 33) * 3 + vnoise(x, y, 32, 24, 34) * 2) / 18 | 0;
      hgt[ty * TW + tx] = n;
    }
  }
  for (let ty = 0; ty < TW; ty++) {
    for (let tx = 0; tx < TW; tx++) {
      const h = hgt[ty * TW + tx];
      const dr = hgt[((ty + 1) & 127) * TW + tx] - hgt[((ty - 1) & 127) * TW + tx];
      const dt = hgt[ty * TW + ((tx + 1) & 127)] - hgt[ty * TW + ((tx - 1) & 127)];
      let gr = 128 + (dr * 3);
      let gt = 128 + (dt * 3);
      gr = gr < 0 ? 0 : gr > 255 ? 255 : gr;
      gt = gt < 0 ? 0 : gt > 255 ? 255 : gt;
      TILE[ty * TW + tx] = (h | (gr << 8) | (gt << 16)) >>> 0;
    }
  }
}

function buildTables() {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx2 = 2 * x - 63, dy2 = 2 * y - 89;
      RHO[y * W + x] = isqrt((dx2 * dx2 + dy2 * dy2) * 64);
      PHI[y * W + x] = atan2q(dy2, dx2);
    }
  }
  for (let d = 0; d < 64; d++) {
    const u = 4096 - d * d; // 64 * 64
    GVT[d] = u <= 0 ? 0 : Math.min(255, (u * u) >> 16);
  }
  for (let i = 0; i < ARQ; i++) {
    const lED = i >> 2; // whole LEDs
    A1[i] = lED < 8 ? 0 : lED < 20 ? (((i - 32) * 256) / 48 | 0) : lED <= 34 ? 256 : lED >= 80 ? 110 : 256 - (((lED - 34) * 146) / 46 | 0);
    A2[i] = lED <= 14 ? 0 : lED >= 62 ? 256 : (((lED - 14) * 256) / 48 | 0);
    DEP[i] = lED <= 22 ? 256 : lED >= 82 ? 178 : 256 - (((lED - 22) * 78) / 60 | 0);
  }
  for (let f = 0; f < 256; f++) {
    FACE[f] = 250 - ((f * 215) >> 8);
    const l = f >= 96 ? 0 : 96 - f;
    LIP[f] = (l * l * 255 / 9216) | 0;
  }
  for (let i = 0; i < 1024; i++) {
    const d2 = i * 2;
    let disc = 0;
    if (d2 < 5) disc = 255;
    else if (d2 < 16) disc = ((16 - d2) * 255) / 11 | 0;
    const halo = ((255 * 700) / (700 + d2 * 7)) | 0;
    const g = disc + ((halo * halo) >> 9);
    GL[i] = g > 255 ? 255 : g;
  }
  for (let k = 0; k < 32; k++) TT0[k] = 150 + (rnd() % 106);
  for (let i = 0; i < 256; i++) {
    const n = (hash(i >> 1, 5, 41) & 255);
    STK[i] = n > 190 ? Math.min(255, (n - 190) * 4) : 0;
  }
  // three flashes of one bolt, each rising over 40 ms and dying over 160 or more, so no frame is a lone blink
  for (let i = 0; i < 128; i++) {
    let e = 0;
    const p = [[0, 10, 40, 255], [32, 8, 36, 175], [76, 10, 50, 215]];
    for (let q = 0; q < 3; q++) {
      const a = i - p[q][0];
      if (a < 0) continue;
      let w = 0;
      if (a < p[q][1]) w = (p[q][3] * a / p[q][1]) | 0;
      else if (a < p[q][1] + p[q][2]) {
        const v = p[q][1] + p[q][2] - a;
        w = (v * v * p[q][3] / (p[q][2] * p[q][2])) | 0;
      }
      if (w > e) e = w;
    }
    ENV[i] = e;
  }
}

function newState() {
  return {
    built: false,
    tms: 0, tr: 0, ph: 0,
    roll: 0,
    vq: [0, 0, 0, 0, 0],
    sk: -1, sg: 256,
    ev: 0, evc: 0, evt: 0, evj: 0, evr: 0, eve: 0,
    sunX: 32, sunY: 44,
    gain: 256, vsc: 128,
    R16: 352,
    all: 1,
    fb: new Uint32Array(W * H),
    fbv: 0,
  };
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTables();
  buildTile();
  const st = params.st;
  for (let v = 0; v < 5; v++) st.vq[v] = (rnd() & 0xffff) << 8;
  st.roll = (rnd() & 0xffff) << 8;
  st.evc = 6000 + (rnd() % 6000);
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
  const flare = Math.floor((k1 + 1) * 128);
  const ti = Math.floor(k2 * 64);
  const eps = Math.floor((k3 + 1) * 128);
  const chu = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.ph = st.ph === 2 ? 0 : st.ph + 1;

  // the camera wheels, faster and slower, never backward
  const rate = 262 * (256 + ((SIN[(Math.imul(t, 1011) >>> 16) & 1023] * 100) >> 14)) >> 8;
  st.roll = (st.roll + rate * ms) & 0xffffff;
  const roll10 = st.roll >> 14;

  // the eye breathes
  const R16 = 16 * (12 + ((flare * 20) >> 8)) + ((SIN[(Math.imul(t, 849) >>> 16) & 1023] * 34) >> 14) + ((SIN[(Math.imul(t, 1263) >>> 16) & 1023] * 22) >> 14);
  st.R16 = R16;

  // the sun
  if ((eps >> 2) !== st.sk) {
    for (let i = 0; i < 256; i++) {
      ramp(WDUSK, i);
      const lr = CR, lg = CG, lb = CB;
      ramp(WNOON, i);
      RR[i] = lr + (((CR - lr) * eps) >> 8);
      RG[i] = lg + (((CG - lg) * eps) >> 8);
      RB[i] = lb + (((CB - lb) * eps) >> 8);
      ramp(SDUSK, i);
      const sr = CR, sg = CG, sb = CB;
      ramp(SNOON, i);
      SR[i] = sr + (((CR - sr) * eps) >> 8);
      SG[i] = sg + (((CG - sg) * eps) >> 8);
      SB[i] = sb + (((CB - sb) * eps) >> 8);
    }
    st.sk = eps >> 2;
  }
  // the sun's own place on the panel: behind the wall at the bottom of the knob, overhead at the top of it
  const js = (Math.imul(t, 354) >>> 16) + 150 + ((SIN[(Math.imul(t, 531) >>> 16) & 1023] * 40) >> 14); // world angle of the sun, 1024 a turn, wandering all the way round in a few minutes
  const rs16 = ((R16 + 224) * (256 - eps)) >> 8; // sixteenths of a LED from the middle
  const sa = (js + roll10) & 1023;
  st.sunX = 504 + ((SIN[(sa + 256) & 1023] * rs16) >> 14); // sixteenths of a LED
  st.sunY = 712 + ((SIN[sa] * rs16) >> 14);
  st.sg = 256 + ((SIN[(Math.imul(t, 808) >>> 16) & 1023] * 28) >> 14);

  // how well the sun lights the wall, round the ring
  const tri = eps < 128 ? eps : 256 - eps;
  const base = 44 + ((eps * 126) >> 8);
  const gain = 30 + ((tri * 190) >> 7);
  const rimg = 300 - ((eps * 240) >> 8);
  const mag = 70 + (eps >> 2);
  for (let j = 0; j < 256; j++) {
    const a = j * 4 - js; // angle from the sun
    const cs = SIN[(a + 256) & 1023]; // cos
    const sn = SIN[a & 1023];
    const opp = (16384 - cs) >> 7; // 256 on the far side from the sun
    EXPO[j] = base + ((gain * opp) >> 8);
    const near = (cs + 16384) >> 7;
    RIMG[j] = ((((near * near) >> 8) * rimg) >> 8);
    LR[j] = (cs * mag) >> 14;
    LT[j] = (sn * mag) >> 14;
  }

  // the waves that bend the wall, near and far, and the vortices that notch its rim
  const rag = 256 + ((chu * 300) >> 8);
  for (let j = 0; j < 256; j++) { RW1[j] = 0; RW2[j] = 0; }
  for (let w = 0; w < 6; w++) {
    const ph = Math.imul(t, RT1[w]) >>> 16;
    const am = (AM1[w] * rag) >> 8;
    const sgn = w & 1 ? -1 : 1;
    for (let j = 0; j < 256; j++) RW1[j] += (SIN[(M1[w] * 4 * j + sgn * ph) & 1023] * am) >> 14;
  }
  for (let w = 0; w < 5; w++) {
    const ph = Math.imul(t, RT2[w]) >>> 16;
    const am = (AM2[w] * rag) >> 8;
    const sgn = w & 1 ? 1 : -1;
    for (let j = 0; j < 256; j++) RW2[j] += (SIN[(M2[w] * 4 * j + sgn * ph) & 1023] * am) >> 14;
  }
  const nv = 1 + ((chu * 4) >> 8);
  for (let v = 0; v < nv; v++) {
    st.vq[v] = (st.vq[v] + (180 + v * 37) * ms) & 0xffffff;
    const c = st.vq[v] >> 16; // world angle, 256 a turn
    for (let d = -31; d < 32; d++) {
      const g = GVT[(d < 0 ? -d : d) << 1];
      if (!g) continue;
      RW1[(c + d) & 255] -= (g * 56) >> 8;
    }
  }

  st.vsc = 64 + ((ti * 128) >> 8); // coarse billows with big terraces, fine with thin ones
  // a terrace table walked outward from the rim
  const w0 = 152 - ((ti * 128) >> 8);
  const cc = 52 - ((ti * 36) >> 8);
  // how far across a span a radius is, by one reciprocal a span instead of a division a radius
  const invE = (16777216 / R16) | 0;
  let kk = 0, lo = R16, wd = w0 + ((lo * cc) >> 8), hi = lo + wd, invW = (16777216 / wd) | 0;
  for (let rq = 0; rq < TBL; rq++) {
    const r16 = rq << 2;
    if (r16 < R16) {
      TIERK[rq] = 255;
      TIERF[rq] = (r16 * invE) >> 16;
    } else {
      while (r16 >= hi) {
        kk++;
        lo = hi;
        wd = w0 + ((lo * cc) >> 8);
        hi = lo + wd;
        invW = (16777216 / wd) | 0;
      }
      TIERK[rq] = kk > 31 ? 31 : kk;
      TIERF[rq] = ((r16 - lo) * invW) >> 16;
    }
  }
  for (let k = 0; k < 32; k++) {
    TTF[k] = TT0[k] + ((SIN[((Math.imul(t, 900 + k * 173) >>> 16) + k * 97) & 1023] * 26) >> 14);
  }
  for (let rq = 0; rq < TBL; rq++) {
    const k = TIERK[rq];
    if (k !== 255) FTB[rq] = ((FACE[TIERF[rq]] * TTF[k]) >> 8) + ((LIP[TIERF[rq]] * (k === 0 ? 256 : 128)) >> 8);
  }
  // each radius's cloud sloshes round a little, the far wall against the near
  const cph = Math.imul(t, 1100) >>> 16;
  for (let rq = 0; rq < TBL; rq++) CUR[rq] = (SIN[(cph + rq * 3) & 1023] * 7) >> 14;

  // now and then lightning lights one sector of the wall from inside
  if (!st.ev) {
    st.evc -= ms;
    if (st.evc <= 0) {
      st.ev = 1;
      st.evt = st.tms;
      st.evj = rnd() & 255;
      st.evr = (R16 >> 2) + 12 + (rnd() % 150);
      for (let q = 0; q < TBL; q++) {
        const d = q > st.evr ? q - st.evr : st.evr - q;
        FLR[q] = d < 56 ? GVT[(d * 9) >> 3] : 0;
      }
    }
  }
  st.eve = 0;
  if (st.ev) {
    const age = (st.tms - st.evt) >>> 0;
    const ei = age >> 2;
    if (ei >= 128) {
      st.ev = 0;
      st.evc = 38000 - ((chu * 26000) >> 8) + (rnd() % (14000 - ((chu * 8000) >> 8)));
    } else {
      st.eve = ENV[ei];
      for (let j = 0; j < 256; j++) {
        const d = (j - st.evj) & 255;
        const dd = d > 128 ? 256 - d : d;
        FLJ[j] = dd < 32 ? (GVT[dd << 1] * st.eve) >> 8 : 0;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const roll10 = st.roll >> 14;
  const sx = st.sunX, sy = st.sunY;
  for (let x = 0; x < W; x++) { const d = x * 16 + 8 - sx; DX2[x] = d * d; }
  const eve = st.eve;
  const voff = (st.tms * 2) >>> 10; // the cloud climbs outward a cell every half second
  const vsc = st.vsc;
  // a third of the LEDs are shaded a frame, on a slanted lattice that steps along; the rest keep their colour from one or two frames back
  const ph = st.ph;
  const full = !st.fbv || eve !== 0; // every LED, on the first frame and while lightning is up
  st.fbv = 1;
  const fb = st.fb;
  for (let y = 0; y < H; y++) {
    const dyy = y * 16 + 8 - sy;
    const dy2 = dyy * dyy;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!full && (x + 2 * y + ph) % 3 !== 0) {
        const c0 = fb[i];
        if (c0) display.setPixel(x, y, c0 & 255, (c0 >> 8) & 255, c0 >> 16);
        continue;
      }
      const rho = RHO[i];
      const w = (PHI[i] - roll10) & 1023;
      const j = w >> 2;
      const rq0 = rho >> 2;
      const warp = (RW1[j] * A1[rq0] + RW2[j] * A2[rq0]) >> 8;
      let rp = rho - warp;
      rp = rp < 0 ? 0 : rp;
      let rq = rp >> 2;
      rq = rq >= TBL ? TBL - 1 : rq;
      const k = TIERK[rq];
      const f = TIERF[rq];
      const gi = (DX2[x] + dy2) >> 9;
      const tu = (w >> 3) + CUR[rq];
      const trow = ((((rq * vsc) >> 8) - voff) & 127) << 7;
      const wd = TILE[trow + (tu & 127)];
      const wd1 = TILE[trow + ((tu + 1) & 127)];
      const tf = w & 7;
      const h = ((wd & 255) * (8 - tf) + (wd1 & 255) * tf) >> 3;
      const gr = (wd >> 8) & 255, gt = (wd >> 16) & 255;
      let r, g2, b2;
      if (k === 255) {
        const s = f;
        r = SR[s];
        g2 = SG[s];
        b2 = SB[s];
        const hh = ((h - 128) * (s >> 3)) >> 8;
        r += hh;
        g2 += hh;
        b2 += hh;
        if (gi < 1024) {
          const gl = GL[gi];
          r += (gl * 255) >> 8;
          g2 += (gl * 236) >> 8;
          b2 += (gl * 190) >> 8;
        }
      } else {
        const e = EXPO[j];
        let b = (FTB[rq] * (130 + (h >> 1))) >> 8;
        b += (((gr - 128) * LR[j] + (gt - 128) * LT[j]) >> 5);
        // rain hangs in shafts down the far wall
        const sw = rq < 100 ? 0 : rq > 240 ? 80 : ((rq - 100) * 80) / 140 | 0;
        b = (b * (256 - ((STK[j] * sw) >> 8))) >> 8;
        b = (b * e) >> 8;
        if (k === 0) b += (RIMG[j] * LIP[f]) >> 8;
        b = 30 + (((b > 0 ? b : 0) * DEP[rq]) >> 8);
        if (eve) {
          const fl = (FLJ[j] * FLR[rq]) >> 8;
          if (fl) b += (fl * (110 + (h >> 1))) >> 8;
        }
        b = b < 0 ? 0 : b > 255 ? 255 : b;
        r = RR[b];
        g2 = RG[b];
        b2 = RB[b];
        if (gi < 1024) {
          const gl = GL[gi] >> 1;
          r += (gl * 255) >> 8;
          g2 += (gl * 236) >> 8;
          b2 += (gl * 190) >> 8;
        }
      }
      if (eve) {
        const fl = (FLJ[j] * FLR[rq]) >> 8;
        if (fl) {
          const fh = (fl * (96 + (h >> 1))) >> 8;
          r += (fh * 190) >> 8;
          g2 += (fh * 215) >> 8;
          b2 += (fh * 255) >> 8;
        }
      }
      const m = r > g2 ? (r > b2 ? r : b2) : g2 > b2 ? g2 : b2;
      if (m >= 8) {
        const cr = r > 255 ? 255 : r < 0 ? 0 : r, cg = g2 > 255 ? 255 : g2 < 0 ? 0 : g2, cb = b2 > 255 ? 255 : b2 < 0 ? 0 : b2;
        fb[i] = cr | (cg << 8) | (cb << 16);
        display.setPixel(x, y, cr, cg, cb);
      } else fb[i] = 0;
    }
  }
}
