// ===== Patternflow pattern =====
// Title:   Knapping
// Family:  knapping
// Idea:    A flint nodule is struck at its rim again and again, and every blow lifts a thin shell-shaped flake off the face, leaving a glossy scar rippled round the point of impact, so the chalky lump is turned and thinned scar by scar into a tool while the flakes pile up below, until it is finished, or a blow lands wrong and snaps it, and a new nodule is picked up.
// Author:  patternflow-lab
// Date:    2026-12-17
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: flint knapping and conchoidal fracture: the Hertzian cone under the hammer, the bulb and the ripples on every scar, and the five ways of working a core the old industries are named for, from Oldowan choppers to pressure-flaked leaf points; original code, pattern round 580
// Round:   580
// ===============================
// @matrix 64x128
// @knobs Hammer=-1..1, Method=0..4, Flaw=-1..1, Thin=-1..1
//
// Knob 1: Hammer. What strikes. At -1 a quartzite hammerstone: short, wide, deep flakes with a big bulb and strong ripples, and the platform crushes white. At 1 an antler billet: long, thin flakes that run far across the face and leave flat scars with faint ripples. Between, the knapper roughs out with stone and thins with antler.
// Knob 2: Method. What is being made, in the order the old industries came: 0 a chopper, a few big blows off one end of a cobble; 1 a hand axe worked all round on both faces; 2 a Levallois core, prepared all round until one big flake takes off the whole face (the opening); 3 a blade core, long narrow blades struck down from the top one beside the next; 4 a leaf point, the cortex taken off, thinned with the billet, then pressure-flaked edge to middle in rows of fine parallel scars.
// Knob 3: Flaw. The stone. At -1 fine glassy flint: every flake runs out to a feather edge and nothing breaks. At 1 a coarse chert full of flaws: dull, mottled, with chalk pockets in it, flakes that hinge or step off short, and now and then a blow that snaps the piece.
// Knob 4: Thin. How far the knapper goes. At -1 they stop early and the piece stays thick, with cortex left on it. At 1 they thin it until the edges glow through, and a Levallois core gives one more face.
//
// The stone. The nodule is two height fields, its front face and its back face, in 1/64 LED. Under
// the outer rind of white cortex the flint has bands that follow the rind, so every scar shows
// the depth it was cut to. Where the two faces come close the light from behind comes through.
//
// A blow. The knapper picks a platform on the rim and a line into the face. The fracture surface
// starts at the rim, runs under the face along the chord between the rim and the far end and comes
// back up: up gently to a feather edge, or sharply to a hinge, or it steps off short. Across the
// flake it curves up, and round the point of impact it carries the bulb and the ripples. All the
// stone above that surface comes off as one flake, so a flake follows the ridges the earlier ones
// left. The flake flies off and lands on the pile below, the new scar flashes, and the knapper
// works along the rim, turns the piece over to work the other face, abrades a platform now and
// then with a few rubs of the hammer. When the piece is done they lift it to the eye and turn the
// glint across it, and it shrinks into the row of finished pieces along the bottom while the next
// nodule slides in.

const W = 64;
const H = 128;
const N = W * H;
const TICK_US = 33333;      // the knapping is worked out 30 times a second
const MAXF = 28;            // flakes and fragments in the air
const MAXD = 40;            // motes of dust
const MAXP = 44;            // flakes lying on the pile
const TMIN = 16;            // thinner than a quarter LED is no stone
const FLIPN = 14;           // ticks to turn the piece over

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine, 1024 steps a turn, Q14, Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023];
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];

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

// the dome of a nodule: sqrt(1 - r2/256), Q8
const SQ1 = new Int32Array(257);
for (let i = 0; i <= 256; i++) SQ1[i] = isqrt((256 - i) * 256);
// h to the 32nd, Q8, for the glint
const H32 = new Int32Array(257);
for (let h = 0; h <= 256; h++) {
  let v = h;
  for (let p = 0; p < 5; p++) v = (v * v) >> 8;
  H32[h] = v;
}
// the length of the normal (-sx/8, -sy/8, 1) times 8, for each slope in the light tables
const NL = new Int32Array(1024);
for (let j = 0; j < 32; j++) for (let k = 0; k < 32; k++) NL[j * 32 + k] = isqrt((k - 16) * (k - 16) + (j - 16) * (j - 16) + 64);
// light that comes through, by thickness in quarter LEDs
const TRT = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const f = i < 14 ? 14 - i : 0;
  TRT[i] = (f * f * 255) / 196 | 0;
}
// the bulb under the point of impact, by distance in quarter LEDs
const BUL = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const f = i < 20 ? 20 - i : 0;
  BUL[i] = (f * f * 256) / 400 | 0;
}
// how the ripples fade, by distance in LEDs
const ENV = new Int32Array(128);
for (let i = 0; i < 128; i++) ENV[i] = (256 * 10) / (10 + i) | 0;
// the flake's width along it, t in 64ths
const WID = new Int32Array(65);
for (let t = 0; t <= 64; t++) {
  const r = isqrt(t * 1024 + 4096);                     // sqrt(t + 1/16) in Q8 of 8
  const w = (r * 256) / 287 | 0;                        // 1 at t = 1
  WID[t] = (w * (256 - ((t * t * 77) >> 12))) >> 8;
}
// the fracture's depth under the chord, t in 64ths: feather, hinge, step, plunge
const PROF = new Int32Array(4 * 65);
for (let t = 0; t <= 64; t++) {
  const rise = t < 6 ? 150 + t * 18 : 256;
  const fall = 256 - ((t * t) >> 4);                  // 1 - t^2 at the far end
  const feather = (rise * (fall > 0 ? fall : 0)) >> 8;
  PROF[t] = feather;
  // a hinge curls up hard past two thirds
  let hg = feather;
  if (t > 40) hg = feather - (t - 40) * (t - 40) * 2;
  PROF[65 + t] = hg;
  // a step drops off at the middle
  PROF[130 + t] = t < 34 ? feather : -400;
  // a plunge dives at the end and takes the far rim
  PROF[195 + t] = t < 44 ? feather : feather + (t - 44) * (t - 44) * 3;
}

// stone kinds: body, band, light through it, cortex, gloss
const KIND = [
  [56, 60, 74, 98, 104, 124, 190, 130, 70, 240, 236, 222, 256],      // black flint under white chalk
  [150, 160, 178, 192, 200, 214, 226, 236, 255, 232, 178, 68, 230],  // milky chalcedony in an ochre crust
  [138, 92, 46, 176, 120, 64, 250, 168, 70, 158, 170, 190, 230],     // honey flint in a grey rind
  [92, 110, 82, 136, 150, 116, 196, 220, 150, 198, 104, 50, 170],    // green chert, rusted outside
  [140, 48, 36, 178, 74, 54, 240, 100, 60, 80, 72, 68, 200],       // red jasper in a dark skin
];

// what stains the rind: iron, manganese, chalk
const STAIN = [[170, 82, 36], [132, 108, 80], [236, 232, 214]];

