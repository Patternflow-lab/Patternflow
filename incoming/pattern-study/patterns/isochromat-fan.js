// ===== Patternflow pattern =====
// Title:   Isochromat Fan
// Family:  blochsphere
// Idea:    Ninety-six spins fan out round a Bloch sphere after a radio-frequency pulse tips them flat, a second pulse flips the fan so the fastest catch up and a spin echo snaps the rainbow shut again, and the signal scrolls below as glowing bands that swell at each echo.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the spin echo (Erwin Hahn, 1950) drawn as isochromats on the Bloch sphere (Felix Bloch, 1946), the CPMG train (Herman Carr and Edward Purcell, 1954; Saul Meiboom and David Gill, 1958) and the stimulated echo (Hahn, 1950), from memory
// Round:   299
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Spread=1..4, Relax=1..3, Tempo=0..1
//
// Knob 1: Hue. Turns the rainbow of offset frequencies round the colour wheel; at 0 the lowest offsets are cyan, the middle ones violet and the highest amber, and the signal bands drift about violet.
// Knob 2: Spread. The width of the offset distribution, 1 to 4, opening at 2: its half-width is 0.4 rad/s a unit, so the signal falls to a third in 2.5 s at 1, 1.3 s at 2 and 0.6 s at 4, the fan opens that fast and the echoes are that narrow.
// Knob 3: Relax. How fast the spins shrink and the vertical comes back, 1 to 3: T2 is 8 s at 1 and 2.7 s at 3, T1 is 2.5 times T2, so the echoes of a train fall to a third in 8 s at 1 and 2.7 s at 3 and the fans fold into a short bundle.
// Knob 4: Tempo. How long the waits are, 0 to 1: the tau of a spin echo, the time from the pulse to the echo it refocuses, is drawn from 1.3 to 3.9 s at 0 and 0.5 to 1.4 s at 1, the other kinds and the rests follow, so at 1 pulses and echoes crowd the bands.

// What the picture is. A Bloch sphere of radius 27 LEDs on a dark glass ball, seen from a camera that orbits, tilts and rolls on periods that do not divide each other, with its equator and two
// meridians as dim rings. Ninety-six isochromats run from the centre to a three-LED tip, coloured by their offset from the drive frequency (a Lorentzian cut at six half-widths) and dimmer on the
// far side; the white-gold arrow is their mean. Below, the signal scrolls left over 24 s: the transverse mean as a violet envelope mirrored about the middle line, and its component along the first
// free-induction signal of the sequence as a gold fill when positive and a cyan one when negative, with a pale column at every pulse. A receiver gain sets the largest signal in the window to the
// full height, and vectors are drawn to the power 0.6 of their length, with a floor, scaled by the same gain.
// The model is the rotating frame. A hard pulse about x or y turns the ensemble over 0.4 s with the offsets held, with a flip-angle error of up to 15 percent now and then. Transverse parts shrink with T2
// and the vertical returns to +1 with T1 = 2.5 T2 (at 5 T2 it is only half back when the next sequence starts). The drive is off resonance by up to half a half-width in most sequences.
// A sequence is drawn at random, the last two kinds weighed down, with tau, axes, train length, offset and errors drawn afresh, so no order repeats: a spin echo (pi/2, tau, pi, and the echo a tau
// after the pi pulse, 2 tau from the first), a CPMG train (pi/2, tau, then 3 to 5 pi pulses 2 tau apart with an echo midway between each pair), or a stimulated echo (three pi/2 pulses with a
// mixing time between the last two, the echo a tau later at half the height). Each ends with a crusher that winds the spins into a spiral, so nothing refocuses in the next one, and a rest
// until the vertical is a fifth back. A pi pulse about the axis perpendicular to the first keeps the echo positive (the Meiboom-Gill choice), one about the same axis turns it negative.

const W = 64, H = 128, NPX = W * H, N = 96;
const { floor, min, max, abs, exp, sqrt, sin, cos, tan, atan, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const sm = (p) => p * p * (3 - 2 * p);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Lay the colour (r, g, b) over the LED at float index o with opacity al.
function mix(F, o, r, g, b, al) {
  F[o] += (r - F[o]) * al;
  F[o + 1] += (g - F[o + 1]) * al;
  F[o + 2] += (b - F[o + 2]) * al;
}

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.88 ? sstep(0.88, 0.96, c) : 1 - sstep(0.14, 0.22, c);
  hsv(h, s * (1 - 0.45 * b), min(1, v * (1 + 1.2 * b * (1 - v))), out, o);
}

