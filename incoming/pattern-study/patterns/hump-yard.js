// ===== Patternflow pattern =====
// Title:   Hump Yard
// Family:  humpyard
// Idea:    A railway classification yard seen from above at night, where freight cars are pushed over the hump one at a time, roll down and are slowed by the retarder, take the switches of a ladder that splits one track into four, six, eight, twelve or sixteen, and run into the string already standing on their bowl track with a flash and a shock that travels down the string, until a shunting engine's headlight climbs the full track from below and tows the string off the panel.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the hump (gravity) classification yard with master retarder, switch ladder and bowl tracks, such as Bailey Yard in Nebraska (1960s, name and year from memory); the drawing and the integer rolling-car simulation original, pattern round 339
// Round:   339
// ===============================
// @matrix 64x128
// @knobs Ladder=-2..2, Grade=0..4, Retarder=-1..1, Blocks=1..12
//
// Knob 1: Ladder. How far the switch ladder splits the track: 4 bowl tracks at -2 (cars 14 LED wide), 6 at -1, 8 at 0, the opening (6 LED wide, three levels of switches), 12 at 1 and 16 at 2 (cars 2 LED wide, four levels). A car is the pitch of its track less 2 LED wide and 1.5 to 2 times as long. Changing it clears the yard and rolls a new one out at once, about six minutes of cars, so the new ladder opens half full.
// Knob 2: Grade. The height of the hump, so the steepness of the slope behind it: a car leaves the crest at 17 LED a second at 0 and 35 at 2, the opening, and 64 at 4. Low, and cars stop within 10 to 25 LED of the bowl's entrance, so every track fills from the top and the engine comes up a long empty track. High, they run the whole 60 LED of the bowl and hit the end of the string at 40 LED a second and more.
// Knob 3: Retarder. How hard the retarder grips. At -1 it is open and every car goes by at the speed the hump gave it: slow ones stop short and leave gaps, fast ones hit the string hard and the shock runs 8 cars down it. At 0, the opening, it takes half of the speed the car does not need. At 1 each car is let go at exactly the speed that brings it to the string at 12 LED a second, so the strings stand close and even. The pair of bars beside the lead lights amber, brighter the more it takes off.
// Knob 4: Blocks. How many cars in a row go to one destination, 1 at the opening (every car drawn alone, a rainbow), up to 12 (blocks of 1 to 23 cars of one colour that stay together, so a track is built of long same-colour lumps and a block too long for its track spills onto the next).
//
// The picture. The panel is the yard from above, hump at the top. One lead track comes down the middle from the top edge over a mound of ballast, passes the retarder (8 LED long, a pair of 2 LED bars) and the switch ladder (28 to 32 rows, each level an S-curve that halves the track) and runs on as the bowl tracks to the bottom edge. The ground is dark blue-grey gravel, mottled in patches 4 to 8 LED across; seven yard lights drop amber pools 26 LED in radius on it, on the rails and on the cars, so no corner stays dark. Each rail is 1 LED, so two neighbouring tracks put a 2 LED line of pale steel between them. A car is a flat coloured roof, brighter on one edge: oxide red, ochre, teal, slate blue and cream, and three dark tank cars (black-green, rust-black and navy) with a round roof that is lightest down the middle. Cars are 1 LED apart.
//
// The rolling. A car is pushed over the crest at 10 LED a second, speeds up on the 11 LED slope by the grade (and by how well it rolls: eight kinds of car, a friction of 5.5 to 12.4 LED a second squared and a hump pull of 80 to 112 percent), coasts to the retarder, and is slowed there to the speed the Retarder knob asks for. It follows its path through the ladder, and in the bowl it brakes by its own friction until it either stops or meets the string. A car meets the string with a 1 LED coupler gap, a short flash and a push of up to 4 LED that goes down the string one car at a time, 45 ms apart, fading by 3/8 LED a car. A car cannot pass the one ahead of it on its track.
//
// The tracks. When the string is too long for the next car, the track is closed and a shunting engine comes up it from below (24 LED a second), couples with a flash and tows the whole string out of the bottom edge, its headlight (two 2 LED lamps and a short beam of amber) in front. The track then opens empty. Which track a car takes is drawn with its block; if that one is closed or full, the block moves to a track that is open. So the yard stays half full: every track goes from empty to full and out again, at different times.
//
// The twin, hump-yard.h, draws the same frames: all integer, a yard of 8 KB of palette indices that a frame copies, paints and turns into colours, microsecond clocks, and one 32-bit draw per random number, esp_random() where this draws Math.random(). The yard is rolled out for 400 s at load, in steps of 80 ms, so the first frame is already a working yard.

