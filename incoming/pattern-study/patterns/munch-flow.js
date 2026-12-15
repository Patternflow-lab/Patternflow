// ===== Patternflow pattern =====
// Title:   Munch Flow
// Family:  munchflow
// Idea:    A network of about a hundred sieve tubes (fifteen leaf tips on top, a trunk of three braided strands, twelve root tips and four fruit stalks below) loads sugar at the leaves, which brighten and shade as clouds pass, and unloads it at root and fruit tips whose appetite comes and goes, so osmosis lifts the turgor at the sources and drops it at the sinks and the pressure difference drives bright sap packets down the tubes from amber, sugar-rich leaves to dilute jade sinks, until a tube is wounded and plugs, its sieve plates flaring, and the flow detours round it through the loops before it recovers.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Ernst Münch's pressure-flow hypothesis of phloem transport (Die Stoffbewegungen in der Pflanze, 1930, from memory): sugar loaded into the sieve tubes at a source draws water in by osmosis and raises the turgor there, sugar unloaded at a sink lets water leave, and the pressure difference drives a bulk flow of sap, sugar and all, through the sieve plates; the phloem as a network of osmotic pumps joined by resistive tubes is Thompson and Holbrook's model (2003, from memory). The tree, every constant, the light, the appetites and the plugging rules are my own, and no number here comes from a measured plant
// Round:   317
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Light=0.6..3, Sinks=-1..1, Wounds=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the grey axis with the brightness kept. At 0 the sap runs pale jade, lime, gold, amber, the sinks are rose and russet, the ground forest green; at 0.25 the sap is lilac on olive, at 0.5 blue on wine, at 0.75 green on indigo.
// Knob 2: Light. 0.6 to 3, opening at 2. How hard the leaves load sugar, 0.3 times the opening rate at 0.6 and 1.5 times at 3. Low, the leaves stay jade, the tubes slim and the tissue dim (0.26 of the sugar ceiling in the tubes); high, the canopy saturates to amber (0.49 in the tubes, 0.77 in the leaves), the pressure climbs and the tubes swell.
// Knob 3: Sinks. -1 to 1, opening at 0. How hungry the sinks are: root tips unload e^(1.1 K3) times as fast and fruits e^(2.2 K3), 0.33 and 0.11 at -1, 3 and 9 at 1. Low, the root tips fill (0.46 of the sugar ceiling) and go gold, the fruit tips fade, the turgor rises over the whole tree and the sap slows to 1.8 LEDs a second; high, the side branches glow rose, a fruit somewhere ripens about every 16 s (none in 300 s at -1, six at 0, twenty-three at 1), the roots drain to 0.07 and the sap runs at 3.4.
// Knob 4: Wounds. 0 to 1, opening at 0.06. The plugging rate and the resistance of the sieve plates together. At 0.06 a tube is wounded about every 20 s, seals in about 3 s, holds 9 to 28 s and recovers over about 12, two plugged at most; at 1 about one every 1.5 s, up to twelve plugged at once, and plates 3 times as resistant as at 0, which spreads the pressure from tip to tip.
//
// The model. Every node is an osmotic pump: sugar mass s in a volume V is a concentration c, its osmotic pressure is pi = c, and water enters from the xylem at Lp (pi - P) or, at a sink, leaves. A tube of length L carries Q = k (Pi - Pj), k = open * cal / (RT L + RP pf n), with n sieve plates (one every 5 LEDs), pf the plate resistance (0.6 to 1.8, from Wounds) and cal = tips^0.65, the tips it serves, so a trunk strand is wide and a leaf stalk thin. Each step solves C dP/dt = Lp (pi - P) - sum k (P - Pj) implicitly, C = 0.05 V, by a dense Cholesky of the 100 by 100 matrix (0.2 ms). The sugar then moves upwind with the flow, its mass kept. Leaf tips load RL * light * Light * (1 - c); root and fruit tips unload RU * demand * c / (c + 0.25); every node gives 0.025 c a second to the stem tissue, so the sap thins on its way down. Sap speed is Q / cal in LEDs a second, 2.5 on average at the opening. That crosses the plant in tens of seconds, a real phloem in hours.
//
// The tree. Three strands at x = 17, 32 and 47 run from y = 44 to 88, braided by diagonals, so each strand has a lens-shaped loop beside it. The fifteen leaf tips are split into three crowns by x and each crown is merged from its nearest pairs, a new node sitting between its children and a little nearer the trunk; the twelve root tips are merged upwards the same way, and four fruit stalks leave the outer strands. Crowded nodes are pushed apart, and up to fourteen cross links join nodes 7 to 16 LEDs apart that are not already close in the tree and cross nothing. The tips jitter, so no run draws the same tree: 93 to 102 nodes and 100 to 114 tubes in 60 test seeds.
//
// What moves it. Each leaf has two slow rhythms (41 to 114 s and 17 to 43 s) and two clouds drift over the crowns (periods 139 and 87 s, 103 and 61 s). Each sink switches its appetite on for 14 to 64 s and to a tenth for 8 to 38 s, at a strength of 0.7 to 1.5 each time; a fruit also fills as it unloads, ripens, rests 10 to 30 s and starts again empty. A plug is a tube whose conductance falls to 1.5 percent, holds and climbs back; plugs favour busy tubes and tubes with a way round, a leaf stalk or a root tip being hit one time in four. The first update runs 80 s of this at the opening knobs.
//
// What is drawn. Tubes are 2 to 3.5 LEDs wide, a little wider with the turgor at their ends, coloured pale jade, lime, gold, amber by the sugar. Cream sap packets 7.3 LEDs apart slide along each tube at its flow speed, brighter the more sugar they carry; sieve plates are fainter darker beads, deeper the more resistant they are, and a plugged tube greys over and its plates flare rose-white. A leaf tip swells and turns lemon with the light on it, a root tip goes russet and a fruit tip rose as they unload. A jittered hexagonal mesh of cells behind it all brightens and dims with the turgor around it.

