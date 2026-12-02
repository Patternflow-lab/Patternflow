// ===== Patternflow pattern =====
// Title:   Coiling Morphospace
// Family:  shellcoiling
// Idea:    One pearly shell built as the real swept surface of Raup's coiling model, a circle carried round an axis while it grows by a whorl expansion rate, stands off the axis by an umbilical distance and slides along it at a translation rate, so a flat nautilus coil, an open ammonite, a trumpet or a tall turret spire are one knob turn apart; the shell keeps growing at its mouth, ribbed with growth increments, turning slowly in a deep green sea while its apex whorls shrink away.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the coiling model of shell form, a generating curve swept round an axis with whorl expansion rate W, umbilical distance D and translation rate T that spans the whole morphospace of coiled shells (David Raup, "Mathematical models of cephalopod shell coiling", 1961, and "Theoretical morphology of the coiled shell", Science, 1966), with the surface drawn as a z-buffer of shaded spheres along the coil and the growth increments, pearl and thin-film tints invented for the panel, from memory
// Round:   316
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Expansion=0..4, Umbilicus=-1..1, Spire=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the shell is cream and pale gold with brown flames, a rose and teal sheen at the rim and a dark rose mouth, in a deep sea-green.
// Knob 2: Expansion. 0 to 4, opening at 2. Raup's W, how many times wider the tube gets in one turn: 1.2 at 0, 3.4 at 2 (a nautilus) and 10 at 4. At 0 the whorls hide each other and the shell is a dome or, with Spire up, a needle of fifteen turns; at 4 a trumpet whose last turn is ten times its one before and the apex is a speck.
// Knob 3: Umbilicus. -1 to 1, opening at 0. Raup's D, the nearest edge of the tube over the farthest edge, from the axis. At -1 it is 0 and the tube is as fat as the coil is wide, the axis is shut and the whorls overlap into a smooth dome. At 0 the tube is a little more than half the width of its turn. At 1 it is 0.8 and the tube is a thin ring a quarter as wide as the turn, with the umbilicus open all the way down to the apex.
// Knob 4: Spire. 0 to 1, opening at 0.06. Raup's T, how fast the coil slides along its axis. At 0 the shell is flat, a planispiral seen face on. At 0.06 the whorls climb a little. At 0.5 a turn rises by one tube width, so the whorls just touch, and the shell stands up as a turret with the axis leaning away from you. At 1 the turns open into a spring. The view tilts with it so the shell always fills the panel.

const W = 64, H = 128;
const SS = 2;                 // supersampling, a side
const SW = W * SS, SH = H * SS, NS = SW * SH;
const { floor, ceil, abs, exp, log, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const MAXD = 2600;            // spheres along the coil, at most
const FILL = 60;              // LEDs the shell is fitted to, across
const FILLH = 123;            // and down
const CAP = 206;              // no channel goes above this

// ---- colours (RGB, rotated round the wheel by Hue) ------------------------------
const CREAM = [240, 214, 172];
const GOLD = [214, 170, 120];
const BROWN = [140, 84, 52];
const ROSE = [238, 160, 172];
const TEAL = [104, 200, 186];
const SPEC = [244, 236, 214];
const MOUTH0 = [52, 30, 38];
const MOUTH1 = [142, 98, 102];
// the sea: bright toward the surface, deep green below
const SEA_T = [30, 92, 92];
const SEA_M = [20, 70, 62];
const SEA_B = [26, 78, 64];

let rr = 0, rg = 0, rb = 0, m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

// ---- value noise along the growth direction -------------------------------------
const NT = 512;
const NZ = new Float32Array(NT + 1);
const RIBS = new Float32Array(NT);     // how strong each growth increment is
function vn(x) {
  const i = floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return NZ[i & (NT - 1)] * (1 - u) + NZ[(i + 1) & (NT - 1)] * u;
}

// ---- state ----------------------------------------------------------------------
const zb = new Float32Array(NS);
const idb = new Int16Array(NS);
const nxb = new Float32Array(NS);
const nyb = new Float32Array(NS);
const sbb = new Float32Array(NS);
const gx = new Float32Array(MAXD), gy = new Float32Array(MAXD), gz = new Float32Array(MAXD);
const gr = new Float32Array(MAXD), gth = new Float32Array(MAXD), gu = new Float32Array(MAXD);
const grx = new Float32Array(MAXD), gry = new Float32Array(MAXD), grz = new Float32Array(MAXD);
const gtx = new Float32Array(MAXD), gty = new Float32Array(MAXD), gtz = new Float32Array(MAXD);
const glt = new Float32Array(MAXD), ght = new Float32Array(MAXD);
const gcr = new Float32Array(MAXD), gcx = new Float32Array(MAXD);
const bgR = new Float32Array(W * H), bgG = new Float32Array(W * H), bgB = new Float32Array(W * H);

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  for (let i = 0; i <= NT; i++) NZ[i] = i < NT ? Math.random() : NZ[0];
  for (let i = 0; i < NT; i++) {
    const u = Math.random();
    RIBS[i] = u < 0.1 ? 1.7 : 0.8 + 0.3 * Math.random();
  }
  const st = {
    rt: 0, th: 60 + 30 * Math.random(), k, ks: k.slice(), hue: -999,
    ph: [], lipw: 4, dr: 0.3, pe: 4000 + 1000 * Math.random(), W: 3, D: 0.3, Te: 0.1, c: 0.5, a: 0.2, Lk: 1, kk: 0.2,
    lnS: log(20), cxu: 0, cyu: 0, nd: 0, nclip: 0, fit: false,
    bx: 0, by: 1, bz: 0, ax: 0, ay: 0, az: 0, e1: [1, 0, 0], e2: [0, 1, 0], aa: [0, 0, 1],
    lx: 0, ly: 0, lz: -1, hx: 0, hy: 0, hz: -1,
    t0: Math.random() * 100,
  };
  for (let i = 0; i < 16; i++) st.ph.push(TAU * Math.random());
  params.st = st;
  morph(st);
  st.dr = st.drT;
  st.idr = 1 / st.dr;
  buildDiscs(st);
  fitView(st, 1);
  buildDiscs(st);
  fitView(st, 1);
  return st;
}

