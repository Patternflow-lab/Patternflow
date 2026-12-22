// ===== Patternflow pattern =====
// Title:   Voronoi Treemap
// Family:  voronoitreemap
// Idea:    The panel is a Voronoi treemap of a living hierarchy: a few top-level regions each cut into leaf cells whose areas follow weights that wander, surge and starve, so the polygon boundaries glide and the cells swell and squeeze each other.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Voronoi treemap (M. Balzer and O. Deussen 2005; A. Nocaj and U. Brandes 2012), power diagrams (F. Aurenhammer 1987), Lloyd relaxation (1982); simplified: pixel-wise additively weighted diagrams with one weight-adaptation step per frame
// Round:   324
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Churn=0.3..3.5, Groups=3..7, Leaves=-1..1
//
// Knob 1: Hue. 0 to 1, turns every region's colour round the wheel; at 0 the regions open sapphire, amber and rose.
// Knob 2: Churn. 0.3 to 3.5, opening at 2: how fast the weights wander and how often a leaf is fed, dies or is born and a region surges or is replaced, from a slow drift to a restless mosaic.
// Knob 3: Groups. 3 to 7 top-level regions; a turn grows a new region out of the largest gap or lets one shrink away, never a jump, and with many regions the leaves per region thin out so the panel holds about 64 at most.
// Knob 4: Leaves. -1 to 1, about 3 to 14 leaf cells per region (9 at the opening 0.06, so 27 on the panel); leaves are born in the widest gaps or starve away as it turns.

// The model. Every region (group) has a site s and a power weight w and owns the LEDs p where
// |p - s|^2 - w is least: a power diagram, whose boundaries are straight lines. Its target area is
// its share of the summed leaf quantities. Once a frame the LEDs are counted (a boundary LED shared
// by its distance to the line), each weight takes a damped Newton step on its area error and each
// site moves a little toward its cell's centroid (partial Lloyd). Inside each region the leaves do
// the same among that region's LEDs only. The quantities are alive: a smoothed mean-reverting walk
// in log space (about 1.0 sigma), now and then a leaf is fed (x2.5 to x4, decaying over 6 to 12 s)
// or a whole region surges, and leaves and regions are born at the largest gap and die by
// shrinking to nothing. Simplified from the papers: no polygon clipping, one Jacobi step per frame
// on the LED grid, a soft pairwise bound that keeps each site inside its own cell, and region sites
// nudged so their boundaries slant and three regions meet in a fork rather than lying in stripes.

const W = 64, H = 128, NPX = W * H;
const { floor, abs, exp, sqrt, cos, min, max, log, tanh, PI } = Math;
const TAU = 2 * PI;
const MG = 7; // region slots, one fixed jewel hue each
const LS = 20; // leaf slots per region: 14 living and room for the ones being born or dying
const ML = MG * LS;
const rnd = () => Math.random();
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const sm = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));
function gauss() {
  const u = max(1e-12, rnd());
  return sqrt(-2 * log(u)) * cos(TAU * rnd());
}

// region hues: sapphire, rose, amber, emerald, violet, lime, cyan
const GHUE = [0.62, 0.875, 0.09, 0.39, 0.75, 0.24, 0.5];
// the order the opening regions take their slots: sapphire, amber, rose first
const OPEN = [0, 2, 1, 3, 4, 6, 5];
// where they start: a fork, so the first frame is not three stripes
const FORK = [20, 98, 16, 30, 50, 52];
// how far a region's site wanders from its centroid, in LED
const OX = 7, OY = 7;
// how far ahead of its centroid the swirl pulls a region's site, in LED
const SWIRL = 9;
// light falls from the upper left
const LX = -0.6, LY = -0.8;

function knobSet(kv) {
  const k = (i, d) => (kv && Number.isFinite(kv[i]) ? kv[i] : d);
  const hue = k(0, 0);
  const ch = cl(k(1, 2), 0.3, 3.5);
  const ng = cl(floor(k(2, 3) + 0.5), 3, 7);
  const lv = cl(k(3, 0.06), -1, 1);
  // 3 to 14 leaves a region, but about 64 at most on the whole panel, so seven regions stay readable
  return { hue: frac(hue), ch, ng, nl: min(3 + (11 * (lv + 1)) / 2, 64 / ng) };
}

