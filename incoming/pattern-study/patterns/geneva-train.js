// ===== Patternflow pattern =====
// Title:   Geneva Train
// Family:  geneva
// Idea:    A chain of enamel Geneva drives hangs down the panel in a zigzag, every cross sharing its shaft with the next stage's driver wheel, so the pin that never stops turning at the top makes one cross jump a slot, that jump turns the next driver, and each lower stage clicks less often, the lock arc of every driver holding its cross dead still between clicks.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Geneva drive, the Maltese cross stop work (Swiss watchmaking in the 19th century, then the film projector; years from memory); the chained stages, the stepping tables and the enamel drawing original, pattern round 340
// Round:   340
// ===============================
// @matrix 64x128
// @knobs Slots=3..8, Pins=1..3, Stages=2..6, Lock=0..1
//
// Knob 1: Slots. How many slots the top cross has, 3 to 8 (a three-armed triangle of a cross at the opening, a toothed wheel at 8). Each stage below takes a different count from the same run of six (the opening gives 3, 5, 7, 4, 6, 8), so the crosses never divide into one another and a bigger first count turns the whole chain into other shapes: a 3-slot cross is small with a big driver beside it, an 8-slot cross is nearly a full disc with a small driver.
// Knob 2: Pins. How many pins each driver carries, 1 to 3, so how many clicks a turn makes: one pin gives one jump and a long rest, three give a near-constant tumble. The stages take 1, 2 and 3 pins in turn from this value, and a pin count the cross has no room for falls back to two (three pins on a 3, 6, 7 or 8 slot cross would leave it no rest between clicks). A lone pin is fat and three are thin, and the slots are cut to fit. Every pin also adds a fifth of the pin's orbit to the locking disc, so more pins mean a fatter driver and a deeper scallop in the cross.
// Knob 3: Stages. How many driver and cross pairs are chained, 2 at the opening up to 6. Fewer stages mean larger wheels (36 LED between axes at 2 stages, 22 at 6), so the chain always fills the 128 rows; each stage below turns more slowly, by pins over slots.
// Knob 4: Lock. How big the locking disc is. At 0 it is a fifth of the pin's orbit for each pin, a small hub with long crank arms and a cross that is a plain slotted disc; each of the twelve steps adds a bit more, up to 96 percent of the orbit, where the dark lock band is over a third of the disc wide and the cross bites deep scallops between its slots and becomes the Maltese cross. Each step rebuilds the wheels.
//
// The picture. Cream, mustard, coral, deep navy and teal enamel wheels on warm grey plates with thin shadows (light from the top left). Each driver is a solid disc with a darker lock band at its rim, a notch where the cross passes, crank arms to bright pins and a coloured wedge that shows its angle; each cross is a slotted disc with one blade in a second enamel. Every axis moves round a ring of the five enamels, one turn in 307 seconds, and a wheel that turns takes on more colour as it goes (a turn of the top driver is a ring in 142 seconds), so the top wheels change in seconds and the bottom ones in minutes. The grey ground is twenty plates whose tone and tint breathe on eight clocks of 31 to 91 seconds, between seams that wander on seven more.
//
// The mechanism is exact. A pin of radius a*sin(pi/N) on a driver whose axis is a away enters a slot of an N-slot cross at a right angle, drives it by 2*pi/N while the driver turns pi - 2*pi/N, and the cross angle in between is atan2(l sin t, 1 - l cos t) with l = sin(pi/N), baked into a table. The driver's lock arc is a circle of radius L round its axis and the cross carries the same circle cut between its slots. The top driver turns at about 0.9 turn a second, its speed swinging on two slow sines (37 s and 89 s). Each later driver is the previous cross, so it runs by the stepping and has the opposite sense. The chain is stepped in 1 ms slices so a fast stage cannot step over a pin window. One thing is not exact: each later driver creeps round its shaft, one turn in 120 to 215 seconds, so the pins meet the cross at a different place every pass and the train never comes back to a state it has been in.
//
// The device twin, geneva-train.h, draws the same frames: tables built at load, everything per LED is integer, each wheel is a table of (radius, folded angle) classes baked when a knob changes, and the drawing is one pass over precut runs of the rows.

