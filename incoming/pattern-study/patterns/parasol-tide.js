// ===== Patternflow pattern =====
// Title:   Parasol Tide
// Family:  parasoltide
// Idea:    A crowded beach seen straight down, where every bather keeps their parasol a few steps above the line the last waves wetted, so the rising tide herds the parasols up the sand into a tight crust of colour, the falling tide leaves a wet flat they spread back down over as it dries, and now and then a bigger wave runs past the line and sends the front row packing up in a hurry.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 638
// Round:   638
// ===============================
// @matrix 64x128
// @knobs Nerve=-1..1, Crowd=0..4, Surf=-1..1, Sun=-1..1
//
// Knob 1: Nerve. How close the bathers dare to go. At -1 everyone keeps well back and nobody
// swims, so a wide band of empty sand lies between the crowd and the water; at 1 they sit right on
// the wet line, two in three take turns out in the sea in rubber rings, and the bigger waves keep
// sending whole rows scrambling up the beach.
// Knob 2: Crowd. How many parasols are out: eight at 0, 26 at 2, 52 at 4, when the beach
// at high tide is one crust of them. Each turn adds or folds away a few.
// Knob 3: Surf. How big the waves are. At -1 a flat sea laps a short way up the sand; at 1 long
// white breakers roll in and their swash runs far up the beach, so the crowd keeps further off.
// Knob 4: Sun. Where the sun stands. At -1 it is near noon and each parasol sits on its own small
// shadow; towards 1 the afternoon comes on, the light turns gold and the shadows stretch out.
//
// The tide rises and falls every few minutes, and the range itself grows and shrinks. Waves come
// in sets, break, run up the sand as a sheet with a lacy edge and drain back, and the sand they
// wet stays dark until it dries. Each bather judges the sea by that wet line: closer than they
// like and they fold the parasol and walk up to a free spot; far behind it and now and then they
// move down. A wave that reaches a parasol sends its owner running. The bold go down for a swim
// now and then, out to the depth they like; each breaker carries them a few rows in and they swim
// out again, and when the sea reaches an empty towel its owner hurries back. Now and then someone
// packs up and leaves, and someone new walks in from the back of the beach.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 420; // ticks of sea before the crowd sits down
const NP = 64; // parasol slots
const NW = 6; // wave slots
const BR = 200, UP = 80, DN = 220, LIFE = BR + UP + DN; // a wave's breaking, run-up and backwash, ticks
const YMAX = 121; // the furthest back a parasol stands
const COUNT = [8, 16, 26, 38, 52];
const MASK = 0x0fffffff; // phase accumulators, 4096 to the turn in Q16

// canopy colours, towel colours
const CAN = [
  [228, 38, 44], [32, 82, 214], [246, 202, 34], [28, 158, 84], [244, 124, 26],
  [234, 68, 140], [22, 168, 190], [242, 240, 232], [30, 44, 116], [150, 208, 44],
];
const TOW = [[244, 94, 150], [250, 214, 60], [54, 128, 230], [238, 238, 232], [236, 90, 60], [70, 190, 170]];
// rubber rings, and the bathers' skin
const RING = [[250, 214, 40], [246, 96, 160], [250, 130, 30], [236, 40, 40], [160, 220, 40]];
const SKIN = [214, 160, 120];
// spot offsets a bather tries in turn, in LEDs: across, then back up the beach
const TRY_X = [0, -6, 6, -12, 12, -18, 18];

const tdiv = (a, b) => Math.trunc(a / b);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const ihash = (v) => {
  let x = v | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};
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

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];

