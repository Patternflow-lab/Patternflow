// ===== Patternflow pattern =====
// Title:   Burst Mode
// Family:  teslacoil
// Idea:    A Tesla coil fires in bursts of pulses, and every pulse lengthens the hot channel the pulse before it left in the air, so a spark reaches out a step at a time for as long as the burst lasts, and the next burst, coming before that channel has cooled, starts out along it again and reaches farther, until the sparks hang on in branching paths that drift for seconds, bend on the draughts of the room, now and then strike the grounded ball over the coil in a white arc that every burst after finds again, and now and then let go of the old channel and break out afresh somewhere else on the rim.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Nikola Tesla's resonant transformer (1891); the streamer-to-leader transition of long sparks, where a channel heated by one discharge carries the next one farther; the burst-mode interrupter of solid-state coils; original, pattern round 561
// Round:   561
// ===============================
// @matrix 64x128
// @knobs Breakout=-1..1, Pulses=0..4, Rod=-1..1, Pitch=-1..1
//
// Knob 1: Breakout. Where the sparks leave the toroid. At -1 a single bolt on top throws one thick spark that reaches the farthest and forks the most; at the opening three points share the coil's power among three sparks; toward 1 the toroid is smooth and breaks out all round its rim as a crown of a dozen short, fine streamers.
// Knob 2: Pulses. How many pulses a burst fires, four to eighteen before the player's swell, which makes it 0.9 to 1.6 times that. A short burst throws a stubby brush that barely leaves the rim; a long one walks each spark out across the panel, and its channel stays hot enough for the next burst to carry on from it.
// Knob 3: Rod. How low the grounded ball hangs over the coil on its rod. At -1 it is out of sight above the panel and only the longest sparks find it; at the opening it hangs a fifth of the way down and a spark strikes it every so often; at 1 it hangs halfway down, close over the sparks, and the bursts weld one white arc to it that wanders from burst to burst.
// Knob 4: Pitch. How fast the pulses come in a burst. At -1 ten a second, each a long jagged jump that crackles; at the opening twenty; at 1 thirty, each a short step, so the sparks grow smooth and fizz into many fine branches.
//
// The picture. A dark room. At the foot of the panel stands the secondary coil, a short drum of copper winding, with an aluminium toroid on top, seen a little from above. Over it, from the top of the panel, a thin grounded rod hangs down to a steel ball. The sparks are violet: a hot white core inside a violet halo, thickest on the trunk, thinner on each branch. The toroid, the coil, the rod and the ball show only by the light the sparks throw on them, and a strike flashes the whole room.
//
// The memory. A spark is a tree of short steps grown from its breakout point. Each pulse moves every tip a few steps in a random walk pulled outward and up by the hot air and toward the ball when the ball is near, forks a tip now and then, and flashes the whole tree. Every pulse also heats the spark's channel, and the heat leaks away over about a second. When the next burst comes, a spark that is still hot keeps the inner part of its old tree, as much of it as the heat and a share of a half to the whole allow, bent by the air a little more at each step out from the root, and grows on from there; a cold one starts again from the rim, and about one burst in sixteen a spark lets its channel go and breaks out at another point. So the sparks of a steady run lengthen over several bursts until they reach as far as the heat can carry them, and their shape holds and drifts instead of being drawn anew each time.
//
// Time. The coil runs 60 ticks a second. A burst lasts its pulses times the pitch's interval, then the coil rests an eighth to a third of a second. Whoever plays it leans in and eases off, aiming at a new strength about one burst in twenty, and a draught crosses the room one way and the other and leans the sparks with it. Every two to five minutes the coil throws a racing arc, a white spark that crawls down the outside of the winding to the base, and rests a moment after. The first update runs five seconds, so the panel opens on sparks that have already found their reach.
//
// The device twin, burst-mode.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // 60 ticks a second
const WARM = 300; // ticks run before the first frame
const NSPK = 12; // sparks at most
const NNODE = 768; // the steps all sparks share
const NTIP = 8; // growing tips a spark keeps
const TXQ = 32 << 8, TYQ = 102 << 8; // the toroid's middle, Q8 LEDs
const TRX = 20, TRY = 5; // its half width and half height, LEDs
const SUB = 2; // steps a tip takes each pulse
const HWAN = 24; // how far a heading wanders a step, 1024 a turn
const PUL = [4, 6, 8, 12, 18]; // pulses a burst, by Pulses
const FN = [0, 400, 360, 330, 304, 286, 272, 260, 250, 242, 236, 230, 226]; // step length by sparks, Q8
const FA = [0, 256, 236, 218, 204, 194, 186, 178, 172, 166, 160, 156, 152]; // brightness by sparks, Q8
const AP = [0, 90, 160, 256, 300, 330, 350]; // brightness by ticks between pulses, Q8
const AW = [70, 120, 180, 255]; // brightness by width

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const idiv = (a, b) => (a / b) | 0;
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1025);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
SIN[1024] = SIN[0];
const sinT = (a) => SIN[a & 1023];
const cosT = (a) => SIN[(a + 256) & 1023];

