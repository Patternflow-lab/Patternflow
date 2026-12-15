// ===== Patternflow pattern =====
// Title:   Twin Lamellae
// Family:  twinning
// Idea:    A polished aggregate of big crystal grains under a load that rises and falls without repeating, where the grains best aligned with the load nucleate thin mirror-image lamellae at their boundaries, a tip runs across the grain at once and the lens then thickens slowly, hands the strain to the next grain, and retreats when the load eases while the grain boundaries drift and grains are born and consumed.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the Schmid and Boas resolved-shear rule (1935), the Bilby and Crocker crystallography of deformation twinning (1965) and the lens-shaped twin of Christian and Mahajan's review (1995), coloured like an EBSD orientation map seen between crossed polars
// Round:   304
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Stress=0..4, Grains=-1..1, Memory=-1..1
//
// Knob 1: Hue. Turns the orientation colours round the wheel; at 0 the grains are red, green and blue, with twins shifted to gold and violet on one variant and to rose and cyan on the other.
// Knob 2: Stress. 0 to 4, opening at 2. How hard the load pulls: at 0 no grain reaches its critical shear and the mosaic stays plain, near 2 the best aligned grains twin as the load swings, and at 4 nearly every grain is crossed by bands at the peak.
// Knob 3: Grains. -1 to 1, opening at 0 (about 24 grains). The grain size: at -1 thirteen big grains about 25 LEDs across, at 1 forty small ones. Grains are born from a point and consumed by their neighbours, so the mosaic never goes blank while it changes.
// Knob 4: Memory. -1 to 1, opening near the middle (0.06). Hysteresis: at -1 a twin lives only while the load holds it and thins as soon as the load eases, at 1 twins grow thick, stay after the load is gone and pile up until the grains' own lifetimes end them.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, sqrt, sin, cos, exp, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const MAXG = 48;         // grain slots
const PRE = 80;          // seconds run before the first frame
const BETA = 0.62;       // angle between the lattice axis and a twin plane, radians
const VTIP = 46;         // LEDs a second a twin tip runs
const TN0 = 0.34;        // critical resolved shear
const NUC = 0.3;         // nucleation rate a second per grain at its best
const H0 = -0.015;       // hue offset, so that knob 0 opens on a warm red rather than a pure one
const GROW = 3;          // seconds a new grain takes to grow from its point
const DIE = 3;           // seconds a consumed grain takes to shrink away
const TH = [0.3, 1.2, 1.97];     // the three orientation clusters of the texture: red, green and blue

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// orange and yellow at a middle value read as brown and olive on the panel, so those hues are lifted
const lift = (h) => {
  const x = (h - floor(h) - 0.1) / 0.07;
  return 1 + 0.5 * exp(-x * x);
};

// ---- random: one stream for the mosaic, one for the twins -----------------
function mkRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gs = (r) => (r() + r() + r() - 1.5) * 2;

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const sg = (Math.random() * 4294967296) >>> 0, sT = (Math.random() * 4294967296) >>> 0;
  const G = [];
  for (let i = 0; i < MAXG; i++) G.push({ mode: 0, gen: 0, nl: 0, fv: -1, cl: 0 });
  const rt = mkRng(sT);
  const ph = [];
  for (let i = 0; i < 10; i++) ph.push(rt() * TAU);
  params.st = {
    init: false, acc: 0, t: 0, t0: 0, rg: mkRng(sg), rt, ph,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    G, LS: [], nA: 0, cool: 0, turn: 5, L: 0.6, lou: 0, phi: 1.5, psi: 0,
    gX: new Float32Array(MAXG), gY: new Float32Array(MAXG), gW: new Float32Array(MAXG), aa: new Float32Array(MAXG),
    inv: new Int16Array(MAXG),
    lab: new Int16Array(NPX), bd: new Float32Array(NPX), T: new Float32Array(NPX), V: new Int8Array(NPX),
    col: new Float32Array(MAXG * 18), shd: new Float32Array(MAXG * 3), grc: new Float32Array(3),
  };
}

