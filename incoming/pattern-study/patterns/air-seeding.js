// ===== Patternflow pattern =====
// Title:   Air Seeding
// Family:  xylem
// Idea:    A vertical cut through a plant stem, fourteen columns of overlapping sap vessels, in which a drought that swells and eases at irregular times pulls air through the pit membranes from each embolised vessel into its neighbours, so teal conducting vessels flash and go champagne one after another in avalanches and refill from the bottom when the tension lets go.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: air seeding in xylem (Martin Zimmermann, "Xylem Structure and the Ascent of Sap", 1983, year from memory): sap under tension is metastable, and air in one vessel is pulled through the pit membrane into a water-filled neighbour once the tension passes that pit's own air-entry pressure; the vulnerability curve of lost conductance against tension (John Sperry and Melvin Tyree, 1988, year from memory), which here comes out of the thresholds and the network and is not drawn; segmentation, short vessels with many end walls holding an embolism in and long ones letting it run (Zimmermann); refilling of embolised vessels when the tension eases. Simplified to a bond cascade on a graph: one threshold per pit contact, a rate where the physics has a meniscus, one tension for the whole stem, refilling at a random time and no flow in the model at all, only a picture of it. Pattern round 296
// Round:   296
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.4..3, Drought=-1..1, Segment=-1..1
//
// Knob 1: Hue. An offset round the wheel for sap, air and wall together. At 0 the sap is teal (hue 0.47), the air a pale champagne (0.09) and the wall deep blue (0.56); at 0.25 the sap is violet and the air grey-green; at 0.5 the sap is red and the air blue-grey; at 0.75 the sap is lime and the air mauve.
// Knob 2: Pace. The speed of the whole model, 1 at the opening 2, 0.2 at 0.4 and 1.5 at 3. It carries the swell and ease of the tension (waves of 29 to 131 s at pace 1), the spread of air from vessel to vessel, refilling, the fade of the flash and the sap pulses. A vessel of the average length, 21 LEDs, fills again in 1.5 s at the opening, 1.0 s at 3 and 7.7 s at 0.4, and at 0.4 a drought takes minutes to build.
// Knob 3: Drought. Where the mean tension sits against the pit thresholds, 0.93 + 0.37 x the knob: 0.56 at -1, 0.93 at the opening and 1.30 at 1. Over 900 s the share of vessels that are air averages about 6 percent at -1, 35 to 52 at the opening and 85 to 95 at 1 (three runs of a test harness each). At -1 the tension stays under nearly every pit and a vessel now and then cavitates on its own and refills; at the opening swells reach the weak pits and avalanches run through part of the stem and fade; at 1 almost the whole stem is air and the vessels that refill are cut down again within a few seconds.
// Knob 4: Segment. The mean length of a vessel, 22 LEDs x 2.2 to the power of the knob, 10 at -1, 23 at the opening and 48 at 1, each vessel 0.55 to 1.45 times that with a 2 LED end wall; 190, 90 and 50 vessels are on the panel. A long vessel lies along its neighbours for more length, so its contact holds more pits and the weakest of them sets the threshold: lower, and an avalanche runs up a column. Short vessels meet over little length and the embolism stays in its few neighbours. Turning the knob stretches the vessels from the top of the panel and each keeps its state; the pit thresholds are drawn again.
//
// The model. Fourteen columns 2.1 to 4 LEDs wide with about 1.5 LEDs between them, each a chain of vessels at its own random offset, so vessels in neighbouring columns overlap in places. A contact is a lateral pit field where two vessels overlap by 3 LEDs or more, or the end wall between two vessels of one column. Its threshold is that of the weakest of n pits, 2.55 x (-ln u / n)^(1/3) with u drawn at random, n the overlap over 3 LEDs (at least 0.7) or 1.2 for an end wall. The stem is under one tension T: the mean, 0.6 x a sum of waves of 83, 47, 131 and 29 s (amplitudes 0.30, 0.22, 0.16, 0.10), a slow random walk (sd 0.12, 150 s memory) and a noise (sd 0.075, 15 s memory). A water vessel next to an air one is seeded at up to 2.2 times a second as T climbs 0.26 past the pit threshold; each vessel also has a flaw at its own threshold (1.35 on average, sd 0.28, redrawn when it refills) above which it cavitates by itself at 0.35 a second, steeply less below, plus a floor of 0.002 a second. An air vessel refills at 0.3 a second when T is under 0.5 and a ninth of that over 1.0, never sooner than 1 s after it emptied; the pits round it are drawn again. The embolism front runs from the seeding pit at 90 LEDs a second, the refill front climbs from the bottom at 15 and the flash fades over about 0.4 s. Sap pulses climb the conducting vessels at 6.5 x (0.25 + 1.1 x the share of the stem that conducts) LEDs a second, faster in the wide ones. Pits next to an air vessel flicker as T nears their threshold and the water vessel they would feed flickers pale with them; a seeding lights its pit. Three soft glows drift over the panel on periods of 2 to 9 minutes. The first update runs the model for 90 s and on until the share of air suits the drought, so the opening frame is part-way through a cascade.

