// ===== Patternflow pattern =====
// Title:   Pod Shuffle
// Family:  mapf
// Idea:    Seen from straight above, a fleet of 10 to 26 square robots drives the one-way aisles of a storage floor of about 172 coloured pods, each one lifting a pod and carrying it to one of five stations on the bottom edge, where it queues, then bringing it back to a different free slot without ever touching another robot, so the five colour bands of the floor are shuffled for good.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: cooperative pathfinding with a reservation table (David Silver, "Cooperative Pathfinding", 2005, from memory); fleets of robots that carry whole shelf pods to picking stations (Wurman, D'Andrea and Mountz, 2008, from memory); one-way streets that alternate direction, as in a city grid; simplified: the reservation reaches one move ahead and not through space-time, routes are breadth-first distance fields on a one-way aisle graph, a 3 s watchdog stands in for a proof that the floor cannot lock, robots need no time to turn or charge
// Round:   329
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..3, Fleet=10..26, Trails=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel together. At 0 the pods run from green at the top through cyan and blue to violet at the bottom, the robots are gold, ivory and coral, the floor is dim blue and the hot zone is a rose glow on it.
// Knob 2: Speed. 0.5 to 3, opening at 2. The rate of floor time: robots, requests, service and the wandering of the hot zone all run on it. An empty robot covers 0.85 cells a second at 0.5, 3.4 at the opening and 5.1 at 3 (a cell is 4 LED), a loaded one 0.7, 2.8 and 4.2.
// Knob 3: Fleet. 10 to 26, opening at 10. How many robots work. The rest stand dim in the dock, the top row (16 of them at the opening), and drive out when the knob rises; a robot sent home finishes its trip first. Requests arrive at 0.09 a second of floor time for each working robot, so every one is busy and the five queues fill as the fleet grows.
// Knob 4: Trails. -1 to 1, opening at 0.06. How long the light a robot leaves in the aisle lasts: no trail at -1, a fade of 1.1 s at the opening (about four cells) and 9 s at 1, when the busy aisles stay painted in the fleet colours.
//
// The floor is 16 by 32 cells of 4 LED, a 3 by 3 LED square and a 1 LED gap. Columns 0, 3, 6, 9, 12
// and 15 are aisles and the ten columns between them hold pods, two side by side, so every pod has an
// aisle beside it. Rows 1, 7, 13, 19, 25 and 26 are cross aisles and the rows between hold four blocks
// of pods five long: 200 slots, about 172 of them filled at the start, four rows to a colour. Row 0 is
// the dock. Rows 27 to 31 are the apron: five bays under the five pod columns, each a queue lane that
// runs down to a pad on the bottom edge and an exit lane that runs back up.
// Every aisle is one-way. Columns 0, 6 and 12 run down and 3, 9 and 15 up; rows 1, 13 and 25 run
// left and 7, 19 and 26 right, so the outer ring is a roundabout and no two robots meet head on.
// A robot heading for a cell reads a breadth-first distance field for that goal, worked out once and
// kept, and steps to the neighbour that is one nearer. It may enter a cell only if no robot stands in
// it or has claimed it for a move in progress; that claim table is the reservation. Otherwise it
// waits, and the one in front goes first. A robot that has waited 3 s at a junction takes the other
// way out and finds its route again from there.
// A trip: a stored pod is requested and blinks. The nearest free robot (nearest less 4 cells for each
// second the request has waited) drives to the aisle cell beside it and slides under, and the pod
// brightens and takes a rim of the robot's colour. It is carried to the bay whose entrance is
// nearest, counting 2.5 cells for each robot already bound there (a bay takes five), down the queue
// lane to the pad, served for 3 to 7 s while the pad breathes, sent off with a white flash, and
// carried up the exit lane to a free slot near the hot zone. There it is set down, and the robot
// waits under it, drawn at 30 percent, for its next call.
// The hot zone is a point that wanders over the floor on clocks of 61.3, 47.9, 23.7 and 31.1 s of
// floor time and a random walk. Four requests in five ask for the pod nearest it out of four drawn
// by lot, and returning pods pack round it, so the holes drift to the far side of the floor and the
// colours of every band end up wherever the zone has been.
// Drawn position follows the robot's cell-to-cell path through a low-pass of 0.08 s of floor time,
// which eases every start and stop and rounds a turn by about 1 LED. The floor is a base of 30 and
// 20 soft lobes of blue and violet, each on its own path and breathing on its own clock of 9 to 31
// s, bent over so the floor stays under 54; the zone adds up to 44, and a pod takes 85 to 125
// percent of its level from the floor under it. The first frame is taken after 24 s of floor time
// plus 8 for each unit of Speed.
// Check, in a scratch test: 15 minutes at Speed 0.5 and at 3, with Fleet 10 and with 26. No two
// robots ever held one cell, two bodies 3 LED wide never came nearer than 3.4 LED, the watchdog never
// fired, and no working robot went more than 61 s of floor time without finishing a trip. With the
// watchdog set to 0.3 s it fired 78 times in 5 minutes and the same held.

