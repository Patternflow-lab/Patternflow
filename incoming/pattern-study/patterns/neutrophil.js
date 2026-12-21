// ===== Patternflow pattern =====
// Title:   Neutrophil
// Family:  phagocyte
// Idea:    A white blood cell crawls over the glass of a blood smear seen in dark field, throwing out veils of membrane toward the scent of bacteria and flowing into them, so it shoulders the red discs aside as it goes, while the rod bacteria lengthen and split into chains wherever it has not been, and each one it reaches is closed into the cell, flares and fades.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: David Rogers' 16 mm film of a neutrophil chasing a bacterium among red cells (Vanderbilt, 1950s) and the chemotaxis of white cells toward bacterial peptides; original code, pattern round 499.
// Round:   499
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Hunters=0..4, Scent=-1..1, Division=-1..1
//
// Knob 1: Crowd. How thick the blood is. At -1 a few red cells float apart and a white cell crosses the field in a straight run; at the opening they lie side by side; at 1 they pack the glass and every white cell has to shoulder its way through, slowly, leaving a lane behind it that closes again.
// Knob 2: Hunters. How many white cells crawl the field: 1 at 0, 2 at the opening, 4 at 4. New ones come into focus where they are; cells over the count go out of it.
// Knob 3: Scent. How far the bacteria's smell reaches, drawn as the faint green haze round them. At -1 it reaches a couple of LEDs and the white cells wander blind, finding bacteria only by bumping into them; at the opening a cell turns toward a colony a quarter of the panel away; at 1 every cell heads straight for the thickest colony on the glass.
// Knob 4: Division. How fast the bacteria grow and how many the glass can feed. At -1 they never divide and a pair or so drifts in at a time; at the opening one doubles in about ten seconds, slower as the free ones near thirty, so short chains stand wherever no white cell is near; at 1 they double every five seconds, up to nearly fifty, and colonies spread faster than the white cells can eat them.
//
// What the picture is. A drop of blood under a coverslip, lit from the side so only what scatters light shows: the red cells as warm rings with dim middles, the bacteria as green rods, and each white cell as a pale grey body with a bright rim, a three-lobed violet nucleus and a few granules. The plasma drifts slowly one way and then another, carrying red cells and bacteria with it; the white cells hold to the glass and crawl against it.
// The model. Integers, 60 steps a second, positions in 256ths of an LED on a field that wraps at its edges. A white cell's edge is 32 radii round its middle. About five times a second it puts out a veil, a bump on five neighbouring radii near its heading; every veil shrinks by a sixty-fourth a step, the edge draws out into a broad front, a waist and a narrow tail as the cell speeds up, the radii are scaled to keep its area, and the cell moves by the sum of its veils, slower once it holds three bacteria. Every fourth step it sums the bacteria's pulls, each weighed by the reach squared over the distance squared plus the reach squared, and a quarter as hard when another white cell is nearer that bacterium; its heading turns toward that sum, and the weaker the sum, the wider its veils scatter. Two white cells that touch turn away from each other. Red cells overlapping a white cell's edge are pushed out along the line between the middles and push the white cell back by an eighth; red cells hold apart on springs, bacteria hold apart too and swing into line with those within six LEDs, and bacteria slide out from under red cells. A bacterium splits when it has doubled its length, more slowly as the free ones near what the glass can feed, and new ones drift in a few together while few are free. A bacterium the edge reaches is taken in, drawn toward the middle and gone in eight seconds.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const PRE = 600; // steps before the first frame
const WQ = W << 8; // the field, in 256ths of an LED
const HQ = H << 8;
const NR = 100; // red cells at most
const NB = 56; // bacteria at most
const NH = 4; // white cells at most
const NK = 32; // radii round a white cell's edge
const R0 = 1792; // a white cell's radius, 7 LEDs
const RR = 1120; // a red cell's radius
const BL0 = 768; // a bacterium's length after it splits, 3 LEDs
const DIG = 480; // steps a bacterium lasts inside a white cell
const FULL = 3; // a white cell holding this many stops hunting
const HOLD = 5; // and it takes in no more than this
const TOUCH = 300; // white cells nearer than this, in 16ths of an LED, turn away from each other
const NGR = 16; // granules in a white cell
const BUMP = [256, 220, 140, 60]; // a veil across its radii
const RPN = 660;
const HZR = 8; // the scent's sprite reaches this many LEDs at most
const FOG = 96; // the scent never lights green past this
const RM = 16; // a white cell is drawn over a box this many LEDs each way at most
const NSQ = 1024;
const BPN = 330;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
// the angle off the vertical, 0..512, of a slope k/1024, 0 <= k <= 1024
const ATAN = new Int32Array(1025);
{
  let k = 0;
  for (let a = 0; a <= 512; a++) {
    const t = Math.floor((SIN[a] * 1024) / SIN[1024 - a]);
    while (k <= t && k <= 1024) ATAN[k++] = a;
  }
  while (k <= 1024) ATAN[k++] = 512;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let res = 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1);
  while (bit !== 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else res >>= 1;
    bit >>= 2;
  }
  return res;
}

// a raised parabola, squared: 256 at 0, 0 at w and past it
function bump(x, w) {
  if (x < 0) x = -x;
  if (x >= w) return 0;
  const b = 256 - Math.floor((x * x * 256) / (w * w));
  return (b * b) >> 8;
}

// the same by the squared distance against the squared width
function bump2(d2, w2) {
  if (d2 >= w2) return 0;
  const b = 256 - div(d2 * 256, w2);
  return (b * b) >> 8;
}

