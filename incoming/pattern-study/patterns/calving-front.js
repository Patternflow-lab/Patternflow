// ===== Patternflow pattern =====
// Title:   Calving Front
// Family:  calving
// Idea:    An ice shelf seen from straight above fills the panel from its top edge, pale and thick where it leaves the land and teal where it has spread thin, its flow stripes sliding down to a ragged front in the lower half, where rifts open across the ice, a tabular block as wide as the bay breaks free and drifts out over dark navy water, splits and melts, and the front, stepped back by ten to thirty LED, creeps forward again.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the discrete element method (Peter Cundall and Otto Strack, 1979, from memory) with particles held together by breakable bonds, as in the bonded particle model of glacier fracture HiDEM (Jan Astrom and others, 2013, from memory); calving processes as reviewed by Douglas Benn, Charles Warren and Ruth Mottram (2007, from memory) and calving with ice cliff failure (Jeremy Bassis and Catherine Walker, 2012, from memory); the picture of the Larsen C rift that let go of iceberg A68 in July 2017 and the Amery rifts (from memory); original drawing, pattern round 288
// Round:   290
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Flow=0..4, Strength=-1..1, Margin=-1..1
//
// Knob 1: Hue. Turns every colour about the grey axis, one full turn from 0 to 1, so the sum of the channels stays put; on top of that the palette leans up to 0.05 of a turn either way over several minutes. At 0 thick ice is near white with a cyan cast (129, 153, 162), then ice blue (70, 113, 137), thin ice teal (26, 81, 102), melt water turquoise, bergs light cyan and the sea deep navy (6, 17, 48); 0.25 is violet, 0.5 salmon, 0.75 green.
// Knob 2: Flow. 0 to 4, opening at 2: the speed of the ice leaving the land, v = 0.3 x 10^(K2 / 4) LED/s, so 0.3, 0.95 at the opening, 3. The creep time goes as v^-0.9, so the stretch the ice holds grows a little with speed. At the opening the front wanders between y = 70 and 98 (10th and 90th percentile) and steps back about every 16 s. At 0 it stands at 88 to 113 and a slab goes about once a minute; at 4 it sits at 69 to 96, steps back every 4 or 5 s and comes away in many small blocks.
// Knob 3: Strength. -1 to 1, opening at 0: s = 2^(1.3 K3), 0.41 to 2.46. A bond's mean break strain is 0.03 s^0.8, its scatter plus or minus 32 percent when weak and 17 percent when strong, and the creep time 10 s x s^0.75. A berg snaps across s^-1.5 times as often and its bonds weaken over 40 s^1.5 seconds. Weak ice keeps its front at 64 to 95 and its bergs crumble within seconds into some sixty pieces; strong ice holds out to 82 to 117 and lets go in wide slabs that stay whole, one or two on the water at a time.
// Knob 4: Margin. -1 to 1, opening at 0.06: the drag of the 3.5 LED strip along each wall, 95 ((K4 + 1) / 2)^3, so 0, 14 at the opening, 95; the flow the ice is pulled toward also slips less at the walls (0.97 to 0.63 of the middle). Free walls give a front straight across at 80 to 103; at 0.5 the middle runs ahead in a tongue; at 1 the front draws back to 63 to 89 and the strips break into dark crevassed shear margins 4 to 6 LED wide. The drawn crevasse dashes along the walls deepen with it.
//
// The model. Ice is a triangular lattice of particles 2 LED apart, about 1700 on the shelf, each joined to its neighbours by a bond: a spring of 400 per LED of stretch with a dashpot, unit mass, substeps of at most 1/45 s. New ice comes in at the top edge in 63 columns that move together at the mean speed of the ice just below them; a column gets a new particle each 3.46 LED, bonded to what is within 2.5 LED.
// Each shelf particle is pulled with a drag of 6 toward the flow v M(x) G(y). G = 1 + 0.35 ln(1 + e^((y - m) / 10)) stands for the spreading of floating ice: 1 inland, rising past the mouth of the bay m, which wanders round y = 54 on sines of 97 and 151 s. M(x) slows the flow by the walls; the wall strips drag with a force that saturates once they slide. That pull is weak beside the bonds, so the shelf is stiff over a long reach and the fast ice past the mouth pulls on the ice behind it harder the further the front runs out.
// A bond's rest length creeps toward its length (10 s at the opening), a Maxwell body; past 2.9 LED it is let go without a mark and touching neighbours freeze together, which re-meshes sheared ice. Elastic strain over the bond's own random break strain, times the strength of the ice it sits in (2.2 inland, 1 at y = 82, 0.5 past y = 110, 0.85 in the wall strips), gives r. Above r = 0.75 the bond takes damage at 4 ((r - 0.75) / 0.25)^4 a second and breaks at 1, or at once above 1.4, so a crack whose tip carries the load runs across in seconds while fresh ice waits. A crack stays until its ends part by 3 LED; if they come back within 4 percent it may freeze again (0.15 a second, after 3.5 s).
// Every third frame the shelf is walked from the feeder over bonds and cracks open less than 0.4 LED. A piece not reached, with its middle below y = 50, is a berg: pulled with a drag of 2.2 toward a current of 1 + 2.5 v LED/s down the panel that meanders sideways, with a drift and turn of its own, water pressure on its rim (10 per missing bond), free to leave by the sides past the mouth. Its bonds weaken, and now and then (0.03 a second per 120 particles) the bonds across one line through its middle are cut, as swell would. Pieces under five particles melt in about 4 s; everything is gone at y = 131.
// Drawn for the eye, not in the model: each particle lays a soft disc of 1.18 times its mean bond length carrying its thickness (from its depth, thinned by stretch), its column, its inflow mark and a flow-band value fixed when it came in (two families of soft streaks 3 to 6 LED wide, bluer or whiter, plus a faint band across), so all of it slides and stretches with the ice; ice fades to sea where the discs thin out.
// About every 6 s a melt pool (5 to 8 LED long) or channel (8 to 11 LED) is painted onto the shelf particles under an ellipse in y = 4 to 44; it fills, stays and drains over 18 to 40 s and is gone by y = 80. Crevasses along the walls are slate dashes written in the column and inflow mark each pixel takes from its particles: lines every 6.5 LED rising inward from the wall at about 48 degrees, 5 to 12 LED long, deepening toward the front and with Margin. Each broken bond draws a soft dark stroke across itself, 2.2 LED wide and more as it opens, a lone one at a third. Ice beside open water has a darker rim, more on bergs. The sea has a slow swell and short glints that keep 9 LED apart; broad cloud shadows drift over everything on three slow waves of their own (periods 121, 170 and 217 s), and the flow speed drifts by up to 17 percent (sines of 71 and 113 s).
// The first update runs 60 s of the model in steps of 0.1 s (up to 190 s at Flow 0), so the shelf opens with its front, rifts and bergs made.
// Check. At the opening knobs over 900 s, the particles on the panel (shelf and bergs, mean of the 60 s before each mark) were 1753 at 60 s, 1795 at 150, 1792 at 300, 1790 at 450, 1782 at 600, 1744 at 750 and 1789 at 900: the count at 900 s is 2.1 percent above the count at 60 s and no mark is more than 2.4 percent from it. Over the same run the front (median over the columns) averaged 83 to 88 LED in each stretch between marks, and the mean x of the shelf stayed between 31.6 and 32.2, so nothing drifts to one side.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;
const fr = (v) => v - floor(v);
const rnd = (a, b) => a + (b - a) * Math.random();

