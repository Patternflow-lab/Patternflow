// ===== Patternflow pattern =====
// Title:   Isopycnic Bands
// Family:  ultracentrifuge
// Idea:    Two spinning tubes of cesium chloride build an amber density gradient, and each DNA sample dropped in at the meniscus sinks or floats to the layer as dense as itself and settles into a glowing violet, cyan or magenta band that sharpens at speed, blurs when slow and fades as it is drawn off.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: isopycnic density-gradient centrifugation, Matthew Meselson, Franklin Stahl and Jerome Vinograd, 1957 (the Meselson-Stahl experiment of 1958 used it); sedimentation and diffusion follow the Lamm equation, Ole Lamm, 1929
// Round:   299
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=1..3, Load=0..1, Heat=-1..1
//
// Knob 1: Hue. Turns the palette of the bands round the wheel. At 0 the three kinds of band are violet, cyan and magenta over the amber; the glass turns with it once round the wheel, so at the far end it is blue again.
// Knob 2: Speed. The mean rotor speed, 1 to 3 and opening at 2. The gradient slope is 0.9, 1.5 and 2.1 of its unit at 1, 2 and 3, so a faster rotor stretches the amber from pale gold at the meniscus to deep orange at the foot, pulls the bands in toward the middle of the tube, settles them sooner and narrows them by the square root of the slope; a slower one leaves the amber nearly even and spreads the bands out toward the meniscus and the foot, where they blur. The rotor itself wanders from the knob by up to a third either way.
// Knob 3: Load. How much is in the tubes, 0 to 1 and opening at 0. A sample enters every 22 s on average at 0 and every 12 s at 1, carries one to four kinds of DNA instead of one or two, and each kind is brighter. A tube that has run down to fewer than 2 + 2 x Load bands is loaded again at once. At 1 the tubes stand five or six bands each, and the strongest merge into thick colour.
// Knob 4: Heat. Diffusion, -1 to 1 and opening near the middle. The band width goes as the square root of the diffusion, which triples over the range: a cold tube holds bands about 4 LED across at half height, the opening about 6, a hot one about 11. A hot tube also glows brighter and yellower and shows soft convection streaks rising through the amber.
//
// The model. Each tube is one line of 128 cells from the meniscus (cell 0, near the axis) to the foot. The rotor speed w follows a target that changes every 10 to 28 s, by up to a third either way in log, with a lag of 6 s. The solution density follows its equilibrium, a slope g proportional to w squared, with a lag of 11 s, and the mean density of each solution drifts on its own with a memory of 24 s. Each band species has a buoyant density d and moves at a velocity proportional to d minus the solution density, so it sinks where the solution is lighter than it and floats where it is heavier, while it diffuses. It relaxes to a Gaussian round the layer where the two match, of width sqrt(D / (A g)): narrower as the gradient steepens, wider as the heat raises D. The profiles are solved as a flux-limited advection and diffusion in conservation form, so a thin sample layer widens as it sinks, nearby species merge into one band, and a species lighter or denser than the whole gradient piles up against the meniscus or the foot.
// A sample is one to four species of random density, strength and diffusivity that enter as a thin layer under the meniscus and sort themselves on the way down. Each kind follows the drift of the solution by its own share and also wanders a little by itself, so bands pass, merge and part. Each is drawn off after 46 to 106 s (less under load): it fades over about 16 s and is carried toward the foot by the pump. While the rotor speeds up or slows down the layers lean in the tube and straighten again. The two tubes take different loads, since the share of samples and the densities they prefer both wander, and the tube with fewer bands is the likelier to be loaded. The first update runs 120 s of the model before the first frame, so the gradient is formed and three to five bands stand when the pattern opens.

const W = 64, H = 128;
const { floor, min, max, exp, sqrt, pow, tanh, sin, cos } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const ouStep = (v, d, tau, sd) => {
  const a = exp(-d / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};
// A smooth random wander: a critically damped spring pushed by noise, so the position changes without frame-to-frame jitter.
// tau is its memory in seconds and sd the spread it keeps; a[i] is the position and b[i] the velocity.
const smoothWalk = (a, b, i, d, tau, sd) => {
  b[i] += (-(2 / tau) * b[i] - a[i] / (tau * tau)) * d + ((2 * sd) / pow(tau, 1.5)) * sqrt(d) * gauss();
  a[i] += b[i] * d;
};
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}

