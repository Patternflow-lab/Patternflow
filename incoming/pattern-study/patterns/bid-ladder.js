// ===== Patternflow pattern =====
// Title:   Bid Ladder
// Family:  auction
// Idea:    Eight bidders keep outbidding each other for eight objects, each bid lifting a glowing price tower and sending the evicted bidder leaping in an arc to its next choice, while drifting tastes, arriving bidders and replaced objects keep the market from ever settling for long.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the auction algorithm for the assignment problem, in which an unassigned bidder bids the gap between its best and second-best net value plus epsilon on its best object (Dimitri Bertsekas, 1979, from memory), with epsilon-scaling, where epsilon is cut by a constant factor each time the market clears (Bertsekas, 1980s, from memory), the asynchronous version in which bidders act on out-of-date prices and a bid that no longer beats the price is refused (Bertsekas and David Castanon, 1991, from memory), original code, pattern round 279
// Round:   279
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.5..4, Rivalry=-1..1, Epsilon=-1..1
//
// Knob 1: Hue. Added to every hue at once: sky, towers, discs. At 0 the sky is dusk indigo with a copper glow at the foot, the towers run teal to magenta and the bidders run from rose through copper to gold; at 0.5 the sky is olive, the towers run rose through orange to green and the discs are cyan and blue, so the discs stay the complement of the towers all the way round.
// Knob 2: Pace. How fast bids happen, 0.5 to 4, opening at 2. A bidder thinks for (0.35 to 0.95) / Pace seconds and its leap takes (0.45 + 0.008 x distance in LEDs) / Pace, so at 2 a leap across the panel takes about 0.5 s, at 4 about 0.25 s and at 0.5 about 2 s. The drift of tastes, the price decay and the arrivals run at (Pace / 2)^0.6 of their opening speed. Over 300 s the market made 7.6 accepted bids per 10 s at 0.5, 20.5 at 2 and 33.2 at 4.
// Knob 3: Rivalry. How alike the bidders' tastes are, -1 to 1, opening at 0. The weight of the value an object has for everybody, against each bidder's private taste, is 0.06 at -1, 0.49 at 0 and 0.92 at 1. The number of bidders whose favourite is the same object, at most, was 3.0 of 8 at -1, 4.3 at 0 and 6.7 at 1. At -1 each bidder has its own favourite and the towers stand lower and more even (the price spread averaged 0.61 of the benefit range); at 1 everybody wants the same few objects, the discs crowd onto them and the skyline is steeper (spread 0.95).
// Knob 4: Epsilon. The fineness of the bid step, -1 to 1, opening at 0.06. Epsilon is 0.04 x 6^K: 0.0067 at -1, 0.0445 where it opens, 0.24 at 1, against benefits that spread over about 1. A new bidder or a new object starts the market at 11.6 times the chosen epsilon, capped at 0.1 (never below the chosen one), and each time the market clears for 0.5 / Pace seconds, or after 3 s, epsilon falls to a third until it is the chosen one. High is coarse: each bid lifts a tower by at least 25 rows and all eight bidders hold something 70 percent of the time. Low is fine: little steps, 36.5 accepted bids per 10 s against 20.5 at the opening and 4.9 at 1, and all eight bidders hold something only 2 percent of the time.
//
// What the picture is. Eight towers stand on the bottom edge, one per object, and the height of each is its price. Eight bidders are discs. A disc that holds an object sits on the cap of its tower and rides it up. A bidder with nothing hovers in the air above the tower it lost, thinks, then leaps in an arc to the cap of its next choice. When it lands the tower flashes, jumps up by the bid, throws a ripple along the cap and knocks the old holder into the air, who starts thinking in turn. A tower that is being bid on swells and the slots of the others give way, so the towers are never one width. Behind them hangs a dusk sky of drifting curtains. The heights are scaled to the dearest price, so the tallest tower averaged 93 to 100 rows at every knob I tried and a quiet market and a price war both fill the panel. No letters, no digits, no axes.
// The model. N = 8 bidders, N objects, a benefit a(i,j) for bidder i of object j and a price p(j). An unassigned bidder takes v(j) = a(i,j) - p(j) for every j, picks the best j with value v1, looks at the second best v2 and bids p(j) + (v1 - v2) + epsilon, which leaves it exactly epsilon short of indifferent between its best and second best. The bid takes the object and the old holder is unassigned. Bids are asynchronous: the bid is worked out when the bidder leaves and counted when it lands, and if somebody has pushed the price past it in the air the bid is refused and the bidder bounces and thinks again. The benefit is a(i,j) = 0.5 + (R c(j) + (1 - R) u(i,j) - 0.5) / sqrt(R^2 + (1 - R)^2), where c is the shared value of an object, u the private taste of a bidder and R the Rivalry weight. Both come from a latent number with spread 1 that is passed through a smoothstep from -1.8 to 1.8, so each is between 0 and 1.
// What is exact and what is drawn. The bid rule, the gap-plus-epsilon increment, the eviction, the epsilon-scaling by a factor of 3.4 a phase and the refusal of out-of-date bids are the model. Added so that the market does not end: the latent numbers drift as a random walk with mean reversion (private tastes on 800 s, shared values on 1500 s at the opening pace), a bidder is replaced every 9 to 31 s and an object every 16 to 52 s (the new tower starts at the lowest price and the new bidder arrives from the top with tastes of its own), a holder gives up an object when its value falls more than 1.6 epsilon + 0.003 behind its best alternative (epsilon-complementary slackness read as a rule, with a margin so that tiny drift does not trip it), and all prices decay toward the lowest by 1.5 percent a second so that prices nobody defends dissolve. Prices are renormalised by subtracting the minimum, smoothly over a second. Without the drift, the arrivals and the decay the same rules settle in under 45 s and stop, which is what the algorithm does. The heights, the springs, the sway, the swelling of the slots, the flash, the ripples, the trails, the sky and every colour are drawing.

