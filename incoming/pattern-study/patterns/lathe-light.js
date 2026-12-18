// ===== Patternflow pattern =====
// Title:   Lathe Light
// Family:  cymbal
// Idea:    A drum kit seen from straight above under three stage lights, where the lathe grooves cut round every cymbal turn each light into a bright spoke through its middle, so a hit that rocks a cymbal on its stand swings its spokes round, the ring that follows shivers and widens them, and they settle back as the cymbal stills, while the drummer's sections change the gels and walk the lights round the kit.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 594
// Round:   594
// ===============================
// @matrix 64x128
// @knobs Finish=-1..1, Cymbals=0..4, Feel=-1..1, Spread=-1..1
//
// Knob 1: Finish. The cymbals' surface. At -1 raw and hammered: a dull sheen with every hammer dimple glinting on its own as the light catches it. At the opening lathed: each light stands as a spoke through the bell. At 1 brilliant: a dark mirror holding one sharp reflection of each light, which slides across the bronze as the cymbal rocks.
// Knob 2: Cymbals. How many cymbals the kit carries: 2, 3, 4 at the opening, 5 or 6 (ride, crash, hi-hat, splash, china, a second crash).
// Knob 3: Feel. How the drummer plays. At -1 brushes and a slow ballad: soft strokes and a brush stirring the ride, the spokes only sway. At the opening a steady groove with a crash at each new section. At 1 hard and busy: crashes on the downbeats, china and splash accents, the cymbals thrown about on their stands.
// Knob 4: Spread. How far apart the three lights hang. At -1 together, so their spokes lie on one line and add up nearly white. At the opening a fan of three colours. At 1 sixty degrees apart, an even six-pointed star on every cymbal.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 300;
const NCY = 6, NDR = 4, NL = 3;
const NFOR = [2, 3, 4, 5, 6];

// cymbals, from above, the drummer below the panel's foot: ride, crash, hi-hat, splash, china, second crash
const CX = [44, 20, 12, 48, 44, 12];
const CY = [86, 28, 101, 52, 14, 66];
const CR = [19, 17, 11, 10, 13, 12];
const CHT = [2, 5, 3, 6, 7, 4]; // which lies over which
const BELQ = [18, 14, 10, 10, 14, 12]; // the bell's radius, quarter LEDs
const RCV = [46, 40, 30, 26, -34, 38]; // the bow's curvature, LEDs; the china's edge turns up
const TINT = [
  [236, 158, 66], [255, 182, 84], [250, 190, 96], [255, 200, 112], [214, 124, 62], [246, 172, 78],
];
// rocking on the stand: spring, damping and the wobble's turn, of 65536 a tick; how long the ring lasts; how far a hit throws it
const KSP = [460, 870, 6468, 1841, 719, 760];
const KDA = [546, 874, 5461, 1820, 1092, 800];
const KPR = [500, 900, 0, 1200, 700, 850];
const KRD = [137, 364, 2731, 910, 546, 328];
const KRE = [150, 256, 90, 280, 230, 240];

// drums under them: snare, two toms, floor tom
const DX = [27, 25, 40, 51];
const DY = [108, 72, 64, 114];
const DRR = [12, 9, 10, 12];