const W = 64, H = 128, NC = 14, KM = 28, NV = NC * KM, NPIT = NV * 4;
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

const PW = 2.55, SHAPE = 3;        // pit threshold scale and the Weibull shape of one pit
const KS = 2.2, KN = 0.35, NK = 7, KB = 0.002; // seeding rate, flaw rate and how steeply it climbs with T
const KR = 0.3, KRF = 0.09;        // refill rate and the share of it that is left under tension
const SE = 90, SR = 15;            // LEDs a second: embolism front and refill front
const FADE = 0.16;                 // seconds, the cavitation flash
const LS0 = 22, LSK = 2.2;         // vessel length at 0 and the factor a unit of knob multiplies it by

function gauss() {
  return sqrt(-2 * log(random() + 1e-9)) * cos(TAU * random());
}

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const r = i === 0 ? v : i === 1 ? q : i === 2 ? p : i === 3 ? p : i === 4 ? t : v;
  const g = i === 0 ? t : i === 1 ? v : i === 2 ? v : i === 3 ? q : i === 4 ? p : p;
  const b = i === 0 ? p : i === 1 ? p : i === 2 ? t : i === 3 ? v : i === 4 ? v : q;
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

export function setup(params) {
  const S = {
    warm: false, tm: 0, clock: 0, act: 1, vsp: 6.5, hue: 0, k3: 0, mean: 1, Ls: 0, T: 1, G: 0.6, ou: 0, rw: 0, nv: 0, np: 0, nAir: 0,
    ph: [0, 0, 0, 0, 0], dtAcc: 0,
    cx: new Float32Array(NC), hw: new Float32Array(NC), base: new Float32Array(NC), cum: new Float32Array(NC * (KM + 1)),
    y0: new Float32Array(NV), y1: new Float32Array(NV), vl: new Int16Array(NV), isv: new Uint8Array(NV),
    st: new Uint8Array(NV), tt: new Float32Array(NV), ys: new Float32Array(NV), rf: new Float32Array(NV).fill(-1), fl: new Float32Array(NV),
    pc: new Float32Array(NV), phs: new Float32Array(NV), lam: new Float32Array(NV), gp: new Float32Array(NV), gl: new Float32Array(NV), p2: new Float32Array(NV),
    haz: new Float32Array(NV), hy: new Float32Array(NV), hj: new Int16Array(NV), vx: new Float32Array(NV), vf: new Float32Array(NV),
    vm: new Uint8Array(NV), vc: new Float32Array(NV), vR: new Float32Array(NV),
    pa: new Int16Array(NPIT), pb: new Int16Array(NPIT), pn: new Float32Array(NPIT), pt: new Float32Array(NPIT),
    pxx: new Float32Array(NPIT), pyy: new Float32Array(NPIT), pk: new Uint8Array(NPIT), pe: new Float32Array(NPIT), pf: new Float32Array(NPIT), pph: new Float32Array(NPIT),
    vid: new Int16Array(W * H).fill(-1), cov: new Float32Array(W * H), lu: new Float32Array(W * H),
    lf: new Float32Array(W * H), pit: new Float32Array(W * H),
    er: new Float32Array(W * H), eg: new Float32Array(W * H), eb: new Float32Array(W * H), tmp: new Float32Array(W * H),
    bl: [], cw: [0, 0, 0], cp: [0, 0, 0], ca: [0, 0, 0], cf: [0, 0, 0], cl: [0, 0, 0], cx2: [0, 0, 0],
  };
  // Columns of different bore, scaled to fill the panel's width with a gap of about 1.5 LEDs between them.
  let tot = 0;
  for (let c = 0; c < NC; c++) {
    S.hw[c] = 1.05 + 0.95 * random();
    tot += 2 * S.hw[c] + 1.5;
  }
  const sc = W / tot;
  let xx = 0;
  for (let c = 0; c < NC; c++) {
    S.hw[c] *= sc;
    const pw = 2 * S.hw[c] + 1.5 * sc;
    S.cx[c] = xx + pw / 2;
    xx += pw;
    S.base[c] = -0.05 - 0.85 * random();
    let acc = 0;
    for (let k = 0; k <= KM; k++) {
      S.cum[c * (KM + 1) + k] = acc;
      acc += 0.55 + 0.9 * random();
    }
  }
  for (let i = 0; i < NV; i++) {
    S.phs[i] = random();
    S.lam[i] = 15 + 12 * random();
    S.gp[i] = random();
    S.gl[i] = 26 + 22 * random();
    S.p2[i] = TAU * random();
    S.pc[i] = flaw();
  }
  for (let k = 0; k < 3; k++) S.bl.push({ fx: 0.018 + 0.03 * random(), fy: 0.012 + 0.024 * random(), px: TAU * random(), py: TAU * random(), a: 0, r: 0 });
  S.bl[0].a = 0.2; S.bl[0].r = 26;
  S.bl[1].a = -0.17; S.bl[1].r = 34;
  S.bl[2].a = 0.15; S.bl[2].r = 30;
  S.lgx = new Float32Array(17 * 33);
  params.s = S;
}