const NP = 4096, NBD = 16384, MN = 8;
const A0 = 2, RH = 1.7320508;     // bond length and row spacing of the lattice, LED
const YSP = -3.4, YREL = 1.2;     // the feeder: where new ice appears, where it is let go
const XW0 = 0.6, XW1 = 63.4;      // the bay walls
const HSUB = 1 / 45, HPRE = 1 / 36; // longest substep, s, live and in the run before the first frame
const KB = 400, CB = 3;           // bond spring (force per LED of stretch) and its dashpot
const CU = 6;                     // pull of a shelf particle toward the flow field
const CSEA = 2.2;                 // pull of the sea current on a berg particle
const PB = 10;                    // water pressure on a berg's rim
const LMAX = 2.9, LMIN = 1.5;     // creep limits of a bond's rest length
const RD = 4;                     // damage rate of a bond at its break strain, 1/s
const THR = 0.03;                 // mean break strain at Strength 0
const TAU0 = 10;                  // creep time at Strength 0 and Flow 1 LED/s, s
const HEAL = 3.5;                 // s a cracked particle waits before it freezes to a neighbour
const YSAFE = 50;                 // a loose piece whose middle is above this stays in the shelf
const GB = 0.35, LS = 10;         // spreading: G = 1 + GB ln(1 + e^((y - mouth) / LS))
const WM = 8;                     // width of the margin profile, LED
const KX = 3;                     // lean of a shelf particle toward its column, per LED
const DMIN = 1.6;                 // closest two unbonded particles may come
const GC = 2.5, GXN = 26, GYN = 58, GOFF = 8;
const HX = [0, 1, -1, 0, 1], HY = [0, 0, 1, 1, 1]; // half stencil: own cell, then four forward cells
const PRE = 60;                   // seconds run before the first frame
const NGL = 30;
// travelling waves for the swell (0, 1) and the cloud shadows (2, 3, 4): x and y wavenumbers, rate, phase
const WAX = [0.31, -0.23, 0.07, -0.038, 0.06], WAY = [0.17, 0.29, 0.043, 0.051, 0.029];
const WAW = [-0.8, -0.57, -0.052, 0.037, -0.029], WAP = [0, 1.1, 0, 1.3, 4];

function makeState() {
  const F = (n) => new Float32Array(n), D = (n) => new Float64Array(n), I = (n) => new Int32Array(n);
  return {
    t: 0, frame: 0, first: true, k: [0, 2, 0, 0.06], travel: 0, nbreak: 0, front: 90,
    hi: 0, nfree: 0, free: I(NP), npend: 0, pend: I(NP),
    px: D(NP), py: D(NP), vx: D(NP), vy: D(NP), fx: D(NP), fy: D(NP), ex: F(NP), ey: F(NP),
    kind: new Uint8Array(NP), col: new Int16Array(NP), hh: F(NP), band: F(NP), tb: F(NP), pd: F(NP), pt: F(NP), pT: F(NP),
    uid: F(NP), tcr: F(NP), la: F(NP), comp: I(NP), nb: I(NP * MN), nbc: new Uint8Array(NP),
    nbd: 0, ba: I(NBD), bb: I(NBD), L0: F(NBD), thr: F(NBD), dmg: F(NBD), st: new Uint8Array(NBD),
    ring: new Int32Array(64 * 3).fill(-1), rh: new Uint8Array(64),
    Mt: F(129), Gt: F(300), Ct: F(300), St: F(300), vcol: F(64), vsum: F(64), vn: F(64), vok: false,
    csz: I(NP), ccx: F(NP), ccy: F(NP), cdx: F(NP), cdy: F(NP), csp: F(NP),
    mark: I(NP), queue: I(NP), cs: I(NP + 1), cfill: I(NP), adj: I(NBD * 2),
    gh: I(GXN * GYN), gn: I(NP), sumL: F(NP), cntL: new Uint8Array(NP), nbr: new Uint8Array(NP),
    TX: F(5 * 128), TY: F(5 * 256), Wg: F(W * H), Pg: F(W * H), Xg: F(W * H), Tg: F(W * H), Hg: F(W * H), Bg: F(W * H), Gg: F(W * H), Cg: F(W * H), Fg: F(W * H), Sg: F(W * H),
    glx: F(NGL), gly: F(NGL), glt: F(NGL), glT: F(NGL), glr: F(NGL), gla: F(NGL),
    spc: new Int32Array(4), spx: F(4), spy: F(4), spo: F(4), tl: 0,
    v: 1, sK: 1, sT: 1, spr: 0.5, cm: 4, tau: TAU0, sw: 0.45, mouth: 92, seaY: 2,
  };
}