const effW = (g) => g.Wv - 760 * (1 - g.s) * (1 - g.s);
const targetN = (k3) => cl(Math.round(24 * exp(0.5 * k3)), 13, 40);

// the point of the panel farthest from every seed and from the edges
function holeAt(st, skip) {
  const r = st.rg, G = st.G;
  let bx = 32, by = 64, bs = -1;
  for (let c = 0; c < 18; c++) {
    const x = 3 + 58 * r(), y = 3 + 122 * r();
    let m = 2 * min(min(x, W - x), min(y, H - y));
    for (let i = 0; i < MAXG; i++) {
      const g = G[i];
      if (!g.mode || g.mode === 2 || g === skip) continue;
      const dx = g.x - x, dy = g.y - y, d = sqrt(dx * dx + dy * dy);
      if (d < m) m = d;
    }
    if (m > bs) { bs = m; bx = x; by = y; }
  }
  return [bx, by];
}

function birth(st, i, grow) {
  const G = st.G, g = G[i], r = st.rg;
  const [x, y] = holeAt(st, g);
  g.mode = grow ? 3 : 1; g.s = grow ? 0 : 1; g.age = grow ? 0 : 30 * r();
  g.x = x; g.y = y; g.vx = 0; g.vy = 0; g.Wv = 0;
  // the texture: grains pick the orientation cluster the fewest grains hold, so red, green and blue stay level
  const cnt = [0, 0, 0];
  for (let j = 0; j < MAXG; j++) if (G[j].mode && G[j] !== g) cnt[G[j].cl]++;
  const wt = cnt.map((n) => 1 / ((1 + n) * (1 + n))), tot = wt[0] + wt[1] + wt[2];
  let pick = r() * tot, k = 0;
  while (k < 2 && pick > wt[k]) { pick -= wt[k]; k++; }
  g.cl = k;
  g.th = TH[k] + cl(0.15 * gs(r), -0.2, 0.2);
  g.f = 0.8 + 0.4 * r();            // how much the neighbours load this grain
  g.tn = 0.86 + 0.34 * r();         // its own critical shear, relative
  g.spc = 0.36 + 0.1 * r();         // band spacing as a share of the grain spacing
  g.f1 = 0.011 + 0.02 * r(); g.p1 = r() * TAU; g.f2 = 0.017 + 0.02 * r(); g.p2 = r() * TAU;
  const a = r() * TAU;
  g.ux = cos(a); g.uy = sin(a);
  g.nl = 0; g.fv = -1;
  g.rad = 9;
}

function seed(st) {
  const n = targetN(st.ks[2]);
  for (let i = 0; i < n; i++) birth(st, i, false);
}

// ---- stress ---------------------------------------------------------------
function loadAt(t, ph) {
  return 0.61 + 0.27 * sin(TAU * 0.0113 * t + ph[0]) + 0.2 * sin(TAU * 0.0291 * t + ph[1]) + 0.16 * sin(TAU * 0.0611 * t + ph[2]) + 0.1 * sin(TAU * 0.1437 * t + ph[3]);
}