// The mean tension for a Drought knob value.
function meanOf(k3) {
  return 0.93 + 0.37 * k3;
}

function flaw() {
  return cl(1.35 + 0.28 * gauss(), 0.8, 2.6);
}

// Lays the vessels out for a mean length Ls: the same fixed run of relative lengths in each column, scaled, so a turn of the knob stretches them.
function build(S, Ls) {
  S.Ls = Ls;
  const { y0, y1, vl, isv, cum, base } = S;
  let nv = 0;
  for (let c = 0; c < NC; c++) {
    for (let k = 0; k < KM; k++) {
      const i = c * KM + k, o = c * (KM + 1) + k;
      y0[i] = Ls * (base[c] + cum[o]) + 1;
      y1[i] = Ls * (base[c] + cum[o + 1]) - 1;
      if (y1[i] > -0.5 && y0[i] < H + 0.5 && y1[i] - y0[i] > 2.4) {
        isv[i] = 1;
        vl[nv++] = i;
      } else isv[i] = 0;
    }
  }
  S.nv = nv;
  raster(S);
  contacts(S);
}

function raster(S) {
  const { vid, cov, lu, y0, y1, vl, cx, hw } = S;
  vid.fill(-1);
  cov.fill(0);
  for (let n = 0; n < S.nv; n++) {
    const i = vl[n], c = (i / KM) | 0, x0 = cx[c], w = hw[c];
    const yc = (y0[i] + y1[i]) / 2, hl = (y1[i] - y0[i]) / 2, rc = min(w, 1.3, hl);
    const ya = max(0, floor(y0[i] - 1)), yb = min(H - 1, ceil(y1[i] + 1));
    const xa = max(0, floor(x0 - w - 1)), xb = min(W - 1, ceil(x0 + w + 1));
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const dx = abs(x + 0.5 - x0) - (w - rc), dy = abs(y + 0.5 - yc) - (hl - rc);
        const ex = max(dx, 0), ey = max(dy, 0);
        const d = sqrt(ex * ex + ey * ey) + min(max(dx, dy), 0) - rc;
        const cv = cl(0.5 - d, 0, 1), p = y * W + x;
        if (cv > cov[p]) {
          cov[p] = cv;
          vid[p] = i;
          lu[p] = (x + 0.5 - x0) / w;
        }
      }
    }
  }
}

