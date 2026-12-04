// ===== Patternflow pattern =====
// Title:   Braid Plain
// Family:  braided
// Idea:    A braided gravel-bed river seen from straight above runs down the panel, many shallow threads splitting round pale gravel bars and rejoining while flood pulses block old channels and send the water into new routes.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the cellular braided-river model, discharge shared among the three downstream cells by the slope to a power, sediment moved by stream power, bed raised and lowered where it is not carried on (Brad Murray and Chris Paola, Nature, 1994; the details from memory), the vegetation and flood pulses and the drawing original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Bedload=-1..1, Anchor=0..4, Floods=-1..1, Valley=-1..1
//
// Knob 1: Bedload. What the water does to the bed it runs over. At -1 every wet cell is cut down by one unit a step (a bank stands at 1400 against its neighbour), so the water digs in: a few deep threads with broad bars that stay put between them. At 0 the bed changes only by what the stream power carries off and drops. At +1 every wet cell is raised by 1.5 units a step, channels fill as fast as they cut, the water spills sideways onto a new route and the bars split again and again: many shallow threads that never settle. The opening is 0.
// Knob 2: Anchor. How hard roots hold the ground. At 0 nothing grows, the bars stay bare pale gravel and a bank gives way at the plain angle of repose. At the opening 2 a cell that stays dry grows roots for about 33 s, turns olive, wears at about half the rate and lets its bank stand 1.7 times as steep. At 4 the roots take about 51 s, cut the wear by 95 percent and let a bank stand 2.4 times as steep, so old bars harden into olive islands that the water goes round for good. Water over a cell tears its roots out in 1.4 to 2.1 s at any setting.
// Knob 3: Floods. The stage and the pulses on it. At -1 the river runs at 0.59 of the opening inflow scale (480 units a column is 1), a pulse comes every 20 to 60 s and lifts the stage 1.4 to 1.7 times at its peak. At 0 it runs at 0.94, a pulse comes every 12 to 37 s and lifts it 2.1 to 2.9 times. At +1 it runs at 1.29, a pulse comes every 5 to 15 s and lifts it 2.8 to 4 times, and the next one often starts before the last has fallen, so the water stays wide and keeps cutting new routes. A pulse takes 12.8 s to rise and fall. The opening is 0.
// Knob 4: Valley. The slope of the valley floor sideways. At 0 the reach runs straight down. At -1 the water is pulled to the right and at +1 to the left, by 200 against 512 for the slope downhill, enough that every thread slants across the panel and goes out at one side to come in at the other. The opening is 0.06, a lean of 12.
//
// The picture. A braided gravel-bed river seen from straight above, flowing down the panel. Water is turquoise where it is shallow and deep teal where it is deep. Bars are pale tan gravel. The edge a bar keeps for a few seconds after the water leaves is darker wet sand, and a bar left dry long enough turns muted olive as roots take hold. Light comes from the top edge: a cell is lit by whether the bed beside it faces up the panel or down, so a bar has a bright upstream face and a dark lee.
//
// The model. A cell grid of 32 by 64 cells, 2 LED a cell, wrapped at the sides and at top and bottom, so the water and the gravel that leave the last row come in again at the first, in the amounts that left. Each step the water in a cell is shared among the three cells below it by the slope to the power 2.5, gravel moves with it by stream power (discharge to the power 2.5 times slope, above a threshold), and the bed goes up where less gravel leaves than arrives and down where more does. Banks steeper than the repose slump toward it. Eight bumps a step are dropped in the bed, and where there is water a bump is a block of gravel up to 1000 units, which is how a new bar starts. The mean bed is shifted back each step so it does not run away. This follows Murray and Paola in outline, from memory, and the constants are tuned by eye, not theirs. The drawing blends the cells 3 to 1 toward their neighbours for soft edges.
//
// The clocks. The model runs 20 steps a second from a microsecond accumulator, at most 4 steps a frame, whatever the frame rate. The first update runs 400 steps at once (20 s of river) from a random bed so the panel opens on a developed river, and the first flood is due 10.5 s in. The stage sways on two slow phases (23.7 and 39.4 s) and the floods come at random gaps, so no period divides another. Nothing returns: the bed is a state that keeps being rebuilt, and the model is chaotic.
//
// The device twin, braid-plain.h, runs the same integer arithmetic. Every table (the slope powers, the discharge power, the flood pulse, the 12 KB colour table) is built from integers in setup(), nothing after it calls libm or allocates, and the random draws are taken in the same order: one per cell at the start, one per flood, eight per step.