// ---- the mosaic -----------------------------------------------------------
function mosaic(st, dt) {
  const G = st.G, r = st.rg;
  let nA = 0;
  for (let i = 0; i < MAXG; i++) if (G[i].mode === 1 || G[i].mode === 3) nA++;
  st.nA = nA;
  const tgt = targetN(st.ks[2]);
  const spc = sqrt(NPX / max(8, tgt)), rmin = 0.7 * spc, bm = 0.42 * spc;
  const ve = exp(-dt / 4), we = exp(-dt / 22), wk = sqrt(1 - we * we);
  for (let i = 0; i < MAXG; i++) {
    const g = G[i];
    if (!g.mode) continue;
    g.age += dt;
    if (g.mode === 3) { g.s += dt / GROW; if (g.s >= 1) { g.s = 1; g.mode = 1; } }
    else if (g.mode === 2) { g.s -= dt / DIE; if (g.s <= 0) { g.s = 0; g.mode = 0; g.gen++; } }
    g.Wv = g.Wv * we + 62 * wk * gs(r);
    g.vx = g.vx * ve + 0.27 * sqrt(dt) * gs(r);
    g.vy = g.vy * ve + 0.27 * sqrt(dt) * gs(r);
    g.x += g.vx * dt; g.y += g.vy * dt;
    if (g.x < bm) g.x += 0.6 * (bm - g.x) * dt * 3;
    if (g.x > W - bm) g.x -= 0.6 * (g.x - (W - bm)) * dt * 3;
    if (g.y < bm) g.y += 0.6 * (bm - g.y) * dt * 3;
    if (g.y > H - bm) g.y -= 0.6 * (g.y - (H - bm)) * dt * 3;
    g.rad = 0.5 * spc;
  }
  // seeds keep their distance
  for (let i = 0; i < MAXG; i++) {
    const a = G[i];
    if (a.mode !== 1 && a.mode !== 3) continue;
    for (let j = i + 1; j < MAXG; j++) {
      const b = G[j];
      if (b.mode !== 1 && b.mode !== 3) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 < rmin * rmin && d2 > 1e-4) {
        const d = sqrt(d2), k = 0.45 * (rmin - d) * dt / d;
        a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k;
      }
    }
  }
  // births and deaths: follow the grain count the knob asks for, and now and then replace one grain
  st.cool -= dt; st.turn -= dt;
  if (st.cool <= 0) {
    if (nA < tgt) {
      let f = -1;
      for (let i = 0; i < MAXG; i++) if (!G[i].mode) { f = i; break; }
      if (f >= 0) { birth(st, f, true); st.cool = nA < tgt - 3 ? 0.25 : 0.8; }
    } else if (nA > tgt) {
      const c = [];
      for (let i = 0; i < MAXG; i++) if (G[i].mode === 1) c.push(i);
      if (c.length) { G[c[floor(r() * c.length)]].mode = 2; st.cool = nA > tgt + 3 ? 0.25 : 0.8; }
    } else if (st.turn <= 0) {
      const c = [];
      for (let i = 0; i < MAXG; i++) if (G[i].mode === 1 && G[i].age > 14) c.push(i);
      if (c.length) G[c[floor(r() * c.length)]].mode = 2;
      st.turn = (150 / tgt) * (0.5 + r());
    }
  }
}

// ---- twins ----------------------------------------------------------------
// the stretch of the line o + s*t that lies inside grain g and the panel
function chord(st, g, ox, oy, tx, ty, out) {
  let lo = -1e9, hi = 1e9;
  const G = st.G, gw = effW(g), gq = g.x * g.x + g.y * g.y;
  for (let i = 0; i < MAXG; i++) {
    const h = G[i];
    if (h === g || !h.mode) continue;
    const ex = h.x - g.x, ey = h.y - g.y;
    const K = h.x * h.x + h.y * h.y - gq - (effW(h) - gw) - 2 * (ox * ex + oy * ey);
    const te = 2 * (tx * ex + ty * ey);
    if (te > 1e-6) { const s = K / te; if (s < hi) hi = s; }
    else if (te < -1e-6) { const s = K / te; if (s > lo) lo = s; }
    else if (K < 0) return false;
  }
  const clip = (o, t, a, b) => {
    if (t > 1e-6) { lo = max(lo, (a - o) / t); hi = min(hi, (b - o) / t); }
    else if (t < -1e-6) { lo = max(lo, (b - o) / t); hi = min(hi, (a - o) / t); }
  };
  clip(ox, tx, 0, W); clip(oy, ty, 0, H);
  if (hi - lo < 8) return false;
  out[0] = lo; out[1] = hi;
  return true;
}

const chd = [0, 0];