const W = 64;
const H = 128;
const NPX = 8192;
const Q = 256; // one LED
const CAP = 24; // cars a track holds
const MAXL = 12; // cars rolling at once
const GAPQ = 256; // coupler gap
const YCQ = 6 * Q; // the crest, as the head of a car passes it
const YTQ = 17 * Q; // the toe of the slope
const YR0Q = 20 * Q; // the retarder
const YR1Q = 27 * Q;
const YL0 = 28; // the first switches
const YSTOP = 112; // where the strings end
const YSTOPQ = YSTOP * Q;
const VPUSH = 10 * Q; // LED a second, Q8
const VW = 12 * Q; // the speed a car should reach the string at
const REL_US = 500000;
const PRE_US = 80000;
const PRE_N = 5000;
const LOCO_APP = 24 * Q;
const LOCO_PULL = 34 * Q;

// the layouts the Ladder knob picks: tracks, pitch, car width, levels of switches, rows of each level
const NTRK = [4, 6, 8, 12, 16];
const PITCH = [16, 10, 8, 5, 4];
const CARW = [14, 8, 6, 3, 2];
const DEPTH = [2, 3, 3, 4, 4];
const SPANS = [16, 12, 0, 0, 14, 9, 7, 0, 14, 9, 7, 0, 12, 9, 6, 5, 12, 9, 6, 5];
// car lengths 1.5, 1.75 and 2 times the width
const CARL = [21, 25, 28, 12, 14, 16, 9, 11, 12, 5, 5, 6, 3, 4, 4];
// colour class of a car, drawn from sixteen
const CLSMAP = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7];
// the yard lights: x, y
const LAMPS = [6, 12, 57, 30, 8, 52, 57, 72, 7, 94, 56, 108, 30, 124, 46, 8, 31, 84];

// palette slots
const G_BASE = 0; // gravel, 4 shades x 6 light levels
const E_BASE = 24; // the hump's ballast, 3 x 6
const R_BASE = 42; // rail, 6
const B_BASE = 48; // retarder bars at rest, 6
const BA_BASE = 54; // retarder bars gripping, 3
const F_BASE = 57; // flash, 4
const L_BASE = 61; // engine body, 6
const A_BASE = 67; // headlight: 0 lamp, 1..7 beam
const C_BASE = 75; // cars: 8 classes x 3 shades x 6 levels

// smoothstep mixed with a line, Q8, 257 steps
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i + ((i * i * (768 - 2 * i)) >> 16)) >> 1;
// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}
// a shock: a push down the string that comes back, 10 ms a step, Q8
const BUMP = new Int32Array(48);
for (let i = 0; i < 48; i++) BUMP[i] = (SIN[((i * 1024) / 20) | 0] * (((48 - i) * (48 - i) * 256) / 2304 | 0)) >> 14;
// one yard light's pool by squared distance over 4, 26 LED across, and how the sum of pools reads as a level
const LTAB = new Int32Array(169);
for (let i = 0; i < 169; i++) LTAB[i] = (((676 - 4 * i) * (676 - 4 * i) * 128) / 456976) | 0;
const LVT = new Uint8Array(256);
for (let i = 0; i < 256; i++) LVT[i] = i >= 235 ? 5 : i >= 160 ? 4 : i >= 95 ? 3 : i >= 45 ? 2 : i >= 15 ? 1 : 0;
// the lights sway on clocks of 30 to 110 s, x and y apart
const LMUL = [71, 91, 52, 116, 70, 148, 44, 83, 97, 61, 127, 39, 109, 57, 79, 101, 66, 135];
const LAMP_AMP = 16;

