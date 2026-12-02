// ===== Patternflow pattern =====
// Title:   Walker Racetrack
// Family:  domainwall
// Idea:    Eight nanowires stand side by side carrying teal and crimson magnetic domains, and every domain wall is a glowing bead racing down its wire under a drive that grows from the left strand to the right: below the Walker threshold a bead glides at one steady colour, above it the colour spins through the rainbow while the speed sloshes and the mean speed falls.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the 180 degree domain wall profile theta = 2 atan exp((y - q) / Delta) (L. D. Landau and E. M. Lifshitz 1935, from memory), the one-dimensional collective-coordinate model of a driven wall with its tilt angle phi and the Walker breakdown threshold H_W = alpha H_K / 2 (L. R. Walker, reported in J. F. Dillon 1963; N. L. Schryer and L. R. Walker 1974, from memory), domain walls in magnetic nanowires (A. Mougin, M. Cormier, J. P. Adam, P. J. Metaxas and J. Ferre 2007, from memory), racetrack memory (S. S. P. Parkin, M. Hayashi and L. Thomas 2008); simplified: every wall is driven down whatever its polarity, the wall width breathes with sin^2 phi for the eye only, the drive is a slowly wandering number per strand rather than a field or current
// Round:   326
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drive=0..4, Damping=-1..1, Bits=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the two domain colours and the bead colour wheel together; at 0 the domains are deep teal and dark crimson and a calm bead is amber to lime, with the wheel turning round from there.
// Knob 2: Drive. 0 to 4, opening at 2. Scales the drive on every strand at once, 0.45 times the opening ladder at 0 and 2.4 times at 4; at 0 the strands are all below the threshold bar the last one now and then and every bead glides, slowly, at 4 six strands are past it and boil.
// Knob 3: Damping. -1 to 1, opening at 0. The damping alpha from 0.09 at -1 through 0.3 to 0.96 at 1: the threshold H_W grows with it, so at -1 seven strands are past it and the beads spin fast while the mean speed drops, at 1 every strand is below it and the beads glide with a slow, steady colour.
// Knob 4: Bits. 0 to 1, opening at 0.06. How often a new wall is written at the top of a strand: domain length from 44 LED at 0 down to 18 LED at 1, each one drawn between 0.45 and 1.55 of that, so low gives long calm domains and high a close train of beads.
//
// The model. A wall is summed up by its position q along the wire and the tilt phi of its moment
// out of the wire's plane, with the one-dimensional equations
//   (1 + a^2) dphi/dt = w (c - a sin 2phi)           c = gamma H / (gamma H_K / 2)
//   (1 + a^2) (dq/dt) / D = w (a c + sin 2phi)       w = gamma H_K / 2, a the damping alpha, D the wall width
// which in the drive over the threshold h = H / H_W = c / a read
//   dphi/dt = Om (h - sin 2phi),  Om = a w / (1 + a^2),   dq/dt = D (Om / a) (a^2 h + sin 2phi).
// Below h = 1 the tilt settles at phi = asin(h) / 2 and the wall runs at D w h, proportional to the
// drive. Above it phi never settles: it circles with period pi / (Om sqrt(h^2 - 1)), the wall goes
// forward and back inside each turn, and its mean speed falls to (D Om / a) ((1 + a^2) h - sqrt(h^2 - 1)).
// The wall speed therefore peaks at h = 1 and drops beyond it, the Walker breakdown.
// Here w = 8 per second and D = 2.2 LED, and the bead's colour turns once round the wheel per turn
// of 2 phi. At the opening (a = 0.3) the eight strands run at 5, 7, 9, 12 and 15 LED/s below the
// threshold and at 10, 8 and 7 LED/s above it, and the three past it turn their colour 0.5, 0.9
// and 1.5 times a second.
// Eight strands have drive ladders h = 0.25 x 8.8^(k/7) at the opening, each wandering a few percent
// on two periods of its own, so a strand near the threshold crosses it now and then. Each strand
// writes a wall at its top whenever the last one has run a randomly drawn domain length (18 to 65 LED
// at the opening) and loses them off the bottom; every wall has its own phi, speed and width, and
// none of the strands knows about another.
// Domain colour comes from the wall profile m = tanh((q - y) / D) between teal and crimson, with a
// blue-violet in between; the bead is the in-plane part of the wall, sech(r)^1.1 with r the
// distance from the wall's centre in wall widths, in the colour wheel at phi. Simplified: polarity only decides which colour sits above a wall, because in
// a racetrack all walls are pushed the same way; the wall width D(phi) = D / sqrt(1 + 0.9 sin^2 phi)
// breathes in the picture but not in the equations of motion; a floor of 0.15 on h keeps the slowest
// strand creeping when Drive is at 0.

