// ===== Patternflow pattern =====
// Title:   Ball Lightning
// Family:  discharge
// Idea:    A ball of light drifts between the trunks of a dark pine wood on a misty night, and because it is a real lamp in real fog every trunk it passes is lit on the side that faces it, the mist round it glows in a halo that thins with the mist and drifts in banks, the wet ground holds its reflection, and it wanders, hangs, darts and flares as the knobs ask.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: ball lightning, the glowing sphere people report floating through rooms and woods after a storm (Kugelblitz; Arago collected accounts in 1838, from memory); here a point source in uniform fog, lighting vertical cylinders and a floor
// Round:   385
// ===============================
// @matrix 64x128
// @knobs Roam=-1..1, Mist=0..4, Charge=-1..1, Grove=-1..1
//
// Knob 1: Roam. How the ball moves. At -1 it hangs and bobs near where it is; at 0 it drifts on slow arcs between the trunks; at 1 it darts, stops and darts again across the whole depth of the wood.
// Knob 2: Mist. How thick the air is. At 0 the air is clear, the trunks are crisp and the light reaches far; at 2 there is a haze round the ball; at 4 the mist is dense and the ball sits in a wide glow that hides everything past a few metres.
// Knob 3: Charge. How much energy the ball holds. At -1 it is a small dull red ember that barely lights anything; at 0 an orange ball; at 1 a big white-blue ball that flares and spits.
// Knob 4: Grove. How crowded the wood is. At -1 a dozen thin trunks stand far apart; at 0 the wood is middling; at 1 forty thick trunks crowd the view.

const W = 64;
const H = 128;
const NPX = W * H;
const CYR = 76; // the horizon sits on this row
const FZ = 128; // focal length in half-LED steps; screen x and y are counted in halves
const HC = 26; // the camera's height above the ground, sixteenths of a metre
const ZMAX = 640; // how far the wood goes, 40 m
const NTR = 40; // trunk slots
const NSP = 12; // sparks

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// e to the minus i/32 in Q16, by repeated multiplication
const EXPT = new Int32Array(256);
EXPT[0] = 65536;
for (let i = 1; i < 256; i++) EXPT[i] = (EXPT[i - 1] * 63520) >>> 16;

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
  let r = Math.floor(Math.sqrt(v));
  while (r * r > v) r--;
  while ((r + 1) * (r + 1) <= v) r++;
  return r;
}

// a squared distance cut into 176 steps, eight to the octave
function lidx(v) {
  if (v < 8) return v;
  const e = 31 - Math.clz32(v);
  const i = ((e - 3) << 3) + ((v >> (e - 3)) & 7) + 8;
  return i > 175 ? 175 : i;
}
const LREP = new Int32Array(176); // the squared distance each step stands for
for (let i = 0; i < 176; i++) {
  if (i < 8) LREP[i] = i < 1 ? 1 : i;
  else {
    const e3 = (i - 8) >> 3, m = (i - 8) & 7;
    LREP[i] = ((8 + m) << e3) + ((1 << e3) >> 1);
  }
}
const RQ = new Int32Array(176); // and its distance, in units
const R3 = new Int32Array(176); // one over the cube of it, for a lamp's light on a face
for (let i = 0; i < 176; i++) {
  const v = LREP[i] < 16 ? 16 : LREP[i];
  const r = isqrt(v);
  RQ[i] = isqrt(LREP[i]);
  R3[i] = Math.floor(1073741824 / (v * (r < 1 ? 1 : r)));
}
const G0 = new Int32Array(176); // and one over the distance, in sixteenths, for the haze
for (let i = 0; i < 176; i++) {
  const r16 = isqrt(LREP[i] * 256);
  G0[i] = Math.floor(67108864 / (r16 < 16 ? 16 : r16));
}

// pieces that depend on the mist, rebuilt when the knob moves a step
const EXA = new Int32Array(176); // how much of the lamp's light on a face is left after the mist between, Q16
const GT = new Int32Array(176); // the haze round the lamp
const ATT = new Int32Array(84); // how much of a face's own colour reaches the eye by depth, Q8
const TM = new Int32Array(1024); // brightness out of the sum of lights
for (let v = 0; v < 1024; v++) {
  const o = Math.floor((v * 330) / (v + 170));
  TM[v] = o > 255 ? 255 : o;
}

// ---- the wood ----
const TRX = new Int32Array(NTR);
const TRZ = new Int32Array(NTR);
const TRR = new Int32Array(NTR);
const TRR0 = new Int32Array(NTR); // a trunk's girth at the opening, which Grove thickens
const TRT = new Int32Array(NTR);
for (let j = 0; j < NTR; j++) {
  const zf = (j * 40503 + 9001) & 65535;
  const z = 72 + ((((zf * zf) >>> 16) * 540) >>> 16);
  const xr = ((z * 9) >> 4) + 24;
  const u = (hash(j, 1, 7) & 1023) - 512;
  TRZ[j] = z;
  TRX[j] = (u * xr) >> 9;
  const base = 2 + (hash(j, 2, 7) & 3);
  const far = (z >> 6) + 1;
  TRR0[j] = base > far ? base : far;
  TRR[j] = TRR0[j];
  TRT[j] = hash(j, 3, 7) & 255;
}

