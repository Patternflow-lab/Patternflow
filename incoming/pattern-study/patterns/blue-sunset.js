// ===== Patternflow pattern =====
// Title:   Blue Sunset
// Family:  aureole
// Idea:    Sunset on Mars from the floor of Gale crater, where the fine red dust throws blue light forward into a narrow cone round the Sun, so the sky is a dim butterscotch everywhere except a cold blue glow that sits on the horizon where the small white Sun goes down; high ice clouds drift across it, stay lit after the ground goes dark and cut the glow into slow rays, and now and then a dust devil walks across the plain and lights up blue when it passes in front of the Sun.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the sunset Curiosity's Mastcam took at Gale crater on sol 956 (15 April 2015) and its twilight clouds of early 2023, from memory, not checked; the blue aureole as forward scattering by micron-sized dust that keeps blue light closer to the Sun's direction than red (the explanation Mark Lemmon gave for that image), each colour's lobe a Henyey-Greenstein phase function (Henyey and Greenstein, 1941); original, pattern round 405
// Round:   405
// ===============================
// @matrix 64x128
// @knobs Dust=-1..1, Dusk=0..4, Clouds=-1..1, Fines=-1..1
//
// Knob 1: Dust. How much dust hangs in the air. At -1 a clear day after a storm has settled: a black sky, a small sharp blue glow and a bright Sun; at the opening an ordinary Martian evening; at 1 the start of a dust storm: the Sun is gone, the blue spreads into a wide dim dome and the whole sky turns to brown haze.
// Knob 2: Dusk. Where the Sun stands. At 0 it is 9 degrees up in a wide pale glow; at the opening 2 it is just over the crater rim, a small white disc in the blue; at 4 it is 9 degrees under the horizon and only a blue arc and the high clouds still catch the light.
// Knob 3: Clouds. High water-ice clouds. At -1 none; at the opening thin streaks that drift through the glow and throw a few rays; at 1 a deck of ripples that lights up white near the Sun and cuts the glow into a fan of rays.
// Knob 4: Fines. The size of the dust. At -1 coarse grit: a white glare round the Sun in a grey haze; at the opening Mars, the blue Sun in a butterscotch sky; at 1 dust so fine it scatters like air on Earth: a blue sky over an orange sunset.

const W = 64;
const H = 128;
const HZ = 106; // the horizon row: above it the sky, half a degree a row and a column
const NB = 600; // distance from the Sun, 64 bins to a doubling
const NU = 128; // cloud texture along the wind
const NW = 32; // cloud texture out to the horizon
const NBD = 5; // cloud bands the texture is woven from
const NS = 8; // stars, the first one the Earth
const ND = 2; // dust devils at once
const NT = 1200; // tone table, a 64th of a doubling a step
const SX = 488; // the Sun's column, Q4
const EXPO = -1100; // exposure, log2 Q8
const CLX = -700; // the clouds' light over the sky's, log2 Q8
const TMID = -768; // the tone's middle, log2 Q8
const TSLOPE = 480; // its steepness, Q8 per doubling

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine at a Q4 index, by straight lines between steps
function sinq4(i) {
  const a = (i >> 4) & 1023;
  return SIN[a] + (((SIN[(a + 1) & 1023] - SIN[a]) * (i & 15)) >> 4);
}

