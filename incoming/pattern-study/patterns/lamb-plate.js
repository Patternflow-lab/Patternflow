// ===== Patternflow pattern =====
// Title:   Lamb Plate
// Family:  lambplate
// Idea:    A lattice of 9 columns by 22 rows of material points stands for a stretch of elastic plate seen edge on, its thickness across the 64 columns and its length down the 128 rows, and bursts of guided waves run down it with the exact Rayleigh-Lamb mode shapes, so the rows bunch and tilt, the plate thins, thickens and bends, each mode packet runs at its own speed and spreads as it goes, and the cells are tinted cool where the material is squeezed, warm where it is stretched and brighter where it shears hard.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: guided elastic waves in a free plate and the Rayleigh-Lamb frequency equations (Lord Rayleigh, 1889, and Horace Lamb, 1917, years from memory), a wave packet as a sum of the modes at a band of wavenumbers, each with its own phase speed and group speed, original, pattern round 323
// Round:   323
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Frequency=0.6..6, Parity=-1..1, Bandwidth=-0.5..1
//
// Knob 1: Hue. 0 to 1, opening at 0. It does not turn the colour wheel, which would sooner or later pair a red with a green. It slides between three sets. At 0 the plate is slate blue, squeezed material sea teal and stretched material apricot; at 0.5 blue, azure and amber; at 1 indigo, periwinkle and amber. Strongly sheared material is lighter, and slow clouds of plum and teal drift through the plate.
// Knob 2: Frequency. 0.6 to 6, opening at 2. The centre frequency of each burst as omega h over cT, h being half the plate thickness and cT the shear speed; each burst lands within 12 percent of the knob. Below 1.58 only the two lowest modes exist, S0 that stretches the plate along its length and A0 that bends it. A1 switches on at 1.58, S1 at 2.65, S2 at 3.16, A2 at 4.69, A3 at 5.66 and S3 at 6.28. Each mode has its own wavelength at the same frequency, so the picture goes from one long bend to a tangle of short ripples, and the modes of a burst part at different speeds.
// Knob 3: Parity. -1 to 1, opening at 0. How the burst is struck. At -1 the source is even about the mid plane and only the symmetric modes S0 to S3 run, which squeeze and stretch the rows and make the plate thinner and thicker. At 1 it is odd and only the antisymmetric modes A0 to A3 run, which bend the plate and set one face warm while the other goes cool. In between both families run, with weights cos and sin of (K3 + 1) times 45 degrees.
// Knob 4: Bandwidth. -0.5 to 1, opening at 0.06. How short the burst is. Its length along the plate is a Gaussian 0.67 h (18 LED) in standard deviation at -0.5, 0.48 h (13 LED) at the opening and 0.28 h (7 LED) at 1. The long burst is a train of a few wavelengths that holds its shape for a while; the short one is a click that spreads into a chirp, the short waves of each mode running ahead of or behind the long ones.
//
// What is drawn. The panel is a stretch of free plate 2h thick, h = 27 LED, with the two faces at x = 5 and 59 and a dark ground outside. The plate is a lattice of 9 columns by 22 rows of material points, 6.75 LED apart (three rows lie off the panel), and every point moves with the true Lamb mode shapes of a plate with cL/cT = 1.8, a Poisson ratio of 0.28 (at exactly 2 the S1 and S2 cut-offs coincide). The deformed lattice is drawn as 2 LED lines along every row and every column, with a 3 LED node at each crossing, so the eye follows the cells as they squeeze, shear and bend. The cells between the lines are filled quads, and the colour of each pixel in them is worked out from the dilatation and shear interpolated across the quad, so the edge between a squeezed band and a stretched one is sharp. The points on the two faces are bigger and joined by a bright rail. One h over cT is 0.85 s of panel time.
// Exact. The Rayleigh-Lamb equations of both families are solved in setup for 98 wavenumbers from 0.1 to 9.8 (in 1/h), on every branch up to omega = 8.6, by scanning for sign changes and bisecting. The stress-free condition at both faces holds to better than 1e-8 of the field, and the two null vectors of the boundary matrix give the same shape. A burst is a sum over 24 wavenumbers spaced 0.2 of the packet bandwidth apart, each a plane wave cos(k x - omega(k) t) with the mode shape of its own wavenumber, for every mode that exists at the burst's centre frequency. A mode's carrier is the wavenumber where its branch crosses that frequency going up, so each packet travels at its own group speed and spreads with its own dispersion (the backward wave just under the S1 cut-off is left out). The colour is made from the true linear strain: the sign of the dilatation sets warm or cool and the largest shear strain, sqrt(((exx - eyy) / 2)^2 + (gxy / 2)^2), sets how much lighter it is. (Near omega 2.24 S0 has no dilatation at all and is pure shear, so the lift uses the largest shear, not gxy alone.)
// Cosmetic. The displacement is a constant gain per mode of 8 / (k + 0.2) LED, kept between 1.4 and 4.6 and then softly limited at 5.5 LED, so the strain in the drawn lattice is far above any real wave's. The colours have their own gain, set so that every mode reads about equally strong, and a little less for the longest waves and the dilatation maps to colour by a steep ramp, none below 0.1 and full above 0.44, which puts an edge on a front. A packet that has spread is held up to 1.4 times its true amplitude, and the bursts on the plate are scaled together by the root of their number. A burst starts above the panel, fades in over 0.8 s and fades out over the last 3.5 s of a 12 s life, which stands in for damping and stops the modes near a cut-off from ringing for ever; a new one starts every 1.3 to 3.7 s. The weights of the modes of a burst (0.6 to 1), its frequency, its start and the phase of each mode are random. Excitation is not modelled. The shading of the ground and the cells is 20 slow waves of 9 to 83 s whose phases wander, and the cells also brighten a little where they are far from rest. None of that is physics.

