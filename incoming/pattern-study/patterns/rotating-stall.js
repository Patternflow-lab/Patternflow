// ===== Patternflow pattern =====
// Title:   Rotating Stall
// Family:  rotatingstall
// Idea:    An axial compressor as the Moore-Greitzer model writes it: the top square is the annulus seen end-on, a thick steel-teal ring round a quiet hub that glows with the plenum pressure, and the bottom square is the compressor map, a characteristic curve with its peak, the dim stalled branch under it and the throttle line, so that as the throttle wanders past the peak a faint modal wave on the ring grows into a sharp amber stall cell that rotates at about half the rotor speed (sometimes splitting in two) while the operating point falls off the peak onto the stalled branch, and has to be opened well past where it began before the cell clears, and with a big plenum the same machine goes into deep surge, the whole ring breathing between flow and reversal while the point circles the hysteresis loop on a fading trail.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: rotating stall and surge in axial compressors, from memory: Frank Moore and Edward Greitzer's 1986 model in the Journal of Engineering for Gas Turbines and Power, three states (the annulus-averaged flow, the plenum pressure rise and the squared amplitude of the first circumferential harmonic of the disturbance) with a cubic characteristic, a throttle that passes the flow as the square root of the pressure, and the B parameter that sets whether the plenum rings (deep surge) or the ring stalls; here it is integrated in the scaled form the control papers use, with the cell's angle carried at 0.4 to 0.7 of the rotor speed, and the second cell and the faint pre-stall wave of a clean machine are drawn events, not part of the three equations
// Round:   315
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Throttle=0..4, Plenum=-1..1, Speed=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept, and the palette also drifts a few degrees either side of it on its own. At 0 the healthy flow is steel teal, the stall cell and the operating point are amber to rose and the ground is blue to violet.
// Knob 2: Throttle. 0 to 4, opening at 2. Where the wandering throttle sits on average. Low, the machine runs clean on the right of the peak and stalls only now and then; high, it lives in stall on the left and the cell clears only when the throttle is thrown open well past where it began.
// Knob 3: Plenum. -1 to 1, opening at 0. The B parameter, the size of the volume behind the compressor. Low, a stall stays a rotating cell and the pressure barely moves; high, a closed throttle sets the whole machine pulsing in deep surge, the ring dimming and flaring as one and the point looping round the map.
// Knob 4: Speed. -1 to 1, opening at 0.06. How fast the machine runs, the rotor, the cell, the surge, the wandering of the throttle and the drift of the ground together, from about a third to nearly three times the opening pace.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sqrt, sin, cos, atan2, pow, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the model, in Moore and Greitzer's scaled form ------------------------------
const PSI0 = 1.667;              // the offset of the cubic characteristic, in units of its height
const SIGMA = 4;                 // how fast the stall amplitude grows
const GC = 2 / sqrt(PSI0 + 2);   // the throttle opening whose line passes through the peak
const TX = 0.6;                  // seconds of process time for one unit of model time
const XLO = -1.95, XHI = 2.3;    // the flow is kept in this range (reverse flow ends here)
const NR = 18, NT = 160;
const T_PRE = 50;                // process seconds the machine is run before the first frame

// ---- the panel -------------------------------------------------------------------
const CX = 32, CY = 32;          // the annulus
const R_HUB = 15.4;              // the plenum disc
const R_IN = 19.4, R_OUT = 25.8; // the ring, a little over six LEDs thick
const R_MID = 0.5 * (R_IN + R_OUT);
// the map: flow across, pressure up, the bottom square
const MX0 = -2.2, MX1 = 2.3, MY0 = 0.15, MY1 = 5.0;
const SX = 64 / (MX1 - MX0), SY = 64 / (MY1 - MY0);
const CAP = 200, LIM = 168;

// ---- palette, in RGB, turned round the wheel by Hue -------------------------------
const P_GND = [30, 44, 76];
const P_GND2 = [46, 40, 86];     // the same lightness, towards violet
const P_GND3 = [28, 54, 70];     // and towards slate teal
const P_HUBLO = [34, 58, 98];
const P_HUBHI = [84, 122, 164];
const P_WASH_S = [58, 46, 78];   // the side of the map where the machine stalls
const P_WASH_C = [32, 70, 88];   // the side where it runs clean
const P_TEAL = [68, 142, 152];
const P_TEAL_B = [60, 124, 170]; // the same flow leaning towards blue
const P_TEAL_G = [88, 150, 128]; // and towards green
const P_CREAM = [190, 186, 166];
const P_AMBER = [204, 148, 82];
const P_ROSE = [192, 98, 108];

