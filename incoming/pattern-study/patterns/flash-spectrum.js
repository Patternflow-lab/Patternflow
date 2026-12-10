// ===== Patternflow pattern =====
// Title:   Flash Spectrum
// Family:  flashspectrum
// Idea:    The edge of the Sun seen through a spectroscope whose slit lies across the limb and walks slowly round it, the way Lockyer went round looking for prominences: on the disc side a rainbow crossed by dark Fraunhofer lines and dimming toward the edge, past the edge the same lines flip bright for a moment, and the strong lines of hydrogen, calcium and helium go on into the black, each holding a small coloured picture of the prominence the slit is passing and each seeing it a little differently.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Pierre Janssen and Norman Lockyer seeing prominences without an eclipse by setting a spectroscope's slit on the solar limb (1868), the yellow D3 line of helium that has no dark line under it in the Sun's spectrum, William Huggins widening the slit to see a prominence's form (1869) and Charles Young's flash spectrum of the reversing layer (1870); wavelengths, line strengths, the telluric bands and the limb darkening are from memory and rounded; original, pattern round 402
// Round:   402
// ===============================
// @matrix 64x128
// @knobs Dispersion=0..1, Slit=1..6, Limb=-1..1, Activity=-1..1
//
// Knob 1: Dispersion. How far the spectrum is spread. At 0 the panel holds the whole visible spectrum from violet calcium at the top to the red oxygen band at the bottom; turning it closes in on the yellow, until at 1 the panel is four nanometres round the two dark sodium lines and the bright helium line beside them that has no dark line under it.
// Knob 2: Slit. How wide the slit is opened. At 1 it is narrow and every line is a thin dash; at 2 it is open six rows and each bright line holds a small picture of the prominence, the way Huggins first saw one in 1869; at 6 the dark lines blur into soft bands, the pictures stand eighteen rows tall and the scattered light off the disc floods in at the limb.
// Knob 3: Limb. Where the slit crosses the edge of the Sun. At -1 the whole slit lies on the disc and the panel is all rainbow, darkening and reddening to the right; at 0 the edge is a little left of the middle; at 1 the slit is off the disc and only the bright lines of the prominence and the faint green coronal line are left on black.
// Knob 4: Activity. How active the Sun is. At -1 it is near solar minimum: the prominences stand low and faint and the green coronal line all but goes. At 0 it is an ordinary day, a hedgerow of thin threads with knots raining down them. Turning it up, the prominences grow taller and brighter, loops arch over the threads, surges throw a blob out shifted in colour by its speed, faculae brighten near the edge and spots cross the slit as dark bands, a follower trailing each leader; at 1 a flare now and then turns the dark lines bright on the disc.

const W = 64;
const H = 128;
const NB = 576; // quarter-row bins, rows -8 to 135
const B0 = 32; // the bin where row 0 begins
const PR = 82; // heights above the limb kept in the sky grid, LEDs
const PT = 32; // positions across the slit kept in the sky grid
const SPMAX = 5040000; // the whole window, 385 to 700 nm, in sixteenths of a pm
const L0 = 588600; // pm, where the dispersion closes in, between D3 and the D lines
const LM = 542500; // pm, the middle of the whole window

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// a sine of the clock with period p ms and a phase in 1024ths of a turn
const sinT = (t, p, ph) => SIN[(Math.floor(((t % p) * 1024) / p) + ph) & 1023];

// e^-(i/256) in Q15
const EXPN = new Int32Array(4096);
EXPN[0] = 32768;
for (let i = 0; i < 4095; i++) EXPN[i + 1] = (EXPN[i] * 32640) >> 15;

// the window's width by the dispersion knob, 257 steps from 315 nm down to 4 nm, a constant ratio a step
const SPN = new Int32Array(258);
SPN[0] = SPMAX;
for (let i = 0; i < 257; i++) SPN[i + 1] = Math.floor((SPN[i] * 64428) / 65536);
const SPMIN = SPN[256];

// sqrt(1 - u^2) for u in Q8, and a raised cosine over 64 steps
const SQ1 = new Int32Array(257);
const BUMP = new Int32Array(65);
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
for (let u = 0; u <= 256; u++) SQ1[u] = isqrt(65536 - u * u);
for (let i = 0; i <= 64; i++) BUMP[i] = (16384 + SIN[(i * 8 + 256) & 1023]) >> 7;

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
// value noise along a line, 0 to 255, position and lattice spacing in the same units
function vn1(p, sp, seed) {
  const i = Math.floor(p / sp);
  const f = Math.floor(((p - i * sp) * 256) / sp);
  const s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const a = hash(i, 5, seed) & 255;
  const b = hash(i + 1, 5, seed) & 255;
  return a + (((b - a) * s) >> 8);
}
// value noise on a plane, 0 to 255, positions in Q8 of the lattice
function vn2(px, py, seed) {
  const ix = px >> 8;
  const iy = py >> 8;
  const fx = px & 255;
  const fy = py & 255;
  const sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const a = hash(ix, iy, seed) & 255;
  const b = hash(ix + 1, iy, seed) & 255;
  const c = hash(ix, iy + 1, seed) & 255;
  const d = hash(ix + 1, iy + 1, seed) & 255;
  const ab = a + (((b - a) * sx) >> 8);
  const cd = c + (((d - c) * sx) >> 8);
  return ab + (((cd - ab) * sy) >> 8);
}

// piecewise linear tables over whole nanometres from 380 to 700
function ramp(knots, stride, col) {
  const out = new Int32Array(321);
  const n = knots.length / stride;
  for (let nm = 380; nm <= 700; nm++) {
    let k = 0;
    while (k + 2 < n && knots[(k + 1) * stride] <= nm) k++;
    const x0 = knots[k * stride];
    const x1 = knots[(k + 1) * stride];
    const v0 = knots[k * stride + col];
    const v1 = knots[(k + 1) * stride + col];
    let t = nm - x0;
    if (t < 0) t = 0;
    if (t > x1 - x0) t = x1 - x0;
    out[nm - 380] = v0 + (((v1 - v0) * t) / (x1 - x0) | 0);
  }
  return out;
}
// the colour of each wavelength as the eye sees a spectrum
const CK = [
  380, 70, 0, 120, 400, 120, 0, 210, 420, 95, 0, 255, 440, 35, 20, 255, 460, 0, 90, 255, 480, 0, 185, 235,
  495, 0, 250, 165, 510, 0, 255, 70, 530, 70, 255, 0, 555, 165, 255, 0, 575, 255, 232, 0, 590, 255, 165, 0,
  610, 255, 90, 0, 630, 255, 38, 0, 660, 255, 0, 0, 690, 205, 0, 0, 700, 175, 0, 0,
];
const COLR = ramp(CK, 4, 1);
const COLG = ramp(CK, 4, 2);
const COLB = ramp(CK, 4, 3);
// how bright the disc is at each wavelength, and how much darker its edge is there, Q8
const SK = [380, 120, 400, 160, 430, 195, 460, 236, 500, 250, 550, 255, 600, 246, 650, 226, 700, 196];
const SUN = ramp(SK, 2, 1);
const UK = [380, 226, 700, 122];
const ULD = ramp(UK, 2, 1);
// how much more the air takes out of the blue than the red, Q8
const EXK = [380, 120, 450, 78, 550, 42, 700, 16];
const EXW = ramp(EXK, 2, 1);