const W = 64;
const H = 128;
const { floor, abs, exp, sin, cos, sqrt, PI, min, max, tanh } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const CT = 1, CL = 1.8;         // bulk shear and compressional speeds, h = 1
const NC = 9;                   // lattice columns across the thickness
const NR = 22;                  // lattice rows down the length
const XC = 31.5, HW = 27;       // plate centre column and h in LED
const SP = 6.75;                // row spacing in LED
const TS = 0.85;                // panel seconds per h / cT
const KMIN = 0.1, DK = 0.1, NKG = 98;   // wavenumber table
const WMAX = 8.6;               // highest omega tabulated
const NM = 10;                  // modes 0 to 4 are S0 to S4, modes 5 to 9 are A0 to A4
const NJ = 24;                  // wavenumbers in a packet
const LIFE = 12;                // seconds a burst lives
const SW = 20;                  // slow waves of the shading: 0 to 9 brightness, 10 to 14 and 15 to 19 two tints
const NB = 10, NU = 5;
const KGRID = (j) => KMIN + j * DK;

// ---- Rayleigh-Lamb ---------------------------------------------------------------------------
// p^2 = w^2/cL^2 - k^2, q^2 = w^2/cT^2 - k^2; cs(s2, y) is cos(s y) and sn(s2, y) is sin(s y)/s, real for any s2.
function cs(s2, y) { return s2 >= 0 ? cos(sqrt(s2) * y) : Math.cosh(sqrt(-s2) * y); }
function sn(s2, y) {
  if (abs(s2) < 1e-12) return y;
  return s2 > 0 ? sin(sqrt(s2) * y) / sqrt(s2) : Math.sinh(sqrt(-s2) * y) / sqrt(-s2);
}
function FS(k, w) {
  const p2 = w * w / (CL * CL) - k * k, q2 = w * w / (CT * CT) - k * k, d = q2 - k * k;
  return d * d * sn(q2, 1) * cs(p2, 1) + 4 * k * k * p2 * cs(q2, 1) * sn(p2, 1);
}
function FA(k, w) {
  const p2 = w * w / (CL * CL) - k * k, q2 = w * w / (CT * CT) - k * k, d = q2 - k * k;
  return 4 * k * k * q2 * sn(q2, 1) * cs(p2, 1) + d * d * cs(q2, 1) * sn(p2, 1);
}
// mode shapes at depth y, from the stress-free condition at y = 1; ux is along the plate and uy across it,
// u_x = ux cos(kx - wt) and u_y = -uy sin(kx - wt). Two equivalent null vectors of the boundary matrix;
// the caller takes the larger one.
function shapeS(r, k, w, y) {
  const p2 = w * w / (CL * CL) - k * k, q2 = w * w / (CT * CT) - k * k, d = q2 - k * k;
  if (r === 0) {
    return [2 * k * k * cs(q2, 1) * cs(p2, y) + d * cs(p2, 1) * cs(q2, y),
      2 * k * p2 * cs(q2, 1) * sn(p2, y) - k * d * cs(p2, 1) * sn(q2, y)];
  }
  return [k * (-d * sn(q2, 1) * cs(p2, y) + 2 * p2 * sn(p2, 1) * cs(q2, y)),
    -p2 * (d * sn(q2, 1) * sn(p2, y) + 2 * k * k * sn(p2, 1) * sn(q2, y))];
}
function shapeA(r, k, w, y) {
  const p2 = w * w / (CL * CL) - k * k, q2 = w * w / (CT * CT) - k * k, d = q2 - k * k;
  if (r === 0) {
    return [-q2 * (2 * k * k * sn(q2, 1) * sn(p2, y) + d * sn(p2, 1) * sn(q2, y)),
      k * (2 * q2 * sn(q2, 1) * cs(p2, y) - d * sn(p2, 1) * cs(q2, y))];
  }
  return [k * (-d * cs(q2, 1) * sn(p2, y) + 2 * q2 * cs(p2, 1) * sn(q2, y)),
    d * cs(q2, 1) * cs(p2, y) + 2 * k * k * cs(p2, 1) * cs(q2, y)];
}

