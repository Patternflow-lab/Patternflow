// ===== Patternflow pattern =====
// Title:   Sgraffito Slab
// Family:  sgraffito
// Idea:    A slab of three coloured slips is carved by two or three wandering styluses that scratch smooth calligraphic grooves through the dark top layer to terracotta and, pressing deeper, to cream, each groove with a lit lip and a shadowed lip, while from time to time a wide soft brush of fresh slip sweeps across and buries the old carving.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sgraffito, the technique of scratching through a top layer of slip or plaster to show the colour beneath, as in Renaissance wall decoration and slipware pottery (from memory); the stylus path and the re-slipping are original, pattern round 330
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.6..3, Cut=4..7, Wash=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the three slips round the colour wheel together; at 0 the top layer is indigo-black, the middle one terracotta and the ground cream.
// Knob 2: Speed. 0.6 to 3, opening at 2. How fast the stylus moves: 7 LED a second for each unit, so 14 at the opening and 21 at 3, a little slower where it presses deep and up to 1.8 times faster while the slab is nearly bare.
// Knob 3: Cut. 4 to 7, opening at 4. The mean width of the groove in LED. The stylus cuts between 0.55 and 1.25 of that, so the opening gives grooves 2.2 to 5 LED wide and 7 gives 3.9 to 8.8.
// Knob 4: Wash. -1 to 1, opening at 0.06. How often and how fast the slab is brushed over with fresh slip, and how fast the grooves fill in by themselves. At -1 a brush comes about every 220 s and takes 8 s to cross, and a deep groove lasts 114 s. At the opening a brush comes every 35 s or so, crosses in 5 s, and a deep groove lasts 61 s. At 1 a brush comes every 10 s or so, crosses in 3 s, and a deep groove lasts 33 s. Tap K4 to brush the slab now.
//
// The slab is a depth field D of 64 by 128 cells: 0 for untouched top slip, 1 for carved down to the
// ground. A cell is top colour below 0.35, terracotta from 0.35 to 0.75 and cream above, and the edge
// between two colours is one LED wide whatever the slope, so a deep groove has a cream floor and a
// terracotta border. The relief is lit from the upper left: the slope of D, dotted with the light
// direction (-0.8, -0.6), brightens the wall that faces the lamp and darkens the other one. Each
// groove has a shoulder beside it, about 1.5 LED wide and never deeper than 0.28 of the cut, that is
// too shallow to change colour and only carries the light, so the bevel shows as a bright lip on the
// lower right and a dark one on the upper left. The top slip has a faint smooth grain (cells of 5 by 4
// and 14 by 9 LED) and a tone of its own wherever an earlier brush left it.
// Each stylus walks a path whose curvature is four sines of its own arc length, wavelengths of 8 to
// 100 LED chosen at random for each stroke so nothing repeats, plus a swoop every 40 to 110 LED: a
// spiral of 1 to 1.5 turns, a long S, or a meander of three to five tight turns. The curvature is
// low-passed over 3.5 LED. Pressure is two more sines. It sets the depth (0.45 to 1.15, so a light
// pass shows terracotta and a deep one cream), the width and the speed, and a stroke tapers over its
// first 9 and last 14 LED. Each stamp is a disc with a depth of 1 - q^1.8 (q the distance over the
// radius) and takes the larger of itself and the field; three or more stamps a frame, never more than
// 0.7 LED apart. Up to three strokes run at once, the second starting after about 5 s and the third
// after about 11 s, each 80 to 260 LED long. A stroke starts at the least carved of twelve places, or
// at the border for three in ten, aims at the least carved of six places, is steered that way when it
// comes within 15 LED of a side and ends if it leaves the slab.
// D falls by a fixed amount a second, which turns an old groove from cream to terracotta to covered
// one part at a time from its tail. A brush is a front that crosses the slab from a random side at a
// random angle, its edge 5 to 9 LED of feather and wavy by up to 7 LED. A cell it passes keeps 55 to
// 90 percent of its depth, or in one brush of eight (when the slab is more than a tenth carved) 12 to
// 30 percent, and takes a new top tone. Patches of about 11 by 15 LED, different for each brush, are
// brushed dry: the cut is up to 85 percent weaker there, so some old grooves stay.
// The share of cells deeper than 0.4 sets how often a stylus may start again. It is full below 0.12
// and falls to a tenth at 0.22, so a slab that nobody washes settles at about a fifth carved.
// The first frame is taken after 60 s of this.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, atan2 } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hsv(h, s, v) {
  h = h - floor(h);
  const i = floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const k = i % 6;
  const r = k === 0 ? v : k === 1 ? q : k === 2 ? p : k === 3 ? p : k === 4 ? t : v;
  const g = k === 0 ? t : k === 1 ? v : k === 2 ? v : k === 3 ? q : k === 4 ? p : p;
  const b = k === 0 ? p : k === 1 ? p : k === 2 ? t : k === 3 ? v : k === 4 ? v : q;
  return [r * 255, g * 255, b * 255];
}

