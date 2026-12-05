// ===== Patternflow pattern =====
// Title:   Sastrugi
// Family:  sastrugi
// Idea:    Seen from straight above under a low sun, a snow plain is carved by wind into whalebacks, each with a steep sharp nose upwind and a long tail downwind, and when the wind veers a new set of ridges is cut across the old ones while the old set wears away.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 351; sastrugi after the wind-scoured snow ridges of Antarctica and the polar plateaus
// Round:   351
// ===============================
// @matrix 64x128
// @knobs Veer=0..1, Crust=0..4, Sun=10..56, Gust=0..1
//
// Knob 1: Veer. How far the wind has turned between the old ridges and the new ones. At 0, the opening, the two sets lie 1.4 to 3.5 degrees apart and read as one set slowly rebuilding itself; at 1 the new set is cut 51 to 53 degrees across the old, so the two sets cross and the panel becomes a mesh of whalebacks in two directions. Veer also sets the pace: the new set takes 66 to 86 s to come and the old to go at 0, and 21 to 28 s at 1.
// Knob 2: Crust. How hard the snow is, 0 to 4, 2 at the opening. Soft snow makes low broad swells, up to 1.5 LED tall and 9 LED across, with a blunt nose of 9 to 15 LED and soft shadow edges. Hard snow makes ridges up to 4.9 LED tall and 4 to 6 LED across, flat on top, with a steep nose of 3.5 to 6 LED, sharp shoulders, hard shadow edges and brighter lit faces, and they run about a third longer.
// Knob 3: Sun. The height of the sun, 10 to 56 degrees, 10 at the opening. At 10 a 3 LED ridge throws a 17 LED shadow and the faces turned to the sun go amber-pink on dark blue snow; at 56 the shadows are 2 LED long, the snow is pale and the relief shows as thin cream edges. The sun also wanders up to 30 degrees either side of straight down the panel, once in 107 s and once in 159 s, so a shadow never lies the same way twice.
// Knob 4: Gust. How gusty the wind was while the ridges were cut, 0 to 1, 0.06 at the opening. Calm wind cuts long ridges in cells 44 LED long, four cells in five filled, along lanes that bend by up to 3.5 LED. Gusty wind cuts ridges in cells 22 LED long, a little over half of them filled, of more uneven heights, with scour pits in about one filled cell in four, along lanes that bend by up to 12 LED.
//
// The picture. The panel looks straight down at snow. Whalebacks lie along the wind, which at the start runs from upper left to lower right at 28 to 50 degrees below level: each ridge has a steep nose upwind and a long tail downwind, they stand in lanes about 11 LED apart and are 30 to 50 LED long at the opening, and the sun sits above the top edge so the shadows run down the panel. Shadows are indigo, flat snow is blue-white, and the faces that turn to the sun take its colour, amber-pink when it is low and nearly white when it is high.
//
// The sets. Two sets of ridges stand at once, an old and a new, each a table of ridges (20 lanes of up to 26 cells, one ridge a cell) made from hashes of its own seed. A new set rises over the first 59% of its cycle, the old one holds until a quarter of the cycle and wears away by 94%, and where the new stands it lowers the old, so the sets cross and then the old is gone. At the end of the cycle the new set becomes the old one, keeping its angle, and a fresh set is cut at a new angle. The height of each ridge breathes on three clocks of 38.7, 58.8 and 91 s, and each set drifts down the wind at about 0.3 LED a second, so the panel does not come back to a picture it has shown.
//
// The device twin, sastrugi.h, draws the same frames: the sine is Bhaskara's rational formula in integers, the roots are integer, the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. Each frame finds the height of the snow again for every fourth sample row only, and shades every fourth panel row only; the other rows keep what they last had. That is what keeps a frame near 9 ms on the board, and a row is never more than four frames old.

