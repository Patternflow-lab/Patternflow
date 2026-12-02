// ===== Patternflow pattern =====
// Title:   Drumlin Swarm
// Family:  drumlin
// Idea:    The bed of an ice sheet seen from above in a time-lapse, the ice running from the top of the panel to the bottom, where a swarm of egg-shaped hills, each with a steep blunt end facing upstream and a tail tapering downstream, rises out of bare till, grows, slides down-ice, merges with a slower neighbour or is overridden and fades while new ones are born upstream and in every gap, with fine grooves running the whole length of the panel and bending round the hills, all raked by a low side sun in moss, sand and ice-blue shade.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: drumlins, the swarms of teardrop-shaped hills that an ice sheet moulds into its own bed (the word is from the Gaelic druim, a ridge, and was in print by about 1830, from memory), and the mega-scale glacial lineations that fast ice streams cut as long parallel grooves (Clark 1993, from memory); the picture of a bed bump that disturbs the sliding ice, so that the flow changes how till is carried and the bump grows or dies, follows the instability theory of Hindmarsh (1998) and Fowler (2000), both from memory; elongation that rises with ice speed follows the drumlin surveys of Clark and others (2009, from memory); the hills are drawn as eggs on a shaded relief, the drift, merging and overriding are my own rules and are not measured from any real field, pattern round 315
// Round:   315
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Ice=0.8..4, Wavelength=-1..1, Sun=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette once round the wheel about the grey axis, so the brightness stays put. At 0 the lit hills are moss-olive and sand with a touch of ochre on the crests, and the shade is pale ice-blue shading to grey-violet.
// Knob 2: Ice. 0.8 to 4, opening at 2. How fast the ice runs. The hills slide down the panel, grow and get overridden in proportion: a hill 30 LED long moves about 3 LED a second at 2, 1.2 at 0.8 and 6 at 4, and the ice renews the field as fast. Fast ice also draws the hills out, from aspect 2.0 at 0.8 to 3.05 at 4, and cuts the grooves deeper.
// Knob 3: Wavelength. -1 to 1, opening at 0. How big the hills are and how far apart: 30 x 2 ^ K3 LED long, so 15 LED at -1 for a dense swarm of small hills a few LED wide and 60 LED at 1 for a few big whalebacks, and the grooves widen with them. The hills already on the panel grow or shrink to the new size over about 6 s.
// Knob 4: Sun. 0 to 1, opening at 0.06. Where the low sun stands round the sky, 20 + 160 K4 degrees from the left by way of the top: at 0 a sun on the left raking across the flanks, at 0.5 a sun over the top that lights the steep blunt ends and leaves the tails dim, at 1 a sun on the right so every lit and shaded flank swaps. It drifts 15 degrees either side over 151 s whatever the knob says.
//
// The model. A list of hills, up to 130, each with a crest position, a length, an aspect ratio, a height and a speed. A hill is born as a seed of 12 percent of its final height wherever no other hill's footprint lies within 0.95 widths across and about a quarter of a length along, and grows logistically at 0.45 a second; four tries a step, at the upstream edge 40 times in 100 and anywhere else the rest. A hill slides down-ice at 3 x sqrt(30 / L) LED a second, so small ones run faster than big ones, times a random 0.8 to 1.25 of its own, with a lateral wander. When a faster small hill runs into the footprint of a slower one the small one is absorbed, fading in 2 s, and the big one is given 8 percent more length, up to 1.45 times, which relaxes back over 45 s. Each hill also lives 18 to 108 s and is then overridden, fading in 5 s, and one that has slid off the bottom is dropped. The ice factor Ice / 2 scales every rate together, and births go on in every gap, so the field stays full for as long as it runs. Before the first frame the model runs 2400 steps.
// The flow lines wander. A stream coordinate u = x - W(x, y, t), where W is three sines along y of 210, 120 and 77 LED, 2.4, 1.4 and 0.9 LED tall, each moving with its own period of 233, 151 and 97 s and swelling by up to 30 percent across the panel, so the ice fans a little. Hills sit at constant u and are turned to the local flow direction.
// What is drawn. Each hill is an egg: a half ellipse 0.36 L long upstream of the crest and 0.64 L long downstream, of half-width L / (2 aspect), narrowing to half of that at the tail tip, and 0.62 x its half-width high (a little more for small hills), raised to the power 1.5 so the stoss face is steep and the tail a long ramp. Heights add where hills overlap. The grooves are three sines across the flow of 7.2, 10.5 and 15.5 LED, each with a phase that wanders along the flow with periods of 47 to 171 LED. They scroll down-ice at 1.4 times the hill speed, and each is pushed away from a hill's axis by the hill's cross-flow slope, so it bends round it. Hill shading from a sun at 37 degrees of height, the relief drawn 0.9 times and the grooves 4.2 times as steep, with no cast shadows. Colour comes from the lit fraction: flat ground is full colour, a face turned from the sun fades to ice-blue and then to grey-violet, and a face turned to it takes a little cream. Elevation takes the lowland from sand to moss on the hills, and the highest sunlit crests towards ochre. Three slow fields over the panel, with periods of 97, 233, 113, 71, 187 and 151 s, wash the lowland between sand and ice-grey, set how mossy the hills are and lift or sink the whole level by 12 percent. The top channel is rolled off between 150 and 196 and never reaches 196. The panel raises saturation 1.62 times, so I take 42 percent of it out first.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, atan, min, max, PI, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rnd = () => Math.random();
const log2 = (v) => log(v) / log(2);

