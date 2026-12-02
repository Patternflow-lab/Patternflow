// ===== Patternflow pattern =====
// Title:   Salt Diapir
// Family:  saltdiapir
// Idea:    A vertical cross-section of the crust, bold bands of sediment laid down one on another over a pale lilac layer of salt along the bottom, where the heavy overburden squeezes the weak salt sideways so it wells up as pillows and then pierces the strata as diapirs, arching the bands over its crest, upturning them along its flanks and planing them off flat at the surface, while the basins between sink and take thickening wedges of new colour that onlap the walls, and a slow supply of salt that wanders along the section keeps diapirs growing, welding shut and starting again somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: salt tectonics, or halokinesis: the salt domes of the Carpathian oil fields described by Ludwig Mrazec (1900s), the name and the German school of Trusheim (1960), and the modern treatment of salt as a weak viscous layer under a heavier overburden by Hudec and Jackson (2007), where differential loading drives salt out from under the thick places into the thin ones and the mini-basins sink into it; here the stocks are drawn by a simple rise law rather than solved as a flow, from memory
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..6, Mobility=-1..1, Supply=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the bands are rose, rust, ochre, cream, olive, teal and slate, the salt is lilac-white and the sea is blue.
// Knob 2: Pace. 0.5 to 6 model seconds a second, opening at 2. How fast time runs in the section: how fast new bands are laid, how fast the salt rises and how long a diapir takes to reach the surface.
// Knob 3: Mobility. -1 to 1, opening at 0. How fluid the salt is. Low, it is stiff and slow and breaks into many thin stocks about ten LED apart; at 0 the stocks stand about sixteen apart; high, it flows fast and gathers into a few broad domes more than twenty apart.
// Knob 4: Supply. 0 to 1, opening at 0.06. How fast sediment is laid against how fast the salt moves. Low, the basins fill slowly and hold sea in them while most stocks stand up bare through the surface; high, every low place fills at once, the sea is only a thin strip at the top and more of the stocks stay buried under their arches.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const D = 121;          // the datum: the surface cannot stand above this many rows over the bottom
const NB = 96;          // bands kept
const SUB = 4;          // samples a column across when drawing
const NZ = 17;          // colour field samples up a column
const GAIN = 1;         // the palette is already set just under the cap
const CAP = 200;        // and no channel is ever driven above this

// model rates, per model second
const V_SINK = 0.2;     // the overburden's base is eaten at this rate (the section slowly sinks)
const BAND_T = 22;      // model seconds a band lasts, before its random stretch

// ---- palette ring, in RGB, turned round the wheel by Hue ------------------------
const RING = [
  [204, 124, 138],  // dusty rose
  [184, 102, 72],   // rust
  [204, 164, 90],   // ochre
  [200, 184, 138],  // sand cream
  [142, 162, 98],   // sage olive
  [84, 150, 152],   // slate teal
  [48, 90, 122],    // deep teal-blue
];
const NR = RING.length;
const NL = 256;
const lutR = new Float32Array(NL + 1), lutG = new Float32Array(NL + 1), lutB = new Float32Array(NL + 1);
const SALT = [186, 180, 212];
const SALT_B = [150, 168, 208];
const PALE = [172, 164, 150];
let rr = 0, rg = 0, rb = 0, m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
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
function rot(r, g, b) {
  rr = cl(m00 * r + m01 * g + m02 * b, 0, 255);
  rg = cl(m10 * r + m11 * g + m12 * b, 0, 255);
  rb = cl(m20 * r + m21 * g + m22 * b, 0, 255);
}

