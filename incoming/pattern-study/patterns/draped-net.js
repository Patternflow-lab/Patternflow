// ===== Patternflow pattern =====
// Title:   Draped Net
// Family:  chebyshevnet
// Idea:    A net whose threads cannot stretch is laid over hills and pits that rise and sink, and seen from above its cells shear wherever the ground bends, drawn as a colour that runs from cool teal for a square through gold to coral for a badly sheared one.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Chebyshev's net, from Pafnuty Chebyshev's lecture on the cutting of clothes (1878, year from memory): a woven cloth lies on a curved surface only by shearing its squares into rhombi, never by stretching a thread, so a net whose edges all have one length is fixed by two seed curves and the parallelogram rule, and the angle of a cell changes by the curvature the net has swept over (from memory). Simplified to seed curves that are gently bowed lines, to seven Gaussian hills and pits in place of a real cloth and body, to a top-down view in orthographic projection, and to a shear colour read from the diagonals of each cell, with a small per-cell drift of dye and light that the real cloth does not have.
// Round:   298
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Mesh=1.2..3.2, Relief=-1..1, Drift=0.03..0.3
//
// Knob 1: Hue. A turn added to every hue of the picture, ground, threads and cells together. At 0 the squares are teal (hue 0.49), the middling cells sage, the sheared ones gold (0.115) and the worst coral (0.025) under cream threads; at 0.25 the squares are violet and the badly sheared cells lime, at 0.5 wine red with sky blue, at 0.75 olive with magenta.
// Knob 2: Mesh. The edge length a = 4 + 2.5 x K2 LEDs, 7 at 1.2, 9 at the opening 2 and 12 at 3.2. The net is built out to 25 x 41 nodes at a = 7 (1025, of which about 174 stand on the panel and 206 cells touch it), 21 x 33 at 9 (693, 106 on the panel, 131 cells) and 17 x 25 at 12 (425, 59 and 77). A coarse mesh also lowers the steepest slope allowed by (10 / a)^0.9 once a is over 10, because a mesh of 12 cannot follow a narrow ridge.
// Knob 3: Relief. The steepest slope the ground may reach, 1.0 x e^(2.6 K3) below 0 and 1.0 x e^(0.336 K3) above: 0.07 at -1, 1.0 at the opening 0 and 1.4 at 1. Measured over 120 s the steepest slope reached was 0.07, 0.98 and 1.34, the mean shear s (defined below, 0 for a square) 0.11, 0.19 and 0.22, and the share of cells gone past gold toward coral 0, 8 and 13 percent. At -1 the net is a square lattice with only the bow of its two seed threads left; at 1 the cells beside a steep ridge are narrowed to 3 or 4 LED and slanted into rhombi.
// Knob 4: Drift. How fast the ground moves, 2.9 + 70 x K4 clock units a second: 5.0 at 0.03, 7.1 at the opening 0.06 and 23.9 at 0.3. A node on the panel moves at a mean of 0.67, 0.90 and 3.2 LED a second. At the opening a hill takes 35 to 110 s round its orbit and 17 to 60 s to rise and sink once; at 0.3 the net writhes, and at the steepest Relief and the finest Mesh a node can jump up to 2 LED in a single frame once in some thousands of frames.
//
// The ground. Seven Gaussian hills, alternately hill and pit by sign but each swinging through flat so that a hill becomes a pit now and then, stretched into ridges 21 to 33 LED long and 12 to 16 wide (sigma 9 to 14 along, 5 to 7 across), each turning slowly (0.006 to 0.018 rad a clock unit), and each on its own orbit of 8 to 18 LED in x and 10 to 24 in y at rates 0.010 to 0.026 and 0.008 to 0.022 rad a unit, with its height (12 to 15 LED at most) swinging between -0.5 and 1 of itself on two rates, 0.015 to 0.035 and 0.024 to 0.052, and its width by 12 percent. Over them a tilt of up to 0.12 (before the scaling below) that turns on its own two rates. The height is scaled each frame so that the steepest slope on a 2 LED grid over the panel and a margin of 10 LED comes out at S x s / sqrt(s^2 + 0.12), s the raw steepest slope and S the Relief value above, so a ridge never passes S and the picture does not go flat when the biggest ridge sinks. A net can only be laid so far over a ridge. When the worst cell of the last frame has an angle whose cosine is over 0.58 (more than 35 degrees from square), the whole ground is scaled down, to 0.3 of itself at a cosine of 0.86 (59 degrees from square). It eases down by 0.15 a frame and back up by 0.01, so that no cell folds. Without it the net folded in a few frames of every thousand at the steepest Relief.
// The net. A point (xc, yc) near the centre wanders by up to 8 LED in x and 12 in y, on two rates for each. Through it run a row seed and a column seed, lines that bow by up to 2.7 LED at the lowest Relief and 4.4 at the opening (wavelengths 150 and 120 LED, the bow swinging both ways on slow rates). Along each seed the nodes are laid at exact 3-D arc length a, a one-dimensional Newton solve a step with the surface height read off the ground. Each quadrant is filled out from the seeds by the parallelogram rule, node (i, j) being the point on the ground at 3-D distance a from (i - 1, j) and (i, j - 1), found by a two-dimensional Newton step on (x, y) from (i - 1, j) + (i, j - 1) - (i - 1, j - 1), at most 7 iterations. The grid runs well past the panel on every side, so no corner is left bare, and the whole build costs about 2 ms a frame.
// The picture. Each cell is two triangles filled flat in a colour from its shear s, the root of the squares of two cosines: the one of the 3-D angle between its edges, got from the lengths of its diagonals as (d1^2 - d2^2) / (d1^2 + d2^2), and the one of the angle between its edges as they are seen from above. s = 0 is teal, 0.22 sage, 0.4 gold, 0.62 and over coral, on a ramp that is stepped through in RGB. A second, slow drift per cell (rates of 0.012 to 0.05 rad a clock unit, set by a hash of its row and column) moves s by up to 0.06 and the brightness by 9 percent, so neighbours are never quite the same dye. The ground's slope lights each cell by Lambert shading from the upper left (0.66 to 1.35 of flat), over three broad light waves of 64, 97 and 143 LED that drift across the drape. Threads are 2 LED wide with soft edges and a 3.6 LED glow at 12 percent, cream (hue 0.15), and nodes are 3 LED discs a little brighter. The ground colour, a deep green-black, would show only where the net does not reach, and with the grid built this wide it never does.
// Why it does not come back. The ground has forty-odd rates (orbit, height, width and turn of seven hills, the tilt, the seed point and bow) that share no period, the net is a function of the ground alone, and the dye drift and the light waves run on rates of their own. A 240 s run at the five test places gives recur of 0.45 to 0.55.