// the gels, three lights each
const PALS = [
  [255, 150, 40, 235, 50, 190, 50, 190, 255],
  [255, 60, 40, 70, 90, 255, 235, 235, 220],
  [60, 255, 110, 160, 70, 255, 255, 190, 60],
  [255, 205, 130, 255, 160, 90, 245, 225, 190],
  [255, 90, 160, 40, 230, 200, 255, 215, 70],
];

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
const K_P = [600, 3600, 6000]; // how sharp a spoke is
const K_WL = [70, 256, 90]; // how strong the spokes are, of 256
const K_WB = [0, 40, 256]; // the mirror's reflections
const K_WH = [256, 30, 0]; // the hammer dimples' glints
const K_KB = [300, 256, 150]; // the bronze under the light
const K_GAIN = [110, 256, 360]; // how hard the drummer hits
const K_BPM = [72, 110, 138];
const K_GAP = [0, 5461, 10923]; // between two lights, of 65536 a turn

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << ((31 - Math.clz32(n)) & ~1);
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// tables that never change
const ST = new Int32Array(256), CT = new Int32Array(256); // sine and cosine at 256 angles
const EXPT = new Uint8Array(256); // 255 e^(-i/32)
const ANGT = new Uint8Array(51 * 51); // the angle of each offset up to 25 LEDs, of 256 a turn
const RQT = new Uint8Array(51 * 51); // and its length, quarter LEDs
const BELLK = [64, 128, 64, 128, 256, 128, 64, 128, 64]; // a glint's 3 by 3
{
  for (let a = 0; a < 256; a++) {
    ST[a] = sinQ(a * 256);
    CT[a] = cosQ(a * 256);
  }
  let v = 255 * 65536;
  for (let i = 0; i < 256; i++) {
    EXPT[i] = (v + 32768) >>> 16;
    v = Math.floor((v * 63520) / 65536);
  }
  for (let dy = -25; dy <= 25; dy++) {
    for (let dx = -25; dx <= 25; dx++) {
      let best = 0, bd = -2147483647;
      for (let a = 0; a < 256; a++) {
        const d = dx * CT[a] + dy * ST[a];
        if (d > bd) {
          bd = d;
          best = a;
        }
      }
      const k = (dy + 25) * 51 + dx + 25;
      ANGT[k] = dx === 0 && dy === 0 ? 0 : best;
      RQT[k] = isqrt((dx * dx + dy * dy) * 16);
    }
  }
}

const RQN = 80; // quarter-LED radii a cymbal's tables hold

function newState() {
  return {
    init: 0, rs: 1, acc: 0,
    fv: 0, nk: 2, ev: 0, gv: 15, n: 4,
    // the picture, and what does not move between frames
    FB: new Uint8Array(W * H * 3),
    BASE: new Uint8Array(W * H * 3),
    OWN: new Uint8Array(W * H), ANG: new Uint8Array(W * H), RQ: new Uint8Array(W * H), SHD: new Uint8Array(W * H),
    // each cymbal's radial profiles: the bronze, and how strongly a spoke shows
    BRT: new Uint8Array(NCY * RQN), SWT: new Uint8Array(NCY * RQN),
    HB: new Uint8Array(NDR * 64),
    // rocking: tilt and its speed, Q14 radians; the ring, Q16; the shimmer's two phases
    TX: new Int32Array(NCY), TY: new Int32Array(NCY), VX: new Int32Array(NCY), VY: new Int32Array(NCY),
    RG: new Int32Array(NCY), P1: new Int32Array(NCY), P2: new Int32Array(NCY), P3: new Int32Array(NCY),
    BETA: new Int32Array(NCY), BOOST: new Int32Array(NCY),
    // hammer dimples: their cymbal, offset, and the slope they would have on a cymbal at rest, Q14
    DC: new Uint8Array(256), DDX: new Int32Array(256), DDY: new Int32Array(256), DSX: new Int32Array(256), DSY: new Int32Array(256), ND: 0,
    // the drummer
    ph: 0, inc: 0, step: 0, bar: 0, secLeft: 0, secType: 0, fill: 0, first: 1, prevBreak: 0,
    chokeT: 0, chokeC: 0, swirl: 0,
    // the lights
    pal: 0, opal: 0, fade: 256, phiC: 0, phiT: 0,
    LP: new Int32Array(NL), LE: new Int32Array(NL),
  };
}

// which cymbal or drum each LED shows, its angle and radius from that middle, and the floor
function rebuild(s) {
  const OWN = s.OWN, ANG = s.ANG, RQ = s.RQ, SHD = s.SHD, BASE = s.BASE;
  const n = s.n;
  OWN.fill(255);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let top = -1, th = -1;
      for (let c = 0; c < n; c++) {
        const dx = x - CX[c], dy = y - CY[c], r = CR[c];
        if (dx < -25 || dx > 25 || dy < -25 || dy > 25) continue;
        if (dx * dx + dy * dy > r * r + r) continue;
        if (CHT[c] > th) {
          th = CHT[c];
          top = c;
        }
      }
      if (top >= 0) {
        const k = (y - CY[top] + 25) * 51 + x - CX[top] + 25;
        OWN[i] = top;
        ANG[i] = ANGT[k];
        RQ[i] = RQT[k];
        continue;
      }
      // the floor, or a drum; darker where a cymbal hangs over it
      let shade = 256;
      for (let c = 0; c < n; c++) {
        const dx = x - CX[c] - 2, dy = y - CY[c] - 3, r = CR[c];
        if (dx * dx + dy * dy <= r * r) shade = 150;
      }
      SHD[i] = shade > 255 ? 255 : shade;
      let dr = -1;
      for (let d = 0; d < NDR; d++) {
        const dx = x - DX[d], dy = y - DY[d], r = DRR[d];
        if (dx * dx + dy * dy <= r * r + r) dr = d;
      }
      const j = i * 3;
      if (dr >= 0) {
        const k = (y - DY[dr] + 25) * 51 + x - DX[dr] + 25;
        OWN[i] = 8 + dr;
        ANG[i] = ANGT[k];
        RQ[i] = RQT[k];
        BASE[j] = BASE[j + 1] = BASE[j + 2] = 0;
      } else {
        const v = 5 + ((x * 7 + y * 13) & 3);
        BASE[j] = (v * shade) >> 8;
        BASE[j + 1] = ((v - 1) * shade) >> 8;
        BASE[j + 2] = ((v + 4) * shade) >> 8;
      }
    }
  }
}

