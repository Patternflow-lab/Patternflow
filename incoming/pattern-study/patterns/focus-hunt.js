// ===== Patternflow pattern =====
// Title:   Focus Hunt
// Family:  autofocus
// Idea:    A contrast-detection autofocus loop hunts for the focus of a night scene of thirty lights at different depths: it goes on while the picture gets sharper and turns back when it does not, so the lights swell into discs the shape of the aperture, shrink to points as the lens overshoots the peak and swell again when they drift in depth, with the whole frame breathing a little as the lens moves.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: contrast-detection autofocus, a hill climb on image sharpness that reverses on a drop and hunts about the peak (camera practice, from memory); bokeh discs in the shape of the iris, and focus breathing, the angle of view shifting with focus (optics, from memory); automatic exposure holding a mean level (camera practice, from memory); the lights, the loop's constants and the drawing original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Blades=5..16, Reflex=0..4, Spread=-1..1, Rim=-1..1
//
// Knob 1: Blades. How many blades the iris has, a pentagon at 5, the opening, and almost a circle past 13. Every light that is out of focus is a disc of that many sides, so the knob changes the outline of everything at once. The count is rounded to a whole blade.
// Knob 2: Reflex. How hurried the autofocus is. It measures about every 0.64 s at 0 and every 0.14 s at 4 (0.30 s at the opening), and its first step is 3% of the lens travel at 0 and 24% at 4. A step that does not help is cut to half at 0 and to 96% at 4, so the low end settles in a step or two and the high end keeps hunting for many seconds before it locks. A lock is held for 3.5 s at 0 and 0.5 s at 4, and it is given up when the sharpness drops 44% below its best at 0 and 9% at 4.
// Knob 3: Spread. How far apart in depth the lights are. At -1 the depths differ by a fifth of what they do at 1, so one focus brings all thirty to points together and the picture is a field of small lights; at 0, the opening, by two thirds; at 1 the lights stand in five layers of depth and the picture is never sharp all over.
// Knob 4: Rim. How a disc's light is spread across it. At 0 it is flat, at 1 the middle falls to an eighth and the light gathers at the rim as it does in a lens with a bright edge, at -1 it peaks in the middle and fades to nothing at the edge. The light in a disc is the same all the way, so the knob moves it and does not add any. The opening, 0.06, is flat with a thin bright edge.
//
// The picture. Thirty lights shaken loose from a grid of five by six, on a ground that is never quite black: amber, cream, ice blue, rose and orange, dealt out at random from the same thirty each time. Each light has a brightness of its own and sways about its place on clocks of 24 to 86 s. Three in five put themselves out for part of a cycle of 18 to 72 s. Behind them three patches of haze, indigo, umber and teal, drift on clocks of 65 to 159 s, and each light leaks a veil of its own colour that the lens does not focus away. The haze and the veil are laid on a grid of 4 LED cells and drawn up to the panel by interpolation.
//
// The lens. One number, the focus, glides to its next target over two thirds of each tick. At every tick the loop adds up how sharp the lights are, each light's brightness squared over the area of its disc, which is large while the lights are small and bright and falls as they swell. It does not see the haze or the veil. If the sum rose by more than the dead band it steps on the same way. If it fell, it turns round and shortens the step. If it did not change, it shortens the step. Under 1% of the travel it locks, and when the sharpness falls away from its best, which happens as the depths drift, it starts over from a coarse step in a random direction. The whole scene drifts in depth on two clocks of 34 s and 60 s and each light on a clock of its own, so the best focus never stays where it was.
//
// The disc. A light's radius is 2.5 LED in focus and grows by 32 LED for every turn of the lens it is away from the focus, to at most 22 LED. Its light is not conserved: the brightness falls as the radius to the power -0.5, so a disc ten times wider is a third as bright and still shows, and inside 3 LED a light is up to twice as bright, which blows a sharp one out to white. The frame scales about its centre by up to 3.2% either way as the focus moves, as a lens does when it breathes.
//
// The exposure. A slow gain on the whole frame, from 0.35 to 2.5, follows the mean level of the last frame towards 88 of 255, over a few seconds. The lens does not see it. Without it a scene locked in focus was a quarter as bright as the same scene swollen into discs, and the four quarters of a 900 s run differed by 13% at the lowest knobs.
//
// The first frame. The clocks and the loop run 30 s of panel time (900 steps of 33 ms) with the knobs as they stand on the first update, so the opening is already mid-hunt, whatever the knobs.
//
// The device twin, focus-hunt.h, draws the same frames. Each light is a splat over its own bounding box, one row of 64 accumulators at a time, so no frame buffer exists. A 64 by 64 table gives every cell's distance to the polygon's edge, built from an integer sine whenever Blades changes, so no angle is computed at draw time, and a 256 step profile table, rebuilt when Rim changes, turns the distance into a brightness. Small discs are blended towards a round one of the same area so that a 3 LED light does not turn into a lopsided speck. The clocks count microseconds, every random number is one 32-bit draw, and the loop that hunts for focus is all integers, so a .h that draws esp_random() where this draws Math.random() makes the same decisions, frame for frame.