// 2^(k/256) in Q15 by a running product, and its inverse on eight bits of mantissa
const EXPF = new Int32Array(257);
EXPF[0] = 32768;
for (let k = 0; k < 256; k++) EXPF[k + 1] = Math.floor((EXPF[k] * 32857 + 16384) / 32768);
const LG = new Int32Array(256);
(function () {
  let j = 0;
  for (let m = 0; m < 256; m++) {
    const t = 32768 + 128 * m;
    while (j < 255 && EXPF[j + 1] <= t) j++;
    LG[m] = j < 255 && EXPF[j + 1] - t < t - EXPF[j] ? j + 1 : j;
  }
})();
// log2 of a positive whole number in Q8
function log2q(n) {
  const e = 31 - Math.clz32(n);
  const m = e >= 8 ? (n >>> (e - 8)) & 255 : (n << (8 - e)) & 255;
  return e * 256 + LG[m];
}
// 2^(l/256) in Q(q)
function lin(l, q) {
  const e = l >> 8;
  const v = EXPF[l & 255];
  const sh = e + q - 15;
  if (sh >= 16) return v << 16;
  return sh >= 0 ? v << sh : sh > -31 ? v >> -sh : 0;
}
// log2 of the Henyey-Greenstein phase function in Q8, g in Q15, the cosine in Q14
function lhg(g, c) {
  const g2 = (g * g) >> 15;
  const den = 32768 + g2 - ((2 * g * c) >> 14);
  return log2q(32768 - g2) - 3840 - ((3 * (log2q(den) - 3840)) >> 1);
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => rnd() % n;

// per bin of distance from the Sun: the cosine of the angle, the broad lobe of light scattered more than once,
// the ice clouds' lobe and how much a ray shows
const COSB = new Int32Array(NB);
const MS = new Int32Array(NB);
const ICE = new Int32Array(NB);
const RF = new Int32Array(NB);
for (let b = 0; b < NB; b++) {
  // the bin's middle is r^2 = 2^((8b+4)/256) in Q4 LED^2, the angle r/2 degrees, 1.4222 sine steps a LED
  const th = lin(b * 4 - 380, 4);
  const c = sinq4(4096 - th);
  COSB[b] = c;
  MS[b] = lin(lhg(8192, c), 10);
  ICE[b] = (lin(lhg(26214, c), 10) * 3 + lin(lhg(9830, c), 10)) >> 2;
  const r = lin(b * 4 + 2 - 512, 4); // the distance in LEDs, Q4
  let f = r < 80 ? 0 : r < 256 ? ((r - 80) * 255) / 176 | 0 : 255;
  if (r > 640) f = r > 1760 ? 0 : (f * (1760 - r)) / 1120 | 0;
  RF[b] = f;
}

// per row: the elevation in Q8 degrees, the air mass in Q8, where the cloud deck lies and how wide a LED is on it
const EV = new Int32Array(H);
const MV = new Int32Array(H);
const WZ = new Int32Array(H);
const DU = new Int32Array(H);
const HWC = new Int32Array(H);
const MUV = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const ev = (HZ - y) * 128 - 64;
  EV[y] = ev;
  if (y >= HZ) continue;
  const iq = (ev * 8) / 45 | 0;
  const s = sinq4(iq);
  MV[y] = (4194304 / (s + 737)) | 0;
  MUV[y] = s;
  // the deck by elevation, a texture row every two and a half rows, a LED wider on it the nearer the horizon
  const hy = HZ - y;
  let wz = hy * 102;
  if (wz > (NW - 1) * 256) wz = (NW - 1) * 256;
  WZ[y] = wz;
  DU[y] = (1310720 / (40 + hy * 2)) | 0;
  // the deck fades into the haze below 2.5 degrees and thins out above 34
  HWC[y] = ev < 640 ? 0 : ev < 1280 ? ((ev - 640) * 256) / 640 | 0 : ev < 6656 ? 256 : ev < 8704 ? ((8704 - ev) * 256) / 2048 | 0 : 0;
}

// the arctangent of a ratio in Q6 from -8 to 8, in steps of a 1024th of a turn, found against the sine table
const ATN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const q = i - 512;
  const aq = q < 0 ? -q : q;
  let lo = 0;
  let hi = 4096;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sinq4(m) * 64 <= aq * sinq4(4096 - m)) lo = m;
    else hi = m;
  }
  const a = (lo + 8) >> 4;
  ATN[i] = q < 0 ? -a : a;
}

// a soft bump, 256 at 0 and 0 at 64
const BUMP = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  const u = 4096 - i * i;
  BUMP[i] = (u * u) >> 16;
}

// tone: the brightest channel's log (Q8 of a Q12 value, a 64th of a doubling a step) to 0..255 by a logistic in base 2,
// and the other two channels kept at their ratio to it, raised to 0.85
const TONE = new Int32Array(NT);
for (let i = 0; i < NT; i++) {
  const x = i * 4 - 2272; // log2 of the value in Q8, 0 at 1.0
  let t = ((x - TMID) * TSLOPE) >> 8;
  if (t > 3584) t = 3584;
  if (t < -3584) t = -3584;
  const den = 65536 + lin(-t, 16);
  let v = Math.floor(16711680 / den);
  v = v < 3 ? 0 : v;
  TONE[i] = v;
}
const NRAT = 640;
const RAT = new Int32Array(NRAT);
for (let k = 0; k < NRAT; k++) RAT[k] = lin(-((k * 4 * 218) >> 8), 8);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    // slow wanders, Q16 phases of 1024-step turns
    ph1: 0,
    ph2: 0,
    ph3: 0,
    ph4: 0,
    // the cloud deck
    CT: new Uint8Array(NU * NW),
    scroll: 0,
    col: 0,
    bwc: new Int32Array(NBD),
    bdw: new Int32Array(NBD),
    bam: new Int32Array(NBD),
    bdr: new Int32Array(NBD),
    brp: new Int32Array(NBD),
    brk: new Int32Array(NBD),
    bfp: new Int32Array(NBD),
    bfk: new Int32Array(NBD),
    bkw: new Int32Array(NBD),
    blf: new Int32Array(NBD),
    bag: new Int32Array(NBD),
    // the colour lobes, kept until the dust's size moves
    hgKey: -1,
    HR: new Int32Array(NB),
    HG: new Int32Array(NB),
    HB: new Int32Array(NB),
    PR: new Int32Array(NB),
    PG: new Int32Array(NB),
    PB: new Int32Array(NB),
    RR: new Int32Array(H),
    RG: new Int32Array(H),
    RB: new Int32Array(H),
    INVR: new Int32Array(H),
    RAY: new Int32Array(512),
    rays: 0,
    clR: 0,
    clG: 0,
    clB: 0,
    thr: 255,
    gain: 0,
    sy: 0,
    sunR: 0,
    sunG: 0,
    sunB: 0,
    sunw: new Int32Array(9),
    dvR: 0,
    dvG: 0,
    dvB: 0,
    rim: new Int32Array(W),
    // stars
    sx: new Int32Array(NS),
    syy: new Int32Array(NS),
    sm: new Int32Array(NS),
    sw: new Int32Array(NS * 9),
    sc: new Int32Array(NS),
    stv: 0,
    stc: new Int32Array(W * 3),
    // dust devils
    don: new Int32Array(ND),
    dx: new Int32Array(ND),
    dbase: new Int32Array(ND),
    dh: new Int32Array(ND),
    dw0: new Int32Array(ND),
    dw1: new Int32Array(ND),
    dage: new Int32Array(ND),
    dlife: new Int32Array(ND),
    dvx: new Int32Array(ND),
    dlean: new Int32Array(ND),
    dph: new Int32Array(ND),
    dnext: 0,
  };
}