const W = 64, H = 128, NP = W * H;
const { floor, ceil, abs, exp, sin, cos, sqrt, pow, hypot, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const u = cl((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const CAP = 196;

// ---- model constants -----------------------------------------------------------------
const RT = 0.0004, RP = 0.0012;      // tube and sieve plate resistance
const RL = 1.5, RU = 0.22, KU = 0.25; // loading rate, unloading rate, half-saturation of unloading
const GMIN = 0.015;                  // a plugged tube keeps this share of its conductance
const SP = 7.3;                      // LEDs between sap packets

// ---- palette (pre-desaturated for the panel) -------------------------------------------
const JADE = [98, 150, 134], LIME = [116, 146, 98], GOLD = [148, 122, 64], AMBER = [152, 100, 48];
const ROSE = [176, 98, 106], RUSSET = [164, 88, 54], LEMON = [170, 164, 98], CREAM = [232, 224, 172];
const FLARE = [236, 146, 124];
const T_IN = [21, 40, 35], T_WALL = [38, 70, 60];

function ramp(c, o, k) {
  const u = cl(c / 0.8, 0, 1);
  let a, b, t;
  if (u < 0.45) { a = JADE; b = LIME; t = u / 0.45; }
  else if (u < 0.75) { a = LIME; b = GOLD; t = (u - 0.45) / 0.3; }
  else { a = GOLD; b = AMBER; t = (u - 0.75) / 0.25; }
  o[k] = a[0] + (b[0] - a[0]) * t; o[k + 1] = a[1] + (b[1] - a[1]) * t; o[k + 2] = a[2] + (b[2] - a[2]) * t;
}

// ---- hue turned about the grey axis -------------------------------------------------------
const hm = new Float64Array(9);
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  hm[0] = a + 0.956 * ri0 + 0.621 * rq0; hm[1] = b + 0.956 * ri1 + 0.621 * rq1; hm[2] = d + 0.956 * ri2 + 0.621 * rq2;
  hm[3] = a - 0.272 * ri0 - 0.647 * rq0; hm[4] = b - 0.272 * ri1 - 0.647 * rq1; hm[5] = d - 0.272 * ri2 - 0.647 * rq2;
  hm[6] = a - 1.106 * ri0 + 1.703 * rq0; hm[7] = b - 1.106 * ri1 + 1.703 * rq1; hm[8] = d - 1.106 * ri2 + 1.703 * rq2;
}

// ---- geometry helpers ------------------------------------------------------------------------
function pSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hypot(px - ax - t * vx, py - ay - t * vy);
}
function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = o(ax, ay, bx, by, cx, cy), d2 = o(ax, ay, bx, by, dx, dy);
  const d3 = o(cx, cy, dx, dy, ax, ay), d4 = o(cx, cy, dx, dy, bx, by);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pSeg(ax, ay, cx, cy, dx, dy), pSeg(bx, by, cx, cy, dx, dy), pSeg(cx, cy, ax, ay, bx, by), pSeg(dx, dy, ax, ay, bx, by));
}

