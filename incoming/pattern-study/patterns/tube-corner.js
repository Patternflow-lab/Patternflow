// ===== Patternflow pattern =====
// Title:   Tube Corner
// Family:  tubelight
// Idea:    The corner of a white room lit only by six fluorescent tubes of pure colour, drawn as the soft fields of light they throw on two walls, a floor and a ceiling, where overlapping colours add into mixtures no tube has.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: fluorescent tubes as the whole work, set in a corner and on a diagonal (Dan Flavin, from 1963, "the diagonal of May 25, 1963", from memory); the rendering is original: each tube is a uniform line of light and each LED takes its illuminance from the whole line in closed form, a cosine over a softened squared distance, added per colour channel; simplified: no shadows, and no light bounced between the surfaces beyond one flat ambient term
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Breath=1.5..4, Reach=-1..1, Tilt=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns all six tube colours round the wheel together; at 0 they are pink, cold white, yellow-green, blue, amber and teal.
// Knob 2: Breath. 1.5 to 4, opening at 2. How fast every clock runs, the brightness, the hue drift, the sway and the fades: at 2 the brightness periods are 13.7 to 61.3 s, at 4 half that, at 1.5 a third longer.
// Knob 3: Reach. -1 to 1, opening at 0. How far each tube's light spills: at -1 a tight glow close to each tube with dark walls between, at 0 pools that overlap where tubes are near each other, at 1 one broad field over both walls.
// Knob 4: Tilt. -1 to 1, opening at 0.06. Turns the cold white tube on the right wall from nearly flat (-10 degrees at -1) through 43 degrees at the opening to straight up (90 at 1); the yellow-green, amber and teal tubes lean with it and, above 0, the blue one swings its far end out into the room.
//
// The room is a corner of two walls, a floor and a ceiling 3.2 m up, seen from a camera 1.6 m high and
// 3.2 m from the corner edge, turned so that the edge falls on LED column 22. The left wall is 22 LEDs
// wide and the right one about 42; the ceiling fills the top and the floor the bottom of the panel.
// Every LED is one ray. Where it first meets a surface, and that surface's normal, are worked out once
// in setup and kept. The albedo is 1 on the walls, 0.7 on the floor and 0.45 on the ceiling.
// Six tubes, each lit all along its length: pink upright in the corner, 13 cm from both walls, 2.9 m
// long; cold white on the right wall, 2.3 m long, centred 1.2 m along the wall and 1.55 m up; yellow-green
// upright on the left wall 0.72 m from the corner; blue along the floor beside the right wall, 1.8 m
// long; amber on the left wall under the ceiling, 0.86 m long; teal upright on the right wall 1.5 m from
// the corner. Every tube sits 12 to 13 cm off its surface, which is what makes the light hug it. What a tube gives a surface point is worked out along the whole line in closed form, so
// there is no beading from a handful of point sources: the cosine part, the integral of n.v over
// (d^2+s^2)^1.5; a lift of that part, the integral of 1/(d^2+s^2); and above Reach 0 a long tail, the
// integral of 1/sqrt(d^2+s^2). Reach sets s from 4 cm to 54 cm, the lift from 1 to 56 percent and the tail.
// A tube's numbers are then rescaled so their mean over the panel is fixed, so Reach moves light about
// and does not add to it. Each tube keeps two such fields, one 0.2 of the Reach scale tighter and one
// 0.12 wider, and mixes them on a clock of its own, so each spill breathes. A field is rebuilt (about
// 1 ms) when Reach changes, or when its tube has moved 6 mm, at most two a frame.
// Each frame an LED adds the six fields times each tube's colour and brightness, per colour channel,
// plus a flat ambient of 0.6 percent of the same colours so that the far wall is a coloured dark and
// not black. Then 255 * (1 - exp(-0.2 x))^0.6 takes it to the panel's range, so tubes adding do not
// flatten to white blocks: pink with yellow-green goes to a warm white, blue with amber to a pale grey.
// An ordered 4 by 4 dither of 2.6 levels, easing to 30 percent of that above level 100, keeps the dark gradients from
// stepping on the panel. The exposure follows the eye: the six brightnesses are scaled to hold their
// sum, so a fading tube shows as the others standing out and the room does not go dark.
// The tubes are drawn over the wall: a core 1 to 2 LEDs wide, burning toward white with the tube's
// colour at its rim, and a bloom with a spread of 2.3 LEDs.
// Clocks, periods at Breath 2 (pink, cold white, yellow-green, blue, amber, teal): brightness 13.7, 21.3,
// 29.9, 43.1, 61.3 and 33.7 s, each with a second term at 1.618 times the rate and a wanderer that
// pulls back to zero over 35 s; hue drift 89, 113, 137, 71, 101 and 127 s, up to 0.08 of the wheel and
// 0.4 of that again at 2.7 times the rate, and a wanderer of 0.03 that pulls back over 60 s; the spill of each tube 17.3, 26.9,
// 37.7, 53.3, 23.1 and 41.9 s; the sway of the diagonal (10 degrees) 97 s, of the yellow-green 79 s,
// of the blue 113 s, of the amber 59 s and of the teal 67 s; the whole set turning round the wheel
// by 0.08 on 173 s and 0.04 on 251 s. Brightness stays above a tenth of the tube's level. Each tube
// fades to 8 percent over 5 s, waits 1 s and comes back over 9 s, once in 45 to 140 s.

