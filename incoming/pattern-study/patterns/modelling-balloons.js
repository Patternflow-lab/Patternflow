// ===== Patternflow pattern =====
// Title:   Modelling Balloons
// Family:  bulgerun
// Idea:    Long rubber balloons hung in front of a lamp do not fill evenly: a round shoulder runs down each slack tube from the nozzle, lurching on every stroke of the pump, the stretched rubber thins and glows where it passes, and the full tubes are twisted into strings of glowing bubbles, some curled shut into rings, until one is blown too tight and bursts.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the propagating bulge of an inflated rubber tube, whose pressure rises, falls and rises again with its radius so that a fat and a thin state stand side by side and the step between them runs at constant pressure (Chater and Hutchinson 1984, Kyriakides and Chang 1990); original, pattern round 549
// Round:   549
// ===============================
// @matrix 64x128
// @knobs Pinch=-1..1, Balloons=0..4, Pump=-1..1, Latex=-1..1
//
// Knob 1: Pinch. What the hands make of a full balloon. At -1 they leave it a long smooth tube; at the opening, 0, they twist it into a string of bubbles about twelve LEDs long that hangs and bends at its twists, and shut about one string in three into a ring; toward 1 the bubbles get shorter and rounder and every string is shut into a ring.
// Knob 2: Balloons. How many hang from the rail: one, two, three at the opening, four, five.
// Knob 3: Pump. How hard and fast the pump works. At -1 slow soft strokes, a shoulder that creeps and a long slack tail left over; at the opening a stroke every 0.65 s and a short tail; at 1 quick hard strokes, fat tubes blown nearly to the tip, and a twist then has nowhere to push the air, so bubbles burst.
// Knob 4: Latex. The rubber. At -1 thick stiff rubber that swells evenly along its whole length and stays dark and deep; at the opening ordinary latex, a sharp shoulder running down a tube that stays thin until it arrives; at 1 thin soft rubber that glows pale and bright.
//
// The picture. Balloons hang from clips above the top of the panel against a dark stage, lit from behind by a broad lamp that wanders slowly. Each balloon has a stretch of the rail to itself, and the stretches overlap, so neighbours sometimes hang over each other. Slack rubber is thick and lets little light through, so the waiting tails hang as dark wavy cords; stretched rubber is thin, so the full part of a tube glows in its own colour and darkens toward its edges, where the eye looks through more rubber. Where two balloons cross, the light through the back one is filtered again by the front one, as two coloured gels would. A soft key light from the upper left lays a highlight along every taut tube.
//
// The rubber. A balloon's state is how much air it holds. The shoulder sits where the air has reached, a smooth step from the full radius to the slack one about one radius long; with stiff rubber the slack part swells instead and the shoulder only arrives at the end. Every stroke of the pump pushes the shoulder a few LEDs and swells the full part a little. A full tube is tied and twisted from the nozzle down: each twist pinches a waist, kinks the string a few degrees and pushes air down into the tail, and when the tail is used up the next twist bursts a bubble. A burst bubble flashes, throws shreds and hangs limp between its neighbours, which keep their air.
//
// Time. The loop runs 60 ticks a second. A balloon is lowered in, filled, tied, twisted, perhaps shut into a ring, held for four to ten seconds and then either let go to fall or burst bubble by bubble, and a new one in a new colour takes its clip. A full balloon is kept longer while too many of the others are still new, and of those kept the oldest goes first, so the rail is not cleared all at once. Slack tails writhe on a 2.7 s wave, taut tubes sway on 11 s and 17 s swings, the lamp drifts on 37 s and 59 s paths and swells and fades over 233 s. The first update runs twenty-five seconds so the rail opens with balloons at every stage.
//
// The device twin, modelling-balloons.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the loop runs 60 times a second
const WARM = 1500; // ticks run before the first frame
const NB = 5; // balloons at most
const LMAX = 152; // the longest balloon, material LEDs
const NFM = 2 * LMAX + 4; // fine samples a balloon, every half LED of rubber
const NSM = (LMAX >> 1) + 2; // spine samples a balloon, every two LEDs of rubber
const NWS = 16; // twists at most
const NSH = 48; // shreds in flight at most
const NFL = 8; // flashes at most
const R0 = 294; // slack radius, Q8 LEDs (1.15)
const LMIN = 269; // slack hoop stretch, Q8 (1.05)
const LWAIST = 180; // a twisted waist, Q8 (0.7 of slack)
const LIMP = 210; // a burst bubble's rubber, Q8
const DOWN = 16384; // straight down, Q16 of a turn
// the dyes: per channel, what one path unit of rubber keeps of the light, Q16
const DYE = [
  [65413, 63619, 63818], // red
  [65434, 64772, 63124], // orange
  [65475, 65352, 63520], // yellow
  [64118, 65383, 64520], // green
  [63718, 64772, 65434], // blue
  [64772, 63619, 65280], // purple
  [65475, 64671, 65077], // pink
];
const NCOL = 7;

