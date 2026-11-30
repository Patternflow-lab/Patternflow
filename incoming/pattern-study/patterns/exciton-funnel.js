// ===== Patternflow pattern =====
// Title:   Exciton Funnel
// Family:  lightharvest
// Idea:    A field of photosynthetic units under a drifting light, each a reaction centre ringed by pigment discs whose energy falls inward, where bright sparks, the excitons, hop from pigment to pigment down the funnel, are lost along the way, and set a centre flashing when they reach it.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: placeholder
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Light=1..3.5, Quench=-1..1, Coupling=-1..1
//
// Knob 1: Hue. placeholder
// Knob 2: Light. placeholder
// Knob 3: Quench. placeholder
// Knob 4: Coupling. placeholder

const W = 64, H = 128, N = W * H;
const { floor, sqrt, sin, cos, exp, log, min, max, abs, tanh, pow, PI, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const expo = (rate) => -log(1 - random()) / rate;
const gauss = () => (random() + random() + random() + random() - 2) * 1.7320508;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

// geometry of a unit, in LEDs
const R1 = 4.7, R2A = 7.8, R2B = 8.7;
const RP = 1.35;                 // pigment disc radius
const RW = [9, 7.2, 4.2];        // absorption weight of the outer, middle and inner ring
const NPU = 19;                  // nodes a unit: the centre, 6 + 6 + 6 pigments
// kinetics
const K0 = 2.8;                  // nearest-neighbour downhill hop rate at coupling 1, per second
const KD = 0.62;                 // decay (heat or fluorescence) rate, per second
const KT = 18;                   // trapping rate at an open centre
const KB = 20;                   // bounce rate out of a closed centre
const KQ = 14;                   // loss rate on a fully quenched pigment
const EQ = 1.6;                  // how far a quenched pigment drops in energy (kT)
const LAMBDA0 = 0.022;           // photons a second a unit of absorption weight at light 1

export function setup(params) {
  const ux = [], uy = [];
  const rows = 7;
  for (let j = 0; j < rows; j++) {
    const y = ((j + 0.5) * H) / rows;
    const xs = j & 1 ? [0, 21.333, 42.667, 64] : [10.667, 32, 53.333];
    for (const x of xs) {
      ux.push(x + (random() - 0.5) * 1.6);
      uy.push(y + (random() - 0.5) * 1.6);
    }
  }
  const NU = ux.length, NN = NU * NPU;
  const X = new Float32Array(NN), Y = new Float32Array(NN), U = new Int16Array(NN), CLS = new Uint8Array(NN);
  const E0 = new Float32Array(NN), THR = new Float32Array(NN), ABS = new Float32Array(NN), HU = new Float32Array(NN);
  const BW = new Float32Array(NN * 4);
  const rcIdx = new Int16Array(NU), sumw = new Float32Array(NU);
  let n = 0;
  for (let u = 0; u < NU; u++) {
    const rot = random() * TAU, sc = 0.97 + 0.06 * random();
    rcIdx[u] = n;
    X[n] = ux[u]; Y[n] = uy[u]; U[n] = u; CLS[n] = 3; E0[n] = -5; THR[n] = 9; ABS[n] = 0;
    n++;
    for (let k = 0; k < 6; k++) {
      const a = rot + (k * PI) / 3 + (random() - 0.5) * 0.08, r = R1 * sc + (random() - 0.5) * 0.5;
      X[n] = ux[u] + r * cos(a); Y[n] = uy[u] + r * sin(a); U[n] = u; CLS[n] = 2;
      E0[n] = -3.2 + (random() - 0.5) * 0.5; THR[n] = 9; ABS[n] = 0.7; HU[n] = 0.09 + (random() - 0.5) * 0.03;
      n++;
    }
    for (let k = 0; k < 12; k++) {
      const a = rot + (k * PI) / 6 + (random() - 0.5) * 0.08;
      const outer = (k & 1) === 0;
      const r = (outer ? R2B : R2A) * sc + (random() - 0.5) * 0.5;
      X[n] = ux[u] + r * cos(a); Y[n] = uy[u] + r * sin(a); U[n] = u;
      CLS[n] = outer ? 0 : 1;
      E0[n] = (outer ? -0.2 : -1.8) + (random() - 0.5) * 0.5;
      THR[n] = outer ? 0.1 + 0.75 * random() : 0.35 + 0.6 * random();
      ABS[n] = outer ? 1.5 : 1.2;
      HU[n] = (outer ? 0.71 : 0.5) + (random() - 0.5) * 0.04;
      n++;
    }
  }
  for (let i = 0; i < NN; i++) {
    sumw[U[i]] += ABS[i];
    BW[i * 4] = 0.2 + 0.3 * random(); BW[i * 4 + 1] = random() * TAU;
    BW[i * 4 + 2] = 0.4 + 0.5 * random(); BW[i * 4 + 3] = random() * TAU;
  }
  // keep pigments apart where the jitter pushed them together
  for (let it = 0; it < 24; it++) {
    for (let i = 0; i < NN; i++) {
      for (let j = i + 1; j < NN; j++) {
        if (CLS[i] === 3 && CLS[j] === 3) continue;
        const dx = X[j] - X[i], dy = Y[j] - Y[i];
        if (dx > 5 || dx < -5 || dy > 5 || dy < -5) continue;
        const d = sqrt(dx * dx + dy * dy) + 1e-6;
        const lim = CLS[i] === 3 || CLS[j] === 3 ? 3.3 : 3.85;
        if (d >= lim) continue;
        const push = (lim - d) * 0.5, nx = dx / d, ny = dy / d;
        if (CLS[i] === 3) { X[j] += nx * push * 2; Y[j] += ny * push * 2; }
        else if (CLS[j] === 3) { X[i] -= nx * push * 2; Y[i] -= ny * push * 2; }
        else { X[i] -= nx * push; Y[i] -= ny * push; X[j] += nx * push; Y[j] += ny * push; }
      }
    }
  }
  // Foerster neighbours in CSR form
  const nbS = new Int32Array(NN + 1), nbI = [], nbW = [];
  for (let i = 0; i < NN; i++) {
    nbS[i] = nbI.length;
    for (let j = 0; j < NN; j++) {
      if (i === j) continue;
      const dx = X[j] - X[i], dy = Y[j] - Y[i];
      if (dx > 9.5 || dx < -9.5 || dy > 9.5 || dy < -9.5) continue;
      const d = sqrt(dx * dx + dy * dy);
      if (d > 9.3) continue;
      let w = min(2, pow(4.5 / d, 6));
      if ((CLS[i] === 3 && CLS[j] === 2) || (CLS[j] === 3 && CLS[i] === 2)) w *= 2.2;
      if (w < 0.015) continue;
      nbI.push(j);
      nbW.push(w);
    }
  }
  nbS[NN] = nbI.length;

  const S = {
    NU, NN, X, Y, U, CLS, E0, THR, ABS, HU, BW, rcIdx, sumw, nbS, nbI: Int16Array.from(nbI), nbW: Float32Array.from(nbW),
    ux: Float32Array.from(ux), uy: Float32Array.from(uy),
    qs: new Float32Array(NN), exc: new Float32Array(NN), flash: new Float32Array(NN), heat: new Float32Array(NN), fluo: new Float32Array(NN),
    q: new Float32Array(NU), rate: new Float32Array(NU), rcUntil: new Float32Array(NU).fill(-1), rcVis: new Float32Array(NU),
    au: Float32Array.from({ length: NU * 3 }, () => 0.55 * gauss()), av: new Float32Array(NU * 3), lvc: new Float32Array(NU * 3).fill(0.8), Iu: new Float32Array(NU).fill(1), lv: new Float32Array(NU).fill(0.8),
    ea: [1, 1, 1], ex: [], pulses: [], rb: new Float64Array(64), rtrap: 0, rq: 0, rdec: KD,
    T: 0, m: 1, Lk: 1, Qk: 0.5, h0: 0, warm: false,
    acc: new Float32Array(N * 3), out: new Uint8Array(N * 3), gnd: new Float32Array(9 * 17),
    c: [0, 0, 0], c2: [0, 0, 0],
    // light field: a drifting spot, three drifting cloud waves, a slow swell of the whole
    ph: [random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU],
    spx: 32, spy: 64, sps: 24, G: 1,
  };
  params.s = S;
}

const CLOUD = [
  [TAU / 44, 0.9, 1.5], [TAU / 61, 2.3, 1.1], [TAU / 97, 4.0, 1.9],
];
function lightField(S, T) {
  const p = S.ph;
  S.spx = 32 + 34 * sin(0.11 * T + p[0]) + 10 * sin(0.23 * T + p[1]);
  S.spy = 64 + 60 * sin(0.083 * T + p[2]) + 14 * sin(0.17 * T + p[3]);
  S.sps = 24 + 6 * sin(0.09 * T + p[4]);
  S.G = 0.9 * exp(0.35 * (0.6 * sin(0.2 * T + p[5]) + 0.5 * sin(0.15 * T + p[6]) + 0.35 * sin(0.33 * T + p[0] + p[3])));
}
function lightAt(S, x, y, T) {
  const dx = x - S.spx, dy = y - S.spy;
  const s = exp(-(dx * dx + dy * dy) / (2 * S.sps * S.sps));
  let c = 0;
  for (let k = 0; k < 3; k++) {
    const w = CLOUD[k], ang = w[1] + 0.07 * sin(0.011 * T * (k + 1) + S.ph[k]);
    c += sin(w[0] * (x * cos(ang) + y * sin(ang)) - w[0] * w[2] * T + S.ph[k + 2]);
  }
  return S.G * (0.42 + 1.25 * s) * exp(0.5 * c * 0.3333) * 1.55;
}

// how bright the pigments and the membrane show in light I: the spatial pattern of the light always reads,
// and the whole picture is a little dimmer at dusk and a little brighter in full sun
function shine(I, Lk) {
  return (0.8 + 0.12 * tanh(1.1 * log(max(I, 0.05) / 0.75))) * (0.82 + 0.18 * tanh(1.2 * log(Lk))) / 0.82;
}

function poisson(mean) {
  const L = exp(-mean);
  let k = 0, p = 1;
  do { k++; p *= random(); } while (p > L);
  return k - 1;
}

// the hop rates out of node i into S.rb (neighbour order), the total of every way out of it
function rates(S, i) {
  const { nbS, nbI, nbW, E0, qs, CLS, U, rb } = S;
  const a = nbS[i], b = nbS[i + 1], m = S.m;
  let tot = 0;
  S.rtrap = 0;
  S.rq = 0;
  S.rdec = KD;
  if (CLS[i] === 3 && S.T < S.rcUntil[U[i]]) {
    let n = 0;
    for (let k = a; k < b; k++) if (CLS[nbI[k]] === 2) n++;
    const r = n ? KB / n : 0;
    for (let k = a; k < b; k++) {
      rb[k - a] = CLS[nbI[k]] === 2 ? r : 0;
      tot += rb[k - a];
    }
    return tot + S.rdec;
  }
  if (CLS[i] === 3) S.rtrap = KT;
  const Ei = E0[i] - EQ * qs[i];
  for (let k = a; k < b; k++) {
    const j = nbI[k], dE = E0[j] - EQ * qs[j] - Ei;
    const r = K0 * m * nbW[k] * (dE <= 0 ? 1 : exp(-dE)) * (CLS[j] === 3 && S.T < S.rcUntil[U[j]] ? 0.25 : 1);
    rb[k - a] = r;
    tot += r;
  }
  S.rq = KQ * qs[i];
  return tot + S.rdec + S.rq + S.rtrap;
}

const travel = (m) => 0.055 + 0.03 / sqrt(m);

function spawn(S, i, t) {
  const e = { cur: i, prev: i, tHop: t, trav: 0, tev: 0, dead: false, kind: 0, tDie: 0, tr: [], t0: t, hops: 0 };
  e.tev = t + expo(rates(S, i));
  S.flash[i] = 1;
  S.ex.push(e);
}

function runEvents(S, e) {
  while (!e.dead && e.tev <= S.T) {
    const i = e.cur, t = e.tev, a = S.nbS[i];
    const tot = rates(S, i);
    let r = random() * tot, j = -1;
    const nb = S.nbS[i + 1] - a;
    for (let k = 0; k < nb; k++) {
      r -= S.rb[k];
      if (r < 0) { j = S.nbI[a + k]; break; }
    }
    if (j >= 0) {
      e.prev = i;
      e.hops++;
      e.cur = j;
      e.tHop = t;
      e.trav = travel(S.m);
      e.tev = t + e.trav + expo(rates(S, j));
      continue;
    }
    r -= S.rdec;
    e.dead = true;
    e.tDie = t;
    if (r < 0) { e.kind = 0; S.fluo[i] = 1; break; }
    r -= S.rq;
    if (r < 0) { e.kind = 1; S.heat[i] = 1; break; }
    if (S.rtrap > 0) {
      e.kind = 2;
      const u = S.U[i];
      S.rcUntil[u] = t + 0.6 + 0.8 * random();
      S.pulses.push({ u, t0: t });
    } else {
      e.kind = 0;
    }
  }
}

function advance(S, dt) {
  S.T += dt;
  const T = S.T;
  lightField(S, T);
  const { NU, NN, U, CLS, THR, ABS, X, Y } = S;
  const aR = 1 - exp(-dt / 6), aQ = 1 - exp(-dt / 3.5), aE = exp(-dt / 0.1), aF = exp(-dt / 0.09), aH = exp(-dt / 0.45), aL = exp(-dt / 0.14);
  for (let u = 0; u < NU; u++) {
    const I = lightAt(S, S.ux[u], S.uy[u], T);
    S.Iu[u] = I;
    // the antenna of each ring wanders in size on its own, a random walk of about 7 s
    const sh = shine(I, S.Lk);
    let sw = 0, lvm = 0;
    for (let c = 0; c < 3; c++) {
      const a = u * 3 + c;
      S.au[a] += -S.au[a] * dt / 7 + 0.55 * sqrt((2 * dt) / 7) * gauss();
      S.av[a] += (S.au[a] - S.av[a]) * (1 - exp(-dt / 1.5));
      S.lvc[a] = sh * max(0.4, 1 + 0.8 * tanh(S.av[a] * 1.5));
      lvm += S.lvc[a] / 3;
      S.ea[c] = exp(S.au[a]);
      sw += RW[c] * S.ea[c];
    }
    S.lv[u] = lvm;
    const mean = LAMBDA0 * I * S.Lk * sw * dt;
    const cnt = poisson(mean);
    for (let c = 0; c < cnt; c++) {
      // pick the pigment that catches it
      let r = random() * sw, pick = S.rcIdx[u] + 1;
      for (let k = 1; k < NPU; k++) {
        const i = S.rcIdx[u] + k;
        r -= ABS[i] * S.ea[CLS[i]];
        if (r < 0) { pick = i; break; }
      }
      if (S.ex.length < 150) spawn(S, pick, T - random() * dt);
    }
    S.rate[u] += (cnt / dt - S.rate[u]) * aR;
    const g = S.rate[u] / (S.rate[u] + 0.45);
    const tq = cl(S.Qk * g, 0, 1);
    S.q[u] += (tq - S.q[u]) * aQ;
    const closed = T < S.rcUntil[u] ? 1 : 0;
    S.rcVis[u] += (closed - S.rcVis[u]) * (1 - exp(-dt * (closed ? 10 : 3.5)));
  }
  for (let i = 0; i < NN; i++) {
    S.qs[i] = THR[i] < 5 ? sm(-0.12, 0.12, S.q[U[i]] - THR[i]) : 0;
    S.exc[i] *= aE;
    S.flash[i] *= aF;
    S.heat[i] *= aH;
    S.fluo[i] *= aL;
  }
  for (const e of S.ex) {
    runEvents(S, e);
    if (!e.dead && T >= e.tHop + e.trav) S.exc[e.cur] = 1;
  }
  // forget the dead once they have faded
  let w = 0;
  for (let k = 0; k < S.ex.length; k++) {
    const e = S.ex[k];
    if (!e.dead || T - e.tDie < 0.35) S.ex[w++] = e;
  }
  S.ex.length = w;
  w = 0;
  for (let k = 0; k < S.pulses.length; k++) if (T - S.pulses[k].t0 < 0.7) S.pulses[w++] = S.pulses[k];
  S.pulses.length = w;
}

// ---------- drawing ----------
function addDisc(acc, x, y, R, r, g, b, a) {
  const x0 = max(0, floor(x - R - 1)), x1 = min(W - 1, floor(x + R + 1));
  const y0 = max(0, floor(y - R - 1)), y1 = min(H - 1, floor(y + R + 1));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      let c = R + 0.5 - sqrt(dx * dx + dy * dy);
      if (c <= 0) continue;
      if (c > 1) c = 1;
      const v = c * c * (3 - 2 * c) * a, o = (yy * W + xx) * 3;
      acc[o] += r * v; acc[o + 1] += g * v; acc[o + 2] += b * v;
    }
  }
}
function addGlow(acc, x, y, sg, r, g, b, a) {
  const R = 2.6 * sg;
  const x0 = max(0, floor(x - R)), x1 = min(W - 1, floor(x + R));
  const y0 = max(0, floor(y - R)), y1 = min(H - 1, floor(y + R));
  const k = -0.5 / (sg * sg);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      const v = exp((dx * dx + dy * dy) * k) * a, o = (yy * W + xx) * 3;
      acc[o] += r * v; acc[o + 1] += g * v; acc[o + 2] += b * v;
    }
  }
}
function addSeg(acc, x0, y0, x1, y1, R, r, g, b, a0, a1) {
  const bx0 = max(0, floor(min(x0, x1) - R - 1)), bx1 = min(W - 1, floor(max(x0, x1) + R + 1));
  const by0 = max(0, floor(min(y0, y1) - R - 1)), by1 = min(H - 1, floor(max(y0, y1) + R + 1));
  const sx = x1 - x0, sy = y1 - y0, l2 = sx * sx + sy * sy + 1e-9;
  for (let yy = by0; yy <= by1; yy++) {
    const dy = yy + 0.5 - y0;
    for (let xx = bx0; xx <= bx1; xx++) {
      const dx = xx + 0.5 - x0;
      const t = cl((dx * sx + dy * sy) / l2, 0, 1);
      const ex = dx - sx * t, ey = dy - sy * t;
      let c = R + 0.5 - sqrt(ex * ex + ey * ey);
      if (c <= 0) continue;
      if (c > 1) c = 1;
      const v = c * c * (3 - 2 * c) * (a0 + (a1 - a0) * t), o = (yy * W + xx) * 3;
      acc[o] += r * v; acc[o + 1] += g * v; acc[o + 2] += b * v;
    }
  }
}

