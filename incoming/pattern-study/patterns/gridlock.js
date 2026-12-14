// ===== Patternflow pattern =====
// Title:   Gridlock
// Family:  gridlock
// Idea:    Two crowds cross each other at right angles, amber walking up and cyan walking right, and every walker stops for whoever is right in front of it, so a jam that starts anywhere grows into a diagonal band that wraps the panel and holds both crowds, until walkers who have waited long enough slip round its edges and it frays and melts.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Biham-Middleton-Levine traffic model (Ofer Biham, A. Alan Middleton and Dov Levine, 1992), whose two kinds of cars on a torus, each moving only into an empty cell, lock into one diagonal jam above a critical density; crossing pedestrian flows (Cividini, Appert-Rolland and Hilhorst, 2013). Here the cars are walkers with places and speeds in fractions of an LED, and they lose patience. Original code, pattern round 472.
// Round:   472
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Patience=0..4, Bearing=-1..1, Pillar=0..1
//
// Knob 1: Crowd. How many walk: 125 at -1, 185 at the opening and 273 at 1, in two crowds whose shares wander between about a third and two thirds amber. Thin, the crowds weave through each other and a knot that starts soon melts; at 1 the knot grows into a wide diagonal band that most of the walkers stand in.
// Knob 2: Patience. How long a walker stands blocked before it starts to edge round whoever is in its way: a quarter of a second at 0, 1.4 s at 1, 8 s at the opening, 45 s at 3 and four minutes at 4. Short, nobody waits and both crowds stream through each other as streaks; long, a band that forms holds.
// Knob 3: Bearing. Which way the cyan crowd walks: right at the opening, across amber at a right angle; toward up-right at -1, 60 degrees from amber, where the two share some of their way and the jams come as clumps; toward down-right at 1, 120 degrees, where they meet half head on, step aside for each other and weave, and a jam stays a small knot.
// Knob 4: Pillar. A round pillar in the middle of the panel: none below 0.1, then growing to 8 LEDs across the middle at 1. Walkers are pushed out of it and stop in front of it as they stop for anyone, so jams start on it.
//
// What the picture is. Amber walkers stream up the panel and cyan ones stream right, each trailing a short tail of light. When a walker has one of the other crowd right in front of it, it stops dead, and the walkers behind it stop for it. The knot grows along the slant where both crowds walk into it, and at the opening it reaches a diagonal band across most of the panel, wrapping round its edges, that holds a good share of both crowds for a minute or two. Walkers standing in it show as still beads, amber and cyan side by side; walkers on their way show as streaks. A walker that has stood longer than Patience edges sideways round whoever blocks it, so the band frays from its ends and melts, and the crowds stream again until the next one forms. Every minute or so a rose party of 32 comes in at the right edge and pushes left through both crowds, stopping for no one, and now and then someone stops in the open for 6 to 15 seconds and starts a knot of its own.
// The model. Walkers have places and speeds in 4096ths of an LED on a torus, 60 steps a second. Each looks round itself in a box from 3 LEDs behind to 3.5 ahead and 3 to either side, found through buckets of 4 by 4 LEDs. One of the other crowd within 3.5 LEDs ahead and 2.5 to the side stops it dead; one of its own crowd there holds it to that one's speed. Bodies push apart inside 3 LEDs. A walker blocked for longer than Patience steps sideways, away from the one in its way, 0.04 LED a step. Speeds ease a quarter of the way toward what is allowed each step. A walker that leaves one end of the panel comes back at the other, in the crowd that is short of its share. Every other step each walker lays a box of light two LEDs wide into three planes, which lose an eighth every other step, and a soft-knee curve turns them into LED values.
// What is not exact. In the Biham-Middleton-Levine model cars sit on a grid and move one cell at a time in turn, so the jam is a sharp lattice that never clears; here the walkers glide, push and lose patience, so the jam is a looser band and it does not stay. A walker stopped in the open and the party seed jams the grid would not have.

