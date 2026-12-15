// ===== Patternflow pattern =====
// Title:   Island Turnover
// Family:  islandbiogeography
// Idea:    A strip of mainland along the top holds eighteen species as coloured dots, and from it dots fly out in arcs with short tails to six islands of different size and distance in a dark teal sea, settling in the free spots, while each island's own species fade and drift off at a rate that grows with how many it holds and shrinks with its area, so every island climbs to its own balance of species, more on the big near ones and fewer on the small far ones, with which colours it holds always changing, and now and then a storm sweeps one island bare and the dots flow back to fill it.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 307; after the equilibrium theory of island biogeography (Robert MacArthur and Edward O. Wilson, 1967) and the defaunation of mangrove islets (Daniel Simberloff and Edward O. Wilson, 1969)
// Round:   307
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pressure=0..4, Size=-1..1, Storms=0..0.12
//
// Knob 1: Hue. Turns the colours of the eighteen species round the wheel together, and tints the sea and the moss a little the same way. At 0 the species are magenta, orange, yellow, green, azure and violet, each in a pale, a bright and a deep tone, over a teal sea.
// Knob 2: Pressure. 0 to 4, opening at 2. How hard the mainland sends colonists, the chance per species per second of reaching an island. At 0 a third of the usual, so the far islands run nearly bare and the near big one slips to about nine; at 4 three times the usual and every island fills to its crowding limit, dots leaving the mainland in a steady stream.
// Knob 3: Size. -1 to 1, opening at 0. The area of all the islands together, from 0.74 to 1.35 times their size at 0. A small island holds fewer dots, loses its species faster, and catches fewer colonists, so turning it down empties the islands one by one, the small ones first, and turning it up lets them take more dots than they had room for.
// Knob 4: Storms. 0 to 0.12, opening at 0.06. How rough the weather is: the chance each species has of dying out on its island, from 0.3 to 3.3 times the usual, and how often a storm tears across one island and blows every dot off it. At 0 the islands sit full and no storm comes; at 0.12 a storm hits every twenty seconds or so and the islands stay thin.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const NS = 18;           // species in the mainland pool
const NI = 6;            // islands
const COAST = 22;        // mean row of the mainland shore
const MAXD = 20;         // most dots an island is drawn with
const DMIN = 4.4;        // LEDs between the centres of two dots on an island
const REACH = 30;        // LEDs over which the colonists thin out by a factor of e
const LAM0 = 0.18;       // per species per second, for an island on the shore
const MU0 = 0.032;       // per species per second, for an island of radius 8.5
const TY_RATE = 1 / 52;  // storms a second at Storms 0.06, once the last has been over for TY_REST
const TY_REST = 25;
const TY_LEN = 3.4;
const STEP = 1 / 30;

// island centre x, y and radius at Size 0
const ISL = [[20, 44, 10.5], [50, 38, 6.5], [44, 67, 8], [18, 95, 11], [47, 109, 6], [11, 71, 7]];
// how far an island's nearest edge is from the shore, which does not move with Size
const LAM = ISL.map((o) => LAM0 * exp(-(o[1] - COAST - o[2]) / REACH));

// six hues, each in three tones: hue shift, saturation, brightness
const HUES = [0.915, 0.06, 0.15, 0.29, 0.55, 0.74];
const TONES = [[0, 0.9, 1], [-0.03, 0.5, 1], [0.03, 1, 0.68]];

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

const capOf = (R) => min(MAXD, 0.58 * pow((R - 0.2) / 2.2, 2));
// dots keep to the moss, inside the sand
const limOf = (R) => R - 2.4;
const shore = (x) => COAST + 2.4 * sin(0.17 * x + 0.8) + 1.3 * sin(0.41 * x + 2.1) + 0.7 * sin(0.9 * x);

