// ===== Patternflow pattern =====
// Title:   Flail
// Family:  airbeam
// Idea:    Fabric tubes stand on the air a blower drives up through them, and wherever one bends past what the air can get round, the kink chokes it, so the tube above goes limp and falls over until the bend opens again and the air throws it back up, which is all the dance there is.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 581
// Round:   581
// ===============================
// @matrix 64x128
// @knobs Choke=-1..1, Tubes=0..4, Slack=-1..1, Taper=-1..1
//
// Knob 1: Choke. How sharp a bend has to be before it shuts the air off. At -1 no bend shuts it, so the tubes sway and whip like reeds and only fall when a blower stops. At the opening a bend of 30 degrees chokes the top of a tube and one of about 110 degrees its foot: heads fold over and hang, and now and then a whole tube folds at the foot and drops. At 1 a crease of 8 degrees chokes it: the tubes droop, fold and climb back all the time.
// Knob 2: Tubes. How many blowers stand on the lot: 1, 2, 4 at the opening, 5 or 7, the extra ones on a second row behind. With 4 we stand back a little and every tube is 0.93 of its size, with 5 at 0.85, with 7 farther, at 0.67.
// Knob 3: Slack. How long the tubes are. At -1 short ones, 60 LEDs, that bob and hardly bend. At 1 long ones, 144 LEDs, taller than the panel, that stand with their heads out of the frame and come down in long folds.
// Knob 4: Taper. The cut of the tube. At -1 a cone, wide at the blower and thin at the top, that stands easily and flicks its tip. At 1 thin at the blower and wide at the top, so the top-heavy head topples and the tube doubles over.
//
// The tube. Each tube is a chain of 23 segments on a blower. A joint is a spring whose stiffness
// is the air pressure in the segment below it, squared: full of air the tube is a stiff beam, empty
// it is cloth, with just enough stiffness of its own that a drained head hangs or folds instead of
// winding into a ring. Gravity pulls every joint over by the weight it carries, and the air coming through
// buffets it, so a full tube stands and writhes. The air fills the tube from the blower up, one
// segment after the next. A bent joint pinches it, the more the nearer the bend comes to the choke
// angle, and a joint bent past that angle stops it: the segments above drain in a fraction of a
// second and fall. The choke angle is widest at the foot, where the tube is held tight on the
// blower's sleeve, so most kinks come high and fold the head over. Cloth that
// reaches the ground lies along it and folds back on itself in a heap. When the blower's air
// reaches a choked joint again it straightens it, the kink opens and the air climbs on, so a tube
// stands up from the bottom in one long unfolding. The open top lets the air out in a jet that
// whips the head about.
//
// The blowers. Each blower breathes in its own slow rhythm, the sum of two slow waves, with a
// little noise and now and then a dip that lasts a third of a second to a second. Its sleeve leans
// a few degrees, and every eight seconds or so it starts over to a new lean. Every one to three minutes a
// blower's timer stops it for six to fourteen seconds, and its tube falls in a heap of its own
// size. Every three to six minutes the power to the lot cuts out for a few seconds: the floods go
// out, every tube falls at its blower in the dark, and when the power comes back they all climb up
// together while the floods take three or four seconds to come up to full.
//
// The light. Night, a dark lot, floodlights at the foot of each blower. A tube is sewn from two
// lengths of nylon, each a strong colour, with a seam down either side between them. It spins
// slowly on its blower, a turn every few seconds at most, one way and then the other, and twists
// along its length, so the seams wind up it and the colour that faces the lot keeps changing. A
// full tube is round, lit from the front left with a gloss line down it, an empty one is flat and
// dull. A seam rings the tube every third segment. The floods fall off with height, and the tubes
// on the back row stand in a little haze.
//
// The device twin, flail.h, draws the same frames: every number is an integer, the sine table and
// the shading tables are built from integers, the clock counts 60 ticks a second and the one
// random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const N = 24; // nodes on a tube: 0 at the blower, 23 at the open top
const NT = 7; // tubes at most
const COUNTS = [1, 2, 4, 5, 7];
const SCL = [256, 256, 238, 218, 172]; // and how near we stand: the more tubes, the smaller each, 1/256
const WARM = 300; // ticks run before the first frame
const HALF = 32768; // half a turn in the fine angle, 65536 a turn
const QUART = 16384;
const AMAX = 31858; // a joint folds at most 175 degrees
const KMAX = 180; // a joint's spring at full pressure, 1/256 per tick squared
const DAMP = 26; // 1/256 per tick
const KCLOTH = 3; // a joint's spring with no air in it, the nylon's own: a drained head hangs instead of winding up
const GT = 270; // gravity's pull on the base joint of a level tube, fine units per tick squared
const NZG = 600; // the air's buffeting
const FAN0 = 2800; // the blower's mean pressure, of 4096
const HEAP = 9 << 8; // cloth on the ground folds back this far from its blower
const LEAN = 1300; // how far a blower's sleeve leans either way, fine units
const GLOW = 40; // what is left of the light while the power is out, 1/256
const PINCH = 160; // how much of the air a bend just short of choking holds back, 1/256
const TCA = [31858, 18660, 5461, 3276, 1456];
const GRADE = 32;
const CAPA = 3640; // a joint bent more than 20 degrees is drawn round // the choke angle grows toward the blower by this much of itself a joint, 1/256
// for each count, the tubes, back row first: x in LEDs and the row, 0 the front and 1 the back
const LAY = [
  [[32, 0]],
  [[42, 1], [22, 0]],
  [[22, 1], [42, 1], [12, 0], [52, 0]],
  [[21, 1], [43, 1], [10, 0], [32, 0], [54, 0]],
  [[16, 1], [32, 1], [48, 1], [8, 0], [24, 0], [40, 0], [56, 0]],
];
const GY = [123 << 8, 116 << 8]; // the ground under each row
const RAD = [1250, 1010]; // a tube's radius on each row, 1/256 LED
const COL = [
  [255, 52, 40],
  [255, 206, 20],
  [40, 120, 255],
  [52, 226, 84],
  [246, 60, 206],
  [255, 128, 24],
  [20, 214, 236],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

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

// the cloth's shading across a tube, for 17 pressures and 33 places from one edge to the other:
// the light in the low byte, the gloss in the next
const SH = new Int32Array(17 * 33);
{
  const lx = -2048, lz = 3547; // the light from the front left
  const hx = -1060, hz = 3956; // half way between it and the eye
  for (let si = 0; si <= 32; si++) {
    const u = (si - 16) * 256;
    const nz = isqrt(16777216 - u * u);
    let d = (u * lx + nz * lz) >> 12;
    if (d < 0) d = 0;
    let h = (u * hx + nz * hz) >> 12;
    if (h < 0) h = 0;
    const h2 = (h * h) >> 12, h4 = (h2 * h2) >> 12, h8 = (h4 * h4) >> 12, h16 = (h8 * h8) >> 12;
    const h24 = (h16 * h8) >> 12;
    const full = 72 + ((d * 184) >> 12);
    const gloss = (h24 * 220) >> 12;
    const au = u < 0 ? -u : u;
    const flat = 108 - ((((au * au) >> 12) * 40) >> 12);
    for (let pq = 0; pq <= 16; pq++) {
      const l = (flat * (16 - pq) + full * pq) >> 4;
      const g = (gloss * pq * pq) >> 8;
      SH[pq * 33 + si] = l | (g << 8);
    }
  }
}
// where each of the 33 places across a tube sits round it, in the fine angle: 0 faces the eye
const AS = new Int32Array(33);
for (let si = 0; si <= 32; si++) {
  const u = si < 16 ? 16 - si : si - 16;
  let a = 0;
  while (a < 1024 && SN[a] * 16 < u * 16384) a++;
  AS[si] = si < 16 ? -a * 16 : a * 16;
}
// the floods fall off with height
const HL = new Int32Array(H);
for (let y = 0; y < H; y++) HL[y] = 196 + ((y * 60) >> 7);

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    n: 3, row: new Int32Array(NT), bx: new Int32Array(NT), col: new Int32Array(NT),
    seg: [0, 0], thc: 5461, tp: 0, sc: 256,
    A: new Int32Array(NT * N), V: new Int32Array(NT * N), P: new Int32Array(NT * N),
    K: new Uint8Array(NT * N), PF: new Int32Array(NT * N), TH: new Int32Array(NT * N),
    X: new Int32Array(NT * N), Y: new Int32Array(NT * N),
    FL: new Int32Array(NT), DT: new Int32Array(NT), DD: new Int32Array(NT),
    FX: new Int32Array(NT), FT: new Int32Array(NT), PH: new Int32Array(NT),
    LN: new Int32Array(NT), LT: new Int32Array(NT), RT: new Int32Array(NT), RO: new Uint8Array(NT), HP: new Int32Array(NT),
    c2: new Int32Array(NT), TW: new Int32Array(NT), TV: new Int32Array(NT), TT: new Int32Array(NT),
    TG: new Int32Array(NT), TGT: new Int32Array(NT),
    bo: 0, nbo: 0, gl: 256,
    RS: new Int32Array(N), LOAD: new Int32Array(N), RF: new Int32Array(N),
    BG: new Uint8Array(W * H * 3), FB: new Uint8Array(W * H * 3), DB: new Uint16Array(W * H), ds: 0,
  };
}

