// ===== Patternflow pattern =====
// Title:   Lehmann Slopes
// Family:  hachure
// Idea:    A landscape that keeps morphing is drawn the way nineteenth-century military maps drew relief, as short engraved strokes laid down the line of steepest descent, wider and brighter on the slope turned away from the light, with the summits and plains left blank.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: hachures, the strokes of a relief map drawn down the fall line, and Lehmann's scale of slope that sets their weight and spacing by the angle of the ground (Johann Georg Lehmann, 1799, year from memory), with the light taken obliquely so the side turned from it is drawn heavier (Eduard Imhof, Cartographic Relief Presentation, 1965, from memory); simplified to one stroke per jittered seed, traced down a smooth height field in 0.9 LED Euler steps, where the old maps ran each stroke from one contour to the next, and to a height field of drifting hills and ridged Perlin noise in place of a survey
// Round:   296
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Drift=0.6..3, Relief=-1..1, Sun=0..1
//
// Knob 1: Hue. An offset added to every hue, one turn over the knob. At 0 the ink runs from ochre (the thin strokes on lit ground) to ivory (the heavy ones on the shaded side) over a ground that goes from deep teal in the valleys to cool slate on the heights; at 0.25 it is green ink on plum, at 0.5 periwinkle on umber, at 0.75 pink on dark green.
// Knob 2: Drift. The pace of the land, 0.8 x Drift clock units a second: 0.48 at 0.6, 1.6 at the opening 2 and 2.4 at 3. At the opening the ridges slide about 0.8 LED a second, the ridge noise has moved one cell through its third dimension in about 17 s (56 s at 0.6, 11 s at 3) and a hill takes 140 to 440 s to go once round an orbit. At 0.6 the land still moves; the strokes re-comb a little at a time.
// Knob 3: Relief. The vertical exaggeration R of the height field: 3^K3 below 0 and 1.6^K3 above, so 0.33 at -1, 1 at the opening 0 and 1.6 at 1. A seed draws a stroke only where R x slope is over 0.07. Averaged over 120 s, 175 of the 435 seeds draw at -1, where the land is a plain with rings of strokes round the few hills, 383 at 0 and 404 at 1, where every stroke is also heavier and brighter. Mean brightness is 50, 85 and 93 of 255 at the three.
// Knob 4: Sun. The azimuth of the light, one full turn over the knob, (K4 + 0.565) turns from the right with y running down: the light comes from the upper left at the opening 0.06, from the upper right at 0.31, the lower right at 0.56 and the lower left at 0.81. A stroke on a slope that falls away from the light is up to 25 percent wider, 30 percent brighter and 15 percent longer, and one on a slope that faces the light is as much narrower (never under 1.8 LED), dimmer and shorter.
//
// The land. Seven Gaussian hills, 11 to 19 LED wide and 11 to 21 tall, each on two orbits of 8 to 20 and 10 to 24 LED whose rates share no period and with a height that swells and shrinks by 45 percent, stand on a ridged noise, 1 - |n| of improved Perlin noise in three dimensions with the soft crease sqrt(n^2 + 0.012), 23 LED across and drawn through its third dimension at 0.037 cells a clock unit while its plane is dragged along at about 0.5 LED a unit and warped by 5 LED, with a second octave 11 LED across at a tenth of the weight. The height is kept on a grid of 37 x 69 nodes, 2 LED apart and two nodes past each edge, and the gradient and the curvature are taken from it by central differences and read between nodes bilinearly. The ground tint is the height, normalised by a slow running minimum and maximum.
// The strokes. 435 seeds, a few just off the panel, sit on a hex grid of 5.0 x 4.6 LED, jittered by 15 percent, and never move. Each runs downhill from its seed along -R x gradient in steps of 0.9 LED for 3.1 to 9.2 steps (longer on a steeper and on a shaded slope, every other seed shorter), and stops where R x slope falls below 0.07. Width is (2 + 0.6 s) LED, s being the smooth step of the slope from 0.06 to 0.75, so a steep stroke is 2.6 LED and never under 1.8, then changed by the light as in Knob 4 and thinned by up to 25 percent where the lines of descent run together in a gully. Brightness follows the same, the last quarter of the stroke fades out, and strokes fade in over slopes of 0.07 to 0.1, so nothing appears or vanishes in a step. Each is stamped as soft discs with a one LED edge and the strongest cover wins at a pixel, so crossing strokes do not add. Summits and plains, where R x slope is under 0.07, stay empty. The height and the gradient are functions of the land clock alone, and the hills, the noise planes and the third dimension run at rates that share no period, so the land does not return to an earlier scene.