// the light on car, ground and rail: multiplier Q8 and amber added, by level
const LM = [190, 222, 256, 296, 342, 396];
const LAR = [0, 5, 12, 22, 34, 48];
const LAG = [0, 3, 7, 13, 20, 28];
const LAB = [0, 1, 2, 4, 6, 8];
const GC = [22, 27, 38, 27, 32, 44, 32, 37, 50, 38, 43, 56];
const EC = [60, 52, 46, 46, 40, 38, 34, 30, 33];
const CC = [158, 56, 40, 210, 150, 48, 34, 164, 152, 88, 118, 172, 236, 226, 188, 52, 70, 62, 84, 56, 44, 40, 54, 104];
const SHM = [200, 256, 304];
const PAL = new Uint8Array(256 * 3);
function lit(c, lv, ch) {
  const a = ch === 0 ? LAR[lv] : ch === 1 ? LAG[lv] : LAB[lv];
  const v = ((c * LM[lv]) >> 8) + a;
  return v > 255 ? 255 : v;
}
function setPal(i, r, g, b) {
  PAL[i * 3] = r;
  PAL[i * 3 + 1] = g;
  PAL[i * 3 + 2] = b;
}
for (let lv = 0; lv < 6; lv++) {
  for (let g = 0; g < 4; g++) setPal(G_BASE + g * 6 + lv, lit(GC[g * 3], lv, 0), lit(GC[g * 3 + 1], lv, 1), lit(GC[g * 3 + 2], lv, 2));
  for (let e = 0; e < 3; e++) setPal(E_BASE + e * 6 + lv, lit(EC[e * 3], lv, 0), lit(EC[e * 3 + 1], lv, 1), lit(EC[e * 3 + 2], lv, 2));
  setPal(R_BASE + lv, lit(112, lv, 0), lit(120, lv, 1), lit(132, lv, 2));
  setPal(L_BASE + lv, lit(54, lv, 0), lit(62, lv, 1), lit(78, lv, 2));
  for (let c = 0; c < 8; c++)
    for (let s = 0; s < 3; s++) {
      const k = C_BASE + (c * 3 + s) * 6 + lv;
      setPal(k, lit((CC[c * 3] * SHM[s]) >> 8, lv, 0), lit((CC[c * 3 + 1] * SHM[s]) >> 8, lv, 1), lit((CC[c * 3 + 2] * SHM[s]) >> 8, lv, 2));
    }
}
for (let lv = 0; lv < 6; lv++) setPal(B_BASE + lv, lit(64, lv, 0), lit(70, lv, 1), lit(82, lv, 2));
setPal(BA_BASE, 176, 100, 26);
setPal(BA_BASE + 1, 232, 142, 36);
setPal(BA_BASE + 2, 255, 192, 72);
setPal(F_BASE, 170, 160, 130);
setPal(F_BASE + 1, 210, 200, 170);
setPal(F_BASE + 2, 240, 236, 215);
setPal(F_BASE + 3, 255, 255, 245);
setPal(A_BASE, 255, 222, 130);
for (let k = 1; k < 8; k++) setPal(A_BASE + k, (255 * (9 - k) + 24 * k) >> 3, (176 * (9 - k) + 20 * k) >> 3, (64 * (9 - k)) >> 3);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndN = (n) => Math.floor((rnd32() * n) / 4294967296);
const mul20 = (a, b) => Math.floor((a * b) / 1048576);

