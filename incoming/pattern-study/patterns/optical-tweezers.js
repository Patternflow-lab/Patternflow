// ===== Patternflow pattern =====
// Title:   Optical Tweezers
// Family:  tweezers
// Idea:    A dark microscope field of fluorescent beads in water diffuses in Brownian motion while an array of laser traps, white-hot crosses with blue halos, catches the beads that wander in, holds each one near its focus, and carries them as the array turns, drifts and reshapes from ring to hexagon to spiral.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: optical tweezers (Arthur Ashkin, first trapped particles 1970, Nobel prize 2018, years from memory) and holographic trap arrays; the bead and trap simulation and the drawing original, pattern round 348
// Round:   348
// ===============================
// @matrix 64x128
// @knobs Traps=8..24, Stiffness=0.5..6.5, Swirl=-1..1, Reshape=0..1
//
// Knob 1: Traps. How many of the 24 trap slots are on, 8 at the opening (the minimum) up to 24. The slots fill in at 3 a second, the new trap fading up in place, and the count shapes the formation: a ring takes 18 on its outer circle and then an inner ring, a patch of the hexagonal lattice grows outward from its centre, rows of 6 stack up, a spiral lengthens, a double ring splits its count between two circles. Spacing closes from 14 LEDs at 8 traps to 9 at 18. There are 28 beads, so at 24 traps all but about 4 are held and the field is mostly the formation.
// Knob 2: Stiffness. How hard a trap pulls against the thermal kicks, 0.5 to 6.5 (a spring rate of 0.4 a second up to 68), 2 at the opening (6.4 a second). A held bead wanders about its focus by 2.3 LEDs rms at 0.5, 1.0 at the opening and 0.45 from 5 up, and its trap keeps it for a median 1.4 s at 0.5, 2.5 s at 1, about 15 s at 2 and 30 s or more above, so low values give fuzzy beads that slip away and are caught again, and high values give beads that sit still and snap in from 13 LEDs away.
// Knob 3: Swirl. How fast the whole formation turns about its centre, anti-clockwise at -1 and clockwise at 1, still at 0 (the opening), where it only sways about 20 degrees either way. A full turn takes 2.2 s at the ends and 4.5 s at plus or minus 0.5, so at 0.5 the beads trail about 4 LEDs behind their traps. At 1 the traps run at 50 to 105 LEDs a second and a bead at the opening stiffness is dropped once it lags 6 LEDs: about 7 of 12 stay held, and the rest are strung along the ring's path and picked up again by the next trap round. At Stiffness 3 about 10 of 12 stay held, and from 4 up the traps keep nearly all of them even at 1.
// Knob 4: Reshape. How often the formation glides to another of the five, and how fast it goes. A wait is between 0.55 and 1.45 times 111 s at the opening 0.06 (142 s at 0, 11 s at 0.5, 3 s at 0.75, 2.5 s at 1), and the glide takes 4 s at 0 and 1.5 s at 1. The first change comes sooner whatever the knob says, between 6 and 14 s in, so the opening shows one. Turning the knob up shortens a wait already running. At 1 the glide is fast enough that beads on the outer traps are left behind unless Stiffness is high.
//
// The picture. A near-black blue field with a faint round vignette and 18 static soft blobs of laser speckle. 28 beads in cyan, green, magenta and amber in three sizes, 5, 6.5 and 8 LEDs across (3 of 8 small, 3 of 8 middle, 2 of 8 large), each a disc with a bright rim, a white-hot centre and, outside it, two dim diffraction rings 2 LEDs wide. A held bead is brighter, and a bead flashes white for 0.4 s when a trap takes it or loses it (at most once in 1.5 s). A loose bead that moves fast drags a fading trail of four dots. Each trap is a white cross 2 LEDs thick whose arms fade out about 7 LEDs from the focus, over a blue halo 5 LEDs across and a broader dim cone of glow 19 LEDs across.
//
// The simulation. Overdamped Langevin steps, 60 a second, in integers at 1/256 LED. Each bead moves a step toward its trap, linear to 4.5 LEDs out and then fading to nothing at 13.5, and takes a thermal kick that is four random bytes summed on each axis (diffusion 5 LED squared a second). Small beads diffuse and respond 1.3 times as fast as middle ones and large ones 0.8 times. A trap holds only the nearest bead within 13.5 LEDs, so a full trap leaves the others alone. Beads push each other apart and the walls reflect. The water drifts at up to 1.2 LEDs a second in three stream modes (61, 47 and 73 s) that fade in and out and turn over, so loose beads circulate to every corner. About one bead in 1.6 s gets a knock of 5 to 13 LEDs in a random direction. The trap positions are 24 slots of a formation (ring, hexagonal patch, rows, spiral, double ring) evaluated every step and glided to the next formation slot by slot on curved paths, while the whole is turned by Swirl, swayed a little, stretched 1.45 times along the panel and carried across the field on four incommensurate clocks (29, 41, 53 and 89 s), so it never returns to the same picture.
//
// The device twin, optical-tweezers.h, draws the same frames: the sine is a table built by an integer series, every random number is one 32-bit draw, the sprites are tables built at load and the field is one byte a LED.