// the cut of the tube: each segment's radius against the row's, its share of the weight above
// and its stiffness, all in 1/256
function cut(s) {
  let sum = 0;
  for (let i = 1; i < N; i++) {
    const f = ((2 * i - 1) * 128) / (N - 1) | 0; // the segment's middle, 0 to 256 up the tube
    let m = 256 + ((s.tp * (f - 128) * 4) >> 10);
    if (m < 80) m = 80;
    s.RS[i] = m;
    sum += m;
  }
  let above = sum;
  for (let i = 1; i < N; i++) {
    s.LOAD[i] = ((above * 256) / sum) | 0;
    above -= s.RS[i];
    let r = (s.RS[i] * s.RS[i]) >> 8;
    if (r < 40) r = 40;
    if (r > 600) r = 600;
    s.RF[i] = r;
  }
}

// a tube upright and full, and the lot behind the tubes
function lay(s) {
  const L = LAY[COUNTS.indexOf(s.n)];
  for (let t = 0; t < s.n; t++) {
    s.bx[t] = L[t][0] << 8;
    s.row[t] = L[t][1];
    s.FL[t] = FAN0;
    s.DT[t] = 0;
    s.FX[t] = 0;
    s.FT[t] = 0;
    s.RO[t] = 0;
    s.RT[t] = 1800 + rndi(s, 5400);
    s.HP[t] = HEAP;
    for (let i = 0; i < N; i++) {
      const j = t * N + i;
      s.A[j] = i === 0 ? 0 : rndi(s, 801) - 400;
      s.V[j] = 0;
      s.P[j] = FAN0;
      s.K[j] = 0;
      s.PF[j] = 256;
    }
  }
  ground(s);
}