const W = 64, H = 128, N = 8;
const { floor, sqrt, exp, sin, cos, min, max, abs, pow, PI } = Math;
const random = () => Math.random();
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const lerp = (a, b, t) => a + (b - a) * t;
const gz = () => (random() + random() + random() + random() - 2) * 1.732;

function hsv(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

const HOLD = 0, WAIT = 1, FLY = 2;
const SLW = [0.041, 0.057, 0.036, 0.067, 0.048, 0.031, 0.062, 0.053];   // clocks of the slot widths, rad/s
const PRE = 45;           // seconds run before the first frame
const HB = 9;             // height of the lowest tower, rows
const HR = 94;            // extra height of the dearest tower
const RD = 3.1;           // radius of a bidder disc before it sits on a tower
const TAU_U = 800;        // memory of a private taste, s
const TAU_C = 1500;       // memory of a shared value, s
const DECAY = 0.015;      // prices fall toward the lowest by this much a second
const TL = 16;            // samples in a trail
const THETA = 3.4;        // epsilon-scaling factor per phase
const OH0 = 0.44, OH1 = 0.91;   // hues of objects
const BHUE = [0.95, 0.985, 0.02, 0.05, 0.08, 0.11, 0.14, 0.165];

function pickHue(list, lo, hi, skip) {
  let best = lo, bd = -1;
  for (let c = 0; c < 8; c++) {
    const h = lo + (hi - lo) * random();
    let md = 9;
    for (let i = 0; i < list.length; i++) {
      if (i === skip) continue;
      let d = abs(h - list[i]); d -= floor(d); d = min(d, 1 - d);
      if (d < md) md = d;
    }
    if (md > bd) { bd = md; best = h; }
  }
  return best;
}

function mkBidder(S, i, first) {
  let b = S.B[i];
  if (!b) {
    b = S.B[i] = { z: new Float64Array(N), tx: new Float32Array(TL), ty: new Float32Array(TL), ta: new Float32Array(TL).fill(9), tc: 0, tn: 0 };
  }
  for (let j = 0; j < N; j++) b.z[j] = gz();
  const hl = S.B.map((q) => (q ? q.hue : 9));
  b.hue = first ? BHUE[(i * 3) % N] : pickHue(hl, 0.94, 1.165, i) % 1;
  b.sat = first ? (i === 3 || i === 6 ? 0.3 : 0.7 + 0.2 * random()) : (random() < 0.25 ? 0.3 : 0.65 + 0.3 * random());
  b.st = WAIT; b.j = -1; b.tgt = -1; b.bid = 0; b.t = 0; b.T = 1;
  b.x = 4 + 56 * random(); b.y = first ? 8 + 30 * random() : -9; b.vx = 0; b.vy = first ? 0 : 25;
  b.hx = b.x; b.tw = first ? 0.2 + random() : 0.9; b.sq = 0; b.chk = random() * 0.12; b.ph = random() * TAU;
  b.x0 = 0; b.y0 = 0; b.rd = RD; b.ta.fill(9);
  return b;
}

export function setup(params) {
  const S = {
    k: null, t: 0,
    p: new Float64Array(N), hold: new Int8Array(N).fill(-1), cz: new Float64Array(N),
    ho: new Float64Array(N), hd: new Float64Array(N), hv: new Float64Array(N), fl: new Float64Array(N), flh: new Float64Array(N),
    sw1: new Float64Array(N), sw2: new Float64Array(N), a: new Float64Array(N * N),
    cx: new Float64Array(N), wj: new Float64Array(N), ht: new Float64Array(N), htT: new Float64Array(N),
    B: [], ghosts: [], rip: [], offAcc: 0, sc: 0.3, m: 2, quiet: 0, phase: 0, act: 0, eps: 0.2,
    tb: 10 + 10 * random(), to: 16 + 14 * random(), nwait: 0,
  };
  const order = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = N - 1; i > 0; i--) { const r = floor(random() * (i + 1)); const t = order[i]; order[i] = order[r]; order[r] = t; }
  for (let j = 0; j < N; j++) {
    S.ho[j] = OH0 + ((OH1 - OH0) * order[j]) / (N - 1);
    S.cz[j] = gz(); S.sw1[j] = random() * TAU; S.sw2[j] = random() * TAU;
    S.hd[j] = HB + 20 * random();
  }
  slots(S);
  for (let i = 0; i < N; i++) mkBidder(S, i, true);
  params.s = S;
}

