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
const FILL = 56;              // LEDs the shell is fitted to, across
const FILLH = 123;            // and down
const CAP = 206;
const DAPPLE = 0.35;
const SEA_AMP = 0.22 / 2.12;   // the light's wobble, about 21 per cent of the sea's level           // how much of the sea's moving light falls on the shell              // no channel goes above this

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
const SEA_T = [55, 108, 100];
const SEA_M = [44, 86, 76];
const SEA_B = [50, 95, 78];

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
const gcr = new Float32Array(MAXD), gcp = new Float32Array(MAXD), gsp = new Float32Array(MAXD);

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
    ph: [], lipw: 4, mt: 0, sm: 1, dr: 0.3, pe: 4000 + 1000 * Math.random(), W: 3, D: 0.3, Te: 0.1, c: 0.5, a: 0.2, Lk: 1, kk: 0.2,
    lnS: log(20), cxu: 0, cyu: 0, wph: [], mg: 0, oy: 0, ox: 0, br: 1, nd: 0, nclip: 0, fit: false,
    bx: 0, by: 1, bz: 0, ax: 0, ay: 0, az: 0, e1: [1, 0, 0], e2: [0, 1, 0], aa: [0, 0, 1],
    lx: 0, ly: 0, lz: -1, hx: 0, hy: 0, hz: -1,
    t0: Math.random() * 100,
  };
  for (let i = 0; i < 24; i++) st.ph.push(TAU * Math.random());
  for (let i = 0; i < NW; i++) st.wph.push(TAU * Math.random());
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
  const lnW = log(1.18) + (ks[1] / 4) * log(8.5) + 0.2 * sin(TAU * t / 138 + p[0]) + 0.12 * sin(TAU * t / 51.1 + p[1]);
  const Wv = cl(exp(lnW), 1.12, 14);
  const Dk = 0.8 * Math.pow((ks[2] + 1) / 2, 1.5);
  const Dv = cl(Dk + 0.1 * sin(TAU * t / 225.2 + p[2]), 0.02, 0.82);
  const Tk = 1.8 * Math.pow(ks[3], 0.85);
  const Tv = cl(Tk * (1 + 0.25 * sin(TAU * t / 182.7 + p[4])) + 0.05 * (0.5 + 0.5 * sin(TAU * t / 37.8 + p[5])), 0, 1.9);
  st.W = Wv; st.D = Dv; st.Te = Tv;
  const c = (1 - Dv) / (1 + Dv);
  st.c = c;
  st.kk = log(Wv) / TAU;
  // a: how high the centre stands above the apex plane, a turn's rise being Te tube widths
  st.a = min(9, Tv * 2 * c * Wv / (Wv - 1));
  st.Lk = sqrt(st.kk * st.kk * (1 + st.a * st.a) + 1);
  st.drT = cl(0.58 * c / st.Lk, 0.16, 0.36);
  // the view: the more spire, the more the axis stands up
  const be = (28 + 56 * exp(-st.a / 2.2)) * PI / 180 + 0.14 * sin(TAU * t / 83.2 + p[6]);
  const ro = 0.2 * sin(TAU * t / 287.7 + p[8]);
  const sb = sin(be), cb = cos(be), sr = sin(ro), cr = cos(ro);
  st.e1 = [cr, sr, 0];
  st.e2 = [-sb * sr, sb * cr, cb];
  st.aa = [-cb * sr, cb * cr, -sb];
  // the sun, wandering
  const az = -0.45 + 0.3 * sin(TAU * t / 323.9 + p[10]) + 0.2 * sin(TAU * t / 34.2 + p[11]);
  const el = 0.62 + 0.24 * sin(TAU * t / 117.9 + p[12]) + 0.12 * sin(TAU * t / 43.9 + p[13]);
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
  let du = cl(0.28 * c / Lk, 0.02, 0.14);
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
    gth[n] = phiEnd - u; gu[n] = u; gcp[n] = cp; gsp[n] = sp;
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
  const g = 0.036 * (1 + 0.35 * sin(TAU * t / 204.7 + st.ph[14]) + 0.2 * sin(TAU * t / 71.9 + st.ph[15]));
  st.th += TAU * g * d;
  morph(st);
  if (!st.fit) st.dr = st.drT;
  st.dr += (st.drT - st.dr) * (1 - exp(-d / 6));
  st.pe += TAU * g * d / st.dr;
  buildDiscs(st);
  fitView(st, d > 0 ? 1 - exp(-d / 0.9) : 0);
  // the shell floats up and down in the water as far as the panel has room
  const margin = max(0, 0.5 * (H - (st.by1 - st.by0) * exp(st.lnS)) - 3);
  st.mg += (margin - st.mg) * (d > 0 ? 1 - exp(-d / 1) : 1);
  // it bobs a little, as far as the panel has room
  st.oy = min(1, st.mg / 8) * (5 * sin(TAU * t / 9.3 + st.ph[16]) + 3 * sin(TAU * t / 14.7 + st.ph[17]));
  st.ox = 2 * sin(TAU * t / 11.1 + st.ph[18]) + 1.1 * sin(TAU * t / 7.3 + st.ph[19]);
  st.br = 1 + 0.04 * sin(TAU * t / 13.7 + st.ph[20]) + 0.02 * sin(TAU * t / 8.9 + st.ph[21]);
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
  const S2 = exp(st.lnS) * st.br * SS, cxu = st.cxu, cyu = st.cyu;
  const X0 = SW * 0.5 + st.ox * SS - cxu * S2, Y0 = SH * 0.5 - cyu * S2 + st.oy * SS;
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
const NSIN = 1024;
const SINT = new Float32Array(NSIN);
for (let i = 0; i < NSIN; i++) SINT[i] = 0.5 + 0.5 * sin(TAU * i / NSIN);
const SIN_K = NSIN / TAU;

