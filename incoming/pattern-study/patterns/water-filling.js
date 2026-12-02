// ===== Patternflow pattern =====
// Title:   Water Filling
// Family:  waterfilling
// Idea:    A fading radio channel pours a fixed amount of power over 64 subcarriers like water into a bowl whose floor is the noise, so the surface stays flat while deep fades stand out of it as dry islands, and the history of where the water lay falls up the panel as a waterfall streaked by slanting dark lines where the islands passed.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the capacity of parallel Gaussian channels (Claude Shannon, 1949) and its water-filling power allocation (Robert Gallager, 1968), with Rayleigh fading in Jakes' Doppler model (William Jakes, 1974), from memory, pattern round 308
// Round:   310
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Power=0.5..9, Delay=3.2..6, Doppler=0.25..0.95
//
// Knob 1: Hue. Turns the whole palette round the wheel together: teal water, ochre rock and a gold waterline at 0.
// Knob 2: Power. 0.5 to 9 in units of the average signal to noise a subcarrier gets, opening at 2. How much water there is to pour: the flat surface rises and falls, so rocks sink under it or stand out of it as islands and the waterfall brightens or goes dark.
// Knob 3: Delay. 3.2 to 6, opening at the bottom. How far apart the radio paths arrive in time. Short, the channel has a few broad fades and the rocks are wide hills; long, there are many narrow fades and the floor is a ragged row of spikes.
// Knob 4: Doppler. 0.25 to 0.95, opening at the bottom. How fast the fades move over time: slow, the dark islands in the waterfall climb in long gentle slants and the rocks sway; fast, the stripes lean far over and the floor churns.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, sin, cos, log, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---- layout -----------------------------------------------------------------
const NSC = 64;                      // subcarriers, one panel column each
const SUBX = 3, NSS = NSC * SUBX;    // the floor is read three times a column so a rock's outline is smooth
const WF = 63;                       // waterfall rows, y 0..62; two dark rows between, the bowl is y 65..127
const BOWL_Y0 = 65, HB = 63;
const ROWS_PS = 16, TSUB = 3;        // waterfall rows a second, each the mean of three channel readings
const SUB_DT = 1 / (ROWS_PS * TSUB);
const RING = 70;

// ---- the channel -------------------------------------------------------------
const FSPAN = 1.6;                                 // delay in cycles across the band, per unit of the Delay knob
const LP = 5;                                      // paths
const TAU_U = [0, 0.19, 0.43, 0.71, 1];            // each path's share of the delay spread
const COS_TH = [0.88, -0.71, 0.36, -0.95, 0.47];    // cosine of each path's arrival angle: its share of the Doppler shift
const PHI0 = [0.4, 2.3, 4.1, 1.2, 5.3];
const SW_T = [47, 61, 83, 37, 71];                  // seconds a path takes to swell and fade
const SW_P = [0.9, 3.1, 5.0, 2.2, 4.4];
const AMP = (() => {
  const a = [1, 0.9, 0.8, 0.72, 0.62];
  let s = 0;
  for (const v of a) s += v * v;
  return a.map((v) => v / sqrt(s));
})();
const HGAIN = 1.6;                                 // bowl heights a unit of mapped noise stands for, so spikes may reach the top of the panel
const HW_A = 0.3, HW_X = 100, HW_N = log(1 + HW_X / HW_A);       // the one map from a noise level to a height, the same for floor and surface

// a height in rows from a mapped noise level; past 44 rows it eases toward the top of the panel so a tall rock ends in a point, not a flat cut
const rows = (v) => {
  const z = HB * HGAIN * v;
  return z < 44 ? z : 44 + 19 * (1 - exp(-(z - 44) / 19));
};
const hmap = (x) => log(1 + (x < HW_X ? x : HW_X) / HW_A) / HW_N;

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function tone(v) {
  if (v <= 0.6) return Math.round(255 * (v < 0 ? 0 : v));
  return Math.round(255 * (0.6 + 0.2 * (1 - exp(-(v - 0.6) / 0.2))));
}

export function setup(params) {
  params.st = null;
}