// ---- the tree ----------------------------------------------------------------------------------
// Three braided strands make the trunk. Fifteen leaf tips at the top are merged by their nearest
// neighbours into three crowns that join the strands' upper ends, twelve root tips at the bottom
// into three root systems that join their lower ends, and four fruit stalks leave the strands
// sideways. Cross links in the crowns and the roots close loops, so a plugged tube has a way round.
function buildTree() {
  const X = [], Y = [], KIND = [], NT = [], ANCH = [];
  const EA = [], EB = [], EN = [];
  const R = Math.random;
  const jit = (a) => (R() * 2 - 1) * a;
  const node = (x, y, kind, n, anch) => { X.push(x); Y.push(y); KIND.push(kind); NT.push(n || 1); ANCH.push(anch ? 1 : 0); return X.length - 1; };
  const edge = (a, b, n) => {
    const len = hypot(X[a] - X[b], Y[a] - Y[b]);
    const m = Math.max(1, ceil(len / 11));
    let prev = a;
    for (let k = 1; k < m; k++) {
      const t = k / m;
      const q = node(mix(X[a], X[b], t) + jit(0.7), mix(Y[a], Y[b], t) + jit(0.7), 0, n, 0);
      EA.push(prev); EB.push(q); EN.push(n); prev = q;
    }
    EA.push(prev); EB.push(b); EN.push(n);
  };

  const TX = [17, 32, 47], TY = [44, 55, 66, 77, 88];
  const T = [[], [], []];
  for (let s = 0; s < 3; s++) for (let l = 0; l < 5; l++) T[s][l] = node(TX[s] + jit(0.6), TY[l] + jit(0.8), 0, 5.5, 1);
  for (let s = 0; s < 3; s++) for (let l = 0; l < 4; l++) edge(T[s][l], T[s][l + 1], 5.5);
  for (let l = 0; l < 4; l++) {
    if (l % 2 === 0) { edge(T[0][l], T[1][l + 1], 3); edge(T[1][l], T[2][l + 1], 3); }
    else { edge(T[1][l], T[0][l + 1], 3); edge(T[2][l], T[1][l + 1], 3); }
  }

  const grow = (tips, dir, lim) => {
    let cur = tips.slice();
    while (cur.length > 1) {
      let bi = 0, bj = 1, bd = 1e9;
      for (let i = 0; i < cur.length; i++) for (let j = i + 1; j < cur.length; j++) {
        const d = hypot(X[cur[i]] - X[cur[j]], Y[cur[i]] - Y[cur[j]]) * (0.85 + 0.3 * R());
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
      const a = cur[bi], b = cur[bj], na = NT[a], nb = NT[b], n = na + nb;
      const d = hypot(X[a] - X[b], Y[a] - Y[b]);
      const x = (X[a] * na + X[b] * nb) / n;
      const y = cl((Y[a] * na + Y[b] * nb) / n + dir * (2.4 + 0.3 * d), lim[0], lim[1]);
      const q = node(x, y, 0, n, 0);
      edge(a, q, na); edge(b, q, nb);
      cur.splice(bj, 1); cur[bi] = q;
    }
    return cur[0];
  };
  const byX = (a, b) => X[a] - X[b];

  const leafAt = [[6, 5], [18, 4], [30, 6], [42, 4], [54, 5], [12, 15], [24, 14], [36, 16], [48, 14], [59, 16],
    [4, 27], [16, 30], [33, 27], [47, 30], [59, 29]];
  const leaves = leafAt.map(([x, y]) => node(x + jit(1.6), y + jit(1.6), 1, 1, 0)).sort(byX);
  for (let s = 0; s < 3; s++) edge(grow(leaves.slice(s * 5, s * 5 + 5), 1, [10, 36]), T[s][0], 5.5);

  const rootAt = [[5, 122], [14, 123], [23, 121], [32, 124], [41, 121], [50, 123], [59, 122], [4, 101], [60, 99], [13, 110], [51, 111], [32, 108]];
  const roots = rootAt.map(([x, y]) => node(x + jit(1.6), y + jit(1.6), 2, 1, 0)).sort(byX);
  for (let s = 0; s < 3; s++) edge(grow(roots.slice(s * 4, s * 4 + 4), -1, [96, 118]), T[s][4], 4);

  const fruitAt = [[T[0][1], 5, 58], [T[2][2], 59, 70], [T[0][3], 5, 83], [T[2][0], 59, 50]];
  for (const [from, fx, fy] of fruitAt) edge(from, node(fx + jit(1), fy + jit(1.5), 3, 2.5, 0), 2.5);

  let N = X.length;
  const adjOf = () => {
    const adj = Array.from({ length: N }, () => []);
    for (let e = 0; e < EA.length; e++) { adj[EA[e]].push(EB[e]); adj[EB[e]].push(EA[e]); }
    return adj;
  };

  // push crowded things apart, so tubes do not run into one another
  for (let it = 0; it < 40; it++) {
    const adj = adjOf();
    const dx = new Float64Array(N), dy = new Float64Array(N);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const near = adj[i].includes(j);
      const lim = near ? 5.0 : 6.4;
      const ex = X[j] - X[i], ey = Y[j] - Y[i], d = hypot(ex, ey) || 0.01;
      if (d < lim) {
        const f = (lim - d) * 0.25 / d;
        dx[i] -= ex * f; dy[i] -= ey * f; dx[j] += ex * f; dy[j] += ey * f;
      }
    }
    for (let i = 0; i < N; i++) for (let e = 0; e < EA.length; e++) {
      const a = EA[e], b = EB[e];
      if (a === i || b === i) continue;
      const d = pSeg(X[i], Y[i], X[a], Y[a], X[b], Y[b]);
      if (d < 4.4) {
        // away from the nearest point on the tube
        const vx = X[b] - X[a], vy = Y[b] - Y[a], l2 = vx * vx + vy * vy;
        const t = cl(((X[i] - X[a]) * vx + (Y[i] - Y[a]) * vy) / l2, 0, 1);
        const ex = X[i] - (X[a] + t * vx), ey = Y[i] - (Y[a] + t * vy), dd = hypot(ex, ey) || 0.01;
        const f = (4.4 - d) * 0.25 / dd;
        dx[i] += ex * f; dy[i] += ey * f;
      }
    }
    for (let i = 0; i < N; i++) {
      if (ANCH[i]) continue;
      X[i] = cl(X[i] + dx[i], 3.2, 60.8); Y[i] = cl(Y[i] + dy[i], 3.2, 124.8);
    }
  }

  // cross links
  const addLoops = (count, y0, y1) => {
    let made = 0;
    const cand = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      if (KIND[i] || KIND[j]) continue;
      if (Y[i] < y0 || Y[i] > y1 || Y[j] < y0 || Y[j] > y1) continue;
      const d = hypot(X[i] - X[j], Y[i] - Y[j]);
      if (d < 7 || d > 16) continue;
      cand.push([d + 5 * R(), i, j]);
    }
    cand.sort((p, q) => p[0] - q[0]);
    for (const [, i, j] of cand) {
      if (made >= count) break;
      const adj = adjOf();
      if (adj[i].length > 3 || adj[j].length > 3) continue;
      let seen = new Set([i]), fr = [i];
      for (let h = 0; h < 3; h++) { const nx = []; for (const u of fr) for (const w of adj[u]) if (!seen.has(w)) { seen.add(w); nx.push(w); } fr = nx; }
      if (seen.has(j)) continue;
      let ok = true;
      for (let k = 0; k < N && ok; k++) if (k !== i && k !== j && pSeg(X[k], Y[k], X[i], Y[i], X[j], Y[j]) < 4.2) ok = false;
      for (let e = 0; e < EA.length && ok; e++) {
        const a = EA[e], b = EB[e];
        if (a === i || a === j || b === i || b === j) continue;
        if (segSeg(X[i], Y[i], X[j], Y[j], X[a], Y[a], X[b], Y[b]) < 3.8) ok = false;
      }
      if (!ok) continue;
      EA.push(i); EB.push(j); EN.push(1.6);
      made++;
    }
  };
  addLoops(7, 8, 44);
  addLoops(7, 90, 124);
  return { N, X, Y, KIND, NT, EA, EB, EN };
}