const XS = new Int32Array(W);
const YS = new Int32Array(H);
for (let x = 0; x < W; x++) XS[x] = 2 * x - 63;
for (let y = 0; y < H; y++) YS[y] = 2 * y + 1 - 2 * CYR;
const ZF = new Int32Array(H); // where the ground meets the eye's ray on each row
for (let y = 0; y < H; y++) {
  if (YS[y] > 0) {
    const z = Math.floor((FZ * HC) / YS[y]);
    ZF[y] = z > ZMAX ? ZMAX : z;
  } else ZF[y] = 32767;
}
const ZC = new Int32Array(W); // and the nearest trunk on each column
const NXC = new Int32Array(W); // how it faces, Q8
const NZC = new Int32Array(W);
const TNC = new Int32Array(W); // its tone
const BXC = new Int32Array(W); // where across it the bark texture reads
const BARK = new Uint8Array(4096); // bark, 64 across by 64 round
for (let i = 0; i < 4096; i++) {
  const x = i & 63, y = i >> 6;
  const a = hash(x, 0, 11) & 255; // long stripes
  const b = hash(x >> 1, y >> 2, 12) & 255;
  BARK[i] = (a >> 2) + (b >> 1) + 60;
}
const FLN = new Uint8Array(4096); // leaf litter on the floor
for (let i = 0; i < 4096; i++) {
  const x = i & 63, y = i >> 6;
  const a = hash(x, y, 21) & 255;
  const b = hash(x >> 2, y >> 2, 22) & 255;
  FLN[i] = (a >> 2) + (b >> 1) + 60;
}

// smooth value noise, 64 by 64 on a torus, for wisps of fog and the plasma inside the ball
const FOGN = new Uint8Array(4096);
(function () {
  const G = 8; // an 8 by 8 lattice of random values
  const gv = new Int32Array(G * G);
  for (let i = 0; i < G * G; i++) gv[i] = hash(i & 7, i >> 3, 31) & 255;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const gx = x * G, gy = y * G;
      const ix = gx >> 6, iy = gy >> 6;
      let fx = (gx & 63) << 2, fy = (gy & 63) << 2;
      fx = (fx * fx * (768 - 2 * fx)) >> 16;
      fy = (fy * fy * (768 - 2 * fy)) >> 16;
      const ix1 = (ix + 1) & 7, iy1 = (iy + 1) & 7;
      const a = gv[iy * G + ix], b = gv[iy * G + ix1], c = gv[iy1 * G + ix], d = gv[iy1 * G + ix1];
      const top = a * (256 - fx) + b * fx, bot = c * (256 - fx) + d * fx;
      FOGN[y * 64 + x] = (top * (256 - fy) + bot * fy) >> 16;
    }
  }
})();
const ORBT = new Int32Array(256); // the ball's brightness from its middle (0) to its rim (255)
for (let f = 0; f < 256; f++) {
  const e = 256 - f;
  ORBT[f] = 620 + ((e * e * 480) >> 16) + (f > 214 ? ((f - 214) * 6) : 0);
}
const AMBY = new Int32Array(H); // the moonlit haze by row, brightest along the horizon
for (let y = 0; y < H; y++) {
  const d = y > CYR ? y - CYR : CYR - y;
  AMBY[y] = 22 + Math.floor((40 * 484) / (484 + d * d));
}
const MOONT = new Int32Array(176); // the moon's glow in the haze by squared distance across or down the screen, 256 at the middle
for (let i = 0; i < 176; i++) MOONT[i] = Math.floor((256 * 2500) / (2500 + LREP[i]));

const ENVS = new Int32Array(256); // a flare over a second, 4 ms a step: up fast, down slow
for (let i = 0; i < 256; i++) ENVS[i] = i < 24 ? ((i * 256) / 24) | 0 : (256 * EXPT[(i - 24) >> 2]) >> 16;

function rebuildColumns(nact) {
  for (let x = 0; x < W; x++) {
    const xs = XS[x];
    const a = xs * xs + FZ * FZ;
    let best = ZMAX, bj = -1, bpx = 0;
    for (let j = 0; j < nact; j++) {
      const b = xs * TRX[j] + FZ * TRZ[j];
      const c = TRX[j] * TRX[j] + TRZ[j] * TRZ[j] - TRR[j] * TRR[j];
      const disc = b * b - a * c;
      if (disc > 0) {
        const num = b - isqrt(disc);
        if (num > 0) {
          const z = Math.floor((FZ * num) / a);
          if (z > 0 && z < best) {
            best = z;
            bj = j;
          }
        }
      }
    }
    ZC[x] = best;
    if (bj < 0) {
      NXC[x] = 0;
      NZC[x] = -256;
      TNC[x] = 0;
      BXC[x] = 0;
    } else {
      const px = (xs * best) >> 7;
      const dxn = px - TRX[bj], dzn = best - TRZ[bj];
      let nx = ((dxn * 256) / TRR[bj]) | 0;
      let nz = ((dzn * 256) / TRR[bj]) | 0;
      nx = nx < -256 ? -256 : nx > 256 ? 256 : nx;
      nz = nz < -256 ? -256 : nz > 0 ? 0 : nz;
      NXC[x] = nx;
      NZC[x] = nz;
      TNC[x] = TRT[bj];
      BXC[x] = ((nx + 256) >> 3) + bj * 13;
    }
  }
}

