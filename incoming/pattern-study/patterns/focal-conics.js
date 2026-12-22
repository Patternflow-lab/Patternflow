// ===== Patternflow pattern =====
// Title:   Focal Conics
// Family:  liquidcrystal
// Idea:    The texture of a smectic-A liquid-crystal film between crossed polarisers, a close-packed mosaic of focal conic domains, each a fan of curved dark extinction brushes over arcs of Michel-Levy interference colour, bounded by thin bright seams, whose cells drift, grow, shrink and hand territory to their neighbours for ever while the polariser angle turns every brush.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: focal conic domains and the fan texture of smectic liquid crystals (Georges Friedel, 1922, from memory), layers folded into Dupin cyclides round an ellipse and its hyperbola (Charles Dupin, 1822, from memory), the interference colour chart (Auguste Michel-Levy and Alfred Lacroix, 1888), power diagram cells (Franz Aurenhammer, 1987, from memory), pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Retardation=0..1, Polariser=0..2.4, Size=-1..1, Form=-0.6..1
//
// Knob 1: Retardation. 0 to 1, opening at 0. How far along the Michel-Levy chart the film sits: the base retardation of the whole film is 215 nm at 0 and 1015 nm at 1, and every domain adds its own offset of -70 to +110 nm and the 250 to 420 nm that its tilt gives it from the apex outward. At 0 the domains run from gold through orange to red, magenta and a little blue; at 0.25 they are red and violet; near 0.5 blue and green; at 1 green with pink and violet. The gain comes down by 22 percent over the knob, because the second-order greens and pinks are brighter than the first-order golds.
// Knob 2: Polariser. 0 to 2.4 rad, opening at 2. The angle of the crossed polarisers. Every brush is where the director lines up with a polariser, so the whole texture turns its dark bands round the apexes and the foci as the knob goes, and 0.79 swaps every dark brush for the bright place beside it while 1.57 gives the same brushes back. A slow drift of up to 0.44 rad on three periods of 146 s, 367 s and 674 s rides on it, so the brushes sweep even with the hand off.
// Knob 3: Size. -1 to 1, opening at 0. How wide a domain is: 13.4 LEDs across at -1 (53 domains on the panel), 20 at 0 (24 domains) and 28 at 1 (12 domains), counted flat to flat across a hexagon. A turn makes domains nucleate and others shrink away at up to 25 a second until the count has caught up, and cells grow and shrink about twice as fast meanwhile.
// Knob 4: Form. -0.6 to 1, opening at 0.06. The share of domains that are in the ring form (the Dupin cyclide, an ellipse and its hyperbola) and not the fan form (the degenerate cyclide, a circle and a line): 0 at -0.6, 39 percent at 0.06 and 100 percent at 1. A fan is a wedge cut from a radial aster, a few straight dark brushes spreading from an apex that sits at the domain's edge, with arcs of colour round the apex. A ring domain has its two cores (the foci) inside, the brushes hook round them, the colour runs in ovals round the pair, and a thin bright ellipse, the focal curve itself, closes round them. Each domain moves from one form to the other over about a fifth of the knob's travel.
//
// The model. The film is a power diagram on a torus of 64 by 128 LEDs, so cells that leave one edge come in at the opposite. Cell i has a seed, a radius r_i (half the mean cell width, times a size factor of 0.82 to 1.25 drawn for it) and a weight, and an LED belongs to the seed with the smallest power distance |p - s_i|^2 - w_i, w_i = r_i^2 (-4 + 5 e) (1 + 0.3 sin(...)), e the cell's growth (0 to 1). Cells of unequal weight have walls that are straight lines nearer the lighter seed, which is Aurenhammer's power diagram, and a cell whose weight falls below -3 r^2 loses its own seed to its neighbours and is gone: that is how a domain vanishes and how one nucleates, as a point at the vertex where there is most room, growing over 8 s. Seeds drift on two slow sines each (periods 30 to 140 s) and a common flow, and push each other apart when they are closer than a hexagonal lattice would put them. Every 80/N seconds, 3.3 s at the opening, the smallest of three old cells starts to shrink (7 s) and a new one is born, so the count holds at N = 8192 / (0.866 S^2) and the film coarsens and re-forms for ever; no state is reset and nothing comes back.
// The optics, which is the physics. Between crossed polarisers a birefringent layer lets through, in each wavelength, sin^2(2 psi) sin^2(pi Gamma / lambda): psi is the angle between the layer's optic axis (the director, the layer normal of the smectic) as seen from above and the polariser, Gamma the retardation. The colour of a retardation is the Michel-Levy chart, which the file builds from 32 wavelengths between 400 and 700 nm and the CIE 1931 colour matching functions (the multi-lobe fit of Wyman, Sloan and Shirley, 2013, from memory), into a table of 0 to 2400 nm. The director field of a focal conic domain is analytic. Every layer normal of a smectic domain runs through the ellipse and its hyperbola, so in the top view the director of a ring domain follows the field of the confocal ellipses, whose angle at z = x + iy (centre and axis at the domain's) is phi = (1/2) arg(z^2 - f^2), f the half-focal length: a half-strength disclination at each focus. When f goes to 0 the ellipse is a circle, the hyperbola a line through its centre, and the field is the radial one of the fan, phi = arg z. That is why the intensity needs no angle: with w = z^2 - f^2, sin(2 (phi - alpha)) is the imaginary part of w e^(i (2 nu - 2 alpha)) over |w|, and a LED costs one square root. The retardation grows with the tilt of the director away from the vertical, which is nil at the focal line, so Gamma rises from the cores outward as u / (u + 0.8 R), u = sqrt|w|, R the domain's radius, and a domain's colours run in order from the apex out.
// Not in the model, drawn for the eye: the power-diagram cells and their birth and death, in place of the polygonal texture's real domain growth; the apex of a fan sitting 0.8 to 1.3 R from its cell's centre, so a cell shows a wedge of the fan, and the apex orbiting that centre at 0.03 to 0.09 rad/s; the axis of a ring turning at 0.03 to 0.1 rad/s; a twist of the director along the radius of up to 0.4 rad per radius (half that in a ring), so straight brushes curve; the fan's circle (the focal curve seen from above) drawn as a thin bright arc and a colour step of 70 nm across it, and the ring's ellipse in the same way, at a third of the strength of the walls; the thin bright walls between domains, which a photograph of the film shows dark or bright as the light falls; a cell's rim dimmed by 18 percent; a fade of the first 2 LEDs round every core and a widening of the brush near it, which keeps it from being a 1-LED line; the table's chroma lifted 1.5 times, half of its white taken out and its brightest channel taken to the 0.45 power; retardations under 340 nm squeezed toward 340 so that the first-order greys and the pale straw, which dims to khaki, do not show; the slow wander of each domain's retardation, +/-45 nm on 24 to 70 s; the soft knee in the brush, smoothstep from 0.03 to 0.42 of sin^2; the wander of the polariser angle; the gain of 0.56, which keeps the panel's mean brightness under 105 of 255; the smoothing of the knobs.