function hash(a, b) {
  let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return h;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rn = (s, n) => (rnd(s) >>> 8) % n;

function newState() {
  return {
    ready: false, rs: 1, seed: 1, T: 0, acc: 0,
    // knobs
    hb: 0, mth: 2, fl: 0, th: 0,
    // the stone
    F: new Int16Array(N), B: new Int16Array(N), FC: new Int16Array(N), BC: new Int16Array(N),
    BN: new Int8Array(N), NZ: new Uint8Array(N), FR: new Uint8Array(N), BR: new Uint8Array(N), IN: new Uint8Array(N),
    // the slope of the face at each LED, kept from one blow to the next; rows ld0 to ld1 are stale
    GX: new Int8Array(N), GY: new Int8Array(N), ld0: 0, ld1: H - 1,
    // the box the nodule started in, and how many ticks a fresh scar may still be fading
    bx0: 0, bx1: W - 1, by0: 0, by1: H - 1, frc: 0,
    kind: 0, ct: 0, cx: 32 << 8, cy: 52 << 8, rx: 20 << 8, ry: 40 << 8, area0: 1, nod: 0,
    // the work
    mode: 0, cnt: 0, stage: 0, run: 0, ang: 0, xb: 0, side: 0, py: 0, cyc: 0, flips: 0, ns: 0,
    // the plan for the next blow
    pp: 0, ppx: 0, ppy: 0, pdx: 0, pdy: 0, pL: 0, pW: 0, pD: 0, pC: 0, pt: 0, pra: 0, pbu: 0, pcr: 0, prs: 0, pflip: 0, pfo: 0, prph: 0,
    kL: 256, kW: 256, kD: 256, kR: 256, kB: 256, kC: 256,
    sc: 0, pm: -1, sn: 0, mx: 0, my: 0, mT: 0, cf: 0, y0: 0, y1: 0, fn: 0, fnc: 0, fsx: 0, fsy: 0,
    // the hand
    ph: 0, pt0: 0, tx: 0, ty: 0, tx0: 0, ty0: 0, gap: 0, abr: 0,
    // turning over, entering, leaving, resting
    flip: 0, ox: 0, oy: 0, oxT: 0, oyT: 0, rest: 0, hx0: 0, hy0: 0, lxb: -50, lyb: -140, sp1: 0, sp2: 0, sbi: 0, stk: 0,
    // flashes
    hit: 0, hx: 0, hy: 0, crack: 0, cy0: 0, csl: 0,
    // the light and its table
    lx: 0, ly: 0, lz: 256, LD: new Uint8Array(1024), LS: new Uint8Array(1024),
    // flakes in the air
    nf: 0, fx: new Int32Array(MAXF), fy: new Int32Array(MAXF), fvx: new Int32Array(MAXF), fvy: new Int32Array(MAXF),
    frd: new Int32Array(MAXF), fsp: new Int32Array(MAXF), fsv: new Int32Array(MAXF), fcl: new Int32Array(MAXF),
    fan: new Int32Array(MAXF), fav: new Int32Array(MAXF),
    // dust
    nd: 0, dx: new Int32Array(MAXD), dy: new Int32Array(MAXD), dvx: new Int32Array(MAXD), dl: new Int32Array(MAXD),
    // the pile
    PH: new Int32Array(W), sweep: 0, npl: 0,
    // the row of finished pieces along the bottom: four in view and one on its way
    TH: new Uint8Array(5 * 14 * 28 * 4), shN: 0, shS: 0,
    // the finished piece as it last looked, shrinking into its place while the next comes in
    SN: new Uint8Array(N * 3), shk: 0, sox: 0, soy: 0, smx: 0, smy: 0, szm: 256,
    // how near the eye the piece is held, Q8
    zm: 256,
    plx: new Int32Array(MAXP), ply: new Int32Array(MAXP), pla: new Int32Array(MAXP), plb: new Int32Array(MAXP),
    pln: new Int32Array(MAXP), plc: new Int32Array(MAXP), plf: new Int32Array(MAXP), plg: new Int32Array(MAXP),
  };
}

function knob256(v, lo, hi) {
  const q = Math.floor(v * 256);
  return q < lo ? lo : q > hi ? hi : q;
}

function setKnobs(s, kv) {
  s.hb = knob256(kv[0], -256, 256);
  const m = (knob256(kv[1], 0, 1024) + 128) >> 8;
  s.mth = m > 4 ? 4 : m;
  s.fl = knob256(kv[2], -256, 256);
  s.th = knob256(kv[3], -256, 256);
}

// ---------------------------------------------------------------- the nodule

function makeNodule(s) {
  s.nod++;
  s.kind = s.nod === 1 ? rn(s, 5) : (s.kind + 1 + rn(s, 4)) % 5;
  s.ct = rn(s, 100);
  // and patches on the rind: rust, or dark, or chalk, as much or as little as the ground left
  s.sp1 = rn(s, 1024); s.sp2 = rn(s, 1024); s.sbi = rn(s, 161) - 110; s.stk = rn(s, 3);
  s.hx0 = (rn(s, 19) - 9) << 8;
  s.hy0 = (rn(s, 13) - 6) << 8;
  s.lxb = -50 + rn(s, 161) - 80;
  s.lyb = -140 + rn(s, 81) - 40;
  const cx = (32 << 8) + rn(s, 769) - 384;
  const cy = (52 << 8) + ((rn(s, 9) - 4) << 8);
  // the first is a big one, so the work on it fills the panel
  const rx = (s.nod === 1 ? 21 + rn(s, 3) : 14 + rn(s, 10)) << 8;
  const ry = (s.nod === 1 ? 40 + rn(s, 4) : 28 + rn(s, 16)) << 8;
  const hf = 520 + rn(s, 200);                         // dome heights, Q6
  const hk = 460 + rn(s, 160);
  const a1 = 14 + rn(s, 18), a2 = 8 + rn(s, 12), a3 = 6 + rn(s, 10);
  const p1 = rn(s, 1024), p2 = rn(s, 1024), p3 = rn(s, 1024), p4 = rn(s, 1024), p5 = rn(s, 1024);
  const f1 = 9 + rn(s, 8), f2 = 7 + rn(s, 9), f3 = 21 + rn(s, 14);
  const cd = 40 + rn(s, 20);                           // cortex depth, Q6
  const tl = rn(s, 7283) - 3641;                       // leaning up to 20 degrees either way
  const eg = rn(s, 81) - 40;                           // one end fuller than the other
  const ca = cosA(tl), sa = sinA(tl);
  const sd = rnd(s);
  s.cx = cx; s.cy = cy; s.rx = rx; s.ry = ry;
  let area = 0;
  s.bx0 = W; s.bx1 = -1; s.by0 = H; s.by1 = -1;
  for (let y = 0; y < H; y++) {
    const uy = (y << 8) + 128 - cy;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ux = (x << 8) + 128 - cx;
      const dx = (((ux * ca + uy * sa) >> 14) * 256) / rx | 0;
      let dy = (((uy * ca - ux * sa) >> 14) * 256) / ry | 0;
      dy = (dy * (256 + (dy > 0 ? eg : -eg))) >> 8;
      let r2 = (dx * dx + dy * dy) >> 8;
      // a lumpy outline: three low waves across the cobble
      r2 += (a1 * SIN[(x * f1 + y * 5 + p1) & 1023]) >> 14;
      r2 += (a2 * SIN[(y * f2 - x * 3 + p2) & 1023]) >> 14;
      r2 += (a3 * SIN[(x * 7 + y * f3 + p3) & 1023]) >> 14;
      if (r2 < 0) r2 = 0;
      const bn = (SIN[(x * 11 + y * 6 + p4) & 1023] + SIN[(y * 13 - x * 9 + p5) & 1023]) >> 9;
      s.BN[i] = bn;
      const h = hash(i, sd);
      s.NZ[i] = h & 255;
      s.FR[i] = 0;
      s.BR[i] = 0;
      s.IN[i] = 0;
      if (r2 < 250) {
        const dome = SQ1[r2];
        const bump = ((h >> 8) & 7) - 3;
        s.F[i] = ((hf * dome) >> 8) + bump + 8;
        s.B[i] = -((hk * dome) >> 8) - 8;
        const c = cd + (bn >> 2);
        s.FC[i] = s.F[i] - c;
        s.BC[i] = s.B[i] + c;
        area++;
        if (x < s.bx0) s.bx0 = x;
        if (x > s.bx1) s.bx1 = x;
        if (y < s.by0) s.by0 = y;
        if (y > s.by1) s.by1 = y;
      } else {
        s.F[i] = 0; s.B[i] = 0; s.FC[i] = 0; s.BC[i] = 0;
      }
    }
  }
  s.area0 = area;
  dirty(s, 0, H - 1);
  // pockets of chalk in the flint, which only a poor stone shows
  const ni = 10 + rn(s, 8);
  for (let k = 0; k < ni; k++) {
    const bx = (cx >> 8) - 16 + rn(s, 33), by = (cy >> 8) - 32 + rn(s, 65);
    const br = 1 + rn(s, 3);
    for (let j = -br; j <= br; j++) {
      for (let q = -br; q <= br; q++) {
        const x = bx + q, y = by + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const d = q * q + j * j;
        if (d > br * br + 1) continue;
        const v = 255 - ((d * 160) / (br * br + 1) | 0);
        if (v > s.IN[y * W + x]) s.IN[y * W + x] = v;
      }
    }
  }
  s.cnt = 0; s.stage = 0; s.run = -1; s.sc = 0; s.pm = -1; s.ang = rn(s, 65536); s.cyc = 0; s.flips = 0;
  s.xb = 0; s.side = 0; s.py = 0;
  s.ns = 0;
}

// how far the rim is from the middle along angle a, Q8 LED, and where
function rimAt(s, a, out) {
  const c = cosA(a), sn = sinA(a);
  const cx = s.cx, cy = s.cy;
  let last = -1, lx = 0, ly = 0;
  for (let r = 0; r < (72 << 8); r += 128) {
    const x = (cx + ((c * r) >> 14)) >> 8;
    const y = (cy + ((sn * r) >> 14)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) break;
    const i = y * W + x;
    if (s.F[i] - s.B[i] > TMIN) {
      last = r; lx = cx + ((c * r) >> 14); ly = cy + ((sn * r) >> 14);
    }
  }
  out[0] = lx; out[1] = ly;
  return last;
}

// the rim along a row from the middle line, to the left (side 0) or the right (side 1)
function rimRow(s, y, side, out) {
  const cx = s.cx >> 8;
  let last = -1;
  if (side === 0) {
    for (let x = cx; x >= 0; x--) if (s.F[y * W + x] - s.B[y * W + x] > TMIN) last = x;
  } else {
    for (let x = cx; x < W; x++) if (s.F[y * W + x] - s.B[y * W + x] > TMIN) last = x;
  }
  out[0] = last;
  return last;
}

