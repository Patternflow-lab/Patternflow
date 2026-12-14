// ===== Patternflow pattern =====
// Title:   Pleats
// Family:  pleat
// Idea:    A printed sheet is pleated along lines that wander over it: each pleat swallows a strip of paper, folding it back on itself and forward again, so the print beyond the pleat slides over by the paper it took and a band of three layers stands where it folded, the middle one mirrored; the pleats open again and close somewhere else, a lamp behind the sheet shows every band as darker crossed stripes and a lamp in front shows only the top face with a shadow under each step.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 470; the knife pleat of tailoring, pressed flat or left standing, as a fold of the plane traced back layer by layer; from memory
// Round:   470
// ===============================
// @matrix 64x128
// @knobs Fold=0..1, Pleats=1..4, Lamp=-1..1, Print=-1..1
//
// Knob 1: Fold. How far each pleat closes. At 0 it is pressed flat, three layers lying on one another; turned up the
// pleats stop part way and stand as ridges, the folded strip a slanted step that the front lamp lights on one face.
// Knob 2: Pleats. How many pleats work the sheet at once, one to four. Where two bands cross, nine layers stack.
// Knob 3: Lamp. Where the light is. At -1 it is in front: only the top face shows, the print cut and slid at every pleat
// with a shadow under the step. At 1 it is behind: the paper glows and every layer darkens it, so each band shows its
// mirrored middle layer as crossed stripes. Between, both.
// Knob 4: Print. What is printed on the sheet. At -1 fine pinstripes; near 0 bold stripes with a thin red line across
// them; at 1 a gingham of two stripes that dye each other where they cross.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 steps a second
const NPL = 4; // pleats at most

const P2 = [];
for (let i = 0, v = 1; i <= 52; i++, v *= 2) P2.push(v);
const fl = (a, k) => Math.floor(a / P2[k]);

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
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
const COS = (a) => SIN[(a + 1024) & 4095];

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

// colours in Q12: the paper, its back, and the inks, which filter the light like dyes
const BACK = [3620, 3560, 3330];
const INK1 = [1700, 2300, 3400]; // indigo
const INK2 = [3900, 1300, 700]; // vermilion
const INK3 = [1800, 2400, 3600]; // pale indigo, the gingham's cross stripe
const TAU = 3000; // light a layer of paper lets through, Q12
// the paper is dyed in a long soft ramp across the stripes, cream to apricot to rose to slate and back, 128 LEDs round,
// so a pleat's slide and its mirrored strip show in the colour as well as in the stripes
const GKEY = [
  [4096, 3890, 3480],
  [4096, 3200, 2350],
  [3650, 2350, 2500],
  [2350, 2650, 3500],
];
// the front lamp, up and to the left, Q14
const LX = -9000;
const LY = 7400;
const LZ = 11500;

