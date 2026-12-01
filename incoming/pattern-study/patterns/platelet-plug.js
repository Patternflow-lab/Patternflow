// ===== Patternflow pattern =====
// Title:   Platelet Plug
// Family:  hemostasis
// Idea:    A vertical cut through a blood vessel where tears open in the wall, gold platelets roll in from the stream and stick to the bare collagen, call more of themselves into a plug and turn white-yellow, cream fibrin threads net the plug and catch red cells, the flow shears chunks off the tip, and each plug dissolves after a while as the wall closes over it.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 301; a particle model of the textbook steps of hemostasis.
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Flow=0.5..3, Platelets=-1..1, Wound=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the plasma is a deep red-violet and the wall pink, the red cells are crimson and brown-red, the platelets gold and the fibrin cream; dark tones are lifted where the wheel passes through orange so they do not go brown.
// Knob 2: Flow. 0.5 to 3, opening at 2. How fast the blood runs, from a crawl to a rush, under a slow pulse that beats at uneven intervals. Slow blood lets platelets creep along the wall and a plug grow thick and still; fast blood shears the outer platelets off in chunks and keeps the plugs low.
// Knob 3: Platelets. -1 to 1, opening at 0. How many platelets ride the stream, from 38 to 62, how readily they stick and how far a plug may reach into the vessel. Few leave a tear with a thin crust; many build a plug that fills a third of the width.
// Knob 4: Wound. -1 to 1, opening at 0. How often the wall tears and how long each tear is. At the low end a tear comes every 15 to 40 seconds and one or two small plugs stand at a time; at the high end every 5 to 12 seconds, with long tears and four or five plugs crowding the vessel.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

const SKIP = 3;           // draws of the random generator passed over first, which only picks one of many equal starts
const SUB = 1 / 30;       // one physics step
const PRE = 36;           // seconds run before the first frame
const NR = 190, NF = 130, NB = 700, NS = 96, NW = 8;
const GX = 32, GY = 64;   // the thrombin grid, 2 LEDs a cell
const CX0 = 32;           // the vessel's axis
const AXR = 2.0, AYR = 3.4;   // the room a red cell keeps across and along the flow
const TH = 0.6;           // thrombin level that starts a fibrin thread
const RC = 6, RCX = 11, RCY = 25;   // red cell hash: 6 LED cells
const BC = 6, BCX = 11, BCY = 23;   // bound platelet hash: 6 LED cells

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
const TIS = 0, PLA = 3, PLC = 6, WAL = 9, WIN = 12, WOU = 15, COL = 18, RBA = 21, RBB = 24, RBC_ = 27, PLT = 30, ACT = 33, BOD = 36, FIB = 39;
// A dim colour on the orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function palette(st, hue) {
  const P = st.pal, set = (i, h, s, v) => hsv(h + hue, s, v, P, i);
  const dim = (i, h, s, v) => {
    const c = (h + hue) % 1, w = c > 0.5 ? sstep(0.96, 1, c) : 1 - sstep(0.12, 0.22, c);
    set(i, h, s * (1 - 0.4 * w), min(1, v * (1 + 0.8 * w * (1 - v))));
  };
  dim(TIS, 0.8, 0.5, 0.22);
  dim(PLA, 0.9, 0.86, 0.28);
  dim(PLC, 0.91, 0.82, 0.38);
  set(WAL, 0.975, 0.5, 0.86);
  set(WIN, 0.99, 0.32, 1);
  set(WOU, 0.96, 0.62, 0.66);
  set(COL, 0.1, 0.3, 1);
  set(RBA, 0.97, 0.9, 0.86);
  set(RBB, 0.025, 0.86, 0.6);
  set(RBC_, 0.985, 0.94, 0.3);
  set(PLT, 0.125, 0.9, 1);
  set(ACT, 0.15, 0.22, 1);
  set(BOD, 0.115, 0.55, 0.66);
  set(FIB, 0.09, 0.28, 1);
}

// ---- state ----------------------------------------------------------------
const F32 = (n) => new Float32Array(n);
export function setup(params) {
  for (let i = 0; i < SKIP; i++) Math.random();
  const p = [];
  for (let i = 0; i < 9; i++) p.push(Math.random() * TAU);
  const hl = F32(H), hr = F32(H), tw = F32(H), tex = F32(NPX);
  for (let y = 0; y < H; y++) {
    hl[y] = 20 + 1.0 * sin(0.052 * y + p[0]) + 0.6 * sin(0.131 * y + p[1]);
    hr[y] = 20 + 1.0 * sin(0.047 * y + p[2]) + 0.6 * sin(0.117 * y + p[3]);
    tw[y] = 3.2 + 0.45 * sin(0.09 * y + p[4]) + 0.25 * sin(0.21 * y + p[5]);
    for (let x = 0; x < W; x++) tex[y * W + x] = 0.5 * sin(x * 0.43 + y * 0.17 + p[6]) * sin(y * 0.31 - x * 0.21 + p[7]) + 0.25 * sin(x * 0.9 + y * 0.6 + p[8]);
  }
  const wounds = [];
  for (let i = 0; i < NW; i++) wounds.push({ live: false, sd: 0, y: 0, len: 8, t: 0, tp: 60, lys: false, tl: 0, E: 1, ramp: 1, flash: 0, nb: 0, ns: 0, sa: 1, g: 1 });
  params.st = {
    t: -PRE, init: false, acc: 0, k: [0, 2, 0, 0.06], hue: -9, pal: F32(48),
    UF: 19, stick: 1, hmax: 11, nPlt: 44, wf: 1, wsz: 1,
    bt: 0.3, bp: 0, pe: 0, fp: 1, wt: 0, sched: [-34, -26, -18, -10, -3], ntrap: 0,
    hl, hr, tw, tex, wounds,
    xl: F32(H), xr: F32(H), xl0: F32(H), xr0: F32(H), nL: F32(H), nR: F32(H), cwL: F32(H), cwR: F32(H), fl: F32(H),
    eL: F32(H), eR: F32(H), pL: F32(H), pR: F32(H), qL: F32(H), qR: F32(H), tmp: F32(H),
    pcx: F32(H), phw: F32(H), rcx: F32(H), rhw: F32(H), cons: F32(H),
    // red cells
    rs: new Uint8Array(NR), rx: F32(NR), ry: F32(NR), ra: F32(NR), rsh: F32(NR), rsz: F32(NR),
    rtS: new Int16Array(NR), rtG: new Int32Array(NR), rtU: F32(NR), rtO: F32(NR), feed: 0,
    rhead: new Int16Array(RCX * RCY), rnext: new Int16Array(NR),
    // free platelets
    fs: new Uint8Array(NF), fx: F32(NF), fy: F32(NF), fa: F32(NF), fvx: F32(NF), fvy: F32(NF), fr: F32(NF), nfree: 0,
    // bound platelets
    bs: new Uint8Array(NB), bsd: new Uint8Array(NB), by: F32(NB), bd: F32(NB), bx: F32(NB), brd: F32(NB), ba: F32(NB), bf: F32(NB),
    bsid: new Int32Array(NB), bpar: new Int32Array(NB), bpi: new Int16Array(NB), bw: new Uint8Array(NB), nc: new Uint8Array(NB), sid: 1,
    bhead: new Int16Array(BCX * BCY), bnext: new Int16Array(NB),
    // thrombin
    T: F32(GX * GY), tn: F32(2 * 153), tm: F32(2 * 153).fill(1),
    // fibrin
    ss: new Uint8Array(NS), sw: new Uint8Array(NS), ssd: new Uint8Array(NS), spi: new Int16Array(NS), spsid: new Int32Array(NS), ssid: new Int32Array(NS),
    sa1: F32(NS), sa2: F32(NS), sl1: F32(NS), sl2: F32(NS), sg: F32(NS), sal: F32(NS), sph: F32(NS), sfd: F32(NS), snr: new Uint8Array(NS),
    slk: new Int16Array(NS).fill(-1), slsid: new Int32Array(NS), srx: F32(NS), sry: F32(NS), sox: F32(NS), soy: F32(NS),
    g: F32(NS * 6), sid2: 1,
    R: F32(NPX), G: F32(NPX), B: F32(NPX),
  };
}
const rowv = (a, y) => {
  const u = y - 0.5;
  if (u <= 0) return a[0];
  if (u >= H - 1) return a[H - 1];
  const i = u | 0;
  return a[i] + (a[i + 1] - a[i]) * (u - i);
};

