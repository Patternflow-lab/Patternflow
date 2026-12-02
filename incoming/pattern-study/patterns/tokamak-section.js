// ===== Patternflow pattern =====
// Title:   Tokamak Section
// Family:  tokamak
// Idea:    The poloidal cross-section of a tokamak plasma fills the panel as a D with its straight side on the left, nested flux surfaces glowing magenta, orange and cream over a pressure glow that is hottest at the core, while magnetic island chains open on the q = 3/2, 2 and 3 surfaces and turn round, two growing chains overlap into a blurred chaotic layer that cools the core, the core ramps up and crashes sideways in a sawtooth, and bright filaments burst out of the edge and die on the wall.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: tokamak (Igor Tamm and Andrei Sakharov, 1951), the D-shaped Miller flux surfaces (Ronald Miller and colleagues, 1998, year from memory), tearing-mode islands with the helical flux (Harold Furth, John Killeen and Marshall Rosenbluth, 1963), island overlap and a stochastic layer (Boris Chirikov, 1979, year from memory), the sawtooth crash and its q = 1 surface (Sigmar von Goeler, 1974, year from memory), edge localised modes (Fritz Wagner and colleagues, 1982, year from memory); drawing original, pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Shape=1.5..2.1, Island=-1..1, Heat=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the flux surfaces run magenta at the edge, red, hot orange and cream at the core, the islands and the wall are cyan to teal, the edge filaments gold, and the vessel ground bottle green.
// Knob 2: Shape. 1.5 to 2.1, opening at 2. Elongation of the section; the triangularity goes with it, 0.2 at 1.5 and 0.5 at 2.1. At 1.5 the D is 81 LED tall with a rounded top and bottom and the divertor legs are long; at 2.1 it is 113 LED tall, pointed at the top and bottom tips on the left, and the legs are short stubs.
// Knob 3: Island. -1 to 1, opening at 0. How wide the tearing islands grow, 0.04 of the minor radius at -1 (a chain 2 LED wide, no overlap), 0.07 at 0 and 0.10 at 1. Near 0 the 3/2 and 2/1 chains overlap now and then; at 1 they overlap whenever both are open, and the chaos layer and the core cooling come often.
// Knob 4: Heat. -1 to 1, opening at 0.06. Heating power: the pressure is more peaked and brighter, the Shafranov shift bigger, the sawtooth ramp and the edge pedestal rebuild faster, so crashes and bursts come about three times as often at 1 as at -1.
//
// What is drawn. A flux surface is a thin line (2 LED across, soft) where the flux label crosses k/7; the label is the Miller radius rho of a point, found for every LED by Newton iteration on R = R0 + a rho cos(theta + asin(delta) sin(theta)), Z = kappa a rho sin(theta), with a Shafranov shift of up to 4 LED so the surfaces crowd on the left, high-field side. The pressure glow is a pedestal at the edge plus a core peak, drawn under the lines. Outside the last surface a scrape-off haze and a dim wall band with tile seams and five slowly warming wall spots sit on a lit green ground. At the bottom an X-point sends two legs to the panel edge and each ends in a strike point.
// Islands. The safety factor is q = 0.75 + 3.05 rho^2, so q = 1, 3/2, 2 and 3 sit at rho 0.29, 0.50, 0.64 and 0.86. At each resonant surface the helical flux is 2 x^2 / w^2 - cos(m xi), x the distance from the surface, with xi = theta - phase, the phase turning at 0.33, 0.17 and -0.12 rad/s so the chains slide round at different speeds (the Mirnov oscillation). Outside the separatrix the surfaces are displaced to sqrt(x^2 - w^2 cos(m xi) / 2); inside are a cyan fill, an O-point glow and a cream separatrix, and the flux surfaces stop at it. Each chain goes through quiet and open stretches of random length, growing like a logistic from a seed and shrinking over 15 s. When w1 + w2 passes the gap between two chains (the Chirikov overlap) the contours between them dissolve into a dim blurred layer, the core cools by a third, and both chains are knocked back until the confinement returns.
// Sawtooth. Inside q = 1 the core ramps up over 20 to 55 s, an m = 1 precursor wobbles it, then it crashes: in 0.3 s the inner surfaces are pushed 3 to 6 LED to one side into a crescent, a cream flash runs round the q = 1 surface, and the core drops to half its heat and builds again. A crash also seeds the 3/2 island. ELMs. Every 9 to 33 s three to seven filaments leave the edge, bulge the outer surfaces, stream through the scrape-off layer as gold streaks and strike the wall, where each leaves a hot spot; the pedestal dips and rebuilds in 6 s. Ten haze lobes in the ground, four waves of brightness and four of tint, and slow drifts of height and shape each run on their own clock (23 to 131 s), and none of them is in the physics.

