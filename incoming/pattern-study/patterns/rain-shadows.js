// ===== Patternflow pattern =====
// Title:   Rain Shadows
// Family:  rainprint
// Idea:    Rain darkens the paving wherever it reaches, so the crowd that opens its umbrellas as a shower comes over is printed on the stone in pale dry shadows, crisp where people stood waiting to cross and drawn out into streaks where they walked, until the rain fills them in or the next break dries the whole street around them.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 531
// Round:   531
// ===============================
// @matrix 64x128
// @knobs Showers=-1..1, Crowd=0..4, Linger=-1..1, Sun=-1..1
//
// Knob 1: Showers. What kind of rain comes over. At -1 a fine drizzle drifts in on a soft edge for minutes at a time and wets the street slowly, so the dry shadows are faint and long; at the opening one short shower follows another a few seconds behind, each on a clear front with drops that spot the stone before they join; at 1 cloudbursts arrive on a hard edge with fat drops half a minute or more apart, and people without umbrellas run.
// Knob 2: Crowd. How many people are about, from a few on their own at 0 to a packed crossing at 4.
// Knob 3: Linger. How long people stand. At -1 the lights never stop anyone and nobody pauses, so every shadow is a streak; at the opening people wait about nine seconds to cross, bunch up behind whoever got to the kerb first, and now and then stop to talk; at 1 they wait half a minute and stand about, so the shadows come out as crowds of crisp discs.
// Knob 4: Sun. How the sky behaves around the showers. At -1 it stays dull and the street stays wet for minutes, so each shower's prints linger; at the opening a slab dries in about half a minute; at 1 a hot sun breaks through even the showers, throws the umbrellas' shadows across the street and dries a slab in ten seconds.
//
// The street is seen from straight above: paving slabs on both pavements with a granite kerb, and a road with a zebra crossing across the middle. People walk up and down it, keep to their right so the two streams form lanes, and wait at the kerb while the crossing is held. A shower comes over on a front with drifting cells of heavier rain in it, under a cloud of its own weight that dims and cools the light, and the next comes in behind it; every drop darkens a few LEDs of whatever it lands on, so the stone spots before it goes dark, and a drop that lands on an umbrella only glints on it. Whoever has an umbrella opens it when the rain reaches them, and under it the stone stays dry until they move on and the rain finds the spot. Wet soles print footsteps on dry stone. Between showers the slabs dry first, the joints and the gutters last, in patches the wind carries along, and the hollows hold puddles that show the sky. People keep their umbrellas up for a few seconds after the rain stops, in case.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 20; // ms a step
const NP = 64; // people at most
const NS = 96; // glints of drops on umbrellas
const MSH = 3; // showers at once
const GW = 16; // the rain grid, cells of 4 x 4 LEDs
const GH = 32;
const NG = GW * GH;
const KERB0 = 50; // kerb rows 50..53
const ROAD0 = 54; // road rows 54..73
const ROAD1 = 74;
const KERB1 = 78; // kerb rows 74..77
const BODY = 640; // a person seen from above with no umbrella over them, Q8 LEDs
const PREFILL = 7000; // steps at most before the panel shows

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the angle of a slope 0..1 in Q8, in 256ths of a turn (0..32 for 0..45 degrees)
const ATN = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  // atan(t) ~ t (pi/4) + 0.273 t (1 - t), in turns: t/8 + 0.0435 t (1 - t)
  const t = i;
  ATN[i] = Math.floor((t * 32 + ((t * (256 - t) * 2850) >> 16)) / 256 + 0.5) | 0;
}
// the angle of (dx, dy) in 256ths of a turn, 0 along +x and 64 along +y
function ang(dx, dy) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = ATN[((ay << 8) / ax) | 0];
  else a = 64 - ATN[((ax << 8) / ay) | 0];
  if (dx < 0) a = 128 - a;
  if (dy < 0) a = 256 - a;
  return a & 255;
}

// the angle across an umbrella, read by quarter LEDs: 64 x 64 cells of Q4 offsets -128..127
const ANG = new Uint8Array(64 * 64);
for (let cy = 0; cy < 64; cy++)
  for (let cx = 0; cx < 64; cx++) ANG[cy * 64 + cx] = ang((cx << 2) - 126, (cy << 2) - 126);