const P2 = [];
for (let i = 0; i < 53; i++) P2.push(2 ** i);
// a * b / 2^k, floored, for products past 32 bits
const mulsh = (a, b, k) => Math.floor((a * b) / P2[k]);
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// angles are Q16 of a turn
const sinA = (a) => SIN[(a >> 6) & 1023];
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];
// smoothstep in Q8
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
// the waist: radius as a share of the full one by distance from the twist over its reach, Q8
const PIN = new Int32Array(257);
for (let i = 0; i <= 256; i++) PIN[i] = isqrt((256 * 256 - (256 - i) * (256 - i)));
// the square root of u^2 (Q8 in, Q8 out), to 4 times past the rim
const SQ = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) SQ[i] = isqrt(i << 8);
// how far the eye looks into the rubber: 1 / cos of the surface's slope, Q8, by u^2
const NZ = new Int32Array(257), INZ = new Int32Array(1025);
for (let i = 0; i <= 256; i++) NZ[i] = isqrt((256 - i) << 8);
for (let i = 0; i <= 1024; i++) INZ[i] = idiv(65536, Math.max(i <= 256 ? NZ[i] : 0, 22));
// the key light's highlight across a tube, Q16, by the square of the offset (Q8 of u^2)
const SPEC = new Int32Array(257);
{
  let v = 65536;
  for (let i = 0; i <= 256; i++) { SPEC[i] = v; v = Math.floor((v * 56322) / 65536); }
}
const SP2 = new Int32Array(257);
for (let i = 0; i <= 256; i++) SP2[i] = ((SPEC[i] >> 8) * 236) >> 8;
// the key light on the face toward the eye, by u^2
const QN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) QN[i] = i < 256 ? (NZ[i] * 205) >> 8 : 0;
// light kept through p path units of each dye, Q8: TT[(c * 3 + ch) * 512 + p]
const TT = new Int32Array(NCOL * 3 * 512);
for (let c = 0; c < NCOL; c++) for (let ch = 0; ch < 3; ch++) {
  let v = 16777216;
  const m = DYE[c][ch];
  for (let p = 0; p < 512; p++) { TT[(c * 3 + ch) * 512 + p] = v >> 16; v = Math.floor((v * m) / 65536); }
}

// how much light a wall stretched lam (Q8) lets through for each unit of its unstretched thickness, Q12
const TFL = new Int32Array(1536);
for (let lam = 0; lam < 1536; lam++) TFL[lam] = idiv(272 << 12, Math.max(64, (lam * (256 + (((lam - 256) * 18) >> 8))) >> 8));
// one over the radius a wall stretched lam (Q8) stands at, Q20
const IRL = new Int32Array(1536);
for (let lam = 0; lam < 1536; lam++) IRL[lam] = Math.min(32767, idiv(1 << 20, Math.max(1, (R0 * lam) >> 8)));
// the lamp's glow by the square of the distance from its middle (a quarter LED squared a step), Q8
const LAMP = new Int32Array(2048);
for (let i = 0; i < 2048; i++) LAMP[i] = idiv(256 * 324, 324 + 4 * i);

function newState() {
  return {
    init: 0, acc: 0, tk: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, nb: 3,
    // a balloon
    ph: new Int32Array(NB), tm: new Int32Array(NB), ax: new Int32Array(NB), ay: new Int32Array(NB),
    a0: new Int32Array(NB), col: new Int32Array(NB), L0: new Int32Array(NB), dep: new Int32Array(NB),
    P: new Int32Array(NB), st: new Int32Array(NB), F: new Int32Array(NB), push: new Int32Array(NB),
    tw: new Int32Array(NB), wd: new Int32Array(NB), lk: new Int32Array(NB),
    rdir: new Int32Array(NB), fy: new Int32Array(NB), fv: new Int32Array(NB), spin: new Int32Array(NB),
    sw: new Int32Array(NB), sw2: new Int32Array(NB), wv: new Int32Array(NB), curl: new Int32Array(NB),
    kb: new Int32Array(NB), pq: new Int32Array(NB), age: new Int32Array(NB), dirty: new Int32Array(NB), pk: -1,
    popT: new Int32Array(NB * (NWS + 1)),
    // what a frame and a burst read: the rubber every half LED, and the spine every two
    LR: new Int32Array(NB * NFM), RF: new Int32Array(NB * NFM), TF: new Int32Array(NB * NFM), GF: new Int32Array(NB * NFM), IRF: new Int32Array(NB * NFM),
    SX: new Int32Array(NB * NSM), SY: new Int32Array(NB * NSM), NSJ: new Int32Array(NB),
    // the pieces a burst throws, and its flashes
    shx: new Int32Array(NSH), shy: new Int32Array(NSH), shvx: new Int32Array(NSH), shvy: new Int32Array(NSH),
    shl: new Int32Array(NSH), shc: new Int32Array(NSH), shn: 0,
    flx: new Int32Array(NFL), fly: new Int32Array(NFL), flt: new Int32Array(NFL), flr: new Int32Array(NFL), fln: 0,
    lpa: 0, lpb: 0, lpc: 0,
    // a frame
    FB: new Int32Array(NPX * 3),
    LG: new Int32Array(NPX), BG: new Int32Array(NPX * 3), lkey: -1, lglow: -1, ORD: new Int32Array(NB),
    SGX: new Int32Array(NSM), STX: new Int32Array(NSM), STY: new Int32Array(NSM), SLEN: new Int32Array(NSM), SIL: new Int32Array(NSM),
  };
}