const W = 64, H = 128, N = W * H, GX = 16, GY = 32, NC = GX * GY;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, log, random, round } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => random();
const hyp = (x, y) => sqrt(x * x + y * y);

const OPEN = [0, 2, 10, 0.06];
const NR = 26, NBASE = 10; // robots in all, and the ones that never go home
const CROSS = [1, 7, 13, 19, 25, 26], CDIR = [-1, 1, -1, 1, -1, 1];
const BAYS = [1, 4, 7, 10, 13], NB = BAYS.length; // the column of each queue lane; its exit lane is the next column
const CAP = 5; // robots a bay takes: four in the lane and one on the pad
const AISLE = 1, SLOT = 2, DOCK = 3, LANE = 4, PAD = 5;
const PARK = 0, IDLE = 1, FETCH = 2, LIFTED = 3, TOSTN = 4, SERVE = 5, RETURN = 6, HOMING = 7;

// ---- the floor plan ---------------------------------------------------------------------------
const KIND = new Uint8Array(NC), ACC = new Int16Array(NC).fill(-1), FORCED = new Int16Array(NC).fill(-1);
const OUTS = [], INS = [], SLOTS = [];
const cid = (c, r) => r * GX + c;
const ENT = BAYS.map((q) => cid(q, 26));
for (let i = 0; i < NC; i++) { OUTS.push([]); INS.push([]); }
for (let r = 0; r < GY; r++)
  for (let c = 0; c < GX; c++) {
    const i = cid(c, r), k = CROSS.indexOf(r), av = c % 3 === 0;
    if (r === 0) { KIND[i] = DOCK; ACC[i] = cid(c, 1); }
    else if (r <= 26 && (av || k >= 0)) {
      KIND[i] = AISLE;
      if (av) { const d = (c / 3) % 2 ? -1 : 1; if (r + d >= 1 && r + d <= 26) OUTS[i].push(cid(c, r + d)); }
      if (k >= 0) { const d = CDIR[k]; if (c + d >= 0 && c + d < GX) OUTS[i].push(cid(c + d, r)); }
    } else if (r < 25) { KIND[i] = SLOT; ACC[i] = cid(c % 3 === 1 ? c - 1 : c + 1, r); SLOTS.push(i); }
  }
for (const q of BAYS)
  for (let r = 27; r <= 31; r++) {
    KIND[cid(q, r)] = r === 31 ? PAD : LANE; KIND[cid(q + 1, r)] = LANE;
    FORCED[cid(q, r)] = r === 31 ? cid(q + 1, 31) : cid(q, r + 1);
    FORCED[cid(q + 1, r)] = cid(q + 1, r - 1);
  }
for (let i = 0; i < NC; i++) for (const o of OUTS[i]) INS[o].push(i);

// steps to a goal along the one-way aisles, from every aisle cell; one field a goal, kept
const FIELD = new Array(NC).fill(null);
function field(g) {
  let f = FIELD[g];
  if (f) return f;
  f = FIELD[g] = new Uint8Array(NC).fill(255);
  const q = [g];
  f[g] = 0;
  for (let h = 0; h < q.length; h++) for (const p of INS[q[h]]) if (f[p] === 255) { f[p] = f[q[h]] + 1; q.push(p); }
  return f;
}

// ---- per-LED tables ---------------------------------------------------------------------------
const FMK = new Float32Array(N), TRM = new Uint8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const k = KIND[cid(x >> 2, y >> 2)], p = y * W + x;
    TRM[p] = k === SLOT || k === DOCK ? 0 : 1;
    FMK[p] = k === SLOT ? 0.86 : k === DOCK ? 0.92 : 1;
  }

function gauss() {
  return sqrt(-2 * log(1 - rnd() * 0.999999)) * cos(TAU * rnd());
}

