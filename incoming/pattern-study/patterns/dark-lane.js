// ===== Patternflow pattern =====
// Title:   Dark Lane
// Family:  edgeon
// Idea:    A newborn star hidden behind its own dust disk, seen edge on from far away: the disk is a black lane, and all that shows of the star is its light on the flared faces above and below, two facing bowls that redden toward the lane, while the star's hot spots sweep a beam round the bowl walls, every flicker climbs the walls as a late echo, and a thin green jet leaves both poles in knots.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Hubble pictures of HH 30 in Taurus, an edge-on disk as a dark lane between two reflection nebulae with a jet (Burrows and colleagues, 1996, from memory), and the changing lopsidedness of its nebulae read as a beam from the star (Stapelfeldt and colleagues, 1999, from memory); a flared disk whose lit surface stands at a height that grows as radius to the 5/4, Henyey-Greenstein forward scattering, reddening by the outer disk on the way out, and a light-travel delay, all sized by hand; original, pattern round 403
// Round:   403
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Flare=0..4, Dust=-1..1, Accretion=-1..1
//
// Knob 1: Tilt. Where you stand against the plane of the disk. At -1 you are twenty six degrees below it: the lower bowl opens into ellipses with the star a hard point at its rim, and the upper bowl is a dim brown ghost seen through the haze round the disk; at 0 you are in the plane and the two bowls face each other as equals; at 1 you are twenty six degrees above and it is the upper bowl that opens.
// Knob 2: Flare. How steeply the disk's surface climbs. At 0 the rim stands less than half a radius high and the bowls are thin bright slabs hugging the lane; at 2 it stands 1.7 radii high and the two bowls fill the panel's height; at 4 it stands 2.25 radii high, taller than the bowl is wide, and the bowls are deep cones that run off the panel.
// Knob 3: Dust. How much dust the disk holds. At -1 the lane closes to nothing at the star, which shines through, and the walls are blue from the lane up; at 0 the lane is some ten LEDs tall with an amber rim, and the walls go white and then blue; at 1 it is twice as tall and stays dark out to the bowls' corners, and what gets past it is amber and dim.
// Knob 4: Accretion. How hard the star is feeding. At -1 it shines evenly, the bowls are calm and the jet is a faint thread a few LEDs long; at 0 one side of each bowl is lit by a broad beam that goes round in about eight seconds, rays of light and shadow cross the walls, flickers climb them and the jet throws knots; at 1 the beam is narrow and strong, bursts come often and the jet is long, bright and crowded.

const W = 64;
const H = 128;
const NR = 34; // rings each lit face is cut into
const RD = 480; // the disk's radius in sixteenths of an LED, at zoom 1
const NL = 128; // steps of 50 ms kept of the star's brightness
const NS = 12; // rays that go round each face: six of shadow, six of light
const NT = 64; // rows of 100 ms kept of what the star sends out, by direction
const NA = 128; // directions a row is cut into
const NK = 20; // knots kept in one jet
const KEND = 78 * 64; // a knot this far out (Q6 LEDs) is dropped

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, interpolated
function sinA(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cosA(a) {
  return sinA(a + 16384);
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// a 1-D value noise, 0 to 255, with lattice spacing sp
function vn1(x, sp, seed) {
  const i = Math.floor(x / sp);
  const f = Math.floor(((x - i * sp) * 256) / sp);
  const s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const a = hash(i, 5, seed) & 255;
  const b = hash(i + 1, 5, seed) & 255;
  return a + (((b - a) * s) >> 8);
}

// e to the minus i/64 in Q16
const EX = new Int32Array(1024);
EX[0] = 65536;
for (let i = 0; i < 1023; i++) EX[i + 1] = Math.floor((EX[i] * 64520) / 65536);

// the arc sine of i/1024 in 1/65536 of a turn, found by walking the sine
const ASN = new Int32Array(1025);
(function () {
  let a = 0;
  for (let k = 0; k <= 1024; k++) {
    const target = k * 16;
    while (a < 16384 && sinA(a + 1) <= target) a++;
    ASN[k] = a;
  }
})();

// Henyey-Greenstein with g = 0.45 by the cosine of the scattering angle, Q8 (index 0 is straight back, 255 straight on)
const PH = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const den = 4925 - ((3686 * (i - 128)) >> 7); // 1 + g^2 - 2 g c in Q12
  const sq = isqrt(den * 4096); // its root in Q12
  PH[i] = Math.floor(3425000000 / (den * sq)) + 0;
}

// what gets out past the outer disk, by how far above the lane's edge the ray leaves it (16 steps to an e-fold of optical depth, 96 at the edge)
const TTR = new Int32Array(256);
const TTB = new Int32Array(256);
for (let j = 0; j < 256; j++) {
  let tq; // the optical depth in 1/64
  if (j >= 96) tq = EX[Math.min(1023, (j - 96) * 4)] >> 10;
  else tq = Math.floor(4194304 / EX[(96 - j) * 4]);
  TTR[j] = EX[Math.min(1023, tq)] >> 8;
  TTB[j] = EX[Math.min(1023, (tq * 9) >> 2)] >> 8;
}

// the tone curve: 293 v / (v + 299), held at 255. It starts as steep as an exponential would and keeps a long shoulder,
// so a face the beam is pointing at does not burn out to a flat white
const TM = new Int32Array(2048);
for (let i = 0; i < 2048; i++) {
  const v = Math.floor((293 * i) / (i + 299));
  TM[i] = v > 255 ? 255 : v;
}

// the beam round the star by angle off its axis, 256 steps a turn: a broad lobe, a narrow one, and a ray's, Q8
const BM1 = new Int32Array(256);
const BM2 = new Int32Array(256);
const BM3 = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const c = (16384 + SIN[(i * 4 + 256) & 1023]) >> 7; // (1 + cos) / 2 in Q8
  const c2 = (c * c) >> 8;
  const c4 = (c2 * c2) >> 8;
  const c8 = (c4 * c4) >> 8;
  const c16 = (c8 * c8) >> 8;
  BM1[i] = (c2 * c) >> 8;
  BM2[i] = (c8 * c4) >> 8;
  BM3[i] = (((c16 * c8) >> 8) * ((c16 * c8) >> 8)) >> 8;
}
// how fast each ray goes round, in 1/16777216 of a turn a millisecond: from 9 to 33 seconds a turn
const SPD = [1525, 987, 621, 1130, 1790, 705, 1290, 799, 541, 880, 1410, 660, 1863, 1047, 733, 1349, 579, 1611, 927, 1213, 513, 1471, 841, 1699];

