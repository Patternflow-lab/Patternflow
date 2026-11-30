// ===== Patternflow pattern =====
// Title:   Exciton Funnel
// Family:  lightharvest
// Idea:    Twelve large photosynthetic units sit dim on a deep teal membrane under a drifting light, and the bright things are the sparks, the excitons, that hop pigment to pigment down each unit's energy funnel, lighting the pigments they pass, some lost as fluorescence or amber heat and the rest setting a gold reaction centre flashing when they arrive.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the photosynthetic unit, many antenna pigments feeding one reaction centre (Emerson and Arnold, 1932, year from memory), with excitation energy hopping between pigments by dipole-dipole transfer whose rate falls as the sixth power of distance (Theodor Foerster, 1946 to 1948, from memory) and runs downhill in energy along a funnel from blue-absorbing pigments at the rim to red-absorbing ones at the centre; a centre that is closed while it passes its electron on, so that in strong light excitons pile up; non-photochemical quenching, in which the antenna turns the surplus into heat when the light has been strong for a while (Horton and others, 1990s, from memory); and slow blinking of single light-harvesting complexes between bright and dim states (van Grondelle's group, about 2010, from memory). The hops are run as a kinetic Monte Carlo in continuous time (Gillespie, 1977, from memory). Simplified to plain discs on a hex lattice of identical units, four energy levels, one centre a unit, no exciton-exciton annihilation, and a clock slowed by about eleven orders of magnitude so that a hop takes a tenth of a second.
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Light=1..3.5, Quench=-1..1, Coupling=-1..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 the resting pigments are grey-blue (hue 0.62) on the rim, grey-teal (0.54) in the outer ring and grey sea-green (0.40) in the inner ring, a pigment holding an exciton lights violet-blue, teal or amber by its ring, the reaction centres are pale gold (0.12), quenched pigments amber (0.075) and the membrane deep teal (0.49). At 0.25 the centres are green and the membrane purple; at 0.5 the centres are blue and the membrane dark red; at 0.75 the centres are magenta and the membrane olive green.
// Knob 2: Light. How strong the light is, 1 to 3.5 with the opening at 2, as a factor Lk = K2 / 2 on the photon rate: 0.5, 1 and 1.75. Thirty percent of the rate is skylight that does not depend on it, so over 240 s the panel takes 6.0 photons a second at 1, 9.8 at 2 and 14.6 at 3.5, which keeps 5.1, 9.3 and 14.0 excitons alive on average (at the opening 5 to 95 percent of the time between 4 and 16). In stronger light more centres are shut (25, 35 and 46 percent of them at any moment) and more rim and outer-ring pigments are amber (7, 11 and 14 percent); the membrane and the pools under the units also glow a little brighter, 0.85 times at 1 and 1.13 times at 3.5.
// Knob 3: Quench. The strength of the quencher, Qk = (K3 + 1) / 2, so 0, 0.5 at the opening and 1. At -1 no pigment ever turns amber: 11 excitons alive on average, 39 percent of the centres shut, and 44 percent of the excitons die on the antenna as a short flash in their pigment's colour. At the opening 11 percent of the rim and outer-ring pigments glow amber at any moment and 16 percent of the excitons end as a heat glow on one of them. At 1 it is 49 and 55 percent, only 4.5 excitons are alive and 22 percent of the centres are shut: half the rim has gone to a soft amber glow and the sparks run out before they reach a centre.
// Knob 4: Coupling. The hop speed, a factor m = 4^K4 on every Foerster rate, 0.25 at -1, 1.09 at the opening 0.06 and 4 at 1. A pair 6 LED apart hops at 0.55 a second at -1, 2.4 at the opening and 8.8 at 1, and a hop takes 0.15, 0.108 and 0.09 s on screen. At -1 the excitons wander: 59 percent die on the antenna, 27 percent reach a centre, an exciton makes 2.3 hops on average and the fastest tenth of the trips takes 0.37 s; at 1 only 25 percent die there, 62 percent are trapped, it makes 7.7 hops (many are bounces off shut centres) and the fastest tenth takes 0.25 s. The centres flash 2.6, 4.7 and 5.7 times a second over the whole panel.
//
// What is drawn. 12 units on a hex lattice 29.6 LED apart, in 5 rows 25.6 LED apart, two units in the rows 1, 3 and 5 and three in rows 2 and 4, where the two at the edges are half cut off; each unit is moved by up to 1 LED and is about 27 LED across. A unit is a reaction centre, a gold disc about 7 LED across with a bright ring and core, and 13 pigments, each a disc 3.6 LED across with a one LED edge: five in an inner ring at 6 LED and eight on an outer ring at 11 to 11.8 LED, alternately in the middle and rim class, the outer ring turned 26 degrees from the inner one and every disc moved by a fraction of a LED and pushed until no two are closer than 5 LED. At rest the discs are dim and nearly grey, value 0.2 times the ring's antenna factor and a drift of its own, and they take their colour and up to 0.72 of brightness only while they hold an exciton, fading over 0.16 s, so a trail of lit pigments marks the way an exciton went. The bright things are the exciton, a warm white disc 3.5 LED across with a bloom and a comet along the last 0.3 s of its path, the bluish flash where a photon lands, the gold centres, and the gold ring a charge separation sends from 3.8 to 10 LED over 0.6 s. A shut centre dims to a third and turns grey-blue. An exciton lost to a quencher leaves an amber glow that fades in half a second, and a quenched pigment is itself an amber glow 4 LED wide in place of its disc. The ground is a dim teal, brighter where the light is and mottled by sixteen slow waves 26 to 70 LED long drifting at 1.2 to 3.2 LED a second, and under each unit lie three soft pools, one for each ring, the middle one brightening in proportion to the photons the unit has taken lately, so that no patch of the panel is dead.
// How it runs. Every unit has its own photon rate, 0.046 a second for each unit of absorption weight (rim 1.5, outer ring 1.2, inner ring 0.7, four, four and five of them) times 0.3 + 0.7 the light at its place times Lk, so about 0.8 photons a second a unit at the opening, caught on a pigment in proportion to its weight. The exciton sits on a pigment for an exponential time and then hops to a neighbour within 12.4 LED at a rate 2.2 m (6 / d)^6, at most 2.2 times the base, a downhill step in energy at full rate and an uphill one scaled by exp(-dE) with kT as 1; the energies are -0.2, -1.8, -3.2 and -5 for rim, outer ring, inner ring and centre, each moved by 0.25, and the coupling of an inner pigment to the centre is 2.2 times larger. It can also die, 0.62 a second (a life of 1.6 s). At an open centre it is trapped at 18 a second, and the centre then stays shut for 0.5 to 1.1 s, during which an exciton that reaches it bounces back out at 20 a second and the rate into a shut centre is a quarter of the open one. Each unit keeps a quencher level q that follows Qk r / (r + 0.45) with a time of 3.5 s, r being the photons a second it has taken, averaged over 6 s. A rim or outer-ring pigment turns amber once q passes its own threshold (0.10 to 0.85 on the rim, 0.35 to 0.95 in the outer ring, a smooth step 0.24 wide), drops 1.6 kT in energy, so its neighbours' excitons slide into it, and loses what reaches it at 14 a second. The inner ring never quenches. The level settles where the recent light puts it and falls again when the light does, so nothing runs away.
// The light and why it does not return. The light at a place is a spot of Gaussian width 18 to 30 LED that wanders over and off the panel (periods of 76, 57, 37 and 27 s in its two axes), times three cloud waves 44, 61 and 97 LED long that drift at 1.5, 1.1 and 1.9 LED a second, times a swell of the whole panel (0.54 to 1.5 over periods of 19, 31 and 42 s); across the 12 units it runs from 0.4 to 2.5 times its mean (5 and 95 percent). The photons are Poisson and every hop and loss is drawn at random. On top of that each of the three rings of a unit has an antenna size that follows its own random walk with a 7 s memory, which scales the photons it catches (by exp of the walk, a spread of 0.55) and the brightness of its pigments and its pool (0.35 to 2 times), and each pigment drifts on a walk of its own with a 6 s memory between half and one and a half times its brightness. The membrane waves have lengths and speeds that share no period. The recur number over 240 s is 0.45 to 0.53 at the five places and the mean level over 900 s stays within 3 percent. The first call to update runs 14 s of model time in 280 steps with the knobs as they stand, so the first frame already has about 9 excitons in flight and the centres in a mix of open and shut. That one call takes 55 to 85 ms and a frame afterwards about 2 ms.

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
const R1 = 6.0, R2A = 11.0, R2B = 11.8;
const RP = 1.8;                  // pigment disc radius
const RW = [6, 4.8, 3.5];        // absorption weight of the rim, the middle and the inner ring
const NPU = 14;                  // nodes a unit: the centre, 5 inner pigments, 8 on the outer ring
// kinetics
const D0 = 6.0;                  // the distance at which a Foerster pair hops at the base rate
const K0 = 2.2;                  // base hop rate at coupling 1, per second
const KD = 0.62;                 // decay (heat or fluorescence) rate, per second
const KT = 18;                   // trapping rate at an open centre
const KB = 20;                   // bounce rate out of a closed centre
const KQ = 14;                   // loss rate on a fully quenched pigment
const EQ = 1.6;                  // how far a quenched pigment drops in energy (kT)
const LAMBDA0 = 0.046;           // photons a second a unit of absorption weight at light 1

