// ===== Patternflow pattern =====
// Title:   Heliotrope
// Family:  suntrack
// Idea:    A field of young sunflowers turns its heads after the sun all day, each head toward where it last saw the sun, so a cloud's shadow leaves a patch of heads behind that swing to catch up when the light returns, and in the dark every head swings back east to wait for the morning.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: solar tracking in young sunflowers, which turn east to west by day and back at night on a circadian clock and stop once they bloom out (Atamian et al., Science 2016); original, pattern round 609
// Round:   609
// ===============================
// @matrix 64x128
// @knobs Age=-1..1, Stand=0..4, Cloud=-1..1, Facing=-1..1
//
// Knob 1: Age. How far the plants have grown. At -1 they are green buds that chase the sun quickly; in the middle the heads have just opened, gold with brown faces, and still follow it; at 1 they are ripe, heavy, browned and nodding, and face east all day whatever the sun does.
// Knob 2: Stand. How thickly the field is planted, from a few scattered plants over bare leaves to a crowded field where the heads overlap.
// Knob 3: Cloud. How much of the sky is cloud. At -1 the sky is clear and every head tracks; in the middle fair-weather cumulus drift over and their shadows hold patches of the field back; at 1 a broken grey deck shades most of the field and the heads hardly move.
// Knob 4: Facing. Which way you look. In the middle you look north with the sun behind you and the faces turned toward you at noon; toward -1 you look east into the sunrise and see the heads against the light, toward 1 west into the sunset.
//
// You stand on a little rise inside a sunflower field and look along the rows. The sun crosses the
// sky behind you in a day of about three minutes, so the heads turn from your right to your left as
// the day goes, and swing back through the short night. A head turns toward the sun only while the sun
// reaches it: under a cloud's shadow it holds still, so the shadow's path stays written in the field as
// a patch of heads pointing where the sun was when the shadow arrived, until each of them catches up
// at its own pace. The clouds overhead are the same ones whose shadows cross the field. Each day is a
// little longer or shorter than the one before and has its own weather.
//
// The device twin, heliotrope.h, draws the same frames: every number is an integer,
// the sine is a table from Bhaskara's approximation, angles come from a rational arctangent, and the
// random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const HOR = 38; // the horizon's row
const F = 56; // the focal length, LEDs
const EYE = 260; // the eye's height, cm
const CAN = 150; // the leaves' height, cm
const RF = 900; // plants are drawn one by one out to here, cm
const NPMAX = 1700;
const HCQ = 60 << 8; // the cloud deck's height in tile cells (2.5 m each, a low deck), Q8
const DAYF = 235 << 8; // the daylit share of a day, Q16
const DAYT = 13500; // ticks in a day and its night
const ELMAX = 10500; // the sun's highest, Q16 turns
const DENS = [26, 80, 165, 216, 256]; // the share of plants standing, by Stand, Q8

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);
// a signed difference of two Q16 angles, -32768..32767
const wrap = (d) => ((d + 32768) & 65535) - 32768;

// the value of a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// the angle of (x, y) in Q16 turns, counterclockwise from x, from a rational arctangent
function iatan2(y, x) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) {
    const t = tdiv(ay * 32768, ax);
    a = ((t * 8192) >> 15) + ((((t * (32768 - t)) >> 15) * 2848) >> 15);
  } else {
    const t = tdiv(ax * 32768, ay);
    a = 16384 - (((t * 8192) >> 15) + ((((t * (32768 - t)) >> 15) * 2848) >> 15));
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// floor(sqrt(n)) for n up to 2^31
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// a fixed generator for the tables, the same on the board
let trs = 0x9e3779b9;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}

// smooth noise on a 128 x 128 tile from three octaves of random lattices, 0..255
function noiseTile(n, octaves) {
  const acc = new Int32Array(n * n);
  for (let o = 0; o < octaves.length; o++) {
    const sp = octaves[o][0], wgt = octaves[o][1];
    const m = n / sp;
    const lat = new Int32Array(m * m);
    for (let i = 0; i < m * m; i++) lat[i] = trnd() >>> 24;
    for (let y = 0; y < n; y++) {
      const ly = Math.floor(y / sp), fy = Math.floor(((y % sp) * 256) / sp);
      const wy = (fy * fy * (768 - 2 * fy)) >> 16;
      for (let x = 0; x < n; x++) {
        const lx = Math.floor(x / sp), fx = Math.floor(((x % sp) * 256) / sp);
        const wx = (fx * fx * (768 - 2 * fx)) >> 16;
        const a = lat[ly * m + lx], b = lat[ly * m + ((lx + 1) % m)];
        const c = lat[((ly + 1) % m) * m + lx], d = lat[((ly + 1) % m) * m + ((lx + 1) % m)];
        const top = a + (((b - a) * wx) >> 8), bot = c + (((d - c) * wx) >> 8);
        acc[y * n + x] += (top + (((bot - top) * wy) >> 8)) * wgt;
      }
    }
  }
  let lo = 1 << 30, hi = 0;
  for (let i = 0; i < n * n; i++) {
    if (acc[i] < lo) lo = acc[i];
    if (acc[i] > hi) hi = acc[i];
  }
  const out = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) out[i] = Math.floor(((acc[i] - lo) * 255) / (hi - lo));
  return out;
}

