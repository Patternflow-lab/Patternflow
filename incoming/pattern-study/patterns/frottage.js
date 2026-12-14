// ===== Patternflow pattern =====
// Title:   Frottage
// Family:  frottage
// Idea:    A crayon of metal-coloured wax is rubbed in short strokes over black paper laid on things nobody can see, and it marks the paper only where something stands proud underneath, so leaves, lace and scraps of cloth rise out of the dark stroke by stroke, veins and threads first; the hand works down a long sheet and pulls it up as it goes, and when the sheet slides a little under it the strokes after lay a second copy beside the first.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: frottage (Max Ernst, 1925); brass rubbing in metal-coloured heelball on black paper. Pattern round 483.
// Round:   483
// ===============================
// @matrix 64x128
// @knobs Relief=-1..1, Pressure=0..4, Slip=-1..1, Reach=-1..1
//
// Knob 1: Relief. What lies under the paper. At -1 leaves alone, willow, maple and ginkgo; at the opening leaves among lace doilies and scraps of woven cloth, the lace and cloth lying over the leaves; at 1 only the lace and the cloth.
// Knob 2: Pressure. How hard the crayon is pressed. At 0 only the veins, threads and rims catch the wax, a drawing in fine lines; at the opening the leaf blades come up faint between bright veins; at 4 everything fills solid and the grain of the table comes up in lines.
// Knob 3: Slip. How often the sheet slides under the hand. At -1 never; at the opening now and then by a LED or two, so the patches rubbed after lie a little off the ones before; at 1 every few seconds, and the rubbing doubles and trebles into ghosts.
// Knob 4: Reach. How long the strokes are. At -1 short scrubbing strokes, too slow to cover a band before the hand gives up on it, so things come up in pieces; at the opening strokes a hand's width long; at 1 long sweeping strokes that cover wide stretches evenly.
//
// What the picture is. A long sheet of black paper lies over a bed of leaves, lace and cloth on a wooden table. An unseen hand rubs it with a block of wax held on its side, in quick strokes along one slant, working over the bottom twenty rows of the panel; the wax only takes where the paper is pushed up from beneath, more where it is pushed up more. When nearly every part of the band at the top of its work has been crossed a dozen times the hand pulls the sheet up a hand's width and new paper comes in from below, so the finished rubbing rides up and out of the top. Fresh wax shines for a moment where the crayon has just been. One pull in four the hand takes another colour of wax, gold, copper, silver or verdigris, and leans its strokes the other way, so the sheet comes out in bands of colour. Now and then the sheet slides a LED or two on the table; the wax already laid goes with the paper, the things beneath stay where they were, and what is rubbed after comes up beside the old.
// The model. Sixty steps a second, all in integers. The bed is two layers of height, 0 to 255, in a ring of 144 rows, written a row at a time as rows come in: the leaves in one, the lace and cloth in the other, the table's grain in both. Relief weighs the two. Each thing is placed once with its own turn and size and drawn row by row from its outline: willow leaves from a width profile with a midrib, slanted side veins and a toothed margin, maple leaves from five lobes, ginkgo fans from radial veins that fork as they spread, doilies from rings, spokes, a net and arches, cloth from crossing threads that go over and under and fray at the cut ends. Veins, threads and net lines are at least an LED and a half wide and five or more apart, so they read on the panel. Inside a piece of lace or cloth the leaf beneath is pressed down to a little under half. The crayon is a segment 11 LEDs long held across its stroke; each step the segment's sweep is laid on the paper, and every LED it passes takes wax in proportion to how far the height beneath it stands over the threshold Pressure sets, mixed toward the crayon's colour. The hand goes to the least rubbed of eight blocks it looks at, the nearer ones first, crayon lifted, and the strokes ride on its slow walk across the patch. The first update runs 80 seconds ahead so the panel opens full; it lays no shine till its last second, and the shine fades only on the rows where some is left.
// What is not exact. The wax does not build up in layers, the paper does not wrinkle, the strokes are straight and the hand moves at one pace.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step
const R = 144; // rows in the ring: the panel and 8 above it and 8 below it
const MAR = 8;
const NB = (R >> 2) * (W >> 2); // 4 by 4 blocks the hand keeps count of
const Z0 = 104; // the hand works from this panel row
const Z1 = 126; // to this one
const PULL = 16; // rows the sheet is pulled up at a time
const PRE = 4800; // steps run before the first frame, 80 s
const MAXO = 14; // things in a layer at once
const NF = 28; // numbers a thing keeps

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
// angles are 4096ths of a turn here
const sin4 = (a) => SIN[a & 4095];
const cos4 = (a) => SIN[(a + 1024) & 4095];
// the angle whose tangent is i/256, for i up to 256, in 4096ths of a turn
const ATN = new Int32Array(257);
{
  let j = 0;
  for (let i = 0; i <= 256; i++) {
    while (j < 512 && SIN[j] * 256 < i * SIN[1024 - j]) j++;
    ATN[i] = j;
  }
}
// the angle of (x, y) for x, y >= 0, 0 to 1024
function atanQ(y, x) {
  if (x <= 0) return y > 0 ? 1024 : 0;
  if (y <= x) return ATN[((y << 8) / x) | 0];
  return 1024 - ATN[((x << 8) / y) | 0];
}
// the angle of (x, y) anywhere, 0 to 4095
function atan2Q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  const a = atanQ(ay, ax);
  if (x >= 0) return y >= 0 ? a : (4096 - a) & 4095;
  return y >= 0 ? 2048 - a : 2048 + a;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a leaf's half width along its length, 0 to 256 by t from base 0 to tip 256: widest a third of
