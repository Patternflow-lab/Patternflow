// ===== Patternflow pattern =====
// Title:   Pancharatnam Loop
// Family:  geometricphase
// Idea:    A pearl sphere coloured as the Poincare sphere of light, hue round the equator and the two circular poles white and nearly black, turns about a wandering axis while two closed loops of 3 to 6 corners on it wander, swell toward a hemisphere and shrink to a sliver, each tinted inside and run round by a bright bead, and the interference fringes in the bands above and below slide by minus half the solid angle of their loop.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the phase of light taken through a cycle of polarisation states (Shivaramakrishnan Pancharatnam, 1956, year from memory), the Poincare sphere of polarisation (Henri Poincare, 1892, year from memory), the same phase for any slow cyclic change as the area enclosed on a parameter sphere (Michael Berry, 1984, year from memory), Van Oosterom and Strackee's solid angle of a triangle (1983, year from memory), pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Loop=0..4, Corners=-1..1, Spin=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the polarisation colour map round the wheel, on the sphere and in the colours of both fringe bands together: at 0 the equator runs coral, amber, lime, mint, sky, violet and rose, and a full turn of the knob comes back to it. The ground, the gold loop and the coral loop keep their colours.
// Knob 2: Loop. 0 to 4, opening at 2. How big the loops are allowed to grow, as the angular radius of their widest corner: 16 degrees at 0 (a loop 9 LED across, solid angle at most 0.2, a fringe shift of 0.1 rad), 57 at the opening (up to about 2.7, a shift of 1.3 rad, a fifth of a fringe) and 86 at 4 (nearly a hemisphere, 2 pi, a shift of pi, half a fringe). Each loop swells and shrinks inside that limit on its own timetable, now and then to a sliver and out of sight.
// Knob 3: Corners. -1 to 1, opening at 0. The most corners a loop may carry, 3 at -1 (triangles only), 4.5 at the opening (three corners and up to two more) and 6 at 1. Corners above three come and go on their own, each fading in and out along the edge it sits on over about two seconds, so the loop grows a bulge and loses it again; the first three never leave.
// Knob 4: Spin. -1 to 1, opening at 0.06. How fast the sphere turns and the bead runs: 0.05 rad/s of spin and 0.3 of a bead lap per second at -1, 0.17 and 1.1 at the opening, 0.6 and 3.6 at 1. The axis wanders on its own whatever the knob says. The vertices, the loop sizes and the fringes do not depend on it.
//
// What is drawn. A sphere 54 LED across stands in the middle of the 64 by 128 panel, with a band 37 LED tall of fringes above it and another below. The sphere is the Poincare sphere: a point of it is a state of polarisation, S1 and S2 on the equator for linear states (hue is twice the polarisation angle, one trip round the colour wheel), S3 up for one circular state and down for the other. Hue follows the longitude, the north pole is pearl white, the south pole an ink brown nearly as dark as the ground, and the saturation falls off toward both with the ellipticity. A lamp wanders in front of the sphere for the soft shading, a small specular lobe and a pearl rim; there is no grid and nothing drawn on it but the loops.
// The loops. Each loop is a polygon of great-circle arcs: three corners that stay, up to three more that fade in along an edge, all at angular radii that random-walk about a size that swells and relaxes by itself between slivers and near-hemispheres. They are placed round a centre that wanders over the front of the sphere, azimuths ascending, so the polygon is star-shaped about that centre and never crosses itself. A point is inside when, in the sector of the corners it falls in, it lies on the centre's side of that edge's great circle, which is the winding test for this shape, and since no corner is farther than 87 degrees from the centre the inside is always the smaller side. The arcs are lines 2.6 LED across at half height with a soft glow, brightest at a bead that runs round the loop and trailing a comet behind it; corners are soft beads. The loops live in the frame of the screen and the colour map turns under them, so a corner changes polarisation state both when it walks and when the sphere turns. A loop shrinks to nothing, moves to a new place and orientation while out of sight, and comes back; the two loops run opposite ways round to start with.
// The phase. The solid angle of each loop is the sum of its triangles from the centre (Van Oosterom and Strackee, tan(omega/2) = a.(b x c) / (1 + a.b + b.c + c.a)). The band for that loop is two Gaussian beams laid over each other, a reference and a transported one, with a slightly curved, wobbling phase between them and the fringe order shifted by minus half the loop's solid angle (plus its orientation sign) and by a dynamic phase that creeps on at 0.06 to 0.4 rad/s. Fringes are 9 to 14 LED a period, tilted and bent a little, and take the colour of the polarisation state the loop's bead is passing through (smoothed over 1.6 s). The upper band belongs to the gold loop, the lower to the coral one. Closing a loop takes the shift back to nothing, so a sliver and a reborn loop leave the fringes where they were.
// Ground. A warm charcoal to ink brown with ten haze lobes of ember, umber, rose brown and ochre drifting on their own clocks, a warm halo round the sphere lit by it, and a dark moat a few LED wide between the sphere and the fringes. About seventy slow waves, each with its own period from 16 to 150 s and its own phase noise, move the lamp, the spin axis, the haze, the beams and the fringe angle and spacing; every corner, loop and size is a random walk, so the scene does not come back.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, PI, min, max, pow, atan2, abs, acos, tanh } = Math;
const TAU = 2 * PI;
const CX = 32, CY = 64, R = 27;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;
const rnd = (a, b) => a + (b - a) * Math.random();
const ou = (x, mean, tau, std, dt) => x + (mean - x) * (dt / tau) + std * sqrt(2 / tau) * sqrt(dt) * gauss();

