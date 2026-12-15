// ===== Patternflow pattern =====
// Title:   Immersion
// Family:  watershed
// Idea:    A slowly morphing landscape is flooded from its pits by a tide that wanders up and down, each pit holding a lake of its own colour inside its catchment basin, and where the water climbs over the saddle between two basins a pale dam glows, spills and fades as the two lakes become one in the colour of the deeper.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the watershed transform by immersion: a relief is flooded from its minima, each minimum fills its own catchment basin, and a dam stands where two floods would meet (Beucher and Lantuejoul, 1979, and Vincent and Soille's immersion algorithm, 1991, years from memory); the lake that survives a join is the one with the deeper, older minimum, the elder rule of persistence (Edelsbrunner, Letscher and Zomorodian, 2002, from memory). Simplified: the land is sixteen drifting plane waves, basins come from steepest descent over eight neighbours on the LED grid, the level is a share of the area under water instead of a height, and a join takes a second and a half to show so the dam can be seen; pattern round 296
// Round:   296
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=1..4, Level=-1..1, Ruggedness=-1..1
//
// Knob 1: Hue. One turn over the knob carries the eight lake colours and the land round the wheel together. At 0 the lakes run from teal (hue 0.46) through azure, ultramarine and indigo to violet and orchid (0.88) over sand-coloured land; at 0.25 from violet through magenta and red to amber; at 0.5 from red through orange and yellow to green, over slate-blue land.
// Knob 2: Drift. How fast the land morphs and the tide moves, 1 to 4, opening at 2. The model runs 0.35 s for each second of the panel for each unit of the knob: at 2 the main tide wave takes 55 s round, the hills slide 0.2 to 0.8 LED a second and two big lakes join about 20 times a minute; at 1 the tide takes 110 s and joins come 13 a minute, at 4 it takes 28 s and 38. The knob also sets how far into its life the land opens.
// Knob 3: Level. The mean share of the panel under water, -1 to 1, opening at 0: 10 percent at -1, 31 at 0 and 80 at 1. The tide swings the share through a logistic of 1.25 w, w slow waves plus a random walk. Over 300 s, 90 percent of the time the share stood between 3 and 27 percent at -1 (separate pits, a lake each, relief between them), between 10 and 60 at 0, and between 57 and 93 at 1 (one sea or two, islands, a dam flaring now and then).
// Knob 4: Ruggedness. How many pits the land has, -1 to 1, opening at 0.06. It sets the strength of two groups of finer waves (wavelengths 22 to 37 LEDs and 13 to 21) under the broad ones (42 to 90 LEDs), which stay. Without ripples the land has 5 basins on average at -1 (2 to 8), 8 at the opening (2 to 16) and 24 at 1 (14 to 34); the opening is drawn from 5 to 11. A basin under 60 LEDs or 0.22 spreads deep is taken into its neighbour at once.
//
// The model. The height is a sum of sixteen plane waves, six broad, five middle and five fine, each drifting at its own speed (0.25 to 1.1 LED a second, either way), so no two turn at rates that divide each other. The level is set each frame so that a share f of the LEDs lies below it, f = 1 / (1 + exp(-(logit(mean) + 1.25 w))), w four sines of 38.7, 61.9, 107.3 and 17.3 model seconds plus a random walk of time scale 80 s. Each LED is sent to its lowest neighbour (slope over distance) until it reaches a minimum, and each minimum is a basin, kept from frame to frame by matching it to the nearest earlier one within 8 LEDs; a new basin takes the next hue of a golden-ratio sequence over the eight lake colours. The saddle of two neighbouring basins is the lowest, over the LED pairs across their border, of the higher height of the pair. Each pair has a merge value m that climbs to 1 at 0.75 a second while the level is above its saddle and falls to 0 at 3 a second while it is below. Basins joined by m of 0.5 or more are one lake and take the colour of the member with the lowest minimum, less a bonus for age, sliding along the arc in 0.45 s. A dam is a pale bar 2 LEDs wide and 10 to 16 long along the crest at the saddle of two basins of 200 LEDs or more that both hold water, as bright as 1 - m and as the saddle is near the water, with a glow of 3.2 m (1 - m) while the water goes over; the four strongest are drawn.