// the rings of the lit surface by height s, closer together near the lane where the light is: s to the 3/4 and
// to the 1/2 (the radius of a ring is between the two, by the Flare knob), the light the ring's strip takes, and the blue it scatters (Q8)
const S12 = new Int32Array(NR);
const RA = new Int32Array(NR);
const RQ = new Int32Array(NR);
const BS = new Int32Array(NR);
const WB = new Int32Array(NR);
for (let i = 0; i < NR; i++) {
  const u12 = Math.floor(((2 * i + 1) * 4096) / (2 * NR));
  const s12 = Math.floor(((u12 + ((u12 * u12) >> 13)) * 2) / 3); // the top strips are twice as tall as the bottom ones
  const q1 = isqrt(s12 * 4096); // s to the 1/2
  const q2 = isqrt(q1 * 4096); // s to the 1/4
  S12[i] = s12;
  RA[i] = (q1 * q2) >> 12;
  RQ[i] = q1;
  let f = Math.floor(((29818 * (4096 + u12)) >> 8) / (1200 + s12)); // the star's light thins with distance, and a taller strip takes more of it
  if (s12 > 2662) {
    const e = Math.floor(((4096 - s12) * 256) / 1434); // the last 35 percent fades out
    f = (f * (((e * e) >> 8) * (768 - 2 * e))) >> 16;
  }
  BS[i] = f;
  WB[i] = 60 + ((s12 * 700) >> 12); // amber by the lane, white a quarter of the way up, blue above: a face the beam has left is blue, not grey
}

// 65536 over a length in sixteenths of an LED, for spreading a strip of the surface over the rows it covers
const RCL = new Int32Array(256);
for (let i = 1; i < 256; i++) RCL[i] = Math.floor(65536 / i);

// the jet across its width at its narrowest (1.7 LEDs at half height) by sixteenths of an LED off its axis, Q8, and its colour by brightness
const XP = new Int32Array(40);
for (let i = 0; i < 40; i++) XP[i] = EX[Math.min(1023, (i * i * 64) / 260 | 0)] >> 8;
const JCR = new Int32Array(256);
const JCG = new Int32Array(256);
const JCB = new Int32Array(256);
function ramp(or, og, ob, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      or[st[s] + i] = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      og[st[s] + i] = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      ob[st[s] + i] = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
    }
  }
  or[255] = cr[n - 1];
  og[255] = cg[n - 1];
  ob[255] = cb[n - 1];
}
ramp(JCR, JCG, JCB, [0, 40, 120, 200, 255], [0, 0, 8, 90, 215], [0, 58, 178, 240, 255], [0, 30, 96, 170, 225]);
// the star's glare by squared distance / 16 in sixteenths of an LED
const SG = new Int32Array(800);
for (let i = 0; i < 800; i++) SG[i] = Math.floor((255 * 14) / (14 + i));

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // the view: where it is and where it is going
    ep: 0, nextEp: 0,
    dT: 0, dS: 0, dX: 0, dY: 0, dZ: 0,
    tdT: 0, tdS: 0, tdX: 0, tdY: 0, tdZ: 0,
    // the star
    phb: 0, sp: new Int32Array(2 * NS), az: new Int32Array(512), lacc: 0, lh: new Int32Array(2 * NL), lhead: 0,
    tx: new Uint8Array(2 * NT * NA), thead: 0, trow: new Int32Array(NA),
    bT: 0, bAmp: 0, bF: 0, nextB: 0,
    // the jets
    kn: new Int32Array(2), kp: new Int32Array(2 * NK), kv: new Int32Array(2 * NK), kh: new Int32Array(2 * NK), km: new Int32Array(2 * NK), nextK: new Int32Array(2),
    // per frame
    BRB: new Uint16Array(W * H * 2),
    jrow: new Int32Array(H), zlc: new Int32Array(W), sx: new Int32Array(W), shx: new Int32Array(W),
    yp: new Int32Array(4 * W),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.seed = (rnd32() >>> 7) & 0xffff;
  st.tms = 40000 + (hash(3, 1, st.seed) & 8191);
  st.built = true;
}