// ---- palette: soft spectral hues round the wheel, all of about the same lightness ------------
const ANCH = [
  [1.0, 0.5, 0.44],   // coral
  [1.0, 0.78, 0.36],  // amber
  [0.86, 0.96, 0.52], // lime pearl
  [0.46, 0.93, 0.74], // mint
  [0.42, 0.76, 1.0],  // sky
  [0.66, 0.56, 1.0],  // violet
  [1.0, 0.52, 0.82],  // rose
];
const NP = 512;
const PAL = new Float32Array(NP * 3);
for (let i = 0; i < NP; i++) {
  const x = (i / NP) * ANCH.length;
  const a = floor(x), f = x - a;
  const s = f * f * (3 - 2 * f);
  const p = ANCH[a % ANCH.length], q = ANCH[(a + 1) % ANCH.length];
  for (let k = 0; k < 3; k++) PAL[i * 3 + k] = p[k] + (q[k] - p[k]) * s;
}
const palAt = (h, o) => {
  h -= floor(h);
  const i = ((h * NP) | 0) % NP;
  o[0] = PAL[i * 3]; o[1] = PAL[i * 3 + 1]; o[2] = PAL[i * 3 + 2];
};

// ---- the bank of slow waves ----------------------------------------------------------------
const NW = 80;
const WB = 6, WBN = 16;     // fringe bands start here, 16 waves each
const WH = 38;              // haze lobes, 3 waves each, ten lobes
const WT = 68;              // tint waves
const NLOBE = 10;
const LOBE_COL = [
  [0.46, 0.2, 0.09], [0.34, 0.22, 0.11], [0.42, 0.16, 0.14], [0.44, 0.3, 0.11], [0.3, 0.14, 0.16],
  [0.4, 0.2, 0.1], [0.36, 0.24, 0.12], [0.45, 0.19, 0.12], [0.32, 0.17, 0.15], [0.42, 0.27, 0.13],
];

function knobSet(kv) {
  const k1 = isFinite(kv[0]) ? kv[0] : 0;
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  const kk3 = cl(k3, -1, 1), kk4 = cl(k4, -1, 1);
  return {
    hue: cl(k1, 0, 1),
    rhoHi: 0.27 + 1.24 * pow(cl(k2, 0, 4) / 4, 0.8),
    corners: 4.5 + 1.5 * kk3,
    speed: exp(1.25 * kk4),
  };
}

// ---- small vector helpers on plain arrays ---------------------------------------------------
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm3(a) {
  const l = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  a[0] /= l; a[1] /= l; a[2] /= l;
  return a;
}

// ---- a loop ---------------------------------------------------------------------------------
function newLoop(k) {
  const lp = {
    c: norm3([rnd(-0.5, 0.5), rnd(-0.5, 0.5), 1]), cv: [0, 0, 0], e1: [1, 0, 0],
    az: rnd(0, TAU), azr: 0,
    xw: [gauss() * 0.5, gauss() * 0.5, gauss() * 0.5], xt: [rnd(20, 70), rnd(20, 70), rnd(20, 70)],
    fr: [], ft: [],
    ef: [rnd(0.35, 0.65), rnd(0.35, 0.65), rnd(0.35, 0.65)], et: [rnd(15, 50), rnd(15, 50), rnd(15, 50)],
    gate: [1, 1, 1],
    gnext: [rnd(2, 20), rnd(2, 20), rnd(2, 20)],
    p: [0, 0, 0],
    u: k === 0 ? 0.62 : 0.36, uv: 0, tgt: k === 0 ? 0.7 : 0.5, tnext: rnd(6, 16), dead: false, respawn: 0, uw: rnd(0.22, 0.38),
    orient: k === 0 ? 1 : -1,
    bead: rnd(0, 20), bs: [0, 0, 1],
    // derived each step
    nv: 0, V: new Float64Array(18), PR: new Float64Array(6), NRM: new Float64Array(18), U2: new Float64Array(18),
    LEN: new Float64Array(6), CUM: new Float64Array(6), REL: new Float64Array(6), SX: new Float64Array(6), SY: new Float64Array(6), VZ: new Float64Array(6),
    L: 1, omega: 0, alpha: 0, rhoMax: 0.2, beta0: 0, bpos: [0, 0, 1], bz: 1,
    e2: [0, 1, 0], cosBound: 1,
  };
  for (let i = 0; i < 6; i++) { lp.fr.push(rnd(0.6, 1.0)); lp.ft.push(rnd(12, 55)); }
  return lp;
}

function relocate(lp) {
  const z = rnd(0.35, 1);
  const r = sqrt(1 - z * z), a = rnd(0, TAU);
  lp.c = [r * cos(a), r * sin(a), z];
  lp.cv = [0, 0, 0];
  const h = [-lp.c[1], lp.c[0], 0];
  lp.e1 = norm3(h[0] === 0 && h[1] === 0 ? [1, 0, 0] : h);
  lp.az = rnd(0, TAU);
  lp.orient = Math.random() < 0.5 ? 1 : -1;
  for (let i = 0; i < 3; i++) { lp.gate[i] = Math.random() < 0.7 ? 1 : 0; lp.xw[i] = gauss() * 0.6; }
  lp.bead = rnd(0, 20);
}

