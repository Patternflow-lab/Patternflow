// ===== Patternflow pattern =====
// Title:   Cone of Depression
// Family:  aquifer
// Idea:    A map of a confined aquifer from above, where six pumping wells that start and stop on their own clocks draw the water level down into rings that spread and refill, while a tilted regional flow carries a plume of tracer that a well captures or lets slip past between the cones.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: transient drawdown s = Q/(4 pi T) W(u), u = r^2 S/(4 T t), W the exponential integral (Charles Theis, 1935), late-time straight line in log time (Hilton Cooper and Charles Jacob, 1946, from memory), a well switched off as a well of the opposite sign added on top (from Theis), the stagnation point Q/(2 pi T i) of a well in a uniform regional flow (from Todd's Groundwater Hydrology, 1959, from memory) and its capture zone (Javandel and Tsang, 1986, from memory), Darcy's law v = -(K/n) grad h (Henry Darcy, 1856), pattern round 292
// Round:   292
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pumping=0.4..4, Gradient=-1..1, Storage=0.01..0.3
//
// Knob 1: Hue. An offset round the wheel for the whole scheme. At 0 the head runs from navy through teal to aqua, the tracer is amber and the wells are hot rose; at 0.25 the water is violet, the tracer green and the wells yellow; at 0.5 brick water, blue tracer, green wells; at 0.75 green water, magenta tracer, blue wells. The water is lifted by a third where K1 takes it through orange, so it does not sink to brown.
// Knob 2: Pumping. How hard a well that is on pulls, q = Q/(4 pi T) = 0.05 per unit: 0.02 at 0.4, 0.1 at the opening value of 2, 0.2 at 4. Each well has its own factor, 0.86 to 1.12, and wanders up to 26 percent on clocks of 27 to 70 s. The stagnation point sits about 2q/i up the slope from a well: 6 LEDs at the opening, 14 at 4, and at 0.4 there is none outside the 2.4 LED core of the well, so it takes only what runs straight into it. The rings are drawn at a head interval of 0.095 (q/0.1)^0.6, so the first ring of a well that has pumped for 40 s stands 11 LEDs out at 0.4, 19 at 2 and 23 at 4.
// Knob 3: Gradient. The regional slope of the head, i = 0.028 x 3.2^K3 per LED: 0.0088 at -1, 0.028 at 0 and 0.090 at 1, so the water on the plain moves at 0.9, 2.8 and 9 LEDs a second, and its direction wanders up to 62 degrees to one side of straight down and 50 to the other on clocks of 76, 125 and 202 s. With the opening pumping the stagnation point of a well is 22 LEDs up the slope at -1, 6 at 0, and gone inside the core at 1, where the tracer slides past between the cones. Over 400 s the wells took 68, 74, 74, 68 and 45 percent of the tracers that left the picture at -1, -0.5, 0, 0.5 and 1 (at -1 many age out near the source before they reach a well).
// Knob 4: Storage. The storativity S of the aquifer, 0.01 to 0.3, with the transmissivity held at 0.5, so a cone spreads at T/S = 50 LED^2 a second at 0.01, 8.3 at the opening value of 0.06 and 1.7 at 0.3. A cone that has pumped for 40 s reaches u = 1 at 89, 36 and 16 LEDs. The first ring of that 40 s cone stands 47, 19 and 8 LEDs out. At 0.01 the cones fill the panel in under 20 s and the rings run out to the edges; at 0.3 they stay small and each well sits in its own pool.
//
// Six wells stand at fixed places. Each pumps for 18 to 55 s and rests for 10 to 32 s, drawn fresh every time, so the six never keep step, and keeps a list of its switches: +1 at a start and -1 at a stop. The drawdown at a point is the sum over every well and every switch of q a W(r^2 S / 4 T (t - t_k)), so a well that stops refills from the middle outwards and the rings fall back in, and a well that starts sends new rings out. The core of the well softens r^2 by 2.4^2. The tracers drift at v = (K/n) times the regional slope plus the exact gradient of that drawdown, ds/dr = -Q exp(-u) / (2 pi T r), with K/n = 100 LEDs a second per unit of slope, a random walk of 2.6 LED^2 a second on top, and each is taken and flashed white when it comes within 3 LEDs of a well that is on. Contours of equal drawdown are the bright rings; the faint lines are the regional head.

