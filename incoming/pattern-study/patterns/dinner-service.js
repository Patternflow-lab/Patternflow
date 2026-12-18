// ===== Patternflow pattern =====
// Title:   Dinner Service
// Family:  platespin
// Idea:    Plates spin on tall canes, each one running down at its own pace until it starts to wobble, while one performer in the follow spot runs along the row and shakes up whichever is nearest to falling, so the row is always partly steady and partly in danger, and the plate nobody reaches in time slides off and smashes on the stage.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 602; after the plate-spinning act of the variety stage, and the gyroscope: a fast plate holds itself level and a slow one precesses ever wider until it falls
// Round:   602
// ===============================
// @matrix 64x128
// @knobs Peril=-1..1, Plates=0..4, Canes=-1..1, Spot=-1..1
//
// Knob 1: Peril. How fast the plates run down against how fast the performer can run. At -1 each plate spins for most of a minute, the performer strolls along topping them up and the row stands nearly level with its blue rims blurred into rings. At the opening a plate starts to lean a second or two after it was shaken and leans further for ten more, the performer runs to keep up, three or so are always swinging and one goes about every forty seconds. At 1 they run down in a few seconds, the performer dashes and the stage fills with broken china.
// Knob 2: Plates. How many canes stand on the stand: 3, 5, 7 at the opening, 9 or 11. Fewer canes carry bigger plates. A cane taken away goes with its plate; a new one comes up empty and waits for the performer.
// Knob 3: Canes. What the plates stand on. At -1 short stiff rods in two tidy rows, so a plate wobbles on a tip that hardly moves. At the opening bamboo canes of mixed heights that lean a little with the wobble. At 1 tall whippy canes in a ragged skyline whose tips trace wide circles under a slow plate and whip back when it falls.
// Knob 4: Spot. The stage light. At -1 the full stage lights: the whole curtain and every plate lit evenly. At the opening a warm follow spot rides with the performer over a wash and two coloured floods from the wings. At 1 a tight pin spot with the wash and the floods taken out: only the performer and the plate in hand are lit and the rest of the row shows by the glints of its rims.
//
// The plates. Each plate has a spin that runs down at its own rate. While it spins fast the plate
// holds level and its painted cobalt rim blurs into a ring; as it slows the motifs come apart and
// can be seen going round. Below a critical spin it tilts more every moment and the tilt precesses,
// faster the slower it spins, so a dying plate swings in a widening circle, flashing whenever its
// face turns towards the light, and drags the tip of its cane round with it. Past the limit it slides
// off, tumbles and breaks into shards that skitter across the boards and stay there. The glaze throws
// the light that falls on a plate back up onto the curtain above it: a steady plate holds a still
// glow there, a swinging one sends its glow round in a circle twice as wide as its own swing.
//
// The performer. One figure seen from behind in a black tailcoat with white gloves. After each plate
// they look along the row for the one nearest to falling, counting the run as well, and an empty cane
// once it has waited a while, run there, grip the cane and shake it in small circles until the plate
// is back to full spin and level. An empty cane gets a new plate put up on it first.
// The edge of the figure on the side the spot comes from catches a thin warm rim of it, so the dark
// coat stands off the dark boards.
//
// The house. The follow spot is worked by hand from the back of the hall: it trails the performer by
// half a second and drifts a few LEDs off them before the operator brings it back. The board brings a
// rose flood from the left wing and a steel-blue one from the right up and down every few seconds.
// A draught from the wings swells the curtain in tall billows that flatten its folds and catch more
// light, or hollows it so the folds go deep, each for twelve to thirty-six seconds.
//
// The device twin, dinner-service.h, draws the same frames: every number is an integer, the sine
// and the arctangent are tables built from integers, and the random generator is an xorshift seeded
// from one 32-bit draw.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 1800; // thirty seconds before the first frame
const NPX = 11; // canes at most
const NS = 56; // shards kept on the boards
const NB = 4; // billows in the curtain
const PB = 92; // the stand's top row, where the canes stand
const HZ = 99; // the curtain's last row behind the stand
const FL = 103; // the boards' first row in front of the stand
const GY1 = 76, GY2 = 82; // where the gloves grip a cane
const SY = 70; // the follow spot's middle on the curtain
const SPINK = 3277; // rim turn a tick at full spin, Q16 of a turn: three turns a second
const OMC = 62000; // the spin below which a plate starts to tilt
const SE = 5604, CE = 15396; // sine and cosine of the 20 degrees the stage is seen from above, Q14

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a sine of 4096 steps a turn, Q14, by Bhaskara's rational form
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

// the arctangent of t / 256 for t 0..256 as a Q16 angle, found from the sine table
const ATN = new Int32Array(257);
{
  let a = 0;
  for (let t = 0; t <= 256; t++) {
    while (a < 8192 && sinQ(a) * 256 < t * cosQ(a)) a++;
    ATN[t] = a;
  }
}
const idiv = (a, b) => (a / b) | 0;
// the angle of (x, y) as a Q16 turn
function atan2Q(y, x) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = ATN[idiv(ay << 8, ax)];
  else a = 16384 - ATN[idiv(ax << 8, ay)];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// the rim's painted motif, eight to a turn, and the same smeared over the turn a frame sweeps,
// sixteen smears from none to a whole motif
const MOT = new Uint8Array(16 * 256);
{
  const base = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let m = 0;
    if (i < 92) m = 255 - (((i - 46) * (i - 46)) >> 3); // a brush leaf
    else if (i >= 140 && i < 172) m = 210; // a dot
    else if (i >= 196 && i < 206) m = 120; // a fine stroke
    base[i] = m < 0 ? 0 : m;
  }
  for (let l = 0; l < 16; l++) {
    const w = 1 + l * 17;
    for (let i = 0; i < 256; i++) {
      let s = 0;
      for (let k = 0; k < w; k++) s += base[(i - k) & 255];
      MOT[l * 256 + i] = idiv(s, w);
    }
  }
}

// a soft-edged disc of light, 255 at the middle to 0 at the edge, by the square of the distance
const SPOTT = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const t = (i * i) >> 8;
  const u = 255 - t;
  SPOTT[i] = (u * u) >> 8;
}