function ground(s) {
  const BG = s.BG;
  for (let y = 0; y < H; y++) {
    let r = 0, g = 0, b = 0;
    if (y >= 112) {
      const v = 14 + (((y - 112) * 22) >> 4);
      r = v;
      g = v;
      b = v + 4;
    } else if (y >= 96) {
      const v = ((y - 96) * 6) >> 4;
      r = v;
      g = v;
      b = v + 2;
    }
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      BG[o] = r;
      BG[o + 1] = g;
      BG[o + 2] = b;
    }
  }
  // a pool of flood light on the ground in front of each blower, and the blower
  for (let t = 0; t < s.n; t++) {
    const cx = s.bx[t] >> 8, gy = GY[s.row[t]] >> 8;
    const back = s.row[t];
    for (let y = gy - 2; y < H; y++) {
      for (let x = cx - 16; x <= cx + 16; x++) {
        if (x < 0 || x >= W || y < 0) continue;
        const dx = x - cx, dy = (y - gy - 2) * 3;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 256) continue;
        const a = ((256 - d2) * (back ? 22 : 34)) >> 8;
        const o = (y * W + x) * 3;
        BG[o] = Math.min(255, BG[o] + a);
        BG[o + 1] = Math.min(255, BG[o + 1] + ((a * 15) >> 4));
        BG[o + 2] = Math.min(255, BG[o + 2] + ((a * 12) >> 4));
      }
    }
    const bw = back ? 3 : 4;
    for (let y = gy; y <= gy + (back ? 2 : 3); y++) {
      for (let x = cx - bw; x <= cx + bw; x++) {
        if (x < 0 || x >= W || y >= H) continue;
        const o = (y * W + x) * 3;
        const v = y === gy ? (back ? 70 : 96) : back ? 40 : 54;
        BG[o] = v;
        BG[o + 1] = v;
        BG[o + 2] = v + 6;
      }
    }
  }
}

