// ===== Patternflow pattern =====
// Title:   Invagination
// Family:  invagination
// Idea:    Three one-cell-thick epithelial sacs float on a dark ground, each a ring of columnar cells with a cream apical rim round a teal lumen, and wherever a patch of cells squeezes its apical side in pulses the ring bends inwards into a furrow that sinks, may roll into a tube that nearly closes round a droplet, then lets go and unfolds, while new patches start elsewhere for as long as the panel runs.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Epithelial invagination by apical constriction (ventral furrow of Drosophila gastrulation; Leptin and Grunewald, 1990; Sweeton, Parks, Costa and Wieschaus, 1991); closed elastic curve with spontaneous curvature (Wolfgang Helfrich, 1973)
// Round:   302
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pulse=0..3, Domain=10..30, Pressure=-0.4..0.4
//
// Knob 1: Hue. Turns the whole palette once round the wheel. At 0 the three rings are coral, apricot and rose with a teal lumen in each sac, a deep indigo ground between the cells and a cream-amber rim wherever a cell squeezes. Each sac also drifts a little off its own tone on a slow clock.
// Knob 2: Pulse. 0 to 3, opening at 2. How fast the myosin pulses beat and how hard the patches squeeze. At 0 the sacs sit as soft ovals with only a shallow dimple and a faint rim; at 2 each patch beats every few seconds and folds the ring into a deep furrow, and the rim flares cream at every beat; at 3 the beats come twice as fast.
// Knob 3: Domain. 10 to 30 nodes of the ring, opening at 10 (the minimum; the sizes are for the middle sac, the others scale with their rings). How wide a squeezing patch is. At 10 each sac works two or three narrow furrows at once; at 30 one patch takes a third of the ring and bends it into a big crescent or a hooked pocket.
// Knob 4: Pressure. -0.4 to 0.4, opening at 0.06. The area each sac is asked to hold, from 0.6 of its round area to all of it, and how hard it is held. At -0.4 the sacs shrink, flatten, buckle and now and then close round a hollow; at 0.4 they stay large and taut, and a furrow has to push in against them.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, atan2, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

const SUB = 1 / 60;          // one step of the tissue, in seconds
const PRE = 26;              // seconds run before the first frame, so patches are already mid-life
const AB = 420;              // bending stiffness times mobility: how far one step carries the ring to its preferred curve
const KA = 8;                // how hard the pressure holds the area when Pressure is at its lowest
const CC = 0.75;             // radians a node turns at full squeeze, at most
const COMP = 1.45;           // how much of a patch's turn the flanks of the furrow give back
const THMAX = 6.6;           // radians a whole patch turns at most, so a wide patch rolls up in a loose tube
const T0 = 4.5;              // thickness of the cell layer, in LEDs
const DMIN = 2.8;            // the least gap between two faces of the sheet that are not neighbours
const EX = 4;                // nodes along the ring that never push each other
const NIT = 9;               // sweeps of the length constraint
const RROLL = 3.4;           // radians a rolling patch turns beyond that, enough to close a tube round its droplet
const MAXP = 6;              // patches at once on one sac

// R: radius of the round sac; M: nodes (always even, a cell is two of them); the anchor wanders over (cx +- ax, cy +- ay).
const SPEC = [
  { R: 20.5, M: 110, cx: 31, cy: 25.5, ax: 8, ay: 2, h: 0.0, lh: 0.5, ph: [0.037, 0.0613, 0.0291, 0.0537, 0.0173, 0.0211] },
  { R: 17.5, M: 92, cx: 34, cy: 68.5, ax: 10, ay: 2, h: 0.052, lh: 0.535, ph: [0.0449, 0.0287, 0.0571, 0.0331, 0.0197, 0.0159] },
  { R: 14.5, M: 78, cx: 29, cy: 106.5, ax: 9, ay: 1.6, h: -0.06, lh: 0.465, ph: [0.0293, 0.0517, 0.0383, 0.0467, 0.0151, 0.0233] },
];

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.12, 0.2, c);
  hsv(h, s * (1 - 0.5 * b), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}