function rootsOf(F, k, out) {
  out.length = 0;
  const n = 320;
  let wa = 2e-3, fa = F(k, wa);
  for (let i = 1; i <= n; i++) {
    const wb = (WMAX * i) / n, fb = F(k, wb);
    if (fa * fb < 0) {
      let a = wa, b = wb, f1 = fa;
      for (let j = 0; j < 42; j++) {
        const m = 0.5 * (a + b), fm = F(k, m);
        if (f1 * fm <= 0) b = m; else { a = m; f1 = fm; }
      }
      out.push(0.5 * (a + b));
    }
    wa = wb; fa = fb;
  }
}

// The tables: omega of every branch at every wavenumber, and the mode shape and its depth derivative at the
// lattice columns. Computed once.
let OM = null, SHT = null, WLO = null;
function buildTables() {
  OM = []; for (let m = 0; m < NM; m++) OM.push(new Float32Array(NKG).fill(NaN));
  SHT = new Float32Array(NM * NKG * 4 * NC);
  WLO = new Float64Array(NM).fill(1e9);
  const prev = []; for (let m = 0; m < NM; m++) prev.push(null);
  const rs = [];
  const dep = []; for (let i = 0; i < NC; i++) dep.push(-1 + (2 * i) / (NC - 1));
  const E = 1e-3;
  for (let j = 0; j < NKG; j++) {
    const k = KGRID(j);
    for (let fam = 0; fam < 2; fam++) {
      rootsOf(fam ? FA : FS, k, rs);
      const shape = fam ? shapeA : shapeS;
      for (let n = 0; n < min(rs.length, 5); n++) {
        const m = fam * 5 + n, w = rs[n];
        // pick the better conditioned of the two null vectors
        let s0 = 0, s1 = 0;
        for (let i = 0; i <= 16; i++) {
          const y = -1 + i / 8, a = shape(0, k, w, y), b = shape(1, k, w, y);
          s0 += a[0] * a[0] + a[1] * a[1]; s1 += b[0] * b[0] + b[1] * b[1];
        }
        const r = s1 > s0 ? 1 : 0;
        const sc = 1 / sqrt(max(s0, s1) / 17);
        const v = new Float64Array(4 * NC);
        for (let i = 0; i < NC; i++) {
          const a = shape(r, k, w, dep[i]), up = shape(r, k, w, dep[i] + E), dn = shape(r, k, w, dep[i] - E);
          v[i] = a[0] * sc; v[NC + i] = a[1] * sc;
          v[2 * NC + i] = ((up[0] - dn[0]) / (2 * E)) * sc; v[3 * NC + i] = ((up[1] - dn[1]) / (2 * E)) * sc;
        }
        // keep the sign continuous along the branch
        const pv = prev[m];
        if (pv) {
          let dot = 0;
          for (let i = 0; i < 2 * NC; i++) dot += v[i] * pv[i];
          if (dot < 0) for (let i = 0; i < 4 * NC; i++) v[i] = -v[i];
        }
        prev[m] = v;
        OM[m][j] = w;
        if (w < WLO[m]) WLO[m] = w;
        const base = (m * NKG + j) * 4 * NC;
        for (let i = 0; i < 4 * NC; i++) SHT[base + i] = v[i];
      }
    }
  }
}

// the wavenumber at which branch m crosses omega w going up (positive group speed), or -1
function carrier(m, w) {
  const o = OM[m];
  for (let j = NKG - 1; j > 0; j--) {
    const a = o[j - 1], b = o[j];
    if (a !== a || b !== b) continue;
    if (a < w && w <= b) return KGRID(j - 1) + (DK * (w - a)) / (b - a);
  }
  return -1;
}