function addLamella(st, gi, v, cx, cy, tx, ty, lf0, cap, sym, depth, far) {
  const rt = st.rt, g = st.G[gi];
  const l = {
    g: gi, gen: g.gen, v, a: g.th + (v ? -BETA : BETA), cx, cy, tx, ty, lf: lf0, lb: sym ? lf0 : min(lf0, 2.2), cap, sym, stage: 0,
    w: 2.3, wmax: 2.6 + 1.3 * rt(), age: 0, life: (45 + 130 * rt()), fade: false, depth, far, vt: VTIP * (0.8 + 0.4 * rt()),
  };
  st.LS.push(l);
  g.nl++; g.fv = v;
  return l;
}

// try to start a lamella of variant v in grain gi
function nucleate(st, gi, v) {
  const rt = st.rt, g = st.G[gi], LS = st.LS;
  const a = g.th + (v ? -BETA : BETA), tx = cos(a), ty = sin(a), nx = -ty, ny = tx;
  const sp = g.spc * sqrt(NPX / max(8, st.nA));
  let best = -1, bo = null;
  for (let k = 0; k < 7; k++) {
    const d = (rt() * 2 - 1) * g.rad * 0.95, ox = g.x + nx * d, oy = g.y + ny * d;
    let m = 1e9;
    for (let n = 0; n < LS.length; n++) {
      const l = LS[n];
      if (l.g !== gi || l.fade) continue;
      const lat = abs((l.cx - ox) * nx + (l.cy - oy) * ny);
      if (lat < m) m = lat;
    }
    if (m < sp) continue;
    if (!chord(st, g, ox, oy, tx, ty, chd)) continue;
    const sc = min(m, 40) + (chd[1] - chd[0]) * 0.2 + rt();
    if (sc > best) { best = sc; bo = [ox, oy, chd[0], chd[1]]; }
  }
  if (!bo) return false;
  const [ox, oy, lo, hi] = bo, len = hi - lo;
  if (rt() < 0.72) {
    const atLo = rt() < 0.5, s0 = atLo ? lo : hi, dir = atLo ? 1 : -1;
    const cx = ox + tx * s0 + tx * dir * 0.4, cy = oy + ty * s0 + ty * dir * 0.4;
    addLamella(st, gi, v, cx, cy, tx * dir, ty * dir, 0.5, len + 3, false, 0, [cx + tx * dir * len, cy + ty * dir * len]);
  } else {
    const s0 = lo + len * (0.25 + 0.5 * rt());
    const cx = ox + tx * s0, cy = oy + ty * s0;
    addLamella(st, gi, v, cx, cy, tx, ty, 0.5, max(s0 - lo, hi - s0) + 3, true, 0, null);
  }
  return true;
}

// a tip that reaches a grain boundary can start a lamella in the grain across it
function transfer(st, l, qx, qy) {
  const rt = st.rt, G = st.G;
  if (l.depth >= 4 || rt() > 0.8) return;
  const tx = l.tx, ty = l.ty;
  const px = qx + tx * 1.5, py = qy + ty * 1.5;
  if (px < 1 || px > W - 1 || py < 1 || py > H - 1) return;
  let hi = -1, bc = 1e9;
  for (let i = 0; i < MAXG; i++) {
    const h = G[i];
    if (i === l.g || h.mode !== 1) continue;
    const dx = px - h.x, dy = py - h.y, c = dx * dx + dy * dy - effW(h);
    if (c < bc) { bc = c; hi = i; }
  }
  if (hi < 0) return;
  const h = G[hi], Lam = pow(st.ks[1] / 2, 0.7), Hh = (st.ks[3] + 1) / 2;
  const m0 = sin(2 * (h.th + BETA - st.phi)), m1 = sin(2 * (h.th - BETA - st.phi));
  let v = m0 > m1 ? 0 : 1;
  if (h.fv >= 0) v = h.fv;
  const S = Lam * st.L * h.f * (v ? m1 : m0), tn = TN0 * h.tn, tr = tn * (1 - 0.92 * Hh);
  if (S < max(1.05 * tr, 0.62 * tn)) return;
  const a = h.th + (v ? -BETA : BETA);
  let hx = cos(a), hy = sin(a);
  if ((h.x - qx) * hx + (h.y - qy) * hy < 0) { hx = -hx; hy = -hy; }
  // not on top of a band the grain already has
  const nx = -hy, ny = hx, sp = h.spc * sqrt(NPX / max(8, st.nA));
  for (const o of st.LS) if (o.g === hi && !o.fade && abs((o.cx - qx) * nx + (o.cy - qy) * ny) < 0.8 * sp) return;
  if (!chord(st, h, qx + hx * 1.2, qy + hy * 1.2, hx, hy, chd)) return;
  const hiS = chd[1], loS = chd[0];
  if (loS > 3 || hiS < 7) return;
  const len = hiS;
  addLamella(st, hi, v, qx + hx * 1.2, qy + hy * 1.2, hx, hy, 0.5, len + 3, false, l.depth + 1, [qx + hx * (len + 1.2), qy + hy * (len + 1.2)]);
}