// ---- the pulse ------------------------------------------------------------
function beat(st, d) {
  st.bt -= d;
  if (st.bt <= 0) {
    st.bp = 1;
    const r = Math.random();
    st.bt = r < 0.07 ? 0.45 + 0.2 * Math.random() : r < 0.14 ? 1.5 + 0.5 * Math.random() : 0.95 * exp(0.16 * gauss());
  }
  st.bp *= exp(-d / 0.34);
  st.pe += (st.bp - st.pe) * (1 - exp(-d / 0.08));
  st.fp = 0.6 + 0.8 * st.pe;
}

// ---- the wall: tears, healing ---------------------------------------------
function spawnWound(st, tpMin) {
  let w = null;
  for (const q of st.wounds)
    if (!q.live) {
      w = q;
      break;
    }
  if (!w) return false;
  let nl = 0, nr = 0;
  for (const q of st.wounds) if (q.live && !q.lys) (q.sd ? nr++ : nl++);
  // a random place, kept clear of the tears already there
  let found = false, by = 0, bsd = 0;
  for (let tries = 0; tries < 14 && !found; tries++) {
    const sd = nl === nr || Math.random() < 0.35 ? (Math.random() < 0.5 ? 0 : 1) : nl < nr ? 0 : 1, y = 16 + Math.random() * 96;
    let sc = 99;
    for (const q of st.wounds) if (q.live) sc = min(sc, abs(q.y - y) * (q.sd === sd ? 1 : 2.2));
    if (sc >= 40) {
      found = true;
      by = y;
      bsd = sd;
    }
  }
  if (!found) return false;
  w.live = true;
  w.sd = bsd;
  w.y = by;
  w.len = (3 + 4 * Math.random() * Math.random() + 2 * Math.random()) * st.wsz;
  w.g = 0.65 + 0.6 * Math.random();
  w.t = 0;
  w.tp = max(tpMin, 30 + 22 * Math.random());
  w.lys = false;
  w.tl = 0;
  w.E = 1;
  w.ramp = 0;
  w.flash = 1;
  w.nb = 0;
  w.ns = 0;
  w.sa = 1.5;
  return true;
}

function woundStep(st, d) {
  let pre = 0;
  for (const w of st.wounds) {
    if (!w.live) continue;
    w.t += d;
    w.ramp = min(1, w.ramp + d / 0.8);
    w.flash = 1.3 * exp(-w.t / 0.55);
    if (!w.lys && w.t > w.tp) w.lys = true;
    if (w.lys) {
      w.tl += d;
      w.E = max(0, 1 - (w.tl - 5) / 12);
      if (w.E <= 0 && w.nb === 0 && w.ns === 0) w.live = false;
    } else pre++;
  }
  while (st.sched.length && st.t >= st.sched[0]) {
    st.sched.shift();
    spawnWound(st, 40);
  }
  st.wt -= d;
  const cap = pre === 0 ? 3 : pre === 1 ? 6 / st.wf : pre === 2 ? 9 / st.wf : pre === 3 ? 13 / st.wf : pre === 4 ? 20 / st.wf : 99;
  if (!st.sched.length && st.wt > cap) st.wt = cap;
  if (st.wt <= 0 && pre < 5 && !st.sched.length) st.wt = spawnWound(st, 0) ? (10 + 16 * Math.random()) / st.wf : 1.5;
}

