// ===== Patternflow pattern =====
// Title:   Spreading Depolarization
// Family:  spreadingdepolarization
// Idea:    A folded sheet of tissue, plum bands eight LEDs wide held apart by dark grooves with gaps and narrow necks in them, on which random insults launch slow pink ridges that run along the bands, stall at necks when the tissue is not excitable enough, split at bridges, meet head on and vanish, and leave behind a violet wake that fades back to plum as the tissue recovers, so that the next ridge can pass.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: cortical spreading depression, now called spreading depolarization, the slow wave behind migraine aura: Aristides Leao saw it in rabbit cortex in 1944 as a silence of the EEG that crept across the surface at a few millimetres a minute, and Milton Lauritzen and others tied the migraine aura to it in the decades after (names and dates from memory); here it is an excitable medium of the FitzHugh and Nagumo kind (1961, 1962), a cubic activator for the potassium and the depolarization with a slow inhibitor for the refractory wake, written in the form Dwight Barkley gave it in 1991, and it runs on a folded sheet where the diffusion is cut at every groove, so fronts stall at necks, split at bridges and annihilate head on
// Round:   315
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.8..4, Excitability=-1..1, Insults=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel with its brightness kept. At 0 the tissue is plum, the wake violet, the ridge pink-magenta and its core pale rose.
// Knob 2: Pace. 0.8 to 4, opening at 2. The time scale of the whole process, ridges, wakes and insults together. On an open band a ridge runs about 1.7 LEDs a second at 0.8, 3.2 at 2 and 5 at 4, and the wake takes as much longer or shorter to fade.
// Knob 3: Excitability. -1 to 1, opening at 0. How easily the tissue fires and how soon it can fire again. At -1 a ridge dies within a few dozen LEDs, at the first neck or the first weak patch, and the wake stays deaf for half a minute; at 0 it runs the length of a band and splits at some of the bridges; at 1 it goes through nearly every bridge, the pulses grow long enough to fill much of the sheet at once and the wake clears in ten seconds.
// Knob 4: Insults. 0 to 1, opening at 0.06. How often a new insult is dropped on tissue that has recovered. At 0 about one every five seconds when there is room, and the sheet rests plum between ridges; at 1 about four a second, wherever the tissue allows, and the sheet is mostly wake with ridges threading through it.

const W = 64, H = 128, N = W * H;
const PW = W + 2, NP = PW * (H + 2);
const { floor, abs, exp, sqrt, sin, cos, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- the medium ------------------------------------------------------------------
// du/dt = D lap(u) + KR u (1 - u) (u - th),   th = th0 + GAM v      (u: depolarization, 0 rested and 1 firing)
// dv/dt = KA u (1 - v) - kd v                                         (v: the slow inhibitor, the wake)
// Units are model seconds and LEDs. A ridge runs at sqrt(D KR / 2) (1 - 2 th) LEDs a model second.
const D = 4, KR = 12, GAM = 2, KA = 0.12;
const DT = 0.03;                // one explicit step, model seconds (D DT stays under a quarter)
const HOLD = 1.2;               // an insult is held at full firing for this long, model seconds
const PRE = 6;                  // seconds, times the pace, run before the first frame

// ---- palette, in RGB, turned round the wheel by Hue ------------------------------
const PAL = {
  baseA: [112, 54, 92],         // plum
  baseB: [76, 62, 122],         // indigo plum
  wake: [92, 80, 184],          // blue violet
  wakeB: [128, 70, 172],        // the wake where the tissue has drifted warm
  glow: [124, 100, 198],        // the same violet where it is still firing
  glowB: [156, 94, 190],
  front: [196, 64, 150],        // pink-magenta, the one accent
  rose: [202, 156, 170],        // pale rose on the core of a ridge
  groove: [26, 10, 36],         // the fold, nearly black
};
const KEYS = Object.keys(PAL);
const P = {};
for (const k of KEYS) P[k] = new Float32Array(3);
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  const m00 = a + 0.956 * ri0 + 0.621 * rq0, m01 = b + 0.956 * ri1 + 0.621 * rq1, m02 = d + 0.956 * ri2 + 0.621 * rq2;
  const m10 = a - 0.272 * ri0 - 0.647 * rq0, m11 = b - 0.272 * ri1 - 0.647 * rq1, m12 = d - 0.272 * ri2 - 0.647 * rq2;
  const m20 = a - 1.106 * ri0 + 1.703 * rq0, m21 = b - 1.106 * ri1 + 1.703 * rq1, m22 = d - 1.106 * ri2 + 1.703 * rq2;
  for (const k of KEYS) {
    const [r, g, bl] = PAL[k];
    const o = P[k];
    o[0] = cl(m00 * r + m01 * g + m02 * bl, 0, 255);
    o[1] = cl(m10 * r + m11 * g + m12 * bl, 0, 255);
    o[2] = cl(m20 * r + m21 * g + m22 * bl, 0, 255);
  }
}

