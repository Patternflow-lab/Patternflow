// ===== Patternflow pattern =====
// Title:   Dewetting
// Family:  dewet
// Idea:    A film of oil too thin to hold itself together is drawn up a dark glass plate and pulls itself apart as it rises: holes open where dust sits and grow, each pushing the oil it clears into a rim, the rims meet in a net of ridges and the ridges break into rows of drops, every part painted in the interference colour of its own thickness, so fresh film climbs in smooth bands at the bottom while the top is a scatter of ringed beads on black.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 566; the dewetting of thin liquid films (Gunter Reiter, 1992): holes nucleate, grow behind a rim of the liquid they clear, meet in a polygon network of ridges, and the ridges decay into drops by the Rayleigh-Plateau instability
// Round:   566
// ===============================
// @matrix 64x128
// @knobs Film=-1..1, Dust=0..4, Draw=-1..1, Slip=-1..1
//
// Knob 1: Film. How thick the film is laid.
// Knob 2: Dust. How many specks of dust sit on the plate.
// Knob 3: Draw. How fast the plate is drawn up.
// Knob 4: Slip. How freely the oil slides on the glass.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 1200; // ticks run before the first frame
const NH = 256; // hole slots, a ring
const NR = 512; // plate rows remembered, a ring
const INF = 0x3fffffff;
const NONE = 0xffff;
const ND = 320; // drops drawn in a frame at most

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// 256 times two to the power x / 256, for x from -512 to 512
const P2 = [64, 70, 76, 83, 91, 99, 108, 117, 128, 140, 152, 166, 181, 197, 215, 235, 256, 279, 304, 332, 362, 395, 431, 470, 512, 558, 609, 664, 724, 790, 861, 939, 1024];
function pow2(x) {
  let e = x + 512;
  e = e < 0 ? 0 : e > 1024 ? 1024 : e;
  const i = e >> 5, f = e & 31;
  return i >= 32 ? P2[32] : P2[i] + (((P2[i + 1] - P2[i]) * f) >> 5);
}
// sqrt of a radius in sixteenths of an LED, in sixteenths of sqrt(LED)
const SQR = new Int32Array(1024);
for (let r = 0; r < 1024; r++) SQR[r] = isqrt(r * 16);

