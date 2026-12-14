// ===== Patternflow pattern =====
// Title:   Counterflow
// Family:  laning
// Idea:    Two crowds walk through each other, amber going up and cyan coming down, and nobody does more than step aside from whoever comes at them and fall in behind whoever goes their way, yet within seconds the crowd sorts itself into lanes that stream past each other; turn the crowds to meet at an angle and the lanes lean and comb through each other in slanting fronts, put a wall with a door across the middle and the two sides pile up and take turns through it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: lane formation in counterflowing pedestrians and driven colloids (Helbing and Molnar's social force model, 1995; Dzubiella, Hoffmann and Lowen, 2002) and the slanting stripes of crossing flows (Cividini, Appert-Rolland and Hilhorst, 2013), done here with a sidestep, a steer and a brake instead of forces at a distance. Original code, pattern round 472.
// Round:   472
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Keep=0..4, Cross=0..1, Door=0..1
//
// Knob 1: Crowd. How many walk, from 56 at -1 through 126 at the opening to 279 at 1. Few, they hardly meet and walk where they like; at the opening the lanes stand; packed, the lanes thicken into ropes that bulge where two meet head on.
// Knob 2: Keep. How hard a walker tries to fall in behind someone going its way. At 0 nobody does, and the two crowds stay mixed, in clumps that shoulder through each other; at the opening, 2, the crowd sorts itself into lanes within half a minute; at 4 the lanes are single files, thin and many.
// Knob 3: Cross. The angle the two crowds meet at. At the opening, 0, cyan walks straight down against amber; turned up, cyan swings round toward the right until at 1 it walks straight across the panel. A quarter of the way the lanes lean; halfway the crowds gather into one broad slanting band; across, a walker gives way to one about to cross its path, and the two comb through each other in slanting fronts that jam and clear.
// Knob 4: Door. A wall across the middle of the panel with one door in it: none below 0.1, then a door that closes fast at first, 47 LEDs wide at a quarter, 25 at a half, 12 at three quarters and 8 at 1. Wide, the lanes squeeze into a few and pass; narrow, the two crowds pile up on either side and take turns through the gap.
//
// What the picture is. Each walker is a light with a short tail that fades in a quarter of a second, so a file of them reads as a stream. Walkers who meet head on step aside, and a walker with someone going its way just ahead steers in behind them; one who finds someone slower ahead, or someone about to cross its path, brakes. That is enough: a walker who has stepped out of an oncoming file is now behind someone going its way and stays there, so lanes grow. The panel wraps top to bottom and side to side, so a lane can run for good. Every minute or so a party of 32 in rose comes in at the right edge and cuts across; the lanes it crosses scatter, and they sort themselves again in about ten seconds behind it. Now and then someone stops for a few seconds, and the balance between the two crowds wanders over a few minutes, so the lanes of one colour widen while the other's thin.
// The model. Places and speeds are integers in 4096ths of an LED, sixty steps a second. Walkers are sorted into 4-LED buckets each step, and each looks only in the buckets under a box from 3 LEDs behind it to 10 ahead and 3.2 to either side, every other step (every fourth while it is held up). A neighbour inside 3 LEDs pushes back. One ahead in the box is answered by what it is. Of its own crowd: a brake when close, a step round it when it has all but stopped, and otherwise a steer in behind it as strong as Keep. Of another kind: a sidestep away from it as far as the two meet head on, and as far as they meet across, a brake if it is about to cross the walker's path. Speeds ease toward each walker's own pace along its heading and toward stillness across it, with a little noise. A walker who wraps off its far end may be swapped for one of the other crowd, so the crowd follows the knobs and the wandering balance. Light goes into three planes, every other row of which loses an eighth each step, and a soft-kneed tone curve turns each into a channel.
// What is not exact. Real walkers see further than ten LEDs and slow before they stop; these see a box and brake. Crossing crowds in experiments sort into clean diagonal stripes; these jam into slanting fronts that clear and form again.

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
// each kind's heading, 4096ths: amber walks up, cyan walks down at Cross 0 and swings round toward the right as
// Cross grows, walking straight across at 1, and the party walks left
const HX = new Int32Array([0, 0, -4096]);
const HY = new Int32Array([-4096, 4096, 0]);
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