// ---- palette ---------------------------------------------------------------------------------
// Knob 1 does not turn the colour wheel. It slides between three designed sets, so that the squeezed tone
// stays a cool one (sea teal, azure, periwinkle) and the stretched tone stays an amber, whatever the knob does.
const STOPS = [
  { cool: [58, 214, 208], warm: [250, 182, 96], base: [34, 58, 104], ground: [26, 34, 58] },
  { cool: [62, 150, 255], warm: [255, 196, 88], base: [32, 52, 124], ground: [26, 32, 66] },
  { cool: [156, 122, 255], warm: [255, 176, 84], base: [58, 46, 126], ground: [36, 30, 68] },
];
const PCOOL = [0, 0, 0], PWARM = [0, 0, 0], PBASE = [0, 0, 0], PGROUND = [0, 0, 0];
function setPal(h) {
  const u = cl(h, 0, 1) * 2, i = u >= 1 ? 1 : 0, f = u - i, A = STOPS[i], B = STOPS[i + 1];
  for (let c = 0; c < 3; c++) {
    PCOOL[c] = A.cool[c] + (B.cool[c] - A.cool[c]) * f;
    PWARM[c] = A.warm[c] + (B.warm[c] - A.warm[c]) * f;
    PBASE[c] = A.base[c] + (B.base[c] - A.base[c]) * f;
    PGROUND[c] = A.ground[c] + (B.ground[c] - A.ground[c]) * f;
  }
}
const RAIL = [214, 226, 255];
const WT = [1, 0.85, 0.7, 0.6, 0.5];
const T1 = [8, -4, 11];       // the two tints the slow waves push the plate and ground towards: plum and teal
const T2 = [-9, 14, 5];

// the colour of a point of the plate: the base, and where the dilatation d is past a small threshold a steep ramp
// to the warm or the cool tone, so a front between squeezed and stretched material has an edge; s lifts the brightness
const TH = 0.14, TW = 0.34;
let SR = 0, SG = 0, SB = 0;
function shade(d, s, br, bg, bb) {
  const warm = d > 0;
  const m = sstep(((warm ? d : -d) - TH) / TW) * 0.88, tg = warm ? PWARM : PCOOL;
  const k = 1 - m, ts = 1 + 0.35 * sstep((s - 0.5) / 0.5);
  SR = (br * k + tg[0] * m) * ts; SG = (bg * k + tg[1] * m) * ts; SB = (bb * k + tg[2] * m) * ts;
}

function knobSet(kv) {
  const k2 = isFinite(kv[1]) ? kv[1] : 2;
  const k3 = isFinite(kv[2]) ? kv[2] : 0;
  const k4 = isFinite(kv[3]) ? kv[3] : 0.06;
  const v = (cl(k4, -0.5, 1) + 0.5) / 1.5;
  const ph = ((cl(k3, -1, 1) + 1) * PI) / 4;
  return {
    hue: cl(+kv[0] || 0, 0, 1),
    w0: cl(k2, 0.6, 6),
    ws: cos(ph),
    wa: sin(ph),
    sk: 1.5 * Math.pow(2.4, v),    // packet bandwidth in 1/h, 1.5 to 3.6
  };
}

// ---- state -----------------------------------------------------------------------------------
const GAP = () => 1.3 + 2.4 * Math.pow(Math.random(), 1.3);
function newBurst(t0) {
  const b = { t0, x0: -34 + 26 * Math.random(), jit: (Math.random() * 2 - 1) * 0.12, amp: 0.75 + 0.25 * Math.random(), ph: new Float64Array(NM), ra: new Float64Array(NM) };
  for (let m = 0; m < NM; m++) { b.ph[m] = TAU * Math.random(); b.ra[m] = 0.6 + 0.4 * Math.random(); }
  return b;
}