// the shoreline's cusps, Q8 rows
const CUSP = new Int32Array(W);
for (let x = 0; x < W; x++) CUSP[x] = (288 * sn(tdiv(x * 4096, 22)) + 224 * sn(tdiv(x * 4096, 53) + 700)) >> 14;
// how far up the swash has run, of 256, through run-up and backwash
const PR = new Int32Array(UP + DN);
for (let i = 0; i < UP; i++) PR[i] = (sn(tdiv(i * 1024, UP)) * 256) >> 14;
for (let j = 0; j < DN; j++) {
  const u = tdiv(j * 256, DN);
  PR[UP + j] = 256 - ((u * u * (768 - 2 * u)) >> 16);
}
// the sea by depth in rows, shallow to deep
const SEA = new Int32Array(48 * 3);
{
  const K = [[74, 196, 188], [26, 142, 176], [10, 72, 136]];
  for (let d = 0; d < 48; d++) {
    const a = d < 16 ? 0 : 1, f = d < 16 ? tdiv(d * 256, 16) : tdiv((d - 16) * 256, 32);
    for (let c = 0; c < 3; c++) SEA[d * 3 + c] = K[a][c] + (((K[a + 1][c] - K[a][c]) * f) >> 8);
  }
}
// grain of the sand and lace of the foam, a 64 by 64 tile
const NOISE = new Uint8Array(64 * 64);
for (let i = 0; i < 64 * 64; i++) NOISE[i] = ihash(i * 7919 + 13) >>> 24;
// swell lines across the sea wobble a little along the shore
const WOB = new Int32Array(W);
for (let x = 0; x < W; x++) WOB[x] = (sn(tdiv(x * 4096, 37)) * 90) >> 14;

