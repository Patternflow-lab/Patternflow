// ===== Patternflow pattern =====
// Title:   Tube Corner
// Family:  tubelight
// Idea:    The corner of a white room lit by five fluorescent tubes of pure colour, shown as the wash they throw on two walls, the floor and the ceiling, where the colours add into mixtures no tube has.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: fluorescent tubes as the whole work, in a corner and on a diagonal (Dan Flavin, from 1963, "the diagonal of May 25, 1963", from memory); the rendering is original: each tube is a line of 8 point sources, every wall LED takes inverse-square light times the cosine from each, per colour channel; simplified: no shadows, no reflections between walls beyond one flat ambient term
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Breath=0.5..4, Reach=-1..1, Tilt=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns all five tube colours round the wheel together; at 0 they are pink, cold white, yellow-green, blue and amber.
// Knob 2: Breath. 0.5 to 4, opening at 2. How fast every clock runs, brightness, hue drift, sway and the fades: at 2 the brightness periods are 13.7 to 61.3 s, at 4 half that, at 0.5 four times that.
// Knob 3: Reach. -1 to 1, opening at 0. How far each tube's light spills: at -1 a tight glow hugging each tube, at 0 a wash that fills most of both walls, at 1 one broad field that lights the whole room almost evenly.
// Knob 4: Tilt. -1 to 1, opening at 0.06. Turns the cold white tube on the right wall from near horizontal (-1) through the diagonal (about 43 degrees at the opening) to straight up (1); the yellow-green tube on the left wall leans with it.
//
// The room is a corner of two walls, a floor and a ceiling 3 m high, seen from a camera 1.55 m up and
// about 3.3 m from the corner edge, turned so the edge falls at LED column 22: the left wall is 22 LEDs
// wide, the right one about 42, the floor runs across the bottom and the ceiling across the top.
// Every LED is one ray; where it hits a surface is worked out once in setup and kept (the point and
// the surface's normal).
// Five tubes, each a line of 2.5 m cut into 8 equal pieces, one point source in the middle of each:
// pink in the corner, 0.32 m from both walls, floor to ceiling; cold white on the right wall, a
// diagonal; yellow-green upright on the left wall; blue along the floor beside the right wall; amber
// along the ceiling edge of the left wall. For every LED and tube the pattern keeps one number, the
// light that tube would give at full brightness: for each of the 8 pieces, a cosine (with a lift) over
// the squared distance plus a softening square, a share of 1/distance mixed in when Reach is up. A
// tube's numbers are rescaled so their mean over the panel is 1, so Reach moves light about and does
// not change how much there is. They are rebuilt only when Reach or Tilt change, or when the
// swaying diagonal has turned 0.2 degrees, and at most 2 tubes in a frame.
// Each frame an LED adds the five numbers times each tube's colour and brightness, per colour channel,
// plus a flat ambient of 3 percent of the same colours so the far wall is a coloured dark and not
// black. A soft-clipping curve (1 - exp) then a power of 0.5 turns it to the panel's range, so two
// tubes adding do not flatten to a white block: pink and yellow-green meet in a warm white, blue and
// amber in a pale grey. The tubes themselves are drawn on top: a 1.2 LED core that burns to white
// with the tube's colour at the rim, and a bloom of about 2.3 LEDs.
// Clocks (periods at Breath 2): brightness 13.7, 21.3, 29.9, 43.1 and 61.3 s, one per tube, a second
// harmonic on each; hue drift 89, 113, 137, 71 and 101 s, up to 0.07 of the wheel; the diagonal's sway
// of 5 degrees on 97 s. Brightness never falls under 0.22. Every 20 to 55 s one tube, never the last
// one, fades to 8 percent over 5 s, waits 1 s and comes back over 9 s.

const W = 64, H = 128, N = W * H, NT = 5, NS = 8;
const { floor, exp, sqrt, sin, cos, min, max, PI, abs, random, atan2 } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v) {
  h = h - floor(h);
  const i = floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  return [k === 0 ? v : k === 1 ? q : k === 2 || k === 3 ? p : k === 4 ? t : v,
    k === 0 ? t : k === 1 || k === 2 ? v : k === 3 ? q : p,
    k === 0 || k === 1 ? p : k === 2 ? t : k === 3 || k === 4 ? v : q];
}