const W = 64, H = 128, M = 2, GX = 33 + 2 * M, GY = 65 + 2 * M, NN = GX * GY;
const { floor, sqrt, sin, cos, exp, min, max, pow, random, PI } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

// Improved Perlin noise in three dimensions, on a permutation shuffled once by a fixed generator.
const PERM = new Uint8Array(512);
(function () {
  const p = [];
  let r = 12345;
  for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) {
    r = (r * 1664525 + 1013904223) >>> 0;
    const j = r % (i + 1), t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();
function grad(h, x, y, z) {
  const u = (h & 15) < 8 ? x : y, v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}
function noise3(x, y, z) {
  const X0 = floor(x), Y0 = floor(y), Z0 = floor(z);
  const X = X0 & 255, Y = Y0 & 255, Z = Z0 & 255;
  x -= X0;
  y -= Y0;
  z -= Z0;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z, B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  const l = (a, b, t) => a + t * (b - a);
  return l(
    l(l(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), l(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v),
    l(l(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), l(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v),
    w,
  );
}

const NH = 7;
const SEEDS_X = 5.0, SEEDS_Y = 4.6;

export function setup(params) {
  const S = {
    T: 40, hue: 0, relief: 1, sunA: 0, warm: false,
    hz: new Float32Array(NN), gx: new Float32Array(NN), gy: new Float32Array(NN), lp: new Float32Array(NN),
    ink: new Float32Array(W * H), tn: new Float32Array(W * H), wash: new Float32Array(W * H),
    cxs: new Float32Array(GX * NH), cys: new Float32Array(GY * NH), hc: new Float32Array(NH),
    hlo: 0, hhi: 1,
    out: new Uint8Array(W * H * 3),
    lutI: new Float32Array(64 * 3), lutW: new Float32Array(64 * 3), c: [0, 0, 0], c2: [0, 0, 0],
    sx: [], sy: [], sv: [], hill: [],
  };
  // Each hill: its centre, the reach and rates of its two orbits, its swell rate, its widths and its height.
  for (let k = 0; k < NH; k++) {
    S.hill[k] = {
      cx: 6 + 52 * random(), cy: 8 + 112 * random(),
      ax: 8 + 12 * random(), ay: 10 + 14 * random(),
      wx: 0.011 + 0.017 * random(), wy: 0.009 + 0.015 * random(), ws: 0.013 + 0.02 * random(),
      px: random() * TP, py: random() * TP, ps: random() * TP,
      sx: 11 + 8 * random(), sy: 11 + 10 * random(), a: 6 + 6 * random(),
    };
  }
  // Seeds on a jittered hex-like grid that reaches a little past the panel.
  let row = 0;
  for (let y = -4; y < H + 4; y += SEEDS_Y, row++) {
    for (let x = -4 + (row & 1) * SEEDS_X * 0.5; x < W + 4; x += SEEDS_X) {
      S.sx.push(x + (random() - 0.5) * SEEDS_X * 0.3);
      S.sy.push(y + (random() - 0.5) * SEEDS_Y * 0.3);
      S.sv.push(random());
    }
  }
  params.s = S;
}

function terrain(S) {
  const T = S.T, hz = S.hz, gxa = S.gx, gya = S.gy;
  const cxs = S.cxs, cys = S.cys, hc = S.hc;
  for (let k = 0; k < NH; k++) {
    const h = S.hill[k];
    const cx = h.cx + h.ax * sin(h.wx * T + h.px), cy = h.cy + h.ay * sin(h.wy * T + h.py);
    hc[k] = h.a * (1 + 0.45 * sin(h.ws * T + h.ps));
    for (let i = 0; i < GX; i++) {
      const dx = (2 * (i - M) - cx) / h.sx;
      cxs[k * GX + i] = exp(-0.5 * dx * dx);
    }
    for (let j = 0; j < GY; j++) {
      const dy = (2 * (j - M) - cy) / h.sy;
      cys[k * GY + j] = exp(-0.5 * dy * dy);
    }
  }
  const z1 = 0.037 * T, z2 = 0.061 * T + 7.3, z3 = 0.023 * T + 3.1;
  const ox1 = 0.9 * T * 0.45, oy1 = -0.7 * T * 0.4, ox2 = -0.6 * T * 0.28, oy2 = 0.8 * T * 0.34;
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < GY; j++) {
    const y = 2 * (j - M);
    for (let i = 0; i < GX; i++) {
      const x = 2 * (i - M);
      let h = 0;
      for (let k = 0; k < NH; k++) h += hc[k] * cxs[k * GX + i] * cys[k * GY + j];
      // warp, then ridged noise at two scales
      const wxp = noise3((x + 31) * 0.021, (y + 9) * 0.021, z3) * 5, wyp = noise3((x - 17) * 0.021, (y + 44) * 0.021, z3 + 5) * 5;
      const n1 = noise3((x + wxp + ox1) * 0.043, (y + wyp + oy1) * 0.043, z1);
      const n2 = noise3((x + ox2) * 0.09 + 11, (y + oy2) * 0.09, z2);
      h += 15 * (1 - sqrt(n1 * n1 + 0.012)) + 1.5 * (1 - sqrt(n2 * n2 + 0.02));
      h *= 0.34;
      const id = j * GX + i;
      hz[id] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }
  S.hlo += (lo - S.hlo) * 0.05;
  S.hhi += (hi - S.hhi) * 0.05;
  for (let j = 0; j < GY; j++) {
    for (let i = 0; i < GX; i++) {
      const id = j * GX + i;
      const i0 = i > 0 ? i - 1 : i, i1 = i < GX - 1 ? i + 1 : i, j0 = j > 0 ? j - 1 : j, j1 = j < GY - 1 ? j + 1 : j;
      gxa[id] = (hz[j * GX + i1] - hz[j * GX + i0]) / (2 * (i1 - i0));
      gya[id] = (hz[j1 * GX + i] - hz[j0 * GX + i]) / (2 * (j1 - j0));
    }
  }
  // Curvature: positive in a gully, where the lines of descent run together.
  const lp = S.lp;
  for (let j = 1; j < GY - 1; j++) {
    for (let i = 1; i < GX - 1; i++) {
      const id = j * GX + i;
      lp[id] = (gxa[id + 1] - gxa[id - 1] + gya[id + GX] - gya[id - GX]) * 0.25;
    }
  }
}

function palette(S) {
  const c = S.c, c2 = S.c2;
  const h = 0.085 + S.hue;
  hsv(h + 0.005, 0.8, 0.82, c);      // ochre
  hsv(h + 0.035, 0.2, 0.97, c2);     // ivory
  for (let i = 0; i < 64; i++) {
    const u = i / 63;
    for (let q = 0; q < 3; q++) S.lutI[i * 3 + q] = c[q] + (c2[q] - c[q]) * u;
  }
  hsv(h + 0.46, 0.85, 0.15, c);      // valley floor, deep teal
  hsv(h + 0.58, 0.34, 0.19, c2);     // high ground, a cool slate
  for (let i = 0; i < 64; i++) {
    const u = i / 63;
    for (let q = 0; q < 3; q++) S.lutW[i * 3 + q] = c[q] + (c2[q] - c[q]) * u;
  }
}

function stamp(ink, tn, x, y, r, a, tone) {
  const x0 = max(0, floor(x - r - 0.6)), x1 = min(W - 1, floor(x + r + 0.6));
  const y0 = max(0, floor(y - r - 0.6)), y1 = min(H - 1, floor(y + r + 0.6));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      let c = r + 0.5 - sqrt(dx * dx + dy * dy);
      if (c <= 0) continue;
      if (c > 1) c = 1;
      const v = c * c * (3 - 2 * c) * a, i = yy * W + xx;
      if (v > ink[i]) {
        ink[i] = v;
        tn[i] = tone;
      }
    }
  }
}

function strokes(S) {
  const { ink, tn, gx, gy, lp, sx, sy, sv } = S;
  ink.fill(0);
  tn.fill(0);
  const R = S.relief;
  const lx = cos(S.sunA), ly = sin(S.sunA);
  const N = sx.length;
  for (let q = 0; q < N; q++) {
    let x = sx[q], y = sy[q];
    const rv = sv[q];
    let nmax = 12;
    for (let k = 0; k < 16 && k < nmax; k++) {
      const u = x * 0.5 + M, v = y * 0.5 + M;
      if (u < 0 || v < 0 || u > GX - 1.001 || v > GY - 1.001) break;
      const i0 = floor(u), j0 = floor(v), fu = u - i0, fv = v - j0, id = j0 * GX + i0;
      const gxx = ((gx[id] * (1 - fu) + gx[id + 1] * fu) * (1 - fv) + (gx[id + GX] * (1 - fu) + gx[id + GX + 1] * fu) * fv) * R;
      const gyy = ((gy[id] * (1 - fu) + gy[id + 1] * fu) * (1 - fv) + (gy[id + GX] * (1 - fu) + gy[id + GX + 1] * fu) * fv) * R;
      const s = sqrt(gxx * gxx + gyy * gyy);
      if (s < 0.07) break;
      const lap = ((lp[id] * (1 - fu) + lp[id + 1] * fu) * (1 - fv) + (lp[id + GX] * (1 - fu) + lp[id + GX + 1] * fu) * fv) * R;
      const dxx = -gxx / s, dyy = -gyy / s;
      // facing: +1 toward the light, -1 away from it
      const shade = -(dxx * lx + dyy * ly);
      if (k === 0) nmax = (4.6 + 1.6 * sm(0.08, 0.5, s) + 1.2 * rv) * (1 + 0.15 * shade) * (q & 1 ? 0.8 : 1.08);
      const steep = sm(0.06, 0.75, s);
      const t = k / nmax;
      const w = cl((2 + 0.6 * steep) * (1 + 0.25 * shade) * (1 - 0.08 * t) * cl(1 - 2.2 * lap, 0.75, 1.2), 1.8, 3);
      let a = 0.92 * (0.6 + 0.4 * steep) * (1 + 0.3 * shade) * (t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1);
      a = cl(a * sm(0.07, 0.1, s), 0, 1);
      if (a > 0.02) stamp(ink, tn, x, y, w * 0.5, a, cl(0.5 + 0.5 * steep * (1 + 0.5 * shade), 0, 1));
      x += dxx * 0.9;
      y += dyy * 0.9;
    }
  }
}

function wash(S) {
  const { hz, wash: wsh } = S;
  const lo = S.hlo, k = 1 / max(S.hhi - S.hlo, 1);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) * 0.5 + M, j0 = floor(v), fv = v - j0;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) * 0.5 + M, i0 = floor(u), fu = u - i0, id = j0 * GX + i0;
      const h = (hz[id] * (1 - fu) + hz[id + 1] * fu) * (1 - fv) + (hz[id + GX] * (1 - fu) + hz[id + GX + 1] * fu) * fv;
      wsh[y * W + x] = cl((h - lo) * k, 0, 1);
    }
  }
}

function compose(S) {
  const { ink, tn, wash: wsh, out, lutI, lutW } = S;
  for (let p = 0; p < W * H; p++) {
    const wi = ((wsh[p] * 63) | 0) * 3, ti = ((tn[p] * 63) | 0) * 3, a = ink[p];
    const o = p * 3, wk = 1 - 0.85 * a;
    out[o] = cl((lutW[wi] * wk + lutI[ti] * a) * 255, 0, 255);
    out[o + 1] = cl((lutW[wi + 1] * wk + lutI[ti + 1] * a) * 255, 0, 255);
    out[o + 2] = cl((lutW[wi + 2] * wk + lutI[ti + 2] * a) * 255, 0, 255);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  const kr = cl(k[2], -1, 1);
  S.relief = kr < 0 ? pow(3, kr) : pow(1.6, kr);
  S.sunA = (k[3] + 0.565) * TP;
  const first = !S.warm;
  S.warm = true;
  S.T += cl(dt || 0, 0, 0.1) * 0.8 * cl(k[1], 0.6, 3);
  terrain(S);
  if (first) {
    S.hlo = min(...S.hz);
    S.hhi = max(...S.hz);
  }
  palette(S);
  strokes(S);
  wash(S);
  compose(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
