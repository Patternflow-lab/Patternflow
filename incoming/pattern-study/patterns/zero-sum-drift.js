// ===== Patternflow pattern =====
// Title:   Zero-Sum Drift
// Family:  neutral
// Idea:    A forest of 2304 identical individuals fills the top square of the panel, each one coloured by its species, and every death is answered at once by the offspring of a neighbour or now and then by a brand-new species of nearly the same colour, so that territories creep, merge and vanish by pure luck while the square below counts the species into bars, the most common at the left, on a log scale that shows the hollow curve and the log-series line.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the unified neutral theory of biodiversity and biogeography (Stephen Hubbell, 2001), the voter model it grows from (Peter Clifford and Aidan Sudbury, 1973; Richard Holley and Thomas Liggett, 1975), and the log-series of species abundance (Ronald Fisher, Steven Corbet and Carrington Williams, 1943), all from memory
// Round:   303
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speciation=0..5, Dispersal=-1..1, Disturbance=-1..1
//
// Knob 1: Hue. Adds to the place of every species on the colour wheel, so the whole community turns round together: 1 is one full turn. The wheel is pre-set 0.05 of a turn on from coral, so the opening value 0 does not open on plain red.
// Knob 2: Speciation. The chance nu that a death is answered by a new species instead of a copy of a neighbour: 0.0017 at 0, 0.0031 at the opening value 2 and 0.0075 at 5. Times the 2304 individuals that is the diversity number theta, 3.9 at 0, 7.1 at 2 and 17 at 5. On the lattice that is about 35 species at 0 (17 of them with 20 individuals or more), about 53 at 2 and about 105 at 5, where small territories crowd the square and a new species flashes about 24 times a second (10 a second at 2).
// Knob 3: Dispersal. How far an offspring can land from its parent, as a radius in individuals: 1.0 at -1 (the four nearest neighbours), 1.7 at the opening value 0 (the eight nearest) and 2.8 at 1 (the nearest twenty). Short reach gives compact territories with ragged coasts. Long reach blurs every border into a fuzzy band, the territory of one species breaks into scattered specks, and the square turns into a fine mosaic.
// Knob 4: Disturbance. How often a disc of individuals is wiped out and how big it is: one disc every 160 s of radius 3.5 individuals at -1, one every 28 s of radius 7.5 at the opening value 0.06, one every 6 s of radius 11 at 1 (each radius varies by a quarter either way). The disc clears from its centre outward in 0.7 s and leaves a dark hole with a white ring, then fills from its rim inward by the same rule, so invaders from the rim spread through it in sectors. At 1 holes overlap and the bars shrink and regrow in time with them.
//
// Exact: the model itself. A 48 by 48 torus of individuals, event by event at 1.4 generations a second (one generation is 2304 deaths): a random individual dies and is replaced by a copy of a random neighbour within the dispersal radius, or with chance nu by a new species. Nothing is born or lost, so the number stays at 2304 and the abundances drift to the neutral steady state, where Fisher's log-series with alpha close to 2304 nu describes them. The bars are the live counts of the same lattice and the pale line is that log-series for the current nu. A disturbance empties a disc, and each empty cell is tried three times a second, taken with chance (f/8)^1.4 by a copy of one of its f filled neighbours, or by a new species with chance nu. On the first frame the lattice is run for 2500 generations at the knob values, then for 45 s with holes at the knob's rate. Dressing: the colours (a new species takes its parent's hue plus a step of at least 0.03 of a turn, one in seven takes the hue farthest from the ten commonest, like an immigrant, and the 22 commonest push each other apart on the wheel at up to 0.0025 of a turn a second), the soft borders drawn between individuals, the cross-fades of 0.35 s, the white flash on a new species, the ring round a new hole, the sliding of the bars, and the bar height, which is log(1 + n/0.2) so that a species of one individual still shows.