// the knobs, read into what a tick and a frame use
function knobs(s) {
  const u3 = s.k3 + 256, k4 = s.k4;
  s.nb = 1 + ((s.k2 + 128) >> 8);
  s.twistOn = s.k1 > -154 ? 1 : 0;
  s.B = s.k1 <= 0 ? 3072 + idiv(-s.k1 * 2560, 154) : 3072 - ((s.k1 * 1024) >> 8); // a bubble, Q8 LEDs of rubber
  s.lockP = s.k1 > -77 ? 40 + idiv((s.k1 + 77) * 216, 333) : 0;
  s.sper = 54 - ((u3 * 30) >> 9); // ticks a stroke
  s.nst = 20 - ((u3 * 10) >> 9); // strokes to fill
  s.lb = ((700 + ((u3 * 220) >> 9)) * (256 + ((k4 * 44) >> 8))) >> 8; // full hoop stretch, Q8: soft rubber blows fatter
  s.fill = 200 + ((u3 * 51) >> 9); // how much of the balloon is filled, Q8
  s.bulge = k4 >= 0 ? 243 + ((k4 * 13) >> 8) : 243 + ((k4 * 243) >> 8); // 0 swells evenly, 256 by a shoulder
  s.tau0 = k4 >= 0 ? 256 - ((k4 * 150) >> 8) : 256 + ((-k4 * 240) >> 8); // wall thickness, Q8
  s.glow = k4 >= 0 ? 236 + ((k4 * 60) >> 8) : 236 + ((k4 * 96) >> 8);
}

function spawn(s, b) {
  const nb = s.nb;
  const slot = idiv(64 * 256, nb);
  // the balloons hung before the stage opens keep to the middle of their stretches of rail; later ones can hang over a neighbour
  s.ax[b] = s.tk <= WARM ? b * slot + 1536 + rndi(slot - 3072) : clamp(b * slot + rndi(slot + 2048) - 1024, 1024, 63 * 256 - 1024);
  s.ay[b] = -256;
  s.a0[b] = DOWN + rndi(5001) - 2500;
  // near an edge a balloon starts and curls away from it (a larger angle turns it to the left)
  const edge = s.ax[b] < 12 * 256 ? -1 : s.ax[b] > 52 * 256 ? 1 : 0;
  if (edge * (s.a0[b] - DOWN) < 0) s.a0[b] = 2 * DOWN - s.a0[b];
  let c = rndi(NCOL);
  for (let i = 0; i < NB; i++) if (i !== b && s.ph[i] && s.col[i] === c) { c = (c + 1 + rndi(NCOL - 1)) % NCOL; break; }
  s.col[b] = c;
  s.L0[b] = 116 + rndi(37);
  s.dep[b] = rndi(65536);
  s.P[b] = 0; s.st[b] = 0; s.F[b] = 0; s.push[b] = 0;
  s.tw[b] = 0; s.wd[b] = 0; s.lk[b] = 0;
  s.rdir[b] = rndi(2) ? 1 : -1;
  s.fy[b] = -s.L0[b] * 128; s.fv[b] = 0; s.spin[b] = 0;
  s.sw[b] = rndi(65536); s.sw2[b] = rndi(65536); s.wv[b] = rndi(65536);
  s.curl[b] = rndi(201) - 100;
  if (edge * s.curl[b] < 0) s.curl[b] = -s.curl[b];
  s.kb[b] = rnd32() & 65535;
  s.pq[b] = 0; s.age[b] = 0;
  for (let m = 0; m <= NWS; m++) s.popT[b * (NWS + 1) + m] = 0;
  s.ph[b] = 1; s.tm[b] = 40;
}

// the inflation: the full part's hoop stretch, the slack part's, and where the shoulder stands, Q8 LEDs of rubber
function inflation(s, b) {
  const P = s.P[b], Lt = s.L0[b] * s.fill; // Q8 LEDs of rubber
  const nb = 256 - s.bulge;
  const ls = LMIN + mulsh((s.lb - LMIN) * nb, P, 24);
  // P^e, e from 1 (a shoulder) to 8 (even swelling), Q16
  const e8 = nb * 7, ei = 1 + (e8 >> 8), ef = e8 & 255;
  let pw = 65536;
  for (let i = 0; i < ei; i++) pw = mulsh(pw, P, 16);
  const pw2 = mulsh(pw, P, 16);
  pw = pw + (((pw2 - pw) * ef) >> 8);
  s.LS = ls;
  return mulsh(Lt, pw, 16) + s.push[b];
}