// the clouds, 128 x 128 cells of 2.5 m that wrap
const CT = noiseTile(128, [
  [32, 3],
  [16, 4],
  [8, 3],
  [4, 1],
]);
// the leaves, 64 x 64 texels of 8 cm that wrap: a leaf in each 4 x 4 cell, lit in the middle and dark at the edges
const LT = new Uint8Array(64 * 64);
{
  const CX = new Int32Array(256), CY = new Int32Array(256), CB = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    CX[i] = ((i & 15) << 6) + 8 + ((trnd() >>> 24) % 48);
    CY[i] = ((i >> 4) << 6) + 8 + ((trnd() >>> 24) % 48);
    CB[i] = 150 + ((trnd() >>> 24) % 106);
  }
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const px = (x << 4) + 8, py = (y << 4) + 8;
      let d1 = 1 << 30, d2 = 1 << 30, b1 = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const c = ((((y >> 2) + dy) & 15) << 4) | (((x >> 2) + dx) & 15);
          let ex = CX[c] - px, ey = CY[c] - py;
          if (ex > 512) ex -= 1024;
          if (ex < -512) ex += 1024;
          if (ey > 512) ey -= 1024;
          if (ey < -512) ey += 1024;
          const d = ex * ex + ey * ey;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            b1 = CB[c];
          } else if (d < d2) d2 = d;
        }
      // the gap between two leaves is where the nearest two are nearly as near
      const gap = isqrt(d2) - isqrt(d1);
      const e = gap > 24 ? 256 : gap * 10 + 16;
      LT[y * 64 + x] = (b1 * e) >> 8;
    }
}

// the field: a plant every 50 cm or so, all round you but for the step you stand on and the wedge behind you that Facing never turns to
const PX = new Int16Array(NPMAX), PZ = new Int16Array(NPMAX), PH = new Int16Array(NPMAX);
const PR = new Int16Array(NPMAX), PK = new Uint8Array(NPMAX);
const PU = new Int16Array(NPMAX), PV = new Int16Array(NPMAX); // where it stands on the cloud tile, Q8 cells
let NP = 0;
for (let gz = -13; gz < 25 && NP < NPMAX; gz++)
  for (let gx = -25; gx < 25 && NP < NPMAX; gx++) {
    const x = gx * 50 + 25 + ((trnd() >>> 24) % 31) - 15;
    const z = gz * 50 + 25 + ((trnd() >>> 24) % 31) - 15;
    const d2 = x * x + z * z;
    const r1 = trnd() >>> 24, r2 = trnd() >>> 24, r3 = trnd() >>> 24;
    if (d2 > RF * RF || d2 < 34 * 34) continue;
    if (z < 0 && (x < 0 ? -x : x) * 4 < -z * 7) continue;
    PX[NP] = x;
    PZ[NP] = z;
    PH[NP] = 176 + ((r1 * 50) >> 8);
    PR[NP] = 210 + ((r2 * 90) >> 8);
    PK[NP] = r3;
    PU[NP] = tdiv(x * 128, 125);
    PV[NP] = tdiv(z * 128, 125);
    NP++;
  }

// the arctangent of each column's offset from the middle, Q16 turns, clockwise to the right
const ATX = new Int32Array(W);
for (let x = 0; x < W; x++) ATX[x] = wrap(iatan2(2 * x - 63, 2 * F));

// a head's face in its own disc coordinates, 64 x 64 over -1..1: the radius (Q8) and the angle (256 a turn)
const RAD = new Int32Array(64 * 64), ANG = new Int32Array(64 * 64);
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) {
    const a = i * 32 + 16 - 1024, b = j * 32 + 16 - 1024;
    RAD[j * 64 + i] = isqrt(a * a + b * b) >> 2;
    ANG[j * 64 + i] = iatan2(b, a) >> 8;
  }

// a triangle wave, 0 at the middle of a petal and 256 between petals
function tri(a, n) {
  const p = (a * n) & 255;
  return p < 128 ? p * 2 : (255 - p) * 2;
}