function makeNoise(r, sx, sy, w, h) {
  const gw = ceil((w || W) / sx) + 2, gh = ceil((h || H) / sy) + 2;
  const L = new Float32Array(gw * gh);
  for (let i = 0; i < L.length; i++) L[i] = r() * 2 - 1;
  return (x, y) => {
    const u = x / sx, v = y / sy;
    const ix = floor(u), iy = floor(v);
    const fx = sstep(u - ix), fy = sstep(v - iy);
    const a = L[iy * gw + ix], b = L[iy * gw + ix + 1], c = L[(iy + 1) * gw + ix], d = L[(iy + 1) * gw + ix + 1];
    const top = a + (b - a) * fx;
    return top + (c + (d - c) * fx - top) * fy;
  };
}

export function setup(P) {
  const seed = floor(Math.random() * 4294967296) >>> 0;
  P.rs = rng(seed ^ 0x9e3779b9);
  P.rb = rng(seed ^ 0x85ebca6b);
  const rg = rng(seed ^ 0xc2b2ae35);
  P.D = new Float32Array(N);
  P.T = new Float32Array(N);
  P.grain = new Float32Array(N);
  P.edge = new Float32Array(N);
  const n1 = makeNoise(rg, 5.5, 4), n2 = makeNoise(rg, 14, 9), n3 = makeNoise(rg, 7, 5), n4 = makeNoise(rg, 30, 44);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      P.grain[i] = cl(1.5 * (0.6 * n1(x + 0.5, y + 0.5) + 0.4 * n2(x + 0.5, y + 0.5)), -1, 1);
      P.edge[i] = n3(x + 0.5, y + 0.5);
      P.T[i] = cl(0.55 * n4(x + 0.5, y + 0.5) * 1.6, -1, 1);
    }
  P.hole = new Float32Array(4 * N);
  const nh = makeNoise(rg, 11, 15, 2 * W, 2 * H);
  for (let y = 0; y < 2 * H; y++)
    for (let x = 0; x < 2 * W; x++) P.hole[y * 2 * W + x] = nh(x + 0.5, y + 0.5);
  const r = P.rs;
  P.slots = [
    { st: null, wait: 0.2 },
    { st: null, wait: 4 + 3 * r() },
    { st: null, wait: 8 + 6 * r() },
  ];
  P.blk = new Float32Array(128);
  P.F = 0;
  P.E = 1;
  P.fAcc = 0;
  P.brushes = [];
  P.nextBrush = 12 + 12 * P.rb();
  P.lastSide = -1;
  P.warm = false;
  P.hue = 0;
  P.spd = 11;
  P.cut = 3;
  P.u = 0.53;
  P.dec = 0.0125;
  P.cols = null;
}