// what the rubber is doing every half LED along balloon b, from its state
function rubber(s, b) {
  const o = b * NFM, L0 = s.L0[b], nf = 2 * L0 + 2;
  const F = s.F[b];
  const ls = s.LS;
  // the full part breathes with each stroke
  let lb = s.lb;
  if (s.ph[b] === 2) {
    const sp = s.st[b], hi = (s.sper * 140) >> 8;
    if (sp < hi) lb += (SIN[idiv(sp * 512, hi)] * 28) >> 14;
  }
  const rbm = (R0 * lb) >> 8; // the full radius, Q8
  const hw = Math.max(96, (rbm * 179) >> 8); // half the shoulder
  const rho = Math.max(128, (rbm * 230) >> 8); // a waist's reach
  const B = s.B, tw = s.tw[b], wd = s.wd[b];
  const nw = s.ph[b] === 4 ? tw + 1 : tw;
  const tau0 = s.tau0;
  const invG = idiv(196 << 16, Math.max(1, lb - LMIN)), invB = idiv(1 << 24, B), invRho = idiv(256 << 16, rho);
  for (let i = 0; i < nf; i++) {
    const S8 = i * 128;
    let lam;
    if (S8 < 384) lam = 232;
    else {
      const e = S8 - F;
      lam = e <= -hw ? lb : e >= hw ? ls : ls + (((lb - ls) * SM[idiv((hw - e) * 128, hw)]) >> 8);
    }
    // the tip of a tube blown to its end rounds off
    const tipD = Math.max(0, L0 * 256 - S8);
    if (tipD < rho && lam > ls) lam = ls + (((lam - ls) * PIN[(tipD * invRho) >> 16]) >> 8);
    s.LR[o + i] = lam;
    let g = clamp(60 + (((lam - LMIN) * invG) >> 16), 40, 256);
    // the twists
    let bub = 0;
    if (nw > 0 && S8 >= 512) {
      const q = ((S8 - 512 + (B >> 1)) * invB) >> 24; // the nearest twist is twist q - 1
      bub = Math.min(((S8 - 512) * invB) >> 24, nw);
      for (let j = q - 2; j <= q; j++) {
        if (j < 0 || j >= nw) continue;
        const pos = 512 + (j + 1) * B;
        const d = S8 > pos ? S8 - pos : pos - S8;
        if (d >= rho || lam <= LWAIST) continue;
        const dp = j < tw ? 256 : wd;
        const f = 256 - ((dp * (256 - PIN[(d * invRho) >> 16])) >> 8);
        lam = LWAIST + (((lam - LWAIST) * f) >> 8);
        g = (g * (128 + (f >> 1))) >> 8;
      }
    }
    let tf = (tau0 * TFL[lam]) >> 12;
    // a burst bubble hangs limp
    const pt = s.popT[b * (NWS + 1) + bub];
    if (pt > 0) {
      const k = pt >= 4 ? 256 : pt * 64;
      lam = lam + (((LIMP - lam) * k) >> 8);
      s.LR[o + i] = lam; // and the spine lets it hang like slack rubber
      g = 24;
      tf = (tf * 330) >> 8;
      if (tf < 300) tf = 300;
    }
    const rf = (R0 * lam) >> 8;
    s.RF[o + i] = rf;
    s.IRF[o + i] = IRL[lam];
    s.TF[o + i] = tf;
    s.GF[o + i] = g;
  }
}

// where balloon b hangs: a spine sample every two LEDs of rubber, Q8 positions
function spine(s, b) {
  const o = b * NFM, so = b * NSM, L0 = s.L0[b];
  const nsj = L0 >> 1;
  s.NSJ[b] = nsj;
  const lb = s.lb;
  let x = s.ax[b], y = s.ay[b] + s.fy[b];
  const swing = (sinA(s.sw[b]) * 900 + sinA(s.sw2[b]) * 500) >> 14;
  let a = s.a0[b] + swing + s.spin[b];
  const bend = s.curl[b] + ((sinA(s.sw2[b] + 21000) * 40) >> 14);
  const B = s.B, tw = s.tw[b], wd = s.wd[b];
  const nw = s.ph[b] === 4 ? tw + 1 : tw;
  let len = 0;
  const SGX = s.SGX; // arc length, for the ring
  for (let j = 0; j <= nsj; j++) {
    s.SX[so + j] = x; s.SY[so + j] = y; SGX[j] = len;
    const lam = s.LR[o + 4 * j];
    const inf = clamp(idiv((lam - LMIN) * 256, Math.max(1, lb - LMIN)), 0, 256);
    // slack rubber writhes and hangs; full rubber holds its line and bends a little
    let da = ((DOWN - a + 32768) & 65535) - 32768;
    let k = ((bend * inf) >> 8) + ((((SIN[(j * 150 + (s.wv[b] >> 6)) & 1023] * 1400) >> 14) + ((da * 36) >> 8)) * (256 - inf) >> 8);
    // each twist kinks the string
    if (nw > 0) {
      const S8 = j * 512;
      for (let w = 0; w < nw; w++) {
        const pos = 512 + (w + 1) * B;
        if (pos >= S8 && pos < S8 + 512) {
          const dp = w < tw ? 256 : wd;
          const sg = (s.kb[b] >> (w & 15)) & 1 ? 1 : -1;
          k += sg * ((dp * (1300 + ((sinA(s.sw[b] * 2 + w * 9000) * 500) >> 14))) >> 8);
        }
      }
    }
    a += k;
    const lz = 256 + (((lam - 256) * 18) >> 8);
    const st = (512 * lz) >> 8;
    x += (st * cosA(a)) >> 14;
    y += (st * sinA(a)) >> 14;
    len += st;
  }
  // shut into a ring
  const m = s.lk[b];
  if (m > 0) {
    const Ls = Math.max(512, SGX[nsj]);
    const rc = (Ls * 10430) >> 16;
    const a0 = s.a0[b] + swing + s.spin[b];
    const cx = s.SX[so] + ((rc * cosA(a0)) >> 14), cy = s.SY[so] + ((rc * sinA(a0)) >> 14);
    const ms = SM[m];
    for (let j = 1; j <= nsj; j++) {
      const ph = a0 + 32768 + s.rdir[b] * idiv(SGX[j] * 4096, Ls) * 16;
      const rx = cx + ((rc * cosA(ph)) >> 14), ry = cy + ((rc * sinA(ph)) >> 14);
      s.SX[so + j] += ((rx - s.SX[so + j]) * ms) >> 8;
      s.SY[so + j] += ((ry - s.SY[so + j]) * ms) >> 8;
    }
  }
}