function hash2(a, b) {
  let h = Math.imul(a ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(b + 0x7f4a7c15, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return h >>> 0;
}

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

function newState() {
  return {
    li: -1, N: 0, w: 0, yl1: 0, lmax: 0,
    gq: 32, sq: 128, aq: 0, bspan: 16,
    rt: new Uint8Array(16 * H), bg: new Uint8Array(NPX), acc: new Uint8Array(NPX), fb: new Uint8Array(NPX),
    lph: new Uint32Array([0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19, 0xcbbb9d5d, 0x629a292a, 0x9159015a, 0x152fecd8, 0x67332667, 0x8eb44a87, 0xdb0c2e0d, 0x47b5481d, 0x2e1cf8a1, 0xb7a3c5d1, 0x6f4e2b13, 0xd1e8a047]),
    pb: new Uint8Array(16), pt: new Uint8Array(16),
    cnt: new Int32Array(16), sy: new Int32Array(16 * CAP), scl: new Uint8Array(16 * CAP), sln: new Uint8Array(16 * CAP),
    pend: new Uint8Array(16), ls: new Uint8Array(16), lpos: new Int32Array(16), lvel: new Int32Array(16), ltm: new Int32Array(16), poff: new Int32Array(16),
    sAge: new Int32Array(16), sAmp: new Int32Array(16), fAge: new Int32Array(16), fLev: new Uint8Array(16), fY: new Int32Array(16),
    resv: new Int32Array(16), transit: new Int32Array(16),
    nl: 0, lt: new Uint8Array(MAXL), lc: new Uint8Array(MAXL), ll: new Uint8Array(MAXL), lq: new Uint8Array(MAXL),
    ly: new Int32Array(MAXL), lsp: new Int32Array(MAXL), lpl: new Uint8Array(MAXL), lvin: new Int32Array(MAXL), lvt: new Int32Array(MAXL),
    relT: 0, bLeft: 0, bCls: 0, bTrk: 0, nxt: 0, nLq: 0, nRq: 0, grip: 0,
  };
}

// the paths: for every track, the centre of the path at every row, twice the pixel column
function layout(st, li) {
  const N = NTRK[li], P = PITCH[li], w = CARW[li], D = DEPTH[li];
  const mg = (64 - N * P) >> 1;
  const ys = [YL0, 0, 0, 0, 0];
  for (let d = 0; d < D; d++) ys[d + 1] = ys[d] + SPANS[li * 4 + d];
  st.li = li;
  st.N = N;
  st.w = w;
  st.yl1 = ys[D];
  st.lmax = CARL[li * 3 + 2];
  const xs = [0, 0, 0, 0, 0];
  for (let t = 0; t < N; t++) {
    let a = 0, b = N;
    xs[0] = 2 * mg + P * (a + b) - 1;
    for (let d = 0; d < D; d++) {
      const size = b - a;
      if (size > 1) {
        const mid = a + (size >> 1);
        if (t < mid) b = mid;
        else a = mid;
      }
      xs[d + 1] = 2 * mg + P * (a + b) - 1;
    }
    for (let y = 0; y < H; y++) {
      let x;
      if (y < YL0) x = xs[0];
      else if (y >= ys[D]) x = xs[D];
      else {
        let d = 0;
        while (y >= ys[d + 1]) d++;
        const span = ys[d + 1] - ys[d];
        const f = ((((y - ys[d]) * 2 + 1) * 256) / (2 * span)) | 0;
        x = xs[d] + (((xs[d + 1] - xs[d]) * SM[f]) >> 8);
      }
      st.rt[t * H + y] = x;
    }
  }
  // the shade of each column of a car: a flat roof, and a round tank roof
  for (let i = 0; i < w; i++) {
    st.pb[i] = w >= 6 && i === 0 ? 2 : i === w - 1 ? 0 : 1;
    const e = Math.abs(2 * i - (w - 1));
    st.pt[i] = w <= 2 ? 1 : e * 100 < w * 45 ? 2 : e * 100 < w * 80 ? 1 : 0;
  }
  if (w === 2) st.pb[0] = 1;
  bake(st);
}

// the ground, the rails and the retarder, once for a layout; the light is added by the frame
function bake(st) {
  const N = st.N, w = st.w, bg = st.bg;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // gravel in patches, and the embankment of the hump at the top
      const cx = x >> 2, cy = y >> 2, fx = x & 3, fy = y & 3;
      const a = hash2(cx, cy) & 255, b = hash2(cx + 1, cy) & 255, c = hash2(cx, cy + 1) & 255, d = hash2(cx + 1, cy + 1) & 255;
      const n = ((a * (4 - fx) + b * fx) * (4 - fy) + (c * (4 - fx) + d * fx) * fy) >> 4;
      let idx = G_BASE + (n >> 6) * 6;
      const ex = (((2 * x - 63) * (2 * x - 63)) * 256) / 3600 | 0;
      const ey = (((2 * y - 14) * (2 * y - 14)) * 256) / 784 | 0;
      const e = ex + ey;
      if (e < 256) {
        let sh = e < 90 ? 0 : e < 180 ? 1 : 2;
        if (y > 10 && sh < 2) sh++;
        idx = E_BASE + sh * 6;
      }
      bg[y * W + x] = idx;
    }
  // rails of every route, the pair of bars of the retarder
  for (let t = 0; t < N; t++)
    for (let y = 0; y < H; y++) {
      const xa = (st.rt[t * H + y] - w + 1) >> 1;
      const xb = (st.rt[t * H + (y < H - 1 ? y + 1 : y)] - w + 1) >> 1;
      const lo = xa < xb ? xa : xb, hi = xa < xb ? xb : xa;
      for (let x = lo; x <= hi; x++) {
        if (x - 1 >= 0) bg[y * W + x - 1] = R_BASE;
        if (x + w < W) bg[y * W + x + w] = R_BASE;
      }
    }
  for (let y = 20; y <= 27; y++) {
    const x0 = (st.rt[y] - w + 1) >> 1;
    for (let k = 0; k < 2; k++) {
      bg[y * W + x0 - 3 + k] = B_BASE;
      bg[y * W + x0 + w + 1 + k] = B_BASE;
    }
  }
}

// the yard lights of this frame: the sum of their pools, 0..255, in every LED
function lights(st) {
  const acc = st.acc;
  acc.fill(0);
  for (let k = 0; k < 9; k++) {
    const cx = LAMPS[2 * k] + ((LAMP_AMP * SIN[st.lph[2 * k] >>> 22]) >> 14);
    const cy = LAMPS[2 * k + 1] + ((LAMP_AMP * SIN[st.lph[2 * k + 1] >>> 22]) >> 14);
    const y0 = cy < 26 ? 0 : cy - 26, y1 = cy > 101 ? 127 : cy + 26;
    const x0 = cx < 26 ? 0 : cx - 26, x1 = cx > 37 ? 63 : cx + 26;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 < 676) {
          const p = y * W + x;
          const a = acc[p] + LTAB[d2 >> 2];
          acc[p] = a > 255 ? 255 : a;
        }
      }
    }
  }
}

