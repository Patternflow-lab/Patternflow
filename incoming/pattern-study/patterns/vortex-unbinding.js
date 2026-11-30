// ===== Patternflow pattern =====
// Title:   Vortex Unbinding
// Family:  xymodel
// Idea:    The two-dimensional XY model of planar rotors runs live on a 32 by 64 torus while its temperature wanders across the Berezinskii-Kosterlitz-Thouless transition, each rotor's angle drawn as a colour on the full hue wheel, so that below the transition the field is broad calm colour with tight pinwheel pairs that wobble and annihilate, and above it the pairs unbind and the panel breaks into a restless mosaic of free pinwheels, a pale glint on every vortex and a dark hole on every antivortex.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the XY model and its vortex-unbinding transition (Vadim Berezinskii, 1971; John Kosterlitz and David Thouless, 1973; Nobel Prize 2016), Metropolis sampling (Nicholas Metropolis, Arianna Rosenbluth, Marshall Rosenbluth, Augusta Teller and Edward Teller, 1953), all from memory, pattern round 295
// Round:   297
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Heat=0..4, Cell=-1..1, Spin=-1..1
//
// Knob 1: Hue. Adds to the place of every rotor angle on the colour wheel, so the whole wheel turns round together: 1 is one full turn, 0.5 swaps the blues for the warm golds. The wheel runs coral, pale gold, mint, green, teal, cyan, blue, violet, magenta, rose, and the picture is pre-set 0.05 of a turn on from coral, so the opening value 0 does not open on plain red.
// Knob 2: Heat. The mean temperature in units of the coupling J: 0.70 J at 0, 1.10 J at the opening value 2, 1.50 J at 4. On top of that the temperature swings by up to 0.42 J on three beats of 41, 67 and 109 s, travelling waves of up to 0.13 J and four warm spots (up to 1.1 J hotter where they sit, 10 to 14 rotors across) drift over the torus on beats of their own. The transition is at 0.89 J: 20 vortices in the 2048 plaquettes just below it, about 200 at 1.3 J. At 0 the panel spends most of its time below the transition and at 4 almost all of it above.
// Knob 3: Cell. The size of one rotor on the panel, 3.0 LEDs times exp(0.405 k): 2.0 LEDs at -1, where the whole torus of 32 by 64 rotors is in view, 3.0 at the opening value 0 (21 by 43 rotors) and 4.5 at 1 (14 by 28 rotors, every pinwheel large). The sheet is always the same 2048 rotors, so this zooms in on a window that creeps over the torus at 0.08 rotor a second; it never changes the model.
// Knob 4: Spin. How fast the colour wheel turns under the picture: -0.062 turns a second at -1 (16 s a turn backwards), +0.078 at 1 (13 s a turn), +0.012 at the opening value 0.06 (84 s a turn). Every colour moves along the wheel at once while the vortices stay where they are; round each vortex the colours then run round like a pinwheel, in opposite senses for a vortex and an antivortex.
//
// Exact: the model itself, H = -J sum cos(theta_i - theta_j) on a 32 by 64 periodic square lattice with J = 1 and k_B = 1, single-rotor Metropolis moves in a checkerboard order at 26 sweeps a second, and the vortices, which are found from the winding of the angle round each plaquette. Dressing: the path of the temperature (three beats, travelling waves and four warm spots, local temperature on each rotor), the 0.2 s smoothing of the drawn field, the colour wheel and its brightness, a slow colour lens (three travelling waves of up to 0.17 of a turn added to every angle, which moves no vortex), the halo, pale glint and dark hole drawn at the vortices, and the creeping window.

