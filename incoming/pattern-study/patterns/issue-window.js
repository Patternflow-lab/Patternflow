// ===== Patternflow pattern =====
// Title:   Issue Window
// Family:  uarch
// Idea:    A random instruction stream runs through a toy out-of-order processor core one clock cycle at a time, and the panel is the pipeline timing diagram of that core as a living scroll: each row is one slot of the reorder buffer, time runs left to right and ends at the right edge, and each instruction is a bar that waits slate-blue for its operands, executes in the colour of its type, sits teal when it has finished but an older instruction has not, and ends in a white commit tick, so the ticks climb the rows as a staircase, a cache miss holds a long amber bar at the head while everything behind it piles up, and a mispredicted branch sweeps a red wave over the rows younger than it and leaves a dark bite that the front end refills.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Tomasulo's algorithm for out-of-order issue (Robert Tomasulo, 1967), the CDC 6600 scoreboard that first let instructions wait for operands and finish out of order (James Thornton, 1964), the reorder buffer that restores in-order commit and makes a flush precise (James Smith and Andrew Pleszkun, 1985), all from memory, pattern round 303
// Round:   303
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Width=0..4, Misses=-1..1, Mispredict=0..0.5
//
// Knob 1: Hue. Turns the colours of the instruction types round the wheel, 1 is one full turn. The opening value 0 gives cyan adds, violet multiplies, gold loads that turn amber on a miss, green divides and magenta branches, so it does not open on plain red. The slate and teal of the waiting stages swing only 25 degrees round blue and teal as the knob goes round, and the white commit tick and the red flush do not turn.
// Knob 2: Width. The size of the machine, the dispatch and commit width and the reorder buffer together: 1 instruction a cycle below 0.9 (12 entries at 0), 2 a cycle up to 2.6 (19 entries at the opening value 2), 3 a cycle up to 3.5 (23 entries at 3), 4 a cycle above that (28 entries at 4). The entries are the rows, so they go from 12 slabs 10.7 LEDs tall to 28 thin bars 4.6 tall, and the time axis zooms with them. The narrow machine fills its buffer behind every slow instruction. The wide one runs far ahead of it, with up to 3 add units, 2 multipliers and 2 load ports.
// Knob 3: Misses. How often a load goes to memory and how long it takes: never at -1, 6 loads in 100 for 9 to 16 cycles at the opening value 0, 30 in 100 for 11 to 19 cycles at 1 (the program phase moves the rate up or down by up to 80 per cent). A load that hits takes 3, and 1 in 14 takes 7 to 9 (a hit in the second cache). The amber bar of a miss holds the oldest slot, nothing younger can commit past it, and the teal of finished work piles up behind it until the load returns and the commits run off in a staircase.
// Knob 4: Mispredict. The chance that a branch was guessed wrong: none at 0, 15 in 100 at the opening value 0.06 (a flush every 6 s or so), 44 in 100 at 0.5 (a flush every 2 s, so the rows are rarely all full). The share of branches in the stream rises a little with it, from 17 to 19 instructions in 100. Only the branches generated after a change carry it, so the picture follows within a second or two.
//
// Exact: the model is a cycle-stepped toy core. Instructions are dispatched in order, up to the width a cycle, into a free reorder buffer slot. Each reads two earlier results, mostly very recent ones, so that dependency chains of different depth form, and issues oldest first on the cycle after its operands arrive, when a unit of its type is free. A result can be used the cycle after its last execute cycle. Commit is in order, up to the width a cycle, from the oldest entry and only for a finished one. A mispredicted branch flushes every younger entry on the cycle after it executes, and the front end stays dark for 2 cycles. Adds take 1 cycle (1 in 8 takes 2), multiplies 3, divides 7 to 11, branches 1. A branch tests a recent load nearly half the time, so a miss can hold a branch and a flush can be a big one. The front end also loses 4 to 12 cycles now and then to an instruction cache miss, and the decoder hands over a different number of instructions each cycle. The wait is drawn in three shades by how many operands are still outstanding (two, one, none and only a unit missing). Dressing: a row sits where its slot sits (the buffer is a ring, so a row is reused in turn), the faint tape that marks a free entry, the speed of the scroll (18 LEDs a second), the zoom of the time axis with the row height, the slowly wandering program phase that moves the share of loads and the tightness of the dependencies, the red wave, white flash and fade of a flush, the shading of the bars and the palette.