function newState() {
  return {
    rs: 1,
    init: 0,
    acc: 0,
    tk: 0,
    tp: 0, sp: 0, e1: 0, e2: 0, // tide, spring and neap, wave-set phases
    yw: 44 << 8, // the still-water line, Q8 rows
    nextw: 60, rogue: 9000, big: 0, turn: 900,
    WT: new Int32Array(NW), WH: new Int32Array(NW), WO: new Int32Array(NW), WA: new Uint8Array(NW),
    S: new Int32Array(W), WET: new Int32Array(W), YS: new Int32Array(W),
    // parasols: Q8 position and target, state, open (of 256), radius, colours, pattern, spin of the
    // stripes, towel, how bold its owner is, whether they are running
    PX: new Int32Array(NP), PY: new Int32Array(NP), TX: new Int32Array(NP), TY: new Int32Array(NP),
    PS: new Uint8Array(NP), PO: new Int32Array(NP), PR: new Uint8Array(NP), PA: new Uint8Array(NP),
    PB: new Uint8Array(NP), PP: new Uint8Array(NP), PT: new Uint8Array(NP), PN: new Int32Array(NP),
    PF: new Uint8Array(NP),
    // the bather away from the towel: what they are doing, where, how long they stay in, how far
    // out they like to swim, their ring, and whether they were already in when the panel opened
    BW: new Uint8Array(NP), BX: new Int32Array(NP), BY: new Int32Array(NP), BT: new Int32Array(NP),
    BD: new Uint8Array(NP), BC: new Uint8Array(NP), BS: new Uint8Array(NP),
    F: new Uint8Array(N * 3),
    k1: 0, k2: 512, k3: 0, k4: 15,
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

// states of a parasol slot
const OFF = 0, SIT = 1, CLOSE = 2, WALK = 3, OPEN = 4, LEAVE = 5, FADEIN = 6, FADEOUT = 7;
// and of its owner: by the towel, going down to the sea, in it, coming back
const ASHORE = 0, GOING = 1, SWIM = 2, BACK = 3;

// a new bather: their parasol, towel and nerve
function dress(s, i) {
  s.PR[i] = rndi(s, 3) === 0 ? 4 : 3;
  s.PA[i] = rndi(s, 10);
  let b = rndi(s, 10);
  if (b === s.PA[i]) b = (b + 3) % 10;
  s.PB[i] = b;
  s.PP[i] = rndi(s, 5) | (rndi(s, 8) << 3);
  s.PT[i] = rndi(s, 6) | (rndi(s, 2) << 3);
  s.PN[i] = rndi(s, 256);
  s.PF[i] = 0;
  s.BW[i] = ASHORE;
  s.BD[i] = 2 + rndi(s, 12);
  s.BC[i] = rndi(s, 8);
  s.BS[i] = rndi(s, 4);
}

// how far above the wet line this bather wants to sit, Q8 rows
const margin = (s, i) => 2560 - s.k1 * 9 + ((s.PN[i] * 1536) >> 8);
// bathers bolder than this go in the sea: none at -1, two in three at 1
const bold = (s) => ((s.k1 + 256) * 168) >> 9;

// whether a spot is clear of every other parasol, counting where walkers are headed
function free(s, i, x, y, slack) {
  for (let j = 0; j < NP; j++) {
    if (j === i) continue;
    const st = s.PS[j];
    if (st === OFF || st === LEAVE || st === FADEOUT) continue;
    const jx = st === WALK || st === CLOSE ? s.TX[j] : s.PX[j];
    const jy = st === WALK || st === CLOSE ? s.TY[j] : s.PY[j];
    const d = (s.PR[i] + s.PR[j] + 2 - slack) << 8;
    const dx = jx - x, dy = jy - y;
    if (dx * dx + dy * dy < d * d) return false;
  }
  return true;
}

// pick the first free spot at or behind the wanted row, near this column
function choose(s, i, x0, want) {
  let w = want;
  if (w > YMAX << 8) w = YMAX << 8;
  for (let slack = 0; slack < 3; slack++)
    for (let k = 0; k < 10; k++) {
      let y = w + ((k * 4) << 8);
      if (y > YMAX << 8) {
        if (k > 0 && w + (((k - 1) * 4) << 8) >= YMAX << 8) break;
        y = YMAX << 8;
      }
      for (let m = 0; m < TRY_X.length; m++) {
        let x = x0 + (TRY_X[m] << 8);
        if (x < 5 << 8) x = 5 << 8;
        if (x > 58 << 8) x = 58 << 8;
        if (free(s, i, x, y, slack)) {
          s.TX[i] = x;
          s.TY[i] = y;
          return;
        }
      }
    }
  // the back of the beach is full: closer to the water than they like, but clear of the wet sand
  for (let k = 1; k < 13; k++) {
    const y = w - ((k * 4) << 8);
    for (let m = 0; m < TRY_X.length; m++) {
      let x = x0 + (TRY_X[m] << 8);
      if (x < 5 << 8) x = 5 << 8;
      if (x > 58 << 8) x = 58 << 8;
      const fx = x >> 8;
      const lim = (s.WET[fx] > s.S[fx] ? s.WET[fx] : s.S[fx]) + 512 + (s.PR[i] << 8);
      if (y < lim) continue;
      if (free(s, i, x, y, 2)) {
        s.TX[i] = x;
        s.TY[i] = y;
        return;
      }
    }
  }
  s.TX[i] = x0;
  s.TY[i] = YMAX << 8;
}

// where the swash has reached at a column now, and the wet line, Q8 rows
function sea(s) {
  const surf = s.k3 + 256;
  const rb = 1024 + ((surf * 4608) >> 9); // run-up of a wave of 256, Q8 rows
  for (let x = 0; x < W; x++) {
    const base = s.yw + CUSP[x];
    let up = 0;
    for (let w = 0; w < NW; w++) {
      if (!s.WA[w]) continue;
      const p = s.tk - s.WT[w] - ((s.WO[w] * (x - 32)) >> 5) - BR;
      if (p < 0 || p >= UP + DN) continue;
      // a big wave runs further, but less than its height says: the sand slows it
      let r = (s.WH[w] * rb) >> 8;
      if (r > 3072) r = 3072 + ((r - 3072) >> 1);
      r = (r * PR[p]) >> 8;
      if (r > up) up = r;
    }
    s.YS[x] = base;
    s.S[x] = base + up;
    const wt = s.WET[x] - 1 - ((s.WET[x] - s.S[x]) >> 11); // sand far above the water dries sooner
    s.WET[x] = wt > s.S[x] ? wt : s.S[x];
  }
}

function waves(s) {
  // the tide, with a range that grows and shrinks
  s.tp = (s.tp + 26318) & MASK;
  s.sp = (s.sp + 7298) & MASK;
  s.e1 = (s.e1 + 84405) & MASK;
  s.e2 = (s.e2 + 34143) & MASK;
  const amp = 4352 + ((1024 * sn(s.sp >> 16)) >> 14);
  s.yw = (44 << 8) + ((amp * sn(s.tp >> 16)) >> 14);
  // a wave every six to nine seconds, in sets, and now and then a big one
  if (s.rogue > 0) s.rogue--;
  if (--s.nextw <= 0) {
    let w = 0;
    while (w < NW && s.WA[w]) w++;
    if (w < NW) {
      const env = 256 + ((sn(s.e1 >> 16) * 80) >> 14) + ((sn(s.e2 >> 16) * 56) >> 14);
      let h = (env * (176 + rndi(s, 96))) >> 8;
      if (s.rogue === 0) {
        h = (h * 480) >> 8;
        s.rogue = 8400 + rndi(s, 7200);
      }
      s.WA[w] = 1;
      s.WT[w] = s.tk;
      s.WH[w] = h;
      s.WO[w] = rndi(s, 97) - 48;
    }
    s.nextw = 380 + rndi(s, 180);
  }
  for (let w = 0; w < NW; w++) if (s.WA[w] && s.tk - s.WT[w] > LIFE + 120) s.WA[w] = 0;
}

// a bather away from the towel, one tick
function swim(s, i) {
  let bx = s.BX[i] >> 8;
  if (bx < 0) bx = 0;
  if (bx > W - 1) bx = W - 1;
  const ys = s.YS[bx];
  const w = s.BW[i];
  if (w === GOING) {
    s.BY[i] -= 14;
    if (s.BY[i] <= ys) {
      s.BW[i] = SWIM;
      s.BT[i] = 900 + rndi(s, 2400);
    }
  } else if (w === SWIM) {
    // out to the depth they like, drifting along the shore, carried in by each breaker
    let d = ys - (s.BD[i] << 8) - s.BY[i];
    if (d > 5) d = 5;
    else if (d < -5) d = -5;
    s.BY[i] += d;
    s.BX[i] += (sn(s.tk * 5 + i * 517) * 6) >> 14;
    if (s.BX[i] < 2 << 8) s.BX[i] = 2 << 8;
    if (s.BX[i] > 61 << 8) s.BX[i] = 61 << 8;
    const reach = 2048 + (((s.k3 + 256) * 3072) >> 9);
    for (let k = 0; k < NW; k++) {
      if (!s.WA[k]) continue;
      const p = s.tk - s.WT[k] - ((s.WO[k] * (bx - 32)) >> 5);
      if (p < 0 || p >= BR) continue;
      const dist = (reach * s.WH[k]) >> 8;
      const e = s.BY[i] - ys + tdiv(dist * (BR - p), BR);
      if (e > -384 && e < 384) s.BY[i] += tdiv(dist, 2 * BR); // at half the breaker's pace: three rows a wave
    }
    if (s.BY[i] > s.S[bx]) s.BY[i] = s.S[bx];
    if (--s.BT[i] <= 0) s.BW[i] = BACK;
  } else {
    // back up the beach to the towel, slowly through the water
    const dx = s.PX[i] - s.BX[i], dy = s.PY[i] - (s.PR[i] << 8) - s.BY[i];
    const dd = isqrt(dx * dx + dy * dy);
    const v = s.BY[i] < ys ? 6 : s.PF[i] ? 28 : 14;
    if (dd <= v) {
      s.BW[i] = ASHORE;
      s.PF[i] = 0;
      return;
    }
    s.BX[i] += tdiv(dx * v, dd);
    s.BY[i] += tdiv(dy * v, dd);
  }
  // the sea comes up to an empty towel: its owner hurries back
  if (w !== BACK && (s.tk + i) % 12 === 0) {
    const x = s.PX[i] >> 8;
    if (s.S[x] + 256 >= s.PY[i] - (s.PR[i] << 8)) {
      s.BW[i] = BACK;
      s.PF[i] = 1;
    }
  }
}

function crowd(s) {
  const want = COUNT[(s.k2 + 128) >> 8];
  let n = 0;
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st !== OFF && st !== FADEOUT) n++;
  }
  // the knob asks for more: they open where there is room
  for (let i = 0; i < NP && n < want; i++) {
    if (s.PS[i] !== OFF) continue;
    dress(s, i);
    const x = (5 + rndi(s, 54)) << 8;
    choose(s, i, x, s.WET[x >> 8] + margin(s, i));
    s.PX[i] = s.TX[i];
    s.PY[i] = s.TY[i];
    s.PS[i] = FADEIN;
    s.PO[i] = 0;
    n++;
  }
  // or fewer: the last ones fold away
  for (let i = NP - 1; i >= 0 && n > want; i--) {
    const st = s.PS[i];
    if (st === OFF || st === FADEOUT) continue;
    s.PS[i] = FADEOUT;
    s.BW[i] = ASHORE;
    n--;
  }
  // now and then someone packs up and goes home
  if (--s.turn <= 0) {
    s.turn = 700 + rndi(s, 1100);
    const i = rndi(s, NP);
    if (s.PS[i] === SIT && s.BW[i] === ASHORE) {
      s.PS[i] = LEAVE;
      s.TX[i] = s.PX[i];
      s.TY[i] = (H + 6) << 8;
    }
  }
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st === OFF) continue;
    if (st === SIT) {
      if (s.BW[i] !== ASHORE) {
        swim(s, i);
        continue;
      }
      if ((s.tk + i) % 12 !== 0) continue;
      const x = s.PX[i] >> 8, y = s.PY[i];
      const reach = s.S[x];
      const mine = margin(s, i);
      if (reach + 256 >= y - (s.PR[i] << 8)) {
        // the water is at the towel: run
        const back = (s.WET[x] > reach ? s.WET[x] : reach) + mine + 1536;
        choose(s, i, s.PX[i], back);
        s.PF[i] = 1;
        s.PS[i] = CLOSE;
      } else if (y < s.WET[x] + mine - 768) {
        // too close: up the beach, if there is room further back than here
        const ox = s.TX[i], oy = s.TY[i];
        choose(s, i, s.PX[i], s.WET[x] + mine);
        if (s.TY[i] > y + 512) {
          s.PF[i] = 0;
          s.PS[i] = CLOSE;
        } else {
          s.TX[i] = ox;
          s.TY[i] = oy;
        }
      } else if (y > s.WET[x] + mine + 1536 && rndi(s, y > s.WET[x] + mine + 3072 ? 4 : 16) === 0) {
        const ox = s.TX[i], oy = s.TY[i];
        choose(s, i, s.PX[i], s.WET[x] + mine);
        if (s.TY[i] < y - 1024) {
          s.PF[i] = 0;
          s.PS[i] = CLOSE;
        } else {
          s.TX[i] = ox;
          s.TY[i] = oy;
        }
      } else if (s.PN[i] < bold(s) && rndi(s, 40) === 0) {
        // down to the water for a swim
        s.BW[i] = GOING;
        s.BX[i] = s.PX[i];
        s.BY[i] = y - (s.PR[i] << 8);
      }
    } else if (st === CLOSE) {
      s.PO[i] -= s.PF[i] ? 32 : 16;
      if (s.PO[i] <= 0) {
        s.PO[i] = 0;
        s.PS[i] = WALK;
      }
    } else if (st === WALK || st === LEAVE) {
      if (st === LEAVE && s.PO[i] > 0) {
        s.PO[i] -= 16;
        if (s.PO[i] < 0) s.PO[i] = 0;
        continue;
      }
      const dx = s.TX[i] - s.PX[i], dy = s.TY[i] - s.PY[i];
      const d = isqrt(dx * dx + dy * dy);
      const v = s.PF[i] ? 28 : 16;
      if (d <= v) {
        s.PX[i] = s.TX[i];
        s.PY[i] = s.TY[i];
        if (st === LEAVE) {
          // home; someone new walks in from the back of the beach
          dress(s, i);
          s.PX[i] = (6 + rndi(s, 52)) << 8;
          s.PY[i] = (H + 4) << 8;
          choose(s, i, s.PX[i], s.WET[s.PX[i] >> 8] + margin(s, i));
          s.PS[i] = WALK;
        } else if (free(s, i, s.PX[i], s.PY[i], 2) || s.PY[i] >= YMAX << 8) {
          s.PS[i] = OPEN;
          s.PF[i] = 0;
        } else choose(s, i, s.PX[i], s.PY[i]);
      } else {
        s.PX[i] += tdiv(dx * v, d);
        s.PY[i] += tdiv(dy * v, d);
      }
    } else if (st === OPEN || st === FADEIN) {
      s.PO[i] += 12;
      if (s.PO[i] >= 256) {
        s.PO[i] = 256;
        s.PS[i] = SIT;
      }
    } else if (st === FADEOUT) {
      s.PO[i] -= 12;
      if (s.PO[i] <= 0) {
        s.PO[i] = 0;
        s.PS[i] = OFF;
      }
    }
  }
}

