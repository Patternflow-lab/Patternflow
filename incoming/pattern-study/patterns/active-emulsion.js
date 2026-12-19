// ===== Patternflow pattern =====
// Title:   Active Emulsion
// Family:  activedroplet
// Idea:    Drops that a reaction keeps building from a fuel in the liquid around them and breaking down inside them drink through their skins until their middles go hungry, then stretch and pinch in two, so instead of ripening into a few large drops the emulsion keeps a crowd that divides like cells, every daughter carrying its mother's dye, while starved of fuel the same drops ripen, the small ones shrinking into the large.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: chemically active droplets that grow and divide, after Zwicker, Seyboldt, Weber, Hyman and Jülicher, "Growth and division of active droplets provides a model for protocells", Nature Physics 2017; Ostwald ripening; original, pattern round 606
// Round:   606
// ===============================
// @matrix 64x128
// @knobs Turnover=-1..1, Crowd=0..4, Tension=-1..1, Contrast=-1..1
//
// Knob 1: Turnover. How fast the reaction turns fuel over. At -1 it stops and the emulsion ripens: the small drops shrink into the large until a few big ones are left; at the opening the drops grow and pinch in two at about thirteen LEDs across; at 1 they turn over so fast that they split at eight LEDs and the field fizzes with small drops dividing, budding and dissolving.
// Knob 2: Crowd. How much of the layer is drop, from a few drops far apart at 0 to a packed emulsion at 4, where the drops press flat against each other and a dark film runs between every pair.
// Knob 3: Tension. The drops' surface tension. At -1 they are soft: they wobble long after every split, sag into each other without merging and draw a long neck before they part; at 1 they are stiff and round, snap in two at once and merge on touching.
// Knob 4: Contrast. How the microscope shows them: dark field at -1, where only the drops' rims light up; fluorescence in the middle, where every drop glows with its dye; phase contrast at 1, the drops dark in their dyes on a dim slate ground, each inside a bright halo.
//
// The drops. Each drop has a volume and a dye. It grows by the fuel it takes in through its edge,
// so with its radius, and loses by the reaction inside it, so with its area: a small drop gains,
// a large one would stall, and before it stalls it passes the size where its middle starves and it
// stretches along one axis, its waist pinches and it parts into two drops of half its volume. The
// liquid holds less fuel the more of it the drops have taken, so the crowd settles at a size. Under
// all of that runs Ostwald ripening: a drop smaller than the mean gives to the larger ones, so many
// newborn halves die again. New drops nucleate where the liquid is rich and take the dye of the
// nearest drop. Two drops that press hard enough merge and the larger one's dye wins; a split or a
// merge sets the drop wobbling.
//
// The slow things. The fuel in the supply rises and falls on two cycles of 173 and 97 seconds, so the
// crowd thins and thickens. Every minute or two a wave of fresh fuel spreads across the slide from a
// point, and the drops it passes split together; every half minute to a minute a pipette lets a
// cluster of drops of the dye the slide has least of into the field. The stage drifts and the lamp moves round the slide, so every drop's glint
// turns with it.
//
// The picture. Each drop is a soft blob, a cubic falloff out to 1.45 times its radius, and a drop's
// edge is where its field reaches the value a lone drop has at its radius. A dividing drop is two
// such lobes that part along its axis, and its waist closes by itself as they part. The panel keeps
// the strongest and second strongest drop at every LED: the strongest gives the colour, and where the
// second is nearly as strong two drops are pressed together and a film is drawn. The microscope's
// three ways of looking are three profiles of the field that the Contrast knob blends.
//
// The device twin, active-emulsion.h, draws the same frames: every number is an integer, the sine
// is a table from Bhaskara's approximation, the falloffs are integer tables, the square root is
// exact, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const NMAX = 120; // the most drops the slide holds
const GW = 16, GH = 32; // the liquid's fuel is kept in cells of 4 x 4 LEDs
const RF = 371; // a drop's field reaches out to 1.45 times its radius, Q8
const T0 = 590; // the field at a lone drop's edge, Q12 (the cubic falloff at 1/1.45)
const FILM_LO = 472, FILM_HI = 991; // where two drops press, the second's field is past FILM_LO and the first's under FILM_HI
const VMIN = 600; // below this volume (Q8 LED squared) a drop is gone
const MIX_T = 12; // ticks a merge takes
const FUEL1 = 379, FUEL2 = 676; // the fuel cycles, 173 and 97 s, Q16 turns a tick
const LAMP = 345; // the lamp round the slide, 190 s, Q16 turns a tick
const DRIFT1 = 290, DRIFT2 = 437; // the stage's drift, 226 and 150 s
const SUPPLY = 44; // how fast fuel restores the liquid, of 4096 a tick at full turnover and the opening's crowd
const TAKE = 28; // what a drop's intake of one Q8 LED squared costs each of the nine cells round it, Q8
const FLUX = 3600; // how fast matter crosses a drop's skin
const DECAY = 378; // how fast the reaction breaks a drop down at full turnover
const CS0 = 1024, CSL = 1300000; // what a drop's skin lets go of: CS0 for a flat skin, more by CSL over the radius
// the dyes, along one ramp a drop's dye picks from
const DYES = [
  [0, 230, 170], // jade
  [30, 150, 255], // cornflower
  [150, 70, 255], // violet
  [255, 40, 190], // magenta
  [255, 70, 50], // vermilion
  [255, 190, 20], // amber
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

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

// the value of a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// floor(sqrt(n)) for n up to 2^40
function isqrt(n) {
  let y = Math.floor(Math.sqrt(n));
  while (y * y > n) y--;
  while ((y + 1) * (y + 1) <= n) y++;
  return y;
}

// a drop's field: (1 - u)^3 for u the squared distance over the squared reach, 1024 steps, Q12
const KF = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) KF[i] = Math.floor(((1024 - i) * (1024 - i) * (1024 - i) * 4096) / 1073741824);
// how much of a drop's glow a hungry core keeps, by its depth, Q8
const HM = new Int32Array(256);
for (let i = 0; i < 256; i++) HM[i] = 256 - ((i * 210) >> 8);
// a glint: (1 - u)^2, 256 steps, Q8
const KG = new Int32Array(257);
for (let i = 0; i <= 256; i++) KG[i] = ((256 - i) * (256 - i)) >> 8;
// the dye ramp, 1024 steps
const RAMP = new Uint8Array(1024 * 3);
for (let i = 0; i < 1024; i++) {
  const t = i * (DYES.length - 1); // over 1023 per anchor
  let k = Math.floor(t / 1023);
  if (k > DYES.length - 2) k = DYES.length - 2;
  const f = Math.floor(((t - k * 1023) * 256) / 1023);
  for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = DYES[k][c] + (((DYES[k + 1][c] - DYES[k][c]) * f) >> 8);
}
// the fresh-fuel wave's ring, by distance from its front in sixteenths of an LED, Q8
const PRING = new Int32Array(97);
for (let i = 0; i <= 96; i++) PRING[i] = ((96 - i) * (96 - i) * 256) / 9216 | 0;