// ---- the tubes ------------------------------------------------------------
const NT = 2, TX = [5, 35], TW = 24;       // two tubes, 24 LED wide, 6 LED apart
const YT = 4, YB = 124.5, RB = 11;          // open top, rounded bottom
const GL = 2;                               // glass thickness
const YS = 10, YE = 122;                    // the meniscus at the middle, and the foot of the liquid
const CH = (YE - YS) / 128;                 // LED per cell
const BEND = 1.5;                           // the liquid climbs the wall by this much

// ---- the model: cells, LEDs and seconds -----------------------------------
const N = 128, NSP = 22;
const GREF = 1.5;                           // gradient at the opening speed
const K_OPEN = 0.085;                       // 1/s: how fast a band relaxes to its layer at GREF
const A0 = (K_OPEN / GREF) * N;             // cells per second per unit of density difference
const SIG_OPEN = 2.8;                       // cells: band width at the opening, from D and K_OPEN
const D0 = (K_OPEN * SIG_OPEN * SIG_OPEN) / pow(3, 0.06);
const TAU_G = 11;                           // lag of the gradient behind the rotor
const TAU_W = 6;                            // lag of the rotor behind its target
const DRAW = 2.5;                            // cells a second
const ZR = 0.32;                            // rotor speed target spread, log units
const gMean = (k2) => 0.9 + 0.6 * (k2 - 1);
const sOf = (x) => (x - 0.5) * (1 + 0.3 * (x - 0.5));   // density against position, slightly steeper at the bottom
const SF = new Float32Array(N + 1), SC = new Float32Array(N);
for (let i = 0; i <= N; i++) SF[i] = sOf(i / N);
for (let i = 0; i < N; i++) SC[i] = sOf((i + 0.5) / N);
const SL = new Float32Array(N), FX = new Float32Array(N + 1);

// One step of the band profile n (unit mass) of one species: flux-limited advection, then diffusion, in one conservative update.
function stepSp(n, o, dl, am, dd, g, dt, A, vd) {
  for (let i = 1; i < N - 1; i++) {
    const a = n[o + i] - n[o + i - 1], b = n[o + i + 1] - n[o + i];
    SL[i] = a * b > 0 ? (2 * a * b) / (a + b) : 0;
  }
  SL[0] = SL[N - 1] = 0;
  for (let f = 1; f < N; f++) {
    const v = A * am * (dl - g * SF[f]) + vd, c = v * dt;
    const q = v > 0 ? n[o + f - 1] + 0.5 * SL[f - 1] * (1 - c) : n[o + f] - 0.5 * SL[f] * (1 + c);
    FX[f] = v * q - dd * (n[o + f] - n[o + f - 1]);
  }
  FX[0] = FX[N] = 0;
  for (let i = 0; i < N; i++) {
    const v = n[o + i] - dt * (FX[i + 1] - FX[i]);
    n[o + i] = v > 0 ? v : 0;
  }
}

function mkTube() {
  const f = () => new Float32Array(N);
  return {
    n: new Float32Array(NSP * N), act: new Uint8Array(NSP), dl: new Float32Array(NSP), am: new Float32Array(NSP), dm: new Float32Array(NSP),
    amp: new Float32Array(NSP), bt: new Float32Array(NSP), wd: new Float32Array(NSP), wv: new Float32Array(NSP), born: new Float32Array(NSP), life: new Float32Array(NSP), cls: new Uint8Array(NSP), hj: new Float32Array(NSP),
    S: f(), W2: f(), SR: f(), SG: f(), SB: f(), S2: f(), W3: f(), R2: f(), G2: f(), B2: f(),
    gr: f(), gg: f(), gb: f(), br: f(), bg: f(), bb: f(), ba: f(),
  };
}

