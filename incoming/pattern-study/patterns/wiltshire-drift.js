// ===== Patternflow pattern =====
// Title:   Wiltshire Drift
// Family:  rendezvous
// Idea:    The panel is the view from a target satellite on a circular orbit, with the radial direction across the panel, the direction of travel up and down it and the target a warm light at the middle, and twenty to forty chasers fly through it on the exact Clohessy-Wiltshire solution, so a chaser with no radial offset runs a closed ellipse twice as tall as it is wide, one pushed outward or inward slips three pi times its offset along the track every lap and unrolls into a long looping trochoid that sweeps down the warm right side or up the cool left, and now and then one makes two real burns to meet the target, flaring at the first, bending in along the solved transfer and flaring again as it dissolves into the light.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the linearised relative motion of two bodies on nearby circular orbits (George W. Hill, 1878, lunar theory; W. H. Clohessy and R. S. Wiltshire, "Terminal Guidance System for Satellite Rendezvous", Journal of the Aerospace Sciences 27, 1960), from memory; every chaser is the closed-form state transition matrix evaluated each frame, never stepped, and a rendezvous is the textbook two-impulse solve (the first burn is minus the inverse of the position-from-velocity block times the position-from-position block times the start position, the second burn cancels the arrival velocity); the panel mapping, the colour by drift rate, the population and the Drift knob's one common burn are the pattern's own
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=1..4, Drift=-1..1, Swarm=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together with its brightness kept; at 0 a chaser drifting forward (up the panel) is aqua, one that stays level is violet and one drifting back (down) runs through orchid to coral, the target is warm white and the ground a deep indigo that leans cool on the left and warm on the right. The ground swings only 43 degrees either way as the knob turns, so it stays a blue or a violet.
// Knob 2: Pace. 1 to 4, opening at 2. How fast the orbit goes round, one lap in 45 s at 1, 34 s at 2 and 20 s at 4, the whole picture speeding up together. A rendezvous coast takes 0.24 to 0.57 of a lap, 8 to 20 s at 2.
// Knob 3: Drift. -1 to 1, opening at 0. How far the chasers' centres sit off the target's orbit, which sets how fast they drift along the track, 3/2 of the offset a radian: at -1 the largest offset is 4 LED and the picture is slow, nearly closed ellipses slipping 34 LED a lap at most; at 0 offsets reach 22 LED and the loops unroll at up to 6 LED a second at Pace 2; at 1 they reach 30 LED and run at up to 8. Turning it is one common burn that rescales every free chaser's offset within a few seconds.
// Knob 4: Swarm. -1 to 1, opening at 0.06. How many chasers fly and how long their light stays: 20 chasers with a 12 s trail at -1, 31 with 21 s at 0.06 and 40 with 30 s at 1, the fewer ones a little brighter.

const W = 64, H = 128, NPX = W * H, CX = 32, CY = 64;
const { floor, ceil, abs, exp, sqrt, sin, cos, pow, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, f) => a + (b - a) * f;
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the physics ------------------------------------------------------------------
// Time is the orbit's own angle, tau = n t, so n = 1 and a velocity is LED per radian. The
// Pace knob only changes how fast tau runs against the clock the Lab hands over, which keeps
// every closed form below exact however the knob moves. x is radial (outward is +, drawn to
// the right), y is along the track (forward is +, drawn upward), and the target sits at 0,0.
let ex = 0, ey = 0, evx = 0, evy = 0;
function hill(sg, d) {
  const c = cos(d), s = sin(d);
  const x0 = sg.x, y0 = sg.y, u0 = sg.vx, w0 = sg.vy;
  ex = (4 - 3 * c) * x0 + s * u0 + 2 * (1 - c) * w0;
  ey = 6 * (s - d) * x0 + y0 - 2 * (1 - c) * u0 + (4 * s - 3 * d) * w0;
  evx = 3 * s * x0 + c * u0 + 2 * s * w0;
  evy = 6 * (c - 1) * x0 - 2 * s * u0 + (4 * c - 3) * w0;
}
// the state of a body at orbit angle tp, from whichever burn segment holds that moment
let eSeg = 0;
function evalAt(b, tp) {
  const segs = b.segs;
  let i = segs.length - 1;
  while (i > 0 && segs[i].tau > tp) i--;
  eSeg = i;
  hill(segs[i], tp - segs[i].tau);
}
// two-impulse rendezvous in T radians: the velocity to leave with, so that the coast lands
// on the target, and the velocity the chaser arrives with (the second burn cancels it)
const tr = [0, 0, 0, 0];
function solveTransfer(x0, y0, T) {
  const c = cos(T), s = sin(T);
  const a1 = (4 - 3 * c) * x0, a2 = 6 * (s - T) * x0 + y0;
  const p = s, q = 2 * (1 - c), r = -q, w = 4 * s - 3 * T;
  const det = p * w - q * r;
  if (abs(det) < 0.4) return false;
  tr[0] = -(w * a1 - q * a2) / det;
  tr[1] = -(-r * a1 + p * a2) / det;
  tr[2] = 3 * s * x0 + c * tr[0] + 2 * s * tr[1];
  tr[3] = 6 * (c - 1) * x0 - 2 * s * tr[0] + (4 * c - 3) * tr[1];
  return true;
}

