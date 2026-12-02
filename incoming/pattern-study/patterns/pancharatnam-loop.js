// ===== Patternflow pattern =====
// Title:   Pancharatnam Loop
// Family:  geometricphase
// Idea:    A pearl sphere coloured as the Poincare sphere of light, hue round the equator, one circular pole white and the other nearly black, turns about a wandering axis while two closed loops of 3 to 6 corners wander over it, swell toward a hemisphere and shrink to slivers, and the interference fringes above and below slide by minus half the solid angle of their loop.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the phase of light taken round a cycle of polarisation states (Shivaramakrishnan Pancharatnam, 1956, from memory), the Poincare sphere (Henri Poincare, 1892, from memory), the same phase as the area a slow cycle encloses on a parameter sphere (Michael Berry, 1984, from memory), the solid angle of a spherical triangle (Van Oosterom and Strackee, 1983, from memory), pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Loop=0..4, Corners=-1..1, Spin=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the polarisation colour map round the wheel, on the sphere and in both fringe bands. At 0 the equator runs coral, amber, lime, mint, sky, violet and rose. The ground and the loops keep their colours.
// Knob 2: Loop. 0 to 4, opening at 2. The largest angular radius a loop may reach: 19 degrees at 0 (a loop 11 LED across, about 0.4 sr, a shift of 0.2 rad), 58 at the opening (about 3 sr, 1.5 rad) and 86 at 4 (nearly a hemisphere, 2 pi sr, half a fringe).
// Knob 3: Corners. -1 to 1, opening at 0. How many corners a loop may carry: 3 at -1, 4.5 at the opening, 6 at 1. The corners beyond three fade in and out along their edge on their own and stand farther out than the others, so more corners also means more solid angle and a bigger fringe shift.
// Knob 4: Spin. -1 to 1, opening at 0.06. How fast the sphere turns and the bead runs round its loop: 0.08 rad/s of spin and 0.09 of arc at -1, 0.2 and 0.32 at the opening, 0.55 and 1.05 at 1. The axis wanders whatever the knob says; corners, sizes and fringes do not follow it.
//
// The sphere. 54 LED across in the middle of the panel, a band of fringes 37 LED tall above it and another below. A point of it is a state of polarisation: linear states on the equator with hue following the longitude (hue is twice the polarisation angle), one circular state at a white pole, the other at a pole nearly as dark as the ground. A wandering lamp gives soft shading, a small specular lobe and a pearl rim.
// The loops. A loop is a polygon of great-circle arcs: three corners that stay and up to three more that fade in along an edge, their radii random-walking about a size that swells and relaxes between slivers and near-hemispheres. The corners sit round a centre that wanders over the front of the sphere, azimuths ascending, so the polygon is star-shaped about it and never crosses itself. A point is inside when it lies on the centre's side of the great circle of the edge in its sector, the winding test for this shape; no corner is more than 87 degrees from the centre, so the inside is the smaller side. Arcs are lines 2.6 LED across in a dark casing, brightest at a bead that runs round with a comet behind it. The loops stay in screen space and the colour map turns under them. A loop shrunk to nothing moves unseen and returns with a new orientation; the two start running opposite ways, and the bigger holds the other back so they never cut the sphere into cells.
// The phase. The solid angle of a loop is the sum of the triangles from its centre, tan(omega/2) = a.(b x c) / (1 + a.b + b.c + c.a). Its band is a reference and a transported Gaussian beam laid over each other with a curved, wobbling phase between them, shifted by minus the orientation times half the solid angle plus a dynamic phase that creeps at 0.06 to 0.4 rad/s. Fringes run 10 to 16 LED a period in the colour of the state the bead is passing through; the upper band is the gold loop's, the lower the coral one's.
// The ground. Warm charcoal to ink brown with haze lobes, a halo lit by the sphere and a dark moat round it. Seventy slow waves of 16 to 120 s move the lamp, axis, haze, beams and fringe tilt, and every corner and loop size is a random walk, so the scene does not come back.