const N = 48, J = N * N, W = 64, H = 128, CS = W / N, CAP = 4096;
const { floor, min, max, abs, exp, log, pow, sqrt, sin, cos, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the model ----
const GPS = 1.4; // generations a second
const BOOST_MAX = 6, BOOST_K = 50;
const NU_MIN = 0.0017, NU_MAX = 0.0075;
const R_MIN = 1.0, R_MAX = 2.8;
const FILL_RATE = 3; // tries a second for each empty cell of a hole
const WARM_GENS = 2500, WARM_HOLE_S = 45;
const RELAX_M = 22, RELAX_D = 0.085, RELAX_V = 0.0025;
const P_FAR = 0.15, HUE_STEP = 0.05, HUE_MIN = 0.03;
const nuOf = (k2) => NU_MIN * pow(NU_MAX / NU_MIN, cl(k2, 0, 5) / 5);
const R_MID = 1.7;
const reachOf = (k3) => (k3 < 0 ? R_MIN * pow(R_MID / R_MIN, cl(k3, -1, 0) + 1) : R_MID * pow(R_MAX / R_MID, cl(k3, 0, 1)));
// seconds between disturbances and radius in individuals, by the knob
const distGap = (k4) => 160 * pow(6 / 160, (cl(k4, -1, 1) + 1) / 2);
const distRad = (k4) => 3.5 + 7.5 * ((cl(k4, -1, 1) + 1) / 2);
const CLEAR_T = 0.7, RING_T = 2.2;

// ---- the colour wheel ----
// [place on the wheel, r, g, b, level]. The level evens out how bright each hue looks on the LEDs: green and teal sit lower, blue and violet higher.
const STOPS = [
  [0, 1, 0.28, 0.32, 1], [0.045, 1, 0.55, 0.34, 1], [0.085, 1, 0.84, 0.42, 0.98], [0.125, 0.97, 1, 0.6, 0.9], [0.17, 0.62, 1, 0.64, 0.8],
  [0.25, 0.22, 0.9, 0.45, 0.78], [0.34, 0.1, 0.76, 0.7, 0.8], [0.43, 0.12, 0.72, 1, 0.86], [0.52, 0.2, 0.44, 1, 0.97], [0.62, 0.42, 0.26, 1, 1],
  [0.72, 0.7, 0.26, 1, 1], [0.82, 0.95, 0.26, 0.88, 1], [0.91, 1, 0.27, 0.6, 1], [1, 1, 0.28, 0.32, 1],
];
const LUT_N = 720;
function buildLUT() {
  const lut = new Float32Array(LUT_N * 3);
  for (let k = 0; k < LUT_N; k++) {
    const u = k / LUT_N;
    let j = 0;
    while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1], t = (u - a[0]) / (b[0] - a[0]);
    const c = [0, 1, 2].map((i) => a[i + 1] + (b[i + 1] - a[i + 1]) * t);
    const top = max(c[0], c[1], c[2]), lv = a[4] + (b[4] - a[4]) * t;
    for (let i = 0; i < 3; i++) lut[k * 3 + i] = (c[i] / top) * lv;
  }
  return lut;
}

// ---- the bars ----
const NB = 40, BC = 16, BA = 64 / log(1 + NB / BC);
const barX = (k) => BA * log(1 + k / BC);
const YB = 126, HB = 60, NREF = 0.5 * J; // bars stand on row 126
const N0 = 0.2;
const hOf = (n) => (n <= 0 ? 0 : min(HB + 2, (HB * log(1 + n / N0)) / log(1 + NREF / N0)));