export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], sc: 1,
    res: [], has: [], inSp: [], inb: new Int32Array(NI), rad: new Float64Array(NI),
    fl: [], gh: [], rg: [], ty: null, tyLast: -100, tyPrev: -1,
    disp: new Float64Array(NS), pers: new Float64Array(NS), flash: new Float64Array(NS),
    mx: new Float64Array(NS), my: new Float64Array(NS), ax: new Float64Array(NS), ay: new Float64Array(NS),
    wx: new Float64Array(NS), wy: new Float64Array(NS), px: new Float64Array(NS), py: new Float64Array(NS),
    col: new Float64Array(NS * 3), B: new Float32Array(NPX * 3),
  };
  for (let j = 0; j < NI; j++) {
    st.res.push([]);
    st.has.push(new Uint8Array(NS));
    st.inSp.push(new Uint8Array(NS));
    st.rad[j] = ISL[j][2];
  }
  for (let i = 0; i < NS; i++) {
    st.disp[i] = 0.6 + rnd(st);
    st.pers[i] = 0.75 + 0.65 * rnd(st);
    st.ax[i] = 0.7 + 0.6 * rnd(st); st.ay[i] = 0.7 + 0.6 * rnd(st);
    st.wx[i] = 0.22 + 0.3 * rnd(st); st.wy[i] = 0.22 + 0.3 * rnd(st);
    st.px[i] = rnd(st) * TAU; st.py[i] = rnd(st) * TAU;
  }
  // the species stand on the mainland pushed apart until they are about six LEDs from each other
  for (let i = 0; i < NS; i++) { st.mx[i] = 6 + 52 * rnd(st); st.my[i] = 5.5 + 7.5 * rnd(st); }
  for (let it = 0; it < 240; it++) {
    for (let i = 0; i < NS; i++) {
      let fx = 0, fy = 0;
      for (let o = 0; o < NS; o++) {
        if (o === i) continue;
        const dx = st.mx[i] - st.mx[o], dy = (st.my[i] - st.my[o]) * 1.6, d = sqrt(dx * dx + dy * dy) + 1e-3;
        if (d < 8) { fx += (dx / d) * (8 - d); fy += (dy / d) * (8 - d); }
      }
      st.mx[i] = cl(st.mx[i] + 0.15 * fx, 5, 59);
      st.my[i] = cl(st.my[i] + 0.1 * fy, 5.5, 13);
    }
  }
  params.st = st;
}

// ---- the world -------------------------------------------------------------
const spX = (st, i) => st.mx[i] + st.ax[i] * sin(st.wx[i] * st.t + st.px[i]);
const spY = (st, i) => st.my[i] + st.ay[i] * sin(st.wy[i] * st.t + st.py[i]);

function kill(st, j, idx, storm) {
  const a = st.res[j], d = a.splice(idx, 1)[0];
  st.has[j][d.sp] = 0;
  const cx = ISL[j][0], cy = ISL[j][1];
  let ox = d.x, oy = d.y;
  const r = sqrt(ox * ox + oy * oy) + 1e-3;
  ox /= r; oy /= r;
  if (storm) {
    // blown out and round, fast at first
    const sp = 11 + 6 * rnd(st), tg = 5 * (rnd(st) - 0.3);
    st.gh.push({ x: cx + d.x, y: cy + d.y, vx: ox * sp - oy * tg, vy: oy * sp + ox * tg, age: 0, dur: 1.3, sp: d.sp, drag: 1.6 });
  } else {
    // a slow lift away from the island
    st.gh.push({ x: cx + d.x, y: cy + d.y, vx: ox * 2.6, vy: oy * 2.6 - 2.6, age: 0, dur: 1.8, sp: d.sp, drag: 0.3 });
  }
}

function launch(st, j, R) {
  const has = st.has[j], ins = st.inSp[j];
  let tot = 0;
  for (let i = 0; i < NS; i++) if (!has[i] && !ins[i]) tot += st.disp[i];
  if (tot <= 0) return;
  let r = rnd(st) * tot, sp = -1;
  for (let i = 0; i < NS; i++) {
    if (has[i] || ins[i]) continue;
    sp = i;
    r -= st.disp[i];
    if (r <= 0) break;
  }
  // the free spot: of a few tries, the one farthest from the dots already there and from those on their way
  let bx = 0, by = 0, bd = -1;
  for (let c = 0; c < 28; c++) {
    const a = rnd(st) * TAU, rr = 0.75 * limOf(R) * sqrt(rnd(st)), x = rr * cos(a), y = rr * sin(a);
    let nd = 1e9;
    for (const d of st.res[j]) nd = min(nd, (d.x - x) ** 2 + (d.y - y) ** 2);
    for (const f of st.fl) if (f.j === j) nd = min(nd, (f.ox - x) ** 2 + (f.oy - y) ** 2);
    nd += 2.5 * rnd(st);
    if (nd > bd) { bd = nd; bx = x; by = y; }
  }
  const x0 = spX(st, sp), y0 = spY(st, sp), x2 = ISL[j][0] + bx, y2 = ISL[j][1] + by;
  const dx = x2 - x0, dy = y2 - y0, len = sqrt(dx * dx + dy * dy) + 1e-3;
  // the arc bows to one side, away from the nearer edge of the panel
  const mxp = 0.5 * (x0 + x2);
  let side = mxp < 32 ? 1 : -1;
  if (rnd(st) < 0.3) side = -side;
  const bow = (0.12 + 0.12 * rnd(st)) * len * side;
  const cxp = cl(mxp - (dy / len) * bow, 2, 61), cyp = 0.5 * (y0 + y2) + (dx / len) * bow;
  st.fl.push({ sp, j, x0, y0, cx: cxp, cy: cyp, x2, y2, ox: bx, oy: by, age: 0, dur: 1.1 + len / 38 });
  st.inSp[j][sp] = 1;
  st.inb[j]++;
  st.flash[sp] = 1;
}