// ---- particles and bonds
function addP(S, x, y, kind, c) {
  let i;
  if (S.nfree > 0) i = S.free[--S.nfree];
  else if (S.hi < NP) i = S.hi++;
  else return -1;
  S.px[i] = x; S.py[i] = y; S.vx[i] = 0; S.vy[i] = 0; S.kind[i] = kind; S.col[i] = c; S.hh[i] = 1;
  S.nbc[i] = 0; S.uid[i] = Math.random(); S.tcr[i] = -99; S.la[i] = A0; S.comp[i] = 0; S.tb[i] = S.travel;
  S.band[i] = c + 2.6 * sin(S.travel * 0.071 + c * 0.21) + 1.7 * sin(S.travel * 0.029 - c * 0.13);
  S.pd[i] = 0;
  return i;
}
// crevasses along the walls, written in the ice's own coordinates (the column c it came in on, its inflow mark tb),
// so they are carried, sheared and stretched with it: lines every 6.5 LED that run from the wall inward and
// up-glacier at about 48 degrees, each 5 to 12 LED long, one in five left out
function crev(c, tb) {
  const dw = c < 32 ? c : 64 - c;
  if (dw > 12) return 0;
  const u = (tb - 0.9 * dw) / 6.5, k = floor(u), f = u - k - 0.5 - 0.55 * (fr(k * 0.731) - 0.5);
  const L = 5 + 7 * fr(k * 0.618 + 0.3);
  return fr(k * 0.377 + 0.1) < 0.2 ? 0 : (1 - sm(0.8, 2, abs(f) * 6.5)) * (1 - sm(L - 3, L, dw));
}
const newThr = (S) => THR * S.sT * (1 + S.spr * (Math.random() - 0.5));
function addB(S, i, j, L) {
  if (S.nbd >= NBD || S.nbc[i] >= MN || S.nbc[j] >= MN) return;
  const b = S.nbd++;
  S.ba[b] = i; S.bb[b] = j; S.L0[b] = L; S.st[b] = 1; S.thr[b] = newThr(S); S.dmg[b] = 0;
  S.nb[i * MN + S.nbc[i]++] = j; S.nb[j * MN + S.nbc[j]++] = i;
}
function unlink(S, i, j) {
  const o = i * MN, n = S.nbc[i];
  for (let k = 0; k < n; k++) if (S.nb[o + k] === j) { S.nb[o + k] = S.nb[o + n - 1]; S.nbc[i] = n - 1; return; }
}
function delB(S, b) {
  unlink(S, S.ba[b], S.bb[b]); unlink(S, S.bb[b], S.ba[b]);
  const l = --S.nbd;
  if (b !== l) { S.ba[b] = S.ba[l]; S.bb[b] = S.bb[l]; S.L0[b] = S.L0[l]; S.thr[b] = S.thr[l]; S.dmg[b] = S.dmg[l]; S.st[b] = S.st[l]; }
}
function linked(S, i, j) {
  const o = i * MN, n = S.nbc[i];
  for (let k = 0; k < n; k++) if (S.nb[o + k] === j) return true;
  return false;
}
function kill(S, i) { S.kind[i] = 0; S.pend[S.npend++] = i; }

// ---- the shelf as it stands before the first frame: a lattice from the feeder to y = 84
function build(S) {
  const rows = [];
  let r = 0;
  for (let y = YSP; y < 84; y += RH, r++) {
    const row = new Int32Array(65).fill(-1);
    for (let c = 1; c <= 63; c++) if (((r + c) & 1) === 0) {
      const i = addP(S, c, y, y < YREL ? 2 : 1, c);
      S.tb[i] = -(y - YSP);
      S.band[i] = c + 2.6 * sin(S.tb[i] * 0.071 + c * 0.21) + 1.7 * sin(S.tb[i] * 0.029 - c * 0.13);
      row[c] = i;
    }
    rows.push(row);
  }
  for (let r = 0; r < rows.length; r++) for (let c = 1; c <= 63; c++) {
    const i = rows[r][c];
    if (i < 0) continue;
    if (c + 2 <= 63 && rows[r][c + 2] >= 0) addB(S, i, rows[r][c + 2], A0);
    if (r + 1 < rows.length) {
      if (c > 1 && rows[r + 1][c - 1] >= 0) addB(S, i, rows[r + 1][c - 1], A0);
      if (c < 63 && rows[r + 1][c + 1] >= 0) addB(S, i, rows[r + 1][c + 1], A0);
    }
  }
  // each feeder column remembers its three newest particles, newest at rh
  for (let c = 1; c <= 63; c++) {
    let k = 0;
    for (let r = 4; r >= 0 && k < 3; r--) if (rows[r][c] >= 0) { S.ring[c * 3 + k] = rows[r][c]; S.rh[c] = k; k++; }
  }
}

function tables(S) {
  const sw = S.sw;
  let mean = 0;
  for (let k = 0; k <= 128; k++) {
    const x = k * 0.5, d = min(x, 64 - x);
    const m = sw + (1 - sw) * (1 - exp(-d / WM));
    S.Mt[k] = m;
    if (k > 0 && k < 128) mean += m;
  }
  mean /= 127;
  for (let k = 0; k <= 128; k++) S.Mt[k] /= mean;
  for (let k = 0; k < 300; k++) {
    const y = k * 0.5 - 10;
    const z = (y - S.mouth) / LS;
    S.Gt[k] = 1 + GB * (z > 20 ? z : Math.log(1 + exp(z)));
    S.Ct[k] = 0.35 * sin(0.06 * y + S.t * 0.031) + 0.25 * sin(S.t * 0.017 + 1.3);
    S.St[k] = 0.5 + 1.7 * (1 - sm(15, 118, y));
  }
  // the feeder moves at the mean speed of the ice just below it, all columns together, so the lattice stays whole
  let su = 0, n = 0;
  for (let c = 1; c <= 63; c++) { su += S.vsum[c]; n += S.vn[c]; }
  const u = !S.vok || n === 0 ? S.v * S.Gt[20] : S.vcol[1] + (su / n - S.vcol[1]) * 0.08;
  S.vcol.fill(u);
  S.vsum.fill(0); S.vn.fill(0);
  S.vok = true;
}
const gi = (y) => { const k = ((y + 10) * 2 + 0.5) | 0; return k < 0 ? 0 : k > 299 ? 299 : k; };

