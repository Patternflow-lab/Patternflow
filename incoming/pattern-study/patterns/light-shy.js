// ===== Patternflow pattern =====
// Title:   Light Shy
// Family:  chloroplast
// Idea:    The green grains in every cell of a leaf spread across the cell's face in weak light and run to its side walls from strong light, so each sunfleck that wanders over the leaf leaves a pale print of itself in the green that fills in again only slowly once the shade comes back.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: chloroplast accumulation and avoidance movements (Gustav Senn, 1908); original, pattern round 621
// Round:   621
// ===============================
// @matrix 64x128
// @knobs Tissue=-1..1, Flecks=0..4, Tolerance=-1..1, Cyclosis=-1..1
//
// Knob 1: Tissue. Which leaf is under the lens. At -1 a moss leaf, big cells with a few fat
// grains each; in the middle the top of a garden leaf, rounded cells packed close; at 1 a water
// weed, long narrow cells stacked in columns with many small grains.
// Knob 2: Flecks. How many gaps the canopy above leaves for the sun: one wide fleck at 0, four in
// the middle, twelve small ones at 4.
// Knob 3: Tolerance. How much light the grains put up with before they run. At -1 a shade plant,
// whose grains flee even the edge of a fleck and come back slowly, so its prints are wide and
// long; at 1 a sun plant, whose grains leave only where flecks overlap and soon come back.
// Knob 4: Cyclosis. How the cell's contents stream. At -1 still; in the middle the grains creep
// round the cell; at 1 the stream runs fast on one side and all but stops on the other, and
// the grains bunch up where it is slow.
//
// The leaf lies on a microscope stage lit from below by the lamp, and above it a canopy lets
// the sun through in flecks. The lamp shows the cells; the sun moves the grains. A cell whose
// grains lie spread across its face is green all over; a cell whose grains have gone to its
// walls is a pale window ringed with green. Grains run from a fleck in a few seconds and creep
// back over half a minute. The flecks wander over the leaf at under an LED a second as the
// wind and the sun move the canopy, so each one drags a pale trail of the cells it has just
// left, and a fleck that trembles in the leaves above smears its print. Every so often a branch
// shifts and a fleck slides off to lie somewhere else; now and then a cloud dims the sun and the
// whole leaf greens over, until the sun comes back and prints it fresh.
//
// The device twin, light-shy.h, draws the same frames: every number is an integer, the sine
// is Bhaskara's, the square root an integer one, the cells come from a hash, and the random
// generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 1500; // ticks the leaf has been in the sun before the panel opens: fifty seconds
const NCM = 256; // cells at most
const NGM = 16; // grains a cell at most
const NFM = 12; // flecks at most
const NRA = 32; // the angles a cell's wall is measured at
const WT = 13; // a wall's half thickness, Q4 LEDs
const AMB = 40; // the shade's light, of 256 for a full fleck
const KST = 8; // cells whose grains are drawn again a frame, at most, and more as the stream quickens

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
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

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}

// a fleck across its radius: q is the squared distance over the squared radius, Q8
const FPROF = new Int32Array(1024);
for (let q = 0; q < 1024; q++) {
  if (q <= 150) FPROF[q] = 256;
  else if (q >= 380) FPROF[q] = 0;
  else {
    const t = tdiv((380 - q) * 256, 230);
    FPROF[q] = (t * t * (768 - 2 * t)) >> 16;
  }
}
// a grain across its radius (q is the squared distance over the squared radius, Q8): how
// much of the LED it covers, and how bright its green is there, full in the middle
const GAL = new Int32Array(512), GSH = new Int32Array(512);
for (let q = 0; q < 512; q++) {
  GAL[q] = q <= 170 ? 255 : q >= 330 ? 0 : tdiv((330 - q) * 255, 160);
  GSH[q] = q >= 330 ? 0 : 255 - tdiv(q * 150, 330);
}
// the ease a grain takes from the face to the wall, Q12
const EASE = new Int32Array(257);
for (let i = 0; i <= 256; i++) EASE[i] = (i * i * (768 - 2 * i)) >> 12;