function burst(s, b, m) {
  const k = b * (NWS + 1) + m;
  if (s.popT[k]) return;
  s.popT[k] = 1;
  // where the bubble is
  inflation(s, b);
  rubber(s, b);
  spine(s, b);
  const tw = s.tw[b], B = s.B;
  const a8 = m === 0 ? 512 : 512 + m * B;
  const e8 = m >= tw ? s.F[b] : 512 + (m + 1) * B;
  const mid = (a8 + e8) >> 1;
  const j = clamp(mid >> 9, 0, s.NSJ[b]);
  const so = b * NSM;
  const x = s.SX[so + j], y = s.SY[so + j];
  const f = s.fln;
  s.flx[f] = x; s.fly[f] = y; s.flt[f] = 6; s.flr[f] = 1536 + (((e8 - a8) >> 2) > 1024 ? 1024 : (e8 - a8) >> 2);
  s.fln = (f + 1) % NFL;
  for (let i = 0; i < 6; i++) {
    const h = s.shn;
    const an = rndi(65536);
    const sp = 80 + rndi(160);
    s.shx[h] = x + rndi(1025) - 512; s.shy[h] = y + rndi(1025) - 512;
    s.shvx[h] = (sp * cosA(an)) >> 14; s.shvy[h] = ((sp * sinA(an)) >> 14) - 40;
    s.shl[h] = 30 + rndi(30); s.shc[h] = s.col[b];
    s.shn = (h + 1) % NSH;
  }
}