// ---- state ----------------------------------------------------------------
function makeSac(spec, k) {
  const M = spec.M, ds0 = (TAU * spec.R) / M, r = () => Math.random() * TAU;
  const s = {
    k, M, R: spec.R, ds0, spec, sc: M / 92,
    x: new Float64Array(M), y: new Float64Array(M),
    nx: new Float64Array(M), ny: new Float64Array(M), tx: new Float64Array(M), ty: new Float64Array(M), rx: new Float64Array(M), ry: new Float64Array(M),
    g: new Float64Array(M),
    th0: new Float64Array(M), l0: new Float64Array(M), act: new Float64Array(M),
    bx: new Float64Array(M), by: new Float64Array(M),
    nc: M >> 1, cph: new Float64Array(M >> 1), cfr: new Float64Array(M >> 1), cvar: new Float64Array(M >> 1),
    patches: [], spawnIn: 0.3 + 2 * Math.random(),
    ph: Array.from({ length: 6 }, r), pt: r(), pg: r(),
    cx: spec.cx, cy: spec.cy, mx: spec.cx, my: spec.cy, h2: 0, h3: 0, area: 0, A0: 0,
    x0: 0, x1: 0, y0: 0, y1: 0, hue: spec.h, glow: 1,
  };
  const a0 = r(), p2 = r(), p3 = r();
  for (let i = 0; i < M; i++) {
    const a = a0 + (TAU * i) / M, rr = spec.R * (1 + 0.03 * sin(2 * a + p2) + 0.02 * sin(3 * a + p3));
    s.x[i] = spec.cx + rr * cos(a);
    s.y[i] = spec.cy + rr * sin(a);
    s.l0[i] = ds0;
  }
  // the inverse of (I + AB * D4) on a ring of M nodes is a circular convolution; its kernel comes from the modes of the ring
  for (let j = 0; j < M; j++) {
    let v = 0;
    for (let q = 0; q < M; q++) {
      const w = (TAU * q) / M, e = 2 - 2 * cos(w);
      v += cos(w * j) / (1 + AB * e * e);
    }
    s.g[j] = v / M;
  }
  for (let c = 0; c < s.nc; c++) {
    s.cph[c] = r();
    s.cfr[c] = 0.55 + 0.7 * Math.random();
    s.cvar[c] = Math.random() - 0.5;
  }
  return s;
}

export function setup(params) {
  params.st = {
    t: -PRE, init: false, acc: 0,
    k: [0, 2, 10, 0.06], sw: 10, sp: 2, sq: 0.06,
    sacs: SPEC.map(makeSac),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
    gnd: new Float32Array(3), pal: [],
    xs: new Float64Array(64), xs2: new Float64Array(128),
  };
  for (const s of params.st.sacs) {
    const n = 1 + floor(Math.random() * 3);
    for (let i = 0; i < n; i++) spawn(s, params.st, Math.random());
  }
}

// ---- the patches -------------------------------------------------------------
// A patch is a run of cells that squeeze their apical side. It rises and beats, then lets go, and a new one starts somewhere else.
function spawn(s, st, age0) {
  const M = s.M, w = st.sw * s.sc;
  let c = 0, ok = false;
  for (let tr = 0; tr < 12 && !ok; tr++) {
    c = Math.random() * M;
    ok = true;
    for (const p of s.patches) {
      let d = abs(p.c - c);
      d = min(d, M - d);
      if (d < 0.5 * (w * p.rho + w) + 3) ok = false;
    }
  }
  if (!ok) return;
  if (s.patches.length >= MAXP) return;
  const life = 9 + Math.random() * 30;
  s.patches.push({
    c, rho: 0.75 + 0.5 * Math.random(), age: life * age0, life, fr: 0.8 + 0.5 * Math.random(),
    ph: Math.random() * TAU, str: 0.78 + 0.3 * Math.random(), rel: -1, amp: 0, roll: w < 20 && Math.random() < 0.18 ? 1 : 0,
  });
}

const RELT = 2.6;
function envOf(p) {
  let e = sstep(0, 0.26 * p.life, p.age);
  e *= p.rel >= 0 ? 1 - sstep(p.rel, p.rel + RELT, p.age) : 1 - sstep(p.life - 0.34 * p.life, p.life, p.age);
  return e;
}