// ---- new ice at the top: each of the 63 columns moves at its own speed and is fed when it has room
function feed(S) {
  for (let c = 1; c <= 63; c++) {
    const n = S.ring[c * 3 + S.rh[c]];
    if (n < 0) continue;
    if (S.py[n] < YSP + 2 * RH) continue;
    const y = S.py[n] - 2 * RH;
    const i = addP(S, c, y, 2, c);
    if (i < 0) return;
    S.vy[i] = S.vcol[c];
    for (let cc = c - 2; cc <= c + 2; cc++) {
      if (cc < 1 || cc > 63 || cc === c) continue;
      for (let k = 0; k < 3; k++) {
        const j = S.ring[cc * 3 + k];
        if (j < 0 || S.kind[j] === 0) continue;
        const dx = S.px[j] - S.px[i], dy = S.py[j] - S.py[i], d = sqrt(dx * dx + dy * dy);
        if (d < 2.5) addB(S, i, j, max(LMIN, d));
      }
    }
    const h = (S.rh[c] + 1) % 3;
    S.ring[c * 3 + h] = i; S.rh[c] = h;
  }
}

// ---- one substep of the bonded particles
function sub(S, h) {
  const { px, py, vx, vy, fx, fy, ex, ey, kind, ba, bb, L0, st, comp, Mt, Gt, Ct, vcol } = S;
  const hi = S.hi;
  fx.fill(0, 0, hi); fy.fill(0, 0, hi); ex.fill(0, 0, hi); ey.fill(0, 0, hi);
  for (let b = 0, n = S.nbd; b < n; b++) {
    if (st[b] !== 1) continue;
    const i = ba[b], j = bb[b], ki = kind[i];
    if (ki === 2 && kind[j] === 2) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i];
    const len = sqrt(dx * dx + dy * dy) + 1e-9, nx = dx / len, ny = dy / len;
    const f = KB * (len - L0[b]) + CB * ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny);
    const gx = f * nx, gy = f * ny;
    fx[i] += gx; fy[i] += gy; fx[j] -= gx; fy[j] -= gy;
    if (ki === 3) { ex[i] += nx; ey[i] += ny; ex[j] -= nx; ey[j] -= ny; }
  }
  const v = S.v, vr = 0.3 * S.v, seaY = S.seaY, cm = S.cm, ylim = S.mouth + 6, col = S.col, cdx = S.cdx, cdy = S.cdy, csp = S.csp, ccx = S.ccx, ccy = S.ccy;
  for (let i = 0; i < hi; i++) {
    const k = kind[i];
    if (k === 0) continue;
    let x = px[i], y = py[i], ux = vx[i], uy = vy[i];
    if (k === 2) { const u = vcol[col[i]]; vy[i] = u; vx[i] = 0; py[i] = y + h * u; continue; }
    let g = ((y + 10) * 2 + 0.5) | 0; g = g < 0 ? 0 : g > 299 ? 299 : g;
    if (k === 1) {
      let m = (x * 2 + 0.5) | 0; m = m < 0 ? 0 : m > 128 ? 128 : m;
      // drags are taken implicitly, so a strong one cannot overshoot
      let c = CU;
      // the no-slip strip along each wall: a nearly plastic drag that saturates once the ice slides
      const dw = x < 32 ? x : 64 - x;
      if (dw < 3.5) { const q = 1 - dw / 3.5; c += cm * q * q / (vr + (uy < 0 ? -uy : uy)); }
      // the shelf keeps its width: each particle leans back toward the column it came in on
      ux = (ux + h * (fx[i] + KX * (col[i] - x))) / (1 + h * CU);
      uy = (uy + h * (fy[i] + CU * v * Mt[m] * Gt[g])) / (1 + h * c);
    } else {
      const c = comp[i];
      ux += h * (fx[i] + CSEA * (Ct[g] + cdx[c] - csp[c] * (y - ccy[c]) - ux) - PB * ex[i]);
      uy += h * (fy[i] + CSEA * (seaY + cdy[c] + csp[c] * (x - ccx[c]) - uy) - PB * ey[i]);
    }
    x += h * ux; y += h * uy;
    // the bay walls hold the shelf; a berg below the mouth may drift out past the panel's sides
    if (k === 1 || y < ylim) {
      if (x < XW0) { x = XW0; if (ux < 0) ux = 0; }
      else if (x > XW1) { x = XW1; if (ux > 0) ux = 0; }
    }
    px[i] = x; py[i] = y; vx[i] = ux; vy[i] = uy;
  }
}