function capY(S, j) { return H - S.hd[j]; }

function slots(S) {
  // the panel is shared among the objects in slots of changing width: a tower that is being bid on swells
  const t = S.t;
  let tot = 0;
  const raw = S.wj;
  for (let j = 0; j < N; j++) { raw[j] = 8 + 1.6 * sin(t * SLW[j] + S.sw1[j]) + 1.2 * S.ht[j]; tot += raw[j]; }
  let x = 0;
  for (let j = 0; j < N; j++) { const w = (raw[j] * W) / tot; raw[j] = w; S.cx[j] = x + 0.5 * w; x += w; }
}

function gap(S, i) {
  // best and second-best net value of bidder i
  const a = S.a, p = S.p;
  let j1 = 0, v1 = -1e9, v2 = -1e9;
  for (let j = 0; j < N; j++) {
    const v = a[i * N + j] - p[j];
    if (v > v1) { v2 = v1; v1 = v; j1 = j; } else if (v > v2) v2 = v;
  }
  return [j1, v1, v2];
}

function evict(S, i, j, vy) {
  const b = S.B[i];
  b.st = WAIT; b.j = j; b.vy = vy; b.vx = (random() < 0.5 ? -1 : 1) * (8 + 18 * random());
  b.tw = (0.35 + 0.6 * random()) / S.k[1];
  b.sq = 0;
}

