// ===== Patternflow pattern =====
// Title:   Ice Lantern
// Family:  icemelt
// Idea:    Candles sealed inside a block of ice melt their own chimneys upward, the ice glowing warm where it has been melted thin and blue where it is thick, and when a flame dies the cold closes its hollow again with cloudy ice while another candle is lit somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 479.
// Round:   479
// ===============================
// @matrix 64x128
// @knobs Cold=-1..1, Wicks=0..4, Clarity=-1..1, Wax=-1..1
//
// Knob 1: Cold. How hard the night freezes. At -1 it is near thawing: the flames melt fast, nothing closes again, and the hollows run together into one cave that opens the top of the block. At the opening a chimney is about six LEDs wide; a second or two after its flame dies the cold closes it, and the cloudy ice it leaves fades over half a minute. At 1 the cold closes a chimney behind its flame as fast as the flame cuts it, so each one is a pipe two LEDs wide, and rime grows four LEDs deep on the outside of the block.
// Knob 2: Wicks. How many candles burn at once: 1 at 0, 5 at the opening 2 and 7 at 4. With one candle the block goes dark for a few seconds between one candle and the next.
// Knob 3: Clarity. Clear ice or cloudy. At -1 the ice is white with frozen-in air, so the light of each flame stays close to it as a bright milky ball and the block beyond it is dark. At 1 the ice is clear, the light carries the length of the block, the ice itself hardly glows, and the hollows and the air bubbles stand out sharp in it.
// Knob 4: Wax. Tealights or tall candles. At -1 a candle lasts four or five seconds with a small flame and leaves a short pocket; at the opening about sixteen seconds; at 1 about fifty, with a big flame whose chimney goes right through the top of the block.
//
// What the picture is. A block of ice stands in the dark on a strip of snow, lit only by candles sealed inside it. The hot air of each flame melts a chimney up through the ice, the flame grows as its chimney climbs toward the top, and once a chimney opens, steam rises from it into the night. Thick ice is blue and white; round a flame and up its open chimney the ice glows warm. When a candle dies, its chimney closes with cloudy ice that stays as a pale streak for a while, and another candle is lit somewhere else, standing on the floor of an old hollow if it lands in one. Now and then the warmed ice beside a flame cracks along a bright line that fades. Rime grows on the outside of the block as deep as the night is cold.
// The model. The block is worked on cells of two by two LEDs, 28 across and 55 down, at 60 steps a second, all in whole numbers. Each cell holds ice from 0 to 4096, how cloudy it is, hot air and light. An open cell passes 29/32 of its hot air up and 1/32 to each side; where the cell above is ice it passes half into that ice and an eighth to each side, and the ice melts by that heat times a rate set by Cold and a fixed hardness noise. An open cell with no hot air near freezes again from its icy neighbours, and ice frozen that way is cloudy. A flame starts small under ice and gets more air as its chimney climbs. Light relaxes to the mean of each cell's four neighbours times how much the cell lets through, swept once every other step each way in turn, and the faces of the block send most of it back in. A cell's tone is the base-2 logarithm of its light, worked from a count of leading zeros, and the eye settles to how much flame there is. Colours come from one table of 17 mixes of ice and hollow by 256 tones.
// What is not exact. The block is a slice: hot air and light move only in its plane, so one chimney never passes in front of another, and light falls off along the slice as it would in a sheet, not a solid. Melting has no latent heat and no meltwater, and a cell stops melting as soon as it opens, so a chimney stays half ice all the way up; the picture shows that as thin ice glowing warm. The steam is a field of its own that only rises, spreads and thins.
//
const W = 64;
const H = 128;
const NP = W * H;
const GW = 32; // the ice is worked on cells of two by two LEDs
const GH = 64;
const NC = GW * GH;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1200; // steps run before the first frame
const BX0 = 2; // the block, in cells: LEDs 4 to 59 across and 12 to 121 down
const BX1 = 30;
const BY0 = 6;
const BY1 = 61;
const AIRTH = 2048; // a cell with less ice than this is open
const MAXC = 7;
const EXA = 4096; // how far the eye settles, 4096ths