// ---- Raup's three numbers, from the knobs, with a slow drift on each ----------------
function morph(st) {
  const t = st.rt + st.t0, p = st.ph, ks = st.ks;
  const lnW = log(1.18) + (ks[1] / 4) * log(8.5) + 0.2 * sin(TAU * t / 71 + p[0]) + 0.12 * sin(TAU * t / 137 + p[1]);
  const Wv = cl(exp(lnW), 1.12, 14);
  const Dk = 0.8 * Math.pow((ks[2] + 1) / 2, 1.5);
  const Dv = cl(Dk + 0.05 * sin(TAU * t / 97 + p[2]) + 0.03 * sin(TAU * t / 53 + p[3]), 0.02, 0.82);
  const Tk = 1.8 * Math.pow(ks[3], 0.85);
  const Tv = cl(Tk * (1 + 0.2 * sin(TAU * t / 113 + p[4])) + 0.05 * (0.5 + 0.5 * sin(TAU * t / 61 + p[5])), 0, 1.9);
  st.W = Wv; st.D = Dv; st.Te = Tv;
  const c = (1 - Dv) / (1 + Dv);
  st.c = c;
  st.kk = log(Wv) / TAU;
  // a: how high the centre stands above the apex plane, a turn's rise being Te tube widths
  st.a = min(9, Tv * 2 * c * Wv / (Wv - 1));
  st.Lk = sqrt(st.kk * st.kk * (1 + st.a * st.a) + 1);
  st.drT = cl(0.58 * c / st.Lk, 0.16, 0.36);
  // the view: the more spire, the more the axis stands up
  const be = (28 + 56 * exp(-st.a / 2.2)) * PI / 180 + 0.07 * sin(TAU * t / 83 + p[6]) + 0.04 * sin(TAU * t / 41 + p[7]);
  const ro = 0.1 * sin(TAU * t / 109 + p[8]) + 0.05 * sin(TAU * t / 47 + p[9]);
  const sb = sin(be), cb = cos(be), sr = sin(ro), cr = cos(ro);
  st.e1 = [cr, sr, 0];
  st.e2 = [-sb * sr, sb * cr, cb];
  st.aa = [-cb * sr, cb * cr, -sb];
  // the sun, wandering
  const az = -0.5 + 0.55 * sin(TAU * t / 151 + p[10]) + 0.3 * sin(TAU * t / 89 + p[11]);
  const el = 0.62 + 0.2 * sin(TAU * t / 127 + p[12]) + 0.1 * sin(TAU * t / 61 + p[13]);
  let lx = cos(el) * sin(az), ly = -sin(el), lz = -cos(el) * cos(az);
  const ln = sqrt(lx * lx + ly * ly + lz * lz);
  lx /= ln; ly /= ln; lz /= ln;
  st.lx = lx; st.ly = ly; st.lz = lz;
  let hx = lx, hy = ly, hz = lz - 1;
  const hn = sqrt(hx * hx + hy * hy + hz * hz);
  st.hx = hx / hn; st.hy = hy / hn; st.hz = hz / hn;
}

