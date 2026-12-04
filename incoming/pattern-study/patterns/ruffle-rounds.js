// ===== Patternflow pattern =====
// Title:   Ruffle Rounds
// Family:  crochet
// Idea:    A crocheted disc turns under a hook that adds one stitch at a time round its rim, and a round with more or fewer stitches than a flat disc needs makes the piece buckle into a ruffle or close into a bowl while the camera backs away and the old rounds shrink to a dot.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: crocheted hyperbolic planes (Daina Taimina, 1997, year from memory), where stitches are doubled faster than a flat disc allows; the arc-length table, the stitches and the drawing original, pattern round 345
// Round:   345
// ===============================
// @matrix 64x128
// @knobs Increase=-1..1, Stripe=1..6, Loft=-1..1, Slant=0..1
//
// Knob 1: Increase. How many stitches each new round gets for its radius. At -0.33 it is the flat count (28) and the disc lies flat. Below that the rounds run short (20 at -1) and the piece closes into a bowl. Above it they run long (33 at the opening 0, 50 at 1), the spare length has nowhere to go but into waves, and the rim ruffles: 6 waves 4 LED high at 0, 8 waves 7 LED high at 1, from a soft scallop to a folded frill. It acts on the rounds still to be made, so a turn reaches the rim within one round (about 7 s).
// Knob 2: Stripe. How many rounds one yarn works before the next is picked. At 1 the yarn changes every round; at 2, the opening, bands run one to three rounds; at 6 they run four to eight. Cream, oxblood and mustard come in random order and never the same twice running.
// Knob 3: Loft. How fat the yarn is, in 16 steps. At -1 the stitches lie tight and flat with the seams almost shut. At 0 each is a V of two strands with a dark seam round it. At 1 they stand up as separate beads with the felt showing between them. It acts on the whole piece at once.
// Knob 4: Slant. How far the rounds climb instead of closing. At 0 each round is a ring and the join shows as a one-round step at the hook. At 1 the work is one unbroken spiral, the step is gone and every stitch leans a full stitch from the inner edge of its round to the outer. It acts on the whole piece at once.
//
// The picture. A piece 64 LED wide lies on charcoal felt, tilted so it reads 56 LED tall. The hook stays at twelve o'clock with the working yarn running up to the top edge, and the piece turns under it once a round. Each round is 1.25 times as wide as the one before, so the camera backs away by that much a round and the rounds are rings of one shape that thin towards the middle. The stitches blur below 17 LED of radius, and below 8 the rounds merge into the average of the yarns. Light comes from the upper left and wanders by 46 and 21 degrees on clocks of 41 and 17.3 s.
//
// The ruffle. A round of c stitches at radius r is g = c ln(1.25) / 2 pi times as long as the flat circle. For g above 1 the round is a sine wave of height a r above the plane with m waves, and a m, the steepest slope, is the number whose mean of sqrt(1 + (q cos)^2) is g; the table of that is built at load. For g below 1 the round stands on a cone. Every round strays up to 12 percent from the count Increase asks for, and keeps its own wave phase and height; the waves of one round blend into the next, so a ruffle is one fold running out from the middle.
//
// The device twin, ruffle-rounds.h, draws the same frames: the ground's radius and angle for each LED, a log-radius, a sine, the stitch shapes and the arc-length table are built at load, a round is a few integers, the clocks count microseconds, and every random number is one 32-bit draw, four a round.

const W = 64;
const H = 128;
const YC = 71.5; // the middle of the disc
const Y0 = 26; // the tilted ground is tabled for rows Y0 .. Y0 + ROWS - 1
const ROWS = 84;
const RING_US = 7000000;
const LAM = 1.25;
const LNL = Math.log(LAM);
const RREF = 26.2; // radius of the finished rim, in LED
const TILT = 0.88; // sine of the camera's height angle: the disc is foreshortened by this much
const CFLAT256 = Math.round(((2 * Math.PI) / LNL) * 256); // stitches in a flat round, Q8
const SW = 6; // stitches to a wave

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// the tilted ground: radius (Q3 LED) and angle (1024 a turn) of every LED, and the radius's log in rounds (Q8)
const RHO = new Uint8Array(64 * ROWS);
const TH = new Uint16Array(64 * ROWS);
for (let y = 0; y < ROWS; y++)
  for (let x = 0; x < 64; x++) {
    const X = x - 31.5;
    const Y = (y + Y0 - YC) / TILT;
    RHO[y * 64 + x] = Math.min(255, Math.round(8 * Math.sqrt(X * X + Y * Y)));
    TH[y * 64 + x] = Math.round((Math.atan2(Y, X) / (2 * Math.PI)) * 1024) & 1023;
  }