const NX = 32, NY = 64, N = NX * NY, W = 64, H = 128;
const { floor, min, max, abs, exp, pow, sqrt, sin, cos, atan2, random, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const TAU = 2 * PI;

// Temperature: three beats around a mean, a spatial part made of three waves that travel over the torus, and four warm spots that drift across it, each swelling and fading on its own beat.
const TBEAT = [[41, 0.42, 0.7], [67, 0.34, 2.9], [109, 0.24, 5.0]]; // period s, weight, phase
const TSWING = 0.42;
// wave vectors in whole wavelengths per torus, amplitude, period s, phase
const TWAVE = [[1, 1, 0.13, 59, 0.4], [0, 2, 0.1, 83, 3.3], [1, -2, 0.07, 107, 1.9]];
// warm spots: start x, start y (rotors), drift x, y (rotors a second), wobble (rotors), wobble beat s, radius (rotors), peak rise (J), swell beat s, swell phase
const HOT = [
  [6, 40, 0.31, -0.17, 3, 47, 5, 1.05, 53, 1.0], [22, 10, -0.22, 0.36, 4, 71, 6, 0.95, 89, 4.2],
  [14, 52, 0.14, 0.27, 3, 97, 4.5, 1.1, 61, 2.6], [28, 28, -0.18, -0.31, 5, 113, 5.5, 1.0, 79, 5.5],
];
const TMIN = 0.28, TMAX = 2.0;
const meanT = (k2) => 0.7 + 0.2 * cl(k2, 0, 4);

// ---- the colour wheel ----
// One turn of rotor angle goes through these stops: [place on the wheel, r, g, b, lift]. Warm hues get little room and are kept pale and lifted, because a dim orange is brown and a dim yellow is mustard on the LEDs; green and teal are held a little lower because they look brighter than blue at the same level.
const STOPS = [
  [0, 1, 0.28, 0.32, 1.3], [0.045, 1, 0.55, 0.34, 1.6], [0.085, 1, 0.84, 0.42, 1.75], [0.125, 0.97, 1, 0.6, 1.75], [0.17, 0.62, 1, 0.64, 1.45],
  [0.25, 0.22, 0.9, 0.45, 0.9], [0.34, 0.1, 0.76, 0.7, 0.8], [0.43, 0.12, 0.72, 1, 0.85], [0.52, 0.2, 0.44, 1, 1.0], [0.62, 0.42, 0.26, 1, 1.15],
  [0.72, 0.7, 0.26, 1, 1.12], [0.82, 0.95, 0.26, 0.88, 1.05], [0.91, 1, 0.27, 0.6, 1.1], [1, 1, 0.28, 0.32, 1.3],
];
const LUT_N = 720;
function buildLUT() {
  const lut = new Float32Array(LUT_N * 3);
  for (let k = 0; k < LUT_N; k++) {
    const u = k / LUT_N;
    let j = 0;
    while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1], t = (u - a[0]) / (b[0] - a[0]);
    const lift = a[4] + (b[4] - a[4]) * t;
    for (let c = 0; c < 3; c++) lut[k * 3 + c] = (a[c + 1] + (b[c + 1] - a[c + 1]) * t) * lift;
  }
  return lut;
}

// A colour lens over the picture: three waves of hue offset that travel across the panel, [waves across the width, waves down the height, turns of hue, period s, phase]. Adding a smooth offset to every angle moves no vortex, it only tints where the calm fields sit on the wheel.
const LENS = [[0.7, 1.3, 0.17, 53, 0.9], [-1.1, 0.6, 0.12, 71, 3.8], [0.4, -1.9, 0.1, 97, 2.2]];
const MAXV = 700;
export function setup(params) {
  const th = new Float64Array(N), c = new Float32Array(N), s = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    th[i] = random() * TAU;
    c[i] = cos(th[i]);
    s[i] = sin(th[i]);
  }
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, acc: 0,
    th, c, s, dc: new Float32Array(c), ds: new Float32Array(s), ang: new Float32Array(N),
    T: new Float32Array(N), D: new Float32Array(N), hx: new Float32Array(4), hy: new Float32Array(4), hr: new Float32Array(4), ha: new Float32Array(4),
    lut: buildLUT(), rot: 0, pan: [random() * NX, random() * NY],
    vx: new Float32Array(MAXV), vy: new Float32Array(MAXV), vs: new Int8Array(MAXV), nv: 0,
    colX: new Int32Array(W * 2), colW: new Float32Array(W), rowY: new Int32Array(H * 2), rowW: new Float32Array(H),
    gh: new Float32Array(W * H), hm: -1, lsx: new Float32Array(3 * W), lcx: new Float32Array(3 * W), lsy: new Float32Array(3 * H), lcy: new Float32Array(3 * H), gp: new Float32Array(W * H), gm: new Float32Array(W * H),
  };
}
// Phase of each temperature wave at each column and each row.
const S_X = new Float32Array(3 * NX), S_Y = new Float32Array(3 * NY);
for (let w = 0; w < 3; w++) {
  for (let i = 0; i < NX; i++) S_X[w * NX + i] = TAU * TWAVE[w][0] * i / NX;
  for (let j = 0; j < NY; j++) S_Y[w * NY + j] = TAU * TWAVE[w][1] * j / NY;
}