const h32 = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (a ^ (a >>> 16)) >>> 0;
};
// value noise along a line: s in Q8 LEDs, a lattice of 2^ls LEDs, 0..255
function noise1(seed, s, ls) {
  const i = s >> (8 + ls);
  const f = (s >> ls) & 255;
  const a = h32((seed + i) >>> 0) & 255;
  const b = h32((seed + i + 1) >>> 0) & 255;
  const u = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  return a + (((b - a) * u) >> 8);
}
// value noise over the street: x, y in LEDs, a lattice of 2^ls LEDs, 0..255
function noise2(seed, x, y, ls) {
  const ix = x >> ls;
  const iy = y >> ls;
  const m = (1 << ls) - 1;
  const fx = (x & m) << (8 - ls);
  const fy = (y & m) << (8 - ls);
  const hx0 = Math.imul(ix, 0x9e3779b1);
  const hx1 = Math.imul(ix + 1, 0x9e3779b1);
  const hy0 = Math.imul(iy, 0x85ebca77);
  const hy1 = Math.imul(iy + 1, 0x85ebca77);
  const a = h32((seed ^ hx0 ^ hy0) >>> 0) & 255;
  const b = h32((seed ^ hx1 ^ hy0) >>> 0) & 255;
  const c = h32((seed ^ hx0 ^ hy1) >>> 0) & 255;
  const d = h32((seed ^ hx1 ^ hy1) >>> 0) & 255;
  const top = a + (((b - a) * fx) >> 8);
  const bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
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
const rndi = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---- the street ---------------------------------------------------------------

// what each LED is made of: 0 slab, 1 joint, 2 kerb, 3 asphalt, 4 paint, 5 gutter
const MAT = new Uint8Array(N);
const TX = new Int8Array(N); // the slab's tone and the stone's grain
const DRYF = new Uint8Array(N); // how fast it dries, 256ths
const LOW = new Uint8Array(N); // how deep a hollow it is, 0 where it is level
// dry and wet colours of each material
const DRYR = [156, 138, 170, 80, 212, 92];
const DRYG = [150, 132, 168, 80, 210, 90];
const DRYB = [140, 124, 164, 84, 202, 88];
const WETR = [66, 52, 80, 34, 130, 36];
const WETG = [70, 56, 84, 37, 136, 40];
const WETB = [80, 66, 94, 46, 144, 50];
// each material from dry to wet: wet stone darkens quickly and then barely more
const RR = new Uint8Array(6 * 256);
const RG = new Uint8Array(6 * 256);
const RB = new Uint8Array(6 * 256);
for (let m = 0; m < 6; m++)
  for (let w = 0; w < 256; w++) {
    const c = (w * (512 - w)) >> 8;
    RR[m * 256 + w] = DRYR[m] + (((WETR[m] - DRYR[m]) * c) >> 8);
    RG[m * 256 + w] = DRYG[m] + (((WETG[m] - DRYG[m]) * c) >> 8);
    RB[m * 256 + w] = DRYB[m] + (((WETB[m] - DRYB[m]) * c) >> 8);
  }

function layStreet(seed) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let m;
      let tone = 0;
      if (y >= KERB0 && y < ROAD0) m = y === ROAD0 - 1 ? 5 : 2;
      else if (y >= ROAD1 && y < KERB1) m = y === ROAD1 ? 5 : 2;
      else if (y >= ROAD0 && y < ROAD1) {
        m = 3;
        if (y >= ROAD0 + 2 && y < ROAD1 - 2 && ((x + 2) & 7) < 4) m = 4;
      } else {
        // slabs 12 x 8 in a running bond, the bond restarting at each pavement's own edge
        const yy = y < KERB0 ? KERB0 - 1 - y : y - KERB1;
        const band = yy >> 3;
        const off = (band & 1) * 6;
        const col = ((x + off) / 12) | 0;
        m = (yy & 7) === 7 || (x + off) % 12 === 0 ? 1 : 0;
        tone = (h32((seed ^ Math.imul(band + (y < KERB0 ? 0 : 97), 0x2545f491) ^ Math.imul(col, 0x9e3779b1)) >>> 0) % 13) - 6;
      }
      MAT[i] = m;
      const grain = (h32((i + seed) >>> 0) % 5) - 2;
      TX[i] = tone + grain;
      // hollows where puddles stand: in the gutters, and here and there on the slabs and the road
      const n = noise2(seed ^ 0x3c6ef372, x, y, 3);
      let low = n > 186 ? (n - 186) * 3 : 0;
      if (m === 5) low = 120 + (noise2(seed ^ 0x1b873593, x, 0, 2) >> 1);
      if (m === 2 || m === 4) low = 0;
      LOW[i] = low > 255 ? 255 : low;
      let f = m === 0 ? 236 : m === 1 ? 70 : m === 2 ? 214 : m === 3 ? 196 : m === 4 ? 244 : 46;
      f += (noise2(seed ^ 0x6a09e667, x, y, 3) - 128) >> 3;
      f -= LOW[i] >> 1;
      DRYF[i] = f < 16 ? 16 : f > 255 ? 255 : f;
    }
}

// ---- people -------------------------------------------------------------------

