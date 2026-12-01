// ===== Patternflow pattern =====
// Title:   Cooper Wake
// Family:  cooperpair
// Idea:    Electrons run through a hanging lattice of heavy ions, each one pulling the ions near its path toward it, and because the ions are slow the dent they leave is a bunched, brighter wake that lingers for about a second after the electron has gone, so a second electron entering behind is drawn into that wake and the two travel on as a pair at a fixed gap although they repel, until a warm lattice smears the wakes and the pairs come apart.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Cooper pairing of two electrons through lattice vibrations (Leon Cooper, 1956), the retarded phonon-mediated attraction of Frohlich (1950) inside the BCS theory of superconductivity (Bardeen, Cooper and Schrieffer, 1957); pattern round 306
// Round:   308
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, IonMass=0.8..4, Temperature=0.08..1.6, Speed=0.03..0.12
//
// Knob 1: Hue. Turns the whole palette round the wheel together: indigo ground, teal-blue ions and gold electrons at 0.
// Knob 2: Ion mass. 0.8 to 4, opening at 2. How heavy the ions are. Heavy ions answer slowly, so the wake lingers longer and sits farther behind the electron that made it, and the pair stretches its gap; light ions snap back at once and the wake is short and tight.
// Knob 3: Temperature. 0.08 to 1.6 in units of the critical value, opening at the bottom. How hard the lattice and the electrons are shaken. Cold, the ions sit still between wakes and every pair holds its gap; near 1 the ions jitter as much as a wake is deep, followers slip out of the wake and about half the pairs break.
// Knob 4: Speed. 0.03 to 0.12, opening at 0.06. How fast the electrons run, 340 LEDs a second for each unit. A pair stands at about the speed times the time the ions take to answer, so fast pairs stretch their gap and leave long faint wakes, slow ones sit close in a deep one.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the lattice ----------------------------------------------------------
const NC = 10, NR = 20, NI = NC * NR;       // 10 columns by 20 rows of ions
const SP = 6.4;                             // lattice spacing in LEDs: 64 / 10 and 128 / 20
const K0 = 13;                              // spring to the rest site
const K1 = 3.2;                             // spring to each of four neighbours
const GAM = 2.1;                            // velocity damping, 1 / s: a wake rings once and is gone in about a second
const THW = 0.4;                            // how much of the heat an electron feels; the rest of it only shows
const FOREIGN = 0.1;                        // how much of a stranger's wake an electron feels
const NS = 40;                              // displacement fields: slot 0 is the heat, the others are one electron's wake each
// ---- the electrons --------------------------------------------------------
const SPD = 340;                            // LEDs a second for each unit of the speed knob
const NG = 10;                              // groups: six that send a pair, four that send a lone electron
const NPAIR = 6;
const NE = NG * 2;
const SIG = 3.7;                            // reach of an electron's pull on the ions
const SIGE = 5.6;                           // reach of the ions' pull on an electron, wide enough to feel a wake as a band and not as single ions
const GION = 60;                           // pull of an electron on an ion
const BACT = 450;                           // pull of the dented ions on an electron
const REP = 400, LAM = 3.5;                 // electron-electron repulsion: a = REP exp(-d / LAM)
const KAP = 10;                             // how fast an electron's speed settles on its own drive
const MARGIN = 14;                          // an electron is gone once it is this far outside the panel

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0.08, 0.06], ks: [0, 2, 0.08, 0.06],
    // ions: rest site, and the displacement from it as the sum of the fields below
    rx: f64(NI), ry: f64(NI), ux: f64(NI), uy: f64(NI),
    // the fields: displacement, velocity and acceleration of every ion, once for the heat and once for each electron's wake
    fux: f64(NS * NI), fuy: f64(NS * NI), fvx: f64(NS * NI), fvy: f64(NS * NI),
    fax: f64(NS * NI), fay: f64(NS * NI), oax: f64(NS * NI), oay: f64(NS * NI),
    ws: new Int16Array(NS), ww: f64(NS), sact: new Uint8Array(NS), sown: new Int8Array(NS).fill(-1), slotOf: new Int8Array(NE).fill(-1),
    // electrons
    on: new Uint8Array(NE), ex: f64(NE), ey: f64(NE), evx: f64(NE), evy: f64(NE), eax: f64(NE), eay: f64(NE),
    th: f64(NE), tw: f64(NE), vm: f64(NE), age: f64(NE), grp: new Int8Array(NE),
    // groups: time until the next one is let in, whether the follower is still to come, and where it comes in
    gt: f64(NG), gwait: new Uint8Array(NG), gfx: f64(NG), gfy: f64(NG), gth: f64(NG), gvm: f64(NG), gdelay: f64(NG),
    gl: new Int8Array(NG).fill(-1), gf: new Int8Array(NG).fill(-1),
  };
  for (let j = 0; j < NR; j++)
    for (let i = 0; i < NC; i++) { st.rx[j * NC + i] = (i + 0.5) * SP; st.ry[j * NC + i] = (j + 0.5) * SP; }
  for (let g = 0; g < NG; g++) { st.gt[g] = rnd(st) * 5; st.gwait[g] = 0; }
  for (let e = 0; e < NE; e++) st.grp[e] = e >> 1;
  params.st = st;
}

