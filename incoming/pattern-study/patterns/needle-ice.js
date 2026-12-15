// ===== Patternflow pattern =====
// Title:   Needle Ice
// Family:  needleice
// Idea:    A cut through frozen ground at dawn where, night after night, ice needles grow up from the freezing front on water the soil draws up from below and lift a crumb of crust and pebbles on their tips, and every day the tops melt, the needles lean and fall and drop their crust to one side, so that the ground and the next night's needles are never the same.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: needle ice growth after Stirling Outcalt (1971, from memory), as a lumped rule; the picture, the weather and the crust are original, pattern round 282
// Round:   282
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Cold=0.5..3, Moisture=-1..1, Crust=-1..1
//
// Knob 1: Hue. Turns the whole picture once round the wheel: blue-white ice on brown earth under indigo sky at 0, lime ice on purple earth at 0.25, peach ice on teal earth at 0.5, back at 1. The ice stays the pale bright shape and the earth the dark one.
// Knob 2: Cold. 0.5 to 3, opening at 2. How hard the nights freeze: the low of a night is -(2.2 + 4.8 c) degrees times a random 0.55 to 1.35, c = (K - 0.5) / 2.5, and the day highs fall by up to 30 percent. Over 2400 s the needles averaged 20 LED at 0.5, 26 at the opening and 29 at 3.
// Knob 3: Moisture. -1 to 1, opening at 0. The water in the soil. At -1, 8 needles 4.2 LED wide with 2 threads, 18 LED long on average; at 0, 11 needles 3.2 wide, 4 threads, 26 LED; at 1, 14 needles 2.8 wide, 6 threads, 34 LED.
// Knob 4: Crust. -1 to 1, opening at 0.06. The weight of the crumb on the tips. At -1 a cap is 1.9 LED thick with 0.7 pebbles and the needles reach 31 LED and lean over in the thaw; at 1 a cap is 4.3 LED with 2.4 pebbles, growth is held to 22 percent of the free rate and they stay 15 LED.
//
// The model. Each of the 14 sites grows a needle at the freezing front at g = Cg q^0.8 S P / (1 + (L / Lc)^1.5) LED a second, q the degrees below zero, L the length, Cg 2.4. S is the water: the Moisture setting times a store in the soil that growth drains
// and rain refills, and the length term is the draw on it, so a long needle is fed less. P is the lift left once the crust is paid for, 1 - weight / (0.55 + 0.42 q), never below 0.22. In a thaw the top melts at 0.8 LED a second a degree. Each night's ice
// is its own stack added at the base, so the oldest ice is at the top and goes first, and a dust band marks where a night ended. A lumped rule in the spirit of Outcalt's needle ice model, not his equations. Added for the picture: the sky and its clouds,
// the damp patches, the 0 degree line and the water climbing to it, the lean, the crust sliding off and landing as crumb and pebbles that the next needles pick up, the threads, and 2 LED floors on every band and line. Days run 24 to 36 s on random highs, lows, cloud and rain.