const W = 64, H = 128, NS = 84;
const { sin, cos, sqrt, exp, abs, min, max, floor, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();

// ---- the Michel-Levy colour of a retardation, from 32 wavelengths and the CIE 1931 fit, as display-referred RGB
const NG = 1201, GST = 2; // 0 to 2400 nm in 2 nm steps
const LUT = new Float32Array(NG * 3);
{
  const NWL = 32, wl = [], wt = new Float64Array(NWL * 3);
  const g = (l, m, a, b) => exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2);
  for (let n = 0; n < NWL; n++) {
    const l = 400 + (300 * (n + 0.5)) / NWL;
    wl.push(l);
    const x = 1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const z = 1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8);
    wt[n * 3] = 3.2406 * x - 1.5372 * y - 0.4986 * z;
    wt[n * 3 + 1] = -0.9689 * x + 1.8758 * y + 0.0415 * z;
    wt[n * 3 + 2] = 0.0557 * x - 0.204 * y + 1.057 * z;
  }
  for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let n = 0; n < NWL; n++) s += wt[n * 3 + c];
    for (let n = 0; n < NWL; n++) wt[n * 3 + c] /= s;
  }
  for (let j = 0; j < NG; j++) {
    let r = 0, gg = 0, b = 0;
    for (let n = 0; n < NWL; n++) {
      const s = sin((PI * j * GST) / wl[n]), I = s * s;
      r += wt[n * 3] * I; gg += wt[n * 3 + 1] * I; b += wt[n * 3 + 2] * I;
    }
    r = max(0, r); gg = max(0, gg); b = max(0, b);
    // lift the chroma a little, then keep the brightest channel from sinking: the panel shows a pale grey as dull
    const m = (r + gg + b) / 3, ch = 1.5;
    r = max(0, m + (r - m) * ch); gg = max(0, m + (gg - m) * ch); b = max(0, m + (b - m) * ch);
    // take part of the white out of the pale colours, so that straw is yellow and not khaki when dimmed
    const mn = min(r, gg, b);
    r -= 0.5 * mn; gg -= 0.5 * mn; b -= 0.5 * mn;
    const mx = max(r, gg, b, 1e-6), lum = Math.pow(max(r + 0.5 * mn, gg + 0.5 * mn, b + 0.5 * mn), 0.45);
    LUT[j * 3] = (r / mx) * lum; LUT[j * 3 + 1] = (gg / mx) * lum; LUT[j * 3 + 2] = (b / mx) * lum;
  }
}

