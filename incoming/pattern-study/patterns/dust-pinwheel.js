// ===== Patternflow pattern =====
// Title:   Dust Pinwheel
// Family:  wolfrayet
// Idea:    Two Wolf-Rayet-class stars with colliding winds orbit each other on a Kepler ellipse, carbon dust condenses only where the winds meet and coasts outward in straight lines, so that a circular orbit winds the stream into a glowing two-limbed pinwheel while an eccentric one forms dust in bursts at closest approach and lays down nested shells, seen at a tilt that runs from face-on to nearly edge-on.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: colliding-wind dust formation in Wolf-Rayet binaries, as imaged at the Keck telescope: the spiral of WR 104 (Peter Tuthill, John Monnier and William Danchi, 1999) and the nested shells of WR 140 (Monnier, Tuthill and Danchi, 2002), with Kepler's equation for the orbit, all from memory, pattern round 303
// Round:   303
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Eccentricity=0..4, Tilt=0..1, Wind=-1..1
//
// Knob 1: Hue. Turns the whole dust palette round the colour wheel, 1 is one full turn. At the opening value 0 the young dust is white-gold, then amber, rose, violet and indigo. A slow wander of up to 0.15 of a turn sits on top, so the gold sometimes drifts toward green. The two stars stay pale blue-white.
// Knob 2: Eccentricity. The orbit's eccentricity is e = 0.92 (k/4)^1.5, so 0 is a circle, the opening value 2 gives e = 0.33 and 4 gives e = 0.92. Dust forms at a rate (d_min/d)^4, d being the separation of the stars. At 0 it forms steadily and winds into a smooth pinwheel, at 2 the arms are beaded and at 3 (e = 0.60) they break into arcs, and at 4 nearly all of it forms within about one percent of an orbit round closest approach and the panel carries separate crescent shells, 21 LEDs apart at the opening wind, with the two stars swinging in and out of each other at the centre. A wander of about 0.02 + 0.32 e swings e on three clocks.
// Knob 3: Tilt. The inclination of the orbit's plane to the line of sight. At 0 you look straight down on it and see the pinwheel, with a wobble of up to 8 degrees. At 1 the plane is tilted 49 to 69 degrees, the pinwheel becomes a slanted ellipse and the cone of dust shows as nested rings seen at an angle. The long axis of the ellipse swings round the whole sky over a few minutes, and much less when the plane is seen face-on.
// Knob 4: Wind. How fast the dust coasts compared with the orbit, as the pitch of the spiral, the distance one grain travels in one orbit. It is 21 LEDs at the opening value 0.06, 11 at -1 and 37 at 1, times a wander of up to 36 percent on two clocks and the zoom of the view. Small values wind the arms tight, with five or six turns on the panel, and large ones leave one open turn.
//
// Exact: the Kepler orbit (M = E - e sin E solved by Newton steps, the true anomaly from E, the separation from a (1 - e cos E)), the line of centres as the axis of the dust, the dust formation rate (d_min/d)^4 normalised to the same mean over an orbit, the straight flight of every grain at constant speed from where it was born on a cone round that axis (its position is origin plus velocity times age, computed each frame, nothing is integrated), and an orthographic projection at the orbit's inclination. Dressing: 16000 grains drawn as soft compact splats that grow with distance, the colour by distance travelled, the bright young dust at the apex, the stars laid over the finished frame, the bloom, the cone made 0.6 as tall as it is wide, the wander of e, period, pitch, cone width, production, zoom, centre, hue, exposure and viewing angle on clocks that share no period, and the 130 s of dust formed ahead of the first frame.