function loopStep(lp, st, d, kn) {
  const t = st.t;
  const c = lp.c, cv = lp.cv;
  // the centre wanders on the sphere, pulled softly toward the side that faces us
  if (d > 0) {
    const sg = 0.04 * sqrt(d);
    const n = [gauss() * sg, gauss() * sg, gauss() * sg];
    const nc = dot3(n, c);
    cv[0] = cv[0] * (1 - d / 7) + n[0] - nc * c[0];
    cv[1] = cv[1] * (1 - d / 7) + n[1] - nc * c[1];
    cv[2] = cv[2] * (1 - d / 7) + n[2] - nc * c[2];
    // and held apart from the other loop's centre
    const oc = st.loops[lp === st.loops[0] ? 1 : 0].c;
    const dc = dot3(c, oc);
    const rep = 0.5 * sm(0.55, 0.9, dc) * d;
    cv[0] += (c[0] - oc[0] * dc) * rep * 3; cv[1] += (c[1] - oc[1] * dc) * rep * 3; cv[2] += (c[2] - oc[2] * dc) * rep * 3;
    const g = 0.5 * sm(0.62, 0.25, c[2]) * d;
    const zt = [-c[2] * c[0], -c[2] * c[1], 1 - c[2] * c[2]];
    const zl = sqrt(dot3(zt, zt)) || 1;
    cv[0] += (zt[0] / zl) * g; cv[1] += (zt[1] / zl) * g; cv[2] += (zt[2] / zl) * g;
    c[0] += cv[0] * d; c[1] += cv[1] * d; c[2] += cv[2] * d;
    norm3(c);
    const cc = dot3(cv, c);
    cv[0] -= cc * c[0]; cv[1] -= cc * c[1]; cv[2] -= cc * c[2];
  }
  // transported frame for the azimuth origin
  {
    const e = lp.e1, ec = dot3(e, c);
    e[0] -= ec * c[0]; e[1] -= ec * c[1]; e[2] -= ec * c[2];
    if (sqrt(dot3(e, e)) < 1e-6) { e[0] = -c[1]; e[1] = c[0]; e[2] = 0.01; }
    norm3(e);
  }
  const e1 = lp.e1;
  const e2 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
  lp.e2 = e2;
  if (!lp.init) {
    lp.init = 1;
    for (let i = 0; i < 3; i++) lp.p[i] = sm(0, 0.6, kn.corners - 3 - i) * lp.gate[i];
  }
  if (d > 0) {
    lp.azr = ou(lp.azr, 0, 25, 0.08, d);
    lp.az += lp.azr * d;
    // swell and shrink
    if (lp.dead) {
      lp.u = 0; lp.uv = 0;
      if (t >= lp.respawn) {
        relocate(lp);
        lp.dead = false;
        lp.tgt = rnd(0.45, 1.0); lp.tnext = t + rnd(8, 24); lp.uw = rnd(0.22, 0.38);
      }
    } else {
      if (t >= lp.tnext) {
        const r = Math.random();
        lp.tgt = r < 0.2 ? 0 : r < 0.42 ? rnd(0.06, 0.28) : r < 0.75 ? rnd(0.32, 0.68) : rnd(0.78, 1.0);
        lp.tnext = t + rnd(9, 30);
        lp.uw = rnd(0.22, 0.4);
      }
      const om = lp.uw;
      lp.uv += ((lp.tgt - lp.u) * om * om - 2 * om * lp.uv) * d;
      lp.u = cl(lp.u + lp.uv * d, 0, 1);
      if (lp.tgt === 0 && lp.u < 0.012) { lp.dead = true; lp.respawn = t + rnd(1.5, 5); }
    }
    for (let i = 0; i < 3; i++) lp.xw[i] = ou(lp.xw[i], 0, lp.xt[i], 0.6, d);
    for (let i = 0; i < 6; i++) lp.fr[i] = cl(ou(lp.fr[i], 0.82, lp.ft[i], 0.2, d), 0.2, 1.12);
    for (let i = 0; i < 3; i++) lp.ef[i] = cl(ou(lp.ef[i], 0.5, lp.et[i], 0.14, d), 0.3, 0.7);
    for (let i = 0; i < 3; i++) {
      lp.gnext[i] -= d;
      if (lp.gnext[i] <= 0) { lp.gate[i] = Math.random() < 0.62 ? 1 : 0; lp.gnext[i] = rnd(6, 24); }
      const tk = sm(0, 0.6, kn.corners - 3 - i) * lp.gate[i];
      lp.p[i] += (tk - lp.p[i]) * (1 - exp(-d / 1.9));
    }
  }
  // geometry
  // two big loops on one sphere would cut it into cells, so the bigger one holds the other back
  const uo = st.loops[lp === st.loops[0] ? 1 : 0].u;
  const ucap = 0.3 + 0.7 * (1 - uo);
  const u = lp.u > 0.001 ? 1 / pow(pow(lp.u, -6) + pow(ucap, -6), 1 / 6) : lp.u;
  const rhoC = 0.07 + (kn.rhoHi - 0.07) * pow(u, 1.05);
  lp.alpha = sm(0.012, 0.08, lp.u);
  const wgt = [exp(0.9 * tanh(lp.xw[0])), exp(0.9 * tanh(lp.xw[1])), exp(0.9 * tanh(lp.xw[2]))];
  let sw = wgt[0] + wgt[1] + wgt[2];
  const G = [TAU * wgt[0] / sw, TAU * wgt[1] / sw, TAU * wgt[2] / sw];
  const GMAX = 2.95;
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < 3; i++) {
      if (G[i] > GMAX) {
        const ex = G[i] - GMAX;
        G[i] = GMAX;
        const o1 = (i + 1) % 3, o2 = (i + 2) % 3;
        const so = G[o1] + G[o2];
        G[o1] += ex * G[o1] / so; G[o2] += ex * G[o2] / so;
      }
    }
  }
  const alB = [lp.az, lp.az + G[0], lp.az + G[0] + G[1]];
  const slot = [];
  // order round the loop: base 0, extra 0, base 1, extra 1, base 2, extra 2
  const posOf = (alpha, rho) => {
    const cr = cos(rho), sr = sin(rho), ca = cos(alpha) * sr, sa = sin(alpha) * sr;
    return [cr * c[0] + ca * e1[0] + sa * e2[0], cr * c[1] + ca * e1[1] + sa * e2[1], cr * c[2] + ca * e1[2] + sa * e2[2]];
  };
  const rho = (i) => min(1.5, rhoC * lp.fr[i]);
  const base = [posOf(alB[0], rho(0)), posOf(alB[1], rho(1)), posOf(alB[2], rho(2))];
  let nv = 0, rmax = 0;
  const V = lp.V, PR = lp.PR;
  for (let j = 0; j < 3; j++) {
    V[nv * 3] = base[j][0]; V[nv * 3 + 1] = base[j][1]; V[nv * 3 + 2] = base[j][2]; PR[nv] = 1; nv++;
    rmax = max(rmax, rho(j));
    const p = lp.p[j];
    if (p > 0.01) {
      const F = posOf(alB[j] + lp.ef[j] * G[j], min(1.5, rhoC * (1.0 + 0.6 * lp.fr[3 + j])));
      const nx = base[(j + 1) % 3];
      const m = norm3([base[j][0] + nx[0], base[j][1] + nx[1], base[j][2] + nx[2]]);
      const q = norm3([m[0] * (1 - p) + F[0] * p, m[1] * (1 - p) + F[1] * p, m[2] * (1 - p) + F[2] * p]);
      V[nv * 3] = q[0]; V[nv * 3 + 1] = q[1]; V[nv * 3 + 2] = q[2]; PR[nv] = p; nv++;
      rmax = max(rmax, min(1.5, rhoC * (1.0 + 0.6 * lp.fr[3 + j])) * p);
    }
  }
  lp.nv = nv; lp.rhoMax = rmax;
  lp.cosBound = cos(min(3.0, rmax + 0.22));
  // edges, lengths, normals, the solid angle
  let L = 0, om = 0;
  const NRM = lp.NRM, U2 = lp.U2;
  for (let i = 0; i < nv; i++) {
    const j = (i + 1) % nv;
    const a = [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], b = [V[j * 3], V[j * 3 + 1], V[j * 3 + 2]];
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const cl2 = sqrt(dot3(cr, cr));
    const dab = dot3(a, b);
    const len = acos(cl(dab, -1, 1));
    lp.LEN[i] = len; lp.CUM[i] = L; L += len;
    if (cl2 > 1e-7) { NRM[i * 3] = cr[0] / cl2; NRM[i * 3 + 1] = cr[1] / cl2; NRM[i * 3 + 2] = cr[2] / cl2; }
    else { NRM[i * 3] = c[0]; NRM[i * 3 + 1] = c[1]; NRM[i * 3 + 2] = c[2]; }
    const nn = [NRM[i * 3], NRM[i * 3 + 1], NRM[i * 3 + 2]];
    U2[i * 3] = nn[1] * a[2] - nn[2] * a[1]; U2[i * 3 + 1] = nn[2] * a[0] - nn[0] * a[2]; U2[i * 3 + 2] = nn[0] * a[1] - nn[1] * a[0];
    // triangle (centre, a, b)
    const tri = c[0] * cr[0] + c[1] * cr[1] + c[2] * cr[2];
    om += 2 * atan2(tri, 1 + dot3(c, a) + dab + dot3(b, c));
    lp.SX[i] = CX + R * a[0]; lp.SY[i] = CY + R * a[1]; lp.VZ[i] = a[2];
  }
  lp.L = max(L, 1e-4); lp.omega = om;
  // azimuths of the corners about the centre, relative to the first
  const b0 = atan2(V[0] * e2[0] + V[1] * e2[1] + V[2] * e2[2], V[0] * e1[0] + V[1] * e1[1] + V[2] * e1[2]);
  for (let i = 0; i < nv; i++) {
    const b = atan2(V[i * 3] * e2[0] + V[i * 3 + 1] * e2[1] + V[i * 3 + 2] * e2[2], V[i * 3] * e1[0] + V[i * 3 + 1] * e1[1] + V[i * 3 + 2] * e1[2]);
    let r = b - b0;
    r -= TAU * floor(r / TAU);
    lp.REL[i] = r;
  }
  lp.beta0 = b0;
  // the bead
  if (d > 0) {
    const sp = 0.3 * kn.speed * pow(lp.L / 2, 0.5);
    lp.bead += sp * d;
    lp.bead -= lp.L * floor(lp.bead / lp.L);
  }
  {
    let s = lp.bead, i = 0;
    while (i < nv - 1 && s > lp.CUM[i] + lp.LEN[i]) i++;
    const f = cl((s - lp.CUM[i]) / max(lp.LEN[i], 1e-6), 0, 1);
    const j = (i + 1) % nv;
    const a = [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], b = [V[j * 3], V[j * 3 + 1], V[j * 3 + 2]];
    const ln = lp.LEN[i];
    let q;
    if (ln > 1e-4) {
      const sn = sin(ln);
      const wa = sin((1 - f) * ln) / sn, wb = sin(f * ln) / sn;
      q = [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
    } else q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    norm3(q);
    lp.bpos = q; lp.bz = q[2];
  }
}