// ---- the layout and the physics -------------------------------------------
const CX = 32, CY = 34, RAD = 27;            // the sphere
const TY0 = 67, TY1 = 127, YC = 97, SC = 29; // the signal: rows, the middle line, LEDs for a height of 1
const TW = 24, SIM = 1 / 30, SPP = (TW * 30) / W; // seconds the signal shows, one physics step, samples to a column
const PD = 12, SPOIL = 9, HL = 1024, PRE = 24;    // steps in a pulse and in the crusher, samples kept, seconds run before the first frame
const CUT = 6, NR = 144;                     // offsets beyond 6 half-widths are left out, samples round a ring
const POW = 0.6, LF = 0.36;                  // vectors draw to this power of their length, never shorter than this share of the radius
const GAMMA = 0.4, T2K = 8, T1R = 2.5;       // half-width in rad/s a unit of Spread, T2 in s at Relax 1, T1 over T2
const HU0 = 0.5;                             // cyan at Hue 0

export function setup(params) {
  const q = new Float32Array(N), f = new Float32Array(N), umax = atan(CUT) / PI;
  for (let i = 0; i < N; i++) {
    // Lorentzian quantiles, each a little off its place so the offsets share no period
    f[i] = (i + 0.5 + 0.7 * (Math.random() - 0.5)) / N;
    q[i] = tan(PI * umax * (2 * f[i] - 1));
  }
  const rnd = (n, a, b) => Float32Array.from({ length: n }, () => a + (b - a) * Math.random());
  const F32 = (n) => new Float32Array(n);
  const st = {
    init: false, t: 0, acc: 0, n: 0, k: [0, 2, 1, 0.06], ph: rnd(8, 0, TAU), wp: rnd(2 * N, 0, TAU), ww: rnd(2 * N, 0.7, 2.2),
    q, f, x: F32(N), y: F32(N), z: F32(N).fill(1), cs: F32(N), sn: F32(N), sa: F32(N), cp: -1, cd: 0, d0: 0, cam: F32(9),
    hm: F32(HL), hc: F32(HL), mx: 0, my: 0, mz: 1, rx: 0, ry: -1, gain: 1,
    q0: [], qi: 0, cur: null, ci: 0, hist: [-1, -1], seqAge: 0, inRest: false,
    flash: 0, flAx: 0, flSz: 1, marks: [], lastPi: false, sincePulse: 0,
    col: F32(N * 3), dep: F32(N), px: F32(N), py: F32(N), ord: Int16Array.from({ length: N }, (_, i) => i),
    cm: F32(W), cn: F32(W), ec: F32(12), lc: F32(6), F: F32(NPX * 3), GL: F32(NPX * 3), sc: F32(NPX),
  };
  // the pixels inside the glass, with the direction each one's surface faces (right, up, toward the viewer)
  const ids = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if ((x + 0.5 - CX) ** 2 + (y + 0.5 - CY) ** 2 < (RAD - 0.5) ** 2) ids.push(y * W + x);
  st.gi = Int32Array.from(ids);
  st.gn = F32(ids.length * 3);
  ids.forEach((id, m) => {
    const rx = ((id % W) + 0.5 - CX) / RAD, ry = -(floor(id / W) + 0.5 - CY) / RAD;
    st.gn.set([rx, ry, sqrt(max(0, 1 - rx * rx - ry * ry))], 3 * m);
  });
  buildGlass(st);
  params.st = st;
}

// The part that never moves: the glass ball with its rim and halo, and the ground of the signal.
function buildGlass(st) {
  const G = st.GL;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let r = 0, g = 0, b = 0;
      const dx = x + 0.5 - CX, dy = y + 0.5 - CY, d = sqrt(dx * dx + dy * dy), rho = d / RAD;
      if (d < RAD + 4) {
        const cov = cl(RAD + 0.5 - d, 0, 1);
        const fres = pow(min(rho, 1), 3.2);
        r = 4 + 8 * fres;
        g = 8 + 18 * fres;
        b = 22 + 30 * fres;
        r *= cov; g *= cov; b *= cov;
        const rim = exp(-abs(d - RAD + 0.6) * 0.9);
        r += 16 * rim; g += 36 * rim; b += 54 * rim;
        const halo = d > RAD ? exp(-(d - RAD) * 0.7) * 0.35 : 0;
        r += 8 * halo; g += 22 * halo; b += 42 * halo;
      }
      if (y >= TY0 && y < TY1) {
        const ad = abs(y + 0.5 - YC) / (YC - TY0);
        const gr = 0.55 + 0.45 * (1 - ad * ad);
        r += 15 * gr; g += 16 * gr; b += 42 * gr;
        if (abs(y + 0.5 - YC) < 1.01) { r += 26; g += 38; b += 70; }
      }
      G[o] = r; G[o + 1] = g; G[o + 2] = b;
    }
}