let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
const rotc = (p) => [
  cl(m00 * p[0] + m01 * p[1] + m02 * p[2], 0, 255),
  cl(m10 * p[0] + m11 * p[1] + m12 * p[2], 0, 255),
  cl(m20 * p[0] + m21 * p[1] + m22 * p[2], 0, 255),
];

// the ramp from clear flow to blocked flow: teal, pale steel-cream, amber, rose
const NRAMP = 64;
const ramp = new Float32Array((NRAMP + 1) * 3);
let C = null;                    // the palette as it is at this hue
function buildPalette(hue) {
  setHue(hue);
  C = {
    gnd: rotc(P_GND), gnd2: rotc(P_GND2), gnd3: rotc(P_GND3), hublo: rotc(P_HUBLO), hubhi: rotc(P_HUBHI),
    washS: rotc(P_WASH_S), washC: rotc(P_WASH_C), teal: rotc(P_TEAL), tealB: rotc(P_TEAL_B), tealG: rotc(P_TEAL_G),
    cream: rotc(P_CREAM), amber: rotc(P_AMBER), rose: rotc(P_ROSE),
  };
  const stops = [[0, C.teal], [0.22, C.teal], [0.4, C.cream], [0.6, C.amber], [1, C.rose]];
  for (let i = 0; i <= NRAMP; i++) {
    const u = i / NRAMP;
    let k = 0;
    while (k < stops.length - 2 && u > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const t = sstep(a[0], b[0], u);
    for (let c = 0; c < 3; c++) ramp[i * 3 + c] = a[1][c] + (b[1][c] - a[1][c]) * t;
  }
}

// ---- the throttle: slow sines of periods that divide nothing, and random bumps -----
// the closure s is zero where the throttle line passes through the peak of the
// characteristic, positive when it is closed beyond it
function bumpValue(b, t) {
  const u = t - b.t0;
  if (u <= 0) return 0;
  if (u < b.rise) return b.amp * sstep(0, b.rise, u);
  if (u < b.rise + b.hold) return b.amp;
  return b.amp * (1 - sstep(b.rise + b.hold, b.rise + b.hold + b.fall, u));
}
function pushBump(st, amp, hold) {
  st.bumps.push({ t0: st.t, amp, rise: 2.5 + 2.5 * Math.random(), hold, fall: 4 + 3 * Math.random() });
}
function closure(st, t, withBumps) {
  const pw = st.pw;
  const u = t - T_PRE;
  let s = st.mean +
    0.09 * sin(TAU * u / 61.3 + pw[0]) +
    0.08 * sin(TAU * u / 97.7 + pw[1]) +
    0.06 * sin(TAU * u / 157.1 + pw[2]);
  if (withBumps) for (let i = 0; i < st.bumps.length; i++) s += bumpValue(st.bumps[i], t);
  return s;
}

// ---- one step of the machine -------------------------------------------------------
function stepModel(st, dtp) {
  const t = st.t;
  const s = closure(st, t + 0.5 * dtp, true);
  st.s = s;
  const g = GC * exp(-s);
  const beta = st.beta0 * (1 + 0.12 * sin(TAU * t / 113 + st.pw[5]));
  const ib2 = 1 / (beta * beta);
  const dxi = dtp / TX;
  const ns = max(1, ceil(dxi / 0.01));
  const h = dxi / ns;
  const rfl = 1e-4 * exp(0.8 * sin(TAU * t / 47.3 + st.pw[3]) + 0.5 * sin(TAU * t / 71.9 + st.pw[4]));
  let x = st.x, y = st.y, R = st.R;
  for (let n = 0; n < ns; n++) {
    const dx1 = -y + PSI0 + 1 + 1.5 * x - 0.5 * x * x * x - 3 * x * R;
    const dy1 = (x + 1 - g * sqrt(y > 0 ? y : 0)) * ib2;
    const dR1 = SIGMA * R * (1 - x * x - R);
    let xp = x + h * dx1, yp = y + h * dy1, Rp = R + h * dR1;
    if (yp < 0.02) yp = 0.02;
    if (Rp < rfl) Rp = rfl;
    const dx2 = -yp + PSI0 + 1 + 1.5 * xp - 0.5 * xp * xp * xp - 3 * xp * Rp;
    const dy2 = (xp + 1 - g * sqrt(yp > 0 ? yp : 0)) * ib2;
    const dR2 = SIGMA * Rp * (1 - xp * xp - Rp);
    x += 0.5 * h * (dx1 + dx2);
    y += 0.5 * h * (dy1 + dy2);
    R += 0.5 * h * (dR1 + dR2);
    if (x < XLO) x = XLO; else if (x > XHI) x = XHI;
    if (y < 0.02) y = 0.02; else if (y > 6) y = 6;
    if (R < rfl) R = rfl; else if (R > 1.3) R = 1.3;
  }
  st.x = x; st.y = y; st.R = R;
  st.t += dtp;

  // random bumps of the throttle, and a watchdog that opens or closes it when the
  // machine has sat in one state too long to be a surprise
  const trouble = (R > 0.2 || x < 0.9) ? 1 : 0;
  st.bad += (trouble - st.bad) * (1 - exp(-dtp / 5));
  if (st.bad < 0.12) { st.tClean += dtp; st.tBad = 0; }
  else if (st.bad > 0.3) { st.tBad += dtp; st.tClean = 0; }
  if (st.t >= st.nextBump) {
    const sign = Math.random() < 0.5 ? 1 : -1;
    pushBump(st, sign * (0.1 + 0.22 * Math.random() * Math.random()), 5 + 14 * Math.random());
    st.nextBump = st.t + 16 + 34 * Math.random();
  }
  // the watchdog throws the throttle to where the machine cannot stay: closed to 0.3 past the peak
  // when it has run clean too long, open to 0.22 before it when it has stalled or surged too long,
  // whatever the slow sines and the knob are doing
  if (st.tClean > st.limClean) {
    pushBump(st, max(0.3, 0.3 - closure(st, st.t + 6, false)), 8 + 6 * Math.random());
    st.tClean = 0; st.limClean = 45 + 40 * Math.random();
  }
  if (st.tBad > st.limBad) {
    pushBump(st, -max(0.3, closure(st, st.t + 6, false) + 0.22), 8 + 6 * Math.random());
    st.tBad = 0; st.limBad = 50 + 40 * Math.random();
  }
  // a rare kick that gives a stall something to grow from
  if (R < 0.01 && Math.random() < dtp / 30) st.R = min(0.01, st.R + 0.004 * Math.random());
  for (let i = st.bumps.length - 1; i >= 0; i--) {
    const b = st.bumps[i];
    if (st.t > b.t0 + b.rise + b.hold + b.fall) st.bumps.splice(i, 1);
  }
}

// ---- state -------------------------------------------------------------------------
function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}
const meanOf = (k2) => -0.13 + 0.31 * (k2 / 4);
const betaOf = (k3) => exp(0.8 * k3);
const speedOf = (k4) => exp(1.0 * k4);

