// ===== Patternflow pattern =====
// Title:   Brimful
// Family:  overflow
// Idea:    Glowing liquid poured into the top glass of a pyramid of glasses brims over both sides into the two glasses below, so the tower fills tier by tier, and each bottle the pourer opens floats on what is already there, so every glass holds the bottles that reached it in bands, the newest spilling over the brim and the oldest draining away down the hollow stem.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the champagne tower, each glass spilling half its overflow to each of the two below it, as in the puzzle of which glass fills first; original code, pattern round 475.
// Round:   475
// ===============================
// @matrix 64x128
// @knobs Tiers=-1..1, Coupe=0..4, Leak=-1..1, Aim=-1..1
//
// Knob 1: Tiers. How many tiers the tower has, three big glasses at -1, six at the opening and nine small ones at 1.
// Knob 2: Coupe. The shape of the glasses: tall narrow flutes at 0, round bowls at the opening and wide shallow coupes at 4.
// Knob 3: Leak. The pinhole at the bottom of every bowl, letting the oldest band down the hollow stem into the tray: at -1 the glasses are sealed and the bands stay where they lie, at the opening a full glass is half gone in about 40 s, at 1 in about 5 s, so only the top two tiers hold liquid while a bottle pours.
// Knob 4: Aim. How far out the pourer reaches: at -1 every bottle goes into the top glass, at the opening into the top glass or now and then one of the two below it, and past the opening the pourer leans out to the tower's two edges, so at 1 the corner glasses fill and the top stays dry.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 5400; // steps run before the first frame, 90 s
const MAXT = 9; // tiers at most
const MAXB = 45; // glasses at most
const MAXD = 40; // rows a bowl can be deep
const Y0 = 9; // the rim row of the top glass
const FLOOR = 123; // the rim row of the tray the tower stands in

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
// angles are 65536ths of a turn
const sinA = (a) => SIN[(a >> 4) & 4095];

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the bottles, in the order the pourer walks round them
const PAL = [
  255, 166, 34, // amber
  255, 92, 60, // coral
  255, 60, 132, // rose
  168, 84, 255, // violet
  64, 158, 255, // sky
  40, 226, 150, // mint
  196, 228, 52, // lime
];
const NPAL = 7;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

// every glass: its volume, its mean colour (256ths) for the glow, and the colours of what it spilt and leaked last
const VOL = new Int32Array(MAXB);
const CR = new Int32Array(MAXB);
const CG = new Int32Array(MAXB);
const CB = new Int32Array(MAXB);
const OCR = new Int32Array(MAXB);
const OCG = new Int32Array(MAXB);
const OCB = new Int32Array(MAXB);
const KCR = new Int32Array(MAXB);
const KCG = new Int32Array(MAXB);
const KCB = new Int32Array(MAXB);
// the liquid in a glass lies in bands, the oldest at the bottom: each band's volume and colour, and how many
const NL = 6;
const MERGE = 40 << 8; // what comes in this near the top band's colour, summed over the channels, joins it
const LV = new Int32Array(MAXB * NL);
const LR = new Int32Array(MAXB * NL);
const LG = new Int32Array(MAXB * NL);
const LB = new Int32Array(MAXB * NL);
const NB = new Int32Array(MAXB);
// the old tower while the tiers change
const OLV = new Int32Array(MAXB * NL);
const OLR = new Int32Array(MAXB * NL);
const OLG = new Int32Array(MAXB * NL);
const OLB = new Int32Array(MAXB * NL);
const ONB = new Int32Array(MAXB);
const OC = new Int32Array(MAXB * 9);
// the colour of each wet row of the glass being drawn
const RR = new Int32Array(MAXD);
const RG = new Int32Array(MAXD);
const RB = new Int32Array(MAXD);
const INV = new Float64Array(MAXB); // what comes in this step, and its colour times its volume
const INR = new Float64Array(MAXB);
const ING = new Float64Array(MAXB);
const INB = new Float64Array(MAXB);
const OVS = new Int32Array(MAXB); // spill, 4096ths of a full pour, smoothed
const LKS = new Int32Array(MAXB); // leak, the same
const HIT = new Int32Array(MAXB); // the pour is landing here, smoothed
// the bowl, a row at a time from the rim: half width, 256ths of an LED
const WB = new Int32Array(MAXD);
const CUM = new Int32Array(MAXD + 1); // the area of the bottom k rows
// the glow the liquid throws on the wall, on a grid of 8 LEDs
const GW = 9;
const GH = 17;
const GLR = new Int32Array(GW * GH);
const GLG = new Int32Array(GW * GH);
const GLB = new Int32Array(GW * GH);
const ROWR = new Int32Array(GW);
const ROWG = new Int32Array(GW);
const ROWB = new Int32Array(GW);
const FB = new Uint8Array(W * H * 3);
const NBUB = 2; // bubble trails a glass
const BUB = 190; // how far a bubble lifts the liquid toward white, 256ths

