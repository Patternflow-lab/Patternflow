// ===== Patternflow pattern =====
// Title:   Hard Hexagons
// Family:  rydberg
// Idea:    A triangular array of 540 atoms in which an atom may be excited only if none of its six neighbours is, the Rydberg blockade, runs as the hard-hexagon lattice gas while its fugacity drifts across Baxter's critical 11.09, so a scatter of mixed-colour excitations crystallises into amber, cyan and magenta domains of the three interlocking sublattices, melts and orders again differently, and a detuning field lets an ordering front sweep across.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the hard hexagon model and its exact solution, critical fugacity z_c = (11 + 5 sqrt 5) / 2 = 11.09 (R. J. Baxter, 1980), the Rydberg blockade (M. D. Lukin and others, 2001), ordered Rydberg atom arrays (H. Bernien and others, 2017), heat-bath and hop moves as in lattice-gas Monte Carlo; simplified: 15 by 36 sites on a torus drawn on a grid of 4.27 by 3.56 LED, a local fugacity made of a drifting mean, a turning linear field and fourteen wandering trap lobes, a classical gas and not a laser-driven quantum state
// Round:   328
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Fugacity=-1..3.6, Rate=2.5..16, Field=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the three sublattice colours round the wheel together; at 0 sublattice A is amber, B cyan and C magenta, the ground dots carry a faint tint of their own sublattice and the fog under them runs through the cyan to magenta stretch of the wheel.
// Knob 2: Fugacity. -1 to 3.6, opening at 2. The mean of ln z, which three slow sines (1.75 together) and a random walk push about: z = 0.37 at -1, 7.4 at 2 and 36.6 at 3.6, with Baxter's critical value at ln z = 2.41. At -1 the array is a gas of about 60 excitations among 540 sites and only a high swing or a trap lobe crystallises a patch now and then; at 3.6 it is a crystal of about 160 excitations most of the time, and what moves is the walls between domains, the holes the trap lobes melt in it and the odd vacancy.
// Knob 3: Rate. 2.5 to 16, opening at 2.5. Monte Carlo sweeps a second, every site offered an update once a sweep and a third of the offers hop moves: 1350 offers a second at 2.5 and 8640 at 16. At 2.5 an excitation in the gas lives about a second and a ground state takes tens of seconds to coarsen; at 16 the gas boils and a crystal gathers into a few big domains within a minute.
// Knob 4: Field. -1 to 1, opening at 0.06. The slope of the detuning along a direction that turns once round in 170 s and wobbles on two clocks and a random walk: ln z rises by F = 1.2 exp(1.3 x) from the middle of the panel to its far corners, 0.33 at -1, 1.3 at the opening and 4.4 at 1. At -1 the whole array orders and melts together; at 1 one end sits in the crystal and the other in the gas, with a front between them that sweeps round the panel as the direction turns.
//
// The picture. 540 atoms sit on a triangular lattice, 15 to a row and 36 rows, odd rows shifted half a
// spacing and the whole thing wrapped round so the panel edges are not walls; the spacing is 4.27 LED
// across and 3.56 down. An atom is ground (a round dot 2.5 LED across at level 34 to 51, brighter
// while none of its six neighbours is excited, dimmer while the blockade holds it) or excited (a disc
// 3.7 LED across with a paler core, a Gaussian halo of sigma 2 LED, and a faint ring of sigma 0.85 LED at
// about one spacing, the blockade radius, that runs through the six neighbours it forbids). The
// lattice splits into three interlocking sublattices by s = (q - r) mod 3, q the axial column, so no
// two neighbours share one; an excited atom is amber, cyan or magenta by its sublattice, and a domain
// of one sublattice reads as a block of one colour with the other two missing from it. Where two
// domains meet there is a dark seam of empty sites and a few atoms of the third colour; a gas is a
// scatter of all three.
// The model. The weight of a state is the product of z_i over its excited atoms, no two of them
// neighbours. Heat bath: pick a site; if a neighbour is excited it must be ground, else it becomes
// excited with probability z_i / (1 + z_i). Hop: pick an excited atom and a neighbour; if that site
// and all its other neighbours are free the atom steps there with probability min(1, z_j / z_i).
// The log of the local fugacity is
//   ln z_i = m(t) + F s_i(theta(t)) + sum over 14 lobes of a_k(t) exp(-|r_i - c_k(t)|^2 / 2 sigma_k^2)
// bent over toward 3.3 above 2.4, since far above the transition the only change is the crystal
// freezing. m(t) is the Fugacity knob plus three sines of 0.8, 0.55 and 0.4 with periods 37.3, 23.9
// and 61.7 s plus a random walk (time constant 35 s, spread 0.7); s_i is the atom's position along
// the direction theta, scaled to -1..1 over the panel, and theta turns once in 170 s with two sines
// of 53 and 31.7 s and a random walk on top; the lobes are the traps of the laser beam, sigma 6 to
// 10 LED, centres wandering on clocks of their own, depth 1 to 2 swelling and changing sign on
// periods of 29 to 73 s. So the array alternately melts and orders, the front of an ordering runs
// along the field, a lobe that dips melts a hole that fills again in a colour of its own choosing
// and one that rises seeds a round domain, and no two orderings leave the same domain pattern.
// The sines are phased so the opening is a crystal forming: the first frame is taken 24 s into a run.
// The excitation shown for an atom eases toward its state over 0.07 s, so a hop is a short crossfade
// between two sites. Every excited atom breathes in brightness (period 1.2 to 3.6 s, plus two slow
// waves across the lattice), and its blockade ring breathes in radius by 0.55 LED (period 2.5 to 6.5
// s), each on a clock of its own.
// Under the lattice 18 soft lobes of fog, 15 to 30 LED wide with a path, a swell and a hue drift of
// their own, run out past the corners; where they pile up they are bent over toward a level of 64,
// the whole fog averages 16 to 33 and its brightest LED is about 57, and it runs from cyan through
// violet to magenta so it never competes with the amber.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => random();