// a red cell's light by its squared distance, normalised to a radius of 70 sixteenths, a sixteenth at a time
const RP = new Int32Array(RPN);
for (let n = 0; n < RPN; n++) {
  const p = Math.floor((isqrt(n * 256) * 256) / 280); // radius in 256ths of the cell's
  const ring = p <= 220 ? bump(220 - p, 70) : bump(p - 220, 34);
  const fill = p < 220 ? 40 + ((bump(p - 96, 60) * 22) >> 8) : 0;
  RP[n] = ring > fill ? ring : fill;
}
// a bacterium's light by its squared distance from its axis, in 16ths of an LED, a quarter at a time
const BP = new Int32Array(BPN);
for (let n = 0; n < BPN; n++) {
  const d = isqrt(n * 4);
  BP[n] = d < 10 ? 256 : d < 16 ? 256 - (d - 10) * 30 : (76 * bump(d - 16, 20)) >> 8;
}
// a white cell's rim by depth inside its edge, 16ths of an LED, from 14 outside
const MEM = new Int32Array(40);
for (let e = -14; e < 26; e++) MEM[e + 14] = e < 4 ? bump(4 - e, 18) : bump(e - 4, 22);

const FB = new Uint8Array(W * H * 3);
const TMP = new Int32Array(NK);
// the heading of each LED round a white cell's middle, taken from the LED it falls in
const ANG = new Int32Array((2 * RM + 1) * (2 * RM + 1));
// square roots of 64ths, in 256ths, to be read between
const SQ = new Int32Array(NSQ + 1);

// the heading of (dx, dy): 0 up, 1024 right, 2048 down, 3072 left
function angleOf(dx, dy) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax <= ay) a = ATAN[Math.floor((ax * 1024) / ay)];
  else a = 1024 - ATAN[Math.floor((ay * 1024) / ax)];
  if (dy <= 0) return dx >= 0 ? a : (4096 - a) & 4095;
  return dx >= 0 ? 2048 - a : 2048 + a;
}

for (let v = -RM; v <= RM; v++) for (let u = -RM; u <= RM; u++) ANG[(v + RM) * (2 * RM + 1) + u + RM] = angleOf(u, v);
for (let n = 0; n <= NSQ; n++) SQ[n] = isqrt(n * 16384);

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// a shift that rounds toward zero, so neither way is favoured
const sh = (v, k) => (v < 0 ? -(-v >> k) : v >> k);
const ease = (v, t, k) => {
  let d = sh(t - v, k);
  if (d === 0 && t !== v) d = t > v ? 1 : -1;
  return v + d;
};
// the shortest way across the wrapping field
const wdx = (d) => ((d + (WQ >> 1)) & (WQ - 1)) - (WQ >> 1);
const wdy = (d) => ((d + (HQ >> 1)) & (HQ - 1)) - (HQ >> 1);
const div = (a, b) => Math.trunc(a / b);

// a red cell drawn once for each of three sizes and a quarter LED of offset each way, 11 by 11 LEDs, lit from the upper left
const SPR = new Uint8Array(3 * 16 * 121);
for (let k = 0; k < 3; k++) {
  const r = 1080 + k * 40;
  const sc = div(RR * RR, (r * r) >> 8);
  for (let q = 0; q < 16; q++) {
    const fx = (q & 3) * 64 + 32;
    const fy = (q >> 2) * 64 + 32;
    for (let v = -5; v <= 5; v++) {
      for (let u = -5; u <= 5; u++) {
        const dx = ((u << 8) + 128 - fx) >> 4;
        const dy = ((v << 8) + 128 - fy) >> 4;
        const n = ((dx * dx + dy * dy) * sc) >> 12;
        let I = 0;
        if (n < RPN) {
          I = (RP[n] * (256 + clamp(-dx - dy, -80, 80))) >> 8;
          if (I > 255) I = 255;
        }
        SPR[(k * 16 + q) * 121 + (v + 5) * 11 + u + 5] = I;
      }
    }
  }
}
// where each row of each of them starts and ends
const SPRX = new Int32Array(3 * 16 * 11 * 2);
for (let t = 0; t < 48 * 11; t++) {
  let lo = 6;
  let hi = -6;
  for (let u = -5; u <= 5; u++) {
    if (SPR[t * 11 + u + 5] === 0) continue;
    if (u < lo) lo = u;
    if (u > hi) hi = u;
  }
  SPRX[t * 2] = lo;
  SPRX[t * 2 + 1] = hi;
}

// red cells by square, 16 LEDs a side, 4 across and 8 down, so a cell meets only the cells of the squares round its own
const GHEAD = new Int32Array(32);
const GNEXT = new Int32Array(NR);
const GCELL = new Int32Array(NR);
function grid(st) {
  GHEAD.fill(-1);
  for (let i = 0; i < NR; i++) {
    if (st.ra[i] === 0) continue;
    const c = ((st.ry[i] >> 12) << 2) + (st.rx[i] >> 12);
    GCELL[i] = c;
    GNEXT[i] = GHEAD[c];
    GHEAD[c] = i;
  }
}
// the nine squares round each square
const AROUND = new Int32Array(32 * 9);
for (let c = 0; c < 32; c++)
  for (let n = 0; n < 9; n++) AROUND[c * 9 + n] = ((((c >> 2) + div(n, 3) - 1) & 7) << 2) + (((c & 3) + (n % 3) - 1) & 3);

function pairRed(st, i, j) {
  const lim = (st.rr[i] + st.rr[j] - 96) >> 4;
  const dx = wdx(st.rx[j] - st.rx[i]) >> 4;
  if (dx >= lim || dx <= -lim) return;
  const dy = wdy(st.ry[j] - st.ry[i]) >> 4;
  if (dy >= lim || dy <= -lim) return;
  const l2 = lim * lim;
  const d2 = dx * dx + dy * dy;
  if (d2 >= l2) return;
  // a quarter of the overlap each, near enough, without a square root
  const px = div(dx * (l2 - d2) * 2, l2);
  const py = div(dy * (l2 - d2) * 2, l2);
  st.rx[i] = (st.rx[i] - px) & (WQ - 1);
  st.ry[i] = (st.ry[i] - py) & (HQ - 1);
  st.rx[j] = (st.rx[j] + px) & (WQ - 1);
  st.ry[j] = (st.ry[j] + py) & (HQ - 1);
}

