// ===== Patternflow pattern =====
// Title:   Pollen Tube
// Family:  pollentube
// Idea:    A pistil stands the height of the panel, a rose stigma over a teal style over an ovary hung with two rows of amber ovules, and pollen falls onto the stigma and sprouts magenta tubes that grow tip first down the style in stop-and-go pulses with a calcium ring rippling off the blue-white tip, bend up the lure the open ovules give off, and burst gold into the first ovule they reach, which cuts its lure and darkens into a seed so the other tubes turn to the ovules still open while new ovules and new pollen keep coming.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 305; after the guidance of pollen tubes to the ovule by LURE peptides from the synergid cells (Tetsuya Higashiyama and colleagues, 2001; Satoshi Okuda and colleagues, 2009)
// Round:   307
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pollen=0..6, Lure=-1..1, Pulse=0..0.12
//
// Knob 1: Hue. Turns every colour of the pistil round the wheel together, one full turn over the range. At 0 the stigma is rose, the style teal, the tubes magenta with a blue-white tip and the ovules amber.
// Knob 2: Pollen. 0 to 6, opening at 2. How much pollen falls and how many tubes may grow at once, 2 at 0, 5 at the opening and 10 at 6. With few the ovules sit open and glowing, with many they are fertilised as fast as they bud and the tubes crowd the style looking for the last open one.
// Knob 3: Lure. -1 to 1, opening at 0. The reach and pull of the attractant an open ovule gives off, 16 LEDs at -1, 30 at 0 and 57 at 1. Weak, a tube passes an ovule a few LEDs away and wanders the ovary in loops; strong, it bends toward one from the neck of the style.
// Knob 4: Pulse. 0 to 0.12, opening at 0.06. How fast the tips stop and go, one growth pulse every 9 seconds at 0, 4.2 at the opening and 2 at 0.12. Slow, a tip sprints and sits still with its calcium ring spreading; fast, it shivers forward and wanders more.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, tanh, pow, PI } = Math;
const TAU = 2 * PI, HP = PI / 2;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const f32 = (n) => new Float32Array(n);
const wrapPi = (a) => a - TAU * Math.round(a / TAU);

const CX = 32;           // the axis of the pistil
const NO = 8;            // ovules, in two rows
const NT = 14;           // tubes that can be on the panel, growing or fading
const NG = 16;           // pollen grains
const NBU = 6;           // bursts
const MAXN = 240;        // nodes a tube keeps
const SP = 1.1;          // LEDs between nodes
const V0 = 9;            // LEDs a second at the peak of a growth pulse
const TMAX = 75;         // seconds a tube may look for an ovule before it gives up

// the axis leans a little through the style and stands straight in the ovary
const axisX = (y) => CX + 4 * sin(y * 0.05 + 0.4) * (1 - sstep(60, 96, y));

// half the width of the pistil at a row: a rounded cap, a style, a shoulder, a round ovary
function halfW(y) {
  if (y < 3.5) return 0;
  if (y < 15) { const u = (15 - y) / 11.5; return 24 * pow(max(0, 1 - pow(u, 1.7)), 1 / 1.7); }
  if (y < 34) return 24 - 5 * sstep(15, 34, y);
  if (y < 66) return 19 - (2 * (y - 34)) / 32;
  if (y < 98) return 17 + 13 * sstep(66, 98, y);
  if (y < 114) return 30;
  const u = (y - 114) / 13;
  return 30 * sqrt(max(0, 1 - u * u));
}

// how far inside the edge a point is, the edge bent by noise and, round the stigma, by bumps
function edgeE(px, py) {
  const hw = halfW(py);
  if (hw <= 0) return -9;
  const ws = 1 - sstep(12, 24, py);
  const warp = 3.2 * (vnoise(px * 0.11, py * 0.08, 3) - 0.5) + ws * 1.3 * sin(px * 0.62 + 0.5);
  return hw - abs(px - axisX(py)) + warp;
}

// ---- random ----
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
// one step of a unit-variance Ornstein-Uhlenbeck process with memory tau
const ou = (st, z, d, tau) => {
  const a = exp(-d / tau);
  return z * a + sqrt(1 - a * a) * gs(st);
};