function patchesStep(s, st, dt) {
  const M = s.M, ps = s.patches, P = st.sp, t = st.t;
  const S = 0.16 + 0.84 * sstep(0, 1.9, P);
  const hz = 0.1 + 0.14 * P;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.age += dt;
    p.ph += TAU * p.fr * hz * dt;
    if (p.age > p.life || (p.rel >= 0 && p.age > p.rel + RELT)) {
      ps.splice(i, 1);
      continue;
    }
    // a furrow that has sunk too deep lets go early
    if (p.rel < 0) {
      const n = round(p.c) % M, dx = s.x[n] - s.mx, dy = s.y[n] - s.my;
      if (sqrt(dx * dx + dy * dy) < 0.3 * s.R && p.age > 2) p.rel = p.age;
    }
    const m = 0.55 + 0.45 * (0.5 + 0.5 * sin(p.ph));
    p.amp = S * p.str * envOf(p) * m;
  }
  // how many patches this width asks for at once
  const target = cl(floor((0.34 * M) / (st.sw * s.sc * 1.35) + 0.55 + 0.7 * sin(TAU * 0.0171 * t + s.pt)), 1, 5);
  let live = 0;
  for (const p of ps) if (p.rel < 0) live++;
  if (live > target) {
    let old = null;
    for (const p of ps) if (p.rel < 0 && (!old || p.age > old.age)) old = p;
    if (old && old.age > 3) old.rel = old.age;
  }
  s.spawnIn -= dt * (0.6 + 0.5 * P);
  if (s.spawnIn <= 0) {
    if (live < target) spawn(s, st, 0);
    s.spawnIn = 0.4 + 3.5 * Math.random();
  }
}

// The preferred turn at each node, the rest length of each edge and how hard each cell is squeezing.
function fieldSac(s, st) {
  const { M, th0, l0, act, ds0 } = s;
  const base = TAU / M, h2 = s.h2, h3 = s.h3, dq = TAU / M;
  for (let i = 0; i < M; i++) {
    // the ring itself prefers a shape that is never quite round, an oval and a trefoil that turn slowly and unevenly
    th0[i] = base * (1 + 0.3 * cos(2 * dq * i + h2) + 0.2 * cos(3 * dq * i + h3));
    l0[i] = ds0;
    act[i] = 0;
  }
  for (const p of s.patches) {
    const w = p.rho * st.sw * s.sc, half = w * 0.5, a = p.amp;
    if (a < 0.002) continue;
    const cpk = min(CC, (THMAX + RROLL * p.roll) / (w * 0.8)) * a * (1.25 - 0.55 * st.pu), wf = 0.8 * w + 3;
    const c0 = round(p.c), rg = ceil(half + wf) + 3;
    // the squeezed cells turn the ring inwards; the cells at each flank turn it back the other way by about as much,
    // so the lips of the furrow rise and the rest of the ring is left as it was
    let sc = 0, sf = 0;
    for (let k = -rg; k <= rg; k++) {
      const d = abs(c0 + k - p.c);
      sc += 1 - sstep(half * 0.5, half + 0.6, d);
      sf += flank(d, half, wf);
    }
    const comp = sf > 0 ? (COMP * cpk * sc) / sf : 0;
    for (let k = -rg; k <= rg; k++) {
      const i = (((c0 + k) % M) + M) % M, d = abs(c0 + k - p.c);
      const sh = 1 - sstep(half * 0.5, half + 0.6, d);
      th0[i] += comp * flank(d, half, wf) - cpk * sh;
      if (sh > 0) {
        l0[i] *= 1 - 0.28 * a * sh;
        act[i] += a * sh;
      }
    }
  }
}
const flank = (d, half, wf) => sstep(half * 0.6, half + 1.5, d) * (1 - sstep(half + wf * 0.5, half + wf, d));

