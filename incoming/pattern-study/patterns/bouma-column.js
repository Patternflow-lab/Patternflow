// ===== Patternflow pattern =====
// Title:   Bouma Column
// Family:  turbidite
// Idea:    A core through a sea-floor fan where every turbidity current lays a graded bed, pale coarse sand on a scoured base with mud flames, then flat laminae, sinuous ripple laminae, fine laminae and blue-grey mud, so the beds pile up under a turbid cloud that settles grain by grain while the whole column glides down and compacts.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 302; after the Bouma sequence (Arnold Bouma, 1962) and the turbidity-current deposit model of Kuenen and Migliorini (1950)
// Round:   304
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.8..4, Strength=-1..1, Ripple=-1..1
//
// Knob 1: Hue. Turns the palette, rock, water and cloud together. At 0 it is pale sand, ochre, olive-grey, slate and a cool blue-grey mud with dark slate laminae.
// Knob 2: Pace. 0.8 to 4, opening at 2. How often a current comes down: one every 25 seconds at 0.8, every 16 at 2, every 11 at 4, with the rush, the settling grains and the glide of the column quicker too.
// Knob 3: Strength. -1 to 1, opening at 0. How big the currents are. Stronger ones lay thicker, coarser beds that run the full sequence and scour deeper; weaker ones leave thin silt and mud. The grain of every bed already in the core follows at once.
// Knob 4: Ripple. -1 to 1, opening at 0. Wavelength and height of the ripple laminae, and the spacing and weight of the laminae round them, in every bed at once: waves of 6 to 11 LEDs and fine lines at -1, 40 LEDs and more with heavy lines at 1.

// The column is a stack of beds, newest first. A current lays one bed on a scoured, undulating base, in the order of the Bouma
// sequence: Ta coarse and massive, Tb flat laminae, Tc ripple laminae, Td fine laminae, Te mud. Weak currents leave only the
// upper divisions. Quiet mud settles until the next current, and beds compact as they are buried. The view holds the base of
// the column still, lets the surface rise as beds are laid, and glides down after it.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const YT = 32;          // row the sediment surface settles towards
const MAXB = 160;       // most beds kept
const PRE_DT = 0.2;     // step of the run before the first frame
const SUB = 1 / 20;     // one step of the simulation
const INV_H0SQ = 1 / 49;