const W = 64, H = 128, NW = 6, NP = 560, NR = 104, RSTEP = 1.5, CAPEV = 12;
const WX = [47, 15, 41, 20, 49, 28], WY = [24, 46, 62, 84, 96, 116];
const QW = [1.0, 0.86, 1.12, 0.92, 1.08, 0.95];
const SX = 29, SY = 10;                 // the source patch of the tracer, about 40 LEDs wide
const RW2 = 2.4 * 2.4;                  // the well radius softens r^2 so the cone is finite at the screw
const V0 = 100;                         // LEDs a second per unit of head slope, K/n
const DISP = 2.6;                       // dispersion, LED^2 a second
const RC = 3;                           // a pumping well takes a tracer this close
const VMAX = 24;
const EMIT = 10;                        // tracers a second leave the source
const GAMMA = 0.5772156649015329;
const { floor, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, ceil, tanh } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[1] = i === 0 ? t : i === 1 || i === 2 ? v : i === 3 ? q : p;
  out[2] = i === 0 || i === 1 ? p : i === 2 ? t : i === 3 || i === 4 ? v : q;
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// The well function W(u) = E1(u): the power series below 1, the continued
// fraction above. Checked against W(0.01) = 4.0379, W(0.1) = 1.8229,
// W(1) = 0.2194 and W(5) = 0.001148.
function wellFn(x) {
  if (x < 1e-9) x = 1e-9;
  if (x < 1) {
    let term = 1, sum = 0;
    for (let k = 1; k < 16; k++) {
      term *= -x / k;
      sum -= term / k;
      if (abs(term) < 1e-8) break;
    }
    return -GAMMA - log(x) + sum;
  }
  if (x > 30) return 0;
  let b = x + 1, c = 1e30, d = 1 / b, h = d;
  for (let i = 1; i < 40; i++) {
    const an = -i * i;
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    const del = c * d;
    h *= del;
    if (abs(del - 1) < 1e-6) break;
  }
  return h * exp(-x);
}

function newWell(i) {
  return {
    x: WX[i], y: WY[i], on: false, tNext: 0, ev: [], p: 0, fl: 0, qm: 1,
    w1: 0.15 + 0.08 * random(), w2: 0.09 + 0.06 * random(), f1: 6.28 * random(), f2: 6.28 * random(),
  };
}

function toggle(w, t) {
  w.on = !w.on;
  w.ev.push({ t, a: w.on ? 1 : -1, w: 1 });
  // Pumping runs 18 to 55 s, a rest 10 to 32 s, so the six never keep step.
  w.tNext = t + (w.on ? 18 + 37 * random() : 10 + 22 * random());
}