const W = 64, H = 128, N = W * H, NT = 6;
const { floor, exp, sqrt, sin, cos, min, max, PI, abs, random, atan2 } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const gauss = () => random() + random() + random() + random() + random() + random() - 3;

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

// Colour at K1 = 0 (hue, saturation), brightness level, and the clocks in seconds at Breath 2:
// brightness, hue drift, reach breath; hd is how far the hue drifts, in turns of the wheel.
const TUBE = [
  { hue: 0.88, sat: 0.8, base: 1.1, pb: 13.7, ph: 89, pr: 17.3, hd: 0.1 },   // pink, corner
  { hue: 0.5, sat: 0.2, base: 0.6, pb: 21.3, ph: 113, pr: 26.9, hd: 0.1 },    // cold white, diagonal
  { hue: 0.2, sat: 0.9, base: 0.85, pb: 29.9, ph: 137, pr: 37.7, hd: 0.1 },   // yellow-green, left wall
  { hue: 0.62, sat: 0.85, base: 1.1, pb: 43.1, ph: 71, pr: 53.3, hd: 0.1 },   // blue, floor
  { hue: 0.09, sat: 0.6, base: 0.6, pb: 61.3, ph: 101, pr: 23.1, hd: 0.1 }, // amber, ceiling edge
  { hue: 0.43, sat: 0.8, base: 0.8, pb: 33.7, ph: 127, pr: 41.9, hd: 0.1 },   // teal, right wall
];

const SWAY = [97, 79, 113, 59, 67];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], DITHER = 2.6;
const LUTN = 2048, XMAX = 24, GAIN = 0.2, GAMMA = 0.6;

