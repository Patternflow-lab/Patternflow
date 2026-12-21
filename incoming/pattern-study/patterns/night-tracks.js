// ===== Patternflow pattern =====
// Title:   Night Tracks
// Family:  snowtracks
// Idea:    Nothing is ever seen crossing a moonlit snowfield, yet tracks keep arriving one print at a time in the rhythm of whoever walks there, a fox's single dotted line, a hare's bounding groups of four, a mouse's stitched double row with its tail drag, a deer's deep cloven pairs joined by drag marks, a crow's hops that start and end in wing marks, and the new snow softens the oldest stories until they are gone.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 568; animal tracking, reading the gait of an animal from the grouping and spacing of its prints in snow
// Round:   568
// ===============================
// @matrix 64x128
// @knobs Hunt=-1..1, Animals=0..4, Flurry=-1..1, Moon=-1..1
//
// Knob 1: Hunt. How much the animals mind each other.
// Knob 2: Animals. How many cross at once.
// Knob 3: Flurry. How hard it snows.
// Knob 4: Moon. How high the moon stands.
//
// The device twin, night-tracks.h, draws the same frames: every number below is an integer, every
// table is built from integers at load, the clock counts microseconds and every random number is
// one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 33333; // 30 ticks a second
const WARM = 5400; // ticks run before the first frame, three minutes
const NA = 32; // animal slots
const NWP = 16; // waypoints an animal remembers
const NF = 160; // flakes
const PAD = 14, PW = W + 2 * PAD, PH = H + 2 * PAD;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// 256 times two to the power x / 256, for x from -512 to 512
const P2 = [64, 70, 76, 83, 91, 99, 108, 117, 128, 140, 152, 166, 181, 197, 215, 235, 256, 279, 304, 332, 362, 395, 431, 470, 512, 558, 609, 664, 724, 790, 861, 939, 1024];
function pow2(x) {
  let e = x + 512;
  e = e < 0 ? 0 : e > 1024 ? 1024 : e;
  const i = e >> 5, f = e & 31;
  return i >= 32 ? P2[32] : P2[i] + (((P2[i + 1] - P2[i]) * f) >> 5);
}
// angle of (x, y) in 1024ths of a turn, from a 256-step arctangent table
const ATN = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  // atan(t) ~ t (pi/4 + 0.273 (1 - t)) in eighths of a turn: 128 is 45 degrees
  const t = i;
  ATN[i] = (t * (32768 + ((11122 * (256 - t)) >> 8))) >> 16;
}
function atan2i(y, x) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = ATN[idiv(ay * 256, ax)];
  else a = 256 - ATN[idiv(ax * 256, ay)];
  if (x < 0) a = 512 - a;
  if (y < 0) a = -a;
  return a & 1023;
}
function hash(x) {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// How deep a fresh print is at a distance from its centre, indexed by the squared distance over
// the squared semi-axis in 64ths: a flat floor, a steep wall eased by a smoothstep, and a low rim
// of the snow it pushed aside.
const PROF = new Int32Array(256);
for (let q = 0; q < 256; q++) {
  let v = 0;
  if (q <= 35) v = 256;
  else if (q < 64) {
    const t = idiv((64 - q) * 256, 29);
    v = (t * t * (768 - 2 * t)) >> 16;
  } else if (q < 108) {
    const t = idiv((q - 64) * 512, 44), tri = t <= 256 ? t : 512 - t;
    v = -((56 * ((tri * tri * (768 - 2 * tri)) >> 16)) >> 8);
  }
  PROF[q] = v;
}
// 256 over the length of a normal whose slope squared is m / 256
const INVN = new Int32Array(4096);
for (let m = 0; m < 4096; m++) INVN[m] = idiv(65536, isqrt(65536 + m * 256));

// species
const FOX = 0, HARE = 1, MOUSE = 2, DEER = 3, CROW = 4;

function newState() {
  return {
    init: 0, acc: 0, now: 0,
    S: 0, fa: 0, rate: 64, squal: 256, sqT: 0, sqOn: 0,
    k1: 0, k2: 512, k3: 0, k4: 15,
    // animals: position in 256ths of an LED, heading, turn, speed, stride counter, gait side
    al: new Uint8Array(NA), sp: new Int32Array(NA), ax: new Int32Array(NA), ay: new Int32Array(NA),
    hd: new Int32Array(NA), tv: new Int32Array(NA), v: new Int32Array(NA), ds: new Int32Array(NA),
    sd: new Int32Array(NA), st: new Int32Array(NA), tm: new Int32Array(NA), prey: new Int32Array(NA),
    wi: new Int32Array(NA), wn: new Int32Array(NA), wx: new Int32Array(NA * NWP), wy: new Int32Array(NA * NWP),
    wd: new Int32Array(NA), fw: new Int32Array(NA), age: new Int32Array(NA),
    spawnT: 0, WT: new Int32Array(5), OFF: new Int32Array(12), RISE: new Int32Array(12),
    // flakes
    fx: new Int32Array(NF), fy: new Int32Array(NF), fz: new Int32Array(NF), fl: new Int32Array(NF),
    // the snowfield's relief, the field with the prints in it, and how deep the snow is pressed at
    // each LED in 256ths of an LED (below zero, the rims of snow pushed up)
    B: new Int32Array(PW * PH), HB: new Int32Array(PW * PH), D: new Int32Array(NPX),
    UP: new Int32Array(W), CU: new Int32Array(W),
    FR: new Uint8Array(NPX), FG: new Uint8Array(NPX), FB: new Uint8Array(NPX),
    // the crystals that catch the moon, one in about 170 LEDs, each facing its own way; they move
    // whenever a good fall of new snow has covered the last ones
    SPK: new Uint16Array(NPX), sgen: -1,
  };
}

// The snowfield's own relief: wind-laid swells and a fine ripple, in 256ths of an LED
function terrain(s) {
  for (let py = 0; py < PH; py++)
    for (let px = 0; px < PW; px++) {
      const x = px - PAD, y = py - PAD;
      let h = (sinq(x * 27 + y * 14) * 80) >> 14;
      h += (sinq(y * 20 - x * 12 + 300) * 52) >> 14;
      h += (sinq(x * 55 + y * 30 + 700) * 16) >> 14;
      h += (sinq(y * 90 - x * 40) * 8) >> 14;
      h += (hash(x * 7919 + y * 104729) & 7) - 4;
      s.B[py * PW + px] = h;
      s.HB[py * PW + px] = h;
    }
}

// One lobe of a print, pressed into the snow where it lands: centre and semi-axes across (a) and
// along (b) in sixteenths of an LED, the angle of the long axis, the depth in 256ths of an LED.
// A deeper press wins over a shallower one, and a rim only rises where nothing is pressed.
function lobe(s, cx, cy, a, b, ang, depth) {
  const D = s.D;
  const ia = idiv(64 << 16, a * a), ib = idiv(64 << 16, b * b);
  const vm = (a * 13) >> 3, um = (b * 13) >> 3;
  const c = cosq(ang), n = sinq(ang);
  const ac = c < 0 ? -c : c, an = n < 0 ? -n : n;
  const hx = ((um * ac + vm * an) >> 14) + 1, hy = ((um * an + vm * ac) >> 14) + 1;
  let x0 = (cx - hx) >> 4, x1 = (cx + hx) >> 4, y0 = (cy - hy) >> 4, y1 = (cy + hy) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - cx;
      const du = (dx * c + dy * n) >> 14, dv = (dy * c - dx * n) >> 14;
      if (du > um || du < -um || dv > vm || dv < -vm) continue;
      const q = (du * du * ib + dv * dv * ia) >> 16;
      if (q >= 256) continue;
      const val = (PROF[q] * depth * 3) >> 9;
      const p = y * W + x, o = D[p];
      if (val > 0) { if (val > o) D[p] = val; } else if (o <= 0 && val < o) D[p] = val;
    }
  }
}