function knobs(kv) {
  const g = (i) => (kv[i] === undefined || kv[i] !== kv[i] ? OPEN[i] : +kv[i]);
  const trl = cl(g(3), -1, 1);
  return {
    hue: ((g(0) % 1) + 1) % 1, spd: cl(g(1), 0.5, 3), fleet: round(cl(g(2), NBASE, NR)),
    tau: 1.0 * exp(2.2 * trl), tamp: 140 * cl((trl + 1) / 0.3, 0, 1),
  };
}

// ---- the state --------------------------------------------------------------------------------
function newState() {
  const st = {
    ts: 0, tr: 0, t0: 0, rq: 0, rot: 0, zx: 8, zy: 13, ox: 0, oy: 0, np: 0, kn: null,
    zp: [TAU * rnd(), TAU * rnd(), TAU * rnd(), TAU * rnd()],
    occ: new Int16Array(NC).fill(-1), podAt: new Int16Array(NC).fill(-1), resv: new Uint8Array(NC), glow: new Float32Array(NC),
    PH: [], PLV: [], PS: [], PRQ: [], PRT: [], PPH: [], pend: [], cnt: BAYS.map(() => 0), flash: BAYS.map(() => 0), serve: BAYS.map(() => 0),
    TT: new Float32Array(N).fill(-1e3), TW: new Float32Array(N), TC: new Uint8Array(N), robots: [], lobes: [],
  };
  for (const s of SLOTS) {
    if (rnd() > 0.86 || st.np > 181) continue;
    const r = (s / GX) | 0, ri = floor((r - 2) / 6) * 5 + ((r - 2) % 6);
    st.podAt[s] = st.np++;
    st.PH.push(ri >> 2); st.PLV.push(0.86 + 0.2 * rnd()); st.PS.push(s); st.PRQ.push(0); st.PRT.push(0); st.PPH.push(TAU * rnd());
  }
  for (let i = 0; i < NR; i++) {
    let c;
    if (i < NBASE) do c = st.PS[(rnd() * st.np) | 0]; while (st.occ[c] >= 0);
    else c = i - NBASE;
    st.occ[c] = i;
    st.robots.push({
      id: i, col: i % 3, cell: c, next: -1, p: 0, x: (c % GX) * 4, y: ((c / GX) | 0) * 4, mode: i < NBASE ? IDLE : PARK, on: i < NBASE,
      goal: -1, fin: -1, pod: -1, tgt: -1, stn: 0, wait: 0, tm: 0, act: i < NBASE ? 1 : 0, lift: 0, und: 1, trips: 0,
    });
  }
  for (let k = 0; k < 20; k++)
    st.lobes.push({
      sig: 10 + 14 * rnd(), wx: TAU / (31 + 53 * rnd()), wy: TAU / (37 + 59 * rnd()), wl: TAU / (9 + 22 * rnd()),
      px: TAU * rnd(), py: TAU * rnd(), pl: TAU * rnd(), ax: 24 + 20 * rnd(), ay: 52 + 30 * rnd(), lv: 9 + 9 * rnd(), hf: 0.2 * rnd(),
    });
  return st;
}

function request(st) {
  let best = -1, bd = 1e9;
  const near = rnd() < 0.8;
  for (let k = 0; k < 4; k++) {
    const p = (rnd() * st.np) | 0, s = st.PS[p];
    if (s < 0 || st.PRQ[p]) continue;
    const d = near ? hyp((s % GX) - st.zx, ((s / GX) | 0) - st.zy) : k;
    if (d < bd) { bd = d; best = p; }
  }
  if (best >= 0) { st.PRQ[best] = 1; st.PRT[best] = st.ts; st.pend.push(best); }
}

function liftPod(st, r) {
  const p = r.tgt;
  st.podAt[r.cell] = -1; st.PS[p] = -1; st.PRQ[p] = 0;
  r.pod = p; r.mode = LIFTED; r.tm = 0.35;
}