function newState() {
  return {
    init: false,
    seed: 1,
    n: 0,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    // the plasma's drift, 65536ths of an LED a step, and what is left over of it
    fvx: 0,
    fvy: 0,
    ftx: 0,
    fty: 0,
    fT: 0,
    fax: 0,
    fay: 0,
    bT: 0,
    nf: 0, // bacteria free at the end of the last step
    // red cells
    ra: new Int32Array(NR),
    rx: new Int32Array(NR),
    ry: new Int32Array(NR),
    rvx: new Int32Array(NR),
    rvy: new Int32Array(NR),
    rr: new Int32Array(NR),
    rk: new Int32Array(NR),
    rt: new Int32Array(NR),
    // bacteria: 0 none, 1 free, 2 inside a white cell
    bs: new Int32Array(NB),
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    ba: new Int32Array(NB),
    bp: new Int32Array(NB),
    bg: new Int32Array(NB),
    bt: new Int32Array(NB),
    bh: new Int32Array(NB),
    box: new Int32Array(NB),
    boy: new Int32Array(NB),
    // white cells
    ha: new Int32Array(NH),
    hx: new Int32Array(NH),
    hy: new Int32Array(NH),
    hd: new Int32Array(NH),
    hT: new Int32Array(NH),
    hold: new Int32Array(NH),
    hph: new Int32Array(NH),
    hnx: new Int32Array(NH),
    hny: new Int32Array(NH),
    hnd: new Int32Array(NH),
    pol: new Int32Array(NH), // how drawn out along its heading, 0..256
    hgx: new Int32Array(NH), // the bacteria's pull, as last summed
    hgy: new Int32Array(NH),
    pa: new Int32Array(NH * NK),
    pr: new Int32Array(NH * NK),
    gq: new Int32Array(NH * NGR), // granules: angle and depth
    gp: new Int32Array(NH * NGR),
    gt: new Int32Array(NH * NGR), // and how far through its glint
  };
}

function readKnobs(st, kv) {
  st.k1 = clamp(Math.floor(kv[0] * 4096), -4096, 4096);
  st.k2 = clamp(Math.floor(kv[1] * 2048), 0, 8192);
  st.k3 = clamp(Math.floor(kv[2] * 4096), -4096, 4096);
  st.k4 = clamp(Math.floor(kv[3] * 4096), -4096, 4096);
}

// 10 at -1, 55 at the opening, 100 at 1
const redsOf = (st) => 10 + (((st.k1 + 4096) * 90) >> 13);
// 1 at 0, 2 at the opening, 4 at 4
const huntersOf = (st) => 1 + ((st.k2 * 3) >> 13);
// the scent's reach in 16ths of an LED: 2 LEDs at -1, 16 at the opening, 60 at 1
const reachOf = (st) => {
  const e = (st.k3 + 4096) >> 5;
  return 32 + ((e * e * 928) >> 16);
};
// growth a step, in 65536ths of a doubling: none at -1, one in 10 s at the opening, 5 s at 1
const growOf = (st) => ((st.k4 + 4096) * 218) >> 13;
// the glass feeds 8 free bacteria at -1, 29 at the opening, 48 at 1, and they split slower as they near that
const roomOf = (st) => 8 + (((st.k4 + 4096) * 40) >> 13);
// more drift in, a few together, while fewer than 2 at -1, 7 at the opening, 12 at 1 are free
const fewOf = (st) => 2 + (((st.k4 + 4096) * 10) >> 13);

function placeRed(st, i) {
  st.rx[i] = rndInt(st, WQ);
  st.ry[i] = rndInt(st, HQ);
  st.rvx[i] = 0;
  st.rvy[i] = 0;
  const k = rndInt(st, 3);
  st.rk[i] = k;
  st.rr[i] = 1080 + k * 40;
  st.rt[i] = rndInt(st, 256);
}

function placeHunter(st, h) {
  st.hx[h] = rndInt(st, WQ);
  st.hy[h] = rndInt(st, HQ);
  st.hd[h] = rndInt(st, 4096);
  st.hnd[h] = st.hd[h];
  st.hT[h] = 0;
  st.hold[h] = 0;
  st.hnx[h] = 0;
  st.hny[h] = 0;
  st.pol[h] = 0;
  st.hgx[h] = 0;
  st.hgy[h] = 0;
  const o = h * NK;
  for (let k = 0; k < NK; k++) {
    st.pa[o + k] = 0;
    st.pr[o + k] = R0;
  }
  for (let g = 0; g < NGR; g++) {
    st.gq[h * NGR + g] = rndInt(st, 4096);
    st.gp[h * NGR + g] = 60 + rndInt(st, 140);
    st.gt[h * NGR + g] = rndInt(st, 4096);
  }
}

function placeBug(st, j, x, y, a) {
  st.bs[j] = 1;
  st.bx[j] = x;
  st.by[j] = y;
  st.ba[j] = a;
  st.bp[j] = rndInt(st, 6000);
  st.bg[j] = 200 + rndInt(st, 113);
  st.bt[j] = 0;
}

// a white cell's radius at heading th, in 256ths of an LED
function radiusAt(st, o, th) {
  const k = th >> 7;
  const f = th & 127;
  const r0 = st.pr[o + k];
  const r1 = st.pr[o + ((k + 1) & (NK - 1))];
  return r0 + ((((r1 - r0) * f) >> 7));
}

function divide(st, j) {
  let k = 0;
  while (k < NB && st.bs[k] !== 0) k++;
  if (k === NB) {
    st.bp[j] = 65535;
    return;
  }
  const ux = SIN[st.ba[j]];
  const uy = -SIN[(st.ba[j] + 1024) & 4095];
  const ox = (ux * (BL0 >> 1)) >> 14;
  const oy = (uy * (BL0 >> 1)) >> 14;
  placeBug(st, k, (st.bx[j] + ox) & (WQ - 1), (st.by[j] + oy) & (HQ - 1), (st.ba[j] + rndInt(st, 161) - 80) & 4095);
  st.bt[k] = 256;
  st.bx[j] = (st.bx[j] - ox) & (WQ - 1);
  st.by[j] = (st.by[j] - oy) & (HQ - 1);
  st.ba[j] = (st.ba[j] + rndInt(st, 161) - 80) & 4095;
  st.bp[j] = rndInt(st, 6000);
}