// sea and sky, by the elevation row, filled in with the palette
const wR = new Float32Array(H), wG = new Float32Array(H), wB = new Float32Array(H);
let saltR = 0, saltG = 0, saltB = 0, saltR2 = 0, saltG2 = 0, saltB2 = 0, paleR = 0, paleG = 0, paleB = 0;
function buildLuts(hue) {
  setHue(hue);
  for (let i = 0; i <= NL; i++) {
    const x = (i / NL) * NR;
    const n = floor(x) % NR, u = x - floor(x);
    const p1 = RING[n], p2 = RING[(n + 1) % NR];
    const v = [p1[0] + (p2[0] - p1[0]) * u, p1[1] + (p2[1] - p1[1]) * u, p1[2] + (p2[2] - p1[2]) * u];
    rot(v[0], v[1], v[2]);
    lutR[i] = rr; lutG[i] = rg; lutB[i] = rb;
  }
  rot(SALT[0], SALT[1], SALT[2]);
  saltR = rr; saltG = rg; saltB = rb;
  rot(SALT_B[0], SALT_B[1], SALT_B[2]);
  saltR2 = rr; saltG2 = rg; saltB2 = rb;
  rot(PALE[0], PALE[1], PALE[2]);
  paleR = rr; paleG = rg; paleB = rb;
  // water: air above the datum, sea below it that darkens with depth
  for (let j = 0; j < H; j++) {
    let r, g, b;
    if (j >= D) {
      const t = cl((j - D) / 7, 0, 1);
      r = 150 + (62 - 150) * t; g = 176 + (90 - 176) * t; b = 182 + (120 - 182) * t;
    } else {
      const dd = D - j;
      const t = exp(-dd / 22);
      r = 30 + (80 - 30) * t; g = 66 + (128 - 66) * t; b = 92 + (150 - 92) * t;
    }
    rot(r, g, b);
    wR[j] = rr; wG[j] = rg; wB[j] = rb;
  }
}

// ---- a cheap hash --------------------------------------------------------------
function hash01(n) {
  let x = (n | 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 6), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
}

// ---- the bands -----------------------------------------------------------------
// each band, by its number: where it sits on the palette ring, how bright, how washed out,
// and how long it lasts
function setBand(st, g) {
  const s = g % NB;
  const u1 = hash01(g * 31 + st.seed), u2 = hash01(g * 17 + 5 + st.seed), u3 = hash01(g * 53 + 11 + st.seed), u4 = hash01(g * 71 + 3 + st.seed);
  st.bpos[s] = (g * 2.8 + 0.8 * (u1 - 0.5) + 7000) % NR;
  st.bbr[s] = (g % 2 ? 1 : 0.8) * (0.94 + 0.1 * u2);
  st.bpale[s] = u3 < 0.16 ? 0.2 + 0.25 * (u3 / 0.16) : 0;
  st.blen[s] = 0.8 + 0.9 * u4 * u4;
}

// ---- the model -----------------------------------------------------------------
// where the supply wants the salt layer to stand, along the section and with time
function supplyW(st, x, tm) {
  const a = sin(TAU * (2 * x / W - tm / 173) + st.pw[0]);
  const b = sin(TAU * (3 * x / W + tm / 127) + st.pw[1]);
  const c = sin(TAU * (5 * x / W - tm / 89) + st.pw[2]);
  return cl(0.5 + 0.3 * a + 0.28 * b + 0.14 * c, 0, 1);
}

const dist = (a, b) => {
  const d = abs(a - b);
  return d < W - d ? d : W - d;
};

const spacing = (mob) => 16 * exp(0.5 * mob);

// the salt top: the layer, drained far from every stock and thick at its foot, plus the stocks
function computeH(st) {
  const { h, lay } = st;
  const dp = st.dp;
  const sp = spacing(st.kn.mob);
  for (let i = 0; i < W; i++) {
    const w = supplyW(st, i + 0.5, st.tm);
    lay[i] = 7 + 20 * w * w;
    let dw = 0, dsum = 0, add = 0;
    for (let k = 0; k < dp.length; k++) {
      const d = dp[k];
      const dd = dist(i + 0.5, d.x);
      add += d.A * exp(-Math.pow(dd / d.wk, d.p));
      const wg = 1 / ((dd + 3) * (dd + 3) * (dd + 3));
      dw += wg;
      dsum += wg * d.F * 0.97 * sstep(d.wk * 1.0, d.wk * 1.0 + 0.24 * sp, dd);
    }
    const dep = dw > 0 ? dsum / dw : 0;
    const v = lay[i] * (1 - dep) + add;
    h[i] = v > D ? D : v;
  }
}