// ---- the lumen: edges, plug extents, the flow's shape -----------------------
function blur(a, o, n) {
  for (let y = 0; y < H; y++) {
    let s = 0, c = 0;
    for (let k = -n; k <= n; k++) {
      const yy = y + k;
      if (yy < 0 || yy >= H) continue;
      const wt = n + 1 - abs(k);
      s += a[yy] * wt;
      c += wt;
    }
    o[y] = s / c;
  }
}
function dilate(a, o, n) {
  for (let y = 0; y < H; y++) {
    let m = 0;
    for (let k = -n; k <= n; k++) {
      const yy = y + k;
      if (yy >= 0 && yy < H && a[yy] > m) m = a[yy];
    }
    o[y] = m;
  }
}
function geometry(st) {
  const { hl, hr, tw, xl, xr, xl0, xr0, nL, nR, cwL, cwR, fl, eL, eR, pL, pR, qL, qR, tmp, pcx, phw, rcx, rhw, cons } = st;
  const br = 0.45 * st.pe - 0.15;
  nL.fill(0);
  nR.fill(0);
  cwL.fill(0);
  cwR.fill(0);
  fl.fill(0);
  for (const w of st.wounds) {
    if (!w.live) continue;
    const le = w.len * (0.25 + 0.75 * w.ramp) * pow(w.E, 0.4), cw = w.sd ? cwR : cwL;
    const y0 = max(0, floor(w.y - le)), y1 = min(H - 1, floor(w.y + le));
    for (let y = y0; y <= y1; y++) {
      const v = sstep(le, le - 2.4, abs(y + 0.5 - w.y)) * min(1, w.ramp * 3) * (w.lys ? sqrt(w.E) : 1);
      if (v > cw[y]) cw[y] = v;
      fl[y] = max(fl[y], v * w.flash);
    }
  }
  for (let y = 0; y < H; y++) {
    nL[y] = 1.0 * cwL[y];
    nR[y] = 1.0 * cwR[y];
    xl0[y] = CX0 - hl[y] - br;
    xr0[y] = CX0 + hr[y] + br;
    xl[y] = xl0[y] - nL[y];
    xr[y] = xr0[y] + nR[y];
  }
  eL.fill(0);
  eR.fill(0);
  for (let j = 0; j < NB; j++) {
    if (st.bs[j] !== 1) continue;
    const a = st.bsd[j] ? eR : eL, y = st.by[j], r = st.brd[j], dd = st.bd[j];
    for (let yy = max(0, floor(y - r)), y1 = min(H - 1, floor(y + r)); yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      if (abs(dy) >= r) continue;
      const e = dd + sqrt(r * r - dy * dy);
      if (e > a[yy]) a[yy] = e;
    }
  }
  blur(eL, pL, 1);
  blur(eR, pR, 1);
  dilate(eL, tmp, 4);
  blur(tmp, qL, 2);
  dilate(eR, tmp, 4);
  blur(tmp, qR, 2);
  for (let y = 0; y < H; y++) {
    const l = xl[y] + pL[y], r = xr[y] - pR[y];
    phw[y] = max(5, (r - l) * 0.5);
    pcx[y] = (l + r) * 0.5;
    const l2 = xl[y] + qL[y], r2 = xr[y] - qR[y];
    rhw[y] = max(6, (r2 - l2) * 0.5);
    rcx[y] = (l2 + r2) * 0.5;
    cons[y] = cl((hl[y] + hr[y]) * 0.5 / rhw[y], 1, 2.3);
  }
  for (let j = 0; j < NB; j++) if (st.bs[j]) st.bx[j] = st.bsd[j] ? rowv(xr, st.by[j]) - st.bd[j] : rowv(xl, st.by[j]) + st.bd[j];
}

// ---- thrombin -------------------------------------------------------------
function stepThrombin(st, d) {
  const T = st.T;
  for (let j = 0; j < NB; j++) {
    if (st.bs[j] !== 1 || st.ba[j] < 0.35) continue;
    if (st.wounds[st.bw[j]].lys) continue;
    const c = cl(floor(st.bx[j] / 2), 0, GX - 1) + GX * cl(floor(st.by[j] / 2), 0, GY - 1);
    T[c] += 2.4 * st.ba[j] * d;
  }
  const a = 0.4 * d, dec = exp(-0.3 * d), v = 0.045 * st.fp * st.UF / 19;
  const tmp = st.Tt || (st.Tt = F32(GX * GY));
  for (let y = 0; y < GY; y++)
    for (let x = 0; x < GX; x++) {
      const c = y * GX + x, p = T[c];
      const l = x > 0 ? T[c - 1] : p, r = x < GX - 1 ? T[c + 1] : p, u = y > 0 ? T[c - GX] : p, dn = y < GY - 1 ? T[c + GX] : p;
      tmp[c] = (p + a * (l + r + u + dn - 4 * p)) * dec;
    }
  for (let y = GY - 1; y >= 0; y--)
    for (let x = 0; x < GX; x++) {
      const c = y * GX + x;
      T[c] = tmp[c] + (y > 0 ? (tmp[c - GX] - tmp[c]) * v : 0);
    }
}

// ---- fibrin ---------------------------------------------------------------
function segDist(px, py, x0, y0, x1, y1, out) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  let t = l2 > 1e-6 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = cl(t, 0, 1);
  const qx = x0 + dx * t - px, qy = y0 + dy * t - py;
  out[0] = t;
  return sqrt(qx * qx + qy * qy);
}
const SD = [0];

function nucleate(st, w, wi) {
  for (let n = 0; n < 16; n++) {
    const j = floor(Math.random() * NB);
    if (st.bs[j] !== 1 || st.bw[j] !== wi || st.ba[j] < 0.55) continue;
    const y = st.by[j], yi = cl(floor(y), 0, H - 1), dep = st.bd[j] + st.brd[j];
    if ((st.bsd[j] ? st.eR : st.eL)[yi] - dep > 2.2) continue;
    const c = cl(floor(st.bx[j] / 2), 0, GX - 1) + GX * cl(floor(y / 2), 0, GY - 1);
    if (st.T[c] < TH) continue;
    let s = -1;
    for (let i = 0; i < NS; i++)
      if (!st.ss[i]) {
        s = i;
        break;
      }
    if (s < 0) return false;
    st.T[c] -= 0.6;
    const sd = st.bsd[j];
    let al = Math.random() < 0.12 ? -0.4 * Math.random() : 0.2 + 0.95 * Math.random();
    const al2 = cl(al + (Math.random() - 0.5) * 1.2, -0.35, 1.45);
    let L1 = 5.5 + 7 * Math.random(), L2 = 5.5 + 7 * Math.random();
    const room = 0.85 * 2 * st.phw[yi] - dep, reach = L1 * cos(al) + L2 * cos(al2);
    if (reach > room) {
      const f = room / reach;
      L1 *= f;
      L2 *= f;
    }
    st.ss[s] = 1;
    st.sw[s] = wi;
    st.ssd[s] = sd;
    st.spi[s] = j;
    st.spsid[s] = st.bsid[j];
    st.ssid[s] = st.sid2++;
    st.sa1[s] = sd ? PI - al : al;
    st.sa2[s] = sd ? PI - al2 : al2;
    st.sl1[s] = max(2, L1);
    st.sl2[s] = max(2, L2);
    st.sg[s] = 0;
    st.sal[s] = 1;
    st.sph[s] = Math.random() * TAU;
    st.sfd[s] = Math.random() * 9;
    st.snr[s] = 0;
    st.srx[s] = st.bx[j];
    st.sry[s] = y;
    st.sox[s] = 0;
    st.soy[s] = 0;
    st.slk[s] = -1;
    // join the nearest thread of this wound whose tip is close, so the threads make a net
    let best = -1, bd2 = 81;
    const tx = st.bx[j] + L1 * cos(st.sa1[s]) + L2 * cos(st.sa2[s]), ty = y + L1 * sin(st.sa1[s]) + L2 * sin(st.sa2[s]);
    for (let q = 0; q < NS; q++) {
      if (q === s || st.ss[q] !== 1 || st.sw[q] !== wi || st.slk[q] === s) continue;
      const q6 = q * 6, dx = st.g[q6 + 4] - tx, dy = st.g[q6 + 5] - ty, dd = dx * dx + dy * dy;
      if (dd < bd2 && dd > 9) {
        bd2 = dd;
        best = q;
      }
    }
    if (best >= 0) {
      st.slk[s] = best;
      st.slsid[s] = st.ssid[best];
    }
    return true;
  }
  return false;
}

