// ===== Patternflow pattern =====
// Title:   Green Wave
// Family:  signalprogression
// Idea:    A time-space diagram of one road with eight traffic signals: position runs across, time runs down, every car leaves a slanting line coloured by its speed, the signals stand as red bars and teal rails, and a soft green band shows the one slope along which a platoon meets nothing but green, so a good offset lets platoons ride the band untouched while a bad one turns the diagram into a staircase of queues.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Time-space diagram with signal progression bands (John Morgan, John Little, 1964) and the Intelligent Driver Model (Martin Treiber, Ansgar Hennecke, Dirk Helbing, 2000), from memory, pattern round 293
// Round:   295
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Flow=0.5..4, Offset=-1..1, Green=-1..1
//
// Knob 1: Hue. Turns every colour round the wheel. At 0 fast cars are white-cyan and slow ones violet, the signals are magenta over teal rails and the progression band is green; the ground stays navy at every setting, and glows that would turn brown go grey-blue. The palette also breathes about 0.06 of a turn by itself over a few minutes.
// Knob 2: Flow. Cars arriving at the left edge, on an exponential scale: 2 a minute at 0.5, 5.6 at the opening value 2, 22 at 4, with the demand itself swelling and thinning on beats of 15 to 130 s. A signal passes about 13 a minute, so above that the queue at the first light backs up to the panel edge and platoons fill the band shoulder to shoulder.
// Knob 3: Offset. How the lights are staggered against the travel time between them at the speed limit. At -1 the offsets are reversed (every platoon meets each red head on), at -0.5 all signals change together, at the opening value 0 they are the ideal green wave and platoons ride the band, at 1 each light has an offset of its own and the diagram is a staircase of stops. On top of any setting the plan drifts over minutes: the band is wide, then a ribbon, then gone, then back.
// Knob 4: Green. The share of the cycle that is green, 30 percent at -1, 51 percent at the opening value, 70 percent at 1. The band is as wide as the green window, so it is a ribbon at -1, where the signals cannot pass what the road brings and queues spill back toward the edge, and fills most of the panel at 1.

const W = 64, H = 128;
const { floor, round, min, max, abs, exp, log, sqrt, sin, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The road. One LED column is 18 m, so 64 of them are 1152 m; one row is 1.2 s of traffic,
// so 128 rows hold 154 s. At the speed limit of 15 m/s a car moves exactly one column per
// row, which puts its line at 45 degrees on the panel.
const CELL = 18, VLIM = 15, DTROW = 1.2, SUB = 6, DTS = DTROW / SUB;
const KAP = CELL / (VLIM * DTROW); // rows a speed-limit car takes per column
const RPS = 4; // rows the panel scrolls a second (the traffic runs 4.8 times faster than the clock)
const NS = 8, NH = 200; // signals, rows of history (the 128 shown and the band's look-back)
// Intelligent Driver Model (Treiber, Hennecke, Helbing 2000): free acceleration, comfortable
// braking, jam gap, car length. The exponent is 4. A car's own speed, headway and
// acceleration are drawn round these.
const A0 = 1.6, BC = 2.5, S0 = 2, LEN = 5;
const XSPAWN = -6 * CELL, XEND = 68 * CELL; // cars enter 6 columns left of the panel
const NOSE = 0.14; // the drawn centre sits this far behind the front bumper, in columns
const AMBER = 3, BSTOP = 3.2, BHARD = 6; // amber seconds; braking a driver accepts at amber and at red
const CNOM = 60, LAG = 3; // cycle in seconds; start-up lag the ideal offset allows for
const SIG = 0.55, SIGO = 2.4; // width of a car's trace and of its occupancy glow, in columns

function gauss() {
  return sqrt(-2 * log(1 - random())) * Math.cos(TAU * random());
}
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
}
// A dim orange, yellow or olive reads as brown mud on the LEDs, so glows in that band are lifted
// and thinned of colour.
function tone(h, s, v) {
  h -= floor(h);
  const w = sm(0.02, 0.07, h) * (1 - sm(0.2, 0.3, h));
  const c = hsv(h, s * (1 - 0.3 * w), v * (1 + 0.55 * w));
  return c;
}
// A faint glow in that band would be brown, so where its hue lands there it turns to a cool grey-blue.
function glow(h, s) {
  h -= floor(h);
  const w = sm(0.0, 0.04, h) * (1 - sm(0.22, 0.29, h)), c = hsv(h, s, 1), q = hsv(0.58, 0.3, 1.2);
  return [c[0] + (q[0] - c[0]) * w, c[1] + (q[1] - c[1]) * w, c[2] + (q[2] - c[2]) * w];
}
function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
// Slow clouds over the ground: a lattice of nodes 16 LED apart, each swelling on its own beat of 20 to 150 s.
const GX = 5, GY = 9, GS = 16;
function clouds(T, seed, out) {
  for (let i = 0; i < GX * GY; i++) {
    const h = fmix(i * 7919 + seed);
    out[i] = sin(TAU * ((1 / 150 + (1 / 20 - 1 / 150) * ((h & 255) / 255)) * T + ((h >>> 8) & 255) / 255));
  }
}
function knee(v) {
  if (v <= 0) return 0;
  return v < 0.62 ? v : 0.62 + 0.38 * (1 - exp(-(v - 0.62) / 0.38));
}

