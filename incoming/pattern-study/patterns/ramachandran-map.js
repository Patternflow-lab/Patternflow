// ===== Patternflow pattern =====
// Title:   Ramachandran Map
// Family:  dihedralmap
// Idea:    Three Ramachandran maps of a protein backbone are stacked down the panel, glycine over alanine over proline, each a torus of the two turning angles of one residue, glowing teal-green where a right-handed helix fits, amber-coral where an extended strand fits and violet for the left-handed turn, with the clash-forbidden rest left as a dim steel-blue haze, while a swarm of cream walkers on every map diffuses over its landscape at a temperature, hopping across the passes between basins and leaving fading trails, now and then all pulled into the helix at once.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the steric map of a dipeptide drawn by G. N. Ramachandran, C. Ramakrishnan and V. Sasisekharan in 1963 (from memory), who treated atoms as hard spheres and marked which pairs of backbone angles phi and psi let non-bonded atoms keep their distance; the contact distances below are the "normal allowed" ones as I remember them, and the dipeptide geometry, the soft repulsion, the proline ring term and the Langevin walkers are my own rule, none of it fitted to a measured map, pattern round 317
// Round:   317
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Temperature=0.4..4, Contact=-1..1, Pull=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the grey axis, so the brightness stays put. At 0 the helix basin is seafoam teal, the strand basin amber-coral, the left-handed basin lilac, the forbidden ground steel blue and the walkers cream.
// Knob 2: Temperature. 0.4 to 4, opening at 2, where the walkers sit at kT of 1.0 in the units of the landscape (kT is 0.35 at 0.4 and 3.9 at 4, on a log scale). How hot the swarm is. The jitter of a walker grows as the square root of kT, the hops over the passes between basins go from a few a minute to a boil, and the glow widens from the floor of each basin to its rim and then over the walls. At 0.4 the walkers hug the floors and the basins shrink to bright cores; at 4 they cover most of the allowed area and the colour spills over the forbidden ground.
// Knob 3: Contact. -1 to 1, opening at 0. The size of the hard-sphere contact distances, 0.935 times the table at -1, 1.0 at 0 and 1.065 at 1. Low, the allowed areas swell until glycine is nearly all open and alanine joins strand to helix by a wide bridge; high, they shrink to the narrow basins, the passes between them close and proline falls into a string of beads.
// Knob 4: Pull. -1 to 1, opening at 0.06. A bias well that the walkers feel on top of the sterics. Positive digs 5 kT into the right-handed helix basin so that the strand basin drains into it; negative digs the same into the strand and polyproline basins so that the helix drains the other way. The glow leans toward the favoured basin at once, at 0.45 of the strength, and the walkers follow over the next ten seconds or so.
//
// The geometry. For each of the three residues the model places the atoms of a small dipeptide: the carbonyl C and O and the CA of the residue before, N and its H (the ring carbon CD for proline), CA, HA, the side chain CB (one more H for glycine), C, O, and the N, H and CA of the next residue. Bond lengths are N-CA 1.46, CA-C 1.52, C-N 1.33, C=O 1.23, N-H 1.00, CA-HA 1.09, CA-CB 1.53 and N-CD 1.47 angstrom. Bond angles are N-CA-C 111, CA-C-N 116, C-N-CA 122, CA-C-O 121, O-C-N 123, the tetrahedral 110.5 and 109.5 at CA, and 119 at N, with both peptide bonds trans (all from memory, rounded). Phi turns the near peptide plane about N-CA and psi turns the far one about CA-C; each atom is placed from its bond, its angle and its torsion. The side chain sits at phi - 120 degrees, the sign that closes the proline ring (CD-N-CA-CB near 0) at phi = -65 and puts the alanine helix at phi -60 and its left-handed turn at +60.
// The sterics. Every pair of atoms three or more bonds apart whose distance changes with phi or psi gets a contact distance d0: H..H 2.0, C..H 2.4, C..C 3.0, N..C 2.9, C..O 2.8, N..H 2.4, O..H 2.4, N..N 2.7, O..O 2.7 and N..O 2.7, and the O..H of an N-H 1.9 so that a hydrogen bond is not called a clash. A pair costs 1.5 ((c d0 / d)^8 - 1) once c d0 / d passes 1, where c is 1.04 times the Contact knob's scale times a slow breath of 2 to 4 percent, and the costs add. That is a soft wall that starts a little outside the table, so the floor of an allowed area is not quite flat and its roomiest part is the lowest. The sum is capped near 15 kT. Proline adds 24 (1 - cos(phi + 65)) for the ring. The pair distances are worked out once for each of the 64 x 42 cells of each map; after that only the contact scale moves, so every few frames the sum is redone over the 10 or so pairs of each cell that can still touch.
// The walkers. 76 on glycine, 60 on alanine and 60 on proline, every one a (phi, psi) pair in a flexible chain. They do overdamped Langevin motion on the landscape, d theta = -D grad U dt + sqrt(2 D kT dt) xi with D 0.1 rad^2 a second, three sub-steps to each of the 30 steps a second, wrapped at the edges. Each leaves a trail of 34 steps, drawn as soft strokes 2 LED wide that fade with age. A walker is re-seeded at a place weighted by exp(-U) about once in 2 minutes, and after gaps of 70 to 200 s a pull of 4.5 to 6.5 kT into the helix is switched on over one, two or all of the maps for about ten seconds, so the strand basin drains in a stream of trails; the first one comes between 30 and 70 s. The temperature wanders on periods of 23.7, 57 and 139 s, and the contact scale on 31, 43 and 89 s.
// What is drawn. Each map is 64 x 42 LEDs with one dark row between, phi from -180 to 180 across and psi from 180 at the top to -180 at the bottom, as in the textbooks. The glow is exp(-0.6 (U - Umin) / kG) under a light blur, with kG = 0.55 + 1.15 kT so that it is a little wider than where the walkers go. Its colour is a blend of four basin hues by the angular distance to the textbook centres: helix (-63, -43), strand (-120, 130), polyproline II (-66, 146), left-handed helix (57, 47), and the mirror images of the last two, which only glycine allows. The forbidden ground is steel blue and rises a little where the clash is mild. Nothing is a label; the three maps differ by shape alone.