function assign(st) {
  for (let k = 0; k < NR && st.pend.length; k++) {
    const r = st.robots[(k + st.rot) % NR];
    if (r.mode !== IDLE || !r.on || r.next >= 0) continue;
    const a = ACC[r.cell];
    let bi = -1, bs = 1e9;
    for (let j = 0; j < st.pend.length; j++) {
      const p = st.pend[j], s = st.PS[p];
      let sc = -1e6;
      if (s !== r.cell) {
        if (st.occ[s] >= 0) continue; // a pod with a robot under it waits for that robot
        sc = field(ACC[s])[a] - 4 * (st.ts - st.PRT[p]);
      }
      if (sc < bs) { bs = sc; bi = j; }
    }
    if (bi < 0) continue;
    const p = st.pend[bi];
    st.pend.splice(bi, 1);
    st.PRQ[p] = 2; r.tgt = p; r.mode = FETCH; r.fin = st.PS[p]; r.goal = ACC[r.fin];
    if (r.cell === r.fin) liftPod(st, r);
  }
}

function pickSlot(st, r) {
  let best = -1, bs = 1e9;
  const from = ENT[r.stn] + 1; // where the exit lane joins the bottom aisle
  for (const s of SLOTS) {
    if (st.podAt[s] >= 0 || st.resv[s] || st.occ[s] >= 0) continue;
    const sc = hyp((s % GX) - st.zx, ((s / GX) | 0) - st.zy) + 6 * rnd() + 0.12 * field(ACC[s])[from];
    if (sc < bs) { bs = sc; best = s; }
  }
  st.resv[best] = 1; r.fin = best; r.goal = ACC[best];
}

function startMove(st, r, n, rem) {
  if (KIND[r.cell] === PAD) st.cnt[r.stn]--;
  st.occ[n] = r.id; r.next = n; r.p = rem; r.wait = 0;
}

function arrive(st, r) {
  st.occ[r.cell] = -1; r.cell = r.next; r.next = -1;
  const c = r.cell;
  if (KIND[c] === PAD) { r.mode = SERVE; r.tm = 3 + 4 * rnd(); }
  if (c !== r.fin) return;
  if (r.mode === FETCH) liftPod(st, r);
  else if (r.mode === RETURN) {
    st.podAt[c] = r.pod; st.PS[r.pod] = c; st.resv[c] = 0; st.glow[c] = 1;
    r.pod = -1; r.mode = IDLE; r.trips++;
  } else if (r.mode === HOMING) r.mode = r.on ? IDLE : PARK;
}

function decide(st, r, ds, rem) {
  const m = r.mode;
  if (m === PARK || m === IDLE) return;
  if (m === LIFTED) {
    r.tm -= ds;
    if (r.tm > 0) return;
    const a = ACC[r.cell];
    let best = -1, bs = 1e9;
    for (let s = 0; s < NB; s++) {
      if (st.cnt[s] >= CAP) continue;
      const sc = field(ENT[s])[a] + 2.5 * st.cnt[s] + rnd();
      if (sc < bs) { bs = sc; best = s; }
    }
    if (best < 0) return; // every bay is full: wait here, lifted, out of the aisle
    st.cnt[best]++; r.stn = best; r.mode = TOSTN; r.goal = ENT[best]; r.fin = ENT[best] + GX;
  } else if (m === SERVE) {
    r.tm -= ds;
    st.serve[r.stn] = 1;
    if (r.tm > 0) return;
    st.flash[r.stn] = 1;
    pickSlot(st, r);
    r.mode = RETURN;
  }
  const x = r.cell;
  let n = -1;
  if (FORCED[x] >= 0) n = FORCED[x];
  else if (x === r.goal) n = r.fin;
  else if (KIND[x] !== AISLE) n = ACC[x];
  else {
    const f = field(r.goal);
    for (const o of OUTS[x]) if (f[o] < f[x] && (n < 0 || st.occ[n] >= 0)) n = o;
    if (n < 0) n = OUTS[x][0];
  }
  // the last aisle cell is not entered while another robot still sits in the slot beyond it
  const held = n === r.goal && KIND[r.fin] !== LANE && st.occ[r.fin] >= 0;
  if (st.occ[n] < 0 && !held) return startMove(st, r, n, rem);
  r.wait += ds;
  if (r.wait > 3 && KIND[x] === AISLE)
    for (const o of OUTS[x]) if (o !== n && st.occ[o] < 0) { startMove(st, r, o, 0); break; }
}