function newState() {
  return { init: false, tacc: 0 };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const tiersOf = (k1) => 3 + (((k1 + 4096) * 6 + 4096) >> 13);
const idx = (r, i) => ((r * (r + 1)) >> 1) + i;

// the shape of the glasses for this many tiers and this Coupe
function shape(st) {
  const n = st.n;
  st.P8 = Math.floor((64 << 8) / n);
  st.TH8 = Math.floor(((FLOOR - Y0) << 8) / n);
  const k2 = st.k2;
  st.k2s = k2;
  // half width at the rim as 4096ths of the pitch, and depth as 4096ths of a tier: flute, bowl, coupe
  let hwf;
  let df;
  if (k2 <= 4096) {
    hwf = 1230 + (((1720 - 1230) * k2) >> 12);
    df = 2540 + (((1720 - 2540) * k2) >> 12);
  } else {
    hwf = 1720 + (((1966 - 1720) * (k2 - 4096)) >> 12);
    df = 1720 + (((980 - 1720) * (k2 - 4096)) >> 12);
  }
  const hw8 = (st.P8 * hwf) >> 12;
  let D = (st.TH8 * df + (1 << 19)) >> 20;
  if (D < 2) D = 2;
  if (D > MAXD) D = MAXD;
  st.D = D;
  for (let j = 0; j < D; j++) {
    const u = Math.floor(((2 * j + 1) << 12) / (2 * D));
    const u2 = (u * u) >> 12;
    const u6 = (((u2 * u2) >> 12) * u2) >> 12;
    const A = isqrt(16777216 - u * u); // a circle
    const B = isqrt(16777216 - u6 * 4096); // a flute's straight sides
    const C = (A + 4096 - u) >> 1; // a saucer
    const f = k2 <= 4096 ? B + (((A - B) * k2) >> 12) : A + (((C - A) * (k2 - 4096)) >> 12);
    let w = (hw8 * f) >> 12;
    if (w < 96) w = 96;
    WB[j] = w;
  }
  CUM[0] = 0;
  for (let k = 1; k <= D; k++) CUM[k] = CUM[k - 1] + 2 * WB[D - k];
  st.CAP = CUM[D];
  st.rref = Math.max(1, (st.CAP * 874) >> 16); // a full pour, a step
}

// new glasses when Coupe turns: each band keeps its share of the glass
function reshape(st) {
  const oldCap = st.CAP;
  shape(st);
  for (let b = 0; b < idx(st.n, 0); b++) {
    let m = 0;
    let v = 0;
    for (let k = 0; k < NB[b]; k++) {
      const lv = Math.floor((LV[b * NL + k] * st.CAP) / oldCap);
      if (lv <= 0) continue;
      LV[b * NL + m] = lv;
      LR[b * NL + m] = LR[b * NL + k];
      LG[b * NL + m] = LG[b * NL + k];
      LB[b * NL + m] = LB[b * NL + k];
      v += lv;
      m++;
    }
    NB[b] = m;
    VOL[b] = v;
  }
}

// a new tower when the tiers change: each glass takes what the glass at the same place in the old one held
function retier(st, n) {
  const old = st.n;
  const oldCap = st.CAP;
  for (let k = 0; k < MAXB * NL; k++) {
    OLV[k] = LV[k];
    OLR[k] = LR[k];
    OLG[k] = LG[k];
    OLB[k] = LB[k];
  }
  for (let b = 0; b < MAXB; b++) {
    ONB[b] = NB[b];
    OC[b * 9] = CR[b];
    OC[b * 9 + 1] = CG[b];
    OC[b * 9 + 2] = CB[b];
    OC[b * 9 + 3] = OCR[b];
    OC[b * 9 + 4] = OCG[b];
    OC[b * 9 + 5] = OCB[b];
    OC[b * 9 + 6] = KCR[b];
    OC[b * 9 + 7] = KCG[b];
    OC[b * 9 + 8] = KCB[b];
  }
  st.n = n;
  shape(st);
  for (let r = 0; r < n; r++) {
    const ro = old > 1 ? Math.floor((r * (old - 1) + ((n - 1) >> 1)) / Math.max(1, n - 1)) : 0;
    for (let i = 0; i <= r; i++) {
      const io = r > 0 ? Math.floor((i * ro + (r >> 1)) / r) : 0;
      const s = idx(ro, io);
      const b = idx(r, i);
      // the bands, each scaled to the new glass, the ones that come to nothing dropped
      let m = 0;
      let v = 0;
      for (let k = 0; k < ONB[s]; k++) {
        const lv = oldCap > 0 ? Math.floor((OLV[s * NL + k] * st.CAP) / oldCap) : 0;
        if (lv <= 0) continue;
        LV[b * NL + m] = lv;
        LR[b * NL + m] = OLR[s * NL + k];
        LG[b * NL + m] = OLG[s * NL + k];
        LB[b * NL + m] = OLB[s * NL + k];
        v += lv;
        m++;
      }
      NB[b] = m;
      VOL[b] = v;
      CR[b] = OC[s * 9];
      CG[b] = OC[s * 9 + 1];
      CB[b] = OC[s * 9 + 2];
      OCR[b] = OC[s * 9 + 3];
      OCG[b] = OC[s * 9 + 4];
      OCB[b] = OC[s * 9 + 5];
      KCR[b] = OC[s * 9 + 6];
      KCG[b] = OC[s * 9 + 7];
      KCB[b] = OC[s * 9 + 8];
      OVS[b] = 0;
      LKS[b] = 0;
      HIT[b] = 0;
    }
  }
  for (let b = idx(n, 0); b < MAXB; b++) {
    VOL[b] = 0;
    NB[b] = 0;
  }
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.t = 0;
  st.n = 0;
  st.CAP = 0;
  st.n = tiersOf(st.k1);
  shape(st);
  for (let b = 0; b < MAXB; b++) {
    VOL[b] = 0;
    NB[b] = 0;
    CR[b] = 0;
    CG[b] = 0;
    CB[b] = 0;
    OCR[b] = 0;
    OCG[b] = 0;
    OCB[b] = 0;
    KCR[b] = 0;
    KCG[b] = 0;
    KCB[b] = 0;
  }
  st.pal = rndInt(st, NPAL);
  st.mode = 0; // 0 pouring, 1 between bottles
  st.timer = 300 + rndInt(st, 300);
  st.glug = 0;
  st.ph1 = rndInt(st, 65536);
  st.ph2 = rndInt(st, 65536);
  st.ph3 = rndInt(st, 65536);
  st.flow = 2048 + rndInt(st, 4096); // how fast this bottle pours, 4096ths
  st.spot = rndInt(st, 65536); // which glass in reach it is poured into
  st.aim = 8192;
  st.top8 = 0; // where the pour stream starts, and where its head has reached
  st.head8 = 128 << 8;
  st.vtop = 0;
  st.vhead = 0;
  st.target = 0; // the glass the pour lands in, -1 the tray
  st.tray = 0;
  st.tr = 0;
  st.tg = 0;
  st.tb = 0;
}

// how much of a glass is full, and the row its surface is in (from the rim) with how much of that row is liquid
function surface(st, v) {
  const D = st.D;
  let k = 0;
  while (k < D && CUM[k + 1] <= v) k++;
  if (k >= D) return { row: 0, part: 256 };
  const j = D - 1 - k;
  const part = Math.floor(((v - CUM[k]) * 256) / (2 * WB[j]));
  return { row: j, part };
}

function step(st) {
  const n = tiersOf(st.k1);
  if (n !== st.n) retier(st, n);
  else if (st.k2 !== st.k2s) reshape(st);
  st.t++;
  const t = st.t;
  // the pourer
  if (--st.timer <= 0) {
    if (st.mode === 0) {
      st.mode = 1;
      st.timer = 180 + rndInt(st, 240);
    } else {
      st.mode = 0;
      st.timer = 480 + rndInt(st, 720);
      st.pal = (st.pal + 1 + rndInt(st, NPAL - 1)) % NPAL;
      st.ph3 = rndInt(st, 65536);
      st.flow = 2048 + rndInt(st, 4096);
      st.spot = rndInt(st, 65536);
    }
  }
  if (st.mode === 0 && st.glug <= 0 && rndInt(st, 1500) === 0) st.glug = 24;
  let rate = 0;
  if (st.mode === 0) {
    const s = (sinA(t * 37 + st.ph1) + sinA(t * 13 + st.ph2)) >> 1; // Q14
    rate = (((st.rref * (2662 + ((s * 1434) >> 14))) >> 12) * st.flow) >> 12;
    if (st.glug > 0) {
      rate = (rate * 5) >> 1;
      st.glug--;
    }
  }
  // where it lands: the top glass or a glass on the tower's edge, as far out as Aim reaches, and about it
  let amp;
  if (st.k4 <= 0) amp = (((st.P8 * 2250) >> 12) * (st.k4 + 4096)) >> 12;
  else amp = ((st.P8 * 2250) >> 12) + ((((30 << 8) - ((st.P8 * 2250) >> 12)) * st.k4) >> 12);
  const R = Math.floor((amp * 4096) / (st.P8 >> 1)); // how many glasses out it reaches, 4096ths
  // past the opening the pourer leans out to the tower's far edges
  const u = st.spot & 32767;
  const q = 32768 - u;
  const far = 32768 - ((((q * q) >> 15) * q) >> 15);
  const m = st.k4 > 0 ? u + (((far - u) * st.k4) >> 12) : u;
  const pos = st.spot >= 32768 ? Math.floor((m * R) / 32768) : -Math.floor((m * R) / 32768);
  const kk = Math.max(1 - st.n, Math.min(st.n - 1, Math.floor((pos + 2048) / 4096)));
  const wv = (sinA(t * 11 + st.ph3) * 3 + sinA(t * 29 + st.ph1 + st.ph3)) >> 2;
  st.aim = 8192 + ((kk * st.P8) >> 1) + ((((WB[0] * 1800) >> 12) * wv) >> 14);
  st.target = -1;
  for (let r = 0; r < st.n && st.target < 0; r++) {
    const left = 8192 - (((r + 1) * st.P8) >> 1);
    if (st.aim < left) continue;
    const i = Math.floor((st.aim - left) / st.P8);
    if (i > r) continue;
    const cx = left + i * st.P8 + (st.P8 >> 1);
    if (Math.abs(st.aim - cx) < WB[0]) st.target = idx(r, i);
  }
  // the stream's two ends fall once the pour stops, and its head falls when it starts
  if (rate > 0) {
    st.top8 = 0;
    st.vtop = 0;
    if (st.head8 < (128 << 8)) {
      st.vhead += 30;
      st.head8 += st.vhead;
    }
  } else {
    st.vtop += 30;
    st.top8 += st.vtop;
    if (st.top8 >= st.head8) {
      st.head8 = 0;
      st.vhead = 0;
    }
  }
  // the liquid, tier by tier
  for (let b = 0; b < MAXB; b++) {
    INV[b] = 0;
    INR[b] = 0;
    ING[b] = 0;
    INB[b] = 0;
  }
  const pr = PAL[st.pal * 3] << 8;
  const pg = PAL[st.pal * 3 + 1] << 8;
  const pb = PAL[st.pal * 3 + 2] << 8;
  let trayIn = 0;
  let trayR = 0;
  let trayG = 0;
  let trayB = 0;
  if (rate > 0) {
    if (st.target >= 0) {
      INV[st.target] += rate;
      INR[st.target] += pr * rate;
      ING[st.target] += pg * rate;
      INB[st.target] += pb * rate;
    } else {
      trayIn += rate;
      trayR += pr * rate;
      trayG += pg * rate;
      trayB += pb * rate;
    }
  }
  let lam;
  if (st.k3 <= 0) lam = (20 * (st.k3 + 4096)) >> 12;
  else lam = 20 + ((140 * ((st.k3 * st.k3) >> 12)) >> 12);
  const CAP = st.CAP;
  const rref = st.rref;
  for (let r = 0; r < st.n; r++) {
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const base = b * NL;
      let v = VOL[b];
      const inv = INV[b];
      if (inv > 0) {
        // what comes in floats on top: it joins the top band when its colour is near, else lies on it as a band of its own
        const ir = Math.floor(INR[b] / inv);
        const ig = Math.floor(ING[b] / inv);
        const ib = Math.floor(INB[b] / inv);
        const top = base + NB[b] - 1;
        if (NB[b] > 0 && Math.abs(LR[top] - ir) + Math.abs(LG[top] - ig) + Math.abs(LB[top] - ib) < MERGE) {
          const lv = LV[top];
          LR[top] = Math.floor((LR[top] * lv + INR[b]) / (lv + inv));
          LG[top] = Math.floor((LG[top] * lv + ING[b]) / (lv + inv));
          LB[top] = Math.floor((LB[top] * lv + INB[b]) / (lv + inv));
          LV[top] = lv + inv;
        } else {
          if (NB[b] === NL) {
            // no room for another band: the two oldest run together
            const a0 = LV[base];
            const a1 = LV[base + 1];
            LR[base] = Math.floor((LR[base] * a0 + LR[base + 1] * a1) / (a0 + a1));
            LG[base] = Math.floor((LG[base] * a0 + LG[base + 1] * a1) / (a0 + a1));
            LB[base] = Math.floor((LB[base] * a0 + LB[base + 1] * a1) / (a0 + a1));
            LV[base] = a0 + a1;
            for (let k = 1; k < NL - 1; k++) {
              LV[base + k] = LV[base + k + 1];
              LR[base + k] = LR[base + k + 1];
              LG[base + k] = LG[base + k + 1];
              LB[base + k] = LB[base + k + 1];
            }
            NB[b]--;
          }
          const k = base + NB[b];
          LV[k] = inv;
          LR[k] = ir;
          LG[k] = ig;
          LB[k] = ib;
          NB[b]++;
        }
        v += inv;
      }
      // over the brim goes the top, band by band
      let over = 0;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      if (v > CAP) {
        over = v - CAP;
        let need = over;
        while (need > 0) {
          const k = base + NB[b] - 1;
          const take = Math.min(need, LV[k]);
          sr += LR[k] * take;
          sg += LG[k] * take;
          sb += LB[k] * take;
          LV[k] -= take;
          need -= take;
          if (LV[k] === 0) NB[b]--;
        }
        v = CAP;
        OCR[b] = Math.floor(sr / over);
        OCG[b] = Math.floor(sg / over);
        OCB[b] = Math.floor(sb / over);
      }
      // and out of the pinhole the bottom
      let lk = Math.floor((v * lam + 65535) / 65536);
      if (lk > v) lk = v;
      if (lk > 0) {
        let need = lk;
        let kr = 0;
        let kg = 0;
        let kb = 0;
        while (need > 0) {
          const take = Math.min(need, LV[base]);
          kr += LR[base] * take;
          kg += LG[base] * take;
          kb += LB[base] * take;
          LV[base] -= take;
          need -= take;
          if (LV[base] === 0) {
            for (let k = 0; k < NB[b] - 1; k++) {
              LV[base + k] = LV[base + k + 1];
              LR[base + k] = LR[base + k + 1];
              LG[base + k] = LG[base + k + 1];
              LB[base + k] = LB[base + k + 1];
            }
            NB[b]--;
          }
        }
        KCR[b] = Math.floor(kr / lk);
        KCG[b] = Math.floor(kg / lk);
        KCB[b] = Math.floor(kb / lk);
        // the hollow stem takes it down to the tray
        trayIn += lk;
        trayR += kr;
        trayG += kg;
        trayB += kb;
        v -= lk;
      }
      VOL[b] = v;
      if (v > 0) {
        let mr = 0;
        let mg = 0;
        let mb = 0;
        for (let k = base; k < base + NB[b]; k++) {
          mr += LR[k] * LV[k];
          mg += LG[k] * LV[k];
          mb += LB[k] * LV[k];
        }
        CR[b] = Math.floor(mr / v);
        CG[b] = Math.floor(mg / v);
        CB[b] = Math.floor(mb / v);
      }
      const os = Math.min(16384, Math.floor((over * 4096) / rref));
      const ls = Math.min(16384, Math.floor((lk * 4096 * 8) / rref));
      OVS[b] += (os - OVS[b]) >> 3;
      LKS[b] += (ls - LKS[b]) >> 4;
      HIT[b] += ((b === st.target && rate > 0 ? 4096 : 0) - HIT[b]) >> 3;
      const down = over;
      if (down > 0) {
        const cr = OCR[b];
        const cg = OCG[b];
        const cb = OCB[b];
        if (r + 1 < st.n) {
          const h = Math.floor(down / 2);
          const c1 = idx(r + 1, i);
          INV[c1] += h;
          INR[c1] += cr * h;
          ING[c1] += cg * h;
          INB[c1] += cb * h;
          const c2 = c1 + 1;
          INV[c2] += down - h;
          INR[c2] += cr * (down - h);
          ING[c2] += cg * (down - h);
          INB[c2] += cb * (down - h);
        } else {
          trayIn += down;
          trayR += cr * down;
          trayG += cg * down;
          trayB += cb * down;
        }
      }
    }
  }
  // the tray catches what the bottom tier spills and drains
  if (trayIn > 0) {
    const v = st.tray + trayIn;
    st.tr = Math.floor((st.tr * st.tray + trayR) / v);
    st.tg = Math.floor((st.tg * st.tray + trayG) / v);
    st.tb = Math.floor((st.tb * st.tray + trayB) / v);
    st.tray = v;
  }
  st.tray -= Math.floor((st.tray * 300 + 65535) / 65536);
  st.rate = rate;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
    // and on past any pause, so the first frame has a bottle pouring
    for (let k = 0; k < PRE || st.mode === 1; k++) step(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function put(i, r, g, b) {
  FB[i] = r > 255 ? 255 : r;
  FB[i + 1] = g > 255 ? 255 : g;
  FB[i + 2] = b > 255 ? 255 : b;
}
function addPx(x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  put(i, FB[i] + r, FB[i + 1] + g, FB[i + 2] + b);
}

// a falling thread of liquid from row y0 to row y1 about x8, w8 wide, its colour in 256ths, brightness 4096ths
function thread(st, x8, w8, y0, y1, cr, cg, cb, br, ph) {
  const xa = x8 - (w8 >> 1);
  const xb = x8 + (w8 >> 1);
  const c0 = xa >> 8;
  const c1 = (xb - 1) >> 8;
  for (let y = y0; y < y1; y++) {
    if (y < 0 || y >= H) continue;
    const bead = 3072 + (sinA(y * 2900 - st.t * 4100 + ph) >> 4);
    const k = (br * bead) >> 12;
    for (let c = c0; c <= c1; c++) {
      const lo = Math.max(xa, c << 8);
      const hi = Math.min(xb, (c + 1) << 8);
      if (hi <= lo) continue;
      const cov = ((hi - lo) * k) >> 8;
      addPx(c, y, (cr * cov) >> 20, (cg * cov) >> 20, (cb * cov) >> 20);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const P8 = st.P8;
  const TH8 = st.TH8;
  const D = st.D;
  const CAP = st.CAP;
  // the glow the liquid throws on the wall behind
  GLR.fill(0);
  GLG.fill(0);
  GLB.fill(0);
  for (let r = 0; r < n; r++) {
    const ry = Y0 + ((r * TH8) >> 8) + (D >> 1);
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const f = Math.floor((VOL[b] * 4096) / CAP);
      const gx = cx >> 11;
      const gy = ry >> 3;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = gx + dx;
          const y = gy + dy;
          if (x < 0 || x >= GW || y < 0 || y >= GH) continue;
          const wgt = (f * (dx * dx + dy * dy === 0 ? 40 : dx * dx + dy * dy <= 2 ? 22 : 8)) >> 12;
          const g = y * GW + x;
          GLR[g] += (CR[b] >> 8) * wgt;
          GLG[g] += (CG[b] >> 8) * wgt;
          GLB[g] += (CB[b] >> 8) * wgt;
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    const gy = y >> 3;
    const fy = y & 7;
    for (let gx = 0; gx < GW; gx++) {
      const a = gy * GW + gx;
      const c = Math.min(GH - 1, gy + 1) * GW + gx;
      ROWR[gx] = (GLR[a] * (8 - fy) + GLR[c] * fy) >> 3;
      ROWG[gx] = (GLG[a] * (8 - fy) + GLG[c] * fy) >> 3;
      ROWB[gx] = (GLB[a] * (8 - fy) + GLB[c] * fy) >> 3;
    }
    const br = 10 + ((y * 8) >> 7);
    const bg = 7 + ((y * 4) >> 7);
    const bb = 16 + ((y * 6) >> 7);
    let i = y * W * 3;
    for (let gx = 0; gx < 8; gx++) {
      let vr = ROWR[gx] << 3;
      let vg = ROWG[gx] << 3;
      let vb = ROWB[gx] << 3;
      const er = ROWR[gx + 1] - ROWR[gx];
      const eg = ROWG[gx + 1] - ROWG[gx];
      const eb = ROWB[gx + 1] - ROWB[gx];
      for (let j = 0; j < 8; j++, i += 3, vr += er, vg += eg, vb += eb) {
        put(i, br + (vr >> 13), bg + (vg >> 13), bb + (vb >> 13));
      }
    }
  }
  // the tray
  {
    const f = Math.min(4096, Math.floor((st.tray * 4096) / (CAP * 2)));
    for (let y = FLOOR; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        if (y === FLOOR) {
          const v = 40 + ((x * 30) >> 6);
          put(i, v, v + 4, v + 10);
        } else {
          const k = (f * (230 - (y - FLOOR) * 30)) >> 12;
          const s = 18 + ((sinA(x * 3100 + y * 900 + st.t * 600) * 10) >> 14);
          put(i, ((st.tr * k) >> 16) + s, ((st.tg * k) >> 16) + s, ((st.tb * k) >> 16) + s + 6);
        }
      }
    }
  }
  // the glasses
  for (let r = 0; r < n; r++) {
    const rim = Y0 + ((r * TH8) >> 8);
    const foot = Y0 + (((r + 1) * TH8) >> 8) - 1;
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const sf = surface(st, VOL[b]);
      // the colour of each wet row, from the bands it crosses
      {
        const base = b * NL;
        let k = 0;
        let bl = 0;
        for (let q = 0; q < D; q++) {
          const lo = CUM[q];
          const hi = Math.min(CUM[q + 1], VOL[b]);
          if (hi <= lo) break;
          while (k < NB[b] - 1 && bl + LV[base + k] <= lo) {
            bl += LV[base + k];
            k++;
          }
          let ar = 0;
          let ag = 0;
          let ab = 0;
          let kk = k;
          let kl = bl;
          while (kk < NB[b] && kl < hi) {
            const kh = kl + LV[base + kk];
            const ov = Math.min(kh, hi) - Math.max(kl, lo);
            ar += LR[base + kk] * ov;
            ag += LG[base + kk] * ov;
            ab += LB[base + kk] * ov;
            kl = kh;
            kk++;
          }
          const j = D - 1 - q;
          RR[j] = Math.floor(ar / (hi - lo)) >> 8;
          RG[j] = Math.floor(ag / (hi - lo)) >> 8;
          RB[j] = Math.floor(ab / (hi - lo)) >> 8;
        }
      }
      for (let j = 0; j < D; j++) {
        const y = rim + j;
        if (y < 0 || y >= H) continue;
        const w = WB[j];
        const x0 = (cx - w - 256) >> 8;
        const x1 = (cx + w + 255) >> 8;
        const wet = j > sf.row || (j === sf.row && sf.part > 0);
        const wpart = j > sf.row ? 256 : j === sf.row ? sf.part : 0;
        for (let x = x0; x <= x1; x++) {
          if (x < 0 || x >= W) continue;
          const px = (x << 8) + 128;
          const dx = px - cx;
          const edge = w - Math.abs(dx);
          if (edge < -256) continue;
          const i3 = (y * W + x) * 3;
          // the glass wall: a highlight down the left, dimmer on the right
          const hl = dx < 0 ? 64 + Math.floor((80 * (D - j)) / D) : 34;
          let gr = (hl * 210) >> 8;
          let gg = (hl * 230) >> 8;
          let gb = hl;
          if (j === 0) {
            gr += dx < 0 ? 90 : 50;
            gg += dx < 0 ? 90 : 50;
            gb += dx < 0 ? 90 : 50;
          }
          if (edge < 0) {
            const cov = 256 + edge;
            put(i3, FB[i3] + ((gr * cov) >> 9), FB[i3 + 1] + ((gg * cov) >> 9), FB[i3 + 2] + ((gb * cov) >> 9));
            continue;
          }
          // inside: liquid below the surface, the empty glass above
          let ir;
          let ig;
          let ib;
          if (wet) {
            const deep = j - sf.row;
            let s = 256 - deep * 6;
            if (dx < -(w >> 1) && dx > -((w * 5) >> 3)) s += 40;
            if (s < 150) s = 150;
            ir = (RR[j] * s) >> 8;
            ig = (RG[j] * s) >> 8;
            ib = (RB[j] * s) >> 8;
            if (j === sf.row || (j === sf.row + 1 && sf.part < 128)) {
              ir += (255 - ir) >> 2;
              ig += (255 - ig) >> 2;
              ib += (255 - ib) >> 2;
            }
            if (wpart < 256) {
              ir = (ir * wpart + 12 * (256 - wpart)) >> 8;
              ig = (ig * wpart + 13 * (256 - wpart)) >> 8;
              ib = (ib * wpart + 18 * (256 - wpart)) >> 8;
            }
          } else {
            ir = 12;
            ig = 13;
            ib = 18;
          }
          if (edge < 256) {
            const k = 256 - edge;
            ir = (ir * edge + Math.min(255, gr + (ir >> 1)) * k) >> 8;
            ig = (ig * edge + Math.min(255, gg + (ig >> 1)) * k) >> 8;
            ib = (ib * edge + Math.min(255, gb + (ib >> 1)) * k) >> 8;
          }
          put(i3, ir, ig, ib);
        }
      }
      // bubbles rising from the bottom of the bowl to the surface
      {
        const wet0 = sf.part > 0 ? sf.row : sf.row + 1;
        const L = D - wet0;
        if (L >= 3) {
          for (let k = 0; k < NBUB; k++) {
            const h = Math.imul(b * 3 + k + 1, -1640531535) >>> 0;
            const sp = 30 + (h & 31); // 256ths of a row a step
            const up = ((Math.imul(st.t, sp) >>> 8) + (h >>> 12)) % L;
            const j = D - 1 - up;
            const y = rim + j;
            if (y < 0 || y >= H) continue;
            const side = k === 0 ? -1 : 1;
            const off = side * ((WB[j] * (900 + ((h >>> 5) & 511))) >> 12) + ((sinA(Math.imul(st.t, 700) + h) * 80) >> 14);
            const x = (cx + off) >> 8;
            if (x < 0 || x >= W) continue;
            const i3 = (y * W + x) * 3;
            put(i3, FB[i3] + (((255 - FB[i3]) * BUB) >> 8), FB[i3 + 1] + (((255 - FB[i3 + 1]) * BUB) >> 8), FB[i3 + 2] + (((255 - FB[i3 + 2]) * BUB) >> 8));
            // and the fainter wake under it
            if (up > 0 && y + 1 < H) {
              const i4 = i3 + W * 3;
              put(i4, FB[i4] + (((255 - FB[i4]) * BUB) >> 10), FB[i4 + 1] + (((255 - FB[i4 + 1]) * BUB) >> 10), FB[i4 + 2] + (((255 - FB[i4 + 2]) * BUB) >> 10));
            }
          }
        }
      }
      // the stem and the foot, lit by what runs down it
      const sx = cx >> 8;
      const lk = LKS[b];
      const kr = KCR[b] >> 8;
      const kg = KCG[b] >> 8;
      const kb = KCB[b] >> 8;
      for (let y = rim + D; y < foot; y++) {
        if (y < 0 || y >= H) continue;
        addPx(sx, y, 20 + ((kr * lk) >> 13), 22 + ((kg * lk) >> 13), 26 + ((kb * lk) >> 13));
      }
      const fw = (P8 * 1100) >> 12;
      for (let x = (cx - fw) >> 8; x <= (cx + fw) >> 8; x++) addPx(x, foot, 34, 38, 46);
    }
  }
  // what spills over the rims, and the pour
  for (let r = 0; r < n; r++) {
    const rim = Y0 + ((r * TH8) >> 8);
    for (let i = 0; i <= r; i++) {
      const b = idx(r, i);
      const os = OVS[b];
      if (os < 40) continue;
      const cx = 8192 + (((2 * i - r) * P8) >> 1);
      const w8 = 160 + Math.min(360, (os * 360) >> 12);
      const br = Math.min(4096, 1200 + os);
      for (let s = -1; s <= 1; s += 2) {
        const x8 = cx + s * (WB[0] + 96);
        let y1;
        if (r + 1 < n) {
          const c = idx(r + 1, s < 0 ? i : i + 1);
          const sf = surface(st, VOL[c]);
          y1 = Y0 + (((r + 1) * TH8) >> 8) + sf.row + 1;
        } else y1 = FLOOR + 1;
        thread(st, x8, w8, rim, y1, OCR[b], OCG[b], OCB[b], br, b * 9000 + s * 3000);
      }
    }
  }
  if (st.head8 > st.top8) {
    let y1 = H;
    if (st.target >= 0) {
      let r = 0;
      while (idx(r + 1, 0) <= st.target) r++;
      const sf = surface(st, VOL[st.target]);
      y1 = Y0 + ((r * TH8) >> 8) + sf.row + 1;
    } else y1 = FLOOR + 1;
    const ye = Math.min(y1, st.head8 >> 8);
    const c = st.pal * 3;
    thread(st, st.aim, 420, st.top8 >> 8, ye, PAL[c] << 8, PAL[c + 1] << 8, PAL[c + 2] << 8, 3600, 777);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
