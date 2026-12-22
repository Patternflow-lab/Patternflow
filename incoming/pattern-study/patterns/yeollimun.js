// ===== Patternflow pattern =====
// Title:   Yeollimun
// Family:  agateware
// Idea:    Clays of different colours are stacked in one lump and thrown on a wheel, and since clay keeps every drag of the hand, whatever the hands do to the shape they do to the colours too: pulled tall the bands stretch and wind into spirals, spread wide they crowd into rings, so the pattern on the pot is the record of how it was made.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: marbled clay thrown on the wheel (yeollimun ware of Goryeo, neriage in Japan, Staffordshire agateware), original code, pattern round 653
// Round:   653
// ===============================
// @matrix 64x128
// @knobs Throw=-1..1, Clays=0..4, Drag=-1..1, Press=-1..1
//
// Knob 1: Throw. What the hands are after: wide low bowls at -1, jars and vases in the middle, tall
// bottles with thin necks at 1.
// Knob 2: Clays. How many layers of coloured clay are stacked in the lump: two broad ones at 0, five in
// the middle, thirteen thin ones at 4.
// Knob 3: Drag. How far the clay lags behind the wheel under the hand: at -1 the layers stand straight up
// the wall, in the middle they wind once or twice round it, at 1 they are drawn out into rings.
// Knob 4: Press. How the wall is finished: deep finger ridges round the pot at -1, smooth in the middle,
// and at 1 pressed from the rim down into the lobes of a melon.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const M = 128; // rows of clay in the pot, all of one volume; row 0 is the newest, at the foot
const BASE = 111 * 4096; // where the foot stands, Q12 LEDs from the top
const TILT = 58; // how far we look down on it, 256 a right angle's worth: a circle r across is r * TILT / 256 tall
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);

// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023];
// Across the pot, 0 the middle and 128 the edge: how far round that is, and how much it faces us
const ASN = new Int32Array(130), NZ = new Int32Array(130);
for (let i = 0, a = 0; i < 130; i++) {
  const q = i > 128 ? 128 : i;
  while (a < 256 && SIN[a] < q * 128) a++;
  ASN[i] = a;
  NZ[i] = isqrt((16384 - q * q) * 4);
}
// The light on the wall by how it leans (32 leans, level at 16) and by how far across (64 steps):
// the lamp from the left, low bits; the wet shine, next; a cool light from behind on the right, top
const LIT = new Int32Array(32 * 64);
for (let j = 0; j < 32; j++)
  for (let i = 0; i < 64; i++) {
    const q = (i * 2 - 63) * 4, z = isqrt(65536 - q * q), m = (j - 16) * 22, n = isqrt(65536 + m * m);
    const nx = tdiv(q * 256, n), ny = tdiv(-m * 256, n), nz = tdiv(z * 256, n);
    const l = clip((-164 * nx - 74 * ny + 184 * nz) >> 8, 0, 256);
    let g = clip((-112 * nx - 70 * ny + 220 * nz) >> 8, 0, 256);
    for (let k = 0; k < 5; k++) g = (g * g) >> 8;
    const b = clip((236 * nx - 40 * ny - 90 * nz) >> 8, 0, 256);
    LIT[j * 64 + i] = (3 + ((l * 39) >> 8)) | (((g * 30) >> 8) << 8) | (((b * b) >> 10) << 16);
  }

// The wheel seen from where we stand: how bright, 1 its edge; how far round, where slip can lie; and a slant
const WT = 100, WV = new Uint8Array((H - WT) * W), WA = new Int16Array((H - WT) * W), WS = new Uint8Array((H - WT) * W);
for (let y = WT, i = 0; y < H; y++)
  for (let x = 0; x < W; x++, i++) {
    const dx = (x * 2 - 63) * 128, dy = y * 256 - (BASE >> 4), e = tdiv(dy * 256, TILT), d = isqrt(dx * dx + e * e);
    const e2 = tdiv((dy - 640) * 256, TILT);
    WA[i] = -1;
    if (d < 7900) {
      WV[i] = 46 + ((sn((d >> 4) * 5) * 9) >> 14) + clip((((-dx >> 7) + 30) * 3) >> 2, 0, 70);
      if (d > 5600) {
        const q = tdiv(iabs(dx) * 128, d), a = dy < 0 ? 512 - ASN[q] : ASN[q];
        WA[i] = (dx < 0 ? -a : a) + 1024;
        WS[i] = d >> 5;
      }
    } else if (isqrt(dx * dx + e2 * e2) < 7900) WV[i] = 1;
  }

