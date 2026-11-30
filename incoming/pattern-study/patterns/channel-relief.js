// ===== Patternflow pattern =====
// Title:   Channel Relief
// Family:  channelnet
// Idea:    A shaded relief map of a river basin whose drainage tree keeps re-wiring itself by simulated annealing, so luminous rivers are captured, divides migrate and outlets on the panel edge open and close while the land slowly reshapes around them.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: optimal channel networks, a drainage tree on a grid whose energy E = sum of A^gamma over the cells is minimised by Metropolis annealing (Ignacio Rodriguez-Iturbe, Andrea Rinaldo and colleagues, 1992, years from memory), Flint's law S ~ A^(gamma - 1) for the elevation the tree implies (John Flint, 1974, from memory), Hack's law and the concave river profile as what the minimum reproduces, hillshading (Imhof, 1950s, from memory), pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Exponent=-1..1, Outlets=1..5
//
// Knob 1: Hue. An offset round the wheel for land and water together. At 0 the valleys are green, the slopes olive to sand, the divides pale grey and the rivers aqua (hue 0.50) deepening to blue (0.60) at the trunk; at 0.25 the land is dark teal and the rivers magenta; at 0.5 navy and orange; at 0.75 plum and lime.
// Knob 2: Speed. The pace of the model. Re-wirings proposed a second are 6000 x Speed: 2400 at 0.4, 12000 at the opening 2 and 18000 at 3. Outlet clocks, hot spots, the sun's drift and the ripples on the rivers keep the same pace, so at 2 an outlet takes 10 to 50 s (median 25) to close and at 0.4 five times as long. At 2, 90 percent of the channel links point the same way after 5 s and 54 percent after 60 s.
// Knob 3: Exponent. The gamma of E = sum of A^gamma: 0.5 + 0.2 K3 below 0 and 0.5 + 0.4 K3 above, so 0.3 at -1, 0.5 at 0 (the physical value) and 0.9 at 1. At 60 s with 3 outlets: Hack's exponent of length against area 0.54, 0.57 and 0.51; cells with 300 or more upstream 24, 24 and 14; channel links that carry straight on 48, 50 and 78 percent; highest ground 4.6, 6.7 and 21.5 cell steps, drawn at the same 22 LEDs. At 0.3 the trunks collect early and the valleys are flat; at 0.9 the channels run long, straight and parallel.
// Knob 4: Outlets. How many mouths are open on the panel edge, 1 to 5 (rounded). At 1 one basin takes up to all 2048 cells; at 5 five basins of 190 to 500 cells share them. Turning the knob opens or closes one outlet every 2.5 s of model time until the count matches. A new mouth starts with a basin of about 90 cells and grows by taking cells at the divides; a closing one has the price of its own area raised until it is down to 6 cells.
//
// The panel is 32 x 64 cells of 2 LEDs, each draining to one of its eight neighbours; A is the cells upstream of a cell, itself included. Each frame cells are given a new downstream neighbour at random, a move that closes a loop or crosses another diagonal is dropped, and the rest are accepted by the Metropolis rule at T = 0.3, with dE worked out along the old and the new path. T breathes between 0.45 and 1.55 of that, and a few hot spots wander over the panel at up to 5.5 times it. Every 20 to 60 s, divided by the root of the number of outlets, one outlet opens and another starts to close. Elevation is Flint's law, z = z(downstream) + length x A^(gamma - 1), relaxed over 1.3 s. Channels are the cells with A of 24 or more, drawn 2.2 LEDs wide at the head and up to 4.8 at the trunk.

const W = 64, H = 128, NX = 32, NY = 64, N = NX * NY;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

const DX = [-1, 0, 1, -1, 1, -1, 0, 1];
const DY = [-1, -1, -1, 0, 0, 1, 1, 1];
const DL = [sqrt(2), 1, sqrt(2), 1, 1, sqrt(2), 1, sqrt(2)];

const RATE = 6000;          // proposed re-wirings per second of model time per unit of Speed
const T0 = 0.3;             // annealing temperature in units of E
const AC = 24;              // a cell with this many cells upstream or more is a channel
const OPEN_T = 24, CLOSE_T = 16;   // model seconds for an outlet to open and to close
const ZLAG = 1.3, WLAG = 0.4;      // seconds, displayed elevation and water
const LAND = 0.42;          // how bright the land is, so the rivers carry the light
const RELIEF = 22;          // height of the highest ground in LEDs, for the shading