function newState() {
  return {
    seed: 1,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
    rot: 0, // the print's slow turn, 256ths of a 4096th of a turn
    feed: 0, // how far the sheet has slid along its stripes, Q22 LEDs, one ramp round 2^29
    hand: 1, // 1 while the hand pulls the sheet, 0 while it lets go
    hv: 4096, // how hard it pulls, Q12
    hcnt: 150,
    ang: new Int32Array(NPL), // the pleat's normal, 65536ths of a turn
    dang: new Int32Array(NPL),
    off: new Int32Array(NPL), // the crease's distance from the middle along the normal, Q8 LEDs
    doff: new Int32Array(NPL),
    w: new Int32Array(NPL), // the strip a pleat swallows, half of it, Q8 LEDs
    ph: new Int32Array(NPL), // how closed, Q12
    mode: new Int32Array(NPL), // 0 open, 1 closing, 2 closed, 3 opening
    cnt: new Int32Array(NPL),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(0, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(4096, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// a pleat moves somewhere new while it is open
function relocate(st, i) {
  st.ang[i] = rndInt(st, 65536);
  st.dang[i] = rndInt(st, 13) - 6;
  st.off[i] = (rndInt(st, 41) - 20) * 256;
  st.doff[i] = rndInt(st, 9) - 4;
  st.w[i] = 1280 + rndInt(st, 2049);
}

function step(st) {
  // the sheet moves in strokes: pulled 1.7 to 5 s, let go 1.2 to 5 s.
  // The creases wander only while it is pulled.
  // At a full pull it turns a 10280th of a turn and slides 1.5 LED a second,
  // a little over half of that over a minute: a turn in 6.5 minutes, the ramp
  // round in 3
  const hv = st.hv;
  st.rot = (st.rot + ((102 * hv) >> 12)) & 1048575;
  st.feed = ((st.feed + 25 * hv + 268435456) & 536870911) - 268435456;
  st.hv += ((st.hand ? 4096 : 0) - hv) >> 4;
  if (--st.hcnt <= 0) {
    st.hand ^= 1;
    st.hcnt = st.hand ? 100 + rndInt(st, 200) : 70 + rndInt(st, 230);
  }
  for (let i = 0; i < NPL; i++) {
    st.ang[i] = (st.ang[i] + ((st.dang[i] * hv) >> 12)) & 65535;
    st.off[i] += (st.doff[i] * hv) >> 12;
    if (st.off[i] > 7168 || st.off[i] < -7168) st.doff[i] = -st.doff[i];
    const m = st.mode[i];
    if (m === 0) {
      if (--st.cnt[i] <= 0) st.mode[i] = 1;
    } else if (m === 1) {
      st.ph[i] += 28;
      if (st.ph[i] >= 4096) {
        st.ph[i] = 4096;
        st.mode[i] = 2;
        st.cnt[i] = 120 + rndInt(st, 360);
      }
    } else if (m === 2) {
      if (--st.cnt[i] <= 0) st.mode[i] = 3;
    } else {
      st.ph[i] -= 28;
      if (st.ph[i] <= 0) {
        st.ph[i] = 0;
        st.mode[i] = 0;
        relocate(st, i);
        st.cnt[i] = 30 + rndInt(st, 150);
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    for (let i = 0; i < NPL; i++) relocate(st, i);
    // the opening: two pleats pressed, one closing, one about to
    st.mode[0] = 2;
    st.ph[0] = 4096;
    st.cnt[0] = 200;
    st.mode[1] = 2;
    st.ph[1] = 4096;
    st.cnt[1] = 420;
    st.mode[2] = 1;
    st.ph[2] = 2048;
    st.mode[3] = 0;
    st.cnt[3] = 90;
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// per pleat, set once a frame
const NX = new Int32Array(NPL); // the normal, Q14
const NY = new Int32Array(NPL);
const OFF = new Int32Array(NPL); // the crease along it, Q8
const CN = new Int32Array(NPL); // the cosine's sign: -1 when the strip lies folded over
const RC = new Int32Array(NPL); // 2^28 / cos, 0 when the strip stands edge on
const LM = new Int32Array(NPL); // the slanted strip's light against flat paper's, Q12
const TX = new Int32Array(NPL); // how far the paper past the pleat slides, Q16
const TY = new Int32Array(NPL);
const TH = new Int32Array(NPL * 4); // where along the normal the shadow, the band and the paper past it start, Q8
const SF = new Int32Array(NPL); // how dark the shadow, Q12

// the print in two tables a quarter LED a step, built again when Print turns: across the stripes one round is 64 LEDs,
// eight stripes; along them one round is 128 LEDs, the ramp with the thin red line four times and the gingham's cross
// stripe sixteen times
const RAMP = new Int32Array(1536);
for (let j = 0; j < 512; j++) {
  const seg = j >> 7;
  const f = j & 127;
  const a = GKEY[seg];
  const b = GKEY[(seg + 1) & 3];
  for (let c = 0; c < 3; c++) RAMP[j * 3 + c] = a[c] + (((b[c] - a[c]) * f) >> 7);
}
const LA = new Int32Array(768);
const LB = new Int32Array(1536);
let LK4 = -99999;
// how much of a stripe covers a point, 0 to 256, soft over one LED: f the place in the round, pd the stripe, pp the round,
// all Q8
function cover(f, pd, pp) {
  const sd = f < pd ? Math.min(f, pd - f) : -Math.min(f - pd, pp - f);
  return Math.max(0, Math.min(256, sd + 128));
}
function buildPrint(k4) {
  LK4 = k4;
  const d1 = k4 <= 0 ? 1024 + (((k4 + 4096) * 820) >> 12) : 1844 + ((k4 * 204) >> 12); // the stripe's share, Q12
  const pd1 = (2048 * d1) >> 12;
  const oa = k4 <= 0 ? (k4 + 4096) >> 4 : (4096 - k4) >> 4; // the thin red line, Q8
  const ob = k4 <= 0 ? 0 : k4 >> 4; // the gingham's cross stripe, Q8
  for (let i = 0; i < 256; i++) {
    const c1 = cover((i * 64) % 2048, pd1, 2048);
    for (let c = 0; c < 3; c++) LA[i * 3 + c] = 4096 - (((4096 - INK1[c]) * c1) >> 8);
  }
  for (let j = 0; j < 512; j++) {
    const ca = (cover((j * 64) % 8192, 819, 8192) * oa) >> 8;
    const cb = (cover((j * 64) % 2048, 1024, 2048) * ob) >> 8;
    for (let c = 0; c < 3; c++) {
      const fa = 4096 - (((4096 - INK2[c]) * ca) >> 8);
      const fb = 4096 - (((4096 - INK3[c]) * cb) >> 8);
      LB[j * 3 + c] = (((RAMP[j * 3 + c] * fa) >> 12) * fb) >> 12;
    }
  }
}

// the print turns slowly, set once a frame
let PC = 16384;
let PS = 0;

// the print folded with the light, built again when Lamp or Print turns: LT what one layer lets through from behind,
// LK a lone layer's whole light, behind and in front, already scaled to the LED, so a lone layer costs one multiply a
// colour
const LT = new Int32Array(768);
const LK = new Int32Array(768);
let LK3 = -99999;
let LKP = -99999;
let KB = 0; // the lamp behind, scaled to the LED, Q8
let KF = 0; // the lamp in front, the same
function buildLight(k3) {
  LK3 = k3;
  LKP = LK4;
  const bk = k3 <= 0 ? ((k3 + 4096) * 2662) >> 12 : 2662 + ((k3 * 1434) >> 12); // the lamp behind, 65% of the light at 0
  const fw = 4096 - bk;
  KB = (bk * 252) >> 4;
  KF = (((fw * 3700) >> 12) * 210) >> 4;
  for (let i = 0; i < 768; i++) {
    LT[i] = (LA[i] * TAU) >> 12;
    LK[i] = (KB * LT[i] + KF * LA[i]) >> 12;
  }
}

// gathered over the layers under each LED of a row that a band covers: the light through them, how many, and the top
// one's key, print places, side and shade
const QTR = new Int32Array(W);
const QTG = new Int32Array(W);
const QTB = new Int32Array(W);
const QKEY = new Int32Array(W);
const QIA = new Int32Array(W);
const QIB = new Int32Array(W);
const QPAR = new Int32Array(W);
const QSH = new Int32Array(W);

// A row is cut into runs, each one layer of the flat sheet over a stretch of LEDs. Through a pleat a layer's point
// stays on the paper before the crease, slides with the paper past it, or lands on the swallowed strip, mirrored and
// stretched; each of these is affine along the row, so a run keeps where its point is at its first LED and how far it
// moves an LED, Q16, and never walks LED by LED. Inside a band one run becomes three, under, folded and over.
const RMAX = 96;
const RF = 12; // first, end, kind, shade, key, side, sign, x, y, x a LED, y a LED, band
// kinds: 0 the only layer over its LEDs; 1 one of several. A band's layers that come through the lower pleats whole are
// lit together, LED by LED; a band another pleat cuts is gathered layer by layer
const RUN0 = new Int32Array(RMAX * RF);
const RUN1 = new Int32Array(RMAX * RF);
const BL = new Int32Array(2 * W); // the stretches of the row a band covers
const GN = new Int32Array(W); // how many runs each is made of
const GOK = new Int32Array(W); // whether they all cover it whole
const GIDX = new Int32Array(3 * W);
const GA = new Int32Array(3);
const GB = new Int32Array(3);
const GDA = new Int32Array(3);
const GDB = new Int32Array(3);
const fdiv = (a, b) => Math.floor(a / b);

// an LED under several layers: the light through them all from behind, and the top one's face in front
function lightTop(display, px, py, tr, tg, tb, ia, ib, par, tsh) {
  let r = (LA[ia] * LB[ib]) >> 12;
  let g = (LA[ia + 1] * LB[ib + 1]) >> 12;
  let b = (LA[ia + 2] * LB[ib + 2]) >> 12;
  if (par) {
    // the back of the paper, the print showing faintly through
    r = BACK[0] - (((RAMP[ib] - r) * 600) >> 12);
    g = BACK[1] - (((RAMP[ib + 1] - g) * 600) >> 12);
    b = BACK[2] - (((RAMP[ib + 2] - b) * 600) >> 12);
  }
  display.setPixel(
    px,
    py,
    Math.min(255, (KB * tr + KF * ((r * tsh) >> 12)) >> 20),
    Math.min(255, (KB * tg + KF * ((g * tsh) >> 12)) >> 20),
    Math.min(255, (KB * tb + KF * ((b * tsh) >> 12)) >> 20),
  );
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  const np = Math.max(1, Math.min(NPL, (st.k2 + 2048) >> 12));
  const thMax = 2048 - Math.floor((st.k1 * 1300) / 4096); // 180 degrees pressed flat, 66 standing
  // the print
  // the turn read between the table's steps, so the print moves a little every step instead of a jump every six
  const pa = st.rot >> 8;
  const pf = st.rot & 255;
  PC = COS(pa) + (((COS(pa + 1) - COS(pa)) * pf) >> 8);
  PS = SIN[pa] + (((SIN[(pa + 1) & 4095] - SIN[pa]) * pf) >> 8);
  if (st.k4 !== LK4) buildPrint(st.k4);
  if (st.k3 !== LK3 || LKP !== LK4) buildLight(st.k3);
  const feed = st.feed;
  for (let i = 0; i < np; i++) {
    const p = st.ph[i];
    const e = (((p * p) >> 12) * (12288 - 2 * p)) >> 12;
    const th = (thMax * e) >> 12;
    const c = COS(th);
    const sn = SIN[th];
    const a = st.ang[i] >> 4;
    const af = st.ang[i] & 15;
    NX[i] = COS(a) + (((COS(a + 1) - COS(a)) * af) >> 4);
    NY[i] = SIN[a] + (((SIN[(a + 1) & 4095] - SIN[a]) * af) >> 4);
    OFF[i] = st.off[i];
    const w = st.w[i];
    const xe = (w * c) >> 14; // where the paper past the pleat starts, Q8 along the normal
    const ds = w - xe;
    RC[i] = c >= 512 || c <= -512 ? Math.trunc(268435456 / c) : 0;
    CN[i] = c < 0 ? -1 : 1;
    const h = (w * sn) >> 14;
    const ln = (LX * NX[i] + LY * NY[i]) >> 14;
    // the shadow under the fold's edge, Q8: the standing step's when the lamp is on its side, and a crease line a LED
    // or so wide, fainter on the far side, so a pleat pressed flat still shows where it folds
    const sw = ln > 0 ? Math.max(288, Math.trunc((h * ln) / LZ)) : 224;
    SF[i] = ln > 0 ? 1700 : 2900;
    const lm = (-sn * ln + c * LZ) >> 14;
    LM[i] = Math.max(600, Math.min(6000, Math.trunc((Math.abs(lm) * 4096) / LZ)));
    TX[i] = (ds * NX[i]) >> 6;
    TY[i] = (ds * NY[i]) >> 6;
    const lo = Math.min(0, xe);
    TH[i * 4 + 1] = Math.min(xe - sw, lo);
    TH[i * 4 + 2] = lo;
    TH[i * 4 + 3] = Math.max(0, xe) + 1;
  }
  for (let py = 0; py < H; py++) {
    // split the row at each pleat, last first
    let cur = RUN0;
    let nxt = RUN1;
    let n = 1;
    let nb = 0;
    cur[0] = 0;
    cur[1] = W;
    cur[2] = 0;
    cur[3] = 4096;
    cur[4] = 0;
    cur[5] = 0;
    cur[6] = 1;
    cur[7] = -2064384;
    cur[8] = (127 - 2 * py) * 32768;
    cur[9] = 65536;
    cur[10] = 0;
    cur[11] = -1;
    for (let k = np - 1; k >= 0; k--) {
      const nx = NX[k];
      const ny = NY[k];
      const off = OFF[k];
      const t1 = TH[k * 4 + 1];
      const t2 = TH[k * 4 + 2];
      const t3 = TH[k * 4 + 3];
      let m = 0;
      for (let i = 0; i < n; i++) {
        const o = i * RF;
        const x0 = cur[o];
        const x1 = cur[o + 1];
        const kind = cur[o + 2];
        const sgn = cur[o + 6];
        const dx = cur[o + 9];
        const dy = cur[o + 10];
        // the run's dot product with the normal at its first LED and its step, Q22
        const v0 = fdiv(cur[o + 7] * nx + cur[o + 8] * ny, 256);
        const dv = fdiv(dx * nx + dy * ny, 256);
        const full = m + 6 + (n - i - 1) > RMAX; // no room for a band's layers: the run only keeps the paper under
        const sa = (v0 >> 14) - off;
        const sb = ((v0 + (x1 - 1 - x0) * dv) >> 14) - off;
        const ra = sa < t1 ? 0 : sa < t2 ? 1 : sa < t3 ? 2 : 3;
        const rb = sb < t1 ? 0 : sb < t2 ? 1 : sb < t3 ? 2 : 3;
        let x = x0;
        let r = ra;
        while (true) {
          // where this side ends along the row
          let e = x1;
          if (r !== rb) {
            if (rb > r) {
              const t = r === 0 ? t1 : r === 1 ? t2 : t3;
              e = x0 - fdiv(v0 - (t + off) * 16384, dv);
            } else {
              const t = r === 1 ? t1 : r === 2 ? t2 : t3;
              e = x0 + fdiv((t + off) * 16384 - v0, dv) + 1;
            }
            if (e > x1) e = x1;
          }
          if (e > x) {
            const q = m * RF;
            for (let f = 0; f < RF; f++) nxt[q + f] = cur[o + f];
            nxt[q] = x;
            nxt[q + 1] = e;
            nxt[q + 7] += (x - x0) * dx;
            nxt[q + 8] += (x - x0) * dy;
            const kb = sgn > 0 ? 0 : 2; // the key of the paper under, as seen from the front
            let rr = r;
            if (rr === 2 && full) rr = 0;
            if (rr === 0) nxt[q + 4] = nxt[q + 4] * 3 + kb;
            else if (rr === 1) {
              nxt[q + 3] = (nxt[q + 3] * SF[k]) >> 12;
              nxt[q + 4] = nxt[q + 4] * 3 + kb;
            } else if (rr === 3) {
              nxt[q + 7] += TX[k];
              nxt[q + 8] += TY[k];
              nxt[q + 4] = nxt[q + 4] * 3 + 2 - kb;
            } else {
              if (kind === 0) {
                BL[nb * 2] = x;
                BL[nb * 2 + 1] = e;
                nxt[q + 11] = nb;
                nb++;
              }
              nxt[q + 2] = 1;
              const key = nxt[q + 4] * 3;
              let made = 0;
              if (CN[k] < 0) {
                // pressed past square: the paper under and the paper over lie across the whole band
                nxt[q + 4] = key + kb;
                m++;
                const q3 = m * RF;
                for (let f = 0; f < RF; f++) nxt[q3 + f] = nxt[q + f];
                nxt[q3 + 4] = key + 2 - kb;
                nxt[q3 + 7] += TX[k];
                nxt[q3 + 8] += TY[k];
                made = 2;
              }
              if (RC[k] !== 0) {
                // the swallowed strip: its point slides along the normal by s (2^14 / cos - 1), affine along the row
                const qm = made ? (m + 1) * RF : q;
                if (made) {
                  m++;
                  for (let f = 0; f < RF; f++) nxt[qm + f] = nxt[q + f];
                }
                const g = RC[k] - 16384;
                const s16 = (fdiv(nxt[qm + 7] * nx + nxt[qm + 8] * ny, 256) >> 6) - off * 256;
                const d16 = fdiv(s16 * g, 16384);
                const dd16 = fdiv(dv * g, 1048576);
                nxt[qm + 7] += fdiv(d16 * nx, 16384);
                nxt[qm + 8] += fdiv(d16 * ny, 16384);
                nxt[qm + 9] += fdiv(dd16 * nx, 16384);
                nxt[qm + 10] += fdiv(dd16 * ny, 16384);
                nxt[qm + 4] = key + 1;
                nxt[qm + 3] = (nxt[qm + 3] * LM[k]) >> 12;
                if (CN[k] < 0) {
                  nxt[qm + 5] ^= 1;
                  nxt[qm + 6] = -sgn;
                }
                made++;
              }
              if (made === 0) m--; // standing edge on: nothing there, the LEDs stay dark
            }
            m++;
            x = e;
          }
          if (x >= x1) break;
          r += rb > r ? 1 : -1;
        }
      }
      const t = cur;
      cur = nxt;
      nxt = t;
      n = m;
    }
    // which runs each band's stretch is made of
    for (let g = 0; g < nb; g++) {
      GN[g] = 0;
      GOK[g] = 1;
    }
    for (let i = 0; i < n; i++) {
      const o = i * RF;
      const g = cur[o + 11];
      if (g < 0) continue;
      if (GN[g] < 3) GIDX[g * 3 + GN[g]] = i;
      GN[g]++;
      if (cur[o] !== BL[g * 2] || cur[o + 1] !== BL[g * 2 + 1]) GOK[g] = 0;
    }
    // light the lone layers
    for (let i = 0; i < n; i++) {
      const o = i * RF;
      if (cur[o + 11] >= 0) continue;
      const x0 = cur[o];
      const x1 = cur[o + 1];
      const sh = cur[o + 3];
      const X = cur[o + 7];
      const Yp = cur[o + 8];
      const dx = cur[o + 9];
      const dy = cur[o + 10];
      // the print's two places, Q22
      let A = fdiv(X * PC + Yp * PS, 256);
      let B = fdiv(Yp * PC - X * PS, 256) + feed;
      const dA = fdiv(dx * PC + dy * PS, 256);
      const dB = fdiv(dy * PC - dx * PS, 256);
      if (sh === 4096) {
        for (let px = x0; px < x1; px++) {
          const ia = ((A >> 20) & 255) * 3;
          const ib = ((B >> 20) & 511) * 3;
          display.setPixel(px, py, (LK[ia] * LB[ib]) >> 20, (LK[ia + 1] * LB[ib + 1]) >> 20, (LK[ia + 2] * LB[ib + 2]) >> 20);
          A += dA;
          B += dB;
        }
      } else {
        for (let px = x0; px < x1; px++) {
          const ia = ((A >> 20) & 255) * 3;
          const ib = ((B >> 20) & 511) * 3;
          const r = (KB * ((LT[ia] * LB[ib]) >> 12) + KF * ((((LA[ia] * LB[ib]) >> 12) * sh) >> 12)) >> 20;
          const g = (KB * ((LT[ia + 1] * LB[ib + 1]) >> 12) + KF * ((((LA[ia + 1] * LB[ib + 1]) >> 12) * sh) >> 12)) >> 20;
          const b = (KB * ((LT[ia + 2] * LB[ib + 2]) >> 12) + KF * ((((LA[ia + 2] * LB[ib + 2]) >> 12) * sh) >> 12)) >> 20;
          display.setPixel(px, py, r, g, b);
          A += dA;
          B += dB;
        }
      }
    }
    // light the bands
    for (let g = 0; g < nb; g++) {
      const gx0 = BL[g * 2];
      const gx1 = BL[g * 2 + 1];
      if (GOK[g] && GN[g] <= 3) {
        const L = GN[g];
        if (L === 0) {
          for (let px = gx0; px < gx1; px++) display.setPixel(px, py, 0, 0, 0);
          continue;
        }
        let jt = 0;
        let kt = -1;
        for (let j = 0; j < L; j++) {
          const o = GIDX[g * 3 + j] * RF;
          const X = cur[o + 7];
          const Yp = cur[o + 8];
          GA[j] = fdiv(X * PC + Yp * PS, 256);
          GB[j] = fdiv(Yp * PC - X * PS, 256) + feed;
          GDA[j] = fdiv(cur[o + 9] * PC + cur[o + 10] * PS, 256);
          GDB[j] = fdiv(cur[o + 10] * PC - cur[o + 9] * PS, 256);
          if (cur[o + 4] > kt) {
            kt = cur[o + 4];
            jt = j;
          }
        }
        const ot = GIDX[g * 3 + jt] * RF;
        const par = cur[ot + 5];
        const tsh = cur[ot + 3];
        for (let px = gx0; px < gx1; px++) {
          let tr = 4096;
          let tg = 4096;
          let tb = 4096;
          let fa = 0;
          let fb = 0;
          for (let j = 0; j < L; j++) {
            const ia = ((GA[j] >> 20) & 255) * 3;
            const ib = ((GB[j] >> 20) & 511) * 3;
            tr = (tr * ((LT[ia] * LB[ib]) >> 12)) >> 12;
            tg = (tg * ((LT[ia + 1] * LB[ib + 1]) >> 12)) >> 12;
            tb = (tb * ((LT[ia + 2] * LB[ib + 2]) >> 12)) >> 12;
            if (j === jt) {
              fa = ia;
              fb = ib;
            }
            GA[j] += GDA[j];
            GB[j] += GDB[j];
          }
          lightTop(display, px, py, tr, tg, tb, fa, fb, par, tsh);
        }
        continue;
      }
      // cut by a lower pleat: gather layer by layer
      for (let px = gx0; px < gx1; px++) {
        QTR[px] = 4096;
        QTG[px] = 4096;
        QTB[px] = 4096;
        QKEY[px] = -1;
      }
      for (let i = 0; i < n; i++) {
        const o = i * RF;
        if (cur[o + 11] !== g) continue;
        const sh = cur[o + 3];
        const key = cur[o + 4];
        const par = cur[o + 5];
        const X = cur[o + 7];
        const Yp = cur[o + 8];
        let A = fdiv(X * PC + Yp * PS, 256);
        let B = fdiv(Yp * PC - X * PS, 256) + feed;
        const dA = fdiv(cur[o + 9] * PC + cur[o + 10] * PS, 256);
        const dB = fdiv(cur[o + 10] * PC - cur[o + 9] * PS, 256);
        for (let px = cur[o]; px < cur[o + 1]; px++) {
          const ia = ((A >> 20) & 255) * 3;
          const ib = ((B >> 20) & 511) * 3;
          QTR[px] = (QTR[px] * ((LT[ia] * LB[ib]) >> 12)) >> 12;
          QTG[px] = (QTG[px] * ((LT[ia + 1] * LB[ib + 1]) >> 12)) >> 12;
          QTB[px] = (QTB[px] * ((LT[ia + 2] * LB[ib + 2]) >> 12)) >> 12;
          if (key > QKEY[px]) {
            QKEY[px] = key;
            QIA[px] = ia;
            QIB[px] = ib;
            QPAR[px] = par;
            QSH[px] = sh;
          }
          A += dA;
          B += dB;
        }
      }
      for (let px = gx0; px < gx1; px++) {
        if (QKEY[px] < 0) display.setPixel(px, py, 0, 0, 0);
        else lightTop(display, px, py, QTR[px], QTG[px], QTB[px], QIA[px], QIB[px], QPAR[px], QSH[px]);
      }
    }
  }
}
