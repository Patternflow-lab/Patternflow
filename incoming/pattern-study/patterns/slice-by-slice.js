// ===== Patternflow pattern =====
// Title:   Slice by Slice
// Family:  vatcure
// Idea:    Light hardens a liquid resin wherever it falls, so a lamp under a vat that flashes one slice after another draws solid pieces up out of the pool on a rising plate, every slice taking the colour the vat holds that minute, and a slice that fails to hold stays behind stuck to the floor.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 592
// Round:   592
// ===============================
// @matrix 64x128
// @knobs Cure=-1..1, Pieces=0..4, Form=-1..1, Layers=-1..1
//
// Knob 1: Cure. How long each slice is lit. At -1 the slices come out thin, pale and rough, and many fail to hold, so stumps hang from the plate while slabs pile up on the floor. At the opening the pieces print whole and a slice lets go now and then. At 1 the light bleeds past the slice: the pieces swell smooth and deep, the flash spreads wide and neighbours fuse.
// Knob 2: Pieces. How many pieces hang from the plate: 1, 2, 3 at the opening, 4 or 6.
// Knob 3: Form. What is printed. At -1 twisted fluted spikes that taper to a point. At the opening ribbed vessels that swell and narrow. At 1 a trunk that splits into arms spreading as they go down, like roots.
// Knob 4: Layers. How thick a slice is. At -1 the plate climbs without stopping under a steady glow and the surface is smooth. At the opening thin slices flash about once a second and the plate bobs up to peel each one off the floor. At 1 slices three LEDs thick flash slowly, the plate heaves eleven LEDs to peel each one, and every slice sets wide at its foot, where it lay on the film, so the pieces come out stepped like a stack of plates.
//
// The machine. A vat of resin sits on a lamp housing, with a clear film for a floor. A plate on a
// screw rail dips into the vat until it touches the film. The lamp flashes the shape of one slice
// up through the film and the resin in that shape sets against the plate. The plate lifts to peel
// the slice off the film, comes back down one slice higher, and the lamp flashes the next. So the
// pieces hang upside down from the plate and grow at their lower ends, and the plate climbs, out of
// the resin and up the panel, drawing them into the air wet and dripping.
//
// A print. Each print draws its own pieces: heights, twist, the number of ribs, where they swell,
// how many arms. When the last slice is set the plate lifts the pieces clear and holds them while
// they drip, then carries them up and away, and the print comes down at half size onto a shelf
// across the top of the panel. The shelf has two places: the older print is taken off as the
// plate goes up, and the new one is lowered into its place once the plate is out of sight.
// A print is glossy when it arrives and dulls over the next eighty seconds as it cures. A clean
// plate comes back down.
//
// The resin. Every slice uses some up. When a print begins, and again whenever the vat runs two
// rows low, a bottle pours a resin of another colour in at the right end, and the new resin flows
// leftward across the vat in about twenty seconds. Each slice sets in the resin under it, so the
// pieces on the right turn first and a print made across a pour comes out banded. The vat drifts
// round amber, crimson, magenta, cobalt, teal and jade, and its colour lights the wall above it.
// Now and then a slice sticks to the film instead of the piece: that piece stops growing, the
// slices go on setting on the stuck slab, and a scraper clears the floor before the next print.
// A bubble rises through the resin now and then.
//
// The device twin, slice-by-slice.h, draws the same frames: every number is an integer, the sine
// table is Bhaskara's approximation built from integers, the square root is a bitwise integer one,
// and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const FL = 118; // the film, the vat's floor
const VTOP = 84; // the vat's rim
const VX0 = 3, VX1 = 56; // inside the vat
const IW = VX1 - VX0 + 1;
const PX0 = 6, PX1 = 53; // the plate
const ZMAX = 100; // rows a print can reach
const NPM = 6;
const NPIECE = [1, 2, 3, 4, 6];
const RN0 = [176, 128, 86, 66, 44]; // a piece's widest radius by count, in 1/16 LED
// the resins round the bottle shelf: amber, crimson, magenta, cobalt, teal, jade
const RES = [236, 150, 40, 228, 48, 62, 214, 66, 176, 56, 112, 236, 40, 192, 186, 74, 206, 104];
const VFULL = 30 * 16 * IW; // a full vat, in 1/16 LED rows times its width
const VLOW = 28 * 16 * IW; // two rows below full, so a print uses it up once or twice
const PH_DESC = 0, PH_PRINT = 1, PH_RAISE = 2, PH_DRIP = 3, PH_AWAY = 4, PH_SCRAPE = 5;
const ND = 8; // drips
const NB = 3; // bubbles
const SW = 29, SH = 50; // a place on the shelf, a print at half size
const SHY = 46; // the shelf's board
const NSL = 2; // places on the shelf
const FLOW = 10, DIFF = 16; // how the resin creeps from the pour across the vat, of 256 a tick
// light, as unit vectors of 256: x right, y down, d toward the eye
const LX = -115, LY = -141, LZ = 179; // the key, from above and to the left
const HX = -62, HY = -76, HZ = 236; // half way between the key and the eye
const FX = 192, FY = 64, FZ = 156; // a cool fill from the right, low
const UVC = [150, 58, 255]; // the lamp

// knob values at -1, 0 and 1
const K_TAPER = [215, 40, 30];
const K_BAMP = [20, 96, 50];
const K_RIB = [84, 26, 0];
const K_TWK = [256, 90, 0];
const K_BLOAT = [176, 256, 318];
const K_BADD = [0, 0, 12];
const K_ROUGH = [46, 6, 0];
const K_GROOVE = [90, 56, 14];
const K_FAILP = [60, 3, 0]; // a slice failing, per piece and slice, of 4096
const K_UVW = [150, 256, 400];
const K_UVR = [2, 3, 6];
const K_L = [4, 16, 48]; // a slice's thickness, 1/16 LED
const K_EF = [256, 112, 120]; // the lit part of a slice's cycle, of 256
const K_LA = [0, 72, 176]; // the peel lift, 1/16 LED

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const CS = (i) => SN[(i + 1024) & 4095];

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