function tube(s, t) {
  const b = t * N;
  const A = s.A, V = s.V, P = s.P, K = s.K;
  // the blower, which rests now and then; its sleeve leans slowly one way and the other
  if (--s.RT[t] <= 0) {
    s.RO[t] ^= 1;
    s.RT[t] = s.RO[t] ? 360 + rndi(s, 480) : 3600 + rndi(s, 6000);
  }
  if (rndi(s, 480) === 0) s.LT[t] = rndi(s, 2 * LEAN + 1) - LEAN;
  s.LN[t] += (s.LT[t] - s.LN[t]) >> 8;
  const lean = s.LN[t];
  let f;
  if (s.bo > 0 || s.RO[t]) f = 0;
  else {
    const w1 = SN[(Math.imul(s.T, 17 + t * 3) + s.PH[t]) & 4095];
    const w2 = SN[(Math.imul(s.T, 7 + t) + (s.PH[t] >> 1)) & 4095];
    f = FAN0 + ((((w1 * w2) >> 14) * 1067) >> 14) + rndi(s, 1229) - 614;
    if (s.DT[t] > 0) {
      s.DT[t]--;
      f = (f * s.DD[t]) >> 8;
    } else if (rndi(s, 200) === 0) {
      s.DT[t] = 20 + rndi(s, 40);
      s.DD[t] = 40 + rndi(s, 160);
    }
  }
  s.FL[t] += ((f - s.FL[t]) * 38) >> 8;
  P[b] = s.FL[t] < 0 ? 0 : s.FL[t];
  // the air climbs the tube to the first choked joint
  for (let i = 1; i < N; i++) {
    const tgt = K[b + i] ? 0 : (((P[b + i - 1] * 254) >> 8) * s.PF[b + i]) >> 8;
    let p = P[b + i] + (((tgt - P[b + i]) * 77) >> 8) - 8;
    P[b + i] = p < 0 ? 0 : p;
  }
  // the head's flutter in the jet
  if (rndi(s, 10) === 0) s.FT[t] = rndi(s, 1201) - 600;
  s.FX[t] += ((s.FT[t] - s.FX[t]) * 24) >> 8;
  const top = P[b + N - 1];
  // the tube spins slowly on its blower, one way and the other, and twists along its length
  if (rndi(s, 180) === 0) s.TT[t] = rndi(s, 545) - 272;
  s.TV[t] += ((s.TT[t] - s.TV[t]) * 6) >> 8;
  s.TW[t] = (s.TW[t] + ((s.TV[t] * top) >> 12)) & 65535;
  if (rndi(s, 240) === 0) s.TGT[t] = rndi(s, 3601) - 1800;
  s.TG[t] += ((s.TGT[t] - s.TG[t]) * 3) >> 8;
  // the joints
  let th = 0;
  for (let i = 1; i < N; i++) {
    const j = b + i;
    th += A[j];
    const pq = P[j - 1];
    let k = KCLOTH + ((((KMAX * ((pq * pq) >> 12)) >> 12) * s.RF[i]) >> 8);
    if (i === 1) k += 40;
    const grav = (((GT * s.LOAD[i]) >> 8) * sinF(th)) >> 14;
    const nz = (rnd(s) >>> 22) - 512;
    let push = (((((nz * pq) >> 12) * i) / (N - 1) | 0) * NZG) >> 8;
    if (i > N - 5) push += (((s.FX[t] * top) >> 12) * (i - N + 5)) >> 2;
    const rest = i === 1 ? lean : 0;
    let v = V[j] - ((k * (A[j] - rest)) >> 8) - ((DAMP * V[j]) >> 8) + grav + push;
    if (v > 3000) v = 3000;
    if (v < -3000) v = -3000;
    V[j] = v;
    let a = A[j] + v;
    if (a > AMAX) {
      a = AMAX;
      V[j] = 0;
    } else if (a < -AMAX) {
      a = -AMAX;
      V[j] = 0;
    }
    A[j] = a;
  }
  // where it lies: cloth that reaches the ground lies along it and folds back into a heap
  const seg = s.seg[s.row[t]];
  const gy = GY[s.row[t]];
  let x = s.bx[t], y = gy;
  th = 0;
  s.X[b] = x;
  s.Y[b] = y;
  for (let i = 1; i < N; i++) {
    const j = b + i;
    th += A[j];
    let nx = x + ((sinF(th) * seg) >> 14);
    let ny = y - ((cosF(th) * seg) >> 14);
    if (ny > gy) {
      let to = sinF(th) >= 0 ? QUART : -QUART;
      if (to > 0 && x - s.bx[t] > s.HP[t]) to = -QUART;
      else if (to < 0 && s.bx[t] - x > s.HP[t]) to = QUART;
      // the fine angle wraps: bring the new heading to the same turn as the old
      let d = (to - th) & 65535;
      if (d >= HALF) d -= 65536;
      let a = A[j] + d;
      if (a > AMAX) a = AMAX;
      if (a < -AMAX) a = -AMAX;
      th += a - A[j];
      A[j] = a;
      V[j] >>= 2;
      nx = x + ((sinF(th) * seg) >> 14);
      ny = gy;
    }
    if (nx < -8192) nx = -8192;
    if (nx > 24576) nx = 24576;
    s.TH[j] = th;
    s.X[j] = nx;
    s.Y[j] = ny;
    x = nx;
    y = ny;
    // the kink: shut when the bend passes the choke angle, open again at three quarters of it
    const bend = i === 1 ? A[j] - s.LN[t] : A[j];
    const ab = bend < 0 ? -bend : bend;
    const tc = (s.thc * (256 + (N - 1 - i) * GRADE)) >> 8;
    // short of it, a bend pinches the air the more the nearer it comes
    if (ab < tc) {
      const r = ((ab << 8) / tc) | 0;
      s.PF[j] = 256 - ((((r * r) >> 8) * PINCH) >> 8);
    } else s.PF[j] = 256 - PINCH;
    if (K[j]) {
      if (ab < (tc * 3) >> 2) K[j] = 0;
    } else if (ab > tc) {
      K[j] = 1;
      // a tube that folds low falls into a heap of its own size
      if (i < 6) s.HP[t] = (3 + rndi(s, 16)) << 8;
    }
  }
}