const LOGK = new Int16Array(256);
const FADE = new Uint8Array(256); // how much of the stitch shows
const COLF = new Uint8Array(256); // how much of the round's own yarn shows
const sstep = (a, b, r) => {
  const t = Math.min(1, Math.max(0, (r - a) / (b - a)));
  return Math.round(255 * t * t * (3 - 2 * t));
};
for (let i = 0; i < 256; i++) {
  const r = i / 8;
  LOGK[i] = i === 0 ? -16000 : Math.max(-16000, Math.round((256 * Math.log(r / RREF)) / LNL));
  FADE[i] = sstep(8, 17, r);
  COLF[i] = sstep(2.5, 8, r);
}
// the felt: a pool of light about the middle, and fibres
const ROWV = new Uint8Array(128);
const COLV = new Uint8Array(64);
for (let y = 0; y < 128; y++) ROWV[y] = Math.round(255 * Math.exp(-(((y - YC) / 46) ** 2)));
for (let x = 0; x < 64; x++) COLV[x] = Math.round(255 * Math.exp(-(((x - 31.5) / 30) ** 2)));
const SHAD = new Uint8Array(16); // the felt darkened near the rim, by rounds past it
for (let i = 0; i < 16; i++) SHAD[i] = Math.round(255 * (1 - 0.42 * Math.exp(-i / 4)));
const NZ = new Uint8Array(256);
{
  let h = 0x1234567;
  for (let i = 0; i < 256; i++) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    NZ[i] = h >>> 28;
  }
}

// steepest wave slope q for a round g times the flat length: mean over a wave of sqrt(1 + q^2 cos^2) is g. 64 steps of g from 1, Q8
const QT = new Int16Array(64);
{
  const cq = new Float64Array(32);
  for (let j = 0; j < 32; j++) cq[j] = Math.cos((Math.PI / 2) * ((j + 0.5) / 32));
  for (let i = 0; i < 64; i++) {
    const g = (256 + 4 * i) / 256;
    let lo = 0, hi = 8;
    for (let it = 0; it < 24; it++) {
      const q = (lo + hi) / 2;
      let sum = 0;
      for (let j = 0; j < 32; j++) sum += Math.sqrt(1 + q * q * cq[j] * cq[j]);
      if (sum / 32 < g) lo = q;
      else hi = q;
    }
    QT[i] = Math.round(((lo + hi) / 2) * 256);
  }
}
// the cone a short round stands on: its slope, Q10, for g in 256ths, capped
const CT = new Int16Array(257);
for (let i = 1; i <= 256; i++) {
  const g = i / 256;
  CT[i] = i >= 256 ? 0 : Math.round(Math.min(0.75, Math.sqrt(1 - g * g) / g) * 1024);
}

// the stitch: a V of two strands, apex towards the middle, in a cell 16 by 16, for 16 degrees of loft. u across, v outward.
const NLOFT = 16;
const VT = new Uint8Array(NLOFT * 256);
for (let l = 0; l < NLOFT; l++) {
  const t = l / (NLOFT - 1);
  const sw = 0.2 - 0.06 * t; // strand half width
  const gap = 0.04 + 0.12 * t; // dark margin round the stitch
  const low = 0.8 - 0.42 * t; // brightness between the strands
  const dark = 0.62 - 0.36 * t; // brightness in the seam
  for (let v = 0; v < 16; v++)
    for (let u = 0; u < 16; u++) {
      const uu = (u + 0.5) / 16, vv = (v + 0.5) / 16;
      let best = 9;
      for (const sgn of [-1, 1]) {
        // a strand from the apex (0.5, 0.12) out to (0.5 + 0.38 sgn, 1.0)
        const tx = 0.38 * sgn, ty = 0.88;
        const k = Math.min(1, Math.max(0, ((uu - 0.5) * tx + (vv - 0.12) * ty) / (tx * tx + ty * ty)));
        const dx = uu - 0.5 - tx * k, dy = vv - 0.12 - ty * k;
        best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
      }
      let b = low + (1 - low) * Math.exp(-(best * best) / (sw * sw * 0.6));
      b *= 0.8 + 0.3 * vv; // the outer end of the strand is the crown
      const e = Math.min(uu, 1 - uu, vv * 1.2, 1 - vv);
      const w = Math.min(1, Math.max(0, e / (gap + 0.04)));
      b *= dark + (1 - dark) * w * w * (3 - 2 * w);
      VT[l * 256 + v * 16 + u] = Math.min(255, Math.max(24, Math.round(b * 255)));
    }
}

