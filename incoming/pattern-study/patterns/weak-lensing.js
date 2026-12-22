// ===== Patternflow pattern =====
// Title:   Weak Lensing
// Family:  weaklensing
// Idea:    A patch of deep sky in which every faint background galaxy is a soft ellipse of random shape, and two or three invisible dark-matter halos drift through, merge and leave while new ones arrive, each shearing the galaxies round it a little so that they lean along circles about its core, a lean too small to trust in any one galaxy, plain in the crowd and bent into arcs near the core, while a mass map built from that lean alone (every LED asks how tangentially the galaxies around it lie) rises out of the shape noise as a violet glow on the halos.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: weak gravitational lensing, the systematic alignment of faint galaxy images round a cluster (Tony Tyson, Francisco Valdes and Roger Wenk, 1990, from memory); the mass map reconstructed from the smoothed shear (Nick Kaiser and Gordon Squires, 1993, from memory); the aperture mass, a compensated filter that finds halos on a field with edges (Peter Schneider, 1996, with the polynomial filter Q(x) = 6/(pi theta^2) x^2 (1 - x^2) from later work by Schneider and others, from memory); cosmic shear first measured by four groups in 2000 (from memory); the observed ellipticity e = (e_s + g) / (1 + conj(g) e_s) for the reduced shear g = gamma / (1 - kappa), and (1 + g conj(e_s)) / (conj(e_s) + conj(g)) where |g| > 1, inside the critical curve (Seitz and Schneider, 1997, from memory); the singular isothermal sphere with kappa = gamma_t = theta_E / (2 r); an intrinsic ellipticity of about 0.25 per component (from memory). Mine: the sphere's core softened to r_c = 0.15 theta_E + 1 LED and its edge cut by a factor 1 / (1 + s^2 / 28^2), for which the axisymmetric identity gamma_t = mean kappa inside r minus kappa gives gamma_t in closed form with an arctangent; the three redshift populations (lensing weights 0, 0.55 and 1, the nearest not lensed at all); the halo birth, infall, merger and fade rules; and every colour; pattern round 317
// Round:   317
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mass=0.5..4, Smoothing=-1..1, Merger=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole picture round the grey axis once; at 0 the ground is deep indigo, the glow violet, and the galaxies sand and peach beside pale blue.
// Knob 2: Mass. 0.5 to 4, opening at 2. The strength of the halos: their Einstein radius is about 5 LED at 0.5, 11 at 2 and 20 at 4, a little more or less for each halo. Low, only a few galaxies at the very cores are bent and the glow is barely above the noise; at the top every core is wrapped in giant arcs and the lean reaches across the whole panel.
// Knob 3: Smoothing. -1 to 1, opening at 0. How the mass map is made and how much of it you see. At -1 the map is gone and only the raw crowd of ellipses is left, so the halos show only as the lean of the galaxies; at 0 a map smoothed over 14 LED glows under the crowd; at 1 it is smoothed over 22 LED, clean and bright, and the galaxies are turned down beneath it.
// Knob 4: Merger. 0 to 1, opening at 0.06. How near the halos stand and how hard they pull on each other. At 0 they keep their own distance and drift past; higher, they are drawn in towards the middle of the panel, fall together, merge into one heavier halo with larger arcs, and new ones are born close by to fall in again.
//
// The sky is a window 14 LED wider than the panel on every side, holding about 280 galaxies, 150 of them on the panel. Each galaxy has an intrinsic
// shape e_s, two Gaussian components of 0.25, and a population: the nearest (11 percent, cream, large) is in front of the lens and is never sheared,
// the middle one (39 percent, sand and peach) feels 0.55 of the lensing, the far one (50 percent, small, pale blue) feels all of it. Every frame
// each galaxy's observed shape is worked out from the sum of the halos' shear and convergence at its place, so a galaxy turns and stretches as a
// halo crosses it. It is drawn as a filled soft ellipse with a brighter core, never a dash, with an area that follows the magnification.
// Galaxies live 35 to 110 seconds, then fade out and come back at the emptiest of eight random places with a fresh random shape, and the whole
// sky slides slowly across the panel in a direction that wanders (the telescope pans), so the shape noise is never frozen.
// The mass map is the aperture mass of the observed shapes at the nodes of a 3 LED grid, bilinear between: the tangential part of each shape
// about the node, weighted by Q, summed over the galaxies within the aperture. Noise alone gives it faint blotches; a halo gives it a peak.
// Each halo is a softened isothermal sphere cut off beyond about 28 LED, so its lean is strong near the core and gone a panel-width away, and the
// critical curve, where a galaxy is stretched into a giant arc, lies at about three quarters of its Einstein radius.
// Halos have positions, peculiar velocities and masses. They attract each other with a softened pull that the Merger knob scales, and when two
// stand closer than a third of their summed Einstein radii the lighter one is absorbed by the heavier over a few seconds. The Merger knob also
// pulls the halos towards the middle of the panel and slows their drift with the sky. Each halo fades in over 14 s, lives 120 to 240 s and
// fades out; new ones enter from the upstream side of the pan; a halo that wanders far out leaves early.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, sqrt, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const MX = 14, MY = 14;                       // the sky is this much wider than the panel on every side
const SX0 = -MX, SX1 = W + MX, SY0 = -MY, SY1 = H + MY;
const SWID = SX1 - SX0, SHEI = SY1 - SY0;
const NG = 280;
const NBAR = 0.0185;                          // nominal galaxies per LED squared, for the mass map
const FIN = 4, FOUT = 5;                      // galaxy fade in and out, seconds
const HFADE = 14;                             // halo fade in and out, seconds
const NODE = 3;                               // mass map grid spacing, LED
const NXN = 23, NYN = 45;
const CAP = 196;                              // no channel is driven above this
const RT = 28, IRT2 = 1 / (RT * RT);          // the halos' outer edge: their lean dies off beyond about this many LED
const EMAX = 0.78;                            // longest arc has an axis ratio of (1 + e) / (1 - e), 8

