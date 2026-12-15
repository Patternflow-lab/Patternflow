// ===== Patternflow pattern =====
// Title:   Golden Rain
// Family:  goldenrain
// Idea:    A flask of salt that dissolves far better hot than cold stands on a hot plate whose thermostat clicks on and off at its own uneven pace: each time the heat cuts out the water cools, and out of clear liquid gold hexagonal plates appear, grow while the water still holds more than it can keep, and sink rocking like falling leaves, flashing every time a face turns to one of the lamps, until they settle in a glittering bed; the next spell of heat melts the bed from the middle and the warm plume carries the salt up to come out again under the cold surface.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the "golden rain" demonstration, lead(II) iodide recrystallising from hot water as it cools; original, pattern round 509; one number of dissolved salt is shared by every crystal and the bed, each grows or dissolves by how far the water round it is past saturation, and the water's temperature is a thermostat cycle, a cold surface, a warm floor and a plume over the plate
// Round:   509
// ===============================
// @matrix 64x128
// @knobs Cooling=-1..1, Lamps=0..4, Stir=-1..1, Salt=-1..1
//
// Knob 1: Cooling. How fast the flask loses its heat once the plate cuts out. At -1 it cools slowly and only about three dozen plates are out at once, the largest four LEDs across, sinking fast and flashing like coins; at the opening about a hundred and twenty plates and flakes of every size hang in the water and rain down; at 1 the water is quenched three times a minute and some two hundred and fifty small flakes come out at once into a golden fog that hangs and shimmers before it settles.
// Knob 2: Lamps. How many lamps stand round the flask: one at the upper left at 0, three at the opening, six at 4. Each lamp lights the water by how near it stands, so one lamp leaves the far side dim and six light the whole flask about two and a half times as bright, and a plate flashes whenever its face turns to any of them.
// Knob 3: Stir. How strongly the water turns over. At -1 it barely moves and the plates fall nearly straight down; at the opening two slow rolls carry the cloud down the sides and up the middle over the plate; at 1 the rolls run fast, lift even the big plates up the plume again and again and swing the plume from side to side.
// Knob 4: Salt. How much salt the water holds. At -1 only a little comes out at the coldest end of each cycle, a thin rain over a bare floor, and after a spell of heat the flask can stand empty for half a minute; at the opening the cloud fills the flask at every cooling and the heat melts the bed from the middle; at 1 the water never takes it all back, so the rain never stops and the bed piles into dunes about ten rows deep that slide when they grow steep.