function hash2(ix, iy, sd) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(sd, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, sd) {
  const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, sd), b = hash2(ix + 1, iy, sd), c = hash2(ix, iy + 1, sd), d = hash2(ix + 1, iy + 1, sd);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// ---- colour ----
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  const f = (n) => { const k = (n + (h - floor(h)) * 6) % 6; return v * (1 - s * cl(min(k, 4 - k), 0, 1)); };
  cr = f(5); cg = f(3); cb = f(1);
}
// the colours of the picture before the Hue knob turns them: hue, saturation, value
const PALDEF = [
  [0.62, 0.85, 0.085],   // 0 the ground
  [0.49, 0.78, 0.3],     // 1 style tissue
  [0.55, 0.72, 0.3],     // 2 ovary wall
  [0.94, 0.58, 0.6],     // 3 stigma
  [0.14, 0.38, 1],       // 4 pollen
  [0.885, 0.85, 0.95],   // 5 tube, magenta
  [0.965, 0.62, 1],      // 6 tube, pink
  [0.5, 0.28, 1],        // 7 the tip, blue-white
  [0.1, 0.93, 1],        // 8 ovule, amber
  [0.125, 0.5, 1],       // 9 ovule, gold core
  [0.045, 0.85, 0.27],   // 10 seed
  [0.13, 0.3, 1],        // 11 burst, gold-white
  [0.11, 0.7, 1],        // 12 lure haze
  [0.64, 0.8, 0.2],      // 13 inside the ovary
];
const NC = PALDEF.length;

// ---- the setup ----
export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    TV: f32(NPX), WS: f32(NPX), WO: f32(NPX), WI: f32(NPX), ys: f32(W),
    R: f32(NPX), G: f32(NPX), B: f32(NPX), TA: f32(NPX), TR: f32(NPX), TG: f32(NPX), TB: f32(NPX), LR: f32(NPX), LG: f32(NPX), LB: f32(NPX),
    pal: new Float64Array(NC * 3),
    ov: [], tb: [], gr: [], bu: [],
  };
  // two rows of ovules, the right row half a pitch lower, each facing the middle
  for (let r = 0; r < 4; r++) {
    st.ov.push(newOvule(15, 90 + 9 * r, 1));
    st.ov.push(newOvule(49, 94.5 + 9 * r, -1));
  }
  for (let i = 0; i < NT; i++) {
    st.tb.push({ on: false, state: 0, x: 0, y: 0, th: HP, ph: 0, om: 0, kn: 0, kc: 0, n: 0, age: 0, fireT: 0, lt: 0, al: 1, target: -1, mc: 0,
      nx: f32(MAXN), ny: f32(MAXN), nb: f32(MAXN), grain: null });
  }
  for (let i = 0; i < NG; i++) st.gr.push({ on: false, st: 0, x: 0, y: 0, vy: 0, ph: 0, t: 0, wait: 0, al: 1, tube: null });
  for (let i = 0; i < NBU; i++) st.bu.push({ on: false, x: 0, y: 0, t: 0 });
  buildTissue(st);
  params.st = st;
}

function newOvule(sx, sy, dir) {
  return { sx, sy, dir, st: 0, tm: 0, dur: 1, g: 0, a: 0, dk: 0, vis: 1, fl: 0, ft: 0, fired: false,
    cx: sx, cy: sy, rx: 3.4, ry: 4.2, ang: 0, mx: sx, my: sy, br: 0 };
}

function growOvule(st, o) {
  o.cx = o.sx + 4 * (rnd(st) - 0.5);
  o.cy = o.sy + 2.4 * (rnd(st) - 0.5);
  const sz = 0.86 + 0.3 * rnd(st);
  o.rx = 3.4 * sz; o.ry = 4.2 * sz;
  o.ang = 0.5 * (rnd(st) - 0.5);
  const lx = o.dir * o.rx * 0.95, ly = -o.ry * 0.1, c = cos(o.ang), s = sin(o.ang);
  o.mx = o.cx + c * lx - s * ly;
  o.my = o.cy + s * lx + c * ly;
  o.br = rnd(st) * TAU;
  o.g = 0; o.a = 0; o.dk = 0; o.vis = 1; o.fl = 0; o.ft = 0; o.fired = false;
}