// population: shear weight, share, size (1 sigma geometric mean, LED), peak, core strength
const POP = [
  { beta: 0.0, share: 0.11, size: 1.40, peak: 1.0, core: 0.55, c: [200, 186, 148], c2: [198, 170, 128] },   // in front: cream and sand
  { beta: 0.55, share: 0.39, size: 1.10, peak: 1.0, core: 0.42, c: [206, 154, 124], c2: [196, 172, 124] },  // middle: peach and sand
  { beta: 1.0, share: 0.50, size: 0.96, peak: 0.94, core: 0.30, c: [116, 160, 206], c2: [142, 168, 208] },   // far: pale blue
];
const CORE_COL = [228, 214, 182];

// ---- the mass-map ground, indigo to violet --------------------------------------
const STOPS = [
  [0.00, 22, 18, 56],
  [0.12, 30, 24, 72],
  [0.35, 52, 40, 112],
  [0.62, 90, 68, 158],
  [0.85, 128, 100, 184],
  [1.00, 160, 130, 204],
];
const NL = 256;
const LUT = new Float32Array((NL + 1) * 3);
(function fill() {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < STOPS.length - 2 && x > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    LUT[i * 3] = a[1] + (b[1] - a[1]) * u;
    LUT[i * 3 + 1] = a[2] + (b[2] - a[2]) * u;
    LUT[i * 3 + 2] = a[3] + (b[3] - a[3]) * u;
  }
})();

// exp(-d2 / 2) for d2 from 0 to 7.4
const GL = 400, GS = GL / 7.4;
const GLUT = new Float32Array(GL + 2);
for (let i = 0; i <= GL + 1; i++) GLUT[i] = exp(-0.5 * i / GS);

// ---- hue turned about the grey axis (YIQ rotation) ---------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}

function gauss() {
  const u = Math.random() + 1e-9, v = Math.random();
  return sqrt(-2 * Math.log(u)) * cos(TAU * v);
}
const sstep = (v) => { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };

function clampKnobs(kv) {
  return [cl(+kv[0] || 0, 0, 1), cl(isFinite(kv[1]) ? kv[1] : 2, 0.5, 4), cl(+kv[2] || 0, -1, 1), cl(isFinite(kv[3]) ? kv[3] : 0.06, 0, 1)];
}

// ---- the pan ---------------------------------------------------------------------
function panVel(st) {
  const rt = st.rt;
  const sp = 0.74 * (0.75 + 0.25 * sin(rt * 0.0613 + 1.3));
  const ang = 1.5708 + 1.1 * sin(rt * 0.0237 + 0.4) + 0.6 * sin(rt * 0.0571 + 2.1);
  st.vpx = sp * cos(ang);
  st.vpy = sp * sin(ang);
}