// The temperature of the whole sheet at time t, then the field of it, one value per rotor, and the size of the turn each rotor tries.
function tempField(S, t, k2) {
  let b = 0;
  for (const [per, wt, ph] of TBEAT) b += wt * sin(TAU * t / per + ph);
  const T0 = meanT(k2) + TSWING * b;
  const T = S.T, D = S.D, A = TWAVE;
  const o0 = TAU * t / A[0][3] + A[0][4], o1 = TAU * t / A[1][3] + A[1][4], o2 = TAU * t / A[2][3] + A[2][4];
  const hx = S.hx, hy = S.hy, hr = S.hr, ha = S.ha;
  for (let k = 0; k < HOT.length; k++) {
    const h = HOT[k];
    hx[k] = h[0] + h[2] * t + h[4] * sin(TAU * t / h[5] + h[9]);
    hy[k] = h[1] + h[3] * t + h[4] * cos(TAU * t / h[5] + 2 * h[9]);
    hr[k] = -1 / (2 * h[6] * h[6]);
    ha[k] = h[7] * (0.4 + 0.6 * (0.5 + 0.5 * sin(TAU * t / h[8] + h[9])));
  }
  for (let j = 0; j < NY; j++) {
    const y0 = S_Y[j] + o0, y1 = S_Y[NY + j] + o1, y2 = S_Y[2 * NY + j] + o2;
    for (let i = 0; i < NX; i++) {
      let tt = T0 + A[0][2] * sin(S_X[i] + y0) + A[1][2] * sin(S_X[NX + i] + y1) + A[2][2] * sin(S_X[2 * NX + i] + y2);
      for (let k = 0; k < 4; k++) {
        let dx = i - hx[k], dy = j - hy[k];
        dx -= NX * Math.round(dx / NX);
        dy -= NY * Math.round(dy / NY);
        tt += ha[k] * exp((dx * dx + dy * dy) * hr[k]);
      }
      tt = cl(tt, TMIN, TMAX);
      T[j * NX + i] = tt;
      D[j * NX + i] = min(PI, 1.45 * sqrt(tt));
    }
  }
  return T0;
}

// One Metropolis sweep: the two sublattices of a checkerboard in turn, each rotor tries a turn and keeps it by the Boltzmann odds at its own temperature.
function sweep(S) {
  const th = S.th, c = S.c, s = S.s, T = S.T, D = S.D;
  for (let par = 0; par < 2; par++) {
    for (let j = 0; j < NY; j++) {
      const ju = ((j + NY - 1) % NY) * NX, jd = ((j + 1) % NY) * NX, j0 = j * NX;
      for (let i = (j + par) & 1; i < NX; i += 2) {
        const il = (i + NX - 1) & (NX - 1), ir = (i + 1) & (NX - 1), p = j0 + i;
        const hx = c[j0 + il] + c[j0 + ir] + c[ju + i] + c[jd + i];
        const hy = s[j0 + il] + s[j0 + ir] + s[ju + i] + s[jd + i];
        const t2 = th[p] + (2 * random() - 1) * D[p];
        const c2 = cos(t2), s2 = sin(t2);
        const dE = -(hx * (c2 - c[p]) + hy * (s2 - s[p]));
        const r = random();
        if (dE <= 0 || r < exp(-dE / T[p])) {
          th[p] = t2;
          c[p] = c2;
          s[p] = s2;
        }
      }
    }
  }
}

function warmUp(S, kn) {
  // Quench from a hot sheet to the temperature of the moment, so that the first frame is already a formed picture.
  const T = S.T, D = S.D;
  tempField(S, 0, kn[1]);
  const base = new Float32Array(T);
  for (let n = 0; n < 420; n++) {
    const q = n < 260 ? (1 - n / 260) * (1 - n / 260) : 0;
    for (let i = 0; i < N; i++) {
      const tt = base[i] + (1.9 - base[i]) * q;
      T[i] = tt;
      D[i] = min(PI, 1.45 * sqrt(tt));
    }
    sweep(S);
  }
  tempField(S, 0, kn[1]);
  S.dc.set(S.c);
  S.ds.set(S.s);
}