function initState(kv) {
  const st = {
    kn: knobSet(kv), t: 0, bursts: [], next: 0,
    buf: new Float32Array(W * H * 3),
    dx: new Float32Array(NR * NC), dy: new Float32Array(NR * NC), dl: new Float32Array(NR * NC), sh: new Float32Array(NR * NC), sd: new Float32Array(NR * NC),
    px: new Float32Array(NR * NC), py: new Float32Array(NR * NC), cr: new Float32Array(NR * NC * 3), at: new Float32Array(NR * NC * 5),
    // slow waves of brightness and tint that belong to no physics: each has its own period and direction,
    // and its phase wanders a little, so they never come back to the same picture
    sw: [], sp: [], skx: [], sky: [], rowS: [], rowC: [], colS: new Float64Array(SW * W), colC: new Float64Array(SW * W),
  };
  const per = [23.1, 37.7, 61.3, 17.9, 47.9, 29.3, 83.1, 41.3, 13.7, 71.9, 53.3, 19.7, 9.3, 33.7, 12.9, 55.7, 21.9, 15.3, 27.7, 39.7];
  const lam = [[90, 110], [-60, 150], [75, -70], [45, 100], [-85, 95], [55, -125], [120, 80], [-50, 115], [70, 60], [-100, -90], [65, 135], [-45, -75], [40, 55], [-35, 70], [55, -45], [-30, 45], [60, 40], [-45, -60], [35, -80], [50, 90]];
  for (let k = 0; k < SW; k++) {
    st.sw.push(TAU / (per[k] * (0.94 + 0.12 * Math.random())));
    st.sp.push(TAU * Math.random());
    st.skx.push(TAU / lam[k][0]);
    st.sky.push(TAU / lam[k][1]);
    const rs = new Float64Array(H), rc = new Float64Array(H);
    for (let y = 0; y < H; y++) { rs[y] = sin(TAU / lam[k][1] * y); rc[y] = cos(TAU / lam[k][1] * y); }
    st.rowS.push(rs); st.rowC.push(rc);
  }
  // pre-run: bursts launched over the last LIFE seconds
  let t = -LIFE;
  while (t < 0) { st.bursts.push(newBurst(t)); t += GAP(); }
  st.next = t;
  return st;
}

export function setup(params) {
  params.st = null;
  if (!OM) buildTables();
}

export function update(dt, input, params) {
  if (!OM) buildTables();
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || (params.st = initState(kv));
  st.kn = knobSet(kv);
  const d = cl(dt || 0, 0, 0.1);
  st.t += d;
  const rw = 0.35 * sqrt(d) * 1.7320508;
  for (let k = 0; k < SW; k++) st.sp[k] += rw * (Math.random() + Math.random() + Math.random() + Math.random() - 2);
  while (st.next <= st.t) { st.bursts.push(newBurst(st.next)); st.next += GAP(); }
  while (st.bursts.length && st.t - st.bursts[0].t0 > LIFE) st.bursts.shift();
}

// ---- the wave field --------------------------------------------------------------------------
const cu = new Float64Array(5 * NC);
const cw = new Float64Array(NM);
const ck = new Float64Array(NM);

