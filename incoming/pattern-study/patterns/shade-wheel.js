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
// @knobs Sward=-1..1, Herd=0..4, Heat=-1..1, Clouds=-1..1
//
// Knob 1: Sward. How long the grass has grown. At -1 the field is grazed down to a short turf, with dark rank tussocks where old dung lay and the earth trodden bare between them. At the opening the grass is knee high and the cows leave paths through it. At 1 it has gone to seed, pale heads over dark patches, and every path and every bed where a cow lay stays pressed into it for two minutes.
// Knob 2: Herd. How many cows, and how near we stand: 3 seen close under a big tree, 5, 8 at the opening, 13, or 21 seen from farther back. A small herd fits in any shadow; a big one spills out of it at noon.
// Knob 3: Heat. How hot the day is. At -1 a cool green day under a hazy sky: the shadows are soft and the cows graze over the whole field. At the opening a warm day on dry grass: they keep to the shade and go out to graze one at a time when they get hungry. At 1 the field is scorched in patches, bleached straw on the rises and burnt brown in the hollows, the light is hard and none of them leaves the shade.
// Knob 4: Clouds. How much cloud crosses the sun. At -1 none. At the opening a cloud now and then, and while its shadow lies on the herd the cows wander out to graze. At 1 a broken sky, cloud shadows sweeping the field one after another and the herd scattering and gathering under them. Turned down, the clouds already up thin away.
//
// The sun. It goes round the sky once in six minutes and never sets, lowest at the bottom
// of the panel and highest at the top, so the tree's shadow wheels round the trunk: long and
// thin up the panel when the sun is low, short and round below the tree when it is high, and
// in between off to one side. The crown is a mound of leaf clumps; its shadow is the crown
// slid away from the sun and drawn out by its thickness, with flecks of sun where the leaves
// are thin, and the trunk's shadow joins the two when the sun is low.
//
// The herd. Each cow wants shade as much as the day is hot. Standing in the sun it walks to
// the nearest point of the shadow's long axis; in the shade it rests, turns now and then and
// swishes its tail. Cows keep a body's length apart, and a low cow keeps further from the
// cows above it, so the low ones end up at the edge, and now and then a boss butts one out.
// A resting cow grows hungry and goes out to graze, head down, for a while; under a cloud the
// field is cool and they all may. When the shadow moves off a cow it gets up and follows.
// Where they walk and lie the grass is pressed flat, so the field keeps a wheel of paths and
// beds behind the shadow.
//
// The light. Direct sun is warm and low at the bottom of the day and whiter at the top; the
// shade is lit only by the sky. Cows are lit as rounded backs, their shadows thrown with the
// tree's. The grass is green on a cool day and straw on a hot one, worn to earth under the
// tree where the herd has stood.
//
// The device twin, shade-wheel.h, draws the same frames: every number is an integer, the sine
// table comes from Bhaskara's approximation, arctangent from a quadratic, square roots bit by
// bit, the clock counts 60 ticks a second and the one random generator is a xorshift.

const W = 64,
  H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 3600; // ticks run before the first frame
const PHS = 198842; // 2^32 / 21600: a day of six minutes
const NC = 21; // cows at most
const COUNTS = [3, 5, 8, 13, 21];
const ZS = [352, 304, 256, 212, 176]; // how near we stand for each, LEDs a world LED, Q8
const NK = 4; // clouds
const NPF = 3; // puffs in a cloud
const NCL = 60; // leaf clumps in the crown
const CN = 64; // crown table side, texels
const CH = 32; // the trunk's place in it
const TPL = 426; // texels a world LED, Q8: a texel is 0.6 of a world LED
const CAMY = -3584; // the world y at the panel's middle, Q8: the trunk sits 14 world LEDs below it
const STRICT = 320; // the herd's pecking order, 256 loose to 512 strict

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
for (let t = 0; t <= 256; t++)
  ATN[t] = ((8192 * t) >> 8) + ((2847 * t * (256 - t)) >> 16);

function iatan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x,
    ay = y < 0 ? -y : y;
  let a;
  if (ax >= ay) a = ATN[((ay * 256) / ax) | 0];
  else a = 16384 - ATN[((ax * 256) / ay) | 0];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0,
    bit = 1 << 30;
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
const rndi = (s, n) => ((rnd(s) >>> 16) * n) >>> 16;