const W = 64;
const H = 128;
const NP = 640; // crystals at most
const GW = 16; // haze grid, 4x4 LEDs a cell
const GH = 32;
const NLAMP = [1, 2, 3, 4, 6];
// the lamps round the flask: the angle a plate's face must turn to for it to
// flash (Q10, 1024 a turn)
const LANG = [150, 690, 420, 930, 300, 560];
// where each lamp stands, in LEDs off the panel's edges
const LX = [-26, 90, -26, 90, 32, 32];
const LY = [30, 64, 100, 12, -44, 170];
const TAMB = 30000; // the room, in the same units as salt and saturation
const THOT = 320000; // where the plate would take the flask if it never cut out
const TOPC = 900; // the surface is this much colder than the flask
const SIG0 = 1500; // supersaturation a nucleus needs
const M0 = 48; // a nucleus's mass
const MMAX = 4095;
const BEDK = 1; // the bed's height in 1/256 row is its mass << BEDK
const KWN = 201;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// a face's flash against the angle to the lamp: |cos|^16 for a plate, |cos|^4 for a flake
const GLP = new Int32Array(1024);
const GLF = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  let c = SIN[(i + 256) & 1023];
  if (c < 0) c = -c;
  const c2 = (c * c) >> 14;
  const c4 = (c2 * c2) >> 14;
  const c8 = (c4 * c4) >> 14;
  const c16 = (c8 * c8) >> 14;
  GLP[i] = c16 >> 6;
  GLF[i] = (c4 * 160) >> 14;
}
function isqrt(n) {
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}
// the square root of a step's milliseconds, Q4, so random kicks add up the same at any frame rate
const SQ = new Int32Array(101);
for (let i = 0; i <= 100; i++) SQ[i] = isqrt(i * 256);
// a crystal's radius in sixteenths of a LED by its mass >> 5; a plate's area grows with its mass
const RAD = new Int32Array(128);
for (let i = 0; i < 128; i++) RAD[i] = 14 + ((isqrt(i * 32) * 26) >> 6);
// the soft disc a crystal is drawn with, by radius and squared distance >> 3, in sixteenths
const KW = new Int32Array(40 * KWN);
for (let r = 8; r <= 39; r++) {
  const R2 = r * r;
  for (let k = 0; k < KWN; k++) {
    const d2 = k * 8 + 4;
    const e = R2 - d2;
    KW[r * KWN + k] = e > 0 ? Math.floor((e * e * 255) / (R2 * R2)) : 0;
  }
}
// the cold under the surface and the warmth over the floor, by row, 0 to 4096
const TOPS = new Int32Array(H);
const BOTS = new Int32Array(H);
const PLY = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const t = y < 48 ? 48 - y : 0;
  TOPS[y] = Math.floor((t * t * 4096) / 2304);
  const b = y > 86 ? y - 86 : 0;
  BOTS[y] = Math.floor((b * b * 4096) / 1681);
  PLY[y] = Math.floor((y * y * 4096) / 16384);
}
// the hot plate's glow through the floor of the flask, by row
const HGL = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const b = y > 110 ? y - 110 : 0;
  HGL[y] = Math.floor((b * b * 255) / 289);
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    tms: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    nl: 3,
    lit: -1,
    // the crystals: position in 1/256 LED, mass (0 for none), face angle and
    // its drift in 1/65536 turn, rocking phase and pace
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    pm: new Int32Array(NP),
    pa: new Int32Array(NP),
    pw: new Int32Array(NP),
    pp: new Int32Array(NP),
    pf: new Int32Array(NP),
    ph: new Int32Array(NP), // how readily its faces take salt, 256 for an ordinary plate
    pu: new Int32Array(NP), // the eddy each crystal is caught in, 1/256 LED a second
    pv: new Int32Array(NP),
    free: new Int32Array(NP),
    nfree: 0,
    bed: new Int32Array(W),
    C: 0, // salt in the water
    stot: 0, // salt in the flask, water, crystals and bed together
    tg: 0, // the flask's temperature
    on: 0, // the plate's switch
    heat: 0, // how hot the plate runs, 0 to 4096
    tLo: 0,
    tHi: 0,
    cl: -1, // how long since this cooling's first plate came out, -1 before it
    o1: 0, // slow wanderers for the plume and the second pair of rolls
    o2: 0,
    o3: 0,
    xp: 32 * 256,
    CV: new Int32Array(W),
    SU: new Int32Array(W),
    CV2: new Int32Array(W),
    SU2: new Int32Array(W),
    SY: new Int32Array(H),
    CY: new Int32Array(H),
    SY2: new Int32Array(H),
    CY2: new Int32Array(H),
    PLX: new Int32Array(W),
    hb: 0,
    hp: 0,
    HZ: new Int32Array(GW * GH),
    HZ2: new Int32Array(GW * GH),
    LMAP: new Int32Array(GW * GH),
    ACB: new Uint16Array(W * H),
    ACG: new Uint16Array(W * H),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = rnd() & 0xffff;
  st.o1 = rnd() & 0xffff;
  st.o2 = rnd() & 0xffff;
  st.o3 = rnd() & 0xffff;
  for (let i = 0; i < NP; i++) st.free[i] = NP - 1 - i;
  st.nfree = NP;
  st.built = true;
}

// the light the lamps throw, per haze cell, 4096 for a lamp at arm's length
function light(st) {
  if (st.lit === st.nl) return;
  st.lit = st.nl;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const cx = gx * 4 + 2;
      const cy = gy * 4 + 2;
      let s = 0;
      for (let k = 0; k < st.nl; k++) {
        const dx = cx - LX[k];
        const dy = cy - LY[k];
        s += Math.floor((2400 * 4096) / (2400 + dx * dx + dy * dy));
      }
      st.LMAP[gy * GW + gx] = s > 12288 ? 12288 : s;
    }
}