function stepStrands(st, d, t) {
  for (const w of st.wounds) w.ns = 0;
  const lean = 0.16 * st.pe;
  for (let wi = 0; wi < NW; wi++) {
    const w = st.wounds[wi];
    if (!w.live || w.lys || w.nb < 8) continue;
    w.sa -= d;
    if (w.sa <= 0) {
      w.sa = 0.35 + 0.6 * Math.random();
      let n = 0;
      for (let i = 0; i < NS; i++) if (st.ss[i] === 1 && st.sw[i] === wi) n++;
      if (n < min(13, floor(w.nb / 2.2))) nucleate(st, w, wi);
    }
  }
  for (let s = 0; s < NS; s++) {
    if (!st.ss[s]) continue;
    const w = st.wounds[st.sw[s]], sd = st.ssd[s] ? -1 : 1;
    if (st.ss[s] === 1) {
      const j = st.spi[s];
      if (st.bs[j] === 1 && st.bsid[j] === st.spsid[s]) {
        st.srx[s] = st.bx[j];
        st.sry[s] = st.by[j];
        w.ns++;
      } else {
        st.ss[s] = 2;
        st.sfd[s] = 0;
      }
      if (w.lys) {
        st.sfd[s] -= d;
        if (st.sfd[s] < 0) st.sal[s] -= d / 4;
      }
    }
    if (st.ss[s] === 2) {
      st.soy[s] += 9 * d;
      st.sal[s] -= d / 1.8;
    }
    st.sg[s] = min(1, st.sg[s] + d * 6 / (st.sl1[s] + st.sl2[s]));
    if (st.sal[s] <= 0) {
      st.ss[s] = 0;
      continue;
    }
    const a1 = st.sa1[s] + sd * (0.08 * sin(1.1 * t + st.sph[s]) + lean), a2 = st.sa2[s] + sd * (0.2 * sin(1.7 * t + st.sph[s] * 1.7) + lean);
    const g = st.sg[s], n1 = st.sl1[s] * cl(g * 2, 0, 1), n2 = st.sl2[s] * cl(g * 2 - 1, 0, 1), o = s * 6;
    const x0 = st.srx[s] + st.sox[s], y0 = st.sry[s] + st.soy[s];
    const x1 = x0 + n1 * cos(a1), y1 = y0 + n1 * sin(a1);
    st.g[o] = x0;
    st.g[o + 1] = y0;
    st.g[o + 2] = x1;
    st.g[o + 3] = y1;
    st.g[o + 4] = x1 + n2 * cos(a2);
    st.g[o + 5] = y1 + n2 * sin(a2);
    if (st.slk[s] >= 0) {
      const q = st.slk[s];
      if (!st.ss[q] || st.ssid[q] !== st.slsid[s]) st.slk[s] = -1;
    }
  }
}

// ---- red cells ------------------------------------------------------------
const rcell = (x, y) => cl(floor(x / RC), 0, RCX - 1) + RCX * cl(floor((y + 8) / RC), 0, RCY - 1);

function hashRed(st) {
  const { rs, rx, ry, rhead, rnext } = st;
  rhead.fill(-1);
  for (let i = 0; i < NR; i++)
    if (rs[i]) {
      const c = rcell(rx[i], ry[i]);
      rnext[i] = rhead[c];
      rhead[c] = i;
    }
}

function pairs(st) {
  const { rs, rx, ry, rhead, rnext } = st;
  hashRed(st);
  for (let i = 0; i < NR; i++) {
    if (!rs[i]) continue;
    const cx = cl(floor(rx[i] / RC), 0, RCX - 1), cy = cl(floor((ry[i] + 8) / RC), 0, RCY - 1);
    for (let gy = max(0, cy - 1); gy <= min(RCY - 1, cy + 1); gy++)
      for (let gx = max(0, cx - 1); gx <= min(RCX - 1, cx + 1); gx++)
        for (let j = rhead[gx + RCX * gy]; j >= 0; j = rnext[j]) {
          if (j <= i) continue;
          let dx = rx[j] - rx[i], dy = ry[j] - ry[i];
          const q2 = (dx * dx) / (AXR * AXR) + (dy * dy) / (AYR * AYR);
          if (q2 >= 1) continue;
          if (q2 < 1e-6) {
            dx = Math.random() - 0.5;
            dy = Math.random() - 0.5;
          }
          let nx = dx / (AXR * AXR), ny = dy / (AYR * AYR);
          const l = sqrt(nx * nx + ny * ny) + 1e-9;
          nx /= l;
          ny /= l;
          const push = (1 - sqrt(q2)) * 1.5;
          const fi = rs[i] === 1, fj = rs[j] === 1, k = fi && fj ? 0.5 : 1;
          if (fi) {
            rx[i] -= nx * push * k;
            ry[i] -= ny * push * k * 0.6;
          }
          if (fj) {
            rx[j] += nx * push * k;
            ry[j] += ny * push * k * 0.6;
          }
        }
  }
}

