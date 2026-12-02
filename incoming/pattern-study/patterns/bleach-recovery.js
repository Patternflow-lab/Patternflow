// ===== Patternflow pattern =====
// Title:   Bleach Recovery
// Family:  photobleaching
// Idea:    A confocal micrograph of packed cells glowing with a fluorescent protein that really diffuses, where a scanning laser burns a dark disc or a thin bar into the field with a hot flash and the hole fills from its rim inward as fluorophores wander in, quickly inside a cell and slowly across the dim membranes except through a few gaps, so a spot that straddles two cells heals into each one separately.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: fluorescence recovery after photobleaching, FRAP (Axelrod, Koppel, Schlessinger, Elson and Webb, Biophysical Journal, 1976), with the diffusion recovery of a circular spot worked out by Soumpasis (1983); here the concentration is stepped on the panel's own 64 by 128 grid with an explicit finite-difference diffusion, bleached molecules diffuse out as dark fluorophore that slowly turns fresh again, and the membranes are a lower conductance between neighbouring LEDs, from memory
// Round:   316
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Laser=0.5..4, Diffusion=-1..1, Spot=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. The colour of the fluorophore and of the membranes and nuclei with it, turned round the wheel with its brightness kept. At 0 the cytoplasm is the pale lime green of GFP over a teal-grey structure; it goes on through olive and orange, magenta, blue and cyan.
// Knob 2: Laser. 0.5 to 4, opening at 2. How often the laser is asked to fire: 0.15 pulses a second at 0.5, 0.6 at 2, 1.2 at 4. It waits when too many holes are open (three at the bottom, six at the top, fewer when they are big) or too much of the pool is dark, so at the opening spot and diffusion about 0.17 a second get through at 0.5, 0.4 at 2 and 0.6 at 4.
// Knob 3: Diffusion. -1 to 1, opening at 0. The diffusion coefficient of the protein, 0.8 LED squared a second at -1, 3.2 at 0 and 12.8 at 1. Low, the middle of a 7 LED hole is back to half after seven to nine seconds and it fills as a slow ring from its rim; at 0 that takes four to seven seconds, and high, two to four and a half, so the flash is most of what is seen.
// Knob 4: Spot. -1 to 1, opening at 0.06. The radius of the bleach spot: 3.5 LED at -1, 7.3 at the opening and 14 at 1. Small, the laser pricks single cells; large, it takes two or three cells at a time and the membranes decide which one fills first.