function twins(st, dt) {
  const G = st.G, rt = st.rt, LS = st.LS;
  const Lam = pow(st.ks[1] / 2, 0.7), Hh = (st.ks[3] + 1) / 2, phi = st.phi, L = st.L;
  for (let i = 0; i < MAXG; i++) { G[i].nl = 0; G[i].fv = -1; }
  // the lamellae
  for (let n = LS.length - 1; n >= 0; n--) {
    const l = LS[n], g = G[l.g];
    if (!g.mode || g.gen !== l.gen) { LS.splice(n, 1); continue; }
    const m = sin(2 * (l.a - phi));
    const S = Lam * L * g.f * m, tn = TN0 * g.tn, tr = tn * (1 - 0.92 * Hh);
    l.age += dt;
    if (!l.fade && l.age > l.life * (0.6 + 0.8 * Hh)) l.fade = true;
    // the tip runs at once
    if (l.stage === 0) {
      l.lf += l.vt * dt;
      if (l.sym) l.lb = l.lf; else l.lb = min(l.lf, 2.2);
      if (l.lf >= l.cap) {
        l.lf = l.cap; l.stage = 1;
        if (l.sym) l.lb = l.cap;
        if (l.far && !l.fade) transfer(st, l, l.far[0], l.far[1]);
      }
    }
    // then it thickens slowly, or retreats when the load eases
    let tw = 0;
    if (!l.fade && g.mode === 1 && S >= tr) {
      const u = (S - tr) / (0.45 * tn + 0.35 * (tn - tr) + 0.02);
      tw = l.wmax * (0.85 + 0.25 * Hh) * cl(0.55 + 0.45 * u, 0.55, 1);
    }
    if (l.w < tw) l.w = min(tw, l.w + (0.17 + 0.12 * min(1, (S - tr) / tn)) * dt);
    else if (l.w > tw) l.w = max(tw, l.w - (g.mode === 2 ? 3 : 1.5 - 0.8 * Hh) * dt);
    if (l.w < 0.25) { LS.splice(n, 1); continue; }
    if (!l.fade) { g.nl++; g.fv = l.v; }
  }
  // nucleation
  for (let i = 0; i < MAXG; i++) {
    const g = G[i];
    if (g.mode !== 1 || g.s < 0.99 || g.age < 3 || LS.length > 130) continue;
    const m0 = sin(2 * (g.th + BETA - phi)), m1 = sin(2 * (g.th - BETA - phi));
    const v = g.fv >= 0 ? g.fv : m0 > m1 ? 0 : 1;
    const S = Lam * L * g.f * (v ? m1 : m0), tn = TN0 * g.tn * 1.08;
    if (S <= tn) continue;
    const rate = NUC * (0.15 + min(1, (S - tn) / (0.6 * tn)) * 0.85);
    if (rt() < 1 - exp(-rate * dt)) nucleate(st, i, v);
  }
}