function hunt(st, h, reach) {
  const o = h * NK;
  // the bacteria's pull, summed afresh every fourth step
  if (((st.n + h) & 3) === 0) {
    let gx = 0;
    let gy = 0;
    if (st.hold[h] < FULL) {
      const L2 = reach * reach;
      for (let j = 0; j < NB; j++) {
        if (st.bs[j] !== 1) continue;
        const dx = wdx(st.bx[j] - st.hx[h]) >> 4;
        const dy = wdy(st.by[j] - st.hy[h]) >> 4;
        const d2 = dx * dx + dy * dy;
        const d = isqrt(d2) + 1;
        let w = div(L2 << 8, d2 + L2);
        // a bacterium another white cell is nearer to pulls a quarter as hard
        for (let g = 0; g < NH; g++) {
          if (g === h || st.ha[g] === 0) continue;
          const ex = wdx(st.bx[j] - st.hx[g]) >> 4;
          const ey = wdy(st.by[j] - st.hy[g]) >> 4;
          if (ex * ex + ey * ey < d2) {
            w >>= 2;
            break;
          }
        }
        gx += div(w * dx, d);
        gy += div(w * dy, d);
      }
    }
    st.hgx[h] = gx;
    st.hgy[h] = gy;
  }
  const gx = st.hgx[h];
  const gy = st.hgy[h];
  const gm = isqrt(gx * gx + gy * gy);
  let spread = 900;
  if (gm > 20) {
    const t = angleOf(gx, gy);
    const dd = ((t - st.hd[h] + 2048) & 4095) - 2048;
    const c = gm > 256 ? 256 : gm;
    st.hd[h] = (st.hd[h] + sh(dd * c, 12)) & 4095;
    spread = 900 - c * 3;
  }
  st.hd[h] = (st.hd[h] + rndInt(st, 49) - 24) & 4095;
  // veils shrink, and a new one goes out
  for (let k = 0; k < NK; k++) {
    const a = st.pa[o + k];
    st.pa[o + k] = a - (a >> 6) - (a > 0 ? 1 : 0);
  }
  if (--st.hT[h] <= 0) {
    st.hT[h] = 6 + rndInt(st, 12);
    const at = (st.hd[h] + rndInt(st, spread * 2 + 1) - spread) & 4095;
    const kc = (at + 64) >> 7;
    const amp = 360 + rndInt(st, 360);
    for (let j = -2; j <= 2; j++) {
      const k = (kc + j) & (NK - 1);
      const v = st.pa[o + k] + ((amp * BUMP[j < 0 ? -j : j]) >> 8);
      st.pa[o + k] = v > 1600 ? 1600 : v;
    }
  }
  // the edge: veils out, the tail drawn in, a ripple, then scaled to keep the area
  st.hph[h] = (st.hph[h] + 7) & 4095;
  let S = 0;
  for (let k = 0; k < NK; k++) {
    const th = k << 7;
    const c1 = SIN[(th - st.hd[h] + 1024) & 4095];
    const c2 = SIN[((th - st.hd[h]) * 2 + 1024) & 4095];
    let r = R0 + st.pa[o + k] + ((SIN[(th * 5 + st.hph[h]) & 4095] * 40) >> 14);
    // a broad front, a waist, and a narrow tail behind
    let shape = ((c2 * 200) >> 14) + (c1 > 0 ? (c1 * 260) >> 14 : 0);
    if (c1 < 0) {
      let t = -c1 >> 6;
      t = (t * t) >> 8;
      t = (t * t) >> 8;
      t = (t * t) >> 8;
      shape += (t * 560) >> 8;
    }
    r += (shape * st.pol[h]) >> 8;
    TMP[k] = r;
    S += r * r;
  }
  const q = div(NK * R0 * R0 * 16, S >> 4);
  const f = isqrt(q << 8);
  for (let k = 0; k < NK; k++) TMP[k] = (TMP[k] * f) >> 8;
  for (let k = 0; k < NK; k++) st.pr[o + k] = (TMP[(k + NK - 1) & (NK - 1)] + 2 * TMP[k] + TMP[(k + 1) & (NK - 1)]) >> 2;
  // the cell flows into its veils
  let vx = 0;
  let vy = 0;
  for (let k = 0; k < NK; k++) {
    const th = k << 7;
    const a = st.pa[o + k];
    vx += (a * SIN[th]) >> 8;
    vy -= (a * SIN[(th + 1024) & 4095]) >> 8;
  }
  const sp = st.hold[h] >= FULL ? 30 : 56;
  const mvx = sh(vx * sp, 20);
  const mvy = sh(vy * sp, 20);
  st.hx[h] = (st.hx[h] + mvx) & (WQ - 1);
  st.hy[h] = (st.hy[h] + mvy) & (HQ - 1);
  // the faster it goes, the longer it draws out
  const v = isqrt(mvx * mvx + mvy * mvy);
  st.pol[h] = ease(st.pol[h], v * 40 > 256 ? 256 : v * 40, 6);
  // the nucleus lags behind the heading and sits toward the rear
  const nd = ((st.hd[h] - st.hnd[h] + 2048) & 4095) - 2048;
  st.hnd[h] = (st.hnd[h] + sh(nd, 6)) & 4095;
  st.hnx[h] = ease(st.hnx[h], -((SIN[st.hd[h]] * 420) >> 14), 6);
  st.hny[h] = ease(st.hny[h], (SIN[(st.hd[h] + 1024) & 4095] * 420) >> 14, 6);
  // granules stir
  for (let g = 0; g < NGR; g++) {
    const i = h * NGR + g;
    st.gq[i] = (st.gq[i] + rndInt(st, 21) - 10) & 4095;
    st.gp[i] = clamp(st.gp[i] + rndInt(st, 7) - 3, 50, 190);
    st.gt[i] = (st.gt[i] + 30 + g * 5) & 4095;
  }
}

