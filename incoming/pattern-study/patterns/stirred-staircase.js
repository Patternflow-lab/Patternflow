// ===== Patternflow pattern =====
// Title:   Stirred Staircase
// Family:  stratified
// Idea:    A smooth stratification climbs the panel and wherever a patch of stirring flattens it a mixed layer is left between two sharp bright steps, because a steep gradient mixes less than a gentle one, so the layers tilt, pinch out as lenses and merge into thicker ones as they rise.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the layering of a stirred stratified fluid, where the buoyancy flux first grows and then falls as the gradient steepens, so a smooth gradient sharpens into a staircase and the layers coarsen by merging (Phillips 1972, Posmentier 1977, Balmforth, Llewellyn Smith and Young 1998, all from memory), the upwelling-diffusion balance of the deep thermocline (Munk 1966, from memory), the thermohaline staircases seen in CTD casts (Schmitt and others, 1980s, from memory), original drawing, pattern round 287
// Round:   287
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rise=1.7..4, Stirring=-1..1, Swell=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis, the sum of the channels staying put. At 0 a layer runs from ink blue at its top through cobalt and turquoise to sea foam at its foot, the steps between layers are lit aqua and the dye tints the layers a tenth of a turn either way.
// Knob 2: Rise. How fast the water climbs, 1.7 to 4 and opening at 2. The model's upwelling is 0.4 x Rise rows per model second and the model runs 1.6 times faster than the panel, so the layers climb 1.09 LED a second at 1.7, 1.28 at the opening and 2.56 at 4. A slow swing of the speed, between a third and 1.7 times, rides on top. Faster water makes thicker layers, since a layer is as thick as the water climbs between two births at the foot.
// Knob 3: Stirring. How often a patch of the water is stirred flat, -1 to 1 and opening at 0. The rate is 0.07 x 4^Stirring a model second, 0.028 a second on the panel at -1 (one patch every 36 s), 0.11 at the opening (every 9 s) and 0.45 at 1 (every 2.2 s). A patch is an oval 16 to 48 LED wide and 6 to 16 rows tall (one in five wider and taller, 44 to 64 and 14 to 24) that is stirred for 2 to 4 s. At 1 the lenses crowd and cut each other, at -1 the layers climb as one flat stack with an odd lens now and then.
// Knob 4: Swell. How far a train of internal waves heaves the picture up and down, -1 to 1 and opening at 0.06. Three waves of different length and speed add to at most 1.43 x (0.6 + (Swell + 1)^2.5) rows: 0.9 rows at -1, 2.5 at the opening and 9 at 1. Two slow tilts of 4.5 and 3 rows, which no knob reaches, come on top, so the whole stack leans and straightens over a minute or two.
//
// The model. A column of water 128 rows tall and 32 cells across (a cell is 2 LED wide), periodic sideways, holds a buoyancy b that grows upward and a dye a that the water carries. Water climbs at a speed w, and both are mixed by one diffusivity that depends on the local gradient G = b_z of the buoyancy: b_t = -w b_z + (K b_z)_z - 1 b_zzzz + 0.15 b_xx, a_t = -w a_z + (K a_z)_z + 0.15 a_xx. K is 20 / (1 + G^4) rows^2 per second, so the flux K G climbs with the gradient up to G = 0.76 and falls beyond it. The water enters at the foot with G = 2, well past 0.76, so a smooth profile is unstable there: bumps grow into flat layers (G near 0, mixed hard) between thin steps (G peaking at 5 to 9, hardly mixed at all) and the steps sharpen as the layers on either side flatten. After a few minutes a column holds 7 to 10 steps 12 to 30 rows apart, and about 6 rows in 10 sit in a mixed layer with G under 0.5. The fourth-order term sets the thinnest layer the flux law will pick, about 5 rows.
// Patches of stirring come at random, ovals where K is 30 whatever the gradient. A patch flattens a lens of water and leaves a step round it, the smaller patches a few rows tall, and the lens then climbs with the rest and sharpens. It pinches out sideways where its step fades into the smooth water, and it merges into the layer above or below when its step runs into theirs, since steps rise at slightly different speeds. Layers that leave through the top simply leave.
// The water that arrives at the foot has its isopycnals heaved by five waves, each up to 2 rows tall with a period of 6 to 21 model seconds and a strength that swells and fades on its own, and the dye arrives as a random mix of four slow sines between 0 and 1, so no two layers are born alike. The colour of a point is the buoyancy anomaly b - (2 z + b_ref), the part of b that a smooth profile would not have, through tanh(1.6 anomaly / 18) into the ramp, so that every layer is a gradient from bright at its foot to dark at its top and every step is a jump back up. The dye turns the hue by a tenth of a turn either way and each step is brightened by up to 1.8 where G passes 6.
// Not physics, drawn for the eye: the dye, which stands for nothing in the water but its mixing; the heave of the picture by the waves and the two tilts, applied when the model is read out and fading to nothing at the floor and at the top over 26 and 14 rows; the tint of the whole water, which wanders by up to 0.11 of a turn and 7 percent of the light over some minutes; the mottling of the lenses while they are being stirred; the brightened steps; the speed-up, 1.6 model seconds to a second; the colour ramp and its dimming to 0.36; and the first field, a staircase of 9 to 31 row plates that the model has already stirred for 16 model seconds at eight times the patch rate when the first frame is drawn. The water of the model is neither compressible nor salty, and nothing in it flows sideways: the lenses lean because the waves read the stack out at a slant, not because water moved.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, min, max, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const mx = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + (b - a) * Math.random();