function step(st, dt) {
  const t = (st.t += dt), ph = st.ph;
  st.lou = st.lou * exp(-dt / 9) + 0.045 * sqrt(dt) * gs(st.rt);
  st.L = cl(loadAt(t + st.t0, ph) + st.lou, 0.02, 1.35);
  st.phi = 1.45 + 0.55 * sin(TAU * 0.0071 * t + ph[4]) + 0.28 * sin(TAU * 0.0197 * t + ph[5]);
  st.psi = 0.35 * sin(TAU * 0.0137 * t + ph[6]) + 0.2 * sin(TAU * 0.0331 * t + ph[7]) + 0.012 * t;
  mosaic(st, dt);
  twins(st, dt);
}

// ---- frame ----------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // the load opens rising through the middle, so the first frame already has twins and some in mid-growth
    for (let t0 = 0; t0 < 600; t0 += 0.5) {
      const a = loadAt(PRE + t0, st.ph), b = loadAt(PRE + t0 + 1, st.ph), c = loadAt(PRE + t0 - 15, st.ph);
      if (a > 0.62 && a < 0.85 && b - a > 0.004 && c > 0.2 && c < 0.6) { st.t0 = t0; break; }
    }
    seed(st);
    while (st.t < PRE) step(st, 1 / 15);
  }
  const a = 1 - exp(-d / 0.3);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.acc += d;
  while (st.acc >= 1 / 30) {
    step(st, 1 / 30);
    st.acc -= 1 / 30;
  }
}