// ---- the state ------------------------------------------------------------------------------------
function initState() {
  const tr = buildTree();
  const N = tr.N, E = tr.EA.length;
  const S = { N, E, t: 0, k: [0, 2, 0, 0.06], hue: -9 };
  S.X = Float64Array.from(tr.X); S.Y = Float64Array.from(tr.Y);
  S.kind = Uint8Array.from(tr.KIND);
  S.EA = Int32Array.from(tr.EA); S.EB = Int32Array.from(tr.EB);
  S.EL = new Float64Array(E); S.ECAL = new Float64Array(E); S.ENP = new Int32Array(E); S.EW = new Float64Array(E);
  const deg = new Int32Array(N);
  for (let e = 0; e < E; e++) {
    const a = S.EA[e], b = S.EB[e];
    S.EL[e] = hypot(S.X[a] - S.X[b], S.Y[a] - S.Y[b]);
    S.ECAL[e] = pow(tr.EN[e], 0.65);
    S.ENP[e] = Math.max(1, Math.round(S.EL[e] / 5));
    S.EW[e] = 1.7 + 0.55 * sqrt(S.ECAL[e]);
    deg[a]++; deg[b]++;
  }
  // bridges: tubes whose loss cuts the tree in two
  S.bridge = new Uint8Array(E);
  {
    const adj = Array.from({ length: N }, () => []);
    for (let e = 0; e < E; e++) { adj[S.EA[e]].push([S.EB[e], e]); adj[S.EB[e]].push([S.EA[e], e]); }
    for (let e = 0; e < E; e++) {
      const seen = new Uint8Array(N); const st = [0]; seen[0] = 1; let cnt = 1;
      while (st.length) { const u = st.pop(); for (const [w, f] of adj[u]) if (f !== e && !seen[w]) { seen[w] = 1; cnt++; st.push(w); } }
      S.bridge[e] = cnt < N ? 1 : 0;
    }
  }
  S.V = new Float64Array(N); S.LP = new Float64Array(N); S.WB = new Float64Array(N);
  for (let e = 0; e < E; e++) {
    const v = 0.5 * S.EL[e] * S.ECAL[e];
    S.V[S.EA[e]] += v; S.V[S.EB[e]] += v;
    S.WB[S.EA[e]] = Math.max(S.WB[S.EA[e]], S.EW[e]); S.WB[S.EB[e]] = Math.max(S.WB[S.EB[e]], S.EW[e]);
  }
  S.leaves = []; S.sinks = [];
  for (let i = 0; i < N; i++) {
    const kd = S.kind[i];
    S.V[i] += kd === 1 ? 6 : kd === 2 ? 4 : kd === 3 ? 8 : 0.7;
    S.LP[i] = kd === 0 ? 0.12 * S.V[i] : 20;
    if (kd === 1) S.leaves.push(i);
    if (kd >= 2) S.sinks.push(i);
  }
  S.c = new Float64Array(N); S.s = new Float64Array(N); S.P = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    S.c[i] = S.kind[i] === 1 ? 0.55 : S.kind[i] >= 2 ? 0.15 : 0.35;
    S.s[i] = S.c[i] * S.V[i];
  }
  S.Q = new Float64Array(E); S.kk = new Float64Array(E); S.g = new Float64Array(E).fill(1);
  S.vs = new Float64Array(E); S.phi = new Float64Array(E);
  S.pst = new Uint8Array(E); S.ptm = new Float64Array(E); S.page = new Float64Array(E).fill(99);
  S.pv = new Float64Array(E); S.pAcc = 0;
  // light
  S.lTa = new Float64Array(N); S.lPa = new Float64Array(N); S.lTb = new Float64Array(N); S.lPb = new Float64Array(N);
  S.light = new Float64Array(N).fill(0.6);
  for (let i = 0; i < N; i++) {
    S.lTa[i] = 41 + 73 * Math.random(); S.lPa[i] = TAU * Math.random();
    S.lTb[i] = 17 + 26 * Math.random(); S.lPb[i] = TAU * Math.random();
  }
  S.cp = [TAU * Math.random(), TAU * Math.random(), TAU * Math.random(), TAU * Math.random()];
  // sinks
  S.app = new Float64Array(N).fill(0.6); S.on = new Uint8Array(N); S.tmr = new Float64Array(N); S.str = new Float64Array(N).fill(1);
  S.fill = new Float64Array(N); S.ripe = new Uint8Array(N); S.act = new Float64Array(N);
  for (const i of S.sinks) {
    S.on[i] = Math.random() < 0.7 ? 1 : 0; S.tmr[i] = 5 + 40 * Math.random(); S.str[i] = 0.7 + 0.8 * Math.random();
    S.app[i] = S.on[i] ? S.str[i] : 0.1;
    if (S.kind[i] === 3) S.fill[i] = 0.7 * Math.random();
  }
  S.outq = new Float64Array(N);
  // solver and drawing scratch
  S.A = new Float64Array(N * N); S.rhs = new Float64Array(N);
  S.buf = new Float32Array(NP * 3);
  S.nc = new Float32Array(N * 3); S.wn = new Float32Array(N); S.cn = new Float32Array(N);
  initTissue(S);
  // weights that carry node values onto the 9 x 17 grid, 8 LEDs a node
  S.GW = new Float32Array(9 * 17 * N); S.pf = new Float32Array(9 * 17); S.cf = new Float32Array(9 * 17);
  for (let gy = 0; gy < 17; gy++) for (let gx = 0; gx < 9; gx++) {
    let sum = 0;
    const o = (gy * 9 + gx) * N;
    for (let i = 0; i < N; i++) {
      const d2 = (S.X[i] - gx * 8) ** 2 + (S.Y[i] - gy * 8) ** 2;
      const w = 1 / ((1 + d2 / 150) ** 2);
      S.GW[o + i] = w; sum += w;
    }
    for (let i = 0; i < N; i++) S.GW[o + i] /= sum;
  }
  // and the local glow of loading and unloading, unnormalised, 6 LEDs wide
  S.GL = new Float32Array(153 * S.leaves.length); S.GS = new Float32Array(153 * S.sinks.length);
  S.lg = new Float32Array(153); S.sg = new Float32Array(153);
  for (let g = 0; g < 153; g++) {
    const gx = (g % 9) * 8, gy = floor(g / 9) * 8;
    S.leaves.forEach((i, k) => { S.GL[g * S.leaves.length + k] = exp(-((S.X[i] - gx) ** 2 + (S.Y[i] - gy) ** 2) / 72); });
    S.sinks.forEach((i, k) => { S.GS[g * S.sinks.length + k] = exp(-((S.X[i] - gx) ** 2 + (S.Y[i] - gy) ** 2) / 72); });
  }
  return S;
}