const DT = 1 / 30;
const V0 = 3.0;          // LED a second for a hill 30 LED long at ice factor 1
const L0 = 30;           // the opening hill length
const GR = 0.45;         // logistic growth rate of a hill, a second
const MAXH = 130;        // hills kept
const AMP = 0.62;        // height of a hill over its half-width
const ZS = 0.9;          // relief exaggeration in the shading
const GAIN = 0.84;       // overall level, so the mean sits under 140
const KNEE = 150;        // above this the top channel is rolled off towards CAP
const CAP = 196;         // no channel ever reaches this: the roll-off keeps the hue and approaches it
const DES = 0.58;        // the panel raises saturation 1.62 times, so take some out first
const GSPD = 1.4;        // grooves scroll this many times the hill speed
const GCS = 3.2;         // how far a groove is pushed from a hill's axis, LED a unit of slope
const GZ = 4.2;          // the grooves' slope counts this many times in the shading

// ---- palette, RGB 0..255, before the panel's saturation boost ----------------------
const SAND = [220, 192, 142];
const ICEG = [150, 172, 184];   // the ice-grey wash the lowland turns to in places
const MOSS = [124, 144, 68];
const OCHR = [196, 144, 64];
const SHAD = [132, 160, 184];    // pale ice-blue shade
const VIOL = [118, 110, 156];
const CREAM = [226, 206, 160];  // the lit flank of a hill takes a little of this

// ---- flow-line wander ---------------------------------------------------------------
const WA = [2.4, 1.4, 0.9];
const WP = [210, 120, 77];
const WT = [233, 151, 97];
const WX = [95, 70, 130];
// ---- grooves ------------------------------------------------------------------------
const GL = [7.2, 10.5, 15.5];
const GA = [0.2, 0.17, 0.14];
const GP1 = [133, 171, 97];
const GP2 = [61, 79, 47];

function knobsOf(kv) {
  const ice = cl(kv[1] === undefined ? 2 : kv[1], 0.8, 4);
  const size = cl(kv[2] === undefined ? 0 : kv[2], -1, 1);
  const sun = cl(kv[3] === undefined ? 0.06 : kv[3], 0, 1);
  return {
    hue: kv[0] || 0,
    ice,
    f: ice / 2,
    size,
    Ls: L0 * Math.pow(2, size),
    ar: 2.0 + 0.45 * log2(ice / 0.8),
    sun,
    ga: 0.6 + 0.4 * (log(ice / 0.8) / log(5)),
  };
}