export function setup(params) {
  // Signals: stop lines spread from column 3 to 58, spacings uneven by up to a fifth.
  const xs = [], gaps = [];
  let tot = 0;
  for (let i = 0; i < NS - 1; i++) {
    gaps.push(0.82 + 0.36 * random());
    tot += gaps[i];
  }
  let x = 3;
  xs.push(x);
  for (let i = 0; i < NS - 1; i++) {
    x += (gaps[i] / tot) * 55;
    xs.push(round(x * 2) / 2);
  }
  const P = [];
  for (let i = 0; i < NS; i++) P.push(new Float64Array(NH));
  const near = [];
  for (let c = 0; c < W; c++) {
    const l = [];
    for (let i = 0; i < NS; i++) if (abs(c + 0.5 - (xs[i] + 2.3)) < 7) l.push(i);
    near.push(l);
  }
  params.s = {
    k: [0, 2, 0, 0.06], warm: false,
    t: 0, rt: 0, gain: 1, cl: new Float32Array(GX * GY), mean: 0.4, sacc: 0, sub: 0, head: 0, nrows: 0, nid: 0,
    xs, xm: xs.map((v) => v * CELL), near,
    // control state
    r: 1, kap: 0, g: 0.51, rT: 1, kT: 0, gT: 0.51, flow: 7, Phi: random(), C: CNOM, vm: 1, cp: [760, 413, 151, 97].map((T) => T * (0.92 + 0.16 * random())),
    ph: [0, 1, 2, 3, 4, 5, 6].map(() => TAU * random()),
    rho0: xs.map(() => random()), jp: xs.map(() => 420 + 730 * random()), jq: xs.map(() => 260 + 440 * random()), jh: xs.map(() => TAU * random()), jr: xs.map(() => 350 + 600 * random()), gi: new Float64Array(NS).fill(0.51), rp: xs.map(() => 700 + 900 * random()), rph: xs.map(() => TAU * random()),
    p: new Float64Array(NS), st: new Uint8Array(NS),
    // traffic
    veh: [], sp: 3, back: 0, inc: 90 + 100 * random(),
    // history, newest row at head
    P, D: new Float32Array(NH * W), VW: new Float32Array(NH * W), O: new Float32Array(NH * W),
    Dacc: new Float32Array(W), Vacc: new Float32Array(W), Oacc: new Float32Array(W), Os: new Float32Array(W),
    BT: new Float32Array(214),
    ry: new Float32Array(H * NS), r0: new Int16Array(H), r1: new Int16Array(H), rf: new Float32Array(H), ra: new Float32Array(H),
  };
}