const W = 64;
const H = 128;
const M = 28; // beads
const NT = 24; // trap slots
const STEP_US = 16666;
const XMAX = W * 256;
const YMAX = H * 256;
const RL = 1152; // a trap is linear to 4.5 LEDs
const CAP = 3456; // and reaches 13.5
const CAP2 = CAP * CAP;
const KICKP = 48; // knocks, of 4096 a step
const FLOW = 21; // the drift of the water: 1.2 LEDs a second at its strongest

const RADQ = [640, 832, 1024]; // bead radius, Q8
const MU = [333, 256, 208]; // mobility of the three sizes, Q8
const SIGK = [825, 724, 652]; // thermal kick, summed bytes to Q8 LED, over 1024
// bead sprite tables: three sizes and the trail dot
const PRAD = [8.3, 9.05, 9.8, 2.8];
const BR = [2.5, 3.25, 4.0, 0];
const LEN = PRAD.map((p) => Math.floor(p * p * 16) + 1);
const OFF = [0, LEN[0], LEN[0] + LEN[1], LEN[0] + LEN[1] + LEN[2]];
const R16 = PRAD.map((p) => Math.ceil(p * 16));
const BA = new Uint8Array(OFF[3] + LEN[3]); // how much of the bead's colour is there
const BK = new Uint8Array(OFF[3] + LEN[3]); // how bright that colour is
const BW = new Uint8Array(OFF[3] + LEN[3]); // white added on top
const COLS = [
  [20, 225, 255],
  [70, 255, 80],
  [255, 40, 205],
  [255, 165, 18],
];

const ONE = 16777216;
const mulq = (a, b) => Math.floor((a * b) / ONE);
const QS = new Int16Array(1025); // one quadrant of a sine, Q14, 1024 steps
{
  // an integer series: x - x^3/6 + ..., x in Q24 over a quadrant
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353589) / 1024);
    const x2 = mulq(x, x);
    let t = ONE;
    t = ONE - Math.floor(mulq(x2, t) / 110);
    t = ONE - Math.floor(mulq(x2, t) / 72);
    t = ONE - Math.floor(mulq(x2, t) / 42);
    t = ONE - Math.floor(mulq(x2, t) / 20);
    t = ONE - Math.floor(mulq(x2, t) / 6);
    QS[i] = (mulq(x, t) + 512) >> 10;
  }
}
// sine of i, 4096 steps a turn
const sinI = (i) => {
  i &= 4095;
  const neg = i >= 2048;
  let q = neg ? i - 2048 : i;
  if (q > 1024) q = 2048 - q;
  return neg ? -QS[q] : QS[q];
};
const SIN = (a) => sinI(a >> 4); // a in Q16 turns
const COS = (a) => sinI((a >> 4) + 1024);
const isqrt = (n) => Math.floor(Math.sqrt(n));

// hexagonal lattice in units of the spacing, nearest the centre first
const HX = new Int32Array(NT);
const HY = new Int32Array(NT);
{
  const pts = [];
  for (let b = -5; b <= 5; b++)
    for (let a = -5; a <= 5; a++) {
      const x = a * 256 + b * 128;
      const y = b * 222;
      pts.push([x * x + y * y, y, x]);
    }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  for (let i = 0; i < NT; i++) {
    HX[i] = pts[i][2];
    HY[i] = pts[i][1];
  }
}
// sqrt(i + 0.5) in Q8
const SQ = new Int32Array(NT);
for (let i = 0; i < NT; i++) SQ[i] = isqrt((2 * i + 1) * 32768);
const ROWI = new Uint8Array(NT);
for (let i = 0; i < NT; i++) ROWI[i] = Math.floor(i / 6);