const W = 64, H = 128, CX = 32, CY = 64, R = 27;
const { floor, exp, sin, cos, sqrt, PI, min, max, pow, atan2, abs, acos, tanh } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;
const rnd = (a, b) => a + (b - a) * Math.random();
const ou = (x, mean, tau, std, dt) => x + (mean - x) * (dt / tau) + std * sqrt(2 / tau) * sqrt(dt) * gauss();
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lin = (a, ka, b, kb) => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
const nrm = (a) => { const l = sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// soft spectral hues round the wheel, all of about the same lightness
const ANCH = [[1, 0.5, 0.44], [1, 0.78, 0.36], [0.86, 0.96, 0.52], [0.46, 0.93, 0.74], [0.42, 0.76, 1], [0.66, 0.56, 1], [1, 0.52, 0.82]];
const NP = 512;
const PAL = new Float32Array(NP * 3);
for (let i = 0; i < NP; i++) {
  const x = (i / NP) * ANCH.length, a = floor(x), f = x - a, s = f * f * (3 - 2 * f);
  const p = ANCH[a % 7], q = ANCH[(a + 1) % 7];
  for (let k = 0; k < 3; k++) PAL[i * 3 + k] = p[k] + (q[k] - p[k]) * s;
}
const pal = (h, o) => {
  const i = ((((h - floor(h)) * NP) | 0)) % NP;
  o[0] = PAL[i * 3]; o[1] = PAL[i * 3 + 1]; o[2] = PAL[i * 3 + 2];
};

// slow waves: 0-5 axis and lamp, 6-37 fringe bands, 38-67 haze lobes, 68-75 tints
const NW = 80, WB = 6, WBN = 16, WH = 38, WT = 68, NLOBE = 10;
const LOBE_COL = [[0.46, 0.2, 0.09], [0.34, 0.22, 0.11], [0.42, 0.16, 0.14], [0.44, 0.3, 0.11], [0.3, 0.14, 0.16]];
const GOLD = [1, 0.82, 0.42], GOLD_L = [1, 0.95, 0.78], CORAL = [1, 0.44, 0.38], CORAL_L = [1, 0.6, 0.5];

function knobSet(kv) {
  const f = (i, d) => (isFinite(kv[i]) ? kv[i] : d);
  return {
    hue: cl(f(0, 0), 0, 1),
    rhoHi: 0.33 + 1.18 * pow(cl(f(1, 2), 0, 4) / 4, 0.8),
    corners: 4.5 + 1.5 * cl(f(2, 0), -1, 1),
    speed: exp(1.25 * cl(f(3, 0.06), -1, 1)),
  };
}

function newLoop(k) {
  const c = nrm(k ? [0.45, 0.4, 0.8] : [-0.5, -0.38, 0.8]);
  const r3 = (a, b) => [rnd(a, b), rnd(a, b), rnd(a, b)];
  const lp = {
    c, cv: [0, 0, 0], e1: nrm([-c[1], c[0], 0]), e2: [0, 1, 0], az: rnd(0, TAU), azr: 0,
    xw: [gauss() * 0.5, gauss() * 0.5, gauss() * 0.5], xt: r3(20, 70), fr: [], ft: [], ef: r3(0.35, 0.65), et: r3(15, 50),
    gate: [1, 1, 1], gnext: r3(2, 20), p: [0, 0, 0],
    u: k ? 0.36 : 0.62, uv: 0, tgt: k ? 0.5 : 0.7, tnext: rnd(6, 16), dead: false, respawn: 0, uw: rnd(0.22, 0.38),
    orient: k ? -1 : 1, bead: rnd(0, 20), res: [0, 0, 0, 0, 0, 0],
    nv: 0, V: [], N: [], U2: [], len: [], cum: [], rel: [], L: 1, omega: 0, alpha: 0, cosB: 1, beta0: 0, bpos: [0, 0, 1],
  };
  for (let i = 0; i < 6; i++) { lp.fr.push(rnd(0.6, 1)); lp.ft.push(rnd(12, 55)); }
  return lp;
}

// a new place, orientation and corners for a loop of no size
function relocate(lp) {
  const z = rnd(0.35, 1), r = sqrt(1 - z * z), a = rnd(0, TAU);
  lp.c = [r * cos(a), r * sin(a), z];
  lp.cv = [0, 0, 0];
  lp.e1 = nrm([-lp.c[1], lp.c[0], 0]);
  lp.az = rnd(0, TAU);
  lp.orient = Math.random() < 0.5 ? 1 : -1;
  for (let i = 0; i < 3; i++) { lp.gate[i] = Math.random() < 0.7 ? 1 : 0; lp.xw[i] = gauss() * 0.6; }
  lp.bead = rnd(0, 20);
}

function loopStep(lp, other, st, d, kn) {
  const t = st.t;
  let c = lp.c, cv = lp.cv;
  if (d > 0) {
    // the centre wanders, keeps off the other loop's and drifts toward the front
    const sg = 0.04 * sqrt(d), oc = other.c, dc = dot(c, oc);
    cv = lin(cv, 1 - d / 7, [gauss() * sg, gauss() * sg, gauss() * sg], 1);
    cv = lin(cv, 1, lin(c, 1, oc, -dc), 1.5 * sm(0.55, 0.9, dc) * d);
    cv = lin(cv, 1, nrm([-c[2] * c[0], -c[2] * c[1], 1 - c[2] * c[2]]), 0.5 * sm(0.62, 0.25, c[2]) * d);
    c = nrm(lin(c, 1, cv, d));
    lp.c = c;
    lp.cv = cv = lin(cv, 1, c, -dot(cv, c));
  }
  // the azimuth origin rides along with the centre
  lp.e1 = nrm(lin(lp.e1, 1, c, -dot(lp.e1, c)));
  const e1 = lp.e1, e2 = cross(c, e1);
  lp.e2 = e2;
  if (!lp.init) { lp.init = 1; for (let i = 0; i < 3; i++) lp.p[i] = sm(0, 0.6, kn.corners - 3 - i) * lp.gate[i]; }
  if (d > 0) {
    lp.azr = ou(lp.azr, 0, 25, 0.08, d);
    lp.az += lp.azr * d;
    if (lp.dead) {
      lp.u = 0; lp.uv = 0;
      if (t >= lp.respawn) {
        relocate(lp);
        lp.dead = false; lp.tgt = rnd(0.45, 1); lp.tnext = t + rnd(8, 24); lp.uw = rnd(0.22, 0.38);
      }
    } else {
      if (t >= lp.tnext) {
        const r = Math.random();
        lp.tgt = r < 0.2 ? 0 : r < 0.42 ? rnd(0.06, 0.28) : r < 0.75 ? rnd(0.32, 0.68) : rnd(0.78, 1);
        lp.tnext = t + rnd(9, 30); lp.uw = rnd(0.22, 0.4);
      }
      lp.uv += ((lp.tgt - lp.u) * lp.uw * lp.uw - 2 * lp.uw * lp.uv) * d;
      lp.u = cl(lp.u + lp.uv * d, 0, 1);
      if (lp.tgt === 0 && lp.u < 0.012) { lp.dead = true; lp.respawn = t + rnd(1.5, 5); }
    }
    for (let i = 0; i < 3; i++) {
      lp.xw[i] = ou(lp.xw[i], 0, lp.xt[i], 0.6, d);
      lp.ef[i] = cl(ou(lp.ef[i], 0.5, lp.et[i], 0.14, d), 0.3, 0.7);
      lp.gnext[i] -= d;
      if (lp.gnext[i] <= 0) { lp.gate[i] = Math.random() < 0.62 ? 1 : 0; lp.gnext[i] = rnd(6, 24); }
      lp.p[i] += (sm(0, 0.6, kn.corners - 3 - i) * lp.gate[i] - lp.p[i]) * (1 - exp(-d / 1.9));
    }
    for (let i = 0; i < 6; i++) lp.fr[i] = cl(ou(lp.fr[i], 0.82, lp.ft[i], 0.2, d), 0.2, 1.12);
  }
  // size, held back while the other loop is big
  const ucap = 0.3 + 0.7 * (1 - other.u);
  const u = lp.u > 0.001 ? 1 / pow(pow(lp.u, -6) + pow(ucap, -6), 1 / 6) : lp.u;
  const rhoC = 0.07 + (kn.rhoHi - 0.07) * pow(u, 1.05);
  lp.alpha = sm(0.012, 0.08, lp.u);
  // base corners at random gaps of at most 2.95 rad, so the polygon stays star-shaped
  const wg = lp.xw.map((x) => exp(0.9 * tanh(x))), sw = wg[0] + wg[1] + wg[2];
  const G = wg.map((w) => TAU * w / sw);
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < 3; i++) {
      if (G[i] > 2.95) {
        const ex = G[i] - 2.95, o1 = (i + 1) % 3, o2 = (i + 2) % 3, so = G[o1] + G[o2];
        G[i] = 2.95; G[o1] += ex * G[o1] / so; G[o2] += ex * G[o2] / so;
      }
    }
  }
  const al = [lp.az, lp.az + G[0], lp.az + G[0] + G[1]];
  const pos = (a, r) => lin(c, cos(r), lin(e1, cos(a) * sin(r), e2, sin(a) * sin(r)), 1);
  const base = al.map((a, j) => pos(a, min(1.5, rhoC * lp.fr[j])));
  const V = [], PR = [];
  let rmax = 0;
  for (let j = 0; j < 3; j++) {
    V.push(base[j]); PR.push(1);
    rmax = max(rmax, min(1.5, rhoC * lp.fr[j]));
    const p = lp.p[j];
    if (p > 0.01) {
      // an extra corner slides out of the arc between its neighbours
      const re = min(1.5, rhoC * (1 + 0.6 * lp.fr[3 + j]));
      const m = nrm(lin(base[j], 1, base[(j + 1) % 3], 1));
      V.push(nrm(lin(m, 1 - p, pos(al[j] + lp.ef[j] * G[j], re), p))); PR.push(p);
      rmax = max(rmax, re * p);
    }
  }
  const nv = V.length;
  lp.nv = nv; lp.V = V; lp.PR = PR;
  lp.cosB = cos(min(3, rmax + 0.22));
  // edge lengths and planes, the solid angle as triangles from the centre
  let L = 0, om = 0;
  for (let i = 0; i < nv; i++) {
    const a = V[i], b = V[(i + 1) % nv], cr = cross(a, b), cn = sqrt(dot(cr, cr)), dab = dot(a, b);
    lp.len[i] = acos(cl(dab, -1, 1)); lp.cum[i] = L; L += lp.len[i];
    lp.N[i] = cn > 1e-7 ? [cr[0] / cn, cr[1] / cn, cr[2] / cn] : c;
    lp.U2[i] = cross(lp.N[i], a);
    om += 2 * atan2(dot(c, cr), 1 + dot(c, a) + dab + dot(b, c));
  }
  lp.L = max(L, 1e-4); lp.omega = om;
  const az0 = (v) => atan2(dot(v, e2), dot(v, e1));
  lp.beta0 = az0(V[0]);
  for (let i = 0; i < nv; i++) { const r = az0(V[i]) - lp.beta0; lp.rel[i] = r - TAU * floor(r / TAU); }
  // the bead
  if (d > 0) { lp.bead += 0.3 * kn.speed * sqrt(lp.L / 2) * d; lp.bead -= lp.L * floor(lp.bead / lp.L); }
  let i = 0;
  while (i < nv - 1 && lp.bead > lp.cum[i] + lp.len[i]) i++;
  const f = cl((lp.bead - lp.cum[i]) / max(lp.len[i], 1e-6), 0, 1), ln = lp.len[i], a = V[i], b = V[(i + 1) % nv];
  lp.bpos = ln > 1e-4 ? nrm(lin(a, sin((1 - f) * ln), b, sin(f * ln))) : nrm(lin(a, 1 - f, b, f));
}

