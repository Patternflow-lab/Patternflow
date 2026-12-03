// ===== Patternflow pattern =====
// Title:   Tokamak Section
// Family:  tokamak
// Idea:    The cross-section of a tokamak plasma fills the panel as a D with four red to cream flux surfaces on a dark fill, cyan island chains open on the q = 3/2, 2 and 3 surfaces and turn, two overlapping chains blur into a chaotic layer that cools the core, the core ramps and crashes in a sawtooth, and gold filaments burst from the edge and die on the wall.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: tokamak (Igor Tamm and Andrei Sakharov, 1951), Miller flux surfaces (Ronald Miller and colleagues, 1998), tearing islands (Furth, Killeen and Rosenbluth, 1963), island overlap (Boris Chirikov, 1979), the sawtooth (Sigmar von Goeler, 1974), edge localised modes (Fritz Wagner and colleagues, 1982), the Miller, Chirikov, von Goeler and Wagner years from memory; drawing original, pattern round 327
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Shape=1.5..2.1, Island=-1..1, Heat=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel. At 0 the lines run red to cream, the fill is dark wine with dark teal patches, islands cyan, filaments gold, the ground bottle green.
// Knob 2: Shape. 1.5 to 2.1, opening at 2. Elongation, with triangularity going with it (0.2 to 0.5). At 1.5 the plasma is 77 LED tall and rounded, with long legs; at 2.1 it is 107 LED tall, pointed at the left, with stub legs.
// Knob 3: Island. -1 to 1, opening at 0. How wide the islands grow: half-width of the 3/2 and 2/1 chains 0.07 of the minor radius at -1, 0.105 at 0, 0.14 at 1 (0.78 of that for q = 3). At 0 an open chain is 5 to 6 LED across; the inner two overlap now and then, at 1 whenever both are open.
// Knob 4: Heat. -1 to 1, opening at 0.06. Heating power: the core hotter, Shafranov shift 1.4 to 2.9 LED, and the sawtooth, edge pedestal and island growth three times as fast at 1 as at -1.
//
// What is drawn. Four flux surfaces, soft 2 LED lines at rho 0.17, 0.40, 0.65 and 1 of the Miller radius, 5 to 9 LED apart and tightest on the right, where the Shafranov shift crowds them. Dark fill between, hot core. Islands sit on the 0.40 and 0.65 surfaces and at rho 0.86 (q = 3/2, 2, 3); where one opens, its line gives way to cyan beads in a cream outline, turning at 0.5, 0.27 and -0.19 rad/s. When two chains overlap the contours between them dissolve, the core cools by a third and both shrink for 16 to 40 s.