// mu, the cosine of the angle out of the disc, by depth inside the limb in quarter LEDs, Q8; 1500 km a LED
const MUQ = new Int32Array(401);
for (let dq = 0; dq <= 400; dq++) {
  const dd = dq * 565; // the drop in radius, Q20 of the Sun's radius
  const m2 = 2 * dd - (((dd >> 4) * (dd >> 4)) >> 12);
  MUQ[dq] = isqrt(m2 >> 4);
}

// absorption lines: wavelength pm, core optical depth Q8, Doppler width pm, wing optical depth Q8, wing width in Doppler widths Q4, telluric
const NL0 = [
  393366, 7680, 12, 1536, 640, 0, // Ca II K
  396847, 6400, 12, 1280, 640, 0, // Ca II H
  397007, 768, 25, 154, 128, 0, // H epsilon
  410175, 1024, 25, 205, 160, 0, // H delta
  422673, 3072, 6, 307, 240, 0, // Ca I g
  429620, 384, 4, 0, 0, 0, 429910, 512, 4, 0, 0, 0, 430250, 448, 4, 0, 0, 0, 430470, 640, 4, 0, 0, 0,
  430790, 768, 5, 0, 0, 0, 431040, 512, 4, 0, 0, 0, 431420, 448, 4, 0, 0, 0, 431660, 384, 4, 0, 0, 0, // G band
  434047, 1024, 25, 230, 160, 0, // H gamma
  438355, 2560, 5, 256, 192, 0, // Fe I d
  440475, 2048, 5, 154, 160, 0,
  486134, 1280, 25, 307, 160, 0, // H beta
  489150, 1280, 5, 77, 128, 0, 492050, 1280, 5, 77, 128, 0, 495760, 1280, 5, 77, 128, 0,
  516733, 3072, 6, 384, 320, 0, 517270, 3072, 6, 384, 320, 0, 518362, 3840, 6, 512, 320, 0, // Mg b
  526955, 2048, 5, 128, 160, 0, 527036, 1792, 5, 128, 160, 0, // Fe E
  532805, 1536, 5, 0, 0, 0, 537149, 1536, 5, 0, 0, 0, 539713, 1280, 5, 0, 0, 0,
  588995, 5120, 6, 408, 144, 0, // Na D2
  589592, 4096, 6, 330, 144, 0, // Na D1
  610272, 1280, 6, 77, 128, 0, 612222, 1280, 6, 77, 128, 0, 616217, 1536, 6, 77, 128, 0,
  630150, 1024, 5, 0, 0, 0, 630250, 1024, 5, 0, 0, 0,
  643907, 1280, 6, 0, 0, 0, 646263, 1024, 6, 0, 0, 0, 649499, 1024, 6, 0, 0, 0,
  656281, 1536, 35, 410, 160, 0, // H alpha
  // the air's own lines, which do not move with the Sun
  586840, 64, 2, 0, 0, 1, 587730, 77, 2, 0, 0, 1, 588420, 96, 2, 0, 0, 1, 589160, 128, 2, 0, 0, 1,
  589450, 77, 2, 0, 0, 1, 590040, 102, 2, 0, 0, 1, 590610, 64, 2, 0, 0, 1,
  627700, 256, 2, 0, 0, 1, 628000, 307, 2, 0, 0, 1, 628300, 307, 2, 0, 0, 1, 628700, 256, 2, 0, 0, 1,
  629000, 256, 2, 0, 0, 1, 629400, 205, 2, 0, 0, 1, 629800, 154, 2, 0, 0, 1, 630200, 256, 2, 0, 0, 1, 630280, 230, 2, 0, 0, 1,
  649000, 102, 2, 0, 0, 1, 651200, 128, 2, 0, 0, 1, 652400, 102, 2, 0, 0, 1, 653400, 128, 2, 0, 0, 1, 654300, 102, 2, 0, 0, 1,
  686720, 768, 2, 0, 0, 1, 686900, 1024, 2, 0, 0, 1, 687050, 1024, 2, 0, 0, 1, 687250, 896, 2, 0, 0, 1, 687500, 896, 2, 0, 0, 1,
  687800, 768, 2, 0, 0, 1, 688100, 768, 2, 0, 0, 1, 688450, 640, 2, 0, 0, 1, 688800, 512, 2, 0, 0, 1, 689200, 384, 2, 0, 0, 1,
  694400, 384, 2, 0, 0, 1, 695500, 512, 2, 0, 0, 1, 697000, 512, 2, 0, 0, 1, 698500, 384, 2, 0, 0, 1, 699600, 384, 2, 0, 0, 1,
];
const NFOREST = 220;
const NLN = NL0.length / 6 + NFOREST;
const LLAM = new Int32Array(NLN);
const LTC = new Int32Array(NLN);
const LWD = new Int32Array(NLN);
const LTL = new Int32Array(NLN);
const LGW = new Int32Array(NLN); // wing width, pm
const LTEL = new Int32Array(NLN);
const LEWC = new Int32Array(NLN); // equivalent width of the core, sixteenths of a pm
const LXW = new Int32Array(NLN); // how far the wing reaches, pm
(function () {
  const n0 = NL0.length / 6;
  for (let i = 0; i < n0; i++) {
    LLAM[i] = NL0[i * 6];
    LTC[i] = NL0[i * 6 + 1];
    LWD[i] = NL0[i * 6 + 2];
    LTL[i] = NL0[i * 6 + 3];
    LGW[i] = (NL0[i * 6 + 4] * NL0[i * 6 + 2]) >> 4;
    LTEL[i] = NL0[i * 6 + 5];
  }
  // the forest of weak lines, thicker toward the violet
  for (let k = 0; k < NFOREST; k++) {
    const i = n0 + k;
    const u = hash(k, 11, 7001) & 65535;
    const w = (u + ((u * u) >>> 16)) >> 1;
    LLAM[i] = 385000 + (((w >> 4) * 19687) >> 8);
    const t = hash(k, 12, 7001) & 255;
    LTC[i] = 18 + ((t * t * t) >> 15);
    LWD[i] = 3 + (hash(k, 13, 7001) & 3);
    LTL[i] = 0;
    LGW[i] = 0;
    LTEL[i] = 0;
  }
  for (let i = 0; i < NLN; i++) {
    let s = 0;
    for (let k = -48; k <= 48; k++) {
      const uq = (k < 0 ? -k : k) * 4;
      const g = EXPN[(uq * uq) >> 4];
      let tau = (LTC[i] * g) >> 15;
      if (tau > 4095) tau = 4095;
      s += 32768 - EXPN[tau];
    }
    LEWC[i] = ((s * (LWD[i] * 16)) >> 4) >> 15;
    if (LTL[i] > 0) {
      const ratio = Math.floor((LTL[i] * 256) / 5) - 256;
      const x = (LGW[i] * isqrt(ratio * 256)) >> 8;
      LXW[i] = x > 4000 ? 4000 : x;
    }
  }
})();

