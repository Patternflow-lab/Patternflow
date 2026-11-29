// ===== Patternflow pattern =====
// Title:   Jet Cones
// Family:  jets
// Idea:    One collider event is laid out in the calorimeter plane, pseudorapidity down the panel and azimuth across it with the left and right edges joined, and the generalised-kt jet algorithm is run on it with a few thousand ghost particles on a grid, so that every LED takes the colour of the jet whose ghost it joins: with the exponent at anti-kt the three to five hard jets are round cones of radius R glowing around their hot cores on a muted mosaic of soft jets, and turning it toward kt melts the cones into jagged amoebas drawn from the same particles.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sequential recombination jet clustering, the kt algorithm (Catani, Dokshitzer, Seymour and Webber, 1993; Ellis and Soper, 1993), Cambridge/Aachen (Dokshitzer, Leder, Moretti and Webber, 1997; Wobisch and Wengler, 1998), the anti-kt algorithm and the generalised distance d_ij = min(pt_i^2p, pt_j^2p) DeltaR_ij^2 / R^2 with the jet areas measured by clustering ghost particles (Cacciari, Salam and Soyez, 2008, "The anti-kt jet clustering algorithm"; Cacciari and Salam, 2008, "Pileup subtraction using jet areas"), all from memory; the 32 by 64 ghost grid, the cubic B-spline outline, the event generator and the colours are original, pattern round 288
// Round:   288
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Radius=1..4, Pileup=0..4, Exponent=0..2
//
// Knob 1: Hue. Turns every colour round the wheel about the grey axis. At 0 the soft mosaic is a muted teal and the hard jets of an event are drawn from rose, orange, amber, green, violet and magenta, no two alike; at 1 it is back.
// Knob 2: Radius. The jet radius R is 0.4 times this value, so 0.4 at 1, 0.8 where it opens at 2 and 1.6 at 4, in units where one LED is 0.098 in both eta and phi (a cone of R = 0.8 is 16 LEDs across). Wide-angle radiation that is a jet of its own at R = 0.5 is swallowed by its parent at R = 1.2, and at 1.6 neighbouring hard jets merge into one cone.
// Knob 3: Pileup. The number of extra proton-proton collisions on top of the one that made the hard jets, 0 at the opening and 4 at the end. Each collision adds about 44 soft particles over the whole plane, so the soft background is 36 particles at 0 and 212 at 4; the towers light up, the mosaic of soft jets fills with small tiles and now and then a minijet appears.
// Knob 4: Exponent. The p in the algorithm, equal to this value minus 1: -1 at 0 (anti-kt, where it opens at 0.06), 0 at 1 (Cambridge/Aachen), +1 at 2 (kt). With p = -1 the hardest particle collects everything within R of it first, so the hard jets are perfect discs and soft particles cannot bend them. With p = +1 the softest pairs merge first and the areas are irregular shapes that soft particles change.
//
// The model. Every particle has an (eta, phi) position and a transverse momentum pt. A jet is found by repeating one step: for every pair of particles compute d_ij = min(pt_i^2p, pt_j^2p) DeltaR_ij^2 / R^2, with DeltaR^2 the squared distance in the eta-phi plane (phi wrapping at 2 pi), and for every particle a beam distance d_iB = pt_i^2p. The smallest of all of them decides: if it is a d_ij the two particles are replaced by one carrying the sum of their pt at their pt-weighted position, and if it is a d_iB that particle is a finished jet and leaves the list. The exponent p picks the order. p = -1 (anti-kt) runs hard to soft, p = 0 (Cambridge/Aachen) runs by angle alone, p = +1 (kt) runs soft to hard.
// Ghosts. To see the area a jet claims, 2,048 ghost particles with pt = 1e-6 GeV are put on a 32 by 64 grid (2 by 2 LEDs a cell, each moved a little off its centre once and for all so that no two distances tie) and clustered together with the real particles, which they cannot change. The ghosts that end in a jet are that jet's catchment area. The algorithm here is the real one: a nearest-neighbour table over a bucket grid whose cells are R/2 wide, the global minimum found by a scan, and only the neighbours of the two merged particles refreshed after each step (a pair further apart than R can never be the smallest, so the search stops there). One run is about 2,100 merges. It is cut into slices of a fixed number of operations, so a frame costs a few milliseconds, and a run is started again when the particles, R or p have moved, about every third of a second.
// The event. Two hard partons leave back to back in phi (about pi apart, 45 to 130 GeV), one to three more are radiated from them 0.45 to 1.8 apart, a third to a half as hard, and each parton becomes 5 to 8 particles with exponentially distributed momentum fractions inside a cone of about 0.1. On top lie the soft particles, uniform over the plane with an exponential pt (mean 1 GeV) and a few percent of minijets of 6 to 30 GeV. A new event comes every 3.6 to 5.8 s, soft particles are born and die all the time with a life of about 9 s.
// Colour. A jet's hue and weight come from its hardest particle and its total pt: a jet of 7 GeV is a flat muted tile of the soft hue, a jet of 38 GeV or more is bright and saturated with a cone shading that brightens toward its centre; a jet whose hardest particle belongs to a hard parton takes that parton's own hue.
//
// Not in the model: the whole plane is 12.6 in eta, far wider than a detector (the soft particles and the ghosts cover it all so that every LED belongs to a jet); the soft hue and the hard hues, the cone shading, the hot cores (every particle above 5 GeV is a glow of 1 to 2 LEDs, the five to eight of a jet add up to a 4 to 5 LED core, white in the middle), the flash when an event arrives, the 4 by 4 LED calorimeter towers under it all (a dim hairline at the tower edges, a tower lit by the pt that falls in it), the wave that carries the new colours out from the cores of a new event at 90 LEDs a second, the slow chase of every LED toward its target colour, the cubic B-spline of the ghost labels that turns the 2 LED stair steps of the ghost grid into outlines with sub-LED corners, and the tone curve.