// red cells overlapping a white cell's edge are pushed out, and push it back a little
function shoulder(st, h) {
  const o = h * NK;
  let rmax = 0;
  for (let k = 0; k < NK; k++) if (st.pr[o + k] > rmax) rmax = st.pr[o + k];
  for (let i = 0; i < NR; i++) {
    if (st.ra[i] === 0) continue;
    const dx = wdx(st.rx[i] - st.hx[h]) >> 4;
    const dy = wdy(st.ry[i] - st.hy[h]) >> 4;
    const lim = (rmax + st.rr[i]) >> 4;
    if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 >= lim * lim) continue;
    let d = isqrt(d2);
    let ux = dx;
    let uy = dy;
    if (d === 0) {
      d = 1;
      ux = 1;
    }
    const rb = radiusAt(st, o, angleOf(ux, uy));
    const ov = ((rb + st.rr[i] - 360) >> 4) - d;
    if (ov <= 0) continue;
    const px = div(ux * ov * 12, d);
    const py = div(uy * ov * 12, d);
    st.rx[i] = (st.rx[i] + px) & (WQ - 1);
    st.ry[i] = (st.ry[i] + py) & (HQ - 1);
    st.hx[h] = (st.hx[h] - sh(px, 3)) & (WQ - 1);
    st.hy[h] = (st.hy[h] - sh(py, 3)) & (HQ - 1);
  }
}

