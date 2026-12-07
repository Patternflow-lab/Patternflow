// ===== Patternflow pattern =====
// Title:   Light Fountain
// Family:  lightguide
// Idea:    A glass-clear water jet leaps in arches from the edge of a dark pool with a lamp's light caught inside it, so each arch glows like a bent fibre, the swells brightening as the stream starts to bead, the light spilling out where the jet shatters into droplets and where it lands, and now and then a gulp of the pump sends a packet of bright, broken water running along the arches.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Colladon's light fountain, light carried round the bend of a water jet by total internal reflection (Daniel Colladon, Geneva, 1841, year from memory); a jet pinches into beads and then drops (Joseph Plateau, 1873, and Lord Rayleigh, 1878, years from memory); each parcel of water is drawn at its own age along a parabola, and the bead it carries was set by when it left the nozzle; the drawing original, pattern round 376
// Round:   378
// ===============================
// @matrix 64x128
// @knobs Pressure=-1..1, Ripple=0..4, Jets=-1..1, Tint=0..1
//
// Knob 1: Pressure. How hard the pump pushes. At -1 the arches are small and low and the stream never reaches the middle of the pool; at 0, the opening, the biggest arch stands about as high as the middle of the panel; at 1 it climbs nearly to the top and lands almost at the far wall.
// Knob 2: Ripple. How much the stream is disturbed where it leaves the nozzle. At 0 each jet is a glassy rod that carries its light to the pool, with no beads; at 2, the opening, beads swell on the stream and it breaks into droplets a little past the apex; at 4 it shatters close to the nozzle and throws a fan of lit droplets.
// Knob 3: Jets. How many arches there are. At -1 one; at 0, the opening, three nested arches; at 1 five, packed inside each other, and the ones in between fade in one at a time.
// Knob 4: Tint. The colour of the lamp. At 0 plain amber; at 0.06, the opening, still amber with a faint drift; turning it moves the lamp through green, blue and violet while a gel wheel in front of it paints bands of colour that run along the arches, a few long ones in the middle and a dozen short ones at 1.

const W = 64;
const H = 128;
const WL = 100;
const NJ = 5;
const NP = 48;
const STEP_US = 8000;
const DS = 20;
const MAXN = 330;
const PD = 104;
const SC = [256, 205, 158, 118, 82];
const NXO = [3, 7, 11, 15, 19];
const SCR = [256, 224, 192, 160, 128];
const Y0Q = WL * 16;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function hsh(k, id, seed) {
  let h = Math.imul(k ^ Math.imul(id + 1, 0x9e3779b1) ^ seed, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 13;
  return h & 255;
}

// a value 0..255 that wanders: a new target every seg milliseconds, eased between
function wander(tms, id, seg, seed) {
  const k = Math.floor(tms / seg);
  const f = Math.floor(((tms - k * seg) * 256) / seg);
  const a = hsh(k, id, seed), b = hsh(k + 1, id, seed);
  const sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

let CR = 0, CG = 0, CB = 0;
function hsvTo(h, s, v) {
  const sec = (h >> 8) % 6;
  const f = h & 255;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * f) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - f)) >> 8))) >> 8;
  if (sec === 0) { CR = v; CG = t; CB = p; }
  else if (sec === 1) { CR = q; CG = v; CB = p; }
  else if (sec === 2) { CR = p; CG = v; CB = t; }
  else if (sec === 3) { CR = p; CG = q; CB = v; }
  else if (sec === 4) { CR = t; CG = p; CB = v; }
  else { CR = v; CG = p; CB = q; }
}

// the colour of the light that left the nozzle at time tl: a gel wheel ping-pongs the hue
function hueAt(tl, gel, j) {
  const rate = 22 + ((gel * gel) >> 8);
  let ph = ((tl * rate) & 131071) - 65536;
  if (ph < 0) ph = -ph;
  const span = (gel * gel) >> 6;
  return (112 + ((gel * 1100) >> 8) + ((ph * span) >> 16) + ((j * gel) >> 1)) % 1536;
}

// ---- tables that never change ----
const KC = new Uint8Array(64); // the stream's core by squared distance in sixteenths of an LED
const KW = new Uint8Array(200); // the glow where light spills out
const EXPD = new Uint8Array(64); // a droplet's light by time since the break, 64 ms steps
const BETA = new Int32Array(17); // where the stream breaks, as a fraction of the flight in Q8, by Ripple
const REFL = new Uint8Array(40); // the reflection by depth
const DPT = new Uint8Array(40); // how much light is left in the water by depth
const PGX = new Int32Array(W); // the light that went into the water, by column