const W = 64, H = 128, NP = W * H;
const { floor, exp, sin, cos, sqrt, abs, atan2, asin, pow, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => { const u = cl((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

const A = 25.5, CX = 32;      // minor radius and the plasma's horizontal centre, LED
const NC = 6;               // flux surfaces drawn, at rho = k / NC
const RHO1 = 0.286;         // the q = 1 surface
const RW = 1.11;            // where a filament meets the wall, in rho
// resonant chains: poloidal number, surface, width factor, phase rate
const CH = [
  { m: 3, rs: 0.46, k: 1.0, om: 0.33 },
  { m: 2, rs: 0.67, k: 1.12, om: 0.17 },
  { m: 3, rs: 0.89, k: 0.85, om: -0.12 },
];
// slow haze lobes: x, y centre, x and y swing, x and y period (s), radius, strength
const LB = [
  [14, 22, 12, 9, 23, 53, 13, 0.42], [50, 30, 9, 14, 61, 19, 15, -0.2], [20, 100, 10, 12, 43, 67, 14, 0.28],
  [46, 108, 11, 9, 71, 41, 16, -0.15], [32, 8, 16, 5, 53, 79, 12, 0.22], [8, 64, 6, 22, 67, 47, 12, -0.12],
  [56, 66, 6, 24, 27, 59, 12, 0.20], [30, 120, 14, 5, 59, 21, 12, 0.24], [38, 52, 10, 18, 45, 73, 14, -0.1],
  [24, 76, 12, 16, 83, 37, 15, 0.16],
];
// warm and cool patches inside the plasma: x, y centre, x and y swing, x and y period (s), radius, tint
const BL = [
  [30, 40, 10, 14, 13, 19, 9, 0.7], [40, 88, 9, 12, 17, 23, 10, -0.6], [26, 66, 8, 16, 23, 31, 9, 0.65],
  [38, 60, 9, 10, 29, 37, 8, -0.7], [30, 100, 10, 9, 19, 41, 10, 0.55], [34, 30, 8, 10, 37, 27, 9, -0.55],
];
// brightness waves and tint waves: kx, ky, period (s), phase
const GW = [[0.07, 0.04, 17, 0.3], [-0.05, 0.08, 23, 1.7], [0.11, -0.03, 31, 2.9], [0.03, 0.06, 41, 4.4]];
const TW = [[0.06, -0.05, 19, 0.9], [0.09, 0.03, 27, 2.2], [-0.04, 0.07, 37, 3.6], [0.05, 0.05, 47, 5.2]];
// wall spots: angle, period (s) of the glow, drift in rad/s
const WS = [[0.9, 23, 0.05], [2.4, 31, -0.03], [3.9, 19, 0.04], [5.1, 41, -0.045], [0.2, 29, 0.035]]; // wall spots

function knobSet(kv) {
  const k = (i, d) => (isFinite(kv[i]) ? kv[i] : d);
  const sh = cl(k(1, 2), 1.5, 2.1);
  const isl = cl(k(2, 0), -1, 1), heat = cl(k(3, 0.06), -1, 1);
  return {
    hue: cl(k(0, 0), 0, 1), kap: sh, dl: 0.2 + (sh - 1.5) * 0.5, wmax: 0.09 + 0.035 * isl,
    heat, hf: exp(0.55 * heat), h01: (heat + 1) * 0.5,
  };
}

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
  return o;
}

const GX = 17, GY = 33;

function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, kap: kn.kap, dl: kn.dl, kapE: kn.kap, dlE: kn.dl, frame: 0, ready: false,
    RHO: new Float32Array(NP), GR: new Float32Array(NP), TH: new Float32Array(NP), GT: new Float32Array(NP),
    C1: new Float32Array(NP), S1: new Float32Array(NP), C2: new Float32Array(NP), S2: new Float32Array(NP),
    C3: new Float32Array(NP), S3: new Float32Array(NP),
    buf: new Float32Array(NP * 3), lut: new Float32Array(256 * 3), lul: new Float32Array(256 * 3), gg: new Float32Array(GX * GY), gt: new Float32Array(GX * GY),
    isl: [], cy: 62.5, S0: 0.09,
    // sawtooth and ELM state
    sawR: 0.3 + 0.4 * Math.random(), sawT: 28 + 28 * Math.random(), sawAge: 99, sawB: 0, core: 1,
    ped: 0.9, elmNext: 7 + 10 * Math.random(), elmAge: 99, bul: [], fil: [], hit: [],
    shrink: 0, conf: 1, wp: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
    lp: new Float64Array(2 * (LB.length + BL.length)).map(() => Math.random() * TAU), stoch: [0, 0], quenchT: 0, lock: [0, 0, 0],
  };
  for (let j = 0; j < 3; j++) {
    st.isl.push({
      f: [0.8, 0.55, 0.45][j], w: 0.05, ph: TAU * Math.random(), on: 1,
      tm: [30, 45, 20][j] + 20 * Math.random(),
      pp: TAU * Math.random(), pq: 60 + 50 * Math.random(),
    });
  }
  // coarse-grid interpolation weights per LED
  st.ci = new Int32Array(NP); st.fx = new Float32Array(NP); st.fy = new Float32Array(NP);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = min(floor((x + 0.5) / 4), GX - 2), gy = min(floor((y + 0.5) / 4), GY - 2);
    st.ci[y * W + x] = gy * GX + gx;
    st.fx[y * W + x] = (x + 0.5) / 4 - gx; st.fy[y * W + x] = (y + 0.5) / 4 - gy;
  }
  geom(st, 0, 1);
  grads(st, 0, 1);
  st.ready = true;
  return st;
}