function pickEpoch(st) {
  const h = hash(st.ep, 77, st.seed);
  // every target is kept sixteen times finer than it is used, so the slow approach does not stall
  st.tdT = ((h & 255) - 128) * 90; // about +-4 degrees
  st.tdS = (((h >>> 8) & 255) - 128) * 90; // the lean, Q12: about +-10 degrees
  const h2 = hash(st.ep, 78, st.seed);
  st.tdX = ((h2 & 255) - 128) * 6; // Q4: +-3 LEDs
  st.tdY = (((h2 >>> 8) & 255) - 128) * 5; // +-2.5 LEDs
  st.tdZ = (((h2 >>> 16) & 255) - 128) * 2; // zoom, +-6 percent
}

function launch(st, s, t, hot) {
  const n = st.kn[s];
  if (n >= NK) return;
  const o = s * NK + n;
  const ac = 256 + (st.k4s >> 4); // 0 to 512
  const nz = vn1((t + s * 7777) >>> 0, 1400, st.seed + 31 + s) - 128;
  const jt = (hash(t, 11 + s, st.seed) & 255) - 128;
  const vr = 40 + ((ac * 90) >> 9); // how far the speed strays, of 256
  let v = 1440 + ((1440 * (((nz * vr) >> 7) + ((jt * vr) >> 9))) >> 8);
  if (hot) v += 500;
  st.kp[o] = 0;
  st.kv[o] = v;
  // a starved star throws nothing you can see; a feeding one throws its knots hot
  let hk = (ac * 900) >> 8;
  if (hk > 1023) hk = 1023;
  st.kh[o] = hot ? hk : 40 + ((ac * 380) >> 9);
  st.km[o] = hot ? 3 : 1;
  st.kn[s] = n + 1;
}