function makeState() {
  const F = (n) => new Float64Array(n);
  return {
    t: 0,
    gon: new Uint8Array(MG), gdie: new Uint8Array(MG), gp: F(MG), gx: F(MG), gy: F(MG), gw: F(MG),
    gz: F(MG), gm: F(MG), gf: F(MG), gvx: F(MG), gvy: F(MG), ghz: F(MG), ghd: F(MG), gox: F(MG), goy: F(MG), gtx: F(MG), gty: F(MG), gpx: F(MG), gpy: F(MG), gwait: F(MG), gq: F(MG), gQ: F(MG), gborn: F(MG),
    garea: F(MG), gsens: F(MG), gsx: F(MG), gsy: F(MG), gfar: F(MG), gfx: F(MG), gfy: F(MG),
    lgap: F(MG), lgx: F(MG), lgy: F(MG), lgo: new Int16Array(MG),
    lon: new Uint8Array(ML), ldie: new Uint8Array(ML), lp: F(ML), lx: F(ML), ly: F(ML), lw: F(ML),
    lz: F(ML), lv: F(ML), fg: F(ML), fe: F(ML), ftau: F(ML), lq: F(ML), lgr: F(ML), lprev: F(ML),
    larea: F(ML), lsens: F(ML), lsx: F(ML), lsy: F(ML), lhj: F(ML), lhz: F(ML), lu: F(ML), luz: F(ML), lr: F(ML), lrz: F(ML),
    ga: new Int16Array(MG), ll: new Int16Array(ML), ln: new Int16Array(MG),
    invG: F(MG * MG), gadj: F(MG * MG), invL: F(MG * LS * LS), td: F(LS + MG),
    pg: new Uint8Array(NPX), pg2: new Uint8Array(NPX), pl: new Uint8Array(NPX), pl2: new Uint8Array(NPX),
    pdg: new Float32Array(NPX), pdl: new Float32Array(NPX),
    lc: F(ML * 3), lir: F(ML), lsh: F(ML),
    used: new Float64Array(MG).fill(-1e3), swz: 0, sw: 0, gWait: 0, nextFeed: 2 + 3 * rnd(), nextSurge: 4 + 6 * rnd(), nextTurn: 2 + 3 * rnd(), nextGroupTurn: 30 + 30 * rnd(),
    kn: null,
  };
}

// hue distance on the wheel
const hd = (a, b) => {
  const d = abs(frac(a) - frac(b));
  return d > 0.5 ? 1 - d : d;
};
// for a new region: of the free slots whose hue keeps clear of the living regions' hues, the one
// unused longest, so the colours come round in a changing order
function pickSlot(st) {
  const sc = [];
  let best = -1;
  for (let s = 0; s < MG; s++) {
    if (st.gon[s]) { sc.push(-1); continue; }
    let m = 1;
    for (let g = 0; g < MG; g++) if (st.gon[g] && !st.gdie[g]) m = min(m, hd(GHUE[s], GHUE[g]));
    sc.push(m);
    if (m > best) best = m;
  }
  if (best < 0) return -1;
  let pick = sc.indexOf(best), old = 1e30;
  for (let s = 0; s < MG; s++) {
    const age = st.used[s] + rnd() * 20;
    if (sc[s] >= 0.75 * best && age < old) { old = age; pick = s; }
  }
  st.used[pick] = st.t;
  return pick;
}

function openGroup(st, g, x, y, w, p) {
  st.gon[g] = 1; st.gdie[g] = 0; st.gp[g] = p;
  st.gx[g] = x; st.gy[g] = y; st.gw[g] = w;
  st.gz[g] = gauss() * 0.5; st.gm[g] = st.gz[g];
  st.ghz[g] = cl(gauss() * 0.03, -0.045, 0.045); st.ghd[g] = st.ghz[g];
  st.gvx[g] = gauss() * OX; st.gvy[g] = gauss() * OY; st.gox[g] = st.gvx[g]; st.goy[g] = st.gvy[g];
  st.gf[g] = 0.75 + 0.55 * rnd();
  st.gborn[g] = st.t; st.gwait[g] = 0; st.garea[g] = 0; st.gtx[g] = 0; st.gty[g] = 0;
  for (let i = 0; i < LS; i++) st.lon[g * LS + i] = 0;
}

function leafQ(st, j) {
  return exp(st.lv[j]) * (1 + st.fe[j]) * sm(st.lp[j]);
}

function addLeaf(st, g, x, y, w, p) {
  let j = -1;
  for (let i = 0; i < LS; i++) if (!st.lon[g * LS + i]) { j = g * LS + i; break; }
  if (j < 0) return -1;
  st.lon[j] = 1; st.ldie[j] = 0; st.lp[j] = p;
  st.lx[j] = cl(x, 0.5, W - 0.5); st.ly[j] = cl(y, 0.5, H - 0.5); st.lw[j] = w;
  st.lz[j] = gauss() * 1.05; st.lv[j] = st.lz[j];
  st.fg[j] = 0; st.fe[j] = 0; st.ftau[j] = 8; st.lgr[j] = 0;
  st.lprev[j] = log(leafQ(st, j) + 1e-3);
  st.larea[j] = 0;
  // each leaf's own tint: a hue offset and a place on a pale-and-light to deep-and-dark scale, both drifting
  st.lhz[j] = cl(gauss() * 0.02, -0.035, 0.035); st.lhj[j] = st.lhz[j];
  st.luz[j] = rnd(); st.lu[j] = st.luz[j];
  st.lrz[j] = rnd(); st.lr[j] = st.lrz[j];
  return j;
}

function desiredLeaves(st, g, kn) {
  return cl(floor(kn.nl * st.gf[g] + 0.5), 3, 14);
}