// bead profiles: body, rim, two diffraction rings and a halo, and the white of the core and the rim
{
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let s = 0; s < 4; s++) {
    const r = BR[s];
    for (let i = 0; i < LEN[s]; i++) {
      const d = Math.sqrt((i + 0.5) / 16);
      let A, K, Wt;
      if (s < 3) {
        const a = clamp01(r + 0.5 - d);
        const rim = d / r;
        const inner = 0.74 + 0.26 * rim * rim * rim;
        const ring1 = 0.26 * Math.exp(-(((d - (r + 2.3)) / 1.05) ** 2));
        const ring2 = 0.12 * Math.exp(-(((d - (r + 4.6)) / 1.15) ** 2));
        const halo = d >= r ? 0.17 * Math.exp(-(d - r) / 1.3) : 0;
        const win = clamp01((PRAD[s] - d) / 1.4);
        const out = clamp01(ring1 + ring2 + halo) * win;
        A = a + (1 - a) * out;
        K = A > 0 ? (a * inner + (1 - a) * out) / A : 0;
        Wt = 0.5 * Math.exp(-((d / (0.4 * r)) ** 2)) + 0.26 * Math.exp(-(((d - (r - 0.5)) / 0.6) ** 2)) * a;
      } else {
        const v = clamp01(1 - d / 2.7);
        A = v * v;
        K = 1;
        Wt = 0;
      }
      BA[OFF[s] + i] = Math.floor(255 * (A > 1 ? 1 : A) + 0.5);
      BK[OFF[s] + i] = Math.floor(255 * (K > 1 ? 1 : K) + 0.5);
      BW[OFF[s] + i] = Math.floor(255 * (Wt > 1 ? 1 : Wt) + 0.5);
    }
  }
}
// trap: blue halo with a broad cone of glow, and the cross, arm length and arm thickness
const HLEN = Math.floor(9.6 * 9.6 * 16) + 1;
const HAL = new Uint8Array(HLEN);
for (let i = 0; i < HLEN; i++) {
  const d2 = (i + 0.5) / 16;
  const win = 1 - d2 / (9.6 * 9.6);
  const v = (0.46 * Math.exp(-d2 / (2 * 2.1 * 2.1)) + 0.24 * Math.exp(-d2 / (2 * 4.2 * 4.2))) * win * win;
  HAL[i] = Math.floor(255 * v + 0.5);
}
const ARM = new Uint8Array(128);
for (let i = 0; i < 128; i++) {
  const t = i / 16;
  ARM[i] = t < 1.3 ? 255 : t >= 7 ? 0 : Math.floor(255 * Math.pow(1 - (t - 1.3) / 5.7, 1.25) + 0.5);
}
const THK = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const x = i / 16 / 1.8;
  THK[i] = x >= 1 ? 0 : Math.floor(255 * (1 - x * x) * (1 - x * x) + 0.5);
}
// for each sprite and each row of it, the widest reach of the sprite, plus one, in sixteenths of a LED (0: none)
const HRAD = [133, 145, 157, 45, 154];
const HLN = [LEN[0], LEN[1], LEN[2], LEN[3], HLEN];
const HOFF = [0, 134, 280, 438, 484];
const HWT = new Uint8Array(639);
for (let p = 0; p < 5; p++)
  for (let dy = 0; dy <= HRAD[p]; dy++) {
    const v = HLN[p] * 16 - dy * dy - 1;
    HWT[HOFF[p] + dy] = v < 0 ? 0 : isqrt(v) + 1;
  }
// the field: blue-black, round vignette, soft static blobs; one number a LED, the blue, the other two follow it
const BGL = new Uint8Array(W * H);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = 2 * x + 1 - W;
      const dy = 2 * y + 1 - H;
      const v = 256 - (((dx * dx + dy * dy) * 56) >> 14);
      BGL[y * W + x] = (28 * v) >> 8;
    }
  let s = 0x2545f491;
  const lcg = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0);
  for (let k = 0; k < 18; k++) {
    const cx = 2 * ((lcg() >>> 16) % W);
    const cy = 2 * ((lcg() >>> 16) % H);
    const R = 5 + ((lcg() >>> 16) % 7);
    const amp = 24 + ((lcg() >>> 16) % 40);
    const R2 = 4 * R * R;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dx = 2 * x + 1 - cx;
        const dy = 2 * y + 1 - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        const f = Math.floor(((R2 - d2) * 256) / R2); // 0..256
        const w = (f * f * amp) >> 16;
        const p = y * W + x;
        const v = BGL[p] + w;
        BGL[p] = v > 255 ? 255 : v;
      }
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false,
    acc: 0,
    k: [0, 0, 128, 0],
    nT: 2048, nEff: 2048, kStep: 0, sw: 0,
    kA: 0, kB: 0, alpha: 0, morphing: false, hold: 0,
    th: 0, f1: 0x3c1d5e77, f2: 0x7a2b9d01, f3: 0xc4e86f13, p1: 0x13579bdf, p2: 0x2468ace0, p3: 0x0f1e2d3c, p4: 0x9abcdef0, p5: 0x55aa33cc, p6: 0x71c3e5a7,
    bx: new Int32Array(M), by: new Int32Array(M), bsz: new Uint8Array(M), bcol: new Uint8Array(M),
    held: new Uint8Array(M), flash: new Uint8Array(M), cool: new Uint8Array(M),
    trx: new Int32Array(M * 5), try_: new Int32Array(M * 5), trN: 0,
    tx: new Int32Array(NT), ty: new Int32Array(NT), tw: new Int32Array(NT),
    qa: new Int32Array(NT * 2), qb: new Int32Array(NT * 2), na: 0,
    bt: new Int8Array(M), bd: new Int32Array(M), occ: new Int8Array(NT), occD: new Int32Array(NT),
  };
}