// ---- a sequence of pulses --------------------------------------------------
function genSeq(st) {
  const k = st.k, sc = 1.1 - 0.7 * k[3];
  const rnd = Math.random;
  const err = () => (rnd() < 0.4 ? (rnd() * 2 - 1) * 0.15 : 0);
  const w = [1, 0.95, 0.75];
  for (let i = 0; i < 3; i++) {
    if (i === st.hist[0]) w[i] *= 0.12;
    else if (i === st.hist[1]) w[i] *= 0.55;
  }
  let u = rnd() * (w[0] + w[1] + w[2]), kind = 0;
  while (kind < 2 && u >= w[kind]) u -= w[kind++];
  st.hist[1] = st.hist[0];
  st.hist[0] = kind;
  const steps = [];
  const P = (th, ax, first) => steps.push({ t: 1, th: th * (1 + err()), nom: th, ax, first: !!first });
  const Wt = (sec, rest, until, cap) => steps.push({ t: 0, n: max(1, Math.round(sec / SIM)), rest: !!rest, until: until || 0, nmax: Math.round((cap || sec) / SIM) });
  const a1 = rnd() < 0.5 ? 0 : 1;
  // off resonance by a little in most sequences: the whole fan turns about the vertical as it opens
  st.d0 = rnd() < 0.3 ? 0 : (rnd() * 2 - 1) * 0.5;
  if (kind === 0) {
    const tau = (1.2 + 2.3 * pow(rnd(), 1.2)) * sc;
    P(PI / 2, a1, true);
    Wt(tau);
    P(PI, rnd() < 0.6 ? 1 - a1 : a1);
    Wt(tau);
    Wt(0.9 * tau);
  } else if (kind === 1) {
    const tau = (1.2 + 0.9 * rnd()) * sc;
    const a2 = rnd() < 0.7 ? 1 - a1 : a1;
    const n = 3 + (rnd() < 0.45 ? 1 : 0) + (rnd() < 0.15 ? 1 : 0);
    P(PI / 2, a1, true);
    Wt(tau);
    for (let i = 0; i < n; i++) {
      P(PI, a2);
      Wt(i < n - 1 ? 2 * tau : 1.8 * tau);
    }
  } else {
    const tau = (1.0 + 0.8 * rnd()) * sc, tm = (1.8 + 1.8 * rnd()) * sc;
    P(PI / 2, a1, true);
    Wt(tau);
    P(PI / 2, rnd() < 0.7 ? a1 : 1 - a1);
    Wt(tm);
    P(PI / 2, rnd() < 0.7 ? a1 : 1 - a1);
    Wt(1.8 * tau);
  }
  // the crusher, then a rest until the vertical is back to 0.12 to 0.24, for 0.8 to 3.5 s (scaled by the tempo)
  steps.push({ t: 2 });
  Wt(0.8 * sc, true, 0.12 + 0.12 * rnd(), 3.5 * sc);
  st.q0 = steps;
  st.qi = 0;
}

function startPulse(st) {
  const c = st.cur;
  st.flash = 1;
  st.flAx = c.ax;
  st.flSz = c.nom > 2 ? 1 : 0.7;
  st.lastPi = c.nom > 2;
  st.sincePulse = 0;
  st.marks.push({ i: st.n, big: c.nom > 2 });
  if (c.first) {
    // the receiver is set along the first pulse's free-induction signal: -y after a pulse about x, +x after one about y
    st.rx = c.ax === 0 ? 0 : 1;
    st.ry = c.ax === 0 ? -1 : 0;
    st.seqAge = 0;
  }
}