// lines that shine above the limb: wavelength pm, weight in the prominence body and in the chromosphere Q8, in a flare Q8, and which atom: 0 hydrogen, 1 the corona's iron, 2 calcium, 3 helium
const EM0 = [
  393366, 175, 235, 200, 2, // Ca II K
  396847, 155, 215, 180, 2, // Ca II H
  397007, 40, 60, 40, 0, // H epsilon
  410175, 62, 82, 60, 0, // H delta
  434047, 92, 112, 100, 0, // H gamma
  447148, 34, 30, 30, 3, // He I
  486134, 132, 152, 150, 0, // H beta
  501568, 16, 15, 10, 3, // He I
  530286, 0, 0, 0, 1, // Fe XIV, the green coronal line
  587562, 96, 72, 120, 3, // He I D3
  656281, 255, 255, 255, 0, // H alpha
  667815, 26, 20, 40, 3, // He I
];
const NEM = EM0.length / 5;
const EMR = new Int32Array(NEM);
const EMG = new Int32Array(NEM);
const EMB = new Int32Array(NEM);
for (let i = 0; i < NEM; i++) {
  const nm = Math.floor(EM0[i * 5] / 1000) - 380;
  EMR[i] = COLR[nm];
  EMG[i] = COLG[nm];
  EMB[i] = COLB[nm];
}

const NT = 6; // threads in one prominence
const NSG = 2; // surges

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    keyLo: -1, keyDq: -1, keySq: -1,
    // the spectrum as built for the window and the slit
    lo16: 0, dq16: 0, dl16: 0, sq: 1,
    acc: new Int32Array(NB), act: new Int32Array(NB), ps: new Int32Array(NB + 1),
    tA: new Int32Array(NB), tB: new Int32Array(NB),
    ts: new Int32Array(NB), tt: new Int32Array(NB),
    rowR: new Int32Array(H), rowG: new Int32Array(H), rowB: new Int32Array(H), rowU: new Int32Array(H), rowE: new Int32Array(H),
    pureR: new Int32Array(H), pureG: new Int32Array(H), pureB: new Int32Array(H),
    yi8: new Int32Array(NEM), kd: new Int32Array(NEM),
    rowN: new Int32Array(H), rowL: new Int32Array(H * 6),
    swt: new Int32Array(1024),
    // per frame
    lx16: 480, lxs16: 480, am: 256, haze: 0,
    pb: new Int32Array(PR * PT), pv: new Int32Array(PR * PT), hs: new Int32Array(PT),
    ml: new Int32Array(NEM * PR), gCa: 256, gHe: 256, gFe: 256, gBa: 256, gC: 256, ext: 0,
    cs: new Int32Array(W), sh: new Int32Array(W), sp: new Int32Array(W), flx: new Int32Array(W),
    gsp: new Int32Array(4), gds: new Int32Array(4), grr: new Int32Array(4), gbs: new Int32Array(4),
    glr: new Int32Array(PR), cor: new Int32Array(PR), corF: new Int32Array(PR), fdop: 0,
    ai: new Int32Array(6), atf: new Int32Array(6), akk: new Int32Array(6), wR: new Int32Array(6), wG: new Int32Array(6), wB: new Int32Array(6),
    qz: 256, qh: 256,
    jc: 0, cC8: new Int32Array(3), cE8: new Int32Array(3), cHp: new Int32Array(3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 200000 + (rnd() & 65535);
  st.built = true;
}

function deposit(acc, c, amt) {
  const c2 = c - 128;
  const b = c2 >> 8;
  const fr = c2 & 255;
  if (b < 0 || b >= NB - 1) return;
  acc[b] += amt * (256 - fr);
  acc[b + 1] += amt * fr;
}

function boxf(src, dst, ps, n) {
  ps[0] = 0;
  for (let b = 0; b < NB; b++) ps[b + 1] = ps[b] + src[b];
  const h = n >> 1;
  for (let b = 0; b < NB; b++) {
    let lo = b - h;
    let hi = lo + n;
    if (lo < 0) lo = 0;
    if (hi > NB) hi = NB;
    dst[b] = ((ps[hi] - ps[lo]) / (hi - lo)) | 0;
  }
}