// rotor and cell, in turns; the rotor turns about a fifth of a turn a second at the opening pace
function rotorRate(speed) { return 0.2 * pow(speed, 0.6); }

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    rt: 0, th: 0, t: 0, k, ks: k.slice(), hue: -999,
    x: 1.5, y: 3.05, R: 2e-4, s: 0,
    mean: meanOf(k[1]), beta0: betaOf(k[2]),
    pw: [], np: new Float32Array(NN * 6), nv: new Float32Array(NN), hz: new Float32Array(HX * HY), hm: new Float32Array(HX * HY), hv: new Float32Array(HX * HY), bumps: [], nextBump: 14, bad: 0, tClean: 0, tBad: 0,
    limClean: 40 + 30 * Math.random(), limBad: 55 + 30 * Math.random(),
    phi: Math.random(), rho: Math.random(),
    c2: 0, c2t: 0, c2off: 0.5, c2next: 20 + 30 * Math.random(),
    tx: new Float32Array(NT), ty: new Float32Array(NT), thead: 0, tfill: 0, tacc: 0,
    tl: new Float32Array(64 * 64),
    buf: new Float32Array(W * H * 3),
  };
  for (let i = 0; i < 14; i++) st.pw.push(TAU * Math.random());
  // the three slow sines of the throttle are all near zero as the first frame comes, so that the
  // Throttle knob decides where the machine stands, and the throttle starts to close then
  for (let i = 0; i < 3; i++) st.pw[i] = 0.8 * (Math.random() - 0.5);
  for (let i = 0; i < NN * 6; i++) st.np[i] = TAU * Math.random();
  st.nextBump = T_PRE + 22 + 20 * Math.random();
  st.tClean = -T_PRE;
  st.bumps.push({ t0: T_PRE - 1, amp: 0.2, rise: 3, hold: 16, fall: 6 });
  // the first scene: run the machine forward so that the opening frame is mid-story
  for (let i = 0; i < (T_PRE - 8) * 10; i++) stepModel(st, 0.1);
  for (let i = 0; i < NT; i++) {
    stepModel(st, 0.05);
    st.tx[i] = st.x; st.ty[i] = st.y;
  }
  st.thead = 0; st.tfill = NT;
  params.st = st;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  st.ks[0] = st.k[0];
  const a2 = 1 - exp(-d / 1.2), a4 = 1 - exp(-d / 0.3);
  st.ks[1] += (st.k[1] - st.ks[1]) * a2;
  st.ks[2] += (st.k[2] - st.ks[2]) * a2;
  st.ks[3] += (st.k[3] - st.ks[3]) * a4;
  st.mean = meanOf(st.ks[1]);
  st.beta0 = betaOf(st.ks[2]);
  const speed = speedOf(st.ks[3]);
  st.rt += d;
  st.th += d * (0.6 + 0.4 * speed);
  const dtp = d * speed;
  if (dtp > 0) stepModel(st, dtp);
  // the angles, in turns: the rotor turns, the cell lags it at 0.7 of the speed when it is
  // a faint wave and at 0.42 when it has saturated
  const om = rotorRate(speed);
  const sat = sstep(0.01, 0.6, st.R);
  st.rho += om * d;
  st.phi += om * (0.7 - 0.28 * sat + 0.03 * sin(TAU * st.rt / 29 + st.pw[6])) * d;
  // a second cell is a rare event of a saturated stall
  st.c2next -= dtp;
  if (st.c2next <= 0) {
    if (st.c2t > 0.5) { st.c2t = 0; st.c2next = 25 + 40 * Math.random(); }
    else if (st.R > 0.5 && Math.random() < 0.6) { st.c2t = 1; st.c2next = 10 + 16 * Math.random(); st.c2off = 0.5 + 0.12 * (Math.random() - 0.5); }
    else st.c2next = 8 + 12 * Math.random();
  }
  if (st.R < 0.1) st.c2t = 0;
  st.c2 += (st.c2t - st.c2) * (1 - exp(-d / 2.5));
  // the trail of the operating point
  st.tacc += d;
  while (st.tacc >= 0.05) {
    st.tacc -= 0.05;
    st.tx[st.thead] = st.x; st.ty[st.thead] = st.y;
    st.thead = (st.thead + 1) % NT;
    if (st.tfill < NT) st.tfill++;
  }
  // the palette as a whole wanders a little round the wheel round the knob's setting
  const hw = st.ks[0] + 0.03 * sin(TAU * st.rt / 97 + st.pw[12]) + 0.02 * sin(TAU * st.rt / 61 + st.pw[13]);
  if (abs(hw - st.hue) > 0.002) {
    buildPalette(hw);
    st.hue = hw;
  }
}