function field(st) {
  const kn = st.kn, dx = st.dx, dy = st.dy, dl = st.dl, sh = st.sh, sd = st.sd;
  dx.fill(0); dy.fill(0); dl.fill(0); sh.fill(0); sd.fill(0);
  const sk = kn.sk, dk = 0.2 * sk;
  // bursts add up as independent waves, so their sum is scaled by the root of their number to keep the level steady
  let e2 = 0;
  for (let b = 0; b < st.bursts.length; b++) {
    const a = st.t - st.bursts[b].t0, e = sstep(a / 0.8) * (1 - sstep((a - (LIFE - 3.5)) / 3.5));
    e2 += e * e;
  }
  const bn = 1.3 / sqrt(max(1.6, e2));
  for (let b = 0; b < st.bursts.length; b++) {
    const bt = st.bursts[b];
    const age = st.t - bt.t0;
    const env = bt.amp * sstep(age / 0.8) * (1 - sstep((age - (LIFE - 3.5)) / 3.5));
    if (env <= 0) continue;
    const tau = age / TS;
    const w0 = kn.w0 * (1 + bt.jit);
    // which modes run, their carriers and weights
    let sum2 = 0;
    for (let m = 0; m < NM; m++) {
      cw[m] = 0;
      if (!(WLO[m] < w0)) continue;
      const k0 = carrier(m, w0);
      if (k0 < 0) continue;
      ck[m] = k0;
      cw[m] = (m < 5 ? kn.ws : kn.wa) * bt.ra[m] * sstep((w0 - WLO[m]) / 0.25);
      sum2 += cw[m] * cw[m];
    }
    if (sum2 < 1e-9) continue;
    const norm = env * bn / sqrt(sum2);
    for (let m = 0; m < NM; m++) {
      if (cw[m] === 0) continue;
      const k0 = ck[m];
      // colour gain: the strain of the mode at its carrier, so every mode reads about equally strong
      const jn = cl(Math.round((k0 - KMIN) / DK), 0, NKG - 1), bq = (m * NKG + jn) * 4 * NC;
      let s2 = 0;
      for (let i = 0; i < NC; i++) {
        const q1 = k0 * SHT[bq + i] + SHT[bq + 3 * NC + i], q2 = k0 * SHT[bq + i] - SHT[bq + 3 * NC + i], q3 = SHT[bq + 2 * NC + i] - k0 * SHT[bq + NC + i];
        s2 += q1 * q1 + q2 * q2 + q3 * q3;
      }
      const gd = cl(8 / (k0 + 0.2), 1.4, 4.6), gc = 7 * (0.26 + 0.74 * min(1, k0 / 1.5)) / sqrt(s2 / NC + 1e-6);
      const om = OM[m];
      // the packet's peak falls as it spreads; this holds the drawn amplitude up (up to 1.4 times)
      const jc = cl(Math.round((k0 - KMIN) / DK), 1, NKG - 2);
      const o2 = (om[jc + 1] - 2 * om[jc] + om[jc - 1]) / (DK * DK);
      const X = o2 === o2 ? o2 * tau * sk * sk : 0;
      const am = cw[m] * norm * min(1.4, Math.pow(1 + X * X, 0.25));
      for (let c = 0; c < NJ; c++) {
        const k = k0 + (c - (NJ - 1) / 2) * dk;
        if (k < KMIN || k > KGRID(NKG - 1) - 1e-6) continue;
        const u = (k - KMIN) / DK, j = min(NKG - 2, floor(u)), f = u - j;
        const o0 = om[j], o1 = om[j + 1];
        if (o0 !== o0 || o1 !== o1) continue;
        const w = o0 + (o1 - o0) * f;
        const z = (k - k0) / sk;
        const a = am * exp(-0.5 * z * z) * dk / (sk * 2.5066283);
        const base0 = (m * NKG + j) * 4 * NC, base1 = base0 + 4 * NC;
        const ag = a * gd, ac = a * gc;
        for (let i = 0; i < NC; i++) {
          const ux = SHT[base0 + i] * (1 - f) + SHT[base1 + i] * f;
          const uy = SHT[base0 + NC + i] * (1 - f) + SHT[base1 + NC + i] * f;
          const uxp = SHT[base0 + 2 * NC + i] * (1 - f) + SHT[base1 + 2 * NC + i] * f;
          const uyp = SHT[base0 + 3 * NC + i] * (1 - f) + SHT[base1 + 3 * NC + i] * f;
          cu[i] = ag * ux; cu[NC + i] = -ag * uy;
          cu[2 * NC + i] = -ac * (k * ux + uyp); cu[3 * NC + i] = 0.5 * ac * (uxp - k * uy);
          cu[4 * NC + i] = -0.5 * ac * (k * ux - uyp);
        }
        const wt = w * tau - bt.ph[m];
        for (let r = 0; r < NR; r++) {
          const xh = ((r - 1) * SP - bt.x0) / HW;
          const th = k * xh - wt;
          const cth = cos(th), sth = sin(th);
          const o = r * NC;
          for (let i = 0; i < NC; i++) {
            dy[o + i] += cu[i] * cth;
            dx[o + i] += cu[NC + i] * sth;
            dl[o + i] += cu[2 * NC + i] * sth;
            sh[o + i] += cu[3 * NC + i] * cth;
            sd[o + i] += cu[4 * NC + i] * sth;
          }
        }
      }
    }
  }
}

// ---- painting --------------------------------------------------------------------------------
let buf = null;

function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}

// a triangle whose corners carry five numbers (the dilatation, the shear and the base colour of the point), shaded
// pixel by pixel from their interpolated values; e0, e1, e2 say which edges (opposite corners 0, 1, 2) are soft
function tri5(x0, y0, n0, x1, y1, n1, x2, y2, n2, e0, e1, e2, at) {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (abs(area) < 1e-3) return;
  const ia = 1 / area, aa = abs(area);
  const s0 = aa / (sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)) + 1e-6);
  const s1 = aa / (sqrt((x0 - x2) * (x0 - x2) + (y0 - y2) * (y0 - y2)) + 1e-6);
  const s2 = aa / (sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) + 1e-6);
  const xa = max(0, floor(min(x0, x1, x2) - 1)), xb = min(W - 1, floor(max(x0, x1, x2) + 1));
  const ya = max(0, floor(min(y0, y1, y2) - 1)), yb = min(H - 1, floor(max(y0, y1, y2) + 1));
  const o0 = n0 * 5, o1 = n1 * 5, o2 = n2 * 5;
  for (let y = ya; y <= yb; y++) {
    const py = y + 0.5;
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5;
      const l0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * ia;
      const l1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * ia;
      const l2 = 1 - l0 - l1;
      let d = 1e9;
      if (e0) d = min(d, l0 * s0);
      if (e1) d = min(d, l1 * s1);
      if (e2) d = min(d, l2 * s2);
      if (!e0 && l0 < -1e-4) continue;
      if (!e1 && l1 < -1e-4) continue;
      if (!e2 && l2 < -1e-4) continue;
      const cov = d >= 1e8 ? 1 : cl(0.5 + d, 0, 1);
      if (cov <= 0) continue;
      const a0 = cl(l0, 0, 1), a1 = cl(l1, 0, 1), a2 = cl(l2, 0, 1), q = 1 / (a0 + a1 + a2 + 1e-9);
      shade((at[o0] * a0 + at[o1] * a1 + at[o2] * a2) * q, (at[o0 + 1] * a0 + at[o1 + 1] * a1 + at[o2 + 1] * a2) * q,
        (at[o0 + 2] * a0 + at[o1 + 2] * a1 + at[o2 + 2] * a2) * q, (at[o0 + 3] * a0 + at[o1 + 3] * a1 + at[o2 + 3] * a2) * q,
        (at[o0 + 4] * a0 + at[o1 + 4] * a1 + at[o2 + 4] * a2) * q);
      blend((y * W + x) * 3, SR, SG, SB, cov);
    }
  }
}