// saturation at a LED: what the water there can hold
function satAt(st, xi, yi) {
  return st.tg - ((TOPS[yi] * TOPC) >> 12) + ((BOTS[yi] * st.hb) >> 12) + ((((st.PLX[xi] * PLY[yi]) >> 12) * st.hp) >> 12);
}

function spawn(st, x, y) {
  if (st.nfree === 0) return;
  const i = st.free[--st.nfree];
  if (st.cl < 0) st.cl = 0;
  st.px[i] = x;
  st.py[i] = y;
  st.pm[i] = M0;
  st.C -= M0;
  st.pa[i] = rnd() & 0xffff;
  st.pw[i] = (rnd() % 61) - 30;
  st.pp[i] = rnd() & 0xffff;
  st.pf[i] = 14 + (rnd() % 20);
  st.pu[i] = 0;
  st.pv[i] = 0;
  // a few nuclei come out with faces that take salt far faster than the rest
  const h = rnd() & 255;
  st.ph[i] = 48 + ((((h * h) >> 8) * h) >> 6);
}

function kill(st, i) {
  st.pm[i] = 0;
  st.free[st.nfree++] = i;
}

function thermostat(st, ms) {
  const g = st.k1s;
  // the flask loses heat to the room with a time constant of 90 s at -1, 40 s at 0 and 13 s at 1
  const coolk = g < 0 ? 26 + ((g * 14) >> 12) : 26 + ((g * 54) >> 12);
  st.tg -= (((st.tg - TAMB) >> 4) * ms * coolk) >> 16;
  // the plate warms the flask toward a mark well above any the thermostat stops at
  st.tg += (((((THOT - st.tg) >> 4) * ms * coolk) >> 15) * st.heat) >> 12;
  if (st.on) {
    st.heat += ms * 2;
    if (st.heat > 4096) st.heat = 4096;
    if (st.tg > st.tHi) {
      st.on = 0;
      st.tLo = 46000 + (rnd() % 16000);
    }
  } else {
    st.heat -= ms * 3;
    if (st.heat < 0) st.heat = 0;
    if (st.cl >= 0) st.cl += ms;
    if (st.tg < st.tLo) {
      st.on = 1;
      st.cl = -1;
      // now and then the thermostat sticks and the plate runs far past its mark
      st.tHi = (rnd() & 7) === 0 ? 100000 : 78000 + (rnd() % 18000);
    }
  }
}

// the water's turning: two rolls that meet in a rising plume over the plate,
// and a weaker second pair that wanders in strength and sign
function flow(st, ms) {
  st.o1 = (st.o1 + ms * 3) & 0xffff;
  st.o2 = (st.o2 + ms * 7) & 0xffff;
  st.o3 = (st.o3 + ms * 5) & 0xffff;
  const g3 = st.k3s;
  let V = g3 < 0 ? 768 + ((g3 * 700) >> 12) : 768 + ((g3 * 2304) >> 12);
  V += (V * st.heat) >> 12;
  const swing = g3 > 0 ? 3072 + ((g3 * 2048) >> 12) : 3072 + ((g3 * 2560) >> 12);
  st.xp = 32 * 256 + ((swing * SIN[st.o1 >> 6]) >> 14) + ((1280 * SIN[st.o2 >> 6]) >> 14);
  const xp = st.xp;
  const UL = (V * xp) >> 15;
  const UR = (V * (W * 256 - xp)) >> 15;
  for (let x = 0; x < W; x++) {
    const xc = x * 256 + 128;
    if (xc < xp) {
      const t = ((xc * 512) / xp) | 0;
      st.CV[x] = (V * SIN[(t + 256) & 1023]) >> 14;
      st.SU[x] = -((UL * SIN[t & 1023]) >> 14);
    } else {
      const t = (((xc - xp) * 512) / (W * 256 - xp)) | 0;
      st.CV[x] = -((V * SIN[(t + 256) & 1023]) >> 14);
      st.SU[x] = (UR * SIN[t & 1023]) >> 14;
    }
    const B = (((V * SIN[st.o3 >> 6]) >> 14) * 3) >> 3;
    const t2 = x * 16 + 8;
    st.CV2[x] = (B * SIN[(t2 + 256) & 1023]) >> 14;
    st.SU2[x] = -((((B * SIN[t2 & 1023]) >> 14) * 1) >> 1);
    const d = xc - xp;
    const ad = d < 0 ? -d : d;
    const f = ad < 2048 ? 2048 - ad : 0;
    st.PLX[x] = (f * f) >> 10;
  }
  for (let y = 0; y < H; y++) {
    const t = y * 4 + 2;
    st.SY[y] = SIN[t];
    st.CY[y] = SIN[(t + 256) & 1023];
    const t2 = y * 8 + 4;
    st.SY2[y] = SIN[t2 & 1023];
    st.CY2[y] = SIN[(t2 + 256) & 1023];
  }
  st.hb = (st.heat * 26000) >> 12;
  st.hp = (st.heat * 22000) >> 12;
}

