// ===== Patternflow pattern =====
// Title:   Gap Genes
// Family:  gapgene
// Idea:    A sheet of about 560 round nuclei, head at the top and tail at the bottom, each runs the four gap genes hunchback, Kruppel, knirps and giant against one another while reading a Bicoid gradient from the head and a Caudal gradient from the tail, so overlapping green, azure, violet and amber domains with ragged curved edges stand across the sheet, slide and swap places as the two gradients wander, and now and then a wave of division dims the nuclei from one end to the other.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: gap genes of the Drosophila blastoderm (Christiane Nusslein-Volhard and Eric Wieschaus, 1980, year from memory), the gene circuit model fitted to the embryo, with mutual repression between the gap genes and a shift of the domains toward the head (Johannes Jaeger and colleagues, 2004, year from memory), the Bicoid gradient (Wolfgang Driever and Nusslein-Volhard, 1988, year from memory), original, pattern round 325
// Round:   325
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Gradient=0..4, Noise=-1..1, Diffusion=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns all four gene colours round the wheel together. At 0 hunchback is blue, giant sea green, Kruppel violet and knirps amber.
// Knob 2: Gradient. 0 to 4, opening at 2. How long the Bicoid gradient is.
// Knob 3: Noise. -1 to 1, opening at 0. How noisy each nucleus is.
// Knob 4: Diffusion. -1 to 1, opening at 0.06. How fast a gene spreads between neighbouring nuclei.

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, atan2, PI, min, max, pow } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const NR = 36;              // rows of nuclei down the long axis
const NG = 4;               // hb, Kr, kni, gt
const LAM = 0.55;           // decay rate of every gene product, 1 / s
const TAU_ETA = 2.5;        // correlation time of a nucleus's own noise, s

// regulatory weights, target row by source column, in the order hb, Kr, kni, gt
const WT = [
  [0.75, -7, -4.7, -2.75],
  [-6.25, 1.6, -3.92, -2.28],
  [-6.6, -2.79, 1.6, -3.87],
  [-5.09, -3.46, -2.81, 1.6],
];
// hues in turns: hb blue, Kr violet, kni amber, gt sea green
const HUE0 = [0.62, 0.8, 0.1, 0.46];

const SW = 6;
const SPER = [29.3, 47.1, 71.9, 37.7, 53.3, 19.1];
const SKX = [0.11, -0.07, 0.05, 0.13, -0.04, 0.09];
const SKY = [0.045, 0.07, -0.05, 0.03, 0.09, -0.06];

const DRV = 14;
const DPER = [41, 57, 73, 89, 113, 131, 157, 181, 61, 97, 211, 149, 67, 103];

function knobSet(kv) {
  const k1 = isFinite(kv[0]) ? kv[0] : 0;
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  return {
    hue: cl(k1, 0, 1),
    lb: 0.24 * exp((cl(k2, 0, 4) - 2) * 0.26),
    nz: 0.5 * exp(1.1 * cl(k3, -1, 1)),
    rag: 0.012 + 0.03 * (cl(k3, -1, 1) + 1) * 0.5,
    dif: 0.35 * exp(1.35 * cl(k4, -1, 1)),
  };
}