// Swoops: a spiral, a long S or a meander. Each is a curvature as a function of the arc length ss.
function makeSwoop(r, s0) {
  const pick = r();
  const sign = r() < 0.5 ? -1 : 1;
  if (pick < 0.34) {
    const R0 = 17 + 7 * r(), R1 = 6 + 2 * r();
    const turns = 1 + 0.5 * r();
    const inward = r() < 0.6;
    const Ls = (turns * TAU * (R0 - R1)) / log(R0 / R1);
    return { type: 0, s0, Ls, sign, R0: inward ? R0 : R1, R1: inward ? R1 : R0 };
  }
  if (pick < 0.68) {
    const Ls = 70 + 50 * r();
    const phi = 1.5 + 0.8 * r();
    return { type: 1, s0, Ls, sign, A: (phi * PI) / Ls };
  }
  const n = 3 + floor(r() * 3);
  const R = 4.6 + 1.8 * r();
  const segs = [];
  let Ls = 0, sg = sign;
  for (let i = 0; i < n; i++) {
    const len = PI * R * (0.75 + 0.25 * r());
    segs.push({ a: Ls, b: Ls + len, k: sg / R });
    Ls += len;
    sg = -sg;
    Ls += 3 + 6 * r();
  }
  return { type: 2, s0, Ls, sign, segs };
}

function swoopK(sw, ss) {
  if (sw.type === 0) {
    const f = ss / sw.Ls;
    return sw.sign / (sw.R0 + (sw.R1 - sw.R0) * f);
  }
  if (sw.type === 1) return sw.sign * sw.A * sin((TAU * ss) / sw.Ls);
  for (let i = 0; i < sw.segs.length; i++) if (ss >= sw.segs[i].a && ss < sw.segs[i].b) return sw.segs[i].k;
  return 0;
}

function spawnStroke(P) {
  const r = P.rs;
  const st = {};
  st.fromEdge = r() < 0.3;
  if (st.fromEdge) {
    const side = floor(r() * 4);
    if (side === 0) { st.x = -2; st.y = 8 + 112 * r(); st.th = (r() - 0.5) * 1.0; }
    else if (side === 1) { st.x = W + 2; st.y = 8 + 112 * r(); st.th = PI + (r() - 0.5) * 1.0; }
    else if (side === 2) { st.x = 6 + 52 * r(); st.y = -2; st.th = PI / 2 + (r() - 0.5) * 1.0; }
    else { st.x = 6 + 52 * r(); st.y = H + 2; st.th = -PI / 2 + (r() - 0.5) * 1.0; }
  } else {
    let best = 1e9, bx = 32, by = 64;
    for (let c = 0; c < 12; c++) {
      const x = 7 + 50 * r(), y = 8 + 112 * r();
      const dd = P.blk[(y >> 3) * 8 + (x >> 3)] + 0.04 * r();
      if (dd < best) { best = dd; bx = x; by = y; }
    }
    st.x = bx;
    st.y = by;
  }
  let ba = 1e9;
  st.aimx = 32;
  st.aimy = 64;
  for (let c = 0; c < 6; c++) {
    const x = 8 + 48 * r(), y = 8 + 112 * r();
    const dd = P.blk[(y >> 3) * 8 + (x >> 3)] + 0.04 * r();
    if (dd < ba) { ba = dd; st.aimx = x; st.aimy = y; }
  }
  if (!st.fromEdge) st.th = atan2(st.aimy - st.y, st.aimx - st.x) + (r() - 0.5) * 2.2;
  st.s = 0;
  st.L = 80 + 180 * r();
  st.pace = 0.8 + 0.45 * r();
  st.cutMul = 0.85 + 0.3 * r();
  st.steer = r() < 0.2 ? 0.25 : 1 + 0.7 * r();
  st.kf = 0;
  st.a1 = 0.042 * (0.7 + 0.6 * r()); st.l1 = 37 + 16 * r(); st.p1 = r() * TAU;
  st.a2 = 0.03 * (0.7 + 0.6 * r()); st.l2 = 61 + 36 * r(); st.p2 = r() * TAU;
  st.a3 = 0.022 * (0.7 + 0.6 * r()); st.l3 = 17 + 10 * r(); st.p3 = r() * TAU;
  st.a4 = 0.01; st.l4 = 8 + 5 * r(); st.p4 = r() * TAU;
  st.pl1 = 23 + 14 * r(); st.pp1 = r() * TAU;
  st.pl2 = 53 + 30 * r(); st.pp2 = r() * TAU;
  st.sw = null;
  st.nextSw = 30 + 50 * r();
  st.out = false;
  return st;
}

function pressure(st, s) {
  const w = 0.55 * sin((TAU * s) / st.pl1 + st.pp1) + 0.45 * sin((TAU * s) / st.pl2 + st.pp2);
  return cl(0.55 + 0.75 * w, 0, 1);
}

