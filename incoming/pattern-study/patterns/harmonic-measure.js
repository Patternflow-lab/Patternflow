// ===== Patternflow pattern =====
// Title:   Harmonic Measure
// Family:  harmonicmeasure
// Idea:    Sparks wander out of one drifting point inside a slowly shape-shifting star and every place where one first touches the edge lights up, so the contour burns magenta to white where it reaches inward or passes the source and stays dark in the deep arms.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: harmonic measure, the law of the place where Brownian motion first leaves a domain (S. Kakutani 1944; R. Nevanlinna on harmonic measure in the complex plane, 1930s; both from memory), its density near a corner of opening angle a growing like r^(pi/a - 1) (from memory), walk on spheres (M. E. Muller 1956, from memory); simplified: the walk on spheres runs against a 192-vertex polygon of the edge and stops within a few LED of a vertex, the region is drawn stretched 24 by 45 LED so the walks run in the stretched plane, and the visible sparks are Langevin walkers with a 0.22 s memory, not pure Brownian paths
// Round:   326
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Roughness=0..4, Rate=1..6, Source=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 the contour runs violet to magenta to pink to white and the sparks are pale sky blue.
// Knob 2: Roughness. 0 to 4, opening at 2. How far the six lobe components of the edge (2 to 7 lobes) swing from an ellipse, from a ripple of 0.08 to a spiky star of 0.23 of the radius; near 0 the exits spread evenly round the ring, at 4 they gather on the notches the edge pushes inward and the arms stay dark.
// Knob 3: Rate. 1 to 6, opening at 1. How many hidden walkers leave the source each second (50 at 1, 175 at 6), how long the contour remembers an exit (2.1 s to 5.1 s) and how many visible sparks walk (5 to 12); low is a few flares beading the edge, high is a smooth, steady build-up.
// Knob 4: Source. 0 to 1, opening at 0.06. How far from the middle the source wanders, reaching 0.08 of the way to the edge at 0 and 0.68 at 1; the farther out, the more of the measure falls on the stretch of edge it passes.
//
// The picture. The region is a star-shaped domain on the 64 x 128 panel with the edge
//   r(t) = R (1 + sum over k = 2..7 of a_k cos(k t + phi_k)),
// drawn 24 LED across and 45 LED along, its crests pulled to points and its troughs to notches.
// Every a_k swells and fades on its own clock (periods 14 to 55 s, never to zero) and every
// phi_k turns at its own rate (0.09 to 0.25 rad/s) with a slower wobble on top, so the lobe
// count and the shape never come back. The source wanders a Lissajous figure of four clocks
// that do not divide each other, and Source sets how far out it reaches.
// The measure. A swarm of hidden walkers leaves the source and runs the walk on spheres: each
// step jumps to a random point on the largest circle that touches no vertex of the edge polygon,
// and the walk ends within a few LED of a vertex. That vertex gets a count; the counts fade with
// a time constant of 2 to 5 s, are divided by the length of edge they stand for, spread over a
// few vertices and turned into the brightness b = 1 - exp(-density / 1.7 mean). The contour is a
// 2 to 3 LED line whose colour and width follow b, with a corona that follows b squared and a
// dim floor, so bright means many recent exits. Five to twelve visible sparks walk from the same
// point as pale embers with a short tail and a faint aura; where one crosses the edge it throws
// a flash and three embers and the contour brightens there at once. Inside is a faint indigo
// haze of level 13. Outside, rings of equal distance from the edge drift away over the whole
// panel in dim violet, a little stronger off the bright stretches, so that the corners are never
// black; they are decoration, not the exterior potential.
// What it shows. Seen from inside, an arm of the star is a dead end: near a corner of opening
// angle a the exit density goes as r^(pi/a - 1), so it vanishes at a sharp arm tip and grows
// where the edge reaches into the region, and the nearest stretch of edge always takes most.
// The light sits on the notches and near the source, not on the tips of the arms.

const W = 64, H = 128, N = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, PI, ceil, log, atan2 } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => sqrt(-2 * log(1 - rnd() * 0.999999)) * cos(TAU * rnd());

const CX = 31.5, CY = 63.5; // centre of the panel
const AX = 24, AY = 45; // the unit disc is drawn 24 LED across, 45 along
const NV = 192; // vertices of the edge polygon
const KV = NV / TAU;
const NC = 6; // lobe components, k = 2..7
const NP = 12; // visible sparks, at most
const SHARP = 1.2; // how hard the crests are pulled to a point
const NOTCH = 0.5; // and the troughs into notches
const PRERUN = 12; // seconds run before the first frame
const OPEN = [0, 2, 1, 0.06];
// weights of the lobe components, so that the low ones swing a little farther
const WK = [0.4, 0.55, 0.85, 1, 1, 0.95];