let sr = 0, sg = 0, sb2 = 0;
// one sample: its colour, with the cavity darkening, into sr, sg, sb2
function shade(st, p, id, lx, ly, lz, hx, hy, hz) {
  const nx0 = nxb[p], ny0 = nyb[p];
  if (id === -2) {
    // inside the mouth: dark rose, a pale lip round the edge
    const f2 = nx0 * nx0 + ny0 * ny0;
    const f = sqrt(f2);
    const lip = sstep(0.82, 0.99, f);
    const gl = 0.5 + 0.5 * (nx0 * lx + ny0 * ly);
    const k = f2 * (0.55 + 0.45 * gl);
    sr = MOUTH0[0] + (MOUTH1[0] - MOUTH0[0]) * k + lip * 60;
    sg = MOUTH0[1] + (MOUTH1[1] - MOUTH0[1]) * k + lip * 44;
    sb2 = MOUTH0[2] + (MOUTH1[2] - MOUTH0[2]) * k + lip * 40;
    return;
  }
  // the sphere's normal, then the tube's: the part along the coil taken out, so the scallops of the spheres do not show
  const nz0 = -sqrt(max(0, 1 - nx0 * nx0 - ny0 * ny0));
  const tx = gtx[id], ty = gty[id], tz = gtz[id];
  const nT = nx0 * tx + ny0 * ty + nz0 * tz;
  let sq = 1 - nT * nT;
  if (sq < 0.04) sq = 0.04;
  const isq = st.sm / sqrt(sq);
  // (a tube that widens leans its normals back along the coil by m)
  const nx = (nx0 - nT * tx) * isq + st.mt * tx, ny = (ny0 - nT * ty) * isq + st.mt * ty;
  let nz = (nz0 - nT * tz) * isq + st.mt * tz;
  if (nz > 0) nz = 0;
  const ndl0 = nx * lx + ny * ly + nz * lz;
  const ndh0 = nx * hx + ny * hy + nz * hz;
  const facing = -nz;
  const nR = nx * grx[id] + ny * gry[id] + nz * grz[id];
  // where along the coil this point is: its azimuth round the axis, since a growth line lies in a plane through the axis
  const rj = gr[id];
  const qx = gx[id] + rj * nx0, qy = gy[id] + rj * ny0, qz = gz[id] + rj * nz0;
  const xs = qx * st.e1[0] + qy * st.e1[1] + qz * st.e1[2];
  const ys = qx * st.e2[0] + qy * st.e2[1] + qz * st.e2[2];
  const ca = gcp[id], sa = gsp[id];
  const ra = xs * ca + ys * sa, rb = ys * ca - xs * sa;
  let zt = rb / (ra > 1e-3 ? ra : 1e-3);
  if (zt > 6) zt = 6; else if (zt < -6) zt = -6;
  const az = zt > 1 ? 1.5708 - (1 / zt) / (1 + 0.28 / (zt * zt)) : zt < -1 ? -1.5708 - (1 / zt) / (1 + 0.28 / (zt * zt)) : zt / (1 + 0.28 * zt * zt);
  const us = gu[id] - az;
  const q = st.pe - us * st.idr;
  const fq = q - floor(q);
  const e = abs(2 * fq - 1);
  const rs = RIBS[floor(q) & (NT - 1)];
  const cr = gcr[id] * rs;
  // growth increments: a bump with a groove between, lit from the side
  const slope = 0.06 * (1 - 2 * fq) * 4 * cr;
  const ndl = ndl0 - slope * glt[id];
  const ndh = ndh0 - slope * ght[id];
  const groove = e * e * cr;
  // tone along the shell, brown flames on the outer face
  const t1 = vn(q * 0.2 + 7.3);
  const t2 = vn(q * 0.6 + 31.1);
  const tg1 = 0.08 + 0.5 * t1 * t1;
  let ar = CREAM[0] + (GOLD[0] - CREAM[0]) * tg1;
  let ag = CREAM[1] + (GOLD[1] - CREAM[1]) * tg1;
  let ab = CREAM[2] + (GOLD[2] - CREAM[2]) * tg1;
  const fm = sstep(0.5, 0.8, t2) * sstep(-0.2, 0.45, nR) * 0.5;
  ar += (BROWN[0] - ar) * fm; ag += (BROWN[1] - ag) * fm; ab += (BROWN[2] - ab) * fm;
  // light
  let d = (ndl + 0.5) / 1.5;
  d = d < 0 ? 0 : d > 1 ? 1 : d;
  d = d * d * (3 - 2 * d);
  const fl = nx * 0.5 + ny * 0.5 - nz * 0.7;
  const fill = fl > 0 ? fl * 0.5 : 0;
  const amb = 0.42 + 0.1 * (0.5 - 0.5 * ny);
  const gm = 1 - 0.36 * groove;
  const dd = 0.46 * d * gm;
  const am = amb * gm;
  const sh = ndh > 0 ? ndh : 0;
  const s2 = sh * sh, s4 = s2 * s2, s8 = s4 * s4;
  const spec = 0.5 * s8 * s8 * s8 + 0.1 * s4 * s2;
  // thin film: rose to teal along the growth direction, strongest at the rim
  const rim = 1 - facing;
  const wi = cl(0.06 + 0.5 * rim * rim + 0.55 * spec + 0.12 * vn(q * 0.12 + 17.7), 0, 0.62);
  const xx = SINT[floor((0.37 * (st.th - us) + 1.9 * rim + st.rt * 0.04) * SIN_K) & (NSIN - 1)];
  const tr = ROSE[0] + (TEAL[0] - ROSE[0]) * xx, tg = ROSE[1] + (TEAL[1] - ROSE[1]) * xx, tb = ROSE[2] + (TEAL[2] - ROSE[2]) * xx;
  ar += (tr - ar) * wi; ag += (tg - ag) * wi; ab += (tb - ab) * wi;
  // the freshest shell at the mouth is paler and pinker
  const fn = sstep(0.0, 0.55, 0.55 - us);
  ar += (ROSE[0] - ar) * fn * 0.3; ag += (CREAM[1] - ag) * fn * 0.25; ab += (CREAM[2] - ab) * fn * 0.2;
  // the growing lip: a pale rim where the shell stops
  const lipd = sbb[p];
  if (lipd < st.lipw) {
    const lp = 1 - sstep(0, st.lipw, lipd);
    ar += (252 - ar) * lp * 0.8; ag += (222 - ag) * lp * 0.8; ab += (204 - ab) * lp * 0.8;
  }
  // the groove goes toward brown
  const gb = groove * 0.4;
  ar += (BROWN[0] - ar) * gb; ag += (BROWN[1] - ag) * gb; ab += (BROWN[2] - ab) * gb;
  const sh0 = (1 - d) * fill * gm * 0.6;
  let r = ar * (0.98 * am + dd) + SPEC[0] * spec + 4 * sh0;
  let g = ag * (0.92 * am + dd * 0.96) + SPEC[1] * spec + 30 * sh0;
  let b = ab * (0.84 * am + dd * 0.88) + SPEC[2] * spec + 34 * sh0;
  // a cheap cavity term from the depth: where one whorl meets another, and under a whorl's edge, it goes darker
  const z = zb[p];
  const sx = p % SW, sy = (p - sx) / SW;
  const xl = sx > 1 ? p - 2 : p, xr = sx < SW - 2 ? p + 2 : p;
  const yu = sy > 1 ? p - 2 * SW : p, yd = sy < SH - 2 ? p + 2 * SW : p;
  let lap = 0;
  let zn = zb[xl]; lap += zn > z + 6 ? 6 : zn - z;
  zn = zb[xr]; lap += zn > z + 6 ? 6 : zn - z;
  zn = zb[yu]; lap += zn > z + 6 ? 6 : zn - z;
  zn = zb[yd]; lap += zn > z + 6 ? 6 : zn - z;
  if (lap < 0) {
    const k = 1 + lap * 0.03;
    const kk2 = k < 0.5 ? 0.5 : k;
    r *= kk2; g *= kk2; b *= kk2;
  }
  sr = r; sg = g; sb2 = b;
}

