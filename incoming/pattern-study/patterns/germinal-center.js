// ===== Patternflow pattern =====
// Title:   Germinal Center
// Family:  germinal
// Idea:    A lymph-node germinal centre drawn as two zones of soft coloured cells, a plum dark zone below where cells that won help divide in bursts and mutate, and a teal light zone above where their daughters compete for antigen on faint nodes and for a few bright T-helper sparks, so lineages of one colour family take a region, lose it to a newer lineage when a variant arrives, and now and then a short gold comet leaves up the panel.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: clonal selection (Macfarlane Burnet, 1957, from memory) and affinity maturation in the germinal centre, B cells cycling between a dark zone where they divide and mutate their antibody gene and a light zone where follicular dendritic cells hold antigen and T follicular helper cells pick the best binders (Christopher Allen, Takaharu Okada and Jason Cyster, 2007; Gabriel Victora and Michel Nussenzweig, 2012; Tas and colleagues, 2016, for the clonal bursts, all from memory), original drawing, pattern round 288
// Round:   290
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Scarcity=0..4, Mutation=-1..1, Drift=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put), 0 to 1 is one turn. At 0 the lineages lie between teal-green and rose (hue 0.47 to 0.93 turn) on a plum and teal ground, and the plasma comets are gold.
// Knob 2: Scarcity. 0 to 4, opening at 2: how little antigen and help there is to go round, S = (K2 / 4)^1.5, so 0 at 0, 0.35 at the opening and 1 at 4. A node refills 0.30 a second at S = 0 and 0.12 at 1, a cell must have caught 0.04 of its load to count at 0 and 0.20 at 1, and a spark's help goes by the load to the power 1.4 at 0 and 3.6 at 1. At 0 nearly every cell that has caught something is helped and about 7 lineages of four cells or more stand side by side. At 4 the best-bound cells take nearly all the help, the cells fall into 2 or 3 lineages with one holding about 60 percent of them, and the mean affinity is 0.74 against 0.45 at 0. It is named Scarcity, not Antigen, because more antigen loosens the competition, which is the reverse of a knob turned up for strict.
// Knob 3: Mutation. -1 to 1, opening at 0: u = (K3 + 1) / 2. The genotype takes a Gaussian step of 0.6 u^1.1 shape units at a division (0 at -1, 0.28 at 0, 0.6 at 1) and the clone colour a step of 0.12 u^2 turn (0, 0.03, 0.12). At -1 a clone keeps one colour and one affinity. After 150 s the colours inside a lineage of 8 cells or more have a standard deviation of 0.05 turn at 0 and 0.10 at 1, where pink, violet and cyan cells share one clone.
// Knob 4: Drift. -1 to 1, opening at 0.06: how fast the epitope, the shape of the antigen, moves in the shape space. u = (K4 + 1) / 2; the epitope runs 2.3 u^1.5 times the pace of three slow waves (periods 61, 89 and 137 s on one axis, 73, 113 and 151 s on the other, 1.2 shape units either way), and a variant that jumps it 1.2 to 1.9 units comes every 89 s at the opening and every 25 s at 1. At -1 it is still. At 1 the winners are out of date before they have spread, the cells dim, and one colour gives way to another within a minute. A variant makes the nodes flare for two seconds.
//
// The model, agent based, up to 190 cells and about 175 at the opening. A cell has a clone hue, a genotype g (two numbers in a shape space) and an affinity a = exp(-|g - e|^2 / (2 s^2)) to the epitope e, s = 1.2. A naive cell gets g from a Gaussian of 1.1 each way round a point 1.7 units from where the epitope rests: a mean a of 0.3, one cell in about forty above 0.9.
// Dark zone (the lower 55 to 60 percent, the edge 55 LED plus or minus 10, a sum of three slow waves). A selected cell, a centroblast, swims down to a depth of its own (12 to 76 LED below the edge, deep more often than not) and divides n times on the way, n = floor(1.6 + 0.3 S + (0.6 + 2.8 S) load + a draw in [0, 1)), at most 5, every 0.9 to 1.5 s: two cells each time, both with n - 1 left, one of them with a Gaussian step in g and in hue. At S = 1 a winner with a full load is 32 cells in 6 s. It then rests 1.5 to 4 s at its depth and turns into a centrocyte.
// Light zone. 18 antigen nodes sway a little; each holds an amount A that refills and is used up by what is caught. A cell within 7 LED catches 3.0 a^(0.55 + 0.75 S) A w (1 - load) a second, w falling from 1 to 0 over 7 LED. Eight T-helper sparks wander and lean toward the best-loaded cell within 30 LED. A cell with a load of at least 0.04 + 0.16 S within 8 LED of a spark gets help at 0.8 (1 + 2 c0) w / (c0 + the sum of w over the cells there) a second, w = min((2 load)^gamma, 1.4 + 9 S^2) (1 - d / 8), c0 = 0.12 + 1.1 (1 - S)^1.5, so a cell competes with its neighbours. One unit of help selects it and it goes back down with its load. The clock of a centrocyte, 13 - 2.5 S seconds, runs once it has reached the height it swims to (12 to 46 LED above the edge); at zero it dies. A selected cell above a = 0.55 and above row 38 leaves for good, in a column between 6 and 58, as a plasma cell with chance 0.6 (a - 0.55) / 0.45, at most once every 12 to 24 s and never within 16 LED of the column of the last one: a gold comet 2 LED wide and 12 long that climbs at 16 to 22 LED a second, leaning up to 3.5 LED/s sideways, and fades out in 1.2 s. In 900 s that is 25 to 45 exits, spread over the whole width.
// Cells walk at random (an Ornstein-Uhlenbeck velocity of 1.3 LED/s a side) and swim 3.9 LED/s toward the depth they chose, 2 to 4.5 LED/s all told. Two cells closer than 5.2 LED push apart, and a cell is drawn weakly toward cells of its own lineage within 11 LED, which makes a clone hold a region.
// Sparks and nodes are few, so with more cells round a spark each gets a smaller share and the population holds itself; a hard cap of 190 stops divisions near the top as a last guard and the opening sits at it. Naive cells come in at the sides at 0.025 a second, up to 0.245 below 30 cells, so a die-out cannot happen and a new colour appears now and then. The model runs 90 s at the given knobs, in steps of 1/20 s, before the first frame; the knobs then ease in over about 0.4 s.
// Check (node, model alone, seeded generator, epitope still: K4 = -1). One founder lineage of 7 cells at a = 0.29 and no naive cells coming in, four seeds, 360 s. With mutation off (K3 = -1) the mean affinity of the selected cells stayed 0.29 and no cell passed a = 0.286. With K3 = 0 it rose in every seed, to 0.40 to 0.55, and the best cell reached 0.92 to 0.996. The rise takes about five minutes and has not flattened at six; it is not a minute. Whole model, 7 founder lineages and naive cells, four seeds, 10 minutes: with mutation on the mean of the selected cells went from 0.28 to 0.48 at the start to 0.51 to 0.77 at minute ten and was still creeping up. With mutation off it ended at 0.45 to 0.86, so the mean does not tell the two apart: a good naive cell can sweep by itself. What mutation changes is the ceiling. With it off no cell ever passed the best genotype that had come in (0.99, 0.88, 0.96, 0.97). With it on the best cell did in all four seeds (1.000 against 0.93, 0.998 against 0.76, 0.999 against 0.90, 1.000 against 0.97).
//
// What is added for the eye and is not in the model. The cell is a soft disc 3.4 to 4.6 LED across with a halo, its brightness 0.2 + 0.7 a^0.7, saturation 0.68, centroblasts a little larger. A new daughter flashes for half a second and a dying cell makes a soft flash of 0.5 s. The light zone has a faint web: the nodes as discs of about 4 LED with a 9 LED halo that dims as a node is used up, joined to their two nearest neighbours by ridges 3 LED wide. A spark is a small white-cyan point with a ridge to the cell it feeds. A coarse 16 by 32 haze of the cells' own colours lies under them so a lineage that holds a region tints it, and the ground is brighter toward the top and bottom edges so no corner is dead.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, PI, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();
const gauss = () => sqrt(-2 * log(1 - Math.random())) * cos(TAU * Math.random());