const W = 64;
const H = 128;
const UQ = 64;
const MAXSEG = 22;
const TEXCAP = 26 * 1024;
const SUB_US = 1000;
const SHX = 2;
const SHY = 3;

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// angle (Q16 turns) and rounded radius of an offset in the first quadrant, indexed by (|dy| << 6) + |dx|
const ANGQ = new Uint16Array(4096);
const RADQ = new Uint8Array(4096);
for (let ay = 0; ay < 64; ay++)
  for (let ax = 0; ax < 64; ax++) {
    ANGQ[(ay << 6) + ax] = Math.round((Math.atan2(ay, ax) / (2 * Math.PI)) * 65536);
    RADQ[(ay << 6) + ax] = Math.round(Math.sqrt(ax * ax + ay * ay));
  }

// folded angle: for c-fold symmetry, the distance of each of 1024 angle bins from the nearest axis of the fold, 0..63 across the half sector
const FOLD = new Uint8Array(8 * 1024);
for (let c = 1; c <= 8; c++)
  for (let i = 0; i < 1024; i++) {
    const s = (((i << 6) + 32) * c) & 0xffff;
    const d = s < 32768 ? s : 65536 - s;
    const u = d >> 9;
    FOLD[(c - 1) * 1024 + i] = u > 63 ? 63 : u;
  }

// the stepping: how far through its 2*pi/N the cross is (0..65535) when the pin stands at angle t from the line of centres, 257 samples across the engagement
const FTAB = new Uint16Array(6 * 257);
const STEPQ = new Int32Array(9);
const IDXN = new Int32Array(9);
const TH0 = new Int32Array(9);
for (let N = 3; N <= 8; N++) {
  const beta = Math.PI / N;
  const lam = Math.sin(beta);
  const th0 = Math.PI / 2 - beta;
  for (let k = 0; k <= 256; k++) {
    const th = -th0 + (2 * th0 * k) / 256;
    const phi = Math.atan2(lam * Math.sin(th), 1 - lam * Math.cos(th));
    let f = (phi + beta) / (2 * beta);
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    FTAB[(N - 3) * 257 + k] = Math.round(f * 65535);
  }
  STEPQ[N] = (65536 / N) | 0;
  TH0[N] = 16384 - ((32768 / N) | 0);
  IDXN[N] = (268435456 / (2 * TH0[N])) | 0;
}

// the enamel ring: cream, mustard, coral, navy, teal, each held for a while and blended into the next
const RING = new Uint8Array(256 * 3);
{
  const ENA = [
    [240, 228, 198],
    [226, 168, 36],
    [236, 98, 78],
    [34, 62, 136],
    [24, 160, 150],
  ];
  for (let s = 0; s < 256; s++) {
    const pos = s * 5;
    const seg = pos >> 8;
    const fr = pos & 255;
    let w = ((fr - 30) * 255) / 190;
    w = w < 0 ? 0 : w > 255 ? 255 : w | 0;
    w = (w * w * (765 - 2 * w)) >> 16;
    const A = ENA[seg], B = ENA[(seg + 1) % 5];
    for (let c = 0; c < 3; c++) RING[s * 3 + c] = A[c] + (((B[c] - A[c]) * w) >> 8);
  }
}