// ---- colour -----------------------------------------------------------------------
// drift rate -> colour: forward drift aqua, level violet, backward coral
const PAL = [[0.34, 0.92, 0.9], [0.48, 0.69, 1], [0.73, 0.52, 1], [1, 0.48, 0.81], [1, 0.66, 0.38]];
const INDIGO = [0.28, 0.2, 0.66];
const lutC = new Float32Array(129 * 3);
const colX = new Float32Array(W * 3);
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
let cr = 0, cg = 0, cb = 0;
function rot(r, g, b) {
  cr = cl(m00 * r + m01 * g + m02 * b, 0, 1);
  cg = cl(m10 * r + m11 * g + m12 * b, 0, 1);
  cb = cl(m20 * r + m21 * g + m22 * b, 0, 1);
}
function palAt(d) {
  const f = (cl(d, -1, 1) + 1) * 2;
  const i = min(3, floor(f)), k = f - i;
  const a = PAL[i], b = PAL[i + 1];
  rot(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
}
function buildColours(h) {
  setHue(h);
  for (let i = 0; i <= 128; i++) {
    palAt(i / 64 - 1);
    lutC[i * 3] = cr; lutC[i * 3 + 1] = cg; lutC[i * 3 + 2] = cb;
  }
  // the ground leans cool on the left and warm on the right, the same way the drift colours do,
  // and swings only 43 degrees either way as the wheel turns, so that it stays a blue or a violet and never a brown
  setHue(0.12 * sin(TAU * h));
  for (let x = 0; x < W; x++) {
    palAt(0.8 * (x + 0.5 - CX) / 32);
    const pr = cr, pg = cg, pb = cb;
    rot(INDIGO[0] * 0.66 + pr * 0.34, INDIGO[1] * 0.66 + pg * 0.34, INDIGO[2] * 0.66 + pb * 0.34);
    const m = max(cr, cg, cb, 0.01);
    colX[x * 3] = cr / m; colX[x * 3 + 1] = cg / m; colX[x * 3 + 2] = cb / m;
  }
}

// ---- the knobs ----------------------------------------------------------------------
const XREF = 30;   // LED: the scale of a drifting centre's offset from the target's orbit
function knobSet(kv) {
  const k2 = cl(kv[1], 1, 4);
  const period = 45 * pow(20 / 45, (k2 - 1) / 3);
  const u = (cl(kv[3], -1, 1) + 1) * 0.5;
  return {
    hue: cl(kv[0], 0, 1),
    om: TAU / period,
    s: 0.12 + 0.88 * pow((cl(kv[2], -1, 1) + 1) * 0.5, 0.55),
    n: round(20 + 20 * u),
    gain: 1.5 - 0.65 * u,
    trail: 12 + 18 * u,
  };
}
const dOf = (xg, s) => cl(xg / (XREF * (0.25 + 0.75 * s)), -1, 1);

// ---- the clock: the orbit angle at every moment of the last 70 s ----------------------------
const HN = 700, HSTEP = 0.1;
function tauAt(st, back) {
  const tt = st.t - back;
  if (tt <= 0) return st.kn.om * tt;
  let k = floor(tt / HSTEP);
  if (k > st.hk) k = st.hk;
  if (st.hk - k > HN - 2) k = st.hk - (HN - 2);
  const a = st.hist[k % HN];
  const t0 = k * HSTEP;
  let b, t1;
  if (k + 1 <= st.hk) { b = st.hist[(k + 1) % HN]; t1 = t0 + HSTEP; } else { b = st.tau; t1 = st.t; }
  if (t1 - t0 < 1e-9) return a;
  return a + (b - a) * cl((tt - t0) / (t1 - t0), 0, 1);
}

// ---- bodies -----------------------------------------------------------------------------
// A body is a list of burn segments, each a start state that the closed form carries on from.
// A chaser's centre offset xg = 4 x + 2 vy never changes between burns, and it sets the
// drift: -3/2 xg of track per radian, so -3 pi xg a lap.
function newBody(st, mode0) {
  const s = st.sApp, om = st.kn.om;
  const side = Math.random() < 0.5 ? -1 : 1;
  const X = XREF * s;
  let xg = side * X * sqrt(0.03 + 0.97 * Math.random());
  const sc = min(s, 1);
  // a loop needs the epicycle radius above 3/4 of the offset; a nearly level chaser gets a big ellipse
  let A = max(abs(xg) * (0.7 + 0.5 * Math.random()), 4 + (4 + 20 * pow(1 - sc, 1.5)) * Math.random());
  const D0 = 64 + 2 * A + 4;
  const slow = 1.5 * abs(xg) * om < 0.8;
  let mode = mode0;
  if (mode0 === 'spawn') mode = Math.random() < 0.12 ? 'rel' : 'edge';
  else if (mode0 === 'init') mode = 'sweep';
  let x0, y0, vx0, vy0;
  const th = Math.random() * TAU;
  if (mode === 'rel') {
    xg = side * X * 0.28 * Math.random();
    A = max(A, abs(xg) + 2.5);
    x0 = 0; y0 = 0;
    vx0 = (Math.random() < 0.5 ? -1 : 1) * sqrt(max(A * A - xg * xg, 0));
    vy0 = xg / 2;
  } else {
    if (mode === 'edge' || mode === 'sweep') A = min(A, max(4.5, 36 - abs(xg)));
    x0 = xg + A * cos(th);
    vx0 = -A * sin(th);
    vy0 = (xg - 4 * x0) / 2;
    let yg;
    if (mode === 'edge') yg = (xg > 0 ? 1 : -1) * (D0 + 1.5 * abs(xg) * om * 9 * Math.random());
    else yg = (Math.random() * 2 - 1) * (slow ? 50 : D0);
    y0 = yg + 2 * vx0;
  }
  const init = mode0 === 'init';
  const b = {
    segs: [{ tau: st.tau, x: x0, y: y0, vx: vx0, vy: vy0, d: dOf(xg, s), hot: 0 }],
    birth: init ? -1e9 : st.tau,
    end: null,
    env: 1,
    retire: false,
    born: st.t - (init ? Math.random() * 120 : 0),
    life: 150 + 250 * Math.random(),
    A,
    lum: 0.8 + 0.2 * Math.random(),
    flight: null,
    mode,
  };
  if (mode === 'rel') {
    st.flashes.push({ t0: st.t, x: CX, y: CY, dx: 0, dy: 0, mag: 0, jit: null });
    st.pulse = min(1.2, st.pulse + 0.25);
  }
  return b;
}

// a common burn: every free chaser's offset is rescaled by rho, its amplitude kept
function retarget(st, sNew) {
  const rho = sNew / st.sApp;
  for (const b of st.bodies) {
    if (b.end !== null || b.flight || b.retire) continue;
    evalAt(b, st.tau);
    const x = ex, y = ey, vx = evx, vy = evy;
    const xg = 4 * x + 2 * vy;
    const xg2 = cl(xg * rho, -36, 36);
    const dx = x - xg2;
    b.A = cl(b.A * rho, 4, max(4.5, 36 - abs(xg2)));
    const vx2 = abs(dx) <= b.A ? (vx < 0 ? -1 : 1) * sqrt(b.A * b.A - dx * dx) : 0;
    b.segs.push({ tau: st.tau, x, y, vx: vx2, vy: (xg2 - 4 * x) / 2, d: dOf(xg2, sNew), hot: 0 });
    if (b.segs.length > 5) {
      let drop = 0;
      while (drop < b.segs.length - 1 && b.segs[drop + 1].tau <= st.tauTail) drop++;
      if (drop > 0) b.segs.splice(0, drop);
    }
  }
  st.sApp = sNew;
}

// ---- a rendezvous --------------------------------------------------------------------------
const pathAt = [0, 0, 0, 0];
function tryPlan(st) {
  const cand = [];
  for (const b of st.bodies) if (b.end === null && !b.flight && !b.retire && b.env >= 1 && b.segs[b.segs.length - 1].tau < st.tau - 0.2) cand.push(b);
  if (!cand.length) return false;
  let best = null, bestScore = 1e9;
  for (let k = 0; k < 9; k++) {
    const b = cand[floor(Math.random() * cand.length)];
    evalAt(b, st.tau);
    const x = ex, y = ey, vx = evx, vy = evy;
    if (abs(x) > 26 || abs(y) > 56 || x * x + y * y < 14 * 14) continue;
    const T = 1.5 + 2.1 * Math.random();
    if (!solveTransfer(x, y, T)) continue;
    const vpx = tr[0], vpy = tr[1], vtx = tr[2], vty = tr[3];
    const d1x = vpx - vx, d1y = vpy - vy;
    const m1 = sqrt(d1x * d1x + d1y * d1y), m2 = sqrt(vtx * vtx + vty * vty);
    if (m1 < 3.5 || m1 + m2 > 38) continue;
    // the whole coast has to stay on the panel
    let ok = true;
    const tmp = { x, y, vx: vpx, vy: vpy };
    for (let j = 1; j < 14 && ok; j++) {
      hill(tmp, T * j / 14);
      if (abs(ex) > 30.5 || abs(ey) > 62) ok = false;
    }
    if (!ok) continue;
    const score = (m1 + m2) * (0.8 + 0.4 * Math.random());
    if (score < bestScore) {
      bestScore = score;
      best = { b, x, y, vpx, vpy, vtx, vty, d1x, d1y, T, m1 };
    }
  }
  if (!best) return false;
  const { b, x, y, vpx, vpy, vtx, vty, d1x, d1y, T, m1 } = best;
  b.segs.push({ tau: st.tau, x, y, vx: vpx, vy: vpy, d: dOf(4 * x + 2 * vpy, st.sApp), hot: 1 });
  b.flight = { arr: st.tau + T, vtx, vty };
  const jit = [];
  for (let i = 0; i < 9; i++) jit.push(Math.random() - 0.5);
  // the exhaust leaves opposite to the burn; the panel's y runs down
  const l = sqrt(d1x * d1x + d1y * d1y);
  st.flashes.push({ t0: st.t, x: CX + x, y: CY - y, dx: -d1x / l, dy: d1y / l, mag: m1, jit });
  return true;
}
function arrive(st, b) {
  const f = b.flight;
  b.end = f.arr;
  b.flight = null;
  const m = sqrt(f.vtx * f.vtx + f.vty * f.vty) + 1e-6;
  const jit = [];
  for (let i = 0; i < 9; i++) jit.push(Math.random() - 0.5);
  st.flashes.push({ t0: st.t, x: CX, y: CY, dx: f.vtx / m, dy: -f.vty / m, mag: m, jit });
  st.pulse = min(1.3, st.pulse + 0.7);
}

// ---- stepping ---------------------------------------------------------------------------
function step(st, dt) {
  const kn = st.kn;
  const t0 = st.t, tau0 = st.tau;
  st.t += dt;
  st.tau += kn.om * dt;
  while ((st.hk + 1) * HSTEP <= st.t) {
    st.hk++;
    st.hist[st.hk % HN] = tau0 + kn.om * (st.hk * HSTEP - t0);
  }
  st.tauTail = tauAt(st, kn.trail);
  st.pulse *= exp(-dt / 1.4);

  if (abs(kn.s - st.sApp) > 0.05 && st.t >= st.nextRet) {
    retarget(st, st.sApp + cl(kn.s - st.sApp, -0.1, 0.1));
    st.nextRet = st.t + 0.3;
  }

  let alive = 0, flights = 0;
  const bs = st.bodies;
  for (let i = bs.length - 1; i >= 0; i--) {
    const b = bs[i];
    if (b.retire) {
      b.env -= dt / 2.5;
      if (b.env <= 0) bs.splice(i, 1);
      continue;
    }
    if (b.end !== null) {
      if (b.end <= st.tauTail) bs.splice(i, 1);
      continue;
    }
    if (b.flight) {
      if (st.tau >= b.flight.arr) { arrive(st, b); continue; }
      flights++; alive++;
      continue;
    }
    // out of the panel and going away: let go, the trail drains by itself
    evalAt(b, st.tau);
    const yg = ey - 2 * evx;
    const vd = -1.5 * (4 * ex + 2 * evy);
    if (abs(yg) > 64 + 2 * b.A + 8 && yg * vd > 0) { b.end = st.tau; continue; }
    if (st.t - b.born > b.life) { b.retire = true; continue; }
    alive++;
  }
  // population
  if (st.t >= st.nextSpawn) {
    if (alive < kn.n) {
      bs.push(newBody(st, 'spawn'));
      st.nextSpawn = st.t + 0.3 + 0.5 * Math.random();
    } else if (alive > kn.n) {
      const pick = [];
      for (const b of bs) if (b.end === null && !b.flight && !b.retire) pick.push(b);
      if (pick.length) pick[floor(Math.random() * pick.length)].retire = true;
      st.nextSpawn = st.t + 0.25;
    }
  }
  if (st.t >= st.nextRdv) {
    if (flights < 3 && tryPlan(st)) st.nextRdv = st.t + 4 + 8 * Math.random();
    else st.nextRdv = st.t + 1;
  }
}

function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    kn, t: 0, tau: 0, tauTail: 0,
    hist: new Float64Array(HN), hk: 0,
    bodies: [], flashes: [], pulse: 0,
    nextSpawn: 0, nextRdv: 3 + 4 * Math.random(), nextRet: 0,
    sApp: kn.s,
    acc: new Float32Array(NPX * 3),
    hx: new Float32Array(W), hy: new Float32Array(H),
    sx: new Float32Array(W), cx: new Float32Array(W), shx: new Float32Array(W), chx: new Float32Array(W),
    sg: new Float32Array(H), cg: new Float32Array(H), sy: new Float32Array(H), cy: new Float32Array(H),
  };
  st.hist[0] = 0;
  for (let i = 0; i < kn.n; i++) st.bodies.push(newBody(st, 'init'));
  for (let i = 0; i < 700; i++) step(st, 0.1);
  st.flashes.length = 0;
  params.st = st;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  st.kn = knobSet(kv);
  let d = cl(dt || 0, 0, 0.5);
  while (d > 1e-6) {
    const h = min(d, 0.05);
    step(st, h);
    d -= h;
  }
}

