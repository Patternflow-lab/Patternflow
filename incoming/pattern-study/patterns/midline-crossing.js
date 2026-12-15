// ===== Patternflow pattern =====
// Title:   Midline Crossing
// Family:  axonguidance
// Idea:    Growth cones of amber neurons on the left and cyan neurons on the right wander through dim tissue and are drawn up the netrin gradient toward the glowing floor plate at the midline, linger there in a flare, switch on their Robo receptors and are pushed out by Slit into lanes on the far side where they turn up the panel and fasciculate into bright parallel cables, so the colours swap sides at the midline, and when Robo is weakened the same cones cross, turn and cross back again until the midline is a braid.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: axon guidance at the floor plate of the spinal cord, from memory: netrin and its DCC receptor draw commissural axons to the midline (Tessier-Lavigne and Goodman, 1996 review), Slit and its Robo receptors push them out and keep them from crossing back (Kidd, Bland and Goodman, 1998 and 1999), Robo3 gating Robo1 and Robo2 (Rajagopalan and colleagues, 2000s); the growth cone drawn as a tip with filopodia after Ramon y Cajal (1890s)
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Netrin=0.3..3, Recross=0..1, Bundling=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns both axon colours and the floor plate round the wheel together. At 0 the left-born axons are amber to gold, the right-born ones cyan to ice, and the midline is deep blue-violet.
// Knob 2: Netrin. 0.3 to 3, opening at 2. The pull of the midline against the random walk of each growth cone. Low, they meander and many stall short of the floor plate; high, they run straight and fast like arrows.
// Knob 3: Recross. 0 to 1, opening at 0. How far the Robo and Slit repulsion is weakened. At 0 nothing crosses back and the lanes next to the midline fill with parallel threads; toward 1 the cones turn back through the midline again and again and the lanes become a braid across it.
// Knob 4: Bundling. 0 to 1, opening at 0.06. How strongly a growth cone follows the threads already laid. At the bottom a loose fan of fine threads; at the top a few thick bright cables with empty tissue between them.