const DT = 1 / 20;
const NC = 260, NMAX = 190;
const NSITE = 18, NSPK = 8, NPL = 16, NFL = 40;
const SIG = 1.2;
const HUE0 = 0.47, HUE1 = 0.93;     // the lineage band: teal-green round through blue and violet to rose
const GW = 16, GH = 32;             // haze grid, 4 LED a cell
const CS = 6, CW = 11, CH = 22;     // collision grid, 6 LED a cell
const RC = 5.2;                     // two cells closer than this push apart
const NAIVE = 1.1, NC1 = -1.3, NC2 = 1.1; // the naive repertoire: a Gaussian round a point 1.7 shape units from where the epitope rests
const PRE = 90;                     // seconds of model before the first frame

const TEAL = [0.025, 0.125, 0.15], PLUM = [0.15, 0.04, 0.135];

// ---- hue to colour (full turn), into a module scratch
const _c = [0, 0, 0];
function hsv(h, s, v) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: _c[0] = v; _c[1] = t; _c[2] = p; break;
    case 1: _c[0] = q; _c[1] = v; _c[2] = p; break;
    case 2: _c[0] = p; _c[1] = v; _c[2] = t; break;
    case 3: _c[0] = p; _c[1] = q; _c[2] = v; break;
    case 4: _c[0] = t; _c[1] = p; _c[2] = v; break;
    default: _c[0] = v; _c[1] = p; _c[2] = q;
  }
}

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0, n: 0, nextLin: 1,
    x: new Float32Array(NC), y: new Float32Array(NC), vx: new Float32Array(NC), vy: new Float32Array(NC),
    g1: new Float32Array(NC), g2: new Float32Array(NC), hue: new Float32Array(NC), a: new Float32Array(NC),
    cap: new Float32Array(NC), hp: new Float32Array(NC), tl: new Float32Array(NC), td: new Float32Array(NC),
    bf: new Float32Array(NC), age: new Float32Array(NC), rad: new Float32Array(NC), tg: new Float32Array(NC),
    st: new Uint8Array(NC), dv: new Uint8Array(NC), lin: new Uint16Array(NC),
    dead: new Int16Array(NC), nd: 0,
    yb: new Float32Array(W),
    // epitope
    ex: 0, ey: 0, tdr: rnd(0, 500), jx: 0, jy: 0, jtx: 0, jty: 0, tj: rnd(0.6, 1.4), vflash: 0,
    // sites, sparks, plasma cells, flashes
    sx: new Float32Array(NSITE), sy: new Float32Array(NSITE), sA: new Float32Array(NSITE), sax: new Float32Array(NSITE), say: new Float32Array(NSITE), sph: new Float32Array(NSITE),
    snb: new Int8Array(NSITE * 2),
    px: new Float32Array(NSPK), py: new Float32Array(NSPK), pvx: new Float32Array(NSPK), pvy: new Float32Array(NSPK),
    pbx: new Float32Array(NSPK), pby: new Float32Array(NSPK), pfeed: new Float32Array(NSPK), pph: new Float32Array(NSPK), pax: new Float32Array(NSPK), pay: new Float32Array(NSPK),
    plx: new Float32Array(NPL), ply: new Float32Array(NPL), plv: new Float32Array(NPL), plh: new Float32Array(NPL), pla: new Float32Array(NPL), plvx: new Float32Array(NPL), npl: 0, tpc: rnd(2, 8), lpx: -99,
    flx: new Float32Array(NFL), fly: new Float32Array(NFL), flt: new Float32Array(NFL), flh: new Float32Array(NFL), flr: new Float32Array(NFL), nfl: 0,
    ghead: new Int16Array(CW * CH), gnext: new Int16Array(NC),
    haze: new Float32Array(GW * GH * 3), hz2: new Float32Array(GW * GH * 3),
    buf: new Float32Array(W * H * 3),
    // derived from the knobs
    sg: 0.23, sh: 0.04, drift: 0.8, lam: 0.01, scar: 0.5,
    rho: 0.2, aex: 0.65, gam: 2.4, theta: 0.2, c0: 0.3, tauL: 9.2,
    // diagnostics, read by nobody in the page
    pre: PRE, noIn: false, bestNaive: 0, selSum: 0, nsel: 0, ndie: 0, npc: 0,
  };
  // the antigen web: 3 columns of jittered rows over the light zone
  let i = 0;
  const cols = [10, 32, 54], rows = [7, 15, 23, 31, 39, 47];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < 3 && i < NSITE; c++) {
      S.sax[i] = cl(cols[c] + (r % 2 ? 6 : -6) + rnd(-3, 3), 4, 60); S.say[i] = rows[r] + rnd(-2.5, 2.5); S.sA[i] = 0.8; S.sph[i] = rnd(0, TAU); i++;
    }
  }
  for (let q = 0; q < NSPK; q++) { S.px[q] = rnd(8, 56); S.py[q] = rnd(8, 40); S.pph[q] = rnd(0, TAU); }
  // two nearest neighbours of each node, for the web
  for (let a = 0; a < NSITE; a++) {
    let b1 = -1, b2 = -1, d1 = 1e9, d2 = 1e9;
    for (let b = 0; b < NSITE; b++) {
      if (b === a) continue;
      const dx = S.sax[a] - S.sax[b], dy = S.say[a] - S.say[b], d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = b; } else if (d < d2) { d2 = d; b2 = b; }
    }
    S.snb[a * 2] = b1; S.snb[a * 2 + 1] = b2;
  }
  params.s = S;
}