const W = 64, H = 128;
const { floor, abs, exp, sqrt, sin, cos, min, max, tanh, PI, ceil } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();

const NS = 8; // strands
const PITCH = 8; // LED per strand including the 1 LED gap
const WIRE = 7; // LED a strand is wide
const OMK = 8; // gamma H_K / 2, per second
const DELTA = 2.2; // wall width, LED
const A0 = 0.3; // the damping at the opening
const GAP_MIN = 13; // closest two walls of a strand may come, LED
const TOP = -9; // where a new wall is written, above the panel
const OPEN = [0, 2, 0, 0.06];

// ---- colour --------------------------------------------------------------------------------
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  let r, g, b;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q;
  }
  out[0] = r * 255; out[1] = g * 255; out[2] = b * 255;
}
const TEAL = 0.48, CRIMSON = 0.965; // domain hues at Hue = 0
const BEAD0 = 0.02; // the bead wheel at phi = 0, Hue = 0
const DOM_V = 0.25; // a domain's brightness, about level 70

// ---- knobs ---------------------------------------------------------------------------------
function knobs(kv) {
  const k = (i, a, b, d) => cl(kv[i] === undefined || kv[i] === null || isNaN(+kv[i]) ? d : +kv[i], a, b);
  const hue = k(0, 0, 1, 0), dr = k(1, 0, 4, 2), da = k(2, -1, 1, 0), bits = k(3, 0, 1, 0.06);
  return {
    hue,
    drive: 0.45 * Math.pow(5.3, dr / 4),
    alpha: A0 * Math.pow(3.2, da),
    len: 44 * Math.pow(0.4, bits),
  };
}

// ---- strands and walls ----------------------------------------------------------------------
function newDom(m) {
  return { m, v: 0.82 + 0.36 * rnd(), j: (rnd() - 0.5) * 0.05 };
}
function newWall(q, h) {
  const w = {
    q,
    phi: h < 1 ? 0.5 * Math.asin(h) : PI * rnd(),
    dl: 1.95 + 0.5 * rnd(), // its own width
    fs: 0.94 + 0.12 * rnd(), // its own mobility
    fo: 0.9 + 0.2 * rnd(), // its own precession rate
    sw: 1, // width breathing, set per frame
  };
  return w;
}
function lenDraw() {
  return 0.45 + 1.1 * rnd();
}
function driveOf(S, kn, t) {
  const dr = exp(0.12 * sin((TAU * t) / S.p1 + S.a1) + 0.07 * sin((TAU * t) / S.p2 + S.a2));
  const h = S.b * kn.drive * dr * (A0 / kn.alpha);
  return sqrt(h * h + 0.0225);
}
function initStrand(k, kn) {
  const S = {
    k,
    b: 0.25 * Math.pow(8.8, k / 7) * (0.94 + 0.12 * rnd()),
    p1: 37 + 34 * rnd(), a1: TAU * rnd(),
    p2: 83 + 60 * rnd(), a2: TAU * rnd(),
    walls: [], doms: [], pf: lenDraw(), h: 1,
  };
  S.h = driveOf(S, kn, 0);
  let m = rnd() < 0.5 ? 1 : -1;
  S.doms.push(newDom(m));
  let y = TOP - 4 + kn.len * lenDraw() * rnd();
  // walls down the strand until one is past the bottom
  for (let n = 0; y < H + 12 && n < 24; n++) {
    S.walls.push(newWall(y, S.h));
    m = -m;
    S.doms.push(newDom(m));
    y += max(GAP_MIN + 2, kn.len * lenDraw());
  }
  return S;
}
function initState(kn) {
  const st = { t: 0, ss: [], kn };
  for (let k = 0; k < NS; k++) st.ss.push(initStrand(k, kn));
  return st;
}