function land(st, f) {
  const j = f.j, R = st.rad[j];
  st.inSp[j][f.sp] = 0;
  st.inb[j]--;
  const r = sqrt(f.ox * f.ox + f.oy * f.oy), lim = limOf(R), k = r > lim ? lim / r : 1;
  const d = { sp: f.sp, x: f.ox * k, y: f.oy * k, p1: rnd(st) * TAU, p2: rnd(st) * TAU, w1: 0.5 + 0.5 * rnd(st), w2: 0.5 + 0.5 * rnd(st), born: st.t, kt: -1 };
  if (st.ty && st.ty.j === j) d.kt = st.t + 0.2 + 0.8 * rnd(st);
  st.res[j].push(d);
  st.has[j][f.sp] = 1;
  st.rg.push({ x: ISL[j][0] + d.x, y: ISL[j][1] + d.y, age: 0, sp: f.sp });
}

// dots that are too close push each other apart, and stay within the shore
function relax(a, R, h) {
  const n = a.length;
  if (!n) return;
  const lim = limOf(R);
  for (let i = 0; i < n; i++) { a[i].fx = 0; a[i].fy = 0; }
  for (let i = 0; i < n; i++) {
    const p = a[i];
    for (let o = i + 1; o < n; o++) {
      const q = a[o], dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy;
      if (d2 >= DMIN * DMIN) continue;
      const d = sqrt(d2) + 1e-3, s = (DMIN - d) * 0.5 / d;
      p.fx += dx * s; p.fy += dy * s; q.fx -= dx * s; q.fy -= dy * s;
    }
    const r = sqrt(p.x * p.x + p.y * p.y);
    if (r > lim) { p.fx -= (p.x / r) * (r - lim) * 1.6; p.fy -= (p.y / r) * (r - lim) * 1.6; }
  }
  const g = min(1, 4 * h);
  for (let i = 0; i < n; i++) {
    const p = a[i], m = sqrt(p.fx * p.fx + p.fy * p.fy), c = m > 0.6 ? 0.6 / m : 1;
    p.x += p.fx * g * c; p.y += p.fy * g * c;
  }
}