// ---- the zone edge: a sum of three slow waves, in LED
function edge(S, t) {
  const b0 = 55 + 2.5 * sin(t / 47 + 0.5);
  for (let x = 0; x < W; x++) {
    S.yb[x] = b0 + 5.5 * sin(0.105 * x + t / 19 + 0.4) + 3.2 * sin(0.23 * x - t / 31 + 2.0) + 1.4 * sin(0.47 * x + t / 11 + 4.0);
  }
}

// ---- the epitope
function epitope(S) {
  const t = S.tdr;
  S.ex = 0.55 * sin(TAU * t / 61 + 0.7) + 0.4 * sin(TAU * t / 89 + 2.3) + 0.28 * sin(TAU * t / 137 + 4.1) + S.jx;
  S.ey = 0.5 * sin(TAU * t / 73 + 3.1) + 0.4 * sin(TAU * t / 113 + 0.4) + 0.25 * sin(TAU * t / 151 + 5.2) + S.jy;
}

// ---- cells
function addCell(S, x, y, g1, g2, hue, st, dv, cap, lin) {
  if (S.n >= NC) return -1;
  const i = S.n++;
  S.x[i] = x; S.y[i] = y; S.vx[i] = 0; S.vy[i] = 0; S.g1[i] = g1; S.g2[i] = g2; S.hue[i] = hue;
  S.a[i] = exp(-((g1 - S.ex) * (g1 - S.ex) + (g2 - S.ey) * (g2 - S.ey)) / (2 * SIG * SIG));
  S.cap[i] = cap; S.hp[i] = 0; S.tl[i] = S.tauL; S.td[i] = rnd(0.3, 1.2); S.bf[i] = 0; S.age[i] = 0;
  S.rad[i] = rnd(0.92, 1.08); S.tg[i] = st === 0 ? 12 + 64 * sqrt(Math.random()) : rnd(12, 46); S.st[i] = st; S.dv[i] = dv; S.lin[i] = lin;
  return i;
}

function bandHue(h) {
  // reflect inside the band so a lineage's colour stays among teal, blue, violet and rose
  const w = HUE1 - HUE0;
  let u = (h - HUE0) % (2 * w);
  if (u < 0) u += 2 * w;
  return HUE0 + (u > w ? 2 * w - u : u);
}

function naive(S, x, y, quiet) {
  const g1 = NC1 + NAIVE * gauss(), g2 = NC2 + NAIVE * gauss();
  const i = addCell(S, x, y, g1, g2, rnd(HUE0, HUE1), 1, 0, 0, S.nextLin++);
  if (i < 0) return;
  if (S.a[i] > S.bestNaive) S.bestNaive = S.a[i];
  if (!quiet) { S.age[i] = 0; S.vx[i] = x < 0 ? 3 : -3; } else S.age[i] = 1;
}

function mutate(S, i) {
  if (S.sg > 0) {
    S.g1[i] += S.sg * gauss(); S.g2[i] += S.sg * gauss();
    S.hue[i] = bandHue(S.hue[i] + S.sh * gauss());
  }
}

function flash(S, x, y, hue, big) {
  if (S.nfl >= NFL) return;
  const k = S.nfl++;
  S.flx[k] = x; S.fly[k] = y; S.flt[k] = 0; S.flh[k] = hue; S.flr[k] = big;
}