const W = 64;
const H = 128;
const NX = 32;
const NY = 64;
const N = NX * NY;

const STEP_US = 50000;
const S0 = 512;
const DIAG = 181;
const ZREP = 1400;
const LAM = 48;
const M256 = 384;
const KT = 20;
const QN = 480;
const QWET = 9;
const DMAX = 160;
const NOISE = 8;
const NOISE_AMP = 48;
const BLOCK_AMP = 1000;
const MIX_U = 96;
const INIT_AMP = 1024;
const WARM = 400;
const VMASK = 3;
const VKILL = 6;
const HOLD = 245;
const VZ = 8;
const AGG_NEG = 16;
const AGG_POS = 24;
const SKEW_MAX = 200;
const FLOOD_BASE = 40;
const FLOOD_MIN = 10;
const AMP_MIN = 150;
const AMP_MAX = 650;
const CF = 300;
const MODEC = 24;
const DMK = 14;
const SHK = 16;
const DEAD = 4;
const FCAP = 40;
const E256 = 384;
// K1 does not move the routing exponent; a span here lowered the recurrence without raising the knob's shape
const E_SPAN = 0;
const BASE_LO = 150;
const BASE_HI = 330;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0, b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// weight of a slope: idx^a scaled to 65535 at 255, blended between the integer powers 1, 2, 3
const PA = [new Uint16Array(256), new Uint16Array(256), new Uint16Array(256)];
for (let i = 0; i < 256; i++) {
  const s = i > 0 ? 1 : 0;
  PA[0][i] = Math.max(s, ((i * 65535) / 255) | 0);
  PA[1][i] = Math.max(s, ((i * i * 65535) / 65025) | 0);
  PA[2][i] = Math.max(s, ((i * i * i * 65535) / 16581375) | 0);
}
const PW = new Uint16Array(256);
const FQ = new Int8Array(256);
const QM = new Uint16Array(256);
// a flood pulse over its 256 steps: quick rise, slow fall, tapering to nothing
const PULSE = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let v;
  if (i < 30) { const u = ((i * 255) / 30) | 0; v = ((u * u * (765 - 2 * u)) / 65025) | 0; }
  else { const u = i - 30; v = ((255 * 225 * 225) / ((225 + u * 2) * (225 + u * 2))) | 0; }
  PULSE[i] = i > 215 ? (v * (255 - i)) / 40 | 0 : v;
}

function setQM(m256) {
  // discharge to the power 1 + m256/256 (m256 0..512), scaled so idx 255 gives 65025
  const a = m256 >> 8, f = m256 & 255;
  for (let i = 0; i < 256; i++) {
    const p1 = i * 255, p2 = i * i, p3 = ((i * i * i) / 255) | 0;
    const A = a === 0 ? p1 : p2, B = a === 0 ? p2 : p3;
    QM[i] = (A * (256 - f) + B * f) >> 8;
  }
}

function setPower(e256) {
  // e256: exponent times 256 minus 256, 0..512
  const a = e256 >> 8, f = e256 & 255;
  const A = PA[a], B = PA[a < 2 ? a + 1 : 2];
  for (let i = 0; i < 256; i++) PW[i] = (A[i] * (256 - f) + B[i] * f) >> 8;
}

function buildFQ(qwet, cf) {
  for (let i = 0; i < 256; i++) {
    FQ[i] = i < qwet ? 0 : Math.min(127, 1 + isqrt((i - qwet) * cf));
  }
}

// colours: damp or dry ground by moisture and roots and light, water by depth and light
const TAB = new Uint8Array(32 * 8 * 16 * 3);
{
  const GRAVEL = [234, 224, 196], SANDW = [172, 154, 124], OLIVE = [98, 110, 58], SHALLOW = [40, 156, 166], DEEP = [3, 60, 86];
  const lerp = (a, b, t) => a + (((b - a) * t) >> 8);
  for (let f = 0; f < 32; f++)
    for (let v = 0; v < 8; v++)
      for (let s = 0; s < 16; s++) {
        const col = [0, 0, 0];
        if (f < 16) {
          const moist = f >= 8 ? (((15 - f) * 255) / 7) | 0 : 255;
          const vw = v < 3 ? 0 : (((v - 2) * 255) / 5 * 200 / 255) | 0;
          const mult = 150 + s * 14;
          for (let c = 0; c < 3; c++) {
            let x = lerp(GRAVEL[c], SANDW[c], moist);
            x = lerp(x, OLIVE[c], vw);
            col[c] = Math.min(255, (x * mult) >> 8);
          }
        } else {
          const d = f - 16;
          const t = ((d * 255) / 15) | 0;
          const mult = 205 + s * 7;
          for (let c = 0; c < 3; c++) {
            let x = lerp(SHALLOW[c], DEEP[c], t);
            if (d < 3) x = lerp(SANDW[c], x, 100 + d * 52);
            col[c] = Math.min(255, (x * mult) >> 8);
          }
        }
        const k = ((f << 7) | (v << 4) | s) * 3;
        TAB[k] = col[0]; TAB[k + 1] = col[1]; TAB[k + 2] = col[2];
      }
}