function stepRBC(st, d, t) {
  const { rs, rx, ry, ra, rcx, rhw, cons } = st;
  const U = st.UF * st.fp;
  // feed from the top so the density stays about the same at any speed
  if (Math.random() < d * 0.62 * U) st.feed = 1;
  while (st.feed >= 1) {
    let i = -1;
    for (let k = 0; k < NR; k++)
      if (!rs[k]) {
        i = k;
        break;
      }
    if (i < 0) break;
    let ok = false, x = 0, y = -3.5 - Math.random() * 1.5;
    for (let tries = 0; tries < 5 && !ok; tries++) {
      const h = rowv(rhw, 0), s = (Math.random() * 2 - 1) * (1 - 4 / h);
      x = rowv(rcx, 0) + s * h;
      ok = true;
      for (let k = 0; k < NR; k++) {
        if (!rs[k] || ry[k] > 6) continue;
        const dx = rx[k] - x, dy = ry[k] - y;
        if ((dx * dx) / (AXR * AXR) + (dy * dy) / (AYR * AYR) < 1) {
          ok = false;
          break;
        }
      }
    }
    if (!ok) break;
    st.feed -= 1;
    rs[i] = 1;
    rx[i] = x;
    ry[i] = y;
    ra[i] = 0.3 * gauss();
    st.rsh[i] = Math.random();
    st.rsz[i] = 0.92 + 0.16 * Math.random();
  }
  for (let i = 0; i < NR; i++) {
    if (rs[i] === 1) {
      let y = ry[i];
      const h0 = rowv(rhw, y), s = cl((rx[i] - rowv(rcx, y)) / h0, -1, 1);
      y += U * (0.2 + 0.8 * (1 - s * s)) * rowv(cons, y) * d;
      ry[i] = y;
      rx[i] = rowv(rcx, y) + s * rowv(rhw, y) + 0.7 * gauss() * sqrt(d);
      ra[i] += (0.55 * s - ra[i]) * (1 - exp(-d / 0.7)) + 0.55 * sqrt(d) * gauss();
      if (y > 138) rs[i] = 0;
    }
  }
  pairs(st);
  for (let i = 0; i < NR; i++) {
    if (rs[i] !== 1) continue;
    const y = ry[i], h = rowv(rhw, y), c = rowv(rcx, y), sm = 1 - 4 / h, s = (rx[i] - c) / h;
    if (s > sm) rx[i] = c + sm * h;
    else if (s < -sm) rx[i] = c - sm * h;
  }
  // fibrin catches red cells; a thread that goes lets them go
  for (let i = 0; i < NR; i++) {
    if (rs[i] === 1) {
      if (st.ntrap >= 30) continue;
      for (let s = 0; s < NS; s++) {
        if (st.ss[s] !== 1 || st.snr[s] >= 3 || st.sg[s] < 0.5 || st.sal[s] < 0.6) continue;
        const o = s * 6, px = rx[i], py = ry[i];
        if (py < st.g[o + 1] - 3 || py > max(st.g[o + 3], st.g[o + 5]) + 3) continue;
        let dd = segDist(px, py, st.g[o], st.g[o + 1], st.g[o + 2], st.g[o + 3], SD), u = SD[0] * 0.5, sg = 0;
        const d2 = segDist(px, py, st.g[o + 2], st.g[o + 3], st.g[o + 4], st.g[o + 5], SD);
        if (d2 < dd) {
          dd = d2;
          u = 0.5 + SD[0] * 0.5;
          sg = 1;
        }
        if (dd < 1.7 && Math.random() < 0.07) {
          rs[i] = 2;
          st.rtS[i] = s;
          st.rtG[i] = st.ssid[s];
          st.rtU[i] = u;
          st.rtO[i] = (Math.random() - 0.5) * 2.4;
          st.snr[s]++;
          st.ntrap++;
          void sg;
          break;
        }
      }
    } else if (rs[i] === 2) {
      const s = st.rtS[i];
      if (!st.ss[s] || st.ssid[s] !== st.rtG[i] || st.sal[s] < 0.35 || st.ss[s] === 2) {
        rs[i] = 1;
        st.ntrap--;
        continue;
      }
      const o = s * 6, u = st.rtU[i], seg = u < 0.5, f = seg ? u * 2 : u * 2 - 1;
      const ax = seg ? st.g[o] : st.g[o + 2], ay = seg ? st.g[o + 1] : st.g[o + 3], bx = seg ? st.g[o + 2] : st.g[o + 4], by = seg ? st.g[o + 3] : st.g[o + 5];
      const dx = bx - ax, dy = by - ay, l = sqrt(dx * dx + dy * dy) + 1e-6;
      rx[i] = ax + dx * f - (dy / l) * st.rtO[i];
      ry[i] = ay + dy * f + (dx / l) * st.rtO[i];
      ra[i] = atan2(-dx, dy) * -1 + 0.2;
    }
  }
}

// ---- platelets ------------------------------------------------------------
function hashBound(st) {
  const { bs, bx, by, bhead, bnext } = st;
  bhead.fill(-1);
  for (let j = 0; j < NB; j++)
    if (bs[j] === 1) {
      const c = cl(floor(bx[j] / BC), 0, BCX - 1) + BCX * cl(floor(by[j] / BC), 0, BCY - 1);
      bnext[j] = bhead[c];
      bhead[c] = j;
    }
}

function addFree(st, x, y, fa, fvx, fvy) {
  for (let i = 0; i < NF; i++)
    if (!st.fs[i]) {
      st.fs[i] = 1;
      st.fx[i] = x;
      st.fy[i] = y;
      st.fa[i] = fa;
      st.fvx[i] = fvx;
      st.fvy[i] = fvy;
      st.fr[i] = 0;
      return i;
    }
  return -1;
}

function woundAt(st, side, y) {
  let best = -1, bd = 1e9;
  for (let i = 0; i < NW; i++) {
    const w = st.wounds[i];
    if (!w.live || w.sd !== side) continue;
    const dd = abs(w.y - y);
    if (dd < bd) {
      bd = dd;
      best = i;
    }
  }
  return best;
}

function bind(st, side, x, y, par, wi) {
  let j = -1;
  for (let k = 0; k < NB; k++)
    if (!st.bs[k]) {
      j = k;
      break;
    }
  if (j < 0) return;
  st.bs[j] = 1;
  st.bsd[j] = side;
  st.by[j] = y;
  st.bd[j] = max(1.1, side ? rowv(st.xr, y) - x : x - rowv(st.xl, y));
  st.bx[j] = x;
  st.brd[j] = 1.2;
  st.ba[j] = 0;
  st.bf[j] = 1;
  st.bsid[j] = st.sid++;
  st.bpar[j] = par >= 0 ? st.bsid[par] : -1;
  st.bpi[j] = par >= 0 ? par : 0;
  st.bw[j] = wi;
}