// ---- state ----------------------------------------------------------------------------------
function initState() {
  const st = {
    t: 0,
    ph: new Float64Array(NW), om: new Float64Array(NW),
    M: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    dyn: [rnd(0, TAU), rnd(0, TAU)], dsg: [Math.random() < 0.5 ? 1 : -1, Math.random() < 0.5 ? 1 : -1],
    loops: [newLoop(0), newLoop(1)],
    kn: knobSet([0, 2, 0, 0.06]),
    buf: new Float32Array(W * H * 3),
    hz: new Float32Array(33 * 65 * 3),
    lamp: [-0.4, -0.5, 0.77],
    hueBase: 0.1,
    ax: [0, 0, 1], omega: 0.15,
    bst: [[0, 0, 1], [0, 0, 1]],
    fb: [{}, {}],
    spinRaw: 0,
  };
  for (let i = 0; i < NW; i++) {
    const per = 16 * pow(120 / 16, Math.random());
    st.om[i] = TAU / per;
    st.ph[i] = rnd(0, TAU);
  }
  // a few quicker ones where a feature should visibly drift
  for (let b = 0; b < 2; b++) { st.om[WB + b * WBN + 7] = TAU / rnd(14, 30); }
  // a random starting orientation of the colour map
  const q = [gauss(), gauss(), gauss(), gauss()];
  const ql = sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  const [w, x, y, z] = q.map((v) => v / ql);
  st.M = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  for (const lp of st.loops) {
    const h = [-lp.c[1], lp.c[0], 0];
    lp.e1 = norm3(h);
  }
  st.loops[0].c = norm3([-0.5, -0.38, 0.8]);
  st.loops[1].c = norm3([0.45, 0.4, 0.8]);
  return st;
}