const W = 64, H = 128, CW = 32, CH = 64, NG = CW * CH;
const { floor, exp, log, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const U = TAU / 64;            // one LED in eta and in phi
const PMAX = 640;              // particle pool
const NJ = NG + PMAX;          // slots of one clustering run
const GPT = 1e-6;              // ghost pt
const ETA0 = -6.5, ER = 13;    // the eta range of the bucket grid
const OPS = 200000;            // operations of a slice, a frame's share
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

// cubic B-spline weights of the four cells round a point a quarter and three quarters of a cell off a cell centre
const WT25 = [0.0703125, 0.6119792, 0.3151042, 0.0026042];
const WT75 = [0.0026042, 0.3151042, 0.6119792, 0.0703125];
// the hues of the hard jets of one event are drawn from here, the soft jets sit at SOFT_H
const HARD_H = [0.97, 0.065, 0.14, 0.31, 0.76, 0.87];
const SOFT_H = 0.545;

function hsv(h, s, v, o) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i) {
    case 0: o[0] = v; o[1] = t; o[2] = p; break;
    case 1: o[0] = q; o[1] = v; o[2] = p; break;
    case 2: o[0] = p; o[1] = v; o[2] = t; break;
    case 3: o[0] = p; o[1] = q; o[2] = v; break;
    case 4: o[0] = t; o[1] = p; o[2] = v; break;
    default: o[0] = v; o[1] = p; o[2] = q;
  }
}
const _c = [0, 0, 0];
const gauss = () => sqrt(-2 * log(1 - Math.random() * 0.9999)) * cos(TAU * Math.random());