// a new band for the cloud deck: a streak at some distance, its ripples and how long it runs along the wind
function newBand(st, j) {
  st.bwc[j] = 256 + rr((NW - 6) * 256);
  st.bdw[j] = 300 + rr(480);
  st.bam[j] = 150 + rr(106);
  st.bdr[j] = rr(25) - 12;
  st.brp[j] = rr(1024) << 16;
  st.brk[j] = (20 + rr(40)) << 16;
  st.bfp[j] = rr(1024) << 16;
  st.bfk[j] = (90 + rr(120)) << 16;
  st.bkw[j] = rr(97) - 48;
  st.blf[j] = 40 + rr(100);
  st.bag[j] = 0;
}

// the next column of the cloud deck, woven from the bands where they are now
function weave(st, u) {
  const CT = st.CT;
  for (let w = 0; w < NW; w++) {
    let acc = 0;
    const wq = w * 256 + 128;
    for (let j = 0; j < NBD; j++) {
      let dd = wq - st.bwc[j];
      if (dd < 0) dd = -dd;
      const k = ((dd << 6) / st.bdw[j]) | 0;
      if (k >= 64) continue;
      // fade in and out along the band's length
      const ag = st.bag[j];
      const lf = st.blf[j];
      let env = ag < 12 ? (ag * 64) / 3 | 0 : lf - ag < 12 ? ((lf - ag) * 64) / 3 | 0 : 256;
      if (env < 0) env = 0;
      // clumps along the streak, and fibres across it that lean with the row
      const clump = 64 + ((96 * (16384 + SIN[(st.brp[j] >> 16) & 1023])) >> 14);
      const fib = 140 + ((116 * (16384 + SIN[((st.bfp[j] >> 16) + w * st.bkw[j]) & 1023])) >> 15);
      const rip = (clump * fib) >> 8;
      acc += (((st.bam[j] * BUMP[k]) >> 8) * rip * env) >> 16;
    }
    CT[w * NU + u] = acc > 255 ? 255 : acc;
  }
  for (let j = 0; j < NBD; j++) {
    st.bwc[j] += st.bdr[j];
    st.brp[j] += st.brk[j];
    st.bfp[j] += st.bfk[j];
    st.bag[j]++;
    if (st.bag[j] >= st.blf[j] || st.bwc[j] < 0 || st.bwc[j] > NW * 256) newBand(st, j);
  }
}

// the cloud deck's density at u (Q8 texels, any whole number) on a row given as its two texture rows and the step between
function deck(CT, uq, o0, o1, fw) {
  const u0 = (uq >> 8) & (NU - 1);
  const u1 = (u0 + 1) & (NU - 1);
  const fu = uq & 255;
  const a0 = CT[o0 + u0];
  const a = a0 + (((CT[o0 + u1] - a0) * fu) >> 8);
  const b0 = CT[o1 + u0];
  const b = b0 + (((CT[o1 + u1] - b0) * fu) >> 8);
  return a + (((b - a) * fw) >> 8);
}