function disc(cx, cy, r, cr, cg2, cb, a, halo) {
  const reach = r + 3.5;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, floor(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, floor(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const d = sqrt(px * px + py * py);
      const i = (y * W + x) * 3;
      if (halo > 0) {
        const hh = 1 - (d * d) / ((r + 3) * (r + 3));
        if (hh > 0) { const v = halo * hh * hh; buf[i] += cr * v; buf[i + 1] += cg2 * v; buf[i + 2] += cb * v; }
      }
      const c = r + 0.5 - d;
      if (c > 0) blend(i, cr, cg2, cb, (c > 1 ? 1 : c) * a);
    }
  }
}

function seg(x0, y0, x1, y1, wd, cr, cg2, cb, a) {
  const xa = max(0, floor(min(x0, x1) - wd - 1)), xb = min(W - 1, floor(max(x0, x1) + wd + 1));
  const ya = max(0, floor(min(y0, y1) - wd - 1)), yb = min(H - 1, floor(max(y0, y1) + wd + 1));
  const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy + 1e-9;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      const t = cl((px * vx + py * vy) / L2, 0, 1);
      const ex = px - t * vx, ey = py - t * vy;
      const d = sqrt(ex * ex + ey * ey);
      const c = wd * 0.5 + 0.5 - d;
      if (c > 0) blend((y * W + x) * 3, cr, cg2, cb, (c > 1 ? 1 : c) * a);
    }
  }
}