// The colour light reflected from a film takes from its thickness: eleven wavelengths, each
// reflected as sin squared of pi times the optical path 2 n h over the wavelength, n = 1.45,
// weighed into red, green and blue. Index is the thickness in nanometres.
const WL = [420, 445, 470, 495, 520, 545, 570, 595, 620, 645, 670];
const CR = [8, 4, 0, 0, 0, 20, 60, 95, 100, 70, 35];
const CGr = [0, 2, 20, 60, 100, 100, 80, 45, 15, 2, 0];
const CB = [60, 100, 90, 40, 10, 0, 0, 0, 0, 0, 0];
const COL = new Uint8Array(1024 * 3);
for (let h = 0; h < 1024; h++) {
  let r = 0, g = 0, b = 0;
  for (let k = 0; k < 11; k++) {
    const s = SIN[idiv(14848 * h, 10 * WL[k]) & 1023];
    const rf = (s * s) >> 14; // Q14
    r += rf * CR[k];
    g += rf * CGr[k];
    b += rf * CB[k];
  }
  // each channel's white is its weights' sum; scale so a white film reaches 230
  r = idiv(idiv(r, 392) * 230, 16384);
  g = idiv(idiv(g, 424) * 230, 16384);
  b = idiv(idiv(b, 300) * 230, 16384);
  COL[h * 3] = r > 255 ? 255 : r;
  COL[h * 3 + 1] = g > 255 ? 255 : g;
  COL[h * 3 + 2] = b > 255 ? 255 : b;
}
// a rim seen across it, by distance from the hole's edge in 256ths of the rim width:
// a steep wall up to its crest by q 80, flat to q 256, then falling away to the film by q 1024
const RUP = new Int32Array(257);
for (let q = 0; q <= 256; q++) RUP[q] = q >= 80 ? 256 : isqrt(idiv(q * 65536, 80));
const RDN = new Int32Array(769);
for (let z = 0; z <= 768; z++) RDN[z] = idiv(z * z * z, 1769472);
// the thick lip of the meniscus where the plate leaves the oil, by rows above the bottom
const MEN = [300, 210, 140, 85, 45, 18, 5];
// a ridge seen across it, by distance from its middle in 256ths of its half width: flat, then a steep side
const RX = new Int32Array(257);
for (let q = 0; q <= 256; q++) { const e = q < 150 ? 0 : q - 150; RX[q] = 256 - idiv(e * e * 256, 106 * 106); }
// the waves the film's own breakup is made of, in plate coordinates (a turn is 1024)
const SKX = [61, -44, 13, -70, 37];
const SKY = [38, 57, -72, -9, -64];
const BKX = [131, -71, 52, -149];
const BKY = [83, 139, -160, -36];
const DTHR = [0, 32, 64, 128, 256];
// a drop seen across it, by squared distance over squared radius in 256ths: a flat top and a steep edge
const DOME = new Int32Array(257);
for (let q = 0; q <= 256; q++) { const e = q < 150 ? 0 : q - 150; DOME[q] = 256 - idiv(e * e * 256, 106 * 106); }
// the square root of a share in 256ths, in 256ths
const SQB = new Int32Array(257);
for (let b = 0; b <= 256; b++) SQB[b] = isqrt(b * 256);
const hsh = (a, b) => {
  let h = Math.imul(a ^ 0x2545f491, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const CAPB = [304, 304, 224, 160, 112]; // the largest a hole grows, in sixteenths of an LED

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    pl: 0, v: 34, nextRow: H, stall: 256, stT: 0, stOn: 0,
    grT: 0, suT: 0, suOn: 0, suK: 256, suG: 256, nid: 1, hn: 0,
    coatT: new Int32Array(NR), rowK: new Int32Array(NR),
    hx: new Int32Array(NH), hp: new Int32Array(NH), hc: new Int32Array(NH), hd: new Int32Array(NH),
    hg: new Int32Array(NH), hr: new Int32Array(NH), hcf: new Int32Array(NH), hid: new Int32Array(NH), alive: new Uint8Array(NH),
    B1: new Int32Array(NPX), B2: new Int32Array(NPX), I1: new Uint16Array(NPX), I2: new Uint16Array(NPX), NF: new Int8Array(NPX),
    // per hole each frame
    cx: new Int32Array(NH), cy: new Int32Array(NH), rr: new Int32Array(NH), ww: new Int32Array(NH), hh: new Int32Array(NH),
    T: new Uint16Array(NPX), L: new Uint16Array(NPX), BT: new Int32Array(H),
    DX: new Int32Array(ND), DY: new Int32Array(ND), DR: new Int32Array(ND), DH: new Int32Array(ND),
  };
}

function addHole(s, x16, p16, delay, cap, rank) {
  const k = s.hn & (NH - 1);
  s.hn++;
  s.hx[k] = x16;
  s.hp[k] = p16;
  s.hc[k] = s.now;
  s.hd[k] = delay;
  s.hg[k] = 200 + rndi(112);
  s.hr[k] = rank;
  s.hcf[k] = cap;
  s.hid[k] = s.nid++;
  s.alive[k] = 1;
}

// lay one row of fresh film at the bottom of the plate
function coat(s) {
  const row = s.nextRow;
  s.coatT[row & (NR - 1)] = s.now;
  s.rowK[row & (NR - 1)] = s.suK;
  for (let t = 0; t < 2; t++) {
    if (rndi(256) < 112) addHole(s, rndi(1024), row * 16 + rndi(16), rndi(256), 200 + rndi(130), rndi(256));
  }
  s.nextRow = row + 1;
}