// ---- colours (Hue turns them all round the wheel, luma kept) ---------------------------
const FOG = [7, 6, 13]; // the haze inside, level 13
const SKY = [2, 1, 4]; // the plane outside
const RAMP = [
  [0, [88, 16, 132]], // a bay: a dim violet thread
  [0.22, [128, 20, 160]],
  [0.48, [232, 36, 190]], // magenta
  [0.74, [255, 104, 214]], // pink
  [1, [255, 236, 250]], // white-pink at a tip
];
const EMBER = [128, 206, 255]; // pale sky blue
const TAILC = [70, 132, 232];
const FLASH = [255, 214, 244];
const FLYER = [190, 232, 255];
const ECHO = [96, 56, 196]; // the rings that drift out from the edge over the whole panel

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
const rot = (v) => [
  cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255),
  cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255),
  cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255),
];
const LUT = new Float32Array(256 * 3);
let P = null;
function buildPalette(h) {
  setHue(h);
  for (let i = 0; i < 256; i++) {
    const b = i / 255;
    let k = 1;
    while (k < RAMP.length - 1 && RAMP[k][0] < b) k++;
    const a = RAMP[k - 1], c = RAMP[k];
    const f = cl((b - a[0]) / (c[0] - a[0]), 0, 1);
    const r = rot([a[1][0] + (c[1][0] - a[1][0]) * f, a[1][1] + (c[1][1] - a[1][1]) * f, a[1][2] + (c[1][2] - a[1][2]) * f]);
    LUT[i * 3] = r[0]; LUT[i * 3 + 1] = r[1]; LUT[i * 3 + 2] = r[2];
  }
  P = { fog: rot(FOG), sky: rot(SKY), ember: rot(EMBER), tail: rot(TAILC), flash: rot(FLASH), flyer: rot(FLYER), echo: rot(ECHO) };
}

// ---- tables that never change ---------------------------------------------------------------
const CK = new Float32Array(NC * NV), SK = new Float32Array(NC * NV);
const CT = new Float32Array(NV), ST = new Float32Array(NV), LIM = new Float32Array(NV);
for (let v = 0; v < NV; v++) {
  const th = (v * TAU) / NV;
  CT[v] = cos(th);
  ST[v] = sin(th);
  // the farthest the edge may reach in this direction and still sit inside the panel
  LIM[v] = min(29 / (AX * max(abs(CT[v]), 1e-3)), 57 / (AY * max(abs(ST[v]), 1e-3)));
  for (let j = 0; j < NC; j++) {
    CK[j * NV + v] = cos((j + 2) * th);
    SK[j * NV + v] = sin((j + 2) * th);
  }
}

// ---- the knobs ----------------------------------------------------------------------------
function num(v, d, a, b) {
  const x = +v;
  return cl(Number.isFinite(x) ? x : d, a, b);
}
function knobs(kv) {
  const rough = num(kv[1], 2, 0, 4);
  const rate = num(kv[2], 1, 1, 6);
  const src = num(kv[3], 0.06, 0, 1);
  return {
    hue: ((num(kv[0], 0, 0, 1000) % 1) + 1) % 1,
    A: 0.08 + 0.15 * Math.pow(rough / 4, 1.1),
    lam: 50 * Math.pow(rate, 0.7),
    tau: 1.5 + 0.6 * rate,
    np: floor(3.9 + 1.4 * rate + 0.5),
    f: 0.08 + 0.6 * sqrt(src),
  };
}