function stepSim(st) {
  const k = st.k, T2 = T2K / k[2], T1 = T1R * T2;
  const aT = exp(-SIM / T2), aZ = exp(-SIM / T1);
  if (!st.cur) {
    if (st.qi >= st.q0.length) genSeq(st);
    st.cur = st.q0[st.qi++];
    st.ci = 0;
    if (st.cur.t === 1) startPulse(st);
    else if (st.cur.t === 2) {
      // a phase that grows along the offsets by 2.5 to 5.5 turns, a little roughened
      const tw = (Math.random() < 0.5 ? -1 : 1) * (2.5 + 3 * Math.random());
      for (let i = 0; i < N; i++) st.sa[i] = TAU * tw * (st.f[i] - 0.5) + 0.25 * (Math.random() - 0.5);
    }
  }
  const cur = st.cur, X = st.x, Y = st.y, Z = st.z, n = N;
  if (cur.t === 1) {
    const dth = cur.th * (sm((st.ci + 1) / PD) - sm(st.ci / PD)), c = cos(dth), s = sin(dth);
    if (cur.ax === 0)
      for (let i = 0; i < n; i++) {
        const y = Y[i], z = Z[i];
        Y[i] = y * c - z * s;
        Z[i] = y * s + z * c;
      }
    else
      for (let i = 0; i < n; i++) {
        const x = X[i], z = Z[i];
        X[i] = x * c + z * s;
        Z[i] = z * c - x * s;
      }
    st.inRest = false;
  } else if (cur.t === 2) {
    // the crusher turns each spin about the vertical by its own phase over 0.3 s
    const f = sm((st.ci + 1) / SPOIL) - sm(st.ci / SPOIL);
    for (let i = 0; i < n; i++) {
      const a = st.sa[i] * f, c = cos(a), s = sin(a), x = X[i], y = Y[i];
      X[i] = x * c - y * s;
      Y[i] = x * s + y * c;
    }
    st.inRest = false;
  } else {
    const sp = GAMMA * k[1], d0 = st.d0 * sp;
    if (sp !== st.cp || d0 !== st.cd) {
      st.cp = sp;
      st.cd = d0;
      for (let i = 0; i < n; i++) {
        st.cs[i] = cos((st.q[i] * sp + d0) * SIM);
        st.sn[i] = sin((st.q[i] * sp + d0) * SIM);
      }
    }
    const cs = st.cs, sn = st.sn;
    for (let i = 0; i < n; i++) {
      const x = X[i], y = Y[i];
      X[i] = x * cs[i] - y * sn[i];
      Y[i] = x * sn[i] + y * cs[i];
    }
    st.inRest = !!cur.rest;
  }
  let mx = 0, my = 0, mz = 0;
  for (let i = 0; i < n; i++) {
    const x = X[i] * aT, y = Y[i] * aT, z = 1 + (Z[i] - 1) * aZ;
    X[i] = x; Y[i] = y; Z[i] = z;
    mx += x; my += y; mz += z;
  }
  mx /= n; my /= n; mz /= n;
  st.mx = mx; st.my = my; st.mz = mz;
  const h = st.n % HL;
  st.hm[h] = sqrt(mx * mx + my * my);
  st.hc[h] = mx * st.rx + my * st.ry;
  st.n++;
  st.t += SIM;
  st.seqAge += SIM;
  st.sincePulse += SIM;
  st.flash *= exp(-SIM / 0.3);
  // the receiver gain: the largest signal in the window fills the bands; down fast for a bigger one, up slowly when it has scrolled off
  if (st.n % 3 === 0) {
    let pk = 0;
    for (let j = max(0, st.n - TW * 30), e = st.n; j < e; j++) if (st.hm[j % HL] > pk) pk = st.hm[j % HL];
    const target = 1 / max(pk, 0.12);
    st.gain += (target - st.gain) * (target < st.gain ? 0.25 : 0.03);
  }
  st.ci++;
  if (cur.t === 1 ? st.ci >= PD : cur.t === 2 ? st.ci >= SPOIL : cur.until > 0 ? st.ci >= cur.nmax || (st.ci >= cur.n && mz >= cur.until) : st.ci >= cur.n) st.cur = null;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 1, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 4), cl(kv[2], 1, 3), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    // 24 s before the first frame, then on to just after a pi pulse, with the fan wide open and about to close
    while (st.t < PRE) stepSim(st);
    for (let g = 0; g < 3600 && !(st.lastPi && !st.inRest && st.cur && st.cur.t === 0 && st.sincePulse > 0.3 && st.seqAge > 4); g++) stepSim(st);
    st.marks = st.marks.filter((m) => st.n - m.i < TW * 30 + 60);
  }
  st.acc += cl(dt || 0, 0, 0.1);
  while (st.acc >= SIM) {
    stepSim(st);
    st.acc -= SIM;
  }
}