const W = 64, H = 128;
const MW = 64, MH = 42, NC = MW * MH, NM = 3;
const MY = [0, 43, 86];
const NW = 110, TL = 34;
const NWM = [76, 60, 60];       // walkers on glycine, alanine, proline: about one to a few LEDs of allowed area each
const STEP = 1 / 30;
const CF = 1.04, EPS = 1.5, UC = 15, RING = 24;
const GP = 0.6;        // the glow is the Boltzmann weight to this power
const GLB = 0.45;      // the glow shows this much of the bias, so the basin the walkers leave does not go dark
const AP = 5.0, EV0 = 4.5, EV1 = 2;
const DD = 0.1, SUB = 3, SMO = 0.25, RESEED = 0.008;
const DPHI = 2 * Math.PI / MW, DPSI = 2 * Math.PI / MH;
const CAP = 196;
const { floor, abs, exp, sin, cos, sqrt, log, pow, PI, max, min, ceil } = Math;
const TAU = 2 * PI;
const A2R = PI / 180;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapN = (v, n) => { v = v % n; return v < 0 ? v + n : v; };
const wrapD = (d, n) => (d > n / 2 ? d - n : d < -n / 2 ? d + n : d);
const TYPES = ['gly', 'ala', 'pro'];

// ---- the dipeptide ---------------------------------------------------------------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
// the atom bonded to c at length r, with angle b-c-d = ang and torsion a-b-c-d = tor
function place(a, b, c, r, ang, tor) {
  const bc = unit(sub(c, b)), n = unit(crs(sub(b, a), bc)), m = crs(n, bc);
  const x = -r * cos(ang), y = r * sin(ang) * cos(tor), z = r * sin(ang) * sin(tor);
  return [c[0] + bc[0] * x + m[0] * y + n[0] * z, c[1] + bc[1] * x + m[1] * y + n[1] * z, c[2] + bc[2] * x + m[2] * y + n[2] * z];
}
function atoms(type, phi, psi) {
  const N = [0, 0, 0], CA = [1.46, 0, 0];
  const C = [CA[0] - 1.52 * cos(111 * A2R), 1.52 * sin(111 * A2R), 0];
  const CP = place(C, CA, N, 1.33, 122 * A2R, phi);
  const CAP_ = place(CA, N, CP, 1.52, 116 * A2R, PI);
  const at = { N, CA, C, CP, CAP: CAP_ };
  at.OP = place(CA, N, CP, 1.23, 123 * A2R, 0);
  if (type === 'pro') at.CD = place(CAP_, CP, N, 1.47, 126 * A2R, 0);
  else at.H = place(CAP_, CP, N, 1.0, 119 * A2R, 0);
  at.NN = place(N, CA, C, 1.33, 116 * A2R, psi);
  at.O = place(N, CA, C, 1.23, 121 * A2R, psi + PI);
  at.CAN = place(CA, C, at.NN, 1.46, 122 * A2R, PI);
  at.HN = place(CA, C, at.NN, 1.0, 119 * A2R, 0);
  const tb = phi - 2 * PI / 3, th = phi + 2 * PI / 3;
  if (type === 'gly') at.HB = place(CP, N, CA, 1.09, 109.5 * A2R, tb);
  else at.CB = place(CP, N, CA, 1.53, 110.5 * A2R, tb);
  at.HA = place(CP, N, CA, 1.09, 109.5 * A2R, th);
  return at;
}
const BOND = [['CAP', 'CP'], ['CP', 'OP'], ['CP', 'N'], ['N', 'CA'], ['CA', 'HA'], ['CA', 'C'], ['C', 'O'], ['C', 'NN'], ['NN', 'HN'], ['NN', 'CAN']];
function pairsOf(type) {
  const bonds = BOND.concat([type === 'pro' ? ['N', 'CD'] : ['N', 'H'], ['CA', type === 'gly' ? 'HB' : 'CB']]);
  const adj = {};
  for (const [a, b] of bonds) { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
  const names = Object.keys(adj), out = [];
  for (const s of names) {
    const d = { [s]: 0 }, q = [s];
    for (let i = 0; i < q.length; i++) for (const v of adj[q[i]]) if (d[v] === undefined) { d[v] = d[q[i]] + 1; q.push(v); }
    for (const t of names) {
      // CB and CD sit on one ring through CG, so they are not three bonds apart in proline
      if (s < t && d[t] >= 3 && !(type === 'pro' && ((s === 'CB' && t === 'CD') || (s === 'CD' && t === 'CB')))) out.push([s, t]);
    }
  }
  return out;
}
const CT = { CC: 3.0, CH: 2.4, CN: 2.9, CO: 2.8, HH: 2.0, HN: 2.4, HO: 2.4, NN: 2.7, NO: 2.7, OO: 2.7 };
function contact(a, b) {
  const nh = (n) => n === 'H' || n === 'HN';
  if ((a[0] === 'O' && nh(b)) || (b[0] === 'O' && nh(a))) return 1.9;
  return CT[a[0] < b[0] ? a[0] + b[0] : b[0] + a[0]];
}

// ---- the three maps, built once --------------------------------------------------------
const ANCH = [[-63, -43, 0], [-120, 130, 1], [-66, 146, 1], [57, 47, 2], [120, -130, 3], [66, -146, 3]];
const tdist = (a, b) => abs(wrapD(a - b, 360));

function buildMap(type) {
  const pr = pairsOf(type), np = pr.length;
  const dist = new Float32Array(np * NC);
  const mp = {
    type, start: new Int32Array(NC + 1), r: null, ring: new Float32Array(NC),
    U: new Float32Array(NC), Ug: new Float32Array(NC), gu: new Float32Array(NC), gv: new Float32Array(NC), Bs: new Float32Array(NC), tmp: new Float32Array(NC),
    ga: new Float32Array(NC), gb: new Float32Array(NC), cw: new Float32Array(NC * 4), umin: 0, umg: 0, ea: 0, eb: 0,
  };
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const c = y * MW + x;
      const phid = -180 + 360 * (x + 0.5) / MW, psid = 180 - 360 * (y + 0.5) / MH;
      const at = atoms(type, phid * A2R, psid * A2R);
      for (let p = 0; p < np; p++) {
        const a = at[pr[p][0]], b = at[pr[p][1]];
        dist[p * NC + c] = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      }
      if (type === 'pro') mp.ring[c] = RING * (1 - cos((phid + 65) * A2R));
      // the bias wells and the colour blend
      mp.ga[c] = exp(-(pow(tdist(phid, -63), 2) + pow(tdist(psid, -43), 2)) / (2 * 34 * 34));
      mp.gb[c] = min(1, exp(-(pow(tdist(phid, -118), 2) + pow(tdist(psid, 130), 2)) / (2 * 34 * 34)) +
        exp(-(pow(tdist(phid, -66), 2) + pow(tdist(psid, 146), 2)) / (2 * 26 * 26)));
      let s = 0;
      for (const [ap, aq, k] of ANCH) {
        const w = exp(-(pow(tdist(phid, ap), 2) + pow(tdist(psid, aq), 2)) / (2 * 40 * 40));
        mp.cw[c * 4 + k] += w; s += w;
      }
      for (let k = 0; k < 4; k++) mp.cw[c * 4 + k] /= s + 1e-9;
    }
  }
  // keep the pairs that move, and of those the cells where they can come within reach
  const keep = [];
  for (let p = 0; p < np; p++) {
    let lo = 1e9, hi = -1e9;
    for (let c = 0; c < NC; c++) { const d = dist[p * NC + c]; if (d < lo) lo = d; if (d > hi) hi = d; }
    if (hi - lo > 0.05) keep.push(p);
  }
  const rmin = 1 / (CF * 1.12), rs = [];
  for (let c = 0; c < NC; c++) {
    mp.start[c] = rs.length;
    for (const p of keep) {
      const r = contact(pr[p][0], pr[p][1]) / dist[p * NC + c];
      if (r >= rmin) rs.push(r);
    }
  }
  mp.start[NC] = rs.length;
  mp.r = Float32Array.from(rs);
  return mp;
}

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
// the palette before the panel's saturation boost: helix, strand, left-handed, mirror strand, ground, gap, walker
const PAL0 = [[66, 132, 118], [166, 116, 88], [120, 96, 154], [150, 104, 124], [48, 60, 106], [28, 36, 72], [198, 190, 158]];
const pal = new Float32Array(PAL0.length * 3);
function buildPal(h) {
  setHue(h);
  for (let i = 0; i < PAL0.length; i++) {
    const [r, g, b] = PAL0[i];
    pal[i * 3] = cl(m00 * r + m01 * g + m02 * b, 0, 255);
    pal[i * 3 + 1] = cl(m10 * r + m11 * g + m12 * b, 0, 255);
    pal[i * 3 + 2] = cl(m20 * r + m21 * g + m22 * b, 0, 255);
  }
}

