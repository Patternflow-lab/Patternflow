// ===== Patternflow pattern =====
// Title:   Causal Cone
// Family:  causality
// Idea:    Seven processes pass messages down a scrolling spacetime diagram while their vector clocks decide, event by event, which events could have influenced a probe (gold, above it), which it could influence (cool, below it) and which are concurrent with it (dim slate), so message latency sets how wide the two cones open and a network partition splits the lower one until the heal floods it.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the happens-before relation and logical clocks (Leslie Lamport, 1978), vector clocks (Colin Fidge and Friedemann Mattern, 1988), all from memory, pattern round 303
// Round:   305
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Latency=0..4, Traffic=1..5, Split=-1..1
//
// Knob 1: Hue. Adds to the hue of every colour, so 1 is one full turn. At the opening value 0 the causal past is gold, the future azure and the concurrent events slate blue. At 0.25 the past is mint and the future orchid, at 0.5 blue and orange. The slate stays blue, violet or cyan.
// Knob 2: Latency. 0 to 4, opening at 2. The mean message delay in rows of the diagram is 4.5 * (40 / 4.5)^(k / 4), and each message draws 0.7 to 1.3 times that: 4.5 rows at 0, 13 at the opening value, 40 at 4 (a busy process holds one a little longer; 14 rows measured at the opening value). At 0 a message is a nearly flat line and the cones open wide. At 4 it is a long slant and the probe's rail is a thin gold and cool thread in a field of slate.
// Knob 3: Traffic. 1 to 5, opening at 1. How often a process acts: its mean wait between its own events is 11.5 rows at 1 and 7.5 at 5, and the share that send a message is 60 percent at 1 and 78 at 5. With receives counted each rail carries about 17 events down the panel at 1 and 25 at 5, so the cones go from a few threads to a woven net.
// Knob 4: Split. -1 to 1, opening at about 0.06. The share of the time the network is cut: none at -1, 25 percent at the opening value, 90 percent at 1, in cuts that last 40 to 90 rows at the opening value and 55 to 125 at 1. A cut drops every message that crosses it, drawn as a short stub that fades before it arrives with a pale seam between the two rails it runs through. Above 0.1 a second cut can open, above 0.6 a third, and the panel breaks into islands.
//
// Exact: the clocks. Each of the seven processes keeps a vector of seven counters. An event adds one to the process's own counter, a send attaches a copy of the whole vector, and a receive takes the element-wise maximum of the local vector and the message and then adds one to its own counter. Event a is before event b when the vector of a is at most that of b in every place and the two events differ, and a and b are concurrent when neither vector is at most the other. Every colour is that test against the probe's vector, run on every event each frame; no cone is drawn as geometry. A message runs from the colour of its send end to that of its receive end, and a rail takes the colour of the last event on it. The simulation runs 150 rows ahead of the probe, 78 of them past the lower edge of the panel, so the cool half is real events and never a guess. Everything more than 30 rows under the probe is replayed every frame from a saved state, so a knob moves the future the moment it turns. Dressing: the random gaps, targets (mostly a neighbour) and delays, hashed from a seed so a replay repeats; on a heal every process sends one message across the old cut (a real system would resend); a message is dropped when it is sent, not while it is in flight; two events on one rail are at least 3.8 rows apart and a receive waits at most 10 rows for a busy process; the probe is the event nearest the middle row on its rail and moves to another rail every 7 to 18 seconds; the scroll speed (6.4 rows a second, wandering up to 21 percent); the slow wander of the wait and the delay; the shading, the glow and the palette.

const W = 64, H = 128, NP = W * H, NR = 7, CAP = 2048, MASK = CAP - 1, PTN = 32, PC = 192, SC = 48;
const { floor, ceil, min, max, abs, exp, log, pow, sqrt, sin, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hs = (a, b, c) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x165667b1, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const expo = (u) => -log(1 - 0.999 * u);
function hsv(h, s, v, o) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const m = i % 6;
  o[0] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}