function stepPlt(st, d) {
  const { fs, fx, fy, fa, fvx, fvy, fr, pcx, phw, cons } = st;
  const U = st.UF * st.fp;
  hashBound(st);
  let n = 0;
  for (let i = 0; i < NF; i++) if (fs[i]) n++;
  if (n < st.nPlt && Math.random() < 8 * d) {
    const sd = Math.random() < 0.5 ? -1 : 1, h = rowv(phw, 0);
    addFree(st, rowv(pcx, 0) + sd * h * (Math.random() < 0.15 ? 0.45 + 0.4 * Math.random() : 0.8 + 0.15 * Math.random()), -2, 0, 0, 0);
  }
  for (let i = 0; i < NF; i++) {
    if (!fs[i]) continue;
    let y = fy[i], x = fx[i];
    const h0 = rowv(phw, y), c0 = rowv(pcx, y), s = cl((x - c0) / h0, -1, 1), side = s < 0 ? 0 : 1, sg = s < 0 ? -1 : 1;
    let u = U * (0.3 + 0.7 * (1 - s * s)) * 0.9 * rowv(cons, y) + 1.6;
    // contact with a bound platelet or the bare collagen, and the call of a plug that has begun
    let bj = -1, bgap = 9, pullx = 0, pully = 0, roll = false, rate = 0;
    const gap = (1 - abs(s)) * h0;
    const cx = cl(floor(x / BC), 0, BCX - 1), cy = cl(floor(y / BC), 0, BCY - 1);
    for (let gy = max(0, cy - 1); gy <= min(BCY - 1, cy + 1); gy++)
      for (let gx = max(0, cx - 1); gx <= min(BCX - 1, cx + 1); gx++)
        for (let j = st.bhead[gx + BCX * gy]; j >= 0; j = st.bnext[j]) {
          const dx = st.bx[j] - x, dy = st.by[j] - y, dd = sqrt(dx * dx + dy * dy);
          if (st.ba[j] > 0.3 && dd < 12 && dd > 0.1) {
            const k = 10 * st.ba[j] * (1 - dd / 12) * cl(1 - (st.bd[j] + st.brd[j]) / (st.hmax * st.wounds[st.bw[j]].g + 1.5), 0, 1) / dd;
            pullx += dx * k;
            pully += dy * k;
          }
          if (dd - st.brd[j] < bgap) {
            bgap = dd - st.brd[j];
            bj = j;
          }
        }
    if (bj >= 0 && bgap > 1.9) bj = -1;
    // the bare collagen calls too, from a little way up and down the wall
    const w1 = woundAt(st, side, y);
    if (w1 >= 0 && bj < 0) {
      const w = st.wounds[w1], dyw = abs(y - w.y);
      if (!w.lys && dyw < w.len + 8) pullx += sg * 3.2 * w.E * w.ramp * (1 - dyw / (w.len + 8));
      if (!w.lys && dyw < 48 && abs(s) > 0.5) pully += (w.y > y ? 1 : -1) * 7 * w.E * w.ramp * (1 - dyw / 48);
    }
    if (bj >= 0) {
      pullx = 0;
      pully = 0;
    }
    let wi = -1;
    if (bj >= 0) {
      wi = st.bw[bj];
      roll = true;
    } else if (gap < 2.2) {
      const w0 = woundAt(st, side, y);
      if (w0 >= 0) {
        const w = st.wounds[w0];
        if (abs(y - w.y) < w.len * 0.9 * w.ramp && !w.lys) {
          wi = w0;
          roll = true;
        }
      }
    }
    if (roll) {
      const w = st.wounds[wi];
      if (!w.lys) {
        const fsp = exp(-max(0, abs(y - w.y) - w.len) / 2.5);
        const dep = side ? rowv(st.xr, y) - x : x - rowv(st.xl, y);
        if (bj >= 0) rate = 7 * (0.2 + 0.8 * st.ba[bj]) * pow(max(0, 1 - dep / (st.hmax * w.g)), 0.7) * fsp;
        else rate = 3.0 * w.E;
        rate *= st.stick;
      }
      u *= 0.35;
    }
    fr[i] = roll ? 1 : 0;
    if (rate > 0 && Math.random() < 1 - exp(-rate * d)) {
      let px = x, py = y;
      if (bj >= 0) {
        const dx = px - st.bx[bj], dy = py - st.by[bj], dd = sqrt(dx * dx + dy * dy) + 1e-6;
        if (dd < 1.7) {
          px = st.bx[bj] + (dx / dd) * 1.8;
          py = st.by[bj] + (dy / dd) * 1.8;
        }
      }
      bind(st, side, px, py, bj, wi);
      fs[i] = 0;
      continue;
    }
    // lateral: drift to the wall, wander, red cells in the way, the burst of a freshly shed chunk
    let dxl = sg * (abs(s) < 0.85 ? 2 : 0.2) * d + 1.1 * sqrt(d) * gauss() + pullx * d + fvx[i] * d;
    const q = cl(floor((y + 8) / RC), 0, RCY - 1), p = cl(floor(x / RC), 0, RCX - 1);
    let dyl = pully * d;
    for (let gy = max(0, q - 1); gy <= min(RCY - 1, q + 1); gy++)
      for (let gx = max(0, p - 1); gx <= min(RCX - 1, p + 1); gx++)
        for (let j = st.rhead[gx + RCX * gy]; j >= 0; j = st.rnext[j]) {
          const dx = x - st.rx[j], dy = y - st.ry[j], q2 = (dx * dx) / 11 + (dy * dy) / 17;
          if (q2 >= 1) continue;
          dxl += (dx >= 0 ? 1 : -1) * (1 - sqrt(q2)) * 1.3;
        }
    y += (u + fvy[i]) * d + dyl;
    const dec = exp(-d / 1.2);
    fvx[i] *= dec;
    fvy[i] *= dec;
    fa[i] = max(0, fa[i] - d / 6);
    x = rowv(pcx, y) + s * rowv(phw, y) + dxl;
    const h = rowv(phw, y), c = rowv(pcx, y), sm = 1 - 1.3 / h, s2 = (x - c) / h;
    if (s2 > sm) x = c + sm * h;
    else if (s2 < -sm) x = c - sm * h;
    fx[i] = x;
    fy[i] = y;
    if (y > 136) fs[i] = 0;
  }
  // free platelets keep a little room, so a queue at a plug is a line and not a heap
  for (let i = 0; i < NF; i++) {
    if (!fs[i]) continue;
    for (let j = i + 1; j < NF; j++) {
      if (!fs[j]) continue;
      const dx = fx[j] - fx[i], dy = fy[j] - fy[i], d2 = dx * dx + dy * dy;
      if (d2 >= 6.76) continue;
      const dd = sqrt(d2) + 1e-6, push = (2.6 - dd) * 0.35, ux = d2 > 1e-4 ? dx / dd : 0.3, uy = d2 > 1e-4 ? dy / dd : 1;
      fx[i] -= ux * push;
      fy[i] -= uy * push;
      fx[j] += ux * push;
      fy[j] += uy * push;
    }
  }
}

// ---- the plugs: activation, shear, lysis ---------------------------------
function release(st, j) {
  const inward = st.bsd[j] ? -1 : 1;
  addFree(st, st.bx[j], st.by[j], 1, inward * 6, 9.5);
  st.bs[j] = 0;
}