// yarn: cream, oxblood, mustard; felt
const YARN = [
  [246, 234, 204],
  [150, 28, 38],
  [208, 152, 30],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, kcur: 0, rt: 0, ringUs: RING_US,
    cnt: new Uint8Array(32), off: new Uint16Array(32), rcol: new Uint8Array(96), mm: new Uint8Array(32),
    amp: new Int16Array(32), zc: new Int16Array(32), psi: new Uint16Array(32), dpsi: new Int16Array(32), seed: new Uint16Array(32),
    curYarn: 0, bandLeft: 0, tint: 0, warm: 0, inc: 0, stripe: 512, loft: 0, slant: 0,
    core: [200 << 8, 150 << 8, 100 << 8],
    oL1: 0x2545f491, oL2: 0x6a09e667,
  };
}

// a new round: stitch count, wave and yarn from the knobs, four draws
function newRing(st) {
  const k = ++st.kcur;
  const i = k & 31, p = (k - 1) & 31;
  const r0 = rnd32(), r1 = rnd32(), r2 = rnd32(), r3 = rnd32();
  const gk = 307 + ((154 * st.inc) >> 8); // 0.6 .. 1.8 of the flat length
  const g256 = gk + (((r3 >>> 8) & 63) - 32); // each round strays a little from it
  let c = (CFLAT256 * g256) >> 16;
  c = c < 20 ? 20 : c > 120 ? 120 : c;
  let m = Math.floor(((CFLAT256 * gk >> 16) + (SW >> 1)) / SW);
  m = m < 3 ? 3 : m > 14 ? 14 : m;
  let q = 0, slope = 0;
  if (g256 > 256) q = QT[Math.min(63, (g256 - 256) >> 2)];
  else slope = CT[g256];
  let a = Math.floor((q * 4) / m);
  a = (a * (150 + (r3 & 127))) >> 8;
  st.ringUs = (RING_US >> 8) * (205 + ((((r3 >>> 16) & 255) * 102) >> 8));
  st.cnt[i] = c;
  st.mm[i] = m;
  st.amp[i] = a;
  st.zc[i] = (st.zc[p] * 931 + slope * 93) >> 10;
  const step = (((r2 >>> 8) & 255) - 128) * 2;
  st.dpsi[p] = step;
  st.psi[i] = (st.psi[p] + step) & 1023;
  st.dpsi[i] = 0;
  st.off[i] = r1 & 1023;
  st.seed[i] = r1 >>> 16;
  if (st.bandLeft <= 0) {
    st.curYarn = (st.curYarn + 1 + (r0 & 1)) % 3;
    const len = (st.stripe * (170 + ((((r0 >>> 8) & 255) * 171) >> 8)) + 32768) >> 16;
    st.bandLeft = len < 1 ? 1 : len;
  }
  st.bandLeft--;
  // the dye lot drifts from round to round: a little lighter or darker, a little warmer or cooler
  st.tint += ((((r2 >>> 16) & 255) - 128) >> 4) - (st.tint >> 3);
  st.warm += (((r2 >>> 24) - 128) >> 4) - (st.warm >> 3);
  const yc = YARN[st.curYarn];
  const tr = (yc[0] * (256 + st.tint + st.warm)) >> 8, tg = (yc[1] * (256 + st.tint)) >> 8, tb = (yc[2] * (256 + st.tint - st.warm)) >> 8;
  st.rcol[i * 3] = tr > 255 ? 255 : tr;
  st.rcol[i * 3 + 1] = tg > 255 ? 255 : tg;
  st.rcol[i * 3 + 2] = tb > 255 ? 255 : tb;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  st.inc = Math.round(cl(kv[0], -1, 1) * 256);
  st.stripe = Math.round(cl(kv[1], 1, 6) * 256);
  st.loft = Math.round(cl(kv[2], -1, 1) * 256);
  st.slant = Math.round(cl(kv[3], 0, 1) * 256);
  if (!st.ready) {
    st.ready = true;
    for (let i = 0; i < 34; i++) newRing(st);
    st.rt = Math.floor(st.ringUs * 0.37);
  }
  const us = Math.round(dt * 1e6);
  st.oL1 = (st.oL1 + Math.imul(us, 105)) >>> 0;
  st.oL2 = (st.oL2 + Math.imul(us, 248)) >>> 0;
  st.rt += us;
  while (st.rt >= st.ringUs) {
    st.rt -= st.ringUs;
    newRing(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const kcur = st.kcur;
  const p16 = Math.floor((st.rt * 65536) / st.ringUs);
  const n8 = (kcur << 8) + (p16 >> 8);
  const rot = (768 - (p16 >> 6)) & 1023; // the work turns under the hook, which stays at twelve o'clock
  const thL = (663 + ((130 * SIN[st.oL1 >>> 22]) >> 14) + ((60 * SIN[st.oL2 >>> 22]) >> 14)) & 1023;
  const slant = st.slant;
  const loft = Math.min(NLOFT - 1, Math.max(0, ((st.loft + 256) * (NLOFT - 1)) >> 9));
  const vt = loft * 256;
  const done = (p16 * st.cnt[kcur & 31]) >> 16;
  const core = st.core;
  // the middle's colour: the mean of the yarns 9 to 16 rounds back
  {
    let r = 0, g = 0, b = 0;
    for (let j = 9; j < 17; j++) {
      const q = ((kcur - j) & 31) * 3;
      r += st.rcol[q]; g += st.rcol[q + 1]; b += st.rcol[q + 2];
    }
    core[0] = (r * 179) >> 11;
    core[1] = (g * 179) >> 11;
    core[2] = (b * 179) >> 11;
  }
  let hookY = 999;

  for (let y = 0; y < H; y++) {
    const inTab = y >= Y0 && y < Y0 + ROWS;
    const row = (y - Y0) * 64;
    const rv = ROWV[y];
    let dyE = 0, shadeE = 240;
    for (let x = 0; x < W; x++) {
      const nz = NZ[(x * 57 + y * 131 + (x ^ y) * 29) & 255];
      const base = 34 + ((rv * COLV[x]) >> 12) + (nz >> 1);
      let bgr = base + 4, bgg = base, bgb = base - 3;
      if (!inTab) {
        display.setPixel(x, y, bgr, bgg, bgb);
        continue;
      }
      const idx0 = row + x;
      const r0 = RHO[idx0];
      if ((x & 1) === 0) {
        // pass 1, once for a pair of LEDs: the height of the cloth here, from the round this ground lies in
        dyE = 0;
        shadeE = 240;
        if (r0 >= 64 && r0 < 255) {
          const ths = TH[idx0];
          const th = (ths - rot) & 1023;
          const kap = n8 + LOGK[r0] - ((slant * th) >> 10);
          let k0 = kap >> 8;
          let v0 = kap & 255;
          if (k0 > kcur) { k0 = kcur; v0 = 0; }
          const i0 = k0 & 31;
          const i1 = (k0 < kcur ? k0 + 1 : k0) & 31;
          const A = st.amp[i0] + (((st.amp[i1] - st.amp[i0]) * v0) >> 8);
          const Zc = st.zc[i0] + (((st.zc[i1] - st.zc[i0]) * v0) >> 8);
          const m = st.mm[i0];
          const ph = (m * th + st.psi[i0] + ((st.dpsi[i0] * v0) >> 8)) & 1023;
          const sP = SIN[ph], cP = SIN[(ph + 256) & 1023];
          const zr = Zc + ((A * sP) >> 14);
          dyE = (((r0 * zr) >> 10) * 205) >> 11; // rows the cloth is lifted on screen
          const ang = (ths - thL) & 1023;
          const cl_ = SIN[(ang + 256) & 1023], sl = SIN[ang];
          const zt = (A * m * cP) >> 14;
          let sh = 240 - ((((zr * cl_ - zt * sl) >> 14) * 80) >> 8) + ((sP * A) >> 18);
          shadeE = sh < 150 ? 150 : sh > 330 ? 330 : sh;
        }
      }
      if (r0 >= 255) {
        display.setPixel(x, y, bgr, bgg, bgb);
        continue;
      }
      const dy = dyE, shade = shadeE;

      // pass 2: the stitch the lifted LED shows
      const yy = y + dy - Y0;
      if (yy < 0 || yy >= ROWS) {
        display.setPixel(x, y, bgr, bgg, bgb);
        continue;
      }
      const idx1 = (yy << 6) + x;
      const r1 = RHO[idx1];
      if (r1 >= 255) {
        display.setPixel(x, y, bgr, bgg, bgb);
        continue;
      }
      const th1 = (TH[idx1] - rot) & 1023;
      const kap1 = n8 + LOGK[r1] - ((slant * th1) >> 10);
      const k1 = kap1 >> 8;
      let felt = k1 > kcur;
      let R = 0, G = 0, B = 0;
      if (!felt) {
        const cf = COLF[r1];
        if (cf === 0) {
          const dm = (shade * (150 + r1 * 5)) >> 8; // the magic ring's dimple
          R = (core[0] * dm) >> 8; G = (core[1] * dm) >> 8; B = (core[2] * dm) >> 8;
        } else {
          const j = k1 & 31;
          const c = st.cnt[j];
          const sp = th1 * c + st.off[j] + ((slant * (kap1 & 255)) >> 6);
          let s = sp >> 10;
          if (s >= c) s -= c;
          const u = (sp & 1023) >> 6;
          let newer = 99;
          if (k1 === kcur) {
            if (s >= done) felt = true;
            else newer = done - s;
          }
          if (!felt) {
            let b = VT[vt + (((kap1 & 255) >> 4) << 4) + u];
            const f = FADE[r1];
            if (f < 255) b = 170 + (((b - 170) * f) >> 8);
            const hv = (Math.imul(s + 1, 0x9e3779b1) ^ Math.imul(st.seed[j], 0x85ebca6b)) >>> 28;
            b = (b * (232 + hv)) >> 8;
            b = (b * shade) >> 8;
            if (newer < 5) b += (5 - newer) * 14;
            R = (st.rcol[j * 3] * b) >> 8; G = (st.rcol[j * 3 + 1] * b) >> 8; B = (st.rcol[j * 3 + 2] * b) >> 8;
            if (cf < 255) {
              const cr = (core[0] * shade) >> 8, cg = (core[1] * shade) >> 8, cb = (core[2] * shade) >> 8;
              R = cr + (((R - cr) * cf) >> 8);
              G = cg + (((G - cg) * cf) >> 8);
              B = cb + (((B - cb) * cf) >> 8);
            }
            if (x >= 31 && x <= 32 && y < hookY) hookY = y;
          }
        }
      }
      if (felt) {
        let dk = n8 + LOGK[r0] - ((slant * ((TH[idx0] - rot) & 1023)) >> 10) - ((kcur + 1) << 8); // rounds past the rim, on the ground
        dk = dk < 0 ? 0 : dk >> 4;
        const sh = SHAD[dk > 15 ? 15 : dk];
        R = (bgr * sh) >> 8; G = (bgg * sh) >> 8; B = (bgb * sh) >> 8;
      }
      display.setPixel(x, y, R > 255 ? 255 : R, G > 255 ? 255 : G, B > 255 ? 255 : B);
    }
  }

  // the working yarn, from the hook up to the top edge, two LED wide with soft sides
  if (hookY < 999) {
    const yq = (kcur & 31) * 3;
    const yc = [st.rcol[yq], st.rcol[yq + 1], st.rcol[yq + 2]];
    const t0 = st.oL1 >>> 22, t1 = st.oL2 >>> 22;
    for (let y = hookY - 1; y >= 0; y--) {
      let sw = ((72 * SIN[(t0 + y * 10) & 1023]) >> 14) + ((40 * SIN[(t1 * 3 + y * 18) & 1023]) >> 14);
      sw = ((sw * (hookY - y)) / hookY) | 0;
      const fx = 31 * 16 + 8 + sw;
      const nzr = NZ[(y * 131) & 255];
      const twist = 200 + ((SIN[(y * 40) & 1023] * 40) >> 14) + nzr;
      for (let px = (fx >> 4) - 2; px <= (fx >> 4) + 2; px++) {
        if (px < 0 || px > 63) continue;
        let d = px * 16 + 8 - fx;
        d = d < 0 ? -d : d;
        const cov = d >= 24 ? 0 : d <= 8 ? 16 : 24 - d;
        if (cov === 0) continue;
        const lit = (twist * (px * 16 + 8 < fx ? 250 : 190)) >> 8;
        const bx = 34 + ((ROWV[y] * COLV[px]) >> 12) + (NZ[(px * 57 + y * 131 + (px ^ y) * 29) & 255] >> 1);
        display.setPixel(px, y, (bx + 4) + ((((yc[0] * lit) >> 8) - bx - 4) * cov >> 4), bx + ((((yc[1] * lit) >> 8) - bx) * cov >> 4), (bx - 3) + ((((yc[2] * lit) >> 8) - bx + 3) * cov >> 4));
      }
    }
  }
}