// a soft mesh of cells, a jittered hexagonal lattice 7 LEDs across
function initTissue(S) {
  const SX = 7.0, SY = 6.1, NQ = 14, NR = 26;
  const cx = new Float64Array(NQ * NR), cy = new Float64Array(NQ * NR), ct = new Float64Array(NQ * NR);
  for (let r = 0; r < NR; r++) for (let q = 0; q < NQ; q++) {
    const i = r * NQ + q;
    cx[i] = (q - 2) * SX + ((r & 1) ? SX / 2 : 0) + (Math.random() * 2 - 1) * 0.9;
    cy[i] = (r - 2) * SY + (Math.random() * 2 - 1) * 0.9;
    ct[i] = 0.86 + 0.28 * Math.random();
  }
  S.wall = new Float32Array(NP); S.tone = new Float32Array(NP);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5;
    const r0 = floor(py / SY) + 2, q0 = floor(px / SX) + 2;
    let d1 = 1e9, d2 = 1e9, id = 0;
    for (let r = Math.max(0, r0 - 2); r <= Math.min(NR - 1, r0 + 2); r++) for (let q = Math.max(0, q0 - 2); q <= Math.min(NQ - 1, q0 + 2); q++) {
      const i = r * NQ + q;
      const d = hypot(px - cx[i], py - cy[i]);
      if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d;
    }
    const w = cl(1 - (d2 - d1) / 2.2, 0, 1);
    S.wall[y * W + x] = w * w;
    S.tone[y * W + x] = ct[id] * (1 + 0.16 * exp(-d1 * d1 / 5));
  }
}

