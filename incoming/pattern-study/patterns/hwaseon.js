// ===== Patternflow pattern =====
// Title:   Hwaseon
// Family:  hwaseon
// Idea:    Pleated silk fans open into half circles and fold a beat after their neighbours, so each opening runs through the troupe as a wave and draws a flower, a sea or a climbing vine, while two follow-spots pick out one dancer after another and now and then the fans snap together, turn over or spin on their rivets.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the feathered flower fans (hwaseon) of the Korean fan dance, buchaechum, first staged by Kim Baek-bong in 1954; original, pattern round 618
// Round:   618
// ===============================
// @matrix 64x128
// @knobs Figure=-1..1, Fans=0..4, Ripple=-1..1, Spread=-1..1
//
// Knob 1: Figure. Where the dancers hold their fans. At -1 four lines across the stage, fans up,
// so the openings roll along the lines like a sea; in the middle a tall wreath of fans that point
// out from its middle, so the openings run round it like a flower coming into bloom; at 1 one
// climbing vine, fans to left and right of a stem, so the openings climb it.
// Knob 2: Fans. How many fans dance: five at 0, nine in the middle, thirteen at 4.
// Knob 3: Ripple. How far behind its neighbour each fan opens. At -1 all of them together; in the
// middle each a twelfth of a beat behind, so the opening travels; at 1 each half a beat behind,
// so every other fan is folded while its neighbours are open.
// Knob 4: Spread. How far a fan opens. At -1 a narrow wedge of about 75 degrees, the pleats
// steep and striped; in the middle a half circle; at 1 about 300 degrees, the pleats nearly flat.
//
// The stage is dark but for a dim pool round the troupe and two follow-spots, a warm one and a
// cold blue one from the other wing, each picking out one dancer for five to fourteen seconds
// and then another. The dancers are not seen, only their fans: silk pleated into ten panels on
// bamboo sticks, ivory by the rivet and deepening through rose to crimson at the edge, with a
// fringe of white feathers, and gold on the back. A lamp at the upper left lights the pleats, so
// the faces that turn to it shine and the others fall dark, steeply while a fan is half open and
// less as it opens wide. The troupe opens and folds on a beat that drifts between 2.2 and 3.4
// seconds, each opening as wide as the leader calls, from two thirds to all of the Spread, each
// fan behind its neighbour by the Ripple. A fan folds to a narrow wedge, never to bare sticks,
// and an open fan trembles so its feathers shimmer. Every five to fourteen seconds the troupe
// breaks into a figure of its own: all fans together for a while, when the lead can pass to
// another dancer and the wave turn the other way round; a snap to a narrow wedge and a burst
// open; a turn-over that runs from fan to fan and shows the gold; or a spin of every fan on its
// rivet in turn. No dancer keeps exactly to the mark, the troupe drifts about the stage, the wreath
// turns and breathes, and the stage light goes round warm white, amber, rose, lilac and a cool
// white in ten minutes.
//
// The device twin, hwaseon.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers, angles come from a table of the arc tangent of every offset within 31
// LEDs of a rivet, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 900; // ticks the troupe dances before the panel opens: thirty seconds
const NF = 13; // fans at most
const RM = 31, TW = 2 * RM + 1; // the offset table reaches 31 LEDs from a rivet
const PL = 10; // panels a leaf is pleated into, so twenty faces
const HFLAT = 1500; // a half spread at which the pleats lie flat, of 4096 to the turn
const LZ = 196, LXY = 170; // the lamp from the front and from the side, of 256
const FEA = 56; // the feathers reach this far past the silk, Q4 LEDs
const D1 = 1093000, D2 = 704000, D3 = 391000, D4 = 1417000; // slow phases: a turn in 131, 203, 366 and 101 s
const D5 = 238600; // the stage light's round, ten minutes
const D6 = 911900, D7 = 505800; // the troupe crossing the stage, a turn in 157 and 283 s

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const ease = (p) => (p * p * (768 - 2 * p)) >> 16; // smoothstep, Q8 in and out

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];
// the tangent through the first eighth of a turn, Q12
const TANQ = new Int32Array(513);
for (let k = 0; k <= 512; k++) TANQ[k] = tdiv(SIN[k] * 4096, SIN[k + 1024]);
function at8(t) {
  let lo = 0, hi = 512;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (TANQ[m] >= t) hi = m;
    else lo = m + 1;
  }
  return lo;
}
// the angle of (dx, dy), 4096 to the turn, 0 along +x and 1024 down the panel
function iatan2(dy, dx) {
  const ax = iabs(dx), ay = iabs(dy);
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? at8(tdiv(ay * 4096, ax)) : 1024 - at8(tdiv(ax * 4096, ay));
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// every offset within RM of a rivet: its angle and its distance, Q4 LEDs
const ANG = new Uint16Array(TW * TW), RAD = new Uint16Array(TW * TW);
for (let dy = -RM; dy <= RM; dy++)
  for (let dx = -RM; dx <= RM; dx++) {
    const o = (dy + RM) * TW + dx + RM;
    ANG[o] = iatan2(dy, dx);
    RAD[o] = isqrt((dx * dx + dy * dy) * 256);
  }
const LA = iatan2(-83, -55); // the way to the lamp, up and to the left

// the beat's opening: a quick fold, a moment shut, and open for longer than it is shut, Q8
const OPEN = new Int32Array(1024);
for (let k = 0; k < 1024; k++) {
  let v = 176 - ((COS(k * 4) * 200) >> 14);
  v = v < 0 ? 0 : v > 256 ? 256 : v;
  OPEN[k] = ease(v);
}

// the silk from the rivet out, front and back, and the stage light's round, of 256 a channel
function ramp(keys) {
  const T = new Int32Array(256 * 3);
  for (let q = 0; q < 256; q++) {
    let k = 0;
    while (k < keys.length - 2 && q >= keys[k + 1][0]) k++;
    const a = keys[k], b = keys[k + 1];
    const f = tdiv((q - a[0]) * 256, b[0] - a[0]);
    for (let c = 0; c < 3; c++) T[q * 3 + c] = a[c + 1] + tdiv((b[c + 1] - a[c + 1]) * f, 256);
  }
  return T;
}
const SILK = ramp([[0, 255, 244, 226], [80, 255, 206, 178], [160, 246, 118, 146], [220, 210, 40, 92], [255, 172, 18, 66]]);
const GILT = ramp([[0, 255, 234, 172], [80, 248, 200, 100], [170, 216, 142, 46], [255, 150, 82, 22]]);
const STK = [112, 64, 38]; // the bamboo sticks
const GRD = [158, 40, 34]; // the lacquered guard sticks
const FTH = [255, 230, 238]; // the feathers
const RIV = [255, 214, 130]; // the rivet
const STG = [[256, 244, 228], [256, 228, 200], [256, 216, 232], [236, 224, 256], [228, 240, 256]];

// the pool of light on the stage, of 256
const POOL = new Uint8Array(N);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x - 32, dy = y - 66;
    const d = tdiv(dx * dx * 256, 46 * 46) + tdiv(dy * dy * 256, 84 * 84);
    POOL[y * W + x] = d >= 256 ? 0 : tdiv((256 - d) * (255 - d), 256);
  }