function nucleate(st, ms) {
  const g = st.k1s;
  const tries = ((g < 0 ? 160 + ((g * 140) >> 12) : 160 + ((g * 480) >> 12)) * ms) >> 5;
  const gain = g < 0 ? 64 + ((g * 58) >> 12) : 64 + ((g * 448) >> 12);
  for (let n = 0; n < tries; n++) {
    const r = rnd();
    const xi = r & 63;
    const yi = (r >>> 6) & 127;
    const s = st.C - satAt(st, xi, yi) - SIG0;
    if (s <= 0) continue;
    if ((rnd() & 0xffff) < ((s * gain) >> 4)) spawn(st, xi * 256 + ((r >>> 13) & 255), yi * 256 + ((r >>> 21) & 255));
  }
}

function crystals(st, ms) {
  const bed = st.bed;
  for (let i = 0; i < NP; i++) {
    let m = st.pm[i];
    if (!m) continue;
    let x = st.px[i];
    let y = st.py[i];
    const xi = x >> 8;
    const yi = y >> 8;
    const r = RAD[m >> 5];
    // grows where the water holds more than it can keep, dissolves where it holds less
    const sig = st.C - satAt(st, xi, yi);
    // rounded at random so slow growth still adds up
    let dm = sig > 0 ? ((((((sig * r) >> 8) * st.ph[i]) >> 4) * ms + (rnd() & 0x1ffff)) >> 17) : (sig * r * ms + (rnd() & 0x3fffff)) >> 22;
    if (m + dm > MMAX) dm = MMAX - m;
    if (m + dm <= 0) {
      st.C += m;
      kill(st, i);
      continue;
    }
    m += dm;
    st.C -= dm;
    st.pm[i] = m;
    // rocks as it falls, gliding to one side and back
    st.pp[i] = (st.pp[i] + st.pf[i] * ms) & 0xffff;
    const s = SIN[st.pp[i] >> 6];
    st.pa[i] = (st.pa[i] + st.pw[i] * ms) & 0xffff;
    const rr = r - 14;
    const vs = 140 + rr * 60 + rr * rr * 3;
    // small eddies push it about, the fine flakes most
    const kk = (SQ[ms] * (256 - rr * 7)) >> 8;
    st.pu[i] += (((rnd() & 127) - 64) * kk) >> 4;
    st.pv[i] += (((rnd() & 127) - 64) * kk) >> 4;
    st.pu[i] -= (st.pu[i] * ms) >> 9;
    st.pv[i] -= (st.pv[i] * ms) >> 9;
    const u = ((st.SU[xi] * st.CY[yi]) >> 14) + ((st.SU2[xi] * st.CY2[yi]) >> 14) + ((rr * 40 * s) >> 14) + st.pu[i];
    const v = ((st.CV[xi] * st.SY[yi]) >> 14) + ((st.CV2[xi] * st.SY2[yi]) >> 14) + vs + st.pv[i];
    x += (u * ms * 1049) >> 20;
    y += (v * ms * 1049) >> 20;
    if (x < 128) x = 128;
    if (x > W * 256 - 129) x = W * 256 - 129;
    if (y < 0) y = 0;
    const nx = x >> 8;
    // settles on the bed
    if (y >= H * 256 - (bed[nx] << BEDK) - 128) {
      bed[nx] += m;
      kill(st, i);
      continue;
    }
    st.px[i] = x;
    st.py[i] = y;
  }
}