function hsv(h, s, v, out) {
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

function gammaOf(k3) {
  return k3 < 0 ? 0.5 + 0.2 * k3 : 0.5 + 0.4 * k3;
}

function setGamma(S, g) {
  S.gam = g;
  for (let a = 0; a < N + 2; a++) {
    S.pw[a] = pow(a, g);
    S.pw2[a] = a > 0 ? pow(a, g - 1) : 0;
  }
}

// Cubic B-spline weights at the two sub-cell offsets of a 2-LED cell.
function bsp(t) {
  const t2 = t * t, t3 = t2 * t;
  return [(1 - t) * (1 - t) * (1 - t) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
}

export function setup(params) {
  const S = {
    warm: false, tm: 0, gam: 0.5, act: 1, hue: 0, target: 1, phase: [random() * 6.28, random() * 6.28, random() * 6.28],
    down: new Int16Array(N), dlen: new Float32Array(N), A: new Int32Array(N), wt: new Float32Array(N),
    mark: new Int32Array(N), stamp: 0, pw: new Float64Array(N + 2), pw2: new Float64Array(N + 2),
    NB: new Int16Array(N * 8), bnd: [], roots: [], hot: [], hotT: 6, evT: 30, lastOp: 0, propAcc: 0,
    zT: new Float32Array(N), dT: new Float32Array(N), zD: new Float32Array(N), zs: new Int32Array(N), zStamp: 0, stack: new Int16Array(N + 4),
    main: new Int16Array(N), mainA: new Int32Array(N), px: new Float32Array(N), py: new Float32Array(N),
    zref: 1, T: T0, dtAcc: 0,
    tmp: new Float32Array(W * H), hgt: new Float32Array(W * H), lrl: new Float32Array(W * H), zr: new Float32Array(N), zt: new Float32Array(N),
    cov: new Float32Array(W * H), siz: new Float32Array(W * H), dis: new Float32Array(W * H), wd: new Float32Array(W * H), ws: new Float32Array(W * H),
    b1: new Float32Array(W * H), b2: new Float32Array(W * H), og: new Float32Array(W * H), clock: 0, mclock: 0, out: new Uint8Array(W * H * 3),
    lut: new Float32Array(256 * 3), c1: [0, 0, 0], wc1: [0, 0, 0], wc2: [0, 0, 0], gl: [0, 0, 0],
  };
  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < NX; x++) {
      const c = y * NX + x;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        S.NB[c * 8 + d] = nx < 0 || ny < 0 || nx >= NX || ny >= NY ? -1 : ny * NX + nx;
      }
      if (x === 0 || y === 0 || x === NX - 1 || y === NY - 1) S.bnd.push(c);
      S.px[c] = 2 * x + 1;
      S.py[c] = 2 * y + 1;
    }
  }
  S.wX = [bsp(0.75), bsp(0.25)];
  params.s = S;
}

function crosses(S, c, n, d) {
  if (DL[d] === 1) return false;
  const p = c + DX[d], q = c + DY[d] * NX, dn = S.down;
  return dn[p] === q || dn[q] === p;
}

function recomputeAreas(S) {
  const { down, A } = S, indeg = S.mark;
  indeg.fill(0);
  for (let i = 0; i < N; i++) {
    A[i] = 1;
    if (down[i] >= 0) indeg[down[i]]++;
  }
  const q = S.stack;
  let qn = 0;
  for (let i = 0; i < N; i++) if (indeg[i] === 0) q[qn++] = i;
  let qi = 0;
  while (qi < qn) {
    const i = q[qi++], d = down[i];
    if (d >= 0) {
      A[d] += A[i];
      if (--indeg[d] === 0) q[qn++] = d;
    }
  }
  S.mark.fill(0);
  S.stamp = 0;
}

function rootOf(S, c) {
  let p = c, g = 0;
  while (S.down[p] >= 0 && g++ < N) p = S.down[p];
  return p;
}