// exp(-k/20) in Q16 for k = 0..255, a falloff in sixteenths of an LED squared
const EXQ = new Int32Array(256);
EXQ[0] = 65536;
for (let k = 1; k < 256; k++) EXQ[k] = (EXQ[k - 1] * 60970) >>> 16;
// the halo a point leaves, 5 x 5 LEDs for each quarter-LED offset, Q8
const KH = new Int32Array(16 * 25);
for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const ex = dx * 4 - fx, ey = dy * 4 - fy;
    const d2 = ex * ex + ey * ey; // sixteenths of an LED squared
    KH[(fy * 4 + fx) * 25 + (dy + 2) * 5 + dx + 2] = d2 < 256 ? EXQ[d2] >> 8 : 0;
  }
}
// 1 - exp(-i/160), the light an amount of glow makes, 0..255 for i = 0..1023
const TONE = new Int32Array(1024);
{
  let p = 65536;
  for (let i = 0; i < 1024; i++) {
    TONE[i] = (255 * (65536 - p)) >>> 16;
    p = (p * 65128) >>> 16;
  }
}

// what stands in the room, and its colour when fully lit
const OBJ = new Uint8Array(NPX * 4); // r, g, b, kind (0 air, 1 toroid, 2 coil, 3 base)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const o = (y * W + x) * 4;
  const ex = x - 32, ey = y - 102;
  // toroid: an ellipse, a dark hole on top, brighter toward its top edge
  const e = ex * ex * TRY * TRY + ey * ey * TRX * TRX; // inside when < (TRX*TRY)^2
  const E = TRX * TRX * TRY * TRY;
  if (e < E) {
    const hole = ex * ex * 4 + (y - 101) * (y - 101) * 81 < 324;
    const lv = hole ? 22 : 150 - (ey + 5) * 11;
    OBJ[o] = (lv * 88) >> 7; OBJ[o + 1] = (lv * 92) >> 7; OBJ[o + 2] = (lv * 104) >> 7; OBJ[o + 3] = 1;
  } else if (y >= 107 && y <= 124 && x >= 26 && x <= 38) {
    const sh = 256 - ex * ex * 6;
    const wd = (y & 1) ? 256 : 140;
    const lv = (sh * wd) >> 8;
    OBJ[o] = (176 * lv) >> 8; OBJ[o + 1] = (96 * lv) >> 8; OBJ[o + 2] = (44 * lv) >> 8; OBJ[o + 3] = 2;
  } else if (y >= 125 && x >= 18 && x <= 46) {
    OBJ[o] = 70; OBJ[o + 1] = 62; OBJ[o + 2] = 60; OBJ[o + 3] = 3;
  }
}

function newState() {
  return {
    HL: new Int32Array(NPX), // halo glow
    CR: new Int32Array(NPX), // white core
    NX: new Int32Array(NNODE), NY: new Int32Array(NNODE), // steps, Q8 LEDs
    NP: new Int32Array(NNODE), // the step before, -1 at the root
    NW: new Int32Array(NNODE), // width 0..3
    NA: new Int32Array(NNODE), // 1 on a struck arc
    MK: new Int32Array(NNODE), // a step something grew from
    DX: new Int32Array(NNODE), DY: new Int32Array(NNODE), // how far a kept step moves this burst
    NN: new Int32Array(NSPK), // steps a spark holds
    PH: new Int32Array(NSPK), // breakout point round the rim, 1024 a turn
    HT: new Int32Array(NSPK), // channel heat, 0..65535
    AR: new Int32Array(NSPK), // struck the ball this burst
    TN: new Int32Array(NSPK),
    TI: new Int32Array(NSPK * NTIP), TDX: new Int32Array(NSPK * NTIP), TDY: new Int32Array(NSPK * NTIP),
    TW: new Int32Array(NSPK * NTIP),
    n: 0, cap: 0, // sparks in use, steps each may hold
    k1: 0, k2: 512, k3: 0, k4: 15,
    pulses: 0, pi: 0, wait: 0, env: 256, tg: 256, wx: 0, fl: 0,
    rac: 0, ray: 0, rax: 0, rnext: 0, acc: 0, init: 0,
    RXA: new Int32Array(48), RYA: new Int32Array(48), rn: 0, // the racing arc's path
  };
}