function stamp(P, cx, cy, rad, depth) {
  const D = P.D, E = P.edge;
  const reach = rad * 1.6;
  const x0 = max(0, floor(cx - reach - 1)), x1 = min(W - 1, ceil(cx + reach + 1));
  const y0 = max(0, floor(cy - reach - 1)), y1 = min(H - 1, ceil(cy + reach + 1));
  const inv = 1 / rad, sk0 = rad * 0.9, skInv = 1 / (rad * 0.7), shoulder = 0.28 * depth;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      const dx = x + 0.5 - cx;
      let d = sqrt(dx * dx + dy * dy) + 0.45 * E[i];
      if (d >= reach) continue;
      if (d < 0) d = 0;
      let v = 0;
      if (d < rad) v = depth * (1 - Math.pow(d * inv, 1.8));
      const sk = shoulder * (1 - sstep((d - sk0) * skInv));
      if (sk > v) v = sk;
      if (v > D[i]) D[i] = v;
    }
  }
}

function stepStroke(P, st, dt) {
  const r = P.rs;
  const p0 = pressure(st, st.s);
  const v = P.spd * st.pace * (1.3 - 0.6 * p0) * (1 + 0.8 * cl((0.1 - P.F) / 0.1, 0, 1));
  const dist = v * dt;
  const n = max(3, ceil(dist / 0.7));
  const ds = dist / n;
  for (let k = 0; k < n; k++) {
    st.s += ds;
    const s = st.s;
    let kap =
      st.a1 * sin((TAU * s) / st.l1 + st.p1) +
      st.a2 * sin((TAU * s) / st.l2 + st.p2) +
      st.a3 * sin((TAU * s) / st.l3 + st.p3) +
      st.a4 * sin((TAU * s) / st.l4 + st.p4);
    let steerMul = 1;
    if (st.sw) {
      const ss = s - st.sw.s0;
      if (ss >= st.sw.Ls) {
        st.sw = null;
        st.nextSw = s + 40 + 70 * r();
      } else {
        const m = sstep(ss / 5) * sstep((st.sw.Ls - ss) / 5);
        kap = kap * (1 - m) + swoopK(st.sw, ss) * m;
        steerMul = 0.5;
      }
    } else if (s >= st.nextSw) {
      st.sw = makeSwoop(r, s);
      if (s + st.sw.Ls + 14 > st.L) st.L = s + st.sw.Ls + 14;
    }
    const dx = st.x - W / 2, dy = st.y - H / 2;
    const ex = max(0, abs(dx) - (W / 2 - 15)) / 12;
    const ey = max(0, abs(dy) - (H / 2 - 14)) / 12;
    const prox = min(1, max(ex, ey));
    if (prox > 0) {
      let da = atan2(st.aimy - st.y, st.aimx - st.x) - st.th;
      da -= TAU * floor((da + PI) / TAU);
      kap += st.steer * steerMul * prox * cl(da * 1.6, -1, 1) * 0.17;
    }
    st.kf += (kap - st.kf) * (1 - exp(-ds / 3.5));
    st.th += st.kf * ds;
    st.x += cos(st.th) * ds;
    st.y += sin(st.th) * ds;
    if (st.x < -4 || st.x > W + 4 || st.y < -4 || st.y > H + 4) {
      if (s > 6) { st.out = true; return; }
    }
    const pr = pressure(st, s);
    const up = st.fromEdge && s < 12 ? 1 : 0.2 + 0.8 * sstep(s / 9);
    const down = 0.15 + 0.85 * sstep((st.L - s) / 14);
    const pe = pr * min(up, down);
    const depth = 0.45 + 0.7 * pe;
    const rad = 0.5 * P.cut * st.cutMul * (0.55 + 0.7 * pe);
    stamp(P, st.x, st.y, rad, depth);
  }
  if (st.s >= st.L) st.out = true;
}

