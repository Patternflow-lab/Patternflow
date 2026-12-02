// ===== Patternflow pattern =====
// Title:   Switchback Field Lines
// Family:  alfvenwaves
// Idea:    About twenty-eight bright magnetic field lines of the young solar wind run up the panel from the Sun at the bottom, gold where they point outward and cyan where they have been folded back, while Alfven wave packets climb them at the wave speed and bend whole bands of lines into gold-cyan-gold S-shaped switchbacks with a hot orange-white knee at each fold, between packets a small wiggle keeps every line alive, and new packets are born at random places all the time so the pattern of folds never settles or returns.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Alfven waves (Hannes Alfven, 1942); the switchbacks Parker Solar Probe found in the young solar wind, where the field direction swings past 90 degrees from radial and back (Bale et al. and Kasper et al., 2019); the large-amplitude spherically polarized Alfven wave that keeps the field strength constant while the direction turns (Barnes and Hollweg, 1974), all from memory
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Wind=0.4..4, Patch=-1..1, Fold=0..1
//
// Knob 1: Hue. Turns the whole palette round the wheel. At 0 the outward legs are gold, the folded-back legs cyan and the space behind them indigo.
// Knob 2: Wind. 0.4 to 4, opening at 2. The Alfven speed: how fast the packets climb the lines and how fast the shimmer and the wiggle run. At 0.4 a packet takes about 40 seconds to cross the panel, at 4 about 9.
// Knob 3: Patch. -1 to 1, opening at 0, the middle. The size of the packets and how far apart they are born. At -1 they are narrow and short and many, at 0 medium, at 1 broad and long and fewer, so whole sheets of lines fold at once. The size changes the packets already alive at once; the spacing of the next births follows slowly.
// Knob 4: Fold. 0 to 1, opening at 0.06. How far a line turns inside a packet. At 0 it passes 90 degrees from radial only slightly (about 0.55 pi), so a short reversed leg is still there to see, the Lab opens it at about 0.68 pi with a clear diagonal leg, and at 1 it makes a deep full S (about 0.95 pi) with the leg running nearly straight back down.

