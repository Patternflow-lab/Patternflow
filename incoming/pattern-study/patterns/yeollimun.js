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
// Knob 1: Throw. What the hands are after: wide low bowls at -1, where we stand over the wheel and look down
// into them, jars and vases in the middle, tall bottles with thin necks at 1.
// Knob 2: Clays. How many layers of coloured clay are stacked in the lump: two broad ones at 0, five in
// the middle, thirteen thin ones at 4.
// Knob 3: Drag. How far the clay lags behind the wheel under the hand: at -1 the layers stand straight up
// the wall, in the middle they wind once or twice round it, at 1 they are drawn out into rings.
// Knob 4: Press. How the wall is finished: deep finger ridges round the pot at -1, smooth in the middle,
// and at 1 creased from the rim down into the lobes of a melon, which wind round with the clay.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const M = 128; // rows of clay in the pot, all of one volume; row 0 is the newest, at the foot
const BASE = 111 * 4096; // where the foot stands, Q12 LEDs from the top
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
// Across the pot from its left edge at 80 to its right at 336, and as far again past them as a ridge stands out:
// how far round that is, 1024 to the turn; how much it faces us, 256 square on; which step of the light
const ASN = new Int32Array(417), NZ = new Int32Array(417), ACR = new Int32Array(417);
for (let i = 0, a = 0; i < 209; i++) {
  const q = i > 128 ? 128 : i;
  while (a < 256 && SIN[a] < q * 128) a++;
  ASN[208 + i] = a;
  ASN[208 - i] = -a;
  NZ[208 + i] = NZ[208 - i] = isqrt((16384 - q * q) * 4);
  ACR[208 + i] = Math.min((128 + q) >> 2, 63);
  ACR[208 - i] = (128 - q) >> 2;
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
    LIT[j * 64 + i] = (3 + ((l * 39) >> 8)) | (((g * 30) >> 8) << 8) | (((b * b) >> 11) << 16);
  }

// The wheel from right above: how bright; how far round, where slip can lie; how far out; and how far it reaches up
// and down in each column
const WV = new Uint8Array(64 * W), WA = new Int16Array(64 * W), WS = new Uint8Array(64 * W), WR = new Int32Array(W);
for (let x = 0; x < W; x++) WR[x] = isqrt(7900 * 7900 - (x * 2 - 63) * (x * 2 - 63) * 16384);
for (let y = 0, i = 0; y < 64; y++)
  for (let x = 0; x < W; x++, i++) {
    const dx = (x * 2 - 63) * 128, dy = (y * 2 - 63) * 128, d = isqrt(dx * dx + dy * dy);
    WA[i] = -1;
    WV[i] = 46 + ((sn((d >> 4) * 5) * 9) >> 14) + clip((((-dx >> 7) + 30) * 3) >> 2, 0, 70);
    WS[i] = Math.min(d >> 5, 255);
    if (d > 5600) {
      const a = ASN[tdiv(dx * 128, d) + 208];
      WA[i] = (dy < 0 ? 512 - a : a) + 1024;
    }
  }

// The room behind, by how much light it has
const ROOM = new Uint8Array(W * H);
for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) ROOM[p] = clip(256 - (((x - 18) * (x - 18) * 3 + (y - 46) * (y - 46)) >> 5), 50, 255);