// ---- state --------------------------------------------------------------------------------
function initState(kn) {
  const st = {
    t: 0,
    a: new Float32Array(NC), cp: new Float32Array(NC), sp: new Float32Array(NC),
    ph0: [], om: [], Ta: [], ps: [], Tp: [], pp: [],
    br: [TAU * rnd(), TAU * rnd(), TAU * rnd()],
    sc: 1,
    Rs: new Float32Array(NV + 1), Rd: new Float32Array(NV + 1),
    vx: new Float32Array(NV), vy: new Float32Array(NV),
    ds: new Float32Array(NV + 1), perim: 300, maxL: 2, rmin: 0.5, rmax: 1.2,
    C: new Float32Array(NV), Fl: new Float32Array(NV), D: new Float32Array(NV), D2: new Float32Array(NV), F2: new Float32Array(NV),
    bv: new Float32Array(NV + 1),
    sx: CX, sy: CY, fcur: kn.f, sw: [TAU * rnd(), TAU * rnd(), TAU * rnd(), TAU * rnd()],
    acc: 0, ps0: [], sparks: [],
    hue: -1, kn,
  };
  for (let j = 0; j < NC; j++) {
    st.ph0.push(TAU * rnd());
    st.om.push((rnd() < 0.5 ? -1 : 1) * (0.09 + 0.16 * rnd()));
    st.Ta.push(14 + 41 * rnd());
    st.ps.push(TAU * rnd());
    st.Tp.push(40 + 60 * rnd());
    st.pp.push(TAU * rnd());
  }
  st.ps0 = [];
  for (let k = 0; k < NP; k++) st.ps0.push(newSpark(st));
  shape(st, kn);
  for (let f = 0; f < PRERUN * 30; f++) advance(st, kn, 1 / 30);
  st.sparks.length = 0;
  return st;
}
function newSpark(st) {
  return {
    alive: false, wait: 6 * rnd(), x: 0, y: 0, vx: 0, vy: 0, tw: TAU * rnd(),
    tx: new Float32Array(26), ty: new Float32Array(26), ta: new Float32Array(26).fill(9), hd: 0,
  };
}

// ---- the edge -----------------------------------------------------------------------------
function shape(st, kn) {
  const t = st.t, a = st.a, cp = st.cp, sp = st.sp;
  for (let j = 0; j < NC; j++) {
    // each lobe count swells on its own clock, so one or two dominate at a time
    const e = 0.5 + 0.5 * sin((TAU * t) / st.Ta[j] + st.ps[j]);
    a[j] = WK[j] * kn.A * (0.3 + 0.7 * e * e);
    const phi = st.ph0[j] + st.om[j] * t + 0.7 * sin((TAU * t) / st.Tp[j] + st.pp[j]);
    cp[j] = cos(phi);
    sp[j] = sin(phi);
  }
  // the whole edge also breathes a little, on two clocks that do not divide each other
  const br = 1 + 0.035 * sin((TAU * t) / 19 + st.br[0]) + 0.028 * sin((TAU * t) / 31 + st.br[1]);
  const Rs = st.Rs, Rd = st.Rd;
  let tgt = 9;
  for (let v = 0; v < NV; v++) {
    let s = 0, d = 0;
    for (let j = 0; j < NC; j++) {
      const c = CK[j * NV + v], sn = SK[j * NV + v];
      s += a[j] * (c * cp[j] - sn * sp[j]);
      d -= a[j] * (j + 2) * (sn * cp[j] + c * sp[j]);
    }
    // a lobe's crest is pulled out into a point and its trough into a notch
    const pk = s > 0 ? 1 + 2 * SHARP * s : 1 - 2 * NOTCH * s;
    let r = br * (1 + s + (s > 0 ? SHARP * s * s : -NOTCH * s * s)), dr = br * d * pk;
    // no notch reaches closer than half the way to the middle, so no arm pinches to a thread
    if (r < 0.8) {
      const w = exp((r - 0.8) / 0.2);
      r = 0.8 - 0.2 * (1 - w);
      dr *= w;
    }
    Rs[v] = r;
    Rd[v] = dr;
    const q = LIM[v] / r;
    if (q < tgt) tgt = q;
  }
  // the star shrinks to stay on the panel, at once, and grows back slowly
  tgt = min(1, tgt);
  st.sc = tgt < st.sc ? tgt : st.sc + (tgt - st.sc) * 0.05;
  const sc = st.sc;
  let rmin = 9, rmax = 0;
  for (let v = 0; v < NV; v++) {
    Rs[v] *= sc;
    Rd[v] *= sc;
    if (Rs[v] < rmin) rmin = Rs[v];
    if (Rs[v] > rmax) rmax = Rs[v];
    st.vx[v] = CX + AX * Rs[v] * CT[v];
    st.vy[v] = CY + AY * Rs[v] * ST[v];
  }
  Rs[NV] = Rs[0];
  Rd[NV] = Rd[0];
  st.rmin = rmin;
  st.rmax = rmax;
  // the length of edge each vertex stands for
  const ds = st.ds;
  let prev = sqrt((st.vx[0] - st.vx[NV - 1]) ** 2 + (st.vy[0] - st.vy[NV - 1]) ** 2), maxL = prev, per = 0;
  for (let v = 0; v < NV; v++) {
    const n = (v + 1) % NV;
    const l = sqrt((st.vx[n] - st.vx[v]) ** 2 + (st.vy[n] - st.vy[v]) ** 2);
    ds[v] = 0.5 * (prev + l);
    per += l;
    if (l > maxL) maxL = l;
    prev = l;
  }
  ds[NV] = ds[0];
  st.perim = per;
  st.maxL = maxL;
}
// where the ray at angle th meets the edge, in the unit coordinates
function edgeAt(st, th) {
  let f = th * KV;
  f -= floor(f / NV) * NV;
  const k = f | 0, u = f - k;
  return st.Rs[k] + (st.Rs[k + 1] - st.Rs[k]) * u;
}
// negative inside, positive outside, in unit coordinates
function side(st, x, y) {
  const p = (x - CX) / AX, q = (y - CY) / AY;
  return sqrt(p * p + q * q) - edgeAt(st, atan2(q, p));
}