function bedwork(st, ms) {
  const bed = st.bed;
  for (let x = 0; x < W; x++) {
    let h = bed[x] >> (8 - BEDK);
    if (h > H - 1) h = H - 1;
    const sig = st.C - satAt(st, x, H - 1 - h);
    let d = (sig * ms) >> 17;
    if (bed[x] + d < 0) d = -bed[x];
    bed[x] += d;
    st.C -= d;
  }
  // a slope steeper than the bed can hold slides
  for (let x = 0; x < W - 1; x++) {
    const d = bed[x] - bed[x + 1];
    if (d > 72) {
      const t = (d - 72) >> 2;
      bed[x] -= t;
      bed[x + 1] += t;
    } else if (d < -72) {
      const t = (-d - 72) >> 2;
      bed[x] += t;
      bed[x + 1] -= t;
    }
  }
}

function step(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  thermostat(st, ms);
  flow(st, ms);
  nucleate(st, ms);
  crystals(st, ms);
  bedwork(st, ms);
}

function salt(st) {
  const g = st.k4s;
  const want = g < 0 ? 122000 + ((g * 40000) >> 12) : 122000 + ((g * 60000) >> 12);
  st.C += want - st.stot;
  st.stot = want;
  if (st.C < 0) st.C = 0;
}

// the flask as it stood when the panel came on: some time after the plate last cut out
function prefill(st) {
  st.tg = 150000;
  st.on = 0;
  st.tLo = 52000;
  st.C = st.stot;
  let guard = 0;
  while (guard < 6000) {
    guard++;
    step(st, 40);
    if (guard > 1000 && !st.on && st.cl >= 14000) break;
  }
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
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  st.nl = NLAMP[Math.floor(k2 + 0.5)];
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  salt(st);
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  light(st);
  const ACB = st.ACB;
  const ACG = st.ACG;
  ACB.fill(0);
  ACG.fill(0);
  const HZ = st.HZ;
  HZ.fill(0);
  const nl = st.nl;
  for (let i = 0; i < NP; i++) {
    const m = st.pm[i];
    if (!m) continue;
    const x = st.px[i];
    const y = st.py[i];
    const r = RAD[m >> 5];
    // the fine flakes light the water round them, shared among the four nearest cells
    {
      const c = 32 + (m >> 4);
      const fx = x - 512;
      const fy = y - 512;
      let gx0 = fx >> 10;
      let gy0 = fy >> 10;
      const wx = fx & 1023;
      const wy = fy & 1023;
      let gx1 = gx0 + 1;
      let gy1 = gy0 + 1;
      if (gx0 < 0) gx0 = 0;
      if (gy0 < 0) gy0 = 0;
      if (gx1 > GW - 1) gx1 = GW - 1;
      if (gy1 > GH - 1) gy1 = GH - 1;
      HZ[gy0 * GW + gx0] += (c * (1024 - wx) * (1024 - wy)) >> 20;
      HZ[gy0 * GW + gx1] += (c * wx * (1024 - wy)) >> 20;
      HZ[gy1 * GW + gx0] += (c * (1024 - wx) * wy) >> 20;
      HZ[gy1 * GW + gx1] += (c * wx * wy) >> 20;
    }
    const rr = r - 14;
    // its face, rocking about the angle it drifts to
    const ang = (st.pa[i] >> 6) + ((140 * SIN[st.pp[i] >> 6]) >> 14);
    // as bright as the lamps make the water round it, and flashing when its face turns to one of them
    let lt = 24 + ((st.LMAP[(y >> 10) * GW + (x >> 10)] * 15) >> 8);
    if (lt > 448) lt = 448;
    let gl = 0;
    if (rr < 3) for (let k = 0; k < nl; k++) gl += GLF[(ang - LANG[k]) & 1023];
    else for (let k = 0; k < nl; k++) gl += GLP[(ang - LANG[k]) & 1023];
    gl = (((gl * (4 + rr)) >> 2) * lt) >> 8;
    const body = ((72 + rr * 5) * lt) >> 8;
    // a plate seen from the side: flat when it lies level at the bottom of its swing, round when it tips
    let sy = 256;
    if (rr >= 4) {
      const s = SIN[st.pp[i] >> 6];
      sy = 256 + (((16384 - (s < 0 ? -s : s)) * 512) >> 14);
    }
    const x16 = x >> 4;
    const y16 = y >> 4;
    let X0 = (x16 - r) >> 4;
    let X1 = (x16 + r) >> 4;
    let Y0 = (y16 - r) >> 4;
    let Y1 = (y16 + r) >> 4;
    if (X0 < 0) X0 = 0;
    if (X1 > W - 1) X1 = W - 1;
    if (Y0 < 0) Y0 = 0;
    if (Y1 > H - 1) Y1 = H - 1;
    const R2 = r * r;
    const kb = r * KWN;
    for (let Y = Y0; Y <= Y1; Y++) {
      const dye = ((Y * 16 + 8 - y16) * sy) >> 8;
      for (let X = X0; X <= X1; X++) {
        const dx = X * 16 + 8 - x16;
        const d2 = dx * dx + dye * dye;
        if (d2 >= R2) continue;
        const w = KW[kb + (d2 >> 3)];
        const p = Y * W + X;
        const b = ACB[p] + ((w * body) >> 8);
        ACB[p] = b > 65535 ? 65535 : b;
        const gg = ACG[p] + ((w * gl) >> 8);
        ACG[p] = gg > 65535 ? 65535 : gg;
      }
    }
  }
  // the fog spreads a little
  const HZ2 = st.HZ2;
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const c = gy * GW + gx;
      const l = gx > 0 ? HZ[c - 1] : HZ[c];
      const rgt = gx < GW - 1 ? HZ[c + 1] : HZ[c];
      HZ2[c] = (l + 2 * HZ[c] + rgt) >> 2;
    }
  for (let gy = 0; gy < GH; gy++)
    for (let gx = 0; gx < GW; gx++) {
      const c = gy * GW + gx;
      const u = gy > 0 ? HZ2[c - GW] : HZ2[c];
      const d = gy < GH - 1 ? HZ2[c + GW] : HZ2[c];
      const v = (((u + 2 * HZ2[c] + d) >> 2) * st.LMAP[c]) >> 12;
      HZ[c] = v;
    }
  const heat = st.heat;
  const bed = st.bed;
  const sl = (st.tms >>> 7) & 1023;
  for (let y = 0; y < H; y++) {
    const gy0 = y >> 2;
    const gy1 = gy0 < GH - 1 ? gy0 + 1 : gy0;
    const fy = y & 3;
    const hg = (HGL[y] * heat) >> 12;
    for (let x = 0; x < W; x++) {
      const gx0 = x >> 2;
      const gx1 = gx0 < GW - 1 ? gx0 + 1 : gx0;
      const fx = x & 3;
      const hz =
        ((HZ[gy0 * GW + gx0] * (4 - fx) + HZ[gy0 * GW + gx1] * fx) * (4 - fy) + (HZ[gy1 * GW + gx0] * (4 - fx) + HZ[gy1 * GW + gx1] * fx) * fy) >> 4;
      const hv = hz > 900 ? 900 : hz;
      let r = 4 + ((hv * 64) >> 6) + ((hg * 140) >> 8);
      let g = 2 + ((hv * 50) >> 6) + ((hg * 60) >> 8);
      let b = 1 + ((hv * 14) >> 6) + ((hg * 8) >> 8);
      const p = y * W + x;
      const bo = ACB[p];
      const gl = ACG[p];
      r += (bo * 255 + gl * 255) >> 8;
      g += (bo * 168 + gl * 236) >> 8;
      b += (bo * 22 + gl * 170) >> 8;
      // the bed of settled plates
      const bh = bed[x] << BEDK;
      const top = H * 256 - bh;
      if (y * 256 + 256 > top) {
        const dep = H - 1 - y;
        const hh = hash(x, dep, 77);
        const f = GLP[((hh & 1023) + sl) & 1023];
        let k = 120 + ((f * 3) >> 1);
        if (y * 256 < top) k = (k * (y * 256 + 256 - top)) >> 8;
        r += (k * 200) >> 8;
        g += (k * 136) >> 8;
        b += (k * 22) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
