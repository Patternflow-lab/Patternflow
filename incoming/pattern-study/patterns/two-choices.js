// ===== Patternflow pattern =====
// Title:   Two Choices
// Family:  queueing
// Idea:    Three checkout halls of eight lanes stand one above another and the same customers walk into all three at the same instants, the top hall sending each to a lane at random, the middle hall to the shortest of the two lanes it glances at, the bottom hall to the shortest lane on a board that is a little out of date, so the top hall grows a ragged skyline of long queues whose beads heat from cyan to amber as they wait, the middle one stays tidy and cool, and the bottom one herds a burst of customers into one lane.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the power of two random choices in load balancing (Azar, Broder, Karlin and Upfal, 1994; Mitzenmacher, 1996; Vvedenskaya, Dobrushin and Karpelevich, 1996, from memory), join-the-shortest-queue on a stale load board and the herd it makes (Mitzenmacher, 2000, from memory), M/M/1 queues with Poisson arrivals and exponential service (from memory), common random numbers for a paired comparison, original drawing, pattern round 287
// Round:   287
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Load=0.5..2.5, Spread=-1..3, Board=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). At 0 a customer who has just walked in is cyan, one who has waited a service time is blue-violet, and one who has waited four is amber.
// Knob 2: Load. 0.5 to 2.5, opening at 2. How busy every lane is on average, as arrivals per lane per service time: 0.5 at 0.5, 0.8 at the opening, 0.9 at 2.5. Near 0.9 the top hall stacks its longest lanes past the ten places a lane has room for and the beads crowd together into a bar.
// Knob 3: Spread. -1 to 3, opening at 0. How unequal the customers' service times are, as the coefficient of variation of a log-normal service time whose mean stays 2.4 s: 0.73 at -1 (everyone takes about as long), 1 at the opening (the spread of an exponential), 1.8 at 3 (most customers are quick and a few hold a counter for half a minute while the beads pile up behind them). The more uneven the jobs, the less a bead count says about how long a lane will take, and the middle hall's glance at two lanes is fooled more often.
// Knob 4: Board. -1 to 1, opening at 0.06. How old the board the bottom hall reads is at its oldest. The board is copied from the lanes every 0.3 x e^(1.45 (Board + 1)) service times: 0.3 at -1 (the hall is the tidiest of the three), 1.4 at the opening, 5.5 at 1 (a burst of customers all pick the lane that was empty and the hall is worse than the top one).
//
// The model. Each hall has 8 lanes. A customer walks in at the right-hand end, and a lane serves one customer at a time at its counter on the left, a service taking a log-normal time with a mean of 2.4 s. Customers arrive as one Poisson stream of 8 x Load / 2.4 a second, and the same customer comes in at the same moment in all three halls with the same service time, so the only thing that differs from one hall to the next is the lane the hall's rule picks. The three halls are a paired comparison and any difference between them is the rule. The head bead of a lane shrinks as its service runs out.
// Top hall: a lane at random. With the opening's Spread the queue lengths are those of an M/M/1 queue, geometric with P(length >= k) = load^k, so at a load of 0.8 the mean is 3.9 and the longest of eight is about 12 (a run of the model itself).
// Middle hall: glance at two lanes chosen without repeating and join the shorter. The tail is P(length >= k) = load^(2^k - 1), doubly exponential, so at a load of 0.8 the mean falls to 1.6 and the longest of eight to 3.0.
// Bottom hall: join the shortest of all eight lanes, but by a board of lane lengths that is copied from the lanes only every few seconds. Between copies every arrival reads the same board, and a lane that was empty gets a whole burst. At a load of 0.8 the mean and the longest are 1.4 and 2.9 for a board 0.3 service times old, 2.6 and 6.9 at 1.4, 4.1 and 12 at 3 (no better than the top hall) and 6.2 and 20 at 5.5 (worse). A ghost bead marks where the board thinks each queue ends.
// A bead is coloured by how long that customer waited before reaching the counter: cyan for none, blue for a service time, violet and pink for two or three, amber for four, pale gold for eight or more. Lane length is the number of beads.
// Not in the queueing model: each lane's counter slows and quickens by up to 20 percent over a minute or two, and it does so in all three halls at once, so a slow counter shows in every hall.
//
// Drawn for the eye and not physics: the dark plate under each hall, tinted a little differently so the three read apart, with 16 plane waves of light drifting over it at speeds unrelated to anything in the queues and three soft pools of light wandering about; the lane tracks, warm for a while after their counter has served someone; the flash at the right-hand end of a lane when a customer chooses it (the lanes the middle hall glanced at fainter, the chosen one bright); the gold of a busy counter; the ghost beads; the bead that flies out to the left when a customer is served; the beads' spacing closing up when a queue is longer than ten; the glide of the beads; the soft tone curve; the hue turn.