const W = 64, H = 128;
const { floor, ceil, round, min, max, abs, exp, pow, sin, cos, random, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const TAU = 2 * PI;

const ALU = 0, MUL = 1, LOAD = 2, BR = 3, DIV = 4;
const SPEED = 18; // LEDs a second the diagram slides left
const RESTART = 2; // dark cycles of the front end after a flush
const WAVE = 0.25; // cycles a flush takes to reach the next row
const MAXR = 36;

// Colours as 0..1 RGB before the hue turn. Index: 0 wait for two operands, 1 add, 2 multiply, 3 load hit, 4 load miss, 5 branch, 6 finished and waiting, 7 commit tick, 8 flush, 9 a free entry, 10 wait for one operand, 11 all operands in and waiting for a unit, 12 divide.
const BASE = [
  [0.1, 0.16, 0.35], [0.1, 0.85, 0.95], [0.6, 0.3, 1.0], [1.0, 0.78, 0.15], [1.0, 0.42, 0.06], [1.0, 0.2, 0.74],
  [0.05, 0.23, 0.31], [0.93, 0.98, 0.95], [0.66, 0.06, 0.09], [0.09, 0.14, 0.29], [0.12, 0.19, 0.41], [0.15, 0.25, 0.5], [0.36, 0.88, 0.3],
];
// 0 turns with the hue knob, 1 swings only a little round blue and teal, 2 never turns
const TURNS = [1, 0, 0, 0, 0, 0, 1, 2, 2, 1, 1, 1, 0];

function turn(c, a) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const i = 0.596 * c[0] - 0.274 * c[1] - 0.322 * c[2];
  const q = 0.211 * c[0] - 0.523 * c[1] + 0.312 * c[2];
  const ca = cos(a), sa = sin(a);
  const i2 = i * ca - q * sa, q2 = i * sa + q * ca;
  return [cl(y + 0.956 * i2 + 0.621 * q2, 0, 1), cl(y - 0.272 * i2 - 0.647 * q2, 0, 1), cl(y - 1.106 * i2 + 1.703 * q2, 0, 1)];
}

export function setup(params) {
  params.s = {
    k: [0, 2, 0, 0.06], warm: false, t: 0,
    tc: 0, cyc: 0, seq: 0, rob: [], hist: [], prod: [], used: new Uint8Array(MAXR), tail: 0, feStall: 0,
    pm: 0, pt: 0, Rshow: 21, cfg: null, M: 20, Md: 20,
    ar: new Float32Array(W * H), ag: new Float32Array(W * H), ab: new Float32Array(W * H), ac: new Float32Array(W * H),
    pal: BASE.map((c) => c.slice()), hue: -1,
  };
}

// Knob values to the machine and the stream.
function decode(kn) {
  const v = cl(kn[1], 0, 4), u = (cl(kn[2], -1, 1) + 1) / 2;
  const w = v < 0.9 ? 1 : v < 2.6 ? 2 : v < 3.5 ? 3 : 4;
  return {
    w, rt: 12 + 2.5 * v + 0.375 * v * v,
    alu: [1, 2, 3, 3][w - 1], mul: w === 4 ? 2 : 1, ld: w >= 3 ? 2 : 1, br: 1,
    pmiss: 0.3 * pow(u, 2.2), l0: 8 + 3 * u, l1: 13 + 6 * u,
    pmis: 0.62 * Math.sqrt(cl(kn[3], 0, 0.5)), pbr: 0.17 + 0.04 * cl(kn[3], 0, 0.5),
  };
}

function pickSrc(S, tight) {
  const r = random();
  const p0 = 0.08 + 0.22 * tight, p1 = p0 + 0.14, p2 = p1 + 0.14, p3 = p2 + 0.16, p4 = p3 + 0.14;
  let d;
  if (r < p0) d = 0;
  else if (r < p1) d = 1;
  else if (r < p2) d = 2 + floor(random() * 2);
  else if (r < p3) d = 4 + floor(random() * 5);
  else if (r < p4) d = 9 + floor(random() * 12);
  else return null;
  const L = S.prod.length;
  return d < L ? S.prod[L - 1 - d] : null;
}