// ---- the spheres along the coil, in units of the mouth's distance from the axis ----
function buildDiscs(st) {
  const kk = st.kk, c = st.c, a = st.a, Lk = st.Lk;
  const e1 = st.e1, e2 = st.e2, A = st.aa;
  const S = exp(st.lnS);
  const phiEnd = st.th;
  let du = cl(0.17 * c / Lk, 0.014, 0.1);
  const umax = max(1.5, log(max(c * S, 1.01)) / kk);
  if (umax / du > MAXD * 0.55) du = umax / (MAXD * 0.55);
  let n = 0;
  let u = 0;
  const uc = 1.2 * c / Lk + 0.05;
  st.nclip = 0;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  while (u <= umax && n < MAXD) {
    const rho = exp(-kk * u);
    const phi = phiEnd - u;
    const cp = cos(phi), sp = sin(phi);
    const rxv = cp * e1[0] + sp * e2[0], ryv = cp * e1[1] + sp * e2[1], rzv = cp * e1[2] + sp * e2[2];
    const pxv = -sp * e1[0] + cp * e2[0], pyv = -sp * e1[1] + cp * e2[1], pzv = -sp * e1[2] + cp * e2[2];
    const x = rho * (rxv + a * A[0]), y = rho * (ryv + a * A[1]), z = rho * (rzv + a * A[2]);
    const r = c * rho;
    gx[n] = x; gy[n] = y; gz[n] = z; gr[n] = r;
    gth[n] = phiEnd - u; gu[n] = u;
    grx[n] = rxv; gry[n] = ryv; grz[n] = rzv;
    const il = 1 / Lk;
    const tx = (kk * rxv + pxv + kk * a * A[0]) * il, ty = (kk * ryv + pyv + kk * a * A[1]) * il, tz = (kk * rzv + pzv + kk * a * A[2]) * il;
    gtx[n] = tx; gty[n] = ty; gtz[n] = tz;
    glt[n] = tx * st.lx + ty * st.ly + tz * st.lz;
    ght[n] = tx * st.hx + ty * st.hy + tz * st.hz;
    if (x - r < x0) x0 = x - r;
    if (x + r > x1) x1 = x + r;
    if (y - r < y0) y0 = y - r;
    if (y + r > y1) y1 = y + r;
    if (u < uc) st.nclip = n + 1;
    const rs = r * S;
    u += du * (rs < 4.5 ? 2 : 1) * (rs < 2.2 ? 1.5 : 1);
    n++;
  }
  st.nd = n;
  st.bx0 = x0; st.bx1 = x1; st.by0 = y0; st.by1 = y1;
}

// ---- the camera: fill the panel across, ease toward it ----------------------------------
function fitView(st, a) {
  const w = st.bx1 - st.bx0, h = st.by1 - st.by0;
  const s = min(FILL / w, FILLH / h);
  const cx = 0.5 * (st.bx0 + st.bx1), cy = 0.5 * (st.by0 + st.by1);
  if (!st.fit) {
    st.lnS = log(s); st.cxu = cx; st.cyu = cy; st.fit = true;
    return;
  }
  st.lnS += (log(s) - st.lnS) * a;
  st.cxu += (cx - st.cxu) * a;
  st.cyu += (cy - st.cyu) * a;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  st.ks[0] = st.k[0];
  const ka = 1 - exp(-d / 0.28);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * ka;
  st.rt += d;
  const t = st.rt + st.t0;
  // growth at the mouth, in turns a second, drifting
  const g = 0.036 * (1 + 0.35 * sin(TAU * t / 67 + st.ph[14]) + 0.2 * sin(TAU * t / 109 + st.ph[15]));
  st.th += TAU * g * d;
  morph(st);
  if (!st.fit) st.dr = st.drT;
  st.dr += (st.drT - st.dr) * (1 - exp(-d / 6));
  st.pe += TAU * g * d / st.dr;
  buildDiscs(st);
  fitView(st, d > 0 ? 1 - exp(-d / 0.9) : 0);
  if (abs(st.ks[0] - st.hue) > 0.002) {
    setHue(st.ks[0]);
    st.hue = st.ks[0];
  }
}