function paint(st) {
  buf = st.buf;
  setPal(st.kn.hue);
  const t = st.t;
  const sw = st.sw, sp = st.sp, skx = st.skx, sky = st.sky;
  // ground: the slow waves of brightness (0 to 9) and tint (10 to 19) across the whole panel, one column at a time
  const colS = st.colS, colC = st.colC;
  for (let k = 0; k < SW; k++) {
    for (let x = 0; x < W; x++) { const a = skx[k] * x + sw[k] * t + sp[k]; colS[k * W + x] = sin(a); colC[k * W + x] = cos(a); }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let lum = 0, u1 = 0, u2 = 0;
      for (let k = 0; k < SW; k++) {
        const v = colS[k * W + x] * st.rowC[k][y] + colC[k * W + x] * st.rowS[k][y];
        if (k < NB) lum += v; else if (k < NB + NU) u1 += v * WT[k - NB]; else u2 += v * WT[k - NB - NU];
      }
      const g = 1 + 0.09 * lum;
      const i = (y * W + x) * 3;
      buf[i] = (PGROUND[0] + 0.5 * (T1[0] * u1 + T2[0] * u2)) * g;
      buf[i + 1] = (PGROUND[1] + 0.5 * (T1[1] * u1 + T2[1] * u2)) * g;
      buf[i + 2] = (PGROUND[2] + 0.5 * (T1[2] * u1 + T2[2] * u2)) * g;
    }
  }
  const px = st.px, py = st.py, cr = st.cr, at = st.at, dx = st.dx, dy = st.dy, dl = st.dl, sh = st.sh, sd = st.sd;
  for (let r = 0; r < NR; r++) {
    for (let i = 0; i < NC; i++) {
      const n = r * NC + i;
      // a soft limit on the displacement of each point
      const ex = dx[n], ey = dy[n];
      const x0 = XC + HW * (-1 + (2 * i) / (NC - 1)), y0 = (r - 1) * SP;
      px[n] = x0 + 5.5 * tanh(ex / 5.5);
      py[n] = y0 + 5.5 * tanh(ey / 5.5);
      // the slow shading of the lattice itself, outside the model
      let lum = 0, u1 = 0, u2 = 0;
      for (let k = 0; k < SW; k++) {
        const v = sin(skx[k] * x0 + sky[k] * y0 + sw[k] * t + sp[k]);
        if (k < NB) lum += v; else if (k < NB + NU) u1 += v * WT[k - NB]; else u2 += v * WT[k - NB - NU];
      }
      const bw = cl(1 + 0.13 * lum, 0.6, 1.5) * (1 + 0.2 * tanh(sqrt(ex * ex + ey * ey) / 4.5));
      const o = n * 5;
      at[o] = dl[n] * cl(1 + 0.5 * u2 - 0.3 * u1, 0.35, 1.7);
      at[o + 1] = tanh(1.2 * sqrt(sh[n] * sh[n] + sd[n] * sd[n]));
      at[o + 2] = (PBASE[0] + T1[0] * u1 + T2[0] * u2) * bw;
      at[o + 3] = (PBASE[1] + T1[1] * u1 + T2[1] * u2) * bw;
      at[o + 4] = (PBASE[2] + T1[2] * u1 + T2[2] * u2) * bw;
      shade(at[o], at[o + 1], at[o + 2], at[o + 3], at[o + 4]);
      cr[n * 3] = SR; cr[n * 3 + 1] = SG; cr[n * 3 + 2] = SB;
    }
  }
  // cells: filled quads, shaded pixel by pixel
  for (let r = 0; r < NR - 1; r++) {
    for (let i = 0; i < NC - 1; i++) {
      const n00 = r * NC + i, n01 = n00 + 1, n10 = n00 + NC, n11 = n10 + 1;
      if (py[n00] < -14 || py[n00] > H + 14) continue;
      tri5(px[n00], py[n00], n00, px[n01], py[n01], n01, px[n11], py[n11], n11, 1, 0, 1, at);
      tri5(px[n00], py[n00], n00, px[n11], py[n11], n11, px[n10], py[n10], n10, 1, 1, 0, at);
    }
  }
  // the lattice: 2 LED lines along the rows and along the columns, lighter than the cells they bound
  for (let r = 0; r < NR; r++) {
    for (let i = 0; i < NC - 1; i++) {
      const n0 = r * NC + i, n1 = n0 + 1;
      if (py[n0] < -8 || py[n0] > H + 8) continue;
      lline(px, py, cr, n0, n1);
    }
  }
  for (let i = 1; i < NC - 1; i++) {
    for (let r = 0; r < NR - 1; r++) {
      const n0 = r * NC + i, n1 = n0 + NC;
      if (py[n1] < -8 || py[n0] > H + 8) continue;
      lline(px, py, cr, n0, n1);
    }
  }
  // free faces
  for (let side = 0; side < 2; side++) {
    const i = side ? NC - 1 : 0;
    for (let r = 0; r < NR - 1; r++) {
      const n0 = r * NC + i, n1 = n0 + NC;
      if (py[n1] < -8 || py[n0] > H + 8) continue;
      seg(px[n0], py[n0], px[n1], py[n1], 2.2, RAIL[0] * 0.8, RAIL[1] * 0.8, RAIL[2] * 0.8, 0.95);
    }
  }
  for (let r = 0; r < NR; r++) {
    for (let i = 0; i < NC; i++) {
      const n = r * NC + i;
      if (py[n] < -6 || py[n] > H + 6) continue;
      const o = n * 3;
      if (i === 0 || i === NC - 1) disc(px[n], py[n], 2.7, RAIL[0], RAIL[1], RAIL[2], 0.97, 0.12);
      else disc(px[n], py[n], 1.6, min(255, cr[o] * 0.5 + 125), min(255, cr[o + 1] * 0.5 + 132), min(255, cr[o + 2] * 0.5 + 150), 0.92, 0);
    }
  }
}

// a lattice line between two points, in the colour of the two, lifted towards a pale blue
function lline(px, py, cr, n0, n1) {
  const o0 = n0 * 3, o1 = n1 * 3;
  seg(px[n0], py[n0], px[n1], py[n1], 2, (cr[o0] + cr[o1]) * 0.12 + 150, (cr[o0 + 1] + cr[o1 + 1]) * 0.12 + 160, (cr[o0 + 2] + cr[o1 + 2]) * 0.12 + 188, 0.85);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  field(st);
  paint(st);
  const b = st.buf;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = b[i], g = b[i + 1], bl = b[i + 2];
      const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (mx > 150) { const k = (150 + 66 * (1 - exp(-(mx - 150) / 66))) / mx; r *= k; g *= k; bl *= k; }
      display.setPixel(x, y, r < 0 ? 0 : (r + 0.5) | 0, g < 0 ? 0 : (g + 0.5) | 0, bl < 0 ? 0 : (bl + 0.5) | 0);
    }
  }
}