const W = 64, H = 128, N = W * H;
const PW = W + 2, PH = H + 2, NP = PW * PH;     // the field is padded by one LED so the loop never tests an edge
const { floor, ceil, abs, exp, sqrt, sin, cos, pow, min, max, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const NS = 34;           // cells in the tissue
const FIMM = 0.22;       // the share of the protein that is bound and does not move
const M_MEM = 0.05;      // conductance of a membrane LED, against 1 in the cytoplasm
const TAU_H = 14;        // seconds for dark (bleached) protein to turn fresh again
const TAU_S = 160;       // seconds for a cell's pool to be pulled back to its expression level
const TAU_I = 140;       // seconds for the bound fraction of a scar to heal
const D0 = 3.2;           // LED squared a second at the opening
const NL = 256;          // colour table steps
const LSC = NL / 1.6;    // table steps for a concentration of one
const MAXF = 10;         // flashes at once
const BUDGET = 0.10;     // share of the mobile pool that may sit dark before the laser waits

// ---- colours at Hue 0, in RGB, turned round the wheel by Hue --------------------
const STOPS = [
  [0.0, 10, 22, 24],
  [0.12, 20, 40, 38],
  [0.35, 50, 78, 62],
  [0.65, 94, 130, 94],
  [1.0, 132, 172, 124],
  [1.3, 178, 204, 160],
  [1.6, 220, 234, 202],
];
const MEM = [80, 116, 120];     // membrane, dim teal-grey
const NUC = [58, 90, 96];      // nucleus
const HOT = [244, 250, 212];   // the bleach flash
const TINT = [0.62, 0.82, 0.52];

const lutR = new Float32Array(NL + 2), lutG = new Float32Array(NL + 2), lutB = new Float32Array(NL + 2);
let memR = 0, memG = 0, memB = 0, nucR = 0, nucG = 0, nucB = 0, hotR = 0, hotG = 0, hotB = 0, tnR = 0, tnG = 0, tnB = 0;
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
function buildLuts(hue) {
  setHue(hue);
  // a turn round the wheel can lift one channel of the cytoplasm past the cap; pull the whole ground back to it
  rot(STOPS[4][1], STOPS[4][2], STOPS[4][3]);
  let sc = min(1, 196 / max(rr, rg, rb));
  rot(STOPS[5][1], STOPS[5][2], STOPS[5][3]);
  sc = min(sc, 206 / max(rr, rg, rb));
  let n = 0;
  for (let i = 0; i <= NL + 1; i++) {
    const x = i / LSC;
    while (n < STOPS.length - 2 && x > STOPS[n + 1][0]) n++;
    const a = STOPS[n], b = STOPS[n + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    rot(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u);
    lutR[i] = rr * sc; lutG[i] = rg * sc; lutB[i] = rb * sc;
  }
  rot(MEM[0], MEM[1], MEM[2]); memR = rr * sc; memG = rg * sc; memB = rb * sc;
  rot(NUC[0], NUC[1], NUC[2]); nucR = rr * sc; nucG = rg * sc; nucB = rb * sc;
  rot(HOT[0], HOT[1], HOT[2]); hotR = rr; hotG = rg; hotB = rb;
  rot(TINT[0] * 255, TINT[1] * 255, TINT[2] * 255); tnR = rr / 255; tnG = rg / 255; tnB = rb / 255;
}

function hash01(n) {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x = x ^ (x >>> 16);
  return (x >>> 0) / 4294967296;
}

// ---- the tissue, made once --------------------------------------------------------
// Voronoi cells round seeded points: a thin membrane on every cell edge, a round nucleus the protein
// cannot enter, and a few gaps where the membrane lets it through. Every field is padded.
function buildTissue(st) {
  const sx = new Float32Array(NS), sy = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    let best = -1, bx = 0, by = 0;
    for (let k = 0; k < 14; k++) {
      const x = random() * W, y = random() * H;
      let md = 1e9;
      for (let j = 0; j < i; j++) {
        const dx = x - sx[j], dy = y - sy[j];
        const d2 = dx * dx + dy * dy;
        if (d2 < md) md = d2;
      }
      if (md > best) { best = md; bx = x; by = y; }
    }
    sx[i] = bx; sy[i] = by;
  }
  // Lloyd steps even the sizes out and keep the corners honest
  const ax = new Float64Array(NS), ay = new Float64Array(NS), an = new Float64Array(NS);
  for (let it = 0; it < 3; it++) {
    ax.fill(0); ay.fill(0); an.fill(0);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let bi = 0, bd = 1e9;
        for (let j = 0; j < NS; j++) {
          const dx = x + 0.5 - sx[j], dy = y + 0.5 - sy[j];
          const d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; bi = j; }
        }
        ax[bi] += x + 0.5; ay[bi] += y + 0.5; an[bi]++;
      }
    for (let j = 0; j < NS; j++)
      if (an[j] > 0) {
        const f = it < 2 ? 1 : 0.6;     // the last step is partial, so the cells stay irregular
        sx[j] += (ax[j] / an[j] - sx[j]) * f;
        sy[j] += (ay[j] / an[j] - sy[j]) * f;
      }
  }

  const cell = st.cell, edge = st.edge;
  const ri = new Float32Array(NS);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      let bi = 0, bd = 1e9;
      for (let j = 0; j < NS; j++) {
        const dx = qx - sx[j], dy = qy - sy[j];
        const d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; bi = j; }
      }
      let e = 1e9;
      for (let j = 0; j < NS; j++) {
        if (j === bi) continue;
        const dx = qx - sx[j], dy = qy - sy[j];
        const px = sx[j] - sx[bi], py = sy[j] - sy[bi];
        const v = (dx * dx + dy * dy - bd) / (2 * sqrt(px * px + py * py));
        if (v < e) e = v;
      }
      const p = (y + 1) * PW + x + 1;
      cell[p] = bi; edge[p] = e;
      if (e > ri[bi]) ri[bi] = e;
    }

  // nuclei
  const ncx = new Float32Array(NS), ncy = new Float32Array(NS), nr = new Float32Array(NS);
  for (let j = 0; j < NS; j++) {
    const px = cl(floor(sx[j]), 0, W - 1), py = cl(floor(sy[j]), 0, H - 1);
    const ec = edge[(py + 1) * PW + px + 1];
    let r = 0.42 * ri[j] + (random() - 0.5) * 1.2;
    r = cl(min(r, ec - 3.1), 2.5, 4.5);
    nr[j] = r;
    ncx[j] = cl(sx[j] + (random() - 0.5) * 1.6, r + 1.5, W - r - 1.5);
    ncy[j] = cl(sy[j] + (random() - 0.5) * 1.6, r + 1.5, H - r - 1.5);
  }

  // gaps in the membrane, spread out
  const gx = [], gy = [], gr = [];
  for (let k = 0; k < 600 && gx.length < 12; k++) {
    const x = 2 + floor(random() * (W - 4)), y = 2 + floor(random() * (H - 4));
    const p = (y + 1) * PW + x + 1;
    if (edge[p] > 0.4) continue;
    let ok = true;
    for (let g = 0; g < gx.length; g++) if ((gx[g] - x) * (gx[g] - x) + (gy[g] - y) * (gy[g] - y) < 100) ok = false;
    if (!ok) continue;
    gx.push(x + 0.5); gy.push(y + 0.5); gr.push(1.6 + random() * 0.6);
  }

  const sMem = st.sMem, sNuc = st.sNuc, mob = st.mob;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y + 1) * PW + x + 1;
      const j = cell[p];
      const e = edge[p];
      let open = 0;
      for (let g = 0; g < gx.length; g++) {
        const dx = x + 0.5 - gx[g], dy = y + 0.5 - gy[g];
        const o = cl(gr[g] + 0.5 - sqrt(dx * dx + dy * dy), 0, 1);
        if (o > open) open = o;
      }
      const dn = sqrt((x + 0.5 - ncx[j]) * (x + 0.5 - ncx[j]) + (y + 0.5 - ncy[j]) * (y + 0.5 - ncy[j]));
      const nuc = cl((nr[j] + 0.8 - dn) / 1.6, 0, 1);
      sMem[p] = cl((1.95 - e) / 1.4, 0, 1) * (1 - 0.85 * open);
      sNuc[p] = nuc;
      const mm = cl(2.0 - e, 0, 1) * (1 - open);
      mob[p] = nuc >= 0.5 ? 0 : 1 - (1 - M_MEM) * mm;
    }
  // the conductance between neighbouring LEDs: the harmonic mean of the two
  const kr = st.kr, kd = st.kd;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y + 1) * PW + x + 1;
      const a = st.mob[p];
      if (x < W - 1) { const b = st.mob[p + 1]; kr[p] = a + b > 0 ? (2 * a * b) / (a + b) : 0; }
      if (y < H - 1) { const b = st.mob[p + PW]; kd[p] = a + b > 0 ? (2 * a * b) / (a + b) : 0; }
    }

  // expression levels and breathing, per cell
  for (let j = 0; j < NS; j++) {
    st.cellP[j] = 0.8 + 0.36 * random();
    st.brT[j] = 41 + 83 * random();
    st.brPh[j] = TAU * random();
  }
  let pmSum = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y + 1) * PW + x + 1;
      const nx = (x - 31.5) / 32, ny = (y - 63.5) / 64;
      const vig = 1 - 0.09 * nx * nx - 0.07 * ny * ny;
      const P = st.cellP[cell[p]] * vig;
      const inNuc = st.sNuc[p] >= 0.5;
      st.Pm[p] = inNuc ? 0 : P * (1 - FIMM);
      st.Pi[p] = inNuc ? 0 : P * FIMM;
      st.C[p] = st.Pm[p];
      st.I[p] = st.Pi[p];
      pmSum += st.Pm[p];
    }
  st.pmSum = pmSum;
}

