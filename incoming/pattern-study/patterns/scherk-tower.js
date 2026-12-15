// ===== Patternflow pattern =====
// Title:   Scherk Tower
// Family:  minimalsurface
// Idea:    Scherk's saddle tower stands the whole height of the panel as a ray-cast sheet of lit metal, wine-gold on one face and teal-ice on the other, turning on its axis and coiling away in perspective while the angle between its wings wanders and the saddles on the axis slide apart and together.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Scherk's singly periodic minimal surface, the saddle tower (Heinrich Scherk, 1834 and 1835, from memory), in the form that carries the angle between its wings (after Hermann Karcher's saddle towers, 1988, from memory), ray cast one pixel at a time on its implicit equation, pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wings=0.5..3.5, Eye=-1..1, Lens=-1..1
//
// Knob 1: Hue. Turns both faces and the sky round the wheel together, about the grey axis. At 0 one face runs from wine through red-orange to pale gold and the other from deep teal through cyan to ice; at 0.25 they are green and violet, at 0.5 blue and red-orange.
// Knob 2: Wings. 0.5 to 3.5, opening at 2. The angle 2a between the two wings that close the bronze side. The angle wanders inside a window 0.24 rad wide in a, and the knob slides the window: 2a between 23 and 50 degrees at 0.5, 47 to 75 at the opening, 64 to 92 at 3.5. a and pi/2 - a are the same surface turned and moved, so 92 degrees (the square tower) is where the shapes end. At the small end the wings are thin blades and the windows slits; at the large end the windows are round.
// Knob 3: Eye. -1 to 1, opening at 0. How high the eye stands above the level of the tower's middle, again a window that slides and an angle that wanders in it: 7 to 30 degrees at -1, 21 to 44 at the opening, 36 to 58 at 1. Looking down, the saddle layers stack up the panel and the far end of the tower dives to a point.
// Knob 4: Lens. -1 to 1, opening at 0.06. How far the eye stands from the tower: 8 units at -1, where the tower dives away at once and the saddles at the foot crowd into a coil, 17 at the opening, 32 at 1, nearly a flat view with the sides running straight. It breathes by 12 percent.
//
// The model. The surface is Scherk's singly periodic minimal surface, the saddle tower, as the level set F = cos^2 a cosh(x / cos a) - sin^2 a cosh(y / sin a) - cos z = 0. It is exactly minimal: the mean curvature, worked out from F, is zero to rounding at random points of it for every a I tried between 0.3 and 1.2. It repeats every 2 pi along z. Four wings run out to infinity along the planes x / cos a = +-y / sin a, an angle of 2a between the two that close the x axis, and the two saddle points on the axis in each period sit at z = +-2a, where the Gaussian curvature is -1 / sin^2(2a). At a = pi/4 it is sin z = sinh u sinh v, the classic form, with u and v the axes turned 45 degrees and z moved by a quarter period. F is positive in the two wedges that hold the x axis and negative in the two that hold the y axis, and the sheet is the wall between them.
// One ray a pixel. The eye is 8 to 32 units from the axis and looks at it at a height z0, 7 to 8.5 LEDs to a unit at the axis, so about three periods of the tower fill the 128 rows. Each ray is clipped to a cylinder round the axis, split into 40 equal steps, and walked from the eye until F changes sign. A sheet has no inside, so the first change is the hit: one linear interpolation inside the step gives the point, the gradient of F there gives the normal. cosh x, cosh y and cos z along a ray are not called each step: each is carried as a running product (e^x, e^-x, and the cos, sin pair of z turn by the same angle every step), so a step costs about a dozen multiplies. exp, sin and cos are called only to start a ray and to shade a hit. The side the ray meets is the sign of F where it came from: wine-gold if positive, teal-ice if negative. A pixel whose neighbour is another face, another depth or the sky gets four more rays and the five are blended by coverage.
// Shading goes by the normal, so every curve changes colour. Three point lamps in camera space, a warm one high on the left, a second low on the right that adds the cool tint of each face, one overhead, each falling off with distance so that even a flat wall has a gradient; a sky term from the normal's z in the tower's own frame; a Blinn-Phong glint; a rim where the sheet turns edge-on. The Gaussian curvature -K, worked out exactly from the Hessian of F, is added to the brightness, so the saddles shine and the flat wings do not. One ramp a face, 256 steps each, and a soft shoulder so that white appears only at a glint.
// Not in the model: the cut. The real wings never end; here a cylinder round the axis (radius 2.3 to 4.0, wandering) ends them, and over the outer quarter of it the wings fade into the sky so the cut leaves no edge. The perspective, the roll of up to 11 degrees, the look-at point wandering 0.4 to 0.6 of a unit off the axis and the zoom breathing by 10 percent. The two ramps and the brightness that goes with them, and the tints the second and third lamps add. The lamps, their drift and their fall-off. The sky term. The curvature glints (the curvature is real, lighting by it is not). The iso-height bands, one every quarter period of z, about 2.4 LEDs wide and soft, 38 percent darker, drawn to let the eye follow a saddle round the tower. The glow, the lit sheet blurred over 15 LEDs and added where there is none, windows included. The sky, aubergine above and navy below with three soft pools drifting through it. The exposure that holds the mean of the brightest channel near 0.43. The motion: a spin of 0.2 radians a second that swells and slackens by 0.09 and 0.06 at two unrelated rates and never reverses, a climb of 0.045 units a second under three sines that move the tower 6.8 units up and down, the wings, the eye and the cut radius each wandering by three sines at rates of 100 to 215 seconds a swing and folded back at the ends of their window, and the hue by 0.08 of a turn, every rate unrelated to every other so no frame comes back. The starting phases of those sines are fixed, picked so that the tower opens with both faces in view.