// ---- one step of the model ------------------------------------------------------------------------------
function stepModel(S, dt) {
  const { N, E, EA, EB, X, Y } = S;
  const K = S.k, t = (S.t += dt);
  const lf = K[1] / 2;                                    // the Light knob, 1 at the opening
  const wRoot = exp(1.1 * K[2]), wFruit = exp(2.2 * K[2]);
  const wnd = K[3];

  // leaves: each on its own two slow rhythms and under two drifting clouds
  const c1x = 32 + 40 * sin(TAU * t / 139 + S.cp[0]), c1y = 16 + 20 * sin(TAU * t / 87 + S.cp[1]);
  const c2x = 32 + 38 * sin(TAU * t / 103 + S.cp[2]), c2y = 22 + 20 * sin(TAU * t / 61 + S.cp[3]);
  for (const i of S.leaves) {
    let l = 0.62 + 0.2 * sin(TAU * t / S.lTa[i] + S.lPa[i]) + 0.12 * sin(TAU * t / S.lTb[i] + S.lPb[i]);
    const d1 = ((X[i] - c1x) / 17) ** 2 + ((Y[i] - c1y) / 13) ** 2;
    const d2 = ((X[i] - c2x) / 11) ** 2 + ((Y[i] - c2y) / 9) ** 2;
    l -= 0.62 * exp(-0.5 * d1) + 0.45 * exp(-0.5 * d2);
    S.light[i] = cl(l, 0.07, 1);
  }

  // sinks: appetite switches on and off, a fruit fills and ripens, a new one starts
  for (const i of S.sinks) {
    S.tmr[i] -= dt;
    const fruit = S.kind[i] === 3;
    if (fruit) {
      if (S.ripe[i]) {
        if (S.tmr[i] <= 0) { S.ripe[i] = 0; S.fill[i] = 0; S.on[i] = 1; S.tmr[i] = 30 + 60 * Math.random(); S.str[i] = 0.8 + 0.7 * Math.random(); }
      } else if (S.fill[i] >= 1) { S.ripe[i] = 1; S.tmr[i] = 10 + 20 * Math.random(); S.nRipe = (S.nRipe || 0) + 1; }
    }
    if (S.tmr[i] <= 0 && !S.ripe[i]) {
      S.on[i] ^= 1;
      S.tmr[i] = S.on[i] ? 14 + 50 * Math.random() : 8 + 30 * Math.random();
      if (S.on[i]) S.str[i] = 0.7 + 0.8 * Math.random();
    }
    let tgt = S.ripe[i] ? 0.04 : S.on[i] ? S.str[i] : 0.1;
    if (fruit && !S.ripe[i]) tgt *= pow(1 - S.fill[i], 1.1) + 0.05;
    S.app[i] += (tgt - S.app[i]) * (1 - exp(-dt / 2.5));
  }

  // plugs: a tube is wounded, seals within a second or two, holds, then recovers
  const rate = 0.028 + 0.62 * pow(wnd, 1.2);
  let np = 0;
  for (let e = 0; e < E; e++) if (S.pst[e]) np++;
  if (Math.random() < 1 - exp(-rate * dt) && np < 2 + floor(10 * wnd)) {
    let best = -1, bs = -1;
    for (let k = 0; k < 4; k++) {
      const e = floor(Math.random() * E);
      if (S.pst[e] || (S.bridge[e] && Math.random() < 0.75)) continue;
      const sc = abs(S.vs[e]) + 0.5 * Math.random();
      if (sc > bs) { bs = sc; best = e; }
    }
    if (best >= 0) { S.pst[best] = 1; S.ptm[best] = (9 + 19 * Math.random()) * (1 - 0.25 * wnd); S.page[best] = 0; }
  }
  for (let e = 0; e < E; e++) {
    const st = S.pst[e];
    if (st === 0) continue;
    S.page[e] += dt;
    if (st === 1) { S.g[e] += (GMIN - S.g[e]) * (1 - exp(-dt / 0.7)); if (S.g[e] < GMIN * 1.3) S.pst[e] = 2; }
    else if (st === 2) { S.ptm[e] -= dt; if (S.ptm[e] <= 0) S.pst[e] = 3; }
    else { S.g[e] += (1 - S.g[e]) * (1 - exp(-dt / 3.5)); if (S.g[e] > 0.97) { S.g[e] = 1; S.pst[e] = 0; } }
  }
  for (let e = 0; e < E; e++) S.pv[e] = 1 - S.g[e];

  // conductances: a tube is cal / (tube + plates), the plates 0.6 to 1.8 times their resistance
  const pf = S.pfac = 0.6 + 1.2 * wnd;
  for (let e = 0; e < E; e++) S.kk[e] = S.g[e] * S.ECAL[e] / (RT * S.EL[e] + RP * pf * S.ENP[e]);

  // pressures: C dP/dt = Lp (pi - P) - sum k (P - Pj), taken implicitly, solved by Cholesky
  const A = S.A, rhs = S.rhs, P = S.P;
  A.fill(0);
  for (let e = 0; e < E; e++) {
    const a = EA[e], b = EB[e], k = S.kk[e];
    A[a * N + a] += k; A[b * N + b] += k; A[a * N + b] -= k; A[b * N + a] -= k;
  }
  for (let i = 0; i < N; i++) {
    const cc = 0.05 * S.V[i] / dt;
    A[i * N + i] += cc + S.LP[i];
    rhs[i] = cc * P[i] + S.LP[i] * S.c[i];
  }
  for (let j = 0; j < N; j++) {
    const rj = j * N;
    let sj = A[rj + j];
    for (let k = 0; k < j; k++) sj -= A[rj + k] * A[rj + k];
    const ljj = sqrt(sj);
    A[rj + j] = ljj;
    for (let i = j + 1; i < N; i++) {
      const ri = i * N;
      let v = A[ri + j];
      for (let k = 0; k < j; k++) v -= A[ri + k] * A[rj + k];
      A[ri + j] = v / ljj;
    }
  }
  for (let i = 0; i < N; i++) {
    let v = rhs[i];
    for (let k = 0; k < i; k++) v -= A[i * N + k] * rhs[k];
    rhs[i] = v / A[i * N + i];
  }
  for (let i = N - 1; i >= 0; i--) {
    let v = rhs[i];
    for (let k = i + 1; k < N; k++) v -= A[k * N + i] * P[k];
    P[i] = v / A[i * N + i];
  }

  // flows and the sugar they carry, upwind
  const out = S.outq;
  out.fill(0);
  for (let e = 0; e < E; e++) {
    const q = S.kk[e] * (P[EA[e]] - P[EB[e]]);
    S.Q[e] = q;
    if (q > 0) out[EA[e]] += q; else out[EB[e]] -= q;
  }
  const s = S.s, V = S.V;
  const dS = S.rhs; dS.fill(0);
  for (let e = 0; e < E; e++) {
    const q = S.Q[e];
    const i = q > 0 ? EA[e] : EB[e], j = q > 0 ? EB[e] : EA[e];
    const lim = out[i] * dt > 0.9 * V[i] ? 0.9 * V[i] / (out[i] * dt) : 1;
    const m = s[i] / V[i] * abs(q) * dt * lim;
    dS[i] -= m; dS[j] += m;
  }
  for (let i = 0; i < N; i++) {
    const kd = S.kind[i];
    let c = S.c[i];
    if (kd === 1) {
      const ld = RL * lf * S.light[i] * (1 - c);
      dS[i] += ld * V[i] * dt; S.act[i] = S.light[i] * lf * (1 - c);
    } else if (kd >= 2) {
      const w = kd === 2 ? wRoot : wFruit;
      const ul = RU * w * S.app[i] * c / (c + KU);
      dS[i] -= ul * V[i] * dt;
      S.act[i] = ul / RU;
      if (kd === 3 && !S.ripe[i]) S.fill[i] += ul * dt * 0.15;
    }
    dS[i] -= 0.025 * c * V[i] * dt;                       // the stem tissue takes a little all along
    let ns = s[i] + dS[i];
    if (ns < 0) ns = 0;
    if (ns > 1.05 * V[i]) ns = 1.05 * V[i];
    s[i] = ns; S.c[i] = ns / V[i];
  }
  // sap speed for the drawing, smoothed
  const sa = 1 - exp(-dt / 0.3);
  for (let e = 0; e < E; e++) S.vs[e] += (S.Q[e] / S.ECAL[e] - S.vs[e]) * sa;
}