const W = 64, H = 128, G0 = 88, NS = 14, NT = 6, NSEG = 6;
const { floor, ceil, exp, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();
const mx = (a, b, t) => a + (b - a) * t;

// a lattice of soft values, each node swinging on two sines whose periods never line up
function lattice(n, p0, p1) {
  const L = [];
  for (let i = 0; i < n; i++) L.push([TAU / rnd(p0, p1), rnd(0, TAU), TAU / rnd(p0, p1) / 1.37, rnd(0, TAU)]);
  L.v = new Float32Array(n);
  return L;
}
function tick(L, t) {
  for (let i = 0; i < L.length; i++) L.v[i] = 0.62 * sin(L[i][0] * t + L[i][1]) + 0.38 * sin(L[i][2] * t + L[i][3]);
}
// the lattice at (fx, fy), wrapped
function bil(v, nx, ny, fx, fy) {
  const ix = floor(fx), iy = floor(fy), ax = sm(0, 1, fx - ix), ay = sm(0, 1, fy - iy);
  const i0 = ((ix % nx) + nx) % nx, i1 = (i0 + 1) % nx, j0 = ((iy % ny) + ny) % ny, j1 = (j0 + 1) % ny;
  return mx(mx(v[j0 * nx + i0], v[j0 * nx + i1], ax), mx(v[j1 * nx + i0], v[j1 * nx + i1], ax), ay);
}

// ---- constants
const DT = 1 / 30;       // model step
const CG = 2.4;          // growth, LED a second for each degree^0.8
const LC = 30;           // length at which the draw on water has cut growth to 0.35
const KM = 0.8;          // melt, LED a second a degree
const CN = 8, CM = 17, CX = 14, CY = 6;   // the cloud lattice, nodes across and down and their spacing in LED, wide and flat like stratus
const DN = 8, DM = 7, DS = 12;            // the damp patches of the earth, the same way

const ICE0 = [0.56, 0.84, 0.96], ICE1 = [0.93, 0.98, 1.0];     // clear young ice, white old ice
const DUST = [0.42, 0.32, 0.25], CAP = [0.27, 0.17, 0.11], CAPT = [0.40, 0.27, 0.17], PEB = [0.68, 0.62, 0.54];

export function setup(params) {
  const S = {
    t: 0, first: true, k: null, acc: 0, aph: Math.random(),
    th: 0, phi: 0.5, hu: 0, hdur: 14, days: 0, cloud: 0.3, rain: 0, rainOn: false,
    e0: { hot: false, r: 0.5, cl: 0.3, tn: 0, br: 0 }, e1: { hot: true, r: 0.5, cl: 0.3, tn: 0.4, br: -0.3 }, tn: 0, br: 0,
    ms: 0.8, fd: 6, fa: 0, rate: 0, wet: 1,
    cols: [], thr: [], gh: new Float32Array(W), stones: [], fall: [],
    fb: new Float32Array(W * H * 3), sky: new Float32Array(H * 3), gn: new Float32Array(W * H),
    cxs: new Float32Array(H + 2), ma: 0.3, gain: 1,
    cp: [rnd(0, TAU), rnd(0, TAU)],
    cl: lattice(CN * CM, 6, 14), dm: lattice(DN * DM, 10, 24), cn: new Float32Array(W * G0), dn: new Float32Array(W * (H - G0)),
  };
  for (let i = 0; i < NS; i++) {
    const xs = (i + 0.5) * W / NS;
    S.cols.push({
      xs, x: xs + rnd(-0.7, 0.7), pr: 0, w: 3, wr: rnd(0.88, 1.15), L: 0, segs: [], frozen: false,
      dir: Math.random() < 0.5 ? -1 : 1, capth: 2, capr: rnd(0.85, 1.2), nf: 1, mf: 1, to: 0, room: 1, lcf: rnd(0.6, 1.4), capoff: 0, peb: [], rate: 0, ph: rnd(0, TAU), cw: 5,
    });
  }
  for (let j = 0; j < NT; j++) {
    S.thr.push({ x: (j + 0.5) * (W / NT) + rnd(-2, 2), L: 0, sl: (j % 2 ? 1 : -1) * rnd(0.12, 0.28), gf: rnd(0.3, 0.6), nf: 1, pr: 0, frozen: false });
  }
  // grain of the earth: two octaves of smooth value noise, coarse enough that no LED stands alone
  const g1 = Float32Array.from({ length: 17 * 33 }, () => Math.random() * 2 - 1), g2 = Float32Array.from({ length: 8 * 15 }, () => Math.random() * 2 - 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) S.gn[y * W + x] = 0.6 * bil(g1, 17, 33, x / 4, y / 4) + 0.4 * bil(g2, 8, 15, x / 9, y / 9);
  for (const c of S.cols) newCap(c, 0.5);
  params.s = S;
}

// ---- model
function extVal(e, c) {
  return e.hot ? (-0.5 + 6.5 * e.r) * (1 - 0.3 * e.cl) * (1 - 0.3 * c) : -(2.2 + 4.8 * c) * (0.55 + 0.8 * e.r) * (1 - 0.4 * e.cl);
}

function nextHalf(S) {
  S.hu -= 1;
  S.e0 = S.e1;
  const hot = !S.e0.hot;
  S.e1 = { hot, r: Math.random(), cl: cl(rnd(-0.2, 1.0), 0, 1), tn: rnd(-1, 1), br: rnd(-1, 1) };
  S.hdur = rnd(12, 18);
  if (!hot) S.days++;
  S.rainOn = hot && Math.random() < 0.28;
  if (S.rainOn) S.e1.cl = max(S.e1.cl, 0.85);
  for (const c of S.cols) c.to = rnd(-1.3, 1.3);
  if (hot) { const ph = rnd(0, TAU); for (const c of S.cols) c.dir = sin(c.xs * 0.11 + ph) > 0 ? 1 : -1; }
  if (hot && Math.random() < 0.7) S.aph = (S.aph + rnd(0.12, 0.3)) % 1;
}

function newCap(c, k) {
  c.peb.length = 0;
  for (let i = 0; i < 3; i++) c.peb.push({ o: rnd(-1, 1), s: Math.random() < 0.3 + 0.5 * k ? 3 : 2, v: (i + rnd(0.1, 0.9)) / 3, sh: rnd(0.8, 1.15), vo: rnd(0, 1) });
}

function openSeg(c) {
  const n = c.segs.length;
  if (n && c.segs[n - 1].len < 4) return;
  for (const s of c.segs) s.age++;
  c.segs.push({ len: 0.01, sl: 0, lr: rnd(0.7, 1.3), dust: rnd(0.45, 1), age: 0 });
  if (c.segs.length > NSEG) { c.segs[1].len += c.segs[0].len; c.segs.shift(); }
}

function surfAt(S, x) {
  const i = cl(floor(x), 0, W - 1), j = min(W - 1, i + 1), f = cl(x - i, 0, 1);
  return G0 - mx(S.gh[i], S.gh[j], f);
}

function dropCap(S, c, x) {
  const sg = c.cw * 0.5 + 1;
  const amp = c.capth * 0.55 * c.pr;
  for (let i = 0; i < W; i++) { const d = (i + 0.5 - x) / sg; S.gh[i] = min(4.5, S.gh[i] + amp * exp(-d * d)); }
}

function stepSim(S) {
  const K = S.k;
  const cc = cl((K[1] - 0.5) / 2.5, 0, 1), m = cl(0.5 + 0.5 * K[2], 0, 1), kk = cl(0.5 + 0.5 * K[3], 0, 1);
  S.t += DT;
  S.hu += DT / S.hdur;
  if (S.hu >= 1) nextHalf(S);
  const u = S.hu, a = extVal(S.e0, cc), b = extVal(S.e1, cc);
  const th = (S.th = a + (b - a) * (1 - cos(PI * u)) * 0.5);
  S.phi = (S.e1.hot ? 0 : 0.5) + 0.5 * u;
  S.rain = S.rainOn ? sin(PI * u) * sin(PI * u) : 0;
  S.cloud = max(mx(S.e0.cl, S.e1.cl, sm(0, 1, u)), S.rain * 0.9);
  S.tn = mx(S.e0.tn, S.e1.tn, sm(0, 1, u)); S.br = mx(S.e0.br, S.e1.br, sm(0, 1, u));
  S.sun = sm(0.03, 0.2, S.phi) * (1 - sm(0.7, 0.86, S.phi));
  tick(S.cl, S.t); tick(S.dm, S.t);
  const q = max(0, -th), hot = max(0, th);
  const qg = pow(min(q, 7), 0.8) + 0.9 * min(1, q);
  S.ms = cl(S.ms + ((1 - S.ms) * (0.02 + 0.9 * S.rain) - 0.012 * S.rate) * DT, 0.12, 1);
  S.wet = cl(0.45 + 0.7 * S.ms * (0.4 + 0.6 * m), 0.4, 1.15);
  // the 0 degree line sinks with the cold
  S.fd = cl(S.fd + (q > 0 ? 1.4 * pow(q, 0.6) / (1 + S.fd / 9) : -(0.7 + 1.1 * hot)) * DT, 0, 22);
  S.fa = cl(S.fd / 3, 0, 1);
  const supply = (0.4 + 0.6 * pow(m, 0.9)) * (0.45 + 0.55 * S.ms);
  const wc = 0.08 + 1.7 * pow(kk, 2.2), pv = 0.28 + 0.72 * kk;
  const lc = LC + 12 * m;
  const nAct = floor(8.5 + 6 * m);
  const cols = S.cols, on = (j) => floor((j + 1) * nAct / NS + S.aph) > floor(j * nAct / NS + S.aph);   // which sites stand: nAct of them, evenly spread
  let tot = 0, nn = 0;
  for (let i = 0; i < NS; i++) {
    const c = cols[i], act = on(i);
    const thc = th + c.to, qc = max(0, -thc), hotc = max(0, thc);
    const qe = pow(min(qc, 7), 0.8) + 1.7 * min(1, qc), press = max(0.22, 1 - wc / (0.55 + 0.42 * qc));
    let dmin = 99;
    for (let j = i - 1; j >= 0; j--) if (on(j)) { dmin = min(dmin, c.x - cols[j].x); break; }
    for (let j = i + 1; j < NS; j++) if (on(j)) { dmin = min(dmin, cols[j].x - c.x); break; }
    const wb = 2.9 + 1.5 * (1 - m) + 0.9 * kk;
    const wt = min(wb * c.wr, 5.6, max(2.6, dmin - 1.2));
    c.w += (wt - c.w) * (1 - exp(-DT / 1.0));
    c.cw = min(c.w + 2.2, max(c.w + 0.6, dmin - 0.5));
    c.room = cl((dmin - 2.5) / 4, 0.4, 1);
    c.capth = 1.9 + 2.3 * kk * c.capr;
    if (act) {
      if (c.pr < 0.02 && c.L === 0) { c.capoff = 0; newCap(c, kk); }
      c.pr = min(1, c.pr + DT / 0.7);
    } else if (c.L > 0) {
      // a site that stands down thaws away at once
      meltTop(c, 20 * DT);
      c.pr = max(0.3, c.pr);
    } else {
      if (c.pr > 0.02) { if (c.pr >= 0.99) dropCap(S, c, c.x + c.capoff); c.pr = max(0, c.pr - DT / 1.2); } else c.pr = 0;
    }
    if (c.pr <= 0) { c.rate = 0; continue; }
    const wasL = c.L;
    if (act) {
      if (!c.frozen && thc < -0.15) { c.frozen = true; c.nf = rnd(0.3, 1.7); openSeg(c); pickUp(S, c); }
      else if (c.frozen && thc > 0.1) { c.frozen = false; c.mf = rnd(0.4, 1.8); }
    }
    let g = 0;
    if (c.frozen && act && c.segs.length) {
      const L = c.L;
      g = L > 32 + 22 * (c.lcf - 0.6) / 0.8 ? 0 : CG * qe * c.nf * supply * press / (1 + pow(L / (lc * c.lcf), 1.5));
      c.segs[c.segs.length - 1].len += g * DT;
    }
    c.rate += (g - c.rate) * (1 - exp(-DT / 0.4));
    tot += c.rate; nn++;
    // melt from the top, lean, and the crust slipping aside
    if (hotc <= 0 && c.L > 0) meltTop(c, 0.16 * S.sun * c.mf * DT);
    if (c.frozen) c.capoff *= 1 - 0.8 * DT;
    if (hotc > 0 && c.L > 0) {
      const mm = KM * (0.55 + 0.7 * cc) * hotc * (1 + 0.6 * S.rain) * c.mf * DT * (0.2 + 0.8 * sm(0, 9, c.L));
      meltTop(c, mm);
      for (const s of c.segs) s.sl = cl(s.sl + c.dir * s.lr * hotc * DT * 0.0055 * (1.35 - 0.9 * kk), -0.17 * c.room, 0.17 * c.room);
      if (c.L < 18) {
        c.capoff = cl(c.capoff + c.dir * hotc * DT * 0.35 * (1.35 - 0.9 * kk), -3, 3);
        for (const p of c.peb) {
          if (p.v < pv) p.o += c.dir * (0.4 + p.vo) * hotc * DT * 0.35;
        }
      }
    }
    c.L = 0; for (const s of c.segs) c.L += s.len;
    // thaw ended with a stub: fold it into the stack behind
    if (!c.frozen && c.segs.length > 1 && c.segs[c.segs.length - 1].len < 4) { c.segs[c.segs.length - 2].len += c.segs[c.segs.length - 1].len; c.segs.pop(); }
    // pebbles slide off and fall
    for (let i2 = c.peb.length - 1; i2 >= 0; i2--) {
      const p = c.peb[i2];
      if (abs(p.o) > 1.15 && c.L < 18 && hotc > 0) {
        if (p.v < pv) {
          const top = surfAt(S, c.x) - c.L - c.capth;
          S.fall.push({ x: c.x + c.capoff + p.o * (c.cw * 0.5 - p.s * 0.5), y: top - 2, vy: 0, s: p.s, sh: p.sh });
        }
        c.peb.splice(i2, 1);
      }
    }
    if (wasL > 0 && c.L <= 0.01 && c.segs.length === 0) {
      // the needle is gone: its crust lands where it slid to
      dropCap(S, c, c.x + c.capoff);
      c.x = cl(c.x + c.capoff * 0.8 + rnd(-0.5, 0.5), c.xs - 2.2, c.xs + 2.2);
      c.capoff = 0;
      if (Math.random() < 0.5) c.wr = rnd(0.88, 1.15);
      if (Math.random() < 0.5) c.dir = -c.dir;
      if (c.peb.length < 3) newCap(c, kk);
    }
  }
  S.rate += ((nn ? tot / nn : 0) - S.rate) * (1 - exp(-DT / 1.0));
  // threads between the needles
  const nT = floor(2.5 + 4 * m), thr = S.thr;
  for (let j = 0; j < NT; j++) {
    const h = thr[j], on = j < nT;
    if (on) h.pr = min(1, h.pr + DT / 1.5); else h.pr = max(0, h.pr - DT / 1.5);
    if (th < -0.15) { if (!h.frozen) h.nf = rnd(0.4, 1.4); h.frozen = true; } else if (th > 0.1) h.frozen = false;
    if (h.frozen && on && h.L < 30) h.L += CG * qg * h.gf * h.nf * (0.3 + 0.7 * pow(m, 0.9)) * (0.45 + 0.55 * S.ms) / (1 + pow(h.L / 12, 1.5)) * DT;
    if (hot > 0) h.L = max(0, h.L - KM * 1.4 * hot * DT);
    if (!on) h.L = max(0, h.L - 12 * DT);
  }
  // crumb on the ground eases and the fallen pebbles land
  for (let i = 0; i < W; i++) S.gh[i] *= 1 - 0.006 * DT * 4;
  for (let i = S.fall.length - 1; i >= 0; i--) {
    const f = S.fall[i];
    f.vy += 70 * DT; f.y += f.vy * DT;
    if (f.y >= surfAt(S, f.x) - 1.5) {
      S.fall.splice(i, 1);
      S.stones.push({ x: f.x, s: f.s, sh: f.sh });
      if (S.stones.length > 14) S.stones.shift();
    }
  }
}

function meltTop(c, mm) {
  const segs = c.segs;
  while (mm > 0 && segs.length) {
    const s = segs[0];
    if (s.len > mm) { s.len -= mm; mm = 0; } else { mm -= s.len; segs.shift(); }
  }
}

// a needle that starts a night takes up stones lying within reach
function pickUp(S, c) {
  for (let i = S.stones.length - 1; i >= 0 && c.peb.length < 3; i--) {
    const s = S.stones[i];
    if (abs(s.x - c.x) < 4.5) { c.peb.push({ o: cl(s.x - c.x, -1.5, 1.5), s: s.s, v: rnd(0, 0.6), sh: s.sh, vo: rnd(0, 1) }); S.stones.splice(i, 1); }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.25);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  if (S.first) {
    S.first = false;
    // some days first, stopped at a dawn with needles standing
    for (let n = 0; n < 21000; n++) {
      stepSim(S);
      if (S.days >= 6 && S.phi > 0.05 && S.phi < 0.12 && S.th < 0 && (n > 5400 || S.cols.reduce((a, c) => a + c.L, 0) > 180)) break;
    }
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

// ---- the picture
function put(F, x, y, r, g, b, a) {
  if (a <= 0 || x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  F[i] += (r - F[i]) * a; F[i + 1] += (g - F[i + 1]) * a; F[i + 2] += (b - F[i + 2]) * a;
}

function pebble(F, x, y, s, sh, hl, a) {
  for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < s; xx++) {
    const l = sh * (yy === 0 && xx < s - 1 ? hl : 1);
    put(F, x + xx, y + yy, PEB[0] * l, PEB[1] * l, PEB[2] * l, a);
  }
}

function skyRows(S) {
  const phi = S.phi;
  const D = sm(0.03, 0.2, phi) * (1 - sm(0.7, 0.86, phi));
  const dawn = exp(-((phi - 0.07) / 0.07) * ((phi - 0.07) / 0.07)) + 0.8 * exp(-((phi + 0.05) / 0.07) * ((phi + 0.05) / 0.07));
  const cld = S.cloud;
  const top = [mx(0.11, 0.17, D), mx(0.13, 0.24, D), mx(0.27, 0.40, D)];
  const hor = [mx(0.20, 0.40, D), mx(0.23, 0.45, D), mx(0.36, 0.54, D)];
  for (let y = 0; y < H; y++) {
    const ty = pow(cl(y / (G0 - 10), 0, 1), 1.25), tg = ty * ty;
    let r = mx(top[0], hor[0], ty) + dawn * 0.62 * tg, g = mx(top[1], hor[1], ty) + dawn * 0.34 * tg, b = mx(top[2], hor[2], ty) + dawn * 0.1 * tg;
    const l = 0.3 * r + 0.59 * g + 0.11 * b + 0.03, o = cld * 0.5;
    r = mx(r, l, o); g = mx(g, l, o); b = mx(b, l * 1.08, o);
    const dk = (1 - 0.2 * cld) * (1 + 0.14 * S.br);
    S.sky[y * 3] = r * dk * (1 + 0.16 * S.tn); S.sky[y * 3 + 1] = g * dk; S.sky[y * 3 + 2] = b * dk * (1 - 0.16 * S.tn);
  }
  return { dawn };
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const F = S.fb, t = S.t, K = S.k;
  const pv = 0.28 + 0.72 * cl(0.5 + 0.5 * K[3], 0, 1);
  const { dawn } = skyRows(S);
  const cld = S.cloud, wet = S.wet, cp = S.cp;
  const cn = S.cn, dn = S.dn;
  for (let y = 0; y < G0; y++) {
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5 + 0.18 * y) / CX, fy = (y + 0.5) / CY;
      cn[y * W + x] = bil(S.cl.v, CN, CM, fx, fy);
    }
  }
  for (let y = 0; y < H - G0; y++) for (let x = 0; x < W; x++) dn[y * W + x] = bil(S.dm.v, DN, DM, (x + 0.5) / DS, (y + 0.5) / DS);
  // sky, earth, the 0 degree line
  const yfBase = G0 + 3 + S.fd;
  for (let x = 0; x < W; x++) {
    const ys = G0 - S.gh[x];
    const yf = yfBase + 1.5 * sin(x * 0.19 + cp[0]) + 0.8 * sin(x * 0.43 + cp[1] + t * 0.05);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 3, yc = y + 0.5;
      const cs = cl(y + 1 - ys, 0, 1);          // how much of this row is earth
      let r = 0, g = 0, b = 0;
      if (cs < 1) {
        const nz = y < G0 ? cn[y * W + x] : 0, A = 0.6 + 0.8 * cld, v = 1 + 0.46 * A * nz, wm = nz > 0 ? nz * A * (0.4 + dawn) : 0;
        r = S.sky[y * 3] * v + 0.07 * wm; g = S.sky[y * 3 + 1] * v + 0.035 * wm; b = S.sky[y * 3 + 2] * v + 0.005 * wm;
      }
      if (cs > 0) {
        const gn = S.gn[y * W + x], ds = yc - ys;
        const fz = sm(yf + 1.5, yf - 1.5, yc);
        const st = 0.06 * sin(y * 0.43 + 0.8 * gn) + 0.05 * sin(y * 0.19 + 2 * gn);
        const dmp = dn[max(0, y - G0) * W + x];
        const dk = (1 - 0.06 * cl(ds / 40, 0, 1)) * (1 + 0.2 * gn + st + 0.34 * dmp) * wet;
        let er = mx(0.35, 0.33, fz), eg = mx(0.23, 0.265, fz), eb = mx(0.17, 0.23, fz);
        const top = 1 + 0.35 * exp(-ds / 1.8);
        er = er * dk * top; eg = eg * dk * top; eb = eb * dk * top;
        const fg = S.fa * 0.32 * exp(-((yc - yf) / 1.7) * ((yc - yf) / 1.7));
        er += 0.42 * fg; eg += 0.78 * fg; eb += 0.9 * fg;
        r = mx(r, er, cs); g = mx(g, eg, cs); b = mx(b, eb, cs);
      }
      F[i] = r; F[i + 1] = g; F[i + 2] = b;
    }
  }
  // water climbing through the earth to the base of each needle
  for (const c of S.cols) {
    if (c.pr < 0.3) continue;
    const a0 = (0.08 + 0.55 * cl(c.rate / 3, 0, 1)) * wet * c.pr;
    const ys = surfAt(S, c.x);
    for (let y = floor(ys); y < min(H, floor(ys) + 34); y++) {
      const ds = y + 0.5 - ys, fall = 1 - ds / 34;
      if (fall <= 0) continue;
      const pulse = 0.55 + 0.45 * sin(ds * 0.55 - t * 7 + c.ph);
      for (let px = floor(c.x - 3); px <= ceil(c.x + 3); px++) {
        const dx = (px + 0.5 - c.x) / 1.3, gx = exp(-dx * dx);
        put(F, px, y, 0.24, 0.45, 0.60, a0 * gx * fall * pulse);
      }
    }
  }
  for (let j = 0; j < NT; j++) {
    const h = S.thr[j];
    if (h.pr < 0.05 || h.L < 2.5) continue;
    const yb = surfAt(S, h.x), top = yb - h.L, hw = 1.25 * sqrt(1 + h.sl * h.sl);
    for (let y = max(0, floor(top)); y < ceil(yb); y++) {
      const hh = yb - (y + 0.5), cy = min(yb, y + 1) - max(top, y);
      if (cy <= 0) continue;
      const xc = h.x + h.sl * hh, fade = sm(top, top + 3, y + 0.5);
      for (let px = floor(xc - hw - 1); px <= ceil(xc + hw + 1); px++) {
        const cov = cl(hw - abs(px + 0.5 - xc) + 0.5, 0, 1);
        put(F, px, y, 0.58, 0.84, 0.95, 0.42 * cov * cy * h.pr * (0.45 + 0.55 * fade));
      }
    }
  }
  const cxs = S.cxs;
  for (let i = 0; i < NS; i++) {
    const c = S.cols[i];
    if (c.pr < 0.02) continue;
    const yb = surfAt(S, c.x), L = c.L, top = yb - L, hw = c.w * 0.5;
    const segs = c.segs, n = segs.length;
    // centre line, from the base up through the stack
    let xc = c.x, hb = 0, si = n - 1, xTop = c.x;
    if (L > 0.05) {
      for (let y = min(H - 1, floor(yb)); y >= max(0, floor(top) - 1); y--) {
        const hh = yb - (y + 0.5);
        while (si > 0 && hh > hb + segs[si].len) { xc += segs[si].sl * segs[si].len; hb += segs[si].len; si--; }
        cxs[y] = xc + (si >= 0 && segs[si] ? segs[si].sl * (hh - hb) : 0);
      }
      for (let q = n - 1; q >= 0; q--) xTop += segs[q].sl * segs[q].len;
      // dust bands lie at the boundaries, counted from the top (oldest first)
      let cum = 0;
      const bnd = [];
      for (let q = 0; q < n - 1; q++) { cum += segs[q].len; bnd.push(cum, segs[q + 1].dust); }
      for (let y = max(0, floor(top)); y <= min(H - 1, floor(yb)); y++) {
        const yc = y + 0.5, cy = min(yb, y + 1) - max(top, y);
        if (cy <= 0) continue;
        const d = yc - top, hh = yb - yc;
        let q = 0, acc = 0;
        while (q < n - 1 && d > acc + segs[q].len) { acc += segs[q].len; q++; }
        const ring = 0.5 + 0.5 * sin(TAU * (d - acc) / 6.5 + segs[q].lr * 9);
        const ageT = cl(0.3 + 0.55 * (1 - exp(-0.6 * segs[q].age)) + 0.75 * (ring - 0.5), 0, 1);
        const wob = 1 + 0.07 * sin(yc * 0.33 + i * 1.7 + segs[q].lr * 5);
        const hwr = hw * wob;
        let ir = mx(ICE0[0], ICE1[0], ageT), ig = mx(ICE0[1], ICE1[1], ageT), ib = mx(ICE0[2], ICE1[2], ageT);
        // growing ice at the base glows
        const gl = exp(-hh / 3.2) * cl(c.rate / 2.5, 0, 1);
        ir = mx(ir, 0.9, gl * 0.7); ig = mx(ig, 0.99, gl * 0.7); ib = mx(ib, 1.0, gl * 0.7);
        let da = 0;
        for (let bq = 0; bq < bnd.length; bq += 2) da = max(da, bnd[bq + 1] * cl(1.5 - abs(d - bnd[bq]), 0, 1));
        const so = 3 + ((segs[q].lr * 13.7) % 1) * 7;
        if (so < segs[q].len - 3) da = max(da, 0.5 * segs[q].dust * cl(1.5 - abs(d - acc - so), 0, 1));
        const ax = cxs[y];
        const x0 = floor(ax - hwr - 1), x1 = ceil(ax + hwr + 1);
        for (let px = x0; px <= x1; px++) {
          const dx = px + 0.5 - ax, cov = cl(hwr - abs(dx) + 0.5, 0, 1);
          if (cov <= 0) continue;
          const u = dx / hwr, sh = 0.74 + 0.26 * (1 - u * u);
          let r = ir * sh, g = ig * sh, b = ib * sh;
          if (da > 0) { r = mx(r, DUST[0], da * 0.88); g = mx(g, DUST[1], da * 0.88); b = mx(b, DUST[2], da * 0.88); }
          put(F, px, y, r, g, b, (0.86 - 0.06 * ageT) * cov * cy * min(1, c.pr * 1.4));
        }
      }
    }
    // the cap and what rides on it
    const capx = (L > 0.05 ? xTop : c.x) + c.capoff, cw = c.cw, th = c.capth, a = min(1, c.pr * 1.3);
    const ct = top - th + min(L, max(0, abs(c.capoff) - 0.35 * c.w) * 1.6);
    const cx0 = Math.round(capx - cw * 0.5), cx1 = Math.round(capx + cw * 0.5), cy0 = Math.round(ct), cy1 = max(cy0 + 2, Math.round(ct + th));
    for (let yy = cy0; yy < cy1; yy++) for (let xx = cx0; xx < cx1; xx++) { const k2 = yy === cy0 ? CAPT : CAP; put(F, xx, yy, k2[0], k2[1], k2[2], 0.96 * a); }
    for (const p of c.peb) {
      if (!(p.v < pv)) continue;
      const px = capx + p.o * (cw * 0.5 - p.s * 0.5);
      pebble(F, floor(px - p.s * 0.5 + 0.5), cy0 - 2, p.s, p.sh, 1.22, 0.95 * a);
    }
  }
  // pebbles on the ground and falling
  for (const s of S.stones) {
    pebble(F, floor(s.x - s.s * 0.5 + 0.5), floor(surfAt(S, s.x) + 0.5) - 2, s.s, s.sh * 0.92, 1.3, 0.95);
  }
  for (const f of S.fall) {
    pebble(F, floor(f.x - f.s * 0.5 + 0.5), floor(f.y + 0.5), f.s, f.sh, 1, 0.95);
  }
  const ang = K[0] * TAU, ca = cos(ang), sa = sin(ang), g0 = S.gain;
  let acc = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const r = F[i], g = F[i + 1], b = F[i + 2];
      const Y = 0.299 * r + 0.587 * g + 0.114 * b, I0 = 0.596 * r - 0.274 * g - 0.322 * b, Q0 = 0.211 * r - 0.523 * g + 0.312 * b;
      const I = I0 * ca - Q0 * sa, Q = I0 * sa + Q0 * ca;
      let R = (Y + 0.956 * I + 0.621 * Q) * g0, G = (Y - 0.272 * I - 0.647 * Q) * g0, B = (Y - 1.106 * I + 1.703 * Q) * g0;
      R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      acc += R + G + B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
  S.ma += (acc / (W * H * 3) / g0 - S.ma) * 0.03;
  S.gain = cl(pow(0.3 / S.ma, 0.5), 0.8, 1.25);   // the mean is held
}