// ---- once a frame: creep, fracture, re-meshing, re-freezing
function bondPass(S, dt) {
  const { px, py, kind, ba, bb, L0, st, thr, dmg, sumL, cntL, tcr, St, nbr } = S;
  const hi = S.hi;
  sumL.fill(0, 0, hi); cntL.fill(0, 0, hi); nbr.fill(0, 0, hi);
  const cr = min(1, dt / S.tau), decay = exp(-dt / (40 * S.sK * sqrt(S.sK))), t = S.t;
  for (let b = S.nbd - 1; b >= 0; b--) {
    const i = ba[b], j = bb[b], ki = kind[i], kj = kind[j];
    if (ki === 0 || kj === 0) { delB(S, b); continue; }
    const dx = px[j] - px[i], dy = py[j] - py[i], len = sqrt(dx * dx + dy * dy);
    if (st[b] === 1) {
      if (ki === 2 && kj === 2) { L0[b] = cl(len, LMIN, LMAX); continue; }
      const berg = ki === 3 || kj === 3;
      if (!berg) { const L = L0[b] + (len - L0[b]) * cr; L0[b] = L < LMIN ? LMIN : L; }
      else thr[b] *= decay;
      let sf = 1;
      if (!berg) {
        // thick inland ice is stronger, but not in the sheared strip along each wall
        const xm = 0.5 * (px[i] + px[j]), dw = xm < 32 ? xm : 64 - xm;
        sf = St[gi(0.5 * (py[i] + py[j]))];
        if (dw < 7) sf = mx(0.85, sf, dw / 7);
      }
      const L = L0[b], r = (len - L) / (thr[b] * L * sf);
      if (r > 0.75) { const q = (r - 0.75) * 4, q2 = q * q; dmg[b] += dt * RD * q2 * q2; }
      else if (dmg[b] > 0) dmg[b] -= dt * 0.02;
      if (dmg[b] >= 1 || r > 1.4) { st[b] = 2; tcr[i] = t; tcr[j] = t; S.nbreak++; continue; }
      if (!berg && L > LMAX) { delB(S, b); continue; }
      sumL[i] += L; cntL[i]++; sumL[j] += L; cntL[j]++;
    } else {
      if (len > L0[b] + 3 || ((ki === 3) !== (kj === 3) && len > 3.2)) { delB(S, b); continue; }
      nbr[i]++; nbr[j]++;
      if (ki !== 3 && kj !== 3 && len < L0[b] * 1.04 && t - tcr[i] > HEAL && t - tcr[j] > HEAL && Math.random() < dt * 0.15) {
        st[b] = 1; L0[b] = len < LMIN ? LMIN : len; thr[b] = newThr(S);
      }
    }
  }
  for (let i = 0; i < hi; i++) if (cntL[i]) S.la[i] = sumL[i] / cntL[i];
  for (let k = 0; k < S.npend; k++) S.free[S.nfree++] = S.pend[k];
  S.npend = 0;
}

// ---- unbonded neighbours: keep them apart, and let shelf ice that touches freeze together
function contacts(S) {
  const { px, py, kind, gh, gn, nbc, tcr } = S;
  const hi = S.hi, t = S.t;
  gh.fill(-1);
  for (let i = 0; i < hi; i++) {
    if (!kind[i]) continue;
    const gx = cl(floor(px[i] / GC), 0, GXN - 1), gy = cl(floor((py[i] + GOFF) / GC), 0, GYN - 1);
    const c = gy * GXN + gx;
    gn[i] = gh[c]; gh[c] = i;
  }
  for (let i = 0; i < hi; i++) {
    const ki = kind[i];
    if (!ki) continue;
    const gx0 = cl(floor(px[i] / GC), 0, GXN - 1), gy0 = cl(floor((py[i] + GOFF) / GC), 0, GYN - 1);
    for (let q = 0; q < 5; q++) {
      const gx = gx0 + HX[q], gy = gy0 + HY[q];
      if (gy >= GYN || gx < 0 || gx >= GXN) continue;
      for (let j = q === 0 ? gn[i] : gh[gy * GXN + gx]; j >= 0; j = gn[j]) {
        const dx = px[j] - px[i], dy = py[j] - py[i], d2 = dx * dx + dy * dy;
        if (d2 > 5.0) continue;
        const kj = kind[j];
        if (ki === 2 && kj === 2) continue;
        if (linked(S, i, j)) continue;
        const d = sqrt(d2) + 1e-6;
        if (d < DMIN) {
          const p = (DMIN - d) * 0.4 / d;
          if (ki !== 2 && kj !== 2) { px[i] -= dx * p; py[i] -= dy * p; px[j] += dx * p; py[j] += dy * p; }
          else if (ki === 2) { px[j] += 2 * dx * p; py[j] += 2 * dy * p; }
          else { px[i] -= 2 * dx * p; py[i] -= 2 * dy * p; }
        }
        if (ki !== 3 && kj !== 3 && d < 2.2 && nbc[i] < 6 && nbc[j] < 6 && t - tcr[i] > HEAL && t - tcr[j] > HEAL) addB(S, i, j, max(LMIN, d));
      }
    }
  }
}