// ---- the z-buffer ----------------------------------------------------------------------
function rasterize(st) {
  zb.fill(1e9);
  idb.fill(-1);
  const n = st.nd, nclip = st.nclip;
  const S2 = exp(st.lnS) * SS, cxu = st.cxu, cyu = st.cyu;
  const X0 = SW * 0.5 - cxu * S2, Y0 = SH * 0.5 - cyu * S2;
  // the plane of the mouth
  const ex = X0 + gx[0] * S2, ey = Y0 + gy[0] * S2, ez = gz[0] * S2;
  const tex = gtx[0], tey = gty[0], tez = gtz[0];
  for (let i = 0; i < n; i++) {
    const r = gr[i] * S2;
    const X = X0 + gx[i] * S2, Y = Y0 + gy[i] * S2, Z = gz[i] * S2;
    const clip = i < nclip;
    const e0 = clip ? (X - ex) * tex + (Y - ey) * tey + (Z - ez) * tez : 0;
    const ir = 1 / r, r2 = r * r;
    let j0 = ceil(Y - r - 0.5), j1 = floor(Y + r - 0.5);
    if (j0 < 0) j0 = 0;
    if (j1 > SH - 1) j1 = SH - 1;
    for (let j = j0; j <= j1; j++) {
      const dy = j + 0.5 - Y;
      const q0 = r2 - dy * dy;
      if (q0 <= 0) continue;
      const hw = sqrt(q0);
      let i0 = ceil(X - hw - 0.5), i1 = floor(X + hw - 0.5);
      if (i0 < 0) i0 = 0;
      if (i1 > SW - 1) i1 = SW - 1;
      let p = j * SW + i0;
      for (let ii = i0; ii <= i1; ii++, p++) {
        const dx = ii + 0.5 - X;
        const q = q0 - dx * dx;
        if (q <= 0) continue;
        const tt = Z - zb[p];
        if (tt > 0 && q <= tt * tt) continue;
        const h = sqrt(q);
        if (clip && e0 + dx * tex + dy * tey - h * tez > 0) continue;
        zb[p] = Z - h;
        idb[p] = i;
        nxb[p] = dx * ir;
        nyb[p] = dy * ir;
        sbb[p] = clip ? -(e0 + dx * tex + dy * tey - h * tez) : 1e9;
      }
    }
  }
  st.lipw = max(3, 0.17 * gr[0] * S2);
  // the mouth itself, when it faces us
  st.mouth = false;
  if (tez < -0.1) {
    st.mouth = true;
    const rap = 0.97 * gr[0] * S2;
    let j0 = max(0, ceil(ey - rap - 0.5)), j1 = min(SH - 1, floor(ey + rap - 0.5));
    let i0 = max(0, ceil(ex - rap - 0.5)), i1 = min(SW - 1, floor(ex + rap - 0.5));
    const ir = 1 / rap, r2 = rap * rap, itz = -1 / tez;
    for (let j = j0; j <= j1; j++) {
      const dy = j + 0.5 - ey;
      for (let ii = i0; ii <= i1; ii++) {
        const dx = ii + 0.5 - ex;
        const dz = (dx * tex + dy * tey) * itz;
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        const p = j * SW + ii;
        const z = ez + dz - 2;
        if (z < zb[p]) {
          zb[p] = z;
          idb[p] = -2;
          nxb[p] = dx * ir;
          nyb[p] = dy * ir;
        }
      }
    }
  }
}