// the tissues at -1, 0 and 1: moss, a garden leaf, a water weed
const SXA = [208, 164, 120]; // the cells' spacing across, Q4
const SYA = [180, 146, 300]; // and down
const HXA = [128, 128, 128]; // every other row shifted across, of 256 of a cell
const MYA = [256, 256, 100]; // how much a step down counts against one across, of 256: long cells under 256
const JNA = [20, 46, 22]; // how big the air spaces are where three cells meet, Q4
const JTA = [52, 60, 22]; // how far a cell's middle wanders, of 256
const NGA = [8, 10, 16]; // grains a cell
const GSA = [27, 21, 18]; // a grain's radius, Q4
const FNC = [1, 2, 4, 7, 12]; // flecks
const FRA = [352, 272, 192, 144, 112]; // and their radius, Q4
const THA = [70, 178, 340]; // the light the grains run from, of 256 for a full fleck
const RTA = [5, 10, 26]; // and how fast they come back, of 4096 two ticks
const STA = [0, 40, 260]; // how fast the contents stream, of 65536 a turn a tick
const BNA = [0, 40, 250]; // how much the stream piles them up, of 256

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    bt: -9999, // the tissue the cells were built for
    // the lattice
    sx: 0, sy: 0, my: 256, jn: 40, nci: 0, ncj: 0, nc: 0, ng: 0, gs: 0,
    GRT: new Int32Array(65), GIR: new Int32Array(65), // a grain's radius, Q4, and 2^24 over its square, by how far it has gone to the wall
    GSR: new Int32Array(65), // and 48 * 65536 over the radius, for its shading
    GK: new Int32Array(NCM * NGM), // which of those it is now
    CX: new Int32Array(NCM), CY: new Int32Array(NCM), // each cell's middle, Q4
    CI: new Int32Array(NCM), CJ: new Int32Array(NCM), // and its place in the lattice
    CD: new Int32Array(NCM), CP: new Int32Array(NCM), // which way it streams, and where it piles up
    CA: new Int32Array(NCM), // how far its grains have gone to the walls, Q12, the mean
    RW: new Uint8Array(NCM * NRA), // how far its wall is at each angle, Q4
    ID: new Uint8Array(N), // which cell each LED is in
    WD: new Uint8Array(N), // how far from its wall, Q4
    W3: new Uint8Array(N), // and from the third cell's, for the gaps where three meet
    // the grains, NGM to a cell
    GT: new Int32Array(NCM * NGM), // angle, of 65536 a turn
    GU: new Int32Array(NCM * NGM), // how far out across the face, of 256
    GA: new Int32Array(NCM * NGM), // how far gone to the wall, Q12
    GV: new Int32Array(NCM * NGM), // how quick, of 256
    GX: new Int32Array(NCM * NGM), GY: new Int32Array(NCM * NGM), // where, Q4
    // the flecks
    FBX: new Int32Array(NFM), FBY: new Int32Array(NFM), // where each lies at rest, Q4
    FTX: new Int32Array(NFM), FTY: new Int32Array(NFM), // where it is going: the gap's light as the sun and the canopy carry it, Q4
    FVX: new Int32Array(NFM), FVY: new Int32Array(NFM), // and how fast, Q16 of Q4 a tick
    FSX: new Int32Array(NFM), FSY: new Int32Array(NFM), // with what is left over below a sixteenth of an LED
    FAX: new Int32Array(NFM), FAY: new Int32Array(NFM), // how far it drifts, Q4
    FPX: new Uint32Array(NFM), FPY: new Uint32Array(NFM), FPQ: new Uint32Array(NFM), // the drift's and the tremble's phases
    FWX: new Int32Array(NFM), FWY: new Int32Array(NFM), FWQ: new Int32Array(NFM), // and their steps a tick
    FSC: new Int32Array(NFM), // its size, of 256 of the knob's
    FI: new Int32Array(NFM), // how bright it is now, of 256
    FX: new Int32Array(NFM), FY: new Int32Array(NFM), FR: new Int32Array(NFM), FIR: new Int32Array(NFM), // this tick: place, radius, 2^24 over radius squared
    nf: 4, fr: 192,
    // the sky
    sun: 256, cloud: 0, cwait: 0, cdur: 0, bwait: 0, sw1: 0, sw2: 0, trem: 0,
    GAB: new Uint8Array(N), GSB: new Uint8Array(N), // the grains as drawn: cover and shading
    ALB: new Uint8Array(N * 3), // and each LED's colour in the lamp's light alone
    DIRTY: new Uint8Array(NCM), // a cell whose grains have moved since it was drawn
    BX0: new Uint8Array(NCM), BX1: new Uint8Array(NCM), BY0: new Uint8Array(NCM), BY1: new Uint8Array(NCM), // its LEDs' box
    rp: 0, full: 0,
    CR: new Int32Array(NCM), // how far its farthest wall is, Q4
    CF: new Int32Array(NFM), // the flecks that reach a cell
    OLD: new Int32Array(NCM), NX: new Int32Array(NCM), NY: new Int32Array(NCM),
    RS: new Int32Array(NFM), RX0: new Int32Array(NFM), RX1: new Int32Array(NFM), RQ: new Int32Array(NFM), // a row's flecks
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