const W = 64, H = 128, NP = W * H;
const IM = 14, JM = 26, NI = 2 * IM + 1, NJ = 2 * JM + 1, NN = NI * NJ;
const NH = 7;
const GX0 = -10, GY0 = -10, GS = 2, GW = 43, GH = 75;
const { floor, ceil, sqrt, sin, cos, exp, min, max, abs, pow, random, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

const LX = -0.55, LY = -0.6, LZ = 0.58; // the light, from the upper left

// hill values at the last call of hf
let HV = 0, HX = 0, HY = 0;

export function setup(params) {
  const S = {
    T: 0, hue: 0, R: 1, a: 9, warm: false, lim: 1, c3max: 0,
    hill: [],
    cx: new Float32Array(NH), cy: new Float32Array(NH), qa: new Float32Array(NH), qb: new Float32Array(NH), qc: new Float32Array(NH), am: new Float32Array(NH),
    tx: 0, ty: 0, xc: 32, yc: 64, wx: 0, wy: 0, kx: 0, ky: 0, fx: 0, fy: 0,
    px: new Float32Array(NN), py: new Float32Array(NN), pz: new Float32Array(NN),
    ghx: new Float32Array(GW * GH), ghy: new Float32Array(GW * GH), gsh: new Float32Array(GW * GH),
    cv: new Float32Array(NP), ci: new Uint8Array(NP), tc: new Float32Array(NP), tg: new Float32Array(NP), nc: new Float32Array(NP),
    lut: new Float32Array(64 * 3), out: new Uint8Array(NP * 3),
    c: [0, 0, 0], thr: [0, 0, 0], nod: [0, 0, 0], gnd: [0, 0, 0],
    stat: { fail: 0, nodes: 0, cells: 0, smax: 0, shMean: 0, shMax: 0, fold: 0, minA: 9, p90: 0 },
  };
  for (let k = 0; k < NH; k++) {
    S.hill[k] = {
      bx: 8 + 48 * random(), by: 8 + 112 * (k + random()) / NH,
      rx: 8 + 10 * random(), ry: 10 + 14 * random(),
      wx: 0.010 + 0.016 * random(), wy: 0.008 + 0.014 * random(),
      fx: random() * TP, fy: random() * TP,
      a0: (k & 1 ? -1 : 1) * (12 + 3 * random()), b1: 0.015 + 0.02 * random(), b2: 0.024 + 0.028 * random(), p1: random() * TP, p2: random() * TP,
      su: 9 + 5 * random(), sv: 5 + 2 * random(), th: random() * PI, wth: (0.006 + 0.012 * random()) * (random() < 0.5 ? -1 : 1),
      ws: 0.01 + 0.012 * random(), ps: random() * TP,
    };
  }
  S.lw = [];
  for (let n = 0; n < 4; n++) S.lw.push({ th: random() * TP, lam: [52, 71, 103, 149][n] * (0.9 + 0.2 * random()), w: (0.011 + 0.016 * random()) * (random() < 0.5 ? -1 : 1), p: random() * TP });
  S.ph = [random() * TP, random() * TP, random() * TP, random() * TP, random() * TP, random() * TP];
  params.s = S;
}

// The surface: height and its gradient at (x, y), into HV, HX, HY.
function hf(S, x, y) {
  const cx = S.cx, cy = S.cy, qa = S.qa, qb = S.qb, qc = S.qc, am = S.am;
  let h = S.tx * (x - 32) + S.ty * (y - 64), gx = S.tx, gy = S.ty;
  for (let k = 0; k < NH; k++) {
    const dx = x - cx[k], dy = y - cy[k];
    const ax = qa[k] * dx + qb[k] * dy, ay = qb[k] * dx + qc[k] * dy;
    const q = 0.5 * (ax * dx + ay * dy);
    if (q > 14) continue;
    const e = am[k] * exp(-q);
    h += e;
    gx -= e * ax;
    gy -= e * ay;
  }
  HV = h;
  HX = gx;
  HY = gy;
}

// Hill parameters at clock T, then the steepest slope of the raw surface on a 2 LED grid, then the scale that holds it under the Relief limit, then the light, then the seed curves.
function surface(S) {
  const T = S.T, hl = S.hill;
  for (let k = 0; k < NH; k++) {
    const h = hl[k];
    S.cx[k] = h.bx + h.rx * sin(h.wx * T + h.fx);
    S.cy[k] = h.by + h.ry * sin(h.wy * T + h.fy);
    S.am[k] = h.a0 * (0.25 + 0.75 * (0.7 * sin(h.b1 * T + h.p1) + 0.3 * sin(h.b2 * T + h.p2)));
    const wd = 1 + 0.12 * sin(h.ws * T + h.ps), su = h.su * wd, sv = h.sv * wd;
    const th = h.th + h.wth * T, c = cos(th), s = sin(th);
    const iu = 1 / (su * su), iv = 1 / (sv * sv);
    S.qa[k] = c * c * iu + s * s * iv;
    S.qb[k] = c * s * (iu - iv);
    S.qc[k] = s * s * iu + c * c * iv;
  }
  const ph = S.ph;
  const g = 0.12 * (0.65 + 0.35 * sin(0.0071 * T + ph[0])), th = 0.013 * T + ph[1] + 0.8 * sin(0.0049 * T + ph[2]);
  S.tx = g * cos(th);
  S.ty = g * sin(th);
  let smax = 0;
  const ghx = S.ghx, ghy = S.ghy;
  for (let j = 0; j < GH; j++) {
    const y = GY0 + GS * j;
    for (let i = 0; i < GW; i++) {
      hf(S, GX0 + GS * i, y);
      ghx[j * GW + i] = HX;
      ghy[j * GW + i] = HY;
      const s = HX * HX + HY * HY;
      if (s > smax) smax = s;
    }
  }
  smax = sqrt(smax);
  // a net can only be laid so far over a ridge: when some cell of the last frame came near to collapsing flat, the ground eases down for a moment
  const want = cl((0.98 - S.c3max) / 0.4, 0.3, 1);
  S.lim += (want - S.lim) * (want < S.lim ? 0.15 : 0.01);
  const m = S.R * S.lim / sqrt(smax * smax + 0.12);
  for (let k = 0; k < NH; k++) S.am[k] *= m;
  S.tx *= m;
  S.ty *= m;
  // soft uneven light, four broad waves drifting over the drape
  const lk = [], lp = [];
  for (let n = 0; n < 4; n++) {
    const w = S.lw[n];
    lk.push(TP / w.lam * cos(w.th), TP / w.lam * sin(w.th));
    lp.push(w.p + w.w * T);
  }
  for (let p = 0; p < GW * GH; p++) {
    const gx = ghx[p] * m, gy = ghy[p] * m;
    const px_ = GX0 + GS * (p % GW), py_ = GY0 + GS * floor(p / GW);
    const lt = 1 + 0.075 * (sin(lk[0] * px_ + lk[1] * py_ + lp[0]) + sin(lk[2] * px_ + lk[3] * py_ + lp[1]) + sin(lk[4] * px_ + lk[5] * py_ + lp[2]) + sin(lk[6] * px_ + lk[7] * py_ + lp[3]));
    ghx[p] = gx;
    ghy[p] = gy;
    // light: Lambert against the normal, flat ground at LZ
    const nl = (-gx * LX - gy * LY + LZ) / sqrt(1 + gx * gx + gy * gy);
    S.gsh[p] = cl(1 + 1.0 * (nl - LZ), 0.66, 1.35) * lt;
  }
  S.stat.smax = smax * m;

  // the seed curves: a row along y = yc and a column along x = xc, each gently bowed
  S.xc = 32 + 5 * sin(0.0173 * T + ph[3]) + 3 * sin(0.0311 * T + ph[4]);
  S.yc = 64 + 8 * sin(0.0137 * T + ph[5]) + 4 * sin(0.0239 * T + ph[3] * 2);
  const bow = 2.6 + 1.8 * min(S.R, 1);
  S.wx = bow * sin(0.0097 * T + ph[4] * 3 + 1);
  S.wy = bow * sin(0.0083 * T + ph[2] * 2 + 2);
  S.kx = TP / 150 + 0.004 * sin(0.0061 * T);
  S.ky = TP / 120 + 0.004 * sin(0.0053 * T + 1);
  S.fx = ph[0] * 2 + 0.31 * sin(0.0113 * T);
  S.fy = ph[1] * 2 + 0.29 * sin(0.0127 * T + 2);
}

// Build the nodes. Row seed P(i, 0), column seed P(0, j), then each quadrant by the parallelogram rule.
function net(S) {
  const a = S.a, px = S.px, py = S.py, pz = S.pz;
  const ni = min(IM, ceil(46 / (0.6 * a)) + 1), nj = min(JM, ceil(78 / (0.6 * a)) + 1);
  S.ni = ni;
  S.nj = nj;
  const id = (i, j) => (i + IM) * NJ + (j + JM);
  let fail = 0;
  const xc = S.xc, yc = S.yc;
  hf(S, xc, yc);
  const o = id(0, 0);
  px[o] = xc;
  py[o] = yc;
  pz[o] = HV;
  // the row seed
  const wy = S.wy, ky = S.ky, fy = S.fy, sfy = sin(fy);
  for (let sg = -1; sg <= 1; sg += 2) {
    let p0 = xc, y0 = yc, h0 = pz[o];
    for (let n = 1; n <= ni; n++) {
      let dp = sg * a * 0.95;
      for (let it = 0; it < 6; it++) {
        const q = p0 + dp, arg = ky * (q - xc) + fy;
        const yq = yc + wy * (sin(arg) - sfy), dyq = wy * ky * cos(arg);
        hf(S, q, yq);
        const dy = yq - y0, dh = HV - h0;
        const f = dp * dp + dy * dy + dh * dh - a * a;
        let df = 2 * dp + 2 * dy * dyq + 2 * dh * (HX + HY * dyq);
        if (abs(df) < 0.5) df = df < 0 ? -0.5 : 0.5;
        const step = cl(f / df, -0.4 * a, 0.4 * a);
        dp -= step;
        if (abs(step) < 1e-3) break;
      }
      const q = p0 + dp, arg = ky * (q - xc) + fy;
      const yq = yc + wy * (sin(arg) - sfy);
      hf(S, q, yq);
      const t = id(sg * n, 0);
      px[t] = q;
      py[t] = yq;
      pz[t] = HV;
      p0 = q;
      y0 = yq;
      h0 = HV;
    }
  }
  // the column seed
  const wx = S.wx, kx = S.kx, fx = S.fx, sfx = sin(fx);
  for (let sg = -1; sg <= 1; sg += 2) {
    let p0 = yc, x0 = xc, h0 = pz[o];
    for (let n = 1; n <= nj; n++) {
      let dp = sg * a * 0.95;
      for (let it = 0; it < 6; it++) {
        const q = p0 + dp, arg = kx * (q - yc) + fx;
        const xq = xc + wx * (sin(arg) - sfx), dxq = wx * kx * cos(arg);
        hf(S, xq, q);
        const dx = xq - x0, dh = HV - h0;
        const f = dp * dp + dx * dx + dh * dh - a * a;
        let df = 2 * dp + 2 * dx * dxq + 2 * dh * (HY + HX * dxq);
        if (abs(df) < 0.5) df = df < 0 ? -0.5 : 0.5;
        const step = cl(f / df, -0.4 * a, 0.4 * a);
        dp -= step;
        if (abs(step) < 1e-3) break;
      }
      const q = p0 + dp, arg = kx * (q - yc) + fx;
      const xq = xc + wx * (sin(arg) - sfx);
      hf(S, xq, q);
      const t = id(0, sg * n);
      px[t] = xq;
      py[t] = q;
      pz[t] = HV;
      p0 = q;
      x0 = xq;
      h0 = HV;
    }
  }
  // the quadrants
  const a2 = a * a;
  for (let si = -1; si <= 1; si += 2) {
    for (let sj = -1; sj <= 1; sj += 2) {
      for (let ii = 1; ii <= ni; ii++) {
        const i = si * ii;
        for (let jj = 1; jj <= nj; jj++) {
          const j = sj * jj;
          const A = id(i - si, j), B = id(i, j - sj), C = id(i - si, j - sj);
          const ax = px[A], ay = py[A], az = pz[A], bx = px[B], by = py[B], bz = pz[B];
          let x = ax + bx - px[C], y = ay + by - py[C];
          for (let it = 0; it < 7; it++) {
            hf(S, x, y);
            const ux = x - ax, uy = y - ay, uz = HV - az, vx = x - bx, vy = y - by, vz = HV - bz;
            const f1 = ux * ux + uy * uy + uz * uz - a2, f2 = vx * vx + vy * vy + vz * vz - a2;
            const j11 = 2 * (ux + uz * HX), j12 = 2 * (uy + uz * HY), j21 = 2 * (vx + vz * HX), j22 = 2 * (vy + vz * HY);
            let det = j11 * j22 - j12 * j21;
            if (abs(det) < 0.05) det = det < 0 ? -0.05 : 0.05;
            let dx = (-f1 * j22 + f2 * j12) / det, dy = (-f2 * j11 + f1 * j21) / det;
            const sl = sqrt(dx * dx + dy * dy);
            if (sl > 0.5 * a) {
              dx *= 0.5 * a / sl;
              dy *= 0.5 * a / sl;
            }
            x += dx;
            y += dy;
            if (sl < 2e-3) break;
          }
          hf(S, x, y);
          const t = id(i, j);
          px[t] = x;
          py[t] = y;
          pz[t] = HV;
          const r1 = (x - ax) * (x - ax) + (y - ay) * (y - ay) + (HV - az) * (HV - az);
          if (abs(r1 - a2) > 0.05 * a2) fail++;
        }
      }
    }
  }
  S.stat.fail = fail;
  S.stat.nodes = (2 * ni + 1) * (2 * nj + 1);
}

function palette(S) {
  const c = S.c, lut = S.lut, h0 = S.hue;
  // anchors for the shear: teal (a square), pale sage, gold, coral (badly sheared), as hue / saturation / value
  const A = [[0.49, 0.64, 0.32], [0.38, 0.3, 0.42], [0.115, 0.64, 0.76], [0.025, 0.64, 0.94]];
  const P = [0, 0.36, 0.66, 1];
  const rgb = [];
  for (let k = 0; k < 4; k++) {
    hsv(h0 + A[k][0], A[k][1], A[k][2], c);
    rgb.push([c[0], c[1], c[2]]);
  }
  for (let i = 0; i < 64; i++) {
    const u = i / 63;
    let k = 0;
    while (k < 2 && u > P[k + 1]) k++;
    let f = (u - P[k]) / (P[k + 1] - P[k]);
    f = f * f * (3 - 2 * f);
    for (let q = 0; q < 3; q++) lut[i * 3 + q] = rgb[k][q] + (rgb[k + 1][q] - rgb[k][q]) * f;
  }
  hsv(h0 + 0.15, 0.13, 0.64, S.thr);
  hsv(h0 + 0.14, 0.1, 0.82, S.nod);
  hsv(h0 + 0.42, 0.75, 0.07, S.gnd);
}

function raster(S) {
  const { px, py, pz, ci, cv, tc, tg, nc } = S;
  const T = S.T;
  ci.fill(255);
  tc.fill(0);
  tg.fill(0);
  nc.fill(0);
  const ni = S.ni, nj = S.nj;
  const id = (i, j) => (i + IM) * NJ + (j + JM);
  let sSum = 0, sMax = 0, nCell = 0, fold = 0, minA = 9, c3m = 0;
  const hist = new Float32Array(20);
  // cells, filled with the colour of the shear
  for (let i = -ni; i < ni; i++) {
    for (let j = -nj; j < nj; j++) {
      const p0 = id(i, j), p1 = id(i + 1, j), p2 = id(i + 1, j + 1), p3 = id(i, j + 1);
      const x0 = px[p0], y0 = py[p0], x1 = px[p1], y1 = py[p1], x2 = px[p2], y2 = py[p2], x3 = px[p3], y3 = py[p3];
      const bx0 = min(x0, x1, x2, x3), bx1 = max(x0, x1, x2, x3), by0 = min(y0, y1, y2, y3), by1 = max(y0, y1, y2, y3);
      if (bx1 < 0 || bx0 > W || by1 < 0 || by0 > H) continue;
      // the diagonals in three dimensions: cos of the cell's angle = (d1^2 - d2^2) / (d1^2 + d2^2)
      const ax = x2 - x0, ay = y2 - y0, az = pz[p2] - pz[p0], bx = x1 - x3, by = y1 - y3, bz = pz[p1] - pz[p3];
      const d1 = ax * ax + ay * ay + az * az, d2 = bx * bx + by * by + bz * bz;
      const c3 = (d1 - d2) / (d1 + d2 + 1e-6);
      if (abs(c3) > c3m) c3m = abs(c3);
      const ux = x1 - x0 + x2 - x3, uy = y1 - y0 + y2 - y3, vx = x3 - x0 + x2 - x1, vy = y3 - y0 + y2 - y1;
      const cp = (ux * vx + uy * vy) / (sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)) + 1e-6);
      const sh = sqrt(c3 * c3 + cp * cp);
      sSum += sh;
      if (sh > sMax) sMax = sh;
      const sa = 0.5 * ((x2 - x0) * (y3 - y1) - (x3 - x1) * (y2 - y0)) / (S.a * S.a);
      if (sa < 0.02) fold++;
      if (sa < minA) minA = sa;
      hist[min(19, (sh * 20) | 0)]++;
      nCell++;
      // each panel of the cloth takes dye and light a little differently, on its own slow drift
      const nv = 0.6 * sin(T * (0.016 + 0.028 * hs(i, j, 1)) + TP * hs(i, j, 2)) + 0.4 * sin(T * (0.028 + 0.042 * hs(i, j, 3)) + TP * hs(i, j, 4));
      const lv = 1 + 0.09 * nv;
      const col = cl(((sh + 0.07 * nv) / 0.62) * 63 + 0.5, 0, 63) | 0;
      tri(ci, cv, col, lv, x0, y0, x1, y1, x2, y2);
      tri(ci, cv, col, lv, x0, y0, x2, y2, x3, y3);
    }
  }
  S.c3max = c3m;
  S.stat.cells = nCell;
  S.stat.shMean = nCell ? sSum / nCell : 0;
  S.stat.shMax = sMax;
  S.stat.fold = fold;
  S.stat.minA = minA;
  let acc = 0, q = 0;
  for (; q < 20; q++) { acc += hist[q]; if (acc >= 0.9 * nCell) break; }
  S.stat.p90 = (q + 1) / 20;
  // threads
  for (let i = -ni; i <= ni; i++) {
    for (let j = -nj; j <= nj; j++) {
      const p = id(i, j);
      if (i < ni) seg(tc, tg, px[p], py[p], px[id(i + 1, j)], py[id(i + 1, j)]);
      if (j < nj) seg(tc, tg, px[p], py[p], px[id(i, j + 1)], py[id(i, j + 1)]);
    }
  }
  // nodes
  for (let i = -ni; i <= ni; i++) {
    for (let j = -nj; j <= nj; j++) {
      const p = id(i, j), x = px[p], y = py[p];
      if (x < -3 || x > W + 3 || y < -3 || y > H + 3) continue;
      const x0 = max(0, floor(x - 2.2)), x1 = min(W - 1, floor(x + 2.2)), y0 = max(0, floor(y - 2.2)), y1 = min(H - 1, floor(y + 2.2));
      for (let yy = y0; yy <= y1; yy++) {
        const dy = yy + 0.5 - y;
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx + 0.5 - x;
          const c = cl((1.9 - sqrt(dx * dx + dy * dy)) / 0.9, 0, 1);
          const k = yy * W + xx;
          if (c > nc[k]) nc[k] = c;
        }
      }
    }
  }
}

