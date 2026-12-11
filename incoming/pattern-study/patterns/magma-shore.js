// ===== Patternflow pattern =====
// Title:   Magma Shore
// Family:  magmaocean
// Idea:    A lava planet that keeps one face to its star, seen from far out over its evening edge, the whole globe 56 LEDs across in the dark. At the bottom is the day side, where the hot spot of the magma sea glows yellow under a pale haze of lit rock vapour and the rafts of crust on it stand grey in the starlight. Up the globe the star sets, the sea cools to orange and its rafts pack into a crust, and past the shore the night side is black plates whose cracks glow red, where now and then a plate founders or a vent opens.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Spitzer 4.5 micron phase curve of 55 Cancri e (Demory and others, 2016): a day side near 2700 K, a night side near 1380 K and the hottest point 41 degrees east of the point under the star (from memory, not checked); the star's disc 32 degrees wide in that sky, from a ratio of orbit to star radius near 3.5, so the terminator is a band and not a line; crust plates on a lava lake, bright cracks and plates that founder, as filmed at Kilauea and Erta Ale; the rafts, the vents and the sizes are invented; original, pattern round 406
// Round:   406
// ===============================
// @matrix 64x128
// @knobs Orbit=-1..1, Sea=0..4, Tide=-1..1, Rafts=-1..1
//
// Knob 1: Orbit. Where you are round the planet. At -1 you are over the day side, 30 degrees from the point under the star, with the hot spot near the middle of a lit ball; at 0, where it opens, past the evening edge, daylight below and the glowing sea running up into the dark; at 1 over midnight, black crust and red cracks with the sea a bright rim at the bottom.
// Knob 2: Sea. How far the molten sea reaches from the hot spot. At 0 its shore is 30 degrees out and most of the planet is crust; at 2, where it opens, 90 degrees, so it runs past the evening edge into the night; at 4, 150 degrees, and the crust is a cap on the far side.
// Knob 3: Tide. How much the star's pull works the night side. At -1 the crust beyond the shore is dead and black; at 0 its cracks glow red and a vent opens now and then; at 1 the cracks stand wide and run orange, each plate glows by its own share and the hottest have gone under into lakes, none of them as hot as the sea round the hot spot, and vents and foundering plates come one after another.
// Knob 4: Rafts. How much crust floats on the sea. At -1 the sea is open melt and no raft stands on it; halfway down small rafts stand far apart; near 0, where it opens, rafts drift out from the hot spot and pack toward the shore; at 1 the crust closes in on the hot spot, so the sea shows as bright seams round a small pool.

const W = 64;
const H = 128;
const DUH = 293; // half an LED in Q14 of the radius: the planet is 28 LEDs in radius
const RPX8 = 224; // that radius in eighths of an LED
const CXQ = 63; // u = (2x - CXQ) * DUH
const CYQ = 133; // v = (CYQ - 2y) * DUH: the middle of the disc at row 66.5
const NS = 72; // crust plates fixed on the planet
const NR = 64; // rafts on the sea
const RS10 = 368; // a fixed plate's reach in Q10 radians: 0.86 of the spacing of 72 on a sphere
const LIFE = 76000; // a raft's drift from the hot spot to the shore, ms
const W0SQ = 241592; // where a raft is born, 0.12 of the way out, squared (Q24)
const NP = 8; // vents
const NSITE = NS + NR;
const NALL = NSITE + NP;
const BW = 16; // bins of 4 x 4 LEDs
const BH = 32;
const BCAP = 20;
const RLIM = 18187; // r squared (Q14) the disc and its thin glow reach: a LED and a half past the limb

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// the whole square root of a number under 2^31, a bit at a time
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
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

// the LEDs of each row the disc and its glow reach; lo is past hi on a row they miss
const ROWLO = new Uint8Array(H);
const ROWHI = new Uint8Array(H);
for (let y = 0; y < H; y++) {
  const v = (CYQ - 2 * y) * DUH;
  const lim = RLIM * 16384 - v * v;
  ROWLO[y] = 1;
  ROWHI[y] = 0;
  if (lim <= 0) continue;
  const m = (isqrt(lim) / DUH) | 0;
  const lo = (64 - m) >> 1;
  const hi = (63 + m) >> 1;
  ROWLO[y] = lo < 0 ? 0 : lo;
  ROWHI[y] = hi > W - 1 ? W - 1 : hi;
}

// z of the unit sphere by r squared (Q14) over 16, Q14
const ZT = new Int32Array(1026);
for (let i = 0; i <= 1024; i++) ZT[i] = isqrt((16384 - 16 * i) * 16384);
// the angle from an axis by its cosine (Q14, shifted up) over 16; half a turn is 16384
const ACS = new Int32Array(2050);
for (let i = 0; i <= 2048; i++) {
  const c = i * 16 - 16384;
  let lo = 0;
  let hi = 32768;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cos16(m) >= c) lo = m;
    else hi = m;
  }
  ACS[i] = lo >> 1;
}
ACS[2049] = ACS[2048];

// smoothstep over 256
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;

function knot(arr, v) {
  let k = 0;
  while (k + 2 < arr.length && arr[k + 2] <= v) k += 2;
  if (k + 2 >= arr.length) return arr[k + 1];
  const v0 = arr[k];
  const v1 = arr[k + 2];
  return arr[k + 1] + ((((arr[k + 3] - arr[k + 1]) * (v - v0)) / (v1 - v0)) | 0);
}