function step(st) {
  st.n = (st.n + 1) & 1023;
  const nR = redsOf(st);
  const nH = huntersOf(st);
  const reach = reachOf(st);
  const room = roomOf(st);
  const grow = st.nf < room ? ((growOf(st) * (room - st.nf)) / room) | 0 : 0;
  // the plasma drifts one way, then turns to another
  if (--st.fT <= 0) {
    st.fT = 600 + rndInt(st, 900);
    const a = rndInt(st, 4096);
    const m = 160 + rndInt(st, 420);
    st.ftx = (SIN[a] * m) >> 14;
    st.fty = (-SIN[(a + 1024) & 4095] * m) >> 14;
  }
  st.fvx = ease(st.fvx, st.ftx, 7);
  st.fvy = ease(st.fvy, st.fty, 7);
  st.fax += st.fvx;
  st.fay += st.fvy;
  const mx = st.fax >> 8;
  const my = st.fay >> 8;
  st.fax -= mx << 8;
  st.fay -= my << 8;
  // red cells come into focus or go out of it, drift and jostle
  for (let i = 0; i < NR; i++) {
    if (i < nR) {
      if (st.ra[i] === 0) placeRed(st, i);
      st.ra[i] = st.ra[i] + 4 > 256 ? 256 : st.ra[i] + 4;
    } else if (st.ra[i] > 0) st.ra[i] = st.ra[i] - 4 < 0 ? 0 : st.ra[i] - 4;
    if (st.ra[i] === 0) continue;
    st.rvx[i] += rndInt(st, 5) - 2 - sh(st.rvx[i], 6);
    st.rvy[i] += rndInt(st, 5) - 2 - sh(st.rvy[i], 6);
    st.rx[i] = (st.rx[i] + mx + sh(st.rvx[i], 4)) & (WQ - 1);
    st.ry[i] = (st.ry[i] + my + sh(st.rvy[i], 4)) & (HQ - 1);
  }
  // white cells
  for (let h = 0; h < NH; h++) {
    if (h < nH) {
      if (st.ha[h] === 0) placeHunter(st, h);
      st.ha[h] = st.ha[h] + 4 > 256 ? 256 : st.ha[h] + 4;
    } else if (st.ha[h] > 0) {
      st.ha[h] = st.ha[h] - 4 < 0 ? 0 : st.ha[h] - 4;
      if (st.ha[h] === 0) {
        for (let j = 0; j < NB; j++) if (st.bs[j] === 2 && st.bh[j] === h) st.bs[j] = 0;
      }
    }
    if (st.ha[h] === 0) continue;
    hunt(st, h, reach);
    shoulder(st, h);
  }
  // white cells keep apart
  for (let h = 0; h < NH; h++) {
    if (st.ha[h] === 0) continue;
    for (let g = h + 1; g < NH; g++) {
      if (st.ha[g] === 0) continue;
      const dx = wdx(st.hx[g] - st.hx[h]) >> 4;
      const dy = wdy(st.hy[g] - st.hy[h]) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= TOUCH * TOUCH) continue;
      // two white cells that touch turn away from each other
      const away = angleOf(dx, dy);
      const th = ((away + 2048 - st.hd[h] + 2048) & 4095) - 2048;
      const tg = ((away - st.hd[g] + 2048) & 4095) - 2048;
      st.hd[h] = (st.hd[h] + sh(th, 4)) & 4095;
      st.hd[g] = (st.hd[g] + sh(tg, 4)) & 4095;
      const lim = R0 >> 3;
      if (d2 >= lim * lim) continue;
      const d = isqrt(d2) + 1;
      const ov = lim - d;
      const px = div(dx * ov * 6, d);
      const py = div(dy * ov * 6, d);
      st.hx[h] = (st.hx[h] - px) & (WQ - 1);
      st.hy[h] = (st.hy[h] - py) & (HQ - 1);
      st.hx[g] = (st.hx[g] + px) & (WQ - 1);
      st.hy[g] = (st.hy[g] + py) & (HQ - 1);
    }
  }
  // red cells keep apart
  grid(st);
  for (let i = 0; i < NR; i++) {
    if (st.ra[i] === 0) continue;
    const c9 = GCELL[i] * 9;
    for (let n = 0; n < 9; n++) for (let j = GHEAD[AROUND[c9 + n]]; j > i; j = GNEXT[j]) pairRed(st, i, j);
  }
  // bacteria drift, grow and split
  let free = 0;
  for (let j = 0; j < NB; j++) {
    if (st.bs[j] !== 1) continue;
    free++;
    st.bx[j] = (st.bx[j] + mx + rndInt(st, 5) - 2) & (WQ - 1);
    st.by[j] = (st.by[j] + my + rndInt(st, 5) - 2) & (HQ - 1);
    st.ba[j] = (st.ba[j] + rndInt(st, 9) - 4) & 4095;
    if (st.bt[j] < 256) st.bt[j] += 4;
    st.bp[j] += (grow * st.bg[j]) >> 8;
    if (st.bp[j] >= 65536) divide(st, j);
  }
  st.nf = free;
  for (let j = 0; j < NB; j++) {
    if (st.bs[j] !== 1) continue;
    // apart from each other
    for (let k = j + 1; k < NB; k++) {
      if (st.bs[k] !== 1) continue;
      const dx = wdx(st.bx[k] - st.bx[j]) >> 4;
      const dy = wdy(st.by[k] - st.by[j]) >> 4;
      if (dx >= 96 || dx <= -96 || dy >= 96 || dy <= -96) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 9216) continue;
      // rods lying near each other swing into line, so a colony reads as rods
      const da = (((st.ba[k] - st.ba[j] + 1024) & 2047) - 1024);
      st.ba[j] = (st.ba[j] + sh(da, 5)) & 4095;
      st.ba[k] = (st.ba[k] - sh(da, 5)) & 4095;
      if (d2 >= 2500) continue;
      const px = div(dx * (2500 - d2) * 3, 5000);
      const py = div(dy * (2500 - d2) * 3, 5000);
      st.bx[j] = (st.bx[j] - px) & (WQ - 1);
      st.by[j] = (st.by[j] - py) & (HQ - 1);
      st.bx[k] = (st.bx[k] + px) & (WQ - 1);
      st.by[k] = (st.by[k] + py) & (HQ - 1);
    }
    // out from under red cells
    const c9 = (((st.by[j] >> 12) << 2) + (st.bx[j] >> 12)) * 9;
    for (let n = 0; n < 9; n++) {
      for (let i = GHEAD[AROUND[c9 + n]]; i >= 0; i = GNEXT[i]) {
        const lim = (st.rr[i] >> 4) - 6;
        const dx = wdx(st.bx[j] - st.rx[i]) >> 4;
        if (dx >= lim || dx <= -lim) continue;
        const dy = wdy(st.by[j] - st.ry[i]) >> 4;
        if (dy >= lim || dy <= -lim) continue;
        const l2 = lim * lim;
        const d2 = dx * dx + dy * dy;
        if (d2 >= l2) continue;
        st.bx[j] = (st.bx[j] + div(dx * (l2 - d2) * 2, l2)) & (WQ - 1);
        st.by[j] = (st.by[j] + div(dy * (l2 - d2) * 2, l2)) & (HQ - 1);
      }
    }
    // taken in by a white cell's edge
    for (let h = 0; h < NH; h++) {
      if (st.ha[h] < 128 || st.bt[j] < 128 || st.hold[h] >= HOLD) continue;
      const dx = wdx(st.bx[j] - st.hx[h]) >> 4;
      const dy = wdy(st.by[j] - st.hy[h]) >> 4;
      if (dx >= 260 || dx <= -260 || dy >= 260 || dy <= -260) continue;
      const d = isqrt(dx * dx + dy * dy);
      const rb = radiusAt(st, h * NK, angleOf(dx, dy)) >> 4;
      if (d >= rb + 8) continue;
      st.bs[j] = 2;
      st.bh[j] = h;
      st.box[j] = dx << 4;
      st.boy[j] = dy << 4;
      st.bt[j] = 0;
      st.hold[h]++;
      break;
    }
  }
  // bacteria inside a white cell are drawn toward its middle and go
  for (let j = 0; j < NB; j++) {
    if (st.bs[j] !== 2) continue;
    st.bt[j]++;
    const ox = st.box[j] >> 4;
    const oy = st.boy[j] >> 4;
    if (ox * ox + oy * oy > 2500) {
      st.box[j] -= sh(st.box[j], 6);
      st.boy[j] -= sh(st.boy[j], 6);
    }
    st.ba[j] = (st.ba[j] + 3) & 4095;
    if (st.bt[j] >= DIG) {
      st.bs[j] = 0;
      st.hold[st.bh[j]]--;
    }
  }
  // a new bacterium drifts in while few are free
  if (free < fewOf(st) && --st.bT <= 0) {
    st.bT = 90 + rndInt(st, 90);
    const x = rndInt(st, WQ);
    const y = rndInt(st, HQ);
    const n = 2 + rndInt(st, 3);
    for (let c = 0; c < n; c++) {
      let k = 0;
      while (k < NB && st.bs[k] !== 0) k++;
      if (k === NB) break;
      placeBug(st, k, (x + rndInt(st, 1537) - 768) & (WQ - 1), (y + rndInt(st, 1537) - 768) & (HQ - 1), rndInt(st, 4096));
    }
  }
}