const W = 64, H = 128, N = W * H;
const XM = 31.5;                       // the midline, between columns 31 and 32
const { floor, abs, exp, sqrt, sin, cos, atan2, PI, min, max, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = () => Math.random();
const gauss = () => sqrt(-2 * log(1 - rnd())) * cos(TAU * rnd());
const wrapPi = (a) => a - TAU * floor((a + PI) / TAU);

const NA = 36;                         // growth cones alive at once
const PRE = 90, PRE_DT = 0.15;         // seconds of model time run before the first frame
const TAU_S = 32;                      // a thread on its way to the midline loses its glow with this time constant, seconds
const TAU_F = 12;                      // a thread running along the lanes fades faster, so the lanes keep their gaps
const TAU_T = 20;                      // so does the record of where threads run
const IMAX = 1.5;

// ---- colour ---------------------------------------------------------------------
// the canvas keeps a brightness and a colour coordinate; the colour coordinate runs
// 0 to 0.5 for left-born axons (amber to gold) and 0.5 to 1 for right-born (cyan to ice)
const NI = 128, NCB = 32;
const lut = new Float32Array(NI * NCB * 3);
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function buildLut(hue) {
  for (let c = 0; c < NCB; c++) {
    const cc = (c + 0.5) / NCB;
    let h, s;
    if (cc < 0.5) {
      const u = cc / 0.5;
      h = 0.082 + 0.058 * u;
      s = 0.96 - 0.12 * u;
    } else {
      const u = (cc - 0.5) / 0.5;
      h = 0.505 + 0.045 * u;
      s = 0.93 - 0.2 * u;
    }
    for (let i = 0; i < NI; i++) {
      const I = (i / (NI - 1)) * IMAX;
      const v = Math.pow(min(I, 1), 0.88) * 0.98;
      const sat = s * (0.8 + 0.2 * sstep(0.08, 0.5, I)) * (1 - 0.55 * sstep(0.85, 1.4, I));
      hsv(h + hue, sat, v);
      const o = (c * NI + i) * 3;
      lut[o] = cr * 255;
      lut[o + 1] = cg * 255;
      lut[o + 2] = cb * 255;
    }
  }
}

// the brightest channel never passes about 196: a soft knee above 120
const lim = new Uint8Array(768);
for (let i = 0; i < 768; i++) {
  const v = i <= 120 ? i : 120 + 76 * Math.tanh((i - 120) / 76);
  lim[i] = Math.round(v);
}

// ---- the tissue: a dim moving texture, the floor plate and the netrin halo -----------
const WV = [
  // kx, ky (radians per LED), omega (radians per second), phase, amplitude
  [TAU / 23, TAU / 41, TAU / 17, 0.3, 0.22],
  [-TAU / 31, TAU / 19, -TAU / 29, 2.1, 0.18],
  [TAU / 13, -TAU / 27, TAU / 11, 4.4, 0.12],
];
const rowS = [], rowC = [];
for (let k = 0; k < 3; k++) {
  rowS.push(new Float32Array(H));
  rowC.push(new Float32Array(H));
  for (let y = 0; y < H; y++) {
    rowS[k][y] = sin(WV[k][1] * y);
    rowC[k][y] = cos(WV[k][1] * y);
  }
}
const plateX = new Float32Array(W), haloX = new Float32Array(W), leftX = new Float32Array(W), rightX = new Float32Array(W);
for (let x = 0; x < W; x++) {
  const d = x - XM;
  plateX[x] = exp(-0.5 * (d * d) / (2.4 * 2.4));
  haloX[x] = exp(-0.5 * (d * d) / (9 * 9));
  leftX[x] = sstep(30, 3, x);
  rightX[x] = sstep(33, 60, x);
}

// ---- the canvas: where threads have been -----------------------------------------------
const sx = new Float32Array(24), sy = new Float32Array(24), hx = new Float32Array(24), hy = new Float32Array(24);
// a round soft stamp of brightness I and width sg, with a wide dim halo, kept where it is brighter than what is there
function stamp(st, x, y, I, sg, c, halo, slow) {
  const R = max(halo > 0 ? 4 : 2, Math.ceil(2.5 * sg));
  const x0 = floor(x) - R + 1, y0 = floor(y) - R + 1, n = 2 * R;
  const inv = -0.5 / (sg * sg), invh = -0.5 / (1.6 * 1.6);
  for (let j = 0; j < n; j++) {
    const dx = x0 + j - x, dy = y0 + j - y;
    sx[j] = exp(dx * dx * inv);
    sy[j] = exp(dy * dy * inv);
    hx[j] = exp(dx * dx * invh);
    hy[j] = exp(dy * dy * invh);
  }
  const inten = st.inten, col = st.col, sl = st.slow;
  for (let j = 0; j < n; j++) {
    const py = y0 + j;
    if (py < 0 || py >= H) continue;
    for (let m = 0; m < n; m++) {
      const px = x0 + m;
      if (px < 0 || px >= W) continue;
      const v = I * (sx[m] * sy[j] + halo * hx[m] * hy[j]);
      const i = py * W + px;
      if (v > inten[i]) {
        inten[i] = v > IMAX ? IMAX : v;
        col[i] = c;
        sl[i] = slow;
      }
    }
  }
}
// the record of longitudinal threads, which later cones are pulled toward
function tractAdd(st, x, y, amt) {
  const x0 = floor(x) - 2, y0 = floor(y) - 2;
  for (let j = 0; j < 6; j++) {
    const dx = x0 + j - x, dy = y0 + j - y;
    sx[j] = exp(-dx * dx * 0.3);
    sy[j] = exp(-dy * dy * 0.3);
  }
  const tr = st.tract;
  for (let j = 0; j < 6; j++) {
    const py = y0 + j;
    if (py < 0 || py >= H) continue;
    for (let m = 0; m < 6; m++) {
      const px = x0 + m;
      if (px < 0 || px >= W) continue;
      const i = py * W + px;
      const v = tr[i] + amt * sx[m] * sy[j];
      tr[i] = v > 3 ? 3 : v;
    }
  }
}
function tractAt(st, x, y) {
  const px = cl(Math.round(x), 0, W - 1), py = cl(Math.round(y), 0, H - 1);
  return st.tract[py * W + px];
}

// ---- one growth cone ---------------------------------------------------------------------
// mode 0 drawn toward the midline by netrin, 1 lingering at the floor plate, 2 pushed out and
// running along the lanes, 3 not yet born
function spawn(a, st, delay) {
  // the two sides take turns, with a little chance, so neither flank runs dry
  const left = rnd() < 0.2 ? rnd() < 0.5 : (st.tog = !st.tog);
  a.s0 = left ? -1 : 1;
  a.x = left ? 1.5 + 22.5 * rnd() : 62.5 - 22.5 * rnd();
  a.y = cl(H * (1 - Math.pow(rnd(), 1.12)), 3, H - 3);
  a.th = (left ? 0 : PI) + (rnd() - 0.5) * 1.4;
  a.sp = 1.9 + 1.3 * rnd();
  a.gain = 0.7 + 0.8 * rnd();
  a.ld = rnd() < 0.85 ? -1 : 1;
  a.lane = 6 + 6 * rnd();
  a.run = 12 + 18 * -log(1 - rnd());
  if (a.run > 90) a.run = 90;
  a.cb = left ? 0.25 : 0.75;
  a.cph = TAU * rnd();
  a.cper = 40 + 80 * rnd();
  a.c = a.cb;
  a.side = a.s0;
  a.came = a.s0;
  a.mode = delay > 0 ? 3 : 0;
  a.delay = delay;
  a.timer = 0;
  a.t1 = 1;
  a.tApp = 0;
  a.age = 0;
  a.fasc = 0;
  a.cross = 0;
  a.dist = 0;
  a.wph = TAU * rnd();
  if (a.mode === 0) birth(a, st);
}
function birth(a, st) {
  a.c = a.cb + 0.2 * sin(TAU * (st.t / a.cper) + a.cph);
  st.cells.push({ x: a.x, y: a.y, c: a.c, age: 0, ph: TAU * rnd(), per: 2.5 + 4 * rnd() });
}

function stepCone(st, a, dt) {
  if (a.mode === 3) {
    a.delay -= dt;
    if (a.delay <= 0) {
      a.mode = 0;
      birth(a, st);
    }
    return;
  }
  const k = st.ks;
  const K2 = k[1], K3 = k[2], K4 = k[3];
  a.age += dt;
  a.c = a.cb + 0.2 * sin(TAU * (st.t / a.cper) + a.cph);
  const ox = a.x, oy = a.y;
  let end = false;
  let I = 0.8, sg = 0.72;
  if (a.mode === 0) {
    // netrin: heading turns toward the midline, a random walk fights it
    const d = a.x - XM;
    const target = d < 0 ? 0 : PI;
    const da = wrapPi(target - a.th);
    const kt = 0.28 * K2 * a.gain;
    const sig = 1.1 / (1 + 0.7 * K2);
    a.th += kt * da * dt + sig * sqrt(dt) * gauss();
    const toward = cos(da);
    const spd = a.sp * (0.45 + 0.55 * max(0, toward)) * (0.7 + 0.25 * K2);
    a.x += cos(a.th) * spd * dt;
    a.y += sin(a.th) * spd * dt;
    if (a.x < 0.8) { a.x = 0.8; a.th = PI - a.th; }
    if (a.x > W - 1.8) { a.x = W - 1.8; a.th = PI - a.th; }
    if (a.y < 1) { a.y = 1; a.th = -a.th; }
    if (a.y > H - 2) { a.y = H - 2; a.th = -a.th; }
    a.tApp += dt;
    I = 0.74;
    sg = 0.7;
    if (a.tApp > 40) end = true;
    const dn = a.x - XM;
    if (abs(dn) < 1.3 && a.tApp > 0.2) {
      a.mode = 1;
      a.came = dn < 0 ? -1 : 1;
      a.t1 = a.cross === 0 ? 1 + rnd() : 0.3 + 0.4 * rnd();
      a.timer = a.t1;
      a.cross++;
    }
  } else if (a.mode === 1) {
    // the pause at the floor plate
    a.timer -= dt;
    a.x += (XM + 0.8 * sin(st.t * 2.1 + a.wph) - a.x) * min(1, dt * 3);
    a.y += 0.4 * sin(st.t * 1.3 + a.wph) * dt;
    I = 0.55;
    sg = 0.8;
    if (a.timer <= 0) {
      a.mode = 2;
      a.side = -a.came;
      a.th = atan2(a.ld * 0.8, a.side);
    }
  } else {
    // Slit pushes the cone out to its lane on the far side and it turns along the panel
    const side = a.side;
    const ds = (a.x - XM) * side;
    const lane = a.lane * (1 - 0.7 * K3 * K3) + 1.5 * sin(0.11 * a.dist + a.wph) * (1 - 0.6 * K3);
    const push = 0.35 + 0.65 * (1 - K3);
    const lat = cl((lane - ds) * 0.35, -0.6, 0.9) * push;
    const thd = atan2(a.ld, lat * side);
    // pull toward threads already running ahead
    const hxv = cos(a.th), hyv = sin(a.th);
    const ax = a.x + 3.5 * hxv, ay = a.y + 3.5 * hyv;
    const tl = tractAt(st, ax - 2.6 * hyv, ay + 2.6 * hxv);
    const tr = tractAt(st, ax + 2.6 * hyv, ay - 2.6 * hxv);
    const tc = tractAt(st, ax, ay);
    const pull = (tl - tr) / (tl + tr + 0.3);
    a.fasc += (tc / (tc + 0.8) - a.fasc) * min(1, dt * 1.5);
    const da = wrapPi(thd - a.th);
    const sig = 0.32 / (1 + 0.6 * K2) * (1 - 0.7 * a.fasc * K4);
    a.th += 2.2 * da * dt + 3.6 * K4 * pull * dt + sig * sqrt(dt) * gauss();
    const spd = a.sp * 1.15 * (0.7 + 0.25 * K2) * (0.9 + 0.1 * a.gain);
    a.x += cos(a.th) * spd * dt;
    a.y += sin(a.th) * spd * dt;
    if (a.x < 0.8) { a.x = 0.8; a.th = PI - a.th; }
    if (a.x > W - 1.8) { a.x = W - 1.8; a.th = PI - a.th; }
    const stepLen = spd * dt;
    a.run -= stepLen;
    a.dist += stepLen;
    tractAdd(st, a.x, a.y, 0.45 * stepLen);
    I = 0.8 + 0.5 * cl(a.fasc, 0, 1) * (0.2 + 0.8 * K4);
    sg = 0.68 + 0.5 * K4 * a.fasc;
    if (a.run <= 0 || a.y < -1.5 || a.y > H + 1.5) end = true;
    // with Robo weakened the cone is drawn back to the midline and crosses again
    if (!end && ds > 1.5 && rnd() < 0.5 * Math.pow(K3, 1.5) * dt) {
      a.mode = 0;
      a.tApp = 0;
      a.th = side > 0 ? PI : 0;
    }
  }
  a.I = I;
  if (a.th > TAU || a.th < -TAU) a.th = wrapPi(a.th);
  // lay the thread behind the tip
  const len = sqrt((a.x - ox) * (a.x - ox) + (a.y - oy) * (a.y - oy));
  const ns = max(1, Math.ceil(len / 0.35));
  const flick = 1 + 0.05 * sin(st.t * 9 + a.wph);
  for (let s = 1; s <= ns; s++) {
    const f = s / ns;
    stamp(st, ox + (a.x - ox) * f, oy + (a.y - oy) * f, I * flick, sg, a.c, 0.1, a.mode === 2 ? 0 : 1);
  }
  if (end) {
    stamp(st, a.x, a.y, 1.0, 1.5, a.c, 0.3, 0);
    spawn(a, st, 0);
  }
}

function stepAll(st, dt) {
  const dS = exp(-dt / TAU_S), dF = exp(-dt / TAU_F), dtr = exp(-dt / TAU_T);
  const cells = st.cells;
  for (let i = cells.length - 1; i >= 0; i--) {
    cells[i].age += dt;
    if (cells[i].age > 75) {
      cells[i] = cells[cells.length - 1];
      cells.pop();
    }
  }
  const inten = st.inten, tract = st.tract, slow = st.slow;
  for (let i = 0; i < N; i++) {
    inten[i] *= slow[i] ? dS : dF;
    tract[i] *= dtr;
  }
  st.t += dt;
  for (let i = 0; i < st.ax.length; i++) stepCone(st, st.ax[i], dt);
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.3, 3), cl(kv[2], 0, 1), cl(kv[3], 0, 1)];
}