const W = 64, H = 128;
const { floor, exp, log, sin, cos, sqrt, min, max, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const N = 8;                   // lanes in a hall
const DT = 1 / 30;             // model step
const TAU_S = 2.4;             // mean service time, s
const HALL_Y = [0, 43, 86];    // first row of each hall
const HALL_H = 42;
const NW = 16;                 // drifting plane waves of light on each plate
const X0 = 9, XEND = 54, PITCH = 5, CAP = 10;
const RAMP = [[0, 0.22, 0.95, 0.95], [0.5, 0.28, 0.58, 1.0], [1.3, 0.72, 0.42, 1.0], [2.4, 1.0, 0.42, 0.62], [4, 1.0, 0.68, 0.2], [8, 1.0, 0.93, 0.62]];
const PLATE = [[0.15, 0.09, 0.10], [0.07, 0.12, 0.14], [0.11, 0.09, 0.17]];
const ACC = [[1.0, 0.55, 0.5], [0.4, 1.0, 0.95], [0.75, 0.6, 1.0]];
const _c = [0, 0, 0];
function ramp(w) {
  let j = 1;
  while (j < RAMP.length - 1 && w > RAMP[j][0]) j++;
  const a = RAMP[j - 1], b = RAMP[j], f = cl((w - a[0]) / (b[0] - a[0]), 0, 1);
  _c[0] = mx(a[1], b[1], f); _c[1] = mx(a[2], b[2], f); _c[2] = mx(a[3], b[3], f);
}

export function setup(params) {
  const halls = [];
  for (let h = 0; h < 3; h++) {
    const lanes = [];
    for (let i = 0; i < N; i++) lanes.push([]);
    // three soft pools of light that wander over the plate
    const blobs = [];
    for (let q = 0; q < 3; q++) {
      blobs.push({ wx: 0.12 + 0.18 * Math.random(), wy: 0.12 + 0.18 * Math.random(), px: TAU * Math.random(), py: TAU * Math.random(), ax: 14 + 12 * Math.random(), ay: 8 + 6 * Math.random(), sg: 9 + 6 * Math.random() });
    }
    // plane waves of light, each with its own direction, wavelength and speed; sin(kx x + ky y - om t) is split
    // into a column table and a row table so the plate costs two multiplies a wave
    const waves = [];
    for (let q = 0; q < NW; q++) {
      const th = TAU * Math.random(), lam = 16 + 34 * Math.random(), om = (0.5 + 0.6 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
      const kx = TAU / lam * cos(th), ky = TAU / lam * sin(th), sx = new Float32Array(W), cx = new Float32Array(W);
      for (let x = 0; x < W; x++) { sx[x] = sin(kx * x); cx[x] = cos(kx * x); }
      waves.push({ ky, om, ph: TAU * Math.random(), sx, cx, sy: new Float32Array(HALL_H), cy: new Float32Array(HALL_H) });
    }
    halls.push({
      lanes, board: new Float32Array(N), nextBoard: 0, dep: [], waves, blobs,
      lf: new Float32Array(N), sel: new Float32Array(N), busy: new Float32Array(N), gl: new Float32Array(N),
    });
  }
  // each lane's counter slows and quickens by up to 20 percent, the same in all three halls
  const sp = [];
  for (let i = 0; i < N; i++) sp.push({ wa: 0.04 + 0.1 * Math.random(), pa: TAU * Math.random(), wb: 0.06 + 0.13 * Math.random(), pb: TAU * Math.random() });
  params.s = {
    t: 0, acc: 0, first: true, k: null, hue: 0, rho: 0.8, cv: 1, boardT: 1.4 * TAU_S, nextArr: 1,
    halls, sp, buf: new Float32Array(W * H * 3),
  };
}

function applyKnobs(S, jump, d) {
  const K = S.k;
  const rho = 0.5 + 0.2 * (cl(K[1], 0.5, 2.5) - 0.5);
  const cv = 1 + 0.27 * cl(K[2], -1, 3);
  const bt = 0.3 * exp(1.45 * (cl(K[3], -1, 1) + 1)) * TAU_S;
  const a = jump ? 1 : 1 - exp(-d / 0.6);
  S.rho += (rho - S.rho) * a;
  S.cv += (cv - S.cv) * a;
  S.boardT += (bt - S.boardT) * a;
  S.hue += (K[0] - S.hue) * (jump ? 1 : 1 - exp(-d / 0.3));
}

function pick(S, h, u) {
  const H_ = S.halls[h], lanes = H_.lanes;
  if (h === 0) return floor(u[0] * N);
  if (h === 1) {
    const a = floor(u[1] * N);
    let b = floor(u[2] * (N - 1));
    if (b >= a) b++;
    H_.sel[a] = max(H_.sel[a], 0.5); H_.sel[b] = max(H_.sel[b], 0.5);
    return lanes[a].length <= lanes[b].length ? a : b;
  }
  let m = 1e9, cnt = 0;
  for (let i = 0; i < N; i++) { const b = H_.board[i]; if (b < m) { m = b; cnt = 1; } else if (b === m) cnt++; }
  let k = floor(u[3] * cnt);
  for (let i = 0; i < N; i++) if (H_.board[i] === m) { if (k === 0) return i; k--; }
  return 0;
}

function arrive(S) {
  const u = [];
  for (let i = 0; i < 4; i++) u.push(Math.random());
  // a log-normal service time of mean TAU_S and coefficient of variation S.cv, one draw for all three halls
  const z = sqrt(-2 * log(1 - Math.random() * 0.9999)) * cos(TAU * Math.random()), sg2 = log(1 + S.cv * S.cv);
  const need = min(TAU_S * exp(sqrt(sg2) * z - sg2 / 2), 12 * TAU_S);
  for (let h = 0; h < 3; h++) {
    const lane = pick(S, h, u), L = S.halls[h].lanes[lane];
    const b = { born: S.t, need, left: need, x: 67, start: -1 };
    if (L.length === 0) b.start = S.t;
    L.push(b);
    S.halls[h].lf[lane] = 1; S.halls[h].sel[lane] = 1;
  }
}

function stepSim(S, dt) {
  const t = (S.t += dt);
  const lam = S.rho * N / TAU_S;
  while (S.nextArr <= t) {
    arrive(S);
    S.nextArr += -log(1 - Math.random() * 0.9999) / lam;
  }
  const kx = 1 - exp(-dt / 0.11), kf = exp(-dt / 0.35), kg = exp(-dt / 7);
  for (let h = 0; h < 3; h++) {
    const H_ = S.halls[h];
    if (h === 2 && t >= H_.nextBoard) {
      for (let i = 0; i < N; i++) H_.board[i] = H_.lanes[i].length;
      H_.nextBoard = t + S.boardT;
    }
    for (let i = 0; i < N; i++) {
      const L = H_.lanes[i];
      if (L.length) {
        const hd = L[0];
        if (hd.start < 0) hd.start = t;
        hd.left -= dt * (1 + 0.2 * (0.6 * sin(S.sp[i].wa * t + S.sp[i].pa) + 0.4 * sin(S.sp[i].wb * t + S.sp[i].pb)));
        if (hd.left <= 0) {
          H_.dep.push({ y: i, x: hd.x, w: (hd.start - hd.born) / TAU_S, a: 1 });
          H_.gl[i] += (1 - H_.gl[i]) * 0.3;
          L.shift();
          if (L.length) L[0].start = t;
        }
      }
      H_.busy[i] += ((L.length ? 1 : 0) - H_.busy[i]) * (1 - exp(-dt / 0.15));
      H_.lf[i] *= kf; H_.sel[i] *= kf; H_.gl[i] *= kg;
      const n = L.length, p = n <= CAP ? PITCH : (XEND - X0) / (n - 1);
      for (let j = 0; j < n; j++) L[j].x += (X0 + p * j - L[j].x) * kx;
    }
    for (let q = H_.dep.length - 1; q >= 0; q--) {
      const dp = H_.dep[q];
      dp.x -= 60 * dt; dp.a -= dt / 0.28;
      if (dp.a <= 0) H_.dep.splice(q, 1);
    }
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
    S.nextArr = 0.5;
    for (let n = 0; n < 8000; n++) stepSim(S, 0.05);
    for (const H_ of S.halls) {
      H_.dep.length = 0; H_.lf.fill(0); H_.sel.fill(0);
      for (const L of H_.lanes) {
        const n = L.length, p = n <= CAP ? PITCH : (XEND - X0) / (n - 1);
        for (let j = 0; j < n; j++) L[j].x = X0 + p * j;
      }
    }
    S.acc = 0;
  } else applyKnobs(S, false, d);
  S.acc += d;
  while (S.acc >= DT) { stepSim(S, DT); S.acc -= DT; }
}

// ---- the picture
export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const buf = S.buf, t = S.t;
  let yLo = 0, yHi = H;
  const put = (x, y, r, g, b, a) => {
    if (x < 0 || x >= W || y < yLo || y >= yHi) return;
    const o = (y * W + x) * 3;
    buf[o] += (r - buf[o]) * a; buf[o + 1] += (g - buf[o + 1]) * a; buf[o + 2] += (b - buf[o + 2]) * a;
  };
  const add = (x, y, r, g, b) => {
    if (x < 0 || x >= W || y < yLo || y >= yHi) return;
    const o = (y * W + x) * 3;
    buf[o] += r; buf[o + 1] += g; buf[o + 2] += b;
  };
  // a round bead of radius 2 at (cx, cy), opaque, with a soft halo added round it
  const bead = (cx, cy, r, g, b, a, halo, rad) => {
    for (let yy = floor(cy - 5); yy <= floor(cy + 5); yy++) for (let xx = floor(cx - 5); xx <= floor(cx + 5); xx++) {
      const d2 = (xx + 0.5 - cx) * (xx + 0.5 - cx) + (yy + 0.5 - cy) * (yy + 0.5 - cy), dd = sqrt(d2);
      if (halo > 0 && d2 < 25) { const hv = halo * exp(-d2 / 6.5); add(xx, yy, r * hv, g * hv, b * hv); }
      const cov = sm(rad + 0.4, rad - 0.5, dd) * a;
      if (cov > 0) put(xx, yy, r, g, b, cov);
    }
  };
  for (let h = 0; h < 3; h++) {
    const H_ = S.halls[h], y0 = HALL_Y[h], P = PLATE[h], A = ACC[h];
    yLo = y0; yHi = y0 + HALL_H;
    // the plate, a little lighter toward the counters
    const bl = H_.blobs, bx = [], by = [];
    for (let q = 0; q < 3; q++) { bx.push(34 + bl[q].ax * sin(bl[q].wx * t + bl[q].px)); by.push(HALL_H / 2 + bl[q].ay * sin(bl[q].wy * t + bl[q].py)); }
    for (let q = 0; q < NW; q++) {
      const wv = H_.waves[q];
      for (let y = 0; y < HALL_H; y++) { const a = wv.ky * y - wv.om * t + wv.ph; wv.sy[y] = sin(a); wv.cy[y] = cos(a); }
    }
    for (let y = 0; y < HALL_H; y++) {
      const vy = 0.9 + 0.2 * (y / HALL_H);
      for (let x = 0; x < W; x++) {
        const o = ((y0 + y) * W + x) * 3, vx = 0.8 + 0.4 * exp(-x / 22);
        let lg = 0, wl = 0;
        for (let q = 0; q < NW; q++) { const wv = H_.waves[q]; wl += 0.125 * (wv.sx[x] * wv.cy[y] + wv.cx[x] * wv.sy[y]); }
        for (let q = 0; q < 3; q++) { const dx = x + 0.5 - bx[q], dy = (y + 0.5 - by[q]) * 1.3; lg += exp(-(dx * dx + dy * dy) / (2 * bl[q].sg * bl[q].sg)); }
        buf[o] = max(0, P[0] * vx * vy * 0.8 + A[0] * (0.05 * lg + 0.17 * wl)); buf[o + 1] = max(0, P[1] * vx * vy * 0.8 + A[1] * (0.05 * lg + 0.17 * wl)); buf[o + 2] = max(0, P[2] * vx * vy * 0.8 + A[2] * (0.05 * lg + 0.17 * wl));
      }
    }
    for (let i = 0; i < N; i++) {
      const L = H_.lanes[i], yt = y0 + 1 + 5 * i, n = L.length;
      // the lane track, the flash of a choice, and the glow a busy counter throws along it
      const fl = H_.lf[i] * 0.3 + H_.sel[i] * 0.3, bz = H_.busy[i];
      for (let x = 4; x < W; x++) {
        const k = 0.035 + 0.06 * H_.gl[i] + fl * sm(30, 62, x) + 0.07 * bz * exp(-(x - 4) / 12);
        for (let r = 0; r < 4; r++) add(x, yt + r, A[0] * k, A[1] * k, A[2] * k);
      }
      // the counter, gold while it serves
      const pulse = 0.85 + 0.15 * sin(t * 2.1 + i * 1.7 + h);
      for (let x = 0; x < 4; x++) for (let r = 0; r < 4; r++) {
        const k = (0.12 + 0.62 * bz * pulse) * 1.4;
        put(x, yt + r, mx(0.3, 1.0, bz) * k, mx(0.22, 0.78, bz) * k, mx(0.2, 0.42, bz) * k, 1);
      }
      // the ghost bead of the board: where the hall thinks this queue ends
      if (h === 2) {
        const b = H_.board[i], p = b <= CAP ? PITCH : (XEND - X0) / (b - 1);
        bead(X0 + p * min(b, CAP + 3), yt + 2, 0.6, 0.55, 1.0, 0.45, 0, 2);
      }
      // the beads, the one at the counter last so it stays on top
      for (let j = n - 1; j >= 0; j--) {
        const bd = L[j], w = ((bd.start >= 0 ? bd.start : t) - bd.born) / TAU_S;
        ramp(w);
        const wh = j === 0 ? 0.38 : 0;
        bead(bd.x, yt + 2, mx(_c[0], 1, wh) * 0.86, mx(_c[1], 1, wh) * 0.86, mx(_c[2], 1, wh) * 0.86, 0.96, 0.11, j === 0 ? 1.4 + 0.6 * cl(bd.left / bd.need, 0, 1) : 2);
      }
    }
    // the beads that leave
    for (const dp of H_.dep) {
      const yt = y0 + 1 + 5 * dp.y;
      ramp(dp.w);
      const a = sm(0, 0.6, dp.a);
      bead(dp.x, yt + 2, _c[0], _c[1], _c[2], 0.9 * a, 0.2 * a, 1.5);
    }
  }
  // tone map, hue about the grey axis, out
  const ang = S.hue * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const tm = (v) => (v < 0.6 ? v : 0.6 + 0.4 * (1 - exp(-(v - 0.6) / 0.4)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    let r = buf[o], g = buf[o + 1], b = buf[o + 2];
    const mm = r > g ? (r > b ? r : b) : (g > b ? g : b);
    if (mm > 0.6) { const f = tm(mm) / mm; r *= f; g *= f; b *= f; }
    let R2 = m00 * r + m01 * g + m02 * b, G2 = m10 * r + m00 * g + m12 * b, B2 = m20 * r + m21 * g + m00 * b;
    R2 = R2 < 0 ? 0 : R2 > 1 ? 1 : R2; G2 = G2 < 0 ? 0 : G2 > 1 ? 1 : G2; B2 = B2 < 0 ? 0 : B2 > 1 ? 1 : B2;
    display.setPixel(x, y, (R2 * 255) | 0, (G2 * 255) | 0, (B2 * 255) | 0);
  }
}