const OPEN = [0, 2, 2.5, 0.06];
const NX = 15, NY = 36, NS = NX * NY;
const SPX = W / NX, SPY = H / NY; // 4.267 and 3.556 LED
const RING = 4.2; // the blockade radius in LED, about one spacing
const HOPF = 0.34; // share of the offers that are hop moves
const PRERUN = 24; // seconds of panel time run before the first frame

// ---- the lattice ------------------------------------------------------------------------------
const NB = new Int16Array(NS * 6);
const SUB = new Uint8Array(NS);
const SX = new Float32Array(NS), SY = new Float32Array(NS);
for (let r = 0; r < NY; r++) {
  for (let c = 0; c < NX; c++) {
    const i = r * NX + c, odd = r & 1;
    const q = c - ((r - odd) >> 1);
    SUB[i] = (((q - r) % 3) + 3) % 3;
    SX[i] = (c + 0.5 * odd + 0.25) * SPX;
    SY[i] = (r + 0.5) * SPY;
    const d = odd
      ? [[-1, 0], [1, 0], [0, -1], [1, -1], [0, 1], [1, 1]]
      : [[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
    for (let k = 0; k < 6; k++) NB[i * 6 + k] = ((r + d[k][1] + NY) % NY) * NX + ((c + d[k][0] + NX) % NX);
  }
}

// ---- pixel kernels, one set of lists per site (the panel wraps like the lattice) --------------
// A: the ground dot, the disc and its core, on a 7 x 7 patch. G: halo and ring, on 15 x 15.
const AO = new Int32Array(NS + 1), GO = new Int32Array(NS + 1);
const aIdx = [], aDot = [], aDisc = [], aCore = [];
const gIdx = [], gHalo = [], gDist = [];
const R_DOT = 1.25, R_DISC = 1.85, R_CORE = 1.0;
const HALO_S = 2.0, RING_S = 0.85, RING_K = 1 / (2 * RING_S * RING_S);
(function buildKernels() {
  const SS = 5;
  const cover = (px, py, cx, cy, rad) => {
    let n = 0;
    for (let a = 0; a < SS; a++)
      for (let b = 0; b < SS; b++) {
        const dx = px + (a + 0.5) / SS - cx, dy = py + (b + 0.5) / SS - cy;
        if (dx * dx + dy * dy <= rad * rad) n++;
      }
    return n / (SS * SS);
  };
  for (let i = 0; i < NS; i++) {
    AO[i] = aIdx.length;
    GO[i] = gIdx.length;
    const cx = SX[i], cy = SY[i], ix = floor(cx), iy = floor(cy);
    for (let py = iy - 3; py <= iy + 3; py++)
      for (let px = ix - 3; px <= ix + 3; px++) {
        const dot = cover(px, py, cx, cy, R_DOT), disc = cover(px, py, cx, cy, R_DISC), core = cover(px, py, cx, cy, R_CORE);
        if (disc <= 0 && dot <= 0) continue;
        aIdx.push((((py % H) + H) % H) * W + (((px % W) + W) % W));
        aDot.push(dot); aDisc.push(disc); aCore.push(core);
      }
    for (let py = iy - 7; py <= iy + 7; py++)
      for (let px = ix - 7; px <= ix + 7; px++) {
        const dx = px + 0.5 - cx, dy = py + 0.5 - cy, d2 = dx * dx + dy * dy;
        if (d2 > 49) continue;
        gIdx.push((((py % H) + H) % H) * W + (((px % W) + W) % W));
        gHalo.push(exp(-d2 / (2 * HALO_S * HALO_S)));
        gDist.push(sqrt(d2));
      }
  }
  AO[NS] = aIdx.length;
  GO[NS] = gIdx.length;
})();
const A_IDX = Int32Array.from(aIdx), A_DOT = Float32Array.from(aDot), A_DISC = Float32Array.from(aDisc), A_CORE = Float32Array.from(aCore);
const G_IDX = Int32Array.from(gIdx), G_HALO = Float32Array.from(gHalo), G_DIST = Float32Array.from(gDist);

// ---- colours ------------------------------------------------------------------------------------
const SUB_H = [0.095, 0.5, 0.835]; // amber gold, cyan, magenta at Hue 0
const hsv = (h, s, v, out) => {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
};
let PAL = null;
let palHue = -1;
const tmp = [0, 0, 0];
function buildPalette(h) {
  palHue = h;
  PAL = { disc: [], core: [], halo: [], ring: [], dot: [] };
  for (let s = 0; s < 3; s++) {
    hsv(h + SUB_H[s], 0.9, 1, tmp);
    PAL.disc.push([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]);
    hsv(h + SUB_H[s], 0.35, 1, tmp);
    PAL.core.push([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]);
    hsv(h + SUB_H[s], 0.8, 1, tmp);
    PAL.halo.push([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]);
    hsv(h + SUB_H[s], 0.7, 1, tmp);
    PAL.ring.push([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]);
    hsv(h + SUB_H[s], 0.3, 0.2, tmp);
    PAL.dot.push([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255]);
  }
}

// ---- the world: the drifting fugacity, the field, the traps ----------------------------------
const SINES = [
  { a: 0.8, per: 37.3, ph: 4.80 },
  { a: 0.55, per: 23.9, ph: 2.53 },
  { a: 0.4, per: 61.7, ph: 0.12 },
];
const OU_TAU = 35, OU_SD = 0.7;
const TRAPS = [];
for (let k = 0; k < 14; k++) {
  TRAPS.push({
    sig: 6 + 4 * rnd(),
    wx: TAU / (41 + 79 * rnd()), wy: TAU / (47 + 83 * rnd()), wa: TAU / (29 + 44 * rnd()),
    px: TAU * rnd(), py: TAU * rnd(), pa: TAU * rnd(),
    ax: 24 + 10 * rnd(), ay: 52 + 14 * rnd(), amp: 1.0 + 1.0 * rnd(),
  });
}
const TH0 = TAU / 170, TH1 = { a: 0.8, per: 53, ph: 0.9 }, TH2 = { a: 0.4, per: 31.7, ph: 2.4 };

function gauss() {
  return sqrt(-2 * log(1 - rnd() * 0.999999)) * cos(TAU * rnd());
}

function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const lz = cl(kv[1] === undefined ? 2 : +kv[1], -1, 3.6);
  const rate = cl(kv[2] === undefined ? 2.5 : +kv[2], 2.5, 16);
  const fld = cl(kv[3] === undefined ? 0.06 : +kv[3], -1, 1);
  return { hue, lz, rate, F: 1.2 * exp(1.3 * fld) };
}

function newState() {
  const st = {
    t: 0, ou: 0, ouT: 0, carry: 0, kn: null,
    occ: new Uint8Array(NS), e: new Float32Array(NS), bl: new Float32Array(NS),
    lz: new Float32Array(NS), pe: new Float32Array(NS),
    flp: new Float32Array(NS), flph: new Float32Array(NS), rp: new Float32Array(NS), rph: new Float32Array(NS),
    lobes: [],
  };
  for (let i = 0; i < NS; i++) {
    st.flp[i] = TAU / (1.2 + 2.4 * rnd());
    st.flph[i] = TAU * rnd();
    st.rp[i] = TAU / (2.5 + 4 * rnd());
    st.rph[i] = TAU * rnd();
  }
  for (let k = 0; k < 18; k++) {
    st.lobes.push({
      sig: 15 + 15 * rnd(),
      wx: TAU / (37 + 61 * rnd()), wy: TAU / (43 + 67 * rnd()), wl: TAU / (19 + 53 * rnd()), wh: TAU / (61 + 83 * rnd()),
      px: TAU * rnd(), py: TAU * rnd(), pl: TAU * rnd(), ph: TAU * rnd(),
      ax: 26 + 22 * rnd(), ay: 58 + 30 * rnd(), lv: 0.5 + 0.5 * rnd(), hf: 0.33 * rnd(), hd: 0.1 * (rnd() - 0.5) * 2,
    });
  }
  return st;
}

function fugacityField(st, kn) {
  const t = st.t;
  let m = kn.lz + st.ou;
  for (const s of SINES) m += s.a * sin((TAU * t) / s.per + s.ph);
  const th = st.ouT + TH0 * t + TH1.a * sin((TAU * t) / TH1.per + TH1.ph) + TH2.a * sin((TAU * t) / TH2.per + TH2.ph);
  const sn = sin(th), cs = cos(th), nrm = 32 * abs(sn) + 64 * abs(cs);
  const tr = [];
  for (const T of TRAPS) {
    tr.push({
      x: 32 + T.ax * sin(T.wx * t + T.px), y: 64 + T.ay * sin(T.wy * t + T.py),
      a: T.amp * sin(T.wa * t + T.pa), k: 1 / (2 * T.sig * T.sig),
    });
  }
  const lz = st.lz, pe = st.pe;
  for (let i = 0; i < NS; i++) {
    let v = m + (kn.F * ((SX[i] - 32) * sn + (SY[i] - 64) * cs)) / nrm;
    for (const q of tr) {
      const dx = SX[i] - q.x, dy = SY[i] - q.y;
      v += q.a * exp(-(dx * dx + dy * dy) * q.k);
    }
    // far above the transition nothing changes but the crystal freezing, so ln z is bent over toward 3.3
    if (v > 2.4) v = 2.4 + 0.9 * Math.tanh((v - 2.4) / 0.9);
    lz[i] = v;
    pe[i] = 1 / (1 + exp(-v));
  }
}

function mcOps(st, ops) {
  const occ = st.occ, pe = st.pe, lz = st.lz;
  for (let o = 0; o < ops; o++) {
    const i = (rnd() * NS) | 0;
    if (rnd() < HOPF) {
      if (!occ[i]) continue;
      const j = NB[i * 6 + ((rnd() * 6) | 0)];
      if (occ[j]) continue;
      let ok = true;
      for (let k = 0; k < 6; k++) {
        const m = NB[j * 6 + k];
        if (m !== i && occ[m]) { ok = false; break; }
      }
      if (ok && (lz[j] >= lz[i] || rnd() < exp(lz[j] - lz[i]))) { occ[i] = 0; occ[j] = 1; }
    } else {
      let blocked = false;
      for (let k = 0; k < 6; k++) if (occ[NB[i * 6 + k]]) { blocked = true; break; }
      occ[i] = blocked ? 0 : rnd() < pe[i] ? 1 : 0;
    }
  }
}

function advance(st, kn, dt) {
  st.t += dt;
  st.ou += (-st.ou / OU_TAU) * dt + OU_SD * sqrt((2 * dt) / OU_TAU) * gauss();
  st.ouT += (-st.ouT / 40) * dt + 0.5 * sqrt((2 * dt) / 40) * gauss();
  fugacityField(st, kn);
  st.carry += kn.rate * NS * dt;
  const ops = floor(st.carry);
  st.carry -= ops;
  mcOps(st, ops);
  const ke = 1 - exp(-dt / 0.07), kb = 1 - exp(-dt / 0.2);
  const occ = st.occ, e = st.e, bl = st.bl;
  for (let i = 0; i < NS; i++) {
    e[i] += (occ[i] - e[i]) * ke;
    let b = 0;
    for (let k = 0; k < 6; k++) if (occ[NB[i * 6 + k]]) { b = 1; break; }
    bl[i] += (b - bl[i]) * kb;
  }
}

function initState(kn) {
  const st = newState();
  st.kn = kn;
  for (let s = 0; s < PRERUN * 20; s++) advance(st, kn, 0.05);
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - palHue) > 0.001 || !PAL) buildPalette(kn.hue);
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.05);
    advance(st, kn, d);
    left -= d;
  }
}

