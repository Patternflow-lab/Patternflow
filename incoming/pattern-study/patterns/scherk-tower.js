// ===== Patternflow pattern =====
// Title:   Scherk Tower
// Family:  minimalsurface
// Idea:    Scherk's saddle tower stands the whole height of the panel as a ray-cast sheet of lit metal, bronze on one face and blue on the other, turning on its axis while the angle between its wings breathes and the saddles on the axis slide apart and together.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Scherk's singly periodic minimal surface, the saddle tower (Heinrich Scherk, 1834 and 1835, from memory), in the form that carries the angle between its wings (after Hermann Karcher's saddle towers, 1988, from memory), ray cast one pixel at a time on its implicit equation, pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wings=0.5..3.5, Eye=-1..1, Reach=-1..1
//
// Knob 1: Hue. Turns both faces round the wheel together, about the grey axis. At 0 the sheet is bronze on the narrow side and blue on the wide side; at 0.25 it is magenta and green, at 0.5 teal and gold.
// Knob 2: Wings. 0.5 to 3.5, opening at 2. The angle between the two wings that close the bronze side, 2a: 36 degrees at 0.5, 88 at the opening, 140 at 3.5. The blue side opens by 180 degrees minus that. Past 2 the bronze side is the wide one.
// Knob 3: Eye. -1 to 1, opening at 0. How high the eye stands above the level of the tower's middle: 7 degrees below at -1, 25 degrees above at 0, 57 above at 1. Looking down, the saddles in the distance crowd together and the tower dives away.
// Knob 4: Reach. -1 to 1, opening at 0.06. The radius at which the four wings are cut off: 1.4 units at -1, 2.2 at the opening, 3.0 at 1, and it breathes by up to 0.5 either way. At 1.4 only the saddle knot is left and the pieces between the saddles come apart.
//
// The model. The surface is Scherk's singly periodic minimal surface, the saddle tower, as the level set F = cos^2 a cosh(x / cos a) - sin^2 a cosh(y / sin a) - cos z = 0. It is exactly minimal: the mean curvature, worked out from F, is zero to rounding at random points of it for every a I tried between 0.3 and 1.2. It repeats every 2 pi along z. Four wings run out to infinity along the planes x / cos a = +-y / sin a, an angle of 2a between the two that close the x axis, and the two saddle points on the axis in each period sit at z = +-2a, where the Gaussian curvature is -1 / sin^2(2a). At a = pi/4 it is sin z = sinh u sinh v, the classic form, with u and v the axes turned 45 degrees and z moved by a quarter period. F is positive in the two wedges that hold the x axis and negative in the two that hold the y axis, and the sheet is the wall between them.
// One ray a pixel. The eye is 10 units from the axis (7 to 13 as it drifts) and looks at the axis at a height z0, 9 to 14 LEDs to a unit at the axis (about two periods of the tower fill the 128 rows). Each ray is clipped to a cylinder round the axis, split into 40 equal steps, and walked from the eye until F changes sign. A sheet has no inside, so the first change is the hit: one linear interpolation inside the step gives the point, the gradient of F there gives the normal. cosh x, cosh y and cos z along a ray are not called each step: each is carried as a running product (e^x, e^-x, and the cos, sin pair of z turn by the same angle every step), so a step costs about a dozen multiplies. exp, sin and cos are called only to start a ray and to shade a hit. The side the ray meets is the sign of F where it came from: bronze if positive, blue if negative, so the two faces are never mixed up whichever way the tower is turned. A pixel whose neighbour is another face, another depth or the background gets four more rays, and the five are averaged.
// Shading is a wrapped Lambert key light that swings about, a low fill from the other side, a Blinn-Phong glint (exponent 32 and a broad 8), a rim where the sheet turns edge-on, and a depth cue that dims what is far from the eye. The colour comes from one ramp a face, bronze from wine through red-orange and amber to pale gold, blue from indigo through azure and cyan to white, 256 steps each.
// Not in the model: the cut. The real wings never end; here a cylinder of radius R round the axis ends them, and its silhouette is the outline of the tower. The perspective, the roll of up to 11 degrees, the look-at point wandering 0.7 to 0.9 of a unit off the axis and the zoom breathing by 12 percent. The two ramps and the value that goes with them. The light, its swing and its fill. The glints at the saddles, which are a term in sqrt(-K) added to the brightness: the Gaussian curvature is real, lighting by it is not. A 24 percent band of cos(2z) on the brightness, one ring of light every half period, and a dimming of the wings with their distance from the axis. The glow, the lit sheet blurred over 11 LEDs and added where there is none, windows included. The sky, aubergine above and navy below with three soft pools drifting through it. The exposure that holds the mean of the brightest channel near 0.43 whatever the reach. The motion: a spin of 0.2 radians a second that swells and slackens by 0.09 and 0.06 at two unrelated rates (never reversing), a climb of 0.045 units a second under three sines that move the tower 6.8 units up and down, the wing angle breathing by up to 0.34 radians, the eye by 0.26, the reach by 0.5, the eye's distance by 3 units, and the hue by 0.08 of a turn, every rate unrelated to every other so no frame comes back.