// a glow, brightest at the middle and fading all the way to its edge
const SOFT = new Int32Array(256);
for (let i = 0; i < 256; i++) SOFT[i] = ((255 - i) * (255 - i)) >> 8;

// the curtain's folds by column, and the swag of the valance
const FOLD = new Int32Array(W);
const SWAG = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const f = sinQ(x * 2900) + (sinQ(x * 1130 + 9000) >> 1) + (sinQ(x * 6100 + 3000) >> 2);
  FOLD[x] = 150 + ((f * 105) >> 15);
  const s = (x & 15) - 8;
  SWAG[x] = 6 - ((s * s * 3) >> 6);
}

function hash(i) {
  let h = Math.imul(i + 7919, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

// ---- the act ----

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newPlate() {
  return {
    m: 2, // 0 spinning, 1 falling, 2 an empty cane
    om: 0, // spin, Q16 of full
    ang: 0, // the rim's turn, Q16
    ph: 0, // which way the tilt leans, Q16
    tl: 0, // tilt, Q16 of the tilt that throws it
    dec: 44, // spin lost a tick
    wt: 0, // ticks an empty cane has waited
    cx: 0, cz: 0, vx: 0, vz: 0, // the cane tip, Q8 LEDs off its rest, and its speed
    fx: 0, fy: 0, fvx: 0, fvy: 0, fl: 0, flr: 0, ly: 0, // a falling plate
  };
}
function newShard() {
  return { on: 0, x: 0, y: 0, vx: 0, vy: 0, ry: 0, k: 0, n: 1, mv: 0 };
}
function newState() {
  const P = [];
  for (let i = 0; i < NPX; i++) P.push(newPlate());
  const S = [];
  for (let i = 0; i < NS; i++) S.push(newShard());
  const B = [];
  for (let i = 0; i < NB; i++) B.push({ x: 0, y: 0, r: 16, amp: 0, L: 1, a: 0, vx: 0 });
  return {
    init: 0, acc: 0, rs: 1, n: 7, P, S, B, sh: 0,
    pv: 0, nv: 2, cv: 0, sv: 0,
    px: 32 << 8, pvx: 0, tg: -1, pm: 0, pw: 0, sp: 0, st: 0, // the performer
    sx: 32 << 8, wx: 0, wy: 0, wtx: 0, wty: 0, wn: 0, // the follow spot, and how far off the performer its operator lets it drift
    lf: 0, rf: 0, ltf: 0, rtf: 0, fn: 0, // the floods from the two wings, Q16, and where the board is taking them
    flx: 0, fly: 0, flt: 0, // the flash where a plate broke
    fc: 0, // frames drawn
    BX: new Int32Array(NPX), TY: new Int32Array(NPX),
  };
}

// where the canes stand and how high they reach, for the count and the Canes knob
function layout(s) {
  const n = s.n, cv = s.cv;
  for (let i = 0; i < n; i++) {
    s.BX[i] = n === 1 ? 32 << 8 : (6 << 8) + idiv(52 * 256 * i, n - 1);
    const h = hash(i * 31 + n);
    const odd = i & 1;
    const tidy = odd ? 68 : 58;
    const mixed = odd ? 38 + (h % 11) : 15 + ((h >>> 8) % 12);
    const wild = odd ? 16 + ((h >>> 4) % 24) : 3 + ((h >>> 12) % 12);
    let t;
    if (cv <= 0) t = (mixed << 8) + (((tidy - mixed) * -cv) << 0);
    else t = (mixed << 8) + ((wild - mixed) * cv);
    s.TY[i] = t;
  }
}

// how far a cane's tip leans under a full tilt and how its spring answers, by the Canes knob
const flexOf = (cv) => (cv <= 0 ? 1280 + ((896 * cv) >> 8) : 1280 + ((1536 * cv) >> 8));
const springOf = (cv) => (cv <= 0 ? 22 - ((26 * cv) >> 8) : 22 - ((15 * cv) >> 8));
// the Peril knob: spin lost a tick and the performer's top speed
const decOf = (pv) => (pv <= 0 ? 44 + ((30 * pv) >> 8) : 44 + ((40 * pv) >> 8));
const runOf = (pv) => (pv <= 0 ? 160 + ((80 * pv) >> 8) : 160 + ((64 * pv) >> 8));
// how far a plate leans for its tilt, Q16: the lean shows early and grows slower towards the fall
function bend(tl) {
  const u = tl > 65535 ? 65535 : tl;
  return ((u >> 2) * ((131072 - u) >> 2)) >> 12;
}

function startPlate(s, i) {
  const p = s.P[i];
  p.m = 0;
  p.om = 5000 + rndi(s, 4000);
  p.tl = 26000 + rndi(s, 8000);
  p.ang = rndi(s, 65536);
  p.ph = rndi(s, 65536);
  p.dec = (decOf(s.pv) * (190 + rndi(s, 140))) >> 8;
  p.wt = 0;
}
function startFall(s, i) {
  const p = s.P[i];
  p.m = 1;
  p.fx = s.BX[i] + p.cx;
  p.fy = s.TY[i] - 256;
  p.fvx = (cosQ(p.ph) * 70) >> 14;
  p.fvy = -36 - rndi(s, 24);
  p.fl = (bend(p.tl) * 7282) >> 16;
  p.flr = 900 + rndi(s, 900);
  p.ly = (FL + 2 + rndi(s, 20)) << 8;
}
function crash(s, i) {
  const p = s.P[i];
  const n = 8 + rndi(s, 5);
  for (let k = 0; k < n; k++) {
    const q = s.S[s.sh];
    s.sh = (s.sh + 1) % NS;
    q.on = 1;
    q.mv = 1;
    q.x = p.fx + (rndi(s, 7) - 3) * 256;
    q.y = p.ly - (rndi(s, 3) << 8);
    q.vx = rndi(s, 420) - 210;
    q.vy = -(30 + rndi(s, 100));
    const r = rndi(s, 10);
    q.k = r < 6 ? 0 : r < 9 ? 1 : 2;
    q.n = rndi(s, 3) === 0 ? 2 : 1;
    let ry = (p.ly >> 8) + rndi(s, 11) - 4;
    if (ry < FL) ry = FL;
    if (ry > 126) ry = 126;
    q.ry = ry << 8;
  }
  s.flx = p.fx;
  s.fly = p.ly;
  s.flt = 10;
  p.m = 2;
  p.wt = 0;
  p.om = 0;
  p.tl = 0;
}

// the cane the performer should go to next: the plate nearest to falling, counting the run there
function pick(s) {
  let best = -1, bv = -2147483647;
  for (let i = 0; i < s.n; i++) {
    const p = s.P[i];
    let u;
    if (p.m === 0) u = p.tl * 2 + (p.om < 60000 ? (60000 - p.om) * 2 : 0);
    else if (p.m === 2) u = 40000 + (p.wt * 80 < 60000 ? p.wt * 80 : 60000);
    else continue;
    let d = (s.BX[i] - s.px) >> 8;
    if (d < 0) d = -d;
    u -= d * 700;
    if (i === s.tg) u -= 30000;
    if (u > bv) {
      bv = u;
      best = i;
    }
  }
  s.tg = best;
  s.pm = 0;
}

// where the performer stops for a cane: beside it, on the side they come from, so both hands reach it
function standAt(x) {
  return x < 10 << 8 ? 10 << 8 : x > 54 << 8 ? 54 << 8 : x;
}
const besideOf = (s, i) => standAt(s.BX[i] + (s.px < s.BX[i] ? -(5 << 8) : 5 << 8));

// a billow of the curtain in the draught from the wings: where, how wide, which way and how long
function newBillow(s, b, first) {
  b.x = (rndi(s, 80) - 8) << 8;
  b.y = (14 + rndi(s, 72)) << 8;
  b.r = 12 + rndi(s, 13);
  b.amp = 50 + rndi(s, 60);
  if (rndi(s, 2)) b.amp = -b.amp;
  b.L = 720 + rndi(s, 1440);
  b.a = first ? rndi(s, b.L) : 0;
  b.vx = rndi(s, 9) - 4;
}

function tick(s) {
  const n = s.n;
  const flex = flexOf(s.cv), K = springOf(s.cv);
  const working = s.pm === 1 && s.tg >= 0 && s.tg < n;
  for (let i = 0; i < n; i++) {
    const p = s.P[i];
    let tx = 0, tz = 0;
    if (p.m === 0) {
      p.om -= p.dec;
      if (p.om < 0) p.om = 0;
      p.ang = (p.ang + ((p.om * SPINK) >> 16)) & 65535;
      p.ph = (p.ph + 655 + (((65536 - p.om) * 3900) >> 16)) & 65535;
      if (p.om < OMC) p.tl += ((OMC - p.om) * 420) >> 16;
      else p.tl -= (p.tl >> 6) + 40;
      if (p.tl < 0) p.tl = 0;
      const lean = (bend(p.tl) * flex) >> 16;
      tx = (cosQ(p.ph) * lean) >> 14;
      tz = (sinQ(p.ph) * lean) >> 14;
      if (p.tl >= 65536) startFall(s, i);
    } else if (p.m === 1) {
      p.fvy += 20;
      p.fx += p.fvx;
      p.fy += p.fvy;
      p.fl = (p.fl + p.flr) & 65535;
      p.ang = (p.ang + ((p.om * SPINK) >> 16)) & 65535;
      if (p.fy >= p.ly) crash(s, i);
    } else p.wt++;
    if (working && i === s.tg) {
      const a = idiv(100 * (PB - (s.TY[i] >> 8)), PB - GY2 + 3);
      tx += (cosQ(s.sp) * a) >> 14;
      tz += (sinQ(s.sp) * a) >> 14;
    }
    p.vx += (((tx - p.cx) * K) >> 8) - ((p.vx * 22) >> 8);
    p.vz += (((tz - p.cz) * K) >> 8) - ((p.vz * 22) >> 8);
    p.cx += p.vx;
    p.cz += p.vz;
  }
  // the performer
  if (s.tg >= n || (s.tg >= 0 && s.P[s.tg].m === 1)) pick(s);
  if (s.tg < 0) pick(s);
  if (s.tg >= 0) {
    const p = s.P[s.tg];
    if (s.pm === 0) {
      const tx = besideOf(s, s.tg);
      const run = runOf(s.pv);
      let want = (tx - s.px) >> 3;
      if (want > run) want = run;
      if (want < -run) want = -run;
      let dv = want - s.pvx;
      if (dv > 14) dv = 14;
      if (dv < -14) dv = -14;
      s.pvx += dv;
      s.px += s.pvx;
      s.st = (s.st + ((s.pvx < 0 ? -s.pvx : s.pvx) * 14)) & 65535;
      const d = tx - s.px;
      if (d > -64 && d < 64 && s.pvx > -40 && s.pvx < 40) {
        s.pm = 1;
        s.pvx = 0;
        s.pw = 46 + rndi(s, 30);
        if (p.m === 2) {
          startPlate(s, s.tg);
          s.pw += 40;
        }
      }
    } else {
      s.sp = (s.sp + 4300) & 65535;
      if (p.m === 0) {
        p.om += 1100;
        if (p.om > 65536) p.om = 65536;
        p.tl -= (p.tl >> 4) + 220;
        if (p.tl < 0) p.tl = 0;
      }
      s.pw--;
      if ((s.pw <= 0 && p.om > 60000 && p.tl < 3000) || s.pw < -90 || p.m !== 0) {
        p.dec = (decOf(s.pv) * (190 + rndi(s, 140))) >> 8;
        pick(s);
      }
    }
  }
  s.sx += (s.px - s.sx) >> 5;
  if (--s.wn <= 0) {
    s.wtx = (rndi(s, 15) - 7) << 8;
    s.wty = (rndi(s, 13) - 6) << 8;
    s.wn = 60 + rndi(s, 120);
  }
  s.wx += (s.wtx - s.wx) >> 6;
  s.wy += (s.wty - s.wy) >> 6;
  if (--s.fn <= 0) {
    s.ltf = rndi(s, 65537);
    s.rtf = rndi(s, 65537);
    s.fn = 240 + rndi(s, 600);
  }
  s.lf += (s.ltf - s.lf) >> 7;
  s.rf += (s.rtf - s.rf) >> 7;
  // the shards
  for (let k = 0; k < NS; k++) {
    const q = s.S[k];
    if (!q.on || !q.mv) continue;
    q.vy += 22;
    q.x += q.vx;
    q.y += q.vy;
    if (q.x < 256) {
      q.x = 256;
      q.vx = -q.vx;
    }
    if (q.x > 62 << 8) {
      q.x = 62 << 8;
      q.vx = -q.vx;
    }
    if (q.y >= q.ry && q.vy > 0) {
      q.y = q.ry;
      q.vy = -((q.vy * 80) >> 8);
      q.vx = (q.vx * 150) >> 8;
      if (q.vy > -40) {
        q.vy = 0;
        q.vx = (q.vx * 170) >> 8;
        if (q.vx > -12 && q.vx < 12) q.mv = 0;
      }
    }
  }
  if (s.flt > 0) s.flt--;
  // the curtain
  for (let j = 0; j < NB; j++) {
    const b = s.B[j];
    b.a++;
    b.x += b.vx;
    if (b.a >= b.L) newBillow(s, b, 0);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.pv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.cv = cl(kv[2], -256, 256);
  s.sv = cl(kv[3], -256, 256);
  s.nv = nk;
  const n = 3 + 2 * nk;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.n = n;
    s.nv = nk;
    layout(s);
    for (let i = 0; i < n; i++) {
      startPlate(s, i);
      const p = s.P[i];
      p.om = 30000 + rndi(s, 35000);
      p.tl = 0;
    }
    for (let j = 0; j < NB; j++) newBillow(s, s.B[j], 1);
    s.px = standAt(s.BX[n >> 1]);
    s.sx = s.px;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (n !== s.n) {
    for (let i = s.n; i < n; i++) {
      const p = s.P[i];
      p.m = 2;
      p.wt = 0;
      p.om = 0;
      p.tl = 0;
      p.cx = p.cz = p.vx = p.vz = 0;
    }
    s.n = n;
    if (s.tg >= n) s.tg = -1;
  }
  layout(s);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

const FB = new Uint8Array(W * H * 3);
const LIT = new Int32Array(3); // the light at a point, per channel, Q8

// the stage light for this frame, by the Spot knob: the wash, the spot's strength and size
let LWI = 0, LSG = 0, LINV = 0, LSX = 0, LSY = SY;
// the wash and the two floods by column, worked out a frame at a time, Q8 per channel
const COL = new Int32Array(W * 3);
// how a flood from the left wing falls off across the stage
const LFALL = new Int32Array(W);
for (let x = 0; x < W; x++) LFALL[x] = idiv((63 - x) * (63 - x) * 256, 3969);
function lightFrame(s) {
  const sv = s.sv;
  LWI = sv <= 0 ? 140 - ((70 * sv) >> 8) : 140 - ((124 * sv) >> 8);
  LSG = sv <= 0 ? 80 + ((80 * sv) >> 8) : 80 + ((180 * sv) >> 8);
  const rs = sv <= 0 ? 26 : 26 - ((13 * sv) >> 8);
  LINV = idiv(16777216, rs * rs * 256);
  LSX = (s.sx + s.wx) >> 4;
  // a tighter spot is brought down onto the performer
  LSY = SY + (sv > 0 ? (14 * sv) >> 8 : 0) + (s.wy >> 8);
  const fg = sv <= 0 ? 150 : 150 - ((130 * sv) >> 8);
  const lf = ((s.lf >> 8) * fg) >> 8, rf = ((s.rf >> 8) * fg) >> 8;
  for (let x = 0; x < W; x++) {
    const l = (lf * LFALL[x]) >> 8, r = (rf * LFALL[63 - x]) >> 8;
    COL[x * 3] = (LWI * 236 + l * 255 + r * 110) >> 8;
    COL[x * 3 + 1] = (LWI * 230 + l * 110 + r * 150) >> 8;
    COL[x * 3 + 2] = (LWI * 250 + l * 150 + r * 255) >> 8;
  }
}
// the stage light at (x, y): the wash and the follow spot, as a colour, into LIT
function lightAt(x, y, floor) {
  const dx = (x << 4) - LSX;
  const dy = floor ? (y - 114) * 44 : (y - LSY) * 11;
  const i = ((dx * dx + dy * dy) * LINV) >> 16;
  const sp = i < 256 ? (SPOTT[i] * LSG) >> 8 : 0;
  const c = (x < 0 ? 0 : x > 63 ? 63 : x) * 3;
  LIT[0] = COL[c] + ((sp * 255) >> 8);
  LIT[1] = COL[c + 1] + ((sp * 222) >> 8);
  LIT[2] = COL[c + 2] + ((sp * 176) >> 8);
}

function blend(x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const o = (y * W + x) * 3;
  if (a >= 256) {
    FB[o] = r > 255 ? 255 : r;
    FB[o + 1] = g > 255 ? 255 : g;
    FB[o + 2] = b > 255 ? 255 : b;
    return;
  }
  const ia = 256 - a;
  const rr = (FB[o] * ia + (r > 255 ? 255 : r) * a) >> 8;
  const gg = (FB[o + 1] * ia + (g > 255 ? 255 : g) * a) >> 8;
  const bb = (FB[o + 2] * ia + (b > 255 ? 255 : b) * a) >> 8;
  FB[o] = rr;
  FB[o + 1] = gg;
  FB[o + 2] = bb;
}

// the stage's own colours, worked out once: the curtain, the valance, the stand and the boards
const ALB = new Uint8Array(W * H * 3);
const FLR = new Uint8Array(H); // 1 where a row is boards outside the stand
const STAND = (x, y) => y >= PB - 1 && y < FL && x >= 2 && x <= 61;
for (let y = 0; y < H; y++) {
  FLR[y] = y >= HZ ? 1 : 0;
  for (let x = 0; x < W; x++) {
    let ar, ag, ab;
    if (STAND(x, y)) {
      // a black lacquered box with a lit top edge and two gold lines
      if (y < PB + 1) {
        ar = 96;
        ag = 84;
        ab = 80;
      } else if (y === PB + 2 || y === FL - 2) {
        ar = 210;
        ag = 160;
        ab = 70;
      } else {
        const gl = 30 + ((hash(x * 17 + y) & 7) << 1);
        ar = gl;
        ag = gl - 4;
        ab = gl;
      }
    } else if (y < HZ) {
      // the curtain, and the valance with its gold fringe
      const sw = SWAG[x];
      if (y < sw) {
        const v = 150 + y * 16;
        ar = (150 * v) >> 8;
        ag = (26 * v) >> 8;
        ab = (40 * v) >> 8;
      } else if (y === sw) {
        ar = 220;
        ag = 160;
        ab = 60;
      } else {
        const f = FOLD[x] - ((y < 30 ? 30 - y : 0) << 1);
        ar = (170 * f) >> 8;
        ag = (30 * f) >> 8;
        ab = (46 * f) >> 8;
      }
    } else {
      // the boards
      const yy = y - HZ;
      const seam = yy === 2 || yy === 5 || yy === 9 || yy === 14 || yy === 20 || yy === 27;
      const grain = (hash(y * 131 + (x >> 3)) & 15) - 8;
      ar = seam ? 40 : 92 + grain;
      ag = seam ? 24 : 58 + (grain >> 1);
      ab = seam ? 16 : 36;
    }
    const o = (y * W + x) * 3;
    ALB[o] = ar;
    ALB[o + 1] = ag;
    ALB[o + 2] = ab;
  }
}

// the billows over the curtain on a grid of 8 LEDs, worked out a frame at a time
const GW = 9, GH = 14;
const CF = new Int32Array(GW * GH);
const RV = new Int32Array(GW);
const BE = new Int32Array(NB), BI = new Int32Array(NB);
function billows(s) {
  for (let j = 0; j < NB; j++) {
    const b = s.B[j];
    BE[j] = (sinQ(idiv(b.a * 32768, b.L)) * b.amp) >> 14;
    BI[j] = idiv(16777216, b.r * b.r * 256);
  }
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      let v = 0;
      for (let j = 0; j < NB; j++) {
        const b = s.B[j];
        const dx = gx * 128 - (b.x >> 4), dy = (gy * 128 - (b.y >> 4)) >> 2;
        const i = ((dx * dx + dy * dy) * BI[j]) >> 16;
        if (i < 256) v += (BE[j] * SPOTT[i]) >> 8;
      }
      CF[gy * GW + gx] = v;
    }
}

// the stage's colours this frame with the billows in them, and the same lit by the wash and the
// floods alone: a quarter of the rows are worked out again each frame, all of them on the first
const ALBF = new Uint8Array(W * H * 3);
const BASE = new Uint8Array(W * H * 3);
function background(s) {
  const all = s.fc === 0, ph = s.fc & 3;
  for (let y = 0; y < H; y++) {
    if (!all && (y & 3) !== ph) continue;
    const gy = y >> 3, fy = y & 7;
    if (y < HZ)
      for (let gx = 0; gx < GW; gx++) {
        const a = CF[gy * GW + gx];
        RV[gx] = a + (((CF[(gy + 1) * GW + gx] - a) * fy) >> 3);
      }
    const top = y < 30 ? (30 - y) << 1 : 0;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      let ar = ALB[o], ag = ALB[o + 1], ab = ALB[o + 2];
      if (y < HZ && y > SWAG[x] && !STAND(x, y)) {
        // the velvet: a billow forward flattens its folds and catches more light, a hollow deepens them
        const gx = x >> 3;
        const bv = RV[gx] + (((RV[gx + 1] - RV[gx]) * (x & 7)) >> 3);
        const f = FOLD[x] - top;
        let v = 150 + (((f - 150) * (256 - bv)) >> 8) + (bv > 0 ? bv >> 1 : bv >> 2);
        if (v < 0) v = 0;
        if (v > 255) v = 255;
        ar = (170 * v) >> 8;
        ag = (30 * v) >> 8;
        ab = (46 * v) >> 8;
      }
      ALBF[o] = ar;
      ALBF[o + 1] = ag;
      ALBF[o + 2] = ab;
      const c = x * 3;
      const r = (ar * COL[c]) >> 8, g = (ag * COL[c + 1]) >> 8, b = (ab * COL[c + 2]) >> 8;
      BASE[o] = r > 255 ? 255 : r;
      BASE[o + 1] = g > 255 ? 255 : g;
      BASE[o + 2] = b > 255 ? 255 : b;
    }
  }
  FB.set(BASE);
  // the follow spot, over the rows it reaches
  for (let y = 0; y < H; y++) {
    const dyc = (y - LSY) * 11, dyf = (y - 114) * 44;
    const dyc2 = dyc * dyc, dyf2 = dyf * dyf;
    const floorRow = FLR[y];
    if (((dyc2 * LINV) >> 16) >= 256 && (!floorRow || ((dyf2 * LINV) >> 16) >= 256)) continue;
    if (floorRow && y < FL) {
      for (let x = 0; x < W; x++) spotAt(x, y, STAND(x, y) ? dyc2 : dyf2);
    } else {
      // along a row of one kind the light falls off both ways from the spot's column
      const dy2 = floorRow ? dyf2 : dyc2;
      let xc = LSX >> 4;
      xc = xc < 0 ? 0 : xc > 63 ? 63 : xc;
      for (let x = xc; x >= 0 && spotAt(x, y, dy2); x--);
      for (let x = xc + 1; x < W && spotAt(x, y, dy2); x++);
    }
  }
}
// one LED in the follow spot, false where the spot does not reach it
function spotAt(x, y, dy2) {
  const dx = (x << 4) - LSX;
  const i = ((dx * dx + dy2) * LINV) >> 16;
  if (i >= 256) return false;
  const sp = (SPOTT[i] * LSG) >> 8;
  const c = x * 3, o = (y * W + x) * 3;
  const lr = COL[c] + ((sp * 255) >> 8), lg = COL[c + 1] + ((sp * 222) >> 8), lb = COL[c + 2] + ((sp * 176) >> 8);
  const r = (ALBF[o] * lr) >> 8, g = (ALBF[o + 1] * lg) >> 8, b = (ALBF[o + 2] * lb) >> 8;
  FB[o] = r > 255 ? 255 : r;
  FB[o + 1] = g > 255 ? 255 : g;
  FB[o + 2] = b > 255 ? 255 : b;
  return true;
}

function canes(s) {
  for (let i = 0; i < s.n; i++) {
    const p = s.P[i];
    const bx = s.BX[i], ty = s.TY[i] >> 8;
    const len = PB - ty;
    if (len <= 0) continue;
    for (let y = ty; y < PB; y++) {
      const u = idiv((PB - y) << 8, len);
      const xq = bx + ((p.cx * ((u * u) >> 8)) >> 8);
      const x0 = xq >> 8, fr = xq & 255;
      lightAt(x0, y, 0);
      const node = (PB - y) % 9 === 0;
      const cr = node ? 150 : 206, cg = node ? 120 : 176, cb = node ? 70 : 112;
      const r = (cr * LIT[0]) >> 8, g = (cg * LIT[1]) >> 8, b = (cb * LIT[2]) >> 8;
      blend(x0, y, r, g, b, 256 - fr);
      blend(x0 + 1, y, r, g, b, fr);
    }
  }
}

// one plate as a disc at (cx, cy) Q8 with radius R Q8, tilted by th towards ph, its rim turned by ang
function plate(s, cx, cy, R, th, ph, ang, om) {
  const st = sinQ(th), ct = cosQ(th), sp = sinQ(ph), cp = cosQ(ph);
  // the disc's two axes on the screen, Q14
  const a = sp, c = (-cp * SE) >> 14;
  const b = (-ct * cp) >> 14;
  const d = ((-st * CE) >> 14) - ((((ct * sp) >> 14) * SE) >> 14);
  let det = (a * d - b * c) >> 14;
  if (det > -500 && det < 500) det = det < 0 ? -500 : 500;
  const ia = idiv(d * 1024, det), ib = idiv(-b * 1024, det), ic = idiv(-c * 1024, det), id = idiv(a * 1024, det);
  const nY = ct, nZ = (st * sp) >> 14;
  const facing = (nY * SE + nZ * CE) >> 14;
  const nL = (nY * 9830 + nZ * 13107) >> 14;
  const nH = (nY * 7799 + nZ * 14401) >> 14;
  const UH = (-cp * 14401) >> 14;
  const VH = ((st * 7799) >> 14) - ((((ct * sp) >> 14) * 14401) >> 14);
  lightAt(cx >> 8, cy >> 8, 0);
  const shade = 150 + ((nL * 106) >> 14);
  const lr = (LIT[0] * shade) >> 8, lg = (LIT[1] * shade) >> 8, lb = (LIT[2] * shade) >> 8;
  let gl = (nH - 11000) >> 4;
  if (gl < 0) gl = 0;
  if (gl > 230) gl = 230;
  // how far the rim turns while a frame is shown, as a smear of the motif
  let lv = (om * 15) >> 16;
  if (lv > 15) lv = 15;
  const R2 = (R * R) >> 8;
  const inv = idiv(16777216, R2);
  const ri = (R >> 8) + 1;
  // the disc reaches no further up or down than R times the sum of its axes' heights
  let ey = (((R >> 4) * ((c < 0 ? -c : c) + (d < 0 ? -d : d))) >> 18) + 2;
  if (ey > ri) ey = ri;
  const x0 = (cx >> 8) - ri, x1 = (cx >> 8) + ri, y0 = (cy >> 8) - ey, y1 = (cy >> 8) + ey;
  for (let y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      // four samples for the edge, the middle one for the colour
      let cov = 0;
      for (let k = 0; k < 4; k++) {
        const dx = (x << 8) + 64 + ((k & 1) << 7) - cx, dy = (y << 8) + 64 + ((k >> 1) << 7) - cy;
        const p = (ia * dx + ib * dy) >> 10, q = (ic * dx + id * dy) >> 10;
        if (p > -8192 && p < 8192 && q > -8192 && q < 8192 && ((p * p + q * q) >> 8) < R2) cov++;
      }
      if (!cov) continue;
      const dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
      let p = (ia * dx + ib * dy) >> 10, q = (ic * dx + id * dy) >> 10;
      if (p > 8191) p = 8191;
      if (p < -8191) p = -8191;
      if (q > 8191) q = 8191;
      if (q < -8191) q = -8191;
      let rr = (((p * p + q * q) >> 8) * inv) >> 16;
      if (rr > 255) rr = 255;
      let r, g, bb;
      if (facing >= 0) {
        const al = atan2Q(q, p);
        let m = 0;
        if (rr >= 92 && rr < 176) m = MOT[lv * 256 + ((((al - ang) & 65535) * 8) >> 8 & 255)];
        else if (rr >= 40 && rr < 54) m = 190;
        else if (rr < 7) m = 150;
        r = 236 - ((m * 204) >> 8);
        g = 234 - ((m * 172) >> 8);
        bb = 226 - ((m * 60) >> 8);
        r = (r * lr) >> 8;
        g = (g * lg) >> 8;
        bb = (bb * lb) >> 8;
        let h = gl;
        if (rr > 176) {
          const rn = (9397 * nH + 13421 * ((cosQ(al) * UH + sinQ(al) * VH) >> 14)) >> 14;
          let rg = (rn - 14700) >> 3;
          if (rg > 0) h += rg > 200 ? 200 : rg;
        }
        if (h > 0) {
          const hl = (h * (LIT[1] + 40)) >> 8;
          r += hl;
          g += hl;
          bb += hl;
        }
      } else {
        // the unglazed foot
        const foot = rr >= 110 && rr < 150;
        r = foot ? 120 : 176;
        g = foot ? 104 : 160;
        bb = foot ? 84 : 132;
        r = (r * lr) >> 9;
        g = (g * lg) >> 9;
        bb = (bb * lb) >> 9;
      }
      blend(x, y, r, g, bb, cov << 6);
    }
  }
}

const RADS = [2176, 2048, 1856, 1664, 1536];

// each plate's glaze throws the light that falls on it back up onto the curtain above it: a
// level plate holds its patch still, a tilting one swings it twice as far as it tilts
function reflections(s) {
  const R = RADS[s.nv];
  const rx = (R * 6) >> 10, ry = (R * 4) >> 10; // the patch's half size, LEDs
  const ix = idiv(65536, rx * rx), iy = idiv(65536, ry * ry);
  for (let i = 0; i < s.n; i++) {
    const p = s.P[i];
    if (p.m !== 0) continue;
    const px0 = s.BX[i] + p.cx, py0 = s.TY[i] - 256;
    lightAt(px0 >> 8, py0 >> 8, 0);
    const lr = (LIT[0] * 700) >> 8, lg = (LIT[1] * 700) >> 8, lb = (LIT[2] * 700) >> 8;
    const th = (bend(p.tl) * 7282) >> 16;
    const off = (th * 400) >> 8;
    const cx = px0 + ((cosQ(p.ph) * off) >> 14);
    const cy = py0 - (15 << 8) - ((sinQ(p.ph) * off) >> 14);
    const x0 = (cx >> 8) - rx, x1 = (cx >> 8) + rx, y0 = (cy >> 8) - ry, y1 = (cy >> 8) + ry;
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= HZ) continue;
      const dy = (y << 8) + 128 - cy;
      const qy = (((dy >> 4) * (dy >> 4)) * iy) >> 8;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W || y <= SWAG[x] || STAND(x, y)) continue;
        const dx = (x << 8) + 128 - cx;
        const k = (qy + ((((dx >> 4) * (dx >> 4)) * ix) >> 8)) >> 8;
        if (k >= 256) continue;
        const f = SOFT[k], f2 = (f * f) >> 8;
        const o = (y * W + x) * 3;
        // the pile takes the colour of the cloth, and where the glow is strongest its tips take the
        // light's own, so the middle goes pale and the edge stays red
        const r = FB[o] + ((((ALB[o] * lr) >> 8) * f) >> 8) + ((lr * f2) >> 10);
        const g = FB[o + 1] + ((((ALB[o + 1] * lg) >> 8) * f) >> 8) + ((lg * f2) >> 10);
        const b = FB[o + 2] + ((((ALB[o + 2] * lb) >> 8) * f) >> 8) + ((lb * f2) >> 10);
        FB[o] = r > 255 ? 255 : r;
        FB[o + 1] = g > 255 ? 255 : g;
        FB[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
}

function plates(s) {
  const R = RADS[s.nv];
  for (let i = 0; i < s.n; i++) {
    const p = s.P[i];
    if (p.m === 0) {
      const cx = s.BX[i] + p.cx;
      const cy = s.TY[i] - 256 + ((p.cz * SE) >> 14);
      plate(s, cx, cy, R, (bend(p.tl) * 7282) >> 16, p.ph, p.ang, p.om);
    }
  }
  for (let i = 0; i < s.n; i++) {
    const p = s.P[i];
    if (p.m === 1) plate(s, p.fx, p.fy, R, p.fl, p.ph, p.ang, p.om);
  }
}

function shards(s) {
  for (let k = 0; k < NS; k++) {
    const q = s.S[k];
    if (!q.on) continue;
    const x = q.x >> 8, y = q.y >> 8;
    if (y < 0 || y >= H) continue;
    lightAt(x, y, 1);
    let r = q.k === 1 ? 50 : q.k === 2 ? 220 : 236, g = q.k === 1 ? 74 : q.k === 2 ? 170 : 232, b = q.k === 1 ? 180 : q.k === 2 ? 80 : 222;
    const tw = (hash(k * 7 + (q.x >> 6)) & 63) + 192;
    r = (((r * LIT[0]) >> 8) * tw) >> 8;
    g = (((g * LIT[1]) >> 8) * tw) >> 8;
    b = (((b * LIT[2]) >> 8) * tw) >> 8;
    blend(x, y, r, g, b, 256);
    if (q.n === 2) blend(x + 1, y, (r * 3) >> 2, (g * 3) >> 2, (b * 3) >> 2, 256);
  }
  if (s.flt > 0) {
    const x = s.flx >> 8, y = s.fly >> 8, v = s.flt * 24;
    blend(x, y, 255, 250, 240, 256);
    blend(x - 1, y, 255, 250, 240, v);
    blend(x + 1, y, 255, 250, 240, v);
    blend(x, y - 1, 255, 250, 240, v);
    blend(x, y + 1, 255, 250, 240, v >> 1);
  }
}

// the performer seen from behind: a top hat, the back of the head, a tailcoat with its tails, the
// trousers below, two arms and white gloves
const ROW = new Int32Array(W);
const ARM = new Int32Array(12);
// the row's parts, one wider each side so the edge can be read
const PART = new Int32Array(W + 2);
// what of the body is at a row yy below the collar and a distance adx (Q8 LEDs) from its middle:
// 0 nothing, 1 coat, 4 collar, 6 trousers
function bodyAt(yy, adx) {
  if (yy < 2) return adx < (yy ? 563 : 461) ? 4 : 0;
  let hw;
  if (yy < 5) hw = yy === 2 ? 1024 : yy === 3 ? 1536 : 1843;
  else if (yy < 11) hw = 1946 - (yy - 5) * 43;
  else if (yy < 17) hw = 1638 - (yy - 11) * 34;
  else if (yy < 20) hw = 1434 + (yy - 17) * 34;
  else if (yy < 31) {
    // the tails part over the legs
    hw = 1536 + (yy - 20) * 15;
    const gap = 128 + (yy - 20) * 46;
    if (adx < gap) return 6;
    return adx < hw ? 1 : 0;
  } else return adx >= 128 && adx < 768 ? 6 : 0;
  return adx < hw ? 1 : 0;
}
function performer(s) {
  const bx = s.px;
  const run = s.pm === 0 && (s.pvx > 20 || s.pvx < -20);
  const bob = run ? (sinQ(s.st << 1) * 256) >> 14 : 0;
  const hy = (87 << 8) + (bob > 0 ? bob : -bob);
  // the gloves
  let g1x, g1y, g2x, g2y;
  if (s.pm === 1 && s.tg >= 0 && s.tg < s.n) {
    const p = s.P[s.tg];
    const i = s.tg;
    const ty = s.TY[i] >> 8, len = PB - ty;
    const u1 = idiv((PB - GY1) << 8, len), u2 = idiv((PB - GY2) << 8, len);
    g1x = s.BX[i] + ((p.cx * ((u1 * u1) >> 8)) >> 8);
    g2x = s.BX[i] + ((p.cx * ((u2 * u2) >> 8)) >> 8);
    g1y = GY1 << 8;
    g2y = GY2 << 8;
  } else {
    const sw = run ? (sinQ(s.st) * 640) >> 14 : 0;
    g1x = bx - (8 << 8);
    g1y = (104 << 8) + sw;
    g2x = bx + (8 << 8);
    g2y = (104 << 8) - sw;
  }
  // each glove hangs from the shoulder on its side
  const lft = g1x < g2x;
  const lx = lft ? g1x : g2x, ly = lft ? g1y : g2y, rx = lft ? g2x : g1x, ry = lft ? g2y : g1y;
  for (let k = 0; k < 2; k++) {
    const ax = bx + (k ? 6 << 8 : -(6 << 8)), ay = 94 << 8;
    const vx = ((k ? rx : lx) - ax) >> 4, vy = ((k ? ry : ly) - ay) >> 4;
    let l2 = vx * vx + vy * vy;
    if (l2 < 1) l2 = 1;
    ARM[k * 6] = ax;
    ARM[k * 6 + 1] = ay;
    ARM[k * 6 + 2] = vx;
    ARM[k * 6 + 3] = vy;
    ARM[k * 6 + 4] = idiv(1 << 24, l2);
    ARM[k * 6 + 5] = l2;
  }
  const xa = (bx >> 8) - 13, xb = (bx >> 8) + 13;
  // the edge of the figure on the side the spot stands catches it
  const sxl = LSX >> 4, bxl = bx >> 8;
  const rr = sxl >= bxl - 2, rl = sxl <= bxl + 2;
  for (let x = 0; x < W; x++) ROW[x] = 0;
  const hatTop = (hy >> 8) - 12, brim = (hy >> 8) - 5;
  // nothing of the figure is higher than the hat or a glove
  const gtop = ((g1y < g2y ? g1y : g2y) >> 8) - 2;
  for (let y = hatTop < gtop ? hatTop : gtop; y < H; y++) {
    for (let x = xa - 1; x <= xb + 1; x++)
      if (x >= -1 && x <= W) PART[x + 1] = 0;
    for (let x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const px = (x << 8) + 128, py = (y << 8) + 128;
      // 0 none, 1 coat, 2 hat, 3 hair, 4 collar, 5 glove, 6 trousers
      let part = 0;
      const ox = px - bx;
      {
        const ax = (px - g1x) >> 4, ay = (py - g1y) >> 4, bx2 = (px - g2x) >> 4, by = (py - g2y) >> 4;
        if (ax * ax + ay * ay < 760 || bx2 * bx2 + by * by < 760) part = 5;
      }
      if (!part && y >= hatTop && y <= brim) {
        if (y === brim ? ox > -(5 << 8) - 64 && ox < (5 << 8) + 64 : ox > -(3 << 8) - 64 && ox < (3 << 8) + 64) part = 2;
      }
      if (!part) {
        const hx = ox >> 4, hh = (py - hy) >> 4;
        if (hx * hx * 4489 + hh * hh * 2916 < 13089924) part = 3;
      }
      if (!part && y >= 90) part = bodyAt(y - 90, ox < 0 ? -ox : ox);
      if (!part) {
        for (let k = 0; k < 2; k++) {
          const wx = (px - ARM[k * 6]) >> 4, wy = (py - ARM[k * 6 + 1]) >> 4;
          const vx = ARM[k * 6 + 2], vy = ARM[k * 6 + 3];
          const dot = wx * vx + wy * vy;
          const t = dot <= 0 ? 0 : dot >= ARM[k * 6 + 5] ? 256 : (dot * ARM[k * 6 + 4]) >> 16;
          const qx = wx - ((vx * t) >> 8), qy = wy - ((vy * t) >> 8);
          if (qx * qx + qy * qy < 620) {
            part = 1;
            break;
          }
        }
      }
      PART[x + 1] = part;
    }
    for (let x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const part = PART[x + 1];
      if (!part) {
        ROW[x] = 0;
        continue;
      }
      lightAt(x, y, 0);
      let r, g, b;
      if (part === 5) {
        r = 240;
        g = 238;
        b = 230;
      } else if (part === 4) {
        r = 220;
        g = 218;
        b = 210;
      } else if (part === 6) {
        r = 34;
        g = 32;
        b = 40;
      } else if ((rr && PART[x + 2] === 0) || (rl && PART[x] === 0)) {
        // a rim of warm light down the lit side
        r = 190;
        g = 140;
        b = 128;
      } else if (!ROW[x]) {
        // the top edge catches the spot
        r = part === 3 ? 70 : 96;
        g = part === 3 ? 54 : 88;
        b = part === 3 ? 44 : 96;
      } else if (part === 2) {
        r = y === hatTop + 4 ? 70 : 26;
        g = y === hatTop + 4 ? 20 : 24;
        b = y === hatTop + 4 ? 24 : 30;
      } else if (part === 3) {
        r = 40;
        g = 28;
        b = 22;
      } else {
        r = 64;
        g = 52;
        b = 78;
      }
      ROW[x] = 1;
      blend(x, y, (r * LIT[0]) >> 8, (g * LIT[1]) >> 8, (b * LIT[2]) >> 8, 256);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  lightFrame(s);
  billows(s);
  background(s);
  s.fc++;
  reflections(s);
  canes(s);
  plates(s);
  shards(s);
  performer(s);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