function posOf(S, e, T) {
  const px = S.X, py = S.Y;
  if (e.trav <= 0 || T >= e.tHop + e.trav) return [px[e.cur], py[e.cur]];
  let t = cl((T - e.tHop) / e.trav, 0, 1);
  t = t * t * (3 - 2 * t);
  return [px[e.prev] + (px[e.cur] - px[e.prev]) * t, py[e.prev] + (py[e.cur] - py[e.prev]) * t];
}

function render(S) {
  const acc = S.acc, T = S.T, h0 = S.h0, c = S.c, c2 = S.c2;
  const { NU, NN, X, Y, U, CLS, E0, HU, BW } = S;
  // membrane: a deep green-blue ground, brighter where the light is
  hsv(0.49 + h0, 0.5, 1, c);
  const gx = 9, gy = 17;
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      S.gnd[j * gx + i] = 0.075 * shine(lightAt(S, i * 8, j * 8, T), S.Lk) / 0.8;
    }
  }
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / 8, j0 = min(floor(v), gy - 2), fv = v - j0;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / 8, i0 = min(floor(u), gx - 2), fu = u - i0, id = j0 * gx + i0;
      const g = (S.gnd[id] * (1 - fu) + S.gnd[id + 1] * fu) * (1 - fv) + (S.gnd[id + gx] * (1 - fu) + S.gnd[id + gx + 1] * fu) * fv;
      const o = (y * W + x) * 3;
      acc[o] = c[0] * g; acc[o + 1] = c[1] * g; acc[o + 2] = c[2] * g;
    }
  }
  // each unit's patch of membrane
  for (let u = 0; u < NU; u++) {
    const f = S.rate[u] / (S.rate[u] + 0.5);
    addGlow(acc, S.ux[u], S.uy[u], 7, c[0], c[1], c[2], (0.03 + 0.1 * f) * S.lv[u]);
  }
  // pigments
  hsv(0.075 + h0, 0.95, 1, c2);
  for (let i = 0; i < NN; i++) {
    const k = CLS[i];
    if (k === 3) continue;
    const u = U[i];
    hsv(HU[i] + h0, k === 0 ? 0.6 : k === 1 ? 0.8 : 0.9, 1, c);
    const s = S.qs[i], ex = S.exc[i];
    const bl = 1 + 0.4 * (sin(BW[i * 4] * T + BW[i * 4 + 1]) + sin(BW[i * 4 + 2] * T + BW[i * 4 + 3]));
    const base = (k === 0 ? 0.33 : k === 1 ? 0.28 : 0.27) * S.lvc[u * 3 + (k < 2 ? k : 2)] * bl / 0.8;
    let r = c[0] * (1 - s) + c2[0] * s, g = c[1] * (1 - s) + c2[1] * s, b = c[2] * (1 - s) + c2[2] * s;
    const va = base * (1 - 0.05 * s) * (1 + 0.25 * s) + 0.42 * ex;
    // an excited pigment goes toward white
    r += (1 - r) * ex * 0.32; g += (1 - g) * ex * 0.32; b += (1 - b) * ex * 0.32;
    addDisc(acc, X[i], Y[i], RP, r, g, b, va);
    addGlow(acc, X[i], Y[i], 1.5, r, g, b, 0.06 + 0.14 * ex);
    if (S.heat[i] > 0.03) addGlow(acc, X[i], Y[i], 1.6, c2[0], c2[1], c2[2], 0.55 * S.heat[i]);
    if (S.fluo[i] > 0.03) addGlow(acc, X[i], Y[i], 2.0, r, g, b, 0.75 * S.fluo[i]);
    if (S.flash[i] > 0.03) {
      hsv(0.6 + h0, 0.2, 1, c);
      addGlow(acc, X[i], Y[i], 1.9, c[0], c[1], c[2], 0.9 * S.flash[i]);
    }
  }
  // reaction centres
  for (let u = 0; u < NU; u++) {
    const i = S.rcIdx[u], x = X[i], y = Y[i], vis = S.rcVis[u];
    hsv(0.125 + h0, 0.7, 1, c);
    hsv(0.4 + h0, 0.5, 1, c2);
    const r = c[0] * (1 - vis) + c2[0] * vis, g = c[1] * (1 - vis) + c2[1] * vis, b = c[2] * (1 - vis) + c2[2] * vis;
    const br = (1 - 0.6 * vis) * S.lvc[u * 3 + 2] / 0.8;
    const x0 = max(0, floor(x - 4)), x1 = min(W - 1, floor(x + 4)), y0 = max(0, floor(y - 4)), y1 = min(H - 1, floor(y + 4));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y, d = sqrt(dx * dx + dy * dy);
        const ring = cl((1.05 - abs(d - 1.45)) / 0.8, 0, 1);
        const core = exp(-d * d / (2 * 0.8 * 0.8)) * 0.8;
        const halo = exp(-d * d / (2 * 2.0 * 2.0)) * 0.16;
        const v = (max(ring, core) + halo) * br, o = (yy * W + xx) * 3;
        acc[o] += r * v; acc[o + 1] += g * v; acc[o + 2] += b * v;
      }
    }
  }
  // charge separation: a ring that spreads
  hsv(0.12 + h0, 0.6, 1, c);
  for (const p of S.pulses) {
    const age = (T - p.t0) / 0.55;
    if (age < 0 || age >= 1) continue;
    const i = S.rcIdx[p.u], x = X[i], y = Y[i];
    const rho = 2.6 + 4.2 * (1 - (1 - age) * (1 - age)), a = pow(1 - age, 1.3) * 0.9;
    const x0 = max(0, floor(x - rho - 3)), x1 = min(W - 1, floor(x + rho + 3)), y0 = max(0, floor(y - rho - 3)), y1 = min(H - 1, floor(y + rho + 3));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
        const cv = cl(1.15 - abs(sqrt(dx * dx + dy * dy) - rho), 0, 1);
        const v = cv * cv * (3 - 2 * cv) * a, o = (yy * W + xx) * 3;
        acc[o] += c[0] * v; acc[o + 1] += c[1] * v; acc[o + 2] += c[2] * v;
      }
    }
  }
  // excitons: a comet along the last hops and a spark
  for (const e of S.ex) {
    const dead = e.dead;
    const fade = dead ? max(0, 1 - (T - e.tDie) / (e.kind === 2 ? 0.28 : e.kind === 1 ? 0.12 : 0.2)) : 1;
    let pos;
    if (dead) pos = [X[e.cur], Y[e.cur]];
    else pos = posOf(S, e, T);
    const tr = e.tr;
    if (!dead) {
      const last = tr.length ? tr[tr.length - 1] : null;
      if (!last || (pos[0] - last[0]) * (pos[0] - last[0]) + (pos[1] - last[1]) * (pos[1] - last[1]) > 0.04) tr.push([pos[0], pos[1], T]);
    }
    while (tr.length && T - tr[0][2] > 0.3) tr.shift();
    if (fade <= 0.01) continue;
    hsv(0.12 + h0, 0.22, 1, c);
    hsv(S.CLS[e.cur] === 3 ? 0.12 + h0 : S.HU[e.cur] + h0, 0.6, 1, c2);
    for (let k = 0; k + 1 < tr.length; k++) {
      const a0 = 1 - (T - tr[k][2]) / 0.3, a1 = 1 - (T - tr[k + 1][2]) / 0.3;
      addSeg(acc, tr[k][0], tr[k][1], tr[k + 1][0], tr[k + 1][1], 1.15, c[0], c[1], c[2], 0.45 * a0 * a0, 0.45 * a1 * a1);
    }
    if (tr.length) {
      const l = tr[tr.length - 1], a0 = 1 - (T - l[2]) / 0.3;
      addSeg(acc, l[0], l[1], pos[0], pos[1], 1.15, c[0], c[1], c[2], 0.45 * a0 * a0, 0.6);
    }
    addGlow(acc, pos[0], pos[1], 2.0, c2[0], c2[1], c2[2], 0.28 * fade);
    addDisc(acc, pos[0], pos[1], 1.55, c[0], c[1], c[2], 1.1 * fade);
  }
  // soft clip that keeps the hue
  const out = S.out;
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    let r = acc[o], g = acc[o + 1], b = acc[o + 2];
    const v = max(r, g, b);
    if (v > 0.75) {
      const s = (0.75 + 0.25 * (1 - exp(-(v - 0.75) / 0.25))) / v;
      r *= s; g *= s; b *= s;
    }
    out[o] = r * 255; out[o + 1] = g * 255; out[o + 2] = b * 255;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.h0 = k[0];
  S.Lk = cl(k[1], 1, 3.5) / 2;
  S.Qk = (cl(k[2], -1, 1) + 1) / 2;
  S.m = pow(4, cl(k[3], -1, 1));
  if (!S.warm) {
    S.warm = true;
    lightField(S, 0);
    for (let u = 0; u < S.NU; u++) {
      const I = lightAt(S, S.ux[u], S.uy[u], 0);
      S.rate[u] = LAMBDA0 * I * S.Lk * S.sumw[u];
    }
    for (let a = 0; a < S.NU * 3; a++) S.av[a] = S.au[a];
    for (let i = 0; i < 280; i++) advance(S, 0.05);
  }
  advance(S, cl(dt || 0, 0, 0.1));
  render(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