// ---- state ----
const FB = new Uint8Array(W * H * 3);
const RLO = new Int32Array(H);
const RHI = new Int32Array(H);
const LH = new Uint8Array(128); // the lamp, every 32 ms, so a parcel can ask how bright it was when it left
const SH = new Uint8Array(128); // the pump's gulp, the same way
const HW = new Int32Array(W); // the pool's surface, Q4 LEDs
const VW = new Int32Array(W);
const SLP = new Int32Array(W);
const JH4 = new Int32Array(NJ);
const JR = new Int32Array(NJ);
const JT = new Int32Array(NJ);
const JX0 = new Int32Array(NJ);
const JW = new Int32Array(NJ);
const LIN = new Int32Array(NJ); // how bright each stream is where it lands
const LHUE = new Int32Array(NJ);
const PX = new Int32Array(NP);
const PY = new Int32Array(NP);
const PVX = new Int32Array(NP);
const PVY = new Int32Array(NP);
const PL = new Int32Array(NP);
const PK = new Int32Array(NP);
const PR = new Int32Array(NP);
const PG = new Int32Array(NP);
const PB = new Int32Array(NP);

function build(seed) {
  rs = (seed | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < 64; i++) {
    const v = Math.floor((255 * 8) / (8 + i));
    KC[i] = Math.floor((v * (64 - i)) / 64);
  }
  for (let i = 0; i < 200; i++) {
    const v = Math.floor((255 * 40) / (40 + i));
    KW[i] = Math.floor((v * (200 - i)) / 200);
  }
  EXPD[0] = 255;
  for (let i = 1; i < 64; i++) EXPD[i] = (EXPD[i - 1] * 244) >> 8;
  BETA[0] = 819;
  for (let i = 1; i < 17; i++) BETA[i] = (BETA[i - 1] * 53381) >> 16;
  for (let d = 0; d < 40; d++) REFL[d] = d < 30 ? 120 - d * 4 : 0;
  for (let d = 0; d < 40; d++) DPT[d] = Math.floor((255 * 10) / (10 + d));
}

function newState() {
  return {
    built: false,
    tus: 0, tms: 0, tr: 0, acc: 0, hs: 0, lastHi: 0, pi: 0,
    pr: 128, rp: 128, jn: 128, gel: 15,
    evc: 20000, evt: -1, sg: 0, dip: 0,
  };
}

function lampNow(st) {
  let l = 176 + (wander(st.tms, 3, 1700, st.hs) >> 2) + (hsh(st.tms >>> 5, 4, st.hs) >> 4);
  l += (st.sg * 60) >> 8;
  return l > 255 ? 255 : l;
}

function histNow(st) {
  const hi = (st.tms >>> 5) & 127;
  while (st.lastHi !== hi) {
    st.lastHi = (st.lastHi + 1) & 127;
    LH[st.lastHi] = lampNow(st);
    SH[st.lastHi] = st.sg;
  }
}

// where each arch is: its height and reach, its flight time and how much of it shows, Q4 LEDs
function geom(st) {
  const t = st.tms, hs = st.hs;
  const dipS = 256 - ((st.dip * 72) >> 8);
  const pe = st.pr + ((st.pr * (256 - st.pr)) >> 8);
  const h0 = 32 + ((64 * pe) >> 8);
  const r0 = 28 + ((30 * pe) >> 8);
  const kk = 256 + (((wander(t, 11, 13000, hs) - 128) * 12) >> 7);
  const tjq = st.jn * 4;
  for (let j = 0; j < NJ; j++) {
    let hq = (((h0 * 16 * SC[j]) >> 8) * kk) >> 8;
    hq = (hq * dipS) >> 8;
    hq += ((wander(t, 20 + j, 9000 + 2300 * j, hs) - 128) * hq) >> 11;
    let rq = (((r0 * 16 * SCR[j]) >> 8) * kk) >> 8;
    rq = (rq * dipS) >> 8;
    rq += ((wander(t, 30 + j, 11000 + 1900 * j, hs) - 128) * rq) >> 12;
    JH4[j] = hq * 4;
    JR[j] = rq;
    JT[j] = isqrt(hq) * 105;
    JX0[j] = NXO[j] * 16 + 8;
    let w = tjq - (j - 1) * 256;
    if (j === 0 || w > 256) w = 256;
    JW[j] = w < 0 ? 0 : w;
  }
}