// Room: u runs along the left wall (plane w = 0), w along the right wall (plane u = 0), y is up.
const HC = 3.2;
const CAM_U = 2.1, CAM_Y = 1.6, CAM_W = 2.45;
const FOC = 62;
const EDGE_X = 22;

// Tube colour at K1 = 0: hue, saturation; base level; brightness and hue clocks (s).
const TUBE = [
  { hue: 0.94, sat: 0.82, base: 1.5, pb: 13.7, ph: 89, hd: 0.11 },   // pink, corner
  { hue: 0.5, sat: 0.2, base: 0.95, pb: 21.3, ph: 113, hd: 0.09 },   // cold white, diagonal
  { hue: 0.2, sat: 0.9, base: 0.6, pb: 29.9, ph: 137, hd: 0.12 },    // yellow-green, left wall
  { hue: 0.62, sat: 0.85, base: 1.0, pb: 43.1, ph: 71, hd: 0.09 },   // blue, floor
  { hue: 0.08, sat: 0.85, base: 0.5, pb: 61.3, ph: 101, hd: 0.1 }, // amber, ceiling edge
];

export function setup(params) {
  // camera
  let fu = -CAM_U, fw = -CAM_W;
  const fl = sqrt(fu * fu + fw * fw);
  fu /= fl; fw /= fl;
  // turn clockwise seen from above so the corner edge lands left of the middle
  const d = atan2(32 - EDGE_X, FOC);
  const cu = fu * cos(d) + fw * sin(d), cw = -fu * sin(d) + fw * cos(d);
  const ru = cw, rw = -cu;
  params.cam = { fu: cu, fw: cw, ru, rw };

  const PU = new Float32Array(N), PY = new Float32Array(N), PW = new Float32Array(N);
  const NU = new Float32Array(N), NY = new Float32Array(N), NW = new Float32Array(N);
  const surf = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const sx = (x + 0.5 - W / 2) / FOC, sy = (H / 2 - (y + 0.5)) / FOC;
      const du = cu + sx * ru, dy = sy, dw = cw + sx * rw;
      let t = 1e9, s = 0;
      if (dw < 0) { const tt = -CAM_W / dw; if (tt < t) { t = tt; s = 0; } }
      if (du < 0) { const tt = -CAM_U / du; if (tt < t) { t = tt; s = 1; } }
      if (dy < 0) { const tt = -CAM_Y / dy; if (tt < t) { t = tt; s = 2; } }
      if (dy > 0) { const tt = (HC - CAM_Y) / dy; if (tt < t) { t = tt; s = 3; } }
      PU[i] = CAM_U + du * t; PY[i] = CAM_Y + dy * t; PW[i] = CAM_W + dw * t;
      surf[i] = s;
      NU[i] = s === 1 ? 1 : 0;
      NW[i] = s === 0 ? 1 : 0;
      NY[i] = s === 2 ? 1 : s === 3 ? -1 : 0;
    }
  }
  params.PU = PU; params.PY = PY; params.PW = PW;
  params.NU = NU; params.NY = NY; params.NW = NW; params.surf = surf;
  params.E = []; params.key = [];
  for (let t = 0; t < NT; t++) { params.E.push(new Float32Array(N)); params.key.push(null); }
  params.ends = [];
  for (let t = 0; t < NT; t++) params.ends.push(new Float32Array(6));
  // grey albedo: a white wall, a grey floor, a darker ceiling
  params.alb = new Float32Array(N);
  params.amb = new Float32Array(N);
  for (let i = 0; i < N; i++) { params.alb[i] = surf[i] === 3 ? 0.45 : surf[i] === 2 ? 0.7 : 1; params.amb[i] = params.alb[i]; }

  params.ph = []; params.hph = [];
  for (let t = 0; t < NT; t++) { params.ph.push(random() * TAU); params.hph.push(random() * TAU); }
  params.sway = random() * TAU;
  params.bri = new Float32Array(NT).fill(0.7);
  params.col = []; for (let t = 0; t < NT; t++) params.col.push([1, 1, 1]);
  params.dipT = 14 + random() * 20; params.dipTube = -1; params.dipAge = 0; params.lastDip = -1;
  params.dip = new Float32Array(NT);
  params.hue = 0; params.rate = 1; params.reach = 0; params.tilt = 0.06;
  params.frames = 0; params.swayAng = 0;
  params.core = new Float32Array(N * 3);

  // tone curve: soft clip then a power of 0.5, over x = 0..XMAX
  const LUT = new Float32Array(LUTN + 2);
  for (let i = 0; i <= LUTN + 1; i++) {
    const x = (i / LUTN) * XMAX;
    LUT[i] = 255 * Math.pow(1 - exp(-GAIN * x), GAMMA);
  }
  params.LUT = LUT;
  setEnds(params);
}