function initState(kn) {
  const st = makeState();
  for (let n = 0; n < kn.ng; n++) {
    const s = OPEN[n];
    st.used[s] = 0;
    let bx = W / 2, by = H / 2, bd = -1;
    // the first three at the fork, the rest wherever there is most room
    if (n < 3) { bx = FORK[n * 2] + (rnd() - 0.5) * 10; by = FORK[n * 2 + 1] + (rnd() - 0.5) * 16; bd = 1e9; }
    for (let c = 0; c < 30 && n >= 3; c++) {
      const x = 6 + rnd() * (W - 12), y = 8 + rnd() * (H - 16);
      let dm = 1e9;
      for (let g = 0; g < MG; g++) if (st.gon[g]) dm = min(dm, (x - st.gx[g]) ** 2 + (y - st.gy[g]) ** 2);
      if (dm > bd) { bd = dm; bx = x; by = y; }
    }
    openGroup(st, s, bx, by, 0, 1);
  }
  assign(st, 1, true);
  for (let g = 0; g < MG; g++) {
    if (!st.gon[g]) continue;
    const n = desiredLeaves(st, g, kn);
    const xs = [], ys = [];
    for (let i = 0; i < n; i++) {
      let bx = st.gx[g], by = st.gy[g], bd = -1;
      for (let c = 0; c < 40; c++) {
        const x = floor(rnd() * W), y = floor(rnd() * H);
        if (st.pg[y * W + x] !== g) continue;
        let dm = 1e9;
        for (let k = 0; k < xs.length; k++) dm = min(dm, (x - xs[k]) ** 2 + (y - ys[k]) ** 2);
        if (dm > bd) { bd = dm; bx = x + 0.5; by = y + 0.5; }
      }
      xs.push(bx); ys.push(by);
      addLeaf(st, g, bx, by, 0, 1);
    }
  }
  assign(st, 2, false);
  return st;
}