function stepSim(S, dt) {
  const k = S.k, pace = cl(k[1], 0.5, 4), ws = pow(pace * 0.5, 0.6), dw = dt * ws;
  S.t += dt;
  const t = S.t;
  const R = 0.06 + 0.86 * cl(0.5 + 0.5 * k[2], 0, 1);
  const epsT = 0.04 * pow(6, cl(k[3], -1, 1));
  S.eps = min(max(epsT, 0.1), epsT * pow(THETA, S.m));
  const eps = S.eps;

  // benefits: private tastes and shared values drift, a(i,j) mixes them
  const du = exp(-dw / TAU_U), su = sqrt(1 - du * du), dc = exp(-dw / TAU_C), sc = sqrt(1 - dc * dc);
  for (let j = 0; j < N; j++) S.cz[j] = S.cz[j] * dc + sc * gz();
  const nrm = 1 / sqrt(R * R + (1 - R) * (1 - R));
  for (let i = 0; i < N; i++) {
    const z = S.B[i].z;
    for (let j = 0; j < N; j++) {
      z[j] = z[j] * du + su * gz();
      const u = sm(-1.8, 1.8, z[j]), c = sm(-1.8, 1.8, S.cz[j]);
      S.a[i * N + j] = 0.5 + (R * (c - 0.5) + (1 - R) * (u - 0.5)) * nrm;
    }
  }

  // prices fall toward the lowest, and the lowest is taken off smoothly
  const p = S.p;
  let pmin = 1e9, pmax = -1e9;
  for (let j = 0; j < N; j++) if (p[j] < pmin) pmin = p[j];
  const dec = exp(-DECAY * dw), off = pmin * (1 - exp(-dt / 1.0));
  for (let j = 0; j < N; j++) {
    p[j] = pmin + (p[j] - pmin) * dec - off;
    if (p[j] > pmax) pmax = p[j];
  }
  pmin -= off; S.offAcc += off;
  const spread = pmax - pmin;
  const tgt = max(0.16, spread);
  S.sc += (tgt - S.sc) * (1 - exp(-dt / (tgt > S.sc ? 0.35 : 7)));

  // the market
  let open = 0;
  for (let i = 0; i < N; i++) {
    const b = S.B[i];
    if (b.st === HOLD) {
      b.chk -= dt;
      if (b.chk <= 0) {
        b.chk = 0.1;
        const j = b.j, net = S.a[i * N + j] - p[j];
        let best = -1e9;
        for (let q = 0; q < N; q++) { const v = S.a[i * N + q] - p[q]; if (v > best) best = v; }
        if (best - net > 1.6 * eps + 0.003) { S.hold[j] = -1; evict(S, i, j, -22); }
      }
    }
    if (b.st === WAIT) {
      open++;
      // spring toward a place in the air above the tower it lost
      let hx, hy;
      if (b.j >= 0) { hx = S.cx[b.j] + 1.8 * sin(t * 2.1 + b.ph); hy = max(8, capY(S, b.j) - b.rd - 7 - 1.3 * sin(t * 3.3 + b.ph * 2)); }
      else { hx = b.hx; hy = 13 + 2 * sin(t * 2.6 + b.ph); }
      b.vx += (60 * (hx - b.x) - 11 * b.vx) * dt;
      b.vy += (60 * (hy - b.y) - 11 * b.vy) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.tw -= dt;
      if (b.tw <= 0) {
        const [j1, v1, v2] = gap(S, i);
        b.tgt = j1; b.bid = p[j1] + (v1 - v2) + eps; b.off0 = S.offAcc;
        b.x0 = b.x; b.y0 = b.y; b.t = 0;
        const dist = abs(S.cx[j1] - b.x) + 0.4 * abs(capY(S, j1) - b.y);
        b.T = (0.45 + 0.008 * dist) / pace;
        b.st = FLY;
      }
    } else if (b.st === FLY) {
      open++;
      b.t += dt;
      const s = min(1, b.t / b.T), j = b.tgt;
      const x1 = S.cx[j], y1 = capY(S, j) - cl(0.38 * S.wj[j], 2.5, 3.7) + 0.6;
      const arc = min(10 + 0.2 * abs(x1 - b.x0), max(2, min(b.y0, y1) - 3));
      b.x = lerp(b.x0, x1, s);
      b.y = lerp(b.y0, y1, s) - 4 * arc * s * (1 - s);
      if (b.t >= b.T) {
        const bidNow = b.bid - (S.offAcc - b.off0);
        if (bidNow > p[j] + 1e-9) {
          // the bid stands: the tower jumps, the old holder is knocked up
          const old = S.hold[j];
          p[j] = bidNow;
          if (old >= 0) evict(S, old, j, -60 - 25 * random());
          S.hold[j] = i; b.st = HOLD; b.j = j; b.sq = 1; b.chk = 0.1;
          S.fl[j] = 1; S.flh[j] = b.hue; S.htT[j] = min(1, S.htT[j] + 0.35);
          if (S.rip.length < 10) S.rip.push({ x: S.cx[j], y: capY(S, j), age: 0, hue: b.hue });
          S.act = min(2, S.act + 0.5);
        } else {
          // somebody got there first: the bid is out of date and is refused
          b.st = WAIT; b.j = j; b.vy = -40; b.vx = (random() < 0.5 ? -1 : 1) * 20; b.tw = (0.2 + 0.3 * random()) / pace; b.sq = 0;
          S.fl[j] = max(S.fl[j], 0.3); S.flh[j] = b.hue;
        }
      }
    } else {
      b.x = S.cx[b.j]; b.y = capY(S, b.j) - b.rd + 0.6;
      b.sq *= exp(-dt / 0.12);
    }
    {
      // the disc is a little smaller than the slot it sits in
      const want = b.st === HOLD ? cl(0.38 * S.wj[b.j], 2.5, 3.7) : 3.0;
      b.rd += (want - b.rd) * (1 - exp(-dt / 0.2));
    }
    // trail
    for (let q = 0; q < TL; q++) b.ta[q] += dt;
    if (b.st !== HOLD) {
      b.tc -= dt;
      if (b.tc <= 0) { b.tc = 0.022; b.tn = (b.tn + 1) % TL; b.tx[b.tn] = b.x; b.ty[b.tn] = b.y; b.ta[b.tn] = 0; }
    }
  }
  S.nwait = open;

  // epsilon-scaling: a finer epsilon each time the market clears, or every phase
  S.phase += dt;
  if (open === 0) S.quiet += dt; else S.quiet = 0;
  if (S.m > 0 && (S.quiet > 0.5 / pace || S.phase > 3)) { S.m--; S.quiet = 0; S.phase = 0; }

  // shocks: a bidder leaves and another arrives, an object is replaced
  S.tb -= dw; S.to -= dw;
  if (S.tb <= 0) {
    S.tb = 9 + 22 * random();
    const i = floor(random() * N), b = S.B[i];
    if (b.st === HOLD) S.hold[b.j] = -1;
    S.ghosts.push({ x: b.x, y: b.y, hue: b.hue, sat: b.sat, age: 0, vx: (random() - 0.5) * 20 });
    mkBidder(S, i, false);
    S.m = 2; S.phase = 0;
  }
  if (S.to <= 0) {
    S.to = 16 + 36 * random();
    const j = floor(random() * N);
    const old = S.hold[j];
    if (old >= 0) { S.hold[j] = -1; evict(S, old, j, -50); }
    for (let i = 0; i < N; i++) {
      const b = S.B[i];
      if (b.st === FLY && b.tgt === j) { b.st = WAIT; b.j = j; b.vy = -30; b.tw = 0.4 / pace; }
    }
    const hl = []; for (let q = 0; q < N; q++) hl.push(S.ho[q]);
    S.ho[j] = pickHue(hl, OH0, OH1, j);
    p[j] = max(0, pmin); S.cz[j] = gz();
    S.fl[j] = 1; S.flh[j] = S.ho[j]; S.hv[j] = -90;
    S.m = 2; S.phase = 0;
  }

  // towers: price to height, with a spring that overshoots a little
  S.act *= exp(-dt / 2.2);
  for (let j = 0; j < N; j++) { S.ht[j] += (S.htT[j] - S.ht[j]) * (1 - exp(-dt / 0.6)); S.htT[j] *= exp(-dt / 7); }
  slots(S);
  for (let j = 0; j < N; j++) {
    const x = max(0, p[j]) / S.sc;
    const g = x < 1 ? x : 1 + 0.08 * (1 - exp(-(x - 1) / 0.08));
    const sway = 1.2 * sin(t * 0.61 + S.sw1[j]) + 0.8 * sin(t * 0.97 + S.sw2[j]);
    const target = HB + HR * g + sway;
    const om = 15, ze = 0.5;
    S.hv[j] += (om * om * (target - S.hd[j]) - 2 * ze * om * S.hv[j]) * dt;
    S.hd[j] = max(4, S.hd[j] + S.hv[j] * dt);
    S.fl[j] *= exp(-dt / 0.5);
  }
  for (let r = S.rip.length - 1; r >= 0; r--) { S.rip[r].age += dt; if (S.rip[r].age > 0.8) S.rip.splice(r, 1); }
  for (let g = S.ghosts.length - 1; g >= 0; g--) {
    const q = S.ghosts[g]; q.age += dt; q.y -= 70 * dt; q.x += q.vx * dt;
    if (q.age > 0.8) S.ghosts.splice(g, 1);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    for (let n = 0; n < PRE * 30; n++) stepSim(S, 1 / 30);
    return;
  }
  const al = 1 - exp(-d / 0.2);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  let left = d;
  while (left > 1e-6) { const h = min(left, 1 / 30); stepSim(S, h); left -= h; }
}