// ---- one step of the tissue --------------------------------------------------
function stepSac(s, st) {
  const { M, x, y, nx, ny, tx, ty, th0, g, rx, ry } = s;
  // the inward normals, and the area the ring holds now
  let area = 0;
  for (let i = 0; i < M; i++) {
    const i0 = i === 0 ? M - 1 : i - 1, i2 = i === M - 1 ? 0 : i + 1;
    area += 0.5 * (x[i] * y[i2] - x[i2] * y[i]);
    const ux = x[i2] - x[i0], uy = y[i2] - y[i0], il = 1 / (sqrt(ux * ux + uy * uy) + 1e-9);
    nx[i] = -uy * il;
    ny[i] = ux * il;
  }
  s.area = area;
  // The bending: the second difference of the ring is asked to match the curve it prefers, a vector of length ds * theta0
  // along the inward normal. The step is implicit, solved by the circular kernel g, so a bend that spans a third of the
  // ring settles as fast as one that spans a few cells.
  for (let i = 0; i < M; i++) {
    const k = s.ds0 * th0[i];
    tx[i] = k * nx[i];
    ty[i] = k * ny[i];
  }
  for (let i = 0; i < M; i++) {
    const i0 = i === 0 ? M - 1 : i - 1, i2 = i === M - 1 ? 0 : i + 1;
    rx[i] = x[i] + AB * (tx[i0] - 2 * tx[i] + tx[i2]);
    ry[i] = y[i] + AB * (ty[i0] - 2 * ty[i] + ty[i2]);
  }
  for (let i = 0; i < M; i++) {
    let sx = 0, sy = 0;
    for (let j = 0; j < M; j++) {
      const k = g[i >= j ? i - j : i - j + M];
      sx += k * rx[j];
      sy += k * ry[j];
    }
    x[i] = sx;
    y[i] = sy;
  }
  // the pressure: a semi-implicit step on the area, stiff when Pressure is high
  let area2 = 0, gn = 0;
  for (let i = 0; i < M; i++) {
    const i0 = i === 0 ? M - 1 : i - 1, i2 = i === M - 1 ? 0 : i + 1;
    area2 += 0.5 * (x[i] * y[i2] - x[i2] * y[i]);
    const gx = 0.5 * (y[i2] - y[i0]), gy = -0.5 * (x[i2] - x[i0]);
    tx[i] = gx;
    ty[i] = gy;
    gn += gx * gx + gy * gy;
  }
  const ka = KA * exp(3.4 * st.pu), q = ((ka * (s.A0 - area2)) / s.A0) / (1 + (ka * gn) / s.A0);
  for (let i = 0; i < M; i++) {
    x[i] += q * tx[i];
    y[i] += q * ty[i];
  }
  // the tissue does not stretch, and its faces do not pass through one another
  lengths(s, NIT >> 1);
  normals(s);
  contacts(s);
  lengths(s, NIT - (NIT >> 1));
  // the panel has edges
  for (let i = 0; i < M; i++) {
    if (x[i] < 1.5) x[i] += (1.5 - x[i]) * 0.5;
    else if (x[i] > W - 1.5) x[i] -= (x[i] - (W - 1.5)) * 0.5;
    if (y[i] < 1.5) y[i] += (1.5 - y[i]) * 0.5;
    else if (y[i] > H - 1.5) y[i] -= (y[i] - (H - 1.5)) * 0.5;
  }
  // the centre of mass follows its anchor
  let mx = 0, my = 0;
  for (let i = 0; i < M; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= M;
  my /= M;
  const dx = (s.cx - mx) * 0.06, dy = (s.cy - my) * 0.06;
  for (let i = 0; i < M; i++) {
    x[i] += dx;
    y[i] += dy;
  }
  s.mx = mx + dx;
  s.my = my + dy;
  normals(s);
}

// The inward normal at each node, along the left of the way the ring runs.
function normals(s) {
  const { M, x, y, nx, ny } = s;
  for (let i = 0; i < M; i++) {
    const i0 = i === 0 ? M - 1 : i - 1, i2 = i === M - 1 ? 0 : i + 1;
    const ux = x[i2] - x[i0], uy = y[i2] - y[i0], il = 1 / (sqrt(ux * ux + uy * uy) + 1e-9);
    nx[i] = -uy * il;
    ny[i] = ux * il;
  }
}

function lengths(s, n) {
  const { M, x, y, l0 } = s;
  for (let it = 0; it < n; it++) {
    for (let e = 0; e < M; e++) {
      const i = it & 1 ? M - 1 - e : e, j = i === M - 1 ? 0 : i + 1;
      const dx = x[j] - x[i], dy = y[j] - y[i], d = sqrt(dx * dx + dy * dy) + 1e-9;
      const k = (0.5 * (d - l0[i])) / d;
      x[i] += dx * k; y[i] += dy * k;
      x[j] -= dx * k; y[j] -= dy * k;
    }
  }
}

// Two faces of the sheet that are not neighbours keep a gap, DMIN if they look away from each other and wider if
// the cells behind them face one another, so a groove can close to a slit but the layer cannot fold through itself.
const DM2 = (DMIN + 0.9 * T0 * 2) * (DMIN + 0.9 * T0 * 2);
function contacts(s) {
  const { M, x, y, nx, ny } = s;
  for (let i = 0; i < M; i++) {
    const xi = x[i], yi = y[i], nxi = nx[i], nyi = ny[i];
    for (let j = i + EX; j < M; j++) {
      if (j - i > M - EX) break;
      const dx = x[j] - xi, dy = y[j] - yi, q = dx * dx + dy * dy;
      if (q > DM2) continue;
      const d = sqrt(q) + 1e-9, ux = dx / d, uy = dy / d;
      const si = max(0, nxi * ux + nyi * uy), sj = max(0, -(nx[j] * ux + ny[j] * uy));
      const D = max(DMIN, 0.4 + 0.9 * T0 * (si * sqrt(si) + sj * sqrt(sj)));
      if (d >= D) continue;
      const k = (D - d) * 0.3;
      x[i] -= ux * k; y[i] -= uy * k;
      x[j] += ux * k; y[j] += uy * k;
    }
  }
}

// Two sacs keep their distance, tested only while their boxes come near.
function crossContacts(a, b) {
  if (a.x0 > b.x1 + 4 || b.x0 > a.x1 + 4 || a.y0 > b.y1 + 4 || b.y0 > a.y1 + 4) return;
  const D = 3.6, D2 = D * D;
  for (let i = 0; i < a.M; i++) {
    const xi = a.x[i], yi = a.y[i];
    for (let j = 0; j < b.M; j++) {
      const dx = b.x[j] - xi, dy = b.y[j] - yi, q = dx * dx + dy * dy;
      if (q >= D2) continue;
      const d = sqrt(q) + 1e-9, k = ((D - d) * 0.5) / d;
      a.x[i] -= dx * k; a.y[i] -= dy * k;
      b.x[j] += dx * k; b.y[j] += dy * k;
    }
  }
}

function boxOf(s) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < s.M; i++) {
    const x = s.x[i], y = s.y[i];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  s.x0 = x0; s.x1 = x1; s.y0 = y0; s.y1 = y1;
}