// ---- galaxies --------------------------------------------------------------------
function placeGalaxy(st, g) {
  let bx = 0, by = 0, bd = -1;
  for (let t = 0; t < 8; t++) {
    const x = SX0 + Math.random() * SWID, y = SY0 + Math.random() * SHEI;
    let md = 1e9;
    for (let j = 0; j < NG; j++) {
      const o = st.gal[j];
      if (o === g) continue;
      let dx = abs(o.x - x), dy = abs(o.y - y);
      if (dx > SWID / 2) dx = SWID - dx;
      if (dy > SHEI / 2) dy = SHEI - dy;
      const d = dx * dx + dy * dy;
      if (d < md) md = d;
    }
    if (md > bd) { bd = md; bx = x; by = y; }
  }
  g.x = bx; g.y = by;
  let pop = 2;
  const r = Math.random();
  if (r < POP[0].share) pop = 0; else if (r < POP[0].share + POP[1].share) pop = 1;
  g.pop = pop;
  let er, ei;
  for (;;) {
    er = 0.25 * gauss(); ei = 0.25 * gauss();
    if (er * er + ei * ei < 0.49) break;
  }
  g.esr = er; g.esi = ei;
  g.sz = 0.82 + 0.45 * Math.random();
  const p = POP[pop];
  const mix = Math.random();
  g.cr = (p.c[0] + (p.c2[0] - p.c[0]) * mix) / 255;
  g.cg = (p.c[1] + (p.c2[1] - p.c[1]) * mix) / 255;
  g.cb = (p.c[2] + (p.c2[2] - p.c[2]) * mix) / 255;
  g.pk = p.peak * (0.8 + 0.26 * Math.random());
  g.life = 35 + 75 * Math.random();
  g.age = 0;
  g.al = 0;
}

function initGalaxies(st) {
  const gal = [];
  for (let i = 0; i < NG; i++) {
    gal.push({ x: -999, y: -999, pop: 2, esr: 0, esi: 0, sz: 1, cr: 0, cg: 0, cb: 0, pk: 0.8, life: 60, age: 0, al: 0,
      er: 0, ei: 0, sa: 1, sb: 1, c: 1, s: 0, mu: 1, vis: false });
  }
  st.gal = gal;
  for (let i = 0; i < NG; i++) {
    placeGalaxy(st, gal[i]);
    gal[i].age = Math.random() * gal[i].life;
  }
}

// ---- halos -----------------------------------------------------------------------
function spawnHalo(st, init, slot) {
  const h = { x: 0, y: 0, ux: 0, uy: 0, m: 0.65 + 0.6 * Math.random(), mt: 0, f: 0, age: 0, life: 120 + 120 * Math.random(),
    into: null, ex: 0, ey: 0, te: 0 };
  h.mt = h.m;
  const a = Math.random() * TAU, sp = 0.12 + 0.28 * Math.random();
  h.ux = sp * cos(a); h.uy = sp * sin(a);
  if (init) {
    const P = [[19, 30], [46, 68], [22, 105]][slot];
    h.x = P[0] + (Math.random() - 0.5) * 12; h.y = P[1] + (Math.random() - 0.5) * 14;
    h.age = 30 + 30 * Math.random(); h.f = 1;
    h.life = h.age + 70 + 90 * Math.random();
  } else {
    const dstar = 46 * (1 - 0.7 * st.ks[3]);
    let best = null, bs = -1e9;
    for (let t = 0; t < 12; t++) {
      // a point on the ring 4 to 18 LED outside the panel, on the upstream side of the pan
      let x, y, k = 0;
      do {
        const side = Math.random() * (W + H) * 2;
        if (side < W) { x = side; y = -1; }
        else if (side < W + H) { x = W + 1; y = side - W; }
        else if (side < 2 * W + H) { x = side - W - H; y = H + 1; }
        else { x = -1; y = side - 2 * W - H; }
        const dx = x - W / 2, dy = y - H / 2;
        const l = sqrt(dx * dx + dy * dy) + 1e-6;
        const o = 4 + 14 * Math.random();
        x += dx / l * o; y += dy / l * o;
        k++;
      } while ((x - W / 2) * st.vpx + (y - H / 2) * st.vpy > 0 && k < 6);
      let md = 1e9;
      for (const o of st.halos) {
        const d = sqrt((o.x - x) * (o.x - x) + (o.y - y) * (o.y - y));
        if (d < md) md = d;
      }
      const score = -abs(md - dstar) + Math.random() * 6;
      if (score > bs) { bs = score; best = [x, y]; }
    }
    h.x = best[0]; h.y = best[1];
    // head for a point inside the panel
    const tx = 12 + 40 * Math.random() - h.x, ty = 20 + 88 * Math.random() - h.y;
    const tl = sqrt(tx * tx + ty * ty) + 1e-6;
    const s2 = 0.18 + 0.2 * Math.random();
    h.ux = tx / tl * s2; h.uy = ty / tl * s2;
  }
  st.halos.push(h);
}

