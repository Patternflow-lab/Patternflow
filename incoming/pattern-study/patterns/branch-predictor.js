// ===== Patternflow pattern =====
// Title:   Branch Predictor
// Family:  branchpred
// Idea:    The whole panel is the pattern history table of a processor's branch predictor, every cell one 2-bit saturating counter coloured by its state (deep violet strongly not-taken, teal weakly not-taken, rose weakly taken, pale champagne strongly taken) and drawn as a soft square tile of one mosaic, while a synthetic program of 12 to 40 static branches (counted loops, alternators, correlated tests, biased and coin-flip branches) really runs and each branch reads the cell chosen by its address XOR the global history, which a bar along the top shifts bit by bit; a right guess hardens the cell and sends an icy ripple through the lattice, a wrong one flips the counter one step and an orange flush sweeps down the table while the accuracy line along the bottom, an unfilled two-LED curve over a faint scale, is pressed down, cells that two different branches fight over flicker back and forth, one function of the program is swapped for new code every few seconds and every 15 to 50 seconds the whole program is, so the colours split apart and are learned again under a slow drifting light.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dynamic branch prediction with tables of 2-bit saturating counters (James E. Smith, "A Study of Branch Prediction Strategies", 1981, the bimodal predictor indexed by branch address alone), two-level prediction from a global history register (Tse-Yu Yeh and Yale N. Patt, "Two-Level Adaptive Training Branch Prediction", 1991) and gshare, where that register is XORed into the branch address to pick the counter (Scott McFarling, "Combining Branch Predictors", 1993), all from memory; the counters, the index and the update rule are exact, the synthetic program and its branch mix are the pattern's own, and the XOR fold of a history longer than the index is its own too
// Round:   322
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Flow=0.5..3, History=0..10, Table=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept; at 0 the counters run deep violet, teal, rose and pale champagne, ripples and the accuracy line are icy white-blue and flushes deep orange on an ink-violet ground.
// Knob 2: Flow. 0.5 to 3, opening at 2. How fast the program issues branches, 20 a second at 0.5, 80 at 2 and 120 at 3; the faster it goes the more cells are read, flashed and rippled at once and the sooner the predictor has seen enough to learn.
// Knob 3: History. 0 to 10, opening at 0. The length in bits of the global history register that is XORed into the branch address: at 0 the predictor is bimodal, indexed by the address alone, so a few runs of cells carry everything and sit still apart from the alternators and loop exits that flip; at 10 the same branch lands on up to 1024 different cells, the whole table is used evenly and it flickers as branches fight over cells. A change retrains a fresh table at once.
// Knob 4: Table. -1 to 1, opening at 0.06. How many counters the table has, 64 at -1 (6 by 11 big tiles), 128 (10 by 13), 256 at the opening (13 by 20) and 512 at 1 (19 by 27 small tiles); the smaller the table the more branches share a cell and the more cells flicker. A change builds a fresh table and trains it at once.