// the centre and spread of the stone left, and its mean thickness and cortex
function survey(s) {
  let n = 0, sx = 0, sy = 0, sT = 0, cort = 0, y0 = H, y1 = 0;
  for (let i = 0; i < N; i++) {
    const t = s.F[i] - s.B[i];
    if (t <= TMIN) continue;
    n++;
    const y = (i / W) | 0;
    sx += i - y * W; sy += y; sT += t;
    if (s.F[i] > s.FC[i]) cort++;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  s.sn = n;
  if (n === 0) return;
  s.mx = ((sx << 8) / n) | 0;
  s.my = ((sy << 8) / n) | 0;
  s.mT = (sT / n) | 0;
  s.cf = ((cort * 256) / n) | 0;
  s.y0 = y0; s.y1 = y1;
}

// ---------------------------------------------------------------- one flake

const RIM = [0, 0];

// Take a flake off the front face: from the platform (px, py) Q8 along (dx, dy) Q14, length L and
// half width w in Q8 LED, depth D in Q6 under the face, across-curve C in Q6, termination t,
// ripple ra and bulb bu in Q6, crush radius cr in Q8, and how far the fracture follows the face
// along its line (fo, Q8) rather than the chord from the platform to the far end. Returns the
// LEDs it took.
const CL = new Int32Array(260);
const CL2 = new Int32Array(260);
function flake(s, px, py, dx, dy, L, w, D, C, term, ra, bu, cr, rph, fo) {
  const F = s.F, B = s.B, FR = s.FR;
  const ex = -dy, ey = dx;
  // the face along the line of the flake, every half LED
  let nk = (L >> 7) + 2;
  if (nk > 256) nk = 256;
  let lastF = 0, have = 0;
  for (let k = 0; k <= nk; k++) {
    const x = (px + ((dx * (k << 7)) >> 14)) >> 8;
    const y = (py + ((dy * (k << 7)) >> 14)) >> 8;
    let f = lastF;
    if (x >= 0 && x < W && y >= 0 && y < H) {
      const i = y * W + x;
      if (F[i] - B[i] > TMIN) { f = F[i]; if (!have) { have = 1; for (let j = 0; j < k; j++) CL[j] = f; } }
    }
    lastF = f;
    CL[k] = f;
  }
  for (let k = 0; k <= nk; k++) {
    const a = k > 1 ? k - 2 : 0, b = k + 2 > nk ? nk : k + 2;
    let t = 0;
    for (let j = a; j <= b; j++) t += CL[j];
    CL2[k] = (t / (b - a + 1)) | 0;
  }
  const Fa = CL2[3 > nk ? nk : 3];
  const Fb = CL2[nk - 1 > 0 ? nk - 1 : 0] - 24;
  const R = (L > w ? L : w) + 768;
  let x0 = (px - R) >> 8, x1 = (px + R) >> 8, y0 = (py - R) >> 8, y1 = (py + R) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  dirty(s, y0, y1);
  s.frc = 44;
  const invL = ((64 << 16) / L) | 0;
  const pb = term * 65;
  const wc = (w * 110) >> 8;
  let n = 0, nc = 0, sx = 0, sy = 0;
  for (let y = y0; y <= y1; y++) {
    const ry = (y << 8) + 128 - py;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (F[i] - B[i] <= TMIN) continue;
      const rx = (x << 8) + 128 - px;
      const u = (rx * dx + ry * dy) >> 14;
      const v = (rx * ex + ry * ey) >> 14;
      const dd = u * u + v * v;
      // the platform goes with the flake: a strip of the edge as wide as the flake
      if ((u < cr && (v < 0 ? -v : v) < wc) || dd < ((cr * cr) >> 1)) {
        if (F[i] > s.FC[i] || B[i] < s.BC[i]) nc++;
        F[i] = 0; B[i] = 0; FR[i] = 255;
        n++; sx += x; sy += y;
        continue;
      }
      if (u < 0 || u >= L) continue;
      const t = (u * invL) >> 16;
      const ww = (w * WID[t]) >> 8;
      const av = v < 0 ? -v : v;
      if (av >= ww) continue;
      const dist = isqrt(dd);
      const ch = Fa + (((Fb - Fa) * t) >> 6);
      let k = u >> 7;
      if (k > nk) k = nk;
      let S = ch + (((CL2[k] - ch) * fo) >> 8) - ((D * PROF[pb + t]) >> 8);
      const vv = ((av << 8) / ww) | 0;
      S += (C * ((vv * vv) >> 8)) >> 8;
      const dl = dist >> 8;
      S -= (ra * ((SIN[(((dist * 4) / 3 | 0) + rph) & 1023] * ENV[dl > 127 ? 127 : dl]) >> 14)) >> 8;
      const dq = dist >> 6;
      S -= (bu * BUL[dq > 63 ? 63 : dq]) >> 8;
      // keep a skin of stone under a flake away from the rim
      if (u > 768 && S < B[i] + 48) S = B[i] + 48;
      if (F[i] > S) {
        if (F[i] > s.FC[i]) nc++;
        F[i] = S;
        FR[i] = 255;
        n++; sx += x; sy += y;
        if (F[i] - B[i] <= TMIN) { F[i] = 0; B[i] = 0; }
      }
    }
  }
  // spurs of stone left standing between scars break off with it
  for (let pass = 0; pass < 2; pass++) {
    for (let y = y0 > 0 ? y0 : 1; y <= (y1 < H - 2 ? y1 : H - 2); y++) {
      for (let x = x0 > 0 ? x0 : 1; x <= (x1 < W - 2 ? x1 : W - 2); x++) {
        const i = y * W + x;
        if (F[i] - B[i] <= TMIN) continue;
        let c = 0;
        if (F[i - 1] - B[i - 1] > TMIN) c++;
        if (F[i + 1] - B[i + 1] > TMIN) c++;
        if (F[i - W] - B[i - W] > TMIN) c++;
        if (F[i + W] - B[i + W] > TMIN) c++;
        if (c <= 1) { F[i] = 0; B[i] = 0; n++; }
      }
    }
  }
  s.fn = n; s.fnc = nc;
  if (n > 0) { s.fsx = ((sx << 8) / n) | 0; s.fsy = ((sy << 8) / n) | 0; }
  return n;
}

// how far the stone runs from (px, py) along (dx, dy), Q8 LED
function across(s, px, py, dx, dy) {
  let last = 0, inside = 0;
  for (let r = 0; r < (130 << 8); r += 128) {
    const x = (px + ((dx * r) >> 14)) >> 8;
    const y = (py + ((dy * r) >> 14)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) break;
    const i = y * W + x;
    if (s.F[i] - s.B[i] > TMIN) { last = r; inside = 1; }
    else if (inside && r - last > 512) break;
  }
  return last;
}

// turn the piece over: the back becomes the front, mirrored left to right
function turnOver(s) {
  const F = s.F, B = s.B, FC = s.FC, BC = s.BC, BN = s.BN, NZ = s.NZ, FR = s.FR;
  dirty(s, 0, H - 1);
  const b0 = s.bx0;
  s.bx0 = W - 1 - s.bx1; s.bx1 = W - 1 - b0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < 32; x++) {
      const i = y * W + x, j = y * W + 63 - x;
      const f1 = F[i], b1 = B[i], c1 = FC[i], d1 = BC[i];
      F[i] = -B[j]; B[i] = -F[j]; FC[i] = -BC[j]; BC[i] = -FC[j];
      F[j] = -b1; B[j] = -f1; FC[j] = -d1; BC[j] = -c1;
      let t = BN[i]; BN[i] = BN[j]; BN[j] = t;
      t = NZ[i]; NZ[i] = NZ[j]; NZ[j] = t;
      t = FR[i]; FR[i] = FR[j]; FR[j] = t;
      t = s.BR[i]; s.BR[i] = s.BR[j]; s.BR[j] = t;
      t = s.IN[i]; s.IN[i] = s.IN[j]; s.IN[j] = t;
    }
  }
  s.cx = (64 << 8) - s.cx;
  s.mx = (64 << 8) - s.mx;
  s.ang = (32768 - s.ang) & 65535;
  s.flips++;
}

// ---------------------------------------------------------------- planning a blow

// the piece's own target outline, an almond, a leaf or an oval, along angle a, Q8 LED
function target(s, a) {
  const c = cosA(a), sn = sinA(a);
  let rx = s.rx, ry = s.ry;
  const m = s.mth;
  if (m === 1) { rx = (rx * 220) >> 8; ry = (ry * 236) >> 8; if (sn < 0) rx = (rx * (256 + (sn >> 7))) >> 8; }
  else if (m === 2) { rx = (rx * 228) >> 8; ry = (ry * 214) >> 8; }
  else if (m === 4) { rx = (rx * 176) >> 8; ry = (ry * 236) >> 8; rx = (rx * (256 - ((sn < 0 ? -sn : sn) >> 7))) >> 8; }
  else { rx = (rx * 236) >> 8; ry = (ry * 236) >> 8; }
  const cx = c >> 6, sy = sn >> 6;                     // Q8
  const den = ((cx * cx) >> 8) * ((ry >> 4) * (ry >> 4) >> 8) + ((sy * sy) >> 8) * ((rx >> 4) * (rx >> 4) >> 8);
  if (den <= 0) return rx;
  const num = ((rx >> 4) * (ry >> 4)) >> 4;            // Q8 LED^2 / 16
  return (((num * 16) / isqrt(den << 8)) | 0) * 16;
}

// the knobs' hand on a flake: Q8 factors
function hammerScale(s) {
  const h = s.hb;
  s.kL = 256 + ((h * 120) >> 8);
  s.kW = 256 - ((h * 60) >> 8);
  s.kD = 256 - ((h * 120) >> 8);
  s.kR = 256 - ((h * 150) >> 8);
  s.kB = 256 - ((h * 200) >> 8);
  s.kC = 256 - ((h * 80) >> 8);
}

function termFor(s) {
  const f = s.fl + 256;                                // 0..512
  const r = rn(s, 1024);
  const hinge = 30 + ((f * 260) >> 9);
  const step = (f * 90) >> 9;
  const plunge = s.hb > 0 ? (s.hb * 24) >> 8 : 0;
  if (r < step) return 2;
  if (r < step + hinge) return 1;
  if (r < step + hinge + plunge) return 3;
  return 0;
}

function finishT(s) {
  // the mean thickness at which the piece is done, Q6
  return 420 - ((s.th + 256) * 230 >> 9);
}

// kinds of blow: share of the way across the stone, longest in LED, width to length (Q8), depth,
// across-curve, ripple, bulb (Q6), crushed radius (Q8), how far it follows the face (Q8)
const BLOW = [
  [150, 26, 150, 200, 100, 18, 140, 560, 150],  // 0 a chopper's big blow
  [140, 22, 140, 170, 90, 15, 110, 420, 160],   // 1 taking the cortex off
  [205, 34, 105, 120, 70, 12, 70, 260, 200],    // 2 thinning, run far across
  [0, 6, 190, 80, 40, 8, 50, 220, 210],         // 3 trimming the edge
  [150, 24, 140, 110, 70, 13, 90, 360, 190],    // 4 preparing a Levallois face
  [232, 70, 80, 110, 40, 10, 60, 300, 215],     // 5 the preferential flake
  [120, 18, 150, 140, 70, 11, 80, 380, 170],    // 6 shaping a blade core
  [205, 74, 0, 100, 60, 6, 40, 200, 235],       // 7 a blade
  [0, 0, 0, 110, 20, 4, 26, 130, 220],           // 8 a pressure flake
];

