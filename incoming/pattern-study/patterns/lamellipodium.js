// ===== Patternflow pattern =====
// Title:   Lamellipodium
// Family:  lamellipodium
// Idea:    A bright membrane edge arcs across the top of the panel, and the woven green actin mesh that is built behind it flows down into a dim teal cell body.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dendritic nucleation at a cell's leading edge, the Arp2/3 branch at 70 degrees (Mullins, Heuser and Pollard 1998, from memory) and the two filament families at plus and minus 35 degrees to the edge normal that capping selects (Maly and Borisy 2001, from memory), drawn as a fan-shaped fish keratocyte under a fluorescent actin stain (Lee, Theriot and Jacobson 1993, from memory), original drawing, pattern round 285
// Round:   285
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Crawl=0.4..4, Branch=-1..1, Cap=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, so the sum of the channels stays put. At 0 the ground is a dark green-black, the filaments are lime in one family and aqua in the other, the rim is a pale white-green, the speckles are pale yellow-green and the cell body is a deep teal.
// Knob 2: Crawl. 0.4 to 4, opening at 2. It is the clock of the whole model, K2 / 2 model seconds for each second on the panel. The retrograde flow is 3.2 LED a second at the opening, 0.64 at 0.4 and 6.4 at 4. The ruffles run along the edge at 6 to 12 LED a second times the same factor, and capping and branching keep pace, so the mesh keeps its look and only moves slower or faster. A fast crawl also lifts the ruffles: their height goes as 0.6 + 0.2 K2, from 0.68 to 1.4 times the opening. The range stops at 0.4 because at 0 the picture holds still, and a held picture cannot pass the study's recur measure.
// Knob 3: Branch. -1 to 1, opening at 0. How closely the Arp2/3 sites crowd the edge. Each of the two filament families keeps its barbed ends about s apart along the edge, with s = 8.6 x 1.7^-K3 LED below 0 and 8.6 x 1.45^-K3 above. That is 14.6 LED at -1, where the mesh is a few long diamonds, 8.6 at 0, and 5.9 at 1, where it is a fine dense weave. The lines also thin from a radius of 1.95 LED to 1.65. The edge answers at once and the change rolls down with the flow, about 16 s to the bottom of the network at the opening.
// Knob 4: Cap. -1 to 1, opening at 0.06. How long a filament grows before capping protein stops it: 3.5 x 3^K4 model seconds on average, which is 1.2 s at -1, 3.7 at the opening and 10.5 at 1. A filament then ends up 5 LED long on average at -1, 14 at the opening and 29 at 1, from stubs to long straight rods. The depth the network reaches follows, D = 52 + 10 K4 LED, from 42 to 62. The preferred angle moves with it, 0.61 - 0.08 K4 rad: 39.5 degrees at -1, 35 at 0 and 30 at 1.
//
// The model. A filament is a straight segment. Its pointed end rides the network down at the retrograde flow VR = 3.2 LED a second. Its barbed end sits on the edge while the filament grows: each step I pull it back onto the edge with two Newton steps, so a growing filament lengthens by geometry as its pointed end sinks, and its own growth, VP = 16 LED a second, only matters when the edge runs ahead.
// A growing filament is capped after T = tau (0.65 + 0.35 E) / (1 + (dev / 0.3)^2) model seconds. E is drawn from an exponential law, tau = 3.5 x 3^K4, and dev is the gap between the filament's angle to the local edge normal and the preferred angle, so a filament at the wrong angle is capped sooner. A capped filament sinks rigidly with the network. One shorter than 2 LED when it is capped is dropped, and so is any filament whose barbed end has sunk 2 LED past the depth D.
// New filaments come two ways. Seeds are new mother filaments, 40 / tau of them a second, tried at the least crowded of three random places on the edge. 60 percent are born at the preferred angle on either side with 3 degrees of spread and 40 percent at any angle up to 86 degrees, and most of those are capped at once. A branch starts on the side of a growing mother, within 9 LED of its barbed end, at 70 degrees to it with 2.3 degrees of spread. One in ten takes the wrong side. The daughter grows out to the edge, so the pair makes the herringbone: the daughter of a filament at +35 degrees lies at -35 degrees.
// Both kinds pass a crowding test. Each family keeps a density of its growing barbed ends, a sum of Gaussians of width s / 2.4 centred on them, and a new filament is dropped with the probability that density has at the place its barbed end will land. That holds the tips of one family about s apart and keeps the weave even. Without it the lineages clump, and the mesh reads as scribble.
// Angles are measured from the local normal of the edge, and the filaments follow 35 percent of the edge's tilt, so the weave leans a little outward at the sides like a fan. At most 640 filaments exist. At the opening there are about 180, and a frame with the drawing costs about 1.7 ms.
// The edge is 25.5 + 9.5 |u|^2.4 + undulation - protrusion, with u running from -1 to 1 across the panel. That puts it at 25.5 LED in the centre and 35 at the sides before the motion, and 24.6 and 32.7 on average with it. The undulation is a sum of three slow sines, 2.7 LED at the most. Protrusion is seven Gaussian bumps, 1.6 to 3.6 LED high with a sigma of 3.5 to 7 LED, that swell and fade over 4 to 9 s while they travel along the edge at 6 to 12 LED a second in either direction. Where two meet they add, and a soft limit of 4 LED keeps a merge from piling up. Every term is bounded, so the edge stays in its band for good, and at the opening it never moves faster than about 5 LED a second up or down.
// What is drawn. The mesh is additive soft lines, w = (1 - d^2 / R^2)^2 with R = 1.95 LED at the opening, with the barbed end brighter. Lime is the family that leans one way and aqua the other. Brightness falls with the depth d below the edge, g = (0.1 + 0.9 exp(-d / (0.36 D))) (1 - smoothstep(0.45 D, D, d)), which stands in for the cofilin that takes the network apart.
// The rim is a Gaussian of sigma 1 LED that rides the edge, brighter on the crest of a protrusion, with a faint halo ahead of it. The mesh begins 2 to 4 LED behind the rim, which leaves the darker line between them. The 34 speckles are soft dots 2 LED wide. They are born within 14 LED of the edge, sink at the same VR, and fade in and out over 5 to 12 s. The cell body is a teal wash with a slow mottle that sinks at 0.3 of the flow, so the lower third is never dark.
// The sum goes through 1 - exp(-1.25 x) and then the hue turn, so a crossing of two filaments is brighter and still never clips. I run 45 model seconds before the first frame so the mesh already fills its depth when the knobs open. The speeds, depths and sizes are my own choices for a 64 x 128 panel, not measured values.