// ---- the bleach -----------------------------------------------------------------------
function coverage(f, x, y) {
  // anti-aliased share of the LED at (x, y) that lies inside the shape
  const dx = abs(x - f.cx), dy = abs(y - f.cy);
  let sd;
  if (f.rect) {
    const ex = dx - f.hx, ey = dy - f.hy;
    const ox = ex > 0 ? ex : 0, oy = ey > 0 ? ey : 0;
    sd = sqrt(ox * ox + oy * oy) + (ex > ey ? (ex < 0 ? ex : 0) : ey < 0 ? ey : 0);
  } else sd = sqrt(dx * dx + dy * dy) - f.hx;
  return cl(0.5 - sd, 0, 1);
}

function bleach(st, R) {
  // six tries, the brightest and the longest untouched ground wins
  let bx = 0, by = 0, bs = -1e9;
  for (let k = 0; k < 6; k++) {
    const x = random() * W, y = random() * H;
    let s = 0, n = 0;
    for (let q = 0; q < 5; q++) {
      const ox = q === 1 ? R * 0.6 : q === 2 ? -R * 0.6 : 0, oy = q === 3 ? R * 0.6 : q === 4 ? -R * 0.6 : 0;
      const p = (cl(floor(y + oy), 0, H - 1) + 1) * PW + cl(floor(x + ox), 0, W - 1) + 1;
      if (st.Pm[p] > 0) { s += st.C[p] / st.Pm[p]; n++; }
    }
    const cg = (floor(y / 16) * 4 + floor(x / 16)) | 0;
    const score = (n ? s / n : 0.6) + 0.02 * min(40, st.t - st.lastHit[cg]);
    if (score > bs) { bs = score; bx = x; by = y; }
  }
  const f = st.flashes[st.nf++ % MAXF];
  const rect = random() < 0.22;
  const r = R * (0.78 + 0.44 * random());
  f.rect = rect;
  f.cx = bx; f.cy = by;
  if (rect) {
    const hs = cl(0.28 * R + 0.6, 1.6, 4), hl = cl(R * (1.2 + 0.7 * random()), 4, 18);
    if (random() < 0.5) { f.hx = hl; f.hy = hs; } else { f.hx = hs; f.hy = hl; }
  } else { f.hx = r; f.hy = r; }
  f.age = 0;
  f.on = true;
  st.lastHit[(floor(by / 16) * 4 + floor(bx / 16)) | 0] = st.t;
  st.holeT[st.holeN % 16] = st.t;
  st.holeL[st.holeN % 16] = 2 + (1.6 * r * r) / (4 * st.D);
  st.holeA[st.holeN % 16] = rect ? 4 * f.hx * f.hy : PI * r * r;
  st.holeN++;

  const depth = 0.9 + 0.07 * random();
  const ext = (rect ? max(f.hx, f.hy) : f.hx) + 2;
  const x0 = max(0, floor(bx - ext)), x1 = min(W - 1, ceil(bx + ext));
  const y0 = max(0, floor(by - ext)), y1 = min(H - 1, ceil(by + ext));
  const C = st.C, B = st.B, I = st.I;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const cv = coverage(f, x + 0.5, y + 0.5) * depth;
      if (cv <= 0) continue;
      const p = (y + 1) * PW + x + 1;
      const rem = C[p] * cv;
      C[p] -= rem; B[p] += rem;
      I[p] *= 1 - cv;
    }
}