function addDiapir(st, x, A, life) {
  const sp = spacing(st.kn.mob);
  const pierce = Math.random() < st.kn.pierce;
  st.dp.push({
    x, A, F: 0, phase: 0, life,
    amax: pierce ? D + 6 : (50 + 55 * Math.random()) * (1 - 0.25 * st.kn.sed / 4),
    wf: 0.8 + 0.55 * Math.random(),
    w0: 0.14 * sp, p: 2.4, wk: 0.14 * sp * 4,
    ph: TAU * Math.random(), age: 0,
  });
}

function stepDiapirs(st, dt, kn) {
  const dp = st.dp;
  const sp = spacing(kn.mob);
  const vmax = 1.1 * exp(0.45 * kn.mob);
  for (let k = dp.length - 1; k >= 0; k--) {
    const d = dp[k];
    d.age += dt;
    d.w0 = 0.14 * sp * d.wf;
    d.F = sstep(0, 30, d.A);
    d.p = 2.4 + 4 * sstep(10, 70, d.A);
    d.wk = d.w0 * (1 + 3 * exp(-d.A / 25));
    if (d.phase === 0) {
      d.A += min(0.035 * d.A + 0.08, vmax) * dt;
      if (d.A >= d.amax) { d.A = d.amax; d.phase = 1; }
    } else if (d.phase === 1) {
      d.life -= dt;
      if (d.life <= 0) d.phase = 2;
    } else {
      d.A -= (1.3 + 0.5 * kn.mob) * dt;
      if (d.A < 2) { dp.splice(k, 1); continue; }
    }
    d.x += 0.08 * sin(TAU * (st.tm / 131) + d.ph) * dt;
    if (d.x < 0) d.x += W;
    if (d.x >= W) d.x -= W;
  }
  // a stock is born where the supply is thick, away from the others
  st.cool -= dt;
  let live = 0;
  for (const d of dp) if (d.phase < 2) live++;
  const want = cl(floor(W / sp) - 1, 2, 5);
  if (live < want && dp.length < want + 1 && st.cool <= 0) {
    let best = -1, bx = 0;
    for (let n = 0; n < 12; n++) {
      const x = W * Math.random();
      let ok = true;
      for (const d of dp) if (dist(x, d.x) < 0.8 * sp) { ok = false; break; }
      if (!ok) continue;
      const sc = supplyW(st, x, st.tm) * (0.6 + 0.4 * Math.random());
      if (sc > best) { best = sc; bx = x; }
    }
    if (best >= 0) {
      addDiapir(st, bx, 3, 40 + 70 * Math.random());
      st.cool = 8 + 22 * Math.random();
    }
  }
}