// ---- random and noise -----------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
function hash2(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + 1013904223;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(u, v) {
  const iu = floor(u), iv = floor(v), fu = u - iu, fv = v - iv;
  const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
  const a = hash2(iu, iv), b = hash2(iu + 1, iv), c = hash2(iu, iv + 1), d = hash2(iu + 1, iv + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}
function vn1(u) {
  const iu = floor(u), f = u - iu, s = f * f * (3 - 2 * f);
  const a = hash2(iu, 31), b = hash2(iu + 1, 31);
  return a + (b - a) * s;
}

// ---- palette --------------------------------------------------------------
// Sediment by grain size g, 0 for mud to 1 for clean coarse sand. RGB keys, turned round the wheel by knob 1 afterwards.
const KEYS = [
  [0.00, 72, 84, 108],
  [0.10, 88, 100, 120],
  [0.22, 102, 112, 124],
  [0.34, 114, 120, 114],
  [0.46, 142, 138, 108],
  [0.58, 174, 154, 112],
  [0.72, 202, 174, 124],
  [0.86, 226, 208, 164],
  [1.00, 240, 230, 198],
];
const NSET = 5, HOFF = [-0.016, -0.008, 0, 0.008, 0.016];   // each bed's palette leans a little round the wheel
const CARB = [38, 50, 72];
const PEL0 = [108, 116, 114], PEL1 = [148, 154, 138];     // hemipelagic mud, a little greener and paler than the turbidite mud
const CLOUD = [152, 172, 194], WTOP = [3, 7, 18], WBOT = [9, 20, 38];

function turn(c, dh, out, o) {
  const r = c[0], g = c[1], b = c[2];
  const mx = max(r, g, b), mn = min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = h / 6 + dh;
  h = (h - floor(h)) * 6;
  const s = mx > 0 ? d / mx : 0, v = mx, i = floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[o + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  out[o + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function buildPalette(st, hue) {
  const tmp = [0, 0, 0];
  for (let set = 0; set < NSET; set++) {
    const h = hue + HOFF[set], L = st.lut, o = set * 768;
    for (let i = 0; i < 256; i++) {
      const g = i / 255;
      let k = 0;
      while (k < KEYS.length - 2 && g > KEYS[k + 1][0]) k++;
      const a = KEYS[k], b = KEYS[k + 1], u = cl((g - a[0]) / (b[0] - a[0]), 0, 1);
      tmp[0] = a[1] + (b[1] - a[1]) * u; tmp[1] = a[2] + (b[2] - a[2]) * u; tmp[2] = a[3] + (b[3] - a[3]) * u;
      turn(tmp, h, L, o + i * 3);
    }
    for (let i = 0; i < 64; i++) {
      const u = i / 63;
      tmp[0] = PEL0[0] + (PEL1[0] - PEL0[0]) * u; tmp[1] = PEL0[1] + (PEL1[1] - PEL0[1]) * u; tmp[2] = PEL0[2] + (PEL1[2] - PEL0[2]) * u;
      turn(tmp, h, st.lutP, set * 192 + i * 3);
    }
  }
  turn(CARB, hue, st.pal, 0);
  turn(CLOUD, hue, st.pal, 3);
  turn(WTOP, hue, st.pal, 6);
  turn(WBOT, hue, st.pal, 9);
  st.lh = hue;
}

// grading curve over the whole Bouma sequence: coarse at the base, mud at the top
const GR = new Float32Array(256);
for (let i = 0; i < 256; i++) GR[i] = 1 - pow(i / 255, 1.5);

// ---- state ----------------------------------------------------------------
export function setup(params) {
  params.st = {
    init: false, acc: 0, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], lh: -9,
    beds: [], ev: null, clock: 0, gapT: 6, reg: 0,
    y0: YT, A: 0, ve: 0.4, susp: 0.1, rush: 0, cu: 0, cv: 0, hc: 12, gnow: 0.2, gr: [], head: -99, hdir: 1, hv: 30, ht: 99,
    lut: new Float32Array(NSET * 768), lutP: new Float32Array(NSET * 192), pal: new Float32Array(12), cc: new Float32Array(3),
    S: new Float32Array(W), Ce: new Float32Array(MAXB), DL: new Float32Array(MAXB),
    R: new Float32Array(NPX), G: new Float32Array(NPX), B: new Float32Array(NPX),
  };
}

// each bed leans a little round the colour wheel and a little light or dark, so no two read the same
function tints(st) {
  return { tv: 1 + 0.04 * gs(st), hi: cl(Math.round(2 + 0.9 * gs(st)), 0, NSET - 1) };
}

function mkPelagic(st) {
  const b = {
    kind: 1, T: 0, rate: 0.55 + 0.9 * rnd(st), ...tints(st), cur: 0, cf: 1, top: 0, Dn: 0, live: false, ease: 1,
    gp: 0.3 + 0.35 * rnd(st), dk: 0.25 + 0.3 * rnd(st), p1: rnd(st) * TAU, Pp: 6 + 3 * rnd(st),
    und: new Float32Array(W), er: null, dl: null, af: 0,
  };
  b.px = new Float32Array(W);
  for (let x = 0; x < W; x++) b.px[x] = 0.8 * sin(x * 0.07 + b.p1);
  const o = rnd(st) * 800;
  const tl = gs(st) * 1.1;
  for (let x = 0; x < W; x++) b.und[x] = 0.7 * (vn1(x * 0.04 + o) * 2 - 1) + tl * ((x - 31.5) / 32);
  b.dl = b.und;
  st.beds.unshift(b);
  return b;
}

function mkEvent(st) {
  const k3n = (st.ks[2] + 1) / 2;
  const z = 0.25 + 0.9 * st.reg + 0.7 * gs(st) + 1.2 * (k3n - 0.5);
  let m = 0.1 + 0.88 / (1 + exp(-1.3 * z));
  // now and then a current far bigger or smaller than the package it comes in
  const od = rnd(st);
  if (od < 0.13) m = 0.76 + 0.2 * rnd(st);
  else if (od > 0.92) m = 0.1 + 0.08 * rnd(st);
  const T = (8.5 + 25 * pow(m, 1.4)) * (0.9 + 0.3 * k3n) * exp(0.3 * gs(st));
  const sc = m + 0.1 * gs(st);
  const d0 = sc > 0.5 ? 0 : sc > 0.36 ? 1 : sc > 0.22 ? 2 : 3;
  // where the divisions Ta..Te end, as fractions of the whole sequence
  const w = [0.12, 0.1, 0.46, 0.12, 0.2];
  let tot = 0;
  for (let i = 0; i < 5; i++) { w[i] *= 0.72 + 0.56 * rnd(st); tot += w[i]; }
  const c = [0, 0, 0, 0, 0];
  let acc = 0;
  for (let i = 0; i < 4; i++) { acc += w[i] / tot; c[i + 1] = acc; }
  const s0 = c[d0], cap = 0.5 + 0.5 * cl(pow(m, 0.8) + 0.16 * gs(st), 0, 1);
  const E = min((0.8 + 4.2 * pow(m, 1.3)) * (0.6 + 0.6 * k3n), 0.3 * T);
  const U = 0.9 + 1.4 * m;
  const b = {
    kind: 0, T, ...tints(st), tilt: gs(st) * (1.4 + 2 * m), lat: gs(st) * 1.1, cur: 0, cf: 1, top: 0, Dn: 0, live: true, ease: 0, m, d0, s0, c1: c[1], c2: c[2], c3: c[3], c4: c[4],
    cap, gk: (cap * GR[(s0 * 255) | 0] + [0, 0.06, 0.13, 0.2][d0]) / GR[(s0 * 255) | 0], tone: gs(st) * 1.1, es: (1.1 * (1 - s0)) / T,
    Pb: 8.4 + 1.2 * rnd(st), Pc: 5.4 + 0.8 * rnd(st), Pd: 7 + 1 * rnd(st),
    lam: 14 + 10 * m + 4 * rnd(st), amp: 0.9 + 0.8 * m + 0.3 * rnd(st), clim: (rnd(st) < 0.5 ? -1 : 1) * (0.07 + 0.09 * rnd(st)),
    pr: rnd(st) * TAU, p1: rnd(st) * TAU, p2: rnd(st) * TAU, p3: rnd(st) * TAU,
    af: m > 0.3 ? 0.7 + 2 * m : 0, lean: (rnd(st) < 0.5 ? -1 : 1) * (0.5 + 0.7 * rnd(st)), sp: 6 + 3 * rnd(st), fs: (rnd(st) * 9000) | 0,
    und: new Float32Array(W), er: new Float32Array(W), dl: null, gp: 0, Pp: 6,
    nc: 0, clx: [], clw: [], cly: [], clt: [], clh: 0,
  };
  if (m > 0.5 && d0 === 0) {
    b.nc = 1 + ((m * 4 * rnd(st)) | 0);
    for (let i = 0; i < b.nc; i++) {
      b.clx.push(rnd(st) * W); b.clw.push(2.6 + 2.4 * rnd(st)); b.cly.push(0.6 + 0.2 * b.T * rnd(st)); b.clt.push(1.1 + 0.9 * rnd(st));
    }
    b.clh = 0.2 * b.T + 4;
  }
  // terms that depend on the column only: the wander of the laminae and of the ripple crests
  b.lx = new Float32Array(W); b.wbx = new Float32Array(W); b.wdx = new Float32Array(W); b.amx = new Float32Array(W); b.rph = new Float32Array(W); b.rsc = -1;
  for (let x = 0; x < W; x++) {
    b.wbx[x] = 0.7 * sin(x * 0.21 + b.p1) + 0.5 * sin(x * 0.083 + b.p2);
    b.wdx[x] = 0.5 * sin(x * 0.13 + b.p2) + 0.3 * sin(x * 0.047 + b.p3);
    b.amx[x] = b.amp * (0.8 + 0.4 * sin(x * 0.07 + b.p1));
    // the grain runs coarser to one side and wavers a little across the bed
    b.lx[x] = 1 + 0.24 * b.lat * ((x - 31.5) / 32) + 0.14 * sin(x * 0.11 + b.p3);
  }
  const o1 = rnd(st) * 800, o2 = rnd(st) * 800, o3 = rnd(st) * 800, o4 = rnd(st) * 800;
  for (let x = 0; x < W; x++) {
    b.und[x] = U * ((vn1(x * 0.026 + o1) * 2 - 1) + 0.4 * (vn1(x * 0.085 + o2) * 2 - 1)) + b.tilt * ((x - 31.5) / 32);
    b.er[x] = E * sstep(0.25, 0.8, vn1(x * 0.034 + o3)) * (0.7 + 0.3 * vn1(x * 0.11 + o4));
  }
  st.beds.unshift(b);
  return b;
}

function nextGap(st) {
  st.clock = 0;
  st.gapT = (3 + 9 * pow(rnd(st), 1.3)) * exp(0.25 * st.reg);
}

function startEvent(st) {
  const top = st.beds[0];
  if (top) top.live = false;
  const b = mkEvent(st);
  st.ev = { b, p: 0, dur: 5.5 + 6 * b.m };
  st.rush = 0.65 + 0.35 * b.m;
  st.hdir = rnd(st) < 0.5 ? -1 : 1;
  st.hv = 26 + 22 * b.m;
  st.ht = 0;
}

function endEvent(st) {
  const b = st.ev.b;
  b.live = false; b.ease = 1; b.cur = b.T;
  b.dl = new Float32Array(W);
  for (let x = 0; x < W; x++) b.dl[x] = b.und[x] + b.er[x];
  st.ev = null;
  mkPelagic(st);
  nextGap(st);
}

// One step of the simulation: events, deposition, compaction, the cloud.
function step(st, dt) {
  st.t += dt;
  const ks = st.ks, r = ks[1] / 2, sr = sqrt(r);
  st.reg += (-st.reg / 80) * dt + sqrt((2 * dt) / 80) * gs(st);
  const beds = st.beds;
  if (!beds.length) { mkPelagic(st); nextGap(st); }
  const ev = st.ev;
  if (!ev) {
    st.clock += dt * sqrt(r);
    if (st.clock >= st.gapT) startEvent(st);
    else {
      const p = beds[0];
      p.cur += 0.45 * p.rate * (0.75 + 0.25 * sr) * dt * exp(-p.cur / 16);
    }
    st.susp *= exp(-dt / 9);
    if (st.susp < 0.1) st.susp += (0.1 - st.susp) * (1 - exp(-dt / 4));
    st.gnow += (0.12 - st.gnow) * (1 - exp(-dt / 6));
  } else {
    const b = ev.b;
    ev.p += (dt * sr) / ev.dur;
    const p = min(ev.p, 1);
    b.cur = b.T * (1 - pow(1 - p, 2.2));
    b.ease = sstep(0, 0.12, p);
    const peak = 0.5 + 0.45 * b.m;
    st.susp += (peak * pow(1 - p, 0.5) + 0.05 - st.susp) * (1 - exp(-dt / 0.7));
    const sTop = b.s0 + ((1 - b.s0) * b.cur) / b.T;
    st.gnow = GR[(min(sTop, 1) * 255) | 0] * b.gk;
    if (ev.p >= 1) endEvent(st);
  }
  st.rush *= exp(-dt / 1.4);
  const vx = 3 + 16 * st.rush + 3 * st.susp;
  st.cu += vx * dt;
  st.cv += (0.9 + 1.4 * st.susp) * dt;
  st.hc += ((8 + 22 * st.susp) - st.hc) * (1 - exp(-dt / 1.5));
  st.ht += dt;

  // grains settling out of the cloud: coarse ones fall fast and early, the fine ones are the last to reach the bed
  const gr = st.gr;
  const lam = (0.6 + 14 * st.susp + 8 * st.rush) * dt;
  let nn = floor(lam) + (rnd(st) < lam - floor(lam) ? 1 : 0);
  while (nn-- > 0 && gr.length < 44) {
    const g = st.gnow * (0.4 + 0.6 * rnd(st));
    gr.push({ x: rnd(st) * W, z: 1 + rnd(st) * st.hc, v: 0.7 + 4.4 * g * g * 2 + 0.5 * rnd(st), r: 1.45 + 0.9 * g + 0.3 * rnd(st), g, ph: rnd(st) * TAU });
  }
  for (let i = gr.length - 1; i >= 0; i--) {
    const q = gr[i];
    q.z -= q.v * dt;
    q.x += 0.9 * sin(st.t * 0.7 + q.ph) * dt;
    if (q.z <= 0) { gr[i] = gr[gr.length - 1]; gr.pop(); }
  }

  // compaction, and the depth of every bed
  let D = 0;
  const kc = 1 - exp(-dt / 9);
  for (let j = 0; j < beds.length; j++) {
    const b = beds[j];
    if (j > 0) {
      const mid = D + 0.5 * b.cur * b.cf;
      b.cf += (0.55 + 0.45 * exp(-mid / 55) - b.cf) * kc;
    }
    b.top = D;
    D += b.cur * b.cf;
    b.Dn = D;
  }
  // The view holds the base of the column still and lets the surface rise as beds are laid, then glides down after it.
  const dA = D - st.A;
  st.ve += (max(0, dA) / dt - st.ve) * (1 - exp(-dt / 40));
  st.y0 -= dA;
  st.y0 += (0.6 * st.ve + (YT - st.y0) / 16 + 1.6 * max(0, 14 - st.y0)) * dt;
  while (beds.length > 2 && beds[beds.length - 1].top > H + 6) {
    const b = beds.pop();
    D -= b.cur * b.cf;
  }
  st.y0 = cl(st.y0, 2, 64);
  st.A = D;
}

// a column worth opening on: a good share of its depth is sand-coloured, with at least two thick coarse beds and three
// thick ones that show their ripple laminae
function openingGood(st) {
  let vis = 0, sand = 0, big = 0, rip = 0;
  for (const b of st.beds) {
    if (b.top >= H - st.y0) break;
    const th = min(b.cur * b.cf, H - st.y0 - b.top);
    vis += th;
    if (b.kind === 0 && b.gk > 0.6) {
      let c = 0;
      for (let i = 0; i < 12; i++) if (GR[((b.s0 + ((1 - b.s0) * (i + 0.5)) / 12) * 255) | 0] * b.gk > 0.5) c++;
      sand += (th * c) / 12;
      if (!b.live && th > 10) big++;
    }
    if (b.kind === 0 && !b.live && b.d0 <= 1 && th > 12) rip++;
  }
  return vis > 0 && sand > 0.34 * vis && big >= 2 && rip >= 3;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.8, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // Run the column up before the first frame: until beds fill the panel, with several coarse ones among them,
    // on to a current that is in full flow.
    st.reg = gs(st);
    for (let n = 0; n < 7000; n++) {
      step(st, PRE_DT);
      const last = st.beds[st.beds.length - 1];
      const full = st.t > 60 && st.beds.length > 3 && last.top > H - 6;
      if (full && st.ev && st.ev.p > 0.22 && st.ev.p < 0.45 && (n > 5000 || openingGood(st))) break;
    }
  }
  const a = 1 - exp(-d / 0.2);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.acc += d;
  while (st.acc >= SUB) {
    step(st, SUB);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
let cr = 0, cg = 0, cb = 0, ltw = 2, zk = 1, rp7 = 1;       // ltw: thickness of the dark laminae in LEDs, never under 1.9; zk: how far the ripple zone reaches
const win = (s, lo, hi, e, first) => (first ? 1 : sstep(lo - e, lo + e, s)) * (1 - sstep(hi - e, hi + e, s));
// the phase of the ripple crests along a bed for the present wavelength
function ripplePhase(b, rs) {
  for (let x = 0; x < W; x++) b.rph[x] = (TAU * x) / (b.lam * rs) + b.pr + 1.3 * sin(x * 0.045 + b.p3) + 0.8 * sin(x * 0.103 + b.p2);
  b.rsc = rs;
}
// where the ripple division ends in a bed, as a fraction of the whole sequence
const c3of = (b) => min(b.c2 + (b.c3 - b.c2) * zk, b.c4 - 0.04);
const tri = (q, P) => {
  let u = q / P;
  u -= floor(u);
  return u < 0.5 ? u * 2 : 2 - u * 2;
};

// Colour of bed b at height hl above its base (uncompacted units), column x. Sets cr, cg, cb.
function shadeBed(st, b, x, hl, rs, ps, kg, dmul, tcr, below) {
  const lut = st.lut;
  let r, g, bl;
  if (b.kind === 1) {
    const v = 0.5 + 0.5 * sin((TAU * (hl + b.px[x])) / (b.Pp * ps));
    const gi = b.hi * 192 + (cl((b.gp + 0.06 * (v - 0.5)) * 63, 0, 63) | 0) * 3;
    r = st.lutP[gi]; g = st.lutP[gi + 1]; bl = st.lutP[gi + 2];
    // the first LEDs of it are dark, rich in carbon, and it clears upward
    const kc = b.dk * (1 - sstep(1.4, 3.2, hl)), pal = st.pal;
    r += (pal[0] - r) * kc; g += (pal[1] - g) * kc; bl += (pal[2] - bl) * kc;
  } else {
    let s = b.s0 + ((1 - b.s0) * hl) / b.T;
    if (s > 1) s = 1;
    const e = b.es, d0 = b.d0, c3 = c3of(b);
    let gam = GR[(s * 255) | 0] * b.gk * b.lx[x] + b.tone * 0.05;
    let dg = 0, kc = 0;
    // Tb, planar lamination
    if (d0 <= 1) {
      const wb = win(s, b.c1, b.c2, e, d0 === 1);
      if (wb > 0.002) {
        const P = b.Pb * ps, t = tri(hl + b.wbx[x], P), th = cl(1 - ltw / (b.cf * P), 0.3, 0.8);
        dg += wb * (0.03 - 0.14 * sstep(th, th + 0.14, t)); kc += wb * 0.08 * sstep(th + 0.08, th + 0.22, t);
      }
    }
    // Tc, ripple cross-lamination: sinuous crests that lean as they climb
    if (d0 <= 2) {
      const wc = win(s, b.c2, c3, e, d0 === 2);
      if (wc > 0.002) {
        if (b.rsc !== rs) ripplePhase(b, rs);
        const q = hl - b.amx[x] * rp7 * sin(b.rph[x] + b.clim * hl);
        const P = b.Pc * ps, t = tri(q, P), th = cl(1 - ltw / (b.cf * P), 0.3, 0.8);
        dg += wc * (0.02 - 0.2 * sstep(th, th + 0.12, t)); kc += wc * 0.38 * sstep(th, th + 0.12, t);
      }
    }
    // Td, fine parallel lamination
    const wd = win(s, c3, b.c4, e, d0 === 3);
    if (wd > 0.002) {
      const P = b.Pd * ps, t = tri(hl + b.wdx[x], P), th = cl(1 - ltw / (b.cf * P), 0.3, 0.8);
      dg += wd * (0.03 - 0.12 * sstep(th, th + 0.14, t)); kc += wd * 0.1 * sstep(th + 0.08, th + 0.22, t);
    }
    gam = cl((gam + dg) * kg, 0, 1);
    const li = b.hi * 768 + ((gam * 255) | 0) * 3;
    r = lut[li]; g = lut[li + 1]; bl = lut[li + 2];
    if (kc > 0) {
      const pal = st.pal;
      r += (pal[0] - r) * kc; g += (pal[1] - g) * kc; bl += (pal[2] - bl) * kc;
    }
    // chips torn from the bed below, in the coarse base
    if (b.nc > 0 && hl < b.clh) {
      for (let i = 0; i < b.nc; i++) {
        const dx = (x - b.clx[i]) / b.clw[i], dy = (hl - b.cly[i]) / b.clt[i], r2 = dx * dx + dy * dy;
        if (r2 < 1.4) {
          const cv = cl((1 - sqrt(r2)) * 2.4 + 0.5, 0, 1);
          const m3 = below * 3;
          r += (tcr[m3] - r) * cv; g += (tcr[m3 + 1] - g) * cv; bl += (tcr[m3 + 2] - bl) * cv;
        }
      }
    }
  }
  const k = dmul * b.tv;
  cr = r * k; cg = g * k; cb = bl * k;
}

// the bed j at depth d in column x, with its flame tongues
function bedAt(st, j, x, d, rs, ps, kg, tcr) {
  const b = st.beds[j], cf = b.cf, dlx = st.DL[j];
  const hflat = (b.Dn - d) / cf;
  const w = hflat > 0 ? 1 / (1 + hflat * hflat * INV_H0SQ) : 1;
  let hl = hflat + (dlx / cf) * w;
  if (hl < 0) hl = 0;
  const hs = b.Dn + dlx - d, dmul = 1 - 0.16 * cl(d / 100, 0, 1);
  const nb = st.beds.length, below = j + 1 < nb ? j + 1 : j;
  shadeBed(st, b, x, hl, rs, ps, kg, dmul, tcr, below);
  if (b.af > 0 && hs < b.af && below !== j) {
    const xp = x - b.lean * hs, kk = floor(xp / b.sp);
    let fc = 0;
    for (let t = 0; t < 2; t++) {
      const k = kk + t, hh = hash2(k, b.fs), ht = b.af * (0.4 + 0.6 * hh);
      if (hs < ht) {
        const xc = (k + 0.2 + 0.6 * hash2(k, b.fs + 1)) * b.sp;
        const hw = 0.5 * b.sp * (0.4 + 0.22 * hh) * pow(1 - hs / ht, 0.6);
        const cov = cl((hw - abs(xp - xc)) / 0.9 + 0.5, 0, 1);
        if (cov > fc) fc = cov;
      }
    }
    if (fc > 0) {
      const m3 = below * 3;
      cr += (tcr[m3] * dmul - cr) * fc; cg += (tcr[m3 + 1] * dmul - cg) * fc; cb += (tcr[m3 + 2] * dmul - cb) * fc;
    }
  }
}

// exp(-z / k) for z in quarter LEDs, for the few scales the water uses
const NZ = 400, EZ = [4.5, 14, 22, 36].map((k) => Float32Array.from({ length: NZ }, (_, i) => exp(-i / 4 / k)));
let wtop = 10;      // the height of the cloud over the column being drawn

// the water and the suspension cloud at height z above the surface of column x
function waterAt(st, x, z) {
  const pal = st.pal, susp = st.susp, cu = st.cu, cv = st.cv, cc = st.cc, zi = min(NZ - 1, (z * 4) | 0);
  const n = vnoise(x * 0.09 - cu * 0.5, z * 0.13 + cv * 0.6) * 0.6 + vnoise(x * 0.21 - cu, z * 0.3 + cv) * 0.4;
  let dens = susp * (1 - sstep(0, wtop, z)) * (0.1 + 1.5 * n) * (0.6 + 0.4 * EZ[1][zi]);
  dens += (0.1 + 0.5 * susp) * EZ[0][zi] * (0.4 + n);
  // banks of turbid water rolling slowly through, never the same twice
  const bk = vnoise(x * 0.06 - st.t * 0.11 + 7, z * 0.08 + st.t * 0.06 + 3.3) * 0.7 + vnoise(x * 0.11 + st.t * 0.08, z * 0.13 - st.t * 0.05 + 9) * 0.3;
  dens += (0.55 + 0.4 * susp) * sstep(0.3, 0.68, bk) * EZ[3][zi] * (0.6 + 0.4 * n);
  // the head of the current: bright where it has just passed, tailing off behind
  const ah = (st.head - x) * st.hdir;
  if (ah > 0 && st.rush > 0.01) dens += st.rush * 0.9 * sstep(0, 3.5, ah) * exp(-ah / 14) * exp(-z / (7 + 10 * st.rush)) * (0.6 + 0.8 * n);
  dens = cl(dens, 0, 0.62);
  const wf = EZ[2][zi];
  const wr = pal[6] + (pal[9] - pal[6]) * wf, wg = pal[7] + (pal[10] - pal[7]) * wf, wbl = pal[8] + (pal[11] - pal[8]) * wf;
  cr = wr + (cc[0] - wr) * dens; cg = wg + (cc[1] - wg) * dens; cb = wbl + (cc[2] - wbl) * dens;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const ks = st.ks;
  if (abs(ks[0] - st.lh) > 4e-4) buildPalette(st, ks[0]);
  const { R, G, B, S, Ce, DL, beds } = st;
  const nb = beds.length, ev = st.ev, ys = st.y0;
  ltw = 1.9 + 0.9 * ((ks[3] + 1) / 2);
  zk = exp(0.45 * ks[3]);
  rp7 = pow(exp(0.95 * ks[3]), 0.7);
  const rs = exp(0.95 * ks[3]), ps = exp(0.3 * ks[3]), kg = 0.8 + 0.4 * ((ks[2] + 1) / 2);
  // the cloud carries a little of the grain that is settling out of it
  const gci = 2 * 768 + ((cl(st.gnow * 1.1, 0, 1) * 255) | 0) * 3;
  for (let i = 0; i < 3; i++) st.cc[i] = st.pal[3 + i] * 0.64 + st.lut[gci + i] * 0.36;
  st.head = st.hdir > 0 ? -12 + st.hv * st.ht : W + 12 - st.hv * st.ht;

  // surface: the scour hole of the current in flow, and the ripples of the bed in the Tc stage
  for (let x = 0; x < W; x++) S[x] = 0;
  if (ev) {
    const b = ev.b, p = min(ev.p, 1), fill = sstep(0.08, 0.5, p);
    const sTop = b.s0 + ((1 - b.s0) * b.cur) / b.T;
    const wc = b.d0 <= 2 ? win(sTop, b.c2, c3of(b), b.es, b.d0 === 2) : 0;
    const am = rp7 * b.cf, cp = b.clim * b.cur;
    if (wc > 0.01 && b.rsc !== rs) ripplePhase(b, rs);
    for (let x = 0; x < W; x++) {
      let s = b.er[x] * b.ease * (1 - fill);
      if (wc > 0.01) s -= 0.75 * wc * am * b.amx[x] * sin(b.rph[x] + cp);
      S[x] = s;
    }
  }
  // top colour of every bed, for the flame tongues and chips that come from the bed below
  const tcr = st.tcr || (st.tcr = new Float32Array(MAXB * 3));
  for (let j = 0; j < nb; j++) {
    const b = beds[j];
    if (b.kind === 1) { const gi = b.hi * 192 + ((b.gp * 63) | 0) * 3; tcr[j * 3] = st.lutP[gi]; tcr[j * 3 + 1] = st.lutP[gi + 1]; tcr[j * 3 + 2] = st.lutP[gi + 2]; }
    else { const li = b.hi * 768 + ((cl(0.05 * kg, 0, 1) * 255) | 0) * 3; tcr[j * 3] = st.lut[li]; tcr[j * 3 + 1] = st.lut[li + 1]; tcr[j * 3 + 2] = st.lut[li + 2]; }
  }

  // a soft light over the rock, three broad waves drifting at periods that do not divide one another
  const lt = st.t, LA = [0.065, 0.05, 0.035], LX = [0.05, -0.031, 0.07], LY = [0.021, 0.045, -0.017], LW = [0.048, 0.037, 0.029], LP = [0, 1.3, 2.1];
  const lsx = st.lsx || (st.lsx = new Float32Array(3 * W)), lcx = st.lcx || (st.lcx = new Float32Array(3 * W));
  const lsy = st.lsy || (st.lsy = new Float32Array(3 * H)), lcy = st.lcy || (st.lcy = new Float32Array(3 * H));
  for (let i = 0; i < 3; i++) {
    const ph = LW[i] * lt + LP[i];
    for (let x = 0; x < W; x++) { lsx[i * W + x] = sin(LX[i] * x + ph); lcx[i * W + x] = cos(LX[i] * x + ph); }
    for (let y = 0; y < H; y++) { lsy[i * H + y] = sin(LY[i] * y); lcy[i * H + y] = cos(LY[i] * y); }
  }

  for (let x = 0; x < W; x++) {
    let prev = S[x];
    for (let j = 0; j < nb; j++) {
      const b = beds[j];
      const dl = b.live ? b.und[x] + b.er[x] * b.ease : b.dl[x];
      DL[j] = dl;
      let c = b.Dn + dl;
      if (c < prev) c = prev;
      Ce[j] = c; prev = c;
    }
    let j = 0;
    const sx = S[x];
    wtop = st.hc * (0.8 + 0.4 * vnoise(x * 0.07 - st.cu * 0.3, 3.1));
    for (let y = 0; y < H; y++) {
      const d = y + 0.5 - ys, o = y * W + x;
      if (d < sx - 0.5) {
        waterAt(st, x, sx - d);
        R[o] = cr; G[o] = cg; B[o] = cb;
        continue;
      }
      while (j < nb && d >= Ce[j]) j++;
      if (j >= nb) { R[o] = 6; G[o] = 8; B[o] = 16; continue; }
      bedAt(st, j, x, d, rs, ps, kg, tcr);
      let r = cr, g = cg, bl = cb;
      // the edges of the bed, where a contact falls inside this LED
      const topE = j > 0 ? Ce[j - 1] : sx, wa = 0.5 - (d - topE);
      if (wa > 0) {
        let k = j - 1;
        while (k >= 0 && (k > 0 ? Ce[k] - Ce[k - 1] : Ce[0] - sx) < 0.02) k--;
        if (k >= 0) bedAt(st, k, x, d, rs, ps, kg, tcr);
        else waterAt(st, x, 0.3);
        r += (cr - r) * wa; g += (cg - g) * wa; bl += (cb - bl) * wa;
      }
      const wb = 0.5 - (Ce[j] - d);
      if (wb > 0) {
        let k = j + 1;
        while (k < nb - 1 && Ce[k] - Ce[k - 1] < 0.02) k++;
        if (k < nb) {
          bedAt(st, k, x, d, rs, ps, kg, tcr);
          r += (cr - r) * wb; g += (cg - g) * wb; bl += (cb - bl) * wb;
        }
      }
      const lg = 1 + LA[0] * (lsx[x] * lcy[y] + lcx[x] * lsy[y]) + LA[1] * (lsx[W + x] * lcy[H + y] + lcx[W + x] * lsy[H + y]) + LA[2] * (lsx[2 * W + x] * lcy[2 * H + y] + lcx[2 * W + x] * lsy[2 * H + y]);
      R[o] = r * lg; G[o] = g * lg; B[o] = bl * lg;
    }
  }

  // the grains
  const pal = st.pal, lutG = st.lut;
  for (const q of st.gr) {
    const xi = cl(floor(q.x), 0, W - 1), cy = ys + S[xi] - q.z, rr = q.r, ry = rr * 1.5;
    const a0 = 0.7 * sstep(0, 3, q.z) * min(1, 0.45 + st.susp * 1.2);
    const li = 2 * 768 + ((cl(q.g * 1.05, 0, 1) * 255) | 0) * 3;
    const gr0 = lutG[li] * 0.55 + pal[3] * 0.45, gg0 = lutG[li + 1] * 0.55 + pal[4] * 0.45, gb0 = lutG[li + 2] * 0.55 + pal[5] * 0.45;
    const x0 = max(0, floor(q.x - rr - 1)), x1 = min(W - 1, floor(q.x + rr + 1)), y0 = max(0, floor(cy - ry - 1)), y1 = min(H - 1, floor(cy + ry + 1));
    for (let y = y0; y <= y1; y++) {
      if (y + 0.5 - ys > S[xi] - 0.6) break;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - q.x) / rr, dy = (y + 0.5 - cy) / ry, r2 = dx * dx + dy * dy;
        if (r2 >= 1) continue;
        const a = a0 * (1 - r2), o = y * W + x;
        R[o] += (gr0 - R[o]) * a; G[o] += (gg0 - G[o]) * a; B[o] += (gb0 - B[o]) * a;
      }
    }
  }

  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) {
      display.setPixel(x, y, cl(R[o], 0, 255) + 0.5 | 0, cl(G[o], 0, 255) + 0.5 | 0, cl(B[o], 0, 255) + 0.5 | 0);
    }
  }
}