const W = 64, H = 128, NP = W * H;
const { floor, exp, sin, cos, sqrt, abs, atan2, asin, pow, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => { const u = cl((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

const A = 25.5, CX = 32; // minor radius and centre, LED
const LV = [0.17, 0.4, 0.65, 1]; // the four surfaces drawn, in rho; the middle two carry islands
const RHO1 = 0.286; // the q = 1 surface
const RW = 1.11; // where a filament meets the wall
// resonant chains: poloidal number, surface, width factor, phase rate
const CH = [{ m: 3, rs: 0.40, k: 1.0, om: 0.5 }, { m: 2, rs: 0.65, k: 1.0, om: 0.27 }, { m: 3, rs: 0.86, k: 0.78, om: -0.19 }];
// blobs: x, y, swing x, swing y, period x, period y (s), radius, strength; haze lobes in the ground, patches in the plasma
const mk = (n, cx, cy, ax, ay, r, amp) => Array.from({ length: n }, (_, k) => [cx + ax * sin(2.4 * k + 0.5), cy + ay * sin(1.9 * k + 2.1), 6 + (k * 5) % 9, 5 + (k * 7) % 16, 21 + (k * 13) % 47, 17 + (k * 19) % 53, r + (k * 3) % 5, amp * (k % 3 === 1 ? -0.55 : 1) * (1 + 0.2 * (k % 4))]);
const LB = mk(10, 32, 64, 24, 56, 12, 0.42), BL = mk(10, 32, 64, 8, 34, 8, 0.95);
// waves of tint and brightness: kx, ky, period (s), phase
const TW = [[0.06, -0.05, 19, 0.9], [0.09, 0.03, 27, 2.2], [-0.04, 0.07, 37, 3.6], [0.05, 0.05, 47, 5.2]];

function knobSet(kv) {
  const k = (i, d) => (isFinite(kv[i]) ? kv[i] : d);
  const sh = cl(k(1, 2), 1.5, 2.1);
  const isl = cl(k(2, 0), -1, 1), heat = cl(k(3, 0.06), -1, 1);
  return {
    hue: cl(k(0, 0), 0, 1), kap: sh, dl: 0.2 + (sh - 1.5) * 0.5, wmax: 0.105 + 0.035 * isl,
    heat, hf: exp(0.55 * heat), h01: (heat + 1) * 0.5,
  };
}

function hsv(h, s, v, o) {
  const f = (n) => { const k = (n + (h - floor(h)) * 6) % 6; return v - v * s * max(0, min(k, 4 - k, 1)); };
  o[0] = f(5); o[1] = f(3); o[2] = f(1);
  return o;
}

const GX = 17, GY = 33;
const F = (n) => new Float32Array(n);

function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, kap: kn.kap, dl: kn.dl, kapE: kn.kap, dlE: kn.dl, frame: 0, ready: false,
    RHO: F(NP), GR: F(NP), TH: F(NP), GT: F(NP), C1: F(NP), S1: F(NP), C2: F(NP), S2: F(NP), C3: F(NP), S3: F(NP),
    buf: F(NP * 3), lut: F(768), lul: F(768), gg: F(GX * GY), gt: F(GX * GY),
    isl: [], cy: 62.5, S0: 0.085,
    sawR: 0.3 + 0.4 * Math.random(), sawT: 28 + 28 * Math.random(), sawAge: 99, sawB: 0,
    ped: 0.9, elmNext: 7 + 10 * Math.random(), elmAge: 99, bul: [], fil: [], hit: [],
    shrink: 0, conf: 1, wp: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
    lp: new Float64Array(2 * (LB.length + BL.length)).map(() => Math.random() * TAU), stoch: [0, 0], quenchT: 0, lock: [0, 0, 0],
  };
  for (let j = 0; j < 3; j++) {
    st.isl.push({ f: [0.85, 0.15, 0.75][j], w: 0.05, ph: TAU * Math.random(), on: j !== 1 ? 1 : 0, tm: [40, 16, 30][j] + 20 * Math.random(), pp: TAU * Math.random(), pq: 60 + 50 * Math.random() });
  }
  st.ci = new Int32Array(NP); st.fx = F(NP); st.fy = F(NP);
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
  const e = 1 - exp(-d / 0.35);
  st.kap += (kn.kap - st.kap) * e; st.dl += (kn.dl - st.dl) * e;
  st.cy = 62.5 + 1.2 * sin(TAU * t / 29.1 + 1) + 0.9 * sin(TAU * t / 17.3 + 4);
  st.S0 += (0.055 + 0.06 * kn.h01 - st.S0) * e;
  st.kapD = 1 + 0.035 * sin(TAU * t / 31.7) + 0.02 * sin(TAU * t / 19.3 + 2);
  st.dlD = 0.05 * sin(TAU * t / 37.3 + 0.5) + 0.03 * sin(TAU * t / 23.1);
  st.kapE = st.kap * st.kapD; st.dlE = cl(st.dl + st.dlD, 0.05, 0.65);
  st.frame++;
  const jt = (w) => d * w + 0.16 * sqrt(d) * (Math.random() + Math.random() + Math.random() - 1.5);
  for (let k = 0; k < LB.length + BL.length; k++) {
    const L = k < LB.length ? LB[k] : BL[k - LB.length];
    st.lp[2 * k] += jt(TAU / L[4]); st.lp[2 * k + 1] += jt(TAU / L[5]);
  }
  st.wp[0] += jt(0.8); st.wp[1] += jt(1.0); st.wp[2] += jt(-0.6); st.wp[3] += jt(0.9); st.wp[4] += jt(-0.7);
  geom(st, st.frame % 12, 12);
  grads(st, (st.frame + 11) % 12, 12);

  const isl = st.isl;
  for (let j = 0; j < 3; j++) {
    const I = isl[j], C = CH[j];
    I.ph += d * C.om * (1 + 0.22 * sin(TAU * t / I.pq + I.pp));
    I.tm -= d;
    const wsat = kn.wmax * C.k * (0.95 + 0.1 * sin(TAU * t / I.pq + I.pp * 2));
    if (I.tm <= 0) {
      if (I.on) { I.on = 0; I.tm = rnd(24, 70) / (0.6 + 0.4 * hf); }
      else if (st.lock[j] <= 0) { I.on = 1; I.tm = rnd(34, 85); }
      else I.tm = 3;
    }
    st.lock[j] = max(0, st.lock[j] - d);
    if (I.on) I.f += d * 0.09 * hf * (I.f + 0.12) * (1 - I.f);
    else I.f -= d * (I.f - 0.08) / (15 / hf);
    if (st.shrink > 0 && j < 2) I.f -= d * (I.f - 0.08) / 5;
    I.f = cl(I.f, 0, 1);
    I.w = 0.012 + I.f * (wsat - 0.012);
  }
  const sg = [(isl[0].w + isl[1].w) / abs(CH[1].rs - CH[0].rs), (isl[1].w + isl[2].w) / abs(CH[2].rs - CH[1].rs)];
  for (let p = 0; p < 2; p++) st.stoch[p] += (sm(0.8, 1.05, sg[p]) - st.stoch[p]) * (1 - exp(-d / 1.6));
  const sMax = max(st.stoch[0], st.stoch[1]);
  if (sMax > 0.6) st.quenchT += d; else st.quenchT = max(0, st.quenchT - d * 0.5);
  st.shrink = max(0, st.shrink - d);
  if (st.quenchT > 5) {
    st.quenchT = 0; st.shrink = 12;
    for (let j = 0; j < 3; j++) { isl[j].on = 0; isl[j].tm = rnd(20, 60); st.lock[j] = rnd(16, 40); }
  }
  const ct = 1 - 0.38 * sMax;
  st.conf += (ct - st.conf) * (1 - exp(-d / (ct < st.conf ? 2.5 : 7)));

  st.sawAge += d;
  st.sawR += d / (st.sawT / hf);
  if (st.sawR >= 1) {
    st.sawR = 0; st.sawAge = 0; st.sawT = rnd(20, 55);
    st.sawB = rnd(-0.9, 0.9) + (Math.random() < 0.3 ? PI : 0);
    st.sawS = rnd(0.8, 1.1);
    isl[0].f = min(1, isl[0].f + rnd(0.12, 0.3)); if (st.lock[0] <= 0) { isl[0].on = 1; isl[0].tm = rnd(30, 60); }
  }
  st.elmAge += d;
  st.ped += (1 - st.ped) * (1 - exp(-d / (6 / hf)));
  if (t > st.elmNext) {
    st.elmNext = t + rnd(9, 33) / hf; st.elmAge = 0; st.ped = 0.38;
    const n = floor(rnd(3, 8)), c0 = rnd(0, TAU);
    st.bul = [];
    for (let f = 0; f < n; f++) {
      let th = c0 + (f + rnd(-0.3, 0.3)) * TAU / n;
      th = th - TAU * floor((th + PI) / TAU);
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

const tmp = [0, 0, 0], cc = [0, 0, 0];
const h255 = (h, sa, v) => { hsv(h, sa, v, tmp); return [tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]; };
// blend the pixel toward a colour
function mix(k, r, g, b) { cc[0] += (r - cc[0]) * k; cc[1] += (g - cc[1]) * k; cc[2] += (b - cc[2]) * k; }

const ba = (lo, hi, r) => sm(lo - 0.06, lo + 0.02, r) * (1 - sm(hi - 0.02, hi + 0.06, r));
const bb = (lo, hi, r) => sm(lo - 0.02, lo + 0.03, r) * (1 - sm(hi - 0.03, hi + 0.02, r));

function paint(st) {
  const kn = st.kn, t = st.t, b = st.buf, lut = st.lut, lul = st.lul;
  const { RHO, GR, GT, TH, C1, S1, C2, S2, C3, S3, ci, fx, fy } = st;
  const hue = kn.hue, h01 = kn.h01;
  for (let k = 0; k < 256; k++) {
    const u = k / 255;
    hsv(0.93 + 0.15 * u * u + hue, 0.9 - 0.12 * u, 0.13 + 0.8 * u * u * u * u * u, tmp);
    lut[k * 3] = tmp[0] * 255; lut[k * 3 + 1] = tmp[1] * 255; lut[k * 3 + 2] = tmp[2] * 255;
    hsv(0.93 + 0.17 * u + hue, 0.92 - 0.55 * sm(0.75, 1, u), 0.8 + 0.2 * u, tmp);
    lul[k * 3] = tmp[0] * 255; lul[k * 3 + 1] = tmp[1] * 255; lul[k * 3 + 2] = tmp[2] * 255;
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
      const w = TAU * t / TW[k][2];
      g += 0.07 * sin(TW[k][1] * x - TW[k][0] * y + 1.3 * w + 2 * TW[k][3]);
      tn += sin(TW[k][0] * x + TW[k][1] * y + w + TW[k][3]) * 0.4;
    }
    gg[gy * GX + gx] = g; gt[gy * GX + gx] = tn;
  }
  const IS = [];
  for (let j = 0; j < 3; j++) {
    const I = st.isl[j], C = CH[j];
    const rs = C.rs + 0.008 * sin(TAU * t / (71 + 23 * j) + j);
    IS.push({ w: I.w, rs, m: C.m, cp: cos(I.ph), sp: sin(I.ph), on: I.w > 0.022, vis: sm(0.022, 0.042, I.w) });
  }
  const LVn = [LV[0], IS[0].rs, IS[1].rs, LV[3]];
  const wp = st.wp, wc = [cos(wp[0]), cos(wp[1]), cos(wp[2])], ws = [sin(wp[0]), sin(wp[1]), sin(wp[2])];
  const qc = [cos(wp[3]), cos(wp[4])], qs = [sin(wp[3]), sin(wp[4])];
  const s12 = st.stoch[0], s23 = st.stoch[1], sSm = max(s12, s23);
  const lo12 = IS[0].rs - 0.4 * IS[0].w - 0.01, hi12 = IS[1].rs + 0.4 * IS[1].w + 0.01;
  const lo23 = IS[1].rs - 0.4 * IS[1].w - 0.01, hi23 = IS[2].rs + 0.4 * IS[2].w + 0.01;
  const sa = st.sawAge, sr = st.sawR;
  let shift = 0;
  if (sa < 2.6) shift = st.sawS * (sa < 0.32 ? sm(0, 0.32, sa) : exp(-(sa - 0.32) / 0.8)) * RHO1;
  shift += RHO1 * 0.16 * sm(0.5, 1, sr) * sin(0.55 * t);
  const sbc = cos(st.sawB), sbs = sin(st.sawB);
  const flash = sa < 2.2 ? exp(-sa / 0.55) * sm(0, 0.1, sa) : 0;
  const fc = cos(st.sawB + 11 * min(sa, 0.8)), fs = sin(st.sawB + 11 * min(sa, 0.8));
  const coreLvl = 0.7 + 0.3 * pow(sr, 1.2) + (sa < 1.6 ? 0.18 * (sa < 0.3 ? sa / 0.3 : exp(-(sa - 0.3) / 0.35)) : 0) - (sa < 4 ? 0.45 * (1 - exp(-sa / 0.25)) * exp(-sa / 1.4) : 0);
  const elmAmp = st.elmAge < 5 ? exp(-st.elmAge / 0.8) * sm(0, 0.15, st.elmAge) : 0;
  const bul = st.bul;
  const pedL = st.ped * (0.82 + 0.18 * h01) * (1 + 0.14 * sin(st.lp[1]));
  const xA = CX + A * st.S0, kA = st.kapE * A, cy = st.cy;
  const conf = st.conf, cool = 1 - conf;
  const pw = 3 + 0.8 * h01 + 0.4 * sin(st.lp[5]);
  const bright = 0.86 + 0.14 * h01;
  const ghue = 0.42 + hue;
  const xX = CX - A * st.dlE, yX = cy + kA;
  const cycol = h255(0.5 + hue, 0.72, 1), wallCol = h255(0.47 + hue, 0.35, 0.95);
  const chaosCol = h255(0.92 + hue, 0.75, 0.95), hotCol = h255(0.45 + hue, 0.35, 1);
  const sepI = 230 * 3, teal = h255(0.52 + hue, 0.85, 0.24);
  const wsp = [];
  for (let k = 0; k < 5; k++) {
    const ang = 1.26 * k + 0.3 + (k % 2 ? -1 : 1) * (0.03 + 0.004 * k) * t, br = 0.5 + 0.5 * sin(TAU * t / (19 + 5.5 * k) + k * 1.3);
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
      hsv(ghue + 0.1 * tint, 0.9, (0.34 + 0.08 * exp(-(rho - 1.1) * (rho - 1.1) / 0.05)) * cl(gain, 0.64, 1.5), tmp);
      cc[0] = tmp[0] * 255; cc[1] = tmp[1] * 255; cc[2] = tmp[2] * 255;
      let lam = rho;
      if (elmAmp > 0.003 && rho > 0.6) {
        const c = C1[i], s = S1[i];
        let bb = 0;
        for (let f = 0; f < bul.length; f++) bb += bul[f].A * exp(-(1 - (c * bul[f].c + s * bul[f].s)) / 0.03);
        lam -= (bb + 0.012 * sin(7 * TH[i] + 5 * t)) * elmAmp * sm(0.6, 1, rho);
      }
      {
        const e1 = sm(0.1, 0.5, rho);
        lam += e1 * (0.012 * (C1[i] * wc[0] + S1[i] * ws[0]) + 0.01 * (C2[i] * wc[1] + S2[i] * ws[1]) + 0.009 * (C3[i] * wc[2] + S3[i] * ws[2]));
      }
      if (rho < RHO1 && shift !== 0) {
        const u = (x + 0.5 - xA) / A, v = (cy - y - 0.5) / kA;
        const su = shift * sbc, sv = shift * sbs;
        const q = rho / RHO1;
        lam += (1 - sm(0.5, 1, q)) * (sqrt((u - su) * (u - su) + (v - sv) * (v - sv)) - sqrt(u * u + v * v));
        if (lam < 0) lam = 0;
      }
      // islands
      let inside = 0, bead = 0, oc = 0, sep = 0, moat = 0;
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
          sep += vis * exp(-dl * dl / 1.69) * (0.3 + 0.7 * sqrt(max(0, 0.5 + 0.5 * cm)));
          const ins = vis * (1 - sm(-0.9, 0.9, (mu - 1) / gm));
          inside = max(inside, ins);
          moat = max(moat, vis * (1 - sm(0.4, 3.6, (mu - 1) / gm)));
          bead = max(bead, ins * (1 - sm(-0.45, 0.25, mu)));
          oc += ins * exp(-(mu + 1) / 0.4);
        }
      }
      let sto = 0, stl = 0;
      if (s12 > 0.02) { sto = s12 * bb(lo12, hi12, rho); stl = min(1, 1.6 * s12) * ba(lo12, hi12, rho); }
      if (s23 > 0.02) { sto = max(sto, s23 * bb(lo23, hi23, rho)); stl = max(stl, min(1, 1.6 * s23) * ba(lo23, hi23, rho)); }
      const edge = sm(1.03, 0.86, lam);
      const cr2 = lam * lam / 0.8464;
      const core = cr2 < 1 ? pow(1 - cr2, pw) * coreLvl : 0;
      let T = 0.06 * sm(1.14, 0.98, lam) + pedL * 0.22 * edge + 0.8 * core * (1 - 0.4 * cool * sm(1, 0.3, lam));
      if (flash > 0.01 && rho < RHO1) T += 0.2 * flash;
      let tc = 0.07 + 0.93 * pow(cl(T, 0, 1), 0.9) + 0.15 * tint;
      tc = cl(tc, 0, 1);
      const ti = floor(tc * 255);
      const al = sm(1.2, 0.98, rho);
      const vf = (0.76 + 0.24 * cl(gain, 0.6, 1.3)) * bright * (1 + sm(0.1, 0.6, rho) * (0.1 * (C2[i] * qc[0] + S2[i] * qs[0]) + 0.07 * (C3[i] * qc[1] + S3[i] * qs[1])));
      const tk = 0.85 * sm(0.05, 0.6, tint) * (1 - sm(0.5, 0.8, tc)), tk1 = 1 - tk;
      mix(al, lut[ti * 3] * vf * tk1 + teal[0] * tk, lut[ti * 3 + 1] * vf * tk1 + teal[1] * tk, lut[ti * 3 + 2] * vf * tk1 + teal[2] * tk);
      // wall and strike spots
      if (rho > 1.05 && rho < 1.34) {
        const dw = abs(rho - 1.14) / gr;
        let wv = exp(-dw * dw / 6) * (0.78 + 0.22 * sin(11 * TH[i] + 0.6));
        let hs = 0;
        for (let k = 0; k < 5; k++) hs += wsp[k][2] * exp(-(1 - (C1[i] * wsp[k][0] + S1[i] * wsp[k][1])) / 0.02);
        wv *= 0.8 + 0.5 * min(hs, 1.5);
        wv *= bright;
        mix(min(wv, 1) * 0.62, wallCol[0], wallCol[1], wallCol[2]);
      }
      if (sto > 0.01) {
        const n = 0.5 + 0.17 * (sin(0.53 * x + 0.31 * y + 1.3 * t) + sin(-0.29 * x + 0.61 * y - 1.9 * t + 1) + sin(0.41 * x - 0.47 * y + 1.1 * t + 2));
        const nv = 0.3 + 0.35 * n;
        mix(sto * 0.62, chaosCol[0] * nv, chaosCol[1] * nv, chaosCol[2] * nv);
      }
      if (rho < 1.12) {
        let ki = 0, dm = 9;
        for (let q = 0; q < 4; q++) { const dq = abs(lam - LVn[q]); if (dq < dm) { dm = dq; ki = q; } }
        const dd = dm / gr;
        let ln = exp(-dd * dd / 1.69) * (1 - 0.85 * moat * (ki < 3 ? 1 : 0)) * (1 - 0.9 * stl);
        if (ki === 3) ln *= 0.9 * (0.6 + 0.4 * pedL); else if (ki > 0) ln *= 1 - IS[ki - 1].vis;
        const li = floor(cl(tc + 0.18, 0, 1) * 255);
        mix(ln * 0.92 * bright, lul[li * 3], lul[li * 3 + 1], lul[li * 3 + 2]);
      }
      // islands: a cool tint inside, a bright O-point, thin separatrix and inner loop
      if (inside > 0.01 || sep > 0.01) {
        const o = min(oc, 1), kin = bead * 0.9 * (1 - 0.92 * sto);
        mix(kin, cycol[0], cycol[1], cycol[2]);
        mix(min(sep * 0.7, 1) * (1 - 0.9 * sto), lul[sepI], lul[sepI + 1], lul[sepI + 2]);
        mix(bead * o * o * 0.55 * (1 - sto), 255, 250, 245);
      }
      // the q = 1 flash
      if (flash > 0.02) {
        const dq = abs(rho - RHO1) / gr;
        const win = 0.3 + 0.7 * pow(max(0, C1[i] * fc + S1[i] * fs), 3);
        const k = min(1, exp(-dq * dq / 2.6) * flash * win + flash * 0.55 * (1 - sm(RHO1 * 0.8, RHO1 * 1.1, rho)));
        mix(k, 255, 240, 215);
      }
      const o3 = i * 3;
      b[o3] = cc[0]; b[o3 + 1] = cc[1]; b[o3 + 2] = cc[2];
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
        b[o] += (lul[li * 3] - b[o]) * k; b[o + 1] += (lul[li * 3 + 1] - b[o + 1]) * k; b[o + 2] += (lul[li * 3 + 2] - b[o + 2]) * k;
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
  const gold = h255(0.13 + hue, 0.55, 1);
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
    b[o] += (col[0] - b[o]) * kk; b[o + 1] += (col[1] - b[o + 1]) * kk; b[o + 2] += (col[2] - b[o + 2]) * kk;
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