export function setup(params) {
  const S = {
    t: -170, tabAge: 1, hue: 0, q0: 0.1, gk: 0.028, dd: 8, gE: 0.028, ex: 0, ey: 1, warm: false,
    // How many tracers a well has taken and how many have left otherwise, kept for the checks.
    nCap: 0, nGone: 0,
    wells: [], tabS: new Float32Array(NW * NR), tabG: new Float32Array(NW * NR),
    // The tracers: position now and at the last frame, state (0 waiting, 1 drifting, 2 flashing at a well),
    // age, lifetime, flash timer, brightness, hue draw; and the pool of those waiting.
    px: new Float32Array(NP), py: new Float32Array(NP), ox: new Float32Array(NP), oy: new Float32Array(NP),
    st: new Uint8Array(NP), age: new Float32Array(NP), life: new Float32Array(NP), tm: new Float32Array(NP),
    wg: new Float32Array(NP), hq: new Float32Array(NP), free: [], acc: 0,
    // Light laid down by the tracers: trail, head, flash, and their hue draws.
    TB: new Float32Array(W * H), HB: new Float32Array(W * H), FB: new Float32Array(W * H),
    UB: new Float32Array(W * H), UH: new Float32Array(W * H),
    fp: [random() * 6.28, random() * 6.28, random() * 6.28, random() * 6.28],
    c: [0, 0, 0], c2: [0, 0, 0], c3: [0, 0, 0],
  };
  for (let i = 0; i < NW; i++) {
    const w = newWell(i);
    w.tNext = S.t + 40 * random();
    S.wells.push(w);
  }
  for (let i = NP - 1; i >= 0; i--) {
    S.st[i] = 0;
    S.life[i] = 22 + 24 * random();
    S.wg[i] = 0.6 + 0.4 * random();
    S.free.push(i);
  }
  params.s = S;
}

// The regional flow turns on three clocks that do not share a period, and its
// strength breathes a little on a fourth.
function regional(S, t) {
  const phi = 0.1 + 0.5 * sin(0.0503 * t + S.fp[0]) + 0.3 * sin(0.0311 * t + S.fp[1]) + 0.18 * sin(0.0827 * t + S.fp[2]);
  S.ex = sin(phi);
  S.ey = cos(phi);
  S.gE = S.gk * (1 + 0.14 * sin(0.057 * t + S.fp[3]));
}

// The drawdown of each well and its radial gradient, tabulated in r. A well's
// history is a list of switches: +1 at the start of pumping, -1 at the stop,
// and Theis's s = q sum a W(r^2 / 4 D (t - t_k)) is the sum over them.
function tables(S) {
  const t = S.t, D4 = 4 * S.dd;
  for (let i = 0; i < NW; i++) {
    const w = S.wells[i], ev = w.ev, o = i * NR;
    const qm = S.q0 * QW[i] * w.qm;
    for (let j = 0; j < NR; j++) {
      const r = j * RSTEP, rho = r * r + RW2;
      let sS = 0, sG = 0;
      for (let k = 0; k < ev.length; k++) {
        const e = ev[k], tau = t - e.t;
        if (tau < 1e-3) continue;
        const u = rho / (D4 * tau);
        if (u > 30) continue;
        sS += e.a * e.w * wellFn(u);
        sG += e.a * e.w * exp(-u);
      }
      S.tabS[o + j] = qm * sS;
      S.tabG[o + j] = (-2 * qm * sG) / rho;
    }
  }
}

function spawn(S, i) {
  S.px[i] = SX + cl(9.5 * gauss(), -24, 24);
  S.py[i] = SY + cl(2.2 * gauss(), -5, 5);
  S.ox[i] = S.px[i];
  S.oy[i] = S.py[i];
  S.age[i] = 0;
  S.life[i] = 22 + 24 * random();
  S.hq[i] = random() * 2 - 1;
  S.st[i] = 1;
}