// A colour at hue h; greens and magentas are eased toward mint and orchid, as full saturation there is neon on the LEDs.
function pal(h, sat, val, o) {
  h -= floor(h);
  const gm = sm(0.18, 0.26, h) * (1 - sm(0.44, 0.52, h)), mg = sm(0.74, 0.8, h) * (1 - sm(0.9, 0.97, h));
  hsv(h, sat * (1 - 0.3 * gm - 0.22 * mg), val * (1 - 0.08 * gm), o);
}

const YP = 56; // the row of the probe
const COMMIT = 30; // rows under the probe that are kept; everything below is replayed each frame
const AHEAD = 78; // rows the simulation runs past the lower edge
const MINGAP = 3.8; // fewest rows between two events of one process
const V0 = 6.4; // rows a second
const RX = [5, 14, 23, 32, 41, 50, 59];

function makeSim() {
  return {
    nextLocal: new Float64Array(NR), lastT: new Float64Array(NR), lc: new Int32Array(NR), vc: new Int32Array(NR * NR),
    nP: 0, pSend: new Int32Array(PC), pDst: new Uint8Array(PC), pT: new Float64Array(PC),
    nS: 0, sT: new Float64Array(SC), sSrc: new Uint8Array(SC), sDst: new Uint8Array(SC),
    nextId: 0, partCount: 0, lastPartEnd: 0,
  };
}
function copySim(a, b) {
  a.nextLocal.set(b.nextLocal); a.lastT.set(b.lastT); a.lc.set(b.lc); a.vc.set(b.vc);
  a.nP = b.nP; a.pSend.set(b.pSend); a.pDst.set(b.pDst); a.pT.set(b.pT);
  a.nS = b.nS; a.sT.set(b.sT); a.sSrc.set(b.sSrc); a.sDst.set(b.sDst);
  a.nextId = b.nextId; a.partCount = b.partCount; a.lastPartEnd = b.lastPartEnd;
}

export function setup(params) {
  const seed = floor(random() * 1e9);
  const sim = makeSim(), snap = makeSim();
  params.s = {
    t: 0, TS: 0, k: [0, 2, 0, 0.06], seed, init: false,
    sim, snap, lowId: 0, hi: 0,
    eRail: new Uint8Array(CAP), eKind: new Uint8Array(CAP), eT: new Float64Array(CAP), eMT: new Float64Array(CAP),
    eMDst: new Uint8Array(CAP), eMSt: new Uint8Array(CAP), eRecv: new Int32Array(CAP), eVC: new Int32Array(CAP * NR),
    pw: new Float32Array(CAP), fw: new Float32Array(CAP), born: new Uint8Array(CAP), tgP: new Uint8Array(CAP), tgF: new Uint8Array(CAP),
    pt0: new Float64Array(PTN), pt1: new Float64Array(PTN), pg: new Uint8Array(PTN * NR),
    P: { lat: 13, gap: 12, psend: 0.5, partOn: false, partGap: 1e9, partDur: 60, kk: 0.5 },
    probe: -1, probeRail: 3, dwell: 9, mx: 32, mt: 0, mInit: false,
    railN: new Int32Array(NR), railEv: new Int32Array(NR * 192), rowP: new Float32Array(H), rowF: new Float32Array(H),
    R: new Float32Array(NP), G: new Float32Array(NP), B: new Float32Array(NP),
    col: { P: [0, 0, 0], F: [0, 0, 0], C: [0, 0, 0], G: [0, 0, 0] },
    ca: [0, 0, 0], cb: [0, 0, 0], cc: [0, 0, 0],
  };
}

// ---- the simulation ----
function wGap(t) {
  return 1 + 0.09 * sin(t / 68 + 1.1) + 0.05 * sin(t / 23.7 + 2.3);
}
function wLat(t) {
  return 1 + 0.12 * sin(t / 121 + 0.4) + 0.06 * sin(t / 41.3 + 1.9);
}