// a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers so every copy builds the same
const QS = new Int32Array(1025);
for (let t = 0; t <= 1024; t++) {
  const z = t * 64;
  const z2 = Math.floor((z * z) / 65536);
  let p = 11;
  p = 307 - Math.floor((p * z2) / 65536);
  p = 5223 - Math.floor((p * z2) / 65536);
  p = 42334 - Math.floor((p * z2) / 65536);
  p = 102944 - Math.floor((p * z2) / 65536);
  QS[t] = Math.min(16384, Math.floor((Math.floor((p * z) / 65536) * 16384 + 32768) / 65536));
}
// sine of an angle in 65536ths of a turn, 16384ths
function sn(a) {
  a &= 65535;
  const q = a >> 14;
  const i = (a & 16383) >> 4;
  if (q === 0) return QS[i];
  if (q === 1) return QS[1024 - i];
  if (q === 2) return -QS[i];
  return -QS[1024 - i];
}
// a / b rounded toward zero, as C does
const dv = (a, b) => (a / b) | 0;
// 2 to the power y/4096 times b
function pow2(b, y) {
  const e = y >> 12;
  const f = y - (e << 12);
  const fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

// log2 of v in 256ths, for v >= 1, the bits under the top one read as a straight line
function lg(v) {
  if (v < 1) return 0;
  const e = 31 - Math.clz32(v);
  const f = e >= 8 ? (v >> (e - 8)) & 255 : (v << (8 - e)) & 255;
  return (e << 8) + f;
}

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

// what each cell is: 0 night air, 1 the block, 2 snow
const MASK = new Uint8Array(NC);
for (let y = 0; y < GH; y++) {
  for (let x = 0; x < GW; x++) {
    let m = 0;
    if (y >= BY1) m = 2;
    else if (x >= BX0 && x < BX1 && y >= BY0) m = 1;
    if (m === 1 && y === BY0 && (x === BX0 || x === BX1 - 1)) m = 0;
    MASK[y * GW + x] = m;
  }
}
// the cells on the faces of the block, which catch a little light from the night
const FACE = new Uint8Array(NC);
for (let y = 1; y < GH - 1; y++) {
  for (let x = 1; x < GW - 1; x++) {
    const c = y * GW + x;
    if (MASK[c] === 1 && (MASK[c - 1] !== 1 || MASK[c + 1] !== 1 || MASK[c - GW] !== 1 || MASK[c + GW] !== 1)) FACE[c] = 1;
  }
}
// the cells of the block whose four neighbours are all in it
const INNER = new Uint8Array(NC);
for (let y = 1; y < GH - 1; y++) {
  for (let x = 1; x < GW - 1; x++) {
    const c = y * GW + x;
    if (MASK[c] === 1 && !FACE[c]) INNER[c] = 1;
  }
}
// the cloudy core every block freezes with, from the outside in: 0 at the faces, 4096 deep inside
const CORE = new Int32Array(NC);
for (let y = BY0; y < BY1; y++) {
  for (let x = BX0; x < BX1; x++) {
    let d = x - BX0;
    if (BX1 - 1 - x < d) d = BX1 - 1 - x;
    if (y - BY0 < d) d = y - BY0;
    let v = (d - 3) * 700;
    v = v < 0 ? 0 : v > 4096 ? 4096 : v;
    CORE[y * GW + x] = v;
  }
}

// palettes, 256 levels each: light seen through ice, and light in a melted hollow
function ramp(pts) {
  const out = new Uint8Array(256 * 3);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = dv((t - a[0]) * 256, b[0] - a[0]);
      for (let c = 0; c < 3; c++) out[t * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
    }
  }
  return out;
}
const ICEP = ramp([
  [0, 0, 1, 4],
  [40, 2, 10, 34],
  [90, 10, 50, 110],
  [150, 50, 140, 200],
  [200, 150, 210, 235],
  [235, 215, 232, 238],
  [255, 245, 242, 225],
]);
const HOLP = ramp([
  [0, 0, 0, 0],
  [60, 60, 12, 0],
  [120, 170, 55, 4],
  [180, 240, 115, 18],
  [228, 255, 170, 55],
  [255, 255, 220, 130],
]);