// ---- shading -----------------------------------------------------------------------------
let sr = 0, sg = 0, sb2 = 0;
function shade(st, p, id, S, lx, ly, lz, hx, hy, hz, rt) {
  const nx = nxb[p], ny = nyb[p];
  if (id === -2) {
    // inside the mouth: dark rose, a pale lip round the edge
    const f2 = nx * nx + ny * ny;
    const f = sqrt(f2);
    const lip = sstep(0.82, 0.99, f);
    const gl = 0.5 + 0.5 * (nx * lx + ny * ly) / 1.0;
    const k = f2 * (0.55 + 0.45 * gl);
    sr = MOUTH0[0] + (MOUTH1[0] - MOUTH0[0]) * k + lip * 60;
    sg = MOUTH0[1] + (MOUTH1[1] - MOUTH0[1]) * k + lip * 44;
    sb2 = MOUTH0[2] + (MOUTH1[2] - MOUTH0[2]) * k + lip * 40;
    return;
  }
  const nz = -sqrt(max(0, 1 - nx * nx - ny * ny));
  const ndl0 = nx * lx + ny * ly + nz * lz;
  const ndh0 = nx * hx + ny * hy + nz * hz;
  const facing = -nz;
  const nR = nx * grx[id] + ny * gry[id] + nz * grz[id];
  const nT = nx * gtx[id] + ny * gty[id] + nz * gtz[id];
  const us = gu[id] - gcx[id] * nT;
  const ths = st.th - us;
  const q = st.pe - us * st.idr;
  const fq = q - floor(q);
  const e = abs(2 * fq - 1);
  const rs = RIBS[floor(q) & (NT - 1)];
  const cr = gcr[id] * rs;
  // growth increments: a bump with a groove between, lit from the side
  const slope = 0.06 * (1 - 2 * fq) * 4 * cr;
  const ndl = ndl0 - slope * glt[id];
  const ndh = ndh0 - slope * ght[id];
  const groove = e * e * e * cr;
  // tone along the shell, brown flames on the outer face
  const t1 = vn(q * 0.2 + 7.3);
  const t2 = vn(q * 0.6 + 31.1);
  const tg1 = 0.05 + 0.5 * t1 * t1;
  let ar = CREAM[0] + (GOLD[0] - CREAM[0]) * tg1;
  let ag = CREAM[1] + (GOLD[1] - CREAM[1]) * tg1;
  let ab = CREAM[2] + (GOLD[2] - CREAM[2]) * tg1;
  const fm = sstep(0.5, 0.8, t2) * sstep(-0.2, 0.45, nR) * 0.5;
  ar += (BROWN[0] - ar) * fm; ag += (BROWN[1] - ag) * fm; ab += (BROWN[2] - ab) * fm;
  // light
  let d = (ndl + 0.5) / 1.5;
  d = d < 0 ? 0 : d > 1 ? 1 : d;
  d = d * d * (3 - 2 * d);
  const fl = nx * 0.5 - ny * -0.5 + nz * -0.7;
  const fill = fl > 0 ? fl * 0.5 : 0;
  const amb = 0.34 + 0.1 * (0.5 - 0.5 * ny);
  const gm = 1 - 0.4 * groove;
  const dd = 0.52 * d * gm;
  const am = amb * gm;
  const sh = ndh > 0 ? ndh : 0;
  const s2 = sh * sh, s4 = s2 * s2, s8 = s4 * s4;
  const spec = 0.5 * s8 * s8 * s8 + 0.1 * s4 * s2;
  // thin film: rose to teal along the growth direction, strongest at the rim
  const rim = 1 - facing;
  const wi = cl(0.05 + 0.5 * rim * rim + 0.55 * spec + 0.1 * vn(q * 0.12 + 17.7), 0, 0.62);
  const xx = 0.5 + 0.5 * sin(0.37 * ths + 1.9 * rim + 0.04 * rt);
  const tr = ROSE[0] + (TEAL[0] - ROSE[0]) * xx, tg = ROSE[1] + (TEAL[1] - ROSE[1]) * xx, tb = ROSE[2] + (TEAL[2] - ROSE[2]) * xx;
  ar += (tr - ar) * wi; ag += (tg - ag) * wi; ab += (tb - ab) * wi;
  // the freshest shell at the mouth is paler and pinker
  const fn = sstep(0.0, 0.55, 0.55 - (gu[id] - gcx[id] * nT));
  ar += (ROSE[0] - ar) * fn * 0.3; ag += (CREAM[1] - ag) * fn * 0.25; ab += (CREAM[2] - ab) * fn * 0.2;
  // the growing lip: a pale rim where the shell stops
  const lipd = sbb[p];
  let lp = 0;
  if (lipd < st.lipw) {
    lp = 1 - sstep(0, st.lipw, lipd);
    ar += (252 - ar) * lp * 0.8; ag += (222 - ag) * lp * 0.8; ab += (204 - ab) * lp * 0.8;
  }
  // the groove goes toward brown
  const gb = groove * 0.4;
  ar += (BROWN[0] - ar) * gb; ag += (BROWN[1] - ag) * gb; ab += (BROWN[2] - ab) * gb;
  const sh0 = (1 - d) * fill * gm * 0.6;
  sr = ar * (0.98 * am + dd) + SPEC[0] * spec + 4 * sh0;
  sg = ag * (0.92 * am + dd * 0.96) + SPEC[1] * spec + 30 * sh0;
  sb2 = ab * (0.84 * am + dd * 0.88) + SPEC[2] * spec + 34 * sh0;
}