// ---- the clustering run, with its arrays kept in a closure
function makeCluster(gy, gp) {
  const y = new Float64Array(NJ), ph = new Float64Array(NJ), pt = new Float64Array(NJ), k = new Float64Array(NJ);
  const nnd = new Float64Array(NJ), key = new Float64Array(NJ), leadPt = new Float64Array(NJ);
  const nn = new Int32Array(NJ), par = new Int32Array(NJ), cellOf = new Int32Array(NJ), nxt = new Int32Array(NJ), prv = new Int32Array(NJ);
  const lead = new Int32Array(NJ), act = new Int32Array(NJ), apos = new Int32Array(NJ), stamp = new Int32Array(NJ);
  const head = new Int32Array(2400), lab = new Int32Array(NG);
  const jhue = new Float32Array(NJ), jtA = new Float32Array(NJ), jtB = new Float32Array(NJ);
  // per jet, by root slot
  const jr = new Float32Array(NJ), jg = new Float32Array(NJ), jb = new Float32Array(NJ), jsh = new Float32Array(NJ), jhw = new Float32Array(NJ);
  const cores = [];
  let n = 0, na = 0, ncp = 5, nre = 5, csp = 1, cse = 1, R = 1, R2 = 1, pw = 0, tick = 0, ops = 0, stage = 0, cur = 0, evId = 0;
  const labs = new Int32Array(16), ws = new Float32Array(16), _s = [0, 0, 0];
  // the colour of jet l at a point: a soft tile darkens toward its edge like a dome, a hard jet turns toward white at its centre
  const shade = (l, eta, phi) => {
    const dy = eta - y[l];
    let dq = abs(phi - ph[l]);
    if (dq > PI) dq = TAU - dq;
    const q = min(sqrt(dy * dy + dq * dq) / R, 1.3), sh = jsh[l];
    if (sh >= 0) { const f = 1 - sh * q; _s[0] = jr[l] * f; _s[1] = jg[l] * f; _s[2] = jb[l] * f; }
    else { const w = -sh * (1 - min(q, 1)) * (1 - min(q, 1)); _s[0] = jr[l] + (1 - jr[l]) * w; _s[1] = jg[l] + (1 - jg[l]) * w; _s[2] = jb[l] + (1 - jb[l]) * w; }
  };

  const cellIndex = (yy, pp) => {
    const e = cl(floor((yy - ETA0) / cse), 0, nre - 1);
    const q = floor(pp / csp) % ncp;
    return e * ncp + (q < 0 ? q + ncp : q);
  };
  const link = (i) => {
    const c = cellIndex(y[i], ph[i]);
    cellOf[i] = c; prv[i] = -1; nxt[i] = head[c];
    if (head[c] >= 0) prv[head[c]] = i;
    head[c] = i;
  };
  const unlink = (i) => {
    const a = prv[i], b = nxt[i];
    if (a >= 0) nxt[a] = b; else head[cellOf[i]] = b;
    if (b >= 0) prv[b] = a;
  };
  const dropAct = (i) => {
    const a = apos[i], last = act[--na];
    act[a] = last; apos[last] = a;
  };
  const findNN = (i) => {
    const c = cellOf[i], cp = c % ncp, ce = (c / ncp) | 0, yi = y[i], pi = ph[i];
    let best = 1e18, bj = -1;
    for (let de = -2; de <= 2; de++) {
      const e = ce + de;
      if (e < 0 || e >= nre) continue;
      for (let dp = -2; dp <= 2; dp++) {
        let q = cp + dp;
        if (q < 0) q += ncp; else if (q >= ncp) q -= ncp;
        for (let j = head[e * ncp + q]; j >= 0; j = nxt[j]) {
          if (j === i) continue;
          const dy = y[j] - yi;
          let dq = ph[j] - pi;
          if (dq < 0) dq = -dq;
          if (dq > PI) dq = TAU - dq;
          const d = dy * dy + dq * dq;
          if (d < best) { best = d; bj = j; }
          ops++;
        }
      }
    }
    nn[i] = bj; nnd[i] = best;
    const ki = k[i];
    if (bj < 0) key[i] = ki;
    else { const kk = (ki < k[bj] ? ki : k[bj]) * best / R2; key[i] = kk < ki ? kk : ki; }
  };
  // after a particle has changed or left, refresh what looked at it
  const refresh = (cc, i, j) => {
    const cp = cc % ncp, ce = (cc / ncp) | 0;
    for (let de = -2; de <= 2; de++) {
      const e = ce + de;
      if (e < 0 || e >= nre) continue;
      for (let dp = -2; dp <= 2; dp++) {
        let q = cp + dp;
        if (q < 0) q += ncp; else if (q >= ncp) q -= ncp;
        for (let m = head[e * ncp + q]; m >= 0; m = nxt[m]) {
          ops++;
          if (stamp[m] === tick) continue;
          stamp[m] = tick;
          const nm = nn[m];
          if (nm === i || nm === j) findNN(m);
          else if (i >= 0 && alive(i)) {
            const dy = y[i] - y[m];
            let dq = ph[i] - ph[m];
            if (dq < 0) dq = -dq;
            if (dq > PI) dq = TAU - dq;
            const d = dy * dy + dq * dq;
            if (d < nnd[m] && d <= R2) {
              nn[m] = i; nnd[m] = d;
              const km = k[m], kk = (km < k[i] ? km : k[i]) * d / R2;
              key[m] = kk < km ? kk : km;
            }
          }
        }
      }
    }
  };
  const alive = (i) => apos[i] >= 0;
  const find = (i) => {
    let r = i;
    while (par[r] !== r) r = par[r];
    while (par[i] !== r) { const x = par[i]; par[i] = r; i = x; }
    return r;
  };

  return {
    lab, jr, jg, jb, jsh, jhw, cores, jhue, jtA, jtB, y, ph, pt,
    get done() { return stage === 4; },
    get R() { return R; }, get p() { return pw; }, get evId() { return evId; },
    // load a snapshot: np real particles from the pool arrays, with R and p
    begin(S, Rv, pv, ev) {
      R = Rv; R2 = Rv * Rv; pw = pv; evId = ev;
      const cs = Rv / 2;
      ncp = max(5, floor(TAU / cs)); csp = TAU / ncp;
      nre = max(5, floor(ER / cs)); cse = ER / nre;
      head.fill(-1, 0, ncp * nre);
      const P = S.P;
      let m = NG;
      cores.length = 0;
      for (let i = 0; i < PMAX; i++) {
        if (P.al[i] !== 1 || P.pt[i] < 0.3) continue;
        y[m] = P.y[i]; ph[m] = P.p[i]; pt[m] = P.pt[i];
        jhue[m] = P.hue[i]; jtA[m] = P.tA[i]; jtB[m] = P.tB[i];
        lead[m] = m; leadPt[m] = P.pt[i];
        m++;
      }
      n = m;
      const G = S.G;
      for (let g = 0; g < 12; g++) if (G.al[g] && S.t - G.t0[g] < 1.6) cores.push(64 - G.y[g] / U, G.p[g] / U);
      for (let g = 0; g < NG; g++) { y[g] = gy[g]; ph[g] = gp[g]; pt[g] = GPT; lead[g] = -1; leadPt[g] = 0; }
      for (let i = 0; i < n; i++) { par[i] = i; k[i] = pow(pt[i], 2 * pv); stamp[i] = 0; apos[i] = i; act[i] = i; link(i); }
      jsh.fill(0);
      na = n; stage = 1; cur = 0; ops = 0; tick = 0;
    },
    // do about `budget` operations of the run
    step(budget) {
      ops = 0;
      if (stage === 1) {
        while (cur < n && ops < budget) findNN(cur++);
        if (cur >= n) stage = 2;
      }
      let merges = 0;
      while (stage === 2 && ops < budget && merges++ < 240) {
        if (na === 0) { stage = 3; cur = 0; break; }
        let bi = -1, bk = Infinity;
        for (let a = 0; a < na; a++) { const i = act[a], v = key[i]; if (v < bk) { bk = v; bi = i; } }
        ops += na >> 2;
        const i = bi, j = nn[i];
        tick++;
        stamp[i] = tick;
        if (j < 0 || k[i] <= (k[i] < k[j] ? k[i] : k[j]) * nnd[i] / R2) {
          // the beam distance wins: i is a finished jet
          const c = cellOf[i];
          unlink(i); dropAct(i); apos[i] = -1;
          refresh(c, i, -1);
        } else {
          // merge j into i
          const ci = cellOf[i], cj = cellOf[j];
          const pti = pt[i], ptj = pt[j], tot = pti + ptj;
          let pj = ph[j];
          const dd = pj - ph[i];
          if (dd > PI) pj -= TAU; else if (dd < -PI) pj += TAU;
          let pn = (pti * ph[i] + ptj * pj) / tot;
          if (pn < 0) pn += TAU; else if (pn >= TAU) pn -= TAU;
          y[i] = (pti * y[i] + ptj * y[j]) / tot; ph[i] = pn; pt[i] = tot;
          k[i] = pow(tot, 2 * pw);
          par[j] = i;
          if (leadPt[j] > leadPt[i]) { leadPt[i] = leadPt[j]; lead[i] = lead[j]; }
          unlink(j); dropAct(j); apos[j] = -1;
          unlink(i); link(i);
          findNN(i);
          const cn = cellOf[i];
          refresh(ci, i, j);
          if (cj !== ci) refresh(cj, i, j);
          if (cn !== ci && cn !== cj) refresh(cn, i, j);
        }
      }
      if (stage === 3) {
        // the outcome of every ghost, then the colour of every jet
        for (let g = 0; g < NG; g++) lab[g] = find(g);
        for (let g = 0; g < NG; g++) {
          const r = lab[g];
          if (jsh[r] > 90) continue;
          jsh[r] = 99;
          this.colour(r);
        }
        stage = 4;
        cur = 0;
      }
    },
    colour(r) {
      const tot = pt[r], ld = lead[r], hd = ld >= 0 ? sm(log(8), log(42), log(tot)) : 0;
      let h, tA = 0, tB = 0.5;
      if (ld >= 0) { tA = jtA[ld]; tB = jtB[ld]; }
      else {
        // a jet of ghosts alone: a fixed tint from where it sits
        const hh = (floor(ph[r] * 2.5) * 7 + floor((y[r] + 7) * 2.5) * 13) % 17;
        tA = hh / 8.5 - 1; tB = ((hh * 5) % 17) / 17;
      }
      const h0 = ld >= 0 ? jhue[ld] : -1, hg = h0 >= 0 ? sm(0.1, 0.5, hd) : 0, hard = hg > 0.02;
      h = hard ? h0 : SOFT_H + 0.07 * tA;
      const s = hard ? 0.86 + 0.06 * hg : mx(0.55, 0.7, hd), v = hard ? 0.7 + 0.2 * hg : mx(0.31 + 0.17 * tB, 0.62, hd);
      hsv(h, s, v * (1 - 0.2 * sm(0.8, 1.6, R)), _c);
      jhw[r] = hg;
      jr[r] = _c[0]; jg[r] = _c[1]; jb[r] = _c[2];
      jsh[r] = hard ? -0.55 : 0.16 + 0.1 * hd;
    },
    // LED rows y0..y1 of the labels, with edges that have sub-LED corners, into out
    label(out, outw, y0, y1) {
      for (let yy = y0; yy < y1; yy++) {
        const wy = yy & 1 ? WT25 : WT75, cy0 = yy & 1 ? (yy >> 1) - 1 : (yy >> 1) - 2;
        const eta = (63.5 - yy) * U;
        for (let xx = 0; xx < W; xx++) {
          const wx = xx & 1 ? WT25 : WT75, cx0 = xx & 1 ? (xx >> 1) - 1 : (xx >> 1) - 2;
          let nl = 0;
          for (let b = 0; b < 4; b++) {
            const row = cl(cy0 + b, 0, CH - 1) * CW, wb = wy[b];
            for (let a = 0; a < 4; a++) {
              const l = lab[row + ((cx0 + a) & (CW - 1))], w = wx[a] * wb;
              let s = 0;
              while (s < nl && labs[s] !== l) s++;
              if (s === nl) { labs[nl] = l; ws[nl++] = w; } else ws[s] += w;
            }
          }
          let A = 0, B = -1;
          for (let s = 1; s < nl; s++) { if (ws[s] > ws[A]) { B = A; A = s; } else if (B < 0 || ws[s] > ws[B]) B = s; }
          const phi = (xx + 0.5) * U, o = (yy * W + xx) * 3;
          let la = labs[A];
          shade(la, eta, phi);
          let r = _s[0], g = _s[1], bl = _s[2], hw = jhw[la];
          if (B >= 0) {
            const c = cl((ws[A] / (ws[A] + ws[B]) - 0.45) / 0.1, 0, 1);
            if (c < 1) {
              la = labs[B];
              shade(la, eta, phi);
              r = mx(_s[0], r, c); g = mx(_s[1], g, c); bl = mx(_s[2], bl, c); hw = mx(jhw[la], hw, c);
            }
          }
          out[o] = r; out[o + 1] = g; out[o + 2] = bl; outw[yy * W + xx] = hw;
        }
      }
    },
  };
}