const W = 64;
const H = 128;
const M = 24; // rows above the panel that are drawn and thrown away, so shadows reach the top edge
const NJ = 20; // lanes across the wind
const NK = 26; // cells along the wind
const SW = 64; // the height of the snow is found at every LED of every second row, y = -24, -22 .. 128
const SH = 77;
const LV6 = 704; // lane width, 11 LED in Q6
const HLV6 = 352;
const LVI = 5958; // 2^22 / LV6
const VOFF6 = 6656; // 104 LED, keeps the lane index positive

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // 0..256 to 0..256

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(1024); // Q14, 1024 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
const isqrt = (n) => {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};
function h32(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

const LANEU = new Uint8Array(NJ);
const LANEA = new Uint8Array(NJ);
const LANEO = new Uint8Array(NJ);
for (let j = 0; j < NJ; j++) {
  const h = h32(j, 77, 5);
  LANEU[j] = h & 255;
  LANEA[j] = (150 + (((h >>> 8) & 255) * 106) / 255) | 0;
  LANEO[j] = (170 + (((h >>> 16) & 255) * 86) / 255) | 0;
}

// the profile of a ridge down its length (nose to tail), 128 steps
const PRF = new Int16Array(128); // height 0..255
const IHW = new Int16Array(128); // 256 / half-width fraction, Q8
const CR = new Int16Array(256); // across: height by distance from the centre line, 0..255

function buildProfile(c) {
  // c 0..64: 0 soft crust, 64 hard
  const nq = 92 - ((66 * c) >> 6); // length of the nose, Q8 of the ridge
  const pc = 51 + ((178 * c) >> 6); // how hollow the tail is, Q8
  const sm = 256 - c * 4; // how much the nose ramp is rounded
  for (let i = 0; i < 128; i++) {
    const s = i * 2 + 1;
    let p, hw;
    if (s < nq) {
      const x = ((s * 256) / nq) | 0;
      const lin = x;
      const rnd = smooth(x);
      p = lin + (((rnd - lin) * sm) >> 8);
      const d = 256 - x;
      hw = isqrt(65536 - d * d);
    } else {
      const x = (((s - nq) * 256) / (256 - nq)) | 0;
      const u1 = 256 - x;
      const u2 = (u1 * u1) >> 8;
      p = (u1 * (256 - pc) + u2 * pc) >> 8;
      hw = 140 + (((u1 + isqrt(u1 * 256)) * 116) >> 9);
    }
    PRF[i] = clampi(p, 0, 255);
    IHW[i] = Math.min(4095, (65536 / Math.max(16, hw)) | 0);
  }
  for (let q = 0; q < 256; q++) {
    const a = 256 - ((q * q) >> 8);
    const soft = (a * a) >> 8;
    const x = clampi(((256 - q) * 256) / 150 | 0, 0, 256);
    const hard = smooth(x);
    CR[q] = clampi(soft + (((hard - soft) * c) >> 6), 0, 255);
  }
}

// colour by light 0..255: indigo in shadow, blue-white snow, and the sun's own colour on the faces that
// turn to it, amber-pink when the sun is low and nearly white when it is high
const COOL = new Uint8Array(256 * 3);
const MIXL = new Uint8Array(256); // how far a face turned to the sun takes the sun's colour, by how much light it gets over flat snow
const SUNC = new Uint8Array(3);
const AMBC = new Uint8Array(3);
const AML = new Uint8Array(256); // how far the strongest lit faces go on to amber, by light over flat snow
{
  const K = [
    [0, 8, 6, 36],
    [36, 22, 22, 82],
    [74, 80, 94, 146],
    [124, 134, 150, 192],
    [190, 190, 200, 226],
    [255, 226, 232, 244],
  ];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < K.length - 2 && i >= K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1];
    const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
    for (let c = 0; c < 3; c++) COOL[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
    MIXL[i] = i < 10 ? 0 : Math.min(235, isqrt((i - 6) * 437));
  }
}
function buildSun(wm) {
  // wm 0..256: 256 for the lowest sun
  SUNC[0] = 255;
  SUNC[1] = 226 - ((34 * wm) >> 8);
  SUNC[2] = 206 - ((42 * wm) >> 8);
  AMBC[0] = 255;
  AMBC[1] = 178 - ((20 * wm) >> 8);
  AMBC[2] = 112 - ((12 * wm) >> 8);
  for (let i = 0; i < 256; i++) AML[i] = (smooth(clampi(((i - 100) * 256) / 150 | 0, 0, 256)) * (40 + ((170 * wm) >> 8))) >> 8;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newGen() {
  return {
    seed: 0, ang: 0, uo: 0, dri: 0, drf: 0, w: 0,
    c: 0, s: 0, rlu: 0, kbase: 0, nk: 0, wsc: 256,
    rst: new Int16Array(NJ * NK), rlen: new Int16Array(NJ * NK), ril: new Int32Array(NJ * NK),
    rct: new Int16Array(NJ * NK), rwd: new Int16Array(NJ * NK), riw: new Int16Array(NJ * NK), ram: new Int16Array(NJ * NK),
  };
}

function newState() {
  return {
    ready: false,
    veer: 0, wm: -1, crustQ: -1, hwsc: 256, kp: 128, lsc: 256, eb: 192, gq: 15, eidx: 0, ampmax: 40,
    A: newGen(), B: newGen(),
    ang: 0, sign: 1, wander: 0, tau: 0, tc: 80000000,
    cL: new Uint32Array(3), cS1: 0x20000000, cS2: 0x91000000,
    SB: new Int16Array(SW * SH), FB: new Uint8Array(W * H * 3),
    lb: [new Int16Array(W), new Int16Array(W), new Int16Array(W), new Int16Array(W)],
    HZa: new Int16Array(W + 2), HZb: new Int16Array(W + 2), dep: new Int32Array(W), tmpRow: new Int32Array(W),
    fresh: true, frameNo: 0,
  };
}


export function setup(params) {
  params.st = newState();
}

function begin(st) {
  st.ready = true;
  const a = st.A, b = st.B;
  a.seed = rnd32() | 0;
  a.uo = (rnd32() >>> 22) * 16;
  st.ang = 80 + (rnd32() >>> 26);
  b.seed = rnd32() | 0;
  b.uo = (rnd32() >>> 22) * 16;
  st.sign = rnd32() >>> 31 ? 1 : -1;
  st.wander = 4 + (rnd32() >>> 29);
  st.tc = 56000000 + (rnd32() >>> 8);
  st.tau = (st.tc / 2) | 0;
  st.cL[0] = 0x31000000; st.cL[1] = 0x77000000; st.cL[2] = 0xd2000000;
}

const halfTurn = (st) => (st.wander + ((st.veer * 140) >> 8)) >> 1;
const angA = (st) => (st.ang - st.sign * halfTurn(st)) & 1023;
const angB = (st) => (st.ang + st.sign * halfTurn(st)) & 1023;

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 10, 0.06];
  const veer = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const crust = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const sun = kv[2] < 10 ? 10 : kv[2] > 56 ? 56 : kv[2];
  const sunQ = Math.floor(sun * 16 + 0.5); // sixteenths of a degree
  const gust = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.veer = Math.floor(veer * 256 + 0.5);
  st.gq = Math.floor(gust * 256 + 0.5);
  st.eidx = ((sunQ * 64 + 180) / 360) | 0;
  const cq = Math.floor(crust * 16 + 0.5);
  const wm = clampi(256 - (((256 * (sunQ - 160)) / 736) | 0), 0, 256);
  if (wm !== st.wm) {
    st.wm = wm;
    buildSun(wm);
  }
  if (cq !== st.crustQ) {
    st.crustQ = cq;
    buildProfile(cq);
    st.ampmax = 96 + ((216 * cq) >> 6);
    st.hwsc = 312 - ((112 * cq) >> 6);
    st.kp = 64 + ((576 * cq) >> 6);
    st.lsc = 200 + ((72 * cq) >> 6);
    st.eb = 120 + ((150 * cq) >> 6);
  }
  if (!st.ready) begin(st);

  const us = Math.round(dt * 1e6);
  const add = (a, k) => (a + Math.imul(us, k)) >>> 0;
  st.cL[0] = add(st.cL[0], 111);
  st.cL[1] = add(st.cL[1], 73);
  st.cL[2] = add(st.cL[2], 47);
  st.cS1 = add(st.cS1, 40);
  st.cS2 = add(st.cS2, 27);
  // a drift of about 0.3 LED a second, in Q6
  for (const g of [st.A, st.B]) {
    g.drf += us * 81;
    g.dri += g.drf >>> 22;
    g.drf &= 4194303;
  }
  st.tau += (us * (218 + ((st.veer * 450) >> 8))) >> 8;
  if (st.tau >= st.tc) {
    // the new set becomes the old; a new one is cut at a new angle
    const a = st.A, b = st.B;
    const was = st.ang + st.sign * halfTurn(st);
    a.seed = b.seed; a.uo = b.uo; a.dri = b.dri; a.drf = b.drf;
    b.seed = rnd32() | 0;
    b.uo = (rnd32() >>> 22) * 16;
    b.dri = 0;
    b.drf = 0;
    st.sign = rnd32() >>> 31 ? 1 : -1;
    st.wander = 4 + (rnd32() >>> 29);
    st.ang = (was + st.sign * halfTurn(st)) & 1023;
    st.tc = 56000000 + (rnd32() >>> 8);
    st.tau = 0;
  }
}