function clearYard(st) {
  st.cnt.fill(0);
  st.pend.fill(0);
  st.ls.fill(0);
  st.poff.fill(0);
  st.sAge.fill(2000000);
  st.fAge.fill(2000000);
  st.nl = 0;
  st.relT = 0;
  st.bLeft = 0;
  st.nxt = 0;
  st.grip = 0;
}

// a car joins the string, in order of height
function stand(st, t, ytop, cls, len) {
  let pos = st.cnt[t];
  const b = t * CAP;
  while (pos > 0 && st.sy[b + pos - 1] < ytop) {
    st.sy[b + pos] = st.sy[b + pos - 1];
    st.scl[b + pos] = st.scl[b + pos - 1];
    st.sln[b + pos] = st.sln[b + pos - 1];
    pos--;
  }
  st.sy[b + pos] = ytop;
  st.scl[b + pos] = cls;
  st.sln[b + pos] = len;
  st.cnt[t]++;
  if (ytop - st.yl1 * Q < (st.lmax + 1) * Q) st.pend[t] = 1;
}

// the retarder's plan for the car i as its head reaches it
function plan(st, i) {
  const t = st.lt[i], len = st.ll[i], rq = st.lq[i];
  const v = st.lsp[i];
  const top = st.cnt[t] > 0 ? st.sy[t * CAP + st.cnt[t] - 1] - GAPQ : YSTOPQ;
  let d = top - (st.yl1 + len) * Q;
  if (d < 0) d = 0;
  const fr = 1400 + 240 * rq;
  const vp = isqrt(VW * VW + 2 * fr * d);
  st.lvin[i] = v;
  st.lvt[i] = v > vp ? v - (((v - vp) * st.sq) >> 8) : v;
  st.lpl[i] = 1;
}

function removeCar(st, i) {
  for (let j = i; j < st.nl - 1; j++) {
    st.lt[j] = st.lt[j + 1];
    st.lc[j] = st.lc[j + 1];
    st.ll[j] = st.ll[j + 1];
    st.lq[j] = st.lq[j + 1];
    st.ly[j] = st.ly[j + 1];
    st.lsp[j] = st.lsp[j + 1];
    st.lpl[j] = st.lpl[j + 1];
    st.lvin[j] = st.lvin[j + 1];
    st.lvt[j] = st.lvt[j + 1];
  }
  st.nl--;
}