// the follow-spot: its edge as a smoothstep of the squared distance, of 256
const KS = 114; // 65536 over the spot's radius squared, 24 LEDs
const SPT = new Int32Array(256);
for (let q = 0; q < 256; q++) SPT[q] = ease(256 - q);
const SPC = [44, 32, 36]; // the floor under the spot
const SPB = new Int32Array(256 * 3); // the cold spot's blue, which no wash changes
for (let q = 0; q < 256; q++) {
  SPB[q * 3] = (SPT[q] * 18) >> 8;
  SPB[q * 3 + 1] = (SPT[q] * 30) >> 8;
  SPB[q * 3 + 2] = (SPT[q] * 60) >> 8;
}
// how thick the feathers are, from the silk's edge out to their tips
const ALF = new Int32Array(FEA + 1);
for (let k = 0; k <= FEA; k++) ALF[k] = Math.min(256, tdiv(k * 384, FEA));

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15, n: 9,
    th: 0, w1: 0, w2: 0, w3: 0, w4: 0, w5: 0, w6: 0, w7: 0,
    bc: 0, AMP: new Int32Array(8).fill(220), // beats so far, and how wide each of the last eight opened, of 256
    mv: 0, mt: 0, ml: 120, mh: 0, lm: 256,
    ld: 0, lr: 1, // the dancer who leads the opening, and which way round it runs
    SX: 0, SY: 0, sj: 0, sp: 0, // the warm follow-spot, Q8 LEDs, the dancer it follows and for how long yet
    S2X: 0, S2Y: 0, s2j: 0, s2p: 0, // and the cold one from the other wing
    FX: new Int32Array(NF), FY: new Int32Array(NF), // the rivets, Q8 LEDs
    FD: new Int32Array(NF), // where a fan points, 4096 to the turn
    FH: new Int32Array(NF), // half its spread
    FR: new Int32Array(NF), // its radius, Q4 LEDs
    FC: new Int32Array(NF), // how much of its face is turned to us, Q8, below 0 the gold back
    FT: new Int32Array(NF), // how hard it trembles, of 256
    UA: new Uint32Array(NF), UB: new Uint32Array(NF), // each dancer's own sway, and how fast it goes
    DA: new Uint32Array(NF), DB: new Uint32Array(NF),
    FB: new Uint8Array(N * 3), // the frame: no channel can pass 255, so it needs no clamp
    BG: new Uint8Array(N * 3), // the bare stage, made again only when the light changes
    LL: [-1, -1, -1], // the light it was made in
    PT: new Int32Array(256 * 3), // the pool's levels in that light
    SPW: new Int32Array(256 * 3), // and the warm spot's
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