function stepSim(st, h, storms) {
  st.t += h;
  const kk = st.ks;
  const imm = exp(0.7 * (kk[1] - 2)), sv = cl(kk[3] / 0.06, 0, 2), ext = exp(1.2 * (sv - 1)), tgt = st.sc;
  // a storm: starts by chance once the last has been over a while, hits one island
  if (st.ty) {
    const ty = st.ty, j = ty.j, a = st.res[j];
    for (let i = a.length - 1; i >= 0; i--) if (a[i].kt >= 0 && st.t >= a[i].kt) kill(st, j, i, true);
    if (st.t >= ty.t0 + TY_LEN) {
      for (let i = a.length - 1; i >= 0; i--) kill(st, j, i, true);
      st.tyLast = st.t; st.tyPrev = j; st.ty = null;
    }
  } else if (storms && st.t - st.tyLast > TY_REST && rnd(st) < h * TY_RATE * pow(sv, 1.4)) {
    let j = floor(rnd(st) * NI);
    if (j === st.tyPrev) j = (j + 1 + floor(rnd(st) * (NI - 1))) % NI;
    st.ty = { j, t0: st.t };
    for (const d of st.res[j]) d.kt = st.t + 0.5 + 1.8 * rnd(st);
  }
  for (let j = 0; j < NI; j++) {
    const R = ISL[j][2] * tgt, Cf = capOf(R), a = st.res[j];
    st.rad[j] = R;
    let S = a.length;
    // dying out: grows with how full the island is, shrinks with its area
    const mu = MU0 * ext * pow(8.5 / R, 1.3), gc = 1 + 1.5 * pow(S / Cf, 2);
    for (let i = a.length - 1; i >= 0; i--) {
      if (a[i].kt >= 0) continue;
      if (rnd(st) < 1 - exp(-mu * gc * st.pers[a[i].sp] * h)) { kill(st, j, i, false); S--; }
    }
    // an island that has shrunk sheds what it has no room for
    const over = a.length - floor(Cf);
    if (over > 0 && rnd(st) < 1 - exp(-0.9 * over * h)) {
      let i = floor(rnd(st) * a.length);
      if (a[i].kt < 0) kill(st, j, i, false);
    }
    // arriving: falls as the island fills, and is nil at its limit
    if (!(st.ty && st.ty.j === j)) {
      const Se = a.length + st.inb[j];
      const rate = min(2.2, LAM[j] * imm * pow(R / 8.5, 0.5) * max(0, NS - Se) * cl(1 - pow(Se / Cf, 4), 0, 1));
      if (rnd(st) < rate * h) launch(st, j, R);
    }
    relax(a, R, h);
  }
  for (let i = st.fl.length - 1; i >= 0; i--) {
    const f = st.fl[i];
    f.age += h;
    if (f.age >= f.dur) { st.fl.splice(i, 1); land(st, f); }
  }
  for (let i = st.gh.length - 1; i >= 0; i--) {
    const g = st.gh[i];
    g.age += h;
    const dr = exp(-g.drag * h);
    g.x += g.vx * h; g.y += g.vy * h; g.vx *= dr; g.vy *= dr;
    if (g.age >= g.dur) st.gh.splice(i, 1);
  }
  for (let i = st.rg.length - 1; i >= 0; i--) { st.rg[i].age += h; if (st.rg[i].age > 0.8) st.rg.splice(i, 1); }
  for (let i = 0; i < NS; i++) st.flash[i] = max(0, st.flash[i] - h / 0.7);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.sc = exp(0.3 * st.ks[2]);
    // the first picture has been going for a few minutes: storms have come and gone, the last well before the opening
    for (let f = 0; f < 6600; f++) stepSim(st, STEP, f * STEP < 140);
    st.tyLast = max(st.tyLast, st.t - 5);
  }
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.sc += (exp(0.3 * st.ks[2]) - st.sc) * (1 - exp(-d / 0.25));
  let rest = d;
  while (rest > 1e-6) {
    const h = min(rest, STEP);
    stepSim(st, h, true);
    rest -= h;
  }
}

// ---- drawing ---------------------------------------------------------------
const TAIL = 6;

// a soft disc, about 3 LEDs across at radius 1.25, laid over what is there
function disc(B, x, y, rad, r, g, b, al) {
  if (al <= 0.003) return;
  const x0 = max(0, floor(x - rad - 1)), x1 = min(W - 1, ceil(x + rad + 1));
  const y0 = max(0, floor(y - rad - 1)), y1 = min(H - 1, ceil(y + rad + 1));
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - x, a = cl(rad + 0.5 - sqrt(ex * ex + ey * ey), 0, 1) * al;
      if (a <= 0) continue;
      const o = (yy * W + xx) * 3;
      B[o] += (r - B[o]) * a; B[o + 1] += (g - B[o + 1]) * a; B[o + 2] += (b - B[o + 2]) * a;
    }
  }
}