// the nearest cell's middle to (px, py), Q4, among the lattice around it; with the
// distance to the wall it shares with the next nearest, and to the third's
function nearest(s, px, py, out) {
  let jc = tdiv(py, s.sy), ic = tdiv(px, s.sx);
  if (py < 0) jc--;
  if (px < 0) ic--;
  let b1 = 0x7fffffff, b2 = 0x7fffffff, b3 = 0x7fffffff, c1 = 0, c2 = 0, c3 = 0;
  for (let j = jc - 1; j <= jc + 1; j++) {
    if (j < -1 || j > s.ncj - 2) continue;
    for (let i = ic - 1; i <= ic + 1; i++) {
      if (i < -1 || i > s.nci - 2) continue;
      const c = (j + 1) * s.nci + (i + 1);
      const dx = px - s.CX[c], dy = ((py - s.CY[c]) * s.my) >> 8, d = dx * dx + dy * dy;
      if (d < b1) {
        b3 = b2; c3 = c2;
        b2 = b1; c2 = c1;
        b1 = d; c1 = c;
      } else if (d < b2) {
        b3 = b2; c3 = c2;
        b2 = d; c2 = c;
      } else if (d < b3) {
        b3 = d; c3 = c;
      }
    }
  }
  out[0] = c1;
  let dx = s.CX[c2] - s.CX[c1], dy = ((s.CY[c2] - s.CY[c1]) * s.my) >> 8;
  let l = isqrt(dx * dx + dy * dy);
  let w = l > 0 ? tdiv(b2 - b1, 2 * l) : 255;
  out[1] = w > 255 ? 255 : w;
  dx = s.CX[c3] - s.CX[c1];
  dy = ((s.CY[c3] - s.CY[c1]) * s.my) >> 8;
  l = isqrt(dx * dx + dy * dy);
  w = l > 0 && b3 < 0x7fffffff ? tdiv(b3 - b1, 2 * l) : 255;
  out[2] = w > 255 ? 255 : w;
}

