// ===== Patternflow pattern =====
// Title:   Shade Wheel
// Family:  shadeherd
// Idea:    A herd keeps to the shadow of a lone tree under a sun that never sets, so as the shadow wheels round the trunk the cows shuffle after it, strung along it when it is long and packed tight when it is short, and a passing cloud lets them out to graze until the sun comes back.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 584; after cattle that follow the shade of a single field tree through a hot day
// Round:   584
// ===============================
// @matrix 64x128
// @knobs Rank=-1..1, Herd=0..4, Heat=-1..1, Clouds=-1..1
//
// Knob 1: Rank. How strict the pecking order is. At -1 there is none: the cows pack in wherever there is room and the shade holds as many as can touch. At the opening a loose order. At 1 the big cows hold the middle of the shade, keep the others at a distance and now and then butt one out, so the low cows stand in a ring in the sun round the edge.
// Knob 2: Herd. How many cows: 3, 5, 8 at the opening, 12 or 16. A small herd fits in any shadow; a big one spills out of it at noon.
// Knob 3: Heat. How hot the day is. At -1 a cool green day: the cows graze over the whole field and only a few stand under the tree. At the opening a warm day on dry grass: they keep to the shade and go out to graze one at a time when they get hungry. At 1 the grass is straw and none of them leaves the shade.
// Knob 4: Clouds. How much cloud crosses the sun. At -1 none. At the opening a cloud now and then, and while its shadow lies on the herd the cows wander out to graze. At 1 a broken sky, cloud shadows sweeping the field one after another and the herd scattering and gathering under them.
//
// The sun. It goes round the sky once in seven minutes and never sets, lowest at the bottom
// of the panel and highest at the top, so the tree's shadow wheels round the trunk: long and
// thin up the panel when the sun is low, short and round below the tree when it is high, and
// in between off to one side. The crown is a flat, lobed dome; its shadow is the crown slid
// away from the sun and drawn out by its thickness, with flecks of sun where the leaves are
// thin, and the trunk's shadow joins the two when the sun is low.
//
// The herd. Each cow wants shade as much as the day is hot. Standing in the sun it walks to
// the nearest point of the shadow's long axis; in the shade it rests, turns now and then and
// swishes its tail. Cows keep a body's length apart, and the lower a cow's rank the further
// it keeps from the cows above it, so a strict order leaves the low ones at the edge. A
// resting cow grows hungry and goes out to graze, head down, for a while; under a cloud the
// field is cool and they all may. When the shadow moves off a cow it gets up and follows.
//
// The light. Direct sun is warm and low at the bottom of the day and whiter at the top; the
// shade is lit only by the sky. Cows are lit as rounded backs, their shadows thrown with the
// tree's. The grass is green on a cool day and straw on a hot one, worn to earth under the
// tree where the herd has stood.
//
// The device twin, shade-wheel.h, draws the same frames: every number is an integer, the sine
// table comes from Bhaskara's approximation, arctangent from a quadratic, square roots bit by
// bit, the clock counts 60 ticks a second and the one random generator is a xorshift.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 3600; // ticks run before the first frame
const DAYT = 25200; // ticks in a day: seven minutes
const PHS = 170433; // 2^32 / DAYT
const NC = 16; // cows at most
const COUNTS = [3, 5, 8, 12, 16];
const NK = 4; // clouds
const NPF = 3; // puffs in a cloud
const CN = 48; // crown table side, LEDs
const CO = 24; // the trunk's place in it
const TX = 32 << 8, TY = 64 << 8; // the trunk, Q8
const CX0 = 32 - CO, CY0 = 64 - CO; // the crown table's corner on the panel
// the cows' coats: cream, white, fawn, red, dun and black
const PAL = [236, 222, 190, 244, 240, 230, 206, 158, 100, 160, 86, 52, 186, 160, 126, 52, 46, 44];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

// arctangent of t/256 for t 0..256, in 1/65536 of a turn
const ATN = new Int32Array(257);
for (let t = 0; t <= 256; t++) ATN[t] = ((8192 * t) >> 8) + ((2847 * t * (256 - t)) >> 16);

function iatan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  let a;
  if (ax >= ay) a = ATN[((ay * 256) / ax) | 0];
  else a = 16384 - ATN[((ax * 256) / ay) | 0];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0, bit = 1 << 30;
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