// the faces and backs of the heads at this age, coloured, and their masks
const TF = new Uint8Array(64 * 64 * 3), TB = new Uint8Array(64 * 64 * 3);
const MF = new Uint8Array(64 * 64), MB = new Uint8Array(64 * 64);
function buildHeads(k1) {
  const rc = at3([214, 118, 168], k1); // the disc's edge, Q8
  const ro = at3([206, 256, 222], k1); // the petal tips
  const dep = at3([34, 60, 90], k1); // how deep the gaps between petals cut
  const rb = at3([200, 178, 186], k1); // the bracts' reach on the back
  const PET = [at3([128, 255, 178], k1), at3([166, 178, 92], k1), at3([40, 18, 22], k1)];
  const DI = [at3([62, 50, 36], k1), at3([86, 24, 18], k1), at3([30, 8, 8], k1)];
  const DO = [at3([92, 108, 70], k1), at3([110, 62, 40], k1), at3([34, 14, 12], k1)];
  const BR = [at3([50, 58, 84], k1), at3([102, 106, 84], k1), at3([26, 28, 26], k1)];
  for (let t = 0; t < 4096; t++) {
    const r = RAD[t], a = ANG[t];
    const g = tri(a, 21);
    const edge = ro - ((dep * g) >> 8);
    MF[t] = 0;
    MB[t] = 0;
    // the face
    if (r < rc) {
      const f = tdiv(r * 256, rc);
      const k = f > 200 ? 256 : tdiv(f * 256, 200);
      const ring = f > 150 && f < 200 ? 30 : 0;
      for (let c = 0; c < 3; c++) TF[t * 3 + c] = clamp(DI[c] + (((DO[c] - DI[c]) * k) >> 8) + ring, 0, 255);
      MF[t] = 1;
    } else if (r < edge) {
      const sh = 256 - ((g * 70) >> 8) - tdiv((r - rc) * 40, ro - rc + 1);
      for (let c = 0; c < 3; c++) TF[t * 3 + c] = (PET[c] * sh) >> 8;
      MF[t] = 1;
    }
    // the back: green bracts, with the petal tips past them
    const g2 = tri(a + 5, 13);
    const be = rb - ((26 * g2) >> 8);
    if (r < be) {
      const sh = 230 - ((r * 50) >> 8) - ((g2 * 30) >> 8);
      for (let c = 0; c < 3; c++) TB[t * 3 + c] = (BR[c] * sh) >> 8;
      MB[t] = 1;
    } else if (r < edge) {
      const sh = 190 - ((g * 60) >> 8);
      for (let c = 0; c < 3; c++) TB[t * 3 + c] = (PET[c] * sh) >> 8;
      MB[t] = 1;
    }
  }
}