// New snow settles into every print: it fills each one by the same amount from below, lowers the
// rims by as much, and rounds the walls off as it slides in.
function settle(s, kd) {
  const D = s.D, UP = s.UP, CU = s.CU;
  const f = s.fa >> 8;
  s.fa &= 255;
  if (kd === 0) {
    if (f === 0) return;
    for (let p = 0; p < NPX; p++) {
      const d = D[p];
      if (d > 0) D[p] = d > f ? d - f : 0;
      else if (d < 0) D[p] = d < -f ? d + f : 0;
    }
    return;
  }
  for (let x = 0; x < W; x++) UP[x] = D[x];
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) CU[x] = D[r + x];
    const dn = y < H - 1 ? r + W : r;
    for (let x = 0; x < W; x++) {
      const c = CU[x];
      const l = x > 0 ? CU[x - 1] : c, rr = x < W - 1 ? CU[x + 1] : c;
      let d = c + (((UP[x] + D[dn + x] + l + rr - 4 * c) * kd) >> 8);
      if (d > 0) d = d > f ? d - f : 0;
      else if (d < 0) d = d < -f ? d + f : 0;
      D[r + x] = d;
    }
    for (let x = 0; x < W; x++) UP[x] = CU[x];
  }
}
// a lobe placed u along and v across a heading from a point in 256ths of an LED
function lobeAt(s, x, y, hd, u, v, a16, b16, ang, depth) {
  const c = cosq(hd), n = sinq(hd);
  const px = x + ((u * c - v * n) >> 14), py = y + ((u * n + v * c) >> 14);
  lobe(s, px >> 4, py >> 4, a16, b16, ang, depth);
}