function makeInstr(S, n, slot) {
  const c = S.cfg, mem = S.pm, tight = 0.5 + 0.5 * S.pt;
  const r = random(), pl = 0.22 + 0.1 * mem, pb = c.pbr, pmu = 0.11 - 0.03 * mem;
  const type = r < pl ? LOAD : r < pl + pb ? BR : r < pl + pb + pmu ? MUL : r < pl + pb + pmu + 0.025 ? DIV : ALU;
  let lat = 1, miss = false, mis = false;
  if (type === MUL) lat = 3;
  else if (type === DIV) lat = 7 + floor(random() * 5);
  else if (type === LOAD) {
    if (random() < min(0.6, c.pmiss * (1 + 0.8 * mem))) {
      miss = true;
      lat = floor(c.l0 + random() * (c.l1 - c.l0 + 1));
    } else if (random() < 0.07) {
      miss = true; // missed the first cache and hit the second
      lat = 7 + floor(random() * 3);
    } else lat = 3;
  } else if (type === ALU) lat = random() < 0.125 ? 2 : 1;
  else mis = random() < c.pmis;
  let a = pickSrc(S, tight);
  let b = type === LOAD ? null : pickSrc(S, tight);
  if (type === LOAD && random() < 0.2) b = pickSrc(S, tight);
  // a branch tests loaded data, and a load sometimes follows a pointer out of the last one
  if ((type === BR && random() < 0.45) || (type === LOAD && random() < 0.12)) {
    for (let i = S.prod.length - 1; i >= max(0, S.prod.length - 12); i--) {
      if (S.prod[i].type === LOAD) {
        a = S.prod[i];
        break;
      }
    }
  }
  return { seq: S.seq++, type, unit: type === DIV ? MUL : type, lat, miss, mis, res: false, a, b, slot, td: n, iss: -1, tc: -1, dead: false, kt: 0 };
}

const ready = (p, n) => !p || (p.iss >= 0 && p.iss + p.lat <= n);

function flush(S, i, n) {
  const rob = S.rob, q = rob[i];
  const killed = rob.splice(i + 1);
  for (let j = 0; j < killed.length; j++) {
    const x = killed[j];
    x.dead = true;
    x.kt = n + WAVE * (j + 1);
    S.used[x.slot] = 0;
  }
  while (S.prod.length && S.prod[S.prod.length - 1].seq > q.seq) S.prod.pop();
  S.feStall = n + RESTART;
  S.tail = (q.slot + 1) % S.M;
}

function step(S, n) {
  const c = S.cfg, rob = S.rob, cap = max(4, min(MAXR, Math.round(S.Rshow)));
  S.M = cap;
  // phase of the program: share of loads and tightness of dependencies wander on a scale of 20 s
  S.pm = cl(S.pm * 0.994 + (random() + random() + random() - 1.5) * 0.12, -1, 1);
  S.pt = cl(S.pt * 0.994 + (random() + random() + random() - 1.5) * 0.12, -1, 1);
  for (let i = 0; i < rob.length; i++) {
    const q = rob[i];
    if (q.type === BR && q.mis && !q.res && q.iss >= 0 && q.iss + q.lat === n) {
      q.res = true;
      flush(S, i, n);
      break;
    }
  }
  const freed = [];
  let k = 0;
  while (k < c.w && rob.length && rob[0].iss >= 0 && rob[0].iss + rob[0].lat <= n) {
    const q = rob.shift();
    q.tc = n;
    freed.push(q.slot);
    k++;
  }
  const units = [c.alu, c.mul, c.ld, c.br], cnt = [0, 0, 0, 0];
  for (let i = 0; i < rob.length; i++) {
    const q = rob[i];
    if (q.iss >= 0 || q.td >= n || cnt[q.unit] >= units[q.unit]) continue;
    if (!ready(q.a, n) || !ready(q.b, n)) continue;
    q.iss = n;
    cnt[q.unit]++;
  }
  // now and then the front end loses a few cycles on its own (an instruction cache miss), a dark bite with no flush behind it
  if (n >= S.feStall && random() < 0.012) S.feStall = n + 4 + floor(random() * 9);
  if (n >= S.feStall) {
    const wd = random() < 0.5 ? c.w : 1 + floor(random() * c.w); // the decoder hands over a different number each cycle
    for (let j = 0; j < wd && rob.length < cap; j++) {
      if (random() < 0.14) break; // the decoder delivers short now and then
      let slot = -1;
      for (let i = 0; i < S.M; i++) {
        const sl = (S.tail + i) % S.M;
        if (!S.used[sl]) {
          slot = sl;
          break;
        }
      }
      if (slot < 0) break;
      const q = makeInstr(S, n, slot);
      rob.push(q);
      S.hist.push(q);
      if (q.type !== BR) {
        S.prod.push(q);
        if (S.prod.length > 40) S.prod.shift();
      }
      S.used[slot] = 1;
      S.tail = (slot + 1) % S.M;
    }
  }
  for (const sl of freed) S.used[sl] = 0;
}