function newState() {
  return {
    z: new Int16Array(N), q: new Uint16Array(N), veg: new Uint8Array(N), mo: new Uint8Array(N),
    fq: new Int8Array(N), sh: new Uint8Array(N),
    qa: new Int32Array(NX), qb: new Int32Array(NX), sa: new Int32Array(NX), sb: new Int32Array(NX),
    qw: new Int32Array(NX), sw: new Int32Array(NX),
    vF: new Int32Array(NX), vV: new Int32Array(NX), vS: new Int32Array(NX),
    vcap: 0, acc: 0, rem: 0, aggAcc: 0, warm: false, stepNo: 0,
    p1: 0x2545f491, p2: 0x9e3779b9,
    fcd: 210, fage: 255, famp: 0,
    e: -1, m: -1, agg16: 0, hold: 0, flood: 0, skew: 0,
  };
}

// smooth wave, 0..255, from a 32-bit phase
function wave(p) {
  let u = p >>> 23;
  u = u < 256 ? u : 511 - u;
  return (u * u * (765 - 2 * u)) >> 16;
}

function step(st) {
  const z = st.z, q = st.q, veg = st.veg, mo = st.mo;
  st.stepNo++;
  st.p1 = (st.p1 + Math.imul(STEP_US, 181)) >>> 0;
  st.p2 = (st.p2 + Math.imul(STEP_US, 109)) >>> 0;

  // flood pulses: a rise and a long fall, at random gaps; the stage also sways on two slow clocks
  if (st.fcd > 0) st.fcd--;
  else {
    const r = rnd32();
    st.fage = 0;
    st.famp = AMP_MIN + (((AMP_MAX - AMP_MIN) * st.flood) >> 8);
    st.famp = (st.famp * (180 + ((r >>> 24) >> 1))) >> 8;
    const gap = FLOOD_BASE - (((FLOOD_BASE - FLOOD_MIN) * st.flood) >> 8);
    st.fcd = (gap * 20 * (128 + ((r >>> 8) & 255))) >> 8;
  }
  const fshape = st.fage < 255 ? PULSE[st.fage] : 0;
  if (st.fage < 255) st.fage++;
  const slow = 256 + (((wave(st.p1) - 128) * 40) >> 8) + (((wave(st.p2) - 128) * 30) >> 8);
  const fl = (slow * (256 + ((st.famp * fshape) >> 8))) >> 8;
  const qtot = (((NX * QN * fl) >> 8) * (BASE_LO + ((st.flood * (BASE_HI - BASE_LO)) >> 8))) >> 8;

  // the inflow row: where the last row's water left, rescaled to the stage, mixed with an even share
  const qa = st.qa, qb = st.qb, sa = st.sa, sb = st.sb;
  let tw = 0;
  for (let x = 0; x < NX; x++) tw += st.qw[x];
  const share = qtot >> 5;
  for (let x = 0; x < NX; x++) {
    const wq = tw > 0 ? (qtot * (((st.qw[x] * 4096) / tw) | 0)) >> 12 : share;
    qa[x] = (wq * (256 - MIX_U) + share * MIX_U) >> 8;
    sa[x] = st.sw[x];
  }
  for (let x = 0; x < NX; x++) { st.qw[x] = 0; st.sw[x] = 0; }

  st.aggAcc += st.agg16;
  const agg = st.aggAcc >> 4;
  st.aggAcc -= agg << 4;

  let sumd = 0;
  const skew = st.skew;
  for (let y = 0; y < NY; y++) {
    const bn = (y + 1 === NY ? 0 : y + 1) * NX;
    const base = y * NX;
    for (let x = 0; x < NX; x++) { qb[x] = 0; sb[x] = 0; }
    for (let x = 0; x < NX; x++) {
      const i = base + x;
      const Q = qa[x];
      const qi = Q >> 6;
      q[i] = Q > 65535 ? 65535 : Q;
      const surf = z[i];
      const xl = (x + NX - 1) & (NX - 1), xr = (x + 1) & (NX - 1);
      let sL = surf - z[bn + xl] + S0;
      let sC = surf - z[bn + x] + S0;
      let sR = surf - z[bn + xr] + S0;
      sL = ((sL * DIAG) >> 8) + skew;
      sR = ((sR * DIAG) >> 8) - skew;
      sL = sL > 0 ? (sL > 8191 ? 8191 : sL) : 0;
      sC = sC > 0 ? (sC > 8191 ? 8191 : sC) : 0;
      sR = sR > 0 ? (sR > 8191 ? 8191 : sR) : 0;
      const wL = PW[sL > 4095 ? 255 : sL >> 4], wC = PW[sC > 4095 ? 255 : sC >> 4], wR = PW[sR > 4095 ? 255 : sR >> 4];
      const tot = wL + wC + wR;
      let qL, qC, qR;
      if (tot === 0) { qL = 0; qR = 0; qC = Q; sC = 0; }
      else {
        qL = ((((Q >> 3) * wL) / tot) | 0) << 3;
        qR = ((((Q >> 3) * wR) / tot) | 0) << 3;
        qC = Q - qL - qR;
      }
      qb[xl] += qL; qb[x] += qC; qb[xr] += qR;
      // sediment: stream power above the threshold, less where roots hold the bed
      const vr = veg[i] > 127 ? 255 : veg[i] << 1;
      const er = 256 - ((HOLD * st.hold * vr) >> 16);
      let oL = (QM[qL >> 4 > 255 ? 255 : qL >> 4] * sL) >> 10;
      let oC = (QM[qC >> 4 > 255 ? 255 : qC >> 4] * sC) >> 10;
      let oR = (QM[qR >> 4 > 255 ? 255 : qR >> 4] * sR) >> 10;
      oL = oL > 0 ? ((oL > 65535 ? 65535 : oL) * KT * er) >> 20 : 0;
      oC = oC > 0 ? ((oC > 65535 ? 65535 : oC) * KT * er) >> 20 : 0;
      oR = oR > 0 ? ((oR > 65535 ? 65535 : oR) * KT * er) >> 20 : 0;
      sb[xl] += oL; sb[x] += oC; sb[xr] += oR;
      let dz = sa[x] - (oL + oC + oR);
      if (qi >= QWET) dz += agg;
      dz = dz > DMAX ? DMAX : dz < -DMAX ? -DMAX : dz;
      sumd += dz;
      const zn = z[i] + dz;
      z[i] = zn > 32000 ? 32000 : zn < -32000 ? -32000 : zn;
      // roots grow on dry ground and are torn out by flow; damp sand fades
      if (qi >= QWET) {
        const v = veg[i] - VKILL;
        veg[i] = v < 0 ? 0 : v;
        mo[i] = 255;
      } else {
        if ((st.stepNo & VMASK) === 0 && veg[i] < st.vcap) veg[i]++;
        mo[i] = mo[i] > MODEC ? mo[i] - MODEC : 0;
      }
    }
    for (let x = 0; x < NX; x++) { sa[x] = sb[x]; qa[x] = qb[x]; }
  }
  for (let x = 0; x < NX; x++) { st.qw[x] = qa[x]; st.sw[x] = sa[x]; }

  // noise in the bed
  for (let k = 0; k < NOISE; k++) {
    const r = rnd32();
    const c = r >>> 21;
    const d = q[c] >> 6 >= QWET ? (((r >>> 8) & 255) * BLOCK_AMP) >> 8 : (((r & 255) - 128) * NOISE_AMP) >> 7;
    z[c] += d;
    sumd += d;
  }

  // keep the mean bed where it was
  st.rem += sumd;
  const shift = st.rem >> 11;
  st.rem -= shift << 11;
  if (shift !== 0) for (let i = 0; i < N; i++) z[i] -= shift;

  // banks slump sideways toward the angle of repose; roots let a bank stand higher
  for (let y = 0; y < NY; y++) {
    const base = y * NX;
    for (let x = 0; x < NX; x++) {
      const i = base + x, j = base + ((x + 1) & (NX - 1));
      const d = z[i] - z[j];
      const ad = d < 0 ? -d : d;
      if (ad > ZREP) {
        const hv = veg[i] > veg[j] ? veg[i] : veg[j];
        const lim = ZREP + ((HOLD * st.hold * hv * VZ) >> 16);
        if (ad > lim) {
          const f = ((ad - lim) * LAM) >> 8;
          if (d > 0) { z[i] -= f; z[j] += f; } else { z[i] += f; z[j] -= f; }
        }
      }
    }
  }

  // the fields the drawing reads: water depth or damp, light from the top
  const fq = st.fq, sh = st.sh;
  for (let y = 0; y < NY; y++) {
    const ym = (y > 0 ? y - 1 : 0) * NX, yp = (y < NY - 1 ? y + 1 : NY - 1) * NX;
    const base = y * NX;
    for (let x = 0; x < NX; x++) {
      const i = base + x;
      const xl = (x + NX - 1) & (NX - 1), xr = (x + 1) & (NX - 1);
      const qi = q[i] >> 6;
      const fw = FQ[qi > 255 ? 255 : qi];
      let dm = (q[i] >> 5) * DMK;
      dm = dm > mo[i] ? dm : mo[i];
      fq[i] = fw > 0 ? fw : -1 - ((dm > 255 ? 255 : dm) >> 2);
      const dv = z[yp + x] - z[ym + x];
      const dh = z[base + xr] - z[base + xl];
      let g = ((dv * 3 + dh) * SHK) >> 12;
      g = g > DEAD ? g - DEAD : g < -DEAD ? g + DEAD : 0;
      g = g > FCAP ? FCAP : g < -FCAP ? -FCAP : g;
      sh[i] = 128 + g;
    }
  }
}