// umbrellas: base colour, second colour for two-tone gores, and 1 for a clear one
const UR = [26, 26, 36, 120, 188, 204, 30, 22, 206, 180, 30, 0];
const UG = [26, 30, 44, 24, 40, 150, 92, 108, 204, 36, 30, 0];
const UB = [30, 38, 92, 40, 36, 28, 60, 120, 198, 40, 34, 0];
const U2R = [26, 26, 36, 120, 188, 204, 30, 22, 206, 236, 230, 0];
const U2G = [26, 30, 44, 24, 40, 150, 92, 108, 204, 232, 228, 0];
const U2B = [30, 38, 92, 40, 36, 28, 60, 120, 198, 226, 222, 0];
const NU = 12;
const UW = [5, 4, 3, 2, 2, 2, 2, 2, 1, 2, 2, 3]; // how often each is carried
const UWS = 30;
// coats and hair seen from above
const CR = [44, 70, 120, 150, 40, 170, 90];
const CG = [46, 64, 40, 120, 70, 166, 90];
const CB = [56, 52, 40, 70, 110, 150, 96];
const HR = [24, 70, 120];
const HG = [20, 46, 112];
const HB = [18, 30, 100];

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 8192,
    k3s: 0,
    k4s: 246,
    wet: new Uint16Array(N),
    ri: new Uint8Array(NG), // rain on each cell, 0..255
    racc: new Int32Array(NG),
    dr: new Uint16Array(NG), // how fast each cell dries in the wind and the gaps of sky, 256ths
    wx: 0, // how far the wind has carried the gaps, Q8 LEDs
    wy: 0,
    // showers
    son: new Uint8Array(MSH),
    sdx: new Int32Array(MSH),
    sdy: new Int32Array(MSH),
    sfront: new Int32Array(MSH),
    sv: new Int32Array(MSH),
    sramp: new Int32Array(MSH),
    slen: new Int32Array(MSH),
    stail: new Int32Array(MSH),
    speak: new Int32Array(MSH),
    samp: new Int32Array(MSH),
    sseed: new Uint32Array(MSH),
    sdark: new Int32Array(MSH), // how heavy its cloud is, 0..255
    nextShower: 0,
    last: 0, // the shower that came last
    nshow: 0, // showers so far
    wind: 0, // the weather's heading, 256ths of a turn off straight down
    cloud: 0, // how much of the sky is shower cloud, 0..255
    // the crossing
    hold: 0, // 1 while the crossing is held
    lightT: 0, // ms left in this phase
    // people
    pon: new Uint8Array(NP),
    px: new Int32Array(NP),
    py: new Int32Array(NP),
    pdir: new Int32Array(NP),
    pspd: new Int32Array(NP),
    plx: new Int32Array(NP),
    pvx: new Int32Array(NP),
    pr: new Int32Array(NP),
    pu: new Uint8Array(NP),
    pcol: new Uint8Array(NP),
    popen: new Int32Array(NP),
    preact: new Int32Array(NP),
    pclose: new Int32Array(NP),
    pwas: new Uint8Array(NP),
    pht: new Uint8Array(NP),
    pwait: new Int32Array(NP),
    psole: new Int32Array(NP),
    pstride: new Int32Array(NP),
    pfoot: new Uint8Array(NP),
    phair: new Uint8Array(NP),
    pcoat: new Uint8Array(NP),
    pspin: new Int32Array(NP), // the umbrella's turn, 256ths
    np: 0,
    act: new Uint8Array(NP), // who is out, in order
    na: 0,
    ord: new Uint8Array(NP), // the same by where they stand up the street
    sy: new Int32Array(NP),
    rank: new Uint8Array(NP),
    occ: new Uint8Array(NG), // 1 on the rain cells someone stands under
    prad: new Int32Array(NP), // this frame's room of each, Q8 LEDs
    pinv: new Int32Array(NP), // and 2^24 over its square in Q4
    // glints
    gx: new Uint8Array(NS),
    gy: new Uint8Array(NS),
    ga: new Uint8Array(NS),
    gi: 0,
    seed: 1,
    // drawing
    own: new Uint8Array(N),
    shd: new Uint8Array(N),
    spk: new Uint8Array(N),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd();
  layStreet(st.seed);
  st.wind = (rndi(97) - 48) | 0;
  st.lightT = 4000 + rndi(8000);
  st.nextShower = 2000 + rndi(6000);
  st.built = true;
}

// ---- the knobs, as the simulation reads them --------------------------------------

// a value across -1..1 (k in Q12) between three stops
function lerp3(k, lo, mid, hi) {
  if (k < 0) return mid + (((mid - lo) * k) >> 12);
  return mid + (((hi - mid) * k) >> 12);
}

// ---- showers --------------------------------------------------------------------

// where the corners of the panel fall along a heading, Q8 LEDs
function spanOf(dx, dy) {
  let lo = 1 << 30;
  let hi = -(1 << 30);
  for (let c = 0; c < 4; c++) {
    const x = c & 1 ? W << 8 : 0;
    const y = c & 2 ? H << 8 : 0;
    const p = (x * dx + y * dy) >> 14;
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  return [lo, hi];
}

function newShower(st) {
  let s = -1;
  for (let k = 0; k < MSH; k++) if (!st.son[k]) s = k;
  if (s < 0) return;
  const k1 = st.k1s;
  st.wind += rndi(41) - 20;
  if (st.wind > 56) st.wind = 56;
  if (st.wind < -56) st.wind = -56;
  const ai = ((64 + st.wind) & 255) << 2; // straight down is a quarter turn from +x
  st.sdx[s] = SIN[(ai + 256) & 1023];
  st.sdy[s] = SIN[ai];
  const [lo] = spanOf(st.sdx[s], st.sdy[s]);
  st.sramp[s] = lerp3(k1, 48, 12, 3) << 8;
  const len = lerp3(k1, 600, 100, 90);
  st.slen[s] = (len + rndi(len)) << 8;
  st.stail[s] = lerp3(k1, 120, 40, 14) << 8;
  st.speak[s] = lerp3(k1, 70, 160, 255) - rndi(30);
  st.samp[s] = lerp3(k1, 40, 100, 150);
  const v = lerp3(k1, 21, 36, 61); // Q8 LEDs a step: 4, 7 and 12 LEDs a second
  st.sv[s] = v + rndi((v >> 2) + 1);
  st.sfront[s] = lo - 256;
  st.sseed[s] = rnd();
  st.sdark[s] = 70 + rndi(186);
  st.son[s] = 1;
  st.last = s;
  st.nshow++;
}

function showers(st) {
  const k1 = st.k1s;
  let want = 0;
  for (let s = 0; s < MSH; s++) {
    if (!st.son[s]) continue;
    st.sfront[s] += st.sv[s];
    const [, hi] = spanOf(st.sdx[s], st.sdy[s]);
    if (st.sfront[s] - st.slen[s] - st.stail[s] > hi + 2048) st.son[s] = 0;
    else if (st.sdark[s] > want) want = st.sdark[s];
  }
  // the wind carries the gaps in the cloud along
  const wa = ((64 + st.wind) & 255) << 2;
  st.wx += (SIN[(wa + 256) & 1023] * 3) >> 12;
  st.wy += (SIN[wa] * 3) >> 12;
  st.nextShower -= STEP;
  if (st.nextShower <= 0) {
    newShower(st);
    // the next one comes in behind it: a spell without rain at any one place, then the next front
    const s0 = st.last;
    const pass = (((st.slen[s0] + st.stail[s0]) * STEP) / st.sv[s0]) | 0;
    const gap = lerp3(k1, 2500, 5000, 30000);
    st.nextShower = pass + gap + rndi(gap);
  }
  // the clouds thicken over a shower, each shower's its own, and clear after it
  st.cloud += (want - st.cloud) >> 5;
}

// rain on each 4 x 4 cell from the showers over it
function rainGrid(st) {
  const ri = st.ri;
  ri.fill(0);
  // where the street dries fast and where slowly: patches of sun and wind the size of half the street
  const dr = st.dr;
  for (let cy = 0; cy < GH; cy++)
    for (let cx = 0; cx < GW; cx++) {
      const n = noise2(st.seed ^ 0x2f6b4c1d, ((cx << 2) + 2) - (st.wx >> 8), ((cy << 2) + 2) - (st.wy >> 8), 5);
      dr[cy * GW + cx] = 64 + ((n * 3) >> 1);
    }
  for (let s = 0; s < MSH; s++) {
    if (!st.son[s]) continue;
    const dx = st.sdx[s];
    const dy = st.sdy[s];
    const front = st.sfront[s];
    const ramp = st.sramp[s];
    const len = st.slen[s];
    const tail = st.stail[s];
    const peak = st.speak[s];
    const amp = st.samp[s];
    const seed = st.sseed[s];
    // the cells ride with the shower
    const ox = ((front >> 6) * dx) >> 8;
    const oy = ((front >> 6) * dy) >> 8;
    for (let cy = 0; cy < GH; cy++) {
      const y = (cy << 10) + 512;
      for (let cx = 0; cx < GW; cx++) {
        const x = (cx << 10) + 512;
        const p = (x * dx + y * dy) >> 14;
        const q = (y * dx - x * dy) >> 14;
        let u = front - p + ((noise1(seed, q, 3) - 128) * ramp >> 7);
        if (u <= 0) continue;
        let v;
        if (u < ramp) v = ((peak * u) / ramp) | 0;
        else if (u < len) v = peak;
        else if (u < len + tail) v = ((peak * (len + tail - u)) / tail) | 0;
        else continue;
        const n = noise2(seed ^ 0x5bd1e995, (x - ox) >> 8, (y - oy) >> 8, 4);
        v = (v * (256 - ((amp * (255 - n)) >> 8))) >> 8;
        const c = cy * GW + cx;
        if (v > ri[c]) ri[c] = v > 255 ? 255 : v;
      }
    }
  }
}

// wet one LED by a (0..255 wet units)
function wetAt(st, x, y, a) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = y * W + x;
  const v = st.wet[i] + (a << 8);
  st.wet[i] = v > 65535 ? 65535 : v;
}