// The slots of one formation, in LEDs from its centre (Q8), for nq traps (Q8 count).
function formation(kind, nq, out, na) {
  const cn = nq < 2048 ? 2048 : nq > 4608 ? 4608 : nq;
  const s = 3584 - ((cn - 2048) >> 1); // spacing: 14 LEDs at 8 traps down to 9 at 18
  if (kind === 0) {
    // concentric rings: up to 18 on the outer, the rest inside
    const no = nq < 4608 ? nq : 4608;
    let Ro = (((s * no) >> 8) * 10430) >> 16;
    if (Ro < 1152) Ro = 1152;
    const ni = nq > 4608 ? nq - 4608 : 256;
    let Ri = (((2304 * ni) >> 8) * 10430) >> 16;
    if (Ri < 1152) Ri = 1152;
    for (let i = 0; i < na; i++) {
      let a, R;
      if (i < 18) {
        a = Math.floor((i * 16777216) / no);
        R = Ro;
      } else {
        a = Math.floor(((2 * (i - 18) + 1) * 8388608) / ni);
        R = Ri;
      }
      out[2 * i] = (R * COS(a)) >> 14;
      out[2 * i + 1] = (R * SIN(a)) >> 14;
    }
  } else if (kind === 1) {
    for (let i = 0; i < na; i++) {
      out[2 * i] = (HX[i] * s) >> 8;
      out[2 * i + 1] = (HY[i] * s) >> 8;
    }
  } else if (kind === 2) {
    const sr = s < 2560 ? s : 2560;
    const rowsQ = Math.floor(nq / 6);
    const ry = (sr * 222) >> 8;
    for (let i = 0; i < na; i++) {
      const r = ROWI[i];
      const c = i - r * 6;
      out[2 * i] = (((c * 256 - 640) * sr) >> 8) + (r & 1 ? sr >> 2 : -(sr >> 2));
      out[2 * i + 1] = (((r * 256 - ((rowsQ - 256) >> 1)) * ry) >> 8);
    }
  } else if (kind === 3) {
    const rs = (s * 134) >> 8;
    for (let i = 0; i < na; i++) {
      const rr = (SQ[i] * rs) >> 8;
      const a = (i * 25031) & 65535;
      out[2 * i] = (rr * COS(a)) >> 14;
      out[2 * i + 1] = (rr * SIN(a)) >> 14;
    }
  } else {
    const nout = (nq + 256) >> 1;
    const nin = nq >> 1;
    let Ri = (((s * nin) >> 8) * 10430) >> 16;
    if (Ri < 1152) Ri = 1152;
    let Ro = (((s * nout) >> 8) * 10430) >> 16;
    const Rm = Ri + ((s * 230) >> 8);
    if (Ro < Rm) Ro = Rm;
    for (let i = 0; i < na; i++) {
      const k = i >> 1;
      let a, R;
      if (i & 1) {
        a = Math.floor(((2 * k + 1) * 8388608) / nin);
        R = Ri;
      } else {
        a = Math.floor((k * 16777216) / nout);
        R = Ro;
      }
      out[2 * i] = (R * COS(a)) >> 14;
      out[2 * i + 1] = (R * SIN(a)) >> 14;
    }
  }
}

function computeTraps(st) {
  const nq = st.nEff;
  const na = Math.min(NT, (nq + 255) >> 8);
  st.na = na;
  formation(st.kA, nq, st.qa, na);
  const q = st.qa;
  if (st.morphing) {
    formation(st.kB, nq, st.qb, na);
    const al = st.alpha;
    for (let i = 0; i < na; i++) {
      let e16 = ((al * 435) >> 8) - i * 1911;
      e16 = e16 < 0 ? 0 : e16 > 65536 ? 65536 : e16;
      const s8 = e16 >> 8;
      const e = (s8 * s8 * (768 - 2 * s8)) >> 16;
      const ax = q[2 * i], ay = q[2 * i + 1];
      const dx = st.qb[2 * i] - ax, dy = st.qb[2 * i + 1] - ay;
      const bump = SIN(e * 128);
      q[2 * i] = ax + ((dx * e) >> 8) + ((((-dy * bump) >> 14) * 52) >> 8);
      q[2 * i + 1] = ay + ((dy * e) >> 8) + ((((dx * bump) >> 14) * 52) >> 8);
    }
  }
  let maxR2 = 0;
  for (let i = 0; i < na; i++) {
    const r2 = q[2 * i] * q[2 * i] + q[2 * i + 1] * q[2 * i + 1];
    if (r2 > maxR2) maxR2 = r2;
  }
  const Rf = isqrt(maxR2);
  let Ax = 8192 - Rf - 1280;
  if (Ax < 0) Ax = 0;
  let Ay = 16384 - ((Rf * 371) >> 8) - 1280;
  if (Ay < 0) Ay = 0;
  const m1 = (sinI(st.p1 >>> 20) * 11469 + sinI(st.p3 >>> 20) * 4915) >> 14;
  const m2 = (sinI(st.p2 >>> 20) * 12288 + sinI(st.p4 >>> 20) * 4096) >> 14;
  const cx = 8192 + ((Ax * m1) >> 14);
  const cy = 16384 + ((Ay * m2) >> 14);
  const sway = ((sinI(st.p5 >>> 20) * 3000) >> 14) + ((sinI(st.p6 >>> 20) * 1300) >> 14);
  const th = ((st.th >>> 16) + sway) & 65535;
  const c = COS(th), sn = SIN(th);
  for (let i = 0; i < NT; i++) {
    const w = nq - i * 256;
    st.tw[i] = w < 0 ? 0 : w > 256 ? 256 : w;
    if (i >= na) continue;
    const qx = q[2 * i], qy = q[2 * i + 1];
    const rx = (qx * c - qy * sn) >> 14;
    const ry = (qx * sn + qy * c) >> 14;
    let px = cx + rx;
    let py = cy + ((ry * 371) >> 8);
    px = px < 1024 ? 1024 : px > XMAX - 1024 ? XMAX - 1024 : px;
    py = py < 1024 ? 1024 : py > YMAX - 1024 ? YMAX - 1024 : py;
    st.tx[i] = px;
    st.ty[i] = py;
  }
}

