// ===== Patternflow pattern =====
// Title:   Light Sticks
// Family:  lightsticks
// Idea:    Light sticks are bent until the glass vial inside cracks and tossed one after another on a dark table, and each lights only where its two liquids have met, the glow creeping out from every crack along the tube and then fading on a long tail, so the pile is always a few new sticks blazing over a bed of older ones in every dye, dimmer the longer they have lain.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: peroxyoxalate chemiluminescence, the light of the light stick (American Cyanamid, 1960s, from memory); original, pattern round 511; every stick is a tube that lights where the vial's liquid has spread from its cracks, the spread a front that grows with the square root of time, and its light falls as two exponentials, a quick one and a slow tail, whose time the catalyst sets
// Round:   511
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Sticks=0..4, Cracks=-1..1, Catalyst=-1..1
//
// Knob 1: Bend. Whether the hand keeps them straight or closes them into bracelets. At -1 every one is a straight stick; at the opening one in four is a bracelet; at 1 every one is closed into a ring.
// Knob 2: Sticks. How many lie on the table: three at 0, twelve at the opening, thirty-two at 4. When there are more, the oldest is picked up.
// Knob 3: Cracks. How the vial breaks. At -1 it cracks once near one end and the glow creeps the length of the tube in two or three minutes, so every stick on the table is lit at one end and faint at the other; at the opening it cracks in two places and a stick is lit end to end in about fifteen seconds, a bracelet in about a minute; at 1 it shatters in six and the light joins up in three or four seconds.
// Knob 4: Catalyst. How fast the dye burns. At -1 a stick burns at a little over half strength and takes seven minutes to fall to half of that, so every stick on the table glows alike; at the opening a fresh one is bright and halves in about forty seconds; at 1 it blazes and halves in five, so the table is dark but for the newest two or three.
//
// The table. A stick is cracked and tossed every two and a half to five and a half seconds, and every minute and a half to three minutes a handful of three to five cracked together lands in a bundle. The hand tosses where the table has room, the farthest of four places from the middles of the sticks already lying there. Each crack bursts in the dye's own colour for a third of a second, the glow creeps from it as the square root of time, and the stretch of tube it has not reached yet carries a sixth of the light along the plastic. When the table holds more than the knob asks, the oldest is picked up and goes dark in 0.6 s. The panel opens on five minutes of table with the next stick about to crack.