function initState(kv) {
  const nuc = [];
  for (let r = 0; r < NR; r++) {
    const odd = r & 1;
    const n = odd ? 15 : 16;
    const y = (r + 0.5) * (H / NR);
    for (let c = 0; c < n; c++) {
      const x = (odd ? 4 : 2) + 4 * c;
      nuc.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + (Math.random() - 0.5) * 0.5 });
    }
  }
  const N = nuc.length;
  const st = {
    kn: knobSet(kv), t: 0, N,
    x: new Float32Array(N), y: new Float32Array(N), a: new Float32Array(N), u: new Float32Array(N),
    g: new Float32Array(N * NG), eta: new Float32Array(N * NG), q: new Float32Array(N * NG),
    nbo: new Int32Array(N + 1), nbi: [],
    ph: new Float64Array(DRV), om: new Float64Array(DRV),
    sp: new Float64Array(SW), sw: new Float64Array(SW),
    buf: new Float32Array(W * H * 3),
    mit: { t0: -1e9, dir: 1, next: 12 + Math.random() * 20 },
  };
  for (let i = 0; i < N; i++) {
    st.x[i] = nuc[i].x; st.y[i] = nuc[i].y;
    st.a[i] = nuc[i].y / H; st.u[i] = nuc[i].x / W;
    for (let k = 0; k < NG; k++) { st.g[i * NG + k] = Math.random() * 0.5; st.q[i * NG + k] = gauss() * 0.15; }
  }
  for (let i = 0; i < N; i++) {
    st.nbo[i] = st.nbi.length;
    for (let j = 0; j < N; j++) {
      if (j === i) continue;
      const dx = st.x[i] - st.x[j], dy = st.y[i] - st.y[j];
      if (dx * dx + dy * dy < 4.7 * 4.7) st.nbi.push(j);
    }
  }
  st.nbo[N] = st.nbi.length;
  st.nbi = Int32Array.from(st.nbi);
  for (let k = 0; k < DRV; k++) { st.ph[k] = TAU * Math.random(); st.om[k] = TAU / (DPER[k] * (0.94 + 0.12 * Math.random())); }
  for (let k = 0; k < SW; k++) { st.sp[k] = TAU * Math.random(); st.sw[k] = TAU / (SPER[k] * (0.94 + 0.12 * Math.random())); }
  return st;
}

const phi = (u) => 0.5 * (u / sqrt(1 + u * u) + 1);

// one step of the network
function step(st, h) {
  const kn = st.kn;
  const N = st.N, g = st.g, eta = st.eta, q = st.q, nbo = st.nbo, nbi = st.nbi;
  const s = (k) => sin(st.ph[k]);
  // maternal inputs for this moment
  const Lb = kn.lb * exp(0.3 * s(0));
  const Ab = 1.0 + 0.25 * s(1);
  const sb = 0.03 + 0.05 * s(2);
  const Ac = 1.0 + 0.3 * s(3);
  const Lc = 0.34 * exp(0.25 * s(4));
  const sc = 1.0 + 0.04 * s(5);
  const dec = exp(-h / TAU_ETA), amp = kn.nz * sqrt(1 - dec * dec);
  const mit = st.mit;
  const nu = new Float32Array(N * NG);
  for (let i = 0; i < N; i++) {
    const a = st.a[i], u = st.u[i];
    // the sheet is bent by slow lateral waves, so a boundary arcs and tilts and no two run parallel
    const wob = (0.05 + 0.03 * s(6)) * sin(TAU * 0.85 * u + st.ph[7] + 5.0 * a) + (0.03 + 0.02 * s(8)) * sin(TAU * 1.9 * u - 7.0 * a + st.ph[10])
      + kn.rag * 2.2 * (sin(st.sp[0] + 31 * u + 11 * a) + sin(st.sp[1] - 17 * u + 23 * a) + sin(st.sp[2] + 43 * u - 7 * a)) / 3;
    const ae = a + wob;
    const bcd = Ab * exp(-max(0, ae - sb) / Lb);
    const cad = Ac * exp(-max(0, sc - ae) / Lc);
    const tp = exp(-(1 - ae) / 0.06);
    const hc = pow(cad / 0.62, 4), hh = hc / (1 + hc);
    const tm = mit.t0 + (mit.dir > 0 ? a : 1 - a) / 0.3 + 0.25 * sin(7 * u + 2 * mit.t0);
    const mb = sm(0, 0.15, st.t - tm) * (1 - sm(1.1, 1.4, st.t - tm));
    for (let k = 0; k < NG; k++) {
      let x = 0;
      for (let j = 0; j < NG; j++) x += WT[k][j] * g[i * NG + j];
      if (k === 0) x += 5.99 * bcd + 30.19 * tp - 2.83;
      else if (k === 1) x += 0.9 * bcd + 0.74 * cad + 0.08;
      else if (k === 2) x += 0.5 * bcd + 4.14 * cad - 0.78;
      else x += 3.89 * bcd + 5.25 * hh - 0.76;
      eta[i * NG + k] = eta[i * NG + k] * dec + amp * gauss();
      x += 0.4 * sin(st.ph[9 + k] + TAU * 0.6 * u + (2.5 + k) * a) + eta[i * NG + k] + q[i * NG + k];
      nu[i * NG + k] = phi(x) * (1 - mb);
    }
  }
  const D = kn.dif;
  const ng = new Float32Array(N * NG);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < NG; k++) {
      const gi = g[i * NG + k];
      let lap = 0;
      for (let p = nbo[i]; p < nbo[i + 1]; p++) lap += g[nbi[p] * NG + k] - gi;
      ng[i * NG + k] = gi + h * (LAM * (nu[i * NG + k] - gi) + D * lap);
    }
  }
  for (let i = 0; i < N * NG; i++) g[i] = ng[i];
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (!st.warm) {
    st.warm = 1;
    for (let i = 0; i < 700; i++) step(st, 0.1);
  }
  st.t += d;
  const rw = sqrt(d);
  for (let k = 0; k < DRV; k++) st.ph[k] += st.om[k] * d + 0.05 * rw * gauss();
  for (let k = 0; k < SW; k++) st.sp[k] += st.sw[k] * d + 0.05 * rw * gauss();
  if (st.t >= st.mit.next) {
    st.mit.t0 = st.t; st.mit.dir = Math.random() < 0.5 ? 1 : -1;
    st.mit.next = st.t + 30 + 50 * Math.random();
  }
  if (d > 0) step(st, d);
}