function makeSea(rt) {
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    let r, g, b;
    if (v < 0.5) {
      const t = v * 2;
      r = SEA_T[0] + (SEA_M[0] - SEA_T[0]) * t; g = SEA_T[1] + (SEA_M[1] - SEA_T[1]) * t; b = SEA_T[2] + (SEA_M[2] - SEA_T[2]) * t;
    } else {
      const t = (v - 0.5) * 2;
      r = SEA_M[0] + (SEA_B[0] - SEA_M[0]) * t; g = SEA_M[1] + (SEA_B[1] - SEA_M[1]) * t; b = SEA_M[2] + (SEA_B[2] - SEA_M[2]) * t;
    }
    for (let x = 0; x < W; x++) {
      const w1 = sin(0.22 * x + 0.05 * y + 0.62 * rt + 1.6 * sin(0.05 * y - 0.3 * rt));
      const w2 = sin(-0.15 * x + 0.09 * y + 0.47 * rt + 1.3 * sin(0.07 * x + 0.25 * rt));
      const w3 = sin(0.07 * x - 0.05 * y - 0.21 * rt);
      const cc = (0.5 + 0.5 * w1) * (0.5 + 0.5 * w2);
      const k = 1 + 0.34 * (cc - 0.25) + 0.08 * w3;
      const p = y * W + x;
      bgR[p] = r * k; bgG[p] = g * k; bgB[p] = b * k;
    }
  }
}

// ---- drawing -----------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const S = exp(st.lnS);
  st.idr = 1 / st.dr;
  // per sphere: how far a growth increment spreads on the panel, and how far along the coil a surface point sits
  const nd = st.nd;
  for (let i = 0; i < nd; i++) {
    const rho = gr[i] / st.c;
    const sp = st.dr * rho * st.Lk * S;
    gcr[i] = cl((sp - 2.6) / 3.5, 0, 1);
    gcx[i] = st.c / st.Lk;
  }
  rasterize(st);
  makeSea(st.rt);
  const { lx, ly, lz, hx, hy, hz } = st;
  const rt = st.rt;
  // a cheap cavity term from the depth: concave places, where one whorl meets another, go darker
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const bp = y * W + x;
      let ar = 0, ag = 0, ab = 0, cnt = 0;
      const sx = x * SS, sy = y * SS;
      for (let b = 0; b < SS; b++) {
        for (let a = 0; a < SS; a++) {
          const p = (sy + b) * SW + sx + a;
          const id = idb[p];
          if (id === -1) continue;
          shade(st, p, id, S, lx, ly, lz, hx, hy, hz, rt);
          let k = 1;
          if (id >= 0) {
            const z = zb[p];
            const xl = sx + a > 1 ? p - 2 : p, xr = sx + a < SW - 2 ? p + 2 : p;
            const yu = sy + b > 1 ? p - 2 * SW : p, yd = sy + b < SH - 2 ? p + 2 * SW : p;
            let lap = 0;
            let zn = zb[xl]; lap += zn > z + 6 ? 6 : zn - z;
            zn = zb[xr]; lap += zn > z + 6 ? 6 : zn - z;
            zn = zb[yu]; lap += zn > z + 6 ? 6 : zn - z;
            zn = zb[yd]; lap += zn > z + 6 ? 6 : zn - z;
            if (lap < 0) k = 1 + lap * 0.03 < 0.5 ? 0.5 : 1 + lap * 0.03;
          }
          ar += sr * k; ag += sg * k; ab += sb2 * k;
          cnt++;
        }
      }
      const inv = 1 / (SS * SS);
      const miss = SS * SS - cnt;
      let r = (ar + miss * bgR[bp]) * inv, g = (ag + miss * bgG[bp]) * inv, bl = (ab + miss * bgB[bp]) * inv;
      // hue rotation, brightness kept
      let R = m00 * r + m01 * g + m02 * bl, G = m10 * r + m11 * g + m12 * bl, B = m20 * r + m21 * g + m22 * bl;
      R = R < 0 ? 0 : R; G = G < 0 ? 0 : G; B = B < 0 ? 0 : B;
      const top = R > G ? (R > B ? R : B) : (G > B ? G : B);
      if (top > CAP) {
        const f = CAP / top;
        R *= f; G *= f; B *= f;
      }
      display.setPixel(x, y, R | 0, G | 0, B | 0);
    }
  }
}