const W = 64;
const H = 128;
const NI = 40; // sticks at most, a handful over the most the knob asks for
const HALO = 80; // how far a stick's light reaches on the table, 1/16 LED (5 LEDs)
const HALO2 = HALO * HALO;
const NF = 401;
// the unlit stretch of a tube still carries a little of its light along the
// plastic, Q8 of the lit part
const BODY = 40;
// the dyes, Q8, and how bright each burns, Q8
const COL = [60, 255, 40, 220, 255, 40, 255, 130, 16, 255, 50, 150, 160, 60, 255, 40, 110, 255, 255, 36, 30, 50, 255, 190];
const EFF = [256, 240, 210, 190, 150, 150, 150, 220];
// green comes most often, as in a shop's mixed pack
const PICK = [0, 0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 0, 3, 2, 1, 5];
// sticks on the table at Sticks 0 .. 4
const NTAB = [3, 6, 12, 20, 32, 32];
// the slow time of the dye, ms, at Catalyst -1, -0.75 ... 1
const TAU = [900000, 524600, 305700, 178200, 103900, 60540, 35290, 20570, 12000];
// how bright a fresh stick burns, Q8, at Catalyst -1, 0, 1
const IB = [150, 190, 256];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a stick's light on the table by squared distance to its tube, 1/16 LED^2 a
// step: the tube 1.2 LEDs across, then a halo out to 5 LEDs, Q8
const FALL = new Int32Array(NF);
for (let i = 0; i < NF; i++) {
  let f;
  if (i <= 12) f = 256;
  else if (i <= 24) f = 256 - Math.floor(((i - 12) * 136) / 12);
  else {
    f = Math.floor((120 * 64) / (40 + i)) - Math.floor((17 * (i - 24)) / 376);
    if (f < 0) f = 0;
  }
  FALL[i] = f;
}
// the light's fall over a dye's life, 256 steps over six slow times: a quick
// exponential and a slow tail, Q12, by repeated integer products
const DEC = new Int32Array(257);
{
  let a = 10066330; // 0.6 in Q24
  let b = 6710886; // 0.4 in Q24
  for (let j = 0; j <= 256; j++) {
    DEC[j] = (a + b) >> 12;
    a = Math.floor((a * 57471) / 65536); // e^(-6/128) a step
    b = Math.floor((b * 64018) / 65536); // e^(-6/256)
  }
}
// arc along a ring from a crack against the squared chord, both as fractions
// of the half turn and of the diameter squared, Q8
const ARC = new Int32Array(257);
{
  let q0 = 0;
  for (let k = 0; k <= 512; k += 2) {
    const q = ((16384 - SIN[(k + 256) & 1023]) * 256) >> 15;
    for (let q1 = q0; q1 <= q && q1 <= 256; q1++) ARC[q1] = k >> 1;
    q0 = q + 1;
  }
  for (let q1 = q0; q1 <= 256; q1++) ARC[q1] = 256;
}
// the eye's response to the summed light, Q? -> 0..255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const x = i * 8;
  const v = Math.floor((280 * x) / (x + 1200));
  TM[i] = v > 255 ? 255 : v;
}

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    on: new Uint8Array(NI),
    kind: new Uint8Array(NI), // 0 a stick, 1 a bracelet
    col: new Uint8Array(NI),
    cx: new Int32Array(NI), // middle, 1/16 LED
    cy: new Int32Array(NI),
    ang: new Int32Array(NI), // 1024 a turn
    len: new Int32Array(NI), // a stick's length or a bracelet's radius, 1/16 LED
    age: new Int32Array(NI), // ms since it was cracked
    out: new Int32Array(NI), // ms left of being picked up, 0 if it stays
    ib: new Int32Array(NI), // how bright it burns, Q8, and its slow time
    tau: new Int32Array(NI),
    nc: new Uint8Array(NI),
    cr: new Int32Array(NI * 6), // the cracks: along a stick, Q8 of its length; round a bracelet, 1024 a turn
    next: 2000,
    px: 0, // where place() chose, 1/16 LED
    py: 0,
    hand: 120000,
    R: new Uint16Array(W * H),
    G: new Uint16Array(W * H),
    B: new Uint16Array(W * H),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.hand = 90000 + (rnd() % 110000);
  st.built = true;
}