// ---- the event and the soft particles
function newParticle(S) {
  const P = S.P;
  for (let n = 0; n < PMAX; n++) {
    const i = (S.pc = (S.pc + 1) % PMAX);
    if (P.al[i] === 0) return i;
  }
  return -1;
}

// one event: a dijet and one to three radiated partons, each a group that drifts, rises, lives 4 to 7.4 s and dies away
function newEvent(S, t0) {
  const P = S.P, G = S.G;
  S.evId++;
  const par = [];
  const e1 = -4.1 + 8.2 * Math.random();
  let e2 = e1;
  for (let n = 0; n < 12 && abs(e2 - e1) < 1.7; n++) e2 = -4.1 + 8.2 * Math.random();
  const ph1 = TAU * Math.random(), pt1 = exp(log(45) + Math.random() * log(130 / 45));
  par.push([e1, ph1, pt1], [e2, ph1 + PI + (Math.random() - 0.5) * 0.5, pt1 * (0.65 + 0.3 * Math.random())]);
  const extra = 1 + floor(Math.random() * 3);
  for (let n = 0; n < extra; n++) {
    const pa = par[floor(Math.random() * par.length)], dr = 0.45 + 1.35 * Math.random(), an = TAU * Math.random();
    par.push([cl(pa[0] + dr * sin(an), -4.3, 4.3), pa[1] + dr * cos(an), pa[2] * (0.34 + 0.2 * Math.random())]);
  }
  for (const [ey, ep, ept] of par) {
    let g = 0;
    while (g < 12 && G.al[g]) g++;
    if (g === 12) break;
    if (S.hseq.length === 0) {
      S.hseq = HARD_H.slice();
      for (let i = S.hseq.length - 1; i > 0; i--) { const j = floor(Math.random() * (i + 1)), x = S.hseq[i]; S.hseq[i] = S.hseq[j]; S.hseq[j] = x; }
    }
    G.al[g] = 1; G.y[g] = ey; G.p[g] = ep; G.vy[g] = 0.04 * gauss(); G.vp[g] = 0.04 * gauss(); G.t0[g] = t0; G.t1[g] = t0 + 4 + 3.4 * Math.random();
    G.hue[g] = S.hseq.pop();
    const nf = 5 + floor(Math.random() * 4), sg = 0.1 * pow(60 / ept, 0.25), z = [];
    let zs = 0;
    for (let f = 0; f < nf; f++) { const v = -log(1 - Math.random() * 0.9999) + 0.15; z.push(v); zs += v; }
    for (let f = 0; f < nf; f++) {
      const i = newParticle(S);
      if (i < 0) break;
      P.oy[i] = sg * gauss(); P.op[i] = sg * gauss(); P.pt0[i] = ept * z[f] / zs;
      P.grp[i] = g; P.hue[i] = G.hue[g]; P.al[i] = 1; P.born[i] = t0; P.fade[i] = 1; P.tA[i] = 0; P.tB[i] = 0.5;
      P.y[i] = ey + P.oy[i]; P.p[i] = ep + P.op[i]; P.pt[i] = 0;
    }
  }
  S.nextEv = S.t + 4.2 + 2 * Math.random();
}