function sizeOf(k3) { return 20 * exp((k3 < 0 ? 0.4 : 0.34) * k3); }

export function setup(params) {
  const f = (n) => new Float32Array(n);
  params.s = {
    t: 0, acc: 0, init: false, k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    x: f(NS), y: f(NS), amp: f(NS), age: f(NS), kind: new Uint8Array(NS),
    sf: f(NS), nu: f(NS), wnu: f(NS), be: f(NS), wbe: f(NS), off: f(NS), uu: f(NS), fk: f(NS),
    g0: f(NS), gA: f(NS), gp: f(NS), gw: f(NS), bw: f(NS), bp: f(NS),
    tw: f(NS), ak: f(NS), d1: f(NS), d2: f(NS), dw1: f(NS), dw2: f(NS), dp1: f(NS), dp2: f(NS), dth: f(NS),
    evT: 2, fastT: 0, flowP: rnd(0, TAU), alP: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
    // per frame, for the LEDs
    na: 0, AX: f(NS), AY: f(NS), AW: f(NS),
    TW: f(NS), RI: f(NS), AA: f(NS), Cx: f(NS), Cy: f(NS), F2: f(NS), CN: f(NS), SN: f(NS), CD: f(NS), SD: f(NS), H2: f(NS), GB: f(NS), GA: f(NS),
  };
}

const wrapd = (d, P) => (d > P / 2 ? d - P : d < -P / 2 ? d + P : d);

function nLive(S) { let n = 0; for (let i = 0; i < NS; i++) if (S.kind[i] === 1) n++; return n; }

