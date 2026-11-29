// ===== Patternflow pattern =====
// Title:   Cone Mosaic
// Family:  conemosaic
// Idea:    A patch of human retina drawn as a sheet of glowing cone cells in a slightly ragged hexagonal lattice, L cones peach to orange, M cones mint to green and the sparse S cones lavender to violet, where a bar, a wide bar, a disc or a patch of drifting grating crosses the sheet and every cone lights by how well its own spectral curve catches the colour of the stimulus, so a yellow bar wakes the orange and the green cells and leaves the violet ones at rest, a blue bar answers in a few violet blooms, and the cones it has lit tire and leave a dim trail behind it.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the three cone classes with peaks near 564, 534 and 420 nm (from memory), the Young-Helmholtz theory of three receptors (Thomas Young, 1802, and Hermann von Helmholtz, 1850s, from memory), the gain control of the cones (Johannes von Kries, 1902, from memory), the cone counts across the retina, with no S cones in the foveola (Christine Curcio and colleagues, 1990, from memory), the mosaic of L, M and S cones imaged in a living eye (Austin Roorda and David Williams, 1999, from memory), original drawing, pattern round 283
// Round:   283
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Eccentricity=0..6, Sweep=-1..1, Adaptation=-1..1
//
// Knob 1: Hue. The wavelength of the stimulus, turned once round: from yellow (556 nm, opening) through green and blue to violet (410 nm), then the line of purples where a long and a short light are mixed, then red (700 nm) and back to yellow. Which of the three cone classes answers changes with it, and the mosaic takes a faint wash of the stimulus colour. 0 and 1 are the same colour.
// Knob 2: Eccentricity. 0 to 6 degrees, opening at 2. How far from the centre of the fovea the patch lies. At 0 the cones are packed 5 LED apart on a near-perfect lattice and there is no S cone at all; at 6 they are 6.2 LED apart, a little larger, the lattice is more ragged, and one cone in nine is an S cone (the S cones come in from 0.25 degrees and reach that by 1.85).
// Knob 3: Sweep. -1 to 1, opening at 0. How fast the stimulus crosses the mosaic, 4.4 LED a second at -1, 12 at the opening and 32 at 1. A slow stimulus stays on a cone longer and leaves a deeper trail.
// Knob 4: Adaptation. -1 to 1, opening at 0.06. How hard a lit cone tires and how long it takes to recover. A cone lit for one second keeps 78 percent of its gain at -1, 42 percent at the opening and 26 percent at 1, and what it has taken in fades with a time constant of 1.2 s, 3.1 s and 7.2 s.
//
// The model. Three cone classes, each a bell curve of wavelength: L peaking at 564 nm, M at 534 nm and S at 420 nm, a little wider on the long side, with the shapes drawn from memory and not from the tables.
// A cone's response is its curve at the stimulus wavelength, scaled so that the strongest class always answers at full strength and then raised to the power 1.2 to keep the classes apart. At equal power a 690 nm bar
// would reach the L cones at a few percent of their peak and the panel would go dark, so the lamp is turned up at the ends of the spectrum. On the line of purples the stimulus is two lights, long and short, and
// L and S answer while the M cones stay silent. Each bar, disc or grating has a wavelength of its own within 0.08 of the knob, about 25 nm, so two crossings are never the same colour.
// Each cone then adapts. A state follows its response, rising in 0.6 to 1.6 s and falling in 1.2 to 7.2 s, and the gain is 1 / (1 + k a) with k from 0.6 to 3.6. A cone just lit is at full colour, a cone that has been lit
// for a while is dimmer, and the resting glow of a tired cone is cut by as much as a third, so a bar is a bright head, a body that fades and a dim trail of tired cones behind it. The image also drifts over the mosaic and
// jumps 2.5 to 5 LED every one to three seconds, as the fixating eye does, and the mosaic itself never moves. L and M are dealt at random, 62 percent L, and the S cones are picked by a blue-noise sampler so that no two lie
// close together, which is how the real ones sit. The lattice is a hexagonal grid pushed about by a fixed random jitter that Eccentricity scales.
// What the picture adds. A patch 12 cones wide is about a tenth of a degree of retina at the fovea and a third of a degree at 6 degrees, so the real spacing hardly changes across it; Eccentricity stands for moving
// the patch out along the retina, and its pitch, cone size, jitter and S fraction are drawn as straight lines in the angle and are not read from a curve, with the pitch squeezed into 5 to 6.2 LED. The class colours
// are chosen to be told apart on the panel and are not the colours of the light each class prefers. At rest every cone glows pale, peach, mint or lavender, so that the panel is never dark; the glow is raised a little
// with the pitch to keep the mean brightness. Slow waves of brightness and of warm and cool tint roll over the sheet, as uneven illumination of a living retina would. The brightening of each disc towards its centre is
// the light-guide look of a cone seen end on. The S cones carry a wider halo because the eye blurs short waves more than long ones, and a faint haze of the stimulus colour fills the gaps between lit cones. The random
// times, shapes and directions of the stimuli are for the eye.