// the cells for the tissue the knob asks for; each new cell takes over the old cell under
// its middle, so the prints stay where they were
const NB = new Int32Array(3);
function build(s) {
  const v = s.k1;
  const sx = at3(SXA, v), sy = at3(SYA, v), hx = at3(HXA, v), jt = at3(JTA, v);
  const ng = (at3(NGA.map((n) => n * 256), v) + 128) >> 8;
  const nci = tdiv(W * 16 + sx - 1, sx) + 3, ncj = tdiv(H * 16 + sy - 1, sy) + 3;
  // the state under each new cell's middle, from the old cells
  const old = s.OLD, NX = s.NX, NY = s.NY;
  for (let j = -1; j <= ncj - 2; j++)
    for (let i = -1; i <= nci - 2; i++) {
      const c = (j + 1) * nci + (i + 1);
      let x = i * sx + (((j & 1) * hx * sx) >> 8), y = j * sy;
      x += (((hsh(i, j, 3) * jt) >> 8) * sx) >> 7;
      y += (((hsh(i, j, 5) * jt) >> 8) * sy) >> 7;
      NX[c] = x;
      NY[c] = y;
      const lx = x >> 4, ly = y >> 4;
      old[c] = s.init && lx >= 0 && lx < W && ly >= 0 && ly < H ? s.CA[s.ID[ly * W + lx]] : 0;
    }
  s.sx = sx;
  s.sy = sy;
  s.my = at3(MYA, v);
  s.jn = at3(JNA, v);
  s.nci = nci;
  s.ncj = ncj;
  s.nc = nci * ncj;
  s.ng = ng;
  s.gs = at3(GSA, v);
  // a grain lies flat to weak light, a broad disc, and turns edge on at the wall, a narrow one
  for (let i = 0; i <= 64; i++) {
    const r = (s.gs * (336 - ((EASE[i * 4] * 120) >> 12))) >> 8;
    s.GRT[i] = r;
    s.GIR[i] = tdiv(1 << 24, r * r);
    s.GSR[i] = tdiv(48 << 16, r);
  }
  for (let c = 0; c < s.nc; c++) {
    s.CX[c] = NX[c];
    s.CY[c] = NY[c];
    s.CI[c] = (c % nci) - 1;
    s.CJ[c] = tdiv(c, nci) - 1;
    s.CA[c] = old[c];
    s.CD[c] = hsh(s.CI[c], s.CJ[c], 13) < 0 ? -1 : 1;
    s.CP[c] = (hsh(s.CI[c], s.CJ[c], 17) + 127) * 16;
  }
  // the map
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      nearest(s, x * 16 + 8, y * 16 + 8, NB);
      const p = y * W + x;
      s.ID[p] = NB[0];
      s.WD[p] = NB[1];
      s.W3[p] = NB[2];
    }
  s.GAB.fill(0);
  // each cell's box
  for (let c = 0; c < s.nc; c++) {
    s.BX0[c] = s.BY0[c] = 255;
    s.BX1[c] = s.BY1[c] = 0;
    s.DIRTY[c] = 1;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = s.ID[y * W + x];
      if (x < s.BX0[c]) s.BX0[c] = x;
      if (x > s.BX1[c]) s.BX1[c] = x;
      if (y < s.BY0[c]) s.BY0[c] = y;
      if (y > s.BY1[c]) s.BY1[c] = y;
    }
  // each cell's wall, walked out from its middle at NRA angles
  for (let c = 0; c < s.nc; c++)
    for (let k = 0; k < NRA; k++) {
      const a = k * (4096 / NRA), ca = COS(a), sa = SIN[a];
      let r = 8;
      for (; r < 400; r += 8) {
        const px = s.CX[c] + ((ca * r) >> 14), py = s.CY[c] + ((sa * r) >> 14);
        const lx = px >> 4, ly = py >> 4;
        let id, wd;
        if (lx >= 0 && lx < W && ly >= 0 && ly < H) {
          id = s.ID[ly * W + lx];
          wd = s.WD[ly * W + lx];
        } else {
          nearest(s, px, py, NB);
          id = NB[0];
          wd = NB[1];
        }
        if (id !== c || wd < WT) break;
      }
      s.RW[c * NRA + k] = r > 255 + 8 ? 255 : r - 8;
    }
  for (let c = 0; c < s.nc; c++) {
    let m = 0;
    for (let k = 0; k < NRA; k++) if (s.RW[c * NRA + k] > m) m = s.RW[c * NRA + k];
    s.CR[c] = m;
  }
  // the grains: spread over the face like seeds in a head, each a little off its place
  for (let c = 0; c < s.nc; c++) {
    const i = s.CI[c], j = s.CJ[c];
    const a0 = (hsh(i, j, 7) + 127) * 16;
    for (let g = 0; g < ng; g++) {
      const k = c * NGM + g;
      s.GT[k] = ((a0 + g * 1564 + hsh(i * 31 + g, j, 9) * 3) & 4095) << 4;
      const u = isqrt(tdiv((2 * g + 1) * 65536, 2 * ng));
      s.GU[k] = ((u * 246) >> 8) + (hsh(i, j * 29 + g, 11) >> 4);
      s.GV[k] = 170 + ((hsh(g, i * 37 + j, 19) + 127) >> 1);
      s.GA[k] = s.CA[c];
    }
  }
  s.bt = v;
  s.full = 1;
}