function makeState(kv) {
  const S = {
    t: 0, frame: 0, scroll: 0, hills: [], kn: knobsOf(kv), hue: -99, rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    ph: [], Hh: new Float32Array(N), ks: null,
    sr: [new Float32Array(H), new Float32Array(H), new Float32Array(H)],
    rc: [new Float32Array(H), new Float32Array(H), new Float32Array(H)],
    cm: [new Float32Array(W), new Float32Array(W), new Float32Array(W)],
    gr: [new Float32Array(H), new Float32Array(H), new Float32Array(H)],
    ge: new Float32Array(H),
    mf: [new Float32Array(9 * 17), new Float32Array(9 * 17), new Float32Array(9 * 17)],
  };
  for (let i = 0; i < 24; i++) S.ph.push(rnd() * TAU);
  S.ks = [S.kn.size, S.kn.sun];
  // a first scatter of hills, then the model runs on for a while so the opening is a developed field
  for (let n = 0; n < 2400; n++) step(S, DT * max(S.kn.f, 1), S.kn);
  S.kn = knobsOf(kv);
  return S;
}

// ---- the hills -----------------------------------------------------------------------
function wdOf(h) { return max(1.6, h.L / (2 * h.ar)); }

function spawn(kn, y, u, rs) {
  const ra = 0.8 + 0.45 * rnd();
  const lt = kn.Ls * rs;
  return {
    u, y, rs, ra, rv: 0.8 + 0.45 * rnd(), Lt: lt, L: lt * 0.55, ar: kn.ar * ra, g: 0.12, boost: 1,
    life: 18 + 90 * rnd(), dead: 0, du: 0,
  };
}

function step(S, dtm, kn) {
  const hs = S.hills;
  S.frame++;
  const aR = 1 - exp(-dtm / 6);
  const aB = 1 - exp(-dtm / 45);
  for (let i = hs.length - 1; i >= 0; i--) {
    const h = hs[i];
    h.Lt += (kn.Ls * h.rs * h.boost - h.Lt) * aR;
    h.ar += (kn.ar * h.ra - h.ar) * aR;
    h.boost += (1 - h.boost) * aB;
    if (h.dead === 0) {
      h.g += GR * h.g * (1 - h.g) * dtm;
      h.life -= dtm;
      if (h.life <= 0) h.dead = 1;
    } else {
      h.g -= (h.dead === 1 ? 0.2 : 0.5) * dtm;
    }
    h.L = h.Lt * (0.55 + 0.45 * min(1, h.g));
    const v = V0 * sqrt(L0 / max(h.L, 10)) * h.rv * (1 - 0.2 * min(1, h.g));
    h.y += v * dtm;
    h.du += ((rnd() - 0.5) * 1.6 * sqrt(dtm) - h.du * 0.25 * dtm);
    h.u += h.du * dtm;
    if ((h.dead && h.g < 0.02) || h.y - 0.4 * h.L > H + 2 || h.u < -14 || h.u > W + 14) hs.splice(i, 1);
  }
  S.scroll += V0 * GSPD * dtm;

  // a faster small hill that runs into a slower big one is absorbed by it
  if (S.frame % 4 === 0) {
    for (let i = 0; i < hs.length; i++) {
      const a = hs[i];
      if (a.dead || a.g < 0.15) continue;
      for (let j = i + 1; j < hs.length; j++) {
        const b = hs[j];
        if (b.dead || b.g < 0.15) continue;
        const du = b.u - a.u, dy = b.y - a.y;
        if (abs(du) > 30 || abs(dy) > 60) continue;
        const ws = wdOf(a) + wdOf(b), ls = 0.25 * (a.L + b.L);
        const d = (du / (0.75 * ws)) * (du / (0.75 * ws)) + (dy / ls) * (dy / ls);
        if (d < 1) {
          const big = a.L * a.g >= b.L * b.g ? a : b, small = big === a ? b : a;
          small.dead = 2;
          big.boost = min(1.45, big.boost * 1.08);
        }
      }
    }
  }

  // births: at the upstream edge and in every gap
  const f = kn.f;
  for (let k = 0; k < 4; k++) {
    if (rnd() > min(1, 0.3 * f + 0.1) || hs.length >= MAXH) continue;
    const rs = 0.72 + 0.7 * Math.pow(rnd(), 1.3);
    const Lt = kn.Ls * rs;
    const wd = max(1.6, Lt / (2 * kn.ar));
    const u = -4 + (W + 8) * rnd();
    const y = rnd() < 0.4 ? -rnd() * 0.5 * Lt : -0.2 * Lt + (H + 0.4 * Lt) * rnd();
    let ok = true;
    for (let j = 0; j < hs.length; j++) {
      const b = hs[j];
      if (b.dead) continue;
      const du = u - b.u, dy = y - b.y;
      const ws = wd + wdOf({ L: b.Lt, ar: b.ar }), ls = 0.24 * (Lt + b.Lt);
      const dd = (du / (0.95 * ws)) * (du / (0.95 * ws)) + (dy / ls) * (dy / ls);
      if (dd < 1) { ok = false; break; }
    }
    if (!ok) continue;
    hs.push(spawn(kn, y, u, rs));
  }
}