function addEvent(S, sim, r, t, kind) {
  const id = sim.nextId++, s = id & MASK;
  S.eRail[s] = r;
  S.eKind[s] = kind;
  S.eT[s] = t;
  S.eMT[s] = t;
  S.eMDst[s] = 255;
  S.eMSt[s] = 0;
  S.eRecv[s] = -1;
  if (id >= S.hi) {
    S.born[s] = 0;
    S.hi = id + 1;
  }
  const vc = sim.vc, o = s * NR, q = r * NR;
  for (let k = 0; k < NR; k++) S.eVC[o + k] = vc[q + k];
  sim.lastT[r] = t;
  return id;
}

function blocked(S, sim, src, dst, t) {
  for (let j = sim.partCount - 1; j >= 0 && j >= sim.partCount - 6; j--) {
    const q = j & (PTN - 1);
    if (S.pt0[q] <= t && t < S.pt1[q]) return S.pg[q * NR + src] !== S.pg[q * NR + dst];
  }
  return false;
}

// Partitions: one to three cuts between neighbouring processes, then a heal, when every process sends one message across.
function genParts(S, sim, P, tEnd) {
  const seed = S.seed;
  while (P.partOn) {
    const j = sim.partCount;
    const t0 = sim.lastPartEnd + P.partGap * (0.2 + 0.8 * expo(hs(seed + 31, j, 1)));
    if (t0 > tEnd) break;
    const t1 = t0 + P.partDur * (0.6 + 0.8 * hs(seed + 37, j, 2));
    const q = j & (PTN - 1), kk = P.kk;
    let nc = 1;
    if (hs(seed + 41, j, 3) < sm(0.55, 1, kk)) nc++;
    if (hs(seed + 43, j, 4) < sm(0.8, 1, kk)) nc++;
    const cut = [0, 0, 0, 0, 0, 0];
    let placed = 0;
    for (let tr = 0; tr < 12 && placed < nc; tr++) {
      const c = floor(hs(seed + 47, j * 16 + tr, 5) * (NR - 1));
      if (!cut[c]) {
        cut[c] = 1;
        placed++;
      }
    }
    let g = 0;
    for (let i = 0; i < NR; i++) {
      if (i > 0) g += cut[i - 1];
      S.pg[q * NR + i] = g;
    }
    S.pt0[q] = t0;
    S.pt1[q] = t1;
    for (let r = 0; r < NR && sim.nS < SC; r++) {
      let n = 0;
      for (let i = 0; i < NR; i++) if (S.pg[q * NR + i] !== S.pg[q * NR + r]) n++;
      if (n === 0) continue;
      let pick = floor(hs(seed + 53, j * 16 + r, 6) * n);
      let dst = 0;
      for (let i = 0; i < NR; i++)
        if (S.pg[q * NR + i] !== S.pg[q * NR + r]) {
          if (pick === 0) {
            dst = i;
            break;
          }
          pick--;
        }
      sim.sT[sim.nS] = t1 + 7 * hs(seed + 59, j * 16 + r, 7);
      sim.sSrc[sim.nS] = r;
      sim.sDst[sim.nS] = dst;
      sim.nS++;
    }
    sim.partCount = j + 1;
    sim.lastPartEnd = t1;
  }
}

// A message is sent: a delay is drawn, and it is dropped or joins the messages in flight.
function sendFrom(S, sim, P, id, r, dst, t, c, salt) {
  const s = id & MASK;
  const lat = P.lat * wLat(t) * (0.7 + 0.6 * hs(S.seed + 11, r * 64 + salt, c));
  S.eMDst[s] = dst;
  S.eMT[s] = t + lat;
  if (blocked(S, sim, r, dst, t)) {
    S.eMSt[s] = 2;
  } else if (sim.nP < PC) {
    sim.pSend[sim.nP] = id;
    sim.pDst[sim.nP] = dst;
    sim.pT[sim.nP] = t + lat;
    sim.nP++;
  } else {
    S.eMSt[s] = 2;
  }
}

