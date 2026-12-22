// ===== Patternflow pattern =====
// Title:   Nodal Sextic
// Family:  nodalsextic
// Idea:    Barth's sextic, the degree 6 surface with 65 double points, hangs as a star of twenty cones of pearly glass ray traced for every LED and tumbles slowly, while its parameter lambda drifts through 1 and away from it, so that the necks that join each cone to a horn beyond its tip close to a point and flare in a small white glint, pinch the tip off, and open again.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Barth's sextic with 65 nodes in its icosahedral form with the golden ratio (Wolf Barth, 1996, year from memory), the family of it in lambda as it is usually written (from memory), original, pattern round 323
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Morph=0..4, Reach=-1..1, Glass=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the glass round the wheel once; the haze swings with it between violet and sea green, 0.15 of a turn either way from indigo, so that no setting leaves a dark olive or brown ground, and both also drift by a few percent of a turn on their own. At 0 the glass is cyan and violet with orchid on the faces that turn away from the key light, the haze is indigo going to teal, and the glints are white with a slight blue cast.
// Knob 2: Morph. 0 to 4, opening at 2. Sets the middle of lambda, 0.8 + 0.1 Morph, so 2 is Barth's sextic itself. Three slow waves (41 s, 67 s and 109 s, of 0.07, 0.045 and 0.03) move lambda round that middle, so at 2 it wanders between 0.855 and 1.145 and crosses 1 every minute or so. Below 1 each cone is joined by a neck to a horn that runs out to the edge of the ball (at 0, long flared horns splay from the middle); above 1 the tips are cut off and the cones are short closed lumps (at 4, gems with no horns at all). The twenty outer nodes glint while lambda is within 0.047 of 1, full strength within 0.009, which is half the time at 2, a fifth of it at 1 and at 3, and never at 0 and 4, where lambda stays more than 0.055 from 1.
// Knob 3: Reach. -1 to 1, opening at 0. How close the eye is, as the scale at the middle: 29 LED to one unit at 0, 21 at -1, 43 at 1. At -1 the whole star shows, with its tips (1.73 units from the middle) 37 LED out, past the half width of the panel; at 1 three or four cones fill the panel.
// Knob 4: Glass. -1 to 1, opening at 0.06. How much of the light a cone stops, as a rate per unit of path inside it: 6.6 at -1 (a cone 0.3 thick is 86 percent opaque and the haze hardly shows through it), 2.1 at the opening, 0.73 at 1 (the same cone is 20 percent opaque, only its edges, highlights and the places where two cones overlap stand out, and the rim light is half as strong again).
//
// What is drawn. The surface is F = 4 (phi^2 x^2 - y^2)(phi^2 y^2 - z^2)(phi^2 z^2 - x^2) - lambda (1 + 2 phi)(x^2 + y^2 + z^2 - 1)^2 = 0 with phi = (1 + sqrt 5)/2, and the glass is the solid F > 0 (the origin has F < 0, so it is outside). That solid is twenty cones, one round each three-fold axis of the icosahedron (counted by flood fill on spheres of radius 1.2 to 2.1: twenty for lambda up to 1, none beyond radius 1.5 at 1.2). Thirty nodes lie on the unit sphere for every lambda, because the second term has a double zero there and the first has a double zero at 24 points where two of its factors vanish and at the 6 points on the axes where one of them vanishes to second order; they are the vertices of the icosidodecahedron. Twenty more sit at the cube corners (+-1, +-1, +-1) and at (0, +-1/phi, +-phi) and its cyclic turns, radius sqrt 3, only at lambda = 1 (F and its gradient vanish there, checked by hand for (1, 1, 1)). The other fifteen of the 65 are at infinity, along the lines where two of the six planes phi x = +-y, phi y = +-z, phi z = +-x meet, and are not drawn. The surface runs out to infinity along those planes, so the picture clips it with a ball of radius 2.1 and fades the glass out between 1.6 and 2.1; that fade is why the horns below lambda = 1 end in haze.
// The eye is 4.4 units from the middle, and the surface turns about three axes at 0.094, 0.071 and 0.054 rad/s (periods 67, 88 and 116 s) with a slow wobble on each, so no orientation comes round twice at a time you would notice. The middle of the surface wanders by 12 and 7 rows and 5 and 3 columns on waves that do not divide one another, and the scale breathes by 6 percent. For each LED 44 samples of F are taken along the ray inside the ball, a sign change is placed by linear interpolation between the two samples, the first entry gives the normal (minus the gradient of F, written out in closed form) and the path length inside F > 0, weighted down near the ball's edge, gives the thickness T. Opacity is 1 - exp(-sigma T) times a smooth step that is 0 at T = 0.012 and 1 at 0.09, so that no thin sliver is drawn as a hair. Where a pixel differs from a neighbour in opacity, colour or depth it gets four rays instead of one, which is what keeps the cone edges from stepping. A cone thinner than one sample step (about 0.1 unit) can be missed. That is the one place the sampling is not exact, and a missed lens only drops a few LEDs of glass for a frame.
// What is cosmetic: two lights fixed to the screen (a cool one that drifts and an orchid one from the lower right), a film colour that runs from cyan through violet to orchid with the angle of the face, the thickness and its normal, a Fresnel rim and a specular highlight, a halo made of the opacity blurred twice with a 9 LED box, and the haze behind, two soft lights that wander over a dark indigo ground so no 16 by 16 block of the panel goes dark. The glints are a plain Gaussian at the projected node, 0.35 as bright when another cone is in front of it.