// ---------------------------------------------------------------- one set of ridges
function prepGen(st, g, ang, w) {
  g.c = SIN[(ang + 256) & 1023];
  g.s = SIN[ang & 1023];
  g.w = w;
  const gq = st.gq;
  g.wsc = 128 + ((330 * gq) >> 8);
  const lu = 44 * 256 - 22 * gq; // cell length along the wind, Q8 LED: 44 down to 22
  g.rlu = ((67108864 / lu) | 0);
  const ds = g.dri;
  let lo = 1 << 30, hi = -(1 << 30);
  for (let cy = 0; cy < 2; cy++)
    for (let cx = 0; cx < 2; cx++) {
      const x = cx ? W - 1 : 0, y = cy ? H - 1 : -M;
      const u6 = ((x - 32) * g.c + (y - 64) * g.s) >> 8;
      const uc = ((u6 + g.uo - ds) * g.rlu) >> 16;
      if (uc < lo) lo = uc;
      if (uc > hi) hi = uc;
    }
  g.kbase = (lo >> 8) - 2;
  g.nk = clampi((hi >> 8) + 2 - g.kbase + 1, 1, NK);
  const occQ = 240 - ((70 * gq) >> 8);
  const lenLo = 200 - ((50 * gq) >> 8);
  const lenSp = 130 - ((10 * gq) >> 8);
  const holeQ = (gq * gq * 70) >> 16;
  const varQ = 64 + ((gq * 160) >> 8);
  const ampmax = st.ampmax;
  for (let j = 0; j < NJ; j++)
    for (let kk = 0; kk < g.nk; kk++) {
      const r = j * NK + kk;
      const k = g.kbase + kk;
      const h1 = h32(j, k, g.seed);
      if ((h1 & 255) * 256 >= occQ * LANEO[j]) {
        g.ram[r] = 0;
        continue;
      }
      const h2 = h32(h1 | 0, k, 0x2545f491);
      const h3 = h32(h2 | 0, j, 0x6a09e667);
      const hole = (h3 & 255) < holeQ;
      let len = ((lenLo + ((((h1 >>> 16) & 255) * lenSp) >> 8)) * st.lsc) >> 8;
      if (hole) len = (len * 154) >> 8;
      const a0 = 255 - (((h1 >>> 24) * varQ) >> 8);
      g.rst[r] = (((h1 >>> 8) & 255) * 90) >> 8;
      g.rlen[r] = len;
      g.ril[r] = ((128 * 65536) / len) | 0;
      g.rct[r] = (((h2 & 255) - 128) * 64) >> 7;
      const hw0 = ((150 + ((((h2 >>> 8) & 255) * 85) >> 8)) * st.hwsc) >> 8;
      g.rwd[r] = hw0;
      g.riw[r] = (65536 / hw0) | 0;
      const ph = ((h2 >>> 16) & 255) * 4;
      const cls = ((h3 >>> 8) & 255) % 3;
      const life = 180 + ((76 * SIN[((st.cL[cls] >>> 22) + ph) & 1023]) >> 14);
      let amp = ((a0 * ampmax) / 255) | 0;
      amp = (amp * LANEA[j]) >> 8;
      amp = (amp * life) >> 8;
      amp = (amp * w) >> 8;
      g.ram[r] = hole ? -((amp * 200) >> 8) : amp;
    }
}