function tables(s) {
  for (let c = 0; c < NCY; c++) {
    const top = CR[c] * 4, bq = BELQ[c];
    for (let q = 0; q < RQN; q++) {
      let b, w;
      if (q < bq) {
        b = 226 - ((q * 30) / bq | 0);
        w = 0;
      } else if (q < bq + 4) {
        b = 118;
        w = 0;
      } else {
        const ripple = (sinQ(q * 4681) * 14) >> 14;
        b = (c === 4 ? 150 : 172) + ripple;
        w = q < bq + 10 ? ((q - bq - 4) * 256) / 6 | 0 : 256;
        if (q >= top - 3) {
          b = c === 4 ? 190 : 122;
          w = 180;
        }
      }
      s.BRT[c * RQN + q] = b;
      s.SWT[c * RQN + q] = w > 255 ? 255 : w;
    }
  }
  for (let d = 0; d < NDR; d++) {
    for (let q = 0; q < 64; q++) {
      // a coated head: a little brighter toward its rim, a worn patch in the middle
      let v = 150 + ((q * 40) / (DRR[d] * 4) | 0);
      if (q < 10) v -= 30;
      s.HB[d * 64 + q] = v > 255 ? 255 : v;
    }
  }
}

// where the drummer is: each cymbal's hits come from that side
function aimAt(c) {
  const dx = 32 - CX[c], dy = 170 - CY[c];
  let best = 0, bd = -2147483647;
  for (let a = 0; a < 256; a++) {
    const d = dx * CT[a] + dy * ST[a];
    if (d > bd) {
      bd = d;
      best = a;
    }
  }
  return best * 256;
}

function hit(s, c, str) {
  if (c >= s.n) return;
  const g = at3(K_GAIN, s.ev);
  const imp = (((420 * str) >> 8) * KRE[c] >> 8) * g >> 8;
  const b = s.BETA[c] + rndi(s, 4096) - 2048;
  s.VX[c] -= (imp * cosQ(b)) >> 14;
  s.VY[c] -= (imp * sinQ(b)) >> 14;
  let rg = (str * KRE[c] * g) >> 8;
  if (rg > 65536) rg = 65536;
  if (rg > s.RG[c]) s.RG[c] = rg;
}

function section(s) {
  const f = s.ev;
  const wasBreak = s.secType === 2 && !s.first;
  const r = rndi(s, 256);
  const heavy = (f + 256) >> 3; // 0 to 64
  if (!s.first && !wasBreak && r < 22) {
    s.secType = 2;
    s.secLeft = 1 + rndi(s, 2);
  } else {
    s.secType = r < 22 + heavy ? 3 : rndi(s, 2);
    s.secLeft = 4 + rndi(s, 3) * 4;
  }
  let bpm = at3(K_BPM, f) + rndi(s, 17) - 8;
  if (s.secType === 3) bpm -= 10;
  s.inc = ((bpm * 65536) / 1800) | 0;
  s.fill = rndi(s, 512) < f + 256 ? 1 : 0;
  s.opal = s.pal;
  s.pal = (s.pal + 1 + rndi(s, 4)) % 5;
  s.fade = s.first ? 256 : 0;
  s.phiT = rndi(s, 65536);
  if (s.first) s.phiC = s.phiT;
  s.prevBreak = wasBreak ? 1 : 0;
  s.first = 0;
}