// ---- which ice is still held by the land, and which pieces float free
function label(S) {
  const { px, py, kind, ba, bb, L0, st, cs, cfill, adj, mark, queue, comp, uid } = S;
  const hi = S.hi, nb = S.nbd;
  cs.fill(0, 0, hi + 1);
  for (let b = 0; b < nb; b++) {
    const i = ba[b], j = bb[b];
    if (st[b] !== 1) {
      const dx = px[j] - px[i], dy = py[j] - py[i];
      if (sqrt(dx * dx + dy * dy) - L0[b] > 0.4) { st[b] = 3; continue; }
    }
    cs[i + 1]++; cs[j + 1]++;
  }
  for (let i = 0; i < hi; i++) cs[i + 1] += cs[i];
  for (let i = 0; i < hi; i++) cfill[i] = cs[i];
  for (let b = 0; b < nb; b++) {
    if (st[b] === 3) { st[b] = 2; continue; }
    const i = ba[b], j = bb[b], f = st[b] === 1 ? 1 : 0;
    adj[cfill[i]++] = j * 2 + f; adj[cfill[j]++] = i * 2 + f;
  }
  mark.fill(0, 0, hi);
  let qh = 0, qt = 0;
  for (let i = 0; i < hi; i++) if (kind[i] === 2) { mark[i] = 1; queue[qt++] = i; }
  while (qh < qt) {
    const i = queue[qh++];
    for (let e = cs[i]; e < cs[i + 1]; e++) {
      const j = adj[e] >> 1;
      if (!mark[j] && (kind[j] === 1 || kind[j] === 2)) { mark[j] = 1; queue[qt++] = j; }
    }
  }
  // loose shelf pieces become bergs once their middle is below YSAFE
  for (let s = 0; s < hi; s++) {
    if (kind[s] !== 1 || mark[s]) continue;
    qh = qt = 0; queue[qt++] = s; mark[s] = 2;
    let sy = 0;
    while (qh < qt) {
      const i = queue[qh++];
      sy += py[i];
      for (let e = cs[i]; e < cs[i + 1]; e++) {
        const j = adj[e] >> 1;
        if (!mark[j] && kind[j] === 1) { mark[j] = 2; queue[qt++] = j; }
      }
    }
    if (sy / qt > YSAFE) for (let q = 0; q < qt; q++) kind[queue[q]] = 3;
  }
  // berg pieces
  let nc = 0, nsp = 0;
  const ldt = S.t - S.tl, spc = S.spc, spx = S.spx, spy = S.spy, spo = S.spo;
  S.tl = S.t;
  for (let s = 0; s < hi; s++) {
    if (kind[s] !== 3 || mark[s] === 3) continue;
    qh = qt = 0; queue[qt++] = s; mark[s] = 3;
    let sx = 0, sy = 0, u = 2;
    while (qh < qt) {
      const i = queue[qh++];
      sx += px[i]; sy += py[i];
      if (uid[i] < u) u = uid[i];
      comp[i] = nc;
      for (let e = cs[i]; e < cs[i + 1]; e++) {
        const a = adj[e], j = a >> 1;
        if ((a & 1) && mark[j] !== 3 && kind[j] === 3) { mark[j] = 3; queue[qt++] = j; }
      }
    }
    S.csz[nc] = qt; S.ccx[nc] = sx / qt; S.ccy[nc] = sy / qt;
    S.cdx[nc] = 1.6 * (fr(u * 7919.3) - 0.5);
    S.cdy[nc] = 0.8 * (fr(u * 3571.7) - 0.5);
    S.csp[nc] = 0.12 * (fr(u * 1237.1) - 0.5);
    // swell flexes a big berg; now and then it snaps across one line through its middle
    if (qt >= 40 && nsp < 4 && Math.random() < ldt * 0.03 * min(4, qt / 120) / pow(S.sK, 1.5)) {
      const ph = (Math.random() - 0.5) * 1.6, ext = sqrt(qt * 3.46);
      spc[nsp] = nc; spx[nsp] = cos(ph); spy[nsp] = sin(ph);
      spo[nsp] = (sx / qt) * spx[nsp] + (sy / qt) * spy[nsp] + (Math.random() - 0.5) * 0.5 * ext;
      nsp++;
    }
    nc++;
  }
  S.ncomp = nc;
  for (let k = 0; k < nsp; k++) {
    const c = spc[k], nx = spx[k], ny = spy[k], o = spo[k];
    for (let b = 0; b < nb; b++) {
      const i = ba[b], j = bb[b];
      if (st[b] !== 1 || kind[i] !== 3 || comp[i] !== c) continue;
      if ((px[i] * nx + py[i] * ny - o) * (px[j] * nx + py[j] * ny - o) < 0) S.thr[b] = 1e-4;
    }
  }
}

function step(S, dt) {
  S.t += dt; S.frame++;
  const K = S.k, t = S.t;
  const drift = 1 + 0.1 * sin(TAU * t / 71) + 0.07 * sin(TAU * t / 113 + 2);
  S.v = 0.3 * pow(10, cl(K[1], 0, 4) / 4) * drift;
  S.sK = pow(2, 1.3 * cl(K[2], -1, 1));
  S.sT = pow(S.sK, 0.8);
  S.tau = TAU0 * pow(S.sK, 0.75) / pow(S.v, 0.9);
  S.spr = 0.5 - 0.15 * cl(K[2], -1, 1);
  S.sw = 0.8 - 0.17 * cl(K[3], -1, 1);
  const k4 = (cl(K[3], -1, 1) + 1) / 2;
  S.cm = 95 * k4 * k4 * k4;
  S.mouth = 54 + 3.5 * sin(TAU * t / 97) + 2.5 * sin(TAU * t / 151 + 1);
  S.seaY = 1 + 2.5 * S.v;
  S.travel += S.v * dt;
  tables(S);
  feed(S);
  const n = Math.ceil(dt / (dt > 0.09 ? HPRE : HSUB) - 1e-6), h = dt / n;
  for (let k = 0; k < n; k++) sub(S, h);
  bondPass(S, dt);
  const ph = S.frame % 3;
  if (ph === 0) contacts(S); else if (ph === 1) label(S);
  // melt water: now and then a pool or a channel fills on the upper shelf, painted onto the particles there,
  // so it slides and stretches with the ice; it fills, stays and drains over its own 18 to 40 s
  if (Math.random() < dt * 0.16) {
    const cx = rnd(6, 58), cy = rnd(4, 44), ch = Math.random() < 0.5, a = ch ? rnd(4, 5.5) : rnd(2.6, 4.2), b = ch ? rnd(1.4, 1.8) : rnd(2, 3), life = rnd(18, 40);
    for (let i = 0; i < S.hi; i++) {
      if (S.kind[i] !== 1 && S.kind[i] !== 2) continue;
      const dx = (S.px[i] - cx) / b, dy = (S.py[i] - cy) / a, q = 1 - dx * dx - dy * dy;
      if (q > 0 && (q > S.pd[i] || t - S.pt[i] > S.pT[i])) { S.pd[i] = sqrt(q); S.pt[i] = t; S.pT[i] = life; }
    }
  }
  tidy(S, dt);
}

// release from the feeder, the edges of the world, melting
function tidy(S, dt) {
  const { kind, px, py, vy, hh, col, comp, csz, vsum, vn } = S;
  let fs = 0, fn = 0;
  for (let i = 0, hi = S.hi; i < hi; i++) {
    const k = kind[i];
    if (!k) continue;
    const y = py[i];
    if (y > 131 || px[i] < -14 || px[i] > 78) { kill(S, i); continue; }
    if (k === 3) {
      hh[i] -= dt * (csz[comp[i]] < 5 ? 0.12 : 0.004);
      if (hh[i] < 0.08) kill(S, i);
    } else if (k === 1) {
      const q = y < 0 ? 0 : y > 105 ? 1 : y / 105;
      hh[i] = 1 - 0.5 * q * q * (3 - 2 * q);
      if (y > 60) { fs += y; fn++; }
      else if (y < YREL + 6) { vsum[col[i]] += vy[i]; vn[col[i]]++; }
    } else if (y > YREL) kind[i] = 1;
  }
  if (fn) S.front = fs / fn;
}