function evalGen(g, u14, v14) {
  const u6 = u14 >> 8, v6 = v14 >> 8;
  const wv = (g.wsc * (((130 * SIN[((u6 * 37) >> 8) & 1023]) >> 14) + ((200 * SIN[(((v6 * 34 + u6 * 8) >> 8) + 300) & 1023]) >> 14) + ((120 * SIN[(((v6 * 61 - u6 * 11) >> 8) + 700) & 1023]) >> 14))) >> 8;
  const vl = v6 + wv + VOFF6;
  let j = (vl * LVI) >> 22;
  j = j < 0 ? 0 : j > NJ - 1 ? NJ - 1 : j;
  const t = vl - j * LV6 - HLV6;
  const uc = (((u6 + g.uo - g.dri) * g.rlu) >> 16) + LANEU[j];
  const kk = (uc >> 8) - g.kbase;
  const f = uc & 255;
  let pos = 0, neg = 0;
  for (let n = 0; n < 2; n++) {
    const r = j * NK + kk - n;
    const am = g.ram[r];
    if (am === 0) continue;
    const rel = f + (n << 8) - g.rst[r];
    if (rel < 0 || rel >= g.rlen[r]) continue;
    let at = t - g.rct[r];
    at = at < 0 ? -at : at;
    if (at >= g.rwd[r]) continue;
    const idx = (rel * g.ril[r]) >> 16;
    const qa = (at * g.riw[r]) >> 8;
    const q = (qa * IHW[idx]) >> 8;
    if (q >= 256) continue;
    const hv = ((((am < 0 ? -am : am) * PRF[idx]) >> 8) * CR[q]) >> 8;
    if (am > 0) {
      if (hv > pos) pos = hv;
    } else if (hv > neg) neg = hv;
  }
  return pos - neg;
}