export function setup(params) {
  params.st = null;
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    t: 0, k, ks: k.slice(), hue: -9, tog: false,
    inten: new Float32Array(N), col: new Float32Array(N), slow: new Uint8Array(N), tract: new Float32Array(N),
    fr: new Float32Array(N * 3),
    ax: [], cells: [],
    colS: [new Float32Array(W), new Float32Array(W), new Float32Array(W)],
    colC: [new Float32Array(W), new Float32Array(W), new Float32Array(W)],
    rowMod: new Float32Array(H),
    lwR: 0, lwG: 0, lwB: 0, rwR: 0, rwG: 0, rwB: 0,
    bgR: 0, bgG: 0, bgB: 0, plR: 0, plG: 0, plB: 0, haR: 0, haG: 0, haB: 0,
  };
  for (let i = 0; i < NA; i++) {
    const a = {};
    spawn(a, st, rnd() * 28);
    st.ax.push(a);
  }
  params.st = st;
  for (let s = 0; s < PRE / PRE_DT; s++) stepAll(st, PRE_DT);
  return st;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  if (d > 0) stepAll(st, d);
}

function tint(st, hue) {
  buildLut(hue);
  hsv(0.55 + hue, 0.55, 0.085);
  st.bgR = cr * 255; st.bgG = cg * 255; st.bgB = cb * 255;
  hsv(0.095 + hue, 0.85, 0.085);
  st.lwR = cr * 255; st.lwG = cg * 255; st.lwB = cb * 255;
  hsv(0.52 + hue, 0.85, 0.085);
  st.rwR = cr * 255; st.rwG = cg * 255; st.rwB = cb * 255;
  hsv(0.72 + hue, 0.85, 0.40);
  st.plR = cr * 255; st.plG = cg * 255; st.plB = cb * 255;
  hsv(0.66 + hue, 0.8, 0.07);
  st.haR = cr * 255; st.haG = cg * 255; st.haB = cb * 255;
  st.hue = hue;
}