// ---- smooth fields from a few plane waves ------------------------------------------
// n plane waves of wavelength between lo and hi, each with its own direction and phase and, when slow is given as a
// range of periods in seconds, its own period
function waves(n, lo, hi, slow) {
  const f = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = TAU * Math.random(), l = lo + (hi - lo) * Math.random();
    f[i * 4] = (cos(a) * TAU) / l;
    f[i * 4 + 1] = (sin(a) * TAU) / l;
    f[i * 4 + 2] = TAU * Math.random();
    f[i * 4 + 3] = slow ? (TAU / (slow[0] + (slow[1] - slow[0]) * Math.random())) * (Math.random() < 0.5 ? -1 : 1) : 0;
  }
  return f;
}
function evalWaves(f, x, y, t) {
  let s = 0;
  const n = f.length / 4;
  for (let i = 0; i < n; i++) s += sin(f[i * 4] * x + f[i * 4 + 1] * y + f[i * 4 + 2] + f[i * 4 + 3] * t);
  return s / sqrt(n / 2);
}

// Label the tissue, and where a piece is cut off from the largest, open a bridge three LEDs wide across the groove
// between the two pieces that lie closest; pieces too small to matter are filled in.
function joinPieces(mk) {
  const lab = new Int32Array(NP).fill(-1);
  const stack = new Int32Array(NP);
  const sizes = [];
  for (let i0 = 0; i0 < NP; i0++) {
    if (!mk[i0] || lab[i0] >= 0) continue;
    let sp = 0, cnt = 0;
    const id = sizes.length;
    stack[sp++] = i0;
    lab[i0] = id;
    while (sp) {
      const i = stack[--sp];
      cnt++;
      for (const j of [i - 1, i + 1, i - PW, i + PW]) if (mk[j] && lab[j] < 0) { lab[j] = id; stack[sp++] = j; }
    }
    sizes.push(cnt);
  }
  for (let i = 0; i < NP; i++) if (mk[i] && sizes[lab[i]] < 60) mk[i] = 0;
  // places where a groove two to four LEDs wide has a different piece on each side
  const cand = new Map();
  for (let y = 3; y <= H - 2; y++) {
    for (let x = 3; x <= W - 2; x++) {
      const i = y * PW + x;
      if (mk[i]) continue;
      for (const ax of [1, PW]) {
        let l1 = -1, l2 = -1;
        for (let s = 1; s <= 3; s++) { const j = i - ax * s; if (mk[j]) { l1 = lab[j]; break; } }
        for (let s = 1; s <= 3; s++) { const j = i + ax * s; if (mk[j]) { l2 = lab[j]; break; } }
        if (l1 < 0 || l2 < 0 || l1 === l2 || sizes[l1] < 60 || sizes[l2] < 60) continue;
        const key = l1 < l2 ? l1 * 4096 + l2 : l2 * 4096 + l1;
        let e = cand.get(key);
        if (!e) { e = { n: 0, pick: [] }; cand.set(key, e); }
        e.n++;
        if (e.pick.length < 8) e.pick.push(i * 2 + (ax === 1 ? 0 : 1));
        else if (Math.random() < 8 / e.n) e.pick[(Math.random() * 8) | 0] = i * 2 + (ax === 1 ? 0 : 1);
      }
    }
  }
  const par = new Int32Array(sizes.length);
  for (let c = 0; c < par.length; c++) par[c] = c;
  const find = (c) => { while (par[c] !== c) { par[c] = par[par[c]]; c = par[c]; } return c; };
  // pieces already joined count as one; take the pairs with the longest border first
  const pairs = [...cand.entries()].sort((a, b) => b[1].n - a[1].n);
  for (const [key, e] of pairs) {
    const a = find(floor(key / 4096)), b = find(key % 4096);
    if (a === b) continue;
    par[a] = b;
    const pk = e.pick[(Math.random() * e.pick.length) | 0];
    const i = pk >> 1, ax = pk & 1 ? PW : 1, pp = ax === 1 ? PW : 1;
    for (let t = -1; t <= 1; t++) for (let s = -3; s <= 3; s++) {
      const j = i + t * pp + s * ax;
      const xx = j % PW, yy = floor(j / PW);
      if (xx >= 1 && xx <= W && yy >= 1 && yy <= H) mk[j] = 1;
    }
  }
}