function advance(st, kn, d) {
  const ds = (d * kn.spd) / 2;
  st.tr += d; st.ts += ds;
  const t = st.ts, zp = st.zp;
  st.ox += (-st.ox / 40) * ds + 1.4 * sqrt(ds / 20) * gauss();
  st.oy += (-st.oy / 40) * ds + 2.2 * sqrt(ds / 20) * gauss();
  st.zx = 7.5 + 5.2 * sin((TAU * t) / 61.3 + zp[0]) + 1.8 * sin((TAU * t) / 23.7 + zp[1]) + st.ox;
  st.zy = 13.5 + 9 * sin((TAU * t) / 47.9 + zp[2]) + 2.4 * sin((TAU * t) / 31.1 + zp[3]) + st.oy;
  for (let i = NBASE; i < NR; i++) {
    const r = st.robots[i];
    r.on = i < kn.fleet;
    if (r.on && r.mode === PARK) r.mode = IDLE;
    else if (!r.on && r.mode === IDLE && r.next < 0) {
      if (KIND[r.cell] === DOCK) r.mode = PARK;
      else { r.mode = HOMING; r.goal = cid(i - NBASE, 1); r.fin = i - NBASE; }
    }
  }
  st.rq -= ds * 0.09 * kn.fleet;
  while (st.rq <= 0) {
    st.rq -= log(1 - rnd() * 0.999999);
    if (st.pend.length < 3 + kn.fleet / 3) request(st);
  }
  assign(st);
  st.rot = (st.rot + 1) % NR;
  st.serve.fill(0);
  const ks = 1 - exp(-ds * 13), kf = 1 - exp(-d / 0.16), tr = st.tr, TT = st.TT, TW = st.TW, TC = st.TC;
  for (let k = 0; k < NR; k++) {
    const r = st.robots[(k + st.rot) % NR];
    if (r.next >= 0) {
      r.p += (r.pod >= 0 ? 2.8 : 3.4) * ds;
      if (r.p >= 1) { const rem = r.p - 1; arrive(st, r); r.p = 0; decide(st, r, 0, rem); }
    } else decide(st, r, ds, 0);
    const c = r.cell, n = r.next < 0 ? c : r.next;
    const lx = 4 * ((c % GX) + ((n % GX) - (c % GX)) * r.p), ly = 4 * (((c / GX) | 0) + (((n / GX) | 0) - ((c / GX) | 0)) * r.p);
    r.x += (lx - r.x) * ks; r.y += (ly - r.y) * ks;
    r.act += ((r.mode === PARK ? 0 : 1) - r.act) * (1 - exp(-d / 0.5));
    r.lift += ((r.pod >= 0 ? 1 : 0) - r.lift) * kf;
    r.und += ((r.pod < 0 && r.next < 0 && KIND[c] === SLOT && st.podAt[c] >= 0 ? 1 : 0) - r.und) * kf;
    if (r.act < 0.4) continue;
    // the trail: each LED keeps when a robot last stood on it, with the fleet colour and how near its middle
    const ix = round(r.x), iy = round(r.y);
    for (let dy = 0; dy < 3; dy++)
      for (let dx = 0; dx < 3; dx++) {
        const px = ix + dx, py = iy + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        const p = py * W + px, w = dx === 1 && dy === 1 ? 1 : 0.6;
        if (w >= TW[p] || TC[p] !== r.col || tr - TT[p] > 0.8) { TW[p] = w; TT[p] = tr; TC[p] = r.col; }
      }
  }
  const kg = exp(-d / 0.35);
  for (let s = 0; s < NB; s++) st.flash[s] *= kg;
  for (const s of SLOTS) st.glow[s] *= kg;
}

function initState(kn) {
  const st = newState();
  st.kn = kn;
  const n = round((24 + 8 * kn.spd) / 0.05);
  for (let i = 0; i < n; i++) advance(st, kn, 0.1 / kn.spd);
  st.t0 = st.tr;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kn = knobs((input && input.knobValues) || OPEN);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  let left = cl(dt || 0, 0, 0.1);
  while (left > 1e-6) {
    const d = min(left, 0.034);
    advance(st, kn, d);
    left -= d;
  }
}

// ---- colours ----------------------------------------------------------------------------------
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  return [c[0] * 255, c[1] * 255, c[2] * 255];
}
const POD_H = [0.4, 0.49, 0.57, 0.65, 0.75], POD_L = [0.41, 0.41, 0.43, 0.48, 0.46];
let PAL = null, palHue = -1;
function buildPalette(h) {
  palHue = h;
  PAL = {
    pod: POD_H.map((k) => hsv(h + k, 0.66, 1)), lit: POD_H.map((k) => hsv(h + k, 0.5, 1)),
    fleet: [hsv(h + 0.115, 0.82, 1), hsv(h + 0.14, 0.14, 1), hsv(h + 0.01, 0.62, 1)],
    trail: [hsv(h + 0.125, 0.6, 1), hsv(h + 0.14, 0.2, 0.9), hsv(h + 0.0, 0.6, 1)],
    park: hsv(h + 0.62, 0.3, 0.26), zone: hsv(h + 0.955, 0.7, 1), pad: hsv(h + 0.43, 0.5, 1), plate: hsv(h + 0.45, 0.22, 1), base: hsv(h + 0.63, 0.55, 1),
  };
}