// Pick the next blow. Sets pp: 1 a blow, 2 turn over first, 3 done.
function plan(s) {
  hammerScale(s);
  survey(s);
  if (s.sn < (s.area0 >> 3) || s.sn < 120) { s.pp = 3; return; }
  const m = s.mth;
  let a = 0, bk = 0;
  let face = 0, useRow = -1;
  const done = finishT(s);
  // a new piece, or a new way of working this one
  if (s.pm !== m) { s.pm = m; s.stage = 0; s.sc = 0; s.run = -1; s.cyc = 0; }
  if (m === 0) {
    // a chopper: big blows along the lower end, turning it over after one or two
    if (s.sc >= 7 + ((s.th * 3) >> 8)) { s.pp = 3; return; }
    if (s.run <= 0) { if (s.run === 0) face = 1; s.run = 1 + rn(s, 2); }
    a = 16384 - 9000 + ((s.sc * 3300) % 18000) + rn(s, 1200);
    bk = 0;
  } else if (m === 1) {
    // a hand axe: take the cortex off, thin both faces, then trim the edge all round
    if (s.stage === 0 && (s.cf < 60 || s.sc > 11)) { s.stage = 1; s.sc = 0; }
    if (s.stage === 1 && (s.mT < done || s.sc > 15)) { s.stage = 2; s.sc = 0; s.run = 0; }
    if (s.stage === 2 && s.sc >= 12) { s.pp = 3; return; }
    if (s.run <= 0) { if (s.run === 0) face = 1; s.run = s.stage === 2 ? 6 : 2 + rn(s, 3); }
    if (s.stage === 0) { s.ang = (s.ang + 6000 + rn(s, 3000)) & 65535; a = s.ang; bk = 1; }
    else if (s.stage === 1) { a = pickExcess(s, 6); bk = 2; }
    else { s.ang = (s.ang + 6000 + rn(s, 900)) & 65535; a = s.ang; bk = 3; }
  } else if (m === 2) {
    // Levallois: flake the top in from all round, nibble a platform at the lower end, then the
    // one big flake off the top from there, then prepare the top again for the next
    if (s.run < 0) s.run = 6 + rn(s, 3);
    if (s.stage === 0 && s.run === 0) { s.stage = 1; s.run = 2 + rn(s, 2); }
    else if (s.stage === 1 && s.run === 0) { s.stage = 2; s.run = 1; }
    if (s.stage === 3) {
      s.cyc++;
      if (s.cyc >= 1 + ((s.th + 256) >> 8)) { s.pp = 3; return; }
      s.stage = 0; s.run = 4 + rn(s, 2);
    }
    if (s.stage === 0) { s.ang = (s.ang + 7282 + rn(s, 2000)) & 65535; a = s.ang; bk = 4; }
    else if (s.stage === 1) { a = 16384 + rn(s, 9000) - 4500; bk = 3; }
    else { a = 16384 + rn(s, 1600) - 800; bk = 5; s.stage = 3; s.run = 1; }
  } else if (m === 3) {
    // a blade core: a crest down the face, then long narrow blades struck down from the top
    if (s.stage === 0 && s.sc >= 4) { s.stage = 1; s.sc = 0; s.xb = 0; s.run = 8; }
    if (s.stage === 1 && s.sc >= 16) { s.pp = 3; return; }
    if (s.stage === 0) {
      if (s.run < 0) s.run = 6;
      a = ((s.sc & 1) ? 0 : 32768) + (((s.sc >> 1) * 5000) - 5000) * ((s.sc & 1) ? 1 : -1);
      bk = 6;
    } else {
      if (s.run <= 0) { face = 1; s.run = 7 + rn(s, 3); s.xb = 0; }
      useRow = 1; bk = 7;
    }
  } else {
    // a leaf point: take the cortex off, thin it with billet blows, then pressure-flake it edge
    // to middle
    if (s.stage === 0 && (s.cf < 60 || s.sc > 10)) { s.stage = 1; s.sc = 0; }
    if (s.stage === 1 && (s.mT < done + 90 || s.sc > 12)) { s.stage = 2; s.sc = 0; s.py = 0; s.side = 0; s.run = 99; }
    if (s.stage < 2) {
      if (s.run <= 0) { if (s.run === 0) face = 1; s.run = 2 + rn(s, 2); }
      if (s.stage === 0) { s.ang = (s.ang + 6000 + rn(s, 3000)) & 65535; a = s.ang; bk = 1; }
      else { a = pickExcess(s, 5); bk = 2; }
    } else {
      if (s.side >= 4) { s.pp = 3; return; }
      if (s.side === 2 && s.py === 0 && !s.pflip) { s.pp = 2; s.pflip = 1; return; }
      useRow = 2; bk = 8;
    }
  }
  s.pflip = 0;
  if (face) { s.pp = 2; return; }
  s.run--;
  s.sc++;
  const P = BLOW[bk];
  let px = 0, py = 0, dx = 0, dy = 0, L = 0, w = 0;
  s.prs = 0;
  if (useRow === 1) {
    // the next blade: find the top of the stone above column xb
    let x = (s.mx >> 8) - 11 + ((s.xb * 26) >> 3) + rn(s, 2);
    s.xb++;
    if (x < 1) x = 1;
    if (x > W - 2) x = W - 2;
    let yt = -1;
    for (let y = 0; y < H; y++) if (s.F[y * W + x] - s.B[y * W + x] > TMIN) { yt = y; break; }
    if (yt < 0) { s.run = 0; s.pp = 0; return; }
    px = (x << 8) + 128; py = (yt << 8);
    const tilt = ((x << 8) - s.mx) >> 6;
    dx = -tilt * 8; dy = 16384;
    const nn = isqrt(dx * dx + dy * dy);
    dx = ((dx << 14) / nn) | 0; dy = ((dy << 14) / nn) | 0;
    L = (across(s, px, py, dx, dy) * P[0]) >> 8;
    w = 640 + rn(s, 160);
  } else if (useRow === 2) {
    // a pressure flake: a row on one edge, top to bottom
    const span = s.y1 - s.y0;
    const y = s.y0 + 4 + s.py * 3;
    if (y > s.y1 - 4) { s.side++; s.py = 0; s.pp = 0; return; }
    s.py++;
    const sd = s.side & 1;
    const xr = rimRow(s, y, sd, RIM);
    if (xr < 0 || span < 10) { s.pp = 0; return; }
    px = (xr << 8) + 128 + (sd ? 128 : -128); py = (y << 8) + 128;
    // diagonal rows under a hard hand, square across under a soft one
    const lean = (-s.hb * 18) >> 8;
    dx = sd ? -16384 : 16384;
    dy = (-lean - 4) << 8;
    const nn = isqrt(dx * dx + dy * dy);
    dx = ((dx << 14) / nn) | 0; dy = ((dy << 14) / nn) | 0;
    const half = (xr << 8) + 128 - s.mx;
    L = (half < 0 ? -half : half) + 300;
    w = 300 + ((s.hb + 256) >> 3);
    s.prs = 1;
  } else {
    const r = rimAt(s, a, RIM);
    if (r < 1024) { s.pp = 0; s.run = 0; return; }
    px = RIM[0]; py = RIM[1];
    const b = (a + 32768 + rn(s, 2400) - 1200) & 65535;
    dx = cosA(b); dy = sinA(b);
    const ac = across(s, px, py, dx, dy);
    L = P[0] ? (ac * P[0]) >> 8 : (P[1] << 8) - rn(s, 400);
    if (L > (P[1] << 8)) L = P[1] << 8;
    w = (L * P[2]) >> 8;
    if (bk === 3 && w > 700) w = 700;
  }
  let D = P[3], C = P[4], ra = P[5], bu = P[6], cr = P[7];
  // the hand on it
  L = (L * s.kL) >> 8;
  w = (w * s.kW) >> 8;
  D = (D * s.kD) >> 8;
  D = (D * (256 + ((s.th * 90) >> 8))) >> 8;
  C = (C * s.kC) >> 8;
  ra = (ra * s.kR) >> 8;
  bu = (bu * s.kB) >> 8;
  if (!s.prs) cr = (cr * (256 - (s.hb >> 2))) >> 8;
  if (L < 512) L = 512;
  if (w < 160) w = 160;
  s.pp = 1;
  s.ppx = px; s.ppy = py; s.pdx = dx; s.pdy = dy;
  s.pL = L; s.pW = w; s.pD = D; s.pC = C;
  s.pt = s.prs ? (s.fl > 128 && rn(s, 8) === 0 ? 1 : 0) : termFor(s);
  s.pra = ra; s.pbu = bu; s.pcr = cr; s.pfo = P[8];
  s.prph = rn(s, 1024);
}

// of n angles round the piece, the one where the stone stands furthest past the outline it is meant to have
function pickExcess(s, n) {
  let best = -1000000, ba = s.ang;
  for (let k = 0; k < n; k++) {
    const a = (s.ang + k * (65536 / n | 0) + rn(s, 3000)) & 65535;
    const r = rimAt(s, a, RIM);
    if (r < 0) continue;
    const e = r - target(s, a) + rn(s, 400);
    if (e > best) { best = e; ba = a; }
  }
  s.ang = (ba + 2000) & 65535;
  return ba;
}

// ---------------------------------------------------------------- the blow lands

function addFlake(s, x, y, vx, vy, rd, cl) {
  if (s.nf >= MAXF) return;
  const k = s.nf++;
  s.fx[k] = x; s.fy[k] = y; s.fvx[k] = vx; s.fvy[k] = vy;
  s.frd[k] = rd; s.fcl[k] = cl;
  s.fsp[k] = rn(s, 1024); s.fsv[k] = 30 + rn(s, 70);
  s.fan[k] = rn(s, 1024); s.fav[k] = rn(s, 41) - 20;
}

function addDust(s, x, y, n) {
  for (let k = 0; k < n && s.nd < MAXD; k++) {
    const j = s.nd++;
    s.dx[j] = x + rn(s, 512) - 256;
    s.dy[j] = y + rn(s, 512) - 256;
    s.dvx[j] = rn(s, 48) - 24;
    s.dl[j] = 50 + rn(s, 50);
  }
}