// ---- the living quantities, births and deaths -------------------------------------------------
function evolve(st, dt, kn) {
  st.t += dt;
  const ch = kn.ch;
  const { gon, gdie, lon, ldie } = st;
  // regions: count toward the Groups knob, one change at a time
  let alive = 0;
  for (let g = 0; g < MG; g++) if (gon[g] && !gdie[g]) alive++;
  st.gWait -= dt;
  if (st.gWait <= 0) {
    if (alive < kn.ng) { birthGroup(st); st.gWait = 1.4; }
    else if (alive > kn.ng) { killGroup(st); st.gWait = 1.4; }
  }
  // now and then the oldest region dissolves; the count rule grows a new one at the largest gap
  st.nextGroupTurn -= (dt * ch) / 2;
  if (st.nextGroupTurn <= 0) {
    if (alive === kn.ng) killGroup(st, true);
    st.nextGroupTurn = 28 + 34 * rnd();
  }
  const thg = 0.07 * ch, ag = sqrt(2 * thg * dt) * 0.5;
  const kz = 1 - exp(-dt / 2.5);
  const tho = 0.035 * ch, ao = sqrt(2 * tho * dt), ko = 1 - exp(-dt / 4);
  // a slow swirl that carries the regions round the panel, one way and then, at random, the other
  const ths = 0.03 * ch;
  st.swz = cl(st.swz - ths * st.swz * dt + sqrt(2 * ths * dt) * 0.9 * gauss(), -1.3, 1.3);
  st.sw += (st.swz - st.sw) * (1 - exp(-dt / 5));
  for (let g = 0; g < MG; g++) {
    if (!gon[g]) continue;
    st.gp[g] += gdie[g] ? -dt / 2.6 : dt / 2.6;
    if (st.gp[g] > 1) st.gp[g] = 1;
    st.gz[g] = cl(st.gz[g] - thg * st.gz[g] * dt + ag * gauss(), -0.8, 0.8);
    st.gm[g] += (st.gz[g] - st.gm[g]) * kz;
    // the region's site is pulled toward its centroid plus this wandering offset, so the regions do
    // not settle into level bands stacked down the tall panel
    st.gvx[g] = cl(st.gvx[g] - tho * st.gvx[g] * dt + ao * OX * gauss(), -1.8 * OX, 1.8 * OX);
    st.gvy[g] = cl(st.gvy[g] - tho * st.gvy[g] * dt + ao * OY * gauss(), -1.8 * OY, 1.8 * OY);
    st.gox[g] += (st.gvx[g] - st.gox[g]) * ko;
    st.goy[g] += (st.gvy[g] - st.goy[g]) * ko;
    // and its hue strays a little from its slot's
    st.ghz[g] = cl(st.ghz[g] - tho * st.ghz[g] * dt + ao * 0.03 * gauss(), -0.045, 0.045);
    st.ghd[g] += (st.ghz[g] - st.ghd[g]) * ko;
    if (gdie[g]) continue;
    // leaves: count toward the Leaves knob
    let c = 0;
    for (let i = 0; i < LS; i++) { const j = g * LS + i; if (lon[j] && !ldie[j]) c++; }
    const want = desiredLeaves(st, g, kn);
    st.gwait[g] -= dt;
    if (st.gwait[g] <= 0) {
      if (c < want) { birthLeaf(st, g); st.gwait[g] = 0.35; }
      else if (c > want) { killLeaf(st, g); st.gwait[g] = 0.35; }
    }
  }
  // leaf quantities: an Ornstein-Uhlenbeck walk in log space, low-passed so the cells glide
  const th = 0.07 * ch, al = sqrt(2 * th * dt) * 1.12;
  const thu = 0.075 * ch, au = sqrt(2 * thu * dt) * 0.55;
  const kl = 1 - exp(-dt / 1.6), kf = 1 - exp(-dt / 0.6), kg = 1 - exp(-dt / 0.8), kp = 1 - exp(-dt / 1.2);
  for (let j = 0; j < ML; j++) {
    if (!lon[j]) continue;
    st.lz[j] += -th * st.lz[j] * dt + al * gauss();
    st.lz[j] = cl(st.lz[j], -2.8, 2.8);
    st.lv[j] += (st.lz[j] - st.lv[j]) * kl;
    st.fg[j] *= exp(-dt / st.ftau[j]);
    st.fe[j] += (st.fg[j] - st.fe[j]) * kf;
    st.lhz[j] = cl(st.lhz[j] - th * st.lhz[j] * dt + al * 0.02 * gauss(), -0.035, 0.035);
    st.lhj[j] += (st.lhz[j] - st.lhj[j]) * kl;
    st.luz[j] = cl(st.luz[j] + thu * (0.5 - st.luz[j]) * dt + au * gauss(), 0, 1);
    st.lrz[j] = cl(st.lrz[j] + thu * (0.5 - st.lrz[j]) * dt + au * gauss(), 0, 1);
    st.lr[j] += (st.lrz[j] - st.lr[j]) * kl;
    st.lu[j] += (st.luz[j] - st.lu[j]) * kl;
    st.lp[j] += ldie[j] ? -dt / 1.8 : dt / 1.8;
    if (st.lp[j] > 1) st.lp[j] = 1;
    const q = leafQ(st, j);
    st.lq[j] = q;
    const lq = log(q + 1e-3);
    // growth rate: the log quantity against its own 1.2 s trailing mean, smoothed again
    st.lprev[j] += (lq - st.lprev[j]) * kp;
    st.lgr[j] += ((lq - st.lprev[j]) / 1.2 - st.lgr[j]) * kg;
  }
  // feeding: a random settled leaf surges and squeezes its neighbours
  st.nextFeed -= (dt * ch) / 2;
  if (st.nextFeed <= 0) {
    const j = randomLeaf(st, -1);
    if (j >= 0) { st.fg[j] = 1.5 + 1.5 * rnd(); st.ftau[j] = 6 + 6 * rnd(); }
    st.nextFeed = 3 + 6 * rnd();
  }
  // a whole region surges or starves for a while, and its neighbours give way or flood in
  st.nextSurge -= (dt * ch) / 2;
  if (st.nextSurge <= 0) {
    const c = [];
    for (let g = 0; g < MG; g++) if (gon[g] && !gdie[g] && st.gp[g] >= 1) c.push(g);
    if (c.length) {
      const g = c[floor(rnd() * c.length)];
      st.gz[g] = cl(st.gz[g] + (st.gz[g] > 0 ? -1 : 1) * (0.6 + 0.5 * rnd()), -0.8, 0.8);
    }
    st.nextSurge = 5 + 8 * rnd();
  }
  // turnover: a starving leaf dies, and the count rule gives its region a new one in its widest gap
  st.nextTurn -= (dt * ch) / 2;
  if (st.nextTurn <= 0) {
    let pick = -1, pq = 1e9;
    for (let c = 0; c < 3; c++) {
      const j = randomLeaf(st, -1);
      if (j >= 0 && st.lq[j] < pq) { pq = st.lq[j]; pick = j; }
    }
    if (pick >= 0) ldie[pick] = 1;
    st.nextTurn = 2.5 + 4 * rnd();
  }
  // remove what has shrunk away
  for (let j = 0; j < ML; j++) if (lon[j] && ldie[j] && st.lp[j] <= 0 && (st.larea[j] <= 0 || st.lp[j] < -0.6)) lon[j] = 0;
  for (let g = 0; g < MG; g++) {
    if (gon[g] && gdie[g] && st.gp[g] <= 0 && (st.garea[g] <= 0 || st.gp[g] < -0.6)) {
      gon[g] = 0;
      for (let i = 0; i < LS; i++) lon[g * LS + i] = 0;
    }
  }
}

// a settled leaf of a settled region (g < 0: any region)
function randomLeaf(st, g) {
  for (let tries = 0; tries < 30; tries++) {
    const j = floor(rnd() * ML);
    const r = floor(j / LS);
    if ((g >= 0 && r !== g) || !st.lon[j] || st.ldie[j] || st.lp[j] < 1 || !st.gon[r] || st.gdie[r] || st.gp[r] < 1) continue;
    return j;
  }
  return -1;
}

function birthLeaf(st, g) {
  // the LED of the region farthest from its own leaf site
  let x = st.gx[g] + (rnd() - 0.5) * 6, y = st.gy[g] + (rnd() - 0.5) * 6, w = 0;
  const o = st.lgo[g];
  if (st.lgap[g] > 0 && o >= 0 && st.lon[o]) {
    x = st.lgx[g]; y = st.lgy[g];
    w = st.lw[o] - st.lgap[g] - 3;
  } else {
    // a region without LEDs yet: next to a sibling, with its weight
    for (let i = 0; i < LS; i++) { const j = g * LS + i; if (st.lon[j]) { w = st.lw[j] - 4; break; } }
  }
  addLeaf(st, g, x, y, w, 0);
}