function step(st, us) {
  const N = st.N, yl1q = st.yl1 * Q;
  for (let t = 0; t < N; t++) {
    if (st.sAge[t] < 2000000) st.sAge[t] += us;
    if (st.fAge[t] < 2000000) st.fAge[t] += us;
    st.transit[t] = 0;
    st.resv[t] = 0;
  }
  for (let i = 0; i < st.nl; i++) {
    st.transit[st.lt[i]]++;
    st.resv[st.lt[i]] += (st.ll[i] + 1) * Q;
  }

  // the cars rolling, oldest first so that a leader has moved before its follower
  let grip = 0;
  for (let i = 0; i < st.nl; i++) {
    const t = st.lt[i], len = st.ll[i], rq = st.lq[i];
    let y = st.ly[i], v = st.lsp[i];
    let stopped = false;
    if (y < YCQ) v = VPUSH;
    else if (y < YTQ) v += mul20((st.aq * (288 - 12 * rq)) >> 8, us);
    else if (y < YR0Q) {
      // coasting
    } else if (y <= YR1Q) {
      if (!st.lpl[i]) plan(st, i);
      const f = (((y - YR0Q) * 256) / (YR1Q - YR0Q)) | 0;
      v = st.lvin[i] + (((st.lvt[i] - st.lvin[i]) * f) >> 8);
    } else {
      if (st.lpl[i] === 1) {
        v = st.lvt[i];
        st.lpl[i] = 2;
      }
      if (y - len * Q >= yl1q) {
        v -= mul20(1400 + 240 * rq, us);
        if (v <= 0) {
          v = 0;
          stopped = true;
        }
      }
    }
    // the nearest car ahead on this track decides if the head may go on
    let lim = YSTOPQ, lead = -1;
    const b = t * CAP;
    for (let k = st.cnt[t] - 1; k >= 0; k--)
      if (st.sy[b + k] >= y) {
        lim = st.sy[b + k] - GAPQ;
        break;
      }
    for (let j = 0; j < i; j++)
      if (st.lt[j] === t) {
        const l2 = st.ly[j] - st.ll[j] * Q - GAPQ;
        if (l2 < lim && st.ly[j] > y) {
          lim = l2;
          lead = j;
        }
      }
    if (!stopped) y += mul20(v, us);
    let joined = stopped;
    if (!stopped && y >= lim) {
      y = lim;
      if (lead >= 0) {
        if (v > st.lsp[lead]) v = st.lsp[lead];
      } else {
        const amp = ((v - 2048) * 26) >> 8;
        st.sAmp[t] = amp < 0 ? 0 : amp > 1024 ? 1024 : amp;
        st.sAge[t] = 0;
        st.fLev[t] = 1 + (v >> 12 > 3 ? 3 : v >> 12);
        st.fAge[t] = 0;
        st.fY[t] = lim;
        joined = true;
      }
    }
    if (joined) {
      stand(st, t, y - len * Q, st.lc[i], len);
      removeCar(st, i);
      i--;
      continue;
    }
    st.ly[i] = y;
    st.lsp[i] = v;
    if (st.lpl[i] && st.lvin[i] > st.lvt[i] && y >= YR0Q && y - len * Q <= YR1Q) {
      let g = 1 + ((st.lvin[i] - st.lvt[i]) >> 10);
      if (g > 3) g = 3;
      if (g > grip) grip = g;
    }
  }
  st.grip = grip;

  // the shunting engines
  for (let t = 0; t < N; t++) {
    const s = st.ls[t];
    if (s === 0) {
      if (st.pend[t] && st.transit[t] === 0 && st.cnt[t] > 0) {
        st.ls[t] = 1;
        st.lpos[t] = 132 * Q;
        st.lvel[t] = LOCO_APP;
      }
    } else if (s === 1) {
      const tgt = st.sy[t * CAP] + st.sln[t * CAP] * Q + GAPQ;
      st.lpos[t] -= mul20(st.lvel[t], us);
      if (st.lpos[t] <= tgt) {
        st.lpos[t] = tgt;
        st.ls[t] = 2;
        st.ltm[t] = 0;
        st.fLev[t] = 3;
        st.fAge[t] = 0;
        st.fY[t] = tgt;
      }
    } else if (s === 2) {
      st.ltm[t] += us;
      if (st.ltm[t] >= 350000) {
        st.ls[t] = 3;
        st.lvel[t] = 8 * Q;
      }
    } else {
      if (st.lvel[t] < LOCO_PULL) st.lvel[t] += mul20(60 * Q, us);
      const d = mul20(st.lvel[t], us);
      st.lpos[t] += d;
      st.poff[t] += d;
      if (st.sy[t * CAP + st.cnt[t] - 1] + st.poff[t] >= H * Q) {
        st.cnt[t] = 0;
        st.poff[t] = 0;
        st.pend[t] = 0;
        st.ls[t] = 0;
        st.sAge[t] = 2000000;
      }
    }
  }

  // the next car over the hump
  st.relT += us;
  if (st.relT > 4000000) st.relT = 4000000;
  if (st.relT < REL_US || st.nl >= MAXL) return;
  if (st.nl > 0 && st.ly[st.nl - 1] - st.ll[st.nl - 1] * Q < (YL0 + 4) * Q) return;
  if (!st.nxt) {
    if (st.bLeft === 0) {
      st.bLeft = 1 + (((rnd32() >>> 16) * st.bspan) >> 20);
      st.bCls = CLSMAP[rndN(16)];
      st.bTrk = rndN(N);
    }
    st.nLq = rndN(3);
    st.nRq = rndN(8);
    st.nxt = 1;
  }
  const len = CARL[st.li * 3 + st.nLq];
  const need = (len + 1) * Q;
  let t = st.bTrk;
  const open = (k) => st.ls[k] === 0 && !st.pend[k] && (st.cnt[k] > 0 ? st.sy[k * CAP + st.cnt[k] - 1] : YSTOPQ) - yl1q - st.resv[k] >= need;
  if (!open(t)) {
    let n = 0;
    for (let k = 0; k < N; k++) if (open(k)) n++;
    if (n === 0) return;
    let r = rndN(n);
    for (let k = 0; k < N; k++)
      if (open(k)) {
        if (r === 0) {
          t = k;
          break;
        }
        r--;
      }
    st.bTrk = t;
  }
  const i = st.nl++;
  st.lt[i] = t;
  st.lc[i] = st.bCls;
  st.ll[i] = len;
  st.lq[i] = st.nRq;
  st.ly[i] = 0;
  st.lsp[i] = VPUSH;
  st.lpl[i] = 0;
  st.bLeft--;
  st.nxt = 0;
  st.relT = 0;
}