// the dark lines for this window, binned a quarter row at a time, then seen through the slit and one LED
function buildSpectrum(st) {
  const lo16 = st.lo16;
  const dq16 = st.dq16;
  const acc = st.acc;
  const act = st.act;
  acc.fill(0);
  act.fill(0);
  const lwLo = ((lo16 >> 4) - ((B0 * dq16) >> 4)) | 0;
  const lwHi = ((lo16 >> 4) + (((NB - B0) * dq16) >> 4)) | 0;
  for (let i = 0; i < NLN; i++) {
    const lw = LLAM[i];
    const xc = LWD[i] * 3;
    const ext = xc > LXW[i] ? xc : LXW[i];
    if (lw + ext < lwLo || lw - ext > lwHi) continue;
    const a = LTEL[i] ? act : acc;
    const pb8 = (((lw * 16 - lo16) * 256) / dq16 | 0) + B0 * 256;
    const wd16 = LWD[i] * 16;
    const xc16 = xc * 16;
    if (xc16 * 2 <= dq16) {
      deposit(a, pb8, LEWC[i]);
    } else {
      let step = wd16 >> 2;
      if (step > dq16 >> 1) step = dq16 >> 1;
      if (step < 1) step = 1;
      for (let d = -xc16; d <= xc16; d += step) {
        const ad = d < 0 ? -d : d;
        const uq = ((ad * 64) / wd16) | 0;
        if (uq > 255) continue;
        let tau = (LTC[i] * EXPN[(uq * uq) >> 4]) >> 15;
        if (tau > 4095) tau = 4095;
        const ab = 32768 - EXPN[tau];
        deposit(a, pb8 + (((d * 256) / dq16) | 0), (ab * step) >> 15);
      }
    }
    if (LTL[i] > 0) {
      const g = LGW[i];
      const g2 = g * g;
      const xw16 = LXW[i] * 16;
      let step = g * 8;
      if (step > dq16 >> 1) step = dq16 >> 1;
      if (step < 1) step = 1;
      for (let d = -xw16; d <= xw16; d += step) {
        const dp = d >> 4;
        const l12 = ((4096 * g2) / (g2 + dp * dp)) | 0;
        let tau = (LTL[i] * l12) >> 12;
        if (tau > 4095) tau = 4095;
        const ab = 32768 - EXPN[tau];
        deposit(a, pb8 + (((d * 256) / dq16) | 0), (ab * step) >> 15);
      }
    }
  }
  const tA = st.tA;
  const tB = st.tB;
  const ps = st.ps;
  const sq = st.sq;
  // the eye resolves the lines finer than an LED does, so a wide window deepens them, seven times at the widest
  const lc = 256 + (((dq16 - 125) * 256) / 1600 | 0);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? acc : act;
    for (let b = 0; b < NB; b++) {
      let v = src[b];
      if (v > 100000000) v = 100000000;
      let ab = ((v * 16) / dq16) | 0;
      ab = (ab * lc) >> 8;
      if (ab > 3890) ab = 3890;
      tA[b] = 4096 - ab;
    }
    boxf(tA, tB, ps, sq);
    boxf(tB, pass === 0 ? st.ts : st.tt, ps, 4);
  }
  // the colour and the edge darkening of each row
  const dl16 = st.dl16;
  for (let y = 0; y < H; y++) {
    const l16 = lo16 + y * dl16 + (dl16 >> 1);
    const nmq = (l16 / 4000) | 0; // quarter nanometres
    let n = (nmq >> 2) - 380;
    let f = (nmq & 3) * 64;
    if (n < 0) {
      n = 0;
      f = 0;
    }
    if (n >= 320) {
      n = 319;
      f = 256;
    }
    const lerp = (tab) => tab[n] + (((tab[n + 1] - tab[n]) * f) >> 8);
    const s = lerp(SUN);
    const pr = lerp(COLR);
    const pg = lerp(COLG);
    const pbl = lerp(COLB);
    st.pureR[y] = pr;
    st.pureG[y] = pg;
    st.pureB[y] = pbl;
    st.rowR[y] = (pr * s) >> 8;
    st.rowG[y] = (pg * s) >> 8;
    st.rowB[y] = (pbl * s) >> 8;
    st.rowU[y] = lerp(ULD);
    st.rowE[y] = lerp(EXW);
  }
  // where each bright line falls, how far a km/s moves it, and which lines can touch each row
  const s8 = sq * 64;
  const reach = (s8 >> 1) + 640;
  for (let i = 0; i < NEM; i++) {
    st.yi8[i] = (((EM0[i * 5] * 16 - lo16) * 256) / dl16) | 0;
    st.kd[i] = (((EM0[i * 5] * 7) >> 1) / dl16) | 0;
  }
  for (let y = 0; y < H; y++) {
    let n = 0;
    const yc = y * 256 + 128;
    for (let i = 0; i < NEM && n < 6; i++) {
      let d = yc - st.yi8[i];
      if (d < 0) d = -d;
      const dm = (80 * st.kd[i]) >> 8;
      if (d < reach + dm) st.rowL[y * 6 + n++] = i;
    }
    st.rowN[y] = n;
  }
  // the slit's window across a line: a box sq quarter rows wide seen through one LED, by distance in 64ths of a row
  const outer = (s8 + 256) >> 1;
  const inner = s8 > 256 ? (s8 - 256) >> 1 : (256 - s8) >> 1;
  const peak = s8 < 256 ? s8 : 256;
  for (let k = 0; k < 1024; k++) {
    const d = k * 4 + 2;
    let v;
    if (d <= inner) v = peak;
    else if (d >= outer) v = 0;
    else v = ((peak * (outer - d)) / (outer - inner)) | 0;
    st.swt[k] = v;
  }
}

// a slow wander that never comes back the same, -128 to 127, its lattice spacing in steps of 16 ms
const drift = (t, sp, s) => vn1(Math.floor(t / 16), sp, s) - 128;
// where the slit crosses the limb: it walks along the limb a LED and a half a second, as Lockyer went round it looking for prominences, and the guiding wobbles it
const thC = (t, sd) => ((Math.floor(t / 16) * 6) | 0) + ((drift(t, 560, sd + 62) * 512) >> 7);
const LC8 = 48 * 256; // a stretch of limb that may hold a prominence, Q8 LEDs
const LA8 = 40 * 256; // a stretch that may hold a spot

// the prominences in the three stretches round the slit: the middle of each, its half width, its height
function cells(st, thc8, k4) {
  const seed = st.seed;
  const jc = Math.floor(thc8 / LC8);
  st.jc = jc;
  for (let m = 0; m < 3; m++) {
    const j = jc - 1 + m;
    const h = hash(j, 51, seed);
    st.cC8[m] = j * LC8 + (LC8 >> 1) + ((((h >>> 8) & 255) - 128) * 12);
    st.cE8[m] = (27 + ((h >>> 16) & 15) + ((k4 * 10) >> 12)) * 256;
    st.cHp[m] = ((((30 + ((h >>> 20) & 15)) * (256 + ((k4 * 160) >> 12))) >> 8) * st.qh) >> 8;
  }
}