const W = 64, H = 128, NPX = W * H;
const { floor, abs, exp, sqrt, sin, cos, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();

// where the table sits: a bar of history bits above it and the accuracy ribbon below
const TY0 = 11, TH = 96;
const RY0 = 108, RY1 = 126;
// columns and rows for 64, 128, 256 and 512 cells: squarish cells that fill the table's 64 by 96 LED, a few slots over at the end of the last row
const GRID = [[6, 11], [10, 13], [13, 20], [19, 27]];
const GAP = 0.8; // the seam between cells, in LED

// ---- colours, turned round the wheel by Hue with brightness kept ------------------
const BED = [25, 21, 58];
const RAMP = [[62, 46, 156], [34, 170, 172], [240, 108, 170], [255, 238, 214]];
const ICE = [190, 232, 255];
const FLUSH = [255, 112, 18];
const RIM_HIT = [226, 244, 255];
const RIM_MISS = [255, 196, 140];
const LILAC = [176, 150, 255];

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
function rot(v) {
  return [cl(m00 * v[0] + m01 * v[1] + m02 * v[2], 0, 255), cl(m10 * v[0] + m11 * v[1] + m12 * v[2], 0, 255), cl(m20 * v[0] + m21 * v[1] + m22 * v[2], 0, 255)];
}
let cBed = BED, cRamp = RAMP, cIce = ICE, cFlush = FLUSH, cRimHit = RIM_HIT, cRimMiss = RIM_MISS, cLilac = LILAC;
function buildColours(h) {
  setHue(h);
  cBed = rot(BED);
  cRamp = RAMP.map(rot);
  cIce = rot(ICE);
  cFlush = rot(FLUSH);
  cRimHit = rot(RIM_HIT);
  cRimMiss = rot(RIM_MISS);
  cLilac = rot(LILAC);
}
let lr = 0, lg = 0, lb = 0;
// a counter's display value 0..3 on the four-step ramp
function rampAt(v) {
  v = cl(v, 0, 3);
  const i = v >= 3 ? 2 : floor(v);
  const f = v - i;
  const a = cRamp[i], b = cRamp[i + 1];
  lr = a[0] + (b[0] - a[0]) * f;
  lg = a[1] + (b[1] - a[1]) * f;
  lb = a[2] + (b[2] - a[2]) * f;
}

// ---- the knobs ------------------------------------------------------------------
function knobSet(kv) {
  const u = (cl(kv[3], -1, 1) + 1) / 2;
  return {
    hue: cl(kv[0], 0, 1),
    rate: 40 * cl(kv[1], 0.5, 3),
    h: round(cl(kv[2], 0, 10)),
    b: 6 + min(3, floor(u * 4)),
  };
}

// ---- the synthetic program ---------------------------------------------------------
// a static branch: kind 0 loop back-edge, 1 alternator, 2 correlated, 3 biased, 4 coin flip
function newSite(ctx, kind) {
  ctx.pc += 1 + floor(rnd() * 6);
  const s = { id: ctx.sites.length, pc: ctx.pc, kind, last: rnd() < 0.5 ? 1 : 0, alt: floor(rnd() * 2), p: 0.5, n: 0, a: null, b: null, mode: 0 };
  if (kind === 2) {
    const k = ctx.sites.length;
    s.a = ctx.sites[floor(rnd() * k)];
    s.b = ctx.sites[floor(rnd() * k)];
    const r = rnd();
    s.mode = r < 0.34 ? 0 : r < 0.6 ? 1 : r < 0.8 ? 2 : 3;
  } else if (kind === 3) {
    const pt = rnd() < 0.5 ? 0.9 : 0.7;
    s.p = rnd() < 0.5 ? pt : 1 - pt;
  }
  ctx.sites.push(s);
  return s;
}
function pickKind(ctx) {
  const r = rnd();
  if (r < 0.2) return 1;
  if (r < 0.44 && ctx.sites.length >= 2) return 2;
  if (r < 0.8) return 3;
  return 4;
}
// nodes: { br: site } or { lp: site, body: [...] }; a loop runs its body n times and its back-edge is taken n-1 times
function gen(ctx, count, depth) {
  const nodes = [];
  while (count > 0) {
    if (count >= 2 && depth < 2 && rnd() < (depth === 0 ? 0.3 : 0.16)) {
      const inner = 1 + floor(rnd() * min(depth === 0 ? 4 : 2, count - 1));
      const body = gen(ctx, inner, depth + 1);
      const site = newSite(ctx, 0);
      site.n = depth === 0 ? 3 + floor(rnd() * 18) : 3 + floor(rnd() * 5);
      nodes.push({ lp: site, body });
      count -= inner + 1;
    } else {
      nodes.push({ br: newSite(ctx, pickKind(ctx)) });
      count--;
    }
  }
  return nodes;
}
// one function of the program: its own run of code somewhere else in the address space, its own branches
function buildFunction(count) {
  const ctx = { pc: floor(rnd() * 4096) * 8, sites: [] };
  return gen(ctx, count, 0);
}
function buildProgram() {
  const S = 12 + floor(rnd() * 29);
  const nf = 2 + floor(rnd() * 3);
  const P = { funcs: [], counts: [], stack: [], sp: 0, out: 0 };
  let left = S;
  for (let f = 0; f < nf; f++) {
    const want = round((left / (nf - f)) * (0.7 + 0.6 * rnd()));
    const cnt = f === nf - 1 ? left : max(3, min(left - 3 * (nf - 1 - f), want));
    P.funcs.push(buildFunction(cnt));
    P.counts.push(cnt);
    left -= cnt;
  }
  for (let i = 0; i < 5; i++) P.stack.push({ nodes: null, i: 0, it: 0, lp: null });
  joinFunctions(P);
  return P;
}
// the main loop calls every function in turn
function joinFunctions(P) {
  const root = [];
  for (const f of P.funcs) for (const nd of f) root.push(nd);
  P.stack[0].nodes = root;
  P.stack[0].i = 0;
  P.sp = 0;
}
// a call to something new: one function of the running program is swapped for fresh code elsewhere
function swapOne(P) {
  const j = floor(rnd() * P.funcs.length);
  P.funcs[j] = buildFunction(P.counts[j]);
  joinFunctions(P);
}
// the next dynamic branch of the running program: returns its static site and leaves the outcome in P.out
function nextBranch(P) {
  for (;;) {
    const fr = P.stack[P.sp];
    if (fr.i < fr.nodes.length) {
      const nd = fr.nodes[fr.i++];
      if (nd.br) {
        const s = nd.br;
        let o;
        if (s.kind === 1) { s.alt ^= 1; o = s.alt; }
        else if (s.kind === 2) {
          const a = s.a.last, b = s.b.last;
          o = s.mode === 0 ? a : s.mode === 1 ? 1 - a : s.mode === 2 ? (a & b) : (a ^ b);
        } else if (s.kind === 3) o = rnd() < s.p ? 1 : 0;
        else o = rnd() < 0.5 ? 1 : 0;
        s.last = o;
        P.out = o;
        return s;
      }
      const f2 = P.stack[++P.sp];
      f2.nodes = nd.body; f2.i = 0; f2.it = 0; f2.lp = nd.lp;
    } else if (fr.lp) {
      fr.it++;
      const o = fr.it < fr.lp.n ? 1 : 0;
      fr.lp.last = o;
      if (o) fr.i = 0; else P.sp--;
      P.out = o;
      return fr.lp;
    } else fr.i = 0; // the main loop starts over
  }
}

// ---- the predictor -----------------------------------------------------------------
function layout(st, b) {
  const [cols, rows] = GRID[b - 6];
  st.b = b; st.N = 1 << b; st.cols = cols; st.slots = cols * rows; st.px = W / cols; st.py = TH / rows;
  for (let i = 0; i < st.slots; i++) {
    st.cxs[i] = ((i % cols) + 0.5) * st.px;
    st.cys[i] = TY0 + (floor(i / cols) + 0.5) * st.py;
  }
}
function resetTable(st) {
  st.tab.fill(1); st.cv.fill(1); st.owner.fill(-1); st.con.fill(0); st.hot.fill(0.3);
  st.rim.fill(0); st.fl.fill(0); st.ripples.length = 0; st.sweeps.length = 0;
}
// the index into the table: the address XOR the last h outcomes, folded to the index width when h is wider
function indexOf(st, pc) {
  const mask = st.N - 1;
  let g = st.hist & ((1 << st.h) - 1);
  if (st.h > st.b) g = (g ^ (g >> st.b)) & mask;
  return (pc ^ g) & mask;
}
function issue(st, fx) {
  const P = st.P;
  const site = nextBranch(P);
  const taken = P.out;
  const idx = indexOf(st, site.pc);
  const key = site.pc * 2048 + (st.hist & ((1 << st.h) - 1));
  const s = st.tab[idx];
  const hit = (s >= 2 ? 1 : 0) === taken;
  const ns = taken ? (s < 3 ? s + 1 : 3) : (s > 0 ? s - 1 : 0);
  const flipped = (s >= 2) !== (ns >= 2);
  st.tab[idx] = ns;
  if (st.owner[idx] !== key && st.owner[idx] !== -1) st.con[idx] = min(1.5, st.con[idx] + 0.5);
  st.owner[idx] = key;
  st.hot[idx] = 1;
  st.hist = ((st.hist << 1) | taken) & 0xfffff;
  st.hs = min(4, st.hs + 4);
  // the rolling accuracy over the last 64 branches
  st.rsum += hit - st.ring[st.rp];
  st.ring[st.rp] = hit;
  st.rp = (st.rp + 1) & 63;
  if (!hit) st.press = min(0.16, st.press + 0.03);
  if (!fx) return;
  st.rim[idx] = 1;
  st.rk[idx] = hit ? 0 : 1;
  if (flipped) st.rim[idx] = 1.25;
  if (hit) {
    if (st.ripples.length < 26 && rnd() < 0.8 && !st.ripples.some((q) => q.i === idx)) st.ripples.push({ i: idx, a: 0 });
  } else {
    st.fl[idx] = 1;
    const sw = st.sweeps;
    const last = sw.length ? sw[sw.length - 1] : null;
    if (last && last.kind === 0 && (last.a < 0.15 || sw.length >= 4)) last.str = min(1.4, last.str + 0.3);
    else sw.push({ kind: 0, y0: st.cys[idx] - st.py / 2, a: 0, str: 0.8 });
  }
}

function initState(params, kv) {
  const kn = knobSet(kv);
  const st = {
    t: 0, kn, hue: -9, h: kn.h, b: 0, N: 0, cols: 0, px: 0, py: 0,
    tab: new Uint8Array(512), cv: new Float32Array(512), owner: new Int32Array(512), con: new Float32Array(512),
    cxs: new Float32Array(540), cys: new Float32Array(540), slots: 0,
    hot: new Float32Array(512), rim: new Float32Array(512), rk: new Uint8Array(512), fl: new Float32Array(512),
    ripples: [], sweeps: [],
    P: null, phase: 0, swapT: 4, acc: 0, hist: 0, hs: 0,
    ring: new Uint8Array(64).fill(1), rp: 0, rsum: 64, press: 0,
    rib: new Float32Array(33).fill(0.9), rpen: new Float32Array(33), rmin: 1, rtime: 0, rcount: 0,
    buf: new Float32Array(NPX * 3), sx: new Float32Array(W), sy: new Float32Array(H), sd: new Float32Array(W + H), nodes: new Float32Array(GXN * GYN), yc: new Float32Array(W), pn: new Float32Array(W),
  };
  layout(st, kn.b);
  resetTable(st);
  st.P = buildProgram();
  st.phase = 15 + rnd() * 35;
  buildColours(kn.hue);
  st.hue = kn.hue;
  params.st = st;
  // the predictor has been learning for five minutes by the time the first frame comes
  warm(st, 300);
  return st;
}

// train the table on the running program at 80 branches a second, whatever Flow says, with no effects drawn,
// and let the last 14 seconds run at the real Flow so the glow of recent reads already shows it
function warm(st, seconds) {
  const r = st.kn.rate;
  st.kn.rate = 80;
  const n = seconds * 10;
  for (let i = 0; i < n; i++) {
    if (i === n - 140) st.kn.rate = r;
    advance(st, 0.1, false);
  }
  st.kn.rate = r;
  for (let i = 0; i < st.N; i++) st.cv[i] = st.tab[i];
}

// a new history length or table size is a new predictor: it starts cold and trains for a few seconds at once
function retrain(st, kn) {
  st.kn = kn;
  if (kn.b !== st.b) layout(st, kn.b);
  st.h = kn.h;
  resetTable(st);
  warm(st, 150);
}

function advance(st, d, fx) {
  st.t += d;
  st.phase -= d;
  st.swapT -= d;
  if (st.phase <= 0) {
    st.P = buildProgram();
    st.phase = 15 + rnd() * 35;
    st.swapT = 2 + rnd() * 2.8;
    if (fx) st.sweeps.push({ kind: 1, y0: TY0 - 10, a: 0, str: 1 });
  } else if (st.swapT <= 0) {
    swapOne(st.P);
    st.swapT = 2 + rnd() * 2.8;
  }
  st.acc += d * st.kn.rate;
  let n = floor(st.acc);
  st.acc -= n;
  if (n > 12) n = 12;
  for (let k = 0; k < n; k++) issue(st, fx);

  // the cells ease to their counters; every glow fades
  const N = st.N;
  const ke = 1 - exp(-d * 30), kh = exp(-d / 7), kr = exp(-d / 0.3), kc = exp(-d / 2.6);
  const { cv, tab, hot, rim, fl, con } = st;
  for (let i = 0; i < N; i++) {
    cv[i] += (tab[i] - cv[i]) * ke;
    hot[i] *= kh;
    rim[i] *= kr;
    fl[i] *= kr;
    con[i] *= kc;
  }
  st.press *= exp(-d / 0.25);
  st.hs = max(0, st.hs - 70 * d);
  // the ribbon: its newest sample is live, the rest was written down as the dips went by
  const live = cl(st.rsum / 64 - st.press, 0, 1);
  if (live < st.rmin) st.rmin = live;
  st.rtime += d;
  const rib = st.rib, rpen = st.rpen;
  if (st.rtime >= 0.5) {
    st.rtime -= 0.5;
    st.rcount++;
    for (let i = 0; i < 32; i++) { rib[i] = rib[i + 1]; rpen[i] = rpen[i + 1]; }
    rib[31] = st.rmin;
    rpen[31] = cl((st.rsum / 64 - st.rmin - 0.1) / 0.08, 0, 1);
    st.rmin = live;
  }
  rib[32] = live;
  rpen[32] = cl((st.press - 0.1) / 0.06, 0, 1);
  // ripples and sweeps age
  const rp = st.ripples;
  for (let i = rp.length - 1; i >= 0; i--) { rp[i].a += d; if (rp[i].a > 0.55) rp.splice(i, 1); }
  const sw = st.sweeps;
  for (let i = sw.length - 1; i >= 0; i--) {
    sw[i].a += d;
    const head = sw[i].y0 + sw[i].a * (sw[i].kind === 0 ? 260 : 95);
    if (head - 18 > TY0 + TH) sw.splice(i, 1);
  }
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const kn = knobSet(kv);
  if (kn.b !== st.b || kn.h !== st.h) retrain(st, kn);
  st.kn = kn;
  if (abs(kn.hue - st.hue) > 0.002) {
    buildColours(kn.hue);
    st.hue = kn.hue;
  }
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) advance(st, d, true);
}