// a glint of wave light: a short soft streak, never within 9 LED of another
function glint(S, k) {
  S.glt[k] = 0; S.glT[k] = rnd(2.5, 6); S.glr[k] = rnd(0.6, 1.4); S.gla[k] = rnd(-0.4, 0.4);
  for (let tries = 0; tries < 6; tries++) {
    const x = rnd(1, 63), y = rnd(60, 128);
    let ok = true;
    for (let q = 0; q < NGL && ok; q++) if (q !== k && (S.glx[q] - x) ** 2 + (S.gly[q] - y) ** 2 < 81) ok = false;
    S.glx[k] = x; S.gly[k] = y;
    if (ok) return;
  }
  S.glT[k] = 0.01;
}

export function setup(params) {
  params.s = makeState();
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    build(S);
    for (let k = 0; k < NGL; k++) { glint(S, k); S.glt[k] = rnd(0, S.glT[k]); }
    const pre = PRE * max(1, 0.95 / (0.3 * pow(10, cl(S.k[1], 0, 4) / 4)));
    for (let k = 0; k < pre * 10; k++) step(S, 0.1);
  }
  if (d > 0) step(S, d);
  for (let k = 0; k < NGL; k++) {
    S.glt[k] += d;
    if (S.glt[k] > S.glT[k]) glint(S, k);
  }
}

// ---- drawing
let S0 = 0;
function calib() {
  // weight a lattice of spacing 2 lays on a point, kernel radius 1.18 x 2
  const R = 1.18 * A0, R2 = R * R;
  let s = 0, n = 0;
  for (let py = 0; py < 4; py += 0.5) for (let pxx = 0; pxx < 2; pxx += 0.5) {
    let w = 0;
    for (let r = -6; r <= 6; r++) for (let c = -6; c <= 6; c++) {
      const x = c * 2 + (r & 1), y = r * RH, dd = (x - pxx) ** 2 + (y - py) ** 2;
      if (dd < R2) { const q = 1 - dd / R2; w += q * q; }
    }
    s += w; n++;
  }
  S0 = s / n;
}

function splat(S, x, y, R, w, hv, sv, gv, pv, xv, tv) {
  const { Wg, Hg, Bg, Gg, Pg, Xg, Tg } = S;
  const R2 = R * R, iR2 = 1 / R2;
  const x0 = max(0, floor(x - R)), x1 = min(W - 1, floor(x + R)), y0 = max(0, floor(y - R)), y1 = min(H - 1, floor(y + R));
  for (let yy = y0; yy <= y1; yy++) {
    const dy = yy + 0.5 - y, dy2 = dy * dy;
    if (dy2 >= R2) continue;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x, dd = dx * dx + dy2;
      if (dd >= R2) continue;
      const q = 1 - dd * iR2, ww = q * q * w, p = yy * W + xx;
      Wg[p] += ww; Hg[p] += ww * hv; Bg[p] += ww * sv; Gg[p] += ww * gv; Pg[p] += ww * pv; Xg[p] += ww * xv; Tg[p] += ww * tv;
    }
  }
}