const W = 64;
const H = 128;
const NS = 30;
const RQN = 360; // radius tables, in 1/16 LED
const R0 = 640; // an in-focus light, 2.5 LED, Q8
const GB = 8192; // radius gained per whole turn of focus, 32 LED, Q8
const RMAX = 5632; // 22 LED
const FLO = 2600;
const FHI = 62900;
const K0 = 10;
const AET = 88; // the exposure aims at this mean level
const AEL = 90;
const AEH = 640;
const LOCKSTEP = 700;
const MINSTEP = 420;
const CXQ = 8064; // panel centre, Q8
const CYQ = 16256;
const SEC = 1000000;

// sine in Q14, 2048 steps a turn, a fifth-order series in integers so both sides agree to the bit
const SIN = new Int16Array(2048);
{
  for (let i = 0; i <= 512; i++) {
    const x = (i * 51472) >> 9;
    const x2 = (x * (x >> 4)) >> 11;
    let t = 32768;
    t = 32768 - Math.floor((x2 * (t >> 3)) / (72 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (42 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (20 * 4096));
    t = 32768 - Math.floor((x2 * (t >> 3)) / (6 * 4096));
    let v = (x * t) >> 16;
    if (i === 512) v = 16384;
    SIN[i] = v;
    SIN[1024 - i] = v;
    SIN[1024 + i] = -v;
    if (i > 0) SIN[2048 - i] = -v;
  }
}

function isqrt(n) {
  let res = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// colours of the lights: amber, cream, ice blue, rose, sodium orange
const PAL = [
  [255, 140, 26],
  [255, 218, 160],
  [112, 170, 255],
  [255, 72, 128],
  [255, 96, 16],
];
const PICK = [0, 2, 3, 0, 1, 2, 4, 0, 3, 2, 0, 3, 2, 0, 4, 3, 2, 0, 1, 3, 2, 0, 4, 3, 1, 2, 0, 3, 0, 2];
const LAYER = [-23000, -11500, 0, 11500, 23000];
// the sky glow behind the lights: three wide soft patches of haze (indigo, umber, teal) that drift on slow clocks of their own
const HZC = [[28, 24, 73], [63, 28, 25], [11, 49, 60]];
const HZW = [43, 30, 53, 37, 59, 27, 50, 34, 66];
const BUMP = new Int32Array(64);
for (let i = 0; i < 64; i++) BUMP[i] = ((64 - i) * (64 - i)) >> 4;

// the autofocus loop's constants by Reflex, at 0, 1, 2, 3 and 4, interpolated in sixteenths
const A_COARSE = [2000, 3600, 6200, 10400, 16000]; // first step, Q16 of the lens travel
const A_TICK = [640000, 440000, 300000, 200000, 140000]; // one measure and move, microseconds
const A_SHRINK = [128, 160, 184, 214, 245]; // Q8: the step kept after a turn back
const A_EPS = [30, 22, 14, 8, 3]; // Q8: a change in contrast this small counts as none
const A_TRIG = [112, 80, 56, 38, 24]; // Q8: the drop in contrast that sends a locked lens hunting again
const A_HOLD = [3500000, 2400000, 1600000, 900000, 500000]; // the least time a lock is kept
const lerp5 = (a, rr) => {
  const i = rr >> 4 > 3 ? 3 : rr >> 4;
  return a[i] + (((a[i + 1] - a[i]) * (rr - (i << 4))) >> 4);
};

// spread of depths by Spread, in 33 steps, Q15
const SPT = new Int32Array(65);
for (let i = 0; i <= 64; i++) SPT[i] = i < 32 ? 5900 + (((21300 - 5900) * i) >> 5) : 21300 + (((32768 - 21300) * (i - 32)) >> 5);

// the edge softness classes, relative to the radius, Q8
const SWN = [15, 23, 33, 49, 72, 107, 159, 230];
const HALO = [0, 0, 0, 0, 12, 20, 28, 34];
const LBIG = 371; // the big classes' table covers -1.45..1.45 of the radius, Q8
const LSML = 768; // the small classes' covers -3..3

const SC = new Uint8Array(RQN);
const INVQ = new Int32Array(RQN);
const BOXQ = new Int32Array(RQN);
const INVA = new Int32Array(RQN);
const AMPT = new Int32Array(RQN);
const SHT = [new Uint8Array(4096), new Uint8Array(4096)];
const HB = new Int32Array(256); // how many cells of the big table lie at each distance
const SHR = new Uint8Array(4096); // the same grid as the small table, as a circle
const RHO = [0, 0, 0, 0, 60, 140, 220, 256]; // how round each class's disc is, Q8
const HC = [HB, HB, HB, HB, new Int32Array(256), new Int32Array(256), new Int32Array(256), new Int32Array(256)];
const PR = new Uint16Array(8 * 256);
const TONE = new Uint8Array(4096);
let builtNb = 0;
let builtRim = 99999;
let apoth = 16384;

for (let rq = 1; rq < RQN; rq++) {
  const want = ((2867 / rq) | 0) + 13;
  let s = 0;
  while (s < 7 && SWN[s] * 6 < want * 5) s++;
  SC[rq] = s;
  const L8 = s >= 4 ? LSML : LBIG;
  let ext = (L8 * rq) >> 4;
  ext -= (ext >> 6) + 2;
  BOXQ[rq] = ext;
  INVQ[rq] = Math.floor(536870912 / (L8 * rq));
  INVA[rq] = Math.floor(268435456 / (rq * rq));
}
// linear to half, then a soft shoulder to white
for (let i = 0; i < 4096; i++) {
  if (i < 128) TONE[i] = (i * 255) >> 8;
  else {
    const z = 2 * i - 256;
    TONE[i] = 127 + Math.floor((128 * z) / (256 + z));
  }
}

// the polygon's distance field, one table over -1.45..1.45 of the radius and one over -3..3: how far
// each cell is from the middle in units of the way to the edge, 64 to the edge. A third table is the
// round disc of the same area on the wide grid, which the small discs lean towards.
function buildShape(nb) {
  const half = (1024 + (nb >> 1)) / nb;
  apoth = SIN[(Math.floor(half) + 512) & 2047];
  const cs = new Int32Array(nb);
  const sn = new Int32Array(nb);
  for (let k = 0; k < nb; k++) {
    const a = 512 + Math.floor((2048 * k + (nb >> 1)) / nb);
    cs[k] = SIN[(a + 512) & 2047];
    sn[k] = SIN[a & 2047];
  }
  for (let tb = 0; tb < 2; tb++) {
    const L8 = tb ? LSML : LBIG;
    const den = 256 * apoth;
    const tab = SHT[tb];
    if (tb === 0) HB.fill(0);
    for (let cj = 0; cj < 64; cj++) {
      const oy = 2 * cj - 63;
      for (let ci = 0; ci < 64; ci++) {
        const ox = 2 * ci - 63;
        let m = -1000000000;
        for (let k = 0; k < nb; k++) {
          const v = ox * cs[k] + oy * sn[k];
          if (v > m) m = v;
        }
        let t = Math.floor((L8 * m + (den >> 1)) / den);
        t = t < 0 ? 0 : t > 255 ? 255 : t;
        tab[(cj << 6) + ci] = t;
        if (tb === 0) HB[t]++;
      }
    }
  }
  // the round disc with the polygon's area: pi r^2 = N/2 sin(2 pi / N)
  const cN = (nb * SIN[Math.floor((2048 + (nb >> 1)) / nb)]) >> 1;
  const rho = isqrt(cN * 5215);
  for (let cj = 0; cj < 64; cj++) {
    const oy = 2 * cj - 63;
    for (let ci = 0; ci < 64; ci++) {
      const ox = 2 * ci - 63;
      const q = isqrt((ox * ox + oy * oy) << 10);
      const t = Math.floor((q * 1536 + (rho >> 1)) / rho);
      SHR[(cj << 6) + ci] = t > 255 ? 255 : t;
    }
  }
  // each rounded class's own histogram
  for (let s = 4; s < 8; s++) {
    const h = HC[s];
    h.fill(0);
    for (let i = 0; i < 4096; i++) {
      const tp = SHT[1][i];
      h[tp + (((SHR[i] - tp) * RHO[s]) >> 8)]++;
    }
  }
  builtNb = nb;
}

// the cross-section of a disc for each edge class: the profile Rim sets, times a soft edge; and the
// amplitude that spreads a light's energy over the disc it makes
function buildProfile(rimq) {
  for (let s = 0; s < 8; s++) {
    const swT = Math.floor((SWN[s] * 16384) / apoth);
    const lo = 256 - swT;
    const hi = 256 + swT;
    for (let t8 = 0; t8 < 256; t8++) {
      const tq = t8 * 4;
      let e;
      if (tq <= lo) e = 256;
      else if (tq >= hi) e = 0;
      else {
        const x = Math.floor(((tq - lo) * 256) / (2 * swT));
        e = 256 - ((x * x * (768 - 2 * x)) >> 16);
      }
      const tc = tq > 256 ? 256 : tq;
      let I;
      if (rimq >= 0) {
        let x = Math.floor(((tc - 77) * 256) / 179);
        x = x < 0 ? 0 : x > 256 ? 256 : x;
        const ring = 31 + (((x * x * (768 - 2 * x)) >> 16) * 225 >> 8);
        I = ((256 - rimq) * 256 + rimq * ring) >> 8;
      } else {
        const m = -rimq;
        const c = 256 - ((tc * tc) >> 8);
        const blob = (c * c) >> 8;
        I = ((256 - m) * 256 + m * blob) >> 8;
      }
      // a thin bright edge, as a real iris leaves, which a centre-bright profile loses
      let bump = s < 4 ? 256 - ((Math.abs(tq - (256 - swT)) * 256) / (2 * swT + (swT >> 1)) | 0) : 0;
      bump = bump < 0 ? 0 : bump;
      I = (I * (256 + ((bump * (rimq < 0 ? 90 * (256 + rimq) >> 8 : 90)) >> 8))) >> 8;
      let w = (I * e) >> 8;
      // the small ones glow: a faint halo past the edge, the glare of a light in focus
      if (HALO[s] > 0 && tq > lo) {
        const u = ((tq - lo) * 256) / 480 | 0;
        if (u < 256) w += (HALO[s] * (256 - u) * (256 - u)) >> 16;
      }
      PR[s * 256 + t8] = w;
    }
  }
  const aeq = new Array(8);
  for (let s = 0; s < 8; s++) {
    const L8 = s >= 4 ? LSML : LBIG;
    let sum = 0;
    for (let t8 = 0; t8 < 256; t8++) sum += HC[s][t8] * PR[s * 256 + t8];
    aeq[s] = Math.max(1, Math.floor((sum * ((L8 * L8) >> 6)) / 256));
  }
  for (let rq = 1; rq < RQN; rq++) {
    const s = SC[rq];
    let a = Math.floor((K0 * 67108864 * (rq * isqrt(rq << 12))) / (aeq[s] * rq * rq));
    // a light in focus is blown out: up to twice as bright inside 3 LED
    if (rq < 48) a += Math.floor((a * (48 - rq)) / 8);
    AMPT[rq] = a;
  }
  builtRim = rimq;
}

function newState() {
  return {
    ready: false,
    rng: 1,
    rr: 32,
    sp15: 21300,
    // the lights
    x0: new Int32Array(NS),
    y0: new Int32Array(NS),
    ax: new Int32Array(NS),
    ay: new Int32Array(NS),
    br: new Int32Array(NS),
    col: new Uint8Array(NS),
    bd: new Int32Array(NS),
    thr: new Int32Array(NS),
    pD: new Uint32Array(NS),
    pX: new Uint32Array(NS),
    pY: new Uint32Array(NS),
    pO: new Uint32Array(NS),
    wD: new Int32Array(NS),
    wX: new Int32Array(NS),
    wY: new Int32Array(NS),
    wO: new Int32Array(NS),
    u: new Int32Array(NS),
    lv: new Int32Array(NS),
    sx: new Int32Array(NS),
    sy: new Int32Array(NS),
    g1: 0, g2: 0, g3: 0, g4: 0, g5: 0, g6: 0,
    hp: new Uint32Array(9),
    ae: 256,
    aeMean: AET * 256,
    // the lens and its loop
    f0: 0, tgt: 0, tk: 0, tickLen: 300000, glide: 200000,
    mode: 0, dir: 1, step: 6000, co: 0, cref: 0, hold: 0, age: 0,
  };
}

function rnd(st) {
  let x = st.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  st.rng = x >>> 0;
  return st.rng;
}

// where each light stands in depth and how bright it is now, from its clocks
function depths(st) {
  const uC = 32768 + ((SIN[st.g1 >>> 21] * 11000) >> 14) + ((SIN[st.g2 >>> 21] * 6500) >> 14);
  for (let i = 0; i < NS; i++) {
    const off = st.bd[i] + ((SIN[st.pD[i] >>> 21] * 7800) >> 14);
    let u = uC + ((off * st.sp15) >> 15);
    u = u < 0 ? 0 : u > 65535 ? 65535 : u;
    st.u[i] = u;
    const a = SIN[st.pO[i] >>> 21];
    if (st.thr[i] === -32768) st.lv[i] = 192 + ((a * 64) >> 14);
    else {
      const l = ((a - st.thr[i]) * 3) >> 6;
      st.lv[i] = l < 0 ? 0 : l > 256 ? 256 : l;
    }
  }
}

function places(st) {
  const gx = ((SIN[st.g3 >>> 21] * 500) >> 14) + ((SIN[st.g4 >>> 21] * 300) >> 14);
  const gy = ((SIN[st.g5 >>> 21] * 700) >> 14) + ((SIN[st.g6 >>> 21] * 400) >> 14);
  for (let i = 0; i < NS; i++) {
    st.sx[i] = st.x0[i] + ((SIN[st.pX[i] >>> 21] * st.ax[i]) >> 14) + gx;
    st.sy[i] = st.y0[i] + ((SIN[st.pY[i] >>> 21] * st.ay[i]) >> 14) + gy;
  }
}

// the sharpness the loop reads: each lit light's brightness squared over its disc's area, summed
function contrast(st, f) {
  depths(st);
  let c = 0;
  for (let i = 0; i < NS; i++) {
    const l = st.lv[i];
    if (l < 16) continue;
    const b = (st.br[i] * l) >> 8;
    let d = st.u[i] - f;
    if (d < 0) d = -d;
    let r = R0 + ((d * GB) >> 16);
    if (r > RMAX) r = RMAX;
    c += b * b * INVA[r >> 4];
  }
  return c;
}

function startSearch(st, cn) {
  st.mode = 0;
  st.dir = rnd(st) & 1 ? 1 : -1;
  st.step = (lerp5(A_COARSE, st.rr) * (192 + (rnd(st) & 127))) >> 8;
  st.co = cn;
}

function afTick(st) {
  const rr = st.rr;
  st.f0 = st.tgt;
  const cn = contrast(st, st.f0);
  const eps = lerp5(A_EPS, rr);
  if (st.mode === 0) {
    if (cn * 256 > st.co * (256 + eps)) {
      // sharper: on in the same direction
    } else if (cn * 256 < st.co * (256 - eps)) {
      st.dir = -st.dir;
      st.step = Math.max(MINSTEP, (st.step * lerp5(A_SHRINK, rr)) >> 8);
    } else {
      st.step = Math.max(MINSTEP, (st.step * lerp5(A_SHRINK, rr)) >> 8);
    }
    st.co = cn;
    if (st.step <= LOCKSTEP) {
      st.mode = 1;
      st.cref = cn;
      st.age = 0;
      st.hold = (lerp5(A_HOLD, rr) * (192 + (rnd(st) & 127))) >> 8;
    }
  } else {
    st.age += st.tickLen;
    st.hold -= st.tickLen;
    if (cn > st.cref) st.cref = cn;
    else st.cref -= Math.floor(st.cref / 256);
    if ((st.hold <= 0 && cn * 256 < st.cref * (256 - lerp5(A_TRIG, rr))) || st.age > lerp5(A_HOLD, rr) * 4) startSearch(st, cn);
  }
  let t = st.f0;
  if (st.mode === 0) {
    t = st.f0 + st.dir * st.step;
    if (t < FLO || t > FHI) {
      t = t < FLO ? FLO : FHI;
      if (t === st.f0) {
        st.dir = -st.dir;
        t = st.f0 + st.dir * st.step;
      }
    }
  }
  st.tgt = t;
  st.tickLen = (lerp5(A_TICK, rr) * (218 + (rnd(st) & 79))) >> 8;
  st.glide = (st.tickLen * 166) >> 8;
}

function advance(st, us) {
  st.g1 = (st.g1 + Math.imul(us, 127)) >>> 0;
  st.g2 = (st.g2 + Math.imul(us, 71)) >>> 0;
  st.g3 = (st.g3 + Math.imul(us, 120)) >>> 0;
  st.g4 = (st.g4 + Math.imul(us, 186)) >>> 0;
  st.g5 = (st.g5 + Math.imul(us, 95)) >>> 0;
  st.g6 = (st.g6 + Math.imul(us, 155)) >>> 0;
  for (let k = 0; k < 9; k++) st.hp[k] = (st.hp[k] + Math.imul(us, HZW[k])) >>> 0;
  for (let i = 0; i < NS; i++) {
    st.pD[i] = (st.pD[i] + Math.imul(us, st.wD[i])) >>> 0;
    st.pX[i] = (st.pX[i] + Math.imul(us, st.wX[i])) >>> 0;
    st.pY[i] = (st.pY[i] + Math.imul(us, st.wY[i])) >>> 0;
    st.pO[i] = (st.pO[i] + Math.imul(us, st.wO[i])) >>> 0;
  }
  st.tk += us;
  while (st.tk >= st.tickLen) {
    st.tk -= st.tickLen;
    afTick(st);
  }
}

function lens(st) {
  let s = Math.floor((st.tk * 256) / st.glide);
  s = s > 256 ? 256 : s;
  const e = (s * s * (768 - 2 * s)) >> 16;
  return st.f0 + (((st.tgt - st.f0) * e) >> 8);
}

function prime(st) {
  st.rng = rnd32() | 1;
  for (let i = 0; i < NS; i++) {
    const gx = i % 5;
    const gy = (i / 5) | 0;
    st.x0[i] = (((gx * 2 + 1) * 64 * 256) / 10) | 0;
    st.x0[i] += (rnd(st) & 1791) - 896;
    st.y0[i] = (((gy * 2 + 1) * 128 * 256) / 12) | 0;
    st.y0[i] += (rnd(st) & 3071) - 1536;
    st.ax[i] = 1500 + (rnd(st) & 2047);
    st.ay[i] = 1800 + (rnd(st) & 2303);
    st.br[i] = 140 + (rnd(st) % 245);
    st.col[i] = PICK[i];
    st.bd[i] = LAYER[rnd(st) % 5] + (rnd(st) % 5001) - 2500;
    // three lights in five put themselves out for part of a slow cycle
    st.thr[i] = rnd(st) % 5 < 3 ? (rnd(st) % 11468) - 4096 : -32768;
    st.pD[i] = rnd(st);
    st.pX[i] = rnd(st);
    st.pY[i] = rnd(st);
    st.pO[i] = rnd(st);
    st.wD[i] = 40 + (rnd(st) % 101);
    st.wX[i] = 50 + (rnd(st) % 121);
    st.wY[i] = 55 + (rnd(st) % 126);
    st.wO[i] = 60 + (rnd(st) % 181);
  }
  // deal the colours out at random, the same thirty each time
  for (let i = NS - 1; i > 0; i--) {
    const j = rnd(st) % (i + 1);
    const c = st.col[i];
    st.col[i] = st.col[j];
    st.col[j] = c;
  }
  st.g1 = rnd(st);
  st.g2 = rnd(st);
  st.g3 = rnd(st);
  st.g4 = rnd(st);
  st.g5 = rnd(st);
  st.g6 = rnd(st);
  for (let k = 0; k < 9; k++) st.hp[k] = rnd(st);
  st.f0 = 14000;
  st.tgt = 14000;
  st.tk = 0;
  st.co = contrast(st, st.f0);
  startSearch(st, st.co);
  st.dir = 1;
  st.tickLen = lerp5(A_TICK, st.rr);
  st.glide = (st.tickLen * 166) >> 8;
  st.tgt = st.f0 + st.step;
  st.ready = true;
  // thirty seconds of the loop, so the picture opens mid-hunt
  for (let i = 0; i < 900; i++) advance(st, 33333);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [5, 2, 0, 0.06];
  let nb = Math.floor(kv[0] + 0.5);
  nb = nb < 3 ? 3 : nb > 16 ? 16 : nb;
  let rr = Math.floor(kv[1] * 16 + 0.5);
  rr = rr < 0 ? 0 : rr > 64 ? 64 : rr;
  let si = Math.floor(kv[2] * 32 + 0.5) + 32;
  si = si < 0 ? 0 : si > 64 ? 64 : si;
  let rimq = Math.floor(kv[3] * 256 + 0.5);
  rimq = rimq < -256 ? -256 : rimq > 256 ? 256 : rimq;
  st.rr = rr;
  st.sp15 = SPT[si];
  if (nb !== builtNb) {
    buildShape(nb);
    buildProfile(rimq);
  } else if (rimq !== builtRim) buildProfile(rimq);
  if (!st.ready) prime(st);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  advance(st, us);
  let err = AET * 256 - st.aeMean;
  err = err < -16000 ? -16000 : err > 16000 ? 16000 : err;
  const g = st.ae + ((err * us) >> 26);
  st.ae = g < AEL ? AEL : g > AEH ? AEH : g;
}

const GW = 16;
const GH = 32;
const hCX = new Int32Array(3);
const hCY = new Int32Array(3);
const hR = new Int32Array(3);
const hG = new Int32Array(3);
const hB = new Int32Array(3);
const hX = new Int32Array(3 * GW);
// halation: each light leaks a veil of its own colour that no focusing takes away, on a grid of 4 LED cells
const GLG = 260;
const gA = [new Int32Array(GW * GH), new Int32Array(GW * GH), new Int32Array(GW * GH)];
const gT = new Int32Array(GW * GH);
const gU = [new Int32Array(2 * W), new Int32Array(2 * W), new Int32Array(2 * W)];
const gC0 = new Int32Array(W);
const gC1 = new Int32Array(W);
const gFX = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const u = x * 64 - 96;
  const i0 = u >> 8;
  gC0[x] = i0 < 0 ? 0 : i0;
  gC1[x] = i0 + 1 > GW - 1 ? GW - 1 : i0 + 1;
  gFX[x] = u & 255;
}
function blurGrid(a) {
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < GH; j++)
      for (let i = 0; i < GW; i++) {
        const k = j * GW + i;
        gT[k] = ((i > 0 ? a[k - 1] : 0) + 2 * a[k] + (i < GW - 1 ? a[k + 1] : 0)) >> 2;
      }
    for (let j = 0; j < GH; j++)
      for (let i = 0; i < GW; i++) {
        const k = j * GW + i;
        a[k] = ((j > 0 ? gT[k - GW] : 0) + 2 * gT[k] + (j < GH - 1 ? gT[k + GW] : 0)) >> 2;
      }
  }
}
function upRow(a, j, out, off) {
  const b = j * GW;
  for (let x = 0; x < W; x++) {
    const c0 = a[b + gC0[x]];
    out[off + x] = c0 + (((a[b + gC1[x]] - c0) * gFX[x]) >> 8);
  }
}
const rowR = new Int32Array(W);
const rowG = new Int32Array(W);
const rowB = new Int32Array(W);
const aYA = new Int32Array(NS);
const aYB = new Int32Array(NS);
const aXA = new Int32Array(NS);
const aXB = new Int32Array(NS);
const aCX = new Int32Array(NS);
const aCY = new Int32Array(NS);
const aIV = new Int32Array(NS);
const aSC = new Int32Array(NS);
const aKR = new Int32Array(NS);
const aKG = new Int32Array(NS);
const aKB = new Int32Array(NS);

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  depths(st);
  places(st);
  const f = lens(st);
  const sc = 4096 + (((f - 32768) * 286) >> 16);
  let n = 0;
  gA[0].fill(0);
  gA[1].fill(0);
  gA[2].fill(0);
  for (let i = 0; i < NS; i++) {
    const l = st.lv[i];
    if (l < 6) continue;
    let d = st.u[i] - f;
    if (d < 0) d = -d;
    let r = R0 + ((d * GB) >> 16);
    if (r > RMAX) r = RMAX;
    r = (r * sc) >> 12;
    let rq = r >> 4;
    rq = rq >= RQN ? RQN - 1 : rq;
    const amp = (((st.br[i] * l) >> 8) * AMPT[rq]) >> 10;
    const cx = CXQ + (((st.sx[i] - CXQ) * sc) >> 12);
    const cy = CYQ + (((st.sy[i] - CYQ) * sc) >> 12);
    const ext = BOXQ[rq];
    const xa = Math.max(0, (cx - ext + 255) >> 8);
    const xb = Math.min(W - 1, (cx + ext - 1) >> 8);
    const ya = Math.max(0, (cy - ext + 255) >> 8);
    const yb = Math.min(H - 1, (cy + ext - 1) >> 8);
    if (xb < xa || yb < ya) continue;
    const p = PAL[st.col[i]];
    const gv = (st.br[i] * l) >> 8;
    const gu = (cx >> 2) - 128;
    const gw = (cy >> 2) - 128;
    const gi0 = gu >> 8;
    const gfx = gu & 255;
    const gj0 = gw >> 8;
    const gfy = gw & 255;
    for (let dj = 0; dj < 2; dj++)
      for (let di = 0; di < 2; di++) {
        const gi = gi0 + di;
        const gj = gj0 + dj;
        if (gi < 0 || gi >= GW || gj < 0 || gj >= GH) continue;
        const wq = ((di ? gfx : 256 - gfx) * (dj ? gfy : 256 - gfy)) >> 8;
        const k = gj * GW + gi;
        gA[0][k] += (((p[0] * gv) >> 4) * wq) >> 8;
        gA[1][k] += (((p[1] * gv) >> 4) * wq) >> 8;
        gA[2][k] += (((p[2] * gv) >> 4) * wq) >> 8;
      }
    aYA[n] = ya;
    aYB[n] = yb;
    aXA[n] = xa;
    aXB[n] = xb;
    aCX[n] = cx;
    aCY[n] = cy;
    aIV[n] = INVQ[rq];
    aSC[n] = SC[rq];
    // a wide disc leans towards white, so a dim warm one is peach and not brown
    const tint = rq >> 2 > 90 ? 90 : rq >> 2;
    aKR[n] = ((p[0] + (((255 - p[0]) * tint) >> 8)) * amp * 257) >> 16;
    aKG[n] = ((p[1] + (((255 - p[1]) * tint) >> 8)) * amp * 257) >> 16;
    aKB[n] = ((p[2] + (((255 - p[2]) * tint) >> 8)) * amp * 257) >> 16;
    n++;
  }
  // the haze: where each patch stands, how strong, and its profile across the grid's columns for this frame
  for (let k = 0; k < 3; k++) {
    hCX[k] = 8192 + ((SIN[st.hp[3 * k] >>> 21] * 6000) >> 14);
    hCY[k] = 16384 + ((SIN[st.hp[3 * k + 1] >>> 21] * 12000) >> 14);
    const a = 136 + ((SIN[st.hp[3 * k + 2] >>> 21] * 120) >> 14);
    hR[k] = (HZC[k][0] * a) >> 8;
    hG[k] = (HZC[k][1] * a) >> 8;
    hB[k] = (HZC[k][2] * a) >> 8;
    for (let i = 0; i < GW; i++) {
      let d = i * 1024 + 512 - hCX[k];
      d = d < 0 ? -d : d;
      const q = (d * 481) >> 16;
      hX[k * GW + i] = q > 63 ? 4096 : q * q;
    }
  }
  // the glow gets its blur and its gain, the haze is laid in on the same grid, and the lens never sees either
  for (let c = 0; c < 3; c++) {
    blurGrid(gA[c]);
    const a = gA[c];
    for (let k = 0; k < GW * GH; k++) a[k] = (a[k] * GLG) >> 8;
  }
  for (let k = 0; k < 3; k++)
    for (let j = 0; j < GH; j++) {
      let d = j * 1024 + 512 - hCY[k];
      d = d < 0 ? -d : d;
      const q = (d * 315) >> 16;
      if (q > 63) continue;
      const v2 = q * q;
      for (let i = 0; i < GW; i++) {
        const t = hX[k * GW + i] + v2;
        if (t >= 4096) continue;
        const w = BUMP[t >> 6];
        const m = j * GW + i;
        gA[0][m] += (w * hR[k]) >> 4;
        gA[1][m] += (w * hG[k]) >> 4;
        gA[2][m] += (w * hB[k]) >> 4;
      }
    }
  let gKey = -99;
  const ae = st.ae;
  let msum = 0;
  for (let y = 0; y < H; y++) {
    const gv0 = y * 64 - 96;
    const gj = gv0 >> 8;
    const gfy = gv0 & 255;
    if (gj !== gKey) {
      gKey = gj;
      const ra = gj < 0 ? 0 : gj;
      const rb = gj + 1 > GH - 1 ? GH - 1 : gj + 1;
      for (let c = 0; c < 3; c++) {
        upRow(gA[c], ra, gU[c], 0);
        upRow(gA[c], rb, gU[c], W);
      }
    }
    for (let x = 0; x < W; x++) {
      const v0 = gU[0][x], v1 = gU[1][x], v2 = gU[2][x];
      rowR[x] = 6 + ((v0 + (((gU[0][W + x] - v0) * gfy) >> 8)) >> 4);
      rowG[x] = 6 + ((v1 + (((gU[1][W + x] - v1) * gfy) >> 8)) >> 4);
      rowB[x] = 10 + ((v2 + (((gU[2][W + x] - v2) * gfy) >> 8)) >> 4);
    }
    for (let j = 0; j < n; j++) {
      if (y < aYA[j] || y > aYB[j]) continue;
      const iv = aIV[j];
      const s = aSC[j];
      const sh = SHT[s >= 4 ? 1 : 0];
      const row = ((((((y << 8) - aCY[j]) * iv) >> 8) >> 12) + 32) << 6;
      let tx = (((aXA[j] << 8) - aCX[j]) * iv) >> 8;
      const pr = s << 8;
      const kr = aKR[j], kg = aKG[j], kb = aKB[j];
      const rho = RHO[s];
      if (rho === 0) {
        for (let x = aXA[j]; x <= aXB[j]; x++) {
          const w = PR[pr + sh[row + (tx >> 12) + 32]];
          tx += iv;
          if (w === 0) continue;
          rowR[x] += (w * kr) >> 8;
          rowG[x] += (w * kg) >> 8;
          rowB[x] += (w * kb) >> 8;
        }
      } else {
        for (let x = aXA[j]; x <= aXB[j]; x++) {
          const k = row + (tx >> 12) + 32;
          tx += iv;
          const tp = sh[k];
          const w = PR[pr + tp + (((SHR[k] - tp) * rho) >> 8)];
          if (w === 0) continue;
          rowR[x] += (w * kr) >> 8;
          rowG[x] += (w * kg) >> 8;
          rowB[x] += (w * kb) >> 8;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const r0 = (rowR[x] * ae) >> 8;
      const g0 = (rowG[x] * ae) >> 8;
      const b0 = (rowB[x] * ae) >> 8;
      const tr = TONE[r0 > 4095 ? 4095 : r0];
      const tg = TONE[g0 > 4095 ? 4095 : g0];
      const tb = TONE[b0 > 4095 ? 4095 : b0];
      display.setPixel(x, y, tr, tg, tb);
      msum += tr > tg ? (tr > tb ? tr : tb) : tg > tb ? tg : tb;
    }
  }
  st.aeMean = msum >> 5;
}
