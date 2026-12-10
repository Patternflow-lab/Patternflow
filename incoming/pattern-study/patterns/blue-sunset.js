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
// Knob 3: Clouds. High water-ice clouds. At -1 none; at the opening thin streaks that drift through the glow and cut it into faint rays; at 1 a deck of ripples that lights up white near the Sun and cuts the glow into a fan of rays.
// Knob 4: Fines. The size of the dust. At -1 coarse grit: a white glare round the Sun in a grey haze; at the opening Mars, the blue Sun in a butterscotch sky; at 1 dust so fine it scatters like air on Earth: a blue sky over an orange sunset.

const W = 64;
const H = 128;
const HZ = 106; // the horizon row: above it the sky, half a degree a row and a column
const NB = 600; // distance from the Sun, 64 bins to a doubling
const NU = 128; // cloud texture along the wind
const NW = 48; // cloud texture out to the horizon, wrapping
const NBD = 24; // cloud bands the texture is woven from
const NS = 8; // stars, the first one the Earth
const ND = 2; // dust devils at once
const NT = 1200; // tone table, a 64th of a doubling a step
const SX = 488; // the Sun's column, Q4
const EXPO = -1100; // exposure, log2 Q8
const CLX = 1170; // the clouds' light over the sky's, log2 Q8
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
// and the ice clouds' lobe
const COSB = new Int32Array(NB);
const MS = new Int32Array(NB);
const ICE = new Int32Array(NB);
for (let b = 0; b < NB; b++) {
  // the bin's middle is r^2 = 2^((8b+4)/256) in Q4 LED^2, the angle r/2 degrees, 1.4222 sine steps a LED
  const th = lin(b * 4 - 380, 4);
  const c = sinq4(4096 - th);
  COSB[b] = c;
  MS[b] = lin(lhg(8192, c), 10);
  ICE[b] = (lin(lhg(22938, c), 10) + lin(lhg(6554, c), 10) * 3) >> 2;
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
  WZ[y] = hy * 102;
  DU[y] = (1310720 / (40 + hy * 2)) | 0;
  // the deck fades into the haze below 2.5 degrees
  HWC[y] = ev < 640 ? 0 : ev < 1280 ? ((ev - 640) * 256) / 640 | 0 : 256;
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

// a colour given as the log2 (Q8) of each channel, toned and packed as 0xBBGGRR
function tl(lr, lg, lb) {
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
  return ((v * RAT[kr]) >> 8) | (((v * RAT[kg]) >> 8) << 8) | (((v * RAT[kb]) >> 8) << 16);
}

// the bin of distance from the Sun of the LED at (x, y)
function binOf(x, y, sy) {
  const dxq = x * 16 + 8 - SX;
  const dyq = y * 16 + 8 - sy;
  const r2 = (dxq * dxq + dyq * dyq) >> 4;
  const b = r2 > 0 ? log2q(r2) >> 3 : 0;
  return b >= NB ? NB - 1 : b;
}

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
    // the wind's gusts, a Q16 phase of a 1024-step turn
    ph3: 0,
    // the cloud deck
    CT: new Uint8Array(NU * NW),
    scroll: 0,
    wsc: 0,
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
    // the sky as it stands for the knobs where they are: kept until Dust, Dusk or Fines moves
    c1: 0,
    c2: 0,
    c4: 0,
    SKY: new Int32Array(W * H),
    LPR: new Int32Array(NB),
    LPG: new Int32Array(NB),
    LPB: new Int32Array(NB),
    LRR: new Int32Array(H),
    LRG: new Int32Array(H),
    LRB: new Int32Array(H),
    CLT: new Int32Array(NB),
    INVR: new Int32Array(H),
    RFY: new Int32Array(H),
    RAY: new Int32Array(512),
    RAW: new Int32Array(512),
    VL: new Int32Array(32),
    rays: 0,
    thr: 255,
    gain: 0,
    sy: 0,
    rimTop: HZ,
    sunR: 0,
    sunG: 0,
    sunB: 0,
    sunw: new Int32Array(9),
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
  st.bwc[j] = rr(NW * 256);
  st.bdw[j] = 300 + rr(480);
  st.bam[j] = 150 + rr(106);
  st.bdr[j] = rr(25) - 12;
  st.brp[j] = rr(1024) << 16;
  st.brk[j] = (60 + rr(100)) << 16;
  st.bfp[j] = rr(1024) << 16;
  st.bfk[j] = (90 + rr(120)) << 16;
  st.bkw[j] = rr(97) - 48;
  st.blf[j] = 14 + rr(30);
  st.bag[j] = 0;
}