// A sac that has lost its shape (a number gone wrong, or a collapse) is drawn round again and its patches let go.
function sound(s) {
  let bad = false;
  for (let i = 0; i < s.M; i++) if (!(abs(s.x[i]) < 400 && abs(s.y[i]) < 400)) bad = true;
  if (!bad && s.area > 0.3 * s.A0) return;
  const sp = s.spec, a0 = Math.random() * TAU;
  for (let i = 0; i < s.M; i++) {
    const a = a0 + (TAU * i) / s.M;
    s.x[i] = s.cx + sp.R * 0.9 * cos(a);
    s.y[i] = s.cy + sp.R * 0.9 * sin(a);
  }
  s.patches.length = 0;
}

function simStep(st) {
  const t = (st.t += SUB), sacs = st.sacs;
  for (const s of sacs) {
    const sp = s.spec, f = sp.ph, p = s.ph;
    s.cx = sp.cx + sp.ax * (0.6 * sin(TAU * f[0] * t + p[0]) + 0.4 * sin(TAU * f[1] * t + p[1]));
    s.cy = sp.cy + sp.ay * (0.6 * sin(TAU * f[2] * t + p[2]) + 0.4 * sin(TAU * f[3] * t + p[3]));
    s.hue = sp.h + 0.045 * (0.6 * sin(TAU * f[4] * t + p[4]) + 0.4 * sin(TAU * f[5] * t + p[5]));
    s.glow = 0.78 + 0.22 * sin(TAU * 0.0317 * t + s.pg);
    s.h2 = TAU * 0.0113 * t + 1.3 * sin(TAU * 0.0071 * t + p[2]) + p[0];
    s.h3 = -TAU * 0.0079 * t + 1.1 * sin(TAU * 0.0059 * t + p[3]) + p[1];
    s.A0 = (0.6 + 0.4 * st.pu) * (1 + 0.05 * sin(TAU * f[5] * 1.7 * t + p[5])) * PI * s.R * s.R;
    patchesStep(s, st, SUB);
    fieldSac(s, st);
    stepSac(s, st);
    boxOf(s);
  }
  for (let a = 0; a < sacs.length; a++) for (let b = a + 1; b < sacs.length; b++) crossContacts(sacs[a], sacs[b]);
  if (((t * 60 + 0.5) | 0) % 20 === 0) for (const s of sacs) sound(s);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], 10, 30), cl(kv[3], -0.4, 0.4)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.sp = st.k[1];
    st.sw = st.k[2];
    st.sq = st.k[3];
    st.pu = (st.sq + 0.4) / 0.8;
    for (const s of st.sacs) s.A0 = (0.6 + 0.4 * st.pu) * PI * s.R * s.R;
    while (st.t < 0) simStep(st);
  }
  const a = 1 - exp(-d / 0.25);
  st.sp += (st.k[1] - st.sp) * a;
  st.sw += (st.k[2] - st.sw) * a;
  st.sq += (st.k[3] - st.sq) * a;
  st.pu = (st.sq + 0.4) / 0.8;
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
// Edges of the quad in scratch arrays, so no frame allocates.
const QA = new Float64Array(4), QB = new Float64Array(4), QC = new Float64Array(4);
const QX = new Float64Array(4), QY = new Float64Array(4);