// a soft round blob added to the frame
function blob(fr, x, y, amp, sg, r, g, b) {
  const R = Math.ceil(2.5 * sg);
  const x0 = floor(x) - R + 1, y0 = floor(y) - R + 1, n = 2 * R;
  const inv = -0.5 / (sg * sg);
  for (let j = 0; j < n; j++) {
    const dx = x0 + j - x, dy = y0 + j - y;
    sx[j] = exp(dx * dx * inv);
    sy[j] = exp(dy * dy * inv);
  }
  for (let j = 0; j < n; j++) {
    const py = y0 + j;
    if (py < 0 || py >= H) continue;
    for (let m = 0; m < n; m++) {
      const px = x0 + m;
      if (px < 0 || px >= W) continue;
      const w = amp * sx[m] * sy[j];
      const o = (py * W + px) * 3;
      fr[o] += r * w;
      fr[o + 1] += g * w;
      fr[o + 2] += b * w;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const t = st.t;
  const hue = st.ks[0] + 0.02 * sin(TAU * t / 173 + 0.7);
  if (abs(hue - st.hue) > 0.002) tint(st, hue);
  const fr = st.fr, inten = st.inten, col = st.col;

  for (let k = 0; k < 3; k++) {
    const w = WV[k];
    for (let x = 0; x < W; x++) {
      const a = w[0] * x + w[2] * t + w[3];
      st.colS[k][x] = sin(a);
      st.colC[k][x] = cos(a);
    }
  }
  for (let y = 0; y < H; y++) {
    st.rowMod[y] = 0.72 + 0.28 * (0.5 * sin(TAU * (y / 46 - t / 13) + 1.3) + 0.5 * sin(TAU * (y / 71 + t / 23) + 0.4));
  }
  const { bgR, bgG, bgB, plR, plG, plB, haR, haG, haB, lwR, lwG, lwB, rwR, rwG, rwB } = st;
  const cS0 = st.colS[0], cS1 = st.colS[1], cS2 = st.colS[2], cC0 = st.colC[0], cC1 = st.colC[1], cC2 = st.colC[2];
  const rS0 = rowS[0], rS1 = rowS[1], rS2 = rowS[2], rC0 = rowC[0], rC1 = rowC[1], rC2 = rowC[2];
  const k0 = 0.22, k1 = 0.18, k2 = 0.12;
  for (let y = 0; y < H; y++) {
    const rm = st.rowMod[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const tex = 1 + k0 * (cS0[x] * rC0[y] + cC0[x] * rS0[y]) + k1 * (cS1[x] * rC1[y] + cC1[x] * rS1[y]) + k2 * (cS2[x] * rC2[y] + cC2[x] * rS2[y]);
      const pl = plateX[x] * rm, ha = haloX[x];
      const lw = leftX[x] * tex, rw = rightX[x] * tex;
      let R = bgR * tex + plR * pl + haR * ha + lwR * lw + rwR * rw;
      let G = bgG * tex + plG * pl + haG * ha + lwG * lw + rwG * rw;
      let B = bgB * tex + plB * pl + haB * ha + lwB * lw + rwB * rw;
      const I = inten[i];
      if (I > 0.004) {
        // a thread hides the tissue behind it, so amber over violet stays amber
        const keep = 1 - (I > 0.6 ? 0.85 : I * 1.4);
        R *= keep; G *= keep; B *= keep;
        const ci = cl(floor(col[i] * NCB), 0, NCB - 1);
        const ii = min(NI - 1, floor((I / IMAX) * (NI - 1) + 0.5));
        const o = (ci * NI + ii) * 3;
        R += lut[o]; G += lut[o + 1]; B += lut[o + 2];
      }
      const f = i * 3;
      fr[f] = R; fr[f + 1] = G; fr[f + 2] = B;
    }
  }

  // cell bodies: a bright dot that twinkles and fades
  for (let n = 0; n < st.cells.length; n++) {
    const c = st.cells[n];
    const ci = cl(floor(c.c * NCB), 0, NCB - 1);
    const o = (ci * NI + floor(NI * 0.66)) * 3;
    const amp = (0.34 + 0.66 * exp(-c.age / 10)) * (1 - sstep(60, 75, c.age)) * (0.68 + 0.32 * sin(TAU * t / c.per + c.ph));
    blob(fr, c.x, c.y, amp, 0.95, lut[o] / 255, lut[o + 1] / 255, lut[o + 2] / 255);
  }

  // growth cones: bright core, flicker whiskers, the flare at the floor plate, the flash at birth
  for (let n = 0; n < st.ax.length; n++) {
    const a = st.ax[n];
    if (a.mode === 3) continue;
    const ci = cl(floor(a.c * NCB), 0, NCB - 1);
    const oh = (ci * NI + NI - 1) * 3, om = (ci * NI + floor(NI * 0.62)) * 3;
    // the tip is a pale version of its thread's colour, so it reads against it
    const hr = lut[oh] * 0.4 + 150, hg = lut[oh + 1] * 0.4 + 150, hb = lut[oh + 2] * 0.4 + 150;
    const flick = 0.85 + 0.15 * sin(t * 11 + a.wph) * sin(t * 7.3 + 2 * a.wph);
    if (a.age < 1.8) {
      const u = 1 - a.age / 1.8;
      blob(fr, a.x, a.y, 0.55 * u * u, 2.2, lut[om] / 255, lut[om + 1] / 255, lut[om + 2] / 255);
    }
    if (a.mode === 1) {
      const u = cl(1 - a.timer / a.t1, 0, 1);
      const fl = sin(PI * u);
      blob(fr, a.x, a.y, 0.9 * fl, 3.0, hr / 255, hg / 255, hb / 255);
    }
    blob(fr, a.x, a.y, flick * (a.mode === 0 ? 0.8 : 1), 0.85, hr / 255, hg / 255, hb / 255);
    for (let q = 0; q < 4; q++) {
      const ang = a.th + (q - 1.5) * 0.9 + 0.5 * sin(t * (3.1 + q * 1.7) + a.wph + q);
      const ln = 1.6 + 1.6 * (0.5 + 0.5 * sin(t * (4.3 + q * 1.3) + 3 * q + a.wph));
      for (let s = 1; s <= 3; s++) {
        const rr = (ln * s) / 3;
        blob(fr, a.x + cos(ang) * (1.2 + rr), a.y + sin(ang) * (1.2 + rr), 0.5 * (1 - s / 4), 0.6, hr / 255, hg / 255, hb / 255);
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const f = (y * W + x) * 3;
      const R = fr[f], G = fr[f + 1], B = fr[f + 2];
      display.setPixel(x, y, lim[R > 767 ? 767 : R | 0], lim[G > 767 ? 767 : G | 0], lim[B > 767 ? 767 : B | 0]);
    }
  }
}