// the tissue: where the pistil is, how bright, and how far each LED is toward the stigma and the inside of the ovary
function buildTissue(st) {
  const { TV, WS, WO, WI, ys } = st;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, py = y + 0.5, i = y * W + x;
      const e = edgeE(px, py), dxa = px - axisX(py);
      const ws = 1 - sstep(12, 24, py), wo = sstep(66, 96, py);
      WS[i] = ws; WO[i] = wo;
      const cov = sstep(-2.5, 5.5, e);
      const fib = 0.6 * vnoise(px * 0.26, py * 0.045, 1) + 0.4 * vnoise(px * 0.65, py * 0.11, 2);
      const free = (1 - wo) * (1 - ws);
      const tract = exp(-(dxa / 6) * (dxa / 6)) * free * 0.18;
      const rim = exp(-((e - 3) / 2.2) * ((e - 3) / 2.2));
      const rimWide = exp(-((e - 3.4) / 3) * ((e - 3.4) / 3));
      let v = cov * (0.74 + 0.5 * fib) * (1 + tract) * (1 + (0.25 + 0.5 * ws) * rim);
      v *= (1 - 0.3 * sstep(8, 22, py) * ws) * (1 - 0.5 * wo * (1 - rimWide));
      TV[i] = v;
      WI[i] = wo * (1 - rimWide);
    }
  }
  // the first row at each column where a grain can sit on the stigma
  for (let x = 0; x < W; x++) {
    let yy = 3.5;
    while (yy < 40 && edgeE(x + 0.5, yy) < 1.4) yy += 0.25;
    ys[x] = yy;
  }
}

// ---- the world ----
// every ovule starts empty and buds at its own time in the first minute
function resetOvules(st) {
  for (const o of st.ov) { growOvule(st, o); o.st = 0; o.tm = 0; o.dur = 60 * rnd(st); o.vis = 0; }
}

function stepOvule(st, o, d) {
  o.tm += d;
  o.br += d * 1.3;
  switch (o.st) {
    case 0:
      if (o.tm > o.dur) { growOvule(st, o); o.st = 1; o.tm = 0; o.dur = 7 + 5 * rnd(st); }
      break;
    case 1:
      o.g = sstep(0, 1, o.tm / o.dur);
      o.a = 0;
      if (o.tm > o.dur) { o.st = 2; o.tm = 0; o.dur = 100 + 140 * rnd(st); }
      break;
    case 2:
      o.g = 1; o.a = min(1, o.tm / 2);
      if (o.tm > o.dur) { o.st = 4; o.tm = 0; o.dur = 6; }
      break;
    case 3:
      o.a *= exp(-d / 0.45);
      if (o.fired) {
        o.ft += d;
        o.fl = exp(-o.ft / 0.7);
        o.dk = min(1, o.dk + d / 3);
        if (o.ft > 2.5) { o.st = 4; o.tm = 0; o.dur = 16 + 30 * rnd(st); }
      }
      break;
    case 4:
      o.a *= exp(-d / 0.45);
      o.dk = min(1, o.dk + d / 2.5);
      o.fl *= exp(-d / 0.7);
      if (o.tm > o.dur) { o.st = 5; o.tm = 0; o.dur = 5; }
      break;
    default:
      o.a = 0;
      o.vis = 1 - sstep(0, 1, o.tm / o.dur);
      if (o.tm > o.dur) { o.st = 0; o.tm = 0; o.dur = 3 + 12 * rnd(st); o.vis = 0; }
  }
}