function initState(params, kv) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    t: 0, rest: 0, k: [0, 2, 3.2, 0.25], ks: [0, 2, 3.2, 0.25],
    psi: PHI0.slice(), tauKey: -1,
    cE: f64(LP * NSS), sE: f64(LP * NSS),
    ns: f64(NSS), srt: f64(NSC), nc: f64(NSC),
    // waterfall ring: depth (in bowl heights) and clarity of every column, newest at head
    dep: new Float32Array(RING * NSC), clr: new Float32Array(RING * NSC),
    head: 0, count: 0, accD: f64(NSC), accQ: f64(NSC), nsub: 0, frac: 0,
    // the bowl as it is now
    fl: f64(NSS), zs: 0, mu: 1, cn: 0.7, cs: 0.7, wetF: f64(NSC), qq: f64(NSC),
  };
  st.k = clampKnobs(kv);
  st.ks = st.k.slice();
  buildE(st);
  params.st = st;
  // the waterfall is already full of the channel the knobs describe
  for (let n = 0; n < 6.5 / SUB_DT; n++) subStep(st);
  prepBowl(st, 0);
  return st;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 9), cl(kv[2], 3.2, 6), cl(kv[3], 0.25, 0.95)];
}

// the phase every path adds at every subcarrier: exp(-j 2 pi f tau), f measured from the middle of the band
function tauNow(st) {
  const t = st.t;
  return st.ks[2] * (1 + 0.16 * sin(TAU * t / 67 + 1.1) + 0.09 * sin(TAU * t / 29 + 1.3));
}
function buildE(st) {
  const d = tauNow(st);
  for (let l = 0; l < LP; l++) {
    const tau = d * TAU_U[l];
    for (let s = 0; s < NSS; s++) {
      const w = TAU * ((s + 0.5) / NSS - 0.5) * tau * FSPAN;
      st.cE[l * NSS + s] = cos(w);
      st.sE[l * NSS + s] = -sin(w);
    }
  }
  st.tauKey = d;
}

// |H|^2 at every subcarrier read, turned into the noise to gain ratio N
const gR = new Float64Array(LP), gI = new Float64Array(LP);
const mA = new Float64Array(LP);
function channel(st, s0, s1, stride) {
  // the paths swell and fade over a minute or two, and the whole channel with them, so a long look never meets the same hour twice
  const t = st.t;
  let sum = 0;
  for (let l = 0; l < LP; l++) {
    const m = AMP[l] * (1 + 0.45 * sin(TAU * t / SW_T[l] + SW_P[l]));
    mA[l] = m;
    sum += m * m;
  }
  const g = exp(0.15 * sin(TAU * t / 113 + 0.7) + 0.1 * sin(TAU * t / 59 + 2.1)) / sqrt(sum);
  for (let l = 0; l < LP; l++) {
    gR[l] = mA[l] * g * cos(st.psi[l]);
    gI[l] = mA[l] * g * sin(st.psi[l]);
  }
  for (let s = s0; s < s1; s += stride) {
    let re = 0, im = 0;
    for (let l = 0; l < LP; l++) {
      const c = st.cE[l * NSS + s], d = st.sE[l * NSS + s];
      re += gR[l] * c - gI[l] * d;
      im += gR[l] * d + gI[l] * c;
    }
    st.ns[s] = 1 / max(re * re + im * im, 1e-3);
  }
}

// pour P over the floor: the water stands at mu, and a column holds mu - N where that is more than nothing
function waterLevel(st, power) {
  st.srt.set(st.nc);
  st.srt.sort();
  let cum = 0, mu = 0;
  for (let k = 0; k < NSC; k++) {
    cum += st.srt[k];
    mu = (power + cum) / (k + 1);
    if (k === NSC - 1 || mu <= st.srt[k + 1]) break;
  }
  return mu;
}

function readCentres(st) {
  channel(st, 1, NSS, SUBX);
  for (let i = 0; i < NSC; i++) st.nc[i] = st.ns[i * SUBX + 1];
}

// one reading of the channel for the waterfall; three of them make a row
function subStep(st) {
  if (abs(tauNow(st) - st.tauKey) > 5e-4) buildE(st);
  readCentres(st);
  const mu = waterLevel(st, NSC * st.ks[1]), hm = hmap(mu);
  for (let i = 0; i < NSC; i++) {
    const h = hmap(st.nc[i]);
    st.accD[i] += hm > h ? hm - h : 0;
    st.accQ[i] += cl(1.25 - 2.1 * h, 0, 1);
  }
  advancePhase(st, SUB_DT);
  if (++st.nsub === TSUB) {
    st.nsub = 0;
    st.head = (st.head + 1) % RING;
    const o = st.head * NSC;
    for (let i = 0; i < NSC; i++) {
      st.dep[o + i] = st.accD[i] / TSUB;
      st.clr[o + i] = st.accQ[i] / TSUB;
      st.accD[i] = 0; st.accQ[i] = 0;
    }
    if (st.count < RING) st.count++;
  }
}