function holdTime(k4) {
  const u = 256 - k4;
  const u2 = (u * u) >> 8;
  const u4 = (u2 * u2) >> 8;
  return 2500000 + u4 * 546875;
}

function init(st) {
  // sizes and colours first, then the traps and the beads they hold
  for (let b = 0; b < M; b++) {
    const r = rnd32();
    st.bcol[b] = (r >>> 28) & 3;
    const z = (r >>> 20) & 7;
    st.bsz[b] = z < 3 ? 0 : z < 6 ? 1 : 2;
  }
  st.kA = ((rnd32() >>> 16) % 5) | 0;
  st.kB = st.kA;
  st.nEff = st.nT;
  st.th = 0;
  computeTraps(st);
  {
    const r = rnd32();
    const f = 51 + (((r >>> 24) * 128) >> 8);
    let h = (holdTime(st.k[3]) >> 8) * f;
    const cap = 6000000 + ((r >>> 16) & 255) * 31250;
    if (h > cap) h = cap;
    st.hold = h;
  }
  const na = st.na;
  let nb = 0;
  for (let t = 0; t < na && nb < M; t++) {
    const r = rnd32();
    if ((r & 3) === 0) continue;
    const gx = gauss(rnd32());
    const gy = gauss(rnd32());
    // the spread of a held bead at this stiffness: sqrt(D / k)
    st.bx[nb] = st.tx[t] + ((gx * st.spread) >> 10);
    st.by[nb] = st.ty[t] + ((gy * st.spread) >> 10);
    st.held[nb] = t + 1;
    nb++;
  }
  for (let b = nb; b < M; b++) {
    const m = RADQ[st.bsz[b]] + 256;
    let x = 0, y = 0;
    for (let tries = 0; tries < 30; tries++) {
      const rx = rnd32();
      const ry = rnd32();
      x = m + ((rx >>> 8) % (XMAX - 2 * m));
      y = m + ((ry >>> 8) % (YMAX - 2 * m));
      let ok = true;
      for (let c = 0; c < b && ok; c++) {
        const dx = st.bx[c] - x, dy = st.by[c] - y;
        if (dx * dx + dy * dy < 3072 * 3072) ok = false;
      }
      for (let t = 0; t < na && ok; t++) {
        const dx = st.tx[t] - x, dy = st.ty[t] - y;
        if (dx * dx + dy * dy < 1792 * 1792) ok = false;
      }
      if (ok) break;
    }
    st.bx[b] = x;
    st.by[b] = y;
  }
  for (let b = 0; b < M; b++) {
    for (let k = 0; k < 5; k++) {
      st.trx[b * 5 + k] = st.bx[b];
      st.try_[b * 5 + k] = st.by[b];
    }
  }
  st.ready = true;
}

// four bytes summed: mean 510, spread 148
const gauss = (r) => (r & 255) + ((r >>> 8) & 255) + ((r >>> 16) & 255) + (r >>> 24) - 510;