function setQuad() {
  for (let k = 0; k < 4; k++) {
    const k2 = (k + 1) & 3, dx = QX[k2] - QX[k], dy = QY[k2] - QY[k], il = 1 / (sqrt(dx * dx + dy * dy) + 1e-6);
    QA[k] = -dy * il;
    QB[k] = dx * il;
    QC[k] = (dy * QX[k] - dx * QY[k]) * il;
  }
}
// How much of the pixel centre (px, py) the quad covers, with a soft edge one LED wide.
function cover(px, py) {
  let d = QA[0] * px + QB[0] * py + QC[0];
  const d1 = QA[1] * px + QB[1] * py + QC[1];
  if (d1 < d) d = d1;
  const d2 = QA[2] * px + QB[2] * py + QC[2];
  if (d2 < d) d = d2;
  const d3 = QA[3] * px + QB[3] * py + QC[3];
  if (d3 < d) d = d3;
  return d + 0.5 < 0 ? 0 : d > 0.5 ? 1 : d + 0.5;
}

function buildPalette(st, h) {
  const gl = st.gnd, bgh = 0.665 + 0.07 * sin(TAU * h);
  hsv(bgh, 0.9, 0.095, gl, 0);
  st.pal = st.sacs.map((s) => {
    const hb = h + s.hue, o = {};
    o.top = [0, 0, 0]; o.bot = [0, 0, 0]; o.amb = [0, 0, 0]; o.wall = [0, 0, 0]; o.lum0 = [0, 0, 0]; o.lum1 = [0, 0, 0];
    hsv(0.995 + hb, 0.44, 1, o.top, 0);
    hsv(0.98 + hb, 0.6, 0.93, o.bot, 0);
    hsv(0.1 + hb, 0.42, 1, o.amb, 0);
    hsv(bgh + 0.02, 0.8, 0.3, o.wall, 0);
    dim(s.spec.lh + h + 0.5 * s.hue, 0.9, 0.19, o.lum0, 0);
    dim(s.spec.lh + h + 0.5 * s.hue - 0.02, 0.8, 0.52, o.lum1, 0);
    return o;
  });
}

function over(R, G, B, o, r, g, b, a) {
  R[o] += (r - R[o]) * a;
  G[o] += (g - G[o]) * a;
  B[o] += (b - B[o]) * a;
}