function advancePhase(st, d) {
  const fd = st.ks[3];
  for (let l = 0; l < LP; l++) {
    let p = st.psi[l] + TAU * fd * COS_TH[l] * d;
    p -= TAU * floor(p / TAU);
    st.psi[l] = p;
  }
  st.t += d;
}

// the bowl at this instant: the floor at every read, the level, how much the channel carries
function prepBowl(st, dt) {
  channel(st, 0, NSS, 1);
  for (let i = 0; i < NSC; i++) st.nc[i] = st.ns[i * SUBX + 1];
  const P = NSC * st.ks[1];
  const mu = waterLevel(st, P);
  st.mu = mu;
  st.zs = rows(hmap(mu));
  let c = 0;
  for (let i = 0; i < NSC; i++) if (mu > st.nc[i]) c += log(mu / st.nc[i]) / log(2);
  // against a flat channel given the same power; the channel pays for its fades
  const rbar = 0.88 + 0.32 * exp(-(st.ks[1] - 0.5) / 1.4);
  const cn = cl(0.55 + (c / (NSC * log(1 + st.ks[1]) / log(2)) - rbar) / 0.3, 0, 1);
  st.cn = cn;
  st.cs += (cn - st.cs) * (1 - exp(-dt / 0.6));
  for (let s = 0; s < NSS; s++) st.fl[s] = rows(hmap(st.ns[s]));
  for (let i = 0; i < NSC; i++) {
    let w = 0;
    for (let k = 0; k < SUBX; k++) if (st.fl[i * SUBX + k] < st.zs) w++;
    st.wetF[i] = w / SUBX;
    st.qq[i] = cl(1.25 - 2.1 * hmap(st.nc[i]), 0, 1);
  }
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 3.2, 0.25];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.25), a2 = 1 - exp(-d / 0.35);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a2;
  st.ks[3] += (st.k[3] - st.ks[3]) * a2;
  // the waterfall takes a reading every SUB_DT and the bowl is read at the end of the frame
  let rem = d + st.rest;
  st.rest = 0;
  while (rem >= SUB_DT) {
    subStep(st);
    rem -= SUB_DT;
  }
  st.rest = rem;
  st.frac = (st.nsub + rem / SUB_DT) / TSUB;
  if (abs(tauNow(st) - st.tauKey) > 5e-4) buildE(st);
  prepBowl(st, d);
}