// Miller radius and angle of every LED in the rows y0, y0 + step, ...
function geom(st, y0, step) {
  const ka = st.kapE * A, d = asin(cl(st.dlE, 0, 0.9)), S0 = st.S0, cy = st.cy;
  const { RHO, TH, C1, S1, C2, S2, C3, S3 } = st;
  for (let y = y0; y < H; y += step) {
    const v = (cy - (y + 0.5)) / ka;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, u0 = (x + 0.5 - CX) / A;
      let th = st.ready ? TH[i] : atan2(v, u0), rho = 0, sh = 0;
      for (let o = 0; o < 2; o++) {
        const u = u0 - sh;
        for (let it = 0; it < 3; it++) {
          const sT = sin(th), cT = cos(th), a2 = th + d * sT, cA = cos(a2), sA = sin(a2);
          const fp = u * cT + v * sA * (1 + d * cT);
          if (abs(fp) > 1e-5) th -= cl((u * sT - v * cA) / fp, -0.6, 0.6);
        }
        const sT = sin(th), cA = cos(th + d * sT);
        rho = (u * cA + v * sT) / (cA * cA + sT * sT);
        if (rho < 0) { th += PI; rho = -rho; }
        sh = S0 * max(0, 1 - rho * rho);
      }
      if (th > PI) th -= TAU; else if (th < -PI) th += TAU;
      const c = cos(th), s = sin(th);
      RHO[i] = rho; TH[i] = th; C1[i] = c; S1[i] = s;
      C2[i] = 2 * c * c - 1; S2[i] = 2 * s * c; C3[i] = 4 * c * c * c - 3 * c; S3[i] = 3 * s - 4 * s * s * s;
    }
  }
}

// gradient of rho and of theta, per LED
function grads(st, y0, step) {
  const { RHO, GR, GT, C1, S1 } = st;
  for (let y = y0; y < H; y += step) {
    const ym = y > 0 ? y - 1 : y, yp = y < H - 1 ? y + 1 : y;
    for (let x = 0; x < W; x++) {
      const xm = x > 0 ? x - 1 : x, xp = x < W - 1 ? x + 1 : x;
      const i = y * W + x, a = y * W + xm, b = y * W + xp, c = ym * W + x, d = yp * W + x;
      const gx = (RHO[b] - RHO[a]) / (xp - xm), gy = (RHO[d] - RHO[c]) / (yp - ym);
      GR[i] = max(sqrt(gx * gx + gy * gy), 0.006);
      const cx = (C1[b] - C1[a]) / (xp - xm), cyy = (C1[d] - C1[c]) / (yp - ym);
      const sx = (S1[b] - S1[a]) / (xp - xm), sy = (S1[d] - S1[c]) / (yp - ym);
      GT[i] = min(sqrt(cx * cx + cyy * cyy + sx * sx + sy * sy), 0.5);
    }
  }
}

export function setup(params) { params.st = null; }