const NX = 32, NZ = 128;      // model cells: 2 LED wide, 1 LED tall, periodic across
const NC = NX * NZ;
const K0 = 20;                // mixing of a gentle gradient, rows^2 per second
const EPS = 1;                // hyperdiffusion that picks the thinnest layer
const HX = 0.15;              // mixing along the layers
const KS = 30;                // mixing inside a stirred patch
const GIN = 2;                // gradient of the water that comes in at the foot
const MD = 0.0125;            // model step in seconds
const SPD = 1.6;              // model seconds per second on the panel
const DIM = 0.36;             // overall level of the colours
const DYE_HUE = 0.2;          // turns of hue that the dye can add

// ---- colour ramp, 256 entries: ink blue, cobalt, turquoise, sea foam, pale ice
const STOPS = [[0, 0.14, 0.10, 0.46], [0.3, 0.10, 0.30, 0.86], [0.55, 0.06, 0.70, 0.84], [0.8, 0.30, 0.92, 0.80], [1, 0.62, 0.98, 0.90]];
const LUT = new Float32Array(256 * 3);
(function build() {
  for (let n = 0; n < 256; n++) {
    const t = n / 255;
    let j = 1;
    while (j < STOPS.length - 1 && t > STOPS[j][0]) j++;
    const a = STOPS[j - 1], b = STOPS[j], f = (t - a[0]) / (b[0] - a[0]);
    LUT[n * 3] = DIM * mx(a[1], b[1], f); LUT[n * 3 + 1] = DIM * mx(a[2], b[2], f); LUT[n * 3 + 2] = DIM * mx(a[3], b[3], f);
  }
})();

export function setup(params) {
  const S = {
    t: 0, tw: 0, acc: 0, first: true, k: null, w: 1, rate: 0.07, swell: 1.6, hue: 0,
    b: new Float64Array(NC), nb: new Float64Array(NC), F: new Float64Array(NC), sw: new Float32Array(NC),
    a: new Float64Array(NC), na: new Float64Array(NC), Fa: new Float64Array(NC), dye: [],
    beta: new Float32Array(NC), gr: new Float32Array(NC),
    bref: 0, n: 0, am: 1, wm: 1, p1: rnd(0, TAU), p2: rnd(0, TAU), p3: rnd(0, TAU), p4: rnd(0, TAU), patches: [], nextP: 4, waves: [],
  };
  for (let k = 0; k < 5; k++) {
    S.waves.push({ kx: (1 + floor(rnd(0, 2))) * TAU / NX * (Math.random() < 0.5 ? 1 : -1), om: rnd(0.3, 1.1), ph: rnd(0, TAU), a: rnd(0.4, 1) * 4.4 / 2.2, ma: rnd(0.012, 0.045), mp: rnd(0, TAU) });
  }
  for (let k = 0; k < 4; k++) S.dye.push({ kx: floor(rnd(0, 3)) * TAU / NX * (Math.random() < 0.5 ? 1 : -1), om: rnd(0.05, 0.2), ph: rnd(0, TAU), a: rnd(0.14, 0.26) });
  params.s = S;
}