function spawn(S, aged) {
  let i = 0;
  while (i < NS && S.kind[i] !== 0) i++;
  if (i === NS) return;
  // the place farthest from every cell: of 14 tries, the one with the greatest power distance to the nearest
  let bx = 0, by = 0, bd = -1e9;
  const R2 = (0.5 * sqrt(8192 / (0.866 * max(6, nLive(S)))));
  for (let c = 0; c < 14; c++) {
    const px = rnd(0, W), py = rnd(0, H);
    let m = 1e9;
    for (let j = 0; j < NS; j++) {
      if (S.kind[j] === 0) continue;
      const dx = wrapd(px - S.x[j], W), dy = wrapd(py - S.y[j], H);
      const w = (R2 * S.sf[j]) ** 2 * (-4 + 5 * S.amp[j]);
      const d = dx * dx + dy * dy - w;
      if (d < m) m = d;
    }
    if (m > bd) { bd = m; bx = px; by = py; }
  }
  S.x[i] = bx; S.y[i] = by; S.kind[i] = 1; S.amp[i] = aged ? 1 : 0; S.age[i] = aged ? rnd(8, 90) : 0;
  S.sf[i] = rnd(0.82, 1.25);
  S.nu[i] = rnd(0, TAU); S.wnu[i] = (Math.random() < 0.5 ? -1 : 1) * rnd(0.03, 0.1);
  S.be[i] = rnd(0, TAU); S.wbe[i] = (Math.random() < 0.5 ? -1 : 1) * rnd(0.03, 0.09);
  S.off[i] = rnd(0.8, 1.3); S.uu[i] = Math.random(); S.fk[i] = rnd(0.8, 1.2);
  S.g0[i] = rnd(-70, 110); S.gA[i] = rnd(250, 420); S.gp[i] = rnd(0, TAU); S.gw[i] = TAU / rnd(24, 70);
  S.tw[i] = rnd(-0.4, 0.4); S.ak[i] = rnd(0.85, 1.1); S.bw[i] = TAU / rnd(30, 110); S.bp[i] = rnd(0, TAU);
  S.d1[i] = rnd(0.15, 0.45); S.d2[i] = rnd(0.08, 0.3); S.dw1[i] = TAU / rnd(30, 90); S.dw2[i] = TAU / rnd(50, 140);
  S.dp1[i] = rnd(0, TAU); S.dp2[i] = rnd(0, TAU); S.dth[i] = rnd(0, TAU);
}

function kill(S) {
  // of three live cells not newly born, the one that sits smallest goes
  let best = -1, bs = 9;
  for (let c = 0; c < 3; c++) {
    const i = floor(Math.random() * NS);
    if (S.kind[i] !== 1 || S.age[i] < 18) continue;
    if (S.sf[i] < bs) { bs = S.sf[i]; best = i; }
  }
  if (best >= 0) S.kind[best] = 2;
}

function stepSim(S, dt) {
  const t = (S.t += dt);
  const sd = sizeOf(S.ks[2]);
  const target = cl(Math.round(8192 / (0.866 * sd * sd)), 8, NS - 20);
  const nl = nLive(S);
  S.evT -= dt; S.fastT -= dt;
  if (S.fastT <= 0 && nl !== target) {
    const n = min(3, abs(target - nl));
    for (let q = 0; q < n; q++) { if (nl < target) spawn(S, false); else kill(S); }
    S.fastT = 0.12;
  }
  if (S.evT <= 0) {
    // a swap: one small domain is lost and a new one nucleates where there is most room
    kill(S); spawn(S, false);
    S.evT = (80 / max(8, target)) * rnd(0.6, 1.4);
  }
  // a turn of the Size knob makes cells grow and shrink about twice as fast until the count has caught up
  const quick = abs(target - nl) > 3 ? 2.2 : 1;
  const Seff = sqrt(8192 / (0.866 * max(6, nl)));
  const fx = 0.22 * cos(0.0173 * t + S.flowP), fy = 0.3 * sin(0.0131 * t + S.flowP * 1.7);
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    S.age[i] += dt;
    if (S.kind[i] === 1) S.amp[i] = min(1, S.amp[i] + dt * quick / 8);
    else { S.amp[i] -= dt * quick / 7; if (S.amp[i] <= 0) { S.kind[i] = 0; S.amp[i] = 0; continue; } }
    S.nu[i] += S.wnu[i] * dt; S.be[i] += S.wbe[i] * dt;
    const a = S.d1[i] * sin(S.dw1[i] * t + S.dp1[i]), b = S.d2[i] * sin(S.dw2[i] * t + S.dp2[i]);
    const c = cos(S.dth[i]), s = sin(S.dth[i]);
    S.x[i] += (a * c - b * s + fx) * dt; S.y[i] += (a * s + b * c + fy) * dt;
  }
  // soft repulsion between cells that sit closer than a hexagonal lattice would put them
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    for (let j = i + 1; j < NS; j++) {
      if (S.kind[j] === 0) continue;
      let dx = wrapd(S.x[j] - S.x[i], W), dy = wrapd(S.y[j] - S.y[i], H);
      const d2 = dx * dx + dy * dy, D0 = 0.97 * Seff * 0.5 * (S.sf[i] + S.sf[j]);
      if (d2 >= D0 * D0 || d2 < 1e-6) continue;
      const d = sqrt(d2), push = (D0 - d) * 0.9 * dt * min(S.amp[i], S.amp[j]) * 0.5 / d;
      S.x[i] -= dx * push; S.y[i] -= dy * push; S.x[j] += dx * push; S.y[j] += dy * push;
    }
  }
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    if (S.x[i] < 0) S.x[i] += W; else if (S.x[i] >= W) S.x[i] -= W;
    if (S.y[i] < 0) S.y[i] += H; else if (S.y[i] >= H) S.y[i] -= H;
  }
}