function place(s, c, g) {
  const k = c * NGM + g;
  const t = s.GT[k] >> 4;
  // the wall's distance at this angle, between the two measured either side
  const kk = t >> 7, f = t & 127;
  const r0 = s.RW[c * NRA + kk], r1 = s.RW[c * NRA + ((kk + 1) & (NRA - 1))];
  const rw = r0 + (((r1 - r0) * f) >> 7);
  let inner = rw - ((s.gs * 3) >> 2);
  if (inner < 0) inner = 0;
  const rf = (s.GU[k] * inner) >> 8;
  const rwl = inner;
  const r = rf + (((rwl - rf) * EASE[s.GA[k] >> 4]) >> 12);
  const nx = s.CX[c] + ((COS(t) * r) >> 14), ny = s.CY[c] + ((SIN[t] * r) >> 14), nk = s.GA[k] >> 6;
  // a quarter of an LED, or a step in its size, and the cell is drawn again
  if (nx >> 2 !== s.GX[k] >> 2 || ny >> 2 !== s.GY[k] >> 2 || nk >> 2 !== s.GK[k] >> 2) s.DIRTY[c] = 1;
  s.GX[k] = nx;
  s.GY[k] = ny;
  s.GK[k] = nk;
}

// the light at (px, py), Q4: the shade, and every fleck of the nl in CF that reaches it
function lightAt(s, px, py, nl) {
  let L = AMB;
  for (let n = 0; n < nl; n++) {
    const f = s.CF[n];
    const dx = px - s.FX[f], dy = ((py - s.FY[f]) * 13) >> 4, r = s.FR[f] + (s.FR[f] >> 2);
    if (dx > r || dx < -r || dy > r || dy < -r) continue;
    const q = ((dx * dx + dy * dy) * s.FIR[f]) >> 16;
    if (q < 1024) L += (FPROF[q] * s.FI[f]) >> 8;
  }
  return L;
}

function newCloud(s) {
  s.cwait = 3000 + rndi(s, 4800);
  s.cdur = 300 + rndi(s, 600);
}