function runTo(S, sim, P, tEnd) {
  const seed = S.seed;
  genParts(S, sim, P, tEnd);
  for (;;) {
    let best = 1e18, kind = -1, bi = -1;
    // a receive waits for the process to be free, at most 10 rows, and wins a tie with the process's own next event
    for (let p = 0; p < sim.nP; p++) {
      const r = sim.pDst[p], t = max(sim.pT[p], min(sim.lastT[r] + MINGAP, sim.pT[p] + 10));
      if (t < best) { best = t; kind = 1; bi = p; }
    }
    for (let r = 0; r < NR; r++) {
      const t = max(sim.nextLocal[r], sim.lastT[r] + MINGAP);
      if (t < best) { best = t; kind = 0; bi = r; }
    }
    for (let q = 0; q < sim.nS; q++) {
      const r = sim.sSrc[q], t = max(sim.sT[q], sim.lastT[r] + MINGAP);
      if (t < best) { best = t; kind = 2; bi = q; }
    }
    if (best > tEnd) break;
    const t = best, vc = sim.vc;
    if (kind === 0) {
      const r = bi, c = sim.lc[r]++;
      vc[r * NR + r]++;
      const isSend = hs(seed + 3, r, c) < P.psend;
      const id = addEvent(S, sim, r, t, isSend ? 1 : 0);
      if (isSend) {
        // most messages go to a neighbour, some skip a few rails
        const d = 1 + floor(log(1 - 0.999 * hs(seed + 5, r, c)) / log(0.55));
        const dir = hs(seed + 7, r, c) < 0.5 ? -1 : 1;
        let dst = r + dir * d;
        if (dst < 0 || dst >= NR) dst = r - dir * d;
        dst = cl(dst, 0, NR - 1);
        if (dst === r) dst = r === 0 ? 1 : r - 1;
        sendFrom(S, sim, P, id, r, dst, t, c, 0);
      }
      sim.nextLocal[r] = t + 3 + max(0.5, P.gap * wGap(t) - 3) * expo(hs(seed + 13, r, c));
    } else if (kind === 1) {
      const p = bi, sId = sim.pSend[p], r = sim.pDst[p], so = (sId & MASK) * NR;
      for (let k = 0; k < NR; k++) if (S.eVC[so + k] > vc[r * NR + k]) vc[r * NR + k] = S.eVC[so + k];
      vc[r * NR + r]++;
      const id = addEvent(S, sim, r, t, 2);
      S.eRecv[sId & MASK] = id;
      S.eMSt[sId & MASK] = 1;
      S.eMT[sId & MASK] = t;
      sim.nP--;
      sim.pSend[p] = sim.pSend[sim.nP];
      sim.pDst[p] = sim.pDst[sim.nP];
      sim.pT[p] = sim.pT[sim.nP];
    } else {
      const q = bi, r = sim.sSrc[q], dst = sim.sDst[q], c = 1000000 + sim.lc[r]++;
      vc[r * NR + r]++;
      const id = addEvent(S, sim, r, t, 1);
      sendFrom(S, sim, P, id, r, dst, t, c, 1);
      sim.nS--;
      sim.sT[q] = sim.sT[sim.nS];
      sim.sSrc[q] = sim.sSrc[sim.nS];
      sim.sDst[q] = sim.sDst[sim.nS];
    }
  }
}