function killLeaf(st, g) {
  const j = randomLeaf(st, g);
  if (j >= 0) st.ldie[j] = 1;
}

function birthGroup(st) {
  const s = pickSlot(st);
  if (s < 0) return;
  // the LED farthest from its own region's site
  let o = -1, bf = -1;
  for (let g = 0; g < MG; g++) if (st.gon[g] && !st.gdie[g] && st.gfar[g] > bf) { bf = st.gfar[g]; o = g; }
  if (o < 0) return;
  openGroup(st, s, st.gfx[o], st.gfy[o], st.gw[o] - st.gfar[o] - 6, 0);
  // two first leaves; the count rule adds the rest as the region grows
  for (let k = 0; k < 2; k++) addLeaf(st, s, st.gfx[o] + (rnd() - 0.5) * 4, st.gfy[o] + (rnd() - 0.5) * 4, 0, 1);
}

function killGroup(st, oldest) {
  const c = [];
  for (let g = 0; g < MG; g++) if (st.gon[g] && !st.gdie[g] && st.gp[g] >= 1) c.push(g);
  if (oldest) c.sort((a, b) => st.gborn[a] - st.gborn[b]);
  if (c.length) st.gdie[c[oldest ? 0 : floor(rnd() * c.length)]] = 1;
}

// ---- weights and sites: one damped step toward the target areas -------------------------------
// Each weight takes a damped Newton step: the area error over the rate at which the cell's area
// changes with its weight (measured on the shared boundary LEDs), times a gain under 1/2, so the
// simultaneous (Jacobi) steps of neighbours cannot overshoot into an oscillation.
const GAIN = 0.4;
function adapt(st, dt) {
  const { gon, gdie, lon, ldie } = st;
  let QS = 0;
  for (let g = 0; g < MG; g++) {
    if (!gon[g]) continue;
    let s = 0;
    for (let i = 0; i < LS; i++) { const j = g * LS + i; if (lon[j]) s += st.lq[j]; }
    st.gq[g] = s;
    const Q = exp(st.gm[g]) * sm(st.gp[g]) * s;
    st.gsx[g] = st.garea[g] > 0 ? st.gsx[g] / st.garea[g] : st.gx[g];
    st.gsy[g] = st.garea[g] > 0 ? st.gsy[g] / st.garea[g] : st.gy[g];
    st.gQ[g] = Q;
    QS += Q;
  }
  const kG = 1 - exp(-dt * 0.7), kL = 1 - exp(-dt * 1.1), kE = 1 - exp(-dt * 1.6);
  stagger(st, dt);
  for (let g = 0; g < MG; g++) {
    if (!gon[g]) continue;
    const T = QS > 0 ? (NPX * st.gQ[g]) / QS : 0;
    st.gw[g] += cl((GAIN * (T - st.garea[g])) / max(0.8, st.gsens[g]), -160, 160);
    if (st.garea[g] > 0) {
      // the swirl: along the ellipse round the panel's centre, weaker near it
      const rx = st.gx[g] - W / 2, ry = (st.gy[g] - H / 2) / 2;
      const rl = sqrt(rx * rx + ry * ry) + 1e-6, sk = (SWIRL * st.sw * min(1, rl / 10)) / rl;
      const tx = cl(st.gsx[g] + st.gox[g] + st.gtx[g] - ry * sk, 2, W - 2);
      const ty = cl(st.gsy[g] + st.goy[g] + st.gty[g] + 2 * rx * sk, 2, H - 2);
      st.gx[g] += (tx - st.gx[g]) * kG;
      st.gy[g] += (ty - st.gy[g]) * kG;
    }
  }
  bound(st.gw, st.gx, st.gy, MG, (g) => gon[g] && !gdie[g] && st.gp[g] >= 1, (g) => gon[g], 0);
  for (let g = 0; g < MG; g++) {
    if (!gon[g]) continue;
    const s = st.gq[g], A = st.garea[g];
    for (let i = 0; i < LS; i++) {
      const j = g * LS + i;
      if (!lon[j]) continue;
      const T = s > 0 ? (A * st.lq[j]) / s : 0;
      st.lw[j] += cl((GAIN * (T - st.larea[j])) / max(0.8, st.lsens[j]), -90, 90);
      if (st.larea[j] > 0) {
        const cx = st.lsx[j] / st.larea[j], cy = st.lsy[j] / st.larea[j];
        st.lx[j] += (cx - st.lx[j]) * kL;
        st.ly[j] += (cy - st.ly[j]) * kL;
      } else if (!ldie[j] && st.lp[j] >= 1 && A > 0) {
        st.lx[j] += (st.gsx[g] - st.lx[j]) * kE;
        st.ly[j] += (st.gsy[g] - st.ly[j]) * kE;
      }
    }
    bound(st.lw, st.lx, st.ly, LS, (i) => lon[g * LS + i] && !ldie[g * LS + i] && st.lp[g * LS + i] >= 1, (i) => lon[g * LS + i], g * LS);
  }
}