const W = 64, H = 128, NG = 16000;
const { floor, min, max, abs, exp, pow, sqrt, sin, cos, atan2, random, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = 2 * PI;
const R_VIEW = 72; // distance past which a grain is out of the panel at any tilt and zoom
const S_MAX = 80;
const ORBIT_A = 7.5; // semi-major axis in LEDs
const APEX = 0.2; // where the shock apex sits on the line of centres, as a share of the separation

// Wander: [period s, weight, phase]. Phases are drawn in setup and then fixed.
const mk = (periods, weights) => periods.map((p, i) => [p, weights[i], random() * TAU]);
const wob = (t, list) => {
  let s = 0;
  for (let i = 0; i < list.length; i++) s += list[i][1] * sin((TAU * t) / list[i][0] + list[i][2]);
  return s;
};

export function setup(params) {
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, ready: false, qn: 0, wk: [0, 0, 0, 0], sinceBuild: 0, carry: 0, head: 0,
    ox: new Float32Array(NG), oy: new Float32Array(NG), vx: new Float32Array(NG), vy: new Float32Array(NG), vz: new Float32Array(NG),
    tb: new Float32Array(NG).fill(-1e9), sp: new Float32Array(NG).fill(1), sz: new Float32Array(NG).fill(1),
    // wander tables
    wOm: mk([71.3, 127.9, 43.7], [0.14, 0.1, 0.06]),
    wE: mk([83.1, 137.3, 47.9], [1, 0.6, 0.35]),
    wP: mk([59.3, 101.7], [0.22, 0.14]),
    wRate: mk([2.7, 4.1, 6.3, 13.7, 31.1, 47.3, 83.9], [0.08, 0.06, 0.05, 0.2, 0.2, 0.28, 0.28]),
    wAl: mk([53.9, 29.3], [0.12, 0.06]),
    wW: mk([113.3, 61.9], [0.7, 0.25]),
    wPsi: mk([41.3, 67.7, 97.1], [1.5, 1.0, 0.7]),
    wTilt: mk([79.3, 47.9], [0.5, 0.5]),
    wZoom: mk([97.3, 53.3, 31.7], [0.18, 0.1, 0.05]),
    wHue: mk([139.1, 61.7, 29.3], [0.07, 0.05, 0.03]),
    wExp: mk([53.1, 23.9, 89.7], [0.22, 0.12, 0.15]),
    wCx: mk([57.1, 23.3], [7, 3]),
    wCy: mk([83.3, 31.1], [11, 4]),
    st: new Float32Array(6), out: new Float32Array(W * H * 3), w0: random() * TAU, buf: new Float32Array(W * H * 3), ga: new Float32Array(W * H * 3), gb: new Float32Array(W * H * 3), gc: new Float32Array(W * H * 3), gl: new Float32Array(W * H * 3), lut: new Float32Array(256 * 3), orb: { th: 0, d: 0, e: 0, E: 0 },
  };
}

const OM0 = TAU / 12.5; // mean orbital angular rate, rad/s

// Mean anomaly at time t: the integral of the wandering orbital rate, in closed form so that the past can be recomputed.
function meanAnomaly(S, t) {
  let m = OM0 * t;
  for (const [per, wt, ph] of S.wOm) {
    const w = TAU / per;
    m += ((OM0 * wt) / w) * (cos(ph) - cos(w * t + ph));
  }
  return m + S.w0;
}
const omegaAt = (S, t) => OM0 * (1 + wob(t, S.wOm));

const eccAt = (S, t) => {
  const e = eccK(S.wk[1]);
  return cl(e + (0.02 + 0.32 * e) * wob(t, S.wE) / 1.6, 0, 0.94);
};
const eccK = (k2) => 0.92 * pow(cl(k2, 0, 4) / 4, 1.5);
const pitchAt = (S, t) => 16 * exp(0.6 * (cl(S.wk[3], -1, 1) - 0.06)) * (1 + wob(t, S.wP));
const periAt = (S, t) => 0.7 * S.w0 + 0.045 * t + wob(t, S.wW);

// The orbit at time t: direction of the line of centres, separation, eccentricity.
function orbitAt(S, t, o) {
  const e = eccAt(S, t);
  let M = meanAnomaly(S, t) % TAU;
  if (M < 0) M += TAU;
  let E = M + 0.85 * e * (M < PI ? 1 : -1);
  for (let i = 0; i < 5; i++) E -= (E - e * sin(E) - M) / (1 - e * cos(E));
  const nu = 2 * atan2(sqrt(1 + e) * sin(E / 2), sqrt(1 - e) * cos(E / 2));
  o.th = nu + periAt(S, t);
  o.d = ORBIT_A * (1 - e * cos(E));
  o.e = e;
  o.E = E;
  return o;
}