// Event a is before b when VC(a) <= VC(b) in every place and the events differ; a pair with neither dominating is concurrent.
function leq(vc, a, b) {
  for (let k = 0; k < NR; k++) if (vc[a + k] > vc[b + k]) return false;
  return true;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.t += d;
  const t = S.t;
  const v = V0 * (1 + 0.14 * sin((TAU * t) / 43.7 + 0.6) + 0.07 * sin((TAU * t) / 17.3 + 2.0));

  // the knobs as the simulation's numbers
  const P = S.P;
  const k2 = cl(kn[1], 0, 4), k3 = cl(kn[2], 1, 5), k4 = cl(kn[3], -1, 1);
  const q = (k3 - 1) / 4, kk = (k4 + 1) / 2, f = 0.9 * kk * kk;
  P.lat = 4.5 * pow(40 / 4.5, k2 / 4);
  P.gap = 11.5 * pow(7.5 / 11.5, q);
  P.psend = 0.6 + 0.18 * q;
  P.kk = kk;
  P.partOn = f > 0.004;
  P.partDur = 40 + 50 * kk;
  P.partGap = (P.partDur * (1 - f)) / max(f, 0.004);

  const sim = S.sim, snap = S.snap;
  if (!S.init) {
    S.init = true;
    S.TS = 0;
    const t0 = S.TS - YP - 90;
    for (let r = 0; r < NR; r++) {
      snap.lastT[r] = t0 - 50;
      snap.nextLocal[r] = t0 + 14 * expo(hs(S.seed + 17, r, 99));
    }
    snap.lastPartEnd = t0;
  } else {
    S.TS += v * d;
  }
  const TS = S.TS;

  // replay from the saved state to 30 rows under the probe (kept), then on past the lower edge (replayed next frame)
  copySim(sim, snap);
  runTo(S, sim, P, TS + COMMIT);
  copySim(snap, sim);
  const committed = snap.nextId;
  runTo(S, sim, P, TS + (H - YP) + AHEAD);
  const nextId = sim.nextId;

  const tMin = TS - YP - 80;
  while (S.lowId < committed && S.eT[S.lowId & MASK] < tMin) S.lowId++;
  const lowId = S.lowId;

  // the probe: the event nearest the probe row on the chosen rail
  S.dwell -= d;
  if (S.dwell <= 0) {
    // middle rails are favoured, and rails with an event within 9 rows of the probe row
    let tot = 0;
    const w = [], near = [0, 0, 0, 0, 0, 0, 0];
    for (let id = committed - 1; id >= lowId && S.eT[id & MASK] >= TS - 9; id--) if (S.eT[id & MASK] <= TS + 9) near[S.eRail[id & MASK]] = 1;
    for (let i = 0; i < NR; i++) {
      w[i] = i === S.probeRail ? 0 : (1 + (3 - abs(i - 3)) * 0.35) * (near[i] ? 1 : 0.12);
      tot += w[i];
    }
    let pick = random() * tot, nr = 0;
    for (let i = 0; i < NR; i++) {
      pick -= w[i];
      if (pick <= 0) {
        nr = i;
        break;
      }
    }
    S.probeRail = nr;
    S.dwell = 7 + 11 * random();
  }
  let pid = -1, bd = 1e9;
  for (let id = committed - 1; id >= lowId; id--) {
    const s = id & MASK;
    if (S.eT[s] < TS - 70 && pid >= 0) break;
    if (S.eRail[s] === S.probeRail) {
      const dd = abs(S.eT[s] - TS);
      if (dd < bd) { bd = dd; pid = id; }
    }
  }
  if (pid < 0) pid = committed - 1;
  S.probe = pid;
  const ps = pid & MASK;
  if (!S.mInit) {
    S.mInit = true;
    S.mx = RX[S.eRail[ps]];
    S.mt = S.eT[ps];
  }
  const km = 1 - exp(-d / 0.2);
  S.mx += (RX[S.eRail[ps]] - S.mx) * km;
  S.mt += (S.eT[ps] - S.mt) * km;

  // every event against the probe's vector
  const vc = S.eVC, po = ps * NR, ke = 1 - exp(-d / 0.2);
  for (let id = lowId; id < nextId; id++) {
    const s = id & MASK, o = s * NR;
    let tp = 0, tf = 0;
    if (id !== pid) {
      if (leq(vc, o, po)) tp = 1;
      else if (leq(vc, po, o)) tf = 1;
    }
    if (!S.born[s]) {
      S.born[s] = 1;
      S.pw[s] = tp;
      S.fw[s] = tf;
    } else {
      S.pw[s] += (tp - S.pw[s]) * ke;
      S.fw[s] += (tf - S.fw[s]) * ke;
    }
  }

  // the events of each rail, in time order
  S.railN.fill(0);
  for (let id = lowId; id < nextId; id++) {
    const s = id & MASK, r = S.eRail[s];
    if (S.railN[r] < 192) S.railEv[r * 192 + S.railN[r]++] = id;
  }
}