// ---- the folded sheet ----------------------------------------------------------------
// A stripe phase, bent by a slow field so that the stripes meander, gives the grooves as the lines where the phase passes pi. A groove has a constant width in LEDs wherever the stripes are stretched or squeezed, and a
// second field thins it out in places: where it is thinned to nothing the bands on either side are joined by a bridge.
function makeSheet(st) {
  let best = null, bestScore = -1;
  for (let attempt = 0; attempt < 8; attempt++) {
    const lam = 10.6 + 1.2 * Math.random();   // groove to groove, LEDs
    const amp = 1.8 + 0.7 * Math.random();
    const ang = PI * Math.random();
    const ca = cos(ang), sa = sin(ang), k = TAU / lam;
    const bend = waves(6, 55, 120, null), gapf = waves(5, 30, 70, null), widf = waves(4, 25, 60, null);
    const gap0 = 1.1 + 0.4 * Math.random();     // how rarely a groove is thinned out
    const mk = new Uint8Array(NP), dg = new Float32Array(NP), side = new Float32Array(NP);
    let nt = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // phase and its slope, by differences of the bend field
        const bx0 = evalWaves(bend, x - 0.5, y, 0), bx1 = evalWaves(bend, x + 0.5, y, 0);
        const by0 = evalWaves(bend, x, y - 0.5, 0), by1 = evalWaves(bend, x, y + 0.5, 0);
        const b0 = evalWaves(bend, x, y, 0);
        const ph = k * (x * ca + y * sa) + amp * b0;
        const gx = k * ca + amp * (bx1 - bx0), gy = k * sa + amp * (by1 - by0);
        const g = max(sqrt(gx * gx + gy * gy), 0.15);
        let w = ph - PI;
        w -= TAU * floor((w + PI) / TAU);
        const d = abs(w) / g;
        const hwRaw = 1.45 * cl((evalWaves(gapf, x, y, 0) + gap0) / 0.4, 0, 1) * (1.0 + 0.16 * evalWaves(widf, x, y, 0));
        const i = (y + 1) * PW + x + 1;
        const groove = hwRaw >= 1.0 && d < max(hwRaw, 1.15);
        dg[i] = d - 0.7 * hwRaw;
        side[i] = w > 0 ? 1 : -1;
        if (!groove) { mk[i] = 1; nt++; }
      }
    }
    // join every piece of tissue to the rest by a bridge across the thinnest groove between them, then drop what is left over
    joinPieces(mk);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y <= H; y++) {
        for (let x = 1; x <= W; x++) {
          const i = y * PW + x;
          if (mk[i] && mk[i - 1] + mk[i + 1] + mk[i - PW] + mk[i + PW] < 2) mk[i] = 0;
        }
      }
    }
    let n = 0, plateau = 0;
    const blk = new Float32Array(8);
    for (let y = 1; y <= H; y++) {
      for (let x = 1; x <= W; x++) {
        const i = y * PW + x;
        if (!mk[i]) continue;
        n++;
        blk[(((y - 1) >> 5) << 1) | ((x - 1) >> 5)]++;
        if (dg[i] > 5.5) plateau++;
      }
    }
    let minBlk = 1;
    for (let q = 0; q < 8; q++) minBlk = min(minBlk, blk[q] / 1024);
    const frac = n / N;
    // a good sheet is mostly tissue, with no big bare patch and few open plains
    const score = (frac > 0.7 && frac < 0.88 ? 1 : 0) + (minBlk > 0.6 ? 1 : 0) + (1 - min(1, plateau / (0.03 * n))) + (1 - abs(frac - 0.78));
    if (score > bestScore) { bestScore = score; best = { mk, dg, side, n }; }
    if (score >= 3.1) break;
  }
  st.mk = best.mk;
  st.dg = best.dg;
  st.side = best.side;
  st.n = best.n;
  const tis = new Int32Array(best.n);
  let c = 0;
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) if (best.mk[y * PW + x]) tis[c++] = y * PW + x;
  st.tis = tis;
  // shading across each band: dark at the lip of a groove, full on the crown, a little lighter on one slope than the other
  const sh = new Float32Array(NP);
  for (let i = 0; i < NP; i++) {
    const dd = max(best.dg[i], 0);
    sh[i] = 0.7 + 0.3 * sstep(0, 3.6, dd) + 0.06 * best.side[i] * exp(-dd / 2.2);
  }
  st.shade = sh;
}