// Mean of (d_min/d)^4 over one orbit in time, so that the average formation rate does not depend on e. With dt = (1 - e cos E) dE the mean is (1 - e)^4 times the mean over E of (1 - e cos E)^-3, which is (2 + e^2) / (2 (1 - e^2)^2.5).
function meanForm(e) {
  return (pow(1 - e, 4) * (2 + e * e)) / (2 * pow(1 - e * e, 2.5));
}

const frac = (v) => v - floor(v);
const gauss = () => random() + random() + random() - 1.5;

function birth(S, ts, o, v, alpha) {
  const i = S.head;
  S.head = (S.head + 1) % NG;
  const th = o.th, c = cos(th), s = sin(th);
  S.qn++;
  const a = alpha * (0.85 + 0.3 * random());
  const ph = TAU * frac(S.qn * 0.5698402910), sa = sin(a), ca = cos(a);
  const lat = sa * cos(ph);
  const ap = APEX * o.d;
  const sg = v * (1 + 0.007 * gauss());
  S.ox[i] = ap * c + 0.2 * gauss();
  S.oy[i] = ap * s + 0.2 * gauss();
  S.vx[i] = sg * (ca * c - lat * s);
  S.vy[i] = sg * (ca * s + lat * c);
  S.vz[i] = sg * sa * sin(ph) * 0.6;
  S.tb[i] = ts;
  S.sp[i] = sg;
  S.sz[i] = 0.9 + 0.3 * random();
}

const RATE_BASE = 0.8;
// Grains formed between t0 and t1, in sub-steps of about 8 ms.
function emit(S, t0, t1) {
  const n = max(1, Math.ceil((t1 - t0) / 0.0083)), dts = (t1 - t0) / n, o = S.orb;
  for (let j = 0; j < n; j++) {
    const ta = t0 + dts * j, tm = ta + dts / 2;
    orbitAt(S, tm, o);
    const e = o.e;
    const q = (1 - e) / (1 - e * cos(o.E)), f = (q * q * q * q) / meanForm(e);
    const pitch = pitchAt(S, tm);
    const v = (pitch * omegaAt(S, tm)) / TAU;
    const mult = max(0.1, 1 + wob(tm, S.wRate));
    const alpha = 0.45 * (1 + wob(tm, S.wAl));
    const rate = (RATE_BASE * NG * v * f * mult) / R_VIEW;
    const x = rate * dts + S.carry, k = floor(x);
    S.carry = x - k;
    for (let q = 0; q < k; q++) {
      const ts = ta + dts * random();
      if (ts !== tm) orbitAt(S, ts, o);
      birth(S, ts, o, v, alpha);
    }
  }
}

// Fill the pool with a cloud as old as it can get, formed with the knob values now set.
function build(S, t) {
  S.tb.fill(-1e9);
  S.head = 0;
  S.carry = 0;
  S.qn = 0;
  const back = 130;
  const step = 1 / 20;
  for (let a = t - back; a < t - 1e-9; a += step) emit(S, a, min(t, a + step));
  S.wk = S.k.slice();
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.ready) {
    S.ready = true;
    S.wk = kn.slice();
    build(S, 0);
  }
  S.sinceBuild++;
  // A knob turned after the opening forms the whole cloud again with the new value, at most every fourth frame.
  if ((abs(kn[1] - S.wk[1]) > 0.03 || abs(kn[3] - S.wk[3]) > 0.01) && S.sinceBuild > 3) {
    S.sinceBuild = 0;
    build(S, S.t);
  }
  S.wk[0] = kn[0];
  S.wk[2] = kn[2];
  const t0 = S.t;
  S.t += d;
  if (d > 0) emit(S, t0, S.t);
}

// Colour of dust by distance travelled: [place 0..1, r, g, b]
const STOPS = [
  [0, 1, 0.97, 0.72], [0.025, 1, 0.82, 0.38], [0.09, 1, 0.62, 0.22], [0.2, 1, 0.38, 0.32], [0.36, 0.96, 0.28, 0.56],
  [0.55, 0.8, 0.34, 1], [0.78, 0.62, 0.34, 1], [1, 0.5, 0.36, 0.95],
];