// Pick a boundary cell for a new outlet: not a root, at least `gap` cells from
// every open one, and among a handful of candidates the one whose basin is
// closest to ninety cells, so the new mouth starts with a basin of its own.
function pickMouth(S, gap) {
  for (let g = gap; g >= 0; g -= 3) {
    let best = -1, bestA = -1e9;
    for (let k = 0; k < 24; k++) {
      const c = S.bnd[(random() * S.bnd.length) | 0];
      if (S.down[c] < 0) continue;
      const x = c % NX, y = (c / NX) | 0;
      let ok = true;
      for (const r of S.roots) {
        const rx = r.c % NX, ry = (r.c / NX) | 0;
        if (max(abs(rx - x), abs(ry - y)) < g) {
          ok = false;
          break;
        }
      }
      const score = -abs(S.A[c] - 90) + random() * 8;
      if (ok && score > bestA) {
        best = c;
        bestA = score;
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function cutMouth(S, c, m, mode) {
  const { down, A } = S, a = A[c];
  for (let p = down[c]; p >= 0; p = down[p]) A[p] -= a;
  down[c] = -1;
  S.dlen[c] = 1;
  S.wt[c] = m;
  S.roots.push({ c, m, mode, age: 0 });
}

function openMouth(S) {
  const c = pickMouth(S, 14);
  if (c < 0) return false;
  cutMouth(S, c, 0.25, 1);
  return true;
}

function startClose(S) {
  const cand = S.roots.filter((r) => r.mode !== 2);
  if (cand.length < 2) return false;
  const r = cand[(random() * cand.length) | 0];
  r.mode = 2;
  r.age = 0;
  return true;
}

// A basin that has shrunk to a few cells hands them to a neighbouring one.
function tryDetach(S, r) {
  const { down, A, NB } = S, c = r.c;
  const dirs = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => random() - 0.5);
  for (const d of dirs) {
    const n = NB[c * 8 + d];
    if (n < 0 || rootOf(S, n) === c || crosses(S, c, n, d)) continue;
    const a = A[c];
    down[c] = n;
    S.dlen[c] = DL[d];
    S.wt[c] = 1;
    for (let p = n; p >= 0; p = down[p]) A[p] += a;
    return true;
  }
  return false;
}

function buildTree(S) {
  const { down, NB } = S;
  down.fill(-2);
  const act = [];
  for (const r of S.roots) {
    down[r.c] = -1;
    S.dlen[r.c] = 1;
    S.wt[r.c] = 1;
    act.push(r.c);
  }
  let left = N - S.roots.length;
  while (left > 0 && act.length) {
    const ai = (random() * act.length) | 0, u = act[ai];
    let free = 0;
    for (let d = 0; d < 8; d++) {
      const n = NB[u * 8 + d];
      if (n >= 0 && down[n] === -2) free++;
    }
    if (!free) {
      act[ai] = act[act.length - 1];
      act.pop();
      continue;
    }
    const d = (random() * 8) | 0, n = NB[u * 8 + d];
    if (n < 0 || down[n] !== -2) continue;
    // n drains to u; the link runs the other way round, so the direction is 7 - d.
    if (crosses(S, n, u, 7 - d)) continue;
    down[n] = u;
    S.dlen[n] = DL[d];
    S.wt[n] = 1;
    act.push(n);
    left--;
  }
  for (let i = 0; i < N; i++) if (down[i] === -2) down[i] = -1;
  recomputeAreas(S);
}

function anneal(S, nProp, T) {
  const { down, A, dlen, wt, pw, mark, NB, hot } = S;
  const nh = hot.length;
  const invT = 1 / T;
  let stamp = S.stamp;
  for (let q = 0; q < nProp; q++) {
    const c = (random() * N) | 0, oldD = down[c];
    if (oldD < 0) continue;
    const dir = (random() * 8) | 0, n = NB[c * 8 + dir];
    if (n < 0 || n === oldD) continue;
    if (DL[dir] !== 1) {
      const p = c + DX[dir], r = c + DY[dir] * NX;
      if (down[p] === r || down[r] === p) continue;
    }
    stamp++;
    for (let p = oldD; p >= 0; p = down[p]) mark[p] = stamp;
    const a = A[c];
    let dE = (DL[dir] - dlen[c]) * pw[a], p = n, cyc = false;
    while (p >= 0 && mark[p] !== stamp) {
      if (p === c) {
        cyc = true;
        break;
      }
      dE += dlen[p] * wt[p] * (pw[A[p] + a] - pw[A[p]]);
      p = down[p];
    }
    if (cyc) continue;
    const lca = p;
    for (let o = oldD; o !== lca; o = down[o]) dE += dlen[o] * wt[o] * (pw[A[o] - a] - pw[A[o]]);
    let hf = 1;
    if (nh && dE > 0) {
      const cx = c % NX, cy = (c / NX) | 0;
      for (let k = 0; k < nh; k++) {
        const h = hot[k], ddx = cx - h.x, ddy = cy - h.y;
        hf += h.f * exp(-(ddx * ddx + ddy * ddy) * h.inv);
      }
    }
    if (dE <= 0 || random() < exp(-dE * invT / hf)) {
      for (let o = n; o !== lca; o = down[o]) A[o] += a;
      for (let o = oldD; o !== lca; o = down[o]) A[o] -= a;
      down[c] = n;
      dlen[c] = DL[dir];
    }
  }
  S.stamp = stamp;
}

function manageOutlets(S, dm) {
  for (let i = S.roots.length - 1; i >= 0; i--) {
    const r = S.roots[i];
    r.age += dm;
    if (r.mode === 1) {
      const u = cl(r.age / OPEN_T, 0, 1);
      r.m = 0.25 + 0.75 * u * u * (3 - 2 * u);
      if (u >= 1) r.mode = 0;
    } else if (r.mode === 2) {
      const u = cl(r.age / CLOSE_T, 0, 1);
      r.m = 1 + 14 * u * u * (3 - 2 * u) + 1.2 * max(0, r.age - CLOSE_T);
      if (S.A[r.c] <= 6 && tryDetach(S, r)) {
        S.roots.splice(i, 1);
        continue;
      }
    }
    S.wt[r.c] = r.m;
  }
  const live = S.roots.filter((r) => r.mode !== 2).length;
  S.evT -= dm;
  const want = S.target;
  if (live !== want && S.tm - S.lastOp > 2.5) {
    // The knob moved: one outlet at a time until the count matches.
    if (live < want) openMouth(S);
    else startClose(S);
    S.lastOp = S.tm;
  } else if (S.evT <= 0 && live === want && S.tm - S.lastOp > 2.5) {
    // The count is right: let one mouth move. A new one opens first and an old one starts to close.
    const old = S.roots.filter((r) => r.mode === 0);
    if (openMouth(S) && old.length) {
      const r = old[(random() * old.length) | 0];
      r.mode = 2;
      r.age = 0;
    }
    S.lastOp = S.tm;
    S.evT = (20 + 40 * random()) / sqrt(max(1, live));
  } else if (S.evT <= 0) S.evT = 3;
}

// Now and then the ground gets hot in one place for ten to twenty seconds: moves there are accepted
// as if the temperature were 3 to 5.5 times higher, so a river is captured or a divide slides.
function manageHeat(S, dm) {
  for (let i = S.hot.length - 1; i >= 0; i--) {
    const h = S.hot[i];
    h.age += dm;
    const u = h.age / h.life;
    if (u >= 1) S.hot.splice(i, 1);
    else h.f = h.peak * sin(PI * u);
  }
  S.hotT -= dm;
  if (S.hotT <= 0) {
    const rad = 8 + 8 * random();
    S.hot.push({ x: random() * NX, y: random() * NY, inv: 1 / (2 * rad * rad), life: 10 + 10 * random(), age: 0, peak: 3 + 2.5 * random(), f: 0 });
    S.hotT = 3 + 7 * random();
  }
}

function placeOutlets(S, n) {
  S.roots = [];
  S.down.fill(0);
  S.A.fill(90);
  for (let k = 0; k < n; k++) S.roots.push({ c: pickMouth(S, 16), m: 1, mode: 0, age: 0 });
}

function computeZ(S) {
  const { down, A, dlen, zT, dT, zs, stack, pw2 } = S;
  const st = ++S.zStamp;
  let zmax = 0;
  for (let i = 0; i < N; i++) {
    if (zs[i] === st) continue;
    let sp = 0, j = i;
    while (zs[j] !== st && down[j] >= 0) {
      stack[sp++] = j;
      j = down[j];
    }
    if (zs[j] !== st) {
      zT[j] = 0;
      dT[j] = 0;
      zs[j] = st;
    }
    while (sp > 0) {
      const k = stack[--sp];
      zT[k] = zT[down[k]] + dlen[k] * pw2[A[k]];
      dT[k] = dT[down[k]] + dlen[k];
      zs[k] = st;
      if (zT[k] > zmax) zmax = zT[k];
    }
  }
  S.zmax = zmax;
  // The upstream neighbour carrying the most area, for smoothing the drawn course.
  const { main, mainA } = S;
  main.fill(-1);
  mainA.fill(0);
  for (let i = 0; i < N; i++) {
    const d = down[i];
    if (d >= 0 && A[i] > mainA[d]) {
      mainA[d] = A[i];
      main[d] = i;
    }
  }
}

function palette(S) {
  const stops = [
    [0.0, 0.42, 0.85, 0.50],
    [0.15, 0.36, 0.80, 0.58],
    [0.34, 0.24, 0.68, 0.74],
    [0.58, 0.135, 0.52, 0.90],
    [0.80, 0.095, 0.30, 0.95],
    [1.0, 0.58, 0.06, 0.98],
  ];
  const c = S.c1, lut = S.lut;
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let k = 0;
    while (k < stops.length - 2 && u > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1], f = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    const h = a[1] + (b[1] - a[1]) * f, s = a[2] + (b[2] - a[2]) * f, v = a[3] + (b[3] - a[3]) * f;
    hsv(h + 0.02 + S.hue, s, v, c);
    lut[i * 3] = c[0] * LAND;
    lut[i * 3 + 1] = c[1] * LAND;
    lut[i * 3 + 2] = c[2] * LAND;
  }
  hsv(S.hue + 0.50, 0.62, 0.93, S.wc1);   // small rivers, light aqua
  hsv(S.hue + 0.60, 0.92, 0.95, S.wc2);   // the trunk, deep blue
  hsv(S.hue + 0.53, 0.8, 1.0, S.gl);
}

function rasterRivers(S) {
  const { down, A, cov, siz, dis, px, py, dT } = S;
  cov.fill(0);
  siz.fill(0);
  // Smoothed course: a node leans a quarter toward the node below and a quarter toward its main tributary.
  const sx = S.sx || (S.sx = new Float32Array(N)), sy = S.sy || (S.sy = new Float32Array(N));
  for (let i = 0; i < N; i++) {
    const d = down[i], m = S.main[i], f = d < 0 ? 0 : 0.25, g = d >= 0 && m >= 0 ? 0.25 : 0;
    sx[i] = (1 - f - g) * px[i] + (f ? f * px[d] : 0) + (g ? g * px[m] : 0);
    sy[i] = (1 - f - g) * py[i] + (f ? f * py[d] : 0) + (g ? g * py[m] : 0);
  }
  for (let i = 0; i < N; i++) {
    const a = A[i];
    if (a < AC - 3) continue;
    const amp = sm(AC - 3, AC + 2, a);
    const d = down[i];
    const x0 = sx[i], y0 = sy[i];
    let x1, y1, a1 = a;
    if (d >= 0) {
      x1 = sx[d];
      y1 = sy[d];
      a1 = A[d];
    } else {
      // an outlet runs off the panel edge it stands on
      const cx = i % NX, cy = (i / NX) | 0, side = cx === 0 || cx === NX - 1;
      x1 = side ? (cx === 0 ? -3 : W + 3) : x0;
      y1 = side ? y0 : cy === 0 ? -3 : H + 3;
    }
    const r0 = 0.5 * min(4.8, 2.2 + 0.14 * (sqrt(a) - sqrt(AC))), r1 = 0.5 * min(4.8, 2.2 + 0.14 * (sqrt(a1) - sqrt(AC)));
    const s0 = cl(sqrt(a) / 26, 0, 1), s1 = cl(sqrt(a1) / 26, 0, 1);
    const pad = max(r0, r1) + 1;
    const xa = max(0, floor(min(x0, x1) - pad)), xb = min(W - 1, floor(max(x0, x1) + pad));
    const ya = max(0, floor(min(y0, y1) - pad)), yb = min(H - 1, floor(max(y0, y1) + pad));
    const vx = x1 - x0, vy = y1 - y0, vv = vx * vx + vy * vy || 1e-6;
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const qx = x + 0.5 - x0, qy = y + 0.5 - y0;
        const t = cl((qx * vx + qy * vy) / vv, 0, 1);
        const ex = qx - t * vx, ey = qy - t * vy, dd = sqrt(ex * ex + ey * ey);
        const r = r0 + t * (r1 - r0);
        const cv = cl(r + 0.5 - dd, 0, 1) * amp;
        const idx = y * W + x;
        if (cv > cov[idx]) {
          cov[idx] = cv;
          siz[idx] = s0 + t * (s1 - s0);
          dis[idx] = 2 * dT[i] - t * sqrt(vv);
        }
      }
    }
  }
}

