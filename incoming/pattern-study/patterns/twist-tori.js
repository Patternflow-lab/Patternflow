// ===== Patternflow pattern =====
// Title:   Twist Tori
// Family:  twistmap
// Idea:    Every LED is the starting point of its own orbit of a kicked-rotor twist map and is painted by the rotation number that orbit settles to, so invariant circles are smooth nested bands of amber, gold and rose, a resonance island is a flat patch of turquoise with its own nested rings inside, and the chaotic sea is dim wine and umber smoke, while the kick strength wanders and islands swell, chains break, tori are torn up and new islands open for ever.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the standard map or kicked rotor (Boris Chirikov 1969 and John Taylor, year from memory), invariant circles and their breakdown (Kolmogorov 1954, Arnold 1963, Moser 1962), island chains at rational rotation numbers (Poincare 1912 and George Birkhoff 1913, years from memory), the golden torus breaking near K = 0.9716 (John Greene, 1979), colouring a phase portrait by the rotation number of each orbit instead of plotting its points (frequency-map analysis, Jacques Laskar, 1990, year from memory), and the weighted Birkhoff average that makes a smooth-window mean of a quasi-periodic orbit converge fast (Das and Yorke, 2016, year from memory); here a cascade of three exponential means plays that window. Pattern round 327.
// Round:   327
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Kick=0..4, Harmonic=-1..1, Memory=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together, the turquoise of the islands too; at 0 the bands run amber, gold, rose and wine over a ground of umber and wine smoke.
// Knob 2: Kick. 0 to 4, opening at 2. The centre of the kick strength K of the map: 0.45 at 0, 0.73 at the opening, 1.08 at 3 and 1.57 at 4. K also wanders on its own, 0.22, 0.17 and 0.11 on beats of 53, 89 and 149 s plus a slow random walk of up to 0.35, and is held between 0.28 and 2.45, so the picture never settles. Low, the panel is nested bands round one big island with chains of turquoise islands between them; near 1 the chains swell, the last bands tear and smoke opens between the islands; high, smoke fills most of the panel round the main island and a few small ones.
// Knob 3: Harmonic. -1 to 1, opening at 0. The size h of a second harmonic in the kick: 0.03 at -1, 0.11 at 0 and 0.40 at 1, which also swells and shrinks by about a quarter on its own and has a phase turning once in about five minutes. Low, the island and the bands are nearly mirror symmetric; high, islands go lopsided and split, the bands are pulled crooked and smoke opens between them even at a small K.
// Knob 4: Memory. -1 to 1, opening at 0.06. How long the orbit averages run, 41 iterations at -1, 139 at the opening and 410 at 1 (an orbit is stepped 8 times a frame, so 5 frames to 51). Short, the picture follows a change of K within a second and the rims of islands are soft with a smoky ring; long, the bands are crisp, a restarted orbit takes up to 5 s to settle and the rims stay ragged for longer.
//
// How it works. The map is p' = p + (K / 2 pi) (sin 2 pi x + h sin(4 pi x + phi)), x' = x + p', with x taken mod 1 and p left as a real number, so the displacement of an orbit in one step is p' and its rotation number is the mean of p'. Each LED is the start of one orbit, x across a window half a turn wide and p down a window one unit tall, so one LED is the same step in x and in p. The window drifts slowly (its corner moves by 0.2 either way, in x on a beat of 25 minutes and in p on one of 20) and shears a little, so the main island is not held in one place. All 8192 orbits are stepped 8 times a frame and each keeps two means of p', a long one and a short one (a third as long), each a cascade of three exponential filters, which is a smooth window: an orbit on an invariant circle then reads its rotation number to about 1e-4. Colour is the long mean through a palette that repeats every half unit of rotation number. Where the two means agree the orbit is regular and the colour is full; where they part, and for a few seconds after they last parted, the orbit is chaotic and the LED goes to smoke. An orbit whose mean sits within 3e-4 of a rational p/q with q up to 8 is locked in an island of that chain and is drawn turquoise. The size of the orbit's own wobble in p brightens it and moves it along the palette, which draws the rings inside an island. Since the map repeats every unit of p, an orbit that has drifted whole units from its LED is moved back by exactly that many, with all its means.
// Keeping it clean. The regularity, the band colour and the turquoise are blurred over about two LEDs before they meet, the turquoise after the blur so it does not pass through olive. An orbit is restarted from its own LED on a clock of 3 to 20 s of its own, or when it is regular but its rotation number lies further from its LED than its own wobble allows (after K has fallen and a chaotic one settled somewhere else). A regular one holds the picture it showed until the new orbit has converged, and one that lost its place goes to smoke first; a chaotic one keeps the offsets of its means, so nothing blinks. Smoke is umber and wine lifted by how wild the orbits are, by the glow of the bands near it and by 64 haze lobes, each with a drift, a size, a tint and a wave of its own on clocks of 19 to 170 s, which add or take away colour and light over the whole panel and are not in the model.