const EDGE = [30, 30, 58];
const SEQN = [0, 2, 4, 1, 3, 5];
const SEQP = [0, 1, 2, 0, 1, 2];
const PMAX = [0, 0, 0, 2, 3, 3, 2, 2, 2];
const ATAB = [0, 0, 36, 32, 28, 25, 22];
// clocks (microsecond multipliers): colour drift per axis, plate seams, plate tones
const KCOL = [14, 14, 14, 14, 14, 14, 14];
const KSEAM = [37, 43, 47, 53, 59, 61, 67];
const KTONE = [140, 118, 97, 83, 71, 61, 53, 47];
const CELLTONE = [14, -6, 10, -12, 4, -10, 12, 2, -14, 8, 6, -4, -12, 12, -8, 10, 0, -10, 14, -2];
const OFFS = [0, 5000, 21000, 43000, 12000, 33000, 51000];
// how fast each later driver creeps round its shaft (microsecond multipliers, 14 is one turn in 307 s)
const KOFF = [0, 20, 23, 26, 29, 32, 35];
const INITCOL = [0, 0, 0, 0, 0, 0, 0];

function isqrt(v) {
  let r = 0;
  let b = 1 << 30;
  while (b > v) b >>= 2;
  while (b !== 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function newState() {
  return {
    key: -1, n: 0, acc: 0,
    A0: 0x2b3c4d5e, w1: 0x13579bdf, w2: 0x2468ace0,
    offT: new Uint32Array(7), colA: new Uint32Array(7), colT: new Uint32Array(7), seamT: new Uint32Array(7), toneT: new Uint32Array(8),
    N: new Int32Array(6), P: new Int32Array(6), step: new Int32Array(6), inside: new Uint8Array(6), engPin: new Int32Array(6),
    gam: new Int32Array(6), th0: new Int32Array(6), bb: new Int32Array(6), off: new Int32Array(7),
    po: new Int32Array(18),
    drv: new Int32Array(6), crs: new Int32Array(6), prevB: new Int32Array(7),
    px: new Int32Array(7), py: new Int32Array(7),
    rw: new Int32Array(12), shr: new Int32Array(12), cx: new Int32Array(12), cy: new Int32Array(12), kind: new Uint8Array(12), to: new Int32Array(12), fb: new Int32Array(12),
    mkw: new Int32Array(12), mk0: new Int32Array(12), mkr: new Int32Array(12), rot: new Int32Array(12),
    tex: new Uint8Array(TEXCAP), shz: new Uint8Array(W * H),
    runs: new Uint8Array(H * MAXSEG * 5), rcnt: new Uint8Array(H),
    pal: new Uint8Array(12 * 24), pl: new Uint8Array(30 * 3), xband: new Uint8Array(W), yband: new Uint8Array(H),
  };
}

// ---- the wheels' tables: (radius in LED, folded angle) -> class ----
// classes: 0 none, 1 body, 2 edge, 3 hub, 4 lock arc, 5 pin, 6 marker, 7 pin rim
function texCross(st, w, to, rw, N, a, rho, rc, L, sw) {
  const tex = st.tex;
  const beta = (32768 / N) | 0;
  const idxb = 512 / N | 0;
  const sinb = SIN[idxb], cosb = SIN[(idxb + 256) & 1023];
  const din = a - rho;
  const LL = L * L, L1 = (L + 16) * (L + 16);
  for (let r = 0; r <= rw; r++) {
    const rq = r << 4;
    for (let uq = 0; uq < UQ; uq++) {
      const u16 = ((2 * uq + 1) * beta / 128) | 0;
      const iu = u16 >> 6;
      const su = SIN[iu], cu = SIN[(iu + 256) & 1023];
      const lat = (rq * su) >> 14, ax = (rq * cu) >> 14;
      let cls;
      if (rq <= 40) cls = 3;
      else if (rq > rc) cls = 0;
      else if (lat < sw && ax >= din) cls = 0;
      else {
        const cbm = (cosb * cu + sinb * su) >> 14;
        const m = (rq * cbm) >> 14;
        const d2 = rq * rq + a * a - 2 * m * a;
        if (d2 < LL) cls = 0;
        else if (rq > rc - 16 || (lat < sw + 16 && ax >= din - 16) || d2 < L1) cls = 2;
        else cls = 1;
      }
      tex[to + (r << 6) + uq] = cls;
    }
  }
}

function texDriver(st, to, rw, P, rho, L, pr, ringT, thn, bite) {
  const tex = st.tex;
  const bd = (32768 / P) | 0;
  const pp = pr * pr, pq = (pr + 16) * (pr + 16);
  const rr = rho * rho;
  for (let r = 0; r <= rw; r++) {
    const rq = r << 4;
    for (let uq = 0; uq < UQ; uq++) {
      const u16 = ((2 * uq + 1) * bd / 128) | 0;
      const iu = u16 >> 6;
      const su = SIN[iu], cu = SIN[(iu + 256) & 1023];
      const m = (rq * cu) >> 14;
      const lat = (rq * su) >> 14;
      const d2 = rq * rq + rr - 2 * m * rho;
      let cls = 0;
      if (rq <= 40) cls = 3;
      else if (d2 < pp) cls = 5;
      else if (d2 < pq) cls = 7;
      else if (lat < 44 && m >= 0 && m <= rho && rq > bite) cls = 4;
      else if (rq <= L) {
        if (u16 > thn) cls = rq > L - ringT ? 4 : 1;
        else cls = rq <= bite ? 1 : 0;
      }
      tex[to + (r << 6) + uq] = cls;
    }
  }
}

function build(st, n0, p0, n, lq, key) {
  const keepN = st.n === n;
  st.n = n;
  st.key = key;
  const an = ATAB[n];
  const dx = (an * 5267 + 4096) >> 13;
  const dy = (an * 6275 + 4096) >> 13;
  const xl = 32 - (dx >> 1);
  const y0 = 64 - ((n * dy) >> 1);
  for (let i = 0; i <= n; i++) {
    st.px[i] = i & 1 ? xl + dx : xl;
    st.py[i] = y0 + i * dy;
  }
  const a = isqrt((dx * dx + dy * dy) << 8);
  const gE = ANGQ[(dy << 6) + dx];
  const gO = 32768 - gE;
  const coefB = (520 * lq / 11) | 0;
  let to = 0;
  for (let s = 0; s < n; s++) {
    const N = 3 + ((n0 - 3 + SEQN[s]) % 6);
    let P = 1 + ((p0 - 1 + SEQP[s]) % 3);
    if (P > PMAX[N]) P = PMAX[N];
    if (!keepN || st.N[s] !== N) st.step[s] = (2 * s + 1) % N;
    st.N[s] = N;
    st.P[s] = P;
    st.gam[s] = s & 1 ? gO : gE;
    st.th0[s] = TH0[N];
    const beta = (32768 / N) | 0;
    st.bb[s] = (st.gam[s] + 32768 + beta) & 0xffff;
    for (let j = 0; j < P; j++) st.po[s * 3 + j] = ((j * 65536) / P) | 0;
    const idxb = (512 / N) | 0;
    const sinb = SIN[idxb], cosb = SIN[(idxb + 256) & 1023];
    const rho = (a * sinb) >> 14;
    let rc = ((a * cosb) >> 14) + 24;
    if (rc > a - 56) rc = a - 56;
    if (rc > ((a * 840) >> 10)) rc = (a * 840) >> 10;
    let pr = (a * (P === 1 ? 14 : P === 2 ? 9 : 6)) >> 7;
    if (pr < 24) pr = 24;
    const sw = pr + 14;
    const coef = coefB + 220 * P > 985 ? 985 : coefB + 220 * P;
    const L = (rho * coef) >> 10;
    const ringT = Math.max(32, (L * 6) >> 4);
    const bite = 56;
    const thn0 = TH0[N] + 900;
    const thn1 = ((32768 / P) | 0) - 700;
    const thn = thn0 < thn1 ? thn0 : thn1;
    // wheels: driver at axis s (z = 2s), the cross above it at axis s+1 (z = 2s + 1)
    const wd = 2 * s, wc = 2 * s + 1;
    st.cx[wc] = st.px[s + 1]; st.cy[wc] = st.py[s + 1]; st.kind[wc] = 0;
    st.cx[wd] = st.px[s]; st.cy[wd] = st.py[s]; st.kind[wd] = 1;
    let rwc = ((rc + 15) >> 4) + 1;
    let rwd = (((rho + pr + 20 > L + 24 ? rho + pr + 20 : L + 24) + 15) >> 4) + 1;
    if (rwc > 62) rwc = 62;
    if (rwd > 62) rwd = 62;
    st.rw[wc] = rwc; st.rw[wd] = rwd;
    st.shr[wc] = rwc - 1; st.shr[wd] = (L >> 4) + 1;
    st.to[wc] = to; st.fb[wc] = (N - 1) * 1024;
    texCross(st, wc, to, rwc, N, a, rho, rc, L, sw);
    to += (rwc + 1) << 6;
    st.to[wd] = to; st.fb[wd] = (P - 1) * 1024;
    texDriver(st, to, rwd, P, rho, L, pr, ringT, thn, bite);
    to += (rwd + 1) << 6;
    // markers: one blade of the cross, a wedge on the driver between its first two pins
    st.mkw[wc] = STEPQ[N]; st.mk0[wc] = 0; st.mkr[wc] = ((rc >> 4) * 8) >> 4;
    st.mkw[wd] = 22000; st.mk0[wd] = ((32768 / P) | 0) - 11000;
    const wr = (L * 12) >> 8;
    st.mkr[wd] = wr < 6 ? 6 : wr;
  }
  // states that depend on where the pins stand: mark which stages are engaged without stepping any
  seed(st);
  // shadows: every cross throws a disc, offset down and to the right, over everything below it
  st.shz.fill(0);
  for (let w = 0; w < 2 * n; w++) {
    const rcq = st.shr[w];
    const cx = st.cx[w] + SHX, cy = st.cy[w] + SHY;
    const rr = (rcq * rcq);
    for (let y = Math.max(0, cy - rcq); y <= Math.min(H - 1, cy + rcq); y++)
      for (let x = Math.max(0, cx - rcq); x <= Math.min(W - 1, cx + rcq); x++) {
        const ddx = x - cx, ddy = y - cy;
        const ex = x - st.cx[w], ey = y - st.cy[w];
        if (ddx * ddx + ddy * ddy <= rr && ex * ex + ey * ey > rr && st.shz[y * W + x] < w + 1) st.shz[y * W + x] = w + 1;
      }
  }
  // runs: each row cut where a wheel's disc starts or ends, the top three wheels of every piece
  const nw = 2 * n;
  const lo = new Int32Array(12), hi = new Int32Array(12), on = new Uint8Array(12);
  const bp = new Int32Array(30);
  for (let y = 0; y < H; y++) {
    let nb = 0;
    bp[nb++] = 0;
    bp[nb++] = W;
    for (let w = 0; w < nw; w++) {
      on[w] = 0;
      const ddy = y - st.cy[w];
      const r = st.rw[w];
      const ay = ddy < 0 ? -ddy : ddy;
      if (ay > r) continue;
      const hw = isqrt(r * r - ay * ay);
      const x0 = st.cx[w] - hw < 0 ? 0 : st.cx[w] - hw;
      const x1 = st.cx[w] + hw > W - 1 ? W - 1 : st.cx[w] + hw;
      if (x0 > x1) continue;
      on[w] = 1; lo[w] = x0; hi[w] = x1;
      bp[nb++] = x0;
      bp[nb++] = x1 + 1;
    }
    // sort the breakpoints
    for (let i = 1; i < nb; i++) {
      const v = bp[i];
      let j = i - 1;
      while (j >= 0 && bp[j] > v) { bp[j + 1] = bp[j]; j--; }
      bp[j + 1] = v;
    }
    let cnt = 0;
    let ro = y * MAXSEG * 5;
    let prev1 = 255, prev2 = 255, prev3 = 255;
    for (let k = 0; k + 1 < nb; k++) {
      const b0 = bp[k], b1 = bp[k + 1];
      if (b1 <= b0) continue;
      let t1 = 255, t2 = 255, t3 = 255, c = 0;
      for (let w = nw - 1; w >= 0 && c < 3; w--) {
        if (on[w] && lo[w] <= b0 && hi[w] >= b0) {
          if (c === 0) t1 = w; else if (c === 1) t2 = w; else t3 = w;
          c++;
        }
      }
      if (cnt > 0 && prev1 === t1 && prev2 === t2 && prev3 === t3) {
        st.runs[ro - 4] = b1 - 1;
        continue;
      }
      if (cnt >= MAXSEG) { st.runs[ro - 4] = b1 - 1; continue; }
      st.runs[ro] = b0; st.runs[ro + 1] = b1 - 1; st.runs[ro + 2] = t1; st.runs[ro + 3] = t2; st.runs[ro + 4] = t3;
      ro += 5; cnt++;
      prev1 = t1; prev2 = t2; prev3 = t3;
    }
    st.rcnt[y] = cnt;
  }
}

// one slice of the mechanism. events: false only when seeding the engagement flags.
function slice(st, events) {
  const n = st.n;
  let a = st.A0 >>> 16;
  for (let s = 0; s < n; s++) {
    st.drv[s] = a;
    const N = st.N[s], P = st.P[s], sg = s & 1 ? -1 : 1, th0 = st.th0[s];
    let eng = -1, pp = 0;
    for (let j = 0; j < P; j++) {
      const d = ((((a + st.po[s * 3 + j] - st.gam[s]) & 0xffff) + 32768) & 0xffff) - 32768;
      const p = sg * d;
      if (p > -th0 && p < th0) { eng = j; pp = p; break; }
    }
    if (events) {
      if (st.inside[s] && eng < 0) {
        const j = st.engPin[s];
        const d = ((((a + st.po[s * 3 + j] - st.gam[s]) & 0xffff) + 32768) & 0xffff) - 32768;
        if (sg * d > 0) st.step[s] = (st.step[s] + 1) % N;
      } else if (!st.inside[s] && eng >= 0 && pp > 0) {
        st.step[s] = (st.step[s] + N - 1) % N;
      }
    }
    st.inside[s] = eng >= 0 ? 1 : 0;
    if (eng >= 0) st.engPin[s] = eng;
    let ang = st.bb[s] - sg * ((st.step[s] * 65536 / N) | 0);
    if (eng >= 0) {
      const pos = (pp + th0) * IDXN[N];
      let i = pos >> 20, fr = (pos >> 12) & 255;
      if (i >= 256) { i = 255; fr = 255; }
      const t0 = FTAB[(N - 3) * 257 + i], t1 = FTAB[(N - 3) * 257 + i + 1];
      const f = t0 + (((t1 - t0) * fr) >> 8);
      ang -= sg * ((f * STEPQ[N]) >> 16);
    }
    const B = ang & 0xffff;
    st.crs[s] = B;
    if (events) {
      const dB = ((B - st.prevB[s + 1] + 32768) & 0xffff) - 32768;
      st.colA[s + 1] = (st.colA[s + 1] + (dB < 0 ? -dB : dB) * 512) >>> 0;
    }
    st.prevB[s + 1] = B;
    a = (B + st.off[s + 1]) & 0xffff;
  }
}

function seed(st) {
  slice(st, false);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 2, 2, 0.06];
  let n0 = Math.floor(kv[0] + 0.5);
  n0 = n0 < 3 ? 3 : n0 > 8 ? 8 : n0;
  let p0 = Math.floor(kv[1] + 0.5);
  p0 = p0 < 1 ? 1 : p0 > 3 ? 3 : p0;
  let ns = Math.floor(kv[2] + 0.5);
  ns = ns < 2 ? 2 : ns > 6 ? 6 : ns;
  let lq = Math.floor(kv[3] * 11 + 0.5);
  lq = lq < 0 ? 0 : lq > 11 ? 11 : lq;
  const key = n0 | (p0 << 4) | (ns << 8) | (lq << 12);
  if (key !== st.key) {
    const first = st.n === 0;
    build(st, n0, p0, ns, lq, key);
    if (first) {
      for (let j = 0; j < 7; j++) { st.offT[j] = OFFS[j] * 65536; st.colT[j] = INITCOL[j]; st.seamT[j] = INITCOL[6 - j] ^ 0x5a5a5a5a; }
      for (let j = 0; j < 8; j++) st.toneT[j] = 0x10000000 * j;
    }
  }

  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 250000 ? 250000 : us;
  st.w1 = (st.w1 + Math.imul(us, 116)) >>> 0;
  st.w2 = (st.w2 + Math.imul(us, 48)) >>> 0;
  for (let j = 0; j < 7; j++) {
    st.colT[j] = (st.colT[j] + Math.imul(us, KCOL[j])) >>> 0;
    st.seamT[j] = (st.seamT[j] + Math.imul(us, KSEAM[j])) >>> 0;
    st.offT[j] = (st.offT[j] + Math.imul(us, KOFF[j])) >>> 0;
    st.off[j] = st.offT[j] >>> 16;
  }
  for (let j = 0; j < 8; j++) st.toneT[j] = (st.toneT[j] + Math.imul(us, KTONE[j])) >>> 0;
  const mult = 1024 + ((350 * SIN[st.w1 >>> 22]) >> 14) + ((150 * SIN[st.w2 >>> 22]) >> 14);
  const inc = 3774 * mult;
  st.acc += us;
  while (st.acc >= SUB_US) {
    st.acc -= SUB_US;
    st.A0 = (st.A0 + inc) >>> 0;
    st.colA[0] = (st.colA[0] + (inc >>> 16) * 512) >>> 0;
    slice(st, true);
  }
}

// this frame's colours: a palette of eight classes for every wheel, the plates, the seams
function frame(st) {
  const n = st.n;
  for (let w = 0; w < 2 * n; w++) {
    const s = w >> 1, drv = (w & 1) ^ 1;
    const ax = drv ? s : s + 1;
    const ri = (((st.colA[ax] + st.colT[ax]) >>> 24) + ax * 102) & 255;
    const bi = drv ? (ri + 90) & 255 : ri;
    const mi = drv ? (ri + 210) & 255 : (ri + 150) & 255;
    const o = w * 24;
    for (let c = 0; c < 3; c++) {
      const v = RING[bi * 3 + c], m = RING[mi * 3 + c];
      st.pal[o + 3 + c] = v;
      st.pal[o + 6 + c] = EDGE[c];
      st.pal[o + 9 + c] = (v * 100) >> 8;
      st.pal[o + 12 + c] = (v * 140) >> 8;
      st.pal[o + 18 + c] = m;
    }
    st.pal[o + 15] = 255; st.pal[o + 16] = 246; st.pal[o + 17] = 220;
    st.pal[o + 21] = 52; st.pal[o + 22] = 36; st.pal[o + 23] = 30;
    st.rot[w] = drv ? st.drv[s] : st.crs[s];
  }
  // plates: columns cut at three seams, rows at four, a seam line one LED wide
  const xs = [14, 31, 49], ys = [22, 49, 80, 106];
  for (let k = 0; k < 3; k++) xs[k] += (8 * SIN[st.seamT[k] >>> 22]) >> 14;
  for (let k = 0; k < 4; k++) ys[k] += (11 * SIN[st.seamT[3 + k] >>> 22]) >> 14;
  for (let x = 0; x < W; x++) {
    let cb = x < xs[0] ? 0 : x < xs[1] ? 1 : x < xs[2] ? 2 : 3;
    if (x === xs[0] || x === xs[1] || x === xs[2]) cb = 4;
    st.xband[x] = cb;
  }
  for (let y = 0; y < H; y++) {
    let rb = y < ys[0] ? 0 : y < ys[1] ? 1 : y < ys[2] ? 2 : y < ys[3] ? 3 : 4;
    if (y === ys[0] || y === ys[1] || y === ys[2] || y === ys[3]) rb = 5;
    st.yband[y] = rb * 5;
  }
  for (let rb = 0; rb < 6; rb++)
    for (let cb = 0; cb < 5; cb++) {
      const o = (rb * 5 + cb) * 3;
      if (rb === 5 || cb === 4) {
        st.pl[o] = 96; st.pl[o + 1] = 90; st.pl[o + 2] = 80;
      } else {
        const ci = rb * 4 + cb;
        const t = 226 + CELLTONE[ci] + ((40 * (SIN[st.toneT[ci & 7] >>> 22] + SIN[st.toneT[(ci * 3 + 2) & 7] >>> 22])) >> 15);
        const tint = (22 * SIN[st.toneT[(ci * 5 + 1) & 7] >>> 22]) >> 14;
        st.pl[o] = ((152 + tint) * t) >> 8; st.pl[o + 1] = (148 * t) >> 8; st.pl[o + 2] = ((138 - tint) * t) >> 8;
      }
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  frame(st);
  const runs = st.runs, rcnt = st.rcnt, tex = st.tex, pal = st.pal, cxs = st.cx, cys = st.cy;
  const rot = st.rot, to = st.to, fb = st.fb, kind = st.kind, mkw = st.mkw, mk0 = st.mk0, mkr = st.mkr;
  const pl = st.pl, xband = st.xband, shz = st.shz;
  for (let y = 0; y < H; y++) {
    const yb = st.yband[y];
    const nseg = rcnt[y];
    let ro = y * MAXSEG * 5;
    for (let sg = 0; sg < nseg; sg++, ro += 5) {
      const x1 = runs[ro + 1];
      for (let x = runs[ro]; x <= x1; x++) {
        let zv = -1, pi = 0;
        for (let k = 0; k < 3; k++) {
          const w = runs[ro + 2 + k];
          if (w === 255) break;
          const dx = x - cxs[w], dy = y - cys[w];
          const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
          const idx = (ay << 6) + ax;
          let ang = ANGQ[idx];
          ang = dx >= 0 ? (dy >= 0 ? ang : 65536 - ang) : dy >= 0 ? 32768 - ang : 32768 + ang;
          const local = (ang - rot[w]) & 0xffff;
          const rad = RADQ[idx];
          let c = tex[to[w] + (rad << 6) + FOLD[fb[w] + (local >> 6)]];
          if (kind[w] === 0) {
            if (c === 1 && local < mkw[w] && rad >= mkr[w]) c = 6;
          } else if (c === 1 && rad <= mkr[w] && rad >= 4 && ((local - mk0[w]) & 0xffff) < mkw[w]) c = 6;
          if (c !== 0) { zv = w; pi = w * 24 + c * 3; break; }
        }
        let r, g, b;
        if (zv < 0) {
          const o = (yb + xband[x]) * 3;
          r = pl[o]; g = pl[o + 1]; b = pl[o + 2];
        } else {
          r = pal[pi]; g = pal[pi + 1]; b = pal[pi + 2];
        }
        if (shz[y * W + x] > zv + 1) { r = (r * 200) >> 8; g = (g * 200) >> 8; b = (b * 200) >> 8; }
        display.setPixel(x, y, r, g, b);
      }
    }
  }
}