// is (x, y) in LEDs under someone? 0 no, 1 under a person, 2 under an open umbrella
function coverAt(st, x, y) {
  const qx = (x << 8) + 128;
  const qy = (y << 8) + 128;
  let hit = 0;
  for (let k = 0; k < st.na; k++) {
    const p = st.act[k];
    const dx = qx - st.px[p];
    const dy = qy - st.py[p];
    if (dx > 2048 || dx < -2048 || dy > 2048 || dy < -2048) continue;
    let r = (st.pr[p] * st.popen[p]) >> 8;
    if (r < BODY) r = BODY;
    if (dx * dx + dy * dy < r * r) {
      if (r > BODY && st.popen[p] > 200) return 2;
      hit = 1;
    }
  }
  return hit;
}

function drops(st) {
  const k1 = st.k1s;
  const rate = lerp3(k1, 30, 18, 18);
  const size = lerp3(k1, 0, 110, 255);
  const ac = 30 + ((size * 110) >> 8);
  const ae = 8 + ((size * 60) >> 8);
  const ad = size > 170 ? ((size - 170) * 150) >> 8 : 0;
  const ri = st.ri;
  for (let c = 0; c < NG; c++) {
    const v = ri[c];
    if (v === 0) continue;
    st.racc[c] += v * rate;
    while (st.racc[c] >= 65536) {
      st.racc[c] -= 65536;
      const r = rnd();
      const x = ((c & 15) << 2) + (r & 3);
      const y = ((c >> 4) << 2) + ((r >> 2) & 3);
      const cov = st.occ[c] ? coverAt(st, x, y) : 0;
      if (cov === 2) {
        const g = st.gi;
        st.gx[g] = x;
        st.gy[g] = y;
        st.ga[g] = 1;
        st.gi = (g + 1) % NS;
        continue;
      }
      if (cov === 1) continue;
      const f = 192 + ((r >> 8) & 127); // each drop a little bigger or smaller
      wetAt(st, x, y, (ac * f) >> 8);
      const e = (ae * f) >> 8;
      wetAt(st, x - 1, y, e);
      wetAt(st, x + 1, y, e);
      wetAt(st, x, y - 1, e);
      wetAt(st, x, y + 1, e);
      if (ad) {
        const d = (ad * f) >> 8;
        wetAt(st, x - 1, y - 1, d);
        wetAt(st, x + 1, y - 1, d);
        wetAt(st, x - 1, y + 1, d);
        wetAt(st, x + 1, y + 1, d);
      }
    }
  }
}

// a sixteenth of the street dries a step, the whole of it every 320 ms
function dry(st) {
  const k4 = st.k4s;
  // Q8 wet units a visit for the fastest-drying stone: about 400 s, 45 s and 9 s from wet to dry
  const rate = k4 < 0 ? 500 + ((440 * k4) >> 12) : 500 + ((1600 * k4) >> 12);
  const band = ((st.now / STEP) | 0) & 15;
  const y0 = band << 3;
  const wet = st.wet;
  for (let y = y0; y < y0 + 8; y++) {
    const rrow = (y >> 2) * GW;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const w = wet[i];
      if (w === 0) continue;
      let damp = 256 - st.ri[rrow + (x >> 2)] * 3;
      if (damp <= 0) continue;
      const d = (((((rate * DRYF[i]) >> 8) * damp) >> 7) * st.dr[rrow + (x >> 2)]) >> 8;
      wet[i] = w > d ? w - d : 0;
    }
  }
}