const IC = new Int32Array(NC); // ice, 4096 solid
const CL = new Int32Array(NC); // how cloudy the ice refrozen there is
const HT = new Int32Array(NC); // hot air
const HN = new Int32Array(NC);
const EX = new Int32Array(NC); // heat given to ice this step
const SM = new Int32Array(BY0 * GW); // steam over the block, from the warm air its open chimneys let out
const HD = new Int32Array(NC); // how hard the ice is to melt there, 4096ths
const LT = new Int32Array(NC); // light
const TR = new Int32Array(NC); // how much light a cell passes on, 4096 none lost
const SRC = new Int32Array(NC); // light held at a flame
for (let c = 0; c < NC; c++) TR[c] = MASK[c] === 0 ? 3300 : MASK[c] === 2 ? 3800 : 4096;
const VV = new Int32Array(NC); // how bright each cell looks, 0 to 255
const MM = new Int32Array(NC); // and how much of it is ice
const RV = new Int16Array(GH * W); // both laid across each row of cells at the LEDs' places
const RM = new Int16Array(GH * W);
// the colour of each level for ice from none to solid in sixteenths, with the wet wall of a hollow where it is
// half melted; it changes with Clarity, so it is laid again when that knob moves
const PAL = new Uint32Array(17 * 256);
// where each column of LEDs falls between two cells, and how far
const IXT = new Int32Array(W);
const FXT = new Int32Array(W);
for (let x = 0; x < W; x++) {
  let gx = x * 128 - 64;
  if (gx < 0) gx = 0;
  IXT[x] = gx >> 8;
  FXT[x] = gx & 255;
  if (IXT[x] >= GW - 1) {
    IXT[x] = GW - 2;
    FXT[x] = 255;
  }
}
const BUB = new Uint8Array(NP); // air bubbles frozen into the block
const LAT = new Int32Array(9 * 17); // a lattice of hardness every four cells
const FR = new Uint8Array(NP);
const FG = new Uint8Array(NP);
const FB = new Uint8Array(NP);
// the candles: state (0 none, 1 catching, 2 burning, 3 guttering), cell, age, life, wait, flicker
const CS = new Int32Array(MAXC);
const CX = new Int32Array(MAXC);
const CY = new Int32Array(MAXC);
const CA = new Int32Array(MAXC);
const CLF = new Int32Array(MAXC);
const CW = new Int32Array(MAXC);
const CK = new Int32Array(MAXC);
const CF = new Int32Array(MAXC); // how strong its flame is now, 4096ths
const CD = new Int32Array(MAXC); // how much air reaches it down its chimney, 4096ths
const CT = new Int32Array(MAXC); // the slow sway of its flame, and where the sway is going
const CV = new Int32Array(MAXC);
// cracks the warmth opens in the ice: where one starts (LEDs), its heading (256ths of an LED a step along it),
// how long it is, how long it has grown and how much light it still catches
const MAXK = 12;
const KX = new Int32Array(MAXK);
const KY = new Int32Array(MAXK);
const KDX = new Int32Array(MAXK);
const KDY = new Int32Array(MAXK);
const KL = new Int32Array(MAXK);
const KA = new Int32Array(MAXK);
const KS = new Int32Array(MAXK);

function newState() {
  return { seed: 1, k1: 0, k2: 2048, k3: 0, k4: 245, ex: 0, fs: 0, palBg: -1, steps: 0, tacc: 0, init: false };
}
function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 1024)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

const open = (c) => MASK[c] !== 1 || IC[c] < AIRTH;
// where a candle stood the hollow takes on the ice of the walls beside it, still open
function seal(c) {
  const a = (IC[c - 1] + IC[c + 1]) >> 1;
  const v = a > AIRTH - 1 ? AIRTH - 1 : a;
  if (IC[c] < v) IC[c] = v;
}
function give(c, v) {
  if (MASK[c] !== 1) {
    if (c < BY0 * GW) SM[c] += v;
    return;
  }
  if (IC[c] < AIRTH) HN[c] += v;
  else EX[c] += v;
}