export function setup(params) {
  const DIN = new Float32Array(W * H), UU = new Float32Array(W * H), TB = new Int8Array(W * H).fill(-1);
  for (let t = 0; t < NT; t++) {
    const xl = TX[t], xr = TX[t] + TW, cx = (xl + xr) / 2;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const px = x + 0.5, py = y + 0.5;
        if (px < xl - 1.5 || px > xr + 1.5 || py < YT - 1.5 || py > YB + 1.5) continue;
        const dxin = min(px - xl, xr - px);
        let d;
        if (py > YB - RB && (px < xl + RB || px > xr - RB)) {
          const ccx = px < cx ? xl + RB : xr - RB;
          d = RB - sqrt((px - ccx) * (px - ccx) + (py - (YB - RB)) * (py - (YB - RB)));
        } else d = min(dxin, YB - py);
        const o = y * W + x;
        DIN[o] = d;
        UU[o] = (px - cx) / ((TW - 2 * GL) / 2);
        TB[o] = t;
      }
  }
  params.st = {
    t: -120, init: false, acc: 0, k: [0, 2, 0, 0.06],
    z: 0, zt: 0, tz: -90, tilt: 0, lastCls: 0, ou: 0, g: gMean(2) * 1.0,
    tubes: [mkTube(), mkTube()], tn: -115, ninj: 0, chk: 0, lq: [-100, -100],
    wT: [0, 0], hT: [0, 0], hv: [0, 0], cd: [0, 0], cv: [0, 0], cT: [-0.07, 0.07],
    col: new Float32Array(32),
    DIN, UU, TB,
    HR: new Float32Array(3 * H), HC: new Float32Array(NT * 3 * W),
  };
}

const fadeOf = (age, life) => (1 - exp(-age / 1.5)) / (1 + exp((age - life) / 8));

// ---- samples --------------------------------------------------------------
const BASE_HUE = [0.745, 0.572, 0.845];       // violet, cyan, magenta at Hue = 0
function addSpecies(st, tube, j, u, t, life) {
  const k3 = st.k[2];
  tube.act[j] = 1;
  tube.dl[j] = GREF * u;
  tube.am[j] = 0.6 + 0.7 * Math.random();
  tube.bt[j] = 0.35 + 1.3 * Math.random();
  tube.wd[j] = 0;
  tube.wv[j] = 0;
  tube.dm[j] = 0.8 + 0.6 * Math.random();
  tube.amp[j] = (0.75 + 0.5 * k3) * (0.5 + 1.0 * Math.random());
  tube.born[j] = t;
  tube.life[j] = max(30, life);
  st.lastCls = (st.lastCls + 1 + floor(Math.random() * 2)) % 3;
  tube.cls[j] = st.lastCls;
  tube.hj[j] = 0.025 * gauss();
  const o = j * N;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const dx = (i - 3) / 1.1;
    const v = exp(-0.5 * dx * dx);
    tube.n[o + i] = v;
    s += v;
  }
  for (let i = 0; i < N; i++) tube.n[o + i] /= s;
}
// A sample holds one to four kinds of DNA of different densities: it enters as one thin layer under the meniscus and sorts itself on the way down.
function inject(st, t, force, refill) {
  // the tube with fewer bands in it is the likelier to be loaded next
  const cnt = [0, 0];
  for (let q = 0; q < NT; q++) {
    const Tq = st.tubes[q];
    for (let j = 0; j < NSP; j++) if (Tq.act[j] && Tq.amp[j] * fadeOf(t - Tq.born[j], Tq.life[j]) > 0.12) cnt[q]++;
  }
  const e0 = exp(st.wT[0]) / (1 + 1.4 * cnt[0]), e1 = exp(st.wT[1]) / (1 + 1.4 * cnt[1]);
  let ti = force >= 0 ? force : cnt[0] === 0 && cnt[1] > 0 ? 0 : cnt[1] === 0 && cnt[0] > 0 ? 1 : Math.random() * (e0 + e1) < e0 ? 0 : 1;
  const k3 = st.k[2];
  const nIn = refill
    ? 1 + (Math.random() < 0.5 * k3 ? 1 : 0)
    : 1 + (Math.random() < 0.3 + 0.35 * k3 ? 1 : 0) + (Math.random() < 0.05 + 0.25 * k3 ? 1 : 0) + (Math.random() < 0.15 * k3 ? 1 : 0);
  const tube = st.tubes[ti];
  const u0 = cl(st.cT[ti] + 0.15 * gauss(), -0.24, 0.24), life0 = (46 + 60 * Math.random()) * (1 - 0.4 * k3);
  let nAct = 0;
  for (let q = 0; q < NSP; q++) if (tube.act[q] && t - tube.born[q] < tube.life[q] + 10) nAct++;
  for (let c = 0, j = 0; c < nIn && nAct < 8; c++) {
    while (j < NSP && tube.act[j]) j++;
    if (j >= NSP) break;
    const u = c === 0 ? u0 : cl(u0 + (Math.random() < 0.5 ? -1 : 1) * (0.09 + 0.12 * Math.random()), -0.26, 0.26);
    addSpecies(st, tube, j, u, t, life0 + 20 * gauss());
    nAct++;
  }
  st.ninj++;
}