// ticks between the pulses of a burst, by Pitch: six at -1, three at the opening, two at 1
function gapFor(k4) { return 2 + (((256 - k4) * 4) >> 9); }

function sparksFor(k1) { return 1 + (((k1 + 256) * (k1 + 256) * 11) >> 18); }

function rimPoint(s, j) {
  const a = s.PH[j];
  return [TXQ + ((cosT(a) * TRX) >> 6), TYQ - ((sinT(a) * TRY) >> 6)];
}

function reset(s, n) {
  s.n = n;
  s.cap = idiv(NNODE, n);
  for (let j = 0; j < NSPK; j++) {
    s.NN[j] = 0; s.HT[j] = 0; s.AR[j] = 0; s.TN[j] = 0;
    s.PH[j] = n === 1 ? 256 : n < 6 ? 90 + idiv((2 * j + 1) * 332, 2 * n) : 40 + idiv((2 * j + 1) * 432, 2 * n);
  }
}

function addTip(s, j, i, dx, dy, w) {
  if (s.TN[j] >= NTIP) return;
  const t = j * NTIP + s.TN[j]++;
  s.TI[t] = i; s.TDX[t] = dx; s.TDY[t] = dy; s.TW[t] = w;
}

// a new burst: each spark keeps what its heat allows of its old tree
function burst(s) {
  const n = sparksFor(s.k1);
  if (n !== s.n) reset(s, n);
  // the player leans into the coil and eases off, a new aim every dozen seconds or so
  if (rndi(20) === 0) s.tg = 224 + rndi(177);
  s.env += ((s.tg - s.env) >> 3) + rndi(33) - 16;
  s.env = s.env < 224 ? 224 : s.env > 400 ? 400 : s.env;
  // a draught crosses the room one way and the other, and the hot channels lean with it
  s.wx += rndi(23) - 11 - (s.wx >> 5);
  s.wx = s.wx < -48 ? -48 : s.wx > 48 ? 48 : s.wx;
  const np = (PUL[(s.k2 + 128) >> 8] * s.env) >> 8;
  s.pulses = np < 2 ? 2 : np;
  s.pi = 0;
  const w0 = n === 1 ? 3 : n <= 4 ? 2 : 1;
  const lo = n === 1 ? 236 : n < 6 ? 90 : 40, hi = n === 1 ? 276 : n < 6 ? 422 : 472;
  for (let j = 0; j < n; j++) {
    if (n > 1 && rndi(16) === 0) {
      // now and then a spark lets go of its channel and breaks out somewhere else on the rim
      s.NN[j] = 0;
      s.PH[j] = lo + rndi(hi - lo + 1);
    } else {
      const ph = s.PH[j] + rndi(21) - 10;
      s.PH[j] = ph < lo ? lo : ph > hi ? hi : ph;
    }
    const b = j * s.cap;
    const [rx, ry] = rimPoint(s, j);
    s.AR[j] = 0;
    s.TN[j] = 0;
    // how far along its old channel this burst runs before it strikes out fresh
    const hh = (s.HT[j] >> 8) > 236 ? 236 : s.HT[j] >> 8;
    const keep = s.NN[j] ? (s.NN[j] * hh * (128 + rndi(129))) >> 16 : 0;
    if (keep >= 2) {
      s.NX[b] = rx; s.NY[b] = ry;
      s.DX[b] = 0; s.DY[b] = 0;
      for (let i = 1; i < keep; i++) {
        // the air bends the old channel, a little more at each step out from the root, and
        // lifts it, inside the panel's margin
        const p = s.NP[b + i];
        s.DX[b + i] = s.DX[p] + rndi(33) - 16;
        s.DY[b + i] = s.DY[p] + rndi(33) - 16;
        const x = s.NX[b + i] + s.DX[b + i] + (s.wx >> 1);
        const y = s.NY[b + i] + s.DY[b + i] - 4;
        s.NX[b + i] = x < -2048 ? -2048 : x > 18431 ? 18431 : x;
        s.NY[b + i] = y < -2048 ? -2048 : y > 32255 ? 32255 : y;
        s.NA[b + i] = 0;
      }
      s.NA[b] = 0;
      s.NN[j] = keep;
      // the kept steps nothing grew from are the new tips, latest first
      for (let i = 0; i < keep; i++) s.MK[b + i] = 0;
      for (let i = 1; i < keep; i++) s.MK[s.NP[b + i]] = 1;
      for (let i = keep - 1; i >= 1 && s.TN[j] < NTIP; i--) {
        if (s.MK[b + i]) continue;
        const p = s.NP[b + i];
        let dx = s.NX[b + i] - s.NX[p], dy = s.NY[b + i] - s.NY[p];
        const len = isqrt(dx * dx + dy * dy);
        if (len < 16) continue;
        dx = idiv(dx * 16384, len); dy = idiv(dy * 16384, len);
        addTip(s, j, b + i, dx, dy, s.NW[b + i]);
      }
    } else {
      s.NX[b] = rx; s.NY[b] = ry; s.NP[b] = -1; s.NW[b] = w0; s.NA[b] = 0;
      s.NN[j] = 1;
      addTip(s, j, b, cosT(s.PH[j]), -sinT(s.PH[j]), w0);
    }
  }
}

