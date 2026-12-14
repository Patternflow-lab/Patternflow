// ===== Patternflow pattern =====
// Title:   Counterflow
// Family:  laning
// Idea:    Two crowds walk the length of the panel through each other, amber going up and cyan coming down, and nobody does more than step aside from whoever is coming at them, yet within seconds the crowd sorts itself into lanes that stream past each other; crowd it and the lanes jam and melt, send a share across and the lanes tilt, put a wall with a door in the middle and the two sides take turns through it.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: lane formation in counterflowing pedestrians and driven colloids (Helbing and Molnar's social force model, 1995; Dzubiella, Hoffmann and Lowen, 2002), done here with a sidestep and a brake instead of forces at a distance. Original code, pattern round 472.
// Round:   472
// ===============================
// @matrix 64x128
// @knobs Crowd=-1..1, Keep=0..4, Cross=0..1, Door=0..1
//
// Knob 1: Crowd. How many walk, from 120 at -1 through 270 at the opening to 600 at 1. Few, they hardly meet and walk where they like; at the opening the lanes stand; packed, lanes thicken into ropes that clog where two meet head on and melt from the sides.
// Knob 2: Keep. Which way a walker steps when someone comes straight at them: at 0 always to their left, at 4 always to their right, and at the opening, 2, whichever side is clearer. With no habit the crowd breaks into many narrow lanes; with one, each crowd drifts to its own side.
// Knob 3: Cross. The share of the crowd that walks across the panel instead of along it, rose to the right and mint to the left, none at the opening and half at 1. The cross walkers stop for whoever is in their way, and the lanes break into slanting bands.
// Knob 4: Door. A wall across the middle of the panel with one door in it, none below 0.1 and a door 8 LEDs wide at 1. The two crowds pile up on either side and take turns through the gap.
//
// What the picture is. Each walker is a light with a short tail that fades in a third of a second, so a lane reads as a stream. Walkers who meet head on step aside; one who finds someone slower ahead, or someone crossing, brakes. That is all, and it is enough: a walker who has just stepped out of an oncoming lane is now behind someone going its way, and is never asked to step again, so lanes grow. The panel wraps top to bottom and side to side, so a lane can run for good. Now and then someone stops for a few seconds and the streams part round them; every minute or two a train empties and a packed block of one crowd pushes through the lanes from one end; and the balance between the two crowds wanders over a few minutes, so the lanes of one colour widen while the other's thin.
// The model. Places and speeds are integers in 4096ths of an LED, sixty steps a second. Walkers are sorted into 8-LED buckets each step and only look at the nine buckets round them. A neighbour inside 2.2 LEDs pushes back. One ahead within 8 LEDs and 2.5 to either side is answered by what it is: coming the other way, a sidestep away from it (toward the habit when it is dead ahead); going the same way or across, a brake that grows as it gets close. Speeds ease toward each walker's own pace. A walker who wraps off one end may be swapped for one of the other kind, so the crowd follows the knobs and the wandering balance. Light goes into three planes that lose a 32nd of themselves each step, and a soft-kneed tone curve turns each into a channel.
// What is not exact. Real walkers see more than eight LEDs ahead and slow before they stop; these see a box and brake.

const W = 64;
const H = 128;
const NP = W * H;
const XM = (W << 12) - 1; // places wrap in 4096ths of an LED
const YM = (H << 12) - 1;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1200; // steps run before the first frame, 20 s
const NMAX = 312; // walkers at Crowd 1
const NV = 32; // a train's visitors
const NT = NMAX + NV;
const NB = 512; // buckets of 4 by 4 LEDs, 16 across and 32 down
const LUM = 400; // light a walker lays down every other step