function spawnTube(st, gr) {
  const t = st.tb.find((q) => !q.on);
  if (!t) return null;
  t.on = true; t.state = 0;
  t.x = gr.x; t.y = gr.y + 0.4;
  t.th = HP + (rnd(st) - 0.5) * 0.5;
  t.ph = rnd(st) * TAU; t.om = gs(st); t.kn = gs(st); t.kc = 0;
  t.n = 1; t.nx[0] = t.x; t.ny[0] = t.y; t.nb[0] = 0.5;
  t.age = 0; t.fireT = 0; t.lt = 0; t.al = 1; t.target = -1; t.mc = rnd(st);
  t.grain = gr;
  return t;
}

let GX = 0, GY = 0, GN = 99;
// the pull of the lure at a point, a sum over the open ovules of strength times exp(-distance / reach) toward each.
// GN is the distance to the nearest open micropyle.
function lureAt(st, x, y, L) {
  GX = 0; GY = 0; GN = 99;
  for (let j = 0; j < NO; j++) {
    const o = st.ov[j];
    if (o.a < 0.02) continue;
    const dx = o.mx - x, dy = o.my - y, d = sqrt(dx * dx + dy * dy) + 0.5;
    if (o.a > 0.5 && d < GN) GN = d;
    const s = (o.a * exp(-d / L)) / d;
    GX += s * dx; GY += s * dy;
  }
}

function fire(st, t, o) {
  t.state = 2; t.fireT = 0;
  o.fired = true; o.ft = 0; o.fl = 1;
  const b = st.bu.find((q) => !q.on);
  if (b) Object.assign(b, { on: true, x: o.mx, y: o.my, t: 0 });
}

function stepTube(st, t, d, P) {
  t.age += d;
  if (t.state >= 2) {
    t.fireT += d;
    t.al = t.state === 2 ? 1 - sstep(4, 18, t.fireT) : 1 - sstep(2, 12, t.fireT);
    if (t.al <= 0.01) t.on = false;
    return;
  }
  t.om = ou(st, t.om, d, 7);
  t.ph += (TAU / P.T) * (1 + 0.22 * cl(t.om, -2, 2)) * d;
  const gg = 0.5 + 0.5 * sin(t.ph);
  let ds, kap = 0;
  if (t.state === 1) {
    // the last LEDs: the tube turns for the micropyle and runs in
    const o = st.ov[t.target], dx = o.mx - t.x, dy = o.my - t.y, dist = sqrt(dx * dx + dy * dy);
    t.th += wrapPi(atan2(dy, dx) - t.th) * min(1, d * 7);
    ds = min(5.5 * d, dist);
    t.lt += d;
    if (dist < 1.1 || t.lt > 5) { fire(st, t, o); return; }
  } else {
    const x = t.x, y = t.y;
    lureAt(st, x, y, P.L);
    // a tip slows as it nears an open micropyle
    ds = V0 * P.vs * gg * gg * d * (0.5 + 0.5 * sstep(2, 12, GN));
    // the style pulls the tip down toward its axis until the ovary opens out
    const wt = 1 - sstep(66, 84, y);
    const thd = HP + cl((axisX(y) - x) * 0.035, -0.5, 0.5);
    kap += 0.1 * wt * sin(thd - t.th);
    // the lure, and a sharper turn when the mouth is close
    const gm = sqrt(GX * GX + GY * GY);
    if (gm > 1e-6) kap += P.gain * (1 + 1.6 * exp(-GN / 6)) * tanh(3 * gm) * ((GY * cos(t.th) - GX * sin(t.th)) / gm);
    // wander, along the length of the tube
    t.kn = ou(st, t.kn, ds, 8);
    kap += P.wander * t.kn;
    // the other tips
    for (let j = 0; j < NT; j++) {
      const q = st.tb[j];
      if (q === t || !q.on || q.state >= 2) continue;
      const dx = x - q.x, dy = y - q.y, dd = dx * dx + dy * dy;
      if (dd > 49 || dd < 1e-4) continue;
      const dist = sqrt(dd), w = (1 - dist / 7) * (1 - dist / 7);
      kap += 0.22 * w * sin(atan2(dy, dx) - t.th);
    }
    // the wall of the pistil
    const ax = axisX(y), s = x < ax ? -1 : 1;
    const e = halfW(y) - abs(x - ax);
    if (e < 4.5) {
      const hp = halfW(y + 0.5) - halfW(y - 0.5);
      kap += 0.4 * sstep(4.5, 1, e) * sin(atan2(hp, -s) - t.th);
    }
    // a tube that has looked too long gives up
    if (t.age > TMAX || t.n >= MAXN - 1) { t.state = 3; t.fireT = 0; return; }
  }
  kap = cl(kap, -0.42, 0.42);
  t.kc += (kap - t.kc) * (1 - exp(-ds / 2.5));
  t.th += t.kc * ds;
  t.x += cos(t.th) * ds;
  t.y += sin(t.th) * ds;
  if (t.state === 0) {
    // a tip is never closer than 2 LEDs to the wall
    const ax = axisX(t.y), e = halfW(t.y) - abs(t.x - ax);
    if (e < 2.4) t.x += (t.x < ax ? 1 : -1) * (2.4 - e);
    t.y = cl(t.y, 5.5, 121);
  }
  const lx = t.nx[t.n - 1], ly = t.ny[t.n - 1];
  if ((t.x - lx) * (t.x - lx) + (t.y - ly) * (t.y - ly) >= SP * SP && t.n < MAXN) {
    t.nx[t.n] = t.x; t.ny[t.n] = t.y; t.nb[t.n] = gg; t.n++;
  }
  // an open ovule whose micropyle the tip comes near takes the tube, and shuts its lure for every other
  if (t.state === 0) {
    for (let j = 0; j < NO; j++) {
      const o = st.ov[j];
      if (o.st !== 2 || o.a < 0.5) continue;
      const dx = o.mx - t.x, dy = o.my - t.y;
      if (dx * dx + dy * dy < P.rcap * P.rcap) { t.state = 1; t.target = j; t.lt = 0; o.st = 3; o.fired = false; o.ft = 0; break; }
    }
  }
}