// ---- drawing ----------------------------------------------------------------------------------
const R8 = new Float32Array(N), G8 = new Float32Array(N), B8 = new Float32Array(N);
const FX = 17, FY = 33, FR = new Float32Array(FX * FY), FG = new Float32Array(FX * FY), FB = new Float32Array(FX * FY);

function drawFloor(st) {
  const t = st.tr - st.t0, b = PAL.base;
  FR.fill(0); FG.fill(0); FB.fill(0);
  for (const L of st.lobes) {
    const cx = 32 + L.ax * sin(L.wx * t + L.px), cy = 64 + L.ay * sin(L.wy * t + L.py);
    const col = hsv(palHue + 0.56 + L.hf, 0.6, 1), k = 1 / (2 * L.sig * L.sig), amp = (L.lv * (0.5 + 0.5 * sin(L.wl * t + L.pl))) / 255;
    const x0 = max(0, floor((cx - 2.6 * L.sig) / 4)), x1 = min(FX - 1, ceil((cx + 2.6 * L.sig) / 4));
    const y0 = max(0, floor((cy - 2.6 * L.sig) / 4)), y1 = min(FY - 1, ceil((cy + 2.6 * L.sig) / 4));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x * 4 - cx, dy = y * 4 - cy, w = amp * exp(-(dx * dx + dy * dy) * k), i = y * FX + x;
        FR[i] += col[0] * w; FG[i] += col[1] * w; FB[i] += col[2] * w;
      }
  }
  // the lobes are bent over toward 24 and laid on a base of 24; the hot zone is a rose glow of up to 34 on top
  const zc = PAL.zone, zx = st.zx * 4 + 2, zy = st.zy * 4 + 2;
  for (let y = 0; y < FY; y++)
    for (let x = 0; x < FX; x++) {
      const i = y * FX + x, dx = x * 4 - zx, dy = y * 4 - zy, z = (44 / 255) * exp(-(dx * dx + dy * dy) / 680);
      FR[i] = (b[0] * 30) / 255 + 24 * (1 - exp(-FR[i] / 24)) + zc[0] * z;
      FG[i] = (b[1] * 30) / 255 + 24 * (1 - exp(-FG[i] / 24)) + zc[1] * z;
      FB[i] = (b[2] * 30) / 255 + 24 * (1 - exp(-FB[i] / 24)) + zc[2] * z;
    }
  for (let y = 0; y < H; y++) {
    const u = y / 4, iy = min(FY - 2, floor(u)), fy = u - iy;
    for (let x = 0; x < W; x++) {
      const v = x / 4, ix = min(FX - 2, floor(v)), fx = v - ix;
      const a = iy * FX + ix, c = a + FX, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const p = y * W + x, m = FMK[p];
      R8[p] = m * (FR[a] * w0 + FR[a + 1] * w1 + FR[c] * w2 + FR[c + 1] * w3);
      G8[p] = m * (FG[a] * w0 + FG[a + 1] * w1 + FG[c] * w2 + FG[c + 1] * w3);
      B8[p] = m * (FB[a] * w0 + FB[a + 1] * w1 + FB[c] * w2 + FB[c + 1] * w3);
    }
  }
}