// one 8 ms step: the pool's surface, the spray and the bubbles, and the pump's gulp now and then
function step(st) {
  st.evc -= 8;
  if (st.evt < 0) {
    st.sg = 0;
    st.dip = 0;
    if (st.evc <= 0) {
      st.evt = 0;
      st.evc = 14000 + (rnd() % 26000);
    }
  } else {
    st.evt += 8;
    const f = (st.evt * 256) / 3600 | 0;
    if (f >= 256) {
      st.evt = -1;
      st.sg = 0;
      st.dip = 0;
    } else {
      const e = (f * (256 - f)) >> 6;
      st.sg = e > 255 ? 255 : e;
      st.dip = st.sg;
    }
  }
  // the pool: a wave on a line, reflecting at both walls, driven where the jets land at the beads' pace
  for (let j = 0; j < NJ; j++) {
    if (JW[j] === 0) continue;
    const lx = (JX0[j] + JR[j]) >> 4;
    if (lx < 1 || lx > W - 2) continue;
    const ph = ((((st.tms >>> 0) + j * 37) % 240) * 1092) >> 8;
    VW[lx] += (SIN[ph & 1023] * ((LIN[j] * JW[j]) >> 12)) >> 14;
  }
  for (let x = 0; x < W; x++) {
    const l = x === 0 ? HW[1] : HW[x - 1];
    const r = x === W - 1 ? HW[W - 2] : HW[x + 1];
    VW[x] += ((l + r - 2 * HW[x]) * 10) >> 8;
    VW[x] -= VW[x] >> 7;
  }
  for (let x = 0; x < W; x++) {
    HW[x] += VW[x] >> 2;
    HW[x] = HW[x] < -48 ? -48 : HW[x] > 48 ? 48 : HW[x];
  }
  // spray off the landing, bubbles under it
  for (let j = 0; j < NJ; j++) {
    if (JW[j] === 0 || LIN[j] < 12) continue;
    const lq = JX0[j] + JR[j];
    const rate = (LIN[j] * JW[j]) >> 11;
    if ((rnd() & 63) < rate) {
      const p = st.pi;
      st.pi = (st.pi + 1) % NP;
      PK[p] = 0;
      PX[p] = lq * 16 + (((rnd() & 255) - 128) * 3);
      PY[p] = WL * 256 - 256;
      PVX[p] = (rnd() % 81) - 40 + 6;
      PVY[p] = -(30 + (rnd() % 40));
      PL[p] = 200;
      hsvTo(LHUE[j], 120, 255);
      PR[p] = CR; PG[p] = CG; PB[p] = CB;
    }
    if ((rnd() & 127) < rate) {
      const p = st.pi;
      st.pi = (st.pi + 1) % NP;
      PK[p] = 1;
      PX[p] = lq * 16 + (((rnd() & 255) - 128) * 4);
      PY[p] = (WL + 2) * 256;
      PVX[p] = (rnd() % 31) - 15;
      PVY[p] = 20 + (rnd() % 30);
      PL[p] = 160 + (rnd() % 200);
      hsvTo(LHUE[j], 90, 255);
      PR[p] = CR; PG[p] = CG; PB[p] = CB;
    }
  }
  for (let p = 0; p < NP; p++) {
    if (PL[p] <= 0) continue;
    PL[p]--;
    PX[p] += PVX[p];
    PY[p] += PVY[p];
    if (PK[p] === 0) {
      PVY[p] += 1;
      if (PY[p] > WL * 256 + 128) PL[p] = 0;
    } else {
      PVY[p] -= 1;
      PVX[p] += (rnd() & 3) - 1;
      if (PY[p] < (WL + 1) * 256) PL[p] = 0;
    }
  }
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  const st = params.st;
  st.hs = rnd() & 0xffff;
  HW.fill(0);
  VW.fill(0);
  LIN.fill(0);
  LHUE.fill(0);
  PL.fill(0);
  st.tms = 20000 + (rnd() % 20000);
  st.lastHi = ((st.tms >>> 5) - 1) & 127;
  st.evc = 12000 + (rnd() % 14000);
  st.built = true;
  for (let i = 0; i < 128; i++) {
    LH[i] = 200;
    SH[i] = 0;
  }
  for (let i = 0; i < 600; i++) {
    st.tms += 8;
    histNow(st);
    geom(st);
    step(st);
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.pr = Math.floor((k1 + 1) * 128);
  st.rp = Math.floor(k2 * 64);
  st.jn = Math.floor((k3 + 1) * 128);
  st.gel = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tus = (st.tus + us) >>> 0;
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  histNow(st);
  geom(st);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

function splat(cx, cy, w, cr, cg, cb, kt, nk, rad) {
  if (w <= 0) return;
  let x0 = (cx - rad) >> 4, x1 = (cx + rad) >> 4, y0 = (cy - rad) >> 4, y1 = (cy + rad) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy;
    const dy2 = dy * dy;
    if (x0 < RLO[y]) RLO[y] = x0;
    if (x1 > RHI[y]) RHI[y] = x1;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - cx;
      const i = (dx * dx + dy2) >> 4;
      if (i >= nk) continue;
      const v = (kt[i] * w) >> 8;
      if (v === 0) continue;
      const o = (y * W + x) * 3;
      const r = FB[o] + ((cr * v) >> 8), g = FB[o + 1] + ((cg * v) >> 8), b = FB[o + 2] + ((cb * v) >> 8);
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }
}

// a small bright dot spread over the four LEDs round it
function dot4(cx, cy, v, cr, cg, cb) {
  if (v <= 0) return;
  const px = cx - 8, py = cy - 8;
  const x0 = px >> 4, y0 = py >> 4, fx = px & 15, fy = py & 15;
  for (let k = 0; k < 4; k++) {
    const qx = x0 + (k & 1), qy = y0 + (k >> 1);
    if (qx < 0 || qx >= W || qy < 0 || qy >= H) continue;
    const wgt = (k & 1 ? fx : 16 - fx) * (k >> 1 ? fy : 16 - fy);
    const o = (qy * W + qx) * 3;
    if (qx < RLO[qy]) RLO[qy] = qx;
    if (qx > RHI[qy]) RHI[qy] = qx;
    const r = FB[o] + ((cr * v * wgt) >> 16), g = FB[o + 1] + ((cg * v * wgt) >> 16), b = FB[o + 2] + ((cb * v * wgt) >> 16);
    FB[o] = r > 255 ? 255 : r;
    FB[o + 1] = g > 255 ? 255 : g;
    FB[o + 2] = b > 255 ? 255 : b;
  }
}

function drawJet(st, j) {
  const wj = JW[j];
  if (wj <= 0) return;
  const t = st.tms, gel = st.gel;
  const T = JT[j], Rq = JR[j], H4 = JH4[j], x0q = JX0[j];
  const tb0 = (BETA[st.rp >> 4] * T) >> 8;
  let uq = 0, cum = 65536, n = 0, In = 0, broke = false;
  let bx = 0, by = 0;
  while (uq < 65536 && n < MAXN) {
    const xq = x0q + ((Rq * uq) >> 16);
    const yq = Y0Q - ((H4 * ((uq * (65536 - uq)) >> 16)) >> 16);
    const tau = (uq * T) >> 16;
    const tl = (t - tau) >>> 0;
    const hi = (tl >>> 5) & 127;
    const tb = (tb0 * (256 - ((SH[hi] * 166) >> 8))) >> 8;
    const r = Math.floor((tau * 256) / tb);
    hsvTo(hueAt(tl, gel, j), 150 + (gel >> 3), 255);
    if (r >= 256) {
      broke = true;
      bx = xq;
      by = yq;
      break;
    }
    const A = (r * (r + 256)) >> 9;
    const idx = (((tl % 240) * 1092) >> 8) & 1023;
    const bf = 256 + ((SIN[(idx + 256) & 1023] * A) >> 14);
    cum = ((cum >> 4) * (65536 - (64 + ((A * A) >> 7)))) >> 12;
    In = (LH[hi] * (cum >> 8)) >> 8;
    const w = ((((In * bf) >> 8) * 170 >> 8) * wj) >> 8;
    splat(xq, yq, w, CR, CG, CB, KC, 64, 32);
    if (n % 3 === 0) {
      const wf = (((((A * In) >> 8) * bf) >> 9) * wj) >> 8;
      splat(xq, yq, wf, CR, CG, CB, KW, 200, 56);
    }
    const dy = (H4 * (65536 - 2 * uq)) >> 16;
    uq += Math.floor(DS * 65536 / isqrt(Rq * Rq + dy * dy));
    n++;
  }
  // where the stream ends: a flash where it breaks, or the splash where it lands
  hsvTo(hueAt((t - (broke ? ((uq * T) >> 16) : T)) >>> 0, gel, j), 110, 255);
  LHUE[j] = hueAt((t - T) >>> 0, gel, j);
  if (broke) {
    splat(bx, by, ((In * 200 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
    LIN[j] = (In * 150) >> 8;
  } else {
    splat(x0q + Rq, Y0Q, ((In * 230 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
    LIN[j] = In;
  }
  // droplets: a parcel launched at tk is a droplet once its age passes where it breaks
  const cumB = cum;
  const kmax = Math.floor(t / PD);
  let kmin = Math.floor((t - T) / PD);
  if (t < T) kmin = 0;
  for (let k = kmin; k <= kmax; k++) {
    const tk = k * PD + (hsh(k, j, st.hs) % 40);
    if (tk > t) continue;
    const age = t - tk;
    if (age >= T) continue;
    const hi = (tk >>> 5) & 127;
    const tb = (tb0 * (256 - ((SH[hi] * 166) >> 8))) >> 8;
    if (age < tb) continue;
    const u16 = Math.floor((age * 65536) / T);
    const ex = ((hsh(k, j + 10, st.hs) - 128) * (age - tb)) >> 13;
    const ey = ((hsh(k, j + 20, st.hs) - 128) * (age - tb)) >> 13;
    const xq = x0q + ((Rq * u16) >> 16) + ex;
    const yq = Y0Q - ((H4 * ((u16 * (65536 - u16)) >> 16)) >> 16) + ey;
    const ib = ((LH[hi] * (cumB >> 8)) >> 8);
    const v = (((ib * 3 * EXPD[(age - tb) >> 6 > 63 ? 63 : (age - tb) >> 6]) >> 9) * wj) >> 8;
    hsvTo(hueAt(tk, gel, j), 120, 255);
    dot4(xq, yq, v, CR, CG, CB);
    // a short tail, so a fast droplet is a streak
    const u2 = Math.floor(((age > 40 ? age - 40 : 0) * 65536) / T);
    dot4(x0q + ((Rq * u2) >> 16) + ex, Y0Q - ((H4 * ((u2 * (65536 - u2)) >> 16)) >> 16) + ey, v >> 1, CR, CG, CB);
  }
  // the nozzle
  hsvTo(hueAt(t, gel, j), 110, 255);
  splat(x0q, Y0Q, ((LH[(t >>> 5) & 127] * 180 >> 8) * wj) >> 8, CR, CG, CB, KW, 200, 56);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  FB.fill(0);
  RLO.fill(W);
  RHI.fill(-1);
  const t = st.tms;
  for (let j = 0; j < NJ; j++) drawJet(st, j);
  // spray and bubbles
  for (let p = 0; p < NP; p++) {
    if (PL[p] <= 0) continue;
    let v;
    if (PK[p] === 0) v = PL[p] > 30 ? 150 : PL[p] * 5;
    else v = PL[p] > 40 ? 70 : PL[p] + 30;
    dot4(PX[p] >> 4, PY[p] >> 4, v, PR[p], PG[p], PB[p]);
  }
  // the pool's surface: a thin line that glints where it tilts and glows where the jets land
  for (let x = 0; x < W; x++) {
    const l = x === 0 ? HW[0] : HW[x - 1];
    const r = x === W - 1 ? HW[x] : HW[x + 1];
    SLP[x] = r - l;
  }
  hsvTo(LHUE[0], 110, 255);
  const sr = CR, sg = CG, sb = CB;
  for (let x = 0; x < W; x++) {
    let g = 36;
    for (let j = 0; j < NJ; j++) {
      if (JW[j] === 0) continue;
      const dx = x * 16 + 8 - (JX0[j] + JR[j]);
      g += (((LIN[j] * JW[j]) >> 8) * 24) / (24 + ((dx * dx) >> 7)) | 0;
    }
    const sl = SLP[x] < 0 ? -SLP[x] : SLP[x];
    g += sl * 5;
    if (g > 255) g = 255;
    const yq = WL * 16 + 8 + HW[x];
    const py = yq - 8;
    const y0 = py >> 4, fy = py & 15;
    for (let k = 0; k < 2; k++) {
      const qy = y0 + k;
      if (qy < 0 || qy >= H) continue;
      const wgt = k ? fy : 16 - fy;
      const o = (qy * W + x) * 3;
      if (x < RLO[qy]) RLO[qy] = x;
      if (x > RHI[qy]) RHI[qy] = x;
      const rr = FB[o] + ((sr * g * wgt) >> 12), gg = FB[o + 1] + ((sg * g * wgt) >> 12), bb = FB[o + 2] + ((sb * g * wgt) >> 12);
      FB[o] = rr > 255 ? 255 : rr;
      FB[o + 1] = gg > 255 ? 255 : gg;
      FB[o + 2] = bb > 255 ? 255 : bb;
    }
  }
  // the pool lit from within by the light that went in with the jets, brightest under where they land
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let j = 0; j < NJ; j++) {
      if (JW[j] === 0) continue;
      const dx = x * 16 + 8 - (JX0[j] + JR[j]);
      s += Math.floor((((LIN[j] * JW[j]) >> 8) * 1024) / (1024 + ((dx * dx) >> 4)));
    }
    PGX[x] = s > 255 ? 255 : s;
  }
  const tq = t >>> 2;
  // the teal of the water gives way to the lamp's own colour as Tint rises
  const gq = Math.min(256, (st.gel * st.gel) >> 8);
  const wr = ((((sr * 64) >> 8) + 20) * (256 - gq) + ((sr * 230) >> 8) * gq) >> 8;
  const wg = ((((sg * 102) >> 8) + 80) * (256 - gq) + ((sg * 230) >> 8) * gq) >> 8;
  const wb = ((((sb * 77) >> 8) + 160) * (256 - gq) + ((sb * 230) >> 8) * gq) >> 8;
  for (let y = WL + 1; y < H; y++) {
    const d = y - WL;
    RLO[y] = 0;
    RHI[y] = W - 1;
    for (let x = 0; x < W; x++) {
      const m = 192 + (SIN[(x * 37 + y * 91 + tq) & 1023] >> 8);
      const v = (((PGX[x] * DPT[d]) >> 8) * 230 >> 8) * m >> 8;
      if (v === 0) continue;
      const o = (y * W + x) * 3;
      const rr = FB[o] + ((wr * v) >> 8), gg = FB[o + 1] + ((wg * v) >> 8), bb = FB[o + 2] + ((wb * v) >> 8);
      FB[o] = rr > 255 ? 255 : rr;
      FB[o + 1] = gg > 255 ? 255 : gg;
      FB[o + 2] = bb > 255 ? 255 : bb;
    }
  }
  // the arches seen again in the water, tilted and dimmed by the ripples
  for (let y = WL + 1; y < H; y++) {
    const d = y - WL;
    const m = REFL[d];
    if (m === 0) continue;
    const sy = 2 * WL - 1 - y;
    if (sy < 0) break;
    RLO[y] = 0;
    RHI[y] = W - 1;
    for (let x = 0; x < W; x++) {
      const sx = x + ((SLP[x] * d) >> 7);
      if (sx < 0 || sx >= W) continue;
      const so = (sy * W + sx) * 3;
      const sr2 = FB[so], sg2 = FB[so + 1], sb2 = FB[so + 2];
      if ((sr2 | sg2 | sb2) === 0) continue;
      const o = (y * W + x) * 3;
      const rr = FB[o] + ((sr2 * m * 140) >> 16), gg = FB[o + 1] + ((sg2 * m * 220) >> 16), bb = FB[o + 2] + ((sb2 * m * 255) >> 16);
      FB[o] = rr > 255 ? 255 : rr;
      FB[o + 1] = gg > 255 ? 255 : gg;
      FB[o + 2] = bb > 255 ? 255 : bb;
    }
  }
  for (let y = 0; y < H; y++) {
    let f = (y * W + (RLO[y] < 0 ? 0 : RLO[y])) * 3;
    for (let x = RLO[y]; x <= RHI[y]; x++, f += 3) {
      let r = FB[f], g = FB[f + 1], b = FB[f + 2];
      const m = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (m === 0) continue;
      if (m > 150) {
        let bl = (m - 150) * 3;
        bl = bl > 200 ? 200 : bl;
        r += ((255 - r) * bl) >> 9;
        g += ((255 - g) * bl) >> 9;
        b += ((255 - b) * bl) >> 9;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