// ---- state ---------------------------------------------------------------------------
function makeState() {
  const st = {
    u: new Float32Array(NP), un: new Float32Array(NP), v: new Float32Array(NP), th: new Float32Array(NP),
    ub: new Float32Array(NP), rf: new Float32Array(NP), rg: new Float32Array(NP), tint: new Float32Array(NP),
    forces: [], acc: 0, clock: 0, quiet: 0, nextIns: 0, insAcc: 0, since: 99, tintAt: -100, modAt: -100,
    tintW: waves(5, 60, 110, [43, 97]), tintW2: waves(5, 50, 90, [59, 131]), modW: waves(4, 35, 70, [110, 200]),
    k: [0, 2, 0, 0.06], ready: false, active: 0,
  };
  makeSheet(st);
  st.nextIns = -Math.log(1 - Math.random());
  return st;
}

export function setup(params) {
  params.st = makeState();
}

const rates = (kn) => {
  const k2 = cl(kn[1], 0.8, 4), k3 = cl(kn[2], -1, 1), k4 = cl(kn[3], 0, 1);
  return {
    s: Math.pow(k2 / 2, 0.7),                   // model seconds a second
    th0: 0.13 - 0.08 * k3,                      // the resting threshold
    kd: 0.07 * exp(0.4 * k3),                   // how fast the wake recovers
    ins: 0.2 * exp(3 * Math.sqrt(k4)),          // insults a model second, when the sheet has room
  };
};

// the slow patchwork added to the resting threshold in each cell, so that a neck that stopped a ridge a minute ago may
// let one through now
function refreshTh(st) {
  const { tis, th } = st;
  const t = st.clock;
  for (let n = 0; n < tis.length; n++) {
    const i = tis[n];
    const x = (i % PW) - 1, y = floor(i / PW) - 1;
    th[i] = 0.04 * evalWaves(st.modW, x, y, t);
  }
  st.modAt = t;
}

function refreshTint(st) {
  const { tis, tint } = st;
  const t = st.clock;
  for (let n = 0; n < tis.length; n++) {
    const i = tis[n];
    const x = (i % PW) - 1, y = floor(i / PW) - 1;
    tint[i] = Math.tanh(1.1 * (evalWaves(st.tintW, x, y, t) * 0.55 + 0.45 * evalWaves(st.tintW2, x, y, t)));
  }
  st.tintAt = t;
}

// ---- one explicit step of the sheet ----------------------------------------------------
function step(st, kd, th0) {
  const { u, un, v, th, tis, mk } = st;
  for (let n = 0; n < tis.length; n++) {
    const i = tis[n];
    const a = u[i], w = v[i];
    const lap = mk[i - 1] * (u[i - 1] - a) + mk[i + 1] * (u[i + 1] - a) + mk[i - PW] * (u[i - PW] - a) + mk[i + PW] * (u[i + PW] - a);
    const na = a + DT * (D * lap + KR * a * (1 - a) * (a - th0 - th[i] - GAM * w));
    un[i] = na < 0 ? 0 : na > 1 ? 1 : na;
    v[i] = w + DT * (KA * a * (1 - w) - kd * w);
  }
  st.u = un;
  st.un = u;
  const fs = st.forces;
  for (let f = fs.length - 1; f >= 0; f--) {
    const o = fs[f], uu = st.u;
    o.t -= DT;
    if (o.t <= 0) { fs.splice(f, 1); continue; }
    for (let q = 0; q < o.cells.length; q++) if (uu[o.cells[q]] < 0.97) uu[o.cells[q]] = 0.97;
  }
}