function plasma(S, x, y, hue) {
  if (S.npl >= NPL) return;
  const k = S.npl++;
  S.plx[k] = x; S.ply[k] = y; S.plv[k] = rnd(16, 22); S.plvx[k] = rnd(-3.5, 3.5); S.plh[k] = hue; S.pla[k] = 0;
}

// ---- one step of the model
function step(S, dt) {
  S.t += dt;
  S.tpc -= dt;
  const t = S.t;
  // the epitope
  S.tdr += dt * S.drift;
  if (S.lam > 0) {
    S.tj -= dt * S.lam;
    if (S.tj <= 0) {
      S.tj = rnd(0.6, 1.5);
      let ang = rnd(0, TAU);
      const m = rnd(1.2, 1.9);
      if (sqrt(S.jtx * S.jtx + S.jty * S.jty) > 1.3) ang = Math.atan2(-S.jty, -S.jtx) + rnd(-1.0, 1.0);
      S.jtx += m * cos(ang); S.jty += m * sin(ang);
      S.vflash = 1;
    }
  }
  const aj = 1 - exp(-dt / 1.3);
  S.jx += (S.jtx - S.jx) * aj; S.jy += (S.jty - S.jy) * aj;
  S.vflash *= exp(-dt / 1.1);
  epitope(S);
  edge(S, t);
  const ex = S.ex, ey = S.ey, yb = S.yb;
  const n0 = S.n;

  // affinity, and the grid for the pushes
  S.ghead.fill(-1);
  const inv2 = 1 / (2 * SIG * SIG);
  for (let i = 0; i < n0; i++) {
    const d1 = S.g1[i] - ex, d2 = S.g2[i] - ey;
    S.a[i] = exp(-(d1 * d1 + d2 * d2) * inv2);
    const gx = cl(floor(S.x[i] / CS), 0, CW - 1), gy = cl(floor(S.y[i] / CS), 0, CH - 1), q = gy * CW + gx;
    S.gnext[i] = S.ghead[q]; S.ghead[q] = i;
  }

  // sites: sway, refill
  for (let j = 0; j < NSITE; j++) {
    S.sx[j] = S.sax[j] + 2.2 * sin(t / 9.3 + S.sph[j]); S.sy[j] = S.say[j] + 2.0 * sin(t / 12.1 + S.sph[j] * 1.7);
    S.sA[j] += (1 - S.sA[j]) * S.rho * dt;
  }

  // sparks wander the light zone and lean toward the best-loaded cell they can sense
  for (let q = 0; q < NSPK; q++) {
    let vx = S.pvx[q], vy = S.pvy[q];
    vx += (-vx / 0.7 + S.pax[q]) * dt + 7.5 * sqrt(dt) * gauss(); vy += (-vy / 0.7 + S.pay[q]) * dt + 7.5 * sqrt(dt) * gauss();
    let x = S.px[q] + vx * dt, y = S.py[q] + vy * dt;
    const yl = yb[cl(floor(x), 0, W - 1)] - 4;
    if (x < 4) { x = 4; vx = abs(vx); } else if (x > W - 4) { x = W - 4; vx = -abs(vx); }
    if (y < 5) { y = 5; vy = abs(vy); } else if (y > yl) { y = yl; vy = -abs(vy); }
    S.px[q] = x; S.py[q] = y; S.pvx[q] = vx; S.pvy[q] = vy;
  }

  // help: each spark shares its help among the loaded centrocytes round it
  const RT = 8, wmax = 1.4 + 9 * S.scar * S.scar, gam = S.gam, th = S.theta, c0 = S.c0;
  for (let q = 0; q < NSPK; q++) {
    const sx = S.px[q], sy = S.py[q];
    let wsum = 0, best = -1, bw = 0, far = -1, fs = 0;
    for (let i = 0; i < n0; i++) {
      if (S.st[i] !== 1 || S.cap[i] < th) continue;
      const dx = S.x[i] - sx, dy = S.y[i] - sy, d2 = dx * dx + dy * dy;
      if (d2 > RT * RT) {
        if (d2 < 900) {
          const sc = S.cap[i] / (sqrt(d2) + 6);
          if (sc > fs) {
            // not a cell another spark is already on
            let taken = false;
            for (let r = 0; r < NSPK; r++) { if (r === q) continue; const ox = S.x[i] - S.px[r], oy = S.y[i] - S.py[r]; if (ox * ox + oy * oy < 49) { taken = true; break; } }
            if (!taken) { fs = sc; far = i; }
          }
        }
        continue;
      }
      const w = min(pow(S.cap[i] * 2, gam), wmax) * (1 - sqrt(d2) / RT);
      wsum += w;
      if (w > bw) { bw = w; best = i; }
    }
    if (best < 0 && far >= 0) {
      const dx = S.x[far] - sx, dy = S.y[far] - sy, dd = sqrt(dx * dx + dy * dy) + 1e-3;
      S.pax[q] = 60 * dx / dd; S.pay[q] = 60 * dy / dd;
    } else { S.pax[q] = 0; S.pay[q] = 0; }
    S.pfeed[q] += ((best >= 0 ? 1 : 0) - S.pfeed[q]) * (1 - exp(-dt / 0.25));
    if (best >= 0) {
      S.pbx[q] += (S.x[best] - S.pbx[q]) * (1 - exp(-dt / 0.15)); S.pby[q] += (S.y[best] - S.pby[q]) * (1 - exp(-dt / 0.15));
      const k = 0.8 * (1 + 2 * c0) * dt / (wsum + c0);
      for (let i = 0; i < n0; i++) {
        if (S.st[i] !== 1 || S.cap[i] < th) continue;
        const dx = S.x[i] - sx, dy = S.y[i] - sy, d2 = dx * dx + dy * dy;
        if (d2 > RT * RT) continue;
        S.hp[i] += k * min(pow(S.cap[i] * 2, gam), wmax) * (1 - sqrt(d2) / RT);
      }
    }
  }

  // the cells
  const SV = 1.3 * sqrt(2 / 0.8), CHM = 3.9;
  S.nd = 0;
  const room = cl((NMAX - S.n) / 30, 0, 1);
  for (let i = 0; i < n0; i++) {
    const xi = S.x[i], yi = S.y[i];
    const ybi = yb[cl(floor(xi), 0, W - 1)];
    const st = S.st[i];
    S.age[i] += dt; S.bf[i] *= exp(-dt / 0.5);
    // motion: a random walk, chemotaxis to the cell's zone, a soft push from near cells
    let vx = S.vx[i], vy = S.vy[i];
    vx += (-vx / 0.8) * dt + SV * sqrt(dt) * gauss(); vy += (-vy / 0.8) * dt + SV * sqrt(dt) * gauss();
    let cy = 0;
    // each cell has a depth it likes: below the edge for a centroblast, above it for a centrocyte
    if (st === 0) cy = CHM * cl((min(ybi + S.tg[i], H - 7) - yi) / 8, -0.6, 1);
    else cy = CHM * cl((max(ybi - S.tg[i], 6) - yi) / 8, -1, 0.6);
    let px = 0, py = 0, kx = 0, ky = 0;
    if (st === 1 && yi < ybi - 1 && S.cap[i] < 0.5) {
      // the follicular network draws a centrocyte that has not yet caught much
      let bj = -1, bd = 484;
      for (let j = 0; j < NSITE; j++) { const dx = S.sx[j] - xi, dy = S.sy[j] - yi, d2 = dx * dx + dy * dy; if (d2 < bd) { bd = d2; bj = j; } }
      if (bj >= 0 && bd > 20) { const dd = sqrt(bd); px += 2.6 * (S.sx[bj] - xi) / dd; py += 2.6 * (S.sy[bj] - yi) / dd; }
    }
    const gx = cl(floor(xi / CS), 0, CW - 1), gy = cl(floor(yi / CS), 0, CH - 1);
    for (let oy = -1; oy <= 1; oy++) {
      const yy = gy + oy; if (yy < 0 || yy >= CH) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const xx = gx + ox; if (xx < 0 || xx >= CW) continue;
        for (let j = S.ghead[yy * CW + xx]; j >= 0; j = S.gnext[j]) {
          if (j === i) continue;
          const dx = xi - S.x[j], dy = yi - S.y[j], d2 = dx * dx + dy * dy;
          if (d2 >= RC * RC) {
            // kin hold together: a weak pull toward a cell of the same lineage within 11 LED
            if (d2 < 121 && S.lin[j] === S.lin[i] && S.st[j] === st) { const d = sqrt(d2); kx -= dx / d; ky -= dy / d; }
            continue;
          }
          const d = sqrt(d2) + 1e-3, f = 9 * (1 - d / RC) / d;
          px += dx * f; py += dy * f;
          if (d < 1e-2) { px += rnd(-1, 1); py += rnd(-1, 1); }
        }
      }
    }
    const km = sqrt(kx * kx + ky * ky);
    if (km > 0) { const kf = min(1.3, 0.3 * km) / km; px += kx * kf; py += ky * kf; }
    const sp = sqrt(vx * vx + vy * vy);
    if (sp > 4.5) { vx *= 4.5 / sp; vy *= 4.5 / sp; }
    let nx = xi + (vx + px) * dt, ny = yi + (vy + cy + py) * dt;
    if (nx < 1.5) { nx = 1.5; vx = abs(vx); } else if (nx > W - 1.5) { nx = W - 1.5; vx = -abs(vx); }
    if (ny < 2.5) { ny = 2.5; vy = abs(vy); } else if (ny > H - 1.5) { ny = H - 1.5; vy = -abs(vy); }
    S.x[i] = nx; S.y[i] = ny; S.vx[i] = vx; S.vy[i] = vy;

    if (st === 0) {
      // centroblast: divides in the dark zone; when the divisions are done it goes down to its depth, rests there and turns
      if (ny > ybi + 1) {
        if (S.dv[i] > 0) {
          S.td[i] -= dt;
          if (S.td[i] <= 0) {
            if (Math.random() < room) {
              const k = addCell(S, nx + rnd(-1, 1), ny + rnd(-1, 1), S.g1[i], S.g2[i], S.hue[i], 0, S.dv[i] - 1, S.cap[i], S.lin[i]);
              if (k >= 0) { mutate(S, k); S.tg[k] = cl(S.tg[i] + 9 * gauss(), 10, 78); S.bf[k] = 0.7; S.age[k] = 1; S.td[k] = rnd(0.9, 1.5); S.vx[k] = rnd(-2, 2); S.vy[k] = rnd(-2, 2); S.rad[k] = S.rad[i]; }
            }
            S.bf[i] = 0.7;
            S.dv[i]--; S.td[i] = rnd(0.9, 1.5);
            if (S.dv[i] === 0) S.td[i] = rnd(1.5, 4.0);
          }
        } else if (ny > min(ybi + S.tg[i], H - 7) - 6) {
          S.td[i] -= dt;
          if (S.td[i] <= 0) { S.st[i] = 1; S.cap[i] = 0; S.hp[i] = 0; S.tl[i] = S.tauL; S.tg[i] = rnd(12, 46); }
        }
      }
    } else {
      // centrocyte: in the light zone it catches antigen and runs a clock
      if (ny < ybi - 1) {
        if (ny < max(ybi - S.tg[i], 6) + 10) S.tl[i] -= dt; // the clock runs once it has got to where it was going
        const ai = pow(S.a[i] + 1e-6, S.aex);
        let c = S.cap[i];
        for (let j = 0; j < NSITE; j++) {
          const dx = nx - S.sx[j], dy = ny - S.sy[j], d2 = dx * dx + dy * dy;
          if (d2 > 49) continue;
          const w = 1 - sqrt(d2) / 7, A = S.sA[j];
          const r = 3.0 * ai * A * w * (1 - c) * dt;
          c += r; S.sA[j] = max(0, A - r * 2.2);
        }
        S.cap[i] = c;
        S.hp[i] = max(0, S.hp[i] - 0.05 * dt);
        if (S.hp[i] >= 1) {
          S.nsel++;
          const a = S.a[i];
          S.selSum += a;
          // a plasma cell leaves from the upper light zone, not twice in a row from the same place, and not often
          if (a > 0.55 && ny < 38 && S.tpc <= 0 && abs(nx - S.lpx) > 16 && Math.random() < 0.6 * (a - 0.55) / 0.45) {
            const px = cl(nx, 6, W - 6);
            plasma(S, px, ny, S.hue[i]); S.npc++;
            S.tpc = rnd(12, 24); S.lpx = px;
            S.dead[S.nd++] = i;
          } else {
            S.st[i] = 0; S.dv[i] = cl(floor(1.6 + 0.3 * S.scar + (0.6 + 2.8 * S.scar) * S.cap[i] + Math.random()), 0, 5);
            S.td[i] = rnd(0.3, 1.0); S.hp[i] = 0; S.bf[i] = 0.6; S.tg[i] = 12 + 64 * sqrt(Math.random());
          }
        } else if (S.tl[i] <= 0) {
          S.ndie++;
          flash(S, nx, ny, S.hue[i], 1);
          S.dead[S.nd++] = i;
        }
      }
    }
  }
  // remove the dead, highest index first
  for (let k = S.nd - 1; k >= 0; k--) {
    const i = S.dead[k], l = --S.n;
    if (i !== l) {
      S.x[i] = S.x[l]; S.y[i] = S.y[l]; S.vx[i] = S.vx[l]; S.vy[i] = S.vy[l]; S.g1[i] = S.g1[l]; S.g2[i] = S.g2[l];
      S.hue[i] = S.hue[l]; S.a[i] = S.a[l]; S.cap[i] = S.cap[l]; S.hp[i] = S.hp[l]; S.tl[i] = S.tl[l]; S.td[i] = S.td[l];
      S.bf[i] = S.bf[l]; S.age[i] = S.age[l]; S.rad[i] = S.rad[l]; S.tg[i] = S.tg[l]; S.st[i] = S.st[l]; S.dv[i] = S.dv[l]; S.lin[i] = S.lin[l];
    }
  }
  // naive cells come in at the sides
  const rin = (0.025 + 0.22 * cl((140 - S.n) / 110, 0, 1)) * dt;
  if (!S.noIn && Math.random() < rin) {
    const left = Math.random() < 0.5, xx = left ? -1.5 : W + 1.5, bi = yb[left ? 0 : W - 1];
    naive(S, xx, rnd(8, bi - 5), false);
  }
  // plasma cells climb and leave
  for (let k = S.npl - 1; k >= 0; k--) {
    S.ply[k] -= S.plv[k] * dt; S.plx[k] += S.plvx[k] * dt; S.pla[k] += dt;
    if (S.pla[k] >= 1.2) { const l = --S.npl; S.plx[k] = S.plx[l]; S.ply[k] = S.ply[l]; S.plv[k] = S.plv[l]; S.plvx[k] = S.plvx[l]; S.plh[k] = S.plh[l]; S.pla[k] = S.pla[l]; }
  }
  for (let k = S.nfl - 1; k >= 0; k--) {
    S.flt[k] += dt;
    if (S.flt[k] >= 0.5) { const l = --S.nfl; S.flx[k] = S.flx[l]; S.fly[k] = S.fly[l]; S.flt[k] = S.flt[l]; S.flh[k] = S.flh[l]; S.flr[k] = S.flr[l]; }
  }
}