function wingFan(s, x, y, hd, span, depth) {
  // two wings of primaries swept back and out, and a short tail
  for (let side = -1; side <= 1; side += 2) {
    for (let f = 0; f < 6; f++) {
      const ang = (hd + side * (150 + f * 26)) & 1023;
      const len = ((span * (196 + f * 12)) >> 8) + rndi(64);
      const c = cosq(ang), n = sinq(ang);
      const mx = x + ((((len >> 1) + 130) * c) >> 14) + ((side * 165 * cosq(hd + 256)) >> 14);
      const my = y + ((((len >> 1) + 130) * n) >> 14) + ((side * 165 * sinq(hd + 256)) >> 14);
      lobe(s, mx >> 4, my >> 4, 7, (len >> 5) + 2, ang, depth - f * 6);
    }
  }
  for (let f = -2; f <= 2; f++) lobeAt(s, x, y, hd, -360, f * 80, 8, 30, hd + 512 + f * 22, depth - 20);
}

function birdPair(s, x, y, hd, depth) {
  for (let side = -1; side <= 1; side += 2) {
    const c = cosq(hd + 256), n = sinq(hd + 256);
    const bx = x + ((side * 165 * c) >> 14), by = y + ((side * 165 * n) >> 14);
    for (let t = -1; t <= 1; t++) lobeAt(s, bx, by, hd + t * 70, 205, 0, 4, 15, hd + t * 70, depth);
    lobeAt(s, bx, by, hd + 512, 150, 0, 4, 11, hd + 512, depth - 10);
  }
}

function spawn(s, k, sp, edge) {
  s.al[k] = 1; s.sp[k] = sp; s.tv[k] = 0; s.ds[k] = 0; s.sd[k] = 1; s.st[k] = 0;
  s.prey[k] = -1; s.wi[k] = 0; s.wn[k] = 0; s.wd[k] = 0; s.fw[k] = 0; s.age[k] = 0;
  if (edge) {
    const p = rndi(384);
    let x, y, hd;
    if (p < 64) { x = p; y = -4; hd = 256; }
    else if (p < 128) { x = p - 64; y = H + 4; hd = 768; }
    else if (p < 256) { x = -4; y = p - 128; hd = 0; }
    else { x = W + 4; y = p - 256; hd = 512; }
    s.ax[k] = x << 8; s.ay[k] = y << 8;
    s.hd[k] = (hd + rndi(320) - 160) & 1023;
  } else {
    s.ax[k] = (6 + rndi(W - 12)) << 8; s.ay[k] = (10 + rndi(H - 20)) << 8;
    s.hd[k] = rndi(1024);
  }
  const SPD = [84, 144, 44, 58, 0];
  s.v[k] = SPD[sp] + rndi(16);
  s.tm[k] = 0;
  if (sp === CROW) {
    s.tm[k] = 14 + rndi(20); // hops before it leaves
    wingFan(s, s.ax[k], s.ay[k], s.hd[k] + 512, 1900 + rndi(550), 90);
  }
  if (sp === MOUSE && !edge) lobe(s, s.ax[k] >> 4, s.ay[k] >> 4, 18, 19, 0, 520);
  if (sp === MOUSE) s.tm[k] = 450 + rndi(900); // ticks before it dives
}