function begin(st) {
  st.seed = rnd32() || 1;
  for (let s = 0; s < PRE; s++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function add(x, y, r, g, b, a) {
  const p = (((y & (H - 1)) * W + (x & (W - 1))) * 3) | 0;
  const R = FB[p] + ((r * a) >> 8);
  const G = FB[p + 1] + ((g * a) >> 8);
  const B = FB[p + 2] + ((b * a) >> 8);
  FB[p] = R > 255 ? 255 : R;
  FB[p + 1] = G > 255 ? 255 : G;
  FB[p + 2] = B > 255 ? 255 : B;
}
// a rod lights a pixel to its own colour and no further, so a heap of them stays green
function lit(x, y, r, g, b, a) {
  const p = (((y & (H - 1)) * W + (x & (W - 1))) * 3) | 0;
  const R = (r * a) >> 8;
  const G = (g * a) >> 8;
  const B = (b * a) >> 8;
  if (R > FB[p]) FB[p] = R;
  if (G > FB[p + 1]) FB[p + 1] = G;
  if (B > FB[p + 2]) FB[p + 2] = B;
}
// the scent piles up where bacteria crowd but never past a dim green
function fog(x, y, a) {
  const p = (((y & (H - 1)) * W + (x & (W - 1))) * 3) | 0;
  let G = FB[p + 1] + ((140 * a) >> 8);
  if (G > FOG) G = FOG;
  FB[p] = (G * 73) >> 8;
  FB[p + 1] = G;
  FB[p + 2] = (G * 164) >> 8;
}
function mix(x, y, r, g, b, a) {
  const p = (((y & (H - 1)) * W + (x & (W - 1))) * 3) | 0;
  FB[p] += ((r - FB[p]) * a) >> 8;
  FB[p + 1] += ((g - FB[p + 1]) * a) >> 8;
  FB[p + 2] += ((b - FB[p + 2]) * a) >> 8;
}
// the scent round a free bacterium, faint green, worked out again only when the reach turns
const HZ = new Int32Array((2 * HZR + 1) * (2 * HZR + 1));
let hzReach = -1;
let hzR = 2;
const HZX = new Int32Array(2 * HZR + 1); // how far each row of it reaches
function hazeSprite(reach) {
  hzReach = reach;
  hzR = clamp(reach >> 4, 2, HZR);
  const L2 = reach * reach;
  const R16 = hzR << 4;
  HZX.fill(-1);
  for (let v = -HZR; v <= HZR; v++) {
    for (let u = -HZR; u <= HZR; u++) {
      const d2 = (u * u + v * v) << 8;
      let z = 0;
      if (d2 < R16 * R16) z = (((div(L2 << 8, d2 + L2) * bump2(d2, R16 * R16)) >> 8) * 56) >> 8;
      HZ[(v + HZR) * (2 * HZR + 1) + u + HZR] = z;
      if (z > 0 && u > HZX[v + HZR]) HZX[v + HZR] = u;
    }
  }
}
function haze(st, j) {
  const R = hzR;
  const X0 = st.bx[j] >> 8;
  const Y0 = st.by[j] >> 8;
  const a = st.bt[j];
  for (let v = -R; v <= R; v++) {
    const row = (v + HZR) * (2 * HZR + 1) + HZR;
    const e = HZX[v + HZR];
    for (let u = -e; u <= e; u++) fog(X0 + u, Y0 + v, (HZ[row + u] * a) >> 8);
  }
}

function red(st, i) {
  const a = st.ra[i];
  const cx = st.rx[i];
  const cy = st.ry[i];
  const X0 = cx >> 8;
  const Y0 = cy >> 8;
  const sp = st.rk[i] * 16 + (((cy & 255) >> 6) << 2) + ((cx & 255) >> 6);
  const t = st.rt[i];
  const cg = 70 + ((t * 36) >> 8);
  const cb = 46 + ((t * 18) >> 8);
  for (let v = -5; v <= 5; v++) {
    const line = sp * 11 + v + 5;
    const row = line * 11 + 5;
    const hi = SPRX[line * 2 + 1];
    const yw = ((Y0 + v) & (H - 1)) * W;
    for (let u = SPRX[line * 2]; u <= hi; u++) {
      const I = (SPR[row + u] * a) >> 8;
      const p = (yw + ((X0 + u) & (W - 1))) * 3;
      const r = (255 * I) >> 8;
      const g = (cg * I) >> 8;
      const b = (cb * I) >> 8;
      if (r > FB[p]) FB[p] = r;
      if (g > FB[p + 1]) FB[p + 1] = g;
      if (b > FB[p + 2]) FB[p + 2] = b;
    }
  }
}

// a rod round its axis, centre (cx, cy) in 256ths, length len
function rod(cx, cy, ang, len, r, g, b, a, pinch) {
  const ux = SIN[ang];
  const uy = -SIN[(ang + 1024) & 4095];
  const hl = len >> 5;
  const R = (len >> 9) + 3;
  const X0 = cx >> 8;
  const Y0 = cy >> 8;
  for (let v = -R; v <= R; v++) {
    for (let u = -R; u <= R; u++) {
      const dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const t = (dx * ux + dy * uy) >> 14;
      const s = (dy * ux - dx * uy) >> 14;
      let q = (t < 0 ? -t : t) - hl;
      if (q < 0) q = 0;
      const n = (q * q + s * s) >> 2;
      if (n >= BPN) continue;
      let I = BP[n];
      if (pinch > 0 && t > -6 && t < 6) I = (I * (256 - pinch)) >> 8;
      lit(X0 + u, Y0 + v, r, g, b, (I * a) >> 8);
    }
  }
}

function bug(st, j) {
  const len = BL0 + ((BL0 * (st.bp[j] >> 4)) >> 12);
  const pinch = st.bp[j] > 52000 ? ((st.bp[j] - 52000) * 170) >> 14 : 0;
  rod(st.bx[j], st.by[j], st.ba[j], len, 80, 255, 120, st.bt[j], pinch);
}

function hunter(st, h) {
  const a = st.ha[h];
  const o = h * NK;
  let rmax = 0;
  let rmin = 1 << 20;
  for (let k = 0; k < NK; k++) {
    const r = st.pr[o + k];
    if (r > rmax) rmax = r;
    if (r < rmin) rmin = r;
  }
  const R = (rmax >> 8) + 2 > RM ? RM : (rmax >> 8) + 2;
  const hd = st.hd[h];
  const ph = st.hph[h] * 3;
  const cx = st.hx[h];
  const cy = st.hy[h];
  const X0 = cx >> 8;
  const Y0 = cy >> 8;
  // inside the inner circle the rim is out of reach and no veil runs; past the outer one nothing shows
  const rin = (rmin >> 4) - 40;
  const in2 = rin > 0 ? rin * rin : -1;
  const rout = (rmax >> 4) + 14 > 255 ? 255 : (rmax >> 4) + 14;
  const out2 = rout * rout;
  for (let v = -R; v <= R; v++) {
    const arow = (v + RM) * (2 * RM + 1) + RM;
    for (let u = -R; u <= R; u++) {
      const dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= out2) continue;
      if (d2 < in2) {
        mix(X0 + u, Y0 + v, 62, 68, 98, a);
        continue;
      }
      const n = d2 >> 6;
      const d = (SQ[n] + (((SQ[n + 1] - SQ[n]) * (d2 & 63)) >> 6)) >> 4;
      const th = ANG[arow + u];
      const rb = radiusAt(st, o, th) >> 4;
      const e = rb - d;
      if (e < -14) continue;
      // the rim is brightest and ruffled across the front, faint along the tail
      const c = SIN[(th - hd + 1024) & 4095];
      const front = c > 0 ? c >> 6 : 0;
      const wob = (SIN[(th * 7 + ph) & 4095] + 16384) >> 7;
      let m = e < 26 ? MEM[e + 14] : 0;
      m = (m * (90 + ((front * 166) >> 8))) >> 8;
      m = (m * (256 - ((front * wob) >> 9))) >> 8;
      if (e >= 0) {
        // the body, and a thin dim veil where the edge has run out ahead of it
        const k = th >> 7;
        const veil = st.pa[o + k] >> 4 > 40 ? 40 : st.pa[o + k] >> 4;
        let r = 62;
        let g = 68;
        let b = 98;
        if (e < veil) {
          r = 26;
          g = 30;
          b = 48;
        }
        r += (215 * m) >> 8;
        g += (225 * m) >> 8;
        b += (255 * m) >> 8;
        mix(X0 + u, Y0 + v, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, a);
      } else {
        add(X0 + u, Y0 + v, 170, 180, 230, (m * a) >> 8);
      }
    }
  }
  // granules
  for (let g = 0; g < NGR; g++) {
    const i = h * NGR + g;
    const th = st.gq[i];
    const rr = (radiusAt(st, o, th) * st.gp[i]) >> 8;
    const gx = cx + ((SIN[th] * rr) >> 14);
    const gy = cy - ((SIN[(th + 1024) & 4095] * rr) >> 14);
    const tw = (SIN[st.gt[i]] + 16384) >> 7;
    blob(gx, gy, 20, 180, 190, 225, (a * (40 + ((tw * 130) >> 8))) >> 8);
  }
  // the nucleus: three lobes across the heading, bent back at the ends
  const nd = st.hnd[h];
  const ux = SIN[nd];
  const uy = -SIN[(nd + 1024) & 4095];
  for (let l = -1; l <= 1; l++) {
    const along = l === 0 ? 0 : -200;
    const ax = cx + st.hnx[h] + ((-uy * l * 620) >> 14) + ((ux * along) >> 14);
    const ay = cy + st.hny[h] + ((ux * l * 620) >> 14) + ((uy * along) >> 14);
    blob(ax, ay, 40, 120, 66, 200, (a * 200) >> 8);
  }
}

// a soft round spot of radius rad 16ths, mixed in
function blob(cx, cy, rad, r, g, b, a) {
  const X0 = cx >> 8;
  const Y0 = cy >> 8;
  const R = (rad >> 4) + 1;
  const w2 = rad * rad;
  const inv = div(256 << 16, w2);
  for (let v = -R; v <= R; v++) {
    for (let u = -R; u <= R; u++) {
      const dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= w2) continue;
      const q = 256 - ((d2 * inv) >> 16);
      mix(X0 + u, Y0 + v, r, g, b, (((q * q) >> 8) * a) >> 8);
    }
  }
}