function haloStep(st, d) {
  const hs = st.halos;
  const k4 = st.ks[3];
  const sep = 1 - 0.62 * k4;
  // effective positions: pulled towards the halos' centre of mass and the middle of the panel, by the Merger knob
  let cx = 0, cy = 0, cm = 0;
  for (const h of hs) if (!h.into) { cx += h.m * h.x; cy += h.m * h.y; cm += h.m; }
  if (cm > 0) { cx /= cm; cy /= cm; } else { cx = W / 2; cy = H / 2; }
  const px = 0.5 * cx + 0.5 * (W / 2), py = 0.5 * cy + 0.5 * (H / 2);
  for (const h of hs) { h.ex = px + (h.x - px) * sep; h.ey = py + (h.y - py) * sep; }

  const G = 85 * k4 * k4;
  const damp = exp(-d * (0.012 + 0.03 * k4));
  const ar = 1 - exp(-d / 2.5);
  const ps = 1 - 0.55 * k4;                     // a heavy merger holds still against the sliding sky
  for (const h of hs) {
    h.age += d;
    if (h.into) {
      const b = h.into;
      h.x += (b.x - h.x) * (1 - exp(-d / 2.2)); h.y += (b.y - h.y) * (1 - exp(-d / 2.2));
    } else if (G > 0.01) {
      let ax = 0, ay = 0;
      for (const o of hs) {
        if (o === h || o.into) continue;
        const dx = o.x - h.x, dy = o.y - h.y;
        const r2 = dx * dx + dy * dy + 256;
        const f = G * o.m / (r2 * sqrt(r2));
        ax += dx * f; ay += dy * f;
      }
      h.ux += ax * d; h.uy += ay * d;
    }
    h.ux *= damp; h.uy *= damp;
    const sp = sqrt(h.ux * h.ux + h.uy * h.uy);
    if (sp > 1.1) { h.ux *= 1.1 / sp; h.uy *= 1.1 / sp; }
    h.x += (st.vpx * ps + h.ux) * d; h.y += (st.vpy * ps + h.uy) * d;
    h.m += (h.mt - h.m) * ar;
    // fade: up to 1 while it lives, down when it is old, absorbed or far out
    const far = h.x < -40 || h.x > W + 40 || h.y < -40 || h.y > H + 40;
    const live = h.age < h.life && !h.into && !far;
    if (live) h.f = Math.min(1, h.f + d / HFADE); else h.f = Math.max(0, h.f - d / HFADE);
  }
  // mergers
  for (let i = 0; i < hs.length; i++) {
    const a = hs[i];
    if (a.into) continue;
    for (let j = i + 1; j < hs.length; j++) {
      const b = hs[j];
      if (b.into) continue;
      const dx = a.ex - b.ex, dy = a.ey - b.ey;
      const rm = 0.32 * st.T * (a.m + b.m) + 2;
      if (dx * dx + dy * dy < rm * rm && a.f > 0.5 && b.f > 0.5) {
        const big = a.mt >= b.mt ? a : b, small = big === a ? b : a;
        const ms = big.mt + small.mt;
        big.ux = (big.ux * big.mt + small.ux * small.mt) / ms;
        big.uy = (big.uy * big.mt + small.uy * small.mt) / ms;
        big.mt = Math.min(1.5, big.mt + 0.7 * small.mt);
        big.life = Math.max(big.life, big.age + 24);
        small.into = big; small.mt = 0;
      }
    }
  }
  // the dead
  for (let i = hs.length - 1; i >= 0; i--) {
    const h = hs[i];
    if ((h.f <= 0 && h.age > 4 && (h.age >= h.life || h.into || h.x < -40 || h.x > W + 40 || h.y < -40 || h.y > H + 40)) || (h.into && h.m < 0.03)) hs.splice(i, 1);
  }
  // births
  let cnt = 0;
  for (const h of hs) if (!h.into && h.age < h.life && h.x > -6 && h.x < W + 6 && h.y > -6 && h.y < H + 6) cnt++;
  const target = sin(st.rt * 0.0211 + 0.7) + sin(st.rt * 0.0347 + 3.1) > -1.1 ? 3 : 2;
  st.sinceBirth += d;
  if (cnt < target && st.sinceBirth > 8) { spawnHalo(st, false, 0); st.sinceBirth = 0; }
  for (const h of hs) h.te = st.T * h.m * (h.f * h.f * (3 - 2 * h.f));
}