function drawPit(S, j) {
  const n = S.pn[j];
  S.pt[j] = PW * pow(-log(random() + 1e-6) / n, 1 / SHAPE);
}

function contacts(S) {
  const { y0, y1, isv, cx, hw } = S;
  let np = 0;
  const add = (a, b, n, x, y, kind) => {
    if (np >= NPIT) return;
    S.pa[np] = a;
    S.pb[np] = b;
    S.pn[np] = n;
    S.pxx[np] = x;
    S.pyy[np] = y;
    S.pk[np] = kind;
    S.pph[np] = TAU * random();
    S.pe[np] = 0;
    S.pf[np] = 0;
    drawPit(S, np);
    np++;
  };
  for (let c = 0; c < NC; c++) {
    for (let k = 0; k < KM; k++) {
      const a = c * KM + k;
      if (!isv[a]) continue;
      if (k + 1 < KM && isv[a + 1]) add(a, a + 1, 1.2, cx[c], (y1[a] + y0[a + 1]) / 2, 1);
      if (c + 1 < NC) {
        const gx = (cx[c] + hw[c] + cx[c + 1] - hw[c + 1]) / 2;
        for (let m = 0; m < KM; m++) {
          const b = (c + 1) * KM + m;
          if (!isv[b]) continue;
          const lo = max(y0[a], y0[b]), hi = min(y1[a], y1[b]);
          if (hi - lo >= 3) add(a, b, max(0.7, (hi - lo) / 3), gx, (lo + hi) / 2, 0);
        }
      }
    }
  }
  S.np = np;
}

function tension(S) {
  const tm = S.tm, p = S.ph;
  const w = 0.3 * sin(TAU * tm / 83 + p[0]) + 0.22 * sin(TAU * tm / 47 + p[1]) + 0.16 * sin(TAU * tm / 131 + p[2]) + 0.1 * sin(TAU * tm / 29 + p[3]);
  S.T = S.mean + 0.6 * w + S.ou + S.rw;
}

function embolise(S, i, y) {
  S.st[i] = 1;
  S.tt[i] = 0;
  S.rf[i] = -1;
  S.ys[i] = cl(y, S.y0[i] + 1, S.y1[i] - 1);
  S.fl[i] = 1;
}

function refilled(S, i) {
  S.st[i] = 0;
  S.tt[i] = 0;
  S.rf[i] = -1;
  S.pc[i] = flaw();
  for (let j = 0; j < S.np; j++) if (S.pa[j] === i || S.pb[j] === i) drawPit(S, j);
}