// ---- one step of the model ------------------------------------------------
const FIRST = [-78, -46];        // the first samples, so that three or four bands stand when the pattern opens
function simStep(st, d) {
  const t = (st.t += d), k = st.k;
  if (t >= st.tz) {
    st.zt = (Math.random() * 2 - 1) * ZR * (t > -35 && t < 0 ? 0.15 : 1);
    st.tz = t + 10 + 18 * Math.random();
  }
  st.z += (st.zt - st.z) * (1 - exp(-d / TAU_W));
  st.ou = ouStep(st.ou, d, 9, 0.02);
  // While the rotor speeds up or slows down the layers lean in the tube, then straighten again.
  const acc = (st.zt - st.z) / TAU_W;
  st.tilt += (3 * tanh(acc * 40) - st.tilt) * (1 - exp(-d / 6));
  const w2 = gMean(k[1]) * exp(2 * (st.z + st.ou));
  st.g += (w2 - st.g) * (1 - exp(-d / TAU_G));
  for (let q = 0; q < NT; q++) {
    st.wT[q] = ouStep(st.wT[q], d, 160, 0.3);
    st.cT[q] = ouStep(st.cT[q] - (q ? 0.07 : -0.07), d, 220, 0.09) + (q ? 0.07 : -0.07);
  }
  if (t >= st.tn) {
    inject(st, t, st.ninj < 2 && t < 0 ? st.ninj % 2 : -1);
    const m = 60 - 32 * k[2];
    st.tn = st.ninj < FIRST.length && t < 0 ? FIRST[st.ninj] : t + m * (0.7 + 0.6 * Math.random());
    // a layer is always on its way down when the pattern opens
    if (t < -3 && st.tn > -3) st.tn = -3;
  }
  // A tube that has run down to a band or two is loaded again soon, so neither tube stays empty for long.
  st.chk += d;
  if (st.chk >= 0.5 && t > -100) {
    st.chk = 0;
    for (let q = 0; q < NT; q++) {
      const Tq = st.tubes[q];
      let c = 0;
      for (let j = 0; j < NSP; j++) if (Tq.act[j] && Tq.amp[j] * fadeOf(t - Tq.born[j], Tq.life[j]) > 0.12) c++;
      if (c < 2 + 2 * k[2] && t - st.lq[q] > 12) {
        inject(st, t, q, true);
        st.lq[q] = t;
      }
    }
  }
  const A = A0, dh = D0 * pow(3, k[3]), g = st.g;
  for (let q = 0; q < NT; q++) {
    smoothWalk(st.hT, st.hv, q, d, 12, 0.3);
    smoothWalk(st.cd, st.cv, q, d, 16, 0.13);
    st.cd[q] = cl(st.cd[q], -0.3, 0.3);   // the mean density of each solution drifts, and each kind follows it by its own share
  }
  for (let q = 0; q < NT; q++) {
    const tube = st.tubes[q];
    for (let j = 0; j < NSP; j++) {
      if (!tube.act[j]) continue;
      if (t - tube.born[j] > tube.life[j] + 48) {
        tube.act[j] = 0;
        continue;
      }
      // a species that is being drawn off is carried toward the bottom by the flow of the pump
      const age = t - tube.born[j];
      smoothWalk(tube.wd, tube.wv, j, d, 20, 0.09);   // the density of each kind also wanders a little on its own
      stepSp(tube.n, j * N, tube.dl[j] + tube.wd[j] - tube.bt[j] * g * st.cd[q], tube.am[j], dh * tube.dm[j] * exp(st.hT[q]), g, d, A, DRAW * sstep(tube.life[j] - 15, tube.life[j] + 30, age));
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 3), cl(kv[2], 0, 1), cl(kv[3], -1, 1)];
  if (!st.init) {
    st.init = true;
    st.g = gMean(st.k[1]);
    st.tn = FIRST[0];
    while (st.t < 0) simStep(st, 0.05);
  }
  st.acc += cl(dt || 0, 0, 0.1);
  while (st.acc >= 1 / 30) {
    simStep(st, 1 / 30);
    st.acc -= 1 / 30;
  }
}