// The colour of heat: what a surface at that heat gives off, black through deep red and orange to a
// pale yellow. Dark steps are pure red, since a dark orange reads brown on the panel.
const RK = [0, 0, 24, 12, 48, 40, 76, 84, 104, 140, 132, 196, 160, 236, 190, 252, 255, 255];
const GK = [0, 0, 76, 0, 104, 8, 132, 30, 160, 66, 190, 112, 222, 164, 240, 204, 255, 236];
const BK = [0, 0, 132, 0, 160, 2, 190, 10, 222, 36, 240, 84, 255, 168];
const RAMP = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  RAMP[i * 3] = knot(RK, i);
  RAMP[i * 3 + 1] = knot(GK, i);
  RAMP[i * 3 + 2] = knot(BK, i);
}

// the heat of the vapour's glow at the limb by the same distance, to the shore
const VAPK = [0, 190, 128, 176, 205, 130, 256, 0];
const VAP = new Int32Array(256);
for (let i = 0; i < 256; i++) VAP[i] = knot(VAPK, i);
// By the distance from the hot spot over the shore's (Q8, 256 at the shore), to four times it:
// the heat of open melt, of a plate's skin, and of the melt in a crack.
const SEAK = [0, 255, 40, 246, 128, 222, 215, 200, 245, 150, 266, 58, 300, 0, 1023, 0];
const PLK = [0, 110, 64, 96, 128, 74, 205, 52, 256, 38, 300, 0, 1023, 0];
const EDK = [0, 252, 40, 244, 128, 220, 256, 192, 284, 164, 333, 122, 435, 90, 640, 70, 1023, 62];
const SEAB = new Int32Array(1024);
const PLB = new Int32Array(1024);
const EDB = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  SEAB[i] = knot(SEAK, i);
  PLB[i] = knot(PLK, i);
  EDB[i] = knot(EDK, i);
}
// how far past the shore, 0 at it and 256 from 1.15 shore radii on
const NIGHTW = new Int32Array(1024);
for (let i = 0; i < 1024; i++) NIGHTW[i] = i <= 256 ? 0 : i >= 294 ? 256 : SM[(((i - 256) * 256) / 38) | 0];

// Half the width of the melt between two plates, in eighths of an LED, by the same distance: near the
// hot spot wider than any plate, so there is no crust; thin at the shore; a hairline past it.
const SWK = [0, 240, 38, 240, 56, 60, 72, 16, 96, 6, 128, 3, 192, 1, 256, 0, 1023, 0];
const SWB = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SWB[i] = knot(SWK, i);
const RAFT = 195; // a raft's reach over the shore's distance, Q10
// Past a quarter turn from the hot spot the drifting rafts crowd together, since the sphere narrows:
// a raft's reach shrinks by the square root of sin(rho)/rho, by rho (16384 half a turn) over 256, Q8
const SRT = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  if (i === 0) {
    SRT[i] = 256;
    continue;
  }
  // sin(rho)/rho with rho = i * pi / 64: 256 * sin * 64 / (i * pi), pi as 201/64
  const v = ((sin16(i * 512) * 64) / (i * 201)) | 0; // Q8 after the Q14 sine over 64
  SRT[i] = v <= 0 ? 0 : isqrt(v * 256) < 96 ? 96 : isqrt(v * 256);
}
// the glow of a crack by the distance from its edge in eighths of an LED: full at the edge, gone a LED in
const GLOW = new Int32Array(64);
for (let i = 0; i < 64; i++) GLOW[i] = i <= 1 ? 255 : i >= 8 ? 0 : 255 - ((SM[(((i - 1) * 256) / 7) | 0] * 255) >> 8);
// A crack lies in a groove in the crust, so the more the ground leans away from you the less of its
// floor you see: about z to the power 0.7, and never less than a quarter. How much is lost by z (Q14)
// over 64, and how thick the crust is by the distance from the hot spot (a little thinner on the sea)
const ZFK = [0, 192, 35, 192, 51, 173, 77, 146, 102, 121, 128, 98, 154, 77, 179, 57, 205, 37, 230, 18, 256, 0];
const ZF = new Int32Array(257);
for (let i = 0; i <= 256; i++) ZF[i] = knot(ZFK, i);
const THK = new Int32Array(1024);
for (let i = 0; i < 1024; i++) THK[i] = i <= 205 ? 208 : i >= 282 ? 256 : 208 + ((48 * SM[(((i - 205) * 256) / 77) | 0]) >> 8);
// Toward the limb the ground is seen side on, and a crack that runs along the limb is narrower than a
// LED there. Its glow is spread over the ground the LED covers: the distance into the plate counts
// for less by z (Q14) over 64, all of it from z = 0.5 on and a quarter of it at the limb, Q8
const ZW = new Int32Array(257);
for (let i = 0; i <= 256; i++) ZW[i] = i >= 128 ? 256 : 64 + ((192 * i) >> 7);

// Daylight by the cosine of the star's height (Q14, shifted up) over 32. The star is 32 degrees wide
// from here, so it sets over a band: none below -0.28, all of it above 0.28.
const DAY = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const c = i * 32 - 16384;
  const part = c <= -4587 ? 0 : c >= 4587 ? 256 : SM[(((c + 4587) * 256) / 9174) | 0];
  const mu = c < 0 ? 0 : c;
  DAY[i] = (part * (60 + ((196 * mu) >> 14))) >> 8;
}

// The star lights the rock vapour over the day side. A sight line near the limb runs through more of
// it: by z (Q14) over 64, about 0.16 / (z + 0.16), Q8
const HZ = new Int32Array(257);
for (let i = 0; i <= 256; i++) HZ[i] = ((41 * 256) / (i + 41)) | 0;
// a smooth tile of noise, 64 x 64, wrapping, cells of 8
const MOT = new Uint8Array(4096);
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    const gx = x >> 3;
    const gy = y >> 3;
    const wx = SM[(x & 7) * 32];
    const wy = SM[(y & 7) * 32];
    const a = hash(gx, gy, 77) & 255;
    const b = hash((gx + 1) & 7, gy, 77) & 255;
    const c = hash(gx, (gy + 1) & 7, 77) & 255;
    const d = hash((gx + 1) & 7, (gy + 1) & 7, 77) & 255;
    const top = a + (((b - a) * wx) >> 8);
    const bot = c + (((d - c) * wx) >> 8);
    MOT[y * 64 + x] = top + (((bot - top) * wy) >> 8);
  }