// Clays: in the shade, as they are, in the light
const DYE = [
  [[40, 38, 60], [226, 216, 200], [255, 255, 255]], // porcelain
  [[0, 34, 34], [58, 158, 124], [196, 255, 220]], // celadon
  [[46, 6, 4], [186, 52, 20], [255, 176, 120]], // iron red
  [[4, 4, 14], [26, 30, 56], [130, 150, 200]], // ink
  [[0, 12, 60], [14, 78, 206], [150, 214, 255]], // cobalt
  [[60, 26, 0], [240, 158, 20], [255, 240, 160]], // ochre
  [[62, 6, 14], [242, 74, 62], [255, 200, 170]], // coral
  [[0, 40, 56], [0, 150, 178], [150, 250, 250]], // turquoise
];
const RAMP = new Int32Array(DYE.length * 64);
DYE.forEach((T, k) => {
  for (let i = 0; i < 64; i++) {
    let p = 0;
    for (let h = 0; h < 3; h++) {
      const v = i < 40 ? T[0][h] + tdiv((T[1][h] - T[0][h]) * i, 40) : T[1][h] + tdiv((T[2][h] - T[1][h]) * (i - 40), 23);
      p = (p << 8) | v;
    }
    RAMP[k * 64 + i] = p;
  }
});
// What is stacked with what
const STACK = [
  [0, 1, 3, 0, 2], [0, 4, 0, 7, 3], [0, 6, 7, 0, 3], [3, 0, 2, 3, 5], [0, 1, 5, 0, 7], [4, 0, 2, 0, 5], [0, 3, 6, 0, 2], [7, 0, 3, 0, 4],
];
const LAYERS = [2, 3, 5, 8, 13];
const WIND = [50, 50, 50, 26, 8]; // how much further Drag may wind them, so that thin ones do not run together
const BEND = [700, 420, 260, 150]; // how far the layers may bend, once, twice, three and four times round

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => {
  let r = s.rs;
  r ^= r << 13; r ^= r >>> 17; r ^= r << 5;
  s.rs = r | 0;
  return (r >>> 8) % m;
};

function fresh() {
  return {
    rs: 1, acc: 0, t: 0, init: 0, spin: 0, rate: 0,
    R: new Int32Array(M), S: new Int32Array(M), wet: new Int32Array(M), hq: new Int32Array(M + 1),
    warp: new Int8Array(256 * 128), stack: new Uint8Array(256), head: 0, feed: 0, left: 0, now: 0,
    am: [0, 0, 0, 0], to: [0, 0, 0, 0], ph: [0, 0, 0, 0], dp: [0, 0, 0, 0],
    ht: 0, span: 0, K: 1, form: [0, 0, 0, 0, 0, 0, 0], up: -1, passes: 0, rest: 0, wob: 0, sag: 0,
    k1: 0, k2: 0, k3: 0, k4: 0, o1: 0,
  };
}

// A new row of clay at the foot: which way its layers lie
function lay(s) {
  s.head = (s.head + 1) & 255;
  if (--s.left <= 0) {
    s.left = 90 + rnd(s, 90);
    s.now = (s.now + 1 + rnd(s, STACK.length - 1)) % STACK.length;
  }
  s.stack[s.head] = s.now;
  for (let k = 0; k < 4; k++) {
    s.dp[k] = clip(s.dp[k] + rnd(s, 7) - 3, -14, 14);
    s.ph[k] = (s.ph[k] + s.dp[k]) & 1023;
    if (rnd(s, 24) === 0) s.to[k] = 64 + rnd(s, BEND[k]);
    s.am[k] += (s.to[k] - s.am[k]) >> 4;
  }
  const o = s.head * 128;
  for (let a = 0; a < 128; a++) {
    let v = 0;
    for (let k = 0; k < 4; k++) v += s.am[k] * sn(a * 8 * (k + 1) + s.ph[k]);
    s.warp[o + a] = clip(v >> 18, -127, 127);
  }
}