// ---- the state -------------------------------------------------------------------------
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
function tempOf(k2) { return 0.35 * pow(11, (k2 - 0.4) / 3.6); }

function initState(kv) {
  const st = {
    t: 0, acc: 0, frame: 0, hi: 0, hue: -9,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], ph: [],
    maps: TYPES.map(buildMap),
    wu: new Float32Array(NM * NW), wv: new Float32Array(NM * NW),
    su: new Float32Array(NM * NW), sv: new Float32Array(NM * NW), age: new Float32Array(NM * NW),
    hu: new Float32Array(NM * NW * TL), hv: new Float32Array(NM * NW * TL),
    evT: [-1e9, -1e9, -1e9], evA: [0, 0, 0], evNext: 30 + 40 * Math.random(),
    tr: new Float32Array(W * H), hd: new Float32Array(W * H), mod: new Float32Array(NC * 4), T: 1, s: [1, 1, 1],
  };
  for (let i = 0; i < 12; i++) st.ph.push(TAU * Math.random());
  for (let i = 0; i < 4; i++) { st.k[i] = kv[i]; st.ks[i] = kv[i]; }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const c = (y * MW + x) * 4, a1 = TAU * (x / 90 + y / 70) + st.ph[6], a2 = TAU * (-x / 60 + y / 110) + st.ph[7];
    st.mod[c] = sin(a1); st.mod[c + 1] = cos(a1); st.mod[c + 2] = sin(a2); st.mod[c + 3] = cos(a2);
  }
  modelParams(st);
  refresh(st);
  for (let m = 0; m < NM; m++) for (let w = 0; w < NWM[m]; w++) seed(st, m, w);
  // let the swarm settle for 30 s of model time before the first frame
  for (let n = 0; n < 900; n++) { st.t += STEP; stepModel(st, n % 3 === 0); }
  return st;
}