const W = 64;
const H = 128;
const N = W * H;
const { floor, abs, exp, sin, cos, sqrt, pow, PI, min, max } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

const PHI = (1 + sqrt(5)) / 2;
const P2 = PHI * PHI;
const CC = 1 + 2 * PHI;
const RC = 2.1;            // radius of the clip ball
const NS = 44;             // samples along a ray inside the clip ball
const DCAM = 4.4;          // eye distance from the middle, in units of the surface

// the 20 nodes at radius sqrt 3 that exist only at lambda = 1: the cube corners and the dodecahedron's other twelve
const OUTER = [];
for (const a of [-1, 1]) for (const b of [-1, 1]) {
  for (const c of [-1, 1]) OUTER.push([a, b, c]);
  OUTER.push([0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI]);
}

function hsv(h, s, v, o) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: o[0] = v; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = t; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q; break;
  }
}

export function setup(params) {
  params.s = null;
}

function init() {
  return {
    t: 0,
    k: [0, 2, 0, 0.06],        // knobs as read
    kk: null,                  // knobs as drawn, eased
    A: new Float32Array(N),    // opacity of the glass
    PR: new Float32Array(N),   // glass colour times opacity
    PG: new Float32Array(N),
    PB: new Float32Array(N),
    E: new Float32Array(N),    // rim and highlight light, added
    D: new Float32Array(N),    // distance to the first hit, -1 for none
    F: new Uint8Array(N),      // pixels that got four rays
    hz: new Float32Array(N),   // opacity blurred, the halo
    tmp: new Float32Array(N),
    fr: new Float32Array(N * 3),
    o: new Float64Array(8),
    rgb: [0, 0, 0],
  };
}

export function update(dt, input, params) {
  if (!params.s) params.s = init();
  const S = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  const d = cl(dt || 0, 0, 0.1);
  if (!S.kk) S.kk = S.k.slice();
  else {
    const e = 1 - exp(-d / 0.25);
    for (let i = 0; i < 4; i++) S.kk[i] += (S.k[i] - S.kk[i]) * e;
  }
  S.t += d;
}