// lay the prominences, their threads, loops and surges, and the spicules into the sky grid
function frameSky(st, t, k4, thc8, rlo, rhi, tlo, thi) {
  const pb = st.pb;
  const pv = st.pv;
  for (let r = rlo; r <= rhi + 1 && r < PR; r++) {
    for (let k = tlo; k <= thi; k++) {
      pb[r * PT + k] = 0;
      pv[r * PT + k] = 0;
    }
  }
  const seed = st.seed;
  const qa = 150 + ((k4 * 130) >> 12);
  const ql = ((k4 * 330) >> 12) - 50;
  const fdn = Math.floor(t / 9);
  const fth = Math.floor(t / 40);
  const reach8 = (16 - tlo + 3) * 256;
  // the prominence breathes: taller and shorter, brighter and fainter, each on its own slow clock
  const gH = 180 + (((drift(t, 1700, seed + 71) + 128) * 150) >> 8);
  const gB = ((((150 + (((drift(t, 1250, seed + 72) + 128) * 220) >> 8)) * (256 + ((k4 * 256) >> 12))) >> 8) * st.qz) >> 8;
  for (let m = 0; m < 3; m++) {
    const j = st.jc - 1 + m;
    const cc8 = st.cC8[m];
    const ce8 = st.cE8[m];
    const hp = (st.cHp[m] * gH) >> 8;
    let dc = thc8 - cc8;
    if (dc < 0) dc = -dc;
    if (dc > ce8 + reach8) continue;
    // the body: a sheet of fine radial strands with a ragged top, sliding slowly down
    for (let k = tlo; k <= thi; k++) {
      const th8 = thc8 + (k - 16) * 256;
      let dth = th8 - cc8;
      if (dth < 0) dth = -dth;
      let eth = ((ce8 - dth) * 256) / 1280 | 0;
      if (eth <= 0) continue;
      if (eth > 256) eth = 256;
      const top8 = hp * (190 + ((vn1(th8 + 262144 + fth, 2400, seed + 11) * 66) >> 8));
      const sx = (th8 >> 3) * 5;
      for (let r = rlo; r <= rhi + 1 && r < PR; r++) {
        const r8 = r * 256 + 128;
        if (r8 >= top8) break;
        let er = ((top8 - r8) * 256) / 1024 | 0;
        if (er > 256) er = 256;
        const sv = vn2(sx, ((r8 + fdn) * 37) >> 8, seed + 13);
        const v = (((((80 + ((sv * sv) >> 8)) * eth >> 8) * er) >> 8) * gB) >> 8;
        pb[r * PT + k] += v;
      }
    }
    // threads, each lives one cycle of its own length and comes back elsewhere in its prominence
    for (let q = 0; q < NT; q++) {
      const id = j * 8 + q;
      const lj = 19000 + q * 2903 + (j & 7) * 1171;
      const tt = t + (hash(id, 31, seed) % lj);
      const n = Math.floor(tt / lj);
      const ph = tt - n * lj;
      const h = hash(id, n, seed ^ 0x5bd1);
      const rank = h >>> 24;
      let ga = (qa - rank) * 4;
      if (ga <= 0) continue;
      if (ga > 256) ga = 256;
      let env = (ph * 256) / 4000 | 0;
      const out = ((lj - ph) * 256) / 5000 | 0;
      if (out < env) env = out;
      if (env > 256) env = 256;
      const amp = (((((160 + ((h >>> 13) & 127)) * env) >> 8) * ga >> 8) * gB) >> 8;
      if (amp <= 0) continue;
      const th8 = cc8 + ((((h & 4095) - 2048) * ce8) >> 11);
      const w8 = 170 + ((((h >>> 5) & 255) * 359) >> 8);
      const rt = ((hp * (140 + ((h >>> 12) & 127))) >> 8) + 2;
      const rb = ((h >>> 21) & 3) === 0 ? 4 + ((h >>> 23) & 7) : (h >>> 19) & 3;
      const vk = 200 + ((h >>> 7) & 511);
      const vlos = ((h >>> 3) & 31) - 16;
      const kseed = hash(id, n, 17) & 0xffff;
      const flow = Math.floor((vk * ph) / 1000);
      for (let k = tlo; k <= thi; k++) {
        let d = thc8 + (k - 16) * 256 - th8;
        if (d < 0) d = -d;
        if (d >= w8) continue;
        const tw = BUMP[((d * 64) / w8) | 0];
        const a0 = (amp * tw) >> 8;
        const r0 = rb > rlo ? rb : rlo;
        const r1 = rt < rhi + 1 ? rt : rhi + 1;
        for (let r = r0; r <= r1 && r < PR; r++) {
          let e = (r - rb + 1) * 80;
          const e2 = (rt - r) * 60 + 40;
          if (e2 < e) e = e2;
          if (e > 256) e = 256;
          if (e <= 0) continue;
          const kn = 70 + ((vn1(r * 256 + flow, 700, kseed) * 186) >> 8);
          const v = (((a0 * e) >> 8) * kn) >> 8;
          pb[r * PT + k] += v;
          if (v > 40) pv[r * PT + k] = vlos;
        }
      }
    }
    // a loop arching over the threads when the limb is active
    {
      const lj = 31000 + (j & 3) * 7919;
      const tt = t + (hash(j, 61, seed) % lj);
      const n = Math.floor(tt / lj);
      const ph = tt - n * lj;
      const h = hash(j, n, seed ^ 0x2c9b);
      let ga = (ql - ((h >>> 24) & 255)) * 3;
      if (ga > 256) ga = 256;
      let env = (ph * 256) / 5000 | 0;
      const out = ((lj - ph) * 256) / 6000 | 0;
      if (out < env) env = out;
      if (env > 256) env = 256;
      const amp = ga > 0 ? (((150 + ((h >>> 20) & 63)) * env) >> 8) * ga >> 8 : 0;
      if (amp > 0) {
        const thm8 = cc8 + (((h & 2047) - 1024) * 3);
        const a8 = (6 + ((h >>> 11) % 9)) * 256;
        const hl8 = (9 + ((h >>> 15) % 18)) * (154 + ((k4 * 102) >> 12));
        const kseed = hash(j, n, 23) & 0xffff;
        const flow = Math.floor((700 * ph) / 1000);
        for (let k = tlo; k <= thi; k++) {
          const dt8 = thc8 + (k - 16) * 256 - thm8;
          const ad = dt8 < 0 ? -dt8 : dt8;
          if (ad >= a8 + 384) continue;
          const kn = 80 + ((vn1(dt8 + 65536 + flow, 600, kseed) * 176) >> 8);
          for (let r = rlo; r <= rhi + 1 && r < PR; r++) {
            const r8 = r * 256 + 128;
            if (r8 > hl8 + 512) break;
            let best = 0;
            if (ad < a8) {
              const rc8 = (hl8 * SQ1[((ad * 256) / a8) | 0]) >> 8;
              let dr = r8 - rc8;
              if (dr < 0) dr = -dr;
              if (dr < 384) best = BUMP[(dr * 64 / 384) | 0];
            }
            if (r8 < hl8) {
              const tl8 = (a8 * SQ1[((r8 * 256) / hl8) | 0]) >> 8;
              let dl = ad - tl8;
              if (dl < 0) dl = -dl;
              if (dl < 384) {
                const w = BUMP[(dl * 64 / 384) | 0];
                if (w > best) best = w;
              }
            }
            if (best > 0) pb[r * PT + k] += (((amp * best) >> 8) * kn) >> 8;
          }
        }
      }
    }
  }
  // surges: a blob thrown up through the slit, its light shifted by its speed; the observer stops to follow it
  const qs = 70 + ((k4 * 160) >> 12);
  for (let j = 0; j < NSG; j++) {
    const lj = 26000 + j * 9137;
    const tt = t + (hash(j, 71, seed) % lj);
    const n = Math.floor(tt / lj);
    const ph = tt - n * lj;
    if (ph >= 15000) continue;
    const h = hash(j, n, seed ^ 0x71e3);
    let ga = (qs - ((h >>> 24) & 255)) * 3;
    if (ga <= 0) continue;
    if (ga > 256) ga = 256;
    let env = (ph * 256) / 800 | 0;
    if (ph > 8000) env = ((15000 - ph) * 256) / 7000 | 0;
    if (env > 256) env = 256;
    const amp = (((170 + ((h >>> 16) & 63)) * env) >> 8) * ga >> 8;
    const v0 = 768 + ((h >>> 4) & 1023);
    const re8 = 512 + Math.floor((v0 * ph) / 1000) - Math.floor((Math.floor((ph * ph) / 1000) * v0) / 26000);
    const te8 = thc8 + ((((h & 511) - 256) * 4));
    const rho8 = 512 + ((h >>> 9) & 255) + ((ph * 256) / 10000 | 0);
    const v1 = ((h >>> 12) & 127) - 64;
    const vl = (v1 * (256 - (((ph * 512) / 15000) | 0))) >> 8;
    for (let k = tlo; k <= thi; k++) {
      const dt8 = thc8 + (k - 16) * 256 - te8;
      const ad = dt8 < 0 ? -dt8 : dt8;
      if (ad >= rho8 + 256) continue;
      for (let r = rlo; r <= rhi + 1 && r < PR; r++) {
        const dr = r * 256 + 128 - re8;
        let wgt = 0;
        const q = (dr >> 4) * (dr >> 4) + (dt8 >> 4) * (dt8 >> 4);
        const dd = isqrt(q) * 16;
        if (dd < rho8) wgt = BUMP[((dd * 64) / rho8) | 0];
        // the thin trail it leaves behind it
        if (dr < 0 && ad < 200) {
          const tw = (BUMP[((ad * 64) / 200) | 0] * 70) >> 8;
          if (tw > wgt) wgt = tw;
        }
        if (wgt > 0) {
          pb[r * PT + k] += (amp * wgt) >> 8;
          if (wgt > 60) pv[r * PT + k] = vl;
        }
      }
    }
  }
  // spicules: one per LED along the limb, each rising and falling on its own clock
  const c0 = thc8 >> 8;
  const f0 = thc8 & 255;
  const hk = 256 + ((k4 * 110) >> 12);
  let hPrev = 0;
  for (let k = -1; k < PT; k++) {
    const c = c0 + k - 16 + 1;
    const p = 4200 + (hash(c, 41, seed) % 4600);
    const tt = t + (hash(c, 42, seed) % p);
    const n = Math.floor(tt / p);
    const ph = tt - n * p;
    const hm = (768 + (hash(c, n, seed) & 1023)) * hk >> 8;
    const hv = (hm * SIN[((ph * 512) / p) | 0]) >> 14;
    if (k >= 0) st.hs[k] = hPrev + (((hv - hPrev) * f0) >> 8);
    hPrev = hv;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < 0 ? 0 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1 ? 1 : kv[1] > 6 ? 6 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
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
  // the window: its width by the dispersion, its middle sliding from the whole spectrum to the D lines
  const k1s = st.k1s < 0 ? 0 : st.k1s > 4096 ? 4096 : st.k1s;
  const si = k1s >> 4;
  const sf = k1s & 15;
  const span16 = SPN[si] + (((SPN[si + 1] - SPN[si]) * sf) >> 4);
  const dq16 = span16 >> 9;
  const dl16 = dq16 * 4;
  const q12 = ((((span16 - SPMIN) >> 4) * 4096) / ((SPMAX - SPMIN) >> 4)) | 0;
  const lc16 = L0 * 16 + (((LM - L0) * q12) >> 12) * 16;
  const lo16 = lc16 - 64 * dl16;
  // the slit, in quarter rows
  let sq = st.k2s < 2048 ? 3 + (((st.k2s - 1024) * 21) >> 10) : 24 + (((st.k2s - 2048) * 12) >> 10);
  if (sq < 1) sq = 1;
  if (lo16 !== st.keyLo || dq16 !== st.keyDq || sq !== st.keySq) {
    st.keyLo = lo16;
    st.keyDq = dq16;
    st.keySq = sq;
    st.lo16 = lo16;
    st.dq16 = dq16;
    st.dl16 = dl16;
    st.sq = sq;
    buildSpectrum(st);
  }
  // below 0 the Sun goes quiet: the prominences sink lower and fade; from 0 up it grows more active
  const k4q = st.k4s < -4096 ? -4096 : st.k4s > 4096 ? 4096 : st.k4s;
  const k4s = k4q < 0 ? 0 : k4q;
  st.qz = k4q < 0 ? 256 + ((k4q * 200) >> 12) : 256;
  st.qh = k4q < 0 ? 256 + ((k4q * 130) >> 12) : 256;
  const seed = st.seed;
  // the limb: where the knob puts it, a slow wander, and the seeing's quick dance
  const sa = 90 + ((drift(t, 800, seed + 67) * 166) >> 8) + 83;
  const jit = (sa * (9 * sinT(t, 2300, 0) + 5 * sinT(t, 1130, 333))) >> 22;
  st.lxs16 = 480 - ((st.k3s * 640) >> 12) + ((drift(t, 1100, seed + 64) * 24) >> 7) + ((drift(t, 330, seed + 65) * 10) >> 7);
  st.lx16 = st.lxs16 + jit;
  st.am = 256 + ((70 * sinT(t, 307000, 120)) >> 14);
  // the Sun's height drifts, and the air reddens it
  st.ext = drift(t, 1600, seed + 76) + 128;
  st.gC = 140 + (((drift(t, 1350, seed + 77) + 128) * 230) >> 8);
  // the Balmer decrement: how bright the higher hydrogen lines are against H alpha, with the prominence's density
  st.gBa = 120 + (((drift(t, 1050, seed + 79) + 128) * 300) >> 8);
  // thin cloud drifting over: more scattered light off the disc, everything a little dimmer
  st.haze = drift(t, 1300, seed + 66) + 128;
  const thc8 = thC(t, seed);
  cells(st, thc8, k4s);
  // which part of the sky grid the panel can see
  const lx = st.lx16 >> 4;
  let rlo = -lx - 1;
  if (rlo < 0) rlo = 0;
  let rhi = 64 - lx;
  if (rhi > PR - 2) rhi = PR - 2;
  const hw = (sq >> 3) + 6;
  let tlo = 16 - hw;
  let thi = 16 + hw;
  if (tlo < 0) tlo = 0;
  if (thi > PT - 1) thi = PT - 1;
  if (rhi >= rlo) frameSky(st, t, k4s, thc8, rlo, rhi, tlo, thi);
  // each line sees the prominence its own way, brighter here and fainter there up its height, and each atom brightens and fades on its own clock
  {
    const gCa = 110 + (((drift(t, 1150, seed + 73) + 128) * 290) >> 8);
    const gHe = 90 + (((drift(t, 1450, seed + 74) + 128) * 330) >> 8);
    // the green coronal line: faint at solar minimum, strong at maximum
    const gFe = ((60 + (((drift(t, 1900, seed + 75) + 128) * 400) >> 8)) * (st.qz + ((k4s * 160) >> 12))) >> 8;
    const fl8 = Math.floor(t / 120);
    const sl = (thc8 >> 6) * 3;
    for (let i = 0; i < NEM; i++) {
      for (let r = rlo; r <= rhi + 1 && r < PR; r++) {
        st.ml[i * PR + r] = 20 + ((vn2(r * 40 + i * 4000, sl + fl8, seed + 100 + i) * 440) >> 8);
      }
    }
    st.gCa = gCa;
    st.gHe = gHe;
    st.gFe = gFe;
  }
  // scattered light off the disc and the coronal glow, by height
  const sf2 = sq < 8 ? 256 : sq > 40 ? 768 : 256 + (((sq - 8) * 512) >> 5);
  const gk = (sf2 * (256 + st.haze)) >> 8;
  for (let r = 0; r < PR; r++) {
    st.glr[r] = (((gk * 30) >> 8) * EXPN[r * 51 > 4095 ? 4095 : r * 51]) >> 15;
    st.cor[r] = (50 * EXPN[r * 12]) >> 15;
  }
  // along the slit on the disc: faculae near the edge, a spot where the slit crosses one, a flare now and then
  // the two spot groups nearest the slit, each in its own stretch of limb: a leader, and when the Sun is
  // active a smaller follower trailing it, both bigger and more often the more active
  const gsp = st.gsp;
  const gds = st.gds;
  const grr = st.grr;
  const gbs = st.gbs;
  const ja = Math.floor(thc8 / LA8);
  const j0 = thc8 - ja * LA8 < LA8 >> 1 ? ja - 1 : ja;
  for (let g = 0; g < 2; g++) {
    const j = j0 + g;
    const hsp = hash(j, 82, seed);
    let spa = ((k4s * 330) >> 12) - 80 + ((hsp >>> 24) & 63);
    spa = spa < 0 ? 0 : spa > 256 ? 256 : spa;
    const ds8 = (5 + ((hsp >>> 16) % 24)) * 256;
    const tsp8 = j * LA8 + (LA8 >> 1) + ((((hsp >>> 8) & 255) - 128) * 24);
    const hf = hash(j, 85, seed);
    let fsa = spa - 90 + ((hf >>> 24) & 63);
    fsa = fsa < 0 ? 0 : fsa;
    for (let s = 0; s < 2; s++) {
      const a = s === 0 ? spa : fsa;
      const dsx = s === 0 ? ds8 : ds8 + ((((hf >>> 8) & 7) - 3) * 256);
      const dqs = (dsx < 0 ? 0 : dsx) >> 6;
      // round on the Sun, foreshortened to a sliver across the slit this near the edge
      const rt8 = s === 0 ? 3 * 256 + a * 10 : 2 * 256 + a * 7;
      let rr8 = (rt8 * (MUQ[dqs > 400 ? 400 : dqs] + 90)) >> 8;
      if (rr8 < 300) rr8 = 300;
      const tc8 = s === 0 ? tsp8 : tsp8 + (12 + ((hf >>> 16) % 8)) * 256;
      gsp[g * 2 + s] = a;
      gds[g * 2 + s] = dsx;
      grr[g * 2 + s] = rr8;
      gbs[g * 2 + s] = (((thc8 - tc8) * 64) / rt8) | 0;
    }
  }
  // faculae, bright where the edge is dim, thicker and brighter the more active
  const fk0 = ((48 + ((k4s * 140) >> 12)) * (100 + drift(t, 1250, seed + 78) + 128)) >> 8;
  const fk = (fk0 * st.qz) >> 8;
  const fth = 110 - ((k4s * 90) >> 12);
  const lf = 47000;
  const tfl = t + (hash(6, 83, seed) % lf);
  const nfl = Math.floor(tfl / lf);
  const phf = tfl - nfl * lf;
  const hfl = hash(nfl, 84, seed);
  let fla = ((40 + ((k4s * 200) >> 12)) - (hfl >>> 24)) * 3;
  fla = fla < 0 ? 0 : fla > 256 ? 256 : fla;
  let flv = 0;
  if (phf < 1500) flv = (phf * 256) / 1500 | 0;
  else if (phf < 24000) flv = EXPN[(((phf - 1500) * 256) / 6000) | 0] >> 7;
  flv = (flv * fla) >> 8;
  const wl = phf < 3000 ? ((3000 - phf) * flv) / 3000 | 0 : 0;
  const df8 = (3 + (hfl & 7)) * 256;
  const wf8 = 512 + ((hfl >>> 3) & 511);
  st.fdop = 25;
  // what lies on the disc stays put on it; only the edge dances in the seeing
  const lxs16 = st.lxs16;
  for (let x = 0; x < W; x++) {
    const d8 = ((lxs16 - x * 16 - 8) * 16) | 0; // depth inside the limb, Q8
    let cs = 256;
    let spv = 0;
    let fl = 0;
    let shv = 0;
    if (d8 > -256) {
      if (d8 < 32 * 256) {
        const fv = vn2(((d8 < 0 ? 0 : d8) * 43) >> 8, (thc8 >> 4) * 3, seed + 7) - fth;
        if (fv > 0) cs += (((fv * fk) >> 7) * (32 * 256 - d8)) / (32 * 256) | 0;
      }
      for (let g = 0; g < 4; g++) {
        const bsp = gbs[g];
        if (gsp[g] <= 0 || bsp <= -72 || bsp >= 72) continue;
        const a = (((d8 - gds[g]) * 64) / grr[g]) | 0;
        if (a <= -72 || a >= 72) continue;
        const dn = isqrt(a * a + bsp * bsp); // 64 is the edge of the penumbra
        if (dn >= 72) continue;
        const pen = dn < 56 ? 256 : ((72 - dn) * 256) >> 4;
        const umb = dn < 22 ? 256 : dn < 30 ? ((30 - dn) * 256) >> 3 : 0;
        cs = (cs * (256 - ((pen * 80) >> 8) - ((umb * 112) >> 8))) >> 8;
        if (pen > spv) spv = pen;
      }
      shv = (spv * 3) >> 8;
      if (flv > 0) {
        let dd = d8 - df8;
        if (dd < 0) dd = -dd;
        if (dd < wf8) {
          fl = (flv * BUMP[((dd * 64) / wf8) | 0]) >> 8;
          cs += (wl * BUMP[((dd * 64) / wf8) | 0]) >> 10;
        }
      }
      // the five-minute ringing and the granules move the lines a fraction of a quarter row
      const v = ((sinT(t + x * 977, 5300, 0) * 3) >> 14) + (((vn1(x * 256 + Math.floor(t / 4), 900, seed + 3) - 128) * 3) >> 7);
      shv += v;
    }
    st.cs[x] = cs;
    st.sp[x] = spv;
    st.flx[x] = fl;
    st.sh[x] = ((shv * st.kd[NEM - 2]) >> 8) * 4 / 256 | 0;
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  const ts = st.ts;
  const tt = st.tt;
  const pb = st.pb;
  const pv = st.pv;
  const ml = st.ml;
  const hsA = st.hs;
  const lx16 = st.lx16;
  const lxs16 = st.lxs16;
  const am = st.am;
  const gC = st.gC;
  const dimv = 256 - ((st.haze * 30) >> 8);
  const corF = st.corF;
  for (let r = 0; r < PR; r++) corF[r] = (st.cor[r] * st.gFe) >> 8;
  const ai = st.ai;
  const atf = st.atf;
  const akk = st.akk;
  const wR = st.wR;
  const wG = st.wG;
  const wB = st.wB;
  for (let y = 0; y < H; y++) {
    const bc = B0 + 4 * y + 2;
    const nl = st.rowN[y];
    const yc = y * 256 + 128;
    // the thin cloud and the air's reddening, worked into the row's colours once
    const dimy = (dimv * (256 - ((st.ext * st.rowE[y]) >> 8))) >> 8;
    const cr = (st.rowR[y] * dimy) >> 8;
    const cg = (st.rowG[y] * dimy) >> 8;
    const cbl = (st.rowB[y] * dimy) >> 8;
    const pR = (st.pureR[y] * dimy) >> 8;
    const pG = (st.pureG[y] * dimy) >> 8;
    const pB = (st.pureB[y] * dimy) >> 8;
    const u = st.rowU[y];
    let tel = tt[bc];
    tel = 4096 - (((4096 - tel) * am) >> 8);
    const tFix = ts[bc];
    // the lines this row sees through the slit, each with its colour as the slit and the air pass it
    let na = 0;
    for (let k = 0; k < nl; k++) {
      const i = st.rowL[y * 6 + k];
      const tf = yc - st.yi8[i];
      const at = tf < 0 ? -tf : tf;
      if (at >> 2 >= 1024) continue;
      const sw = st.swt[at >> 2];
      if (sw === 0) continue;
      let kk = 16 + (tf >> 8);
      kk = kk < 0 ? 0 : kk > PT - 1 ? PT - 1 : kk;
      ai[na] = i;
      atf[na] = tf;
      akk[na] = kk;
      wR[na] = (((EMR[i] * sw) >> 8) * dimy) >> 8;
      wG[na] = (((EMG[i] * sw) >> 8) * dimy) >> 8;
      wB[na] = (((EMB[i] * sw) >> 8) * dimy) >> 8;
      na++;
    }
    for (let x = 0; x < W; x++) {
      const dd16 = lx16 - x * 16 - 8;
      let r = 0;
      let g = 0;
      let bl = 0;
      let cov = dd16 + 8;
      cov = cov < 0 ? 0 : cov > 16 ? 16 : cov;
      if (cov > 0) {
        let dq = (lxs16 - x * 16 - 8) >> 2;
        dq = dq < 0 ? 0 : dq > 400 ? 400 : dq;
        const ld = 256 - ((u * (256 - MUQ[dq])) >> 8);
        const iv = (ld * st.cs[x]) >> 8;
        let b = bc - st.sh[x];
        b = b < 0 ? 0 : b > NB - 1 ? NB - 1 : b;
        let tv = ts[b];
        const spv = st.sp[x];
        if (spv > 0) tv -= (spv * (tv - ((tv * tv) >> 12))) >> 8;
        let v = (((iv * tv) >> 12) * tel) >> 12;
        if (cov < 16) v = (v * cov) >> 4;
        r += (cr * v) >> 8;
        g += (cg * v) >> 8;
        bl += (cbl * v) >> 8;
        const fl = st.flx[x];
        if (fl > 0) {
          for (let k = 0; k < nl; k++) {
            const i = st.rowL[y * 6 + k];
            const w = EM0[i * 5 + 3];
            if (w === 0) continue;
            let tf = yc - st.yi8[i] - ((st.fdop * st.kd[i]) >> 8);
            if (tf < 0) tf = -tf;
            const ki = tf >> 2;
            if (ki >= 1024) continue;
            const sw = st.swt[ki];
            if (sw === 0) continue;
            const e = (((((fl * w) >> 8) * sw) >> 8) * cov) >> 4;
            r += (EMR[i] * e) >> 8;
            g += (EMG[i] * e) >> 8;
            bl += (EMB[i] * e) >> 8;
          }
        }
      }
      if (cov < 16) {
        const cs16 = 16 - cov;
        let r16 = -dd16;
        if (r16 < 0) r16 = 0;
        let rr = r16 >> 4;
        if (rr > PR - 2) rr = PR - 2;
        const fr = r16 & 15;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        // light scattered off the disc, the rainbow faintly carried past the edge
        const gl = st.glr[rr];
        if (gl > 0) {
          const v = (((gl * tFix) >> 12) * tel) >> 12;
          sr += (cr * v) >> 8;
          sg += (cg * v) >> 8;
          sb += (cbl * v) >> 8;
        }
        // the flash: right at the edge every dark line shines instead
        if (r16 < 40) {
          const fv = ((40 - r16) * 230) / 40 | 0;
          const v = (fv * (4096 - tFix)) >> 12;
          sr += (pR * v) >> 8;
          sg += (pG * v) >> 8;
          sb += (pB * v) >> 8;
        }
        const r8 = r16 * 16;
        // the chromosphere: a bright layer two LEDs thick
        const c0 = r8 < 400 ? gC : r8 < 640 ? ((640 - r8) * gC) / 240 | 0 : 0;
        for (let a = 0; a < na; a++) {
          const i = ai[a];
          const fam = EM0[i * 5 + 4];
          let e;
          if (fam === 1) {
            e = (corF[rr] * ml[i * PR + rr]) >> 8;
          } else {
            let kk = akk[a];
            const vv = pv[rr * PT + kk];
            if (vv !== 0) {
              const tf = atf[a] - ((vv * st.kd[i]) >> 8);
              kk = 16 + (tf >> 8);
              kk = kk < 0 ? 0 : kk > PT - 1 ? PT - 1 : kk;
            }
            let p = (pb[rr * PT + kk] * (16 - fr) + pb[(rr + 1) * PT + kk] * fr) >> 4;
            p = (p * ml[i * PR + rr]) >> 8;
            if (fam === 2) p = (p * st.gCa) >> 8;
            else if (fam === 3) p = (p * st.gHe) >> 8;
            else if (i !== NEM - 2) p = (p * st.gBa) >> 8;
            // and the spicules above it
            let c = c0;
            const hsv = hsA[kk];
            if (r8 < 512 + hsv) {
              const s = (((512 + hsv - r8) * 190) / (hsv + 256)) | 0;
              if (s > c) c = s;
            }
            e = (EM0[i * 5 + 1] * (p > 400 ? 400 : p) + EM0[i * 5 + 2] * c) >> 8;
          }
          sr += (wR[a] * e) >> 8;
          sg += (wG[a] * e) >> 8;
          sb += (wB[a] * e) >> 8;
        }
        if (cs16 < 16) {
          sr = (sr * cs16) >> 4;
          sg = (sg * cs16) >> 4;
          sb = (sb * cs16) >> 4;
        }
        r += sr;
        g += sg;
        bl += sb;
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