// ---- drawing ----
function put(S, i, r, g, b) {
  const R = S.R, G = S.G, B = S.B;
  R[i] += r - R[i] * r;
  G[i] += g - G[i] * g;
  B[i] += b - B[i] * b;
}

function blob(S, cx, cy, rad, c, br, glow, lit) {
  const ext = rad + 4.5, x0 = max(0, floor(cx - ext)), x1 = min(W - 1, ceil(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, ceil(cy + ext));
  const gs = rad + 1.5;
  for (let py = y0; py <= y1; py++)
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx, dy = py + 0.5 - cy, dd = sqrt(dx * dx + dy * dy);
      const core = cl(rad + 0.5 - dd, 0, 1), gl = glow * exp(-(dd * dd) / (gs * gs));
      const a = min(1, core + gl * (1 - core)) * br;
      if (a < 0.004) continue;
      const wh = 0.4 * core * lit;
      put(S, py * W + px, (c[0] + (1 - c[0]) * wh) * a, (c[1] + (1 - c[1]) * wh) * a, (c[2] + (1 - c[2]) * wh) * a);
    }
}

function seg(S, x0, y0, x1, y1, ca, cb, br, hw, gA, gS, fade) {
  const ex = x1 - x0, ey = y1 - y0, L2 = ex * ex + ey * ey;
  if (L2 < 1e-6) return;
  const pad = hw + 1 + gS * 2.2;
  const ya = max(0, floor(min(y0, y1) - pad)), yb = min(H - 1, ceil(max(y0, y1) + pad));
  if (yb < ya) return;
  const xa = max(0, floor(min(x0, x1) - pad)), xb = min(W - 1, ceil(max(x0, x1) + pad));
  const g2 = gS * gS;
  for (let py = ya; py <= yb; py++)
    for (let px = xa; px <= xb; px++) {
      const qx = px + 0.5 - x0, qy = py + 0.5 - y0;
      const t = cl((qx * ex + qy * ey) / L2, 0, 1), dx = qx - t * ex, dy = qy - t * ey, dd2 = dx * dx + dy * dy;
      if (dd2 > (pad + 1) * (pad + 1)) continue;
      const dd = sqrt(dd2), core = cl(hw + 0.5 - dd, 0, 1), gl = gA * exp(-dd2 / g2);
      let a = min(1, core + gl * (1 - core)) * br;
      if (fade) a *= 1 - 0.92 * t;
      if (a < 0.004) continue;
      const u = sm(0.3, 0.7, t);
      put(S, py * W + px, (ca[0] + (cb[0] - ca[0]) * u) * a, (ca[1] + (cb[1] - ca[1]) * u) * a, (ca[2] + (cb[2] - ca[2]) * u) * a);
    }
}