function fillLut(S, hue) {
  const lut = S.lut, ang = TAU * hue, cs = cos(ang), sn = sin(ang);
  // Rotation of the colour about the grey axis, luma weights as in the usual hue-rotate matrix.
  const m = [
    0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
    0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.14, 0.072 - cs * 0.072 - sn * 0.283,
    0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072,
  ];
  for (let k = 0; k < 256; k++) {
    const u = pow(k / 255, 0.8);
    let j = 0;
    while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1], t = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    const r = a[1] + (b[1] - a[1]) * t, g = a[2] + (b[2] - a[2]) * t, bl = a[3] + (b[3] - a[3]) * t;
    lut[k * 3] = max(0, m[0] * r + m[1] * g + m[2] * bl);
    lut[k * 3 + 1] = max(0, m[3] * r + m[4] * g + m[5] * bl);
    lut[k * 3 + 2] = max(0, m[6] * r + m[7] * g + m[8] * bl);
  }
}

function blob(buf, cx, cy, R, wr, wg, wb) {
  const R2 = R * R, iR2 = 1 / R2;
  for (let y = max(0, floor(cy - R)); y <= min(H - 1, floor(cy + R)); y++) {
    const dy = y + 0.5 - cy, dy2 = dy * dy;
    for (let x = max(0, floor(cx - R)); x <= min(W - 1, floor(cx + R)); x++) {
      const dx = x + 0.5 - cx, d2 = dx * dx + dy2;
      if (d2 >= R2) continue;
      const q = 1 - d2 * iR2, w = q * q, p = (y * W + x) * 3;
      buf[p] += wr * w;
      buf[p + 1] += wg * w;
      buf[p + 2] += wb * w;
    }
  }
}

// A soft bloom: the buffer blurred by two box passes each way, added back at GLOW_MIX.
function box(src, dst, horiz, r) {
  const n = horiz ? W : H, lines = horiz ? H : W, st = horiz ? 1 : W, ls = horiz ? W : 1, inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    for (let c = 0; c < 3; c++) {
      const base = l * ls * 3 + c;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[base + cl(k, 0, n - 1) * st * 3];
      for (let i = 0; i < n; i++) {
        dst[base + i * st * 3] = acc * inv;
        acc += src[base + cl(i + r + 1, 0, n - 1) * st * 3] - src[base + cl(i - r, 0, n - 1) * st * 3];
      }
    }
  }
}
const GLOW_MIX = 0.25, WIDE_MIX = 0.3;
function glow(S) {
  const buf = S.buf, a = S.ga, b = S.gb, out = S.gl;
  box(buf, a, true, 1);
  box(a, b, false, 1);
  box(b, a, true, 2);
  box(a, b, false, 2);
  const c = S.gc;
  box(buf, a, true, 6);
  box(a, c, false, 6);
  box(c, a, true, 6);
  box(a, c, false, 6);
  for (let i = 0; i < W * H * 3; i++) out[i] = buf[i] + GLOW_MIX * b[i] + WIDE_MIX * c[i];
}