// ---- painting -------------------------------------------------------------------------------
let acc = null;
const LS = 28;
const lut = new Float32Array(260);
for (let i = 0; i < 260; i++) {
  const q = i / LS;
  lut[i] = q < 9 ? pow(1 - q / 9, 2.5) : 0;
}
// a soft disc of radius 3 sigma, added in light
function stamp(sx, sy, sig, r, g, b) {
  const rad = 3 * sig;
  const x0 = max(0, floor(sx - rad)), x1 = min(W - 1, ceil(sx + rad));
  const y0 = max(0, floor(sy - rad)), y1 = min(H - 1, ceil(sy + rad));
  if (x1 < x0 || y1 < y0) return;
  const inv = 1 / (sig * sig);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - sy;
    const dy2 = dy * dy * inv;
    let i = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, i += 3) {
      const dx = x + 0.5 - sx;
      const q = dx * dx * inv + dy2;
      if (q < 9) {
        const w = lut[(q * LS) | 0];
        acc[i] += r * w; acc[i + 1] += g * w; acc[i + 2] += b * w;
      }
    }
  }
}

const AGE = new Float32Array(129);
for (let i = 0; i <= 128; i++) AGE[i] = pow(1 - i / 128, 1.0);
const PEAK = 165;

function drawBody(st, b) {
  const env = b.env;
  if (env <= 0.01) return;
  const tauNow = st.tau;
  const span = tauNow - st.tauTail;
  if (span < 1e-6) return;
  const head = b.end === null ? tauNow : b.end;
  const tail = max(st.tauTail, b.birth);
  if (head <= tail) return;
  const lum = env * b.lum * st.kn.gain * PEAK / 2.945;
  let tp = head;
  let hr = 1, hg = 1, hb = 1, hx = 0, hy = 0, hhot = 0;
  let first = true;
  while (tp > tail) {
    evalAt(b, tp);
    const sp = sqrt(evx * evx + evy * evy);
    const sx = CX + ex, sy = CY - ey;
    const u = (tauNow - tp) / span;
    const sg = b.segs[eSeg];
    let dd = sg.d, hot = sg.hot;
    if (eSeg > 0) {
      const w = sstep(0, 0.6, tp - sg.tau);
      const pg = b.segs[eSeg - 1];
      dd = lerp(pg.d, sg.d, w);
      hot = lerp(pg.hot, sg.hot, w);
    }
    const li = ((dd + 1) * 64 + 0.5) | 0;
    let r = lutC[li * 3], g = lutC[li * 3 + 1], bl = lutC[li * 3 + 2];
    if (hot > 0) {
      const k = 0.5 * hot;
      r = lerp(r, 1, k); g = lerp(g, 0.93, k); bl = lerp(bl, 0.72, k);
    }
    const sig = (1.15 - 0.4 * u) * (1 + 0.12 * hot);
    const dtau = cl(0.9 / max(sp, 1e-3), 0.004, 0.25);
    const ds = sp * dtau;
    const I = AGE[(u * 128) | 0] * (1 + 0.15 * hot);
    if (first) { hr = r; hg = g; hb = bl; hx = sx; hy = sy; hhot = hot; first = false; }
    if (sx > -4 && sx < W + 4 && sy > -4 && sy < H + 4) {
      const wgt = lum * I * ds / (0.9 * sig) * 0.9;
      stamp(sx, sy, sig, r * wgt, g * wgt, bl * wgt);
    }
    tp -= dtau;
  }
  if (b.flight) {
    // the coast still to fly, laid faintly ahead of the head: the solved transfer, so the bend into the target can be read
    const sg = b.segs[b.segs.length - 1];
    const arr = b.flight.arr;
    const left = arr - tauNow;
    const nseg = 40;
    hill(sg, tauNow - sg.tau);
    let px = ex, py = ey;
    for (let j = 1; j <= nseg; j++) {
      const f = j / nseg;
      hill(sg, tauNow + left * f - sg.tau);
      const dl = sqrt((ex - px) * (ex - px) + (ey - py) * (ey - py));
      px = ex; py = ey;
      const w = 46 * (1 - 0.5 * f) * env * dl / 2.8;
      stamp(CX + ex, CY - ey, 0.95, 1.0 * w, 0.92 * w, 0.72 * w);
    }
  }
  if (b.end === null) {
    const k = lerp(0.45, 0.7, hhot);
    const w = 0.7 * env * b.lum * 235;
    stamp(hx, hy, 1.35 + 0.5 * hhot, lerp(hr, 1, k) * w, lerp(hg, 1, k) * w, lerp(hb, 0.95, k) * w);
  }
}