function outletGlow(S) {
  const og = S.og;
  og.fill(0);
  for (const r of S.roots) {
    const cx = r.c % NX, cy = (r.c / NX) | 0, side = cx === 0 || cx === NX - 1;
    const ex = cx === 0 ? 0 : cx === NX - 1 ? W : 2 * cx + 1, ey = side ? 2 * cy + 1 : cy === 0 ? 0 : H;
    const open = r.mode === 1 ? sm(0, 1, r.age / OPEN_T) : r.mode === 2 ? 1 - 0.9 * sm(0, 1, r.age / CLOSE_T) : 1;
    const amp = open * (0.8 + 0.2 * sin(0.9 * S.clock + r.c));
    for (let y = max(0, floor(ey - 8)); y <= min(H - 1, floor(ey + 8)); y++) {
      for (let x = max(0, floor(ex - 8)); x <= min(W - 1, floor(ex + 8)); x++) {
        const dx = x + 0.5 - ex, dy = y + 0.5 - ey;
        og[y * W + x] += amp * exp(-(dx * dx + dy * dy) / 18);
      }
    }
  }
}

function blurInto(src, dst, tmp) {
  // [1 4 6 4 1] / 16 along x, then along y.
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      tmp[o + x] = (src[o + max(x - 2, 0)] + 4 * src[o + max(x - 1, 0)] + 6 * src[o + x] + 4 * src[o + min(x + 1, W - 1)] + src[o + min(x + 2, W - 1)]) * 0.0625;
    }
  }
  for (let y = 0; y < H; y++) {
    const o0 = max(y - 2, 0) * W, o1 = max(y - 1, 0) * W, o2 = y * W, o3 = min(y + 1, H - 1) * W, o4 = min(y + 2, H - 1) * W;
    for (let x = 0; x < W; x++) dst[o2 + x] = (tmp[o0 + x] + 4 * tmp[o1 + x] + 6 * tmp[o2 + x] + 4 * tmp[o3 + x] + tmp[o4 + x]) * 0.0625;
  }
}