function rotateMap(st, d) {
  const ph = st.ph;
  const bt = 1.25 + 0.95 * sin(ph[0]), gm = ph[1];
  const k = [sin(bt) * cos(gm), sin(bt) * sin(gm), cos(bt)];
  st.ax = k;
  const th = st.omega * d;
  const ct = cos(th), sn = sin(th), om = 1 - ct;
  const Rm = [
    ct + k[0] * k[0] * om, k[0] * k[1] * om - k[2] * sn, k[0] * k[2] * om + k[1] * sn,
    k[1] * k[0] * om + k[2] * sn, ct + k[1] * k[1] * om, k[1] * k[2] * om - k[0] * sn,
    k[2] * k[0] * om - k[1] * sn, k[2] * k[1] * om + k[0] * sn, ct + k[2] * k[2] * om,
  ];
  const M = st.M, N = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) N[i * 3 + j] = Rm[i * 3] * M[j] + Rm[i * 3 + 1] * M[3 + j] + Rm[i * 3 + 2] * M[6 + j];
  // keep the rows orthonormal
  const r0 = norm3([N[0], N[1], N[2]]);
  let r1 = [N[3], N[4], N[5]];
  const dd = dot3(r1, r0);
  r1 = norm3([r1[0] - dd * r0[0], r1[1] - dd * r0[1], r1[2] - dd * r0[2]]);
  const r2 = [r0[1] * r1[2] - r0[2] * r1[1], r0[2] * r1[0] - r0[0] * r1[2], r0[0] * r1[1] - r0[1] * r1[0]];
  st.M = [r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], r2[0], r2[1], r2[2]];
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState());
  const kn = knobSet(kv);
  st.kn = kn;
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  const rs = sqrt(d);
  for (let i = 0; i < NW; i++) st.ph[i] += st.om[i] * d + 0.08 * rs * gauss();
  const sn = (i) => sin(st.ph[i]);
  // sphere turn and lamp
  st.omega = 0.15 * kn.speed * (0.8 + 0.2 * sn(2));
  rotateMap(st, d);
  st.lamp = norm3([-0.42 + 0.26 * sn(3), -0.5 + 0.26 * sn(4), 0.78 + 0.12 * sn(5)]);
  st.hueBase = 0.1 + kn.hue + 0.035 * sn(WT);
  // loops
  for (let k = 0; k < 2; k++) loopStep(st.loops[k], st, d, kn);
  // the transported beams: phase and colour for each band
  for (let b = 0; b < 2; b++) {
    const lp = st.loops[b], f = st.fb[b], w0 = WB + b * WBN;
    // state of the bead in the map's frame, smoothed
    const M = st.M, q = lp.bpos;
    const m = [M[0] * q[0] + M[3] * q[1] + M[6] * q[2], M[1] * q[0] + M[4] * q[1] + M[7] * q[2], M[2] * q[0] + M[5] * q[1] + M[8] * q[2]];
    const bs = st.bst[b], a = d > 0 ? 1 - exp(-d / 1.6) : 1;
    bs[0] += (m[0] - bs[0]) * a; bs[1] += (m[1] - bs[1]) * a; bs[2] += (m[2] - bs[2]) * a;
    // the dynamic phase creeps on
    const rate = 0.06 + 0.17 * (1 + sn(w0 + 7)) * 1.0 + 0.04 * sn(w0 + 5);
    st.dyn[b] += st.dsg[b] * rate * d;
    f.phase = -lp.orient * lp.omega * 0.5 + st.dyn[b];
    const P = 13 + 2.5 * sn(w0), th = 0.8 * sn(w0 + 1) + (b ? 0.3 : -0.3);
    const kk = TAU / P;
    f.kx = kk * cos(th); f.ky = kk * sin(th);
    f.q = 1.0 * sn(w0 + 2);
    f.qx = CX + 14 * sn(w0 + 3); f.qy = (b ? 100 : 28) + 8 * sn(w0 + 4);
    f.xr = CX + 20 * sn(w0 + 8); f.yr = (b ? 104 : 24) + 10 * sn(w0 + 9);
    f.sxr = 23 + 8 * sn(w0 + 10); f.syr = 18 + 6 * sn(w0 + 11);
    f.xt = CX + 20 * sn(w0 + 12); f.yt = (b ? 108 : 20) + 10 * sn(w0 + 13);
    f.sxt = 20 + 7 * sn(w0 + 14); f.syt = 16 + 5 * sn(w0 + 15);
    f.gain = 0.82 + 0.28 * sn(WT + 4 + b);
    f.w1 = st.ph[w0 + 6]; f.w2 = st.ph[w0 + 4] * 0.5 + st.ph[w0 + 2];
  }
  // haze lobes on a coarse grid, rebuilt every frame
  buildHaze(st);
}