// ---- the sea: a deep green that is lighter toward the surface, with moving light ---------------
// the light is nine plane waves of 22 to 50 LEDs that cross at slight angles and drift at their own speeds
const NW = 9;
const WLEN = [44, 34, 27, 38, 22, 30, 50, 36, 24];
const WANG = [0.05, -0.35, 0.5, 0.3, -0.55, 0.15, -0.1, 0.55, -0.2];
const WOM = [0.6143, -0.8317, 0.9719, 0.4687, -1.0873, 0.7331, -0.3911, 0.8923, -0.6671];
const WPH = new Float32Array(NW);
const WKX = new Float32Array(NW);
const WCS = new Float32Array(NW * W), WCC = new Float32Array(NW * W);      // by column, this frame
const WRS = new Float32Array(NW * H), WRC = new Float32Array(NW * H);      // by row, fixed
for (let i = 0; i < NW; i++) {
  const k = TAU / WLEN[i];
  WKX[i] = k * cos(WANG[i]);
  const ky = k * sin(WANG[i]);
  for (let y = 0; y < H; y++) {
    WRS[i * H + y] = sin(ky * y);
    WRC[i * H + y] = cos(ky * y);
  }
}
let seaK = 1, seaTilt = 0, seaB = 1, seaR = 1;
const ROWR = new Float32Array(H), ROWG = new Float32Array(H), ROWB = new Float32Array(H);
function prepSea(rt, ph) {
  seaK = 1 + 0.14 * sin(TAU * rt / 64.2 + 1.3) + 0.09 * sin(TAU * rt / 23.3 + 4.1);
  seaTilt = 0.4 * sin(TAU * rt / 263.9 + 2.2);
  seaB = 1 + 0.12 * sin(TAU * rt / 187.3 + 0.7);
  seaR = 1 - 0.1 * sin(TAU * rt / 187.3 + 0.7);
  for (let i = 0; i < NW; i++) {
    const kx = WKX[i], a0 = WOM[i] * rt + ph[i];
    for (let x = 0; x < W; x++) {
      const a = kx * x + a0;
      WCS[i * W + x] = sin(a);
      WCC[i * W + x] = cos(a);
    }
  }
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    let t, A, B;
    if (v < 0.5) { t = v * 2; A = SEA_T; B = SEA_M; } else { t = (v - 0.5) * 2; A = SEA_M; B = SEA_B; }
    const lk = seaK * (1 + seaTilt * (0.5 - v));
    ROWR[y] = (A[0] + (B[0] - A[0]) * t) * lk * seaR; ROWG[y] = (A[1] + (B[1] - A[1]) * t) * lk; ROWB[y] = (A[2] + (B[2] - A[2]) * t) * lk * seaB;
  }
}
let bgr = 0, bgg = 0, bgb = 0, dapple = 1;
function seaAt(x, y) {
  let c = 0;
  for (let i = 0; i < NW; i++) c += WCS[i * W + x] * WRC[i * H + y] + WCC[i * W + x] * WRS[i * H + y];
  const k = 1 + SEA_AMP * c;
  bgr = ROWR[y] * k; bgg = ROWG[y] * k; bgb = ROWB[y] * k;
  dapple = 1 + SEA_AMP * c * DAPPLE;
}