function raster(st, l, gn) {
  const { lab, T, V } = st;
  const tx = l.tx, ty = l.ty, nx = -ty, ny = tx;
  const lf = l.lf * cl((l.w - 0.2) / 1.5, 0, 1), lb = l.lb * cl((l.w - 0.2) / 1.5, 0, 1);
  if (lf < 0.5) return;
  const hw = 0.5 * l.w + 1.6;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < 4; k++) {
    const u = k & 1 ? lf : -lb, v = k & 2 ? hw : -hw;
    const x = l.cx + u * tx + v * nx, y = l.cy + u * ty + v * ny;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  x0 = max(0, floor(x0)); x1 = min(W - 1, floor(x1)); y0 = max(0, floor(y0)); y1 = min(H - 1, floor(y1));
  const fa = cl(l.w / 1.3, 0, 1), vv = l.v + 1, h2 = 0.5 * l.w;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - l.cy;
    for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
      if (lab[o] !== gn) continue;
      const dx = x + 0.5 - l.cx, u = dx * tx + dy * ty, v = -dx * ty + dy * tx;
      if (u < -lb || u > lf) continue;
      const q = u > 0 ? u / lf : -u / lb, hh = h2 * (1 - pow(q, 2.4));
      const a = cl(hh - abs(v) + 0.5, 0, 1) * fa;
      if (a > T[o]) { T[o] = a; V[o] = vv; }
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { G, gX, gY, gW, aa, inv, lab, bd, T, V, col, shd, grc } = st;
  const t = st.t, hk = st.ks[0], psi = st.psi;
  // alive grains, their colours and shading
  let NA = 0;
  inv.fill(-1);
  for (let i = 0; i < MAXG; i++) {
    const g = G[i];
    if (!g.mode) continue;
    gX[NA] = g.x; gY[NA] = g.y; gW[NA] = effW(g);
    inv[i] = NA;
    const hue0 = 0.4 * (g.th - 0.35) + H0 + hk + 0.022 * sin(TAU * g.f1 * t + g.p1);
    const pb = 0.5 - 0.5 * cos(4 * (g.th - psi));
    const br = 1 + 0.05 * sin(TAU * g.f2 * t + g.p2);
    // two colours per grain, one at each end of its tilt, so that a grain is not a flat tile
    for (let e = 0; e < 2; e++) {
      const hue = hue0 + (e ? 0.02 : -0.02), bm = br * (e ? 1.07 : 0.93), o0 = NA * 18 + e * 9;
      hsv(hue, 0.93, min(1, (0.46 + 0.22 * pb) * bm * lift(hue)), grc, 0);
      col[o0] = grc[0]; col[o0 + 1] = grc[1]; col[o0 + 2] = grc[2];
      for (let v = 0; v < 2; v++) {
        const sg = v ? -1 : 1;
        const pt = 0.5 - 0.5 * cos(4 * (g.th + sg * 2 * BETA - psi));
        const th = hue + sg * 0.165 + 0.02 * sin(TAU * g.f2 * t + g.p1);
        hsv(th, 0.8, min(1, (0.6 + 0.28 * pt) * bm * lift(th)), grc, 0);
        const o = o0 + 3 + v * 3;
        col[o] = grc[0]; col[o + 1] = grc[1]; col[o + 2] = grc[2];
      }
    }
    shd[NA * 3] = g.ux / (g.rad * 1.6); shd[NA * 3 + 1] = g.uy / (g.rad * 1.6);
    NA++;
  }
  // nearest grain of every LED, and how far it lies from the boundary
  for (let y = 0, o = 0; y < H; y++) {
    const yc = y + 0.5;
    for (let n = 0; n < NA; n++) { const dy = yc - gY[n]; aa[n] = dy * dy - gW[n]; }
    for (let x = 0; x < W; x++, o++) {
      const xc = x + 0.5;
      let c1 = 1e9, c2 = 1e9, c3 = 1e9, i1 = 0, i2 = 0, i3 = 0;
      for (let n = 0; n < NA; n++) {
        const dx = xc - gX[n], c = dx * dx + aa[n];
        if (c < c3) {
          if (c < c2) {
            c3 = c2; i3 = i2;
            if (c < c1) { c2 = c1; i2 = i1; c1 = c; i1 = n; } else { c2 = c; i2 = n; }
          } else { c3 = c; i3 = n; }
        }
      }
      lab[o] = i1;
      let d = 9;
      if (NA > 1 && c2 - c1 < 160) {
        const ex = gX[i1] - gX[i2], ey = gY[i1] - gY[i2];
        d = (c2 - c1) / (2 * sqrt(ex * ex + ey * ey) + 1e-6);
        if (NA > 2 && c3 - c1 < 160) {
          const fx = gX[i1] - gX[i3], fy = gY[i1] - gY[i3], d3 = (c3 - c1) / (2 * sqrt(fx * fx + fy * fy) + 1e-6);
          if (d3 < d) d = d3;
        }
      }
      bd[o] = d;
    }
  }
  // the lamellae
  T.fill(0);
  const LS = st.LS;
  for (let n = 0; n < LS.length; n++) {
    const l = LS[n], gn = inv[l.g];
    if (gn < 0) continue;
    raster(st, l, gn);
  }
  // compose
  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) {
      const n = lab[o], c = n * 18;
      const u = cl(0.5 + shd[n * 3] * (x + 0.5 - gX[n]) + shd[n * 3 + 1] * (y + 0.5 - gY[n]), 0, 1), sh = 0.95 + 0.1 * u;
      const a = T[o], q = a > 0 ? 3 + (V[o] - 1) * 3 : 0;
      let r = col[c] + (col[c + 9] - col[c]) * u, g = col[c + 1] + (col[c + 10] - col[c + 1]) * u, b = col[c + 2] + (col[c + 11] - col[c + 2]) * u;
      if (a > 0) {
        const r2 = col[c + q] + (col[c + q + 9] - col[c + q]) * u, g2 = col[c + q + 1] + (col[c + q + 10] - col[c + q + 1]) * u, b2 = col[c + q + 2] + (col[c + q + 11] - col[c + q + 2]) * u;
        r += (r2 - r) * a; g += (g2 - g) * a; b += (b2 - b) * a;
      }
      const k = sh * (1 - cl((1.45 - bd[o]) / 1.0, 0, 1));
      display.setPixel(x, y, cl(r * k, 0, 255) + 0.5 | 0, cl(g * k, 0, 255) + 0.5 | 0, cl(b * k, 0, 255) + 0.5 | 0);
    }
  }
}