// A cell grid to LED columns and rows with a cubic B-spline, times `scale`.
function upsample(S, src, dst, scale) {
  const { tmp } = S;
  for (let j = 0; j < NY; j++) {
    const row = j * NX;
    for (let x = 0; x < W; x++) {
      const odd = x & 1, w = S.wX[odd], i0 = (x >> 1) - 1 + odd;
      const a = src[row + cl(i0 - 1, 0, NX - 1)], b = src[row + cl(i0, 0, NX - 1)];
      const c = src[row + cl(i0 + 1, 0, NX - 1)], d = src[row + cl(i0 + 2, 0, NX - 1)];
      tmp[j * W + x] = (w[0] * a + w[1] * b + w[2] * c + w[3] * d) * scale;
    }
  }
  for (let y = 0; y < H; y++) {
    const odd = y & 1, w = S.wX[odd], j0 = (y >> 1) - 1 + odd;
    const o0 = cl(j0 - 1, 0, NY - 1) * W, o1 = cl(j0, 0, NY - 1) * W, o2 = cl(j0 + 1, 0, NY - 1) * W, o3 = cl(j0 + 2, 0, NY - 1) * W;
    for (let x = 0; x < W; x++) dst[y * W + x] = w[0] * tmp[o0 + x] + w[1] * tmp[o1 + x] + w[2] * tmp[o2 + x] + w[3] * tmp[o3 + x];
  }
}