// ---- drawing -------------------------------------------------------------------------------
function hsv(h, s, v, out) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: out[0] = v; out[1] = t; out[2] = p; break;
    case 1: out[0] = q; out[1] = v; out[2] = p; break;
    case 2: out[0] = p; out[1] = v; out[2] = t; break;
    case 3: out[0] = p; out[1] = q; out[2] = v; break;
    case 4: out[0] = t; out[1] = p; out[2] = v; break;
    default: out[0] = v; out[1] = p; out[2] = q; break;
  }
}

const rgb = [0, 0, 0];

function paint(st) {
  const b = st.buf, N = st.N, g = st.g, kn = st.kn;
  b.fill(0);
  const mit = st.mit;
  for (let i = 0; i < N; i++) {
    const x = st.x[i], y = st.y[i], a = st.a[i], u = st.u[i];
    // the shading that belongs to no model: soft light and tint drifting over the whole sheet
    let lt = 0, tn = 0;
    for (let k = 0; k < SW; k++) {
      const w = sin(st.sp[k] + SKX[k] * x * 6 + SKY[k] * y * 6);
      if (k < 3) lt += w; else tn += w;
    }
    lt /= 3; tn /= 3;
    let cr = 0, cg = 0, cb = 0, cover = 1;
    for (let k = 0; k < NG; k++) {
      const gk = cl(g[i * NG + k], 0, 1);
      const w = pow(gk, 1.3);
      hsv(HUE0[k] + kn.hue + 0.04 * tn, 0.9, 1, rgb);
      cr += w * rgb[0]; cg += w * rgb[1]; cb += w * rgb[2];
      cover *= 1 - 0.92 * gk;
    }
    cover = 1 - cover;
    hsv(0.6 + kn.hue + 0.06 * tn, 0.7, 1, rgb);
    cr += 0.1 * rgb[0]; cg += 0.1 * rgb[1]; cb += 0.1 * rgb[2];
    const mx0 = max(cr, cg, cb);
    cr /= mx0; cg /= mx0; cb /= mx0;
    const tm = mit.t0 + (mit.dir > 0 ? a : 1 - a) / 0.3 + 0.25 * sin(7 * u + 2 * mit.t0);
    const mb = sm(0, 0.15, st.t - tm) * (1 - sm(1.1, 1.4, st.t - tm));
    let val = (0.4 + 0.6 * cover) * (1 + 0.14 * lt) * (1 - 0.5 * mb);
    const Y = 0.299 * cr + 0.587 * cg + 0.114 * cb;
    val *= min(1, 0.7 / Y) * 255;
    cr *= val; cg *= val; cb *= val;
    const x0 = max(0, floor(x - 4)), x1 = min(W - 1, floor(x + 4));
    const y0 = max(0, floor(y - 4)), y1 = min(H - 1, floor(y + 4));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y;
        const d2 = dx * dx + dy * dy;
        const d = sqrt(d2);
        const core = cl(1.62 - d + 0.5, 0, 1) * (0.74 + 0.26 * cl(1 - d / 1.7, 0, 1));
        const halo = 0.07 * exp(-d2 / 4.5);
        const w = core + halo;
        const o = (py * W + px) * 3;
        b[o] += cr * w; b[o + 1] += cg * w; b[o + 2] += cb * w;
      }
    }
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