function spawnDevil(st, d) {
  st.don[d] = 1;
  st.dx[d] = (6 + rr(52)) * 16;
  const near = rr(256);
  st.dbase[d] = (HZ + 1) * 16 + ((near * 9 * 16) >> 8);
  st.dh[d] = 10 + ((near * 18) >> 8) + rr(5);
  st.dw0[d] = 14 + ((near * 14) >> 8);
  st.dw1[d] = 30 + ((near * 40) >> 8);
  st.dage[d] = 0;
  st.dlife[d] = 22000 + rr(22000);
  st.dvx[d] = rr(7) - 3;
  st.dlean[d] = rr(97) - 48;
  st.dph[d] = rr(1024);
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 30000 + (rnd() & 8191);
  st.ph1 = rnd() & 0x3ffffff;
  st.ph2 = rnd() & 0x3ffffff;
  st.ph3 = rnd() & 0x3ffffff;
  st.ph4 = rnd() & 0x3ffffff;
  // the crater rim: low, far hills a few rows over the horizon
  const p1 = rr(1024);
  const p2 = rr(1024);
  const p3 = rr(1024);
  for (let x = 0; x < W; x++) {
    let h = 40;
    h += (SIN[(p1 + x * 7) & 1023] * 22) >> 14;
    h += (SIN[(p2 + x * 19) & 1023] * 10) >> 14;
    h += (SIN[(p3 + x * 53) & 1023] * 4) >> 14;
    st.rim[x] = HZ * 16 - h;
  }
  // stars: the Earth up and to the left of the Sun, a few others high up
  for (let s = 0; s < NS; s++) {
    let x;
    let y;
    if (s === 0) {
      x = 13 * 16 + 5;
      y = 78 * 16 + 9;
    } else {
      x = 24 + rr(60 * 16);
      y = 24 + rr(64 * 16);
    }
    st.sx[s] = x;
    st.syy[s] = y;
    st.sm[s] = s === 0 ? 1500 : 200 + rr(450);
    st.sc[s] = s === 0 ? 0 : 1 + rr(2);
    const cx = x >> 4;
    const cy = y >> 4;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ex = (cx + dx) * 16 + 8 - x;
        const ey = (cy + dy) * 16 + 8 - y;
        const d2 = (ex * ex + ey * ey) >> 4;
        st.sw[s * 9 + (dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 26, 8) : 0;
      }
    }
  }
  // the cloud deck: weave all the way round, the seam left on the far side
  for (let j = 0; j < NBD; j++) {
    newBand(st, j);
    st.bag[j] = rr(st.blf[j]);
  }
  for (let i = 0; i < NU; i++) weave(st, (65 + i) & (NU - 1));
  st.scroll = 0;
  st.col = 0;
  // a dust devil already walking, the next one in a while
  for (let d = 0; d < ND; d++) st.don[d] = 0;
  spawnDevil(st, 0);
  st.dage[0] = 6000 + rr(8000);
  st.dnext = 9000 + rr(20000);
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = clamp(kv[0], -1, 1);
  const k2 = clamp(kv[1], 0, 4);
  const k3 = clamp(kv[2], -1, 1);
  const k4 = clamp(kv[3], -1, 1);
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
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
  const k1s = st.k1s;
  const k2s = st.k2s;
  const k3s = st.k3s;
  const k4s = st.k4s;

  // slow wanders: 71 s and 113 s in the dust, 47 s in the wind
  st.ph1 = (st.ph1 + ms * 945) & 0x3ffffff;
  st.ph2 = (st.ph2 + ms * 594) & 0x3ffffff;
  st.ph3 = (st.ph3 + ms * 1428) & 0x3ffffff;
  st.ph4 = (st.ph4 + ms * 389) & 0x3ffffff;
  const w1 = SIN[(st.ph1 >> 16) & 1023];
  const w2 = SIN[(st.ph2 >> 16) & 1023];
  const w3 = SIN[(st.ph3 >> 16) & 1023];

  // the dust: optical depth in log2 Q8, 0.7 where it opens, four times less or more at the ends
  const tauL = -132 + ((k1s * (k1s < 0 ? 512 : 384)) >> 12) + ((w1 * 30) >> 14) + ((w2 * 20) >> 14);
  // the size of the dust: how the extinction leans with colour (Angstrom exponent, Q8)
  const alpha = k4s <= 0 ? (-77 * (4096 + k4s)) >> 12 : -77 + ((486 * k4s) >> 12);
  const tLR = tauL - ((alpha * 62) >> 8);
  const tLG = tauL;
  const tLB = tauL + ((alpha * 74) >> 8);
  const tauR = lin(tLR, 8);
  const tauG = lin(tLG, 8);
  const tauB = lin(tLB, 8);
  // asymmetry and single-scattering albedo by colour, from coarse grit through Mars to fine smoke
  const f4 = k4s < 0 ? -k4s : k4s;
  const gR = k4s < 0 ? 21627 + (((26870 - 21627) * f4) >> 12) : 21627 + (((11469 - 21627) * f4) >> 12);
  const gB = k4s < 0 ? 26870 + (((26870 - 26870) * f4) >> 12) : 26870 + (((16384 - 26870) * f4) >> 12);
  const gG = (gR + gB) >> 1;
  const oR = k4s < 0 ? 248 + (((232 - 248) * f4) >> 12) : 248 + (((236 - 248) * f4) >> 12);
  const oG = k4s < 0 ? 230 + (((225 - 230) * f4) >> 12) : 230 + (((241 - 230) * f4) >> 12);
  const oB = k4s < 0 ? 205 + (((214 - 205) * f4) >> 12) : 205 + (((251 - 205) * f4) >> 12);
  const key = (gR >> 6) * 1024 + (gB >> 6);
  if (key !== st.hgKey) {
    st.hgKey = key;
    const qR = (gR >> 6) << 6;
    const qB = (gB >> 6) << 6;
    for (let b = 0; b < NB; b++) {
      const c = COSB[b];
      const hr = lin(lhg(qR, c), 10);
      const hb = lin(lhg(qB, c), 10);
      st.HR[b] = hr;
      st.HB[b] = hb;
      // green between the two, so the blue goes over to the ochre through grey and not through green
      st.HG[b] = (hr + hb) >> 1;
    }
  }
  // light scattered more than once: a broad lobe that grows with the dust and reddens by the albedo again
  const beta = 256 - lin(-((tauG * 222) >> 8), 8);
  const mR = (oR * oR) >> 8;
  const mG = (oG * oG) >> 8;
  const mB = (oB * oB) >> 8;
  for (let b = 0; b < NB; b++) {
    const ms2 = MS[b];
    st.PR[b] = ((256 - beta) * st.HR[b] + beta * ((ms2 * mR) >> 8)) >> 8;
    st.PG[b] = ((256 - beta) * st.HG[b] + beta * ((ms2 * mG) >> 8)) >> 8;
    st.PB[b] = ((256 - beta) * st.HB[b] + beta * ((ms2 * mB) >> 8)) >> 8;
  }

  // the Sun's elevation, Q8 degrees: 9 up at 0, just over the rim at 2, 9.4 down at 4
  const es = 2304 - ((k2s * 666) >> 10) - ((k2s * k2s) >> 13);
  st.sy = HZ * 16 - (es >> 3);
  const dep = es < 0 ? -es : 0;
  // air mass toward the Sun, Q8
  let msun = 5691;
  if (es > 0) {
    const iq = (es * 8) / 45 | 0;
    msun = (4194304 / (sinq4(iq) + 737)) | 0;
  }
  const meff = (msun * 115) >> 8;
  // light scattered forward is not lost: the sunbeam thins by the scaled depth tau(1 - albedo g)
  const sR = 256 - ((oR * gR) >> 15);
  const sG = 256 - ((oG * gG) >> 15);
  const sB = 256 - ((oB * gB) >> 15);
  const tsR = (tauR * sR) >> 8;
  const tsG = (tauG * sG) >> 8;
  const tsB = (tauB * sB) >> 8;
  // the eye half follows the light down
  const lX = ((((tsG * meff) >> 8) * 369 * 180) >> 16) + ((dep * 110) >> 8) + EXPO;
  const lOR = log2q(oR) - 2048;
  const lOG = log2q(oG) - 2048;
  const lOB = log2q(oB) - 2048;
  for (let y = 0; y < HZ; y++) {
    const mv = MV[y];
    const ev = EV[y];
    // light that reaches you from high up came down a shorter way
    const my = (meff * (256 - ((MUV[y] * 140) >> 14))) >> 8;
    const lTR = -((((tsR * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    const lTG = -((((tsG * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    const lTB = -((((tsB * my) >> 8) * 369) >> 8) - ((dep * 120) >> 8);
    let lS = 0;
    if (dep > 0) {
      const num = ev + 102;
      const den = ((dep * 90) >> 8) + 51;
      if (num < den) lS = log2q(num) - log2q(den);
    }
    const xR = (tauR * mv) >> 8;
    const xG = (tauG * mv) >> 8;
    const xB = (tauB * mv) >> 8;
    const vR = log2q(32768 - lin(-((xR * 259) >> 8), 15) + 1) - 3840;
    const eR = xR > 1536 ? 1536 : xR;
    const eG = xG > 1536 ? 1536 : xG;
    const eB = xB > 1536 ? 1536 : xB;
    const vG = log2q(32768 - lin(-((xG * 259) >> 8), 15) + 1) - 3840;
    const vB = log2q(32768 - lin(-((xB * 259) >> 8), 15) + 1) - 3840;
    const lR = lOR + lTR + vR - ((eR * 60) >> 8) + lS + lX;
    const lG = lOG + lTG + vG - ((eG * 60) >> 8) + lS + lX;
    const lB = lOB + lTB + vB - ((eB * 60) >> 8) + lS + lX;
    st.RR[y] = lin(lR > 512 ? 512 : lR, 12);
    st.RG[y] = lin(lG > 512 ? 512 : lG, 12);
    st.RB[y] = lin(lB > 512 ? 512 : lB, 12);
  }
  // the plain under the horizon gives back a little of the glow, less the nearer you look
  for (let y = HZ; y < H; y++) {
    const f = lin(-(y - HZ) * 90 - 900, 8);
    st.RR[y] = (st.RR[HZ - 1] * f) >> 8;
    st.RG[y] = (st.RG[HZ - 1] * f) >> 8;
    st.RB[y] = (st.RB[HZ - 1] * f) >> 8;
  }
  // the Sun's disc: what gets straight through the whole air mass
  const lDR = -((((tauR * msun) >> 8) * 369) >> 8) + lX + 6900;
  const lDG = -((((tauG * msun) >> 8) * 369) >> 8) + lX + 6900;
  const lDB = -((((tauB * msun) >> 8) * 369) >> 8) + lX + 6900;
  const vis = es > -96;
  st.sunR = vis ? lin(lDR > 5632 ? 5632 : lDR, 0) : 0;
  st.sunG = vis ? lin(lDG > 5632 ? 5632 : lDG, 0) : 0;
  st.sunB = vis ? lin(lDB > 5632 ? 5632 : lDB, 0) : 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ex = ((SX >> 4) + dx) * 16 + 8 - SX;
      const ey = ((st.sy >> 4) + dy) * 16 + 8 - st.sy;
      const d2 = (ex * ex + ey * ey) >> 4;
      st.sunw[(dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 40, 8) : 0;
    }
  }
  // dust devils catch the same lobes, a little more strongly than the sky near the ground
  st.dvR = st.RR[HZ - 1];
  st.dvG = st.RG[HZ - 1];
  st.dvB = st.RB[HZ - 1];
  // stars show through what the sky leaves dark
  st.stv = es > 768 ? 0 : es < -768 ? 256 : ((768 - es) * 256) / 1536 | 0;

  // the cloud deck: the wind gusts between 4 and 12 Q16 texels a ms, a new column on the far side as each one passes
  const vu = 8 + ((w3 * 4) >> 14);
  const sc0 = st.scroll >>> 16;
  st.scroll = (st.scroll + ms * vu) >>> 0;
  let sc1 = st.scroll >>> 16;
  let n = (sc1 - sc0) & 0xffff;
  while (n-- > 0) {
    st.col = (st.col + 1) & (NU - 1);
    weave(st, (st.col + 64) & (NU - 1));
  }
  // how much cloud: none at -1, thin streaks at 0, a deck at 1
  st.thr = 150 - ((k3s * 120) >> 12);
  if (st.thr > 255) st.thr = 255;
  st.gain = k3s <= -4000 ? 0 : 2;
  // the clouds are high, lit until the Sun is 10 degrees down, the light white with the dust's tint
  let lc = lX + CLX - ((((tsG * meff) >> 8) * 120) >> 8);
  if (dep > 1792) lc -= (dep - 1792) * 2;
  st.clR = lin(lc > 768 ? 768 : lc, 12);
  st.clG = (st.clR * 250) >> 8;
  st.clB = (st.clR * 246) >> 8;
  // rays: the deck's shadows in the dust, read along the far edge of the deck through the Sun
  st.rays = st.gain > 0 ? 56 + ((k3s * 30) >> 12) : 0;
  const o0 = 2 * NU;
  const o1 = 3 * NU;
  const su = st.scroll >>> 8;
  for (let i = 0; i < 512; i++) {
    const u = su + (i - 256) * 40;
    const d = (deck(st.CT, u - 160, o0, o1, 128) + 2 * deck(st.CT, u, o0, o1, 128) + deck(st.CT, u + 160, o0, o1, 128)) >> 2;
    let s = (d - st.thr + 50) * 3;
    s = s < 0 ? 0 : s > 255 ? 255 : s;
    st.RAY[i] = (s * st.rays) >> 8;
  }
  for (let y = 0; y < H; y++) {
    const dy = st.sy - (y * 16 + 8);
    st.INVR[y] = dy >= 32 ? (1048576 / dy) | 0 : 0;
  }

  // dust devils: grow, walk, fade; a new one every 18 to 55 s
  for (let d = 0; d < ND; d++) {
    if (!st.don[d]) continue;
    st.dage[d] += ms;
    st.dph[d] = (st.dph[d] + ms) & 0xffffff;
    if ((st.dage[d] & 255) < ms) st.dx[d] += st.dvx[d];
    if (st.dage[d] >= st.dlife[d] || st.dx[d] < -64 || st.dx[d] > W * 16 + 64) st.don[d] = 0;
  }
  st.dnext -= ms;
  if (st.dnext <= 0) {
    st.dnext = 18000 + rr(37000);
    for (let d = 0; d < ND; d++) {
      if (!st.don[d]) {
        spawnDevil(st, d);
        break;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const PR = st.PR;
  const PG = st.PG;
  const PB = st.PB;
  const CT = st.CT;
  const RAY = st.RAY;
  const rim = st.rim;
  const stc = st.stc;
  const sy = st.sy;
  const thr = st.thr;
  const gain = st.gain;
  const su = st.scroll >>> 8;
  for (let y = 0; y < H; y++) {
    const dyq = y * 16 + 8 - sy;
    const dy2 = dyq * dyq;
    const RRy = st.RR[y];
    const RGy = st.RG[y];
    const RBy = st.RB[y];
    const inv = st.INVR[y];
    const sky = y < HZ;
    // the cloud deck on this row
    const hw = sky ? HWC[y] : 0;
    const wz = WZ[y];
    const o0 = (wz >> 8) * NU;
    const o1 = ((wz >> 8) + 1 > NW - 1 ? NW - 1 : (wz >> 8) + 1) * NU;
    const fw = wz & 255;
    const du = DU[y];
    // stars and the Sun on this row, added up by column first
    let mlo = 0;
    let mhi = 0;
    for (let s = 0; s <= NS; s++) {
      let cx;
      let cy;
      if (s < NS) {
        cx = st.sx[s] >> 4;
        cy = st.syy[s] >> 4;
      } else {
        cx = SX >> 4;
        cy = sy >> 4;
      }
      const ddy = y - cy;
      if (ddy < -1 || ddy > 1) continue;
      for (let ddx = -1; ddx <= 1; ddx++) {
        const x = cx + ddx;
        if (x < 0 || x >= W) continue;
        let r;
        let g;
        let b;
        if (s < NS) {
          const wv = (((st.sw[s * 9 + (ddy + 1) * 3 + ddx + 1] * st.sm[s]) >> 8) * st.stv) >> 8;
          const sc = st.sc[s];
          r = sc === 0 ? (wv * 170) >> 8 : sc === 1 ? (wv * 250) >> 8 : wv;
          g = sc === 0 ? (wv * 205) >> 8 : sc === 1 ? (wv * 240) >> 8 : (wv * 236) >> 8;
          b = sc === 0 ? wv : sc === 1 ? (wv * 228) >> 8 : (wv * 205) >> 8;
        } else {
          const wv = st.sunw[(ddy + 1) * 3 + ddx + 1];
          r = (st.sunR * wv) >> 8;
          g = (st.sunG * wv) >> 8;
          b = (st.sunB * wv) >> 8;
        }
        const on = x < 32 ? (mlo >>> x) & 1 : (mhi >>> (x - 32)) & 1;
        if (on) {
          stc[x * 3] += r;
          stc[x * 3 + 1] += g;
          stc[x * 3 + 2] += b;
        } else {
          stc[x * 3] = r;
          stc[x * 3 + 1] = g;
          stc[x * 3 + 2] = b;
          if (x < 32) mlo |= 1 << x;
          else mhi |= 1 << (x - 32);
        }
      }
    }
    // the dust devils' spans on this row
    let dvOn = 0;
    const dxc = [0, 0];
    const dhw = [0, 0];
    const dvv = [0, 0];
    for (let d = 0; d < ND; d++) {
      if (!st.don[d]) continue;
      const base = st.dbase[d];
      const top = base - st.dh[d] * 16;
      const py = y * 16 + 8;
      if (py > base + 8 || py < top) continue;
      const v = (((base - py) * 256) / (st.dh[d] * 16)) | 0;
      const vv = v < 0 ? 0 : v > 255 ? 255 : v;
      const wob = (SIN[((st.dph[d] >> 3) + vv * 3) & 1023] * 10) >> 14;
      dxc[d] = st.dx[d] + ((st.dlean[d] * vv) >> 8) + wob;
      dhw[d] = st.dw0[d] + (((st.dw1[d] - st.dw0[d]) * vv) >> 8);
      dvv[d] = vv;
      dvOn |= 1 << d;
    }
    for (let x = 0; x < W; x++) {
      const dxq = x * 16 + 8 - SX;
      const r2 = (dxq * dxq + dy2) >> 4;
      let b = r2 > 0 ? log2q(r2) >> 3 : 0;
      if (b >= NB) b = NB - 1;
      let r = (PR[b] * RRy) >> 10;
      let g = (PG[b] * RGy) >> 10;
      let bl = (PB[b] * RBy) >> 10;
      // under the rim the plain, with the rim's edge shared across the LED
      const rg = rim[x];
      const py = y * 16;
      let cov = sky ? (rg - py >= 16 ? 16 : rg - py <= 0 ? 0 : rg - py) : 0;
      if (cov > 0) {
        // rays: the clouds' shadows fanned out from the Sun
        if (inv > 0 && RF[b] > 0) {
          let q = (dxq * inv) >> 14;
          q = q < -512 ? -512 : q > 512 ? 512 : q;
          const sh = (RAY[ATN[q + 512] + 256] * RF[b]) >> 8;
          const m = 256 - sh;
          r = (r * m) >> 8;
          g = (g * m) >> 8;
          bl = (bl * m) >> 8;
        }
        // the cloud deck
        if (hw > 0 && gain > 0) {
          const d = deck(CT, su + (((x - 32) * du) >> 8), o0, o1, fw);
          let c = (d - thr) * gain;
          if (c > 0) {
            if (c > 255) c = 255;
            c = (c * hw) >> 8;
            const lit = ICE[b];
            r += (c * ((lit * st.clR) >> 12)) >> 8;
            g += (c * ((lit * st.clG) >> 12)) >> 8;
            bl += (c * ((lit * st.clB) >> 12)) >> 8;
          }
        }
        // stars and the Sun, only where the sky shows
        if (x < 32 ? (mlo >>> x) & 1 : (mhi >>> (x - 32)) & 1) {
          r += stc[x * 3];
          g += stc[x * 3 + 1];
          bl += stc[x * 3 + 2];
        }
        if (cov < 16) {
          const gr = (PR[b] * st.RR[HZ]) >> 10;
          const gg = (PG[b] * st.RG[HZ]) >> 10;
          const gb = (PB[b] * st.RB[HZ]) >> 10;
          r = (r * cov + gr * (16 - cov)) >> 4;
          g = (g * cov + gg * (16 - cov)) >> 4;
          bl = (bl * cov + gb * (16 - cov)) >> 4;
        }
      } else if (sky) {
        // the far rim, as dark as the plain at the horizon
        r = (PR[b] * st.RR[HZ]) >> 10;
        g = (PG[b] * st.RG[HZ]) >> 10;
        bl = (PB[b] * st.RB[HZ]) >> 10;
      }
      // dust devils: forward-scattering columns, lit by the same lobes, dimming what is behind
      if (dvOn) {
        for (let d = 0; d < ND; d++) {
          if (!((dvOn >> d) & 1)) continue;
          let dd = x * 16 + 8 - dxc[d];
          if (dd < 0) dd = -dd;
          const k = ((dd * 64) / dhw[d]) | 0;
          if (k >= 64) continue;
          const vv = dvv[d];
          const ag = st.dage[d];
          const lf = st.dlife[d];
          let env = ag < 4000 ? (ag * 256) / 4000 | 0 : lf - ag < 6000 ? ((lf - ag) * 256) / 6000 | 0 : 256;
          const vert = vv < 32 ? 160 + vv * 3 : 256 - ((vv * vv) >> 8);
          const band = 176 + ((80 * SIN[((st.dph[d] >> 2) - vv * 9 + k * 5) & 1023]) >> 14);
          const den = (((BUMP[k] * vert) >> 8) * band * env) >> 16;
          if (den <= 0) continue;
          r = ((r * (256 - (den >> 1))) >> 8) + ((((PR[b] * st.dvR) >> 10) * den) >> 8);
          g = ((g * (256 - (den >> 1))) >> 8) + ((((PG[b] * st.dvG) >> 10) * den) >> 8);
          bl = ((bl * (256 - (den >> 1))) >> 8) + ((((PB[b] * st.dvB) >> 10) * den) >> 8);
        }
      }
      const lr = log2q(r + 1);
      const lg = log2q(g + 1);
      const lb = log2q(bl + 1);
      const lm = lr > lg ? (lr > lb ? lr : lb) : lg > lb ? lg : lb;
      let it = (lm >> 2) - 200;
      it = it < 0 ? 0 : it >= NT ? NT - 1 : it;
      const v = TONE[it];
      let kr = (lm - lr) >> 2;
      let kg = (lm - lg) >> 2;
      let kb = (lm - lb) >> 2;
      kr = kr >= NRAT ? NRAT - 1 : kr;
      kg = kg >= NRAT ? NRAT - 1 : kg;
      kb = kb >= NRAT ? NRAT - 1 : kb;
      display.setPixel(x, y, (v * RAT[kr]) >> 8, (v * RAT[kg]) >> 8, (v * RAT[kb]) >> 8);
    }
  }
}