export function draw(display, params) {
  if (!params.s) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.s;
  const t = S.t + 8;
  const K = S.kk;
  const hue0 = cl(K[0], 0, 1) + 0.05 * sin(0.0331 * t + 1) + 0.035 * sin(0.0197 * t + 4.2);   // the knob, and the glass drifting a little round it
  const hueB = 0.62 + 0.15 * sin(6.2832 * cl(K[0], 0, 1)) + 0.06 * sin(0.0257 * t + 2) + 0.04 * sin(0.0143 * t + 0.3) + 0.03 * sin(0.0613 * t + 1.7);  // the haze swings between violet and sea green with the knob and drifts on its own
  const morph = cl(K[1], 0, 4);
  const reach = cl(K[2], -1, 1);
  const glass = cl(K[3], -1, 1);

  // ---- lambda: the knob sets the middle, three slow waves move it
  const lam = 0.8 + 0.1 * morph + 0.07 * sin(0.1531 * t + 0.4) + 0.045 * sin(0.0937 * t + 2.1) + 0.03 * sin(0.0577 * t + 4.0);
  const lc = lam * CC;

  // ---- orientation R = Rx(al) Ry(be) Rz(ga), object to view
  const al = 0.0937 * t + 0.55 * sin(0.0431 * t + 1.3) + 0.4;
  const be = 0.0713 * t + 0.45 * sin(0.0617 * t + 0.4) + 1.1;
  const ga = 0.0541 * t + 0.5 * sin(0.0273 * t + 2.2);
  const ca = cos(al), sa_ = sin(al), cb = cos(be), sb = sin(be), cg = cos(ga), sg = sin(ga);
  const exx = cb * cg, exy = -cb * sg, exz = sb;
  const eyx = sa_ * sb * cg + ca * sg, eyy = -sa_ * sb * sg + ca * cg, eyz = -sa_ * cb;
  const ezx = -ca * sb * cg + sa_ * sg, ezy = ca * sb * sg + sa_ * cg, ezz = ca * cb;
  // the rows of R are the view axes written in the object frame; the eye sits at -DCAM along the third
  const ox = -DCAM * ezx, oy = -DCAM * ezy, oz = -DCAM * ezz;
  const cc = DCAM * DCAM - RC * RC;

  // ---- camera: LEDs per unit at the middle, and where the middle sits on the panel
  const SC = 29 * exp((reach < 0 ? 0.3 : 0.4) * reach) * (1 + 0.06 * sin(0.0367 * t + 1.0));
  const f = SC * DCAM, invf = 1 / f;
  const cx = 32 + 5 * sin(0.0571 * t + 1.0) + 3 * sin(0.0213 * t);
  const cy = 64 + 12 * sin(0.0447 * t + 0.5) + 7 * sin(0.0191 * t + 2.0);

  // ---- glass
  const sigma = 2.2 * exp(-1.1 * glass);
  const rimGain = 1 + 0.5 * max(0, glass);

  // ---- two lights fixed to the screen, the first drifting
  let lx = -0.5 + 0.25 * sin(0.0711 * t), ly = -0.6 + 0.2 * sin(0.0523 * t + 1), lz = -0.62;
  const ln = 1 / sqrt(lx * lx + ly * ly + lz * lz);
  lx *= ln; ly *= ln; lz *= ln;
  let hx_ = lx, hy_ = ly, hz_ = lz - 1;
  const hn = 1 / sqrt(hx_ * hx_ + hy_ * hy_ + hz_ * hz_);
  hx_ *= hn; hy_ *= hn; hz_ *= hn;
  let l2x = 0.62 * cos(0.0457 * t) - 0.2 * sin(0.0457 * t), l2y = 0.45 + 0.2 * sin(0.0331 * t + 2), l2z = -0.64;
  const l2n = 1 / sqrt(l2x * l2x + l2y * l2y + l2z * l2z);
  l2x *= l2n; l2y *= l2n; l2z *= l2n;
  const c1 = [0, 0, 0], c2 = [0, 0, 0];
  hsv(hue0 + 0.53, 0.5, 1, c1);
  hsv(hue0 + 0.86, 0.48, 1, c2);
  const c1r = c1[0], c1g = c1[1], c1b = c1[2], c2r = c2[0], c2g = c2[1], c2b = c2[2];
  const rgb = S.rgb;

  // one ray through the panel point (qx, qy); writes opacity, colour times opacity, edge light and depth into o
  const trace = (qx, qy, o) => {
    const px = (qx - cx) * invf, py = (qy - cy) * invf;
    const inv = 1 / sqrt(1 + px * px + py * py);
    const dx = (px * exx + py * eyx + ezx) * inv;
    const dy = (px * exy + py * eyy + ezy) * inv;
    const dz = (px * exz + py * eyz + ezz) * inv;
    o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = 0; o[5] = -1;
    const b = ox * dx + oy * dy + oz * dz;
    const disc = b * b - cc;
    if (disc <= 0) return;
    const sq = sqrt(disc);
    const t0 = -b - sq, t1 = -b + sq;
    const h = (t1 - t0) / NS;
    const hx = dx * h, hy = dy * h, hz = dz * h;
    let X = ox + dx * t0, Y = oy + dy * t0, Z = oz + dz * t0;
    let x2 = X * X, y2 = Y * Y, z2 = Z * Z;
    let A = P2 * x2 - y2, B = P2 * y2 - z2, C = P2 * z2 - x2, s = x2 + y2 + z2 - 1;
    let fp = 4 * A * B * C - lc * s * s;
    let tp = t0, T = 0, tin = t0, inside = fp > 0, thit = -1;
    for (let k = 1; k <= NS; k++) {
      X += hx; Y += hy; Z += hz;
      x2 = X * X; y2 = Y * Y; z2 = Z * Z;
      A = P2 * x2 - y2; B = P2 * y2 - z2; C = P2 * z2 - x2; s = x2 + y2 + z2 - 1;
      const fc = 4 * A * B * C - lc * s * s;
      if ((fc > 0) !== inside) {
        const tc = tp + h * (fp / (fp - fc));
        if (fc > 0) {
          tin = tc;
          if (thit < 0) thit = tc;
        } else {
          const tm = 0.5 * (tin + tc);
          const mx = ox + dx * tm, my = oy + dy * tm, mz = oz + dz * tm;
          T += (tc - tin) * (1 - sm(RC - 0.5, RC - 0.02, sqrt(mx * mx + my * my + mz * mz)));
        }
        inside = fc > 0;
      }
      fp = fc; tp += h;
    }
    if (inside) {
      const tm = 0.5 * (tin + t1);
      const mx = ox + dx * tm, my = oy + dy * tm, mz = oz + dz * tm;
      T += (t1 - tin) * (1 - sm(RC - 0.5, RC - 0.02, sqrt(mx * mx + my * my + mz * mz)));
    }
    if (thit < 0 || T <= 0) return;
    const X0 = ox + dx * thit, Y0 = oy + dy * thit, Z0 = oz + dz * thit;
    const x2h = X0 * X0, y2h = Y0 * Y0, z2h = Z0 * Z0;
    const Ah = P2 * x2h - y2h, Bh = P2 * y2h - z2h, Ch = P2 * z2h - x2h, sh = x2h + y2h + z2h - 1;
    let gx = X0 * (2 * Bh * (P2 * Ch - Ah) - lc * sh);
    let gy = Y0 * (2 * Ch * (P2 * Ah - Bh) - lc * sh);
    let gz = Z0 * (2 * Ah * (P2 * Bh - Ch) - lc * sh);
    const gn = -1 / (sqrt(gx * gx + gy * gy + gz * gz) + 1e-9);   // the outward normal is minus the gradient
    gx *= gn; gy *= gn; gz *= gn;
    const cs = cl(-(gx * dx + gy * dy + gz * dz), 0, 1);
    const nvx = gx * exx + gy * exy + gz * exz;
    const nvy = gx * eyx + gy * eyy + gz * eyz;
    const nvz = gx * ezx + gy * ezy + gz * ezz;
    const d1 = 0.5 + 0.5 * (nvx * lx + nvy * ly + nvz * lz);
    const d2 = 0.5 + 0.5 * (nvx * l2x + nvy * l2y + nvz * l2z);
    const spec = pow(max(0, nvx * hx_ + nvy * hy_ + nvz * hz_), 24);
    const fr = pow(1 - cs, 2.5);
    const q = cl(0.55 * pow(1 - cs, 1.1) + 0.2 * (0.5 + 0.5 * nvy) + 0.1 * min(T, 1.6) + 0.15 * sin(0.4 * t + 2.2 * nvx + 1.1 * nvz), 0, 1);
    hsv(hue0 + 0.46 + 0.44 * q, 0.6, 1, rgb);
    const k1 = 0.06 + 0.8 * d1 * d1 * d1, k2 = 0.55 * d2 * d2 * d2, k3 = 0.34 * (1 - cs);
    const a0 = 1 - exp(-sigma * T);
    const vis = sm(0.012, 0.09, T);
    const a = a0 * vis;
    o[0] = a;
    o[1] = (c1r * k1 + c2r * k2 + rgb[0] * k3) * a;
    o[2] = (c1g * k1 + c2g * k2 + rgb[1] * k3) * a;
    o[3] = (c1b * k1 + c2b * k2 + rgb[2] * k3) * a;
    o[4] = (spec * 0.85 + fr * 0.3) * (0.4 + 0.6 * a0) * rimGain * vis;
    o[5] = thit;
  };

  // ---- first pass, one ray a pixel
  const A = S.A, PR = S.PR, PG = S.PG, PB = S.PB, E = S.E, D = S.D, F = S.F, o = S.o;
  let idx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, idx++) {
      trace(x + 0.5, y + 0.5, o);
      A[idx] = o[0]; PR[idx] = o[1]; PG[idx] = o[2]; PB[idx] = o[3]; E[idx] = o[4]; D[idx] = o[5];
    }
  }
  // ---- second pass: where a pixel differs from a neighbour, four rays instead of one
  F.fill(0);
  const differs = (i, j) => {
    if (abs(A[i] - A[j]) > 0.1) return true;
    if (abs(PR[i] - PR[j]) + abs(PG[i] - PG[j]) + abs(PB[i] - PB[j]) + abs(E[i] - E[j]) > 0.2) return true;
    return A[i] > 0.05 && A[j] > 0.05 && abs(D[i] - D[j]) > 0.12;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x + 1 < W && differs(i, i + 1)) { F[i] = 1; F[i + 1] = 1; }
      if (y + 1 < H && differs(i, i + W)) { F[i] = 1; F[i + W] = 1; }
    }
  }
  idx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++, idx++) {
      if (!F[idx]) continue;
      let sA = 0, sR = 0, sG = 0, sB = 0, sE = 0;
      for (let k = 0; k < 4; k++) {
        trace(x + 0.25 + 0.5 * (k & 1), y + 0.25 + 0.5 * (k >> 1), o);
        sA += o[0]; sR += o[1]; sG += o[2]; sB += o[3]; sE += o[4];
      }
      A[idx] = sA * 0.25; PR[idx] = sR * 0.25; PG[idx] = sG * 0.25; PB[idx] = sB * 0.25; E[idx] = sE * 0.25;
    }
  }

  // ---- halo: the opacity blurred
  const hz = S.hz, tmp = S.tmp;
  hz.set(A);
  blur(hz, tmp, 4);
  blur(hz, tmp, 4);

  // ---- composite over a slow haze
  const bg = [0, 0, 0], hl = [0, 0, 0], fr_ = S.fr;
  hsv(hueB - 0.11, 0.3, 1, hl);
  const sx1 = 0.35 * sin(0.0431 * t), sy1 = 0.3 * sin(0.0337 * t + 1), sx2 = 0.35 * sin(0.0281 * t + 2), sy2 = 0.3 * sin(0.0397 * t + 3);
  const sx3 = 0.4 * sin(0.0743 * t + 5), sy3 = 0.35 * sin(0.0611 * t + 0.7);
  idx = 0;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++, idx++) {
      const u = x / W;
      const w1 = exp(-(((u - 0.5 - sx1) * 1.6) ** 2 + ((v - 0.35 - sy1) * 0.9) ** 2));
      const w2 = exp(-(((u - 0.5 + sx2) * 1.6) ** 2 + ((v - 0.7 + sy2) * 0.9) ** 2));
      const w3 = exp(-(((u - 0.5 - sx3) * 1.9) ** 2 + ((v - 0.5 - sy3) * 1.1) ** 2));
      hsv(hueB - 0.1 * w2 + 0.05 * w1 + 0.06 * w3, 0.5, 0.17 + 0.14 * w1 + 0.12 * w2 + 0.1 * w3, bg);
      const halo = 0.2 * hz[idx], a = A[idx], e = E[idx];
      fr_[idx * 3] = (bg[0] + hl[0] * halo) * (1 - a) + PR[idx] + e;
      fr_[idx * 3 + 1] = (bg[1] + hl[1] * halo) * (1 - a) + PG[idx] + e;
      fr_[idx * 3 + 2] = (bg[2] + hl[2] * halo) * (1 - a) + PB[idx] + e;
    }
  }

  // ---- the twenty outer nodes glint when lambda is near 1
  const near = sm(0.25, 0.95, exp(-(((lam - 1) / 0.04) ** 2)));
  if (near > 0.02) {
    for (let n = 0; n < OUTER.length; n++) {
      const nd = OUTER[n];
      const pvx = exx * nd[0] + exy * nd[1] + exz * nd[2];
      const pvy = eyx * nd[0] + eyy * nd[1] + eyz * nd[2];
      const pvz = ezx * nd[0] + ezy * nd[1] + ezz * nd[2];
      const zc = pvz + DCAM;
      if (zc < 0.5) continue;
      const sx = cx + f * pvx / zc - 0.5, sy = cy + f * pvy / zc - 0.5;
      if (sx < -6 || sx > W + 5 || sy < -6 || sy > H + 5) continue;
      const dn = sqrt(pvx * pvx + pvy * pvy + zc * zc);
      const dd = D[cl(Math.round(sy), 0, H - 1) * W + cl(Math.round(sx), 0, W - 1)];
      let g0 = near * 0.7;
      if (dd >= 0 && dd < dn - 0.2) g0 *= 0.35;
      const rad = 1.1 + 1.5 * near;
      const x0 = max(0, floor(sx - 6)), x1 = min(W - 1, floor(sx + 6)), y0 = max(0, floor(sy - 6)), y1 = min(H - 1, floor(sy + 6));
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const d2 = ((xx - sx) ** 2 + (yy - sy) ** 2) / (rad * rad);
        if (d2 > 6) continue;
        const w = g0 * exp(-d2);
        const q = (yy * W + xx) * 3;
        fr_[q] += w * 0.9; fr_[q + 1] += w * 0.95; fr_[q + 2] += w;
      }
    }
  }
  for (let i = 0; i < N; i++) display.setPixel(i % W, (i / W) | 0, knee(fr_[i * 3]), knee(fr_[i * 3 + 1]), knee(fr_[i * 3 + 2]));
}

// a soft knee: linear to 0.72, then rolling off toward 1, to an 8 bit value
function knee(v) {
  if (v <= 0) return 0;
  if (v > 0.72) {
    const u = (v - 0.72) / 0.28;
    v = min(1, (0.72 + 0.28 * (u / (1 + u))) * 1.12);
  }
  return (v * 255 + 0.5) | 0;
}

// box blur of radius r along x then y, edges clamped
function blur(a, tmp, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[o + cl(k, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[o + x] = s / n;
      s += a[o + min(W - 1, x + r + 1)] - a[o + max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[cl(k, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      a[y * W + x] = s / n;
      s += tmp[min(H - 1, y + r + 1) * W + x] - tmp[max(0, y - r) * W + x];
    }
  }
}