function newState() {
  return {
    init: 0,
    rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15,
    n: 0,
    X: new Int32Array(NMAX), Y: new Int32Array(NMAX), VX: new Int32Array(NMAX), VY: new Int32Array(NMAX),
    V: new Int32Array(NMAX), R: new Int32Array(NMAX), DYE: new Int32Array(NMAX),
    P: new Int32Array(NMAX), AX: new Int32Array(NMAX),
    WA: new Int32Array(NMAX), WP: new Int32Array(NMAX), WX: new Int32Array(NMAX),
    FT: new Int32Array(NMAX), MT: new Int32Array(NMAX), LK: new Int32Array(NMAX),
    MAP: new Int32Array(NMAX), SJ: new Int32Array(NMAX), FR: new Int32Array(NMAX),
    C: new Int32Array(GW * GH), C2: new Int32Array(GW * GH),
    t: 0, f1: 0, f2: 0, lamp: 0, d1: 0, d2: 0, ox: 0, oy: 0,
    // the fresh-fuel wave: on, centre Q8, radius Q8, and ticks to the next
    pon: 0, px: 0, py: 0, pr: 0, pnext: 0,
    // the pipette: ticks to the next, and its flash: ticks left, centre Q8
    qnext: 0, qf: 0, qx: 0, qy: 0,
    acc: 0,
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

// a drop's radius from its volume: r^2 = V / pi, both Q8
const radiusOf = (V) => isqrt(Math.floor((V * 20861) / 256));

// the nearest image of a separation on the 64 x 128 torus, Q8
const wrapX = (d) => ((d + 8192) & 16383) - 8192;
const wrapY = (d) => ((d + 16384) & 32767) - 16384;

function addDrop(s, x, y, V, dye) {
  if (s.n >= NMAX) return -1;
  const i = s.n++;
  s.X[i] = x & 16383;
  s.Y[i] = y & 32767;
  s.VX[i] = 0;
  s.VY[i] = 0;
  s.V[i] = V;
  s.R[i] = radiusOf(V);
  s.DYE[i] = dye < 0 ? 0 : dye > 1023 ? 1023 : dye;
  s.P[i] = 0;
  s.AX[i] = 0;
  s.WA[i] = 0;
  s.WP[i] = 0;
  s.WX[i] = 0;
  s.FT[i] = -1;
  s.MT[i] = 0;
  s.LK[i] = 0;
  s.SJ[i] = 228 + rndi(s, 57);
  s.FR[i] = 0;
  return i;
}

// the size a drop splits at, Q8 LEDs: 9.5 when the reaction barely runs, 4 at full turnover
const splitRadius = (tb) => 2432 - ((tb * 1408) >> 8);

// the dye a new drop takes: its nearest neighbour's within 20 LEDs, else one of the ramp's anchors
function dyeNear(s, x, y) {
  let best = 409600, dye = -1;
  for (let j = 0; j < s.n; j++) {
    if (s.FT[j] >= 0) continue;
    const dx = wrapX(s.X[j] - x) >> 4, dy = wrapY(s.Y[j] - y) >> 4;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) {
      best = d2;
      dye = s.DYE[j];
    }
  }
  if (dye < 0) return anchorDye(rndi(s, 6));
  return dye + rndi(s, 25) - 12;
}

// the six dyes' places on the ramp
const anchorDye = (k) => Math.floor((k * 1023) / 5);

// the slide starts with three colonies, every other dye of the six, a third of the slide apart
function seed(s) {
  const nd = 10 + rndi(s, 6);
  const a0 = rndi(s, 6);
  const cx = [0, 0, 0], cy = [0, 0, 0];
  for (let j = 0; j < 3; j++) {
    cx[j] = rnd(s) & 16383;
    cy[j] = (j * 10923 + (rnd(s) & 4095)) & 32767;
  }
  for (let i = 0; i < nd; i++) {
    const j = i % 3;
    const r = 768 + rndi(s, 768);
    const V = Math.floor((r * r) / 81) + 1;
    const x = (cx[j] + (rnd(s) & 4095) - 2048) & 16383;
    const y = (cy[j] + (rnd(s) & 8191) - 4096) & 32767;
    addDrop(s, x, y, V, anchorDye((a0 + 2 * j) % 6) + rndi(s, 61) - 30);
  }
}

// a pipette lets a cluster of drops of the dye the field has least of into it
function pipette(s) {
  const x = rnd(s) & 16383, y = rnd(s) & 32767;
  // the dye the slide has least of
  const cnt = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < s.n; j++) cnt[Math.floor((s.DYE[j] * 5 + 511) / 1023)]++;
  const k0 = rndi(s, 6);
  let kb = k0;
  for (let k = 1; k < 6; k++) if (cnt[(k0 + k) % 6] < cnt[kb]) kb = (k0 + k) % 6;
  const dye = anchorDye(kb);
  const k = 4 + rndi(s, 3);
  for (let i = 0; i < k; i++) {
    const a = rnd(s) & 65535, d = 768 + rndi(s, 2560);
    const r = 896 + rndi(s, 384);
    addDrop(s, x + ((cosQ(a) * d) >> 14), y + ((sinQ(a) * d) >> 14), Math.floor((r * r) / 81) + 1, dye + rndi(s, 33) - 16);
  }
  s.qf = 40;
  s.qx = x;
  s.qy = y;
  const gx = x >> 10, gy = y >> 10;
  const tb = (s.k1 + 256) >> 1;
  for (let yy = -2; yy <= 2; yy++) {
    for (let xx = -2; xx <= 2; xx++) {
      const o = ((gy + yy) & (GH - 1)) * GW + ((gx + xx) & (GW - 1));
      s.C[o] += ((4096 - s.C[o]) * tb) >> 8;
    }
  }
}