const LUTN = 2048, XMAX = 24, GAIN = 0.3, GAMMA = 0.6;

// Where each tube lies for the current Tilt and sway.
function setEnds(params) {
  const e = params.ends;
  const set = (t, au, ay, aw, bu, by, bw) => {
    const q = e[t]; q[0] = au; q[1] = ay; q[2] = aw; q[3] = bu; q[4] = by; q[5] = bw;
  };
  const tl = params.tilt;
  // pink, in the corner
  set(0, 0.13, 0.1, 0.13, 0.13, 3.0, 0.13);
  // cold white diagonal on the right wall
  const th = (40 + 50 * tl) * PI / 180 + params.swayAng;
  const L = 1.15, pu = 0.13, py = 1.55, pw = 1.2;
  set(1, pu, py - L * sin(th), pw - L * cos(th), pu, py + L * sin(th), pw + L * cos(th));
  // yellow-green on the left wall, leaning with Tilt
  const lean = 0.5 * tl;
  set(2, 0.72 - 0.4 * lean, 0.1, 0.13, 0.72 + 0.4 * lean, 3.0, 0.13);
  // blue along the floor beside the right wall
  set(3, 0.13, 0.12, 0.7, 0.13, 0.12, 2.5);
  // amber along the ceiling edge of the left wall
  set(4, 0.45, 3.05, 0.13, 1.3, 3.05, 0.13);
}

function reachKey(params) {
  const r = (params.reach + 1) / 2; // 0..1
  const s = 0.04 + 0.5 * r * r;
  return { s2: s * s, mix: r > 0.5 ? 1.8 * (r - 0.5) : 0, lift: 0.01 + 0.55 * r * r * r, lvl: 1 - 0.5 * r * r };
}

// One tube's light on every LED, per unit of brightness. The tube is a uniform line of light, and the
// light it gives a surface point is worked out along the whole line in closed form (so there is no
// beading from a handful of point sources): A is the cosine part, the integral of n.v / (d^2+s^2)^1.5,
// B the isotropic part, the integral of 1 / (d^2+s^2), and C a long tail, the integral of 1/sqrt(d^2+s^2).
function build(params, t, rk) {
  const E = params.E[t], q = params.ends[t];
  const PU = params.PU, PY = params.PY, PW = params.PW, NU = params.NU, NY = params.NY, NW = params.NW;
  let lu = q[3] - q[0], ly = q[4] - q[1], lw = q[5] - q[2];
  const L = sqrt(lu * lu + ly * ly + lw * lw);
  lu /= L; ly /= L; lw /= L;
  const s2 = rk.s2, mix = rk.mix, lift = rk.lift, alb = params.alb;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const wu = q[0] - PU[i], wy = q[1] - PY[i], ww = q[2] - PW[i];
    const c = wu * lu + wy * ly + ww * lw;
    let h2 = wu * wu + wy * wy + ww * ww - c * c;
    if (h2 < 0) h2 = 0;
    const H2 = h2 + s2;
    const hh = sqrt(H2);
    const m0 = c, m1 = L + c;
    const r0 = sqrt(m0 * m0 + H2), r1 = sqrt(m1 * m1 + H2);
    const i1 = m1 / (H2 * r1) - m0 / (H2 * r0);
    const i2 = (-1 / r1 - c * m1 / (H2 * r1)) - (-1 / r0 - c * m0 / (H2 * r0));
    const nw = NU[i] * wu + NY[i] * wy + NW[i] * ww, nl = NU[i] * lu + NY[i] * ly + NW[i] * lw;
    let a = nw * i1 + nl * i2;
    if (a < 0) a = 0;
    const B = (Math.atan(m1 / hh) - Math.atan(m0 / hh)) / hh;
    let e = a * (1 - mix) + lift * B;
    if (mix > 0) e += mix * 0.5 * (Math.asinh(m1 / hh) - Math.asinh(m0 / hh));
    e *= alb[i];
    E[i] = e;
    sum += e;
  }
  const norm = rk.lvl * N / sum;
  for (let i = 0; i < N; i++) E[i] *= norm;
}