export function setup(params) {
  // camera: looks at the corner, turned clockwise (seen from above) so the corner edge lands left of the middle
  let fu = -CAM_U, fw = -CAM_W;
  const fl = sqrt(fu * fu + fw * fw);
  fu /= fl; fw /= fl;
  const d = atan2(W / 2 - EDGE_X, FOC);
  const cu = fu * cos(d) + fw * sin(d), cw = -fu * sin(d) + fw * cos(d);
  const ru = cw, rw = -cu;
  params.cam = { fu: cu, fw: cw, ru, rw };

  // where each LED's ray first meets a surface, and that surface's normal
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
  params.NU = NU; params.NY = NY; params.NW = NW;
  // grey albedo: white walls, a grey floor, a darker ceiling
  params.alb = new Float32Array(N);
  for (let i = 0; i < N; i++) params.alb[i] = surf[i] === 3 ? 0.45 : surf[i] === 2 ? 0.7 : 1;

  // two light fields per tube, a tight one and a wide one; each tube mixes them on its own clock
  params.F = []; params.built = [];
  for (let t = 0; t < NT; t++) {
    params.F.push([new Float32Array(N), new Float32Array(N)]);
    params.built.push([null, null]);
  }
  params.ends = [];
  for (let t = 0; t < NT; t++) params.ends.push(new Float32Array(6));

  params.ub = new Float32Array(NT); params.uh = new Float32Array(NT);
  params.ph = []; params.hph = []; params.rph = [];
  for (let t = 0; t < NT; t++) {
    params.ub[t] = 0.22 * gauss(); params.uh[t] = 0.03 * gauss();
    params.ph.push(random() * TAU); params.hph.push(random() * 0.5); params.rph.push(random() * TAU);
  }
  params.sw = [random() * TAU, random() * TAU, random() * TAU, random() * TAU, random() * TAU];
  params.bri = new Float32Array(NT).fill(0.7);
  params.wide = new Float32Array(NT).fill(0.5);
  params.col = []; for (let t = 0; t < NT; t++) params.col.push([1, 1, 1]);
  params.dipT = new Float32Array(NT); params.dipAge = new Float32Array(NT).fill(-1); params.dip = new Float32Array(NT);
  for (let t = 0; t < NT; t++) params.dipT[t] = 20 + random() * 110;
  params.hue = 0; params.rate = 1; params.reach = 0; params.tilt = 0.06;
  params.frames = 0; params.swayAng = 0; params.g1 = 0; params.g2 = -1; params.gh = 0;
  params.core = new Float32Array(N * 3);
  params.cr = new Float32Array(NT); params.cg = new Float32Array(NT); params.cb = new Float32Array(NT);
  params.mixA = new Float32Array(NT); params.mixB = new Float32Array(NT);

  // tone curve: a soft clip, then a power, over x = 0..XMAX
  const LUT = new Float32Array(LUTN + 2);
  for (let i = 0; i <= LUTN + 1; i++) LUT[i] = 255 * Math.pow(1 - exp(-GAIN * (i / LUTN) * XMAX), GAMMA);
  params.LUT = LUT;
  setEnds(params);
}

// Where each tube lies for the current Tilt and sway. The pink one stands in the corner and does not move.
function setEnds(params) {
  const e = params.ends;
  const set = (t, au, ay, aw, bu, by, bw) => {
    const q = e[t]; q[0] = au; q[1] = ay; q[2] = aw; q[3] = bu; q[4] = by; q[5] = bw;
  };
  const tl = params.tilt;
  set(0, 0.13, 0.1, 0.13, 0.13, 3.0, 0.13);
  // cold white diagonal on the right wall: 40 degrees at Tilt 0, 90 at Tilt 1, about -10 at -1
  const th = (40 + 50 * tl) * PI / 180 + params.swayAng;
  const L = 1.15, pu = 0.13, py = 1.55, pw = 1.2;
  set(1, pu, py - L * sin(th), pw - L * cos(th), pu, py + L * sin(th), pw + L * cos(th));
  // yellow-green upright on the left wall, leaning with Tilt
  const lean = 0.5 * tl + 0.6 * sin(params.sw[1]);
  set(2, 0.72 - 0.4 * lean, 0.1, 0.13, 0.72 + 0.4 * lean, 3.0, 0.13);
  // blue along the floor beside the right wall; for Tilt above 0 it swings its far end into the room
  const yaw = 0.1 + 0.3 * max(0, tl) + 0.12 * sin(params.sw[2]);
  set(3, 0.13, 0.12, 0.7, 0.13 + 1.8 * sin(yaw), 0.12, 0.7 + 1.8 * cos(yaw));
  // amber along the ceiling edge of the left wall, turning in the wall's plane with Tilt
  const al = 0.45 * tl + 0.3 * sin(params.sw[3]);
  set(4, 0.9 - 0.43 * cos(al), 2.75 + 0.43 * sin(al), 0.13, 0.9 + 0.43 * cos(al), 2.75 - 0.43 * sin(al), 0.13);
  // teal upright on the right wall, leaning against the diagonal
  const tz = -0.3 * tl + 0.45 * sin(params.sw[4]);
  set(5, 0.13, 0.1, 1.5 - 0.5 * tz, 0.13, 3.0, 1.5 + 0.5 * tz);
}

// The spill of one field: softening distance, share of the long tail, lift of the cosine, level.
function field(r) {
  const s = 0.04 + 0.5 * r * r;
  return { s2: s * s, mix: r > 0.5 ? 1.8 * (r - 0.5) : 0, lift: 0.01 + 0.55 * r * r * r, lvl: 1 - 0.5 * r * r };
}