// ---- painting ---------------------------------------------------------------------------------
let buf = null;
function blend(i, r, g, b, a) {
  const k = 1 - a;
  buf[i] = buf[i] * k + r * a;
  buf[i + 1] = buf[i + 1] * k + g * a;
  buf[i + 2] = buf[i + 2] * k + b * a;
}
function addc(i, r, g, b, a) {
  buf[i] += r * a;
  buf[i + 1] += g * a;
  buf[i + 2] += b * a;
}
// signed distance from a pixel centre to a rounded box, negative inside
function sdBox(x, y, cx, cy, hw, hh, rad) {
  const dx = abs(x - cx) - (hw - rad);
  const dy = abs(y - cy) - (hh - rad);
  const ox = dx > 0 ? dx : 0, oy = dy > 0 ? dy : 0;
  return sqrt(ox * ox + oy * oy) + min(max(dx, dy), 0) - rad;
}
// a rounded block of one colour, edges covered by area
function block(x0, y0, w, h, rad, r, g, b, a0) {
  const hw = w / 2, hh = h / 2, cx = x0 + hw, cy = y0 + hh;
  const xa = max(0, floor(x0 - 1)), xb = min(W - 1, floor(x0 + w + 1));
  const ya = max(0, floor(y0 - 1)), yb = min(H - 1, floor(y0 + h + 1));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const c = 0.5 - sdBox(x + 0.5, y + 0.5, cx, cy, hw, hh, rad);
      if (c <= 0) continue;
      blend((y * W + x) * 3, r, g, b, (c > 1 ? 1 : c) * a0);
    }
}