// ---- Lab hooks -----------------------------------------------------------------------
export function setup(params) {
  params.S = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const S = params.S || (params.S = makeState(kv));
  const d = cl(dt || 0, 0, 0.1);
  const kn = knobsOf(kv);
  S.kn = kn;
  const a = 1 - exp(-d / 0.4);
  S.ks[0] += (kn.size - S.ks[0]) * a;
  S.ks[1] += (kn.sun - S.ks[1]) * a;
  S.t += d;
  step(S, d * kn.f, kn);
}

export function draw(display, params) {
  if (!params.S) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const S = params.S, kn = S.kn, t = S.t, ph = S.ph;
  const { Hh, sr, rc, cm, gr, ge, mf } = S;

  // hue rotation about the grey axis
  if (abs(kn.hue - S.hue) > 0.0005) {
    const c = cos(TAU * kn.hue), s = sin(TAU * kn.hue), q = (1 - c) / 3, z = Math.sqrt(1 / 3) * s;
    S.rot = [c + q, q - z, q + z, q + z, c + q, q - z, q - z, q + z, c + q];
    S.hue = kn.hue;
  }
  const R = S.rot;

  // light
  const alpha = ((20 + 160 * S.ks[1]) * PI) / 180 + 0.26 * sin((TAU * t) / 151 + ph[0]);
  const el = ((37 + 6 * sin((TAU * t) / 233 + ph[1])) * PI) / 180;
  const ce = cos(el);
  const lx = -cos(alpha) * ce, ly = -sin(alpha) * ce, lz = sin(el);
  const invLz = 1 / lz;

  // flow-line wander: per row and per column terms
  for (let k = 0; k < 3; k++) {
    const kr = sr[k], kc = rc[k], km = cm[k];
    const wk = TAU / WP[k], ph0 = ph[2 + k] + (TAU * t) / WT[k];
    for (let y = 0; y < H; y++) {
      kr[y] = sin(wk * y + ph0);
      kc[y] = cos(wk * y + ph0) * wk;
    }
    for (let x = 0; x < W; x++) km[x] = 1 + 0.3 * sin((TAU * x) / WX[k] + ph[5 + k] + (TAU * t) / (WT[k] * 1.7));
  }
  const wgAt = (x, y) => {
    const xi = cl(x, 0, W - 1) | 0, yi = cl(y, 0, H - 1) | 0;
    return WA[0] * cm[0][xi] * sr[0][yi] + WA[1] * cm[1][xi] * sr[1][yi] + WA[2] * cm[2][xi] * sr[2][yi];
  };
  const wyAt = (x, y) => {
    const xi = cl(x, 0, W - 1) | 0, yi = cl(y, 0, H - 1) | 0;
    return WA[0] * cm[0][xi] * rc[0][yi] + WA[1] * cm[1][xi] * rc[1][yi] + WA[2] * cm[2][xi] * rc[2][yi];
  };

  // the hills, a little taller for their width when they are small
  const ampK = AMP * Math.pow(2, -0.2 * S.ks[0]);
  Hh.fill(0);
  const hs = S.hills;
  for (let n = 0; n < hs.length; n++) {
    const h = hs[n];
    const g = min(1, h.g);
    if (g < 0.02) continue;
    const L = h.L, wd = wdOf(h);
    const aU = 0.36 * L, aD = 0.64 * L;
    const A = ampK * wd * g;
    const wy = wyAt(h.u, h.y);
    const xc = h.u + wgAt(h.u, h.y);
    const th = atan(wy), sn = sin(th), cs = cos(th);
    const rx = aD * abs(sn) + wd * cs + 1.5, ry = aD * cs + wd * abs(sn) + 1.5;
    const x0 = max(0, floor(xc - rx)), x1 = min(W - 1, ceil(xc + rx));
    const y0 = max(0, floor(h.y - ry)), y1 = min(H - 1, ceil(h.y + ry));
    for (let py = y0; py <= y1; py++) {
      const dy = py - h.y;
      for (let px = x0; px <= x1; px++) {
        const dx = px - xc;
        const s = dx * sn + dy * cs, tt = dx * cs - dy * sn;
        const sa = s < 0 ? s / aU : s / aD;
        const w = s > 0 ? wd * (1 - 0.5 * sa) : wd;
        const ta = tt / w;
        const q = sa * sa + ta * ta;
        if (q < 1) {
          const o = 1 - q;
          Hh[py * W + px] += A * o * sqrt(o);
        }
      }
    }
  }

  // grooves: per row phases and envelope
  const ys0 = S.scroll;
  const gs = Math.pow(2, 0.35 * S.ks[0]);
  for (let k = 0; k < 3; k++) {
    const arr = gr[k];
    for (let y = 0; y < H; y++) {
      const Ys = y - ys0;
      arr[y] = 2.2 * sin((TAU * Ys) / GP1[k] + ph[8 + k]) + 1.2 * sin((TAU * Ys) / GP2[k] + ph[11 + k]);
    }
  }
  for (let y = 0; y < H; y++) ge[y] = 1.1 * sin((TAU * (y - ys0)) / 137 + ph[14]);

  // slow fields over the panel, on a grid of 8 LED
  for (let gy = 0; gy < 17; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const x = gx * 8, y = gy * 8, i = gy * 9 + gx;
      mf[0][i] = 0.6 * sin(TAU * (x / 150 + y / 210 - t / 97) + ph[0]) + 0.4 * sin(TAU * (-x / 110 + y / 170 + t / 233) + ph[3]);
      mf[1][i] = 0.55 * sin(TAU * (x / 130 - y / 160 + t / 113) + ph[1]) + 0.45 * sin(TAU * (x / 90 + y / 240 - t / 71) + ph[4]);
      mf[2][i] = 0.6 * sin(TAU * (-x / 170 + y / 190 + t / 187) + ph[2]) + 0.4 * sin(TAU * (x / 100 + y / 140 - t / 151) + ph[5]);
    }
  }
  const warm = sin((TAU * t) / 187 + ph[6]);

  const gscale = kn.ga;
  const invHref = 1 / (ampK * max(1.6, kn.Ls / (2 * kn.ar)) * 0.9);
  const k0 = 1 / 8;
  for (let y = 0; y < H; y++) {
    const gyc = y * k0, gy0 = min(15, floor(gyc)), fy = gyc - gy0;
    const ey = ge[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hc = Hh[i];
      const hxm = x > 0 ? Hh[i - 1] : hc, hxp = x < W - 1 ? Hh[i + 1] : hc;
      const hym = y > 0 ? Hh[i - W] : hc, hyp = y < H - 1 ? Hh[i + W] : hc;
      const gxh = 0.5 * (hxp - hxm), gyh = 0.5 * (hyp - hym);

      // flow coordinate and the grooves, bent away from each hill's axis
      const wg = WA[0] * cm[0][x] * sr[0][y] + WA[1] * cm[1][x] * sr[1][y] + WA[2] * cm[2][x] * sr[2][y];
      const wy = WA[0] * cm[0][x] * rc[0][y] + WA[1] * cm[1][x] * rc[1][y] + WA[2] * cm[2][x] * rc[2][y];
      const u = x - wg + GCS * gxh;
      const env = 0.35 + 0.65 * (0.5 + 0.5 * sin((TAU * u) / 53 + ph[15] + ey));
      let dG = 0;
      for (let k = 0; k < 3; k++) {
        const lam = GL[k] * gs;
        const aa = (TAU * u) / lam + gr[k][y] + ph[16 + k];
        dG += GA[k] * gscale * env * (TAU / lam) * cos(aa);
      }
      const gx = gxh + GZ * dG, gy = gyh - GZ * dG * wy;

      // lit fraction against flat ground
      const nx = -ZS * gx, ny = -ZS * gy;
      const lam2 = (nx * lx + ny * ly + lz) / sqrt(nx * nx + ny * ny + 1);
      const r = lam2 * invLz;

      // slow fields, bilinear
      const gxc = x * k0, gx0 = min(7, floor(gxc)), fx = gxc - gx0;
      const i00 = gy0 * 9 + gx0;
      let m0 = 0, m1 = 0, m2 = 0;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      m0 = mf[0][i00] * w00 + mf[0][i00 + 1] * w10 + mf[0][i00 + 9] * w01 + mf[0][i00 + 10] * w11;
      m1 = mf[1][i00] * w00 + mf[1][i00 + 1] * w10 + mf[1][i00 + 9] * w01 + mf[1][i00 + 10] * w11;
      m2 = mf[2][i00] * w00 + mf[2][i00 + 1] * w10 + mf[2][i00 + 9] * w01 + mf[2][i00 + 10] * w11;

      const e = cl(hc * invHref, 0, 1.2);
      const wash = cl(0.25 + 0.6 * m0, 0, 1) * 0.6;
      let cr = SAND[0] + (ICEG[0] - SAND[0]) * wash;
      let cg = SAND[1] + (ICEG[1] - SAND[1]) * wash;
      let cb = SAND[2] + (ICEG[2] - SAND[2]) * wash;
      const mo = sst(0.04, 0.6, e) * cl(0.62 + 0.4 * m1, 0.1, 0.9);
      cr += (MOSS[0] - cr) * mo; cg += (MOSS[1] - cg) * mo; cb += (MOSS[2] - cb) * mo;
      const oc = sst(0.7, 1.0, e) * sst(1.1, 1.5, r) * 0.6;
      cr += (OCHR[0] - cr) * oc; cg += (OCHR[1] - cg) * oc; cb += (OCHR[2] - cb) * oc;
      const br = cl(0.85 + 0.42 * (r - 1), 0.5, 1.12);
      const hl = sst(1.1, 1.6, r) * 0.4;
      cr = (cr + (CREAM[0] - cr) * hl) * br; cg = (cg + (CREAM[1] - cg) * hl) * br; cb = (cb + (CREAM[2] - cb) * hl) * br;

      // shade: ice-blue, then grey-violet where the face turns right away
      const deep = sst(0.7, 0.1, r);
      const sbr = 0.86 + 0.2 * cl(r, 0, 1);
      const sr_ = (SHAD[0] + (VIOL[0] - SHAD[0]) * deep) * sbr;
      const sg_ = (SHAD[1] + (VIOL[1] - SHAD[1]) * deep) * sbr;
      const sb_ = (SHAD[2] + (VIOL[2] - SHAD[2]) * deep) * sbr;
      const tl = sst(0.2, 0.95, r);
      let pr = sr_ + (cr - sr_) * tl, pg = sg_ + (cg - sg_) * tl, pb = sb_ + (cb - sb_) * tl;

      // the sun cools and warms over minutes, and the level breathes
      const lvl = GAIN * (1 + 0.12 * m2);
      pr *= lvl * (1 + 0.05 * warm); pg *= lvl; pb *= lvl * (1 - 0.05 * warm);

      // a share of the saturation out, hue turned, the top channel held under the cap
      const yl = 0.299 * pr + 0.587 * pg + 0.114 * pb;
      pr = yl + (pr - yl) * DES; pg = yl + (pg - yl) * DES; pb = yl + (pb - yl) * DES;
      let rr = R[0] * pr + R[1] * pg + R[2] * pb;
      let gg = R[3] * pr + R[4] * pg + R[5] * pb;
      let bb = R[6] * pr + R[7] * pg + R[8] * pb;
      if (rr < 0) rr = 0;
      if (gg < 0) gg = 0;
      if (bb < 0) bb = 0;
      const top = max(rr, gg, bb);
      if (top > KNEE) {
        const x = (top - KNEE) / (CAP - KNEE);
        const k = (KNEE + (CAP - KNEE) * (x / (1 + x))) / top;
        rr *= k; gg *= k; bb *= k;
      }
      display.setPixel(x, y, rr | 0, gg | 0, bb | 0);
    }
  }
}