const rnd = (a, b) => a + (b - a) * Math.random();

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  const kn = st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (d <= 0) return;
  st.t += d;
  const t = st.t, hf = kn.hf;
  // shape: eases to the knob, with its own slow drifts
  const e = 1 - exp(-d / 0.35);
  st.kap += (kn.kap - st.kap) * e; st.dl += (kn.dl - st.dl) * e;
  st.cy = 62.5 + 1.2 * sin(TAU * t / 29.1 + 1) + 0.9 * sin(TAU * t / 17.3 + 4);
  st.S0 += (0.065 + 0.065 * kn.h01 - st.S0) * e;
  st.kapD = 1 + 0.035 * sin(TAU * t / 31.7) + 0.02 * sin(TAU * t / 19.3 + 2);
  st.dlD = 0.05 * sin(TAU * t / 37.3 + 0.5) + 0.03 * sin(TAU * t / 23.1);
  st.kapE = st.kap * st.kapD; st.dlE = cl(st.dl + st.dlD, 0.05, 0.65);
  st.frame++;
  const jt = (w) => d * w + 0.16 * sqrt(d) * (Math.random() + Math.random() + Math.random() - 1.5);
  for (let k = 0; k < LB.length + BL.length; k++) {
    const L = k < LB.length ? LB[k] : BL[k - LB.length];
    st.lp[2 * k] += jt(TAU / L[4]); st.lp[2 * k + 1] += jt(TAU / L[5]);
  }
  st.wp[0] += jt(0.53); st.wp[1] += jt(0.67); st.wp[2] += jt(-0.41); st.wp[3] += jt(0.9); st.wp[4] += jt(-0.7);
  geom(st, st.frame % 12, 12);
  grads(st, (st.frame + 11) % 12, 12);

  // islands
  const isl = st.isl;
  for (let j = 0; j < 3; j++) {
    const I = isl[j], C = CH[j];
    I.ph += d * C.om * (1 + 0.22 * sin(TAU * t / I.pq + I.pp));
    I.tm -= d;
    const wsat = kn.wmax * C.k * (0.95 + 0.1 * sin(TAU * t / I.pq + I.pp * 2));
    if (I.tm <= 0) {
      if (I.on) { I.on = 0; I.tm = rnd(14, 50) / (0.6 + 0.4 * hf); }
      else if (st.lock[j] <= 0) { I.on = 1; I.tm = rnd(34, 85); }
      else I.tm = 3;
    }
    st.lock[j] = max(0, st.lock[j] - d);
    if (I.on) {
      // neoclassical growth: logistic from a seed
      I.f += d * 0.09 * hf * (I.f + 0.12) * (1 - I.f);
    } else {
      I.f -= d * (I.f - 0.08) / (15 / hf);
    }
    if (st.shrink > 0 && j < 2) I.f -= d * (I.f - 0.08) / 5;
    I.f = cl(I.f, 0, 1);
    I.w = 0.012 + I.f * (wsat - 0.012);
  }
  // overlap of neighbouring chains, and what it does
  const sg = [(isl[0].w + isl[1].w) / abs(CH[1].rs - CH[0].rs), (isl[1].w + isl[2].w) / abs(CH[2].rs - CH[1].rs)];
  for (let p = 0; p < 2; p++) st.stoch[p] += (sm(0.8, 1.05, sg[p]) - st.stoch[p]) * (1 - exp(-d / 1.6));
  const sMax = max(st.stoch[0], st.stoch[1]);
  if (sMax > 0.6) st.quenchT += d; else st.quenchT = max(0, st.quenchT - d * 0.5);
  st.shrink = max(0, st.shrink - d);
  if (st.quenchT > 5) {
    // the mode locks and the chains are knocked back; they stay shut for a while
    st.quenchT = 0; st.shrink = 12;
    for (let j = 0; j < 3; j++) { isl[j].on = 0; isl[j].tm = rnd(20, 60); st.lock[j] = rnd(16, 40); }
  }
  const ct = 1 - 0.38 * sMax;
  st.conf += (ct - st.conf) * (1 - exp(-d / (ct < st.conf ? 2.5 : 7)));

  // sawtooth
  st.sawAge += d;
  st.sawR += d / (st.sawT / hf);
  if (st.sawR >= 1) {
    st.sawR = 0; st.sawAge = 0; st.sawT = rnd(20, 55);
    st.sawB = rnd(-0.9, 0.9) + (Math.random() < 0.3 ? PI : 0);
    st.sawS = rnd(0.8, 1.1);
    isl[0].f = min(1, isl[0].f + rnd(0.12, 0.3)); if (st.lock[0] <= 0) { isl[0].on = 1; isl[0].tm = rnd(30, 60); }
  }
  // ELM
  st.elmAge += d;
  st.ped += (1 - st.ped) * (1 - exp(-d / (6 / hf)));
  if (t > st.elmNext) {
    st.elmNext = t + rnd(9, 33) / hf; st.elmAge = 0; st.ped = 0.38;
    const n = floor(rnd(3, 8)), c0 = rnd(0, TAU);
    st.bul = [];
    for (let f = 0; f < n; f++) {
      let th = c0 + (f + rnd(-0.3, 0.3)) * TAU / n;
      th = th - TAU * floor((th + PI) / TAU);
      // keep the filaments off the pointed bottom tip where the legs run
      if (th < -1.2 && th > -1.95) th += 0.8;
      st.bul.push({ c: cos(th), s: sin(th), A: rnd(0.045, 0.075) });
      st.fil.push({ th, age: -rnd(0, 0.35), v: rnd(0.18, 0.34), al: rnd(0.75, 1) });
    }
  }
  for (let f = st.fil.length - 1; f >= 0; f--) {
    const F = st.fil[f]; F.age += d;
    if (F.age > 0) {
      const p = fwd(st, F.th, 1 + F.v * F.age);
      if (1 + F.v * F.age > RW || p[0] < -1 || p[0] > W + 1 || p[1] < -1 || p[1] > H + 1) {
        st.hit.push({ x: cl(p[0], 0, W - 1), y: cl(p[1], 0, H - 1), age: 0 });
        st.fil.splice(f, 1);
      }
    }
  }
  for (let h = st.hit.length - 1; h >= 0; h--) { st.hit[h].age += d; if (st.hit[h].age > 1.4) st.hit.splice(h, 1); }
}

// panel position of (theta, rho) outside the surface
function fwd(st, th, rho) {
  const d = asin(cl(st.dlE, 0, 0.9));
  const sh = st.S0 * max(0, 1 - rho * rho);
  return [CX + A * (rho * cos(th + d * sin(th)) + sh), st.cy - st.kapE * A * rho * sin(th)];
}

// ---- drawing -------------------------------------------------------------------------------
const tmp = [0, 0, 0];
const GROUND = [0, 0, 0];