function stepGrains(st, d, M) {
  const k = st.ks;
  let live = 0, act = 0;
  for (let i = 0; i < NG; i++) {
    const g = st.gr[i];
    if (g.on && g.st < 2) live++;
  }
  for (let i = 0; i < NT; i++) if (st.tb[i].on && st.tb[i].state < 2) act++;
  if (live < M + 2 && rnd(st) < d * (0.2 + 0.3 * k[1])) {
    const g = st.gr.find((q) => !q.on), x = axisX(8) + (rnd(st) - 0.5) * 34;
    if (g && !st.gr.some((q) => q.on && abs(q.x - x) < 4.5 && q.y < 16)) {
      Object.assign(g, { on: true, st: 0, x, y: -2.5, vy: 2.6 + 1.6 * rnd(st), ph: rnd(st) * TAU, t: 0, wait: 2 + 4 * rnd(st), al: 1, tube: null });
    }
  }
  for (let i = 0; i < NG; i++) {
    const g = st.gr[i];
    if (!g.on) continue;
    if (g.st === 0) {
      g.y += g.vy * d;
      g.x += sin(st.t * 1.3 + g.ph) * 0.7 * d;
      const ysf = st.ys[cl(floor(g.x), 0, W - 1)] - 1.4;
      if (g.y >= ysf) { g.y = ysf; g.st = 1; g.t = 0; }
    } else if (g.st === 1) {
      g.t += d;
      if (g.t > g.wait && act < M) {
        const t = spawnTube(st, g);
        if (t) { g.st = 2; g.tube = t; act++; }
      }
    } else {
      g.al = g.tube.al;
      if (!g.tube.on) g.on = false;
    }
  }
}