// ---- insults ---------------------------------------------------------------------------
// An insult goes where the tissue has recovered and nothing is firing, on the crown of a band. If the sheet is too
// busy or too deaf it waits: that is the whole of the supply rule.
function tryInsult(st, vr, lenient) {
  const { tis, u, v, shade, forces } = st;
  for (let tries = 0; tries < (lenient ? 40 : 10); tries++) {
    const i0 = tis[(Math.random() * tis.length) | 0];
    if (shade[i0] < 0.9) continue;
    const cx = (i0 % PW), cy = floor(i0 / PW);
    let ok = true, cells = [];
    for (let dy = -4; dy <= 4 && ok; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const r2 = dx * dx + dy * dy;
        if (r2 > 20) continue;
        const j = (cy + dy) * PW + cx + dx;
        if (!st.mk[j]) continue;
        if (v[j] > vr || u[j] > 0.03) { ok = false; break; }
        if (r2 <= 9) cells.push(j);
      }
    }
    if (!ok || cells.length < 8) continue;
    for (const o of forces) if (abs(o.cx - cx) < 9 && abs(o.cy - cy) < 9) { ok = false; break; }
    if (!ok) continue;
    forces.push({ cells, cx, cy, t: HOLD });
    return true;
  }
  return false;
}

function advance(st, dtm, r, scripted) {
  st.acc += dtm;
  const vr = cl((0.42 - r.th0) / GAM, 0.1, 0.3);
  // insults arrive as a Poisson process in model time, held back while a good part of the sheet is firing
  st.insAcc += r.ins * dtm;
  while (st.insAcc >= st.nextIns) {
    st.insAcc -= st.nextIns;
    st.nextIns = -Math.log(1 - Math.random());
    if (st.active < 0.16 * st.tis.length) tryInsult(st, vr, false);
  }
  if (scripted) {
    st.since += dtm;
    if (st.since > scripted) { st.since = 0; tryInsult(st, vr + 0.1, true); }
  }
  let sub = 0;
  while (st.acc >= DT && sub < 12) {
    st.acc -= DT;
    sub++;
    step(st, r.kd, r.th0);
  }
  if (st.acc > 4 * DT) st.acc = 0;
  // how much is firing now; a sheet that has been quiet for a while gets a push, so it never dies out
  const { tis, u } = st;
  let act = 0, hi = 0;
  for (let n = 0; n < tis.length; n++) {
    const x = u[tis[n]];
    act += x;
    if (x > 0.5) hi++;
  }
  st.active = act;
  if (hi > 0 || st.forces.length) st.quiet = 0;
  else {
    st.quiet += dtm;
    if (st.quiet > 6) {
      if (tryInsult(st, vr + 0.12, true)) st.quiet = 0;
      else st.quiet = 5;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kn = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = kn;
  const r = rates(kn);
  const d = cl(dt || 0, 0, 0.1);
  if (!st.ready) {
    st.ready = true;
    refreshTh(st);
    refreshTint(st);
    // let a few insults go off, spread over the first stretch, so that the opening picture already has ridges and wakes
    const pdt = 0.05;
    for (let t = 0; t < PRE * r.s; t += pdt) {
      st.clock += pdt / r.s;
      advance(st, pdt, r, 6);
    }
  }
  st.clock += d;
  if (st.clock - st.modAt > 1) refreshTh(st);
  if (st.clock - st.tintAt > 1) refreshTint(st);
  advance(st, d * r.s, r, 0);
}

// ---- drawing ---------------------------------------------------------------------------
export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  setHue(cl(st.k[0], 0, 1));
  const { u, ub, v, mk, shade, tint } = st;
  // a blur over the tissue only, so that a ridge is soft and does not bleed into a groove
  for (let y = 1; y <= H; y++) {
    for (let x = 1; x <= W; x++) {
      const i = y * PW + x;
      if (!mk[i]) { ub[i] = 0; continue; }
      let sw = 4, sv = 4 * u[i];
      let m = mk[i - 1]; sw += 1.5 * m; sv += 1.5 * m * u[i - 1];
      m = mk[i + 1]; sw += 1.5 * m; sv += 1.5 * m * u[i + 1];
      m = mk[i - PW]; sw += 1.5 * m; sv += 1.5 * m * u[i - PW];
      m = mk[i + PW]; sw += 1.5 * m; sv += 1.5 * m * u[i + PW];
      ub[i] = sv / sw;
    }
  }
  // the ridge is where the tissue has just fired, with nothing yet in the inhibitor: it is blurred once more, to stand two or three LEDs thick
  const { rf, rg } = st;
  for (let y = 1; y <= H; y++) for (let x = 1; x <= W; x++) {
    const i = y * PW + x;
    rf[i] = mk[i] ? sstep(0.05, 0.55, ub[i]) * (1 - sstep(0.05, 0.25, v[i])) : 0;
  }
  for (let y = 1; y <= H; y++) {
    for (let x = 1; x <= W; x++) {
      const i = y * PW + x;
      if (!mk[i]) { rg[i] = 0; continue; }
      let sw = 3, sv = 3 * rf[i], m = mk[i - 1];
      sw += m; sv += m * rf[i - 1];
      m = mk[i + 1]; sw += m; sv += m * rf[i + 1];
      m = mk[i - PW]; sw += m; sv += m * rf[i - PW];
      m = mk[i + PW]; sw += m; sv += m * rf[i + PW];
      rg[i] = min(1, 1.5 * sv / sw);
    }
  }
  // the resting tissue never holds quite still: two faint swells run slowly across it
  const t1 = TAU * st.clock / 11.3, t2 = TAU * st.clock / 17.9;
  const bA = P.baseA, bB = P.baseB, wk = P.wake, wkB = P.wakeB, gw = P.glow, gwB = P.glowB, fr = P.front, ro = P.rose, gr = P.groove;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y + 1) * PW + x + 1;
      let r, g, b;
      if (!mk[i]) {
        r = gr[0]; g = gr[1]; b = gr[2];
      } else {
        const sh = shade[i];
        const tt = 0.5 + 0.5 * tint[i];
        const br = 0.89 + 0.22 * tint[i];
        let cr = bA[0] + (bB[0] - bA[0]) * tt, cg = bA[1] + (bB[1] - bA[1]) * tt, cb = bA[2] + (bB[2] - bA[2]) * tt;
        const wv = sstep(0.03, 0.36, v[i]);
        cr += (wk[0] + (wkB[0] - wk[0]) * tt - cr) * wv; cg += (wk[1] + (wkB[1] - wk[1]) * tt - cg) * wv; cb += (wk[2] + (wkB[2] - wk[2]) * tt - cb) * wv;
        const uu = ub[i];
        const gl = sstep(0.1, 0.8, uu) * wv;
        cr += (gw[0] + (gwB[0] - gw[0]) * tt - cr) * gl; cg += (gw[1] + (gwB[1] - gw[1]) * tt - cg) * gl; cb += (gw[2] + (gwB[2] - gw[2]) * tt - cb) * gl;
        const bs = sh * br * (1 + 0.03 * (sin(0.13 * x + 0.07 * y - t1) + 0.8 * sin(0.05 * x - 0.11 * y + t2)));
        cr *= bs; cg *= bs; cb *= bs;
        const f1 = rg[i] * 0.95, f2 = sstep(0.6, 1.0, rg[i]) * 0.5;
        cr += (fr[0] - cr) * f1; cg += (fr[1] - cg) * f1; cb += (fr[2] - cb) * f1;
        cr += (ro[0] - cr) * f2; cg += (ro[1] - cg) * f2; cb += (ro[2] - cb) * f2;
        r = cr; g = cg; b = cb;
      }
      const m = max(r, g, b);
      if (m > 196) { const s = 196 / m; r *= s; g *= s; b *= s; }
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