function place(st, i) {
  let bx = 0;
  let by = 0;
  let best = -1;
  for (let k = 0; k < 4; k++) {
    const x = BX0 + 2 + rndInt(st, BX1 - BX0 - 4);
    const y = BY0 + 6 + rndInt(st, BY1 - BY0 - 9);
    let far = 99;
    for (let j = 0; j < MAXC; j++) {
      if (j === i || CS[j] === 0) continue;
      let d = CX[j] - x;
      if (d < 0) d = -d;
      if (d < far) far = d;
    }
    if (far > best) {
      best = far;
      bx = x;
      by = y;
    }
  }
  // a candle lit inside an old hollow stands on its floor
  for (let k = 0; k < 3 && by + 1 < BY1 && IC[(by + 1) * GW + bx] < AIRTH; k++) by++;
  CX[i] = bx;
  CY[i] = by;
  CS[i] = 1;
  CA[i] = 0;
  CF[i] = 0;
  CD[i] = 0;
  CV[i] = 0;
  CT[i] = 0;
  const life = pow2(900, (st.k4 * 7) >> 2);
  CLF[i] = (life * (3072 + rndInt(st, 2048))) >> 12;
  IC[by * GW + bx] = 0;
  IC[(by - 1) * GW + bx] = 0;
}

// one cell of a light sweep: the faces of the block send most of the light that reaches them back in, and the
// night outside takes only what they let through
function glow(c) {
  if (SRC[c] > 0) {
    LT[c] = SRC[c];
    return;
  }
  if (INNER[c]) LT[c] = (((LT[c - 1] + LT[c + 1] + LT[c - GW] + LT[c + GW]) >> 2) * TR[c]) >> 12;
  else if (MASK[c] === 1) {
    const own = (LT[c] * 3900) >> 12;
    const a = MASK[c - 1] === 1 ? LT[c - 1] : own;
    const b = MASK[c + 1] === 1 ? LT[c + 1] : own;
    const u = MASK[c - GW] === 1 ? LT[c - GW] : own;
    const d = MASK[c + GW] === 1 ? LT[c + GW] : own;
    LT[c] = (((a + b + u + d) >> 2) * TR[c]) >> 12;
  } else LT[c] = (((LT[c - 1] + LT[c + 1] + LT[c - GW] + LT[c + GW]) >> 2) * TR[c]) >> 12;
}