export function setup(params) {
  const ux = [], uy = [];
  const rows = 5;
  for (let j = 0; j < rows; j++) {
    const y = 12.8 + 25.6 * j;
    const xs = j & 1 ? [2.4, 32, 61.6] : [17.2, 46.8];
    for (const x of xs) {
      ux.push(x + (random() - 0.5) * 2);
      uy.push(y + (random() - 0.5) * 2);
    }
  }
  const NU = ux.length, NN = NU * NPU;
  const X = new Float32Array(NN), Y = new Float32Array(NN), U = new Int16Array(NN), CLS = new Uint8Array(NN);
  const E0 = new Float32Array(NN), THR = new Float32Array(NN), ABS = new Float32Array(NN);
  const rcIdx = new Int16Array(NU), sumw = new Float32Array(NU);
  let n = 0;
  for (let u = 0; u < NU; u++) {
    const rot = random() * TAU, sc = 0.97 + 0.06 * random();
    rcIdx[u] = n;
    X[n] = ux[u]; Y[n] = uy[u]; U[n] = u; CLS[n] = 3; E0[n] = -5; THR[n] = 9; ABS[n] = 0;
    n++;
    for (let k = 0; k < 5; k++) {
      const a = rot + (k * TAU) / 5 + (random() - 0.5) * 0.1, r = R1 * sc + (random() - 0.5) * 0.6;
      X[n] = ux[u] + r * cos(a); Y[n] = uy[u] + r * sin(a); U[n] = u; CLS[n] = 2;
      E0[n] = -3.2 + (random() - 0.5) * 0.5; THR[n] = 9; ABS[n] = 0.7;
      n++;
    }
    for (let k = 0; k < 8; k++) {
      const a = rot + 0.45 + (k * TAU) / 8 + (random() - 0.5) * 0.1;
      const outer = (k & 1) === 1;
      const r = (outer ? R2B : R2A) * sc + (random() - 0.5) * 0.6;
      X[n] = ux[u] + r * cos(a); Y[n] = uy[u] + r * sin(a); U[n] = u;
      CLS[n] = outer ? 0 : 1;
      E0[n] = (outer ? -0.2 : -1.8) + (random() - 0.5) * 0.5;
      THR[n] = outer ? 0.1 + 0.75 * random() : 0.35 + 0.6 * random();
      ABS[n] = outer ? 1.5 : 1.2;
      n++;
    }
  }
  for (let i = 0; i < NN; i++) {
    sumw[U[i]] += ABS[i];
  }
  // keep pigments apart where the jitter pushed them together
  for (let it = 0; it < 24; it++) {
    for (let i = 0; i < NN; i++) {
      for (let j = i + 1; j < NN; j++) {
        if (CLS[i] === 3 && CLS[j] === 3) continue;
        const dx = X[j] - X[i], dy = Y[j] - Y[i];
        if (dx > 6 || dx < -6 || dy > 6 || dy < -6) continue;
        const d = sqrt(dx * dx + dy * dy) + 1e-6;
        const lim = CLS[i] === 3 || CLS[j] === 3 ? 4.6 : 5.0;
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
      if (dx > 12.5 || dx < -12.5 || dy > 12.5 || dy < -12.5) continue;
      const d = sqrt(dx * dx + dy * dy);
      if (d > 12.4) continue;
      let w = min(2.2, pow(D0 / d, 6));
      if ((CLS[i] === 3 && CLS[j] === 2) || (CLS[j] === 3 && CLS[i] === 2)) w *= 2.2;
      if (w < 0.01) continue;
      nbI.push(j);
      nbW.push(w);
    }
  }
  nbS[NN] = nbI.length;

  const S = {
    NU, NN, X, Y, U, CLS, E0, THR, ABS, rcIdx, sumw, nbS, nbI: Int16Array.from(nbI), nbW: Float32Array.from(nbW),
    ux: Float32Array.from(ux), uy: Float32Array.from(uy),
    qs: new Float32Array(NN), exc: new Float32Array(NN), flash: new Float32Array(NN), heat: new Float32Array(NN), fluo: new Float32Array(NN),
    q: new Float32Array(NU), rate: new Float32Array(NU), rcUntil: new Float32Array(NU).fill(-1), rcVis: new Float32Array(NU),
    au: Float32Array.from({ length: NU * 3 }, () => 0.55 * gauss()), av: new Float32Array(NU * 3), lvc: new Float32Array(NU * 3).fill(0.8), Iu: new Float32Array(NU).fill(1),
    ap: Float32Array.from({ length: NN }, () => 0.6 * gauss()), apv: new Float32Array(NN), ea: [1, 1, 1], ex: [], pulses: [], rb: new Float64Array(64), rtrap: 0, rq: 0, rdec: KD,
    T: 0, m: 1, Lk: 1, Qk: 0.5, h0: 0, warm: false,
    acc: new Float32Array(N * 3), out: new Uint8Array(N * 3),
    c: [0, 0, 0], c2: [0, 0, 0], c3: [0, 0, 0],
    // light field: a drifting spot, three drifting cloud waves, a slow swell of the whole
    ph: [random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU],
    spx: 32, spy: 64, sps: 24, G: 1,
    // sixteen slow waves in the membrane, each its own length, heading and speed
    gw: Float32Array.from({ length: 16 * 4 }, (_, q) => {
      const k = q >> 2, a = random() * TAU, lam = 26 + 44 * random(), sp = 1.2 + 2 * random();
      const kk = TAU / lam;
      return (q & 3) === 0 ? kk * cos(a) : (q & 3) === 1 ? kk * sin(a) : (q & 3) === 2 ? kk * sp : random() * TAU;
    }),
    gnd: new Float32Array(17 * 33),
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

// how bright the membrane shows in light I: the spatial pattern of the light always reads,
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

const travel = (m) => 0.07 + 0.04 / sqrt(m);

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
      S.rcUntil[u] = t + 0.5 + 0.6 * random();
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
  const { NU, NN, U, CLS, THR, ABS } = S;
  const aR = 1 - exp(-dt / 6), aQ = 1 - exp(-dt / 3.5), aE = exp(-dt / 0.16), aF = exp(-dt / 0.09), aH = exp(-dt / 0.45), aL = exp(-dt / 0.14), aB = 1 - exp(-dt / 1.2);
  for (let u = 0; u < NU; u++) {
    const I = lightAt(S, S.ux[u], S.uy[u], T);
    S.Iu[u] = I;
    // the antenna of each ring wanders in size on its own, a random walk of about 7 s
    const sh = shine(I, S.Lk);
    let sw = 0;
    for (let c = 0; c < 3; c++) {
      const a = u * 3 + c;
      S.au[a] += -S.au[a] * dt / 7 + 0.55 * sqrt((2 * dt) / 7) * gauss();
      S.av[a] += (S.au[a] - S.av[a]) * (1 - exp(-dt / 1.5));
      S.lvc[a] = sh * max(0.35, 1 + 1.0 * tanh(S.av[a] * 1.5));
      S.ea[c] = exp(S.au[a]);
      sw += RW[c] * S.ea[c];
    }
    const mean = LAMBDA0 * (0.3 + 0.7 * I * S.Lk) * sw * dt;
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
    // each pigment drifts between bright and dim states on its own, a random walk of about 6 s
    S.ap[i] += -S.ap[i] * dt / 6 + 0.6 * sqrt((2 * dt) / 6) * gauss();
    S.apv[i] += (S.ap[i] - S.apv[i]) * aB;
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
  const R = 2.4 * sg;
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

// colours of a pigment: dim and nearly grey-blue at rest, its own hue only while it holds an exciton
const REST = [[0.62, 0.34, 0.2], [0.54, 0.38, 0.19], [0.4, 0.3, 0.2]];     // hue, saturation, value
const LIVE = [[0.7, 0.55], [0.5, 0.6], [0.09, 0.75]];                           // hue, saturation

function render(S) {
  const acc = S.acc, T = S.T, h0 = S.h0, c = S.c, c2 = S.c2, c3 = S.c3;
  const { NU, NN, X, Y, U, CLS } = S;
  // membrane: a deep green-blue ground, brighter where the light is
  hsv(0.49 + h0, 0.5, 1, c);
  const gx = 17, gy = 33, gw = S.gw;
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      let n = 0;
      for (let q = 0; q < 16; q++) n += sin(gw[q * 4] * i * 4 + gw[q * 4 + 1] * j * 4 - gw[q * 4 + 2] * T + gw[q * 4 + 3]);
      n *= 0.25;
      S.gnd[j * gx + i] = 0.085 * shine(lightAt(S, i * 4, j * 4, T), S.Lk) / 0.8 * (1 + 0.45 * cl(n, -1.2, 1.2));
    }
  }
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / 4, j0 = min(floor(v), gy - 2), fv = v - j0;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / 4, i0 = min(floor(u), gx - 2), fu = u - i0, id = j0 * gx + i0;
      const g = (S.gnd[id] * (1 - fu) + S.gnd[id + 1] * fu) * (1 - fv) + (S.gnd[id + gx] * (1 - fu) + S.gnd[id + gx + 1] * fu) * fv;
      const o = (y * W + x) * 3;
      acc[o] = c[0] * g; acc[o + 1] = c[1] * g; acc[o + 2] = c[2] * g;
    }
  }
  // each unit's pool of membrane, three soft glows, one for each ring, each breathing with its own antenna,
  // and over them a faint fluorescence in proportion to the photons the unit has taken lately
  hsv(0.5 + h0, 0.62, 1, c);
  for (let u = 0; u < NU; u++) {
    const f = S.rate[u] / (S.rate[u] + 0.5), l = u * 3;
    addGlow(acc, S.ux[u], S.uy[u], 10, c[0], c[1], c[2], 0.05 * S.lvc[l] / 0.8);
    addGlow(acc, S.ux[u], S.uy[u], 6.5, c[0], c[1], c[2], (0.035 + 0.05 * f) * S.lvc[l + 1] / 0.8);
    addGlow(acc, S.ux[u], S.uy[u], 3.8, c[0], c[1], c[2], 0.05 * S.lvc[l + 2] / 0.8);
  }
  // pigments
  hsv(0.075 + h0, 0.95, 1, c3);
  for (let i = 0; i < NN; i++) {
    const k = CLS[i];
    if (k === 3) continue;
    const u = U[i], x = X[i], y = Y[i];
    const s = S.qs[i], ex = min(1, S.exc[i] * 1.2);
    const rs = REST[k], lv = LIVE[k];
    hsv(rs[0] + h0, rs[1], 1, c);
    hsv(lv[0] + h0, lv[1], 1, c2);
    const bl = 1 + 0.5 * tanh(1.5 * S.apv[i]);
    const rest = rs[2] * (0.55 + 0.45 * S.lvc[u * 3 + (k < 2 ? k : 2)] / 0.8) * bl;
    const va = rest + (0.72 - rest) * ex;
    const r = c[0] + (c2[0] - c[0]) * ex, g = c[1] + (c2[1] - c[1]) * ex, b = c[2] + (c2[2] - c[2]) * ex;
    // the disc gives way to a soft amber glow as the pigment turns into a quencher
    const da = va * (1 - 0.85 * s);
    addDisc(acc, x, y, RP, r + (1 - r) * ex * 0.25, g + (1 - g) * ex * 0.25, b + (1 - b) * ex * 0.25, da);
    if (ex > 0.03) addGlow(acc, x, y, 2.3, c2[0], c2[1], c2[2], 0.2 * ex);
    if (s > 0.03) addGlow(acc, x, y, 2.1, c3[0], c3[1], c3[2], 0.22 * s * (0.6 + 0.4 * S.lvc[u * 3 + (k < 2 ? k : 2)] / 0.8));
    if (S.heat[i] > 0.03) addGlow(acc, x, y, 2.8, c3[0], c3[1], c3[2], 0.7 * S.heat[i]);
    if (S.fluo[i] > 0.03) addGlow(acc, x, y, 2.4, c2[0], c2[1], c2[2], 0.6 * S.fluo[i]);
    if (S.flash[i] > 0.03) {
      hsv(0.6 + h0, 0.2, 1, c);
      addGlow(acc, x, y, 2.6, c[0], c[1], c[2], 0.85 * S.flash[i]);
    }
  }
  // reaction centres: a gold disc with a bright ring and core, dim and cool while it is shut
  for (let u = 0; u < NU; u++) {
    const i = S.rcIdx[u], x = X[i], y = Y[i], vis = S.rcVis[u];
    hsv(0.12 + h0, 0.75, 1, c);
    hsv(0.55 + h0, 0.35, 1, c2);
    const r = c[0] * (1 - vis) + c2[0] * vis, g = c[1] * (1 - vis) + c2[1] * vis, b = c[2] * (1 - vis) + c2[2] * vis;
    const br = 1 - 0.68 * vis;
    const x0 = max(0, floor(x - 8)), x1 = min(W - 1, floor(x + 8)), y0 = max(0, floor(y - 8)), y1 = min(H - 1, floor(y + 8));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y, d = sqrt(dx * dx + dy * dy);
        const ring = cl((1.2 - abs(d - 2.4)) / 0.9, 0, 1);
        const core = exp(-d * d / (2 * 1.2 * 1.2)) * 0.75;
        const halo = exp(-d * d / (2 * 3.2 * 3.2)) * 0.2;
        const v = (max(ring, core) + halo) * br, o = (yy * W + xx) * 3;
        acc[o] += r * v; acc[o + 1] += g * v; acc[o + 2] += b * v;
      }
    }
  }
  // charge separation: a ring that spreads
  hsv(0.12 + h0, 0.6, 1, c);
  for (const p of S.pulses) {
    const age = (T - p.t0) / 0.6;
    if (age < 0 || age >= 1) continue;
    const i = S.rcIdx[p.u], x = X[i], y = Y[i];
    const rho = 3.8 + 6.2 * (1 - (1 - age) * (1 - age)), a = pow(1 - age, 1.3) * 0.85;
    const x0 = max(0, floor(x - rho - 3)), x1 = min(W - 1, floor(x + rho + 3)), y0 = max(0, floor(y - rho - 3)), y1 = min(H - 1, floor(y + rho + 3));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
        const cv = cl(1.3 - abs(sqrt(dx * dx + dy * dy) - rho), 0, 1);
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
    hsv(0.12 + h0, 0.2, 1, c);
    const k = S.CLS[e.cur], lv = k === 3 ? [0.12, 0.6] : LIVE[k];
    hsv(lv[0] + h0, lv[1], 1, c2);
    for (let q = 0; q + 1 < tr.length; q++) {
      const a0 = 1 - (T - tr[q][2]) / 0.3, a1 = 1 - (T - tr[q + 1][2]) / 0.3;
      addSeg(acc, tr[q][0], tr[q][1], tr[q + 1][0], tr[q + 1][1], 1.3, c[0], c[1], c[2], 0.5 * a0 * a0, 0.5 * a1 * a1);
    }
    if (tr.length) {
      const l = tr[tr.length - 1], a0 = 1 - (T - l[2]) / 0.3;
      addSeg(acc, l[0], l[1], pos[0], pos[1], 1.3, c[0], c[1], c[2], 0.5 * a0 * a0, 0.65);
    }
    addGlow(acc, pos[0], pos[1], 2.6, c2[0], c2[1], c2[2], 0.32 * fade);
    addDisc(acc, pos[0], pos[1], 1.75, c[0], c[1], c[2], 1.15 * fade);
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
      S.rate[u] = LAMBDA0 * (0.3 + 0.7 * I * S.Lk) * S.sumw[u];
    }
    for (let a = 0; a < S.NU * 3; a++) S.av[a] = S.au[a];
    for (let i = 0; i < S.NN; i++) S.apv[i] = S.ap[i];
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