const W = 64;
const H = 128;
const NP = W * H;
const XM = (W << 12) - 1; // places wrap in 4096ths of an LED
const YM = (H << 12) - 1;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1200; // steps run before the first frame, 20 s
const NMAX = 280; // walkers at Crowd 1
const NV = 32; // a party cutting across
const NT = NMAX + NV;
const NB = 512; // buckets of 4 by 4 LEDs, 16 across and 32 down
const LUM = 400; // light a walker lays down every other step
const CX = 32 << 8; // the pillar's middle, 256ths of an LED
const CY = 64 << 8;

// colours, 256ths of each channel: amber, the crowd going up, cyan, the other, and rose, a party cutting across
const COL = new Int32Array([
  255, 150, 30,
  20, 170, 255,
  255, 70, 150,
]);
// a quarter of a sine wave in 64 steps, 4096ths
const SIN = new Int32Array([
  0, 101, 201, 301, 401, 501, 601, 700, 799, 897, 995, 1092, 1189, 1285, 1380, 1474, 1567, 1660, 1751, 1842, 1931, 2019, 2106, 2191, 2276, 2359, 2440, 2520, 2598, 2675, 2751, 2824, 2896, 2967, 3035, 3102, 3166, 3229, 3290, 3349, 3406, 3461, 3513, 3564, 3612, 3659, 3703, 3745, 3784, 3822, 3857, 3889, 3920, 3948, 3973, 3996, 4017, 4036, 4052, 4065, 4076, 4085, 4091, 4095, 4096,
]);
// each kind's heading, 4096ths: amber walks up, cyan walks right at the opening and turns toward up-right or
// down-right with Bearing, and the party walks left
const HX = new Int32Array([0, 0, -4096]);
const HY = new Int32Array([-4096, 0, 0]);
// the box each kind looks in round a walker, 4096ths of an LED (left, right, top, bottom), whether it walks more
// along the panel than across, and for each pair of kinds how head on they meet, 4096ths
const LOOK = new Int32Array(12);
const VERT = new Uint8Array(3);
const HO = new Int32Array(9);

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the tone a channel's summed light gives, a soft knee held at 235
const TONE = new Uint8Array(4096);
for (let k = 0; k < 4096; k++) TONE[k] = Math.floor((235 * isqrt(Math.floor((65536 * k) / (k + 200)))) / 256);

// a light is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
// eighths of an LED
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++) {
  for (let fx = 0; fx < 8; fx++) {
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
    }
  }
}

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