// ---- drawing --------------------------------------------------------------
const KD = 18;                              // how fast a band's light saturates with its amount

function compose(st) {
  const hue = st.k[0], c = st.col;
  for (let q = 0; q < NT; q++) {
    const T = st.tubes[q], { S, SR, SG, SB } = T;
    S.fill(0);
    T.W2.fill(0);
    SR.fill(0);
    SG.fill(0);
    SB.fill(0);
    for (let j = 0; j < NSP; j++) {
      if (!T.act[j]) continue;
      const age = st.t - T.born[j], a = T.amp[j] * fadeOf(age, T.life[j]);
      if (a < 0.004) continue;
      hsv(BASE_HUE[T.cls[j]] + T.hj[j] + hue, 0.95, 1, c, 0);
      const o = j * N, r = c[0], g = c[1], b = c[2];
      for (let i = 0; i < N; i++) {
        const w = a * T.n[o + i], w2 = w * w * 30;
        S[i] += w;
        T.W2[i] += w2;
        SR[i] += w2 * r;
        SG[i] += w2 * g;
        SB[i] += w2 * b;
      }
    }
    const { S2, R2, G2, B2 } = T;
    for (let i = 0; i < N; i++) {
      const l = i > 0 ? i - 1 : 0, r = i < N - 1 ? i + 1 : N - 1;
      S2[i] = 0.25 * S[l] + 0.5 * S[i] + 0.25 * S[r];
      T.W3[i] = 0.25 * T.W2[l] + 0.5 * T.W2[i] + 0.25 * T.W2[r];
      R2[i] = 0.25 * SR[l] + 0.5 * SR[i] + 0.25 * SR[r];
      G2[i] = 0.25 * SG[l] + 0.5 * SG[i] + 0.25 * SG[r];
      B2[i] = 0.25 * SB[l] + 0.5 * SB[i] + 0.25 * SB[r];
    }
    const g = st.g, hh = st.k[3];
    for (let i = 0; i < N; i++) {
      const s = S2[i];
      let al = 0, cr = 0, cg = 0, cb = 0;
      if (s > 1e-5) {
        al = pow(1 - exp(-KD * s), 1.35);
        al *= sstep(0.05, 0.4, al);
        const inv = 1 / max(1e-9, T.W3[i]), wh = 0.3 * al * al * al * al;
        cr = R2[i] * inv;
        cg = G2[i] * inv;
        cb = B2[i] * inv;
        cr += (255 - cr) * wh;
        cg += (255 - cg) * wh;
        cb += (255 - cb) * wh;
      }
      T.ba[i] = al;
      T.br[i] = cr;
      T.bg[i] = cg;
      T.bb[i] = cb;
      // the solution: pale gold where it is light, deeper amber where it is dense
      const tt = cl(0.5 + g * (SC[i] + st.cd[q]) / 1.3, 0, 1);
      hsv(0.128 + 0.01 * hh - 0.052 * tt, 0.72 + 0.18 * tt, (0.8 + 0.05 * hh) * (1 - 0.1 * tt), c, 8);
      T.gr[i] = c[8];
      T.gg[i] = c[9];
      T.gb[i] = c[10];
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  compose(st);
  const { DIN, UU, TB } = st;
  const gh = st.k[0];
  // Heat haze: soft convection streaks rise through the solution, and they grow with the heat.
  const hzA = 0.015 + 0.085 * pow((st.k[3] + 1) / 2, 1.3), tt = st.t;
  const { HR, HC } = st;
  for (let y = 0; y < H; y++) {
    HR[y] = 0.55 * sin(0.11 * y + 0.43 * tt);
    HR[H + y] = 0.45 * sin(0.19 * y + 0.61 * tt + 1.7);
    HR[2 * H + y] = 0.0;
  }
  for (let q = 0; q < NT; q++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5 - (TX[q] + TW / 2)) / ((TW - 2 * GL) / 2), o = q * 3 * W + x;
      HC[o] = 0.7 + 0.3 * cos(1.1 * u + 0.23 * tt + 2.1 * q);
      HC[o + W] = 0.7 + 0.3 * sin(1.5 * u - 0.19 * tt + 1.3 * q);
      HC[o + 2 * W] = 0;
    }
  // glass colours, left (lit) and right (shaded), turned with Hue
  const gl = st.col, gsh = gh;
  hsv(0.60 + gsh, 0.36, 0.66, gl, 12);
  hsv(0.62 + gsh, 0.5, 0.26, gl, 15);
  hsv(0.60 + gsh, 0.2, 0.62, gl, 18);
  const GLr = gl[12], GLg = gl[13], GLb = gl[14], GRr = gl[15], GRg = gl[16], GRb = gl[17], HLr = gl[18], HLg = gl[19], HLb = gl[20];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x, t = TB[o];
      let r = 5, g = 9, b = 26;
      if (t >= 0) {
        const d = DIN[o], u = UU[o], T = st.tubes[t], py = y + 0.5;
        const cov = cl(d + 0.5, 0, 1);
        if (cov > 0) {
          // glass
          const lk = cl(0.5 - 0.5 * u, 0, 1);
          let gr = GRr + (GLr - GRr) * lk, gg = GRg + (GLg - GRg) * lk, gb = GRb + (GLb - GRb) * lk;
          if (py < YT + 2) {
            gr *= 1.3;
            gg *= 1.3;
            gb *= 1.3;
          }
          r += (gr - r) * cov * 0.95;
          g += (gg - g) * cov * 0.95;
          b += (gb - b) * cov * 0.95;
          const ci = cl(d - GL + 0.5, 0, 1);
          if (ci > 0) {
            // inside the glass: air above the meniscus, solution below it
            const yl = py - YS + BEND * u * u + st.tilt * u;
            const cq = cl(yl + 0.5, 0, 1);
            let ar = 7, ag = 12, ab = 32;
            let pr = ar, pg = ag, pb = ab;
            if (cq > 0) {
              const q = cl(yl / CH - 0.5, 0, N - 1.001), i0 = floor(q), f = q - i0, i1 = i0 + 1;
              const m0 = 1 - f;
              const hc = t * 3 * W + x, hz = 1 + hzA * (HR[y] * HC[hc] + HR[H + y] * HC[hc + W] + HR[2 * H + y] * HC[hc + 2 * W]);
              const sh = (0.52 + 0.48 * sstep(GL, GL + 8, d)) * hz;
              let lr = (T.gr[i0] * m0 + T.gr[i1] * f) * sh;
              let lg = (T.gg[i0] * m0 + T.gg[i1] * f) * sh;
              let lb = (T.gb[i0] * m0 + T.gb[i1] * f) * sh;
              const dk = 0.85 * (1 - sstep(0.1, 2.4, yl));
              lr *= 1 - dk;
              lg *= 1 - dk;
              lb *= 1 - dk;
              const al = (T.ba[i0] * m0 + T.ba[i1] * f) * (0.55 + 0.45 * sstep(GL, GL + 7, d)) * (1 - dk);
              if (al > 0.002) {
                const br = T.br[i0] * m0 + T.br[i1] * f, bg = T.bg[i0] * m0 + T.bg[i1] * f, bb = T.bb[i0] * m0 + T.bb[i1] * f;
                const k = 0.9 * al;
                lr = lr * (1 - k) + br * al;
                lg = lg * (1 - k) + bg * al;
                lb = lb * (1 - k) + bb * al;
              }
              // the highlight down the left side of the tube
              const hu = (u + 0.74) / 0.11, hl = 0.28 * exp(-hu * hu) * (1 - dk) * (0.35 + 0.65 * sstep(GL + 1, GL + 8, d));
              lr += (HLr - lr) * hl;
              lg += (HLg - lg) * hl;
              lb += (HLb - lb) * hl;
              pr = ar + (lr - ar) * cq;
              pg = ag + (lg - ag) * cq;
              pb = ab + (lb - ab) * cq;
            }
            r += (pr - r) * ci;
            g += (pg - g) * ci;
            b += (pb - b) * ci;
          }
        }
      }
      display.setPixel(x, y, floor(min(255, max(0, r))), floor(min(255, max(0, g))), floor(min(255, max(0, b))));
    }
  }
}
