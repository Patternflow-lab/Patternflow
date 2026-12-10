// ===== Patternflow pattern =====
// Title:   Eagle Pillars
// Family:  starbirth
// Idea:    Three dark columns of gas and dust stand in a glowing nebula while unseen stars above eat their tops, so each lit rim burns gold, glowing gas boils off it upward in ragged streamers, and now and then a globule at a tip collapses into a new star that sends a ring of light through the haze.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 393; the dust columns of the Eagle Nebula (M16) as the Hubble pictures show them, photoevaporated by the hot stars of NGC 6611
// Round:   395
// ===============================
// @matrix 64x128
// @knobs Flux=-1..1, Aim=0..4, Clump=-1..1, Birth=-1..1
//
// Knob 1: Flux. How hard the starlight hits. At -1 the columns are fat and their rims thin; at 0 the tops burn; at 1 the columns are eaten to ragged fingers and the rims run thick and gold.
// Knob 2: Aim. Where the stars are. At 0 they stand far upper left, 59 degrees off the vertical, and the left faces burn; at 2 a little left of overhead; at 4 upper right, 30 degrees off, and the right faces burn.
// Knob 3: Clump. How lumpy the dust is. At -1 the columns are smooth tubes; at 1 they are cauliflower and the edges fray into knots.
// Knob 4: Birth. How often a globule collapses into a star. At -1 one does every four minutes; at 0 about once a minute; at 1 they go off every few seconds.

const W = 64;
const H = 128;
const NPX = W * H;
const NEV = 6;
const NTIP = 8;
const NST = 64;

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

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