function tick(s) {
  s.tc++;
  if (s.k1 !== s.bt) build(s);
  // the sky: a cloud now and then, and the leaves above trembling in calm and stirring spells
  if (s.cwait > 0) {
    s.cwait--;
    if (s.cloud > 0) s.cloud -= 2;
  } else if (s.cdur > 0) {
    s.cdur--;
    if (s.cloud < 256) s.cloud += 2;
  } else newCloud(s);
  if (s.cloud < 0) s.cloud = 0;
  if (s.cloud > 256) s.cloud = 256;
  s.sun = 256 - ((s.cloud * 170) >> 8);
  s.sw1 = (s.sw1 + 3047000) >>> 0; // 47 s
  s.sw2 = (s.sw2 + 1724000) >>> 0; // 83 s
  s.trem = 96 + ((SIN[s.sw1 >>> 20] + SIN[s.sw2 >>> 20] + 32768) >> 8);
  // a branch shifts now and then, and a fleck slides off to lie somewhere else
  if (--s.bwait <= 0) {
    s.bwait = 750 + rndi(s, 1500);
    const f = rndi(s, s.nf);
    s.FTX[f] = 64 + rndi(s, W * 16 - 128);
    s.FTY[f] = 96 + rndi(s, H * 16 - 192);
  }
  for (let f = 0; f < NFM; f++) {
    // each gap's light wanders over the leaf, turning back at its edges
    s.FVX[f] += rndi(s, 4281) - 2140 - (s.FVX[f] >> 10);
    s.FVY[f] += rndi(s, 4281) - 2140 - (s.FVY[f] >> 10);
    s.FSX[f] += s.FVX[f];
    s.FSY[f] += s.FVY[f];
    s.FTX[f] += s.FSX[f] >> 16;
    s.FTY[f] += s.FSY[f] >> 16;
    s.FSX[f] &= 65535;
    s.FSY[f] &= 65535;
    if (s.FTX[f] < 64) {
      s.FTX[f] = 64;
      if (s.FVX[f] < 0) s.FVX[f] = -s.FVX[f];
    } else if (s.FTX[f] > W * 16 - 64) {
      s.FTX[f] = W * 16 - 64;
      if (s.FVX[f] > 0) s.FVX[f] = -s.FVX[f];
    }
    if (s.FTY[f] < 96) {
      s.FTY[f] = 96;
      if (s.FVY[f] < 0) s.FVY[f] = -s.FVY[f];
    } else if (s.FTY[f] > H * 16 - 96) {
      s.FTY[f] = H * 16 - 96;
      if (s.FVY[f] > 0) s.FVY[f] = -s.FVY[f];
    }
    s.FBX[f] += (s.FTX[f] - s.FBX[f]) >> 5;
    s.FBY[f] += (s.FTY[f] - s.FBY[f]) >> 5;
    s.FPX[f] = (s.FPX[f] + s.FWX[f]) >>> 0;
    s.FPY[f] = (s.FPY[f] + s.FWY[f]) >>> 0;
    s.FPQ[f] = (s.FPQ[f] + s.FWQ[f]) >>> 0;
    const qa = (s.trem * 12) >> 8;
    s.FX[f] = s.FBX[f] + ((s.FAX[f] * SIN[s.FPX[f] >>> 20]) >> 14) + ((qa * SIN[s.FPQ[f] >>> 20]) >> 14);
    s.FY[f] = s.FBY[f] + ((s.FAY[f] * SIN[s.FPY[f] >>> 20]) >> 14) + ((qa * COS(s.FPQ[f] >>> 20)) >> 14);
    const tgt = f < s.nf ? s.sun : 0;
    s.FI[f] += tgt > s.FI[f] ? (tgt - s.FI[f] + 15) >> 4 : -((s.FI[f] - tgt + 15) >> 4);
    const r = (s.fr * s.FSC[f]) >> 8;
    s.FR[f] = r;
    s.FIR[f] = tdiv(1 << 24, r * r);
  }
  // the grains: each runs to the wall from light over its threshold and creeps back below it;
  // half the cells move a tick, each by two ticks' worth
  const thr = at3(THA, s.k3), back = at3(RTA, s.k3);
  const st = at3(STA, s.k4), bn = at3(BNA, s.k4);
  for (let c = s.tc & 1; c < s.nc; c += 2) {
    let sum = 0;
    const om = st * s.CD[c];
    // the flecks that can reach this cell
    let nl = 0;
    for (let f = 0; f < NFM; f++) {
      if (s.FI[f] === 0) continue;
      const r = s.FR[f] + (s.FR[f] >> 2), dx = s.CX[c] - s.FX[f], dy = ((s.CY[c] - s.FY[f]) * 13) >> 4, cr = s.CR[c];
      if (dx > r + cr || dx < -r - cr || dy > r + cr || dy < -r - cr) continue;
      s.CF[nl++] = f;
    }
    for (let g = 0; g < s.ng; g++) {
      const k = c * NGM + g;
      const L = lightAt(s, s.GX[k], s.GY[k], nl);
      let A = 2048 + (L - thr) * 40;
      A = A < 0 ? 0 : A > 4096 ? 4096 : A;
      const a = s.GA[k];
      if (A > a) {
        const d = (44 * s.GV[k]) >> 8;
        s.GA[k] = a + (A - a < d ? A - a : d);
      } else if (A < a) {
        const d = (back * s.GV[k]) >> 8;
        s.GA[k] = a - (a - A < d ? a - A : d);
      }
      // streaming: faster along the walls than across the face, slow where it piles up
      const t = s.GT[k] >> 4;
      const pile = 256 + ((bn * COS((t - s.CP[c]) & 4095)) >> 14);
      s.GT[k] = (s.GT[k] + ((((om * (1024 + ((3 * s.GA[k]) >> 2))) >> 11) * pile) >> 8)) & 65535;
      place(s, c, g);
      sum += s.GA[k];
    }
    s.CA[c] = s.ng > 0 ? tdiv(sum, s.ng) : 0;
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
  const ki = (s.k2 + 128) >> 8;
  s.nf = FNC[ki];
  s.fr = FRA[ki];
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let f = 0; f < NFM; f++) {
      s.FBX[f] = s.FTX[f] = 64 + rndi(s, W * 16 - 128);
      s.FBY[f] = s.FTY[f] = 96 + rndi(s, H * 16 - 192);
      s.FVX[f] = rndi(s, 32769) - 16384;
      s.FVY[f] = rndi(s, 32769) - 16384;
      s.FAX[f] = 48 + rndi(s, 120);
      s.FAY[f] = 80 + rndi(s, 200);
      s.FPX[f] = rnd(s);
      s.FPY[f] = rnd(s);
      s.FPQ[f] = rnd(s);
      // drifts of a minute to three and a half, trembles of a third of a second to two thirds
      s.FWX[f] = 680000 + rndi(s, 1024) * 1600;
      s.FWY[f] = 520000 + rndi(s, 1024) * 1300;
      s.FWQ[f] = 210000000 + rndi(s, 1024) * 240000;
      s.FSC[f] = 200 + rndi(s, 112);
      s.FI[f] = f < s.nf ? 256 : 0;
    }
    s.sw1 = rnd(s);
    s.sw2 = rnd(s);
    s.bwait = 600 + rndi(s, 900);
    newCloud(s);
    build(s);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const LAMP = [144, 162, 156]; // the microscope lamp under the leaf
const SUL = [338, 253, 115]; // the sun through it, of 256 of the lamp's: 190, 160 and 70 of 256
const CLR = [218, 230, 220]; // a cell's clear sap, of 256 of the light
const GDK = [10, 38, 10], GLT = [51, 125, 35]; // a grain's green at its rim and its middle

// one cell's grains as beads, and from them how much light each of its LEDs lets through
function restamp(s, c) {
  s.DIRTY[c] = 0;
  const x0 = s.BX0[c], x1 = s.BX1[c], y0 = s.BY0[c], y1 = s.BY1[c];
  if (x0 > x1) return;
  const GAB = s.GAB, GSB = s.GSB, ID = s.ID;
  // where two grains overlap the nearer middle wins; GAB is all 0 outside this function
  for (let g = 0; g < s.ng; g++) {
    const k = c * NGM + g, gx = s.GX[k], gy = s.GY[k];
    const gs = s.GRT[s.GK[k]], igs = s.GIR[s.GK[k]], gsr = s.GSR[s.GK[k]], rr = (gs * 5) >> 2;
    let bx0 = (gx - rr) >> 4, bx1 = (gx + rr) >> 4, by0 = (gy - rr) >> 4, by1 = (gy + rr) >> 4;
    if (bx0 < x0) bx0 = x0;
    if (by0 < y0) by0 = y0;
    if (bx1 > x1) bx1 = x1;
    if (by1 > y1) by1 = y1;
    for (let y = by0; y <= by1; y++) {
      const dy = y * 16 + 8 - gy;
      for (let x = bx0; x <= bx1; x++) {
        const p = y * W + x;
        if (ID[p] !== c) continue;
        const dx = x * 16 + 8 - gx;
        const q = ((dx * dx + dy * dy) * igs) >> 16;
        if (q >= 330) continue;
        // lit from the upper left: brighter on that side of the middle
        let sh = GSH[q] + (((-dx - dy) * gsr) >> 16);
        sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
        const a = GAL[q];
        if (a > GAB[p] || (a === GAB[p] && sh > GSB[p])) {
          GAB[p] = a;
          GSB[p] = sh;
        }
      }
    }
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const p = y * W + x;
      if (ID[p] !== c) continue;
      let R = CLR[0], G = CLR[1], B = CLR[2];
      const a = GAB[p];
      if (a > 0) {
        GAB[p] = 0;
        const sh = GSB[p];
        R += ((GDK[0] + (((GLT[0] - GDK[0]) * sh) >> 8) - R) * a) >> 8;
        G += ((GDK[1] + (((GLT[1] - GDK[1]) * sh) >> 8) - G) * a) >> 8;
        B += ((GDK[2] + (((GLT[2] - GDK[2]) * sh) >> 8) - B) * a) >> 8;
      }
      if (s.WD[p] + s.W3[p] < s.jn) {
        // an air space where three cells meet
        R = (R * 50) >> 8;
        G = (G * 60) >> 8;
        B = (B * 55) >> 8;
      } else if (s.WD[p] < WT) {
        R = (R * 120) >> 8;
        G = (G * 140) >> 8;
        B = (B * 130) >> 8;
      }
      s.ALB[p * 3] = (LAMP[0] * R) >> 8;
      s.ALB[p * 3 + 1] = (LAMP[1] * G) >> 8;
      s.ALB[p * 3 + 2] = (LAMP[2] * B) >> 8;
    }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  // the cells whose grains have moved, a few a frame, or all of them for a new tissue
  if (s.full) {
    for (let c = 0; c < s.nc; c++) restamp(s, c);
    s.full = 0;
  } else {
    let done = 0;
    const kst = KST + (s.k4 > 0 ? (s.k4 * 16) >> 8 : 0);
    for (let n = 0; n < s.nc && done < kst; n++) {
      const c = s.rp;
      s.rp = c + 1 >= s.nc ? 0 : c + 1;
      if (s.DIRTY[c]) {
        restamp(s, c);
        done++;
      }
    }
  }
  const RS = s.RS, RX0 = s.RX0, RX1 = s.RX1, RQ = s.RQ, ALB = s.ALB;
  for (let y = 0; y < H; y++) {
    // the flecks this row crosses, and where: as far as a fleck gives any light, q under 380
    const py = y * 16 + 8;
    let nr = 0, xa = W, xb = -1;
    for (let f = 0; f < NFM; f++) {
      if (s.FI[f] === 0) continue;
      const dy = ((py - s.FY[f]) * 13) >> 4, dd = dy * dy, r2 = (s.FR[f] * s.FR[f] * 380) >> 8;
      if (dd >= r2) continue;
      const xs = isqrt(r2 - dd);
      RS[nr] = f;
      RX0[nr] = (s.FX[f] - xs) >> 4;
      RX1[nr] = (s.FX[f] + xs) >> 4;
      RQ[nr] = dd;
      if (RX0[nr] < xa) xa = RX0[nr];
      if (RX1[nr] > xb) xb = RX1[nr];
      nr++;
    }
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      if (x < xa || x > xb) {
        display.setPixel(x, y, ALB[o], ALB[o + 1], ALB[o + 2]);
        continue;
      }
      let L = 0;
      for (let n = 0; n < nr; n++) {
        if (x < RX0[n] || x > RX1[n]) continue;
        const f = RS[n], dx = x * 16 + 8 - s.FX[f];
        const q = ((dx * dx + RQ[n]) * s.FIR[f]) >> 16;
        if (q < 1024) L += (FPROF[q] * s.FI[f]) >> 8;
      }
      const a = ALB[o], b = ALB[o + 1], c = ALB[o + 2];
      if (L === 0) {
        display.setPixel(x, y, a, b, c);
        continue;
      }
      const R = a + ((a * ((SUL[0] * L) >> 8)) >> 8);
      const G = b + ((b * ((SUL[1] * L) >> 8)) >> 8);
      const B = c + ((c * ((SUL[2] * L) >> 8)) >> 8);
      display.setPixel(x, y, R > 255 ? 255 : R, G > 255 ? 255 : G, B > 255 ? 255 : B);
    }
  }
}