// ---- the lens ------------------------------------------------------------------
// shear and convergence of all halos at (x, y), in units of a far source
let GR = 0, GI = 0, KA = 0;
function lensAt(st, x, y) {
  let gr = 0, gi = 0, ka = 0;
  const hs = st.halos;
  for (let n = 0; n < hs.length; n++) {
    const h = hs[n];
    const te = h.te;
    if (te < 0.05) continue;
    const dx = x - h.ex, dy = y - h.ey;
    const r2 = dx * dx + dy * dy;
    const rc = 0.15 * te + 1;
    const s = sqrt(r2 + rc * rc);
    const q = 1 + s * s * IRT2;
    ka += te / (2 * s * q);
    if (r2 > 1e-6) {
      // mean kappa inside r, from the mass of kappa = theta_E / (2 s (1 + s^2 / rt^2)): atan of a difference, safe at small r
      const z = r2 / ((s + rc) * RT * (1 + s * rc * IRT2));
      const kb = te * (z < 1e-3 ? 1 : Math.atan(z) / z) / ((s + rc) * (1 + s * rc * IRT2));
      const gt = kb - te / (2 * s * q);
      gr -= gt * (dx * dx - dy * dy) / r2;
      gi -= gt * 2 * dx * dy / r2;
    }
  }
  GR = gr; GI = gi; KA = ka;
}

function shapeGalaxies(st, d) {
  const gal = st.gal;
  for (let i = 0; i < NG; i++) {
    const g = gal[i];
    g.x += st.vpx * d; g.y += st.vpy * d;
    if (g.x < SX0) g.x += SWID; else if (g.x >= SX1) g.x -= SWID;
    if (g.y < SY0) g.y += SHEI; else if (g.y >= SY1) g.y -= SHEI;
    g.age += d;
    if (g.age >= g.life) placeGalaxy(st, g);
    g.al = sstep(g.age / FIN) * sstep((g.life - g.age) / FOUT);
    // quick test for being near the panel at all
    g.vis = g.al > 0.01;
    if (!g.vis) continue;
    const beta = POP[g.pop].beta;
    let er = g.esr, ei = g.esi, mu = 1;
    if (beta > 0) {
      lensAt(st, g.x, g.y);
      const kb = beta * KA, grb = beta * GR, gib = beta * GI;
      let den = 1 - kb;
      if (abs(den) < 0.03) den = den < 0 ? -0.03 : 0.03;
      const gr = grb / den, gi = gib / den;
      const g2 = gr * gr + gi * gi;
      let nr, ni, dr, di;
      if (g2 < 1) {
        nr = er + gr; ni = ei + gi;
        dr = 1 + gr * er + gi * ei; di = gr * ei - gi * er;
      } else {
        nr = 1 + gr * er + gi * ei; ni = gi * er - gr * ei;
        dr = er + gr; di = -(ei + gi);
      }
      const dd = dr * dr + di * di + 1e-9;
      er = (nr * dr + ni * di) / dd;
      ei = (ni * dr - nr * di) / dd;
      mu = 1 / Math.max(0.3, abs(den * den - (grb * grb + gib * gib)));
      if (mu > 3.2) mu = 3.2;
    }
    g.er = er; g.ei = ei;
    let em = sqrt(er * er + ei * ei);
    const psi = 0.5 * atan2(ei, er);
    if (em > EMAX) em = EMAX;
    const L = (1 + em) / (1 - em);
    const sg = POP[g.pop].size * g.sz * sqrt(pow(mu, 0.7));
    let sa = sg * sqrt(L), sb = sg / sqrt(L);
    if (sb < 0.78) { sa *= 0.78 / sb; sb = 0.78; }
    if (sa > 4.6) sa = 4.6;
    g.sa = sa; g.sb = sb; g.c = cos(psi); g.s = sin(psi); g.mu = mu;
  }
}