// the panel's soft knee: straight to 200, then bending under 255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TM[i] = i <= 200 ? i : 200 + Math.floor((55 * (i - 200)) / (i - 200 + 80));
// a gloss: x to the 40th, both in 256
const SPEC = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  let v = 65536;
  for (let k = 0; k < 40; k++) v = (v * i) >> 8;
  SPEC[i] = v >> 8;
}
// how much of a submerged piece shows through the resin, by depth under the surface
const ATT = new Int32Array(64);
for (let d = 0; d < 64; d++) {
  const a = 230 - d * 6;
  ATT[d] = a < 96 ? 96 : a;
}
// the resin's own glow by depth, and the lamp's glow by height above the film
const RSH = new Int32Array(64);
for (let d = 0; d < 64; d++) {
  const a = 148 - d * 3;
  RSH[d] = a < 72 ? 72 : a;
}
const UVY = new Int32Array(16);
for (let k = 0; k < 16; k++) {
  const a = 256 - k * 26;
  UVY[k] = a < 0 ? 0 : a;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
function hash(a) {
  let h = Math.imul(a, 0x9e3779b1) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

function newState() {
  return {
    init: 0, rs: 1, acc: 0, T: 0,
    cv: 0, ni: 2, fv: 0, lv: 15, kset: 0,
    n: 3, L: 16, CT: 50, ET: 22, LA: 72,
    taper: 40, bamp: 120, rib: 26, twk: 90, spr: 0,
    bloat: 256, badd: 0, rough: 6, groove: 56, failp: 3, uvw: 256, uvr: 3,
    ph: PH_PRINT, pt: 0, yb: FL * 16, zc: 0, lift: 0, env: 0, vy: 0, row0: 0,
    hp: 80,
    PH: new Int32Array(NPM), PB1: new Int32Array(NPM), PB2: new Int32Array(NPM), PNR: new Int32Array(NPM),
    PTW: new Int32Array(NPM), PPH: new Int32Array(NPM), PNA: new Int32Array(NPM), PSP: new Int32Array(NPM),
    PJ: new Int32Array(NPM), PFZ: new Int32Array(NPM), PSL: new Int32Array(NPM),
    PSX0: new Int32Array(NPM), PSX1: new Int32Array(NPM), PSC: new Int32Array(NPM),
    ci: 0, VC: new Int32Array(W * 3), VN: new Int32Array(W * 3), vol: VFULL, surf: 0, pq: 0, pr: 0, pg: 0, pb: 0,
    blade: 0,
    RC: new Int32Array(ZMAX * W), COV: new Int32Array(ZMAX), ROWC: new Int32Array(ZMAX * NPM), built: 0,
    PCR: new Int32Array(NPM), PCG: new Int32Array(NPM), PCB: new Int32Array(NPM),
    CR: new Int32Array(W), CG: new Int32Array(W), CB: new Int32Array(W),
    ZB: new Int32Array(W), NXB: new Int32Array(W), NDB: new Int32Array(W), SYB: new Int32Array(W), PIB: new Int32Array(W),
    CV: new Int32Array(W), UVB: new Int32Array(W),
    DX: new Int32Array(ND), DY: new Int32Array(ND), DV: new Int32Array(ND), DS: new Int32Array(ND), DG: new Int32Array(ND), DC: new Int32Array(ND),
    BX: new Int32Array(NB), BY: new Int32Array(NB), BS: new Int32Array(NB),
    ra: 0, rph: 0,
    TB: new Int32Array(NSL * SW * SH), tbh: 0, sho: 0, ST: new Int32Array(NSL),
    FB: new Int32Array(W * H * 3),
  };
}

// ---- the knobs ----

function knobs(s, cv, ni, fv, lv) {
  s.cv = cv;
  s.ni = ni;
  s.fv = fv;
  s.lv = lv;
  s.n = NPIECE[ni];
  s.taper = at3(K_TAPER, fv);
  s.bamp = at3(K_BAMP, fv);
  s.rib = at3(K_RIB, fv);
  s.twk = at3(K_TWK, fv);
  s.spr = fv > 0 ? fv : 0;
  s.bloat = at3(K_BLOAT, cv);
  s.badd = at3(K_BADD, cv);
  s.rough = at3(K_ROUGH, cv);
  s.groove = at3(K_GROOVE, cv);
  s.failp = at3(K_FAILP, cv);
  s.uvw = at3(K_UVW, cv);
  s.uvr = at3(K_UVR, cv);
  s.L = at3(K_L, lv);
  s.CT = 6 + ((s.L * 28) >> 4);
  s.ET = (s.CT * at3(K_EF, lv)) >> 8;
  s.LA = at3(K_LA, lv);
}

// ---- a print's pieces ----

function newPrint(s) {
  s.hp = 0;
  const hp = 64 + rndi(s, 25);
  for (let i = 0; i < NPM; i++) {
    let h = (hp * (196 + rndi(s, 61))) >> 8;
    if (h < 34) h = 34;
    s.PH[i] = h;
    s.PB1[i] = rndi(s, 4096);
    s.PB2[i] = rndi(s, 4096);
    s.PNR[i] = 3 + rndi(s, 5);
    s.PTW[i] = (10 + rndi(s, 22)) * ((rnd(s) & 1) ? 1 : -1);
    s.PPH[i] = rndi(s, 4096);
    s.PNA[i] = 2 + rndi(s, 3);
    s.PSP[i] = 170 + rndi(s, 87);
    s.PJ[i] = rnd(s) & 0xffff;
    s.PFZ[i] = 9999;
    s.PSL[i] = 0;
  }
  for (let i = 0; i < NPM; i++) if (s.PH[i] > s.hp) s.hp = s.PH[i];
  s.zc = 0;
  s.built = 0;
  s.row0 = 0;
  s.RC.fill(0);
  s.COV.fill(0);
}

const pieceX = (s, i) => PX0 * 16 + 8 + (((PX1 - PX0) * 16 * (2 * i + 1)) / (2 * s.n) | 0);
// the resin at column x, packed
function vatAt(s, x) {
  const q = (x < VX0 ? VX0 : x > VX1 ? VX1 : x) * 3;
  return ((s.VC[q] >> 8) << 16) | ((s.VC[q + 1] >> 8) << 8) | (s.VC[q + 2] >> 8);
}

// a piece's radius before its ribs, 1/16 LED, at u of 256 down its height
function radius(s, i, u) {
  let S = 256 - ((s.taper * u) >> 8);
  const b1 = (s.bamp * SN[(u * 24 + s.PB1[i]) & 4095]) >> 14;
  const b2 = ((s.bamp >> 1) * SN[(u * 56 + s.PB2[i]) & 4095]) >> 14;
  S += ((b1 + b2) * S) >> 8;
  if (S < 26) S = 26;
  const R = (RN0[s.ni] * S) >> 8;
  return ((R * s.bloat) >> 8) + s.badd;
}

// u for row z: the middle of the slice it belongs to, so thick slices come out as terraces
function uAt(s, i, z) {
  const zq = z * 16 + 8;
  const zt = s.L > 8 ? ((zq / s.L) | 0) * s.L + (s.L >> 1) : zq;
  const u = ((zt * 256) / (s.PH[i] * 16)) | 0;
  return u > 256 ? 256 : u < 0 ? 0 : u;
}

// one ring of a piece into the row: centre cx, radius r, depth offset dz, ribs
function ring(s, i, cx, dz, r, rd, nr, ph, sy) {
  const ZB = s.ZB, NXB = s.NXB, NDB = s.NDB, SYB = s.SYB, PIB = s.PIB;
  let px0 = 0, pd0 = 0;
  for (let j = 0; j <= 32; j++) {
    const th = (j * 128) & 4095;
    const cr = r + ((((r * rd) >> 8) * CS((nr * th + ph) & 4095)) >> 14);
    const px = cx + ((cr * CS(th)) >> 14);
    const pd = dz + ((cr * SN[th]) >> 14);
    if (j > 0) {
      const nx = pd - pd0, nd = px0 - px;
      if (nd > 0) {
        const len = isqrt(nx * nx + nd * nd);
        if (len > 0) {
          const nxn = ((nx * 256) / len) | 0, ndn = ((nd * 256) / len) | 0;
          let cs = (px - 8 + 15) >> 4, ce = (px0 - 8) >> 4;
          if (cs < 0) cs = 0;
          if (ce > W - 1) ce = W - 1;
          const span = px0 - px;
          for (let c = cs; c <= ce; c++) {
            const t = (((c * 16 + 8 - px) * 256) / span) | 0;
            const dep = pd + (((pd0 - pd) * t) >> 8);
            if (dep > ZB[c]) {
              ZB[c] = dep;
              NXB[c] = nxn;
              NDB[c] = ndn;
              SYB[c] = sy;
              PIB[c] = i;
            }
          }
        }
      }
    }
    px0 = px;
    pd0 = pd;
  }
}

// the cross-section of every piece at row z, shaded, into the row cache
function buildRow(s, z) {
  const ZB = s.ZB;
  for (let x = 0; x < W; x++) ZB[x] = -99999;
  const n = s.n;
  for (let i = 0; i < n; i++) {
    if (z >= s.PH[i] || z >= s.PFZ[i]) continue;
    const cx = PX0 * 16 + 8 + (((PX1 - PX0) * 16 * (2 * i + 1)) / (2 * n) | 0);
    if (z < 2) {
      ring(s, i, cx, 0, RN0[s.ni] + 20, 0, 1, 0, 0);
      continue;
    }
    const u = uAt(s, i, z);
    let R = radius(s, i, u);
    // a slice's own unevenness
    const k = ((z * 16) / s.L) | 0;
    const jit = (hash(i * 977 + k * 131 + s.PJ[i] * 7) & 255) - 128;
    R += (R * jit * s.rough) >> 15;
    const um = uAt(s, i, z - 1), up = uAt(s, i, z + 1);
    let sy = (radius(s, i, up) - radius(s, i, um)) * 8;
    // a thick slice flares at its foot, where it lay on the film and the light was strongest
    if (s.L > 16) {
      const fl = ((((z * 16) % s.L) * 2 + 16 - s.L) * 3 * (s.L - 16) / s.L) | 0;
      R += (R * fl) >> 8;
    }
    if (sy > 1024) sy = 1024;
    if (sy < -1024) sy = -1024;
    const ph = s.PPH[i] + ((s.PTW[i] * s.twk) >> 8) * z;
    const nr = s.PNR[i];
    if (s.spr > 0) {
      const na = s.PNA[i];
      const rA = (R * (256 - ((s.spr * 110) >> 8))) >> 8;
      const reach = (((RN0[s.ni] * 5) >> 2) * s.PSP[i]) >> 8;
      for (let a = 0; a < na; a++) {
        const dir = (((a * 2 - (na - 1)) * 256) / (na - 1)) | 0;
        const off = (((((s.spr * dir) >> 8) * ((u * u) >> 8)) >> 8) * reach) >> 8;
        const nod = (rA * ((s.bamp * SN[(u * 80 + a * 1300 + s.PB2[i]) & 4095]) >> 14)) >> 9;
        const dz = (a & 1 ? off : -off) >> 2;
        ring(s, i, cx + off, dz, rA + nod, s.rib, nr, ph + a * 700, sy);
      }
    } else ring(s, i, cx, 0, R, s.rib, nr, ph, sy);
  }
  // shade, each piece in the resin it set from
  for (let i = 0; i < n; i++) {
    const col = s.ROWC[z * NPM + i];
    let cr = (col >> 16) & 255, cg = (col >> 8) & 255, cb = col & 255;
    if (s.cv < 0) {
      const p = -s.cv;
      cr += ((255 - cr) * p * 90) >> 16;
      cg += ((255 - cg) * p * 90) >> 16;
      cb += ((255 - cb) * p * 90) >> 16;
    } else {
      const d = 256 - ((s.cv * 70) >> 8);
      cr = (cr * d) >> 8;
      cg = (cg * d) >> 8;
      cb = (cb * d) >> 8;
    }
    s.PCR[i] = cr;
    s.PCG[i] = cg;
    s.PCB[i] = cb;
  }
  const seam = s.L >= 24 && ((z * 16) % s.L) < 16;
  const tg = 40 + (s.cv < 0 ? -s.cv >> 2 : 0);
  const o = z * W;
  let cov = 0;
  for (let x = 0; x < W; x++) {
    if (ZB[x] === -99999) {
      s.RC[o + x] = 0;
      continue;
    }
    cov++;
    const pi = s.PIB[x];
    const cr = s.PCR[pi], cg = s.PCG[pi], cb = s.PCB[pi];
    let nx = s.NXB[x], ny = s.SYB[x], nd = s.NDB[x];
    let l = isqrt(nx * nx + ny * ny + nd * nd);
    if (l < 1) l = 1;
    nx = ((nx * 256) / l) | 0;
    ny = ((ny * 256) / l) | 0;
    nd = ((nd * 256) / l) | 0;
    let df = (nx * LX + ny * LY + nd * LZ) >> 8;
    if (df < 0) df = 0;
    let hs = (nx * HX + ny * HY + nd * HZ) >> 8;
    if (hs < 0) hs = 0;
    if (hs > 256) hs = 256;
    const sp = SPEC[hs];
    let fd = (nx * FX + ny * FY + nd * FZ) >> 8;
    if (fd < 0) fd = 0;
    const nz = nd < 0 ? 0 : nd > 256 ? 256 : nd;
    const rim = ((256 - nz) * (256 - nz)) >> 8;
    let lit = 30 + ((df * 210) >> 8);
    if (seam) lit = (lit * (256 - s.groove)) >> 8;
    let r = ((cr * (lit + tg)) >> 8) + ((fd * 22) >> 8) + ((sp * 235) >> 8) + ((rim * cr) >> 9);
    let g = ((cg * (lit + tg)) >> 8) + ((fd * 34) >> 8) + ((sp * 230) >> 8) + ((rim * cg) >> 9);
    let b = ((cb * (lit + tg)) >> 8) + ((fd * 52) >> 8) + ((sp * 220) >> 8) + ((rim * cb) >> 9);
    if (r > 255) r = 255;
    if (g > 255) g = 255;
    if (b > 255) b = 255;
    s.RC[o + x] = (1 << 24) | (r << 16) | (g << 8) | b;
  }
  s.COV[z] = cov;
}

// the lamp's footprint at the floor: the newest row, and the slabs stuck to the film, spread
function footprint(s) {
  const CV = s.CV, rows = (s.zc + 15) >> 4;
  for (let x = 0; x < W; x++) CV[x] = 0;
  if (rows > 0) {
    const o = (rows - 1) * W;
    for (let x = 0; x < W; x++) if (s.RC[o + x]) CV[x] = 1;
  }
  for (let i = 0; i < s.n; i++)
    if (s.PSL[i] > 0) for (let x = s.PSX0[i]; x <= s.PSX1[i]; x++) if (x >= 0 && x < W) CV[x] = 1;
  const r = s.uvr;
  const wn = (256 / (2 * r + 1)) | 0;
  for (let x = 0; x < W; x++) {
    let c = 0;
    for (let k = -r; k <= r; k++) {
      const q = x + k;
      if (q >= 0 && q < W) c += CV[q];
    }
    s.UVB[x] = c * wn;
  }
}

// the vat's surface from the resin in it and what stands in it
function level(s) {
  const sr = s.surf >> 4;
  let disp = 0;
  const pb = s.yb >> 4;
  if (s.ph !== PH_SCRAPE) {
    for (let y = pb - 3; y < pb; y++) if (y >= sr) disp += (PX1 - PX0 + 1) * 8;
    const rows = (s.zc + 15) >> 4;
    for (let z = 0; z < rows; z++) if (pb + z >= sr) disp += s.COV[z] * 2;
  }
  s.surf = FL * 16 - (((s.vol + disp) / IW) | 0);
}

// a finished print is set down on the shelf the right way up, at half size, in place of the older
// of the two there: each place takes the mean of the two by two LEDs under it when at least two
// of them are lit
function shelve(s) {
  s.tbh = (s.tbh + 1) % NSL;
  const o = s.tbh * SW * SH;
  const rows = (s.zc + 15) >> 4;
  for (let ty = 0; ty < SH; ty++)
    for (let tx = 0; tx < SW; tx++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let dz = 0; dz < 2; dz++) {
        const z = ty * 2 + dz;
        if (z >= rows) continue;
        for (let dx = 0; dx < 2; dx++) {
          const v = s.RC[z * W + 3 + tx * 2 + dx];
          if (v) {
            r += (v >> 16) & 255;
            g += (v >> 8) & 255;
            b += v & 255;
            c++;
          }
        }
      }
      s.TB[o + ty * SW + tx] = c >= 2 ? (1 << 24) | (((r / c) | 0) << 16) | (((g / c) | 0) << 8) | ((b / c) | 0) : 0;
    }
  s.sho = 112;
  s.ST[s.tbh] = s.T;
}

// ---- a tick ----

function startDrip(s, x, y, c) {
  for (let k = 0; k < ND; k++)
    if (!s.DS[k]) {
      s.DS[k] = 1;
      s.DX[k] = x;
      s.DY[k] = y * 16;
      s.DV[k] = 0;
      s.DG[k] = 24 + rndi(s, 50);
      s.DC[k] = c;
      return;
    }
}

function tick(s) {
  s.T++;
  // rows waiting for the knobs to settle are redrawn a few at a time
  const rows = (s.zc + 15) >> 4;
  for (let k = 0; k < 12 && s.built < rows; k++) buildRow(s, s.built++);
  s.ra = (s.ra * 250) >> 8;
  s.rph = (s.rph + 70) & 4095;
  if (s.sho > 0) s.sho--;
  const sr = s.surf >> 4;
  if (s.ph === PH_DESC) {
    const was = (s.yb >> 4) - 3 < sr;
    s.yb += (s.yb >> 4) < sr - 8 ? 40 : 6;
    if (was && (s.yb >> 4) - 3 >= sr) s.ra = 256;
    if (s.yb >= FL * 16) {
      s.yb = FL * 16;
      s.ph = PH_PRINT;
      s.pt = 0;
    }
  } else if (s.ph === PH_PRINT) {
    if (s.pt === 0) {
      // the next slice
      const r0 = (s.zc + 15) >> 4;
      s.zc += s.L;
      if (s.zc > s.hp * 16) s.zc = s.hp * 16;
      const r1 = (s.zc + 15) >> 4;
      for (let i = 0; i < s.n; i++) {
        const c = vatAt(s, pieceX(s, i) >> 4);
        for (let z = r0; z < r1; z++) s.ROWC[z * NPM + i] = c;
      }
      // a slice that sticks to the film instead of the piece
      for (let i = 0; i < s.n; i++) {
        if (s.PFZ[i] < 9999 || r0 >= s.PH[i]) {
          if (s.PFZ[i] < 9999 && r0 < s.PH[i]) s.PSL[i] += s.L;
          continue;
        }
        if (rndi(s, 4096) < s.failp) {
          s.PFZ[i] = r0;
          s.PSL[i] = s.L;
          // the stuck slab is as wide as the piece was where it let go
          let x0 = W, x1 = -1;
          const o = (r0 > 0 ? r0 - 1 : 0) * W;
          const cx = (PX0 * 16 + 8 + (((PX1 - PX0) * 16 * (2 * i + 1)) / (2 * s.n) | 0)) >> 4;
          const hw = (RN0[s.ni] >> 4) + 2;
          for (let x = cx - hw; x <= cx + hw; x++) if (x >= 0 && x < W && s.RC[o + x]) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
          }
          if (x1 < 0) {
            x0 = cx - 2;
            x1 = cx + 2;
          }
          s.PSX0[i] = x0;
          s.PSX1[i] = x1;
          s.PSC[i] = vatAt(s, cx);
        }
      }
      s.row0 = r0;
      for (let z = r0; z < r1; z++) {
        if (s.built >= z) {
          buildRow(s, z);
          if (s.built === z) s.built = z + 1;
        }
        s.vol -= s.COV[z] * 2;
      }
      footprint(s);
    }
    const ET = s.ET, CT = s.CT;
    if (s.pt < ET) {
      let e = s.pt * 32;
      const f = (ET - s.pt) * 32;
      if (f < e) e = f;
      if (ET >= CT) e = 256;
      s.env = e > 256 ? 256 : e;
      s.lift = 0;
    } else {
      s.env = 0;
      const LT = CT - ET;
      const u = s.pt - ET;
      s.lift = (s.LA * SN[((u * 2048) / LT) | 0]) >> 14;
      if (u === LT - 1) s.ra += 40;
    }
    s.yb = FL * 16 - s.zc - s.lift;
    s.pt++;
    if (s.pt >= CT) {
      s.pt = 0;
      if (s.zc >= s.hp * 16) {
        s.ph = PH_RAISE;
        s.env = 0;
      }
    }
  } else if (s.ph === PH_RAISE) {
    s.yb -= 2;
    if ((s.yb + s.zc) >> 4 < sr - 5) {
      s.ph = PH_DRIP;
      s.pt = 0;
    }
  } else if (s.ph === PH_DRIP) {
    s.pt++;
    if ((s.T & 7) === 0 && rndi(s, 3) === 0) {
      // a drop gathers at the lowest point of a piece
      const i = rndi(s, s.n);
      const z = (i < s.n ? (s.PFZ[i] < s.PH[i] ? s.PFZ[i] : s.PH[i]) : 0) - 1;
      if (z > 1) {
        const o = z * W;
        const cx = (PX0 * 16 + 8 + (((PX1 - PX0) * 16 * (2 * i + 1)) / (2 * s.n) | 0)) >> 4;
        let best = -1;
        for (let x = cx - 12; x <= cx + 12; x++) if (x >= 0 && x < W && s.RC[o + x]) {
          if (best < 0 || rndi(s, 3) === 0) best = x;
        }
        if (best >= 0) startDrip(s, best, (s.yb >> 4) + z + 1, s.ROWC[z * NPM + i]);
      }
    }
    if (s.pt > 230) {
      s.ph = PH_AWAY;
      s.vy = 0;
      // the shelf makes room for it as it goes
      shelve(s);
      for (let k = 0; k < ND; k++) if (s.DS[k] === 1) s.DS[k] = 2;
    }
  } else if (s.ph === PH_AWAY) {
    if (s.vy < 24) s.vy += 2;
    s.yb -= s.vy;
    if ((s.yb + s.zc) >> 4 < -2) {
      let slab = 0;
      for (let i = 0; i < NPM; i++) if (s.PSL[i] > 0) slab = 1;
      if (slab) {
        s.ph = PH_SCRAPE;
        s.blade = 60 * 16;
      } else nextPrint(s);
    }
  } else if (s.ph === PH_SCRAPE) {
    s.blade -= 16;
    const bx = s.blade >> 4;
    for (let i = 0; i < NPM; i++) if (s.PSL[i] > 0 && s.PSX1[i] > bx - 2) {
      const d = s.PSX1[i] - (bx - 2);
      s.PSX1[i] -= d;
      s.PSX0[i] -= d;
    }
    if (bx < -4) {
      for (let i = 0; i < NPM; i++) s.PSL[i] = 0;
      nextPrint(s);
    }
  }
  // the vat runs low once or twice a print, whatever the plate is doing, and a bottle of a
  // neighbouring resin tops it up; it is poured in strong, so the vat turns most of the way over to it
  if (!s.pq && s.vol < VLOW) pour(s);
  if (s.pq) {
    s.pq++;
    for (let x = VX1 - 3; x <= VX1; x++) {
      s.VC[x * 3] += (((s.pr << 8) - s.VC[x * 3]) * 24) >> 8;
      s.VC[x * 3 + 1] += (((s.pg << 8) - s.VC[x * 3 + 1]) * 24) >> 8;
      s.VC[x * 3 + 2] += (((s.pb << 8) - s.VC[x * 3 + 2]) * 24) >> 8;
    }
    s.vol += IW;
    if (s.ra < 150) s.ra = 150;
    if (s.vol >= VFULL) {
      s.vol = VFULL;
      if (s.pq > 48) s.pq = 0;
    }
  }
  // the resin creeps from the pour toward the far wall and blurs as it goes, so a new colour
  // crosses the vat as a front in about ten seconds
  const VC = s.VC, VN = s.VN;
  for (let x = VX0; x <= VX1; x++)
    for (let c = 0; c < 3; c++) {
      const m = VC[x * 3 + c];
      const r = x < VX1 ? VC[(x + 1) * 3 + c] : m;
      const l = x > VX0 ? VC[(x - 1) * 3 + c] : m;
      VN[x * 3 + c] = m + (((r - m) * FLOW + (l + r - 2 * m) * DIFF) >> 8);
    }
  for (let k = VX0 * 3; k < (VX1 + 1) * 3; k++) VC[k] = VN[k];
  // drops: a hanging one swells, then lets go and falls into the vat
  for (let k = 0; k < ND; k++) {
    if (s.DS[k] === 1) {
      if (--s.DG[k] <= 0) s.DS[k] = 2;
    } else if (s.DS[k] === 2) {
      s.DV[k] += 1;
      s.DY[k] += s.DV[k];
      if (s.DY[k] >> 4 >= sr) {
        s.DS[k] = 0;
        s.ra += 50;
      }
    }
  }
  // a bubble now and then
  if (s.ph === PH_PRINT && rndi(s, 1200) === 0) {
    for (let k = 0; k < NB; k++)
      if (!s.BS[k]) {
        s.BS[k] = 1;
        s.BX[k] = VX0 + 2 + rndi(s, IW - 5);
        s.BY[k] = (FL - 2) * 16;
        break;
      }
  }
  for (let k = 0; k < NB; k++)
    if (s.BS[k]) {
      s.BY[k] -= 2;
      if ((s.T & 15) === 0) s.BX[k] += (rnd(s) & 1) * 2 - 1;
      if (s.BY[k] >> 4 <= sr) {
        s.BS[k] = 0;
        s.ra += 30;
      }
    }
  if (s.ra > 256) s.ra = 256;
  level(s);
}