// the stamp of one point into the glow, a Q8 LEDs
function stamp(s, px, py, a, core) {
  const ix = px >> 8, iy = py >> 8;
  const k = (((py >> 6) & 3) * 4 + ((px >> 6) & 3)) * 25;
  const HL = s.HL;
  for (let dy = -2; dy <= 2; dy++) {
    const y = iy + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = -2; dx <= 2; dx++) {
      const x = ix + dx;
      if (x < 0 || x >= W) continue;
      const i = y * W + x;
      const v = HL[i] + ((a * KH[k + (dy + 2) * 5 + dx + 2]) >> 4);
      HL[i] = v > 65535 ? 65535 : v;
    }
  }
  if (core && ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
    const fx = (px >> 6) & 3, fy = (py >> 6) & 3;
    const CR = s.CR, i = iy * W + ix;
    const c = core * 80;
    let v;
    v = CR[i] + ((c * (4 - fx) * (4 - fy)) >> 4); CR[i] = v > 65535 ? 65535 : v;
    v = CR[i + 1] + ((c * fx * (4 - fy)) >> 4); CR[i + 1] = v > 65535 ? 65535 : v;
    v = CR[i + W] + ((c * (4 - fx) * fy) >> 4); CR[i + W] = v > 65535 ? 65535 : v;
    v = CR[i + W + 1] + ((c * fx * fy) >> 4); CR[i + W + 1] = v > 65535 ? 65535 : v;
  }
}