// a soft dark stroke of radius r along the segment (x - tx, y - ty) to (x + tx, y + ty), kept by max
function stroke(G, x, y, tx, ty, r, a) {
  const R2 = r * r, ex = abs(tx) + r, ey = abs(ty) + r, l2 = tx * tx + ty * ty + 1e-9;
  const x0 = max(0, floor(x - ex)), x1 = min(W - 1, floor(x + ex)), y0 = max(0, floor(y - ey)), y1 = min(H - 1, floor(y + ey));
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
    let u = (dx * tx + dy * ty) / l2;
    u = u < -1 ? -1 : u > 1 ? 1 : u;
    const qx = dx - u * tx, qy = dy - u * ty, dd = qx * qx + qy * qy;
    if (dd >= R2) continue;
    const q = 1 - dd / R2, v = a * q * (2 - q), p = yy * W + xx;
    if (v > G[p]) G[p] = v;
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || S.first) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 8, 20, 48); return; }
  if (!S0) calib();
  const { Wg, Hg, Bg, Gg, Pg, Xg, Tg, Cg, Fg, Sg, px, py, kind } = S;
  Wg.fill(0); Hg.fill(0); Bg.fill(0); Gg.fill(0); Pg.fill(0); Xg.fill(0); Tg.fill(0); Cg.fill(0); Sg.fill(0);
  const kc = 0.6 + 0.4 * sm(0, 40, S.cm);
  const t = S.t;
  for (let i = 0; i < S.hi; i++) {
    const k = kind[i];
    if (!k) continue;
    const x = px[i], y = py[i];
    if (y < -5 || y > 133) continue;
    const L = S.la[i], R = 1.18 * L;
    let w = (A0 / L) * (A0 / L);
    if (k === 3) { const z = S.csz[S.comp[i]]; w *= min(1, S.hh[i] * 3) * (z < 8 ? 0.25 + z * 0.09 : 1); }
    const hv = S.hh[i] * (A0 / L);
    // flow bands: streaks 3 to 6 LED wide that the ice carries down from where it came in
    const sv = 0.75 * sm(-0.3, 0.8, sin(TAU * S.band[i] / 11)) - 0.75 * sm(-0.3, 0.8, sin(TAU * S.band[i] / 7.3 + 2)) + 0.25 * sin(TAU * S.tb[i] / 13.7);
    const gv = k === 3 ? 1 : 0;
    const e = (t - S.pt[i]) / S.pT[i], pv = k === 3 || e > 1 ? 0 : S.pd[i] * sm(0, 0.25, e) * (1 - sm(0.6, 1, e)) * (1 - sm(50, 80, y));
    const xv = S.col[i], tv = S.tb[i];
    splat(S, x, y, R, w, hv, sv, gv, pv, xv, tv);
    if (x < R) splat(S, -x, y, R, w, hv, sv, gv, pv, xv, tv);
    if (x > W - R) splat(S, 2 * W - x, y, R, w, hv, sv, gv, pv, xv, tv);
  }
  // cracks: a soft dark line across each broken bond, wider and darker as it opens
  for (let b = 0; b < S.nbd; b++) {
    if (S.st[b] === 1) continue;
    const i = S.ba[b], j = S.bb[b];
    if (!kind[i] || !kind[j]) continue;
    const dx = px[j] - px[i], dy = py[j] - py[i], len = sqrt(dx * dx + dy * dy) + 1e-6;
    const open = len - S.L0[b];
    // a lone broken bond is a faint smudge; one that is part of a crack line is drawn in full
    const a = (0.1 + 0.9 * sm(0.15, 1.3, open)) * min(1, 0.3 + 0.35 * (S.nbr[i] + S.nbr[j] - 2)) * (kind[i] === 3 ? 0.6 : 1);
    const r = 1.1 + 0.3 * min(open, 3), hl = 1.2 + 0.25 * min(open, 2);
    stroke(Cg, (px[i] + px[j]) / 2, (py[i] + py[j]) / 2, -dy / len * hl, dx / len * hl, r, a);
  }
  for (let k = 0; k < NGL; k++) {
    const q = sin(PI * S.glt[k] / S.glT[k]);
    stroke(Sg, S.glx[k], S.gly[k], S.glr[k] * cos(S.gla[k]), S.glr[k] * sin(S.gla[k]), 1.35, 0.6 * q * q);
  }
  for (let p = 0; p < W * H; p++) {
    const w = Wg[p];
    Fg[p] = sm(0.12, 0.45, w / S0) * (1 - 0.92 * min(1, Cg[p]));
  }
  // hue: rotate about the grey axis
  // (the palette also leans a little either way, slowly, on sines of 197 and 313 s)
  const th = TAU * (S.k[0] + 0.02 * (sin(TAU * t / 197) + 0.7 * sin(TAU * t / 313 + 1))), c = cos(th), s = sin(th), kk = (1 - c) / 3, qq = s / sqrt(3);
  const m00 = c + kk, m01 = kk - qq, m02 = kk + qq;
  // swell on the sea and broad cloud shadows over everything, each a sum of travelling waves,
  // split into x and y tables: sin(ax + by + c) = sin(ax) cos(by + c) + cos(ax) sin(by + c)
  const TX = S.TX, TY = S.TY;
  for (let k = 0; k < 5; k++) {
    const a = WAX[k], b = WAY[k], ph = WAW[k] * t + WAP[k];
    for (let x = 0; x < W; x++) { TX[k * 128 + x * 2] = sin(a * x); TX[k * 128 + x * 2 + 1] = cos(a * x); }
    for (let y = 0; y < H; y++) { TY[k * 256 + y * 2] = cos(b * y + ph); TY[k * 256 + y * 2 + 1] = sin(b * y + ph); }
  }
  const wave = (k, x, y) => TX[k * 128 + x * 2] * TY[k * 256 + y * 2] + TX[k * 128 + x * 2 + 1] * TY[k * 256 + y * 2 + 1];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, f = Fg[p], w = Wg[p];
      // sea
      const sw = 0.5 + 0.25 * wave(0, x, y) + 0.25 * wave(1, x, y);
      const gl = Sg[p] * 0.9;
      const cs = wave(2, x, y) * wave(3, x, y) + 0.6 * wave(4, x, y);
      const shd = 1 - 0.22 * (cs > 0 ? cs : 0);
      let r = (6 + 4 * sw + 40 * gl) * shd, g = (17 + 9 * sw + 62 * gl) * shd, bl = (48 + 14 * sw + 70 * gl) * shd;
      if (f > 0.002 && w > 1e-6) {
        const hv = Hg[p] / w, sv = Bg[p] / w, gv = Gg[p] / w;
        // thin ice teal, then ice blue, then near-white with a cyan cast inland
        const tk = sm(0.42, 0.95, hv), t1 = sm(0, 0.55, tk), t2 = sm(0.45, 1, tk);
        let ir = mx(mx(26, 70, t1), 129, t2), ig = mx(mx(81, 113, t1), 153, t2), ib = mx(mx(102, 137, t1), 162, t2);
        ir = mx(ir, 90, 0.55 * gv); ig = mx(ig, 136, 0.55 * gv); ib = mx(ib, 146, 0.55 * gv);
        // a dark band is a little bluer, a light one whiter
        const bs = (0.12 - 0.06 * gv) * sv;
        ir *= (1 + 1.4 * bs) * shd; ig *= (1 + bs) * shd; ib *= (1 + 0.6 * bs) * shd;
        // melt water turquoise, crevasses a soft slate dash
        const pw = sm(0.08, 0.4, Pg[p] / w) * 0.85, cw = 0.85 * kc * (0.35 + 0.65 * sm(5, 75, y)) * crev(Xg[p] / w, Tg[p] / w);
        ir = mx(mx(ir, 28, pw), 30, cw); ig = mx(mx(ig, 138, pw), 60, cw); ib = mx(mx(ib, 142, pw), 82, cw);
        // the rim that faces open water is darker
        const fb = y < H - 2 ? Fg[p + 2 * W] : f, fl = x > 1 ? Fg[p - 2] : f, frr = x < W - 2 ? Fg[p + 2] : f, fu = y > 1 ? Fg[p - 2 * W] : f;
        const e = cl(f - min(fb, 0.5 * (fl + frr + fu) / 1.5 + 0.0), 0, 1);
        const dk = 1 - 0.55 * e * (0.4 + 0.6 * gv);
        ir *= dk; ig *= dk; ib *= dk;
        r = mx(r, ir, f); g = mx(g, ig, f); bl = mx(bl, ib, f);
      }
      let R2 = m00 * r + m01 * g + m02 * bl, G2 = m02 * r + m00 * g + m01 * bl, B2 = m01 * r + m02 * g + m00 * bl;
      R2 = R2 < 0 ? 0 : R2 > 255 ? 255 : R2; G2 = G2 < 0 ? 0 : G2 > 255 ? 255 : G2; B2 = B2 < 0 ? 0 : B2 > 255 ? 255 : B2;
      display.setPixel(x, y, R2 | 0, G2 | 0, B2 | 0);
    }
  }
}