function tick(s) {
  s.now++;
  // the plate is drawn up; now and then the drive stalls for a few seconds
  if (s.stT > 0) s.stT--;
  else {
    s.stOn ^= 1;
    s.stT = s.stOn ? 180 + rndi(180) : 1800 + rndi(2400);
  }
  if (s.stOn) { if (s.stall > 0) s.stall -= 8; } else if (s.stall < 256) s.stall += 8;
  if (s.stall < 0) s.stall = 0;
  if (s.stall > 256) s.stall = 256;
  s.v = (((34 * pow2((s.k3 * 307) >> 8)) >> 8) * s.stall) >> 8;
  s.pl += s.v;
  // the coater's feed surges now and then, laying a band thicker or thinner
  if (s.suT > 0) s.suT--;
  else {
    s.suOn ^= 1;
    s.suT = s.suOn ? 60 + rndi(120) : 900 + rndi(900);
    if (s.suOn) s.suG = 290 + rndi(3) * 40;
  }
  const tgt = s.suOn ? s.suG : 256;
  if (s.suK > tgt) s.suK -= 2; else if (s.suK < tgt) s.suK += 2;
  while (s.nextRow <= (s.pl >> 8) + H) coat(s);
  // a grain of dust on the plate opens one hole early and lets it grow large
  if (s.grT > 0) s.grT--;
  else {
    s.grT = 750 + rndi(750);
    addHole(s, 96 + rndi(832), s.nextRow * 16 - 8, 0, 460, -1);
  }
  // holes carried off the top are forgotten
  const top = (s.pl >> 4) - 60 * 16;
  for (let k = 0; k < NH; k++) if (s.alive[k] && s.hp[k] < top) s.alive[k] = 0;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    for (let r = 0; r < NR; r++) { s.coatT[r] = -9999; s.rowK[r] = 256; }
    s.stOn = 0;
    s.stT = 1500 + rndi(1500);
    s.grT = 300 + rndi(300);
    s.suT = 300 + rndi(600);
    // the plate starts full: rows already laid above the coater, aged as if drawn up at the opening speed
    for (let y = 0; y < H; y++) {
      s.nextRow = y;
      s.now = -((H - y) * 256 / 34 | 0);
      coat(s);
    }
    s.now = 0;
    s.nextRow = H;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const now = s.now, pl = s.pl, k1 = s.k1, k4 = s.k4;
  const B1 = s.B1, B2 = s.B2, I1 = s.I1, I2 = s.I2, NF = s.NF;
  // Film: thickness in nanometres, and how soon and how fast holes open and how wide their rims are
  const h0 = k1 < 0 ? 230 + ((k1 * 25) >> 8) : 230 + ((k1 * 190) >> 8);
  const fs = pow2((k1 * 180) >> 8); // later and slower as the film thickens
  const db = (150 * fs) >> 8, ds = (210 * fs) >> 8;
  const slip = k4;
  const gq = idiv(164 * pow2((slip * 150) >> 8), fs); // growth, sixteenths of an LED per tick, Q8
  const dk = (s.k2 + 128) >> 8;
  const dthr = DTHR[dk], capb = CAPB[dk];
  const wk = 120 + ((k1 * 30) >> 8) - ((slip * 50) >> 8);
  const sa = slip > 0 ? (slip * 130) >> 8 : 0;
  const hk = 256 - ((slip * 90) >> 8); // rims stand taller the less the oil slips
  const plq = pl >> 4;
  const hmax = (h0 * 230) >> 8;
  const prow = pl >> 8, pfr = pl & 255;
  // fingering noise for the rims' edges, in plate coordinates
  for (let y = 0; y < H; y++) {
    const row = (prow + y) & 1023;
    const pa = (row * 95 + ((95 * pfr) >> 8)) & 1023, pb = (row * 160 + ((160 * pfr) >> 8)) & 1023;
    for (let x = 0; x < W; x++) {
      const n = SIN[(x * 170 + pa) & 1023] + SIN[(pb - x * 120 + 300) & 1023];
      NF[y * W + x] = n >> 8;
    }
  }
  B1.fill(INF);
  B2.fill(INF);
  I1.fill(NONE);
  I2.fill(NONE);
  // each open hole: its centre on the panel, radius, rim width and rim height, stamped into the
  // two nearest by power distance (squared distance less squared radius) at every LED it reaches
  for (let k = 0; k < NH; k++) {
    if (!s.alive[k] || (s.hr[k] >= 0 && s.hr[k] >= dthr)) { s.rr[k] = -1; continue; }
    const tn = s.hc[k] + db + ((s.hd[k] * ds) >> 8);
    if (now <= tn) { s.rr[k] = -1; continue; }
    let r = (((now - tn) * gq) >> 8) * s.hg[k] >> 8;
    const cap = (capb * s.hcf[k]) >> 8;
    if (r > cap) r = cap;
    if (r < 4) { s.rr[k] = -1; continue; }
    const cx = s.hx[k], cy = s.hp[k] - plq;
    const w = 14 + ((SQR[r > 1023 ? 1023 : r] * wk) >> 8);
    const hr = (((h0 * (64 + ((SQR[r > 1023 ? 1023 : r] * 80) >> 6))) >> 8) * hk) >> 8;
    s.cx[k] = cx; s.cy[k] = cy; s.rr[k] = r; s.ww[k] = w; s.hh[k] = hr > hmax ? hmax : hr;
    const ro = r + 4 * w;
    const lim = ro * ro - r * r;
    let y0 = (cy - ro) >> 4, y1 = (cy + ro) >> 4, x0 = (cx - ro) >> 4, x1 = (cx + ro) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const r2 = r * r;
    const fk = (r2 * sa) >> 8;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - cy;
      const dy2 = dy * dy;
      let i = y * W + x0;
      for (let x = x0; x <= x1; x++, i++) {
        const dx = x * 16 + 8 - cx;
        let p = dx * dx + dy2 - r2;
        if (p > lim) continue;
        p += (fk * NF[i]) >> 7;
        if (p < B1[i]) { B2[i] = B1[i]; I2[i] = I1[i]; B1[i] = p; I1[i] = k; }
        else if (p < B2[i]) { B2[i] = p; I2[i] = k; }
      }
    }
  }
  // the liquid at every LED: film, rims and ridges, before the drops gather
  const T = s.T, L = s.L, BT = s.BT;
  const sp0 = s.k2 < 128 ? 240 : 660; // when the film starts to break up by itself, in ticks of age
  const sp1 = (sp0 * fs) >> 8;
  const bt0 = (600 * fs) >> 8, bt1 = 240;
  for (let y = 0; y < H; y++) {
    const pq = (y << 8) + pl;
    const row = pq >> 8;
    const rw = row & 1023, fr = pq & 255;
    const age = now - s.coatT[row & (NR - 1)];
    // the film as laid: the coater's band, and two slow streaks
    const ca = (rw * 23 + ((23 * fr) >> 8)) & 1023, cb = (rw * 9 + ((9 * fr) >> 8)) & 1023;
    let A = age > sp1 ? idiv((age - sp1) * 256, 360) : 0;
    if (A > 600) A = 600;
    let bt = age > bt0 ? idiv((age - bt0) * 256, bt1) : 0;
    if (bt > 256) bt = 256;
    BT[y] = bt;
    const rk = s.rowK[row & (NR - 1)];
    const men = H - 1 - y < 7 ? MEN[H - 1 - y] : 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const cv = (SIN[(x * 7 + ca) & 1023] * 20 + SIN[(x * 19 - cb + 200) & 1023] * 12) >> 14;
      let f = (((h0 * rk) >> 8) * (256 + cv)) >> 8;
      if (A > 0) {
        let n = 0;
        for (let j = 0; j < 5; j++) n += SIN[(SKX[j] * x + SKY[j] * rw + ((SKY[j] * fr) >> 8) + j * 211) & 1023];
        n = (n * 51) >> 14; // Q8, about -256..256
        f = (f * (256 + ((A * n) >> 8))) >> 8;
        if (f < 0) f = 0;
      }
      // h is the thickness, which sets the colour; l is how much of the LED the liquid covers,
      // so a wall too steep to show its colours goes dark instead
      let h, l = 256;
      const a = I1[i];
      if (a === NONE) h = f;
      else if (B1[i] >= 0) {
        // outside the nearest hole: the film rises over its rim, and over the next one's
        const r1 = s.rr[a], w1 = s.ww[a];
        const q = idiv(idiv(B1[i], 2 * r1 + w1) * 256, w1);
        if (q < 256) { h = f + s.hh[a]; l = RUP[q]; }
        else h = f + ((s.hh[a] * RDN[q > 1024 ? 0 : 1024 - q]) >> 8);
        const b = I2[i];
        if (b !== NONE && B2[i] >= 0) {
          const r2 = s.rr[b], w2 = s.ww[b];
          const q2 = idiv(idiv(B2[i], 2 * r2 + w2) * 256, w2);
          if (q2 < 256) l = (l * RUP[q2]) >> 8;
          else if (q2 < 1024) h += (s.hh[b] * RDN[1024 - q2]) >> 8;
        }
      } else if (I2[i] !== NONE && B2[i] < 0) {
        // inside two holes: the ridge they left where they met
        const b = I2[i];
        const dcx = s.cx[b] - s.cx[a], dcy = s.cy[b] - s.cy[a];
        const d12 = isqrt(dcx * dcx + dcy * dcy) + 1;
        const e = idiv(B2[i] - B1[i], 2 * d12);
        const wr = ((s.ww[a] + s.ww[b]) * 120) >> 8;
        const qq = idiv(e * 256, wr + 1);
        h = ((s.hh[a] + s.hh[b] + f) * 180) >> 8;
        l = qq < 256 ? RX[qq] : 0;
      } else { h = 0; l = 0; }
      h += men;
      T[i] = h > 1023 ? 1023 : h;
      L[i] = l;
    }
  }
  // the drops: on old film every 6 x 6 LED cell of the plate gathers what liquid lies at the
  // thicker of two points in it into one round drop, and the film around it drains away
  let nd = 0;
  const DX = s.DX, DY = s.DY, DR = s.DR, DH = s.DH;
  const c0 = idiv(plq - 96 * 8, 96), c1 = idiv(plq + H * 16, 96);
  for (let cr = c0 > 0 ? c0 : 0; cr <= c1; cr++) {
    for (let cc = 0; cc < 11; cc++) {
      const hv = hsh(cc, cr);
      let best = -1, bx = 0, by = 0;
      for (let j = 0; j < 2; j++) {
        const sh = j * 16;
        const x16 = cc * 96 + ((((hv >>> sh) & 255) * 96) >> 8);
        const y16 = cr * 96 + ((((hv >>> (sh + 8)) & 255) * 96) >> 8) - plq;
        const x = x16 >> 4, y = y16 >> 4;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const t = (T[y * W + x] * L[y * W + x]) >> 8;
        if (t > best) { best = t; bx = x16; by = y16; }
      }
      if (best < 140) continue;
      const bt = BT[by >> 4];
      if (bt === 0) continue;
      const rd = ((16 + ((best * 5) >> 6)) * SQB[bt]) >> 8; // sixteenths of an LED
      if (rd < 12) continue;
      DX[nd] = bx; DY[nd] = by; DR[nd] = rd; DH[nd] = 210 + ((best * 3) >> 2) + ((hv >>> 24) & 127) - 64;
      nd++;
    }
  }
  for (let y = 0; y < H; y++) {
    const bt = BT[y];
    if (bt === 0) continue;
    const m = 256 - bt;
    for (let i = y * W, e = i + W; i < e; i++) L[i] = (L[i] * m) >> 8;
  }
  for (let d = 0; d < nd; d++) {
    const cx = DX[d], cy = DY[d], rd = DR[d], hd = DH[d];
    const r2 = rd * rd;
    let y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4, x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const q = idiv(d2 * 256, r2);
        const t = DOME[q];
        const i = y * W + x;
        if (t > L[i]) { L[i] = t; T[i] = hd; }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const h = T[i], l = L[i];
      if (h < 24 || l < 8) { display.setPixel(x, y, 2, 3, 6); continue; }
      const c = h * 3;
      display.setPixel(x, y, (COL[c] * l) >> 8, (COL[c + 1] * l) >> 8, (COL[c + 2] * l) >> 8);
    }
  }
}