// one tick of the slide
function tick(s) {
  s.t++;
  const tb = (s.k1 + 256) >> 1; // the knob's turnover, Q8 0..256
  const v3 = s.k3;
  s.f1 = (s.f1 + FUEL1) & 65535;
  s.f2 = (s.f2 + FUEL2) & 65535;
  s.lamp = (s.lamp + LAMP) & 65535;
  s.d1 = (s.d1 + DRIFT1) & 65535;
  s.d2 = (s.d2 + DRIFT2) & 65535;
  // the stage drifts, half an LED a second at most (Q12)
  s.ox = (s.ox + ((cosQ(s.d1) * 3 + sinQ(s.d2) * 2) >> 11)) & 262143;
  s.oy = (s.oy + ((sinQ(s.d1) * 3 + cosQ(s.d2) * 2) >> 11)) & 524287;
  const fuel = 256 + ((sinQ(s.f1) * 70 + sinQ(s.f2) * 40) >> 14); // the supply, Q8
  const T = (tb * fuel) >> 8; // turnover now, Q8
  const rsplit = splitRadius(tb);
  const divT = at3([150, 90, 48], v3); // ticks a split takes
  const wa0 = at3([120, 72, 36], v3); // the wobble a split or a merge gives, Q8 of the radius
  const wfq = at3([520, 900, 1500], v3); // the wobble's frequency, Q16 turns a tick
  const wdc = at3([252, 246, 236], v3); // its decay a tick, Q8
  const stiff = at3([30, 80, 150], v3); // how hard pressed drops push apart, Q8
  const reach = at3([230, 248, 262], v3); // how close two drops come before they push, Q8 of the radii's sum
  const pmerge = at3([2, 20, 128], v3); // a pressed pair's chance to merge each time the pairs are pressed, of 1024
  const phi = 48 + ((s.k2 * 36) >> 8); // how much the liquid can give to drops, Q8 of the opening's half
  // the liquid, every other tick: fuel turns spent matter back into building matter everywhere,
  // then each cell trades with its right and lower neighbours, so nothing is made or lost in the spreading
  if ((s.t & 1) === 0) {
    const C = s.C, C2 = s.C2;
    const sp = (T * SUPPLY * phi) >> 14;
    for (let q = 0; q < GW * GH; q++) C[q] += (sp * (4096 - C[q])) >> 12;
    C2.set(C);
    for (let y = 0; y < GH; y++) {
      const dn = ((y + 1) & (GH - 1)) * GW, me = y * GW;
      for (let x = 0; x < GW; x++) {
        const r = (x + 1) & (GW - 1), c0 = C[me + x];
        const fx = ((c0 - C[me + r]) * 60) >> 8, fy = ((c0 - C[dn + x]) * 60) >> 8;
        C2[me + x] -= fx + fy;
        C2[me + r] += fx;
        C2[dn + x] += fy;
      }
    }
    s.C = C2;
    s.C2 = C;
  }
  // the fresh-fuel wave
  if (s.pon) {
    s.pr += 90;
    if (s.pr > 20480) {
      s.pon = 0;
      s.pnext = 2700 + rndi(s, 3900);
    }
  } else if (--s.pnext <= 0) {
    s.pon = 1;
    s.px = rnd(s) & 16383;
    s.py = rnd(s) & 32767;
    s.pr = 0;
  }
  if (--s.qnext <= 0) {
    pipette(s);
    s.qnext = 1800 + rndi(s, 2400);
  }
  if (s.qf > 0) s.qf--;

  // the wave's band, six LEDs either side of its front, as squared distances in sixteenths
  const pa = s.pr > 1536 ? (s.pr - 1536) >> 4 : 0, pb = (s.pr + 1536) >> 4;
  const plo = pa * pa, phi2 = pb * pb;
  const n0 = s.n;
  for (let i = 0; i < n0; i++) {
    if (s.FT[i] >= 0) continue;
    const r = s.R[i];
    // fuel through the edge, the reaction inside
    const Ti = tb; // the reaction inside runs at the knob's turnover; the fuel cycles only feed the liquid
    let rs = (rsplit * s.SJ[i]) >> 8;
    if (s.pon) {
      // the fresh fuel lets the drops it passes split smaller
      const dx = wrapX(s.X[i] - s.px) >> 4, dy = wrapY(s.Y[i] - s.py) >> 4, d2 = dx * dx + dy * dy;
      if (d2 > plo && d2 < phi2) rs = (rs * 204) >> 8;
    }
    // every other tick, two ticks' worth: the fuel at the drop's cell and the eight round it
    if ((s.t & 1) === 0 && s.P[i] === 0) {
    const gx = (s.X[i] >> 10) & (GW - 1), gy = (s.Y[i] >> 10) & (GH - 1);
    let csum = 0;
    for (let yy = -1; yy <= 1; yy++) {
      const rowc = ((gy + yy) & (GH - 1)) * GW;
      for (let xx = -1; xx <= 1; xx++) csum += s.C[rowc + ((gx + xx) & (GW - 1))];
    }
    const c = (csum * 455) >> 12;
    // through the edge, toward the drop where the liquid holds more than the drop's skin lets go,
    // out of it where it holds less: the skin lets go of more the smaller the drop is
    const cs = CS0 + Math.floor(CSL / (r > 128 ? r : 128));
    const flux = (((FLUX * (c - cs)) >> 12) * r) >> 11;
    const g = flux - ((((DECAY * s.V[i]) >> 16) * Ti) >> 6);
    {
      s.V[i] += g;
      // the cost is kept exactly: what does not make a whole unit waits for the next tick
      const fr = s.FR[i] + flux * TAKE, dc = fr >> 8;
      s.FR[i] = fr - (dc << 8);
      if (dc !== 0) {
        for (let yy = -1; yy <= 1; yy++) {
          const rowc = ((gy + yy) & (GH - 1)) * GW;
          for (let xx = -1; xx <= 1; xx++) s.C[rowc + ((gx + xx) & (GW - 1))] -= dc;
        }
      }
    }
    if (s.V[i] < 1) s.V[i] = 1;
    s.R[i] = radiusOf(s.V[i]);
    }
    // past the size its middle can feed, a drop splits
    if (s.P[i] === 0 && Ti > 0 && s.R[i] > rs && s.LK[i] === 0 && s.n < NMAX) {
      s.P[i] = 1;
      s.AX[i] = rnd(s) & 65535;
    }
    if (s.P[i] > 0) {
      s.P[i] += Math.floor(4096 / divT);
      if (s.P[i] >= 4096) {
        // the two halves are seldom quite equal
        const half = (s.V[i] * (216 + rndi(s, 81))) >> 9;
        const rc = radiusOf(half);
        const sep = (rc * at3([400, 330, 296], v3)) >> 8;
        const ca = cosQ(s.AX[i]), sa = sinQ(s.AX[i]);
        const ex = (ca * sep) >> 14, ey = (sa * sep) >> 14;
        const kx = (ca * 40) >> 14, ky = (sa * 40) >> 14;
        const j = addDrop(s, s.X[i] + ex, s.Y[i] + ey, s.V[i] - half, s.DYE[i] + rndi(s, 41) - 20);
        s.V[i] = half;
        s.R[i] = rc;
        s.X[i] = (s.X[i] - ex) & 16383;
        s.Y[i] = (s.Y[i] - ey) & 32767;
        s.VX[i] -= kx;
        s.VY[i] -= ky;
        s.P[i] = 0;
        s.WA[i] = wa0;
        s.WX[i] = s.AX[i];
        s.WP[i] = 16384;
        if (j >= 0) {
          s.VX[j] = kx;
          s.VY[j] = ky;
          s.WA[j] = wa0;
          s.WX[j] = s.AX[i];
          s.WP[j] = 16384;
        }
      }
    }
    // the wobble rings down
    if (s.WA[i] > 0) {
      s.WP[i] = (s.WP[i] + wfq) & 65535;
      s.WA[i] = (s.WA[i] * wdc) >> 8;
    }
    // Brownian kicks, the smaller the drop the harder
    const kick = Math.floor(1536 / ((r >> 4) + 24));
    s.VX[i] += (((rnd(s) >>> 16) & 255) - 128) * kick >> 9;
    s.VY[i] += (((rnd(s) >>> 16) & 255) - 128) * kick >> 9;
  }

  // drops that press push apart, and some merge: every other tick, at twice the push
  for (let i = 0; i < (s.t & 1 ? s.n : 0); i++) {
    if (s.FT[i] >= 0) continue;
    for (let j = i + 1; j < s.n; j++) {
      if (s.FT[j] >= 0) continue;
      const dx = wrapX(s.X[j] - s.X[i]), dy = wrapY(s.Y[j] - s.Y[i]);
      const rr = ((s.R[i] + s.R[j]) * reach) >> 8;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const qx = dx >> 4, qy = dy >> 4;
      const d2 = qx * qx + qy * qy, rq = rr >> 4;
      if (d2 >= rq * rq) continue;
      const d = isqrt(d2) + 1; // Q4
      const push = (((rq - d) << 4) * stiff) >> 7; // Q8, two ticks' worth
      const fx = Math.floor((qx * push) / d) >> 3, fy = Math.floor((qy * push) / d) >> 3;
      // the larger drop moves less
      const wi = Math.floor((s.V[j] * 256) / (s.V[i] + s.V[j]));
      s.VX[i] -= (fx * wi) >> 8;
      s.VY[i] -= (fy * wi) >> 8;
      s.VX[j] += (fx * (256 - wi)) >> 8;
      s.VY[j] += (fy * (256 - wi)) >> 8;
      // pressed deep enough and neither busy: a chance to merge, the smaller into the larger
      const deep = ((s.R[i] + s.R[j]) * 212) >> 12;
      if (d < deep && s.P[i] === 0 && s.P[j] === 0 && s.LK[i] === 0 && s.LK[j] === 0 && rndi(s, 1024) < pmerge) {
        const big = s.V[i] >= s.V[j] ? i : j, sm = big === i ? j : i;
        s.FT[sm] = big;
        s.MT[sm] = MIX_T;
        s.LK[big]++;
        if (sm === i) break;
      }
    }
  }

  // merging drops pour into their partners
  for (let i = 0; i < s.n; i++) {
    const b = s.FT[i];
    if (b < 0) continue;
    const dv = Math.floor(s.V[i] / s.MT[i]);
    const Vb = s.V[b] + dv;
    s.V[b] = Vb;
    s.V[i] -= dv;
    s.R[b] = radiusOf(Vb);
    s.R[i] = radiusOf(s.V[i] > 1 ? s.V[i] : 1);
    s.X[i] = (s.X[i] + Math.floor(wrapX(s.X[b] - s.X[i]) / 3)) & 16383;
    s.Y[i] = (s.Y[i] + Math.floor(wrapY(s.Y[b] - s.Y[i]) / 3)) & 32767;
    if (--s.MT[i] <= 0) {
      s.V[i] = 0;
      s.LK[b]--;
      s.WA[b] = wa0;
      s.WX[b] = (rnd(s) & 65535);
      s.WP[b] = 0;
    }
  }

  // move, damp
  for (let i = 0; i < s.n; i++) {
    s.VX[i] = (s.VX[i] * 222) >> 8;
    s.VY[i] = (s.VY[i] * 222) >> 8;
    s.X[i] = (s.X[i] + s.VX[i]) & 16383;
    s.Y[i] = (s.Y[i] + s.VY[i]) & 32767;
  }

  // drops that have ripened away or poured out are gone; the rest keep their order
  let m = 0;
  for (let i = 0; i < s.n; i++) {
    const gone = s.FT[i] < 0 ? s.V[i] < VMIN && s.P[i] === 0 && s.LK[i] === 0 : s.V[i] === 0;
    s.MAP[i] = gone ? -1 : m;
    if (!gone) m++;
  }
  if (m < s.n) {
    for (let i = 0; i < s.n; i++) {
      const k = s.MAP[i];
      if (k < 0 || k === i) continue;
      s.X[k] = s.X[i];
      s.Y[k] = s.Y[i];
      s.VX[k] = s.VX[i];
      s.VY[k] = s.VY[i];
      s.V[k] = s.V[i];
      s.R[k] = s.R[i];
      s.DYE[k] = s.DYE[i];
      s.P[k] = s.P[i];
      s.AX[k] = s.AX[i];
      s.WA[k] = s.WA[i];
      s.WP[k] = s.WP[i];
      s.WX[k] = s.WX[i];
      s.FT[k] = s.FT[i];
      s.MT[k] = s.MT[i];
      s.LK[k] = s.LK[i];
      s.SJ[k] = s.SJ[i];
      s.FR[k] = s.FR[i];
    }
    s.n = m;
    for (let i = 0; i < s.n; i++) if (s.FT[i] >= 0) s.FT[i] = s.MAP[s.FT[i]];
  }

  // the fresh-fuel wave fills the cells it passes
  if (s.pon) {
    const pa = s.pr > 1536 ? (s.pr - 1536) >> 4 : 0, pb = (s.pr + 1536) >> 4;
    const plo = pa * pa, phi2 = pb * pb;
    for (let q = 0; q < GW * GH; q++) {
      const dx = wrapX(((q & (GW - 1)) << 10) + 512 - s.px) >> 4, dy = wrapY(((q >> 4) << 10) + 512 - s.py) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 > plo && d2 < phi2) s.C[q] += ((4096 - s.C[q]) * tb) >> 11;
    }
  }
  // where the liquid is rich a drop nucleates
  if (s.n < NMAX - 8) {
    const q = rndi(s, GW * GH), cq = s.C[q];
    if (cq > 2900 && rndi(s, 4096) < (((cq - 2900) * T) >> 7)) {
      const x = ((q & (GW - 1)) << 10) + rndi(s, 1024), y = ((q >> 4) << 10) + rndi(s, 1024);
      let free = 1;
      for (let j = 0; j < s.n; j++) {
        const dx = wrapX(s.X[j] - x) >> 4, dy = wrapY(s.Y[j] - y) >> 4, rq = (s.R[j] + 768) >> 4;
        if (dx * dx + dy * dy < rq * rq) {
          free = 0;
          break;
        }
      }
      if (free) {
        const r = 320 + rndi(s, 256);
        const V = Math.floor((r * r) / 81) + 1;
        addDrop(s, x, y, V, dyeNear(s, x, y));
        const dc = (V * TAKE) >> 8, gx = q & (GW - 1), gy = q >> 4;
        for (let yy = -1; yy <= 1; yy++) {
          const rowc = ((gy + yy) & (GH - 1)) * GW;
          for (let xx = -1; xx <= 1; xx++) {
            const o = rowc + ((gx + xx) & (GW - 1));
            s.C[o] = s.C[o] > dc ? s.C[o] - dc : 0;
          }
        }
      }
    }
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
    s.f1 = rnd(s) & 65535;
    s.f2 = rnd(s) & 65535;
    s.lamp = rnd(s) & 65535;
    s.d1 = rnd(s) & 65535;
    s.d2 = rnd(s) & 65535;
    s.pnext = 3000 + rndi(s, 2400);
    s.qnext = 2400 + rndi(s, 3600);
    for (let q = 0; q < GW * GH; q++) s.C[q] = 2000;
    seed(s);
    // the slide has been under the lamp a while when the panel opens
    for (let t = 0; t < 2400; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the frame's buffers: the strongest and second strongest drop at every LED, and the glints
const F1 = new Uint16Array(W * H), F2 = new Uint16Array(W * H);
const I1 = new Uint8Array(W * H), I2 = new Uint8Array(W * H);
const GL = new Uint8Array(W * H), HB = new Uint8Array(W * H);
// the microscope's profile of the field, by field >> 3: the dye's share, Q8, and the white and ground
// under it per channel, Q8 of a level
const LB = new Int32Array(1024), WR = new Int32Array(1024), WG = new Int32Array(1024), WB = new Int32Array(1024);
const BG = new Int32Array(3);
let lastMode = 9999;
// each drop's colour this frame
const CR = new Int32Array(NMAX + 1), CG = new Int32Array(NMAX + 1), CB = new Int32Array(NMAX + 1);


// the three ways of looking, blended by Contrast (v Q8, -256..256)
function profiles(v) {
  const wd = v < 0 ? -v : 0, wp = v > 0 ? v : 0, wf = 256 - wd - wp;
  // the ground: near black under fluorescence and dark field, a dim slate for phase contrast
  BG[0] = (4 * wf + 1 * wd + 50 * wp) >> 8;
  BG[1] = (6 * wf + 1 * wd + 60 * wp) >> 8;
  BG[2] = (12 * wf + 3 * wd + 70 * wp) >> 8;
  for (let i = 0; i < 1024; i++) {
    const q = Math.floor((i * 8 * 256) / T0); // the field over an edge's, Q8
    // fluorescence: a glowing body with a bright rim, a faint halo outside
    let fb = 0, fw = 0;
    if (q >= 256) {
      let dp = Math.floor(((q - 256) * 256) / 154);
      if (dp > 256) dp = 256;
      fb = 150 + ((70 * (256 - dp)) >> 8);
      // the rim: brighter over the outer two thirds of an LED, so it closes round the drop
      if (q < 420) fb += (104 * (420 - q) * (420 - q)) / 26896 | 0;
    } else fb = (((q * q) >> 8) * q * 56) >> 16;
    // dark field: only the rim, a ring of the drop's colour gone pale, two LEDs wide: the field
    // climbs about 280 of q an LED at an edge, so the ring runs from q 150 outside to 560 inside
    let db = 0, dw = 0;
    {
      const e = q - 300;
      const w = e < 0 ? 150 : 440, ae = e < 0 ? -e : e;
      if (ae < w) {
        const k = ((w - ae) * (w - ae) * 256) / (w * w) | 0;
        db = (k * 240) >> 8;
        dw = (k * 60) >> 8;
      }
      if (q >= 256) db += 32;
    }
    // phase contrast: a slate ground, a darker drop, a bright halo just outside
    let pb = 0, pw = 0, pg = 256;
    if (q >= 256) {
      pg = 40;
      pb = 84;
    } else if (q > 50) {
      // the halo: from q 50, about an LED outside the edge, up to the edge
      const e = q - 200;
      const w = e < 0 ? 150 : 56, ae = e < 0 ? -e : e;
      if (ae < w) {
        const k = ((w - ae) * (w - ae) * 256) / (w * w) | 0;
        pw = (k * 210) >> 8;
        pg = 256 - ((k * 60) >> 8);
      }
    }
    LB[i] = (fb * wf + db * wd + pb * wp) >> 8;
    const lw = (fw * wf + dw * wd + pw * wp) >> 8, lg = (256 * wf + 256 * wd + pg * wp) >> 8;
    // the white and the ground under it, per channel
    WR[i] = 255 * lw + BG[0] * lg;
    WG[i] = 255 * lw + BG[1] * lg;
    WB[i] = 255 * lw + BG[2] * lg;
  }
}

// one lobe of drop id into the buffers: its field out to reach Rq (Q4), at amp (Q8)
function lobe(id, cx, cy, Rq, amp) {
  const R2 = Rq * Rq;
  if (R2 < 64) return;
  const inv = Math.floor(1073741824 / R2);
  // past 0.82 of the reach the field is under a quarter of an edge's, too faint to show, so the loop stops there
  const Rc = (Rq * 838) >> 10, R2c = Rc * Rc;
  const y0 = (cy - Rc) >> 4, y1 = (cy + Rc) >> 4;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2c) continue;
    const row = (y & 127) << 6;
    const xs = (cx - Rc) >> 4, xe = (cx + Rc) >> 4;
    for (let x = xs; x <= xe; x++) {
      const dx = (x << 4) + 8 - cx, d2 = dx * dx + dy2;
      if (d2 >= R2c) continue;
      const k = amp === 256 ? KF[(d2 * inv) >>> 20] : (KF[(d2 * inv) >>> 20] * amp) >> 8;
      const o = row + (x & 63);
      // a drop's lobes never sum past 65535: a drop has two, and a merging partner lends its own
      // the first lobe at an LED this frame also clears what the frame keeps there, so only F1 is cleared
      // for the whole frame: the glints and the hungry cores fall inside their own drop's lobes
      if (F1[o] === 0) {
        F1[o] = k;
        I1[o] = id;
        F2[o] = 0;
        GL[o] = 0;
        HB[o] = 0;
        continue;
      }
      const i1 = I1[o];
      if (i1 === id) F1[o] += k;
      else if (I2[o] === id) {
        const v = F2[o] + k;
        if (v > F1[o]) {
          F2[o] = F1[o];
          I2[o] = i1;
          F1[o] = v;
          I1[o] = id;
        } else F2[o] = v;
      } else if (k > F1[o]) {
        F2[o] = F1[o];
        I2[o] = i1;
        F1[o] = k;
        I1[o] = id;
      } else if (k > F2[o]) {
        F2[o] = k;
        I2[o] = id;
      }
    }
  }
}