// a sphere's height over its disc: SQ[e] = 256 sqrt(1 - e/256)
const SQ = new Int32Array(257);
for (let e = 0; e <= 256; e++) SQ[e] = isqrt((256 - e) * 256);

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a fixed hash of a place, for the grass and the leaves
function hash2(x, y, k) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function newState() {
  return {
    init: 0, acc: 0, rs: 1, n: 8, ph: 0, sd: 0,
    rk: 256, hv: 256, cv: 256, hvOld: -1,
    // the sun this tick
    ax: 0, ay: 0, d8: 0, h8: 0, hgt: 0, sinE: 0, cosE: 0,
    // the crown
    OP: new Uint8Array(CN * CN), NXc: new Int8Array(CN * CN), NYc: new Int8Array(CN * CN), NZc: new Int8Array(CN * CN),
    LV: new Uint8Array(CN * CN), CA: new Uint8Array(CN * CN), LOB: new Int32Array(8),
    // the cows
    PX: new Int32Array(NC), PY: new Int32Array(NC), VX: new Int32Array(NC), VY: new Int32Array(NC),
    HD: new Int32Array(NC), HT: new Int32Array(NC), RK: new Int32Array(NC), CC: new Int32Array(NC),
    ST: new Int32Array(NC), TM: new Int32Array(NC), HU: new Int32Array(NC), HL: new Int32Array(NC),
    TL: new Int32Array(NC), GZ: new Int32Array(NC), MV: new Int32Array(NC), SL: new Int32Array(NC),
    // the clouds: each three puffs
    KX: new Int32Array(NK), KY: new Int32Array(NK), KV: new Int32Array(NK), KD: new Int32Array(NK), KON: new Int32Array(NK),
    PFX: new Int32Array(NK * NPF), PFY: new Int32Array(NK * NPF), PRX: new Int32Array(NK * NPF), PRY: new Int32Array(NK * NPF),
    knext: 0,
    FB: new Uint8Array(W * H * 3), ALB: new Uint8Array(W * H * 3), LIT: new Uint8Array(W * H),
  };
}

// ---- the tree ----

function crown(s) {
  for (let k = 0; k < 4; k++) s.LOB[k] = rnd(s) & 65535;
  // the clumps of leaves: a value noise on a 3 LED lattice
  const CL = new Int32Array(18 * 18);
  for (let i = 0; i < 18 * 18; i++) CL[i] = rndi(s, 256);
  const CU = new Int32Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const gx = i * 85, gy = j * 85; // 1/3 of a lattice step in Q8
      const ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
      const a = CL[iy * 18 + ix] * (256 - fx) + CL[iy * 18 + ix + 1] * fx;
      const b = CL[(iy + 1) * 18 + ix] * (256 - fx) + CL[(iy + 1) * 18 + ix + 1] * fx;
      CU[j * CN + i] = (a * (256 - fy) + b * fy) >> 16;
    }
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const o = j * CN + i;
      const dx = ((i - CO) << 8) + 128, dy = ((j - CO) << 8) + 128;
      const th = iatan2(dy, dx);
      let r = 3328;
      r += (sinF(3 * th + s.LOB[0]) * 280) >> 14;
      r += (sinF(5 * th + s.LOB[1]) * 190) >> 14;
      r += (sinF(2 * th + s.LOB[2]) * 160) >> 14;
      r += (sinF(7 * th + s.LOB[3]) * 110) >> 14;
      const d = isqrt(dx * dx + dy * dy);
      const hh = hash2(i, j, 7) & 255;
      let al = r - d + 128 + ((hh - 128) >> 1);
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      s.CA[o] = al;
      // the dome, and the clumps on it
      const e = d >= r ? 256 : ((d * d) / ((r * r) >> 8)) | 0;
      const z = SQ[e > 256 ? 256 : e];
      const cu = CU[o];
      const gxx = i > 0 && i < CN - 1 ? CU[o + 1] - CU[o - 1] : 0;
      const gyy = j > 0 && j < CN - 1 ? CU[o + CN] - CU[o - CN] : 0;
      let nx = ((dx * 160) / r | 0) - gxx * 2, ny = ((dy * 160) / r | 0) - gyy * 2, nz = 60 + ((z * 140) >> 8);
      const nl = isqrt(nx * nx + ny * ny + nz * nz) || 1;
      s.NXc[o] = (nx * 127) / nl | 0;
      s.NYc[o] = (ny * 127) / nl | 0;
      s.NZc[o] = (nz * 127) / nl | 0;
      // thin places in the leaves let the sun through
      let op = 255;
      if (cu < 70) op = 120 + cu + (hh >> 2);
      if (op > 255) op = 255;
      s.OP[o] = (al * op) >> 8;
      s.LV[o] = (cu >> 1) + (hh >> 2);
    }
}