// the way up, narrowing to a point at each end
const PROF = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  const p = (t * (256 - t)) >> 6;
  PROF[t] = Math.min(256, (((p * (300 - t)) >> 8) * 345) >> 8);
}
// the wax colours: gold, copper, silver, verdigris
const CRAY = [206, 172, 112, 206, 138, 104, 176, 186, 202, 136, 178, 156];
// the crayon's edge is not even: how much it lays along its length, in 32 steps
const EDGE = new Int32Array(32);
for (let i = 0; i < 32; i++) EDGE[i] = 196 + ((SIN[(i * 128 * 3) & 4095] + SIN[(i * 128 * 7 + 600) & 4095]) >> 9);

const HL = new Uint8Array(R * W); // the leaves
const HT = new Uint8Array(R * W); // the lace and cloth
const WA = new Uint8Array(R * W); // how much wax is on the paper
const WR = new Uint8Array(R * W); // and its colour
const WG = new Uint8Array(R * W);
const WB = new Uint8Array(R * W);
const SH = new Uint8Array(R * W); // how much fresh wax shines
const CV = new Uint8Array(NB); // how often the crayon has crossed each block
const OL = new Int32Array(MAXO * NF);
const OT = new Int32Array(MAXO * NF);

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function xs(s) {
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  return (s ^ (s << 5)) >>> 0;
}
// three streams: the bed, the hand and the happenings, so a knob that changes one leaves the others
function nb(st) {
  st.sb = xs(st.sb);
  return st.sb;
}
function nh(st) {
  st.sh = xs(st.sh);
  return st.sh;
}
function ne(st) {
  st.se = xs(st.se);
  return st.se;
}
const rb = (st, n) => ((nb(st) >>> 16) * n) >>> 16;
const rh = (st, n) => ((nh(st) >>> 16) * n) >>> 16;
const re = (st, n) => ((ne(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    sb: 1,
    sh: 2,
    se: 3,
    init: false,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    top: 0, // the sheet row at the top of the panel
    gen: 0, // the next sheet row to write into the bed
    nyL: 0, // where the next leaf goes, sheet rows
    nyT: 0,
    sdL: 0, // which side the next leaf goes
    sdT: 1,
    px: 0, // how far the paper has slid on the table, LEDs
    py: 0,
    tpx: 0, // and where it is sliding to
    tpy: 0,
    pull: 0, // rows of a pull still to go
    band: 0, // steps spent on the band at the top of the work
    hx: 32 << 8, // the hand, 256ths of an LED on the panel
    hy: 84 << 8,
    tx: 32 << 8,
    ty: 84 << 8,
    th: 0, // the stroke's slant, 4096ths of a turn
    lean: 1,
    ph: 0, // the stroke's phase, 65536ths of a cycle
    cx: 32 << 8, // where the crayon's middle was last step
    cy: 84 << 8,
    col: 0,
    edge: 0,
    n: 0, // steps taken
    shLo: 1 << 30, // the sheet rows where wax still shines
    shHi: -1,
    quiet: false, // running ahead before the first frame, where nothing shines
    mode: 0, // 0 the hand going to a patch with the crayon lifted, 1 rubbing it
    pcx: 0, // the patch's middle, its half length across the strokes, its steps and how far in
    pcy: 0,
    plen: 0,
    pT: 1,
    pt: 0,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// -------- the bed --------

// a new thing in a layer, its middle on sheet row y
function place(st, li, kind, y) {
  const O = li === 0 ? OL : OT;
  let o = -1;
  for (let k = 0; k < MAXO; k++)
    if (O[k * NF + 15] === 0) {
      o = k * NF;
      break;
    }
  if (o < 0) return;
  const a = rb(st, 4096);
  O[o] = kind;
  // leaves and cloth each keep to one side and then the other, so they cross less
  const sd = li === 0 ? (st.sdL ^= 1) : (st.sdT ^= 1);
  O[o + 1] = ((sd === 1 ? 4 : 32) + rb(st, 28)) * 16 + 8;
  O[o + 2] = y * 16 + 8;
  O[o + 3] = cos4(a);
  O[o + 4] = sin4(a);
  O[o + 9] = rb(st, 4096);
  let ext = 0;
  if (kind === 0) {
    // willow: length, widest half width, vein spacing, vein slant, tooth depth
    O[o + 5] = (36 + rb(st, 20)) * 16;
    O[o + 6] = ((O[o + 5] * (44 + rb(st, 30))) >> 8) >> 1;
    O[o + 7] = 96 + rb(st, 32);
    O[o + 8] = 220 + rb(st, 160);
    O[o + 10] = 6 + rb(st, 14);
    ext = (((O[o + 5] >> 4) * 159) >> 8) + 4;
  } else if (kind === 1) {
    // maple: the middle lobe's length, five lobes about the base, vein spacing
    O[o + 5] = (19 + rb(st, 8)) * 16;
    O[o + 7] = 96 + rb(st, 28);
    O[o + 8] = 260 + rb(st, 100);
    O[o + 10] = 10 + rb(st, 10);
    const sp = 620 + rb(st, 120);
    for (let l = 0; l < 5; l++) {
      const b = a + (l - 2) * sp;
      O[o + 16 + l * 2] = cos4(b);
      O[o + 17 + l * 2] = sin4(b);
    }
    ext = (O[o + 5] >> 4) + 3;
  } else if (kind === 2) {
    // ginkgo: the fan's radius
    O[o + 5] = (17 + rb(st, 8)) * 16;
    ext = (O[o + 5] >> 4) + 4;
  } else if (kind === 3) {
    // doily: radius
    O[o + 5] = (14 + rb(st, 7)) * 16;
    ext = (O[o + 5] >> 4) + 3;
  } else {
    // cloth: half length and half width, a fray
    O[o + 5] = (11 + rb(st, 7)) * 16;
    O[o + 6] = (7 + rb(st, 6)) * 16;
    ext = isqrt((O[o + 5] >> 4) * (O[o + 5] >> 4) + (O[o + 6] >> 4) * (O[o + 6] >> 4)) + 6;
  }
  ext = ext | 0;
  O[o + 11] = y - ext;
  O[o + 12] = y + ext;
  O[o + 13] = (O[o + 1] >> 4) - ext;
  O[o + 14] = (O[o + 1] >> 4) + ext;
  O[o + 15] = 1;
}

// a willow leaf: a profile, a midrib, side veins slanting to the tip and a toothed margin
function willow(O, o, u, v) {
  const L = O[o + 5];
  const t = (((u + (L >> 1)) << 8) / L) | 0;
  const av = v < 0 ? -v : v;
  if (t < 0) return t > -60 && av < 10 ? 236 : 0;
  if (t > 256) return 0;
  const per = O[o + 7];
  const ph = O[o + 9];
  const hw0 = (O[o + 6] * PROF[t]) >> 8;
  const tooth = (u + ph + per * 64) % per;
  const hw = t > 24 && t < 240 ? hw0 - (((tooth * O[o + 10]) / per) | 0) : hw0;
  if (av >= hw) return 0;
  let h = 156;
  if (hw - av < 15) h = 204;
  const w = u - ((av * O[o + 8]) >> 8);
  if (av > 14 && (w + ph + per * 64) % per < 26) {
    const vh = 230 - (((av * 40) / (hw0 > 16 ? hw0 : 16)) | 0);
    if (vh > h) h = vh;
  }
  const mr = t > 200 ? 18 - ((t - 200) >> 2) : 18;
  if (av < mr) h = 255;
  return h;
}

// a maple leaf: five lobes from the base, each with its vein and side veins, and a stalk
function maple(O, o, dx, dy) {
  const Lm = O[o + 5];
  const per = O[o + 7];
  const ph = O[o + 9];
  let h = 0;
  for (let l = 0; l < 5; l++) {
    const c = O[o + 16 + l * 2];
    const s = O[o + 17 + l * 2];
    const u = (dx * c + dy * s) >> 14;
    const len = (Lm * (l === 2 ? 256 : l === 1 || l === 3 ? 214 : 146)) >> 8;
    if (u < 0 || u > len) continue;
    const v = (dy * c - dx * s) >> 14;
    const av = v < 0 ? -v : v;
    const t = ((u << 8) / len) | 0;
    const hw0 = (((len * 94) >> 8) * PROF[56 + ((t * 200) >> 8)]) >> 8;
    const tooth = (u + ph + per * 64) % per;
    const hw = t > 60 ? hw0 - (((tooth * O[o + 10]) / per) | 0) : hw0;
    if (av >= hw) continue;
    let g = 156;
    if (hw - av < 15) g = 204;
    const w = u - ((av * O[o + 8]) >> 8);
    if (av > 14 && (w + ph + per * 64) % per < 24) g = 222;
    if (av < 17 - (t >> 5)) g = 250;
    if (g > h) h = g;
  }
  if (h === 0) {
    // the stalk, behind the middle lobe
    const c = O[o + 20];
    const s = O[o + 21];
    const u = -((dx * c + dy * s) >> 14);
    const v = (dy * c - dx * s) >> 14;
    if (u > 0 && u < (Lm * 82) >> 8 && v < 10 && v > -10) h = 238;
  }
  return h;
}

// a ginkgo fan: veins that fork as they spread, a notched and wavy outer edge, a stalk
function ginkgo(O, o, u, v) {
  const Rr = O[o + 5];
  const av = v < 0 ? -v : v;
  if (u <= 0) return u > -((Rr * 115) >> 8) && av < 9 ? 236 : 0;
  const a = atanQ(av, u);
  if (a > 600) return 0;
  const r = isqrt(u * u + v * v);
  let re = (Rr * (236 + (SIN[(a * 13 + O[o + 9]) & 4095] >> 10))) >> 8;
  if (a < 48) re -= (Rr * (48 - a)) >> 8;
  re -= (Rr * ((a - 470) > 0 ? (a - 470) : 0)) >> 9; // the corners round off
  if (r >= re) return 0;
  if (re - r < 15) return 194;
  const per = r > 200 ? 180 : r > 100 ? 360 : 720;
  if ((a + (O[o + 9] & 63)) % per < ((per * 86) >> 8)) return 214;
  return 156;
}

// a doily: a rosette, two rings, spokes and a net between them, arches out to a scalloped edge
function doily(O, o, dx, dy) {
  const Rr = O[o + 5];
  const r = isqrt(dx * dx + dy * dy);
  if (r > Rr + 24) return 0;
  const a = (atan2Q(dy, dx) + O[o + 9]) & 4095;
  const rn = ((r << 8) / Rr) | 0;
  const sc = SIN[(a * 16) & 4095];
  const re = 230 + (((sc < 0 ? -sc : sc) * 26) >> 14);
  if (rn > re) return 0;
  if (((re * Rr) >> 8) - r < 20) return 232;
  const r1 = (Rr * 70) >> 8;
  const r2 = (Rr * 162) >> 8;
  if ((r - r1 < 0 ? r1 - r : r - r1) < 14) return 240;
  if ((r - r2 < 0 ? r2 - r : r - r2) < 14) return 240;
  if (rn < 70) {
    if (rn < 20) return 246;
    const pe = SIN[(a * 3) & 4095];
    const pr = 30 + (((pe < 0 ? -pe : pe) * 34) >> 14);
    return rn < pr ? 214 : 0;
  }
  if (rn < 162) {
    const sw = (20864 / (r > 16 ? r : 16)) | 0;
    if (a % 341 < sw) return 206;
    const q = (a * Rr) >> 9;
    if ((r + q) % 88 < 22 || (r - q + 88 * 64) % 88 < 22) return 188;
    return 0;
  }
  const ar = SIN[(a * 8) & 4095];
  const ra = 168 + (((ar < 0 ? -ar : ar) * 58) >> 14);
  const d = ((rn - ra) * Rr) >> 8;
  return d < 12 && d > -12 ? 224 : 0;
}

// a scrap of woven cloth: threads either way going over and under, frayed at the cut ends
function cloth(O, o, u, v) {
  const a = O[o + 5];
  const b = O[o + 6];
  const au = u < 0 ? -u : u;
  const av = v < 0 ? -v : v;
  if (av >= b) return 0;
  const vv = v + 4096;
  const iu = (vv / 80) | 0;
  const inU = vv % 80 < 48;
  if (au >= a) {
    // the weft runs out past the cut as a fringe of its own length
    const fr = ((iu * 2654435761 + O[o + 9]) >>> 0) % 6;
    return inU && au < a + fr * 16 + 8 ? 182 : 0;
  }
  const uu = u + 4096;
  const iv = (uu / 80) | 0;
  const inV = uu % 80 < 48;
  if (inU && inV) return ((iu + iv) & 1) === 0 ? 232 : 210;
  if (inU || inV) return 192;
  return 0;
}

// write sheet row s into both layers of the bed
function bedRow(st, s) {
  const rr = (s % R) * W;
  for (let x = 0; x < W; x++) {
    // the table's grain, long and wavering
    const gv = x * 128 + (SIN[(s * 19) & 4095] >> 5) + (SIN[(s * 53 + x * 97) & 4095] >> 7);
    const g = ((gv >> 6) & 15) < 2 ? 100 : 30;
    HL[rr + x] = g;
    HT[rr + x] = g;
  }
  for (let li = 0; li < 2; li++) {
    const O = li === 0 ? OL : OT;
    const B = li === 0 ? HL : HT;
    for (let k = 0; k < MAXO; k++) {
      const o = k * NF;
      if (O[o + 15] === 0) continue;
      if (O[o + 12] < s) {
        O[o + 15] = 0;
        continue;
      }
      if (O[o + 11] > s) continue;
      const x0 = O[o + 13] < 0 ? 0 : O[o + 13];
      const x1 = O[o + 14] > W - 1 ? W - 1 : O[o + 14];
      const c = O[o + 3];
      const sn = O[o + 4];
      const dy = s * 16 + 8 - O[o + 2];
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - O[o + 1];
        const kind = O[o];
        let h;
        if (kind === 1) h = maple(O, o, dx, dy);
        else if (kind === 3) h = doily(O, o, dx, dy);
        else {
          const u = (dx * c + dy * sn) >> 14;
          const v = (dy * c - dx * sn) >> 14;
          h = kind === 0 ? willow(O, o, u, v) : kind === 2 ? ginkgo(O, o, u, v) : cloth(O, o, u, v);
        }
        if (h > B[rr + x]) B[rr + x] = h;
      }
    }
  }
}

// bring sheet row s into the ring: place what starts near it, write the bed, clear the paper
function newRow(st, s) {
  while (st.nyL <= s + 44) {
    const k = rb(st, 8);
    place(st, 0, k < 4 ? 0 : k < 6 ? 1 : 2, st.nyL);
    st.nyL += 17 + rb(st, 12);
  }
  while (st.nyT <= s + 44) {
    place(st, 1, rb(st, 8) < 3 ? 3 : 4, st.nyT);
    st.nyT += 21 + rb(st, 14);
  }
  bedRow(st, s);
  const rr = (s % R) * W;
  for (let x = 0; x < W; x++) {
    WA[rr + x] = 0;
    WR[rr + x] = 0;
    WG[rr + x] = 0;
    WB[rr + x] = 0;
    SH[rr + x] = 0;
  }
  if ((s & 3) === 0) {
    const br = ((s >> 2) % (R >> 2)) * (W >> 2);
    for (let bx = 0; bx < W >> 2; bx++) CV[br + bx] = 0;
  }
}

// -------- the hand --------

const reach = (st) => (3 << 8) + (((st.k4 + 4096) * 11) >> 5); // half a stroke, 256ths of an LED
const rate = (st) => 4800 - (((st.k4 + 4096) * 1900) >> 13); // the stroke's pace, 65536ths of a cycle a step
const thresh = (st) => 200 - ((st.k2 * 190) >> 13);

// how much of the bed under panel LED (x, y) stands up, the two layers weighed by Relief
function height(st, x, y) {
  const i = ((st.top + y) % R) * W + x;
  const wl = st.k1 <= 0 ? 256 : 256 - (st.k1 >> 4);
  const wt = st.k1 >= 0 ? 256 : 256 + (st.k1 >> 4);
  // the lace and cloth lie over the leaves: a leaf under them only presses up through them a little
  const t = HT[i];
  const a = t > 140 ? (HL[i] * ((wl * (256 - ((wt * 140) >> 8))) >> 8)) >> 8 : (HL[i] * wl) >> 8;
  const b = (t * wt) >> 8;
  return a > b ? a : b;
}

// lay the crayon's sweep from (ax, ay) to (bx, by), its middle, 256ths of an LED on the panel
function sweep(st, ax, ay, bx, by) {
  const uc = cos4(st.th);
  const us = sin4(st.th);
  const half = 1408; // the crayon is 11 LEDs long
  const x0 = ((ax < bx ? ax : bx) - half - 256) >> 8;
  const x1 = ((ax > bx ? ax : bx) + half + 256) >> 8;
  const y0 = ((ay < by ? ay : by) - half - 256) >> 8;
  const y1 = ((ay > by ? ay : by) + half + 256) >> 8;
  // the sweep in the crayon's frame: along the stroke from 0 to du, across it within half
  const ddx = bx - ax;
  const ddy = by - ay;
  const du = (ddx * uc + ddy * us) >> 14;
  const dv = (ddy * uc - ddx * us) >> 14;
  const ulo = (du < 0 ? du : 0) - 128;
  const uhi = (du > 0 ? du : 0) + 128;
  const thr = thresh(st);
  const inv = ((255 << 8) / (256 - thr)) | 0; // turns height over the threshold into how much wax
  const c3 = st.col * 3;
  const cr = CRAY[c3];
  const cg = CRAY[c3 + 1];
  const cb = CRAY[c3 + 2];
  const ya = y0 < 0 ? 0 : y0;
  const yb = y1 > H - 1 ? H - 1 : y1;
  const xa = x0 < 0 ? 0 : x0;
  const xb = x1 > W - 1 ? W - 1 : x1;
  for (let y = ya; y <= yb; y++) {
    const ry = (y << 8) + 128 - ay;
    const prow = st.top + y - st.py;
    const pr = (prow % R) * W;
    const brw = ((((st.top + y) >> 2) % (R >> 2)) * (W >> 2));
    for (let x = xa; x <= xb; x++) {
      const rx = (x << 8) + 128 - ax;
      const u = (rx * uc + ry * us) >> 14;
      if (u < ulo || u > uhi) continue;
      // across the crayon, shifted by how far it moved across this step
      let v = (ry * uc - rx * us) >> 14;
      if (du !== 0) v -= ((dv * (u < 0 ? 0 : u > du ? du : u)) / du) | 0;
      if (v < -half || v > half) continue;
      const cb4 = brw + (x >> 2);
      if (CV[cb4] < 255) CV[cb4]++;
      const e = height(st, x, y) - thr;
      if (e <= 0) continue;
      const qx = x - st.px;
      if (qx < 0 || qx >= W) continue;
      let lv = (e * inv) >> 8;
      if (lv > 255) lv = 255;
      const al = (EDGE[(((((v + half) * 32) / 2817) | 0) + st.edge) & 31] * 5) >> 3; // a crossing lays this share
      const p = pr + qx;
      const wa = WA[p];
      const lay = (al * lv) >> 8;
      if (wa < 6) {
        WR[p] = cr;
        WG[p] = cg;
        WB[p] = cb;
      } else {
        WR[p] += ((cr - WR[p]) * lay) >> 8;
        WG[p] += ((cg - WG[p]) * lay) >> 8;
        WB[p] += ((cb - WB[p]) * lay) >> 8;
      }
      if (lv > wa) WA[p] = wa + (((lv - wa) * al) >> 8) + 1;
      if (!st.quiet) {
        const sh = SH[p] + (lay >> 1);
        SH[p] = sh > 255 ? 255 : sh;
        if (lay > 1) {
          if (prow < st.shLo) st.shLo = prow;
          if (prow > st.shHi) st.shHi = prow;
        }
      }
    }
  }
}

// the next patch to rub: the least crossed of eight blocks the hand looks at, near where it is
function nextPatch(st) {
  let best = 1 << 30;
  const lo = Z0 + 2;
  const hi = Z1 - 8;
  const hx = st.hx >> 8;
  const hy = st.hy >> 8;
  for (let k = 0; k < 8; k++) {
    const x = 4 + rh(st, W - 8);
    const y = lo + rh(st, hi - lo);
    const cv = CV[((((st.top + y) >> 2) % (R >> 2)) * (W >> 2)) + (x >> 2)];
    const dd = (x - hx < 0 ? hx - x : x - hx) + (y - hy < 0 ? hy - y : y - hy);
    const sc = cv * 4 + (y - Z0) * 3 + dd * 2 + rh(st, 12);
    if (sc < best) {
      best = sc;
      st.pcx = (x << 8) + 128;
      st.pcy = (y << 8) + 128;
    }
  }
  st.th = 1024 + st.lean * (260 + rh(st, 200)) + rh(st, 120) - 60;
  st.plen = (9 << 8) + rh(st, 4 << 8);
  st.pT = ((st.plen * 4) / 96) | 0;
  st.pt = 0;
  st.mode = 0;
  patchPos(st);
}

// where the hand is in its patch: three passes across the strokes, creeping along them
function patchPos(st) {
  const q = ((st.pt * 1024) / st.pT) | 0;
  const f = q & 511;
  const tri = (q >> 9) & 1 ? 256 - f : f - 256;
  const sv = (st.plen * tri) >> 8;
  const su = ((reach(st) >> 1) * (((st.pt * 512) / st.pT | 0) - 256)) >> 8;
  const uc = cos4(st.th);
  const us = sin4(st.th);
  st.tx = st.pcx + ((su * uc - sv * us) >> 14);
  st.ty = st.pcy + ((su * us + sv * uc) >> 14);
}

// how well the band at the top of the work is covered: its blocks the crayon has crossed 12 times
function bandCover(st) {
  let n = 0;
  for (let by = 0; by < PULL >> 2; by++) {
    const br = ((((st.top + Z0) >> 2) + by) % (R >> 2)) * (W >> 2);
    for (let bx = 0; bx < W >> 2; bx++) if (CV[br + bx] >= 12) n++;
  }
  return n;
}

function step(st) {
  // what happens: the sheet slides, the hand takes another colour
  const slipU = (st.k3 + 4096) >> 5;
  const slipP = (slipU * slipU * slipU) >> 8;
  const e1 = ne(st) >>> 8;
  const e2 = ne(st) >>> 8;
  const e3 = ne(st);
  if (e1 < slipP) {
    const m = 1 + ((e3 >>> 8) & 1) + ((slipU * ((e3 >>> 12) & 3)) >> 8);
    const d = (e3 >>> 16) & 7;
    const ddx = d === 0 || d === 1 || d === 7 ? 1 : d === 3 || d === 4 || d === 5 ? -1 : 0;
    const ddy = d >= 1 && d <= 3 ? 1 : d >= 5 ? -1 : 0;
    let nx = st.tpx + ddx * m;
    let ny = st.tpy + ddy * m;
    if (nx > 4 || nx < -4) nx = st.tpx - ddx * m;
    if (ny > 4 || ny < -4) ny = st.tpy - ddy * m;
    st.tpx = nx;
    st.tpy = ny;
  }
  // the paper slides a LED every fourth step toward where it is going
  st.n++;
  if (st.px !== st.tpx && (st.n & 3) === 0) st.px += st.px < st.tpx ? 1 : -1;
  if (st.py !== st.tpy && (st.n & 3) === 2) st.py += st.py < st.tpy ? 1 : -1;
  // a pull: the hand lifts and the sheet rides up a row each other step
  if (st.pull > 0) {
    if ((st.pull & 1) === 0) {
      st.top++;
      newRow(st, st.top + H + MAR - 1);
    }
    st.pull--;
    st.band++;
    if (st.pull === 0) {
      st.band = 0;
    }
  } else {
    if (st.mode === 0) {
      // the crayon lifted, the hand goes to where the next patch starts
      const dx = st.tx - st.hx;
      const dy = st.ty - st.hy;
      const d = isqrt(dx * dx + dy * dy);
      if (d <= 320) {
        st.hx = st.tx;
        st.hy = st.ty;
        st.mode = 1;
        const off = (reach(st) * sin4(st.ph >> 4)) >> 14;
        st.cx = st.hx + ((off * cos4(st.th)) >> 14);
        st.cy = st.hy + ((off * sin4(st.th)) >> 14);
      } else {
        st.hx += ((dx * 320) / d) | 0;
        st.hy += ((dy * 320) / d) | 0;
      }
    } else {
      st.pt++;
      patchPos(st);
      st.hx = st.tx;
      st.hy = st.ty;
      // the stroke rides on the hand
      st.ph = (st.ph + rate(st)) & 65535;
      const off = (reach(st) * sin4(st.ph >> 4)) >> 14;
      const ncx = st.hx + ((off * cos4(st.th)) >> 14);
      const ncy = st.hy + ((off * sin4(st.th)) >> 14);
      sweep(st, st.cx, st.cy, ncx, ncy);
      st.cx = ncx;
      st.cy = ncy;
      if (st.pt >= st.pT) nextPatch(st);
    }
    st.band++;
    if (st.mode === 0 && (st.band > 900 || (st.band > 120 && bandCover(st) >= 60))) {
      st.pull = PULL * 2;
      // one pull in four the hand puts the wax down and takes another, and leans its strokes the
      // other way
      if ((e2 & 3) === 0) {
        st.col = (st.col + 1 + ((e3 >>> 4) % 3)) & 3;
        st.lean = -st.lean;
        st.edge = (e3 >>> 20) & 31;
      }
    }
  }
  // fresh wax stops shining, on the rows where some still shines
  if (st.shHi >= st.shLo) {
    let lo = 1 << 30;
    let hi = -1;
    for (let s = st.shLo; s <= st.shHi; s++) {
      const pr = (s % R) * W;
      let any = 0;
      for (let x = 0; x < W; x++) {
        const v = SH[pr + x];
        if (v > 0) {
          const nv = v - (v >> 3) - 1;
          SH[pr + x] = nv;
          any |= nv;
        }
      }
      if (any !== 0) {
        if (s < lo) lo = s;
        hi = s;
      }
    }
    st.shLo = lo;
    st.shHi = hi;
  }
}

function begin(st) {
  const seed = rnd32();
  st.sb = (seed | 1) >>> 0;
  st.sh = ((seed ^ 0x9e3779b9) | 2) >>> 0;
  st.se = ((seed ^ 0x7f4a7c15) | 4) >>> 0;
  st.top = 64;
  st.nyL = st.top - MAR - 6;
  st.nyT = st.top - MAR - 10;
  st.sdL = 0;
  st.sdT = 1;
  for (let k = 0; k < MAXO * NF; k++) {
    OL[k] = 0;
    OT[k] = 0;
  }
  CV.fill(0);
  for (let s = st.top - MAR; s < st.top + H + MAR; s++) newRow(st, s);
  st.col = ne(st) & 3;
  st.edge = (ne(st) >>> 8) & 31;
  st.lean = (ne(st) & 1) === 1 ? 1 : -1;
  st.hx = 32 << 8;
  st.hy = 84 << 8;
  nextPatch(st);
  // the shine of the last second is all that shows of it, so the run ahead skips the shine till then
  for (let k = 0; k < PRE; k++) {
    st.quiet = k < PRE - 64;
    step(st);
  }
  st.quiet = false;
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

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const c3 = st.col * 3;
  const gr = (CRAY[c3] + 255) >> 1;
  const gg = (CRAY[c3 + 1] + 255) >> 1;
  const gb = (CRAY[c3 + 2] + 255) >> 1;
  for (let y = 0; y < H; y++) {
    const pr = ((st.top + y - st.py) % R) * W;
    for (let x = 0; x < W; x++) {
      const qx = x - st.px;
      if (qx < 0 || qx >= W) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const p = pr + qx;
      const s = SH[p];
      const a = WA[p];
      let r = ((WR[p] * a) >> 8) + ((s * gr) >> 9);
      let g = ((WG[p] * a) >> 8) + ((s * gg) >> 9);
      let b = ((WB[p] * a) >> 8) + ((s * gb) >> 9);
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