// the clock's own things: the view's wander, the star's light and the jets
function advance(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const ac = 256 + (st.k4s >> 4);
  if (((t - st.nextEp) | 0) >= 0) {
    st.ep++;
    pickEpoch(st);
    st.nextEp = (t + 7000 + (hash(st.ep, 79, st.seed) % 7000)) >>> 0;
  }
  st.dT += (((st.tdT - st.dT) * ms) / 3500) | 0;
  st.dS += (((st.tdS - st.dS) * ms) / 3500) | 0;
  st.dX += (((st.tdX - st.dX) * ms) / 3500) | 0;
  st.dY += (((st.tdY - st.dY) * ms) / 3500) | 0;
  st.dZ += (((st.tdZ - st.dZ) * ms) / 3500) | 0;
  // the beam turns once in about eight seconds, faster and slower
  const wob = vn1(t, 5200, st.seed + 3) - 128;
  st.phb = (st.phb + ms * (2100 + ((2100 * wob) >> 8))) & 0xffffff;
  for (let k = 0; k < 2 * NS; k++) {
    const wk = vn1(t, 4100 + k * 700, st.seed + 50 + k) - 128;
    st.sp[k] = (st.sp[k] + ms * (SPD[k] + ((SPD[k] * wk) >> 9))) & 0xffffff;
  }
  // bursts and the rare outburst
  if (((t - st.nextB) | 0) >= 0) {
    const h = hash(t, 21, st.seed);
    st.bT = t;
    st.bAmp = ((90 + (h & 255)) * ac) >> 8;
    st.bF = 1 + ((h >>> 20) % 3); // which pole flares: the north, the south or both
    st.nextB = (t + 2200 + (((h >>> 8) % 6000) * (768 - ac) >> 9)) >>> 0;
    launch(st, 0, t, 1);
    launch(st, 1, t, 1);
  }
  // the brightness of the star's two hot spots, a step every 50 ms: the north one lights the upper face, the south one the lower
  st.lacc += ms;
  while (st.lacc >= 50) {
    st.lacc -= 50;
    let add = 0;
    const ba = (t - st.bT) | 0;
    if (ba >= 0 && ba < 6000) {
      const env = ba < 150 ? Math.floor((ba * 256) / 150) : EX[Math.min(1023, Math.floor(((ba - 150) * 64) / 700))] >> 8;
      add = (st.bAmp * env) >> 8;
    }
    st.lhead = (st.lhead + 1) & (NL - 1);
    for (let f = 0; f < 2; f++) {
      const fl = vn1(t, 900, st.seed + 5 + f) - 128;
      let L = 256 + ((fl * (50 + (ac >> 2))) >> 7);
      if ((st.bF >> f) & 1) L += add;
      st.lh[f * NL + st.lhead] = L < 60 ? 60 : L > 1023 ? 1023 : L;
    }
    // every other step, what each pole sends out by direction: clumps near the star throw shadows, gaps between them let rays through
    if ((st.lhead & 1) === 0) {
      st.thead = (st.thead + 1) & (NT - 1);
      let gk = (ac * 294) >> 8;
      if (gk > 420) gk = 420;
      const row = st.trow;
      for (let f = 0; f < 2; f++) {
        for (let a = 0; a < NA; a++) row[a] = 128;
        for (let k = 0; k < NS; k++) {
          const kk = f * NS + k;
          let g = vn1(t, 3000 + (kk % 6) * 500, st.seed + 60 + kk) - 60;
          if (g <= 0) continue;
          g = (g * gk) >> 7;
          const sp = st.sp[kk] >> 16;
          if (k & 1) {
            if (g > 255) g = 255;
            for (let a = 0; a < NA; a++) row[a] = (row[a] * (256 + ((g * BM3[(2 * a - sp) & 255]) >> 8))) >> 8;
          } else {
            if (g > 150) g = 150;
            for (let a = 0; a < NA; a++) row[a] = (row[a] * (256 - ((g * BM3[(2 * a - sp) & 255]) >> 8))) >> 8;
          }
        }
        const o = (f * NT + st.thead) * NA;
        for (let a = 0; a < NA; a++) st.tx[o + a] = row[a] > 255 ? 255 : row[a];
      }
    }
  }
  // the jets: knots fly and cool, and a faster one sticks to the slower one it catches
  for (let s = 0; s < 2; s++) {
    const o = s * NK;
    let n = st.kn[s];
    for (let j = 0; j < n; j++) {
      st.kp[o + j] += (st.kv[o + j] * ms) >> 10;
      st.kh[o + j] -= ((st.kh[o + j] * ms) / 2600) | 0;
    }
    for (let j = 1; j < n; j++) {
      if (st.kp[o + j] + 48 >= st.kp[o + j - 1]) {
        const m1 = st.km[o + j - 1];
        const m2 = st.km[o + j];
        const dv = st.kv[o + j] - st.kv[o + j - 1];
        const m = m1 + m2;
        st.kv[o + j - 1] = ((st.kv[o + j - 1] * m1 + st.kv[o + j] * m2) / m) | 0;
        let hh = (st.kh[o + j - 1] > st.kh[o + j] ? st.kh[o + j - 1] : st.kh[o + j]) + ((((dv * dv) >> 9) * (ac > 384 ? 512 : ac + 128)) >> 9) + (ac >> 2);
        st.kh[o + j - 1] = hh > 1023 ? 1023 : hh;
        st.km[o + j - 1] = m > 12 ? 12 : m;
        for (let q = j; q + 1 < n; q++) {
          st.kp[o + q] = st.kp[o + q + 1];
          st.kv[o + q] = st.kv[o + q + 1];
          st.kh[o + q] = st.kh[o + q + 1];
          st.km[o + q] = st.km[o + q + 1];
        }
        n--;
        j--;
      }
    }
    while (n > 0 && st.kp[o] > KEND) {
      for (let q = 0; q + 1 < n; q++) {
        st.kp[o + q] = st.kp[o + q + 1];
        st.kv[o + q] = st.kv[o + q + 1];
        st.kh[o + q] = st.kh[o + q + 1];
        st.km[o + q] = st.km[o + q + 1];
      }
      n--;
    }
    st.kn[s] = n;
    if (((t - st.nextK[s]) | 0) >= 0) {
      launch(st, s, t, 0);
      const h = hash(t, 41 + s, st.seed);
      st.nextK[s] = (t + 500 + (((h % 1400) * (640 - ac)) >> 9)) >>> 0;
    }
  }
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
    const t = st.tms;
    st.nextEp = (t + 9000) >>> 0;
    pickEpoch(st);
    st.dT = st.tdT;
    st.dS = st.tdS;
    st.dX = st.tdX;
    st.dY = st.tdY;
    st.dZ = st.tdZ;
    st.phb = (hash(1, 2, st.seed) & 0xffff) << 8;
    for (let k = 0; k < 2 * NS; k++) st.sp[k] = (hash(k, 4, st.seed) & 0xffff) << 8;
    st.nextB = (t + 1500) >>> 0;
    st.nextK[0] = t;
    st.nextK[1] = (t + 130) >>> 0;
    for (let i = 0; i < 2 * NL; i++) st.lh[i] = 256;
    // eight seconds run ahead, so the jets are full and the echoes are on the walls
    const keepEp = st.nextEp;
    st.nextEp = (t + 100000) >>> 0;
    for (let i = 0; i < 160; i++) advance(st, 50);
    st.nextEp = (keepEp + 8000) >>> 0;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    advance(st, ms);
  }
}