function modelStep(st, dt, kn) {
  const { h, ov, thick } = st;
  st.kn = kn;
  stepDiapirs(st, dt, kn);
  computeH(st);
  const top = st.gHi;
  for (let i = 0; i < W; i++) {
    // the surface is planed off at the datum, the youngest bands first
    let surf = h[i] + ov[i];
    if (surf > D) {
      let ex = surf - D;
      for (let g = top; g >= st.gLo && ex > 0; g--) {
        const ix = (g % NB) * W + i;
        const t = thick[ix];
        const take = t < ex ? t : ex;
        thick[ix] = t - take;
        ov[i] -= take;
        ex -= take;
      }
      surf = h[i] + ov[i];
    }
    // the base of the overburden sinks away, a little faster in some places than others
    if (ov[i] > 0) {
      const vs = V_SINK * (1 + 0.6 * (0.55 * sin(TAU * (2 * (i + 0.5) / W) - st.tm / 190 + st.pw[0]) + 0.45 * sin(TAU * (3 * (i + 0.5) / W) + st.tm / 137 + st.pw[1])));
      // it cannot eat the stack faster than sediment can be laid on it
      let c = min(vs, 0.4 * kn.sed) * dt;
      for (let g = st.gLo; g <= top && c > 0; g++) {
        const ix = (g % NB) * W + i;
        const t = thick[ix];
        if (t <= 0) continue;
        const take = t < c ? t : c;
        thick[ix] = t - take;
        ov[i] -= take;
        c -= take;
      }
      surf = h[i] + ov[i];
    }
    // sediment fills what sank, as fast as it can be laid
    if (surf < D) {
      const fill = min(D - surf, kn.sed * dt);
      thick[(top % NB) * W + i] += fill;
      ov[i] += fill;
    }
  }
  st.tm += dt;
  // a band closes when its time is up, or when it has grown too thick in the deepest basin
  let thickest = 0;
  const cur = (top % NB) * W;
  for (let i = 0; i < W; i++) if (thick[cur + i] > thickest) thickest = thick[cur + i];
  if (st.tm >= st.nextBand || (thickest > 9 && st.tm > st.bandFrom + 14)) {
    st.bandFrom = st.tm;
    st.gHi++;
    setBand(st, st.gHi);
    st.nextBand = st.tm + BAND_T * st.blen[st.gHi % NB];
    const slot = (st.gHi % NB) * W;
    if (st.gHi - st.gLo >= NB) {
      // the oldest band is dropped
      const os = (st.gLo % NB) * W;
      for (let i = 0; i < W; i++) ov[i] -= thick[os + i];
      st.gLo++;
    }
    for (let i = 0; i < W; i++) thick[slot + i] = 0;
  }
}

function knobModel(ks) {
  return {
    mob: ks[2],
    sed: 0.65 + 3.15 * Math.pow(ks[3], 0.6),
    pierce: 0.95 - 0.7 * Math.pow(ks[3], 0.7),
  };
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    rt: 0, tm: 0, k, ks: k.slice(), hue: -999,
    seed: floor(Math.random() * 1e6),
    h: new Float64Array(W), ov: new Float64Array(W), thick: new Float64Array(NB * W),
    gLo: 0, gHi: 0, nextBand: 0, bandFrom: 0,
    bpos: new Float32Array(NB), bbr: new Float32Array(NB), bpale: new Float32Array(NB), blen: new Float32Array(NB),
    pw: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
    pc: [],
    dp: [], cool: 0, lay: new Float64Array(W), kn: null,
    E: new Float64Array((NB + 2) * W),
    acc: new Float32Array(W * H * 3), dark: new Float32Array(W * H),
    dl: new Float32Array(W * NZ), br: new Float32Array(W * NZ),
  };
  for (let i = 0; i < 12; i++) st.pc.push(TAU * Math.random());
  // the starting salt: pillows of different ages already in the layer
  st.kn = knobModel(st.ks);
  st.cool = 6;
  const sp0 = spacing(st.kn.mob);
  const n0 = cl(floor(W / sp0) - 1, 2, 4);
  const x0 = W * Math.random();
  const A0 = [2.5, 12, 30, 6, 20];
  for (let n = 0; n < n0; n++) {
    addDiapir(st, (x0 + (n + 0.15 * (Math.random() - 0.5)) * (W / n0)) % W, A0[n % A0.length], 50 + 110 * Math.random());
  }
  for (const d of st.dp) {
    d.F = sstep(0, 30, d.A);
    d.p = 2.4 + 4 * sstep(10, 70, d.A);
    d.wk = 0.14 * sp0 * d.wf * (1 + 3 * exp(-d.A / 25));
  }
  computeH(st);
  // the starting stack: flat bands 3 to 6.5 rows thick, a little thicker or thinner along the section
  for (let g = 0; g < NB; g++) setBand(st, g);
  for (let i = 0; i < W; i++) {
    let left = D - st.h[i];
    let g = 0;
    while (left > 1e-6) {
      const tb = (3 + 3.5 * hash01(g * 13 + st.seed)) * (1 + 0.28 * sin(TAU * (i + 0.5) * (1 + (g % 3)) / W + g * 1.7));
      const t = min(tb, left);
      st.thick[(g % NB) * W + i] = t;
      st.ov[i] += t;
      left -= t;
      g++;
    }
    st.gHi = max(st.gHi, g - 1);
  }
  st.nextBand = BAND_T * 0.5;
  params.st = st;
  // run the section forward so that the first frame already has arched bands
  const kn = knobModel(st.ks);
  for (let n = 0; n < 600; n++) modelStep(st, 0.1, kn);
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
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.rt += d;
  const md = d * st.ks[1];
  const n = max(1, ceil(md / 0.08));
  const kn = knobModel(st.ks);
  for (let s = 0; s < n; s++) modelStep(st, md / n, kn);
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLuts(st.ks[0]);
    st.hue = st.ks[0];
  }
}