// ---- the knobs set the parameters
function params_(S, K) {
  const u3 = (cl(K[2], -1, 1) + 1) / 2, u4 = (cl(K[3], -1, 1) + 1) / 2;
  S.scar = pow(cl(K[1], 0, 4) / 4, 1.5);
  const sc = S.scar;
  S.sg = u3 < 0.01 ? 0 : 0.6 * pow(u3, 1.1);
  S.sh = u3 < 0.01 ? 0 : 0.12 * u3 * u3;
  S.drift = 2.3 * pow(u4, 1.5);
  S.lam = u4 < 0.01 ? 0 : pow(u4, 2) / 25;
  S.aex = 0.55 + 0.75 * sc;
  S.rho = 0.30 * (1 - 0.6 * sc);
  S.gam = 1.4 + 2.2 * sc;
  S.theta = 0.04 + 0.16 * sc;
  S.c0 = 0.12 + 1.1 * pow(1 - sc, 1.5);
  S.tauL = 13 - 2.5 * sc;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  params_(S, S.k);
  if (S.first) {
    S.first = false;
    edge(S, 0);
    epitope(S);
    // founders: 7 lineages of 7 cells spread over both zones
    for (let l = 0; l < 7; l++) {
      const g1 = NC1 + NAIVE * gauss(), g2 = NC2 + NAIVE * gauss(), hue = HUE0 + (HUE1 - HUE0) * (l + rnd(0.15, 0.85)) / 7, lin = S.nextLin++;
      for (let c = 0; c < 7; c++) {
        const lz = Math.random() < 0.5, y = lz ? rnd(8, 44) : rnd(66, 122);
        const i = addCell(S, rnd(4, 60), y, g1 + 0.1 * gauss(), g2 + 0.1 * gauss(), hue, lz ? 1 : 0, 0, 0.3, lin);
        if (i >= 0) { S.age[i] = 1; S.tl[i] = rnd(3, S.tauL); if (S.a[i] > S.bestNaive) S.bestNaive = S.a[i]; }
      }
    }
    for (let n = 0; n < S.pre / DT; n++) step(S, DT);
    S.t = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { step(S, DT); S.acc -= DT; }
}

// ---- drawing helpers (module level so a frame allocates nothing)
let _buf = null;
const _cx = new Float32Array(W), _cy = new Float32Array(H), _ry = new Float32Array(H);
// two Gaussian glows on one centre: amplitudes a1 and a2, widths 2 sigma^2 = w1 and w2
function spot(px, py, rr, a1, w1, a2, w2, r, g, b) {
  const x0 = max(0, floor(px - rr)), x1 = min(W - 1, floor(px + rr)), y0 = max(0, floor(py - rr)), y1 = min(H - 1, floor(py + rr));
  const i1 = 1 / w1, i2 = a2 > 0 ? 1 / w2 : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - px, dy = y + 0.5 - py, r2 = dx * dx + dy * dy;
    const v = a1 * exp(-r2 * i1) + (a2 > 0 ? a2 * exp(-r2 * i2) : 0), o = (y * W + x) * 3;
    _buf[o] += v * r; _buf[o + 1] += v * g; _buf[o + 2] += v * b;
  }
}
// a soft ridge along a segment, wd the Gaussian sigma
function ridge(ax, ay, bx, by, wd, amp, r, g, b) {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy + 1e-6, rr = wd * 3;
  const x0 = max(0, floor(min(ax, bx) - rr)), x1 = min(W - 1, floor(max(ax, bx) + rr)), y0 = max(0, floor(min(ay, by) - rr)), y1 = min(H - 1, floor(max(ay, by) + rr));
  const iw = 1 / (2 * wd * wd);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - ax, py = y + 0.5 - ay;
    const s = cl((px * dx + py * dy) / len2, 0, 1), ex = px - s * dx, ey = py - s * dy, e2 = ex * ex + ey * ey;
    if (e2 > rr * rr) continue;
    const v = amp * exp(-e2 * iw), o = (y * W + x) * 3;
    _buf[o] += v * r; _buf[o + 1] += v * g; _buf[o + 2] += v * b;
  }
}