function stepStrand(S, kn, dt) {
  const al = kn.alpha, h = S.h;
  const om = (al * OMK) / (1 + al * al), vq = (DELTA * OMK) / (1 + al * al), a2h = al * al * h;
  const ws = S.walls;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    // midpoint step of the two equations
    const k1 = om * w.fo * (h - sin(2 * w.phi));
    const pm = w.phi + 0.5 * dt * k1;
    const s2 = sin(2 * pm);
    w.phi += dt * om * w.fo * (h - s2);
    if (w.phi >= PI) w.phi -= PI;
    else if (w.phi < 0) w.phi += PI;
    w.q += dt * vq * w.fs * (a2h + s2);
  }
  // walls repel: one may not come closer than GAP_MIN to the wall below it
  for (let i = ws.length - 2; i >= 0; i--) if (ws[i].q > ws[i + 1].q - GAP_MIN) ws[i].q = ws[i + 1].q - GAP_MIN;
  // off the bottom
  while (ws.length && ws[ws.length - 1].q > H + 12) {
    ws.pop();
    S.doms.pop();
  }
  // write at the top once the last wall has run its domain length
  const need = max(GAP_MIN + 1, kn.len * S.pf);
  if (!ws.length || ws[0].q - TOP >= need) {
    ws.unshift(newWall(TOP, h));
    S.doms.unshift(newDom(-S.doms[0].m));
    S.pf = lenDraw();
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  const d = cl(dt || 0, 0, 0.1);
  if (d <= 0) return;
  const n = max(1, ceil(d / (1 / 90) - 1e-6)), sub = d / n;
  for (let s = 0; s < n; s++) {
    st.t += sub;
    for (const S of st.ss) {
      S.h = driveOf(S, kn, st.t);
      stepStrand(S, kn, sub);
    }
  }
}

// ---- drawing -------------------------------------------------------------------------------
const dom = [0, 0, 0], bead = [0, 0, 0];
const SHADE = new Float32Array(WIRE);
for (let x = 0; x < WIRE; x++) {
  const d = (x - 3) / 3.5;
  SHADE[x] = 0.3 + 0.7 * Math.pow(1 - d * d, 0.6);
}
const DX2 = new Float32Array(WIRE); // squared sideways distance of a bead's rim, in wall widths
for (let x = 0; x < WIRE; x++) DX2[x] = (0.42 * (x - 3)) * (0.42 * (x - 3));

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, hue = st.kn.hue;
  for (let k = 0; k < NS; k++) {
    const S = st.ss[k], ws = S.walls, ds = S.doms, n = ws.length;
    const x0 = k * PITCH;
    for (let i = 0; i < n; i++) {
      const sp = sin(ws[i].phi);
      ws[i].sw = 1 / sqrt(1 + 0.9 * sp * sp);
    }
    let j = 0;
    for (let y = 0; y < H; y++) {
      let u = 0, above = ds[0], below = ds[0], sg = 0;
      if (n) {
        while (j + 1 < n && abs(ws[j + 1].q - y) < abs(ws[j].q - y)) j++;
        const wj = ws[j];
        u = (y - wj.q) / (wj.dl * wj.sw);
        above = ds[j];
        below = ds[j + 1];
        const th = tanh(u);
        sg = 0.5 + 0.5 * th; // how much of the domain below
        // domain colour: m runs +1 (teal) to -1 (crimson) across the wall
        const m = above.m * (1 - sg) + below.m * sg;
        const sp2 = (1 - m) * 0.5;
        const v = (above.v * (1 - sg) + below.v * sg) * DOM_V;
        const hj = above.j * (1 - sg) + below.j * sg;
        hsv(TEAL + (CRIMSON - TEAL) * sp2 + hj + hue, 0.92, v, dom);
        hsv(BEAD0 + wj.phi / PI + hue, 0.9 - 0.12 / Math.cosh(u), 1, bead);
      } else {
        hsv((ds[0].m > 0 ? TEAL : CRIMSON) + ds[0].j + hue, 0.92, ds[0].v * DOM_V, dom);
      }
      for (let x = 0; x < WIRE; x++) {
        const sh = SHADE[x];
        // the bead is round: it fades towards the wire's sides as well as along it
        const wx = n ? Math.pow(1 / Math.cosh(sqrt(u * u + DX2[x])), 1.1) : 0;
        const r = dom[0] * sh * (1 - wx) + bead[0] * wx;
        const g = dom[1] * sh * (1 - wx) + bead[1] * wx;
        const b = dom[2] * sh * (1 - wx) + bead[2] * wx;
        display.setPixel(x0 + x, y, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
      }
      display.setPixel(x0 + WIRE, y, 0, 0, 0);
    }
  }
}