// ---- drawing --------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const FX = 17, FY = 33;
const FR = new Float32Array(FX * FY), FG = new Float32Array(FX * FY), FB = new Float32Array(FX * FY);
const fcol = [0, 0, 0];
// two slow brightness waves that run across the lattice, wave numbers in rad per LED and a rate in rad per s
const BWK = [0.17, 0.09, 0.61, -0.11, 0.2, -0.47];

function drawFog(st) {
  FR.fill(0); FG.fill(0); FB.fill(0);
  const t = st.t;
  for (const L of st.lobes) {
    const cx = 32 + L.ax * sin(L.wx * t + L.px), cy = 64 + L.ay * sin(L.wy * t + L.py);
    const lv = L.lv * (0.55 + 0.45 * sin(L.wl * t + L.pl));
    hsv(palHue + 0.5 + L.hf + L.hd * sin(L.wh * t + L.ph), 0.8, 1, fcol);
    const k = 1 / (2 * L.sig * L.sig), amp = 28 * lv;
    // nodes are 4 LED apart, node i at x = 4 i
    const x0 = max(0, floor((cx - 3 * L.sig) / 4)), x1 = min(FX - 1, ceil((cx + 3 * L.sig) / 4));
    const y0 = max(0, floor((cy - 3 * L.sig) / 4)), y1 = min(FY - 1, ceil((cy + 3 * L.sig) / 4));
    for (let y = y0; y <= y1; y++) {
      const dy = y * 4 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 4 - cx;
        const w = amp * exp(-(dx * dx + dy * dy) * k);
        const i = y * FX + x;
        FR[i] += fcol[0] * w; FG[i] += fcol[1] * w; FB[i] += fcol[2] * w;
      }
    }
  }
  // where lobes pile up the fog is bent over toward 64, so it never swamps the lattice
  for (let i = 0; i < FX * FY; i++) {
    FR[i] = 64 * (1 - exp(-FR[i] / 64));
    FG[i] = 64 * (1 - exp(-FG[i] / 64));
    FB[i] = 64 * (1 - exp(-FB[i] / 64));
  }
  for (let y = 0; y < H; y++) {
    const u = (y + 0.5) / 4 - 0.5, iy = cl(floor(u), 0, FY - 2), fy = cl(u - iy, 0, 1);
    for (let x = 0; x < W; x++) {
      const v = (x + 0.5) / 4 - 0.5, ix = cl(floor(v), 0, FX - 2), fx = cl(v - ix, 0, 1);
      const a = iy * FX + ix, b = a + 1, c = a + FX, d = c + 1;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const p = y * W + x;
      R8[p] = FR[a] * w0 + FR[b] * w1 + FR[c] * w2 + FR[d] * w3;
      G8[p] = FG[a] * w0 + FG[b] * w1 + FG[c] * w2 + FG[d] * w3;
      B8[p] = FB[a] * w0 + FB[b] * w1 + FB[c] * w2 + FB[d] * w3;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!PAL) buildPalette(st.kn ? st.kn.hue : 0);
  drawFog(st);
  const t = st.t, e = st.e, bl = st.bl;
  for (let i = 0; i < NS; i++) {
    const s = SUB[i], ei = e[i];
    // the ground dot: brighter while the atom is free to be excited, dimmer while the blockade holds it
    const gd = (0.66 + 0.34 * (1 - bl[i])) * (1 - 0.9 * ei);
    const dc = PAL.dot[s];
    const a0 = AO[i], a1 = AO[i + 1];
    for (let k = a0; k < a1; k++) {
      const w = A_DOT[k] * gd, p = A_IDX[k];
      R8[p] += dc[0] * w; G8[p] += dc[1] * w; B8[p] += dc[2] * w;
    }
    if (ei < 0.02) continue;
    const wv = 0.12 * sin(BWK[0] * SX[i] + BWK[1] * SY[i] - BWK[2] * t) + 0.12 * sin(BWK[3] * SX[i] + BWK[4] * SY[i] - BWK[5] * t);
    const br = ei * (0.72 + 0.3 * sin(st.flp[i] * t + st.flph[i]) + wv);
    const dsc = PAL.disc[s], cor = PAL.core[s];
    for (let k = a0; k < a1; k++) {
      const wd = A_DISC[k] * br;
      if (wd <= 0) continue;
      const wc = A_CORE[k] * 0.55, p = A_IDX[k];
      R8[p] += wd * (dsc[0] * (1 - wc) + cor[0] * wc);
      G8[p] += wd * (dsc[1] * (1 - wc) + cor[1] * wc);
      B8[p] += wd * (dsc[2] * (1 - wc) + cor[2] * wc);
    }
    const hc = PAL.halo[s], rc = PAL.ring[s];
    const g0 = GO[i], g1 = GO[i + 1];
    // the blockade ring breathes in radius on a clock of its own for each atom
    const rr = RING + 0.55 * sin(st.rp[i] * t + st.rph[i]);
    for (let k = g0; k < g1; k++) {
      const dr = G_DIST[k] - rr;
      const wh = G_HALO[k] * 0.3 * br, wr = exp(-dr * dr * RING_K) * 0.2 * br, p = G_IDX[k];
      R8[p] += hc[0] * wh + rc[0] * wr;
      G8[p] += hc[1] * wh + rc[1] * wr;
      B8[p] += hc[2] * wh + rc[2] * wr;
    }
  }
  for (let i = 0; i < N; i++) {
    let r = R8[i], g = G8[i], b = B8[i];
    const mx = max(r, g, b);
    if (mx > 215) {
      const k = (215 + 40 * (1 - exp(-(mx - 215) / 40))) / mx;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(i % W, (i / W) | 0, r | 0, g | 0, b | 0);
  }
}