const W = 64, H = 128, N = W * H, NW = 16, MT = 96, NP = 8;
const { floor, sqrt, sin, cos, exp, abs, min, max, log, PI, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const gauss = () => (random() + random() + random() + random() - 2) * 1.7320508;

const DX = [-1, 0, 1, -1, 1, -1, 0, 1];
const DY = [-1, -1, -1, 0, 0, 1, 1, 1];
const DI = [0.70710678, 1, 0.70710678, 1, 1, 0.70710678, 1, 0.70710678];

const PRE_STEPS = 100, PRE_DT = 0.2;   // run before the first frame
const RISE = 0.75, FALL = 3;           // merge value per second
const PROM = 0.22, MINAREA = 60;       // a basin shallower (in spreads) or smaller (in LEDs) is absorbed
const GROUPS = [[6, 0.07, 0.15], [5, 0.17, 0.28], [5, 0.30, 0.50]];

function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h), f = h - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = i === 0 ? v : i === 1 ? q : i === 2 || i === 3 ? p : i === 4 ? t : v;
  out[o + 1] = i === 0 ? t : i === 1 || i === 2 ? v : i === 3 ? q : p;
  out[o + 2] = i === 0 || i === 1 ? p : i === 2 ? t : i === 3 || i === 4 ? v : q;
}

export function setup(params) {
  const S = {
    ready: false, ouOn: false, tau: 0, frame: 0, R: 0.5, Rs: 0.5, fm: 0.45, fms: 0.45, hue: 0, speed: 1, L: 0, f: 0.4, ou: 0,
    seed: random(), counter: 0, tp: [random() * TAU, random() * TAU, random() * TAU, random() * TAU],
    kx: new Float64Array(NW), ky: new Float64Array(NW), om: new Float64Array(NW), ph: new Float64Array(NW), th: new Float64Array(NW),
    base: new Float64Array(NW), grp: new Uint8Array(NW), amp: new Float64Array(NW), aeff: new Float64Array(NW),
    AS: new Float64Array(W * NW), AC: new Float64Array(W * NW), cy: new Float64Array(NW), sy: new Float64Array(NW),
    minTok: new Int16Array(N), hl: new Float32Array(N), hist: new Uint16Array(128),
    NB: new Int16Array(N * 8), down: new Int16Array(N), tokCell: new Int16Array(N),
    mc: new Int16Array(1024), mTok: new Int16Array(1024), tl: new Int16Array(MT), usedT: new Uint8Array(MT),
    alive: new Uint8Array(MT), tx: new Float32Array(MT), ty: new Float32Array(MT), tage: new Float32Array(MT), tnew: new Uint8Array(MT),
    tpidx: new Uint8Array(MT), tpos: new Float32Array(MT), thm: new Float32Array(MT), tarea: new Int16Array(MT),
    tlow: new Float32Array(MT), tpart: new Int16Array(MT), par: new Int16Array(MT), best: new Int16Array(MT), bsc: new Float32Array(MT),
    Sad: new Float32Array(MT * MT).fill(1e9), Stamp: new Int32Array(MT * MT).fill(-99), Mm: new Float32Array(MT * MT),
    DA: new Float32Array(MT * MT), DG: new Float32Array(MT * MT), Forced: new Uint8Array(MT * MT),
    adj: new Int32Array(2048), nadj: 0, nreal: 0, Ssh: new Float32Array(MT * MT), Sp: new Int16Array(MT * MT), Sq: new Int16Array(MT * MT),
    pick: new Int32Array(4), pickV: new Float32Array(4), lc: new Float32Array(W * 4), gsx: new Float32Array(N), gsy: new Float32Array(N), dam: new Float32Array(N), gxA: new Float32Array(N), gyA: new Float32Array(N),
    palS: new Float32Array((NP + 1) * 3), palD: new Float32Array((NP + 1) * 3), tokS: new Float32Array(MT * 3), tokD: new Float32Array(MT * 3),
    land: [0, 0, 0], tmp: [0, 0, 0],
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        S.NB[(y * W + x) * 8 + d] = nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : ny * W + nx;
      }
  // The waves: stratified in wavenumber inside each group, directions a golden angle apart.
  const a0 = random() * TAU;
  let j = 0;
  for (let g = 0; g < 3; g++) {
    const [n, k0, k1] = GROUPS[g];
    for (let i = 0; i < n; i++, j++) {
      const k = k0 + (k1 - k0) * ((i + random() * 0.8) / n);
      const a = a0 + j * 2.399963 + (random() - 0.5) * 0.5;
      S.kx[j] = k * cos(a);
      S.ky[j] = k * sin(a);
      S.ph[j] = random() * TAU;
      S.om[j] = k * (0.25 + 0.85 * random()) * (random() < 0.5 ? -1 : 1);
      S.base[j] = 0.6 + 0.8 * random();
      S.grp[j] = g;
    }
  }
  params.s = S;
}