function interp(tab, q, segs) {
  // q from 0 to segs << 12
  let seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

// a new stick, cracked and dropped at x, y (1/16 LED) at angle a
function crack(st, x, y, a) {
  let i = -1;
  for (let k = 0; k < NI; k++)
    if (!st.on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  // one in four a bracelet at the opening: the share is ((Bend + 1) / 2)^2
  const u = (st.k1s + 4096) >> 1; // 0 .. 4096
  const p = (u * u) >> 12;
  const ring = (rnd() & 4095) < p ? 1 : 0;
  st.on[i] = 1;
  st.kind[i] = ring;
  st.col[i] = PICK[rnd() & 15];
  st.cx[i] = x;
  st.cy[i] = y;
  st.ang[i] = a & 1023;
  st.len[i] = ring ? 104 + (rnd() % 49) : 320 + (rnd() % 161);
  st.age[i] = 0;
  st.out[i] = 0;
  const k4 = st.k4s;
  st.ib[i] = k4 < 0 ? IB[1] + (((IB[1] - IB[0]) * k4) >> 12) : IB[1] + (((IB[2] - IB[1]) * k4) >> 12);
  st.tau[i] = interp(TAU, (k4 + 4096) * 4, 8);
  // cracks: one at -1, two at the opening, six at 1
  const v = st.k3s + 4096; // 0 .. 8192
  let n = 1 + ((((v * v) >> 12) * 5) >> 14);
  if (n > 6) n = 6;
  st.nc[i] = n;
  if (ring) {
    // a bracelet's cracks spread round it from wherever the hand began
    const base = rnd() & 1023;
    for (let k = 0; k < n; k++) st.cr[i * 6 + k] = (base + (((k * 1024) / n) | 0) + (rnd() % 97) - 48) & 1023;
  } else if (n === 1) st.cr[i * 6] = rnd() & 1 ? 8 : 248;
  else for (let k = 0; k < n; k++) st.cr[i * 6 + k] = ((((2 * k + 1) * 256) / (2 * n)) | 0) + (rnd() % 41) - 20;
}

// the hand tosses where the table has room: of four places, the one farthest
// from the middle of any stick already lying there, mx and my LEDs in from
// the edges
function place(st, mx, my) {
  let bx = 0;
  let by = 0;
  let bd = -1;
  for (let t = 0; t < 4; t++) {
    let x = (mx + (rnd() % (W - 2 * mx))) * 16;
    x += rnd() & 15;
    let y = (my + (rnd() % (H - 2 * my))) * 16;
    y += rnd() & 15;
    let d = 1 << 30;
    for (let i = 0; i < NI; i++) {
      if (!st.on[i] || st.out[i] > 0) continue;
      const dx = st.cx[i] - x;
      const dy = st.cy[i] - y;
      const e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  st.px = bx;
  st.py = by;
}

function toss(st) {
  place(st, 6, 6);
  const a = rnd() & 1023;
  crack(st, st.px, st.py, a);
}

// a handful cracked together and dropped in a bundle
function handful(st) {
  const n = 3 + (rnd() % 3);
  place(st, 14, 16);
  const x = st.px;
  const y = st.py;
  const a = rnd() & 1023;
  for (let k = 0; k < n; k++) {
    const o = (k - (n >> 1)) * 40;
    const jx = (rnd() % 17) - 8;
    const jy = (rnd() % 17) - 8;
    const ja = (rnd() % 41) - 20;
    crack(st, x + ((o * SIN[(a + 512) & 1023]) >> 14) + jx, y + ((o * SIN[(a + 256) & 1023]) >> 14) + jy, a + ja);
  }
}

function step(st, ms) {
  // how many the knob keeps on the table
  const nk = interp(NTAB, st.k2s, 5);
  let count = 0;
  for (let i = 0; i < NI; i++) {
    if (!st.on[i]) continue;
    if (st.age[i] < 4000000) st.age[i] += ms;
    if (st.out[i] > 0) {
      st.out[i] -= ms;
      if (st.out[i] <= 0) st.on[i] = 0;
      continue;
    }
    count++;
  }
  // the oldest is picked up while there are too many
  while (count > nk) {
    let o = -1;
    let oa = -1;
    for (let i = 0; i < NI; i++)
      if (st.on[i] && st.out[i] === 0 && st.age[i] > oa) {
        oa = st.age[i];
        o = i;
      }
    if (o < 0) break;
    st.out[o] = 600;
    count--;
  }
  st.next -= ms;
  if (st.next <= 0) {
    st.next = 2500 + (rnd() % 3000);
    toss(st);
  }
  st.hand -= ms;
  if (st.hand <= 0) {
    st.hand = 90000 + (rnd() % 110000);
    handful(st);
  }
}

// the table as it stood when the panel came on: five minutes of sticks, and
// the next about to crack
function prefill(st) {
  for (let k = 0; k < 3000; k++) step(st, 100);
  st.next = 1200;
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

// how bright stick i burns now, Q12
function bright(st, i) {
  const age = st.age[i];
  let j = ((age * 256) / (6 * st.tau[i])) | 0;
  if (j > 256) j = 256;
  let v = (((st.ib[i] * EFF[st.col[i]]) >> 8) * DEC[j]) >> 8;
  if (age < 300) v = (v * (77 + ((age * 179) / 300 | 0))) >> 8;
  if (st.out[i] > 0) v = (v * st.out[i]) / 600 | 0;
  return v;
}

// how far the glow has crept from a crack, 1/16 LED: 2 LEDs in the first
// second, then as the square root of time
function front(age) {
  const f = (1036 * isqrt(age)) >> 10;
  return f > 8000 ? 8000 : f;
}

function addLight(st, p, a, c) {
  let v = st.R[p] + ((COL[c * 3] * a) >> 8);
  st.R[p] = v > 65535 ? 65535 : v;
  v = st.G[p] + ((COL[c * 3 + 1] * a) >> 8);
  st.G[p] = v > 65535 ? 65535 : v;
  v = st.B[p] + ((COL[c * 3 + 2] * a) >> 8);
  st.B[p] = v > 65535 ? 65535 : v;
}

function drawStick(st, i, I, F) {
  const half = st.len[i] >> 1;
  const a = st.ang[i];
  const ux = SIN[(a + 256) & 1023];
  const uy = SIN[a];
  const ax = st.cx[i] - ((ux * half) >> 14);
  const ay = st.cy[i] - ((uy * half) >> 14);
  const bx = st.cx[i] + ((ux * half) >> 14);
  const by = st.cy[i] + ((uy * half) >> 14);
  const L = half * 2;
  const c = st.col[i];
  const n = st.nc[i];
  const o = i * 6;
  // the widest stretch of tube any point has to wait for: once the glow has
  // crept that far from every crack the stick is lit end to end
  let gap = (st.cr[o] * L) >> 8;
  for (let k = 1; k < n; k++) {
    const g = ((((st.cr[o + k] - st.cr[o + k - 1]) * L) >> 8) + 1) >> 1;
    if (g > gap) gap = g;
  }
  const g = L - ((st.cr[o + n - 1] * L) >> 8);
  if (g > gap) gap = g;
  const full = F - gap >= 24;
  let x0 = ((ax < bx ? ax : bx) - HALO) >> 4;
  let x1 = ((ax > bx ? ax : bx) + HALO) >> 4;
  let y0 = ((ay < by ? ay : by) - HALO) >> 4;
  let y1 = ((ay > by ? ay : by) + HALO) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const py = (y << 4) + 8 - ay;
    // the columns of this row the halo can reach, with one to spare
    let xa = x0;
    let xb = x1;
    if (uy > 2048 || uy < -2048) {
      const c0 = py * ux;
      let pa = ((c0 - HALO * 16384) / uy) | 0;
      let pb = ((c0 + HALO * 16384) / uy) | 0;
      if (pa > pb) {
        const t = pa;
        pa = pb;
        pb = t;
      }
      const xa1 = ((pa + ax - 8) >> 4) - 1;
      const xb1 = ((pb + ax - 8) >> 4) + 1;
      if (xa1 > xa) xa = xa1;
      if (xb1 < xb) xb = xb1;
    }
    for (let x = xa; x <= xb; x++) {
      const px = (x << 4) + 8 - ax;
      const perp = (py * ux - px * uy) >> 14;
      if (perp >= HALO || perp <= -HALO) continue;
      const along = (px * ux + py * uy) >> 14;
      const e = along < 0 ? along : along > L ? along - L : 0;
      const d2 = e * e + perp * perp;
      if (d2 >= HALO2) continue;
      let m = 256;
      if (!full) {
        const ac = along < 0 ? 0 : along > L ? L : along;
        let dm = 1 << 20;
        for (let k = 0; k < n; k++) {
          let d = ac - ((st.cr[o + k] * L) >> 8);
          if (d < 0) d = -d;
          if (d < dm) dm = d;
        }
        m = (F - dm) * 8 + 128;
        if (m < BODY) m = BODY;
        if (m > 256) m = 256;
      }
      const l = (((I * FALL[d2 >> 4]) >> 8) * m) >> 8;
      addLight(st, y * W + x, l, c);
    }
  }
}

function drawRing(st, i, I, F) {
  const R = st.len[i];
  const R2 = R * R;
  const inv2R = (65536 / (2 * R)) | 0;
  const inv4R2 = (16777216 / (4 * R2)) | 0;
  const halfTurn = (R * 804) >> 8; // pi R
  const cx = st.cx[i];
  const cy = st.cy[i];
  const c = st.col[i];
  const n = st.nc[i];
  const o = i * 6;
  // the cracks' places on the ring, 1/16 LED from its middle
  // a bracelet's cracks lie within a twelfth of a turn of evenly spaced
  const full = F - ((((1024 / n) | 0) + 96) * halfTurn >> 10) >= 24;
  const kx = [0, 0, 0, 0, 0, 0];
  const ky = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < n; k++) {
    const t = st.cr[o + k];
    kx[k] = (R * SIN[(t + 256) & 1023]) >> 14;
    ky[k] = (R * SIN[t]) >> 14;
  }
  let x0 = (cx - R - HALO) >> 4;
  let x1 = (cx + R + HALO) >> 4;
  let y0 = (cy - R - HALO) >> 4;
  let y1 = (cy + R + HALO) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const py = (y << 4) + 8 - cy;
    for (let x = x0; x <= x1; x++) {
      const px = (x << 4) + 8 - cx;
      const r2 = px * px + py * py;
      const e = ((r2 - R2) * inv2R) >> 16;
      if (e >= HALO || e <= -HALO) continue;
      const d2 = e * e;
      let m = 256;
      if (!full) {
        let dm = 1 << 20;
        for (let k = 0; k < n; k++) {
          const qx = px - kx[k];
          const qy = py - ky[k];
          let q = ((qx * qx + qy * qy) * inv4R2) >> 16;
          if (q > 256) q = 256;
          const d = (ARC[q] * halfTurn) >> 8;
          if (d < dm) dm = d;
        }
        m = (F - dm) * 8 + 128;
        if (m < BODY) m = BODY;
        if (m > 256) m = 256;
      }
      const l = (((I * FALL[d2 >> 4]) >> 8) * m) >> 8;
      addLight(st, y * W + x, l, c);
    }
  }
}

// the burst of the dye's own colour where the vial cracks, gone in a third of
// a second
function flash(st, i) {
  const age = st.age[i];
  const f = ((330 - age) * 3000) / 330 | 0;
  const n = st.nc[i];
  const o = i * 6;
  const c = st.col[i];
  for (let k = 0; k < n; k++) {
    let x, y;
    if (st.kind[i]) {
      const t = st.cr[o + k];
      x = st.cx[i] + ((st.len[i] * SIN[(t + 256) & 1023]) >> 14);
      y = st.cy[i] + ((st.len[i] * SIN[t]) >> 14);
    } else {
      const half = st.len[i] >> 1;
      const s = ((st.cr[o + k] * half * 2) >> 8) - half;
      x = st.cx[i] + ((SIN[(st.ang[i] + 256) & 1023] * s) >> 14);
      y = st.cy[i] + ((SIN[st.ang[i]] * s) >> 14);
    }
    const x0 = (x - 48) >> 4;
    const y0 = (y - 48) >> 4;
    for (let py = y0 < 0 ? 0 : y0; py <= (y + 48) >> 4 && py < H; py++) {
      const dy = (py << 4) + 8 - y;
      for (let px = x0 < 0 ? 0 : x0; px <= (x + 48) >> 4 && px < W; px++) {
        const dx = (px << 4) + 8 - x;
        let j = ((dx * dx + dy * dy) >> 4) * 3;
        if (j >= NF) continue;
        addLight(st, py * W + px, (f * FALL[j]) >> 8, c);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  st.R.fill(0);
  st.G.fill(0);
  st.B.fill(0);
  for (let i = 0; i < NI; i++) {
    if (!st.on[i]) continue;
    const I = bright(st, i);
    // too dim to show on the panel
    if (I < 80) continue;
    const F = front(st.age[i]);
    if (st.kind[i]) drawRing(st, i, I, F);
    else drawStick(st, i, I, F);
    if (st.age[i] < 330) flash(st, i);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const r = st.R[p];
      const g = st.G[p];
      const b = st.B[p];
      if ((r | g | b) === 0) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      // a bright dye washes towards white, as a photograph of one does
      let ri = (r + ((g + b) >> 4)) >> 3;
      let gi = (g + ((r + b) >> 4)) >> 3;
      let bi = (b + ((r + g) >> 4)) >> 3;
      if (ri > 1023) ri = 1023;
      if (gi > 1023) gi = 1023;
      if (bi > 1023) bi = 1023;
      display.setPixel(x, y, TM[ri], TM[gi], TM[bi]);
    }
  }
}