// ---- drawing ---------------------------------------------------------------
// The drawn length of a vector of length l (in units of the receiver gain).
const lenMap = (l) => LF + (1 - LF) * pow(min(l, 1), POW);
function dot(F, cx, cy, rad, r, g, b, a) {
  const x0 = max(0, floor(cx - rad - 1)), x1 = min(W - 1, floor(cx + rad + 1));
  const y0 = max(0, floor(cy - rad - 1)), y1 = min(H - 1, floor(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, cv = rad + 0.5 - sqrt(dx * dx + dy * dy);
      if (cv <= 0) continue;
      mix(F, (y * W + x) * 3, r, g, b, a * (cv > 1 ? 1 : cv));
    }
  }
}
// A soft round glow, added.
function glow(F, cx, cy, rad, r, g, b, a) {
  const x0 = max(0, floor(cx - rad)), x1 = min(W - 1, floor(cx + rad));
  const y0 = max(0, floor(cy - rad)), y1 = min(H - 1, floor(cy + rad));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, d = sqrt(dx * dx + dy * dy) / rad;
      if (d >= 1) continue;
      const al = a * (1 - d) * (1 - d), o = (y * W + x) * 3;
      F[o] += r * al;
      F[o + 1] += g * al;
      F[o + 2] += b * al;
    }
  }
}
// A line from (x0, y0) to (x1, y1), 2 * hw LEDs thick, laid over what is there with opacity a. It walks the long axis a LED at a time and fills the LEDs across the short one.
function seg(F, x0, y0, x1, y1, hw, r, g, b, a) {
  const dx = x1 - x0, dy = y1 - y0, len = sqrt(dx * dx + dy * dy);
  if (len < 0.3) {
    dot(F, x0, y0, hw, r, g, b, a);
    return;
  }
  const steep = abs(dy) > abs(dx), u0 = steep ? y0 : x0, v0 = steep ? x0 : y0, du = steep ? dy : dx, dv = steep ? dx : dy;
  const ct = abs(du) / len, sl = dv / du, ul = min(u0, u0 + du), uh = max(u0, u0 + du), half = (hw + 0.5) / ct;
  const nu = steep ? H : W, nv = steep ? W : H;
  for (let iu = max(0, floor(ul)), ie = min(nu - 1, floor(uh)); iu <= ie; iu++) {
    const ov = min(iu + 1, uh) - max(iu, ul);
    if (ov <= 0.02) continue;
    const vc = v0 + (cl(iu + 0.5, ul, uh) - u0) * sl, ca = a * (ov > 1 ? 1 : ov);
    for (let iv = max(0, floor(vc - half)), je = min(nv - 1, floor(vc + half)); iv <= je; iv++) {
      const cv = hw + 0.5 - abs(iv + 0.5 - vc) * ct;
      if (cv > 0) mix(F, (steep ? iu * W + iv : iv * W + iu) * 3, r, g, b, ca * (cv > 1 ? 1 : cv));
    }
  }
}

// One ring of the sphere: kind 0 the equator, 1 the meridian through x, 2 the one through y.
// The ring is drawn into a coverage buffer with max, so its two LEDs of width stay even, then laid over the frame once.
function ring(st, F, kind, base, cr, cg, cb) {
  const sc = st.sc, cm = st.cam;
  for (let i = 0; i < NR; i++) {
    const c = cos((TAU * i) / NR), s = sin((TAU * i) / NR);
    let x, y, z;
    if (kind === 0) { x = c; y = s; z = 0; }
    else if (kind === 1) { x = c; y = 0; z = s; }
    else { x = 0; y = c; z = s; }
    const px = CX + RAD * (cm[0] * x + cm[1] * y + cm[2] * z), py = CY - RAD * (cm[3] * x + cm[4] * y + cm[5] * z);
    const dep = cm[6] * x + cm[7] * y + cm[8] * z;
    const val = base * (0.4 + 0.6 * (0.5 + 0.5 * dep));
    const ia = floor(px - 1.6), ja = floor(py - 1.6);
    for (let iy = ja; iy <= ja + 3; iy++) {
      if (iy < 0 || iy >= H) continue;
      const dy = iy + 0.5 - py;
      for (let ix = ia; ix <= ia + 3; ix++) {
        if (ix < 0 || ix >= W) continue;
        const dx = ix + 0.5 - px, cv = 1.6 - sqrt(dx * dx + dy * dy);
        if (cv <= 0) continue;
        const w = (cv > 1 ? 1 : cv) * val, o = iy * W + ix;
        if (w > sc[o]) sc[o] = w;
      }
    }
  }
  for (let y = CY - RAD - 2; y <= CY + RAD + 2; y++)
    for (let x = CX - RAD - 2; x <= CX + RAD + 2; x++) {
      const o1 = y * W + x, a = sc[o1];
      if (a <= 0) continue;
      sc[o1] = 0;
      mix(F, o1 * 3, cr, cg, cb, a > 1 ? 1 : a);
    }
}