function drawBed(st) {
  const t = st.t, { sx, sy, sd } = st;
  for (let x = 0; x < W; x++) sx[x] = sin(x * 0.29 + t * 0.21);
  for (let y = 0; y < H; y++) sy[y] = sin(y * 0.173 - t * 0.17);
  for (let k = 0; k < W + H; k++) sd[k] = sin(k * 0.113 + t * 0.13);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const tex = 0.96 + 0.11 * sx[x] + 0.11 * sy[y] + 0.09 * sd[x + y];
      const p = (y * W + x) * 3;
      buf[p] = cBed[0] * tex;
      buf[p + 1] = cBed[1] * tex;
      buf[p + 2] = cBed[2] * tex;
    }
}

// the history register, newest bit at the right, the bits the index uses underlined
function drawBar(st) {
  const hs = st.hs, h = st.h;
  for (let i = 0; i < 17; i++) {
    const x0 = 60 - 4 * i + hs;
    if (x0 > 63.5 || x0 < -3) continue;
    const bit = (st.hist >> i) & 1;
    if (i < h) {
      if (bit) rampAt(2.9); else rampAt(0.1);
      block(x0, 2, 3, 5, 1, lr, lg, lb, 1);
    } else {
      // history the index does not use: shown, but dull
      const c = bit ? cRamp[1] : cRamp[0];
      const k = bit ? 0.55 : 0.75;
      block(x0, 2, 3, 5, 1, c[0] * k, c[1] * k, c[2] * k, 1);
    }
  }
  if (h > 0) {
    const xa = 60 - 4 * (h - 1), xb = 63;
    block(xa, 8, xb - xa, 2, 0.9, cIce[0] * 0.7, cIce[1] * 0.7, cIce[2] * 0.7, 0.95);
  }
}