// one eighth note
function eighth(s) {
  const f = s.ev, st = s.step, t = s.secType;
  if (st === 0 && s.bar === 0) {
    if (t !== 2) {
      hit(s, 1, 255);
      if (s.prevBreak) {
        hit(s, 5, 255);
        hit(s, 3, 230);
        hit(s, 4, 230);
        hit(s, 0, 200);
      } else if (f > 0 && rndi(s, 256) < f) hit(s, 5, 220);
      if (!s.prevBreak && t !== 3 && rndi(s, 5) === 0) {
        s.chokeC = 1;
        s.chokeT = 30 + rndi(s, 40);
      }
    }
    return;
  }
  if (t === 2) return;
  if (s.fill && s.secLeft === 1 && st >= 4) return; // the drums take the last half bar
  const busy = (f + 256) >> 1; // 0 to 256
  if (t === 0) {
    const open = rndi(s, 1024) < busy ? 1 : 0;
    hit(s, 2, open ? 230 : st & 1 ? 80 : 140);
    if (st === 0 && (s.bar & 3) === 0) hit(s, 1, 200);
  } else if (t === 1) {
    if ((st & 1) === 0) hit(s, 0, 170);
    else if (rndi(s, 512) < busy) hit(s, 0, 100);
    if (st === 2 || st === 6) hit(s, 2, 50);
  } else {
    if ((st & 1) === 0) hit(s, 1, 150);
    if ((st === 2 || st === 6) && f > 0) hit(s, 4, 120 + (f >> 1));
  }
  if (rndi(s, 4096) < busy) hit(s, 3, 220);
  if (f > 64 && st === 0 && rndi(s, 256) < f) hit(s, 5, 200);
}