function newState() {
  return {
    seed: 1,
    n: 0, // walkers on the floor
    nv: 0, // a train's visitors still walking
    // the share of the walkers along the panel who go up (4096ths), where it is heading and the steps to the next
    // heading; a stop and the steps to the next; a train and the steps to the next
    up: 2048,
    upT: 2048,
    upW: 0,
    sw: 0,
    tw: 0,
    // the wall's half door, 4096ths of an LED, as it eases
    door: W << 11,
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
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how many walk: 126 times 2 to the power 1.15 Crowd, 56 to 279
const crowdOf = (st) => Math.min(NMAX, pow2(126, (st.k1 * 4710) >> 12));
// the half door the knob asks for: the whole half panel below 0.1, then closing fast at first, as the square of
// what is left of the turn, down to 4 LEDs at 1
function doorOf(st) {
  if (st.k4 <= 410) return W << 11;
  const v = 4096 - Math.floor(((st.k4 - 410) * 4096) / 3686);
  return 16384 + 28 * ((v * v) >> 12);
}

// Cross sets cyan's heading, and with it the box each kind looks in (3 LEDs behind a walker to 10 ahead, and 3.2
// to either side) and how head on the kinds meet
function aim(st) {
  const a = (st.k3 * 64 + 2048) >> 12;
  HX[1] = SIN[a];
  HY[1] = SIN[64 - a];
  for (let k = 0; k < 3; k++) {
    const hx = HX[k];
    const hy = HY[k];
    let x0 = 1 << 30;
    let x1 = -x0;
    let y0 = x0;
    let y1 = -x0;
    for (let c = 0; c < 4; c++) {
      const f = c < 2 ? -12288 : 40960;
      const sd = (c & 1) === 0 ? -13107 : 13107;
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
    }
    st.nv = NV;
    st.tw = 2400 + rndInt(st, 2400);
  }
  // the door eases toward what the knob asks
  const dt = doorOf(st);
  if (st.door < dt) st.door = Math.min(dt, st.door + 256);
  else if (st.door > dt) st.door = Math.max(dt, st.door - 256);
  const wall = st.door < W << 11;
  const fk = st.k2;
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
    if (((VX[i] * hx + VY[i] * hy) >> 12) * 4 < PACE[i] ? (i & 3) !== ph : ((i ^ par) & 1) !== 0) continue;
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
    let brake = 0;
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
          // ahead, in the walker's own frame: how far in front, and how far to its right
          const ah = (dx * hx + dy * hy) >> 12;
          if (ah <= 0 || ah >= 2560) continue;
          const sd = (dy * hx - dx * hy) >> 12;
          if (sd >= 819 || sd <= -819) continue;
          const near = 2560 - ah;
          const asd = sd < 0 ? -sd : sd;
          const kj = KD[j];
          if (kj === kd) {
            // going its way: brake when close, and go round one who has all but stopped
            if (ah < 1024) brake += ((1024 - ah) * (819 - asd)) >> 11;
            const vj = (VX[j] * hx + VY[j] * hy) >> 12;
            if (vj * 3 < PACE[i]) {
              if (ah < 1280) lat += ((sd > 0 ? -1 : 1) * (1280 - ah) * (819 - asd)) >> 14;
            } else {
              // and fall in behind one who is walking
              lat += (((sd * near) >> 8) * fk) >> 19;
            }
          } else {
            // another kind: as far as it comes head on, step away from it, to the right when it is dead ahead
            const ho = HO[kd * 3 + kj];
            if (ho > 0) lat += ((sd > 96 ? -(near >> 5) : near >> 5) * ho) >> 12;
            // and as far as it comes across, give way to one about to cross the walker's path
            if (ah < 1280 && ho < 4096) {
              const vs = (VY[j] * hx - VX[j] * hy) >> 12;
              if (asd < 256 || (sd > 0 ? vs < 0 : vs > 0)) brake += ((((1280 - ah) * (819 - asd)) >> 10) * (4096 - ho)) >> 12;
            }
          }
        }
      }
    }
    // the wall: a walker going along the panel is drawn toward the door within 14 LEDs of it
    if (wall) {
      const wy = ((((yi - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const ay = wy < 0 ? -wy : wy;
      if (ay < 3584 && (hy > 2048 || hy < -2048)) {
        const xc = (xi >> 4) - 8192;
        const lim = (st.door >> 4) - 512;
        const tx = xc > lim ? lim : xc < -lim ? -lim : xc;
        fx += ((tx - xc) * (3584 - ay)) >> 17;
      }
    }
    FX[i] = fx + ((-hy * lat) >> 12);
    FY[i] = fy + ((hx * lat) >> 12);
    // a brake slows the walker along its own way
    const pace = STOP[i] > 0 ? 0 : PACE[i];
    let want2 = pace - (brake > pace ? pace : brake);
    if (want2 < 0) want2 = 0;
    WANT[i] = want2;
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
    const nf = vf + ((want2 - vf) >> 4);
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
    let y = (oy + vy) & YM;
    // the wall stops anyone outside the door
    if (wall) {
      const wy = ((((y - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const xc = (x >> 4) - 8192;
      const lim = (st.door >> 4) - 128;
      if (wy > -640 && wy < 640 && (xc > lim || xc < -lim)) {
        const owy = ((((oy - (64 << 12)) + 262144) & YM) - 262144) >> 4;
        y = (64 << 12) + (owy < 0 ? -10240 : 10240);
        VY[i] = 0;
      }
    }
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
    box(X[i] >> 4, Y[i] >> 4, LUM, KD[i]);
  }
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.up = 1700 + rndInt(st, 697);
  st.upT = st.up;
  st.upW = 1800 + rndInt(st, 3600);
  st.sw = 300 + rndInt(st, 1200);
  st.tw = 1500 + rndInt(st, 1800);
  st.door = doorOf(st);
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
  // the wall, a cool grey bar four LEDs deep with the door left open
  if (st.door < W << 11) {
    const lim = st.door >> 12;
    for (let x = 0; x < W; x++) {
      const xc = x * 2 + 1 - W;
      if (xc < lim * 2 && xc > -lim * 2) continue;
      for (let y = 62; y < 66; y++) display.setPixel(x, y, y === 62 || y === 65 ? 70 : 34, y === 62 || y === 65 ? 78 : 38, y === 62 || y === 65 ? 96 : 50);
    }
  }
}