// temperature, contact scale and the event pulse for this moment
function modelParams(st) {
  const t = st.t, ph = st.ph, ks = st.ks;
  st.T = tempOf(ks[1]) * (1 + 0.22 * sin(TAU * t / 57 + ph[0]) + 0.14 * sin(TAU * t / 139 + ph[1]) + 0.08 * sin(TAU * t / 23.7 + ph[2]));
  const base = 1 + 0.065 * ks[2];
  const breath = 1 + 0.022 * sin(TAU * t / 43 + ph[3]) + 0.014 * sin(TAU * t / 89 + ph[4]);
  for (let m = 0; m < NM; m++) {
    st.s[m] = base * (breath + 0.006 * sin(TAU * t / 31 + ph[5] + m * 2.1));
    const x = t - st.evT[m];
    let e = 0;
    if (x > 0) { const u = cl(x / 1.2, 0, 1); e = u * u * (3 - 2 * u) * (x < 7 ? 1 : exp(-(x - 7) / 3.5)); }
    st.maps[m].ea = AP * max(ks[3], 0) + st.evA[m] * e;
    st.maps[m].eb = AP * max(-ks[3], 0);
  }
}

// the landscape: soft steric walls, proline ring, bias, a cap, and the gradient in cell units
function refresh(st) {
  for (let m = 0; m < NM; m++) {
    const mp = st.maps[m], sc = st.s[m] * CF, U = mp.U, Ug = mp.Ug, r = mp.r, start = mp.start, ga = mp.ga, gb = mp.gb, ea = mp.ea, eb = mp.eb, ring = mp.ring;
    let um = 1e9, ug = 1e9;
    for (let c = 0; c < NC; c++) {
      let u = 0;
      for (let e = start[c], n = start[c + 1]; e < n; e++) {
        const v = sc * r[e];
        if (v > 1) { const v2 = v * v, v4 = v2 * v2; u += v4 * v4 - 1; }
      }
      u = EPS * u + ring[c];
      const bias = ea * ga[c] + eb * gb[c];
      let ud = u - bias;
      if (ud > 0) ud = ud / (1 + ud / UC);
      U[c] = ud;
      if (ud < um) um = ud;
      const uc = (u > 0 ? u / (1 + u / UC) : u) - GLB * bias;
      Ug[c] = uc;
      if (uc < ug) ug = uc;
    }
    mp.umin = um; mp.umg = ug;
    const gu = mp.gu, gv = mp.gv;
    for (let y = 0; y < MH; y++) {
      const yu = ((y + MH - 1) % MH) * MW, yd = ((y + 1) % MH) * MW, y0 = y * MW;
      for (let x = 0; x < MW; x++) {
        const xl = (x + MW - 1) % MW, xr = (x + 1) % MW;
        gu[y0 + x] = 0.5 * (U[y0 + xr] - U[y0 + xl]);
        gv[y0 + x] = 0.5 * (U[yd + x] - U[yu + x]);
      }
    }
  }
}