// The LEDs of one row that only the nebula lights: gathered light to colour, a dark LED left as the frame came.
function nebulaRow(display, BRB, y, xa, xb) {
  const ro = y * W;
  for (let x = xa; x <= xb; x++) {
    const vr = BRB[(ro + x) * 2];
    const vb = BRB[(ro + x) * 2 + 1];
    if ((vr | vb) === 0) continue;
    const vg = (vr * 150 + vb * 106) >> 8;
    display.setPixel(x, y, TM[vr > 2047 ? 2047 : vr], TM[vg > 2047 ? 2047 : vg], TM[vb > 2047 ? 2047 : vb]);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const BRB = st.BRB; // the red and the blue light each LED has gathered, side by side
  BRB.fill(0);
  const t = st.tms;
  const ac = 256 + (st.k4s >> 4); // 0 to 512
  // the view
  let dl = (st.k1s * 4733) >> 12; // 26 degrees below the plane, in it, 26 degrees above
  dl += st.dT >> 4;
  const sd = sinA(dl);
  const cd = cosA(dl);
  const td = ((sd * 4096) / cd) | 0; // Q12
  const zm = 256 + (st.dZ >> 4);
  const cx16 = 512 + (st.dX >> 4);
  const cy16 = 1024 + (st.dY >> 4);
  const slope = st.dS >> 4; // Q12
  const R = (RD * zm) >> 8;
  const fl = st.k2s < 2048 ? 115 + ((st.k2s * 320) >> 11) : 435 + (((st.k2s - 2048) * 141) >> 11); // the rim's height over its radius, Q8: 0.45, 1.7 and 2.25
  const HR = (R * fl) >> 8;
  const mix = st.k2s >> 4; // and how far the wall has gone from a dish to a chalice, of 256
  const zl = 76 + ((st.k3s * 64) >> 12); // the lane's half height over the disk's radius, Q8
  const wbk = 256 - ((st.k3s * 150) >> 12); // more dust, less blue gets out: blue walls at -1, amber ones at 1
  const ZL = ((HR < R ? HR : R) * zl) >> 8;
  const soft = 6 + ((ZL * (40 - (st.k3s >> 8))) >> 8); // the lane's edge, Q4: softer with less dust
  const sinv = Math.floor(4096 / soft);
  // the beam: how much of the light is even and how much rides the two lobes
  const amb = ac < 256 ? 300 - ((ac * 190) >> 8) : 110 - (((ac - 256) * 50) >> 8);
  const g1 = ac < 256 ? (ac * 40) >> 8 : 40 + (((ac - 256) * 200) >> 8);
  const g2 = ac < 256 ? 0 : ((ac - 256) * 900) >> 8;
  // the light each face gets from its hot spot by direction, 256 steps a turn
  const az = st.az;
  for (let sg = 0; sg < 2; sg++) {
    const pbi = ((st.phb >> 16) + sg * 128) & 255;
    for (let a = 0; a < 256; a++) {
      const bi = (a - pbi) & 255;
      az[sg * 256 + a] = amb + ((g1 * BM1[bi] + g2 * BM2[bi]) >> 8);
    }
  }
  const tx = st.tx;
  const R2 = R * R;
  const zlc = st.zlc;
  const lk = 80 - ((st.k3s * 48) >> 12);
  for (let x = 0; x < W; x++) {
    const X = x * 16 + 8 - cx16;
    st.sx[x] = isqrt(R2 - X * X);
    st.shx[x] = (X * slope) >> 12;
    // the lane is a lens: the sight line crosses less of the outer disk the farther it is from the axis, and more dust keeps it dark farther out
    let zc = ZL - ((ZL * ((X * X) >> 6) * lk) >> 16);
    if (zc < ZL >> 2) zc = ZL >> 2;
    zlc[x] = zc;
  }
  // the far face is seen through the dust that hangs round the disk: dimmer and redder the higher you stand
  const fext = (((sd < 0 ? -sd : sd) * 100) >> 14);
  const mulR = EX[fext > 1023 ? 1023 : fext] >> 8;
  const mulB = EX[(fext * 9) >> 2 > 1023 ? 1023 : (fext * 9) >> 2] >> 8;
  const farFace = sd < 0 ? 0 : 1;
  const wbFar = Math.floor((mulB * 256) / (mulR > 0 ? mulR : 1));
  const yp = st.yp;
  const lh = st.lh;
  const drift = Math.floor(t / 45);
  const reach = (2 * R * (td < 0 ? -td : td)) >> 12; // how much higher the far side of the disk lets a ray out
  const smax = (R * (slope < 0 ? -slope : slope)) >> 12;
  let pvalid = false; // the ring before this one: was it drawn, and over which columns
  let ppxa = 0;
  let ppxb = -1;
  // seen from low down the far side is drawn from every other ring, in strips two rings tall; from high up, where it faces you, from every ring
  const farAll = (sd < 0 ? -sd : sd) > 3800;
  let fvalid = false; // the same for the last ring whose far side was drawn
  let fpxa = 0;
  let fpxb = -1;
  // the box the rings are drawn in: nothing outside it is lit but the jet, so nothing outside it is looked at
  let bx0 = W;
  let bx1 = -1;
  let by0 = H;
  let by1 = -1;
  for (let i = 0; i < NR; i++) {
    const hh = (S12[i] * HR) >> 12;
    if (hh + reach + 2 * soft < ZL >> 2) {
      pvalid = false; // the whole ring is behind the lane
      fvalid = false;
      continue;
    }
    let r = (R * (RA[i] + (((RQ[i] - RA[i]) * mix) >> 8))) >> 12;
    if (r < 12) r = 12;
    const bq = (r * sd) >> 14;
    const YcU = (hh * cd) >> 14;
    const YcD = (-hh * cd) >> 14;
    const mrg = (bq < 0 ? -bq : bq) + smax + 32;
    if (cy16 - YcU + mrg < 0 && cy16 - YcD - mrg >= H * 16) {
      pvalid = false; // both faces of the ring are off the panel
      fvalid = false;
      continue;
    }
    const rho = isqrt(r * r + hh * hh);
    const rcp = Math.floor(67108864 / r);
    const acap = (rcp * 31) >> 12; // a column at the ring's edge gets no more than three times the middle's
    const Ai = Math.floor(((r * cd) >> 6) / rho); // Q8
    const Ci = (((hh * sd) >> 6) / rho) | 0;
    let lagi = (rho * 24) >> 8;
    if (lagi > NL - 2) lagi = NL - 2;
    const li = (st.lhead - lagi) & (NL - 1);
    const ti = ((st.thead - (lagi >> 1)) & (NT - 1)) * NA;
    // ripples in the surface climb outward, each face its own: a ring is brighter or darker by up to four tenths
    let bandU = 256 + (((vn1((i * 64 - drift) & 0xffffff, 360, st.seed + 9) - 128) * 110) >> 7);
    if (bandU < 120) bandU = 120;
    let bandD = 256 + (((vn1((i * 64 - drift + 7000) & 0xffffff, 360, st.seed + 10) - 128) * 110) >> 7);
    if (bandD < 120) bandD = 120;
    const fr0 = (BS[i] * r) >> 5;
    const wb0 = (WB[i] * wbk) >> 8;
    const lag = (rho * 450) >> 4;
    // is the whole ring clear of the lane's edge, so nothing of it is dimmed?
    const clear = ((hh - reach - 2 - ZL) * sinv) >> 8 >= 159;
    const nside = farAll || (i & 1) === 0 ? 2 : 1;
    let pxa = (cx16 - r) >> 4;
    let pxb = (cx16 + r - 1) >> 4;
    if (pxa < 0) pxa = 0;
    if (pxb > W - 1) pxb = W - 1;
    if (pxa < bx0) bx0 = pxa;
    if (pxb > bx1) bx1 = pxb;
    if ((cy16 - YcU - mrg) >> 4 < by0) by0 = (cy16 - YcU - mrg) >> 4;
    if ((cy16 - YcD + mrg) >> 4 > by1) by1 = (cy16 - YcD + mrg) >> 4;
    let XL = pxa * 16 - cx16;
    if (XL < -r) XL = -r;
    let aL = XL < 0 ? -ASN[(-XL * rcp) >> 16] : ASN[(XL * rcp) >> 16];
    for (let px = pxa; px <= pxb; px++) {
      let XR = px * 16 + 16 - cx16;
      if (XR > r) XR = r;
      const aR = XR < 0 ? -ASN[(-XR * rcp) >> 16] : ASN[(XR * rcp) >> 16];
      let arc = aR - aL;
      const pm = (aL + aR) >> 1;
      aL = aR;
      if (arc <= 0) continue;
      if (arc > acap) arc = acap;
      const q = SIN[((pm + 16384) >> 6) & 1023]; // the cosine, Q14
      const dq = (r * q) >> 14;
      const bqq = (bq * q) >> 14;
      const aq = (Ai * q) >> 14;
      const hadN = pvalid && px >= ppxa && px <= ppxb;
      const hadF = fvalid && px >= fpxa && px <= fpxb;
      const sxv = st.sx[px];
      const shv = st.shx[px];
      for (let sg = 0; sg < 2; sg++) {
        const sgn = sg === 0 ? 1 : -1;
        const Yc = sg === 0 ? YcU : YcD;
        let frl = (((fr0 * (sg === 0 ? bandU : bandD)) >> 8) * lh[sg * NL + li]) >> 8;
        let wb = wb0;
        if (sg === farFace) {
          frl = (frl * mulR) >> 8;
          wb = (wb * wbFar) >> 8;
        }
        let e0 = (frl * arc) >> 12;
        if (e0 > 2047) e0 = 2047;
        const yb0 = cy16 - Yc - shv;
        for (let side = 0; side < nside; side++) {
          // where this piece of the ring is on the panel, and where the ring below it was in this column
          const y1 = side === 0 ? yb0 + bqq : yb0 - bqq;
          const k = px * 4 + sg * 2 + side;
          // a column the ring below did not reach is the surface's edge: the strip runs to where the two sides meet
          const y0 = (side === 0 ? hadN : hadF) ? yp[k] : (side === 0 ? pvalid : fvalid) ? yb0 : y1;
          yp[k] = y1;
          let tR = 256;
          let tB = 256;
          if (!clear) {
            const u = hh + sgn * (((sxv - (side === 0 ? dq : -dq)) * td) >> 12);
            let j = (((u - zlc[px]) * sinv) >> 8) + 96;
            if (j < 68) continue;
            if (j > 255) j = 255;
            tR = TTR[j];
            if (tR === 0) continue;
            tB = TTB[j];
          }
          let ci = ((side === 0 ? aq : -aq) + sgn * Ci + 256) >> 1;
          ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
          const ph = side === 0 ? pm : 32768 - pm;
          const bm = (az[sg * 256 + (((ph + lag) >> 8) & 255)] * tx[sg * NT * NA + ti + ((ph >> 9) & 127)]) >> 7;
          let e = (((e0 * PH[ci]) >> 8) * bm) >> 8;
          if (side === 1 && !farAll) e += e;
          if (e > 1023) e = 1023;
          const eR = clear ? e : (e * tR) >> 8;
          let eB = clear ? (e * wb) >> 8 : (((e * tB) >> 8) * wb) >> 8;
          if (eB > 2047) eB = 2047;
          const ya = y0 < y1 ? y0 : y1;
          const yb = y0 < y1 ? y1 : y0;
          const len = yb - ya;
          if (len > 255) continue;
          // the strip of surface between the two rings, spread evenly over the rows it covers
          const ra = ya >> 4;
          const rb = len === 0 ? ra : (yb - 1) >> 4;
          if (ra === rb) {
            if (ra >= 0 && ra < H) {
              const o = (ra * W + px) * 2;
              BRB[o] += eR;
              BRB[o + 1] += eB;
            }
          } else {
            const rc = RCL[len];
            for (let row = ra; row <= rb; row++) {
              if (row < 0 || row >= H) continue;
              const w = (row === ra ? 16 - (ya & 15) : row === rb ? yb - (rb << 4) : 16) * rc;
              const o = (row * W + px) * 2;
              BRB[o] += (eR * w) >> 16;
              BRB[o + 1] += (eB * w) >> 16;
            }
          }
        }
      }
    }
    pvalid = true;
    ppxa = pxa;
    ppxb = pxb;
    if (nside === 2) {
      fvalid = true;
      fpxa = pxa;
      fpxb = pxb;
    }
  }
  // the jets, a brightness for each row
  const jrow = st.jrow;
  jrow.fill(0);
  for (let s = 0; s < 2; s++) {
    const o = s * NK;
    const n = st.kn[s];
    for (let j = 0; j < n; j++) {
      const yc = s === 0 ? cy16 - ((((st.kp[o + j] >> 2) * cd) >> 14) * zm >> 8) : cy16 + ((((st.kp[o + j] >> 2) * cd) >> 14) * zm >> 8);
      let hgt = st.kh[o + j] + st.km[o + j] * 14;
      hgt = hgt > 96 ? ((hgt - 96) * 290) >> 8 : 0; // a cooling knot goes out, it does not linger as a smudge
      const len = 56 + st.km[o + j] * 8;
      const r0 = (yc - len) >> 4;
      const r1 = (yc + len) >> 4;
      for (let y = r0; y <= r1; y++) {
        if (y < 0 || y >= H) continue;
        let w = y * 16 + 8 - yc;
        if (w < 0) w = -w;
        w = len - w;
        if (w > 0) jrow[y] += Math.floor((hgt * w) / len);
      }
    }
  }
  const starU = (R * (td < 0 ? -td : td)) >> 12;
  let sj = (((starU - ZL) * sinv) >> 8) + 96;
  sj = sj < 0 ? 0 : sj > 255 ? 255 : sj;
  const L0 = st.lh[st.lhead];
  const starR = (TTR[sj] * L0) >> 8;
  const starB = (TTB[sj] * L0) >> 8;
  const wph = Math.imul(t, 13) >>> 0;
  // the columns the star's glare can reach
  let gx0 = (cx16 - 118) >> 4;
  let gx1 = (cx16 + 118) >> 4;
  if (gx0 < 0) gx0 = 0;
  if (gx1 > W - 1) gx1 = W - 1;
  // the frame comes cleared, so a dark LED is not written: each row is read over the box, the jet and the glare only
  for (let y = 0; y < H; y++) {
    // this row of the jet: where its axis is, how much the lane lets through, how bright
    const yrel = cy16 - (y * 16 + 8); // up, Q4
    const zax = ((yrel * 16384) / cd) | 0;
    const uj = (yrel < 0 ? -zax : zax) + (yrel < 0 ? -((R * td) >> 12) : (R * td) >> 12);
    let jj = (((uj - ZL) * sinv) >> 8) + 96;
    jj = jj < 0 ? 0 : jj > 255 ? 255 : jj;
    const ady = yrel < 0 ? -yrel : yrel;
    let base = ady < 300 + ac ? ((300 + ac - ady) * (200 + ac)) >> 9 : 0; // the thread: 19 LEDs long and faint when the star starves, 51 and bright when it feeds
    if (yrel < 0) base = (base * 160) >> 8;
    let jv = jrow[y];
    if (yrel < 0) jv = (jv * 176) >> 8;
    // the jet opens as it goes, and a knot is wider than the thread between knots
    let wf = 256 + (ady > 1280 ? 200 : (ady * 40) >> 8) + (jv > 600 ? 160 : (jv * 68) >> 8);
    if (wf > 560) wf = 560;
    const winv = Math.floor(65536 / wf);
    const hw = (40 * wf) >> 8;
    jv = ((jv + base) * TTR[jj]) >> 8;
    const jx16 = cx16 - ((yrel * slope) >> 12) + ((((ady * 6) >> 8) * sinA((wph - ady * 40) & 65535)) >> 14);
    const jl = (jx16 - hw) >> 4;
    const jr = (jx16 + hw) >> 4;
    const sdy = y * 16 + 8 - cy16;
    const starRow = (starR > 4 && sdy > -110 && sdy < 110) ? 1 : 0;
    const ro = y * W;
    let x0 = W;
    let x1 = -1;
    if (y >= by0 && y <= by1) {
      x0 = bx0;
      x1 = bx1;
    }
    // the columns of this row the jet or the glare can touch; the rest is the nebula alone
    let s0 = W;
    let s1 = -1;
    if (jv > 0) {
      s0 = jl < 0 ? 0 : jl;
      s1 = jr > W - 1 ? W - 1 : jr;
    }
    if (starRow) {
      if (gx0 < s0) s0 = gx0;
      if (gx1 > s1) s1 = gx1;
    }
    if (s0 > s1) {
      nebulaRow(display, BRB, y, x0, x1);
      continue;
    }
    nebulaRow(display, BRB, y, x0, s0 - 1 < x1 ? s0 - 1 : x1);
    nebulaRow(display, BRB, y, s1 + 1 > x0 ? s1 + 1 : x0, x1);
    for (let x = s0; x <= s1; x++) {
      const vr = BRB[(ro + x) * 2];
      const vb = BRB[(ro + x) * 2 + 1];
      let r = 0;
      let g = 0;
      let b = 0;
      if ((vr | vb) !== 0) {
        const vg = (vr * 150 + vb * 106) >> 8;
        r = TM[vr > 2047 ? 2047 : vr];
        g = TM[vg > 2047 ? 2047 : vg];
        b = TM[vb > 2047 ? 2047 : vb];
      }
      if (jv > 0 && x >= jl && x <= jr) {
        let dx = x * 16 + 8 - jx16;
        if (dx < 0) dx = -dx;
        const ix = (dx * winv) >> 8;
        if (ix < 40) {
          let v = (jv * XP[ix]) >> 10;
          if (v > 255) v = 255;
          if (v >= 14) {
            r += JCR[v];
            g += JCG[v];
            b += JCB[v];
          }
        }
      }
      if (starRow) {
        const dx = x * 16 + 8 - cx16;
        if (dx > -110 && dx < 110) {
          const q = (dx * dx + sdy * sdy) >> 4;
          if (q < 800) {
            const gl = SG[q];
            r += (gl * starR) >> 8;
            g += (gl * (starR * 3 + starB)) >> 10;
            b += (gl * starB) >> 8;
          }
        }
      }
      if ((r | g | b) !== 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