// a bacterium inside a white cell: it shortens in its vacuole, turns amber and goes; when it is first taken the cell's burst flares round it
function eaten(st, j) {
  const h = st.bh[j];
  const t = st.bt[j];
  const x = st.hx[h] + st.box[j];
  const y = st.hy[h] + st.boy[j];
  const left = DIG - t;
  const a = ((left < 120 ? ((left * 256) / 120) | 0 : 256) * st.ha[h]) >> 8;
  // the vacuole it lies in, darker than the body
  blob(x, y, 34, 14, 16, 30, (a * 170) >> 8);
  const len = ((BL0 * left) / DIG) | 0;
  const w = ((t * 256) / DIG) | 0;
  const r = 60 + ((150 * w) >> 8);
  const g = 190 - ((110 * w) >> 8);
  const b = 90 - ((70 * w) >> 8);
  rod(x, y, st.ba[j], len, r, g, b, (a * 150) >> 8, 0);
  if (t < 24) ring(x, y, 20 + t, 230, 90, 255, (((24 - t) * 150) / 24) | 0);
}

function ring(cx, cy, rad, r, g, b, a) {
  const X0 = cx >> 8;
  const Y0 = cy >> 8;
  const R = (rad >> 4) + 2;
  for (let v = -R; v <= R; v++) {
    for (let u = -R; u <= R; u++) {
      const dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const w = bump(isqrt(dx * dx + dy * dy) - rad, 14);
      if (w > 0) add(X0 + u, Y0 + v, r, g, b, (w * a) >> 8);
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  FB.fill(0);
  if (st && st.init) {
    const reach = reachOf(st);
    if (reach !== hzReach) hazeSprite(reach);
    for (let j = 0; j < NB; j++) if (st.bs[j] === 1) haze(st, j);
    for (let i = 0; i < NR; i++) if (st.ra[i] > 0) red(st, i);
    for (let j = 0; j < NB; j++) if (st.bs[j] === 1) bug(st, j);
    for (let h = 0; h < NH; h++) {
      if (st.ha[h] === 0) continue;
      hunter(st, h);
      for (let j = 0; j < NB; j++) if (st.bs[j] === 2 && st.bh[j] === h) eaten(st, j);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  }
}