// A founder on a fixed plate by its age over 256 ms. The cracks round it flare and the melt spreads in
// from them for four seconds until the plate is under; then the new skin cools, fast at first. EVH is
// how much of the melt's heat the skin still has, over 256.
const EVE = new Int32Array(160);
const EVS = new Int32Array(160);
const EVH = new Int32Array(160);
{
  let e = 0;
  let h = 255 << 8;
  for (let i = 0; i < 160; i++) {
    if (i < 6) e += 8;
    else e -= (e * 6) >> 8;
    EVE[i] = e;
    EVS[i] = i <= 16 ? i * 4 : 0;
    if (i < 16) EVH[i] = 0;
    else {
      EVH[i] = h >> 8;
      h -= (h * 9) >> 8;
    }
  }
}
// a vent's light round it by the squared chord: a core a LED and a half wide, a halo to three and a half
const PG = new Int32Array(64);
for (let i = 0; i < 64; i++) PG[i] = i < 3 ? 255 : (255 * 9) / (i * i) | 0;

const HOT = 7464; // the hot spot, 41 degrees east of the point under the star
const HX = cos16(HOT);
const HY = sin16(HOT);
const LAT = 2913; // you sit 16 degrees north of the equator
const ROLL = -2185; // and the view is rolled 12 degrees

// the depth of the sphere under a point of the disc by its r squared (Q14)
function zOf(rr) {
  const zi = rr >> 4;
  return ZT[zi] + (((ZT[zi + 1] - ZT[zi]) * (rr & 15)) >> 4);
}
// Each bin of 4 x 4 LEDs: the point of the sphere under its middle, and the widest angle (Q10 radians)
// from that point to the point under any of its LEDs, -1 where none of them is on the disc. A plate
// goes into a bin only if it could reach that far.
const BU = new Int16Array(BW * BH);
const BV = new Int16Array(BW * BH);
const BZ = new Int16Array(BW * BH);
const BD = new Int16Array(BW * BH);
for (let by = 0; by < BH; by++)
  for (let bx = 0; bx < BW; bx++) {
    const b = by * BW + bx;
    let uc = (8 * bx + 3 - CXQ) * DUH;
    let vc = (CYQ - 8 * by - 3) * DUH;
    let rr = (uc * uc + vc * vc) >> 14;
    if (rr > 16000) {
      // off the disc or on its rim: pull the point in to just inside the limb
      const len = isqrt(uc * uc + vc * vc);
      uc = ((uc * 16200) / len) | 0;
      vc = ((vc * 16200) / len) | 0;
      rr = (uc * uc + vc * vc) >> 14;
    }
    const zc = zOf(rr);
    let dmax = -1;
    for (let y = by * 4; y < by * 4 + 4; y++)
      for (let x = bx * 4; x < bx * 4 + 4; x++) {
        const u = (2 * x - CXQ) * DUH;
        const v = (CYQ - 2 * y) * DUH;
        const r2 = (u * u + v * v) >> 14;
        if (r2 >= 16384) continue;
        const dd = 16384 - ((u * uc + v * vc + zOf(r2) * zc) >> 14);
        let d = isqrt((dd < 0 ? 0 : dd) << 7);
        d += (d >> 5) + 3;
        if (d > dmax) dmax = d;
      }
    BU[b] = uc;
    BV[b] = vc;
    BZ[b] = zc;
    BD[b] = dmax;
  }

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    fr: 0, // frames updated
    dr: -8, // the last frame drawn
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    llam: 0, lk2: 0, lk3: 0, lk4: 0,
    // sites: the planet's own frame, then the view's, then what the frame needs of each
    px: new Int32Array(NALL), py: new Int32Array(NALL), pz: new Int32Array(NALL),
    vx: new Int32Array(NALL), vy: new Int32Array(NALL), vz: new Int32Array(NALL),
    size: new Int32Array(NSITE), pph: new Int32Array(NS),
    inv: new Int32Array(NSITE), ddm: new Int32Array(NSITE), rpx: new Int32Array(NSITE),
    hb: new Int32Array(NSITE), eb: new Int32Array(NSITE), sx: new Int32Array(NSITE),
    on: new Uint8Array(NALL), dirty: new Uint8Array(NALL), vis: new Uint8Array(NALL), ta: new Int32Array(NALL),
    b0: new Uint8Array(NALL), b1: new Uint8Array(NALL), b2: new Uint8Array(NALL), b3: new Uint8Array(NALL),
    ev: new Int32Array(NS),
    // rafts
    rphi: new Int32Array(NR), rage: new Int32Array(NR), rjit: new Int32Array(NR), rjw: new Int32Array(NR),
    acc: new Int32Array(4),
    // vents
    pt: new Int32Array(NP), pdur: new Int32Array(NP), pnext: new Int32Array(NP), pint: new Int32Array(NP),
    evnext: 0,
    bins: new Uint8Array(BW * BH * BCAP), bcnt: new Uint8Array(BW * BH),
    tpl: new Uint8Array(1024), ted: new Uint8Array(1024), tsw: new Uint8Array(1024), tnw: new Uint8Array(1024), tgr: new Uint8Array(1024),
    th: new Int32Array(NS), tb: new Int32Array(NSITE), tp: 0,
    // what every LED last showed
    last: new Uint8Array(W * H * 3),
    // the view
    Xx: 0, Xy: 0, Xz: 0, Yx: 0, Yy: 0, Yz: 0, Ox: 0, Oy: 0, Oz: 0,
    invRs: 0, rs10: 0, w1: 0, w2: 0, ma: 0, mf: 0, mb: 0, mg: 0,
  };
}