function stepWorld(st, d) {
  const k = st.ks;
  st.t += d;
  const T = 9 * pow(2 / 9, k[3] / 0.12);
  const P = { T, L: 30 * pow(1.9, k[2]), gain: 0.24 * pow(1.6, k[2]), rcap: 3.4 + 1.1 * k[2], vs: pow(4.2 / T, 0.3), wander: 0.03 * (1 + 0.6 * k[3] / 0.12) };
  const M = Math.round(2 + 1.3 * k[1]);
  for (let j = 0; j < NO; j++) stepOvule(st, st.ov[j], d);
  stepGrains(st, d, M);
  for (let i = 0; i < NT; i++) if (st.tb[i].on) stepTube(st, st.tb[i], d, P);
  for (let i = 0; i < NBU; i++) {
    const b = st.bu[i];
    if (b.on) { b.t += d; if (b.t > 2.4) b.on = false; }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 6), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    resetOvules(st);
    // the first picture is a pistil that has been pollinated for two and a half minutes
    for (let f = 0; f < 1500; f++) stepWorld(st, 0.1);
  }
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  if (d > 0) stepWorld(st, d);
}

// ---- drawing ----
const rgb = [0, 0, 0];
// moves the colour held in rgb toward palette colour c, by t, the colour first scaled by m
function bl(P, c, t, m = 1) {
  for (let k = 0; k < 3; k++) rgb[k] += (P[c * 3 + k] * m - rgb[k]) * t;
}
// adds palette colour c, as bright as f(dx, dy) says, over a box of half size ext round (cx, cy)
function stamp(st, cx, cy, ext, c, f) {
  const { R, G, B, pal: P } = st;
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, ceil(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, ceil(cy + ext));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const q = f(x + 0.5 - cx, y + 0.5 - cy);
      if (q < 0.004) continue;
      const i = y * W + x;
      R[i] += q * P[c * 3]; G[i] += q * P[c * 3 + 1]; B[i] += q * P[c * 3 + 2];
    }
  }
}
const sq = (v) => v * v;

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { R, G, B, TA, TR, TG, TB, LR, LG, LB, TV, WS, WO, WI, pal: P } = st;
  const h0 = st.ks[0], k2 = st.ks[2];
  for (let c = 0; c < NC; c++) {
    const p = PALDEF[c];
    hsv(p[0] + h0, p[1], p[2]);
    P[c * 3] = cr; P[c * 3 + 1] = cg; P[c * 3 + 2] = cb;
  }

  // the ground and the tissue
  for (let y = 0, i = 0; y < H; y++) {
    const bg = 0.85 + 0.3 * (y / H);
    for (let x = 0; x < W; x++, i++) {
      const tv = TV[i], ws = WS[i], wo = WO[i], wt = 1 - ws - wo, wi = WI[i];
      R[i] = P[0] * bg + tv * (ws * P[9] + wt * P[3] + wo * (P[6] + (P[39] - P[6]) * wi));
      G[i] = P[1] * bg + tv * (ws * P[10] + wt * P[4] + wo * (P[7] + (P[40] - P[7]) * wi));
      B[i] = P[2] * bg + tv * (ws * P[11] + wt * P[5] + wo * (P[8] + (P[41] - P[8]) * wi));
      TA[i] = 0; TR[i] = 0; TG[i] = 0; TB[i] = 0; LR[i] = 0; LG[i] = 0; LB[i] = 0;
    }
  }

  // the lure: a haze streaming from every open micropyle toward the middle
  const Lv = 9 * pow(1.9, k2), rr = ceil(Lv * 2.4);
  for (let j = 0; j < NO; j++) {
    const o = st.ov[j], a = o.a * o.vis;
    if (a < 0.03) continue;
    const br = 0.2 * a * (0.88 + 0.12 * sin(o.br * 0.6));
    stamp(st, o.mx, o.my, rr, 12, (dx, dy) => {
      const d = sqrt(dx * dx + dy * dy);
      return d > rr ? 0 : br * exp(-d / Lv) * (1 - sstep(rr * 0.6, rr, d)) * (0.45 + 0.55 * cl(((o.dir * dx) / (d + 1)) * 0.8 + 0.2, 0, 1));
    });
  }

  // the tubes: capsules of 2 to 3 LEDs with a soft glow round them, the tip blue-white
  for (let ti = 0; ti < NT; ti++) {
    const t = st.tb[ti];
    if (!t.on) continue;
    const n = t.n, al = t.al * 0.85, state = t.state;
    const dimA = state === 3 ? 1 - 0.5 * sstep(0, 2, t.fireT) : 1;
    for (let i = 0; i <= n; i++) {
      const px = i < n ? t.nx[i] : t.x, py = i < n ? t.ny[i] : t.y, b = i < n ? t.nb[i] : 0.5;
      const dist = (n - i) * SP, tipw = state < 2 ? exp(-dist / 3.6) : 0;
      let fw = 0;
      if (state === 2) { const tw = t.fireT - dist / 110; if (tw > 0) fw = exp(-tw / 1.1); }
      const v = (0.52 + 0.3 * b + 0.4 * tipw + 0.4 * fw) * dimA;
      for (let k = 0; k < 3; k++) rgb[k] = P[15 + k] + (P[18 + k] - P[15 + k]) * t.mc;
      bl(P, 7, tipw * 0.85);
      bl(P, 11, fw * 0.85);
      const x0 = max(0, floor(px - 1.9)), x1 = min(W - 1, ceil(px + 1.9)), y0 = max(0, floor(py - 1.9)), y1 = min(H - 1, ceil(py + 1.9));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const cov = cl((1.9 - sqrt(sq(x + 0.5 - px) + sq(y + 0.5 - py))) / 1.4, 0, 1) * al;
          if (cov <= 0) continue;
          const o = y * W + x, cv = cov * v;
          if (cov > TA[o]) TA[o] = cov;
          if (cv * rgb[0] > TR[o]) TR[o] = cv * rgb[0];
          if (cv * rgb[1] > TG[o]) TG[o] = cv * rgb[1];
          if (cv * rgb[2] > TB[o]) TB[o] = cv * rgb[2];
        }
      }
      if ((i & 1) === 0) {
        const hx0 = max(0, floor(px - 3.4)), hx1 = min(W - 1, ceil(px + 3.4)), hy0 = max(0, floor(py - 3.4)), hy1 = min(H - 1, ceil(py + 3.4));
        for (let y = hy0; y <= hy1; y++) {
          for (let x = hx0; x <= hx1; x++) {
            const f = 0.15 * al * v * exp(-(sq(x + 0.5 - px) + sq(y + 0.5 - py)) / 3.2), o = y * W + x;
            LR[o] += f * rgb[0]; LG[o] += f * rgb[1]; LB[o] += f * rgb[2];
          }
        }
      }
    }
  }
  for (let i = 0; i < NPX; i++) {
    const ta = TA[i];
    R[i] = R[i] * (1 - ta) + TR[i] + LR[i];
    G[i] = G[i] * (1 - ta) + TG[i] + LG[i];
    B[i] = B[i] * (1 - ta) + TB[i] + LB[i];
  }

  // the tips: a blue-white core and the calcium ring that spreads from it with every growth pulse
  for (let ti = 0; ti < NT; ti++) {
    const t = st.tb[ti];
    if (!t.on || t.state >= 2) continue;
    const gg = 0.5 + 0.5 * sin(t.ph), ca = 0.5 + 0.5 * sin(t.ph - 1.2);
    const ph = (t.ph - 1.2) / TAU, u = ph - floor(ph);
    const rg = 1.8 + 5.2 * u, ramp = 0.5 * pow(1 - u, 1.4) * sstep(0, 0.1, u);
    stamp(st, t.x, t.y, 9, 7, (dx, dy) => {
      const r2 = dx * dx + dy * dy;
      return (0.5 + 0.35 * gg) * exp(-r2 / 1.5) + (0.06 + 0.08 * ca) * exp(-r2 / 6) + ramp * exp(-sq((sqrt(r2) - rg) / 1.15));
    });
  }

  // the ovules, and the mouth of each micropyle while its lure is on
  for (let j = 0; j < NO; j++) {
    const o = st.ov[j];
    if (o.st === 0 || o.vis < 0.01) continue;
    const sc = (0.25 + 0.75 * o.g) * (1 + 0.15 * o.fl) * (1 - 0.12 * o.dk);
    const rx = o.rx * sc, ry = o.ry * sc, rm = 0.5 * (rx + ry), ca = cos(o.ang), sa = sin(o.ang);
    const br = o.vis * (0.9 + 0.1 * sin(o.br)), glow = (0.3 * o.a + 0.55 * o.fl) * br, ext = max(rx, ry) + 6;
    const x0 = max(0, floor(o.cx - ext)), x1 = min(W - 1, ceil(o.cx + ext)), y0 = max(0, floor(o.cy - ext)), y1 = min(H - 1, ceil(o.cy + ext));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - o.cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - o.cx, u = (dx * ca + dy * sa) / rx, w = (-dx * sa + dy * ca) / ry, q = sqrt(u * u + w * w), i = y * W + x;
        if (glow > 0.01 && q > 0.9) {
          const f = glow * exp((-(q - 0.9) * rm) / 2.4) * (1 - sstep(1.5, 3.2, q));
          R[i] += f * P[24]; G[i] += f * P[25]; B[i] += f * P[26];
        }
        const cov = cl((1 - q) * rm + 0.55, 0, 1) * o.vis;
        if (cov <= 0) continue;
        const core = sstep(0, 0.85, 1 - q), light = 1 - 0.18 * w;
        rgb[0] = P[24]; rgb[1] = P[25]; rgb[2] = P[26];
        bl(P, 9, core * 0.85);
        for (let k = 0; k < 3; k++) rgb[k] *= light;
        bl(P, 10, o.dk, 0.8 + 0.3 * core);
        bl(P, 11, o.fl * (0.45 + 0.55 * core));
        R[i] += (rgb[0] * br - R[i]) * cov; G[i] += (rgb[1] * br - G[i]) * cov; B[i] += (rgb[2] * br - B[i]) * cov;
      }
    }
    const ma = 0.7 * o.a * o.vis;
    if (ma > 0.03) stamp(st, o.mx, o.my, 3, 11, (dx, dy) => ma * exp(-(dx * dx + dy * dy) / 1.1));
  }

  // the pollen
  for (let gi = 0; gi < NG; gi++) {
    const g = st.gr[gi];
    if (!g.on) continue;
    const rad = g.st === 0 ? 1.45 : 1.45 + 0.3 * sstep(0, 1.5, g.t);
    const hyd = g.st === 1 ? 0.18 * (0.6 + 0.4 * sin(st.t * 2.1 + g.ph)) : 0;
    const x0 = max(0, floor(g.x - 4)), x1 = min(W - 1, ceil(g.x + 4)), y0 = max(0, floor(g.y - 4)), y1 = min(H - 1, ceil(g.y + 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - g.y;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - g.x, r2 = dx * dx + dy * dy, i = y * W + x;
        if (hyd > 0) { const f = hyd * exp(-r2 / 5); R[i] += f * P[12]; G[i] += f * P[13]; B[i] += f * P[14]; }
        const cov = cl((rad + 0.55 - sqrt(r2)) / 1.1, 0, 1) * g.al;
        if (cov <= 0) continue;
        const sh = 0.82 + 0.3 * exp(-(sq(dx + 0.5) + sq(dy + 0.5)) / 1.4);
        R[i] += (P[12] * sh - R[i]) * cov; G[i] += (P[13] * sh - G[i]) * cov; B[i] += (P[14] * sh - B[i]) * cov;
      }
    }
  }

  // the bursts: a ring of gold-white leaving the micropyle
  for (let bi = 0; bi < NBU; bi++) {
    const b = st.bu[bi];
    if (!b.on) continue;
    const rg = 2 + 20 * (1 - exp(-b.t / 0.7)), amp = 0.8 * exp(-b.t / 0.8), fl = 1.1 * exp(-b.t / 0.25);
    stamp(st, b.x, b.y, ceil(rg + 5), 11, (dx, dy) => {
      const r2 = dx * dx + dy * dy;
      return amp * exp(-sq((sqrt(r2) - rg) / 1.4)) + fl * exp(-r2 / 9);
    });
  }

  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      display.setPixel(x, y, cl(R[i] * 255, 0, 255) + 0.5 | 0, cl(G[i] * 255, 0, 255) + 0.5 | 0, cl(B[i] * 255, 0, 255) + 0.5 | 0);
    }
  }
}