function tick(s) {
  s.T++;
  // the lot's floods are on the same supply: out with the blowers, and back slower than the air
  if (s.bo > 0) {
    s.bo--;
    s.gl = GLOW;
  } else if (--s.nbo <= 0) {
    s.bo = 150 + rndi(s, 150);
    s.nbo = 10800 + rndi(s, 10800);
  } else if (s.gl < 256) s.gl++;
  for (let t = 0; t < s.n; t++) tube(s, t);
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  const cv = cl(kv[0], -256, 256);
  // the choke angle at each quarter of the knob: 175, 102, 30, 18 and 8 degrees
  const ci = (cv + 256) >> 7, cf = (cv + 256) & 127;
  s.thc = ci >= 4 ? TCA[4] : TCA[ci] + (((TCA[ci + 1] - TCA[ci]) * cf) >> 7);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const n = COUNTS[ni];
  s.sc = SCL[ni];
  const lv = cl(kv[2], -256, 256) + 256;
  const L = 60 + ((lv * 84) >> 9); // LEDs
  const Ls = (L * s.sc) >> 8;
  s.seg[0] = ((Ls << 8) / (N - 1)) | 0;
  s.seg[1] = ((((Ls * 220) >> 8) << 8) / (N - 1)) | 0;
  const tp = cl(kv[3], -256, 256);
  if (tp !== s.tp || !s.init) {
    s.tp = tp;
    cut(s);
  }
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let t = 0; t < NT; t++) {
      s.PH[t] = rndi(s, 4096);
      // each blower is set down leaning its own way
      s.LN[t] = s.LT[t] = rndi(s, 2 * LEAN + 1) - LEAN;
      s.col[t] = t;
    }
    for (let t = NT - 1; t > 0; t--) {
      const u = rndi(s, t + 1);
      const c = s.col[t];
      s.col[t] = s.col[u];
      s.col[u] = c;
    }
    for (let t = 0; t < NT; t++) s.c2[t] = s.col[(t + 3) % NT];
    s.nbo = 4800 + rndi(s, 6000);
    s.n = n;
    lay(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (n !== s.n) {
    s.n = n;
    lay(s);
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

// one segment of a tube into the frame, where it is nearer its own middle line than the
// segments already drawn of the same tube: the band from its first node to its second, and where
// the next segment turns more than CAPA, a round end at the second to fill the outside of the bend.
// Up to a right angle the inside of the bend lies in the next band, so only the outer half of the
// end is drawn. A gentler turn is filled by running the band on past the node by r times the
// angle. The top is open and ends flat.
function segment(s, t, i, R) {
  const j = t * N + i;
  const x0 = s.X[j - 1], y0 = s.Y[j - 1], x1 = s.X[j], y1 = s.Y[j];
  const th = s.TH[j];
  const ux = sinF(th) >> 2, uy = -cosF(th) >> 2; // Q12
  const seg = s.seg[s.row[t]];
  const p = s.P[j];
  // a full tube is round, an empty one a flat band a little narrower
  const r = (R * (180 + ((p * 76) >> 12))) >> 8;
  if (r < 160) return;
  const inv = ((1 << 16) / r) | 0;
  const r2 = r * r;
  let ext = 0, cap = 0, half = 0;
  if (i < N - 1) {
    const a = s.A[j + 1] < 0 ? -s.A[j + 1] : s.A[j + 1];
    if (a > CAPA) {
      cap = 1;
      if (a <= QUART) half = s.A[j + 1] > 0 ? 1 : -1;
    } else ext = (r * a) >> 13;
  }
  // the box round the band's corners, or its first two corners and the round end
  const ex = (r * (uy < 0 ? -uy : uy)) >> 12, ey = (r * (ux < 0 ? -ux : ux)) >> 12;
  const xe = x1 + ((ext * ux) >> 12), ye = y1 + ((ext * uy) >> 12);
  const fx = cap ? r : ex, fy = cap ? r : ey;
  let bx0 = ((x0 - ex < xe - fx ? x0 - ex : xe - fx) - 256) >> 8, bx1 = ((x0 + ex > xe + fx ? x0 + ex : xe + fx) + 256) >> 8;
  let by0 = ((y0 - ey < ye - fy ? y0 - ey : ye - fy) - 256) >> 8, by1 = ((y0 + ey > ye + fy ? y0 + ey : ye + fy) + 256) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  const pq = p >> 8;
  const ca = COL[s.col[t]], cb = COL[s.c2[t]];
  const tw = (s.TW[t] + i * s.TG[t]) & 65535;
  const back = s.row[t];
  // the back row stands in a haze: dimmer, with a little of the night's blue over it
  const hr = back ? 6 : 0, hg = back ? 8 : 0, hb = back ? 14 : 0;
  const seam = i % 3 === 0;
  const FB = s.FB, DB = s.DB, sb = s.ds << 8;
  const sega = (seg + ext + 1) << 12, rs = r << 12; // the tests on the sums before the shift
  const dxe = x1 - x0, dye = y1 - y0;
  const ax = ux << 8, sx = -uy << 8; // what the sums gain an LED to the right
  const kn = bx1 - bx0, slo = 4096 - rs;
  const cx0 = cap ? ((x1 - r) >> 8) - bx0 - 1 : 1, cx1 = cap ? ((x1 + r) >> 8) - bx0 + 1 : 0;
  // the LEDs of a row the band can reach lie between two lines: where they cross the first row,
  // in 1/256 LED, and how far they move a row, worked out once
  const qa = (bx0 << 8) + 128 - x0, qb = (by0 << 8) + 128 - y0;
  let aL = 0, aS = 0, aW = 0, bL = 0, bS = 0, bW = 0;
  if (ax !== 0) {
    const n = (ax > 0 ? 0 : sega) - (qa * ux + qb * uy);
    aL = ((n / ax) | 0) * 256 + ((((n % ax) * 256) / ax) | 0);
    aS = ((-65536 * uy) / ax) | 0;
    aW = ((sega / (ax < 0 ? -ax : ax)) | 0) + 2;
  }
  if (sx !== 0) {
    const n = (sx > 0 ? slo : rs) - (qb * ux - qa * uy);
    bL = ((n / sx) | 0) * 256 + ((((n % sx) * 256) / sx) | 0);
    bS = ((-65536 * ux) / sx) | 0;
    bW = (((rs - slo) / (sx < 0 ? -sx : sx)) | 0) + 2;
  }
  for (let y = by0; y <= by1; y++, aL += aS, bL += bS) {
    const qy = (y << 8) + 128 - y0;
    const hl = back ? (HL[y] * 176) >> 8 : HL[y];
    const sa0 = qa * ux + qy * uy, ss0 = qy * ux - qa * uy;
    let k0 = 0, k1 = kn;
    if (ax !== 0) {
      const lo = aL >> 8;
      if (lo > k0) k0 = lo;
      if (lo + aW < k1) k1 = lo + aW;
    } else if (sa0 < 0 || sa0 >= sega) k1 = -1;
    if (sx !== 0) {
      const lo = bL >> 8;
      if (lo > k0) k0 = lo;
      if (lo + bW < k1) k1 = lo + bW;
    } else if (ss0 < slo || ss0 >= rs) k1 = -1;
    const ey1 = qy - dye;
    if (cap && ey1 * ey1 < r2) {
      if (k1 < k0) {
        k0 = cx0;
        k1 = cx1;
      } else {
        if (cx0 < k0) k0 = cx0;
        if (cx1 > k1) k1 = cx1;
      }
    }
    if (k0 < 0) k0 = 0;
    if (k1 > kn) k1 = kn;
    if (k1 < k0) continue;
    let qx = qa + (k0 << 8);
    let sa = sa0 + ax * k0, ss = ss0 + sx * k0;
    for (let x = bx0 + k0; x <= bx0 + k1; x++, qx += 256, sa += ax, ss += sx) {
      if (sa < 0) continue;
      if (sa >= sega) {
        if (!cap || (half > 0 && ss > 0) || (half < 0 && ss < 0)) continue;
        const ex2 = qx - dxe, ey2 = qy - dye;
        if (ex2 * ex2 + ey2 * ey2 >= r2) continue;
      } else if (ss >= rs || ss < 4096 - rs) continue;
      const along = sa >> 12, side = ss >> 12;
      const as = side < 0 ? -side : side;
      let dn = (as * inv) >> 8;
      if (dn > 255) dn = 255;
      const pix = y * W + x;
      // a mark of another tube is below the stamp and reads huge as unsigned
      if ((DB[pix] - sb) >>> 0 <= dn) continue;
      DB[pix] = sb | dn;
      const si = side < 0 ? 16 - (dn >> 4) : 16 + (dn >> 4);
      const sh = SH[pq * 33 + si];
      let l = sh & 255;
      let g = sh >> 8;
      // the two panels the tube is sewn from, and the seams down it between them
      const ph = (AS[si] + tw) & 65535;
      const c = ph < HALF ? ca : cb;
      if (((ph + 1200) & 32767) < 2400 || (seam && along < 180)) {
        l = (l * 150) >> 8;
        g = 0;
      }
      l = (l * hl) >> 8;
      g = (g * hl) >> 8;
      const o = pix * 3;
      const rr = ((c[0] * l) >> 8) + g + hr, gg = ((c[1] * l) >> 8) + g + hg, bb = ((c[2] * l) >> 8) + g + hb;
      FB[o] = rr > 255 ? 255 : rr;
      FB[o + 1] = gg > 255 ? 255 : gg;
      FB[o + 2] = bb > 255 ? 255 : bb;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, DB = s.DB;
  FB.set(s.BG);
  for (let t = 0; t < s.n; t++) {
    // each tube marks what it draws with a stamp of its own, so the marks need clearing only
    // when the stamps come round
    if (++s.ds > 255) {
      DB.fill(0);
      s.ds = 1;
    }
    const R0 = (RAD[s.row[t]] * s.sc) >> 8;
    for (let i = 1; i < N; i++) segment(s, t, i, (R0 * s.RS[i]) >> 8);
  }
  const gl = s.gl;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, (FB[o] * gl) >> 8, (FB[o + 1] * gl) >> 8, (FB[o + 2] * gl) >> 8);
    }
}