// ---- letting electrons in ---------------------------------------------------
// A group is a line through a random point of the panel at a random angle, started outside the panel. The leader
// goes first, the follower is let in at the same place a little later, a few LEDs to one side.
function launch(st, g) {
  // most lines run the long way, up or down the panel, a few cross it at any angle
  const th = rnd(st) < 0.72 ? (rnd(st) < 0.5 ? PI / 2 : -PI / 2) + 0.62 * (rnd(st) + rnd(st) - 1) : rnd(st) * TAU;
  const dx = cos(th), dy = sin(th);
  const px = -2 + rnd(st) * (W + 4), py = 14 + rnd(st) * (H - 28);
  let s = 0;
  while (s < 400) {
    const x = px - dx * s, y = py - dy * s;
    if (x < -6 || x > W + 6 || y < -6 || y > H + 6) break;
    s += 1;
  }
  const sx = px - dx * s, sy = py - dy * s;
  const vm = 0.7 + 0.65 * rnd(st);
  const e = 2 * g;
  st.on[e] = 1; st.ex[e] = sx; st.ey[e] = sy; st.th[e] = th; st.tw[e] = 0.1 * gs(st); st.vm[e] = vm; st.age[e] = 0;
  const v0 = vm * SPD * st.ks[3];
  st.evx[e] = dx * v0; st.evy[e] = dy * v0;
  st.gl[g] = e;
  st.gf[g] = -1;
  if (g < NPAIR) {
    const side = rnd(st) < 0.5 ? -1 : 1, off = side * (1.2 + 2.6 * rnd(st));
    st.gwait[g] = 1;
    st.gfx[g] = sx - dy * off; st.gfy[g] = sy + dx * off;
    st.gth[g] = th + 0.04 * gs(st); st.gvm[g] = vm;
    st.gdelay[g] = (9 + v0 * (0.3 + 0.2 * rnd(st))) / max(v0, 1);
  } else st.gwait[g] = 0;
}

function letFollowerIn(st, g) {
  const e = 2 * g + 1, th = st.gth[g], vm = st.gvm[g], v0 = vm * SPD * st.ks[3];
  st.on[e] = 1; st.ex[e] = st.gfx[g]; st.ey[e] = st.gfy[g]; st.th[e] = th; st.tw[e] = 0.1 * gs(st); st.vm[e] = vm; st.age[e] = 0;
  st.evx[e] = cos(th) * v0; st.evy[e] = sin(th) * v0;
  st.gf[g] = e;
  st.gwait[g] = 0;
}

// ---- forces ---------------------------------------------------------------
const INV2S = 1 / (2 * SIG * SIG);
const INV2E = 1 / (2 * SIGE * SIGE);
const RC2 = (3 * SIGE) * (3 * SIGE);
const RCI2 = (3.1 * SIG) * (3.1 * SIG);