function segment(s, x0, y0, x1, y1, a, core) {
  const dx = x1 - x0, dy = y1 - y0;
  const m = (dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : dy < 0 ? -dy : dy;
  const steps = (m >> 8) + 1;
  for (let t = 0; t < steps; t++) stamp(s, x0 + idiv(dx * t, steps), y0 + idiv(dy * t, steps), a, core);
}

// one pulse: every tip steps on, then the whole tree flashes
function pulse(s) {
  const n = s.n, k4 = s.k4;
  const l = (FN[n] * (256 - ((k4 * 112) >> 8))) >> 8; // step length, Q8 LEDs
  const jag = 70 + (((256 - k4) * 60) >> 9);
  const ap = AP[gapFor(k4)];
  const pb = 3000 + (((k4 + 256) * 7000) >> 9);
  const bx = 32 << 8, by = (-12 + (((s.k3 + 256) * 74) >> 9)) << 8;
  for (let j = 0; j < n; j++) {
    const b = j * s.cap;
    s.HT[j] = s.HT[j] + 3600 > 65535 ? 65535 : s.HT[j] + 3600;
    if (!s.AR[j]) {
      const tn = s.TN[j];
      for (let k = 0; k < tn && !s.AR[j]; k++) {
        const t = j * NTIP + k;
        let p = s.TI[t], dx = s.TDX[t], dy = s.TDY[t];
        const w = s.TW[t];
        if (p < 0) continue;
        for (let st = 0; st < SUB; st++) {
          if (s.NN[j] >= s.cap) { p = -1; break; }
          // the heading wanders a little; each step jags off it and does not remember the jag
          const a = rndi(2 * HWAN + 1) - HWAN;
          const c = cosT(a), sn = sinT(a);
          let ndx = (dx * c - dy * sn) >> 14;
          let ndy = (dx * sn + dy * c) >> 14;
          const x = s.NX[p], y = s.NY[p];
          // the hot air lifts and drifts, the field pushes out from the toroid
          ndy -= 900;
          ndx += s.wx * 10;
          const ox = (x - TXQ) >> 5, oy = ((y - TYQ) * 4) >> 4;
          const ol = isqrt(ox * ox + oy * oy) + 1;
          const fo = idiv(2000 * 384, 384 + ol); // weaker away from the toroid
          ndx += idiv(ox * fo, ol); ndy += idiv(oy * fo, ol);
          // the grounded ball draws a near tip
          const vx = bx - x, vy = by - y;
          const d = isqrt(vx * vx + vy * vy) + 1;
          if (d < 24 << 8) {
            const pull = idiv(((24 << 8) - d) * 9000, 24 << 8);
            ndx += idiv(vx * pull, d); ndy += idiv(vy * pull, d);
          }
          const len = isqrt(ndx * ndx + ndy * ndy) + 1;
          dx = idiv(ndx * 16384, len); dy = idiv(ndy * 16384, len);
          const ja = rndi(2 * jag + 1) - jag;
          const jc = cosT(ja), js = sinT(ja);
          const sx0 = (dx * jc - dy * js) >> 14, sy0 = (dx * js + dy * jc) >> 14;
          const nx = x + ((sx0 * l) >> 14), ny = y + ((sy0 * l) >> 14);
          const i = b + s.NN[j]++;
          s.NX[i] = nx; s.NY[i] = ny; s.NP[i] = p; s.NW[i] = w; s.NA[i] = 0;
          p = i;
          if (w > 0 && (rnd32() >>> 16) < pb) {
            const sg = rndi(2) ? 1 : -1;
            const turn = sg * (60 + rndi(100));
            const tc = cosT(turn), ts = sinT(turn);
            addTip(s, j, i, (dx * tc - dy * ts) >> 14, (dx * ts + dy * tc) >> 14, w - 1);
          }
          if (nx < -8 << 8 || nx >= 72 << 8 || ny < -8 << 8 || ny >= 126 << 8) { p = -1; break; }
          // close enough to the ball to strike it
          const sx = bx - nx, sy = by - ny;
          if (sx * sx + sy * sy < ((4 + w) << 8) * ((4 + w) << 8)) {
            let q = i;
            for (let h = 0; h < 3 && s.NN[j] < s.cap; h++) {
              const m = b + s.NN[j]++;
              s.NX[m] = s.NX[q] + ((bx - s.NX[q]) >> 1) + rndi(129) - 64;
              s.NY[m] = s.NY[q] + ((by - s.NY[q]) >> 1) + rndi(129) - 64;
              s.NP[m] = q; s.NW[m] = 3; s.NA[m] = 0;
              q = m;
            }
            for (let r = q; r >= 0; r = s.NP[r]) s.NA[r] = 1;
            s.AR[j] = 1;
            s.fl = 255;
            p = -1;
            break;
          }
        }
        s.TI[t] = p; s.TDX[t] = dx; s.TDY[t] = dy;
      }
      // drop the tips that stopped
      let m = 0;
      for (let k = 0; k < s.TN[j]; k++) {
        const t = j * NTIP + k;
        if (s.TI[t] < 0) continue;
        const u = j * NTIP + m++;
        s.TI[u] = s.TI[t]; s.TDX[u] = s.TDX[t]; s.TDY[u] = s.TDY[t]; s.TW[u] = s.TW[t];
      }
      s.TN[j] = m;
    }
    // the flash of the whole tree
    const fa = (FA[n] * ap) >> 8;
    for (let i = b + 1; i < b + s.NN[j]; i++) {
      const p = s.NP[i];
      if (s.NA[i]) segment(s, s.NX[p], s.NY[p], s.NX[i], s.NY[i], 255, 255);
      else {
        const a = (AW[s.NW[i]] * fa) >> 8;
        segment(s, s.NX[p], s.NY[p], s.NX[i], s.NY[i], s.AR[j] ? (a * 150) >> 8 : a, s.NW[i] >= 2 ? a : s.NW[i] === 1 ? a >> 1 : 0);
      }
    }
  }
  if (s.AR.some((v, j) => j < n && v)) s.fl = s.fl > 200 ? s.fl : 200;
}

function racing(s) {
  // a white spark races down the outside of the winding, and all of its path flashes each tick
  if (s.rn < 48) { s.RXA[s.rn] = (s.rax + 26) << 8; s.RYA[s.rn] = s.ray; s.rn++; }
  s.rax += rndi(5) - 2;
  s.rax = s.rax < 0 ? 0 : s.rax > 12 ? 12 : s.rax;
  s.ray += 70 + rndi(60);
  for (let k = 1; k < s.rn; k++) segment(s, s.RXA[k - 1], s.RYA[k - 1], s.RXA[k], s.RYA[k], 160, 160);
  segment(s, s.RXA[s.rn - 1], s.RYA[s.rn - 1], (s.rax + 26) << 8, s.ray, 255, 255);
  s.fl = s.fl > 230 ? s.fl : 230;
}

function tick(s) {
  const HL = s.HL, CR = s.CR;
  for (let i = 0; i < NPX; i++) {
    HL[i] = (HL[i] * 246) >> 8;
    CR[i] = (CR[i] * 214) >> 8;
  }
  s.fl = (s.fl * 225) >> 8;
  for (let j = 0; j < NSPK; j++) s.HT[j] -= s.HT[j] >> 6;
  s.rnext--;
  if (s.rac > 0) {
    racing(s);
    if (--s.rac === 0 || s.ray >= 124 << 8) { s.rac = 0; s.wait = 24; }
    return;
  }
  if (s.rnext <= 0 && s.pulses === 0) {
    s.rac = 40;
    s.ray = 107 << 8;
    s.rax = 6;
    s.rn = 0;
    s.rnext = 7200 + rndi(10800);
    return;
  }
  if (s.pulses > 0) {
    if (--s.pi <= 0) {
      pulse(s);
      s.pulses--;
      s.pi = gapFor(s.k4);
      if (s.pulses === 0) s.wait = 8 + rndi(10);
    }
  } else if (--s.wait <= 0) burst(s);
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
    reset(s, sparksFor(s.k1));
    s.rnext = 7200 + rndi(10800);
    s.wait = 1;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const HL = s.HL, CR = s.CR;
  const by = -12 + (((s.k3 + 256) * 74) >> 9); // the ball's middle, LEDs
  const fl = s.fl;
  const amb = 120 + ((fl * 150) >> 8);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const h = HL[i] >> 6, c = CR[i] >> 6;
      const th = TONE[h > 1023 ? 1023 : h], tc = TONE[c > 1023 ? 1023 : c];
      let r = (th * 150 + tc * 255) >> 8;
      let g = (th * 64 + tc * 228) >> 8;
      let b = (th * 255 + tc * 255) >> 8;
      // the room, lit by the sparks
      r += (fl * 14) >> 8; g += (fl * 6) >> 8; b += (fl * 26) >> 8;
      const o = i * 4;
      let kind = OBJ[o + 3], or = OBJ[o], og = OBJ[o + 1], ob = OBJ[o + 2];
      if (!kind) {
        // the rod and its ball
        const ex = x - 32, ey = y - by;
        if (ex * ex + ey * ey <= 10) {
          const lv = 200 - (ey * 22) + (ex * 10);
          or = (lv * 120) >> 8; og = (lv * 124) >> 8; ob = (lv * 138) >> 8; kind = 4;
        } else if (y < by - 2 && (x === 31 || x === 32)) {
          or = x === 31 ? 92 : 56; og = x === 31 ? 96 : 58; ob = x === 31 ? 108 : 66; kind = 4;
        }
      }
      if (kind === 1 && s.n === 1 && y >= 96 && y <= 97 && (x === 31 || x === 32)) { or = 170; og = 174; ob = 190; }
      if (kind) {
        let lit = amb + (h >> 1);
        lit = lit > 300 ? 300 : lit;
        r += (or * lit) >> 8; g += (og * lit) >> 8; b += (ob * lit) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