function newSoft(S, born) {
  const i = newParticle(S);
  if (i < 0) return;
  const P = S.P, r = Math.random();
  P.y[i] = (Math.random() * 2 - 1) * 6.2; P.p[i] = TAU * Math.random();
  P.pt[i] = r < 0.025 ? min(6 + 5 * -log(1 - Math.random() * 0.99), 24) : 0.35 + 0.7 * -log(1 - Math.random() * 0.9999);
  P.grp[i] = -1; P.hue[i] = -1; P.al[i] = 1; P.born[i] = S.t; P.fade[i] = born ? 0 : 1;
  P.die[i] = S.t + 9 * (0.4 + 1.2 * Math.random());
  P.tA[i] = Math.random() * 2 - 1; P.tB[i] = Math.random();
}

export function setup(params) {
  const gy = new Float64Array(NG), gp = new Float64Array(NG);
  const gc = TAU / CW;
  for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) {
    const g = r * CW + c;
    gy[g] = (63 - 2 * r) * U + (Math.random() - 0.5) * 0.8 * gc;
    gp[g] = (((c + 0.5) * gc + (Math.random() - 0.5) * 0.8 * gc) % TAU + TAU) % TAU;
  }
  params.s = {
    t: 0, first: true, k: null, hue: 0, R: 0.8, pw: -0.94, pc: 0, dirty: true, nextEv: 0, evId: 0, hseq: [],
    P: {
      y: new Float64Array(PMAX), p: new Float64Array(PMAX), pt: new Float64Array(PMAX), grp: new Int16Array(PMAX),
      al: new Uint8Array(PMAX), hue: new Float32Array(PMAX), oy: new Float64Array(PMAX), op: new Float64Array(PMAX), pt0: new Float64Array(PMAX), born: new Float64Array(PMAX), die: new Float64Array(PMAX), fade: new Float32Array(PMAX),
      tA: new Float32Array(PMAX), tB: new Float32Array(PMAX),
    },
    G: { al: new Uint8Array(12), y: new Float64Array(12), p: new Float64Array(12), vy: new Float64Array(12), vp: new Float64Array(12), t0: new Float64Array(12), t1: new Float64Array(12), f: new Float32Array(12), hue: new Float32Array(12) },
    J: makeCluster(gy, gp), running: false, jobEnd: -9, shownEv: -1, jobLine: 0, nSoft: 0,
    tgt: new Float32Array(W * H * 3), disp: new Float32Array(W * H * 3), pend: new Float32Array(W * H * 3), go: new Float32Array(W * H),
    buf: new Float32Array(W * H * 3), te: new Float32Array(16 * 32), hw: new Float32Array(W * H), tgtW: new Float32Array(W * H), pendW: new Float32Array(W * H), mA: new Float64Array(7), mB: new Float64Array(7),
  };
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const R = 0.4 * cl(K[1], 1, 4), pw = cl(K[3], 0, 2) - 1;
  const a = jump ? 1 : 1 - exp(-d / 0.25);
  S.R += (R - S.R) * a;
  S.pw += (pw - S.pw) * a;
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