// a hard hammer leaves white rings of crushed stone round the point it hit
function bruise(s) {
  const k = 128 - s.hb;                                // 0..384
  const r0 = s.pcr, r1 = s.pcr + 300 + (k << 1);
  const cx = s.ppx >> 8, cy = s.ppy >> 8, R = (r1 >> 8) + 1;
  for (let j = -R; j <= R; j++) {
    for (let q = -R; q <= R; q++) {
      const x = cx + q, y = cy + j;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const i = y * W + x;
      if (s.F[i] - s.B[i] <= TMIN) continue;
      const dx = (x << 8) + 128 - s.ppx, dy = (y << 8) + 128 - s.ppy;
      const d = isqrt(dx * dx + dy * dy);
      if (d < r0 || d > r1) continue;
      const h = hash(i, s.cnt) & 511;
      if (h > k) continue;
      const v = s.BR[i] + 70 + (h & 63);
      s.BR[i] = v > 255 ? 255 : v;
    }
  }
}

function strike(s, quiet) {
  const n = flake(s, s.ppx, s.ppy, s.pdx, s.pdy, s.pL, s.pW, s.pD, s.pC, s.pt, s.pra, s.pbu, s.pcr, s.prph, s.pfo);
  s.cnt++;
  if (s.hb < 128 && !s.prs) bruise(s);
  if (quiet) return;
  s.hit = 4; s.hx = s.ppx; s.hy = s.ppy;
  if (n > 0) {
    // the flake: about as long as the scar, flying on along the blow
    let rd = (isqrt(n << 16) * 115) >> 8;
    if (rd > 2300) rd = 2300;
    if (rd < 200) rd = 200;
    const cl = s.fnc * 2 > n ? 6 : s.kind + 1;
    const sp = s.prs ? 40 : 60 + rn(s, 80);
    addFlake(s, s.fsx, s.fsy, ((s.pdx * sp) >> 14) + rn(s, 64) - 32, ((s.pdy * sp) >> 14) - 20 - rn(s, 40), rd, cl);
    if (s.fnc > 0 || s.hb < -64) addDust(s, s.ppx, s.ppy, 2 + (s.fnc > 4 ? 3 : 0));
  }
  // end shock: the piece snaps across
  if (!s.prs && s.mode === 1) {
    const thin = s.th > 0 ? s.th : 0;
    const fl = s.fl > 0 ? s.fl : 0;
    let p = 3 + ((fl * 16) >> 8) + (s.mT < 300 ? (thin * 14) >> 8 : 0);
    if (s.fl < -128) p = 0;
    if (rn(s, 1000) < p) snap(s);
  }
}

function snap(s) {
  const span = s.y1 - s.y0;
  if (span < 24) return;
  const yb = s.y0 + ((span * (90 + rn(s, 76))) >> 8);
  const sl = rn(s, 120) - 60;                          // Q8 rows per column
  const top = yb - s.y0 < s.y1 - yb;                   // the smaller part goes
  const F = s.F, B = s.B;
  dirty(s, 0, H - 1);
  s.frc = 44;
  let n = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (F[i] - B[i] <= TMIN) continue;
      const yl = yb + (((x - (s.mx >> 8)) * sl) >> 8);
      if (top ? y < yl : y > yl) {
        if ((n & 31) === 0) addFlake(s, (x << 8) + 128, (y << 8) + 128, rn(s, 160) - 80, top ? -60 - rn(s, 80) : 20, 600 + rn(s, 800), s.kind + 1);
        F[i] = 0; B[i] = 0;
        n++;
      } else if (y === yl || y === yl + (top ? 0 : -1)) s.FR[i] = 255;
    }
  }
  s.crack = 8; s.cy0 = yb; s.csl = sl;
  survey(s);
  if (s.sn < (s.area0 >> 1)) { retire(s); return; }
  // the hand brings what is left back to the middle
  s.oyT = (60 << 8) - s.my;
  s.oxT = (32 << 8) - s.mx;
}

// ---------------------------------------------------------------- the light

function light(s) {
  const T = s.T;
  // the hand tilts the piece a little all the time, each piece is turned to the light its own
  // way, and the light swings from left to right and back over four and a half minutes
  let lx = s.lxb + ((SIN[(T * 3) & 1023] * 40) >> 14) + ((SIN[(T * 7 + 300) & 1023] * 18) >> 14) + ((SIN[((T >> 3) + 600) & 1023] * 120) >> 14);
  let ly = s.lyb + ((SIN[(T * 2 + 600) & 1023] * 30) >> 14) + ((SIN[(T * 5 + 100) & 1023] * 14) >> 14) + ((SIN[(((T * 5) >> 6) + 300) & 1023] * 50) >> 14);
  // a finished piece is turned in the light, so the glint runs across its scars
  if (s.mode === 2) lx += (((96 - s.rest) * 320) >> 7) - 120;
  lx = lx < -180 ? -180 : lx > 180 ? 180 : lx;
  ly = ly < -180 ? -180 : ly > 40 ? 40 : ly;
  let lz = 65536 - lx * lx - ly * ly;
  lz = isqrt(lz < 0 ? 0 : lz);
  s.lx = lx; s.ly = ly; s.lz = lz;
  // the half vector between the light and the eye
  let hx = lx, hy = ly, hz = lz + 256;
  const hn = isqrt(hx * hx + hy * hy + hz * hz);
  hx = ((hx << 8) / hn) | 0; hy = ((hy << 8) / hn) | 0; hz = ((hz << 8) / hn) | 0;
  const LD = s.LD, LS = s.LS;
  for (let j = 0; j < 32; j++) {
    const sy = j - 16;
    for (let k = 0; k < 32; k++) {
      const sx = k - 16;
      // the normal (-sx/8, -sy/8, 1)
      const nl = NL[j * 32 + k];
      let d = ((-sx * lx - sy * ly + 8 * lz) / nl) | 0;
      if (d < 0) d = 0;
      if (d > 255) d = 255;
      let h = ((-sx * hx - sy * hy + 8 * hz) / nl) | 0;
      if (h < 0) h = 0;
      if (h > 256) h = 256;
      h = H32[h];
      LD[j * 32 + k] = d;
      LS[j * 32 + k] = h > 255 ? 255 : h;
    }
  }
}

// ---------------------------------------------------------------- the clock

function restPoint(s) {
  // the hand waits a little way off the platform it will strike
  const far = s.prs ? 1300 : 2600;
  s.tx0 = s.ppx - ((s.pdx * (far >> 4)) >> 10);
  s.ty0 = s.ppy - ((s.pdy * (far >> 4)) >> 10);
}

function toolTo(s, x, y, k) {
  s.tx += ((x - s.tx) * k) >> 8;
  s.ty += ((y - s.ty) * k) >> 8;
}

// The piece is done: its picture is taken for the row along the bottom, and when the row is
// full the oldest goes off to the left and the others move along.
const TW = 14, THH = 28, TN = TW * THH * 4;
function retire(s) {
  survey(s);
  bake(s, 4);
  if (s.shN === 4) {
    for (let q = 0; q < 3 * TN; q++) s.TH[q] = s.TH[TN + q];
    s.shN = 3;
    s.shS = 16;
  }
  // its picture at full size, which shrinks down into the row
  const SN = s.SN;
  for (let i = 0; i < N * 3; i++) SN[i] = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (s.F[i] - s.B[i] <= TMIN) continue;
      shade(s, i, 256);
      SN[i * 3] = SR > 255 ? 255 : SR; SN[i * 3 + 1] = SG > 255 ? 255 : SG; SN[i * 3 + 2] = SB > 255 ? 255 : SB;
      if (!SN[i * 3]) SN[i * 3] = 1;
    }
  }
  s.smx = s.mx >> 8; s.smy = s.my >> 8;
  s.sox = s.smx + ((s.ox + hold(s, 0)) >> 8);
  s.soy = s.smy + ((s.oy + hold(s, 1)) >> 8);
  s.szm = s.zm;
  s.zm = 256;
  s.shk = 1;
  // and the next nodule comes in from the right
  makeNodule(s);
  s.ox = 72 << 8; s.oy = 0; s.oxT = 0; s.oyT = 0;
  s.mode = 0;
}
function shelve(s) {
  const dst = s.shN * TN;
  for (let q = 0; q < TN; q++) s.TH[dst + q] = s.TH[4 * TN + q];
  s.shN++;
}

function step(s) {
  s.T++;
  light(s);
  // fresh scars fade, and are gone in 44 ticks
  if (s.frc > 0) s.frc--;
  if (s.frc > 0 && (s.T & 1) === 0) {
    const FR = s.FR;
    for (let i = 0; i < N; i++) if (FR[i]) FR[i] = (FR[i] * 200) >> 8;
  }
  if (s.hit > 0) s.hit--;
  if (s.crack > 0) s.crack--;
  // the piece slides back to the middle after a snap
  if (s.mode === 1 || s.mode === 2) {
    if (s.ox < s.oxT) s.ox += 32; else if (s.ox > s.oxT) s.ox -= 32;
    if (s.oy < s.oyT) s.oy += 32; else if (s.oy > s.oyT) s.oy -= 32;
    if (Math.abs(s.ox - s.oxT) < 32) s.ox = s.oxT;
    if (Math.abs(s.oy - s.oyT) < 32) s.oy = s.oyT;
  }
  if (s.mode === 0) {
    // a new nodule comes in from the right
    s.ox -= ((s.ox * 50) >> 8) + 40;
    if (s.ox <= 0) { s.ox = 0; s.mode = 1; s.ph = 0; s.gap = 10; }
    toolTo(s, (70 << 8), (110 << 8), 40);
  } else if (s.mode === 1) {
    work(s);
  } else if (s.mode === 2) {
    // lifted up to the eye and turned in the light, then put away
    s.rest--;
    s.zm += (320 - s.zm) >> 3;
    toolTo(s, (72 << 8), (118 << 8), 20);
    if (s.rest <= 0) retire(s);
  }
  // the last piece shrinks down into its place in the row
  if (s.shk > 0) {
    s.shk++;
    if (s.shk > 16) { shelve(s); s.shk = 0; }
  }
  if (s.shS > 0) s.shS -= 1;
  flakesStep(s);
  dustStep(s);
  pileStep(s);
}