// One tube's light on every LED, per unit of brightness. The tube is a uniform line of light and what it
// gives a surface point is worked out along the whole line in closed form, so there is no beading from a
// handful of point sources: A is the cosine part, the integral of n.v / (d^2+s^2)^1.5, B the isotropic
// part, the integral of 1 / (d^2+s^2), and C a long tail, the integral of 1 / sqrt(d^2+s^2).
function build(params, t, j, fk) {
  const E = params.F[t][j], q = params.ends[t];
  const PU = params.PU, PY = params.PY, PW = params.PW, NU = params.NU, NY = params.NY, NW = params.NW, alb = params.alb;
  let lu = q[3] - q[0], ly = q[4] - q[1], lw = q[5] - q[2];
  const L = sqrt(lu * lu + ly * ly + lw * lw);
  lu /= L; ly /= L; lw /= L;
  const s2 = fk.s2, mix = fk.mix, lift = fk.lift;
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
  // each field has the same mean level, so Reach moves the light about and does not add to it
  const norm = fk.lvl * N / sum;
  for (let i = 0; i < N; i++) E[i] *= norm;
}

export function update(dt, input, params) {
  const k = input.knobValues || [0, 2, 0, 0.06];
  params.hue = k[0];
  params.rate = k[1] / 2;
  params.reach = cl(k[2], -1, 1);
  params.tilt = cl(k[3], -1, 1);
  // the room has been lit for a while when it opens: Breath says how far the brightness, spill and sway
  // clocks have already run (30 s at Breath 2), so two settings of it open on different rooms; the hues
  // start from the colours the tubes are named for
  const pre = params.frames === 0 ? 30 * params.rate : 0;
  const rdt = dt * params.rate;
  const sq = sqrt(rdt);
  const adv = rdt + pre;

  // the tubes other than the corner one turn a little on slow clocks of their own
  for (let n = 0; n < 5; n++) params.sw[n] += adv * TAU / SWAY[n];
  params.swayAng = 15 * PI / 180 * sin(params.sw[0]);

  // the whole set also turns a little round the wheel and back, on two long clocks
  params.g1 += rdt * TAU / 173; params.g2 += rdt * TAU / 251;
  params.gh = 0.08 * sin(params.g1) + 0.04 * sin(params.g2 + 1);
  for (let t = 0; t < NT; t++) {
    const T = TUBE[t];
    params.ph[t] += adv * TAU / T.pb;
    params.hph[t] += rdt * TAU / T.ph;
    params.rph[t] += adv * TAU / T.pr;
    // two slow wanderers that pull back to zero, so no combination of the clocks ever returns exactly
    params.ub[t] += -params.ub[t] * rdt / 35 + 0.22 * sqrt(2 / 35) * sq * gauss();
    params.uh[t] += -params.uh[t] * rdt / 60 + 0.03 * sqrt(2 / 60) * sq * gauss();

    // now and then a tube fades to 8 percent over 5 s, waits 1 s and comes back over 9 s
    if (params.dipAge[t] < 0) {
      params.dipT[t] -= rdt;
      if (params.dipT[t] <= 0) params.dipAge[t] = 0;
    } else {
      const a = (params.dipAge[t] += rdt);
      let d;
      if (a < 5) d = 0.5 - 0.5 * cos(PI * a / 5);
      else if (a < 6) d = 1;
      else if (a < 15) d = 0.5 + 0.5 * cos(PI * (a - 6) / 9);
      else { d = 0; params.dipAge[t] = -1; params.dipT[t] = 45 + random() * 95; }
      params.dip[t] = d;
    }

    const p = params.ph[t];
    const z = 0.55 + 0.26 * sin(p) + 0.12 * sin(1.618 * p + 1.3 * t) + params.ub[t];
    params.bri[t] = T.base * (0.1 + 0.9 / (1 + exp(-4.5 * (z - 0.5)))) * (1 - 0.92 * params.dip[t]);
    const h = T.hue + params.hue + params.gh + T.hd * sin(params.hph[t]) + 0.4 * T.hd * sin(2.7 * params.hph[t] + t) + params.uh[t];
    params.col[t] = hsv(h, T.sat, 1);
    const q = params.rph[t];
    params.wide[t] = cl(0.5 + 0.5 * sin(q) * (0.75 + 0.25 * sin(1.37 * q + t)), 0, 1);
    params.mixA[t] = 1 - params.wide[t];
    params.mixB[t] = params.wide[t];
  }

  // an exposure that follows the eye: what the five tubes add up to is held near a fixed level, so a tube
  // fading shows as the others standing out and not as the room going dark
  let tot = 0, ref = 0;
  for (let t = 0; t < NT; t++) { tot += params.bri[t]; ref += TUBE[t].base * 0.5; }
  const ex = Math.pow(ref / tot, 0.6);
  for (let t = 0; t < NT; t++) params.bri[t] *= ex;

  // rebuild what moved: Reach, Tilt or the sway; two fields a frame, all of them on the first
  setEnds(params);
  const r = (params.reach + 1) / 2;
  const rr = [cl(r - 0.2, 0, 1), cl(r + 0.12, 0, 1)];
  let budget = params.frames < 2 ? 2 * NT : 2;
  for (let t = 0; t < NT && budget > 0; t++) {
    const q = params.ends[t];
    for (let j = 0; j < 2 && budget > 0; j++) {
      const b = params.built[t][j];
      let stale = !b || abs(b[6] - rr[j]) > 0.002;
      if (!stale) for (let n = 0; n < 6; n++) if (abs(b[n] - q[n]) > 0.006) { stale = true; break; }
      if (!stale) continue;
      build(params, t, j, field(rr[j]));
      params.built[t][j] = [q[0], q[1], q[2], q[3], q[4], q[5], rr[j]];
      budget--;
    }
  }
  params.frames++;
}