// the colour for weights wp (past), wf (future) and the rest concurrent, and its brightness
function mixCol(S, wp, wf, out) {
  const c = S.col, wc = max(0, 1 - wp - wf);
  out[0] = c.P[0] * wp + c.F[0] * wf + c.C[0] * wc;
  out[1] = c.P[1] * wp + c.F[1] * wf + c.C[1] * wc;
  out[2] = c.P[2] * wp + c.F[2] * wf + c.C[2] * wc;
  // a half-way mix of gold and slate would be grey, so its chroma is lifted
  const u = wp + wf, L = 0.3 * out[0] + 0.55 * out[1] + 0.15 * out[2], lift = 1 + 2.4 * u * (1 - u);
  out[0] = max(0, L + (out[0] - L) * lift);
  out[1] = max(0, L + (out[1] - L) * lift);
  out[2] = max(0, L + (out[2] - L) * lift);
  return wp + wf + 0.62 * wc;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.init) return;
  const TS = S.TS, hue = cl(S.k[0], 0, 1), sim = S.sim, nextId = sim.nextId, lowId = S.lowId;
  const c = S.col;
  pal(0.115 + hue, 0.8, 1.0, c.P);
  pal(0.545 + hue, 0.78, 1.0, c.F);
  // slate stays blue, violet or cyan, or a turn of the knob would make it khaki
  hsv(0.64 - 0.1 * sin(TAU * hue), 0.4, 0.66, c.C);
  hsv(0.66 + hue, 0.75, 0.04, c.G);
  const R = S.R, G = S.G, B = S.B;
  for (let i = 0; i < NP; i++) {
    R[i] = c.G[0];
    G[i] = c.G[1];
    B[i] = c.G[2];
  }
  const yy = (tt) => YP + tt - TS;
  const rowP = S.rowP, rowF = S.rowF, pw = S.pw, fw = S.fw, eT = S.eT;
  const ca = S.ca, cb = S.cb, cc = S.cc, pSlot = S.probe & MASK;
  // the probe has no relation to itself: it counts as future for the rail below it and a message it sends, as past for a message that ends at it
  const wpOf = (e, end) => (e === pSlot ? (end ? 1 : 0) : pw[e]);
  const wfOf = (e, end) => (e === pSlot ? (end ? 0 : 1) : fw[e]);

  // the rails, shaded by the state of the last event on each
  for (let r = 0; r < NR; r++) {
    const n = S.railN[r], base = r * 192;
    let j = 0;
    for (let y = 0; y < H; y++) {
      const yc = y + 0.5;
      while (j < n && yy(eT[S.railEv[base + j] & MASK]) + 1.5 < yc) j++;
      // the weights of the last event, blended into the next one over 3 rows around it
      let wp = 0, wf = 0;
      if (n > 0) {
        const e1 = S.railEv[base + min(j, n - 1)] & MASK, e0 = S.railEv[base + max(j - 1, 0)] & MASK;
        if (j >= n) { wp = wpOf(e0, 0); wf = wfOf(e0, 0); }
        else if (j === 0) { wp = wpOf(e1, 0); wf = wfOf(e1, 0); }
        else {
          const u = sm(0, 1, (yc - (yy(eT[e1]) - 1.5)) / 3);
          wp = wpOf(e0, 0) + (wpOf(e1, 0) - wpOf(e0, 0)) * u;
          wf = wfOf(e0, 0) + (wfOf(e1, 0) - wfOf(e0, 0)) * u;
        }
      }
      rowP[y] = wp;
      rowF[y] = wf;
    }
    const x = RX[r];
    for (let y = 0; y < H; y++) {
      const br = mixCol(S, rowP[y], rowF[y], ca);
      const lit = rowP[y] + rowF[y];
      const hz = 0.07 + 0.2 * lit, core = 0.36 + 0.32 * lit;
      for (let px = max(0, floor(x - 9)); px <= min(W - 1, ceil(x + 9)); px++) {
        const dx = abs(px + 0.5 - x);
        const a = min(1, cl(1.5 - dx, 0, 1) * core + hz * exp(-(dx * dx) / 14) * (1 - 0.5 * cl(1.5 - dx, 0, 1)));
        put(S, y * W + px, ca[0] * a, ca[1] * a, ca[2] * a);
      }
    }
  }

  // the seams of the cuts
  for (let j = sim.partCount - 1; j >= 0 && j >= sim.partCount - 6; j--) {
    const q = j & (PTN - 1), y0 = yy(S.pt0[q]), y1 = yy(S.pt1[q]);
    if (y1 < -8 || y0 > H + 8) continue;
    for (let i = 1; i < NR; i++) {
      if (S.pg[q * NR + i] === S.pg[q * NR + i - 1]) continue;
      const x = ceil((RX[i - 1] + RX[i]) * 0.5); // on a pixel edge, so the seam is 2 LED wide
      for (let y = max(0, floor(y0)); y <= min(H - 1, ceil(y1)); y++) {
        const fd = min(sm(0, 6, y + 0.5 - y0), sm(0, 6, y1 - y - 0.5));
        for (let px = floor(x - 4); px <= ceil(x + 4); px++) {
          const dx = abs(px + 0.5 - x), a = fd * (cl(1.6 - dx, 0, 1) * 0.46 + 0.1 * exp(-(dx * dx) / 5));
          put(S, y * W + px, (c.C[0] * 0.7 + 0.3) * a, (c.C[1] * 0.7 + 0.3) * a, (c.C[2] * 0.7 + 0.3) * a);
        }
      }
    }
  }

  // messages: the dim ones first
  for (let pass = 0; pass < 2; pass++) {
    for (let id = lowId; id < nextId; id++) {
      const s = id & MASK;
      if (S.eKind[s] !== 1) continue;
      const st = S.eMSt[s];
      const r = S.eRail[s], dst = S.eMDst[s];
      const x0 = RX[r], y0 = yy(eT[s]);
      const wp0 = wpOf(s, 0), wf0 = wfOf(s, 0);
      let wp1 = wp0, wf1 = wf0, x1 = RX[dst], y1 = yy(S.eMT[s]);
      if (st === 1) {
        const e = S.eRecv[s] & MASK;
        wp1 = wpOf(e, 1);
        wf1 = wfOf(e, 1);
      }
      const lit = max(wp0 + wf0, wp1 + wf1) > 0.35;
      if ((pass === 1) !== lit) continue;
      if (max(y0, y1) < -4 || min(y0, y1) > H + 4) continue;
      const b0 = mixCol(S, wp0, wf0, ca);
      const b1 = mixCol(S, wp1, wf1, cb);
      const mb = 0.7 + 0.3 * max(wp0 + wf0, wp1 + wf1);
      if (st === 2) {
        x1 = x0 + (x1 - x0) * 0.58;
        y1 = y0 + (y1 - y0) * 0.58;
        seg(S, x0, y0, x1, y1, ca, ca, 0.5 + 0.4 * min(1, wp0 + wf0), 1.0, 0.3, 2.0, true);
      } else {
        // the colours run from the send end to the receive end, each scaled by its own brightness
        for (let k = 0; k < 3; k++) {
          ca[k] *= b0;
          cb[k] *= b1;
        }
        seg(S, x0, y0, x1, y1, ca, cb, 0.95 * mb * (lit ? 1 : 0.8), 1.0, 0.34, 2.1, false);
      }
    }
  }

  // events
  for (let id = lowId; id < nextId; id++) {
    const s = id & MASK, y = yy(eT[s]);
    if (y < -5 || y > H + 5 || id === S.probe) continue;
    const kind = S.eKind[s], lit = min(1, pw[s] + fw[s]);
    mixCol(S, pw[s], fw[s], cc);
    blob(S, RX[S.eRail[s]], y, kind === 0 ? 1.45 : 1.9, cc, (0.42 + 0.58 * lit) * (kind === 0 ? 0.85 : 1), 0.38, lit);
  }

  // the probe: a white-hot node with gold above and cool below
  {
    const px = S.mx, py = YP + S.mt - TS;
    const ext = 11;
    for (let y = max(0, floor(py - ext)); y <= min(H - 1, ceil(py + ext)); y++)
      for (let x = max(0, floor(px - ext)); x <= min(W - 1, ceil(px + ext)); x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py, dd = sqrt(dx * dx + dy * dy);
        const core = cl(2.6 + 0.5 - dd, 0, 1), gl = 0.62 * exp(-(dd * dd) / 26);
        const a = min(1, core + gl * (1 - core));
        if (a < 0.004) continue;
        const sd = sm(-3, 3, dy);
        const tc = [c.P[0] + (c.F[0] - c.P[0]) * sd, c.P[1] + (c.F[1] - c.P[1]) * sd, c.P[2] + (c.F[2] - c.P[2]) * sd];
        const wh = 0.15 + 0.85 * core * core;
        put(S, y * W + x, (tc[0] + (1 - tc[0]) * wh) * a, (tc[1] + (1 - tc[1]) * wh) * a, (tc[2] + (1 - tc[2]) * wh) * a);
      }
  }

  for (let i = 0; i < NP; i++)
    display.setPixel(i % W, (i / W) | 0, (min(1, R[i]) * 255 + 0.5) | 0, (min(1, G[i]) * 255 + 0.5) | 0, (min(1, B[i]) * 255 + 0.5) | 0);
}