function ampFor(S, j, R) {
  const g = S.grp[j];
  return S.base[j] * (g === 0 ? 1 : g === 1 ? 0.04 + 0.65 * R : 0.8 * R * R);
}

// The height at LED centres.
function evalField(S, out) {
  const { kx, ky, th, aeff, AS, AC, cy, sy } = S;
  for (let j = 0; j < NW; j++) {
    const a = aeff[j];
    for (let i = 0; i < W; i++) {
      const p = kx[j] * (i + 0.5) + th[j];
      AS[i * NW + j] = a * sin(p);
      AC[i * NW + j] = a * cos(p);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let j = 0; j < NW; j++) {
      const b = ky[j] * (y + 0.5);
      cy[j] = cos(b);
      sy[j] = sin(b);
    }
    let o = y * W;
    for (let x = 0; x < W; x++, o++) {
      let s = 0;
      const b = x * NW;
      for (let j = 0; j < NW; j++) s += AS[b + j] * cy[j] + AC[b + j] * sy[j];
      out[o] = s;
    }
  }
}

function tideWave(S) {
  const t = S.tau, p = S.tp;
  return 0.5 * sin(TAU * t / 38.7 + p[0]) + 0.32 * sin(TAU * t / 61.9 + p[1]) + 0.24 * sin(TAU * t / 107.3 + p[2]) + 0.12 * sin(TAU * t / 17.3 + p[3]) + S.ou;
}

// The height under which a share f of the LEDs lies.
function quantile(S, f) {
  const { hist, hl } = S;
  hist.fill(0);
  const sc = 128 / 7.2;
  for (let i = 0; i < N; i++) hist[cl(((hl[i] + 3.6) * sc) | 0, 0, 127)]++;
  const goal = f * N;
  let cum = 0;
  for (let b = 0; b < 128; b++) {
    if (cum + hist[b] >= goal) return -3.6 + (b + (hist[b] ? (goal - cum) / hist[b] : 0)) / sc;
    cum += hist[b];
  }
  return 3.6;
}

function pairKey(a, b) {
  return a < b ? a * MT + b : b * MT + a;
}

function killToken(S, t) {
  S.alive[t] = 0;
  for (let k = 0; k < MT; k++) {
    S.Stamp[t * MT + k] = -99;
    S.Stamp[k * MT + t] = -99;
  }
}