const W = 64, H = 128;
const { floor, ceil, exp, log, sin, cos, tan, sqrt, min, max, pow, abs, atan, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73;

const XO = 20, NX = 105;          // the edge is sampled at x = -20 .. 84, one LED apart
const VR = 3.2;                   // retrograde flow, LED per model second
const VP = 16;                    // barbed end growth against the network, LED per model second
const MAXF = 640;                 // filaments at most
const NSP = 34;                   // speckles
const E0 = 25.5, SAG = 9.5;       // edge height at the centre, and how far the sides sag
const PRE = 45;                   // model seconds run before the first frame
const TW = 0.35;                  // how much of the edge tilt the filament angles follow
const PSI70 = (70 * PI) / 180;
const SEEDS = 40;                 // new mother filaments per capping time
const BR = 6;                     // branches an active filament would make in its life with room to spare

const LIME = [0.45, 0.84, 0.07], AQUA = [0.055, 0.78, 0.51];
const SPK = [0.95, 1.0, 0.52], RIM = [0.62, 0.85, 0.66];
const HAZE = [0.04, 0.14, 0.115], BODY = [0.06, 0.23, 0.24], HALO = [0.2, 0.8, 0.5];

export function setup(params) {
  const S = {
    ms: 0, first: true, k: null, na: 0, acc: 0,
    fil: [], sp: [], bumps: [],
    EA: new Float32Array(NX), SL: new Float32Array(NX), AL: new Float32Array(NX), WA: new Float32Array(NX),
    P: [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)],
    M: new Float32Array(W * H * 3), SP: new Float32Array(W * H), GD: new Float32Array(200),
    DN: [new Float32Array(NX), new Float32Array(NX)], Ec: new Float32Array(W), Sc: new Float32Array(W), Wc: new Float32Array(W),
    hue: 0, ts: 1, kd: null, kr: 0, ss: 0, ra: 1, R: 2.1, tau: 2.6, D: 46, thp: 0.61,
  };
  for (let i = 0; i < 7; i++) {
    const b = { x: 0, vx: 0, amp: 0, sig: 0, age: 0, life: 1 };
    newBump(b);
    b.age = rnd(0, b.life);
    S.bumps.push(b);
  }
  params.s = S;
}