function pour(s) {
  s.pq = 1;
  s.ci = (s.ci + [1, 2, 4, 5][rndi(s, 4)]) % 6;
  s.pr = RES[s.ci * 3];
  s.pg = RES[s.ci * 3 + 1];
  s.pb = RES[s.ci * 3 + 2];
}

// a clean plate comes down, and a bottle goes into the vat before the print begins
function nextPrint(s) {
  if (!s.pq) pour(s);
  newPrint(s);
  s.ph = PH_DESC;
  s.yb = -8 * 16;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  const cv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const fv = cl(kv[2], -256, 256);
  const lv = cl(kv[3], -256, 256);
  if (!s.kset || cv !== s.cv || ni !== s.ni || fv !== s.fv || lv !== s.lv) {
    s.kset = 1;
    knobs(s, cv, ni, fv, lv);
    s.built = 0;
  }
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    // the vat holds one resin and part of a print is already up
    s.ci = rndi(s, 6);
    for (let x = 0; x < W; x++) {
      s.VC[x * 3] = RES[s.ci * 3] << 8;
      s.VC[x * 3 + 1] = RES[s.ci * 3 + 1] << 8;
      s.VC[x * 3 + 2] = RES[s.ci * 3 + 2] << 8;
    }
    s.vol = VFULL - rndi(s, 4) * 16 * IW;
    // two earlier prints on the shelf, in the resins the vat held before
    for (let p = 0; p < 2; p++) {
      newPrint(s);
      const q = ((s.ci + 4 + p) % 6) * 3;
      const pc = (RES[q] << 16) | (RES[q + 1] << 8) | RES[q + 2];
      s.zc = s.hp * 16;
      for (let k = 0; k < s.hp * NPM; k++) s.ROWC[k] = pc;
      for (let z = 0; z < s.hp; z++) buildRow(s, z);
      shelve(s);
    }
    s.sho = 0;
    s.ST[s.tbh] = -400;
    s.ST[1 - s.tbh] = -3200;
    newPrint(s);
    s.zc = ((s.hp * (150 + rndi(s, 40))) >> 8) * 16;
    const rows = (s.zc + 15) >> 4;
    const col = vatAt(s, VX0);
    for (let k = 0; k < rows * NPM; k++) s.ROWC[k] = col;
    for (let z = 0; z < rows; z++) buildRow(s, z);
    s.built = rows;
    s.ph = PH_PRINT;
    s.pt = 1;
    s.row0 = rows - 1;
    s.yb = FL * 16 - s.zc;
    s.surf = FL * 16 - ((s.vol / IW) | 0);
    level(s);
    level(s);
    footprint(s);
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

function put(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  FB[i] = r;
  FB[i + 1] = g;
  FB[i + 2] = b;
}
function add(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  FB[i] += r;
  FB[i + 1] += g;
  FB[i + 2] += b;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB;
  const sr = s.surf >> 4;
  const env = (s.env * s.uvw) >> 8;
  // the resin by column, the walls and the room beside the vat taking its nearest
  const CR = s.CR, CG = s.CG, CB = s.CB;
  for (let x = 0; x < W; x++) {
    const q = (x < VX0 ? VX0 : x > VX1 ? VX1 : x) * 3;
    CR[x] = s.VC[q] >> 8;
    CG[x] = s.VC[q + 1] >> 8;
    CB[x] = s.VC[q + 2] >> 8;
  }
  // the room, the wall above the vat lit by it
  for (let y = 0; y < H; y++) {
    let gr = 6 + (y >> 5), gg = 7 + (y >> 5), gb = 11 + (y >> 4);
    let gl = 0;
    if (y < sr && y > sr - 44) gl = 44 - (sr - y);
    for (let x = 0; x < W; x++) {
      let r = gr, g = gg, b = gb;
      if (gl > 0 && x >= 2 && x <= 57) {
        r += (CR[x] * gl) >> 7;
        g += (CG[x] * gl) >> 7;
        b += (CB[x] * gl) >> 7;
      }
      put(FB, x, y, r, g, b);
    }
  }
  // the shelf: a new print is lowered into its place, and a print dulls from wet gloss to matte
  // over its first eighty seconds as it cures
  for (let k = 0; k < NSL; k++) {
    const x0 = k * SW;
    const lift = k === s.tbh ? s.sho : 0;
    const o = k * SW * SH;
    let age = (s.T - s.ST[k]) / 48 | 0;
    if (age > 100) age = 100;
    const sh = 230 - ((age * 3) >> 1);
    for (let ty = 0; ty < SH; ty++) {
      const y = SHY - 1 - ty - lift;
      if (y < 0) break;
      for (let tx = 0; tx < SW; tx++) {
        const x = x0 + tx;
        if (x < 0 || x >= 58) continue;
        const c = s.TB[o + ty * SW + tx];
        if (!c) continue;
        put(FB, x, y, 8 + ((((c >> 16) & 255) * sh) >> 8), 8 + ((((c >> 8) & 255) * sh) >> 8), 12 + (((c & 255) * sh) >> 8));
      }
    }
  }
  for (let x = 0; x < 58; x++) {
    put(FB, x, SHY, 92, 80, 66);
    put(FB, x, SHY + 1, 46, 40, 34);
  }
  for (let y = SHY + 2; y < SHY + 5; y++) {
    put(FB, 9, y, 40, 36, 32);
    put(FB, 48, y, 40, 36, 32);
  }
  // the lamp housing and the film
  for (let y = FL + 1; y < H; y++)
    for (let x = 0; x < 58; x++) {
      if (y <= FL + 2 && x >= VX0 && x <= VX1) {
        const u = (env * s.UVB[x]) >> 8;
        put(FB, x, y, 8 + ((u * UVC[0]) >> 8), 6 + ((u * UVC[1]) >> 8), 14 + ((u * UVC[2]) >> 8));
      } else if (y === FL + 3) put(FB, x, y, 64, 64, 72);
      else put(FB, x, y, 26, 26, 32);
    }
  for (let x = VX0; x <= VX1; x++) put(FB, x, FL, 46, 46, 54);
  // the resin
  for (let y = sr; y < FL; y++) {
    if (y < 0) continue;
    const d = y - sr;
    const k = RSH[d < 63 ? d : 63];
    const uy = FL - 1 - y < 16 ? UVY[FL - 1 - y] : 0;
    for (let x = VX0; x <= VX1; x++) {
      const vr = CR[x], vg = CG[x], vb = CB[x];
      let r = (vr * k) >> 8, g = (vg * k) >> 8, b = (vb * k) >> 8;
      if (uy && env) {
        const u = (((env * s.UVB[x]) >> 8) * uy) >> 9;
        r += (u * UVC[0]) >> 8;
        g += (u * UVC[1]) >> 8;
        b += (u * UVC[2]) >> 8;
      }
      if (d === 0) {
        let hl = 150 + ((s.ra * SN[(x * 341 + s.rph) & 4095]) >> 15);
        hl += ((s.ra >> 1) * SN[(x * 917 - s.rph * 2) & 4095]) >> 14;
        if (hl < 60) hl = 60;
        r = ((vr * 150) >> 8) + ((hl * 150) >> 8);
        g = ((vg * 150) >> 8) + ((hl * 140) >> 8);
        b = ((vb * 150) >> 8) + ((hl * 130) >> 8);
      }
      put(FB, x, y, r, g, b);
    }
  }
  // the vat's clear walls
  for (let y = VTOP; y < FL; y++) {
    const inr = y >= sr;
    if (inr) {
      put(FB, 2, y, 40 + (CR[VX0] >> 2), 40 + (CG[VX0] >> 2), 44 + (CB[VX0] >> 2));
      put(FB, 57, y, (40 + (CR[VX1] >> 2)) >> 1, (40 + (CG[VX1] >> 2)) >> 1, (44 + (CB[VX1] >> 2)) >> 1);
    } else {
      put(FB, 2, y, 34, 36, 44);
      put(FB, 57, y, 17, 18, 22);
    }
  }
  // the pour, down the vat's far side behind the plate
  if (s.pq) {
    const n = s.pq < 20 ? s.pq * 6 : 999;
    for (let y = 0; y < sr && y < n; y++) {
      const x = 54 + (SN[(y * 90 + s.T * 40) & 4095] >> 14);
      put(FB, x, y, (s.pr * 230) >> 8, (s.pg * 230) >> 8, (s.pb * 230) >> 8);
      put(FB, x + 1, y, (s.pr * 130) >> 8, (s.pg * 130) >> 8, (s.pb * 130) >> 8);
      add(FB, x, y, 50, 50, 50);
    }
  }
  // the screw rail and its carriage
  const pb = s.yb >> 4;
  for (let y = 0; y < FL + 3; y++) {
    put(FB, 59, y, 16, 16, 20);
    const th = ((y * 2 + (s.yb >> 3)) & 7) < 2;
    put(FB, 60, y, th ? 96 : 40, th ? 96 : 40, th ? 108 : 48);
    put(FB, 61, y, th ? 60 : 28, th ? 60 : 28, th ? 68 : 34);
    put(FB, 62, y, 120, 122, 132);
    put(FB, 63, y, 52, 54, 60);
  }
  if (s.ph !== PH_SCRAPE) {
    for (let y = pb - 6; y < pb; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = 58; x < 64; x++) put(FB, x, y, y === pb - 6 ? 150 : 92, y === pb - 6 ? 150 : 92, y === pb - 6 ? 162 : 104);
    }
    // the arm and the plate
    for (let y = pb - 3; y < pb; y++) {
      if (y < 0 || y >= H) continue;
      const sub = y >= sr && y < FL;
      for (let x = PX0; x < 58; x++) {
        if (x > PX1 && y === pb - 1) continue;
        let v = y === pb - 3 ? 150 : y === pb - 2 ? 104 : 72;
        v += ((x - PX0) * 20) >> 6;
        let r = v, g = v, b = v + 8;
        if (sub) {
          r = ((r * 140) >> 8) + ((CR[x] * 60) >> 8);
          g = ((g * 140) >> 8) + ((CG[x] * 60) >> 8);
          b = ((b * 140) >> 8) + ((CB[x] * 60) >> 8);
        }
        put(FB, x, y, r, g, b);
      }
    }
    // the pieces
    const rows = (s.zc + 15) >> 4;
    const curing = s.ph === PH_PRINT && s.env > 0;
    for (let z = 0; z < rows; z++) {
      const y = pb + z;
      if (y < 0) continue;
      if (y >= FL) break;
      const o = z * W;
      const sub = y >= sr;
      const att = sub ? ATT[y - sr < 63 ? y - sr : 63] : 256;
      const uy = FL - 1 - y < 16 ? UVY[FL - 1 - y] : 0;
      const fresh = curing && z >= s.row0;
      for (let x = 0; x < W; x++) {
        const c = s.RC[o + x];
        if (!c) continue;
        let r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
        if (sub) {
          r = ((r * att) >> 8) + ((CR[x] * (256 - att)) >> 9);
          g = ((g * att) >> 8) + ((CG[x] * (256 - att)) >> 9);
          b = ((b * att) >> 8) + ((CB[x] * (256 - att)) >> 9);
        }
        if (uy && env) {
          const u = (env * uy) >> (fresh ? 8 : 9);
          r += (u * UVC[0]) >> 8;
          g += (u * UVC[1]) >> 8;
          b += (u * UVC[2]) >> 8;
        }
        put(FB, x, y, r, g, b);
      }
    }
  }
  // slabs stuck to the film
  for (let i = 0; i < NPM; i++) {
    if (s.PSL[i] <= 0) continue;
    const h = (s.PSL[i] + 15) >> 4;
    const c = s.PSC[i];
    const cr = (c >> 16) & 255, cg = (c >> 8) & 255, cb = c & 255;
    for (let y = FL - h; y < FL; y++) {
      if (y < 0) continue;
      const top = y === FL - h;
      for (let x = s.PSX0[i]; x <= s.PSX1[i]; x++) {
        if (x < VX0 || x > VX1) continue;
        let r = (cr * (top ? 200 : 120)) >> 8, g = (cg * (top ? 200 : 120)) >> 8, b = (cb * (top ? 200 : 120)) >> 8;
        if (env) {
          const u = (env * UVY[FL - 1 - y < 15 ? FL - 1 - y : 15]) >> 8;
          r += (u * UVC[0]) >> 8;
          g += (u * UVC[1]) >> 8;
          b += (u * UVC[2]) >> 8;
        }
        put(FB, x, y, r, g, b);
      }
    }
  }
  // the scraper
  if (s.ph === PH_SCRAPE) {
    const bx = s.blade >> 4;
    for (let y = FL - 7; y < FL; y++)
      for (let x = bx; x < bx + 2; x++) if (x >= 0 && x < W) put(FB, x, y, x === bx ? 120 : 44, x === bx ? 120 : 44, x === bx ? 130 : 52);
    for (let y = 0; y < FL - 7; y++) if (bx + 1 >= 0 && bx + 1 < W && y > FL - 40) put(FB, bx + 1, y, 70, 60, 50);
  }
  // drops and bubbles
  for (let k = 0; k < ND; k++) {
    if (!s.DS[k]) continue;
    const x = s.DX[k], y = s.DY[k] >> 4;
    const c = s.DC[k];
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (y >= 0 && y < H) put(FB, x, y, r, g, b);
    if (s.DS[k] === 2 && y - 1 >= 0 && y - 1 < H) put(FB, x, y - 1, (r * 150) >> 8, (g * 150) >> 8, (b * 150) >> 8);
    if (y >= 0 && y < H) add(FB, x, y, 60, 60, 60);
  }
  for (let k = 0; k < NB; k++) {
    if (!s.BS[k]) continue;
    const x = s.BX[k], y = s.BY[k] >> 4;
    if (y < 1 || x < 1 || x >= W) continue;
    add(FB, x, y, 90, 90, 90);
    add(FB, x - 1, y, 40, 40, 40);
    add(FB, x, y - 1, 40, 40, 40);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      let r = FB[i], g = FB[i + 1], b = FB[i + 2];
      if (r < 0) r = 0;
      if (g < 0) g = 0;
      if (b < 0) b = 0;
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
}