function smoothKnobs(S, dt, jump) {
  for (let i = 0; i < 4; i++) {
    const tc = i === 2 ? 0.5 : 0.3;
    S.ks[i] += (S.k[i] - S.ks[i]) * (jump ? 1 : 1 - exp(-dt / tc));
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) S.k[i] = Number.isFinite(kv[i]) ? kv[i] : S.k[i];
  dt = cl(dt || 0, 0, 0.25);
  if (!S.init) {
    S.init = true;
    smoothKnobs(S, 0, true);
    const sd = sizeOf(S.ks[2]), n = cl(Math.round(8192 / (0.866 * sd * sd)), 8, NS - 20);
    for (let i = 0; i < n; i++) spawn(S, true);
    S.evT = 2;
    for (let i = 0; i < 900; i++) stepSim(S, 1 / 15);
  }
  smoothKnobs(S, dt, false);
  S.acc += dt;
  let n = 0;
  while (S.acc >= 1 / 30 && n < 8) { stepSim(S, 1 / 30); S.acc -= 1 / 30; n++; }
  if (S.acc > 1 / 30) S.acc = 0;
}

export function draw(display, params) {
  if (!params.s) setup(params);
  const S = params.s;
  if (!S.init) update(0, { knobValues: S.k }, params);
  const t = S.t, ks = S.ks;
  // second-order colours (green, pink) are brighter than first-order ones, so the gain comes down as the tint goes up
  const GAIN = 0.56 * (1 - 0.22 * cl(ks[0], 0, 1));
  const Goff = 215 + 800 * cl(ks[0], 0, 1);
  const share = cl((ks[3] + 0.6) / 1.6, 0, 1) * 1.24 - 0.12;
  const alpha = ks[1] + 0.22 * sin(0.043 * t + S.alP[0]) + 0.14 * sin(0.0171 * t + S.alP[1]) + 0.08 * sin(0.0093 * t + S.alP[2]);
  const nl = max(6, nLive(S));
  const Seff = sqrt(8192 / (0.866 * nl));
  const AX = S.AX, AY = S.AY, AW = S.AW;
  let na = 0;
  for (let i = 0; i < NS; i++) {
    if (S.kind[i] === 0) continue;
    const R = 0.5 * Seff * S.sf[i];
    const a = S.amp[i], e = a * a * (3 - 2 * a);
    const E = sm(S.uu[i] - 0.12, S.uu[i] + 0.12, share);
    const O = (1 - E) * S.off[i] * R, be = S.be[i];
    const f = E * 0.66 * R * S.fk[i];
    const q = na++;
    AX[q] = S.x[i]; AY[q] = S.y[i];
    AW[q] = R * R * (-4 + 5 * e) * (1 + 0.3 * sin(S.bw[i] * t + S.bp[i]));
    S.Cx[q] = O * cos(be); S.Cy[q] = O * sin(be); S.F2[q] = f * f;
    const nu = S.nu[i];
    S.CN[q] = cos(nu); S.SN[q] = sin(nu);
    S.CD[q] = cos(2 * nu - 2 * alpha); S.SD[q] = sin(2 * nu - 2 * alpha);
    S.AA[q] = sqrt(f * f + (E * 0.3 * R * R * S.fk[i] + (1 - E) * (max(0.5 * R, O * S.ak[i]) ** 2))); S.H2[q] = 0.8 * R; S.RI[q] = 1 / R; S.TW[q] = 2 * S.tw[i] * (1 - 0.5 * E);
    S.GB[q] = Goff + S.g0[i] + 45 * sin(S.gw[i] * t + S.gp[i]);
    S.GA[q] = S.gA[i];
  }
  const { Cx, Cy, F2, CN, SN, CD, SD, H2, GB, GA, TW, RI, AA } = S;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      let m1 = 1e9, m2 = 1e9, i1 = 0, i2 = 0;
      for (let q = 0; q < na; q++) {
        let dx = px - AX[q], dy = py - AY[q];
        if (dx > 32) dx -= 64; else if (dx < -32) dx += 64;
        if (dy > 64) dy -= 128; else if (dy < -64) dy += 128;
        const d = dx * dx + dy * dy - AW[q];
        if (d < m1) { m2 = m1; i2 = i1; m1 = d; i1 = q; } else if (d < m2) { m2 = d; i2 = q; }
      }
      let dx = px - AX[i1], dy = py - AY[i1];
      if (dx > 32) dx -= 64; else if (dx < -32) dx += 64;
      if (dy > 64) dy -= 128; else if (dy < -64) dy += 128;
      let ex = AX[i2] - AX[i1], ey = AY[i2] - AY[i1];
      if (ex > 32) ex -= 64; else if (ex < -32) ex += 64;
      if (ey > 64) ey -= 128; else if (ey < -64) ey += 128;
      const db = (m2 - m1) / (2 * sqrt(ex * ex + ey * ey) + 1e-6);
      const ox = dx - Cx[i1], oy = dy - Cy[i1];
      const xr = ox * CN[i1] + oy * SN[i1], yr = -ox * SN[i1] + oy * CN[i1];
      const wr = xr * xr - yr * yr - F2[i1], wi = 2 * xr * yr;
      const mag = sqrt(wr * wr + wi * wi);
      const u = sqrt(mag), rho = sqrt(0.5 * (xr * xr + yr * yr + F2[i1] + mag)), tb = TW[i1] * u * RI[i1];
      const cb = cos(tb), sb = sin(tb);
      const cd = CD[i1] * cb - SD[i1] * sb, sd = SD[i1] * cb + CD[i1] * sb;
      const s = (wi * cd + wr * sd) / (mag + 1e-4);
      const I = sm(0.03, 0.42, s * s * mag / (mag + 3)) * sm(0.3, 2.2, u);
      const dr = rho - AA[i1];
      const G = GB[i1] + GA[i1] * u / (u + H2[i1]) + 70 * sm(-1.6, 1.6, dr);
      const li = min(NG - 1, max(0, ((G < 340 ? 340 - (340 - G) * 0.25 : G) / GST + 0.5) | 0)) * 3;
      const rim = GAIN * (0.82 + 0.18 * sm(0, 4, db));
      let r = LUT[li] * I * rim, g = LUT[li + 1] * I * rim, b = LUT[li + 2] * I * rim;
      const ln = 0.3 * exp(-(dr * dr) / 1.3) * sm(0, 2, db);
      r += (GAIN - r) * ln * LUT[li]; g += (GAIN - g) * ln * LUT[li + 1]; b += (GAIN - b) * ln * LUT[li + 2];
      const bl = 0.85 * exp(-(db * db) / 0.7);
      r = r + (0.5 + 0.3 * LUT[li] - r) * bl; g = g + (0.5 + 0.3 * LUT[li + 1] - g) * bl; b = b + (0.5 + 0.3 * LUT[li + 2] - b) * bl;
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(b, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