function drawTable(st) {
  const N = st.N, S = st.slots, px = st.px, py = st.py, w = px - GAP, h = py - GAP;
  const rad = min(1.9, 0.34 * min(w, h));
  const hw = w / 2, hh = h / 2, depth = 0.5 * min(w, h);
  const { cv, hot, con, rim, rk, fl, cxs, cys } = st;
  const t = st.t;
  // the glow that leaks into the seams, then the cells
  for (let i = 0; i < N; i++) {
    rampAt(cv[i]);
    const v = min(1, hot[i] * 1.25);
    const cx = cxs[i], cy = cys[i];
    const xa = max(0, floor(cx - hw - 1.6)), xb = min(W - 1, floor(cx + hw + 1.6));
    const ya = max(0, floor(cy - hh - 1.6)), yb = min(H - 1, floor(cy + hh + 1.6));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const d = sdBox(x + 0.5, y + 0.5, cx, cy, hw, hh, rad);
        if (d <= 0.2) continue;
        addc((y * W + x) * 3, lr, lg, lb, (0.16 + 0.3 * v * v) * exp(-d * 1.0));
      }
  }
  for (let i = 0; i < S; i++) {
    const cx = cxs[i], cy = cys[i];
    const xa = max(0, floor(cx - hw - 1)), xb = min(W - 1, floor(cx + hw + 1));
    const ya = max(0, floor(cy - hh - 1)), yb = min(H - 1, floor(cy + hh + 1));
    if (i >= N) {
      // a slot the table does not have: a quiet tile in the ground's own tone
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const c = 0.5 - sdBox(x + 0.5, y + 0.5, cx, cy, hw, hh, rad);
          if (c > 0) blend((y * W + x) * 3, cBed[0] * 1.9, cBed[1] * 1.9, cBed[2] * 1.9, c > 1 ? 1 : c);
        }
      continue;
    }
    rampAt(cv[i]);
    const cn = con[i] > 1 ? 1 : con[i];
    const v = min(1, hot[i] * 1.25);
    const m = (0.74 + 0.26 * v) * (1 + 0.3 * cn * sin(t * 41 + i * 2.7));
    const ri = rim[i], fi = fl[i];
    const rc = rk[i] ? cRimMiss : cRimHit;
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const d = sdBox(x + 0.5, y + 0.5, cx, cy, hw, hh, rad);
        const c = 0.5 - d;
        if (c <= 0) continue;
        const dd = -d / depth;
        const dk = dd < 0 ? 0 : dd > 1 ? 1 : dd;
        const shade = 0.64 + 0.5 * dk;
        let r = lr * m * shade, g = lg * m * shade, b = lb * m * shade;
        if (v > 0.05) {
          // a cell that was just read has a lit core
          const k = 0.16 * v * dk * dk;
          r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k;
        }
        if (fi > 0.02) {
          const k = fi * 0.85;
          r += (cFlush[0] - r) * k; g += (cFlush[1] - g) * k; b += (cFlush[2] - b) * k;
        }
        if (ri > 0.02) {
          const e = (0.4 + 0.6 * (1 - dk)) * min(1, ri) * 0.9;
          r += (rc[0] - r) * e; g += (rc[1] - g) * e; b += (rc[2] - b) * e;
        }
        blend((y * W + x) * 3, r, g, b, c > 1 ? 1 : c);
      }
  }
}