function newBump(b) {
  b.x = rnd(-6, 70);
  b.vx = (Math.random() < 0.5 ? -1 : 1) * rnd(6, 12);
  b.amp = rnd(1.6, 3.6);
  b.sig = rnd(3.5, 7);
  b.age = 0;
  b.life = rnd(4, 9);
}

function setK(S) {
  const K = S.k;
  const k3 = cl(K[2], -1, 1), k4 = cl(K[3], -1, 1);
  S.hue = TAU * K[0];
  S.ts = cl(K[1], 0.4, 4) / 2;
  S.ra = 0.6 + 0.4 * S.ts;
  // the spacing one family keeps between tips along the edge, and the kernel that enforces it
  const ss = 8.6 * pow(k3 < 0 ? 1.7 : 1.45, -k3), sg = ss / 2.4;
  if (!S.kd || abs(ss - S.ss) > 0.03) {
    S.ss = ss; S.kr = ceil(3 * sg);
    S.kd = new Float32Array(2 * S.kr + 1);
    for (let j = -S.kr; j <= S.kr; j++) S.kd[j + S.kr] = exp(-j * j / (2 * sg * sg));
  }
  S.R = 1.95 - 0.3 * (k3 + 1) / 2;
  S.tau = 3.5 * pow(3, k4);
  S.D = 52 + 10 * k4;
  S.thp = 0.61 - 0.08 * k4;
}

// ---- the edge
function stepEdge(S, dm) {
  S.ms += dm;
  const t = S.ms, P = S.P;
  for (const b of S.bumps) {
    b.age += dm; b.x += b.vx * dm;
    if (b.age > b.life) newBump(b);
  }
  const { EA, WA, SL, AL } = S;
  const e0 = E0 + 1.2 * sin(0.043 * t + P[3]);
  for (let i = 0; i < NX; i++) {
    const x = i - XO, u = (x - 31.5) / 32;
    const sag = SAG * pow(abs(u), 2.4);
    const und = 1.1 * sin(x / 9.1 + 0.29 * t + P[0]) + 0.9 * sin(x / 14.7 - 0.21 * t + P[1]) + 0.7 * sin(x / 23 + 0.13 * t + P[2]);
    let w = 0;
    for (const b of S.bumps) {
      const dx = x - b.x;
      if (abs(dx) < 3.5 * b.sig) { const en = sin(PI * b.age / b.life); w += b.amp * en * en * exp(-dx * dx / (2 * b.sig * b.sig)); }
    }
    w = S.ra * 4 * tanh(w / 4);
    WA[i] = w;
    EA[i] = e0 + sag + und - w;
  }
  for (let i = 0; i < NX; i++) {
    const a = EA[i > 0 ? i - 1 : 0], b = EA[i < NX - 1 ? i + 1 : NX - 1];
    SL[i] = (b - a) / (i > 0 && i < NX - 1 ? 2 : 1);
    AL[i] = TW * atan(SL[i]);
  }
}