// value noise on a lattice of cx by cy LEDs, Q8 smooth, wrapped at nx by ny cells when they are given
function fade(f) {
  return (f * f * (768 - 2 * f)) >> 16;
}
function vn(x, y, cx, cy, s, nx, ny) {
  const ix = (x / cx) | 0;
  const iy = (y / cy) | 0;
  const fx = fade((((x - ix * cx) * 256) / cx) | 0);
  const fy = fade((((y - iy * cy) * 256) / cy) | 0);
  let ix1 = ix + 1;
  let iy1 = iy + 1;
  let ia = ix;
  let ib = iy;
  if (nx) {
    ia %= nx;
    ix1 %= nx;
  }
  if (ny) {
    ib %= ny;
    iy1 %= ny;
  }
  const a = hash(ia, ib, s) & 255;
  const b = hash(ix1, ib, s) & 255;
  const c = hash(ia, iy1, s) & 255;
  const d = hash(ix1, iy1, s) & 255;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// 256 step colour ramps
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
const mk = () => [new Int32Array(256), new Int32Array(256), new Int32Array(256)];
// dust seen by the glow of the nebula behind it, then the burning rim, the gas leaving it, the haze, the ring of a new star
const DU = mk();
const RM = mk();
const HL = mk();
const BG = mk();
const EVC = mk();
ramp(DU[0], DU[1], DU[2], [0, 50, 120, 200, 255], [3, 28, 66, 104, 130], [2, 12, 32, 58, 84], [3, 8, 18, 30, 44]);
ramp(RM[0], RM[1], RM[2], [0, 40, 100, 170, 220, 255], [0, 96, 226, 255, 255, 255], [0, 34, 100, 190, 236, 252], [0, 8, 22, 80, 168, 232]);
ramp(HL[0], HL[1], HL[2], [0, 24, 60, 110, 170, 230, 255], [0, 3, 40, 150, 230, 255, 255], [0, 30, 70, 100, 160, 215, 240], [0, 36, 50, 30, 50, 120, 190]);
ramp(BG[0], BG[1], BG[2], [0, 70, 130, 190, 255], [1, 4, 6, 28, 120], [3, 22, 56, 84, 84], [10, 40, 66, 64, 40]);
ramp(EVC[0], EVC[1], EVC[2], [0, 40, 100, 170, 230, 255], [0, 4, 30, 170, 255, 255], [0, 20, 100, 225, 255, 255], [0, 40, 150, 255, 255, 255]);

// the chains of capsules that build the columns: x, y, radius, then which column they belong to (2 is the near one).
// Each chain is one smooth tube; the tubes add. The edge sits near half the radius.
const CHAINS = [];
function chain(z, pts) {
  CHAINS.push({ z, pts: pts.map((p) => [Math.round(p[0] * 16), Math.round(p[1] * 16), Math.round(p[2] * 16)]) });
}
// near column, left: the trunk, three fingers, six lumps
chain(2, [[16, 140, 19], [17, 112, 18], [16, 88, 16], [17, 68, 14.5], [19, 52, 12], [20, 42, 10]]);
chain(2, [[18, 46, 9], [15, 36, 7], [12, 26, 5.5], [10, 18, 3.8]]);
chain(2, [[22, 46, 9], [24, 36, 7], [26, 27, 5.5], [27, 19, 3.5]]);
chain(2, [[25, 58, 8], [30, 50, 6.5], [34, 44, 5], [36, 37, 3.5]]);
chain(2, [[7, 108, 9], [8, 100, 9]]);
chain(2, [[26, 98, 8], [26, 92, 8]]);
chain(2, [[6, 82, 8], [8, 76, 8]]);
chain(2, [[27, 74, 7.5], [27, 68, 7.5]]);
chain(2, [[7, 60, 8], [9, 54, 8]]);
chain(2, [[28, 60, 7], [27, 54, 7]]);
// middle column
chain(1, [[44, 140, 17], [43, 114, 16], [42, 94, 14.5], [41, 80, 12], [40, 70, 9.5]]);
chain(1, [[39, 72, 8], [37, 62, 6.5], [36, 52, 4]]);
chain(1, [[43, 74, 8], [46, 65, 6.5], [49, 56, 4]]);
chain(1, [[34, 100, 7.5], [35, 94, 7.5]]);
chain(1, [[52, 104, 8], [51, 98, 8]]);
chain(1, [[35, 84, 6.5], [36, 80, 6.5]]);
// far column, right
chain(0, [[63, 140, 15], [62, 118, 14], [61, 102, 12], [59, 92, 10]]);
chain(0, [[57, 94, 8], [56, 84, 6.5], [55, 75, 4]]);
chain(0, [[54, 118, 6.5], [55, 112, 6.5]]);
// two globules adrift near the top
chain(0, [[46, 27, 7], [47, 21, 5]]);
chain(1, [[4, 9, 6], [3, 4, 4.5]]);
// where a star can be born: the fingertips and the globules
const TIPX = [10, 27, 36, 36, 49, 55, 47, 4];
const TIPY = [16, 17, 35, 50, 54, 73, 19, 4];

const HH = new Uint16Array(NPX); // relief of the dust, sum of the balls
const ZB = new Uint8Array(NPX); // which column the strongest ball belongs to
const TX = new Uint8Array(NPX); // grain
const NF = new Uint8Array(64 * 256); // streaks the gas boils off in, tiling
const NS = new Uint8Array(64 * 64); // lumps of haze, tiling
const LG = new Uint8Array(256); // light on a face, bent so a weak face stays dim
const FT = new Uint8Array(256); // streak value to gas gain
const HZT = new Uint8Array(256); // haze contrast
const VG = new Uint8Array(H); // haze is brighter toward the stars
const FZ = new Int32Array(3); // how much haze veils each column
const RP = new Uint8Array(32); // across a ring
const CORE = new Uint8Array(128); // a new star by squared distance
const SPK = new Uint8Array(12); // its spikes by distance
const WIDE = new Uint8Array(200); // the glow it throws round itself
const SPC = new Uint16Array(29 * 29); // the star and its spikes, seen from its tip: a 29 by 29 sprite
const SPW = new Uint8Array(29 * 29); // the glow round it, the same way
const TSB = new Int32Array(8); // how bright each tip shines this frame
const SBR = new Uint8Array(NPX);
const SGC = new Uint8Array(NPX);
(function () {
  const best = new Uint16Array(NPX);
  const F = new Uint16Array(NPX);
  for (let c = 0; c < CHAINS.length; c++) {
    const pts = CHAINS[c].pts;
    const z = CHAINS[c].z;
    F.fill(0);
    for (let k = 0; k + 1 < pts.length; k++) {
      const cx0 = pts[k][0];
      const cy0 = pts[k][1];
      const r0 = pts[k][2];
      const cx1 = pts[k + 1][0];
      const cy1 = pts[k + 1][1];
      const r1 = pts[k + 1][2];
      const rm = Math.max(r0, r1);
      const ax = cx1 - cx0;
      const ay = cy1 - cy0;
      const l2 = ax * ax + ay * ay;
      const x0 = Math.max(0, (Math.min(cx0, cx1) - rm) >> 4);
      const x1 = Math.min(W - 1, (Math.max(cx0, cx1) + rm) >> 4);
      const y0 = Math.max(0, (Math.min(cy0, cy1) - rm) >> 4);
      const y1 = Math.min(H - 1, (Math.max(cy0, cy1) + rm) >> 4);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x * 16 + 8;
          const py = y * 16 + 8;
          let t = l2 === 0 ? 0 : (((px - cx0) * ax + (py - cy0) * ay) * 256 / l2) | 0;
          t = t < 0 ? 0 : t > 256 ? 256 : t;
          const dx = px - (cx0 + ((ax * t) >> 8));
          const dy = py - (cy0 + ((ay * t) >> 8));
          const rr = r0 + (((r1 - r0) * t) >> 8);
          const r2 = rr * rr;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r2) continue;
          const q = ((d2 * 256) / r2) | 0;
          const u = 256 - q;
          const f = (u * u) >> 8;
          const i = y * W + x;
          if (f > F[i]) F[i] = f;
        }
      }
    }
    for (let i = 0; i < NPX; i++) {
      const f = F[i];
      if (f === 0) continue;
      HH[i] += f;
      if (f > best[i]) {
        best[i] = f;
        ZB[i] = z;
      }
    }
  }
  for (let i = 0; i < NPX; i++) if (HH[i] > 1023) HH[i] = 1023;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o1 = vn(x, y, 14, 22, 11, 0, 0);
      const o2 = vn(x, y, 7, 11, 12, 0, 0);
      const o3 = vn(x, y, 4, 6, 13, 0, 0);
      const o4 = vn(x, y, 2, 3, 14, 0, 0);
      let t = (o1 * 115 + o2 * 75 + o3 * 40 + o4 * 26) >> 8;
      t = 128 + (((t - 128) * 3) >> 1);
      TX[y * W + x] = t < 0 ? 0 : t > 255 ? 255 : t;
    }
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 64; x++) {
      const o1 = vn(x, y, 8, 64, 21, 8, 4);
      const o2 = vn(x, y, 4, 32, 22, 16, 8);
      const o3 = vn(x, y, 2, 16, 23, 32, 16);
      NF[y * 64 + x] = (o1 * 128 + o2 * 77 + o3 * 51) >> 8;
    }
  }
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const o1 = vn(x, y, 16, 16, 31, 4, 4);
      const o2 = vn(x, y, 8, 8, 32, 8, 8);
      NS[y * 64 + x] = (o1 * 160 + o2 * 96) >> 8;
    }
  }
  for (let i = 0; i < 256; i++) {
    LG[i] = (i * (64 + (i >> 1))) >> 7 > 255 ? 255 : (i * (64 + (i >> 1))) >> 7;
    let g = 150 + (((i - 128) * 5) >> 1);
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    FT[i] = (g * g) >> 8;
    let h = 128 + (((i - 120) * 3) >> 1);
    HZT[i] = h < 0 ? 0 : h > 255 ? 255 : h;
  }
  for (let y = 0; y < H; y++) VG[y] = 255 - ((y * 110) >> 7);
  FZ[0] = 96;
  FZ[1] = 44;
  FZ[2] = 0;
  for (let i = 0; i < 32; i++) {
    const a = 255 - i * 8;
    RP[i] = a < 0 ? 0 : (a * a) >> 8;
  }
  for (let i = 0; i < 128; i++) CORE[i] = i >= 100 ? 0 : Math.max(0, ((255 * 8 / (8 + i * 3)) | 0) - 6);
  for (let i = 0; i < 200; i++) WIDE[i] = Math.max(0, ((255 * 40 / (40 + i * 2)) | 0) - 23);
  for (let i = 0; i < 12; i++) SPK[i] = Math.max(0, 200 - i * 20);
  for (let dy = -14; dy <= 14; dy++) {
    for (let dx = -14; dx <= 14; dx++) {
      const d2 = dx * dx + dy * dy;
      const ax = dx < 0 ? -dx : dx;
      const ay = dy < 0 ? -dy : dy;
      let c = d2 < 100 ? CORE[d2] : 0;
      if (ay === 0 && ax < 12) c += SPK[ax];
      if (ax === 0 && ay < 12) c += SPK[ay];
      SPC[(dy + 14) * 29 + dx + 14] = c;
      SPW[(dy + 14) * 29 + dx + 14] = d2 < 200 ? WIDE[d2] : 0;
    }
  }
  // stars: a field of single LEDs and a few brighter ones with a cross
  let sr = 0x51ed27;
  const srnd = () => {
    sr = (sr ^ (sr << 13)) >>> 0;
    sr = (sr ^ (sr >>> 17)) >>> 0;
    sr = (sr ^ (sr << 5)) >>> 0;
    return sr;
  };
  for (let n = 0; n < NST; n++) {
    const x = srnd() % W;
    const y = srnd() % H;
    const g = n & 15;
    const c = (srnd() >>> 8) % 3;
    const big = n < 7;
    const br = big ? 255 : 60 + (srnd() % 150);
    const put = (px, py, v) => {
      if (px < 0 || px >= W || py < 0 || py >= H) return;
      const i = py * W + px;
      if (v > SBR[i]) {
        SBR[i] = v;
        SGC[i] = g | (c << 4);
      }
    };
    put(x, y, br);
    if (big) {
      put(x - 1, y, 110);
      put(x + 1, y, 110);
      put(x, y - 1, 110);
      put(x, y + 1, 110);
      put(x - 2, y, 44);
      put(x + 2, y, 44);
      put(x, y - 2, 44);
      put(x, y + 2, 44);
    }
  }
})();
const STC = [
  [255, 255, 255],
  [175, 205, 255],
  [255, 224, 176],
];