function laserMayFire(st, R, k2) {
  // a few holes at once, not too much of the panel in them, and only so much of the pool dark
  let open = 0, area = 0;
  for (let i = 0; i < 16; i++)
    if (i < st.holeN && st.t - st.holeT[i] < st.holeL[i]) { open++; area += st.holeA[i]; }
  if (open >= floor(2.5 + k2) || area > 1800) return false;
  let b = 0;
  const B = st.B;
  for (let y = 0; y < H; y++) {
    const base = (y + 1) * PW + 1;
    for (let x = 0; x < W; x++) b += B[base + x];
  }
  const room = BUDGET * (0.8 + 0.5 * cl((R - 3) / 11, 0, 1)) * (0.6 + 0.2 * k2);
  return b / st.pmSum < room;
}

// ---- the model: diffusion on 8192 LEDs --------------------------------------------------
function diffuse(st, D, d) {
  const n = max(1, ceil((D * d) / 0.2));
  const s = (D * d) / n, rh = d / n / TAU_H, rs = d / n / TAU_S;
  const kr = st.kr, kd = st.kd, Pm = st.Pm;
  let C = st.C, B = st.B, Cn = st.Cn, Bn = st.Bn;
  for (let sub = 0; sub < n; sub++) {
    for (let y = 0; y < H; y++) {
      let p = (y + 1) * PW + 1;
      for (let x = 0; x < W; x++, p++) {
        const a = kr[p - 1], b = kr[p], c = kd[p - PW], e = kd[p];
        const ws = a + b + c + e;
        const c0 = C[p], b0 = B[p];
        const fb = b0 * rh;
        Cn[p] = c0 + s * (a * C[p - 1] + b * C[p + 1] + c * C[p - PW] + e * C[p + PW] - ws * c0) + fb + rs * (Pm[p] - c0 - b0);
        Bn[p] = b0 + s * (a * B[p - 1] + b * B[p + 1] + c * B[p - PW] + e * B[p + PW] - ws * b0) - fb;
      }
    }
    let t = C; C = Cn; Cn = t;
    t = B; B = Bn; Bn = t;
  }
  st.C = C; st.B = B; st.Cn = Cn; st.Bn = Bn;
}