// Label the land, keep the basins, work out the lakes.
function analyse(S, dtm, dt) {
  const { hl, down, NB, mc, mTok, tl, usedT, alive, tx, ty, tage, tnew, tpidx, tpos, thm, tarea, tokCell, minTok } = S;
  const { Sad, Stamp, Mm, DA, DG, Forced, adj, tlow, tpart, Ssh, Sp, Sq } = S;
  // steepest descent over eight neighbours
  for (let c = 0; c < N; c++) {
    const h0 = hl[c];
    let best = c, bs = 0;
    for (let d = 0; d < 8; d++) {
      const n = NB[c * 8 + d];
      if (n < 0) continue;
      const s = (h0 - hl[n]) * DI[d];
      if (s > bs) {
        bs = s;
        best = n;
      }
    }
    down[c] = best;
  }
  // every LED to its minimum, with path compression
  let nm = 0;
  for (let c = 0; c < N; c++) {
    let r = c;
    while (down[r] !== r) r = down[r];
    let p = c;
    while (down[p] !== r) {
      const nx = down[p];
      down[p] = r;
      p = nx;
    }
    if (r === c && nm < 1000) mc[nm++] = c;
  }
  // match the minima to the basins of the frame before
  let nt = 0;
  for (let t = 0; t < MT; t++) if (alive[t]) tl[nt++] = t;
  usedT.fill(0);
  for (let i = 0; i < nm; i++) mTok[i] = -1;
  for (;;) {
    let bd = 65, bm = -1, bt = -1;
    for (let i = 0; i < nm; i++) {
      if (mTok[i] >= 0) continue;
      const c = mc[i], mx = c % W, my = (c / W) | 0;
      for (let q = 0; q < nt; q++) {
        const t = tl[q];
        if (usedT[t]) continue;
        const ddx = tx[t] - mx, ddy = ty[t] - my, d2 = ddx * ddx + ddy * ddy;
        if (d2 < bd) {
          bd = d2;
          bm = i;
          bt = t;
        }
      }
    }
    if (bm < 0) break;
    mTok[bm] = bt;
    usedT[bt] = 1;
  }
  for (let q = 0; q < nt; q++) if (!usedT[tl[q]]) killToken(S, tl[q]);
  for (let i = 0; i < nm; i++) {
    let t = mTok[i];
    if (t < 0) {
      for (t = 0; t < MT - 1 && alive[t]; t++);
      if (alive[t]) {
        t = MT - 1;   // out of slots: the last one is shared
      } else {
        alive[t] = 1;
        tnew[t] = 1;
        tage[t] = 0;
        S.counter++;
        const pf = (S.seed + 0.6180339887 * S.counter) % 1;
        tpidx[t] = min(NP - 1, floor(pf * NP));
        tpos[t] = tpidx[t];
      }
      mTok[i] = t;
    }
    const c = mc[i];
    tx[t] = c % W;
    ty[t] = (c / W) | 0;
    thm[t] = hl[c];
    tage[t] += dtm;
    minTok[c] = t;
  }
  tarea.fill(0);
  for (let c = 0; c < N; c++) {
    const t = minTok[down[c]];
    tokCell[c] = t;
    tarea[t]++;
  }
  // saddles between neighbouring basins: the lowest of the higher heights across a border, and where
  let na = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = y * W + x, a = tokCell[c], h0 = hl[c];
      for (let d = 0; d < 4; d++) {
        // right, down-left, down, down-right
        const dx = d === 0 ? 1 : d === 1 ? -1 : d === 2 ? 0 : 1, dy = d === 0 ? 0 : 1;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx, b = tokCell[n];
        if (a === b) continue;
        const k = pairKey(a, b), hn = hl[n], s = h0 > hn ? h0 : hn;
        if (Sad[k] >= 1e9 && na < 2047) adj[na++] = k;
        if (s < Sad[k]) {
          Sad[k] = s;
          Sp[k] = c;
          Sq[k] = n;
        }
      }
    }
  }
  S.nadj = na;
  // the lowest saddle of each basin: a ripple is taken into the basin across it
  for (let t = 0; t < MT; t++) {
    tlow[t] = 1e9;
    tpart[t] = -1;
  }
  for (let i = 0; i < na; i++) {
    const k = adj[i], a = (k / MT) | 0, b = k - a * MT, s = Sad[k];
    if (s < tlow[a]) { tlow[a] = s; tpart[a] = b; }
    if (s < tlow[b]) { tlow[b] = s; tpart[b] = a; }
  }
  let real = 0;
  for (let t = 0; t < MT; t++) {
    if (!alive[t]) continue;
    if (tpart[t] >= 0 && (tarea[t] < MINAREA || tlow[t] - thm[t] < PROM)) Forced[pairKey(t, tpart[t])] = 1;
    else real++;
  }
  S.nreal = real;
  // the merge value of each pair, and the dam it draws
  const L = S.L;
  for (let i = 0; i < na; i++) {
    const k = adj[i], s = Sad[k], tgt = L > s || Forced[k] ? 1 : 0;
    let m;
    if (Stamp[k] < S.frame - 8) m = tgt;
    else {
      m = Mm[k];
      m = tgt > m ? min(tgt, m + RISE * dt) : max(tgt, m - FALL * dt);
    }
    Mm[k] = m;
    Ssh[k] = s;
    Stamp[k] = S.frame;
    DA[k] = (1 - m) * 0.85;
    DG[k] = 3.2 * m * (1 - m);
  }
  // lakes: basins joined by a merge value of a half or more
  const { par, best, bsc } = S;
  for (let t = 0; t < MT; t++) {
    par[t] = t;
    best[t] = -1;
  }
  const find = (x) => {
    while (par[x] !== x) {
      par[x] = par[par[x]];
      x = par[x];
    }
    return x;
  };
  for (let i = 0; i < na; i++) {
    const k = adj[i];
    if (Mm[k] >= 0.5) {
      const a = (k / MT) | 0, b = k - a * MT, ra = find(a), rb = find(b);
      if (ra !== rb) par[ra] = rb;
    }
  }
  for (let t = 0; t < MT; t++) {
    if (!alive[t]) continue;
    const r = find(t), sc = thm[t] - 0.45 * (1 - exp(-tage[t] / 40));
    if (best[r] < 0 || sc < bsc[r]) {
      best[r] = t;
      bsc[r] = sc;
    }
  }
  const kc = 1 - exp(-dt * 2.2);
  for (let t = 0; t < MT; t++) {
    if (!alive[t]) continue;
    const tgt = tpidx[best[find(t)]];
    if (tnew[t]) {
      tpos[t] = tgt;
      tnew[t] = 0;
    } else tpos[t] += (tgt - tpos[t]) * kc;
  }
  for (let i = 0; i < na; i++) {
    Sad[adj[i]] = 1e9;
    Forced[adj[i]] = 0;
  }
}