function step(st) {
  st.th = (st.th + Math.imul(STEP_US, st.sw * 15)) >>> 0;
  st.p1 = (st.p1 + Math.imul(STEP_US, 81)) >>> 0;
  st.p2 = (st.p2 + Math.imul(STEP_US, 48)) >>> 0;
  st.p3 = (st.p3 + Math.imul(STEP_US, 148)) >>> 0;
  st.p4 = (st.p4 + Math.imul(STEP_US, 105)) >>> 0;
  st.p5 = (st.p5 + Math.imul(STEP_US, 139)) >>> 0;
  st.p6 = (st.p6 + Math.imul(STEP_US, 75)) >>> 0;
  st.f1 = (st.f1 + Math.imul(STEP_US, 70)) >>> 0;
  st.f2 = (st.f2 + Math.imul(STEP_US, 91)) >>> 0;
  st.f3 = (st.f3 + Math.imul(STEP_US, 59)) >>> 0;
  const fa1 = sinI(st.f1 >>> 20), fa2 = sinI(st.f2 >>> 20), fa3 = sinI(st.f3 >>> 20);

  // the count of traps slews toward the knob, 3 a second
  if (st.nEff < st.nT) st.nEff = Math.min(st.nT, st.nEff + 13);
  else if (st.nEff > st.nT) st.nEff = Math.max(st.nT, st.nEff - 13);

  // the formation: wait, then glide to another
  const T = holdTime(st.k[3]);
  if (!st.morphing) {
    const cap = T + (T >> 1);
    if (st.hold > cap) st.hold = cap;
    st.hold -= STEP_US;
    if (st.hold <= 0) {
      const r = rnd32();
      st.kB = (st.kA + 1 + ((r >>> 8) % 4)) % 5;
      st.morphing = true;
      st.alpha = 0;
      const f = 141 + (((r & 255) * 230) >> 8);
      st.hold = (T >> 8) * f;
    }
  } else {
    const tm = 4200000 - st.k[3] * 10547;
    st.alpha += Math.floor((65536 * STEP_US) / tm);
    if (st.alpha >= 65536) {
      st.kA = st.kB;
      st.morphing = false;
      st.alpha = 0;
    }
  }
  computeTraps(st);
  const na = st.na;

  // a knock now and then
  const rK = rnd32();
  if ((rK & 4095) < KICKP) {
    const kb = (rK >>> 12) & 31;
    if (kb < M) {
      const a = (rK >>> 20) << 4;
      const mag = 1280 + ((rK >>> 17) & 7) * 307;
      st.bx[kb] += (mag * COS(a)) >> 14;
      st.by[kb] += (mag * SIN(a)) >> 14;
    }
  }

  // who is nearest to whom
  for (let t = 0; t < na; t++) {
    st.occ[t] = -1;
    st.occD[t] = CAP2;
  }
  for (let b = 0; b < M; b++) {
    st.bt[b] = -1;
    let best = CAP2;
    const x = st.bx[b], y = st.by[b];
    for (let t = 0; t < na; t++) {
      if (st.tw[t] < 64) continue;
      const dx = st.tx[t] - x;
      if (dx >= CAP || dx <= -CAP) continue;
      const dy = st.ty[t] - y;
      if (dy >= CAP || dy <= -CAP) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= CAP2) continue;
      if (d2 < best) {
        best = d2;
        st.bt[b] = t;
      }
      if (d2 < st.occD[t]) {
        st.occD[t] = d2;
        st.occ[t] = b;
      }
    }
    st.bd[b] = best;
  }

  const kS = st.kStep;
  for (let b = 0; b < M; b++) {
    const sz = st.bsz[b];
    let x = st.bx[b], y = st.by[b];
    const t = st.bt[b];
    if (t >= 0 && st.occ[t] === b) {
      const dx = st.tx[t] - x, dy = st.ty[t] - y;
      const d = isqrt(st.bd[b]);
      let ks = (kS * MU[sz]) >> 8;
      if (ks > 60000) ks = 60000;
      ks = (ks * st.tw[t]) >> 8;
      let fx = (dx * ks) >> 16;
      let fy = (dy * ks) >> 16;
      if (d > RL) {
        const taper = 65536 - Math.floor(((d - RL) * 32768) / RL);
        const g = Math.floor((RL * taper) / d);
        fx = (fx * g) >> 16;
        fy = (fy * g) >> 16;
      }
      x += fx;
      y += fy;
      if (st.held[b] === 0) {
        if (d < 666) {
          st.held[b] = t + 1;
          if (st.cool[b] === 0) {
            st.flash[b] = 24;
            st.cool[b] = 90;
          }
        }
      } else if (d > 1664) {
        st.held[b] = 0;
        if (st.cool[b] === 0) {
          st.flash[b] = 24;
          st.cool[b] = 90;
        }
      } else st.held[b] = t + 1;
    } else if (st.held[b] !== 0) {
      st.held[b] = 0;
      if (st.cool[b] === 0) {
        st.flash[b] = 24;
        st.cool[b] = 90;
      }
    }
    // the water drifts slowly in three stream modes that fade in and out and turn over
    const sx1 = SIN(2 * x), cx1 = COS(2 * x), sx2 = SIN(4 * x), cx2 = COS(4 * x);
    const sy1 = SIN(y), cy1 = COS(y), sy2 = SIN(2 * y), cy2 = COS(2 * y);
    const fu = ((((sx1 * cy1) >> 14) * fa1) >> 14) + ((((sx1 * cy2) >> 14) * fa2) >> 14) + ((((sx2 * cy1) >> 14) * fa3) >> 14);
    const fv = ((((cx1 * sy1) >> 14) * fa1) >> 13) + ((((cx1 * sy2) >> 14) * fa2) >> 14) + ((((cx2 * sy1) >> 14) * fa3) >> 12);
    x += (fu * FLOW + 32768) >> 16;
    y -= (fv * FLOW + 32768) >> 16;
    const g1 = gauss(rnd32());
    const g2 = gauss(rnd32());
    x += (g1 * SIGK[sz] + 512) >> 10;
    y += (g2 * SIGK[sz] + 512) >> 10;
    st.bx[b] = x;
    st.by[b] = y;
  }

  // beads push each other apart
  for (let b = 0; b < M - 1; b++) {
    for (let c = b + 1; c < M; c++) {
      const dmin = ((RADQ[st.bsz[b]] + RADQ[st.bsz[c]]) * 15) >> 4;
      let dx = st.bx[c] - st.bx[b];
      if (dx >= dmin || dx <= -dmin) continue;
      let dy = st.by[c] - st.by[b];
      if (dy >= dmin || dy <= -dmin) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= dmin * dmin) continue;
      let d = isqrt(d2);
      if (d === 0) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const push = ((dmin - d) * 80) >> 8;
      const px = Math.trunc((dx * push) / d);
      const py = Math.trunc((dy * push) / d);
      st.bx[b] -= px;
      st.by[b] -= py;
      st.bx[c] += px;
      st.by[c] += py;
    }
  }

  // walls reflect, flashes fade, trails take a sample every fourth step
  st.trN = (st.trN + 1) & 3;
  for (let b = 0; b < M; b++) {
    const m = RADQ[st.bsz[b]] + 256;
    let x = st.bx[b], y = st.by[b];
    if (x < m) x = 2 * m - x;
    else if (x > XMAX - m) x = 2 * (XMAX - m) - x;
    if (y < m) y = 2 * m - y;
    else if (y > YMAX - m) y = 2 * (YMAX - m) - y;
    x = x < m ? m : x > XMAX - m ? XMAX - m : x;
    y = y < m ? m : y > YMAX - m ? YMAX - m : y;
    st.bx[b] = x;
    st.by[b] = y;
    if (st.flash[b] > 0) st.flash[b]--;
    if (st.cool[b] > 0) st.cool[b]--;
    if (st.trN === 0) {
      const o = b * 5;
      for (let k = 4; k > 0; k--) {
        st.trx[o + k] = st.trx[o + k - 1];
        st.try_[o + k] = st.try_[o + k - 1];
      }
      st.trx[o] = x;
      st.try_[o] = y;
    }
  }
}