const V = new Int16Array(NPX);
const O = new Uint8Array(NPX);
const LIT = new Uint8Array(NPX);
const HA = new Uint8Array(NPX);
const EV = new Uint8Array(NPX);
const HGR = new Int32Array(32 * W);
const GP = new Int32Array(W);
const GC = new Int32Array(W);
const XN = new Int32Array(W);
const X0 = new Int32Array(W);
const X1 = new Int32Array(W);
const XF = new Int32Array(W);
const HX0 = new Int32Array(W);
const HX1 = new Int32Array(W);
const HXF = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const ux = x * 16 - 24;
  const gx = ux >> 6;
  HX0[x] = gx < 0 ? 0 : gx;
  HX1[x] = gx + 1 > 15 ? 15 : gx + 1;
  HXF[x] = (ux & 63) >> 2;
}
const HZC = new Int32Array(16 * 32);
const DCP = new Uint32Array(NPX);
const TWK = new Int32Array(16);

function newState() {
  return {
    built: false,
    first: true,
    fr: 0,
    kThr: 0,
    kKc: 0,
    kPhi: 0,
    kEg: 0,
    kDH: 0,
    kGL: 0,
    tr: 0,
    tms: 0,
    seed: 0,
    flS: 0,
    amS: 2048,
    clS: 0,
    biS: 61,
    nextEv: 0,
    ei: 0,
    evK: 0,
    evT: new Int32Array(NEV),
    evP: new Int32Array(NEV),
    lastTip: 0,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let i = 0; i < NEV; i++) st.evT[i] = (st.tms - 400000) | 0;
  st.built = true;
}