// a wake is a field of its own, so an electron feels the dents the others left and never its own, and wakes add where they cross
function claimSlots(st) {
  for (let e = 0; e < NE; e++) {
    if (!st.on[e] || st.slotOf[e] >= 0) continue;
    for (let s = 1; s < NS; s++)
      if (!st.sact[s]) { st.sact[s] = 1; st.sown[s] = e; st.slotOf[e] = s; break; }
  }
}

// the acceleration of every field and every electron at the positions they have now
function forces(st, m) {
  const { fux, fuy, fvx, fvy, fax, fay, rx, ry, ux, uy, sact, sown, ex, ey, on, eax, eay, evx, evy } = st;
  const im = 1 / m, gion = GION * sqrt(m / 2);
  for (let s = 0; s < NS; s++) {
    if (!sact[s]) continue;
    const o = s * NI;
    for (let j = 0; j < NR; j++)
      for (let i = 0; i < NC; i++) {
        const q = j * NC + i, k = o + q;
        let fx = -K0 * fux[k], fy = -K0 * fuy[k];
        if (i > 0) { fx -= K1 * (fux[k] - fux[k - 1]); fy -= K1 * (fuy[k] - fuy[k - 1]); }
        if (i < NC - 1) { fx -= K1 * (fux[k] - fux[k + 1]); fy -= K1 * (fuy[k] - fuy[k + 1]); }
        if (j > 0) { fx -= K1 * (fux[k] - fux[k - NC]); fy -= K1 * (fuy[k] - fuy[k - NC]); }
        if (j < NR - 1) { fx -= K1 * (fux[k] - fux[k + NC]); fy -= K1 * (fuy[k] - fuy[k + NC]); }
        fax[k] = fx * im - GAM * fvx[k];
        fay[k] = fy * im - GAM * fvy[k];
      }
  }
  for (let e = 0; e < NE; e++) {
    if (!on[e]) continue;
    const gx = ex[e], gy = ey[e], s = st.slotOf[e], o = s * NI;
    // an electron feels the wakes of the ones ahead of it, and of the ones that have left, not those of the ones behind it
    let nw = 0;
    const sp = sqrt(evx[e] * evx[e] + evy[e] * evy[e]) + 1e-6;
    for (let t = 0; t < NS; t++) {
      if (!sact[t] || t === s) continue;
      let wt = 1;
      const q = sown[t];
      if (q >= 0 && on[q] && q !== e) {
        const bx = ex[q] - gx, by = ey[q] - gy;
        const along = (bx * evx[q] + by * evy[q]) / (sqrt(evx[q] * evx[q] + evy[q] * evy[q]) + 1e-6);
        wt = sstep(-1, 5, along);
      }
      // the wake of the electron it travels with counts in full, the wake of a stranger only a little
      if ((q >> 1) !== (e >> 1)) wt *= FOREIGN;
      if (t === 0) wt = THW;
      if (wt > 0.01) { st.ws[nw] = t; st.ww[nw] = wt; nw++; }
    }
    let sx = 0, sy = 0;
    const c0 = max(0, floor(gx / SP) - 3), c1 = min(NC - 1, floor(gx / SP) + 3);
    const r0 = max(0, floor(gy / SP) - 3), r1 = min(NR - 1, floor(gy / SP) + 3);
    for (let j = r0; j <= r1; j++)
      for (let i = c0; i <= c1; i++) {
        const q = j * NC + i;
        const px = rx[q] + ux[q], py = ry[q] + uy[q];
        const dx = gx - px, dy = gy - py;
        const q2 = dx * dx + dy * dy;
        if (q2 > RC2) continue;
        // the electron pulls the ion toward itself, into its own field
        if (s >= 0 && q2 < RCI2) {
          const f = exp(-q2 * INV2S) / SIG;
          fax[o + q] += gion * f * dx * im; fay[o + q] += gion * f * dy * im;
        }
        // and is pulled by the ion where the fields it feels have put it
        let qx = rx[q], qy = ry[q];
        for (let a = 0; a < nw; a++) { const k = st.ws[a] * NI + q; qx += st.ww[a] * fux[k]; qy += st.ww[a] * fuy[k]; }
        const ddx = gx - qx, ddy = gy - qy, d2 = ddx * ddx + ddy * ddy;
        const g = exp(-d2 * INV2E) / SIGE;
        // only the change from the ion at rest counts: a crystal in its place has no pull, a dent has
        const rdx = gx - rx[q], rdy = gy - ry[q];
        const g0 = exp(-(rdx * rdx + rdy * rdy) * INV2E) / SIGE;
        sx -= g * ddx - g0 * rdx; sy -= g * ddy - g0 * rdy;
      }
    // the drive: the speed settles on the one this electron wants, in the direction it is turning toward
    const v0 = st.vm[e] * SPD * st.ks[3];
    eax[e] = BACT * sx + KAP * (cos(st.th[e]) * v0 - evx[e]);
    eay[e] = BACT * sy + KAP * (sin(st.th[e]) * v0 - evy[e]);
  }
  // the electrons repel each other
  for (let e = 0; e < NE; e++) {
    if (!on[e]) continue;
    for (let f = e + 1; f < NE; f++) {
      if (!on[f]) continue;
      const dx = ex[e] - ex[f], dy = ey[e] - ey[f];
      const q = dx * dx + dy * dy;
      if (q > 900) continue;
      const d = sqrt(q + 1.5);
      const a = REP * exp(-d / LAM) / d;
      eax[e] += a * dx; eay[e] += a * dy;
      eax[f] -= a * dx; eay[f] -= a * dy;
    }
  }
}