function drawSac(st, s, pal) {
  const { M, x, y, nx, ny, bx, by, act, nc } = s, { R, G, B } = st, t = st.t;
  // the lumen: even-odd fill of the ring of apical nodes of the cell corners, glowing from its middle
  const xs = st.xs, ys0 = max(0, floor(s.y0)), ys1 = min(H - 1, ceil(s.y1));
  const sg = 0.55 * s.R, isg = 1 / (2 * sg * sg), l0 = pal.lum0, l1 = pal.lum1;
  for (let yy = ys0; yy <= ys1; yy++) {
    const yc = yy + 0.5;
    let n = 0;
    for (let c = 0; c < nc; c++) {
      const i = c << 1, j = (i + 2) % M, ya = y[i], yb = y[j];
      if ((ya <= yc) === (yb <= yc)) continue;
      if (n < 64) xs[n++] = x[i] + ((yc - ya) * (x[j] - x[i])) / (yb - ya);
    }
    for (let a = 1; a < n; a++) {
      const v = xs[a];
      let b = a - 1;
      while (b >= 0 && xs[b] > v) {
        xs[b + 1] = xs[b];
        b--;
      }
      xs[b + 1] = v;
    }
    for (let a = 0; a + 1 < n; a += 2) {
      const xa = xs[a], xb = xs[a + 1], xi0 = max(0, floor(xa - 0.5)), xi1 = min(W - 1, ceil(xb + 0.5));
      for (let xx = xi0; xx <= xi1; xx++) {
        const xc = xx + 0.5, cv = cl(xc - xa + 0.5, 0, 1) * cl(xb - xc + 0.5, 0, 1);
        if (cv <= 0) continue;
        const dx = xc - s.mx, dy = yc - s.my, g = exp(-(dx * dx + dy * dy) * isg) * s.glow;
        const o = yy * W + xx;
        over(R, G, B, o, l0[0] + (l1[0] - l0[0]) * g, l0[1] + (l1[1] - l0[1]) * g, l0[2] + (l1[2] - l0[2]) * g, cv);
      }
    }
  }
  // the basal corner of each node, set off along its inward normal; cells grow a little as they squeeze
  const Tt = st.xs2;
  for (let i = 0; i < M; i++) {
    // where the ring turns sharply outwards the cells cannot be as tall as the radius they sit on
    const i0 = i === 0 ? M - 1 : i - 1, i2 = i === M - 1 ? 0 : i + 1;
    const e1x = x[i] - x[i0], e1y = y[i] - y[i0], e2x = x[i2] - x[i], e2y = y[i2] - y[i];
    const th = atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y);
    const T = T0 * (1 + 0.2 * min(1.2, act[i]));
    Tt[i] = th > 0.02 ? min(T, (0.9 * s.ds0) / th) : T;
  }
  for (let pass = 0; pass < 2; pass++) {
    let prev = Tt[M - 1];
    for (let i = 0; i < M; i++) {
      const cur = Tt[i], nxt = Tt[i === M - 1 ? 0 : i + 1];
      Tt[i] = min(cur, 0.25 * prev + 0.5 * cur + 0.25 * nxt);
      prev = cur;
    }
  }
  for (let i = 0; i < M; i++) {
    bx[i] = x[i] + nx[i] * Tt[i];
    by[i] = y[i] + ny[i] * Tt[i];
  }
  const wl = pal.wall, top = pal.top, bot = pal.bot, amb = pal.amb;
  // walls first: each cell as a dark quad that overlaps its neighbours a little, so no seam of ground shows through
  for (let c = 0; c < nc; c++) {
    const i = c << 1, j = (i + 2) % M;
    let tx = x[j] - x[i], ty = y[j] - y[i];
    const il = 0.45 / (sqrt(tx * tx + ty * ty) + 1e-6);
    tx *= il; ty *= il;
    QX[0] = x[i] - tx + nx[i] * 0.5; QY[0] = y[i] - ty + ny[i] * 0.5;
    QX[1] = x[j] + tx + nx[j] * 0.5; QY[1] = y[j] + ty + ny[j] * 0.5;
    QX[2] = bx[j] + tx - nx[j] * 0.5; QY[2] = by[j] + ty - ny[j] * 0.5;
    QX[3] = bx[i] - tx - nx[i] * 0.5; QY[3] = by[i] - ty - ny[i] * 0.5;
    setQuad();
    quadPaint(st, null, wl, wl, wl, 0, 0);
  }
  // the cells, shrunk a little on each side so the wall shows between them
  for (let c = 0; c < nc; c++) {
    const i = c << 1, m = i + 1, j = (i + 2) % M;
    let ax = x[j] - x[i], ay = y[j] - y[i];
    const wd = sqrt(ax * ax + ay * ay) + 1e-6, g = min(0.45, 0.17 * wd), k = g / wd;
    ax *= k; ay *= k;
    let ex = bx[j] - bx[i], ey = by[j] - by[i];
    const wb = sqrt(ex * ex + ey * ey) + 1e-6, kb = min(0.45, 0.17 * wb) / wb;
    ex *= kb; ey *= kb;
    QX[0] = x[i] + ax; QY[0] = y[i] + ay;
    QX[1] = x[j] - ax; QY[1] = y[j] - ay;
    QX[2] = bx[j] - ex; QY[2] = by[j] - ey;
    QX[3] = bx[i] + ex; QY[3] = by[i] + ey;
    setQuad();
    const a = (act[i] + act[m] * 2 + act[j]) * 0.25;
    const fl = 0.84 + 0.16 * sin(TAU * s.cfr[c] * t + s.cph[c]);
    quadPaint(st, s, top, bot, amb, a * fl, s.cvar[c]);
  }
}