// ---- drawing -----------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const S = exp(st.lnS) * st.br;
  st.idr = 1 / st.dr;
  st.mt = -st.kk * st.c / st.Lk;
  st.sm = sqrt(1 - st.mt * st.mt);
  // per sphere: how far a growth increment spreads on the panel, and how far along the coil a surface point sits
  const nd = st.nd;
  const spk = st.dr * st.Lk * S / st.c;
  for (let i = 0; i < nd; i++) {
    gcr[i] = cl((gr[i] * spk - 2.6) / 3.5, 0, 1);
  }
  rasterize(st);
  prepSea(st.rt, st.wph);
  const { lx, ly, lz, hx, hy, hz } = st;
  const rotated = abs(st.hue) > 0.002 && abs(st.hue - 1) > 0.002;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = x * SS, sy = y * SS;
      const p0 = sy * SW + sx, p1 = p0 + 1, p2 = p0 + SW, p3 = p2 + 1;
      const i0 = idb[p0], i1 = idb[p1], i2 = idb[p2], i3 = idb[p3];
      let r = 0, g = 0, bl = 0;
      if (i0 === -1 && i1 === -1 && i2 === -1 && i3 === -1) {
        seaAt(x, y);
        r = bgr; g = bgg; bl = bgb;
      } else {
        let cnt = 0;
        const z0 = zb[p0];
        let dz = zb[p1] - z0, dz2 = zb[p2] - z0, dz3 = zb[p3] - z0;
        if (dz < 0) dz = -dz; if (dz2 < 0) dz2 = -dz2; if (dz3 < 0) dz3 = -dz3;
        // four samples of one smooth patch of the tube: shade it once
        if (i0 >= 0 && i1 >= 0 && i2 >= 0 && i3 >= 0 && dz < 2.5 && dz2 < 2.5 && dz3 < 2.5 &&
            abs(i1 - i0) < 14 && abs(i2 - i0) < 14 && abs(i3 - i0) < 14) {
          shade(st, p0, i0, lx, ly, lz, hx, hy, hz);
          seaAt(x, y);
          r = sr * dapple; g = sg * dapple; bl = sb2 * dapple;
        } else {
          let ar = 0, ag = 0, ab = 0;
          seaAt(x, y);
          const dp = dapple;
          for (let b = 0; b < 4; b++) {
            const p = b === 0 ? p0 : b === 1 ? p1 : b === 2 ? p2 : p3;
            const id = idb[p];
            if (id === -1) continue;
            shade(st, p, id, lx, ly, lz, hx, hy, hz);
            ar += sr * dp; ag += sg * dp; ab += sb2 * dp;
            cnt++;
          }
          if (cnt < 4) {
            const miss = 4 - cnt;
            ar += miss * bgr; ag += miss * bgg; ab += miss * bgb;
          }
          r = ar * 0.25; g = ag * 0.25; bl = ab * 0.25;
        }
      }
      // hue rotation, brightness kept, and the saturation the colour had before it
      let R = m00 * r + m01 * g + m02 * bl, G = m10 * r + m11 * g + m12 * bl, B = m20 * r + m21 * g + m22 * bl;
      R = R < 0 ? 0 : R; G = G < 0 ? 0 : G; B = B < 0 ? 0 : B;
      if (rotated) {
        const mx0 = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
        const mn0 = r < g ? (r < bl ? r : bl) : (g < bl ? g : bl);
        const s0 = mx0 > 1 ? (mx0 - mn0) / mx0 : 0;
        const Y = 0.299 * R + 0.587 * G + 0.114 * B;
        const v = R > G ? (R > B ? R : B) : (G > B ? G : B);
        const m = R < G ? (R < B ? R : B) : (G < B ? G : B);
        const den = (v - m) - s0 * (v - Y);
        if (den > 1e-3 && v > 1) {
          let f = s0 * Y / den;
          if (f > 1.4) f = 1.4;
          R = Y + f * (R - Y); G = Y + f * (G - Y); B = Y + f * (B - Y);
          R = R < 0 ? 0 : R; G = G < 0 ? 0 : G; B = B < 0 ? 0 : B;
        }
      }
      const top = R > G ? (R > B ? R : B) : (G > B ? G : B);
      if (top > CAP) {
        const f = CAP / top;
        R *= f; G *= f; B *= f;
      }
      display.setPixel(x, y, R | 0, G | 0, B | 0);
    }
  }
}