// one step of velocity Verlet for the fields and the electrons together
function step(st, h) {
  const m = st.ks[1], T = st.ks[2];
  const { fux, fuy, fvx, fvy, fax, fay, oax, oay, sact, ux, uy, ex, ey, on, evx, evy, eax, eay } = st;
  claimSlots(st);
  for (let s = 0; s < NS; s++) {
    if (!sact[s]) continue;
    const o = s * NI;
    for (let q = 0; q < NI; q++) {
      const k = o + q;
      fux[k] += fvx[k] * h + 0.5 * fax[k] * h * h;
      fuy[k] += fvy[k] * h + 0.5 * fay[k] * h * h;
      oax[k] = fax[k]; oay[k] = fay[k];
    }
  }
  for (let e = 0; e < NE; e++) {
    if (!on[e]) continue;
    ex[e] += evx[e] * h + 0.5 * eax[e] * h * h;
    ey[e] += evy[e] * h + 0.5 * eay[e] * h * h;
    st.oex[e] = eax[e]; st.oey[e] = eay[e];
  }
  // the displacement of an ion is the sum of the fields
  for (let q = 0; q < NI; q++) {
    let sx = 0, sy = 0;
    for (let s = 0; s < NS; s++) if (sact[s]) { sx += fux[s * NI + q]; sy += fuy[s * NI + q]; }
    ux[q] = sx; uy[q] = sy;
  }
  forces(st, m);
  // thermal shaking: a Langevin kick to the heat field that settles on a rms displacement, and one to the electrons
  const U = 0.28 + 0.8 * T;
  const kt = U * U * (K0 + 2 * K1);
  const sv = sqrt(2 * GAM * kt / m * h);
  for (let s = 0; s < NS; s++) {
    if (!sact[s]) continue;
    const o = s * NI;
    for (let q = 0; q < NI; q++) {
      const k = o + q;
      fvx[k] += 0.5 * (oax[k] + fax[k]) * h;
      fvy[k] += 0.5 * (oay[k] + fay[k]) * h;
      if (s === 0) { fvx[k] += sv * gs(st); fvy[k] += sv * gs(st); }
    }
  }
  const ke = 14 * T * T * sqrt(h);
  for (let e = 0; e < NE; e++) {
    if (!on[e]) continue;
    evx[e] += 0.5 * (st.oex[e] + eax[e]) * h + ke * gs(st);
    evy[e] += 0.5 * (st.oey[e] + eay[e]) * h + ke * gs(st);
    st.tw[e] += (-st.tw[e] * h / 3) + (0.02 + 0.3 * T * T) * sqrt(h) * gs(st);
    st.th[e] += st.tw[e] * h;
    st.age[e] += h;
    const sp2 = evx[e] * evx[e] + evy[e] * evy[e];
    if (sp2 > 160 * 160) { const sc = 160 / sqrt(sp2); evx[e] *= sc; evy[e] *= sc; }
    if (ex[e] < -MARGIN || ex[e] > W + MARGIN || ey[e] < -MARGIN || ey[e] > H + MARGIN) { st.on[e] = 0; }
  }
}