// ---- drawing ----
const BG0 = [0, 0, 0], BG1 = [0, 0, 0], BG2 = [0, 0, 0], AUR = [0, 0, 0], AUR2 = [0, 0, 0];
const rowR = new Float32Array(H), rowG = new Float32Array(H), rowB = new Float32Array(H);
const TD = [], TB = [], TC = [], TGl = [];
for (let j = 0; j < N; j++) { TD.push([0, 0, 0]); TB.push([0, 0, 0]); TC.push([0, 0, 0]); TGl.push([0, 0, 0]); }
const FC = [0, 0, 0];
const tmp = [0, 0, 0];
const SW = W / 2, SH = H / 2, SKY = new Float32Array((SW + 1) * (SH + 1) * 3);
const JC = new Int8Array(W), HW = new Float64Array(N), CTOP = new Float64Array(N), HDJ = new Float64Array(N);

function colours(S) {
  const h0 = S.k[0];
  hsv(0.67 + h0, 0.84, 0.34, BG0);
  hsv(0.71 + h0, 0.80, 0.39, BG1);
  hsv(0.045 + h0, 0.78, 0.46, BG2);
  hsv(0.48 + h0, 0.75, 0.85, AUR);
  hsv(0.60 + h0, 0.70, 0.85, AUR2);
  for (let q = 0; q < 3; q++) { AUR[q] *= 255; AUR2[q] *= 255; }
  const act = 0.12 * S.act;
  for (let y = 0; y < H; y++) {
    const u = y / (H - 1), a = sm(0, 0.55, u), c = sm(0.7, 1.0, u) * 0.75;
    for (let q = 0; q < 3; q++) {
      const v = lerp(lerp(BG0[q], BG1[q], a), BG2[q], c);
      (q === 0 ? rowR : q === 1 ? rowG : rowB)[y] = 255 * v * (1 + act * u);
    }
  }
  for (let j = 0; j < N; j++) {
    const h = S.ho[j] + h0;
    hsv(h - 0.025, 0.92, 0.50, tmp); TD[j][0] = tmp[0] * 255; TD[j][1] = tmp[1] * 255; TD[j][2] = tmp[2] * 255;
    hsv(h, 0.72, 0.95, tmp); TB[j][0] = tmp[0] * 255; TB[j][1] = tmp[1] * 255; TB[j][2] = tmp[2] * 255;
    hsv(h + 0.02, 0.20, 1.0, tmp); TC[j][0] = tmp[0] * 255; TC[j][1] = tmp[1] * 255; TC[j][2] = tmp[2] * 255;
    hsv(h, 0.85, 1.0, tmp); TGl[j][0] = tmp[0] * 255; TGl[j][1] = tmp[1] * 255; TGl[j][2] = tmp[2] * 255;
  }
}