// one row of LEDs (yy counts from the top margin row) from the samples: the rows between are the mean of the two beside
function upRow(SB, yy, out) {
  const s0 = (yy >> 1) * SW;
  if (yy & 1) {
    const s1 = s0 + SW;
    for (let x = 0; x < W; x++) out[x] = (SB[s0 + x] + SB[s1 + x]) >> 1;
  } else {
    for (let x = 0; x < W; x++) out[x] = SB[s0 + x];
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const A = st.A, B = st.B, SB = st.SB, FB = st.FB, t = st.tmpRow;
  const r = ((st.tau * 256) / st.tc) | 0;
  const wB = smooth(clampi(((r * 256) / 150) | 0, 0, 256));
  const wA = 256 - smooth(clampi((((r - 64) * 256) / 176) | 0, 0, 256));
  prepGen(st, A, angA(st), wA);
  prepGen(st, B, angB(st), wB);
  const cA = A.c, sA = A.s, cB = B.c, sB = B.s;
  const cut = Math.min(512, ((2 * halfTurn(st) * 512) / 130) | 0);

  // pass 1: the height of the snow, in 64ths of a LED, at every LED of every second row,
  // a quarter of the rows each frame (all of them on the first)
  const phase = st.fresh ? -1 : st.frameNo & 3;
  st.fresh = false;
  st.frameNo++;
  for (let ry = 0; ry < SH; ry++) {
    if (phase >= 0 && (ry & 3) !== phase) continue;
    const yy = 2 * ry - M - 64;
    let uA = -32 * cA + yy * sA, vA = 32 * sA + yy * cA;
    let uB = -32 * cB + yy * sB, vB = 32 * sB + yy * cB;
    for (let cx = 0; cx < SW; cx++) {
      const a = wA > 0 ? evalGen(A, uA, vA) : 0;
      const b = wB > 0 ? evalGen(B, uB, vB) : 0;
      // the newer set cuts into the older: where it stands the old height is lowered by its own, more the more the two sets differ in direction
      let h = a > 0 ? (b > 0 ? (a - ((b * cut) >> 8) > b ? a - ((b * cut) >> 8) : b) : a) : b > 0 ? b : 0;
      if (a < 0) h += a;
      if (b < 0) h += b;
      t[cx] = h;
      uA += cA; vA -= sA; uB += cB; vB -= sB;
    }
    // smoothed 1 2 1 along the row, so no ridge is narrower than two LED
    const o = ry * SW;
    SB[o] = (3 * t[0] + t[1]) >> 2;
    for (let x = 1; x < W - 1; x++) SB[o + x] = (t[x - 1] + 2 * t[x] + t[x + 1]) >> 2;
    SB[o + W - 1] = (t[W - 2] + 3 * t[W - 1]) >> 2;
  }

  // the sun
  const s1 = st.cS1 >>> 22, s2 = st.cS2 >>> 22;
  const azi = ((52 * SIN[s1]) >> 14) + ((33 * SIN[s2]) >> 14);
  const dsx = SIN[azi & 1023], cza = SIN[(azi + 256) & 1023], dsy = -cza;
  const tanQ8 = ((dsx * 256) / cza) | 0;
  const e = st.eidx;
  const sinE = SIN[e] >> 6, cosE = SIN[(e + 256) & 1023] >> 6;
  const tanE = ((SIN[e] * 256) / SIN[(e + 256) & 1023]) | 0;
  const drop = (tanE * (((16384 * 256) / cza) | 0)) >> 8;
  const cm3 = 480 + ((cosE * cosE) >> 8);
  const bs = sinE; // the light on flat snow
  const sh = tanQ8 >> 8, fr = tanQ8 & 255;
  const kp = st.kp, eb = st.eb;
  const sunR = SUNC[0], sunG = SUNC[1], sunB = SUNC[2];
  const ambR = AMBC[0], ambG = AMBC[1], ambB = AMBC[2];

  // pass 2: down the rows from the sun's side, the horizon row (the margin rows only feed it), and a
  // quarter of the panel's rows shaded each frame; the others are the colours they were given
  let prev = st.HZa, cur = st.HZb;
  prev.fill(-20000);
  const lb = st.lb, dep = st.dep;
  upRow(SB, 0, lb[0]);
  upRow(SB, 1, lb[1]);
  for (let yy = 0; yy < H + M; yy++) {
    const y = yy - M;
    const row = lb[yy & 3];
    const up = yy > 0 ? lb[(yy - 1) & 3] : row;
    let dn = row;
    if (yy < H + M - 1) {
      dn = lb[(yy + 1) & 3];
      if (yy > 0) upRow(SB, yy + 1, dn);
    }
    for (let x = 0; x < W; x++) {
      const hq = row[x] << 2;
      const p0 = prev[x + 1 + sh];
      const ph = p0 + (((prev[x + 2 + sh] - p0) * fr) >> 8) - drop;
      const d = ph - hq;
      cur[x + 1] = d > 0 ? ph : hq;
      dep[x] = d > 0 ? d : 0;
    }
    cur[0] = cur[1];
    cur[W + 1] = cur[W];
    const tmp = prev; prev = cur; cur = tmp;
    if (y < 0) continue;
    const base = y * W * 3;
    if (phase >= 0 && (y & 3) !== phase) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, FB[base + x * 3], FB[base + x * 3 + 1], FB[base + x * 3 + 2]);
      continue;
    }
    for (let x = 0; x < W; x++) {
      const hh = row[x];
      const xl = x > 0 ? x - 1 : x, xr = x < W - 1 ? x + 1 : x;
      const gs = ((row[xr] - row[xl]) * dsx + (dn[x] - up[x]) * dsy) >> 14;
      let T = bs - ((gs * cm3) >> 8);
      T = T < 0 ? 0 : T > 256 ? 256 : T;
      let S = (((dep[xl] + 2 * dep[x] + dep[xr]) >> 2) * kp) >> 8;
      S = S > 256 ? 256 : S;
      const exc = T - bs;
      T = (T * (256 - S)) >> 8;
      const L = 36 + (((256 - 36) * T) >> 8) + (hh >> 3) + (exc > 0 ? (exc * eb) >> 8 : 0);
      const k = (L > 255 ? 255 : L < 0 ? 0 : L) * 3;
      let cr = COOL[k], cg = COOL[k + 1], cb = COOL[k + 2];
      if (exc >= 10 && S < 128) {
        const mx = (MIXL[exc] * (256 - 2 * S)) >> 8;
        cr += ((sunR - cr) * mx) >> 8;
        cg += ((sunG - cg) * mx) >> 8;
        cb += ((sunB - cb) * mx) >> 8;
        if (exc > 100) {
          const am = (AML[exc] * mx) >> 8;
          cr += ((ambR - cr) * am) >> 8;
          cg += ((ambG - cg) * am) >> 8;
          cb += ((ambB - cb) * am) >> 8;
        }
      }
      FB[base + x * 3] = cr; FB[base + x * 3 + 1] = cg; FB[base + x * 3 + 2] = cb;
      display.setPixel(x, y, cr, cg, cb);
    }
  }
}