const MLEN = [0, 240, 120, 0, 0]; // a figure's length in ticks; the turn-over and the spin take what the fans need

function tick(s) {
  s.tc++;
  const n = s.n;
  s.w1 = (s.w1 + D1) >>> 0;
  s.w2 = (s.w2 + D2) >>> 0;
  s.w3 = (s.w3 + D3) >>> 0;
  s.w4 = (s.w4 + D4) >>> 0;
  s.w5 = (s.w5 + D5) >>> 0;
  s.w6 = (s.w6 + D6) >>> 0;
  s.w7 = (s.w7 + D7) >>> 0;
  // the beat: a fold and an opening in 66 to 102 ticks, each opening as wide as the leader calls
  const per = 84 + ((SIN[s.w2 >>> 20] * 18) >> 14);
  const th0 = s.th;
  s.th = (s.th + Math.floor(4294967295 / per)) >>> 0;
  if (s.th < th0) {
    s.bc++;
    s.AMP[s.bc & 7] = 170 + rndi(s, 87);
  }
  // the figures
  s.mt++;
  if (s.mt >= s.ml) {
    if (s.mv !== 0) {
      s.mv = 0;
      s.ml = 150 + rndi(s, 270);
    } else {
      const r = rndi(s, 100);
      s.mv = r < 30 ? 1 : r < 45 ? 2 : r < 70 ? 3 : 4;
      s.mh = s.mv === 3 ? 90 + rndi(s, 120) : 0;
      s.ml = s.mv === 3 ? 2 * (n * 5 + 24) + s.mh : s.mv === 4 ? n * 5 + 46 : MLEN[s.mv];
    }
    s.mt = 0;
  }
  const mv = s.mv, mt = s.mt, ml = s.ml;
  s.lm = mv !== 1 ? 256 : mt < 30 ? 256 - tdiv(mt * 256, 30) : mt > ml - 30 ? tdiv((mt - ml + 30) * 256, 30) : 0;
  // while all move together the lead can pass to another dancer unseen, and the way round can turn
  if ((mv === 1 && mt === 30) || (mv === 2 && mt === 8)) {
    s.ld = rndi(s, NF);
    s.lr = rnd(s) >>> 31 ? 1 : -1;
  }
  // the snap: to a narrow wedge in eight ticks, held, burst open in six, then let go
  let so = 256, sw = 0;
  if (mv === 2) {
    so = mt < 8 ? 256 - mt * 24 : mt < 20 ? 64 : mt < 26 ? 64 + mt * 32 - 640 : 256;
    sw = mt < 8 ? mt * 32 : mt > ml - 30 ? tdiv((ml - mt) * 256, 30) : 256;
  }
  const lag = (at3([0, 340, 2048], s.k3) * s.lm) >> 8;
  const hmax = at3([420, 1060, 1700], s.k4);
  const beat = s.th >>> 20;
  // the three figures, and where the knob holds the troupe between them
  const m = s.k1 < 0 ? s.k1 + 256 : s.k1;
  const pair = s.k1 < 0 ? 0 : 1;
  const base = n >> 2, extra = n & 3;
  let row = 0, col = 0;
  const psi = s.w3 >>> 20, sway = s.w1 >>> 20;
  const breathe = 256 + ((SIN[s.w4 >>> 20] * 22) >> 14);
  // the troupe itself drifts about the stage, four LEDs across and six up and down
  const gx = (SIN[s.w6 >>> 20] * 1024) >> 14, gy = (SIN[s.w7 >>> 20] * 1536) >> 14;
  for (let i = 0; i < n; i++) {
    // lines: four rows from the bottom, each its own count, snaking so the wave runs on
    const cnt = base + (row < extra ? 1 : 0);
    let ax = cnt === 1 ? 32 : 12 + tdiv(col * 40, cnt - 1);
    if (row & 1) ax = 64 - ax;
    const ay = 124 - row * 28;
    const axq = ax * 256 + ((SIN[(sway + row * 1100) & 4095] * 3 * 256) >> 14), ayq = ay * 256;
    const ad = (3072 + (ax - 32) * 8) & 4095;
    col++;
    if (col >= cnt) {
      col = 0;
      row++;
    }
    // the wreath: round a tall ellipse from the bottom, pointing out, turning and breathing
    const ph = (1024 + tdiv(i * 4096, n) + psi) & 4095;
    const bxq = 32 * 256 + ((((12 * 256 * COS(ph)) >> 14) * breathe) >> 8);
    const byq = 66 * 256 + ((((42 * 256 * SIN[ph]) >> 14) * breathe) >> 8);
    const bd = iatan2((12 * SIN[ph]) >> 4, (42 * COS(ph)) >> 4);
    // the vine: up a stem from the bottom, left and right in turn, bending
    const cyq = 122 * 256 - tdiv(i * 108 * 256, n - 1);
    const side = i & 1 ? 1 : -1;
    const cxq = 32 * 256 + side * 512 + ((SIN[(sway + (cyq >> 6)) & 4095] * 4 * 256) >> 14);
    const cd = (3072 + side * 720) & 4095;
    const ra = 19 * 16, rb = (17 + ((13 - n) >> 1)) * 16, rc = 20 * 16;
    let x0, y0, d0, r0, x1, y1, d1, r1;
    if (pair === 0) {
      x0 = axq; y0 = ayq; d0 = ad; r0 = ra;
      x1 = bxq; y1 = byq; d1 = bd; r1 = rb;
    } else {
      x0 = bxq; y0 = byq; d0 = bd; r0 = rb;
      x1 = cxq; y1 = cyq; d1 = cd; r1 = rc;
    }
    s.FX[i] = x0 + (((x1 - x0) * m) >> 8) + gx;
    s.FY[i] = y0 + (((y1 - y0) * m) >> 8) + gy;
    s.FR[i] = r0 + (((r1 - r0) * m) >> 8);
    let dd = (((d1 - d0 + 2048) & 4095) - 2048);
    let dir = d0 + ((dd * m) >> 8);
    // no dancer keeps exactly to the mark: each steps, raises and lowers an arm, turns the wrist
    s.UA[i] = (s.UA[i] + s.DA[i]) >>> 0;
    s.UB[i] = (s.UB[i] + s.DB[i]) >>> 0;
    const ea = s.UA[i] >>> 20, eb = s.UB[i] >>> 20;
    s.FX[i] += (SIN[ea] * 640) >> 14;
    s.FY[i] += (SIN[eb] * 640) >> 14;
    s.FR[i] += (SIN[(ea + eb) & 4095] * 32) >> 14;
    dir += (SIN[(ea - eb) & 4095] * 100) >> 14;
    // the opening, a beat behind the neighbour by the ripple
    let k = (i - (s.ld % n)) * s.lr;
    k = ((k % n) + n) % n;
    const fp = beat - k * lag;
    let o = (OPEN[(fp & 4095) >> 2] * s.AMP[(s.bc + (fp >> 12)) & 7]) >> 8;
    // in the flow a fan folds to a narrow wedge, never to bare sticks, and dancing together only half shut
    const omin = 56 + (((256 - s.lm) * 54) >> 8);
    if (o < omin) o = omin;
    if (sw > 0) o += ((so - o) * sw) >> 8;
    s.FH[i] = 40 + (((hmax - 40) * o) >> 8);
    // an open fan trembles, and hardest while the snap holds it open
    let tr = o > 200 ? tdiv((o - 200) * 256, 56) : 0;
    if (mv === 2 && mt >= 26) tr = 256;
    s.FT[i] = tr;
    dir += (SIN[(s.tc * 530 + i * 1499) & 4095] * ((tr * 22) >> 8)) >> 14;
    // the spin: each fan in turn goes once round its rivet
    if (mv === 4) {
      let p = tdiv((mt - i * 5) * 256, 40);
      p = p < 0 ? 0 : p > 256 ? 256 : p;
      dir += (4096 * ease(p)) >> 8;
    }
    s.FD[i] = dir & 4095;
    // the turn-over: each fan in turn shows its gold back for a while before it turns home
    let fa = 0;
    if (mv === 3) {
      let p = tdiv((mt - i * 5) * 256, 24);
      p = p < 0 ? 0 : p > 256 ? 256 : p;
      let q = tdiv((mt - n * 5 - 24 - s.mh - i * 5) * 256, 24);
      q = q < 0 ? 0 : q > 256 ? 256 : q;
      fa = ((2048 * ease(p)) >> 8) + ((2048 * ease(q)) >> 8);
    }
    s.FC[i] = COS(fa & 4095) >> 6;
  }
  // the follow-spot picks out one dancer and then another, easing after the middle of that dancer's fan
  s.sp--;
  if (s.sp <= 0) {
    s.sj = rndi(s, n);
    s.sp = 150 + rndi(s, 270);
  }
  const j = s.sj < n ? s.sj : n - 1;
  let tx = s.FX[j] + ((COS(s.FD[j]) * s.FR[j] * 8) >> 14);
  let ty = s.FY[j] + ((SIN[s.FD[j]] * s.FR[j] * 8) >> 14);
  tx = tx < 2048 ? 2048 : tx > 14336 ? 14336 : tx;
  ty = ty < 3072 ? 3072 : ty > 29696 ? 29696 : ty;
  s.SX += (tx - s.SX) >> 5;
  s.SY += (ty - s.SY) >> 5;
  // the cold spot does the same on its own time
  s.s2p--;
  if (s.s2p <= 0) {
    s.s2j = rndi(s, n);
    s.s2p = 150 + rndi(s, 270);
  }
  const j2 = s.s2j < n ? s.s2j : n - 1;
  tx = s.FX[j2] + ((COS(s.FD[j2]) * s.FR[j2] * 8) >> 14);
  ty = s.FY[j2] + ((SIN[s.FD[j2]] * s.FR[j2] * 8) >> 14);
  tx = tx < 2048 ? 2048 : tx > 14336 ? 14336 : tx;
  ty = ty < 3072 ? 3072 : ty > 29696 ? 29696 : ty;
  s.S2X += (tx - s.S2X) >> 5;
  s.S2Y += (ty - s.S2Y) >> 5;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.n = 5 + 2 * ((s.k2 + 128) >> 8);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.th = rnd(s);
    s.w1 = rnd(s);
    s.w2 = rnd(s);
    s.w3 = rnd(s);
    s.w4 = rnd(s);
    s.w5 = rnd(s);
    s.w6 = rnd(s);
    s.w7 = rnd(s);
    s.ml = 60 + rndi(s, 200);
    for (let i = 0; i < NF; i++) {
      s.UA[i] = rnd(s);
      s.UB[i] = rnd(s);
      s.DA[i] = 7158000 + rndi(s, 10700) * 1000;
      s.DB[i] = 7158000 + rndi(s, 10700) * 1000;
    }
    s.SX = 32 << 8;
    s.SY = 66 << 8;
    s.S2X = 32 << 8;
    s.S2Y = 66 << 8;
    s.s2p = 200;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

function fan(s, i, LC) {
  const FB = s.FB;
  const px = (s.FX[i] + 128) >> 8, py = (s.FY[i] + 128) >> 8;
  const R = s.FR[i], dir = s.FD[i], fc = s.FC[i];
  // a shut fan is a bundle of sticks about three LEDs wide at the tip, its feathers a plume
  let he = (s.FH[i] * iabs(fc)) >> 8;
  if (he < 64) he = 64;
  const hf = he < 150 ? 150 : he;
  const PAL = fc < 0 ? GILT : SILK;
  const reach = (R + FEA + 15) >> 4;
  const inv = tdiv(16777216, he);
  const rin = (R * 112) >> 8;
  const rinv = tdiv(16777216, R - rin);
  // the pleats lean less as the fan opens, but never lie quite flat: their tilt's cosine and sine, of 256
  let cb = tdiv(s.FH[i] * 256, HFLAT);
  if (cb > 230) cb = 230;
  const sb = isqrt(65536 - cb * cb);
  const front = (cb * LZ) >> 8, slant = (sb * LXY) >> 8;
  const tr = s.FT[i];
  // only the rows and the run of each row that the feathers' tips can reach, and of those only the box
  // round the leaf: the rivet, the two ends of its arc and any of the four compass points it sweeps past
  const L = R + FEA, M = tdiv((L + 1) * (L + 1) - 1, 256);
  let bx0 = -1, bx1 = 1, by0 = -1, by1 = 1;
  if (hf >= 2048) {
    bx0 = by0 = -reach;
    bx1 = by1 = reach;
  } else
    for (let c = 0; c < 6; c++) {
      let a;
      if (c === 0) a = (dir - hf) & 4095;
      else if (c === 1) a = (dir + hf) & 4095;
      else {
        a = (c - 2) * 1024;
        const d = ((a - dir + 2048) & 4095) - 2048;
        if (d > hf || d < -hf) continue;
      }
      const vx = COS(a) * L, vy = SIN[a] * L; // Q18 LEDs
      const lx = (vx >> 18) - 1, hx = ((vx + 262143) >> 18) + 1;
      const ly = (vy >> 18) - 1, hy = ((vy + 262143) >> 18) + 1;
      if (lx < bx0) bx0 = lx;
      if (hx > bx1) bx1 = hx;
      if (ly < by0) by0 = ly;
      if (hy > by1) by1 = hy;
    }
  const ya = py + by0 < 0 ? 0 : py + by0, yb = py + by1 > H - 1 ? H - 1 : py + by1;
  for (let y = ya; y <= yb; y++) {
    const e = M - (y - py) * (y - py);
    if (e < 0) continue;
    const hw = isqrt(e);
    let x0 = px - hw, x1 = px + hw;
    if (x0 < px + bx0) x0 = px + bx0;
    if (x1 > px + bx1) x1 = px + bx1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const ro = (y - py + RM) * TW + RM - px;
    for (let x = x0; x <= x1; x++) {
      const r = RAD[ro + x];
      if (r > L) continue;
      const an = ANG[ro + x];
      const rel = ((an - dir + 2048) & 4095) - 2048;
      const ar = iabs(rel);
      if (ar > hf || (ar > he && r <= R)) continue;
      const o = (y * W + x) * 3;
      if (r <= 24) {
        FB[o] = (RIV[0] * LC[0]) >> 8;
        FB[o + 1] = (RIV[1] * LC[1]) >> 8;
        FB[o + 2] = (RIV[2] * LC[2]) >> 8;
        continue;
      }
      const u = (rel * inv) >> 12; // across the leaf, -4096..4096
      if (r > R) {
        // the feathers: soft past the silk's edge, each its own shimmer
        const fi = ((u + 4096) * PL * 3) >> 12;
        let h = Math.imul(fi * 40503 + i * 9973 + (s.tc >> (tr > 128 ? 0 : 2)) * 2654435, 0x9e3779b1) >>> 0;
        h ^= h >>> 15;
        const sh = 150 + ((h & 255) * (60 + ((tr * 46) >> 8)) >> 8);
        let al = ALF[L - r];
        if (ar > he) al = tdiv(al * (hf - ar), hf - he);
        const a = (al * sh) >> 8;
        for (let c = 0; c < 3; c++) {
          const v = (FTH[c] * LC[c]) >> 8;
          FB[o + c] += ((v - FB[o + c]) * a) >> 8;
        }
        continue;
      }
      // the guard sticks along both edges, about a LED and a quarter wide
      if ((he - ar) * r < 12500) {
        const g = 150 + ((COS((an + 1024 - LA) & 4095) * 60) >> 14);
        FB[o] = (((GRD[0] * g) >> 8) * LC[0]) >> 8;
        FB[o + 1] = (((GRD[1] * g) >> 8) * LC[1]) >> 8;
        FB[o + 2] = (((GRD[2] * g) >> 8) * LC[2]) >> 8;
        continue;
      }
      const f = ((u + 4096) * PL) >> 12;
      const tl = COS((an + 1024 - LA) & 4095);
      const sl = (slant * tl) >> 14;
      let nl = f & 1 ? front - sl : front + sl;
      nl = nl < 0 ? 0 : nl > 256 ? 256 : nl;
      const sh = 64 + ((nl * 192) >> 8);
      let cr, cg, cbl;
      if (r < rin) {
        cr = STK[0];
        cg = STK[1];
        cbl = STK[2];
      } else {
        const q = ((r - rin) * rinv) >> 16;
        const k = (q > 255 ? 255 : q) * 3;
        cr = PAL[k];
        cg = PAL[k + 1];
        cbl = PAL[k + 2];
      }
      FB[o] = (((cr * sh) >> 8) * LC[0]) >> 8;
      FB[o + 1] = (((cg * sh) >> 8) * LC[1]) >> 8;
      FB[o + 2] = (((cbl * sh) >> 8) * LC[2]) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB;
  // the stage light, round its five colours in ten minutes, breathing a little
  const u = (s.w5 >>> 16) * 5, seg = u >>> 16, f = (u >>> 8) & 255;
  const A = STG[seg], B = STG[(seg + 1) % 5];
  const br = 240 + ((SIN[s.w1 >>> 20] * 16) >> 14);
  const LC = [0, 0, 0];
  for (let c = 0; c < 3; c++) LC[c] = ((A[c] + (((B[c] - A[c]) * f) >> 8)) * br) >> 8;
  // the stage: a dim pool round the troupe, from its 256 levels in this light. The light moves a
  // step every few frames, and only then is the bare stage made again
  const PT = s.PT, SPW = s.SPW, BG = s.BG, LL = s.LL;
  if (LC[0] !== LL[0] || LC[1] !== LL[1] || LC[2] !== LL[2]) {
    for (let v = 0; v < 256; v++) {
      PT[v * 3] = 4 + ((((v * LC[0]) >> 8) * 24) >> 8);
      PT[v * 3 + 1] = 2 + ((((v * LC[1]) >> 8) * 16) >> 8);
      PT[v * 3 + 2] = 8 + ((((v * LC[2]) >> 8) * 26) >> 8);
      for (let c = 0; c < 3; c++) SPW[v * 3 + c] = (((SPT[v] * LC[c]) >> 8) * SPC[c]) >> 8;
    }
    for (let p = 0; p < N; p++) {
      const t = POOL[p] * 3, o = p * 3;
      BG[o] = PT[t];
      BG[o + 1] = PT[t + 1];
      BG[o + 2] = PT[t + 2];
    }
    for (let c = 0; c < 3; c++) LL[c] = LC[c];
  }
  FB.set(BG);
  // and the two spots' discs on the floor, each only in the square round it, the cold one blue whatever the wash
  const sx = s.SX >> 4, sy = s.SY >> 4, s2x = s.S2X >> 4, s2y = s.S2Y >> 4;
  for (let k = 0; k < 2; k++) {
    const cx = k ? s2x : sx, cy = k ? s2y : sy, T = k ? SPB : SPW;
    const xa = (cx >> 4) - 24 < 0 ? 0 : (cx >> 4) - 24, xb = (cx >> 4) + 25 > W - 1 ? W - 1 : (cx >> 4) + 25;
    const ya = (cy >> 4) - 24 < 0 ? 0 : (cy >> 4) - 24, yb = (cy >> 4) + 25 > H - 1 ? H - 1 : (cy >> 4) + 25;
    for (let y = ya; y <= yb; y++) {
      const dy = y * 16 - cy, dy2 = dy * dy;
      for (let x = xa; x <= xb; x++) {
        const dx = x * 16 - cx;
        const q = ((dx * dx + dy2) * KS) >> 16;
        if (q >= 256) continue;
        const t = q * 3, o = (y * W + x) * 3;
        FB[o] += T[t];
        FB[o + 1] += T[t + 1];
        FB[o + 2] += T[t + 2];
      }
    }
  }
  // a fan in the warm spot shines, one in the cold spot goes blue, one outside both is lit by the wash alone
  const LF = [0, 0, 0];
  for (let i = 0; i < s.n; i++) {
    const cx = (s.FX[i] >> 4) + ((COS(s.FD[i]) * s.FR[i]) >> 15), cy = (s.FY[i] >> 4) + ((SIN[s.FD[i]] * s.FR[i]) >> 15);
    const dx = cx - sx, dy = cy - sy;
    const q = ((dx * dx + dy * dy) * KS) >> 16;
    const l = 184 + (((q < 256 ? SPT[q] : 0) * 72) >> 8);
    const ex = cx - s2x, ey = cy - s2y;
    const q2 = ((ex * ex + ey * ey) * KS) >> 16;
    const l2 = q2 < 256 ? SPT[q2] : 0;
    LF[0] = (LC[0] * (l + ((l2 * 20) >> 8))) >> 8;
    LF[1] = (LC[1] * (l + ((l2 * 40) >> 8))) >> 8;
    LF[2] = (LC[2] * (l + ((l2 * 72) >> 8))) >> 8;
    for (let c = 0; c < 3; c++) if (LF[c] > 256) LF[c] = 256;
    fan(s, i, LF);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