// the next column of the cloud deck, woven from the bands where they are now
function weave(st, u) {
  const CT = st.CT;
  for (let w = 0; w < NW; w++) {
    let acc = 0;
    const wq = w * 256 + 128;
    for (let j = 0; j < NBD; j++) {
      let dd = (wq - st.bwc[j]) % (NW * 256);
      if (dd < 0) dd += NW * 256;
      if (dd > NW * 128) dd = NW * 256 - dd;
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
    if (st.bwc[j] < 0) st.bwc[j] += NW * 256;
    else if (st.bwc[j] >= NW * 256) st.bwc[j] -= NW * 256;
    st.brp[j] += st.brk[j];
    st.bfp[j] += st.bfk[j];
    st.bag[j]++;
    if (st.bag[j] >= st.blf[j]) newBand(st, j);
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

// everything Dust, Dusk and Fines decide: the dust, the Sun, the light by row and colour, and the sky per LED, toned
function sky(st, k1s, k2s, k4s) {
  // the dust: optical depth in log2 Q8, 0.7 where it opens, four times less or 2.8 times more at the ends
  const tauL = -132 + ((k1s * (k1s < 0 ? 512 : 384)) >> 12) - (k4s > 0 ? (k4s * 512) >> 12 : 0);
  // the size of the dust: how the extinction leans with colour (Angstrom exponent, Q8)
  const alpha = k4s <= 0 ? (-77 * (4096 + k4s)) >> 12 : -77 + ((1101 * k4s) >> 12);
  const tauR = lin(tauL - ((alpha * 62) >> 8), 8);
  const tauG = lin(tauL, 8);
  const tauB = lin(tauL + ((alpha * 74) >> 8), 8);
  // asymmetry and single-scattering albedo by colour, from coarse grit through Mars to fine smoke
  const f4 = k4s < 0 ? -k4s : k4s;
  const gR = k4s < 0 ? 21627 + (((26870 - 21627) * f4) >> 12) : 21627 + (((4915 - 21627) * f4) >> 12);
  const gB = k4s < 0 ? 26870 + (((26870 - 26870) * f4) >> 12) : 26870 + (((4915 - 26870) * f4) >> 12);
  const gG = (gR + gB) >> 1;
  const oR = k4s < 0 ? 248 + (((232 - 248) * f4) >> 12) : 248 + (((250 - 248) * f4) >> 12);
  const oG = k4s < 0 ? 230 + (((225 - 230) * f4) >> 12) : 230 + (((252 - 230) * f4) >> 12);
  const oB = k4s < 0 ? 205 + (((214 - 205) * f4) >> 12) : 205 + (((254 - 205) * f4) >> 12);
  // light scattered once by each colour's lobe, and more than once: a broad lobe that grows with the dust
  // and reddens by the albedo again. Green lies between red and blue, so the blue goes over to the ochre
  // through grey and not through green
  const qR = (gR >> 6) << 6;
  const qB = (gB >> 6) << 6;
  const beta = 256 - lin(-((tauG * 222) >> 8), 8);
  const mR = (oR * oR) >> 8;
  const mG = (oG * oG) >> 8;
  const mB = (oB * oB) >> 8;
  for (let b = 0; b < NB; b++) {
    const c = COSB[b];
    const hr = lin(lhg(qR, c), 10);
    const hb = lin(lhg(qB, c), 10);
    const hg = (hr + hb) >> 1;
    const ms2 = MS[b];
    st.LPR[b] = log2q((((256 - beta) * hr + beta * ((ms2 * mR) >> 8)) >> 8) + 1);
    st.LPG[b] = log2q((((256 - beta) * hg + beta * ((ms2 * mG) >> 8)) >> 8) + 1);
    st.LPB[b] = log2q((((256 - beta) * hb + beta * ((ms2 * mB) >> 8)) >> 8) + 1);
  }

  // the Sun's elevation, Q8 degrees: 9 up at 0, just over the rim at 2, 9.4 down at 4
  const es = 2304 - ((k2s * 666) >> 10) - ((k2s * k2s) >> 13);
  const sy = HZ * 16 - (es >> 3);
  st.sy = sy;
  const dep = es < 0 ? -es : 0;
  // air mass toward the Sun, Q8
  let msun = 5691;
  if (es > 0) {
    const iq = (es * 8) / 45 | 0;
    msun = (4194304 / (sinq4(iq) + 737)) | 0;
  }
  const meff = (msun * 115) >> 8;
  // light scattered forward is not lost: the sunbeam thins by the scaled depth tau(1 - albedo g)
  const tsR = (tauR * (256 - ((oR * gR) >> 15))) >> 8;
  const tsG = (tauG * (256 - ((oG * gG) >> 15))) >> 8;
  const tsB = (tauB * (256 - ((oB * gB) >> 15))) >> 8;
  // the eye half follows the light down
  const lX = ((((tsG * meff) >> 8) * 369 * 180) >> 16) + ((dep * 110) >> 8) + EXPO + (k4s > 0 ? (k4s * 768) >> 12 : 0);
  const lOR = log2q(oR) - 2048;
  const lOG = log2q(oG) - 2048;
  const lOB = log2q(oB) - 2048;
  // per row the light by colour, as log2 Q8 of a Q12 value, less the Q10 of the lobes
  for (let y = 0; y < HZ; y++) {
    const mv = MV[y];
    const ev = EV[y];
    // light that reaches you from high up came down a shorter way
    const my = (meff * (256 - ((MUV[y] * 140) >> 14))) >> 8;
    const lT = (dep * 120) >> 8;
    let lS = 0;
    if (dep > 0) {
      const num = ev + 102;
      const den = ((dep * 90) >> 8) + 51;
      if (num < den) lS = log2q(num) - log2q(den);
    }
    const xR = (tauR * mv) >> 8;
    const xG = (tauG * mv) >> 8;
    const xB = (tauB * mv) >> 8;
    const lR = lOR - ((((tsR * my) >> 8) * 369) >> 8) - lT + log2q(32768 - lin(-((xR * 259) >> 8), 15) + 1) - 3840 - (((xR > 1536 ? 1536 : xR) * 60) >> 8) + lS + lX;
    const lG = lOG - ((((tsG * my) >> 8) * 369) >> 8) - lT + log2q(32768 - lin(-((xG * 259) >> 8), 15) + 1) - 3840 - (((xG > 1536 ? 1536 : xG) * 60) >> 8) + lS + lX;
    const lB = lOB - ((((tsB * my) >> 8) * 369) >> 8) - lT + log2q(32768 - lin(-((xB * 259) >> 8), 15) + 1) - 3840 - (((xB > 1536 ? 1536 : xB) * 60) >> 8) + lS + lX;
    st.LRR[y] = (lR > 512 ? 512 : lR) + 512;
    st.LRG[y] = (lG > 512 ? 512 : lG) + 512;
    st.LRB[y] = (lB > 512 ? 512 : lB) + 512;
  }
  // toward air, green goes over to the mean of red and blue in log, so the blue overhead turns to orange
  // through a pale yellow and not through green
  if (k4s > 0) {
    for (let b = 0; b < NB; b++) st.LPG[b] += ((((st.LPR[b] + st.LPB[b]) >> 1) - st.LPG[b]) * k4s) >> 12;
    for (let y = 0; y < HZ; y++) st.LRG[y] += ((((st.LRR[y] + st.LRB[y]) >> 1) - st.LRG[y]) * k4s) >> 12;
  }
  // the plain under the horizon gives back a little of the glow, less the nearer you look
  for (let y = HZ; y < H; y++) {
    const f = (y - HZ) * 90 + 900;
    st.LRR[y] = st.LRR[HZ - 1] - f;
    st.LRG[y] = st.LRG[HZ - 1] - f;
    st.LRB[y] = st.LRB[HZ - 1] - f;
  }
  // the sky per LED, the far rim as dark as the plain at the horizon and its edge shared across the LED
  const SKY = st.SKY;
  const rim = st.rim;
  for (let y = 0; y < H; y++) {
    const lrr = st.LRR[y];
    const lrg = st.LRG[y];
    const lrb = st.LRB[y];
    const py = y * 16;
    for (let x = 0; x < W; x++) {
      const b = binOf(x, y, sy);
      let p = tl(st.LPR[b] + lrr, st.LPG[b] + lrg, st.LPB[b] + lrb);
      if (y < HZ) {
        const cov = rim[x] - py >= 16 ? 16 : rim[x] - py <= 0 ? 0 : rim[x] - py;
        if (cov < 16) {
          const q = tl(st.LPR[b] + st.LRR[HZ], st.LPG[b] + st.LRG[HZ], st.LPB[b] + st.LRB[HZ]);
          p =
            (((p & 255) * cov + (q & 255) * (16 - cov)) >> 4) |
            (((((p >> 8) & 255) * cov + ((q >> 8) & 255) * (16 - cov)) >> 4) << 8) |
            (((((p >> 16) & 255) * cov + ((q >> 16) & 255) * (16 - cov)) >> 4) << 16);
        }
      }
      SKY[y * W + x] = p;
    }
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
      const ey = ((sy >> 4) + dy) * 16 + 8 - sy;
      const d2 = (ex * ex + ey * ey) >> 4;
      st.sunw[(dy + 1) * 3 + dx + 1] = d2 < 1024 ? lin(-d2 * 40, 8) : 0;
    }
  }
  // stars show through what the sky leaves dark
  st.stv = es > 768 ? 0 : es < -768 ? 256 : ((768 - es) * 256) / 1536 | 0;
  // the clouds are high, lit until the Sun is 10 degrees down, white with the dust's tint and toned by bin
  let lc = lX + CLX - ((((tsG * meff) >> 8) * 460) >> 8);
  if (dep > 1792) lc -= (dep - 1792) * 2;
  const cl = lin(lc > 768 ? 768 : lc, 12);
  for (let b = 0; b < NB; b++) {
    const v = (ICE[b] * cl) >> 16;
    const g = (v * 250) >> 8;
    const bl = (v * 246) >> 8;
    st.CLT[b] = (v > 255 ? 255 : v) | ((g > 255 ? 255 : g) << 8) | ((bl > 255 ? 255 : bl) << 16);
  }
  // rays: 1/distance above the Sun for the angle, and how much a ray shows by that distance
  for (let y = 0; y < H; y++) {
    const dy = sy - (y * 16 + 8);
    st.INVR[y] = dy >= 32 ? (1048576 / dy) | 0 : 0;
    let f = dy < 80 ? 0 : dy < 256 ? ((dy - 80) * 255) / 176 | 0 : 255;
    if (dy > 640) f = dy > 1760 ? 0 : (f * (1760 - dy)) / 1120 | 0;
    st.RFY[y] = f;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 30000 + (rnd() & 8191);
  st.ph3 = rnd() & 0x3ffffff;
  // the crater rim: low, far hills a few rows over the horizon
  const p1 = rr(1024);
  const p2 = rr(1024);
  const p3 = rr(1024);
  let top = HZ * 16;
  for (let x = 0; x < W; x++) {
    let h = 40;
    h += (SIN[(p1 + x * 7) & 1023] * 22) >> 14;
    h += (SIN[(p2 + x * 19) & 1023] * 10) >> 14;
    h += (SIN[(p3 + x * 53) & 1023] * 4) >> 14;
    st.rim[x] = HZ * 16 - h;
    if (st.rim[x] < top) top = st.rim[x];
  }
  st.rimTop = top >> 4;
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
  st.wsc = 0;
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
  let fresh = false;
  if (st.first) {
    st.first = false;
    fresh = true;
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
  const k3s = st.k3s;
  if (fresh || st.k1s !== st.c1 || st.k2s !== st.c2 || st.k4s !== st.c4) {
    st.c1 = st.k1s;
    st.c2 = st.k2s;
    st.c4 = st.k4s;
    sky(st, st.k1s, st.k2s, st.k4s);
  }

  // the cloud deck: the wind gusts between 24 and 56 Q16 texels a ms over 47 s, as much across as away toward
  // the horizon, so the streaks slide sideways and sink into the glow; a new column on the far side as each one passes
  st.ph3 = (st.ph3 + ms * 1428) & 0x3ffffff;
  const vu = 40 + ((SIN[(st.ph3 >> 16) & 1023] * 16) >> 14);
  st.wsc = (st.wsc + ms * vu) % (NW * 65536);
  const sc0 = st.scroll >>> 16;
  st.scroll = (st.scroll + ms * vu) >>> 0;
  const sc1 = st.scroll >>> 16;
  let n = (sc1 - sc0) & 0xffff;
  while (n-- > 0) {
    st.col = (st.col + 1) & (NU - 1);
    weave(st, (st.col + 64) & (NU - 1));
  }
  // how much cloud: none at -1, thin streaks at 0, a deck at 1
  st.thr = 96 - ((k3s * 84) >> 12);
  if (st.thr > 255) st.thr = 255;
  st.gain = k3s <= -4000 ? 0 : k3s <= 0 ? 2 : 2 + ((k3s * 2) >> 12);
  // rays: the deck's shadows in the dust, read along the densest of three far rows of the deck through the Sun,
  // less their mean, so the shadows and the light between them share out the glow and do not dim it
  st.rays = st.gain > 0 ? (k3s < 0 ? 32 + ((k3s * 32) >> 12) : 32 + ((k3s * 72) >> 12)) : 0;
  const su = st.scroll >>> 8;
  const RAY = st.RAY;
  const RAW = st.RAW;
  for (let i = 0; i < 512; i++) RAW[i] = 0;
  for (let k = 0; k < 3; k++) {
    const wr = 384 + k * 512 + (st.wsc >> 8);
    const o0 = ((wr >> 8) % NW) * NU;
    const o1 = (((wr >> 8) + 1) % NW) * NU;
    const fr = wr & 255;
    for (let i = 0; i < 512; i++) {
      const d = deck(st.CT, su + (i - 256) * 40, o0, o1, fr);
      if (d > RAW[i]) RAW[i] = d;
    }
  }
  let mean = 0;
  for (let i = 0; i < 512; i++) {
    const d = (RAW[i < 4 ? 0 : i - 4] + 2 * RAW[i] + RAW[i > 507 ? 511 : i + 4]) >> 2;
    let s = (d - st.thr + 50) * 3;
    s = s < 0 ? 0 : s > 255 ? 255 : s;
    RAY[i] = s;
    if (i >= 128 && i < 384) mean += s;
  }
  mean >>= 8;
  for (let i = 0; i < 512; i++) RAY[i] = ((RAY[i] - mean) * st.rays) >> 8;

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
  const SKY = st.SKY;
  const CT = st.CT;
  const RAY = st.RAY;
  const VL = st.VL;
  const rim = st.rim;
  const stc = st.stc;
  const sy = st.sy;
  const thr = st.thr;
  const gain = st.gain;
  const su = st.scroll >>> 8;
  const wo = st.wsc >> 8;
  const lhr = st.LRR[HZ - 1];
  const lhg2 = st.LRG[HZ - 1];
  const lhb = st.LRB[HZ - 1];
  for (let y = 0; y < H; y++) {
    const inv = st.INVR[y];
    const rfy = inv > 0 ? st.RFY[y] : 0;
    const sky = y < HZ;
    const edge = sky && y >= st.rimTop;
    const hw = sky && gain > 0 ? HWC[y] : 0;
    // the cloud deck on this row: its two texture rows blended once over the texels the row crosses
    const du = DU[y];
    const ub = (su + ((-32 * du) >> 8)) >> 8;
    let cloudy = false;
    if (hw > 0) {
      const wz = WZ[y] + wo;
      const o0 = ((wz >> 8) % NW) * NU;
      const o1 = (((wz >> 8) + 1) % NW) * NU;
      const fw = wz & 255;
      const n = ((su + ((31 * du) >> 8)) >> 8) - ub + 2;
      for (let k = 0; k < n; k++) {
        const t = (ub + k) & (NU - 1);
        const a = CT[o0 + t];
        const v = a + (((CT[o1 + t] - a) * fw) >> 8);
        VL[k] = v;
        if (v > thr) cloudy = true;
      }
    }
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
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = SKY[row + x];
      let r = p & 255;
      let g = (p >> 8) & 255;
      let bl = (p >> 16) & 255;
      let cov = 16;
      if (!sky) cov = 0;
      else if (edge) {
        const c = rim[x] - y * 16;
        cov = c >= 16 ? 16 : c <= 0 ? 0 : c;
      }
      if (cov > 0) {
        // rays: the clouds' shadows and the light between them, fanned out from the Sun
        if (rfy > 0) {
          let q = ((x * 16 + 8 - SX) * inv) >> 14;
          q = q < -512 ? -512 : q > 512 ? 512 : q;
          const sh = (RAY[ATN[q + 512] + 256] * rfy) >> 8;
          if (sh !== 0) {
            const m = 256 - sh;
            r = (r * m) >> 8;
            g = (g * m) >> 8;
            bl = (bl * m) >> 8;
            if (r > 255) r = 255;
            if (g > 255) g = 255;
            if (bl > 255) bl = 255;
          }
        }
        // the cloud deck, lit by its own lobe toward the Sun and laid over the sky as light
        if (cloudy) {
          const u = su + (((x - 32) * du) >> 8);
          const i = (u >> 8) - ub;
          const a = VL[i];
          let c = (a + (((VL[i + 1] - a) * (u & 255)) >> 8) - thr) * gain;
          if (c > 0) {
            if (c > 255) c = 255;
            c = (c * hw) >> 8;
            const cl = st.CLT[binOf(x, y, sy)];
            const lr = (c * (cl & 255)) >> 8;
            const lg = (c * ((cl >> 8) & 255)) >> 8;
            const lb = (c * ((cl >> 16) & 255)) >> 8;
            r += (lr * (255 - r)) >> 8;
            g += (lg * (255 - g)) >> 8;
            bl += (lb * (255 - bl)) >> 8;
          }
        }
        // stars and the Sun, only where the sky shows
        if (x < 32 ? (mlo >>> x) & 1 : (mhi >>> (x - 32)) & 1) {
          const s = tl(log2q(stc[x * 3] + 1), log2q(stc[x * 3 + 1] + 1), log2q(stc[x * 3 + 2] + 1));
          const sr = ((s & 255) * cov) >> 4;
          const sg = (((s >> 8) & 255) * cov) >> 4;
          const sb = (((s >> 16) & 255) * cov) >> 4;
          r += (sr * (255 - r)) >> 8;
          g += (sg * (255 - g)) >> 8;
          bl += (sb * (255 - bl)) >> 8;
        }
      }
      // dust devils: forward-scattering columns, lit like the sky at the horizon, dimming what is behind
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
          const env = ag < 4000 ? (ag * 256) / 4000 | 0 : lf - ag < 6000 ? ((lf - ag) * 256) / 6000 | 0 : 256;
          const vert = vv < 32 ? 160 + vv * 3 : 256 - ((vv * vv) >> 8);
          const band = 176 + ((80 * SIN[((st.dph[d] >> 2) - vv * 9 + k * 5) & 1023]) >> 14);
          const den = (((BUMP[k] * vert) >> 8) * band * env) >> 16;
          if (den <= 0) continue;
          const b = binOf(x, y, sy);
          const dv = tl(st.LPR[b] + lhr, st.LPG[b] + lhg2, st.LPB[b] + lhb);
          r = ((r * (256 - (den >> 1))) >> 8) + (((dv & 255) * den) >> 8);
          g = ((g * (256 - (den >> 1))) >> 8) + ((((dv >> 8) & 255) * den) >> 8);
          bl = ((bl * (256 - (den >> 1))) >> 8) + ((((dv >> 16) & 255) * den) >> 8);
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (bl > 255) bl = 255;
        }
      }
      display.setPixel(x, y, r, g, bl);
    }
  }
}