function drawFx(st) {
  const px = st.px, py = st.py, { cxs, cys } = st;
  // ripples spreading through the lattice from a cell that guessed right
  for (const rp of st.ripples) {
    const x = cxs[rp.i], y = cys[rp.i];
    const u = rp.a / 0.55;
    const R = 1.5 + u * (1.0 * max(px, py) + 3.5);
    const al = 0.4 * (1 - u) * (1 - u);
    const xa = max(0, floor(x - R - 2)), xb = min(W - 1, floor(x + R + 2));
    const ya = max(0, floor(y - R - 2)), yb = min(H - 1, floor(y + R + 2));
    for (let yy = ya; yy <= yb; yy++)
      for (let xx = xa; xx <= xb; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
        const c = 1.1 - abs(sqrt(dx * dx + dy * dy) - R);
        if (c <= 0) continue;
        addc((yy * W + xx) * 3, cIce[0], cIce[1], cIce[2], al * (c > 1 ? 1 : c));
      }
  }
  // the coral bloom round a cell that guessed wrong
  const reach = max(px, py) * 0.9 + 2.5;
  for (let i = 0; i < st.N; i++) {
    const f = st.fl[i];
    if (f < 0.04) continue;
    const x = cxs[i], y = cys[i];
    const xa = max(0, floor(x - reach)), xb = min(W - 1, floor(x + reach));
    const ya = max(0, floor(y - reach)), yb = min(H - 1, floor(y + reach));
    for (let yy = ya; yy <= yb; yy++)
      for (let xx = xa; xx <= xb; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
        const c = 1 - sqrt(dx * dx + dy * dy) / reach;
        if (c <= 0) continue;
        addc((yy * W + xx) * 3, cFlush[0], cFlush[1], cFlush[2], 0.36 * f * c * c);
      }
  }
  // pipeline flushes sweeping down the table, and the slow lilac wash of a new function being called
  for (const s of st.sweeps) {
    const flush = s.kind === 0;
    const head = s.y0 + s.a * (flush ? 260 : 95);
    const len = flush ? 8 : 18;
    const c0 = flush ? cFlush : cLilac;
    const gain = flush ? min(1, 0.5 * s.str) : 0.14;
    const ya = max(TY0, floor(head - len)), yb = min(TY0 + TH - 1, floor(head + 2.5));
    for (let y = ya; y <= yb; y++) {
      const dd = head - (y + 0.5);
      let a;
      if (dd < -2.5) continue;
      if (dd < 0.5) a = flush ? 1 : 0; // the leading edge, three rows thick
      else { a = 1 - dd / len; a = a * a * (flush ? 0.5 : 1); }
      a *= gain;
      if (a <= 0.01) continue;
      for (let x = 0; x < W; x++) {
        if (flush) blend((y * W + x) * 3, c0[0], c0[1], c0[2], a);
        else addc((y * W + x) * 3, c0[0], c0[1], c0[2], a);
      }
    }
  }
}