// ---- drawing -------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const { h, thick, E, acc, dark, dl, br } = st;
  const rt = st.rt;
  const gLo = st.gLo, gHi = st.gHi;
  const nb = gHi - gLo + 1;
  const pc = st.pc;

  // slow fields over the section: which colour a band is read as, and how bright
  for (let i = 0; i < W; i++) {
    for (let k = 0; k < NZ; k++) {
      const z = k * 8;
      dl[i * NZ + k] =
        0.9 * sin(TAU * (rt / 97 + i / 120 + z / 150) + pc[0]) +
        0.7 * sin(TAU * (rt / 151 - i / 90 + z / 260) + pc[1]);
      br[i * NZ + k] =
        0.9 +
        0.07 * sin(TAU * (rt / 71 + z / 110 - i / 200) + pc[2]) +
        0.05 * sin(TAU * (rt / 113 + i / 64 + z / 400) + pc[3]) +
        0.06 * sin(TAU * (rt / 37 - i / 46 - z / 85) + pc[4]);
    }
  }

  // elevations of every band boundary, column by column
  for (let i = 0; i < W; i++) {
    let z = h[i];
    E[i] = z;
    for (let n = 0; n < nb; n++) {
      z += thick[(((gLo + n) % NB) * W) + i];
      E[(n + 1) * W + i] = z;
    }
  }

  acc.fill(0);
  dark.fill(0);
  const wgt = 1 / SUB;
  for (let x = 0; x < W; x++) {
    for (let s = 0; s < SUB; s++) {
      const pos = x + (s + 0.5) / SUB - 0.5;
      const i0 = floor(pos), w = pos - i0;
      const c0 = (i0 + W) % W, c1 = (i0 + 1 + W) % W;
      let zl = E[c0] * (1 - w) + E[c1] * w;
      if (zl > 0) paintSalt(acc, x, 0, zl, wgt, rt);
      let pt = 0;
      for (let n = 0; n < nb; n++) {
        const za = zl;
        const zh = E[(n + 1) * W + c0] * (1 - w) + E[(n + 1) * W + c1] * w;
        zl = zh;
        const tk = zh - za;
        if (tk <= 0.001) continue;
        const g = gLo + n;
        const sl = g % NB;
        const zm = 0.5 * (za + zh);
        const kf = cl(zm, 0, 127.99) / 8, k0 = floor(kf), ku = kf - k0;
        const dd = dl[x * NZ + k0] * (1 - ku) + dl[x * NZ + k0 + 1] * ku;
        const bb = br[x * NZ + k0] * (1 - ku) + br[x * NZ + k0 + 1] * ku;
        let li = ((st.bpos[sl] + dd) % NR + NR) % NR;
        li = li * (NL / NR);
        const l0 = floor(li), lu = li - l0;
        const f = st.bbr[sl] * bb * wgt;
        let cr = lutR[l0] * (1 - lu) + lutR[l0 + 1] * lu;
        let cg = lutG[l0] * (1 - lu) + lutG[l0 + 1] * lu;
        let cb = lutB[l0] * (1 - lu) + lutB[l0 + 1] * lu;
        const pl = st.bpale[sl];
        if (pl > 0) {
          cr += (paleR - cr) * pl;
          cg += (paleG - cg) * pl;
          cb += (paleB - cb) * pl;
        }
        paintFlat(acc, x, za, zh, cr * f, cg * f, cb * f);
        // a dark line between two bands that are both thick enough to take one
        if (pt >= 3.2 && tk >= 3.2) paintLine(dark, x, za, wgt * 0.34);
        pt = tk;
      }
      // water and air above the surface
      if (zl < H) paintWater(acc, x, zl, H, wgt, rt);
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let k = (1 - cl(dark[y * W + x], 0, 0.6)) * GAIN;
      const top = max(acc[p], acc[p + 1], acc[p + 2]) * k;
      // no channel goes above CAP, and a colour that would is scaled down whole, so its hue stays
      if (top > CAP) k *= CAP / top;
      display.setPixel(x, y, cl(acc[p] * k, 0, CAP) | 0, cl(acc[p + 1] * k, 0, CAP) | 0, cl(acc[p + 2] * k, 0, CAP) | 0);
    }
  }
}