// ---- the source, the hidden walkers, the sparks -------------------------------------------
function moveSource(st, dt) {
  const t = st.t, w = st.sw;
  st.fcur += (st.kn.f - st.fcur) * (1 - exp(-dt / 0.6));
  // the source wanders a Lissajous figure of four clocks that do not divide each other,
  // clipped to the unit disc, and Source scales how far out that reaches
  let ux = 0.55 * sin((TAU * t) / 31 + w[0]) + 0.45 * sin((TAU * t) / 19 + w[1]);
  let uy = 0.55 * sin((TAU * t) / 43 + w[2]) + 0.45 * sin((TAU * t) / 27 + w[3]);
  const ru = sqrt(ux * ux + uy * uy);
  if (ru > 1) { ux /= ru; uy /= ru; }
  const ph = atan2(uy, ux), r = st.fcur * min(1, ru) * edgeAt(st, ph);
  st.sx = CX + AX * r * cos(ph);
  st.sy = CY + AY * r * sin(ph);
}
// walk on spheres from the source; returns the vertex where the walk ends
function wos(st, slack, hit) {
  const vx = st.vx, vy = st.vy;
  let x = st.sx, y = st.sy, bk = 0;
  for (let it = 0; it < 40; it++) {
    let best = 1e9;
    for (let k = 0; k < NV; k++) {
      const dx = x - vx[k], dy = y - vy[k];
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bk = k; }
    }
    const d = sqrt(best);
    if (d < hit) return bk;
    const a = TAU * rnd(), r = d - slack;
    x += r * cos(a);
    y += r * sin(a);
  }
  return bk;
}
function sparkWalk(st, q, dt) {
  const tl = 0.22, ek = exp(-dt / tl), sg = 17 * sqrt(1 - ek * ek);
  q.vx = q.vx * ek + sg * gauss();
  q.vy = q.vy * ek + sg * gauss();
  const ox = q.x, oy = q.y;
  q.x += q.vx * dt;
  q.y += q.vy * dt;
  if (side(st, q.x, q.y) < 0) return;
  // it crossed the edge: find the crossing along its last step
  let ax = ox, ay = oy, bx = q.x, by = q.y;
  if (side(st, ox, oy) >= 0) { ax = bx; ay = by; }
  for (let i = 0; i < 6; i++) {
    const mx = 0.5 * (ax + bx), my = 0.5 * (ay + by);
    if (side(st, mx, my) < 0) { ax = mx; ay = my; } else { bx = mx; by = my; }
  }
  q.alive = false;
  q.wait = 0.25 + 1.1 * rnd();
  let k = Math.round((atan2((by - CY) / AY, (bx - CX) / AX) / TAU) * NV);
  k = ((k % NV) + NV) % NV;
  st.Fl[k] += 1;
  // the outward normal from the neighbours of that vertex
  const k0 = (k + NV - 1) % NV, k1 = (k + 1) % NV;
  let nx = st.vy[k1] - st.vy[k0], ny = -(st.vx[k1] - st.vx[k0]);
  const nl = sqrt(nx * nx + ny * ny) || 1;
  nx /= nl; ny /= nl;
  if (nx * (st.vx[k] - CX) + ny * (st.vy[k] - CY) < 0) { nx = -nx; ny = -ny; }
  const em = [];
  for (let e = 0; e < 3; e++) {
    const a = atan2(ny, nx) + (rnd() - 0.5) * 1.8;
    em.push({ a, sp: 7 + 9 * rnd(), life: 0.45 + 0.25 * rnd(), off: (rnd() - 0.5) * 2 });
  }
  st.sparks.push({ x: bx, y: by, age: 0, em });
}
function advance(st, kn, dt) {
  st.t += dt;
  st.kn = kn;
  shape(st, kn);
  moveSource(st, dt);
  // hidden walkers: a Poisson stream from the source
  const slack = 0.5 * st.maxL + 0.15, hit = slack + 1.0;
  st.acc += kn.lam * dt;
  const C = st.C;
  while (st.acc >= 1) {
    st.acc -= 1;
    C[wos(st, slack, hit)] += 1;
  }
  // visible sparks
  for (let i = 0; i < NP; i++) {
    const q = st.ps0[i];
    for (let k = 0; k < 26; k++) q.ta[k] += dt;
    if (i >= kn.np && !q.alive) continue;
    if (!q.alive) {
      q.wait -= dt;
      if (q.wait <= 0) {
        q.alive = true;
        q.x = st.sx + 0.8 * gauss();
        q.y = st.sy + 0.8 * gauss();
        q.vx = 0; q.vy = 0;
      }
      continue;
    }
    sparkWalk(st, q, dt);
    q.hd = (q.hd + 1) % 26;
    q.tx[q.hd] = q.x; q.ty[q.hd] = q.y; q.ta[q.hd] = 0;
  }
  for (let k = st.sparks.length - 1; k >= 0; k--) {
    st.sparks[k].age += dt;
    if (st.sparks[k].age > 0.9) st.sparks.splice(k, 1);
  }
  // the contour's brightness
  const dk = exp(-dt / kn.tau), df = exp(-dt / 0.5);
  const D = st.D, D2 = st.D2, Fl = st.Fl, ds = st.ds;
  for (let k = 0; k < NV; k++) {
    C[k] *= dk;
    Fl[k] *= df;
    D[k] = C[k] / ds[k];
  }
  blur(D, D2, 3);
  const mean = (kn.lam * kn.tau) / st.perim;
  const inv = 1 / (1.7 * mean);
  const F2 = st.F2;
  for (let k = 0; k < NV; k++) F2[k] = Fl[k];
  blur(F2, st.D2, 2);
  const bv = st.bv;
  for (let k = 0; k < NV; k++) bv[k] = min(1, 1 - exp(-D[k] * inv) + 0.9 * min(1, F2[k] * 1.6));
  bv[NV] = bv[0];
}
// n passes of a 1-2-1 kernel round the ring; the result ends in a
function blur(a, tmp, n) {
  for (let p = 0; p < n; p++) {
    for (let k = 0; k < NV; k++) tmp[k] = 0.25 * (a[(k + NV - 1) % NV] + 2 * a[k] + a[(k + 1) % NV]);
    for (let k = 0; k < NV; k++) a[k] = tmp[k];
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
  if (abs(kn.hue - st.hue) > 0.001 || !P) {
    buildPalette(kn.hue);
    st.hue = kn.hue;
  }
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, kn, d);
  else st.kn = kn;
}