export function setup(params) {
  const S = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, acc: 0, boost: 0, pk: [0, 2, 0, 0.06],
    sp: new Int16Array(J).fill(-1), pv: new Int16Array(J).fill(-1), fa: new Float32Array(J).fill(1), fl: new Float32Array(J),
    cnt: new Int32Array(CAP), alv: new Uint8Array(CAP), hue: new Float32Array(CAP), lift: new Float32Array(CAP), pale: new Float32Array(CAP), born: new Float32Array(CAP),
    al: new Int32Array(CAP), alp: new Int32Array(CAP).fill(-1), nal: 0, cur: 0,
    newIds: [], rk: new Int32Array(CAP), nrk: 0,
    emp: new Int32Array(J), empPos: new Int32Array(J).fill(-1), nEmp: 0,
    odx: new Int8Array(1), ody: new Int8Array(1), noff: 0, oR: -1,
    discs: [], fillAcc: 0, pick: new Int16Array(8),
    lut: buildLUT(), rgb: new Float32Array((CAP + 1) * 3),
    bx: new Float32Array(CAP), bw: new Float32Array(CAP), bh: new Float32Array(CAP), ba: new Float32Array(CAP), top: new Uint8Array(CAP),
    ref: new Float32Array(NB), refH: new Float32Array(NB), refNu: -1, cum: new Float64Array(J + 2),
    fb: new Float32Array(W * 64 * 3), bb: new Float32Array(W * 64 * 3), 
    colX: new Int32Array(W * 2), colW: new Float32Array(W * 2), rowY: new Int32Array(64 * 2), rowW: new Float32Array(64 * 2),
  };
  const sx = S.colX, sw = S.colW, sy = S.rowY, swy = S.rowW;
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / CS - 0.5, i0 = floor(u), t = u - i0, tt = t * (3 - 2 * t) * t, b = t + (tt - t) * 0.65;
    sx[2 * x] = (((i0 % N) + N) % N);
    sx[2 * x + 1] = ((((i0 + 1) % N) + N) % N);
    sw[2 * x] = 1 - b;
    sw[2 * x + 1] = b;
  }
  for (let y = 0; y < 64; y++) {
    const u = (y + 0.5) / CS - 0.5, i0 = floor(u), t = u - i0, tt = t * (3 - 2 * t) * t, b = t + (tt - t) * 0.65;
    sy[2 * y] = (((i0 % N) + N) % N);
    sy[2 * y + 1] = ((((i0 + 1) % N) + N) % N);
    swy[2 * y] = 1 - b;
    swy[2 * y + 1] = b;
  }
  params.s = S;
}

const gauss = () => (random() + random() + random() - 1.5) * 2;

// An immigrant takes the hue, of five tried, that is farthest from the ten most common species.
function farHue(S) {
  let best = random(), bd = -1;
  for (let t = 0; t < 5; t++) {
    const h = random();
    let dm = 1;
    for (let k = 0; k < min(10, S.nrk); k++) {
      let dd = abs(S.hue[S.rk[k]] - h) % 1;
      if (dd > 0.5) dd = 1 - dd;
      if (dd < dm) dm = dd;
    }
    if (dm > bd) {
      bd = dm;
      best = h;
    }
  }
  return best;
}

// ---- species book-keeping ----
function newSpecies(S, parent) {
  let id = S.cur;
  for (let n = 0; n < CAP; n++) {
    id = (id + 1) % CAP;
    if (!S.alv[id]) break;
  }
  S.cur = id;
  S.alv[id] = 1;
  S.cnt[id] = 0;
  const ph = parent >= 0 ? S.hue[parent] : random();
  const g = gauss();
  if (random() < P_FAR || parent < 0) S.hue[id] = farHue(S);
  else S.hue[id] = ph + (g < 0 ? -HUE_MIN : HUE_MIN) + g * HUE_STEP;
  S.hue[id] -= floor(S.hue[id]);
  S.pale[id] = random() < 0.3 ? 0.2 + 0.18 * random() : 0;
  S.lift[id] = S.pale[id] > 0 ? 0.92 + 0.08 * random() : 0.82 + 0.18 * random();
  S.born[id] = S.t;
  S.alp[id] = S.nal;
  S.al[S.nal++] = id;
  S.newIds.push(id);
  S.ba[id] = 0;
  S.bh[id] = 0;
  return id;
}
function killSpecies(S, id) {
  S.alv[id] = 0;
  const p = S.alp[id], last = S.al[--S.nal];
  S.al[p] = last;
  S.alp[last] = p;
  S.alp[id] = -1;
}
function setCell(S, c, s, flash) {
  const old = S.sp[c];
  if (old === s) return;
  if (old >= 0) {
    if (--S.cnt[old] === 0) killSpecies(S, old);
  } else if (S.empPos[c] >= 0) {
    const p = S.empPos[c], last = S.emp[--S.nEmp];
    S.emp[p] = last;
    S.empPos[last] = p;
    S.empPos[c] = -1;
  }
  if (s >= 0) S.cnt[s]++;
  S.pv[c] = S.fa[c] > 0.5 ? old : S.pv[c];
  S.fa[c] = 0;
  S.sp[c] = s;
  if (flash > S.fl[c]) S.fl[c] = flash;
}
function clearCell(S, c) {
  if (S.sp[c] < 0) return;
  setCell(S, c, -1, 0);
  S.empPos[c] = S.nEmp;
  S.emp[S.nEmp++] = c;
}

