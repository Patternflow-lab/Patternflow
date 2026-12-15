// ===== Patternflow pattern =====
// Title:   Kaye Leap
// Family:  kayeleap
// Idea:    Threads of a shampoo that thins as it is sheared fall onto a black glass plate and coil into heaps, and now and then a thread slides off its heap on a slick of its own thinned liquid and leaves again as a second jet that leaps out in an arc, flat at first and climbing steeper, until it strikes the falling thread and collapses back into the heap.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Kaye effect, first described by Alan Kaye in 1963 for a stream of a shear-thinning liquid poured onto its own heap, and explained by Versluis, Blom, van der Meer, van der Weele and Lohse (2006) as a jet that slides out of a dimple on a thin layer of its own sheared liquid, steepens and dies when it meets the incoming stream; liquid rope coiling where the stream lands; a stream that thins as it falls by keeping its flow; original, pattern round 521
// Round:   521
// ===============================
// @matrix 64x128
// @knobs Slip=-1..1, Pourers=0..4, Ramp=-1..1, Drop=-1..1
//
// Knob 1: Slip. How far the liquid thins when it is sheared. At -1 it is a syrup that never leaps, and each thread lays its rope in coiling piles twice as tall; at the opening a thread leaps out of its heap about every three seconds and the leap lives a second and a half; at 1 the leaps live two seconds and leave faster, and nearly all of them fly off the ends of the plate.
// Knob 2: Pourers. How many bottles pour at once: one at 0, three at 1, five at the opening, six from 2.75 up. When a bottle runs dry another starts at once in a free hand.
// Knob 3: Ramp. How the plate tilts. At 0 it lies flat and the leaps climb until they hit their thread; turned either way it tips down to that side, the heaps creep downhill and stay low, so leaps come less than half as often, and those that come mostly run downhill.
// Knob 4: Drop. How far the threads fall. At -1 the plate stands high, the threads are short and thick and the black glass under them shows a tall mirror of everything; at the opening the fall is long enough for leaps to reach a third of the way up; at 1 the plate is near the bottom, the threads fall the whole panel, thin and fast, coil wide and leap high.
//
// The pour. Each thread comes from a bottle above the panel and keeps its flow as it falls, so it thins as it speeds up. Where it lands it lays a coil that swings round, and the heap it builds spreads, creeps down a tilted plate and runs off the edges. A hand carries each bottle and keeps moving it a little, and now and then far across, so the thread leans and the heap moves; two hands that come within four LEDs step apart, so each thread builds its own heap; a bottle runs dry after twelve to twenty-eight seconds, its thread necks into beads on a thin string for a second or two, the string breaks and the last beads fall free, and at once a bottle of another colour starts in a free hand somewhere else. A heap takes the colour of what lands on it. The pouring moves along the plate every half minute or so, and the heaps it leaves drain away while new ones grow. Now and then a bottle glugs and a bulge runs down its thread. A leap needs a heap: the thread meets the heap in a dimple, slides off on its own sheared skin and leaves at a slant, its slant rising as the leap goes on. The black glass plate under it all mirrors the threads and the heaps.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const MAXS = 7; // threads at most: six pouring and one running dry
const NP = 128; // drops a thread, a ring
const GQ = 34; // gravity, Q8 LED a step a step
const NZY = -24 << 8; // the bottles' mouths, above the panel
const V0 = 300; // how fast the thread leaves the mouth, Q8 LED a step
const PREFILL = 500;
const NTINT = 7;
const NB = 16; // bottles remembered, a ring

// the shampoos: gold, emerald, rose, violet, aqua, pearl, coral
const TR = [255, 50, 255, 165, 40, 236, 255];
const TG = [168, 228, 64, 92, 206, 226, 112];
const TB = [36, 112, 150, 255, 255, 214, 70];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023]; // a in 65536 a turn
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];

// integer square root, digit by digit, no division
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

// reciprocals for drawing, so a piece of thread costs no division: 2^15 / n, 128 * 2^16 / r and 2^19 / r
const RCP = new Int32Array(512);
const IUT = new Int32Array(256);
const I2T = new Int32Array(256);
for (let i = 1; i < 512; i++) RCP[i] = ((1 << 15) / i) | 0;
for (let i = 0; i < 256; i++) {
  IUT[i] = ((128 << 16) / ((i << 3) + 4)) | 0;
  I2T[i] = ((1 << 19) / ((i << 3) + 4)) | 0;
}

// the thread's radius at a speed v>>4 (Q8 LED a step): it keeps its flow, so r goes as one over the root of v
const RAD = new Int32Array(160);
for (let i = 0; i < 160; i++) {
  const v = (i << 4) + 8;
  let r = (560 * isqrt(((V0 << 16) / v) | 0)) >> 8;
  if (r > 620) r = 620;
  if (r < 200) r = 200;
  RAD[i] = r;
}