const W = 64;
const H = 128;
const N = W * H;
const { floor, sin, cos, exp, sqrt, abs, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;

const NIT = 8;              // orbit steps per frame at 30 fps
const PPER = 0.5;           // the palette repeats every half unit of rotation number

// ---- palette ---------------------------------------------------------------------------------
// stops round the cycle: amber, gold, pale gold, rose, deep rose, coral, back to amber
const PAL = [
  [0.0, 255, 132, 22],
  [0.17, 255, 190, 44],
  [0.3, 255, 214, 100],
  [0.5, 255, 98, 112],
  [0.68, 226, 52, 128],
  [0.84, 236, 84, 62],
  [1.0, 255, 132, 22],
];
const PN = 512;
const PALUT = new Float32Array(PN * 3);
for (let i = 0; i < PN; i++) {
  const t = i / PN;
  let k = 0;
  while (k < PAL.length - 2 && t > PAL[k + 1][0]) k++;
  const a = PAL[k], b = PAL[k + 1];
  const u = (t - a[0]) / (b[0] - a[0]);
  for (let c = 0; c < 3; c++) PALUT[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
}
const TURQ = [38, 214, 190];
const UMBER = [158, 62, 30];
const WINE = [150, 30, 76];

// ---- knobs -----------------------------------------------------------------------------------
function knobSet(kv) {
  const k1 = isFinite(kv[0]) ? kv[0] : 0;
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  return {
    hue: cl(k1, 0, 1),
    kc: 0.45 + 0.07 * cl(k2, 0, 4) * cl(k2, 0, 4),
    h: 0.11 * exp(1.3 * cl(k3, -1, 1)),
    mem: 130 * exp(1.15 * cl(k4, -1, 1)),
  };
}

// ---- state -----------------------------------------------------------------------------------
const NLOBE = 64;
const LPER = Array.from({ length: NLOBE }, (_, k) => 29 + ((k * 53) % 101));
const APER = Array.from({ length: NLOBE }, (_, k) => 19 + ((k * 31) % 61));
const GW = 17, GH = 33;     // coarse grid of the haze, cell 4 LED
const CW = 16, CH = 32;     // and of the glow

function initState(kv) {
  const kn = knobSet(kv);
  const st = {
    kn, t: 0, acc: 0, frame: 0,
    X: new Float64Array(N), P: new Float64Array(N),
    A1: new Float64Array(N), A2: new Float64Array(N), A3: new Float64Array(N),
    B1: new Float64Array(N), B2: new Float64Array(N), B3: new Float64Array(N),
    V: new Float64Array(N),
    tre: new Int32Array(N), hold: new Int32Array(N), hk: new Uint8Array(N),
    fw: new Float32Array(N), fd: new Float32Array(N), fa: new Float32Array(N),
    gl: new Float32Array(N), gq: new Float32Array(N), g: new Float32Array(N), gr: new Float32Array(N), gg: new Float32Array(N), gb: new Float32Array(N), gs: new Float32Array(N),
    t1: new Float32Array(N), t2: new Float32Array(N),
    cg: new Float32Array(CW * CH), cr: new Float32Array(CW * CH), cgg: new Float32Array(CW * CH), cb: new Float32Array(CW * CH), ct: new Float32Array(CW * CH),
    out: new Uint8Array(N * 3),
    // slow drivers of the map
    ph: new Float64Array(24), om: new Float64Array(24),
    ou: 0, ou2: 0,
    K: kn.kc, hh: kn.h, phi: 0, x0: 0.32, p0: -0.3, tilt: 0,
    lph: new Float64Array(NLOBE * 3), lom: new Float64Array(NLOBE * 3),
    lr: new Float64Array(NLOBE), lc: new Float64Array(NLOBE),
    haze: new Float32Array(GW * GH * 4),
  };
  const per = [53, 89, 149, 79, 131, 241, 1500, 1200, 710, 191, 259, 311, 47, 89, 137, 173, 229, 283, 331, 397, 421, 463, 509, 563];
  for (let k = 0; k < 24; k++) { st.ph[k] = TAU * Math.random(); st.om[k] = TAU / (per[k] * (0.95 + 0.1 * Math.random())); }
  for (let k = 6; k < 10; k++) st.ph[k] = 0.5 * gauss();
  for (let k = 0; k < NLOBE * 3; k++) {
    st.lph[k] = TAU * Math.random();
    const base = (k % 3 === 2) ? APER[k / 3 | 0] : LPER[k / 3 | 0] * (1.0 + 0.3 * (k % 3));
    st.lom[k] = TAU / (base * (0.9 + 0.2 * Math.random()));
  }
  for (let k = 0; k < NLOBE; k++) { st.lr[k] = 7 + 9 * Math.random(); st.lc[k] = Math.random(); }
  drive(st, 0);
  st.ou = 0; st.ou2 = 0;
  for (let i = 0; i < N; i++) {
    st.tre[i] = 200 + floor(Math.random() * 420);
    seedPixel(st, i);
    st.A1[i] = st.A2[i] = st.A3[i] = st.B1[i] = st.B2[i] = st.B3[i] = st.P[i];
    st.V[i] = 0.01;
  }
  return st;
}

// where pixel i sits in the phase plane now
function coordX(st, i, p) {
  const u = (i % W + 0.5) / W;
  return st.x0 + 0.5 * u + st.tilt * (p - st.p0 - 0.5);
}
function coordP(st, i) { return st.p0 + (floor(i / W) + 0.5) / H; }

function seedPixel(st, i) {
  const p = coordP(st, i);
  let x = coordX(st, i, p);
  x -= floor(x);
  st.X[i] = x; st.P[i] = p;
}

// the slow drivers: K, h, phi, the window
function drive(st, d) {
  const kn = st.kn, ph = st.ph;
  for (let k = 0; k < 24; k++) ph[k] += st.om[k] * d;
  const rw = sqrt(d);
  st.ou += -st.ou * d / 100 + 0.2 * rw * gauss() * 0.14;
  st.ou = cl(st.ou, -0.35, 0.35);
  st.ou2 += -st.ou2 * d / 140 + 0.2 * rw * gauss() * 0.4;
  st.ou2 = cl(st.ou2, -0.5, 0.5);
  const w = (0.22 * sin(ph[0]) + 0.17 * sin(ph[1]) + 0.11 * sin(ph[2]) + st.ou) * sm(0, 25, st.t);
  st.K = cl(kn.kc + w, 0.28, 2.45);
  st.hh = cl(kn.h * (1 + (0.28 * sin(ph[3]) + 0.18 * sin(ph[4]) + st.ou2) * sm(0, 25, st.t)), 0.03, 1.3);
  st.phi = ph[10] + 0.5 * sin(ph[11]);
  st.x0 = 0.32 + 0.2 * sin(ph[6]);
  st.p0 = -0.3 + 0.2 * sin(ph[7]);
  st.tilt = 0.1 * sin(ph[8]) + 0.04 * sin(ph[9]);
}

// ---- the map: steps every orbit and reads out its means -----------------------------------------------
function iterate(st, n) {
  const { X, P, A1, A2, A3, B1, B2, B3, V } = st;
  const kc = st.K / TAU, h = st.hh, phi = st.phi;
  const la = 3 / st.kn.mem, lb = 3 / (st.kn.mem / 3.2), lv = 3 / st.kn.mem;
  for (let i = 0; i < N; i++) {
    let x = X[i], p = P[i];
    let a1 = A1[i], a2 = A2[i], a3 = A3[i], b1 = B1[i], b2 = B2[i], b3 = B3[i], v = V[i];
    for (let s = 0; s < n; s++) {
      const th = TAU * x;
      p += kc * (sin(th) + h * sin(2 * th + phi));
      x += p;
      x -= floor(x);
      a1 += (p - a1) * la; a2 += (a1 - a2) * la; a3 += (a2 - a3) * la;
      b1 += (p - b1) * lb; b2 += (b1 - b2) * lb; b3 += (b2 - b3) * lb;
      const e = p - a3;
      v += (e * e - v) * lv;
    }
    X[i] = x; P[i] = p;
    A1[i] = a1; A2[i] = a2; A3[i] = a3; B1[i] = b1; B2[i] = b2; B3[i] = b3; V[i] = v;
  }
}

// reading and restarting, once a frame
function readout(st, first) {
  const { P, A1, A2, A3, B1, B2, B3, V, tre, hold, hk, fw, fd, fa } = st;
  const mem = st.kn.mem;
  const holdN = Math.ceil(3 * mem / NIT);
  for (let i = 0; i < N; i++) {
    const pp = coordP(st, i);
    // the map repeats every unit of p, so an orbit that has drifted whole units away is moved back exactly
    const J = Math.round(P[i] - pp);
    if (J !== 0) {
      P[i] -= J; A1[i] -= J; A2[i] -= J; A3[i] -= J; B1[i] -= J; B2[i] -= J; B3[i] -= J; fw[i] -= J;
    }
    const w = A3[i], d = abs(A3[i] - B3[i]), sg = sqrt(V[i]);
    if (hold[i] > 0) {
      // the new orbit is still settling: the LED keeps what it showed (or, after a lost orbit, goes to smoke)
      if (--hold[i] === 0) { fw[i] = w; fa[i] = sg; fd[i] = hk[i] ? 0.04 : d; hk[i] = 0; }
    } else if (first) {
      fw[i] = w; fd[i] = d; fa[i] = sg;
    } else {
      const dw = w - fw[i];
      fw[i] += abs(dw) > 0.06 ? dw : dw * 0.3;
      fd[i] = d > fd[i] ? d : fd[i] * (d < 0.004 ? 0.93 : 0.985);
      fa[i] += (sg - fa[i]) * 0.1;
    }
    if (first) continue;
    // restart from the LED's own coordinates, on a clock of its own or when the orbit has lost its place
    let why = 0;
    if (--tre[i] <= 0) why = 1;
    else if (hold[i] === 0 && d < 0.004) {
      const m = w - pp, mm = m - Math.round(m);
      if (abs(mm) > 2.3 * sg + 0.015) why = 3;
    }
    if (!(abs(P[i]) < 1e6)) why = 4;
    if (why) {
      const chaotic = fd[i] > 0.012 && why !== 4;
      tre[i] = (chaotic ? 90 : 210) + floor(Math.random() * (chaotic ? 260 : 400));
      let x = coordX(st, i, pp);
      x -= floor(x);
      if (chaotic) {
        // a wild orbit keeps what its means say, shifted with it, so the smoke does not blink
        const sh = pp - P[i];
        A1[i] += sh; A2[i] += sh; A3[i] += sh; B1[i] += sh; B2[i] += sh; B3[i] += sh;
        st.X[i] = x; P[i] = pp;
      } else {
        st.X[i] = x; P[i] = pp;
        A1[i] = A2[i] = A3[i] = B1[i] = B2[i] = B3[i] = pp;
        if (why === 4) V[i] = 0.01;
        hold[i] = holdN;
        if (why === 3) { hk[i] = 1; fd[i] = 0.04; }
      }
    }
  }
}

export function setup(params) { params.st = null; }

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  if (!st.warm) {
    st.warm = 1;
    const wn = Math.ceil(3.5 * st.kn.mem / 100);
    for (let k = 0; k < wn; k++) iterate(st, 100);
    readout(st, true);
  }
  st.t += d;
  drive(st, d);
  st.acc += d * 30 * NIT;
  const n = floor(st.acc);
  st.acc -= n;
  if (n > 0) iterate(st, n);
  readout(st, false);
  st.frame++;
  haze(st);
}

// ---- haze lobes: independent slow clocks, none of them in the model ---------------------------------
// six warm tints; a lobe adds its tint to the smoke where its own wave is positive and takes it away where it is negative
const TINT = [[110, 34, 0], [64, 0, 44], [92, 54, 10], [54, 8, 36], [78, 22, 18], [38, 30, 0]];
function haze(st) {
  const hz = st.haze, lph = st.lph;
  hz.fill(0);
  for (let k = 0; k < NLOBE; k++) {
    const a = lph[k * 3], b = lph[k * 3 + 1], c = lph[k * 3 + 2];
    const cx = 32 + 36 * sin(a), cy = 64 + 70 * sin(b + 1.3 * sin(a));
    const amp = sin(c);
    const r = st.lr[k];
    const r2 = r * r * 2;
    const tn = TINT[k % 6];
    const sg = (k >> 1) % 3 === 2 ? -0.7 : 1;
    for (let gy = 0; gy < GH; gy++) {
      const dy = gy * 4 - cy;
      for (let gx = 0; gx < GW; gx++) {
        const dx = gx * 4 - cx;
        const e = exp(-(dx * dx + dy * dy * 0.4) / r2) * amp * sg;
        const o = (gy * GW + gx) * 4;
        hz[o] += e * tn[0]; hz[o + 1] += e * tn[1]; hz[o + 2] += e * tn[2]; hz[o + 3] += e * (st.lc[k] - 0.5) * 2;
      }
    }
  }
  for (let k = 0; k < NLOBE * 3; k++) lph[k] += st.lom[k] * 1 / 30;
}

// ---- drawing ---------------------------------------------------------------------------------
// separable blur [1 4 6 4 1] / 16 of one field, edges clamped
function blur(src, dst, tmp) {
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) {
      const xm2 = x < 2 ? 0 : x - 2, xm1 = x < 1 ? 0 : x - 1, xp1 = x > W - 2 ? W - 1 : x + 1, xp2 = x > W - 3 ? W - 1 : x + 2;
      tmp[r + x] = (src[r + xm2] + 4 * src[r + xm1] + 6 * src[r + x] + 4 * src[r + xp1] + src[r + xp2]) * 0.0625;
    }
  }
  for (let y = 0; y < H; y++) {
    const ym2 = y < 2 ? 0 : y - 2, ym1 = y < 1 ? 0 : y - 1, yp1 = y > H - 2 ? H - 1 : y + 1, yp2 = y > H - 3 ? H - 1 : y + 2;
    for (let x = 0; x < W; x++) {
      dst[y * W + x] = (tmp[ym2 * W + x] + 4 * tmp[ym1 * W + x] + 6 * tmp[y * W + x] + 4 * tmp[yp1 * W + x] + tmp[yp2 * W + x]) * 0.0625;
    }
  }
}