// Two neighbouring regions whose sites sit straight above each other (or side by side) meet in a
// level (or upright) line, and three of them make bands like a flag. Such a pair is pushed apart
// across the line joining them, so every region boundary runs at a slant.
function stagger(st, dt) {
  const { gon, gx, gy, gpx, gpy } = st;
  for (let g = 0; g < MG; g++) { gpx[g] = 0; gpy[g] = 0; }
  for (let a = 0; a < MG; a++) {
    if (!gon[a]) continue;
    for (let b = a + 1; b < MG; b++) {
      // only regions that share a boundary of some length
      const adj = min(1, (st.gadj[a * MG + b] + st.gadj[b * MG + a] - 4) / 16);
      if (!gon[b] || adj <= 0) continue;
      const dx = gx[b] - gx[a], dy = gy[b] - gy[a];
      const L = sqrt(dx * dx + dy * dy) + 1e-6;
      const ax = abs(dx), ay = abs(dy);
      const off = min(ax, ay) / L; // sine of the angle to the nearest axis
      if (off >= 0.42) continue;
      const f = 34 * (1 - off / 0.42) * adj;
      if (ax < ay) { const sg = dx >= 0 ? 1 : -1; gpx[a] -= f * sg; gpx[b] += f * sg; }
      else { const sg = dy >= 0 ? 1 : -1; gpy[a] -= f * sg; gpy[b] += f * sg; }
    }
  }
  // A region that keeps two others apart (each touches it, they do not touch each other) makes
  // stripes. It is pushed off the line between them and they are drawn toward each other, so the
  // three meet in a fork instead.
  const adjOf = (a, b) => min(1, (st.gadj[a * MG + b] + st.gadj[b * MG + a] - 4) / 16);
  for (let b = 0; b < MG; b++) {
    if (!gon[b]) continue;
    for (let a = 0; a < MG; a++) {
      if (a === b || !gon[a] || adjOf(a, b) <= 0) continue;
      for (let c = a + 1; c < MG; c++) {
        if (c === b || !gon[c] || adjOf(c, b) <= 0) continue;
        const ux = gx[a] - gx[b], uy = gy[a] - gy[b], vx = gx[c] - gx[b], vy = gy[c] - gy[b];
        const cs = (ux * vx + uy * vy) / (sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) + 1e-6);
        const apart = 1 - max(0, min(1, adjOf(a, c) + 0.25));
        if (cs > -0.2 || apart <= 0) continue;
        const f = 36 * min(1, (-0.2 - cs) / 0.4) * min(adjOf(a, b), adjOf(c, b)) * apart;
        let nx = -(gy[c] - gy[a]), ny = gx[c] - gx[a];
        const nl = sqrt(nx * nx + ny * ny) + 1e-6;
        nx /= nl; ny /= nl;
        // to the side b already leans to
        if (nx * (gx[b] - gx[a]) + ny * (gy[b] - gy[a]) < 0) { nx = -nx; ny = -ny; }
        gpx[b] += f * nx; gpy[b] += f * ny;
        const ex = gx[c] - gx[a], ey = gy[c] - gy[a], el = sqrt(ex * ex + ey * ey) + 1e-6;
        gpx[a] += (0.4 * f * ex) / el - 0.4 * f * nx; gpy[a] += (0.4 * f * ey) / el - 0.4 * f * ny;
        gpx[c] -= (0.4 * f * ex) / el + 0.4 * f * nx; gpy[c] -= (0.4 * f * ey) / el + 0.4 * f * ny;
      }
    }
  }
  const k = 1 - exp(-dt / 2);
  for (let g = 0; g < MG; g++) {
    st.gtx[g] += (cl(gpx[g], -24, 24) - st.gtx[g]) * k;
    st.gty[g] += (cl(gpy[g], -24, 24) - st.gty[g]) * k;
  }
}

// keeps each settled site inside its own cell (w_i - w_j <= 0.8 d_ij^2) and shifts the weights so the
// least settled one is 0; a common shift leaves the diagram as it is
function bound(w, x, y, n, settled, on, o) {
  let lo = 1e30;
  for (let i = 0; i < n; i++) {
    if (!settled(i)) continue;
    const a = o + i;
    for (let k = 0; k < n; k++) {
      if (k === i || !settled(k)) continue;
      const b = o + k;
      const lim = w[b] + 0.8 * ((x[a] - x[b]) ** 2 + (y[a] - y[b]) ** 2);
      if (w[a] > lim) w[a] = lim;
    }
    if (w[a] < lo) lo = w[a];
  }
  if (lo < 1e30) for (let i = 0; i < n; i++) if (on(i)) w[o + i] -= lo;
}