function drawRibbon(st) {
  const rib = st.rib, rpen = st.rpen;
  const s = st.rtime / 0.5;
  const hmax = RY1 - RY0 - 5;
  // the scale it is read against: faint bands across and faint ticks that travel with the curve
  const shift = (st.rcount * 2 + 2 * s) % 8;
  for (let y = RY0; y < RY1; y++) {
    const band = (y - RY0) % 6 < 2 ? 0.075 : 0.02;
    for (let x = 0; x < W; x++) {
      const tk = ((x + shift) % 8) < 1.6 ? 0.05 : 0;
      addc((y * W + x) * 3, cIce[0], cIce[1], cIce[2], band + tk);
    }
  }
  const yc = st.yc;
  const pn = st.pn;
  for (let x = 0; x < W; x++) {
    const jf = (x - 1 + 2 * s) / 2;
    const i0 = floor(jf);
    const f = jf - i0;
    let v, pen;
    if (i0 < 0) { v = rib[0]; pen = rpen[0]; }
    else if (i0 >= 32) { v = rib[32]; pen = rpen[32]; }
    else { v = rib[i0] + (rib[i0 + 1] - rib[i0]) * f; pen = rpen[i0] + (rpen[i0 + 1] - rpen[i0]) * f; }
    yc[x] = RY1 - 3 - hmax * cl((v - 0.3) / 0.7, 0, 1);
    pn[x] = pen;
  }
  // the curve itself: an unfilled line two LED thick, with a soft glow either side, turning orange where it was pressed
  for (let pass = 0; pass < 2; pass++) {
    const grow = pass === 0 ? 3 : 1, al = pass === 0 ? 0.13 : 0.96;
    for (let x = 0; x < W; x++) {
      const y0 = yc[x], y1 = yc[x < W - 1 ? x + 1 : x];
      const lo = min(y0, y1) - grow, hi = max(y0, y1) + grow;
      const k = pn[x] * 0.9;
      const r = cIce[0] + (cFlush[0] - cIce[0]) * k, g = cIce[1] + (cFlush[1] - cIce[1]) * k, b = cIce[2] + (cFlush[2] - cIce[2]) * k;
      for (let y = max(RY0, floor(lo)); y <= min(RY1 - 1, floor(hi)); y++) {
        const cov = min(hi, y + 1) - max(lo, y);
        if (cov > 0) blend((y * W + x) * 3, r, g, b, (cov > 1 ? 1 : cov) * al);
      }
    }
  }
}