function moveParticles(S, h) {
  const ex = S.ex * V0 * S.gE, ey = S.ey * V0 * S.gE, tS = S.tabG, wells = S.wells;
  const hs = sqrt(2 * DISP * h), inv = 1 / RSTEP;
  for (let i = 0; i < NP; i++) {
    const st = S.st[i];
    if (st === 0) continue;
    if (st === 2) {
      S.tm[i] -= h;
      if (S.tm[i] <= 0) {
        S.st[i] = 0;
        S.free.push(i);
      }
      continue;
    }
    S.age[i] += h;
    let x = S.px[i], y = S.py[i], vx = ex, vy = ey;
    for (let k = 0; k < NW; k++) {
      const w = wells[k], dx = x - w.x, dy = y - w.y, r = sqrt(dx * dx + dy * dy) * inv;
      const j = r < NR - 2 ? floor(r) : NR - 2, f = r < NR - 2 ? r - j : 1;
      const G = tS[k * NR + j] + (tS[k * NR + j + 1] - tS[k * NR + j]) * f;
      vx += V0 * G * dx;
      vy += V0 * G * dy;
    }
    const sp = sqrt(vx * vx + vy * vy);
    if (sp > VMAX) {
      vx *= VMAX / sp;
      vy *= VMAX / sp;
    }
    x += vx * h + hs * gauss();
    y += vy * h + hs * gauss();
    S.px[i] = x;
    S.py[i] = y;
    // A crowd thins itself, as a plume dilutes and sorbs: a tracer in a
    // thick part of the cloud ages faster.
    const cx = floor(x), cy = floor(y);
    if (cx >= 0 && cx < W && cy >= 0 && cy < H) S.age[i] += h * 3 * cl(S.TB[cy * W + cx] - 0.5, 0, 3);
    let gone = x < -8 || x > W + 8 || y > H + 8 || y < -10 || S.age[i] > S.life[i];
    if (!gone) {
      for (let k = 0; k < NW; k++) {
        const w = wells[k];
        if (!w.on) continue;
        const dx = x - w.x, dy = y - w.y;
        if (dx * dx + dy * dy < RC * RC) {
          S.st[i] = 2;
          S.tm[i] = 0.55;
          S.px[i] = w.x + dx * 0.4;
          S.py[i] = w.y + dy * 0.4;
          w.fl = min(1.4, w.fl + 0.16);
          S.nCap++;
          break;
        }
      }
    }
    if (gone) {
      S.st[i] = 0;
      S.free.push(i);
      S.nGone++;
    }
  }
  // The source leaks at a steady rate while there are tracers left to send.
  // It leaks less when its own patch is crowded, so a plume that has nowhere
  // to go piles up to a limit instead of without end.
  let near = 0;
  for (let i = 0; i < NP; i++) if (S.st[i] === 1 && abs(S.px[i] - SX) < 26 && abs(S.py[i] - SY) < 9) near++;
  S.acc += EMIT * h * cl(1.4 - near / 100, 0, 1);
  while (S.acc >= 1) {
    S.acc -= 1;
    if (S.free.length) spawn(S, S.free.pop());
  }
}

function advance(S, total, step) {
  while (total > 1e-6) {
    const h = min(total, step);
    total -= h;
    S.t += h;
    regional(S, S.t);
    for (let i = 0; i < NW; i++) {
      const w = S.wells[i];
      if (S.t >= w.tNext) toggle(w, S.t);
      w.p += ((w.on ? 1 : 0) - w.p) * (1 - exp(-h / 0.9));
      w.fl *= exp(-h / 0.45);
      w.qm = 1 + 0.15 * sin(w.w1 * S.t + w.f1) + 0.11 * sin(w.w2 * S.t + w.f2);
      // Past the twelfth switch the oldest pumping and its stop are let go,
      // which changes the drawdown by a few percent over four seconds.
      if (w.ev.length > CAPEV) {
        w.ev[0].w -= h / 4;
        w.ev[1].w -= h / 4;
        if (w.ev[0].w <= 0) w.ev.splice(0, 2);
      }
    }
    if (S.tabAge >= 0.1) {
      tables(S);
      S.tabAge = 0;
    }
    S.tabAge += h;
    moveParticles(S, h);
  }
}