function initState() {
  const st = {
    t: 0, ph: new Float64Array(NW), om: new Float64Array(NW),
    dyn: [rnd(0, TAU), rnd(0, TAU)], dsg: [Math.random() < 0.5 ? 1 : -1, Math.random() < 0.5 ? 1 : -1],
    loops: [newLoop(0), newLoop(1)], buf: new Float32Array(W * H * 3), hz: new Float32Array(33 * 65 * 3),
    lamp: [-0.4, -0.5, 0.77], hueBase: 0.1, omega: 0.15, bst: [[0, 0, 1], [0, 0, 1]], fb: [{}, {}],
  };
  for (let i = 0; i < NW; i++) { st.om[i] = TAU / (16 * pow(120 / 16, Math.random())); st.ph[i] = rnd(0, TAU); }
  for (let b = 0; b < 2; b++) st.om[WB + b * WBN + 7] = TAU / rnd(14, 30);
  // the colour map's three axes as view vectors, in a random start
  const c0 = nrm([gauss(), gauss(), gauss()]), r = nrm([gauss(), gauss(), gauss()]);
  const c1 = nrm(lin(r, 1, c0, -dot(r, c0)));
  st.M = [c0, c1, cross(c0, c1)];
  return st;
}

// turn the colour map about the wandering axis
function rotateMap(st, d) {
  const bt = 1.25 + 0.95 * sin(st.ph[0]), gm = st.ph[1];
  const k = [sin(bt) * cos(gm), sin(bt) * sin(gm), cos(bt)];
  const th = st.omega * d, ct = cos(th), sn = sin(th);
  const M = st.M.map((v) => lin(lin(v, ct, cross(k, v), sn), 1, k, dot(k, v) * (1 - ct)));
  const c1 = nrm(lin(M[1], 1, M[0], -dot(M[1], M[0])));
  st.M = [nrm(M[0]), c1, cross(nrm(M[0]), c1)];
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState());
  const kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  for (let i = 0; i < NW; i++) st.ph[i] += st.om[i] * d + 0.14 * sqrt(d) * gauss();
  const sn = (i) => sin(st.ph[i]);
  st.omega = 0.15 * kn.speed * (0.8 + 0.2 * sn(2)) + 0.035;
  rotateMap(st, d);
  st.lamp = nrm([-0.42 + 0.26 * sn(3), -0.5 + 0.26 * sn(4), 0.78 + 0.12 * sn(5)]);
  st.hueBase = 0.1 + kn.hue + 0.035 * sn(WT);
  for (let k = 0; k < 2; k++) loopStep(st.loops[k], st.loops[1 - k], st, d, kn);
  // phase and colour of each band
  for (let b = 0; b < 2; b++) {
    const lp = st.loops[b], f = st.fb[b], w0 = WB + b * WBN, q = lp.bpos, bs = st.bst[b], a = d > 0 ? 1 - exp(-d / 1.6) : 1;
    // the bead's state in the map's frame, smoothed
    for (let j = 0; j < 3; j++) bs[j] += (dot(st.M[j], q) - bs[j]) * a;
    st.dyn[b] += st.dsg[b] * (0.06 + 0.17 * (1 + sn(w0 + 7)) + 0.04 * sn(w0 + 5)) * d + 0.22 * sqrt(d) * gauss();
    f.phase = -lp.orient * lp.omega * 0.5 + st.dyn[b];
    const kk = TAU / (13 + 2.5 * sn(w0)), th = 0.8 * sn(w0 + 1) + (b ? 0.3 : -0.3);
    f.kx = kk * cos(th); f.ky = kk * sin(th);
    f.q = sn(w0 + 2);
    f.qx = CX + 14 * sn(w0 + 3); f.qy = (b ? 100 : 28) + 8 * sn(w0 + 4);
    f.xr = CX + 20 * sn(w0 + 8); f.yr = (b ? 104 : 24) + 10 * sn(w0 + 9);
    f.sxr = 23 + 8 * sn(w0 + 10); f.syr = 18 + 6 * sn(w0 + 11);
    f.xt = CX + 20 * sn(w0 + 12); f.yt = (b ? 108 : 20) + 10 * sn(w0 + 13);
    f.sxt = 20 + 7 * sn(w0 + 14); f.syt = 16 + 5 * sn(w0 + 15);
    f.gain = 0.82 + 0.28 * sn(WT + 4 + b);
    f.w1 = st.ph[w0 + 6]; f.w2 = st.ph[w0 + 4] * 0.5 + st.ph[w0 + 2];
  }
  buildHaze(st);
}