const W = 64, H = 128;
const QS = W / 64;                 // 1 on the panel; the design was also looked at on rasters 2x and 4x as large
const { exp, sin, cos, sqrt, abs, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mx = (a, b, t) => a + (b - a) * t;

const NSTEP = 40;              // ray steps across the widest chord of the cut
const LUTN = 256;
// shading ramps: intensity 0..1 to colour, one per face of the sheet. Each stop is [intensity, r, g, b] as a hue; the colour is
// scaled so its brightest channel is 0.40 + 0.60 I^0.8
const RAMP_A = [[0, 0.40, 0.05, 0.18], [0.18, 0.80, 0.12, 0.15], [0.38, 1.0, 0.30, 0.10], [0.58, 1.0, 0.56, 0.12], [0.76, 1.0, 0.78, 0.28], [0.9, 1.0, 0.92, 0.58], [1, 1.0, 0.99, 0.88]];
const RAMP_B = [[0, 0.02, 0.06, 0.34], [0.18, 0.04, 0.18, 0.58], [0.38, 0.05, 0.40, 0.80], [0.58, 0.07, 0.68, 0.92], [0.76, 0.32, 0.88, 0.96], [0.9, 0.68, 0.98, 1.0], [1, 0.95, 1.0, 1.0]];

function lut(ramp) {
  const out = new Float32Array(LUTN * 3);
  for (let i = 0; i < LUTN; i++) {
    const w = i / (LUTN - 1);
    let j = 1;
    while (j < ramp.length - 1 && w > ramp[j][0]) j++;
    const a = ramp[j - 1], b = ramp[j], f = cl((w - a[0]) / (b[0] - a[0]), 0, 1);
    const r = mx(a[1], b[1], f), g = mx(a[2], b[2], f), bl = mx(a[3], b[3], f), m = max(r, g, bl);
    const v = (0.40 + 0.60 * Math.pow(w, 0.8)) / m;
    out[i * 3] = r * v; out[i * 3 + 1] = g * v; out[i * 3 + 2] = bl * v;
  }
  return out;
}

export function setup(params) {
  const blobs = [];
  for (let q = 0; q < 3; q++) {
    blobs.push({ wx: 0.05 + 0.07 * Math.random(), wy: 0.04 + 0.06 * Math.random(), px: TAU * Math.random(), py: TAU * Math.random(), ax: 12 + 8 * Math.random(), ay: 26 + 14 * Math.random(), sx: 12 + 6 * Math.random(), sy: 26 + 12 * Math.random() });
  }
  params.s = {
    t: 0, first: true, k: null, hue: 0, th: 0.78, eye: 0.5, reach: 0.5,
    lutA: lut(RAMP_A), lutB: lut(RAMP_B), blobs,
    bx: new Float32Array(W * 3), by: new Float32Array(H * 3),
    col: new Float32Array(W * H * 3), dep: new Float32Array(W * H), side: new Uint8Array(W * H), bgc: new Float32Array(W * H * 3), hb: new Float32Array(W * H * 3), ht: new Float32Array(W * H * 3), gain: 1, gfirst: true,
    ph: [TAU * Math.random(), TAU * Math.random(), TAU * Math.random(), TAU * Math.random(), TAU * Math.random(), TAU * Math.random()],
  };
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const a = jump ? 1 : 1 - exp(-d / 0.35);
  // Wings 0.5..3.5 -> half angle a from 0.31 to 1.22 rad about the square tower at a = pi/4
  const th = mx(0.314, 1.222, (cl(K[1], 0.5, 3.5) - 0.5) / 3);
  S.th += (th - S.th) * a;
  S.eye += (cl(K[2], -1, 1) - S.eye) * a;
  S.reach += (cl(K[3], -1, 1) - S.reach) * a;
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) { S.first = false; S.t = 3; applyKnobs(S, true, 0); } else applyKnobs(S, false, d);
  S.t += d;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, ph = S.ph;

  // ---- the motion: every rate unrelated to every other
  // spin: angular speed 0.2 + 0.09 sin + 0.06 sin, its integral in closed form
  const phi = 0.2 * t - (0.09 / 0.173) * cos(0.173 * t + ph[0]) - (0.06 / 0.0877) * cos(0.0877 * t + ph[1]);
  const z0 = 0.045 * t + 3.2 * sin(0.0611 * t + ph[2]) + 2.4 * sin(0.0413 * t + ph[3]) + 1.2 * sin(0.0937 * t + ph[4]);
  const th = cl(S.th + 0.22 * sin(0.0951 * t + ph[5]) + 0.12 * sin(0.0617 * t + ph[0] * 2), 0.22, 1.35);
  const eye = mx(-0.12, 1.0, (S.eye + 1) / 2) + 0.16 * sin(0.0523 * t + ph[1] * 2) + 0.10 * sin(0.0337 * t + ph[2] * 2);
  const R = max(1.2, mx(1.4, 3.0, (S.reach + 1) / 2) + 0.3 * sin(0.0419 * t + ph[3] * 2) + 0.2 * sin(0.0271 * t + ph[4] * 2));
  const ZS = 40;                                      // half height of the cut, units
  const SC = QS * 10.5 * (1 + 0.25 * sin(max(0, eye))) * (1 + 0.12 * sin(0.0293 * t + ph[5] * 2));  // LEDs per unit at the axis
  const DD = 10 + 3 * sin(0.0367 * t + ph[4] * 3);      // eye distance from the axis
  const roll = 0.13 * sin(0.0617 * t + ph[0] * 3) + 0.07 * sin(0.0383 * t + ph[1] * 3);
  const pnx = 0.7 * sin(0.0571 * t + ph[2] * 3), pny = 0.9 * sin(0.0331 * t + ph[3] * 3);   // the eye's look-at point wanders off the axis
  const cr = cos(roll), sr_ = sin(roll);

  const c = cos(th), s = sin(th), ac = 0.5 * c * c, as_ = 0.5 * s * s, ic = 1 / c, is = 1 / s;
  const ce = cos(eye), se = sin(eye), cp = cos(phi), sp = sin(phi);
  // camera basis in the tower frame: right r, up u, forward f
  const rx = cp, ry = sp, ux = -sp * se, uy = cp * se, uz = ce, fx = -sp * ce, fy = cp * ce, fz = -se;
  const Cx = -fx * DD, Cy = -fy * DD, Cz = -fz * DD;          // eye, z measured from the target
  const iR2 = 1 / (R * R), iZ2 = 1 / (ZS * ZS);

  // light, in camera space: x right, y up, z toward the eye; then in the tower frame
  const laz = -0.55 + 0.9 * sin(0.0837 * t + ph[2]) + 0.45 * sin(0.0511 * t + ph[4]);
  const lel = 0.7 + 0.25 * sin(0.0613 * t + ph[0]) + 0.1 * sin(0.0397 * t + ph[3]);
  const k1x = sin(laz) * cos(lel), k1y = sin(lel), k1z = cos(laz) * cos(lel);
  const Lx = k1x * rx + k1y * ux - k1z * fx, Ly = k1x * ry + k1y * uy - k1z * fy, Lz = k1y * uz - k1z * fz;
  const k2x = -k1x * 0.8, k2y = -0.45, k2z = 0.4, k2n = 1 / sqrt(k2x * k2x + k2y * k2y + k2z * k2z);
  const Mx = (k2x * rx + k2y * ux - k2z * fx) * k2n, My = (k2x * ry + k2y * uy - k2z * fy) * k2n, Mz = (k2y * uz - k2z * fz) * k2n;

  const col = S.col, dep = S.dep, side = S.side, lutA = S.lutA, lutB = S.lutB, bgc = S.bgc;
  let tr = 0, tg = 0, tb = 0, td = 0;

  // one ray through the panel point (qx_, qy_) in LEDs; returns 0 for a miss, 1 or 2 for the face it meets
  const trace = (qx_, qy_) => {
    const vx = (qx_ - W / 2) / SC, vy_ = (H / 2 - qy_) / SC, sx = vx * cr - vy_ * sr_ + pnx, sy = vx * sr_ + vy_ * cr + pny;
    let dx = rx * sx + ux * sy + fx * DD, dy = ry * sx + uy * sy + fy * DD, dz = uz * sy + fz * DD;
    const dn = 1 / sqrt(dx * dx + dy * dy + dz * dz);
    dx *= dn; dy *= dn; dz *= dn;
    const a = (dx * dx + dy * dy) * iR2 + dz * dz * iZ2, b = (Cx * dx + Cy * dy) * iR2 + Cz * dz * iZ2, cc = (Cx * Cx + Cy * Cy) * iR2 + Cz * Cz * iZ2 - 1, disc = b * b - a * cc;
    if (disc <= 0) return 0;
    const sq = sqrt(disc), t0 = (-b - sq) / a, t1 = (-b + sq) / a;
    const dstep = (t1 - t0) / NSTEP;
    const qx = exp(dx * dstep * ic), qxi = 1 / qx, qy = exp(dy * dstep * is), qyi = 1 / qy, cd = cos(dz * dstep), sd = sin(dz * dstep);
    const pxx = Cx + dx * t0, pyy = Cy + dy * t0, pzz = Cz + dz * t0 + z0;
    let ex = exp(pxx * ic), exi = 1 / ex, ey = exp(pyy * is), eyi = 1 / ey, cz = cos(pzz), sz = sin(pzz);
    let Fp = ac * (ex + exi) - as_ * (ey + eyi) - cz;
    for (let k = 1; k <= NSTEP; k++) {
      ex *= qx; exi *= qxi; ey *= qy; eyi *= qyi;
      const cz2 = cz * cd - sz * sd; sz = sz * cd + cz * sd; cz = cz2;
      const F = ac * (ex + exi) - as_ * (ey + eyi) - cz;
      if ((F > 0) !== (Fp > 0)) {
        // the sheet crosses the ray between steps k-1 and k
        const tt = t0 + (k - 1 + Fp / (Fp - F)) * dstep;
        const px_ = Cx + dx * tt, py_ = Cy + dy * tt, pz_ = Cz + dz * tt + z0;
        const e1 = exp(px_ * ic), e2 = exp(py_ * is), ie1 = 1 / e1, ie2 = 1 / e2;
        let gx = c * 0.5 * (e1 - ie1), gy = -s * 0.5 * (e2 - ie2), gz = sin(pz_);
        // Gaussian curvature, -K, from the Hessian diag(cosh(x/c), -cosh(y/s), cos z)
        const hxx = 0.5 * (e1 + ie1), hyy = -0.5 * (e2 + ie2), hzz = cos(pz_);
        const g2 = gx * gx + gy * gy + gz * gz;
        let kneg = -(gx * gx * hyy * hzz + gy * gy * hxx * hzz + gz * gz * hxx * hyy) / (g2 * g2);
        kneg = kneg < 0 ? 0 : kneg > 1.5 ? 1.5 : kneg;
        if (Fp < 0) { gx = -gx; gy = -gy; gz = -gz; }
        const gn = 1 / sqrt(g2);
        gx *= gn; gy *= gn; gz *= gn;
        const nv = -(gx * dx + gy * dy + gz * dz);
        const nvv = nv < 0 ? 0 : nv;
        let lam = gx * Lx + gy * Ly + gz * Lz;
        lam = (lam + 0.35) / 1.35; lam = lam < 0 ? 0 : lam;
        let fil = gx * Mx + gy * My + gz * Mz; fil = fil < 0 ? 0 : fil;
        // half vector of the key light and the view
        let hx = Lx - dx, hy = Ly - dy, hz = Lz - dz;
        const hn = 1 / sqrt(hx * hx + hy * hy + hz * hz);
        let sp_ = (gx * hx + gy * hy + gz * hz) * hn; sp_ = sp_ < 0 ? 0 : sp_;
        const s2 = sp_ * sp_, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16;
        const rim = (1 - nvv) * (1 - nvv) * (1 - nvv);
        const near = cl(1 - (tt - (DD - R)) / (2 * R), 0, 1);
        const rad = sqrt(px_ * px_ + py_ * py_) / R;
        let I = 0.10 + 0.48 * lam + 0.14 * fil + 0.38 * s32 + 0.16 * s8 + 0.22 * rim + 0.22 * sqrt(kneg);
        I *= (1 + 0.24 * cos(2 * pz_)) * (0.62 + 0.38 * near) * (1 - 0.40 * rad * rad);
        I = I > 1 ? 1 : I < 0 ? 0 : I;
        const li = ((I * (LUTN - 1)) | 0) * 3, L = Fp > 0 ? lutA : lutB;
        tr = L[li]; tg = L[li + 1]; tb = L[li + 2]; td = tt;
        return Fp > 0 ? 1 : 2;
      }
      Fp = F;
    }
    return 0;
  };

  // background tables
  for (let x = 0; x < W; x++) {
    for (let q = 0; q < 3; q++) { const B = S.blobs[q], dx = (x - W / 2 - QS * B.ax * sin(B.wx * t + B.px)) / (QS * B.sx); S.bx[x * 3 + q] = exp(-0.5 * dx * dx); }
  }
  for (let y = 0; y < H; y++) {
    for (let q = 0; q < 3; q++) { const B = S.blobs[q], dy = (y - H / 2 - QS * B.ay * sin(B.wy * t + B.py)) / (QS * B.sy); S.by[y * 3 + q] = exp(-0.5 * dy * dy); }
  }

  // pass 1: one ray a pixel
  for (let y = 0; y < H; y++) {
    const byv = y * 3, vy = y / H;
    for (let x = 0; x < W; x++) {
      const o = y * W + x, o3 = o * 3;
      // sky: aubergine above, navy below, three soft pools
      const g1 = S.bx[x * 3] * S.by[byv], g2 = S.bx[x * 3 + 1] * S.by[byv + 1], g3 = S.bx[x * 3 + 2] * S.by[byv + 2];
      bgc[o3] = 0.045 + 0.025 * (1 - vy) + 0.10 * g1 + 0.03 * g3;
      bgc[o3 + 1] = 0.036 + 0.014 * vy + 0.06 * g2 + 0.04 * g3;
      bgc[o3 + 2] = 0.150 + 0.02 * vy + 0.17 * g2 + 0.17 * g1 + 0.12 * g3;
      const sd = trace(x + 0.5, y + 0.5);
      side[o] = sd;
      if (sd) { col[o3] = tr; col[o3 + 1] = tg; col[o3 + 2] = tb; dep[o] = td; } else { col[o3] = bgc[o3]; col[o3 + 1] = bgc[o3 + 1]; col[o3 + 2] = bgc[o3 + 2]; dep[o] = -1e9; }
    }
  }
  // pass 2: where the picture changes under a pixel, four more rays
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const sd = side[o], dd = dep[o];
      let edge = false;
      if (x > 0) { const q = o - 1; if (side[q] !== sd || (sd && abs(dep[q] - dd) > 0.3)) edge = true; }
      if (!edge && x < W - 1) { const q = o + 1; if (side[q] !== sd || (sd && abs(dep[q] - dd) > 0.3)) edge = true; }
      if (!edge && y > 0) { const q = o - W; if (side[q] !== sd || (sd && abs(dep[q] - dd) > 0.3)) edge = true; }
      if (!edge && y < H - 1) { const q = o + W; if (side[q] !== sd || (sd && abs(dep[q] - dd) > 0.3)) edge = true; }
      if (!edge) continue;
      const o3 = o * 3;
      let sr = col[o3], sg = col[o3 + 1], sb = col[o3 + 2];
      for (let q = 0; q < 4; q++) {
        const ox = q & 1 ? 0.25 : -0.25, oy = q & 2 ? 0.25 : -0.25;
        const r2 = trace(x + 0.5 + ox, y + 0.5 + oy);
        if (r2) { sr += tr; sg += tg; sb += tb; } else { sr += bgc[o3]; sg += bgc[o3 + 1]; sb += bgc[o3 + 2]; }
      }
      col[o3] = sr / 5; col[o3 + 1] = sg / 5; col[o3 + 2] = sb / 5;
    }
  }
  // the glow: the lit sheet blurred over 11 LEDs and added back where there is no sheet, windows included
  const HB = S.hb, HT = S.ht;
  for (let o = 0; o < W * H; o++) { const k = side[o] ? 1 : 0; HB[o * 3] = col[o * 3] * k; HB[o * 3 + 1] = col[o * 3 + 1] * k; HB[o * 3 + 2] = col[o * 3 + 2] * k; }
  const HR = 5, HN = 1 / (2 * HR + 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = -HR; k <= HR; k++) { const xx = x + k < 0 ? 0 : x + k >= W ? W - 1 : x + k, o = (y * W + xx) * 3; r += HB[o]; g += HB[o + 1]; b += HB[o + 2]; }
    const o = (y * W + x) * 3; HT[o] = r * HN; HT[o + 1] = g * HN; HT[o + 2] = b * HN;
  }
  let mean = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = -HR; k <= HR; k++) { const yy = y + k < 0 ? 0 : y + k >= H ? H - 1 : y + k, o = (yy * W + x) * 3; r += HT[o]; g += HT[o + 1]; b += HT[o + 2]; }
    const o = (y * W + x) * 3, w = side[y * W + x] ? 0 : 0.55 * HN;
    col[o] += r * w; col[o + 1] += g * w; col[o + 2] += b * w;
    mean += max(col[o], col[o + 1], col[o + 2]);
  }
  // exposure: the mean of the brightest channel is held near 0.43, so a wide sheet does not outshine a narrow one
  mean /= W * H;
  const want = cl(0.43 / (mean + 1e-6), 0.6, 1.2);
  S.gain += (want - S.gain) * (S.gfirst ? 1 : 0.04);
  S.gfirst = false;
  const gain = S.gain;
  // hue about the grey axis, out
  const ang = (S.hue + 0.05 * sin(0.0263 * (t - 3)) + 0.03 * sin(0.0171 * (t - 3))) * TAU, cs = cos(ang), sn = sin(ang), kk = (1 - cs) / 3, hh = sn / sqrt(3);
  const m00 = cs + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const r = col[o] * gain, g = col[o + 1] * gain, b = col[o + 2] * gain;
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