// ---- drawing --------------------------------------------------------------------------------
function buildHaze(st) {
  const hz = st.hz, ph = st.ph;
  const lob = [];
  for (let i = 0; i < NLOBE; i++) {
    const w = WH + i * 3;
    const x = 32 + 30 * sin(ph[w]) + 8 * sin(ph[w + 2] * 0.7), y = 64 + 60 * sin(ph[w + 1]) + 10 * sin(ph[w] * 0.6 + 1);
    const rx = 15 + 10 * (0.5 + 0.5 * sin(ph[w + 2] * 0.5)), ry = 18 + 14 * (0.5 + 0.5 * sin(ph[w + 1] * 0.4 + 2));
    const am = 0.3 + 0.7 * (0.5 + 0.5 * sin(ph[w + 2]));
    lob.push([x, y, 1 / (2 * rx * rx), 1 / (2 * ry * ry), am]);
  }
  const g0 = [0.125, 0.092, 0.074];
  const gt = 0.5 + 0.5 * sin(ph[WT + 1]), gv = 0.5 + 0.5 * sin(ph[WT + 2]);
  for (let j = 0; j <= 64; j++) {
    const y = j * 2;
    for (let i = 0; i <= 32; i++) {
      const x = i * 2;
      let r = g0[0] * (0.92 + 0.16 * gt), g = g0[1] * (0.92 + 0.12 * gv), b = g0[2] * (0.94 + 0.1 * gt);
      for (let k = 0; k < NLOBE; k++) {
        const L = lob[k];
        const dx = x - L[0], dy = y - L[1];
        const e = exp(-(dx * dx * L[2] + dy * dy * L[3])) * L[4];
        if (e > 0.003) { const c = LOBE_COL[k]; r += c[0] * e * 0.5; g += c[1] * e * 0.5; b += c[2] * e * 0.5; }
      }
      const o = (j * 33 + i) * 3;
      hz[o] = r; hz[o + 1] = g; hz[o + 2] = b;
    }
  }
}

const tmpc = [0, 0, 0];
const lres = [0, 0, 0, 0];

// one loop at one point of the sphere: inside weight, line strength, glow, comet
function loopAt(lp, X, Y, Z, x, y, out) {
  out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0; out[4] = 0; out[5] = 0;
  if (lp.alpha <= 0) return;
  const c = lp.c;
  const pc = X * c[0] + Y * c[1] + Z * c[2];
  if (pc < lp.cosBound) return;
  const e1 = lp.e1, e2 = lp.e2, V = lp.V, NRM = lp.NRM, nv = lp.nv;
  const Zg = max(Z, 0.15);
  // sector by azimuth about the centre
  let beta = atan2(X * e2[0] + Y * e2[1] + Z * e2[2], X * e1[0] + Y * e1[1] + Z * e1[2]) - lp.beta0;
  beta -= TAU * floor(beta / TAU);
  let s = 0;
  while (s < nv - 1 && lp.REL[s + 1] <= beta) s++;
  {
    const nx = NRM[s * 3], ny = NRM[s * 3 + 1], nz = NRM[s * 3 + 2];
    const f = nx * X + ny * Y + nz * Z;
    const gx = (nx - nz * X / Zg) / R, gy = (ny - nz * Y / Zg) / R;
    const ds = f / (sqrt(gx * gx + gy * gy) + 1e-6);
    const inside = sm(-1.1, 1.1, ds);
    out[0] = inside;
    if (inside > 0.01) out[3] = exp(-max(0, ds) / 5.5);
  }
  // lines: every edge close enough
  let best = 0, glow = 0, tail = 0, dmin = 99;
  const L = lp.L, bead = lp.bead;
  for (let i = 0; i < nv; i++) {
    const nx = NRM[i * 3], ny = NRM[i * 3 + 1], nz = NRM[i * 3 + 2];
    const f = nx * X + ny * Y + nz * Z;
    if (f > 0.24 || f < -0.24) continue;
    const gx = (nx - nz * X / Zg) / R, gy = (ny - nz * Y / Zg) / R;
    let dd = abs(f) / (sqrt(gx * gx + gy * gy) + 1e-6);
    const len = lp.LEN[i];
    const t = atan2(X * lp.U2[i * 3] + Y * lp.U2[i * 3 + 1] + Z * lp.U2[i * 3 + 2], X * V[i * 3] + Y * V[i * 3 + 1] + Z * V[i * 3 + 2]);
    let tt = t;
    if (t < 0 || t > len) {
      const k = t < 0 ? i : (i + 1) % nv;
      const sx = lp.SX[k] - x, sy = lp.SY[k] - y;
      dd = sqrt(sx * sx + sy * sy);
      tt = t < 0 ? 0 : len;
      if (t < -1.5 || t > len + 1.5) continue;
    }
    // how far behind the bead this point is along the loop
    let behind = bead - (lp.CUM[i] + tt);
    behind -= L * floor(behind / L);
    if (dd < dmin) dmin = dd;
    const cm = exp(-behind / 0.62);
    const core = 1 - sm(0.8, 1.6, dd);
    const v = core * (0.48 + 0.52 * cm);
    if (v > best) { best = v; tail = cm; }
    const gl = exp(-dd * dd / 7) * (0.5 + 0.5 * cm);
    if (gl > glow) glow = gl;
  }
  out[1] = best; out[2] = glow; out[4] = tail; out[5] = sm(4.2, 1.3, dmin);
}