// 2 to the power y/4096 times b, for y from -8192 to 8192: a whole power of two, and the fraction of an octave
// left read off 1 + 0.6565 t + 0.3435 t^2
function pow2(b, y) {
  const e = y >> 12;
  const f = y - (e << 12);
  const fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

// the light planes, one a channel
const PR = new Int32Array(NP);
const PG = new Int32Array(NP);
const PB = new Int32Array(NP);
// walkers: place and speed (4096ths of an LED, a step), kind, own pace, the steps left in a stop,
// and for a visitor the steps left to walk
const X = new Int32Array(NT);
const Y = new Int32Array(NT);
const VX = new Int32Array(NT);
const VY = new Int32Array(NT);
const KD = new Uint8Array(NT);
const PACE = new Int32Array(NT);
const STOP = new Int32Array(NT);
const LIFE = new Int32Array(NT);
// the buckets: where each one starts in ORD, how many it holds, and the walkers in bucket order
const BSTART = new Int32Array(NB + 1);
const BFILL = new Int32Array(NB);
const ORD = new Int32Array(NT);
const BK = new Int32Array(NT);
const FX = new Int32Array(NT);
const FY = new Int32Array(NT);
const WANT = new Int32Array(NT);
// steps a walker has stood blocked
const WAIT = new Int32Array(NT);

function newState() {
  return {
    seed: 1,
    n: 0, // walkers on the floor
    nv: 0, // the party's visitors still walking
    // the share of the walkers who go up (4096ths), where it is heading and the steps to the next
    // heading; the steps to the next stop; the steps to the next party
    up: 2048,
    upT: 2048,
    upW: 0,
    sw: 0,
    tw: 0,
    // the pillar's radius, 256ths of an LED, as it eases
    pil: 0,
    // how many of each kind walk the floor, as the last sort counted
    cnt: new Int32Array(2),
    k1: 0,
    k2: 0,
    k3: 0,
    k4: 245,
    ph: 0,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(4096, Math.floor(kv[1] * 1024)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how many walk: 185 times 2 to the power 0.56 Crowd, 125 to 273
const crowdOf = (st) => Math.min(NMAX, pow2(185, (st.k1 * 2300) >> 12));
// the pillar's radius the knob asks for: none below 0.1, 8 LEDs at 1
const pillarOf = (st) => (st.k4 <= 410 ? 0 : Math.floor(((st.k4 - 410) * 2048) / 3686));
// steps a blocked walker waits before it tries to slip round: 15 times 2 to the power 2.5 Patience, a quarter of
// a second at 0, eight seconds at the opening and four minutes at 4
const patienceOf = (st) => pow2(15, st.k2 * 10);

// Bearing sets cyan's heading, 60 to 120 degrees round from amber's, and with it the box each kind looks in (3
// LEDs behind a walker to 3.5 ahead, and 3 to either side) and how head on the kinds meet
function aim(st) {
  const a = 64 + ((st.k3 * 21 + 2048) >> 12);
  HX[1] = a <= 64 ? SIN[a] : SIN[128 - a];
  HY[1] = a <= 64 ? -SIN[64 - a] : SIN[a - 64];
  for (let k = 0; k < 3; k++) {
    const hx = HX[k];
    const hy = HY[k];
    let x0 = 1 << 30;
    let x1 = -x0;
    let y0 = x0;
    let y1 = -x0;
    for (let c = 0; c < 4; c++) {
      const f = c < 2 ? -12288 : 14336;
      const sd = (c & 1) === 0 ? -12288 : 12288;
      const x = (f * hx - sd * hy) >> 12;
      const y = (f * hy + sd * hx) >> 12;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    LOOK[k * 4] = x0;
    LOOK[k * 4 + 1] = x1;
    LOOK[k * 4 + 2] = y0;
    LOOK[k * 4 + 3] = y1;
    VERT[k] = (hy < 0 ? -hy : hy) >= (hx < 0 ? -hx : hx) ? 1 : 0;
    for (let l = 0; l < 3; l++) {
      const d = (hx * HX[l] + hy * HY[l]) >> 12;
      HO[k * 3 + l] = d < 0 ? -d : 0;
    }
  }
}

// which crowd a new walker joins: amber in the share the balance has reached
const kindFor = (st) => (rndInt(st, 4096) < st.up ? 0 : 1);

// the crowd the floor is shorter of against what the balance asks, or -1 when neither is short
const TGT = new Int32Array(2);
function kindNeed(st) {
  TGT[0] = (st.n * st.up) >> 12;
  TGT[1] = st.n - TGT[0];
  let best = -1;
  let most = 0;
  for (let k = 0; k < 2; k++) {
    const d = TGT[k] - st.cnt[k];
    if (d > most) {
      most = d;
      best = k;
    }
  }
  return best;
}

function place(st, i, kd) {
  KD[i] = kd;
  X[i] = rndInt(st, 65536) << 2;
  Y[i] = rndInt(st, 65536) << 3;
  PACE[i] = 860 + rndInt(st, 320);
  VX[i] = (HX[kd] * PACE[i]) >> 12;
  VY[i] = (HY[kd] * PACE[i]) >> 12;
  STOP[i] = 0;
  LIFE[i] = 0;
  FX[i] = 0;
  FY[i] = 0;
  WANT[i] = PACE[i];
  WAIT[i] = 0;
}

function box(X8, Y8, l, kd) {
  // X8, Y8 in 256ths of an LED
  const cx = (X8 >> 8) - 1;
  const cy = (Y8 >> 8) - 1;
  const kb = (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  const cr = COL[kd * 3];
  const cg = COL[kd * 3 + 1];
  const cb = COL[kd * 3 + 2];
  for (let jy = 0; jy < 3; jy++) {
    const y = (cy + jy) & (H - 1);
    for (let jx = 0; jx < 3; jx++) {
      const x = (cx + jx) & (W - 1);
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      const p = y * W + x;
      PR[p] += (e * cr) >> 8;
      PG[p] += (e * cg) >> 8;
      PB[p] += (e * cb) >> 8;
    }
  }
}

// the steps that walk everyone once
function step(st) {
  aim(st);
  // the balance wanders: a new heading for it every one to three minutes
  if (--st.upW <= 0) {
    st.upT = 1300 + rndInt(st, 1497);
    st.upW = 3600 + rndInt(st, 7200);
  }
  if (st.up < st.upT) st.up++;
  else if (st.up > st.upT) st.up--;
  // the crowd follows Crowd a walker or two a step
  const want = crowdOf(st);
  for (let k = 0; k < 2 && st.n < want; k++) {
    const nk = kindNeed(st);
    const kd = nk < 0 ? kindFor(st) : nk;
    place(st, st.n, kd);
    st.cnt[kd]++;
    st.n++;
  }
  if (st.n > want) st.n = Math.max(want, st.n - 2);
  // now and then someone stops for six to fifteen seconds
  if (--st.sw <= 0) {
    const i = rndInt(st, st.n);
    STOP[i] = 360 + rndInt(st, 540);
    st.sw = 900 + rndInt(st, 2100);
  }
  // every minute or so a party of 32, packed 12 LEDs deep and 24 tall, comes in at the right edge and cuts across
  // to the left
  if (--st.tw <= 0) {
    const y0 = rndInt(st, H);
    for (let v = 0; v < NV; v++) {
      const i = NMAX + v;
      KD[i] = 2;
      X[i] = ((W - 13 + rndInt(st, 12)) << 12) + rndInt(st, 4096);
      Y[i] = (((y0 + rndInt(st, 24)) & (H - 1)) << 12) + rndInt(st, 4096);
      PACE[i] = 1000 + rndInt(st, 200);
      VX[i] = -PACE[i];
      VY[i] = 0;
      STOP[i] = 0;
      LIFE[i] = 1800;
      FX[i] = 0;
      FY[i] = 0;
      WANT[i] = PACE[i];
      WAIT[i] = 0;
    }
    st.nv = NV;
    st.tw = 2400 + rndInt(st, 2400);
  }
  // the pillar eases toward what the knob asks
  const pt = pillarOf(st);
  if (st.pil < pt) st.pil = Math.min(pt, st.pil + 16);
  else if (st.pil > pt) st.pil = Math.max(pt, st.pil - 16);
  const pil = st.pil;
  const pat = patienceOf(st);
  const n = st.n;
  st.ph = (st.ph + 1) & 3;
  const ph = st.ph;
  const par = ph & 1;
  // who is walking: the floor's walkers, then the visitors still on their way
  const nl = st.nv > 0 ? NT : n;
  // sort into buckets, and count the kinds on the floor
  BFILL.fill(0);
  st.cnt.fill(0);
  for (let i = 0; i < nl; i++) {
    if (i >= n && i < NMAX) continue;
    if (i >= NMAX && LIFE[i] <= 0) continue;
    if (i < n) st.cnt[KD[i]]++;
    const b = (Y[i] >> 14) * 16 + (X[i] >> 14);
    BK[i] = b;
    BFILL[b]++;
  }
  BSTART[0] = 0;
  for (let b = 0; b < NB; b++) {
    BSTART[b + 1] = BSTART[b] + BFILL[b];
    BFILL[b] = BSTART[b];
  }
  for (let i = 0; i < nl; i++) {
    if (i >= n && i < NMAX) continue;
    if (i >= NMAX && LIFE[i] <= 0) continue;
    ORD[BFILL[BK[i]]++] = i;
  }
  // what each walker sees
  for (let i = 0; i < nl; i++) {
    if (i >= n && i < NMAX) continue;
    if (i >= NMAX && LIFE[i] <= 0) continue;
    const kd = KD[i];
    const hx = HX[kd];
    const hy = HY[kd];
    // a walker on its way looks round every other step, one held up every fourth
    const slow = ((VX[i] * hx + VY[i] * hy) >> 12) * 4 < PACE[i];
    if (slow ? (i & 3) !== ph : ((i ^ par) & 1) !== 0) continue;
    const xi = X[i];
    const yi = Y[i];
    const lk = kd * 4;
    const c0 = (xi + LOOK[lk]) >> 14;
    const c1 = (xi + LOOK[lk + 1]) >> 14;
    const r0 = (yi + LOOK[lk + 2]) >> 14;
    const r1 = (yi + LOOK[lk + 3]) >> 14;
    let fx = 0;
    let fy = 0;
    let lat = 0; // sidestep, 4096ths of an LED a step, to the walker's right
    let lim = PACE[i]; // the most it may walk this step
    let ba = 4096; // how far in front the nearest one in its way stands, 256ths of an LED
    let bs = 0; // and how far to its right
    for (let r = r0; r <= r1; r++) {
      const row = (r & 31) * 16;
      for (let c = c0; c <= c1; c++) {
        const b = row + (c & 15);
        const e = BSTART[b + 1];
        for (let q = BSTART[b]; q < e; q++) {
          const j = ORD[q];
          if (j === i) continue;
          const dx = ((((X[j] - xi) + 131072) & XM) - 131072) >> 4; // 256ths of an LED
          const dy = ((((Y[j] - yi) + 262144) & YM) - 262144) >> 4;
          const d2 = dx * dx + dy * dy;
          // bodies: pushed apart inside 3 LEDs
          if (d2 < 589824) {
            const w = 589824 - d2;
            if (d2 === 0) fx += i < j ? -64 : 64;
            else {
              fx -= (dx * w) >> 19;
              fy -= (dy * w) >> 19;
            }
          }
          // right in front, in the walker's own frame: within 3.5 LEDs ahead and 2.5 to either side
          const ah = (dx * hx + dy * hy) >> 12;
          if (ah <= 0 || ah >= 896) continue;
          const sd = (dy * hx - dx * hy) >> 12;
          if (sd >= 640 || sd <= -640) continue;
          if (ah < ba) {
            ba = ah;
            bs = sd;
          }
          const kj = KD[j];
          if (kj === kd) {
            // its own kind: no faster than the one in front
            const vj = (VX[j] * hx + VY[j] * hy) >> 12;
            if (vj < lim) lim = vj < 0 ? 0 : vj;
          } else if (kd !== 2) {
            // another kind: stop dead, and as far as it comes head on, step away from it; the party stops for
            // no one and shoulders its way through
            lim = 0;
            const ho = HO[kd * 3 + kj];
            if (ho > 0) lat += ((sd > 96 ? -96 : 96) * ho) >> 12;
          }
        }
      }
    }
    // the pillar: pushed out of it, and stopped in front of it
    if (pil > 0) {
      const px = ((((CX << 4) - xi + 131072) & XM) - 131072) >> 4;
      const py = ((((CY << 4) - yi + 262144) & YM) - 262144) >> 4;
      const reach = pil + 896;
      if (px < reach && px > -reach && py < reach && py > -reach && px * px + py * py < reach * reach) {
        const inner = pil + 384;
        if (px * px + py * py < inner * inner) {
          fx -= px >> 3;
          fy -= py >> 3;
        }
        const pa = (px * hx + py * hy) >> 12;
        const ps = (py * hx - px * hy) >> 12;
        if (pa > 0 && ps < pil + 320 && ps > -pil - 320) {
          lim = 0;
          if (pa < ba) {
            ba = pa;
            bs = ps;
          }
        }
      }
    }
    // a walker kept standing long enough tries to slip round whoever is in its way
    if (lim * 4 < PACE[i] && ba < 4096) {
      WAIT[i] += slow ? 4 : 2;
      if (WAIT[i] > pat) lat += bs > 0 ? -160 : bs < 0 ? 160 : (i & 1) === 1 ? 160 : -160;
    } else WAIT[i] = 0;
    FX[i] = fx + ((-hy * lat) >> 12);
    FY[i] = fy + ((hx * lat) >> 12);
    WANT[i] = STOP[i] > 0 ? 0 : lim;
  }
  // move
  const cap = 1600;
  for (let i = 0; i < nl; i++) {
    if (i >= n && i < NMAX) continue;
    if (i >= NMAX && LIFE[i] <= 0) continue;
    const kd = KD[i];
    const hx = HX[kd];
    const hy = HY[kd];
    const want2 = WANT[i];
    // ease toward the walker's own pace along its way and toward standing still across it
    const vf = (VX[i] * hx + VY[i] * hy) >> 12;
    const vs = (VY[i] * hx - VX[i] * hy) >> 12;
    const nf = vf + ((want2 - vf) >> 2);
    const ns = vs - (vs >> 3);
    let vx = ((hx * nf - hy * ns) >> 12) + FX[i] + ((next(st) >>> 26) - 32);
    let vy = ((hy * nf + hx * ns) >> 12) + FY[i] + ((next(st) >>> 26) - 32);
    if (vx > cap) vx = cap;
    else if (vx < -cap) vx = -cap;
    if (vy > cap) vy = cap;
    else if (vy < -cap) vy = -cap;
    VX[i] = vx;
    VY[i] = vy;
    const ox = X[i];
    const oy = Y[i];
    const x = (ox + vx) & XM;
    const y = (oy + vy) & YM;
    // off one end: a new walker comes in, of the kind the crowd is short of
    const wrapped = VERT[kd] ? y - oy > 65536 || oy - y > 65536 : x - ox > 65536 || ox - x > 65536;
    X[i] = x;
    Y[i] = y;
    if (STOP[i] > 0) STOP[i]--;
    if (i >= NMAX) {
      // a visitor leaves by the far end, or gives up after half a minute
      if (wrapped || --LIFE[i] <= 0) {
        LIFE[i] = 0;
        st.nv--;
      }
    } else if (wrapped) {
      const nk = kindNeed(st);
      if (nk >= 0 && nk !== kd && st.cnt[kd] > TGT[kd]) {
        st.cnt[kd]--;
        st.cnt[nk]++;
        KD[i] = nk;
        const p = PACE[i];
        VX[i] = (HX[nk] * p) >> 12;
        VY[i] = (HY[nk] * p) >> 12;
      }
    }
  }
  // light: every other row of the planes loses an eighth (each row every other step), then each walker lays
  // down its own
  for (let y = par; y < H; y += 2) {
    const e = y * W + W;
    for (let p = y * W; p < e; p++) {
      PR[p] -= (PR[p] + 7) >> 3;
      PG[p] -= (PG[p] + 7) >> 3;
      PB[p] -= (PB[p] + 7) >> 3;
    }
  }
  for (let i = par; i < nl; i += 2) {
    if (i >= n && i < NMAX) continue;
    if (i >= NMAX && LIFE[i] <= 0) continue;
    // a visitor out of time fades over its last two seconds
    const l = i >= NMAX && LIFE[i] < 120 ? Math.floor((LUM * LIFE[i]) / 120) : LUM;
    box(X[i] >> 4, Y[i] >> 4, l, KD[i]);
  }
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.up = 1700 + rndInt(st, 697);
  st.upT = st.up;
  st.upW = 1800 + rndInt(st, 3600);
  st.sw = 300 + rndInt(st, 1200);
  st.tw = 1500 + rndInt(st, 1800);
  st.pil = pillarOf(st);
  PR.fill(0);
  PG.fill(0);
  PB.fill(0);
  st.n = crowdOf(st);
  aim(st);
  for (let i = 0; i < st.n; i++) place(st, i, kindFor(st));
  for (let k = 0; k < PRE; k++) step(st);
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
  for (let p = 0; p < NP; p++) {
    const r = PR[p] >> 1;
    const g = PG[p] >> 1;
    const b = PB[p] >> 1;
    display.setPixel(p & 63, p >> 6, TONE[r > 4095 ? 4095 : r], TONE[g > 4095 ? 4095 : g], TONE[b > 4095 ? 4095 : b]);
  }
  // the pillar, seen from above: a dark grey disc with a lighter rim
  const pil = st.pil;
  if (pil > 0) {
    const rr = (pil >> 8) + 1;
    const p2 = pil * pil;
    const q = pil > 256 ? pil - 256 : 0;
    const q2 = q * q;
    for (let y = 64 - rr; y <= 64 + rr; y++) {
      const dy = y * 256 + 128 - CY;
      for (let x = 32 - rr; x <= 32 + rr; x++) {
        const dx = x * 256 + 128 - CX;
        const d2 = dx * dx + dy * dy;
        if (d2 >= p2) continue;
        if (d2 >= q2) display.setPixel(x, y, 70, 78, 96);
        else display.setPixel(x, y, 30, 33, 44);
      }
    }
  }
}