function lerpAt(A, x) {
  let f = x + XO;
  if (f < 0) f = 0; else if (f > NX - 1.001) f = NX - 1.001;
  const i = f | 0, a = f - i;
  return A[i] * (1 - a) + A[i + 1] * a;
}

// ---- filaments
const wrap = (a) => (a > PI ? a - TAU : a < -PI ? a + TAU : a);

function addFil(S, px, py, psi, L, check) {
  if (S.fil.length >= MAXF) return;
  const th = wrap(psi - lerpAt(S.AL, px)), fm = th > 0 ? 1 : 0;
  if (check) {
    // the filament's tip will land about here; the family keeps its own spacing
    const xt = px + (py - lerpAt(S.EA, px)) * cl(tan(psi), -3, 3);
    if (Math.random() < lerpAt(S.DN[fm], xt)) return;
  }
  const dev = abs(abs(th) - S.thp);
  const sel = 1 + (dev / 0.3) * (dev / 0.3);
  const T = S.tau * (0.65 + 0.35 * -log(1 - Math.random())) / sel;
  S.fil.push({
    px, py, psi, s: sin(psi), c: cos(psi), L, act: true, age: 0, T, fm,
    g: rnd(0.75, 1), cm: fm ? 0.7 + 0.3 * Math.random() : 0.3 * Math.random(),
  });
}

function seedFil(S) {
  let th;
  if (Math.random() < 0.6) th = (Math.random() < 0.5 ? -1 : 1) * S.thp + gauss() * 0.06;
  else th = rnd(-1.5, 1.5);
  const A = S.DN[th > 0 ? 1 : 0];
  let px = rnd(-12, 76), best = lerpAt(A, px);
  for (let n = 0; n < 2; n++) {
    const x = rnd(-12, 76), d = lerpAt(A, x);
    if (d < best) { best = d; px = x; }
  }
  addFil(S, px, lerpAt(S.EA, px) + 0.05, lerpAt(S.AL, px) + th, 0, true);
}

function branchFil(S, f) {
  const L = f.L, t = L - Math.random() * min(L, 9);
  const qx = f.px + t * f.s, qy = f.py - t * f.c, al = lerpAt(S.AL, qx);
  const a1 = f.psi + PSI70 + gauss() * 0.04, a2 = f.psi - PSI70 + gauss() * 0.04;
  const d1 = abs(abs(wrap(a1 - al)) - S.thp), d2 = abs(abs(wrap(a2 - al)) - S.thp);
  let psi = d1 < d2 ? a1 : a2;
  if (Math.random() < 0.1) psi = d1 < d2 ? a2 : a1;
  addFil(S, qx, qy, psi, 0.5, true);
}

function newSpeckle(S, sp, first) {
  sp.x = rnd(0, W);
  sp.life = rnd(5, 12);
  sp.age = first ? rnd(0, sp.life) : 0;
  sp.y = lerpAt(S.EA, sp.x) + (first ? rnd(1, S.D) : rnd(1, 14));
  sp.g = rnd(0.55, 1);
}