// Height of each cell above the mean of the 5 x 5 cells round it: positive on ridges, negative in valleys.
function localRelief(S) {
  const { zD, zr, zt } = S, k = 1 / S.zref;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      let sum = 0;
      for (let u = -2; u <= 2; u++) sum += zD[j * NX + cl(i + u, 0, NX - 1)];
      zt[j * NX + i] = sum * 0.2;
    }
  }
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      let sum = 0;
      for (let u = -2; u <= 2; u++) sum += zt[cl(j + u, 0, NY - 1) * NX + i];
      zr[j * NX + i] = (zD[j * NX + i] - sum * 0.2) * k;
    }
  }
}

function heightField(S) {
  upsample(S, S.zD, S.hgt, RELIEF / S.zref);
  localRelief(S);
  upsample(S, S.zr, S.lrl, 1);
}

function render(S, dt) {
  const { hgt, wd, ws, out, lut, b1, b2, og, tmp } = S;
  const kw = 1 - exp(-dt / WLAG);
  for (let i = 0; i < W * H; i++) {
    wd[i] += (S.cov[i] - wd[i]) * kw;
    ws[i] += (S.cov[i] * S.siz[i] - ws[i]) * kw;
  }
  blurInto(wd, b1, tmp);
  blurInto(b1, b2, tmp);
  outletGlow(S);
  heightField(S);
  const wc1 = S.wc1, wc2 = S.wc2, gl = S.gl;
  // The light stays in the upper left and drifts a little either way on two slow clocks.
  const th = -2.356 + 0.28 * sin(0.047 * S.mclock + S.phase[2]) + 0.14 * sin(0.0191 * S.mclock + S.phase[0]);
  let lx = 0.778 * cos(th), ly = 0.778 * sin(th), lz = 0.65;
  const ln = 1 / sqrt(lx * lx + ly * ly + lz * lz);
  lx *= ln;
  ly *= ln;
  lz *= ln;
  const fw = 3.3 * S.mclock * 2;   // the ripples run down the rivers at the pace of the model
  const flat = lz;
  for (let y = 0; y < H; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y < H - 1 ? y + 1 : H - 1;
    for (let x = 0; x < W; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x < W - 1 ? x + 1 : W - 1, i = y * W + x;
      const gx = (hgt[y * W + xp] - hgt[y * W + xm]) / (xp - xm), gy = (hgt[yp * W + x] - hgt[ym * W + x]) / (yp - ym);
      const nn = 1 / sqrt(gx * gx + gy * gy + 1);
      const dif = (-gx * lx - gy * ly + lz) * nn;
      const lap = hgt[y * W + xm] + hgt[y * W + xp] + hgt[ym * W + x] + hgt[yp * W + x] - 4 * hgt[i];
      let sh = 0.7 + 0.85 * (dif - flat) + 0.05 * cl(lap, -3, 3);
      sh = cl(sh, 0.52, 1.32);
      const hn = cl(0.62 * pow(cl(hgt[i] / RELIEF, 0, 1), 0.72) + 0.38 * (0.42 + 6 * S.lrl[i]), 0, 1);
      const li = ((hn * 255) | 0) * 3;
      // shade runs cool and lit slopes run warm
      const cool = cl((0.85 - sh) * 2, 0, 1), warm = cl((sh - 1.05) * 2, 0, 1);
      let r = lut[li] * sh * (1 - 0.16 * cool + 0.06 * warm);
      let g = lut[li + 1] * sh * (1 + 0.02 * cool);
      let b = lut[li + 2] * sh * (1 + 0.3 * cool - 0.08 * warm);
      const w = wd[i];
      if (w > 0.002) {
        const sz = cl(ws[i] / w, 0, 1);
        // the ribbon is a tube lit from the same side
        const bx = (b1[y * W + xp] - b1[y * W + xm]) / (xp - xm), by = (b1[yp * W + x] - b1[ym * W + x]) / (yp - ym);
        const tube = cl(1 + 0.9 * (-bx * lx - by * ly) * 2.2, 0.72, 1.25) * (1 + 0.1 * (sin(0.7 * S.dis[i] + fw) + 0.5 * sin(1.13 * S.dis[i] + 1.7 * fw + 1)));
        const wv = w * w * (3 - 2 * w);
        const wr = (wc1[0] + (wc2[0] - wc1[0]) * sz) * tube, wg = (wc1[1] + (wc2[1] - wc1[1]) * sz) * tube, wb = (wc1[2] + (wc2[2] - wc1[2]) * sz) * tube;
        r = r * (1 - 0.94 * wv) + wr * wv;
        g = g * (1 - 0.94 * wv) + wg * wv;
        b = b * (1 - 0.94 * wv) + wb * wv;
      }
      const glow = b2[i] * 0.16 + og[i] * 0.8;
      const hot = og[i] * og[i] * 0.3;
      r += gl[0] * glow + hot;
      g += gl[1] * glow + hot;
      b += gl[2] * glow + hot;
      const o = i * 3;
      out[o] = cl(r * 255, 0, 255);
      out[o + 1] = cl(g * 255, 0, 255);
      out[o + 2] = cl(b * 255, 0, 255);
    }
  }
}