// a fixed hash of a place, for the grass and the leaves
function hash2(x, y, k) {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(k, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function newState() {
  return {
    init: 0,
    acc: 0,
    rs: 1,
    n: 8,
    ph: 0,
    sd: 0,
    sw: 256,
    hv: 256,
    cv: 256,
    ni: -1,
    swOld: -1,
    hvOld: -1,
    // where we stand
    z: 256,
    iz: 256,
    xl: 0,
    xr: 0,
    yt: 0,
    yb: 0,
    WX: new Int32Array(W),
    WY: new Int32Array(H),
    // the sun this tick
    ax: 0,
    ay: 0,
    axh: 0,
    d8: 0,
    h8: 0,
    hgt: 0,
    sinE: 0,
    cosE: 0,
    // the crown
    OP: new Uint8Array(CN * CN),
    CA: new Uint8Array(CN * CN),
    LV: new Uint8Array(CN * CN),
    NXc: new Int8Array(CN * CN),
    NYc: new Int8Array(CN * CN),
    NZc: new Int8Array(CN * CN),
    // the crown in full sky, kept from one step of the sun to the next
    ND: new Uint8Array(CN * CN),
    CR: new Uint8Array(CN * CN),
    CG: new Uint8Array(CN * CN),
    CB: new Uint8Array(CN * CN),
    crk: -1,
    HZ: new Int16Array(CN * CN),
    ED: new Int16Array(CN * CN),
    LOB: new Int32Array(4),
    // the cows
    PX: new Int32Array(NC),
    PY: new Int32Array(NC),
    VX: new Int32Array(NC),
    VY: new Int32Array(NC),
    HD: new Int32Array(NC),
    HT: new Int32Array(NC),
    RK: new Int32Array(NC),
    CC: new Int32Array(NC),
    PM: new Uint32Array(NC),
    ST: new Int32Array(NC),
    TM: new Int32Array(NC),
    HU: new Int32Array(NC),
    HL: new Int32Array(NC),
    TL: new Int32Array(NC),
    GZ: new Int32Array(NC),
    MV: new Int32Array(NC),
    SL: new Int32Array(NC),
    // the clouds: each three puffs
    KX: new Int32Array(NK),
    KY: new Int32Array(NK),
    KV: new Int32Array(NK),
    KD: new Int32Array(NK),
    KON: new Int32Array(NK),
    PFX: new Int32Array(NK * NPF),
    PFY: new Int32Array(NK * NPF),
    PRX: new Int32Array(NK * NPF),
    PRY: new Int32Array(NK * NPF),
    knext: 0,
    // the picture: the frame, the grass's colour, the sky's share and the shadows' at each LED, the pressed grass
    FB: new Uint8Array(W * H * 3),
    ALB: new Uint8Array(W * H * 3),
    LIT: new Uint8Array(W * H),
    SH: new Uint8Array(W * H),
    shk: -1, // the sun's step the tree's shadow was drawn for
    CS: new Uint8Array(W * H), // the tree's shadow with the cows' laid on it, this frame
    CU: new Int32Array(W),
    CT: new Uint8Array(256), // a cloud's shade at each depth into a puff
    CV: new Int32Array(W),
    TR: new Uint8Array(W * H),
    trow: 0,
    // the breeze: a field of gusts, read twice as it drifts
    GW: new Uint8Array(128 * 192), // each row 192 long so a read of 64 never wraps
    GS: new Int32Array(W), // the two reads added, along one row
    g1x: 0,
    g1y: 0,
    g2x: 0,
    g2y: 0,
    gv1: 0,
    gv2: 0,
  };
}

// ---- where we stand ----

function setZoom(s, ni) {
  s.ni = ni;
  s.shk = -1;
  s.z = ZS[ni];
  s.iz = (65536 / s.z) | 0;
  for (let x = 0; x < W; x++) s.WX[x] = (((x << 8) + 128 - 8192) * s.iz) >> 8;
  for (let y = 0; y < H; y++)
    s.WY[y] = ((((y << 8) + 128 - 16384) * s.iz) >> 8) + CAMY;
  s.xl = (-8192 * s.iz) >> 8;
  s.xr = (8192 * s.iz) >> 8;
  s.yt = ((-16384 * s.iz) >> 8) + CAMY;
  s.yb = ((16384 * s.iz) >> 8) + CAMY;
}
// world Q8 to the panel, Q8
const sxOf = (s, wx) => ((wx * s.z) >> 8) + 8192;
const syOf = (s, wy) => (((wy - CAMY) * s.z) >> 8) + 16384;

// ---- the tree ----

// the crown's outline at an angle, texels Q8
function rimAt(s, th) {
  let r = 5632;
  r += (sinF(3 * th + s.LOB[0]) * 520) >> 14;
  r += (sinF(5 * th + s.LOB[1]) * 330) >> 14;
  r += (sinF(2 * th + s.LOB[2]) * 380) >> 14;
  r += (sinF(7 * th + s.LOB[3]) * 180) >> 14;
  return r;
}

function crown(s) {
  for (let k = 0; k < 4; k++) s.LOB[k] = rnd(s) & 65535;
  const HZ = s.HZ,
    ED = s.ED;
  HZ.fill(-1);
  ED.fill(-32000);
  // the clumps: domes of leaves on the crown's dome, packed inside its outline
  for (let c = 0; c < NCL; c++) {
    let cx = 0,
      cy = 0,
      rc = 768;
    for (let t = 0; t < 12; t++) {
      const dx = rndi(s, 14336) - 7168,
        dy = rndi(s, 14336) - 7168;
      const r = rimAt(s, iatan2(dy, dx));
      const q = 1024 + rndi(s, 896);
      const d = isqrt(dx * dx + dy * dy);
      if (d + ((q * 3) >> 2) < r) {
        cx = dx;
        cy = dy;
        rc = q;
        break;
      }
    }
    const rr = rimAt(s, iatan2(cy, cx));
    const dc = isqrt(cx * cx + cy * cy);
    const e = dc >= rr ? 256 : ((dc * dc) / ((rr * rr) >> 8)) | 0;
    const hb = (SQ[e > 256 ? 256 : e] * 224) >> 8; // the clump's foot on the dome, Q4 texels
    const i0 = ((cx - rc) >> 8) + CH - 1,
      i1 = ((cx + rc) >> 8) + CH + 1;
    const j0 = ((cy - rc) >> 8) + CH - 1,
      j1 = ((cy + rc) >> 8) + CH + 1;
    for (let j = j0 < 0 ? 0 : j0; j <= (j1 > CN - 1 ? CN - 1 : j1); j++)
      for (let i = i0 < 0 ? 0 : i0; i <= (i1 > CN - 1 ? CN - 1 : i1); i++) {
        const dx = ((i - CH) << 8) + 128 - cx,
          dy = ((j - CH) << 8) + 128 - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= (rc + 256) * (rc + 256)) continue;
        const d = isqrt(d2);
        const o = j * CN + i;
        if (rc - d > ED[o]) ED[o] = rc - d;
        if (d < rc) {
          const h = hb + ((isqrt(rc * rc - d2) * 13) >> 8);
          if (h > HZ[o]) HZ[o] = h;
        }
      }
  }
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const o = j * CN + i;
      let al = ED[o] + 128;
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      s.CA[o] = al;
      if (!al) {
        s.OP[o] = 0;
        continue;
      }
      const hz = HZ[o] < 0 ? 0 : HZ[o];
      const hl = i > 0 && HZ[o - 1] > 0 ? HZ[o - 1] : 0,
        hr = i < CN - 1 && HZ[o + 1] > 0 ? HZ[o + 1] : 0;
      const hu = j > 0 && HZ[o - CN] > 0 ? HZ[o - CN] : 0,
        hd = j < CN - 1 && HZ[o + CN] > 0 ? HZ[o + CN] : 0;
      const nx = (hl - hr) * 2,
        ny = (hu - hd) * 2,
        nz = 64;
      const nl = isqrt(nx * nx + ny * ny + nz * nz) || 1;
      s.NXc[o] = ((nx * 127) / nl) | 0;
      s.NYc[o] = ((ny * 127) / nl) | 0;
      s.NZc[o] = ((nz * 127) / nl) | 0;
      // the tops of the clumps catch the sky, the hollows between them are dark
      const hh = hash2(i, j, 7);
      let cav = hz * 4 - hl - hr - hu - hd;
      cav = cav < -40 ? -40 : cav > 40 ? 40 : cav;
      let lv = 70 + cav * 2 + ((hz * 3) >> 3) + ((hh & 63) - 32);
      lv = lv < 0 ? 0 : lv > 255 ? 255 : lv;
      s.LV[o] = lv;
      // thin places in the leaves let the sun through
      let op = 255;
      if (((hh >>> 8) & 255) < 22) op = 150;
      if (ED[o] < 256)
        op = (op * (160 + (ED[o] > 0 ? (ED[o] * 95) >> 8 : 0))) >> 8;
      s.OP[o] = (al * op) >> 8;
    }
}