// ---- the haze: slow clouds of lightness and colour over the ground, on two grids of nodes
// sixteen and eight LEDs apart, each node breathing at a period of its own, so that the ground
// is the part that never comes back
const HX = 17, HY = 33;          // the fine grid, every four LEDs
const GR = [                     // node columns, rows and the weight of each grid
  { bx: 5, by: 9, step: 4, w: 1 },
  { bx: 9, by: 17, step: 2, w: 0.55 },
];
const NN = GR[0].bx * GR[0].by + GR[1].bx * GR[1].by;    // nodes of one field
const HB = 0.9, HC = 1.0;        // how far the haze moves lightness and colour
const bw1 = new Float32Array(NN * 3), bw2 = new Float32Array(NN * 3);
for (let n = 0; n < NN * 3; n++) {
  // periods from 6 to 17 s, spread by a hash so that no two nodes keep step
  const a = (Math.imul(n + 1, 2654435761) >>> 0) / 4294967296;
  const b = ((Math.imul(n + 7, 40503) + 977 >>> 0) % 65536) / 65536;
  bw1[n] = TAU / (6 + 11 * a);
  bw2[n] = TAU / (8 + 9 * b);
}
function haze(st, t, out, which) {
  const off = which * NN, nv = st.nv;
  for (let n = 0; n < NN; n++) {
    nv[n] = 0.6 * sin(bw1[off + n] * t + st.np[(off + n) * 2]) + 0.4 * sin(bw2[off + n] * t + st.np[(off + n) * 2 + 1]);
  }
  out.fill(0);
  let base = 0;
  for (let gI = 0; gI < GR.length; gI++) {
    const g = GR[gI], q = 1 / g.step, bx = g.bx, by = g.by;
    for (let jy = 0; jy < HY; jy++) {
      const cy = jy * q, y0 = cy < by - 1 ? floor(cy) : by - 2;
      const vv = cy - y0, v = vv * vv * (3 - 2 * vv);
      for (let ix = 0; ix < HX; ix++) {
        const cx = ix * q, x0 = cx < bx - 1 ? floor(cx) : bx - 2;
        const uu = cx - x0, u = uu * uu * (3 - 2 * uu);
        const k = base + y0 * bx + x0;
        out[jy * HX + ix] += g.w * ((nv[k] * (1 - u) + nv[k + 1] * u) * (1 - v) + (nv[k + bx] * (1 - u) + nv[k + bx + 1] * u) * v);
      }
    }
    base += bx * by;
  }
}
// the lightness the haze asks for, never darker than about half
const hl = (h) => { const v = HB * h; return v >= 0 ? 1 + v : 1 - 0.5 * (1 - exp(2 * v)); };
function sampleHaze(g, i, j) {
  const fx = (i + 0.5) * 0.25, fy = (j + 0.5) * 0.25;
  const ix = fx < HX - 1.001 ? floor(fx) : HX - 2, iy = fy < HY - 1.001 ? floor(fy) : HY - 2;
  const u = fx - ix, v = fy - iy;
  const k = iy * HX + ix;
  return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + HX] * (1 - u) + g[k + HX + 1] * u) * v;
}