// Clays: in the shade, as they are, in the light
const DYE = [
  [[40, 38, 60], [226, 216, 200], [255, 255, 255]], // porcelain
  [[0, 34, 34], [58, 158, 124], [196, 255, 220]], // celadon
  [[46, 6, 4], [186, 52, 20], [255, 176, 120]], // iron red
  [[12, 12, 34], [37, 40, 78], [160, 178, 236]], // ink
  [[0, 12, 60], [14, 78, 206], [150, 214, 255]], // cobalt
  [[60, 26, 0], [240, 158, 20], [255, 240, 160]], // ochre
  [[62, 6, 14], [242, 74, 62], [255, 200, 170]], // coral
  [[0, 40, 56], [0, 150, 178], [150, 250, 250]], // turquoise
];
const RAMP = new Int32Array(80 * 8); // by light, 63 and up the brightest, and by clay
DYE.forEach((T, k) => {
  for (let j = 0; j < 80; j++) {
    const i = Math.min(j, 63);
    let p = 0;
    for (let h = 0; h < 3; h++) {
      const v = i < 40 ? T[0][h] + tdiv((T[1][h] - T[0][h]) * i, 40) : T[1][h] + tdiv((T[2][h] - T[1][h]) * (i - 40), 23);
      p = (p << 8) | v;
    }
    RAMP[j * 8 + k] = p;
  }
});
// What is stacked with what
const STACK = [
  [0, 1, 3, 0, 2], [0, 4, 0, 7, 3], [0, 6, 7, 0, 3], [3, 0, 2, 3, 5], [0, 1, 5, 0, 7], [4, 0, 2, 0, 5], [0, 3, 6, 0, 2], [7, 0, 3, 0, 4],
];
const LAYERS = [2, 3, 5, 8, 13];
const WIND = [64, 64, 64, 32, 10]; // how much further Drag may wind them, so that thin ones do not run together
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
    warp: new Uint8Array(M * 256), stack: new Uint8Array(M), head: 0, feed: 0, left: 0, now: 0,
    am: [0, 0, 0, 0], to: [0, 0, 0, 0], ph: [0, 0, 0, 0], dp: [0, 0, 0, 0],
    ht: 0, span: 0, K: 1, form: [0, 0, 0, 0, 0, 0, 0], up: -1, passes: 0, rest: 0, wob: 0, sag: 0, tilt: 0,
    k1: 0, k2: 0, k3: 0, k4: 0, o1: 0,
  };
}

// A new row of clay at the foot: which way its layers lie
function lay(s) {
  s.head = (s.head + 1) & (M - 1);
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
  const o = s.head * 256;
  for (let a = 0; a < 256; a++) {
    let v = 0;
    for (let k = 0; k < 4; k++) v += s.am[k] * sn(a * 4 * (k + 1) + s.ph[k]);
    s.warp[o + a] = a + (v >> 18);
  }
}