function splat(buf, px, py, wgt) {
  const ix = floor(px - 0.5), iy = floor(py - 0.5);
  for (let yy = iy - 1; yy <= iy + 2; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = yy + 0.5 - py;
    for (let xx = ix - 1; xx <= ix + 2; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = xx + 0.5 - px;
      buf[yy * W + xx] += wgt * exp(-(dx * dx + dy * dy) * 0.7);
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.q0 = 0.05 * cl(k[1], 0.4, 4);
  S.gk = 0.028 * pow(3.2, cl(k[2], -1, 1));
  S.dd = 0.5 / cl(k[3], 0.01, 0.3);
  if (!S.warm) {
    S.warm = true;
    // The wells have been switching for 170 s before the first frame, and the
    // plume has had 40 s to cross the field.
    S.t = -170;
    while (S.t < 0) {
      const t = S.t;
      for (let i = 0; i < NW; i++) {
        const w = S.wells[i];
        if (t >= w.tNext) toggle(w, t);
      }
      S.t += 0.5;
    }
    for (let i = 0; i < NW; i++) {
      const w = S.wells[i];
      while (w.ev.length > CAPEV) w.ev.splice(0, 2);
      w.p = w.on ? 1 : 0;
    }
    S.t = 0;
    advance(S, 40, 0.1);
  }
  const d = cl(dt || 0, 0, 0.1);
  for (let i = 0; i < NP; i++) {
    S.ox[i] = S.px[i];
    S.oy[i] = S.py[i];
  }
  advance(S, d, 0.05);
  // The trail: what was laid down fades with a time constant of 0.35 s and
  // each tracer lays itself down along the way it came.
  const dec = exp(-d / 0.35), TB = S.TB, FB = S.FB, HB = S.HB, UB = S.UB, UH = S.UH;
  for (let i = 0; i < W * H; i++) {
    TB[i] *= dec;
    UB[i] *= dec;
    FB[i] = 0;
    HB[i] = 0;
    UH[i] = 0;
  }
  const dep = 1 - dec;
  for (let i = 0; i < NP; i++) {
    const st = S.st[i];
    if (st === 1) {
      const fade = min(1, S.age[i] / 0.8) * min(1, (S.life[i] - S.age[i]) / 2.5);
      const x0 = S.ox[i], y0 = S.oy[i], x1 = S.px[i], y1 = S.py[i];
      if (x1 < -3 || x1 > W + 3 || y1 < -3 || y1 > H + 3) continue;
      const len = sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
      const n = min(8, max(1, ceil(len / 0.9)));
      const wgt = (S.wg[i] * fade * 0.5 * dep) / n;
      for (let q = 1; q <= n; q++) {
        const qx = x0 + ((x1 - x0) * q) / n, qy = y0 + ((y1 - y0) * q) / n;
        splat(TB, qx, qy, wgt);
        splat(UB, qx, qy, wgt * S.hq[i]);
      }
      splat(HB, x1, y1, S.wg[i] * fade * 0.8);
      splat(UH, x1, y1, S.wg[i] * fade * 0.8 * S.hq[i]);
    } else if (st === 2) {
      const u = S.tm[i] / 0.55;
      splat(FB, S.px[i], S.py[i], 1.6 * u);
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const { tabS, tabG, wells, TB, HB, UB, UH, FB, c, c2, c3 } = S;
  const gE = S.gE, ex = S.ex, ey = S.ey, inv = 1 / RSTEP, hue = S.hue;
  // Two sets of contours. The rings are lines of equal drawdown, as a
  // hydrogeologist maps a cone of depression, 2 LEDs wide at any slope and let
  // go where they would be closer than about 3.5 LEDs. The faint straight
  // lines are the regional head: two octaves of interval laid over each other
  // and cross-faded, so turning the slope up thins them smoothly.
  const dS = 0.095 * pow(S.q0 / 0.1, 0.6);
  const lv = Math.log2((9 * gE) / 0.05), oct = floor(lv), DELTA = 0.05 * pow(2, oct), wOdd = 1 - sm(0, 1, lv - oct);
  const tiltAmp = 0.35 + 0.65 * sm(0.004, 0.1, gE);
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      let sS = 0, gx = 0, gy = 0;
      let wa = 0, wd = 0, wh = 0, wo = 0;
      for (let k = 0; k < NW; k++) {
        const w = wells[k], dx = px - w.x, dy = py - w.y, r0 = sqrt(dx * dx + dy * dy), r = r0 * inv;
        const j = r < NR - 2 ? floor(r) : NR - 2, f = r < NR - 2 ? r - j : 1, o = k * NR + j;
        sS += tabS[o] + (tabS[o + 1] - tabS[o]) * f;
        const G = tabG[o] + (tabG[o + 1] - tabG[o]) * f;
        gx -= G * dx;
        gy -= G * dy;
        if (r0 < 16) {
          const rr = (r0 - 3.6) / 1.2, pw = w.p;
          const ring = exp(-rr * rr), core = exp(-(r0 * r0) / 2.2), halo = exp(-r0 / 6);
          wa += ring * (0.3 + 0.7 * pw) + w.fl * exp(-(r0 * r0) / 20);
          wd += core * pw;
          wh += halo * pw * 0.22;
          wo += exp(-(r0 * r0) / 10) * (1 - pw);
        }
      }
      const tilt = (ex * (px - 32) + ey * (py - 64)) / 70;
      const gm = sqrt(gx * gx + gy * gy) + 1e-4;
      // Drawdown rings.
      const ph = sS / dS, kk = Math.round(ph);
      const dr = (abs(ph - kk) * dS) / gm, ring = kk >= 1 ? exp(-(dr * dr) / 1.7) * sm(3.5, 6.5, dS / gm) : 0;
      // Regional contours.
      const hr = -gE * 70 * tilt, ph2 = hr / DELTA, k2 = Math.round(ph2);
      const dg = (abs(ph2 - k2) * DELTA) / gE, reg = exp(-(dg * dg) / 1.7) * (k2 % 2 === 0 ? 1 : wOdd);
      const band = max(ring, 0.42 * reg * (1 - 0.7 * min(1, sS * 2)));
      const m = cl(0.6 - tiltAmp * 0.3 * tilt - 0.4 * tanh(sS / 0.7), 0, 1);
      // A warm hue reads as brown when it is dim, so the field lifts where K1 carries it through orange.
      const hf = 0.63 - 0.15 * m + hue - 0.025 * band, hw = hf - floor(hf + 0.43), warm = max(0, 1 - abs(hw - 0.07) / 0.13);
      hsv(hf, 0.92 - 0.5 * m * m * m - 0.25 * band, (0.15 + 0.27 * m + 0.36 * band) * (1 + 0.35 * warm), c);
      let r = c[0], g = c[1], b = c[2];
      const dark = 1 - 0.55 * min(1, wo);
      r *= dark;
      g *= dark;
      b *= dark;
      const wi = wa + wd * 0.9 + wh;
      if (wi > 0.003) {
        hsv(0.93 + hue, 0.78 - 0.4 * min(1, wd), 1, c2);
        const q = min(1.15, wi);
        r += c2[0] * q;
        g += c2[1] * q;
        b += c2[2] * q;
      }
      const I = TB[y * W + x] + HB[y * W + x];
      if (I > 0.004) {
        const a = sm(0.03, 0.45, I), dn = sm(0.5, 4, I), hp = (UB[y * W + x] + UH[y * W + x]) / I;
        hsv(0.122 + hue + 0.02 * cl(hp, -1, 1) + 0.024 * dn, 0.95 - 0.35 * dn, 0.8 + 0.2 * sm(0.25, 2.2, I), c3);
        const keep = 1 - 0.95 * a;
        r = r * keep + c3[0] * a;
        g = g * keep + c3[1] * a;
        b = b * keep + c3[2] * a;
      }
      const F = FB[y * W + x];
      if (F > 0.01) {
        const a = min(1, F);
        r += a;
        g += a * 0.95;
        b += a * 0.85;
      }
      display.setPixel(x, y, Math.round(min(1, r) * 255), Math.round(min(1, g) * 255), Math.round(min(1, b) * 255));
    }
  }
}