const W = 64, H = 128;
const QS = W / 64;                 // 1 on the panel; the design was also looked at on rasters 2x and 4x as large
const { exp, sin, cos, sqrt, abs, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mx = (a, b, t) => a + (b - a) * t;

const NSTEP = 40;              // ray steps across the widest chord of the cut
const LUTN = 256;
// shading ramps: intensity 0..1 to colour, one per face of the sheet. Each stop is [intensity, r, g, b] as a hue; the colour is
// scaled so its brightest channel is 0.40 + 0.60 I^0.8
const RAMP_A = [[0, 0.30, 0.02, 0.12], [0.18, 0.70, 0.05, 0.16], [0.38, 0.95, 0.26, 0.10], [0.58, 1.0, 0.60, 0.12], [0.76, 1.0, 0.84, 0.30], [0.9, 1.0, 0.95, 0.62], [1, 1.0, 1.0, 0.90]];
const RAMP_B = [[0, 0.00, 0.09, 0.24], [0.18, 0.00, 0.27, 0.42], [0.38, 0.02, 0.50, 0.60], [0.58, 0.10, 0.76, 0.74], [0.76, 0.45, 0.92, 0.86], [0.9, 0.78, 0.99, 0.95], [1, 0.95, 1.0, 1.0]];
const ACC_A = [0.55, 0.08, 0.38], ACC_B = [0.14, 0.22, 0.70];   // the colour a second and third light add on each face

const fold = (x, lo, hi) => { const w = hi - lo; let u = (x - lo) / w; u -= 2 * Math.floor(u / 2); if (u > 1) u = 2 - u; return lo + u * w; };
const smooth = (a, b, v) => { v = cl((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };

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
    t: 0, first: true, k: null, hue: 0, th: 0.6, eye: 0.5, reach: 0.5,
    lutA: lut(RAMP_A), lutB: lut(RAMP_B), blobs,
    bx: new Float32Array(W * 3), by: new Float32Array(H * 3),
    col: new Float32Array(W * H * 3), dep: new Float32Array(W * H), side: new Uint8Array(W * H), bgc: new Float32Array(W * H * 3), hb: new Float32Array(W * H * 3), ht: new Float32Array(W * H * 3), gain: 1, gfirst: true,
    // phases of the slow motion, picked so that the tower opens with both faces in view and a saddle crossing
    ph: [5.198, 5.129, 0.578, 3.4, 5.299, 4.901],
  };
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const a = jump ? 1 : 1 - exp(-d / 0.35);
  // each of Wings, Eye and Reach slides a window along its range; the shape wanders inside the window (see draw)
  S.th += (Math.pow(cl((K[1] - 0.5) / 3, 0, 1), 0.75) - S.th) * a;
  S.eye += (cl((K[2] + 1) / 2, 0, 1) - S.eye) * a;
  S.reach += (cl((K[3] + 1) / 2, 0, 1) - S.reach) * a;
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
  // the shape itself wanders. Each knob slides a window along the range of its quantity and the quantity wanders inside the window
  // (three sines, folded back at the window's ends, so it never comes round again): the half angle of the wings a in a window 0.24 wide
  // that slides from [0.2, 0.44] to [0.56, 0.8] (a and pi/2 - a are the same surface turned and moved, so the range ends at the square
  // tower), the height of the eye in one 0.4 wide, and the cut radius over 2.3 to 4.0 with no knob
  const u1 = fold(0.5 + 0.26 * sin(0.0617 * t + ph[5]) + 0.19 * sin(0.0431 * t + ph[0] * 2) + 0.12 * sin(0.0293 * t + ph[1] * 2), 0, 1);
  const u2 = fold(0.5 + 0.30 * sin(0.0541 * t + ph[1] * 2) + 0.18 * sin(0.0337 * t + ph[2] * 2) + 0.10 * sin(0.0829 * t + ph[3]), 0, 1);
  const u3 = fold(0.5 + 0.28 * sin(0.0489 * t + ph[3] * 2) + 0.20 * sin(0.0317 * t + ph[4] * 2) + 0.10 * sin(0.0719 * t + ph[0]), 0, 1);
  const th = 0.2 + 0.36 * S.th + 0.24 * u1;
  const eye = 0.12 + 0.50 * S.eye + 0.40 * u2;
  const R = 2.3 + 1.7 * u3;
  const ZS = 40;                                      // half height of the cut, units
  const SC = QS * 7.4 * (1 + 0.12 * sin(eye)) * (1 + 0.10 * sin(0.0293 * t + ph[5] * 2));  // LEDs per unit at the axis
  const DD = 8 * Math.pow(4, S.reach) * (1 + 0.12 * sin(0.0367 * t + ph[4] * 3));      // eye distance from the axis, 8 to 32 units
  const roll = 0.13 * sin(0.0617 * t + ph[0] * 3) + 0.07 * sin(0.0383 * t + ph[1] * 3);
  const pnx = 0.4 * sin(0.0571 * t + ph[2] * 3), pny = 0.6 * sin(0.0331 * t + ph[3] * 3);   // the eye's look-at point wanders off the axis
  const cr = cos(roll), sr_ = sin(roll);

  const c = cos(th), s = sin(th), ac = 0.5 * c * c, as_ = 0.5 * s * s, ic = 1 / c, is = 1 / s;
  const ce = cos(eye), se = sin(eye), cp = cos(phi), sp = sin(phi);
  // camera basis in the tower frame: right r, up u, forward f
  const rx = cp, ry = sp, ux = -sp * se, uy = cp * se, uz = ce, fx = -sp * ce, fy = cp * ce, fz = -se;
  const Cx = -fx * DD, Cy = -fy * DD, Cz = -fz * DD;          // eye, z measured from the target
  const iR2 = 1 / (R * R), iZ2 = 1 / (ZS * ZS);

  // three lamps in camera space (x right, y up, z toward the eye, units as the tower): a warm one high on the left, a second low on the
  // right that adds the cool colour of each face, a third overhead; they drift
  const l1x = -4.5 + 5 * sin(0.0837 * t + ph[2]), l1y = 5.5 + 3 * sin(0.0613 * t + ph[0]), l1z = 5.5;
  const l2x = 5 + 3 * sin(0.0511 * t + ph[4]), l2y = -4 + 3.5 * sin(0.0397 * t + ph[3]), l2z = 3;
  const l3x = 3 * sin(0.0709 * t + ph[1]), l3y = 6, l3z = 1.5;
  const gk = 1 + 0.3 * sin(0.0467 * t + ph[5]), gf = 1 + 0.5 * sin(0.0353 * t + ph[2] * 3);   // how strong the key and the cool lamp are

  const col = S.col, dep = S.dep, side = S.side, lutA = S.lutA, lutB = S.lutB, bgc = S.bgc;
  let tr = 0, tg = 0, tb = 0, td = 0, tf = 0;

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
        const Px = Cx + dx * tt, Py = Cy + dy * tt, Pz = Cz + dz * tt, pz_ = Pz + z0;
        const e1 = exp(Px * ic), e2 = exp(Py * is), ie1 = 1 / e1, ie2 = 1 / e2;
        let gx = c * 0.5 * (e1 - ie1), gy = -s * 0.5 * (e2 - ie2), gz = sin(pz_);
        // Gaussian curvature, -K, from the Hessian diag(cosh(x/c), -cosh(y/s), cos z)
        const hxx = 0.5 * (e1 + ie1), hyy = -0.5 * (e2 + ie2), hzz = cos(pz_);
        const g2 = gx * gx + gy * gy + gz * gz;
        let kneg = -(gx * gx * hyy * hzz + gy * gy * hxx * hzz + gz * gz * hxx * hyy) / (g2 * g2);
        kneg = kneg < 0 ? 0 : kneg > 1.5 ? 1.5 : kneg;
        if (Fp < 0) { gx = -gx; gy = -gy; gz = -gz; }
        const gn = 1 / sqrt(g2);
        gx *= gn; gy *= gn; gz *= gn;
        // the normal and the hit in camera space
        const nr = gx * rx + gy * ry, nu = gx * ux + gy * uy + gz * uz, nv = -(gx * fx + gy * fy + gz * fz);
        const pcx = Px * rx + Py * ry, pcy = Px * ux + Py * uy + Pz * uz, pcz = -(Px * fx + Py * fy + Pz * fz);
        // lamp 1: warm, wrapped, falling off with distance, so a flat wall still has a gradient
        let vx1 = l1x - pcx, vy1 = l1y - pcy, vz1 = l1z - pcz;
        const d1 = vx1 * vx1 + vy1 * vy1 + vz1 * vz1, i1 = 1 / sqrt(d1);
        vx1 *= i1; vy1 *= i1; vz1 *= i1;
        let lam1 = (nr * vx1 + nu * vy1 + nv * vz1 + 0.35) / 1.35; lam1 = lam1 < 0 ? 0 : lam1;
        lam1 *= gk * 1.8 / (0.5 + d1 / 40);
        let vx2 = l2x - pcx, vy2 = l2y - pcy, vz2 = l2z - pcz;
        const d2 = vx2 * vx2 + vy2 * vy2 + vz2 * vz2, i2 = 1 / sqrt(d2);
        let lam2 = (nr * vx2 + nu * vy2 + nv * vz2) * i2; lam2 = lam2 < 0 ? 0 : lam2;
        lam2 *= gf * 1.6 / (0.5 + d2 / 40);
        let vx3 = l3x - pcx, vy3 = l3y - pcy, vz3 = l3z - pcz;
        const i3 = 1 / sqrt(vx3 * vx3 + vy3 * vy3 + vz3 * vz3);
        let lam3 = (nr * vx3 + nu * vy3 + nv * vz3) * i3; lam3 = lam3 < 0 ? 0 : lam3;
        // the glint of lamp 1: half vector between the lamp and the eye
        const ex_ = -pcx, ey_ = -pcy, ez_ = DD - pcz, ien = 1 / sqrt(ex_ * ex_ + ey_ * ey_ + ez_ * ez_);
        let hx = vx1 + ex_ * ien, hy = vy1 + ey_ * ien, hz = vz1 + ez_ * ien;
        const hn = 1 / sqrt(hx * hx + hy * hy + hz * hz);
        let sp_ = (nr * hx + nu * hy + nv * hz) * hn; sp_ = sp_ < 0 ? 0 : sp_;
        const s2 = sp_ * sp_, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16;
        const nvv = nv < 0 ? 0 : nv, rim = (1 - nvv) * (1 - nvv) * (1 - nvv);
        const sky = 0.5 + 0.5 * gz;                       // up in the tower's own frame, so the colour turns along every saddle
        let I = 0.05 + 0.16 * sky + 0.34 * lam1 + 0.12 * lam3 + 0.30 * s32 + 0.12 * s8 + 0.20 * rim + 0.34 * Math.pow(kneg, 0.7);
        // iso-height bands, one every quarter period of z, about 2.4 LEDs wide, soft
        const dzdpx = sqrt(max(0, 1 - gz * gz)) * (tt / DD) / (SC * (nvv < 0.25 ? 0.25 : nvv));
        const bph = pz_ / (PI / 2), bd = abs(bph - Math.round(bph)), hw = 1.2 * dzdpx / (PI / 2);
        const bamp = 1 - smooth(0.12, 0.22, hw);
        const band = bamp * (1 - smooth(hw * 0.4, hw * 1.6 + 1e-3, bd));
        I *= 1 - 0.38 * band;
        const near = cl(1 - (tt - (DD - R)) / (2.4 * R), 0, 1);
        I *= 0.55 + 0.45 * near;
        I = I < 0 ? 0 : (1 - exp(-1.6 * I)) / 0.875;      // a soft shoulder: white only at the glints
        I = I > 1 ? 1 : I;
        const li = ((I * (LUTN - 1)) | 0) * 3, A = Fp > 0, L = A ? lutA : lutB, ac_ = A ? ACC_A : ACC_B, acw = 0.55 * lam2 + 0.25 * lam3;
        tr = L[li] + ac_[0] * acw; tg = L[li + 1] + ac_[1] * acw; tb = L[li + 2] + ac_[2] * acw;
        tr = tr > 1 ? 1 : tr; tg = tg > 1 ? 1 : tg; tb = tb > 1 ? 1 : tb;
        td = tt;
        // the wings fade into the sky toward the cut, so the cut leaves no edge
        const rad = sqrt(Px * Px + Py * Py) / R;
        tf = smooth(0.75, 1.1, rad);
        return A ? 1 : 2;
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
      const br = 0.080 + 0.030 * (1 - vy) + 0.11 * g1 + 0.03 * g3, bg = 0.040 + 0.012 * vy + 0.035 * g2 + 0.03 * g3, bb = 0.190 + 0.02 * vy + 0.12 * g2 + 0.14 * g1 + 0.10 * g3;
      bgc[o3] = br; bgc[o3 + 1] = bg; bgc[o3 + 2] = bb;
      const sd = trace(x + 0.5, y + 0.5);
      side[o] = sd;
      if (sd) { col[o3] = tr + (br - tr) * tf; col[o3 + 1] = tg + (bg - tg) * tf; col[o3 + 2] = tb + (bb - tb) * tf; dep[o] = td; } else { col[o3] = br; col[o3 + 1] = bg; col[o3 + 2] = bb; dep[o] = -1e9; }
    }
  }
  // pass 2: where the picture changes under a pixel, four more rays, blended by coverage. Where both faces meet in one pixel the seam
  // is a pale rim, not a mix of bronze and teal.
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
      const o3 = o * 3, br = bgc[o3], bg = bgc[o3 + 1], bb = bgc[o3 + 2];
      let hr = 0, hg = 0, hb = 0, nA = 0, nB = 0, nBg = 0;
      if (sd === 1) { nA = 1; hr = col[o3]; hg = col[o3 + 1]; hb = col[o3 + 2]; } else if (sd === 2) { nB = 1; hr = col[o3]; hg = col[o3 + 1]; hb = col[o3 + 2]; } else nBg = 1;
      for (let q = 0; q < 4; q++) {
        const ox = q & 1 ? 0.25 : -0.25, oy = q & 2 ? 0.25 : -0.25;
        const r2 = trace(x + 0.5 + ox, y + 0.5 + oy);
        if (r2) { hr += tr + (br - tr) * tf; hg += tg + (bg - tg) * tf; hb += tb + (bb - tb) * tf; if (r2 === 1) nA++; else nB++; } else nBg++;
      }
      const n = nA + nB;
      if (n === 0) continue;
      let sr = hr / n, sg = hg / n, sb = hb / n;
      col[o3] = (sr * n + br * nBg) / 5; col[o3 + 1] = (sg * n + bg * nBg) / 5; col[o3 + 2] = (sb * n + bb * nBg) / 5;
    }
  }
  // the glow: the lit sheet blurred over 15 LEDs and added back where there is no sheet, windows included
  const HB = S.hb, HT = S.ht;
  for (let o = 0; o < W * H; o++) { const k = side[o] ? 1 : 0; HB[o * 3] = col[o * 3] * k; HB[o * 3 + 1] = col[o * 3 + 1] * k; HB[o * 3 + 2] = col[o * 3 + 2] * k; }
  const HR = 7, HN = 1 / (2 * HR + 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = -HR; k <= HR; k++) { const xx = x + k < 0 ? 0 : x + k >= W ? W - 1 : x + k, o = (y * W + xx) * 3; r += HB[o]; g += HB[o + 1]; b += HB[o + 2]; }
    const o = (y * W + x) * 3; HT[o] = r * HN; HT[o + 1] = g * HN; HT[o + 2] = b * HN;
  }
  let mean = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = -HR; k <= HR; k++) { const yy = y + k < 0 ? 0 : y + k >= H ? H - 1 : y + k, o = (yy * W + x) * 3; r += HT[o]; g += HT[o + 1]; b += HT[o + 2]; }
    const o = (y * W + x) * 3, w = side[y * W + x] ? 0 : 0.85 * HN;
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