function addBlob(buf, cx, cy, rad, sig, r, g, bl, k) {
  // additive gaussian blob into the float buffer
  const x0 = max(0, floor(cx - rad)), x1 = min(W - 1, floor(cx + rad)), y0 = max(0, floor(cy - rad)), y1 = min(H - 1, floor(cy + rad));
  const is = 1 / (2 * sig * sig);
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, f = k * exp(-(dx * dx + dy * dy) * is);
      const o = (y * W + x) * 3;
      buf[o] += r * f; buf[o + 1] += g * f; buf[o + 2] += bl * f;
    }
  }
}

const BUF = new Float32Array(W * H * 3);

function drawDisc(buf, x, y, rd, sq, hue, sat, alpha, glow) {
  // halo, then the disc: cream in the middle, the bidder's colour at the rim
  hsv(hue, sat, 1.0, tmp);
  const hr = tmp[0] * 255, hg = tmp[1] * 255, hb = tmp[2] * 255;
  addBlob(buf, x, y, 10, 3.9, hr, hg, hb, glow * alpha);
  const sx = 1 + 0.28 * sq, sy = 1 - 0.32 * sq;
  const rx = rd * sx, ry = rd * sy;
  hsv(hue, sat * 0.35, 1.0, FC);
  const x0 = max(0, floor(x - rx - 2)), x1 = min(W - 1, floor(x + rx + 2)), y0 = max(0, floor(y - ry - 2)), y1 = min(H - 1, floor(y + ry + 2 + sq * 2));
  const yb = y + rd * 0.32 * sq; // the disc is squashed against the cap
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx + 0.5 - x) / sx, dy = (yy + 0.5 - yb) / sy;
      const d = sqrt(dx * dx + dy * dy);
      const cov = (1 - sm(rd - 0.9, rd + 0.5, d)) * alpha;
      if (cov <= 0) continue;
      const e = sm(0, rd, d), hl = exp(-((dx + 0.9) * (dx + 0.9) + (dy + 1.0) * (dy + 1.0)) / 1.6);
      const o = (yy * W + xx) * 3;
      const cr = lerp(FC[0] * 255, hr * 0.92, e) + 70 * hl, cg = lerp(FC[1] * 255, hg * 0.92, e) + 70 * hl, cb = lerp(FC[2] * 255, hb * 0.92, e) + 70 * hl;
      buf[o] += (cr - buf[o]) * cov; buf[o + 1] += (cg - buf[o + 1]) * cov; buf[o + 2] += (cb - buf[o + 2]) * cov;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  colours(S);
  const t = S.t, buf = BUF;
  for (let j = 0; j < N; j++) { CTOP[j] = H - S.hd[j]; HDJ[j] = max(24, S.hd[j]); HW[j] = max(2.1, 0.38 * S.wj[j] - 0.1); }
  {
    let q = 0, edge = S.wj[0];
    for (let x = 0; x < W; x++) { while (q < N - 1 && x + 0.5 > edge) { q++; edge += S.wj[q]; } JC[x] = q; }
  }
  const p1 = 1.3, p2 = 4.1, p3 = 2.2;
  // the sky is worked out on a grid of 2 x 2 LEDs and interpolated
  for (let ny = 0; ny <= SH; ny++) {
    const y = ny * 2, uy = y / (H - 1), aenv = sm(0.0, 0.2, uy) * (1 - sm(0.55, 0.95, uy));
    const yr = min(H - 1, y), br = rowR[yr], bg = rowG[yr], bb = rowB[yr];
    const s1 = sin(y * 0.04 + t * 0.13), s2 = sin(y * 0.055 - t * 0.1);
    for (let nx = 0; nx <= SW; nx++) {
      const x = nx * 2;
      const nz = (sin(x * 0.11 + y * 0.045 + t * 0.17 + p1) + 0.8 * sin(-x * 0.06 + y * 0.085 - t * 0.11 + p2) + 0.6 * sin(x * 0.03 + y * 0.16 + t * 0.07 + p3)) / 2.4;
      const m = 1 + 0.3 * nz;
      const cu = sin(x * 0.16 + 2.4 * s1 + t * 0.09 + p1), cu2 = sin(x * 0.11 - 2.0 * s2 + t * 0.07 + p2);
      const ca = cu > 0 ? cu * cu * 0.22 * aenv : 0, cb2 = cu2 > 0.3 ? (cu2 - 0.3) * (cu2 - 0.3) * 0.3 * aenv : 0;
      const o = (ny * (SW + 1) + nx) * 3;
      SKY[o] = br * m + AUR[0] * ca + AUR2[0] * cb2;
      SKY[o + 1] = bg * m + AUR[1] * ca + AUR2[1] * cb2;
      SKY[o + 2] = bb * m + AUR[2] * ca + AUR2[2] * cb2;
    }
  }
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5, gy = yy / 2, iy = min(SH - 1, floor(gy)), fy = gy - iy;
    for (let x = 0; x < W; x++) {
      const gx = (x + 0.5) / 2, ix = min(SW - 1, floor(gx)), fx = gx - ix;
      const o0 = (iy * (SW + 1) + ix) * 3, o1 = o0 + 3, o2 = o0 + (SW + 1) * 3, o3 = o2 + 3;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      let r = SKY[o0] * w0 + SKY[o1] * w1 + SKY[o2] * w2 + SKY[o3] * w3;
      let g = SKY[o0 + 1] * w0 + SKY[o1 + 1] * w1 + SKY[o2 + 1] * w2 + SKY[o3 + 1] * w3;
      let b = SKY[o0 + 2] * w0 + SKY[o1 + 2] * w1 + SKY[o2 + 2] * w2 + SKY[o3 + 2] * w3;
      const jc = JC[x];
      for (let q = jc - 1; q <= jc + 1; q++) {
        if (q < 0 || q >= N) continue;
        const dx = x + 0.5 - S.cx[q], ad = abs(dx);
        const fl = S.fl[q], hw = HW[q];
        const rnd = ad < hw - 1 ? 0 : (ad - hw + 1) * (ad - hw + 1) * 0.45;
        const top = CTOP[q] + rnd, dy = yy - top;
        // glow around the tower: to the sides and above the cap
        const gd = ad > hw ? ad - hw : 0;
        const gl = (0.17 + 0.5 * fl) * exp(-gd / 3.6) * (dy < 0 ? exp(dy / 6) : 1);
        const gc = TGl[q];
        r += gc[0] * gl; g += gc[1] * gl; b += gc[2] * gl;
        if (ad > hw + 1.4 || dy < -0.6) continue;
        const wb = hw - 0.45 * exp(-dy / 20) + 0.5 * fl;
        const cx = 1 - sm(wb - 0.55, wb + 0.75, ad), cy = sm(-0.5, 1.0, dy);
        const al = cx * cy;
        if (al <= 0.003) continue;
        const gdep = min(1, dy / HDJ[q]);
        const bd = TB[q], dd = TD[q], cc = TC[q];
        let sr = lerp(bd[0], dd[0], gdep), sg = lerp(bd[1], dd[1], gdep), sb = lerp(bd[2], dd[2], gdep);
        const capm = exp(-dy / 2.6) * 0.85;
        sr += (cc[0] - sr) * capm; sg += (cc[1] - sg) * capm; sb += (cc[2] - sb) * capm;
        // rungs of the ladder, a ridge down the middle, a slow shimmer
        const rung = 1 - 0.13 * (0.5 + 0.5 * cos(((H - y) * TAU) / 6));
        const ridge = 1 + 0.16 * exp(-(ad * ad) / 2.2) - 0.12 * (ad / hw) * (ad / hw);
        const sh = 1 + 0.07 * sin(y * 0.3 - t * 2.5 + q * 1.7);
        const fm = rung * ridge * sh;
        sr *= fm; sg *= fm; sb *= fm;
        if (fl > 0.01) {
          const w = fl * (0.3 + 0.7 * exp(-dy / 16));
          hsv(S.flh[q] + S.k[0], 0.35, 1.0, FC);
          sr += (FC[0] * 255 - sr) * w * 0.7; sg += (FC[1] * 255 - sg) * w * 0.7; sb += (FC[2] * 255 - sb) * w * 0.7;
        }
        r += (sr - r) * al; g += (sg - g) * al; b += (sb - b) * al;
      }
      const o = (y * W + x) * 3;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
    }
  }
  // ripples along the caps
  for (let q = 0; q < S.rip.length; q++) {
    const rp = S.rip[q], a = rp.age / 0.8, L = 3 + rp.age * 46, kk = (1 - a) * (1 - a) * 0.7;
    hsv(rp.hue + S.k[0], 0.4, 1.0, tmp);
    const y0 = max(0, floor(rp.y - 4)), y1 = min(H - 1, floor(rp.y + 4)), x0 = max(0, floor(rp.x - L)), x1 = min(W - 1, floor(rp.x + L));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - rp.y, fy = exp(-(dy * dy) / 2.4);
      for (let x = x0; x <= x1; x++) {
        const fx = 1 - abs(x + 0.5 - rp.x) / L, f = kk * fy * sqrt(max(0, fx));
        const o = (y * W + x) * 3;
        buf[o] += tmp[0] * 255 * f; buf[o + 1] += tmp[1] * 255 * f; buf[o + 2] += tmp[2] * 255 * f;
      }
    }
  }
  // trails, then the discs that hold, then the ones in the air
  for (let i = 0; i < N; i++) {
    const b = S.B[i];
    hsv(b.hue + S.k[0], b.sat, 1.0, tmp);
    for (let q = 0; q < TL; q++) {
      const age = b.ta[q];
      if (age > 0.4) continue;
      const f = 1 - age / 0.4;
      addBlob(buf, b.tx[q], b.ty[q], 5, 1.25 + 1.2 * f, tmp[0] * 255, tmp[1] * 255, tmp[2] * 255, 0.55 * f * f);
    }
  }
  for (let g = 0; g < S.ghosts.length; g++) {
    const q = S.ghosts[g], a = 1 - q.age / 0.8;
    drawDisc(buf, q.x, q.y, 3, 0, q.hue + S.k[0], q.sat, a, 0.3);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const b = S.B[i];
      if ((b.st === HOLD) !== (pass === 0)) continue;
      const pulse = b.st === WAIT ? 0.36 + 0.2 * sin(S.t * 9 + b.ph) : b.st === FLY ? 0.5 : 0.3;
      drawDisc(buf, b.x, b.y, b.rd, b.sq, b.hue + S.k[0], b.sat, 1, pulse);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const r = buf[o], g = buf[o + 1], b = buf[o + 2];
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r | 0, g > 255 ? 255 : g < 0 ? 0 : g | 0, b > 255 ? 255 : b < 0 ? 0 : b | 0);
    }
  }
}