export function draw(display, params, time) {
  const bri = params.bri, col = params.col;
  const cr = params.cr, cg = params.cg, cb = params.cb;
  let ar = 0, ag = 0, ab = 0;
  for (let t = 0; t < NT; t++) {
    cr[t] = col[t][0] * bri[t]; cg[t] = col[t][1] * bri[t]; cb[t] = col[t][2] * bri[t];
    ar += cr[t]; ag += cg[t]; ab += cb[t];
  }
  // a flat ambient of the same colours, so the far wall is a coloured dark and not black
  const AMB = 0.006;
  ar *= AMB; ag *= AMB; ab *= AMB;
  const alb = params.alb, LUT = params.LUT, mA = params.mixA, mB = params.mixB, F = params.F;
  const sc = LUTN / XMAX;
  const FA = [], FB = [];
  for (let t = 0; t < NT; t++) { FA.push(F[t][0]); FB.push(F[t][1]); }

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
      const am = alb[i];
      let xr = ar * am, xg = ag * am, xb = ab * am;
      for (let t = 0; t < NT; t++) {
        const e = FA[t][i] * mA[t] + FB[t][i] * mB[t];
        xr += e * cr[t]; xg += e * cg[t]; xb += e * cb[t];
      }
      const fr = xr * sc, fg = xg * sc, fb = xb * sc;
      const ir = fr >= LUTN ? LUTN - 1 : fr | 0, ig = fg >= LUTN ? LUTN - 1 : fg | 0, ib = fb >= LUTN ? LUTN - 1 : fb | 0;
      let r = LUT[ir] + (LUT[ir + 1] - LUT[ir]) * (fr - ir);
      let g = LUT[ig] + (LUT[ig + 1] - LUT[ig]) * (fg - ig);
      let b = LUT[ib] + (LUT[ib + 1] - LUT[ib]) * (fb - ib);
      const ci = i * 3;
      r = 255 - (255 - r) * (1 - core[ci]);
      g = 255 - (255 - g) * (1 - core[ci + 1]);
      b = 255 - (255 - b) * (1 - core[ci + 2]);
      // an ordered dither of about 2 levels in the darks, where the panel's own steps are coarse
      const dd = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
      const dr = dd * DITHER * (1 - cl(r / 140, 0, 0.7)), dg = dd * DITHER * (1 - cl(g / 140, 0, 0.7)), db = dd * DITHER * (1 - cl(b / 140, 0, 0.7));
      display.setPixel(x, y, cl((r + dr + 0.5) | 0, 0, 255), cl((g + dg + 0.5) | 0, 0, 255), cl((b + db + 0.5) | 0, 0, 255));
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