// ---- the two power diagrams over the LEDs -----------------------------------------------------
// s = 1: every LED, kept for drawing; s = 2: every other row and column, for the pre-run
function assign(st, s, store) {
  const { gon, gx, gy, gw, lon, lx, ly, lw, ga, ll, ln, invG, invL, td } = st;
  const { garea, gsens, gsx, gsy, gfar, gfx, gfy, larea, lsens, lsx, lsy, lgap, lgx, lgy, lgo } = st;
  let ng = 0;
  for (let g = 0; g < MG; g++) {
    garea[g] = 0; gsens[g] = 0; gsx[g] = 0; gsy[g] = 0; gfar[g] = -1; lgap[g] = -1; lgo[g] = -1;
    ln[g] = 0;
    if (!gon[g]) continue;
    ga[ng++] = g;
    for (let i = 0; i < LS; i++) {
      const j = g * LS + i;
      larea[j] = 0; lsens[j] = 0; lsx[j] = 0; lsy[j] = 0;
      if (lon[j]) ll[g * LS + ln[g]++] = j;
    }
  }
  st.gadj.fill(0);
  // half the inverse distance between sites: the power difference over it is the distance to their boundary
  for (let a = 0; a < ng; a++)
    for (let b = 0; b < ng; b++) {
      const p = ga[a], q = ga[b];
      invG[a * MG + b] = 0.5 / max(0.4, sqrt((gx[p] - gx[q]) ** 2 + (gy[p] - gy[q]) ** 2));
    }
  for (let g = 0; g < MG; g++) {
    const n = ln[g], o = g * LS * LS;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const p = ll[g * LS + a], q = ll[g * LS + b];
        invL[o + a * LS + b] = 0.5 / max(0.4, sqrt((lx[p] - lx[q]) ** 2 + (ly[p] - ly[q]) ** 2));
      }
  }
  const ar = s * s, off = s * 0.5;
  for (let y = 0; y < H; y += s) {
    const py = y + off;
    for (let x = 0; x < W; x += s) {
      const px = x + off;
      let b1 = 1e30, a1 = 0;
      for (let a = 0; a < ng; a++) {
        const g = ga[a];
        const dx = px - gx[g], dy = py - gy[g];
        const d = dx * dx + dy * dy - gw[g];
        td[a] = d;
        if (d < b1) { b1 = d; a1 = a; }
      }
      let eg = 99, a2 = -1;
      for (let a = 0; a < ng; a++) {
        if (a === a1) continue;
        const e = (td[a] - b1) * invG[a1 * MG + a];
        if (e < eg) { eg = e; a2 = a; }
      }
      const g1 = ga[a1];
      // an LED on a boundary is shared by its distance to it, so the areas are smooth in the
      // weights and the damped steps settle instead of trading one row of LEDs back and forth
      let sh = eg < 0.5 * s ? ar * (0.5 - eg / s) : 0;
      if (sh > 0) {
        const g2 = ga[a2];
        garea[g2] += sh; gsx[g2] += px * sh; gsy[g2] += py * sh;
        // how fast the two areas trade per unit of weight: the step size of the next update
        const ds = (ar / s) * invG[a1 * MG + a2];
        gsens[g1] += ds; gsens[g2] += ds;
        st.gadj[g1 * MG + g2] += s; // boundary length, roughly, in LED
      }
      let ow = ar - sh;
      garea[g1] += ow; gsx[g1] += px * ow; gsy[g1] += py * ow;
      const od = b1 + gw[g1];
      if (od > gfar[g1]) { gfar[g1] = od; gfx[g1] = px; gfy[g1] = py; }
      const n = ln[g1], lb = g1 * LS, lo = g1 * LS * LS;
      let c1 = 1e30, k1 = -1;
      for (let k = 0; k < n; k++) {
        const j = ll[lb + k];
        const dx = px - lx[j], dy = py - ly[j];
        const d = dx * dx + dy * dy - lw[j];
        td[k] = d;
        if (d < c1) { c1 = d; k1 = k; }
      }
      let el = 99, k2 = -1;
      if (k1 >= 0) {
        for (let k = 0; k < n; k++) {
          if (k === k1) continue;
          const e = (td[k] - c1) * invL[lo + k1 * LS + k];
          if (e < el) { el = e; k2 = k; }
        }
        const j1 = ll[lb + k1];
        sh = el < 0.5 * s ? ar * (0.5 - el / s) : 0;
        if (sh > 0) {
          const j2 = ll[lb + k2];
          larea[j2] += sh; lsx[j2] += px * sh; lsy[j2] += py * sh;
          const ds = (ar / s) * invL[lo + k1 * LS + k2];
          lsens[j1] += ds; lsens[j2] += ds;
        }
        ow = ar - sh;
        larea[j1] += ow; lsx[j1] += px * ow; lsy[j1] += py * ow;
        const ol = c1 + lw[j1];
        if (ol > lgap[g1]) { lgap[g1] = ol; lgx[g1] = px; lgy[g1] = py; lgo[g1] = j1; }
      }
      if (store) {
        const p = y * W + x;
        st.pg[p] = g1;
        st.pg2[p] = a2 < 0 ? 255 : ga[a2];
        st.pdg[p] = eg;
        st.pl[p] = k1 < 0 ? 255 : ll[lb + k1];
        st.pl2[p] = k2 < 0 ? 255 : ll[lb + k2];
        st.pdl[p] = el;
      }
    }
  }
}