// Paints the quad set up in QX/QY: in a flat colour when s is null, else as a cell (apical rim at v = 0, basal at 1).
function quadPaint(st, s, c0, c1, c2, act, vary) {
  const { R, G, B } = st;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < 4; k++) {
    if (QX[k] < x0) x0 = QX[k];
    if (QX[k] > x1) x1 = QX[k];
    if (QY[k] < y0) y0 = QY[k];
    if (QY[k] > y1) y1 = QY[k];
  }
  const xa = max(0, floor(x0 - 0.5)), xb = min(W - 1, ceil(x1 + 0.5)), ya = max(0, floor(y0 - 0.5)), yb = min(H - 1, ceil(y1 + 0.5));
  if (!s) {
    for (let yy = ya; yy <= yb; yy++)
      for (let xx = xa; xx <= xb; xx++) {
        const cv = cover(xx + 0.5, yy + 0.5);
        if (cv > 0) over(R, G, B, yy * W + xx, c0[0], c0[1], c0[2], cv);
      }
    return;
  }
  const amx = (QX[0] + QX[1]) * 0.5, amy = (QY[0] + QY[1]) * 0.5, dvx = (QX[2] + QX[3]) * 0.5 - amx, dvy = (QY[2] + QY[3]) * 0.5 - amy;
  const idv = 1 / (dvx * dvx + dvy * dvy + 1e-6), gain = 1 + 0.07 * vary, aa = cl(act, 0, 1.3);
  for (let yy = ya; yy <= yb; yy++)
    for (let xx = xa; xx <= xb; xx++) {
      const px = xx + 0.5, py = yy + 0.5, cv = cover(px, py);
      if (cv <= 0) continue;
      const v = cl(((px - amx) * dvx + (py - amy) * dvy) * idv, 0, 1);
      const ap = max(0, 1 - v * 2.1);
      let m = 0.1 * ap * ap + aa * (0.78 * ap * ap + 0.22 * ap) + 0.14 * aa * (1 - v);
      m = m > 1 ? 1 : m;
      const lift = 1 + 0.1 * aa * (1 - v);
      const r = (c0[0] + (c1[0] - c0[0]) * v) * gain * lift, g = (c0[1] + (c1[1] - c0[1]) * v) * gain * lift, b = (c0[2] + (c1[2] - c0[2]) * v) * gain * lift;
      over(R, G, B, yy * W + xx, r + (c2[0] - r) * m, g + (c2[1] - g) * m, b + (c2[2] - b) * m, cv);
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  buildPalette(st, st.k[0]);
  const { R, G, B, gnd } = st;
  for (let y = 0, o = 0; y < H; y++) {
    const k = 1 + 0.12 * (1 - abs(y - 64) / 64);
    for (let x = 0; x < W; x++, o++) {
      R[o] = gnd[0] * k;
      G[o] = gnd[1] * k;
      B[o] = gnd[2] * k;
    }
  }
  for (let i = 0; i < st.sacs.length; i++) drawSac(st, st.sacs[i], st.pal[i]);
  for (let o = 0, y = 0; y < H; y++)
    for (let xx = 0; xx < W; xx++, o++) display.setPixel(xx, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