// a wake whose electron has left is let go once it has died away
function freeSlots(st) {
  for (let s = 1; s < NS; s++) {
    if (!st.sact[s]) continue;
    const e = st.sown[s];
    if (st.on[e]) continue;
    let mx = 0;
    const o = s * NI;
    for (let q = 0; q < NI; q++) mx = max(mx, abs(st.fux[o + q]) + abs(st.fuy[o + q]) + 3 * (abs(st.fvx[o + q]) + abs(st.fvy[o + q])));
    if (mx < 0.03) {
      for (let q = 0; q < NI; q++) { const k = o + q; st.fux[k] = st.fuy[k] = st.fvx[k] = st.fvy[k] = st.fax[k] = st.fay[k] = 0; }
      st.sact[s] = 0; st.sown[s] = -1;
      if (st.slotOf[e] === s) st.slotOf[e] = -1;
    }
  }
}

function world(st, dt) {
  const h0 = 1 / 90;
  const n = max(1, ceil(dt / h0 - 1e-6)), h = dt / n;
  for (let s = 0; s < n; s++) {
    step(st, h);
    st.t += h;
    for (let g = 0; g < NG; g++) {
      if (st.gwait[g]) {
        st.gdelay[g] -= h;
        if (st.gdelay[g] <= 0) letFollowerIn(st, g);
      }
      const l = st.gl[g], f = st.gf[g];
      const alive = (l >= 0 && st.on[l]) || (f >= 0 && st.on[f]) || st.gwait[g];
      if (!alive) {
        st.gt[g] -= h;
        if (st.gt[g] <= 0) { launch(st, g); st.gt[g] = 0.2 + 1.6 * rnd(st); }
      }
    }
  }
  st.fr = (st.fr | 0) + 1;
  if (st.fr % 15 === 0) freeSlots(st);
}

// ---- update -----------------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0.08, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.8, 4), cl(kv[2], 0.08, 1.6), cl(kv[3], 0.03, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.oex = new Float64Array(NE); st.oey = new Float64Array(NE);
    st.sact[0] = 1;
    // the lattice is shaken to its temperature and the electrons have been through it for a while before the first frame
    for (let f = 0; f < 900; f++) world(st, 1 / 60);
  }
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a;
  world(st, d);
}