export function update(dt, input, params) {
  const k = input.knobValues || [0, 2, 0, 0.06];
  params.hue = k[0];
  params.rate = k[1] / 2;
  params.reach = cl(k[2], -1, 1);
  params.tilt = cl(k[3], -1, 1);
  const rdt = dt * params.rate;

  params.sway += rdt * TAU / 97;
  params.swayAng = 5 * PI / 180 * sin(params.sway);

  // fades
  if (params.dipTube < 0) {
    params.dipT -= rdt;
    if (params.dipT <= 0) {
      let t = floor(random() * NT);
      if (t === params.lastDip) t = (t + 1 + floor(random() * (NT - 1))) % NT;
      params.dipTube = t; params.dipAge = 0;
    }
  } else {
    params.dipAge += rdt;
    const a = params.dipAge;
    let d;
    if (a < 5) d = 0.5 - 0.5 * cos(PI * a / 5);
    else if (a < 6) d = 1;
    else if (a < 15) d = 0.5 + 0.5 * cos(PI * (a - 6) / 9);
    else { d = 0; params.lastDip = params.dipTube; params.dipTube = -1; params.dipT = 20 + random() * 35; }
    params.dip[params.dipTube < 0 ? params.lastDip : params.dipTube] = d;
  }

  for (let t = 0; t < NT; t++) {
    const T = TUBE[t];
    params.ph[t] += rdt * TAU / T.pb;
    params.hph[t] += rdt * TAU / T.ph;
    const p = params.ph[t];
    const b = 0.6 + 0.28 * sin(p) + 0.1 * sin(2 * p + 1.3 * t);
    params.bri[t] = T.base * b * (1 - 0.92 * params.dip[t]);
    const h = T.hue + params.hue + T.hd * sin(params.hph[t]) + 0.4 * T.hd * sin(2.7 * params.hph[t] + t);
    params.col[t] = hsv(h, T.sat, 1);
  }

  // rebuild what moved
  setEnds(params);
  const rk = reachKey(params);
  let budget = params.frames < 2 ? NT : 2;
  for (let t = 0; t < NT; t++) {
    const q = params.ends[t];
    const key = rk.s2.toFixed(4) + "|" + rk.mix.toFixed(3) + "|" + rk.lift.toFixed(3) + "|" + q[1].toFixed(2) + "," + q[2].toFixed(2) + "," + q[4].toFixed(2) + "," + q[5].toFixed(2) + "," + q[0].toFixed(2);
    const old = params.key[t];
    if (old === key) continue;
    if (old && budget <= 0) continue;
    // a swaying tube is rebuilt only when it has moved a little
    if (old && t === 1 && params.tbuilt && abs(params.tbuilt[0] - q[1]) < 0.004 && abs(params.tbuilt[1] - q[2]) < 0.004
      && params.tbuiltK === rk.s2 + "|" + rk.mix + "|" + rk.lift) continue;
    build(params, t, rk);
    params.key[t] = key;
    if (t === 1) { params.tbuilt = [q[1], q[2]]; params.tbuiltK = rk.s2 + "|" + rk.mix + "|" + rk.lift; }
    budget--;
  }
  params.frames++;
}