// Rows have a pitch and the time axis a scale that go with the number of rows.
const pitchOf = (S) => H / S.Md;
const scaleOf = (S) => 2.2 + 0.1 * (pitchOf(S) - 4);

function advance(S, d) {
  const sc = scaleOf(S), cps = SPEED / sc;
  S.tc += d * cps;
  while (S.cyc + 1 <= S.tc) step(S, ++S.cyc);
  const keep = S.tc - 40;
  let w = 0;
  for (let i = 0; i < S.hist.length; i++) {
    const q = S.hist[i];
    const end = q.dead ? q.kt + 3 : q.tc >= 0 ? q.tc + 1 : 1e9;
    if (end >= keep) S.hist[w++] = q;
  }
  S.hist.length = w;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.cfg = decode(kn);
  if (!S.warm) {
    S.warm = true;
    S.Rshow = S.cfg.rt;
    S.M = S.Md = max(4, round(S.cfg.rt));
    // run 400 cycles at the opening knobs so the diagram is full when it opens
    for (let i = 0; i < 400; i++) {
      S.tc += 1;
      step(S, ++S.cyc);
    }
    advance(S, 0);
    S.Md = S.M;
    for (const q of S.rob) S.Md = max(S.Md, q.slot + 1);
  }
  S.t += d;
  S.Rshow += (S.cfg.rt - S.Rshow) * (1 - exp(-d * 3.5));
  let mu = 0;
  for (const q of S.rob) mu = max(mu, q.slot + 1);
  const md = max(S.M, mu);
  S.Md += (md - S.Md) * (1 - exp(-d * (md > S.Md ? 14 : 2.2)));
  advance(S, d);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const ar = S.ar, ag = S.ag, ab = S.ab, ac = S.ac;
  ar.fill(0);
  ag.fill(0);
  ab.fill(0);
  ac.fill(0);
  const hue = cl(S.k[0], 0, 1);
  if (hue !== S.hue) {
    S.hue = hue;
    for (let i = 0; i < BASE.length; i++) S.pal[i] = TURNS[i] === 2 ? BASE[i] : turn(BASE[i], TURNS[i] === 1 ? 0.07 * sin(hue * TAU) * TAU : hue * TAU);
  }
  const P = pitchOf(S), sc = scaleOf(S), tc = S.tc, gap = max(1, 0.27 * P - 0.1), pal = S.pal;
  const segs = [];
  const xOf = (t) => W - (tc - t) * sc;
  const rows = min(MAXR, ceil(S.Md));
  for (let i = 0; i < S.hist.length; i++) {
    const q = S.hist[i];
    const y0 = q.slot * P + gap / 2, y1 = (q.slot + 1) * P - gap / 2;
    if (y0 >= H) continue;
    let fl = 0, fade = 1, e = tc, hot = 0;
    if (q.dead) {
      const a = tc - q.kt;
      e = min(tc, q.kt);
      fl = sm(0, 0.3, a);
      hot = a > 0 ? exp(-a * 3.2) : 0;
      fade = 1 - sm(1.0, 2.4, a);
      if (fade <= 0) continue;
    }
    segs.length = 0;
    const ie = q.iss >= 0 ? q.iss : 1e9, xe = q.iss >= 0 ? q.iss + q.lat : 1e9;
    // the wait shows how many operands are still outstanding: dim for two, brighter for one, brightest when all are in and the instruction only waits for a unit
    const ta = q.a ? (q.a.iss >= 0 ? q.a.iss + q.a.lat : 1e9) : -1e9; const tb = q.b ? (q.b.iss >= 0 ? q.b.iss + q.b.lat : 1e9) : -1e9;
    const cuts = [min(ta, tb), max(ta, tb)];
    let from = q.td;
    for (let z = 0; z < 3; z++) {
      const to = z < 2 ? cl(cuts[z], from, ie) : ie;
      if (to > from) segs.push([from, to, (ta > from) + (tb > from) === 2 ? 0 : (ta > from) + (tb > from) === 1 ? 10 : 11, 0.9, 0]);
      from = max(from, to);
    }
    if (q.iss >= 0) {
      if (q.type === LOAD) {
        const hit = min(q.iss + 3, xe);
        segs.push([q.iss, hit, 3, 1.0, 0]);
        if (q.miss) segs.push([hit, xe, 4, 1.0, 0]);
      } else {
        // a branch that was guessed wrong burns white for a moment as it is found out
        const burn = q.type === BR && q.res ? max(0, 1 - (tc - xe) / 2.5) : 0;
        segs.push([q.iss, xe, q.type === ALU ? 1 : q.type === MUL ? 2 : q.type === DIV ? 12 : 5, 1.0, burn * 0.7]);
      }
      segs.push([xe, q.tc >= 0 ? q.tc : 1e9, 6, 0.9, 0]);
    }
    if (q.tc >= 0) segs.push([q.tc, q.tc + 1, 7, 1.0, 0]);
    for (let g = 0; g < segs.length; g++) {
      const sg = segs[g], a = sg[0], b = min(sg[1], e);
      if (b <= a) continue;
      const x0 = max(0, xOf(a)), x1 = min(W, xOf(b));
      if (x1 <= x0) continue;
      const c = pal[sg[2]], f = pal[8], lv = sg[3] * fade, wh = min(1, sg[4] + hot * 0.9);
      let cr = c[0] * (1 - fl) + f[0] * fl, cg = c[1] * (1 - fl) + f[1] * fl, cb = c[2] * (1 - fl) + f[2] * fl;
      cr = (cr + (1 - cr) * wh) * lv;
      cg = (cg + (0.78 - cg) * wh) * lv;
      cb = (cb + (0.58 - cb) * wh) * lv;
      const bright = sg[2] === 0 || sg[2] === 6 || sg[2] >= 10 ? 0.14 : 0.5;
      for (let py = max(0, floor(y0)); py < min(H, ceil(y1)); py++) {
        const cy = min(py + 1, y1) - max(py, y0);
        if (cy <= 0) continue;
        const t = cl((py + 0.5 - y0) / (y1 - y0), 0, 1);
        const sh = 1 + bright * (0.38 - pow(t, 1.5)) * 1.2 + fl * 0.2;
        const rowBase = py * W;
        for (let px = floor(x0); px < ceil(x1); px++) {
          const cx = min(px + 1, x1) - max(px, x0);
          if (cx <= 0) continue;
          const w2 = cx * cy, p = rowBase + px;
          ac[p] += w2 * fade;
          ar[p] += cr * w2 * sh;
          ag[p] += cg * w2 * sh;
          ab[p] += cb * w2 * sh;
        }
      }
    }
  }
  // the entries of the buffer that hold nothing are drawn as a faint tape, so the empty rows stay part of the picture
  const tp = pal[9];
  for (let j = 0; j < rows; j++) {
    const y0 = j * P + gap / 2, y1 = (j + 1) * P - gap / 2;
    for (let py = max(0, floor(y0)); py < min(H, ceil(y1)); py++) {
      const cy = min(py + 1, y1) - max(py, y0);
      if (cy <= 0) continue;
      for (let px = 0; px < W; px++) {
        const p = py * W + px, k = cy * (1 - min(1, ac[p]));
        ar[p] += tp[0] * k;
        ag[p] += tp[1] * k;
        ab[p] += tp[2] * k;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, min(255, (ar[p] * 255 + 0.5) | 0), min(255, (ag[p] * 255 + 0.5) | 0), min(255, (ab[p] * 255 + 0.5) | 0));
    }
  }
}