const W = 64, H = 128;
const { floor, abs, exp, sqrt, sin, cos, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - floor(x);
const rnd = (a, b) => a + (b - a) * Math.random();

// ---- the lines -----------------------------------------------------------------
const NLN = 28;                    // field lines
const DS = 0.65;                   // arc step, LED
const MAXS = 800;                  // samples a line may take
const SP = W / NLN;
const FOOT = [], LBRIGHT = [], LSIG = [];
for (let i = 0; i < NLN; i++) {
  FOOT.push((i + 0.5) * SP + (frac(i * 0.618034 + 0.31) - 0.5) * 0.62 * SP);
  LBRIGHT.push(0.88 + 0.12 * frac(i * 0.754878 + 0.2));
  LSIG.push(0.56 + 0.06 * frac(i * 0.381966 + 0.7));
}
const PX = new Float32Array(NLN * MAXS), PY = new Float32Array(NLN * MAXS), PJ = new Float32Array(NLN * MAXS);
const LEN = new Int32Array(NLN);

// background Alfvenic wiggle: three waves, wavelength along the line, wavelength across the lines, amplitude
const BGL = [31, 53, 117], BGM = [47, -71, 163], BGA = [0.10, 0.09, 0.10];

// ---- the picture buffers --------------------------------------------------------
const buf = new Float32Array(W * H * 3);    // outward legs and the glow, added
const buf2 = new Float32Array(W * H * 3);   // folded-back legs, laid over the first
const tmp = new Float32Array(W * H * 3);
const TONE = new Uint8Array(1025);
for (let i = 0; i <= 1024; i++) TONE[i] = Math.round(196 * (1 - exp(-1.55 * (i / 256))));

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- knobs ---------------------------------------------------------------------------
function mapKnobs(kv) {
  const h = cl(kv[0], 0, 1), wind = cl(kv[1], 0.4, 4), patch = cl(kv[2], -1, 1), fold = cl(kv[3], 0, 1);
  return [h, wind, patch, fold];
}
const speedOf = (wind) => 2 + 3 * wind;          // LED a second

export function setup(params) {
  params.st = null;
}

function initState(params, kv) {
  const k = mapKnobs(kv);
  const st = {
    t: 0, k, ks: k.slice(), S: 0, D: 0, gap: 20,
    patches: [], beads: [],
    ph: [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU],
  };
  for (let i = 0; i < 2 * NLN; i++) {
    st.beads.push({ li: i % NLN, sb: -rnd(0, 260), v: rnd(1.6, 2.4), w: rnd(0.6, 1) });
  }
  params.st = st;
  // run the packets forward for a minute so the panel opens full of them
  st.ks = k.slice();
  for (let i = 0; i < 160; i++) stepPatches(st, 0.5);
  st.t = 0;
  return st;
}

// ---- the packets -------------------------------------------------------------------------
const SWING = 0.10 * PI;           // how far the polarization turns across a packet
const LRET = 20;                   // LED over which a pushed line comes back toward its foot
// the sideways part of a turn: sin(theta), kept from vanishing in a deep fold so the folded leg stays a diagonal
const lat = (th) => sin(th) + 0.3 * sstep(0.5 * PI, 0.9 * PI, th);
const LAG = 1 - exp(-DS / 1.4);    // how fast a line follows a packet's turn, per step
const sizeMult = (p, f3) => f3 * (1 + 0.35 * cl(p.sc / H, 0, 1.1));

function birth(st, f3) {
  const sxb = rnd(7, 22), szb = cl(sxb * rnd(0.4, 0.7), 5, 13);   // szb here is the shift a packet asks of its lines, in LED
  // of a few places to start, take the one farthest from the packets already alive
  let xc = 32, sc = 0, best = -1;
  for (let c = 0; c < 3; c++) {
    const x = rnd(-2, 66);
    const z = Math.random() < 0.55 ? -rnd(2, 24) : rnd(0, 0.7 * H);
    let m = 1e9;
    for (const q of st.patches) {
      const dx = (q.xc - x) / 1.0, dz = (q.sc - z) / 1.7;
      m = min(m, dx * dx + dz * dz);
    }
    if (m > best) { best = m; xc = x; sc = z; }
  }
  st.patches.push({
    sc, xc, vx: rnd(-0.7, 0.7), sxb, szb,
    a0: Math.random() < 0.28 ? rnd(0.42, 0.66) : rnd(0.92, 1.12),
    ph0: (Math.random() < 0.5 ? 0 : PI) + rnd(-0.2, 0.2),
    rot: Math.random() < 0.5 ? 1 : -1,
    tilt: rnd(-0.7, 0.7), bend: rnd(-1.4, 1.4),
    vf: rnd(0.85, 1.15), age: 0, wob: Math.random() * TAU,
  });
}

function stepPatches(st, d) {
  const k = st.ks;
  const sp = speedOf(k[1]);
  const f3 = exp(0.45 * k[2]);
  const delta = 15 * exp(0.4 * k[2]);
  st.S += sp * d;
  st.D += sp * d;
  while (st.D >= st.gap) {
    st.D -= st.gap;
    birth(st, f3);
    st.gap = delta * (0.2 + 0.8 * -Math.log(1 - Math.random()));
  }
  const keep = [];
  for (const p of st.patches) {
    p.sc += sp * p.vf * d;
    p.xc += p.vx * d;
    p.age += d;
    if (p.sc < H + 6) keep.push(p);
  }
  st.patches = keep;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = mapKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.t += d;
  stepPatches(st, d);
  const sp = speedOf(st.ks[1]);
  for (const b of st.beads) {
    const n = b.sb / DS;
    let j = 0;
    if (n >= 0 && n < LEN[b.li]) j = PJ[b.li * MAXS + (n | 0)];
    b.sb += sp * b.v * (1 + 1.6 * j) * d;
    if (b.sb > MAXS * DS || (n >= LEN[b.li] && LEN[b.li] > 0)) {
      b.sb = -rnd(2, 60);
      b.li = floor(Math.random() * NLN);
      b.v = rnd(1.6, 2.4);
    }
  }
}

// ---- drawing -------------------------------------------------------------------------------
const WX = new Float32Array(4), WY = new Float32Array(4);
function splat(target, x, y, inv2s2, r, g, b) {
  const x0 = floor(x) - 1, y0 = floor(y) - 1;
  if (x0 < -3 || x0 > W + 1 || y0 < -3 || y0 > H + 1) return;
  for (let i = 0; i < 4; i++) {
    const dx = x0 + i - x, dy = y0 + i - y;
    WX[i] = exp(-dx * dx * inv2s2);
    WY[i] = exp(-dy * dy * inv2s2);
  }
  for (let j = 0; j < 4; j++) {
    const yy = y0 + j;
    if (yy < 0 || yy >= H) continue;
    const wy = WY[j];
    for (let i = 0; i < 4; i++) {
      const xx = x0 + i;
      if (xx < 0 || xx >= W) continue;
      const w = WX[i] * wy, p = (yy * W + xx) * 3;
      target[p] += r * w;
      target[p + 1] += g * w;
      target[p + 2] += b * w;
    }
  }
}

const slowMod = (x, y, t, a, b, c, p, q) => sin(TAU * (x / a + y / b + t / c) + p) * q;

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  const t = st.t, S = st.S;
  const hue = st.ks[0];
  const f3 = exp(0.45 * st.ks[2]);
  const thMax = (0.55 + 0.4 * Math.pow(st.ks[3], 0.4)) * PI;
  const thCap = thMax * 1.04;

  // background indigo
  hsv(0.69 + hue, 0.8, 0.075);
  for (let p = 0; p < W * H; p++) {
    buf[p * 3] = cr; buf[p * 3 + 1] = cg; buf[p * 3 + 2] = cb;
  }
  buf2.fill(0);
  // knee colour, orange-white
  hsv(0.075 + hue, 0.55, 1.0);
  const kr = cr, kg = cg, kb = cb;
  // bead colour
  hsv(0.13 + hue, 0.22, 1.0);
  const br = cr, bgc = cg, bb = cb;

  // packets as the draw reads them
  const P = st.patches;
  const np = P.length;
  const psx = new Float64Array(np), psl = new Float64Array(np), pa = new Float64Array(np);
  const latTop = lat(thMax);
  for (let k = 0; k < np; k++) {
    const p = P[k], m = sizeMult(p, f3);
    psx[k] = p.sxb * m;
    // leg length: long enough that the shift of the leg is the packet's own, but never a thin sliver
    psl[k] = cl((p.szb * m) / max(0.25, latTop * abs(cos(p.ph0))), 8, 18);
    const ramp = sstep(0, 3.5, p.age);
    pa[k] = p.a0 * ramp * (1 - 0.22 * cl(p.sc / H, 0, 1.3)) * (1 + 0.1 * sin(p.wob + p.age * 0.21));
  }
  const act = new Int32Array(np);
  const actA = new Float64Array(np), actL = new Float64Array(np), actH = new Float64Array(np), trig = new Float64Array(np);

  for (let li = 0; li < NLN; li++) {
    const x0 = FOOT[li];
    // which packets reach this line: the angle it turns to, and the length of its reversed leg
    let na = 0;
    for (let k = 0; k < np; k++) {
      const u = (x0 - P[k].xc) / psx[k];
      const au = abs(u);
      const ex = exp(-0.5 * au * au * au);
      if (ex * pa[k] > 0.05) {
        act[na] = k;
        actH[na] = P[k].sc + P[k].tilt * (x0 - P[k].xc) + 0.012 * P[k].bend * (x0 - P[k].xc) * (x0 - P[k].xc);
        actA[na] = thMax * min(1, pa[k] * 1.15) * sstep(0.04, 0.3, ex);
        actL[na] = psl[k] * ex * min(1, pa[k] * 1.1);
        na++;
      }
    }
    // wiggle waves: phase at s = 0, step per sample
    let c0 = [], s0 = [], cd = [], sd = [], amp = [];
    for (let w = 0; w < 3; w++) {
      const ph = TAU * ((0 - S) / BGL[w] + x0 / BGM[w]) + st.ph[w] + 0.6 * sin(TAU * t / (97 + 23 * w) + w);
      c0.push(cos(ph)); s0.push(sin(ph));
      cd.push(cos(TAU * DS / BGL[w])); sd.push(sin(TAU * DS / BGL[w]));
      amp.push(BGA[w] * (0.75 + 0.5 * sin(TAU * (x0 / (60 + 17 * w) + t / (71 + 29 * w)) + 2 * w)));
    }
    // shimmer phases
    const sp1 = TAU * (-1.35 * S / 19 + x0 / 11 + li * 0.37);
    const sp2 = TAU * (-0.7 * S / 37 - x0 / 23 + li * 0.11);
    const sp3 = TAU * (-0.9 * S / 83 + t / 53) + li * 0.05;
    let sc1 = cos(sp1), ss1 = sin(sp1), sc2 = cos(sp2), ss2 = sin(sp2), sc3 = cos(sp3), ss3 = sin(sp3);
    const d1c = cos(TAU * DS / 19), d1s = sin(TAU * DS / 19);
    const d2c = cos(TAU * DS / 37), d2s = sin(TAU * DS / 37);
    const d3c = cos(TAU * DS / 83), d3s = sin(TAU * DS / 83);

    const sig = LSIG[li];
    const inv2s2 = 1 / (2 * sig * sig);
    const wn = DS / (sig * 2.5066);
    const base = 0.84 * LBRIGHT[li];

    let x = x0, y = H + 1.0, s = 0;
    let pdx = 0, pdy = -1, kn = 0, tsx = 0, tsy = 0;
    trig.fill(-1);
    let gr = 0, gg = 0, gb = 0, cyr = 0, cyg = 0, cyb = 0, mb = 1;
    let n = 0;
    for (; n < MAXS; n++) {
      // transverse vector at this point of the line
      let Tx = 0, Ty = 0;
      for (let w = 0; w < 3; w++) {
        Tx += amp[w] * c0[w];
        Ty += amp[w] * s0[w];
        const c = c0[w] * cd[w] - s0[w] * sd[w];
        s0[w] = s0[w] * cd[w] + c0[w] * sd[w];
        c0[w] = c;
      }
      // a packet catches a line when the line first climbs to the packet's height, and holds it
      // turned for the length of its leg; the turn itself eases in and out over a few LED
      let gx = 0, gy = 0;
      const hgt = H + 1 - y;
      for (let q = 0; q < na; q++) {
        const k = act[q];
        if (trig[q] < 0) {
          if (hgt >= actH[q]) trig[q] = s;
          else continue;
        }
        const ds = s - trig[q];
        if (ds >= actL[q]) continue;
        const phi = P[k].ph0 + P[k].rot * SWING * (2 * ds / actL[q] - 1);
        gx += actA[q] * cos(phi);
        gy += actA[q] * sin(phi);
      }
      tsx += (gx - tsx) * LAG;
      tsy += (gy - tsy) * LAG;
      Tx += tsx;
      Ty += tsy;
      const pj = sqrt(tsx * tsx + tsy * tsy);
      const mag = sqrt(Tx * Tx + Ty * Ty);
      let th = mag;
      const knee = 0.8 * thCap;
      if (mag > knee) th = knee + 0.2 * thCap * Math.tanh((mag - knee) / (0.2 * thCap));
      let dxu = 0, dyu = -cos(th);
      if (mag > 1e-6) dxu = (lat(th) * Tx) / mag; else dxu = 0;
      dxu += (x0 - x) / LRET;
      const nn = sqrt(dxu * dxu + dyu * dyu) || 1;
      const tx = dxu / nn, ty = dyu / nn;
      // curvature, smoothed
      const crs = abs(pdx * ty - pdy * tx);
      kn = kn * 0.55 + (crs / DS) * 0.45;
      pdx = tx; pdy = ty;
      PX[li * MAXS + n] = x;
      PY[li * MAXS + n] = y;
      PJ[li * MAXS + n] = cl(pj / thMax, 0, 1);

      // colour every sixth sample from the slow fields
      if (n % 6 === 0) {
        const gh = 0.125 + slowMod(x, y, t, 97, 151, 83, 1.1, 0.02) + slowMod(-x, y, t, 61, 113, 131, 2.4, 0.012) + slowMod(x, -y, t, 173, 83, 67, 4.0, 0.008);
        const ch = 0.53 + slowMod(x, -y, t, 131, 89, 109, 0.4, 0.09) + slowMod(x, y, t, 71, 197, 149, 3.3, 0.05);
        hsv(gh + hue, 0.8 + slowMod(x, y, t, 83, 99, 120, 0.7, 0.08), 1.0);
        gr = cr; gg = cg; gb = cb;
        hsv(ch + hue, 0.82, 1.0);
        cyr = cr; cyg = cg; cyb = cb;
        mb = 1 + slowMod(x, y, t, 147, 101, 89, 5.1, 0.12) + slowMod(-x, y, t, 69, 129, 57, 1.9, 0.08);
      }
      const wg = sstep(-0.35, 0.35, -ty);
      const sh = 1 + 0.1 * ss1 + 0.07 * ss2 + 0.11 * ss3;
      const bri = base * sh * mb;
      const kw = sstep(0.12, 0.6, kn) * 0.2;
      if (wg > 0.02) {
        const f = bri * wg * wn;
        splat(buf, x, y, inv2s2, gr * f + kr * kw * wn, gg * f + kg * kw * wn, gb * f + kb * kw * wn);
      }
      if (wg < 0.98) {
        const f = bri * (1 - wg) * wn * 1.12;
        splat(buf2, x, y, inv2s2, cyr * f, cyg * f, cyb * f);
      }

      // shimmer phases advance
      let tc = sc1 * d1c - ss1 * d1s; ss1 = ss1 * d1c + sc1 * d1s; sc1 = tc;
      tc = sc2 * d2c - ss2 * d2s; ss2 = ss2 * d2c + sc2 * d2s; sc2 = tc;
      tc = sc3 * d3c - ss3 * d3s; ss3 = ss3 * d3c + sc3 * d3s; sc3 = tc;

      x += tx * DS;
      y += ty * DS;
      s += DS;
      if (y < -3 || x < -40 || x > 104) { n++; break; }
    }
    LEN[li] = n;
  }

  // beads
  for (const b of st.beads) {
    const n = b.sb / DS;
    if (n < 0 || n >= LEN[b.li] - 1) continue;
    const idx = b.li * MAXS;
    for (let j = 0; j < 5; j++) {
      const m = (n - j * 2.5) | 0;
      if (m < 0) break;
      const w = 0.62 * b.w * exp(-0.55 * j);
      splat(buf, PX[idx + m], PY[idx + m], 1 / (2 * 0.8 * 0.8), br * w, bgc * w, bb * w);
    }
  }

  // the folded-back legs go over the rest: they take the colour of a pixel where they are strong
  for (let p = 0; p < W * H; p++) {
    const q = p * 3;
    const r = buf2[q], g = buf2[q + 1], b = buf2[q + 2];
    const m = max(r, g, b);
    if (m < 0.004) continue;
    const a = min(0.88, m * 1.7);
    buf[q] = buf[q] * (1 - a) + r;
    buf[q + 1] = buf[q + 1] * (1 - a) + g;
    buf[q + 2] = buf[q + 2] * (1 - a) + b;
  }
  // glow: a 5-tap blur of the buffer, added back at low weight
  const K5 = [1 / 13, 3 / 13, 5 / 13, 3 / 13, 1 / 13];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let a0 = 0, a1 = 0, a2 = 0;
      for (let k = -2; k <= 2; k++) {
        const xx = cl(x + k, 0, W - 1), q = (y * W + xx) * 3, w = K5[k + 2];
        a0 += (buf[q] + 0.9 * buf2[q]) * w; a1 += (buf[q + 1] + 0.9 * buf2[q + 1]) * w; a2 += (buf[q + 2] + 0.9 * buf2[q + 2]) * w;
      }
      tmp[p] = a0; tmp[p + 1] = a1; tmp[p + 2] = a2;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      let a0 = 0, a1 = 0, a2 = 0;
      for (let k = -2; k <= 2; k++) {
        const yy = cl(y + k, 0, H - 1), q = (yy * W + x) * 3, w = K5[k + 2];
        a0 += tmp[q] * w; a1 += tmp[q + 1] * w; a2 += tmp[q + 2] * w;
      }
      const R = buf[p] + 0.2 * a0, G = buf[p + 1] + 0.2 * a1, B = buf[p + 2] + 0.2 * a2;
      display.setPixel(x, y, TONE[min(1024, (R * 256) | 0)], TONE[min(1024, (G * 256) | 0)], TONE[min(1024, (B * 256) | 0)]);
    }
  }
}