function tick(s) {
  s.tk++;
  s.lpa = (s.lpa + 7557) & 16777215; // 37 s
  s.lpb = (s.lpb + 4740) & 16777215; // 59 s
  s.lpc = (s.lpc + 1200) & 16777215; // 233 s
  for (let b = 0; b < NB; b++) {
    s.sw[b] = (s.sw[b] + 99) & 65535; // 11 s
    s.sw2[b] = (s.sw2[b] + 64) & 65535; // 17 s
    s.wv[b] = (s.wv[b] + 405) & 65535; // 2.7 s
    const ph = s.ph[b];
    if (b >= s.nb) { // its clip is gone
      if (ph !== 0) { s.ph[b] = 0; s.tm[b] = 30; }
      continue;
    }
    if (ph === 0) {
      if (--s.tm[b] <= 0) spawn(s, b);
      continue;
    }
    s.tm[b]--;
    if (ph === 1) { // lowered in
      s.fy[b] = -idiv(s.L0[b] * 128 * s.tm[b] * s.tm[b], 1600);
      if (s.tm[b] <= 0) { s.fy[b] = 0; s.ph[b] = 2; s.st[b] = 0; }
    } else if (ph === 2) { // pumped
      const hi = (s.sper * 140) >> 8;
      if (s.st[b] < hi) s.P[b] = Math.min(65536, s.P[b] + idiv(65536, s.nst * hi));
      if (++s.st[b] >= s.sper) {
        s.st[b] = 0;
        // blown too far, a plain tube can burst on the pump
        if (s.fill > 240 && s.P[b] > 58000 && rndi(256) < 6) { s.ph[b] = 7; s.tm[b] = 0; s.pq[b] = 0; }
      }
      if (s.P[b] >= 65536 && s.ph[b] === 2) { s.ph[b] = 3; s.tm[b] = 30; }
    } else if (ph === 3) { // tied
      if (s.tm[b] <= 0) {
        if (s.twistOn) { s.ph[b] = 4; s.tm[b] = 36; s.wd[b] = 0; }
        else { s.ph[b] = 6; s.tm[b] = 240 + rndi(360); }
      }
    } else if (ph === 4) { // twisted from the nozzle down
      const B = s.B;
      if (s.tm[b] > 12) s.wd[b] = Math.min(256, s.wd[b] + 11);
      if (s.tm[b] <= 0) {
        const tw = s.tw[b];
        s.tw[b] = tw + 1; s.wd[b] = 0;
        // the twist pushes air into the tail
        s.push[b] += (R0 * s.lb) >> 9;
        const room = s.L0[b] * 256 - 768;
        if (s.F[b] + ((R0 * s.lb) >> 9) > room) { burst(s, b, tw + (rndi(2) ? 0 : 1)); s.ph[b] = 6; s.tm[b] = 240 + rndi(360); }
        else if (512 + (tw + 2) * B >= s.F[b] - ((R0 * s.lb) >> 8) || tw + 1 >= NWS) {
          if (rndi(256) < s.lockP) { s.ph[b] = 5; s.tm[b] = 80; }
          else { s.ph[b] = 6; s.tm[b] = 240 + rndi(360); }
        } else s.tm[b] = 36;
      }
    } else if (ph === 5) { // shut into a ring
      s.lk[b] = Math.min(256, s.lk[b] + 4);
      if (s.tm[b] <= 0) { s.lk[b] = 256; s.ph[b] = 6; s.tm[b] = 240 + rndi(360); }
    } else if (ph === 6) { // held, and kept while too many others are still new
      s.age[b]++;
      let young = 0, older = 0;
      for (let i = 0; i < s.nb; i++) {
        if (i === b) continue;
        if (s.ph[i] <= 1 || s.ph[i] >= 7 || (s.ph[i] === 2 && s.P[i] < 32768)) young++;
        else if (s.ph[i] === 6 && s.tm[i] <= 0 && s.age[i] > s.age[b]) older++;
      }
      if (s.tm[b] <= 0 && (young >= Math.max(1, s.nb >> 1) || older)) s.tm[b] = 0;
      else if (s.tm[b] <= 0) {
        const popP = 80 + ((s.k3 + 256) >> 2);
        if (rndi(256) < popP) { s.ph[b] = 7; s.tm[b] = 0; s.pq[b] = rndi(NWS + 1); }
        else { s.ph[b] = 8; s.fv[b] = 0; }
      }
    } else if (ph === 7) { // burst, bubble after bubble
      if (s.tm[b] <= 0) {
        const nbub = s.tw[b] + 1;
        let left = -1;
        for (let i = 0; i < nbub; i++) {
          const m = (s.pq[b] + i) % nbub;
          if (!s.popT[b * (NWS + 1) + m]) { left = m; break; }
        }
        if (left < 0) { s.ph[b] = 0; s.tm[b] = 40 + rndi(90); }
        else { burst(s, b, left); s.tm[b] = left === s.pq[b] % nbub && nbub > 1 ? 7 : 18; }
      }
    } else if (ph === 8) { // let go
      s.fv[b] += 6;
      s.fy[b] += s.fv[b];
      s.spin[b] += s.rdir[b] * (s.fv[b] >> 3);
      if (s.ay[b] + s.fy[b] > 140 * 256) { s.ph[b] = 0; s.tm[b] = 40 + rndi(90); }
    }
    // the bursts age; the rubber has to be worked out again unless the balloon only hung there
    if (ph !== 6 || s.ph[b] !== 6) s.dirty[b] = 1;
    for (let m = 0; m <= NWS; m++) {
      const k = b * (NWS + 1) + m;
      if (s.popT[k] && s.popT[k] < 255 && ++s.popT[k] <= 4) s.dirty[b] = 1;
    }
    // where the shoulder is
    s.F[b] = inflation(s, b);
  }
  // shreds fall
  for (let h = 0; h < NSH; h++) {
    if (s.shl[h] <= 0) continue;
    s.shl[h]--;
    s.shx[h] += s.shvx[h]; s.shy[h] += s.shvy[h];
    s.shvy[h] += 9;
    s.shvx[h] -= s.shvx[h] >> 4;
  }
  for (let f = 0; f < NFL; f++) if (s.flt[f] > 0) s.flt[f]--;
}