function sample(a, x, y) {
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
  const i = y0 * W + x0, ox = x0 < W - 1 ? 1 : 0, oy = y0 < H - 1 ? W : 0;
  return (a[i] * (1 - fx) + a[i + ox] * fx) * (1 - fy) + (a[i + oy] * (1 - fx) + a[i + oy + ox] * fx) * fy;
}

// A dam is a pale bar along the crest at the saddle of two basins, 2 LEDs wide, tapered at the ends,
// the crest being the direction of upward curvature there, with a glow round the saddle while the water goes over.
function stamp(dam, x, y, v, rad) {
  const x0 = floor(x), y0 = floor(y), r2 = Math.ceil(rad), rr = rad * rad;
  for (let yy = max(y0 - r2, 0); yy <= min(y0 + r2 + 1, H - 1); yy++) {
    for (let xx = max(x0 - r2, 0); xx <= min(x0 + r2 + 1, W - 1); xx++) {
      const q = (xx - x) * (xx - x) + (yy - y) * (yy - y);
      if (q >= rr) continue;
      const w = v * sm(rad, rad * 0.2, sqrt(q)), o = yy * W + xx;
      if (w > dam[o]) dam[o] = w;
    }
  }
}

function ridges(S) {
  const { dam, hl, adj, nadj, DA, DG, Ssh, Sp, Sq, tarea, thm, pick, pickV } = S, L = S.L;
  dam.fill(0);
  // the four strongest dams are drawn
  let np = 0;
  for (let e = 0; e < nadj; e++) {
    const k = adj[e], A = DA[k], G = DG[k], s = Ssh[k];
    if ((A < 0.012 && G < 0.04) || s > L + 0.4) continue;
    const ta = (k / MT) | 0, tb = k - ta * MT;
    // two lakes: both pits hold water and neither basin is a ripple
    if (min(tarea[ta], tarea[tb]) < 200 || thm[ta] > L - 0.1 || thm[tb] > L - 0.1) continue;
    const up = max(s - L, 0), v = min(1, A * exp(-(up * up) / 0.12) * 1.3 + G);
    if (v < 0.3) continue;
    let i = np < 4 ? np++ : 3;
    if (i === 3 && np === 4 && pickV[3] >= v) continue;
    while (i > 0 && pickV[i - 1] < v) {
      pickV[i] = pickV[i - 1];
      pick[i] = pick[i - 1];
      i--;
    }
    pickV[i] = v;
    pick[i] = k;
  }
  for (let e = 0; e < np; e++) {
    const k = pick[e], v = pickV[e], G = DG[k];
    const p = Sp[k], q = Sq[k];
    const px = ((p % W) + (q % W)) / 2, py = (((p / W) | 0) + ((q / W) | 0)) / 2;
    let ux = -(((q / W) | 0) - ((p / W) | 0)), uy = (q % W) - (p % W);
    const ul = sqrt(ux * ux + uy * uy);
    ux /= ul;
    uy /= ul;
    const xa = cl(px - 2, 0, W - 1), xb = cl(px + 2, 0, W - 1), ya = cl(py - 2, 0, H - 1), yb = cl(py + 2, 0, H - 1);
    const h0 = sample(hl, px, py);
    const a = (sample(hl, xb, py) + sample(hl, xa, py) - 2 * h0) / 4, c = (sample(hl, px, yb) + sample(hl, px, ya) - 2 * h0) / 4;
    const b = (sample(hl, xb, yb) - sample(hl, xb, ya) - sample(hl, xa, yb) + sample(hl, xa, ya)) / 16;
    const l1 = (a + c) / 2 + sqrt(((a - c) / 2) * ((a - c) / 2) + b * b);
    if (l1 > 0.0005) {
      let ex = abs(b) > 1e-9 ? l1 - c : a >= c ? 1 : 0, ey = abs(b) > 1e-9 ? b : a >= c ? 0 : 1;
      const el = sqrt(ex * ex + ey * ey);
      ex /= el;
      ey /= el;
      if (abs(ex * ux + ey * uy) > 0.5) {
        ux = ex;
        uy = ey;
      }
    }
    const half = 4 + 4 * v;
    for (let d = -half; d <= half; d += 0.5) stamp(dam, px + ux * d, py + uy * d, v * sm(0, 3, half - abs(d)), 1.5);
    if (G > 0.04) stamp(dam, px, py, min(0.75, G * 0.9), 8);
  }
}