const q256 = (v, lo, hi) => {
  const u = Math.floor(((v - lo) / (hi - lo)) * 256 + 0.5);
  return u < 0 ? 0 : u > 256 ? 256 : u;
};

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [8, 2, 0, 0.06];
  const k1 = q256(kv[0], 8, 24);
  const k2 = q256(kv[1], 0.5, 6.5);
  const k3 = q256(kv[2], -1, 1);
  const k4 = q256(kv[3], 0, 1);
  st.k[0] = k1;
  st.k[1] = k2;
  st.k[2] = k3;
  st.k[3] = k4;
  st.nT = 2048 + k1 * 16;
  st.sw = k3 - 128;
  const v = 128 + 6 * k2; // stiffness, Q8
  const kap = (v * v * 410) >> 16; // spring rate a second, Q8
  st.kStep = (kap * 4369) >> 10; // a step, Q16
  // spread of a held bead, sqrt(D / k) in Q8 LEDs, scaled to gauss units: D = 5
  st.spread = Math.floor((isqrt(Math.floor(83886080 / kap)) * 1024) / 148);
  if (!st.ready) init(st);
  const us = Math.round(dt * 1e6);
  st.acc += us;
  let n = 0;
  while (st.acc >= STEP_US && n < 4) {
    st.acc -= STEP_US;
    step(st);
    n++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
}

// ---- drawing ------------------------------------------------------------

const ACC = new Uint8Array(W * H * 3);

function splatBead(px, py, s, cr, cg, cb, wm, fa, am) {
  const R = R16[s];
  let y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const off = OFF[s], ho = HOFF[s];
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - py;
    const hw1 = HWT[ho + (dy < 0 ? -dy : dy)];
    if (hw1 === 0) continue;
    let x0 = (px - hw1 + 1 - 8 + 15) >> 4, x1 = (px + hw1 - 1 - 8) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - px;
      const idx = (dx * dx + dy2) >> 4;
      const A = (BA[off + idx] * am) >> 8;
      if (A === 0) continue;
      const K = BK[off + idx];
      const Wh = ((BW[off + idx] * wm) >> 8) + ((A * fa) >> 8);
      const q = (y * W + x) * 3;
      let t = (cr * K) >> 8;
      let v = ACC[q] + (((t - ACC[q]) * A) >> 8) + Wh;
      ACC[q] = v > 255 ? 255 : v;
      t = (cg * K) >> 8;
      v = ACC[q + 1] + (((t - ACC[q + 1]) * A) >> 8) + Wh;
      ACC[q + 1] = v > 255 ? 255 : v;
      t = (cb * K) >> 8;
      v = ACC[q + 2] + (((t - ACC[q + 2]) * A) >> 8) + Wh;
      ACC[q + 2] = v > 255 ? 255 : v;
    }
  }
}