function tick(s) {
  // the drummer's clock
  s.ph += s.inc;
  while (s.ph >= 65536) {
    s.ph -= 65536;
    eighth(s);
    s.step = (s.step + 1) & 7;
    if (s.step === 0) {
      s.bar++;
      s.secLeft--;
      if (s.secLeft <= 0) {
        section(s);
        s.bar = 0;
      }
    }
  }
  if (s.chokeT > 0 && --s.chokeT === 0) {
    s.RG[s.chokeC] = 0;
    s.BOOST[s.chokeC] = 14;
  }
  // brushes stir the ride
  if (s.ev < 0) {
    s.swirl = (s.swirl + 700) & 65535;
    const m = (-s.ev * 3) >> 8;
    s.VX[0] += (m * cosQ(s.swirl)) >> 14;
    s.VY[0] += (m * sinQ(s.swirl)) >> 14;
    if (s.RG[0] < (-s.ev << 6)) s.RG[0] = -s.ev << 6;
  }
  for (let c = 0; c < NCY; c++) {
    let vx = s.VX[c], vy = s.VY[c];
    const tx = s.TX[c], ty = s.TY[c];
    const nvx = vx - ((KSP[c] * tx) >> 16) - ((KDA[c] * vx) >> 16) - ((KPR[c] * vy) >> 16);
    const nvy = vy - ((KSP[c] * ty) >> 16) - ((KDA[c] * vy) >> 16) + ((KPR[c] * vx) >> 16);
    vx = nvx;
    vy = nvy;
    if (s.BOOST[c] > 0) {
      s.BOOST[c]--;
      vx = (vx * 200) >> 8;
      vy = (vy * 200) >> 8;
      s.TX[c] = (tx * 230) >> 8;
      s.TY[c] = (ty * 230) >> 8;
    }
    s.VX[c] = vx;
    s.VY[c] = vy;
    s.TX[c] += vx;
    s.TY[c] += vy;
    s.RG[c] -= (s.RG[c] * KRD[c]) >> 16;
    s.P1[c] = (s.P1[c] + 5134 + c * 311) & 65535;
    s.P2[c] = (s.P2[c] + 6881 - c * 257) & 65535;
    s.P3[c] = (s.P3[c] + 3011) & 65535;
  }
  // the lights glide to where the section wants them and drift there
  const sd = ((s.phiT - s.phiC + 32768) & 65535) - 32768;
  s.phiC = (s.phiC + (sd >> 7)) & 65535;
  for (let l = 0; l < NL; l++) {
    s.LP[l] = (s.LP[l] + 23 + l * 9) & 65535;
    s.LE[l] = (s.LE[l] + 17 + l * 6) & 65535;
  }
  if (s.fade < 256) s.fade += 2;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.fv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.ev = cl(kv[2], -256, 256);
  s.gv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    tables(s);
    for (let c = 0; c < NCY; c++) {
      s.BETA[c] = aimAt(c);
      s.P1[c] = rndi(s, 65536);
      s.P2[c] = rndi(s, 65536);
    }
    for (let l = 0; l < NL; l++) {
      s.LP[l] = rndi(s, 65536);
      s.LE[l] = rndi(s, 65536);
    }
    // hammer dimples over each bow
    let nd = 0;
    for (let c = 0; c < NCY; c++) {
      const m = ((CR[c] * CR[c]) / 6) | 0, rmin = (BELQ[c] >> 2) + 2, rmax = CR[c] - 1;
      for (let k = 0; k < m && nd < 256; k++) {
        const a = rndi(s, 65536);
        const rr = rmin + rndi(s, rmax - rmin + 1);
        s.DC[nd] = c;
        s.DDX[nd] = (rr * cosQ(a) + 8192) >> 14;
        s.DDY[nd] = (rr * sinQ(a) + 8192) >> 14;
        s.DSX[nd] = (((rr << 14) / RCV[c]) | 0) * cosQ(a) >> 14;
        s.DSY[nd] = (((rr << 14) / RCV[c]) | 0) * sinQ(a) >> 14;
        s.DSX[nd] += rndi(s, 6001) - 3000;
        s.DSY[nd] += rndi(s, 6001) - 3000;
        nd++;
      }
    }
    s.ND = nd;
    s.n = NFOR[nk];
    s.nk = nk;
    rebuild(s);
    section(s);
    s.bar = 0;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (nk !== s.nk) {
    s.nk = nk;
    s.n = NFOR[nk];
    rebuild(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

// each cymbal's tables this frame, by angle: the lit bronze and the spokes, per channel
const DFT = new Int32Array(NCY * 256 * 3), SPT = new Int32Array(NCY * 256 * 3);
const RSW = new Int32Array(NCY * RQN);
const RIM = new Int32Array(256 * 3);
// the lights this frame: colour, direction, half vector and its slope
const LC = new Int32Array(NL * 3), LX = new Int32Array(NL), LY = new Int32Array(NL), LZ = new Int32Array(NL);
const HX = new Int32Array(NL), HY = new Int32Array(NL), HZ = new Int32Array(NL), SX = new Int32Array(NL), SY = new Int32Array(NL);
const LA = new Int32Array(NL);
const ETX = new Int32Array(NCY), ETY = new Int32Array(NCY);

function blob(s, c, x, y, r, g, b) {
  const FB = s.FB, OWN = s.OWN;
  for (let j = -1; j <= 1; j++) {
    const yy = y + j;
    if (yy < 0 || yy >= H) continue;
    for (let k = -1; k <= 1; k++) {
      const xx = x + k;
      if (xx < 0 || xx >= W) continue;
      const i = yy * W + xx;
      if (OWN[i] !== c) continue;
      const kv = BELLK[(j + 1) * 3 + k + 1], o = i * 3;
      const nr = FB[o] + ((r * kv) >> 8), ng = FB[o + 1] + ((g * kv) >> 8), nb = FB[o + 2] + ((b * kv) >> 8);
      FB[o] = nr > 255 ? 255 : nr;
      FB[o + 1] = ng > 255 ? 255 : ng;
      FB[o + 2] = nb > 255 ? 255 : nb;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB, BASE = s.BASE, OWN = s.OWN, ANG = s.ANG, RQ = s.RQ, SHD = s.SHD;
  const BRT = s.BRT, HB = s.HB;
  const n = s.n, f = s.fv;
  // the lights
  const gap = at3(K_GAP, s.gv);
  for (let l = 0; l < NL; l++) {
    for (let k = 0; k < 3; k++) {
      LC[l * 3 + k] = (PALS[s.opal][l * 3 + k] * (256 - s.fade) + PALS[s.pal][l * 3 + k] * s.fade) >> 8;
    }
    const phi = (s.phiC + (l - 1) * gap + ((sinQ(s.LP[l]) * 2500) >> 14)) & 65535;
    LA[l] = phi;
    const se = 13600 + ((sinQ(s.LE[l]) * 900) >> 14);
    const ce = isqrt(268435456 - se * se);
    const lx = (ce * cosQ(phi)) >> 14, ly = (ce * sinQ(phi)) >> 14, lz = se;
    LX[l] = lx;
    LY[l] = ly;
    LZ[l] = lz;
    const hz0 = lz + 16384;
    const m = isqrt(lx * lx + ly * ly + hz0 * hz0);
    HX[l] = ((lx * 16384) / m) | 0;
    HY[l] = ((ly * 16384) / m) | 0;
    HZ[l] = ((hz0 * 16384) / m) | 0;
    SX[l] = ((HX[l] * 16384) / HZ[l]) | 0;
    SY[l] = ((HY[l] * 16384) / HZ[l]) | 0;
  }
  const P = at3(K_P, f), wL = at3(K_WL, f), wB = at3(K_WB, f), wH = at3(K_WH, f), kb = at3(K_KB, f);
  // each cymbal's tables
  for (let c = 0; c < n; c++) {
    const rg8 = s.RG[c] >> 8;
    const sh = (rg8 * 500) >> 8;
    const tx = s.TX[c] + ((sh * sinQ(s.P1[c])) >> 14), ty = s.TY[c] + ((sh * sinQ(s.P2[c])) >> 14);
    ETX[c] = tx;
    ETY[c] = ty;
    const pe = (P * (256 - ((rg8 * 150) >> 8))) >> 8;
    const tr = (TINT[c][0] * kb) >> 8, tg = (TINT[c][1] * kb) >> 8, tb = (TINT[c][2] * kb) >> 8;
    const base = c * 768;
    for (let a = 0; a < 256; a++) {
      const sa = ST[a], ca = CT[a];
      let sr = 0, sg = 0, sb = 0, dr = 0, dg = 0, db = 0;
      for (let l = 0; l < NL; l++) {
        const gx = HX[l] + ((tx * HZ[l]) >> 14), gy = HY[l] + ((ty * HZ[l]) >> 14);
        const d = (gy * ca - gx * sa) >> 14;
        const idx = (((d * d) >> 14) * pe) >> 10;
        const e = idx < 256 ? EXPT[idx] : 0;
        const lr = LC[l * 3], lg = LC[l * 3 + 1], lb = LC[l * 3 + 2];
        sr += lr * e;
        sg += lg * e;
        sb += lb * e;
        let nl = LZ[l] + ((4000 * ((ca * LX[l] + sa * LY[l]) >> 14)) >> 14) - ((tx * LX[l] + ty * LY[l]) >> 14);
        if (nl < 0) nl = 0;
        dr += (lr * nl) >> 14;
        dg += (lg * nl) >> 14;
        db += (lb * nl) >> 14;
      }
      const o = base + a * 3;
      SPT[o] = (sr * wL) >> 16;
      SPT[o + 1] = (sg * wL) >> 16;
      SPT[o + 2] = (sb * wL) >> 16;
      DFT[o] = ((40 + ((dr * 70) >> 8)) * tr) >> 8;
      DFT[o + 1] = ((40 + ((dg * 70) >> 8)) * tg) >> 8;
      DFT[o + 2] = ((40 + ((db * 70) >> 8)) * tb) >> 8;
    }
    const sw = c * RQN;
    for (let q = 0; q < RQN; q++) {
      const wv = (rg8 * sinQ(q * 2900 - s.P3[c] * 4)) >> 14;
      RSW[sw + q] = (s.SWT[sw + q] * (256 + ((wv * 110) >> 8))) >> 8;
    }
  }
  // the drums' chrome hoops, and the heads in the wash
  for (let a = 0; a < 256; a++) {
    let r = 0, g = 0, b = 0;
    for (let l = 0; l < NL; l++) {
      const ad = ((a - (LA[l] >> 8) + 128) & 255) - 128;
      const idx = (ad * ad * 227) >> 8;
      const e = idx < 256 ? EXPT[idx] : 0;
      r += LC[l * 3] * e;
      g += LC[l * 3 + 1] * e;
      b += LC[l * 3 + 2] * e;
    }
    RIM[a * 3] = r >> 8;
    RIM[a * 3 + 1] = g >> 8;
    RIM[a * 3 + 2] = b >> 8;
  }
  let hr = 0, hg = 0, hb = 0;
  for (let l = 0; l < NL; l++) {
    hr += LC[l * 3];
    hg += LC[l * 3 + 1];
    hb += LC[l * 3 + 2];
  }
  hr = 26 + (hr >> 4);
  hg = 26 + (hg >> 4);
  hb = 30 + (hb >> 4);
  // every LED
  for (let i = 0; i < W * H; i++) {
    const o = OWN[i], j = i * 3;
    if (o === 255) {
      FB[j] = BASE[j];
      FB[j + 1] = BASE[j + 1];
      FB[j + 2] = BASE[j + 2];
    } else if (o < 8) {
      const a = ANG[i], q = RQ[i];
      const t = o * 768 + a * 3, w = RSW[o * RQN + q], b = BRT[o * RQN + q];
      let r = (b * DFT[t] + w * SPT[t]) >> 8;
      let g = (b * DFT[t + 1] + w * SPT[t + 1]) >> 8;
      let bl = (b * DFT[t + 2] + w * SPT[t + 2]) >> 8;
      FB[j] = r > 255 ? 255 : r;
      FB[j + 1] = g > 255 ? 255 : g;
      FB[j + 2] = bl > 255 ? 255 : bl;
    } else {
      const d = o - 8, q = RQ[i], sh = SHD[i];
      let r, g, b;
      if (q >= DRR[d] * 4 - 5) {
        const a = ANG[i] * 3;
        r = 34 + RIM[a];
        g = 34 + RIM[a + 1];
        b = 40 + RIM[a + 2];
      } else {
        const v = HB[d * 64 + q];
        r = (v * hr) >> 8;
        g = (v * hg) >> 8;
        b = (v * hb) >> 8;
      }
      r = (r * sh) >> 8;
      g = (g * sh) >> 8;
      b = (b * sh) >> 8;
      FB[j] = r > 255 ? 255 : r;
      FB[j + 1] = g > 255 ? 255 : g;
      FB[j + 2] = b > 255 ? 255 : b;
    }
  }
  // glints: on every bell, the mirror's reflections, the hammer dimples
  for (let c = 0; c < n; c++) {
    const tx = ETX[c], ty = ETY[c], cx = CX[c], cy = CY[c];
    const bq = BELQ[c];
    for (let l = 0; l < NL; l++) {
      const lr = LC[l * 3], lg = LC[l * 3 + 1], lb = LC[l * 3 + 2];
      const gx = SX[l] + tx, gy = SY[l] + ty;
      // the bell, a tight dome
      const bx = (7 * 16 * gx) >> 14, by = (7 * 16 * gy) >> 14;
      if (bx * bx + by * by < bq * bq * 16) blob(s, c, cx + ((bx + 8) >> 4), cy + ((by + 8) >> 4), (lr * 200) >> 8, (lg * 200) >> 8, (lb * 200) >> 8);
      // the bow as a mirror
      if (wB > 0) {
        const mx = (RCV[c] * 16 * gx) >> 14, my = (RCV[c] * 16 * gy) >> 14;
        const lim = (CR[c] - 1) * 16;
        if (mx * mx + my * my < lim * lim && mx * mx + my * my > bq * bq * 16) {
          blob(s, c, cx + ((mx + 8) >> 4), cy + ((my + 8) >> 4), (lr * wB) >> 8, (lg * wB) >> 8, (lb * wB) >> 8);
        }
      }
    }
  }
  if (wH > 0) {
    for (let k = 0; k < s.ND; k++) {
      const c = s.DC[k];
      if (c >= n) continue;
      const sx = s.DSX[k] - ETX[c], sy = s.DSY[k] - ETY[c];
      let r = 0, g = 0, b = 0;
      for (let l = 0; l < NL; l++) {
        const ex = sx - SX[l], ey = sy - SY[l];
        const idx = ((ex * ex + ey * ey) >> 14) * 9 >> 4;
        if (idx >= 256) continue;
        const e = EXPT[idx];
        r += LC[l * 3] * e;
        g += LC[l * 3 + 1] * e;
        b += LC[l * 3 + 2] * e;
      }
      if (r + g + b < 6000) continue;
      blob(s, c, CX[c] + s.DDX[k], CY[c] + s.DDY[k], (r >> 8) * wH >> 8, (g >> 8) * wH >> 8, (b >> 8) * wH >> 8);
    }
  }
  // the nut on each stand
  for (let c = 0; c < n; c++) {
    const i = CY[c] * W + CX[c];
    if (OWN[i] !== c) continue;
    const j = i * 3;
    FB[j] = 150;
    FB[j + 1] = 150;
    FB[j + 2] = 160;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