// where the sun stands this tick
function sunSet(s) {
  const a = s.ph >>> 16;
  const c = cosF(a), sn = sinF(a);
  s.ax = sn; // the way the shadow points, Q14: up the panel when the sun is lowest
  s.ay = -c;
  s.d8 = 3584 + ((3456 * c) >> 14) + ((3712 * ((c * c) >> 14)) >> 14); // crown shadow's offset, Q8: 42 LEDs at the lowest sun, 14 to the side, 15 at the highest
  s.h8 = ((s.d8 * 5) / 28) | 0; // half its drawn-out length
  s.hgt = (16384 - c) >> 7; // 0 at the lowest sun, 256 at the highest
  s.sinE = 75 + ((s.hgt * 130) >> 8);
  s.cosE = isqrt(65536 - s.sinE * s.sinE);
}

// the shadow of the tree at a point given along and across the shadow's line, Q8 from the trunk
function shadeUV(s, u, v) {
  let uu = u - s.d8;
  if (uu > s.h8) uu -= s.h8;
  else if (uu < -s.h8) uu += s.h8;
  else uu = 0;
  const px = ((uu * s.ax - v * s.ay) >> 14) + (CO << 8) - 128;
  const py = ((uu * s.ay + v * s.ax) >> 14) + (CO << 8) - 128;
  let sh = 0;
  const ix = px >> 8, iy = py >> 8;
  if (ix >= 0 && iy >= 0 && ix < CN - 1 && iy < CN - 1) {
    const fx = px & 255, fy = py & 255, o = iy * CN + ix;
    const a = s.OP[o] * (256 - fx) + s.OP[o + 1] * fx;
    const b = s.OP[o + CN] * (256 - fx) + s.OP[o + CN + 1] * fx;
    sh = (a * (256 - fy) + b * fy) >> 16;
  }
  // the trunk's shadow, from its foot to the crown's
  if (u > 0 && u < s.d8 - s.h8) {
    const av = v < 0 ? -v : v;
    if (av < 400) {
      const t = 255 - ((av * 255) / 400 | 0);
      if (t > sh) sh = t;
    }
  }
  return sh;
}

function shadeAt(s, x8, y8) {
  const qx = x8 - TX, qy = y8 - TY;
  return shadeUV(s, (qx * s.ax + qy * s.ay) >> 14, (qy * s.ax - qx * s.ay) >> 14);
}

// ---- the clouds ----

function newCloud(s, k) {
  const cv = s.cv;
  s.KON[k] = 1;
  s.KD[k] = 120 + rndi(s, 60) + ((cv * 50) >> 9);
  const big = 10 + ((cv * 12) >> 9);
  s.KV[k] = 14 + rndi(s, 10); // Q8 a tick
  s.KY[k] = rndi(s, H) << 8;
  let ext = 0;
  for (let p = 0; p < NPF; p++) {
    const q = k * NPF + p;
    s.PRX[q] = (big + rndi(s, big)) << 8;
    s.PRY[q] = (8 + rndi(s, big)) << 8;
    s.PFX[q] = (rndi(s, 3 * big) - big) << 8;
    s.PFY[q] = (rndi(s, 2 * big) - big) << 8;
    const e = s.PFX[q] + s.PRX[q];
    if (e > ext) ext = e;
  }
  s.KX[k] = -ext - 256;
}

// how much of the sun a cloud takes at a point, 0..255
function cloudAt(s, x8, y8) {
  let best = 0;
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      const dx = (x8 - s.KX[k] - s.PFX[q]) >> 4, dy = (y8 - s.KY[k] - s.PFY[q]) >> 4;
      const rx = s.PRX[q] >> 4, ry = s.PRY[q] >> 4;
      if (dx >= rx || dx <= -rx || dy >= ry || dy <= -ry) continue;
      const e = (((dx * dx) << 6) / ((rx * rx) >> 6) | 0) + (((dy * dy) << 6) / ((ry * ry) >> 6) | 0); // Q12
      if (e >= 4096) continue;
      let c = ((4096 - e) * 5) >> 1;
      if (c > 4096) c = 4096;
      c = (c * s.KD[k]) >> 12;
      if (c > best) best = c;
    }
  }
  return best;
}