// how far out a point of the planet is over the shore's distance (Q8), with the shore's slow lobes
function seaOf(st, x, y, z) {
  const ch = (x * HX + y * HY) >> 14;
  const j = ch + 16384;
  const i = j < 0 ? 0 : j > 32767 ? 2047 : j >> 4;
  const rho = ACS[i] + (((ACS[i + 1] - ACS[i]) * (j & 15)) >> 4);
  let wq = (rho * st.invRs) >> 14;
  wq += ((SIN[(((y * 5) >> 6) + st.w1) & 1023] + SIN[(((z * 7) >> 6) + st.w2) & 1023]) * 13) >> 15;
  return wq < 0 ? 0 : wq > 1023 ? 1023 : wq;
}

// Where a site stands in the view, and the bins of the panel its patch can reach. A plate's round
// patch is an ellipse on the screen, narrow toward the limb, so its box is the reach times the root
// of one less the square of that coordinate.
function place(st, i) {
  const x = st.px[i], y = st.py[i], z = st.pz[i];
  const vx = (x * st.Xx + y * st.Xy + z * st.Xz) >> 14;
  const vy = (x * st.Yx + y * st.Yy + z * st.Yz) >> 14;
  const vz = (x * st.Ox + y * st.Oy + z * st.Oz) >> 14;
  st.vx[i] = vx;
  st.vy[i] = vy;
  st.vz[i] = vz;
  st.vis[i] = 0;
  if (!st.on[i]) return;
  const reach8 = i < NSITE ? ((st.rpx[i] * 19) >> 4) + 4 : 40;
  if (vz < -(reach8 * 74 + 400)) return;
  // the patch's middle on the screen sits inside the site's own point by the cosine of the reach
  const ca = 16384 - ((reach8 * reach8 * 168) >> 10);
  const ax = (vx * ca) >> 14, ay = (vy * ca) >> 14;
  let jx = (vx * vx) >> 18, jy = (vy * vy) >> 18;
  if (jx > 1024) jx = 1024;
  if (jy > 1024) jy = 1024;
  const rx8 = ((reach8 * ZT[jx]) >> 14) + 8;
  const ry8 = ((reach8 * ZT[jy]) >> 14) + 8;
  const cx8 = CXQ * 4 + (((ax * 4) / DUH) | 0);
  const cy8 = CYQ * 4 - (((ay * 4) / DUH) | 0);
  let bx0 = (cx8 - rx8) >> 5, bx1 = (cx8 + rx8) >> 5, by0 = (cy8 - ry8) >> 5, by1 = (cy8 + ry8) >> 5;
  // a patch that holds the limb's own point on an axis runs out to the limb there
  if (vx >= ca) bx1 = BW - 1;
  if (vx <= -ca) bx0 = 0;
  if (vy >= ca) by0 = 0;
  if (vy <= -ca) by1 = BH - 1;
  if (bx1 < 0 || by1 < 0 || bx0 >= BW || by0 >= BH) return;
  st.b0[i] = bx0 < 0 ? 0 : bx0;
  st.b1[i] = bx1 >= BW ? BW - 1 : bx1;
  st.b2[i] = by0 < 0 ? 0 : by0;
  st.b3[i] = by1 >= BH ? BH - 1 : by1;
  st.vis[i] = 1;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // the fixed plates: a spiral round the planet's axis, each pushed off its place a little
  for (let k = 0; k < NS; k++) {
    const zq = 16384 - ((((2 * k + 1) * 16384) / NS) | 0);
    const rxy = isqrt(268435456 - zq * zq);
    const ang = (k * 40503 + (rnd() & 2047)) & 65535;
    let x = ((rxy * cos16(ang)) >> 14) + (rnd() & 4095) - 2048;
    let y = ((rxy * sin16(ang)) >> 14) + (rnd() & 4095) - 2048;
    let z = zq + (rnd() & 4095) - 2048;
    const len = isqrt(x * x + y * y + z * z);
    x = ((x * 16384) / len) | 0;
    y = ((y * 16384) / len) | 0;
    z = ((z * 16384) / len) | 0;
    st.px[k] = x;
    st.py[k] = y;
    st.pz[k] = z;
    st.size[k] = 218 + (rnd() & 63);
    st.pph[k] = rnd() & 1023;
    st.th[k] = 124 + (rnd() & 255);
    st.ev[k] = -1;
  }
  // rafts, each somewhere along its life already
  for (let j = 0; j < NR; j++) {
    st.rphi[j] = (j * 40503) & 65535;
    st.rjit[j] = (rnd() & 8191) - 4096;
    st.rjw[j] = (rnd() & 511) - 256;
    st.rage[j] = ((j * LIFE) / NR) | 0;
    st.size[NS + j] = 196 + (rnd() & 127);
  }
  // vents, anywhere on the planet; only those on crust show
  for (let p = 0; p < NP; p++) {
    const x = (rnd() & 32767) - 16384;
    const y = (rnd() & 32767) - 16384;
    const z = (rnd() & 32767) - 16384;
    const len = isqrt(x * x + y * y + z * z) + 1;
    st.px[NSITE + p] = ((x * 16384) / len) | 0;
    st.py[NSITE + p] = ((y * 16384) / len) | 0;
    st.pz[NSITE + p] = ((z * 16384) / len) | 0;
    st.pt[p] = -1;
    st.ta[NSITE + p] = 135;
    st.pnext[p] = 2000 + (rnd() % 30000);
    st.pdur[p] = 6000;
  }
  st.evnext = 6000 + (rnd() % 9000);
  st.tms = rnd() & 0xfffff;
  st.built = true;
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
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  // The planet changes slowly, so a frame works out a quarter of the plates and rafts and the next
  // frame the next quarter. The first frame works out all of them.
  const full = st.first;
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
  st.fr = (st.fr + 1) & 0xffffff;
  const ph = st.fr & 3;

  // where you are: 30 degrees east of the point under the star, to 120 past the evening edge, to 180
  const lam = 21845 + ((st.k1s * (st.k1s < 0 ? 16384 : 10923)) >> 12);
  const moved = full || lam !== st.llam || st.k2s !== st.lk2;
  st.llam = lam;
  st.lk2 = st.k2s;
  const cl = cos16(lam), sl = sin16(lam), cb = cos16(LAT), sb = sin16(LAT), cg = cos16(ROLL & 65535), sg = sin16(ROLL & 65535);
  st.Ox = (cb * cl) >> 14;
  st.Oy = (cb * sl) >> 14;
  st.Oz = sb;
  const x0x = (sb * cl) >> 14, x0y = (sb * sl) >> 14, x0z = -cb;
  st.Xx = (x0x * cg - sl * sg) >> 14;
  st.Xy = (x0y * cg + cl * sg) >> 14;
  st.Xz = (x0z * cg) >> 14;
  st.Yx = (-x0x * sg - sl * cg) >> 14;
  st.Yy = (-x0y * sg + cl * cg) >> 14;
  st.Yz = (-x0z * sg) >> 14;

  // the sea: its shore 30 degrees from the hot spot, to 90 where it opens, to 150
  const rhoS = 2731 + ((st.k2s * 2731) >> 10);
  st.invRs = ((256 * 16384) / rhoS) | 0;
  st.rs10 = (rhoS * 201) >> 10;
  // the shore's lobes and the melt's mottle drift, each on a rate of its own
  st.w1 = (Math.imul(t, 2731) >>> 16) & 1023;
  st.w2 = (1023 - ((Math.imul(t, 1913) >>> 16) & 1023)) & 1023;
  const m1 = Math.imul(t, 107) >>> 8; // texels in Q8: one texel in 610 ms
  const m2 = Math.imul(t, 73) >>> 8;
  st.ma = m1 >> 8;
  st.mf = m1 & 255;
  st.mb = m2 >> 8;
  st.mg = m2 & 255;

  const k3s = st.k3s;
  const k4s = st.k4s;
  if (full || k3s !== st.lk3 || k4s !== st.lk4) {
    st.lk3 = k3s;
    st.lk4 = k4s;
    // the tide: how hot the cracks and plates past the shore are, and how far the cracks stand open
    const tg = k3s < 0 ? ((4096 + k3s) * 256) >> 12 : 256; // cracks, Q8
    const tu = k3s > 0 ? k3s >> 4 : 0; // how far the cracks' melt has risen toward the sea's own heat, Q8
    st.tp = k3s > 0 ? (k3s * 165) >> 12 : 0; // plates
    const tw = k3s > 0 ? (k3s * 18) >> 12 : 0; // eighths of an LED
    // rafts: how wide the melt between plates stands. Below 0 it widens by the square of the turn, so
    // halfway down the rafts are small and far apart and at -1 none stands anywhere on the sea. Above 0
    // the seams thin and the crust closes in on the hot spot, to half as far out at 1.
    const a2 = k4s < 0 ? (k4s * k4s) >> 12 : 0;
    const sg4 = k4s < 0 ? 256 + ((a2 * 1400) >> 12) : 256 - ((k4s * 236) >> 12);
    const op = (a2 * 48) >> 12;
    const fi = k4s > 0 ? 256 + (k4s >> 4) : 256;
    for (let i = 0; i < 1024; i++) {
      const nw = NIGHTW[i];
      const ii = (i * fi) >> 8;
      const sw = ((SWB[ii > 1023 ? 1023 : ii] * sg4) >> 8) + ((tw * nw) >> 8) + ((op * (256 - nw)) >> 8);
      st.tsw[i] = sw > 255 ? 255 : sw;
      st.tpl[i] = PLB[i];
      st.tnw[i] = nw > 255 ? 255 : nw;
      // melt that stands three LEDs wide or more has no groove to hide in
      const gr = sw >= 24 ? 0 : ((THK[i] * (24 - sw)) / 24) | 0;
      st.tgr[i] = gr > 255 ? 255 : gr;
      let e = EDB[i];
      e += ((((e * tg) >> 8) - e) * nw) >> 8;
      if (e < 200) e += ((((200 - e) * tu) >> 8) * nw) >> 8;
      st.ted[i] = e > 232 ? 232 : e;
    }
  }

  // the fixed plates: gone where the sea is, whole from the shore on; their cracks breathe with the tide
  const pa = k3s < 0 ? ((4096 + k3s) * 26) >> 12 : 26 + ((k3s * 22) >> 12);
  // the night side is near 1380 K, so its crust glows a dull red of its own unless the tide is still
  const tf = k3s < 0 ? ((4096 + k3s) * 256) >> 12 : 256;
  for (let k = 0; k < NS; k++) {
    if (!full && (k & 3) !== ph && st.ev[k] < 0) continue;
    const wq = seaOf(st, st.px[k], st.py[k], st.pz[k]);
    const pres = wq <= 212 ? 0 : wq >= 262 ? 256 : SM[(((wq - 212) * 256) / 50) | 0];
    let e = 0;
    let h = 0;
    let sx = 0;
    if (st.ev[k] >= 0) {
      st.ev[k] += ms;
      const i = st.ev[k] >> 8;
      if (i >= 159 || pres === 0) st.ev[k] = -1;
      else {
        e = EVE[i];
        if (i >= 16) h = EVH[i];
        else sx = EVS[i] + (((EVS[i + 1] - EVS[i]) * (st.ev[k] & 255)) >> 8);
      }
    }
    // each plate's cracks breathe at a rate of their own, and the tide warms each plate by its own share
    const tph = Math.imul(t, 3600 + st.pph[k] * 4) >>> 16;
    st.eb[k] = e + (((SIN[(st.pph[k] + tph) & 1023] + 16384) * pa) >> 15);
    // no plate past the shore is hotter than the melt at the shore
    const tbk = (((30 + (st.th[k] >> 4)) * tf) >> 8) + ((st.tp * st.th[k]) >> 8);
    st.tb[k] = tbk > 212 ? 212 : tbk;
    // the new skin of a plate that went under starts as hot as the melt that covered it
    if (h > 0) {
      const hm = st.ted[wq] + 40 - st.tpl[wq] - ((st.tb[k] * st.tnw[wq]) >> 8);
      h = hm <= 0 ? 0 : (hm * h) >> 8;
    }
    st.hb[k] = h;
    st.sx[k] = sx;
    st.on[k] = 0;
    st.dirty[k] = 1;
    if (pres > 0) {
      const r10 = (((RS10 * st.size[k]) >> 8) * pres) >> 8;
      if (r10 >= 24) {
        st.on[k] = 1;
        st.ta[k] = ((r10 * 1210) >> 10) + 8;
        st.inv[k] = (2147483647 / (r10 * r10)) | 0;
        st.ddm[k] = ((1400 * r10 * r10) >> 17) + 1;
        st.rpx[k] = (r10 * RPX8) >> 10;
      }
    }
  }

  // rafts: born at the hot spot, drifting out along their bearing, growing, going under at the shore.
  // The melt spreads from a source, so a raft's distance squared grows evenly with its age.
  const swirl = ((SIN[(Math.imul(t, 1637) >>> 16) & 1023] * 3600) >> 14) + ((SIN[(Math.imul(t, 1002) >>> 16) & 1023] * 2600) >> 14);
  // a small sea holds fewer rafts, each as wide as it would be on a sea a quarter turn across
  let nact = (((st.rs10 * st.rs10) >> 8) * NR * 16) / 10100 | 0; // rafts on, in sixteenths
  if (nact > NR * 16) nact = NR * 16;
  if (nact < 12 * 16) nact = 12 * 16;
  const grow = isqrt((NR * 16 * 65536) / nact | 0); // Q8
  for (let q = 0; q < 4; q++) st.acc[q] += ms;
  for (let j = 0; j < NR; j++) {
    if (!full && (j & 3) !== ph) continue;
    const s = NS + j;
    st.rage[j] += st.acc[j & 3];
    if (st.rage[j] >= LIFE) {
      st.rage[j] -= LIFE;
      st.rjit[j] = (rnd() & 8191) - 4096;
      st.rjw[j] = (rnd() & 511) - 256;
      st.size[s] = 196 + (rnd() & 127);
    }
    const age = st.rage[j];
    let f = (((age * 4096) / LIFE) | 0) + st.rjw[j];
    if (f < 0) f = 0;
    const wj = isqrt(W0SQ + (((16777216 - W0SQ) >> 12) * f)); // Q12
    const rhoj = (wj * rhoS) >> 12;
    let r10 = (((((RAFT * st.rs10) >> 10) * st.size[s]) >> 8) * SRT[rhoj >> 8]) >> 8;
    r10 = (r10 * grow) >> 8;
    const fr = nact - ((j * 77) % NR) * 16;
    if (fr < 16) r10 = fr <= 0 ? 0 : (r10 * fr) >> 4;
    // the last three and a half seconds it goes under: its rim flares and it shrinks away
    const left = LIFE - age;
    let e = 0;
    if (left < 3500) {
      const g = ((left * 256) / 3500) | 0;
      r10 = (r10 * SM[g]) >> 8;
      e = 255 - g;
    }
    st.eb[s] = e >> 2;
    st.hb[s] = 0;
    st.sx[s] = e >> 3;
    st.on[s] = 0;
    st.dirty[s] = 1;
    if (r10 >= 24) {
      const rho16 = (rhoj * 2) & 65535;
      const c = cos16(rho16), sn = sin16(rho16);
      const phi = (st.rphi[j] + (((st.rjit[j] * 600) / wj) | 0) + swirl) & 65535;
      const ca = (sn * cos16(phi)) >> 14, cbz = (sn * sin16(phi)) >> 14;
      st.px[s] = (c * HX - ca * HY) >> 14;
      st.py[s] = (c * HY + ca * HX) >> 14;
      st.pz[s] = cbz;
      st.on[s] = 1;
      st.ta[s] = ((r10 * 1210) >> 10) + 8;
      st.inv[s] = (2147483647 / (r10 * r10)) | 0;
      st.ddm[s] = ((1400 * r10 * r10) >> 17) + 1;
      st.rpx[s] = (r10 * RPX8) >> 10;
    }
  }
  if (full) st.acc.fill(0);
  else st.acc[ph] = 0;

  // the view of every site that moved, or of all of them when you did
  for (let i = 0; i < NSITE; i++) {
    if (moved || st.dirty[i]) {
      st.dirty[i] = 0;
      place(st, i);
    }
  }

  // a plate founders: its cracks flare and melt floods it
  st.evnext -= ms;
  if (st.evnext <= 0) {
    const gap = k3s < 0 ? 16000 + ((-k3s * 40000) >> 12) : 16000 - ((k3s * 11000) >> 12);
    st.evnext = gap + (rnd() % gap);
    if (k3s > -3900) {
      for (let tries = 0; tries < 8; tries++) {
        const k = rnd() % NS;
        if (st.on[k] && st.rpx[k] > 46 && st.vz[k] > 6500 && st.ev[k] < 0) {
          st.ev[k] = 0;
          break;
        }
      }
    }
  }
  // vents: asleep, then a rise, a burn and a long cooling
  for (let p = 0; p < NP; p++) {
    const s = NSITE + p;
    st.on[s] = 0;
    st.pint[p] = 0;
    if (st.pt[p] < 0) {
      st.pnext[p] -= ms;
      if (st.pnext[p] <= 0) {
        const gap = k3s < 0 ? 40000 + ((-k3s * 90000) >> 12) : 40000 - ((k3s * 30000) >> 12);
        st.pnext[p] = (gap >> 1) + (rnd() % gap);
        st.pdur[p] = 4000 + (rnd() % 7000);
        if (k3s > -3900) st.pt[p] = 0;
      }
    } else {
      st.pt[p] += ms;
      const tt = st.pt[p];
      let v;
      if (tt < 1200) v = (tt * 255) / 1200 | 0;
      else if (tt < 1200 + st.pdur[p]) v = 225 + ((SIN[(tt >> 2) & 1023] * 30) >> 14);
      else {
        const d = tt - 1200 - st.pdur[p];
        v = d >= 14000 ? 0 : (255 * (14000 - d)) / 14000 | 0;
        v = (v * v) >> 8;
        if (d >= 14000) st.pt[p] = -1;
      }
      const wq = seaOf(st, st.px[s], st.py[s], st.pz[s]);
      if (wq > 268 && v > 0) {
        st.on[s] = 1;
        st.pint[p] = v;
      }
    }
    place(st, s);
  }

  // The bins each site can reach, made anew every fourth frame, and every frame while you turn Orbit
  // or Sea. A site goes into the bins of its box whose LEDs it could touch: the angle from the bin's
  // own point to the site is no more than the site's reach and the bin's spread together.
  if (moved || ph === 0) {
    const bins = st.bins, bcnt = st.bcnt;
    bcnt.fill(0);
    for (let i = 0; i < NALL; i++) {
      if (!st.vis[i]) continue;
      const bx0 = st.b0[i], bx1 = st.b1[i], by1 = st.b3[i];
      const sx = st.vx[i], sy = st.vy[i], sz = st.vz[i], ta = st.ta[i];
      for (let by = st.b2[i]; by <= by1; by++)
        for (let bx = bx0; bx <= bx1; bx++) {
          const b = by * BW + bx;
          const bd = BD[b];
          if (bd < 0) continue;
          const dd = 16384 - ((BU[b] * sx + BV[b] * sy + BZ[b] * sz) >> 14);
          const reach = ta + bd;
          if (dd * 128 > reach * reach) continue;
          const n = bcnt[b];
          if (n < BCAP) {
            bins[b * BCAP + n] = i;
            bcnt[b] = n + 1;
          }
        }
    }
  }
}