// ---- geometry tables for the annulus square -----------------------------------------
const RAD = new Float32Array(64 * 64), ANG = new Float32Array(64 * 64);
for (let y = 0; y < 64; y++) {
  for (let x = 0; x < 64; x++) {
    const dx = x + 0.5 - CX, dy = y + 0.5 - CY;
    RAD[y * 64 + x] = sqrt(dx * dx + dy * dy);
    ANG[y * 64 + x] = atan2(dy, dx);
  }
}

// one value a column for each of the three lines on the map
const colY = new Float32Array(64), colS = new Float32Array(64);
const colStY = new Float32Array(64), colStS = new Float32Array(64);
const colThY = new Float32Array(64), colThS = new Float32Array(64);

// the cell: a cosine at small amplitude that sharpens into a narrow blocked sector
const cellB = (u, n) => {
  const c = 0.5 + 0.5 * cos(u);
  return n <= 1.001 ? c : pow(c, n);
};

// ---- drawing -------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const buf = st.buf;
  const rt = st.rt;
  const x = st.x, y = st.y, R = st.R;
  const pw = st.pw;

  // what the ring shows
  const fm = 1 + x;                                   // the annulus-averaged flow in units of the design flow
  const av = 0.09 + 0.91 * pow(R, 0.4);               // the visible amplitude: a faint wave grows into the cell
  const sharp = sstep(0.006, 0.2, R);
  const nn = 1 + 4.8 * sharp;                         // the cell's sharpness
  // near the peak the first harmonic is least damped, so a clean machine carries a faint wave
  // that comes and goes at random and turns with the rotor
  const prox = x > 1 ? exp(-(x - 1) / 0.6) : exp(-(1 - x) / 0.15);
  const ne = 0.5 + 0.5 * sin(TAU * rt / 9.7 + pw[5]) * (0.6 + 0.4 * sin(TAU * rt / 15.1 + pw[6]));
  const modal = 0.9 * prox * (0.2 + 0.8 * cl(ne, 0, 1)) * (1 - sharp);
  const base = 1 - sstep(0.05, 1.25, fm);             // a whole ring starved of flow, in reverse flow or deep surge
  const flowN = cl(fm / 2.2, 0, 1);
  const c2 = st.c2 * min(1, R * 2);
  const phi = st.phi * TAU, rho = st.rho * TAU;
  const phiM = phi + 0.6 * sin(TAU * rt / 21 + pw[7]);
  const press = cl((y - 0.4) / 4.3, 0, 1);

  // slow drifts of the big areas, periods that divide nothing else
  const gb = 1 + 0.17 * sin(TAU * rt / 71 + pw[8]) + 0.1 * sin(TAU * rt / 47 + pw[9]);
  haze(st, st.th, st.hz, 0);
  haze(st, st.th, st.hm, 1);
  haze(st, st.th, st.hv, 2);
  const hz = st.hz, hm = st.hm, hv = st.hv;
  const mb = 1 + 0.13 * sin(TAU * rt / 83 + pw[10]) + 0.08 * sin(TAU * rt / 53 + pw[11]);

  const gnd = C.gnd, gnd2 = C.gnd2, gnd3 = C.gnd3;

  // ---- the annulus square
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 64; i++) {
      const k = j * 64 + i;
      const r = RAD[k], th = ANG[k];
      // the blade passages, swept back as soft arms that fade out into the ground
      const tx = cos(NR * (th - rho) - 0.55 * (r - R_MID));
      const arm = r > R_OUT ? 0.24 * exp(-(r - R_OUT) / 15) : r < R_IN ? 0.05 * (1 - exp(-(r - 2) / 6)) : 0;
      const gu = cl(0.5 + HC * sampleHaze(hm, i, j), 0, 1), gv = cl(0.5 + HC * sampleHaze(hv, i, j), 0, 1);
      const hs = hl(sampleHaze(hz, i, j));
      const gk = gb * hs * (1 + arm * tx);
      let cr = (gnd[0] + (gnd2[0] - gnd[0]) * gu + (gnd3[0] - gnd[0]) * gv) * gk;
      let cg = (gnd[1] + (gnd2[1] - gnd[1]) * gu + (gnd3[1] - gnd[1]) * gv) * gk;
      let cb = (gnd[2] + (gnd2[2] - gnd[2]) * gu + (gnd3[2] - gnd[2]) * gv) * gk;
      const o = (j * W + i) * 3;
      if (r < R_HUB + 1.2) {
        // the plenum
        const a = 1 - sstep(R_HUB - 1.0, R_HUB + 1.2, r);
        const f = (0.6 + 0.45 * press) * (0.82 + 0.3 * (1 - r / R_HUB)) * (1 + arm * tx);
        const hq = (1 + 0.45 * (hs - 1)) * f * mb;
        const hr = C.hublo[0] + (C.hubhi[0] - C.hublo[0]) * press + 1.0 * ((gnd2[0] - gnd[0]) * (gu - 0.5) + (gnd3[0] - gnd[0]) * (gv - 0.5));
        const hg = C.hublo[1] + (C.hubhi[1] - C.hublo[1]) * press + 1.0 * ((gnd2[1] - gnd[1]) * (gu - 0.5) + (gnd3[1] - gnd[1]) * (gv - 0.5));
        const hb = C.hublo[2] + (C.hubhi[2] - C.hublo[2]) * press + 1.0 * ((gnd2[2] - gnd[2]) * (gu - 0.5) + (gnd3[2] - gnd[2]) * (gv - 0.5));
        cr += (hr * hq - cr) * a;
        cg += (hg * hq - cg) * a;
        cb += (hb * hq - cb) * a;
      } else if (r > R_IN - 1.2 && r < R_OUT + 1.2) {
        // the ring
        const a = sstep(R_IN - 1.0, R_IN + 0.9, r) * (1 - sstep(R_OUT - 0.9, R_OUT + 1.0, r));
        if (a > 0.002) {
          const sk = 0.07 * (r - R_MID);
          const u1 = th - phi - sk;
          let b = av * cellB(u1, nn);
          if (c2 > 0.01) b += 0.85 * c2 * av * cellB(u1 + PI * (1 + 2 * (st.c2off - 0.5)), nn + 0.8);
          let blk = base + b + 0.12 * modal * cellB(th - phiM - sk, 1);
          if (blk > 1) blk = 1;
          const ri = blk * NRAMP, r0 = floor(ri), ru = ri - r0;
          const q0 = r0 * 3;
          const q1 = (r0 < NRAMP ? r0 + 1 : r0) * 3;
          const tube = 0.86 + 0.14 * (1 - ((r - R_MID) / 3.2) * ((r - R_MID) / 3.2));
          const tex = 1 + 0.17 * tx;
          const f = (0.82 + 0.18 * flowN) * (1 - 0.8 * modal * cellB(th - phiM - sk, 1)) * tube * tex * mb * (1 + 0.6 * (hs - 1));
          // clear flow leans towards blue or green with the weather
          const lean = 0.6 * (1 - sstep(0.08, 0.4, blk));
          const lb = lean * (gu - 0.5), lg = lean * (gv - 0.5);
          const qr = (ramp[q0] + (ramp[q1] - ramp[q0]) * ru + (C.tealB[0] - C.teal[0]) * lb + (C.tealG[0] - C.teal[0]) * lg) * f;
          const qg = (ramp[q0 + 1] + (ramp[q1 + 1] - ramp[q0 + 1]) * ru + (C.tealB[1] - C.teal[1]) * lb + (C.tealG[1] - C.teal[1]) * lg) * f;
          const qb = (ramp[q0 + 2] + (ramp[q1 + 2] - ramp[q0 + 2]) * ru + (C.tealB[2] - C.teal[2]) * lb + (C.tealG[2] - C.teal[2]) * lg) * f;
          cr += (qr - cr) * a;
          cg += (qg - cg) * a;
          cb += (qb - cb) * a;
        }
      }
      if (r > R_IN - 12 && r < R_OUT + 10) {
        // a glow spilt in and out from where the flow is blocked
        const bo = base + av * cellB(th - phi, nn) + (c2 > 0.01 ? 0.85 * c2 * av * cellB(th - phi + PI * (1 + 2 * (st.c2off - 0.5)), nn + 0.8) : 0);
        const d = r > R_OUT ? r - R_OUT : r < R_IN ? 0.8 * (R_IN - r) : 0;
        const gl = 0.32 * sstep(0.3, 1, bo) * exp(-d / 3.6);
        cr += C.amber[0] * gl * 0.5;
        cg += C.amber[1] * gl * 0.5;
        cb += C.amber[2] * gl * 0.5;
      }
      buf[o] = cr; buf[o + 1] = cg; buf[o + 2] = cb;
    }
  }

  // ---- the compressor map, the bottom square
  // the characteristic, the stalled branch and the throttle line, one value a column
  const gthr = GC * exp(-st.s);
  for (let i = 0; i < 64; i++) {
    const xd = MX0 + (i + 0.5) / SX;
    const f = PSI0 + 1 + 1.5 * xd - 0.5 * xd * xd * xd;
    const fp = 1.5 - 1.5 * xd * xd;
    colY[i] = (MY1 - f) * SY;
    colS[i] = fp * SY / SX;
    const fs = PSI0 + 1 - 1.5 * xd + 2.5 * xd * xd * xd;
    const fsp = -1.5 + 7.5 * xd * xd;
    colStY[i] = (MY1 - fs) * SY;
    colStS[i] = fsp * SY / SX;
    const ft = ((xd + 1) / gthr) * ((xd + 1) / gthr);
    const ftp = 2 * (xd + 1) / (gthr * gthr);
    colThY[i] = (MY1 - ft) * SY;
    colThS[i] = ftp * SY / SX;
  }
  const xpk = (1 - MX0) * SX;                          // where the peak sits across the map
  const stallAct = 0.4 + 0.5 * pow(R, 0.5);
  const opx = cl((x - MX0) * SX, 2, 62), opy = cl((MY1 - y) * SY, 2, 62);
  for (let j = 0; j < 64; j++) {
    const row = j + 0.5;
    for (let i = 0; i < 64; i++) {
      const o = ((64 + j) * W + i) * 3;
      const side = sstep(xpk - 4, xpk + 4, i + 0.5);
      const gu = cl(0.5 + HC * sampleHaze(hm, i, 64 + j), 0, 1), gv = cl(0.5 + HC * sampleHaze(hv, i, 64 + j), 0, 1);
      const hb = sampleHaze(hz, i, 64 + j);
      const gk = gb * hl(hb);
      const wk = mb * (0.4 + 0.6 * hl(hb));
      const wr = (C.washS[0] + (C.washC[0] - C.washS[0]) * side) * wk;
      const wg = (C.washS[1] + (C.washC[1] - C.washS[1]) * side) * wk;
      const wb = (C.washS[2] + (C.washC[2] - C.washS[2]) * side) * wk;
      let cr = (gnd[0] + (gnd2[0] - gnd[0]) * gu + (gnd3[0] - gnd[0]) * gv) * gk * 0.45 + wr * 0.62;
      let cg = (gnd[1] + (gnd2[1] - gnd[1]) * gu + (gnd3[1] - gnd[1]) * gv) * gk * 0.45 + wg * 0.62;
      let cb = (gnd[2] + (gnd2[2] - gnd[2]) * gu + (gnd3[2] - gnd[2]) * gv) * gk * 0.45 + wb * 0.62;
      // the three lines
      {
        // the stalled branch, between its two ends
        const xd = MX0 + (i + 0.5) / SX;
        if (xd > -0.6 && xd < 1.12) {
          const d = abs(row - colStY[i]) / sqrt(1 + colStS[i] * colStS[i]);
          const a = (1 - sstep(1.0, 2.2, d)) * (1 - sstep(0.95, 1.12, xd)) * sstep(-0.55, -0.2, xd) * stallAct;
          if (a > 0.002) {
            cr += (C.rose[0] * 0.85 - cr) * a;
            cg += (C.rose[1] * 0.85 - cg) * a;
            cb += (C.rose[2] * 0.85 - cb) * a;
          }
        }
        const dt = abs(row - colThY[i]) / sqrt(1 + colThS[i] * colThS[i]);
        const at = (1 - sstep(0.55, 1.7, dt)) * 0.75;
        if (at > 0.002) {
          cr += (C.cream[0] * 0.72 - cr) * at;
          cg += (C.cream[1] * 0.72 - cg) * at;
          cb += (C.cream[2] * 0.72 - cb) * at;
        }
        const dc = abs(row - colY[i]) / sqrt(1 + colS[i] * colS[i]);
        const ac = (1 - sstep(1.1, 2.4, dc)) * 0.92;
        if (ac > 0.002) {
          cr += (C.teal[0] * 1.0 - cr) * ac;
          cg += (C.teal[1] * 1.0 - cg) * ac;
          cb += (C.teal[2] * 1.0 - cb) * ac;
        }
      }
      // the glow round the operating point
      const ddx = i + 0.5 - opx, ddy = row - opy;
      const gl = 0.3 * exp(-(ddx * ddx + ddy * ddy) / 70);
      cr += C.amber[0] * gl;
      cg += C.amber[1] * gl;
      cb += C.amber[2] * gl;
      buf[o] = cr; buf[o + 1] = cg; buf[o + 2] = cb;
    }
  }

  // the trail, drawn as the largest alpha of discs along it
  const tl = st.tl;
  tl.fill(0);
  const nt = st.tfill;
  let qx = 0, qy = 0;
  for (let n = 0; n < nt; n++) {
    const idx = (st.thead - nt + n + NT * 2) % NT;
    const age = (n + 1) / nt;                           // 1 is the newest
    const al = pow(age, 1.8) * 0.8;
    const px1 = cl((st.tx[idx] - MX0) * SX, 0, 64), py1 = cl((MY1 - st.ty[idx]) * SY, 0, 64);
    const rr = 1.5 + 0.7 * age;
    // the discs are laid along the segment from the last sample, one every LED or so
    const seg = n === 0 ? 1 : max(1, ceil(sqrt((px1 - qx) * (px1 - qx) + (py1 - qy) * (py1 - qy))));
    for (let sI = 1; sI <= seg; sI++) {
      const f = sI / seg;
      const px = n === 0 ? px1 : qx + (px1 - qx) * f, py = n === 0 ? py1 : qy + (py1 - qy) * f;
      const x0 = max(0, floor(px - rr - 1)), x1 = min(63, ceil(px + rr + 1));
      const y0 = max(0, floor(py - rr - 1)), y1 = min(63, ceil(py + rr + 1));
      for (let j = y0; j <= y1; j++) {
        for (let i = x0; i <= x1; i++) {
          const dx = i + 0.5 - px, dy = j + 0.5 - py;
          const dd = sqrt(dx * dx + dy * dy);
          const a = al * (1 - sstep(rr - 0.8, rr + 0.6, dd));
          const q = j * 64 + i;
          if (a > tl[q]) tl[q] = a;
        }
      }
    }
    qx = px1; qy = py1;
  }
  // the operating point itself, a bright disc with a pale core
  {
    const rr = 3.0;
    const x0 = max(0, floor(opx - rr - 2)), x1 = min(63, ceil(opx + rr + 2));
    const y0 = max(0, floor(opy - rr - 2)), y1 = min(63, ceil(opy + rr + 2));
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const dx = i + 0.5 - opx, dy = j + 0.5 - opy;
        const dd = sqrt(dx * dx + dy * dy);
        const a = 1 - sstep(rr - 0.9, rr + 0.7, dd);
        const q = j * 64 + i;
        if (a > tl[q]) tl[q] = a;
      }
    }
  }
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 64; i++) {
      const a = tl[j * 64 + i];
      if (a < 0.003) continue;
      const o = ((64 + j) * W + i) * 3;
      const dx = i + 0.5 - opx, dy = j + 0.5 - opy;
      const core = 1 - sstep(0.8, 2.4, sqrt(dx * dx + dy * dy));
      const hr = C.amber[0] + (C.cream[0] - C.amber[0]) * core;
      const hg = C.amber[1] + (C.cream[1] - C.amber[1]) * core;
      const hb = C.amber[2] + (C.cream[2] - C.amber[2]) * core;
      buf[o] += (hr - buf[o]) * a;
      buf[o + 1] += (hg - buf[o + 1]) * a;
      buf[o + 2] += (hb - buf[o + 2]) * a;
    }
  }

  // ---- out: no channel goes above CAP, and a colour that would is scaled down whole
  for (let p = 0; p < W * H; p++) {
    let r = buf[p * 3], g = buf[p * 3 + 1], b = buf[p * 3 + 2];
    const top = max(r, g, b);
    if (top > LIM) {
      const nt2 = LIM + (CAP - 4 - LIM) * (1 - exp(-(top - LIM) / (CAP - LIM)));
      const k = nt2 / top;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(p % W, (p / W) | 0, r < 0 ? 0 : r > CAP ? CAP : r | 0, g < 0 ? 0 : g > CAP ? CAP : g | 0, b < 0 ? 0 : b > CAP ? CAP : b | 0);
  }
}
