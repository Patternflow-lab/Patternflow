// ===== Patternflow pattern =====
// Title:   Wait-For Lanes
// Family:  deadlock
// Idea:    Nine threads run as horizontal lanes on a timeline that scrolls past, each taking an outer lock and then reaching for an inner one; when the waits close into a ring the stuck bars heat to a pulsing crimson until a detector kills one lane in a white flash and the freed locks pass from lane to lane like falling dominoes.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the four conditions for a deadlock, mutual exclusion, hold and wait, no preemption and circular wait (E. G. Coffman, M. J. Elphick and A. Shoshani 1971, from memory); the wait-for graph, in which a deadlock is a cycle (R. C. Holt 1972, from memory); breaking circular wait by taking locks in one global order (J. W. Havender 1968, from memory); simplified: nine threads, one unit of each lock, FIFO queues, a detector that wakes at random and kills one thread of a ring at random, no rollback of the work it lost
// Round:   326
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..4, Contention=0..3, Order=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole wheel of lock colours round; at 0 the eight locks are lime, sky, rose, green, periwinkle, amber, aqua and orchid, spread round the wheel and kept clear of the crimson that means deadlock.
// Knob 2: Speed. 0.5 to 4, opening at 2. How fast time runs, the scroll and every thread's work, rest and wait together: the timeline creeps 1.6 LED a second at 0.5, moves 6.5 at 2 and races 13 at 4, so a deadlock heats, is killed and clears in a few seconds or in well under two.
// Knob 3: Contention. 0 to 3, opening at 0. Takes locks away, eight at 0 down to five at 3, so the same nine threads queue behind one another more and more: slate bars lengthen, rings form faster and lock colours hop from lane to lane in quick relays.
// Knob 4: Order. 0 to 1, opening at 0.06. The share of tasks that take their two locks in the one global order that makes a ring impossible: at 0 every thread picks its own order and crimson rings keep coming, at 1 nobody can deadlock and the panel shows only slate queues.
//
// What it simulates. Nine threads, the lanes, 14 LED apart, each repeat one task: rest in the dark, take an outer
// lock, work, reach for an inner lock, work holding both, hand the two back one after the other, in either order.
// The two locks are neighbours on a ring of locks, and which stretch of the ring is busy drifts over a minute or
// two. A thread that finds its outer lock taken usually backs off and asks again a moment later, and sometimes
// queues instead; the inner lock it always queues for. Every duration is drawn afresh from a distribution of its
// own, each thread has a pace of its own, and a freed lock goes to the thread longest in its queue after a short
// random delay, so no part of it runs on a period. A lock held is a bar in that lock's colour, the outer one in the
// upper tier and the inner one in the lower; a thread kept waiting for a lock somebody holds is a dim slate bar
// with a slow wave running along it. The wait-for graph is walked for real after every change: a thread waits on
// the holder of its lock, so following those links from each waiting thread shows whether they close on that
// thread. A ring is a deadlock, and the bars of its members ramp from slate to crimson over 0.6 s while the glow
// pulses. A detector with a clock of its own wakes every 0.8 to 3.4 s and, finding a ring 1.5 s old, kills one
// member at random: its lane flashes white, its locks come free and each goes to the next thread in its queue,
// whose bar starts in the lock's colour and whose release frees the next, down the chain. A thread that waits on
// a ring without being in it stays slate until the ring is cut. The timeline holds 64 columns of 1/6.5 s at the
// opening speed. Each column is sampled from the exact state at its own instant, new ones enter at the right, and
// the part of a column the clock has run past slides the picture across the LED pair, so the scroll is smooth at
// any speed. The first frame comes after a pre-run that stops a few seconds after a kill, so the opening already
// holds a ring, its flash and the cascade behind it. Simplified: one unit of each lock, no rollback of the work a
// victim loses, a detector that picks its victim at random.