function roll(st) {
  clearYard(st);
  for (let k = 0; k < PRE_N; k++) step(st, PRE_US);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let li = Math.floor(kv[0] + 2.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  let gq = Math.floor(kv[1] * 16 + 0.5);
  gq = gq < 0 ? 0 : gq > 64 ? 64 : gq;
  let sq = Math.floor((kv[2] + 1) * 128 + 0.5);
  sq = sq < 0 ? 0 : sq > 256 ? 256 : sq;
  let bq = Math.floor(kv[3] * 16 + 0.5);
  bq = bq < 16 ? 16 : bq > 192 ? 192 : bq;
  st.gq = gq;
  st.sq = sq;
  st.aq = 1920 + ((2560 * gq * gq) >> 8);
  st.bspan = 2 * bq - 16;
  if (li !== st.li) {
    layout(st, li);
    roll(st);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  for (let k = 0; k < 18; k++) st.lph[k] += Math.imul(us, LMUL[k]);
  step(st, us);
}

// one car's roof, row by row along its path
function paintCar(st, t, ytop, len, cls) {
  const w = st.w, fb = st.fb, acc = st.acc;
  const prof = cls >= 5 ? st.pt : st.pb;
  for (let y = ytop; y < ytop + len; y++) {
    if (y < 0 || y >= H) continue;
    const x0 = (st.rt[t * H + y] - w + 1) >> 1;
    for (let i = 0; i < w; i++) {
      const p = y * W + x0 + i;
      fb[p] = C_BASE + (cls * 3 + prof[i]) * 6 + LVT[acc[p]];
    }
  }
}

function compose(st) {
  const N = st.N, w = st.w, fb = st.fb, acc = st.acc, bg = st.bg;
  lights(st);
  for (let p = 0; p < NPX; p++) fb[p] = bg[p] + LVT[acc[p]];
  if (st.grip) {
    for (let y = 20; y <= 27; y++) {
      const x0 = (st.rt[y] - w + 1) >> 1;
      for (let k = 0; k < 2; k++) {
        fb[y * W + x0 - 3 + k] = BA_BASE + st.grip - 1;
        fb[y * W + x0 + w + 1 + k] = BA_BASE + st.grip - 1;
      }
    }
  }
  const ll = CARL[st.li * 3 + 1];
  // headlights of the engines first, the cars paint over them
  for (let t = 0; t < N; t++) {
    const s = st.ls[t];
    if (s === 0) continue;
    const down = s === 3;
    const nose = down ? ((st.lpos[t] + ll * Q) >> 8) : (st.lpos[t] >> 8);
    for (let k = 1; k <= 8; k++) {
      const y = down ? nose + k - 1 : nose - k;
      if (y < 0 || y >= H) continue;
      const x0 = (st.rt[t * H + y] - w + 1) >> 1;
      for (let i = 0; i < w; i++) {
        const edge = w >= 6 && (i === 0 || i === w - 1) ? 2 : 0;
        const kk = k + edge;
        fb[y * W + x0 + i] = A_BASE + (kk > 7 ? 7 : kk);
      }
    }
  }
  // the strings
  for (let t = 0; t < N; t++) {
    const n = st.cnt[t];
    const b = t * CAP;
    const sAge = st.sAge[t];
    for (let i = 0; i < n; i++) {
      let off = st.poff[t];
      if (st.ls[t] !== 3 && sAge < 1000000) {
        const d = n - 1 - i;
        const tau = sAge - d * 45000;
        const a = st.sAmp[t] - d * 96;
        if (tau >= 0 && tau < 480000 && a > 0) {
          let o = (a * BUMP[(tau / 10000) | 0]) >> 8;
          const room = YSTOPQ - (st.sy[b + i] + st.sln[b + i] * Q);
          if (o > room) o = room < 0 ? 0 : room;
          off += o;
        }
      }
      paintCar(st, t, (st.sy[b + i] + off + 128) >> 8, st.sln[b + i], st.scl[b + i]);
    }
  }
  // the cars rolling
  for (let i = 0; i < st.nl; i++) paintCar(st, st.lt[i], ((st.ly[i] - st.ll[i] * Q) + 128) >> 8, st.ll[i], st.lc[i]);
  // the engines
  for (let t = 0; t < N; t++) {
    const s = st.ls[t];
    if (s === 0) continue;
    const down = s === 3;
    const top = (st.lpos[t] + 128) >> 8;
    for (let y = top; y < top + ll; y++) {
      if (y < 0 || y >= H) continue;
      const x0 = (st.rt[t * H + y] - w + 1) >> 1;
      for (let i = 0; i < w; i++) {
        const p = y * W + x0 + i;
        fb[p] = L_BASE + LVT[acc[p]];
      }
    }
    // two lamps on the end that leads
    const ny = down ? top + ll - 2 : top;
    for (let y = ny; y < ny + 2; y++) {
      if (y < 0 || y >= H) continue;
      const x0 = (st.rt[t * H + y] - w + 1) >> 1;
      if (w >= 6) {
        fb[y * W + x0] = A_BASE;
        fb[y * W + x0 + 1] = A_BASE;
        fb[y * W + x0 + w - 1] = A_BASE;
        fb[y * W + x0 + w - 2] = A_BASE;
      } else for (let i = 0; i < w; i++) fb[y * W + x0 + i] = A_BASE;
    }
  }
  // the flash where a car meets the string
  for (let t = 0; t < N; t++) {
    const a = st.fAge[t];
    if (a >= 190000) continue;
    const lev = st.fLev[t] - 1 - (a >= 50000 ? 1 : 0) - (a >= 110000 ? 1 : 0) - (a >= 160000 ? 1 : 0);
    if (lev < 0) continue;
    const fy = (st.fY[t] + 128) >> 8;
    for (let y = fy - 1; y <= fy; y++) {
      if (y < 0 || y >= H) continue;
      const x0 = (st.rt[t * H + y] - w + 1) >> 1;
      for (let i = 0; i < w; i++) fb[y * W + x0 + i] = F_BASE + lev;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.N) update(0, null, params);
  const st = params.st;
  compose(st);
  const fb = st.fb;
  for (let p = 0; p < NPX; p++) {
    const k = fb[p] * 3;
    display.setPixel(p & 63, p >> 6, PAL[k], PAL[k + 1], PAL[k + 2]);
  }
}