function turning(s) {
  s.flip++;
  if (s.flip === (FLIPN >> 1) + 1) {
    turnOver(s);
    s.oxT = -s.oxT; s.ox = -s.ox;
  }
  if (s.flip > FLIPN) s.flip = 0;
}

// The piece is done: lifted ten LEDs and brought to the middle, but kept on the panel once it is
// held near the eye and a quarter bigger.
function lift(s) {
  const cur = (s.my >> 8) + (s.oy >> 8) + (hold(s, 1) >> 8);
  const zh = ((((s.y1 - s.y0) >> 1) + 1) * 320) >> 8;
  let c = cur - 10;
  if (c < 2 + zh) c = 2 + zh;
  if (c > 99 - zh) c = 99 - zh;
  if (2 + zh > 99 - zh) c = 50;
  s.oyT += (c - cur) << 8;
  s.oxT -= s.hx0;
}

function work(s) {
  if (s.flip) { turning(s); toolTo(s, s.tx0, s.ty0 + (2 << 8), 30); return; }
  // ph: 0 plan, 1 to the rest point, 2 abrade, 3 swing, 4 recoil, 5 wait
  if (s.ph === 0) {
    plan(s);
    if (s.pp === 3) { s.mode = 2; s.rest = 96; lift(s); return; }
    if (s.pp === 2) { s.flip = 1; s.ns = 0; return; }
    if (s.pp === 0) { s.gap = 2; s.ph = 5; return; }
    restPoint(s);
    s.ph = 1; s.pt0 = s.prs ? 4 : 7;
    s.abr = (!s.prs && s.ns === 0 && rn(s, 3) === 0) ? 12 : 0;
  }
  if (s.ph === 1) {
    toolTo(s, s.tx0, s.ty0, 70);
    if (--s.pt0 <= 0) { s.ph = s.abr ? 2 : 3; s.pt0 = s.prs ? 6 : 4; }
  } else if (s.ph === 2) {
    // a few rubs along the rim to strengthen the platform
    const k = s.abr;
    const near = 900;
    const wob = (k & 2) ? 380 : -380;
    const x = s.ppx - ((s.pdx * near) >> 14) + ((-s.pdy * wob) >> 14);
    const y = s.ppy - ((s.pdy * near) >> 14) + ((s.pdx * wob) >> 14);
    toolTo(s, x, y, 150);
    if ((k & 3) === 0) addDust(s, s.ppx, s.ppy, 1);
    if (--s.abr <= 0) { s.ph = 3; s.pt0 = 4; }
  } else if (s.ph === 3) {
    // the swing: in to the platform, faster as it goes
    const reach = s.prs ? 120 : 220;
    const cx = s.ppx - ((s.pdx * reach) >> 14);
    const cy = s.ppy - ((s.pdy * reach) >> 14);
    toolTo(s, cx, cy, s.prs ? 90 : 120 + (4 - s.pt0) * 30);
    if (--s.pt0 <= 0) {
      s.tx = cx; s.ty = cy;
      strike(s, false);
      s.ns++;
      s.ph = 4; s.pt0 = s.prs ? 3 : 5;
    }
  } else if (s.ph === 4) {
    toolTo(s, s.tx0, s.ty0, 60);
    if (--s.pt0 <= 0) {
      s.ph = 5;
      if (s.prs) s.gap = 3 + rn(s, 3);
      else if (s.ns >= 2 + rn(s, 4)) { s.gap = 16 + rn(s, 20); s.ns = 0; }
      else s.gap = 4 + rn(s, 8);
    }
  } else if (s.ph === 5) {
    if (--s.gap <= 0) s.ph = 0;
  }
}

function flakesStep(s) {
  let k = 0;
  while (k < s.nf) {
    s.fx[k] += s.fvx[k];
    s.fy[k] += s.fvy[k];
    s.fvy[k] += 18;
    s.fsp[k] = (s.fsp[k] + s.fsv[k]) & 1023;
    s.fan[k] = (s.fan[k] + s.fav[k]) & 1023;
    const x = s.fx[k] >> 8, y = s.fy[k] >> 8;
    let gone = x < -4 || x > W + 3 || y > H + 4;
    if (!gone && x >= 0 && x < W && y >= H - 1 - (s.PH[x] >> 8) && s.fvy[k] > 0) {
      land(s, s.fx[k], s.frd[k], s.fcl[k], SIN[(s.fsp[k] + 256) & 1023] >= 0 ? 0 : 1, s.fan[k]);
      gone = true;
    }
    if (gone) {
      const j = --s.nf;
      s.fx[k] = s.fx[j]; s.fy[k] = s.fy[j]; s.fvx[k] = s.fvx[j]; s.fvy[k] = s.fvy[j];
      s.frd[k] = s.frd[j]; s.fsp[k] = s.fsp[j]; s.fsv[k] = s.fsv[j]; s.fcl[k] = s.fcl[j];
      s.fan[k] = s.fan[j]; s.fav[k] = s.fav[j];
    } else k++;
  }
}

// a flake comes to rest on the pile, lying nearly flat on whatever is under it
function land(s, xq, rd, cl, face, ang) {
  if (s.sweep) return;
  if (s.npl >= MAXP) { s.sweep = 1; return; }
  let a = (rd * 3) >> 2;
  if (a > 1400) a = 1400;
  if (a < 220) a = 220;
  const b = (a * 100) >> 8;
  let d = ang & 511;
  if (d >= 256) d -= 512;
  d = (d * 50) >> 8;
  const x = xq >> 8, ra = (a >> 8) + 1;
  const PH = s.PH;
  let top = 0;
  for (let c = x - ra; c <= x + ra; c++) if (c >= 0 && c < W && PH[c] > top) top = PH[c];
  const k = s.npl++;
  s.plx[k] = xq; s.ply[k] = (H << 8) - top - b + 40;
  s.pla[k] = a; s.plb[k] = b; s.pln[k] = d & 1023; s.plc[k] = cl; s.plf[k] = face; s.plg[k] = rn(s, 256);
  for (let c = x - ra; c <= x + ra; c++) {
    if (c < 0 || c >= W) continue;
    const q = c < x ? x - c : c - x;
    const h = top + ((b * (400 - ((q * 256) / ra | 0))) >> 8);
    if (h > PH[c]) PH[c] = h;
  }
  // settle: no step steeper than a LED and a half
  for (let pass = 0; pass < 2; pass++) {
    for (let c = 0; c < W - 1; c++) {
      const e = PH[c] - PH[c + 1];
      if (e > 400) { PH[c] -= 100; PH[c + 1] += 100; }
      else if (e < -400) { PH[c] += 100; PH[c + 1] -= 100; }
    }
  }
  let mx = 0;
  for (let c = 0; c < W; c++) if (PH[c] > mx) mx = PH[c];
  if (mx > (15 << 8)) s.sweep = 1;
}

function dustStep(s) {
  let k = 0;
  while (k < s.nd) {
    s.dx[k] += s.dvx[k];
    s.dy[k] += 10;
    s.dvx[k] = (s.dvx[k] * 230) >> 8;
    if (--s.dl[k] <= 0) {
      const j = --s.nd;
      s.dx[k] = s.dx[j]; s.dy[k] = s.dy[j]; s.dvx[k] = s.dvx[j]; s.dl[k] = s.dl[j];
    } else k++;
  }
}

function pileStep(s) {
  if (!s.sweep) return;
  // a hand brushes the pile off to the left
  s.sweep += 1 + (s.sweep >> 3);
  if (s.sweep > 80) {
    s.sweep = 0;
    s.npl = 0;
    s.PH.fill(0);
  }
}

// ---------------------------------------------------------------- start

function first(s) {
  s.seed = rnd32() >>> 0;
  s.rs = (s.seed | 1) >>> 0;
  makeNodule(s);
  light(s);
  // the opening: the piece is already part worked, and a few flakes lie below
  const goal = ([4, 18, 9, 6, 12][s.mth] * (256 + ((s.th * 100) >> 8))) >> 8;
  let guard = 0;
  while (s.cnt < goal && guard < 200) {
    guard++;
    plan(s);
    if (s.pp === 3) break;
    if (s.pp === 2) { turnOver(s); continue; }
    if (s.pp === 0) continue;
    strike(s, true);
  }
  for (let i = 0; i < N; i++) s.FR[i] = 0;
  for (let k = 0; k < 16; k++) land(s, (4 + rn(s, 56)) << 8, 500 + rn(s, 1100), k % 4 === 0 ? 6 : s.kind + 1, rn(s, 2), rn(s, 1024));
  s.sweep = 0;
  s.mode = 1; s.ph = 0; s.gap = 12; s.ns = 0;
  s.tx = (70 << 8); s.ty = (100 << 8);
  survey(s);
  s.ready = true;
}

export function setup(params) {
  params.s = newState();
}

export function update(dt, input, params) {
  if (!params.s) params.s = newState();
  const s = params.s;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  setKnobs(s, kv);
  if (!s.ready) first(s);
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK_US) {
    s.acc -= TICK_US;
    step(s);
  }
}

// ---------------------------------------------------------------- drawing

function put(out, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const q = (y * W + x) * 3;
  out[q] += r; out[q + 1] += g; out[q + 2] += b;
}

const COL = new Int32Array(W), ROW = new Int32Array(H);
// a / b rounded down, for b > 0
function fdiv(a, b) {
  return a >= 0 ? (a / b) | 0 : -((((-a) + b - 1) / b) | 0);
}

// where the holding hand has wandered to, Q8 LED: each piece is held a little differently, and
// the hand drifts seven LEDs either way over 33 s, eight up and down over 50 s
function hold(s, axis) {
  if (axis === 0) return s.hx0 + ((SIN[((s.T * 33) >> 5) & 1023] * 7) >> 6);
  return s.hy0 + ((SIN[((s.T * 11) >> 4) & 1023] * 8) >> 6);
}