const wrap = (d) => (d > PI ? d - TAU : d < -PI ? d + TAU : d);
// Vortices of the drawn field: the angle winds by +-2 pi around a plaquette. The zero of the interpolated vector inside it is found by Newton steps.
function findVortices(S) {
  const dc = S.dc, ds = S.ds, ang = S.ang, vx = S.vx, vy = S.vy, vs = S.vs;
  for (let i = 0; i < N; i++) ang[i] = atan2(ds[i], dc[i]);
  let n = 0;
  for (let j = 0; j < NY; j++) {
    const j0 = j * NX, j1 = ((j + 1) % NY) * NX;
    for (let i = 0; i < NX; i++) {
      const i1 = (i + 1) & (NX - 1);
      const a = ang[j0 + i], b = ang[j0 + i1], c = ang[j1 + i1], d = ang[j1 + i];
      const w = wrap(b - a) + wrap(c - b) + wrap(d - c) + wrap(a - d);
      if (abs(w) < PI || n >= MAXV) continue;
      const fA = dc[j0 + i], fB = dc[j0 + i1], fC = dc[j1 + i1], fD = dc[j1 + i];
      const gA = ds[j0 + i], gB = ds[j0 + i1], gC = ds[j1 + i1], gD = ds[j1 + i];
      let tx = 0.5, ty = 0.5;
      for (let it = 0; it < 6; it++) {
        const f = fA * (1 - tx) * (1 - ty) + fB * tx * (1 - ty) + fD * (1 - tx) * ty + fC * tx * ty;
        const g = gA * (1 - tx) * (1 - ty) + gB * tx * (1 - ty) + gD * (1 - tx) * ty + gC * tx * ty;
        const fx = (fB - fA) * (1 - ty) + (fC - fD) * ty, fy = (fD - fA) * (1 - tx) + (fC - fB) * tx;
        const gx = (gB - gA) * (1 - ty) + (gC - gD) * ty, gy = (gD - gA) * (1 - tx) + (gC - gB) * tx;
        const det = fx * gy - fy * gx;
        if (abs(det) < 1e-6) break;
        tx = cl(tx - (f * gy - g * fy) / det, 0, 1);
        ty = cl(ty - (g * fx - f * gx) / det, 0, 1);
      }
      vx[n] = i + tx;
      vy[n] = j + ty;
      vs[n] = w > 0 ? 1 : -1;
      n++;
    }
  }
  S.nv = n;
}

const SWEEPS_PER_S = 26;
const FILTER = 0.2; // seconds of smoothing of the drawn field

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.warm) {
    S.warm = true;
    warmUp(S, kn);
  }
  S.t += d;
  tempField(S, S.t, kn[1]);
  S.acc += d * SWEEPS_PER_S;
  let n = floor(S.acc);
  S.acc -= n;
  while (n-- > 0) sweep(S);
  const a = 1 - exp(-d / FILTER), c = S.c, s = S.s, dc = S.dc, ds = S.ds;
  for (let i = 0; i < N; i++) {
    dc[i] += a * (c[i] - dc[i]);
    ds[i] += a * (s[i] - ds[i]);
  }
  findVortices(S);
  S.rot += d * (0.012 + 0.07 * (cl(kn[3], -1, 1) - 0.06));
  S.pan[0] += d * 0.071;
  S.pan[1] += d * 0.043;
}