function offsets(R) {
  const rc = Math.ceil(R), dx = [], dy = [];
  for (let y = -rc; y <= rc; y++) for (let x = -rc; x <= rc; x++) if ((x || y) && x * x + y * y <= R * R) { dx.push(x); dy.push(y); }
  return [Int8Array.from(dx), Int8Array.from(dy)];
}
function ensureOffsets(S, R) {
  if (abs(R - S.oR) < 0.03) return;
  S.oR = R;
  [S.odx, S.ody] = offsets(R);
  S.noff = S.odx.length;
}

// One death and its replacement.
function event(S, nu) {
  const c = floor(random() * J), cur = S.sp[c];
  if (cur < 0) return;
  const k = floor(random() * S.noff), cx = c % N, cy = (c - cx) / N;
  let nx = cx + S.odx[k], ny = cy + S.ody[k];
  nx = nx < 0 ? nx + N : nx >= N ? nx - N : nx;
  ny = ny < 0 ? ny + N : ny >= N ? ny - N : ny;
  const src = S.sp[ny * N + nx];
  if (src < 0) return;
  if (random() < nu) {
    const id = newSpecies(S, src);
    setCell(S, c, id, 1);
  } else if (src !== cur) setCell(S, c, src, 0);
}

// A cell of a hole is taken by a copy of one of its eight neighbours that is still there, and the more of them there are the likelier it is, so the rim closes in as a clean front.
function refill(S, nu) {
  const c = S.emp[floor(random() * S.nEmp)], cx = c % N, cy = (c - cx) / N;
  let nf = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = (cx + dx + N) % N, ny = (cy + dy + N) % N, id = S.sp[ny * N + nx];
      if (id >= 0) S.pick[nf++] = id;
    }
  }
  if (nf === 0 || random() > pow(nf / 8, 1.4)) return;
  const src = S.pick[floor(random() * nf)];
  if (random() < nu) setCell(S, c, newSpecies(S, src), 1);
  else setCell(S, c, src, 0.3);
}

function warmUp(S, nu, R) {
  ensureOffsets(S, R);
  const NS = 40;
  for (let i = 0; i < NS; i++) newSpecies(S, -1);
  for (let c = 0; c < J; c++) {
    const id = S.al[floor(random() * NS)];
    S.sp[c] = id;
    S.cnt[id]++;
  }
  for (let i = NS - 1; i >= 0; i--) if (S.cnt[S.al[i]] === 0) killSpecies(S, S.al[i]);
  const n = WARM_GENS * J;
  for (let i = 0; i < n; i++) event(S, nu);
  S.pv.set(S.sp);
  S.fa.fill(1);
  S.fl.fill(0);
  S.newIds.length = 0;
  S.nrk = 0;
  for (let i = 0; i < S.nal; i++) S.rk[S.nrk++] = S.al[i];
}