const GOLD = [1.0, 0.82, 0.42], GOLD_L = [1.0, 0.95, 0.78];
const CORAL = [1.0, 0.44, 0.38], CORAL_L = [1.0, 0.6, 0.5];
const lres2 = [0, 0, 0, 0, 0, 0];
const lres1 = [0, 0, 0, 0, 0, 0];

function polarCol(m1, m2, m3, hb, o) {
  palAt(atan2(m2, m1) / TAU + hb, o);
  if (m3 > 0) {
    const w = pow(m3, 2.4) * 0.95;
    o[0] += (1.0 - o[0]) * w; o[1] += (0.965 - o[1]) * w; o[2] += (0.9 - o[2]) * w;
  } else {
    const a = -m3;
    const dk = 1 - 0.86 * pow(a, 2.8);
    const lo = 0.1 * (1 - dk);
    o[0] = o[0] * dk + lo * 1.05; o[1] = o[1] * dk + lo * 0.75; o[2] = o[2] * dk + lo * 0.7;
    const gs = 1 - 0.35 * pow(a, 3);
    const mn = (o[0] + o[1] + o[2]) / 3;
    o[0] = mn + (o[0] - mn) * gs; o[1] = mn + (o[1] - mn) * gs; o[2] = mn + (o[2] - mn) * gs;
  }
}

function fringeCol(bs, hb, o) {
  const l = sqrt(bs[0] * bs[0] + bs[1] * bs[1] + bs[2] * bs[2]) || 1;
  const m1 = bs[0] / l, m2 = bs[1] / l, m3 = bs[2] / l;
  palAt(atan2(m2, m1) / TAU + hb, o);
  const w = (m3 > 0 ? pow(m3, 2.2) * 0.7 : 0) * 0.75 + 0.1;
  const v = 0.74 + 0.26 * (0.5 + 0.5 * m3);
  o[0] = (o[0] + (1 - o[0]) * w) * v; o[1] = (o[1] + (0.96 - o[1]) * w) * v; o[2] = (o[2] + (0.9 - o[2]) * w) * v;
}