function fire(st, t) {
  const e = st.ei;
  st.ei = e + 1 === NEV ? 0 : e + 1;
  let tip = hash(st.evK, 77, st.seed) % NTIP;
  if (tip === st.lastTip) tip = (tip + 3) % NTIP;
  st.lastTip = tip;
  st.evT[e] = t | 0;
  st.evP[e] = tip;
  st.evK++;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const tfl = Math.floor(k1 * 1024);
  const tam = Math.floor(k2 * 1024);
  const tcl = Math.floor(k3 * 1024);
  const tbi = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.flS = tfl;
    st.amS = tam;
    st.clS = tcl;
    st.biS = tbi;
    st.nextEv = t + 2500;
    fire(st, t - 9000);
    fire(st, t - 2600);
  } else {
    const a = ms > 256 ? 256 : ms;
    st.flS += ((tfl - st.flS) * a) >> 10;
    st.amS += ((tam - st.amS) * a) >> 10;
    st.clS += ((tcl - st.clS) * a) >> 10;
    st.biS += ((tbi - st.biS) * a) >> 10;
  }
  if (((t - st.nextEv) | 0) >= 0) {
    fire(st, t);
    const bi = st.biS;
    // four minutes at -1, a minute at 0.06, 6 s at 1
    const q = 1024 - bi;
    const base = 6000 + ((q * q) >> 10) * 60;
    const jit = hash(st.evK, 5, st.seed) & 1023;
    st.nextEv = (t + ((base * (614 + (jit >> 1))) >> 10)) >>> 0;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const fl = st.flS;
  const cl = st.clS;
  const fr = st.fr;
  const full = fr === 0;
  // where the stars are, as a turn of 1024
  const phi = (((st.amS - 2048) * 62) >> 10) - 41;
  const sph = SIN[phi & 1023] >> 6;
  const cph = SIN[(phi + 256) & 1023] >> 6;
  const m8 = ((sph * 256) / cph) | 0;
  const thr = 132 + ((fl * 30) >> 10);
  const kc = 110 + ((cl * 110) >> 10);
  const kg = 150 + ((cl * 150) >> 10);
  const hg = 256 + ((st.biS * 160) >> 10);
  const kz = 250 + ((cl * 150) >> 10);
  const slope = 40;
  const eg = 330 + ((fl * 90) >> 10);
  const es = 170;
  const dH = 218 + ((fl * 16) >> 10);
  const gL = 230 + ((fl * 50) >> 10);
  // The shape of the dust, its lit rims and the gas leaving them change only when a knob moves, so they are
  // built when one of these numbers differs from the last frame's and kept otherwise.
  if (full || thr !== st.kThr || kc !== st.kKc || phi !== st.kPhi || eg !== st.kEg || dH !== st.kDH || gL !== st.kGL) {
    st.kThr = thr;
    st.kKc = kc;
    st.kPhi = phi;
    st.kEg = eg;
    st.kDH = dH;
    st.kGL = gL;
    // one LED and three LEDs toward the stars: the silhouette's burning edge and the slope's shading
    const dxk = (sph + 128) >> 8;
    const dyk = -((cph + 128) >> 8);
    const dx2 = (sph * 3 + 128) >> 8;
    const dy2 = -((cph * 3 + 128) >> 8);
    for (let x = 0; x < W; x++) {
      let u = x + dxk;
      XN[x] = u < 0 ? 0 : u > W - 1 ? W - 1 : u;
      const xs = x * 256 - m8;
      let xi = xs >> 8;
      let xf = xs & 255;
      if (xi < 0) {
        xi = 0;
        xf = 0;
      }
      if (xi >= W - 1) {
        xi = W - 1;
        xf = 0;
      }
      X0[x] = xi;
      X1[x] = xi + 1 > W - 1 ? W - 1 : xi + 1;
      XF[x] = xf;
    }
    // relief and silhouette
    for (let i = 0; i < NPX; i++) {
      const v = HH[i] + (((TX[i] - 128) * kc) >> 8);
      V[i] = v;
      let o = ((v - thr) * slope) >> 4;
      O[i] = o < 0 ? 0 : o > 255 ? 255 : o;
    }
    // light on the faces turned to the stars
    for (let y = 0; y < H; y++) {
      const yn = y + dyk;
      const y2 = y + dy2;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const o1 = yn >= 0 ? O[yn * W + XN[x]] : 0;
        let u2 = x + dx2;
        u2 = u2 < 0 ? 0 : u2 > W - 1 ? W - 1 : u2;
        const vn2 = y2 >= 0 ? V[y2 * W + u2] : 0;
        const ed = O[i] - o1;
        let sh = ((V[i] - vn2) * es) >> 10;
        sh = sh < 0 ? 0 : sh > 140 ? 140 : sh;
        let l = ed > 0 ? ((ed * eg) >> 8) + sh : sh;
        LIT[i] = l > 255 ? 255 : l;
      }
    }
    // gas leaving the rims, row by row from the foot up the way the stars lie
    GP.fill(0);
    for (let y = H - 1; y >= 0; y--) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const o = O[i];
        let h = 0;
        if (o < 200) {
          const src = (GP[X0[x]] * (256 - XF[x]) + GP[X1[x]] * XF[x]) >> 8;
          h = (src * dH) >> 8;
          h = (h * (255 - o)) >> 8;
        }
        HA[i] = h;
        let g = h + ((LIT[i] * gL) >> 8);
        GC[x] = g > 255 ? 255 : g;
      }
      for (let x = 0; x < W; x++) GP[x] = GC[x];
    }
  }
  // events: a ring and the star at its heart; a tip also shines on its own when Birth is high.
  // A row of them is drawn every fourth frame, the rows of one frame a pair of LEDs apart on no row but its own.
  const ep = fr & 3;
  for (let j = 0; j < NTIP; j++) {
    const lvl = st.biS + 1024 - j * 220;
    let b = lvl <= 0 ? 0 : lvl >> 3;
    b = b > 110 ? 110 : b;
    TSB[j] = (b * (216 + ((SIN[(phase(t, 23 + j * 7) + j * 128) & 1023] * 40) >> 14))) >> 8;
  }
  for (let y = full ? 0 : ep; y < H; y += full ? 1 : 4) {
    const row = y * W;
    for (let x = 0; x < W; x++) EV[row + x] = 0;
  }
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age < 0 || age > 110000) continue;
    const tp = st.evP[e];
    const cx = TIPX[tp];
    const cy = TIPY[tp];
    if (age < 16000) {
      const r = (age * 21) >> 13;
      const q = ((16000 - age) * 256 / 16000) | 0;
      const amp = (q * q) >> 8;
      const wd = 3 + (r >> 3);
      const reach = r + wd + 1;
      const inv = (65536 * 4) / (2 * r + 2) | 0;
      const wm = (1920 / wd) | 0;
      const lim = 2 * r * wd + wd * wd;
      const ya = Math.max(0, cy - reach);
      const yb = Math.min(H - 1, cy + reach);
      const xa = Math.max(0, cx - reach);
      const xb = Math.min(W - 1, cx + reach);
      for (let y = full ? ya : ya + ((ep - ya) & 3); y <= yb; y += full ? 1 : 4) {
        const dy = y - cy;
        for (let x = xa; x <= xb; x++) {
          const dx = x - cx;
          const dd = dx * dx + dy * dy - r * r;
          if (dd > lim || dd < -lim) continue;
          let off = (dd * inv) >> 16;
          if (off < 0) off = -off;
          const idx = (off * wm) >> 8;
          if (idx > 31) continue;
          const i = y * W + x;
          const a = (RP[idx] * amp) >> 8;
          const s = EV[i] + (a >> 1);
          EV[i] = s > 255 ? 255 : s;
        }
      }
    }
    // the star flares for a moment, settles, then fades over a minute and a half
    let sb;
    if (age < 350) sb = (age * 255) / 350 | 0;
    else if (age < 3000) sb = 255 - (((age - 350) * 120) / 2650 | 0);
    else if (age < 20000) sb = 135 - (((age - 3000) * 35) / 17000 | 0);
    else if (age < 110000) sb = 100 - (((age - 20000) * 100) / 90000 | 0);
    else sb = 0;
    if (sb > TSB[tp]) TSB[tp] = sb;
  }
  for (let j = 0; j < NTIP; j++) {
    const sb = TSB[j];
    if (sb <= 0) continue;
    const cx = TIPX[j];
    const cy = TIPY[j];
    const ya = Math.max(0, cy - 14);
    const yb = Math.min(H - 1, cy + 14);
    const xa = Math.max(0, cx - 14);
    const xb = Math.min(W - 1, cx + 14);
    for (let y = full ? ya : ya + ((ep - ya) & 3); y <= yb; y += full ? 1 : 4) {
      const dy = y - cy;
      const kr = (dy + 14) * 29 + 14 - cx;
      for (let x = xa; x <= xb; x++) {
        const kk = kr + x;
        const c = ((SPC[kk] * sb) >> 8) + ((SPW[kk] * sb) >> 9);
        if (c === 0) continue;
        const i = y * W + x;
        const s = EV[i] + c;
        EV[i] = s > 255 ? 255 : s;
      }
    }
  }
  // haze, a 16 by 32 grid of lumps moving toward the stars, and the colour the dust and the sky take from it:
  // the grid is made every eighth frame and an eighth of the rows are coloured from it each frame
  const hp = fr & 7;
  if (full || hp === 0) {
    const ha = (Math.imul(t, 211) >>> 10) & 0xffff;
    const du = (ha * sph) >> 8;
    const dv = (ha * cph) >> 8;
    const hb = (Math.imul(t, 123) >>> 10) & 0xffff;
    const eu = (hb * sph) >> 8;
    const ev = (hb * cph) >> 8;
    for (let gy = 0; gy < 32; gy++) {
      for (let gx = 0; gx < 16; gx++) {
        const px = gx * 1024 + 512;
        const py = gy * 1024 + 512;
        const n1 = NS[((((py + dv) >> 8) & 63) << 6) + (((px - du) >> 8) & 63)];
        const n2 = NS[(((((py + ev) >> 8) + 37) & 63) << 6) + ((((px - eu) >> 8) + 23) & 63)];
        let hzv = 128 + (((HZT[(n1 * 5 + n2 * 3) >> 3] - 128) * kz) >> 8);
        HZC[gy * 16 + gx] = hzv < 0 ? 0 : hzv > 255 ? 255 : hzv;
      }
    }
    for (let gy = 0; gy < 32; gy++) {
      for (let x = 0; x < W; x++) {
        const a0 = HZC[gy * 16 + HX0[x]];
        HGR[gy * W + x] = a0 + (((HZC[gy * 16 + HX1[x]] - a0) * HXF[x]) >> 4);
      }
    }
  }
  for (let y = full ? 0 : hp; y < H; y += full ? 1 : 8) {
    const uy = y * 16 - 24;
    const gy = uy >> 6;
    const fy = (uy & 63) >> 2;
    const g0 = (gy < 0 ? 0 : gy) * W;
    const g1 = (gy + 1 > 31 ? 31 : gy + 1) * W;
    const vg = VG[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hz = (HGR[g0 + x] * (16 - fy) + HGR[g1 + x] * fy) >> 4;
      let bgi = (((hz * vg) >> 8) * hg) >> 8;
      bgi += (bgi * bgi) >> 10;
      bgi = bgi > 200 ? 200 + ((bgi - 200) >> 2) : bgi;
      bgi = bgi > 255 ? 255 : bgi;
      let di = 70 + (((TX[i] - 128) * kg) >> 8) + (hz >> 3) + ((V[i] - 100) >> 4);
      di = di < 0 ? 0 : di > 255 ? 255 : di;
      const fz = FZ[ZB[i]];
      const dr = (DU[0][di] * (256 - fz) + BG[0][bgi] * fz) >> 8;
      const dg = (DU[1][di] * (256 - fz) + BG[1][bgi] * fz) >> 8;
      const db = (DU[2][di] * (256 - fz) + BG[2][bgi] * fz) >> 8;
      DCP[i] = (bgi | (dr << 8) | (dg << 16) | (db << 24)) >>> 0;
    }
  }
  for (let g = 0; g < 16; g++) TWK[g] = 150 + ((SIN[(phase(t, 14 + g * 2) + g * 64) & 1023] * 105) >> 14);
  const vt1 = (Math.imul(t, 367) >>> 10) & 0xffff;
  const vt2 = (Math.imul(t, 211) >>> 10) & 0xffff;
  const flick = 256 + ((SIN[phase(t, 29)] * 26) >> 14) + ((SIN[phase(t, 71)] * 18) >> 14);
  const lg = ((200 + ((SIN[phase(t, 41)] * 30) >> 14)) * flick) >> 8;
  for (let y = 0; y < H; y++) {
    const a8 = -y * cph;
    const p8 = y * sph;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = O[i];
      const dc = DCP[i];
      let r;
      let g;
      let b;
      if (o === 255) {
        r = (((dc >>> 8) & 255) * 255) >> 8;
        g = (((dc >>> 16) & 255) * 255) >> 8;
        b = ((dc >>> 24) * 255) >> 8;
      } else {
        const bgi = dc & 255;
        r = BG[0][bgi];
        g = BG[1][bgi];
        b = BG[2][bgi];
        const ha = HA[i];
        if (ha !== 0) {
          const xa = a8 + x * sph;
          const xp = p8 + x * cph;
          const f1 = NF[((((xa - vt1) >> 8) & 255) << 6) + ((xp >> 8) & 63)];
          const f2 = NF[((((xa - vt2) >> 8) & 255) << 6) + (((xp >> 8) + 21) & 63)];
          let hv = (ha * FT[(f1 + f2) >> 1]) >> 7;
          hv = hv > 180 ? 180 + ((hv - 180) >> 2) : hv;
          hv = hv > 255 ? 255 : hv;
          if (hv !== 0) {
            const k = 255 - o;
            r += (HL[0][hv] * k) >> 8;
            g += (HL[1][hv] * k) >> 8;
            b += (HL[2][hv] * k) >> 8;
          }
        }
        if (o !== 0) {
          const k = 255 - o;
          r = ((r * k) >> 8) + ((((dc >>> 8) & 255) * o) >> 8);
          g = ((g * k) >> 8) + ((((dc >>> 16) & 255) * o) >> 8);
          b = ((b * k) >> 8) + (((dc >>> 24) * o) >> 8);
        }
        const sb = SBR[i];
        if (sb !== 0 && o < 200) {
          const sc = STC[SGC[i] >> 4];
          const w = (((sb * TWK[SGC[i] & 15]) >> 8) * (255 - o)) >> 8;
          r += (sc[0] * w) >> 8;
          g += (sc[1] * w) >> 8;
          b += (sc[2] * w) >> 8;
        }
      }
      const lt = LIT[i];
      if (lt !== 0) {
        let le = (lt * (150 + (TX[i] >> 1)) * lg) >> 16;
        le = le > 255 ? 255 : le;
        r += RM[0][le];
        g += RM[1][le];
        b += RM[2][le];
      }
      const ev = EV[i];
      if (ev !== 0) {
        r += EVC[0][ev];
        g += EVC[1][ev];
        b += EVC[2][ev];
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  st.fr = fr + 1;
}