// the breeze's gusts: value noise on a 16 and an 8 LED lattice, wrapping at 128
function gusts(s) {
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      let v = 0;
      for (let oc = 0; oc < 2; oc++) {
        const sh = 4 - oc,
          m = (8 << oc) - 1;
        const ix = x >> sh,
          iy = y >> sh,
          fx = (x << (8 - sh)) & 255,
          fy = (y << (8 - sh)) & 255;
        const h00 = hash2(ix & m, iy & m, s.sd + 9 + oc) & 255,
          h10 = hash2((ix + 1) & m, iy & m, s.sd + 9 + oc) & 255;
        const h01 = hash2(ix & m, (iy + 1) & m, s.sd + 9 + oc) & 255,
          h11 = hash2((ix + 1) & m, (iy + 1) & m, s.sd + 9 + oc) & 255;
        const a = h00 * (256 - fx) + h10 * fx,
          b = h01 * (256 - fx) + h11 * fx;
        v += ((a * (256 - fy) + b * fy) >> 16) * (oc ? 1 : 2);
      }
      s.GW[y * 192 + x] = (v / 3) | 0;
      if (x < 64) s.GW[y * 192 + 128 + x] = (v / 3) | 0;
    }
  s.gv1 = rndi(s, 25) - 12;
  s.gv2 = rndi(s, 25) - 12;
}

// where the sun stands this tick
function sunSet(s) {
  const a = s.ph >>> 16;
  const c = cosF(a),
    sn = sinF(a);
  s.ax = sn; // the way the shadow points, Q14: up the panel when the sun is lowest
  s.ay = -c;
  s.axh = iatan2(s.ay, s.ax); // and as a heading
  s.d8 = 3830 + ((2314 * c) >> 14) + ((738 * ((c * c) >> 14)) >> 14); // crown shadow's offset, Q8 world: 27 LEDs at the lowest sun, 15 to the side, 9 at the highest
  s.h8 = ((s.d8 * 5) / 28) | 0; // half its drawn-out length
  s.hgt = (16384 - c) >> 7; // 0 at the lowest sun, 256 at the highest
  s.sinE = 75 + ((s.hgt * 130) >> 8);
  s.cosE = isqrt(65536 - s.sinE * s.sinE);
}

// the shadow of the tree at a point given along and across the shadow's line, Q8 world from the trunk
function shadeUV(s, u, v) {
  let uu = u - s.d8;
  if (uu > s.h8) uu -= s.h8;
  else if (uu < -s.h8) uu += s.h8;
  else uu = 0;
  const wx = (uu * s.ax - v * s.ay) >> 14,
    wy = (uu * s.ay + v * s.ax) >> 14;
  const px = ((wx * TPL) >> 8) + (CH << 8) - 128,
    py = ((wy * TPL) >> 8) + (CH << 8) - 128;
  let sh = 0;
  const ix = px >> 8,
    iy = py >> 8;
  if (ix >= 0 && iy >= 0 && ix < CN - 1 && iy < CN - 1) {
    const fx = px & 255,
      fy = py & 255,
      o = iy * CN + ix;
    const a = s.OP[o] * (256 - fx) + s.OP[o + 1] * fx;
    const b = s.OP[o + CN] * (256 - fx) + s.OP[o + CN + 1] * fx;
    sh = (a * (256 - fy) + b * fy) >> 16;
  }
  // the trunk's shadow, from its foot to the crown's
  if (u > 0 && u < s.d8 - s.h8) {
    const av = v < 0 ? -v : v;
    if (av < 320) {
      const t = 255 - (((av * 255) / 320) | 0);
      if (t > sh) sh = t;
    }
  }
  return sh;
}

function shadeAt(s, x8, y8) {
  return shadeUV(
    s,
    (x8 * s.ax + y8 * s.ay) >> 14,
    (y8 * s.ax - x8 * s.ay) >> 14,
  );
}

// ---- the clouds ----

function newCloud(s, k) {
  const cv = s.cv;
  s.KON[k] = 1;
  s.KD[k] = 96 + rndi(s, 48) + ((cv * 48) >> 9); // never as dark as the tree's shade
  const big = 16 + ((cv * 12) >> 9); // every cloud's shadow dwarfs the tree's
  s.KV[k] = 20 + rndi(s, 14); // Q8 world a tick
  s.KY[k] = s.yt + (rndi(s, (s.yb - s.yt) >> 8) << 8);
  let ext = 0;
  for (let p = 0; p < NPF; p++) {
    const q = k * NPF + p;
    s.PRX[q] = (big + rndi(s, big)) << 8;
    s.PRY[q] = (12 + rndi(s, big)) << 8;
    s.PFX[q] = (rndi(s, 3 * big) - big) << 8;
    s.PFY[q] = (rndi(s, 2 * big) - big) << 8;
    const e = s.PFX[q] + s.PRX[q];
    if (e > ext) ext = e;
  }
  s.KX[k] = s.xl - ext - 256;
}

// ticks between one cloud and the next, gap to twice that: rare near -1, one after another at 1,
// and never past 20000 so the draw stays inside 16 bits by 16
function cloudGap(cv) {
  const g = ((880000 / cv) | 0) - 1120;
  return g < 300 ? 300 : g > 20000 ? 20000 : g;
}

// how dark a cloud is now: turning the knob down thins the clouds already up
function cloudDark(s, k) {
  return s.cv >= 128 ? s.KD[k] : (s.KD[k] * s.cv) >> 7;
}

// how much of the sun a cloud takes at a point, 0..255
function cloudAt(s, x8, y8) {
  let best = 0;
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    const kd = cloudDark(s, k);
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      const dx = (x8 - s.KX[k] - s.PFX[q]) >> 4,
        dy = (y8 - s.KY[k] - s.PFY[q]) >> 4;
      const rx = s.PRX[q] >> 4,
        ry = s.PRY[q] >> 4;
      if (dx >= rx || dx <= -rx || dy >= ry || dy <= -ry) continue;
      const e =
        ((((dx * dx) << 6) / ((rx * rx) >> 6)) | 0) +
        ((((dy * dy) << 6) / ((ry * ry) >> 6)) | 0); // Q12
      if (e >= 4096) continue;
      let c = ((4096 - e) * 3) >> 1;
      if (c > 4096) c = 4096;
      c = (c * kd) >> 12;
      if (c > best) best = c;
    }
  }
  return best;
}

// ---- the herd ----

// coats: 0 cream, 1 black and white, 2 red with a white face, 3 black, 4 black with a white belt, 5 fawn
const COATS = [1, 1, 1, 0, 0, 3, 3, 3, 2, 2, 4, 4, 5, 5, 0, 1];

function cowAt(s, i, edge) {
  if (edge) {
    // walks in from a side
    s.PX[i] = (rndi(s, 2) ? s.xl - 1536 : s.xr + 1536) * 16;
    s.PY[i] = (s.yt + 4096 + (rndi(s, (s.yb - s.yt - 8192) >> 8) << 8)) * 16;
  } else {
    s.PX[i] = (s.xl + 1536 + (rndi(s, (s.xr - s.xl - 3072) >> 8) << 8)) * 16;
    s.PY[i] = (s.yt + 1536 + (rndi(s, (s.yb - s.yt - 3072) >> 8) << 8)) * 16;
  }
  s.VX[i] = 0;
  s.VY[i] = 0;
  s.HD[i] = rnd(s) & 65535;
  s.HT[i] = s.HD[i];
  s.RK[i] = rndi(s, 256);
  s.CC[i] = COATS[rndi(s, 16)];
  s.PM[i] = rnd(s);
  s.ST[i] = 1;
  s.TM[i] = 0;
  s.HU[i] = rndi(s, 3000);
  s.HL[i] = 0;
  s.TL[i] = rndi(s, 600);
  s.GZ[i] = rnd(s) & 65535;
  s.MV[i] = 0;
  s.SL[i] = rndi(s, 1640) - 820;
}