// What the hands go for next: height, foot, belly and where, neck and where, lip
function choose(s) {
  const r = (a, b) => a + rnd(s, b - a + 1);
  const jar = [r(78, 100), r(12, 18), r(23, 30), r(300, 640), r(8, 16), r(760, 900), 0];
  jar[6] = jar[4] + r(2, 11);
  const bowl = [r(26, 42), r(9, 13), r(20, 25), r(380, 560), r(25, 28), r(760, 860), r(28, 30)];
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

// How far down we look on it, Q4: into a bowl, at a bottle
const eye = (s) => 992 - (s.k1 < 0 ? (s.k1 * 2240) >> 8 : (s.k1 * 160) >> 8);

function tick(s) {
  s.t = (s.t + 1) | 0;
  // the wheel, quicker while the hands are on the clay
  s.rate += ((s.up >= 0 ? 1500 : 900) - s.rate) >> 5;
  s.spin = (s.spin + s.rate) & 0x3ffff; // Q8 of 1024
  s.tilt += (eye(s) - s.tilt) >> 5;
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
    s.tilt = eye(s);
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
const half = (a, b) => (((a ^ b) & 0xfefefe) >> 1) + (a & b);
const cols = () => new Int32Array(256);
// The wall by half LEDs from the top: radius Q8, 128 LEDs over it, and as we look down on it; the same at the left edge
// and the right; middle; row of clay, how far round it has come; finger ridge, how it leans, how wet
const RR = cols(), INV = cols(), RT = cols(), RL = cols(), RG = cols(), CX = cols(), ROW = cols(), AT = cols(), PH = cols(), LE = cols(), WE = cols();
// The inside by rings from the rim down and in to the middle of the floor: how far down the panel, Q8, and the like
const IY = cols(), IR = cols(), II = cols(), IT = cols(), IX = cols(), IO = cols(), IA = cols(), IE = cols(), ID = cols(), IP = cols();
// By rows of the panel: the pot's shadow
const WU = new Int32Array(H), SH = new Int32Array(H), SX = new Int32Array(H), SD = new Int32Array(H);
const LUT = new Uint8Array(256 * STACK.length), LEAN = new Int32Array(256), DIM = new Int32Array(256), SWELL = new Int32Array(256).fill(256), COL = new Int32Array(H), COV = new Int32Array(H);
// which clay is in a row, a round it, 1024 to the turn
const clay = (s, row, a) => {
  const m = (s.head - row) & (M - 1);
  return LUT[s.stack[m] * 256 + s.warp[m * 256 + ((a >> 2) & 255)]];
};
// The clay round row i in light v, looked up twice half a LED apart, so that an edge between clays is not a stair
const look = (s, i, a, j, b, v) => half(RAMP[clay(s, i, a + 3) + v * 8], RAMP[clay(s, j, b - 3) + v * 8]);

// The pot on the panel
let ridge = 0, lobe = 0, spin = 0, rim = 0, foot = 0;
// The wall at y, or half a LED above it, q across it
function wallAt(s, y, q, above) {
  const Y = above ? Math.max(y - 1, rim) : Math.min(y, foot), y2 = Math.min(above ? y : y + 1, foot), a = ASN[q] + AT[Y];
  let f = ACR[q], e = LE[Y], dim = 256;
  if (ridge || lobe) {
    const i = lobe ? (a << 1) & 255 : ((PH[Y] + ASN[q] + spin) >> 2) & 255;
    dim = DIM[i];
    if (lobe) f = clip(f + LEAN[i], 0, 63);
    else e = clip(e + LEAN[i], 0, 31);
  }
  const l = LIT[e * 64 + f], v = (((l & 255) * dim) >> 8) + ((((l >> 8) & 255) * WE[Y]) >> 8);
  // the light from behind is only where the lamp is weak, so the sum stays below 255
  return look(s, ROW[Y], a, ROW[y2], ASN[q] + AT[y2], v) + (l >> 16) * 0x010204;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const N = (s.k2 + 128) >> 8, n = LAYERS[N];
  spin = s.spin >> 8;
  const drag = ((s.k3 < 0 ? 104 - ((-s.k3 * 104) >> 8) : 104 + ((s.k3 * WIND[N]) >> 6)) * (s.span >> 4)) >> 9;
  // the stack of clays round the lump, now and then with a thin sheet between two layers
  for (let k = 0; k < STACK.length; k++)
    for (let a = 0; a < 256; a++) {
      const u = a * n, j = u >> 8;
      LUT[k * 256 + a] = STACK[k][n < 8 && (u & 255) > 214 && (j & 1) ? 3 : j % 5];
    }
  // finger ridges round the pot, or lobes down it
  ridge = s.k4 < 0 ? -s.k4 : 0;
  lobe = s.k4 > 40 ? s.k4 - 40 : 0;
  const cut = ridge + lobe;
  for (let i = 0; i < 256; i++) {
    // a ridge is a wave; a lobe swells between two creases
    const d = 16384 - sn(i * (lobe ? 2 : 4));
    LEAN[i] = (sn(i * (lobe ? 2 : 4) + 256) * cut) >> (lobe ? 18 : 19);
    DIM[i] = 256 - (((lobe ? (d * d) >> 14 : d) * cut * 3) >> (lobe ? 16 : 17));
    SWELL[i] = 256 - ((d * lobe) >> 17);
  }
  // we stand higher over a bowl than over a bottle: how far down we look, 256 straight down, and what is left of a height
  const tilt = s.tilt >> 4, tall = isqrt(65536 - tilt * tilt), base = BASE - Math.max(tilt - 58, 0) * 760;
  // the wall from the foot up
  rim = foot = base >> 11;
  let h = 0, tw = 0, y1 = foot;
  for (let i = 0; i < M; i++) {
    h += (s.K * s.hq[i]) >> 12;
    const y0 = Math.max((base - ((h * tall) >> 8)) >> 11, 1);
    tw += (s.S[i] * drag) >> 12; // Q4
    let r = s.R[i];
    if (s.up >= 0) {
      // the hand pinches the wall, and it stands out just above
      const d = (h >> 4) - s.up, a = iabs(d), b = iabs(d - 1100);
      if (a < 900) r = Math.max(r - (((900 - a) * 5) >> 3), 1024);
      if (b < 1000) r += ((1000 - b) * 3) >> 3;
    }
    const t = tw >> 4, cx = 8064 + ((sn(spin + (h >> 10)) * (((s.wob + 30) * (h >> 12)) >> 6)) >> 14);
    let rl = r, rg = r;
    if (lobe) {
      const c = (r * lobe) >> 11;
      rl -= ((16384 - sn(((spin - 256 - t) & 127) * 4)) * c) >> 14;
      rg -= ((16384 - sn(((spin + 256 - t) & 127) * 4)) * c) >> 14;
    }
    for (let y = y1; y >= y0; y--) {
      const f = (y * 73 + 4096) & 1023;
      RR[y] = r; RL[y] = rl + 128; RG[y] = rg + 128; CX[y] = cx;
      ROW[y] = i; AT[y] = spin - t + 8192; PH[y] = f; WE[y] = s.wet[i];
      if (ridge) {
        RL[y] += (sn(f + spin - 256) * ridge) >> 13;
        RG[y] += (sn(f + spin + 256) * ridge) >> 13;
      }
      rim = y;
    }
    y1 = y0;
  }
  for (let y = rim; y <= foot; y++) {
    LE[y] = clip(16 + tdiv((RR[Math.min(y + 3, foot)] - RR[Math.max(y - 3, rim)]) * 12, 768), 0, 31);
    INV[y] = tdiv(8388608, RR[y]);
    RT[y] = (RR[y] * tilt) >> 8;
  }
  // the inside
  const rt = RR[rim], wall = clip(tdiv(9300000, s.K), 400, 1000), floor = Math.min(Math.max(foot - 4, rim), rim + 96), dark = tdiv(3000 * 256, rt);
  let rings = 0, deep = 0; // how many, and the last of the wall
  for (let y = rim, k = 16; k > 0; rings++) {
    const i = rings, r = (Math.max(RR[y] - wall, 300) * k) >> 4;
    IY[i] = y * 128; IR[i] = r; II[i] = tdiv(8388608, r); IT[i] = (r * tilt) >> 8; IX[i] = CX[y];
    IO[i] = ROW[y]; IA[i] = AT[y] - Math.min(16 - k, 13) * 44; IE[i] = k < 16 ? 30 : 31 - LE[y]; IP[i] = PH[y];
    ID[i] = clip(256 - (((y - rim) * dark) >> 8) - tdiv((y - rim) * 110, Math.max(floor - rim, 1)), 40, 256);
    if (y + 1 <= floor) y += 1;
    else if (k-- === 16) deep = rings;
  }
  // the row of the wheel there, and the pot's shadow on the wall behind
  for (let y = 0; y < H; y++) {
    WU[y] = clip((tdiv((y * 256 + 128 - (base >> 4)) * 256, tilt) >> 8) + 32, 0, 63) * W;
    const j = y * 2 - 8, on = j >= rim && j <= foot;
    SH[y] = on ? RR[j] + 700 : 0;
    SX[y] = on ? CX[j] + 3300 : 0;
    SD[y] = on ? Math.min((j - rim) * 10, 150) : 0;
  }
  for (let x = 0; x < W; x++) {
    const X = x * 256;
    COV.fill(0);
    let F = 0; // the next LED down to paint
    const brim = rt - iabs(X - CX[rim]) + 128;
    {
      const dx = X - CX[rim], cov = brim;
      if (cov > 0) {
        // the rim, and through it the inside: down the far wall, over the floor and up the near one
        const mid = rim * 128, q = ((dx * INV[rim]) >> 16) + 208, m0 = (RT[rim] * NZ[q]) >> 8, front = ASN[q] + AT[rim], back = 512 - ASN[q] + AT[rim];
        const m1 = iabs(dx) < IR[0] ? (IT[0] * NZ[((dx * II[0]) >> 16) + 208]) >> 8 : -256;
        // lobes make a flower of the rim
        const w0 = SWELL[(back << 1) & 255], w1 = SWELL[(front << 1) & 255];
        const a0 = mid - ((m0 * w0) >> 8), a1 = mid - ((m1 * w0) >> 8), b1 = mid + ((m1 * w1) >> 8), b0 = mid + ((m0 * w1) >> 8);
        let i = 0, near = 0, turn = -1, p = 208, m = 0;
        F = Math.max((a0 + 127) >> 8, 0);
        for (; F * 256 + 128 <= b0; F++) {
          const J = F * 256 + 128;
          let c;
          if (J < a1 || J > b1) {
            const b = J < mid ? back : front;
            c = mix(look(s, ROW[rim], b, ROW[rim], b, 46 - (dx >> 9)), 0xffecd2, 112); // wet, it takes the lamp
          } else {
            while (i >= 0) {
              const d = i < rings ? X - IX[i] : 0;
              if (i < rings && iabs(d) < IR[i]) {
                p = ((d * II[i]) >> 16) + 208;
                m = (IT[i] * NZ[p]) >> 8;
                if ((near ? IY[i] + m : IY[i] - m) >= J) break;
              } else if (!near) {
                near = 1;
                turn = i - 1;
              }
              i += near ? -1 : 1;
            }
            const o = Math.max(i, 0), flat = o > deep;
            // on the far side, on the near one, or where the one goes over into the other
            let b = near ? ASN[p] : 512 - ASN[p], k = near ? 256 : 0;
            if (near && o === turn) {
              k = clip(tdiv((J - IY[o] + m) * 128, m + 1), 0, 256);
              b = 512 - ASN[p] + (((ASN[p] * 2 + (p < 208 ? 512 : -512)) * k) >> 8);
            }
            const z = lobe ? ((b + IA[o]) << 1) & 255 : ((IP[o] + b + spin) >> 2) & 255;
            const l = LIT[IE[o] * 64 + (flat ? 28 : clip(ACR[416 - p] - LEAN[z], 0, 63))], u = Math.min(o + 1, rings - 1);
            let v = (l & 255) + ((l >> 8) & 255);
            if (!flat) v = (((v * (256 - k) + 14 * k) >> 8) * DIM[z]) >> 8;
            c = look(s, IO[o], b + IA[o], IO[u], b + IA[u], (v * ID[o]) >> 8);
          }
          COL[F] = c;
          COV[F] = cov;
        }
      }
    }
    // the wall from the rim down, nearest first, a LED at a time; an edge in between is put where it is
    let was = Math.max(brim, 0), from = rim * 128 - 384;
    for (let y = rim; y <= foot + 1; y += 2) {
      const o = Math.min(y, foot), dx = X - CX[o], cov = dx < 0 ? RL[o] + dx : RG[o] - dx;
      const q = cov > 0 ? ((dx * INV[o]) >> 16) + 208 : 0, J = y * 128 - 128 + ((RT[o] * NZ[q]) >> 8);
      if (was <= 0 || cov <= 0) {
        if (was > 0 || cov > 0) {
          // out of the air, or into it
          const t = cov > 0 ? o : Math.max(y - 2, rim), p = cov > 0 ? q : (((X - CX[t]) * INV[t]) >> 16) + 208;
          if (was <= 0) F = Math.max(F, (from + 255) >> 8);
          for (; F * 256 <= J && F < H; F++) {
            const k = was + tdiv((cov - was) * clip(F * 256 - from, 0, J - from), Math.max(J - from, 1));
            if (k <= 0) continue;
            COL[F] = wallAt(s, t, p, 0);
            COV[F] = k;
          }
        }
      } else for (; F * 256 <= J && F < H; F++) {
        const u = J - F * 256;
        COL[F] = wallAt(s, y, q, u >= 128 ? 1 : 0);
        COV[F] = cov < 256 || was < 256 ? cov - (((cov - was) * Math.min(u, 256)) >> 8) : cov;
      }
      was = cov;
      from = J;
    }
    // what is behind: the room and the pot's shadow there, the wheel with the slip that rides round on it, its edge
    const reach = (WR[x] * tilt) >> 8, w0 = ((base >> 4) - reach + 127) >> 8, w1 = ((base >> 4) + reach + 127) >> 8, w2 = w1 + ((640 * tall) >> 16);
    for (let y = 0; y < H; y++) {
      const k = COV[y];
      let c = COL[y];
      if (k < 256) {
        let b = 0x1c1a2c;
        if (y < w0 || y >= w2) {
          const e = y & ~1, d = clip((SH[e] - iabs(X - SX[e])) >> 3, 0, SD[e]), g = (ROOM[y * W + x] * (256 - d)) >> 8;
          b = (((50 * g) >> 8) << 16) | (((36 * g) >> 8) << 8) | ((84 * g) >> 8);
        } else if (y < w1) {
          const i = WU[y] + x, a = WA[i] + spin, w = WV[i] + (WA[i] < 0 ? 0 : clip((sn(a * 2 + WS[i]) + sn(a * 3 + 300) - 15000) >> 7, 0, 60));
          const u = (w * clip(96 + (WS[i] - (RR[foot] >> 5)) * 3, 96, 256)) >> 8;
          b = (u << 16) | (u << 8) | (u + 18);
        }
        c = k > 0 ? mix(b, c, k) : b;
      }
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