// What the hands go for next: height, foot, belly and where, neck and where, lip
function choose(s) {
  const r = (a, b) => a + rnd(s, b - a + 1);
  const jar = [r(78, 100), r(12, 18), r(23, 30), r(300, 640), r(8, 16), r(760, 900), 0];
  jar[6] = jar[4] + r(2, 11);
  const bowl = [r(30, 46), r(9, 13), r(20, 25), r(380, 560), r(25, 28), r(760, 860), r(28, 30)];
  const bottle = [r(98, 105), r(10, 15), r(18, 28), r(200, 420), r(4, 6), r(660, 800), r(6, 11)];
  const k = iabs(s.k1), to = s.k1 < 0 ? bowl : bottle;
  for (let i = 0; i < 7; i++) s.form[i] = (jar[i] * (256 - k) + to[i] * k) >> (i === 3 || i === 5 ? 8 : 0);
}
// The radius the hands want at z, 1024 the rim; Q8
function want(s, z) {
  const f = s.form;
  let a = f[1], b = f[2], z0 = 0, z1 = f[3];
  if (z > f[5]) { a = f[4]; b = f[6]; z0 = f[5]; z1 = 1024; }
  else if (z > f[3]) { a = f[2]; b = f[4]; z0 = f[3]; z1 = f[5]; }
  const u = clip(tdiv((z - z0) * 256, z1 - z0), 0, 256), e = (u * u * (768 - 2 * u)) >> 16;
  return a + (((b - a) * e) >> 8);
}

// How tall each row stands, all rows one volume and the wall one thickness: thin where the pot is wide
function settle(s) {
  let sum = 0;
  for (let i = 0; i < M; i++) {
    let v = tdiv(4194304, s.R[i]);
    if (i === 0) v = (v * s.feed) >> 8;
    else if (i === M - 1) v = (v * (256 - s.feed)) >> 8;
    s.hq[i] = v;
    sum += v;
  }
  s.K = tdiv(s.ht * 65536, sum);
}

function tick(s) {
  s.t = (s.t + 1) | 0;
  // the wheel, quicker while the hands are on the clay
  s.rate += ((s.up >= 0 ? 1500 : 900) - s.rate) >> 5;
  s.spin = (s.spin + s.rate) & 0x3ffff; // Q8 of 1024
  s.feed += 15;
  if (s.feed >= 256) {
    s.feed -= 256;
    for (let i = M - 1; i > 0; i--) { s.R[i] = s.R[i - 1]; s.S[i] = s.S[i - 1]; s.wet[i] = s.wet[i - 1]; }
    s.S[0] = 0;
    lay(s);
  }
  settle(s);
  if (s.wob > 0) s.wob -= s.wob > 200 ? 3 : 1;
  if (s.sag > 0) {
    // it goes: the wall sinks into itself
    s.sag--;
    s.ht -= s.ht > 9000 ? s.ht >> 6 : 0;
    let h = 0;
    for (let i = 0; i < M; i++) {
      const z = tdiv((h >> 4) * 1024, s.ht);
      s.R[i] += (6900 - ((iabs(z - 420) * 5) >> 1) - s.R[i]) >> 6;
      h += (s.K * s.hq[i]) >> 12;
    }
    return;
  }
  if (s.up < 0) {
    if (--s.rest <= 0) {
      if (--s.passes < 0) {
        if (s.ht > 80 * 256 && rnd(s, 5) === 0) {
          s.sag = 70; s.wob = 900; s.passes = 0; s.rest = 40;
          return;
        }
        choose(s);
        s.passes = 3;
      }
      s.up = 0;
    }
  } else {
    s.ht += (s.form[0] - s.ht) >> 6;
    s.span += (s.ht - s.span) >> 6;
    s.up += 190;
    let h = 0;
    for (let i = 0; i < M; i++) {
      const y = h >> 4, w = 256 - tdiv(iabs(y - s.up), 15); // fifteen LEDs either side
      if (w > 0) {
        const z = tdiv(y * 1024, s.ht);
        s.R[i] += ((want(s, z) - s.R[i]) * w) >> 13;
        s.S[i] += ((4096 - s.S[i]) * w) >> 14;
        if (w > 200) s.wet[i] = 256;
      }
      h += (s.K * s.hq[i]) >> 12;
    }
    if (s.up > s.ht + 1500) {
      s.up = -1;
      s.rest = s.passes > 0 ? 26 : 120;
    }
  }
  if (!(s.t & 1)) for (let i = 0; i < M; i++) if (s.wet[i] > 60) s.wet[i]--;
}