function step(st) {
  const n = 1 + ((st.k2 * 7 + 2048) >> 12);
  const fp = 2700 + (((st.k4 + 4096) * 1396) >> 13);
  // the candles
  for (let i = 0; i < MAXC; i++) {
    if (CS[i] === 0) {
      if (i < n) {
        if (CW[i] > 0) CW[i]--;
        else place(st, i);
      }
      continue;
    }
    CA[i]++;
    CK[i] += (rndInt(st, 1024) - 512 - CK[i]) >> 2;
    if (rndInt(st, 60) === 0) CT[i] = rndInt(st, 2800) - 1400;
    CV[i] += (CT[i] - CV[i]) >> 5;
    let f;
    if (CS[i] === 1) {
      f = dv(CA[i] * 4096, 120);
      if (CA[i] >= 120) {
        CS[i] = 2;
        f = 4096;
      }
    } else if (CS[i] === 2) {
      f = 4096;
      if (CA[i] >= CLF[i] || i >= n) {
        CS[i] = 3;
        CA[i] = 0;
      }
    } else {
      f = dv((240 - CA[i]) * 4096, 240);
      if (CA[i] >= 240) {
        CS[i] = 0;
        CW[i] = 30 + rndInt(st, 180);
        f = 0;
        seal(CY[i] * GW + CX[i]);
        seal((CY[i] - 1) * GW + CX[i]);
      }
    }
    // a flame under ice starves; the higher its chimney climbs the more air it gets, and all it wants once the
    // chimney is through
    let y = CY[i] - 2;
    const x = CX[i];
    while (y >= BY0 && MASK[y * GW + x] === 1 && IC[y * GW + x] < AIRTH) y--;
    const reach = y < BY0 || MASK[y * GW + x] !== 1 ? 4096 : dv((CY[i] - 2 - y) * 4096, CY[i] - 1 - BY0);
    CD[i] += (reach - CD[i]) >> 5;
    const fl = CS[i] === 3 ? CK[i] : CK[i] >> 3;
    const air = 1400 + ((CD[i] * 2696) >> 12);
    CF[i] = (((((f * fp) >> 12) * air) >> 12) * (4096 + fl + CV[i])) >> 12;
  }

  // hot air: each open cell sends most of its heat up and a little to each side; ice it meets is warmed
  for (let i = 0; i < MAXC; i++) if (CS[i] !== 0) HT[(CY[i] - 1) * GW + CX[i]] += (CF[i] * 1600) >> 12;
  for (let y = BY0; y < BY1; y++) {
    for (let x = BX0; x < BX1; x++) {
      const c = y * GW + x;
      if (MASK[c] !== 1 || IC[c] >= AIRTH) continue;
      let h = HT[c];
      if (h <= 0) continue;
      h -= h >> 6;
      const up = c - GW;
      let tu;
      let ts;
      if (open(up)) {
        tu = (h * 29) >> 5;
        ts = h >> 5;
      } else {
        tu = h >> 1;
        ts = h >> 3;
      }
      give(up, tu);
      give(c - 1, ts);
      give(c + 1, ts);
      HN[c] += h - tu - ts - ts;
    }
  }
  for (let c = BY0 * GW; c < BY1 * GW; c++) {
    HT[c] = HN[c];
    HN[c] = 0;
  }

  // melting, and the cold closing what is not warmed; then how much light each cell passes on
  const ab = 2 + (((4096 - st.k3) * 20) >> 12) + (st.k3 < 0 ? (-st.k3 * 8) >> 12 : 0);
  const mk = pow2(2000, -((st.k1 * 3) >> 1));
  const fz = pow2(768, st.k1 * 2);
  for (let y = BY0; y < BY1; y++) {
    for (let x = BX0; x < BX1; x++) {
      const c = y * GW + x;
      if (MASK[c] !== 1) continue;
      let v = IC[c];
      const e = EX[c];
      if (e > 0) {
        v -= (((e * mk) >> 12) * HD[c]) >> 12;
        if (v < 0) v = 0;
        EX[c] = 0;
      }
      if (v < 4096 && HT[c] < 40) {
        let nb = v >= AIRTH ? 2 : 0;
        if (IC[c - 1] >= AIRTH && MASK[c - 1] === 1) nb++;
        if (IC[c + 1] >= AIRTH && MASK[c + 1] === 1) nb++;
        if ((IC[c - GW] >= AIRTH && MASK[c - GW] === 1)) nb++;
        if (MASK[c + GW] === 2 || (IC[c + GW] >= AIRTH && MASK[c + GW] === 1)) nb++;
        const inc = (fz * nb) >> 10;
        v += inc;
        if (v > 4096) v = 4096;
        let cl = CL[c] + inc * 2;
        CL[c] = cl > 4096 ? 4096 : cl;
      }
      IC[c] = v;
      if (v < AIRTH) TR[c] = 4060;
      else {
        const cl = CL[c] + ((CORE[c] * (4096 - st.k3)) >> 13);
        TR[c] = 4094 - (((ab + ((cl * 12) >> 12)) * v) >> 12);
      }
    }
  }
  if ((st.steps & 7) === 0) for (let c = 0; c < NC; c++) CL[c] -= CL[c] >> 8;
  for (let i = 0; i < MAXC; i++) {
    if (CS[i] === 0) continue;
    IC[CY[i] * GW + CX[i]] = 0;
    IC[(CY[i] - 1) * GW + CX[i]] = 0;
    TR[CY[i] * GW + CX[i]] = 4060;
  }

  // light: a sweep every other step, each way in turn, the flames held at their brightness
  if ((st.steps & 1) === 0) {
    for (let i = 0; i < MAXC; i++) if (CS[i] !== 0) SRC[(CY[i] - 1) * GW + CX[i]] = CF[i] * 64;
    if (st.steps & 2) for (let y = GH - 2; y >= 1; y--) for (let x = GW - 2; x >= 1; x--) glow(y * GW + x);
    else for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) glow(y * GW + x);
    for (let i = 0; i < MAXC; i++) if (CS[i] !== 0) SRC[(CY[i] - 1) * GW + CX[i]] = 0;
  }
  // now and then the warmed ice cracks beside a chimney, all at once, and the crack fades as it fills
  for (let k = 0; k < MAXK; k++) {
    if (KS[k] > 0) {
      KA[k]++;
      KS[k] -= 1 + (KS[k] >> 10);
      if (KS[k] < 0) KS[k] = 0;
    }
  }
  if (rndInt(st, 50) === 0) {
    const i = rndInt(st, MAXC);
    if (CS[i] === 2) {
      let k = 0;
      for (let j = 1; j < MAXK; j++) if (KS[j] < KS[k]) k = j;
      const a = rndInt(st, 65536);
      KX[k] = CX[i] * 2 + rndInt(st, 9) - 4;
      KY[k] = CY[i] * 2 - 2 - rndInt(st, 24);
      KDX[k] = sn(a + 16384) >> 6;
      KDY[k] = sn(a) >> 6;
      KL[k] = 8 + rndInt(st, 22);
      KA[k] = 0;
      KS[k] = 4096;
    }
  }
  // the steam rises, spreads a little and thins in the cold
  for (let y = 0; y < BY0; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const c = y * GW + x;
      const below = y + 1 < BY0 ? SM[c + GW] : 0;
      let v = SM[c] + ((below - SM[c]) >> 3) + ((SM[c - 1] + SM[c + 1] - 2 * SM[c]) >> 4);
      v -= v >> 5;
      SM[c] = v < 0 ? 0 : v;
    }
  }
  // the eye settles to how much flame there is
  let sum = 0;
  for (let i = 0; i < MAXC; i++) sum += CF[i];
  const ex = sum > 0 ? lg(sum) - 3072 : -384;
  st.ex += (((ex < -384 ? -384 : ex) << 4) - st.ex) >> 7;
  st.steps++;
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
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}
function begin(st) {
  st.seed = rnd32() | 1;
  for (let c = 0; c < NC; c++) {
    IC[c] = MASK[c] === 1 ? 4096 : 0;
    CL[c] = 0;
    HT[c] = 0;
    HN[c] = 0;
    LT[c] = 0;
    EX[c] = 0;
  }
  for (let c = 0; c < BY0 * GW; c++) SM[c] = 0;
  for (let j = 0; j < 9 * 17; j++) LAT[j] = rndInt(st, 4096);
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const lx = x >> 2;
      const ly = y >> 2;
      const fx = (x & 3) * 64;
      const fy = (y & 3) * 64;
      const a = LAT[ly * 9 + lx];
      const b = LAT[ly * 9 + lx + 1];
      const c = LAT[ly * 9 + 9 + lx];
      const d = LAT[ly * 9 + 9 + lx + 1];
      const top = a + (((b - a) * fx) >> 8);
      const bot = c + (((d - c) * fx) >> 8);
      const v = top + (((bot - top) * fy) >> 8);
      HD[y * GW + x] = 2400 + ((v * 2400) >> 12) + rndInt(st, 500);
    }
  }
  st.fs = next(st);
  for (let p = 0; p < NP; p++) {
    const r = rndInt(st, 4096);
    BUB[p] = r < 200 ? 60 + rndInt(st, 196) : 0;
  }
  for (let i = 0; i < MAXC; i++) {
    CS[i] = 0;
    CX[i] = 0;
    CY[i] = 0;
    CA[i] = 0;
    CLF[i] = 0;
    CK[i] = 0;
    CF[i] = 0;
    CD[i] = 0;
    CT[i] = 0;
    CV[i] = 0;
    CW[i] = rndInt(st, 400);
  }
  for (let k = 0; k < MAXK; k++) {
    KS[k] = 0;
    KA[k] = 0;
  }
  for (let k = 0; k < PRE; k++) step(st);
}