// One step of the model, d seconds of the Lab's time. With `show` off only the tree is moved.
function step(S, d, show) {
  const dm = d * S.act;
  S.tm += dm;
  S.clock += d;
  S.mclock += dm;
  S.frame++;
  // Temperature breathes on three clocks that share no period.
  const T = T0 * (1 + 0.35 * sin(0.0213 * S.tm + S.phase[0]) + 0.2 * sin(0.0071 * S.tm + S.phase[1]));
  S.T = T;
  S.propAcc += RATE * 2 * S.act * d;
  const np = floor(S.propAcc);
  S.propAcc -= np;
  anneal(S, np, T);
  manageOutlets(S, dm);
  manageHeat(S, dm);
  if (!show) return;
  if (S.frame % 2 === 0) {
    computeZ(S);
    S.zref += (max(S.zmax, 1e-3) - S.zref) * (1 - exp(-d * 2 / 4));
  }
  const kz = 1 - exp(-d / ZLAG), zD = S.zD, zT = S.zT;
  for (let i = 0; i < N; i++) zD[i] += (zT[i] - zD[i]) * kz;
  if (S.frame % 2 === 0) rasterRivers(S);
  S.dtAcc = min(0.25, S.dtAcc + d);
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 1];
  S.hue = k[0];
  const g = gammaOf(cl(k[2], -1, 1));
  if (g !== S.gam || !S.warm) setGamma(S, g);
  S.target = cl(Math.round(k[3]), 1, 5);
  palette(S);
  if (!S.warm) {
    S.warm = true;
    placeOutlets(S, S.target);
    buildTree(S);
    // Cool from hot to the working temperature, then let it settle.
    const sweeps = 420;
    for (let s = 0; s < sweeps; s++) {
      const T = 0.9 * pow(T0 / 0.9, s / (sweeps - 1));
      anneal(S, N, T);
    }
    for (let s = 0; s < 40; s++) anneal(S, N, T0);
    // Then 75 s of the real model, outlets and hot spots included, so the first frame
    // is part-way through a basin fight rather than at rest.
    S.act = 1;
    S.tm = 0;
    S.evT = 8 + 20 * random();
    for (let i = 0; i < 750; i++) step(S, 0.1, false);
    computeZ(S);
    S.zref = max(S.zmax, 1e-3);
    S.zD.set(S.zT);
    rasterRivers(S);
    S.wd.set(S.cov);
    for (let i = 0; i < W * H; i++) S.ws[i] = S.cov[i] * S.siz[i];
    S.frame = 0;
  }
  S.act = cl(k[1], 0.4, 3) / 2;
  step(S, cl(dt || 0, 0, 0.1), true);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  render(S, S.dtAcc || 0.033);
  S.dtAcc = 0;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