function paint(st) {
  const b = st.buf, M = st.M, hz = st.hz, lamp = st.lamp, hb = st.hueBase;
  const fb = st.fb;
  const fcA = [0, 0, 0], fcB = [0, 0, 0];
  fringeCol(st.bst[0], hb, fcA);
  fringeCol(st.bst[1], hb, fcB);
  // halo colour lit by the sphere: pearl pulled toward a wandering spectral tint
  const hc = [0, 0, 0];
  palAt(0.3 * sin(st.ph[WT + 3]) + hb + 0.2, hc);
  const halo = [0.62 * 0.8 + 0.38 * hc[0] * 0.9, 0.55 * 0.8 + 0.38 * hc[1] * 0.9, 0.46 * 0.8 + 0.38 * hc[2] * 0.9];
  const A = st.loops[0], B = st.loops[1];
  const haloAmp = 0.8 + 0.35 * sin(st.ph[WT + 6]), amb = 0.5 + 0.06 * sin(st.ph[WT + 7]);
  const hx = (lamp[0] + 0) , hy = lamp[1], hzv = lamp[2] + 1;
  const hl = sqrt(hx * hx + hy * hy + hzv * hzv);
  const Hx = hx / hl, Hy = hy / hl, Hz = hzv / hl;
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5;
    const wA = 1 - sm(46, 82, yc), wB = 1 - wA;
    // haze row
    const hj = yc / 2, j0 = hj | 0, jf = hj - j0;
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      const o = (y * W + x) * 3;
      const dxs = xc - CX, dys = yc - CY;
      const rr = sqrt(dxs * dxs + dys * dys);
      // ground and haze (bilinear from the coarse grid)
      const hi = xc / 2, i0 = hi | 0, ifr = hi - i0;
      const o00 = (j0 * 33 + i0) * 3, o10 = o00 + 3, o01 = o00 + 33 * 3, o11 = o01 + 3;
      let r = 0, g = 0, bl = 0;
      for (let k = 0; k < 3; k++) {
        const v = (hz[o00 + k] * (1 - ifr) + hz[o10 + k] * ifr) * (1 - jf) + (hz[o01 + k] * (1 - ifr) + hz[o11 + k] * ifr) * jf;
        if (k === 0) r = v; else if (k === 1) g = v; else bl = v;
      }
      r *= 255; g *= 255; bl *= 255;
      if (rr > R - 2) {
        // halo of the sphere on the ground
        const hh = (exp(-max(0, rr - R) / 9) * 0.2 + exp(-max(0, rr - R) / 26) * 0.07) * haloAmp;
        r += halo[0] * hh * 255; g += halo[1] * hh * 255; bl += halo[2] * hh * 255;
        // fringes
        const moat = 1 - 0.68 * exp(-max(0, rr - R) / 3.4);
        for (let bi = 0; bi < 2; bi++) {
          const wb = bi === 0 ? wA : wB;
          if (wb <= 0.002) continue;
          const f = fb[bi];
          const dxr = (xc - f.xr) / f.sxr, dyr = (yc - f.yr) / f.syr;
          const ar = 0.55 + 0.45 * exp(-0.5 * (dxr * dxr + dyr * dyr));
          const dxt = (xc - f.xt) / f.sxt, dyt = (yc - f.yt) / f.syt;
          const at = ar * (0.5 + 0.5 * exp(-0.5 * (dxt * dxt + dyt * dyt)));
          const qx = (xc - f.qx) / 24, qy = (yc - f.qy) / 18;
          const arg = f.kx * xc + f.ky * yc + f.q * (qx * qx + qy * qy) + 0.6 * sin(0.16 * xc + 0.05 * yc + f.w1) + 0.45 * sin(0.05 * xc - 0.12 * yc + f.w2) + f.phase;
          // two beams of amplitudes ar and at: intensity (ar^2 + at^2 + 2 ar at cos) with its mean taken out
          const vis = 2 * ar * at / (ar * ar + at * at);
          const lv = ar * (0.2 + 0.8 * (0.5 + 0.5 * vis * cos(arg))) * wb * moat * f.gain;
          const fc = bi === 0 ? fcA : fcB;
          const pk = lv * lv * lv * 0.1;
          const lc = bi === 0 ? GOLD_L : CORAL_L;
          r += (fc[0] * lv * 0.6 + pk * lc[0]) * 255; g += (fc[1] * lv * 0.6 + pk * lc[1]) * 255; bl += (fc[2] * lv * 0.6 + pk * lc[2]) * 255;
        }
      }
      if (rr < R + 0.5) {
        // the sphere
        const cov = cl(R + 0.5 - rr, 0, 1);
        const X = dxs / R, Y = dys / R;
        const Z = sqrt(max(0.02, 1 - X * X - Y * Y));
        const m1 = M[0] * X + M[3] * Y + M[6] * Z, m2 = M[1] * X + M[4] * Y + M[7] * Z, m3 = M[2] * X + M[5] * Y + M[8] * Z;
        polarCol(m1, m2, m3, hb, tmpc);
        const dif = max(0, X * lamp[0] + Y * lamp[1] + Z * lamp[2]);
        const lit = amb + 0.62 * pow(dif, 0.9);
        const nh = max(0, X * Hx + Y * Hy + Z * Hz);
        const spec = pow(nh, 42) * 0.5;
        const fres = pow(1 - Z, 2.6) * 0.34;
        let sr = tmpc[0] * lit + spec + fres * 0.98;
        let sg = tmpc[1] * lit + spec * 0.97 + fres * 0.9;
        let sb = tmpc[2] * lit + spec * 0.92 + fres * 0.8;
        // the loops
        for (let k = 0; k < 2; k++) {
          const lp = k === 0 ? A : B;
          const res = k === 0 ? lres1 : lres2;
          loopAt(lp, X, Y, Z, xc, yc, res);
          const al = lp.alpha;
          if (al <= 0) continue;
          const tint = k === 0 ? GOLD : CORAL, line = k === 0 ? GOLD_L : CORAL_L;
          const cs = 1 - 0.42 * res[5] * al;
          sr *= cs; sg *= cs; sb *= cs;
          const inn = res[0] * al;
          if (inn > 0.003) {
            const tw = inn * (0.1 + 0.16 * res[3]);
            sr += (tint[0] * 0.9 - sr * 0.4) * tw; sg += (tint[1] * 0.9 - sg * 0.4) * tw; sb += (tint[2] * 0.9 - sb * 0.4) * tw;
          }
          const gl = res[2] * al * 0.12;
          sr += tint[0] * gl; sg += tint[1] * gl; sb += tint[2] * gl;
          const ln = res[1] * al;
          if (ln > 0.003) {
            const hot = res[4] * res[4];
            const lr = line[0] + (1 - line[0]) * hot * 0.6, lg = line[1] + (1 - line[1]) * hot * 0.6, lb = line[2] + (1 - line[2]) * hot * 0.6;
            const w = min(1, ln * 1.05);
            sr = sr * (1 - w) + lr * w * 1.02; sg = sg * (1 - w) + lg * w * 1.02; sb = sb * (1 - w) + lb * w * 1.02;
          }
        }
        r = r * (1 - cov) + sr * 255 * cov; g = g * (1 - cov) + sg * 255 * cov; bl = bl * (1 - cov) + sb * 255 * cov;
      }
      b[o] = r; b[o + 1] = g; b[o + 2] = bl;
    }
  }
  // corner beads and the running beads, as soft discs
  for (let k = 0; k < 2; k++) {
    const lp = k === 0 ? A : B;
    if (lp.alpha <= 0) continue;
    const line = k === 0 ? GOLD_L : CORAL_L;
    for (let i = 0; i < lp.nv; i++) {
      const vz = lp.VZ[i];
      if (vz < -0.05) continue;
      splat(b, lp.SX[i], lp.SY[i], 3.1, lp.alpha * lp.PR[i] * sm(-0.05, 0.3, vz) * 0.9, line);
    }
    const q = lp.bpos;
    const bz = q[2];
    if (bz > -0.05) {
      const bx = CX + R * q[0], by = CY + R * q[1];
      const f = lp.alpha * sm(-0.05, 0.3, bz);
      splat(b, bx, by, 4.6, f * 0.4, line);
      splat(b, bx, by, 2.6, f * 0.95, [1, 0.97, 0.9]);
    }
  }
}

function splat(b, x, y, rad, amp, col) {
  const x0 = max(0, floor(x - rad - 1)), x1 = min(W - 1, floor(x + rad + 1));
  const y0 = max(0, floor(y - rad - 1)), y1 = min(H - 1, floor(y + rad + 1));
  const inv = 1 / (rad * rad);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const w = exp(-(dx * dx + dy * dy) * inv * 1.6) * amp;
      if (w < 0.004) continue;
      const o = (py * W + px) * 3;
      b[o] += col[0] * w * 255; b[o + 1] += col[1] * w * 255; b[o + 2] += col[2] * w * 255;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  paint(st);
  const b = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = b[i], g = b[i + 1], bl = b[i + 2];
      const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (mx > 215) { const k = (215 + 40 * (1 - exp(-(mx - 215) / 40))) / mx; r *= k; g *= k; bl *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, bl < 0 ? 0 : (bl + 0.5) | 0);
    }
  }
}