// ---- people ---------------------------------------------------------------------

function rainOn(st, x, y) {
  let cx = x >> 10;
  let cy = y >> 10;
  if (cx < 0) cx = 0;
  if (cx > GW - 1) cx = GW - 1;
  if (cy < 0) cy = 0;
  if (cy > GH - 1) cy = GH - 1;
  return st.ri[cy * GW + cx];
}

function spawn(st) {
  let p = -1;
  for (let k = 0; k < NP; k++)
    if (!st.pon[k]) {
      p = k;
      break;
    }
  if (p < 0) return;
  const dir = rnd() & 1 ? 1 : -1;
  const x = (6 << 8) + rndi(52 << 8);
  const y = dir > 0 ? -(8 << 8) : (H + 8) << 8;
  // not on top of someone just in
  for (let q = 0; q < NP; q++) {
    if (!st.pon[q]) continue;
    const dx = st.px[q] - x;
    const dy = st.py[q] - y;
    if (dx > -3072 && dx < 3072 && dy > -3072 && dy < 3072) return;
  }
  st.pon[p] = 1;
  st.px[p] = x;
  st.py[p] = y;
  st.plx[p] = x;
  st.pvx[p] = 0;
  st.pdir[p] = dir;
  st.pspd[p] = 33 + rndi(17);
  st.pr[p] = 1280 + rndi(410);
  st.pu[p] = rndi(100) < 88 ? 1 : 0;
  let w = rndi(UWS);
  let u = 0;
  while (w >= UW[u]) {
    w -= UW[u];
    u++;
  }
  st.pcol[p] = u;
  st.pht[p] = rnd() & 255;
  st.phair[p] = rndi(3);
  st.pcoat[p] = rndi(7);
  st.pspin[p] = rnd() & 255;
  const wet = rainOn(st, x, y > 0 ? y : 0) > 24;
  st.popen[p] = st.pu[p] && wet ? 256 : 0;
  st.pwas[p] = wet ? 1 : 0;
  st.preact[p] = 0;
  st.pclose[p] = 0;
  st.pwait[p] = 0;
  st.psole[p] = 0;
  st.pstride[p] = rndi(1792);
  st.pfoot[p] = rnd() & 1;
  st.np++;
}

// the people out, in the order of their slots
function listPeople(st) {
  let n = 0;
  for (let p = 0; p < NP; p++) if (st.pon[p]) st.act[n++] = p;
  st.na = n;
}

// how much room someone takes, Q8 LEDs
function roomOf(st, p) {
  const r = (st.pr[p] * st.popen[p]) >> 8;
  return r > BODY ? r : BODY;
}

function lights(st) {
  const k3 = st.k3s;
  st.lightT -= STEP;
  if (st.lightT > 0) return;
  const holdMs = k3 < -3600 ? 0 : lerp3(k3, 2000, 9000, 30000);
  if (st.hold || holdMs === 0) {
    st.hold = 0;
    st.lightT = 11000 + rndi(4000);
  } else {
    st.hold = 1;
    st.lightT = holdMs + rndi(holdMs >> 2);
  }
}