// the picture at a quarter of the size, blurred wide: the glow the bands throw on the smoke next to them
function coarse(st) {
  const { g, gr, gg, gb, cg, cr, cgg, cb, ct } = st;
  cg.fill(0); cr.fill(0); cgg.fill(0); cb.fill(0);
  for (let y = 0; y < H; y++) {
    const cy = y >> 2;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, c = cy * CW + (x >> 2);
      cg[c] += g[i]; cr[c] += gr[i]; cgg[c] += gg[i]; cb[c] += gb[i];
    }
  }
  for (const f of [cg, cr, cgg, cb]) {
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
        const xm = x > 0 ? x - 1 : 0, xp = x < CW - 1 ? x + 1 : x;
        ct[y * CW + x] = (f[y * CW + xm] + 2 * f[y * CW + x] + f[y * CW + xp]) * 0.25;
      }
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
        const ym = y > 0 ? y - 1 : 0, yp = y < CH - 1 ? y + 1 : y;
        f[y * CW + x] = (ct[ym * CW + x] + 2 * ct[y * CW + x] + ct[yp * CW + x]) * 0.25;
      }
    }
  }
}

function paint(st) {
  const { fw, fd, fa, g, gl: gk2, gq, gr, gg, gb, gs, t1, t2, out, cg, cr, cgg, cb } = st;
  const hue = st.kn.hue;
  const hz = st.haze;
  // per pixel: regularity, band colour, smoke strength
  for (let i = 0; i < N; i++) {
    const w = fw[i], d = fd[i];
    const reg = 1 - sm(0.004, 0.03, d);
    // distance to the nearest rational p/q with q up to 8, in rotation number
    let near = 1;
    let qb = 1;
    for (let q = 1; q <= 8; q++) {
      const e = abs(w * q - Math.round(w * q)) / q;
      if (e < near) { near = e; qb = q; }
    }
    const lock = (1 - sm(0.00012, 0.00032, near)) * (qb > 1 ? 1 : 0.2);
    const x = i % W, y = (i / W) | 0;
    const hi = ((y >> 2) * GW + (x >> 2)) * 4;
    // the wobble of the orbit draws the rings inside a band or an island: brighter and a step along the palette towards the rim
    const wob = sm(0.0, 0.2, fa[i]);
    let ti = w / PPER + 0.0012 * (hz[hi] - hz[hi + 2]) + 0.14 * wob;
    ti -= floor(ti);
    const pi = ((ti * PN) | 0) * 3;
    const ring = (0.78 + 0.22 * wob) * (0.95 + 0.05 * cos(fa[i] * 140));
    g[i] = reg;
    gk2[i] = reg * lock; gq[i] = reg * ring;
    gr[i] = reg * PALUT[pi] * ring; gg[i] = reg * PALUT[pi + 1] * ring; gb[i] = reg * PALUT[pi + 2] * ring;
    gs[i] = (1 - reg) * sm(0.01, 0.3, d);
  }
  blur(g, t1, t2); g.set(t1);
  blur(gr, t1, t2); gr.set(t1);
  blur(gg, t1, t2); gg.set(t1);
  blur(gb, t1, t2); gb.set(t1);
  blur(gs, t1, t2); gs.set(t1);
  blur(gk2, t1, t2); gk2.set(t1);
  blur(gq, t1, t2); gq.set(t1);
  blur(g, t1, t2); blur(t1, g, t2);
  coarse(st);
  const cs = cos(hue * TAU), sn = sin(hue * TAU);
  // luma-keeping rotation about the grey axis (YIQ)
  const m00 = 0.299 + 0.701 * cs + 0.168 * sn, m01 = 0.587 - 0.587 * cs + 0.330 * sn, m02 = 0.114 - 0.114 * cs - 0.497 * sn;
  const m10 = 0.299 - 0.299 * cs - 0.328 * sn, m11 = 0.587 + 0.413 * cs + 0.035 * sn, m12 = 0.114 - 0.114 * cs + 0.292 * sn;
  const m20 = 0.299 - 0.3 * cs + 1.25 * sn, m21 = 0.587 - 0.588 * cs - 1.05 * sn, m22 = 0.114 + 0.886 * cs - 0.203 * sn;
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i / W) | 0;
    // haze, 4 LED cells, bilinear
    const fx = x / 4, fy = y / 4;
    const x0 = floor(fx), y0 = floor(fy);
    const ux = fx - x0, uy = fy - y0;
    const x1 = min(x0 + 1, GW - 1), y1 = min(y0 + 1, GH - 1);
    const h00 = (y0 * GW + x0) * 4, h10 = (y0 * GW + x1) * 4, h01 = (y1 * GW + x0) * 4, h11 = (y1 * GW + x1) * 4;
    const hw = (o) => (hz[h00 + o] * (1 - ux) + hz[h10 + o] * ux) * (1 - uy) + (hz[h01 + o] * (1 - ux) + hz[h11 + o] * ux) * uy;
    const hr = cl(hw(0), -45, 120), hg = cl(hw(1), -45, 120), hb = cl(hw(2), -45, 120), hm = cl(0.5 + 0.7 * hw(3), 0, 1);
    // glow, cell centres
    const qx = cl((x + 0.5) / 4 - 0.5, 0, CW - 1), qy = cl((y + 0.5) / 4 - 0.5, 0, CH - 1);
    const qx0 = floor(qx), qy0 = floor(qy), vx = qx - qx0, vy = qy - qy0;
    const qx1 = min(qx0 + 1, CW - 1), qy1 = min(qy0 + 1, CH - 1);
    const c00 = qy0 * CW + qx0, c10 = qy0 * CW + qx1, c01 = qy1 * CW + qx0, c11 = qy1 * CW + qx1;
    const wgt = (a) => (a[c00] * (1 - vx) + a[c10] * vx) * (1 - vy) + (a[c01] * (1 - vx) + a[c11] * vx) * vy;
    const gsum = wgt(cg);
    const gl = gsum * 0.0625;
    const glk = gsum > 0.4 ? 1 / gsum : 0;
    const gx = wgt(cr) * glk, gy = wgt(cgg) * glk, gz = wgt(cb) * glk;
    let gw = g[i];
    const gk = gw > 0.02 ? 1 / gw : 0;
    // the islands' turquoise is cut in after the blur, so it does not pass through olive on its way
    const lk = sm(0.35, 0.65, gk2[i] * gk), rq = gq[i] * gk;
    const tr = gr[i] * gk + (TURQ[0] * rq - gr[i] * gk) * lk, tg = gg[i] * gk + (TURQ[1] * rq - gg[i] * gk) * lk, tb = gb[i] * gk + (TURQ[2] * rq - gb[i] * gk) * lk;
    const reg = sm(0.25, 0.8, gw);
    // smoke: umber, lifted by how wild the orbits are, tinted by the haze and by the glow of the bands near it
    const lift = 0.84 + 0.22 * gs[i];
    const gm = 0.3 * sm(0.0, 0.5, gl);
    const br = UMBER[0] + (WINE[0] - UMBER[0]) * hm, bg = UMBER[1] + (WINE[1] - UMBER[1]) * hm, bb = UMBER[2] + (WINE[2] - UMBER[2]) * hm;
    const sr = (br * lift + (hr < 0 ? 0.4 * hr : hr)) * (1 - gm) + gx * gm * 0.7;
    const sg = (bg * lift + (hg < 0 ? 0.4 * hg : hg)) * (1 - gm) + gy * gm * 0.7;
    const sb = (bb * lift + (hb < 0 ? 0.4 * hb : hb)) * (1 - gm) + gz * gm * 0.7;
    const hgn = 1 + cl(0.0011 * (hr + hg + hb), -0.1, 0.25) * (1 - 0.55 * reg);
    const hb2 = 0.3 * reg;
    const r = (sr + (tr + hr * hb2 - sr) * reg) * hgn, gc = (sg + (tg + hg * hb2 - sg) * reg) * hgn, b = (sb + (tb + hb * hb2 - sb) * reg) * hgn;
    const R = m00 * r + m01 * gc + m02 * b, G = m10 * r + m11 * gc + m12 * b, B = m20 * r + m21 * gc + m22 * b;
    out[i * 3] = R < 0 ? 0 : R > 255 ? 255 : (R + 0.5) | 0;
    out[i * 3 + 1] = G < 0 ? 0 : G > 255 ? 255 : (G + 0.5) | 0;
    out[i * 3 + 2] = B < 0 ? 0 : B > 255 ? 255 : (B + 0.5) | 0;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  paint(st);
  const o = st.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, o[i], o[i + 1], o[i + 2]);
    }
  }
}