function stepParticles(S, d) {
  const P = S.P, t = S.t;
  if (t >= S.nextEv) newEvent(S, t);
  const G = S.G;
  for (let g = 0; g < 12; g++) {
    if (!G.al[g]) continue;
    const old = t - G.t1[g];
    G.f[g] = sm(0, 0.7, t - G.t0[g]) * (old > 0 ? 1 - sm(0, 1.5, old) : 1);
    if (old > 1.5) { G.al[g] = 0; continue; }
    G.y[g] += G.vy[g] * d; G.p[g] = ((G.p[g] + G.vp[g] * d) % TAU + TAU) % TAU;
    if (abs(G.y[g]) > 4.3) G.vy[g] = -abs(G.vy[g]) * (G.y[g] > 0 ? 1 : -1);
  }
  const target = 36 + 44 * cl(S.k[2], 0, 4);
  let nSoft = 0;
  for (let i = 0; i < PMAX; i++) {
    const al = P.al[i];
    if (al === 0) continue;
    if (P.grp[i] >= 0) {
      const g = P.grp[i];
      if (!G.al[g]) { P.al[i] = 0; continue; }
      P.y[i] = G.y[g] + P.oy[i]; P.p[i] = (((G.p[g] + P.op[i]) % TAU) + TAU) % TAU; P.pt[i] = P.pt0[i] * G.f[g];
      S.dirty = true;
    } else if (al === 1) {
      P.fade[i] += (1 - P.fade[i]) * (1 - exp(-d / 0.25));
      {
        nSoft++;
        if (t >= P.die[i]) { P.al[i] = 2; P.die[i] = t; S.dirty = true; }
      }
    } else {
      P.fade[i] *= exp(-d / 0.18);
      if (P.fade[i] < 0.02) P.al[i] = 0;
    }
  }
  // births: the turnover of a soft particle's life, and a rush when the target rises
  const rate = target / 9 + max(0, target - nSoft) / 0.4;
  let nb = rate * d;
  while (nb > 0) { if (Math.random() < nb) { newSoft(S, true); S.dirty = true; } nb -= 1; }
  if (nSoft > target) {
    // too many: retire the oldest soft particles faster
    const over = (nSoft - target) * d / 0.4;
    let q = over;
    for (let i = 0; i < PMAX && q > 0; i++) if (P.al[i] === 1 && P.grp[i] < 0 && Math.random() < 0.15) { P.al[i] = 2; P.die[i] = t; S.dirty = true; q -= 1; }
  }
}