// ---- the herd ----

function cowAt(s, i, edge) {
  if (edge) {
    // walks in from a side
    s.PX[i] = (rndi(s, 2) ? -6 : W + 6) << 12;
    s.PY[i] = (16 + rndi(s, H - 32)) << 12;
  } else {
    s.PX[i] = (6 + rndi(s, W - 12)) << 12;
    s.PY[i] = (8 + rndi(s, H - 16)) << 12;
  }
  s.VX[i] = 0;
  s.VY[i] = 0;
  s.HD[i] = rnd(s) & 65535;
  s.HT[i] = s.HD[i];
  s.RK[i] = rndi(s, 256);
  const c = rndi(s, 16);
  s.CC[i] = c < 4 ? 0 : c < 7 ? 1 : c < 10 ? 2 : c < 13 ? 3 : c < 15 ? 4 : 5;
  s.ST[i] = 1;
  s.TM[i] = 0;
  s.HU[i] = rndi(s, 3000);
  s.HL[i] = 0;
  s.TL[i] = rndi(s, 600);
  s.GZ[i] = rnd(s) & 65535;
  s.MV[i] = 0;
  s.SL[i] = rndi(s, 1536) - 768;
}

function tick(s) {
  s.ph = (s.ph + PHS) >>> 0;
  sunSet(s);
  // clouds drift across from the left and a new one comes now and then
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    s.KX[k] += s.KV[k];
    let gone = 1;
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      if (s.KX[k] + s.PFX[q] - s.PRX[q] < (W << 8)) gone = 0;
    }
    if (gone) s.KON[k] = 0;
  }
  if (s.knext > 0) s.knext--;
  else if (s.cv > 0) {
    for (let k = 0; k < NK; k++)
      if (!s.KON[k]) {
        newCloud(s, k);
        break;
      }
    const gap = 6000 - ((s.cv * 5400) >> 9);
    s.knext = gap + rndi(s, gap);
  }
  const want = s.hv >> 1; // 0..256: how much a cow wants shade
  const strict = s.rk; // 0..512
  const n = s.n;
  for (let i = 0; i < n; i++) {
    const x8 = s.PX[i] >> 4, y8 = s.PY[i] >> 4;
    const tree = shadeAt(s, x8, y8), cl = cloudAt(s, x8, y8);
    const lit = 255 - (tree > cl ? tree : cl);
    const stress = (lit * want) >> 8; // how hot it is where it stands
    const field = ((255 - cl) * want) >> 8; // how hot it would be in the open
    let st = s.ST[i];
    // decide
    if (st === 3) {
      if (--s.TM[i] <= 0) st = 1;
    } else if (st === 2) {
      s.TM[i]--;
      if (s.TM[i] <= 0) {
        if (field > 70) st = 1;
        else s.TM[i] = 600 + rndi(s, 900);
      } else if (stress > 170) st = 1;
    } else {
      s.HU[i]++;
      if (field < 45 && rndi(s, 64) === 0) {
        st = 2;
        s.TM[i] = 600 + rndi(s, 900);
      } else if (s.HU[i] > 2400 + ((want * want) >> 3)) {
        st = 2;
        s.HU[i] = rndi(s, 600);
        s.TM[i] = 600 + rndi(s, 900);
        s.GZ[i] = (s.HD[i] + 32768 + rndi(s, 16384) - 8192) & 65535;
      } else if (st === 0) {
        if (stress > 110) {
          if (++s.TM[i] > 45) st = 1;
        } else s.TM[i] = 0;
      }
    }
    // where it would walk
    let dvx = 0, dvy = 0;
    if (st === 1) {
      // to the nearest point of the shadow's long axis
      const qx = x8 - TX, qy = y8 - TY;
      let u = (qx * s.ax + qy * s.ay) >> 14;
      const lo = s.d8 - s.h8 - 1024, hi = s.d8 + s.h8 + 1024;
      u = u < lo ? lo : u > hi ? hi : u;
      const v = s.SL[i];
      const tx = TX + ((u * s.ax - v * s.ay) >> 14), ty = TY + ((u * s.ay + v * s.ax) >> 14);
      const dx = (tx - x8) >> 2, dy = (ty - y8) >> 2; // Q6
      const d = isqrt(dx * dx + dy * dy);
      if (d < 160 || (lit < 60 && d < 640)) {
        st = 0;
        s.TM[i] = 0;
      } else {
        let sp = stress > 140 && d > 1280 ? 200 : 136;
        if (d < 256) sp = (sp * d) >> 8;
        dvx = ((dx * sp) / d) | 0;
        dvy = ((dy * sp) / d) | 0;
      }
    } else if (st === 2) {
      // grazing: a slow step now and then, head down, turning a little
      if (s.MV[i] > 0) {
        s.MV[i]--;
        dvx = (cosF(s.GZ[i]) * 48) >> 14;
        dvy = (sinF(s.GZ[i]) * 48) >> 14;
      } else if (rndi(s, 90) === 0) {
        s.MV[i] = 40 + rndi(s, 120);
        s.GZ[i] = (s.GZ[i] + rndi(s, 24576) - 12288) & 65535;
      }
    } else if (st === 3) {
      dvx = s.VX[i];
      dvy = s.VY[i];
    }
    // keep a body's length apart, further from the cows above it
    const r0 = 1536 - 128 + ((strict * 256) >> 9); // Q8: 5.5 to 6.5 LEDs
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = x8 - (s.PX[j] >> 4), dy = y8 - (s.PY[j] >> 4);
      if (dx > 4096 || dx < -4096 || dy > 4096 || dy < -4096) continue;
      let rr = r0;
      const dr = s.RK[j] - s.RK[i];
      if (dr > 0) rr += (r0 * ((dr * strict) >> 9)) >> 8;
      if (dx * dx + dy * dy >= rr * rr) continue;
      const d = isqrt(dx * dx + dy * dy) || 1;
      const push = (((rr - d) * 160) / rr) | 0;
      dvx += ((dx * push) / d) | 0;
      dvy += ((dy * push) / d) | 0;
      // a strict boss butts a low cow out now and then
      if (dr > 60 && strict > 256 && st !== 3 && d < rr - 256 && rndi(s, 4096) < ((strict - 256) >> 7)) {
        st = 3;
        s.TM[i] = 50 + rndi(s, 60);
        s.VX[i] = ((dx * 300) / d) | 0;
        s.VY[i] = ((dy * 300) / d) | 0;
      }
    }
    // the field's edges and the trunk
    const m = 5 << 8;
    if (x8 < m) dvx += (m - x8) >> 2;
    if (x8 > (W << 8) - m) dvx -= (x8 - (W << 8) + m) >> 2;
    if (y8 < m) dvy += (m - y8) >> 2;
    if (y8 > (H << 8) - m) dvy -= (y8 - (H << 8) + m) >> 2;
    {
      const dx = x8 - TX, dy = y8 - TY;
      if (dx < 768 && dx > -768 && dy < 768 && dy > -768) {
        dvx += dx >> 3;
        dvy += dy >> 3;
      }
    }
    s.ST[i] = st;
    if (st === 3) {
      s.VX[i] = (s.VX[i] * 250) >> 8;
      s.VY[i] = (s.VY[i] * 250) >> 8;
    } else {
      s.VX[i] += (dvx - s.VX[i]) >> 3;
      s.VY[i] += (dvy - s.VY[i]) >> 3;
    }
    s.PX[i] += s.VX[i];
    s.PY[i] += s.VY[i];
    // the head follows the walk; a resting cow turns now and then
    const vx = s.VX[i], vy = s.VY[i];
    if (vx * vx + vy * vy > 900) s.HT[i] = iatan2(vy, vx);
    else if (st === 0 && rndi(s, 500) === 0) s.HT[i] = (s.HD[i] + rndi(s, 24576) - 12288) & 65535;
    const dh = ((s.HT[i] - s.HD[i] + 32768) & 65535) - 32768;
    s.HD[i] = (s.HD[i] + (dh >> 4)) & 65535;
    s.HL[i] = st === 2 ? 1 : 0;
    if (--s.TL[i] < 0) s.TL[i] = 120 + rndi(s, 400);
  }
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