// One step of the model, d seconds of the Lab's time.
function step(S, d) {
  const dm = d * S.act;
  S.tm += dm;
  S.clock += d;
  const { st, tt, rf, fl, haz, hy, hj, vl, pa, pb, pt, pe, pf, pc, y0, y1 } = S;
  // Tension: the mean, waves that share no period, a slow walk and a short-memory noise.
  S.ou += -S.ou / 15 * dm + 0.075 * sqrt(2 * dm / 15) * gauss();
  S.rw += -S.rw / 150 * dm + 0.12 * sqrt(2 * dm / 150) * gauss();
  tension(S);
  const T = S.T, nv = S.nv, np = S.np;
  for (let n = 0; n < nv; n++) {
    const i = vl[n];
    haz[i] = 0;
    hj[i] = -1;
    S.vx[i] = 0;
  }
  const kp = 1 - exp(-dm / 0.25), dpf = exp(-dm / FADE);
  for (let j = 0; j < np; j++) {
    const a = pa[j], b = pb[j], sa = st[a], sb = st[b];
    let target = 0;
    if (sa !== sb) {
      const s = sa ? a : b, t = sa ? b : a;
      if (tt[s] > 0.12 && (rf[s] < 0 || rf[s] < 0.6)) {
        const lam = KS * sm(0, 1, (T - pt[j]) / (0.1 * PW));
        if (lam > 0) {
          haz[t] += lam;
          if (hj[t] < 0 || lam > hy[t]) {
            hy[t] = lam;
            hj[t] = j;
          }
        }
        target = cl((T - 0.8 * pt[j]) / (0.35 * pt[j]), 0, 1);
      }
    }
    pe[j] += (target - pe[j]) * kp;
    if (pe[j] > 0.02) {
      const t = st[a] ? b : a;
      if (st[t] === 0 && pe[j] > S.vx[t]) S.vx[t] = pe[j];
    }
    pf[j] *= dpf;
  }
  const lamR = KR * (KRF + (1 - KRF) * (1 - sm(0.5, 1.0, T)));
  let air = 0, wsum = 0, tot = 0;
  const fd = exp(-dm / FADE);
  for (let n = 0; n < nv; n++) {
    const i = vl[n], c = (i / KM) | 0, ar = (y1[i] - y0[i]) * S.hw[c] * S.hw[c];
    tot += ar;
    if (st[i] === 0) {
      wsum += ar;
      const hz = haz[i], hn = min(5, KB + KN * exp(NK * (T - pc[i])));
      const h = hz + hn;
      if (h > 0 && random() < 1 - exp(-h * dm)) {
        if (hz > hn && hj[i] >= 0) {
          const j = hj[i];
          embolise(S, i, S.pyy[j]);
          pf[j] = 1;
        } else embolise(S, i, y0[i] + (y1[i] - y0[i]) * random());
      } else S.phs[i] += S.vsp * dm * (S.hw[c] / 1.5) * (S.hw[c] / 1.5) / S.lam[i];
    } else {
      air++;
      tt[i] += dm;
      if (rf[i] < 0) {
        if (tt[i] > 1 && random() < 1 - exp(-lamR * dm)) rf[i] = 0;
      } else {
        rf[i] += dm * SR / (y1[i] - y0[i] + 2);
        if (rf[i] >= 1) refilled(S, i);
      }
      S.gp[i] -= 1.8 * dm / S.gl[i];
    }
    fl[i] *= fd;
  }
  S.nAir = air;
  const g = tot > 0 ? wsum / tot : 0;
  S.G += (g - S.G) * (1 - exp(-dm / 2));
  S.vsp = 6.5 * (0.25 + 1.1 * S.G);
  S.dtAcc += d;
}

function lightField(S) {
  const tm = S.tm, lg = S.lgx, bl = S.bl;
  for (let j = 0; j < 33; j++) {
    for (let i = 0; i < 17; i++) {
      let v = 1;
      for (let k = 0; k < 3; k++) {
        const b = bl[k], bx = 32 + 30 * sin(b.fx * tm + b.px), by = 64 + 66 * sin(b.fy * tm + b.py);
        const dx = i * 4 - bx, dy = j * 4 - by;
        v += b.a * exp(-(dx * dx + dy * dy) / (2 * b.r * b.r));
      }
      lg[j * 17 + i] = v;
    }
  }
  const lf = S.lf;
  for (let y = 0; y < H; y++) {
    const fy = y / 4, j = min(31, floor(fy)), v = fy - j;
    for (let x = 0; x < W; x++) {
      const fx = x / 4, i = min(15, floor(fx)), u = fx - i, o = j * 17 + i;
      lf[y * W + x] = (lg[o] * (1 - u) + lg[o + 1] * u) * (1 - v) + (lg[o + 17] * (1 - u) + lg[o + 18] * u) * v;
    }
  }
}