function startBrush(P) {
  const r = P.rb;
  let side = floor(r() * 4);
  if (side === P.lastSide) side = (side + 1 + floor(r() * 3)) % 4;
  P.lastSide = side;
  const a = [PI / 2, -PI / 2, 0, PI][side] + (r() - 0.5) * 0.7;
  const nx = cos(a), ny = sin(a);
  let smin = 1e9, smax = -1e9, umin = 1e9, umax = -1e9;
  for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    const s = cx * nx + cy * ny, u = -cx * ny + cy * nx;
    if (s < smin) smin = s;
    if (s > smax) smax = s;
    if (u < umin) umin = u;
    if (u > umax) umax = u;
  }
  const feather = 5 + 4 * r();
  const cross = 8 - 5 * P.u;
  const margin = feather / 2 + 8;
  const span = smax - smin + 2 * margin;
  const tab = [];
  const ph1 = r() * TAU, ph2 = r() * TAU, ph3 = r() * TAU, ph4 = r() * TAU;
  const A1 = 3 + 1.5 * r();
  const cnt = ceil((umax - umin) * 2) + 3;
  for (let i = 0; i < cnt; i++) {
    const u = umin + i * 0.5;
    tab.push(A1 * sin(0.047 * u + ph1) + 2 * sin(0.113 * u + ph2) + 1.2 * sin(0.231 * u + ph3));
  }
  const keep = r() < 0.12 && P.F > 0.1 ? 0.12 + 0.18 * r() : 0.55 + 0.35 * r();
  P.brushes.push({
    nx, ny, umin, feather, tab,
    f: smin - margin, fOld: smin - margin, fEnd: smax + margin + 8,
    v: span / cross,
    g: -log(keep),
    tone: (r() * 2 - 1) * 0.85,
    tp: ph4,
    ox: floor(r() * W), oy: floor(r() * H),
  });
}

function applyBrush(P, b, dt) {
  b.fOld = b.f;
  b.f += b.v * dt;
  const D = P.D, T = P.T, hole = P.hole, tab = b.tab, nx = b.nx, ny = b.ny, fe = b.feather, inv = 1 / fe;
  for (let y = 0; y < H; y++) {
    const cy = y + 0.5;
    for (let x = 0; x < W; x++) {
      const cx = x + 0.5;
      const s = cx * nx + cy * ny;
      const u = -cx * ny + cy * nx;
      const w = tab[((u - b.umin) * 2) | 0];
      const tNew = (b.f + w - s) * inv + 0.5;
      if (tNew <= 0) continue;
      const tOld = (b.fOld + w - s) * inv + 0.5;
      if (tOld >= 1) continue;
      const cNew = sstep(tNew), cOld = sstep(tOld);
      const dC = cNew - cOld;
      if (dC <= 0) continue;
      const i = y * W + x;
      const hm = sstep((hole[(y + b.oy) * 2 * W + x + b.ox] - 0.05) / 0.4);
      const e = 1 - 0.85 * hm;
      D[i] *= exp(-b.g * dC * e);
      const frac = cOld < 0.999 ? (dC / (1 - cOld)) * e : e;
      const tone = b.tone + 0.12 * sin(0.9 * u + b.tp);
      T[i] += (tone - T[i]) * frac;
    }
  }
}

function brushInterval(u) {
  return 10 * Math.pow(220 / 10, Math.pow(1 - u, 1.2));
}

function sim(P, dt) {
  const r = P.rs;
  // How carved the slab is, and where: every half second.
  P.fAcc += dt;
  if (P.fAcc >= 0.5) {
    P.fAcc = 0;
    const D = P.D, blk = P.blk;
    blk.fill(0);
    let cnt = 0;
    for (let y = 0; y < H; y++) {
      const row = (y >> 3) * 8;
      for (let x = 0; x < W; x++) {
        const d = D[y * W + x];
        if (d > 0.4) cnt++;
        blk[row + (x >> 3)] += d;
      }
    }
    for (let i = 0; i < 128; i++) blk[i] /= 64;
    P.F = cnt / N;
    P.E = cl((0.22 - P.F) / 0.1, 0.1, 1);
  }
  for (let k = 0; k < 3; k++) {
    const sl = P.slots[k];
    if (sl.st) {
      stepStroke(P, sl.st, dt);
      if (sl.st.out) {
        sl.st = null;
        sl.wait = 0.2 + 1.0 * r();
      }
    } else {
      sl.wait -= dt * P.E;
      if (sl.wait <= 0 && (k < 2 || P.E > 0.5)) sl.st = spawnStroke(P);
    }
  }
  const D = P.D, dec = P.dec * dt;
  for (let i = 0; i < N; i++) {
    const v = D[i] - dec;
    D[i] = v > 0 ? v : 0;
  }
  const iv = brushInterval(P.u);
  P.nextBrush = min(P.nextBrush - dt, iv * 1.4);
  if (P.nextBrush <= 0) {
    startBrush(P);
    P.nextBrush = iv * (0.6 + 0.8 * P.rb());
  }
  const bs = P.brushes;
  for (let i = bs.length - 1; i >= 0; i--) {
    applyBrush(P, bs[i], dt);
    if (bs[i].f >= bs[i].fEnd) bs.splice(i, 1);
  }
}