// Slope in spreads per LED: over 2 LEDs for the shore and crests, over 6 for the relief, to keep its shading broad.
function slopes(S) {
  const { hl, gxA, gyA, gsx, gsy } = S;
  for (let y = 0; y < H; y++) {
    const ym = y > 0 ? -W : 0, yp = y < H - 1 ? W : 0, dyn = (ym ? 1 : 0) + (yp ? 1 : 0);
    const y3a = y > 2 ? y - 3 : 0, y3b = y < H - 4 ? y + 3 : H - 1;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, xm = x > 0 ? -1 : 0, xp = x < W - 1 ? 1 : 0;
      gxA[i] = (hl[i + xp] - hl[i + xm]) / ((xm ? 1 : 0) + (xp ? 1 : 0));
      gyA[i] = (hl[i + yp] - hl[i + ym]) / dyn;
      const x3a = x > 2 ? x - 3 : 0, x3b = x < W - 4 ? x + 3 : W - 1;
      gsx[i] = (hl[y * W + x3b] - hl[y * W + x3a]) / (x3b - x3a);
      gsy[i] = (hl[y3b * W + x] - hl[y3a * W + x]) / (y3b - y3a);
    }
  }
}

function step(S, dt, speed) {
  S.frame++;
  const dtm = dt * speed;
  S.tau += dtm;
  S.Rs += (S.R - S.Rs) * (1 - exp(-dt / 0.5));
  S.fms += (S.fm - S.fms) * (1 - exp(-dt / 0.8));
  if (S.ouOn) S.ou += (-S.ou * dtm) / 80 + 0.07 * sqrt(dtm) * gauss();
  let ss = 0;
  for (let j = 0; j < NW; j++) {
    S.amp[j] = ampFor(S, j, S.Rs);
    ss += S.amp[j] * S.amp[j];
    S.th[j] = S.ph[j] + S.om[j] * S.tau;
  }
  const inv = 1 / sqrt(ss / 2);
  for (let j = 0; j < NW; j++) S.aeff[j] = S.amp[j] * inv;
  evalField(S, S.hl);
  const lg = log(S.fms / (1 - S.fms)) + 1.25 * tideWave(S);
  S.f = 1 / (1 + exp(-lg));
  S.L = quantile(S, S.f);
  analyse(S, dtm, dt);
}