const W = 64, H = 128;
const { floor, exp, sin, cos, min, max, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = () => Math.random();
const sstep = (e0, e1, v) => {
  const t = cl((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const NT = 9; // threads, one lane each
const NL = 8; // locks, at most
const HC = 72; // ring of columns
const COLR = 6.5; // columns per sim second
const LANE0 = 1, PITCH = 14; // first lane's top row, rows from lane to lane
const TH = 6; // tier height
const TG = 1; // rows between the outer and the inner tier
const OPEN = [0, 2, 0, 0.06];
const HUE0 = 0.22;
const GOLD = 0.381966;
const CYC_AGE = 1.5; // seconds a ring must have lasted before the detector will kill it
const HEAT_T = 0.6; // seconds a ring takes to turn crimson
const WAITA_P = 0.12; // chance a thread queues for a busy outer lock rather than backing off
const HOT = 0.9; // how unevenly the locks are asked for

const SLATE = [88, 100, 128];
const CRIM = [226, 24, 60];
const CRIMHOT = [255, 70, 96];
const WHITE = [255, 250, 240];

const REST = 0, WORK1 = 1, WAITB = 2, WORK2 = 3, TAIL = 4, WAITA = 5;

// ---- colour -----------------------------------------------------------------------------
const lin = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055);
function oklch(L, C, h) {
  for (let k = 0; k < 24; k++) {
    const a = C * cos(TAU * h), b = C * sin(TAU * h);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    if (r >= -0.002 && r <= 1.002 && g >= -0.002 && g <= 1.002 && bl >= -0.002 && bl <= 1.002) {
      return [255 * lin(cl(r, 0, 1)), 255 * lin(cl(g, 0, 1)), 255 * lin(cl(bl, 0, 1))];
    }
    C *= 0.93;
  }
  return [200, 200, 200];
}
let LC = null; // the eight lock colours
let LCH = -1;
function buildLocks(hue) {
  LC = [];
  for (let j = 0; j < NL; j++) LC.push(oklch(0.79, 0.15, (HUE0 + hue + j * GOLD) % 1));
  LCH = hue;
}

// ---- the simulation ------------------------------------------------------------------------
function makeThread(i) {
  return {
    i, s: REST, tn: rnd() * 2.5, A: 0, B: 1, wl: -1, gr: 0, tk: 0,
    w1: 1, w2: 1, tail: 0.3, rest: 1,
    pw: 0.6 + 0.7 * rnd() * rnd() + 0.3 * rnd(), // this thread's pace at work
    pr: 0.55 + 1.5 * rnd() * rnd() + 0.2 * rnd(), // and at rest
    dl: -1, kt: -9,
  };
}
function releaseLock(st, l, now) {
  st.holder[l] = -1;
  const q = st.queue[l];
  if (q.length) {
    const t = q.shift(), th = st.th[t];
    st.holder[l] = t;
    th.gr = 1;
    th.tn = now + 0.06 + 0.3 * rnd(); // the hand-over
  }
}
function request(st, th, l, now, patience) {
  if (st.holder[l] < 0) {
    st.holder[l] = th.i;
    return true;
  }
  st.queue[l].push(th.i);
  th.wl = l;
  th.gr = 0;
  th.tn = now + patience; // a thread that holds nothing gives up after this long; one that holds a lock waits on
  return false;
}
function drawTask(st, th) {
  const kn = st.kn, L = kn.L;
  // a task asks for two locks side by side on a ring of locks, and some places on the ring are busier than
  // others, drifting on periods of a minute or two
  let tot = 0;
  for (let j = 0; j < L; j++) {
    const w = exp(HOT * sin((TAU * st.t) / (53 + 17 * j) + st.ph[j]));
    st.wt[j] = w;
    tot += w;
  }
  let k = 0, r = rnd() * tot;
  while (k < L - 1 && r > st.wt[k]) r -= st.wt[k++];
  let a = k, b = (k + 1) % L;
  if (rnd() < 0.5) { const x = a; a = b; b = x; }
  if (rnd() < kn.ord && a > b) { const x = a; a = b; b = x; }
  th.A = a;
  th.B = b;
  const p = th.pw;
  th.w1 = max(0.4, (0.2 + 0.9 * pow(rnd(), 1.5)) * p * (0.7 + 0.6 * rnd()));
  th.w2 = max(0.55, (0.45 + 1.9 * pow(rnd(), 1.3)) * p * (0.7 + 0.6 * rnd()));
  th.tail = 0.3 + 0.55 * rnd() * rnd();
  th.tk = rnd() < 0.7 ? 0 : 1;
  th.rest = (0.5 + 4 * pow(rnd(), 1.7)) * th.pr * (0.7 + 0.6 * rnd());
}
function fire(st, th, now) {
  switch (th.s) {
    case REST:
      drawTask(st, th);
      if (st.holder[th.A] < 0 || rnd() < WAITA_P) {
        if (request(st, th, th.A, now, 3 + 3 * rnd())) { th.s = WORK1; th.tn = now + th.w1; } else th.s = WAITA;
      } else th.tn = now + 0.3 + 1.6 * rnd(); // the outer lock is busy: back off and ask again
      break;
    case WAITA:
      if (th.gr) { th.gr = 0; th.wl = -1; th.s = WORK1; th.tn = now + th.w1; break; }
      // out of patience: leave the queue and go back to rest
      st.queue[th.wl].splice(st.queue[th.wl].indexOf(th.i), 1);
      th.wl = -1; th.s = REST; th.tn = now + 0.5 + 1.5 * rnd();
      break;
    case WORK1:
      if (request(st, th, th.B, now, Infinity)) { th.s = WORK2; th.tn = now + th.w2; } else th.s = WAITB;
      break;
    case WAITB:
      th.gr = 0; th.wl = -1; th.s = WORK2; th.tn = now + th.w2;
      break;
    case WORK2:
      releaseLock(st, th.tk === 0 ? th.B : th.A, now);
      th.s = TAIL; th.tn = now + th.tail;
      break;
    case TAIL:
      releaseLock(st, th.tk === 0 ? th.A : th.B, now);
      th.s = REST; th.tn = now + th.rest;
      break;
  }
}
const waiting = (th) => (th.s === WAITA || th.s === WAITB) && !th.gr;
// follow each waiting thread to the holder of the lock it waits for; a thread the walk returns to is on a ring
function scan(st, now) {
  const th = st.th, cy = st.cy;
  cy.fill(0);
  for (let t = 0; t < NT; t++) {
    if (!waiting(th[t])) continue;
    let u = t;
    for (let n = 0; n < NT; n++) {
      u = st.holder[th[u].wl];
      if (u < 0 || !waiting(th[u])) break;
      if (u === t) {
        let v = t;
        do { cy[v] = 1; v = st.holder[th[v].wl]; } while (v !== t);
        break;
      }
    }
  }
  for (let t = 0; t < NT; t++) {
    if (cy[t]) { if (th[t].dl < 0) th[t].dl = now; } else th[t].dl = -1;
  }
}
function kill(st, t, now) {
  const th = st.th[t];
  for (let l = 0; l < NL; l++) {
    const q = st.queue[l], k = q.indexOf(t);
    if (k >= 0) q.splice(k, 1);
  }
  for (let l = 0; l < NL; l++) if (st.holder[l] === t) releaseLock(st, l, now);
  th.s = REST;
  th.wl = -1;
  th.gr = 0;
  th.dl = -1;
  th.kt = now;
  th.tn = now + 1.3 + 1.7 * rnd();
  st.lastKill = now;
  st.kills++;
}
function detect(st, now) {
  const ripe = [];
  for (let t = 0; t < NT; t++) if (st.cy[t] && now - st.th[t].dl >= CYC_AGE) ripe.push(t);
  if (ripe.length) {
    kill(st, ripe[(rnd() * ripe.length) | 0], now);
    scan(st, now);
  }
  st.tD = now + 0.8 + 2.6 * rnd();
}
function pushColumn(st) {
  const c = st.cn % HC, now = st.t;
  for (let t = 0; t < NT; t++) {
    const th = st.th[t], k = c * NT + t;
    let o = 0, n = 0, h = 0;
    switch (th.s) {
      case WORK1: o = 1 + th.A; break;
      case WAITB: o = 1 + th.A; n = 9 + th.B; h = st.cy[t] ? cl((now - th.dl) / HEAT_T, 0, 1) : 0; break;
      case WORK2: o = 1 + th.A; n = 1 + th.B; break;
      case TAIL: if (th.tk === 0) o = 1 + th.A; else n = 1 + th.B; break;
      case WAITA: o = 9 + th.A; break;
    }
    st.ho[k] = o;
    st.hn[k] = n;
    st.hh[k] = (h * 255) | 0;
    st.hf[k] = th.kt > now - 0.55 ? ((1 - (now - th.kt) / 0.55) * 255) | 0 : 0;
  }
  st.cn++;
}
function advance(st, dts) {
  const tEnd = st.t + dts, th = st.th;
  for (let guard = 0; guard < 4000; guard++) {
    let te = st.tD, who = -1;
    for (let i = 0; i < NT; i++) if (th[i].tn < te) { te = th[i].tn; who = i; }
    if (te <= st.tCol && te <= tEnd) {
      st.t = te;
      if (who < 0) detect(st, te);
      else { fire(st, th[who], te); scan(st, te); }
    } else if (st.tCol <= tEnd) {
      st.t = st.tCol;
      pushColumn(st);
      st.tCol += 1 / COLR;
    } else break;
  }
  st.t = tEnd;
}

function knobs(kv) {
  const k = (v, d) => (v === undefined || v === null || v !== v ? d : +v);
  return {
    hue: ((k(kv[0], 0) % 1) + 1) % 1,
    sp: cl(k(kv[1], 2), 0.5, 4) / 2,
    L: NL - floor(cl(k(kv[2], 0), 0, 3) + 0.5),
    ord: cl(k(kv[3], 0.06), 0, 1),
  };
}
function initState(kn) {
  const st = {
    th: [], holder: new Int8Array(NL).fill(-1), queue: [], cy: new Uint8Array(NT),
    ho: new Uint8Array(HC * NT), hn: new Uint8Array(HC * NT), hh: new Uint8Array(HC * NT), hf: new Uint8Array(HC * NT),
    wt: new Float32Array(NL), ph: [0, 0, 0, 0, 0, 0, 0, 0].map(() => TAU * rnd()), cn: 0, t: 0, tCol: 1 / COLR, tD: 1.5 + 2.5 * rnd(), lastKill: -99, kills: 0, kn, vt: 0,
  };
  for (let l = 0; l < NL; l++) st.queue.push([]);
  for (let i = 0; i < NT; i++) st.th.push(makeThread(i));
  // run until a few seconds after a kill, so the first frame holds a ring, its flash and the cascade behind it
  const after = 3.4 + 2.4 * rnd();
  while (st.t < 150) {
    advance(st, 0.05);
    if (st.t > 30 && st.t - st.lastKill >= after && st.t - st.lastKill < after + 0.06) break;
    if (st.t > 60 && st.kills === 0) break;
  }
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (kn.hue !== LCH || !LC) buildLocks(kn.hue);
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) {
    st.vt += d;
    advance(st, d * kn.sp);
  }
}

// ---- drawing ---------------------------------------------------------------------------------
const CR = new Float32Array((W + 1) * 3);
function mixTo(c, to, w) {
  c[0] += (to[0] - c[0]) * w;
  c[1] += (to[1] - c[1]) * w;
  c[2] += (to[2] - c[2]) * w;
}
const tmp = [0, 0, 0];
// the colour of one cell of the timeline; run is how many columns the same bar has already lasted
function cell(out, code, heat, run, lane, x, vt) {
  if (code === 0) { out[0] = out[1] = out[2] = 0; return; }
  if (code <= NL) {
    const c = LC[code - 1];
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    if (run < 3) mixTo(out, WHITE, 0.34 * (1 - run / 3));
    return;
  }
  // slate with a slow wave running along it
  const breath = 0.84 + 0.16 * sin(TAU * (vt / 3.3 - x / 19 + lane * 0.37));
  out[0] = SLATE[0] * breath; out[1] = SLATE[1] * breath; out[2] = SLATE[2] * breath;
  if (heat > 0) {
    const s = 0.5 + 0.5 * sin(TAU * (vt * 1.15 + lane * 0.29));
    const hv = sstep(0, 1, heat);
    tmp[0] = CRIM[0]; tmp[1] = CRIM[1]; tmp[2] = CRIM[2];
    mixTo(tmp, CRIMHOT, 0.6 * s);
    const k = 1 - 0.14 * (1 - s) * hv;
    mixTo(out, tmp, hv);
    out[0] *= k; out[1] *= k; out[2] *= k;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!LC) buildLocks(st.kn.hue);
  const vt = st.vt;
  const frac = cl((st.t - (st.tCol - 1 / COLR)) * COLR, 0, 1);
  const newest = st.cn - 1;
  const col = [0, 0, 0];
  for (let lane = 0; lane < NT; lane++) {
    const y0 = LANE0 + lane * PITCH;
    // a kill flashes the whole lane
    const kage = st.t - st.th[lane].kt;
    const lf = kage < 0.5 ? 0.85 * pow(1 - kage / 0.5, 3) : 0;
    for (let tier = 0; tier < 2; tier++) {
      const arr = tier === 0 ? st.ho : st.hn;
      // the column before the first one on show, so a bar already running does not get a fresh start
      const j0 = newest - W;
      let prev = j0 >= 0 ? arr[(j0 % HC) * NT + lane] : -1, run = 99;
      for (let x = 0; x < W; x++) {
        const j = newest - (W - 1 - x);
        let code = 0, heat = 0, fl = 0;
        if (j >= 0) {
          const k = (j % HC) * NT + lane;
          code = arr[k];
          heat = tier === 1 ? st.hh[k] / 255 : 0;
          fl = st.hf[k] / 255;
        }
        run = code === prev ? run + 1 : 0;
        prev = code;
        cell(col, code, heat, run, lane, x, vt);
        if (fl > 0) mixTo(col, WHITE, min(1, fl * 1.25));
        CR[x * 3] = col[0]; CR[x * 3 + 1] = col[1]; CR[x * 3 + 2] = col[2];
      }
      CR[W * 3] = CR[(W - 1) * 3]; CR[W * 3 + 1] = CR[(W - 1) * 3 + 1]; CR[W * 3 + 2] = CR[(W - 1) * 3 + 2];
      const ty = y0 + tier * (TH + TG);
      for (let r = 0; r < TH; r++) {
        const shade = 1.06 - 0.16 * (r / (TH - 1));
        for (let x = 0; x < W; x++) {
          const a = x * 3, b = a + 3;
          let rr = (CR[a] + (CR[b] - CR[a]) * frac) * shade;
          let gg = (CR[a + 1] + (CR[b + 1] - CR[a + 1]) * frac) * shade;
          let bb = (CR[a + 2] + (CR[b + 2] - CR[a + 2]) * frac) * shade;
          if (lf > 0) { rr += (255 - rr) * lf; gg += (250 - gg) * lf; bb += (240 - bb) * lf; }
          display.setPixel(x, ty + r, cl(rr, 0, 255) | 0, cl(gg, 0, 255) | 0, cl(bb, 0, 255) | 0);
        }
      }
    }
    // the rows between tiers and lanes
    const gapRows = [y0 + TH, y0 + 2 * TH + TG];
    for (let g = 0; g < 2; g++) {
      const gy = gapRows[g];
      for (let x = 0; x < W; x++) {
        const v = lf > 0 ? cl(lf * 200, 0, 255) | 0 : 0;
        display.setPixel(x, gy, v, v, v);
      }
    }
  }
  // margins above the first lane and below the last
  for (let x = 0; x < W; x++) {
    display.setPixel(x, 0, 0, 0, 0);
    for (let y = LANE0 + NT * PITCH - 1; y < H; y++) display.setPixel(x, y, 0, 0, 0);
  }
}