// ---- colour ----
let CR = 0, CG = 0, CB = 0;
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
// the lamp's light by brightness: a dull red ember, a gold ball, a white-blue one
const LEMBER = [[0, 0, 0, 0], [30, 60, 6, 4], [80, 170, 24, 8], [140, 240, 70, 20], [200, 255, 130, 56], [255, 255, 210, 150]];
const LGOLD = [[0, 0, 0, 0], [30, 64, 14, 6], [80, 190, 56, 12], [140, 255, 126, 36], [200, 255, 196, 100], [255, 255, 246, 214]];
const LBLUE = [[0, 0, 0, 0], [30, 20, 26, 80], [80, 70, 100, 210], [140, 150, 180, 255], [200, 215, 230, 255], [255, 250, 252, 255]];
const LR = new Int32Array(256);
const LG = new Int32Array(256);
const LB = new Int32Array(256);

function newState() {
  return {
    built: false,
    tr: 0, tms: 0, acc: 0,
    sk: -1, mk: -1, nk: -1,
    // the ball, Q12 units
    lx: 40 << 12, ly: 6 << 12, lz: 200 << 12,
    vx: 0, vy: 0, vz: 0,
    tx: 40 << 12, ty: 6 << 12, tz: 200 << 12,
    tt: 0,
    sig: 0, gk: 0, ek: 0,
    nact: 24, gq: -1,
    mx: 30, my: -118, fx: 0, fy: 0,
    // flare, hiss, sparks and the stroke
    sg: 9999, ns: 5000, hs: 0, nh: 7000, hn: 0,
    spx: new Int32Array(NSP), spy: new Int32Array(NSP), spz: new Int32Array(NSP),
    svx: new Int32Array(NSP), svy: new Int32Array(NSP), svz: new Int32Array(NSP),
    slf: new Int32Array(NSP), pxp: new Int32Array(NSP), pyp: new Int32Array(NSP),
    nsp: 0,
    stk: -1, nst: 16000,
    arx: new Int32Array(9), ary: new Int32Array(9),
    scx: 0, scy: 0, sct: 99999,
    fl: 0, a2: 100, ek: 256,
    spk: new Uint8Array(NPX), arc: new Uint8Array(NPX),
    ph: 0, fbv: false, fb: new Uint32Array(NPX), env: 0, mf: 256,
  };
}

export function setup(params) {
  params.st = newState();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let j = 0; j < NTR; j++) TRR[j] = TRR0[j];
  rebuildColumns(24);
  const st = params.st;
  st.lx = ((rnd() & 63) - 32) << 12;
  st.lz = (100 + (rnd() & 63)) << 12;
  st.tx = st.lx; st.tz = st.lz;
  st.built = true;
}