function newState() {
  return {
    init: 0, rs: 1, acc: 0, t: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, tk1: -9999, lyaw: -1,
    A: new Int32Array(NPMAX), E: new Int32Array(NPMAX), RT: new Int32Array(NPMAX),
    SW: new Int32Array(NPMAX), SF: new Int32Array(NPMAX), SHF: new Int32Array(NPMAX),
    ph: 0, dstep: 0, saz: 0, sel: 0, sunI: 0, moonI: 0,
    ox: 0, oz: 0, wdx: 0, wdz: 0, wo: 0, wt: 0, wnext: 0, dw: 0,
    fa: 16384, fe: 0, fsh: 256,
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

// a day starts at sunrise: its length, its wind and its weather
function newDay(s) {
  const len = DAYT - 900 + rndi(s, 1800);
  s.dw = rndi(s, 220) - 110; // a clearer or a cloudier day than Cloud asks for
  s.wnext = 0;
  s.dstep = tdiv(1 << 24, len);
  const a = 4000 + rndi(s, 9000); // the clouds come from the west and south-west
  s.wdx = (cosQ(a) * 1300) >> 14;
  s.wdz = (sinQ(a) * 1300) >> 14;
}

// the cloud tile at a Q8 cell position, 0..255, bilinear
function cloudAt(u, v) {
  const x0 = (u >> 8) & 127, y0 = (v >> 8) & 127, fx = u & 255, fy = v & 255;
  const x1 = (x0 + 1) & 127, y1 = (y0 + 1) & 127;
  const a = CT[y0 * 128 + x0], b = CT[y0 * 128 + x1], c = CT[y1 * 128 + x0], d = CT[y1 * 128 + x1];
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// the threshold the clouds stand above at this cover, 0..255
const coverOf = (s) => clamp(at3([-120, 108, 232], s.k3) + s.wo, 0, 256);

function sunNow(s) {
  const dp = s.ph >> 8;
  if (dp < DAYF) {
    const u = tdiv(dp * 256, DAYF >> 8);
    s.saz = 16384 + (u >> 1);
    s.sel = (sinQ(u >> 1) * ELMAX) >> 14;
  } else {
    const v = tdiv((dp - DAYF) * 256, (65536 - DAYF) >> 8);
    s.saz = (49152 + (v >> 1)) & 65535;
    s.sel = -((sinQ(v >> 1) * 6000) >> 14);
  }
  s.sunI = clamp(tdiv((s.sel + 360) * 256, 1960), 0, 256);
  // the full moon stands opposite the sun
  s.moonI = clamp(tdiv(-s.sel * 256, 1200), 0, 256);
}

// the shadow-cast offset on the cloud tile for the sun now, or the moon once the sun is down, Q8 cells
function shadowShift(s) {
  const moon = s.sunI === 0;
  const el = moon ? -s.sel : s.sel, az = moon ? s.saz + 32768 : s.saz;
  const se = sinQ(el), ce = cosQ(el);
  const sd = se < 1640 ? 1640 : se;
  const hx = (ce * sinQ(az)) >> 14, hz = (ce * cosQ(az)) >> 14;
  return [tdiv(HCQ * hx, sd), tdiv(HCQ * hz, sd)];
}

// light at a ground spot, Q8: 256 in the sun, lower under a cloud's shadow
function sunlitAt(s, thr, u, v) {
  const d = cloudAt(u, v) - thr;
  return d <= 0 ? 256 : d >= 40 ? 56 : 256 - d * 5;
}

function tick(s) {
  s.t++;
  s.ph += s.dstep;
  if (s.ph >= 1 << 24) {
    s.ph -= 1 << 24;
    newDay(s);
  }
  sunNow(s);
  // the weather wanders round what Cloud asks for
  if (--s.wnext <= 0) {
    s.wnext = 600 + rndi(s, 2400);
    s.wt = s.dw + rndi(s, 100) - 50;
  }
  if ((s.t & 7) === 0) s.wo += s.wt > s.wo ? 1 : s.wt < s.wo ? -1 : 0;
  s.ox = (s.ox + s.wdx) & ((128 << 16) - 1);
  s.oz = (s.oz + s.wdz) & ((128 << 16) - 1);
  const thr = 255 - coverOf(s);
  const sh = shadowShift(s);
  const cu = (s.ox >> 8) + sh[0], cv = (s.oz >> 8) + sh[1];
  const day = (s.ph >> 8) < DAYF && s.sunI > 0;
  const trk = at3([256, 236, 0], s.k1);
  const nod = at3([1400, 0, -7600], s.k1);
  const daz = 16384 + ((wrap(s.saz - 16384) * trk) >> 8);
  const del = nod + ((((s.sel * 3) >> 3) * trk) >> 8);
  const nel = nod + ((1200 * trk) >> 8);
  const night = (s.ph >> 8) >= DAYF;
  // a head stands for the far field, as if at the middle of the field
  {
    const lit = sunlitAt(s, thr, cu, cv);
    s.fsh += (lit - s.fsh) >> 3;
    if (!day || s.fsh > 140 || trk === 0) {
      const ta = day ? daz : 16384, te = day ? del : nel;
      let st = tdiv(wrap(ta - s.fa) * 10, 4096);
      if (night) st = clamp(wrap(ta - s.fa), -36, 36);
      s.fa = (s.fa + st) & 65535;
      s.fe += tdiv((te - s.fe) * 10, 4096);
    }
  }
  for (let i = 0; i < NP; i++) {
    const u = cu + PU[i], v = cv + PV[i];
    // each plant reads the shade over it every fourth tick
    if (((i + s.t) & 3) === 0) s.SHF[i] += (sunlitAt(s, thr, u, v) - s.SHF[i]) >> 1;
    // and turns every second tick, twice as far
    if ((i + s.t) & 1) continue;
    let ta, te;
    const rt = s.RT[i] * 2;
    if (day) {
      if (s.SHF[i] < 140 && trk > 0) continue; // it holds where it last saw the sun
      ta = daz;
      te = del;
    } else {
      ta = 16384;
      te = nel;
    }
    const d = wrap(ta - s.A[i]);
    let st = tdiv(d * rt, 4096);
    st = st > 120 ? 120 : st < -120 ? -120 : st;
    // by night the clock turns it back east, steadily, each head at its own pace
    const vn = 2 * rt + 28;
    if (night) st = d > vn ? vn : d < -vn ? -vn : d;
    s.A[i] = (s.A[i] + st) & 65535;
    s.E[i] += tdiv((te - s.E[i]) * rt, 4096);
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
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    newDay(s);
    s.dw = 0;
    s.ph = 17540 << 8; // so that it opens a little before noon
    s.ox = rndi(s, 128) << 16;
    s.oz = rndi(s, 128) << 16;
    s.wnext = 0;
    sunNow(s);
    for (let i = 0; i < NP; i++) {
      s.RT[i] = 7 + rndi(s, 9);
      s.SW[i] = rndi(s, 65536);
      s.SF[i] = 90 + rndi(s, 80);
      s.A[i] = (s.saz - 1500 + rndi(s, 3000)) & 65535;
      s.E[i] = rndi(s, 1600) - 800;
      s.SHF[i] = 256;
    }
    s.fa = s.saz;
    // the field has been turning a while when the panel opens, and opens in the sun
    for (let t = 0; t < 900; t++) tick(s);
    for (let k = 0; k < 64; k++) {
      const sh = shadowShift(s);
      if (sunlitAt(s, 255 - coverOf(s), (s.ox >> 8) + sh[0], (s.oz >> 8) + sh[1]) === 256) break;
      s.ox = (s.ox + (3 << 16)) & ((128 << 16) - 1);
    }
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the frame: colour sums and the nearest depth drawn at each LED
const FR = new Int32Array(W * H), FG = new Int32Array(W * H), FB = new Int32Array(W * H);
const ZB = new Int32Array(W * H);
const SKR = new Int32Array(H), SKG = new Int32Array(H), SKB = new Int32Array(H);
const GLW = new Int32Array(W), FC = new Int32Array(W);

const mix = (a, b, t) => a + (((b - a) * t) >> 8);

// the leaves under each LED below the horizon, as their colour before the light, kept until Facing turns
const GN = W * (H - HOR);
const LCR = new Uint8Array(GN), LCG = new Uint8Array(GN), LCB = new Uint8Array(GN), LFV = new Uint8Array(GN);
const RGX = new Int32Array(H), RGZ = new Int32Array(H), RDX = new Int32Array(H), RDZ = new Int32Array(H);
const RHZ = new Int32Array(H), RFAR = new Int32Array(H);
const LAR = new Int32Array(9), LAG = new Int32Array(9), LAB = new Int32Array(9);
const CLL = new Int32Array(41), CLA = new Int32Array(41), CLR = new Int32Array(41), CLG = new Int32Array(41), CLB = new Int32Array(41);
function leafCache(fx, fz, rx, rz) {
  for (let y = HOR; y < H; y++) {
    const rr = 2 * (y - HOR) + 1;
    const dcm = tdiv(2 * F * (EYE - CAN), rr); // depth of the leaves at this row, cm
    const lat = tdiv(dcm * 256, F); // Q8 cm across per LED
    const xl = (-63 * lat) >> 9; // cm at the left edge
    const wx = (xl * rx + dcm * fx) >> 14, wz = (xl * rz + dcm * fz) >> 14;
    const dlx = (lat * rx) >> 14, dlz = (lat * rz) >> 14; // Q8 cm per LED
    let gx = wx << 8, gz = wz << 8; // Q8 cm
    RGX[y] = gx;
    RGZ[y] = gz;
    RDX[y] = dlx;
    RDZ[y] = dlz;
    RHZ[y] = clamp(tdiv(dcm * 200, 9000), 0, 200);
    RFAR[y] = clamp(tdiv((dcm - 780) * 256, 400), 0, 256);
    const tex = clamp(256 - tdiv(dcm * 256, 2600), 0, 256);
    for (let x = 0; x < W; x++) {
      const c = (y - HOR) * W + x;
      // the leaves' texel, read between its four corners
      const tx = gx >> 3, tz = gz >> 3; // Q8 texels
      const lx = (tx >> 8) & 63, lz = (tz >> 8) & 63, fx8 = tx & 255, fz8 = tz & 255;
      const lx1 = (lx + 1) & 63, lz1 = (lz + 1) & 63;
      const la = LT[lz * 64 + lx], lb = LT[lz * 64 + lx1], lc = LT[lz1 * 64 + lx], ld = LT[lz1 * 64 + lx1];
      const ltop = la + (((lb - la) * fx8) >> 8), lbot = lc + (((ld - lc) * fx8) >> 8);
      const lt = ltop + (((lbot - ltop) * fz8) >> 8);
      const lv = 140 + (((lt - 140) * tex) >> 8);
      LCR[c] = (26 * lv) >> 7;
      LCG[c] = (66 * lv) >> 7;
      LCB[c] = (18 * lv) >> 7;
      LFV[c] = 120 + ((LT[(lz ^ 21) * 64 + lx] * 136) >> 8);
      gx += dlx;
      gz += dlz;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (s.tk1 !== s.k1) {
    buildHeads(s.k1);
    s.tk1 = s.k1;
  }
  const yaw = (-s.k4 * 64) & 65535;
  const fx = sinQ(yaw), fz = cosQ(yaw), rx = fz, rz = -fx;
  const sI = s.sunI;
  const moon = sI === 0;
  const lI = moon ? s.moonI : sI;
  // the sun's colour: warm when low, white when high
  const warm = clamp(256 - tdiv(s.sel * 256, 3600), 0, 256);
  const SCR = moon ? 230 : 255, SCG = moon ? 230 : mix(246, 150, warm), SCB = moon ? 230 : mix(228, 70, warm);
  const lel = moon ? -s.sel : s.sel, laz = moon ? s.saz + 32768 : s.saz;
  const ce = cosQ(lel), se = sinQ(lel);
  const sx = (ce * sinQ(laz)) >> 14, sy = se, sz = (ce * cosQ(laz)) >> 14;
  // the light that comes from the sky, Q8 per channel
  const dayA = sI;
  const AMR = mix(44, 92, dayA), AMG = mix(62, 100, dayA), AMB = mix(120, 120, dayA); // by night, the moon's
  const thr = 255 - coverOf(s);
  const cov = coverOf(s);
  // the sky by row
  const dim = 256 - ((cov * 90) >> 8);
  for (let y = 0; y < HOR; y++) {
    const t = tdiv(y * 256, HOR);
    const t2 = (t * t) >> 8;
    const zr = mix(6, 34, dayA), zg = mix(14, 84, dayA), zb = mix(48, 196, dayA);
    const hr = mix(mix(34, 150, dayA), 236, (warm * dayA) >> 8), hg = mix(mix(52, 186, dayA), 150, (warm * dayA) >> 8), hb = mix(mix(104, 226, dayA), 96, (warm * dayA) >> 8);
    SKR[y] = (mix(zr, hr, t2) * dim) >> 8;
    SKG[y] = (mix(zg, hg, t2) * dim) >> 8;
    SKB[y] = (mix(zb, hb, t2) * dim) >> 8;
  }
  // each column's bearing; the glow toward the sun and how much the far heads face you
  const fcos = cosQ(wrap(s.fe)) >> 6;
  for (let x = 0; x < W; x++) {
    const bear = (yaw + ATX[x]) & 65535;
    const c = cosQ(wrap(bear - s.saz)) >> 6; // Q8, 256 toward the sun
    const g = c > 0 ? (c * c) >> 8 : 0;
    GLW[x] = (((g * g) >> 8) * warm) >> 8;
    const f = -(cosQ(wrap(s.fa - bear)) >> 6);
    FC[x] = f > 0 ? (f * fcos) >> 8 : 0;
  }
  const glowOn = s.sel > -2400 ? 256 : clamp(256 - tdiv((-2400 - s.sel) * 256, 1800), 0, 256);
  // the sky and its clouds, whose colour and cover go by how far the tile stands above the threshold
  const ou = s.ox >> 8, ov = s.oz >> 8;
  const cn = 40 + ((s.moonI * 130) >> 8); // the clouds by moonlight
  const wd = (warm * dayA) >> 8;
  const cR = mix(cn, 250, dayA), cG = mix(cn, mix(250, 176, wd), dayA), cB = mix(cn, mix(255, 150, wd), dayA);
  for (let d = 1; d <= 40; d++) {
    const lit = 256 - d * 2;
    CLL[d] = lit;
    CLA[d] = d * 10 > 256 ? 256 : d * 10;
    CLR[d] = (cR * lit) >> 8;
    CLG[d] = (cG * lit) >> 8;
    CLB[d] = (cB * lit) >> 8;
  }
  for (let y = 0; y < HOR; y++) {
    const r = HOR - y; // rows above the horizon
    const dq = tdiv(F * HCQ, r * 2 - 1) * 2; // how far out the deck is seen at this row, Q8 cells
    const step = tdiv(HCQ * 2, r * 2 - 1); // Q8 cells per LED across
    const x0 = (-63 * step) >> 1;
    let u = (((x0 >> 5) * rx + (dq >> 5) * fx) >> 9) + ou;
    let v = (((x0 >> 5) * rz + (dq >> 5) * fz) >> 9) + ov;
    const du = (step * rx) >> 14, dv = (step * rz) >> 14;
    const haze = r >= 12 ? 256 : r * 21;
    const nearH = 256 - tdiv((HOR - r) * 256, HOR); // 256 at the horizon
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let R = SKR[y], G = SKG[y], B = SKB[y];
      const gw = GLW[x] ? (((GLW[x] * nearH) >> 8) * glowOn) >> 8 : 0;
      if (gw) {
        R += (gw * 140) >> 8;
        G += (gw * 70) >> 8;
        B += (gw * 20) >> 8;
      }
      let d = CT[((v >> 8) & 127) * 128 + ((u >> 8) & 127)] - thr; // each LED spans more than a cell up here
      if (d > 0) {
        if (d > 40) d = 40;
        const al = (CLA[d] * haze) >> 8;
        const cr = gw ? CLR[d] + ((((gw * 60) >> 8) * CLL[d]) >> 8) : CLR[d];
        R = mix(R, cr, al);
        G = mix(G, CLG[d], al);
        B = mix(B, CLB[d], al);
      }
      FR[o] = R;
      FG[o] = G;
      FB[o] = B;
      if (y >= HOR - 8) ZB[o] = 1 << 20; // no head reaches higher
      u += du;
      v += dv;
    }
  }
  // the leaves, and past the near plants the far field of heads
  if (s.lyaw !== yaw) {
    leafCache(fx, fz, rx, rz);
    s.lyaw = yaw;
  }
  const sh = shadowShift(s);
  const leafSun = (lI * (se > 0 ? 120 + ((se * 136) >> 14) : 120)) >> 8;
  const pl = (s.fsh * lI) >> 8;
  const fhr = (255 * (AMR + ((SCR * pl) >> 8))) >> 8, fhg = (180 * (AMG + ((SCG * pl) >> 8))) >> 8, fhb = (22 * (AMB + ((SCB * pl) >> 8))) >> 8;
  const skr = SKR[HOR - 1], skg = SKG[HOR - 1], skb = SKB[HOR - 1];
  for (let y = HOR; y < H; y++) {
    const hz = RHZ[y], far = RFAR[y];
    // where the row's LEDs fall on the cloud tile, Q16 cells
    let qu = ((ou + sh[0]) << 8) + tdiv(RGX[y] * 128, 125), qv = ((ov + sh[1]) << 8) + tdiv(RGZ[y] * 128, 125);
    const dqu = tdiv(RDX[y] * 128, 125), dqv = tdiv(RDZ[y] * 128, 125);
    // the light at every eighth LED, the haze taken out of it where no far heads come between
    const nh = far > 0 ? 256 : 256 - hz;
    for (let k = 0; k <= 8; k++) {
      const sl = (leafSun * sunlitAt(s, thr, qu >> 8, qv >> 8)) >> 8;
      LAR[k] = ((AMR + ((SCR * sl) >> 8)) * nh) >> 8;
      LAG[k] = ((AMG + ((SCG * sl) >> 8)) * nh) >> 8;
      LAB[k] = ((AMB + ((SCB * sl) >> 8)) * nh) >> 8;
      qu += dqu * 8;
      qv += dqv * 8;
    }
    const har = far > 0 ? 0 : (skr * hz) >> 8, hag = far > 0 ? 0 : (skg * hz) >> 8, hab = far > 0 ? 0 : (skb * hz) >> 8;
    let o = y * W, c = (y - HOR) * W;
    for (let k = 0; k < 8; k++) {
      // and a straight line between
      let lr = LAR[k] << 3, lg = LAG[k] << 3, lb = LAB[k] << 3;
      const dr = LAR[k + 1] - LAR[k], dg = LAG[k + 1] - LAG[k], db = LAB[k + 1] - LAB[k];
      for (let j = 0; j < 8; j++, o++, c++) {
        let R = ((LCR[c] * (lr >> 3)) >> 8) + har, G = ((LCG[c] * (lg >> 3)) >> 8) + hag, B = ((LCB[c] * (lb >> 3)) >> 8) + hab;
        if (far > 0) {
          // heads too small to draw one by one: gold where they face you
          const kk = (((FC[(k << 3) + j] * far) >> 8) * LFV[c]) >> 8;
          R = mix(mix(R, fhr, kk), skr, hz);
          G = mix(mix(G, fhg, kk), skg, hz);
          B = mix(mix(B, fhb, kk), skb, hz);
        }
        FR[o] = R;
        FG[o] = G;
        FB[o] = B;
        ZB[o] = 1 << 20;
        lr += dr;
        lg += dg;
        lb += db;
      }
    }
  }
  // the plants, each head a disc turned by its azimuth and elevation
  const kq = s.k2 >> 8, kf = s.k2 & 255;
  const dn = kq >= 4 ? 256 : DENS[kq] + (((DENS[kq + 1] - DENS[kq]) * kf) >> 8);
  const size = at3([150, 256, 290], s.k1);
  for (let i = 0; i < NP; i++) {
    if (PK[i] >= dn) continue;
    const cx = (PX[i] * rx + PZ[i] * rz) >> 14, cz = (PX[i] * fx + PZ[i] * fz) >> 14;
    if (cz < 60) continue;
    const rr = (15 * PR[i] * size) >> 16; // the head's radius, cm
    const ax = cx < 0 ? -cx : cx;
    if ((ax - rr - 20) * F > 34 * cz) continue;
    const dh = EYE - PH[i];
    const icz = tdiv(1 << 20, cz);
    const qx = (cx * icz) >> 6, qh = (dh * icz) >> 6; // across and down over depth, Q14
    const sxq = 32 * 256 + ((F * qx) >> 6), syq = HOR * 256 + ((F * qh) >> 6);
    // its normal, with a little nodding of its own
    const sw = (sinQ(s.SW[i] + Math.imul(s.t, s.SF[i])) * 260) >> 14;
    const A = s.A[i], E = s.E[i] + sw;
    const cE = cosQ(E), sE = sinQ(E), sA = sinQ(A), cA = cosQ(A);
    const nx = (cE * sA) >> 14, ny = sE, nz = (cE * cA) >> 14;
    const ux = cA, uz = -sA; // across the face, level
    const vx = (ny * uz) >> 14, vy = (nz * ux - nx * uz) >> 14, vz = -((ny * ux) >> 14); // up the face
    const ucx = (ux * rx + uz * rz) >> 14, ucz = (ux * fx + uz * fz) >> 14;
    const vcx = (vx * rx + vz * rz) >> 14, vcz = (vx * fx + vz * fz) >> 14;
    const ncx = (nx * rx + nz * rz) >> 14, ncz = (nx * fx + nz * fz) >> 14;
    const K = (F * rr * icz) >> 12;
    const Ux = (K * (ucx - ((qx * ucz) >> 14))) >> 14, Uy = -((K * ((qh * ucz) >> 14)) >> 14);
    const Vx = (K * (vcx - ((qx * vcz) >> 14))) >> 14, Vy = -((K * (vy + ((qh * vcz) >> 14))) >> 14);
    let det = Ux * Vy - Uy * Vx;
    const big = (Math.abs(Ux) + Math.abs(Uy) > Math.abs(Vx) + Math.abs(Vy) ? Math.abs(Ux) + Math.abs(Uy) : Math.abs(Vx) + Math.abs(Vy));
    const dmin = big * 150;
    if (det >= 0 && det < dmin) det = dmin;
    if (det < 0 && det > -dmin) det = -dmin;
    if (det === 0) continue;
    // which side faces you, and the light on it
    const toward = -(ncx * cx - ny * dh + ncz * cz);
    const front = toward > 0;
    const ns = ((nx * sx + ny * sy + nz * sz) >> 14) * (front ? 1 : -1);
    const lit = (s.SHF[i] * lI) >> 8;
    const dif = ns > 0 ? (ns * lit) >> 14 : 0;
    const back = ns < 0 ? ((-ns * lit) >> 14) >> 2 : 0; // light through the petals
    const LR = AMR + ((SCR * (dif + back)) >> 8), LG = AMG + ((SCG * (dif + back)) >> 8), LB = AMB + ((SCB * (dif + back)) >> 8);
    const hz = clamp(tdiv(cz * 160, 2600), 0, 160);
    // the haze, taken out of the light and added after
    const HR = (LR * (256 - hz)) >> 8, HG = (LG * (256 - hz)) >> 8, HB = (LB * (256 - hz)) >> 8;
    const har = (SKR[HOR - 1] * hz) >> 8, hag = (SKG[HOR - 1] * hz) >> 8, hab = (SKB[HOR - 1] * hz) >> 8;
    const T = front ? TF : TB, M = front ? MF : MB;
    // a step of one LED across and down, in disc units (Q9)
    const iax = tdiv(Vy * 131072, det), iay = -tdiv(Vx * 131072, det);
    const ibx = -tdiv(Uy * 131072, det), iby = tdiv(Ux * 131072, det);
    const ex = ((Math.abs(Ux) + Math.abs(Vx)) >> 8) + 1, ey = ((Math.abs(Uy) + Math.abs(Vy)) >> 8) + 1;
    const x0 = clamp((sxq >> 8) - ex, 0, W - 1), x1 = clamp((sxq >> 8) + ex, 0, W - 1);
    const y0 = clamp((syq >> 8) - ey, HOR - 8, H - 1), y1 = clamp((syq >> 8) + ey, 0, H - 1);
    const zq = cz;
    // the stem, close by
    if (cz < 420) {
      const sw2 = (F * 4 * icz) >> 20;
      const w2 = sw2 < 1 ? 1 : sw2;
      const xs0 = (sxq >> 8) - (w2 >> 1);
      const yst = (syq >> 8) + (ey >> 1);
      let yen = HOR + ((F * (EYE - CAN) * icz) >> 20);
      yen = yen > H ? H : yen;
      const sr = (40 * LR) >> 8, sg = (84 * LG) >> 8, sb = (26 * LB) >> 8;
      for (let y = yst < 0 ? 0 : yst; y < yen; y++)
        for (let x = xs0; x < xs0 + w2; x++) {
          if (x < 0 || x >= W) continue;
          const o = y * W + x;
          if (ZB[o] <= zq + 2) continue;
          FR[o] = sr;
          FG[o] = sg;
          FB[o] = sb;
          ZB[o] = zq + 2;
        }
    }
    for (let y = y0; y <= y1; y++) {
      const dyq = (y << 8) + 128 - syq;
      const dxq = (x0 << 8) + 128 - sxq;
      let a = ((dxq * iax) >> 8) + ((dyq * iay) >> 8);
      let b = ((dxq * ibx) >> 8) + ((dyq * iby) >> 8);
      for (let x = x0; x <= x1; x++, a += iax, b += ibx) {
        if (a <= -512 || a >= 512 || b <= -512 || b >= 512) continue;
        const t = ((b + 512) >> 4) * 64 + ((a + 512) >> 4);
        if (!M[t]) continue;
        const o = y * W + x;
        if (ZB[o] <= zq) continue;
        FR[o] = ((T[t * 3] * HR) >> 8) + har;
        FG[o] = ((T[t * 3 + 1] * HG) >> 8) + hag;
        FB[o] = ((T[t * 3 + 2] * HB) >> 8) + hab;
        ZB[o] = zq;
      }
    }
  }
  // by night the eye sees in blue and grey
  const nt = clamp(256 - sI * 3, 0, 256);
  for (let o = 0; o < W * H; o++) {
    let r = FR[o], g = FG[o], b = FB[o];
    if (nt > 0) {
      const L = (r * 77 + g * 150 + b * 29) >> 8;
      r = mix(r, (L * 170) >> 8, nt);
      g = mix(g, (L * 220) >> 8, nt);
      b = mix(b, (L * 330) >> 8, nt);
    }
    display.setPixel(o & 63, o >> 6, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
  }
}