function splatHalo(px, py, w) {
  const R = 154;
  let y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const dy = y * 16 + 8 - py;
    const hw1 = HWT[HOFF[4] + (dy < 0 ? -dy : dy)];
    if (hw1 === 0) continue;
    let x0 = (px - hw1 + 1 - 8 + 15) >> 4, x1 = (px + hw1 - 1 - 8) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const dx = x * 16 + 8 - px;
      const idx = (dx * dx + dy2) >> 4;
      const h = (HAL[idx] * w) >> 8;
      if (h === 0) continue;
      const q = (y * W + x) * 3;
      ACC[q] += ((((h * 50) >> 8) * (255 - ACC[q])) >> 8);
      ACC[q + 1] += ((((h * 118) >> 8) * (255 - ACC[q + 1])) >> 8);
      ACC[q + 2] += ((h * (255 - ACC[q + 2])) >> 8);
    }
  }
}

// the cross is nonzero only within 28 sixteenths of LED of either arm's axis
function splatCross(px, py, w) {
  const R = 120;
  let y0 = (py - R - 8 + 15) >> 4, y1 = (py + R - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  let n0 = (px - 28 - 8 + 15) >> 4, n1 = (px + 28 - 8) >> 4;
  if (n0 < 0) n0 = 0;
  if (n1 > W - 1) n1 = W - 1;
  let w0 = (px - R - 8 + 15) >> 4, w1 = (px + R - 8) >> 4;
  if (w0 < 0) w0 = 0;
  if (w1 > W - 1) w1 = W - 1;
  for (let y = y0; y <= y1; y++) {
    let dy = y * 16 + 8 - py;
    if (dy < 0) dy = -dy;
    const a_y = ARM[dy], t_y = dy < 64 ? THK[dy] : 0;
    const xa = dy <= 28 ? w0 : n0, xb = dy <= 28 ? w1 : n1;
    for (let x = xa; x <= xb; x++) {
      let dx = x * 16 + 8 - px;
      if (dx < 0) dx = -dx;
      const c1 = ARM[dx] * t_y;
      const c2 = a_y * (dx < 64 ? THK[dx] : 0);
      const c = (((c1 > c2 ? c1 : c2) >> 8) * w) >> 8;
      if (c === 0) continue;
      const q = (y * W + x) * 3;
      ACC[q] += (((c * 240) >> 8) * (255 - ACC[q])) >> 8;
      ACC[q + 1] += (((c * 248) >> 8) * (255 - ACC[q + 1])) >> 8;
      ACC[q + 2] += (c * (255 - ACC[q + 2])) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  for (let i = 0, p = 0; i < W * H; i++, p += 3) {
    const L = BGL[i];
    ACC[p] = (L * 3) >> 4;
    ACC[p + 1] = (L * 7) >> 4;
    ACC[p + 2] = L;
  }
  const na = st.na;
  for (let t = 0; t < na; t++) {
    if (st.tw[t] === 0) continue;
    splatHalo(st.tx[t] >> 4, st.ty[t] >> 4, st.tw[t]);
  }
  for (let b = 0; b < M; b++) {
    const px = st.bx[b] >> 4, py = st.by[b] >> 4;
    const sz = st.bsz[b];
    const col = COLS[st.bcol[b]];
    const held = st.held[b] !== 0;
    // a loose bead on the move drags a trail
    if (!held) {
      const o = b * 5;
      const dx = st.bx[b] - st.trx[o + 3], dy = st.by[b] - st.try_[o + 3];
      if (dx * dx + dy * dy > 768 * 768) {
        const al = [150, 110, 76, 48];
        for (let k = 0; k < 4; k++) {
          const a = al[k];
          splatBead(st.trx[o + k] >> 4, st.try_[o + k] >> 4, 3, col[0], col[1], col[2], 0, 0, a);
        }
      }
    }
    const fl = st.flash[b];
    const bm = (held ? 282 : 236) + fl * 5;
    splatBead(px, py, sz, (col[0] * bm) >> 8, (col[1] * bm) >> 8, (col[2] * bm) >> 8, 256 + fl * 8, fl * 3, 256);
  }
  for (let t = 0; t < na; t++) {
    if (st.tw[t] === 0) continue;
    splatCross(st.tx[t] >> 4, st.ty[t] >> 4, st.tw[t]);
  }
  let p = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, ACC[p], ACC[p + 1], ACC[p + 2]);
}