// the colour of the stone at LED i, lit, into SR, SG, SB; sc squeezes the slope across while it turns
let SR = 0, SG = 0, SB = 0, SK = KIND[0], SGL = 0, SMO = 0, SFL = 0;
// rows a to b of the stone have changed
function dirty(s, a, b) {
  if (a < s.ld0) s.ld0 = a;
  if (b > s.ld1) s.ld1 = b;
}
// the slopes of the rows that changed, and the rows either side of them
function slopes(s) {
  if (s.ld1 < s.ld0) return;
  const F = s.F, B = s.B, GX = s.GX, GY = s.GY;
  const a = s.ld0 - 1 < 1 ? 1 : s.ld0 - 1, b = s.ld1 + 1 > H - 2 ? H - 2 : s.ld1 + 1;
  for (let y = a; y <= b; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      let gx = (F[i + 1] - F[i - 1]) >> 4;
      let gy = (F[i + W] - F[i - W]) >> 4;
      // the rim falls away steeply
      if (F[i + 1] - B[i + 1] <= TMIN || F[i - 1] - B[i - 1] <= TMIN) gx = gx * 2;
      if (F[i + W] - B[i + W] <= TMIN || F[i - W] - B[i - W] <= TMIN) gy = gy * 2;
      GX[i] = gx < -128 ? -128 : gx > 127 ? 127 : gx;
      GY[i] = gy < -128 ? -128 : gy > 127 ? 127 : gy;
    }
  }
  s.ld0 = H; s.ld1 = -1;
}
function shadeSet(s) {
  slopes(s);
  SK = KIND[s.kind];
  SFL = s.fl;
  // coarse chert is dull, fine flint is glassy
  SGL = (SK[12] * (SFL < 0 ? 256 - SFL : 256 - ((SFL * 200) >> 8))) >> 8;
  SMO = SFL > 0 ? SFL : 0;
}
function shade(s, i, sc) {
  const F = s.F, B = s.B, K = SK, fl = SFL, mott = SMO;
  const f = F[i];
  const T = f - B[i];
  let gx = s.GX[i], gy = s.GY[i];
  if (sc !== 256) gx = (gx * 256) / sc | 0;
  gx = gx < -16 ? -16 : gx > 15 ? 15 : gx;
  gy = gy < -16 ? -16 : gy > 15 ? 15 : gy;
  const li = (gy + 16) * 32 + gx + 16;
  const dif = s.LD[li];
  let spe = s.LS[li];
  let r, g, b;
  const nz = s.NZ[i];
  if (f > s.FC[i]) {
    // cortex: chalky and rough, stained a little differently on every nodule
    const sp = 200 + ((((nz & 63) - 32) * (288 + fl)) >> 8);
    const lv = 70 + ((dif * 186) >> 8);
    const ct = s.ct;
    let c0 = K[9] + (((172 - K[9]) * ct) >> 8), c1 = K[10] + (((140 - K[10]) * ct) >> 8), c2 = K[11] + (((104 - K[11]) * ct) >> 8);
    const x = i & (W - 1), y = i >> 6;
    let st = ((SIN[(x * 37 + y * 21 + s.sp1) & 1023] + SIN[(y * 29 - x * 17 + s.sp2) & 1023]) >> 8) + s.sbi;
    st = st < 0 ? 0 : st > 80 ? 160 : st * 2;
    if (st) {
      const P = STAIN[s.stk];
      c0 += ((P[0] - c0) * st) >> 8; c1 += ((P[1] - c1) * st) >> 8; c2 += ((P[2] - c2) * st) >> 8;
    }
    r = (c0 * lv * sp) >> 16; g = (c1 * lv * sp) >> 16; b = (c2 * lv * sp) >> 16;
    spe = spe >> 3;
  } else {
    // flint: the band it was cut to, mottled where the stone is poor
    const depth = s.FC[i] - f;
    const bi = ((depth >> 3) + s.BN[i]) & 63;
    const bw = bi < 32 ? bi * 8 : (63 - bi) * 8;     // 0..248
    let br = K[0] + (((K[3] - K[0]) * bw) >> 8);
    let bg = K[1] + (((K[4] - K[1]) * bw) >> 8);
    let bb = K[2] + (((K[5] - K[2]) * bw) >> 8);
    if (mott) {
      // a poor stone: grey-brown and grainy, with pockets of chalk in it
      const c0 = 164 + (((196 - 164) * bw) >> 8), c1 = 156 + (((186 - 156) * bw) >> 8), c2 = 140 + (((168 - 140) * bw) >> 8);
      br += ((c0 - br) * mott) >> 8; bg += ((c1 - bg) * mott) >> 8; bb += ((c2 - bb) * mott) >> 8;
      const m = ((nz >> 3) - 16) * mott;
      br += m >> 8; bg += m >> 8; bb += m >> 8;
      const inc = (s.IN[i] * mott) >> 8;
      if (inc) { br += ((K[9] - br) * inc) >> 8; bg += ((K[10] - bg) * inc) >> 8; bb += ((K[11] - bb) * inc) >> 8; }
    }
    const lv = 96 + ((dif * 160) >> 8);
    r = (br * lv) >> 8; g = (bg * lv) >> 8; b = (bb * lv) >> 8;
    spe = (spe * SGL) >> 9;
    // a wide glint on a whole facet is dimmer than a sharp one on a ridge
    if (spe > 72) spe = 72 + ((spe - 72) >> 2);
    // the light from behind where the stone is thin
    const ti = T >> 4;
    let tr = TRT[ti > 63 ? 63 : ti];
    if (fl < 0) tr = (tr * (256 - fl)) >> 8;
    else tr = (tr * (256 - (fl >> 1))) >> 8;
    r += (K[6] * tr) >> 8; g += (K[7] * tr) >> 8; b += (K[8] * tr) >> 8;
  }
  const bz = s.BR[i];
  if (bz) { r += (bz * 150) >> 8; g += (bz * 146) >> 8; b += (bz * 136) >> 8; }
  r += spe; g += (spe * 250) >> 8; b += (spe * 236) >> 8;
  const fr = s.FR[i];
  if (fr) { r += fr >> 1; g += fr >> 1; b += (fr * 115) >> 8; }
  if (sc !== 256) { r = (r * (100 + (sc >> 1))) >> 8; g = (g * (100 + (sc >> 1))) >> 8; b = (b * (100 + (sc >> 1))) >> 8; }
  SR = r; SG = g; SB = b;
}

// The finished piece a third the size, for the row along the bottom: each LED of the picture is
// the mean of three by three LEDs of the stone, and how many of them were stone.
function bake(s, slot) {
  shadeSet(s);
  const cx = s.mx >> 8, cy = s.my >> 8;
  const base = slot * TN;
  for (let v = 0; v < THH; v++) {
    for (let u = 0; u < TW; u++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = 0; j < 3; j++) {
        for (let k = 0; k < 3; k++) {
          const y = cy + (v - 14) * 3 + j - 1, x = cx + (u - 7) * 3 + k - 1;
          if (x < 1 || x > W - 2 || y < 1 || y > H - 2) continue;
          const i = y * W + x;
          if (s.F[i] - s.B[i] <= TMIN) continue;
          shade(s, i, 256);
          r += SR; g += SG; b += SB; n++;
        }
      }
      const q = base + (v * TW + u) * 4;
      r = (r / 9) | 0; g = (g / 9) | 0; b = (b / 9) | 0;
      s.TH[q] = r > 255 ? 255 : r; s.TH[q + 1] = g > 255 ? 255 : g; s.TH[q + 2] = b > 255 ? 255 : b; s.TH[q + 3] = n;
    }
  }
}

// a soft round thing, radius rd Q8, at (x, y) Q8
function blob(out, x, y, rd, r, g, b) {
  const R = (rd >> 8) + 1;
  const cx = x >> 8, cy = y >> 8;
  for (let j = -R; j <= R; j++) {
    for (let k = -R; k <= R; k++) {
      const dx = ((cx + k) << 8) + 128 - x, dy = ((cy + j) << 8) + 128 - y;
      const d = isqrt(dx * dx + dy * dy);
      let c = rd + 128 - d;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      put(out, cx + k, cy + j, (r * c) >> 8, (g * c) >> 8, (b * c) >> 8);
    }
  }
}