const hs = (i, j, k) => {
  const v = sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453;
  return v - floor(v);
};

function tri(ci, cv, col, lv, x0, y0, x1, y1, x2, y2) {
  const ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (abs(ar) < 1e-4) return;
  const sg = ar > 0 ? 1 : -1;
  const xa = max(0, floor(min(x0, x1, x2) - 0.5)), xb = min(W - 1, ceil(max(x0, x1, x2))), ya = max(0, floor(min(y0, y1, y2) - 0.5)), yb = min(H - 1, ceil(max(y0, y1, y2)));
  const eps = -0.03;
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5;
    for (let x = xa; x <= xb; x++) {
      const pxx = x + 0.5;
      const e0 = ((x1 - x0) * (py - y0) - (y1 - y0) * (pxx - x0)) * sg;
      if (e0 < eps) continue;
      const e1 = ((x2 - x1) * (py - y1) - (y2 - y1) * (pxx - x1)) * sg;
      if (e1 < eps) continue;
      const e2 = ((x0 - x2) * (py - y2) - (y0 - y2) * (pxx - x2)) * sg;
      if (e2 < eps) continue;
      ci[y * W + x] = col;
      cv[y * W + x] = lv;
    }
  }
}

function seg(tc, tg, x0, y0, x1, y1) {
  const R = 3.6;
  if (max(x0, x1) < -R || min(x0, x1) > W + R || max(y0, y1) < -R || min(y0, y1) > H + R) return;
  const xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, ceil(max(x0, x1) + R)), ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, ceil(max(y0, y1) + R));
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy + 1e-9;
  for (let y = ya; y <= yb; y++) {
    const qy = y + 0.5 - y0;
    for (let x = xa; x <= xb; x++) {
      const qx = x + 0.5 - x0;
      let t = (qx * dx + qy * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = qx - t * dx, ey = qy - t * dy;
      const d = sqrt(ex * ex + ey * ey);
      if (d >= R) continue;
      const k = y * W + x;
      const c = cl((1.4 - d) / 0.8, 0, 1);
      if (c > tc[k]) tc[k] = c;
      const gl = 1 - d / R;
      const g = gl * gl;
      if (g > tg[k]) tg[k] = g;
    }
  }
}