// Two lights of the room, fixed in the world, shade the glass: a cool one that glints and a violet one low on the far side. They slide over the glass as the camera goes round.
const LIGHT = [[0.5, -0.6, 0.62, 0.97], [-0.8, 0.35, -0.2, 0.89]];
function lightGlass(st, F, t) {
  const cm = st.cam, gi = st.gi, gn = st.gn, s = [], c = st.lc;
  // the colours of the lights drift: the cool one between teal and blue, the other between blue and magenta
  hsv(0.58 + 0.08 * sin((TAU * t) / 41.3 + st.ph[0]) + 0.04 * sin((TAU * t) / 97.1 + st.ph[1]), 0.6, 0.15, c, 0);
  hsv(0.8 + 0.1 * sin((TAU * t) / 33.7 + st.ph[2]), 0.75, 0.11, c, 3);
  for (const l of LIGHT) for (let r = 0; r < 3; r++) s.push((cm[3 * r] * l[0] + cm[3 * r + 1] * l[1] + cm[3 * r + 2] * l[2]) / l[3]);
  for (let m = 0, e = gi.length; m < e; m++) {
    const nx = gn[3 * m], ny = gn[3 * m + 1], nz = gn[3 * m + 2];
    const i1 = nx * s[0] + ny * s[1] + nz * s[2], i2 = nx * s[3] + ny * s[4] + nz * s[5];
    const q = i1 * i1, a = i1 > 0 ? 0.45 * q + q ** 5 : 0, b = i2 > 0 ? i2 * i2 : 0, o = gi[m] * 3;
    F[o] += c[0] * a + c[3] * b;
    F[o + 1] += c[1] * a + c[4] * b;
    F[o + 2] += c[2] * a + c[5] * b;
  }
}