export function setup(params) {
  params.S = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const first = !params.S;
  const S = params.S || (params.S = initState());
  const d = cl(dt || 0, 0, 0.1);
  const tk = [cl(kv[0], 0, 1), cl(kv[1], 0.6, 3), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (first) {
    S.k = tk.slice();
    for (let n = 0; n < 400; n++) stepModel(S, 0.2);
    S.t = 0;
  }
  const a = 1 - exp(-d / 0.3);
  S.k[0] = tk[0];
  for (let i = 1; i < 4; i++) S.k[i] += (tk[i] - S.k[i]) * a;
  if (d > 0) stepModel(S, d);
  for (let e = 0; e < S.E; e++) {
    let p = (S.phi[e] + S.vs[e] * d) % SP;
    S.phi[e] = p < 0 ? p + SP : p;
  }
}

// ---- drawing ---------------------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.S) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.S;
  const { N, E, X, Y, EA, EB, EL, ENP, buf, nc, wn } = S;
  const t = S.t;
  if (abs(S.k[0] - S.hue) > 0.002) { setHue(S.k[0]); S.hue = S.k[0]; }

  // the turgor and the sugar, carried onto a coarse grid
  const GW = S.GW, pg = S.pf, cg = S.cf, P = S.P, C = S.c;
  for (let g = 0; g < 153; g++) {
    let a = 0, b = 0;
    const o = g * N;
    for (let i = 0; i < N; i++) { const w = GW[o + i]; a += w * P[i]; b += w * C[i]; }
    pg[g] = a; cg[g] = b;
    let l = 0, k = 0;
    const nl = S.leaves.length, ns = S.sinks.length;
    for (let j = 0; j < nl; j++) l += S.GL[g * nl + j] * S.light[S.leaves[j]];
    for (let j = 0; j < ns; j++) k += S.GS[g * ns + j] * cl(S.act[S.sinks[j]] * 2.2, 0, 1.2) * (S.kind[S.sinks[j]] === 2 ? 1 : 1.3);
    S.lg[g] = l * S.k[1] / 2; S.sg[g] = k;
  }

  // the parenchyma: a faint cell mesh that swells and eases with the turgor
  for (let y = 0; y < H; y++) {
    const iy = y >> 3, fy = (y & 7) / 8;
    for (let x = 0; x < W; x++) {
      const ix = x >> 3, fx = (x & 7) / 8;
      const g00 = iy * 9 + ix;
      const pp = (pg[g00] * (1 - fx) + pg[g00 + 1] * fx) * (1 - fy) + (pg[g00 + 9] * (1 - fx) + pg[g00 + 10] * fx) * fy;
      const cc = (cg[g00] * (1 - fx) + cg[g00 + 1] * fx) * (1 - fy) + (cg[g00 + 9] * (1 - fx) + cg[g00 + 10] * fx) * fy;
      const tb = 0.4 + 0.9 * cl(pp / 0.55, 0, 1.3);
      const wm = cl(cc / 0.7, 0, 1);
      const lg = (S.lg[g00] * (1 - fx) + S.lg[g00 + 1] * fx) * (1 - fy) + (S.lg[g00 + 9] * (1 - fx) + S.lg[g00 + 10] * fx) * fy;
      const sg = (S.sg[g00] * (1 - fx) + S.sg[g00 + 1] * fx) * (1 - fy) + (S.sg[g00 + 9] * (1 - fx) + S.sg[g00 + 10] * fx) * fy;
      const p = y * W + x, o = p * 3;
      const wl = S.wall[p], tn = S.tone[p];
      const lt = cl(lg, 0, 1.4), sk = cl(sg, 0, 1.4);
      buf[o] = (T_IN[0] * tn + (T_WALL[0] - T_IN[0]) * wl) * tb + wm * 12 + lt * 4 + sk * 22;
      buf[o + 1] = (T_IN[1] * tn + (T_WALL[1] - T_IN[1]) * wl) * tb + wm * 4 + lt * 8 + sk * 6;
      buf[o + 2] = (T_IN[2] * tn + (T_WALL[2] - T_IN[2]) * wl) * tb - wm * 6 + sk * 11;
    }
  }

  // node colours and widths
  const tmp = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const c = S.c[i];
    ramp(c, nc, i * 3);
    S.cn[i] = cl(c / 0.85, 0, 1);
    const kd = S.kind[i];
    if (kd === 1) {
      const m = cl(0.55 * S.light[i] * S.k[1] / 2 * (1 - c) * 1.6, 0, 0.55);
      nc[i * 3] = mix(nc[i * 3], LEMON[0], m); nc[i * 3 + 1] = mix(nc[i * 3 + 1], LEMON[1], m); nc[i * 3 + 2] = mix(nc[i * 3 + 2], LEMON[2], m);
    } else if (kd >= 2) {
      const m = cl(S.act[i] * 3.2, 0, 0.85), tc = kd === 2 ? RUSSET : ROSE;
      nc[i * 3] = mix(nc[i * 3], tc[0], m); nc[i * 3 + 1] = mix(nc[i * 3 + 1], tc[1], m); nc[i * 3 + 2] = mix(nc[i * 3 + 2], tc[2], m);
    }
    wn[i] = cl(S.WB[i] * (0.84 + 0.3 * cl(S.P[i] / 0.55, 0, 1.4)), 2.0, 4.6);
  }

  // tubes
  const hw = 1 / (2 * 1.15 * 1.15), pw = 1 / (2 * 0.62 * 0.62), fw = 1 / (2 * 1.1 * 1.1);
  for (let e = 0; e < E; e++) {
    const a = EA[e], b = EB[e];
    const ax = X[a], ay = Y[a], bx = X[b], by = Y[b];
    const L = EL[e], ux = (bx - ax) / L, uy = (by - ay) / L;
    const ra = wn[a] * 0.5, rb = wn[b] * 0.5, rm = ra > rb ? ra : rb;
    const x0 = Math.max(0, floor(Math.min(ax, bx) - rm - 3.5)), x1 = Math.min(W - 1, ceil(Math.max(ax, bx) + rm + 3.5));
    const y0 = Math.max(0, floor(Math.min(ay, by) - rm - 3.5)), y1 = Math.min(H - 1, ceil(Math.max(ay, by) + rm + 3.5));
    const pv = S.pv[e], np = ENP[e], spc = L / np, ph = S.phi[e];
    const age = S.page[e];
    const flare = pv * (0.62 + 0.38 * sin(TAU * 0.9 * t + e * 1.7)) + (age < 4 ? 0.9 * exp(-age / 1.1) : 0);
    const spd = abs(S.vs[e]);
    const pk = sstep(0.25, 1.6, spd) * (1 - pv);
    const cA0 = nc[a * 3], cA1 = nc[a * 3 + 1], cA2 = nc[a * 3 + 2];
    const cB0 = nc[b * 3], cB1 = nc[b * 3 + 1], cB2 = nc[b * 3 + 2];
    const nA = S.cn[a], nB = S.cn[b];
    const dim = 1 - 0.3 * pv, gr = 0.6 * pv;
    const pdepth = 0.1 + 0.16 * S.pfac;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const s = px * ux + py * uy;
      const sc = s < 0 ? 0 : s > L ? L : s;
      const qx = px - ux * sc, qy = py - uy * sc;
      const d2 = qx * qx + qy * qy;
      const u = sc / L;
      const r = ra + (rb - ra) * u;
      const lim = r + 3.4;
      if (d2 > lim * lim) continue;
      const d = sqrt(d2);
      const o = (y * W + x) * 3;
      const cov = cl(r + 0.5 - d, 0, 1);
      let cr = cA0 + (cB0 - cA0) * u, cg2 = cA1 + (cB1 - cA1) * u, cb = cA2 + (cB2 - cA2) * u;
      const m = Math.min(np - 1, floor(sc / spc));
      const dp = sc - (m + 0.5) * spc;
      if (d > r - 0.5) {
        const gl = exp(-(d - r) * 0.75) * 0.17 * (1 - cov);
        buf[o] += cr * gl; buf[o + 1] += cg2 * gl; buf[o + 2] += cb * gl;
        if (flare > 0.05) {
          const wg = 0.3 * flare * (1 - cov) * exp(-(dp * dp + (d - r) * (d - r)) * 0.09);
          buf[o] += FLARE[0] * wg; buf[o + 1] += FLARE[1] * wg; buf[o + 2] += FLARE[2] * wg;
        }
        if (cov <= 0) continue;
      }
      const dr = d / r;
      let lum = (1 - 0.2 * dr * dr) * dim;
      const pl = exp(-dp * dp * pw);
      lum *= 1 - pdepth * pl * (1 - pv);
      let R_ = (cr + (88 - cr) * gr) * lum, G_ = (cg2 + (112 - cg2) * gr) * lum, B_ = (cb + (108 - cb) * gr) * lum;
      if (pk > 0.01) {
        let q = (sc - ph) % SP;
        if (q < 0) q += SP;
        if (q > SP * 0.5) q -= SP;
        const wp = 0.62 * pk * exp(-q * q * hw) * (0.2 + 0.8 * (nA + (nB - nA) * u));
        R_ += (CREAM[0] - R_) * wp; G_ += (CREAM[1] - G_) * wp; B_ += (CREAM[2] - B_) * wp;
      }
      if (flare > 0.02) {
        const wf = cl(exp(-dp * dp * fw) * flare * 1.05, 0, 0.92);
        R_ += (FLARE[0] - R_) * wf; G_ += (FLARE[1] - G_) * wf; B_ += (FLARE[2] - B_) * wf;
      }
      buf[o] += (R_ - buf[o]) * cov; buf[o + 1] += (G_ - buf[o + 1]) * cov; buf[o + 2] += (B_ - buf[o + 2]) * cov;
    }
  }

  // sources and sinks show at the tubes' tips: a bulb that swells with the loading or the unloading
  for (let i = 0; i < N; i++) {
    const kd = S.kind[i];
    if (!kd) continue;
    const act = kd === 1 ? cl(S.light[i] * S.k[1] / 2, 0, 1.2) : cl(S.act[i] * 2.2, 0, 1.2);
    const rn = wn[i] * 0.5 + (kd === 1 ? 0.2 + 0.7 * act : 0.2 + 0.95 * act);
    const cx = X[i], cy = Y[i];
    const x0 = Math.max(0, floor(cx - rn - 3)), x1 = Math.min(W - 1, ceil(cx + rn + 3));
    const y0 = Math.max(0, floor(cy - rn - 3)), y1 = Math.min(H - 1, ceil(cy + rn + 3));
    const c0 = nc[i * 3], c1 = nc[i * 3 + 1], c2 = nc[i * 3 + 2];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = hypot(x + 0.5 - cx, y + 0.5 - cy);
      const o = (y * W + x) * 3;
      const cov = cl((rn + 0.9 - d) / 1.4, 0, 1);
      if (d > rn - 0.5) {
        const gl = exp(-(d - rn) * 0.7) * 0.2 * (1 - cov);
        buf[o] += c0 * gl; buf[o + 1] += c1 * gl; buf[o + 2] += c2 * gl;
        if (cov <= 0) continue;
      }
      const dr = d / rn, lum = 1.05 - 0.22 * dr * dr;
      buf[o] += (c0 * lum - buf[o]) * cov; buf[o + 1] += (c1 * lum - buf[o + 1]) * cov; buf[o + 2] += (c2 * lum - buf[o + 2]) * cov;
    }
  }

  // out to the panel: hue about the grey axis, then no channel above the cap
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = buf[o], g = buf[o + 1], b = buf[o + 2];
    let R_ = hm[0] * r + hm[1] * g + hm[2] * b, G_ = hm[3] * r + hm[4] * g + hm[5] * b, B_ = hm[6] * r + hm[7] * g + hm[8] * b;
    R_ = R_ < 0 ? 0 : R_; G_ = G_ < 0 ? 0 : G_; B_ = B_ < 0 ? 0 : B_;
    const mx = R_ > G_ ? (R_ > B_ ? R_ : B_) : (G_ > B_ ? G_ : B_);
    if (mx > CAP) { const k = CAP / mx; R_ *= k; G_ *= k; B_ *= k; }
    display.setPixel(x, y, (R_ + 0.5) | 0, (G_ + 0.5) | 0, (B_ + 0.5) | 0);
  }
}