export function update(dt, input, P) {
  const k = input.knobValues || [0, 2, 3, 0.06];
  P.hue = k[0];
  P.spd = 7 * k[1];
  P.cut = k[2];
  P.u = cl((k[3] + 1) / 2, 0, 1);
  P.dec = 0.007 + 0.017 * Math.pow(P.u, 1.6);
  if (!P.warm) {
    P.warm = true;
    P.nextBrush = min(P.nextBrush, brushInterval(P.u) * (0.3 + 0.5 * P.rb()));
    for (let i = 0; i < 600; i++) sim(P, 0.1);
  }
  if (input.btnPressed && input.btnPressed[3]) startBrush(P);
  let left = dt > 0.25 ? 0.25 : dt;
  while (left > 1e-6) {
    const h = left > 0.1 ? 0.1 : left;
    sim(P, h);
    left -= h;
  }
  const h0 = P.hue;
  P.cols = [
    hsv(h0 + 0.74, 0.9, 0.12),
    hsv(h0 + 0.66, 0.74, 0.22),
    hsv(h0 + 0.037, 0.77, 0.8),
    hsv(h0 + 0.108, 0.34, 0.96),
  ];
}

export function draw(display, P, time) {
  const D = P.D, T = P.T, G = P.grain;
  const [tl, th, mid, cream] = P.cols || [[20, 15, 60], [20, 15, 80], [200, 90, 45], [240, 212, 145]];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const d = D[i];
      const dl = x > 0 ? D[i - 1] : d, dr = x < W - 1 ? D[i + 1] : d;
      const du = y > 0 ? D[i - W] : d, dd = y < H - 1 ? D[i + W] : d;
      const gx = (dr - dl) * 0.5, gy = (dd - du) * 0.5;
      const wd = sqrt(gx * gx + gy * gy) + 0.035;
      const m1 = sstep((d - 0.35) / wd + 0.5);
      const m2 = sstep((d - 0.75) / wd + 0.5);
      const tt = (T[i] + 1) * 0.5;
      const gr = G[i];
      const gt = 1 + 0.16 * gr, gm = 1 + 0.06 * gr;
      let r = (tl[0] + (th[0] - tl[0]) * tt) * gt;
      let g = (tl[1] + (th[1] - tl[1]) * tt) * gt;
      let b = (tl[2] + (th[2] - tl[2]) * tt) * gt;
      if (m1 > 0) {
        const mr = (mid[0] * (1 - m2) + cream[0] * m2) * gm;
        const mg = (mid[1] * (1 - m2) + cream[1] * m2) * gm;
        const mb = (mid[2] * (1 - m2) + cream[2] * m2) * gm;
        r += (mr - r) * m1;
        g += (mg - g) * m1;
        b += (mb - b) * m1;
      }
      const s = cl(-2.2 * (0.8 * gx + 0.6 * gy), -1, 1);
      if (s > 0) {
        r = r * (1 + 0.7 * s) + (12 + 0.17 * cream[0]) * s;
        g = g * (1 + 0.7 * s) + (12 + 0.17 * cream[1]) * s;
        b = b * (1 + 0.7 * s) + (12 + 0.17 * cream[2]) * s;
      } else if (s < 0) {
        const k = 1 + 0.85 * s;
        r *= k;
        g *= k;
        b *= k;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