// the colour of one LED, red, green and blue packed into one number; 0 where the panel stays dark
function shade(st, x, y) {
  const u = (2 * x - CXQ) * DUH;
  const v = (CYQ - 2 * y) * DUH;
  const rr = (u * u + v * v) >> 14;
  const Xx = st.Xx, Xy = st.Xy, Yx = st.Yx, Yy = st.Yy;
  const invRs = st.invRs;
  if (rr >= 16384) {
    // past the limb: rock vapour over the sea glows a LED and a half out, hotter over hotter melt,
    // and on the day side it is lit by the star
    if (rr >= RLIM) return 0;
    const lx = (u * Xx + v * Yx) >> 14, ly = (u * Xy + v * Yy) >> 14;
    const lch = (lx * HX + ly * HY) >> 14;
    const lj = lch + 16384;
    const li = lj < 0 ? 0 : lj > 32767 ? 2047 : lj >> 4;
    let lw = (ACS[li] * invRs) >> 14;
    if (lw > 255) lw = 255;
    const fall = ((RLIM - rr) * 256) / (RLIM - 16384) | 0;
    const vh = (((VAP[lw] * fall) >> 8) * fall) >> 8;
    const ld = (lx + 16384) >> 5;
    const lday = (DAY[ld < 0 ? 0 : ld > 1024 ? 1024 : ld] * fall) >> 8;
    if (vh < 20 && lday < 24) return 0;
    const kk = (lday * 150) >> 8;
    const lr = RAMP[vh * 3] + ((kk * 250) >> 8), lg = RAMP[vh * 3 + 1] + ((kk * 226) >> 8), lb = RAMP[vh * 3 + 2] + ((kk * 190) >> 8);
    return ((lr > 255 ? 255 : lr) << 16) | ((lg > 255 ? 255 : lg) << 8) | (lb > 255 ? 255 : lb);
  }
  const z = zOf(rr);
  // the point of the planet under this LED, in the planet's own frame
  const px = (u * Xx + v * Yx + z * st.Ox) >> 14;
  const py = (u * Xy + v * Yy + z * st.Oy) >> 14;
  const pz = (u * st.Xz + v * st.Yz + z * st.Oz) >> 14;
  const ch = (px * HX + py * HY) >> 14;
  const j = ch + 16384;
  const ji = j < 0 ? 0 : j > 32767 ? 2047 : j >> 4;
  const rho = ACS[ji] + (((ACS[ji + 1] - ACS[ji]) * (j & 15)) >> 4);
  let wq = (rho * invRs) >> 14;
  wq += ((SIN[(((py * 5) >> 6) + st.w1) & 1023] + SIN[(((pz * 7) >> 6) + st.w2) & 1023]) * 13) >> 15;
  wq = wq < 0 ? 0 : wq > 1023 ? 1023 : wq;
  const ix = px >> 8, iy = py >> 8, iz = pz >> 8;
  // a plate's edge wanders by a noise of its own, read where this LED is on the planet
  const ny = py >> 9, nx = (pz + px) >> 9;
  // the two plates nearest by their own measure, and the light of any vent
  const vx = st.vx, vy = st.vy, vz = st.vz, inv = st.inv, ddm = st.ddm, bins = st.bins;
  let q1 = 4096, q2 = 4096, i1 = -1, i2 = -1, pg = 0;
  const b = (y >> 2) * BW + (x >> 2);
  const n = st.bcnt[b];
  const b0 = b * BCAP;
  for (let c = 0; c < n; c++) {
    const i = bins[b0 + c];
    const dd = 16384 - ((u * vx[i] + v * vy[i] + z * vz[i]) >> 14);
    if (i >= NSITE) {
      if (dd < 126) pg += (st.pint[i - NSITE] * PG[dd < 0 ? 0 : dd >> 1]) >> 8;
      continue;
    }
    if (dd >= ddm[i]) continue;
    let q = (dd * inv[i]) >> 14;
    q += ((MOT[(((ny + i * 7) & 63) << 6) + ((nx + i * 13) & 63)] - 128) * q) >> 9;
    if (q < q1) {
      q2 = q1;
      i2 = i1;
      q1 = q;
      i1 = i;
    } else if (q < q2) {
      q2 = q;
      i2 = i;
    }
  }
  let hx;
  let crust = 0; // how much of this LED is plate skin, 0..256
  if (q1 >= 1024) {
    // the melt's slow mottle: two layers sliding against each other
    const ma = st.ma, mb = st.mb;
    const r0 = ((iy + ma) & 63) << 6, r1 = ((iy + ma + 1) & 63) << 6, c0 = (iz + 9) & 63;
    const s0 = ((ix + 21) & 63) << 6, d0 = (iy - mb) & 63, d1 = (iy - mb - 1) & 63;
    const mo = MOT[r0 + c0] + (((MOT[r1 + c0] - MOT[r0 + c0]) * st.mf) >> 8) + MOT[s0 + d0] + (((MOT[s0 + d1] - MOT[s0 + d0]) * st.mg) >> 8);
    hx = SEAB[wq] - ((mo * 16) >> 8) + 16;
    // past the shore a gap between plates is a crack like any other
    if (wq >= 262 && hx < st.ted[wq]) hx = st.ted[wq];
  } else {
    let e = 1024 - q1;
    let ebb = st.eb[i1];
    if (q2 < 1024) {
      if (q2 - q1 < e) e = q2 - q1;
      ebb = (ebb + st.eb[i2]) >> 1;
    }
    // eighths of an LED from the melt's edge into the plate
    const d0 = ((e * st.rpx[i1]) >> 11) - st.tsw[wq] - st.sx[i1];
    const d = d0 <= 0 ? d0 : (d0 * ZW[z >> 6]) >> 8;
    const g = d <= 0 ? 255 : d > 63 ? 0 : GLOW[d];
    const hp = st.tpl[wq] + st.hb[i1] + ((st.tb[i1] * st.tnw[wq]) >> 8);
    // a flare shows fresh melt, and fresh melt is no hotter than the sea round the hot spot
    const he = st.ted[wq] + ebb > 236 ? 236 : st.ted[wq] + ebb;
    const gz = (g * (256 - ((ZF[z >> 6] * st.tgr[wq]) >> 8))) >> 8;
    hx = he > hp ? hp + (((he - hp) * gz) >> 8) : hp;
    crust = 256 - g;
  }
  hx += pg;
  // daylight: rock takes the star's colour and its own dull glow is lost in it; melt takes a little
  const di = (px + 16384) >> 5;
  const day = DAY[di < 0 ? 0 : di > 1024 ? 1024 : di];
  if (day > 0 && crust > 0) hx -= (((day * crust) >> 8) * 70) >> 8;
  hx = hx < 0 ? 0 : hx > 255 ? 255 : hx;
  let r = RAMP[hx * 3], g2 = RAMP[hx * 3 + 1], bl = RAMP[hx * 3 + 2];
  if (day > 0) {
    const al = 20 + ((crust * 84) >> 8) + ((HZ[z >> 6] * 150) >> 8);
    const k = (day * al) >> 8;
    r += (k * 250) >> 8;
    g2 += (k * 226) >> 8;
    bl += (k * 190) >> 8;
  }
  return ((r > 255 ? 255 : r) << 16) | ((g2 > 255 ? 255 : g2) << 8) | (bl > 255 ? 255 : bl);
}