// ground and haze on a half-resolution grid
function buildHaze(st) {
  const hz = st.hz, ph = st.ph, lob = [];
  for (let i = 0; i < NLOBE; i++) {
    const w = WH + i * 3, rx = 15 + 10 * (0.5 + 0.5 * sin(ph[w + 2] * 0.5)), ry = 18 + 14 * (0.5 + 0.5 * sin(ph[w + 1] * 0.4 + 2));
    lob.push([32 + 30 * sin(ph[w]) + 8 * sin(ph[w + 2] * 0.7), 64 + 60 * sin(ph[w + 1]) + 10 * sin(ph[w] * 0.6 + 1),
      1 / (2 * rx * rx), 1 / (2 * ry * ry), 0.3 + 0.7 * (0.5 + 0.5 * sin(ph[w + 2]))]);
  }
  const gt = 0.5 + 0.5 * sin(ph[WT + 1]), gv = 0.5 + 0.5 * sin(ph[WT + 2]);
  for (let j = 0; j <= 64; j++) {
    for (let i = 0; i <= 32; i++) {
      let r = 0.125 * (0.92 + 0.16 * gt), g = 0.092 * (0.92 + 0.12 * gv), b = 0.074 * (0.94 + 0.1 * gt);
      for (let k = 0; k < NLOBE; k++) {
        const L = lob[k], dx = i * 2 - L[0], dy = j * 2 - L[1], e = exp(-(dx * dx * L[2] + dy * dy * L[3])) * L[4] * 0.5;
        if (e > 0.0015) { const c = LOBE_COL[k % 5]; r += c[0] * e; g += c[1] * e; b += c[2] * e; }
      }
      const o = (j * 33 + i) * 3;
      hz[o] = r; hz[o + 1] = g; hz[o + 2] = b;
    }
  }
}