// ---- the mass map: aperture mass at the nodes -------------------------------------------
function massMap(st) {
  const gal = st.gal;
  const thap = 14 * exp(0.45 * st.ks[2]);
  st.thap = thap;
  const t2 = thap * thap;
  // gather what can count
  let n = 0;
  const gx = st.cx, gy = st.cy, ge = st.ce, gf = st.cf, gw = st.cw;
  for (let i = 0; i < NG; i++) {
    const g = gal[i];
    if (!g.vis) continue;
    gx[n] = g.x; gy[n] = g.y; ge[n] = g.er; gf[n] = g.ei; gw[n] = g.al; n++;
  }
  const norm = 6 / (PI * t2 * NBAR);
  const mref = 5.0 / thap;
  const nm = st.nodes;
  for (let j = 0; j < NYN; j++) {
    const y = j * NODE;
    for (let i = 0; i < NXN; i++) {
      const x = i * NODE;
      let s = 0;
      for (let k = 0; k < n; k++) {
        const dx = gx[k] - x;
        if (dx > thap || dx < -thap) continue;
        const dy = gy[k] - y;
        if (dy > thap || dy < -thap) continue;
        const r2 = dx * dx + dy * dy;
        if (r2 >= t2 || r2 < 1e-6) continue;
        const q = r2 / t2;
        const et = -(ge[k] * (dx * dx - dy * dy) + gf[k] * 2 * dx * dy) / r2;
        s += gw[k] * q * (1 - q) * et;
      }
      nm[j * NXN + i] = s * norm / mref;
    }
  }
}

// ---- state ----------------------------------------------------------------------
function initState(k) {
  const st = {
    k, ks: k.slice(), rt: 0, hue: -9, vpx: 0, vpy: 0.5, frame: 0, sinceBirth: 0, thap: 14, T: 12,
    gal: null, halos: [],
    nodes: new Float32Array(NXN * NYN),
    cx: new Float32Array(NG), cy: new Float32Array(NG), ce: new Float32Array(NG), cf: new Float32Array(NG), cw: new Float32Array(NG),
    buf: new Float32Array(W * H * 3),
    pw: [],
  };
  for (let i = 0; i < 3; i++) st.pw.push(Math.random() * TAU);
  panVel(st);
  initGalaxies(st);
  for (let i = 0; i < 3; i++) spawnHalo(st, true, i);
  st.T = 3 + 4.2 * st.ks[1];
  haloStep(st, 0);
  shapeGalaxies(st, 0);
  massMap(st);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(clampKnobs(kv)));
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.rt += d;
  st.T = 3 + 4.2 * st.ks[1];
  panVel(st);
  haloStep(st, d);
  shapeGalaxies(st, d);
  st.frame++;
  if ((st.frame & 1) === 0) massMap(st);
}

// ---- drawing ---------------------------------------------------------------------
function put(display, x, y, r, g, b) {
  const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
  if (m > CAP) { const s = CAP / m; r *= s; g *= s; b *= s; }
  display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
}