// press the grass flat in a disc round a point of the panel, Q8
function press(s, sx, sy, r, amt) {
  const TR = s.TR;
  let x0 = (sx - r) >> 8,
    x1 = (sx + r) >> 8,
    y0 = (sy - r) >> 8,
    y1 = (sy + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - sy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - sx;
      if (dx * dx + dy * dy >= r2) continue;
      const o = y * W + x;
      const t = TR[o] + amt;
      TR[o] = t > 255 ? 255 : t;
    }
  }
}

function tick(s) {
  s.ph = (s.ph + PHS) >>> 0;
  sunSet(s);
  // the gusts drift with the clouds, two layers at two speeds
  s.g1x = (s.g1x + 31) & 32767;
  s.g1y = (s.g1y + s.gv1) & 32767;
  s.g2x = (s.g2x + 19) & 32767;
  s.g2y = (s.g2y + s.gv2) & 32767;
  // clouds drift across from the left and a new one comes now and then
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    s.KX[k] += s.KV[k];
    let gone = 1;
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      if (s.KX[k] + s.PFX[q] - s.PRX[q] < s.xr) gone = 0;
    }
    if (gone) s.KON[k] = 0;
  }
  if (s.cv > 0) {
    const gap = cloudGap(s.cv);
    if (s.knext >= 2 * gap) s.knext = 2 * gap - 1; // the knob went up: no long wait for the next
    if (s.knext > 0) s.knext--;
    else {
      for (let k = 0; k < NK; k++)
        if (!s.KON[k]) {
          newCloud(s, k);
          break;
        }
      s.knext = gap + rndi(s, gap);
    }
  } else if (s.knext > 0) s.knext--;
  const want = s.hv >> 1; // 0..256: how much a cow wants shade
  const n = s.n;
  for (let i = 0; i < n; i++) {
    const x8 = s.PX[i] >> 4,
      y8 = s.PY[i] >> 4;
    const tree = shadeAt(s, x8, y8),
      cl = cloudAt(s, x8, y8);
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
        if (stress > 48) {
          if (++s.TM[i] > 45) st = 1;
        } else s.TM[i] = 0;
      }
    }
    // where it would walk
    let dvx = 0,
      dvy = 0;
    if (st === 1) {
      // to the nearest point of the shadow's long axis
      let u = (x8 * s.ax + y8 * s.ay) >> 14;
      const lo = s.d8 - s.h8 - 1229,
        hi = s.d8 + s.h8 + 1229;
      u = u < lo ? lo : u > hi ? hi : u;
      const v = s.SL[i] + 1024; // a little ahead, the way the shadow turns
      const tx = (u * s.ax - v * s.ay) >> 14,
        ty = (u * s.ay + v * s.ax) >> 14;
      const dx = (tx - x8) >> 2,
        dy = (ty - y8) >> 2; // Q6
      const d = isqrt(dx * dx + dy * dy);
      if (d < 192 || lit < 90) {
        st = 0;
        s.TM[i] = 0;
      } else {
        let sp = stress > 140 && d > 1280 ? 240 : 160;
        if (d < 256) sp = (sp * d) >> 8;
        dvx = ((dx * sp) / d) | 0;
        dvy = ((dy * sp) / d) | 0;
      }
    } else if (st === 2) {
      // grazing: a slow step now and then, head down, turning a little
      if (s.MV[i] > 0) {
        s.MV[i]--;
        dvx = (cosF(s.GZ[i]) * 56) >> 14;
        dvy = (sinF(s.GZ[i]) * 56) >> 14;
      } else if (rndi(s, 90) === 0) {
        s.MV[i] = 40 + rndi(s, 120);
        s.GZ[i] = (s.GZ[i] + rndi(s, 24576) - 12288) & 65535;
      }
    } else if (st === 3) {
      dvx = s.VX[i];
      dvy = s.VY[i];
    }
    // keep a body's length apart, further from the cows above it
    const r0 = 2048 + ((STRICT * 256) >> 9); // Q8 world: 8.6 LEDs, nose to flank
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = x8 - (s.PX[j] >> 4),
        dy = y8 - (s.PY[j] >> 4);
      if (dx > 4096 || dx < -4096 || dy > 4096 || dy < -4096) continue;
      let rr = r0;
      const dr = s.RK[j] - s.RK[i];
      if (dr > 0) rr += (r0 * ((dr * STRICT) >> 10)) >> 8;
      const d2 = dx * dx + dy * dy,
        r2 = rr * rr;
      if (d2 >= r2) continue;
      // pushed off, hardest a third of the way in and nothing at the edge: no square root
      const t = ((((r2 - d2) >> 8) << 10) / (((r2 >> 8) * rr) >> 10)) | 0;
      dvx += (dx * t * 830) >> 20;
      dvy += (dy * t * 830) >> 20;
      // a boss butts a low cow out now and then
      if (
        dr > 90 &&
        st !== 3 &&
        d2 < (rr - 384) * (rr - 384) &&
        rndi(s, 4096) === 0
      ) {
        const d = isqrt(d2) || 1;
        st = 3;
        s.TM[i] = 50 + rndi(s, 60);
        s.VX[i] = ((dx * 320) / d) | 0;
        s.VY[i] = ((dy * 320) / d) | 0;
      }
    }
    // the field's edges and the trunk
    const m = 5 << 8;
    if (x8 < s.xl + m) dvx += (s.xl + m - x8) >> 2;
    if (x8 > s.xr - m) dvx -= (x8 - s.xr + m) >> 2;
    if (y8 < s.yt + m) dvy += (s.yt + m - y8) >> 2;
    if (y8 > s.yb - m) dvy -= (y8 - s.yb + m) >> 2;
    if (x8 < 1024 && x8 > -1024 && y8 < 1024 && y8 > -1024) {
      dvx += x8 >> 3;
      dvy += y8 >> 3;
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
    const vx = s.VX[i],
      vy = s.VY[i];
    const v2 = vx * vx + vy * vy;
    if (st !== 0) {
      if (v2 > 900) s.HT[i] = iatan2(vy, vx);
    } else {
      // lying in the shade it turns to lie along the shadow, each a little its own way
      let t = (s.axh + s.SL[i] * 4) & 65535;
      const dt = ((t - s.HD[i] + 32768) & 65535) - 32768;
      if (dt > 16384 || dt < -16384) t = (t + 32768) & 65535;
      s.HT[i] = t;
    }
    const dh = ((s.HT[i] - s.HD[i] + 32768) & 65535) - 32768;
    s.HD[i] = (s.HD[i] + (dh >> 4)) & 65535;
    s.HL[i] = st === 2 ? 1 : 0;
    if (--s.TL[i] < 0) s.TL[i] = 120 + rndi(s, 400);
    // the grass it presses: a path where it walks, a bed where it lies
    const sx = sxOf(s, s.PX[i] >> 4),
      sy = syOf(s, s.PY[i] >> 4);
    if (st === 0) press(s, sx, sy, (666 * s.z) >> 8, 2);
    else if (v2 > 900) press(s, sx, sy, (358 * s.z) >> 8, 1);
  }
  // pressed grass rises again: four rows a tick, each LED once in 32 ticks
  const TR = s.TR;
  for (let o = s.trow * W, e = o + 4 * W; o < e; o++) if (TR[o]) TR[o]--;
  s.trow = (s.trow + 4) & 127;
}