function layPalette(bg) {
  for (let mq = 0; mq <= 16; mq++) {
    const m = mq << 8;
    const q = (m * (4096 - m)) >> 12;
    const qq = (q * q) >> 10;
    for (let t = 0; t < 256; t++) {
      const ti = t * 3;
      let r = HOLP[ti] + (((ICEP[ti] - HOLP[ti]) * m) >> 12);
      let g = HOLP[ti + 1] + (((ICEP[ti + 1] - HOLP[ti + 1]) * m) >> 12);
      let b = HOLP[ti + 2] + (((ICEP[ti + 2] - HOLP[ti + 2]) * m) >> 12);
      const rim = (((qq * t) >> 11) * (2048 + (bg >> 1))) >> 12;
      r += rim;
      g += (rim * 7) >> 3;
      b += (rim * 5) >> 3;
      PAL[mq * 256 + t] = (r > 255 ? 255 : r) | ((g > 255 ? 255 : g) << 8) | ((b > 255 ? 255 : b) << 16);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const sci = 2000 - ((st.k3 * 1400) >> 12);
  const bg = 4096 - sci;
  if (bg !== st.palBg) {
    st.palBg = bg;
    layPalette(bg);
  }
  // how bright each cell looks
  for (let c = 0; c < NC; c++) {
    const m = MASK[c];
    const l = LT[c] >> 3;
    let v;
    let mm = 4096;
    if (m === 1) {
      // a hollow with its flame's hot air in it glows with the flame; one gone cold is a dark slot in the ice
      const ic = IC[c];
      let h = HT[c];
      if (HT[c - 1] > h) h = HT[c - 1];
      if (HT[c + 1] > h) h = HT[c + 1];
      if (HT[c - GW] > h) h = HT[c - GW];
      if (HT[c - 2 * GW] > h) h = HT[c - 2 * GW];
      const w = h >= 512 ? 4096 : h * 8;
      const cl = CL[c] + ((CORE[c] * (4096 - st.k3)) >> 13);
      const vi = (l * (sci + ((cl * 4000) >> 12))) >> 13;
      const va = (l * (1024 + ((3072 * w) >> 12))) >> 12;
      v = va + (((vi - va) * ic) >> 12) + (FACE[c] ? 300 : 60);
      mm = ic + (((((4096 - ic) * (4096 - w)) >> 12) * 3) >> 2);
    } else if (m === 2) v = (l * 5) >> 2;
    else if (c < BY0 * GW) {
      const s = SM[c];
      v = ((l * 3) >> 2) + s;
      mm = 4096 - (s > 4096 ? 2048 : s >> 1);
    } else v = (l * 3) >> 2;
    let t = ((lg(v + 40) - 1536 - ((st.ex * EXA) >> 16)) * 33) >> 8;
    t = t < 0 ? 0 : t > 255 ? 255 : t;
    VV[c] = t;
    MM[c] = mm;
  }
  for (let cy = 0; cy < GH; cy++) {
    for (let x = 0; x < W; x++) {
      const fx = FXT[x];
      const c = cy * GW + IXT[x];
      RV[cy * W + x] = VV[c] + (((VV[c + 1] - VV[c]) * fx) >> 8);
      RM[cy * W + x] = MM[c] + (((MM[c + 1] - MM[c]) * fx) >> 8);
    }
  }
  for (let y = 0; y < H; y++) {
    let gy = y * 128 - 64;
    if (gy < 0) gy = 0;
    let iy = gy >> 8;
    let fy = gy & 255;
    if (iy >= GH - 1) {
      iy = GH - 2;
      fy = 255;
    }
    const r0 = iy * W;
    const r1 = r0 + W;
    // how much of it is ice changes by whole cells down the column; the brightness runs smooth
    const rn = fy < 128 ? r0 : r1;
    for (let x = 0; x < W; x++) {
      const v0 = RV[r0 + x];
      const t = v0 + (((RV[r1 + x] - v0) * fy) >> 8);
      const m = RM[rn + x];
      const col = PAL[((m + 128) >> 8) * 256 + t];
      const p = y * W + x;
      const bb = BUB[p];
      if (bb && m > 2048) {
        const s = (((bb * t) >> 8) * bg) >> 12;
        const r = (col & 255) + (s >> 1);
        const g = ((col >> 8) & 255) + s;
        const b = (col >> 16) + s;
        FR[p] = r > 255 ? 255 : r;
        FG[p] = g > 255 ? 255 : g;
        FB[p] = b > 255 ? 255 : b;
      } else {
        FR[p] = col & 255;
        FG[p] = (col >> 8) & 255;
        FB[p] = col >> 16;
      }
    }
  }
  // rime on the outside of the block, as deep as the night is cold, lit by what light gets out
  const fd = ((st.k1 + 4096) * 4) >> 13;
  if (fd > 0) {
    for (let y = 12 - fd; y < 122; y++) {
      const dy = y < 12 ? 12 - y : 0;
      for (let x = 0; x < W; x++) {
        if (y >= 12 && x === 4) x = 60;
        const dx = x < 4 ? 4 - x : x > 59 ? x - 59 : 0;
        const d = dx > dy ? dx : dy;
        if (d < 1 || d > fd) continue;
        const h = Math.imul((y * W + x) ^ st.fs, 0x9e3779b1) >>> 24;
        if (h <= 20 + d * 50) continue;
        const c = ((y < 12 ? 12 : y) >> 1) * GW + ((x < 4 ? 4 : x > 59 ? 59 : x) >> 1);
        let b = (((h >> 1) + 30) * (20 + VV[c])) >> 8;
        if (b > 255) b = 255;
        const p = y * W + x;
        const r = (b * 13) >> 4;
        const g = (b * 15) >> 4;
        if (FR[p] < r) FR[p] = r;
        if (FG[p] < g) FG[p] = g;
        if (FB[p] < b) FB[p] = b;
      }
    }
  }
  // the cracks, bright where the light inside reaches them
  for (let k = 0; k < MAXK; k++) {
    if (KS[k] === 0) continue;
    let len = KA[k] * 3;
    if (len > KL[k]) len = KL[k];
    let px = (KX[k] << 8) + 128;
    let py = (KY[k] << 8) + 128;
    for (let j = 0; j < len; j++) {
      const x = px >> 8;
      const y = py >> 8;
      px += KDX[k];
      py += KDY[k];
      if (x < 0 || x >= W || y < 0 || y >= H) break;
      const c = (y >> 1) * GW + (x >> 1);
      if (MASK[c] !== 1 || IC[c] < AIRTH) break;
      const p = y * W + x;
      const s = dv(((VV[c] * KS[k]) >> 12) * (KL[k] - j + 4), KL[k] + 4);
      let r = FR[p] + ((s * 3) >> 2);
      let g = FG[p] + s;
      let b = FB[p] + s;
      FR[p] = r > 255 ? 255 : r;
      FG[p] = g > 255 ? 255 : g;
      FB[p] = b > 255 ? 255 : b;
    }
  }
  // the candles and their flames
  for (let i = 0; i < MAXC; i++) {
    if (CS[i] === 0) continue;
    const x0 = CX[i] * 2;
    const y0 = CY[i] * 2;
    const f = CF[i];
    // the wax, lit through from the flame on top of it, the side away from the light darker, dull while the wick is only catching or dying
    const lw = f > 4096 ? 4096 : f;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const p = (y0 + dy) * W + x0 + dx;
        const s = ((1024 + ((lw * 3) >> 2)) * (dy ? 150 : 230)) >> 12;
        FR[p] = 40 + ((s * (dx ? 200 : 255)) >> 8);
        FG[p] = 30 + ((s * (dx ? 160 : 210)) >> 8);
        FB[p] = 20 + ((s * (dx ? 100 : 140)) >> 8);
      }
    }
    // the flame: blue at its root, white, yellow, and an orange tip that leans with the flicker
    const hf = (f * (5 + (CK[i] >> 8))) >> 12;
    if (hf === 0 && y0 >= 1) {
      // too small a flame to stand: an ember on the wick
      const e = 90 + ((lw * 120) >> 10);
      const er = e > 255 ? 255 : e;
      for (let dx = 0; dx < 2; dx++) {
        const p = (y0 - 1) * W + x0 + dx;
        FR[p] = er;
        FG[p] = (er * 110) >> 8;
        FB[p] = (er * 20) >> 8;
      }
    }
    for (let k = 0; k < hf; k++) {
      const y = y0 - 1 - k;
      if (y < 0) break;
      const top = k >= 2;
      const g = k === 0 ? 225 : k === 1 ? 240 : k === 2 ? 200 : k === 3 ? 140 : 90;
      const b = k === 0 ? 210 : k === 1 ? 190 : k === 2 ? 90 : k === 3 ? 40 : 15;
      const r = k === 0 ? 180 : 255;
      for (let dx = 0; dx < 2; dx++) {
        if (top && dx === (CK[i] > 0 ? 0 : 1)) continue;
        const p = y * W + x0 + dx;
        FR[p] = r;
        FG[p] = g;
        FB[p] = b;
      }
    }
  }
  for (let p = 0; p < NP; p++) display.setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
}