function applyKnobs(st, kv) {
  const b = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  st.agg16 = Math.floor((b < 0 ? b * AGG_NEG : b * AGG_POS) + 0.5);
  if (M256 !== st.m) { st.m = M256; setQM(M256); buildFQ(QWET, CF); }
  const e256 = E256 - Math.floor(b * E_SPAN + 0.5);
  if (st.e !== e256) { st.e = e256; setPower(e256); }
  st.hold = Math.floor((kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1]) * 64 + 0.5);
  st.vcap = st.hold > 0 ? 80 + (st.hold * 175 >> 8) : 0;
  st.flood = Math.floor(((kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2]) + 1) * 128 + 0.5);
  st.skew = Math.floor((kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3]) * SKEW_MAX + 0.5);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  applyKnobs(st, kv);
  const us = Math.round(dt * 1e6);
  if (!st.warm) {
    st.warm = true;
    for (let i = 0; i < N; i++) {
      st.z[i] = (((rnd32() >>> 24) - 128) * INIT_AMP) >> 7;
      st.veg[i] = st.vcap;
    }
    for (let i = 0; i < WARM; i++) step(st);
  }
  st.acc += us;
  let n = 0;
  while (st.acc >= STEP_US && n < 4) { step(st); st.acc -= STEP_US; n++; }
  if (st.acc > STEP_US) st.acc = STEP_US;
}