// a field of soft light that drifts over the lattice: many plane waves with unrelated wavelengths, directions and periods
const NK = 22;
const WV = [];
for (let k = 0; k < NK; k++) {
  const fr = (v) => v - floor(v);
  const ang = k * 2.399963;
  const lam = 14 + 28 * fr(k * 0.618034 + 0.3);
  const per = 11 + 34 * fr(k * 0.754877 + 0.1);
  WV.push([cos(ang) * TAU / lam, sin(ang) * TAU / lam, (k & 1 ? 1 : -1) * TAU / per, k * 1.7]);
}
const GXN = 17, GYN = 33;
function drawLights(st) {
  const t = st.t, nodes = st.nodes;
  const inv = 1 / sqrt(NK / 2);
  for (let j = 0; j < GYN; j++)
    for (let i = 0; i < GXN; i++) {
      let f = 0;
      for (let k = 0; k < NK; k++) { const w = WV[k]; f += sin(w[0] * i * 4 + w[1] * j * 4 + w[2] * t + w[3]); }
      nodes[j * GXN + i] = cl(1 + 0.19 * f * inv, 0.55, 1.5);
    }
  for (let y = 0; y < H; y++) {
    const gy = (y + 0.5) / 4, j = min(GYN - 2, floor(gy)), fy = gy - j;
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) / 4, i = min(GXN - 2, floor(gx)), fx = gx - i;
      const o = j * GXN + i;
      const f = (nodes[o] * (1 - fx) + nodes[o + 1] * fx) * (1 - fy) + (nodes[o + GXN] * (1 - fx) + nodes[o + GXN + 1] * fx) * fy;
      const p = (y * W + x) * 3;
      buf[p] *= f; buf[p + 1] *= f; buf[p + 2] *= f;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  buf = st.buf;
  drawBed(st);
  drawBar(st);
  drawTable(st);
  drawFx(st);
  drawRibbon(st);
  drawLights(st);
  for (let i = 0; i < NPX; i++) {
    const p = i * 3;
    display.setPixel(i % W, (i / W) | 0, cl(buf[p], 0, 255) | 0, cl(buf[p + 1], 0, 255) | 0, cl(buf[p + 2], 0, 255) | 0);
  }
}