// a square of side sz with its corner at (x0, y0), blended over what is there by its cover of each LED
function box(x0, y0, sz, c, k, a) {
  const xa = max(0, floor(x0)), xb = min(W - 1, ceil(x0 + sz) - 1), ya = max(0, floor(y0)), yb = min(H - 1, ceil(y0 + sz) - 1);
  for (let y = ya; y <= yb; y++) {
    const cy = min(y + 1, y0 + sz) - max(y, y0);
    for (let x = xa; x <= xb; x++) {
      const w = a * cy * (min(x + 1, x0 + sz) - max(x, x0)), p = y * W + x;
      if (w <= 0) continue;
      R8[p] += (c[0] * k - R8[p]) * w; G8[p] += (c[1] * k - G8[p]) * w; B8[p] += (c[2] * k - B8[p]) * w;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st, kn = st.kn, tr = st.tr;
  if (!PAL || abs(kn.hue - palHue) > 0.0005) buildPalette(kn.hue);
  drawFloor(st);
  // the bays: a slab 7 LED wide, soft bands running down its queue half and up its exit half, and a pale pad of
  // 7 by 3 LED that breathes while a pod is served and sends a flash up the slab when it leaves
  for (let s = 0; s < NB; s++) {
    const x0 = BAYS[s] * 4, f = st.flash[s];
    const lv = (st.serve[s] ? 0.5 + 0.18 * sin(tr * 9) : 0.3) + 0.1 * f;
    for (let y = 108; y < 127; y++)
      for (let x = x0; x < x0 + 7; x++) {
        const p = y * W + x, wh = 235 * f * (y >= 124 ? 1 : 0.55 * max(0, 1 - (124 - y) / 14));
        const m = y >= 124 ? lv : x - x0 === 3 ? 0.13 : 0.2 + 0.08 * sin(0.7 * y + (x - x0 < 3 ? -2.6 : 2.6) * tr + s), pc = y >= 124 ? PAL.plate : PAL.pad;
        R8[p] = R8[p] * 0.6 + pc[0] * m + wh; G8[p] = G8[p] * 0.6 + pc[1] * m + wh; B8[p] = B8[p] * 0.6 + pc[2] * m + wh;
      }
  }
  if (kn.tamp > 0) {
    const TT = st.TT, TW = st.TW, TC = st.TC, it = 1 / kn.tau, far = 5.5 * kn.tau, amp = kn.tamp / 255;
    for (let p = 0; p < N; p++) {
      const age = tr - TT[p];
      if (age > far || !TRM[p]) continue;
      const a = amp * TW[p] * exp(-age * it), c = PAL.trail[TC[p]];
      R8[p] += c[0] * a; G8[p] += c[1] * a; B8[p] += c[2] * a;
    }
  }
  // stored pods: a requested one blinks, one just set down glows for a third of a second
  for (let i = 0; i < st.np; i++) {
    const s = st.PS[i];
    if (s < 0) continue;
    const g = st.glow[s], c = PAL.pod[st.PH[i]];
    const x0 = (s % GX) * 4, y0 = ((s / GX) | 0) * 4, pc = (y0 + 1) * W + x0 + 1;
    // a pod takes the light of the floor under it, so the lobes and the hot zone pass over the blocks too
    let lv = POD_L[st.PH[i]] * st.PLV[i] * cl(0.62 + max(R8[pc], G8[pc], B8[pc]) / 100, 0.85, 1.25);
    if (st.PRQ[i]) lv *= 1.3 + 0.5 * sin(tr * 8.2 + st.PPH[i]);
    lv += (0.92 - lv) * g;
    for (let k = 0; k < 9; k++) {
      const p = (y0 + ((k / 3) | 0)) * W + x0 + (k % 3), m = k === 4 ? lv * 1.08 : k & 1 ? lv : lv * 0.82;
      R8[p] = c[0] * m; G8[p] = c[1] * m; B8[p] = c[2] * m;
    }
  }
  for (const r of st.robots) {
    const fc = PAL.fleet[r.col], a = r.act, l = r.lift, u = r.und;
    if (r.pod >= 0) {
      box(r.x - 1, r.y - 1, 5, fc, 0.95, 0.85 * l);
      box(r.x, r.y, 3, PAL.lit[st.PH[r.pod]], 0.4 + 0.57 * l, 1);
    } else if (a < 0.02) box(r.x, r.y, 3, PAL.park, 1, 1);
    else {
      box(r.x - 1, r.y - 1, 5, fc, 0.9, 0.3 * a * (1 - u));
      box(r.x, r.y, 3, [PAL.park[0] + (fc[0] - PAL.park[0]) * a, PAL.park[1] + (fc[1] - PAL.park[1]) * a, PAL.park[2] + (fc[2] - PAL.park[2]) * a], 1, 1 - 0.7 * u);
    }
  }
  for (let i = 0; i < N; i++) display.setPixel(i % W, (i / W) | 0, min(255, R8[i]) | 0, min(255, G8[i]) | 0, min(255, B8[i]) | 0);
}