// ---- the expected log-series: the abundance of the species at each rank ----
function expected(S, nu) {
  if (abs(nu - S.refNu) < 1e-6) return;
  S.refNu = nu;
  const al = J * nu, x = J / (J + al), cum = S.cum;
  cum[J + 1] = 0;
  for (let n = J; n >= 1; n--) cum[n] = cum[n + 1] + (al * pow(x, n)) / n;
  for (let k = 0; k < NB; k++) {
    const r = k + 1;
    let v;
    if (r > cum[1]) v = max(0, 1 - (r - cum[1]));
    else {
      let lo = 1, hi = J;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (cum[m] >= r) lo = m;
        else hi = m - 1;
      }
      v = lo + (cum[lo] - r) / max(1e-9, cum[lo] - cum[lo + 1]);
    }
    S.ref[k] = v;
  }
}

// One step of the world: events, holes and their refilling, the fades.
function advance(S, d, nu, k4) {
  S.t += d;
  S.acc += GPS * (1 + S.boost) * J * d;
  let n = floor(S.acc);
  S.acc -= n;
  while (n-- > 0) event(S, nu);
  if (random() < 1 - exp(-d / distGap(k4))) {
    const r = distRad(k4) * (0.75 + 0.5 * random());
    S.discs.push({ x: random() * N, y: random() * N, r, age: 0 });
  }
  for (let q = S.discs.length - 1; q >= 0; q--) {
    const D = S.discs[q], a0 = D.age;
    D.age += d;
    const rc = Math.ceil(D.r);
    for (let dy = -rc; dy <= rc; dy++) {
      for (let dx = -rc; dx <= rc; dx++) {
        const cx = (((floor(D.x) + dx) % N) + N) % N, cy = (((floor(D.y) + dy) % N) + N) % N;
        const ex = floor(D.x) + dx + 0.5 - D.x, ey = floor(D.y) + dy + 0.5 - D.y, dd = sqrt(ex * ex + ey * ey);
        if (dd > D.r) continue;
        const te = (dd / D.r) * CLEAR_T;
        if (te >= a0 && te < D.age) clearCell(S, cy * N + cx);
      }
    }
    if (D.age > RING_T + CLEAR_T) S.discs.splice(q, 1);
  }
  if (S.nEmp > 0) {
    S.fillAcc += S.nEmp * FILL_RATE * d;
    let m = floor(S.fillAcc);
    S.fillAcc -= m;
    while (m-- > 0 && S.nEmp > 0) refill(S, nu);
  }
  const fd = d / 0.35, fk = exp(-d / 0.5), fa = S.fa, fl = S.fl;
  for (let c = 0; c < J; c++) {
    if (fa[c] < 1) fa[c] = min(1, fa[c] + fd);
    if (fl[c] > 0.004) fl[c] *= fk;
    else fl[c] = 0;
  }
}