function people(st) {
  const k2 = st.k2s;
  const k3 = st.k3s;
  const want = 3 + ((k2 * 7) >> 12);
  if (st.np < want && rndi(12) === 0) spawn(st);
  lights(st);
  const stopP = k3 < -3600 ? 0 : ((k3 + 4096) * 3) >> 12; // in 10000ths a step
  listPeople(st);
  const act = st.act;
  const na = st.na;
  // the same people by where they stand up the street, so each looks only at those near
  const ord = st.ord;
  const sy = st.sy;
  const rank = st.rank;
  for (let k = 0; k < na; k++) {
    const p = act[k];
    const yy = st.py[p];
    let j = k;
    while (j > 0 && sy[j - 1] > yy) {
      ord[j] = ord[j - 1];
      sy[j] = sy[j - 1];
      j--;
    }
    ord[j] = p;
    sy[j] = yy;
  }
  for (let j = 0; j < na; j++) rank[ord[j]] = j;
  for (let k = 0; k < na; k++) {
    const p = act[k];
    const dir = st.pdir[p];
    let x = st.px[p];
    let y = st.py[p];
    const rh = rainOn(st, x, y < 0 ? 0 : y);
    // the umbrella
    if (st.pu[p]) {
      if (rh > 24) {
        if (!st.pwas[p] && st.popen[p] === 0) st.preact[p] = 8 + rndi(60);
        st.pwas[p] = 1;
        if (st.popen[p] < 256) {
          if (st.preact[p] > 0) st.preact[p]--;
          else st.popen[p] = st.popen[p] + 14 > 256 ? 256 : st.popen[p] + 14;
        }
        st.pclose[p] = 100 + rndi(500);
      } else {
        st.pwas[p] = 0;
        if (st.popen[p] > 0) {
          if (st.pclose[p] > 0) st.pclose[p]--;
          else st.popen[p] = st.popen[p] > 9 ? st.popen[p] - 9 : 0;
        }
      }
    }
    // how fast they would like to go
    let v = st.pspd[p];
    if (rh > 24 && !st.pu[p]) v = (v * 7) >> 2;
    else if (rh > 24) v = (v * 9) >> 3;
    const onRoad = y > (KERB0 << 8) && y < (KERB1 << 8);
    const room = roomOf(st, p);
    // a stop to talk or look at a phone, on the pavement
    if (st.pwait[p] > 0) {
      st.pwait[p]--;
      v = 0;
    } else if (!onRoad && y > 0 && y < H << 8 && stopP && rndi(10000) < stopP) {
      st.pwait[p] = 150 + rndi(150 + (((k3 + 4096) * 900) >> 12));
      v = 0;
    }
    // the kerb while the crossing is held
    if (st.hold && !onRoad) {
      if (dir > 0 && y < KERB0 << 8) {
        const room2 = (KERB0 + 2) * 256 - room - y;
        if (room2 < v) v = room2 > 0 ? room2 : 0;
      } else if (dir < 0 && y > KERB1 << 8) {
        const room2 = y - room - (KERB1 - 2) * 256;
        if (room2 < v) v = room2 > 0 ? room2 : 0;
      }
    }
    // the people around them; near the kerb while the crossing is held, whoever is blocked waits behind
    const queue = st.hold && (dir > 0 ? y > (KERB0 - 26) << 8 && y < KERB0 << 8 : y < (KERB1 + 26) << 8 && y > KERB1 << 8);
    let side = 0;
    let ja = rank[p];
    while (ja > 0 && sy[ja - 1] >= y - 6400) ja--;
    let jb = rank[p] + 1;
    while (jb < na && sy[jb] <= y + 6400) jb++;
    for (let jq = ja; jq < jb; jq++) {
      const q = ord[jq];
      if (q === p || !st.pon[q]) continue;
      const dx = st.px[q] - x;
      const ahead = (st.py[q] - y) * dir;
      if (ahead < -4096 || ahead > 6144 || dx > 4096 || dx < -4096) continue;
      const rr = room + roomOf(st, q);
      const adx = dx < 0 ? -dx : dx;
      if (st.pdir[q] === dir) {
        // someone ahead going the same way: keep behind them, or step round if they have stopped
        if (ahead > 0 && adx < (rr * 7) >> 3) {
          const gap = ahead - ((rr * 7) >> 3);
          if (gap < v) {
            v = gap > 0 ? gap : 0;
            if (!queue) side += dx > 0 ? -1 : 1;
          }
        }
      } else if (ahead > -rr && adx < rr + 256) {
        // someone coming the other way: step to your own right, or away if they are already there
        const right = -dir;
        const theirs = dx * right > 0;
        const push = ahead > 0 ? 6144 - ahead : 1024;
        side += ((theirs ? -right : right) * push) >> 10;
      }
      // too close: lean apart
      if (ahead > -rr && ahead < rr && adx < (rr * 3) >> 2) side += dx > 0 ? -2 : 2;
    }
    // drift toward their own line, or take the side step
    let vx;
    if (side !== 0) {
      vx = side > 0 ? 18 : -18;
      if (side > 4 || side < -4) vx = side > 0 ? 30 : -30;
      st.plx[p] = x + vx * 8;
    } else {
      vx = ((st.plx[p] - x) >> 4);
      if (vx > 12) vx = 12;
      if (vx < -12) vx = -12;
    }
    st.pvx[p] += (vx - st.pvx[p]) >> 2;
    x += st.pvx[p];
    const lo = room;
    const hi = (W << 8) - room;
    if (x < lo) x = lo;
    if (x > hi) x = hi;
    y += v * dir;
    st.px[p] = x;
    st.py[p] = y;
    st.pspin[p] = (st.pspin[p] + ((st.pvx[p] * 3) >> 8)) & 255;
    // wet soles leave footsteps on drier stone
    if (y >= 0 && y < H << 8) {
      const gi = (y >> 8) * W + (x >> 8);
      const g = st.wet[gi] >> 8;
      if (g > st.psole[p]) st.psole[p] += (g - st.psole[p]) >> 2;
      st.pstride[p] += v;
      if (st.pstride[p] >= 1792) {
        st.pstride[p] -= 1792;
        st.pfoot[p] ^= 1;
        const fx = (x >> 8) + (st.pfoot[p] ? 1 : -1);
        const fy = (y >> 8) - dir;
        if (fx >= 0 && fx < W && fy >= 0 && fy < H) {
          const here = st.wet[fy * W + fx] >> 8;
          if (st.psole[p] > here + 40) {
            const a = (st.psole[p] - here) >> 1;
            wetAt(st, fx, fy, a);
            wetAt(st, fx, fy - dir, a >> 1);
            st.psole[p] -= st.psole[p] >> 2;
          }
        }
      }
    }
    if (y < -(14 << 8) || y > (H + 14) << 8) {
      st.pon[p] = 0;
      st.np--;
    }
  }
  listPeople(st);
  // the rain cells someone stands under
  const occ = st.occ;
  occ.fill(0);
  for (let k = 0; k < st.na; k++) {
    const p = st.act[k];
    const r = roomOf(st, p);
    let x0 = (st.px[p] - r) >> 10;
    let x1 = (st.px[p] + r) >> 10;
    let y0 = (st.py[p] - r) >> 10;
    let y1 = (st.py[p] + r) >> 10;
    if (x0 < 0) x0 = 0;
    if (x1 > GW - 1) x1 = GW - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > GH - 1) y1 = GH - 1;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) occ[cy * GW + cx] = 1;
  }
}

function step(st) {
  st.now += STEP;
  showers(st);
  // the rain moves an LED in eight steps, and a cell is four, so the cells are worked out every eighth
  if (((st.now / STEP) & 7) === 0) rainGrid(st);
  people(st);
  drops(st);
  dry(st);
  for (let g = 0; g < NS; g++) if (st.ga[g]) st.ga[g] = st.ga[g] >= 5 ? 0 : st.ga[g] + 1;
}