export function update(dt, input, params) {
  let s = params.st;
  if (!s) s = params.st = fresh();
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const q8 = (v) => Math.floor(v * 256 + 0.5);
  s.k1 = clip(q8(kv[0]), -256, 256);
  s.k2 = clip(q8(kv[1]), 0, 1024);
  s.k3 = clip(q8(kv[2]), -256, 256);
  s.k4 = clip(q8(kv[3]), -256, 256);
  if (!s.init) {
    s.rs = rnd32() | 1;
    s.now = rnd(s, STACK.length);
    for (let k = 0; k < 4; k++) { s.ph[k] = rnd(s, 1024); s.am[k] = s.to[k] = 160; }
    choose(s);
    s.ht = s.span = s.form[0];
    for (let i = 0; i < M; i++) { lay(s); s.R[i] = 5000; }
    for (let j = 0; j < 8; j++) {
      settle(s);
      let h = 0;
      for (let i = 0; i < M; i++) {
        s.R[i] = want(s, tdiv((h >> 4) * 1024, s.ht));
        h += (s.K * s.hq[i]) >> 12;
      }
    }
    for (let i = 0; i < M; i++) { s.S[i] = tdiv(4096 * i, i + 40); s.wet[i] = 200; }
    s.rate = 1200;
    s.passes = 1;
    s.rest = 60;
    s.o1 = s.k1;
    s.init = 1;
  }
  if (iabs(s.k1 - s.o1) > 12) {
    s.o1 = s.k1;
    choose(s);
    s.passes = 2;
    if (s.up < 0) s.rest = 0;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const mix = (a, b, k) => ((((a & 0xff00ff) * (256 - k) + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - k) + (b & 0xff00) * k) >>> 8) & 0xff00);
const add = (c, r, g, b) => (Math.min(255, (c >> 16) + r) << 16) | (Math.min(255, ((c >> 8) & 255) + g) << 8) | Math.min(255, (c & 255) + b);
// By half LEDs from the top: radius Q8, the row of clay, how far it has been turned, how it leans, how wet, middle
const RR = new Int32Array(256), ROW = new Int32Array(256), TW = new Int32Array(256), LE = new Int32Array(256), RL = new Int32Array(256), RG = new Int32Array(256), PH = new Int32Array(256), WE = new Int32Array(256), CX = new Int32Array(256);
// which clay is at row i of the wall, a round it, 1024 to the turn
const clay = (s, i, a) => {
  const m = (s.head - i) & 255, o = m * 128, j = (a >> 3) & 127, w = s.warp[o + j];
  return LUT[(s.stack[m] << 8) | (((a >> 2) + w + (((s.warp[o + ((j + 1) & 127)] - w) * (a & 7)) >> 3)) & 255)];
};
const LUT = new Uint8Array(256 * STACK.length), OUT = new Int32Array(W * H);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  // the stack of clays round the lump
  const N = (s.k2 + 128) >> 8, n = LAYERS[N];
  for (let k = 0; k < STACK.length; k++)
    for (let a = 0; a < 256; a++) {
      const u = a * n, j = u >> 8, f = u & 255;
      // now and then a thin sheet between two layers
      const c = n < 8 && f > 214 && (j & 1) ? 3 : j;
      LUT[k * 256 + a] = STACK[k][c % 5];
    }
  // the wall from the foot up
  const drag = ((s.k3 < 0 ? 104 - ((-s.k3 * 104) >> 8) : 104 + ((s.k3 * WIND[N]) >> 6)) * (s.span >> 4)) >> 9;
  const ridge = s.k4 < 0 ? -s.k4 : 0, lobe = s.k4 > 40 ? s.k4 - 40 : 0;
  const spin = s.spin >> 8;
  let h = 0, tw = 0, last = 255;
  for (let i = 0; i < M; i++) {
    const y1 = (BASE - h) >> 11;
    h += (s.K * s.hq[i]) >> 12;
    const y0 = (BASE - h) >> 11;
    tw += (s.S[i] * drag) >> 12; // Q4
    let r = s.R[i];
    if (s.up >= 0) {
      const d = (h >> 4) - s.up, a = iabs(d);
      if (a < 900) r -= ((900 - a) * 5) >> 3;
      const b = iabs(d - 1100);
      if (b < 1000) r += ((1000 - b) * 3) >> 3;
    }
    for (let y = y1; y >= y0 && y >= 0; y--) if (y < 256) {
      const f = (y * 73 + 4096) & 1023, t = tw >> 4;
      RR[y] = r; ROW[y] = i; TW[y] = t; WE[y] = s.wet[i]; PH[y] = f;
      RL[y] = r; RG[y] = r;
      if (ridge) {
        RL[y] += (sn(f + spin - 256) * ridge * 3) >> 15;
        RG[y] += (sn(f + spin + 256) * ridge * 3) >> 15;
      }
      if (lobe) {
        RL[y] -= ((16384 - sn((spin - 256 - t) * 8)) * lobe) >> 15;
        RG[y] -= ((16384 - sn((spin + 256 - t) * 8)) * lobe) >> 15;
      }
      CX[y] = 8064 + ((sn((s.spin >> 8) + (h >> 10)) * (((s.wob + 30) * (h >> 12)) >> 6)) >> 14);
      last = y;
    }
  }
  const foot = BASE >> 11, rim = last;
  for (let y = foot + 1; y < 256; y++) { RR[y] = RR[foot]; RL[y] = RL[foot]; RG[y] = RG[foot]; PH[y] = PH[foot]; ROW[y] = 0; TW[y] = 0; WE[y] = WE[foot]; CX[y] = CX[foot]; }
  for (let y = rim; y <= foot; y++) LE[y] = clip(16 + tdiv((RR[Math.min(y + 3, foot)] - RR[Math.max(y - 3, rim)]) * 12, 768), 0, 31);
  for (let y = foot + 1; y < 256; y++) LE[y] = LE[foot];
  // the room, and the pot's shadow on its wall
  for (let y = 0, p = 0; y < H; y++) {
    const j = clip(y * 2 - 8, 0, 255), sh = j >= rim && j <= foot ? RR[j] : 0, sx = CX[clip(j, rim, foot)] + 3300;
    for (let x = 0; x < W; x++, p++) {
      const dx = x - 18, dy = y - 46;
      let g = clip(256 - ((dx * dx * 3 + dy * dy) >> 5), 50, 256);
      if (sh) {
        const d = clip((sh - iabs(x * 256 - sx) + 700) >> 3, 0, 150);
        g = (g * (256 - d)) >> 8;
      }
      OUT[p] = (((50 * g) >> 8) << 16) | (((36 * g) >> 8) << 8) | ((84 * g) >> 8);
    }
  }
  // the wheel, and the slip that rides round on it
  for (let y = WT, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      const w = WV[i];
      if (!w) continue;
      let v = w;
      if (w > 1 && WA[i] >= 0) {
        const a = WA[i] + spin;
        if (sn(a * 2 + WS[i]) + sn(a * 3 + 300) > 21000) v += 60;
      }
      OUT[y * W + x] = w === 1 ? 0x1c1a2c : (v << 16) | (v << 8) | (v + 18);
    }
  // the pot
  const rt = RR[rim], ct = CX[rim], wall = clip(tdiv(9300000, s.K), 400, 1700), ri = rt - wall;
  const y0 = (rim >> 1) - ((rt * TILT) >> 16) - 1, y1 = (foot >> 1) + ((RR[foot] * TILT) >> 16) + 1;
  for (let y = Math.max(y0, 0); y <= y1 && y < H; y++) {
    const j = y * 2, inside = j >= rim, r = inside ? RR[j] : rt, cx = inside ? CX[j] : ct;
    const inv = tdiv(8388608, r), rl = inside ? RL[j] : rt, rg = inside ? RG[j] : rt;
    for (let x = Math.max(0, (cx - rl) >> 8); x < W && x * 256 <= cx + rg + 256; x++) {
      const dx = x * 256 - cx, ax = iabs(dx), cov = (dx < 0 ? rl : rg) - ax + 128;
      if (cov <= 0) continue;
      const p = y * W + x, q = Math.min((ax * inv) >> 16, 128);
      const Y = j - ((((r * NZ[q]) >> 8) * TILT) >> 15); // where on the wall
      let c = -1;
      if (inside && Y >= rim) {
        if (Y > foot) continue;
        const a = (dx < 0 ? -ASN[q] : ASN[q]) + spin - TW[Y] + 8192;
        let f = Math.min((dx < 0 ? 128 - q : 128 + q) >> 2, 63);
        let e = LE[Y], dim = 256;
        if (lobe) {
          f = clip(f + ((sn(a * 8 + 256) * lobe) >> 18), 0, 63);
          dim = 256 - (((16384 - sn(a * 8)) * lobe) >> 16);
        }
        if (ridge) {
          const g = PH[Y] + a + TW[Y];
          e = clip(e + ((sn(g + 256) * ridge) >> 19), 0, 31);
          dim = 256 - (((16384 - sn(g)) * ridge) >> 16);
        }
        const l = LIT[e * 64 + f], v = clip((((l & 255) * dim) >> 8) + ((((l >> 8) & 255) * WE[Y]) >> 8), 0, 63);
        // two looks half a LED apart, so an edge between clays is not a stair
        const k = clay(s, ROW[Y], a + 3), k2 = clay(s, ROW[Math.min(Y + 1, foot)], a - 3);
        c = RAMP[k * 64 + v];
        if (k !== k2) c = mix(c, RAMP[k2 * 64 + v], 128);
        const b = l >> 16;
        if (b) c = add(c, b >> 1, b, b * 2);
      } else {
        // the rim, and the far wall seen through the mouth
        const dy = y * 256 - rim * 128, ey = tdiv(dy * 256, TILT), d = isqrt(dx * dx + ey * ey);
        if (d > rt + 128) continue;
        const back = dy < 0, qq = clip(tdiv(ax * 128, Math.max(d, 1)), 0, 128);
        let a = back ? 512 - ASN[qq] : ASN[qq];
        a = (dx < 0 ? -a : a) + spin + 8192;
        if (d >= ri) {
          a -= TW[rim];
          c = RAMP[clay(s, ROW[rim], a) * 64 + 50];
        } else {
          const qi = clip(tdiv(ax * 128, ri), 0, 128);
          const D = clip(j + ((((ri * NZ[qi]) >> 8) * TILT) >> 15), rim, foot), deep = D - rim;
          let b = 512 - ASN[qi];
          b = (dx < 0 ? -b : b) + spin - TW[D] + 8192;
          c = RAMP[clay(s, ROW[D], b) * 64 + clip(24 + (dx >> 8) - deep, 0, 40)];
        }
      }
      OUT[p] = cov >= 256 ? c : mix(OUT[p], c, cov);
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, OUT[p] >> 16, (OUT[p] >> 8) & 255, OUT[p] & 255);
}