function nearest(s, k, want, range) {
  let best = -1, bd = range * range;
  for (let j = 0; j < NA; j++) {
    if (!s.al[j] || j === k || (want >= 0 && s.sp[j] !== want)) continue;
    const dx = (s.ax[j] - s.ax[k]) >> 8, dy = (s.ay[j] - s.ay[k]) >> 8;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}

function kill(s, k) { s.al[k] = 0; for (let j = 0; j < NA; j++) if (s.prey[j] === k) s.prey[j] = -1; }

function step(s, k) {
  const sp = s.sp[k];
  const hunt = s.k1 + 256; // 0 to 512
  s.age[k]++;
  // wander: a turn that drifts and relaxes
  const WAND = [6, 4, 16, 3, 0];
  const w = WAND[sp];
  s.tv[k] += rndi(2 * w + 1) - w;
  s.tv[k] -= s.tv[k] >> 3;
  let turn = s.tv[k] >> 2;
  let v = s.v[k];
  // predators and prey
  if (sp === FOX && hunt > 40) {
    if (s.prey[k] < 0 && (s.age[k] & 15) === 0 && rndi(512) < hunt) {
      const j = nearest(s, k, -1, 70);
      if (j >= 0 && (s.sp[j] === MOUSE || s.sp[j] === HARE)) { s.prey[k] = j; s.fw[k] = 0; }
    }
    const j = s.prey[k];
    if (j >= 0) {
      // follow the prey's trail: its oldest remembered waypoint not yet reached
      let tx = s.ax[j], ty = s.ay[j];
      if (s.fw[k] < s.wn[j]) {
        const o = (s.wi[j] - s.wn[j] + s.fw[k] + NWP) % NWP;
        tx = s.wx[j * NWP + o]; ty = s.wy[j * NWP + o];
      }
      const dx = (tx - s.ax[k]) >> 8, dy = (ty - s.ay[k]) >> 8;
      if (dx * dx + dy * dy < 16 && s.fw[k] < s.wn[j]) s.fw[k]++;
      const want = atan2i(dy, dx);
      let e = ((want - s.hd[k] + 512) & 1023) - 512;
      turn = e > 24 ? 24 : e < -24 ? -24 : e;
      v = s.v[k] + (s.v[k] >> 2);
      const qx = (s.ax[j] - s.ax[k]) >> 8, qy = (s.ay[j] - s.ay[k]) >> 8;
      if (s.sp[j] === MOUSE && qx * qx + qy * qy < 25) {
        // the pounce: a crater, the forefeet beyond it
        lobe(s, s.ax[j] >> 4, s.ay[j] >> 4, 30, 37, s.hd[k], 760);
        lobeAt(s, s.ax[j], s.ay[j], s.hd[k], 770, -125, 16, 19, s.hd[k], 360);
        lobeAt(s, s.ax[j], s.ay[j], s.hd[k], 770, 125, 16, 19, s.hd[k], 360);
        kill(s, j);
        s.prey[k] = -1;
      } else if (s.age[k] % 240 === 0 && rndi(4) === 0) s.prey[k] = -1;
    }
  }
  if (sp === HARE) {
    const j = hunt > 40 ? nearest(s, k, FOX, 45) : -1;
    s.st[k] = j >= 0 ? 1 : 0;
    if (j >= 0) {
      const away = atan2i((s.ay[k] - s.ay[j]) >> 8, (s.ax[k] - s.ax[j]) >> 8);
      let e = ((away - s.hd[k] + 512) & 1023) - 512;
      turn = e > 40 ? 40 : e < -40 ? -40 : e;
      v = s.v[k] + (s.v[k] >> 1) + (s.v[k] >> 2);
    }
  }
  if (sp === MOUSE) {
    s.tm[k]--;
    if (s.tm[k] <= 0) {
      // under the snow: a hole where it went
      lobeAt(s, s.ax[k], s.ay[k], s.hd[k], 250, 0, 18, 21, s.hd[k], 560);
      kill(s, k);
      return;
    }
    if (hunt > 40 && (rnd32() >>> 12) < (hunt * hunt) >> 7) {
      // an owl takes it: the wings and tail pressed in round the strike
      lobe(s, s.ax[k] >> 4, s.ay[k] >> 4, 27, 36, s.hd[k], 520);
      wingFan(s, s.ax[k], s.ay[k], (s.hd[k] + rndi(256) - 128) & 1023, 3600 + rndi(800), 150);
      kill(s, k);
      return;
    }
  }
  if (sp === CROW) {
    // hops in place of steps; a fox close by puts it up at once
    const j = nearest(s, k, FOX, 30);
    s.ds[k] += 1;
    if (s.ds[k] >= 9) {
      s.ds[k] = 0;
      s.hd[k] = (s.hd[k] + rndi(220) - 110) & 1023;
      const c = cosq(s.hd[k]), n = sinq(s.hd[k]);
      s.ax[k] += (c * 4 * 256) >> 14; s.ay[k] += (n * 4 * 256) >> 14;
      birdPair(s, s.ax[k], s.ay[k], s.hd[k], 92);
      s.tm[k]--;
    }
    if (s.tm[k] <= 0 || j >= 0) {
      wingFan(s, s.ax[k], s.ay[k], s.hd[k], 1900 + rndi(550), 96);
      kill(s, k);
    }
    return;
  }
  s.hd[k] = (s.hd[k] + turn) & 1023;
  const c = cosq(s.hd[k]), n = sinq(s.hd[k]);
  s.ax[k] += (v * c) >> 14;
  s.ay[k] += (v * n) >> 14;
  // remember where it has been, for whatever follows
  s.wd[k] += v;
  if (s.wd[k] >= 7 << 8) {
    s.wd[k] = 0;
    s.wx[k * NWP + s.wi[k]] = s.ax[k]; s.wy[k * NWP + s.wi[k]] = s.ay[k];
    s.wi[k] = (s.wi[k] + 1) % NWP;
    if (s.wn[k] < NWP) s.wn[k]++;
    else for (let j = 0; j < NA; j++) if (s.prey[j] === k && s.fw[j] > 0) s.fw[j]--;
  }
  // gait: prints when the stride comes round
  s.ds[k] += v;
  const x = s.ax[k], y = s.ay[k], h = s.hd[k];
  if (sp === FOX) {
    if (s.ds[k] >= 15 << 8) {
      s.ds[k] -= 15 << 8;
      s.sd[k] = -s.sd[k];
      lobeAt(s, x, y, h, 0, s.sd[k] * 110, 18, 22, h, 300);
    }
  } else if (sp === HARE) {
    const leap = s.st[k] ? 90 << 8 : 55 << 8;
    if (s.ds[k] >= leap) {
      s.ds[k] = 0;
      lobeAt(s, x, y, h, 0, 125, 14, 15, h, 280);
      lobeAt(s, x, y, h, 770, -110, 14, 15, h, 280);
      lobeAt(s, x, y, h, 2530, -450, 16, 44, h, 330);
      lobeAt(s, x, y, h, 2530, 450, 16, 44, h, 330);
    }
  } else if (sp === MOUSE) {
    if (s.ds[k] >= 4 << 8) {
      s.ds[k] -= 4 << 8;
      lobeAt(s, x, y, h, 0, -160, 8, 8, h, 90);
      lobeAt(s, x, y, h, 0, 160, 8, 8, h, 90);
      lobeAt(s, x, y, h, 410, -145, 7, 7, h, 80);
      lobeAt(s, x, y, h, 410, 145, 7, 7, h, 80);
      lobeAt(s, x, y, h, -520, 0, 4, 33, h, 50);
    }
  } else if (sp === DEER) {
    if (s.ds[k] >= 22 << 8) {
      s.ds[k] -= 22 << 8;
      s.sd[k] = -s.sd[k];
      const lv = s.sd[k] * 200;
      lobeAt(s, x, y, h, 110, lv - 150, 10, 25, h, 760);
      lobeAt(s, x, y, h, 110, lv + 150, 10, 25, h, 760);
      // the hoof dragged through the snow on its way in
      lobeAt(s, x, y, h, -1500, lv, 7, 165, h, 240);
    }
  }
  // gone off the field
  const gx = x >> 8, gy = y >> 8;
  if (gx < -14 || gx > W + 14 || gy < -14 || gy > H + 14) kill(s, k);
}

function tick(s, warm) {
  s.now++;
  // snowfall: Flurry sets the rate, and now and then a squall triples it for a while
  const e = s.k3 * 2;
  s.rate = (5 * pow2(e) * pow2(e)) >> 14;
  if (s.sqT > 0) s.sqT--;
  else if (s.sqOn) { s.sqOn = 0; s.sqT = 3600 + rndi(3600); }
  else { s.sqOn = 1; s.sqT = 600 + rndi(600); }
  const target = s.sqOn ? 768 : 256;
  s.squal += (target - s.squal) >> 6;
  const inc = ((s.rate * s.squal) >> 8) + 1;
  s.S = (s.S + inc) | 0;
  s.fa += inc;
  // animals
  let n = 0;
  for (let k = 0; k < NA; k++) if (s.al[k]) n++;
  const want = (s.k2 * (s.k2 * 3 + 1024) * 8) >> 20;
  if (s.spawnT > 0) s.spawnT--;
  else if (n < want) {
    let k = 0;
    while (k < NA && s.al[k]) k++;
    if (k < NA) {
      // Hunt brings the fox and the deer in and sends the crows and most of the mice away
      const hunt = s.k1 + 256;
      const WT = s.WT;
      WT[FOX] = (hunt * 45) >> 9;
      WT[HARE] = 10 + ((hunt * 20) >> 9);
      WT[MOUSE] = 50 - ((hunt * 35) >> 9);
      WT[DEER] = (hunt * 25) >> 9;
      WT[CROW] = 40 - ((hunt * 40) >> 9);
      let r = rndi(WT[0] + WT[1] + WT[2] + WT[3] + WT[4]);
      let sp = 0;
      while (r >= WT[sp]) { r -= WT[sp]; sp++; }
      spawn(s, k, sp, sp === CROW ? 0 : sp === MOUSE ? rndi(3) !== 0 : 1);
    }
    s.spawnT = 2 + rndi(12);
  }
  for (let k = 0; k < NA; k++) if (s.al[k]) step(s, k);
  // the snow fills the prints seven times a second and rounds them off twice a second; while the
  // field warms up it does both once a second, rounding twice as hard
  if (warm) {
    if ((s.now & 31) === 0) {
      const kd = 2 + (((s.rate * s.squal) >> 8) >> 5);
      settle(s, kd > 32 ? 32 : kd);
    }
  } else if ((s.now & 15) === 0) {
    const kd = 1 + (((s.rate * s.squal) >> 8) >> 6);
    settle(s, kd > 32 ? 32 : kd);
  } else if ((s.now & 3) === 0) settle(s, 0);
  // flakes fall past the eye toward the snow
  for (let f = 0; f < NF; f++) {
    if (s.fl[f] <= 0) {
      s.fx[f] = rndi(W << 8); s.fy[f] = rndi(H << 8); s.fz[f] = 64 + rndi(192); s.fl[f] = 40 + rndi(80);
    }
    s.fl[f]--;
    s.fx[f] += 12 + (s.fz[f] >> 3);
    s.fy[f] += 30 + (s.fz[f] >> 2);
  }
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
    terrain(s);
    s.sqT = 1800 + rndi(1800);
    for (let t = 0; t < WARM; t++) tick(s, 1);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s, 0); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const D = s.D, HB = s.HB, B = s.B;
  for (let y = 0; y < H; y++) {
    const r = (y + PAD) * PW + PAD;
    for (let x = 0; x < W; x++) HB[r + x] = B[r + x] - D[y * W + x];
  }
  // the moon: Moon sets how high, and it wanders slowly round in azimuth, a step every two seconds
  const k4 = s.k4;
  const el = k4 <= 0 ? 63 + ((k4 * 51) >> 8) : 63 + ((k4 * 113) >> 8);
  const t = s.now & ~63;
  const az = (640 + ((sinq((t * 3) >> 6) * 56) >> 14) + ((sinq((t * 7) >> 7) * 22) >> 14)) & 1023;
  const ce = cosq(el), se = sinq(el);
  const Lx = (((ce * cosq(az)) >> 14) * 256) >> 14, Ly = (((ce * sinq(az)) >> 14) * 256) >> 14, Lz = (se * 256) >> 14;
  const tanE = idiv(se * 256, ce > 64 ? ce : 64); // rise per LED toward the moon, 256ths of an LED
  // low moon is warm and dim on the flat; high moon is silver
  const warm = el < 120 ? 120 - el : 0;
  const mr = 190 + idiv(warm * 65, 100), mg = 212 - idiv(warm * 12, 100), mb = 226 - idiv(warm * 76, 100);
  const flat = 104 + ((el * 64) >> 8);
  const expo = idiv(flat * 256, Lz > 24 ? Lz : 24);
  // shadow march toward the moon, up to twelve LEDs
  const OFF = s.OFF, RISE = s.RISE;
  for (let k = 0; k < 12; k++) {
    const ox = ((k + 1) * cosq(az) + 8192) >> 14, oy = ((k + 1) * sinq(az) + 8192) >> 14;
    OFF[k] = oy * PW + ox;
    RISE[k] = (k + 1) * tanE;
  }
  const gen = s.S >> 20;
  const SPK = s.SPK;
  if (gen !== s.sgen) {
    s.sgen = gen;
    const gm = Math.imul(gen, 0x9e3779b1);
    for (let y = 0, p = 0; y < H; y++)
      for (let x = 0; x < W; x++, p++) {
        const hv = hash((x * 131 + y * 7919) ^ gm);
        SPK[p] = (hv & 511) < 3 ? 1 + ((hv >>> 9) & 1023) : 0;
      }
  }
  // with the moon high, the snow's own swells are too gentle to throw a shadow: only the prints and
  // the rims round them can, and no print is so wide that its shadow runs more than four LEDs
  const deepOnly = tanE > 96 ? 1 : 0, steps = deepOnly ? 4 : 12;
  // the cloud that brings the snow spreads the moon's light: the harder it snows, the softer the
  // shadows and the flatter the relief, until on a full Flurry little but the prints is left
  const k3 = s.k3;
  const df = k3 <= 0 ? 0 : (k3 * 200) >> 8;
  const FR = s.FR, FG = s.FG, FB = s.FB;
  for (let y = 0; y < H; y++) {
    const r = (y + PAD) * PW + PAD;
    for (let x = 0; x < W; x++) {
      const i = r + x;
      const h = HB[i];
      const sx = HB[i + 1] - HB[i - 1], sy = HB[i + PW] - HB[i - PW];
      let m = (sx * sx + sy * sy) >> 10;
      if (m > 4095) m = 4095;
      let lam = ((((-sx * Lx - sy * Ly) >> 9) + Lz) * INVN[m]) >> 8;
      if (lam < 0) lam = 0;
      lam += ((Lz - lam) * df) >> 8;
      // cast shadow: anything toward the moon standing higher than the moon's line
      const dd = D[y * W + x];
      let sh = 0;
      if (dd !== 0 || !deepOnly) {
        let ex = 0;
        for (let k = 0; k < steps && ex < 64; k++) {
          const e2 = HB[i + OFF[k]] - h - RISE[k];
          if (e2 > ex) ex = e2;
        }
        sh = ex * 2;
        if (sh > 256) sh = 256;
        sh = (sh * (256 - df)) >> 8;
      }
      // a wall turned full to the moon would burn white: ease it in over a soft knee
      // and the moon is a disc, not a point, so a shadow keeps a quarter of it: enough that the far
      // wall of a print still shows inside its own shadow
      let mo = (lam * expo) >> 8;
      if (mo > 176) mo = 176 + ((mo - 176) >> 2);
      mo = (mo * (256 - ((sh * 3) >> 2))) >> 8;
      // the sky fills what the moon does not reach, less of it deep in a print, and in a shadow the
      // moonlit snow round about throws some back, which is why the shadows on snow are blue
      const sky = 256 - (dd > 0 ? (dd > 480 ? 96 : idiv(dd, 5)) : 0);
      let R = (15 * sky + mr * mo + 13 * sh) >> 8, G = (33 * sky + mg * mo + 27 * sh) >> 8, Bc = (77 * sky + mb * mo + 50 * sh) >> 8;
      // a crystal now and then catches the moon
      const p = y * W + x;
      const sk = SPK[p];
      if (sk !== 0 && sh < 64 && dd < 40 && ((sk - 1 - az) & 1023) < 80) { R += 70; G += 70; Bc += 60; }
      FR[p] = R > 255 ? 255 : R; FG[p] = G > 255 ? 255 : G; FB[p] = Bc > 255 ? 255 : Bc;
    }
  }
  // Snow falling hard hangs between the eye and the field like a haze the colour of lit snow, and
  // the flakes nearest the eye go past in front of it as soft two-LED specks lit by the moon.
  const fall = (s.rate * s.squal) >> 8;
  const vl = fall > 240 ? 120 : fall >> 1;
  const m0 = mo0(expo, Lz);
  const HR = ((15 + ((mr * m0) >> 8)) * 7) >> 3, HG = ((33 + ((mg * m0) >> 8)) * 7) >> 3, HB2 = ((77 + ((mb * m0) >> 8)) * 7) >> 3;
  if (vl > 0)
    for (let p = 0; p < NPX; p++) {
      FR[p] += ((HR - FR[p]) * vl) >> 8;
      FG[p] += ((HG - FG[p]) * vl) >> 8;
      FB[p] += ((HB2 - FB[p]) * vl) >> 8;
    }
  let nv = ((((s.k3 + 256) * (s.k3 + 256)) >> 9) * NF * s.squal) >> 17;
  if (nv > NF) nv = NF;
  const fm = m0;
  for (let f = 0; f < nv; f++) {
    const fx = s.fx[f] % (W << 8), fy = s.fy[f] % (H << 8);
    const life = s.fl[f], env = life > 16 ? 256 : life * 16;
    const a = (((s.fz[f] * fm) >> 8) * env) >> 8;
    const x0 = fx >> 8, y0 = fy >> 8, ux = fx & 255, uy = fy & 255;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const x = (x0 + i) % W, y = (y0 + j) % H;
        const wgt = ((i ? ux : 256 - ux) * (j ? uy : 256 - uy)) >> 8;
        const v = (a * wgt) >> 8;
        const p = y * W + x;
        const r = FR[p] + v, g = FG[p] + v, b = FB[p] + v;
        FR[p] = r > 255 ? 255 : r; FG[p] = g > 255 ? 255 : g; FB[p] = b > 255 ? 255 : b;
      }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, FR[p], FG[p], FB[p]);
}

// how bright a flake is: the moon's light on a flat face
function mo0(expo, Lz) { return (Lz * expo) >> 8; }