function knee(v) {
  if (v < 0) return 0;
  if (v < 168) return v;
  return 168 + 28 * (1 - exp(-(v - 168) / 28));
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const rt = st.rt, pw = st.pw;
  const smk = st.ks[2];
  const u = (smk + 1) / 2;
  const wmap = pow(u, 0.65);
  const gain = 1 - 0.5 * cl(smk, 0, 1);
  const nodes = st.nodes, buf = st.buf;

  // ground: haze under the mass map
  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) / NODE, jy = floor(gy), fy = gy - jy;
    const j0 = jy * NXN, j1 = (jy + 1 < NYN ? jy + 1 : jy) * NXN;
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) / NODE, ix = floor(gx), fx = gx - ix;
      const ix1 = ix + 1 < NXN ? ix + 1 : ix;
      const v0 = nodes[j0 + ix] * (1 - fx) + nodes[j0 + ix1] * fx;
      const v1 = nodes[j1 + ix] * (1 - fx) + nodes[j1 + ix1] * fx;
      const v = v0 * (1 - fy) + v1 * fy;
      const mm = v > 0 ? 1 - exp(-1.2 * pow(v, 1.4)) : 0;
      const m0 = 0.13 +
        0.05 * sin(TAU * (rt / 97 + x / 110 + y / 160) + pw[0]) +
        0.045 * sin(TAU * (rt / 151 - x / 80 + y / 230) + pw[1]) +
        0.04 * sin(TAU * (rt / 233 + x / 65 - y / 120) + pw[2]);
      const m = cl(m0 + 1.1 * wmap * mm, 0, 1);
      const li = ((m * NL) | 0) * 3;
      const p = (y * W + x) * 3;
      buf[p] = LUT[li]; buf[p + 1] = LUT[li + 1]; buf[p + 2] = LUT[li + 2];
    }
  }

  // galaxies, added on top
  const gal = st.gal;
  for (let i = 0; i < NG; i++) {
    const g = gal[i];
    if (!g.vis) continue;
    const sa = g.sa, sb = g.sb, c = g.c, s = g.s;
    const ex = 2.7 * sqrt(sa * sa * c * c + sb * sb * s * s);
    const ey = 2.7 * sqrt(sa * sa * s * s + sb * sb * c * c);
    if (g.x + ex < 0 || g.x - ex > W || g.y + ey < 0 || g.y - ey > H) continue;
    const x0 = Math.max(0, floor(g.x - ex)), x1 = Math.min(W - 1, floor(g.x + ex));
    const y0 = Math.max(0, floor(g.y - ey)), y1 = Math.min(H - 1, floor(g.y + ey));
    const pop = POP[g.pop];
    // drawn over the ground, not added to it, so sand stays sand on the violet; the Smoothing knob turns the crowd down towards the glow
    const op = 0.9 * g.al * gain;
    const cr = 255 * g.cr * g.pk, cg = 255 * g.cg * g.pk, cb = 255 * g.cb * g.pk;
    const opc = op * pop.core * (1 + 0.1 * (g.mu - 1));
    const isa = 1 / sa, isb = 1 / sb;
    // the bulge is rounder than the disk: a round core of about half the mean size, so a stretched galaxy keeps a bright blob in it
    const sc = Math.max(0.7, 0.55 * sqrt(sa * sb)), isc = 1 / (sc * sc);
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - g.y;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - g.x;
        const uu = (dx * c + dy * s) * isa, vv = (-dx * s + dy * c) * isb;
        const d2 = uu * uu + vv * vv;
        if (d2 >= 7.3) continue;
        const i1 = GLUT[(d2 * GS) | 0];
        const p = (y * W + x) * 3;
        const w = op * i1;
        buf[p] += (cr - buf[p]) * w; buf[p + 1] += (cg - buf[p + 1]) * w; buf[p + 2] += (cb - buf[p + 2]) * w;
        const dc = (dx * dx + dy * dy) * isc;
        if (dc < 7.3) {
          const wc = opc * GLUT[(dc * GS) | 0] * i1;
          buf[p] += (CORE_COL[0] - buf[p]) * wc; buf[p + 1] += (CORE_COL[1] - buf[p + 1]) * wc; buf[p + 2] += (CORE_COL[2] - buf[p + 2]) * wc;
        }
      }
    }
  }

  // out, with the hue turned
  if (abs(st.ks[0] - st.hue) > 0.002) { setHue(st.ks[0]); st.hue = st.ks[0]; }
  const rot = st.ks[0] > 0.002;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let r = knee(buf[p]), g = knee(buf[p + 1]), b = knee(buf[p + 2]);
      if (rot) {
        const r2 = m00 * r + m01 * g + m02 * b, g2 = m10 * r + m11 * g + m12 * b, b2 = m20 * r + m21 * g + m22 * b;
        r = r2 < 0 ? 0 : r2; g = g2 < 0 ? 0 : g2; b = b2 < 0 ? 0 : b2;
      }
      put(display, x, y, r, g, b);
    }
  }
}