function pickTarget(st, roam) {
  // where the ball heads next: a hovering ball changes its mind a little, a darting one anywhere in the wood
  const f = roam < 64 ? 40 : roam < 192 ? 150 : 256;
  const cx = st.lx >> 12, cz = st.lz >> 12, cy = (st.ly >> 12) + HC;
  const rz = 72 + (rnd() % 64);
  const nz = cz + (((rz - cz) * f) >> 8);
  const lim = (nz * 4) >> 4;
  const rx = (rnd() % (2 * lim + 1)) - lim;
  const nx = cx + (((rx - cx) * f) >> 8);
  const ry = 22 + (rnd() % 42); // height above the ground, units
  st.tx = nx << 12;
  st.tz = nz << 12;
  st.ty = (cy + (((ry - cy) * f) >> 8) - HC) << 12;
  st.tt = (roam < 64 ? 4000 : roam < 192 ? 3000 : 1600) + (rnd() % 3500);
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const roam = Math.floor((k1 + 1) * 128); // 0..256
  const mist0 = Math.floor(k2 * 64); // 0..256
  const chg0 = Math.floor((k3 + 1) * 128); // 0..256
  const grv = Math.floor((k4 + 1) * 128); // 0..256
  const us = Math.round(dt * 1e6);
  st.tr += us;
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.ph = st.ph === 2 ? 0 : st.ph + 1;

  // the weather in the wood and the ball's own charge each drift on a slow clock of their own
  let mist = mist0 + ((SIN[(Math.imul(t, 800) >>> 16) & 1023] * 56) >> 14);
  mist = mist < 0 ? 0 : mist > 256 ? 256 : mist;
  let chg = chg0 + ((SIN[(Math.imul(t, 1294) >>> 16) & 1023] * 48) >> 14);
  chg = chg < 0 ? 0 : chg > 256 ? 256 : chg;

  // the wood
  const gq = grv >> 3; // 0..32
  if (gq !== st.gq) {
    st.gq = gq;
    const nact = 12 + ((gq * 28) >> 5);
    const sc = 205 + ((gq * 154) >> 5); // the trunks thicken as they crowd
    st.nact = nact;
    for (let j = 0; j < NTR; j++) TRR[j] = (TRR0[j] * sc) >> 8;
    rebuildColumns(nact);
  }

  // the mist
  if ((mist >> 2) !== st.mk) {
    st.mk = mist >> 2;
    const sq = 6 + ((mist * mist * 110) >> 16) + (mist >> 3); // extinction a metre, Q8
    st.sq = sq;
    for (let i = 0; i < 176; i++) {
      let e = (sq * RQ[i]) >> 7;
      if (e > 255) e = 255;
      EXA[i] = EXPT[e];
      GT[i] = Math.floor((G0[i] * EXPT[e]) / 65536);
    }
    for (let i = 0; i < 84; i++) {
      let e = (sq * (i << 3)) >> 7;
      if (e > 255) e = 255;
      ATT[i] = EXPT[e] >> 8;
    }
    st.gk = 20 + ((mist * mist * 120) >> 16);
  }

  // the ball's palette
  if ((chg >> 2) !== st.sk) {
    st.sk = chg >> 2;
    for (let i = 0; i < 256; i++) {
      let r, g, b;
      if (chg < 128) {
        ramp(LEMBER, i); const r0 = CR, g0 = CG, b0 = CB;
        ramp(LGOLD, i);
        r = r0 + (((CR - r0) * chg) >> 7); g = g0 + (((CG - g0) * chg) >> 7); b = b0 + (((CB - b0) * chg) >> 7);
      } else {
        ramp(LGOLD, i); const r0 = CR, g0 = CG, b0 = CB;
        ramp(LBLUE, i);
        const f = (chg - 128) << 1;
        r = r0 + (((CR - r0) * f) >> 8); g = g0 + (((CG - g0) * f) >> 8); b = b0 + (((CB - b0) * f) >> 8);
      }
      LR[i] = r; LG[i] = g; LB[i] = b;
    }
  }

  // the ball's motion, in steps of 8 ms
  st.acc += ms;
  st.hn += ms;
  while (st.acc >= 8) {
    st.acc -= 8;
    st.tt -= 8;
    const dx = st.tx - st.lx, dy = st.ty - st.ly, dz = st.tz - st.lz;
    if (st.tt <= 0 || (Math.abs(dx >> 12) + Math.abs(dz >> 12)) < 6) pickTarget(st, roam);
    const sh = roam < 64 ? 12 : roam < 192 ? 11 : 10;
    const vmax = roam < 64 ? 40 : roam < 192 ? 110 : 330; // Q12 units a millisecond
    let wx = dx >> sh, wy = dy >> sh, wz = dz >> sh;
    wx = wx < -vmax ? -vmax : wx > vmax ? vmax : wx;
    wy = wy < -vmax ? -vmax : wy > vmax ? vmax : wy;
    wz = wz < -vmax ? -vmax : wz > vmax ? vmax : wz;
    st.vx += (wx - st.vx) >> 5;
    st.vy += (wy - st.vy + 16) >> 5; // rounded to nearest: floored, a hovering ball kept a small downward speed it never shed
    st.vz += (wz - st.vz) >> 5;
    st.lx += st.vx * 8;
    st.ly += st.vy * 8;
    st.lz += st.vz * 8;
    // the floor, in case a dart or a bob takes the ball down to the ground
    if (st.ly < (8 - HC) * 4096) {
      st.ly = (8 - HC) * 4096;
      if (st.vy < 0) st.vy = 0;
    }
    // keep out of the trunks: a ball that would sit inside one is set on the edge of the ring round it, and slides
    for (let j = 0; j < st.nact; j++) {
      const rmin = TRR[j] + 8;
      const exq = st.lx - (TRX[j] << 12), ezq = st.lz - (TRZ[j] << 12);
      const ex = exq >> 12, ez = ezq >> 12;
      if (ex > -rmin && ex < rmin && ez > -rmin && ez < rmin) {
        const rq = rmin << 12;
        const dq2 = exq * exq + ezq * ezq;
        if (dq2 < rq * rq) {
          const dq = isqrt(dq2);
          if (dq === 0) {
            st.lx += rq;
          } else {
            // and slides round toward the side the target lies on, or it would stay where it pressed
            const cr = exq * (st.tz - st.lz) - ezq * (st.tx - st.lx);
            const sl = cr > 0 ? 400 : -400;
            st.lx = (TRX[j] << 12) + (((exq * rq) / dq) | 0) + (((-ezq * sl) / dq) | 0);
            st.lz = (TRZ[j] << 12) + (((ezq * rq) / dq) | 0) + (((exq * sl) / dq) | 0);
          }
        }
      }
    }
  }

  // the moon's place in the haze, drifting
  st.mx = ((SIN[(Math.imul(t, 211) >>> 16) & 1023] * 40) >> 14) + 30;
  st.my = -118 + ((SIN[(Math.imul(t, 307) >>> 16) & 1023] * 14) >> 14);
  st.fx = (t >> 7) & 0xffff;
  st.mf = 256 + ((SIN[(Math.imul(t, 494) >>> 16) & 1023] * 72) >> 14); // the moon comes and goes behind the haze
  st.fy = (t >> 9) & 0xffff;

  // a flare now and then, harder and sooner at a high charge
  if (st.sg < 1000) st.sg += ms;
  st.ns -= ms;
  if (st.ns <= 0) {
    st.sg = 0;
    st.ns = 14000 - ((chg * 8000) >> 8) + (rnd() % 7000);
    const n = 5 + ((chg * 5) >> 8);
    for (let i = 0; i < n; i++) spawnSpark(st, 260 + (rnd() % 520));
  }
  const env = st.sg < 1000 ? ENVS[st.sg >> 2] : 0;
  st.env = env;
  // a hiss: the light stutters for a second or so
  if (st.hs > 0) st.hs -= ms;
  st.nh -= ms;
  if (st.nh <= 0) {
    st.hs = 500 + (rnd() % 900);
    st.nh = 9000 - ((chg * 4000) >> 8) + (rnd() % 8000);
  }
  let hiss = 256;
  if (st.hs > 0) hiss = 256 + (((hash(t >> 5, 5, 3) & 255) - 128) * (80 + ((chg * 90) >> 8)) >> 7);
  if (st.hs > 0 && (hash(t >> 7, 8, 5) & 3) === 0 && (t & 127) < ms) spawnSpark(st, 140 + (rnd() % 200));

  // sparks fly out, slow and fall
  while (st.hn >= 8) {
    st.hn -= 8;
    for (let i = 0; i < st.nsp; i++) {
      st.spx[i] += st.svx[i] * 8;
      st.spy[i] += st.svy[i] * 8;
      st.spz[i] += st.svz[i] * 8;
      st.svx[i] -= st.svx[i] >> 6;
      st.svy[i] -= (st.svy[i] >> 6) + 1;
      st.svz[i] -= st.svz[i] >> 6;
      st.slf[i] -= 8;
    }
  }
  let w = 0;
  for (let i = 0; i < st.nsp; i++) {
    if (st.slf[i] > 0) {
      if (w !== i) {
        st.spx[w] = st.spx[i]; st.spy[w] = st.spy[i]; st.spz[w] = st.spz[i];
        st.svx[w] = st.svx[i]; st.svy[w] = st.svy[i]; st.svz[w] = st.svz[i];
        st.slf[w] = st.slf[i]; st.pxp[w] = st.pxp[i]; st.pyp[w] = st.pyp[i];
      }
      w++;
    }
  }
  st.nsp = w;

  // a stroke from the ball to a trunk, now and then
  let fl = 0;
  if (st.stk >= 0) {
    st.stk += ms;
    const f1 = (256 * EXPT[st.stk >> 2]) >> 16;
    const f2 = st.stk > 90 ? ((200 * EXPT[(st.stk - 90) >> 2]) >> 16) : 0;
    fl = f1 > f2 ? f1 : f2;
    if (st.stk > 600) st.stk = -1;
  }
  st.nst -= ms;
  if (st.nst <= 0 && st.stk < 0) {
    st.nst = 30000 - ((chg * 14000) >> 8) + (rnd() % 24000);
    if (strike(st)) st.stk = 0;
  }
  st.sct += ms;
  st.fl = fl;

  // light and size of the ball
  const br = 256 + ((SIN[(Math.imul(t, 701) >>> 16) & 1023] * 40) >> 14) + ((SIN[(Math.imul(t, 1613) >>> 16) & 1023] * 26) >> 14);
  let ek = (br * (170 + ((chg * 250) >> 8))) >> 8;
  ek = (ek * (256 + ((env * 130) >> 8))) >> 8;
  ek = (ek * hiss) >> 8;
  st.ek = ek;
  let a2 = 90 + ((chg * 130) >> 8);
  a2 = (a2 * (256 + ((env * 50) >> 8))) >> 8;
  st.a2 = a2;
  st.ang = (Math.imul(t, 283) >>> 16) & 1023;
}