const P = [0, 0, 0];
const dgrad = (n, Zg) => sqrt(((n[0] - n[2] * P[0] / Zg) / R) ** 2 + ((n[1] - n[2] * P[1] / Zg) / R) ** 2) + 1e-6;

// one loop at the sphere point P: res = inside, line, glow, inner glow, comet, casing
function loopAt(lp, x, y) {
  const o = lp.res, nv = lp.nv, V = lp.V, N = lp.N;
  o[0] = o[1] = o[2] = o[3] = o[4] = o[5] = 0;
  if (lp.alpha <= 0 || dot(P, lp.c) < lp.cosB) return;
  const Zg = max(P[2], 0.15);
  // the sector this point falls in, by azimuth about the centre
  let beta = atan2(dot(P, lp.e2), dot(P, lp.e1)) - lp.beta0;
  beta -= TAU * floor(beta / TAU);
  let s = 0;
  while (s < nv - 1 && lp.rel[s + 1] <= beta) s++;
  // winding test: the centre's side of that edge's great circle
  const ds = dot(N[s], P) / dgrad(N[s], Zg);
  o[0] = sm(-1.1, 1.1, ds);
  if (o[0] > 0.01) o[3] = exp(-max(0, ds) / 5.5);
  let best = 0, glow = 0, tail = 0, dmin = 99;
  for (let i = 0; i < nv; i++) {
    const f = dot(N[i], P);
    if (f > 0.24 || f < -0.24) continue;
    let dd = abs(f) / dgrad(N[i], Zg);
    const len = lp.len[i], t = atan2(dot(P, lp.U2[i]), dot(P, V[i]));
    let tt = t;
    if (t < 0 || t > len) {
      if (t < -1.5 || t > len + 1.5) continue;
      const v = V[t < 0 ? i : (i + 1) % nv];
      dd = sqrt((CX + R * v[0] - x) ** 2 + (CY + R * v[1] - y) ** 2);
      tt = t < 0 ? 0 : len;
    }
    let behind = lp.bead - (lp.cum[i] + tt);
    behind -= lp.L * floor(behind / lp.L);
    const cm = exp(-behind / 0.62), v = (1 - sm(0.8, 1.6, dd)) * (0.48 + 0.52 * cm);
    dmin = min(dmin, dd);
    if (v > best) { best = v; tail = cm; }
    glow = max(glow, exp(-dd * dd / 7) * (0.5 + 0.5 * cm));
  }
  o[1] = best; o[2] = glow; o[4] = tail; o[5] = sm(4.2, 1.3, dmin);
}