function modelStep(st, d, D, k2, R) {
  st.t += d;
  st.D = D;
  diffuse(st, D, d);
  // the bound fraction heals on its own, slowly
  const ki = 1 - exp(-d / TAU_I);
  const I = st.I, Pi = st.Pi;
  for (let y = 0; y < H; y++) {
    const base = (y + 1) * PW + 1;
    for (let x = 0; x < W; x++) I[base + x] += (Pi[base + x] - I[base + x]) * ki;
  }
  for (let i = 0; i < MAXF; i++) {
    const f = st.flashes[i];
    if (f.on) { f.age += d; if (f.age > 0.4) f.on = false; }
  }
  st.nextP -= d;
  if (st.nextP <= 0) {
    if (laserMayFire(st, R, k2)) {
      bleach(st, R);
      st.nextP = (0.45 + 1.1 * random()) / rateOf(k2);
    } else st.nextP = 0.2;
  }
}

function knobsOf(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}
const rateOf = (k) => 0.3 * k;
const diffOf = (k) => D0 * pow(4, k);
const radiusOf = (k) => 7 * pow(2, k);

function initState(params, kv) {
  const k = knobsOf(kv);
  const st = {
    cell: new Uint8Array(NP), edge: new Float32Array(NP),
    sMem: new Float32Array(NP), sNuc: new Float32Array(NP), mob: new Float32Array(NP),
    kr: new Float32Array(NP), kd: new Float32Array(NP),
    C: new Float32Array(NP), B: new Float32Array(NP), Cn: new Float32Array(NP), Bn: new Float32Array(NP),
    I: new Float32Array(NP), Pm: new Float32Array(NP), Pi: new Float32Array(NP),
    cellP: new Float32Array(NS), brT: new Float32Array(NS), brPh: new Float32Array(NS), br: new Float32Array(NS),
    pmSum: 1, t: 0, nextP: 0.6, D: D0,
    flashes: [], nf: 0, lastHit: new Float32Array(32).fill(-30),
    holeT: new Float32Array(16), holeL: new Float32Array(16), holeA: new Float32Array(16), holeN: 0,
    R: new Float32Array(N), G: new Float32Array(N), Bc: new Float32Array(N), L1: new Float32Array(N), L2: new Float32Array(N),
    k, ks: k.slice(), hue: -1,
  };
  for (let i = 0; i < MAXF; i++) st.flashes.push({ on: false, rect: false, cx: 0, cy: 0, hx: 1, hy: 1, age: 0 });
  buildTissue(st);
  params.st = st;
  buildLuts(k[0]);
  st.hue = k[0];
  // run the field up to a working state at these knobs: holes of every age, the dark pool in balance
  const k2 = k[1], R = radiusOf(k[3]), D = diffOf(k[2]);
  st.nextP = 0.3;
  for (let i = 0; i < 300; i++) modelStep(st, 0.1, i < 270 ? min(D, 10) : D, k2, R);
  for (let i = 0; i < 6; i++) modelStep(st, 0.1, D, k2, R);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = knobsOf(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLuts(st.ks[0]);
    st.hue = st.ks[0];
  }
  if (d <= 0) return;
  const D = diffOf(st.ks[2]);
  const de = min(d, 1.2 / D);
  modelStep(st, de, D, st.ks[1], radiusOf(st.ks[3]));
}