// a walker at a random place, weighted by exp(-U), its trail reset
function seed(st, m, w) {
  const mp = st.maps[m], i = m * NW + w;
  let c = 0;
  for (let n = 0; n < 60; n++) {
    c = floor(Math.random() * NC);
    if (Math.random() < exp(-(mp.U[c] - mp.umin) / 1.0)) break;
  }
  const u = (c % MW) + Math.random(), v = floor(c / MW) + Math.random();
  st.wu[i] = st.su[i] = u; st.wv[i] = st.sv[i] = v; st.age[i] = 0;
  for (let k = 0; k < TL; k++) { st.hu[i * TL + k] = u; st.hv[i * TL + k] = v; }
}

function stepModel(st, doRefresh) {
  if (st.t >= st.evNext) {
    const r = Math.random(), want = r < 0.55 ? 1 : r < 0.85 ? 2 : 3;
    const order = [0, 1, 2].sort(() => Math.random() - 0.5);
    for (let q = 0; q < want; q++) { const m = order[q]; st.evT[m] = st.t + Math.random() * 1.5; st.evA[m] = EV0 + EV1 * Math.random(); }
    st.evNext = st.t + 70 + 130 * Math.random();
  }
  modelParams(st);
  if (doRefresh) refresh(st);
  st.frame++;
  const hi = (st.hi + 1) % TL;
  st.hi = hi;
  const h = STEP / SUB, T = st.T, nz = sqrt(2 * DD * T * h), mu = DD * h;
  const nzu = nz / DPHI, nzv = nz / DPSI, mu_u = mu / (DPHI * DPHI), mu_v = mu / (DPSI * DPSI);
  const rate = RESEED * STEP;
  for (let m = 0; m < NM; m++) {
    const mp = st.maps[m], gu = mp.gu, gv = mp.gv;
    for (let w = 0; w < NWM[m]; w++) {
      const i = m * NW + w;
      let u = st.wu[i], v = st.wv[i];
      for (let q = 0; q < SUB; q++) {
        const fx = u - 0.5, fy = v - 0.5, x0 = floor(fx), y0 = floor(fy), tx = fx - x0, ty = fy - y0;
        const xa = wrapN(x0, MW), xb = (xa + 1) % MW, ya = wrapN(y0, MH) * MW, yb = ((wrapN(y0, MH) + 1) % MH) * MW;
        const c00 = ya + xa, c10 = ya + xb, c01 = yb + xa, c11 = yb + xb;
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        const fu = gu[c00] * w00 + gu[c10] * w10 + gu[c01] * w01 + gu[c11] * w11;
        const fv = gv[c00] * w00 + gv[c10] * w10 + gv[c01] * w01 + gv[c11] * w11;
        u = wrapN(u + cl(-mu_u * fu + nzu * gauss(), -0.8, 0.8), MW);
        v = wrapN(v + cl(-mu_v * fv + nzv * gauss(), -0.8, 0.8), MH);
      }
      st.wu[i] = u; st.wv[i] = v;
      if (Math.random() < rate) { seed(st, m, w); }
      else {
        const su = st.su[i] + wrapD(u - st.su[i], MW) * SMO, sv = st.sv[i] + wrapD(v - st.sv[i], MH) * SMO;
        st.su[i] = wrapN(su, MW); st.sv[i] = wrapN(sv, MH);
        st.age[i] += STEP;
        st.hu[i * TL + hi] = st.su[i]; st.hv[i * TL + hi] = st.sv[i];
      }
    }
  }
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.4, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = clampKnobs((input && input.knobValues) || [0, 2, 0, 0.06]);
  if (!params.st) params.st = initState(kv);
  const st = params.st;
  const d = cl(dt || 0, 0, 0.1);
  const a = 1 - exp(-d / 0.3);
  st.k = kv;
  st.ks[0] = kv[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (kv[i] - st.ks[i]) * a;
  st.acc += d;
  let n = 0;
  while (st.acc >= STEP - 1e-6 && n < 6) {
    st.acc -= STEP; st.t += STEP; n++;
    stepModel(st, (st.frame & 1) === 0);
  }
  if (abs(st.ks[0] - st.hue) > 0.002) { buildPal(st.ks[0]); st.hue = st.ks[0]; }
}

// ---- drawing ---------------------------------------------------------------------------
// a 5 x 5 Gaussian stamp; the five weights for each 1/16 of a cell of offset are tabled once per width
const NF = 16;
function mkTab(sg) {
  const t = new Float64Array((NF + 1) * 5), k = -0.5 / (sg * sg);
  for (let f = 0; f <= NF; f++) for (let i = 0; i < 5; i++) { const d = i - 1.5 - f / NF; t[f * 5 + i] = exp(k * d * d); }
  return t;
}
const TAB_T = mkTab(0.8), TAB_H = mkTab(0.62);
function stamp(buf, my, x, y, a, tab) {
  const cx = floor(x), cy = floor(y), fx = ((x - cx) * NF + 0.5) | 0, fy = ((y - cy) * NF + 0.5) | 0;
  for (let j = 0; j < 5; j++) {
    const row = (my + wrapN(cy - 2 + j, MH)) * W, ay = tab[fy * 5 + j] * a;
    for (let i = 0; i < 5; i++) buf[row + wrapN(cx - 2 + i, MW)] += tab[fx * 5 + i] * ay;
  }
}

function put(display, x, y, r, g, b) {
  const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
  if (mx > CAP) { const s = CAP / mx; r *= s; g *= s; b *= s; }
  display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < -5) { buildPal(st.ks[0]); st.hue = st.ks[0]; }
  const tr = st.tr, hd = st.hd, ph = st.ph, t = st.t, T = st.T;
  tr.fill(0); hd.fill(0);

  // the walkers: a trail of soft strokes, oldest first, then the head
  for (let m = 0; m < NM; m++) {
    const my = MY[m];
    for (let w = 0; w < NWM[m]; w++) {
      const i = m * NW + w, base = i * TL;
      const born = cl(0.35 + st.age[i] / 0.9, 0, 1);
      let k0 = (st.hi + 1) % TL;
      let pu = st.hu[base + k0], pv = st.hv[base + k0];
      for (let k = 1; k < TL; k++) {
        const kk = (st.hi + 1 + k) % TL;
        const du = wrapD(st.hu[base + kk] - wrapN(pu, MW), MW), dv = wrapD(st.hv[base + kk] - wrapN(pv, MH), MH);
        const len = Math.hypot(du, dv);
        if (len > 0.05) {
          const nn = ceil(len / 0.5), q = k / (TL - 1);
          const a = 0.8 * born * pow(q, 1.5) * (len / nn) / (0.8 * 2.5066);
          for (let s = 1; s <= nn; s++) stamp(tr, my, pu + du * s / nn, pv + dv * s / nn, a, TAB_T);
        }
        pu += du; pv += dv;
      }
      stamp(hd, my, st.su[i], st.sv[i], born, TAB_H);
    }
  }

  // the glow: Boltzmann weight of each map under a light blur
  const kT = 0.55 + 1.15 * max(T, 0.25);
  for (let m = 0; m < NM; m++) {
    const mp = st.maps[m], U = mp.Ug, B = mp.Bs, tmp = mp.tmp, um = mp.umg;
    for (let c = 0; c < NC; c++) tmp[c] = exp(-GP * (U[c] - um) / kT);
    for (let y = 0; y < MH; y++) {
      const y0 = y * MW;
      for (let x = 0; x < MW; x++) {
        const l = tmp[y0 + (x + MW - 1) % MW], r = tmp[y0 + (x + 1) % MW];
        B[y0 + x] = (l + 4 * tmp[y0 + x] + r) / 6;
      }
    }
    for (let y = 0; y < MH; y++) {
      const yu = ((y + MH - 1) % MH) * MW, yd = ((y + 1) % MH) * MW, y0 = y * MW;
      for (let x = 0; x < MW; x++) tmp[y0 + x] = (B[yu + x] + 4 * B[y0 + x] + B[yd + x]) / 6;
    }
    B.set(tmp);
  }

  const P = pal, gr0 = P[12], gr1 = P[13], gr2 = P[14], wr = P[18], wg = P[19], wb = P[20];
  const sw = 2.2 + 1.3 * kT, md = st.mod;
  const c1 = cos(TAU * t / 71), s1 = sin(TAU * t / 71), c2 = cos(TAU * t / 113), s2 = sin(TAU * t / 113);
  for (let m = 0; m < NM; m++) {
    const mp = st.maps[m], U = mp.Ug, B = mp.Bs, cw = mp.cw, um = mp.umg, my = MY[m];
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const c = y * MW + x;
        const g = B[c];
        const gm = exp(-(U[c] - um) / sw);
        const gl = 0.8 + 0.42 * gm;
        const w0 = cw[c * 4], w1 = cw[c * 4 + 1], w2 = cw[c * 4 + 2], w3 = cw[c * 4 + 3];
        const bk = 0.82 + 0.24 * g;
        const mc = c * 4, mod = 1 + 0.045 * (md[mc] * c1 + md[mc + 1] * s1) + 0.04 * (md[mc + 2] * c2 + md[mc + 3] * s2);
        const gR = gr0 * gl, gG = gr1 * gl, gB = gr2 * gl;
        const bR = (w0 * P[0] + w1 * P[3] + w2 * P[6] + w3 * P[9]) * bk;
        const bG = (w0 * P[1] + w1 * P[4] + w2 * P[7] + w3 * P[10]) * bk;
        const bB = (w0 * P[2] + w1 * P[5] + w2 * P[8] + w3 * P[11]) * bk;
        let r = (gR + g * (bR - gR)) * mod, gg = (gG + g * (bG - gG)) * mod, b = (gB + g * (bB - gB)) * mod;
        const py = my + y, pi = py * W + x;
        const ta = (1 - exp(-1.3 * tr[pi])) * 0.45;
        if (ta > 0.002) { r += (wr * 0.75 + bR * 0.25 - r) * ta; gg += (wg * 0.75 + bG * 0.25 - gg) * ta; b += (wb * 0.75 + bB * 0.25 - b) * ta; }
        const ha = (1 - exp(-2 * hd[pi])) * 0.95;
        if (ha > 0.002) { r += (wr * 0.92 + bR * 0.08 - r) * ha; gg += (wg * 0.92 + bG * 0.08 - gg) * ha; b += (wb * 0.92 + bB * 0.08 - b) * ha; }
        put(display, x, py, r, gg, b);
      }
    }
  }
  // the dark rows between the maps
  const hr = P[15], hg = P[16], hb = P[17];
  for (let q = 0; q < 2; q++) {
    const y = MY[q] + MH;
    for (let x = 0; x < W; x++) {
      const mod = 1 + 0.12 * sin(TAU * (t / 61 + x / 40) + ph[8 + q]);
      put(display, x, y, hr * mod, hg * mod, hb * mod);
    }
  }
}