function tick(s) {
  waves(s);
  sea(s);
  crowd(s);
  s.tk++;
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
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.tp = rndi(s, 4096) << 16;
    s.sp = rndi(s, 4096) << 16;
    s.e1 = rndi(s, 4096) << 16;
    s.e2 = rndi(s, 4096) << 16;
    for (let x = 0; x < W; x++) s.WET[x] = 44 << 8;
    for (let t = 0; t < PRE; t++) {
      waves(s);
      sea(s);
      s.tk++;
    }
    // the crowd is already sitting when the panel opens
    const want = COUNT[(s.k2 + 128) >> 8];
    for (let i = 0; i < want; i++) {
      dress(s, i);
      const x = (5 + rndi(s, 54)) << 8;
      choose(s, i, x, s.WET[x >> 8] + margin(s, i));
      s.PX[i] = s.TX[i];
      s.PY[i] = s.TY[i];
      s.PS[i] = SIT;
      s.PO[i] = 256;
      // the bold are already in the sea
      if (s.PN[i] < bold(s) && s.BS[i] !== 0) {
        s.BW[i] = SWIM;
        s.BX[i] = s.PX[i];
        s.BY[i] = s.YS[s.PX[i] >> 8] - (s.BD[i] << 8);
        s.BT[i] = 300 + s.BS[i] * 600 + s.PN[i] * 4;
      }
    }
    s.init = 1;
    for (let t = 0; t < 60; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// which eighth of the canopy a point sits in, going round
function sector(dx, dy) {
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (dx >= 0 && dy < 0) return ay > ax ? 0 : 1;
  if (dx > 0 && dy >= 0) return ax > ay ? 2 : 3;
  if (dx <= 0 && dy > 0) return ay > ax ? 4 : 5;
  return ax > ay ? 6 : 7;
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F;
  const sun = s.k4 + 256; // 0 noon .. 512 late afternoon
  const LR = 256, LG = 252 - ((sun * 40) >> 9), LB = 246 - ((sun * 92) >> 9);
  const lit = (c, L) => (c * L) >> 8;
  // the shadow's reach, Q8 LEDs, falling down and to the right
  const sl = 512 + ((sun * 1792) >> 9);
  const sdx = (sl * 205) >> 8, sdy = (sl * 154) >> 8;
  const t = s.tk;
  const swa = 20 + (((s.k3 + 256) * 44) >> 9); // how bright a swell crest gets
  // waves still out at sea: where each one's breaker stands at each column
  for (let x = 0; x < W; x++) {
    const ys = s.YS[x], sw = s.S[x], wet = s.WET[x];
    const surf = s.k3 + 256;
    for (let y = 0; y < H; y++) {
      const yq = y << 8;
      const o = (y * W + x) * 3;
      const nz = NOISE[((y & 63) << 6) | x];
      let r, g, b;
      if (yq < ys) {
        // the sea: colour by depth, swell lines running in
        let d = (ys - yq) >> 8;
        if (d > 47) d = 47;
        // swell lines running in, their crests catching the light where a second, slanting train
        // lifts them, so each line breaks into lit and dull stretches
        const a1 = sn(y * 150 - t * 9 + WOB[x]);
        let sw2 = (a1 * 8) >> 14;
        if (a1 > 13926) sw2 += ((((a1 - 13926) * (16384 + (sn(y * 236 + x * 72 - t * 15) >> 1))) >> 15) * swa) >> 10;
        r = SEA[d * 3] + sw2;
        g = SEA[d * 3 + 1] + sw2;
        b = SEA[d * 3 + 2] + sw2;
        // breakers
        let fo = 0;
        for (let w = 0; w < NW; w++) {
          if (!s.WA[w]) continue;
          const p = t - s.WT[w] - ((s.WO[w] * (x - 32)) >> 5);
          if (p < 0 || p >= BR + 40) continue;
          const dist = ((2048 + ((surf * 3072) >> 9)) * s.WH[w]) >> 8; // how far out it breaks, Q8 rows
          const pp = p < BR ? p : BR;
          const yb = ys - tdiv(dist * (BR - pp), BR);
          const fa = p < BR ? tdiv(pp * 256, BR) : 256 - (p - BR) * 6;
          const dy = yq - yb; // below the crest is shoreward
          const half = 256 + fa;
          let a = 0;
          if (dy > -half && dy < half) a = fa;
          else if (dy <= -half && dy > -half - fa * 6) a = (fa * (nz > 150 ? 200 : 40)) >> 8;
          else if (dy >= half && dy < half + 512 && p >= BR) a = (fa * (nz > 120 ? 220 : 60)) >> 8;
          if (a > fo) fo = a;
        }
        if (fo > 0) {
          r += ((240 - r) * fo) >> 8;
          g += ((246 - g) * fo) >> 8;
          b += ((246 - b) * fo) >> 8;
        }
      } else if (yq < sw) {
        // the swash running up the sand, lace at its edge
        const edge = sw - yq;
        r = 150; g = 196; b = 196;
        if (edge < 512) {
          const a = edge < 256 ? 230 : nz > 110 ? 200 : 90;
          r += ((242 - r) * a) >> 8;
          g += ((246 - g) * a) >> 8;
          b += ((244 - b) * a) >> 8;
        } else if (nz > 236) {
          r = 228; g = 236; b = 236;
        }
      } else if (yq < wet) {
        // wet sand: darkest where the water has just been, drying back to the dry sand
        // towards the wet line, with a sheen of sky where the swash has just left
        const gr = (nz >> 5) - 4;
        let f = ((wet - yq) * 21) >> 8;
        if (f > 256) f = 256;
        r = 218 + gr + (((150 - 218) * f) >> 8);
        g = 214 + gr + (((148 - 214) * f) >> 8);
        b = 204 + gr + (((140 - 204) * f) >> 8);
        const e = yq - sw;
        if (e < 768) {
          const a = (768 - e) >> 3;
          r += ((176 - r) * a) >> 8;
          g += ((202 - g) * a) >> 8;
          b += ((208 - b) * a) >> 8;
        }
      } else {
        const gr = (nz >> 4) - 8;
        r = 218 + gr; g = 214 + gr; b = 204 + gr;
      }
      F[o] = lit(r < 0 ? 0 : r > 255 ? 255 : r, LR);
      F[o + 1] = lit(g < 0 ? 0 : g > 255 ? 255 : g, LG);
      F[o + 2] = lit(b < 0 ? 0 : b > 255 ? 255 : b, LB);
    }
  }
  // bathers in the sea, in a ring or swimming; going down or coming back they carry the ring
  for (let i = 0; i < NP; i++) {
    if (s.PS[i] !== SIT || s.BW[i] === ASHORE) continue;
    const cx = s.BX[i] >> 8, cy = s.BY[i] >> 8;
    const bx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
    const ring = s.BC[i] < 5 ? RING[s.BC[i]] : null;
    if (s.BY[i] >= s.YS[bx] + 128) {
      for (let j = -1; j <= 1; j++)
        for (let k = 0; k < 2; k++) {
          const x = cx + k, y = cy + j;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const c = j < 0 && ring ? ring : SKIN;
          const o = (y * W + x) * 3;
          F[o] = lit(c[0], LR);
          F[o + 1] = lit(c[1], LG);
          F[o + 2] = lit(c[2], LB);
        }
      continue;
    }
    if (ring) {
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 < 2 || d2 > 5) continue;
          const x = cx + dx, y = cy + dy;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const c = s.BC[i] === 3 && (dx + dy) & 1 ? CAN[7] : ring;
          const sh = 256 - (dx + dy) * 14;
          const o = (y * W + x) * 3;
          const R = (c[0] * sh) >> 8, G = (c[1] * sh) >> 8, Bc = (c[2] * sh) >> 8;
          F[o] = lit(R > 255 ? 255 : R, LR);
          F[o + 1] = lit(G > 255 ? 255 : G, LG);
          F[o + 2] = lit(Bc > 255 ? 255 : Bc, LB);
        }
    } else {
      // an arm coming over, one side then the other
      const x = cx + ((((t >> 3) + i) & 1) ? 1 : -1);
      if (x >= 0 && x < W && cy >= 0 && cy < H) {
        const o = (cy * W + x) * 3;
        F[o] = lit(236, LR);
        F[o + 1] = lit(244, LG);
        F[o + 2] = lit(244, LB);
      }
    }
    if (cx >= 0 && cx < W && cy >= 0 && cy < H) {
      const o = (cy * W + cx) * 3;
      F[o] = lit(SKIN[0], LR);
      F[o + 1] = lit(SKIN[1], LG);
      F[o + 2] = lit(SKIN[2], LB);
    }
  }
  // towels, under the parasols that are up
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st !== SIT && st !== OPEN && st !== CLOSE && st !== FADEIN && st !== FADEOUT) continue;
    if (s.PO[i] < 128) continue;
    const cx = s.PX[i] >> 8, cy = s.PY[i] >> 8;
    const tw = TOW[s.PT[i] & 7];
    const x0 = cx + ((s.PT[i] >> 3) ? 1 : -3), y0 = cy + 1;
    for (let j = 0; j < 5; j++)
      for (let k = 0; k < 3; k++) {
        const x = x0 + k, y = y0 + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const o = (y * W + x) * 3;
        const st2 = j === 1 ? 240 : 256;
        F[o] = lit((j === 1 ? 246 : tw[0]) * st2 >> 8, LR);
        F[o + 1] = lit((j === 1 ? 244 : tw[1]) * st2 >> 8, LG);
        F[o + 2] = lit((j === 1 ? 238 : tw[2]) * st2 >> 8, LB);
      }
  }
  // shadows
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st === OFF || st === WALK || s.PO[i] === 0) continue;
    const cx = s.PX[i] >> 8, cy = s.PY[i] >> 8;
    const ro = s.PR[i] * s.PO[i]; // radius, Q8
    const lim = ro * ro + ro * 128;
    const r = s.PR[i];
    const ax = sdx >> 1, ay = sdy >> 1;
    for (let y = cy - r; y <= cy + r + (sdy >> 8) + 1; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - r; x <= cx + r + (sdx >> 8) + 1; x++) {
        if (x < 0 || x >= W) continue;
        const ux = ((x - cx) << 8) - sdx, uy = ((y - cy) << 8) - sdy;
        const vx = ((x - cx) << 8) - ax, vy = ((y - cy) << 8) - ay;
        if (ux * ux + uy * uy > lim && vx * vx + vy * vy > lim) continue;
        const o = (y * W + x) * 3;
        F[o] = (F[o] * 92) >> 8;
        F[o + 1] = (F[o + 1] * 98) >> 8;
        F[o + 2] = (F[o + 2] * 128) >> 8;
      }
    }
  }
  // canopies
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st === OFF || st === WALK || s.PO[i] === 0) continue;
    const cx = s.PX[i] >> 8, cy = s.PY[i] >> 8;
    const r = s.PR[i];
    const ro = r * s.PO[i];
    const lim = ro * ro + ro * 128;
    const A = CAN[s.PA[i]], B = CAN[s.PB[i]], WH = CAN[7];
    const pat = s.PP[i] & 7, rot = s.PP[i] >> 3;
    for (let dy = -r; dy <= r; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= W) continue;
        const d2 = dx * dx + dy * dy;
        if ((d2 << 16) > lim) continue;
        const sc = (sector(dx, dy) + rot) & 7;
        let c = A;
        if (pat === 1) c = sc & 1 ? WH : A;
        else if (pat === 2) c = sc & 1 ? B : A;
        else if (pat === 3) c = (sc >> 1) & 1 ? B : A;
        else if (pat === 4) c = d2 <= (r - 2) * (r - 2) ? B : A;
        if (d2 === 0 && pat !== 4) c = WH;
        let sh = 236 - (dx + dy) * 16;
        if (d2 > (r - 1) * (r - 1) + r - 1) sh -= 50;
        const o = (y * W + x) * 3;
        const R = (c[0] * sh) >> 8, G = (c[1] * sh) >> 8, Bc = (c[2] * sh) >> 8;
        F[o] = lit(R > 255 ? 255 : R, LR);
        F[o + 1] = lit(G > 255 ? 255 : G, LG);
        F[o + 2] = lit(Bc > 255 ? 255 : Bc, LB);
      }
    }
  }
  // bathers on the move, a folded parasol over a head
  for (let i = 0; i < NP; i++) {
    const st = s.PS[i];
    if (st !== WALK && !(st === LEAVE && s.PO[i] === 0)) continue;
    const cx = s.PX[i] >> 8, cy = s.PY[i] >> 8;
    const A = CAN[s.PA[i]];
    for (let j = -1; j <= 1; j++)
      for (let k = 0; k < 2; k++) {
        const x = cx + k, y = cy + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const o = (y * W + x) * 3;
        const c = j < 0 ? A : [214, 160, 120];
        F[o] = lit(c[0], LR);
        F[o + 1] = lit(c[1], LG);
        F[o + 2] = lit(c[2], LB);
      }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