// ---- draw -------------------------------------------------------------------
const R = new Float32Array(W * H), G = new Float32Array(W * H), B = new Float32Array(W * H);
const bnd = new Float64Array(NG);
const IR = 0.75, IO = 2.15;       // an ion is full out to IR LEDs and gone at IO

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const hue = st.ks[0];
  // ground, ions at rest, ions in a wake, electron
  const gnd = [], ionLo = [], ionHi = [], gold = [], hot = [];
  hsv(0.69 + hue, 0.9, 0.105); gnd.push(cr, cg, cb);
  hsv(0.56 + hue, 0.9, 0.55); ionLo.push(cr, cg, cb);
  hsv(0.5 + hue, 0.62, 1.0); ionHi.push(cr, cg, cb);
  hsv(0.115 + hue, 0.92, 1.0); gold.push(cr, cg, cb);
  hsv(0.12 + hue, 0.5, 1.0); hot.push(cr, cg, cb);
  for (let i = 0; i < W * H; i++) { R[i] = gnd[0]; G[i] = gnd[1]; B[i] = gnd[2]; }

  for (let k = 0; k < NI; k++) {
    let uxk = st.ux[k], uyk = st.uy[k];
    const u0 = sqrt(uxk * uxk + uyk * uyk), u = u0 > 1.8 ? 1.8 + 0.35 * (u0 - 1.8) : u0;
    if (u0 > 1.8) { const sc = u / u0; uxk *= sc; uyk *= sc; }
    // the brightness follows the dent the electrons made, and the heat adds a little to it
    const wx = st.ux[k] - st.fux[k], wy = st.uy[k] - st.fuy[k], tx = st.fux[k], ty = st.fuy[k];
    const wk = sqrt(wx * wx + wy * wy), th = sqrt(tx * tx + ty * ty);
    const b = sstep(0.12, 1.3, (wk > 1.8 ? 1.8 + 0.35 * (wk - 1.8) : wk) + 0.18 * th);
    const x = st.rx[k] + uxk, y = st.ry[k] + uyk;
    const br = 0.5 + 0.55 * b;
    const cR = ionLo[0] + (ionHi[0] - ionLo[0]) * b, cG = ionLo[1] + (ionHi[1] - ionLo[1]) * b, cB = ionLo[2] + (ionHi[2] - ionLo[2]) * b;
    const ro = IO + 0.45 * b, rr = IR + 0.25 * b;
    const ha = 0.16 * b * b;
    const rad = ha > 0.01 ? 4.2 : ro;
    const x0 = max(0, floor(x - rad)), x1 = min(W - 1, ceil(x + rad));
    const y0 = max(0, floor(y - rad)), y1 = min(H - 1, ceil(y + rad));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, r = sqrt(dx * dx + dy * dy);
        let v = 0;
        if (r < ro) v = r < rr ? 1 : 0.5 + 0.5 * cos(PI * (r - rr) / (ro - rr));
        v *= br;
        if (ha > 0.01) v += ha * exp(-r * r / 6);
        if (v <= 0) continue;
        const o = yy * W + xx;
        R[o] += v * cR; G[o] += v * cG; B[o] += v * cB;
      }
    }
  }

  // an electron that holds a partner at a short gap glows wider and warmer than a lone one
  for (let g = 0; g < NG; g++) bnd[g] = 0;
  for (let g = 0; g < NPAIR; g++) {
    const l = st.gl[g], f = st.gf[g];
    if (l < 0 || f < 0 || !st.on[l] || !st.on[f]) continue;
    const d = sqrt((st.ex[l] - st.ex[f]) ** 2 + (st.ey[l] - st.ey[f]) ** 2);
    bnd[g] = 1 - sstep(17, 30, d);
  }

  for (let e = 0; e < NE; e++) {
    if (!st.on[e]) continue;
    const x = st.ex[e], y = st.ey[e];
    if (x < -8 || x > W + 8 || y < -8 || y > H + 8) continue;
    const rad = 8;
    const x0 = max(0, floor(x - rad)), x1 = min(W - 1, ceil(x + rad));
    const y0 = max(0, floor(y - rad)), y1 = min(H - 1, ceil(y + rad));
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, r2 = dx * dx + dy * dy, r = sqrt(r2);
        const core = r < 1.0 ? 1 : r < 2.3 ? 0.5 + 0.5 * cos(PI * (r - 1.0) / 1.3) : 0;
        const bg = bnd[e >> 1], glow = (0.42 + 0.25 * bg) * exp(-r2 / (6.5 + 2.5 * bg));
        // the ions are dimmed round an electron, so the gold stands out of a bunched wake
        const m = 0.85 * (1 - sstep(1.4, 4.0, r)), o = yy * W + xx;
        R[o] = gnd[0] + (R[o] - gnd[0]) * (1 - m) + core * 1.1 * hot[0] + glow * gold[0];
        G[o] = gnd[1] + (G[o] - gnd[1]) * (1 - m) + core * 1.1 * hot[1] + glow * gold[1];
        B[o] = gnd[2] + (B[o] - gnd[2]) * (1 - m) + core * 1.1 * hot[2] + glow * gold[2];
      }
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      display.setPixel(x, y, tone(R[o]), tone(G[o]), tone(B[o]));
    }
}

// a soft shoulder, so a bright ion or a gold core saturates into its own colour
function tone(v) {
  if (v <= 0.72) return Math.round(255 * v);
  return Math.round(255 * (0.72 + 0.28 * (1 - exp(-(v - 0.72) / 0.28))));
}