function palette(S) {
  const { palS, palD, tmp } = S, hue = S.hue;
  for (let n = 0; n < NP; n++) {
    const h = 0.46 + 0.42 * (n / (NP - 1)) + hue, warm = n / (NP - 1);
    hsv(h, 0.5 - 0.06 * warm, 0.7, tmp, 0);
    palS.set(tmp, n * 3);
    hsv(h, 0.92, 0.3 - 0.02 * warm, tmp, 0);
    palD.set(tmp, n * 3);
  }
  palS.copyWithin(NP * 3, (NP - 1) * 3, NP * 3);
  palD.copyWithin(NP * 3, (NP - 1) * 3, NP * 3);
  hsv(0.1 + hue, 0.11, 0.56, S.land, 0);
}

function tokenColours(S) {
  const { alive, tpos, palS, palD, tokS, tokD } = S;
  for (let t = 0; t < MT; t++) {
    if (!alive[t]) continue;
    const p = cl(tpos[t], 0, NP - 1), i = floor(p), f = p - i;
    for (let c = 0; c < 3; c++) {
      tokS[t * 3 + c] = palS[i * 3 + c] * (1 - f) + palS[(i + 1) * 3 + c] * f;
      tokD[t * 3 + c] = palD[i * 3 + c] * (1 - f) + palD[(i + 1) * 3 + c] * f;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.speed = cl(k[1], 1, 4) * 0.35;
  S.R = cl((k[3] + 1) / 2, 0, 1);
  S.fm = 0.1 + 0.7 * Math.pow(cl((k[2] + 1) / 2, 0, 1), 1.7);
  palette(S);
  if (!S.ready) {
    S.ready = true;
    S.Rs = S.R;
    S.fms = S.fm;
    // The land opens part-way through its life, further in the faster the knob, and with a count of
    // basins that suits the ruggedness (5 to 11 at the opening): up to six places are tried.
    const R = S.R, mean = 5 + 19 * R * R * R, t0 = 60 + 30 * random() + 40 * S.speed, p = S.tp;
    for (let tr = 0; tr < 6; tr++) {
      S.tau = t0 + 23.7 * tr;
      // The tide starts a little under its mean and rising, so lakes stand apart and are about to join.
      const te = S.tau + PRE_STEPS * PRE_DT * S.speed;
      const others = 0.32 * sin(TAU * te / 61.9 + p[1]) + 0.24 * sin(TAU * te / 107.3 + p[2]) + 0.12 * sin(TAU * te / 17.3 + p[3]);
      p[0] = Math.asin(cl((-0.1 - others) / 0.5, -1, 1)) - TAU * te / 38.7;
      for (let i = 0; i < 3; i++) step(S, PRE_DT, S.speed);
      if (S.nreal >= max(3, 0.55 * mean) && S.nreal <= 1.45 * mean + 1) break;
    }
    for (let i = 3; i < PRE_STEPS; i++) step(S, PRE_DT, S.speed);
    S.ouOn = true;
  }
  step(S, cl(dt || 0, 0, 0.1), S.speed);
  tokenColours(S);
  slopes(S);
  ridges(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.ready) return;
  const { hl, tokCell, tokS, tokD, dam, gxA, gyA, gsx, gsy, land, thm } = S;
  const L = S.L;
  const lr = land[0], lg = land[1], lb = land[2];
  // The light wanders round the north-west; the water breathes in two broad waves.
  const sun = 0.79 + 0.65 * sin(TAU * S.tau / 53.1 + S.tp[1]) + 0.4 * sin(TAU * S.tau / 89.7 + S.tp[2]);
  const lx = 0.78 * cos(sun), ly = 0.78 * sin(sun);
  const w1 = TAU * S.tau / 11.3, w2 = TAU * S.tau / 17.9;
  // A broad light drifts over the panel on two slow waves.
  const { lc } = S;
  for (let x = 0; x < W; x++) {
    lc[x * 4] = sin(0.11 * x + 0.26 * S.tau + S.tp[3]);
    lc[x * 4 + 1] = cos(0.11 * x + 0.26 * S.tau + S.tp[3]);
    lc[x * 4 + 2] = sin(0.04 * x - 0.18 * S.tau + S.tp[0]);
    lc[x * 4 + 3] = cos(0.04 * x - 0.18 * S.tau + S.tp[0]);
  }
  for (let y = 0; y < H; y++) {
    const s1 = sin(-0.05 * y), c1 = cos(-0.05 * y), s2 = sin(0.09 * y), c2 = cos(0.09 * y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x, hv = hl[i], gx = gxA[i], gy = gyA[i];
      const lf = 1 + 0.14 * (lc[x * 4] * c1 + lc[x * 4 + 1] * s1) + 0.11 * (lc[x * 4 + 2] * c2 + lc[x * 4 + 3] * s2);
      const g = sqrt(gx * gx + gy * gy);
      const d = L - hv;
      const dist = d / max(g, 0.015);
      const tc = tokCell[i] * 3;
      // a puddle fades in as its pit fills
      const a = sm(-1.1, 1.1, dist) * sm(0.02, 0.16, L - thm[tokCell[i]]);
      // relief, tinted a little by the colour of its basin
      const sh = cl((lx * gsx[i] + ly * gsy[i]) * 6, -1, 1);
      const ev = cl(-d / 2.5, 0, 1);
      const vf = (0.74 + 0.26 * sh) * (0.82 + 0.18 * ev);
      let r = lr * vf * lf, gg = lg * vf * lf, b = lb * vf * lf;
      r += (tokS[tc] - r) * 0.05;
      gg += (tokS[tc + 1] - gg) * 0.05;
      b += (tokS[tc + 2] - b) * 0.05;
      if (a > 0) {
        const e = exp(-max(d, 0));
        const br = 1 + 0.5 * (lf - 1) + 0.07 * (sin(0.31 * x + 0.17 * y + w1) + sin(-0.12 * x + 0.38 * y - w2));
        let kr = (tokD[tc] + (tokS[tc] - tokD[tc]) * e) * br, kg = (tokD[tc + 1] + (tokS[tc + 1] - tokD[tc + 1]) * e) * br, kb = (tokD[tc + 2] + (tokS[tc + 2] - tokD[tc + 2]) * e) * br;
        // a light rim just inside the shore
        const foam = a * 0.3 * exp(-((dist - 1.5) * (dist - 1.5)) / 2);
        kr += (0.95 - kr) * foam;
        kg += (0.95 - kg) * foam;
        kb += (0.92 - kb) * foam;
        r += (kr - r) * a;
        gg += (kg - gg) * a;
        b += (kb - b) * a;
      }
      const line = dam[i];
      if (line > 0.01) {
        r += (0.97 - r) * line;
        gg += (0.94 - gg) * line;
        b += (0.86 - b) * line;
      }
      display.setPixel(x, y, cl(r * 255 + 0.5, 0, 255) | 0, cl(gg * 255 + 0.5, 0, 255) | 0, cl(b * 255 + 0.5, 0, 255) | 0);
    }
  }
}