// 20 s at the knobs the first update brings, on every other LED, so the first frame is mid-story
function prerun(st, kn) {
  for (let i = 0; i < 400; i++) {
    evolve(st, 0.05, kn);
    adapt(st, 0.05);
    assign(st, 2, false);
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kn = knobSet((input && input.knobValues) || [0, 2, 3, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kn);
    prerun(st, kn);
    assign(st, 1, true);
  }
  st.kn = kn;
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) {
    evolve(st, d, kn);
    adapt(st, d);
    assign(st, 1, true);
  }
}

// ---- colour -----------------------------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = frac(h) * 6;
  const i = floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const r = [v, q, p, p, t, v][i], g = [t, v, v, q, p, p][i], b = [p, p, t, v, v, q][i];
  out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255;
}
// orange and yellow-green go brown and olive when dim or pale, so they keep higher floors
const warm = (h) => sm(1.6 - abs(frac(h) - 0.15) / 0.11);

// Slow light behind the glass: a few long plane waves with unrelated periods, on a coarse grid of
// nodes 8 LED apart, read back bilinearly. It brightens and dims whole stretches by about a tenth.
const LW = [];
for (let k = 0; k < 5; k++) {
  const ang = 0.7 + k * 2.39996;
  const lam = 70 + 23 * k;
  const per = [29, 41, 53, 67, 89][k];
  LW.push([(cos(ang) * TAU) / lam, (Math.sin(ang) * TAU) / lam, (k & 1 ? 1 : -1) * (TAU / per), k * 1.9]);
}
const NX = 9, NY = 17;
const light = new Float64Array(NX * NY);
function lightField(t) {
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      let f = 0;
      for (let k = 0; k < 5; k++) { const w = LW[k]; f += Math.sin(w[0] * i * 8 + w[1] * j * 8 + w[2] * t + w[3]); }
      light[j * NX + i] = cl(0.97 + 0.095 * f, 0.76, 1.17);
    }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 3, 0.06] }, params);
  const st = params.st, kn = st.kn;
  const { lc, lir, lsh, lon, lx, ly, gx, gy, pg, pg2, pl, pl2, pdg, pdl } = st;
  for (let j = 0; j < ML; j++) {
    if (!lon[j]) continue;
    const g = floor(j / LS);
    const h = GHUE[g] + kn.hue + st.ghd[g] + st.lhj[j];
    const u = tanh(st.lgr[j] * 3);
    const wm = warm(h);
    const lu = st.lu[j];
    const sat = cl(0.95 - 0.5 * lu + (u < 0 ? -u * 0.16 : -u * 0.14), 0.42 + 0.3 * wm, 0.96);
    const val = cl((0.58 + 0.2 * lu + 0.24 * st.lr[j]) * (1 + 0.3 * u) + 0.2 * wm, 0.56 + 0.38 * wm, 1);
    hsv(h, sat, val, lc, j * 3);
    lir[j] = PI / max(6, st.larea[j]);
    lsh[j] = 1 - 0.5 * wm; // warm leaves are shaded half as deep
  }
  lightField(st.t);
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    const gyf = y / 8, gj = min(NY - 2, floor(gyf)), fy = gyf - gj;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, px = x + 0.5;
      const j = pl[p];
      let r = 0, gg = 0, b = 0, f = 1, hl = 0;
      if (j !== 255) {
        r = lc[j * 3]; gg = lc[j * 3 + 1]; b = lc[j * 3 + 2];
        // a soft glow round the site
        const dx = px - lx[j], dy = py - ly[j];
        const rr = (dx * dx + dy * dy) * lir[j];
        f = 1.06 - (0.44 * rr) / (0.5 + rr);
        const gxf = x / 8, gi = min(NX - 2, floor(gxf)), fx = gxf - gi, o = gj * NX + gi;
        f *= (light[o] * (1 - fx) + light[o + 1] * fx) * (1 - fy) + (light[o + NX] * (1 - fx) + light[o + NX + 1] * fx) * fy;
        f = 1 - lsh[j] * (1 - f);
        // leaf seam, and a faint bevel: the rim that faces the light lifts, the other sinks
        const j2 = pl2[p], el = pdl[p];
        if (j2 !== 255) {
          const nx = lx[j2] - lx[j], ny = ly[j2] - ly[j];
          const nd = (nx * LX + ny * LY) / max(0.4, sqrt(nx * nx + ny * ny));
          f *= 1 + 0.16 * nd * exp(-el * el * 0.45);
          f *= 0.4 + 0.6 * sm((el - 0.05) / 0.95);
        }
      }
      const g2 = pg2[p];
      if (g2 !== 255) {
        const eg = pdg[p], g = pg[p];
        f *= 0.04 + 0.96 * sm((eg - 0.45) / 1.0);
        const nx = gx[g2] - gx[g], ny = gy[g2] - gy[g];
        const nd = (nx * LX + ny * LY) / max(0.4, sqrt(nx * nx + ny * ny));
        if (nd > 0) hl = 0.2 * nd * exp(-((eg - 1.8) ** 2) / 0.7);
      }
      r = r * f + hl * (150 + 0.4 * r);
      gg = gg * f + hl * (150 + 0.4 * gg);
      b = b * f + hl * (150 + 0.4 * b);
      display.setPixel(x, y, cl(r, 0, 255) | 0, cl(gg, 0, 255) | 0, cl(b, 0, 255) | 0);
    }
  }
}