function paint(st) {
  const kn = st.kn, t = st.t, b = st.buf, lut = st.lut, lul = st.lul;
  const { RHO, GR, GT, TH, C1, S1, C2, S2, C3, S3, ci, fx, fy } = st;
  const hue = kn.hue, h01 = kn.h01;
  // palette: magenta edge, red, hot orange, cream core
  for (let k = 0; k < 256; k++) {
    const u = k / 255;
    hsv(0.865 + 0.2 * u + hue, 0.95 - 0.1 * u, 0.36 + 0.5 * pow(u, 0.9), tmp);
    lut[k * 3] = tmp[0]; lut[k * 3 + 1] = tmp[1]; lut[k * 3 + 2] = tmp[2];
    hsv(0.92 + 0.22 * u + hue, 0.85 - 0.72 * sm(0.55, 1, u), 0.62 + 0.38 * u, tmp);
    lul[k * 3] = tmp[0]; lul[k * 3 + 1] = tmp[1]; lul[k * 3 + 2] = tmp[2];
  }
  // haze, brightness and tint fields on a 4 LED grid
  const gg = st.gg, gt = st.gt;
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
    const x = gx * 4, y = gy * 4;
    let g = 1, tn = 0;
    for (let k = 0; k < LB.length; k++) {
      const L = LB[k];
      const dx = x - L[0] - L[2] * sin(st.lp[2 * k]), dy = y - L[1] - L[3] * sin(st.lp[2 * k + 1]);
      g += L[7] * exp(-(dx * dx + dy * dy) / (L[6] * L[6]));
    }
    for (let k = 0; k < BL.length; k++) {
      const L = BL[k], q = LB.length + k;
      const dx = x - L[0] - L[2] * sin(st.lp[2 * q]), dy = y - L[1] - L[3] * sin(st.lp[2 * q + 1]);
      tn += L[7] * exp(-(dx * dx + dy * dy) / (L[6] * L[6]));
    }
    for (let k = 0; k < 4; k++) {
      g += 0.07 * sin(GW[k][0] * x + GW[k][1] * y + TAU * t / GW[k][2] + GW[k][3]);
      tn += sin(TW[k][0] * x + TW[k][1] * y + TAU * t / TW[k][2] + TW[k][3]) * 0.4;
    }
    gg[gy * GX + gx] = g; gt[gy * GX + gx] = tn;
  }
  // islands for this frame
  const IS = [];
  for (let j = 0; j < 3; j++) {
    const I = st.isl[j], C = CH[j];
    const rs = C.rs + 0.008 * sin(TAU * t / (71 + 23 * j) + j);
    IS.push({ w: I.w, rs, m: C.m, cp: cos(I.ph), sp: sin(I.ph), on: I.w > 0.014, vis: sm(0.014, 0.034, I.w) });
  }
  const wp = st.wp, wc = [cos(wp[0]), cos(wp[1]), cos(wp[2])], ws = [sin(wp[0]), sin(wp[1]), sin(wp[2])];
  const qc = [cos(wp[3]), cos(wp[4])], qs = [sin(wp[3]), sin(wp[4])];
  const s12 = st.stoch[0], s23 = st.stoch[1], sSm = max(s12, s23);
  const lo12 = IS[0].rs - 0.4 * IS[0].w - 0.01, hi12 = IS[1].rs + 0.4 * IS[1].w + 0.01;
  const lo23 = IS[1].rs - 0.4 * IS[1].w - 0.01, hi23 = IS[2].rs + 0.4 * IS[2].w + 0.01;
  // sawtooth
  const sa = st.sawAge, sr = st.sawR;
  let shift = 0;
  if (sa < 2.6) shift = st.sawS * (sa < 0.32 ? sm(0, 0.32, sa) : exp(-(sa - 0.32) / 0.8)) * RHO1;
  shift += RHO1 * 0.16 * sm(0.5, 1, sr) * sin(0.55 * t);
  const sbc = cos(st.sawB), sbs = sin(st.sawB);
  const flash = sa < 2.2 ? exp(-sa / 0.55) * sm(0, 0.1, sa) : 0;
  const fth = st.sawB + 11 * min(sa, 0.8);
  const fc = cos(fth), fs = sin(fth);
  const coreLvl = 0.55 + 0.45 * pow(sr, 1.2) + (sa < 1.6 ? (sa < 0.3 ? 0.18 * sa / 0.3 : 0.18 * exp(-(sa - 0.3) / 0.35)) : 0) - (sa < 4 ? 0.45 * (1 - exp(-sa / 0.25)) * exp(-sa / 1.4) : 0);
  // elm bulges
  const elmAmp = st.elmAge < 5 ? exp(-st.elmAge / 0.8) * sm(0, 0.15, st.elmAge) : 0;
  const bul = st.bul;
  const pedL = st.ped * (0.82 + 0.18 * h01);
  const xA = CX + A * st.S0, kA = st.kapE * A, cy = st.cy;
  const conf = st.conf, cool = 1 - conf;
  const pw = 1.35 + 0.8 * h01;
  const bright = 0.86 + 0.14 * h01;
  // ground and wall colours
  const ghue = 0.42 + hue;
  const xX = CX - A * st.dlE, yX = cy + kA;
  const sepCol = hsv(0.46 + hue, 0.22, 1, [0, 0, 0]), cycol = hsv(0.5 + hue, 0.7, 0.82, [0, 0, 0]);
  const wallCol = hsv(0.47 + hue, 0.35, 0.95, [0, 0, 0]);
  const chaosCol = hsv(0.92 + hue, 0.75, 0.95, [0, 0, 0]);
  const hotCol = hsv(0.45 + hue, 0.35, 1, [0, 0, 0]);
  const sepI = 230 * 3;
  const wsp = [];
  for (let k = 0; k < WS.length; k++) {
    const ang = WS[k][0] + WS[k][2] * t, br = 0.5 + 0.5 * sin(TAU * t / WS[k][1] + k * 1.3);
    wsp.push([cos(ang), sin(ang), br * br]);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, rho = RHO[i], gr = GR[i];
      const c0 = ci[i], ffx = fx[i], ffy = fy[i];
      const g00 = gg[c0], g10 = gg[c0 + 1], g01 = gg[c0 + GX], g11 = gg[c0 + GX + 1];
      const gain = (g00 + (g10 - g00) * ffx) * (1 - ffy) + (g01 + (g11 - g01) * ffx) * ffy;
      const t00 = gt[c0], t10 = gt[c0 + 1], t01 = gt[c0 + GX], t11 = gt[c0 + GX + 1];
      const tint = (t00 + (t10 - t00) * ffx) * (1 - ffy) + (t01 + (t11 - t01) * ffx) * ffy;
      // ground
      hsv(ghue + 0.05 * tint, 0.9, (0.34 + 0.08 * exp(-(rho - 1.1) * (rho - 1.1) / 0.05)) * cl(gain, 0.72, 1.4), GROUND);
      let r = GROUND[0] * 255, g = GROUND[1] * 255, bl = GROUND[2] * 255;
      // the flux label of this LED
      let lam = rho;
      if (elmAmp > 0.003 && rho > 0.6) {
        const c = C1[i], s = S1[i];
        let bb = 0;
        for (let f = 0; f < bul.length; f++) bb += bul[f].A * exp(-(1 - (c * bul[f].c + s * bul[f].s)) / 0.03);
        lam -= (bb + 0.012 * sin(7 * TH[i] + 5 * t)) * elmAmp * sm(0.6, 1, rho);
      }
      {
        const e1 = sm(0.1, 0.5, rho);
        lam += e1 * (0.008 * (C1[i] * wc[0] + S1[i] * ws[0]) + 0.007 * (C2[i] * wc[1] + S2[i] * ws[1]) + 0.006 * (C3[i] * wc[2] + S3[i] * ws[2]));
      }
      if (rho < RHO1 && shift !== 0) {
        const u = (x + 0.5 - xA) / A, v = (cy - y - 0.5) / kA;
        const su = shift * sbc, sv = shift * sbs;
        const q = rho / RHO1;
        lam += (1 - sm(0.5, 1, q)) * (sqrt((u - su) * (u - su) + (v - sv) * (v - sv)) - sqrt(u * u + v * v));
        if (lam < 0) lam = 0;
      }
      // islands
      let inside = 0, bead = 0, oc = 0, sep = 0, loop = 0;
      const dmp = 1 - 0.8 * sSm;
      for (let j = 0; j < 3; j++) {
        const I = IS[j];
        if (!I.on) continue;
        const xr = rho - I.rs, ax = abs(xr), w = I.w;
        if (ax > 4.5 * w) continue;
        const cm = I.m === 2 ? C2[i] * I.cp + S2[i] * I.sp : C3[i] * I.cp + S3[i] * I.sp;
        const w2h = 0.5 * w * w, Q = xr * xr - w2h * cm;
        if (Q >= w2h) lam += ((xr < 0 ? -sqrt(Q) : sqrt(Q)) - xr) * dmp;
        if (ax < 1.5 * w) {
          const mu = Q / w2h;
          const sm_ = I.m === 2 ? S2[i] * I.cp - C2[i] * I.sp : S3[i] * I.cp - C3[i] * I.sp;
          const rg = 4 * xr / (w * w) * gr, pg = I.m * sm_ * GT[i];
          const gm = max(sqrt(rg * rg + pg * pg), 0.2);
          const vis = I.vis;
          const dl = abs(mu - 1) / gm;
          const dm = abs(mu + 0.1) / gm;
          sep += vis * exp(-dl * dl / 1.69) * (0.3 + 0.7 * sqrt(max(0, 0.5 + 0.5 * cm)));
          loop += vis * sm(0.075, 0.1, w) * exp(-dm * dm / 1.69) * (mu < 1 ? 1 : 0);
          const ins = vis * (1 - sm(-0.9, 0.9, (mu - 1) / gm));
          if (ins > inside) inside = ins;
          const kb = ins * (1 - sm(-0.55, 0.5, mu));
          if (kb > bead) bead = kb;
          oc += ins * exp(-(mu + 1) / 0.4);
        }
      }
      // chaotic layer between overlapping chains
      let sto = 0;
      let stl = 0;
      if (s12 > 0.02) { const e0 = sm(lo12 - 0.06, lo12 + 0.02, rho) * (1 - sm(hi12 - 0.02, hi12 + 0.06, rho)); sto = s12 * sm(lo12 - 0.02, lo12 + 0.03, rho) * (1 - sm(hi12 - 0.03, hi12 + 0.02, rho)); stl = min(1, 1.6 * s12) * e0; }
      if (s23 > 0.02) { const e0 = sm(lo23 - 0.06, lo23 + 0.02, rho) * (1 - sm(hi23 - 0.02, hi23 + 0.06, rho)); const s2 = s23 * sm(lo23 - 0.02, lo23 + 0.03, rho) * (1 - sm(hi23 - 0.03, hi23 + 0.02, rho)); if (s2 > sto) sto = s2; const l2 = min(1, 1.6 * s23) * e0; if (l2 > stl) stl = l2; }
      // pressure
      const lp = inside > 0.01 ? lam + (RHO1 > 0 ? 0 : 0) : lam;
      const edge = sm(1.03, 0.86, lp);
      const cr2 = lp * lp / 0.8464;
      const core = cr2 < 1 ? pow(1 - cr2, pw) * (lp < 0.45 ? coreLvl : 1 + (coreLvl - 1) * sm(0.45, 0.2, lp) * 0) : 0;
      let T = 0.06 * sm(1.14, 0.98, lp) + pedL * 0.30 * edge + 0.66 * core * (1 - 0.4 * cool * sm(1, 0.3, lp));
      if (flash > 0.01 && rho < RHO1) T += 0.2 * flash;
      let tc = 0.07 + 0.93 * pow(cl(T, 0, 1), 0.9) + 0.13 * tint;
      tc = cl(tc, 0, 1);
      const ti = floor(tc * 255);
      const al = sm(1.2, 0.98, rho);
      const vf = (0.76 + 0.24 * cl(gain, 0.6, 1.3)) * bright * (1 + sm(0.1, 0.6, rho) * (0.1 * (C2[i] * qc[0] + S2[i] * qs[0]) + 0.07 * (C3[i] * qc[1] + S3[i] * qs[1])));
      r += (lut[ti * 3] * 255 * vf - r) * al; g += (lut[ti * 3 + 1] * 255 * vf - g) * al; bl += (lut[ti * 3 + 2] * 255 * vf - bl) * al;
      // wall and strike spots
      if (rho > 1.05 && rho < 1.34) {
        const dw = abs(rho - 1.14) / gr;
        let wv = exp(-dw * dw / 6) * (0.78 + 0.22 * sin(11 * TH[i] + 0.6));
        let hs = 0;
        for (let k = 0; k < 5; k++) hs += wsp[k][2] * exp(-(1 - (C1[i] * wsp[k][0] + S1[i] * wsp[k][1])) / 0.02);
        wv *= 0.8 + 0.5 * min(hs, 1.5);
        wv *= bright;
        r += (wallCol[0] * 255 - r) * min(wv, 1) * 0.62 + hotCol[0] * 255 * wv * 0.1 * hs;
        g += (wallCol[1] * 255 - g) * min(wv, 1) * 0.62 + hotCol[1] * 255 * wv * 0.1 * hs;
        bl += (wallCol[2] * 255 - bl) * min(wv, 1) * 0.62 + hotCol[2] * 255 * wv * 0.1 * hs;
      }
      // chaos
      if (sto > 0.01) {
        const n = 0.5 + 0.17 * (sin(0.53 * x + 0.31 * y + 1.3 * t) + sin(-0.29 * x + 0.61 * y - 1.9 * t + 1) + sin(0.41 * x - 0.47 * y + 1.1 * t + 2));
        const k = sto * 0.62;
        r += (chaosCol[0] * 255 * (0.3 + 0.35 * n) - r) * k; g += (chaosCol[1] * 255 * (0.3 + 0.35 * n) - g) * k; bl += (chaosCol[2] * 255 * (0.3 + 0.35 * n) - bl) * k;
      }
      // flux surfaces
      if (rho < 1.12) {
        const ki = floor(lam * NC + 0.5);
        if (ki >= 1 && ki <= NC) {
          const dd = abs(lam - ki / NC) / gr;
          let ln = exp(-dd * dd / 1.69);
          ln *= (1 - 0.92 * inside) * (1 - 0.9 * stl);
          if (ki === NC) ln *= 0.9 * (0.6 + 0.4 * pedL);
          const li = floor(cl(tc + 0.18, 0, 1) * 255), k = ln * 0.9 * bright;
          r += (lul[li * 3] * 255 - r) * k; g += (lul[li * 3 + 1] * 255 - g) * k; bl += (lul[li * 3 + 2] * 255 - bl) * k;
        }
      }
      // islands: a cool tint inside, a bright O-point, thin separatrix and inner loop
      if (inside > 0.01 || sep > 0.01) {
        const o = min(oc, 1), kin = bead * 0.9 * (1 - 0.92 * sto);
        r += (cycol[0] * 255 - r) * kin; g += (cycol[1] * 255 - g) * kin; bl += (cycol[2] * 255 - bl) * kin;
        const ks = min(sep * 0.7, 1) * (1 - 0.9 * sto);
        r += (lul[sepI] * 255 - r) * ks; g += (lul[sepI + 1] * 255 - g) * ks; bl += (lul[sepI + 2] * 255 - bl) * ks;
        const kw = bead * o * o * 0.55 * (1 - sto);
        r += (255 - r) * kw; g += (250 - g) * kw; bl += (245 - bl) * kw;
      }
      // the q = 1 flash
      if (flash > 0.02) {
        const dq = abs(rho - RHO1) / gr;
        const win = 0.3 + 0.7 * pow(max(0, C1[i] * fc + S1[i] * fs), 3);
        const k = min(1, exp(-dq * dq / 2.6) * flash * win + flash * 0.55 * (1 - sm(RHO1 * 0.8, RHO1 * 1.1, rho)));
        r += (255 - r) * k; g += (240 - g) * k; bl += (215 - bl) * k;
      }
      const o3 = i * 3;
      b[o3] = r; b[o3 + 1] = g; b[o3 + 2] = bl;
    }
  }
  // divertor legs from the X-point to the bottom edge
  for (let y = max(0, floor(yX) - 2); y < H; y++) {
    const dy = max(0, y + 0.5 - yX);
    for (let leg = -1; leg <= 1; leg += 2) {
      const lx = xX + leg * (0.32 * dy + 0.007 * dy * dy) * (leg < 0 ? 0.8 : 1.15);
      for (let x = max(0, floor(lx) - 4); x <= min(W - 1, floor(lx) + 4); x++) {
        const dx = x + 0.5 - lx, k = exp(-dx * dx / 1.5) * (0.25 + 0.5 * sm(yX - 2, yX + 6, y)) * (0.75 + 0.25 * st.conf);
        const o = (y * W + x) * 3, li = floor(cl(0.55 + 0.35 * sm(yX + 4, H, y + 0.5), 0, 1) * 255);
        b[o] += (lul[li * 3] * 255 - b[o]) * k; b[o + 1] += (lul[li * 3 + 1] * 255 - b[o + 1]) * k; b[o + 2] += (lul[li * 3 + 2] * 255 - b[o + 2]) * k;
      }
    }
  }
  // strike points at the foot of each leg
  for (let leg = -1; leg <= 1; leg += 2) {
    const dy = max(0, H - 0.5 - yX);
    const lx = xX + leg * (0.32 * dy + 0.007 * dy * dy) * (leg < 0 ? 0.8 : 1.15);
    const pulse = 0.75 + 0.25 * sin(TAU * t / (leg < 0 ? 5.3 : 7.1)) + (st.elmAge < 1.5 ? 0.5 * exp(-st.elmAge / 0.5) : 0);
    splat(b, lx, H - 1.5, 2.6, hotCol, 0.75 * pulse);
  }
  // ELM filaments and their strikes
  const gold = hsv(0.13 + hue, 0.55, 1, [0, 0, 0]);
  for (let f = 0; f < st.fil.length; f++) {
    const F = st.fil[f];
    if (F.age <= 0) continue;
    for (let j = 0; j < 7; j++) {
      const rr = 1 + F.v * F.age - j * 0.035;
      if (rr < 0.98) continue;
      const p = fwd(st, F.th, rr);
      splat(b, p[0], p[1], j === 0 ? 2.3 : 1.9, gold, F.al * (j === 0 ? 1 : 0.85 * (1 - j / 7)));
    }
  }
  for (let h = 0; h < st.hit.length; h++) {
    const Hh = st.hit[h], a = exp(-Hh.age / 0.55);
    splat(b, Hh.x, Hh.y, 3.6 + 2 * Hh.age, gold, 0.85 * a);
  }
}

// a soft disc blended over the buffer
function splat(b, x, y, rad, col, k) {
  const x0 = max(0, floor(x - rad * 2)), x1 = min(W - 1, floor(x + rad * 2));
  const y0 = max(0, floor(y - rad * 2)), y1 = min(H - 1, floor(y + rad * 2));
  for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
    const dx = px + 0.5 - x, dy = py + 0.5 - y, w = exp(-(dx * dx + dy * dy) / (rad * rad)) * k;
    if (w < 0.004) continue;
    const kk = min(w, 1), o = (py * W + px) * 3;
    b[o] += (col[0] * 255 - b[o]) * kk; b[o + 1] += (col[1] * 255 - b[o + 1]) * kk; b[o + 2] += (col[2] * 255 - b[o + 2]) * kk;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  paint(st);
  const b = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = b[i], g = b[i + 1], bl = b[i + 2];
      const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (mx > 200) { const k = (200 + 55 * (1 - exp(-(mx - 200) / 55))) / mx; r *= k; g *= k; bl *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, bl < 0 ? 0 : (bl + 0.5) | 0);
    }
  }
}