const WGT = 0.036, SIZE0 = 1.5, GAIN = 0.9;
const STAR = [0.82, 0.9, 1];
const TONE_G = 1;

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const t = S.t, buf = S.buf, lut = S.lut;
  buf.fill(0);
  fillLut(S, S.k[0] + wob(t, S.wHue));
  const tw = 0.5 + 0.5 * wob(t, S.wTilt), k3 = cl(S.k[2], 0, 1), tilt = min(1.25, 1.2 * k3 * (0.6 + 0.4 * tw) + 0.14 * (1 - tw));
  const ci = cos(tilt), si = sin(tilt);
  // The position angle of the tilt on the sky swings widely once the plane is tilted, so the ellipse takes every direction over a few minutes, and only a little when it is seen face-on.
  const chi = wob(t, S.wPsi) * (0.25 + 0.75 * si), cch = cos(chi), sch = sin(chi);
  const sc = 1.3 + wob(t, S.wZoom), cx = 31.5 + wob(t, S.wCx), cy = 58 + wob(t, S.wCy);
  const ax = sc * cch, ay = sc * ci * sch, az = -sc * si * sch, bx = sc * sch, by = -sc * ci * cch, bz = sc * si * cch;
  const ox = S.ox, oy = S.oy, vx = S.vx, vy = S.vy, vz = S.vz, tb = S.tb, sp = S.sp, sz = S.sz;
  for (let i = 0; i < NG; i++) {
    const age = t - tb[i], s = age * sp[i];
    if (s > S_MAX || age < 0) continue;
    const X = ox[i] + vx[i] * age, Y = oy[i] + vy[i] * age, Z = vz[i] * age;
    const px = cx + ax * X + ay * Y + az * Z, py = cy + bx * X + by * Y + bz * Z;
    if (px < -8 || px > W + 8 || py < -8 || py > H + 8) continue;
    const R = (SIZE0 + 0.045 * s) * sz[i];
    const hot = 1 + 2.5 * exp(-s / 3.5);
    const w = (WGT * hot * (1 + s / 10) ** 1.55 * (SIZE0 * SIZE0)) / (R * R);
    const ci2 = ((cl(s / R_VIEW, 0, 1) * 255) | 0) * 3;
    blob(buf, px, py, R, lut[ci2] * w, lut[ci2 + 1] * w, lut[ci2 + 2] * w);
  }
  // The stars: their glare goes into the buffer before the tone map, the stars themselves are laid over the finished picture so that they stay pale blue whatever dust is round them.
  const o = orbitAt(S, t, S.orb), c = cos(o.th), s2 = sin(o.th), st = S.st;
  for (let n = 0; n < 2; n++) {
    const f = n === 0 ? -0.4 : 0.6, big = n === 0 ? 1 : 0.75;
    const X = f * o.d * c, Y = f * o.d * s2;
    st[n * 3] = cx + ax * X + ay * Y;
    st[n * 3 + 1] = cy + bx * X + by * Y;
    st[n * 3 + 2] = big;
    blob(buf, st[n * 3], st[n * 3 + 1], 9, 0.04 * big, 0.06 * big, 0.1 * big);
    blob(buf, st[n * 3], st[n * 3 + 1], 4.5, 0.3 * big, 0.4 * big, 0.6 * big);
  }
  glow(S);
  const gl = S.gl, out = S.out, gain = GAIN * (1 + wob(t, S.wExp));
  for (let p = 0; p < W * H; p++) {
    const r = gl[p * 3], g = gl[p * 3 + 1], b = gl[p * 3 + 2];
    let m = max(r, g, b);
    let k = 0;
    if (m > 1e-4) {
      const o2 = 1 - exp(-gain * m);
      k = pow(o2, TONE_G) / m;
      m = pow(o2, TONE_G);
    }
    const wh = cl((m - 0.85) / 0.6, 0, 1) * 0.4;
    out[p * 3] = r * k + (1 - r * k) * wh;
    out[p * 3 + 1] = g * k + (1 - g * k) * wh;
    out[p * 3 + 2] = b * k + (1 - b * k) * wh;
  }
  for (let n = 0; n < 2; n++) {
    const sx = st[n * 3], sy = st[n * 3 + 1], R = 2.1 + 0.6 * st[n * 3 + 2], R2 = R * R;
    for (let y = max(0, floor(sy - R)); y <= min(H - 1, floor(sy + R)); y++) {
      for (let x = max(0, floor(sx - R)); x <= min(W - 1, floor(sx + R)); x++) {
        const dx = x + 0.5 - sx, dy = y + 0.5 - sy, d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        const q = 1 - d2 / R2, a = min(1, 1.6 * q), p = (y * W + x) * 3;
        out[p] += (STAR[0] - out[p]) * a;
        out[p + 1] += (STAR[1] - out[p + 1]) * a;
        out[p + 2] += (STAR[2] - out[p + 2]) * a;
      }
    }
  }
  for (let p = 0; p < W * H; p++) display.setPixel(p % W, (p / W) | 0, (out[p * 3] * 255 + 0.5) | 0, (out[p * 3 + 1] * 255 + 0.5) | 0, (out[p * 3 + 2] * 255 + 0.5) | 0);
}