function stepBound(st, d) {
  const { bs, bpar, bpi, bsid, nc, ba, bd, bw } = st;
  nc.fill(0);
  for (const w of st.wounds) w.nb = 0;
  const orphan = st.orph || (st.orph = new Uint8Array(NB));
  for (let j = 0; j < NB; j++) {
    orphan[j] = 0;
    if (bs[j] !== 1) continue;
    st.wounds[bw[j]].nb++;
    if (bpar[j] >= 0) {
      const p = bpi[j];
      if (bs[p] === 1 && bsid[p] === bpar[j]) nc[p]++;
      else orphan[j] = 1;
    }
  }
  const U = st.UF * st.fp;
  for (let j = 0; j < NB; j++) {
    if (bs[j] === 2) {
      st.bf[j] -= d / 1.1;
      if (st.bf[j] <= 0) bs[j] = 0;
      continue;
    }
    if (bs[j] !== 1) continue;
    const w = st.wounds[bw[j]];
    ba[j] = w.lys ? max(0.2, ba[j] - 0.2 * d) : ba[j] + (1 - ba[j]) * d / 6;
    st.brd[j] = 1.15 + 0.5 * ba[j];
    if (orphan[j]) {
      if (w.lys) {
        bs[j] = 2;
        st.bf[j] = 1;
      } else release(st, j);
      continue;
    }
    if (nc[j] > 0) continue;
    if (w.lys) {
      if (w.tl > 0 && Math.random() < 1 - exp(-0.8 * d)) {
        bs[j] = 2;
        st.bf[j] = 1;
      }
      continue;
    }
    // the outermost platelet comes away when the flow on it beats how well it holds
    const dd = min(1, (bd[j] + 2) / 22), F = U * (1 - (1 - dd) * (1 - dd)) * cl(rowv(st.cons, st.by[j]), 1, 2.3);
    const B = 15 * (0.65 + 0.5 * ba[j]) * (1 + min(1, w.ns / 8)) * (bpar[j] < 0 ? 2.5 : 1);
    if (F > B && Math.random() < 1 - exp(-1.2 * (F / B - 1) * d)) {
      let k = j;
      for (let n = 0; n < 4; n++) {
        const p = bpar[k] >= 0 && bs[bpi[k]] === 1 && bsid[bpi[k]] === bpar[k] ? bpi[k] : -1;
        release(st, k);
        if (p < 0 || bpar[p] < 0) break;
        nc[p]--;
        if (nc[p] > 0 || Math.random() > 0.45) break;
        k = p;
      }
    }
  }
}

// ---- one physics step -----------------------------------------------------
function simStep(st, d) {
  const t = (st.t += d);
  beat(st, d);
  woundStep(st, d);
  geometry(st);
  stepThrombin(st, d);
  stepStrands(st, d, t);
  stepRBC(st, d, t);
  stepPlt(st, d);
  stepBound(st, d);
  // the tissue outside the vessel shimmers, a patch of it brightening and dimming on its own
  for (let i = 0; i < 306; i++) {
    st.tn[i] += -st.tn[i] * d / 14 + 0.378 * sqrt(d) * gauss();
    st.tm[i] = 1 + (i < 153 ? 0.6 : 0.3) * Math.tanh(st.tn[i]);
  }
}

function populate(st) {
  st.ntrap = 0;
  geometry(st);
  for (let i = 0; i < 100; i++) {
    st.rs[i] = 1;
    const y = Math.random() * 136 - 4, h = rowv(st.rhw, y);
    st.rx[i] = rowv(st.rcx, y) + (Math.random() * 2 - 1) * (1 - 4 / h) * h;
    st.ry[i] = y;
    st.ra[i] = 0.3 * gauss();
    st.rsh[i] = Math.random();
    st.rsz[i] = 0.92 + 0.16 * Math.random();
  }
  for (let k = 0; k < 30; k++) pairs(st);
  for (let i = 0; i < st.nPlt; i++) {
    const y = Math.random() * 130, sd = Math.random() < 0.5 ? -1 : 1, h = rowv(st.phw, y);
    addFree(st, rowv(st.pcx, y) + sd * h * (0.6 + 0.35 * Math.random()), y, 0, 0, 0);
  }
}

// ---- update and draw ------------------------------------------------------
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.5, 3), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  st.UF = 9.5 * st.k[1];
  st.stick = exp(0.4 * st.k[2]);
  st.hmax = 11 + 2.5 * st.k[2];
  st.nPlt = floor(50 + 12 * st.k[2]);
  st.wf = exp(0.6 * st.k[3]);
  st.wsz = exp(0.28 * st.k[3]);
  if (!st.init) {
    st.init = true;
    populate(st);
    while (st.t < 0) simStep(st, SUB);
  }
  const d = cl(dt || 0, 0, 0.1);
  st.acc += d;
  while (st.acc >= SUB) {
    simStep(st, SUB);
    st.acc -= SUB;
  }
}

let R, G, B;
function blob(P, cx, cy, rad, i1, i2, kk, alpha) {
  const ext = rad + 1, x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dd = sqrt(dx * dx + dy * dy), a = cl((rad - dd) / 0.9 + 0.5, 0, 1) * alpha;
      if (a < 0.01) continue;
      const k = cl(kk + 0.3 * (1 - dd / rad), 0, 1), o = y * W + x;
      R[o] += (P[i1] + (P[i2] - P[i1]) * k - R[o]) * a;
      G[o] += (P[i1 + 1] + (P[i2 + 1] - P[i1 + 1]) * k - G[o]) * a;
      B[o] += (P[i1 + 2] + (P[i2 + 2] - P[i1 + 2]) * k - B[o]) * a;
    }
  }
}
function line(P, x0, y0, x1, y1, wd, alpha, ci) {
  const bx0 = max(0, floor(min(x0, x1) - wd - 1)), bx1 = min(W - 1, floor(max(x0, x1) + wd + 1));
  const by0 = max(0, floor(min(y0, y1) - wd - 1)), by1 = min(H - 1, floor(max(y0, y1) + wd + 1));
  for (let y = by0; y <= by1; y++)
    for (let x = bx0; x <= bx1; x++) {
      const dd = segDist(x + 0.5, y + 0.5, x0, y0, x1, y1, SD), a = cl((wd - dd) / 0.9 + 0.5, 0, 1) * alpha;
      if (a < 0.01) continue;
      const o = y * W + x;
      R[o] += (P[ci] - R[o]) * a;
      G[o] += (P[ci + 1] - G[o]) * a;
      B[o] += (P[ci + 2] - B[o]) * a;
    }
}
function redCell(P, cx, cy, th, sz, shade, alpha) {
  const a = 3 * sz, b = 1.62 * sz, sn = sin(th), cs = cos(th), ext = a + 1;
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, u = (dx * sn + dy * cs) / a, v = (dx * cs - dy * sn) / b, rho = sqrt(u * u + v * v);
      const e = cl((1.1 - rho) / 0.3, 0, 1) * alpha;
      if (e < 0.01) continue;
      const k = sstep(0.05, 0.8, rho), edge = 1 - 0.18 * sstep(0.7, 1, rho), o = y * W + x;
      for (let c = 0; c < 3; c++) {
        const rim = P[RBA + c] + (P[RBB + c] - P[RBA + c]) * shade, v2 = (P[RBC_ + c] + (rim - P[RBC_ + c]) * k) * edge;
        const buf = c === 0 ? R : c === 1 ? G : B;
        buf[o] += (v2 - buf[o]) * e;
      }
    }
  }
}