// a spark leaves the ball at a few metres a second
function spawnSpark(st, life) {
  if (st.nsp >= NSP) return;
  const i = st.nsp++;
  st.spx[i] = st.lx; st.spy[i] = st.ly; st.spz[i] = st.lz;
  const a = rnd() & 1023, b = (rnd() & 255) - 128;
  const sp = 120 + (rnd() % 220); // Q12 units a millisecond
  st.svx[i] = (SIN[(a + 256) & 1023] * sp) >> 14;
  st.svz[i] = (SIN[a] * sp) >> 14;
  st.svy[i] = (b * sp) >> 8;
  st.slf[i] = life;
  st.pxp[i] = -1; st.pyp[i] = -1;
}

// choose a trunk near the ball and the spot on it the stroke lands; false when none is near
function strike(st) {
  const Lx = st.lx >> 12, Lz = st.lz >> 12;
  const ovx = ((((Lx * FZ) / (Lz < 24 ? 24 : Lz)) | 0) + 63) >> 1; // where the ball is on the panel across
  let bj = -1, bd = 1 << 30;
  for (let j = 0; j < st.nact; j++) {
    const ex = TRX[j] - Lx, ez = TRZ[j] - Lz;
    if (ez < -30 || ez > 120) continue;
    const d = ex * ex + ez * ez;
    if (d < bd && d > 900) {
      // and the spot it would land on has to be on the panel
      const zv = TRZ[j] - TRR[j];
      const sd = TRX[j] > Lx ? -1 : 1;
      const xv = ((((TRX[j] + sd * TRR[j]) * FZ) / (zv < 24 ? 24 : zv)) | 0) + 63 >> 1;
      if (xv < 2 || xv > 61 || xv - ovx < 10 && ovx - xv < 10) continue; // far enough from the ball to see the arc
      bd = d;
      bj = j;
    }
  }
  if (bj < 0 || bd > 30000) return false;
  const zf = TRZ[bj] - TRR[bj];
  const side = TRX[bj] > Lx ? -1 : 1;
  const txs = (((TRX[bj] + side * TRR[bj]) * FZ) / (zf < 24 ? 24 : zf)) | 0;
  const hy = (rnd() % 70) - 20; // metres above the ground, sixteenths, from the stroke's height
  const tys = ((-(hy - HC) * FZ) / (zf < 24 ? 24 : zf)) | 0;
  const lzc = (st.lz >> 12) < 24 ? 24 : (st.lz >> 12);
  const oxs = (((st.lx >> 12) * FZ) / lzc) | 0, oys = ((-(st.ly >> 12) * FZ) / lzc) | 0;
  const ox = (oxs + 63) >> 1, oy = (oys + 151) >> 1;
  const tx = (txs + 63) >> 1, ty = (tys + 151) >> 1;
  for (let k = 0; k < 9; k++) {
    let x = ox + (((tx - ox) * k) >> 3);
    let y = oy + (((ty - oy) * k) >> 3);
    if (k > 0 && k < 8) {
      x += (rnd() % 7) - 3;
      y += (rnd() % 7) - 3;
    }
    st.arx[k] = x;
    st.ary[k] = y;
  }
  st.scx = tx; st.scy = ty; st.sct = 0;
  return true;
}