// A frame works out one LED of every square of four and shows the other three as they last were, so
// each LED is worked out afresh every fourth frame. Nothing on the planet moves a LED in that time.
// The first frame, and any frame that follows one that was not drawn, works out them all.
export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const last = st.last;
  const full = st.fr - st.dr !== 1 && st.fr !== st.dr;
  st.dr = st.fr;
  const ph = st.fr & 3;
  const ox = ph === 1 || ph === 2 ? 1 : 0;
  const oy = ph & 1;
  for (let y = 0; y < H; y++) {
    const lo = ROWLO[y];
    const hi = ROWHI[y];
    const rowFresh = full || (y & 1) === oy;
    let c = (y * W + lo) * 3;
    for (let x = lo; x <= hi; x++, c += 3) {
      if (rowFresh && (full || (x & 1) === ox)) {
        const p = shade(st, x, y);
        last[c] = p >> 16;
        last[c + 1] = (p >> 8) & 255;
        last[c + 2] = p & 255;
        if (p !== 0) display.setPixel(x, y, p >> 16, (p >> 8) & 255, p & 255);
      } else {
        const r = last[c], g = last[c + 1], b = last[c + 2];
        if ((r | g | b) !== 0) display.setPixel(x, y, r, g, b);
      }
    }
  }
}