const W = 64, H = 128, NPX = W * H;
const { floor, sqrt, exp, sin, cos, pow, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const rnd = (a, b) => a + (b - a) * Math.random();
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const I0 = -9, NI = 19, J0 = -17, NJ = 35, N = NI * NJ;   // the lattice of cones, wider than the panel at the tightest pitch
const SIG = 1.4;                                            // half of the blur on a stimulus edge, LED
// L, M, S: the pale colour a cone glows with at rest, and the full colour it turns when the stimulus lands on it
const PAL = [[1, 0.72, 0.62], [0.64, 1, 0.76], [0.6, 0.56, 0.84]];
const VIV = [[1, 0.5, 0.2], [0.3, 1, 0.48], [0.56, 0.38, 1]];
const REST = 0.8, HAZE = 0.5;
const VEIL = 0.08, VK = 0.95;   // the stimulus lamp's scattered light, a faint wash of its colour on every cone
const NWV = 12, WAMP = 0.072, NTW = 6, TAMP = 0.075;   // slow waves of retinal brightness

// ---- spectral curves, peak 1 at 564, 534 and 420 nm (from memory), a little wider on the long side
function bell(l, pk, sl, sr) { const z = (l - pk) / (l < pk ? sl : sr); return exp(-0.5 * z * z); }
// how hard each class is driven by the stimulus for Hue h, strongest class at 1
function drive(h, o) {
  h = frac(h);
  if (h >= 0.4 && h < 0.6) {            // the line of purples: a long and a short light together
    const m = (h - 0.4) / 0.2;
    o[0] = min(1, 2 * m); o[1] = 0.04; o[2] = min(1, 2 * (1 - m));
    return;
  }
  const lam = h < 0.4 ? 556 - (h / 0.4) * 146 : 700 - ((h - 0.6) / 0.4) * 144;
  const a = bell(lam, 564, 45, 55), b = bell(lam, 534, 38, 46), c = bell(lam, 420, 20, 32), m = max(a, b, c);
  o[0] = pow(a / m, 1.2); o[1] = pow(b / m, 1.2); o[2] = pow(c / m, 1.2);
}

// the colour of the stimulus light itself, a rough wavelength-to-RGB ramp, and the purple mix
function lightColour(h, o) {
  h = frac(h);
  if (h >= 0.4 && h < 0.6) { const m = (h - 0.4) / 0.2; o[0] = 0.35 + 0.65 * m; o[1] = 0; o[2] = 0.35 + 0.65 * (1 - m); return; }
  const l = h < 0.4 ? 556 - (h / 0.4) * 146 : 700 - ((h - 0.6) / 0.4) * 144;
  let r = 0, g = 0, b = 0;
  if (l < 440) { r = (440 - l) / 60 * 0.6 + 0.4; b = 1; }
  else if (l < 490) { g = (l - 440) / 50; b = 1; }
  else if (l < 510) { g = 1; b = (510 - l) / 20; }
  else if (l < 580) { r = (l - 510) / 70; g = 1; }
  else if (l < 645) { r = 1; g = (645 - l) / 65; }
  else { r = 1; }
  o[0] = r; o[1] = g; o[2] = b;
}

// ---- state
export function setup(params) {
  const S = {
    t: 0, ready: false, k: [0, 2, 0, 0.06],
    cu: new Float32Array(N), cv: new Float32Array(N), gx: new Float32Array(N), gy: new Float32Array(N),
    rk: new Float32Array(N), ul: new Float32Array(N), sz: new Float32Array(N),
    ad: new Float32Array(N), nz: new Float32Array(N),
    cw: new Float32Array(N * 3), orr: new Float32Array(N), og: new Float32Array(N), ob: new Float32Array(N), cls: new Uint8Array(N), hl: new Float32Array(N),
    px: new Float32Array(N), py: new Float32Array(N),
    bg: [1, 1, 1], hz: new Float32Array(N), hcr: new Float32Array(N), hcg: new Float32Array(N), hcb: new Float32Array(N), ff: new Float32Array(N), ev: [], fx: 0, fy: 0, tx: 0, ty: 0, jt: 1.5, 
    buf: new Float32Array(NPX * 3), pitch: 5.4,
  };
  for (let j = 0; j < NJ; j++) {
    for (let i = 0; i < NI; i++) {
      const c = j * NI + i, jj = j + J0;
      S.cu[c] = i + I0 + 0.5 * (jj & 1);
      S.cv[c] = jj * 0.8660254;
      let gx = 0, gy = 0;
      do { gx = (Math.random() + Math.random() + Math.random() - 1.5) * 2; gy = (Math.random() + Math.random() + Math.random() - 1.5) * 2; } while (gx * gx + gy * gy > 4.5);
      S.gx[c] = gx; S.gy[c] = gy;
      S.ul[c] = Math.random();
      S.sz[c] = 1 + 0.07 * (Math.random() + Math.random() - 1);
    }
  }
  // S cones in the order a blue-noise sampler picks them, so any S fraction is evenly spread
  const rem = [];
  for (let c = 0; c < N; c++) rem.push(c);
  const done = [];
  for (let k = 0; k < N; k++) {
    let best = -1, bd = -1;
    const tries = k === 0 ? 1 : 8;
    for (let q = 0; q < tries; q++) {
      const ri = floor(Math.random() * rem.length), c = rem[ri];
      let md = 1e9;
      for (let m = 0; m < done.length; m++) {
        const o = done[m], dx = S.cu[c] - S.cu[o], dy = S.cv[c] - S.cv[o], dd = dx * dx + dy * dy;
        if (dd < md) md = dd;
      }
      if (md > bd) { bd = md; best = ri; }
    }
    const c = rem[best];
    rem[best] = rem[rem.length - 1]; rem.pop();
    done.push(c);
    S.rk[c] = (k + 0.5) / N;
  }
  S.wv = []; S.tw = [];
  for (let i = 0; i < NTW; i++) {
    const an = rnd(0, TAU), lam = rnd(45, 120), om = rnd(0.18, 0.45) * (Math.random() < 0.5 ? -1 : 1);
    S.tw.push({ kx: cos(an) * TAU / lam, ky: sin(an) * TAU / lam, om, ph: rnd(0, TAU) });
  }
  for (let i = 0; i < NWV; i++) {
    const an = rnd(0, TAU), lam = rnd(40, 110), om = rnd(0.22, 0.5) * (Math.random() < 0.5 ? -1 : 1);
    S.wv.push({ kx: cos(an) * TAU / lam, ky: sin(an) * TAU / lam, om, ph: rnd(0, TAU) });
  }
  params.s = S;
}

// ---- stimuli
function spawn(S, early) {
  const r = Math.random();
  const type = r < 0.42 ? 0 : r < 0.57 ? 1 : r < 0.82 ? 2 : 3;
  const th = Math.random() < 0.3 ? (Math.random() < 0.5 ? 0 : PI) + rnd(-0.5, 0.5) : rnd(0, TAU);
  const ux = sin(th), uy = cos(th), nx = -uy, ny = ux;
  const E = 0.5 * (abs(ux) * W + abs(uy) * H), Q = 0.5 * (abs(nx) * W + abs(ny) * H);
  const e = {
    type, ux, uy, nx, ny, s: 0, vf: rnd(0.82, 1.22), con: rnd(0.78, 1), dh: rnd(-0.08, 0.08), dv: [0, 0, 0], lc: [0, 0, 0], fr: rnd(0.3, 0.62),
    w: 0, len: 400, off: 0, per: 22, kc: 0, c0: rnd(0, 40), rad: 10, wob: 0, ph: rnd(0, TAU), s0: 0, s1: 0,
  };
  let ext = 8;
  if (type === 0) { e.w = rnd(15, 25); e.len = Math.random() < 0.3 ? 400 : rnd(34, 66); e.off = e.len > 300 ? 0 : rnd(-0.55, 0.55) * Q; ext = e.w * 0.5 + SIG * 2; }
  else if (type === 1) { e.w = rnd(30, 46); e.len = Math.random() < 0.6 ? 400 : rnd(44, 70); e.off = e.len > 300 ? 0 : rnd(-0.5, 0.5) * Q; ext = e.w * 0.5 + SIG * 2; }
  else if (type === 2) { e.per = rnd(19, 27); e.len = rnd(46, 400); e.off = e.len > 300 ? 0 : rnd(-0.5, 0.5) * Q; e.kc = (Math.random() < 0.5 ? -1 : 1) * rnd(0.35, 0.8); ext = e.per * 1.4 * 2.1; }
  else { e.rad = rnd(8.5, 12.5); e.off = rnd(-0.55, 0.55) * Q; e.wob = rnd(0, 9); ext = e.rad + SIG * 2 + e.wob; }
  e.s0 = -(E + ext + 3); e.s1 = E + ext + 3;
  e.s = early ? e.s0 + (e.s1 - e.s0) * rnd(0.05, 0.4) : e.s0;
  S.ev.push(e);
}

function stim(e, X, Y) {
  const p = X * e.ux + Y * e.uy - e.s, q = X * e.nx + Y * e.ny - e.off;
  const K = 1 / (2 * SIG);
  if (e.type <= 1) {
    const hw = e.w * 0.5, hl = e.len * 0.5;
    return e.con * (sstep((p + hw) * K + 0.5) - sstep((p - hw) * K + 0.5)) * (sstep((q + hl) * K + 0.5) - sstep((q - hl) * K + 0.5));
  }
  if (e.type === 2) {
    const sg = e.per * 1.4, env = exp(-0.5 * (p * p) / (sg * sg));
    if (env < 0.02) return 0;
    const hl = e.len * 0.5, ac = sstep((q + hl) * K + 0.5) - sstep((q - hl) * K + 0.5);
    const car = 0.5 + 0.5 * cos(TAU * (X * e.ux + Y * e.uy - e.s * e.kc + e.c0) / e.per);
    return e.con * env * ac * car * car;
  }
  const qq = q - e.wob * sin(e.s * 0.07 + e.ph), d = sqrt(p * p + qq * qq);
  return e.con * sstep((e.rad + SIG - d) * K);
}

// ---- one step of the model
function step(S, d) {
  S.t += d;
  const K = S.k, t = S.t;
  const ecc = cl(K[1], 0, 6), pitch = 5 + 0.2 * ecc, sj = 0.035 + 0.012 * ecc;
  S.pitch = pitch;
  const k4 = cl(0.5 + 0.5 * K[3], 0, 1);
  const kap = 0.6 + 3 * k4, tdown = 1.2 * pow(6, k4), tup = 1.6 * pow(0.4, k4);
  const aU = 1 - exp(-d / tup), aD = 1 - exp(-d / tdown), aN = d / 0.5, sN = 2 * sqrt(d) * 3.46, aC = 1 - exp(-d * 8);
  const sF = 0.11 * sstep((ecc - 0.25) / 1.6);
  const vBase = 12 * pow(2.7, cl(K[2], -1, 1)), rc = pow(pitch / 5.4, 0.5);   // a wider pitch leaves more dark between cones, so the glow is raised a little, and the halo in draw widens
  // fixation: a slow wander with a jump now and then, the image moving over a still mosaic
  S.tx += -S.tx * d / 6 + 1.1 * sqrt(d) * (Math.random() - 0.5) * 3.46;
  S.ty += -S.ty * d / 6 + 1.1 * sqrt(d) * (Math.random() - 0.5) * 3.46;
  S.jt -= d;
  if (S.jt < 0) {
    const an = rnd(0, TAU), mg = rnd(2.5, 5);
    S.tx += cos(an) * mg; S.ty += sin(an) * mg; S.jt = rnd(0.9, 3.2);
  }
  const fk = 1 - exp(-d * 30);
  S.fx += (S.tx - S.fx) * fk; S.fy += (S.ty - S.fy) * fk;
  // events
  const ev = S.ev;
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = ev[i];
    e.s += vBase * e.vf * d;
    if (e.s > e.s1) ev.splice(i, 1);
  }
  const last = ev[ev.length - 1];
  if (!last || (ev.length < 3 && (last.s - last.s0) / (last.s1 - last.s0) > last.fr)) spawn(S, false);
  // cones
  const cx0 = W * 0.5 + S.fx, cy0 = H * 0.5 + S.fy;
  const breath = 1 + 0.05 * sin(t * 0.37) + 0.035 * sin(t * 0.161 + 1.3);
  lightColour(K[0], S.bg);
  { const mx = max(S.bg[0], S.bg[1], S.bg[2], 0.05); S.bg[0] *= VEIL / mx; S.bg[1] *= VEIL / mx; S.bg[2] *= VEIL / mx; }
  const nev = ev.length;
  for (let i = 0; i < nev; i++) { drive(K[0] + ev[i].dh, ev[i].dv); lightColour(K[0] + ev[i].dh, ev[i].lc); }
  for (let c = 0; c < N; c++) {
    const px = W * 0.5 + (S.cu[c] + sj * S.gx[c]) * pitch, py = H * 0.5 + (S.cv[c] + sj * S.gy[c]) * pitch;
    S.px[c] = px; S.py[c] = py;
    const cls = S.rk[c] < sF ? 2 : S.ul[c] < 0.62 ? 0 : 1;
    S.cls[c] = cls;
    const w0 = S.cw[c * 3], w1 = S.cw[c * 3 + 1], w2 = S.cw[c * 3 + 2];
    const n0 = w0 + ((cls === 0 ? 1 : 0) - w0) * aC, n1 = w1 + ((cls === 1 ? 1 : 0) - w1) * aC, n2 = w2 + ((cls === 2 ? 1 : 0) - w2) * aC;
    S.cw[c * 3] = n0; S.cw[c * 3 + 1] = n1; S.cw[c * 3 + 2] = n2;
    const X = px - cx0, Y = py - cy0;
    let I = 0, A = 0, hr = 0, hg = 0, hb = 0;
    for (let i = 0; i < nev; i++) {
      const e = ev[i], v = stim(e, X, Y);
      if (v > 0) {
        I += v; A += v * (e.dv[0] * n0 + e.dv[1] * n1 + e.dv[2] * n2);
        hr += v * e.lc[0]; hg += v * e.lc[1]; hb += v * e.lc[2];
      }
    }
    if (I > 1) I = 1;
    S.hz[c] = I;
    if (I > 0) { const q = 1.7 / (hr + hg + hb + 1e-9); S.hcr[c] = hr * q; S.hcg[c] = hg * q; S.hcb[c] = hb * q; }
    const r = A > 1 ? 1 : A;
    const a = S.ad[c];
    S.ad[c] = a + (r - a) * (r > a ? aU : aD);
    const gw = 1 / (1 + kap * S.ad[c]);
    S.nz[c] += -S.nz[c] * aN + sN * (Math.random() - 0.5);
    let ill = 1, tn = 0;
    if (!S.pre) {
      for (let i = 0; i < NWV; i++) { const w = S.wv[i]; ill += WAMP * sin(w.kx * px + w.ky * py + w.om * t + w.ph); }
      for (let i = 0; i < NTW; i++) { const w = S.tw[i]; tn += TAMP * sin(w.kx * px + w.ky * py + w.om * t + w.ph); }
    }
    const kr = REST * rc * breath * ill * (1 + 0.1 * S.nz[c]) * (0.5 + 0.5 * gw), f = r * (0.6 + 0.4 * gw), hd = f * (0.78 + 0.34 * gw), pw = 1 - f;
    S.ff[c] = f;
    S.orr[c] = pw * kr * (1 + tn) * (VK * (PAL[0][0] * n0 + PAL[1][0] * n1 + PAL[2][0] * n2) + S.bg[0]) + hd * (VIV[0][0] * n0 + VIV[1][0] * n1 + VIV[2][0] * n2);
    S.og[c] = pw * kr * (VK * (PAL[0][1] * n0 + PAL[1][1] * n1 + PAL[2][1] * n2) + S.bg[1]) + hd * (VIV[0][1] * n0 + VIV[1][1] * n1 + VIV[2][1] * n2);
    S.ob[c] = pw * kr * (1 - tn) * (VK * (PAL[0][2] * n0 + PAL[1][2] * n1 + PAL[2][2] * n2) + S.bg[2]) + hd * (VIV[0][2] * n0 + VIV[1][2] * n1 + VIV[2][2] * n2);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.ready) {
    S.ready = true;
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    for (let c = 0; c < N; c++) { S.cw[c * 3] = 0.5; S.cw[c * 3 + 1] = 0.5; }
    spawn(S, true);
    S.pre = true;
    for (let i = 0; i < 200; i++) step(S, 0.12);
    S.pre = false;
    return;
  }
  const al = 1 - exp(-d / 0.2);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  let rest = d;
  while (rest > 1e-6) { const h = min(rest, 1 / 30); step(S, h); rest -= h; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const buf = S.buf;
  buf.fill(0);
  const ecc = cl(S.k[1], 0, 6), R0 = 2.0 + 0.04 * ecc, ek = ecc / 6;
  for (let c = 0; c < N; c++) {
    const px = S.px[c], py = S.py[c];
    if (px < -6 || px > W + 6 || py < -6 || py > H + 6) continue;
    const cls = S.cls[c], R = R0 * S.sz[c], RH = (cls === 2 ? 5.8 : 4.2) + 0.9 * ek, hh = (cls === 2 ? 0.3 + 0.75 * S.ff[c] : 0.22 + 0.2 * S.ff[c]) * (1 + 0.5 * ek);
    const cr = S.orr[c], cg = S.og[c], cb = S.ob[c], hz = HAZE * S.hz[c];
    const hr = hh * cr, hg = hh * cg, hb = hh * cb, zr = hz * S.hcr[c], zg = hz * S.hcg[c], zb = hz * S.hcb[c];
    const x0 = max(0, floor(px - RH)), x1 = min(W - 1, floor(px + RH)), y0 = max(0, floor(py - RH)), y1 = min(H - 1, floor(py + RH));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - py;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px, d = sqrt(dx * dx + dy * dy);
        if (d > RH) continue;
        let e = (R + 0.6 - d) / 1.2;
        e = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e);
        const u = d / R, hv = 1 - d / RH;
        const v = 0.86 * e * (1 - 0.26 * u * u), hv2 = hv * hv, gz = hv2 * (1 - 0.75 * e);
        const j = (y * W + x) * 3;
        buf[j] += cr * v + hr * hv2 + zr * gz; buf[j + 1] += cg * v + hg * hv2 + zg * gz; buf[j + 2] += cb * v + hb * hv2 + zb * gz;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 3;
      let r = buf[j], g = buf[j + 1], b = buf[j + 2];
      r = r < 0.8 ? r : 0.8 + 0.2 * Math.tanh((r - 0.8) / 0.2);
      g = g < 0.8 ? g : 0.8 + 0.2 * Math.tanh((g - 0.8) / 0.2);
      b = b < 0.8 ? b : 0.8 + 0.2 * Math.tanh((b - 0.8) / 0.2);
      display.setPixel(x, y, (r * 255) | 0, (g * 255) | 0, (b * 255) | 0);
    }
  }
}