function jobStep(S, budget, force) {
  const J = S.J;
  if (!S.running) {
    const moved = abs(S.R - J.R) > 0.01 || abs(S.pw - J.p) > 0.02;
    if (!force && !(S.dirty || moved) || (!force && S.t - S.jobEnd < (moved ? 0.04 : 0.15))) return;
    S.dirty = false;
    J.begin(S, S.R, S.pw, S.evId);
    S.running = true;
    S.jobLine = 0;
  }
  J.step(budget);
  if (J.done) {
    // the label rows go in slices too
    const rows = force ? H : 32;
    if (S.jobLine < H) {
      const y1 = min(H, S.jobLine + rows);
      J.label(S.pend, S.pendW, S.jobLine, y1);
      S.jobLine = y1;
      if (S.jobLine < H) return;
    }
    // swap in: LEDs whose colour changed start to chase the new one, in a wave from the cores of a new event
    const wave = !force;
    const cr = J.cores, nc = cr.length / 2, t = S.t, pend = S.pend, tgt = S.tgt, go = S.go;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const df = abs(pend[o] - tgt[o]) + abs(pend[o + 1] - tgt[o + 1]) + abs(pend[o + 2] - tgt[o + 2]) + abs(S.pendW[y * W + x] - S.tgtW[y * W + x]);
      if (df > 0.04 || force) {
        let dl = 0;
        if (wave && nc) {
          let m = 1e9;
          for (let q = 0; q < nc; q++) {
            const dy = y + 0.5 - cr[2 * q], dx0 = abs(x + 0.5 - cr[2 * q + 1]), dx = dx0 > 32 ? 64 - dx0 : dx0, dd = dy * dy + dx * dx;
            if (dd < m) m = dd;
          }
          dl = sqrt(m) / 40;
        }
        go[y * W + x] = t + dl;
        tgt[o] = pend[o]; tgt[o + 1] = pend[o + 1]; tgt[o + 2] = pend[o + 2]; S.tgtW[y * W + x] = S.pendW[y * W + x];
      }
    }
    S.running = false;
    S.jobEnd = S.t;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  if (S.first) {
    S.first = false;
    applyKnobs(S, true, 0);
    const target = 36 + 44 * cl(S.k[2], 0, 4);
    for (let n = 0; n < target; n++) { newSoft(S, false); }
    for (let i = 0; i < PMAX; i++) if (S.P.al[i] === 1) S.P.die[i] = 9 * (0.1 + 1.1 * Math.random());
    newEvent(S, -2.6);
    S.nextEv = 1.8;
    S.t = 0;
    stepParticles(S, 0);
    for (let i = 0; i < PMAX; i++) if (S.P.al[i] === 1) S.P.fade[i] = 1;
    jobStep(S, 1e12, true);
    S.disp.set(S.tgt);
    S.hw.set(S.tgtW);
    return;
  }
  applyKnobs(S, false, d);
  S.t += d;
  stepParticles(S, d);
  jobStep(S, OPS, false);
  // every LED chases its target colour
  const a = 1 - exp(-d / 0.07), disp = S.disp, tgt = S.tgt, go = S.go, t = S.t;
  for (let p = 0; p < W * H; p++) {
    if (t < go[p]) continue;
    const o = p * 3;
    disp[o] += (tgt[o] - disp[o]) * a; disp[o + 1] += (tgt[o + 1] - disp[o + 1]) * a; disp[o + 2] += (tgt[o + 2] - disp[o + 2]) * a;
    S.hw[p] += (S.tgtW[p] - S.hw[p]) * a;
  }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const buf = S.buf, disp = S.disp, te = S.te, P = S.P, hw = S.hw, t = S.t;
  // the calorimeter towers: the pt that falls in each, 4 by 4 LEDs
  te.fill(0);
  for (let i = 0; i < PMAX; i++) {
    if (P.al[i] === 0) continue;
    const tx = floor(P.p[i] / U / 4) & 15, ty = cl(floor((64 - P.y[i] / U) / 4), 0, 31);
    te[ty * 16 + tx] += P.pt[i] * P.fade[i];
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x, o = q * 3, e = te[(y >> 2) * 16 + (x >> 2)];
    const r = disp[o], g = disp[o + 1], b = disp[o + 2];
    let f = 1, add = 0;
    if ((x & 3) === 3 || (y & 3) === 3) f = 0.9;
    else if (e > 0) { const tl = min(1, log(1 + e) / 4); f = 1 + 0.2 * tl; add = 0.05 * tl; }
    buf[o] = r * f + add; buf[o + 1] = g * f + add; buf[o + 2] = b * f + add;
  }
  // the hot cores of the hard particles, drawn twice across the phi seam
  for (let i = 0; i < PMAX; i++) {
    if (P.al[i] === 0) continue;
    const pt = P.pt[i];
    if (pt < 3) continue;
    const hard = P.grp[i] >= 0, sx = P.p[i] / U, sy = 64 - P.y[i] / U, rad = 0.9 + 0.55 * log(max(pt, 5) / 5);
    const amp = min(0.9, 0.22 + 0.32 * log(max(pt, 4) / 4)) * sm(3, 6, pt) * P.fade[i] * (hard ? sm(0.5, 0.95, S.hw[cl(floor(sy), 0, H - 1) * W + (floor(sx) & 63)]) * (1 + 0.9 * exp(-max(0, t - P.born[i] - 0.4) / 0.5)) : 1);
    hsv(hard ? P.hue[i] : SOFT_H, 0.45, 1, _c);
    const x0 = floor(sx - 4), x1 = floor(sx + 5), y0 = max(0, floor(sy - 4)), y1 = min(H - 1, floor(sy + 4));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - sx, dy = yy + 0.5 - sy, g = exp(-(dx * dx + dy * dy) / (2 * rad * rad)) * amp;
      if (g < 0.01) continue;
      const o = (yy * W + (xx & 63)) * 3, wh = g * g;
      buf[o] += _c[0] * g + wh * 0.5; buf[o + 1] += _c[1] * g + wh * 0.5; buf[o + 2] += _c[2] * g + wh * 0.5;
    }
  }
  // tone map, then hue about the grey axis: the jets turn all the way round with the knob, the soft mosaic only swings between teal and blue
  const rot = (ang, o) => {
    const c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
    o[0] = c + kk; o[1] = kk - hh; o[2] = kk + hh; o[3] = kk + hh; o[4] = kk - hh; o[5] = kk - hh; o[6] = kk + hh;
  };
  const A = S.mA, B = S.mB;
  rot(S.hue * TAU, A);
  rot(0.09 * sin(S.hue * TAU) * TAU, B);
  const tm = (v) => (v < 0.7 ? v : 0.7 + 0.3 * (1 - exp(-(v - 0.7) / 0.3)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x, o = q * 3;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    const mm = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mm > 0.7) { const f = tm(mm) / mm; r *= f; g *= f; b *= f; }
    const w = hw[q];
    const m0 = mx(B[0], A[0], w), m1 = mx(B[1], A[1], w), m2 = mx(B[2], A[2], w), m3 = mx(B[3], A[3], w), m4 = mx(B[4], A[4], w), m5 = mx(B[5], A[5], w), m6 = mx(B[6], A[6], w);
    let R2 = m0 * r + m1 * g + m2 * b, G2 = m3 * r + m0 * g + m4 * b, B2 = m5 * r + m6 * g + m0 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