// a ring that widens, added to what is there
function ring(B, x, y, rr, w, r, g, b, al) {
  const x0 = max(0, floor(x - rr - 3 * w)), x1 = min(W - 1, ceil(x + rr + 3 * w));
  const y0 = max(0, floor(y - rr - 3 * w)), y1 = min(H - 1, ceil(y + rr + 3 * w));
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - x, e = (sqrt(ex * ex + ey * ey) - rr) / w;
      if (e * e > 6) continue;
      const a = al * exp(-e * e), o = (yy * W + xx) * 3;
      B[o] += r * a; B[o + 1] += g * a; B[o + 2] += b * a;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const B = st.B, t = st.t, th = 0.1 * sin(TAU * st.ks[0]), sv = cl(st.ks[3] / 0.06, 0, 2), pr = st.ks[1] / 4;

  // the colour of each species
  for (let i = 0; i < NS; i++) {
    const tn = TONES[floor(i / 6)];
    hsv(HUES[i % 6] + tn[0] + st.ks[0], tn[1], 1);
    const m = max(cr, cg, cb), lum = 0.299 * cr + 0.587 * cg + 0.114 * cb, gn = min(1 / m, 0.64 / lum) * tn[2];
    st.col[i * 3] = cr * gn; st.col[i * 3 + 1] = cg * gn; st.col[i * 3 + 2] = cb * gn;
  }
  const C = st.col;

  // the sea, with a slow swell in it
  hsv(0.535 + th, 0.95, 0.17); const sr = cr, sg = cg, sb = cb;
  hsv(0.5 + th, 0.7, 0.5); const wr = cr, wg = cg, wb = cb;       // the shallows
  hsv(0.38 + th, 0.55, 0.25); const mr = cr, mg = cg, mb = cb;      // moss
  const sandr = 0.5, sandg = 0.44, sandb = 0.3;                   // sand
  // the rougher the weather, the bigger and shorter the swell
  const sa0 = 0.45 + 0.85 * sv, sk = 0.8 + 0.4 * sv, sbr = 0.8 + 0.25 * sv;
  for (let y = 0; y < H; y++) {
    const vy = 1.12 - 0.28 * (y / H);
    for (let x = 0; x < W; x++) {
      const sw = 1 + sa0 * (0.13 * sin(sk * (0.21 * x + 0.09 * y) - 0.55 * t) + 0.1 * sin(sk * (-0.11 * x + 0.17 * y) + 0.37 * t + 1.3) + 0.06 * sin(sk * (0.07 * x - 0.23 * y) + 0.23 * t));
      const o = (y * W + x) * 3, f = vy * sw * sbr;
      B[o] = sr * f; B[o + 1] = sg * f; B[o + 2] = sb * f;
    }
  }
  // the mainland: moss, a sand beach, shallows beyond it
  for (let x = 0; x < W; x++) {
    const sh = shore(x);
    for (let y = 0; y < min(H, ceil(sh + 6)); y++) {
      const dm = y + 0.5 - sh, o = (y * W + x) * 3;
      const sa = sstep(5.5, 0.5, dm) * (0.3 + 0.5 * pr);
      if (dm > -0.7) { B[o] += (wr - B[o]) * sa; B[o + 1] += (wg - B[o + 1]) * sa; B[o + 2] += (wb - B[o + 2]) * sa; }
      const al = sstep(0.7, -0.7, dm);
      if (al <= 0) continue;
      const hv = (0.8 + 0.4 * pr) * (0.75 + 0.35 * (0.5 + 0.5 * sin(0.13 * x + 0.21 * y + 1)) * (0.6 + 0.4 * sin(0.37 * x - 0.11 * y)));
      const bf = sstep(-3.2, -0.8, dm), sf = 0.8 - 0.35 * (y / max(sh, 1));
      const r = (mr * (1 - bf) + sandr * 0.75 * bf) * hv * sf, g = (mg * (1 - bf) + sandg * 0.75 * bf) * hv * sf, b = (mb * (1 - bf) + sandb * 0.75 * bf) * hv * sf;
      B[o] += (r - B[o]) * al; B[o + 1] += (g - B[o + 1]) * al; B[o + 2] += (b - B[o + 2]) * al;
    }
  }
  // the islands
  for (let j = 0; j < NI; j++) {
    const cx = ISL[j][0], cy = ISL[j][1], R = st.rad[j];
    const x0 = max(0, floor(cx - R - 7)), x1 = min(W - 1, ceil(cx + R + 7)), y0 = max(0, floor(cy - R - 7)), y1 = min(H - 1, ceil(cy + R + 7));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, d = sqrt(dx * dx + dy * dy), o = (y * W + x) * 3;
        const sa = sstep(R + 6, R, d) * 0.5;
        if (sa > 0) { B[o] += (wr - B[o]) * sa; B[o + 1] += (wg - B[o + 1]) * sa; B[o + 2] += (wb - B[o + 2]) * sa; }
        const al = sstep(R + 0.7, R - 0.7, d);
        if (al <= 0) continue;
        const bf = sstep(R - 2.8, R - 1, d), lit = 1 + 0.3 * (-(dx + dy) / (R * 1.4));
        const r = (mr * (1 - bf) + sandr * bf) * lit, g = (mg * (1 - bf) + sandg * bf) * lit, b = (mb * (1 - bf) + sandb * bf) * lit;
        B[o] += (r - B[o]) * al; B[o + 1] += (g - B[o + 1]) * al; B[o + 2] += (b - B[o + 2]) * al;
      }
    }
  }

  // the species on the mainland
  for (let i = 0; i < NS; i++) {
    const x = spX(st, i), y = spY(st, i), fl = st.flash[i];
    const r = C[i * 3], g = C[i * 3 + 1], b = C[i * 3 + 2], k = 0.8 + 0.4 * pr + 0.4 * fl;
    disc(B, x, y, 3 + 2 * pr, r, g, b, 0.03 + 0.2 * pr);
    disc(B, x, y, 1.25, min(1, r * k), min(1, g * k), min(1, b * k), 1);
  }
  // rings where a colonist has settled
  for (const q of st.rg) {
    const u = q.age / 0.8;
    ring(B, q.x, q.y, 1.8 + 4.2 * u, 1.1, C[q.sp * 3], C[q.sp * 3 + 1], C[q.sp * 3 + 2], 0.5 * pow(1 - u, 1.6));
  }
  // the species on the islands
  for (let j = 0; j < NI; j++) {
    for (const d of st.res[j]) {
      const x = ISL[j][0] + d.x + 0.35 * sin(d.w1 * t + d.p1), y = ISL[j][1] + d.y + 0.35 * sin(d.w2 * t + d.p2);
      const k = 1 + 0.4 * exp(-(t - d.born) / 0.5), sp = d.sp;
      disc(B, x, y, 1.25, min(1, C[sp * 3] * k), min(1, C[sp * 3 + 1] * k), min(1, C[sp * 3 + 2] * k), 1);
    }
  }
  // the dots dying out
  for (const g of st.gh) {
    const a = pow(1 - g.age / g.dur, 1.4), sp = g.sp;
    disc(B, g.x, g.y, 1.25 + 0.4 * g.age / g.dur, C[sp * 3], C[sp * 3 + 1], C[sp * 3 + 2], a);
  }
  // the colonists in flight, each with a short tail
  for (const f of st.fl) {
    const sp = f.sp, r = min(1, C[sp * 3] * 1.1), g = min(1, C[sp * 3 + 1] * 1.1), b = min(1, C[sp * 3 + 2] * 1.1);
    for (let k = 0; k <= TAIL; k++) {
      const age = f.age - k * 0.045;
      if (age < 0) break;
      const u = min(1, age / f.dur), e = 1 - pow(1 - u, 1.7), v = 1 - e;
      const x = v * v * f.x0 + 2 * v * e * f.cx + e * e * f.x2, y = v * v * f.y0 + 2 * v * e * f.cy + e * e * f.y2;
      disc(B, x, y, k === 0 ? 1.25 : 1.1 - 0.08 * k, r, g, b, k === 0 ? 1 : 0.62 * pow(1 - k / (TAIL + 1), 1.4));
    }
  }
  // a storm: two spiral arms turning over the island
  if (st.ty) {
    const j = st.ty.j, u = (t - st.ty.t0) / TY_LEN, env = sin(PI * cl(u, 0, 1)), R = st.rad[j], cx = ISL[j][0], cy = ISL[j][1], Re = R + 12;
    const x0 = max(0, floor(cx - Re)), x1 = min(W - 1, ceil(cx + Re)), y0 = max(0, floor(cy - Re)), y1 = min(H - 1, ceil(cy + Re));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, d = sqrt(dx * dx + dy * dy);
        if (d >= Re) continue;
        const arm = 0.5 + 0.5 * cos(2 * (atan2(dy, dx) - 2.6 * log(1 + d / 3) - 4.2 * (t - st.ty.t0)));
        const a = 0.62 * env * pow(arm, 2.2) * sstep(Re, R * 0.5 + 3, d) * sstep(0, 3, d);
        const o = (y * W + x) * 3;
        B[o] += (0.72 - B[o]) * a; B[o + 1] += (0.9 - B[o + 1]) * a; B[o + 2] += (0.96 - B[o + 2]) * a;
      }
    }
  }

  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o += 3) {
      display.setPixel(x, y, cl(B[o] * 255 + 0.5, 0, 255) | 0, cl(B[o + 1] * 255 + 0.5, 0, 255) | 0, cl(B[o + 2] * 255 + 0.5, 0, 255) | 0);
    }
  }
}