// a thin flake seen at an angle: an ellipse, half length a and half width b in Q8, turned by ang
function shard(out, x, y, a, b, ang, r, g, bl) {
  if (b < 90) b = 90;
  const R = (a >> 8) + 1;
  const cx = x >> 8, cy = y >> 8;
  const c = SIN[(ang + 256) & 1023], sn = SIN[ang & 1023];
  const ia = ((256 << 8) / a) | 0, ib = ((256 << 8) / b) | 0;
  for (let j = -R; j <= R; j++) {
    for (let q = -R; q <= R; q++) {
      const dx = ((cx + q) << 8) + 128 - x, dy = ((cy + j) << 8) + 128 - y;
      const u = (dx * c + dy * sn) >> 14, v = (dy * c - dx * sn) >> 14;
      const uu = (u * ia) >> 8, vv = (v * ib) >> 8;
      const d = ((uu * uu) >> 8) + ((vv * vv) >> 8);
      if (d >= 256) continue;
      const e = d > 160 ? (256 - d) * 2 + 64 : 256;
      // a little light along the middle of it
      const hl = 200 + ((256 - (vv < 0 ? -vv : vv)) >> 2);
      const px = cx + q, py = cy + j;
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      const o = (py * W + px) * 3;
      out[o] += ((((r * hl) >> 8) - out[o]) * e) >> 8;
      out[o + 1] += ((((g * hl) >> 8) - out[o + 1]) * e) >> 8;
      out[o + 2] += ((((bl * hl) >> 8) - out[o + 2]) * e) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.s;
  if (!s || !s.ready) return;
  if (!s.out) s.out = new Int32Array(N * 3);
  const out = s.out;
  out.fill(0);
  const F = s.F, B = s.B;
  shadeSet(s);
  // turning over squeezes the piece across
  let sc = 256;
  if (s.flip) {
    const ang = (s.flip * 512) / FLIPN | 0;
    sc = SIN[(ang + 256) & 1023] >> 6;
    if (sc < 0) sc = -sc;
    // never quite edge on: a turned piece still shows its thickness
    if (sc < 160) sc = 160;
  }
  // the hand that holds the piece drifts about while it works
  const ox = (s.ox + hold(s, 0)) >> 8, oy = (s.oy + hold(s, 1)) >> 8;
  // which column and row of the stone each LED shows, turned and drawn near about the middle
  // of the piece
  const zm = s.zm, zcx = s.mx >> 8, zcy = s.my >> 8;
  for (let x = 0; x < W; x++) COL[x] = zcx + fdiv(((x - zcx - ox) << 8) + 128, (sc * zm) >> 8);
  for (let y = 0; y < H; y++) ROW[y] = zcy + fdiv(((y - zcy - oy) << 8) + 128, zm);
  // only the columns and rows that show the box the nodule started in
  const bx0 = s.bx0 < 1 ? 1 : s.bx0, bx1 = s.bx1 > W - 2 ? W - 2 : s.bx1;
  const by0 = s.by0 < 1 ? 1 : s.by0, by1 = s.by1 > H - 2 ? H - 2 : s.by1;
  let xa = 0, xb = W - 1;
  while (xa < W && COL[xa] < bx0) xa++;
  while (xb >= 0 && COL[xb] > bx1) xb--;
  for (let y = 0; y < H; y++) {
    const yy = ROW[y];
    if (yy < by0 || yy > by1) continue;
    for (let x = xa; x <= xb; x++) {
      const i = yy * W + COL[x];
      if (F[i] - B[i] <= TMIN) continue;
      shade(s, i, sc);
      const q = (y * W + x) * 3;
      out[q] = SR; out[q + 1] = SG; out[q + 2] = SB;
    }
  }
  // the crack of a snap
  if (s.crack > 0) {
    const e = s.crack * 30;
    for (let x = 0; x < W; x++) {
      const y = s.cy0 + (((x - (s.mx >> 8)) * s.csl) >> 8) + oy;
      const sx = x + ox;
      if (sx < 0 || sx >= W || y < 0 || y >= H) continue;
      const yy = y - oy;
      if (yy < 1 || yy > H - 2) continue;
      if (F[yy * W + x] - B[yy * W + x] <= TMIN && F[(yy + 1) * W + x] - B[(yy + 1) * W + x] <= TMIN && F[(yy - 1) * W + x] - B[(yy - 1) * W + x] <= TMIN) continue;
      put(out, sx, y, e, e, (e * 220) >> 8);
    }
  }
  // the pile: each flake shows the face it landed on, and glints when the light comes round to it
  const sw = s.sweep << 8;
  const lph = (s.T >> 2) & 255;
  for (let k = 0; k < s.npl; k++) {
    const kk = KIND[s.plc[k] === 6 ? s.kind : s.plc[k] - 1];
    let r, g, b;
    if (s.plf[k] === 0) {
      if (s.plc[k] === 6) { r = kk[9]; g = kk[10]; b = kk[11]; }
      else { r = kk[3]; g = kk[4]; b = kk[5]; }
    } else { r = (kk[0] + kk[6]) >> 1; g = (kk[1] + kk[7]) >> 1; b = (kk[2] + kk[8]) >> 1; }
    let lv = 120 + ((s.plg[k] & 63) >> 1);
    const da = (s.plg[k] - lph) & 255;
    if (da < 8 || da > 248) lv += 110;
    shard(out, s.plx[k] - sw, s.ply[k], s.pla[k], s.plb[k], s.pln[k], (r * lv) >> 8, (g * lv) >> 8, (b * lv) >> 8);
  }
  // the row of finished pieces, standing on the pile
  for (let k = 0; k < s.shN; k++) {
    const x0 = 1 + k * 16 + s.shS;
    const base = k * TN;
    for (let v = 0; v < THH; v++) {
      const y = H - THH + v;
      for (let u = 0; u < TW; u++) {
        const x = x0 + u;
        if (x >= W) continue;
        const q = base + (v * TW + u) * 4;
        const n = s.TH[q + 3];
        if (!n) continue;
        const a = (n * 256) / 9 | 0;
        const o = (y * W + x) * 3;
        out[o] = ((out[o] * (256 - a)) >> 8) + s.TH[q];
        out[o + 1] = ((out[o + 1] * (256 - a)) >> 8) + s.TH[q + 1];
        out[o + 2] = ((out[o + 2] * (256 - a)) >> 8) + s.TH[q + 2];
      }
    }
  }
  // the last piece on its way down into the row: the screen point (pcx, pcy) shows the point
  // (smx, smy) of its picture, at z screen LEDs to the picture's LED (Q8)
  if (s.shk > 0) {
    const k = s.shk - 1;
    const z = s.szm - (((s.szm - 85) * k) >> 4);
    const tx = 1 + s.shN * 16 + s.shS + 7, ty = H - THH + 14;
    const x0 = s.sox, y0 = s.soy;
    const px = x0 + (((tx - x0) * k) >> 4), py = y0 + (((ty - y0) * k) >> 4);
    for (let x = 0; x < W; x++) COL[x] = s.smx + fdiv(((x - px) << 8) + 128, z);
    for (let y = 0; y < H; y++) ROW[y] = s.smy + fdiv(((y - py) << 8) + 128, z);
    const SN = s.SN;
    for (let y = 0; y < H; y++) {
      const yy = ROW[y];
      if (yy < 1 || yy > H - 2) continue;
      for (let x = 0; x < W; x++) {
        const sx = COL[x];
        if (sx < 1 || sx > W - 2) continue;
        const i = (yy * W + sx) * 3;
        if (!SN[i]) continue;
        const q = (y * W + x) * 3;
        out[q] = SN[i]; out[q + 1] = SN[i + 1]; out[q + 2] = SN[i + 2];
      }
    }
  }
  // flakes and fragments in the air, tumbling: the outer face with its cortex or old scars, then
  // the inner face, glassy, with the light through it
  for (let k = 0; k < s.nf; k++) {
    const cl = s.fcl[k];
    const c = SIN[(s.fsp[k] + 256) & 1023];
    const kk = KIND[cl === 6 ? s.kind : cl - 1];
    let r, g, b;
    if (c >= 0) {
      if (cl === 6) { r = kk[9]; g = kk[10]; b = kk[11]; }
      else { r = kk[3]; g = kk[4]; b = kk[5]; }
    } else { r = (kk[0] + kk[6]) >> 1; g = (kk[1] + kk[7]) >> 1; b = (kk[2] + kk[8]) >> 1; }
    const ac = c < 0 ? -c : c;
    const lv = 110 + ((ac * 146) >> 14);
    const a = s.frd[k];
    const bw = (a * (30 + ((ac * 110) >> 14))) >> 8;
    shard(out, s.fx[k] + (ox << 8), s.fy[k] + (oy << 8), a, bw, s.fan[k], (r * lv) >> 8, (g * lv) >> 8, (b * lv) >> 8);
  }
  // dust
  for (let k = 0; k < s.nd; k++) {
    const e = s.dl[k] > 30 ? 60 : s.dl[k] * 2;
    blob(out, s.dx[k] + (ox << 8), s.dy[k] + (oy << 8), 150, e, e, (e * 230) >> 8);
  }
  // the spark of the blow
  if (s.hit > 0) {
    const e = s.hit * 60;
    blob(out, s.hx + (ox << 8), s.hy + (oy << 8), 160 + s.hit * 40, e, (e * 236) >> 8, (e * 190) >> 8);
  }
  drawTool(s, out, ox, oy);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      const r = out[q], g = out[q + 1], b = out[q + 2];
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}

// the hammerstone, the antler billet or the pressure flaker, lying along the line of the blow
function drawTool(s, out, ox, oy) {
  const soft = s.hb > 0;
  const prs = s.prs;
  const tx = s.tx + (ox << 8), ty = s.ty + (oy << 8);
  let dx = s.pdx, dy = s.pdy;
  // half length along the blow, half width across, Q8
  let a, bw;
  if (prs) { a = 2600; bw = 380; }
  else if (soft) { a = 2800; bw = 620; }
  else { a = 1500; bw = 1150; }
  const R = (a >> 8) + 2;
  const cx = tx - ((dx * a) >> 14), cy = ty - ((dy * a) >> 14);
  const x0 = (cx >> 8) - R, y0 = (cy >> 8) - R;
  const ia = ((256 << 8) / a) | 0, ib = ((256 << 8) / bw) | 0;
  for (let y = y0; y <= y0 + 2 * R; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = x0; x <= x0 + 2 * R; x++) {
      if (x < 0 || x >= W) continue;
      const rx = (x << 8) + 128 - cx, ry = (y << 8) + 128 - cy;
      const u = (rx * dx + ry * dy) >> 14;
      const v = (rx * -dy + ry * dx) >> 14;
      let uu = (u * ia) >> 8, vv = (v * ib) >> 8;
      // the antler narrows toward its working tip
      if ((soft || prs) && u > 0) vv = (vv * (256 + ((u * 300) / a | 0))) >> 8;
      const r2 = ((uu * uu) >> 8) + ((vv * vv) >> 8);
      if (r2 >= 256) continue;
      const z = SQ1[r2];
      // lit from the upper left like the stone
      const lit = 80 + ((z * 100 - ((vv * dx) >> 14) * 40 - ((uu * dy) >> 14) * 40) >> 8);
      let r, g, b;
      if (soft || prs) { r = 214; g = 198; b = 164; if (u > (a >> 1)) { r = 170; g = 150; b = 118; } }
      else { r = 150; g = 140; b = 124; const sp = hash(x * 7 + ((u >> 8) * 31), (v >> 8) + 99) & 31; r += sp - 16; g += sp - 16; b += sp - 16; }
      const edge = r2 > 200 ? (256 - r2) * 4 : 224;
      const lv = (lit * edge) >> 8;
      const q = (y * W + x) * 3;
      out[q] = (r * lv) >> 8; out[q + 1] = (g * lv) >> 8; out[q + 2] = (b * lv) >> 8;
    }
  }
}