function render(S, display) {
  const { vid, cov, lu, lf, er, eg, eb, tmp, pit, vm, vc, vR, y0, y1, vl } = S;
  const tm = S.tm;
  lightField(S);
  // Colours: sap, its pale crest, air, flash, wall.
  const h0 = S.hue;
  hsv(0.47 + h0, 0.88, 1, S.cw);
  hsv(0.5 + h0, 0.32, 1, S.cp);
  hsv(0.09 + h0, 0.22, 1, S.ca);
  hsv(0.13 + h0, 0.2, 1, S.cf);
  hsv(0.56 + h0, 0.7, 1, S.cl);
  const cw = S.cw, cp = S.cp, ca = S.ca, cf = S.cf, cwl = S.cl;
  const press = cl((S.T - 0.7) / 1.0, 0, 1);
  // Fronts, per vessel.
  for (let n = 0; n < S.nv; n++) {
    const i = vl[n];
    if (S.st[i] === 0) vm[i] = 0;
    else if (S.rf[i] >= 0) {
      vm[i] = 3;
      vc[i] = y1[i] + 1 - S.rf[i] * (y1[i] - y0[i] + 2);
    } else if (S.tt[i] * SE < (y1[i] - y0[i]) / 2 + 3 + max(abs(S.ys[i] - y0[i]), abs(S.ys[i] - y1[i]))) {
      vm[i] = 2;
      vc[i] = S.ys[i];
      vR[i] = S.tt[i] * SE;
    } else vm[i] = 1;
  }
  const pg = 0.8 + 0.2 * S.G;
  for (let n = 0; n < S.nv; n++) {
    const i = vl[n], e = S.vx[i];
    S.vf[i] = e > 0.02 ? e * max(0, 0.5 + 0.5 * sin(6.1 * S.clock + S.p2[i]) * sin(3.7 * S.clock + 1.7 * S.p2[i])) : 0;
  }
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, i = vid[p], cv = cov[p], L = lf[p];
      let r = 0, g = 0, b = 0;
      if (i >= 0) {
        const l = lu[p], shade = 1 - 0.26 * l * l;
        const md = vm[i];
        let a = md === 1 ? 1 : 0, edge = 0;
        if (md === 2) {
          const dd = vR[i] - abs(yy - vc[i]);
          a = cl(0.5 + dd / 1.8, 0, 1);
          edge = 0.9 * exp(-dd * dd / 6);
        } else if (md === 3) {
          const dd = vc[i] - yy;
          a = cl(0.5 + dd / 1.8, 0, 1);
          edge = 0.5 * exp(-dd * dd / 6);
        }
        let wr = 0, wg = 0, wb = 0;
        if (a < 1) {
          const u = yy / S.lam[i] + S.phs[i];
          let q = 0.5 + 0.5 * (0.75 * sin(TAU * u) + 0.25 * sin(TAU * 2.37 * u + S.p2[i]));
          q = q * q * (1.7 - 0.7 * q);
          const v = (0.28 + 0.48 * pg * q) * shade * (1 - 0.18 * press);
          const pw2 = q * 0.2 * pg + S.vf[i] * 0.3;
          wr = cw[0] * v + cp[0] * pw2;
          wg = cw[1] * v + cp[1] * pw2;
          wb = cw[2] * v + cp[2] * pw2;
        }
        let ar = 0, ag = 0, ab = 0;
        if (a > 0) {
          const q = 0.5 + 0.5 * sin(TAU * (yy / S.gl[i] + S.gp[i]) + S.p2[i]);
          const v = (0.37 + 0.22 * q * q) * (0.88 + 0.24 * S.p2[i] / TAU) * shade;
          ar = ca[0] * v;
          ag = ca[1] * v;
          ab = ca[2] * v;
        }
        const f = edge + S.fl[i] * (0.25 + 0.6 * a);
        r = ((1 - a) * wr + a * ar + cf[0] * f) * L;
        g = ((1 - a) * wg + a * ag + cf[1] * f) * L;
        b = ((1 - a) * wb + a * ab + cf[2] * f) * L;
      }
      er[p] = r * cv;
      eg[p] = g * cv;
      eb[p] = b * cv;
    }
  }
  // Pits that are about to give way or have just given way.
  pit.fill(0);
  const tf = S.clock;
  for (let j = 0; j < S.np; j++) {
    const fx = S.pf[j], ex = S.pe[j];
    let v = fx;
    if (ex > 0.02) {
      const fk = 0.5 + 0.5 * sin(5.3 * tf + S.pph[j]) * sin(3.1 * tf + 2.1 * S.pph[j] + 1);
      v += 0.5 * ex * max(0, fk);
    }
    if (v < 0.03) continue;
    const kind = S.pk[j], sx = kind ? 1.8 : 1.5, sy = kind ? 1.1 : 1.7, px = S.pxx[j], py = S.pyy[j];
    for (let y = max(0, floor(py - 4)); y <= min(H - 1, floor(py + 4)); y++) {
      const dy = (y + 0.5 - py) / sy;
      for (let x = max(0, floor(px - 4)); x <= min(W - 1, floor(px + 4)); x++) {
        const dx = (x + 0.5 - px) / sx;
        pit[y * W + x] += v * exp(-(dx * dx + dy * dy) / 2);
      }
    }
  }
  // Glow: the vessels' light bleeds into the walls round them.
  for (let c = 0; c < 3; c++) {
    const src = c === 0 ? er : c === 1 ? eg : eb;
    for (let y = 0; y < H; y++) {
      const o = y * W;
      for (let x = 0; x < W; x++) {
        const xm2 = x > 1 ? x - 2 : 0, xm1 = x > 0 ? x - 1 : 0, xp1 = x < W - 1 ? x + 1 : W - 1, xp2 = x < W - 2 ? x + 2 : W - 1;
        tmp[o + x] = (src[o + xm2] + 2 * src[o + xm1] + 3 * src[o + x] + 2 * src[o + xp1] + src[o + xp2]) / 9;
      }
    }
    for (let y = 0; y < H; y++) {
      const o0 = max(0, y - 2) * W, o1 = max(0, y - 1) * W, o2 = y * W, o3 = min(H - 1, y + 1) * W, o4 = min(H - 1, y + 2) * W;
      for (let x = 0; x < W; x++) {
        const bleed = (tmp[o0 + x] + 2 * tmp[o1 + x] + 3 * tmp[o2 + x] + 2 * tmp[o3 + x] + tmp[o4 + x]) / 9;
        const p = o2 + x, wall = 0.13 * (c === 0 ? cwl[0] : c === 1 ? cwl[1] : cwl[2]) * lf[p];
        const vv = src[p] + (1 - cov[p]) * (wall + 0.6 * bleed) + (c === 0 ? cf[0] : c === 1 ? cf[1] : cf[2]) * pit[p] * 0.75;
        src[p] = vv;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      display.setPixel(x, y, cl(er[p] * 255, 0, 255) | 0, cl(eg[p] * 255, 0, 255) | 0, cl(eb[p] * 255, 0, 255) | 0);
    }
  }
}