function putSpk(buf, x, y, v) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = y * W + x;
  const n = buf[i] + v;
  buf[i] = n > 255 ? 255 : n;
}

function line(buf, x0, y0, x1, y1, v) {
  const dx = x1 - x0, dy = y1 - y0;
  const n = (dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : (dy < 0 ? -dy : dy);
  const nn = n || 1;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (((dx * i) / nn) | 0), y = y0 + (((dy * i) / nn) | 0);
    putSpk(buf, x, y, v);
    putSpk(buf, x + 1, y, v >> 1);
    putSpk(buf, x, y + 1, v >> 1);
  }
}

// what a column holds the same whichever row is drawn: how it is lit and how thick the haze before it is
const DXV = new Int32Array(W);
const HXC = new Int32Array(W);
const TND = new Int32Array(W);
const TCC = new Int32Array(W);
const TGV = new Int32Array(W);
const TAT = new Int32Array(W);
const MXC = new Int32Array(W);
const BKX = new Int32Array(W);
const TRM = new Int32Array(W); // the cool light on the side of a trunk that faces the moon

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const Lx = st.lx >> 12, Ly = st.ly >> 12, Lz = st.lz >> 12;
  const lzc = Lz < 24 ? 24 : Lz;
  const oxs = ((Lx * FZ) / lzc) | 0;
  const oys = ((-Ly * FZ) / lzc) | 0;
  const Lm = -2 * HC - Ly; // the ball's reflection in the wet ground
  const oys2 = ((-Lm * FZ) / lzc) | 0;
  const kq = (lzc * lzc) >> 4;
  const a2 = st.a2;
  const ek = st.ek;
  const gkE = (st.gk * ek) >> 8;
  const hgt = Ly + HC; // how high the ball floats
  const ia2 = Math.floor(65536 / a2);
  const ah = a2 * 3; // the haze's own softening, wider than the sphere
  const as = (a2 * 3) >> 2; // the sphere's radius squared, a little inside the glow
  const ias = Math.floor(65536 / as);
  const ao = ATT[(Lz >> 3) > 83 ? 83 : Lz >> 3];
  const fl = st.fl;
  const ekf = (ek * (256 + fl * 3)) >> 8; // the stroke's flash lights faces only
  const g110 = (gkE * 110) >> 8;
  const airAt = ATT[80];
  const fx = st.fx, fy = st.fy;

  // sparks, the stroke and the scorch go into two small maps first
  const spk = st.spk, arc = st.arc;
  spk.fill(0);
  arc.fill(0);
  for (let i = 0; i < st.nsp; i++) {
    const z = st.spz[i] >> 12;
    if (z < 24) continue;
    const sx = (((((st.spx[i] >> 12) * FZ) / z) | 0) + 63) >> 1;
    const sy = (((((-(st.spy[i] >> 12)) * FZ) / z) | 0) + 151) >> 1;
    const lf = st.slf[i] > 400 ? 255 : ((st.slf[i] * 255) / 400) | 0;
    if (st.pxp[i] >= 0) line(spk, st.pxp[i], st.pyp[i], sx, sy, (lf * 200) >> 8);
    putSpk(spk, sx, sy, lf);
    putSpk(spk, sx + 1, sy, lf >> 1);
    putSpk(spk, sx, sy + 1, lf >> 1);
    putSpk(spk, sx + 1, sy + 1, lf >> 1);
    st.pxp[i] = sx;
    st.pyp[i] = sy;
  }
  if (st.stk >= 0 && (st.stk < 60 || (st.stk > 90 && st.stk < 150))) {
    for (let k = 0; k < 8; k++) line(arc, st.arx[k], st.ary[k], st.arx[k + 1], st.ary[k + 1], 255);
  }
  if (st.sct < 16000) {
    const si = st.sct >> 7 > 255 ? 255 : st.sct >> 7;
    const sv = (EXPT[si] * 190) >> 16;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const d = dx * dx + dy * dy;
      if (d < 7) putSpk(spk, st.scx + dx, st.scy + dy, ((sv * (7 - d)) / 7) | 0);
    }
  }
  const ang = st.ang;
  const rah = ((isqrt((a2 * 3) >> 2) * FZ) / lzc) | 0; // the ball's radius on the screen, in half LEDs
  const ssc = ((24 << 8) / (rah < 1 ? 1 : rah)) | 0; // plasma texture cells across the ball

  // a third of the LEDs are shaded a frame, on a slanted lattice that steps along; the rest keep the colour
  // they last got. Every LED is shaded on the first frame, while a flare, a hiss or the stroke is up,
  // and in a box round the ball, and wherever a spark or the arc is.
  const full = !st.fbv || st.sg < 1000 || st.hs > 0 || st.stk >= 0;
  st.fbv = true;
  const fb = st.fb;
  const ph = st.ph;
  const R = rah + 6;
  let zxa = (oxs - R + 64) >> 1, zxb = (oxs + R + 63) >> 1;
  zxa = zxa < 0 ? 0 : zxa;
  zxb = zxb > W - 1 ? W - 1 : zxb;

  const mdy = st.my;
  const bxo = (st.tms >> 11) & 63; // banks of mist drift across the wood, a cell every two seconds and a half
  const byo = (st.tms >> 13) & 63;
  for (let x = 0; x < W; x++) {
    const xs = XS[x];
    const dxv = xs - oxs;
    DXV[x] = dxv;
    HXC[x] = (kq * dxv * dxv) >> 10;
    const dxm = xs - st.mx;
    MXC[x] = MOONT[lidx(dxm * dxm)];
    BKX[x] = (x + bxo) & 63;
    const z = ZC[x];
    if (z < ZMAX) {
      const px = (xs * z) >> 7;
      const lx = Lx - px, lz = Lz - z;
      TND[x] = (NXC[x] * lx + NZC[x] * lz) >> 8;
      TCC[x] = lx * lx + lz * lz;
      const dd = z - Lz;
      let vis = 256;
      if (dd < -40) vis = 40;
      else if (dd < 40) vis = 40 + (((dd + 40) * 691) >> 8);
      TGV[x] = (gkE * vis) >> 8;
      TAT[x] = ATT[z >> 3];
      const nx = NXC[x];
      TRM[x] = nx > 0 ? ((((nx * nx) >> 8) * 100 >> 8) * TAT[x]) >> 8 : 0;
    } else {
      TND[x] = 0;
      TCC[x] = 0;
      TGV[x] = gkE;
      TAT[x] = airAt;
      TRM[x] = 0;
    }
  }

  for (let y = 0; y < H; y++) {
    const ys = YS[y];
    const zf = ZF[y];
    const dyv = ys - oys, dyv2 = ys - oys2;
    const hyr = (kq * dyv * dyv) >> 10;
    const dym = ys - mdy;
    const moonY = MOONT[lidx(dym * dym)];
    const raf = (((AMBY[y] * (256 + fl)) >> 8) * st.mf) >> 8;
    const fyr = fx + (y >> 2);
    const fnr = ((y * 2 + fy) & 63) << 6;
    const bkr = (((y >> 1) + byo) & 63) << 6;
    // the ground on this row
    let fgv = 0, fat = 0, frc = 0, flr = 0, d2s = 0;
    if (zf < ZMAX) {
      const dd = zf - Lz;
      let vis = 256;
      if (dd < -40) vis = 40;
      else if (dd < 40) vis = 40 + (((dd + 40) * 691) >> 8);
      fgv = (gkE * vis) >> 8;
      fat = ATT[zf >> 3];
      const lzf = Lz - zf;
      frc = hgt * hgt + lzf * lzf;
      flr = ((zf >> 2) & 63) << 6;
      const d = dyv2 >> 2;
      d2s = d * d;
    }
    const inBox = dyv >= -R && dyv <= R;
    let cc = (y * 2 + ph) % 3;
    for (let x = 0; x < W; x++, cc = cc === 2 ? 0 : cc + 1) {
      const i = y * W + x;
      if (!(full || cc === 0 || (inBox && x >= zxa && x <= zxb) || spk[i] || arc[i])) {
        const v = fb[i];
        display.setPixel(x, y, v & 255, (v >> 8) & 255, (v >> 16) & 255);
        continue;
      }
      const xs = XS[x];
      const zc = ZC[x];
      const dxv = DXV[x];
      const h2 = HXC[x] + hyr;
      const gl = GT[lidx(h2 + ah)];
      let z, gv, at;
      let sf = 0, ob = 0, rim = 0;
      if (zc < zf) {
        z = zc;
        if (zc < ZMAX) {
          // a trunk
          gv = TGV[x];
          at = TAT[x];
          rim = TRM[x];
          const nd = TND[x];
          if (nd > 0) {
            const py = (-ys * zc) >> 7;
            const ly = Ly - py;
            const ix = lidx(TCC[x] + ly * ly);
            let dif = (nd * R3[ix]) >> 10;
            if (dif > 4095) dif = 4095;
            dif = (dif * EXA[ix]) >> 16;
            const bk = BARK[((BXC[x] & 63) << 6) | ((py >> 1) & 63)];
            const alb = 90 + (TNC[x] >> 2) + (bk >> 1);
            sf = (((dif * ekf) >> 8) * alb) >> 8;
          }
        } else {
          gv = gkE;
          at = airAt;
        }
      } else if (zf < ZMAX) {
        // the ground
        z = zf;
        gv = fgv;
        at = fat;
        const px = (xs * zf) >> 7;
        const lx = Lx - px;
        const ix = lidx(lx * lx + frc);
        let dif = (hgt * R3[ix]) >> 10;
        if (dif > 4095) dif = 4095;
        dif = (dif * EXA[ix]) >> 16;
        const fl2 = FLN[((px >> 2) & 63) | flr];
        sf = (((dif * ek) >> 8) * (6 + (fl2 >> 3))) >> 8;
        // the ball's reflection in the wet ground, shivering
        const wob = ((FLN[((x * 5 + y * 3 + fx) & 63) | fnr] >> 5) - 4) << 1;
        const dxr = dxv + wob;
        const h22 = (kq * (dxr * dxr + d2s)) >> 10;
        ob += (GT[lidx(h22 + ah)] * g110) >> 16;
        if (h22 < a2) ob += ORBT[(h22 * ia2) >> 8] >> 3;
      } else {
        z = zf;
        gv = gkE;
        at = airAt;
      }
      const fn = FOGN[((x * 3 + fyr) & 63) | fnr];
      let hz = (gl * gv) >> 16;
      hz = (hz * (200 + (fn >> 2))) >> 8;
      // the sphere itself, with plasma turning inside it
      if (h2 < as && z - Lz > -12) {
        const f = (h2 * ias) >> 8; // 0 at the middle, 255 at the rim
        const a = (ang + (f << 1)) & 1023;
        const cs = SIN[(a + 256) & 1023], sn = SIN[a];
        const ru = (((dxv * cs - dyv * sn) >> 14) * ssc) >> 8;
        const rv = (((dxv * sn + dyv * cs) >> 14) * ssc) >> 8;
        const pl = FOGN[((ru + 32) & 63) | (((rv + 32) & 63) << 6)];
        ob += (ORBT[f] * (40 + pl)) >> 8;
      }
      ob += spk[i] * 3;
      let lum = ((sf * at) >> 8) + hz + ((ob * ao) >> 8);
      lum = lum < 0 ? 0 : lum > 1023 ? 1023 : lum;
      const bo = TM[lum];
      let r = LR[bo], g = LG[bo], b = LB[bo];
      // the moonlit haze, by depth
      let bf = 256 + ((FOGN[BKX[x] | bkr] - 128) * 3);
      bf = bf < 0 ? 0 : bf;
      const amb = (((((raf * (256 + ((MXC[x] * moonY) >> 8))) >> 8) * (256 - at)) >> 8) * bf) >> 8;
      r += ((amb * 20) >> 5) + (rim >> 2);
      g += ((amb * 38) >> 5) + ((rim * 5) >> 3);
      b += ((amb * 52) >> 5) + rim;
      const ar = arc[i];
      if (ar) {
        r += (ar * 200) >> 8;
        g += (ar * 225) >> 8;
        b += ar;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      fb[i] = r | (g << 8) | (b << 16);
      display.setPixel(x, y, r, g, b);
    }
  }
}