function inflow(S, i, t) {
  let h = 0;
  for (const w of S.waves) h += w.a * (0.55 + 0.45 * sin(w.ma * t + w.mp)) * sin(w.kx * i - w.om * t + w.ph);
  return h * S.am;
}

function dyeIn(S, i, t) {
  let v = 0.5;
  for (const w of S.dye) v += w.a * sin(w.kx * i + w.om * t + w.ph);
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// the first field: a staircase of plates of 9 to 31 rows, their steps wandering sideways
function initField(S) {
  const b = S.b;
  const ifs = [];
  let z = rnd(2, 10);
  for (; z < NZ - 8; z += rnd(9, 31)) {
    ifs.push({ z, p1: rnd(0, TAU), p2: rnd(0, TAU), a1: rnd(1, 4), a2: rnd(0.5, 2), k1: 1 + floor(rnd(0, 2)), k2: 2 + floor(rnd(0, 2)) });
  }
  const zs = new Float64Array(ifs.length + 2);
  const dv = [];
  for (let q = 0; q <= ifs.length; q++) dv.push(rnd(0.15, 0.85));
  for (let i = 0; i < NX; i++) {
    zs[0] = 0;
    for (let q = 0; q < ifs.length; q++) {
      const f = ifs[q];
      zs[q + 1] = f.z + f.a1 * sin(TAU * f.k1 * i / NX + f.p1) + f.a2 * sin(TAU * f.k2 * i / NX + f.p2);
      if (zs[q + 1] < zs[q] + 4) zs[q + 1] = zs[q] + 4;
    }
    zs[ifs.length + 1] = NZ;
    let q = 0;
    for (let j = 0; j < NZ; j++) {
      while (q < ifs.length && j >= zs[q + 1]) q++;
      const z0 = zs[q], z1 = min(NZ, zs[q + 1]);
      b[j * NX + i] = GIN * (0.5 * (z0 + z1 - 1)) + 0.15 * (Math.random() - 0.5);
      S.a[j * NX + i] = dv[q];
    }
  }
  S.bref = 0;
}

function newPatch(S) {
  const big = Math.random() < 0.22;
  S.patches.push({ xc: rnd(0, NX), zc: rnd(8, NZ - 10), lx: big ? rnd(11, 16) : rnd(4, 12), lz: big ? rnd(7, 12) : rnd(3, 8), age: 0, life: rnd(3, 7) });
}

function buildWindow(S) {
  const sw = S.sw;
  sw.fill(0);
  for (const p of S.patches) {
    const env = min(1, 2.2 * sin(PI * min(1, p.age / p.life)));
    if (env <= 0) continue;
    const x0 = floor(p.xc - p.lx * 1.3), x1 = Math.ceil(p.xc + p.lx * 1.3);
    const z0 = max(0, floor(p.zc - p.lz * 1.3)), z1 = min(NZ - 1, Math.ceil(p.zc + p.lz * 1.3));
    for (let j = z0; j <= z1; j++) {
      const dz = (j - p.zc) / p.lz;
      for (let ii = x0; ii <= x1; ii++) {
        const dx = (ii + 0.5 - p.xc) / p.lx, r = sqrt(dx * dx + dz * dz);
        if (r >= 1) continue;
        let s = r < 0.3 ? 1 : 1 - (r - 0.3) / 0.7;
        s = s * s * (3 - 2 * s) * env;
        const k = j * NX + (((ii % NX) + NX) % NX);
        if (s > sw[k]) sw[k] = s;
      }
    }
  }
}

function stepModel(S) {
  S.am = 1 + 0.5 * sin(0.031 * S.t + S.p1) + 0.3 * sin(0.0173 * S.t + S.p2);
  S.wm = 1 + 0.32 * sin(0.0237 * S.t + S.p3) + 0.22 * sin(0.0131 * S.t + S.p4) + 0.12 * sin(0.057 * S.t + S.p1);
  const b = S.b, nb = S.nb, F = S.F, sw = S.sw, w = S.w * S.wm;
  const a = S.a, na = S.na, Fa = S.Fa;
  for (let j = 0; j < NZ - 1; j++) {
    const o = j * NX;
    for (let i = 0; i < NX; i++) {
      const k = o + i, G = b[k + NX] - b[k], g2 = G * G, s = sw[k];
      const Ke = K0 / (1 + g2 * g2) * (1 - s) + KS * s;
      F[k] = Ke * G;
      Fa[k] = Ke * (a[k + NX] - a[k]);
    }
  }
  const to = (NZ - 1) * NX;
  for (let i = 0; i < NX; i++) { F[to + i] = F[to - NX + i]; Fa[to + i] = Fa[to - NX + i]; }
  const dt = MD;
  for (let j = 1; j < NZ; j++) {
    const o = j * NX;
    for (let i = 0; i < NX; i++) {
      const k = o + i;
      let h = 0;
      if (j >= 2) {
        // past the top the field is carried on along its last slope
        const b1 = j + 1 < NZ ? b[k + NX] : 2 * b[k] - b[k - NX];
        const b2 = j + 2 < NZ ? b[k + 2 * NX] : j + 1 < NZ ? 2 * b[k + NX] - b[k] : 3 * b[k] - 2 * b[k - NX];
        h = -EPS * (b2 - 4 * b1 + 6 * b[k] - 4 * b[k - NX] + b[k - 2 * NX]);
      }
      const il = i === 0 ? k + NX - 1 : k - 1, ir = i === NX - 1 ? k - NX + 1 : k + 1;
      nb[k] = b[k] + dt * (-w * (b[k] - b[k - NX]) + F[k] - F[k - NX] + h + HX * (b[il] + b[ir] - 2 * b[k]));
      na[k] = a[k] + dt * (-w * (a[k] - a[k - NX]) + Fa[k] - Fa[k - NX] + HX * (a[il] + a[ir] - 2 * a[k]));
    }
  }
  S.t += dt;
  S.bref -= GIN * w * dt;
  for (let i = 0; i < NX; i++) { nb[i] = S.bref - GIN * inflow(S, i, S.t); na[i] = dyeIn(S, i, S.t); }
  S.b = nb; S.nb = b; S.a = na; S.na = a;
}

function advance(S, d) {
  S.acc += d * SPD;
  while (S.acc >= MD) {
    S.acc -= MD;
    S.nextP -= MD;
    if (S.nextP <= 0) { newPatch(S); S.nextP = -log(1 - Math.random()) / S.rate; }
    for (let q = S.patches.length - 1; q >= 0; q--) { const p = S.patches[q]; p.age += MD; if (p.age > p.life) S.patches.splice(q, 1); }
    if ((S.n++ & 3) === 0) buildWindow(S);
    stepModel(S);
  }
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const w = 0.4 * cl(K[1], 1.7, 4), rate = 0.07 * Math.pow(4, cl(K[2], -1, 1)), sw = 0.6 + Math.pow(cl(K[3], -1, 1) + 1, 2.5);
  const a = jump ? 1 : 1 - exp(-d / 0.6);
  S.w += (w - S.w) * a;
  S.rate += (rate - S.rate) * a;
  S.swell += (sw - S.swell) * (jump ? 1 : 1 - exp(-d / 0.25));
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) {
    applyKnobs(S, true, 0);
    initField(S);
    const rate = S.rate;
    S.rate = rate * 8;
    S.nextP = 0.2;
    advance(S, 10);
    S.rate = rate;
    S.nextP = rnd(0.5, 1.5 / rate);
    S.first = false;
    S.acc = 0;
  } else applyKnobs(S, false, d);
  S.tw += d;
  advance(S, d);
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const b = S.b, beta = S.beta, gr = S.gr, bref = S.bref, tw = S.tw;
  const BS = 18;
  for (let j = 0; j < NZ; j++) {
    const o = j * NX, base = GIN * j + bref;
    for (let i = 0; i < NX; i++) {
      const k = o + i;
      beta[k] = (b[k] - base) / BS;
      gr[k] = j < NZ - 1 ? b[k + NX] - b[k] : 0;
    }
  }
  // the tint of the whole water wanders a little, as the light and the turbidity do
  const tint = 0.065 * sin(0.043 * tw + 1.3) + 0.045 * sin(0.0171 * tw + 4), lite = 1 + 0.07 * sin(0.029 * tw + 0.7);
  // one hue rotation about the grey axis for each of 65 values of the dye
  const MT = S.mt || (S.mt = new Float32Array(65 * 7));
  for (let q = 0; q <= 64; q++) {
    const ang = (S.hue + tint + (q / 64 - 0.5) * DYE_HUE) * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3), o = q * 7;
    MT[o] = c + kk; MT[o + 1] = kk - hh; MT[o + 2] = kk + hh; MT[o + 3] = kk + hh; MT[o + 4] = kk - hh; MT[o + 5] = kk - hh; MT[o + 6] = kk + hh;
  }
  const dyeA = S.a, sws = S.sw;
  const A = S.swell;
  for (let y = 0; y < H; y++) {
    const z0 = NZ - 1 - y;
    // the heave dies out toward the floor and the top, so the picture never runs off the model
    const e1 = cl(z0 / 26, 0, 1), e2 = cl(y / 14, 0, 1), tp = e1 * e1 * (3 - 2 * e1) * e2 * e2 * (3 - 2 * e2);
    for (let x = 0; x < W; x++) {
      const zeta = 4.5 * sin(0.048 * x + 0.09 * tw + 0.5 + 0.055 * z0) + 3 * sin(0.083 * x - 0.07 * tw + 2 - 0.045 * z0) + A * (0.5 * sin(0.137 * x + 0.11 * z0 - 0.55 * tw + 1) + 0.33 * sin(0.23 * x - 0.07 * z0 + 0.8 * tw) + 0.6 * sin(0.065 * x + 0.045 * z0 - 0.3 * tw + 2));
      const z = cl(z0 + zeta * tp, 0, NZ - 1.001), j = z | 0, fz = z - j;
      const fx = (x + 0.5) / 2 - 0.5, i0 = floor(fx), fr = fx - i0;
      const ia = ((i0 % NX) + NX) % NX, ib = ia === NX - 1 ? 0 : ia + 1;
      const k0 = j * NX, k1 = k0 + NX;
      const u = (beta[k0 + ia] * (1 - fr) + beta[k0 + ib] * fr) * (1 - fz) + (beta[k1 + ia] * (1 - fr) + beta[k1 + ib] * fr) * fz;
      const g = (gr[k0 + ia] * (1 - fr) + gr[k0 + ib] * fr) * (1 - fz) + (gr[k1 + ia] * (1 - fr) + gr[k1 + ib] * fr) * fz;
      const dv = (dyeA[k0 + ia] * (1 - fr) + dyeA[k0 + ib] * fr) * (1 - fz) + (dyeA[k1 + ia] * (1 - fr) + dyeA[k1 + ib] * fr) * fz;
      const n = ((0.5 + 0.5 * tanh(1.6 * u)) * 255 + 0.5) | 0;
      let hl = lite * (1 + 0.8 * (g > 6 ? 1 : g < 0 ? 0 : g / 6));
      const sv = sws[k0 + (fr < 0.5 ? ia : ib)];
      // a patch that is being stirred boils: soft mottling that fades as it settles into a layer
      if (sv > 0.02) hl *= 1 + 0.4 * sv * sin(0.27 * x + 0.19 * z0 + 2.1 * tw) * sin(0.17 * x - 0.23 * z0 - 1.6 * tw + 1);
      const r = LUT[n * 3] * hl, gg = LUT[n * 3 + 1] * hl, bb = LUT[n * 3 + 2] * hl;
      const mo = ((dv < 0 ? 0 : dv > 1 ? 64 : dv * 64 + 0.5) | 0) * 7;
      const m00 = MT[mo], m01 = MT[mo + 1], m02 = MT[mo + 2], m10 = MT[mo + 3], m12 = MT[mo + 4], m20 = MT[mo + 5], m21 = MT[mo + 6];
      let R = m00 * r + m01 * gg + m02 * bb, G = m10 * r + m00 * gg + m12 * bb, B = m20 * r + m21 * gg + m00 * bb;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