// The commonest species push each other apart on the colour wheel, slowly, so that neighbours that began as close relatives come to read as different.
function relax(S, d) {
  const M = min(RELAX_M, S.nrk), hue = S.hue, rk = S.rk;
  for (let i = 0; i < M; i++) {
    const a = rk[i];
    let f = 0;
    for (let j = 0; j < M; j++) {
      if (j === i) continue;
      let dl = hue[a] - hue[rk[j]];
      dl -= Math.round(dl);
      const ad = abs(dl);
      if (ad >= RELAX_D) continue;
      const w = 1 - ad / RELAX_D;
      f += (dl === 0 ? (a < rk[j] ? 1 : -1) : dl > 0 ? 1 : -1) * w * w;
    }
    hue[a] += d * RELAX_V * f;
    hue[a] -= floor(hue[a]);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const nu = nuOf(kn[1]), R = reachOf(kn[2]);
  ensureOffsets(S, R);
  if (!S.warm) {
    S.warm = true;
    S.pk = [kn[0], kn[1], kn[2], kn[3]];
    warmUp(S, nu, R);
    ranks(S);
    for (let i = 0; i < 300; i++) relax(S, 1);
    // the last stretch runs with holes at this knob's rate, so that the first picture already has some in it
    for (let i = 0; i < WARM_HOLE_S * 30; i++) {
      advance(S, 1 / 30, nu, kn[3]);
      ranks(S);
    }
    bars(S, 5);
    expected(S, nu);
    for (let k = 0; k < NB; k++) S.refH[k] = hOf(S.ref[k]);
  }
  // turning Speciation or Dispersal speeds the world up for a few seconds, so that the lattice follows the hand
  S.boost = min(BOOST_MAX, S.boost + BOOST_K * (abs(kn[1] - S.pk[1]) / 5 + abs(kn[2] - S.pk[2]) / 2)) * exp(-d / 4);
  S.pk = [kn[0], kn[1], kn[2], kn[3]];
  advance(S, d, nu, kn[3]);
  ranks(S);
  relax(S, d);
  bars(S, d);
  expected(S, nu);
  const ek = 1 - exp(-d / 0.3);
  for (let k = 0; k < NB; k++) S.refH[k] += (hOf(S.ref[k]) - S.refH[k]) * ek;
}

// Species ordered by abundance, most common first; ties keep the older one first.
function ranks(S) {
  const rk = S.rk;
  let m = 0;
  for (let i = 0; i < S.nrk; i++) if (S.alv[rk[i]]) rk[m++] = rk[i];
  for (const id of S.newIds) if (S.alv[id]) rk[m++] = id;
  S.newIds.length = 0;
  S.nrk = m;
  const cnt = S.cnt, born = S.born;
  for (let i = 1; i < m; i++) {
    const id = rk[i], c = cnt[id], b = born[id];
    let j = i - 1;
    while (j >= 0 && (cnt[rk[j]] < c || (cnt[rk[j]] === c && born[rk[j]] > b))) {
      rk[j + 1] = rk[j];
      j--;
    }
    rk[j + 1] = id;
  }
}

function bars(S, d) {
  const top = S.top, rk = S.rk, bx = S.bx, bw = S.bw, bh = S.bh, ba = S.ba;
  top.fill(0);
  const kx = 1 - exp(-d / 0.18), kh = 1 - exp(-d / 0.22), ka = 1 - exp(-d / 0.3);
  for (let k = 0; k < min(NB, S.nrk); k++) {
    const id = rk[k], x0 = barX(k), x1 = barX(k + 1), gap = min(0.8, 0.28 * (x1 - x0)), tw = x1 - x0 - gap;
    top[id] = 1;
    if (ba[id] < 0.002 && bh[id] === 0) {
      bx[id] = x0;
      bw[id] = tw;
    }
    bx[id] += (x0 - bx[id]) * kx;
    bw[id] += (tw - bw[id]) * kx;
    bh[id] += (hOf(S.cnt[id]) - bh[id]) * kh;
    ba[id] += (1 - ba[id]) * ka;
  }
  for (let id = 0; id < CAP; id++) {
    if (top[id] || ba[id] <= 0.002) continue;
    bh[id] += (hOf(S.cnt[id]) - bh[id]) * kh;
    ba[id] -= ba[id] * ka * 1.5;
  }
}

// ---- drawing ----
const vid = new Int16Array(8), vw = new Float32Array(8);
const SHARP = 4, SEAM = 0.28;

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const kn = S.k, hue0 = 0.05 + cl(kn[0], 0, 1), lut = S.lut, rgb = S.rgb, al = S.al;
  // colours of the living species
  for (let i = 0; i < S.nal; i++) {
    const id = al[i];
    let u = S.hue[id] + hue0;
    u -= floor(u);
    const li = ((u * LUT_N) | 0) * 3, lv = S.lift[id], pl = S.pale[id], o = (id + 1) * 3;
    rgb[o] = (lut[li] + (1 - lut[li]) * pl) * lv;
    rgb[o + 1] = (lut[li + 1] + (1 - lut[li + 1]) * pl) * lv;
    rgb[o + 2] = (lut[li + 2] + (1 - lut[li + 2]) * pl) * lv;
  }
  const sp = S.sp, pv = S.pv, fa = S.fa, fl = S.fl, fb = S.fb;
  const colX = S.colX, colW = S.colW, rowY = S.rowY, rowW = S.rowW;
  for (let y = 0; y < 64; y++) {
    const ya = rowY[2 * y] * N, yb = rowY[2 * y + 1] * N, wya = rowW[2 * y], wyb = rowW[2 * y + 1];
    for (let x = 0; x < W; x++) {
      const xa = colX[2 * x], xb = colX[2 * x + 1], wxa = colW[2 * x], wxb = colW[2 * x + 1];
      const cs0 = ya + xa, cs1 = ya + xb, cs2 = yb + xa, cs3 = yb + xb;
      const w0 = wxa * wya, w1 = wxb * wya, w2 = wxa * wyb, w3 = wxb * wyb;
      let nv = 0, wf = 0;
      for (let q = 0; q < 4; q++) {
        const c = q === 0 ? cs0 : q === 1 ? cs1 : q === 2 ? cs2 : cs3, w = q === 0 ? w0 : q === 1 ? w1 : q === 2 ? w2 : w3;
        if (w < 0.003) continue;
        const a = fa[c], aa = a * a * (3 - 2 * a);
        wf += w * fl[c];
        let id = sp[c], i = 0;
        const wa = w * aa;
        if (wa > 0) {
          while (i < nv && vid[i] !== id) i++;
          if (i === nv) { vid[nv] = id; vw[nv++] = 0; }
          vw[i] += wa;
        }
        if (a < 1) {
          id = pv[c];
          i = 0;
          while (i < nv && vid[i] !== id) i++;
          if (i === nv) { vid[nv] = id; vw[nv++] = 0; }
          vw[i] += w * (1 - aa);
        }
      }
      let r = 0, g = 0, b = 0;
      if (nv === 1) {
        const o = (vid[0] + 1) * 3;
        r = rgb[o]; g = rgb[o + 1]; b = rgb[o + 2];
      } else {
        let tot = 0, mx = 0;
        for (let i = 0; i < nv; i++) {
          const w2 = vw[i] * vw[i], v = w2 * w2;
          vw[i] = v;
          tot += v;
        }
        for (let i = 0; i < nv; i++) {
          const q = vw[i] / tot, o = (vid[i] + 1) * 3;
          if (q > mx) mx = q;
          r += q * rgb[o]; g += q * rgb[o + 1]; b += q * rgb[o + 2];
        }
        const sd = 1 - SEAM * (1 - mx) * 2;
        r *= sd; g *= sd; b *= sd;
      }
      if (wf > 0.004) {
        const f = min(1, wf) * 0.85;
        r += (0.98 - r) * f; g += (0.98 - g) * f; b += (1 - b) * f;
      }
      const p = (y * W + x) * 3;
      fb[p] = r; fb[p + 1] = g; fb[p + 2] = b;
    }
  }
  // the white ring round each new hole
  for (const D of S.discs) {
    const rr = D.r * CS * min(1, D.age / CLEAR_T), cx = D.x * CS, cy = D.y * CS;
    const fade = 1 - sm(CLEAR_T, CLEAR_T + RING_T, D.age);
    if (fade <= 0.01) continue;
    const reach = D.r * CS + 4;
    for (let y = max(0, floor(cy - reach)); y <= min(63, floor(cy + reach)); y++) {
      for (let x = max(0, floor(cx - reach)); x <= min(W - 1, floor(cx + reach)); x++) {
        const dd = sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy)), e = (dd - rr) / 1.4;
        const gl = exp(-e * e) * fade * 0.75;
        if (gl < 0.01) continue;
        const p = (y * W + x) * 3;
        fb[p] += (0.95 - fb[p]) * gl;
        fb[p + 1] += (0.97 - fb[p + 1]) * gl;
        fb[p + 2] += (1 - fb[p + 2]) * gl;
      }
    }
  }
  for (let i = 0; i < W * 64; i++) {
    let r = fb[i * 3], g = fb[i * 3 + 1], b = fb[i * 3 + 2];
    const top = max(r, g, b);
    if (top > 1) { r /= top; g /= top; b /= top; }
    display.setPixel(i % W, (i / W) | 0, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
  }
  drawBars(display, S);
}