// a gold comet: head at (x, y), the tail running (tx, ty), a unit vector, for len LED and fading along it; 2 LED wide at half height
function comet(x, y, tx, ty, len, amp) {
  const ex = x + tx * len, ey = y + ty * len, rr = 3.5;
  const x0 = max(0, floor(min(x, ex) - rr)), x1 = min(W - 1, floor(max(x, ex) + rr)), y0 = max(0, floor(min(y, ey) - rr)), y1 = min(H - 1, floor(max(y, ey) + rr));
  const iw = 1 / (2 * 0.85 * 0.85);
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const px = xx + 0.5 - x, py = yy + 0.5 - y, s = cl(px * tx + py * ty, 0, len), qx = px - s * tx, qy = py - s * ty, e2 = qx * qx + qy * qy;
    if (e2 > rr * rr) continue;
    const v = amp * pow(1 - s / len, 1.4) * exp(-e2 * iw), o = (yy * W + xx) * 3;
    _buf[o] += v; _buf[o + 1] += v * 0.76; _buf[o + 2] += v * 0.22;
  }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, buf = S.buf, K = S.k, yb = S.yb;
  _buf = buf;
  const hz = S.haze, hz2 = S.hz2;

  // the haze: every cell's colour on a coarse grid, blurred
  hz.fill(0);
  for (let i = 0; i < S.n; i++) {
    const v = 0.25 + 0.75 * pow(S.a[i], 0.7);
    hsv(S.hue[i], 0.75, v);
    const gx = S.x[i] / 4 - 0.5, gy = S.y[i] / 4 - 0.5, x0 = floor(gx), y0 = floor(gy), fx = gx - x0, fy = gy - y0;
    for (let q = 0; q < 4; q++) {
      const xx = x0 + (q & 1), yy = y0 + (q >> 1);
      if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
      const w = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy), o = (yy * GW + xx) * 3;
      hz[o] += _c[0] * w; hz[o + 1] += _c[1] * w; hz[o + 2] += _c[2] * w;
    }
  }
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    for (let c = 0; c < 3; c++) {
      let s = 0, ws = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const xx = x + ox, yy = y + oy; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
        const w = (ox ? 1 : 2) * (oy ? 1 : 2); s += hz[(yy * GW + xx) * 3 + c] * w; ws += w;
      }
      hz2[(y * GW + x) * 3 + c] = s / ws;
    }
  }

  // the ground, the swell and the haze
  const sw = 0.06 * (0.5 + 0.5 * sin(t / 17.3)) + 0.82;
  for (let x = 0; x < W; x++) _cx[x] = 0.18 * sin(x * 0.09 + t / 23 + 1.0);
  for (let y = 0; y < H; y++) { _cy[y] = sin(y * 0.055 - t / 29); _ry[y] = 1 + 0.6 * sm(100, 128, y + 0.5) + 0.7 * (1 - sm(0, 24, y + 0.5)); }
  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) / 4 - 0.5, y0 = cl(floor(gy), 0, GH - 2), fy = cl(gy - y0, 0, 1), cyy = _cy[y], ryy = _ry[y];
    for (let x = 0; x < W; x++) {
      const u = sm(-7, 7, y + 0.5 - yb[x]);
      const gx = (x + 0.5) / 4 - 0.5, x0 = cl(floor(gx), 0, GW - 2), fx = cl(gx - x0, 0, 1);
      const m = (sw + _cx[x] * cyy) * ryy;
      const o = (y * W + x) * 3;
      const a00 = (y0 * GW + x0) * 3, a10 = a00 + 3, a01 = a00 + GW * 3, a11 = a01 + 3;
      const w00 = (1 - fy) * (1 - fx), w10 = (1 - fy) * fx, w01 = fy * (1 - fx), w11 = fy * fx;
      for (let c = 0; c < 3; c++) {
        const h = w00 * hz2[a00 + c] + w10 * hz2[a10 + c] + w01 * hz2[a01 + c] + w11 * hz2[a11 + c];
        buf[o + c] = (TEAL[c] + (PLUM[c] - TEAL[c]) * u) * m + 0.22 * h;
      }
    }
  }

  // the antigen web: faint ridges, then the nodes
  const vf = S.vflash;
  for (let j = 0; j < NSITE; j++) {
    for (let q = 0; q < 2; q++) {
      const k = S.snb[j * 2 + q];
      if (k > j || (k >= 0 && S.snb[k * 2] !== j && S.snb[k * 2 + 1] !== j)) ridge(S.sx[j], S.sy[j], S.sx[k], S.sy[k], 1.3, 0.07 + 0.05 * vf, 0.5, 0.95, 0.9);
    }
  }
  for (let j = 0; j < NSITE; j++) {
    const lv = 0.45 + 0.55 * S.sA[j], amp = (0.17 * lv + 0.35 * vf);
    spot(S.sx[j], S.sy[j], 11, amp, 2 * 1.8 * 1.8, amp * 0.3, 2 * 4.5 * 4.5, 0.52, 0.92, 0.9);
  }

  // the cells
  for (let i = 0; i < S.n; i++) {
    const R = (S.st[i] === 0 ? 2.1 : 1.8) * S.rad[i], reach = R + 5, px = S.x[i], py = S.y[i];
    const al = sm(0, 0.7, S.age[i]);
    const v = ((0.2 + 0.7 * pow(S.a[i], 0.7)) * (0.94 + 0.06 * sin(t * 2.1 + i)) + 0.45 * S.bf[i]) * al;
    hsv(S.hue[i], 0.68 - 0.3 * S.bf[i], min(1, v));
    const cr = _c[0], cg = _c[1], cb = _c[2];
    const x0 = max(0, floor(px - reach)), x1 = min(W - 1, floor(px + reach)), y0 = max(0, floor(py - reach)), y1 = min(H - 1, floor(py + reach));
    const hs = 2 * (1.15 * R) * (1.15 * R);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - px, dy = y + 0.5 - py, r2 = dx * dx + dy * dy;
      if (r2 > reach * reach) continue;
      const d = sqrt(r2), core = sm(0, 1, (R + 0.9 - d) / 1.8), k = 0.95 * core + 0.16 * exp(-r2 / hs), o = (y * W + x) * 3;
      buf[o] += k * cr; buf[o + 1] += k * cg; buf[o + 2] += k * cb;
    }
  }

  // dying cells
  for (let k = 0; k < S.nfl; k++) {
    const u = S.flt[k] / 0.5, amp = 0.7 * (1 - u) * (1 - u);
    hsv(S.flh[k], 0.25, 1);
    spot(S.flx[k], S.fly[k], 8, amp, 2 * (2.2 + 2.2 * u) * (2.2 + 2.2 * u), 0, 1, _c[0], _c[1], _c[2]);
  }

  // T-helper sparks
  for (let q = 0; q < NSPK; q++) {
    const fl = 0.8 + 0.2 * sin(t * 7 + S.pph[q] * 3), fd = S.pfeed[q];
    if (fd > 0.02) ridge(S.px[q], S.py[q], S.pbx[q], S.pby[q], 1.1, 0.5 * fd * fl, 0.8, 1.0, 1.0);
    spot(S.px[q], S.py[q], 9, 0.75 * fl, 2 * 1.0 * 1.0, 0.2 * fl, 2 * 3.2 * 3.2, 0.8, 0.98, 1.0);
  }

  // plasma cells: short gold comets that fade over 1.2 s
  for (let k = 0; k < S.npl; k++) {
    const x = S.plx[k], y = S.ply[k], u = S.pla[k] / 1.2, al = pow(1 - u, 1.2) * sm(0, 0.08, u);
    const vl = sqrt(S.plvx[k] * S.plvx[k] + S.plv[k] * S.plv[k]);
    comet(x, y, -S.plvx[k] / vl, S.plv[k] / vl, 12, 1.0 * al);
    spot(x, y, 7, 0.7 * al, 2 * 1.2 * 1.2, 0.14 * al, 2 * 3 * 3, 1.0, 0.8, 0.33);
  }

  // out: the hue turn about the grey axis, a soft shoulder, whole numbers
  const ang = K[0] * TAU, c0 = cos(ang), s0 = sin(ang), kk = (1 - c0) / 3, hh = s0 / sqrt(3);
  const m00 = c0 + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let p = 0; p < W * H; p++) {
    const o = p * 3, r0 = buf[o], g0 = buf[o + 1], b0 = buf[o + 2];
    let r = m00 * r0 + m01 * g0 + m02 * b0, g = m10 * r0 + m00 * g0 + m12 * b0, b = m20 * r0 + m21 * g0 + m00 * b0;
    if (r < 0) r = 0; if (g < 0) g = 0; if (b < 0) b = 0;
    const m = max(r, g, b);
    if (m > 0.6) { const f = (0.6 + 0.4 * (1 - exp(-(m - 0.6) / 0.4))) / m; r *= f; g *= f; b *= f; }
    const x = p % W, y = (p / W) | 0;
    display.setPixel(x, y, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
  }
}