// across a glossy tube, u 0..255 from the lit edge to the dark edge: the body's shade and the highlight, Q8
// light from the upper left and a little toward the eye, all in integers
const TUBE = new Int32Array(256);
const SPEC = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const u = i - 128; // -128..127, negative toward the light
  const nz = isqrt(16384 - u * u); // 0..128
  // diffuse: L = (-0.55, 0.83) in (across, toward the eye)
  let d = u * -70 + nz * 106; // Q14
  if (d < 0) d = 0;
  // a little brighter at the rim, where the liquid is seen through edge on
  const rim = 128 - nz;
  TUBE[i] = 70 + ((d * 150) >> 14) + ((rim * 70) >> 7);
  // highlight: half vector (-0.33, 0.94), raised to the 32nd power
  let hz = u * -42 + nz * 120; // Q14
  if (hz < 0) hz = 0;
  let p = (hz * 4) >> 0; // Q16
  if (p > 65535) p = 65535;
  for (let k = 0; k < 5; k++) p = (p * p) >>> 16;
  SPEC[i] = (p * 255) >> 16;
}

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 246,
    // the heap: height above the plate and colour, per column, Q8
    HP: new Int32Array(W),
    HR: new Int32Array(W),
    HG: new Int32Array(W),
    HB: new Int32Array(W),
    HT: new Int32Array(W),
    // threads
    on: new Int32Array(MAXS), // 0 resting, 1 pouring, 2 running dry
    tint: new Int32Array(MAXS), // the shampoo it is mostly
    bc: new Int32Array(MAXS), // its bottle in the ring
    bn: 0,
    cp: 32 << 8, // where along the plate the bottles are poured now, Q8
    ct: 32 << 8, // and where that is heading
    BR: new Int32Array(NB), // each bottle's colour: no two pours are quite the same
    BG: new Int32Array(NB),
    BB: new Int32Array(NB),
    nx: new Int32Array(MAXS), // the mouth, Q8
    nv: new Int32Array(MAXS), // the hand's drift, Q12 a step
    hx: new Int32Array(MAXS), // the hand, Q12
    tx: new Int32Array(MAXS), // where the hand is going
    life: new Int32Array(MAXS),
    rest: new Int32Array(MAXS),
    flow: new Int32Array(MAXS), // Q8
    glug: new Int32Array(MAXS),
    seq: new Uint32Array(MAXS),
    head: new Int32Array(MAXS),
    lx: new Int32Array(MAXS), // where the thread lands, Q8
    mode: new Int32Array(MAXS), // 0 coiling, 1 leaping
    dir: new Int32Array(MAXS),
    th: new Int32Array(MAXS), // the leap's slant from upright, 65536 a turn
    om: new Int32Array(MAXS), // how fast it steepens
    ref: new Int32Array(MAXS), // steps before it may leap again
    skip: new Int32Array(MAXS),
    sx: new Int32Array(MAXS), // where the leap lands and skips, Q8, -1 none
    sq: new Int32Array(MAXS), // steps since the skip last caught a drop
    cph: new Int32Array(MAXS), // the coil's phase
    ca: new Int32Array(MAXS), // the coil's amplitude, Q8
    land: new Int32Array(MAXS), // steps since a drop last landed
    rl: new Int32Array(MAXS), // the thread's radius where it lands, Q8
    // drops: place and speed Q8, kind (0 gone, 1 falling, 2 leaping, 3 skipping, 4 a bead as the bottle runs dry), sequence, colour, size
    PX: new Int32Array(MAXS * NP),
    PY: new Int32Array(MAXS * NP),
    VX: new Int32Array(MAXS * NP),
    VY: new Int32Array(MAXS * NP),
    PF: new Int32Array(MAXS * NP),
    PS: new Uint32Array(MAXS * NP),
    PC: new Int32Array(MAXS * NP),
    PZ: new Int32Array(MAXS * NP),
    // the frame: thread cover, shade across the tube, colour; then the finished colour for the mirror
    CV: new Uint8Array(W * H),
    CU: new Uint8Array(W * H),
    CI: new Uint8Array(W * H),
    CD: new Uint16Array(W * H),
    FR: new Uint8Array(W * H),
    FG: new Uint8Array(W * H),
    FB: new Uint8Array(W * H),
    PLR: new Int32Array(W),
    HY: new Int32Array(W),
    TP: new Int32Array(W),
    SB: new Int32Array(W),
    FL: new Int32Array(W),
  };
}

// knob readings for this step
function plateC(st) {
  // the plate's middle row, Q8: 54 at -1, 84 at the opening, 110 at 1
  return (54 << 8) + (((st.k4s + 4096) * 56 * 256) >> 13);
}
function tilt(st) {
  // Q8 LED of drop per LED across
  return (st.k3s * 100) >> 12;
}
function plateY(st, pc, tl, x) {
  return pc + (x - 32) * tl;
}