// ---- signals ----
function control(S, d) {
  const t = S.t, ramp = sm(330, 760, t); // the slow drift fades in after the warm-up
  const kk = 1 - exp(-d / 20);
  S.r += (S.rT - S.r) * kk;
  S.kap += (S.kT - S.kap) * kk;
  S.g += (S.gT - S.g) * kk;
  const dr = ramp * (0.24 * sin(TAU * t / 1370 + S.ph[0]) + 0.18 * sin(TAU * t / 2110 + S.ph[1]) + 0.14 * sin(TAU * t / 897 + S.ph[2]));
  const gd = (0.07 * sin(TAU * t / 640 + S.ph[0] + 2) + 0.045 * sin(TAU * t / 331 + S.ph[3]) + 0.04 * sin(TAU * t / 113 + S.ph[6]));
  // the cycle length breathes between about 45 and 78 s; it opens near 66 s
  const cp = S.cp, cw = (k) => sin((TAU * (t - 330)) / cp[k] + 0.3);
  const C = CNOM * (1 + 0.15 * cw(0) + 0.09 * cw(1) + 0.06 * cw(2) + 0.04 * cw(3));
  S.C = C;
  S.vm = 1 + 0.08 * sin((TAU * t) / 530 + S.ph[6]) + 0.05 * sin((TAU * t) / 291 + S.ph[0]);
  S.Phi += d / C;
  const r = S.r + dr, af = AMBER / C, g = cl(S.g + gd, 0.25, 0.75);
  for (let i = 0; i < NS; i++) {
    const dtau = ((S.xs[i] - S.xs[0]) * CELL) / (VLIM * S.vm); // the plan follows the speed the road is running at
    const rho = S.rho0[i] + 0.5 * sin((TAU * t) / S.rp[i] + S.rph[i]);
    // each light also wanders on its own beats, a few seconds early or late
    const jit = ramp * (3 * sin((TAU * t) / S.jp[i] + S.jh[i]) + 2 * sin((TAU * t) / S.jq[i] + S.jh[i] * 1.7));
    const off = (1 - S.kap) * (r * dtau + LAG * r) + S.kap * rho * C + jit;
    const p = S.Phi - off / C;
    S.p[i] = p;
    const f = p - floor(p), gi = cl(g + ramp * 0.03 * sin((TAU * t) / S.jr[i] + S.jh[i] * 2.3), 0.22, 0.78);
    S.gi[i] = gi;
    S.st[i] = f < gi - af ? 0 : f < gi ? 1 : 2;
  }
}

function newCar(S) {
  const c = {
    x: XSPAWN, v: 0, id: S.nid++, ns: 0, dec: 0, rt: 0, hold: 0,
    v0: VLIM * S.vm * cl(exp(0.045 * gauss()), 0.88, 1.12),
    T: 1.1 * cl(exp(0.12 * gauss()), 0.75, 1.35),
    a0: A0 * cl(exp(0.1 * gauss()), 0.75, 1.3),
  };
  return c;
}

// Acceleration from one thing ahead: the IDM interaction term, (s*/s)^2.
function inter(c, s, dv) {
  const ss = S0 + max(0, c.v * c.T + (c.v * dv) / (2 * sqrt(c.a0 * BC)));
  const q = ss / max(s, 0.1);
  return q * q;
}