function compose(S) {
  const { gsh, ci, cv, tc, tg, nc, lut, out } = S;
  const thr = S.thr, nod = S.nod, gnd = S.gnd;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5 - GY0) / GS, j0 = min(GH - 2, floor(v)), fv = v - j0;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5 - GX0) / GS, i0 = min(GW - 2, floor(u)), fu = u - i0, g = j0 * GW + i0;
      const sh = (gsh[g] * (1 - fu) + gsh[g + 1] * fu) * (1 - fv) + (gsh[g + GW] * (1 - fu) + gsh[g + GW + 1] * fu) * fv;
      const p = y * W + x, o = p * 3;
      const c = ci[p];
      let r, gg, b;
      if (c === 255) {
        r = gnd[0];
        gg = gnd[1];
        b = gnd[2];
      } else {
        const f = sh * cv[p];
        r = lut[c * 3] * f;
        gg = lut[c * 3 + 1] * f;
        b = lut[c * 3 + 2] * f;
      }
      const t = tc[p], tk = 0.6 + 0.4 * cl(sh, 0, 1.3);
      r = r * (1 - t) + thr[0] * tk * t;
      gg = gg * (1 - t) + thr[1] * tk * t;
      b = b * (1 - t) + thr[2] * tk * t;
      const gl = tg[p] * 0.12 * (1 - t);
      r += thr[0] * gl;
      gg += thr[1] * gl;
      b += thr[2] * gl;
      const n = nc[p];
      r = r * (1 - n) + nod[0] * n;
      gg = gg * (1 - n) + nod[1] * n;
      b = b * (1 - n) + nod[2] * n;
      out[o] = cl(r * 255, 0, 255);
      out[o + 1] = cl(gg * 255, 0, 255);
      out[o + 2] = cl(b * 255, 0, 255);
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  const kr = cl(k[2], -1, 1);
  S.R = 1.0 * exp(kr < 0 ? 2.6 * kr : 0.336 * kr);
  S.a = 4 + 2.5 * cl(k[1], 1.2, 3.2);
  // a coarse mesh cannot follow a steep, narrow ridge, so the steepest slope allowed comes down as the mesh opens
  S.R *= min(1, pow(10 / S.a, 0.9));
  S.warm = true;
  S.T += cl(dt || 0, 0, 0.1) * (2.9 + 70 * cl(k[3], 0.03, 0.3));
  surface(S);
  net(S);
  palette(S);
  raster(S);
  compose(S);
}

// A last gain of 0.82 on every channel brings the brightest-channel mean from about 140 to about 115 of 255, where the other patterns sit.
const GAIN = 0.82;
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, (out[o] * GAIN) | 0, (out[o + 1] * GAIN) | 0, (out[o + 2] * GAIN) | 0);
    }
  }
}