// the street as it stands when the panel comes on: one shower gone over and the next one halfway in
function prefill(st) {
  for (let k = 0; k < PREFILL; k++) {
    step(st);
    const s = st.last;
    if (st.nshow >= 2 && st.son[s] && !st.hold) {
      const [lo, hi] = spanOf(st.sdx[s], st.sdy[s]);
      if (st.sfront[s] > lo + (((hi - lo) * 12) >> 4)) break;
    }
  }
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
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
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
    st.k2s = t2;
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

// ---- drawing --------------------------------------------------------------------

// the light: its brightness and warmth under the sky, and the shadow the sun throws
let LG = 0;
let LWR = 0;
let LWB = 0;
let SHX = 0;
let SHY = 0;
let SHA = 0;
let LA = 0; // where the light comes from on an umbrella, 256ths of a turn
let LK = 0; // how much the light falls off across an umbrella, Q8
// each material from dry to wet as this frame's light shows it, kept off the ends so the grain fits
const LRR = new Uint8Array(6 * 256);
const LRG = new Uint8Array(6 * 256);
const LRB = new Uint8Array(6 * 256);
let SKR = 0;
let SKG = 0;
let SKB = 0;
let LKEY = -1; // the light the tables were made for
const lit8 = (v) => (v < 8 ? 8 : v > 247 ? 247 : v);

function light(st) {
  const k4 = st.k4s;
  const cloud = st.cloud;
  // the sun's share once the cloud is counted
  let sun = k4 <= -1200 ? 0 : (((k4 + 1200) * 256) / 5296) | 0;
  // a high sun breaks through the shower cloud, so the rain falls in sunshine and the umbrellas throw shadows
  const thin = k4 > 0 ? (k4 * 150) >> 12 : 0;
  sun = (sun * (256 - ((cloud * (256 - thin)) >> 8))) >> 8;
  // the sky brightens and darkens over a couple of minutes, and a heavy cloud dims the street and cools it
  const sky = noise1(st.seed ^ 0x7f4a7c15, st.now, 9) - 128;
  LG = 212 + ((k4 + 4096) * 20 >> 12) + ((sun * 30) >> 8) - ((cloud * 40) >> 8) + ((sky * 44) >> 8);
  LWR = ((sun * 14) >> 8) + ((sky * 6) >> 8);
  LWB = ((sun * 16) >> 8) - ((cloud * 12) >> 8);
  SHX = 3 * sun;
  SHY = 4 * sun;
  SHA = (sun * 150) >> 8;
  if (SHA < 24) SHA = 0; // a shadow fainter than a tenth is not worth drawing
  LA = 160;
  LK = 70 + ((sun * 90) >> 8);
  const key = (LG << 12) | ((LWR + 32) << 6) | (LWB + 32);
  if (key === LKEY) return;
  LKEY = key;
  for (let j = 0; j < 6 * 256; j++) {
    LRR[j] = lit8(((RR[j] * LG) >> 8) + LWR);
    LRG[j] = lit8((RG[j] * LG) >> 8);
    LRB[j] = lit8(((RB[j] * LG) >> 8) - LWB);
  }
  SKR = lit8(((150 * LG) >> 8) + LWR);
  SKG = lit8((160 * LG) >> 8);
  SKB = lit8(((174 * LG) >> 8) - LWB);
}

// mark who owns each LED (the tallest umbrella over it), and the sun's shadows
function cover(st) {
  const own = st.own;
  const shd = st.shd;
  own.fill(0);
  shd.fill(0);
  for (let k = 0; k < st.na; k++) {
    const p = st.act[k];
    const cx = st.px[p];
    const cy = st.py[p];
    const r = roomOf(st, p);
    const r2 = r * r;
    const r4 = r >> 4;
    st.prad[p] = r;
    st.pinv[p] = ((1 << 24) / (r4 * r4)) | 0;
    const xa = (cx - r) >> 8;
    const xb = (cx + r) >> 8;
    const ya = (cy - r) >> 8;
    const yb = (cy + r) >> 8;
    const umb = r > BODY;
    for (let y = ya < 0 ? 0 : ya; y <= (yb > H - 1 ? H - 1 : yb); y++) {
      const dy = (y << 8) + 128 - cy;
      for (let x = xa < 0 ? 0 : xa; x <= (xb > W - 1 ? W - 1 : xb); x++) {
        const dx = (x << 8) + 128 - cx;
        let d2 = dx * dx + dy * dy;
        if (!umb) d2 = dx * dx + ((dy * dy * 5) >> 1); // shoulders are wider than deep
        if (d2 >= r2) continue;
        const i = y * W + x;
        const o = own[i];
        if (o === 0 || st.pht[o - 1] < st.pht[p] || (st.pht[o - 1] === st.pht[p] && o - 1 < p)) own[i] = p + 1;
      }
    }
    // the shadow, thrown down and to the right, soft at its rim
    if (SHA > 0) {
      const sx = cx + SHX * (umb ? 7 : 4);
      const sy = cy + SHY * (umb ? 7 : 4);
      const rs2 = r + 192;
      const xs = (sx - rs2) >> 8;
      const xe = (sx + rs2) >> 8;
      const ys = (sy - rs2) >> 8;
      const ye = (sy + rs2) >> 8;
      const in2 = (r - 192) * (r - 192);
      const out2 = rs2 * rs2;
      for (let y = ys < 0 ? 0 : ys; y <= (ye > H - 1 ? H - 1 : ye); y++) {
        const dy = (y << 8) + 128 - sy;
        for (let x = xs < 0 ? 0 : xs; x <= (xe > W - 1 ? W - 1 : xe); x++) {
          const dx = (x << 8) + 128 - sx;
          const d2 = dx * dx + dy * dy;
          if (d2 >= out2) continue;
          let a = SHA;
          if (d2 > in2) a = (a * ((out2 - d2) >> 8)) / ((out2 - in2) >> 8) | 0;
          const i = y * W + x;
          if (a > shd[i]) shd[i] = a;
        }
      }
    }
  }
  // glints of drops on umbrellas
  st.spk.fill(0);
  for (let g = 0; g < NS; g++) {
    if (!st.ga[g]) continue;
    const i = st.gy[g] * W + st.gx[g];
    const a = 200 - st.ga[g] * 36;
    if (a > st.spk[i]) st.spk[i] = a;
  }
}

let OR = 0;
let OG = 0;
let OB = 0;

// the colour of the ground at LED i as this frame's light shows it, into OR, OG, OB
function ground(st, i) {
  const w = st.wet[i] >> 8;
  const j = MAT[i] * 256 + w;
  const tx = TX[i];
  let r = LRR[j] + tx;
  let g = LRG[j] + tx;
  let b = LRB[j] + tx;
  // standing water shows the sky
  const low = LOW[i];
  if (low && w > 200) {
    const a = ((w - 200) * low) >> 6;
    const s = a > 200 ? 200 : a;
    r += ((SKR - r) * s) >> 8;
    g += ((SKG - g) * s) >> 8;
    b += ((SKB - b) * s) >> 8;
  }
  const sh = st.shd[i];
  if (sh) {
    r = (r * (256 - sh)) >> 8;
    g = (g * (256 - sh)) >> 8;
    b = (b * (256 - sh + (sh >> 3))) >> 8;
  }
  OR = r;
  OG = g;
  OB = b;
}

// the colour of person p's umbrella or head and shoulders at LED (x, y), into OR, OG, OB, before the light
function figure(st, p, x, y, i) {
  const dx = (x << 8) + 128 - st.px[p];
  const dy = (y << 8) + 128 - st.py[p];
  const r = st.prad[p];
  if (r <= BODY) {
    // head and shoulders
    const d2 = dx * dx + dy * dy;
    if (d2 < 340 * 340) {
      OR = HR[st.phair[p]];
      OG = HG[st.phair[p]];
      OB = HB[st.phair[p]];
      return;
    }
    const c = st.pcoat[p];
    const lit = 220 + ((dx * -20) >> 9) + ((dy * -20) >> 9);
    OR = (CR[c] * lit) >> 8;
    OG = (CG[c] * lit) >> 8;
    OB = (CB[c] * lit) >> 8;
    return;
  }
  const u = st.pcol[p];
  const dx4 = dx >> 4;
  const dy4 = dy >> 4;
  const d2 = dx4 * dx4 + dy4 * dy4;
  const t = (d2 * st.pinv[p]) >> 16; // r squared over R squared, Q8
  let ax = (dx4 + 128) >> 2;
  let ay = (dy4 + 128) >> 2;
  if (ax < 0) ax = 0;
  if (ax > 63) ax = 63;
  if (ay < 0) ay = 0;
  if (ay > 63) ay = 63;
  const a = ANG[ay * 64 + ax];
  const ga = ((a - st.pspin[p]) * 8) & 255; // across the gore
  const gore = (((a - st.pspin[p]) & 255) * 8) >> 8;
  // the dome: lit toward the light, more so toward the rim
  const cosv = SIN[((((a - LA) & 255) << 2) + 256) & 1023]; // Q14
  let lit = 232 + (((cosv >> 6) * ((LK * t) >> 8)) >> 8);
  // the panel bulges between the ribs, and the ribs sit low
  const across = ga < 128 ? ga : 255 - ga;
  if (across < 14) lit -= 46 - across * 2;
  else lit += (across - 64) >> 3;
  if (t > 232) lit -= 30; // the hem
  if (t < 4) lit = 120; // the tip
  if (u === NU - 1) {
    // a clear umbrella: the street and the head under it show through
    const j = MAT[i] * 256 + (st.wet[i] >> 8);
    OR = RR[j] + TX[i];
    OG = RG[j] + TX[i];
    OB = RB[j] + TX[i];
    if (dx * dx + dy * dy < 360 * 360) {
      OR = HR[st.phair[p]];
      OG = HG[st.phair[p]];
      OB = HB[st.phair[p]];
    }
    const k = across < 14 || t > 232 ? 120 : 40;
    OR += ((236 - OR) * k) >> 8;
    OG += ((238 - OG) * k) >> 8;
    OB += ((240 - OB) * k) >> 8;
    return;
  }
  const two = gore & 1;
  let rr = two ? U2R[u] : UR[u];
  let gg = two ? U2G[u] : UG[u];
  let bb = two ? U2B[u] : UB[u];
  if (lit < 0) lit = 0;
  rr = (rr * lit) >> 8;
  gg = (gg * lit) >> 8;
  bb = (bb * lit) >> 8;
  // wet cloth holds a sheen of sky on its lit side, strongest toward the rim, so even a black one shows
  let sh = cosv > 0 ? ((cosv >> 6) * t) >> 8 : 0; // 0..256
  if (across < 14) sh >>= 1;
  sh = (sh * 110) >> 8;
  // the wet band just inside the hem catches the sky all round
  if (t > 168 && t <= 232) sh += 40;
  OR = rr + sh;
  OG = gg + sh + (sh >> 4);
  OB = bb + sh + (sh >> 3);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  light(st);
  cover(st);
  const own = st.own;
  const spk = st.spk;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const o = own[i];
      if (!o) {
        ground(st, i);
        display.setPixel(x, y, OR, OG, OB);
        continue;
      }
      figure(st, o - 1, x, y, i);
      let r = OR;
      let g = OG;
      let b = OB;
      const s = spk[i];
      if (s) {
        r += ((250 - r) * s) >> 8;
        g += ((250 - g) * s) >> 8;
        b += ((252 - b) * s) >> 8;
      }
      r = ((r * LG) >> 8) + LWR;
      g = (g * LG) >> 8;
      b = ((b * LG) >> 8) - LWB;
      display.setPixel(x, y, r < 0 ? 0 : r > 255 ? 255 : r, g < 0 ? 0 : g > 255 ? 255 : g, b < 0 ? 0 : b > 255 ? 255 : b);
    }
  }
}