// ---- the knobs ----

export function setup(params) {
  params.st = newState();
}

function grass(s) {
  // value noise on an 8 world LED lattice and a 4 LED one, fine noise on top, and earth worn bare under the tree
  const hv = s.hv,
    sw = s.sw;
  const ALB = s.ALB;
  const amp = 6 + ((sw * 26) >> 9); // the blades
  const seed = (sw * 60) >> 9; // seed heads, of 256
  const patch = 4 + ((sw * 72) >> 9); // the tall grass's patches
  const tus = 512 - sw; // how hard the field is grazed
  const dens = (tus * tus * 115) >> 18; // tussocks, of 256 cells
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = s.WX[x] + 65536,
        gy = s.WY[y] + 65536;
      let ix = gx >> 11,
        iy = gy >> 11,
        fx = (gx >> 3) & 255,
        fy = (gy >> 3) & 255;
      let h00 = hash2(ix, iy, s.sd) & 255,
        h10 = hash2(ix + 1, iy, s.sd) & 255;
      let h01 = hash2(ix, iy + 1, s.sd) & 255,
        h11 = hash2(ix + 1, iy + 1, s.sd) & 255;
      let a = h00 * (256 - fx) + h10 * fx,
        b = h01 * (256 - fx) + h11 * fx;
      const lo = (a * (256 - fy) + b * fy) >> 16; // 0..255, broad
      ix = gx >> 10;
      iy = gy >> 10;
      fx = (gx >> 2) & 255;
      fy = (gy >> 2) & 255;
      h00 = hash2(ix, iy, s.sd + 4) & 255;
      h10 = hash2(ix + 1, iy, s.sd + 4) & 255;
      h01 = hash2(ix, iy + 1, s.sd + 4) & 255;
      h11 = hash2(ix + 1, iy + 1, s.sd + 4) & 255;
      a = h00 * (256 - fx) + h10 * fx;
      b = h01 * (256 - fx) + h11 * fx;
      const mid = (a * (256 - fy) + b * fy) >> 16;
      const hf = hash2(x, y, s.sd + 1);
      const fine = (((hf & 255) - 128) * amp) >> 7;
      // dry: straw; wet: green; a patch's own dryness from the broad noise
      let dry = hv - 128 + ((lo - 128) >> 1);
      dry = dry < 0 ? 0 : dry > 512 ? 512 : dry;
      const pm = ((mid - 128) * patch) >> 7;
      let r = 104 + ((dry * 98) >> 9) + pm + fine;
      let g = 150 + ((dry * 8) >> 9) + pm + fine;
      let b2 = 52 + ((dry * 22) >> 9) + ((pm + fine) >> 1);
      // seed heads in the long grass
      if (((hf >>> 8) & 255) < seed) {
        r += (226 - r) >> 1;
        g += (212 - g) >> 1;
        b2 += (168 - b2) >> 1;
      }
      // a hot day scorches the field in patches, bleached on the rises and burnt brown in the hollows
      if (hv > 256) {
        const d = lo - 128 + ((mid - 128) >> 1);
        let k = ((d < 0 ? -d : d) * (hv - 256)) >> 7;
        k = k > 200 ? 200 : k;
        if (d > 0) {
          r += ((236 - r) * k) >> 8;
          g += ((214 - g) * k) >> 8;
          b2 += ((150 - b2) * k) >> 8;
        } else {
          r += ((112 - r) * k) >> 8;
          g += ((84 - g) * k) >> 8;
          b2 += ((52 - b2) * k) >> 8;
        }
      }
      // grazed short, the turf keeps dark rank tussocks where old dung lay, and earth trodden bare
      const ht = hash2(gx >> 11, gy >> 11, s.sd + 5);
      if ((ht & 255) < dens) {
        const ox = 660 + ((((ht >>> 8) & 255) * 728) >> 8),
          oy = 660 + ((((ht >>> 16) & 255) * 728) >> 8);
        const dx = (gx & 2047) - ox,
          dy = (gy & 2047) - oy;
        const d2 = ((dx * dx + dy * dy) >> 8) + (((hf >>> 4) & 255) << 1) - 256,
          rr = 700 + ((ht >>> 24) & 255) * 3;
        if (d2 < rr) {
          let k = (((rr - d2) << 9) / rr) | 0;
          k = k > 230 ? 230 : k;
          r += ((46 - r) * k) >> 8;
          g += ((84 - g) * k) >> 8;
          b2 += ((28 - b2) * k) >> 8;
        }
      }
      let bare = ((lo - 176) * 6 * tus) >> 9;
      bare = bare < 0 ? 0 : bare > 200 ? 200 : bare;
      if (bare) {
        bare = (bare * (192 + ((hf >>> 24) & 63))) >> 8;
        r += ((128 - r) * bare) >> 8;
        g += ((100 - g) * bare) >> 8;
        b2 += ((70 - b2) * bare) >> 8;
      }
      // the worn ground round the trunk
      const wx = s.WX[x],
        wy = s.WY[y];
      const dd = isqrt(wx * wx + wy * wy) >> 8;
      let worn = (15 - dd) * 30 + ((lo - 128) >> 1) + (((hf >>> 16) & 63) - 32);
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
  s.sw = cl(kv[0], -256, 256) + 256;
  s.hv = cl(kv[2], -256, 256) + 256;
  s.cv = cl(kv[3], -256, 256) + 256;
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const n = COUNTS[ni];
  let fresh = 0;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.sd = rndi(s, 4096);
    // open with the sun low behind the tree, give or take an hour and a half, once the herd has had a minute
    s.ph = ((rndi(s, 14336) - 7168 - 9362) << 16) >>> 0;
    setZoom(s, ni);
    crown(s);
    gusts(s);
    s.n = n;
    for (let i = 0; i < NC; i++) cowAt(s, i, 0);
    s.knext = rndi(s, cloudGap(s.cv > 0 ? s.cv : 1));
    for (let i = 0; i < WARM; i++) tick(s);
    fresh = 1;
  }
  if (ni !== s.ni) {
    setZoom(s, ni);
    s.TR.fill(0);
    for (let i = s.n; i < n; i++) cowAt(s, i, 1);
    s.n = n;
    fresh = 1;
  }
  if (fresh || s.hv !== s.hvOld || s.sw !== s.swOld) {
    s.hvOld = s.hv;
    s.swOld = s.sw;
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
  const h = s.hgt,
    hv = s.hv;
  const f = 90 + ((hv * 166) >> 9); // a hazy cool day takes the edge off the sun
  const sr = ((236 + ((h * 14) >> 8)) * f) >> 8,
    sg = ((168 + ((h * 66) >> 8)) * f) >> 8,
    sb = ((96 + ((h * 100) >> 8)) * f) >> 8;
  const ar = 112 - ((hv * 64) >> 9),
    ag = 122 - ((hv * 62) >> 9),
    ab = 116 - ((hv * 20) >> 9);
  for (let k = 0; k < 32; k++) {
    L[k] = ar + (((sr * k) / 31) | 0);
    L[32 + k] = ag + (((sg * k) / 31) | 0);
    L[64 + k] = ab + (((sb * k) / 31) | 0);
  }
}