// ---- drawing --------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const { C, I, cell, sMem, sNuc, R, G, Bc, L1, L2, br } = st;
  const t = st.t;
  for (let j = 0; j < NS; j++) br[j] = 1 + 0.085 * sin(TAU * t / st.brT[j] + st.brPh[j]);
  const tick = floor(t * 10);

  for (let y = 0; y < H; y++) {
    let p = (y + 1) * PW + 1;
    let o = y * W;
    for (let x = 0; x < W; x++, p++, o++) {
      const j = cell[p];
      let li = (C[p] + I[p]) * br[j] * LSC;
      if (li < 0) li = 0; else if (li > NL) li = NL;
      const i0 = li | 0, fr = li - i0;
      let r = lutR[i0] + (lutR[i0 + 1] - lutR[i0]) * fr;
      let g = lutG[i0] + (lutG[i0 + 1] - lutG[i0]) * fr;
      let b = lutB[i0] + (lutB[i0 + 1] - lutB[i0]) * fr;
      const sm = sMem[p], sn = sNuc[p];
      if (sm > 0 || sn > 0) {
        const sh = 0.9 + 0.2 * min(li / LSC, 1.2);
        const w = sm + sn;
        r = r * (1 - w) + (sm * memR + sn * nucR) * sh;
        g = g * (1 - w) + (sm * memG + sn * nucG) * sh;
        b = b * (1 - w) + (sm * memB + sn * nucB) * sh;
      }
      R[o] = r; G[o] = g; Bc[o] = b;
    }
  }

  // the laser's flash, as the field takes it
  for (let i = 0; i < MAXF; i++) {
    const f = st.flashes[i];
    if (!f.on) continue;
    // full for a tenth of a second, then it falls away
    const u = f.age < 0.1 ? 1 : 1 - (f.age - 0.1) / 0.3;
    if (u <= 0) continue;
    const amt = 0.97 * u * u;
    const ext = (f.rect ? max(f.hx, f.hy) : f.hx) + 2;
    const x0 = max(0, floor(f.cx - ext)), x1 = min(W - 1, ceil(f.cx + ext));
    const y0 = max(0, floor(f.cy - ext)), y1 = min(H - 1, ceil(f.cy + ext));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const cv = coverage(f, x + 0.5, y + 0.5) * amt;
        if (cv <= 0) continue;
        const o = y * W + x;
        R[o] += (hotR - R[o]) * cv; G[o] += (hotG - G[o]) * cv; Bc[o] += (hotB - Bc[o]) * cv;
      }
  }

  // a soft bloom: what is brighter than the ground colour spills a little, tinted by the fluorophore
  for (let o = 0; o < N; o++) {
    const m = R[o] > G[o] ? (R[o] > Bc[o] ? R[o] : Bc[o]) : G[o] > Bc[o] ? G[o] : Bc[o];
    L1[o] = m > 120 ? m - 120 : 0;
  }
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const xm2 = x > 1 ? x - 2 : 0, xm1 = x > 0 ? x - 1 : 0, xp1 = x < W - 1 ? x + 1 : W - 1, xp2 = x < W - 2 ? x + 2 : W - 1;
      L2[row + x] = (L1[row + xm2] + 2 * L1[row + xm1] + 3 * L1[row + x] + 2 * L1[row + xp1] + L1[row + xp2]) * (1 / 9);
    }
  }
  for (let y = 0; y < H; y++) {
    const ym2 = (y > 1 ? y - 2 : 0) * W, ym1 = (y > 0 ? y - 1 : 0) * W, yp1 = (y < H - 1 ? y + 1 : H - 1) * W, yp2 = (y < H - 2 ? y + 2 : H - 1) * W;
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const bl = (L2[ym2 + x] + 2 * L2[ym1 + x] + 3 * L2[row + x] + 2 * L2[yp1 + x] + L2[yp2 + x]) * (1 / 9) * 0.7;
      let r = R[row + x] + bl * tnR, g = G[row + x] + bl * tnG, b = Bc[row + x] + bl * tnB;
      // a little grain, new ten times a second
      const gr = 1 + 0.09 * (hash01(((row + x) * 7 + tick * 4099) | 0) - 0.5);
      r *= gr; g *= gr; b *= gr;
      display.setPixel(x, y, r < 0 ? 0 : r > 255 ? 255 : (r + 0.5) | 0, g < 0 ? 0 : g > 255 ? 255 : (g + 0.5) | 0, b < 0 ? 0 : b > 255 ? 255 : (b + 0.5) | 0);
    }
  }
}