// heading of each kind: up, down, right, left
const HX = [0, 0, 1, -1];
const HY = [-1, 1, 0, 0];
// colours, 256ths of each channel: amber up, cyan down, rose right, mint left
const COL = new Int32Array([
  255, 150, 30,
  20, 170, 255,
  255, 70, 150,
  90, 255, 160,
]);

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
    cnt: new Int32Array(4),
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
  st.k2 = Math.max(-4096, Math.min(4096, Math.floor((kv[1] - 2) * 2048)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how many walk: 140 times 2 to the power 1.15 Crowd, 63 to 310
const crowdOf = (st) => Math.min(NMAX, pow2(140, (st.k1 * 4710) >> 12));
// the half door the knob asks for: the whole half panel below 0.1, down to 4 LEDs at 1
function doorOf(st) {
  if (st.k4 <= 410) return W << 11;
  return (W << 11) - Math.floor(((st.k4 - 410) * 114688) / 3686);
}

// which kind a new walker is: across in the share Cross asks (up to half), along otherwise, up in the share the
// balance has reached
function kindFor(st) {
  const cross = st.k3 >> 1;
  if (rndInt(st, 4096) < cross) return 2 + (next(st) & 1);
  return rndInt(st, 4096) < st.up ? 0 : 1;
}

// the kind the floor is shortest of against what the knobs and the balance ask, or -1 when none is short
const TGT = new Int32Array(4);
function kindNeed(st) {
  const n = st.n;
  const tc = (n * (st.k3 >> 1)) >> 12;
  TGT[2] = tc >> 1;
  TGT[3] = tc - TGT[2];
  const tv = n - tc;
  TGT[0] = (tv * st.up) >> 12;
  TGT[1] = tv - TGT[0];
  let best = -1;
  let most = 0;
  for (let k = 0; k < 4; k++) {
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
  VX[i] = HX[kd] * PACE[i];
  VY[i] = HY[kd] * PACE[i];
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
  // every minute or two a train empties a block of one crowd at one end
  if (--st.tw <= 0) {
    const kd = next(st) & 1;
    for (let v = 0; v < NV; v++) {
      const i = NMAX + v;
      KD[i] = kd;
      X[i] = rndInt(st, 65536) << 2;
      const row = kd === 0 ? H - 12 + rndInt(st, 11) : rndInt(st, 11);
      Y[i] = (row << 12) + rndInt(st, 4096);
      PACE[i] = 1000 + rndInt(st, 260);
      VX[i] = 0;
      VY[i] = HY[kd] * PACE[i];
      STOP[i] = 0;
      LIFE[i] = 1800;
      FX[i] = 0;
      FY[i] = 0;
      WANT[i] = PACE[i];
    }
    st.nv = NV;
    st.tw = 3600 + rndInt(st, 3600);
  }
  // the door eases toward what the knob asks
  const dt = doorOf(st);
  if (st.door < dt) st.door = Math.min(dt, st.door + 256);
  else if (st.door > dt) st.door = Math.max(dt, st.door - 256);
  const wall = st.door < W << 11;
  const hb = st.k2;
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
    if ((VX[i] * hx + VY[i] * hy) * 4 < PACE[i] ? (i & 3) !== ph : ((i ^ par) & 1) !== 0) continue;
    const xi = X[i];
    const yi = Y[i];
    // the box it looks in: 3 LEDs behind it to 10 ahead, and 3.2 to either side
    const c0 = (hx > 0 ? xi - 12303 : hx < 0 ? xi - 40959 : xi - 13119) >> 14;
    const c1 = (hx > 0 ? xi + 40959 : hx < 0 ? xi + 12303 : xi + 13119) >> 14;
    const r0 = (hy > 0 ? yi - 12303 : hy < 0 ? yi - 40959 : yi - 13119) >> 14;
    const r1 = (hy > 0 ? yi + 40959 : hy < 0 ? yi + 12303 : yi + 13119) >> 14;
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
          const ah = dx * hx + dy * hy;
          if (ah <= 0 || ah >= 2560) continue;
          const sd = dy * hx - dx * hy;
          if (sd >= 819 || sd <= -819) continue;
          const near = 2560 - ah;
          const kj = KD[j];
          const asd = sd < 0 ? -sd : sd;
          if (kj === (kd ^ 1)) {
            // coming straight at it: step away, toward the habit when dead ahead
            let s;
            if (sd > 96) s = -1;
            else if (sd < -96) s = 1;
            else s = hb > 0 ? 1 : hb < 0 ? -1 : (i & 1) * 2 - 1;
            lat += (s * near * (4096 + (s * hb > 0 ? (s * hb * 3) >> 1 : 0))) >> 17;
            // and a lean toward the habit whatever side it is on
            lat += (hb * near) >> 20;
          } else if (kj === kd) {
            // going its way: brake when close, and go round one who has all but stopped
            if (ah < 1024) brake += ((1024 - ah) * (819 - asd)) >> 11;
            const vj = VX[j] * hx + VY[j] * hy;
            if (vj * 3 < PACE[i]) {
              if (ah < 1280) lat += ((sd > 0 ? -1 : 1) * (1280 - ah) * (819 - asd)) >> 14;
            } else {
              // and fall in behind one who is walking
              lat += (sd * near) >> 16;
            }
          } else if (ah < 1280) {
            // crossing its way: give way
            brake += ((1280 - ah) * (819 - asd)) >> 10;
          }
        }
      }
    }
    // the wall: a walker going along the panel is drawn toward the door within 14 LEDs of it
    if (wall) {
      const wy = ((((yi - (64 << 12)) + 262144) & YM) - 262144) >> 4;
      const ay = wy < 0 ? -wy : wy;
      if (ay < 3584 && hy !== 0) {
        const xc = (xi >> 4) - 8192;
        const lim = (st.door >> 4) - 512;
        const tx = xc > lim ? lim : xc < -lim ? -lim : xc;
        fx += ((tx - xc) * (3584 - ay)) >> 17;
      }
    }
    FX[i] = fx + hy * -lat;
    FY[i] = fy + hx * lat;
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
    const vf = VX[i] * hx + VY[i] * hy;
    const vs = VY[i] * hx - VX[i] * hy;
    const nf = vf + ((want2 - vf) >> 4);
    const ns = vs - (vs >> 3);
    let vx = hx * nf - hy * ns + FX[i] + ((next(st) >>> 26) - 32);
    let vy = hy * nf + hx * ns + FY[i] + ((next(st) >>> 26) - 32);
    if (vx > cap) vx = cap;
    else if (vx < -cap) vx = -cap;
    if (vy > cap) vy = cap;
    else if (vy < -cap) vy = -cap;
    VX[i] = vx;
    VY[i] = vy;
    const oy = Y[i];
    let x = (X[i] + vx) & XM;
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
    const wrapped = (hy < 0 && y > oy + 65536) || (hy > 0 && y < oy - 65536) || (hx > 0 && x < X[i] - 65536) || (hx < 0 && x > X[i] + 65536);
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
        VX[i] = HX[nk] * p;
        VY[i] = HY[nk] * p;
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
  st.tw = 1500 + rndInt(st, 3000);
  st.door = doorOf(st);
  PR.fill(0);
  PG.fill(0);
  PB.fill(0);
  st.n = crowdOf(st);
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