const knob256 = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.k1 = knob256(kv[0], -256, 256);
  s.k2 = knob256(kv[1], 0, 1024);
  s.k3 = knob256(kv[2], -256, 256);
  s.k4 = knob256(kv[3], -256, 256);
  knobs(s);
  const pk = ((s.k1 + 256) << 21) | (s.k3 + 256) << 11 | ((s.k4 + 256) << 1);
  if (pk !== s.pk) { s.pk = pk; for (let b = 0; b < NB; b++) s.dirty[b] = 1; }
  if (!s.init) {
    s.init = 1;
    for (let b = 0; b < NB; b++) { s.ph[b] = 0; s.tm[b] = Math.max(1, WARM - 400 - b * 380) + rndi(120); }
    s.lpa = rndi(65536) << 8; s.lpb = rndi(65536) << 8; s.lpc = rndi(65536) << 8;
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one balloon into the frame. Each four-LED piece of spine owns the LEDs between the bisectors of its two
// joints, so every LED of the tube is lit once and straight away; where a balloon crosses itself, as a
// ring does at its knot, the two layers of rubber both filter the light
function drawBalloon(s, b) {
  const FB = s.FB, LG = s.LG, RF = s.RF, IRF = s.IRF, TF = s.TF, GF = s.GF;
  const STX = s.STX, STY = s.STY, SLEN = s.SLEN, SX = s.SX, SY = s.SY;
  const o = b * NFM, so = b * NSM, nsj = s.NSJ[b], SGX = s.SGX, SIL = s.SIL, ring = s.lk[b] > 0;
  // a piece spans two spine steps (the last one may span one); its length is the spine's, unless the ring has pulled the pieces about
  const np = (nsj + 1) >> 1;
  for (let j = 0; j < np; j++) {
    const ja = 2 * j, je = Math.min(ja + 2, nsj);
    const ABx = SX[so + je] - SX[so + ja], ABy = SY[so + je] - SY[so + ja];
    let len;
    if (ring) {
      let l2 = ABx * ABx + ABy * ABy;
      if (l2 < 4096) l2 = 4096;
      len = isqrt(l2);
    } else len = SGX[je] - SGX[ja];
    const iL = idiv(16777216, len);
    SLEN[j] = len; SIL[j] = iL;
    STX[j] = (ABx * iL) >> 10;
    STY[j] = (ABy * iL) >> 10;
  }
  const tb = s.col[b] * 1536;
  const al0 = TT[tb + 96], al1 = TT[tb + 512 + 96], al2 = TT[tb + 1024 + 96];
  for (let j = 0; j < np; j++) {
    const ja = 2 * j, je = Math.min(ja + 2, nsj);
    const Ax = SX[so + ja], Ay = SY[so + ja], Bx = SX[so + je], By = SY[so + je];
    const ABx = Bx - Ax, ABy = By - Ay;
    const len = SLEN[j], iL = SIL[j], iL2 = mulsh(iL, iL, 16);
    const tx = STX[j], ty = STY[j];
    // the highlight's place across the tube: half the key light's slant on the tube's side
    const uh = (ty * 77 - tx * 102) >> 14;
    // the rubber is read every half LED along the piece
    const f0 = 8 * j, sh = je - ja === 2 ? 5 : 6, rnd = 1 << (sh - 1);
    let rmax = 0;
    for (let i = f0; i <= f0 + 4 * (je - ja); i++) if (RF[o + i] > rmax) rmax = RF[o + i];
    const rm = rmax + 128;
    const first = j === 0, last = j === np - 1;
    const nAx = first ? 0 : STX[j - 1] + tx, nAy = first ? 0 : STY[j - 1] + ty;
    const nBx = last ? 0 : tx + STX[j + 1], nBy = last ? 0 : ty + STY[j + 1];
    const tlo = first ? -idiv(rm * 256, len) : -65536, thi = last ? 256 + idiv(rm * 256, len) : 65536;
    // the box: round the whole cap at an end, else the four corners where the bisectors meet the tube's sides
    let xl, xh, yl, yh;
    if (first || last) {
      xl = Math.min(Ax, Bx) - rm; xh = Math.max(Ax, Bx) + rm; yl = Math.min(Ay, By) - rm; yh = Math.max(Ay, By) + rm;
    } else {
      const rp = rm + (rm >> 2) + 128;
      const ax = (nAy * rp) >> 15, ay = (nAx * rp) >> 15, bx = (nBy * rp) >> 15, by = (nBx * rp) >> 15;
      const aX = ax < 0 ? -ax : ax, aY = ay < 0 ? -ay : ay, bX = bx < 0 ? -bx : bx, bY = by < 0 ? -by : by;
      xl = Math.min(Ax - aX, Bx - bX); xh = Math.max(Ax + aX, Bx + bX);
      yl = Math.min(Ay - aY, By - bY); yh = Math.max(Ay + aY, By + bY);
    }
    const x0 = Math.max(0, (xl + 127) >> 8), x1 = Math.min(W - 1, (xh - 128) >> 8);
    const y0 = Math.max(0, (yl + 127) >> 8), y1 = Math.min(H - 1, (yh - 128) >> 8);
    if (x0 > x1) continue;
    // along a row everything below changes by the same step each LED
    const dT = 256 * ABx * iL2, dU = -256 * ABy * iL, dA = 256 * nAx, dB = last ? 0 : 256 * nBx;
    const nx = x1 - x0;
    for (let y = y0; y <= y1; y++) {
      const APy = y * 256 + 128 - Ay, APx0 = x0 * 256 + 128 - Ax;
      let sA = APx0 * nAx + APy * nAy;
      let sB = last ? -1 : (x0 * 256 + 128 - Bx) * nBx + (y * 256 + 128 - By) * nBy;
      if (sA < 0 && sA + nx * dA < 0) continue;
      if (sB >= 0 && sB + nx * dB >= 0) continue;
      let tQ = (APx0 * ABx + APy * ABy) * iL2, uQ = (APy * ABx - APx0 * ABy) * iL;
      let p = y * W + x0;
      for (let x = x0; x <= x1; x++, tQ += dT, uQ += dU, sA += dA, sB += dB, p++) {
        if (sA < 0) { if (dA <= 0) break; continue; }
        if (sB >= 0) { if (dB >= 0) break; continue; }
        const up = Math.floor(uQ / 16777216);
        if (up >= rm) { if (dU > 0) break; continue; }
        if (up <= -rm) { if (dU < 0) break; continue; }
        const t = Math.floor(tQ / 16777216);
        if (t < tlo || t > thi) continue;
        const tc = t < 0 ? 0 : t > 256 ? 256 : t;
        const ua = t < 0 ? (-t * len) >> 8 : t > 256 ? ((t - 256) * len) >> 8 : 0;
        const fi = f0 + ((tc + rnd) >> sh);
        const R = RF[o + fi];
        const d2 = up * up + ua * ua;
        const re = R + 128;
        if (d2 >= re * re) continue;
        // how far across the tube, and how much rubber the eye looks through there
        const IR = IRF[o + fi];
        const q = Math.min(1024, Math.floor((d2 * (IR * IR)) / 4294967296));
        const dn = SQ[q];
        const a = clamp((((256 - dn) * R) >> 8) + 128, 0, 256);
        if (a <= 0) continue;
        const pth = Math.min(511, (TF[o + fi] * INZ[q]) >> 8);
        const un = up < 0 ? -dn : dn;
        const du = clamp(un - uh, -256, 256);
        const sp = (SP2[(du * du) >> 8] * GF[o + fi]) >> 8;
        const fl = Math.max(0, QN[q] + ((un * uh * 308) >> 16));
        // the lamp and whatever is behind both come through the rubber; the key light lies on it
        const Lg = LG[p];
        const f40 = fl * 40;
        const q3 = p * 3;
        const p0 = FB[q3], p1 = FB[q3 + 1], p2 = FB[q3 + 2];
        let v0 = ((TT[tb + pth] * (Lg + p0)) >> 8) + ((al0 * f40) >> 16) + sp;
        let v1 = ((TT[tb + 512 + pth] * (Lg + p1)) >> 8) + ((al1 * f40) >> 16) + ((sp * 246) >> 8);
        let v2 = ((TT[tb + 1024 + pth] * (Lg + p2)) >> 8) + ((al2 * f40) >> 16) + ((sp * 230) >> 8);
        if (v0 > 255) v0 = 255;
        if (v1 > 255) v1 = 255;
        if (v2 > 255) v2 = 255;
        FB[q3] = p0 + (((v0 - p0) * a) >> 8);
        FB[q3 + 1] = p1 + (((v1 - p1) * a) >> 8);
        FB[q3 + 2] = p2 + (((v2 - p2) * a) >> 8);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB;
  // the lamp behind the stage, worked out again every sixteen ticks (it moves two thirds of an LED at most)
  const key = s.tk >> 4;
  const BG = s.BG;
  if (key !== s.lkey || s.glow !== s.lglow) {
    s.lkey = key; s.lglow = s.glow;
    const glow = s.glow;
    const lcx = 32 * 256 + ((SIN[(s.lpa >> 14) & 1023] * 14 * 256) >> 14);
    const lcy = 74 * 256 + ((SIN[(s.lpb >> 14) & 1023] * 26 * 256) >> 14);
    const lg = 196 + ((SIN[(s.lpc >> 14) & 1023] * 76) >> 14); // the lamp swells and fades
    const LG = s.LG;
    for (let y = 0; y < H; y++) {
      const dy = (y * 256 + 128 - lcy) >> 4;
      for (let x = 0; x < W; x++) {
        const dx = (x * 256 + 128 - lcx) >> 4;
        const L = (LAMP[Math.min(2047, (dx * dx + dy * dy) >> 10)] * lg) >> 8;
        const p = y * W + x, q = p * 3;
        LG[p] = ((70 + ((L * 250) >> 8)) * glow) >> 8;
        BG[q] = 3 + ((L * 60) >> 8); BG[q + 1] = 2 + ((L * 40) >> 8); BG[q + 2] = 4 + ((L * 21) >> 8);
      }
    }
  }
  FB.set(BG);
  // back to front
  const ord = s.ORD;
  for (let i = 0; i < NB; i++) ord[i] = i;
  for (let i = 1; i < NB; i++) { const v = ord[i]; let j = i - 1; while (j >= 0 && s.dep[ord[j]] > s.dep[v]) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = v; }
  for (let k = 0; k < NB; k++) {
    const b = ord[k];
    if (s.ph[b] === 0) continue;
    if (s.dirty[b]) { inflation(s, b); rubber(s, b); s.dirty[b] = 0; }
    spine(s, b);
    drawBalloon(s, b);
  }
  // shreds and flashes
  for (let h = 0; h < NSH; h++) {
    if (s.shl[h] <= 0) continue;
    const x = s.shx[h] >> 8, y = s.shy[h] >> 8;
    const c = s.shc[h] * 1536;
    for (let k = 0; k < 2; k++) {
      const xx = x + k, yy = y;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const q = (yy * W + xx) * 3;
      for (let ch = 0; ch < 3; ch++) FB[q + ch] = Math.min(255, (FB[q + ch] >> 1) + (TT[c + ch * 512 + 200] >> 1) + 10);
    }
  }
  for (let f = 0; f < NFL; f++) {
    if (s.flt[f] <= 0) continue;
    const fx = s.flx[f], fy = s.fly[f], rr = s.flr[f];
    const I = s.flt[f] * 40;
    const x0 = Math.max(0, (fx - rr) >> 8), x1 = Math.min(W - 1, (fx + rr) >> 8);
    const y0 = Math.max(0, (fy - rr) >> 8), y1 = Math.min(H - 1, (fy + rr) >> 8);
    const rr2 = (rr >> 4) * (rr >> 4);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x * 256 + 128 - fx) >> 4, dy = (y * 256 + 128 - fy) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr2) continue;
      const v = (I * (rr2 - d2)) / rr2 | 0;
      const q = (y * W + x) * 3;
      FB[q] = Math.min(255, FB[q] + v); FB[q + 1] = Math.min(255, FB[q + 1] + ((v * 240) >> 8)); FB[q + 2] = Math.min(255, FB[q + 2] + ((v * 200) >> 8));
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