function step(S, d) {
  S.t += d;
  control(S, d);
  const V = S.veh;
  // arrivals at the left edge: a Poisson stream, a few waiting at most, let in when the road has room
  const mod = max(0.2, 1 + 0.3 * sin((TAU * S.t) / 610 + S.ph[5]) + 0.2 * sin((TAU * S.t) / 287 + S.ph[6]) + 0.3 * sin((TAU * S.t) / 131 + S.ph[1]) + 0.2 * sin((TAU * S.t) / 79 + S.ph[2]));
  S.sp -= d;
  while (S.sp <= 0) {
    S.sp += -log(1 - random()) / ((S.flow / 60) * mod);
    if (S.back < 3) S.back++;
  }
  if (S.back > 0) {
    const c = newCar(S), last = V.length ? V[V.length - 1] : null;
    const vin = last ? min(c.v0, last.v + 1) : c.v0;
    const gap = last ? last.x - LEN - XSPAWN : 1e9;
    if (gap >= S0 + vin * c.T + 1.5) {
      c.v = vin;
      V.push(c);
      S.back--;
    }
  }
  S.inc -= d;
  if (S.inc <= 0) {
    S.inc = 110 + 170 * random();
    const c = V.length ? V[floor(random() * V.length)] : null;
    if (c && c.x > 3 * CELL && c.x < 56 * CELL && c.v > 5) c.hold = 8 + 10 * random();
  }
  const n = V.length, accs = S.accs || (S.accs = new Float32Array(512));
  for (let i = 0; i < n; i++) {
    const c = V[i];
    while (c.ns < NS && c.x > S.xm[c.ns]) {
      c.ns++;
      c.dec = 0;
    }
    let z = 0;
    if (i > 0) {
      const l = V[i - 1];
      z = inter(c, l.x - LEN - c.x, c.v - l.v);
    }
    if (c.ns < NS) {
      const sg = S.st[c.ns], ds = S.xm[c.ns] - c.x;
      if (sg === 0) {
        if (c.dec === 1 && c.v < 3) {
          // a stopped car waits a moment after the light changes
          c.rt -= d;
          if (c.rt <= 0) c.dec = 0;
        } else c.dec = 0;
      } else if (c.dec === 0) {
        const need = (c.v * c.v) / (2 * max(ds, 0.2));
        c.dec = need <= (sg === 1 ? BSTOP : BHARD) ? 1 : 2;
        if (c.dec === 1) c.rt = 0.7 + 0.9 * random();
      }
      if (c.dec === 1) z = max(z, inter(c, ds, c.v));
    }
    const r4 = c.v / c.v0, r2 = r4 * r4;
    let ac = cl(c.a0 * (1 - r2 * r2 - z), -9, c.a0);
    if (c.hold > 0) {
      // a car that stops where it should not (a delivery, a breakdown) holds the lane for a while
      ac = min(ac, c.v > 0.2 ? -BC : 0);
      if (c.v <= 0.2) c.hold -= d;
    }
    accs[i] = ac;
  }
  for (let i = 0; i < n; i++) {
    const c = V[i], v1 = max(0, c.v + accs[i] * d);
    c.x += 0.5 * (c.v + v1) * d;
    c.v = v1;
    if (i > 0) {
      const l = V[i - 1], lim = l.x - LEN - 0.5;
      if (c.x > lim) {
        c.x = lim;
        if (c.v > l.v) c.v = l.v;
      }
    }
  }
  while (V.length && V[0].x > XEND) V.shift();
  // the traces of this sub-step go into the row being built
  const w = 1 / SUB, Da = S.Dacc, Va = S.Vacc, Oa = S.Oacc;
  for (let i = 0; i < V.length; i++) {
    const c = V[i], px = c.x / CELL - NOSE;
    if (px < -7 || px > W + 7) continue;
    const u = min(1.3, c.v / VLIM);
    for (let x = max(0, floor(px - 3)), x1 = min(W - 1, floor(px + 3)); x <= x1; x++) {
      const dx = x + 0.5 - px, k = exp(-(dx * dx) / (2 * SIG * SIG)) * w;
      Da[x] += k;
      Va[x] += k * u;
    }
    for (let x = max(0, floor(px - 7)), x1 = min(W - 1, floor(px + 7)); x <= x1; x++) {
      const dx = x + 0.5 - px;
      Oa[x] += exp(-(dx * dx) / (2 * SIGO * SIGO)) * w;
    }
  }
  S.sub++;
  if (S.sub >= SUB) {
    S.sub = 0;
    S.head = (S.head + 1) % NH;
    S.nrows++;
    const o = S.head * W;
    for (let x = 0; x < W; x++) {
      S.D[o + x] = Da[x];
      S.VW[o + x] = Va[x];
      // occupancy: a wide glow of how many cars are near, smoothed from row to row
      S.Os[x] = S.Os[x] * 0.62 + (1 - exp(-0.6 * Oa[x])) * 0.38;
      S.O[o + x] = S.Os[x];
      Da[x] = 0;
      Va[x] = 0;
      Oa[x] = 0;
    }
    for (let i = 0; i < NS; i++) S.P[i][S.head] = S.p[i];
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const k3 = cl(kn[2], -1, 1), k4 = cl(kn[3], -1, 1);
  S.rT = k3 < 0 ? 1 + 2 * k3 : 1;
  S.kT = k3 > 0 ? k3 : 0;
  S.gT = 0.5 + 0.2 * k4;
  S.flow = 2 * exp((log(11) * (cl(kn[1], 0.5, 4) - 0.5)) / 3.5);
  if (!S.warm) {
    // 330 s of traffic first, so the road, the queues and the band already stand on the first frame.
    S.warm = true;
    S.r = S.rT; S.kap = S.kT; S.g = S.gT;
    for (let i = 0; i < 330 / DTS; i++) step(S, DTS);
  }
  // A dense road lights most of the panel, so the exposure eases down until the mean sits near 0.42.
  S.gain += (cl(0.42 / max(0.05, S.mean / S.gain), 0.5, 1.1) - S.gain) * (1 - exp(-d / 6));
  S.rt += d;
  S.sacc += d * RPS * SUB;
  let n = 0;
  while (S.sacc >= 1 && n < 40) {
    S.sacc -= 1;
    step(S, DTS);
    n++;
  }
  if (S.sacc > 4) S.sacc = 0;
}

// Phase of signal i at a row age (rows before the newest finished one; negative is ahead of it).
function pAt(S, i, age) {
  const P = S.P[i];
  if (age <= 0) return P[S.head] - (age * DTROW) / S.C;
  if (age >= NH - 1) return P[(S.head + 1) % NH] - ((age - (NH - 1)) * DTROW) / S.C;
  const a0 = floor(age), f = age - a0;
  const i0 = (S.head - a0 + NH) % NH, i1 = (i0 - 1 + NH) % NH;
  return P[i0] * (1 - f) + P[i1] * f;
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const k0 = S.k[0], frac = (S.sub + S.sacc) / SUB, C = S.C;
  const hb = 0.5 + k0 + 0.035 * sin((TAU * S.t) / 467 + S.ph[2]) + 0.025 * sin((TAU * S.t) / 811 + S.ph[4]), e = 0.035, af = AMBER / C;
  // palette
  const lean = 0.05 * sin(TAU * k0);
  const GROUND = hsv(0.65 + lean, 0.9, 1);
  const FAST = tone(hb, 0.3, 1), MID = tone(hb + 0.09, 0.75, 1), SLOW = tone(hb + 0.2, 0.85, 1);
  const BAND = glow(hb - 0.1, 0.8), RAIL = glow(hb - 0.04, 0.75), RED = tone(hb + 0.38, 0.8, 1);
  const DENS = glow(hb + 0.07, 0.8);
  // the band: for each line of slope one column a row, labelled by its age at column 0, the product of
  // the green windows it meets at every stop line
  const BT = S.BT, J0 = -2, JN = 208, kv = KAP / S.vm;
  for (let j = J0; j <= JN; j++) {
    let b = 1;
    for (let i = 0; i < NS && b > 0.001; i++) {
      const p = pAt(S, i, j - S.xs[i] * kv), f = p - floor(p);
      b *= sm(0, e, f) * (1 - sm(S.gi[i] - e, S.gi[i], f));
    }
    BT[j - J0] = b;
  }
  // per display row: which history rows it reads, and how red each signal is there
  for (let y = 0; y < H; y++) {
    const a = y - frac;
    let k = floor(a), f = a - k;
    if (a < 0) { k = 0; f = 0; }
    S.r0[y] = (S.head - k + NH) % NH;
    S.r1[y] = (S.head - k - 1 + 2 * NH) % NH;
    S.rf[y] = f;
    S.ra[y] = a;
    for (let i = 0; i < NS; i++) {
      const p = pAt(S, i, a), ff = p - floor(p), gg = S.gi[i];
      const red = sm(gg - af - 0.02, gg - af + 0.02, ff) * 0.35 + sm(gg - 0.02, gg + 0.02, ff) * 0.65;
      S.ry[y * NS + i] = red;
    }
  }
  clouds(S.rt, 977, S.cl);
  const D = S.D, VW = S.VW, O = S.O, gain = S.gain, CL = S.cl;
  let tot = 0;
  for (let y = 0; y < H; y++) {
    const o0 = S.r0[y] * W, o1 = S.r1[y] * W, f = S.rf[y], a = S.ra[y];
    for (let x = 0; x < W; x++) {
      const xc = x + 0.5;
      const gx = xc / GS, gy = (y + 0.5) / GS, ix = floor(gx), iy = floor(gy);
      let fx = gx - ix, fy = gy - iy;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const q0 = iy * GX + ix;
      const cv = 0.5 + 0.5 * ((CL[q0] * (1 - fx) + CL[q0 + 1] * fx) * (1 - fy) + (CL[q0 + GX] * (1 - fx) + CL[q0 + GX + 1] * fx) * fy);
      const gv = 0.04 + 0.19 * cv * cv;
      let R = GROUND[0] * gv, G = GROUND[1] * gv, B = GROUND[2] * gv;
      // the progression band
      const jf = a + xc * kv - J0, j0 = floor(jf), jj = jf - j0;
      const bnd = BT[j0] * (1 - jj) + BT[j0 + 1] * jj;
      const bi = 0.12 * bnd;
      R += BAND[0] * bi; G += BAND[1] * bi; B += BAND[2] * bi;
      // occupancy glow
      const ov = O[o0 + x] * (1 - f) + O[o1 + x] * f;
      const oi = 0.2 * ov;
      R += DENS[0] * oi; G += DENS[1] * oi; B += DENS[2] * oi;
      // rails and red bars
      const nl = S.near[x];
      for (let q = 0; q < nl.length; q++) {
        const i = nl[q], dx = xc - (S.xs[i] + 2.3), red = S.ry[y * NS + i];
        const bar = cl(2.0 - abs(dx), 0, 1);
        const halo = exp(-(dx * dx) / 12);
        const gl = (1 - red) * (0.17 * exp(-(dx * dx) / 2.4) + 0.06 * halo);
        const rl = red * (0.58 * bar + 0.09 * halo);
        R += RAIL[0] * gl + RED[0] * rl;
        G += RAIL[1] * gl + RED[1] * rl;
        B += RAIL[2] * gl + RED[2] * rl;
      }
      // cars
      const dv = D[o0 + x] * (1 - f) + D[o1 + x] * f;
      if (dv > 0.004) {
        const vw = VW[o0 + x] * (1 - f) + VW[o1 + x] * f, u = cl(vw / dv, 0, 1.2);
        const br = 1 - exp(-1.4 * dv);
        let c0, c1, t;
        if (u < 0.55) { c0 = SLOW; c1 = MID; t = u / 0.55; } else { c0 = MID; c1 = FAST; t = cl((u - 0.55) / 0.45, 0, 1); }
        const vb = br * (0.3 + 0.42 * cl(u, 0, 1));
        R += (c0[0] + (c1[0] - c0[0]) * t) * vb;
        G += (c0[1] + (c1[1] - c0[1]) * t) * vb;
        B += (c0[2] + (c1[2] - c0[2]) * t) * vb;
      }
      R *= gain; G *= gain; B *= gain;
      tot += max(R, G, B);
      display.setPixel(x, y, round(knee(R) * 255), round(knee(G) * 255), round(knee(B) * 255));
    }
  }
  S.mean = tot / (W * H);
}