function grass(s) {
  // value noise on an 8 LED lattice, fine noise on top, and earth worn bare under the tree
  const hv = s.hv;
  const ALB = s.ALB;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = x * 32, gy = y * 32; // Q8 of the lattice
      const ix = gx >> 8, iy = gy >> 8, fx = gx & 255, fy = gy & 255;
      const h00 = hash2(ix, iy, s.sd) & 255, h10 = hash2(ix + 1, iy, s.sd) & 255;
      const h01 = hash2(ix, iy + 1, s.sd) & 255, h11 = hash2(ix + 1, iy + 1, s.sd) & 255;
      const a = h00 * (256 - fx) + h10 * fx, b = h01 * (256 - fx) + h11 * fx;
      const lo = (a * (256 - fy) + b * fy) >> 16; // 0..255, broad
      const hf = hash2(x, y, s.sd + 1);
      const fine = (hash2(x >> 1, y >> 1, s.sd + 2) & 31) - 16 + (hf & 15) - 8;
      // dry: straw; wet: green; a patch's own dryness from the broad noise
      let dry = hv - 128 + ((lo - 128) >> 1);
      dry = dry < 0 ? 0 : dry > 512 ? 512 : dry;
      let r = 104 + ((dry * 98) >> 9) + (fine >> 1);
      let g = 150 + ((dry * 8) >> 9) + (fine >> 1);
      let b2 = 52 + ((dry * 22) >> 9) + (fine >> 2);
      // tussocks: a darker clump here and there
      if ((hash2(x >> 1, y >> 1, s.sd + 3) & 255) < 12) {
        r = (r * 180) >> 8;
        g = (g * 190) >> 8;
        b2 = (b2 * 170) >> 8;
      }
      // the worn ground round the trunk
      const dx = (x << 8) + 128 - TX, dy = (y << 8) + 128 - TY;
      const dd = isqrt(dx * dx + dy * dy) >> 8;
      let worn = (22 - dd) * 30 + ((lo - 128) >> 1) + ((hf >>> 16 & 63) - 32);
      worn = worn < 0 ? 0 : worn > 220 ? 220 : worn;
      r += ((150 - r) * worn) >> 8;
      g += ((122 - g) * worn) >> 8;
      b2 += ((86 - b2) * worn) >> 8;
      const o = (y * W + x) * 3;
      ALB[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      ALB[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      ALB[o + 2] = b2 < 0 ? 0 : b2 > 255 ? 255 : b2;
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
  s.rk = cl(kv[0], -256, 256) + 256;
  s.hv = cl(kv[2], -256, 256) + 256;
  s.cv = cl(kv[3], -256, 256) + 256;
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const n = COUNTS[ni];
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.sd = rndi(s, 4096);
    // open with the sun low behind the tree, give or take an hour and a half, once the herd has had a minute
    s.ph = ((rndi(s, 14336) - 7168 - 9362) << 16) >>> 0;
    crown(s);
    s.n = n;
    for (let i = 0; i < NC; i++) cowAt(s, i, 0);
    s.knext = 600 + rndi(s, 1800);
    for (let i = 0; i < WARM; i++) tick(s);
  }
  if (n !== s.n) {
    for (let i = s.n; i < n; i++) cowAt(s, i, 1);
    s.n = n;
  }
  if (s.hv !== s.hvOld) {
    s.hvOld = s.hv;
    grass(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

// how the light falls this frame: per channel, sky alone and sky plus k/31 of the sun
function lights(s, L) {
  const h = s.hgt;
  const sr = 236 + ((h * 14) >> 8), sg = 168 + ((h * 66) >> 8), sb = 96 + ((h * 100) >> 8);
  const ar = 54, ag = 70, ab = 128;
  for (let k = 0; k < 32; k++) {
    L[k] = ar + ((sr * k) / 31 | 0);
    L[32 + k] = ag + ((sg * k) / 31 | 0);
    L[64 + k] = ab + ((sb * k) / 31 | 0);
  }
}

function drawCow(s, i, L) {
  const FB = s.FB;
  const cx = s.PX[i] >> 4, cy = s.PY[i] >> 4;
  const ch = cosF(s.HD[i]), sh = sinF(s.HD[i]);
  const tree = shadeAt(s, cx, cy), cl = cloudAt(s, cx, cy);
  const lit = 255 - (tree > cl ? tree : cl);
  // the sun's way in the cow's frame, Q14
  const su = (-s.ax * ch - s.ay * sh) >> 14, sv = (s.ax * sh - s.ay * ch) >> 14;
  const cE = s.cosE, sE = s.sinE;
  const c3 = s.CC[i] * 3;
  const hl = s.HL[i];
  const hx = hl ? 1408 : 1254; // head forward of the middle, Q8
  // tail swish
  const tl = s.TL[i];
  const tsw = tl < 40 ? (sinF(tl * 1638) * 300) >> 14 : 0;
  const x0 = (cx >> 8) - 7, y0 = (cy >> 8) - 7;
  for (let y = y0; y <= y0 + 14; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x <= x0 + 14; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
      const u = (dx * ch + dy * sh) >> 14, v = (dy * ch - dx * sh) >> 14;
      // body: a rounded box, 8.6 by 4.6 LEDs
      const uu = (u * u) >> 8, vv = (v * v) >> 8;
      const eu = (uu * 211) >> 8, ev = (vv * 773) >> 8; // Q12 of the half lengths
      let e = ((eu * eu) >> 12) + ev;
      let k = 0, nu = 0, nv = 0, z = 0, f = 256;
      if (e < 4096) {
        k = ((4096 - e) * 3) >> 4;
        z = SQ[e >> 4];
        nu = (u * 230) / 1101 | 0;
        nv = (v * 230) / 589 | 0;
      } else {
        // head, and the ears either side of it
        const hu = u - hx, hd = ((hu * hu) >> 8) + vv;
        if (hd < 430) {
          k = ((430 - hd) * 255) / 180 | 0;
          z = SQ[(hd * 256) / 430 | 0];
          nu = (hu * 180) / 330 | 0;
          nv = (v * 180) / 330 | 0;
          f = 225;
        } else {
          const eu2 = u - hx + 330, ev2 = (v < 0 ? -v : v) - 470;
          const ed = ((eu2 * eu2) >> 8) + ((ev2 * ev2) >> 8);
          if (ed < 120) {
            k = 200;
            z = 160;
            f = 200;
          } else {
            // the tail
            const tu = u + 1190, tv = v - tsw;
            const td = ((tu * tu) >> 8) + ((tv * tv) >> 8);
            if (td < 100) {
              k = 180;
              z = 120;
              f = 140;
            }
          }
        }
      }
      if (k <= 0) continue;
      if (k > 255) k = 255;
      // light on a rounded back
      let ndl = ((((nu * su) >> 14) + ((nv * sv) >> 14)) * cE >> 8) + ((z * sE) >> 8);
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const sunk = (lit * ndl) >> 11; // 0..31
      const amb = 150 + ((z * 106) >> 8);
      const o = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) {
        const base = (PAL[c3 + c] * f) >> 8;
        const Lc = ((L[c * 32] * amb) >> 8) + L[c * 32 + sunk] - L[c * 32];
        let col = (base * Lc) >> 8;
        col = col > 255 ? 255 : col;
        FB[o + c] += ((col - FB[o + c]) * k) >> 8;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, ALB = s.ALB, LIT = s.LIT;
  LIT.fill(255);
  // the tree's shadow, inside the box that holds it and the trunk's
  const ex = s.d8 + s.h8;
  const ccx = TX + ((ex * s.ax) >> 14), ccy = TY + ((ex * s.ay) >> 14);
  const rad = 19 << 8;
  let bx0 = (ccx < TX ? ccx : TX) - rad, bx1 = (ccx > TX ? ccx : TX) + rad;
  let by0 = (ccy < TY ? ccy : TY) - rad, by1 = (ccy > TY ? ccy : TY) + rad;
  bx0 = bx0 < 0 ? 0 : bx0 >> 8;
  by0 = by0 < 0 ? 0 : by0 >> 8;
  bx1 = bx1 >> 8;
  by1 = by1 >> 8;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  for (let y = by0; y <= by1; y++) {
    const qy = (y << 8) + 128 - TY;
    let qx = (bx0 << 8) + 128 - TX;
    let U = qx * s.ax + qy * s.ay, V = qy * s.ax - qx * s.ay;
    const du = 256 * s.ax, dv = -256 * s.ay;
    for (let x = bx0; x <= bx1; x++) {
      const sh = shadeUV(s, U >> 14, V >> 14);
      LIT[y * W + x] = 255 - sh;
      U += du;
      V += dv;
    }
  }
  // the clouds' shadows
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      const pcx = s.KX[k] + s.PFX[q], pcy = s.KY[k] + s.PFY[q];
      const rx = s.PRX[q] >> 4, ry = s.PRY[q] >> 4;
      let x0 = (pcx - s.PRX[q]) >> 8, x1 = (pcx + s.PRX[q]) >> 8;
      let y0 = (pcy - s.PRY[q]) >> 8, y1 = (pcy + s.PRY[q]) >> 8;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (y1 > H - 1) y1 = H - 1;
      const irx = ((rx * rx) >> 6) || 1, iry = ((ry * ry) >> 6) || 1;
      for (let y = y0; y <= y1; y++) {
        const dy = ((y << 8) + 128 - pcy) >> 4;
        if (dy >= ry || dy <= -ry) continue;
        const ey = ((dy * dy) << 6) / iry | 0;
        for (let x = x0; x <= x1; x++) {
          const dx = ((x << 8) + 128 - pcx) >> 4;
          if (dx >= rx || dx <= -rx) continue;
          const e = (((dx * dx) << 6) / irx | 0) + ey;
          if (e >= 4096) continue;
          let c = ((4096 - e) * 5) >> 1;
          if (c > 4096) c = 4096;
          c = (c * s.KD[k]) >> 12;
          const o = y * W + x;
          if (255 - c < LIT[o]) LIT[o] = 255 - c;
        }
      }
    }
  }
  // the cows' shadows, thrown with the tree's
  const so = ((s.d8 * 26) >> 8); // a cow stands about a tenth as tall as the crown
  for (let i = 0; i < s.n; i++) {
    const cx = (s.PX[i] >> 4) + ((so * s.ax) >> 14), cy = (s.PY[i] >> 4) + ((so * s.ay) >> 14);
    const ch = cosF(s.HD[i]), sh = sinF(s.HD[i]);
    const x0 = (cx >> 8) - 6, y0 = (cy >> 8) - 6;
    for (let y = y0; y <= y0 + 12; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x0 + 12; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - cx, dy = (y << 8) + 128 - cy;
        const u = (dx * ch + dy * sh) >> 14, v = (dy * ch - dx * sh) >> 14;
        const e = ((((u * u) >> 8) * 211) >> 8) + ((((v * v) >> 8) * 773) >> 8);
        if (e < 4096) {
          const o = y * W + x;
          const l = (LIT[o] * 60) >> 8;
          if (l < LIT[o]) LIT[o] = l;
        }
      }
    }
  }
  // the ground in that light
  const L = new Int32Array(96);
  lights(s, L);
  for (let o = 0, p = 0; o < W * H; o++, p += 3) {
    const k = LIT[o] >> 3;
    let r = (ALB[p] * L[k]) >> 8, g = (ALB[p + 1] * L[32 + k]) >> 8, b = (ALB[p + 2] * L[64 + k]) >> 8;
    FB[p] = r > 255 ? 255 : r;
    FB[p + 1] = g > 255 ? 255 : g;
    FB[p + 2] = b > 255 ? 255 : b;
  }
  for (let i = 0; i < s.n; i++) drawCow(s, i, L);
  // the crown over all of it, lit as a lumpy dome
  const sx = (-s.ax * s.cosE) >> 8, sy = (-s.ay * s.cosE) >> 8, sz = s.sinE << 6; // Q14
  for (let j = 0; j < CN; j++) {
    const y = CY0 + j;
    for (let i = 0; i < CN; i++) {
      const o = j * CN + i;
      const al = s.CA[o];
      if (!al) continue;
      const x = CX0 + i;
      let ndl = ((s.NXc[o] * sx + s.NYc[o] * sy + s.NZc[o] * sz) >> 13) * 3 >> 1; // 0..256
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const lv = s.LV[o];
      const p = (y * W + x) * 3;
      const sk = (ndl * 31) >> 8;
      const lr = 44 + (lv >> 1), lg = 86 + (lv >> 1), lb = 26 + (lv >> 2);
      for (let c = 0; c < 3; c++) {
        const base = c === 0 ? lr : c === 1 ? lg : lb;
        const Lc = ((L[c * 32] * 150) >> 8) + L[c * 32 + sk] - L[c * 32];
        let col = (base * Lc) >> 8;
        col = col > 255 ? 255 : col;
        FB[p + c] += ((col - FB[p + c]) * al) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