function warmUp(S, k) {
  S.k3 = cl(k[2], -1, 1);
  S.mean = meanOf(S.k3);
  S.vsp = 6.5;
  build(S, LS0 * pow(LSK, cl(k[3], -1, 1)));
  S.ph = [TAU * random(), TAU * random(), TAU * random(), TAU * random()];
  S.act = 1;
  S.tm = 0;
  for (let i = 0; i < 1800; i++) step(S, 0.05);
  // Then on until the stem shows a mix that suits the drought, so the first frame is part-way through an avalanche and not at rest.
  const c = 0.47 + 0.4 * S.k3;
  for (let i = 0; i < 4000; i++) {
    const f = S.nAir / S.nv;
    if (f >= c - 0.1 && f <= c + 0.1) break;
    step(S, 0.05);
  }
  S.dtAcc = 0;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  if (!S.warm) {
    S.warm = true;
    warmUp(S, k);
  }
  S.act = cl(k[1], 0.4, 3) / 2;
  S.mean += (meanOf(cl(k[2], -1, 1)) - S.mean) * (1 - exp(-cl(dt || 0, 0, 0.1) / 0.6));
  const Ls = LS0 * pow(LSK, cl(k[3], -1, 1));
  if (abs(Ls - S.Ls) > 0.04) build(S, Ls);
  step(S, cl(dt || 0, 0, 0.1));
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  render(S, display);
}