function drawFlash(st, f) {
  const age = st.t - f.t0;
  const life = f.mag > 0 ? 1.4 : 1.0;
  if (age > life) return false;
  const k = exp(-age / 0.28);
  const sig = 1.1 + 2.6 * (1 - exp(-age / 0.16));
  const peak = f.mag > 0 ? 250 : 150;
  stamp(f.x, f.y, sig, peak * k, peak * 0.94 * k, peak * 0.8 * k);
  if (f.mag > 0) {
    const reach = min(20, 5 + 1.1 * f.mag) * (1 - exp(-age / 0.17));
    const k2 = exp(-age / 0.45);
    for (let j = 1; j <= 9; j++) {
      const fr = j / 9;
      const dist = reach * fr;
      const lat = f.jit[j - 1] * 0.7 * dist;
      const px = f.x + f.dx * dist - f.dy * lat;
      const py = f.y + f.dy * dist + f.dx * lat;
      const w = (1 - 0.7 * fr) * k2 * 175;
      stamp(px, py, 0.95 + 0.17 * dist, w, w * 0.78, w * 0.5);
    }
  }
  return true;
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  acc = st.acc;
  buildColours(st.kn.hue);

  // the ground: a glow round the target that is twice as tall as wide, like the orbits, and a
  // slow grain across the panel
  const p = st.tau * 0.07;
  const { hx, hy, sx, cx, shx, chx, sg, cg, sy, cy } = st;
  for (let x = 0; x < W; x++) {
    const ux = (x + 0.5 - CX) / 30;
    hx[x] = exp(-2.1 * ux * ux);
    const a = 0.13 * x;
    sx[x] = sin(a); cx[x] = cos(a);
    const h = 0.071 * x + 1.7 + 0.73 * p + 0.9 * cos(0.09 * x + p);
    shx[x] = sin(h); chx[x] = cos(h);
  }
  for (let y = 0; y < H; y++) {
    const uy = (y + 0.5 - CY) / 60;
    hy[y] = exp(-2.1 * uy * uy);
    const g = 0.052 * y + 1.3 * sin(0.045 * y - 1.1 * p) + 0.9 * p;
    sg[y] = sin(g); cg[y] = cos(g);
    const a = 0.088 * y;
    sy[y] = sin(a); cy[y] = cos(a);
  }
  const glow = 46 + 40 * st.pulse;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t1 = sx[x] * cg[y] + cx[x] * sg[y];
      const t2 = shx[x] * cy[y] - chx[x] * sy[y];
      const tex = 0.5 + 0.25 * t1 + 0.22 * t2;
      const L = 36 + glow * hx[x] * hy[y] + 22 * tex;
      const i = (y * W + x) * 3;
      acc[i] = L * colX[x * 3]; acc[i + 1] = L * colX[x * 3 + 1]; acc[i + 2] = L * colX[x * 3 + 2];
    }
  }

  for (const b of st.bodies) drawBody(st, b);

  for (let i = st.flashes.length - 1; i >= 0; i--) if (!drawFlash(st, st.flashes[i])) st.flashes.splice(i, 1);

  // the target
  const br = 0.9 + 0.1 * sin(TAU * st.t / 5.3);
  stamp(CX, CY, 3.6, 46 * br + 110 * st.pulse, 40 * br + 95 * st.pulse, 32 * br + 75 * st.pulse);
  stamp(CX, CY, 1.5, 245 * br, 232 * br, 205 * br);

  for (let i = 0; i < NPX; i++) {
    const q = i * 3;
    let r = acc[q], g = acc[q + 1], b = acc[q + 2];
    if (r > 190) r = 190 + 65 * (1 - exp(-(r - 190) / 65));
    if (g > 190) g = 190 + 65 * (1 - exp(-(g - 190) / 65));
    if (b > 190) b = 190 + 65 * (1 - exp(-(b - 190) / 65));
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