function paintTrace(st, F, hue) {
  const n = st.n, hm = st.hm, hc = st.hc, jEnd = n - 1 + st.acc / SIM, cm = st.cm, cn = st.cn, gn = st.gain;
  for (let c = 0; c < W; c++) {
    const j = jEnd - (W - (c + 0.5)) * SPP, j0 = floor(j), fr = j - j0;
    let m = 0, s = 0;
    if (j0 >= 0) {
      const a = j0 % HL, b = min(j0 + 1, n - 1) % HL;
      m = hm[a] * (1 - fr) + hm[b] * fr;
      s = hc[a] * (1 - fr) + hc[b] * fr;
    }
    cm[c] = pow(min(max(m * gn, 0), 1.15), POW) * SC;
    cn[c] = (s < 0 ? -1 : 1) * pow(min(abs(s) * gn, 1.15), POW) * SC;
  }
  const E = st.ec;
  for (let c = 0; c < W; c++) {
    const mh = cm[c], sh = cn[c];
    if (mh < 0.15) continue;
    // the envelope's colour drifts with the time of its column
    const tj = (jEnd - (W - (c + 0.5)) * SPP) * SIM;
    hsv(hue + 0.3 + 0.15 * sin((TAU * tj) / 37.1 + st.ph[6]) + 0.08 * sin((TAU * tj) / 71.3 + st.ph[7]), 0.72, 0.8, E, 0);
    hsv(hue + 0.6 + 0.06 * sin((TAU * tj) / 29.3 + st.ph[3]), 0.5, 1, E, 3);
    const gl = min(1, mh * 0.5);
    for (let y = TY0; y < TY1; y++) {
      const dyy = y + 0.5 - YC, ad = abs(dyy), o = (y * W + c) * 3;
      const inside = cl(mh - ad + 0.5, 0, 1);
      const edge = ad - mh;
      let v = inside * (0.38 + 0.34 * (1 - ad / (mh + 1.5)));
      v += exp(-abs(edge) * 0.8) * 0.36 * gl;
      if (edge > 0) v += exp(-edge * 0.5) * 0.16 * gl;
      if (v > 1.1) v = 1.1;
      F[o] += E[0] * v;
      F[o + 1] += E[1] * v;
      F[o + 2] += E[2] * v;
      // the signed part
      const pu = -dyy, ash = abs(sh);
      if (ash > 0.15) {
        let cs;
        if (sh > 0) cs = cl(sh - pu + 0.5, 0, 1) * cl(pu + 0.5, 0, 1);
        else cs = cl(pu - sh + 0.5, 0, 1) * cl(-pu + 0.5, 0, 1);
        if (cs > 0) {
          const k = sh > 0 ? 3 : 6;
          mix(F, o, E[k], E[k + 1], E[k + 2], cs * 0.9 * (0.5 + 0.5 * cl(abs(pu) / ash, 0, 1)));
        }
      }
    }
  }
  // pulse marks
  const marks = st.marks;
  for (let m = marks.length - 1; m >= 0; m--) {
    const x = W - (jEnd - marks[m].i) / SPP;
    if (x < -2) {
      marks.splice(m, 1);
      continue;
    }
    const big = marks[m].big, capH = big ? 7 : 4;
    const ia = max(0, floor(x - 1)), ib = min(W - 1, floor(x + 1));
    for (let ix = ia; ix <= ib; ix++) {
      const cv = cl(1.0 + 0.5 - abs(ix + 0.5 - x), 0, 1);
      if (cv <= 0) continue;
      for (let y = TY0; y < TY1; y++) {
        const o = (y * W + ix) * 3, top = y - TY0 < capH || TY1 - 1 - y < capH;
        mix(F, o, 255, 240, 190, cv * (top ? 0.9 : 0.14));
      }
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const F = st.F, k = st.k, t = st.t + st.acc;
  F.set(st.GL);
  // the camera
  const az = 0.12 * t + 0.55 * sin((TAU * t) / 31.7 + st.ph[0]) + 0.2 * sin((TAU * t) / 53.9 + st.ph[1]);
  const el = 0.5 + 0.15 * sin((TAU * t) / 19.3 + st.ph[2]) + 0.07 * sin((TAU * t) / 43.9 + st.ph[3]);
  const ro = 0.3 * sin((TAU * t) / 27.1 + st.ph[4]) + 0.15 * sin((TAU * t) / 61.3 + st.ph[5]);
  const ca = cos(az), sa = sin(az), ce = cos(el), se = sin(el), cr = cos(ro), sr = sin(ro), cm = st.cam;
  // screen right, up and depth of each world axis, rolled about the line of sight
  cm[0] = ca * cr - se * sa * sr; cm[1] = -sa * cr - se * ca * sr; cm[2] = -ce * sr;
  cm[3] = ca * sr + se * sa * cr; cm[4] = -sa * sr + se * ca * cr; cm[5] = ce * cr;
  cm[6] = -ce * sa; cm[7] = -ce * ca; cm[8] = se;
  const hue = HU0 + k[0], E = st.ec;
  hsv(hue + 0.02, 0.5, 1, E, 6);
  paintTrace(st, F, hue);
  lightGlass(st, F, t);

  // rings; the meridian a pulse turns the spins in lights up
  const fl = st.flash;
  ring(st, F, 0, 0.5, 120, 160, 215);
  const fx = st.flAx === 0 ? 2 : 1, ff = fl * st.flSz;
  for (let m = 1; m <= 2; m++) {
    const h = fx === m ? ff : 0;
    ring(st, F, m, 0.5 + 0.9 * h, 100 + 155 * h, 170 + 70 * h, 215 - 50 * h);
  }

  // the vectors, far to near
  const X = st.x, Y = st.y, Z = st.z, px = st.px, py = st.py, dep = st.dep, col = st.col, ord = st.ord, f = st.f;
  const wp = st.wp, ww = st.ww, gv = cl(st.gain, 1, 3.5);
  // the rainbow slides a little with time, as the carrier drifts
  const hd = hue + 0.06 * sin((TAU * t) / 47.3 + st.ph[4]) + 0.03 * sin((TAU * t) / 113.7 + st.ph[5]);
  for (let i = 0; i < N; i++) {
    // the spins near equilibrium wobble, so the colours show round the arrow
    const z0 = Z[i], x0 = X[i] + 0.1 * z0 * sin(ww[2 * i] * t + wp[2 * i]), y0 = Y[i] + 0.1 * z0 * sin(ww[2 * i + 1] * t + wp[2 * i + 1]);
    const L = sqrt(x0 * x0 + y0 * y0 + z0 * z0), g = L > 1e-4 ? lenMap(L * gv) / L : 0;
    const x = x0 * g, y = y0 * g, z = L > 1e-4 ? z0 * g : LF;
    px[i] = CX + RAD * (cm[0] * x + cm[1] * y + cm[2] * z);
    py[i] = CY - RAD * (cm[3] * x + cm[4] * y + cm[5] * z);
    dep[i] = cm[6] * x + cm[7] * y + cm[8] * z;
    const hh = hd + 0.625 * f[i];
    dim(hh, 0.9 - 0.12 * max(0, dep[i]), 0.72 + 0.28 * dep[i], col, 3 * i);
  }
  for (let i = 1; i < N; i++) {
    const v = ord[i], dv = dep[v];
    let j = i - 1;
    while (j >= 0 && dep[ord[j]] > dv) {
      ord[j + 1] = ord[j];
      j--;
    }
    ord[j + 1] = v;
  }
  // a soft halo round each tip
  for (let i = 0; i < N; i++) {
    const o = 3 * i, a = 0.055 + 0.06 * (0.5 + 0.5 * dep[i]);
    glow(F, px[i], py[i], 6.5, col[o], col[o + 1], col[o + 2], a);
  }
  for (let m = 0; m < N; m++) {
    const i = ord[m], o = 3 * i;
    seg(F, CX, CY, px[i], py[i], 1.0, col[o], col[o + 1], col[o + 2], 0.95);
    dot(F, px[i], py[i], 1.7, col[o], col[o + 1], col[o + 2], 1);
  }

  // the flash of a pulse where its axis meets the sphere
  if (fl > 0.02) {
    const ax = st.flAx === 0 ? 1 : 0, ay = st.flAx === 0 ? 0 : 1;
    for (let s = -1; s <= 1; s += 2) {
      const x = s * ax, y = s * ay, near = 0.5 + 0.5 * (cm[6] * x + cm[7] * y);
      glow(F, CX + 0.86 * RAD * (cm[0] * x + cm[1] * y), CY - 0.86 * RAD * (cm[3] * x + cm[4] * y), 9 * (0.6 + 0.4 * st.flSz), 255, 235, 170, ff * (0.55 + 0.8 * near));
    }
  }

  // the net magnetisation
  const ml = sqrt(st.mx * st.mx + st.my * st.my + st.mz * st.mz), gs = ml > 1e-4 ? (0.95 * lenMap(ml * gv)) / ml : 0;
  const nx = st.mx * gs, ny = st.my * gs, nz = st.mz * gs;
  const tx = CX + RAD * (cm[0] * nx + cm[1] * ny + cm[2] * nz), ty = CY - RAD * (cm[3] * nx + cm[4] * ny + cm[5] * nz);
  const alen = sqrt((tx - CX) ** 2 + (ty - CY) ** 2), ux = alen > 0.5 ? (tx - CX) / alen : 0, uy = alen > 0.5 ? (ty - CY) / alen : -1;
  seg(F, CX, CY, tx, ty, 4.2, 255, 190, 90, 0.12);
  seg(F, CX, CY, tx, ty, 2.8, 255, 205, 110, 0.2);
  seg(F, CX, CY, tx, ty, 1.35, 255, 244, 196, 0.96);
  for (let h = 0; h < 4; h++) dot(F, tx - ux * h * 1.3, ty - uy * h * 1.3, 3.0 - 0.6 * h, 255, 244, 196, 0.96);
  glow(F, tx, ty, 6, 255, 200, 100, 0.35);
  dot(F, CX, CY, 2.6, 255, 246, 210, 1);
  glow(F, CX, CY, 8, 255, 210, 120, 0.3);

  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, floor(min(255, F[o])), floor(min(255, F[o + 1])), floor(min(255, F[o + 2])));
}