// colour of the state (S1, S2, S3): hue by longitude, pearl white up, ink brown down
function polarCol(m1, m2, m3, hb, o) {
  pal(atan2(m2, m1) / TAU + hb, o);
  if (m3 > 0) {
    const w = pow(m3, 2.4) * 0.95;
    o[0] += (1 - o[0]) * w; o[1] += (0.965 - o[1]) * w; o[2] += (0.9 - o[2]) * w;
  } else {
    const a = -m3, dk = 1 - 0.86 * pow(a, 2.8), lo = 0.1 * (1 - dk);
    o[0] = o[0] * dk + lo * 1.05; o[1] = o[1] * dk + lo * 0.75; o[2] = o[2] * dk + lo * 0.7;
    const gs = 1 - 0.35 * pow(a, 3), mn = (o[0] + o[1] + o[2]) / 3;
    for (let k = 0; k < 3; k++) o[k] = mn + (o[k] - mn) * gs;
  }
}

// the beam's colour: the same map, a little paler so the fringes keep their light
function fringeCol(bs, hb, o) {
  const l = sqrt(dot(bs, bs)) || 1, m3 = bs[2] / l;
  pal(atan2(bs[1], bs[0]) / TAU + hb, o);
  const w = (m3 > 0 ? pow(m3, 2.2) * 0.7 : 0) * 0.75 + 0.1, v = 0.74 + 0.26 * (0.5 + 0.5 * m3), pw = [1, 0.96, 0.9];
  for (let k = 0; k < 3; k++) o[k] = (o[k] + (pw[k] - o[k]) * w) * v;
}