// a glint: the lamp focused by a drop, out to Rq (Q4)
function glint(cx, cy, Rq, amp) {
  const R2 = Rq * Rq;
  if (R2 < 64) return;
  const inv = Math.floor(1073741824 / R2);
  const y0 = (cy - Rq) >> 4, y1 = (cy + Rq) >> 4;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2) continue;
    const row = (y & 127) << 6;
    const xs = (cx - Rq) >> 4, xe = (cx + Rq) >> 4;
    for (let x = xs; x <= xe; x++) {
      const dx = (x << 4) + 8 - cx, d2 = dx * dx + dy2;
      if (d2 >= R2) continue;
      const k = (KG[(d2 * inv) >>> 22] * amp) >> 8;
      const o = row + (x & 63);
      if (k > GL[o]) GL[o] = k;
    }
  }
}

// the dim core of a hungry drop, out to Rq (Q4), at depth h (Q8)
function hunger(cx, cy, Rq, h) {
  const R2 = Rq * Rq;
  if (R2 < 64) return;
  const inv = Math.floor(1073741824 / R2);
  const y0 = (cy - Rq) >> 4, y1 = (cy + Rq) >> 4;
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2) continue;
    const row = (y & 127) << 6;
    const xs = (cx - Rq) >> 4, xe = (cx + Rq) >> 4;
    for (let x = xs; x <= xe; x++) {
      const dx = (x << 4) + 8 - cx, d2 = dx * dx + dy2;
      if (d2 >= R2) continue;
      let k = (KG[(d2 * inv) >>> 22] * h) >> 8;
      if (k > 255) k = 255;
      const o = row + (x & 63);
      if (k > HB[o]) HB[o] = k;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (s.k4 !== lastMode) {
    profiles(s.k4);
    lastMode = s.k4;
  }
  // the rest of the buffers are cleared LED by LED by the first lobe that reaches it
  F1.fill(0);
  const v = s.k4;
  const wd = v < 0 ? -v : 0, wp = v > 0 ? v : 0, wf = 256 - wd - wp;
  const gs = (40 * wf + 70 * wd + 40 * wp) >> 8; // the glint's strength
  const lc = cosQ(s.lamp), ls = sinQ(s.lamp);
  for (let i = 0; i < s.n; i++) {
    const id = s.FT[i] >= 0 ? s.FT[i] : i;
    const cx = ((s.X[i] >> 4) + (s.ox >> 8)) & 1023, cy = ((s.Y[i] >> 4) + (s.oy >> 8)) & 2047;
    const r = s.R[i] >> 4; // Q4
    const Rq = (r * RF) >> 8;
    const gx = (lc * r * 6) >> 18, gy = (ls * r * 6) >> 18; // the glint sits 0.37 of the radius toward the lamp
    if (s.P[i] > 0) {
      // a dividing drop: two lobes part along its axis and trade the mother's reach for a daughter's
      let p = s.P[i] >> 4;
      p = (p * p * (768 - 2 * p)) >> 16; // smoothstep, Q8
      const rc = radiusOf(s.V[i] >> 1) >> 4;
      const Rl = Rq + ((((rc * RF) >> 8) - Rq) * p >> 8);
      const sep = (((rc * at3([400, 330, 296], s.k3)) >> 8) * p) >> 8;
      const ex = (cosQ(s.AX[i]) * sep) >> 14, ey = (sinQ(s.AX[i]) * sep) >> 14;
      const amp = 128 + (p >> 1);
      lobe(id, cx + ex, cy + ey, Rl, amp);
      lobe(id, cx - ex, cy - ey, Rl, amp);
      const gr = (rc * 9) >> 4;
      const gx2 = (lc * rc * 6) >> 18, gy2 = (ls * rc * 6) >> 18;
      glint(cx + ex - gx2, cy + ey - gy2, gr, gs);
      glint(cx - ex - gx2, cy - ey - gy2, gr, gs);
    } else {
      const wo = s.WA[i] ? (((s.WA[i] * r) >> 8) * sinQ(s.WP[i])) >> 14 : 0;
      if (wo > 4 || wo < -4) {
        // a wobbling drop: two half lobes swing along its axis
        const ex = (cosQ(s.WX[i]) * wo) >> 14, ey = (sinQ(s.WX[i]) * wo) >> 14;
        lobe(id, cx + ex, cy + ey, Rq, 128);
        lobe(id, cx - ex, cy - ey, Rq, 128);
      } else lobe(id, cx, cy, Rq, 256);
      if (s.FT[i] < 0) glint(cx - gx, cy - gy, (r * 9) >> 4, gs);
    }
  }
  // a drop near its split goes hungry in the middle: its core dims, and in a dividing drop the waist
  const rsplit = splitRadius((s.k1 + 256) >> 1);
  for (let i = 0; i < s.n; i++) {
    if (s.FT[i] >= 0) continue;
    const rs = (rsplit * s.SJ[i]) >> 8, r0 = (rs * 154) >> 8;
    let h = s.P[i] > 0 ? 256 : s.R[i] > r0 ? Math.floor(((s.R[i] - r0) * 256) / (rs - r0)) : 0;
    if (h <= 0) continue;
    if (h > 256) h = 256;
    const cx = ((s.X[i] >> 4) + (s.ox >> 8)) & 1023, cy = ((s.Y[i] >> 4) + (s.oy >> 8)) & 2047;
    hunger(cx, cy, (s.R[i] * 3) >> 6, h);
  }
  // colours
  for (let i = 0; i < s.n; i++) {
    const d = s.DYE[i] * 3;
    CR[i] = RAMP[d];
    CG[i] = RAMP[d + 1];
    CB[i] = RAMP[d + 2];
  }
  const bgr = BG[0], bgg = BG[1], bgb = BG[2];
  // the fresh-fuel wave's ring in view, Q4
  const pcx = ((s.px >> 4) + (s.ox >> 8)) & 1023, pcy = ((s.py >> 4) + (s.oy >> 8)) & 2047, prq = s.pr >> 4;
  const pr2 = prq * prq, pband = prq * 192, pinv = prq > 0 ? Math.floor(1048576 / (2 * prq)) : 0;
  const qcx = ((s.qx >> 4) + (s.ox >> 8)) & 1023, qcy = ((s.qy >> 4) + (s.oy >> 8)) & 2047;
  const qa = s.qf > 0 ? s.qf * 3 : 0;
  for (let y = 0; y < H; y++) {
    const row = y << 6;
    const pdy = ((((y << 4) + 8 - pcy) + 1024) & 2047) - 1024;
    const qdy = ((((y << 4) + 8 - qcy) + 1024) & 2047) - 1024;
    // the rows the wave's ring and the pipette's flash reach
    const ring = s.pon && pdy * pdy < pr2 + pband, flash = qa && qdy * qdy < 65536;
    for (let x = 0; x < W; x++) {
      const o = row + x;
      const f = F1[o];
      let r = bgr, g = bgg, b = bgb;
      if (f >= 24) {
        let k = f >> 3;
        if (k > 1023) k = 1023;
        const id = I1[o];
        let lb = (LB[k] * HM[HB[o]]) >> 8;
        // two drops pressed together: the film between them dims the drops' light, not the ground
        if (F2[o] > FILM_LO && f < FILM_HI) lb = (lb * 90) >> 8;
        r = (CR[id] * lb + WR[k]) >> 8;
        g = (CG[id] * lb + WG[k]) >> 8;
        b = (CB[id] * lb + WB[k]) >> 8;
        const gl = GL[o];
        if (gl && f >= T0) {
          r += (gl * 250) >> 8;
          g += (gl * 244) >> 8;
          b += (gl * 226) >> 8;
        }
      }
      if (ring) {
        const dx = ((((x << 4) + 8 - pcx) + 512) & 1023) - 512;
        const d2 = dx * dx + pdy * pdy;
        let e = d2 - pr2;
        if (e < 0) e = -e;
        if (e < pband) {
          const w = PRING[(e * pinv) >> 20];
          r += (w * 18) >> 8;
          g += (w * 30) >> 8;
          b += (w * 34) >> 8;
        }
      }
      if (flash) {
        const dx = ((((x << 4) + 8 - qcx) + 512) & 1023) - 512;
        const d2 = dx * dx + qdy * qdy;
        if (d2 < 65536) {
          const w = ((65536 - d2) * qa) >> 16;
          r += w >> 1;
          g += w >> 1;
          b += w >> 1;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