function tmul(m, px, py, off) {
  const u = px / 8, v = py / 8, i = min(7, u | 0), j = min(15, v | 0), fx = u - i, fy = v - j, o = off + j * 9 + i;
  return (m[o] * (1 - fx) + m[o + 1] * fx) * (1 - fy) + (m[o + 9] * (1 - fx) + m[o + 10] * fx) * fy;
}

function haze(st, px, py) {
  const T = st.T, u = cl(px / 2 - 0.5, 0, GX - 1.001), v = cl(py / 2 - 0.5, 0, GY - 1.001), i = u | 0, j = v | 0, fx = u - i, fy = v - j, o = j * GX + i;
  const t = (T[o] * (1 - fx) + T[o + 1] * fx) * (1 - fy) + (T[o + GX] * (1 - fx) + T[o + GX + 1] * fx) * fy;
  return 0.22 * t / (t + 2);
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  if (abs(st.k[0] - st.hue) > 1e-4) {
    st.hue = st.k[0];
    palette(st, st.hue);
  }
  R = st.R;
  G = st.G;
  B = st.B;
  const P = st.pal, { xl, xr, xl0, xr0, tw, cwL, cwR, fl, tex } = st;

  // ground: tissue, wall, torn wall, plasma
  for (let y = 0, o = 0; y < H; y++) {
    const li = xl[y], lo = xl0[y] - tw[y], ri = xr[y], ro = xr0[y] + tw[y];
    for (let x = 0; x < W; x++, o++) {
      const px = x + 0.5, tx = tex[o];
      const ves = sstep(lo - 0.6, lo + 0.6, px) * sstep(ro + 0.6, ro - 0.6, px);
      const lum = sstep(li - 0.6, li + 0.6, px) * sstep(ri + 0.6, ri - 0.6, px);
      const left = px < CX0, cw = left ? cwL[y] : cwR[y];
      const tin = left ? cl((px - lo) / (li - lo), 0, 1) : cl((ro - px) / (ro - ri), 0, 1), ti = tin * tin;
      const tmu = ves < 0.999 ? tmul(st.tm, px, y + 0.5, 0) : 1, pmu = lum > 0.001 ? tmul(st.tm, px, y + 0.5, 153) : 1, hz = haze(st, px, y + 0.5), pk = 1 - abs(px - CX0) / 26, cell = 0.93 + 0.07 * sin(y * 0.72 + (left ? 0.5 : 2.4) + tx);
      for (let c = 0; c < 3; c++) {
        const tis = P[TIS + c] * (1 + 0.3 * tx) * tmu;
        const wall = (P[WOU + c] + (P[WAL + c] + (P[WIN + c] - P[WAL + c]) * ti - P[WOU + c]) * sstep(0, 0.45, tin)) * (0.82 + 0.2 * tin) * cell;
        const col = P[COL + c] * (0.9 + 0.14 * tx) * (1 + 0.55 * fl[y]);
        const wl = wall + (col - wall) * cw;
        const pla0 = (P[PLA + c] + (P[PLC + c] - P[PLA + c]) * cl(pk, 0, 1)) * (1 + 0.08 * tx) * pmu, pla = pla0 + (P[BOD + c] - pla0) * hz;
        const v = tis + (wl - tis) * ves;
        const out = v + (pla - v) * lum;
        (c === 0 ? R : c === 1 ? G : B)[o] = out;
      }
    }
  }

  // red cells in the stream
  for (let i = 0; i < NR; i++) if (st.rs[i] === 1 && st.ry[i] > -6) redCell(P, st.rx[i], st.ry[i], st.ra[i], st.rsz[i], st.rsh[i], 1);

  // fibrin: threads, links between their tips, then the red cells they hold
  for (let s = 0; s < NS; s++) {
    if (!st.ss[s]) continue;
    const o = s * 6, al = min(1, st.sal[s]) * 0.92;
    line(P, st.g[o], st.g[o + 1], st.g[o + 2], st.g[o + 3], 1.5, al, FIB);
    if (st.sg[s] > 0.5) line(P, st.g[o + 2], st.g[o + 3], st.g[o + 4], st.g[o + 5], 1.45, al, FIB);
    const q = st.slk[s];
    if (q >= 0 && st.sg[s] > 0.95 && st.sg[q] > 0.95) line(P, st.g[o + 4], st.g[o + 5], st.g[q * 6 + 4], st.g[q * 6 + 5], 1.0, 0.6 * min(al, st.sal[q]), FIB);
  }
  for (let i = 0; i < NR; i++) if (st.rs[i] === 2) redCell(P, st.rx[i], st.ry[i], st.ra[i], st.rsz[i], st.rsh[i], 1);

  // plug bodies, then the platelets that make them
  for (let side = 0; side < 2; side++) {
    const e = side ? st.pR : st.pL;
    for (let y = 0; y < H; y++) {
      const ex = e[y] - 0.9;
      if (ex < 0.3) continue;
      const base = side ? xr[y] : xl[y];
      const xa = side ? base - ex : base, xb = side ? base : base + ex;
      for (let x = max(0, floor(xa - 1)); x <= min(W - 1, floor(xb + 1)); x++) {
        const px = x + 0.5, a = cl((px - xa) / 0.9 + 0.5, 0, 1) * cl((xb - px) / 0.9 + 0.5, 0, 1) * 0.75, o = y * W + x;
        R[o] += (P[BOD] - R[o]) * a;
        G[o] += (P[BOD + 1] - G[o]) * a;
        B[o] += (P[BOD + 2] - B[o]) * a;
      }
    }
  }
  for (let j = 0; j < NB; j++) {
    if (!st.bs[j]) continue;
    const dis = st.bs[j] === 2 ? st.bf[j] : 1;
    blob(P, st.bx[j], st.by[j], st.brd[j] * (0.6 + 0.4 * dis), PLT, ACT, pow(st.ba[j], 0.8), dis);
  }
  // free platelets
  for (let i = 0; i < NF; i++) {
    if (!st.fs[i] || st.fy[i] < -2) continue;
    const k = max(st.fa[i], st.fr[i] * 0.5);
    blob(P, st.fx[i], st.fy[i], 1.4, PLT, ACT, k * 0.9, 1);
  }
  for (let o = 0; o < NPX; o++) display.setPixel(o % W, (o / W) | 0, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, B[o])));
}