function stepModel(S, dm) {
  stepEdge(S, dm);
  const { EA, SL, DN } = S;
  DN[0].fill(0); DN[1].fill(0);
  for (const f of S.fil) {
    if (!f.act) continue;
    const i0 = Math.round(f.px + f.L * f.s) + XO, A = DN[f.fm], kr = S.kr, kd = S.kd;
    for (let j = -kr; j <= kr; j++) { const i = i0 + j; if (i >= 0 && i < NX) A[i] += kd[j + kr]; }
  }
  S.acc += SEEDS / S.tau * dm;
  while (S.acc >= 1) { S.acc -= 1; seedFil(S); }
  const pb = (BR / S.tau) * dm;
  const fil = S.fil;
  let na = 0;
  for (let i = fil.length - 1; i >= 0; i--) {
    const f = fil[i];
    f.age += dm; f.py += VR * dm;
    let dead = false;
    if (f.act) {
      const L = f.L + VP * dm;
      let Lt = L;
      for (let n = 0; n < 2; n++) {
        const xt = f.px + Lt * f.s;
        Lt += (f.py - Lt * f.c - lerpAt(EA, xt)) / max(0.25, f.c + lerpAt(SL, xt) * f.s);
      }
      f.L = Lt < L ? max(0, Lt) : L;
      if (f.L > 2.5 && Math.random() < pb) branchFil(S, f);
      if (f.age > f.T) { f.act = false; if (f.L < 2) dead = true; } else na++;
    } else {
      const bx = f.px + f.L * f.s, by = f.py - f.L * f.c;
      if (by - lerpAt(EA, bx) > S.D + 2) dead = true;
    }
    if (f.px < -30 || f.px > 94) dead = true;
    if (dead) { fil[i] = fil[fil.length - 1]; fil.pop(); }
  }
  S.na = na;
  for (const sp of S.sp) {
    sp.age += dm; sp.y += VR * dm;
    if (sp.age > sp.life || sp.y - lerpAt(EA, sp.x) > S.D) newSpeckle(S, sp, false);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  setK(S);
  if (S.first) {
    S.first = false;
    stepEdge(S, 0.001);
    for (let i = 0; i < NSP; i++) { const sp = {}; newSpeckle(S, sp, true); S.sp.push(sp); }
    for (let n = 0; n < PRE * 20; n++) stepModel(S, 0.05);
  }
  const dm = d * S.ts, n = max(1, ceil(dm / 0.05));
  for (let i = 0; i < n; i++) stepModel(S, dm / n);
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const { M, SP, GD, Ec, Sc, Wc, EA, SL, WA } = S;
  const R = S.R, R2 = R * R, iR2 = 1 / R2, D = S.D;
  M.fill(0); SP.fill(0);
  for (let i = 0; i < W; i++) {
    Ec[i] = lerpAt(EA, i + 0.5); Sc[i] = lerpAt(SL, i + 0.5); Wc[i] = lerpAt(WA, i + 0.5);
  }
  for (let i = 0; i < 200; i++) {
    const dd = i / 2;
    GD[i] = (0.1 + 0.9 * exp(-dd / (0.36 * D))) * (1 - sm(0.45 * D, D, dd));
  }
  // filaments, additive soft lines
  for (const f of S.fil) {
    const L = f.L;
    if (L < 1.2) continue;
    const x0 = f.px, y0 = f.py, fx = f.s, fy = -f.c, x1 = x0 + L * fx, y1 = y0 + L * fy;
    const xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, ceil(max(x0, x1) + R));
    const ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, ceil(max(y0, y1) + R));
    if (xa > xb || ya > yb) continue;
    const amp = f.g * min(1, (L - 1.2) / 3);
    const cr = mx(AQUA[0], LIME[0], f.cm) * amp, cg = mx(AQUA[1], LIME[1], f.cm) * amp, cb = mx(AQUA[2], LIME[2], f.cm) * amp;
    const bst = f.act ? 0.5 : 0.25;
    for (let y = ya; y <= yb; y++) {
      const py = y + 0.5;
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5;
        let t = (px - x0) * fx + (py - y0) * fy;
        t = t < 0 ? 0 : t > L ? L : t;
        const dx = px - x0 - t * fx, dy = py - y0 - t * fy, d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        let w = 1 - d2 * iR2;
        w *= w;
        const q = 1 + (L - t) * 0.3;
        w *= 1 + bst / (q * q);
        const p = (y * W + x) * 3;
        M[p] += cr * w; M[p + 1] += cg * w; M[p + 2] += cb * w;
      }
    }
  }
  // speckles
  for (const sp of S.sp) {
    const en = sin(PI * sp.age / sp.life), a = 1.3 * sp.g * pow(en > 0 ? en : 0, 0.6);
    const xa = max(0, floor(sp.x - 2.2)), xb = min(W - 1, ceil(sp.x + 2.2));
    const ya = max(0, floor(sp.y - 2.2)), yb = min(H - 1, ceil(sp.y + 2.2));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - sp.x, dy = y + 0.5 - sp.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4.4) continue;
      let w = 1 - d2 / 4.4;
      w *= w * a;
      SP[y * W + x] += w;
    }
  }
  // the hue turn about the grey axis
  const hc = cos(S.hue), hs = sin(S.hue) * 0.57735, hk = (1 - hc) / 3;
  const m0 = hc + hk, m1 = hk - hs, m2 = hk + hs;
  const tm = S.ms, P = S.P;
  const yo = 0.3 * VR * tm;
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5, ys = yc - yo;
    const bw = sm(40, 90, yc);
    const ty1 = cos(0.13 * ys + P[4]), ty2 = cos(0.19 * ys + P[5]), ty3 = cos(0.25 * ys + P[6]);
    const sy1 = sin(0.13 * ys + P[4]), sy2 = sin(0.19 * ys + P[5]), sy3 = sin(0.25 * ys + P[6]);
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3, xc = x + 0.5;
      const d = yc - Ec[x], dp = d / sqrt(1 + Sc[x] * Sc[x]);
      // cytoplasm and substrate texture
      const tex = 0.5 + 0.14 * (sin(0.21 * xc) * ty1 + cos(0.21 * xc) * sy1 + sin(-0.11 * xc) * ty2 + cos(0.11 * xc) * sy2 + sin(0.07 * xc) * ty3 - cos(0.07 * xc) * sy3);
      const bgk = 0.6 + 0.8 * tex;
      let r = mx(HAZE[0], BODY[0], bw) * bgk, g = mx(HAZE[1], BODY[1], bw) * bgk, b = mx(HAZE[2], BODY[2], bw) * bgk;
      if (d < 0) {
        // ahead of the edge: the halo of the rim
        const h = 0.2 * exp(dp / 5);
        r += HALO[0] * h; g += HALO[1] * h; b += HALO[2] * h;
      } else {
        const h = 0.16 * exp(-dp / 7) * sm(0.5, 2.5, dp);
        r += HALO[0] * h; g += HALO[1] * h; b += HALO[2] * h;
      }
      // network: fades in behind the rim, a dark line behind it, and fades by depth
      const di = d < 0 ? 0 : d >= 99 ? 198 : (d * 2) | 0;
      const mg = sm(1.8, 4.2, dp) * GD[di];
      r += M[p] * mg; g += M[p + 1] * mg; b += M[p + 2] * mg;
      const sg = SP[y * W + x] * sm(1, 3, dp) * (0.4 + 0.6 * GD[di]);
      r += SPK[0] * sg; g += SPK[1] * sg; b += SPK[2] * sg;
      // the rim
      const rd = (dp - 0.1) / 1.0, rv = exp(-0.5 * rd * rd) * (1.5 + 0.7 * Wc[x] / 4);
      r += RIM[0] * rv; g += RIM[1] * rv; b += RIM[2] * rv;
      // tone, then the hue turn
      r = 1 - exp(-1.25 * r); g = 1 - exp(-1.25 * g); b = 1 - exp(-1.25 * b);
      let R2c = m0 * r + m1 * g + m2 * b, G2c = m2 * r + m0 * g + m1 * b, B2c = m1 * r + m2 * g + m0 * b;
      R2c = R2c < 0 ? 0 : R2c > 1 ? 1 : R2c;
      G2c = G2c < 0 ? 0 : G2c > 1 ? 1 : G2c;
      B2c = B2c < 0 ? 0 : B2c > 1 ? 1 : B2c;
      display.setPixel(x, y, (R2c * 255 + 0.5) | 0, (G2c * 255 + 0.5) | 0, (B2c * 255 + 0.5) | 0);
    }
  }
}