// ---- drawing ------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
function splat(x, y, sg, amp, c) {
  if (amp <= 0.004) return;
  const R = ceil(sg * 2.5);
  const x0 = max(0, floor(x - R)), x1 = min(W - 1, ceil(x + R));
  const y0 = max(0, floor(y - R)), y1 = min(H - 1, ceil(y + R));
  const k = -0.5 / (sg * sg);
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const w = amp * exp(k * ((xx - x) * (xx - x) + (yy - y) * (yy - y)));
      const i = yy * W + xx;
      R8[i] += c[0] * w;
      G8[i] += c[1] * w;
      B8[i] += c[2] * w;
    }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!P) buildPalette(st.hue < 0 ? 0 : st.hue);
  const Rs = st.Rs, Rd = st.Rd, bv = st.bv;
  const rin = st.rmin - 0.4;
  const rin2 = rin > 0 ? rin * rin : -1;
  const fg = P.fog, sk = P.sky, ec = P.echo;
  const eK = TAU / 11, eW = st.t * 1.4;
  for (let y = 0; y < H; y++) {
    const q = (y - CY) / AY;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const p = (x - CX) / AX, r2 = p * p + q * q;
      if (r2 < rin2) { R8[i] = fg[0]; G8[i] = fg[1]; B8[i] = fg[2]; continue; }
      const rho = sqrt(r2) + 1e-6;
      let f = atan2(q, p) * KV;
      if (f < 0) f += NV;
      const k0 = f | 0, u = f - k0;
      const Rt = Rs[k0] + (Rs[k0 + 1] - Rs[k0]) * u;
      const Rp = Rd[k0] + (Rd[k0 + 1] - Rd[k0]) * u;
      const c = p / rho, s = q / rho;
      const gx = (c + (Rp * s) / rho) / AX, gy = (s - (Rp * c) / rho) / AY;
      const sd = (rho - Rt) / sqrt(gx * gx + gy * gy); // LED, positive outside
      const bf = bv[k0] + (bv[k0 + 1] - bv[k0]) * u;
      const ins = sstep(-1.4, 1.4, -sd);
      let r = sk[0] + (fg[0] - sk[0]) * ins, g = sk[1] + (fg[1] - sk[1]) * ins, b = sk[2] + (fg[2] - sk[2]) * ins;
      if (sd > 0) {
        // rings of equal distance from the edge drift outward over the whole panel, stronger off the bright stretches
        const wv = 0.5 + 0.5 * cos(sd * eK - eW);
        const el = (0.14 + 0.22 * wv * wv) * (0.6 + 0.4 * bf) * (0.55 + 0.45 * exp(-sd / 34));
        r += ec[0] * el; g += ec[1] * el; b += ec[2] * el;
      }
      const ad = abs(sd);
      const li = (bf * 255) | 0;
      const lr = LUT[li * 3], lg = LUT[li * 3 + 1], lb = LUT[li * 3 + 2];
      // the line, 2 to 3 LED across, thicker where the measure is
      const hw = 1.0 + 0.5 * bf;
      const a = sstep(0, 1, (hw + 0.8 - ad) / 1.6);
      if (a > 0) { r += (lr - r) * a; g += (lg - g) * a; b += (lb - b) * a; }
      // the corona outside, and a short spill inside
      if (ad < 14) {
        const cz = sd > 0 ? (0.16 + 0.5 * bf * bf) * exp(-sd / 3.6) : (0.07 + 0.12 * bf * bf) * exp(ad / -2.6);
        const ci = ((bf * 0.8 * 255) | 0) * 3;
        r += LUT[ci] * cz; g += LUT[ci + 1] * cz; b += LUT[ci + 2] * cz;
      }
      R8[i] = r; G8[i] = g; B8[i] = b;
    }
  }
  // the source: a faint pale halo where every spark starts
  splat(st.sx, st.sy, 3.2, 0.16, P.ember);
  // the visible sparks: a pale ember and a short tail that fades in 0.55 s
  const TL = 0.42;
  for (let i = 0; i < NP; i++) {
    const q = st.ps0[i];
    const tw = 0.86 + 0.14 * sin(st.t * (9 + i * 1.7) + q.tw);
    // a faint wide aura round a living spark
    if (q.alive) splat(q.x, q.y, 4.4, 0.13 * tw, P.tail);
    let px = 0, py = 0, pa = 0, have = false;
    for (let n = 0; n < 26; n++) {
      const k = (q.hd - n + 26) % 26;
      const age = q.ta[k];
      if (age > TL) break;
      const w = (1 - age / TL) ** 1.4;
      if (have) splat(0.5 * (px + q.tx[k]), 0.5 * (py + q.ty[k]), 1.0, 0.5 * (pa + w) * 0.5, P.tail);
      splat(q.tx[k], q.ty[k], n === 0 && q.alive ? 1.2 : 0.95, (n === 0 && q.alive ? 0.8 : 0.5) * w * tw, n === 0 && q.alive ? P.ember : P.tail);
      px = q.tx[k]; py = q.ty[k]; pa = w; have = true;
    }
  }
  // the flashes where a spark met the edge
  for (const e of st.sparks) {
    const f = 1 - e.age / 0.9;
    splat(e.x, e.y, 2.0 + 4.2 * Math.pow(e.age / 0.9, 0.6), 0.9 * f * f * f, P.flash);
    for (const m of e.em) {
      if (e.age > m.life) continue;
      const ff = 1 - e.age / m.life, dist = m.sp * e.age;
      const ex = e.x + cos(m.a) * dist - sin(m.a) * m.off * e.age * 4, ey = e.y + sin(m.a) * dist + cos(m.a) * m.off * e.age * 4;
      splat(ex, ey, 1.0, 0.95 * ff * ff, P.flyer);
    }
  }
  for (let i = 0; i < N; i++) display.setPixel(i % W, (i / W) | 0, cl(R8[i], 0, 255) | 0, cl(G8[i], 0, 255) | 0, cl(B8[i], 0, 255) | 0);
}