// a coat's colour at a place on the back, u along and v across, Q8 world
function coat(s, i, u, v, part) {
  const c = s.CC[i];
  if (part === 2) return c === 3 || c === 4 ? 3 : 4; // a dark muzzle, pink-grey on the pale ones
  if (c === 0) return 0; // cream
  if (c === 3) return 3; // black
  if (c === 5) return part ? 6 : 5; // fawn, darker on the face
  if (c === 2) return part ? 1 : 2; // red, white face
  if (c === 4) return (u < 0 ? -u : u) < 380 && !part ? 1 : 3; // belted
  // black and white, in blocks 1.5 LEDs across
  if (part) return 1;
  let cu = ((u + 1536) * 171) >> 16,
    cv = ((v + 768) * 171) >> 16;
  cu = cu < 0 ? 0 : cu > 7 ? 7 : cu;
  cv = cv < 0 ? 0 : cv > 3 ? 3 : cv;
  return (s.PM[i] >>> (cv * 8 + cu)) & 1 ? 3 : 1;
}
// cream, white, red, black, (unused), fawn, dark fawn
const PAL = [
  232, 218, 186, 242, 238, 230, 168, 74, 42, 44, 40, 40, 104, 80, 76, 200, 152,
  96, 120, 86, 56,
];
// the palette again for the body, the head, the ears and the tail, each a little darker
const PALF = new Int32Array(84);
for (let f = 0; f < 4; f++)
  for (let j = 0; j < 21; j++)
    PALF[f * 21 + j] = (PAL[j] * [256, 236, 210, 150][f]) >> 8;