function farFrom(st, s) {
  // a spot for a mouth near where the pouring is now, away from the other threads
  let best = 32 << 8;
  let bd = -1;
  for (let k = 0; k < 6; k++) {
    let c = st.cp + (((rnd() % 31) - 15) << 8);
    if (c < 10 << 8) c = 10 << 8;
    if (c > 54 << 8) c = 54 << 8;
    let d = 1 << 20;
    for (let o = 0; o < MAXS; o++) {
      if (o === s || !st.on[o]) continue;
      const e = c - st.tx[o] < 0 ? st.tx[o] - c : c - st.tx[o];
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function start(st, s) {
  st.on[s] = 1;
  let t = rnd() % NTINT;
  for (let k = 0; k < 4; k++) {
    let used = false;
    for (let o = 0; o < MAXS; o++) if (o !== s && st.on[o] && st.tint[o] === t) used = true;
    if (!used) break;
    t = rnd() % NTINT;
  }
  st.tint[s] = t;
  // a little of another shampoo is in every bottle
  const u = rnd() % NTINT;
  const m = rnd() % 110;
  const e = st.bn;
  st.bn = (st.bn + 1) & (NB - 1);
  st.BR[e] = TR[t] + (((TR[u] - TR[t]) * m) >> 8);
  st.BG[e] = TG[t] + (((TG[u] - TG[t]) * m) >> 8);
  st.BB[e] = TB[t] + (((TB[u] - TB[t]) * m) >> 8);
  st.bc[s] = e;
  const x = farFrom(st, s);
  st.nx[s] = x;
  st.hx[s] = x << 4;
  st.tx[s] = x;
  st.nv[s] = 0;
  st.lx[s] = x;
  st.life[s] = 600 + (rnd() % 800);
  st.flow[s] = 200 + (rnd() % 110); // how far this hand tips its bottle
  st.glug[s] = 14; // the first glob
  st.mode[s] = 0;
  st.ref[s] = 50;
  st.sx[s] = -1;
  st.ca[s] = 0;
  st.land[s] = 99;
  st.seq[s] += 2;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let x = 0; x < W; x++) {
    st.HR[x] = 120 << 8;
    st.HG[x] = 120 << 8;
    st.HB[x] = 130 << 8;
  }
  for (let s = 0; s < MAXS; s++) {
    st.on[s] = 0;
    st.rest[s] = 0;
    st.seq[s] = 0;
    st.head[s] = 0;
    st.cph[s] = rnd() & 65535;
  }
  st.built = true;
}

// liquid lands on the plate: height and colour into three columns
function lay(st, x, amt, t) {
  for (let d = -1; d <= 1; d++) {
    const c = x + d;
    if (c < 0 || c >= W) continue;
    const a = d === 0 ? amt >> 1 : amt >> 2;
    st.HP[c] += a;
    // the new liquid tints the heap by its share of it
    let w = ((a << 12) / (st.HP[c] + 64)) | 0;
    if (w > 256) w = 256;
    st.HR[c] += (((st.BR[t] << 8) - st.HR[c]) * w) >> 8;
    st.HG[c] += (((st.BG[t] << 8) - st.HG[c]) * w) >> 8;
    st.HB[c] += (((st.BB[t] << 8) - st.HB[c]) * w) >> 8;
  }
}

// the coil a thread lays where it lands: its radius and the height of its stack, Q8
function coilR(rl) {
  return rl * 2 + 128;
}

function step(st) {
  st.now = (st.now + 1) >>> 0;
  // the pouring moves along the plate over half a minute or so
  if (rnd() % 1500 === 0) st.ct = (18 + (rnd() % 29)) << 8;
  st.cp += (st.ct - st.cp) >> 9;
  const slip = st.k1s; // -4096..4096
  let n = 1 + ((st.k2s * 2 + 512) >> 10); // 1, 3, 5, then 6
  if (n > MAXS - 1) n = MAXS - 1;
  const pc = plateC(st);
  const tl = tilt(st);
  const rampA = (st.k3s * 3880) >> 12; // the slope's angle, 65536 a turn, signed like the tilt
  // the fall, plate to mouth, in LEDs: 94 to 142
  const fall = (pc - NZY) >> 8;
  const HP = st.HP;
  const HT = st.HT;
  // the heap holds its shape until it stands steeper than the liquid can bear, syrup steepest;
  // a thick heap on a tilted plate creeps downhill, a thin film stays put; it drains slowly
  const yld = 330 - ((slip * 110) >> 12); // Q8 of height a column
  for (let x = 0; x < W; x++) HT[x] = HP[x];
  for (let x = 0; x < W - 1; x++) {
    const a = HT[x];
    const b = HT[x + 1];
    const sum = a + b;
    const d = a - b + ((tl * sum) >> 9);
    let f = 0;
    if (d > yld) f = ((d - yld) * 80) >> 8;
    else if (d < -yld) f = ((d + yld) * 80) >> 8;
    // never move more than a quarter of the side it leaves
    if (f > 0 && f > a >> 2) f = a >> 2;
    if (f < 0 && -f > b >> 2) f = -(b >> 2);
    HP[x] -= f;
    HP[x + 1] += f;
    if (f !== 0) {
      // colour goes with the liquid
      const src = f > 0 ? x : x + 1;
      const dst = f > 0 ? x + 1 : x;
      const af = f > 0 ? f : -f;
      let w = ((af << 8) / (HP[dst] + 64)) | 0;
      if (w > 128) w = 128;
      st.HR[dst] += ((st.HR[src] - st.HR[dst]) * w) >> 8;
      st.HG[dst] += ((st.HG[src] - st.HG[dst]) * w) >> 8;
      st.HB[dst] += ((st.HB[src] - st.HB[dst]) * w) >> 8;
    }
  }
  // it runs off the far side of the plate slowly, a little every sixteenth step
  if ((st.now & 15) === 0) {
    for (let x = 0; x < W; x++) {
      let h = HP[x];
      h -= ((h * 3) >> 8) + 1;
      if (h < 0) h = 0;
      HP[x] = h;
    }
  }
  // over the edges
  HP[0] = (HP[0] * 200) >> 8;
  HP[W - 1] = (HP[W - 1] * 200) >> 8;

  // as many bottles pour as the knob asks; when one runs dry the next starts at once in a free hand
  let act = 0;
  for (let s = 0; s < MAXS; s++) if (st.on[s] === 1) act++;
  for (let s = 0; s < MAXS; s++) {
    if (st.on[s] === 0) {
      if (st.rest[s] > 0) st.rest[s]--;
      else if (act < n) {
        start(st, s);
        act++;
      }
    } else if (st.on[s] === 1) {
      if (--st.life[s] <= 0 || act > n) {
        st.on[s] = 2;
        act--;
      }
    }
    if (st.on[s] === 2) {
      st.flow[s] -= 2;
      if (st.flow[s] <= 70) {
        st.on[s] = 0;
        st.rest[s] = 25 + (rnd() % 75);
        st.mode[s] = 0;
      }
    }
    // the hand wanders a little every few seconds, and now and then carries the bottle somewhere else
    if (st.on[s]) {
      if (rnd() % 300 === 0) st.tx[s] = farFrom(st, s);
      else if (rnd() % 60 === 0) {
        // of three spots near it, the one with the most room from the other hands
        let bd = -1;
        for (let k = 0; k < 3; k++) {
          let t = st.nx[s] + ((rnd() % 49) - 24) * 256;
          if (t < 8 << 8) t = 8 << 8;
          if (t > 56 << 8) t = 56 << 8;
          let d = 1 << 20;
          for (let o = 0; o < MAXS; o++) {
            if (o === s || !st.on[o]) continue;
            const e = t - st.tx[o] < 0 ? st.tx[o] - t : t - st.tx[o];
            if (e < d) d = e;
          }
          if (d > bd) {
            bd = d;
            st.tx[s] = t;
          }
        }
      }
    }
    // two hands closer than four LEDs step apart, six LEDs each way
    if (st.on[s] === 1) {
      for (let o = 0; o < MAXS; o++) {
        if (o === s || st.on[o] !== 1) continue;
        const d = st.nx[s] - st.nx[o];
        if (d <= -1024 || d >= 1024) continue;
        const up = d > 0 || (d === 0 && s > o);
        if (up ? st.tx[s] >= st.nx[s] + 1024 : st.tx[s] <= st.nx[s] - 1024) break;
        let t = st.nx[s] + (up ? 1536 : -1536);
        if (t < 8 << 8) t = 8 << 8;
        if (t > 56 << 8) t = 56 << 8;
        st.tx[s] = t;
        break;
      }
    }
    // in Q12, so the hand settles where it was sent and does not creep on past it
    let want = ((st.tx[s] << 4) - st.hx[s]) >> 7;
    if (want > 768) want = 768;
    if (want < -768) want = -768;
    st.nv[s] += (want - st.nv[s]) >> 3;
    st.hx[s] += st.nv[s];
    st.nx[s] = st.hx[s] >> 4;
    if (st.glug[s] > 0) st.glug[s]--;
    else if (st.on[s] === 1 && rnd() % 900 === 0) st.glug[s] = 6 + (rnd() % 6);
    const base = s * NP;
    // pour a drop: a steady thread; as the bottle runs dry the thread necks into beads on a
    // thin string, and at the last the string breaks and the beads fall free
    if (st.on[s]) {
      const neck = st.on[s] === 2 && st.flow[s] < 190;
      const loose = neck && st.flow[s] < 110;
      const bead = neck && (st.now & 3) === 0;
      if (!loose || bead) {
        const p = base + st.head[s];
        st.head[s] = (st.head[s] + 1) % NP;
        st.PX[p] = st.nx[s];
        st.PY[p] = NZY;
        st.VX[p] = st.nv[s] >> 4;
        st.VY[p] = V0;
        st.PF[p] = bead ? 4 : 1;
        st.PS[p] = st.seq[s]++;
        st.PC[p] = st.bc[s];
        let z = st.flow[s];
        if (st.glug[s] > 0) z += 90;
        // a bead keeps its size as it falls, so its size is its radius
        if (neck) z = bead ? st.flow[s] + 210 : 48;
        st.PZ[p] = z;
        if (loose) st.seq[s] += 3;
      }
    }
    // the leap begins, steepens and dies
    const li = st.lx[s] >> 8;
    const lc = li < 0 ? 0 : li > W - 1 ? W - 1 : li;
    if (st.ref[s] > 0) st.ref[s]--;
    const down = tl > 0 ? 1 : tl < 0 ? -1 : 0;
    if (st.mode[s] === 0) {
      let rate = ((slip + 2900) * 450) >> 12;
      if (rate < 0) rate = 0;
      if (st.on[s] === 1 && st.ref[s] === 0 && HP[lc] > 380 && rnd() % 10000 < rate) {
        st.mode[s] = 1;
        let d = rnd() & 1 ? 1 : -1;
        // on a slope it mostly leaves downhill
        const toward = tl < 0 ? -tl : tl;
        if (down !== 0 && rnd() % 256 < 128 + toward) d = down;
        st.dir[s] = d;
        st.th[s] = 9800 + (rnd() % 3400);
        st.om[s] = 80 - ((slip * 30) >> 12) + (rnd() % 40);
        let sp = ((slip + 4096) * 150) >> 13;
        sp += (((rampA < 0 ? -rampA : rampA) * 40) >> 8) | 0;
        st.skip[s] = rnd() % 256 < sp ? 1 : 0;
        st.sx[s] = -1;
        st.sq[s] = 0;
      }
    } else {
      st.th[s] -= st.om[s];
      if (st.th[s] < 1500) st.th[s] = 1500;
      const eff = st.th[s] + st.dir[s] * rampA;
      // it hits its own thread once it climbs steep enough, or, holding on a slope, it gives out
      if (eff < 2600 || st.on[s] !== 1 || rnd() % 10000 < 22) {
        st.mode[s] = 0;
        st.ref[s] = 10 + (rnd() % 20);
      }
    }
    if (st.sx[s] >= 0 && ++st.sq[s] > 30) st.sx[s] = -1;
    // the coil swings while the thread lays rope, and fades while it slides
    if (st.land[s] < 99) st.land[s]++;
    const cmax = st.mode[s] === 0 && st.on[s] === 1 && st.land[s] < 4 ? 256 : 0;
    st.ca[s] += (cmax - st.ca[s]) >> 3;
    st.cph[s] = (st.cph[s] + 2200 + fall * 14 - ((slip * 600) >> 12)) & 65535;
    // restitution, Q8: 0.42 at -1, 0.52 at the opening, 0.62 at 1
    const e = 107 + (((slip + 4096) * 52) >> 13);
    for (let k = 0; k < NP; k++) {
      const p = base + k;
      const f = st.PF[p];
      if (f === 0) continue;
      st.VY[p] += GQ;
      st.PX[p] += st.VX[p];
      st.PY[p] += st.VY[p];
      const x = st.PX[p] >> 8;
      if (x < -6 || x > W + 5 || st.PY[p] > (H + 10) << 8) {
        st.PF[p] = 0;
        continue;
      }
      if (x < 0 || x > W - 1) continue; // off the plate's ends it falls past
      const surf = plateY(st, pc, tl, x) - HP[x];
      if (st.PY[p] < surf || st.VY[p] <= 0) continue;
      const vin = st.VY[p] + ((st.VX[p] < 0 ? -st.VX[p] : st.VX[p]) >> 1);
      if (f === 1 || f === 4) {
        st.lx[s] = st.PX[p];
        st.land[s] = 0;
        let kv = vin >> 4;
        if (kv > 159) kv = 159;
        st.rl[s] = (RAD[kv] * st.PZ[p]) >> 8;
        if (st.mode[s] === 1) {
          // the dimple: the thread slides out on its own sheared skin and leaves at the leap's slant
          const a = st.th[s] + st.dir[s] * rampA;
          const v = (vin * e) >> 8;
          st.VX[p] = ((st.dir[s] * sinA(a) * v) >> 14) + (st.VX[p] >> 2);
          st.VY[p] = -((cosA(a) * v) >> 14);
          st.PX[p] += st.dir[s] * 160;
          st.PY[p] = surf - 96;
          st.PF[p] = 2;
          continue;
        }
        // the coil lays its rope round the landing point
        const off = ((((st.ca[s] * coilR(st.rl[s])) >> 8) * sinA(st.cph[s])) >> 14) >> 8;
        let lxx = x + off;
        if (lxx < 0) lxx = 0;
        if (lxx > W - 1) lxx = W - 1;
        lay(st, lxx, 30, st.PC[p]);
        st.PF[p] = 0;
        continue;
      }
      if (f === 2 && st.skip[s]) {
        if (st.sx[s] < 0) st.sx[s] = st.PX[p];
        const dx = st.PX[p] - st.sx[s];
        if (dx > -420 && dx < 420) {
          st.sq[s] = 0;
          const a = st.th[s] + 1400 + st.dir[s] * rampA;
          const v = (vin * (e - 30)) >> 8;
          st.VX[p] = ((st.dir[s] * sinA(a) * v) >> 14) + (st.VX[p] >> 2);
          st.VY[p] = -((cosA(a) * v) >> 14);
          st.PY[p] = surf - 96;
          st.PF[p] = 3;
          continue;
        }
      }
      lay(st, x, 30, st.PC[p]);
      st.PF[p] = 0;
    }
  }
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// one piece of thread from (x0, y0) to (x1, y1), Q8, radius r0 to r1, as a glossy capsule into the cover buffer
function piece(st, x0, y0, x1, y1, r0, r1, c, lv) {
  const dx = (x1 - x0) >> 4; // 1/16 LED
  const dy = (y1 - y0) >> 4;
  const len2 = dx * dx + dy * dy;
  const rm = r0 > r1 ? r0 : r1;
  let bx0 = ((x0 < x1 ? x0 : x1) - rm - 128) >> 8;
  let bx1 = ((x0 > x1 ? x0 : x1) + rm + 128) >> 8;
  let by0 = ((y0 < y1 ? y0 : y1) - rm - 128) >> 8;
  let by1 = ((y0 > y1 ? y0 : y1) + rm + 128) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  let len = isqrt(len2);
  if (len > 511) len = 511;
  // the unit normal, Q8, turned toward the light at the upper left
  let nx = 256;
  let ny = 0;
  const rl = RCP[len];
  if (len > 0) {
    nx = (-dy * rl) >> 7;
    ny = (dx * rl) >> 7;
  }
  if (nx + ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const inv = (rl * rl) >> 6; // 2^24 / len2, how far along from the dot product
  const ra = (r0 + r1) >> 1;
  const iu = IUT[(ra >> 3) & 255]; // across the tube to the shade table
  const i0 = I2T[(r0 >> 3) & 255]; // the round ends' cover, from the square of the distance
  const i1 = I2T[(r1 >> 3) & 255];
  // a steep piece is scanned row by row across its band only; a flat one across its box
  const ady = dy < 0 ? -dy : dy;
  const adx = dx < 0 ? -dx : dx;
  const band = ady > 0 && ady * 2 >= adx;
  let sl = 0;
  let hw = 0;
  if (band) {
    sl = (dx * RCP[ady]) >> 7; // LEDs across a LED down, Q8
    if (dy < 0) sl = -sl;
    hw = ((rm + 128) * ((len * RCP[ady]) >> 7)) >> 8; // the band's half width along a row, Q8
  }
  for (let y = by0; y <= by1; y++) {
    const ey = ((y << 8) + 128 - y0) >> 4;
    let xa = bx0;
    let xb = bx1;
    if (band) {
      const cx = x0 + ((((y << 8) + 128 - y0) * sl) >> 8);
      const lo = ((cx - hw - 128) >> 8) + 1;
      const hi = (cx + hw - 129) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    for (let x = xa; x <= xb; x++) {
      const ex = ((x << 8) + 128 - x0) >> 4;
      const dot = ex * dx + ey * dy;
      const s = (ex * nx + ey * ny) >> 4; // signed across, toward the light positive, Q8
      let a;
      if (dot <= 0 || dot >= len2) {
        // a round end: cover from the square of the distance, (r*r - d*d) / 2r
        const fx = dot <= 0 ? ex : ex - dx;
        const fy = dot <= 0 ? ey : ey - dy;
        const d2 = fx * fx + fy * fy; // 1/256 LED squared
        const r = dot <= 0 ? r0 : r1;
        const m = r * r - (d2 << 8);
        if (m <= -(r << 8)) continue;
        a = (((m >> 4) * (dot <= 0 ? i0 : i1)) >> 16) + 128;
      } else {
        let t = (dot * inv) >> 16; // 0..256
        if (t > 256) t = 256;
        const r = r0 + (((r1 - r0) * t) >> 8);
        a = r + 128 - (s < 0 ? -s : s);
      }
      if (a <= 0) continue;
      if (a > 255) a = 255;
      a = (a * lv) >> 8;
      const i = (y << 6) | x;
      if (a <= st.CV[i]) continue;
      let u = 128 - ((s * iu) >> 16);
      if (u < 0) u = 0;
      if (u > 255) u = 255;
      st.CV[i] = a;
      st.CU[i] = u;
      st.CI[i] = c;
      st.CD[i] = lv;
    }
  }
}

function radiusOf(st, p) {
  if (st.PF[p] === 4) return st.PZ[p];
  const ay = st.VY[p] < 0 ? -st.VY[p] : st.VY[p];
  const ax = st.VX[p] < 0 ? -st.VX[p] : st.VX[p];
  const v = ay > ax ? ay + (ax >> 1) : ax + (ay >> 1);
  let k = v >> 4;
  if (k > 159) k = 159;
  return (RAD[k] * st.PZ[p]) >> 8;
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  // the runtime clears the frame before draw, so black needs no write
  const CV = st.CV;
  CV.fill(0);
  const pc = plateC(st);
  const tl = tilt(st);
  // the threads, piece by piece; a falling thread stops where its coil begins
  for (let s = 0; s < MAXS; s++) {
    const base = s * NP;
    const lx = st.lx[s] >> 8;
    const lc = lx < 0 ? 0 : lx > W - 1 ? W - 1 : lx;
    const top = plateY(st, pc, tl, lc) - st.HP[lc];
    const ca = st.ca[s];
    const rl = st.rl[s];
    // the stack: tall in syrup, low in thin liquid, and only while the coil swings
    const hc = (((5 << 8) - ((st.k1s * 2) >> 4)) * ca) >> 8;
    const yct = top - hc;
    const coil = hc > 64;
    for (let k = 0; k < NP; k++) {
      const p = base + k;
      if (st.PF[p] === 0) continue;
      let q = base + ((k + 1) % NP);
      // a stretch of one kind is drawn two drops a piece: an even drop reaches over the odd one after it
      const fk = st.PF[p];
      if (st.PF[q] === fk && st.PS[q] === ((st.PS[p] + 1) >>> 0)) {
        if ((st.PS[p] & 1) === 0) {
          const q2 = base + ((k + 2) % NP);
          if (st.PF[q2] === fk && st.PS[q2] === ((st.PS[p] + 2) >>> 0)) q = q2;
        } else {
          const o = base + ((k + NP - 1) % NP);
          if (st.PF[o] === fk && st.PS[o] === ((st.PS[p] - 1) >>> 0)) continue;
        }
      }
      let x0 = st.PX[p];
      let y0 = st.PY[p];
      const r0 = radiusOf(st, p);
      // a bead is a ball on the string, the string runs through it at its own width
      if (fk === 4) piece(st, x0, y0, x0, y0, r0, r0, st.PC[p], 256);
      if (st.PF[q] !== 0 && (st.PS[q] === ((st.PS[p] + 1) >>> 0) || q !== base + ((k + 1) % NP))) {
        let x1 = st.PX[q];
        let y1 = st.PY[q];
        const ddx = x1 - x0;
        const ddy = y1 - y0;
        const lim = q !== base + ((k + 1) % NP) ? 5120 : 2560;
        if (ddx > -lim && ddx < lim && ddy > -lim && ddy < lim) {
          if (coil && st.PF[p] === 1 && st.PF[q] === 1) {
            // below the coil's top the thread is the coil
            if (y0 >= yct && y1 >= yct) continue;
            if (y0 > yct) {
              x0 = st.lx[s];
              y0 = yct;
            }
            if (y1 > yct) {
              x1 = st.lx[s];
              y1 = yct;
            }
          }
          let ra = r0;
          let rb = radiusOf(st, q);
          if (fk === 4) ra = rb;
          else if (st.PF[q] === 4) rb = ra;
          piece(st, x0, y0, x1, y1, ra, rb, st.PC[p], 256);
          continue;
        }
      }
      if (fk === 4 || (coil && st.PF[p] === 1 && y0 >= yct)) continue;
      piece(st, x0, y0, x0, y0, r0, r0, st.PC[p], 256);
    }
    if (coil) {
      // a helix seen from the side, fed from the top, so its turns slide down into the heap
      const R = (coilR(rl) * ca) >> 8;
      let pitch = (rl * 21) >> 3; // Q8 a turn
      if (pitch < 64) pitch = 64;
      const span = ((hc << 8) / pitch) | 0; // turns, Q8
      const M = 12;
      let px = st.lx[s];
      let py = yct;
      let pa = st.cph[s];
      for (let j = 1; j <= M; j++) {
        const t = ((j << 8) / M) | 0;
        const ang = (st.cph[s] - ((span * t) & 0xffffff)) & 65535;
        const rr = t < 64 ? (R * t) >> 6 : R;
        const x = st.lx[s] + ((rr * sinA(ang)) >> 14);
        const y = yct + ((hc * t) >> 8);
        const mid = (pa - (((pa - ang) & 65535) >> 1)) & 65535;
        const front = cosA(mid) > 0;
        piece(st, px, py, x, y, rl, rl, st.bc[s], front ? 256 : 150);
        px = x;
        py = y;
        pa = ang;
      }
    }
  }
  const FR = st.FR;
  const FG = st.FG;
  const FB = st.FB;
  // per column: the plate's row, where the heap starts, and the heap's light
  const PLR = st.PLR;
  const HY = st.HY;
  const TP = st.TP;
  const SB = st.SB;
  const FL = st.FL;
  for (let x = 0; x < W; x++) {
    const pl = plateY(st, pc, tl, x); // Q8
    const hp = st.HP[x];
    const tp = pl - hp; // the top of the liquid, Q8
    PLR[x] = pl >> 8;
    HY[x] = hp > 40 ? tp >> 8 : PLR[x];
    TP[x] = tp;
    const hl = x > 0 ? st.HP[x - 1] : hp;
    const hr = x < W - 1 ? st.HP[x + 1] : hp;
    let sl = (hr - hl) >> 1; // Q8 rise to the right
    if (sl > 512) sl = 512;
    if (sl < -512) sl = -512;
    SB[x] = 150 + ((sl * 70) >> 8);
    FL[x] = sl + 160;
  }
  // above every heap and the glass only thread can be lit
  let top = H;
  for (let x = 0; x < W; x++) {
    if (HY[x] < top) top = HY[x];
    if (PLR[x] < top) top = PLR[x];
  }
  for (let y = 0; y < top; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      const a = CV[i];
      let r = 0;
      let g = 0;
      let b = 0;
      if (a) {
        const c = st.CI[i];
        const u = st.CU[i];
        const lv = st.CD[i];
        const sh = (TUBE[u] * lv) >> 8;
        const sp = (SPEC[u] * lv) >> 8;
        r = (((((st.BR[c] * sh) >> 8) + sp) * a) >> 8);
        g = (((((st.BG[c] * sh) >> 8) + sp) * a) >> 8);
        b = (((((st.BB[c] * sh) >> 8) + sp) * a) >> 8);
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      FR[i] = r;
      FG[i] = g;
      FB[i] = b;
      if (a) display.setPixel(x, y, r, g, b);
    }
  }
  for (let y = top < 0 ? 0 : top; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (y >= PLR[x]) continue; // the glass, below
      const i = (y << 6) | x;
      let r = 0;
      let g = 0;
      let b = 0;
      if (y >= HY[x]) {
        // the heap: a glossy mound, lit from the upper left
        const yc = (y << 8) + 128;
        let cover = yc + 128 - TP[x];
        if (cover > 256) cover = 256;
        const depth = (yc - TP[x]) >> 8; // LEDs under the surface
        let sh = SB[x] - depth * 9;
        if (sh < 60) sh = 60;
        let hi = 0;
        if (depth <= 1) {
          const fl = FL[x];
          hi = fl > 0 ? (fl * (depth === 0 ? 130 : 50)) >> 8 : 0;
          if (hi > 170) hi = 170;
        }
        r = (((((st.HR[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
        g = (((((st.HG[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
        b = (((((st.HB[x] >> 8) * sh) >> 8) + hi) * cover) >> 8;
      }
      const a = CV[i];
      if (a) {
        const c = st.CI[i];
        const u = st.CU[i];
        const lv = st.CD[i];
        const sh = (TUBE[u] * lv) >> 8;
        const sp = (SPEC[u] * lv) >> 8;
        const cr = ((st.BR[c] * sh) >> 8) + sp;
        const cg = ((st.BG[c] * sh) >> 8) + sp;
        const cb = ((st.BB[c] * sh) >> 8) + sp;
        r += ((cr - r) * a) >> 8;
        g += ((cg - g) * a) >> 8;
        b += ((cb - b) * a) >> 8;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      FR[i] = r;
      FG[i] = g;
      FB[i] = b;
      if (r | g | b) display.setPixel(x, y, r, g, b);
    }
  }
  // the black glass: its lit edge, and under it the mirror
  for (let x = 0; x < W; x++) {
    const plr = PLR[x];
    const fr = (TP[x] + st.HP[x]) & 255;
    for (let y = plr < 0 ? 0 : plr; y < H; y++) {
      const my = 2 * plr - y - 1;
      let r = 0;
      let g = 0;
      let b = 0;
      if (my >= 0 && my < plr) {
        const j = (my << 6) | x;
        const fade = 92 - ((y - plr) * 2);
        const k = fade > 30 ? fade : 30;
        r = (FR[j] * k) >> 8;
        g = (FG[j] * k) >> 8;
        b = ((FB[j] * k) >> 8) + 2;
      }
      // the edge catches the soft light from the upper left
      if (y === plr) {
        const e = 70 - (x >> 1) - ((fr * 30) >> 8);
        r += e;
        g += e;
        b += e + 8;
      } else if (y === plr + 1) {
        const e = 24 - (x >> 2);
        r += e;
        g += e;
        b += e + 4;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