export function draw(display, params) {
  if (!params.st || !params.st.warm) update(0, null, params);
  const st = params.st;
  const fq = st.fq, veg = st.veg, sh = st.sh, vF = st.vF, vV = st.vV, vS = st.vS;
  for (let y = 0; y < H; y++) {
    const cy = y >> 1;
    let ny = (y & 1) ? cy + 1 : cy - 1;
    ny = ny < 0 ? 0 : ny > NY - 1 ? NY - 1 : ny;
    const r0 = cy * NX, r1 = ny * NX;
    for (let c = 0; c < NX; c++) {
      vF[c] = 3 * fq[r0 + c] + fq[r1 + c];
      vV[c] = 3 * veg[r0 + c] + veg[r1 + c];
      vS[c] = 3 * sh[r0 + c] + sh[r1 + c];
    }
    for (let x = 0; x < W; x++) {
      const c = x >> 1;
      const nx = (x & 1) ? (c + 1) & (NX - 1) : (c + NX - 1) & (NX - 1);
      const F = (3 * vF[c] + vF[nx]) >> 4;
      const V = (3 * vV[c] + vV[nx]) >> 4;
      const S = (3 * vS[c] + vS[nx]) >> 4;
      let fi = (F + 128) >> 3;
      fi = fi < 0 ? 0 : fi > 31 ? 31 : fi;
      const k = ((fi << 7) | ((V >> 5) << 4) | (S >> 4)) * 3;
      display.setPixel(x, y, TAB[k], TAB[k + 1], TAB[k + 2]);
    }
  }
}