// ---- draw -------------------------------------------------------------------
const rowD = new Float64Array(NSC), rowQ = new Float64Array(NSC);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 3.2, 0.25] }, params);
  const st = params.st;
  const hs = st.ks[0];
  const t = st.t;

  // ---- the waterfall: row k above the bottom shows what the bowl held k rows ago
  const dscale = 0.22 + 0.2 * sstep(0.5, 3, st.ks[1]) + 0.26 * sstep(3, 9, st.ks[1]);
  const gh = 0.62 + hs;
  hsv(gh, 0.75, 0.034);
  const gnd0 = cr, gnd1 = cg, gnd2 = cb;
  for (let k = 0; k < WF; k++) {
    const y = WF - 1 - k;
    let j = k - st.frac;
    if (j < 0) j = 0;
    const i0 = floor(j), f = j - i0;
    const a0 = ((st.head - i0 + RING * 4) % RING) * NSC, a1 = ((st.head - i0 - 1 + RING * 4) % RING) * NSC;
    for (let i = 0; i < NSC; i++) {
      rowD[i] = st.dep[a0 + i] * (1 - f) + st.dep[a1 + i] * f;
      rowQ[i] = st.clr[a0 + i] * (1 - f) + st.clr[a1 + i] * f;
    }
    const fade = 1 - 0.42 * (k / (WF - 1));
    for (let x = 0; x < W; x++) {
      const dn = cl(rowD[x] * HGAIN / dscale, 0, 1), b = dn * (1.6 - 0.6 * dn), q = rowQ[x];
      hsv(0.47 + hs + 0.13 * (1 - q) + 0.03 * (1 - b), 0.88 - 0.12 * b, (0.034 + 0.66 * b * (0.78 + 0.22 * q)) * fade);
      display.setPixel(x, y, tone(cr), tone(cg), tone(cb));
    }
  }
  for (let y = WF; y < BOWL_Y0; y++)
    for (let x = 0; x < W; x++) display.setPixel(x, y, tone(gnd0), tone(gnd1), tone(gnd2));

  // ---- the bowl
  const fl = st.fl, Zs = st.zs;
  const lineB = 0.5 + 0.5 * st.cs;
  for (let y = BOWL_Y0; y < H; y++) {
    const z0 = H - 1 - y, zc = z0 + 0.5;
    const dz = Zs - zc;
    const ln0 = max(0, 1 - abs(zc - Zs) / 1.25);
    const ln = ln0 * ln0 * (3 - 2 * ln0);
    const haze = dz < 0 ? 1 + 2.4 * exp(dz / 16) : 1;
    for (let x = 0; x < W; x++) {
      const s0 = x * SUBX;
      let rockD = 0, rockW = 0, wat = 0;
      for (let k = 0; k < SUBX; k++) {
        const f = fl[s0 + k];
        const top = f < z0 + 1 ? f : z0 + 1;
        const rt = top > z0 ? top - z0 : 0;
        const wt = (f < Zs ? f : Zs) < z0 + 1 ? (f < Zs ? f : Zs) : z0 + 1;
        const rw = wt > z0 ? wt - z0 : 0;
        rockW += rw;
        rockD += rt - rw;
        const lo = f > z0 ? f : z0, hi = Zs < z0 + 1 ? Zs : z0 + 1;
        if (hi > lo) wat += hi - lo;
      }
      rockW /= SUBX; rockD /= SUBX; wat /= SUBX;
      const sky = 1 - rockW - rockD - wat;
      let R = sky * gnd0 * haze, G = sky * gnd1 * haze, B = sky * gnd2 * haze;
      const q = st.qq[x];
      let wr = 0, wg = 0, wb = 0;
      if (wat > 0.001 || rockW > 0.001) {
        const dd = dz > 0 ? dz : 0;
        hsv(0.47 + hs + 0.13 * (1 - q) + 0.03 * min(dd / 30, 1), 0.86, (0.3 + 0.34 * q) * (0.3 + 0.7 * exp(-dd / 13)));
        wr = cr; wg = cg; wb = cb;
        R += wat * wr; G += wat * wg; B += wat * wb;
      }
      if (rockW > 0.001 || rockD > 0.001) {
        const ph = zc * 0.62 + 0.8 * sin(zc * 0.11 + x * 0.045) + 0.35 * sin(x * 0.21 + zc * 0.05);
        const band = 0.7 * (0.5 + 0.5 * sin(ph)) + 0.3 * (0.5 + 0.5 * sin(ph * 2.3 + 1.1));
        const depthDim = 0.72 + 0.28 * min(zc / 30, 1);
        if (rockW > 0.001) {
          // under the water the rock is the same strata seen through it
          hsv(0.035 + hs + 0.035 * band, 0.78, (0.22 + 0.24 * band) * depthDim);
          R += rockW * (0.8 * cr + 0.2 * wr * 0.7); G += rockW * (0.8 * cg + 0.2 * wg * 0.7); B += rockW * (0.8 * cb + 0.2 * wb * 0.7);
        }
        if (rockD > 0.001) {
          const fc = fl[s0 + 1];
          const rim = 1 + 0.4 * sstep(2.6, 0, fc - zc);
          hsv(0.045 + hs + 0.045 * band, 0.82 - 0.12 * band, (0.4 + 0.3 * band) * rim);
          R += rockD * cr; G += rockD * cg; B += rockD * cb;
        }
      }
      if (ln > 0) {
        const lw = (0.4 + 0.6 * st.wetF[x]) * lineB * ln * (1 + 0.12 * sin(0.5 * x - 2.2 * t));
        hsv(0.12 + hs, 0.55, 0.8);
        R += lw * cr; G += lw * cg; B += lw * cb;
      }
      display.setPixel(x, y, tone(R), tone(G), tone(B));
    }
  }
}