const SC = [0, 0, 0], BG = [0, 0, 0], FC = [[0, 0, 0], [0, 0, 0]];

function paint(st) {
  const b = st.buf, M = st.M, hz = st.hz, lamp = st.lamp, hb = st.hueBase, fb = st.fb, ph = st.ph;
  fringeCol(st.bst[0], hb, FC[0]); fringeCol(st.bst[1], hb, FC[1]);
  // halo lit by the sphere: pearl pulled toward a wandering tint
  const hc = [0, 0, 0];
  pal(0.3 * sin(ph[WT + 3]) + hb + 0.2, hc);
  const halo = [0.62 * 0.8 + 0.34 * hc[0], 0.55 * 0.8 + 0.34 * hc[1], 0.46 * 0.8 + 0.34 * hc[2]];
  const haloAmp = 0.8 + 0.35 * sin(ph[WT + 6]), amb = 0.5 + 0.09 * sin(ph[WT + 7]);
  const hv = nrm([lamp[0], lamp[1], lamp[2] + 1]);
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5, wA = 1 - sm(46, 82, yc), hj = yc / 2, j0 = hj | 0, jf = hj - j0;
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5, dxs = xc - CX, dys = yc - CY, rr = sqrt(dxs * dxs + dys * dys);
      const hi = xc / 2, i0 = hi | 0, ifr = hi - i0, o00 = (j0 * 33 + i0) * 3, o01 = o00 + 99;
      for (let k = 0; k < 3; k++) {
        BG[k] = 255 * ((hz[o00 + k] * (1 - ifr) + hz[o00 + 3 + k] * ifr) * (1 - jf) + (hz[o01 + k] * (1 - ifr) + hz[o01 + 3 + k] * ifr) * jf);
      }
      if (rr > R - 2) {
        const hh = (exp(-max(0, rr - R) / 9) * 0.2 + exp(-max(0, rr - R) / 26) * 0.07) * haloAmp;
        const moat = 1 - 0.68 * exp(-max(0, rr - R) / 3.4);
        for (let k = 0; k < 3; k++) BG[k] += halo[k] * hh * 255;
        for (let bi = 0; bi < 2; bi++) {
          const wb = bi ? 1 - wA : wA;
          if (wb <= 0.002) continue;
          const f = fb[bi];
          // two beams of amplitudes ar, at: intensity ar^2 + at^2 + 2 ar at cos(arg)
          const dxr = (xc - f.xr) / f.sxr, dyr = (yc - f.yr) / f.syr, ar = 0.55 + 0.45 * exp(-0.5 * (dxr * dxr + dyr * dyr));
          const dxt = (xc - f.xt) / f.sxt, dyt = (yc - f.yt) / f.syt, at = ar * (0.5 + 0.5 * exp(-0.5 * (dxt * dxt + dyt * dyt)));
          const qx = (xc - f.qx) / 24, qy = (yc - f.qy) / 18;
          const arg = f.kx * xc + f.ky * yc + f.q * (qx * qx + qy * qy) + 0.6 * sin(0.16 * xc + 0.05 * yc + f.w1) + 0.45 * sin(0.05 * xc - 0.12 * yc + f.w2) + f.phase;
          const vis = 2 * ar * at / (ar * ar + at * at);
          const lv = ar * (0.2 + 0.8 * (0.5 + 0.5 * vis * cos(arg))) * wb * moat * f.gain, pk = lv * lv * lv * 0.1;
          const lc = bi ? CORAL_L : GOLD_L;
          for (let k = 0; k < 3; k++) BG[k] += (FC[bi][k] * lv * 0.6 + pk * lc[k]) * 255;
        }
      }
      if (rr < R + 0.5) {
        const cov = cl(R + 0.5 - rr, 0, 1), X = dxs / R, Y = dys / R, Z = sqrt(max(0.02, 1 - X * X - Y * Y));
        P[0] = X; P[1] = Y; P[2] = Z;
        polarCol(dot(M[0], P), dot(M[1], P), dot(M[2], P), hb, SC);
        const lit = amb + 0.62 * pow(max(0, dot(lamp, P)), 0.9), spec = pow(max(0, dot(hv, P)), 42) * 0.5, fres = pow(1 - Z, 2.6) * 0.34;
        SC[0] = SC[0] * lit + spec + fres * 0.98; SC[1] = SC[1] * lit + spec * 0.97 + fres * 0.9; SC[2] = SC[2] * lit + spec * 0.92 + fres * 0.8;
        for (let k = 0; k < 2; k++) {
          const lp = st.loops[k], al = lp.alpha;
          loopAt(lp, xc, yc);
          if (al <= 0) continue;
          const o = lp.res, tint = k ? CORAL : GOLD, line = k ? CORAL_L : GOLD_L;
          const cs = 1 - 0.42 * o[5] * al, tw = o[0] * al * (0.1 + 0.16 * o[3]), hot = o[4] * o[4], w = min(1, o[1] * al * 1.05);
          for (let j = 0; j < 3; j++) {
            let v = SC[j] * cs;
            if (tw > 0.0005) v += (tint[j] * 0.9 - v * 0.4) * tw;
            v += tint[j] * o[2] * al * 0.12;
            if (w > 0.003) v = v * (1 - w) + (line[j] + (1 - line[j]) * hot * 0.6) * w * 1.02;
            SC[j] = v;
          }
        }
        for (let k = 0; k < 3; k++) BG[k] = BG[k] * (1 - cov) + SC[k] * 255 * cov;
      }
      const o = (y * W + x) * 3;
      b[o] = BG[0]; b[o + 1] = BG[1]; b[o + 2] = BG[2];
    }
  }
  // corner beads and the running bead
  for (let k = 0; k < 2; k++) {
    const lp = st.loops[k], line = k ? CORAL_L : GOLD_L;
    if (lp.alpha <= 0) continue;
    for (let i = 0; i < lp.nv; i++) {
      const v = lp.V[i];
      if (v[2] > -0.05) splat(b, CX + R * v[0], CY + R * v[1], 3.1, lp.alpha * lp.PR[i] * sm(-0.05, 0.3, v[2]) * 0.9, line);
    }
    const q = lp.bpos, f = lp.alpha * sm(-0.05, 0.3, q[2]);
    if (q[2] > -0.05) {
      splat(b, CX + R * q[0], CY + R * q[1], 4.6, f * 0.4, line);
      splat(b, CX + R * q[0], CY + R * q[1], 2.6, f * 0.95, [1, 0.97, 0.9]);
    }
  }
}

function splat(b, x, y, rad, amp, col) {
  const x0 = max(0, floor(x - rad - 1)), x1 = min(W - 1, floor(x + rad + 1)), y0 = max(0, floor(y - rad - 1)), y1 = min(H - 1, floor(y + rad + 1));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, w = exp(-(dx * dx + dy * dy) / (rad * rad) * 1.6) * amp;
      if (w < 0.004) continue;
      const o = (py * W + px) * 3;
      b[o] += col[0] * w * 255; b[o + 1] += col[1] * w * 255; b[o + 2] += col[2] * w * 255;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st, b = st.buf;
  paint(st);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = b[i], g = b[i + 1], bl = b[i + 2];
      const mx = max(r, g, bl);
      if (mx > 215) { const k = (215 + 40 * (1 - exp(-(mx - 215) / 40))) / mx; r *= k; g *= k; bl *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, bl < 0 ? 0 : (bl + 0.5) | 0);
    }
  }
}