export function draw(display, params, time) {
  const E = params.E, bri = params.bri, col = params.col;
  const cr = new Float32Array(NT), cg = new Float32Array(NT), cb = new Float32Array(NT);
  let ar = 0, ag = 0, ab = 0;
  for (let t = 0; t < NT; t++) {
    cr[t] = col[t][0] * bri[t]; cg[t] = col[t][1] * bri[t]; cb[t] = col[t][2] * bri[t];
    ar += cr[t]; ag += cg[t]; ab += cb[t];
  }
  const AMB = 0.006;
  ar *= AMB; ag *= AMB; ab *= AMB;
  const amb = params.amb, LUT = params.LUT;
  const sc = LUTN / XMAX;
  const E0 = E[0], E1 = E[1], E2 = E[2], E3 = E[3], E4 = E[4];

  // the tubes themselves, as a soft core and a bloom on top of the wall
  const core = params.core;
  core.fill(0);
  const C = params.cam;
  for (let t = 0; t < NT; t++) {
    const q = params.ends[t];
    const pa = proj(q[0], q[1], q[2], C), pb = proj(q[3], q[4], q[5], C);
    const x0 = pa[0], y0 = pa[1], x1 = pb[0], y1 = pb[1];
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy + 1e-6;
    const hw = cl(0.5 * FOC * 0.05 / ((pa[2] + pb[2]) * 0.5), 0.6, 1.1);
    const R = 7;
    const xa = max(0, floor(min(x0, x1) - R)), xb = min(W - 1, floor(max(x0, x1) + R));
    const ya = max(0, floor(min(y0, y1) - R)), yb = min(H - 1, floor(max(y0, y1) + R));
    const b = cl(params.bri[t] * 1.15, 0, 1);
    const cc = col[t];
    const wr = cc[0] + (1 - cc[0]) * 0.6, wg = cc[1] + (1 - cc[1]) * 0.6, wb = cc[2] + (1 - cc[2]) * 0.6;
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0;
        let u = (px * dx + py * dy) / len2;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = px - u * dx, ey = py - u * dy;
        const d2 = ex * ex + ey * ey;
        const c = exp(-d2 / (hw * hw * 0.9)), g = exp(-d2 / 11);
        const i = (y * W + x) * 3;
        // core toward white-hot, bloom in the tube's own colour
        const k1 = c * b, k2 = g * 0.32 * b;
        core[i] = 1 - (1 - core[i]) * (1 - cl(k1 * wr + k2 * cc[0], 0, 1));
        core[i + 1] = 1 - (1 - core[i + 1]) * (1 - cl(k1 * wg + k2 * cc[1], 0, 1));
        core[i + 2] = 1 - (1 - core[i + 2]) * (1 - cl(k1 * wb + k2 * cc[2], 0, 1));
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const e0 = E0[i], e1 = E1[i], e2 = E2[i], e3 = E3[i], e4 = E4[i];
      const am = amb[i];
      const xr = e0 * cr[0] + e1 * cr[1] + e2 * cr[2] + e3 * cr[3] + e4 * cr[4] + ar * am;
      const xg = e0 * cg[0] + e1 * cg[1] + e2 * cg[2] + e3 * cg[3] + e4 * cg[4] + ag * am;
      const xb = e0 * cb[0] + e1 * cb[1] + e2 * cb[2] + e3 * cb[3] + e4 * cb[4] + ab * am;
      const fr = xr * sc, fg = xg * sc, fb = xb * sc;
      const ir = fr >= LUTN ? LUTN - 1 : fr | 0, ig = fg >= LUTN ? LUTN - 1 : fg | 0, ib = fb >= LUTN ? LUTN - 1 : fb | 0;
      let r = LUT[ir] + (LUT[ir + 1] - LUT[ir]) * (fr - ir);
      let g = LUT[ig] + (LUT[ig + 1] - LUT[ig]) * (fg - ig);
      let b = LUT[ib] + (LUT[ib + 1] - LUT[ib]) * (fb - ib);
      const ci = i * 3;
      const kr = core[ci], kg = core[ci + 1], kb = core[ci + 2];
      r = 255 - (255 - r) * (1 - kr);
      g = 255 - (255 - g) * (1 - kg);
      b = 255 - (255 - b) * (1 - kb);
      display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
    }
  }
}

// A room point to the panel: x, y in LEDs and the depth in metres.
function proj(u, y, w, C) {
  const du = u - CAM_U, dy = y - CAM_Y, dw = w - CAM_W;
  const depth = du * C.fu + dw * C.fw;
  const side = du * C.ru + dw * C.rw;
  const z = depth < 0.15 ? 0.15 : depth;
  return [W / 2 + FOC * side / z, H / 2 - FOC * dy / z, z];
}