function drawCow(s, i, L) {
  const FB = s.FB,
    WX = s.WX,
    WY = s.WY;
  const cx = s.PX[i] >> 4,
    cy = s.PY[i] >> 4;
  const ch = cosF(s.HD[i]),
    sh = sinF(s.HD[i]);
  // the box round the cow as it stands: tail to nose and ear to ear
  const ach = ch < 0 ? -ch : ch,
    ash = sh < 0 ? -sh : sh;
  const mx = cx + ((256 * ch) >> 14),
    my = cy + ((256 * sh) >> 14);
  const ex = (2048 * ach + 640 * ash) >> 14,
    ey = (2048 * ash + 640 * ach) >> 14;
  let x0 = sxOf(s, mx - ex) >> 8,
    x1 = (sxOf(s, mx + ex) >> 8) + 1;
  let y0 = syOf(s, my - ey) >> 8,
    y1 = (syOf(s, my + ey) >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  const CU = s.CU,
    CV = s.CV;
  for (let x = x0; x <= x1; x++) {
    const dx = WX[x] - cx;
    CU[x] = dx * ch;
    CV[x] = dx * sh;
  }
  const tree = shadeAt(s, cx, cy),
    cl = cloudAt(s, cx, cy);
  const lit = 255 - (tree > cl ? tree : cl);
  // the sun's way in the cow's frame, Q14
  const su = (-s.ax * ch - s.ay * sh) >> 14,
    sv = (s.ax * sh - s.ay * ch) >> 14;
  const cE = s.cosE,
    sE = s.sinE;
  const hx = s.HL[i] ? 1720 : 1500; // the head's middle, forward of the body's, Q8: further out when it grazes
  // tail swish
  const tl = s.TL[i];
  const tsw = tl < 40 ? (sinF(tl * 1638) * 360) >> 14 : 0;
  for (let y = y0; y <= y1; y++) {
    const dy = WY[y] - cy;
    const yu = dy * sh,
      yv = dy * ch;
    for (let x = x0; x <= x1; x++) {
      const u = (CU[x] + yu) >> 14;
      if (u >= 2304 || u <= -1792) continue;
      const v = (yv - CV[x]) >> 14;
      if (v >= 640 || v <= -640) continue;
      // body: a rounded box, 10.4 by 5 LEDs
      const uu = (u * u) >> 8,
        vv = (v * v) >> 8;
      const eu = (uu * 152) >> 8,
        ev = (vv * 655) >> 8; // Q12 of the half lengths
      const e = ((eu * eu) >> 12) + ev;
      let k = 0,
        nu = 0,
        nv = 0,
        z = 0,
        part = 0,
        f = 0;
      if (e < 4096) {
        k = ((4096 - e) * 3) >> 4;
        z = SQ[e >> 4];
        nu = ((u * 230) / 1331) | 0;
        nv = ((v * 230) / 640) | 0;
      } else if (u > 900) {
        // the head, an egg narrowing to the muzzle
        const hu = u - hx;
        let vk = 2983 + hu * 2;
        vk = vk < 1500 ? 1500 : vk;
        const hq = ((((hu * hu) >> 8) * 856) >> 8) + ((vv * vk) >> 8);
        if (hq < 4096) {
          k = (((4096 - hq) * 255) / 1100) | 0;
          z = SQ[hq >> 4];
          nu = ((hu * 180) / 560) | 0;
          nv = ((v * 180) / 300) | 0;
          part = hu > 300 ? 2 : 1; // the muzzle
          f = 21;
        } else {
          // the ears, out to each side behind it
          const eu2 = u - hx + 300,
            ev2 = (v < 0 ? -v : v) - 430;
          const ed = ((eu2 * eu2) >> 8) * 53 + ((ev2 * ev2) >> 8) * 24;
          if (ed < 4096) {
            k = 220;
            z = 150;
            part = 1;
            f = 42;
          }
        }
      } else if (u < -1280) {
        // the tail, hanging straight or swishing
        let t = -1300 - u;
        t = t < 0 ? 0 : t;
        const vt = (tsw * t * 146) >> 16;
        const dv = v > vt ? v - vt : vt - v;
        if (dv < (t > 330 ? 140 : 80)) {
          k = 200;
          z = 100;
          f = 63;
        }
      }
      if (k <= 0) continue;
      if (k > 255) k = 255;
      const c3 = f + coat(s, i, u, v, part) * 3;
      // light on a rounded back
      let ndl =
        (((((nu * su) >> 14) + ((nv * sv) >> 14)) * cE) >> 8) + ((z * sE) >> 8);
      ndl = ndl < 0 ? 0 : ndl > 256 ? 256 : ndl;
      const sunk = (lit * ndl) >> 11; // 0..31
      const amb = 150 + ((z * 106) >> 8);
      let r = (PALF[c3] * (((L[0] * amb) >> 8) + L[sunk] - L[0])) >> 8,
        g = (PALF[c3 + 1] * (((L[32] * amb) >> 8) + L[32 + sunk] - L[32])) >> 8,
        b = (PALF[c3 + 2] * (((L[64] * amb) >> 8) + L[64 + sunk] - L[64])) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      const o = (y * W + x) * 3;
      if (k === 255) {
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      } else {
        FB[o] += ((r - FB[o]) * k) >> 8;
        FB[o + 1] += ((g - FB[o + 1]) * k) >> 8;
        FB[o + 2] += ((b - FB[o + 2]) * k) >> 8;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB,
    ALB = s.ALB,
    LIT = s.LIT,
    SH = s.SH,
    CS = s.CS,
    TR = s.TR,
    WX = s.WX,
    WY = s.WY;
  // the clouds' shadows: how much sky light, and sun, reaches each LED
  LIT.fill(255);
  const CT = s.CT,
    EX = s.CU;
  for (let k = 0; k < NK; k++) {
    if (!s.KON[k]) continue;
    const kd = cloudDark(s, k);
    for (let i = 0; i < 256; i++) {
      let c = ((4096 - (i << 4)) * 3) >> 1;
      if (c > 4096) c = 4096;
      CT[i] = 255 - ((c * kd) >> 12);
    }
    for (let p = 0; p < NPF; p++) {
      const q = k * NPF + p;
      const pcx = s.KX[k] + s.PFX[q],
        pcy = s.KY[k] + s.PFY[q];
      const rx = s.PRX[q] >> 4,
        ry = s.PRY[q] >> 4;
      let x0 = sxOf(s, pcx - s.PRX[q]) >> 8,
        x1 = sxOf(s, pcx + s.PRX[q]) >> 8;
      let y0 = syOf(s, pcy - s.PRY[q]) >> 8,
        y1 = syOf(s, pcy + s.PRY[q]) >> 8;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      if (y1 > H - 1) y1 = H - 1;
      // 4096 over each radius squared, Q14, so an LED costs a multiply and not a division
      const qx = (67108864 / (rx * rx || 1)) | 0,
        qy = (67108864 / (ry * ry || 1)) | 0;
      for (let x = x0; x <= x1; x++) {
        const dx = (WX[x] - pcx) >> 4;
        EX[x] = dx >= rx || dx <= -rx ? 4096 : (dx * dx * qx) >> 14;
      }
      for (let y = y0; y <= y1; y++) {
        const dy = (WY[y] - pcy) >> 4;
        if (dy >= ry || dy <= -ry) continue;
        const ey = (dy * dy * qy) >> 14;
        for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
          const e = EX[x] + ey;
          if (e >= 4096) continue;
          const c = CT[e >> 4];
          if (c < LIT[o]) LIT[o] = c;
        }
      }
    }
  }
  // the crown's shadow, inside the box that holds the crown drawn out along the shadow's line;
  // drawn again only when the sun has gone a step of the sine table, about every fifth tick
  const ax = s.ax,
    ay = s.ay;
  if (s.ph >>> 21 !== s.shk) {
    s.shk = s.ph >>> 21;
    SH.fill(0);
    const ccx = (s.d8 * ax) >> 14,
      ccy = (s.d8 * ay) >> 14;
    const ex = 4710 + ((s.h8 * (ax < 0 ? -ax : ax)) >> 14),
      ey = 4710 + ((s.h8 * (ay < 0 ? -ay : ay)) >> 14);
    let bx0 = sxOf(s, ccx - ex) >> 8,
      bx1 = sxOf(s, ccx + ex) >> 8;
    let by0 = syOf(s, ccy - ey) >> 8,
      by1 = syOf(s, ccy + ey) >> 8;
    if (bx0 < 0) bx0 = 0;
    if (by0 < 0) by0 = 0;
    if (bx1 > W - 1) bx1 = W - 1;
    if (by1 > H - 1) by1 = H - 1;
    for (let y = by0; y <= by1; y++) {
      const qy = WY[y];
      for (let x = bx0; x <= bx1; x++) {
        const qx = WX[x];
        SH[y * W + x] = shadeUV(
          s,
          (qx * ax + qy * ay) >> 14,
          (qy * ax - qx * ay) >> 14,
        );
      }
    }
    // the trunk's shadow, from its foot to the crown's
    const tl = s.d8 - s.h8;
    const tex = (tl * ax) >> 14,
      tey = (tl * ay) >> 14;
    bx0 = sxOf(s, (tex < 0 ? tex : 0) - 384) >> 8;
    bx1 = sxOf(s, (tex > 0 ? tex : 0) + 384) >> 8;
    by0 = syOf(s, (tey < 0 ? tey : 0) - 384) >> 8;
    by1 = syOf(s, (tey > 0 ? tey : 0) + 384) >> 8;
    if (bx0 < 0) bx0 = 0;
    if (by0 < 0) by0 = 0;
    if (bx1 > W - 1) bx1 = W - 1;
    if (by1 > H - 1) by1 = H - 1;
    for (let y = by0; y <= by1; y++) {
      const qy = WY[y];
      for (let x = bx0; x <= bx1; x++) {
        const qx = WX[x];
        const u = (qx * ax + qy * ay) >> 14;
        if (u <= 0 || u >= tl) continue;
        let v = (qy * ax - qx * ay) >> 14;
        if (v < 0) v = -v;
        if (v >= 320) continue;
        const t = 255 - (((v * 255) / 320) | 0);
        const o = y * W + x;
        if (t > SH[o]) SH[o] = t;
      }
    }
  }
  // the cows' shadows, thrown with the tree's, each inside its own box
  CS.set(SH);
  const so = (s.d8 * 37) >> 8; // a cow stands about a seventh as tall as the crown
  const CU = s.CU,
    CV = s.CV;
  for (let i = 0; i < s.n; i++) {
    const cx = (s.PX[i] >> 4) + ((so * ax) >> 14),
      cy = (s.PY[i] >> 4) + ((so * ay) >> 14);
    const ch = cosF(s.HD[i]),
      sh = sinF(s.HD[i]);
    const ach = ch < 0 ? -ch : ch,
      ash = sh < 0 ? -sh : sh;
    const ex = (1331 * ach + 640 * ash) >> 14,
      ey = (1331 * ash + 640 * ach) >> 14;
    let x0 = sxOf(s, cx - ex) >> 8,
      x1 = (sxOf(s, cx + ex) >> 8) + 1;
    let y0 = syOf(s, cy - ey) >> 8,
      y1 = (syOf(s, cy + ey) >> 8) + 1;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 > x1 || y0 > y1) continue;
    for (let x = x0; x <= x1; x++) {
      const dx = WX[x] - cx;
      CU[x] = dx * ch;
      CV[x] = dx * sh;
    }
    for (let y = y0; y <= y1; y++) {
      const dy = WY[y] - cy;
      const yu = dy * sh,
        yv = dy * ch;
      for (let x = x0; x <= x1; x++) {
        const u = (CU[x] + yu) >> 14;
        if (u >= 1331 || u <= -1331) continue;
        const v = (yv - CV[x]) >> 14;
        if (v >= 640 || v <= -640) continue;
        const e = ((((u * u) >> 8) * 152) >> 8) + ((((v * v) >> 8) * 655) >> 8);
        if (e < 4096 && CS[y * W + x] < 200) CS[y * W + x] = 200;
      }
    }
  }
  // the ground in that light, the pressed grass darker where it lies crushed, the gusts pale where the sun catches them
  const L = new Int32Array(96);
  lights(s, L);
  const vis = 30 + ((s.sw * 150) >> 9);
  const tr = 128 - ((s.sw * 40) >> 9),
    tg = 112 - ((s.sw * 20) >> 9),
    tb = 70 - ((s.sw * 26) >> 9);
  const gamp = 30 + ((s.sw * 330) >> 9),
    GW = s.GW,
    GS = s.GS;
  const g1x = s.g1x >> 8,
    g1y = s.g1y >> 8,
    g2x = s.g2x >> 8,
    g2y = s.g2y >> 8;
  for (let y = 0; y < H; y++) {
    const r1 = (((y >> 1) + g1y) & 127) * 192 + ((128 - g1x) & 127),
      r2 = ((y + g2y + 64) & 127) * 192 + ((64 - g2x) & 127);
    for (let x = 0; x < W; x++) GS[x] = GW[r1 + x] + GW[r2 + x] - 285;
    for (let x = 0, o = y * W; x < W; x++, o++) {
      const p = o * 3;
      const lit = (LIT[o] * (255 - CS[o])) >> 8;
      const k = lit >> 3;
      let r = ALB[p],
        g = ALB[p + 1],
        b = ALB[p + 2];
      const t = (TR[o] * vis) >> 8;
      if (t) {
        r += ((tr - r) * t) >> 8;
        g += ((tg - g) * t) >> 8;
        b += ((tb - b) * t) >> 8;
      }
      // a gust lays the long grass over and shows its pale side where the sun catches it
      if (lit > 96) {
        let gu = GS[x];
        if (gu > 0) {
          gu = (((gu * gamp) >> 6) * lit) >> 8;
          if (gu > 210) gu = 210;
          r += ((228 - r) * gu) >> 8;
          g += ((222 - g) * gu) >> 8;
          b += ((180 - b) * gu) >> 8;
        }
      }
      r = (r * L[k]) >> 8;
      g = (g * L[32 + k]) >> 8;
      b = (b * L[64 + k]) >> 8;
      FB[p] = r > 255 ? 255 : r;
      FB[p + 1] = g > 255 ? 255 : g;
      FB[p + 2] = b > 255 ? 255 : b;
    }
  }
  for (let i = 0; i < s.n; i++) drawCow(s, i, L);
  // the crown over all of it, each clump lit as a dome
  const ND = s.ND,
    CR = s.CR,
    CG = s.CG,
    CB = s.CB;
  if (((s.ph + 1048576) >>> 21) * 1024 + s.hv !== s.crk) {
    // each leaf's light in a clear sky, worked out again when the sun has gone a step or the day turned warmer
    s.crk = ((s.ph + 1048576) >>> 21) * 1024 + s.hv;
    const sx = (-s.ax * s.cosE) >> 8,
      sy = (-s.ay * s.cosE) >> 8,
      sz = s.sinE << 6; // Q14
    for (let o = 0; o < CN * CN; o++) {
      if (!s.CA[o]) continue;
      let ndl =
        (((s.NXc[o] * sx + s.NYc[o] * sy + s.NZc[o] * sz) >> 13) * 3) >> 1;
      ndl = ndl < 0 ? 0 : ndl > 255 ? 255 : ndl;
      ND[o] = ndl;
      const lv = s.LV[o];
      const sk = (ndl * 255 * 31) >> 16;
      const amb = 96 + (lv >> 1);
      const r =
          ((30 + ((lv * 3) >> 3)) * (((L[0] * amb) >> 8) + L[sk] - L[0])) >> 8,
        g =
          ((64 + ((lv * 5) >> 3)) *
            (((L[32] * amb) >> 8) + L[32 + sk] - L[32])) >>
          8,
        b =
          ((18 + (lv >> 2)) * (((L[64] * amb) >> 8) + L[64 + sk] - L[64])) >> 8;
      CR[o] = r > 255 ? 255 : r;
      CG[o] = g > 255 ? 255 : g;
      CB[o] = b > 255 ? 255 : b;
    }
  }
  const crad = 18 << 8;
  let cx0 = sxOf(s, -crad) >> 8,
    cx1 = sxOf(s, crad) >> 8,
    cy0 = syOf(s, -crad) >> 8,
    cy1 = syOf(s, crad) >> 8;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > W - 1) cx1 = W - 1;
  if (cy1 > H - 1) cy1 = H - 1;
  for (let y = cy0; y <= cy1; y++) {
    const j = (((WY[y] * TPL) >> 8) + (CH << 8)) >> 8;
    if (j < 0 || j >= CN) continue;
    for (let x = cx0; x <= cx1; x++) {
      const i = (((WX[x] * TPL) >> 8) + (CH << 8)) >> 8;
      if (i < 0 || i >= CN) continue;
      const o = j * CN + i;
      const al = s.CA[o];
      if (!al) continue;
      const q = y * W + x;
      const p = q * 3;
      let r = CR[o],
        g = CG[o],
        b = CB[o];
      if (LIT[q] !== 255) {
        // under a cloud
        const lv = s.LV[o];
        const sk = (ND[o] * LIT[q] * 31) >> 16;
        const amb = 96 + (lv >> 1);
        r =
          ((30 + ((lv * 3) >> 3)) * (((L[0] * amb) >> 8) + L[sk] - L[0])) >> 8;
        g =
          ((64 + ((lv * 5) >> 3)) *
            (((L[32] * amb) >> 8) + L[32 + sk] - L[32])) >>
          8;
        b =
          ((18 + (lv >> 2)) * (((L[64] * amb) >> 8) + L[64 + sk] - L[64])) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      if (al === 255) {
        FB[p] = r;
        FB[p + 1] = g;
        FB[p + 2] = b;
      } else {
        FB[p] += ((r - FB[p]) * al) >> 8;
        FB[p + 1] += ((g - FB[p + 1]) * al) >> 8;
        FB[p + 2] += ((b - FB[p + 2]) * al) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
}