function drawBars(display, S) {
  const bb = S.bb, rgb = S.rgb;
  bb.fill(0);
  // faint floor
  for (let x = 0; x < W; x++) for (let y = YB; y < H; y++) {
    const p = ((y - 64) * W + x) * 3;
    bb[p] = bb[p + 1] = bb[p + 2] = 0.3;
  }
  // bars, the least common first so that the common ones lie on top
  const order = [];
  for (let id = 0; id < CAP; id++) if (S.ba[id] > 0.01 && S.bh[id] > 0.05) order.push(id);
  order.sort((a, b) => S.bx[b] - S.bx[a]);
  for (const id of order) {
    const left = S.bx[id], right = left + S.bw[id], h = S.bh[id], al = S.ba[id], o = (id + 1) * 3;
    const topY = YB - h;
    for (let x = max(0, floor(left)); x < min(W, Math.ceil(right)); x++) {
      const cx = min(x + 1, right) - max(x, left);
      if (cx <= 0) continue;
      for (let y = max(64, floor(topY)); y < YB; y++) {
        const cy = min(y + 1, YB) - max(y, topY);
        if (cy <= 0) continue;
        const cov = cx * cy * al, fr = (YB - y - 0.5) / max(h, 1), shade = 0.82 + 0.18 * fr, cap = sm(1.6, 0, h - (YB - y - 0.5)) * 0.18;
        const p = ((y - 64) * W + x) * 3;
        for (let c = 0; c < 3; c++) {
          const v = min(1, rgb[o + c] * 1.12 * shade + (1 - rgb[o + c]) * cap);
          bb[p + c] += (v - bb[p + c]) * min(1, cov);
        }
      }
    }
  }
  // the log-series line
  const xc = [], yc = [];
  for (let k = 0; k < NB; k++) {
    xc.push((barX(k) + barX(k + 1)) / 2);
    yc.push(YB - S.refH[k]);
  }
  let k = 0;
  const yl = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const xm = x + 0.5;
    while (k < NB - 2 && xc[k + 1] < xm) k++;
    const t = cl((xm - xc[k]) / (xc[k + 1] - xc[k]), 0, 1);
    yl[x] = yc[k] + (yc[k + 1] - yc[k]) * t;
  }
  for (let x = 0; x < W; x++) {
    const sl = (yl[min(W - 1, x + 1)] - yl[max(0, x - 1)]) / (x === 0 || x === W - 1 ? 1 : 2), nrm = 1 / sqrt(1 + sl * sl);
    for (let y = max(64, floor(yl[x] - 4)); y < min(YB, floor(yl[x] + 5)); y++) {
      const dd = abs(y + 0.5 - yl[x]) * nrm, cov = cl(1.0 + 0.5 - dd, 0, 1) * 0.55;
      if (cov <= 0) continue;
      const p = ((y - 64) * W + x) * 3;
      bb[p] += (0.95 - bb[p]) * cov;
      bb[p + 1] += (0.95 - bb[p + 1]) * cov;
      bb[p + 2] += (1 - bb[p + 2]) * cov;
    }
  }
  for (let y = 64; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = ((y - 64) * W + x) * 3;
      display.setPixel(x, y, (bb[p] * 255 + 0.5) | 0, (bb[p + 1] * 255 + 0.5) | 0, (bb[p + 2] * 255 + 0.5) | 0);
    }
  }
}