function paintFlat(acc, x, za, zb, r, g, b) {
  let j = floor(za);
  const jmax = min(H - 1, ceil(zb) - 1);
  for (; j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += ov * r;
    acc[p + 1] += ov * g;
    acc[p + 2] += ov * b;
  }
}

function paintLine(dark, x, z, k) {
  const a = z - 0.5, b = z + 0.5;
  for (let j = max(0, floor(a)); j <= min(H - 1, ceil(b) - 1); j++) {
    const ov = min(b, j + 1) - max(a, j);
    if (ov > 0) dark[(H - 1 - j) * W + x] += ov * k;
  }
}

function paintSalt(acc, x, za, zb, wgt, rt) {
  const jmax = min(H - 1, ceil(zb) - 1);
  for (let j = floor(za); j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    // faint stringers that run up the stock, and a slow shimmer
    const s1 = 0.5 + 0.5 * sin(1.9 * x + 1.3 * sin(0.13 * j - 0.9 * rt) + 0.7 * sin(0.05 * j + 0.4 * rt));
    const s2 = 0.5 + 0.5 * sin(0.8 * x - 0.31 * j + 0.5 * rt + 2 * sin(0.11 * x + 0.07 * j - 0.3 * rt));
    const mix = 0.55 * s1 + 0.25 * s2;
    const f = (0.94 + 0.08 * sin(0.7 * rt + 0.2 * j + 0.3 * x)) * ov * wgt;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += (saltR + (saltR2 - saltR) * mix) * f;
    acc[p + 1] += (saltG + (saltG2 - saltG) * mix) * f;
    acc[p + 2] += (saltB + (saltB2 - saltB) * mix) * f;
  }
}

function paintWater(acc, x, za, zb, wgt, rt) {
  const jmax = min(H - 1, ceil(zb) - 1);
  for (let j = floor(za); j <= jmax; j++) {
    const ov = min(zb, j + 1) - max(za, j);
    if (ov <= 0) continue;
    const sh = 1 + 0.05 * sin(0.21 * x + 0.12 * j + 1.1 * rt) + 0.04 * sin(0.13 * x - 0.2 * j - 0.7 * rt);
    const f = ov * wgt * sh;
    const p = ((H - 1 - j) * W + x) * 3;
    acc[p] += wR[j] * f;
    acc[p + 1] += wG[j] * f;
    acc[p + 2] += wB[j] * f;
  }
}