const VBASE = 0.38, HB = 1.6, HALO = 0.7, HUB = 0.12, MP = 0.8, MM = 0.85, WHITE = 0.85;

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const kn = S.k, lut = S.lut, dc = S.dc, ds = S.ds, gh = S.gh, gp = S.gp, gm = S.gm;
  const k3 = cl(kn[2], -1, 1);
  const size = 3 * exp(0.405 * k3);
  const hue0 = 0.05 + cl(kn[0], 0, 1) + S.rot;
  const colX = S.colX, colW = S.colW, rowY = S.rowY, rowW = S.rowW;
  const px = S.pan[0], py = S.pan[1];
  for (let x = 0; x < W; x++) {
    const f = px + (x + 0.5 - W / 2) / size - 0.5, i0 = floor(f);
    colW[x] = f - i0;
    colX[2 * x] = ((i0 % NX) + NX) % NX;
    colX[2 * x + 1] = (((i0 + 1) % NX) + NX) % NX;
  }
  for (let y = 0; y < H; y++) {
    const f = py + (y + 0.5 - H / 2) / size - 0.5, j0 = floor(f);
    rowW[y] = f - j0;
    rowY[2 * y] = ((j0 % NY) + NY) % NY;
    rowY[2 * y + 1] = (((j0 + 1) % NY) + NY) % NY;
  }
  // Vortices first: a soft halo round each (lifts the light there), a pale hub on vortices and a dark hub on antivortices.
  gh.fill(0);
  gp.fill(0);
  gm.fill(0);
  const sh = HALO * size, ish = 1 / (2 * sh * sh), Rh = Math.ceil(2.5 * sh), sc = 0.9 + HUB * size, isc = 1 / (2 * sc * sc);
  for (let n = 0; n < S.nv; n++) {
    let dx = S.vx[n] - px, dy = S.vy[n] - py;
    dx -= NX * Math.round(dx / NX);
    dy -= NY * Math.round(dy / NY);
    const cx = (dx + 0.5) * size + W / 2 - 0.5, cy = (dy + 0.5) * size + H / 2 - 0.5, g = S.vs[n] > 0 ? gp : gm;
    for (let y2 = max(0, floor(cy - Rh)); y2 <= min(H - 1, floor(cy + Rh)); y2++) {
      const ey = y2 - cy;
      for (let x2 = max(0, floor(cx - Rh)); x2 <= min(W - 1, floor(cx + Rh)); x2++) {
        const ex = x2 - cx, d2 = ex * ex + ey * ey, i = y2 * W + x2;
        gh[i] += exp(-d2 * ish);
        g[i] += exp(-d2 * isc);
      }
    }
  }
  let hs = 0;
  for (let i = 0; i < W * H; i++) hs += min(1, gh[i]);
  S.hm = S.hm < 0 ? hs / (W * H) : S.hm + (hs / (W * H) - S.hm) * 0.02;
  const lsx = S.lsx, lcx = S.lcx, lsy = S.lsy, lcy = S.lcy;
  for (let k = 0; k < 3; k++) {
    const L = LENS[k], ph = TAU * S.t / L[3] + L[4];
    for (let x = 0; x < W; x++) {
      lsx[k * W + x] = sin(TAU * L[0] * (x + 0.5) / W - ph);
      lcx[k * W + x] = cos(TAU * L[0] * (x + 0.5) / W - ph);
    }
    for (let y = 0; y < H; y++) {
      lsy[k * H + y] = sin(TAU * L[1] * (y + 0.5) / H);
      lcy[k * H + y] = cos(TAU * L[1] * (y + 0.5) / H);
    }
  }
  const expo = VBASE / pow(1 + HB * S.hm, 0.6);
  for (let y = 0; y < H; y++) {
    const ty = rowW[y], ja = rowY[2 * y] * NX, jb = rowY[2 * y + 1] * NX;
    for (let x = 0; x < W; x++) {
      const tx = colW[x], ia = colX[2 * x], ib = colX[2 * x + 1];
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      const vx = dc[ja + ia] * w00 + dc[ja + ib] * w10 + dc[jb + ia] * w01 + dc[jb + ib] * w11;
      const vy = ds[ja + ia] * w00 + ds[ja + ib] * w10 + ds[jb + ia] * w01 + ds[jb + ib] * w11;
      const r = sqrt(vx * vx + vy * vy), p = y * W + x;
      let u = atan2(vy, vx) / TAU + hue0;
      for (let k = 0; k < 3; k++) u += LENS[k][2] * (lsx[k * W + x] * lcy[k * H + y] + lcx[k * W + x] * lsy[k * H + y]);
      u -= floor(u);
      const li = ((u * LUT_N) | 0) * 3;
      const lv = expo * (1 + HB * min(1, gh[p])) * (0.75 + 0.25 * sm(0.1, 0.75, r));
      const a = min(1, gp[p]) * MP, b = 1 - min(1, gm[p]) * MM, wl = a * WHITE;
      let cr = (lut[li] * lv * (1 - a) + wl) * b, cg = (lut[li + 1] * lv * (1 - a) + wl) * b, cb = (lut[li + 2] * lv * (1 - a) + wl) * b;
      // a channel past full scale would shift the hue, so the colour is scaled back as a whole
      const top = max(cr, cg, cb);
      if (top > 1) {
        cr /= top;
        cg /= top;
        cb /= top;
      }
      display.setPixel(x, y, (cr * 255 + 0.5) | 0, (cg * 255 + 0.5) | 0, (cb * 255 + 0.5) | 0);
    }
  }
}
